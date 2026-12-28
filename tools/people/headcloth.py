"""The ghutra as it is really worn: a square of thin cloth folded corner to corner, laid over the head with
its fold on the forehead, held by the agal, its corner down the back, and its two ends where the man has put
them (DRAPES): both forward over the chest, both thrown back over the shoulders, one carried across under the
chin to the other shoulder. The cloth is hung here (points on springs that hardly stretch along the threads and
give on the bias, as woven cloth does), so its picture is the flat cloth itself: checks stay square whatever it
does. Where an end is thrown back it shows its other side, and that side is made its outside (other_side)."""
import hashlib
import inspect
import os
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

import bake
import cloth
import parts
import rig
from robes import smoothstep as step

SIDE = 1.15                    # the square's side, m
CORD = (1.680, -0.05)          # where the agal goes round: how high at the front, and how much it rises towards the back a metre
SOLVER = 2                     # (goes up when hang() changes what it makes: everything is hung again)
BACK = (0.09, -0.22)           # where a thrown end is let go: how far to its own side of the spine, and how far behind

# How each is worn. ends: where the wearer's left and right end are put ("front": brought forward and in over the
# chest; "back": thrown back over its own shoulder; "across": carried under the chin and thrown over the other shoulder; "round": the same, higher, over the mouth; "up": folded up over the agal and laid on the
# crown; "crossed": the same, on over to the other side of it). peak: how far the fold stands off the forehead in a pressed
# point, m (starched, and pinched between two fingers as it's put on). size: its picture. seed: how it happens to fall
# (chosen by eye out of several, from all round: in some an end folds over and shows its inside like a torn flap).
DRAPES = {
    "ghutra": dict(ends=("front", "front"), peak=0.004, size=(896, 448), seed=4),
    "ghutra_back": dict(ends=("back", "back"), peak=0.006, size=(640, 320), seed=7),
    "ghutra_over": dict(ends=("across", "front"), peak=0.004, size=(640, 320), seed=4),
    "ghutra_peak": dict(ends=("back", "back"), peak=0.026, size=(640, 320), seed=5),
    "ghutra_side": dict(ends=("front", "back"), peak=0.010, size=(448, 224), seed=4),
    "ghutra_up": dict(ends=("crossed", "front"), peak=0.012, size=(448, 224), seed=4),
    "ghutra_cross": dict(ends=("crossed", "crossed"), peak=0.006, size=(448, 224), seed=4),
    "ghutra_wrap": dict(ends=("across", "across"), peak=0.004, size=(448, 224), seed=4),
}


class Solid:
    """how far a place is from what the cloth lies on, and which way is out: read off a grid"""

    def __init__(self, surfaces, lo, hi, h=0.007, keep=None):
        """keep: a file it is kept in (and read from, if it's of these surfaces)"""
        self.lo, self.h = np.array(lo, float), h
        n = np.ceil((np.array(hi) - lo) / h).astype(int) + 1
        sig = hashlib.md5(b"".join(np.round(v, 4).tobytes() for v, _ in surfaces) + repr((lo, hi, h)).encode()).hexdigest()
        if keep and os.path.exists(keep):
            z = np.load(keep)
            if str(z["sig"]) == sig:
                self.d = z["d"]
                self.g = np.stack(np.gradient(self.d, h), -1)
                return
        G = np.stack(np.meshgrid(*[self.lo[k] + h * np.arange(n[k]) for k in range(3)], indexing="ij"), -1).reshape(-1, 3)
        d = np.full(len(G), 0.2)
        for v, faces in surfaces:
            t = parts.tree(v, faces)
            for i, p in enumerate(G.tolist()):
                q, nn, _, far = t.find_nearest(p, 0.2)
                if q is None:
                    continue
                s = sum((a - b) * c for a, b, c in zip(p, q, nn))
                far = far if s >= 0 or far > 0.075 else -far
                if far < d[i]:
                    d[i] = far
        # (kept, and used, at the precision it is kept at: made afresh or read back, the cloth hangs the same)
        self.d = ndimage.gaussian_filter(d.reshape(n), 0.7).astype(np.float32)
        self.g = np.stack(np.gradient(self.d, h), -1)
        if keep:
            np.savez_compressed(keep, sig=sig, d=self.d)

    def at(self, p):
        q = ((p - self.lo) / self.h).T
        d = ndimage.map_coordinates(self.d, q, order=1, mode="nearest")
        g = np.stack([ndimage.map_coordinates(self.g[..., k], q, order=1, mode="nearest") for k in range(3)], -1)
        return d, g / np.maximum(1e-6, np.linalg.norm(g, axis=1, keepdims=True))


def cord_height(p):
    """how far above (+) or below the agal's middle a place on the head is"""
    return p[..., 1] - (CORD[0] + CORD[1] * (0.155 - p[..., 2]))


def sheet(n):
    """the folded square: its points (along the threads, a and b from the corner that hangs behind), and its
    faces. The fold runs from one end to the other."""
    k = np.arange(n + 1)
    A, B = np.meshgrid(k, k, indexing="ij")
    keep = A + B <= n
    ids = np.full(A.shape, -1)
    ids[keep] = np.arange(keep.sum())
    faces = []
    for a in range(n):
        for b in range(n - a):
            if a + b <= n - 2:
                faces.append([ids[a, b], ids[a + 1, b], ids[a + 1, b + 1], ids[a, b + 1]])
            else:
                faces.append([ids[a, b], ids[a + 1, b], ids[a, b + 1]])
    ab = np.stack([A[keep], B[keep]], 1) / n * SIDE
    return ab, [[int(i) for i in q] for q in faces], ids


def links(ids):
    """pairs of points that keep their distance, in groups no point is twice in: (group, how far apart, how stiff)"""
    out = []
    n = len(ids)
    for (da, db), kind in (((1, 0), "thread"), ((0, 1), "thread"), ((1, 1), "bias"), ((1, -1), "bias"), ((2, 0), "bend"), ((0, 2), "bend"), ((4, 0), "wide"), ((0, 4), "wide"),
                          # (a long way along a thread is never further than the thread is long: without these it creeps)
                          ((8, 0), "far"), ((0, 8), "far"), ((24, 0), "far"), ((0, 24), "far"), ((52, 0), "far"), ((0, 52), "far"), ((16, 16), "far"), ((16, -16), "far")):
        a, b = np.meshgrid(np.arange(n), np.arange(n), indexing="ij")
        ok = (a + da < n) & (b + db < n) & (b + db >= 0)
        a, b = a[ok], b[ok]
        i, j = ids[a, b], ids[a + da, b + db]
        ok = (i >= 0) & (j >= 0)
        colour = ((a // da) if da else (b // abs(db))) % 2  # (two groups are enough: a link's ends are a step apart)
        for c in (0, 1):
            m = ok & (colour == c)
            out.append((i[m], j[m], kind))
    return out


def gathered(x, s, t, solid, held, gap, peak=0.0):
    """where what the agal holds lies: smooth over the forehead, and from the temples back what is over
    gathered evenly, as an elastic would. peak: how far the fold's middle stands off the forehead, m"""
    # round the head at the cord's height: how far round, and where
    an = np.linspace(0, np.pi, 90)
    ring = []
    for a in an:
        d = np.array([np.sin(a), 0, np.cos(a)])
        o = np.array([0, 0, 0.06]) + d * 0.16
        for _ in range(80):
            o[1] = CORD[0] + CORD[1] * (0.155 - o[2])
            far, _ = solid.at(o[None])
            if far[0] < gap + 0.0004:
                break
            o = o - d * max(0.0006, (far[0] - gap) * 0.7)
        ring.append(o)
    ring = np.array(ring)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))])
    # round the same places on the flat cloth
    mid = 0.5 * t[held & (np.abs(s) < 0.02) & (t > 0.1)].mean()
    way = np.arctan2(np.abs(s), mid - t)
    flat = np.linspace(0, np.pi, 40)
    r = np.array([np.median(np.hypot(s, t - mid)[held & (np.abs(way - a) < 0.12)]) if (held & (np.abs(way - a) < 0.12)).any() else np.nan for a in flat])
    ok = ~np.isnan(r)
    r = np.interp(flat, flat[ok], r[ok])
    q = np.stack([r * np.sin(flat), r * np.cos(flat)], 1)
    length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
    FREE = 0.070
    a = np.interp(way, flat, length)
    a = np.where(np.abs(s) < 0.09, np.where(t < mid, np.abs(s), a), a)
    a = np.where(a < FREE, a, FREE + (a - FREE) * (along[-1] - FREE) / max(0.01, length[-1] - FREE))
    p = np.stack([np.sign(s + 1e-9) * np.interp(a, along, ring[:, 0]), np.interp(a, along, ring[:, 1]), np.interp(a, along, ring[:, 2])], 1)
    # (its edge arches a little over the brows)
    p[:, 1] += np.where((t < 0.02) & (cord_height(x) < -0.004), -0.011 - 0.020 * (np.abs(s) / FREE) ** 2 + 0.7 * t, np.clip(cord_height(x), -0.02, 0.02))
    for _ in range(4):
        far, out = solid.at(p)
        p -= (out * [1, 0.0, 1]) * (far - gap)[:, None]
    # the pressed point: the fold's middle forward and a little up, falling away to either side of it
    point = peak * np.clip(1 - np.abs(s) / 0.048, 0, 1) ** 1.3 * (t < 0.02)
    p[:, 2] += point
    p[:, 1] += 0.55 * point
    return p


def hang(fig, solid, say, n=104, seed=3, peek=None, ends=("front", "front"), peak=0.0):
    """points as the man stands easy, faces, and where on the flat cloth each point is (m: along the fold from its
    middle, and in from it). ends, peak: as in DRAPES"""
    ab, faces, ids = sheet(n)
    s = (ab[:, 0] - ab[:, 1]) / np.sqrt(2)
    t = SIDE / np.sqrt(2) - (ab[:, 0] + ab[:, 1]) / np.sqrt(2)
    rng = np.random.default_rng(seed)
    # ---- laid over the head: back along its middle line, and down either side of that
    path = []
    # (its outline from the forehead over the crown and down the back, felt for from outside)
    for a in np.linspace(0.10, np.pi - 0.05, 60):
        o = np.array([0, 1.655, 0.060]) + 0.30 * np.array([0, np.sin(a), np.cos(a)])
        w = np.array([0, 1.655, 0.060]) - o
        w /= np.linalg.norm(w)
        for _ in range(60):
            far, _ = solid.at(o[None])
            if far[0] < 0.006:
                break
            o = o + w * max(0.001, far[0] - 0.005)
        path.append(o)
    for y in np.arange(path[-1][1] - 0.02, 0.9, -0.02):
        o = np.array([0, y, -0.38])
        for _ in range(60):
            far, _ = solid.at(o[None])
            if far[0] < 0.012 or o[2] > path[-1][2] - 0.004:
                break
            o = o + [0, 0, max(0.001, min(0.03, far[0] - 0.01))]
        path.append(np.array([0, y, min(o[2], path[-1][2] + 0.01)]))
    path = np.array(path)
    long_ = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    mid = np.stack([np.interp(t, long_, path[:, k]) for k in range(3)], 1)
    # to the side: a quarter round as wide as a head, then straight down, a little outward
    R = 0.088
    q = np.minimum(np.abs(s) / R, np.pi / 2)
    fall = np.maximum(0, np.abs(s) - R * np.pi / 2)
    x = np.stack([np.sign(s) * (R * np.sin(q) + fall * 0.22), mid[:, 1] - R * (1 - np.cos(q)) - fall * 0.95, mid[:, 2] - 0.055 * (1 - np.cos(q)) * step(0.25, 0.0, t)], 1)
    x += rng.normal(0, 0.0008, x.shape)
    L = links(ids)
    rest = [np.linalg.norm(ab[i] - ab[j], axis=1) * (1.02 if kind == "far" else 1) for i, j, kind in L]
    soft = dict(thread=0.0, bias=3e-7, bend=2.5e-5, wide=1e-4, far=0.0)
    v = np.zeros_like(x)
    dt = 1 / 480
    front = (t < 0.02) & (np.abs(s) < 0.07)
    held = np.zeros(len(x), bool)
    hold = x.copy()
    end = np.clip((np.abs(s) - 0.42) / 0.3, 0, 1) * np.clip(1 - t / 0.25, 0, 1)
    # (thrown back, more of it is taken hold of: the whole side goes over the shoulder)
    more = np.clip((np.abs(s) - 0.30) / 0.3, 0, 1) * np.clip(1 - t / 0.40, 0, 1)
    side = [(end if way == "front" else more) * (np.sign(s) == d) for d, way in zip((1, -1), ends)]
    GAP = 0.0045
    settle, total = 1200, 3600
    for k in range(total):
        early = k < settle
        f = np.zeros_like(x)
        f[:, 1] = -9.81
        if k < 1700:
            for d, way, on in zip((1, -1), ends, side):
                if way == "front":
                    # brought forward and in, over the chest
                    f[:, 0] += on * (d * 0.135 - x[:, 0]) * 26
                    f[:, 2] += on * (0.23 - x[:, 2]) * 22
                else:
                    if way == "back":
                        # thrown back: lifted out sideways clear of the shoulder, carried round behind it, and laid in
                        # on the back, where it's let go
                        to, pull = ((d * 0.34, 1.95, 0.02), 60) if k < 500 else ((d * 0.22, 1.90, -0.34), 60) if k < 1100 else ((d * BACK[0], None, BACK[1]), 26)
                    elif way in ("up", "crossed"):
                        # folded up: lifted out sideways, up past the agal, and laid down on the crown, where it's let go
                        o = 0.035 if way == "up" else -0.085
                        to, pull = ((d * 0.30, 1.90, 0.10), 60) if k < 500 else ((d * 0.16, 2.06, 0.06), 60) if k < 900 else ((d * o, 2.00, 0.02), 60) if k < 1250 else ((d * o, None, -0.01), 40)
                    else:
                        # across: lifted forward, carried under the chin to the other shoulder, and dropped behind it
                        o = 0.055 if way == "round" else 0
                        to, pull = ((d * 0.16, 1.62 + o, 0.30), 60) if k < 450 else ((-d * 0.10, 1.60 + o, 0.27), 60) if k < 800 else ((-d * 0.25, 1.68, 0.02), 60) if k < 1100 else ((-d * 0.21, 1.64, -0.22), 60) if k < 1400 else ((-d * 0.16, None, -0.23), 30)
                    for c in range(3):
                        if to[c] is not None:
                            f[:, c] += on * (to[c] - x[:, c]) * pull
        v = (v + f * dt) * (0.985 if early else 0.992 if k < total - 900 else 0.98)
        v = np.clip(v, -1.6, 1.6)
        if k == 0:
            # the agal goes on, and what is under it is held to the head; and the fold on the forehead stays
            c = cord_height(x)
            held = (np.abs(c) < 0.0065) & (np.linalg.norm(x[:, [0, 2]] - [0, 0.06], axis=1) < 0.14) | front
            hold = gathered(x, s, t, solid, held, GAP, peak)
            if say:
                say("      held by the agal: %d" % held.sum())
        y = x + v * dt
        # (stiffer while it falls into place, or it lands crumpled)
        ease = 1 if k > 1500 else 0.12 if k < 900 else 0.12 + 0.88 * (k - 900) / 600
        for (i, j, kind), r in zip(L, rest):
            e = y[j] - y[i]
            l = np.linalg.norm(e, axis=1)
            c = (l - r)
            if kind in ("bend", "wide"):
                c = np.minimum(c, 0)  # (cloth folds, but not to a point)
            elif kind == "far":
                c = np.maximum(c, 0)
            m = c / (2 + soft[kind] * (ease if kind != "bias" else 1) / dt ** 2) / np.maximum(l, 1e-9)
            e *= m[:, None]
            y[i] += e
            y[j] -= e
        if k == 1690 and any(e in ("up", "crossed") for e in ends):
            # (and stays: tucked under the cord, and lying on the cloth there)
            up = (cord_height(y) > 0.012) & (np.maximum.reduce(side) > 0.05) & ~held
            hold[up], held = y[up], held | up
        w = min(1.0, k / 240)
        y[held] = y[held] * (1 - w) + hold[held] * w
        # off the head, the robe and itself
        far, out = solid.at(y)
        # (clear of the robe by more, which moves under it, most of all where the arms begin)
        deep = GAP + 0.0065 * step(1.56, 1.46, y[:, 1]) + 0.007 * step(0.10, 0.17, np.abs(y[:, 0])) * step(1.50, 1.40, y[:, 1]) - far
        on = deep > 0
        y[on] += out[on] * deep[on, None]
        move = y[on] - x[on]
        lift = (move * out[on]).sum(1, keepdims=True) * out[on]
        y[on] = x[on] + lift + (move - lift) * (0.75 if early else 0.35)
        if k % 3 == 0 and k > 300:
            tr = cKDTree(y)
            pairs = tr.query_pairs(0.0075, output_type="ndarray")
            if len(pairs):
                i, j = pairs.T
                near = np.abs(ab[i] - ab[j]).max(1) < 0.03
                i, j = i[~near], j[~near]
                e = y[j] - y[i]
                l = np.maximum(1e-6, np.linalg.norm(e, axis=1))
                e *= ((0.0075 - l) / l * 0.25)[:, None]
                np.add.at(y, j, e)
                np.add.at(y, i, -e)
        v = (y - x) / dt
        x = y
        if peek and k in peek:
            peek[k] = x.copy()
        if say and k % 600 == 599:
            say("      hanging: moving %.1f mm/s, lowest behind %.3f, ends %.3f" % (1000 * np.linalg.norm(v, axis=1).mean(), x[np.argmin(np.abs(s) + 0 * t + (t < 0.8) * 9), 1], x[np.abs(s) > 0.8, 1].min()))
    return x, faces, np.stack([s, t], 1)


# An arm held up under it (raised()): how far from hanging and which way out from straight ahead the upper arm goes, how
# far the elbow is bent, degrees. The game shows as much of each as the arm is up that way (people/scarf.ts).
LIFTS = {"ahead": (52, 4, 55), "aside": (86, 78, 85)}
SLEEVE = ((0.0, 0.070), (0.6, 0.064), (1.0, 0.062), (2.0, 0.046))   # half a sleeve's thickness, by joints from the shoulder down


def arms_at(fig, mats, k, lift):
    """the shoulder, elbow and wrist of each arm (left, right) as it's lifted, k of the way up from hanging"""
    names, out = fig.skel.names, []
    up, way, bend = np.radians(LIFTS[lift])
    for s, d in (("l", 1), ("r", -1)):
        S, E, H = (mats[names.index(f"{b}_{s}")][:3, :3] @ fig.skel.p[names.index(f"{b}_{s}")] + mats[names.index(f"{b}_{s}")][:3, 3] for b in ("upperarm", "lowerarm", "hand"))
        a = (E - S) / np.linalg.norm(E - S)
        flat = np.array([d * np.sin(way), 0, np.cos(way)])
        to = flat * np.sin(up) - np.array([0, np.cos(up), 0])
        ang = np.arccos(np.clip(a @ to, -1, 1))
        u = (np.sin((1 - k) * ang) * a + np.sin(k * ang) * to) / np.sin(ang)
        # (the forearm bent up in the plane the arm's lifted in)
        over = np.array([0, 1.0, 0]) - u * u[1]
        over /= np.linalg.norm(over)
        b = bend * k
        out.append(np.array([S, S + u * np.linalg.norm(E - S), S + u * np.linalg.norm(E - S) + (u * np.cos(b) + over * np.sin(b)) * np.linalg.norm(H - E)]))
    return out


# How the game has a headcloth's point go with the arm it lies on (people/scarf.ts, the same numbers): with it to here
# from hanging, never past there, radians. What the cloth really does besides is what's kept of raised().
WITH, MOST = 0.22, 0.42


def turned_about(v, axis, a):
    axis = np.broadcast_to(axis, v.shape)
    return v * np.cos(a) + np.cross(axis, v) * np.sin(a) + axis * (axis * v).sum(1, keepdims=True) * (1 - np.cos(a))


def by_bones(fig, mats, x, n, W, lift):
    """where the game's bones alone have the hung cloth's points (and how they face) once the arms are lifted"""
    names = fig.skel.names
    rest = fig.st.rest(x, W, mats)
    x, n = x.copy(), n.copy()
    for s, J0, J1 in zip("lr", arms_at(fig, mats, 0, lift), arms_at(fig, mats, 1, lift)):
        on = [i for i, b in enumerate(names) if b.endswith("_" + s) and b.startswith(("upperarm", "lowerarm", "hand"))]
        w = W[:, on].sum(1)
        i = np.nonzero(w > 1e-4)[0]
        M = np.einsum("nb,bij->nij", W[i][:, on] / w[i, None], mats[on])
        at = np.einsum("nij,nj->ni", M[:, :3, :3], rest[i]) + M[:, :3, 3]
        a, b = ((J[1] - J[0]) / np.linalg.norm(J[1] - J[0]) for J in (J0, J1))
        ax = np.cross(a, b)
        ax /= np.linalg.norm(ax)
        ang = np.arccos(np.clip(a @ b, -1, 1))
        # (up with the arm, and back down by what's more than the cloth goes with it)
        up = np.arccos(np.clip(-b[1], -1, 1))
        less = max(0.0, up - WITH - (MOST - WITH) * (1 - np.exp((WITH - up) / (MOST - WITH))))
        back = np.cross(b, [0, -1.0, 0])
        back /= np.linalg.norm(back)
        go = lambda v: turned_about(turned_about(v, ax, ang), back, less)
        x[i] += (go(at - J0[0]) + J0[0] - at) * w[i, None]
        n[i] += (go(n[i]) - n[i]) * w[i, None]
    return x, n / np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True))


def lifts(w, name, fig, mats, body, lies, robe, x, faces, st):
    """how far each point of the hung cloth goes when the arms are lifted under it, for each of LIFTS"""
    key = os.path.join(w.cache, name + ".lift.npz")
    source = "".join(inspect.getsource(f) for f in (raised, arms_at, links, sheet))
    sig = hashlib.md5((source + repr((LIFTS, SLEEVE))).encode() + np.round(x, 5).tobytes()).hexdigest()
    if os.path.exists(key):
        z = np.load(key)
        if str(z["sig"]) == sig:
            return {k: z[k] for k in LIFTS}
    arm = np.array([n.startswith(("upperarm", "lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky")) for n in fig.skel.names])
    f2 = robe.lods[0]
    trunk = [(body, [q for q in fig.faces if max(q) < 13380 and fig.w[q][:, arm].sum(1).max() < 0.5]), (lies, f2[robe.W[f2][:, :, arm].sum(2).max(1) < 0.5].tolist())]
    solid = Solid(trunk, (-0.5, 0.80, -0.36), (0.5, 1.86, 0.40), keep=os.path.join(w.cache, "trunk.solid.npz"))
    ab, _, ids = sheet(ids_of(len(x)))
    out = {k: raised(fig, solid, mats, x, faces, st, ids, ab, k, w.say) - x for k in LIFTS}
    np.savez_compressed(key, sig=sig, **out)
    return out


def kept_on(d, M):
    """an end that slid off its shoulder as the arms went up (half a metre down, in the reckoning: a man's stays where he
    threw it, or he'd put it back) goes as the cloth round it does"""
    far = np.linalg.norm(d, axis=1)
    slid = far > 0.24
    if not slid.any():
        return d
    for _ in range(200):
        more = (M @ slid.astype(float) > 0) & (far > 0.08)
        if not (more & ~slid).any():
            break
        slid |= more
    d = np.where(slid[:, None], d[~slid].mean(0), d)
    for _ in range(3000):
        d[slid] = (M @ d)[slid]
    return d


def ids_of(points):
    """how many steps along the thread a folded square of so many points has"""
    return int(round((np.sqrt(8 * points + 1) - 3) / 2))


def raised(fig, trunk, mats, x, faces, st, ids, ab, lift, say):
    """the hung cloth x again once both arms have been lifted under it; trunk: what it lies on but the arms (Solid)"""
    L = links(ids)
    rest = [np.linalg.norm(ab[i] - ab[j], axis=1) * (1.02 if kind == "far" else 1) for i, j, kind in L]
    soft = dict(thread=0.0, bias=3e-7, bend=2.5e-5, wide=1e-4, far=0.0)
    held = x[:, 1] > 1.60
    hold, v, dt, GAP = x.copy(), np.zeros_like(x), 1 / 480, 0.0045
    first, _ = trunk.at(x)
    ups, total = 1500, 2900
    for k in range(total):
        arms = arms_at(fig, mats, step(0, 1, k / ups), lift)
        v[:, 1] -= 9.81 * dt
        v = np.clip(v * (0.99 if k < total - 900 else 0.97), -2.0, 2.0)
        y = x + v * dt
        for (i, j, kind), r in zip(L, rest):
            e = y[j] - y[i]
            l = np.linalg.norm(e, axis=1)
            c = l - r
            if kind in ("bend", "wide"):
                c = np.minimum(c, 0)
            elif kind == "far":
                c = np.maximum(c, 0)
            m = c / (2 + soft[kind] / dt ** 2) / np.maximum(l, 1e-9)
            e *= m[:, None]
            y[i] += e
            y[j] -= e
        y[held] = hold[held]
        # off the trunk and the robe on it
        far, out = trunk.at(y)
        deep = np.minimum(GAP + 0.0065 * step(1.56, 1.46, y[:, 1]), np.maximum(first, GAP)) - far
        on = deep > 0
        move = y[on] - x[on]
        lift_ = np.maximum(deep[on], 0)[:, None] * out[on]
        n_ = out[on]
        slide = move - (move * n_).sum(1, keepdims=True) * n_
        y[on] = y[on] + lift_ - slide * 0.3
        # and off the arms
        for J in arms:
            for q in (0, 1):
                a, d = J[q], J[q + 1] - J[q]
                t = np.clip((y - a) @ d / (d @ d), 0, 1)
                o = y - a - t[:, None] * d
                l = np.linalg.norm(o, axis=1)
                r = np.interp(q + t, [z[0] for z in SLEEVE], [z[1] for z in SLEEVE]) + 0.007
                on = l < r
                if on.any():
                    n_ = o[on] / np.maximum(l[on], 1e-6)[:, None]
                    move = y[on] - x[on]
                    slide = move - (move * n_).sum(1, keepdims=True) * n_
                    y[on] += n_ * (r - l)[on, None] - slide * 0.3
        if k % 3 == 0:
            pairs = cKDTree(y).query_pairs(0.0075, output_type="ndarray")
            if len(pairs):
                i, j = pairs.T
                near = np.abs(ab[i] - ab[j]).max(1) < 0.03
                i, j = i[~near], j[~near]
                e = y[j] - y[i]
                l = np.maximum(1e-6, np.linalg.norm(e, axis=1))
                e *= ((0.0075 - l) / l * 0.25)[:, None]
                np.add.at(y, j, e)
                np.add.at(y, i, -e)
        v = (y - x) / dt
        x = y
    if say:
        say("      arms %s: moving %.1f mm/s" % (lift, 1000 * np.linalg.norm(v, axis=1).mean()))
    return x


ARMS = 27.0                    # how far down the arms are as it's hung (degrees): nearly at the sides, as they mostly are
LONG = SIDE * np.sqrt(2)       # the fold, end to end


def oval(p, faces, up=(-0.005, 0, 0.005), lean=(0.0, 0.0)):
    """how far out from the head's middle the cloth is all round at the agal's height, as a stiff ring spans it: at 56 places.
    lean: how the ring is tipped (its front up, the wearer's left side up: a metre a metre)"""
    t = parts.tree(p, faces)
    a = np.linspace(0, 2 * np.pi, 56, endpoint=False)
    far = np.full(56, np.nan)
    for i, q in enumerate(a):
        d = np.array([np.sin(q), 0, np.cos(q)])
        for dy in up:
            o = np.array([0, CORD[0] + CORD[1] * (0.155 - 0.06 - np.cos(q) * 0.09) + (lean[0] * np.cos(q) + lean[1] * np.sin(q)) * 0.09 + dy, 0.06])
            h = t.ray_cast((o + d * 0.14).tolist(), (-d).tolist(), 0.12)
            if h[0] is not None:
                far[i] = np.nanmax([far[i], 0.14 - h[3]])
    far = np.interp(a, a[~np.isnan(far)], far[~np.isnan(far)], period=2 * np.pi)
    # (it's drawn tight: in on the bunches, where the cloth gives, rather than out round them)
    c = np.fft.rfft(np.minimum(far, np.median(far) + 0.012))
    c[3:] = 0
    return a, np.fft.irfft(c, 56)


def turned_over(x, faces, st, ends, solid=()):
    """which points show their other side: those of an end thrown back where it looks in at the wearer.
    solid: what it's worn on (trees): where one side of the cloth has plainly more open air than the other, that
    settles it (an end rounding the shoulder looks neither in nor out)"""
    if not {"back", "up", "crossed"} & set(ends):
        return np.zeros(len(x), bool)
    q = np.array([(list(f) + [f[-1]])[:4] for f in faces])
    n = np.cross(x[q[:, 2]] - x[q[:, 0]], x[q[:, 3]] - x[q[:, 1]])
    n /= np.maximum(1e-12, np.linalg.norm(n, axis=1, keepdims=True))
    mid = x[q].mean(1)
    # (out: from the head's middle up there, from the body's middle line below)
    out = mid - np.where(mid[:, 1:2] > 1.52, [[0, 1.60, 0.04]], np.stack([0 * mid[:, 0], mid[:, 1], 0 * mid[:, 0] - 0.03], 1))
    out /= np.maximum(1e-9, np.linalg.norm(out, axis=1, keepdims=True))
    looks = np.zeros(len(x))
    count = np.zeros(len(x))
    for k in range(4):
        np.add.at(looks, q[:, k], (n * out).sum(1))
        np.add.at(count, q[:, k], 1)
    # (a fold's inside looks in too: only where the cloth round about does)
    looks = cloth.smooth(looks / np.maximum(1, count), cloth.neighbours(len(x), faces), 24, 0.5)
    s = st[:, 0]
    mine = np.zeros(len(x), bool)
    for d, way in zip((1, -1), ends):
        mine |= (way in ("back", "up", "crossed")) & (s * d > 0.16)
    if solid and mine.any():
        vn = np.zeros(x.shape)
        for k in range(4):
            np.add.at(vn, q[:, k], n)
        vn /= np.maximum(1e-12, np.linalg.norm(vn, axis=1, keepdims=True))
        ids = np.flatnonzero(mine)
        trees = [parts.tree(x, faces), *solid]
        air = np.zeros(len(x))
        air[ids] = parts.occlusion(x[ids], vn[ids], trees, rays=16, reach=0.30) - parts.occlusion(x[ids], -vn[ids], trees, rays=16, reach=0.30)
        air = cloth.smooth(air, cloth.neighbours(len(x), faces), 10, 0.5)
        looks = np.where(np.abs(air) > 0.12, air, looks)
    return (looks < -0.05) & mine


def other_side(P, turned, n, mats):
    """the piece again with the faces of its turned points looking the other way, on points of their own (the same
    places, their normals turned): what's seen there is then an outside like any other. Its levels are kept as
    they are: they are thinned before this, while the cloth is still one sheet"""
    T = np.concatenate(P.lods)
    turn = turned[T].sum(1) >= 2
    used = np.unique(T[turn])
    twin = np.full(len(P.p), -1)
    twin[used] = len(P.p) + np.arange(len(used))
    T = np.where(turn[:, None], twin[T][:, ::-1], T)
    both = lambda a: np.concatenate([a, a[used]])
    uv = both(P.uv)
    Q = parts.Part(P.name, P.sex, both(P.p), T.tolist(), [uv[t] for t in T], both(P.W), parts.HEAD, P.tile, pose=both(P.pose), moves={k: np.concatenate([v, v[used] * (-1 if k.endswith("_n") else 1)]) for k, v in P.moves.items()})
    cut = np.cumsum([0] + [len(l) for l in P.lods])
    Q.lods = [Q.tris[a: b] for a, b in zip(cut, cut[1:])]
    n = both(n)
    n[len(P.p):] *= -1
    Q.set_normals(n[Q.src], mats)
    return Q


def mended(P, only=None):
    """its near and middle levels without the slits the crown and what hangs from it were left with, each thinned by itself:
    a man's hair showed through them, once the agal sat higher or there was none, and single dots of a dark robe.
    only: which of its points it's about, if not all of them"""
    _, at = np.unique(np.round(P.pose, 6), axis=0, return_inverse=True)
    at = at.ravel()
    for l in (0, 1):
        T = P.lods[l] if only is None else P.lods[l][only[P.lods[l]].all(1)]
        half = {(at[a], at[b]): (a, b) for t in T for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])) if at[a] != at[b]}
        # (round each hole the way its missing triangles would go)
        go = {}
        for (a, b), (i, j) in half.items():
            if (b, a) not in half:
                go.setdefault(b, []).append((a, j, i))
        loops = []
        while go:
            s = next(iter(go))
            path, on = [], {}
            v = s
            while v in go:
                if v in on:
                    k = on[v]
                    loops.append(path[k:])
                    for q, _ in path[k:]:
                        del on[q]
                    path = path[:k]
                on[v] = len(path)
                w, i, _ = go[v].pop()
                if not go[v]:
                    del go[v]
                path.append((v, i))
                v = w
            if v in on:
                loops.append(path[on[v]:])
        # (what's as large as a hand is its own edge, or an opening between two folds)
        size = lambda t: np.linalg.norm(np.cross(P.pose[t[1]] - P.pose[t[0]], P.pose[t[2]] - P.pose[t[0]])) / 2
        new = []
        for q in loops:
            made = filled(P.pose, [i for _, i in q]) if len(q) < 60 else []
            if sum(map(size, made)) < 0.004:
                new += made
        # (and those between cloth facing one way and the other, which have no way round)
        edges = {}
        for t in np.concatenate([T, new]) if new else T:
            for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                if at[a] != at[b]:
                    edges.setdefault((min(at[a], at[b]), max(at[a], at[b])), []).append((a, b))
        by = {}
        for (a, b), e in edges.items():
            if len(e) == 1:
                i, j = e[0] if at[e[0][0]] == a else e[0][::-1]
                by.setdefault(a, []).append((b, i))
                by.setdefault(b, []).append((a, j))
        seen = set()
        for s in by:
            path, v = [], s
            while v not in seen and len(by[v]) == 2:
                seen.add(v)
                path.append(by[v][0][1])
                on = [w for w, _ in by[v] if w not in seen]
                v = on[0] if on else s
            if 2 < len(path) < 24 and v == s:
                made = filled(P.pose, path)
                if sum(map(size, made)) < 0.004:
                    new += made
        if new:
            P.lods[l] = np.concatenate([P.lods[l], new])
    P.tris = P.lods[0]
    return P


def filled(v, ring):
    """the smallest triangles that close a ring of points"""
    n = len(ring)
    if n < 3:
        return []
    q = v[ring]
    area = lambda i, j, k: np.linalg.norm(np.cross(q[j] - q[i], q[k] - q[i])) + 1e-6 * np.linalg.norm(q[k] - q[i])
    best, by = np.zeros((n, n)), np.zeros((n, n), int)
    for d in range(2, n):
        for i in range(n - d):
            c = [best[i, j] + best[j, i + d] + area(i, j, i + d) for j in range(i + 1, i + d)]
            by[i, i + d] = i + 1 + int(np.argmin(c))
            best[i, i + d] = min(c)
    out, todo = [], [(0, n - 1)]
    while todo:
        i, k = todo.pop()
        if k - i < 2:
            continue
        j = by[i, k]
        out.append([ring[i], ring[j], ring[k]])
        todo += [(i, j), (j, k)]
    return out


def ghutra(w, name="ghutra"):
    """the whole of it as a piece (wardrobe.Made), worn one of the ways in DRAPES: hung, thinned, its folds and
    stitches in its pictures"""
    from wardrobe import Made
    how = DRAPES[name]
    fig = w.figs["m"]
    mats = fig.st.easy(arms=ARMS)
    robe = w.finished("dishdasha").part
    lies = rig.skin(robe.p, robe.W, mats)
    body = rig.skin(fig.rest, fig.w, mats)[:13380]
    under = [(body, fig.faces), (lies, robe.lods[0].tolist())]
    key = os.path.join(w.cache, name + ".sim.npy")
    # (hung again whenever how it's hung is changed, not only when SOLVER is remembered)
    source = "".join(inspect.getsource(f) for f in (hang, gathered, links, sheet))
    sig = hashlib.md5(repr((SOLVER, how["ends"], how["peak"], how.get("seed", 3), BACK)).encode() + source.encode() + np.round(lies, 4).tobytes()).hexdigest()
    done = np.load(key, allow_pickle=True).item() if os.path.exists(key) else None
    if done and done["sig"] == sig:
        x, faces, st = done["x"], done["faces"], done["st"]
    else:
        solid = Solid(under, (-0.5, 0.80, -0.36), (0.5, 1.86, 0.40), keep=os.path.join(w.cache, "ghutra.solid.npz"))
        x, faces, st = hang(fig, solid, w.say, seed=how.get("seed", 3), ends=how["ends"], peak=how["peak"])
        np.save(key, dict(sig=sig, x=x, faces=faces, st=st))
    go = lifts(w, name, fig, mats, body, lies, robe, x, faces, st)
    M = cloth.neighbours(len(x), faces)
    go = {k: cloth.subdivide(cloth.smooth(kept_on(d, M), M, 2, 0.5), faces)[0] for k, d in go.items()}
    x = cloth.smooth(x, M, 2, 0.5)
    x, faces, _, st = cloth.subdivide(x, faces, None, st)
    faces = [q[::-1] for q in faces]  # (its outside out)
    # pressed in under the agal (one agal goes on them all: the first's ring is the others')
    a, ring = kept = oval(x, faces) if name == "ghutra" else w.finished("ghutra").extra["ring"]
    d = x[:, [0, 2]] - [0, 0.06]
    r = np.linalg.norm(d, axis=1)
    out = np.maximum(0, r - np.interp(np.arctan2(d[:, 0], d[:, 1]), a, ring, period=2 * np.pi)) * step(0.030, 0.014, np.abs(cord_height(x)))
    x[:, [0, 2]] -= d * (out / np.maximum(r, 1e-6))[:, None]
    # and at the temples it falls from the agal, where the held fold would have it stand out like a roof
    below = -cord_height(x)
    room = np.interp(np.arctan2(d[:, 0], d[:, 1]), a, ring, period=2 * np.pi)
    d = x[:, [0, 2]] - [0, 0.06]
    r = np.linalg.norm(d, axis=1)
    much = 0.55 * step(0.004, 0.02, below) * step(0.20, 0.03, below) * step(-0.05, 0.02, x[:, 2])
    x[:, [0, 2]] -= d * (np.maximum(0, r - room - 0.012) * much / np.maximum(r, 1e-6))[:, None]
    if how["peak"] > 0.01:
        # the pressed peak: the fold's edge drawn down over the middle of the forehead, and out to a point below the
        # agal, far enough to be seen from the side. What's under the cord stays under it (it grew out over it: the
        # lower ring was gone in front)
        k = how["peak"] * np.clip(1 - np.abs(st[:, 0]) / 0.050, 0, 1) ** 1.25 * step(0.034, 0.010, st[:, 1])
        x[:, 1] -= 0.65 * k
        x[:, 2] += 1.25 * k * step(-2.0 * THICK, -3.0 * THICK, cord_height(x))
    # what it goes with: the head down to the jaw, and then what it lies on; hanging free of that, the chest
    far, at = cKDTree(lies).query(x, k=24)
    near = 1 / (far + 0.02) ** 2
    on = (robe.W[at] * near[..., None]).sum(1) / near.sum(1)[:, None]
    names = fig.skel.names
    arm = np.array([n.startswith(("upperarm", "lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky")) for n in names])
    leg = np.array([n.startswith(("thigh", "calf", "foot", "ball")) for n in names])
    keeps = step(1.10, 1.22, x[:, 1]) * step(0.07, 0.03, far[:, 0])
    over = on[:, arm].sum(1) * (1 - keeps)
    on[:, arm] *= keeps[:, None]
    low = on[:, leg].sum(1)
    on[:, leg] = 0
    on[:, names.index("spine_02")] += over + low
    k = step(1.46, 1.585, x[:, 1])
    n = (1 - k) * k * 1.2
    W = on * np.clip(1 - k - n, 0, 1)[:, None]
    W[:, names.index("Head")] += k
    W[:, names.index("neck_01")] += n
    W = cloth.smooth(W, cloth.neighbours(len(x), faces), 12, 0.6)
    W /= W.sum(1, keepdims=True)
    if any(e != "front" for e in how["ends"]):
        # An end thrown back lies on the tail, and each went by the bones of its own stretch of the sheet: as soon
        # as the man stood otherwise than he was hung, the edge under came through the cloth over it (a grey patch
        # on the shoulder blade). Below the neck what lies together goes together, whichever layer it is.
        near = cKDTree(x).query_ball_point(x, 0.05)
        k = step(1.58, 1.50, x[:, 1])[:, None]
        for _ in range(6):
            W = W * (1 - k) + np.array([W[j].mean(0) for j in near]) * k
        W /= W.sum(1, keepdims=True)
    rest = fig.st.rest(x, W, mats)
    uv = np.stack([st[:, 0] / LONG + 0.5, 1 - st[:, 1] / (LONG / 2)], 1) * [0.985, 0.97] + [0.0075, 0.015]
    P = parts.Part(name, "m", rest, faces, [uv[q] for q in faces], W, parts.HEAD, name, pose=x)
    # An end that's thrown back shows its other side: there the light is reckoned on that side (here for its picture,
    # and at the end its faces are turned to look that way: other_side)
    turned = turned_over(x, faces, st, how["ends"], [parts.tree(body, [q for q in fig.faces if max(q) < 13380]), parts.tree(lies, robe.tris)])[P.src]
    shade = P.shade
    PICTURE = how["size"]
    fine = shade(P.tris)
    flat = st[P.src]
    # its open edges keep their line: they're what is seen against the robe. (The crown has a share of its own, being
    # smooth but seen against the sky; the two part under the agal.)
    top = (cord_height(P.pose) > 0)[P.tris].any(1)
    levels = []
    # (as many as the kit keeps of it, pack.py's NEAR, MIDDLE and FAR: thinned again there, turned faces would part)
    for part, goal in ((P.tris[top], (400, 160, 40)), (P.tris[~top], (1790, 725, 180))):
        for k, (g, e) in enumerate(zip(goal, (0.02, 0.08, 0.4))):
            part = parts.simplify(P.pose, part, fine, g, e, None, (0.35, 0.35, 0.35))
            levels.append(part)
    P.lods = [np.concatenate([levels[k], levels[k + 3]]) for k in range(3)]
    low = shade(P.lods[0])
    P.set_normals(low, mats)
    # what the game's bones leave out of a lifted arm: how much further each point goes, and how it turns to face, as the
    # chest has it at rest
    chest = mats[names.index("spine_03")][:3, :3]
    for k, d in go.items():
        a, n0 = by_bones(fig, mats, P.pose, low, P.W, k)
        b = P.pose + d[P.src]
        P.moves[k], P.moves[k + "_n"] = (b - a) @ chest, (P.shade(P.lods[0], b) - n0) @ chest
        w.say("      arms %s: moved on by up to %.0f mm" % (k, 1000 * np.linalg.norm(b - a, axis=1).max()))
    sky = parts.occlusion(P.pose, fine * np.where(turned, -1, 1)[:, None], [parts.tree(P.pose, P.tris), parts.tree(body, [q for q in fig.faces if max(q) < 13380])], reach=0.07, rays=24)
    xy, on_ = bake.normal_map(PICTURE, (P.pose, fine, P.uv, P.tris), (P.pose, low, P.uv, P.lods[0]))
    sh, at = bake.raster(P.uv, P.tris, PICTURE, sky[:, None], flat)[:2]
    # a hem down the two open sides, turned in and stitched; the fold on the forehead pressed to a crease
    edge = (LONG / 2 - at[..., 1] - np.abs(at[..., 0])) / np.sqrt(2)
    hem = 0.0009 * step(0.0105, 0.0085, edge)
    # (no narrower than the picture can draw it on the slant, which these edges are: finer, it was a row of dashes from 3 m)
    dot = LONG / PICTURE[0]
    line = np.exp(-(((edge - 0.0095) / (1.25 * dot)) ** 2)) * 0.0016 / dot
    xy = xy + bake.slope(np.where(on_, ndimage.gaussian_filter(hem, 0.6), 0), LONG, (PICTURE[0], PICTURE[0]))[: PICTURE[1]]
    c = bake.NEUTRAL * np.clip(0.42 + 0.58 * sh[..., 0], 0, 1) * (1 - 0.24 * line) * (1 - 0.10 * step(2.5 * dot, 0, edge))
    # where a shemagh's red lies: 0 none, a third: its checks, more: the bands along the open edges (the shader draws the checks)
    band = lambda a, b: step(a - 0.0012, a + 0.0012, edge) * step(b + 0.0012, b - 0.0012, edge)
    red = 0.32 * step(0.065, 0.072, edge)
    for a, b in ((0.029, 0.034), (0.041, 0.053), (0.060, 0.065)):
        red = np.maximum(red, band(a, b))
    red *= 1 - np.maximum.reduce([band(0.022, 0.029), band(0.034, 0.041), band(0.053, 0.060), band(0.065, 0.072)])
    w.say("   ", name, len(P.tris), "->", [len(l) for l in P.lods], "turned:", int(turned.sum()))
    if turned.any():
        P = other_side(P, turned, low, mats)
    P.bound = True
    P.pose = rig.skin(P.p, P.W, fig.easy_mats)
    mended(P)
    return Made(P, name, PICTURE, bake.fill(bake.srgb(c)[..., None] * np.ones(3), on_), bake.fill(bake.encode_normal(xy), on_), bake.fill(red, on_), dict(ring=kept))


# the agal as it sits: level, pushed back off the forehead, a little askew (its front up, its left side up: a metre a metre)
AGALS = {"agal": (0.0, 0.0), "agal_back": (0.085, 0.0), "agal_askew": (0.02, 0.06)}
THICK = 0.0056                 # half a cord's thickness: a real one is a finger thick, no more


def agal(w, name="agal"):
    """two rings of black cord, one on the other, the upper one a little askew"""
    fig = w.figs["m"]
    G = w.finished("ghutra").part
    lean = AGALS[name]
    a, far = oval(G.pose, G.tris, lean=lean)
    # (finely, and thinned by leaving out whole places round it: thinned triangle by triangle, a cord had kinks)
    ROUND, IN = 240, 8
    c = np.zeros(ROUND // 2 + 1, complex)
    c[:len(a) // 2 + 1] = np.fft.rfft(far) * ROUND / len(a)
    a, far = np.linspace(0, 2 * np.pi, ROUND, endpoint=False), np.fft.irfft(c, ROUND)
    V, F, X = [], [], []
    for k, (up, r, turn) in enumerate(((-THICK * 0.80, THICK, 0.0), (THICK * 0.82, THICK * 0.98, 0.4))):
        out_ = far + 0.0010 + r * 0.8
        y = CORD[0] + CORD[1] * (0.155 - 0.06 - np.cos(a) * out_) + (lean[0] * np.cos(a) + lean[1] * np.sin(a)) * out_ + up + 0.0008 * np.sin(a + turn) * k
        mid = np.stack([np.sin(a) * out_, y, 0.06 + np.cos(a) * out_], 1)
        out = np.stack([np.sin(a), 0 * a, np.cos(a)], 1)
        n = k * ROUND * IN
        for j in range(IN):
            b = 2 * np.pi * j / IN
            V.append(mid + out * (np.cos(b) * r) + np.array([0, np.sin(b) * r * 1.02, 0]))
        for j in range(IN):
            for i in range(ROUND):
                i2, j2 = (i + 1) % ROUND, (j + 1) % IN
                F.append([n + j * ROUND + i, n + j * ROUND + i2, n + j2 * ROUND + i2, n + j2 * ROUND + i])  # (its outside out)
                X.append(np.array([[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]) / [ROUND, IN] * [1, 0.5] + [0, 0.5 * k])
    V = np.concatenate(V)
    W = np.zeros((len(V), len(fig.skel.names)))
    W[:, fig.bone("Head")] = 1
    size = (512, 64)
    made = w.shaped(name, "m", V, F, X, W, parts.GEAR, size, (900, 380, 84), ao=(0.35, 0.65))
    made.tile = made.part.tile = "agal"  # (one picture for them all)
    P = made.part
    at = {(int(i), round(u * ROUND), round(v * 2 * IN)): n for n, (i, (u, v)) in enumerate(zip(P.src, P.uv))}
    # (which way round the cord a level has faces, in eighths from straight out, upwards: not in where it lies on the cloth)
    for lv, (n, sides) in enumerate(((24, ((6, 7), (7, 8), (0, 1), (1, 2), (2, 3))), (12, ((6, 8), (0, 2), (2, 4))), (10, ((6, 8), (0, 2))))):
        T, step = [], ROUND // n
        for k in range(2):
            for i in range(0, ROUND, step):
                for j, j2 in sides:
                    q = [at[(k * ROUND * IN + y % IN * ROUND + x % ROUND, x, k * IN + y)] for x, y in ((i, j), (i, j2), (i + step, j2), (i + step, j))]
                    T += [[q[0], q[2], q[1]], [q[0], q[3], q[2]]]
        P.lods[lv] = np.array(T)
    w.say("   ", name, [len(l) for l in P.lods], "triangles")
    # wound of black wool: strands running slantwise round each
    u, v = np.meshgrid((np.arange(size[0]) + 0.5) / size[0], (np.arange(size[1]) + 0.5) / size[1] * 2 % 1)
    turns = (u * 132 + v * 2) % 1
    groove = np.abs(turns - 0.5) * 2
    made.colour = made.colour * (1 - 0.45 * groove[..., None] ** 3)
    lean = np.cos(turns * 2 * np.pi) * 0.55
    made.normal = bake.encode_normal(np.stack([lean, lean * 0.35], -1))
    # (and where the old festive kind was wound with gold thread: eight lengths of it. A plain one's second colour is its first)
    made.mask = np.clip((0.21 - np.abs(u * 8 % 1 - 0.5)) / 0.03, 0, 1)
    return made

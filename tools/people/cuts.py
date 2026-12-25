"""Everyday clothes in real cuts, and what makes a cut read as one: a hem turned under with cloth's own thickness, a
placket, a waistband with a belt through it, trousers that break on the shoe. Most start from a garment of
MakeHuman's packs (wardrobe.worn) and are re-cut here; the skirts and dresses are cut and hung (robes.py)."""
import numpy as np
from scipy import ndimage
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from PIL import Image

import bake
import cloth
import ease
import figure
import hats
import parts
import rig
import robes
from wardrobe import Made
from parts import LOW, OVER, Part, SHOE, TOP, TRIM

step = robes.smoothstep


def line(x, at, width):
    return np.exp(-(((x - at) / width) ** 2))


# ---------------------------------------------------------------------------- shaping

def bones(P, fig, *starts):
    """how much each point goes with the bones whose names start so"""
    return P.W[:, [i for i, n in enumerate(fig.skel.names) if n.startswith(starts)]].sum(1)


def settle(w, P, q):
    """its points put somewhere else (as it stands easy)"""
    fig = w.figs[P.sex]
    P.pose = np.asarray(q, float)
    P.p = fig.st.rest(P.pose, P.W, fig.easy_mats)
    P.set_normals(P.shade(P.tris), fig.easy_mats)
    return P


def together(P, values):
    """one value for each place (a uv seam's two sides must not part)"""
    n = int(P.place.max()) + 1
    s = np.zeros((n,) + values.shape[1:])
    np.add.at(s, P.place, values)
    c = np.maximum(1, np.bincount(P.place, minlength=n))
    return (s / c.reshape((-1,) + (1,) * (values.ndim - 1)))[P.place]


def clear(w, P, over, gap=0.004, on=None, most=0.03):
    """kept off what it is worn over: points nearer than `gap` to it, or inside it, are moved out"""
    fig = w.figs[P.sex]
    sleeve = bones(P, fig, "upperarm", "lowerarm", "hand") > 0.5
    trees = []
    for n in over:
        if n.startswith("body_"):
            # (the trunk's cloth keeps off the trunk: a hand hanging beside the hip is no reason to stand out there)
            v, F = w.surface(n)
            trees += [(parts.tree(v, [t for t in F if fig.arm[t].max() < 0.3]), ~sleeve), (parts.tree(v, [t for t in F if fig.arm[t].min() > 0.2]), sleeve)]
        else:
            trees.append((parts.tree(*w.surface(n)), np.ones(len(P.pose), bool)))
    q = P.pose.copy()
    want = gap(q) if callable(gap) else np.full(len(q), gap)
    for t, mine in trees:
        d = np.zeros_like(q)
        for i in range(len(q)):
            if not mine[i] or (on is not None and not on[i]):
                continue
            h = t.find_nearest(q[i].tolist(), most * 2)
            if h[0] is None:
                continue
            at, n = np.array(h[0]), np.array(h[1])
            s = float(np.dot(q[i] - at, n))
            if -most < s < want[i]:
                d[i] = n * (want[i] - s)
        q += together(P, d)
    return settle(w, P, q)


def lit(w, made, ao=(0.45, 0.55), reach=0.10, soft=1.0):
    """the shade of its folds and of what it shades of itself, put in its picture for the shape it now has"""
    P = made.part
    n = P.shade(P.tris)
    sky = parts.occlusion(P.pose, n, [parts.tree(P.pose, P.tris)], reach=reach)
    sh, on = bake.raster(P.uv, P.tris, made.size, sky[:, None])
    sh = ndimage.gaussian_filter(np.where(on, sh[..., 0], 1.0), soft)
    made.colour = bake.fill(bake.srgb(bake.linear(made.colour) * np.clip(ao[0] + ao[1] * sh, 0, 1)[..., None]), on)
    return made


def painted(w, made, fn, mask=None):
    """Sewing painted on: fn(p, arm) -> (light, height), over its picture, where p is where each texel lies on the body as
    it stands easy, arm how much of it is a sleeve's. light: a share taken off (or, below 0, added); height in metres.
    mask(p, arm) -> where its second colour goes"""
    P, size = made.part, made.size
    arm = bones(P, w.figs[P.sex], "upperarm", "lowerarm")
    pos, far, on = bake.raster(P.uv, P.tris, size, P.pose, arm[:, None])
    far = far[..., 0]
    dark, h = fn(pos, far)
    h = np.where(on, h, 0)
    mx = [np.clip(ndimage.gaussian_filter(np.linalg.norm(np.gradient(pos, axis=a), axis=-1), 1.5), 4e-4, 4e-3) for a in (1, 0)]
    lean = np.clip(np.stack([-np.gradient(h, axis=1) / mx[0], -np.gradient(h, axis=0) / mx[1]], -1), -0.9, 0.9) * ndimage.binary_erosion(on, iterations=1)[..., None]
    if made.normal is not None:
        n = made.normal * 2 - 1
        lean = lean + n / np.sqrt(np.maximum(0.05, 1 - (n ** 2).sum(-1, keepdims=True)))
    made.normal = bake.fill(bake.encode_normal(lean), on)
    made.colour = bake.fill(bake.srgb(np.clip(bake.linear(made.colour) * np.clip(1 - dark, 0.1, 1.5)[..., None], 0, 1)), on)
    if mask is not None:
        made.mask = bake.fill(np.clip(mask(pos, far), 0, 1), on)
    return made


def edges(P, tris):
    """a level's open edges: each as the two points of a triangle's side that no other triangle shares, in its order"""
    t = P.place[tris]
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    v = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    third = np.concatenate([tris[:, 2], tris[:, 0], tris[:, 1]])
    _, inv, c = np.unique(np.sort(e, 1), axis=0, return_inverse=True, return_counts=True)
    one = c[inv.ravel()] == 1
    return v[one], third[one]


def evened(w, made, where, by=0.35, tall=0.6):
    """An edge cut through a coarse net runs in steps: the open edge where(p) says is drawn along a smooth line instead
    (looked at from above, as high and as far out at each place round as its neighbours are)."""
    P = made.part
    v, _ = edges(P, P.lods[0])
    ids = np.unique(v)
    ids = ids[where(P.pose[ids])]
    if len(ids) < 6:
        return made
    q = P.pose[ids]
    c = np.array([0, 0, robes.NECK_Z(q[:, 1].mean())])
    a, r = np.arctan2(q[:, 0], q[:, 2] - c[2]), np.hypot(q[:, 0], q[:, 2] - c[2])
    d = a[:, None] - a[None]
    k = np.exp(-(((d + np.pi) % (2 * np.pi) - np.pi) / by) ** 2)
    k /= k.sum(1, keepdims=True)
    y, r = k @ q[:, 1], r + (k @ r - r) * tall
    new = np.stack([np.sin(a) * r, y, c[2] + np.cos(a) * r], 1)
    pose = P.pose.copy()
    # (every point at one of those places goes with it)
    at = {int(p): n for p, n in zip(P.place[ids], new)}
    for i in np.flatnonzero(np.isin(P.place, P.place[ids])):
        pose[i] = at[int(P.place[i])]
    settle(w, P, pose)
    return made


def turned(w, made, thick=0.0022, deep=0.011, proud=0.0006, where=None, level=0):
    """Hems, cuffs and collars given cloth's own thickness: every open edge (those where(p) says) is turned under,
    rounded over an edge `thick` wide and carried on `deep` up inside, so that a sleeve or a hem looked into has
    an inside and its edge catches the light. Near level only: further off it is less than a pixel."""
    P = made.part
    fig = w.figs[P.sex]
    tris = np.asarray(P.lods[level])
    v, third = edges(P, tris)
    if where is not None:
        keep = where(P.pose[v[:, 0]]) & where(P.pose[v[:, 1]])
        v, third = v[keep], third[keep]
    if not len(v):
        return made
    n = P.shade(tris)
    # which way is into the cloth, at each place of the edge
    k = int(P.place.max()) + 1
    into, cnt = np.zeros((k, 3)), np.zeros(k)
    along = P.pose[v[:, 1]] - P.pose[v[:, 0]]
    along /= np.maximum(1e-9, np.linalg.norm(along, axis=1, keepdims=True))
    d = P.pose[third] - P.pose[v[:, 0]]
    d -= along * (d * along).sum(1, keepdims=True)
    d /= np.maximum(1e-9, np.linalg.norm(d, axis=1, keepdims=True))
    for i in (0, 1):
        np.add.at(into, P.place[v[:, i]], d)
        np.add.at(cnt, P.place[v[:, i]], 1)
    into /= np.maximum(1e-9, np.linalg.norm(into, axis=1, keepdims=True))
    # (the uv the inside takes: the edge's own, a little way in)
    uin = np.zeros((len(P.p), 2))
    uc = np.zeros(len(P.p))
    du = P.uv[third] - P.uv[v[:, 0]]
    far = np.maximum(1e-4, np.linalg.norm(P.pose[third] - P.pose[v[:, 0]], axis=1, keepdims=True))
    for i in (0, 1):
        np.add.at(uin, v[:, i], du / far)
        np.add.at(uc, v[:, i], 1)
    uin /= np.maximum(1, uc)[:, None]
    ids = np.unique(v)
    at, nn, inn = P.pose[ids], n[ids], into[P.place[ids]]
    rows = [at + nn * proud, at - nn * thick + nn * proud - inn * 0.0002, at - nn * (thick + 0.0012) + inn * deep]
    N, m = len(P.p), len(ids)
    m_of = np.full(N, -1)
    m_of[ids] = np.arange(m)
    pose = np.concatenate([P.pose, rows[1], rows[2]])
    pose[ids] = rows[0]
    uv = np.concatenate([P.uv, P.uv[ids], np.clip(P.uv[ids] + uin[ids] * deep, 0, 1)])
    W = np.concatenate([P.W, P.W[ids], P.W[ids]])
    a, b = m_of[v[:, 0]], m_of[v[:, 1]]
    new = []
    for x, y in ((lambda i: ids[i], lambda i: N + i), (lambda i: N + i, lambda i: N + m + i)):
        new += [np.stack([x(b), x(a), y(a)], 1), np.stack([x(b), y(a), y(b)], 1)]
    levels = [l if i != level else np.concatenate([tris, *new]) for i, l in enumerate(P.lods)]
    T = np.concatenate(levels)
    grow = lambda x: np.concatenate([x, x[ids], x[ids]])
    Q = Part(P.name, P.sex, fig.st.rest(pose, W, fig.easy_mats), T.tolist(), [uv[t] for t in T], W, grow(P.slot), P.tile, pose=pose,
             moves={k_: grow(x) for k_, x in P.moves.items()}, flags=grow(P.flags))
    cut = np.cumsum([0] + [len(l) for l in levels])
    Q.lods = [Q.tris[i: j] for i, j in zip(cut, cut[1:])]
    Q.tris = Q.lods[level]
    # (each level's own points keep the normals of the cloth they are in; the inside looks in)
    Q.set_normals(Q.shade(Q.lods[level]), fig.easy_mats)
    for name in ("fitted", "bound"):
        if getattr(P, name, None):
            setattr(Q, name, True)
    w.say("   ", P.name, "turned under:", len(v), "sides,", [len(l) for l in Q.lods], "triangles")
    made.part = Q
    return made


# ---------------------------------------------------------------------------- trousers

def broken(w, P, heel=0.030, front=0.078, start=0.30, folds=0.0075, wide=0.010, seed=1):
    """Trousers as long as they are worn: down to the heel behind, resting on the shoe in front, where the cloth that has
    nowhere to go folds above it (its "break"). heel, front: how high the hem ends there; start: where the folds
    begin; wide: how far it stands off the shoe"""
    fig = w.figs[P.sex]
    q = P.pose.copy()
    r = np.random.default_rng(seed)
    for s in (1, -1):
        on = (q[:, 0] * s > 0) & (q[:, 1] < start)
        S = "_l" if s > 0 else "_r"
        a, b = fig.at("calf" + S), fig.at("foot" + S)
        t = np.clip((a[1] - q[on, 1]) / (a[1] - b[1]), 0, 1.15)
        mid = a + np.outer(t, b - a)
        d = q[on] - mid
        th = np.arctan2(d[:, 0] * s, d[:, 2])        # (0 in front, + outside)
        low = q[on, 1].min()
        k = np.clip((start - q[on, 1]) / (start - low), 0, 1)
        fr = 0.5 + 0.5 * np.cos(th)
        # let down to the shoe
        end = heel + (front - heel) * step(0.35, 0.95, fr)
        y = start - (start - end) * k ** 1.02
        # the folds: slanting down from the front to the heel, each side its own, deepest just over the shoe
        turn = y / 0.062 * 2 * np.pi - 1.3 * np.cos(th) + r.uniform(0, 6)
        wave = (1 - np.abs(np.sin(turn / 2))) ** 1.4 * 2 - 0.75
        much = step(0.0, 0.55, k) * (1 - 0.75 * step(0.90, 1.0, k)) * (0.35 + 0.65 * np.abs(np.cos(th + 0.35)))
        out = folds * wave * much + wide * step(0.25, 0.9, k) * (0.5 + 0.7 * fr)
        rr = np.maximum(1e-4, np.hypot(d[:, 0], d[:, 2]))
        q[on, 0] += d[:, 0] / rr * out
        q[on, 2] += d[:, 2] / rr * out
        q[on, 1] = y
    return settle(w, P, q)


def eased(w, P, much, times=20, k=0.6):
    """the cloth evened out where much(p) says (0 … 1): what a pack's garment shows of the body under it is spanned"""
    F = P.place[P.tris]
    n = int(P.place.max()) + 1
    at = np.zeros((n, 3))
    at[P.place] = P.pose
    M = cloth.neighbours(n, [list(t) for t in F])
    # (an open edge stays the line it is)
    e = np.sort(F[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), 1)
    e, c = np.unique(e, axis=0, return_counts=True)
    m = np.clip(much(at), 0, 1)
    m[np.unique(e[c == 1])] = 0
    for _ in range(times):
        at = at + (M @ at - at) * (k * m)[:, None]
    return settle(w, P, at[P.place])


def tapered(w, P, share=0.88, start=0.62, side=1.0):
    """trouser legs brought in (or let out) towards the hem"""
    fig = w.figs[P.sex]
    q = P.pose.copy()
    for s, S in ((1, "_l"), (-1, "_r")):
        on = (q[:, 0] * s > 0) & (q[:, 1] < start)
        a, b = fig.at("calf" + S), fig.at("foot" + S)
        t = np.clip((a[1] - q[on, 1]) / (a[1] - b[1]), -0.5, 1.15)
        mid = a + np.outer(t, b - a)
        k = 1 + (share - 1) * step(0, 1, (start - q[on, 1]) / (start - 0.12))
        q[on, 0] = mid[:, 0] + (q[on, 0] - mid[:, 0]) * k
        q[on, 2] = mid[:, 2] + (q[on, 2] - mid[:, 2]) * k
    return settle(w, P, q)


def ridge(a):
    """a fold's section: a sharp crest between two soft hollows"""
    return (1 - np.abs(np.sin(a))) ** 1.6 - 0.36


def noise(shape, seed, wide):
    x = ndimage.gaussian_filter(np.random.default_rng(seed).standard_normal(shape), wide)
    return x / x.std()


def leg_folds(p, seed=1, much=1.0, crease=0.0, top=1.0):
    """The folds trousers get by being worn: fanning from the crotch across the hips, behind the knees, and stacked above the
    shoe; crease: a pressed line down the middle of each leg's front and back. Gives (light, height) for `painted`."""
    x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]
    w1, w2, some = noise(x.shape, seed, 12), noise(x.shape, seed + 1, 22), np.clip(0.6 + 0.5 * noise(x.shape, seed + 2, 26), 0, 1.4)
    front = step(-0.02, 0.05, z)
    # from the crotch out and up over the thigh
    dx, dy = x - 0.01, y - 0.86
    away, turn = np.hypot(dx, dy), np.arctan2(dy, dx + 1e-4)
    h = ridge(turn * 4.2 + w1 * 0.55 + 0.4) * step(0.02, 0.06, away) * step(0.24, 0.10, away) * 0.0034 * some * (0.5 + 0.5 * front) * step(0.98, 0.93, y)
    # the seat
    h += ridge(y * 46 - x * 18 + w1 * 0.9) * step(-0.02, -0.05, z) * line(y, 0.80, 0.045) * 0.0030 * some
    # behind and beside the knee, and across its front a little
    h += ridge(y * 58 + z * 26 + w1 * 1.1) * line(y, 0.50, 0.070) * (0.35 + 0.65 * (1 - front)) * 0.0034 * some
    # stacked over the shoe
    h += ridge(y * 72 - z * 22 + w1 * 1.0 + x * 9) * step(0.27, 0.15, y) * step(0.035, 0.06, y) * 0.0036 * some
    # long soft ones down the leg
    h += ridge(np.arctan2(p[..., 0] - np.sign(p[..., 0]) * 0.095, z) * 2.3 + w2 * 0.9) * step(0.80, 0.66, y) * step(0.12, 0.3, y) * 0.0016 * some
    dark = np.clip(-h / 0.0016, 0, 1) * 0.16
    if crease:
        mid = np.sign(p[..., 0]) * (0.095 + 0.012 * step(0.5, 0.1, y))
        c = line(p[..., 0], mid, 0.0035) * step(0.80, 0.66, y)
        h = h * (1 - 0.35 * crease) + c * 0.0016 * crease
        dark = dark - 0.07 * c * crease
    return dark * much, h * much


def split(P, tri_slot):
    import wardrobe
    P = wardrobe.split_slots(P, tri_slot)
    P.lods = [P.tris]
    return P


def slots(P, which):
    """another colour's slot for some of it: which(middle of a triangle) -> slot or None, by whole triangles (points are
    split where two meet)"""
    import wardrobe
    mid = P.pose[P.tris].mean(1)
    s = np.asarray(which(mid, P.uv[P.tris].mean(1)))
    return wardrobe.split_slots(P, s)


def straight_down(w, P, y0, more=0.004, mid=0.02):
    """below y0 the cloth hangs no further out than it does there"""
    q = P.pose.copy()
    arm = bones(P, w.figs[P.sex], "upperarm", "lowerarm", "hand")
    r, a = np.hypot(q[:, 0], q[:, 2] - mid), np.arctan2(q[:, 0], q[:, 2] - mid)
    ring = np.nonzero((np.abs(q[:, 1] - y0) < 0.03) & (arm < 0.3))[0]
    low = np.nonzero((q[:, 1] < y0) & (arm < 0.3))[0]
    d = np.abs(np.angle(np.exp(1j * (a[low][:, None] - a[ring][None]))))
    k = np.exp(-((d / 0.12) ** 2)) + 1e-9
    most = (k * r[ring][None]).sum(1) / k.sum(1) + more
    s = np.minimum(1, most / np.maximum(r[low], 1e-4))
    q[low, 0] *= s
    q[low, 2] = mid + (q[low, 2] - mid) * s
    return settle(w, P, q)


def pieces(P):
    """the separate pieces a garment is made of: which one each triangle is of, and each one's box (low, high)"""
    t = P.place[P.tris]
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]]])
    n = int(P.place.max()) + 1
    lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), directed=False)[1][t[:, 0]]
    mid = P.pose[P.tris]
    return lab, {k: (mid[lab == k].min((0, 1)), mid[lab == k].max((0, 1))) for k in np.unique(lab)}


def bloused(w, P, belt, out=0.012, high=0.10):
    """cloth tucked into a belt, hanging a little over it"""
    fig = w.figs[P.sex]
    q = P.pose.copy()
    arm = bones(P, fig, "upperarm", "lowerarm", "hand")
    up = (q[:, 1] - belt) / high
    k = np.where(up > 0, np.clip(up / 0.25, 0, 1) ** 0.6 * np.clip(1 - (up - 0.25) / 0.75, 0, 1), 0) * (1 - step(0.2, 0.5, arm))
    r = np.maximum(1e-4, np.hypot(q[:, 0], q[:, 2] - 0.02))
    a = np.arctan2(q[:, 0], q[:, 2] - 0.02)
    # (not evenly: gathered here and there)
    k = k * (0.75 + 0.25 * np.sin(a * 5 + 0.7) + 0.12 * np.sin(a * 11 + 2))
    q[:, 0] += q[:, 0] / r * out * k
    q[:, 2] += (q[:, 2] - 0.02) / r * out * k
    q[:, 1] -= 0.35 * out * k
    return settle(w, P, q)


def shirt_front(buttons, x0=0.0, wide=0.017, low=0.0, high=1.47, radius=0.0052):
    """a shirt's front as it's sewn: the placket's two stitched edges and its buttons (their heights). For `painted`"""
    def fn(p, arm):
        x, y, z = p[..., 0] - x0, p[..., 1], p[..., 2]
        fr = (z > 0.04) & (arm < 0.3) & (y > low) & (y < high)
        dark = (0.22 * line(np.abs(x), wide, 0.0013) + 0.10 * line(np.abs(x), wide - 0.004, 0.0009)) * fr
        h = 0.0011 * step(wide + 0.0010, wide - 0.0010, np.abs(x)) * fr
        for yb in buttons:
            r = np.hypot(x, y - yb)
            dark = dark + (0.42 * line(r, radius, 0.0011) - 0.10 * step(radius, radius - 0.001, r) + 0.45 * step(0.0013, 0.0006, np.abs(r - 0.0014))) * fr
            h = h + step(radius, radius - 0.0018, r) * 0.0013 * fr
        return dark, h
    return fn


def both(*fns):
    """several paintings, one over the other"""
    def fn(p, arm):
        d, h = 0, 0
        for f in fns:
            a, b = f(p, arm)
            d, h = d + a, h + b
        return d, h
    return fn


def raised(w, made, high=0.045, lean=0.004, thick=0.0025, where=None, rows=3, level=0, clear=0.0075):
    """A stand collar grown from a garment's neck edge: up along the neck, over, and a little down inside."""
    P = made.part
    fig = w.figs[P.sex]
    tris = np.asarray(P.tris)
    v, _ = edges(P, tris)
    top = P.pose[:, 1].max()
    keep = [((P.pose[v[:, i], 1] > top - 0.13) & (np.abs(P.pose[v[:, i], 0]) < 0.14)) for i in (0, 1)]
    v = v[keep[0] & keep[1]]
    ids = np.unique(v)
    at = P.pose[ids]
    skin = parts.tree(*w.surface("body_" + P.sex))
    layers = []
    for k in range(1, rows + 3):
        s = min(k / rows, 1.0)
        off = clear + lean * s
        if k == rows + 1:
            off -= thick
            s = 0.97
        if k == rows + 2:
            off -= thick
            s = 0.60
        q = at + [0, high * s, 0]
        # (round the neck, as far off it as `off`)
        for i in range(len(q)):
            c = np.array([0, q[i, 1], robes.NECK_Z(q[i, 1])])
            d = (q[i] - c) * [1, 0, 1]
            d /= max(1e-6, np.linalg.norm(d))
            hit = skin.ray_cast((c + d * 0.25).tolist(), (-d).tolist(), 0.25)
            r = 0.25 - hit[3] if hit[3] is not None else 0.06
            want = c + d * (min(r, 0.085) + off)
            j = step(0, 0.7, s)
            q[i, [0, 2]] += (want[[0, 2]] - q[i, [0, 2]]) * j
        layers.append(q)
    N, m = len(P.p), len(ids)
    m_of = np.full(N, -1)
    m_of[ids] = np.arange(m)
    a, b = m_of[v[:, 0]], m_of[v[:, 1]]
    new = []
    for k in range(len(layers)):
        lo = (lambda i: ids[i]) if k == 0 else (lambda i, k=k: N + (k - 1) * m + i)
        hi = lambda i, k=k: N + k * m + i
        new += [np.stack([lo(b), lo(a), hi(a)], 1), np.stack([lo(b), hi(a), hi(b)], 1)]
    pose = np.concatenate([P.pose, *layers])
    # (its picture: the cloth next to the edge, so that its light and weave go on)
    uv = np.concatenate([P.uv] + [P.uv[ids]] * len(layers))
    grow = lambda x: np.concatenate([x] + [x[ids]] * len(layers))
    W = grow(P.W)
    T = np.concatenate([tris, *new])
    slot = np.concatenate([P.slot] + [P.slot[ids]] * len(layers))
    Q = Part(P.name, P.sex, fig.st.rest(pose, W, fig.easy_mats), T.tolist(), [uv[t] for t in T], W, slot, P.tile, pose=pose,
             moves={k: grow(x) for k, x in P.moves.items()}, flags=np.concatenate([P.flags] + [P.flags[ids]] * len(layers)))
    Q.set_normals(Q.shade(Q.tris), fig.easy_mats)
    Q.lods = [Q.tris]
    for name in ("fitted", "bound"):
        if getattr(P, name, None):
            setattr(Q, name, True)
    made.part = Q
    return made


# (in uv, v down: the middles of the back pockets, where the pack's jeans carry a stitched wave like a known brand's)
PLAIN_POCKETS = [(0.690, 0.135, 0.800, 0.245), (0.850, 0.135, 0.962, 0.245)]


def limb(fig, p, x):
    """where a place is on the arm on its side: how far down it (0 the shoulder, 1 the elbow, 2 the wrist), which way round it
    (0 outward and up, + forward), and how far off its bone"""
    t, turn, off = np.zeros(p.shape[:-1]), np.zeros(p.shape[:-1]), np.full(p.shape[:-1], 9.0)
    for s, S in ((1, "_l"), (-1, "_r")):
        a, b, c = (fig.at(n + S) for n in ("upperarm", "lowerarm", "hand"))
        for k, (o, e) in enumerate(((a, b), (b, c))):
            u = (e - o) / np.linalg.norm(e - o)
            out = np.array([s * 1.0, 0.62, 0.0])
            out -= u * (out @ u)
            out /= np.linalg.norm(out)
            fw = np.cross(u, out)
            fw *= np.sign(fw[2])
            along = ((p - o) @ u) / np.linalg.norm(e - o)
            d = p - o - (np.clip(along, -0.4 if k == 0 else 0, 1 if k == 0 else 1.6)[..., None] * u) * np.linalg.norm(e - o)
            r = np.linalg.norm(d, axis=-1)
            better = (x * s > 0) & (r < off)
            t = np.where(better, k + along, t)
            turn = np.where(better, np.arctan2(d @ fw, d @ out), turn)
            off = np.where(better, r, off)
    return t, turn, off


def arm_folds(fig, seed=1, much=1.0, cuff=1.9):
    """the folds of a long sleeve: gathered in the bend of the elbow, slanting round the forearm, pushed up above the cuff"""
    def fn(p, arm):
        t, turn, off = limb(fig, p, p[..., 0])
        w1, some = noise(t.shape, seed + 40, 11), np.clip(0.65 + 0.5 * noise(t.shape, seed + 41, 24), 0, 1.4)
        inner = 0.5 - 0.5 * np.cos(turn - 0.5)   # (the bend is on the inside, to the front)
        h = ridge(t * 21 + turn * 0.8 + w1 * 0.7) * line(t, 1.0, 0.24) * (0.25 + 0.75 * inner) * 0.0036
        h = h + ridge(t * 11 - turn * 1.15 + w1 * 0.8 + 1) * step(1.15, 1.35, t) * step(cuff, cuff - 0.12, t) * 0.0024
        h = h + ridge(t * 9 + turn * 1.3 + w1 * 0.8) * step(0.25, 0.45, t) * step(0.95, 0.8, t) * 0.0018
        h = h * some * step(0.45, 0.75, arm) * much
        return np.clip(-h / 0.0016, 0, 1) * 0.18, h
    return fn


def body_folds(p, seed=1, much=1.0, low=0.92, tight=False):
    """how a loose top falls: from the point of the shoulder and the armpit slanting in towards the waist, the back's two
    long ones, and slack gathered above the hem or the belt (tight: over a belt, close together)"""
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    s = np.where(x > 0, 1.0, -1.0)
    w1, w2, some = noise(x.shape, seed + 60, 13), noise(x.shape, seed + 61, 26), np.clip(0.55 + 0.6 * noise(x.shape, seed + 62, 30), 0, 1.5)
    dx, dy = np.abs(x) - 0.19, y - 1.36
    away, turn = np.hypot(dx, dy), np.arctan2(-dy, -dx + 1e-4)
    h = ridge(turn * 3.1 + w1 * 0.5 + s * 0.6) * step(0.02, 0.06, away) * step(0.30, 0.12, away) * 0.0034
    a = np.arctan2(x, z)
    h = h + ridge(a * 3.4 + (1.3 - y) * 2.2 * s + w2 * 0.9) * step(1.30, 1.12, y) * 0.0026
    wide = 0.085 if tight else 0.12
    h = h + ridge((y - low) * (88 if tight else 60) + np.sin(a * 3 + seed) * 1.6 + w1 * 1.1) * step(low + wide, low + wide * 0.3, y) * step(low, low + 0.012, y) * (0.0026 if tight else 0.0020)
    return h * some * much


def draped(p, arm, seed, **k):
    h = body_folds(p, seed, **k) * step(0.45, 0.2, arm)
    return np.clip(-h / 0.0016, 0, 1) * 0.16, h


def nearby(fig):
    """what each point of a piece that lies on the trunk goes with: what the body under it does (no arms)"""
    ok = np.nonzero(fig.arm[:figure.BODY] < 0.3)[0]
    t = cKDTree(fig.easy[ok])

    def fn(p):
        d, i = t.query(p, k=8)
        k = 1 / (d + 0.01) ** 2
        return np.einsum("nk,nkb->nb", k / k.sum(1, keepdims=True), fig.w[ok[i]])
    return fn


def outside(tree, o, d, reach=0.4):
    """how far out from o along d a surface is, looked for from outside"""
    h = tree.ray_cast((np.asarray(o) + np.asarray(d) * reach).tolist(), (-np.asarray(d)).tolist(), reach)
    return None if h[3] is None else reach - h[3]


def hood(w, over="sweatshirt_m"):
    """A hood lying down on the back, its two edges meeting at the throat, its strings, and the pocket across the belly:
    worn over the sweatshirt, which with it is a hoodie."""
    fig = w.figs["m"]
    base = parts.tree(*w.surface(over))
    skin = parts.tree(*w.surface("body_m"))
    # its section, from the seam round: (off the neck, over the seam's height), at the throat and at the nape
    THROAT = np.array([(0.004, -0.010), (0.006, 0.004), (0.011, 0.015), (0.021, 0.015), (0.029, 0.003), (0.030, -0.012), (0.024, -0.022), (0.010, -0.020)])
    NAPE = np.array([(0.006, -0.006), (0.012, 0.030), (0.028, 0.052), (0.056, 0.050), (0.084, 0.018), (0.090, -0.040), (0.074, -0.100), (0.030, -0.085)])
    big = np.linspace(-np.pi, np.pi, 145)
    neck = np.array([outside(skin, [0, 1.50, robes.NECK_Z(1.50)], [np.sin(a), 0, np.cos(a)]) or 0.06 for a in big])
    neck = ndimage.gaussian_filter1d(np.minimum(neck, 0.074), 5, mode="wrap")

    def around(a, k):
        """the section at an angle round the neck (0 the throat), k: which of its points (may lie between two)"""
        b = (0.5 - 0.5 * np.cos(a)) ** 1.25
        shut = step(np.radians(4), np.radians(26), abs(a))
        s = THROAT * (1 - b) + NAPE * b
        s = s * [0.55 + 0.45 * shut, 0.45 + 0.55 * shut]
        out, up = np.interp(k, np.arange(8), s[:, 0]), np.interp(k, np.arange(8), s[:, 1])
        # (it lies in soft folds, more of them behind)
        up += 0.006 * b * np.sin(a * 7) * (k > 2)
        out += 0.004 * b * np.cos(a * 9 + 1) * (k > 3)
        foot = 1.4865 - 0.020 * np.cos(a)
        r = np.interp(a, big, neck) + out
        p = np.array([np.sin(a) * r, foot + up - 0.012 * (1 - shut), robes.NECK_Z(1.50) + np.cos(a) * r])
        h = base.find_nearest(p.tolist(), 0.12)
        if h[0] is not None:
            at, n = np.array(h[0]), np.array(h[1])
            gap = float(np.dot(p - at, n))
            if gap < 0.003:
                p = p + n * (0.003 - gap)
        return p

    def pouch(cols, rows):
        """the pocket: slanting in at the top on either side, standing off the belly a little, its edges turned in"""
        G = np.zeros((cols + 1, rows + 1, 3))
        for i, u in enumerate(np.linspace(-1, 1, cols + 1)):
            for j, v in enumerate(np.linspace(0, 1, rows + 1)):
                y = 0.948 + 0.150 * v
                x = u * (0.140 - 0.045 * step(0.35, 1.0, v))
                r = outside(base, [x * 0.2, y, 0], np.array([x, 0, 0.16]) / np.hypot(x, 0.16)) or 0.15
                edge = min(1 - abs(u), 1 - v) if rows > 2 else 0.2
                d = np.array([x, 0, 0.16]) / np.hypot(x, 0.16)
                G[i, j] = np.array([x * 0.2, y, 0]) + d * (r + (0.0015 if edge < 1e-6 else 0.0075))
        return G

    def string(s, n):
        P = []
        for v in np.linspace(0, 1, n):
            x, y = s * (0.020 + 0.016 * v + 0.004 * np.sin(v * 5)), 1.462 - 0.165 * v
            r = outside(base, [x, y, 0], [0, 0, 1.0]) or 0.12
            P.append([[x + k * 0.0032, y, r + z] for k, z in ((-1, 0.0015), (0, 0.0062), (1, 0.0015))])
        return np.array(P)

    def level(angles, ks, pocket, cord):
        S = hats.Sheets()
        a = np.linspace(-np.pi, np.pi, angles + 1)
        G = np.array([[around(x, k) for k in ks] for x in a])
        o = np.array([0, 1.46, -0.03])
        S.add(G, (0, 0, 1, 0.62), o)
        S.add(pouch(*pocket), (0, 0.64, 0.70, 1.0), [0, 1.0, 0])
        for s in (1, -1) if cord else ():
            S.add(string(s, cord), (0.74 + 0.13 * (s > 0), 0.66, 0.83 + 0.13 * (s > 0), 1.0), [0, 1.4, 0])
        return S

    made = hats.build(w, "hood_m", fig, TOP, (192, 128), [level(30, [0, 1, 2, 2.6, 3.4, 4.2, 5, 6, 7], (8, 4), 7), level(14, [0, 1.5, 3, 5, 6.5], (4, 2), 0), level(8, [0, 2.6, 5.4], (2, 1), 0)],
                      ao=(0.4, 0.6), weigh=nearby(fig))
    x, y = np.meshgrid((np.arange(192) + 0.5) / 192, (np.arange(128) + 0.5) / 128)
    made.mask = ((x > 0.72) & (y > 0.64)).astype(float)
    # (the pocket's hem, stitched all round, and the shadow its open sides hold)
    at = (y > 0.64) & (x < 0.70)
    e = np.minimum(np.minimum(x / 0.70, 1 - x / 0.70) * 0.28, np.minimum((y - 0.64) / 0.36, 1 - (y - 0.64) / 0.36) * 0.15)
    dark = at * (0.30 * step(0.0035, 0.0, e) + 0.22 * line(e, 0.011, 0.0022))
    made.colour = bake.srgb(bake.linear(made.colour) * (1 - dark)[..., None])
    return made


def belt(w):
    """a leather belt with a plain buckle, round the waistband of whatever trousers have none of their own"""
    fig = w.figs["m"]
    under = [parts.tree(*w.surface(n)) for n in ("chinos_m", "jeans_m_loose", "trousers_m", "body_m")]
    a = np.linspace(-np.pi, np.pi, 145)
    far = np.array([max(outside(t, [0, 1.036, 0.03], [np.sin(x), 0, np.cos(x)]) or 0 for t in under) for x in a])
    far = ndimage.gaussian_filter1d(np.maximum(far, ndimage.gaussian_filter1d(far, 6, mode="wrap")), 3, mode="wrap") + 0.0025

    def ring(cols, prof):
        G = []
        for x in np.linspace(-np.pi, np.pi, cols + 1):
            r, d = np.interp(x, a, far), np.array([np.sin(x), 0, np.cos(x)])
            G.append([[0, 1.034 + 0.006 * -np.cos(x) + y, 0.03] + d * (r + o) for o, y in prof])
        return np.array(G)

    def buckle(full):
        z = 0.03 + np.interp(0, a, far)
        y = 1.028
        W, H, T = 0.024, 0.0215, 0.0045
        S = []
        if full:
            # a frame round a hole, and its pin
            q = np.linspace(0, 2 * np.pi, 17)
            sq = lambda t, k: np.array([np.sign(np.cos(t)) * abs(np.cos(t)) ** 0.35 * (W - k), np.sign(np.sin(t)) * abs(np.sin(t)) ** 0.35 * (H - k), 0])
            S.append((np.array([[sq(t, 0) + [0, y, z], sq(t, 0) + [0, y, z + T], sq(t, 0.0055) + [0, y, z + T], sq(t, 0.0055) + [0, y, z + 0.001]] for t in q]), [0, y, z - 0.02]))
            S.append((np.array([[[x, y + 0.002, z + 0.003 + 0.001 * (k != 1)], [x, y - 0.002, z + 0.003 + 0.001 * (k != 1)]] for k, x in enumerate((-0.022, 0.0, 0.020))]), [0, y, 0]))
        else:
            S.append((np.array([[[x, y + H, z + T], [x, y - H, z + T]] for x in (-W, W)]), [0, y, 0]))
        return S

    def level(cols, prof, full):
        S = hats.Sheets()
        S.add(ring(cols, prof), (0, 0, 1, 0.6), [0, 1.03, 0.03])
        for G, o in buckle(full):
            S.add(G, (0.1, 0.7, 0.9, 0.95), o)
        return S
    h = 0.0165
    made = hats.build(w, "belt_m", fig, SHOE, (128, 32), [level(30, [(0, -h), (0.0028, -h + 0.001), (0.0028, h - 0.001), (0, h)], True), level(14, [(0.0028, -h), (0.0028, h)], False), level(6, [(0.0028, -h), (0.0028, h)], False)],
                      ao=(0.7, 0.3), weigh=nearby(fig))
    made.part.slot = np.where(made.part.uv[:, 1] > 0.65, DETAIL, SHOE)   # (the strap goes with the shoes; the buckle is metal, as a watch is)
    return made


# (material.ts: what has a colour of its own, a watch's strap and its face)
DETAIL = 11


def crotch(p):
    return np.exp(-((p[:, 0] / 0.055) ** 2) - (((p[:, 1] - 0.885) / 0.07) ** 2)) * (p[:, 2] > 0.05) * 1.6


def refit(w, made, seed, near=2300, middle=760, far=240, folds=0.008):
    """trousers of the packs worn as they're worn: the pinch at the crotch let go, breaking on the shoe, hems with an inside"""
    P = made.part
    eased(w, P, crotch, 40)
    clear(w, P, ("body_m",), 0.006)
    broken(w, P, seed=seed, folds=folds)
    P.thin((near, middle, far))
    return turned(w, made, where=lambda p: p[:, 1] < 0.2)


def like(w, name, of, size, fn, mask=None, plain=0.0, blur=1.2):
    """a garment cut like another, point for point, with a picture of its own: it costs the picture and no more.
    plain: how far what was drawn on the other (its laces, its seams) is taken out first"""
    base = w.finished(of)
    small = lambda a: None if a is None else np.stack([np.asarray(Image.fromarray(a[..., k].astype(np.float32), "F").resize(size, Image.BICUBIC)) for k in range(a.shape[2])], -1).clip(0, 1)
    colour, normal = small(base.colour), small(base.normal)
    if plain:
        soft = ndimage.gaussian_filter(colour, (size[1] / 14, size[0] / 14, 0), mode="nearest")
        colour = colour + (soft - colour) * plain
        flat = np.zeros_like(normal) + np.array([0.5, 0.5, 1.0])[: normal.shape[2]]
        normal = normal + (flat - normal) * plain
    made = painted(w, Made(base.part, None, size, colour, normal, None, dict(same=of)), fn, mask)
    if made.mask is not None:
        # (an edge over two or three pixels, not a stair: up close the game draws the line through its middle, and that's straight)
        made.mask = ndimage.gaussian_filter(made.mask, (blur, blur) + (0,) * (made.mask.ndim - 2))
    made.tile = name
    return made


def recipes(w, add):
    m, f = w.figs["m"], w.figs["f"]

    def fresh(name, sex, asset, slot, size, full=20000, **k):
        """a garment of the packs as it came, unthinned, its picture plain"""
        return w.worn(name, sex, asset, slot, size, (full, 1000, 300), **{**dict(ao=(1.0, 0.0), flat=1.0, bump=0), **k})

    # ------------------------------------------------------------ trousers
    def trousers_m():
        """pressed trousers with a belt, breaking on the shoe"""
        made = fresh("trousers_m", "m", "elvs_male_trouser", LOW, (320, 384))
        P = made.part
        eased(w, P, crotch, 40)
        clear(w, P, ("body_m",), 0.006)
        tapered(w, P, 0.84)
        broken(w, P, seed=3)
        lit(w, made)
        # the belt: what lies between the loops, and the buckle
        def fn(p, arm):
            dark, h = leg_folds(p, 3, 1.0, crease=1.0)
            x, y = np.abs(p[..., 0]), p[..., 1]
            fly = line(p[..., 0], 0.016, 0.0014) * (p[..., 2] > 0.05) * step(0.86, 0.90, y) * step(1.0, 0.99, y)
            pocket = line(x - 0.115 - (1.0 - y) * 0.28, 0, 0.0016) * (p[..., 2] > -0.02) * step(0.85, 0.87, y) * step(1.005, 0.995, y)
            return dark + 0.25 * fly + 0.35 * pocket, h - 0.0008 * pocket
        painted(w, made, fn)
        P.thin((2200, 700, 200))
        return turned(w, made, where=lambda p: p[:, 1] < 0.2)

    add("trousers_m", trousers_m)

    def jeans_loose():
        """loose jeans, long on the shoe"""
        made = fresh("jeans_m_loose", "m", "punkduck_male_classic_jeans", LOW, (352, 352), flat=0.0, bump=0.8, clean=PLAIN_POCKETS)
        P = made.part
        broken(w, P, seed=5, folds=0.010)
        lit(w, made)
        painted(w, made, lambda p, arm: leg_folds(p, 8, 1.0))
        P.thin((2400, 760, 220))
        return turned(w, made, where=lambda p: p[:, 1] < 0.2)

    add("jeans_m_loose", jeans_loose)
    add("belt_m", lambda: belt(w))

    # ------------------------------------------------------------ tops
    whole = lambda uv, p, lo, hi: hi[0] - lo[0] > 0.3
    BUTTONS = [1.395, 1.31, 1.225, 1.14, 1.055, 0.97]

    def hang(made, **k):
        return ease.loose(w, made, ao=(1.0, 0.0), wide=0.26, **k)

    def shirt_tucked():
        """a buttoned shirt tucked in at a belt, bloused a little over it"""
        made = fresh("shirt_m_tucked", "m", "elvs_male_shirt_tie_tucked1", TOP, (352, 352), pick=lambda *a: whole(*a) and a[1][1] > 1.0, tuck=1.030)
        hang(made, amount=0.9, held=1.045, ease=0.007, arm=0.006, cuff=0.0)
        bloused(w, made.part, 1.045)
        lit(w, made)
        w.sewn(made, neck=0, hem=0, sleeve=0, folds=0.35, seed=11)
        painted(w, made, both(shirt_front(BUTTONS), arm_folds(m, 11), lambda p, arm: draped(p, arm, 11, low=1.045, tight=True)))
        made.part.thin((2300, 760, 220))
        return turned(w, made, where=lambda p: (np.abs(p[:, 0]) > 0.3) | (p[:, 1] > 1.3))

    add("shirt_m_tucked", shirt_tucked)

    def tie():
        made = fresh("tie_m", "m", "elvs_male_shirt_tie_tucked1", TRIM, (64, 192), pick=lambda uv, p, lo, hi: hi[0] - lo[0] < 0.12 and hi[1] - lo[1] > 0.3)
        # (further off the lower: a full front carries it out over the shirt)
        P = made.part
        clear(w, P, ("shirt_m_tucked",), 0.010)
        settle(w, P, P.pose + np.outer(step(1.40, 1.12, P.pose[:, 1]) * 0.009, [0, 0, 1]))
        P.thin((220, 60, 16))
        return made

    add("tie_m", tie)

    def polo_tucked():
        import os
        made = w.worn("polo_m_tucked", "m", "namuhekam_male_polo_shirt", TOP, (400, 400), (20000, 1000, 300), flat=0.6, tile="polo_m", tuck=1.030, pick=lambda uv, p, lo, hi: p[1] > 1.008,
                      normal=os.path.join(w.clothes("namuhekam_male_polo_shirt").dir, "Polo_Normal_OpenGL.png"), ao=(1.0, 0.0))
        # (from below its collar: hung from higher, the back came out through the collar folded down over it)
        hang(made, amount=0.85, held=1.045, ease=0.007, top=1.32)
        bloused(w, made.part, 1.045, 0.014)
        made.part.thin((1900, 740, 220))
        return turned(w, made, where=lambda p: (np.abs(p[:, 0]) > 0.3))

    add("polo_m_tucked", polo_tucked)

    def sweat_cut():
        made = fresh("sweatshirt_m", "m", "male_casualsuit02", TOP, (416, 272), pick=lambda uv, p, lo, hi: hi[1] > 1.13)
        hang(made, amount=0.95, ease=0.011, sides=0.75, arm=0.008, cuff=0.004)
        bloused(w, made.part, 0.945, 0.008, 0.07)
        return made

    def sweat():
        """a sweatshirt: a ribbed neck, cuffs and hem, thick enough to stand off the body"""
        made = sweat_cut()
        lit(w, made)
        w.sewn(made, neck=0.022, hem=0.050, sleeve=0.050, folds=0.4, seed=12)
        painted(w, made, both(arm_folds(m, 12, 1.2), lambda p, arm: draped(p, arm, 12, low=0.95)))
        made.part.thin((2100, 760, 220))
        return turned(w, made, thick=0.003)

    add("sweatshirt_m", sweat)
    add("hood_m", lambda: hood(w))

    def jacket():
        """a light field jacket worn open over a shirt"""
        made = fresh("jacket_m", "m", "male_casualsuit05", OVER, (384, 352), pick=lambda uv, p, lo, hi: hi[1] > 1.13, bump=0.9, flat=0.55)
        P = made.part
        lab, box = pieces(P)
        shirt = [k for k, (lo, hi) in box.items() if hi[0] - lo[0] < 0.4 and lo[1] < 1.1]
        made.part = P = split(P, np.where(np.isin(lab, shirt), TOP, OVER))
        lit(w, made)
        painted(w, made, both(shirt_front([1.40, 1.31, 1.22, 1.13, 1.04, 0.95])))
        P.thin((2700, 800, 240))
        return turned(w, made, where=lambda p: (np.abs(p[:, 0]) > 0.3) | (p[:, 1] < 1.0))

    add("jacket_m", jacket)

    def shirt_open():
        """a shirt worn open over a T-shirt"""
        made = fresh("shirt_m_open", "m", "elvs_male_shirt_untucked_bd1", OVER, (352, 352), pick=lambda uv, p, lo, hi: hi[0] - lo[0] > 0.3 and not (abs(p[0]) < 0.011 and p[2] > 0.03))
        P = made.part
        hang(made, amount=0.9, ease=0.010, sides=0.8)
        q = P.pose.copy()
        arm = bones(P, m, "upperarm", "lowerarm")
        # the two fronts drawn apart, further the lower
        fr = (q[:, 2] > 0.0) & (arm < 0.5) & (np.abs(q[:, 0]) < 0.17)
        x = np.abs(q[fr, 0])
        gap = 0.018 + 0.058 * step(1.47, 1.20, q[fr, 1]) + 0.012 * step(1.2, 0.9, q[fr, 1])
        q[fr, 0] = np.sign(q[fr, 0]) * np.where(x < 0.17, gap + x * (0.17 - gap) / 0.17, x)
        settle(w, P, q)
        clear(w, P, ("tshirt_m",), 0.006)
        straight_down(w, P, 1.0)
        clear(w, P, ("tshirt_m", "body_m"), 0.006)
        lit(w, made, (0.35, 0.65))
        w.sewn(made, neck=0, hem=0.010, sleeve=0, folds=0.35, seed=13)
        painted(w, made, both(arm_folds(m, 13), lambda p, arm: draped(p, arm, 13, low=0.90)))
        P.thin((2500, 780, 230))
        return turned(w, made)

    add("shirt_m_open", shirt_open)

    def alike(name, *a, **k):
        add(name, lambda: like(w, name, *a, **k))

    def zip_(p, arm, low=0.0, high=1.6):
        x, y = p[..., 0], p[..., 1]
        fr = (p[..., 2] > 0.02) & (arm < 0.3) & (y > low) & (y < high)
        teeth = 0.5 + 0.5 * np.sin(y * 2 * np.pi / 0.0045)
        return (0.45 * step(0.0042, 0.0030, np.abs(x)) * (0.5 + 0.5 * teeth) + 0.18 * line(np.abs(x), 0.011, 0.0012)) * fr, (0.0014 * step(0.0045, 0.002, np.abs(x)) - 0.0008 * line(np.abs(x), 0.007, 0.002)) * fr

    def band(p, arm):
        # along the outside of each sleeve, from the shoulder to the cuff
        t, turn, off = limb(m, p, p[..., 0])
        return step(0.0165, 0.0150, np.abs(turn) * np.clip(off, 0, 0.09)) * step(-0.25, -0.15, t) * step(1.86, 1.84, t) * step(0.15, 0.3, arm)

    def collar():
        """a stand collar, for what is cut like the sweatshirt: a tracksuit's top, a chef's jacket, a rider's"""
        made = sweat_cut()
        n = len(made.part.p)
        # (well clear of the neck: a few big faces round it, and it showed through between two of them in front)
        raised(w, made, 0.047, clear=0.0160)
        P = made.part
        P.tris = P.tris[(P.tris >= n).any(1)]
        a = np.arctan2(P.pose[:, 0], P.pose[:, 2])
        P.uv = np.stack([0.5 + a / (2 * np.pi) * 0.96, np.clip(0.05 + 0.9 * (P.pose[:, 1] - 1.45) / 0.11, 0, 1)], 1)
        made.tile, made.size, made.extra = "collar_m", (128, 32), {}
        made.colour, made.normal, made.mask = np.full((32, 128, 3), bake.srgb(np.array(bake.NEUTRAL)), np.float32), None, None
        P.thin((190, 70, 24))
        return made

    add("collar_m", collar)
    # a tracksuit's top: a zip up the front, a band down each sleeve
    alike("track_m", "sweatshirt_m", (320, 208), zip_, band)

    # its trousers: cut like the pressed ones, their crease taken out, a band down each side and a zip at the ankle
    side_band = lambda p, arm: step(0.0165, 0.015, np.abs(p[..., 2] - 0.012 + 0.05 * (0.9 - p[..., 1]))) * (np.abs(p[..., 0]) > 0.10)

    def running(p, arm):
        d, h = leg_folds(p, 15, 1.1)
        x, y = np.abs(p[..., 0]), p[..., 1]
        return d + 0.30 * line(p[..., 2] - 0.012 + 0.05 * (0.9 - y), 0.030, 0.0016) * (x > 0.10) * (y < 0.27), h
    alike("joggers_m", "trousers_m", (240, 288), running, side_band, plain=1.0)

    # ------------------------------------------------------------ women's
    NECK = lambda p: (p[:, 1] > 1.40) & (np.abs(p[:, 0]) < 0.13)

    def tied(made):
        """a hung piece no longer than the hips: it goes with the skin under it (and needs no moves of its own)"""
        made.part.fitted, made.part.moves = True, {}
        made.part.flags[:] = 0
        return made

    def skirt():
        """a long skirt with a waistband, cut full enough to walk in"""
        cut = robes.Cut(f, waist=1.05, girth=(0.275, 0.24), hem=0.065, ease=(0.008, 0.008), rows=22, hip_ease=0.018, neck_to=1.12, sleeve_to=-1)

        def paint(p, t, front):
            y = p[..., 1]
            band = step(1.040, 1.042, y)
            return 1 - 0.28 * line(y, 1.041, 0.0016) - 0.13 * line(y, 0.095, 0.0016), 0.0010 * band + 0.0007 * step(0.096, 0.093, y)
        made = w.hung("skirt_f", "f", cut, LOW, (256, 256), frames=50, pin=lambda v: np.clip((v[:, 1] - 1.04) / 0.02, 0, 1), paint=paint, bend=0.25, lods=(2300, 520, 160), waistband=1.075)
        # (it goes out and in with the skin it hangs from, as the blouse worn over it does)
        made.part.fitted, made.part.moves = True, {}
        return turned(w, made)

    add("skirt_f", skirt)

    def blouse_long():
        """a long loose blouse, to the middle of the thigh: a narrow placket, full sleeves held at the cuff"""
        cut = robes.Cut(f, waist=1.05, hem=0.76, rows=8, ease=(0.018, 0.034), sleeve=(0.016, 0.026), droop=0.010, neck_to=1.52, chest=1.38, girth=(0.215, 0.185), hip_ease=0.040, loose=40)
        fr = shirt_front([1.40, 1.33, 1.26, 1.19], wide=0.0125, low=1.14, radius=0.0045)

        def paint(p, t, front):
            y = p[..., 1]
            d, h = fr(p, t)
            c = 1 - d - 0.18 * line(t, 0.925, 0.004) - 0.14 * line(y, 0.785, 0.0016) * (t < 0.02) - 0.16 * line(y, 1.14, 0.0016) * (np.abs(p[..., 0]) < 0.0125) * (front > 0.5)
            return c, h - 0.0010 * line(t, 0.925, 0.006) + 0.0006 * step(0.787, 0.783, y) * (t < 0.02)
        made = w.hung("blouse_f_long", "f", cut, TOP, (352, 352), frames=50, pin=lambda v: np.clip((v[:, 1] - 1.47) / 0.03, 0, 1), paint=paint, bend=0.25, lods=(1650, 700, 210), neckline=(0.006, 0.072, 1.505), skirt=False, over=("trousers_f", "skirt_f"))
        clear(w, made.part, ("body_f", "trousers_f"), 0.007)
        clear(w, made.part, ("skirt_f",), 0.015)
        evened(w, made, NECK)
        return turned(w, tied(made))

    add("blouse_f_long", blouse_long)

    def cardigan():
        """a long open cardigan, to below the knee"""
        made = fresh("cardigan_f", "f", "mindfront_cardigan_long_open_front", OVER, (288, 352), flat=0.5, bump=0.9, pick=whole)
        P = made.part
        clear(w, P, ("tshirt_f", "body_f"), 0.008)
        lit(w, made, (0.45, 0.55))
        P.thin((2100, 700, 210))
        return turned(w, made, thick=0.0035)

    add("cardigan_f", cardigan)

    def shirt_dress():
        """a long dress cut like a shirt: buttons to below the waist, a belt of the same cloth"""
        cut = robes.Cut(f, waist=1.06, girth=(0.275, 0.24), hem=0.08, ease=(0.012, 0.010), sleeve=(0.014, 0.018), neck_to=1.52, chest=1.10, hip_ease=0.026, loose=20)
        fr = shirt_front([1.43, 1.36, 1.29, 1.22, 1.15, 0.98, 0.90, 0.82], wide=0.015, low=0.76, radius=0.005)
        at_waist = lambda p, t: step(1.062, 1.066, p[..., 1]) * step(1.108, 1.104, p[..., 1]) * (t < 0.02)

        def paint(p, t, front):
            y = p[..., 1]
            d, h = fr(p, t)
            b = at_waist(p, t)
            c = 1 - d * (1 - b) - 0.18 * line(t, 0.93, 0.004) - 0.12 * line(y, 0.11, 0.0016) * (t < 0.02) - 0.22 * (line(y, 1.064, 0.0018) + line(y, 1.106, 0.0018)) * (t < 0.02)
            return c, h * (1 - b) + 0.0022 * b
        made = w.hung("dress_f_shirt", "f", cut, TOP, (384, 384), frames=50, pin=lambda v: np.clip((v[:, 1] - 1.47) / 0.03, 0, 1), paint=paint, mask=lambda p, t, front: ndimage.gaussian_filter(at_waist(p, t).astype(float), 0.8), bend=0.8, lods=(20000, 800, 240), neckline=(0.004, 0.068, 1.505))
        made.part.thin((2300, 700, 220), weights=(0.35, 0.35, 0.35), errors=(0.01, 0.03, 0.12))
        evened(w, made, NECK)
        return turned(w, made)

    add("dress_f_shirt", shirt_dress)

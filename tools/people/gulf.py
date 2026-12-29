"""Kuwaiti dress past the closed abaya: an abaya worn open over a dress, one worn from the head, a shayla laid loosely,
a scarf pinned close; and the bisht. Cut here and hung, or laid over the figure as cloth lies."""
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

import bake
import cloth
import cuts
import faces
import hats
import parts
import robes
from cuts import line, noise, painted, ridge, step
from parts import FLAG_SKIRT, HEAD, OVER


def hit_from_outside(trees, o, d, reach=0.9):
    """how far out from o along d the outermost of these lies (0: nothing there)"""
    best = 0.0
    for t in trees:
        h = t.ray_cast((o + d * reach).tolist(), (-d).tolist(), reach)
        if h[3] is not None:
            best = max(best, reach - h[3])
    return best


def flat(made, size):
    """no bumps yet, and none of its own light: for `painted`"""
    made.normal = np.full((size[1], size[0], 3), [0.5, 0.5, 1.0], np.float32)[..., :made.normal.shape[2] if made.normal is not None else 2]
    return made


class Wrap:
    """A scarf as one sheet with an opening for the face: from the crown of the head to the edge round the face, and from
    under the chin and behind down to its hem. `face`: how wide (degrees) and how high up and down from its middle the
    opening is; `hem(a)`: how low it ends at each place round; `pad(a, y)`: how far it lies off what's under it."""

    def __init__(self, w, fig, over, face, hem, pad, slack=1.1):
        self.L = L = faces.landmarks(fig)
        self.t = [parts.tree(*w.surface(n)) for n in over]
        self.head = self.t[:1]
        self.C = np.array([0, L["eye"] + 0.022, L["front"] - 0.105])
        self.z = 0.030
        self.wide, self.mid, self.up, self.down = face
        self.wide = np.radians(self.wide)
        self.hem, self.pad, self.slack = hem, pad, slack

    def edge(self, a, up):
        k = np.sqrt(np.clip(1 - (np.abs(a) / self.wide) ** 2.4, 0, 1))
        return self.mid + (self.up if up else -self.down) * k

    def round_(self, a, y):
        """a point round the body's middle at height y"""
        d = np.array([np.sin(a), 0, np.cos(a)])
        o = np.array([0, y, self.z])
        return o, d, hit_from_outside(self.t, o, d, 0.45)

    def lower(self, an, rows):
        Y = np.array([np.linspace(0, 1, rows) ** 0.9 * (self.hem(a) - self.edge(a, False)) + self.edge(a, False) for a in an]).T
        R = np.array([[self.round_(a, Y[r, c])[2] for c, a in enumerate(an)] for r in range(rows)])
        raw = R.copy()
        # cloth hangs from the jaw to the shoulder: no hollow at the neck deeper than its slack lets it fall
        for r in range(rows - 2, -1, -1):
            R[r] = np.maximum(R[r], R[r + 1] - self.slack * (Y[r] - Y[r + 1]))
        for r in range(1, rows):
            R[r] = np.maximum(R[r], R[r - 1] - self.slack * (Y[r - 1] - Y[r]))
        soft = ndimage.gaussian_filter(np.pad(R, ((0, 0), (6, 6)), mode="wrap" if self.whole else "edge"), (0.7, 1.3), mode="nearest")[:, 6:-6]
        R = np.maximum(raw, soft)
        R += np.array([[self.pad(a, Y[r, c]) for c, a in enumerate(an)] for r in range(rows)])
        return np.stack([np.sin(an)[None] * R, Y, self.z + np.cos(an)[None] * R], -1)

    def upper(self, an, rows, rim):
        """from the crown to the points `rim`, over the head"""
        top = np.array([0, 0.985, -0.17])
        G = np.zeros((rows, len(an), 3))
        for c, a in enumerate(an):
            e = rim[c] - self.C
            far = np.linalg.norm(e)
            e = e / far
            k = np.arccos(np.clip(e @ top, -1, 1))
            for r in range(rows):
                f = r / (rows - 1)
                d = (np.sin((1 - f) * k) * top + np.sin(f * k) * e) / np.sin(k)
                q = hit_from_outside(self.head, self.C, d, 0.35)
                y = self.C[1] + d[1] * q
                G[r, c] = [q + self.pad(a, max(y, self.mid + 0.02)), 0, 0]
        R = G[..., 0]
        R = np.maximum(R, ndimage.gaussian_filter(np.pad(R, ((0, 0), (6, 6)), mode="wrap"), (1.0, 1.6), mode="nearest")[:, 6:-6])
        R[-1] = np.linalg.norm(rim - self.C, axis=1)
        if rows > 4:
            R[-2] = 0.5 * (R[-2] + 0.5 * (R[-3] + R[-1]))
        for c in range(len(an)):
            e = (rim[c] - self.C) / np.linalg.norm(rim[c] - self.C)
            k = np.arccos(np.clip(e @ top, -1, 1))
            for r in range(rows):
                f = r / (rows - 1)
                d = (np.sin((1 - f) * k) * top + np.sin(f * k) * e) / np.sin(k)
                G[r, c] = self.C + d * (R[r].mean() if r == 0 else R[r, c])
        return G

    whole = True

    def sheets(self, S, cols, rows_up, rows_down, pull=0.45):
        """its two sheets, closer together round the face: `pull` of its columns there"""
        # (seven in ten of them round the opening, an even step along its edge, which is steep at its sides: evenly round the
        # head they cut it there in straight pieces. The rest closer together near it)
        fine = np.linspace(-self.wide, self.wide, 2001)
        y = np.array([[self.edge(a, up) for a in fine] for up in (True, False)])
        far = np.r_[0, np.cumsum(np.hypot(np.diff(fine) * 0.085, np.abs(np.diff(y, axis=1)).max(0)))]
        many = 2 * round(cols * 0.36)
        face = np.interp(np.linspace(0, far[-1], many + 1), far, fine)
        half = (cols - many) // 2
        u = np.linspace(0, 1, half + 1)[1:]
        rest = self.wide + (np.pi - self.wide) * (u * (1 - pull) + pull * u ** 1.8)
        an = np.r_[-rest[::-1], face, rest]
        low = self.lower(an, rows_down)
        rim = low[0].copy()
        for c, a in enumerate(an):
            if abs(a) < self.wide - 1e-6:
                y = self.edge(a, True)
                o, d, r = self.round_(a, y)
                q = hit_from_outside(self.head, o, d, 0.35)
                rim[c] = o + d * (q + self.pad(a, y))
        up = self.upper(an, rows_up, rim)
        low[:, -1], up[:, -1] = low[:, 0], up[:, 0]
        x = (an + np.pi) / (2 * np.pi)
        lay = lambda n, v0, v1: np.stack([x[None] * np.ones((n, 1)), np.linspace(v0, v1, n)[:, None] * np.ones((1, len(an)))], -1)
        S.add(up, None, self.C, uv=lay(rows_up, 0.0, 0.40))
        S.add(low, None, [0, self.mid - 0.25, self.z], uv=lay(rows_down, 0.42, 1.0 if self.tails == 0 else 0.76))
        return S, up, low

    tails = 0

    def tail(self, S, under, path, wide, back, box, n=12, m=5, gap=0.006, folds=3, slant=0.045):
        """a loose end lying down the front (or the back) from under the wrap: path [(x, y) ...], from where it comes out"""
        t = [*self.t, *under]
        path = np.array(path, float)
        k = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
        G = np.zeros((n, m, 3))
        s = -1 if back else 1
        for i, f in enumerate(np.linspace(0, 1, n)):
            c = np.array([np.interp(f * k[-1], k, path[:, j]) for j in (0, 1)])
            half = np.interp(f, np.linspace(0, 1, len(wide)), wide) / 2
            for j, g in enumerate(np.linspace(-1, 1, m)):
                o = np.array([c[0] + g * half * (-s), c[1] - (0.012 * abs(g) + slant * g) * f, 0.0])
                # (and between it and the next: an edge there would come up through it)
                h = max([0.6 - x[3] for x in (q.ray_cast([o[0] + e * half / (m - 1), o[1], 0.6 * s], [0, 0, -s], 0.6) for q in t for e in (-1, -0.5, 0, 0.5, 1)) if x[3] is not None] or [0.10])
                o[2] = s * h
                G[i, j] = o
        z = G[..., 2] * s
        for i in range(1, n):   # (it hangs: no nearer than a little less than above)
            z[i] = np.maximum(z[i], z[i - 1] - 0.020)
        z = np.maximum(z, ndimage.gaussian_filter(z, (1.2, 0.8), mode="nearest"))
        g = np.linspace(-1, 1, m)[None]
        z = z + (gap + 0.006) * step(0.02, 0.16, np.linspace(0, 1, n))[:, None] - 0.006 + 0.007 * (0.5 + 0.5 * np.cos(g * np.pi * folds / 2)) * np.linspace(0.3, 1, n)[:, None] + 0.004 * (1 - np.linspace(1, 0, n)[:, None] ** 2)
        # (it comes out from between the folds, not off the top of them like a thing stuck on)
        z = z - 0.016 * step(0.12, 0.0, np.linspace(0, 1, n))[:, None]
        G[..., 2] = z * s
        S.add(G, box, [0, G[n // 2, m // 2, 1], 0])
        return S


def over_shoulders(a, much=0.020, seed=0):
    """a scarf's hem where it goes over the shoulders: higher, so that it ends on them (reaching past them it stood out over
    the arms like two wings, cut off straight), and nowhere quite level"""
    side = np.exp(-(((abs(a) - 1.55) / 0.55) ** 2))
    return much * side + 0.0045 * np.sin(5 * a + seed) + 0.003 * np.sin(9 * a + 2 * seed)


# how wide a cloak falls at each height, from the middle to the side, over arms that hang inside it
BELL = [0.10, 0.84, 1.08, 1.25, 1.40], [0.335, 0.325, 0.310, 0.285, 0.245]


def recipes(w, add):
    f, m = w.figs["f"], w.figs["m"]
    L = faces.landmarks(f)

    def lying(fig, name, top, low, arms=1.0):
        """a cloth lying on `name`: with the head above `top`, with what it lies on below `low` (arms: how much of a sleeve's going)"""
        def fn(p):
            W = np.zeros((len(p), len(fig.skel.names)))
            k = step(low, top, p[:, 1])
            n = (1 - k) * k * 1.2
            W[:, fig.bone("Head")], W[:, fig.bone("neck_01")] = k, n
            D = w.finished(name).part
            far, at = cKDTree(D.pose).query(p, k=24)
            near = 1 / (far + 0.02) ** 2
            on = (D.W[at] * near[..., None]).sum(1) / near.sum(1)[:, None]
            if arms < 1:
                a = [i for i, b in enumerate(fig.skel.names) if b.startswith(("upperarm", "lowerarm", "hand"))]
                keep = arms * step(1.30, 1.46, p[:, 1])   # (below the hands it goes with the legs alone)
                off = on[:, a].sum(1) * (1 - keep)
                on[:, a] *= keep[:, None]
                low_ = step(1.05, 0.85, p[:, 1])
                on[:, fig.bone("pelvis")] += off * low_
                off = off * (1 - low_)
                on[:, fig.bone("spine_03")] += off
            W += on * np.clip(1 - k - n, 0, 1)[:, None]
            return W / W.sum(1, keepdims=True)
        return fn

    # ------------------------------------------------------------ an abaya worn open
    def parted(cut, gap):
        """the front opened from the neck to the hem, its two edges drawn apart: gap(y), half of it"""
        def fn(v, f_, u, W, mv, T):
            v0 = v
            mid_ = np.nonzero((np.abs(v0[:, 0]) < 0.0035) & (v0[:, 2] > robes.MID[2]) & (T[:, 0] < 0.02))[0]
            on = set(mid_.tolist())
            extra, src, n, out = {}, [], len(v), []
            for q in f_:
                left = v0[q, 0].mean() < 0
                r = []
                for i in q:
                    if left and i in on:
                        if i not in extra:
                            extra[i] = n + len(src)
                            src.append(i)
                        r.append(extra[i])
                    else:
                        r.append(i)
                out.append(r)
            src = np.array(src, int)
            grow = lambda a: np.concatenate([a, a[src]])
            v, W, T, mv = grow(v), grow(W), grow(T), [grow(x) for x in mv]
            side = np.where(v[:, 0] > 0, 1.0, -1.0)
            side[mid_], side[n:] = 1.0, -1.0
            fr = (v[:, 2] > robes.MID[2]) & (T[:, 0] < 0.05)
            X = 0.22
            x = np.abs(v[:, 0])
            g = gap(v[:, 1])
            v = v.copy()
            v[:, 2] -= np.where(fr, 0.055 * step(X, 0, x) * step(1.1, 0.4, v[:, 1]), 0)
            v[:, 0] = np.where(fr & (x < X), side * (g + x * (X - g) / X), v[:, 0])
            return v, out, u, W, mv, T
        return fn

    def abaya_open():
        cut = robes.Cut(f, girth=(0.355, 0.300), hem=0.04, ease=(0.030, 0.038), sleeve=(0.030, 0.060), droop=0.040, neck_to=1.52, chest=1.40, loose=50, hip_ease=0.04)

        gap = lambda y: 0.035 + 0.045 * step(1.45, 1.05, y) + 0.015 * step(1.0, 0.1, y)

        def edge(p, front):
            return np.maximum(np.abs(p[..., 0]) - gap(p[..., 1]), 0) * (front > 0.5) + 9 * (front <= 0.5)

        def paint(p, t, front):
            x = edge(p, front)
            c = 1 - (0.20 * line(x, 0.030, 0.0016) + 0.10 * line(x, 0.004, 0.003)) * (t < 0.02) - 0.18 * line(t, 0.93, 0.004) - 0.12 * line(p[..., 1], 0.075, 0.0016) * (t < 0.02)
            return c, 0.0007 * step(0.031, 0.028, x) * (t < 0.02)

        def mask(p, t, front):
            # a border worked down both edges, its inner side in shallow waves (the picture's dots are 9 mm of cloth: the stem and
            # leaves it had were lost in them)
            x, y = edge(p, front), p[..., 1]
            return np.clip(0.5 + (0.021 + 0.003 * np.sin(y * 105) - x) / 0.018, 0, 1) * (t < 0.02)


        def held(v):
            # (left to hang, the two edges swing together: held apart, as they are when she walks into them)
            edge_ = (v[:, 2] > robes.MID[2]) & (np.abs(np.abs(v[:, 0]) - gap(v[:, 1])) < 0.004)
            return np.maximum(np.clip((v[:, 1] - 1.47) / 0.03, 0, 1), np.where(edge_, 1.0, 0.0))

        made = w.hung("abaya_open", "f", cut, OVER, (352, 352), frames=45, pin=held, paint=paint, mask=mask, bend=0.25, mass=0.3,
                      after=parted(cut, gap), lods=(2700, 640, 190), over=("dress_f_shirt",), neckline=(0.004, 0.072, 1.515))
        P = made.part
        cuts.clear(w, P, ("body_f", "tunic_f", "blouse_f_long", "dress_f_shirt"), lambda p: 0.010 + 0.010 * step(1.0, 0.7, p[:, 1]), most=0.07)
        # (its sleeves' ends had fallen into folds as they hung, and what they were pushed off tore those: drawn out again to a plain wide cuff)
        q = np.zeros((int(P.place.max()) + 1, 3))
        q[P.place] = P.pose
        M = cloth.neighbours(len(q), P.place[P.tris].tolist())
        k = np.zeros(len(q))
        k[P.place] = step(1.25, 1.7, cuts.limb(f, P.pose, P.pose[:, 0])[0]) * (cuts.bones(P, f, "lowerarm", "hand") > 0.4)
        for _ in range(90):
            q += 0.5 * k[:, None] * (M @ q - q)
        cuts.settle(w, P, q[P.place])
        # (and drawn down over the heel of the hand, past every cuff worn in it: a tunic's came out of its end in jags)
        q, t = P.pose.copy(), cuts.limb(f, P.pose, P.pose[:, 0])[0]
        for side, S in ((1, "_l"), (-1, "_r")):
            u = f.at("hand" + S) - f.at("lowerarm" + S)
            q += (0.036 * step(1.35, 1.95, t) * (cuts.bones(P, f, "lowerarm", "hand") > 0.4) * (P.pose[:, 0] * side > 0))[:, None] * u / np.linalg.norm(u)
        cuts.settle(w, P, q)
        cuts.clear(w, P, ("body_f", "tunic_f", "blouse_f_long", "dress_f_shirt"), lambda p: 0.006 + 0.007 * step(1.5, 1.8, cuts.limb(f, p, p[:, 0])[0]), on=k[P.place] > 0, most=0.05)
        P.fitted, P.moves = True, {}
        return cuts.turned(w, made)

    add("abaya_open", abaya_open)

    # ------------------------------------------------------------ an abaya worn from the head
    def ras():
        """The abaya worn from the crown of the head (abaya ras), as older women do: one wide cloth over head, shoulders and
        arms to the ground, held closed at the chest and falling a little open below."""
        over = [parts.tree(*w.surface(n)) for n in ("body_f", "hijab_c", "abaya", "dress_f_shirt")]
        head = over[:2]
        C = np.array([0, L["eye"] + 0.02, 0.02])
        hem, front = 0.055, [(1.80, 0.0), (1.76, 0.0), (1.735, 34), (1.70, 56), (1.62, 60), (1.56, 50), (1.50, 26), (1.42, 8), (1.30, 4), (1.0, 5.5), (0.5, 10), (0.0, 13)]
        ys, fa = np.array(front)[::-1].T

        def grid(cols, rows, crown):
            Y = np.concatenate([[None] * crown, np.interp(np.linspace(0, 1, rows), [0, 0.28, 0.5, 1], [1.745, 1.47, 1.18, hem])])
            G = np.zeros((crown + rows, cols, 3))
            us = np.linspace(0, 1, cols)
            R = np.zeros((rows, cols))
            A = np.zeros((rows, cols))
            for r, y in enumerate(Y[crown:]):
                a0 = np.radians(np.interp(y, ys, fa))
                A[r] = a0 + us * (2 * np.pi - 2 * a0)
                for c, a in enumerate(A[r]):
                    R[r, c] = hit_from_outside(over, np.array([0, y, 0.0]), np.array([np.sin(a), 0, np.cos(a)]))
            raw = R.copy()
            for r in range(rows - 2, -1, -1):
                R[r] = np.maximum(R[r], R[r + 1] - 1.35 * (Y[crown + r] - Y[crown + r + 1]))
            R = np.maximum(raw, ndimage.gaussian_filter(R, (0.8, 40 / 360 * cols / 2.2), mode="nearest"))
            for r in range(1, rows):
                R[r] = np.maximum(R[r], R[r - 1] * 0.992)
            y = Y[crown:].astype(float)[:, None]
            # (as it's cut here the arms are held out from the sides; worn, they hang inside it: from the shoulders it falls past them)
            way = np.hypot(np.sin(A) * np.interp(y, *BELL), np.cos(A) * 0.27)
            R = R + (np.minimum(R, way) - R) * step(1.46, 1.39, y)
            fall = step(1.45, 0.5, y)
            k = 9 * A + 1.3 * np.sin(2 * A + 0.6) + 0.35 * (1.4 - y)
            R = R + 0.011 + 0.012 * step(1.62, 1.45, y) + fall * (0.024 * np.cos(k) + 0.012 * np.cos(2.0 * k + 1.1) + 0.022)
            G[crown:] = np.stack([np.sin(A) * R, y * np.ones_like(A), np.cos(A) * R], -1)
            top = np.array([0, 0.99, -0.12])
            for c in range(cols):
                e = G[crown, c] - C
                far = np.linalg.norm(e)
                e /= far
                K = np.arccos(np.clip(e @ top, -1, 1))
                for r in range(crown):
                    q = r / crown
                    d = (np.sin((1 - q) * K) * top + np.sin(q * K) * e) / np.sin(K)
                    h = hit_from_outside(head, C, d, 0.35) + 0.011
                    G[r, c] = C + d * (h + (far - h) * step(0.55, 1.0, q))
            G[0] = G[0].mean(0)
            return G

        def level(cols, rows, crown):
            S = hats.Sheets()
            G = grid(cols, rows, crown)
            S.add(G, (0.02, 0.0, 0.98, 1.0), [0, 1.0, 0])
            return S
        size = (240, 240)
        made = hats.build(w, "abaya_ras", f, OVER, size, [level(46, 19, 5), level(21, 10, 3), level(12, 5, 2)], ao=(0.45, 0.55), weigh=lying(f, "abaya", 1.62, 1.50, arms=0.6))
        P = made.part
        legs = P.W[:, [i for i, n in enumerate(f.skel.names) if n.startswith(("thigh", "calf"))]].sum(1)
        P.flags = np.where(legs > 0.02, FLAG_SKIRT, 0).astype(P.flags.dtype)
        flat(made, size)
        n1 = None

        def fn(p, arm):
            a, y = np.arctan2(p[..., 0], p[..., 2]), p[..., 1]
            wob = noise(y.shape, 31, 22) * 0.9
            big = ridge(a * 5.5 + wob + 0.8 * np.sin(y * 3)) * step(1.5, 1.2, y) * 0.0050
            low = ridge(a * 11 + wob * 1.7 + y * 1.5) * step(1.15, 0.5, y) * 0.0032
            sh = ridge((np.abs(a) - 1.2) * 4 + (y - 1.5) * 16 + wob) * step(1.62, 1.52, y) * step(1.10, 1.30, y) * 0.0040
            h = big + low + sh
            return np.clip(0.10 - h * 26, 0, 0.22), h
        return painted(w, made, fn)


    # ------------------------------------------------------------ the bisht
    def bisht():
        """The bisht: a wide thin cloak over the shoulders of a dishdasha, open down the front, a band of gold thread (zari)
        round the neck and down both edges. The ghutra lies over it; his arms are inside it."""
        over = [parts.tree(*w.surface(n)) for n in ("body_m", "dishdasha")]
        back = [parts.tree(*w.surface("ghutra_back"))]
        hem = 0.10
        ys, half = np.array([(1.60, 0.052), (1.50, 0.058), (1.40, 0.050), (1.25, 0.052), (1.0, 0.066), (0.5, 0.090), (0.0, 0.105)])[::-1].T   # (how far off the middle each edge hangs)

        def grid(cols, rows):
            Y = np.interp(np.linspace(0, 1, rows), [0, 0.30, 0.52, 1], [1.525, 1.40, 1.15, hem])
            us = np.linspace(0, 1, cols)
            R, A = np.zeros((rows, cols)), np.zeros((rows, cols))
            c0 = np.interp(Y, [1.40, 1.50], [0.0, 0.02])
            for r, y in enumerate(Y):
                a0 = np.arcsin(np.clip(np.interp(y, ys, half) / np.interp(y, [1.0, 1.35, 1.50], [0.22, 0.17, 0.115]), 0, 0.8))
                A[r] = a0 + us * (2 * np.pi - 2 * a0)
                for c, a in enumerate(A[r]):
                    R[r, c] = hit_from_outside(over, np.array([0, y, c0[r]]), np.array([np.sin(a), 0, np.cos(a)]))
            lies = np.array([[max(hit_from_outside(back, np.array([0, y + d, c0[r]]), np.array([np.sin(a), 0, np.cos(a)])) for d in (-0.012, 0, 0.012)) if 1.33 < y < 1.515 and np.cos(a) > 0.05 else 0 for a in A[r]] for r, y in enumerate(Y)])
            lies = ndimage.maximum_filter(lies, (1, 3 if cols > 30 else 1))
            raw = R.copy()
            for r in range(rows - 2, -1, -1):
                R[r] = np.maximum(R[r], R[r + 1] - 2.6 * (Y[r] - Y[r + 1]))
            R = np.maximum(raw, ndimage.gaussian_filter(R, (0.5, 24 / 360 * cols / 2.2), mode="nearest"))
            for r in range(1, rows):
                R[r] = np.maximum(R[r], R[r - 1] * 0.992)
            y = Y[:, None]
            way = np.hypot(np.sin(A) * np.interp(y, *BELL), np.cos(A) * 0.255)
            R = R + (np.minimum(R, way) - R) * step(1.46, 1.39, y)
            fall = step(1.35, 0.5, y)
            k = 8 * A + 1.1 * np.sin(2 * A + 0.9) + 0.3 * (1.4 - y)
            # (in front of the shoulders over the thrown-back ghutra's sides, which it's put on after)
            R = np.where((np.cos(A) > 0.05) & (y > 1.33) & (y < 1.515) & (lies < R + 0.035), np.maximum(R, lies + 0.002), R)
            R = R + 0.0055 + 0.007 * step(1.42, 1.25, y) + fall * (0.018 * np.cos(k) + 0.009 * np.cos(2 * k + 0.7) + 0.018)
            return np.stack([np.sin(A) * R, y * np.ones_like(A), c0[:, None] + np.cos(A) * R], -1)

        def level(cols, rows):
            S = hats.Sheets()
            S.add(grid(cols, rows), (0.02, 0.0, 0.98, 1.0), [0, 0.9, 0])
            return S
        names = m.skel.names
        arms_, legs_ = [i for i, n in enumerate(names) if n.startswith(("upperarm", "lowerarm", "hand", "clavicle"))], [i for i, n in enumerate(names) if n.startswith(("thigh", "calf"))]

        def goes(p):
            D = w.finished("dishdasha").part
            far, at = cKDTree(D.pose).query(p, k=24)
            near = 1 / (far + 0.02) ** 2
            W = (D.W[at] * near[..., None]).sum(1) / near.sum(1)[:, None]
            keep = step(1.30, 1.44, p[:, 1])
            off = W[:, arms_].sum(1) * (1 - keep)
            W[:, arms_] *= keep[:, None]
            low_ = step(1.05, 0.85, p[:, 1])
            W[:, m.bone("pelvis")] += off * low_
            W[:, m.bone("spine_03")] += off * (1 - low_)
            return W / W.sum(1, keepdims=True)
        size = (224, 256)
        made = hats.build(w, "bisht", m, OVER, size, [level(44, 18), level(20, 9), level(11, 5)], ao=(0.5, 0.5), weigh=goes)
        P = made.part
        P.flags = np.where(P.W[:, legs_].sum(1) > 0.02, FLAG_SKIRT, 0).astype(P.flags.dtype)
        flat(made, size)

        def zari(p, arm):
            x, y, z = p[..., 0], p[..., 1], p[..., 2]
            d = np.abs(x) - np.interp(y, ys, half) * 0.95
            front = z > 0.02
            wide = 0.017 + 0.016 * step(1.12, 1.16, y)
            # (a ramp two of the picture's dots wide, not a step: the game draws a straight line through its middle, where a step
            # is a stair; and no pattern in it, whose squares were no bigger than the dots)
            edge = np.clip(0.5 + (wide - d) / 0.016, 0, 1) * front
            neck = np.clip(0.5 + (y - 1.4965) / 0.016, 0, 1)
            return np.maximum(edge, neck)

        def fn(p, arm):
            a, y = np.arctan2(p[..., 0], p[..., 2]), p[..., 1]
            wob = noise(y.shape, 61, 22) * 0.9
            h = ridge(a * 5 + wob + 0.8 * np.sin(y * 3)) * step(1.3, 1.0, y) * 0.0040 + ridge(a * 10 + wob * 1.6 + y) * step(1.1, 0.5, y) * 0.0026
            g = zari(p, arm)
            return np.clip(0.10 - h * 28, 0, 0.2) * (1 - g), h * (1 - g) + 0.0007 * g
        return painted(w, made, fn, zari)

    add("bisht", bisht)

    def rim():
        """the edge of the white cap under a ghutra, a finger of it seen below the fold over the forehead"""
        t = [parts.tree(*w.surface("body_m"))]
        G_ = w.finished("ghutra").part
        e = G_.pose[(np.abs(G_.pose[:, 0]) < 0.012) & (G_.pose[:, 2] > 0.10) & (G_.pose[:, 1] > 1.60)]
        low = e[:, 1].min()       # (where the fold's edge crosses the middle of the forehead)
        w.say("    the fold's edge is at", round(float(low), 4))

        def level(n, tall):
            S = hats.Sheets()
            an = np.radians(np.linspace(-62, 62, n))
            G = np.zeros((n, len(tall), 3))
            for i, a in enumerate(an):
                d = np.array([np.sin(a), 0, np.cos(a)])
                for j, (dy, off) in enumerate(tall):
                    y = low + dy + 0.012 * (1 - np.cos(a))
                    o = np.array([0, y, 0.055])
                    G[i, j] = o + d * (hit_from_outside(t, o, d, 0.2) + off)
            S.add(G, (0.0, 0.0, 1.0, 1.0), [0, low, 0.05])
            return S
        prof = [(-0.0085, 0.0005), (-0.0085, 0.0026), (-0.002, 0.0030), (0.014, 0.0028)]
        made = hats.build(w, "gahfiya_rim", m, HEAD, (96, 16), [level(17, prof), level(9, [prof[1], prof[3]]), level(4, [prof[1], prof[3]])], ao=(0.8, 0.2))
        flat(made, (96, 16))

        def fn(p, arm):
            a, y = np.arctan2(p[..., 0], p[..., 2] - 0.055), p[..., 1] - low
            return 0.16 * line(y, -0.0035, 0.0012) + 0.10 * (np.sin(a * 150) > 0.4) * (y > -0.002), 0 * a
        return painted(w, made, fn)

    add("gahfiya_rim", rim)

    # ------------------------------------------------------------ scarves
    def close():
        """A scarf pinned close (as many Arab women wear it): smooth over the crown, drawn under the chin in pleats that run
        together at a pin by the right cheek, its end a short point over the chest."""
        hem = lambda a: 1.462 - 0.098 * np.exp(-(a / 0.72) ** 2) - 0.045 * np.exp(-((abs(a) - np.pi) / 0.8) ** 2) + over_shoulders(a, 0.022, 1.0)
        pad = lambda a, y: 0.0050 + 0.0045 * step(1.60, 1.50, y) + 0.0035 * step(0.9, 2.2, abs(a)) * step(1.60, 1.70, y) + 0.005 * step(1.50, 1.47, y) * step(0.8, 1.3, abs(a))
        W_ = Wrap(w, f, ("body_f", "abaya", "abaya_open"), (62, 1.648, 0.092, 0.085), hem, pad, slack=0.75)

        def level(cols, up, down):
            return W_.sheets(hats.Sheets(), cols, up, down)[0]
        size = (288, 208)
        made = hats.build(w, "hijab_c", f, HEAD, size, [level(52, 10, 9), level(22, 5, 5), level(12, 3, 3)], ao=(0.45, 0.55), weigh=lying(f, "abaya", 1.60, 1.47))
        flat(made, size)

        def fn(p, arm):
            x, y, z = p[..., 0], p[..., 1], p[..., 2]
            a = np.arctan2(x, z - 0.03)
            wob = noise(y.shape, 41, 16) * 0.35
            # (from the pin by her right cheek, fanning under the chin and down)
            px, py = a + 0.98, (y - 1.612) / 0.085
            r, th = np.hypot(px, py), np.arctan2(py, px)
            fan = ridge(th * 9.5 + wob) * step(0.10, 0.35, r) * step(2.6, 1.5, r) * step(1.625, 1.60, y) * 0.0036
            crown = ridge((y - 1.70) * 55 + a * 2.2 + wob) * step(0.8, 1.3, np.abs(a)) * step(2.9, 2.0, np.abs(a)) * step(1.60, 1.63, y) * step(1.78, 1.74, y) * 0.0024
            pin = step(0.006, 0.004, np.hypot((a + 0.98) * 0.10, y - 1.612)) * 0.002
            h = fan + crown + pin
            return np.clip(0.10 - h * 42, 0, 0.26) + 0.16 * line(r, 0.10, 0.03), h
        return painted(w, made, fn)

    add("hijab_c", close)

    def wound():
        """A scarf wound twice round: over a band of another cloth on the forehead, soft and full at the neck, its end
        laid over the left shoulder in front."""
        hem = lambda a: 1.468 - 0.070 * np.exp(-(a / 0.9) ** 2) - 0.030 * np.exp(-((abs(a) - np.pi) / 0.9) ** 2) + over_shoulders(a, 0.024)
        roll = lambda a, y: 0.5 + 0.5 * np.cos((y - 1.500 - 0.018 * np.sin(a + 0.6)) * 2 * np.pi / 0.052)
        pad = lambda a, y: 0.0065 + (0.012 + 0.010 * roll(a, y)) * step(1.625, 1.585, y) * step(1.44, 1.49, y) + 0.003 * step(1.62, 1.72, y) * step(0.6, 1.4, abs(a))
        W_ = Wrap(w, f, ("body_f", "abaya", "abaya_open"), (66, 1.650, 0.102, 0.090), hem, pad, slack=0.62)
        W_.tails = 1

        def level(cols, up, down, n, m_):
            S, _, low = W_.sheets(hats.Sheets(), cols, up, down)
            q, c = low.reshape(-1, 3), low.shape[1]
            tri = [t for r in range(low.shape[0] - 1) for i in range(c - 1) for t in ([r * c + i, (r + 1) * c + i, (r + 1) * c + i + 1], [r * c + i, (r + 1) * c + i + 1, r * c + i + 1])]
            W_.tail(S, [parts.tree(q, np.array(tri))], [(0.052, 1.530), (0.085, 1.42), (0.100, 1.30), (0.098, 1.14)], (0.065, 0.12, 0.14, 0.15), False, (0.02, 0.79, 0.98, 0.99), n, m_, slant=0.016)
            return S
        size = (288, 240)
        made = hats.build(w, "hijab_a", f, HEAD, size, [level(64, 9, 10, 9, 6), level(28, 4, 5, 5, 3), level(12, 3, 4, 3, 2)], ao=(0.45, 0.55), weigh=lying(f, "abaya", 1.60, 1.47))
        flat(made, size)

        def fn(p, arm):
            x, y, z = p[..., 0], p[..., 1], p[..., 2]
            a = np.arctan2(x, z - 0.03)
            wob = noise(y.shape, 71, 17)
            # (its windings one over another round the neck, aslant: no two folds as deep, as long or as far apart, or it
            # is a stack of rings)
            far = noise(y.shape, 72, 34)
            deep = np.clip(0.42 + 0.5 * noise(y.shape, 73, 22), 0.06, 1)
            wound_ = ridge((y - 1.500 - 0.040 * np.sin(a + 0.6) - 0.016 * np.sin(2 * a - 0.8)) * 2 * np.pi / 0.037 + far * 2.6 + wob * 0.8) * deep * step(1.625, 1.60, y) * step(1.43, 1.47, y) * 0.0036
            crown = ridge((y - 1.70) * 38 + np.abs(a) * 3.1 + wob * 0.5) * step(0.7, 1.2, np.abs(a)) * step(1.61, 1.65, y) * step(1.79, 1.74, y) * 0.0028
            down = ridge(x * 80 + wob * 0.8) * step(1.42, 1.36, y) * (z > 0) * 0.0030
            h = wound_ + crown + down
            return np.clip(0.08 - h * 26, 0, 0.20), h
        return painted(w, made, fn)

    add("hijab_a", wound)

    def shayla():
        """The shayla: a long light scarf laid over the hair, well back off the brow, once loosely round under the chin and
        its two ends let fall, one down the front and one behind."""
        hem = lambda a: 1.440 - 0.055 * np.exp(-(a / 0.8) ** 2) - 0.05 * np.exp(-((abs(a) - np.pi) / 0.9) ** 2) + 0.006 * np.sin(3 * a) + over_shoulders(a, 0.034, 2.0)
        pad = lambda a, y: 0.0075 + 0.013 * step(1.63, 1.56, y) + 0.004 * step(1.62, 1.72, y) * step(0.6, 1.4, abs(a))
        W_ = Wrap(w, f, ("body_f", "abaya", "abaya_open"), (70, 1.652, 0.118, 0.094), hem, pad, slack=0.55)
        W_.tails = 2

        def level(cols, up, down, n, m_):
            S, _, low = W_.sheets(hats.Sheets(), cols, up, down)
            q = low.reshape(-1, 3)
            c = low.shape[1]
            tri = [[r * c + i, (r + 1) * c + i, (r + 1) * c + i + 1] for r in range(low.shape[0] - 1) for i in range(c - 1)] + [[r * c + i, (r + 1) * c + i + 1, r * c + i + 1] for r in range(low.shape[0] - 1) for i in range(c - 1)]
            t = [parts.tree(q, np.array(tri))]
            W_.tail(S, t, [(0.050, 1.47), (0.075, 1.36), (0.085, 1.20), (0.080, 0.98)], (0.07, 0.10, 0.13, 0.15), False, (0.02, 0.79, 0.49, 0.99), n, m_)
            W_.tail(S, t, [(-0.045, 1.46), (-0.075, 1.36), (-0.080, 1.22), (-0.075, 1.06)], (0.07, 0.11, 0.14, 0.16), True, (0.51, 0.79, 0.98, 0.99), n, m_)
            return S
        size = (288, 256)
        made = hats.build(w, "shayla", f, HEAD, size, [level(54, 9, 8, 11, 7), level(20, 5, 5, 6, 3), level(11, 3, 3, 3, 2)], ao=(0.45, 0.55), weigh=lying(f, "abaya", 1.60, 1.47))
        flat(made, size)

        def fn(p, arm):
            x, y, z = p[..., 0], p[..., 1], p[..., 2]
            a = np.arctan2(x, z - 0.03)
            wob = noise(y.shape, 51, 18)
            # (loops hanging under the chin, one below another)
            drop = y - 1.5 - 0.060 * (1 - np.cos(np.clip(a - 0.25, -2.0, 2.0)))
            loops = ridge(drop * 52 + wob * 1.3 + 0.8 * np.sin(drop * 34)) * step(1.60, 1.57, y) * step(1.37, 1.41, y) * step(1.9, 1.1, np.abs(a - 0.1)) * (0.75 + 0.5 * noise(y.shape, 52, 40)) * 0.0050
            behind = ridge(a * 6.5 + wob * 1.2) * step(1.7, 2.2, np.abs(a)) * step(1.62, 1.55, y) * 0.0030
            down = ridge(x * 88 + wob * 0.7) * step(1.40, 1.34, y) * 0.0030
            side = ridge(np.abs(a) * 7.5 + (y - 1.6) * 7 + wob * 0.5) * step(1.0, 1.3, np.abs(a)) * step(1.55, 1.60, y) * step(1.79, 1.72, y) * 0.0034
            h = loops + down + side + behind
            return np.clip(0.10 - h * 34, 0, 0.26), h
        return painted(w, made, fn)

    add("shayla", shayla)
    add("abaya_ras", ras)   # (it lies over the pinned scarf)

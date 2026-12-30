"""Hats made here, each sitting where such a thing sits: a rider's open helmet down over the ears with its strap
under the chin, a site worker's hard hat level on its headband a finger above the brows, a cloth cap pulled down to
the top of the ears. Each is rings of points round the head, laid in strips of its own picture (PARTS), so what is
shell, lining, peak and strap can be painted apart.

Each is made three times, once for each distance (fewer rings, and less of what's under its rim): a peak is two
sheets a finger's breadth apart, and thinning that from the near one folds one through the other."""
import numpy as np
from scipy import ndimage

import bake
import faces
import parts
from robes import smoothstep as step

DARK = 0.15                    # lining, straps and trim: dark whatever colour the hat is (srgb, as the picture is)


def middle(fig):
    """the middle of the skull: a hat's rings go round it"""
    L = faces.landmarks(fig)
    return np.array([0.0, L["eye"] + 0.025, L["front"] - 0.097])


def head_only(fig, n):
    W = np.zeros((n, len(fig.skel.names)))
    W[:, fig.bone("Head")] = 1
    return W


class Sheets:
    """strips of a hat, gathered: each a grid of points (along, across, 3) with its own box of the picture"""

    def __init__(self):
        self.V, self.F, self.U, self.n = [], [], [], 0

    def add(self, grid, box, inside, ring=False, uv=None):
        """box: (u0, v0, u1, v1), u along the grid's first way (or uv: each point's own); inside: a point it faces
        away from; ring: its last row is its first again (it goes all the way round)"""
        n, m = grid.shape[:2]
        if uv is None:
            u = np.linspace(box[0], box[2], n)[:, None] * np.ones(m)
            v = np.ones(n)[:, None] * np.linspace(box[1], box[3], m)
            uv = np.stack([u, v], -1)
        i, j = n // 2, m // 2
        q = grid[i, j]
        way = np.cross(grid[min(i + 1, n - 1), j] - grid[i - 1, j], grid[i, min(j + 1, m - 1)] - grid[i, j - 1])
        turn = np.dot(way, q - np.asarray(inside)) < 0
        at = self.n
        self.V.append(grid.reshape(-1, 3))
        for a in range(n - 1):
            for b in range(m - 1):
                c = [(a, b), (a + 1, b), (a + 1, b + 1), (a, b + 1)]
                c = c[::-1] if turn else c
                self.F.append([at + x * m + y for x, y in c])
                self.U.append(np.array([uv[x, y] for x, y in c]))
        self.n += n * m

    def joined(self):
        """points and faces, a ring's two ends one row of points (or light would break along the back)"""
        V = np.concatenate(self.V)
        key = {}
        ids = np.array([key.setdefault(tuple(np.round(p / 1e-5).astype(np.int64)), i) for i, p in enumerate(V)])
        return V, [[int(ids[i]) for i in q] for q in self.F]


def build(w, name, fig, slot, size, levels, ao, weigh=None, least=None):
    """a hat from its three levels of detail (Sheets, the finest first), all on one picture; the picture's light and
    shade are the finest's. weigh(points) -> what each goes with (left out: the head alone). least(uv) -> the least of
    the sky a point is said to see"""
    from wardrobe import Made
    V, F, U, of = [], [], [], []
    for k, S in enumerate(levels):
        v, f = S.joined()
        F += [[i + sum(map(len, V)) for i in q] for q in f]
        V.append(v)
        U += S.U
        of += [k] * sum(len(q) - 2 for q in f)
    V, of = np.concatenate(V), np.array(of)
    W = head_only(fig, len(V)) if weigh is None else weigh(V)
    P = parts.Part(name, fig.sex, fig.st.rest(V, W, fig.easy_mats), F, U, W, slot, name, pose=V)
    P.lods = [P.tris[of == k] for k in range(len(levels))]
    n = np.zeros_like(P.pose)
    for l in P.lods:
        on = np.unique(l)
        n[on] = P.shade(l)[on]
    P.set_normals(n, fig.easy_mats)
    P.bound = True
    w.say("   ", name, [len(l) for l in P.lods], "triangles")
    sky = parts.occlusion(P.pose, n, [parts.tree(P.pose, P.lods[0])], reach=0.06, rays=16)
    if least is not None:
        sky = np.maximum(sky, least(P.uv))
    sh, at, on = bake.raster(P.uv, P.lods[0], size, sky[:, None], P.pose)
    c = bake.srgb(np.clip(bake.NEUTRAL * np.clip(ao[0] + ao[1] * sh[..., 0], 0, 1), 0, 1))[..., None] * np.ones(3)
    return Made(P, name, size, bake.fill(c, on))


def egg(c, radii, a, el, square=0.75):
    """points of an egg-shaped shell round c. radii: to the side, up, to the front, to the back; below its middle it
    falls straighter than a ball does (square: 1 a ball)"""
    a, el = np.broadcast_arrays(np.asarray(a, float), np.asarray(el, float))
    rz = np.where(np.cos(a) > 0, radii[2], radii[3])
    k = np.cos(np.where(el < 0, el * square, el))
    return c + np.stack([radii[0] * k * np.sin(a), radii[1] * np.sin(el), rz * k * np.cos(a)], -1)


def skin_at(tree, o, d, reach=0.3):
    """how far out from `o` along `d` the head is (looked for from outside)"""
    h = tree.ray_cast((np.asarray(o) + np.asarray(d) * reach).tolist(), (-np.asarray(d)).tolist(), reach)
    return None if h[3] is None else reach - h[3]


def crown(c, radii, rim, cols, rows, lift=None):
    """the outside of a shell: (cols + 1, rows + 1, 3), from its rim (rim(a): how high) up to its top; and each
    column's angle. lift(a, el): what stands up off it (ridges), m"""
    a = np.linspace(-np.pi, np.pi, cols + 1)
    el0 = np.arcsin(np.clip((rim(a) - c[1]) / radii[1], -0.95, 0.95))
    h = np.linspace(0, 1, rows + 1) ** 0.85
    el = el0[:, None] + (np.pi / 2 - el0[:, None]) * h[None]
    A = a[:, None] * np.ones(rows + 1)
    G = egg(c, radii, A, el)
    if lift is not None:
        out = G - c
        out /= np.linalg.norm(out, axis=-1, keepdims=True)
        G = G + out * lift(A, el)[..., None]
    return G, a


def lined(tree, c, G, pad, bead=0.0025, thick=0.010):
    """what is seen under a shell's rim: its edge rolled over, and the padding from there up and in to the head.
    G: the shell (its first row across is the rim); pad: how far up the padding meets the head, m"""
    rim, up = G[:, 0], G[:, 1] - G[:, 0]
    up /= np.linalg.norm(up, axis=1, keepdims=True)
    axis = np.stack([0 * rim[:, 0], rim[:, 1], 0 * rim[:, 0] + c[2]], 1)
    out = rim - axis
    far = np.linalg.norm(out, axis=1, keepdims=True)
    out /= far
    rows = [rim, rim + out * bead - up * bead * 1.2, rim - out * (thick * 0.5) - up * bead * 1.6, rim - out * thick]
    # the padding: against the head `pad` higher up (never outside the shell)
    high = axis + [0, pad, 0]
    d = out * [1, 0, 1]
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    near = np.array([skin_at(tree, o, k) or 0.07 for o, k in zip(high, d)])
    near = ndimage.gaussian_filter1d(near, 1.5, mode="wrap")
    inner = np.minimum(near + 0.004, (far[:, 0] - thick) * 0.98)
    rows.append((rim - out * thick + (high + d * inner[:, None])) / 2 - out * 0.004)
    rows.append(high + d * inner[:, None])
    return np.stack(rows, 1)


def strap(tree, o, via, wide=0.017, n=33):
    """a chin strap, lying on the face: through the points `via` (from the hat at the wearer's left, under the chin, to
    the hat at the right). o: the middle of the head, which it is laid on from all round"""
    via = np.asarray(via, float)
    t = np.linspace(0, len(via) - 1, n)
    line = np.stack([np.interp(t, np.arange(len(via)), via[:, k]) for k in range(3)], 1)
    line = ndimage.gaussian_filter1d(line, 1.5, axis=0, mode="nearest")
    P = []
    for p in line:
        d = (p - o) / np.linalg.norm(p - o)
        far = skin_at(tree, o, d)
        P.append(o + d * (far if far is not None else np.linalg.norm(p - o)))
    P = ndimage.gaussian_filter1d(np.array(P), 1.0, axis=0, mode="nearest")
    N = P - o
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    along = np.gradient(P, axis=0)
    side = np.cross(along, N)
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    return np.stack([P + side * (k * wide / 2) + N * h for k, h in ((-1.0, 0.0012), (-0.8, 0.0040), (0.0, 0.0048), (0.8, 0.0040), (1.0, 0.0012))], 1)


def peak(base, way, long, droop, thick=0.003, rows=4):
    """a peak, top and underside: base: the line it is sewn or moulded on along (n, 3); way: which way it reaches from
    each point of that; long: how far, at each; droop(x, far): how far it has fallen, by how far to the side it is and
    how far out from where it's sewn on (m)"""
    t = np.linspace(0, 1, rows + 1)
    top = base[:, None] + way[:, None] * (long[:, None] * t[None])[..., None]
    top[..., 1] -= droop(top[..., 0], long[:, None] * t[None])
    low = top - [0, thick, 0]
    low[:, 0] = top[:, 0] - [0, thick * 0.3, 0]
    # over the top, round the edge and back underneath
    return np.concatenate([top, low[:, ::-1]], 1)


# ------------------------------------------------------------------------------------------- the rider's helmet

# an open helmet's picture, down it: the shell, its lining, its peak, the strap
HELMET = dict(shell=(0.0, 0.0, 1.0, 0.58), lining=(0.0, 0.60, 1.0, 0.74), peak=(0.0, 0.76, 0.6, 0.90), strap=(0.0, 0.92, 1.0, 1.0))


def helmet(w, name="helmet_m", sex="m"):
    """An open-face helmet, as riders of delivery scooters wear: a smooth shell over the crown, the ears and the nape,
    open over the face, a short peak, padding seen under its edge, a strap under the chin."""
    fig = w.figs[sex]
    L = faces.landmarks(fig)
    c = middle(fig) + [0, 0.003, -0.006]
    tree = parts.tree(*w.surface("body_" + sex))
    brow, low = L["eye"] + 0.052, L["eye"] - 0.060
    # the edge: over the brows, down in front of the ears, level round the nape
    rim = lambda a: low + (brow - low) * step(np.radians(64), np.radians(36), np.abs(a))
    radii = (0.112, 0.118, 0.128, 0.124)
    o = np.array([0, L["eye"] - 0.035, c[2] + 0.025])
    side = lambda s: [[s * 0.09, L["eye"] - 0.040, c[2] + 0.012], [s * 0.08, L["chin"] + 0.030, L["front"] - 0.085], [s * 0.05, L["chin"] - 0.005, L["front"] - 0.060]]

    def level(cols, rows, lining, peak_rows, strap_n):
        """the helmet at one distance: rings round and up; which rows of what's under the rim (None: none); the
        peak's rows out; points along the strap (0: none)"""
        G, a = crown(c, radii, rim, cols, rows)
        S = Sheets()
        S.add(G, HELMET["shell"], c)
        if lining:
            S.add(lined(tree, c, G, 0.034)[:, lining][:, ::-1], HELMET["lining"], c + [0, 0.5, 0])
        # the peak, on the shell just over the opening
        on = np.abs(a) < np.radians(50)
        base = egg(c, radii, a[on], np.arcsin((brow + 0.012 - c[1]) / radii[1]))
        way = np.stack([0.45 * np.sin(a[on]), -0.20 + 0 * a[on], np.cos(a[on])], 1)
        way /= np.linalg.norm(way, axis=1, keepdims=True)
        long = 0.046 * np.cos(a[on] / np.radians(50) * np.pi / 2) ** 0.55
        S.add(peak(base, way, long, lambda x, far: 0.004 * (far / 0.046) ** 2, rows=peak_rows), HELMET["peak"], c + [0, 0.02, 0.1])
        # the strap: from inside the shell under each ear, under the chin
        if strap_n:
            # (laid on the face once, finely; further off, every third of its points and no round to its edges)
            st_ = strap(tree, o, side(1) + [[0, L["chin"] - 0.03, L["front"] - 0.045]] + side(-1)[::-1], n=25)
            S.add(st_ if strap_n == 25 else st_[::3][:, [0, 2, 4]], HELMET["strap"], c)
        return S
    size = (256, 256)
    # (1,496 triangles near, 360 in the middle distance, 72 far off)
    made = build(w, name, fig, parts.HEAD, size, [level(40, 9, [0, 1, 2, 3, 4, 5], 4, 25), level(20, 5, [0, 3, 5], 2, 9), level(10, 3, None, 1, 0)], ao=(0.55, 0.45))
    u, v = np.meshgrid((np.arange(size[0]) + 0.5) / size[0], (np.arange(size[1]) + 0.5) / size[1])
    shell = (v < 0.59) | ((v > 0.75) & (v < 0.83))  # (and the peak's top; its underside is dark)
    lin = bake.linear(made.colour[..., 0])
    # a seam of trim where the shell ends, and three slots for air over the brows
    h = np.zeros(u.shape)
    ang = (u - 0.5) * 2 * np.pi
    for k in (-1, 0, 1):
        slot = step(0.030, 0.022, np.abs(ang - k * 0.42)) * step(0.008, 0.005, np.abs(v - 0.455)) * (v < 0.59)
        h -= 0.0016 * slot
        lin = lin * (1 - 0.8 * slot)
    web = 0.75 + 0.25 * np.sin(u * size[0] * np.pi * 0.9) * np.sin(v * size[1] * np.pi * 0.9)
    c_ = np.where(shell, lin, bake.linear(np.array(DARK)) * np.where(v > 0.91, web, 1.0) * np.clip(lin / bake.NEUTRAL, 0.3, 1.2))
    made.colour = bake.srgb(np.clip(c_, 0, 1))[..., None] * np.ones(3)
    made.normal = bake.encode_normal(np.clip(bake.slope(ndimage.gaussian_filter(h, 0.7), 0.75, size), -0.7, 0.7))
    return made


# ------------------------------------------------------------------------------------------- the hard hat

HARDHAT = dict(shell=(0.0, 0.0, 1.0, 0.55), brim=(0.0, 0.57, 1.0, 0.72), band=(0.0, 0.74, 1.0, 0.92))


def hardhat(w, name="hardhat_m", sex="m"):
    """A site helmet: a moulded shell standing off the head on its harness, a ridge over the top, a narrow brim all
    round that is a peak at the front; under it the dark headband that carries it."""
    fig = w.figs[sex]
    L = faces.landmarks(fig)
    c = middle(fig) + [0, 0.012, 0.0]
    tree = parts.tree(*w.surface("body_" + sex))
    edge = L["eye"] + 0.046
    rim = lambda a: edge - 0.006 * (0.5 - 0.5 * np.cos(a))  # (a little lower behind)
    radii = (0.099, 0.106, 0.121, 0.117)
    # three ridges from front to back, the middle one the widest
    ridge = lambda a, el: sum(h_ * np.exp(-(((np.cos(el) * np.sin(a) - x_) / w_) ** 2)) for x_, w_, h_ in ((0.0, 0.19, 0.0038), (0.45, 0.07, 0.0022), (-0.45, 0.07, 0.0022))) * step(0.12, 0.45, el)

    def level(cols, rows, brim_rows, band_rows):
        """the hat at one distance: rings round and up; which rows of the brim and of the headband"""
        G, a = crown(c, radii, rim, cols, rows, ridge)
        S = Sheets()
        S.add(G, HARDHAT["shell"], c)
        # the brim: out and a little down from the rim, wider at the front; over its edge and back under to the shell
        r0 = G[:, 0]
        out = (r0 - [0, 0, c[2]]) * [1, 0, 1]
        out /= np.linalg.norm(out, axis=1, keepdims=True)
        front = np.clip(np.cos(a), 0, 1) ** 2.5
        wide = 0.011 + 0.034 * front
        tip = r0 + out * wide[:, None] - np.outer(0.004 + 0.008 * front, [0, 1, 0])
        brim = np.stack([r0, (r0 + tip) / 2 - [0, 0.0006, 0], tip, tip - [0, 0.003, 0], (r0 + tip) / 2 - [0, 0.0042, 0], r0 - out * 0.004 - [0, 0.004, 0]], 1)
        S.add(brim[:, brim_rows][:, ::-1], HARDHAT["brim"], c - [0, 0.3, 0])
        if band_rows:
            # the headband: close round the head, and the dark under the shell from it out to the rim
            d = out
            low, high = r0[:, 1] - 0.012, r0[:, 1] + 0.016
            near = lambda y: ndimage.gaussian_filter1d(np.array([skin_at(tree, [0, y_, c[2]], k) or 0.07 for y_, k in zip(y, d)]), 1.2 * cols / 48, mode="wrap") + 0.0035
            at = lambda y, r: np.stack([d[:, 0] * r, y, c[2] + d[:, 2] * r], 1)
            band = np.stack([r0 - out * 0.004 - [0, 0.004, 0], at(high, near(high) + 0.004), at(high - 0.004, near(high)), at(low, near(low)), at(low, near(low) - 0.003)], 1)
            S.add(band[:, band_rows], HARDHAT["band"], c)
        return S
    size = (192, 192)
    # (1,440 triangles near, 360 in the middle distance, 100 far off)
    made = build(w, name, fig, parts.HEAD, size, [level(40, 9, [0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4]), level(20, 4, [0, 2, 3, 5], [0, 1, 3]), level(10, 3, [0, 2, 5], None)], ao=(0.6, 0.4))
    u, v = np.meshgrid((np.arange(size[0]) + 0.5) / size[0], (np.arange(size[1]) + 0.5) / size[1])
    lin = bake.linear(made.colour[..., 0])
    dark = v > 0.73
    # (the underside of the brim is the shell's own plastic, in its shade)
    c_ = np.where(dark, bake.linear(np.array(DARK)) * np.clip(lin / bake.NEUTRAL, 0.3, 1.2), lin * np.where((v > 0.645) & (v < 0.73), 0.62, 1.0))
    made.colour = bake.srgb(np.clip(c_, 0, 1))[..., None] * np.ones(3)
    return made


# ------------------------------------------------------------------------------------------- the cap

CAP = dict(crown=(0.0, 0.0, 1.0, 0.60), band=(0.0, 0.61, 1.0, 0.67), peak=(0.0, 0.69, 0.9, 1.0))


def cap(w, name="cap_m", sex="m"):
    """A baseball cap of six panels: close on the head, worn two fingers over the brows (lower, its peak hides the eyes of whoever's met face to face) and the tops of the ears,
    its two front panels stiffened, a curved peak, a button on top and an eyelet in each panel."""
    fig = w.figs[sex]
    L = faces.landmarks(fig)
    c = middle(fig)
    tree = parts.tree(*w.surface("body_" + sex))
    front, back = L["eye"] + 0.055, L["eye"] + 0.006

    def level(cols, rows, band, peak_rows):
        """the cap at one distance: rings round and up; whether its sweatband is made; the peak's rows out"""
        a = np.linspace(-np.pi, np.pi, cols + 1)
        rim = back + (front - back) * (0.5 + 0.5 * np.cos(a)) ** 0.8
        h = np.linspace(0, 1, rows + 1)
        G = np.zeros((cols + 1, rows + 1, 3))
        for i in range(cols + 1):
            o = np.array([0, rim[i], c[2]])
            stiff = step(np.radians(110), np.radians(5), abs(a[i]))
            for j in range(rows + 1):
                el = h[j] ** 0.9 * np.pi / 2
                d = np.array([np.sin(a[i]) * np.cos(el), np.sin(el), np.cos(a[i]) * np.cos(el)])
                far = skin_at(tree, o, d) or 0.085
                # (the front panels stand up off the forehead, and run into the rest with no step: that looked like a second crown; and all of it is highest at the button)
                G[i, j] = o + d * (far + 0.0055 + 0.007 * stiff * np.sin(np.pi * min(1.0, h[j] / 0.85) ** 0.7) ** 1.3 + 0.013 * step(0.0, 0.95, h[j]))
        # (ears and all evened out, round and up)
        R = G - np.stack([0 * rim, rim, 0 * rim + c[2]], 1)[:, None]
        far = np.linalg.norm(R, axis=-1)
        R /= far[..., None]
        far[:-1] = np.maximum(far[:-1], ndimage.gaussian_filter(far[:-1], (1.6 * cols / 48, 1.0 * rows / 12), mode=("wrap", "nearest")))
        far[-1] = far[0]
        G = np.stack([0 * rim, rim, 0 * rim + c[2]], 1)[:, None] + R * far[..., None]
        S = Sheets()
        S.add(G, CAP["crown"], c)
        r0, up = G[:, 0], (G[:, 1] - G[:, 0]) * rows / 12
        out = (r0 - [0, 0, c[2]]) * [1, 0, 1]
        out /= np.linalg.norm(out, axis=1, keepdims=True)
        if band:
            # the sweatband: the edge turned in
            S.add(np.stack([r0, r0 - out * 0.0035 - [0, 0.0015, 0], r0 - out * 0.0045 + up * 0.8], 1)[:, ::-1], CAP["band"], c + [0, 0.4, 0])
        # the peak: sewn on round the front, reaching forward, curved down to either side
        on = np.abs(a) < np.radians(63)
        base = r0[on] + [0, 0.0015, 0]
        way = np.stack([0.30 * np.sin(a[on]), -0.10 + 0 * a[on], np.cos(a[on])], 1)
        way /= np.linalg.norm(way, axis=1, keepdims=True)
        long = 0.074 * np.cos(a[on] / np.radians(63) * np.pi / 2) ** 0.5
        S.add(peak(base, way, long, lambda x, far: 0.015 * (x / 0.08) ** 2 * (far / 0.074) + 0.004 * (far / 0.074) ** 2, rows=peak_rows), CAP["peak"], c + [0, 0.05, 0.1])
        return S
    size = (224, 224)
    # (1,246 triangles near, 260 in the middle distance, 72 far off)
    made = build(w, name, fig, parts.HEAD, size, [level(40, 10, True, 5), level(20, 5, False, 2), level(10, 3, False, 1)], ao=(0.5, 0.5),
                 # (where the peak is sewn on, the crown's few points stand in its corner: their shade spread up the
                 # front as two dark blocks)
                 least=lambda uv: np.where(uv[:, 1] < CAP["band"][3] + 0.01, 0.84, 0.0))
    u, v = np.meshgrid((np.arange(size[0]) + 0.5) / size[0], (np.arange(size[1]) + 0.5) / size[1])
    line = lambda x, at, wide: np.exp(-(((x - at) / wide) ** 2))
    ht, dark = np.zeros(u.shape), np.zeros(u.shape)
    on = v < CAP["crown"][3]
    up_ = v / CAP["crown"][3]
    ang = (u - 0.5) * 360
    # six panels: a seam down each join, stitched either side; an eyelet in each; the button they meet under
    for k in range(6):
        d = np.abs((ang - (k * 60 - 150) + 180) % 360 - 180) * np.clip(1 - up_ ** 1.4, 0.03, 1)
        ht -= 0.0007 * line(d, 0, 1.2) * on
        dark += (0.15 * line(d, 0, 0.9) + 0.09 * line(d, 3.0, 0.7)) * on
        e = np.hypot((np.abs((ang - (k * 60 - 180) + 180) % 360 - 180)) * 0.45, (up_ - 0.62) * 60)
        dark += (0.5 * step(1.5, 1.0, e) + 0.25 * line(e, 2.2, 0.5)) * on
        ht -= 0.0008 * step(1.5, 1.0, e) * on
    ht += 0.0022 * step(0.972, 0.99, up_) * on
    dark += 0.22 * line(up_, 0.965, 0.006) * on
    dark += 0.18 * line(up_, 0.075, 0.010) * on
    # the peak: rows of stitching round it, top and underside (the underside in shade)
    pk = v > CAP["peak"][1]
    t = (v - CAP["peak"][1]) / (CAP["peak"][3] - CAP["peak"][1])
    out_ = 1 - np.abs(t - 0.5) * 2  # 0 where it's sewn on, 1 at its edge
    for k in (0.42, 0.58, 0.74, 0.90):
        dark += 0.16 * line(out_, k, 0.022) * pk
        ht -= 0.0004 * line(out_, k, 0.022) * pk
    lin = bake.linear(made.colour[..., 0]) * (1 - np.clip(dark, 0, 0.6)) * np.where(pk & (t > 0.52), 0.7, 1.0) * np.where((v > CAP["band"][1] - 0.005) & (v < CAP["band"][3] + 0.005), 0.5, 1.0)
    made.colour = bake.srgb(np.clip(lin, 0, 1))[..., None] * np.ones(3)
    made.normal = bake.encode_normal(np.clip(bake.slope(ndimage.gaussian_filter(ht, 0.6), 0.62, size), -0.7, 0.7))
    return made

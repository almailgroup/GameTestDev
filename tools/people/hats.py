"""Hats made here, each sitting where such a thing sits: a rider's open helmet down over the ears with its strap
under the chin, a site worker's hard hat level on its headband a finger above the brows, a cloth cap pulled down to
the top of the ears. Each is rings of points round the head, laid in strips of its own picture (PARTS), so what is
shell, lining, peak and strap can be painted apart."""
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

    def add(self, grid, box, inside, ring=False):
        """box: (u0, v0, u1, v1), u along the grid's first way; inside: a point it faces away from;
        ring: its last row is its first again (it goes all the way round)"""
        n, m = grid.shape[:2]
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

    def made(self, w, name, fig, slot, size, lods, **k):
        V = np.concatenate(self.V)
        # (a ring's two ends are one row of points: joined, or light would break along the back)
        key = {}
        ids = np.array([key.setdefault(tuple(np.round(p / 1e-5).astype(np.int64)), i) for i, p in enumerate(V)])
        F = [[int(ids[i]) for i in q] for q in self.F]
        return w.shaped(name, fig.sex, V, F, self.U, head_only(fig, len(V)), slot, size, lods, **k)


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
    cols, rows = 56, 12
    G, a = crown(c, radii, rim, cols, rows)
    S = Sheets()
    S.add(G, HELMET["shell"], c)
    S.add(lined(tree, c, G, 0.034)[:, ::-1], HELMET["lining"], c + [0, 0.5, 0])
    # the peak, on the shell just over the opening
    on = np.abs(a) < np.radians(50)
    base = egg(c, radii, a[on], np.arcsin((brow + 0.012 - c[1]) / radii[1]))
    way = np.stack([0.45 * np.sin(a[on]), -0.20 + 0 * a[on], np.cos(a[on])], 1)
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    long = 0.046 * np.cos(a[on] / np.radians(50) * np.pi / 2) ** 0.55
    S.add(peak(base, way, long, lambda x, far: 0.004 * (far / 0.046) ** 2), HELMET["peak"], c + [0, 0.02, 0.1])
    # the strap: from inside the shell under each ear, under the chin
    o = np.array([0, L["eye"] - 0.035, c[2] + 0.025])
    side = lambda s: [[s * 0.09, L["eye"] - 0.040, c[2] + 0.012], [s * 0.08, L["chin"] + 0.030, L["front"] - 0.085], [s * 0.05, L["chin"] - 0.005, L["front"] - 0.060]]
    S.add(strap(tree, o, side(1) + [[0, L["chin"] - 0.03, L["front"] - 0.045]] + side(-1)[::-1]), HELMET["strap"], c)
    size = (256, 256)
    made = S.made(w, name, fig, parts.HEAD, size, (1900, 800, 210), ao=(0.55, 0.45))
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
    cols, rows = 48, 11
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
    S.add(brim[:, ::-1], HARDHAT["brim"], c - [0, 0.3, 0])
    # the headband: close round the head, and the dark under the shell from it out to the rim
    d = out
    low, high = r0[:, 1] - 0.012, r0[:, 1] + 0.016
    near = lambda y: ndimage.gaussian_filter1d(np.array([skin_at(tree, [0, y_, c[2]], k) or 0.07 for y_, k in zip(y, d)]), 1.2, mode="wrap") + 0.0035
    at = lambda y, r: np.stack([d[:, 0] * r, y, c[2] + d[:, 2] * r], 1)
    band = np.stack([r0 - out * 0.004 - [0, 0.004, 0], at(high, near(high) + 0.004), at(high - 0.004, near(high)), at(low, near(low)), at(low, near(low) - 0.003)], 1)
    S.add(band, HARDHAT["band"], c)
    size = (192, 192)
    made = S.made(w, name, fig, parts.HEAD, size, (1500, 600, 170), ao=(0.6, 0.4))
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
    cols, rows = 48, 12
    a = np.linspace(-np.pi, np.pi, cols + 1)
    rim = back + (front - back) * (0.5 + 0.5 * np.cos(a)) ** 0.8
    h = np.linspace(0, 1, rows + 1)
    G = np.zeros((cols + 1, rows + 1, 3))
    for i in range(cols + 1):
        o = np.array([0, rim[i], c[2]])
        stiff = step(np.radians(62), np.radians(30), abs(a[i]))
        for j in range(rows + 1):
            el = h[j] ** 0.9 * np.pi / 2
            d = np.array([np.sin(a[i]) * np.cos(el), np.sin(el), np.cos(a[i]) * np.cos(el)])
            far = skin_at(tree, o, d) or 0.085
            # (the front panels stand up off the forehead; the rest lies on the hair)
            G[i, j] = o + d * (far + 0.0055 + 0.013 * stiff * np.sin(np.pi * min(1.0, h[j] * 1.25)) ** 0.8 + 0.004 * np.sin(np.pi * h[j]))
    # (ears and all evened out, round and up)
    R = G - np.stack([0 * rim, rim, 0 * rim + c[2]], 1)[:, None]
    far = np.linalg.norm(R, axis=-1)
    R /= far[..., None]
    far[:-1] = np.maximum(far[:-1], ndimage.gaussian_filter(far[:-1], (1.6, 1.0), mode=("wrap", "nearest")))
    far[-1] = far[0]
    G = np.stack([0 * rim, rim, 0 * rim + c[2]], 1)[:, None] + R * far[..., None]
    S = Sheets()
    S.add(G, CAP["crown"], c)
    # the sweatband: the edge turned in
    r0, up = G[:, 0], G[:, 1] - G[:, 0]
    out = (r0 - [0, 0, c[2]]) * [1, 0, 1]
    out /= np.linalg.norm(out, axis=1, keepdims=True)
    S.add(np.stack([r0, r0 - out * 0.0035 - [0, 0.0015, 0], r0 - out * 0.0045 + up * 0.8], 1)[:, ::-1], CAP["band"], c + [0, 0.4, 0])
    # the peak: sewn on round the front, reaching forward, curved down to either side
    on = np.abs(a) < np.radians(63)
    base = r0[on] + [0, 0.0015, 0]
    way = np.stack([0.30 * np.sin(a[on]), -0.10 + 0 * a[on], np.cos(a[on])], 1)
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    long = 0.074 * np.cos(a[on] / np.radians(63) * np.pi / 2) ** 0.5
    S.add(peak(base, way, long, lambda x, far: 0.015 * (x / 0.08) ** 2 * (far / 0.074) + 0.004 * (far / 0.074) ** 2, rows=5), CAP["peak"], c + [0, 0.05, 0.1])
    size = (224, 224)
    made = S.made(w, name, fig, parts.HEAD, size, (1500, 560, 170), ao=(0.5, 0.5))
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

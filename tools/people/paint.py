"""The painted look, a test on three people (material.ts, `painted`): the same meshes with pictures that carry the weight,
as games had them when a character was one hand-painted picture. Folds, creases, seams, stitches, wear and the soft shade
under a collar are in the cloth's picture; a face has the mottling, pores, lines and shade a photograph has.

    python tools/people/paint.py --kit public/assets/characters/people --photos DIR --out DIR

  --kit     the finished kit (pack.py's files): the pieces, and the pictures this paints over
  --photos  Fabric001_1K-JPG_Color.jpg (ambientCG, CC0), denim_fabric_diff.jpg (Poly Haven, CC0)
Writes colour, normal, mask, skin, skin-normal and robe .webp, and painted.json (where the pieces are in them).

Folds are made in the space of the resting body (arms straight out), so they run on over a seam from one piece of a
pattern to the next. Nothing is traced from anywhere: what isn't one of the photographs is worked out here.
"""
import argparse
import json
import os
import sys
import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bake  # noqa: E402
import kitfile  # noqa: E402

WIDE = 2048
# whose clothes these are: each piece, and how much finer its picture is than in the kit (its texels: 1.5 to 2.1 mm)
PIECES = {
    "shirt_m_tucked": 2.8, "jeans_m_loose": 2.6, "belt_m": 2.0, "sandals_m": 1.4,
    "dress_f_shirt": 2.8, "hijab_b": 1.25, "sneakers_f": 1.2, "ghutra": 1.15, "agal": 1.0, "watch_m": 1.0,
}


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


bump = lambda x, at, wide: np.exp(-(((x - at) / wide) ** 2))
blur = ndimage.gaussian_filter


class Noise:
    """soft noise in space, about -1 … 1, the same for the same place"""

    def __init__(self, seed, n=24):
        g = np.random.default_rng(seed).standard_normal((n, n, n))
        self.g = ndimage.spline_filter(g, mode="grid-wrap")

    def __call__(self, *at):
        q = np.broadcast_arrays(*at)
        return ndimage.map_coordinates(self.g, [a.ravel() for a in q], order=3, mode="grid-wrap", prefilter=False).reshape(q[0].shape) * 0.9


def billow(n, sharp=0.22):
    """round folds with narrow valleys between them (0 in a valley … about 1)"""
    return np.sqrt(n * n + sharp * sharp) - sharp


class Sheet:
    """a garment's picture: for each texel where on the body it is, which way it faces, and how its two directions run"""

    def __init__(self, piece, box, size):
        x0, y0, x1, y1 = box
        self.size, (w, h) = size, size
        uv = (piece["uv"] - [x0, y0]) / [x1 - x0, y1 - y0]
        t = piece["tris"]
        T, B = bake.tangents(piece["pos"], uv, t)
        k = len(t)
        flat = np.arange(3 * k).reshape(-1, 3)
        P, N, Tu, Tv, sh, on = bake.raster(uv[t].reshape(-1, 2), flat, size, piece["pos"][t].reshape(-1, 3), piece["nrm"][t].reshape(-1, 3), np.repeat(T, 3, 0), np.repeat(B, 3, 0), piece["shade"][t].reshape(-1, 4))
        self.on = on
        fill = lambda a: bake.fill(a, on)
        self.mu, self.mv = (np.clip(np.linalg.norm(fill(a), axis=-1), 1e-3, 20) / n for a, n in ((Tu, w), (Tv, h)))
        self.P, self.N, self.Tu, self.Tv, self.sky = fill(P), bake.unit(fill(N)), bake.unit(fill(Tu)), bake.unit(fill(Tv)), fill(sh)
        self.mm = float(np.median(np.sqrt(self.mu * self.mv)[on])) * 1000
        self.edges(piece, uv)

    def edges(self, piece, uv):
        """how far each texel is from an edge of its piece of the pattern (m), how far along it, and whether that edge is sewn to another or hangs open"""
        t, w, h = piece["tris"], *self.size
        # (points of one place in the picture and on the body are one point)
        key = np.round(np.concatenate([uv * 8192, piece["pos"] * 5000], 1)).astype(int)
        _, one = np.unique(key, axis=0, return_inverse=True)
        one = one.ravel()
        many = {}
        for a, b, c in one[t]:
            for e in ((a, b), (b, c), (c, a)):
                k = (min(e), max(e))
                many[k] = many.get(k, 0) + 1
        rep = np.zeros(one.max() + 1, int)
        rep[one] = np.arange(len(one))
        out = np.array([k for k, n in many.items() if n == 1 and k[0] != k[1]])
        # chained end to end, for how far along
        nxt = {}
        for a, b in out:
            nxt.setdefault(a, []).append(b)
            nxt.setdefault(b, []).append(a)
        left, runs = {tuple(e) for e in out.tolist()}, []
        while left:
            a, b = next(iter(left))
            left.discard((a, b))
            run = [a, b]
            while True:
                go = [n for n in nxt[run[-1]] if (min(run[-1], n), max(run[-1], n)) in left]
                if not go:
                    break
                left.discard((min(run[-1], go[0]), max(run[-1], go[0])))
                run.append(go[0])
            runs.append(run)
        at, body, s, who = [], [], [], []
        for r, run in enumerate(runs):
            q, p = uv[rep[run]] * [w, h], piece["pos"][rep[run]]
            far = 0.0
            for i in range(len(run) - 1):
                n = max(1, int(np.ceil(np.linalg.norm(q[i + 1] - q[i]) * 1.5)))
                f = np.arange(n)[:, None] / n
                long = np.linalg.norm(p[i + 1] - p[i])
                at.append(q[i] + (q[i + 1] - q[i]) * f)
                body.append(p[i] + (p[i + 1] - p[i]) * f)
                s.append(far + long * f[:, 0])
                who.append(np.full(n, r))
                far += long
        at, body, s, who = np.concatenate(at), np.concatenate(body), np.concatenate(s), np.concatenate(who)
        # sewn: another edge, or another stretch of this one, lies along it on the body
        d, j = cKDTree(body).query(body, k=24, distance_upper_bound=0.004)
        j = np.minimum(j, len(body) - 1)
        apart = np.linalg.norm(at[j] - at[:, None], axis=-1) > 6
        sewn = ((d < 0.004) & apart).any(1)
        Y, X = np.mgrid[0:h, 0:w] + 0.5
        d, i = cKDTree(at).query(np.stack([X.ravel(), Y.ravel()], 1), workers=2)
        self.edge = d.reshape(h, w) * self.mm / 1000
        self.along = s[i].reshape(h, w)
        self.run = who[i].reshape(h, w)
        self.sewn = blur(sewn[i].reshape(h, w).astype(float), 1.0)

    def slope(self, high):
        """heights (m) as a slope across the picture and down it"""
        return np.stack([-np.gradient(high, axis=1) / self.mu, -np.gradient(high, axis=0) / self.mv], -1)

    def photo(self, pic, wide, turn=False):
        """a photograph of cloth laid on it, `wide` metres across, along the threads"""
        h, w = pic.shape
        # (no finer than the picture it's going into can show)
        pic = blur(pic, 0.45 * self.mm / 1000 / wide * w, mode="wrap")
        y, x = np.mgrid[0:self.size[1], 0:self.size[0]] * (self.mm / 1000 / wide * w)
        if turn:
            x, y = y, x
        return ndimage.map_coordinates(pic, [y, x], order=1, mode="grid-wrap")

    def light(self, slopes, up):
        """how much more (or less) of a light from `up` a sloping bit of cloth takes than the cloth it's on"""
        return slopes[..., 0] * (self.Tu * up).sum(-1) + slopes[..., 1] * (self.Tv * up).sum(-1)


# how the body lies as it rests: where the arms' joints are (m from the middle), the armpits
ARM = dict(m=dict(root=0.184, elbow=0.433, wrist=0.692, y=1.400, z=0.031), f=dict(root=0.169, elbow=0.425, wrist=0.657, y=1.433, z=0.004))


def above(s, sex):
    """the way painted light comes from: over them and a little in front; on an arm, which will hang, from the shoulder and outside"""
    a = ARM[sex]
    out = step(a["root"] - 0.02, a["root"] + 0.05, np.abs(s.P[..., 0])) * (s.P[..., 1] > a["y"] - 0.16)
    body = np.array([0.0, 0.92, 0.38])
    arm = np.stack([-0.72 * np.sign(s.P[..., 0]), np.full(out.shape, 0.55), np.full(out.shape, 0.42)], -1)
    return bake.unit(body * (1 - out[..., None]) + arm * out[..., None]), out


def crumple(s, sex, seed, sleeve=1.0, torso=1.0, waist=None, long_sleeves=True):
    """the folds clothes have from being worn, as heights (m): round the elbow and stacked at the cuff, dragged from the
    armpits, bloused over a belt"""
    a = ARM[sex]
    x, y, z = s.P[..., 0], s.P[..., 1], s.P[..., 2]
    ax, side = np.abs(x), np.sign(x) * 3.7
    n = [Noise(seed + i) for i in range(9)]
    _, arm = above(s, sex)
    out = np.zeros(ax.shape)
    q = lambda k, wl, tall=3.4: n[k]((ax + 0.45 * (y - a["y"]) + 0.010 * n[6](x / 0.06, y / 0.06, z / 0.06)) / wl + side, y / (wl * tall), z / (wl * tall))
    at_elbow, cuff = bump(ax, a["elbow"], 0.080), bump(ax, a["wrist"] - 0.045, 0.045)
    # (folds come here and there, with quiet cloth between them)
    some = step(-0.5, 0.7, n[7](x / 0.10, y / 0.10, z / 0.10 + 2))
    out += arm * sleeve * (0.0120 * billow(q(0, 0.056)) * (0.12 + at_elbow) * (0.45 + 0.55 * some) + 0.0060 * billow(q(1, 0.030)) * (0.6 * at_elbow * some + cuff))
    # (from the armpit, spreading over the chest and the back)
    for k, sg in ((2, 1), (3, -1)):
        dx, dy = (x * sg - a["root"] + 0.03), y - (a["y"] - 0.105)
        r, turn = np.hypot(dx, dy) + 1e-4, np.arctan2(dy, dx)
        out += (1 - 0.7 * arm) * torso * 0.0125 * billow(n[k](np.sin(turn) * 1.9 + sg * 5, np.cos(turn) * 1.9 + r / 0.30, z / 0.15)) * step(0.02, 0.06, r) * step(0.19, 0.06, r)
    # (and the cloth's own large soft unevenness)
    out += (1 - arm) * torso * 0.0060 * billow(n[4](x / 0.13 + y / 0.22, y / 0.19, z / 0.13), 0.35) * some
    if waist:
        up = y - waist
        over = step(0.0, 0.012, up) * step(0.15, 0.02, up)
        out += torso * over * (0.0130 * billow(n[5](x / 0.040, y / 0.22, z / 0.040)) + 0.0045 * billow(n[8](x / 0.09, y / 0.034, z / 0.09)))
    return out


def tailored(s, buttons, low, high, pocket=None, wide=0.0165):
    """(shade, heights) of what's sewn on a front: the band the buttons are on, from `low` to `high`, and a breast pocket (its middle, m)"""
    x, y = s.P[..., 0], s.P[..., 1]
    front = step(0.15, 0.4, s.N[..., 2]) * (np.abs(x) < 0.16)
    soft = max(0.0009, 0.75 * s.mm / 1000)
    shade, lift = np.ones(x.shape), np.zeros(x.shape)
    runs = step(low - 0.004, low, y) * step(high + 0.004, high, y) * front
    # (the upper edge of the band lies over and throws a line of shade; its other edge is only stitched)
    shade *= 1 - 0.50 * bump(x, wide + soft, soft * 1.2) * runs
    shade *= 1 + 0.16 * bump(x, wide - soft, soft) * runs
    for at in (wide - 0.005, -wide + 0.005):
        shade *= 1 - 0.20 * bump(x, at, soft * 0.8) * runs * step(0.1, 0.4, np.abs((y / 0.006) % 1 - 0.5) * 2)
    lift += 0.0008 * step(wide + soft, wide - soft, np.abs(x)) * runs
    for b in np.arange(high - 0.045, low + 0.01, -buttons):
        d = np.hypot(x, y - b)
        shade *= 1 - 0.55 * bump(d, 0.0066, soft) * front
        shade = shade * (1 - step(0.0058, 0.0044, d) * front) + 1.5 * step(0.0058, 0.0044, d) * front * (1 - 0.5 * bump(d, 0.0, 0.0014))
        lift += 0.0010 * step(0.0062, 0.0046, d) * front
        # (it pulls: a small crease to each side)
        shade *= 1 - 0.16 * bump(y - b - 0.12 * np.abs(x), 0, 0.0035) * step(0.055, 0.012, np.abs(x)) * step(0.008, 0.014, np.abs(x)) * front
    if pocket:
        px, py, half, tall = *pocket, 0.052, 0.064
        inside = np.minimum(half - np.abs(x - px), np.minimum(py - y, y - (py - tall * 2 + 0.018 * (1 - np.abs(x - px) / half) * -1)))
        shade *= 1 - 0.46 * bump(inside, -soft * 0.6, soft * 1.1) * front
        shade *= 1 + 0.14 * bump(inside, soft * 1.4, soft) * front
        shade *= 1 - 0.18 * bump(inside, 0.0055, soft * 0.8) * front
        shade *= 1 - 0.24 * bump(y, py - 0.022, soft) * (inside > 0) * front
        lift += 0.0010 * step(-soft, soft, inside) * front
    return shade, lift


def pressed(s, high, by=0.005):
    """how deep in a fold (below 0) or how far out on one a texel is"""
    out = 0
    for wide, k in ((3.0, 0.5), (7.0, 0.7), (16.0, 0.6)):
        out = out + k * (high - blur(high, wide / s.mm * 1.6)) / by
    return out


def seams(s, stitch=0.0, gap=0.006, period=0.0055, hem=0.022, deep=0.5, pucker=1.0):
    """(shade, heights) of the seams between the pieces of the pattern and the hems of those that end"""
    d, t = s.edge, s.along
    n = Noise(77)
    soft = max(0.0011, 0.8 * s.mm / 1000)
    groove = bump(d, 0, soft * 1.3)
    ridge = bump(d, gap * 0.62, max(gap * 0.4, soft))
    fold = bump(d, hem, soft * 1.1) * (1 - s.sewn)
    # (thread draws the cloth up: small gathers all along, dying out in a couple of centimetres)
    draw = n(t / 0.0085, s.run * 3.3, 0.5) * np.exp(-d / 0.012) * (0.45 + 0.55 * (1 - s.sewn))
    shade = (1 - deep * groove * s.sewn) * (1 - 0.25 * groove * (1 - s.sewn)) * (1 + 0.10 * ridge) * (1 - 0.34 * fold) * (1 + 0.16 * pucker * draw)
    if stitch:
        dash = step(0.15, 0.4, np.abs(((t / period) % 1) - 0.5) * 2)
        at = np.where(s.sewn > 0.5, gap, hem - 0.0025)
        line = bump(d, at, soft * 0.9)
        shade = shade * (1 + stitch * line * (dash * 1.5 - 0.65))
    high = 0.0011 * pucker * draw - 0.0009 * groove * s.sewn + 0.0006 * ridge + 0.0007 * step(hem + 0.002, hem - 0.002, d) * (1 - s.sewn)
    return shade, high


def flatten(pic, wide):
    """a photograph's own small light and dark, about 1, without its large"""
    g = bake.linear(pic.astype(float)) @ [0.3, 0.6, 0.1] if pic.ndim == 3 else pic.astype(float)
    return g / blur(g, wide, mode="wrap")


def mirrored(a):
    """a picture that repeats without a seam: itself and its reflection"""
    a = np.concatenate([a, a[:, ::-1]], 1)
    return np.concatenate([a, a[::-1]], 0)


def cloth(s, was, name, photos, sex, seed):
    """(shade, slopes, mask) of a piece of clothing: what the kit's picture had, and what it hadn't"""
    shade, normal, mask = was
    old = bake.linear(shade.astype(float)) / bake.NEUTRAL
    lean = normal * 2 - 1
    y, ax = s.P[..., 1], np.abs(s.P[..., 0])
    up, arm = above(s, sex)
    grain = Noise(seed + 40)
    patch = grain(s.P[..., 0] / 0.11, y / 0.13, s.P[..., 2] / 0.11) * 0.6 + grain(s.P[..., 0] / 0.035 + 7, y / 0.05, s.P[..., 2] / 0.035) * 0.4
    crease = s.photo(photos["cotton"], 0.52)
    k_light, k_deep, by = 0.95, 0.32, 0.0065
    if name.startswith("shirt"):
        high = crumple(s, sex, seed, waist=1.035 if "tucked" in name else None)
        sew, raised = seams(s, stitch=0.30, gap=0.0065, hem=0.024, deep=0.55)
        cut, up_ = tailored(s, 0.088, 1.03, 1.47, (0.088, 1.335))
        sew, raised = sew * cut, raised + up_
        own = 1 + (np.minimum(old, 1) ** 1.3 - 1) * step(1.38, 1.44, y)
        # (a collar is stiff: no folds, and only a faint seam, as its pieces are too small in the picture for more)
        stiff = step(1.425, 1.450, y) * step(0.150, 0.125, np.hypot(s.P[..., 0], s.P[..., 2]))
        high, raised, sew = high * (1 - stiff), raised * (1 - 0.8 * stiff), 1 + (sew - 1) * (1 - 0.75 * stiff)
        crease = 1 + (crease - 1) * (1 - 0.7 * stiff)
        tone = (1 + 0.05 * patch) * crease ** 1.0
        # (worn paler along the shoulders and the elbows, a little grubby at the cuffs, the collar and over the belt)
        tone *= 1 + 0.10 * step(1.40, 1.50, y) * (1 - arm) + 0.12 * bump(ax, ARM[sex]["elbow"], 0.05) * arm * step(0, -0.05, s.P[..., 2] - ARM[sex]["z"])
        tone *= 1 - 0.20 * step(ARM[sex]["wrist"] - 0.055, ARM[sex]["wrist"] - 0.01, ax) * (0.6 + 0.4 * patch) - 0.16 * step(1.07, 1.03, y) * (1 - arm)
        small = 0.0007 * (crease - 1)
    elif name.startswith("jeans"):
        x, z = s.P[..., 0], s.P[..., 2]
        n = [Noise(seed + i) for i in range(4)]
        wob = 0.012 * n[3](x / 0.05, y / 0.05, z / 0.05)
        ankle, knee, hip = step(0.30, 0.14, y), bump(y, 0.52, 0.09), step(0.74, 0.86, y) * step(1.02, 0.94, y)
        lx = ax - 0.089
        high = 0.0140 * ankle * billow(n[0](x / 0.10, (y + 0.35 * lx + wob) / 0.030, z / 0.10))
        high += 0.0130 * knee * billow(n[1](x / 0.11, (y - 0.3 * lx + wob) / 0.036, z / 0.11)) * (0.5 + 0.8 * step(0.02, -0.04, z))
        r, turn = np.hypot(ax - 0.015, y - 0.84) + 1e-4, np.arctan2(y - 0.84, ax - 0.015)
        high += 0.0120 * hip * billow(n[2](np.sin(turn) * 3.0 + np.sign(x) * 4, np.cos(turn) * 3.0 + r / 0.3, z / 0.1)) * step(0.02, 0.06, r) * step(0.22, 0.08, r)
        high += 0.0040 * billow(n[2](x / 0.07, y / 0.16 + 3, z / 0.07))
        sew, raised = seams(s, stitch=0.55, gap=0.0065, period=0.0065, hem=0.017, deep=0.5)
        denim = s.photo(photos["denim"], 0.85)
        own = np.clip(old, 0.2, 2.2) ** 0.72
        tone = 1.18 * denim ** 1.5 * (1 + 0.08 * patch) * (1 + 0.60 * bump(y, 0.545, 0.065) * bump(lx, 0, 0.045) * step(0, 0.04, z) + 0.40 * bump(y, 0.72, 0.10) * bump(lx, 0, 0.05) * step(0.01, 0.05, z))
        tone *= 1 - 0.42 * step(0.20, 0.09, y) * (0.75 + 0.5 * patch) * step(0.0, 1.0, 0.8 + 0.4 * patch)
        small = 0.0012 * (denim - 1)
    elif name.startswith("dress"):
        x, z = s.P[..., 0], s.P[..., 2]
        n = [Noise(seed + i) for i in range(4)]
        high = crumple(s, sex, seed, torso=0.7, waist=1.045)
        down = step(1.02, 0.88, y)
        r = np.hypot(x, z + 0.01) + 0.02
        turn = np.arctan2(x, z + 0.01)
        # (a skirt's folds fall from the waist and open out)
        high += down * (0.0200 * billow(n[0](np.sin(turn) * 2.6, np.cos(turn) * 2.6, y / 1.4)) + 0.0060 * billow(n[1](np.sin(turn) * 6, np.cos(turn) * 6, y / 0.7)) * step(-0.3, 0.6, n[3](x / 0.2, y / 0.3, z / 0.2)))
        high += 0.0040 * step(0.22, 0.06, y) * billow(n[2](x / 0.08, y / 0.03, z / 0.08))
        sew, raised = seams(s, stitch=0.22, gap=0.006, hem=0.030, deep=0.45)
        cut, up_ = tailored(s, 0.095, 1.055, 1.46)
        sew, raised = sew * cut, raised + up_
        own = old ** 1.7
        tone = (1 + 0.07 * patch) * crease ** 1.1 * (1 - 0.30 * step(0.30, 0.07, y) * (0.7 + 0.5 * patch)) * (1 - 0.12 * step(ARM[sex]["wrist"] - 0.06, ARM[sex]["wrist"] - 0.01, ax))
        small = 0.0008 * (crease - 1)
    elif name.startswith(("hijab", "ghutra")):
        white = name.startswith("ghutra")
        high = np.zeros(y.shape)
        if not white:
            n = Noise(seed)
            high = 0.0050 * billow(n(s.P[..., 0] / 0.10, (y + 0.5 * ax) / 0.050, s.P[..., 2] / 0.10))
        sew, raised = seams(s, stitch=0.0, gap=0.004, hem=0.008, deep=0.0, pucker=0.8) if not white else (1.0, 0.0)
        own = 0.90 * old ** 1.5 if white else old ** 1.8
        tone = crease ** (0.35 if white else 0.45) * (1 + (0.01 if white else 0.05) * patch)
        small = (0.0002 if white else 0.0003) * (crease - 1)
        k_light, k_deep = (0.62, 0.16) if white else (0.95, 0.34)
    else:
        # (leather, rubber, a cord, a watch: what's there, stronger, scuffed)
        high, raised, sew = np.zeros(y.shape), np.zeros(y.shape), 1.0
        own = old ** 1.25
        scuff = s.photo(photos["denim"], 0.22) if name.startswith(("sandals", "belt", "flats", "loafers", "sneakers")) else 1.0
        tone = scuff ** 1.4 * (1 + 0.10 * patch)
        small = np.zeros(y.shape)
        k_light = 0.5
    folds = s.slope(high + raised) + s.slope(small)
    steep = np.linalg.norm(folds, axis=-1, keepdims=True)
    folds = folds * np.tanh(steep / 0.75) * 0.75 / np.maximum(steep, 1e-6)
    lit = s.light(folds + lean * 0.8, up)
    deep = pressed(s, high, by)
    pic = own * tone * sew * (1 + k_light * 0.62 * np.tanh(lit * 1.5)) * np.exp(k_deep * np.minimum(np.tanh(deep * 1.1), 0) * 1.5 + 0.10 * np.maximum(np.tanh(deep), 0))
    # (where the body shuts the sky out: under an arm, a collar)
    pic *= 1 - 0.30 * np.clip(s.sky[..., 2], 0, 1) * (0.4 if name.startswith("ghutra") else 1)
    lean = lean + folds * (0.55 if name.startswith("jeans") else 0.7)
    fill = lambda a: bake.fill(a, s.on)
    out = np.clip(pic * bake.NEUTRAL, 0.012, 1)
    return bake.srgb(fill(out)), fill(np.clip(bake.encode_normal(lean / np.sqrt(np.maximum(0.2, 1 - (np.clip(lean, -0.8, 0.8) ** 2).sum(-1, keepdims=True)))), 0, 1)), mask


def main():
    a = argparse.ArgumentParser()
    for n in ("kit", "photos", "out"):
        a.add_argument("--" + n, required=True)
    a.add_argument("--only", default="")
    o = a.parse_args()
    os.makedirs(o.out, exist_ok=True)
    kit = kitfile.Kit(os.path.join(o.kit, "people.bin"))
    pic = lambda n: np.asarray(Image.open(os.path.join(o.kit, n + ".webp")).convert("RGB"), np.float32) / 255
    photos = dict(cotton=flatten(bake.load(os.path.join(o.photos, "Fabric001_1K-JPG_Color.jpg")), 26), denim=mirrored(flatten(bake.load(os.path.join(o.photos, "denim_fabric_diff.jpg"), crop=(0.455, 0, 0.915, 1)), 40)))
    say = lambda *x: print(*x, flush=True)
    want = [x for x in o.only.split(",") if x]
    todo = lambda n: not want or any(n.startswith(x) for x in want)
    if any(todo(n) for n in PIECES):
        colour, normal, mask = pic("colour"), pic("normal"), pic("mask")
        H, W = colour.shape[:2]
        sheets, sizes = {}, {}
        for name, k in PIECES.items():
            p = kit.piece(name)
            x0, y0 = np.floor(p["uv"].min(0) * [W, H]).astype(int) - 2
            x1, y1 = np.ceil(p["uv"].max(0) * [W, H]).astype(int) + 2
            size = tuple(max(8, int(round(v * k / 8)) * 8) for v in (x1 - x0, y1 - y0))
            sheets[name] = (p, (x0, y0, x1, y1), size)
        A = bake.Atlas(WIDE, 8192)
        for name, (p, b, size) in sheets.items():
            sizes[name] = size
        full = A.place(sizes)
        high = int(np.ceil(full / 256)) * 256
        A = bake.Atlas(WIDE, high)
        A.place(sizes)
        moved = {}
        for i, (name, (p, (x0, y0, x1, y1), size)) in enumerate(sheets.items()):
            k = PIECES[name]
            cut = lambda im: np.clip(np.stack([np.asarray(Image.fromarray(im[y0:y1, x0:x1, c]).resize(size, Image.BICUBIC)) for c in range(im.shape[2])], -1), 0, 1)
            was = cut(colour)[..., 0], cut(normal)[..., :2], cut(mask)[..., 0]
            if name == "watch_m":
                # (one dark and one bright line of the picture: as it is)
                A.put(name, np.repeat(was[0][..., None], 3, -1), *was[1:])
            else:
                s = Sheet(p, (x0 / W, y0 / H, x1 / W, y1 / H), size)
                c, n, m = cloth(s, was, name, photos, "f" if "_f" in name or name.startswith("hijab") else "m", 100 + i * 13)
                A.put(name, np.repeat(c[..., None], 3, -1), n, m)
                low, top = (np.percentile(bake.linear(c[s.on]), k) / bake.NEUTRAL for k in (2, 98))
                say(f"  {name}: {size[0]} x {size[1]}, {s.mm:.2f} mm a texel, darkest to lightest {low:.2f} … {top:.2f}")
            rx, ry, rw, rh = A.rect(name)
            ku, kv = rw / ((x1 - x0) / W), rh / ((y1 - y0) / H)
            moved[name] = [round(float(v), 7) for v in (ku, kv, rx - x0 / W * ku, ry - y0 / H * kv, 1 / k)]
        save = lambda n, x, q: Image.fromarray((np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)).convert("RGB").save(os.path.join(o.out, n + ".webp"), quality=q, method=6)
        save("colour", A.colour[..., 0], 90)
        save("normal", np.concatenate([A.normal, np.ones(A.normal.shape[:2] + (1,), np.float32)], -1), 92)
        save("mask", A.mask, 88)
        json.dump(dict(size=[WIDE, high], moved=moved), open(os.path.join(o.out, "painted.json"), "w"))
        say(f"  the clothes' picture: {WIDE} x {high}")
    import paint_skin
    if todo("robe"):
        paint_skin.robe(kit, pic("robe"), photos, o.out, say)
    if todo("skin"):
        paint_skin.skin(kit, Image.open(os.path.join(o.kit, "skin.webp")), pic("skin-normal"), o.out, say)


if __name__ == "__main__":
    main()

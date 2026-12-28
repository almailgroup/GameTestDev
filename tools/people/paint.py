"""The clothes' pictures as they're painted: folds, creases, seams, stitches, wear and soft shade are in the picture itself,
over what the garment was made with (its own shade, bumps, pockets and prints). pack.py has every garment
painted (`one`), and lays what comes back into the pictures the game loads.

Folds are made in the space of the resting body (arms straight out), so they run on over a seam from one piece of a
pattern to the next. How a garment falls goes by what it is (`RULES`): cotton creases, wool hangs, a knit only sags, a cloak
drops in long folds. Nothing is traced from anywhere: what isn't one of the two photographs of cloth (`photos`) is worked
out here.
"""
import hashlib
import os
import zlib
import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree

import bake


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

    def __init__(self, piece, size):
        """`piece`: pos, nrm, uv (shares of its picture), tris"""
        self.size, (w, h) = size, size
        uv = piece["uv"]
        t = piece["tris"]
        T, B = bake.tangents(piece["pos"], uv, t)
        # (light falls on them as they stand, arms down)
        Ts, Bs = bake.tangents(piece["pose"], uv, t)
        k = len(t)
        flat = np.arange(3 * k).reshape(-1, 3)
        slot = piece["slot"][t].reshape(-1, 1).astype(float)
        P, N, Tu, Tv, Su, Sv, sl, on = bake.raster(uv[t].reshape(-1, 2), flat, size, piece["pos"][t].reshape(-1, 3), piece["nrm"][t].reshape(-1, 3), np.repeat(T, 3, 0), np.repeat(B, 3, 0), np.repeat(Ts, 3, 0), np.repeat(Bs, 3, 0), slot)
        self.on = on
        fill = lambda a: bake.fill(a, on)
        self.mu, self.mv = (np.clip(np.linalg.norm(fill(a), axis=-1), 1e-3, 20) / n for a, n in ((Tu, w), (Tv, h)))
        self.P, self.N, self.Tu, self.Tv, self.slot = fill(P), bake.unit(fill(N)), bake.unit(fill(Tu)), bake.unit(fill(Tv)), np.round(fill(sl))[..., 0]
        self.Su, self.Sv = bake.unit(fill(Su)), bake.unit(fill(Sv))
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

    def light(self, slopes, up=np.array([0.0, 0.92, 0.38])):
        """how much more (or less) of a light from over them and a little in front a sloping bit of cloth takes than the cloth it's on"""
        return slopes[..., 0] * (self.Su @ up) + slopes[..., 1] * (self.Sv @ up)


# how the body lies as it rests: where the arms' joints are (m from the middle), the armpits
ARM = dict(m=dict(root=0.184, elbow=0.433, wrist=0.692, y=1.400, z=0.031), f=dict(root=0.169, elbow=0.425, wrist=0.657, y=1.433, z=0.004))


def arms(s, sex):
    """how much each texel is a sleeve's, 0 … 1"""
    a = ARM[sex]
    return step(a["root"] - 0.02, a["root"] + 0.05, np.abs(s.P[..., 0])) * (s.P[..., 1] > a["y"] - 0.16)


def crumple(s, sex, seed, sleeve=1.0, torso=1.0, waist=None, size=1.0):
    """the folds clothes have from being worn, as heights (m): round the elbow and stacked at the cuff, dragged from the
    armpits, bloused over a belt. `size`: a thick cloth's are larger and fewer"""
    a = ARM[sex]
    x, y, z = s.P[..., 0], s.P[..., 1], s.P[..., 2]
    ax, side = np.abs(x), np.sign(x) * 3.7
    n = [Noise(seed + i) for i in range(9)]
    arm = arms(s, sex)
    out = np.zeros(ax.shape)
    q = lambda k, wl, tall=3.4: n[k]((ax + 0.45 * (y - a["y"]) + 0.010 * n[6](x / 0.06, y / 0.06, z / 0.06)) / wl + side, y / (wl * tall), z / (wl * tall))
    at_elbow, cuff = bump(ax, a["elbow"], 0.080), bump(ax, a["wrist"] - 0.045, 0.045)
    # (folds come here and there, with quiet cloth between them)
    some = step(-0.5, 0.7, n[7](x / 0.10, y / 0.10, z / 0.10 + 2))
    out += arm * sleeve * (0.0120 * billow(q(0, 0.056 * size)) * (0.12 + at_elbow) * (0.45 + 0.55 * some) + 0.0060 * billow(q(1, 0.030 * size)) * (0.6 * at_elbow * some + cuff))
    # (from the armpit, spreading over the chest and the back)
    for k, sg in ((2, 1), (3, -1)):
        dx, dy = (x * sg - a["root"] + 0.03), y - (a["y"] - 0.105)
        r, turn = np.hypot(dx, dy) + 1e-4, np.arctan2(dy, dx)
        out += (1 - 0.7 * arm) * torso * 0.0125 * billow(n[k](np.sin(turn) * 1.9 + sg * 5, np.cos(turn) * 1.9 + r / 0.30, z / 0.15)) * step(0.02, 0.06, r) * step(0.19, 0.06, r)
    # (and the cloth's own large soft unevenness)
    out += (1 - arm) * torso * 0.0060 * billow(n[4]((x / 0.13 + y / 0.22) / size, y / 0.19 / size, z / 0.13 / size), 0.35) * some
    if waist:
        up = y - waist
        over = step(0.0, 0.012, up) * step(0.15, 0.02, up)
        out += torso * over * (0.0130 * billow(n[5](x / 0.040 / size, y / 0.22, z / 0.040 / size)) + 0.0045 * billow(n[8](x / 0.09, y / 0.034, z / 0.09)))
    return out


def tailored(s, buttons, low, high, pocket=None, wide=0.0165, band=True):
    """(shade, heights) of what's sewn on a front: the band the buttons are on, from `low` to `high`, and a breast pocket (its middle, m)"""
    x, y = s.P[..., 0], s.P[..., 1]
    front = step(0.15, 0.4, s.N[..., 2]) * (np.abs(x) < 0.16)
    soft = max(0.0009, 0.75 * s.mm / 1000)
    shade, lift = np.ones(x.shape), np.zeros(x.shape)
    runs = step(low - 0.004, low, y) * step(high + 0.004, high, y) * front * band
    # (the upper edge of the band lies over and throws a line of shade; its other edge is only stitched)
    shade *= 1 - 0.50 * bump(x, wide + soft, soft * 1.2) * runs
    shade *= 1 + 0.16 * bump(x, wide - soft, soft) * runs
    for at in (wide - 0.005, -wide + 0.005):
        shade *= 1 - 0.20 * bump(x, at, soft * 0.8) * runs * step(0.1, 0.4, np.abs((y / 0.006) % 1 - 0.5) * 2)
    lift += 0.0008 * step(wide + soft, wide - soft, np.abs(x)) * runs
    for b in np.arange(high - 0.045, low + 0.01, -buttons) if buttons else ():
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


def legs(s, seed, ankle=1.0, knee=1.0, hip=1.0, line=0.0, size=1.0, loose=0.0):
    """trousers' folds, as heights (m): stacked on the shoe, behind and over the knee, from the crotch; `line`: a crease
    pressed down the front and the back; `loose`: wide cloth that hangs in folds of its own"""
    x, y, z = s.P[..., 0], s.P[..., 1], s.P[..., 2]
    ax, low = np.abs(x), float(y[s.on].min())
    n = [Noise(seed + i) for i in range(5)]
    wob = 0.012 * n[3](x / 0.05, y / 0.05, z / 0.05)
    leg = step(0.88, 0.70, y)
    # (the middle of a leg, where there is one)
    shin = s.on & (y < 0.75)
    mid = float(np.median(ax[shin])) if shin.any() else 0.089
    lx, zc = ax - mid, float(np.median(z[shin])) if shin.any() else 0.0
    at_ankle, at_knee, at_hip = step(low + 0.27, low + 0.10, y) * leg, bump(y, 0.52, 0.09), step(0.74, 0.86, y) * step(1.02, 0.94, y)
    out = 0.0140 * ankle * at_ankle * billow(n[0](x / 0.10 / size, (y + 0.35 * lx + wob) / 0.030 / size, z / 0.10 / size))
    out += 0.0130 * knee * at_knee * billow(n[1](x / 0.11 / size, (y - 0.3 * lx + wob) / 0.036 / size, z / 0.11 / size)) * (0.5 + 0.8 * step(0.02, -0.04, z - zc))
    r, turn = np.hypot(ax - 0.015, y - 0.84) + 1e-4, np.arctan2(y - 0.84, ax - 0.015)
    out += 0.0120 * hip * at_hip * billow(n[2](np.sin(turn) * 3.0 + np.sign(x) * 4, np.cos(turn) * 3.0 + r / 0.3, z / 0.1)) * step(0.02, 0.06, r) * step(0.22, 0.08, r)
    out += 0.0040 * billow(n[2](x / 0.07, y / 0.16 + 3, z / 0.07))
    if loose:
        way = np.arctan2(lx, z - zc)
        out += 0.0170 * loose * step(1.0, 0.8, y) * billow(n[4](np.sin(way) * 1.7 + np.sign(x) * 5, np.cos(way) * 1.7, y / 0.7), 0.3)
    if line:
        front = bump(lx, 0, 0.010) * step(0.02, 0.05, np.abs(z - zc)) * step(0.97, 0.88, y)
        out = out * (1 - 0.35 * line) + 0.0042 * line * front
    return out


def skirt(s, seed, top, deep=1.0, many=2.6, hem=1.0, tall=1.4):
    """a skirt's folds, as heights (m): they fall from `top` and open out"""
    x, y, z = s.P[..., 0], s.P[..., 1], s.P[..., 2]
    n = [Noise(seed + 20 + i) for i in range(4)]
    turn = np.arctan2(x, z + 0.01)
    low = float(y[s.on].min())
    down = step(top, top - 0.16, y)
    out = down * deep * (0.0220 * billow(n[0](np.sin(turn) * many, np.cos(turn) * many, y / tall), 0.26) + 0.0065 * billow(n[1](np.sin(turn) * many * 2.3, np.cos(turn) * many * 2.3, y / 0.7)) * step(-0.3, 0.6, n[3](x / 0.2, y / 0.3, z / 0.2)))
    return out + 0.0040 * hem * step(low + 0.20, low + 0.04, y) * billow(n[2](x / 0.08, y / 0.03, z / 0.08))


def falls(s, sex, seed, deep=1.0, many=2.4, top=1.38):
    """a cloak's long soft folds, as heights (m): from the shoulders to the hem, and along its sleeves"""
    a, (x, y, z) = ARM[sex], (s.P[..., 0], s.P[..., 1], s.P[..., 2])
    n = [Noise(seed + 30 + i) for i in range(4)]
    arm, turn = arms(s, sex), np.arctan2(x, z + 0.01)
    out = (1 - arm) * step(top, top - 0.5, y) * 0.0300 * deep * billow(n[0](np.sin(turn) * many, np.cos(turn) * many, y / 2.0), 0.28)
    out += (1 - arm) * step(top + 0.1, top - 0.25, y) * 0.0090 * deep * billow(n[1](np.sin(turn) * many * 2.2, np.cos(turn) * many * 2.2, y / 1.1), 0.3)
    # (a sleeve this wide hangs in folds from the arm down, not round it)
    ax = np.abs(x)
    out += arm * 0.0130 * deep * billow(n[2]((ax + 0.5 * (y - a["y"])) / 0.085 + np.sign(x) * 3, y / 0.22, z / 0.10), 0.3) * step(a["root"], a["root"] + 0.12, ax)
    out += arm * 0.0060 * deep * billow(n[3]((ax - 0.4 * (y - a["y"])) / 0.045 + np.sign(x) * 3, y / 0.14, z / 0.08), 0.3) * bump(ax, a["elbow"], 0.09)
    return out


def lengthways(s, seed, across, deep=1.0, wide=0.05, long_=0.55):
    """a length of cloth's own folds, as heights (m), run along it: `across`: 0 for a picture with its width along u, 1 along v"""
    h, w = s.size[1], s.size[0]
    v, u = np.mgrid[0:h, 0:w]
    m = [u * float(np.median(s.mu[s.on])), v * float(np.median(s.mv[s.on]))]
    c, l = m[across], m[1 - across]
    n = [Noise(seed + 40 + i) for i in range(2)]
    c = c + 0.02 * n[1](c / 0.2, l / 0.3, 0.5)
    return deep * (0.0110 * billow(n[0](c / wide, l / long_, 0.3), 0.26) + 0.0035 * billow(n[1](c / wide * 2.3, l / long_ * 2, 7.3), 0.3))


def ribbed(s, wide, period=0.0085, open_=True):
    """(shade, heights) of knitted ribs round what ends: a cuff, a neck, a waistband"""
    near = step(wide + 0.004, wide - 0.004, s.edge) * ((1 - s.sewn) if open_ else 1)
    wave = np.cos(s.along / max(period, 3.2 * s.mm / 1000) * 2 * np.pi)
    line = bump(s.edge, wide, 0.0022) * ((1 - s.sewn) if open_ else 1)
    return (1 + 0.20 * wave * near) * (1 - 0.35 * line), 0.0007 * wave * near


def scuffs(s, seed, much, long_=0.05):
    """what a hard or a polished thing gets from being used: fine short scratches here and there, about 0 … 1"""
    n = [Noise(seed + 50 + i) for i in range(4)]
    x, y, z = s.P[..., 0], s.P[..., 1], s.P[..., 2]
    out = 0
    for k, (a, b) in enumerate(((1.0, 0.25), (-0.5, 0.9), (0.2, -1.0))):
        c, l = x * a + y * b + z * 0.4, y * a - x * b + z * 0.7
        out = out + step(0.93, 1.0, np.exp(-((n[k](c / 0.010, l / long_, k * 3.1)) / 0.07) ** 2)) * step(0.5, 1.2, n[3](x / 0.05, y / 0.05, z / 0.05 + k * 5))
    return np.clip(out, 0, 1) * much


# ---- what each garment is made like

# the shirts' fronts: (between buttons, from, to: m), and a breast pocket (its top's middle)
FRONTS = {
    "shirt_m_tucked": dict(buttons=0.088, low=1.03, high=1.47, pocket=(0.088, 1.335)),
    "shirt_m": dict(buttons=0.088, low=0.86, high=1.45, pocket=(0.088, 1.335)),
    "dress_f_shirt": dict(buttons=0.095, low=1.055, high=1.46),
}
# what cloth hangs like: (kind, and what that kind may be told)
RULES = {
    # shirts: cotton, worn all day
    "shirt_m_tucked": ("shirt", dict(waist=1.035)), "guard_m": ("shirt", dict(waist=1.035, torso=0.8, stitch=0.36)), "shirt_m": ("shirt", dict()), "shirt_m_open": ("shirt", dict(torso=0.8)),
    "blouse_f": ("shirt", dict(joins=0.25, torso=0.9, crease=0.7, stitch=0.12, grime=0.3)), "blouse_f_long": ("shirt", dict(joins=0.25, torso=0.9, crease=0.6, stitch=0.12, grime=0.3, falls=0.5)), "tunic_f": ("shirt", dict(joins=0.25, crease=0.8, stitch=0.15, skirt=(1.02, 0.7))),
    "chef_m": ("shirt", dict(joins=0.5, sleeve=0.8, torso=0.65, crease=0.8, stitch=0.35, grime=0.4)), "scrubs_m": ("shirt", dict(joins=0.5, crease=1.2, stitch=0.3, grime=0.3)), "scrubs_f": ("shirt", dict(joins=0.35, crease=1.2, stitch=0.3, grime=0.3, skirt=(1.0, 0.5))),
    "collar_m": ("shirt", dict(sleeve=0, torso=0)),
    "kameez_m": ("shirt", dict(joins=0.3, crease=1.2, stitch=0.16, skirt=(1.10, 0.9))), "kurta_m": ("shirt", dict(joins=0.3, crease=1.1, stitch=0.2, skirt=(1.10, 0.9))), "kameez_f": ("shirt", dict(joins=0.3, crease=0.8, stitch=0.14, grime=0.3, skirt=(1.08, 1.0))),
    # knits: they sag, and never crease
    "polo_m": ("knit", dict(rib=0.0)), "station_m": ("knit", dict(waist=1.035)), "tshirt_m": ("knit", dict()), "tshirt_f": ("knit", dict(joins=0.5, torso=0.8)),
    "sweater_m": ("knit", dict(size=1.5, own=1.1, made=0.8, rib=0.0)), "cardigan_f": ("knit", dict(size=1.5, rib=0.030, falls=0.5)), "sweatshirt_m": ("knit", dict(size=1.45, torso=1.35, sleeve=1.1, rib=0.055)), "hood_m": ("knit", dict(size=1.3)),
    # sportswear and jackets: a slippery cloth with a few sharp folds
    "track_m": ("shell", dict(rib=0.045)), "rider_m": ("shell", dict(rib=0.045)), "jacket_m": ("shell", dict(size=1.25, sleeve=1.2, wear=1.0)), "joggers_m": ("trousers", dict(cloth="knit", size=1.35, knee=1.1, ankle=1.1, line=0.0, loose=0.45)),
    "shorts_m": ("trousers", dict(knee=0.4, ankle=0.6, line=0.0, crease=0.9, loose=0.4)),
    # work clothes
    "coverall_m": ("shirt", dict(waist=1.03, sleeve=1.1, legs=1.0, crease=1.2, stitch=0.45, grime=1.6, own=1.2)), "coverall_m_tape": ("shirt", dict(waist=1.03, sleeve=1.1, legs=1.0, crease=1.2, stitch=0.45, grime=1.6, own=1.2)),
    "vest_m": ("shell", dict(torso=0.8, sleeve=0, wear=0.6)),
    # trousers
    "jeans": ("jeans", dict()), "jeans_f": ("jeans", dict(ankle=0.6)), "jeans_m_loose": ("jeans", dict(loose=0.25)),
    "chinos_m": ("trousers", dict(crease=1.0, line=0.25, own=0.35, made=0.55, hip=0.7, knee=0.7, ankle=0.7)), "trousers_m": ("trousers", dict(ankle=0.75, knee=0.7, line=1.0, crease=0.3)), "trousers_f": ("trousers", dict(ankle=0.5, knee=0.5, line=0.7, crease=0.4, loose=0.7)),
    "shalwar_m": ("trousers", dict(ankle=1.0, knee=0.6, line=0.0, crease=1.1, loose=0.95, own=0.9, deep=0.7)), "shalwar_f": ("trousers", dict(ankle=1.0, knee=0.6, line=0.0, crease=0.9, loose=0.95, own=0.9, deep=0.7)),
    # a suit is pressed, and its wool springs back
    "suit_m": ("suit", dict()),
    # dresses and skirts
    "dress_f": ("dress", dict(deep=1.0, joins=0.4)), "dress_f_shirt": ("dress", dict(joins=0.4, deep=0.9, stitch=0.22)), "skirt_f": ("dress", dict(deep=1.0, top=1.02, many=3.0, sleeve=0, torso=0)),
    "sareeSkirt_f": ("dress", dict(deep=0.8, top=1.04, many=4.2, sleeve=0, torso=0, pleats=1.0, crease=0.4)),
    # cloaks
    "abaya": ("cloak", dict(deep=1.0)), "abaya_wide": ("cloak", dict(deep=1.15, many=2.8)), "abaya_open": ("cloak", dict(deep=0.9)), "abaya_ras": ("cloak", dict(deep=0.9, own=2.0, many=3.2, top=1.5)), "bisht": ("cloak", dict(deep=0.85, own=2.0, many=2.7, top=1.45)),
    # scarves
    "hijab_a": ("scarf", dict()), "hijab_b": ("scarf", dict()), "hijab_c": ("scarf", dict()), "shayla": ("scarf", dict(deep=0.9)), "niqab": ("scarf", dict(deep=1.0, hang=1.0)), "underscarf": ("scarf", dict(deep=0.4)),
    "dupatta_f": ("scarf", dict(length=0)), "saree_f": ("scarf", dict(length=0)), "tie_m": ("scarf", dict(length=0, deep=0.35, wide=0.02)),
    "ghutra": ("ghutra", dict()), "ghutra_back": ("ghutra", dict()), "ghutra_over": ("ghutra", dict()), "ghutra_peak": ("ghutra", dict()),
    "ghutra_side": ("ghutra", dict()), "ghutra_up": ("ghutra", dict()), "ghutra_cross": ("ghutra", dict()), "ghutra_wrap": ("ghutra", dict()),
    # (what tells one Gulf country's men from the next: gulfmen.py)
    "gahfiya_turban": ("hat", dict(own=1.0)), "gahfiya_kumma": ("hat", dict(own=1.2)), "agal_tail": ("hat", dict(own=1.0)), "neck_ae": ("hat", dict(own=1.0)), "neck_om": ("hat", dict(own=1.0)), "collar_sa": ("hat", dict(own=1.0)),
    # hats, shoes and the like
    "cap_m": ("hat", dict(faded=0.16)), "gahfiya": ("hat", dict(own=2.2)), "gahfiya_rim": ("hat", dict(own=2.0)), "hardhat_m": ("hard", dict(much=0.35)), "helmet_m": ("hard", dict(much=0.28)), "agal": ("hat", dict(own=1.5)),
    "oxford_m": ("leather", dict()), "loafers_m": ("leather", dict()), "monk_m": ("leather", dict()), "loafers_f": ("leather", dict(worn=0.6)), "flats_f": ("leather", dict(worn=0.6)), "flats_f_strap": ("leather", dict(worn=0.6)), "shoes_m": ("leather", dict(worn=1.3)),
    "sandals_m": ("leather", dict(own=1.25, flex=0, grain=0.6)), "belt_m": ("leather", dict(own=1.25, flex=0, grain=0.6)),
    "sneakers": ("trainers", dict()), "sneakers_m_slip": ("trainers", dict()),
}
# (kept pictures are painted again when this, or a garment's own rule, changes: raise it with every change to how `paint` works)
WAY = 5
# as they are: a few plain tones that what's carried and what's worn on a wrist or a nose are coloured from
PLAIN = ("carry", "specs")
# but these are large enough to have a picture each: name, texels, and how much its corners are rubbed
BAGS = {"crossbag_m": (104, 1.0), "crossbag_f": (104, 0.8), "backpack_m": (128, 0.7), "backpack_f": (128, 0.7), "toolbelt_m": (104, 1.4), "shoulderbag_f": (104, 0.7), "shoulderbag_f2": (104, 0.7)}
# how fine each picture is on a computer, mm a texel (all made coarser by the same share if they don't fit)
FINE = {"shirt": 2.7, "knit": 2.8, "shell": 3.1, "trousers": 2.9, "jeans": 2.3, "suit": 2.7, "dress": 3.1, "cloak": 3.5, "scarf": 2.1, "ghutra": 2.4, "hat": 1.3, "hard": 1.8, "leather": 1.7, "trainers": 1.6}
FINER = {"shirt_m_tucked": 2.2, "shirt_m": 2.4, "jeans_m_loose": 2.2, "trousers_m": 2.4, "abaya": 2.6, "abaya_ras": 5.0, "bisht": 4.2, "abaya_open": 3.6, "hijab_b": 1.45, "ghutra": 1.75, "ghutra_over": 2.1, "collar_m": 1.5, "belt_m": 1.1, "tie_m": 1.3,
         "agal": 1.1, "sandals_m": 1.15, "underscarf": 3.0, "coverall_m": 3.2, "coverall_m_tape": 3.6, "scrubs_m": 3.2, "scrubs_f": 3.6, "chef_m": 3.4, "rider_m": 3.5, "track_m": 3.4, "kurta_m": 3.2, "gahfiya": 1.4, "gahfiya_rim": 1.8,
         "ghutra_side": 3.2, "ghutra_up": 3.2, "ghutra_cross": 3.2, "ghutra_wrap": 3.2, "gahfiya_turban": 1.8, "gahfiya_kumma": 2.2}


def paint(piece, sex, was, name, photos, size):
    """(shade, bumps, mask) of a garment at `size`: what it was made with (`was`, the same three at that size), and what it hadn't"""
    shade, normal, mask = was
    kind, o = RULES[name]
    s, seed = Sheet(piece, size), zlib.crc32(name.encode()) % 9000
    old = bake.linear(shade.astype(float)) / bake.NEUTRAL
    lean = normal * 2 - 1
    x, y, z = s.P[..., 0], s.P[..., 1], s.P[..., 2]
    ax, a, arm = np.abs(x), ARM[sex], arms(s, sex)
    grain = Noise(seed + 40)
    patch = grain(x / 0.11, y / 0.13, z / 0.11) * 0.6 + grain(x / 0.035 + 7, y / 0.05, z / 0.035) * 0.4
    cotton = lambda: s.photo(photos["cotton"], 0.52)
    none = np.zeros(y.shape)
    get = lambda k, d: o.get(k, d)
    k_light, k_deep, by, flat = 0.95, 0.32, 0.0065, 0.7
    own, sew, raised, tone, small = old ** get("own", 1.3), 1.0, none, 1 + 0.05 * patch, none
    cuff = step(a["wrist"] - 0.055, a["wrist"] - 0.01, ax) * arm
    if kind == "shirt":
        crease = cotton()
        high = crumple(s, sex, seed, get("sleeve", 1.0), get("torso", 1.0), get("waist", None))
        if "skirt" in o:
            high = high + skirt(s, seed, o["skirt"][0], o["skirt"][1], 2.4)
        if "falls" in o:
            high = high + skirt(s, seed, 1.12, o["falls"], 2.8, 0.5)
        if "legs" in o:
            high = high * step(0.92, 1.0, y) + legs(s, seed + 9) * o["legs"] * step(1.0, 0.92, y)
        sew, raised = seams(s, stitch=get("stitch", 0.30), gap=0.0065, hem=0.024, deep=0.5)
        if name in FRONTS:
            cut, up = tailored(s, **FRONTS[name])
            sew, raised = sew * cut, raised + up
        # (a collar is stiff: no folds, and only a faint seam, as its pieces are too small in the picture for more)
        stiff = step(1.425, 1.450, y) * step(0.150, 0.125, np.hypot(x, z))
        high, raised, sew = high * (1 - stiff), raised * (1 - 0.8 * stiff), 1 + (sew - 1) * (1 - 0.75 * stiff)
        crease = 1 + (crease - 1) * (1 - 0.7 * stiff) * get("crease", 1.0)
        tone = tone * np.maximum(crease, 0.3)
        # (worn paler along the shoulders and the elbows, a little grubby at the cuffs and over the belt)
        tone *= 1 + 0.10 * step(1.40, 1.50, y) * (1 - arm) + 0.12 * bump(ax, a["elbow"], 0.05) * arm * step(0, -0.05, z - a["z"])
        tone *= 1 - get("grime", 1.0) * (0.17 * cuff * (0.6 + 0.4 * patch))
        if "legs" in o:
            # (knelt in, wiped on)
            tone *= 1 + 0.34 * bump(y, 0.545, 0.07) * step(0, 0.05, z) * (0.7 + 0.5 * patch) - 0.24 * step(0.20, 0.06, y) - 0.16 * step(0.4, 1.2, patch) * step(1.2, 0.8, y)
        small = 0.0007 * (crease - 1)
    elif kind == "knit":
        high = crumple(s, sex, seed, get("sleeve", 0.75), get("torso", 0.95), get("waist", None), get("size", 1.15))
        if "falls" in o:
            high = high + skirt(s, seed, 1.15, o["falls"], 2.0, 0.3)
        high = blur(high, 2.2 / s.mm * 1.5 * get("size", 1.15))
        sew, raised = seams(s, stitch=0.20, gap=0.0055, hem=0.020, deep=0.42)
        if get("rib", 0.0):
            cut, up = ribbed(s, o["rib"])
            high = high * (1 - 0.7 * step(o["rib"], 0, s.edge) * (1 - s.sewn))
            sew, raised = sew * cut, raised + up
        # (a knit bobbles where it rubs)
        fuzz = grain(x / 0.006, y / 0.006, z / 0.006)
        rubbed = step(0.05, 0.25, patch) * 0.5 + bump(ax, a["elbow"], 0.06) * arm + bump(ax, 0.17, 0.05) * (1 - arm) * step(1.35, 1.2, y)
        tone = tone * (1 + 0.035 * fuzz * (0.6 + rubbed)) * (1 + 0.06 * step(1.40, 1.50, y))
        k_deep, k_light = 0.28, 0.85
    elif kind == "shell":
        high = crumple(s, sex, seed, get("sleeve", 1.1), get("torso", 1.0), get("waist", None), get("size", 1.1))
        n = Noise(seed + 60)
        # (and small sharp ones, where it's bent often)
        high = high + 0.0030 * np.abs(n((ax + 0.5 * y) / 0.022, y / 0.05, z / 0.03)) * (bump(ax, a["elbow"], 0.07) * arm + 0.35 * (1 - arm) * step(-0.2, 0.8, patch))
        sew, raised = seams(s, stitch=0.30, gap=0.006, hem=0.020, deep=0.55)
        if get("rib", 0.0):
            cut, up = ribbed(s, o["rib"])
            high = high * (1 - 0.7 * step(o["rib"], 0, s.edge) * (1 - s.sewn))
            sew, raised = sew * cut, raised + up
        w = get("wear", 0.4)
        tone = tone * (1 + 0.10 * w * step(0.1, 0.8, patch)) * (1 + 0.22 * w * bump(s.edge, 0.004, 0.004) * (0.6 + 0.6 * patch))
        k_light = 1.05
    elif kind in ("trousers", "jeans", "suit"):
        lower = step(1.02, 0.94, y) * (1 - arm) if kind == "suit" else 1.0
        given = dict(ankle=0.7, knee=0.6, hip=0.7, line=1.0, size=1.1) if kind == "suit" else {k: o[k] for k in ("ankle", "knee", "hip", "line", "size", "loose") if k in o}
        high = legs(s, seed, **given) * lower
        if kind == "suit":
            high = high + crumple(s, sex, seed + 9, 0.55, 0.45, None, 1.35) * (1 - lower)
        x_leg = ax - (float(np.median(ax[s.on & (y < 0.75)])) if (s.on & (y < 0.75)).any() else 0.089)
        ahead = step(0.0, 0.05, z)
        if kind == "jeans":
            sew, raised = seams(s, stitch=0.55, gap=0.0065, period=0.0065, hem=0.017, deep=0.5)
            denim = s.photo(photos["denim"], 0.85)
            # (the two that are photographs have their own worn places: no more of those, and theirs less white)
            seen = name != "jeans_m_loose"
            own = np.clip(old, 0.2, 2.2) ** (0.34 if seen else 0.62)
            worn = 0.25 if seen else 1.0
            tone = 1.12 * denim ** (0.8 if seen else 1.3) * (1 + 0.08 * patch) * (1 + worn * (0.60 * bump(y, 0.545, 0.065) * bump(x_leg, 0, 0.045) * ahead + 0.40 * bump(y, 0.72, 0.10) * bump(x_leg, 0, 0.05) * ahead))
            tone *= 1 - 0.36 * step(0.20, 0.09, y) * (0.75 + 0.5 * patch) * step(0.0, 1.0, 0.8 + 0.4 * patch)
            small, flat = 0.0012 * (denim - 1), 0.55
        else:
            sew, raised = seams(s, stitch=0.0 if kind == "suit" else 0.16, gap=0.006, hem=0.030, deep=0.42)
            crease = 1 + (cotton() - 1) * get("crease", 0.0 if kind == "suit" else 0.6) * (0.5 if get("cloth", "") == "knit" else 1)
            tone = tone * crease * (1 + 0.10 * bump(y, 0.545, 0.07) * bump(x_leg, 0, 0.05) * ahead) * (1 - 0.16 * step(0.20, 0.08, y) * (kind != "suit"))
            small = 0.0006 * (crease - 1)
            if get("cloth", "") == "knit":
                high = blur(high, 3)
        if kind == "suit":
            k_deep, k_light = 0.24, 0.85
            own = old ** 1.25
    elif kind == "dress":
        crease = 1 + (cotton() - 1) * get("crease", 0.9)
        high = crumple(s, sex, seed, get("sleeve", 1.0), get("torso", 0.7), 1.045 if get("torso", 0.7) else None)
        high = high + skirt(s, seed, get("top", 1.02), get("deep", 1.0), get("many", 2.6))
        if get("pleats", 0):
            # (tucked in flat at the front, one on another: each edge throws a line of shade)
            here = step(0.10, 0.07, np.abs(x - 0.02)) * step(0.0, 0.04, z) * step(1.04, 0.98, y)
            way = ((x - 0.02) * (1 - 0.35 * step(0.9, 0.1, y)) / 0.034) % 1
            # (up slowly, and down over a third of it: a picture this coarse has no room for an edge)
            way = np.minimum(way / 0.68, (1 - way) / 0.32)
            high, tone = high * (1 - 0.6 * here) + 0.0055 * way * here, tone * (1 - 0.20 * here * step(0.5, 0.0, way))
        sew, raised = seams(s, stitch=get("stitch", 0.12), gap=0.006, hem=0.030, deep=0.42)
        if name in FRONTS:
            cut, up = tailored(s, **FRONTS[name])
            sew, raised = sew * cut, raised + up
        own = old ** get("own", 1.6)
        tone = tone * crease * (1 - 0.14 * step(0.26, 0.05, y) * (0.7 + 0.5 * patch))
        small = 0.0008 * (crease - 1)
    elif kind == "cloak":
        high = falls(s, sex, seed, get("deep", 1.0), get("many", 2.4), get("top", 1.38))
        sew, raised = seams(s, stitch=0.0, gap=0.005, hem=0.018, deep=0.35, pucker=0.7)
        own = old ** get("own", 1.35)
        # (black crepe: its folds are seen by what shines along them)
        k_light, k_deep, by, flat = 1.25, 0.42, 0.010, 0.85
    elif kind == "scarf":
        n = Noise(seed)
        if "length" in o:
            high = lengthways(s, seed, o["length"], get("deep", 1.0), get("wide", 0.05))
        elif "hang" in o:
            high = 0.0070 * billow(n(x / 0.035, y / 0.30, z / 0.06), 0.3)
        else:
            high = 0.0060 * get("deep", 1.0) * billow(n(x / 0.10, (y + 0.5 * ax) / 0.050, z / 0.10), 0.26)
        sew, raised = seams(s, stitch=0.0, gap=0.004, hem=0.008, deep=0.0, pucker=0.7)
        crease = 1 + (cotton() - 1) * 0.40
        own, tone = old ** 1.8, tone * crease
        small = 0.0003 * (crease - 1)
        k_deep = 0.34
    elif kind == "ghutra":
        n = [Noise(seed + i) for i in range(3)]
        h, w = s.size[1], s.size[0]
        v, u = np.mgrid[0:h, 0:w]
        mu, mv = float(np.median(s.mu[s.on])), float(np.median(s.mv[s.on]))
        gx, gy = (u - w / 2) * mu, v * mv
        # (soft folds out from the crown, each a little different; and the press's own lines, where it was folded in a drawer)
        r, turn = np.hypot(gx, gy - gy.max() * 0.93) + 0.02, np.arctan2(gx, gy - gy.max() * 0.93)
        high = 0.0085 * billow(n[0](np.sin(turn) * 5.0, np.cos(turn) * 5.0, r / 0.8), 0.28) * step(0.10, 0.26, r)
        high = high + 0.0030 * billow(n[1](np.sin(turn) * 11, np.cos(turn) * 11, r / 0.4), 0.3) * step(0.16, 0.34, r)
        press = 0
        for c, far in ((gx - gy, 0.155), (gx + gy, 0.155)):
            q = np.abs((c / 1.414 / far + 0.5) % 1 - 0.5) * far
            press = press + bump(q, 0, max(0.0022, 1.1 * s.mm / 1000))
        high = high - 0.0010 * press
        # (its hem: plain, a soft line three dots wide a finger's breadth in. What was drawn there finer, on the slant, and
        # puckered, was a row of dashes from 3 m)
        rim = np.maximum(0.0085, 3.2 * s.mm / 1000)
        beside = ndimage.distance_transform_edt(s.edge < 1.9 * rim, return_distances=False, return_indices=True)
        old = np.where(s.edge < 1.9 * rim, blur(old[tuple(beside)], 2), old)
        lean = np.where((s.edge < 1.9 * rim)[..., None], blur(lean[tuple(beside)], (2, 2, 0)), lean)
        sew, raised = 1 - 0.085 * np.exp(-(((s.edge - rim) / (1.3 * s.mm / 1000)) ** 2)) * (1 - s.sewn), 0.0004 * step(rim * 1.3, rim * 0.5, s.edge)
        crease = 1 + (cotton() - 1) * 0.35
        own, tone = 0.93 * old ** 1.5, crease * (1 + 0.012 * patch) * (1 - 0.055 * press)
        small, k_light, k_deep = 0.0002 * (crease - 1), 0.72, 0.20
    elif kind == "hat":
        high = none
        sew, raised = seams(s, stitch=0.0, gap=0.004, hem=0.006, deep=0.2, pucker=0.4)
        own = old ** get("own", 1.5)
        tone = tone * (1 + get("faded", 0.0) * step(0.2, 0.9, s.N[..., 1]) * (0.7 + 0.5 * patch))
        k_light = 0.6
    elif kind == "hard":
        high = none
        mark = scuffs(s, seed, 1.0)
        tone = 1 + 0.03 * patch + get("much", 0.3) * mark * (0.7 + 0.6 * patch) - 0.10 * step(0.2, 1.0, patch) * step(0.4, -0.2, s.N[..., 1])
        k_light = 0.5
    elif kind == "leather":
        w = get("worn", 1.0)
        rough = s.photo(photos["denim"], 0.22) ** get("grain", 0.4)
        high = none
        long_ = float(np.ptp(z[s.on]))
        if get("flex", 1):
            # (it bends where a foot does: a fan of creases over the ball of it, and its toe is where it shines and is knocked)
            ball, toe = float(z[s.on].max()) - 0.30 * long_, step(0.16, 0.05, float(z[s.on].max()) - z)
            n, over = Noise(seed), step(0.15, 0.6, s.N[..., 1])
            bent = bump(z, ball, 0.020) * over
            high = 0.0022 * w * np.abs(n(x / 0.05, y / 0.03, z / 0.0065)) * bent
            tone = tone * (1 + 0.30 * toe * over * (1 - bent)) * (1 - 0.18 * w * step(0.4, 1.1, patch) * toe) * (1 - 0.22 * w * step(0.030, 0.008, y - float(y[s.on].min())))
            by = 0.0014
        own, tone = old ** get("own", 1.35), tone * rough
        k_light = 0.55
    else:
        # trainers: what they have, and the street on them
        dirty = step(0.045, 0.008, y - float(y[s.on].min())) * (0.55 + 0.6 * patch)
        high, own, tone = none, np.clip(old, 0.02, 2.0) ** 1.15, (1 + 0.06 * patch) * (1 - 0.26 * np.clip(dirty, 0, 1))
        k_light = 0.5
    # (the arms' and the shoulders' seams follow the pattern's own edges, which on some are ragged)
    k = get("joins", 1.0)
    if k < 1:
        less = 1 - (1 - k) * s.sewn
        sew, raised = 1 + (sew - 1) * less, raised * less
    # (cloth that has hardly a texel to itself is left plain: what's drawn there comes out as streaks)
    calm = step(4.0, 1.9, blur(np.maximum(s.mu, s.mv), 1.5) * 1000 / s.mm)
    if "made" in o:
        lean = lean * o["made"]
    sew, tone, own = 1 + (sew - 1) * calm, 1 + (tone - 1) * calm, own.mean() + (own - own.mean()) * (0.35 + 0.65 * calm)
    folds = (s.slope(high + raised) + s.slope(small)) * calm[..., None]
    steep = np.linalg.norm(folds, axis=-1, keepdims=True)
    folds = folds * np.tanh(steep / 0.75) * 0.75 / np.maximum(steep, 1e-6)
    lit = s.light(folds + lean * 0.8)
    deep = pressed(s, high, by) * calm * get("deep", 1.0) if kind == "trousers" else pressed(s, high, by) * calm
    pic = own * tone * sew * (1 + k_light * 0.62 * np.tanh(lit * 1.5)) * np.exp(k_deep * np.minimum(np.tanh(deep * 1.1), 0) * 1.5 + 0.10 * np.maximum(np.tanh(deep), 0))
    # (as light on the whole as it was made, so a dye comes out the shade it's named for)
    pic = pic * np.clip(old[s.on].mean() / max(pic[s.on].mean(), 1e-3), 0.8, 1.35)
    lean = lean + folds * flat
    # (what's between the pieces of the pattern goes to one even tone a little way off: it's a third of the picture, and costs nothing so)
    off = step(5, 14, ndimage.distance_transform_edt(~s.on))
    fill = lambda q: (lambda f: f + (q[s.on].mean(0) - f) * (off if q.ndim == 2 else off[..., None]))(bake.fill(q, s.on))
    out = bake.srgb(fill(np.clip(pic * bake.NEUTRAL, 0.012, 1)))
    bumps = fill(np.clip(bake.encode_normal(lean / np.sqrt(np.maximum(0.2, 1 - (np.clip(lean, -0.8, 0.8) ** 2).sum(-1, keepdims=True)))), 0, 1))
    return out.astype(np.float32), bumps.astype(np.float32), mask.astype(np.float32), s


def bags(made, tones):
    """Places in a picture of their own for bags, whose points all lay on one spot a tone (`tones`: the tones, and where).
    Each tone's part is looked at aslant, so that no side of it is seen edge on, and needs no seam: front and back share."""
    for name, (size, _) in BAGS.items():
        if name not in made:
            continue
        m = made[name]
        q, uv = m.part, np.zeros_like(m.part.uv)
        flat = np.c_[q.pose[:, 0] + 0.6 * q.pose[:, 2], -q.pose[:, 1] - 0.4 * q.pose[:, 2]]
        for k, (x, y, w, h) in {"body": (0.02, 0.02, 0.96, 0.74), "dark": (0.02, 0.80, 0.62, 0.18), "metal": (0.70, 0.80, 0.28, 0.18)}.items():
            on = np.abs(q.uv - tones[k][1]).max(1) < 0.01
            if on.any():
                lo, hi = flat[on].min(0), flat[on].max(0)
                uv[on] = (flat[on] - lo) / np.maximum(hi - lo, 1e-6) * [w, h] + [x, y]
        q.uv, m.tile, m.size = uv, name, (size, size)
        c = np.full((size, size), tones["body"][0], float)
        c[int(size * 0.78):] = tones["dark"][0]
        c[int(size * 0.78):, int(size * 0.67):] = tones["metal"][0]
        m.colour = np.repeat(bake.srgb(np.minimum(1, bake.NEUTRAL * c))[..., None], 3, -1).astype(np.float32)


def bag(q, tone, size, photos, rubbed):
    """a bag's picture: leather's (or canvas's) grain, paler where its edges are rubbed, darker where hands and the street are on it"""
    w, h = size
    P, N, on = bake.raster(q.uv, q.tris, size, q.pose, q.n if q.n is not None else q.shade(q.tris))
    P, N = bake.fill(P, on), blur(bake.unit(bake.fill(N, on)), (0.7, 0.7, 0))
    x, y, z = (P[..., k] for k in range(3))
    n = Noise(zlib.crc32(q.name.encode()) % 9000)
    patch = n(x / 0.06, y / 0.05, z / 0.06) * 0.6 + n(x / 0.02 + 5, y / 0.02, z / 0.02) * 0.4
    bent = np.linalg.norm(np.gradient(N, axis=0), axis=-1) + np.linalg.norm(np.gradient(N, axis=1), axis=-1)
    edge = step(0.15, 0.6, bent)
    u, v = np.meshgrid(np.arange(w), np.arange(h))
    grain = ndimage.map_coordinates(photos["denim"], [v * 2.3 % (photos["denim"].shape[0] - 1), u * 2.3 % (photos["denim"].shape[1] - 1)], order=1)
    low = float(y[on].min())
    c = bake.linear(tone.astype(float)) * grain ** 0.35 * (1 + 0.10 * patch) * (1 + 0.30 * rubbed * edge * (0.6 + 0.6 * patch)) * (0.86 + 0.20 * step(-0.5, 0.9, N[..., 1])) * (1 - 0.22 * step(low + 0.10, low, y) * (0.7 + 0.5 * patch))
    lean = np.stack([-np.gradient(grain, axis=1), -np.gradient(grain, axis=0)], -1) * 0.35
    return bake.srgb(np.clip(c, 0.01, 1)).astype(np.float32), np.clip(0.5 + 0.5 * lean, 0, 1).astype(np.float32), np.zeros((h, w), np.float32)


def photographs(folder):
    """the two photographs of cloth, as their own small light and dark (both CC0: ASSETS.md)"""
    return dict(cotton=flatten(bake.load(os.path.join(folder, "Fabric001_1K-JPG_Color.jpg")), 26),
                denim=mirrored(flatten(bake.load(os.path.join(folder, "denim_fabric_diff.jpg"), crop=(0.455, 0, 0.915, 1)), 40)))


# the garments with a strip set in between the legs (fit.py, gusset)
STRIP = ("coverall_m", "coverall_m_tape", "suit_m", "trousers_m", "joggers_m", "chinos_m", "jeans_m", "jeans_m_loose", "jeans_f")


def own_cloth(q):
    """its triangles without those that only borrow a spot of its picture (a strip set in between the legs): the spot was
    painted as a tiny piece of cloth with seams all round, a ring on the thigh"""
    t = np.asarray(q.tris)
    if q.name not in STRIP:
        return t
    area = lambda e: np.linalg.norm(np.cross(e[t[:, 1]] - e[t[:, 0]], e[t[:, 2]] - e[t[:, 0]]), axis=1)
    share = area(np.c_[q.uv, np.zeros(len(q.uv))]) / np.maximum(area(q.p), 1e-9)
    # (only there: a tie's and a pocket's narrow triangles are cloth like any other, and were white specks without)
    mid = q.pose[t].mean(1)
    between = (np.abs(mid[:, 0]) < 0.12) & (mid[:, 1] > 0.5) & (mid[:, 1] < 1.0)
    return t[~between | (share > 0.01 * np.median(share))]


def tiles_of(made, own_picture, on_skin, same):
    """{picture: the piece it's worked out on}: the first that has it, those that aren't cut like another before those that are"""
    out = {}
    for name in sorted(made, key=lambda n: (made[n].tile != n, n)):
        m = made[name]
        if not own_picture(m) and not on_skin(name) and m.tile not in out:
            out[m.tile] = name
    return out


def sizes(made, tiles, same):
    """how big each picture is to be on a computer, texels"""
    out = {}
    for tile, name in tiles.items():
        m = made[name]
        w, h = m.size
        if tile in PLAIN or tile in BAGS:
            out[tile] = (w, h) if tile in PLAIN else (w * 2, h * 2)
            continue
        q = made[same(m) or name].part
        t = q.tris
        area = lambda e: np.linalg.norm(np.cross(e[t[:, 1]] - e[t[:, 0]], e[t[:, 2]] - e[t[:, 0]]), axis=1).sum()
        cloth, texels = area(q.p), area(np.c_[q.uv * [w, h], np.zeros(len(q.uv))])
        k = max(1.0, np.sqrt(cloth / texels) * 1000 / FINER.get(tile, FINE[RULES[tile][0]]))
        out[tile] = tuple(max(8, int(round(v * k / 8)) * 8) for v in (w, h))
    return out


def one(before, mask, q, tile, size, photos, cache):
    """a garment's picture, from the cache if nothing it's made from has changed. `before`: its shade and bumps as it was made, `q`: the piece"""
    sized = lambda c: np.clip(np.stack([np.asarray(Image.fromarray(c[..., k].astype(np.float32)).resize(size, Image.BICUBIC)) for k in range(c.shape[2])], -1), 0, 1)
    flat = np.zeros((size[1], size[0]), np.float32)
    was = [sized(before[0][..., :1])[..., 0], sized(before[1][..., :2]) if before[1] is not None else np.stack([flat + 0.5] * 2, -1), sized(mask[..., None])[..., 0] if mask is not None else flat]
    if tile in PLAIN:
        return was
    if tile in BAGS:
        return bag(q, was[0], size, photos, BAGS[tile][1])
    piece = dict(pos=q.p, pose=q.pose, uv=q.uv, tris=own_cloth(q), slot=q.slot)
    piece["nrm"] = q.shade(q.tris, q.p)
    mark = hashlib.sha1(repr((WAY, RULES[tile], FRONTS.get(tile))).encode())
    for v in (*piece.values(), *was):
        mark.update(np.ascontiguousarray(v).tobytes())
    kept = os.path.join(cache, "painted", f"{tile}.npz")
    if os.path.exists(kept):
        k = np.load(kept)
        if str(k["mark"]) == mark.hexdigest():
            return [k[n].astype(np.float32) / 65535 for n in ("shade", "bumps", "mask")]
    *out, s = paint(piece, q.sex, was, tile, photos, size)
    os.makedirs(os.path.dirname(kept), exist_ok=True)
    # (rounded before it's used as well, so that a kit from the cache is the same to the byte)
    whole = [np.round(v * 65535).astype(np.uint16) for v in out]
    np.savez_compressed(kept, mark=mark.hexdigest(), **dict(zip(("shade", "bumps", "mask"), whole)))
    low, top = (np.percentile(bake.linear(out[0][s.on].astype(float)), k) / bake.NEUTRAL for k in (2, 98))
    print(f"        {tile}: {size[0]} x {size[1]}, {s.mm:.2f} mm a texel, darkest to lightest {low:.2f} … {top:.2f}", flush=True)
    return [v.astype(np.float32) / 65535 for v in whole]

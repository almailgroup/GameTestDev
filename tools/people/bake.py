"""Textures: painting in uv space, normal maps from fine meshes, and MakeHuman's textures made neutral
so the game can dye them. All images here are float arrays, row 0 at the top; uv has v going DOWN
(the game loads textures unflipped), so a texel's uv is ((x + .5) / width, (y + .5) / height)."""
import numpy as np
from PIL import Image
from scipy import ndimage

Image.MAX_IMAGE_PIXELS = None
# dyed cloth, skin and hair are stored as a share of this: what's brighter than usual has room above it
NEUTRAL = 0.55


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-9), 1 / 2.4) - 0.055)


def linear(x):
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)


def load(path, size=None, crop=None, mode="RGB"):
    """an image as 0..1 floats; crop = (x0, y0, x1, y1) as shares of it"""
    im = Image.open(path).convert(mode)
    if crop:
        w, h = im.size
        im = im.crop((round(crop[0] * w), round(crop[1] * h), round(crop[2] * w), round(crop[3] * h)))
    if size:
        im = im.resize(size, Image.LANCZOS)
    return np.asarray(im, np.float32) / 255


def raster(uv, tris, size, *attrs):
    """draw triangles in uv space: for each attribute (n, k), an image of it, and the mask of what's covered"""
    w, h = size
    out = [np.zeros((h, w, a.shape[1]), np.float64) for a in attrs]
    mask = np.zeros((h, w), bool)
    P = uv * [w, h] - 0.5
    T = P[tris]
    lo = np.clip(np.floor(T.min(1) - 0.51).astype(int), 0, [w - 1, h - 1])
    hi = np.clip(np.ceil(T.max(1) + 0.51).astype(int), 0, [w - 1, h - 1])
    for k in range(len(tris)):
        a, b, c = T[k]
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9:
            continue
        x0, y0 = lo[k]
        x1, y1 = hi[k]
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        l1 = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d
        l2 = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d
        l0 = 1 - l1 - l2
        # a little past the edge too, so nothing is missed between neighbours
        e = 0.6 / max(1.0, np.sqrt(abs(d)))
        m = (l0 >= -e) & (l1 >= -e) & (l2 >= -e)
        inner = (l0 >= 0) & (l1 >= 0) & (l2 >= 0)
        sub = mask[y0: y1 + 1, x0: x1 + 1]
        m &= inner | ~sub
        if not m.any():
            continue
        B = np.stack([l0[m], l1[m], l2[m]], 1)
        for o, at in zip(out, attrs):
            o[y0: y1 + 1, x0: x1 + 1][m] = B @ at[tris[k]]
        sub |= m
    return (*out, mask)


def fill(img, mask, reach=None):
    """carry the edge colours out over what isn't covered (so filtering and mipmaps don't bleed)"""
    if mask.all() or not mask.any():
        return img
    i = ndimage.distance_transform_edt(~mask, return_distances=False, return_indices=True)
    return img[tuple(i)]


def unit(x):
    return x / np.maximum(1e-9, np.linalg.norm(x, axis=-1, keepdims=True))


def tangents(p, uv, tris):
    """per triangle: which way u and v run over the surface"""
    a, b, c = (p[tris[:, i]] for i in range(3))
    ua, ub, uc = (uv[tris[:, i]] for i in range(3))
    e1, e2, d1, d2 = b - a, c - a, ub - ua, uc - ua
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    det = np.where(np.abs(det) < 1e-14, 1e-14, det)[:, None]
    return (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / det, (e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / det


def normal_map(size, fine, coarse, strength=1.0):
    """The fine mesh's bumps as seen from the coarse one (both share one uv layout).
    fine, coarse: (points, normals, uv, triangles). Returns x, y of the normal in the coarse surface's
    own frame, and what's covered."""
    fp, fn, fu, ft = fine
    cp, cn, cu, ct = coarse
    nf, m1 = raster(fu, ft, size, fn)
    T, B = tangents(cp, cu, ct)
    # one u, v direction per triangle: spread over the triangles' own three corners
    k = len(ct)
    cn3 = cn[ct].reshape(-1, 3)
    cu3 = cu[ct].reshape(-1, 2)
    t3 = np.repeat(T, 3, 0)
    b3 = np.repeat(B, 3, 0)
    nc, tt, bb, m2 = raster(cu3, np.arange(3 * k).reshape(-1, 3), size, cn3, t3, b3)
    m = m1 & m2
    nc, nf = unit(nc), unit(nf)
    t = unit(tt - nc * (tt * nc).sum(-1, keepdims=True))
    b = unit(bb - nc * (bb * nc).sum(-1, keepdims=True))
    x, y = (nf * t).sum(-1), (nf * b).sum(-1)
    z = np.maximum(0.25, (nf * nc).sum(-1))
    xy = np.stack([x / z, y / z], -1) * strength
    # (a fold thinned away altogether would come back as a black crack: no steeper than about 40 degrees)
    steep = np.linalg.norm(xy, axis=-1, keepdims=True)
    xy = xy * np.tanh(steep / 0.8) * 0.8 / np.maximum(steep, 1e-6)
    xy = fill(np.where(m[..., None], xy, 0), m)
    xy = np.stack([ndimage.gaussian_filter(xy[..., k], 0.7) for k in range(2)], -1)
    return xy, m


def slope(height, metres_per_uv, size):
    """bumps painted as heights (metres) turned into slopes, to add to a normal map"""
    w, h = size
    gx = np.gradient(height, axis=1) * w / metres_per_uv
    gy = np.gradient(height, axis=0) * h / metres_per_uv
    return np.stack([-gx, -gy], -1)


def encode_normal(xy):
    n = np.concatenate([xy, np.ones(xy.shape[:2] + (1,))], -1)
    n = unit(n)
    return n[..., :2] * 0.5 + 0.5


def decode_normal(rgb, strength=1.0, flip=True):
    """an ordinary (OpenGL, v up) normal map as slopes in our frame (v down)"""
    n = rgb * 2 - 1
    z = np.maximum(0.3, n[..., 2:3])
    xy = n[..., :2] / z * strength
    return xy * [1, -1] if flip else xy


def neutral(rgb, mask, by="light", keep=0.0, contrast=1.0, spread=None):
    """a photo of cloth or skin as a dye-able one: its light and shade kept, its colour divided out.
    by 'light': grey; by 'colour': each channel on its own (skin keeps its redder lips and cheeks)"""
    lin = linear(rgb.astype(np.float64))
    if by == "light":
        g = lin @ [0.2126, 0.7152, 0.0722]
        mean = np.median(g[mask]) if mask.any() else 0.5
        out = (g / max(mean, 1e-3))[..., None] ** contrast * np.ones(3)
        if keep:
            out = out * (1 - keep) + lin / lin[mask].mean(0) * keep
    else:
        mean = np.median(lin[mask], 0)
        out = (lin / mean) ** contrast
    return srgb(np.clip(out * NEUTRAL, 0, 1))


ROUND = 8                     # how far each picture's edge goes on round it, texels


class Atlas:
    """tiles packed into one big picture, each as low down as it fits on what is already there"""

    def __init__(self, w, h):
        self.w, self.h = w, h
        self.tiles = {}
        self.colour = np.full((h, w, 3), srgb(np.array(NEUTRAL)), np.float32)
        self.normal = np.full((h, w, 2), 0.5, np.float32)
        self.mask = np.zeros((h, w), np.float32)

    def fit(self, sizes, whole=()):
        """place them all, the cloth's (not `whole`) made as much smaller as it takes; returns how much"""
        k = 1.0
        while True:
            cut = lambda n, v: max(8, int(round(v * k / 8)) * 8) if n not in whole and v > 64 else v
            # (in the first order that finds room for them all: the tallest first, the widest, the largest)
            for order in self.ORDERS:
                try:
                    self.tiles = {}
                    self.place({n: (cut(n, w), cut(n, h)) for n, (w, h) in sizes.items()}, order)
                    return k
                except ValueError as e:
                    full = e
            k *= 0.99
            if k < 0.5:
                raise full

    ORDERS = (lambda n, w, h: (-h, -w, n), lambda n, w, h: (-w * h, -h, n), lambda n, w, h: (-max(w, h), -min(w, h), n), lambda n, w, h: (-w - h, -h, n), lambda n, w, h: (-w, -h, n))

    def place(self, sizes, order=ORDERS[0]):
        """sizes: {name: (w, h)}, in texels, multiples of 8 (so the smaller mipmaps don't mix neighbours), a gap of
        ROUND round each, where its own edge goes on (so that the smallest don't either)"""
        top = np.zeros(self.w // 8, int)  # how high each column is filled, in eighths
        for n, (w, h) in sorted(sizes.items(), key=lambda t: order(t[0], *t[1])):
            assert w % 8 == 0 and h % 8 == 0, (n, w, h)
            c, r = (w + 2 * ROUND) // 8, (h + 2 * ROUND) // 8
            # (as low as it goes, and there where it leaves the least empty under it)
            high = np.lib.stride_tricks.sliding_window_view(top, c)
            best = min(range(len(high)), key=lambda i: (high[i].max(), high[i].max() * c - high[i].sum(), i))
            y = int(top[best: best + c].max())
            if (y + r) * 8 > self.h:
                raise ValueError(f"the atlas is full at {n}: {(y + r) * 8} > {self.h}")
            top[best: best + c] = y + r
            self.tiles[n] = (best * 8 + ROUND, y * 8 + ROUND, w, h)
        return int(top.max()) * 8

    def put(self, name, colour=None, normal=None, mask=None):
        x, y, w, h = self.tiles[name]
        s = np.s_[y - ROUND: y + h + ROUND, x - ROUND: x + w + ROUND]
        round_ = lambda a: np.pad(a, [(ROUND, ROUND)] * 2 + [(0, 0)] * (a.ndim - 2), mode="edge")

        def size(a):
            if a is None or a.shape[:2] == (h, w):
                return a
            a = np.asarray(a, np.float32)
            one = lambda c: np.asarray(Image.fromarray(c, "F").resize((w, h), Image.BOX if c.shape[0] > h * 1.9 else Image.BICUBIC))
            return np.clip(one(a) if a.ndim == 2 else np.stack([one(a[..., k]) for k in range(a.shape[2])], -1), 0, 1)

        colour, normal, mask = size(colour), size(normal), size(mask)
        if colour is not None:
            self.colour[s] = round_(colour)
        if normal is not None:
            self.normal[s] = round_(normal)
        if mask is not None:
            self.mask[s] = round_(mask)

    def rect(self, name):
        x, y, w, h = self.tiles[name]
        return np.array([x / self.w, y / self.h, w / self.w, h / self.h])

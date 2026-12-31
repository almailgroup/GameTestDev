#!/usr/bin/env python3
"""The sand's and the sea's pictures, from public-domain scans and from nothing.

python3 -I tools/textures/make-sand-sea.py <folder of Ground093A's and Ground093C's unzipped 2K-JPG downloads> <public/assets/textures>

Sand: ambientCG's "Ground 093 C" (colour) and "Ground 093 A" (relief), CC0, evened out so that it doesn't show where it
repeats, and set to the tone the desert's shader was made for. Sea: ripples, foam and the net of light, all worked out here."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
read = lambda p: np.asarray(Image.open(p).convert("RGB"), np.float64) / 255
save = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))


def waves(n):
    """how many times over the picture each part of its spectrum goes, across and down"""
    f = np.fft.fftfreq(n) * n
    return np.meshgrid(f, f)


def high(a, at):
    """what's finer than `at` times over the picture"""
    fx, fy = waves(a.shape[0]); keep = 1 - np.exp(-(fx**2 + fy**2) / (2 * at**2))
    return np.real(np.fft.ifft2(np.fft.fft2(a, axes=(0, 1)) * keep[..., None], axes=(0, 1)))


def noise(n, seed, shape):
    """a picture that joins itself on every side, its strength by `shape(across, down)`"""
    fx, fy = waves(n); s = shape(fx, fy); s[0, 0] = 0
    x = np.real(np.fft.ifft2(np.fft.fft2(np.random.default_rng(seed).normal(size=(n, n))) * s))
    return x / x.std()


def grit(n, seed):
    """scattered grains and small stones: how high each stands, and how light it is"""
    rng = np.random.default_rng(seed); up, tone = np.zeros((n, n)), np.zeros((n, n))
    for size, count in ((1.3, 26000), (2.2, 9000), (3.6, 1500), (6.0, 150)):
        w = int(size * 1.5) + 1; o = np.arange(-w, w + 1)
        for x, y, sx, sy, t in zip(rng.integers(0, n, count), rng.integers(0, n, count), rng.uniform(.7, 1.2, count), rng.uniform(.7, 1.2, count), rng.normal(-0.045, 0.05, count)):
            e = np.clip(1 - np.hypot(o[None] / sx, o[:, None] / sy) / size, 0, 1) ** 0.5; at = np.ix_((y + o) % n, (x + o) % n)
            up[at] = np.maximum(up[at], e * size); tone[at] += (t - tone[at]) * np.minimum(1, e * 1.6)
    return up, tone


def sand():
    n = 2048; up, tone = grit(n, 7)
    c = high(read(next(SRC.rglob("Ground093C_2K-JPG_Color.jpg"))), 70); grain = noise(n, 5, lambda x, y: np.hypot(x, y) ** 0.2 * (np.hypot(x, y) < n * 0.4))
    soft = noise(n, 9, lambda x, y: np.exp(-((np.hypot(x, y) - 14) / 9) ** 2))
    c = c / c.std() * 0.012 + (grain * 0.022 + soft * 0.006 + tone)[..., None]; c -= c.mean((0, 1))
    save(np.array([0.724, 0.649, 0.523]) + c / c.std() * 0.042).save(OUT / "sand/sand-color.jpg", quality=86, subsampling=0)
    # (the scan's ripples at half their size, laid two by two; the grains over them)
    r = Image.open(next(SRC.rglob("Ground093A_2K-JPG_NormalGL.jpg"))).convert("RGB").resize((n // 2, n // 2), Image.LANCZOS)
    r = high(np.tile(np.asarray(r, np.float64)[..., :2] / 255 - 0.5, (2, 2, 1)), 6)
    h = up * 0.5 + grain * 0.12; g = np.dstack([np.roll(h, 1, 1) - np.roll(h, -1, 1), np.roll(h, -1, 0) - np.roll(h, 1, 0)])
    r = r / r.std((0, 1)) * np.array([0.019, 0.036]) + g / g.std() * 0.021; z = np.sqrt(np.maximum(0, 0.25 - (r**2).sum(-1)))
    save(np.dstack([r + 0.5, z + 0.5])).save(OUT / "sand/sand-normal.jpg", quality=86, subsampling=0)


def sea(n=512):
    h = noise(n, 11, lambda x, y: np.where(np.hypot(x, y) > 0, 1, 0) / np.maximum(np.hypot(x * 1.0, y * 0.62), 2) ** 2.1)
    fx, fy = waves(n); H = np.fft.fft2(h)
    g = [np.real(np.fft.ifft2(H * 2j * np.pi * f)) for f in (fx, fy)]
    r = np.dstack([-g[0] / g[0].std() * 0.030, g[1] / g[1].std() * 0.031]); z = np.sqrt(0.25 - (r**2).sum(-1))
    save(np.dstack([r + 0.5, z + 0.5])).save(OUT / "water/water-normal.png", optimize=True)
    foam = noise(n, 23, lambda x, y: 1 / np.maximum(np.hypot(x, y), 3) ** 1.9)
    save(np.repeat((0.536 + foam * 0.179)[..., None], 3, 2)).save(OUT / "water/foam-noise.png", optimize=True)
    # (the net: where the two nearest of a scatter of points are as near as each other, each wandering a little)
    k, rng = 11, np.random.default_rng(37)
    pts = np.array([[(i + rng.uniform(.08, .92)) / k, (j + rng.uniform(.08, .92)) / k] for i in range(k) for j in range(k)])
    v, u = np.mgrid[0:n, 0:n] / n; bend = [noise(n, s, lambda x, y: np.exp(-(x**2 + y**2) / 40)) * 0.007 for s in (41, 43)]
    d = np.full((2, n, n), 9.0)
    for px, py in pts:
        dx, dy = u + bend[0] - px, v + bend[1] - py; e = np.hypot(dx - np.round(dx), dy - np.round(dy))
        d[1] = np.where(e < d[0], d[0], np.minimum(d[1], e)); d[0] = np.minimum(d[0], e)
    line = np.clip(1 - (d[1] - d[0]) * k / 0.115, 0, 1) ** 1.5
    save(np.repeat(line[..., None], 3, 2)).save(OUT / "water/caustics.png", optimize=True)


sand(); sea()

# Packs an ambientCG asphalt download (unzipped 1K-JPG) into the road textures (needs numpy, Pillow).
#   python3 tools/textures/pack-asphalt.py <unzipped folder> Asphalt015 public/assets/textures/road
#  asphalt.jpg: R = the photo's brightness, G = its height, high-passed (the stones stand up),
#               B = a tileable soft noise of our own (for wear and macro variation)
#  asphalt-normal.jpg: the scan's OpenGL normal map. Each at 1024 and 512 px.
import sys, os
import numpy as np
from PIL import Image
src, name, out = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(out, exist_ok=True)
f = lambda m: Image.open(os.path.join(src, f"{name}_1K-JPG_{m}.jpg"))
col = f("Color").convert("RGB"); disp = f("Displacement").convert("L"); nor = f("NormalGL").convert("RGB")
N = 1024
lum = np.asarray(col.convert("L"), np.float32) / 255

def wrap_blur(a, r):
    # gaussian blur that wraps round the edges (by FFT, so the result still tiles)
    fy = np.fft.fftfreq(a.shape[0])[:, None]; fx = np.fft.fftfreq(a.shape[1])[None, :]
    k = np.exp(-2 * (np.pi * r) ** 2 * (fx ** 2 + fy ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a) * k)).astype(np.float32)
h = np.asarray(disp, np.float32) / 255
hp = h - wrap_blur(h, 10)
lo, hi = np.percentile(hp, [0.5, 99.5]); hp = np.clip((hp - lo) / (hi - lo), 0, 1)

# tileable value-noise fBm (periodic lattice), soft blobs at a few sizes
rng = np.random.default_rng(965)
def octave(cells):
    g = rng.random((cells, cells)).astype(np.float32)
    x = np.arange(N) * cells / N; i0 = np.floor(x).astype(int); t = x - i0; t = t * t * (3 - 2 * t)
    i1 = (i0 + 1) % cells; i0 %= cells
    a = g[i0][:, i0] * (1 - t)[None, :] + g[i0][:, i1] * t[None, :]
    b = g[i1][:, i0] * (1 - t)[None, :] + g[i1][:, i1] * t[None, :]
    return a * (1 - t)[:, None] + b * t[:, None]
nz = sum(octave(c) * w for c, w in ((4, 0.5), (8, 0.25), (16, 0.15), (32, 0.1)))
lo, hi = np.percentile(nz, [1, 99]); nz = np.clip((nz - lo) / (hi - lo), 0, 1)

pack = np.stack([lum, hp, nz], -1)
img = Image.fromarray((pack * 255 + 0.5).astype(np.uint8), "RGB")
for s, suf in ((1024, ""), (512, "-512")):
    p = img if s == N else img.resize((s, s), Image.LANCZOS)
    n = nor if s == N else nor.resize((s, s), Image.LANCZOS)
    p.save(os.path.join(out, f"asphalt{suf}.jpg"), quality=84, subsampling=0, optimize=True)
    n.save(os.path.join(out, f"asphalt-normal{suf}.jpg"), quality=80, subsampling=0, optimize=True)
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
print("lum mean srgb %.4f linear %.4f  height mean %.3f noise mean %.3f" % (lum.mean(), lin(lum).mean(), hp.mean(), nz.mean()))
# normal convention: green against the height's slope going down the picture
g = np.asarray(nor, np.float32)[..., 1] - 128; r = np.asarray(nor, np.float32)[..., 0] - 128
print("green vs slope down: %.0f (positive = OpenGL); red vs slope right: %.0f (negative expected)" % (
    (g[1:-1, 1:-1] * (h[2:, 1:-1] - h[:-2, 1:-1])).sum(), (r[1:-1, 1:-1] * (h[1:-1, 2:] - h[1:-1, :-2])).sum()))

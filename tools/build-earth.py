"""
The opening's pictures (src/intro): the Earth, and Kuwait from nearer and nearer, as small as they can be.

  python tools/build-earth.py EARTH.glb [tile cache folder]

- EARTH.glb: "Earth" by AirStudios, https://sketchfab.com/3d-models/earth-5f9c35be31a047928eace8b415a8ee3a
  (CC BY 4.0; 64 MB, so it isn't in the repository). Its globe is a plain ball in the usual map projection:
  the opening draws the ball itself (earth.ts) and only its three pictures are used, made smaller, the land
  the right way up, the clouds as one grey.
- Nearer: Sentinel-2 cloudless 2016 by EOX (CC BY 4.0), fetched here; its colours eased into the globe's at its edges.

Writes public/assets/earth/*.webp and src/intro/pictures.json (where each lies).
"""
import io, json, os, struct, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public/assets/earth")
CACHE = sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, "assets-src/maps/.cache/eox")
# where the game begins: Gulf Road by the Kuwait Towers (PLACES[0], src/world/real/game.ts)
LAT, LON = 29.3895, 48.003
# name, level of the tiles, west, south, how many degrees across, pixels
NEAR = [("near1", 7, 41.0, 22.4, 14.0, 1400), ("near2", 10, LON - 1.25, LAT - 1.05, 2.2, 1600), ("near3", 13, LON - .09, LAT - .09, .18, 1536)]


def gaussian_filter(a, r):
    """a soft blur, `r` pixels, the edges held"""
    for ax in (0, 1):
        n = int(r * 3) + 1; k = np.exp(-(np.arange(-n, n + 1) / r) ** 2 / 2); k /= k.sum(); pad = [(0, 0), (0, 0)]; pad[ax] = (n, n)
        q = np.pad(a, pad, mode="edge"); L = q.shape[ax]; f = np.fft.rfft(k, L); f = f[:, None] if ax == 0 else f[None]
        q = np.fft.irfft(np.fft.rfft(q, axis=ax) * f, L, axis=ax); a = np.take(q, range(2 * n, 2 * n + a.shape[ax]), axis=ax).astype(np.float32)
    return a


def pictures(path):
    f = open(path, "rb"); f.read(12); n, _ = struct.unpack("<II", f.read(8)); j = json.loads(f.read(n)); f.read(8); b = f.read(); out = []
    for i in j["images"]:
        v = j["bufferViews"][i["bufferView"]]; o = v.get("byteOffset", 0)
        out.append(Image.open(io.BytesIO(b[o:o + v["byteLength"]])).transpose(Image.Transpose.FLIP_TOP_BOTTOM))
    return out


def mosaic(z, w, s, size):
    d = 180 / 2 ** z; px = 256 / d; x0, x1, y0, y1 = int((w + 180) // d), int((w + size + 180) // d), int((90 - s - size) // d), int((90 - s) // d); os.makedirs(CACHE, exist_ok=True)
    def one(t):
        p = os.path.join(CACHE, f"{z}_{t[1]}_{t[0]}.jpg")
        if not os.path.exists(p): subprocess.run(["curl", "-s", "-f", "--retry", "3", "-m", "40", "-o", p, f"https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless/default/WGS84/{z}/{t[1]}/{t[0]}.jpg"], check=True)
        return t, Image.open(p).convert("RGB")
    im = Image.new("RGB", ((x1 - x0 + 1) * 256, (y1 - y0 + 1) * 256))
    with ThreadPoolExecutor(8) as ex:
        for (x, y), t in ex.map(one, [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]): im.paste(t, ((x - x0) * 256, (y - y0) * 256))
    l, t = (w + 180 - x0 * d) * px, (90 - s - size - y0 * d) * px
    return im.crop((round(l), round(t), round(l + size * px), round(t + size * px)))


def save(im, name, q):
    p = os.path.join(OUT, name + ".webp"); im.save(p, quality=q, method=6); print(name, im.size, os.path.getsize(p) // 1024, "KB")


os.makedirs(OUT, exist_ok=True)
if "tiles" in sys.argv:
    for _, z, w, s, size, _ in NEAR: mosaic(z, w, s, size)
    sys.exit()
day, night, clouds = pictures(sys.argv[1])
a = np.asarray(day.convert("RGB").resize((4096, 2048), Image.LANCZOS)).astype(np.float32)
# the sea's one flat blue: deeper, a little greener towards the tropics
sea = np.clip(1.25 - np.abs(a - np.median(a[900:1150, 100:700].reshape(-1, 3), axis=0)).max(axis=2) / 14, 0, 1)
print("sea is", np.median(a[900:1150, 100:700].reshape(-1, 3), axis=0), f"{sea.mean():.2f} of it")
lat = np.linspace(90, -90, a.shape[0])[:, None]; warm = np.exp(-(lat / 28) ** 2)
deep = np.stack([6 + 2 * warm, 24 + 16 * warm, 58 + 12 * warm], axis=2) * np.ones((1, a.shape[1], 1), np.float32)
# (shallower, so paler, by the coasts)
shelf = np.clip(gaussian_filter(1 - sea, 7) * 1.5, 0, 1)[..., None]; deep = deep * (1 - shelf) + np.array([20, 74, 98], np.float32) * shelf
a = a * (1 - sea[..., None]) + deep * sea[..., None]
globe = Image.fromarray(a.clip(0, 255).astype(np.uint8))
save(globe, "day", 78); save(globe.resize((1024, 512), Image.LANCZOS), "day-first", 70)
c = clouds.getchannel("A") if "A" in clouds.getbands() else clouds.convert("L")
save(c.resize((2048, 1024), Image.LANCZOS).convert("RGB"), "clouds", 62)
n = np.asarray(night.convert("RGB").resize((2048, 1024), Image.LANCZOS)).astype(np.float32).max(axis=2)
save(Image.fromarray(np.clip((n - 40) * 1.25, 0, 255).astype(np.uint8)).convert("RGB"), "night", 66)
where, under = [], (globe, -180.0, -90.0, 360.0, 180.0)
for name, z, w, s, size, px in NEAR:
    m = np.asarray(mosaic(z, w, s, size).resize((px, px), Image.LANCZOS)).astype(np.float32)
    # its colours at its edge: the picture's it lies on
    u, uw, us, uwide, uhigh = under; W, H = u.size
    box = [(w - uw) / uwide * W, (us + uhigh - s - size) / uhigh * H, (w + size - uw) / uwide * W, (us + uhigh - s) / uhigh * H]
    b = np.asarray(u.resize((px, px), Image.BICUBIC, box=box)).astype(np.float32); r = px / 22
    # the land has the broad colours of the picture under it (the mosaic's desert is burnt out), and its own detail, made plainer;
    # the nearer, the more its own
    land = (gaussian_filter((m[..., 0] > m[..., 2] * .98).astype(np.float32), 1.2)); under_land = (b[..., 0] > b[..., 2]).astype(np.float32)
    broad = lambda q, k: np.stack([gaussian_filter(q[..., c] * k, r) for c in range(3)], axis=2) / (gaussian_filter(k, r) + .02)[..., None]
    to, of = broad(b, under_land), broad(m, land); thin = (gaussian_filter(under_land, r) < .05)[..., None]; to = np.where(thin, np.array([176, 152, 122], np.float32), to)
    mine = {"near1": 0, "near2": .12, "near3": .35}[name]; ratio = m / (of + 1); grey = ratio.mean(axis=2, keepdims=True); detail = np.clip(ratio * .5 + grey * .5, .2, 1.35) ** 1.35
    soil = to * detail * (1 - mine) + m * .82 * mine
    # the sea: the mosaic's own by the coast; past its edge, where there's none (one flat blue), the deep
    none = (np.abs(m - np.array([28, 45, 88], np.float32)).max(axis=2) < 13).astype(np.float32); none = np.clip(gaussian_filter(none, px / 40) * 2.2, 0, 1)[..., None]
    water = (m * np.array([.62, .8, .9], np.float32)) * (1 - none) + np.array([12, 50, 78], np.float32) * none
    k = np.clip((land[..., None] - .3) / .4, 0, 1); im = Image.fromarray((soil * k + water * (1 - k)).clip(0, 255).astype(np.uint8))
    save(im, name, 74); where.append({"name": name, "west": round(w, 5), "south": round(s, 5), "size": size}); under = (im, w, s, size, size)
json.dump({"lat": LAT, "lon": LON, "near": where}, open(os.path.join(ROOT, "src/intro/pictures.json"), "w"), indent=1)

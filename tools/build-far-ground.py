"""
The land as it's seen from high up (src/world/real/far/FarGround.ts), past the streamed tiles: two pictures.

  python tools/build-far-ground.py [tile cache folder]

- far-land.webp: the whole map and its surroundings; far-city.webp: Greater Kuwait City and the airport, finer.
- Both also at a phone's size (-phone). From Sentinel-2 cloudless 2016 by EOX (CC BY 4.0), fetched here.

The land's own colours are kept, a little calmer; the sea is only marked, by the alpha: the game's own sea shows there.
Writes public/assets/far/far-*.webp and src/world/real/far/pictures.json (what each covers, in the world's metres).
"""
import json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image, ImageFilter
Image.MAX_IMAGE_PIXELS = None
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public/assets/far")
CACHE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "assets-src/maps/.cache/eox")
# the world's middle and its metres a degree (src/world/real/geo.ts)
LAT0, LON0 = 29.3727, 47.9758
MLAT, MLON = 110600.0, 97078.75140714366
# name, the tiles' level, x0, z0, x1, z1 (m; z goes south), pixels across on a computer and on a phone
WANT = [("far-land", 11, -144000, -88000, 88000, 100000, 2816, 1408), ("far-city", 12, -26000, -21000, 26000, 31000, 3072, 2048)]


def mosaic(z, w, s, e, n):
    d = 180 / 2 ** z; px = 256 / d; x0, x1, y0, y1 = int((w + 180) // d), int((e + 180) // d), int((90 - n) // d), int((90 - s) // d); os.makedirs(CACHE, exist_ok=True)
    def one(t):
        p = os.path.join(CACHE, f"{z}_{t[1]}_{t[0]}.jpg")
        if not os.path.exists(p): subprocess.run(["curl", "-s", "-f", "--retry", "3", "-m", "40", "-o", p, f"https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless/default/WGS84/{z}/{t[1]}/{t[0]}.jpg"], check=True)
        return t, Image.open(p).convert("RGB")
    im = Image.new("RGB", ((x1 - x0 + 1) * 256, (y1 - y0 + 1) * 256)); print(name, "tiles", (x1 - x0 + 1) * (y1 - y0 + 1), flush=True)
    with ThreadPoolExecutor(6) as ex:
        for (x, y), t in ex.map(one, [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]): im.paste(t, ((x - x0) * 256, (y - y0) * 256))
    l, t = (w + 180 - x0 * d) * px, (90 - n - y0 * d) * px
    return im.crop((round(l), round(t), round(l + (e - w) * px), round(t + (n - s) * px)))


def blur(a, r):
    return np.asarray(Image.fromarray((a * 255).clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255


# a point well out at sea (x, z)
GULF = (20000, 5000)


def gulf(wet, u, v):
    """The water that's joined to the Gulf (1): dark farms, ponds and wet salt flats aren't the sea."""
    h, w = wet.shape; f = 4; H, W = -(-h // f), -(-w // f); pad = np.zeros((H * f, W * f), bool); pad[:h, :w] = wet
    can = pad.reshape(H, f, W, f).mean(axis=(1, 3)) >= .5; on = np.zeros_like(can); on[int(v * H), int(u * W)] = True; n = 0
    while n != on.sum():
        n = on.sum()
        for _ in range(24): g = on.copy(); g[1:] |= on[:-1]; g[:-1] |= on[1:]; g[:, 1:] |= on[:, :-1]; g[:, :-1] |= on[:, 1:]; on = g & can
    # (and a little round it, for the shore's own fine line)
    for _ in range(2): g = on.copy(); g[1:] |= on[:-1]; g[:-1] |= on[1:]; g[:, 1:] |= on[:, :-1]; g[:, :-1] |= on[:, 1:]; on = g
    return np.repeat(np.repeat(on, f, 0), f, 1)[:h, :w].astype(np.float32)


where = []
for name, z, x0, z0, x1, z1, big, small in WANT:
    m = mosaic(z, LON0 + x0 / MLON, LAT0 - z1 / MLAT, LON0 + x1 / MLON, LAT0 - z0 / MLAT)
    for px, end in ((big, ""), (small, "-phone")):
        im = m.resize((px, round(px * (z1 - z0) / (x1 - x0))), Image.LANCZOS)
        # (a little crisper than the resampling left it: streets and blocks stay legible)
        a = np.asarray(im.filter(ImageFilter.UnsharpMask(1.2, 60, 2))).astype(np.float32)
        # land or sea; the mosaic's burnt-out desert brought back to sand, the town's streets and roofs kept apart
        land = blur(np.clip((a[..., 0] - a[..., 1] * .86) / 14 + .5, 0, 1), .8); land = np.maximum(land, 1 - gulf(land < .5, (GULF[0] - x0) / (x1 - x0), (GULF[1] - z0) / (z1 - z0)))[..., None]; L = (a @ np.array([.35, .5, .15], np.float32) / 240).clip(0, 1.05)[..., None]
        hue = a / (a.mean(axis=2, keepdims=True) + 1); hue = hue * np.array([.985, .955, 1.13], np.float32); hue = 1 + (hue - 1) * .8
        soil = hue * (L ** 1.55) * 164
        # the sea: past the mosaic's edge there's none (one flat blue): as the deep beside it
        none = blur((np.abs(a - np.array([26, 42, 78], np.float32)).max(axis=2) < 13).astype(np.float32), px / 90); none = np.clip(none * 2.4 - .2, 0, 1)[..., None]
        water = a * (1 - none) + np.array([40, 56, 66], np.float32) * none
        a = np.concatenate([soil * land + water * (1 - land), land * 255], axis=2)
        p = os.path.join(OUT, f"{name}{end}.webp"); Image.fromarray(a.clip(0, 255).astype(np.uint8), "RGBA").save(p, quality=66 if end else 70, alpha_quality=60, exact=True, method=6); print(name + end, im.size, os.path.getsize(p) // 1024, "KB")
    where.append({"name": name, "x0": x0, "z0": z0, "x1": x1, "z1": z1})
os.makedirs(os.path.join(ROOT, "src/world/real/far"), exist_ok=True)
json.dump(where, open(os.path.join(ROOT, "src/world/real/far/pictures.json"), "w"), indent=1)

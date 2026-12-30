"""
The land as it's seen from high up (src/world/real/far/FarGround.ts), past the streamed tiles: two pictures.

  python tools/build-far-ground.py [tile cache folder]

- far-land.webp: the whole map and its surroundings; far-city.webp: Greater Kuwait City and the airport, finer.
- Both also at a phone's size (-phone). From Sentinel-2 cloudless 2016 by EOX (CC BY 4.0), fetched here.

A satellite sees a road as a broad brown smear a few of its pixels wide: those of the country's chart (overview.bin, motorways
to tertiary streets) are filled in with what's beside them, and put back as they are, asphalt grey and as wide as they are
(FarTowns.ts draws the ones nearer by as sharp bands along the same lines).
The land's own colours are kept, a little calmer; the sea is only marked, by the alpha: the game's own sea shows there.
Writes public/assets/far/far-*.webp and src/world/real/far/pictures.json (what each covers, in the world's metres).
"""
import json, os, struct, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
Image.MAX_IMAGE_PIXELS = None
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public/assets/far")
CACHE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "assets-src/maps/.cache/eox")
# the world's middle and its metres a degree (src/world/real/geo.ts)
LAT0, LON0 = 29.3727, 47.9758
MLAT, MLON = 110600.0, 97078.75140714366
# name, the tiles' level, x0, z0, x1, z1 (m; z goes south), pixels across on a computer and on a phone
WANT = [("far-land", 11, -144000, -148000, 88000, 116000, 2816, 1408), ("far-city", 12, -26000, -21000, 26000, 31000, 3072, 2048)]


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


CLASSES = ["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "service", "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link"]
WIDE = {"motorway": 12.2, "trunk": 12.7, "primary": 10.4, "secondary": 8.6, "tertiary": 7.2, "motorway_link": 7.9, "trunk_link": 6.2, "primary_link": 5.4}


def overview():
    """The chart's roads: (class, [(x, z) ...]) (the format: src/world/real/tiles.ts)."""
    b = open(os.path.join(ROOT, "public/assets/real/overview.bin"), "rb").read(); ns, nr = struct.unpack_from("<HI", b, 6); o = 12; out = []
    for _ in range(ns): o += 2 + struct.unpack_from("<H", b, o)[0]
    for _ in range(nr): n = struct.unpack_from("<H", b, o + 6)[0]; p = struct.unpack_from(f"<{n * 2}i", b, o + 8); out.append((CLASSES[b[o]], [(p[k] / 10, p[k + 1] / 10) for k in range(0, n * 2, 2)])); o += 8 + n * 8
    return out


def lines(size, x0, z0, k, extra, times):
    """How much of each pixel the roads cover, each `extra` metres wider than it is (drawn `times` finer, then evened out)."""
    im = Image.new("L", (size[0] * times, size[1] * times)); d = ImageDraw.Draw(im); s = k * times
    for c, p in ROADS: d.line([((x - x0) * s, (z - z0) * s) for x, z in p], fill=255, width=max(1, round((WIDE.get(c, 5) + extra * (1.7 if extra and c in ("motorway", "trunk") else 1)) * s)), joint="curve")
    return np.asarray(im.resize(size, Image.BOX)).astype(np.float32) / 255


def soft(q, r):
    """Blurred by about `r` pixels: evened out along and across, twice."""
    for _ in range(2):
        for ax in (0, 1):
            c = np.cumsum(np.concatenate([np.repeat(q.take([0], ax), r + 1, ax), q, np.repeat(q.take([-1], ax), r, ax)], ax), ax, dtype=np.float64); n = q.shape[ax]; i = np.arange(n); q = ((c.take(i + 2 * r + 1, ax) - c.take(i, ax)) / (2 * r + 1)).astype(np.float32)
    return q


def unroad(a, x0, z0, k):
    """The smears filled in from beside them."""
    h, w = a.shape[:2]; m = lines((w, h), x0, z0, k, 46 if k > .03 else 90, 2); keep = (1 - np.clip(m * 1.6, 0, 1))[..., None]; out = a * keep; have = keep.copy()
    # (by what's sand and roofs beside them, hardly by what's dark: more road, its shadows and trees)
    good = keep * np.clip((a.mean(2, keepdims=True) - 80) / 60, .04, 1)
    for r in (2, 5, 12, 30):
        num, den = soft(a * good, r), soft(good, r); fill = num / np.maximum(den, 1e-4); t = np.clip(den * 3, 0, 1) * (1 - have); out += fill * t; have += t
    # (a little of the picture's own grain in it: no smooth ribbons where the smears were)
    return out / np.maximum(have, 1e-4) + (np.random.default_rng(3).normal(0, 4.5, (h, w, 1)) * (1 - keep)).astype(np.float32)


ROADS = overview()
# as the picture has it (sRGB): the streets' own grey in the tiles, before FarGround.ts' matching
ASPHALT = [92, 92, 92]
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
        soil = hue * (L ** 1.55) * 164; k = px / (x1 - x0); soil = unroad(soil, x0, z0, k)
        # (the roads as they are: as much asphalt in a pixel as there's road in it)
        tar = lines(im.size, x0, z0, k, 0, 6 if px < 2500 else 4)[..., None] if name == "far-city" else lines(im.size, x0, z0, k, 0, 6)[..., None]; soil = soil * (1 - tar) + np.array(ASPHALT, np.float32) * tar
        # the sea: past the mosaic's edge there's none (one flat blue): as the deep beside it
        none = blur((np.abs(a - np.array([26, 42, 78], np.float32)).max(axis=2) < 13).astype(np.float32), px / 90); none = np.clip(none * 2.4 - .2, 0, 1)[..., None]
        water = a * (1 - none) + np.array([40, 56, 66], np.float32) * none
        a = np.concatenate([soil * land + water * (1 - land), land * 255], axis=2)
        p = os.path.join(OUT, f"{name}{end}.webp"); Image.fromarray(a.clip(0, 255).astype(np.uint8), "RGBA").save(p, quality=66 if end else 70, alpha_quality=60, exact=True, method=6); print(name + end, im.size, os.path.getsize(p) // 1024, "KB")
    where.append({"name": name, "x0": x0, "z0": z0, "x1": x1, "z1": z1})
os.makedirs(os.path.join(ROOT, "src/world/real/far"), exist_ok=True)
json.dump(where, open(os.path.join(ROOT, "src/world/real/far/pictures.json"), "w"), indent=1)

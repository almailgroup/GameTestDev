"""Builds Nation 965's Kuwait map from satellite imagery and real borders.

    npm run kuwait        (python tools/kuwait/build_kuwait.py; needs numpy, scipy and Pillow)

In:
  - Sentinel-2 cloudless 2016 by EOX (CC BY 4.0), zoom 11 tiles, downloaded once into
    assets-src/maps/.cache/s2/ (git-ignored)
  - assets-src/maps/borders.json: Kuwait, Iraq, Saudi Arabia and Iran near Kuwait, cut from
    Natural Earth's 1:10m countries (public domain)
Out:
  - public/assets/maps/kuwait-sat.jpg  the satellite picture over the game's grid, colour graded,
                                       with the open sea filled in by depth
  - public/assets/maps/kuwait.bin      heights (cm), distance to the coast (half metres, + on land)
                                       and what you stand on (cm: walls out at sea and over borders)
  - public/assets/maps/kuwait.json     the grid's layout, places, borders and country labels

Scale: the real country shrunk 40 times. The coast is where the satellite picture shows water,
so the game's coastline, the map screen and the ground's colours all agree.
"""
import json, math, os, sys, concurrent.futures, urllib.request
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CACHE = os.path.join(ROOT, "assets-src", "maps", ".cache", "s2")
OUT = os.path.join(ROOT, "public", "assets", "maps")

SHRINK = 40
SEA = -1.0                 # sea level (the playground's ground is 0)
N = 1024                   # height grid
PIC = 4096                 # satellite picture
X0, Z0, SIZE = -3650.0, -3850.0, 7300.0  # the square the grid and the picture cover, game m
CELL = SIZE / (N - 1)
PX = SIZE / PIC            # game metres per picture pixel

# game metres <-> latitude/longitude: a local flat projection, the origin at the playground
# (29.22 N, 47.80 E, in the desert south-west of Kuwait City). 1 game m = 40 real m.
KM_LON = 111.32 * math.cos(math.radians(29.3))
KM_LAT = 110.6
LAT0, LON0 = 29.22, 47.80
def to_game(lat, lon):
    return (lon - LON0) * KM_LON * 1000 / SHRINK, -(lat - LAT0) * KM_LAT * 1000 / SHRINK
def to_latlon(x, z):
    return LAT0 - z * SHRINK / 1000 / KM_LAT, LON0 + x * SHRINK / 1000 / KM_LON

Z = 11
def tile_x(lon): return (lon + 180) / 360 * 2 ** Z
def tile_y(lat):
    r = np.radians(lat)
    return (1 - np.log(np.tan(r) + 1 / np.cos(r)) / math.pi) / 2 * 2 ** Z


def satellite():
    """The satellite picture resampled onto the game's square (PIC x PIC, north up)."""
    la0, lo0 = to_latlon(X0, Z0 + SIZE)
    la1, lo1 = to_latlon(X0 + SIZE, Z0)
    xs = range(int(tile_x(lo0)), int(tile_x(lo1)) + 1)
    ys = range(int(tile_y(la1)), int(tile_y(la0)) + 1)
    os.makedirs(CACHE, exist_ok=True)

    def get(j):
        x, y = j
        f = os.path.join(CACHE, f"{Z}_{y}_{x}.jpg")
        if os.path.exists(f) and os.path.getsize(f) > 0:
            return
        url = f"https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{Z}/{y}/{x}.jpg"
        for _ in range(4):
            try:
                data = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "map-builder"}), timeout=30).read()
                open(f, "wb").write(data)
                return
            except Exception as e:  # noqa: BLE001
                err = e
        sys.exit(f"couldn't download {url}: {err}")
    with concurrent.futures.ThreadPoolExecutor(8) as ex:
        list(ex.map(get, [(x, y) for x in xs for y in ys]))

    big = np.zeros((len(ys) * 256, len(xs) * 256, 3), np.float32)
    for j, y in enumerate(ys):
        for i, x in enumerate(xs):
            big[j * 256:(j + 1) * 256, i * 256:(i + 1) * 256] = np.asarray(Image.open(os.path.join(CACHE, f"{Z}_{y}_{x}.jpg")).convert("RGB"))
    g = X0 + (np.arange(PIC) + 0.5) * PX
    gx, gz = np.meshgrid(g, Z0 + (np.arange(PIC) + 0.5) * PX)
    lat, lon = to_latlon(gx, gz)
    px = tile_x(lon) * 256 - xs.start * 256 - 0.5
    py = tile_y(lat) * 256 - ys.start * 256 - 0.5
    return np.stack([nd.map_coordinates(big[:, :, c], [py, px], order=1) for c in range(3)], -1)


def water_of(img):
    """Where the picture shows the sea (and the channels and rivers joined to it)."""
    R, G, B = img[..., 0], img[..., 1], img[..., 2]
    water = (B - R > 6) | ((G - R > 5) & (B - R > -45))
    water = nd.binary_closing(water, iterations=3)
    lab, n = nd.label(water)
    sizes = nd.sum(water, lab, range(1, n + 1))
    sea = lab == (np.argmax(sizes) + 1)
    # land specks in the sea (boats, piers, noise) go; real islands stay
    land = ~sea
    ll, ln = nd.label(land)
    ls = nd.sum(land, ll, range(1, ln + 1))
    sea |= np.isin(ll, np.nonzero(ls < 400)[0] + 1)
    # a smooth edge: blur, then cut at half
    return nd.gaussian_filter(sea.astype(np.float32), 1.6) > 0.5


def countries_of(land):
    """Which country each pixel is (1 Kuwait, 2 Iraq, 3 Saudi Arabia, 4 Iran), from the borders."""
    borders = json.load(open(os.path.join(ROOT, "assets-src", "maps", "borders.json")))
    ids = {"KWT": 1, "IRQ": 2, "SAU": 3, "IRN": 4}
    im = Image.new("L", (PIC, PIC), 0)
    d = ImageDraw.Draw(im)
    for iso in ("IRN", "SAU", "IRQ", "KWT"):
        for poly in borders[iso]:
            for k, ring in enumerate(poly):
                pts = []
                for lon, lat in ring:
                    x, z = to_game(lat, lon)
                    pts.append(((x - X0) / PX, (z - Z0) / PX))
                d.polygon(pts, fill=ids[iso] if k == 0 else 0)
    lab = np.asarray(im).copy()
    # land the borders call sea (the coast differs a little): the nearest country's
    _, (iy, ix) = nd.distance_transform_edt(lab == 0, return_indices=True)
    lab = lab[iy, ix]
    return np.where(land, lab, 0)


def border_lines(country):
    """The land borders as polylines in game metres (for the map's dashed lines)."""
    borders = json.load(open(os.path.join(ROOT, "assets-src", "maps", "borders.json")))
    lines = []
    land = country > 0
    for iso in ("KWT", "IRQ", "SAU", "IRN"):
        for poly in borders[iso]:
            ring = poly[0]
            cur = []
            for lon, lat in ring:
                x, z = to_game(lat, lon)
                i, j = int((x - X0) / PX), int((z - Z0) / PX)
                inside = 0 <= i < PIC and 0 <= j < PIC
                # a land border: on land, with another country close by
                ok = inside and land[max(0, j - 6):j + 7, max(0, i - 6):i + 7].mean() > 0.97
                if ok:
                    near = country[max(0, j - 10):j + 11, max(0, i - 10):i + 11]
                    ok = len(set(np.unique(near)) - {0}) > 1
                if ok:
                    cur.append([round(x, 1), round(z, 1)])
                elif cur:
                    if len(cur) > 1:
                        lines.append(cur)
                    cur = []
            if len(cur) > 1:
                lines.append(cur)
    # each border is in two countries' outlines: keep one copy
    seen, out = set(), []
    for l in lines:
        k = tuple(sorted([tuple(l[0]), tuple(l[-1])]))
        if k in seen:
            continue
        seen.add(k)
        out.append(l)
    return out


def grade(img, sea, coast_px):
    """Colour: the washed-out desert to a warm tan, the shallows kept, the open sea by depth."""
    land = img * np.array([0.84, 0.735, 0.70], np.float32)
    land = 255 * (land / 255) ** 1.15
    # a little more contrast in the sand's tones
    lum = land.mean(-1, keepdims=True)
    land = lum + (land - lum) * 0.95
    # water: keep its colour, a touch deeper
    water = img * np.array([0.74, 0.80, 0.92], np.float32)
    # the picture has no data far out (a flat navy): fill the deep Gulf by depth, blending into it
    nodata = (np.abs(img - np.array([24, 44, 78])).max(-1) < 6) & sea
    nodata = nd.binary_opening(nodata, iterations=2)
    dist_nd = nd.distance_transform_edt(~nodata) * PX            # game m to the no-data patch
    off = coast_px * PX                                            # game m from the coast (at sea)
    deep = 1 - np.exp(-np.maximum(0, off - 80) / 900)
    blue = np.stack([28 - 14 * deep, 92 - 40 * deep, 140 - 30 * deep], -1)
    w = np.clip(np.maximum((off - 120) / 1400, 1 - dist_nd / 220), 0, 1)[..., None] ** 1.2
    water = water * (1 - w) + blue * w
    # gentle swells of tone across the deep water so it isn't flat
    rng = np.random.default_rng(965)
    tone = nd.gaussian_filter(rng.standard_normal((PIC // 8, PIC // 8)), 6)
    tone = nd.zoom(tone / (tone.std() + 1e-6), 8, order=1)[:PIC, :PIC]
    water += (tone * 3.5 * w[..., 0])[..., None]
    out = np.where(sea[..., None], water, land)
    return np.clip(out, 0, 255).astype(np.uint8)


def ss(a, b, t):
    k = np.clip((t - a) / (b - a), 0, 1)
    return k * k * (3 - 2 * k)


def noise(x, z):
    def h(i, j):
        v = np.sin(i * 127.1 + j * 311.7) * 43758.5453
        return v - np.floor(v)
    i, j = np.floor(x), np.floor(z)
    fx, fz = x - i, z - j
    u, v = fx * fx * (3 - 2 * fx), fz * fz * (3 - 2 * fz)
    a, b, c, d = h(i, j), h(i + 1, j), h(i, j + 1), h(i + 1, j + 1)
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v


def fbm(x, z):
    return 0.55 * noise(x, z) + 0.3 * noise(x * 2.1 + 5, z * 2.1 + 9) + 0.15 * noise(x * 4.3 + 17, z * 4.3 + 3)


def main():
    print("satellite picture …")
    img = satellite()
    sea = water_of(img)
    # signed distance to the coast in picture pixels (+ on land)
    d_land = nd.distance_transform_edt(~sea)
    d_sea = nd.distance_transform_edt(sea)
    sdf_px = np.where(sea, -(d_sea - 0.5), d_land - 0.5)
    country = countries_of(~sea)
    kwt = country == 1
    abroad_px = (~sea) & ~kwt
    to_kwt = nd.distance_transform_edt(~kwt) * PX                # game m to Kuwait's land
    print("grading …")
    pic = grade(img, sea, np.where(sea, d_sea, 0))
    os.makedirs(OUT, exist_ok=True)
    Image.fromarray(pic).save(os.path.join(OUT, "kuwait-sat.jpg"), quality=86, optimize=True, progressive=True)

    # --- the height grid: sample the picture's fields at the grid's points
    gi = (np.arange(N) * CELL) / PX - 0.5
    gz, gx = np.meshgrid(gi, gi, indexing="ij")
    d = nd.map_coordinates(sdf_px.astype(np.float32), [gz, gx], order=1) * PX
    abroad = nd.map_coordinates(abroad_px.astype(np.float32), [gz, gx], order=0) > 0.5
    far = nd.map_coordinates(to_kwt.astype(np.float32), [gz, gx], order=1) > 12
    x = X0 + np.arange(N)[None, :] * CELL
    z = Z0 + np.arange(N)[:, None] * CELL
    x, z = np.broadcast_to(x, (N, N)), np.broadcast_to(z, (N, N))

    r0, r1 = np.array(to_game(29.5, 47.55)), np.array(to_game(29.4, 47.92))
    city = np.array(to_game(29.33, 48.02))
    t = np.clip((-x * 0.7 + z * 0.7 + 1800) / 4200, 0, 1)
    rv = r1 - r0
    rl = np.hypot(*rv)
    along = ((x - r0[0]) * rv[0] + (z - r0[1]) * rv[1]) / rl
    across = ((x - r0[0]) * rv[1] - (z - r0[1]) * rv[0]) / rl
    ridge = 7 * ss(-70, 70, -across) * np.exp(-np.maximum(0, -across - 70) / 1400) * ss(-150, 250, along) * ss(rl + 150, rl - 250, along)
    town = ss(500, 1300, np.hypot(x - city[0], z - city[1]))
    dunes = 2.2 * (fbm(x / 110, z / 75) - 0.5) * ss(300, 900, d) * town
    land_h = SEA - 0.1 + 1.9 * ss(0, 50, d) + ss(50, 450, d) * (9 * t * t + ridge + dunes)
    sea_h = SEA - 0.1 - 18 * (1 - np.exp(d / 250))
    h = np.where(d < 0, sea_h, land_h)
    h *= ss(190, 650, np.hypot(x, z))            # the playground: flat at 0
    height = np.round(h * 100).astype(np.int16)
    coast = np.clip(np.round(d * 2), -32767, 32767).astype(np.int16)
    walled = (d < -14) | (abroad & far)
    solid = np.where(walled, height + 600, height).astype(np.int16)
    with open(os.path.join(OUT, "kuwait.bin"), "wb") as f:
        f.write(height.tobytes() + coast.tobytes() + solid.tobytes())

    # --- places: real coordinates, nudged onto Kuwait's land
    PLACES = [
        ("Playground", None, None, "the test course"),
        ("Kuwait City", 29.372, 47.975, None), ("Salmiya", 29.334, 48.076, None),
        ("Hawalli", 29.332, 48.03, None), ("Jahra", 29.337, 47.66, None), ("Jal Az-Zor ridge", 29.46, 47.72, None),
        ("Ahmadi", 29.077, 48.084, None), ("Fahaheel", 29.083, 48.125, None), ("Wafra", 28.64, 47.93, None),
        ("Khiran", 28.66, 48.37, None), ("Abdali", 29.98, 47.75, None), ("Subiya", 29.56, 47.95, None),
        ("Failaka Island", 29.44, 48.33, None), ("Bubiyan Island", 29.8, 48.2, None),
    ]
    def good(px_, pz_):
        i, j = int((px_ - X0) / PX), int((pz_ - Z0) / PX)
        return 0 <= i < PIC and 0 <= j < PIC and kwt[j, i] and sdf_px[j, i] * PX > 30
    places = []
    for name, lat, lon, note in PLACES:
        p = (0.0, 0.0) if lat is None else to_game(lat, lon)
        if not good(*p):
            best = None
            for r in range(10, 600, 10):
                for a in range(32):
                    q = (p[0] + r * math.cos(a * math.pi / 16), p[1] + r * math.sin(a * math.pi / 16))
                    if good(*q):
                        best = q
                        break
                if best:
                    break
            if not best:
                print("no land near", name)
                continue
            p = best
        e = {"name": name, "x": round(p[0]), "z": round(p[1])}
        if note:
            e["note"] = note
        places.append(e)

    labels = [{"name": n, "x": round(to_game(la, lo)[0]), "z": round(to_game(la, lo)[1])} for n, la, lo in [
        ("KUWAIT", 29.05, 47.55), ("IRAQ", 30.35, 47.0), ("SAUDI ARABIA", 28.25, 47.1), ("IRAN", 30.45, 48.95),
        ("Arabian Gulf", 29.05, 48.75)]]
    json.dump({
        "note": "built by tools/kuwait/build_kuwait.py; heights and solid in cm, distance to the coast in half metres (+ on land)",
        "n": N, "x0": X0, "z0": Z0, "cell": CELL, "sea": SEA, "shrink": SHRINK, "layers": ["height", "coast", "solid"],
        "picture": {"file": "kuwait-sat.jpg", "x0": X0, "z0": Z0, "size": SIZE,
                    "credit": "Sentinel-2 cloudless 2016 by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017), CC BY 4.0"},
        "places": places, "borders": border_lines(country), "labels": labels,
        "geo": {"lat0": LAT0, "lon0": LON0, "kmPerDegLon": KM_LON, "kmPerDegLat": KM_LAT},
    }, open(os.path.join(OUT, "kuwait.json"), "w"))
    print(f"grid {N}² over {SIZE:.0f} m from ({X0:.0f}, {Z0:.0f}), cell {CELL:.2f} m; picture {PIC}² at {PX:.2f} m/px")
    print("places", "; ".join(f"{p['name']} ({p['x']}, {p['z']})" for p in places))


if __name__ == "__main__":
    main()

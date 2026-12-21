"""Real-size Kuwait: what the ground is (paved, a car park, green, a sandy lot, wet, bare sand), per tile.

    python3 tools/kuwait/build_cover.py            (a few minutes; numpy and Pillow; the first run also
                                                     needs tifffile and imagecodecs, to read the GeoTIFFs)
    python3 tools/kuwait/build_cover.py --wc DIR    (the four WorldCover tiles are already in DIR)

Run after build_streets.py (it reads index.json and terrain.bin for which tiles are Kuwait's land).

In:
  ESA WorldCover 2021 v200, 10 m (© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel
  data (2021) processed by ESA WorldCover consortium; CC BY 4.0): the four 3° tiles over Kuwait,
      https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_<tile>_Map.tif
  (<tile> N27E045, N27E048, N30E045, N30E048), downloaded once into assets-src/maps/.cache/worldcover/ and
  cropped to Kuwait's box (CROP, 1/12000° pixels) into worldcover_kuwait.npy beside them (git-ignored).
  OpenStreetMap (assets-src/maps/real/, © OpenStreetMap contributors, ODbL 1.0): land use, parks, pitches,
  parking, cemeteries (osm-landuse.json.gz), building outlines (osm-buildings.json.gz), the roads and the
  pedestrian areas (the HOT roads export).

Out (public/assets/real/cover/; read by src/world/real/cover.ts):
  {i}_{j}.bin   for every tile that isn't all bare sand: u32 magic "RKC1" · u16 version (1) · i16 i · i16 j
                · u16 N (132) · u16 0 · then N × N class bytes (row by row, z then x), zlib-deflated. The
                grid's cells are TILE / 128 m (7.8125 m) and it runs APRON cells beyond the tile on every
                side (the neighbours' own cells, so two tiles blend into each other exactly at their edge).
  index.json    { version, n, cell, apron, classes, tiles: [[i, j, bytes], ...] }

How a cell's class is worked out (on a 4× finer grid, 1.95 m, then the commonest of each 4 × 4):
  - WorldCover: built-up -> PAVED, bare/moss -> SAND, trees -> TREES, shrubs -> SCRUB, grass -> GRASS,
    cropland -> CROP, wetland and mangroves -> WET, water on land (the height grid over the sea) -> WET,
    the sea -> SAND (the sea's floor is the ground's own).
  - Built-up land further than LOT_BUILDING m from any building outline and LOT_ROAD m from any road's
    edge is a LOT (the city's empty plots: packed sand, the satellite's beige between the blocks).
  - Then OpenStreetMap's areas over it, in turn: industrial land (built-up -> YARD); construction,
    brownfield, landfill, quarry, cemetery (built-up -> LOT); farmland, orchards (green -> CROP, TREES);
    forest (green -> TREES); parks, gardens, grass, pitches (built-up or green -> GRASS, a pitch's
    artificial turf too); pedestrian areas -> PLAZA; parking -> ASPHALT (last: it wins).
  - Last, bare sand in town (more than TOWN_SHARE of the cells within TOWN_R built on: paved, a lot, a
    car park, a yard, a plaza) is a LOT too; out in the desert it stays SAND.
"""
import gzip, json, math, os, sys, time, urllib.request, zlib, struct
from collections import Counter
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_streets import (ROOT, SRC, OUT, TILE, LON0, LAT0, M_LON, M_LAT, world, load_json_gz, open_gpkg,  # noqa: E402
                           wkb_geoms, ROAD, log)

CACHE = os.path.join(ROOT, "assets-src", "maps", ".cache", "worldcover")
URL = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{}_Map.tif"
WC_TILES = [(27, 45), (27, 48), (30, 45), (30, 48)]
P = 12000                                   # WorldCover's pixels a degree
CROP = (28.50, 30.15, 46.50, 48.60)         # lat0, lat1, lon0, lon1

N_CELLS = 128                               # a tile's cells along its side
CELL = TILE / N_CELLS                       # 7.8125 m
APRON = 2                                   # cells kept beyond the edge on every side
N = N_CELLS + 2 * APRON                     # 132
SUB = 4                                     # the finer grid the classes are worked out on
FINE = CELL / SUB                           # 1.953125 m
NF = N * SUB                                # 528

CLASSES = ["sand", "paved", "lot", "asphalt", "grass", "trees", "crop", "scrub", "wet", "plaza", "yard"]
SAND, PAVED, LOT, ASPHALT, GRASS, TREES, CROP_, SCRUB, WET, PLAZA, YARD = range(len(CLASSES))
GREENS = (GRASS, TREES, CROP_, SCRUB)
WC = {10: TREES, 20: SCRUB, 30: GRASS, 40: CROP_, 50: PAVED, 60: SAND, 70: SAND, 80: WET, 90: WET, 95: WET, 100: SAND}

TOWN_R = 12          # cells (94 m): how far round a bare cell the town is looked for
TOWN_SHARE = 0.2     # and how much of that has to be built on for the sand to be an empty lot
LOT_BUILDING = 12.0                         # m: built-up land this far from a building ...
LOT_ROAD = 4.0                              # ... and this far beyond a road's edge is an empty lot
MAGIC = 0x31434B52                          # "RKC1"


# ---------------------------------------------------------------- WorldCover

def worldcover(wc_dir):
    """Kuwait's box of WorldCover, uint8 (row 0 at CROP's north edge, col 0 at its west), memory-mapped"""
    os.makedirs(CACHE, exist_ok=True)
    npy = os.path.join(CACHE, "worldcover_kuwait.npy")
    if os.path.exists(npy):
        return np.load(npy, mmap_mode="r")
    import tifffile  # noqa: needs imagecodecs for the GeoTIFFs' compression
    lat0, lat1, lon0, lon1 = CROP
    H, W = round((lat1 - lat0) * P), round((lon1 - lon0) * P)
    out = np.zeros((H, W), np.uint8)
    for lat, lon in WC_TILES:
        name = f"N{lat}E{lon:03d}"
        path = os.path.join(wc_dir or CACHE, f"ESA_WorldCover_10m_2021_v200_{name}_Map.tif")
        if not os.path.exists(path):
            path = os.path.join(CACHE, os.path.basename(path))
            log(f"  downloading {name} …")
            urllib.request.urlretrieve(URL.format(name), path + ".tmp")
            os.replace(path + ".tmp", path)
        a = tifffile.imread(path)                       # row 0 = lat + 3
        r0, c0 = round((lat + 3 - lat1) * P), round((lon0 - lon) * P)
        rs, re_ = max(0, -r0), min(H, a.shape[0] - r0)
        cs, ce = max(0, -c0), min(W, a.shape[1] - c0)
        if rs < re_ and cs < ce:
            out[rs:re_, cs:ce] = a[rs + r0:re_ + r0, cs + c0:ce + c0]
    np.save(npy + ".tmp.npy", out)
    os.replace(npy + ".tmp.npy", npy)
    return np.load(npy, mmap_mode="r")


# ---------------------------------------------------------------- the OSM layers

def ring_xy(geom):
    x, z = world([p["lon"] for p in geom], [p["lat"] for p in geom])
    return np.stack([x, z], 1)


def osm_layers():
    """[(layer, ring)] from the land use file, the pedestrian areas; building rings; road lines (pts, half width)"""
    areas = []
    for e in load_json_gz("osm-landuse.json.gz"):
        t, g = e.get("tags", {}), e.get("geometry")
        if not g or len(g) < 4 or (g[0]["lat"], g[0]["lon"]) != (g[-1]["lat"], g[-1]["lon"]):
            continue
        lu, le, am = t.get("landuse"), t.get("leisure"), t.get("amenity")
        k = None
        if am == "parking" and t.get("parking") not in ("multi-storey", "underground", "rooftop"):
            k = "parking"
        elif am == "grave_yard" or lu == "cemetery":
            k = "cemetery"
        elif lu in ("industrial", "depot", "harbour", "garages"):
            k = "industrial"
        elif lu in ("construction", "brownfield", "landfill", "quarry"):
            k = "waste"
        elif lu in ("farmland", "farmyard", "farm", "plant_nursery"):
            k = "farm"
        elif lu == "orchard":
            k = "orchard"
        elif lu == "forest" or t.get("natural") == "wood":
            k = "forest"
        elif le in ("park", "garden") or lu == "recreation_ground":
            k = "park"
        elif lu in ("grass", "meadow", "greenfield", "grassland", "village_green"):
            k = "grass"
        elif le == "pitch":
            k = "turf" if t.get("surface") in ("grass", "artificial_turf") else "pitch"
        if k:
            areas.append((k, ring_xy(g[:-1])))
    blds = []
    for e in load_json_gz("osm-buildings.json.gz"):
        g = e.get("geometry")
        if g and len(g) >= 4:
            blds.append(ring_xy(g[:-1] if (g[0]["lat"], g[0]["lon"]) == (g[-1]["lat"], g[-1]["lon"]) else g))
    roads = []
    db = open_gpkg()
    for blob, hw, area in db.execute("select geom, highway, 0 from roads"):
        if blob is None or hw is None:
            continue
        t, geoms = wkb_geoms(blob)
        if t == 1:
            continue
        for a in geoms:
            x, z = world(a[:, 0], a[:, 1])
            pts = np.stack([x, z], 1)
            if t == 3 and hw == "pedestrian":
                areas.append(("plaza", pts[:-1]))
            elif hw in ROAD or hw == "service":
                lw, edge, l1, l2, _ = ROAD.get(hw, (2.5, 0.5, 1, 2, 0))
                roads.append((pts, (l2 * lw + edge) / 2))
    return areas, blds, roads


def bin_by_tile(items, box_of, pad):
    """{(i, j): [item]} for every tile (with its apron) an item's box reaches"""
    out = {}
    for it in items:
        x0, z0, x1, z1 = box_of(it)
        for i in range(int(math.floor((x0 - pad) / TILE)), int(math.floor((x1 + pad) / TILE)) + 1):
            for j in range(int(math.floor((z0 - pad) / TILE)), int(math.floor((z1 + pad) / TILE)) + 1):
                out.setdefault((i, j), []).append(it)
    return out


def box(pts):
    return float(pts[:, 0].min()), float(pts[:, 1].min()), float(pts[:, 0].max()), float(pts[:, 1].max())


# ---------------------------------------------------------------- a tile

def terrain_grid():
    idx = json.load(open(os.path.join(OUT, "index.json")))
    t = idx["terrain"]
    h = np.fromfile(os.path.join(OUT, "terrain.bin"), "<i2").astype(np.float32).reshape(t["m"], t["n"]) / 100
    return idx, t, h


def height_at(T, h, x, z):
    """bilinear, as tiles.ts TerrainGrid.heightAt"""
    fx = np.clip((x - T["x0"]) / T["cell"], 0, T["n"] - 1)
    fz = np.clip((z - T["z0"]) / T["cell"], 0, T["m"] - 1)
    c = np.minimum(np.floor(fx).astype(int), T["n"] - 2)
    r = np.minimum(np.floor(fz).astype(int), T["m"] - 2)
    tx, tz = fx - c, fz - r
    return (h[r, c] * (1 - tx) + h[r, c + 1] * tx) * (1 - tz) + (h[r + 1, c] * (1 - tx) + h[r + 1, c + 1] * tx) * tz


MARGIN = 16                                 # fine cells drawn beyond the grid (so a dilation near its edge is right)


def raster(polys, i, j, fill=1, lines=None, margin=0):
    """polygons (and lines, with their half widths) filled on the fine grid of tile (i, j), `margin` more round it"""
    img = Image.new("L", (NF + 2 * margin, NF + 2 * margin), 0)
    d = ImageDraw.Draw(img)
    ox, oz = i * TILE - APRON * CELL - margin * FINE, j * TILE - APRON * CELL - margin * FINE
    for p in polys:
        q = [((x - ox) / FINE, (z - oz) / FINE) for x, z in p]
        if len(q) >= 3:
            d.polygon(q, fill=fill)
    for pts, half in lines or []:
        q = [((x - ox) / FINE, (z - oz) / FINE) for x, z in pts]
        d.line(q, fill=fill, width=max(1, int(round(2 * half / FINE))), joint="curve")
    return np.asarray(img) > 0


def dilate(mask, metres):
    k = int(round(metres / FINE)) * 2 + 1
    if k < 3:
        return mask
    img = Image.fromarray(mask.astype(np.uint8) * 255)
    # (a square of k; done in passes of at most 9, the filter's cost grows with k²)
    while k > 1:
        s = min(k, 9)
        img = img.filter(ImageFilter.MaxFilter(s))
        k -= s - 1
    return np.asarray(img) > 0


def tile_classes(wc, T, h, i, j, areas, blds, roads):
    """the tile's N × N classes (with its apron)"""
    # (by the fine grid's own whole-number positions: the same numbers in every tile)
    xs = (np.arange(NF) + i * N_CELLS * SUB - APRON * SUB + 0.5) * FINE
    zs = (np.arange(NF) + j * N_CELLS * SUB - APRON * SUB + 0.5) * FINE
    lat = LAT0 - zs / M_LAT
    lon = LON0 + xs / M_LON
    rows = np.clip(((CROP[1] - lat) * P).astype(int), 0, wc.shape[0] - 1)
    cols = np.clip(((lon - CROP[2]) * P).astype(int), 0, wc.shape[1] - 1)
    raw = np.asarray(wc[rows[0]:rows[-1] + 1, cols[0]:cols[-1] + 1])[np.ix_(rows - rows[0], cols - cols[0])]
    lut = np.zeros(256, np.uint8)
    for k, v in WC.items():
        lut[k] = v
    c = lut[raw]
    if not c.any() and not areas:
        return np.zeros((N, N), np.uint8)
    # water: wet on land, the sea's own ground over the sea
    water = raw == 80
    if water.any():
        X, Z = np.meshgrid(xs, zs)
        sea = height_at(T, h, X, Z) < 0.4
        c[water & sea] = SAND
    # empty lots: built-up, but away from buildings and roads
    built = c == PAVED
    if built.any():
        M = MARGIN
        near = dilate(raster(blds, i, j, margin=M), LOT_BUILDING)[M:M + NF, M:M + NF] | raster([], i, j, lines=[(p, hw + LOT_ROAD) for p, hw in roads])
        c[built & ~near] = LOT
    by = {}
    for k, ring in areas:
        by.setdefault(k, []).append(ring)
    green = np.isin(c, GREENS)
    hard = np.isin(c, (PAVED, LOT))

    def over(kind, where, to):
        if kind in by:
            m = raster(by[kind], i, j) & where
            c[m] = to

    over("industrial", hard, YARD)
    over("waste", hard, LOT)
    over("cemetery", hard | green, LOT)
    over("farm", green, CROP_)
    over("orchard", green, TREES)
    over("forest", green, TREES)
    over("park", np.isin(c, (GRASS, SCRUB, CROP_)), GRASS)
    over("grass", hard | green, GRASS)
    over("turf", np.ones_like(c, bool), GRASS)
    over("pitch", green, GRASS)
    over("plaza", np.ones_like(c, bool), PLAZA)
    over("parking", np.ones_like(c, bool), ASPHALT)
    # the commonest of each SUB × SUB
    counts = np.zeros((len(CLASSES), N, N), np.int16)
    blocks = c.reshape(N, SUB, N, SUB)
    for k in range(len(CLASSES)):
        counts[k] = (blocks == k).sum(axis=(1, 3))
    return counts.argmax(0).astype(np.uint8)


def encode(i, j, cls):
    return struct.pack("<IHhhHH", MAGIC, 1, i, j, N, 0) + zlib.compress(cls.tobytes(), 9)


def build(wc_dir):
    t0 = time.time()
    log("WorldCover …")
    wc = worldcover(wc_dir)
    log("OpenStreetMap …")
    idx, T, h = terrain_grid()
    areas, blds, roads = osm_layers()
    log(f"  {len(areas)} areas, {len(blds)} buildings, {len(roads)} road lines ({time.time() - t0:.0f} s)")
    pad = APRON * CELL + 40
    a_by = bin_by_tile(areas, lambda a: box(a[1]), pad)
    b_by = bin_by_tile(blds, box, pad)
    r_by = bin_by_tile(roads, lambda r: box(r[0]), pad)
    land = [(i, j) for i, j, g in idx["ground"] if g != 0]
    got, bare = {}, np.zeros((N, N), np.uint8)
    for n, (i, j) in enumerate(sorted(land)):
        c = tile_classes(wc, T, h, i, j, a_by.get((i, j), []), b_by.get((i, j), []), r_by.get((i, j), []))
        got[(i, j)] = c if c.any() else bare
        if n % 2000 == 0:
            log(f"  {n} / {len(land)} tiles ({time.time() - t0:.0f} s)")
    return finish(got, land, t0)


def town_lots(got):
    """bare sand in town (more than TOWN_SHARE of the ground within TOWN_R built on) is an empty lot:
    packed, pale, tyre-worn; out in the desert it stays sand. Worked out from each tile's and its
    neighbours' own cells, so the tiles agree."""
    A, C, R = APRON, N_CELLS, TOWN_R
    built = np.isin(np.arange(len(CLASSES)), [PAVED, LOT, ASPHALT, YARD, PLAZA])
    out, n = {}, 0
    for (i, j), c in got.items():
        if not (c[A:A + C, A:A + C] == SAND).any() or not c.any():
            out[(i, j)] = c
            continue
        big = np.zeros((3 * C, 3 * C), bool)
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                e = got.get((i + di, j + dj))
                if e is not None:
                    big[(dj + 1) * C:(dj + 2) * C, (di + 1) * C:(di + 2) * C] = built[e[A:A + C, A:A + C]]
        s = np.pad(big.astype(np.int32), ((1, 0), (1, 0))).cumsum(0).cumsum(1)
        z0, x0 = np.arange(C, 2 * C) - R, np.arange(C, 2 * C) - R
        z1, x1 = z0 + 2 * R + 1, x0 + 2 * R + 1
        box = s[z1][:, x1] - s[z0][:, x1] - s[z1][:, x0] + s[z0][:, x0]
        town = box > TOWN_SHARE * (2 * R + 1) ** 2
        c = c.copy()
        inner = c[A:A + C, A:A + C]
        m = town & (inner == SAND)
        inner[m] = LOT
        n += int(m.sum())
        out[(i, j)] = c
    return out, n


def finish(got, land, t0):
    """the town's empty lots, the aprons, the files"""
    got, n_lots = town_lots(got)
    log(f"  {n_lots * CELL * CELL / 1e6:.1f} km² of bare sand in town made empty lots ({time.time() - t0:.0f} s)")
    odir = os.path.join(OUT, "cover")
    os.makedirs(odir, exist_ok=True)
    for f in os.listdir(odir):
        os.remove(os.path.join(odir, f))
    # each apron from the neighbour's own cells (where it was worked out): the two agree exactly
    A, C = APRON, N_CELLS
    final = {}
    for (i, j), c in got.items():
        c = c.copy()
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                e = got.get((i + di, j + dj))
                if (di or dj) and e is not None:
                    # this tile's cells [a0, a1) along x (likewise z) are the neighbour's [a0 - di·C, ...)
                    xs = slice(0, A) if di < 0 else slice(A + C, N) if di > 0 else slice(A, A + C)
                    zs = slice(0, A) if dj < 0 else slice(A + C, N) if dj > 0 else slice(A, A + C)
                    ex = slice(xs.start - di * C, xs.stop - di * C)
                    ez = slice(zs.start - dj * C, zs.stop - dj * C)
                    c[zs, xs] = e[ez, ex]
        final[(i, j)] = c
    listed, total, kinds = [], 0, Counter()
    for (i, j), cls in sorted(final.items()):
        if not cls[APRON:-APRON, APRON:-APRON].any():
            continue
        b = encode(i, j, cls)
        with open(os.path.join(odir, f"{i}_{j}.bin"), "wb") as f:
            f.write(b)
        listed.append([i, j, len(b)])
        total += len(b)
        inner = cls[APRON:-APRON, APRON:-APRON]
        for k, v in zip(*np.unique(inner, return_counts=True)):
            kinds[CLASSES[k]] += int(v)
    index = {"version": 1, "n": N, "cell": CELL, "apron": APRON, "classes": CLASSES,
             "note": "built by tools/kuwait/build_cover.py from ESA WorldCover 2021 v200 (© ESA WorldCover project 2021 / "
                     "Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, CC BY 4.0) "
                     "and OpenStreetMap (© OpenStreetMap contributors, ODbL 1.0)",
             "tiles": listed}
    with open(os.path.join(odir, "index.json"), "w") as f:
        json.dump(index, f, separators=(",", ":"))
    km2 = {k: round(v * CELL * CELL / 1e6, 1) for k, v in kinds.most_common()}
    stats = {"tiles": len(listed), "of_land": len(land), "bytes": total, "km2": km2, "seconds": round(time.time() - t0)}
    log(json.dumps(stats, indent=1))
    return stats


def decode(b):
    magic, ver, i, j, n, _ = struct.unpack_from("<IHhhHH", b, 0)
    assert magic == MAGIC and ver == 1
    return i, j, np.frombuffer(zlib.decompress(b[14:]), np.uint8).reshape(n, n)


def check():
    """every file reads back; neighbours agree over their aprons"""
    odir = os.path.join(OUT, "cover")
    idx = json.load(open(os.path.join(odir, "index.json")))
    got = {}
    for i, j, size in idx["tiles"]:
        b = open(os.path.join(odir, f"{i}_{j}.bin"), "rb").read()
        assert len(b) == size, (i, j)
        ii, jj, cls = decode(b)
        assert (ii, jj) == (i, j) and cls.max() < len(CLASSES)
        got[(i, j)] = cls
    bad = 0
    A, C = APRON, N_CELLS
    for (i, j), c in got.items():
        e = got.get((i + 1, j))
        if e is not None and not np.array_equal(c[:, C:C + 2 * A], e[:, 0:2 * A]):
            bad += 1
        s = got.get((i, j + 1))
        if s is not None and not np.array_equal(c[C:C + 2 * A, :], s[0:2 * A, :]):
            bad += 1
    log(f"cover: {len(got)} tiles read back, {bad} edges where neighbours disagree")
    return bad


def main():
    args = sys.argv[1:]
    wc_dir = args[args.index("--wc") + 1] if "--wc" in args else None
    if "--check-only" not in args:
        build(wc_dir)
    if check():
        sys.exit(1)


if __name__ == "__main__":
    main()

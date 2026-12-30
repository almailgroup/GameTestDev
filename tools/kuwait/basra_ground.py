"""Basra's (or Al Khafji's) ground cover (palm groves, fields, marsh, paved town, empty lots), in build_cover.py's own format and rules.

    python3 tools/kuwait/basra_ground.py [khafji]  (after build_basra.py or build_khafji.py; about 3 minutes)

From ESA WorldCover 2021 (only the part over it is read, over HTTP; kept in assets-src/maps/.cache/, git-ignored) and
its OpenStreetMap sources. Adds the new tiles to public/assets/real/cover/ and its index; Kuwait's stay as they are, but
for the strip two cells wide by which a border tile overlaps its new neighbour, copied from the neighbour so the two agree.
"""
import json, os, pickle, sys, urllib.request
import numpy as np
import build_buildings as bb
import build_basra as N0
import build_cover as C
from build_basra import src, wline
from build_streets import OUT, ROAD, log

BOX = (29.95, 30.68, 47.40, 48.20)              # lat0, lat1, lon0, lon1
NPY = os.path.join(C.CACHE, "worldcover_basra.npy")
WC = ((30, 45), (30, 48), (27, 45), (27, 48))   # WorldCover's own tiles
PLACE = "basra"


def at_place(name):
    """work on another neighbour's sources"""
    global BOX, NPY, WC, PLACE
    if name == "khafji":
        BOX, NPY, WC, PLACE = (28.32, 28.58, 48.30, 48.64), os.path.join(C.CACHE, "worldcover_khafji.npy"), ((27, 48),), name
        N0.DIR = os.path.join(os.path.dirname(N0.DIR), name)


class Far:
    """a file over HTTP, read in ranges"""

    def __init__(self, url):
        self.url, self.at, self.got = url, 0, {}

    def seek(self, at):
        self.at = at

    def read(self, n):
        r = urllib.request.Request(self.url, headers={"Range": f"bytes={self.at}-{self.at + n - 1}", "User-Agent": "map-build-tool"})
        self.at += n
        return urllib.request.urlopen(r, timeout=120).read()


def crop():
    if os.path.exists(NPY):
        return np.load(NPY)
    lat0, lat1, lon0, lon1 = BOX
    H, W = round((lat1 - lat0) * C.P), round((lon1 - lon0) * C.P)
    out = np.zeros((H, W), np.uint8)
    for lat, lon in WC:
        f = Far(bb.WC_URL.format(f"N{lat}E{lon:03d}"))
        get = bb._tiff_tags(f)
        iw, ih, tw, th, comp = (get(k)[0] for k in (256, 257, 322, 323, 259))
        try:
            pred = get(317)[0]
        except KeyError:
            pred = 1
        offs, cnts = get(324), get(325)
        r0, c0, n = round((lat + 3 - lat1) * C.P), round((lon0 - lon) * C.P), 0
        for tr in range(max(0, r0) // th, (min(ih, r0 + H) + th - 1) // th):
            for tc in range(max(0, c0) // tw, (min(iw, c0 + W) + tw - 1) // tw):
                k = tr * ((iw + tw - 1) // tw) + tc
                if not cnts[k]:
                    continue
                t = bb._tiff_tile(f, offs[k], cnts[k], tw, th, comp, pred)
                y, x = tr * th - r0, tc * tw - c0
                ya, yb, xa, xb = max(0, y), min(H, y + th, ih - r0), max(0, x), min(W, x + tw, iw - c0)
                if ya < yb and xa < xb:
                    out[ya:yb, xa:xb] = t[ya - y:yb - y, xa - x:xb - x]
                    n += 1
        log(f"  WorldCover N{lat}E{lon}: {n} blocks")
    os.makedirs(C.CACHE, exist_ok=True)
    np.save(NPY, out)
    return out


KIND = {"cemetery": "cemetery", "industrial": "industrial", "depot": "industrial", "harbour": "industrial", "garages": "industrial",
        "construction": "waste", "brownfield": "waste", "landfill": "waste", "quarry": "waste", "farmland": "farm", "farmyard": "farm",
        "farm": "farm", "plant_nursery": "farm", "orchard": "orchard", "forest": "forest", "recreation_ground": "park",
        "grass": "grass", "meadow": "grass", "greenfield": "grass", "grassland": "grass", "village_green": "grass"}


def main():
    C.CROP = BOX
    wc = crop()
    idx, T, h = C.terrain_grid()
    areas = []
    for e in src("areas"):
        t, g = e["t"], e["g"]
        if len(g) < 4 or g[0] != g[-1]:
            continue
        k = "parking" if t.get("amenity") == "parking" else "cemetery" if t.get("amenity") == "grave_yard" else "park" if t.get("leisure") in ("park", "garden") \
            else "pitch" if t.get("leisure") == "pitch" else KIND.get(t.get("landuse"))
        if k:
            areas.append((k, wline(g[:-1])))
    blds = [wline(b["g"]) for b in src("buildings") if len(b["g"]) > 3]
    roads = []
    for r in src("roads"):
        lw, edge, l1, l2, _ = ROAD.get(r["t"]["highway"], (2.5, 0.5, 1, 2, 0))
        roads.append((wline(r["g"]), (l2 * lw + edge) / 2))
    pad = C.APRON * C.CELL + 40
    ab, b2, rb = C.bin_by_tile(areas, lambda a: C.box(a[1]), pad), C.bin_by_tile(blds, C.box, pad), C.bin_by_tile(roads, lambda r: C.box(r[0]), pad)
    odir = os.path.join(OUT, "cover")
    cidx = json.load(open(os.path.join(odir, "index.json")))
    listed = {(i, j): [i, j, s] for i, j, s in cidx["tiles"]}
    # the new tiles: those build_basra.py (or build_khafji.py) added
    with open(os.path.join(C.CACHE, "..", PLACE + ".pickle"), "rb") as f:
        fresh = set(pickle.load(f)["fresh"])
    new = [(i, j) for i, j, g in idx["ground"] if g != 0 and (i, j) in fresh]
    got = {}
    for i, j in new:
        got[(i, j)] = C.tile_classes(wc, T, h, i, j, ab.get((i, j), []), b2.get((i, j), []), rb.get((i, j), []))
    got, lots = C.town_lots(got)
    A, K, N = C.APRON, C.N_CELLS, C.N
    span = lambda d: (slice(0, A) if d < 0 else slice(A + K, N) if d > 0 else slice(A, A + K))
    def lend(c, d, e):
        """tile c's apron towards (di, dj) from the neighbour e's own cells"""
        xs, zs = span(d[0]), span(d[1])
        c[zs, xs] = e[slice(zs.start - d[1] * K, zs.stop - d[1] * K), slice(xs.start - d[0] * K, xs.stop - d[0] * K)]
    final, border = {}, {}
    AROUND = [(a, b) for a in (-1, 0, 1) for b in (-1, 0, 1) if a or b]
    def kept(k):
        if k not in border:
            f = os.path.join(odir, f"{k[0]}_{k[1]}.bin")
            border[k] = [C.decode(open(f, "rb").read())[2].copy(), False] if k in listed and k not in got else None
        return border[k]
    for (i, j), c in got.items():
        c = c.copy()
        for d in AROUND:
            q = (i + d[0], j + d[1])
            if q in got:
                lend(c, d, got[q])
            elif kept(q):
                lend(c, d, kept(q)[0])
                was = kept(q)[0].copy()
                lend(kept(q)[0], (-d[0], -d[1]), got[(i, j)])
                kept(q)[1] = kept(q)[1] or not np.array_equal(was, kept(q)[0])
        final[(i, j)] = c
    n = size = 0
    out = {**{k: v[0] for k, v in border.items() if v and v[1]}, **{k: c for k, c in final.items() if c[A:-A, A:-A].any()}}
    for (i, j), c in sorted(out.items()):
        b = C.encode(i, j, c)
        with open(os.path.join(odir, f"{i}_{j}.bin"), "wb") as f:
            f.write(b)
        listed[(i, j)] = [i, j, len(b)]
        n += 1
        size += len(b)
    cidx["tiles"] = [listed[k] for k in sorted(listed)]
    with open(os.path.join(odir, "index.json"), "w") as f:
        json.dump(cidx, f, separators=(",", ":"))
    log(f"cover: {len(new)} new tiles, {n} files written ({size / 1e6:.1f} MB), {sum(1 for v in border.values() if v and v[1])} of Kuwait's border tiles' edges")


if __name__ == "__main__":
    at_place((sys.argv + ["basra"])[1])
    main()

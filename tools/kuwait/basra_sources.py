"""A neighbour's sources, made small: the raw Overpass answers and SRTM tiles -> assets-src/maps/real/basra/ (or khafji/)

    python3 tools/kuwait/basra_sources.py RAW_DIR HGT_DIR [basra | khafji]

RAW_DIR holds the answers as {name}.json.gz (borders, coast, water, roads-*, bld-*, pt-*, places,
landuse, amenity: the queries are in assets-src/maps/real/README.md), HGT_DIR the skadi heights
({N30E047}.hgt.gz ...). Only what the build reads is kept (© OpenStreetMap contributors, ODbL 1.0);
places marked military are left out altogether (at Khafji the streets and buildings inside them too).
"""
import glob, gzip, json, os, sys, re
import numpy as np
import build_streets as B

DST = os.path.join(B.SRC, "basra")
# the heights' cut-outs: x0, x1, z0, z1, m
HEIGHTS = {"basra": (-44000, 18000, -146000, -66000), "khafji": (34000, 62000, 90000, 118000)}
WAY_TAGS = {"highway", "name", "name:en", "name:ar", "ref", "lanes", "oneway", "bridge", "layer", "tunnel", "covered",
            "junction", "maxspeed", "surface", "area"}
# Al Khafji's Jawhara suburb: its way out to the highway, still tagged as being built, stands finished on satellite pictures
FINISHED = {976736620, 976736635, 976736636}
THROUGH = {"motorway", "motorway_link", "trunk", "trunk_link", "primary", "primary_link", "secondary"}
AREA_TAGS = {"landuse", "leisure", "amenity", "shop", "religion", "aeroway", "name", "name:en"}
BLD_TAGS = {"building", "building:levels", "height", "name", "name:en", "amenity"}


def load(raw, n):
    with gzip.open(os.path.join(raw, n + ".json.gz")) as f:
        return json.load(f)["elements"]


def many(raw, pattern):
    seen = {}
    for f in sorted(glob.glob(os.path.join(raw, pattern + ".json.gz"))):
        for e in load(raw, os.path.basename(f)[:-8]):
            seen[(e["type"], e["id"])] = e
    return [seen[k] for k in sorted(seen)]


def line(g):
    return [[p["lon"], p["lat"]] for p in g if p]


def put(name, data):
    p = os.path.join(DST, name + ".json.gz")
    with open(p, "wb") as f, gzip.GzipFile(filename="", fileobj=f, mode="wb", compresslevel=9, mtime=0) as z:
        z.write(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode())
    print(name, len(data), os.path.getsize(p))


def tags(e, keep):
    # (notes in brackets aren't part of a name)
    return {k: re.sub(r"\s*\([^)]*\)", "", v).replace("orerations", "Operations") if k.startswith("name") else v for k, v in e.get("tags", {}).items() if k in keep}


def main(raw, hgt, place="basra"):
    global DST
    DST = os.path.join(B.SRC, place)
    os.makedirs(DST, exist_ok=True)
    put("borders", [{"id": e["id"], "sea": e["tags"].get("maritime") == "yes", "g": line(e["geometry"])} for e in load(raw, "borders")])
    put("coast", [{"id": e["id"], "nodes": [e["nodes"][0], e["nodes"][-1]], "g": line(e["geometry"])} for e in load(raw, "coast")])
    water = []
    for e in load(raw, "water"):
        t = e["tags"]
        if e["type"] == "relation":
            m = [[x.get("role") or "outer", line(x["geometry"])] for x in e["members"] if x.get("geometry")]
        else:
            m = [["outer", line(e["geometry"])]]
        water.append({"id": e["id"], "t": {k: t[k] for k in ("natural", "water", "waterway", "width", "name", "name:en", "tunnel") if k in t}, "m": m})
    put("water", water)
    put("points", [{"k": e["tags"]["highway"], "n": e["tags"].get("name:en") or e["tags"].get("name"), "at": [e["lon"], e["lat"]]} for e in many(raw, "pt-*")])
    from shapely import STRtree
    from shapely.geometry import LineString, Polygon
    shut = [Polygon(line(e["geometry"])).buffer(0) for n in ("landuse", "amenity") for e in load(raw, n)
            if place != "basra" and (e.get("tags", {}).get("landuse") == "military" or "military" in e.get("tags", {})) and len(e["geometry"]) > 3]
    tree = STRtree(shut)
    def inside(e):
        g = line(e["geometry"]) if e["type"] == "way" else []
        if not shut or len(g) < 2:
            return False
        l = LineString(g)
        return any(l.intersection(shut[int(k)]).length > 0.5 * l.length for k in tree.query(l, predicate="intersects"))
    def civil(e):
        t = e.get("tags", {})
        if e.get("geometry") and inside(e):
            return False
        return t.get("landuse") != "military" and "military" not in t and t.get("aeroway") not in ("aerodrome",)
    put("roads", [{"id": e["id"], "t": {**tags(e, WAY_TAGS), **({"highway": "residential"} if e["id"] in FINISHED else {})}, "g": line(e["geometry"])} for e in many(raw, "roads-*") if e["tags"]["highway"] in THROUGH or not inside(e)])
    areas = {}
    for n in ("landuse", "amenity"):
        for e in load(raw, n):
            if civil(e):
                areas[e["id"]] = {"id": e["id"], "t": tags(e, AREA_TAGS), "g": line(e["geometry"])}
    put("areas", [areas[k] for k in sorted(areas)])
    put("buildings", [{"id": e["id"], "t": tags(e, BLD_TAGS), "g": line(e["geometry"])} for e in many(raw, "bld-*") if civil(e)])
    places = []
    for e in load(raw, "places"):
        t, c = e["tags"], (e if e["type"] == "node" else e.get("center"))
        if not c:
            b = e.get("bounds")
            if not b:
                continue
            c = {"lon": (b["minlon"] + b["maxlon"]) / 2, "lat": (b["minlat"] + b["maxlat"]) / 2}
        places.append({"k": t["place"], "name": t.get("name", ""), "en": t.get("name:en", ""), "ar": t.get("name:ar", ""),
                       "pop": int("0" + "".join(ch for ch in t.get("population", "") if ch.isdigit())), "at": [c["lon"], c["lat"]]})
    put("places", places)
    # the heights: SRTM (3601 x 3601, 1 arc second), averaged over the height grid's cells, 200 m, whole dm
    x0, x1, z0, z1 = HEIGHTS[place]
    gx, gz = np.meshgrid(np.arange(x0, x1 + 1, 200.0), np.arange(z0, z1 + 1, 200.0))
    tiles = {}
    out = np.zeros(gx.shape)
    n = 0
    for dx in (-80, -40, 0, 40, 80):
        for dz in (-80, -40, 0, 40, 80):
            lon, lat = B.LON0 + (gx + dx) / B.M_LON, B.LAT0 - (gz + dz) / B.M_LAT
            ti, tj = np.floor(lat).astype(int), np.floor(lon).astype(int)
            v = np.zeros(gx.shape)
            for a, b in {(int(a), int(b)) for a, b in zip(ti.ravel(), tj.ravel())}:
                if (a, b) not in tiles:
                    with gzip.open(os.path.join(hgt, f"N{a}E{b:03d}.hgt.gz")) as f:
                        tiles[(a, b)] = np.frombuffer(f.read(), ">i2").reshape(3601, 3601).astype(float)
                m = (ti == a) & (tj == b)
                r = np.clip(np.round((a + 1 - lat[m]) * 3600).astype(int), 0, 3600)
                c = np.clip(np.round((lon[m] - b) * 3600).astype(int), 0, 3600)
                v[m] = tiles[(a, b)][r, c]
            out += v
            n += 1
    h = np.round(np.clip(out / n, -5, 200) * 10).astype("<i2")
    with open(os.path.join(DST, "heights.bin.gz"), "wb") as f, gzip.GzipFile(filename="", fileobj=f, mode="wb", mtime=0) as z:
        z.write(np.array([x0, z0, 200, h.shape[1], h.shape[0]], "<i4").tobytes() + h.tobytes())
    print("heights", h.shape, h.min() / 10, h.max() / 10)


if __name__ == "__main__":
    main(*sys.argv[1:4])

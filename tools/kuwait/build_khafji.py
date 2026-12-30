"""Al Khafji, joined to real-size Kuwait: the corner of Saudi Arabia over the Nuwaiseeb crossing, from the border
down to the city's southern edge, as build_basra.py does Basra (its steps are used here).

    python3 tools/kuwait/build_khafji.py            (after build_basra.py; about half a minute)

It adds to what's there and rebuilds nothing of Kuwait's but the few tiles the border runs through.
In: assets-src/maps/real/khafji/, made by basra_sources.py (© OpenStreetMap contributors, ODbL 1.0;
heights: SRTM, NASA, public domain). Out: as build_basra.py's, and in index.json the whole of Kuwait's
border with Saudi Arabia becomes OpenStreetMap's (Natural Earth's was up to 5 km off, and stopped 17 km
short of the sea), with a gap in the wall at the Nuwaiseeb crossing.
"""
import json, os, pickle, struct, time
import numpy as np
from shapely import contains_xy
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import linemerge, polygonize, substring, unary_union
from shapely.prepared import prep
import build_streets as B
import build_basra as N
from build_basra import CELL, GN, GX0, OUT, Q, TILE, log, wline

N.DIR = os.path.join(B.SRC, "khafji")
WEST, EAST, NORTH, SOUTH = 36000.0, 60000.0, 80000.0, 114000.0
M1 = 1311                           # the height grid's rows: down to z 116000
KS = [1320130471, 1320130470, 1320130473, 1320130469, 1320130468, 327552815, 1320130474, 1320130475, 1320130476, 1320130496,
      913907213, 24585365, 24585311, 1320130500, 1320130501]
KS_SEA = [305917652, 327552824]
CITY, POST = (48.4928, 28.4225), (48.4147, 28.5186)
GAP = 110.0                         # half the opening at the crossing, m (the two carriageways lie wide apart)


def lines():
    by = {b["id"]: LineString(wline(b["g"])) for b in N.src("borders")}
    ks = linemerge([by[k] for k in KS])
    assert ks.geom_type == "LineString"
    if ks.coords[0][0] < ks.coords[-1][0]:
        ks = LineString(ks.coords[::-1])        # from the shore, west
    sea = linemerge([by[k] for k in KS_SEA])
    if sea.coords[0][0] > sea.coords[-1][0]:
        sea = LineString(sea.coords[::-1])
    assert Point(ks.coords[0]).distance(Point(sea.coords[0])) < 5
    return ks, sea


def region_of(ks, sea):
    got = [p for p in polygonize(unary_union([box(WEST, NORTH, EAST, SOUTH).boundary, ks, sea])) if p.contains(Point(*map(float, B.world(*CITY))))]
    assert len(got) == 1 and got[0].contains(Point(*map(float, B.world(*POST))))
    return got[0]


def heights(T0, land, chains, old_line):
    """rows added to the grid's south, and the real ground in Khafji: past the line the game had, blended over 1.5 km"""
    from scipy.ndimage import gaussian_filter
    import gzip
    M0 = T0.shape[0]
    h = np.vstack([T0, np.repeat(T0[-1:], M1 - M0, 0)]).astype(float) / 100
    gx = GX0 + np.arange(GN)[None, :] * CELL + np.zeros((M1, 1))
    gz = B.GZ0 + np.arange(M1)[:, None] * CELL + np.zeros((1, GN))
    raw = gzip.open(os.path.join(N.DIR, "heights.bin.gz")).read()
    x0, z0, c, n, m = np.frombuffer(raw[:20], "<i4").tolist()
    s = np.maximum(gaussian_filter(np.maximum(np.frombuffer(raw[20:], "<i2").reshape(m, n) / 10.0, 1), 5), 1)
    real = s[np.clip(((gz - z0) / c).astype(int), 0, m - 1), np.clip(((gx - x0) / c).astype(int), 0, n - 1)]
    # past the old line, south; and in from the west, where nothing's known but the made-up plain
    south = gz - np.interp(gx, [p[0] for p in old_line], [p[1] for p in old_line])
    k = B.sstep(100, 1600, south) * B.sstep(WEST - 2000, WEST + 1500, gx)
    inview = (gx > WEST - 2000) & (gx < EAST + 4000) & (south > 0)
    isl = np.zeros(gx.shape, bool)
    isl[inview] = contains_xy(land, gx[inview], gz[inview])
    keep = B.GM
    B.GM = M1
    dist = B.coast_distance(chains, gx, gz, isl)
    B.GM = keep
    lo = 1.5 + 0.004 * np.clip(dist, 0, 500)
    land_h = lo + B.sstep(150, 1500, dist) * np.maximum(np.maximum(real, 2.2) - lo, 0)
    sea_h = -1.5 - 0.008 * np.minimum(-dist, 500)
    g = np.where(inview, h * (1 - k) + np.where(isl, land_h, sea_h) * k, h)
    g = np.where(inview & ~isl & (g > -1.2), np.minimum(sea_h, -1.2), g)
    g = np.where(inview & isl & (g < 1.4), np.maximum(lo, 1.5), g)
    # (the open sea past the view, in the new rows)
    g = np.where((gx >= EAST + 4000) & (gz > B.GZ0 + (M0 - 1) * CELL), np.minimum(g, -5.5), g)
    T = np.round(g * 100).astype(np.int16)
    same = south <= 0
    assert (T[:M0][same[:M0]] == T0[same[:M0]]).all()
    log(f"  heights: {(T[:M0] != T0).sum()} of the grid's points changed, all over the border; {M1 - M0} rows added")
    return T


def map_shore(region, land):
    """the map screen's land: past Kuwait's border its shore was a rough one"""
    f = os.path.join(OUT, "map.json")
    m = json.load(open(f))
    at = Point(*map(float, B.world(*CITY)))
    k = next(k for k, r in enumerate(m["land"]) if Polygon(list(zip(r[::2], r[1::2]))).contains(at))
    was = Polygon(list(zip(m["land"][k][::2], m["land"][k][1::2]))).buffer(0)
    new = unary_union([was.difference(region), region.intersection(land).simplify(4.0).buffer(1, join_style="mitre")])
    parts = sorted(getattr(new, "geoms", [new]), key=lambda g: -g.area)

    def ring(r, land):
        """(the map fills by winding: land runs one way round, water in it the other)"""
        a = np.round(np.asarray(r.coords)[:-1]).astype(int)
        return (a if (B.shoelace(a[:, 0], a[:, 1]) < 0) == land else a[::-1]).reshape(-1).tolist()
    m["land"][k] = ring(parts[0].exterior, True)
    m["land"] += [ring(g.exterior, True) for g in parts[1:] if g.area > 2000]
    m["holes"] += [ring(r, False) for r in parts[0].interiors if Polygon(r).area > 5000 and region.contains(Polygon(r).representative_point())]
    with open(f, "w") as o:
        json.dump(m, o, separators=(",", ":"), ensure_ascii=False)


def trim_pipes(ks):
    """the pipelines' pieces that the real border leaves in Saudi Arabia (build_infra.py's tiles: the line was rougher then)"""
    d = os.path.join(OUT, "infra")
    idx = json.load(open(os.path.join(d, "index.json")))
    saudi = Polygon(list(ks.coords) + [[-138154, 114000], [44128, 114000]]).buffer(0)
    keep, gone = [], 0
    for t in idx["tiles"]:
        i, j = t[:2]
        if saudi.intersects(box(i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE)):
            f = os.path.join(d, f"{i}_{j}.bin")
            b = open(f, "rb").read()
            head = list(struct.unpack_from("<IHhhHHHHHHH", b))
            at = 32 + head[4] * 10 + head[5] * 18 + head[6] * 10 + head[7] * 14
            end, out = at + head[8] * 12, b""
            for o in range(at, end, 12):
                ax, az, bx, bz = (v / 16 for v in struct.unpack_from("<hhhh", b, o))
                if not saudi.contains(Point(i * TILE + (ax + bx) / 2, j * TILE + (az + bz) / 2)):
                    out += b[o:o + 12]
            n = head[8] - len(out) // 12
            if n:
                gone += n
                if not any(head[4:8]) and not out:
                    os.remove(f)
                    continue
                head[8] -= n
                b = (struct.pack("<IHhhHHHHHHH", *head)).ljust(32, b"\0") + b[32:at] + out + b[end:]
                open(f, "wb").write(b)
                t = [i, j, len(b)]
        keep.append(t)
    if gone:
        idx["tiles"] = keep
        idx["stats"]["pipe pieces"] -= gone
        with open(os.path.join(d, "index.json"), "w") as f:
            json.dump(idx, f, separators=(",", ":"))
    log(f"{gone} pieces of pipeline over the real border taken out")


def build():
    t0 = time.time()
    stats = {}
    index = json.load(open(os.path.join(OUT, "index.json")))
    assert [r["id"] for r in index.get("regions", [])] == ["basra"], "after build_basra.py, once"
    B.GZ0, B.GM = index["terrain"]["z0"], index["terrain"]["m"]
    ks, sea = lines()
    corner = Point(ks.coords[-1])
    was = index["borders"][0]
    k = min(range(len(was)), key=lambda k: Point(was[k]).distance(corner))
    assert Point(was[k]).distance(corner) < 5
    old_line = sorted(p for p in was[:k] if p[1] > 92000)
    old_line = [[-1e6, old_line[0][1]]] + old_line + [[1e6, old_line[-1][1]]]
    r1 = lambda l: [[round(float(x), 1), round(float(z), 1)] for x, z in l]
    line = r1(ks.simplify(1.0).coords)
    border = line + was[k + 1:]
    # Kuwait's outline: the border, and round by the sea
    kuwait = Polygon(border + [[20000, -69000], [20000, -45000], [95000, -45000], [95000, 60000]] + [list(p) for p in sea.coords[::-1]]).buffer(0)
    region = region_of(ks, sea)
    view = box(WEST - 3000, 88000, EAST + 5000, B.GZ0 + (M1 - 1) * CELL)
    land, dry = N.land_shape(view)
    chains = N.shore_of(land, view)
    log(f"the region: {region.area / 1e6:.0f} km2, {region.intersection(land).area / 1e6:.0f} of it land; {len(chains)} shores")
    T0 = np.fromfile(os.path.join(OUT, "terrain.bin"), "<i2").reshape(B.GM, GN)
    T = heights(T0, land, chains, old_line)
    B.GM = M1
    listed = {(t[0], t[1]) for t in index["tiles"]}
    P, L, Kw = prep(region), prep(land), prep(kuwait)
    want = {}
    for i in range(int(WEST // TILE), int(EAST // TILE)):
        for j in range(int(NORTH // TILE), int(SOUTH // TILE)):
            if P.intersects(box(i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE)):
                want[(i, j)] = 1 if L.contains(Point(i * TILE + 500, j * TILE + 500)) else 0
    # (tiles with nothing in them that were the open sea off a shore the game didn't have: made anew)
    had = {(g[0], g[1]): g[2] for g in index["ground"] if (g[0], g[1]) in listed or (g[0], g[1]) not in want or not P.contains(Point(g[0] * TILE + 500, g[1] * TILE + 500))}
    extra = {}
    for i in range(-145, 45):
        for j in range(28, 94):
            if (i, j) not in had and (i, j) not in want and Kw.intersects(box(i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE)):
                extra[(i, j)] = 1
    area = prep(region.buffer(60).union(kuwait.intersection(box(WEST, 90000, EAST, 94000))))
    ways, points = N.load_ways(area)
    log(f"{len(ways)} ways, {len(extra)} tiles more of Kuwait up to its real border ({time.time() - t0:.0f} s)")
    net, pcs, width, y, deg, node, sig = N.build_net(T, ways, points, stats)
    tiles = B.assemble(net, pcs, width, y, deg, node, sig, want, points, N.load_areas(), chains, stats)
    old, rebuilt = {}, []
    for key in sorted(set(want) & set(had)):
        t = tiles.get(key)
        o = N.read_tile(*key) if key in listed else None
        if o:
            old[key] = o
        have = {r["way"] for r in o["roads"]} if o else set()
        new = [r for r in (t["roads"] if t else ()) if r["way"] not in have]
        if new or (t and not o and (t["coast"] or t["areas"])):
            miss = have - {r["way"] for r in t["roads"]}
            rebuilt.append((key, len(new), len(miss)))
            if o:                      # its Kuwaiti part's areas and points as they were
                t["areas"] = o["areas"] + [a for a in t["areas"] if P.contains(Point(a[2][0] / Q, a[3][0] / Q))]
                t["points"] = o["points"] + [p for p in t["points"] if P.contains(Point(p["x"] / Q, p["z"] / Q))]
        else:
            tiles.pop(key, None)
    log("border tiles made anew (tile, new roads, roads no longer there):", rebuilt)
    touched = N.join_tiles(tiles, old, index["tiles"], stats)
    log(f"joined to Kuwait: {stats['joined']} roads; loose at the seam: {stats['loose']}; tiles touched: {sorted(touched)}")
    rows = {(t[0], t[1]): t for t in index["tiles"]}
    total = 0
    for key, t in sorted({**tiles, **touched}.items()):
        if not (t["roads"] or t["points"] or t["areas"] or t["coast"]):
            continue
        b = B.encode_tile(t)
        with open(os.path.join(OUT, "tiles", f"{key[0]}_{key[1]}.bin"), "wb") as f:
            f.write(b)
        rows[key] = [key[0], key[1], len(b), len(t["roads"])]
        total += len(b)
    with open(os.path.join(OUT, "terrain.bin"), "wb") as f:
        f.write(T.astype("<i2").tobytes())
    fresh = {k: v for k, v in want.items() if k not in had}
    ov = open(os.path.join(OUT, "overview.bin"), "rb").read()
    mv = N.merge_overview(ov, N.basra_overview(net, fresh))
    with open(os.path.join(OUT, "overview.bin"), "wb") as f:
        f.write(mv)
    ground = {**had, **extra, **{k: (tiles[k]["ground"] if k in tiles else v) for k, v in fresh.items()}}
    ground.update({k: tiles[k]["ground"] for k in tiles if k in had and k not in listed})
    # where the highway crosses
    pts = [p for w in ways if w["cls"] in ("motorway", "trunk") for h in [LineString(wline(w["lonlat"])).intersection(ks)] if not h.is_empty for p in getattr(h, "geoms", [h])]
    cross = Point(np.mean([p.x for p in pts]), np.mean([p.y for p in pts]))
    log(f"the crossing: {[(round(p.x), round(p.y)) for p in pts]}")
    s = ks.project(cross)
    own = region.exterior.difference(ks.buffer(30)).difference(sea.buffer(30))
    own = linemerge(own) if own.geom_type != "LineString" else own
    shut = [g.simplify(3.0) for g in getattr(own, "geoms", [own]) if g.length > 100]
    first = index["limits"][0]                  # Kuwait's Saudi border as it was
    assert Point(first[-1]).distance(corner) < 150 or Point(first[0]).distance(corner) < 150
    def closed(l):
        """a wall of the region's own, run on to the border it stops just short of (Basra's too): no way round its end"""
        ends = [None, None]
        for q, e in enumerate((l[0], l[-1])):
            on = min((LineString(b) for b in (border, *index["borders"][1:])), key=lambda b: b.distance(Point(e)))
            if 3 < on.distance(Point(e)) < 45:
                p = on.interpolate(on.project(Point(e)))
                ends[q] = [round(p.x, 1), round(p.y, 1)]
        return ([ends[0]] if ends[0] else []) + l + ([ends[1]] if ends[1] else [])
    index.update({
        "tiles": [rows[k] for k in sorted(rows)],
        "ground": [[i, j, g] for (i, j), g in sorted(ground.items())],
        "terrain": {**index["terrain"], "m": M1},
        "borders": [border] + index["borders"][1:],
        "limits": [r1(substring(ks, 0, s - GAP).simplify(1.0).coords), r1(substring(ks, s + GAP, ks.length).simplify(1.0).coords)] + [closed(l) for l in index["limits"][1:] + [r1(g.coords) for g in shut]],
        "regions": index["regions"] + [{"id": "khafji", "name": "Al Khafji", "nameAr": "الخفجي", "crossing": [round(cross.x, 1), round(cross.y, 1)], "ring": r1(Polygon(region.exterior.simplify(3.0)).exterior.coords)}],
    })
    with open(os.path.join(OUT, "index.json"), "w") as f:
        json.dump(index, f, separators=(",", ":"), ensure_ascii=False)
    N.add_to_map(region, dry, view)
    map_shore(region, land)
    trim_pipes(ks)
    log(f"{len(fresh)} new tiles of ground, {len(tiles)} with something in them, {total / 1e6:.2f} MB; overview +{(len(mv) - len(ov)) / 1024:.0f} KB; {time.time() - t0:.0f} s")
    with open(os.path.join(B.ROOT, "assets-src", "maps", ".cache", "khafji.pickle"), "wb") as f:
        pickle.dump({"region": region, "land": land, "chains": chains, "fresh": sorted(set(fresh) | {k for k in tiles if k not in listed})}, f)


if __name__ == "__main__":
    build()

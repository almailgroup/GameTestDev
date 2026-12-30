"""Basra, joined to real-size Kuwait: the same streets, tiles and heights as build_streets.py makes, for
the corner of Iraq over the Abdali-Safwan crossing (Safwan, Az Zubayr, Khor az-Zubayr, Umm Qasr, Basra
city, the Shatt al-Arab down to Abu al-Khaseeb), at the same origin, scale and format.

    python3 tools/kuwait/build_basra.py            (after build_streets.py; about 3 minutes)

It adds to what build_streets.py wrote and never rebuilds it: Kuwait's own tiles stay as they are, byte
for byte, but for the few the border runs through (their Iraqi streets put in; at a tile's edge where a
road used to stop, the road now goes on: that node's an `edge`, not an `end`).

In (assets-src/maps/real/basra/, made by basra_sources.py; © OpenStreetMap contributors, ODbL 1.0;
heights: SRTM, NASA, public domain): borders, coast, water, roads, points, areas, heights.
Out: public/assets/real/tiles/*, index.json (tiles, ground, terrain, borders, limits, regions),
terrain.bin (rows added to its north), overview.bin (Basra's main roads after Kuwait's).

The borders are OpenStreetMap's: Iraq's with Kuwait and with Iran (where it runs down the Shatt
al-Arab). Kuwait's with Saudi Arabia stays Natural Earth's line. index.json's:
  borders   the lines the map draws: [0] Kuwait's, from the Saudi shore round to Umm Qasr, [1] Iraq-Iran
  limits    where the world ends for whoever's in it, as lines: Kuwait's border but for a gap at the
            Abdali-Safwan crossing, the region's own edges in the Iraqi desert, and the Iranian border
  regions   [{id, name, nameAr, ring}]: Basra's outline (metres), where you can go though it isn't Kuwait
"""
import gzip, json, math, os, struct, sys, time
from collections import defaultdict
import numpy as np
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import linemerge, polygonize, unary_union
from shapely.prepared import prep
import build_streets as B
from build_streets import CELL, GN, GX0, GZ1, OUT, Q, TILE, TQ, log

DIR = os.path.join(B.SRC, "basra")
WEST, NORTH, EAST, SOUTH = -42000.0, -140000.0, 14000.0, -62000.0   # the region's box, world m
Z0 = -146000.0                    # the height grid's new north edge
OLD_Z0 = -88000.0
KI = [240480362, 1320130502, 1320130498, 797110101, 1320130484, 1320130495, 1320109743, 916903920, 1320109741]
KI_SEA = [1483313786, 157409971, 797110113]
II = [797110116, 28292258, 440778238, 914440021, 914440020, 914440018, 914440017, 914440008, 914440011, 914440012, 914440014, 914440022]
WIDE = 16.0                       # a river or canal at least this wide (m) is real water, with a shore
GAP = 90.0                        # half the opening at the crossing, m


def src(name):
    with gzip.open(os.path.join(DIR, name + ".json.gz")) as f:
        return json.load(f)


def wline(g):
    a = np.asarray(g, float)
    x, z = B.world(a[:, 0], a[:, 1])
    return np.stack([x, z], 1)


# ---------------------------------------------------------------- the borders and the region

def lines():
    by = {b["id"]: LineString(wline(b["g"])) for b in src("borders")}
    def one(ids):
        """the ways end to end, each turned to go on from the last (a small gap out at sea is bridged)"""
        got = [list(by[k].coords) for k in ids]
        line = got.pop(0)
        d = lambda a, b: math.hypot(a[0] - b[0], a[1] - b[1])
        while got:
            k = min(range(len(got)), key=lambda k: min(d(p, q) for p in (line[0], line[-1]) for q in (got[k][0], got[k][-1])))
            g = got.pop(k)
            gaps = [d(line[-1], g[0]), d(line[-1], g[-1]), d(line[0], g[-1]), d(line[0], g[0])]
            assert min(gaps) < 1500, gaps
            w = gaps.index(min(gaps))
            line = line + g if w == 0 else line + g[::-1] if w == 1 else g + line if w == 2 else g[::-1] + line
        return LineString(line)
    ki, sea, ii = one(KI), one(KI_SEA), one(II)
    for n, l in (("Kuwait-Iraq", ki), ("Khor Abdullah", sea), ("Iraq-Iran", ii)):
        assert l.geom_type == "LineString", (n, l.geom_type)
    return ki, sea, ii


def region_of(ki, sea, ii):
    b = box(WEST, NORTH, EAST, SOUTH)
    parts = [p for p in polygonize(unary_union([b.boundary, ki, sea, ii]))]
    city = Point(*map(float, B.world(47.809, 30.495)))
    got = [p for p in parts if p.contains(city)]
    assert len(got) == 1 and got[0].contains(Point(*map(float, B.world(47.716, 30.116))))
    return got[0]


# ---------------------------------------------------------------- water

def rivers():
    """the rivers' and wide canals' surfaces, one shape (world m)"""
    out = []
    for w in src("water"):
        t = w["t"]
        if t.get("tunnel") or not (t.get("natural") == "water" or t.get("waterway") in ("riverbank", "dock")):
            continue
        if t.get("water") not in ("river", "canal", "tidal_channel", "harbour", None) or (t.get("water") is None and not t.get("waterway")):
            continue
        rings = {"outer": [], "inner": []}
        for role, g in w["m"]:
            if len(g) > 1:
                rings["inner" if role == "inner" else "outer"].append(LineString(wline(g)))
        outer = unary_union(list(polygonize(unary_union(rings["outer"])))) if rings["outer"] else None
        if outer is None or outer.is_empty:
            continue
        if rings["inner"]:
            outer = outer.difference(unary_union(list(polygonize(unary_union(rings["inner"])))))
        out.append(outer.buffer(0))
    u = unary_union(out).buffer(2)
    # only where it's wide: what a walk of WIDE/2 inwards leaves, grown back
    wide = u.buffer(-WIDE / 2).buffer(WIDE / 2 + 8).intersection(u)
    parts = [p for p in getattr(wide, "geoms", [wide]) if p.area > 15000]
    return unary_union(parts)


def land_shape(view):
    """the land inside `view` (a polygon): the sea coast's, less the rivers; and the shore's lines (land on the left)"""
    chains = [wline(c["g"]) for c in src("coast")]
    net = unary_union([view.boundary] + [LineString(c) for c in chains])
    # which side is land: beside each chain's points, the left is land
    vote = defaultdict(float)
    faces = list(polygonize(net))
    from shapely.strtree import STRtree
    tree = STRtree(faces)
    for c in chains:
        for k in range(0, len(c) - 1, 3):
            (x0, z0), (x1, z1) = c[k], c[k + 1]
            L = math.hypot(x1 - x0, z1 - z0)
            if L < 1:
                continue
            mx, mz, dx, dz = (x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / L, (z1 - z0) / L
            # (z runs south: the left of (dx, dz), seen with north up, is (dz, -dx))
            for s in (1, -1):
                p = Point(mx + dz * 1.5 * s, mz - dx * 1.5 * s)
                for f in tree.query(p, predicate="within"):
                    vote[int(f)] += s
    dry = unary_union([f for k, f in enumerate(faces) if vote[k] > 0 or (vote[k] == 0 and f.area > 1e8)])
    land = dry.difference(rivers()).buffer(0)
    land = unary_union([p if not p.interiors else Polygon(p.exterior, [r for r in p.interiors if Polygon(r).area > 3000])
                        for p in getattr(land, "geoms", [land]) if p.area > 1500])
    return land, dry


def shore_of(land, view):
    """its shore as chains of points, land on the left (none along the view's own edges)"""
    out = []
    edge = view.boundary.buffer(1.0)
    for p in getattr(land, "geoms", [land]):
        for r, hole in [(p.exterior, False)] + [(r, True) for r in p.interiors]:
            a = np.asarray(r.coords)
            # land on the left with z south: an outer ring's shoelace (x, z) is negative
            s = B.shoelace(a[:, 0], a[:, 1])
            if (s > 0) != hole:
                a = a[::-1]
            l = LineString(a).simplify(1.0).difference(edge)
            if l.geom_type == "MultiLineString":
                l = linemerge(l)
            for q in getattr(l, "geoms", [l]):
                if q.length > 20:
                    out.append(np.asarray(q.coords))
    return out


# ---------------------------------------------------------------- the heights

def heights(T0, land, chains, region, ki):
    """the height grid with rows added to its north: Kuwait's points as they are, the real ground's (SRTM, smoothed) in Basra"""
    from scipy.ndimage import gaussian_filter, distance_transform_edt
    from PIL import Image, ImageDraw
    add = int((OLD_Z0 - Z0) / CELL)
    M = T0.shape[0] + add
    # the made-up plain carried on north: its last row, levelling off
    old = T0.astype(float) / 100
    h = np.vstack([np.repeat(old[:1], add, 0), old])
    gx = GX0 + np.arange(GN)[None, :] * CELL + np.zeros((M, 1))
    gz = Z0 + np.arange(M)[:, None] * CELL + np.zeros((1, GN))
    raw = gzip.open(os.path.join(DIR, "heights.bin.gz")).read()
    x0, z0, c, n, m = np.frombuffer(raw[:20], "<i4").tolist()
    s = np.frombuffer(raw[20:], "<i2").reshape(m, n) / 10.0
    s = np.where(s < 1, 1, s)
    # (the radar sees roofs and palm crowns: smoothed over the plain, less on Jabal Sanam)
    soft, fine = gaussian_filter(s, 6), gaussian_filter(s, 1.2)
    w = np.clip((fine - soft - 3) / 6, 0, 1) * np.clip((fine - 22) / 14, 0, 1)
    s = soft * (1 - w) + fine * w
    # over the whole grid, its edge values carried out
    ii = np.clip(((gx - x0) / c).astype(int), 0, n - 1)
    jj = np.clip(((gz - z0) / c).astype(int), 0, m - 1)
    real = s[jj, ii]
    real = np.where((gx < x0) | (gx > x0 + (n - 1) * c), gaussian_filter(real, 12), real)
    # how far into Iraq (or past it) a point is: 0 at Kuwait's border
    kw = Polygon(kuwait_ring(ki))
    pic = Image.new("L", (GN, M), 0)
    d = ImageDraw.Draw(pic)
    d.polygon([((x - GX0) / CELL, (z - Z0) / CELL) for x, z in kw.exterior.coords], fill=1)
    out = distance_transform_edt(np.asarray(pic) == 0) * CELL
    # (the grid east of the Shatt's mouth and out in the Gulf stays; Bubiyan is Kuwait's ring's own)
    k = B.sstep(1600, 9000, out)
    north_only = B.sstep(-60000, -66000, gz)
    k = k * north_only
    # land and water as OpenStreetMap has them, in the region's view
    vx0, vz0, vx1, vz1 = WEST - 2000, Z0, EAST + 4000, SOUTH
    pic = Image.new("L", (GN, M), 0)
    d = ImageDraw.Draw(pic)
    px = lambda r: [((x - GX0) / CELL, (z - Z0) / CELL) for x, z in r.coords]
    from shapely import contains_xy
    inview = (gx > vx0) & (gx < vx1) & (gz >= vz0) & (gz < vz1)
    isl = np.zeros(gx.shape, bool)
    isl[inview] = contains_xy(land, gx[inview], gz[inview])
    keep = B.GZ0, B.GM
    B.GZ0, B.GM = Z0, M
    dist = B.coast_distance(chains, gx, gz, isl)
    B.GZ0, B.GM = keep
    # (as build_terrain shapes a shore: 1.5 m at the water, then up to the ground's own height)
    top = np.maximum(real, 2.2)
    lo = 1.5 + 0.004 * np.clip(dist, 0, 500)
    land_h = lo + B.sstep(150, 1500, dist) * np.maximum(top - lo, 0)
    sea_h = -1.5 - 0.008 * np.minimum(-dist, 500)
    new = np.where(inview, np.where(isl, land_h, sea_h), np.maximum(real, 2.2))
    # past the view to the east (Iran's plain and the Gulf's head): the coast isn't known there; the old rows stay as they are
    east = gx >= vx1
    k = np.where(east & (gz >= OLD_Z0), 0, k)
    wet = inview & (~isl) & (out > 1600) & (gz < SOUTH)
    g = h * (1 - k) + np.where(np.isfinite(new), new, h) * k
    # (water is water however near the border the blend is; the grid's own water in Kuwait's rows stays)
    g = np.where(wet & (g > -1.2), np.minimum(sea_h, -1.2), g)
    dry = inview & isl & (out > 1600)
    g = np.where(dry & (g < 1.4), np.maximum(lo, 1.5), g)
    T = np.round(g * 100).astype(np.int16)
    keep = (out <= 1600)
    keep[:add] = False
    T[add:][keep[add:]] = T0[keep[add:]]
    assert (T[add:][keep[add:]] == T0[keep[add:]]).all()
    log(f"  heights: {(T[add:] != T0).sum()} of Kuwait's grid's points changed, all over the border; {int(keep.sum())} kept")
    return T


def kuwait_ring(ki):
    """Kuwait's outline, roughly: its Saudi border (as the index has it), the Iraqi one, and out over the Gulf"""
    a = [tuple(p) for p in ki.coords]
    if a[0][1] > a[-1][1]:
        a = a[::-1]                              # from Umm Qasr's end, west and south
    saudi = [tuple(p) for p in SAUDI]            # from the shore, west
    return a + saudi[::-1] + [(95000, saudi[0][1]), (95000, -45000), (20000, -45000), (8000, -64500)]


# ---------------------------------------------------------------- the roads

def load_ways(area):
    """Basra's ways as load_roads gives Kuwait's: those in `area` (a prepared shape), cut where they leave it for good"""
    ways = []
    for e in src("roads"):
        t, g = e["t"], np.asarray(e["g"], float)
        if len(g) < 2:
            continue
        p = wline(e["g"])
        ok = np.array([area.contains(Point(x, z)) for x, z in p])
        if not ok.any():
            continue
        k = np.flatnonzero(ok)
        a, b = max(0, k[0] - 1), min(len(g), k[-1] + 2)
        if ok.mean() < 0.5 or not ok.all():
            a, b = k[0], k[-1] + 1
        g = g[a:b]
        if len(g) < 2:
            continue
        name = t.get("name")
        ar = B.is_arabic(name)
        ways.append({
            "way": e["id"], "cls": t["highway"], "lonlat": g, "poly": t.get("area") == "yes",
            "name": t.get("name:en") or (name if name and not ar else None), "nameAr": t.get("name:ar") or (name if ar else None),
            **{k: t.get(k) for k in ("ref", "lanes", "oneway", "bridge", "layer", "tunnel", "covered", "junction", "maxspeed", "surface")},
        })
    points = [{"kind": p["k"], "lon": p["at"][0], "lat": p["at"][1], "name": p["n"]} for p in src("points")]
    return ways, points


def build_net(T, ways, points, stats):
    """build_streets.build()'s own steps, over these ways"""
    net = B.build_net(ways, stats)
    B.orient_roundabouts(net, stats)
    B.densify(net)
    cr = B.find_crossings(net)
    cuts = []
    for n, (wa, ka, ta, wb, kb, sb) in enumerate(cr):
        cuts += [(wa, ka, ta, ("x", n)), (wb, kb, sb, ("x", n))]
    got = B.insert_points(net, cuts)
    pairs = [(l[0][0], l[0][1], l[1][0], l[1][1]) for key, l in sorted(got.items(), key=lambda a: a[0][1])]
    B.snap_dead_ends(net, stats)
    B.join_ends(net, stats, {})
    pairs = B.resolve_level_crossings(net, pairs, stats)
    y, *_ = B.lay_heights(net, T, pairs, stats)
    log(f"  heights laid ({len(net.ways)} ways)")
    pcs, node, deg = B.pieces_of(net)
    width0 = np.array([net.ways[w]["width"] for w, i0, i1 in pcs])
    width = width0.copy()
    held = {}
    for _ in range(3):
        hold = {}
        B.find_overlaps(net, pcs, width, y, hold=hold)
        new = {v: h for v, h in hold.items() if h > held.get(v, -1e9) + 0.05}
        if not new:
            break
        for v, h in new.items():
            held[v] = max(held.get(v, -1e9), h)
        y, *_ = B.lay_heights(net, T, pairs, stats, held)
    B.narrow(width, width0, B.find_overlaps(net, pcs, width, y))
    sig = B.mark_signals(net, deg, node, points, stats)
    n_main = len(net.ways)
    y, pcs, width, node, deg = B.add_service(net, B.load_service(ways, stats), T, y, pcs, width, stats)
    B.turning_heads(net, n_main, {}, points, stats)
    return net, pcs, width, y, deg, node, sig


def load_areas():
    out = []
    for e in src("areas"):
        k = B.area_kind(e["t"])
        if not k or k == "military" or len(e["g"]) < 4 or e["g"][0] != e["g"][-1]:
            continue
        out.append((k, e["t"].get("name:en") or e["t"].get("name"), [tuple(p) for p in wline(e["g"][:-1]).tolist()]))
    return out


# ---------------------------------------------------------------- joining

def read_tile(i, j):
    f = os.path.join(OUT, "tiles", f"{i}_{j}.bin")
    return B.decode_tile(open(f, "rb").read()) if os.path.exists(f) else None


def join_tiles(mine, old, index_tiles, stats):
    """Basra's tiles' ids after Kuwait's, and each road that meets the edge of a Kuwait tile that stays joined to the
    piece of the same road over there: both ends become one `edge` node (the kept tile's spot and height)"""
    top = 0
    for i, j, *_ in index_tiles:
        t = old.get((i, j)) or read_tile(i, j)
        old[(i, j)] = t
        top = max([top] + [n["id"] for n in t["nodes"]])
    kept = {k: t for k, t in old.items() if k not in mine}
    ids = {}
    was = {}
    # (a rebuilt border tile's nodes keep the numbers they had)
    for k in mine:
        if k in old:
            for n in old[k]["nodes"]:
                was[(n["x"], n["z"])] = n["id"]
    taken = set()
    def newid(n):
        nonlocal top
        if n["id"] not in ids:
            o = was.get((n["x"], n["z"]))
            if o is not None and o not in taken:
                ids[n["id"]] = o
                taken.add(o)
            else:
                top += 1
                ids[n["id"]] = top
        return ids[n["id"]]
    changed, joined, loose = set(), 0, []
    for (i, j), t in sorted(mine.items()):
        roads = t["roads"]
        nodes = {n["id"]: dict(n) for n in t["nodes"]}
        for n in nodes.values():
            n["id"] = newid(n)
        t["nodes"] = nodes
    for (i, j), t in sorted(mine.items()):
        for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            o = kept.get((i + di, j + dj))
            if not o:
                continue
            edge = lambda n: (n["x"] == (i + (di > 0)) * TQ if di else n["z"] == (j + (dj > 0)) * TQ)
            theirs = {n["id"]: n for n in o["nodes"]}
            offers = []
            for r in o["roads"]:
                for e in ("a", "b"):
                    n = theirs[r[e]]
                    if edge(n) and n["kind"] in ("end", "edge") and n["degree"] <= 2:
                        offers.append((r["way"], r["cls"], n))
            for r in t["roads"]:
                for e in ("a", "b"):
                    n = t["nodes"][r[e]]
                    if n["kind"] not in ("end", "edge") or not edge(n) or n.get("done"):
                        continue
                    best = min(((math.hypot(n["x"] - m["x"], n["z"] - m["z"]) / Q + (0 if w == r["way"] else 3), m)
                                for w, c, m in offers if not m.get("done")), key=lambda a: a[0], default=None)
                    if best is None or best[0] > 9:
                        loose.append((i, j, r["cls"], r["way"], round(n["x"] / Q), round(n["z"] / Q)))
                        continue
                    m = best[1]
                    k = 0 if e == "a" else -1
                    # (theirs may once have been this tile's own number for the spot)
                    r["x"][k], r["z"][k], r["y"][k] = m["x"], m["z"], m["y"]
                    n.update(x=m["x"], z=m["z"], y=m["y"], id=m["id"], kind="edge", degree=2, done=True)
                    if m["kind"] != "edge":
                        m["kind"], m["degree"] = "edge", 2
                        changed.add((i + di, j + dj))
                    m["done"] = True
                    joined += 1
    for t in mine.values():
        for r in t["roads"]:
            r["a"], r["b"] = t["nodes"][r["a"]]["id"], t["nodes"][r["b"]]["id"]
        by = {}
        for n in t["nodes"].values():
            n.pop("done", None)
            by[n["id"]] = n
        t["nodes"] = sorted(by.values(), key=lambda n: n["id"])
    # an edge node of a kept tile whose other side was a tile rebuilt here, and that found nothing there: an end again
    for k, o in kept.items():
        for n in o["nodes"]:
            if n.pop("done", None) or n["kind"] != "edge":
                continue
            for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                q = (k[0] + di, k[1] + dj)
                if q in mine and (n["x"] == (k[0] + (di > 0)) * TQ if di else n["z"] == (k[1] + (dj > 0)) * TQ):
                    n["kind"], n["degree"] = "end", 1
                    changed.add(k)
    stats["joined"], stats["loose"] = joined, loose
    return {k: kept[k] for k in changed}


def basra_overview(net, tiles):
    """encode_overview's records (its header's string count and road count first), to go after Kuwait's"""
    b = B.encode_overview(net, tiles)
    return b


def merge_overview(a, b):
    """two overview files as one: the second's string numbers after the first's"""
    def parts(d):
        _, _, ns, n = struct.unpack_from("<IHHI", d, 0)
        off = 12
        S = []
        for _ in range(ns):
            L = struct.unpack_from("<H", d, off)[0]
            S.append(d[off:off + 2 + L])
            off += 2 + L
        return S, n, d[off:]
    sa, na, ra = parts(a)
    sb, nb, rb = parts(b)
    out, off = bytearray(), 0
    for _ in range(nb):
        c, p, s, ref, k = struct.unpack_from("<BBHHH", rb, off)
        out += struct.pack("<BBHHH", c, p, s + len(sa) if s else 0, ref + len(sa) if ref else 0, k) + rb[off + 8:off + 8 + k * 8]
        off += 8 + k * 8
    assert off == len(rb)
    return struct.pack("<IHHI", B.OMAGIC, 1, len(sa) + len(sb), na + nb) + b"".join(sa) + b"".join(sb) + ra + bytes(out)


SKIP_NAMES = ("الخليج العربي", "القاعدة", "الضباط", "العسكري", "الشرطة")     # (barracks' quarters and the like: not named)


def add_to_map(region, dry, view):
    """map.json: Basra's places after Kuwait's, its rivers cut out of the land, its parks and farms"""
    from build_map import FARM, GREEN_MIN, GREEN_TOL, JUNK, KINDS, PARK
    path = os.path.join(OUT, "map.json")
    m = json.load(open(path, encoding="utf-8"))
    inside = prep(region)
    had = [(p[1], p[5], p[6]) for p in m["places"]]
    fresh = []
    for p in src("places"):
        x, z = (float(v) for v in B.world(*p["at"]))
        kind = p["k"]
        if kind not in KINDS or not inside.contains(Point(x, z)) or not (p["name"] or p["en"]):
            continue
        if any(JUNK.search(v) for v in (p["name"], p["en"]) if v) or any(k in p["name"] for k in SKIP_NAMES):
            continue
        if kind == "city" and p["pop"] < 100000:
            kind = "suburb"
        if any(n == p["name"] and math.hypot(a - x, b - z) < 400 for n, a, b in had):
            continue
        fresh.append([kind, p["name"], p["en"], p["ar"] or (p["name"] if B.is_arabic(p["name"]) else ""), p["pop"], round(x), round(z), 0])
    m["places"] = sorted(m["places"] + fresh, key=lambda p: (p[6], p[5]))
    # the rivers inside the land's outline, as holes in it (each filled over whole: the land's own islands in them are put back as land)
    wet = rivers().intersection(view).simplify(4.0).buffer(0).intersection(dry)
    wet = [p for p in getattr(wet, "geoms", [wet]) if p.area > 60000]
    def ring(r, land):
        """(the map fills by winding: land runs one way round, water in it the other)"""
        a = np.round(np.asarray(r.coords)[:-1]).astype(int)
        return (a if (B.shoelace(a[:, 0], a[:, 1]) < 0) == land else a[::-1]).reshape(-1).tolist()
    for p in wet:
        m["holes"].append(ring(p.exterior, False))
        m["land"] += [ring(r, True) for r in p.interiors if Polygon(r).area > 60000]
    parks, farms = [], []
    for e in src("areas"):
        tags = set(e["t"].items())
        to = parks if tags & PARK else farms if tags & FARM else None
        if to is None or len(e["g"]) < 4 or e["g"][0] != e["g"][-1]:
            continue
        c = wline(e["g"])
        a = abs(B.shoelace(c[:, 0], c[:, 1]))
        if a < GREEN_MIN or not inside.contains(Point(*c[0])):
            continue
        q = np.round(c[B.dp(c, GREEN_TOL)][:-1]).astype(int)
        if len(q) >= 3:
            to.append((a, q.reshape(-1).tolist()))
    # (a few over the border were on Kuwait's map already)
    for k, more in (("parks", parks), ("farms", farms)):
        have = {tuple(r) for r in m[k]}
        m[k] += [r for _, r in sorted(more, key=lambda t: -t[0]) if tuple(r) not in have]
    with open(path, "w", encoding="utf-8") as f:
        json.dump(m, f, ensure_ascii=False, separators=(",", ":"))
    log(f"map: {len(fresh)} places, {len(wet)} waters, {len(parks)} parks, {len(farms)} farms; {os.path.getsize(path) / 1024:.0f} KB")


def gap(ki, cross):
    """Kuwait's Iraqi border but for GAP m each side of where the highway crosses: [line, line]"""
    s = ki.project(cross)
    from shapely.ops import substring
    return [substring(ki, 0, s - GAP), substring(ki, s + GAP, ki.length)]


SAUDI = []


def build():
    t0 = time.time()
    stats = {}
    index = json.load(open(os.path.join(OUT, "index.json")))
    assert "regions" not in index, "Basra is in already: run build_streets.py first (or git checkout public/assets/real)"
    ki, sea, ii = lines()
    # the Saudi part of the line as it was: up to its point nearest the three countries' corner
    first = index["borders"][0]
    corner = Point(ki.coords[0] if ki.coords[0][1] > ki.coords[-1][1] else ki.coords[-1])
    k = min(range(len(first)), key=lambda k: Point(first[k]).distance(corner))
    SAUDI[:] = first[:k]
    log(f"the corner: {k} points of the Saudi border kept, {Point(first[k]).distance(corner):.0f} m off")
    region = region_of(ki, sea, ii)
    log(f"the region: {region.area / 1e6:.0f} km2")
    view = box(WEST - 3000, Z0, EAST + 5000, SOUTH + 2000)
    land, dry = land_shape(view)
    chains = shore_of(land, view)
    log(f"land {land.area / 1e6:.0f} km2, {len(chains)} shores, {sum(LineString(c).length for c in chains) / 1000:.0f} km ({time.time() - t0:.0f} s)")
    T0 = np.fromfile(os.path.join(OUT, "terrain.bin"), "<i2").reshape(B.GM, GN)
    assert B.GZ0 == OLD_Z0 and index["terrain"]["z0"] == OLD_Z0
    T = heights(T0, land, chains, region, ki)
    # from here on the grid is the bigger one
    B.GZ0, B.GM = Z0, T.shape[0]
    # the tiles: the region's, and the far bank of the Shatt
    had = {(g[0], g[1]): g[2] for g in index["ground"]}
    P, bank = prep(region), prep(region.buffer(1400).difference(Polygon(kuwait_ring(ki)).buffer(500)))
    L = prep(land)
    want = {}
    for i in range(int(WEST // TILE) - 2, int(EAST // TILE) + 3):
        for j in range(int(NORTH // TILE) - 2, int(SOUTH // TILE) + 1):
            sq = box(i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE)
            if P.intersects(sq) or (bank.intersects(sq) and ii.distance(sq) < 1400):
                want[(i, j)] = 1 if L.contains(Point(i * TILE + 500, j * TILE + 500)) else 0
    # Kuwait's own country the old line left out, along the border
    kw = prep(Polygon(kuwait_ring(ki)))
    extra = {}
    for i in range(-145, 0):
        for j in range(-82, 32):
            if (i, j) not in had and (i, j) not in want and kw.contains(box(i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE)):
                extra[(i, j)] = 1
    area = prep(region.buffer(60).union(Polygon(kuwait_ring(ki)).intersection(box(WEST, -86000, EAST, -60000))))
    ways, points = load_ways(area)
    log(f"{len(ways)} ways ({time.time() - t0:.0f} s)")
    net, pcs, width, y, deg, node, sig = build_net(T, ways, points, stats)
    log(f"the graph ({time.time() - t0:.0f} s)")
    areas = load_areas()
    tiles = B.assemble(net, pcs, width, y, deg, node, sig, want, points, areas, chains, stats)
    # which of Kuwait's border tiles are made anew: those with Iraqi streets in them they haven't got
    old = {}
    rebuilt = []
    listed = {(t[0], t[1]) for t in index["tiles"]}
    for key in sorted(set(want) & set(had)):
        t = tiles.get(key)
        o = old[key] = read_tile(*key) if key in listed else None
        if o is None:
            old.pop(key)
        have = {r["way"] for r in o["roads"]} if o else set()
        new = [r for r in (t["roads"] if t else ()) if r["way"] not in have and P.contains(Point(r["x"][0] / Q, r["z"][0] / Q))]
        miss = have - {r["way"] for r in (t["roads"] if t else ())}
        if new:
            rebuilt.append((key, len(new), len(miss)))
            if o:                      # its Kuwaiti part's areas and points as they were
                t["areas"] = o["areas"] + [a for a in t["areas"] if P.contains(Point(a[2][0] / Q, a[3][0] / Q))]
                t["points"] = o["points"] + [p for p in t["points"] if P.contains(Point(p["x"] / Q, p["z"] / Q))]
                t["coast"], t["ground"] = o["coast"], o["ground"]
        else:
            tiles.pop(key, None)
    log("Kuwait's border tiles made anew:", rebuilt)
    touched = join_tiles(tiles, old, index["tiles"], stats)
    log(f"joined to Kuwait: {stats['joined']} roads; loose at the seam: {stats['loose']}; tiles touched: {sorted(touched)}")
    # out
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
    mv = merge_overview(ov, basra_overview(net, fresh))
    with open(os.path.join(OUT, "overview.bin"), "wb") as f:
        f.write(mv)
    ground = {**had, **extra, **{k: (tiles[k]["ground"] if k in tiles else v) for k, v in fresh.items()}}
    # where the highway crosses
    hw = [LineString(wline(w["lonlat"])) for w in ways if w["cls"] == "trunk"]
    hits = [h.intersection(ki) for h in hw if h.intersects(ki)]
    pts = [p for h in hits for p in getattr(h, "geoms", [h])]
    safwan = Point(*map(float, B.world(47.716, 30.09)))
    pts = [p for p in pts if p.distance(safwan) < 6000]
    cross = Point(np.mean([p.x for p in pts]), np.mean([p.y for p in pts]))
    log(f"the crossing: {len(pts)} carriageways at {cross.x:.0f}, {cross.y:.0f}")
    r1 = lambda l: [[round(float(x), 1), round(float(z), 1)] for x, z in l]
    a = list(ki.coords)
    if a[0][1] < a[-1][1]:
        a = a[::-1]                             # south first, as the Saudi part runs
    reg = Polygon(region.exterior.simplify(3.0))
    # the region's own edges: where its outline isn't Kuwait's border, nor open sea
    own = region.exterior.difference(ki.buffer(30))
    if own.geom_type != "LineString":
        own = linemerge(own)
    shut = list(getattr(own, "geoms", [own]))
    iran = [LineString(g.simplify(3.0)) for g in shut if g.length > 100]
    lims = [SAUDI + a[:1]] + [list(g.coords) for g in gap(LineString(a), cross)] + [list(g.coords) for g in iran]
    near = ii.intersection(view)
    near = max(getattr(near, "geoms", [near]), key=lambda g: g.length)
    index.update({
        "tiles": [rows[k] for k in sorted(rows)],
        "ground": [[i, j, g] for (i, j), g in sorted(ground.items())],
        "terrain": {"x0": GX0, "z0": Z0, "cell": CELL, "n": GN, "m": int(T.shape[0])},
        "borders": [r1(SAUDI + a), r1(near.coords)],
        "limits": [r1(l) for l in lims],
        "regions": [{"id": "basra", "name": "Basra", "nameAr": "البصرة", "crossing": [round(cross.x, 1), round(cross.y, 1)], "ring": r1(reg.exterior.coords)}],
    })
    with open(os.path.join(OUT, "index.json"), "w") as f:
        json.dump(index, f, separators=(",", ":"), ensure_ascii=False)
    add_to_map(region, dry, view)
    log(f"{len(fresh)} new tiles of ground, {len(tiles)} with something in them, {total / 1e6:.1f} MB; overview +{(len(mv) - len(ov)) / 1024:.0f} KB; {time.time() - t0:.0f} s")
    with open(os.path.join(B.ROOT, "assets-src", "maps", ".cache", "build_basra_stats.json"), "w") as f:
        json.dump(stats, f, indent=1, default=float)
    from pickle import dump
    dump({"region": region, "land": land, "chains": chains, "fresh": sorted(fresh)}, open(os.path.join(B.ROOT, "assets-src", "maps", ".cache", "basra.pickle"), "wb"))


if __name__ == "__main__":
    build()

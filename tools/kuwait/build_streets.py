"""Real-size Kuwait: every street in Kuwait, as the 1 km tiles the game streams.

    python3 tools/kuwait/build_streets.py --check     (about 3 minutes; needs numpy and Pillow)

--check reads every tile back and checks the whole country (pieces end at their nodes, edge nodes
agree across tiles, no junction part-way along a piece, every crossing at least CLEAR apart, the
overlaps left, connectivity, roundabouts, grades, sizes); --check-only does just that.

In (assets-src/maps/real/, all OpenStreetMap: © OpenStreetMap contributors, ODbL 1.0):
  hotosm_kwt_roads_osm_gpkg.zip  the roads (GeoPackage, unpacked once into assets-src/maps/.cache/)
  osm-waytags.json.gz            the tags the export lacks (tunnel, junction, ref, maxspeed), by way id
  osm-coast.json.gz              natural=coastline (land on the left)
  osm-landuse.json.gz            land use, parks, mosques, schools, fuel stations, parking, malls …
  assets-src/maps/borders.json   Natural Earth's countries (whose land is whose; the land borders)

Out (public/assets/real/; the formats are in src/world/real/tiles.ts):
  tiles/{i}_{j}.bin   every 1 km tile with roads, points, areas or coast (tile (i, j) holds x in
                      [i·1000, (i+1)·1000), z likewise; world metres from Safat Square, x east,
                      z south: src/world/real/geo.ts)
  index.json          RealIndex (src/world/real/types.ts): the tiles, every tile's ground (empty
                      desert and the sea near the shore too), the height grid, the land borders
  terrain.bin         the height grid: int16 cm, CELL m, row by row (height_at is the sampler)
  overview.bin        motorways to tertiary streets (and their links), simplified, for the map
The tool's stats go to assets-src/maps/.cache/build_streets_stats.json.

The roads. Kept: motorway, trunk, primary, secondary, tertiary, unclassified, residential,
living_street and the *_link classes, and (stage two, add_service) the paved service roads on the
ground: car parks' aisles, driveways, alleys, back lanes; everything else (track, footway, path,
steps, pedestrian, construction, proposed …) is left out (the stats say how many km of each).
  - The service roads are put in once the streets are finished, without moving them: joined where
    OSM joins them, where one crosses a street on the ground, or stops on one; their heights the
    ground's, eased to the streets'. A service way joining a street part-way along a piece doesn't
    split it: the service piece's end only abuts the street there (the game cuts it away under the
    street's asphalt). One too steep, or crossing a street less than CLEAR over or under it, is left
    out. They have no traffic, signals or lamps.
  - Width, kerb to kerb: lanes x lane width + both edges (ROAD). Lanes from `lanes` if tagged, else the
    class's default one-way / two-way (a dual carriageway is two one-way ways):
        class            lane   edges  lanes 1-way / 2-way   speed km/h
        motorway         3.65   1.5    3 / 6                 120
        trunk            3.65   1.5    3 / 4                 100
        primary          3.5    1.0    3 / 4                  80
        secondary        3.5    1.0    2 / 2                  60
        tertiary         3.25   0.75   2 / 2                  50
        unclassified     3.25   0.5    1 / 2                  50
        residential      3.5    0.5    1 / 2 (two-way untagged: 7.5 m in all)   45
        living_street    3.0    0.5    1 / 2                  20
        service          2.5    0.5    1 / 2                  20
        motorway_link    3.65   1.5    2 / 2                  60
        trunk_link       3.65   1.5    1 / 2                  60
        primary, secondary, tertiary_link  as their road, 1 / 2  40
    Carriageways drawn closer together than their widths allow (not at a junction) are narrowed to fit,
    to no less than NARROW of their width.
  - One-way: oneway=yes/1/true; -1/reverse (the points reversed); motorways, motorway links and
    roundabouts implied. Roundabout: junction=roundabout/circular, or a small round closed one-way
    loop; its points run anticlockwise seen from above (north up; in x east, z south that's a
    negative shoelace) - OSM's already all do. Speed: maxspeed (km/h), else the class's.
  - The graph: OSM ways that meet share a vertex (exactly the same coordinates); every way is cut at
    every vertex where another way (or itself) meets it, where it ends, where its structure changes,
    and where it crosses a tile's edge (the exact crossing point, an `edge` node with one id on both
    sides, degree 2; where the tile beyond isn't Kuwait's, an `end`). Node ids are numbered once for
    the whole country. Kinds: `end` (a dead end), `roundabout` (a roundabout's entry or exit),
    `junction` (the rest, ways running on into each other too). A dead end that stops on another
    road's carriageway (same layer) is joined to it. So is one that stops just short of one (JOIN_FAR,
    JOIN_MAIN), unless a building or a lot's wall stands between: the map often leaves a street or a
    drive's last few metres out (join_ends). Drives that touch no street are led on further
    (LOOSE_FAR), and left out where there's none to lead them to (loose_service). A street's real end
    has a turning circle where there's room for one (turning_heads).
  - Nodes keep their ids from the tiles there already, new ones counted on after them (keep_ids), so
    only the tiles that changed are written anew.
  - Traffic lights: a traffic_signals point on a junction lights it; one on a road within SIG_ALONG m
    before a junction lights that junction; one on no kept road, the nearest junction within SIG_NEAR;
    then the other junction vertices of the same crossing (dual carriageways: within SIG_CLUSTER along
    the roads, where every road there is one of the lit junction's or a one-way carriageway).
  - Points: street lamps, crossings, bus stops (name), speed cameras, motorway junctions (the exit's
    name), turning circles, stop and give-way signs, in the tile they're in.

The heights (y, m above the sea; int16 cm in the files).
  - The ground: terrain.bin, made up to look like Kuwait (the survey's shape in build_kuwait.py at real
    size, but not its heights, whose flat test playground and coastal step don't scale): a plain
    rising ~2.4 m a km inland (Kuwait City 5-15 m, the far south-west ~280-300 m), the Jal Az-Zor
    escarpment along Kuwait Bay's north shore (the Mutla ridge, ~120-140 m), the low Ahmadi ridge,
    soft dunes; the sea shelving to a few metres in Kuwait Bay and round Bubiyan, 10-30 m in the Gulf;
    land and sea from OSM's coastline. Roads on the ground lie on it (height_at, never below MIN_ROAD),
    every DENSE m, eased where it's steeper than GRADE (a sag filled).
  - Bridges (bridge=*, or layer > 0) are decks DECK m per layer over the ground, underpasses
    (tunnel=*, or layer < 0) DECK m per layer under it; the roads joined to them ramp up or down at no
    more than GRADE (the ramps run back along the joined pieces). A piece's `bridge` / `tunnel` says
    what it is: a ramp that isn't one is on an embankment or in a cutting.
  - Every pair of pieces that cross in plan without sharing a node is found (the crossing point is a
    vertex of both) and must be CLEAR apart. Where not (a ramp reaching the crossing, a deck over a road
    that's itself raised), the upper road (the higher layer; a bridge) is raised there to DECK over the
    lower (or, where the upper one is on the ground over an underpass, the underpass dug deeper) and it's
    all laid again, until every crossing is clear. Where that can't be done at GRADE (a road mapped to
    climb over one road and dive under another a few dozen metres on), the ramps round that crossing
    may be steeper (STEEPER). Two roads crossing on one level without a shared node (a missing
    junction, or a missing bridge tag; OSM's Kuwait has none today): where one is a motorway or trunk
    (or their link) the higher class gets a short bridge there, otherwise they're joined.
  - A slip road that starts to climb while still beside the road it leaves (within TAPER of where
    they part, carriageways overlapping): that road rides up with it until they part.

The coast: the coastline cut into the tiles (land on the left), ground per tile (0 sea, 1 land, 2 the
coast runs through it). Kuwait's tiles: its land (Natural Earth says whose land is whose, the land it
leaves out along the shore is the nearest country's; the islands are Kuwait's), the sea within
NEAR_SEA tiles of it, and the tiles Kuwait's roads run through (the causeways). Areas: land use and
the places listed in area_kind, clipped to the tiles (Sutherland-Hodgman).

ODbL: the tiles are a database derived from OpenStreetMap, © OpenStreetMap contributors, under the
Open Database License 1.0 (https://opendatacommons.org/licenses/odbl/1-0/); the game must credit
"© OpenStreetMap contributors".
"""
import gzip, json, math, os, sqlite3, struct, sys, zipfile, io, re, time, heapq
from collections import Counter, defaultdict
from types import SimpleNamespace
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SRC = os.path.join(ROOT, "assets-src", "maps", "real")
OUT = os.path.join(ROOT, "public", "assets", "real")

LAT0, LON0 = 29.3727, 47.9758
M_LON, M_LAT = 97078.75140714366, 110600.0
TILE = 1000
Q = 64                      # coordinates are kept as integers of 1/64 m
TQ = TILE * Q

KEEP = ["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street",
        "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link", "service"]
CLS = {c: k for k, c in enumerate(KEEP)}
RANK = {"motorway": 9, "trunk": 8, "motorway_link": 7, "trunk_link": 6, "primary": 5, "primary_link": 4,
        "secondary": 3, "secondary_link": 3, "tertiary": 2, "tertiary_link": 2, "unclassified": 1,
        "residential": 1, "living_street": 0, "service": -1}
POINT_KINDS = ["street_lamp", "crossing", "bus_stop", "speed_camera", "motorway_junction", "turning_circle", "stop", "give_way"]


def log(*a):
    print(*a, flush=True)


def wkb_geoms(blob):
    """GeoPackage geometry -> (type, [arrays of (lon, lat)])"""
    flags = blob[3]
    env = (flags >> 1) & 7
    w = memoryview(blob)[8 + [0, 32, 48, 48, 64][env]:]
    out = []

    def rd(off):
        bo = "<" if w[off] == 1 else ">"
        t = struct.unpack_from(bo + "I", w, off + 1)[0] % 1000
        off += 5
        if t == 1:
            out.append(np.frombuffer(w[off:off + 16], bo + "f8").reshape(1, 2))
            return off + 16, t
        if t == 2:
            n = struct.unpack_from(bo + "I", w, off)[0]
            out.append(np.frombuffer(w[off + 4:off + 4 + 16 * n], bo + "f8").reshape(n, 2))
            return off + 4 + 16 * n, t
        if t == 3:
            nr = struct.unpack_from(bo + "I", w, off)[0]
            off += 4
            for r in range(nr):
                n = struct.unpack_from(bo + "I", w, off)[0]
                if r == 0:
                    out.append(np.frombuffer(w[off + 4:off + 4 + 16 * n], bo + "f8").reshape(n, 2))
                off += 4 + 16 * n
            return off, t
        if t in (4, 5, 6):
            n = struct.unpack_from(bo + "I", w, off)[0]
            off += 4
            for _ in range(n):
                off, _t = rd(off)
            return off, t
        raise ValueError(f"wkb type {t}")
    _, t = rd(0)
    return t, out


def to_q(lon, lat):
    """lon, lat (arrays) -> integer world coordinates, 1/64 m"""
    x = np.round((np.asarray(lon) - LON0) * M_LON * Q).astype(np.int64)
    z = np.round(-(np.asarray(lat) - LAT0) * M_LAT * Q).astype(np.int64)
    return x, z


def load_json_gz(name):
    return json.load(gzip.open(os.path.join(SRC, name)))["elements"]


def open_gpkg():
    """roads.gpkg from the zip, unpacked once into a cache beside it (git-ignored)"""
    cache = os.path.join(ROOT, "assets-src", "maps", ".cache")
    os.makedirs(cache, exist_ok=True)
    path = os.path.join(cache, "roads.gpkg")
    z = os.path.join(SRC, "hotosm_kwt_roads_osm_gpkg.zip")
    if not os.path.exists(path) or os.path.getmtime(path) < os.path.getmtime(z):
        with zipfile.ZipFile(z) as zf:
            name = [n for n in zf.namelist() if n.endswith(".gpkg")][0]
            with zf.open(name) as f, open(path + ".tmp", "wb") as o:
                o.write(f.read())
        os.replace(path + ".tmp", path)
    return sqlite3.connect(path)


def is_arabic(s):
    return bool(s) and any("\u0600" <= ch <= "\u06ff" for ch in s)


def load_roads():
    """every feature of the export: road ways (all classes) and road points"""
    db = open_gpkg()
    tags = {e["id"]: e["tags"] for e in load_json_gz("osm-waytags.json.gz")}
    ways, points = [], []
    for g, oid, name, name_en, name_ar, hw, lanes, oneway, bridge, layer, surface in db.execute(
            "select geom, id, name, name_en, name_ar, highway, lanes, oneway, bridge, layer, surface from roads"):
        if g is None:
            continue
        t, geoms = wkb_geoms(g)
        if t == 1:
            if hw in POINT_KINDS or hw == "traffic_signals":
                lon, lat = geoms[0][0]
                points.append({"kind": hw, "lon": lon, "lat": lat, "name": name_en or name})
            continue
        typ, _, num = oid.partition("/")
        wid = int(num) if typ == "way" else 0
        wt = tags.get(wid, {})
        for k in range(len(geoms)):
            ways.append({
                "way": wid, "cls": hw, "lonlat": geoms[k], "poly": t == 3,
                "name": name_en or (name if name and not is_arabic(name) else None) or wt.get("name:en"),
                "nameAr": name_ar or (name if is_arabic(name) else None) or wt.get("name:ar"),
                "ref": wt.get("ref"), "lanes": lanes or wt.get("lanes"), "oneway": oneway or wt.get("oneway"),
                "bridge": bridge or wt.get("bridge"), "layer": layer or wt.get("layer"),
                "tunnel": wt.get("tunnel"), "covered": wt.get("covered"), "junction": wt.get("junction"),
                "maxspeed": wt.get("maxspeed"), "surface": surface,
            })
    return ways, points


# ---------------------------------------------------------------- the road graph

class Net:
    """The kept roads as ways over shared vertices (integer 1/64 m coordinates).

    vx, vz: vertex coordinates; ways[k]["v"]: its vertex ids in order; ways[k]["st"]: per edge, the
    structure (0 ground, 1 bridge, -1 underpass). OSM vertices with the same coordinates are one vertex
    (that's how OSM ways meet); points added later (densifying, crossings) are vertices of their own."""

    def __init__(self):
        self.vx, self.vz = [], []
        self.hash = {}
        self.ways = []
        self.keep = set()           # vertices that mustn't be simplified away

    def vertex(self, x, z, shared=True):
        if shared:
            k = (x, z)
            v = self.hash.get(k)
            if v is not None:
                return v
            v = self.hash[k] = len(self.vx)
        else:
            v = len(self.vx)
        self.vx.append(x)
        self.vz.append(z)
        return v


# lane width (m), edge allowance (m, both edges together), default lanes (one-way, two-way), speed (km/h)
ROAD = {
    "motorway":       (3.65, 1.5, 3, 6, 120),
    "trunk":          (3.65, 1.5, 3, 4, 100),
    "primary":        (3.5, 1.0, 3, 4, 80),
    "secondary":      (3.5, 1.0, 2, 2, 60),
    "tertiary":       (3.25, 0.75, 2, 2, 50),
    "unclassified":   (3.25, 0.5, 1, 2, 50),
    "residential":    (3.5, 0.5, 1, 2, 45),
    "living_street":  (3.0, 0.5, 1, 2, 20),
    "motorway_link":  (3.65, 1.5, 2, 2, 60),
    "trunk_link":     (3.65, 1.5, 1, 2, 60),
    "primary_link":   (3.5, 1.0, 1, 2, 40),
    "secondary_link": (3.5, 1.0, 1, 2, 40),
    "tertiary_link":  (3.25, 0.75, 1, 2, 40),
    "service":        (2.5, 0.5, 1, 2, 20),
}


def num(s):
    if s is None:
        return None
    m = re.match(r"\s*(-?\d+(?:\.\d+)?)", str(s))
    return float(m.group(1)) if m else None


def attrs(w):
    """a kept way's road attributes (see ROAD)"""
    cls = w["cls"]
    lw, edge, l1, l2, v = ROAD[cls]
    ow = (w["oneway"] or "").lower()
    rb = (w["junction"] or "") in ("roundabout", "circular")
    oneway = ow in ("yes", "1", "true", "-1", "reverse") or (ow != "no" and (cls in ("motorway", "motorway_link") or rb))
    lanes = num(w["lanes"])
    lanes = int(lanes) if lanes and 1 <= lanes <= 12 else None
    tagged = lanes is not None
    if lanes is None:
        lanes = l1 if oneway else l2
    width = lanes * lw + edge
    if cls == "residential" and not tagged and not oneway:
        width = 7.5
    sp = num(w["maxspeed"])
    if sp and "mph" in str(w["maxspeed"]):
        sp *= 1.609
    speed = (sp if sp and 5 <= sp <= 140 else v) / 3.6
    layer = int(num(w["layer"]) or 0)
    layer = max(-5, min(5, layer))
    br = (w["bridge"] or "no") not in ("no",)
    tu = (w["tunnel"] or "no") not in ("no",)
    st = 1 if br or (layer > 0 and not tu) else (-1 if tu or layer < 0 else 0)
    if st == 1:
        layer = max(1, layer)
    elif st == -1:
        layer = min(-1, layer)
    return {"oneway": oneway, "rev": ow in ("-1", "reverse"), "rb": rb, "lanes": lanes, "width": round(width, 2),
            "speed": speed, "layer": layer, "st": st}


def shoelace(xs, zs):
    xs = np.asarray(xs, float)
    zs = np.asarray(zs, float)
    return 0.5 * float(np.sum(xs * np.roll(zs, -1) - np.roll(xs, -1) * zs))


def build_net(ways, stats):
    """the kept ways as a Net; counts what's left out into stats"""
    net = Net()
    skipped, kept_km, seen = Counter(), Counter(), {}
    dups = 0
    for w in ways:
        x, z = to_q(w["lonlat"][:, 0], w["lonlat"][:, 1])
        km = float(np.hypot(np.diff(x), np.diff(z)).sum()) / Q / 1000
        if w["cls"] not in CLS or w["cls"] == "service":
            if w["cls"] != "service":
                skipped[w["cls"]] += km
            continue
        keep = np.ones(len(x), bool)
        keep[1:] = (np.diff(x) != 0) | (np.diff(z) != 0)
        x, z = x[keep], z[keep]
        if len(x) < 2:
            continue
        a = attrs(w)
        if a["rev"]:
            x, z = x[::-1], z[::-1]
        closed = x[0] == x[-1] and z[0] == z[-1] and len(x) > 3
        if not a["rb"] and closed and a["oneway"] and not a["rev"]:
            ext = max(x.max() - x.min(), z.max() - z.min()) / Q
            per = float(np.hypot(np.diff(x), np.diff(z)).sum()) / Q
            area = abs(shoelace(x, z)) / Q / Q
            if ext <= 200 and area / per ** 2 >= 0.06:
                a["rb"] = True
        # exact duplicates (the same points either way round): keep the first
        key = (tuple(x.tolist()), tuple(z.tolist()))
        rkey = (tuple(x[::-1].tolist()), tuple(z[::-1].tolist()))
        k = min(key, rkey)
        if k in seen:
            dups += 1
            stats["dup_km"] = stats.get("dup_km", 0) + km
            continue
        seen[k] = len(net.ways)
        kept_km[w["cls"]] += km
        vids = [net.vertex(int(x[i]), int(z[i])) for i in range(len(x))]
        net.ways.append({**a, "way": w["way"], "cls": w["cls"], "name": w["name"], "nameAr": w["nameAr"],
                         "ref": w["ref"], "v": vids, "st_way": a["st"], "closed": closed})
    stats["kept_km"] = dict(kept_km)
    stats["skipped_km"] = dict(skipped)
    stats["duplicates"] = dups
    for wy in net.ways:
        wy["st"] = [wy["st_way"]] * (len(wy["v"]) - 1)
    return net


def orient_roundabouts(net, stats):
    """roundabouts turn anticlockwise seen from above (x east, z south: a negative shoelace in x, z)"""
    vx, vz = net.vx, net.vz
    rbs = [k for k, w in enumerate(net.ways) if w["rb"]]
    # chain the roundabout ways that run on from one another into rings
    starts = defaultdict(list)
    for k in rbs:
        starts[net.ways[k]["v"][0]].append(k)
    done, rings, flipped = set(), 0, 0
    for k in rbs:
        if k in done:
            continue
        chain, cur = [k], k
        done.add(k)
        while True:
            end = net.ways[cur]["v"][-1]
            if end == net.ways[k]["v"][0]:
                break
            nxt = [m for m in starts.get(end, []) if m not in done]
            if not nxt:
                chain = None
                break
            cur = nxt[0]
            done.add(cur)
            chain.append(cur)
        if not chain:
            continue
        pts = [v for m in chain for v in net.ways[m]["v"][:-1]]
        rings += 1
        if shoelace([vx[v] for v in pts], [vz[v] for v in pts]) > 0:
            flipped += 1
            for m in chain:
                net.ways[m]["v"].reverse()
                net.ways[m]["st"].reverse()
    stats["roundabout_rings"] = rings
    stats["roundabout_rings_reversed"] = flipped
    stats["roundabout_ways"] = len(rbs)


DENSE = 25.0                # m: the longest edge after densifying (heights follow the ground between)


def densify(net, ways=None):
    step = DENSE * Q
    for w in net.ways if ways is None else ways:
        v, st = w["v"], w["st"]
        nv, nst = [v[0]], []
        for k in range(len(v) - 1):
            a, b = v[k], v[k + 1]
            x0, z0, x1, z1 = net.vx[a], net.vz[a], net.vx[b], net.vz[b]
            n = int(math.ceil(math.hypot(x1 - x0, z1 - z0) / step))
            for s in range(1, n):
                t = s / n
                nv.append(net.vertex(int(round(x0 + (x1 - x0) * t)), int(round(z0 + (z1 - z0) * t)), shared=False))
                nst.append(st[k])
            nv.append(b)
            nst.append(st[k])
        w["v"], w["st"] = nv, nst


def edge_arrays(net):
    """every edge: way, index in the way, u, v"""
    W, K, U, V = [], [], [], []
    for wi, w in enumerate(net.ways):
        v = w["v"]
        n = len(v) - 1
        W.append(np.full(n, wi, np.int64))
        K.append(np.arange(n, dtype=np.int64))
        U.append(np.asarray(v[:-1], np.int64))
        V.append(np.asarray(v[1:], np.int64))
    return np.concatenate(W), np.concatenate(K), np.concatenate(U), np.concatenate(V)


def near_pairs(x0, z0, x1, z1, pad, cell):
    """pairs (i < j) of segments whose boxes (grown by pad) share a grid cell"""
    lo_x = np.floor((np.minimum(x0, x1) - pad) / cell).astype(np.int64)
    hi_x = np.floor((np.maximum(x0, x1) + pad) / cell).astype(np.int64)
    lo_z = np.floor((np.minimum(z0, z1) - pad) / cell).astype(np.int64)
    hi_z = np.floor((np.maximum(z0, z1) + pad) / cell).astype(np.int64)
    nx = hi_x - lo_x + 1
    nz = hi_z - lo_z + 1
    cnt = nx * nz
    idx = np.repeat(np.arange(len(x0)), cnt)
    off = np.arange(cnt.sum()) - np.repeat(np.cumsum(cnt) - cnt, cnt)
    cx = lo_x[idx] + off % nx[idx]
    cz = lo_z[idx] + off // nx[idx]
    key = (cx + (1 << 20)) * (1 << 21) + (cz + (1 << 20))
    o = np.argsort(key, kind="stable")
    key, idx = key[o], idx[o]
    # pairs inside each cell
    starts = np.flatnonzero(np.r_[True, key[1:] != key[:-1]])
    sizes = np.diff(np.r_[starts, len(key)])
    I, J = [], []
    for s in range(2, sizes.max() + 1 if len(sizes) else 2):
        sel = starts[sizes == s]
        if not len(sel):
            continue
        for a in range(s):
            for b in range(a + 1, s):
                I.append(idx[sel + a])
                J.append(idx[sel + b])
    if not I:
        return np.zeros(0, np.int64), np.zeros(0, np.int64)
    I, J = np.concatenate(I), np.concatenate(J)
    lo, hi = np.minimum(I, J), np.maximum(I, J)
    pk = np.unique(lo * len(x0) + hi)
    return pk // len(x0), pk % len(x0)


def seg_cross(ax0, az0, ax1, az1, bx0, bz0, bx1, bz1):
    """proper crossings of segment pairs: (mask, t along a, s along b); touching ends count (t or s in [0, 1])"""
    dax, daz = ax1 - ax0, az1 - az0
    dbx, dbz = bx1 - bx0, bz1 - bz0
    den = dax * dbz - daz * dbx
    ex, ez = bx0 - ax0, bz0 - az0
    with np.errstate(divide="ignore", invalid="ignore"):
        t = (ex * dbz - ez * dbx) / den
        s = (ex * daz - ez * dax) / den
    m = (den != 0) & (t >= 0) & (t <= 1) & (s >= 0) & (s <= 1)
    return m, t, s


# ---------------------------------------------------------------- land, sea and the height grid

# the region the height grid and the land/sea picture cover, world m (Kuwait and its islands, with a margin)
GX0, GZ0, GX1, GZ1 = -144000.0, -88000.0, 88000.0, 100000.0
CELL = 200.0                                  # the height grid's cell
GN, GM = int((GX1 - GX0) / CELL) + 1, int((GZ1 - GZ0) / CELL) + 1
PXM = 50.0                                    # the land/sea picture's pixel, m
PW, PH = int((GX1 - GX0) / PXM), int((GZ1 - GZ0) / PXM)


def world(lon, lat):
    return (np.asarray(lon, float) - LON0) * M_LON, -(np.asarray(lat, float) - LAT0) * M_LAT


def load_coast(stats):
    """the coastline as chains of world points (land on the left), and the mainland's chain"""
    els = load_json_gz("osm-coast.json.gz")
    by_start = {e["nodes"][0]: e for e in els if e["nodes"][0] != e["nodes"][-1]}
    ends = {e["nodes"][-1] for e in by_start.values()}
    chains = []
    for e in els:
        if e["nodes"][0] == e["nodes"][-1]:
            chains.append([(g["lon"], g["lat"]) for g in e["geometry"]])
    used = set()
    for s, e in by_start.items():
        if s in ends:
            continue
        pts = []
        while True:
            used.add(e["id"])
            pts.extend((g["lon"], g["lat"]) for g in (e["geometry"] if not pts else e["geometry"][1:]))
            e = by_start.get(e["nodes"][-1])
            if e is None or e["id"] in used:
                break
        chains.append(pts)
    # the rest: open ways that chain into closed rings
    for s, e in by_start.items():
        if e["id"] in used:
            continue
        pts, start = [], s
        while e is not None and e["id"] not in used:
            used.add(e["id"])
            pts.extend((g["lon"], g["lat"]) for g in (e["geometry"] if not pts else e["geometry"][1:]))
            e = by_start.get(e["nodes"][-1])
        chains.append(pts)
    out = []
    for c in chains:
        a = np.asarray(c, float)
        x, z = world(a[:, 0], a[:, 1])
        out.append(np.stack([x, z], 1))
    closed = [c for c in out if np.allclose(c[0], c[-1])]
    opened = [c for c in out if not np.allclose(c[0], c[-1])]
    stats["coast_rings"] = len(closed)
    stats["coast_open_chains"] = len(opened)
    stats["coast_km"] = round(sum(float(np.hypot(*np.diff(c, axis=0).T).sum()) for c in out) / 1000, 1)
    return closed, opened


def to_px(p):
    return [((x - GX0) / PXM, (z - GZ0) / PXM) for x, z in p]


def land_picture(closed, opened, islands_only=False):
    """land (True) and sea at PXM m: the mainland's coast closed round the land side far inland, then
    the islands (rings whose land is inside: anticlockwise seen from above, i.e. a negative x/z shoelace)"""
    from PIL import Image, ImageDraw
    im = Image.new("L", (PW, PH), 0)
    d = ImageDraw.Draw(im)
    for c in ([] if islands_only else opened):
        # land is on the left: the chain runs north from Saudi Arabia to Iraq; close it round the west
        far = 400000.0
        ring = list(map(tuple, c)) + [(c[-1][0], -far), (-far, -far), (-far, far), (c[0][0], far)]
        d.polygon(to_px(ring), fill=1)
    holes = []
    for c in sorted(closed, key=lambda c: -abs(shoelace(c[:, 0], c[:, 1]))):
        if shoelace(c[:, 0], c[:, 1]) < 0:
            d.polygon(to_px(c), fill=1)
        else:
            holes.append(c)
    for c in holes:
        d.polygon(to_px(c), fill=0)
    return np.asarray(im, np.uint8).astype(bool)


def country_picture():
    """1 Kuwait (Natural Earth's outline), 2 abroad (Iraq, Saudi Arabia, Iran), 0 neither, at PXM m"""
    from PIL import Image, ImageDraw
    b = json.load(open(os.path.join(ROOT, "assets-src", "maps", "borders.json")))
    im = Image.new("L", (PW, PH), 0)
    d = ImageDraw.Draw(im)
    for iso, val in (("IRN", 2), ("SAU", 2), ("IRQ", 2), ("KWT", 1)):
        for poly in b[iso]:
            for k, ring in enumerate(poly):
                a = np.asarray(ring, float)
                x, z = world(a[:, 0], a[:, 1])
                d.polygon(to_px(zip(x, z)), fill=val if k == 0 else 0)
    return np.asarray(im, np.uint8), b


def chamfer(seed, cell, iters):
    """distance (m) from the seed cells, by repeated 3x3 relaxation (good to a few %)"""
    d = np.where(seed, 0.0, 1e12)
    r2 = math.sqrt(2) * cell
    for _ in range(iters):
        p = np.pad(d, 1, constant_values=1e12)
        n = np.minimum.reduce([
            p[1:-1, 1:-1], p[:-2, 1:-1] + cell, p[2:, 1:-1] + cell, p[1:-1, :-2] + cell, p[1:-1, 2:] + cell,
            p[:-2, :-2] + r2, p[:-2, 2:] + r2, p[2:, :-2] + r2, p[2:, 2:] + r2])
        if np.array_equal(n, d):
            break
        d = n
    return d


def blur(a, passes):
    for _ in range(passes):
        p = np.pad(a, 1, mode="edge")
        a = (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:] + 4 * p[1:-1, 1:-1]) / 8
    return a


def sstep(a, b, t):
    k = np.clip((t - a) / (b - a), 0, 1)
    return k * k * (3 - 2 * k)


def coast_distance(chains, gx, gz, land_at, reach=4000.0):
    """signed distance (m, + on land) from the grid's points to the coastline, exact within `reach`"""
    pts = []
    for c in chains:
        for k in range(len(c) - 1):
            (x0, z0), (x1, z1) = c[k], c[k + 1]
            n = max(1, int(math.ceil(math.hypot(x1 - x0, z1 - z0) / 20)))
            t = np.arange(n) / n
            pts.append(np.stack([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t], 1))
    pts = np.concatenate(pts)
    best = np.full(gx.shape, reach)
    B = 1000.0
    key = np.floor(pts[:, 0] / B).astype(np.int64) * 100000 + np.floor(pts[:, 1] / B).astype(np.int64)
    order = np.argsort(key)
    key, pts = key[order], pts[order]
    starts = np.flatnonzero(np.r_[True, key[1:] != key[:-1]])
    for s, e in zip(starts, np.r_[starts[1:], len(key)]):
        p = pts[s:e]
        bx, bz = p[:, 0].min(), p[:, 1].min()
        c0 = max(0, int((bx - reach - GX0) / CELL)); c1 = min(GN, int((bx + B + reach - GX0) / CELL) + 2)
        r0 = max(0, int((bz - reach - GZ0) / CELL)); r1 = min(GM, int((bz + B + reach - GZ0) / CELL) + 2)
        if c0 >= c1 or r0 >= r1:
            continue
        sx, sz = gx[r0:r1, c0:c1], gz[r0:r1, c0:c1]
        dd = np.full(sx.shape, np.inf)
        for q in range(0, len(p), 64):
            pp = p[q:q + 64]
            dd = np.minimum(dd, np.sqrt((sx[..., None] - pp[:, 0]) ** 2 + (sz[..., None] - pp[:, 1]) ** 2).min(-1))
        best[r0:r1, c0:c1] = np.minimum(best[r0:r1, c0:c1], dd)
    return np.where(land_at, best, -best)


def polyline_dist(px, pz, line, ext):
    """signed distance (m; + to the right going along, seen from above) from points to a polyline [(x, z)] carried on
    straight for `ext` m past both ends, and how far along (m, from its real start; < 0 or > its length
    out on the extensions); and the polyline's length"""
    line = np.asarray(line, float)
    a = line[0] - (line[1] - line[0]) / np.hypot(*(line[1] - line[0])) * ext
    b = line[-1] + (line[-1] - line[-2]) / np.hypot(*(line[-1] - line[-2])) * ext
    line = np.vstack([a, line, b])
    L = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))] - ext
    best = np.full(px.shape, np.inf)
    sd = np.zeros(px.shape)
    along = np.zeros(px.shape)
    for k in range(len(line) - 1):
        (x0, z0), (x1, z1) = line[k], line[k + 1]
        dx, dz = x1 - x0, z1 - z0
        t = np.clip(((px - x0) * dx + (pz - z0) * dz) / (dx * dx + dz * dz), 0, 1)
        d = np.hypot(px - x0 - t * dx, pz - z0 - t * dz)
        side = np.sign(dx * (pz - z0) - dz * (px - x0))
        m = d < best
        best = np.where(m, d, best)
        sd = np.where(m, d * np.where(side == 0, 1, side), sd)
        along = np.where(m, L[k] + t * (L[k + 1] - L[k]), along)
    return sd, along, L[-1] - 2 * ext


def ll_line(pts):
    return [tuple(float(v) for v in world(lon, lat)) for lat, lon in pts]


def noise2(x, z):
    def h(i, j):
        v = np.sin(i * 127.1 + j * 311.7) * 43758.5453
        return v - np.floor(v)
    i, j = np.floor(x), np.floor(z)
    fx, fz = x - i, z - j
    u, v = fx * fx * (3 - 2 * fx), fz * fz * (3 - 2 * fz)
    a, b, c, d = h(i, j), h(i + 1, j), h(i, j + 1), h(i + 1, j + 1)
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v


def build_terrain(land, chains, stats):
    """the coarse height grid, m (GM rows of GN points from GX0, GZ0, every CELL m)

    Kuwait is a plain tilting up from the Gulf to the south-west (the survey's shape, build_kuwait.py,
    at real size): about 2.4 m a km inland, so Kuwait City is at 5-15 m, the 6th Ring Road at ~40 m,
    Sulaibiya ~60 m and the far south-west ~280 m; with the Jal Az-Zor escarpment along the north
    shore of Kuwait Bay (the Mutla ridge, ~140 m, facing the bay), the low Ahmadi ridge (~110 m)
    and soft dunes. Out at sea it shelves to a few metres in Kuwait Bay and 10-30 m in the Gulf."""
    gx = GX0 + np.arange(GN)[None, :] * CELL + np.zeros((GM, 1))
    gz = GZ0 + np.arange(GM)[:, None] * CELL + np.zeros((1, GN))
    # land at the grid's points (the picture's pixel under each)
    pc = np.clip(((gx - GX0) / PXM).astype(int), 0, PW - 1)
    pr = np.clip(((gz - GZ0) / PXM).astype(int), 0, PH - 1)
    land_at = land[pr, pc]
    d = coast_distance(chains, gx, gz, land_at)
    # the regional distance inland (km), on a 1 km grid, smoothed
    K = int(1000 / PXM)
    lk = land[:PH // K * K, :PW // K * K].reshape(PH // K, K, PW // K, K).mean((1, 3)) > 0.5
    dk = blur(chamfer(~lk, 1000.0, 400), 24) / 1000
    dsk = blur(chamfer(lk, 1000.0, 400), 24) / 1000
    fr = np.clip((gz - GZ0) / 1000 - 0.5, 0, dk.shape[0] - 1.001)
    fc = np.clip((gx - GX0) / 1000 - 0.5, 0, dk.shape[1] - 1.001)
    r, c = fr.astype(int), fc.astype(int)
    tr, tc = fr - r, fc - c
    def up1k(a):
        return (a[r, c] * (1 - tc) + a[r, c + 1] * tc) * (1 - tr) + (a[r + 1, c] * (1 - tc) + a[r + 1, c + 1] * tc) * tr
    D, Ds = up1k(dk), up1k(dsk)
    inland = 2.4 * D
    # Jal Az-Zor: the escarpment's crest, west to east (the bay to its right), and its height there
    crest = ll_line([(29.360, 47.560), (29.395, 47.640), (29.435, 47.700), (29.480, 47.780), (29.515, 47.860), (29.545, 47.940)])
    sd, al, L = polyline_dist(gx, gz, crest, 20000)
    # sd < 0: the plateau, north-west of the crest; sd > 0: the scarp, down to the bay
    f = np.clip(al / L, 0, 1)
    H = (118 - 70 * f) * sstep(-15000, 4000, al) * sstep(L + 15000, L - 4000, al)
    ridge = H * np.where(sd < 0, np.exp(sd / 9000), sstep(-3600, 0, -sd))
    # the Ahmadi ridge, north to south
    ah = ll_line([(29.170, 48.070), (29.080, 48.075), (28.980, 48.060), (28.900, 48.040)])
    sa, aa, La = polyline_dist(gx, gz, ah, 20000)
    ahmadi = 75 * np.exp(-(sa / 4200) ** 2) * sstep(-12000, 6000, aa) * sstep(La + 12000, La - 6000, aa)
    dunes = 6 * (0.55 * noise2(gx / 3100, gz / 2300) + 0.3 * noise2(gx / 1400 + 5, gz / 1100 + 9)
                 + 0.15 * noise2(gx / 600 + 17, gz / 520 + 3) - 0.5) * sstep(2000, 8000, d)
    up = blur(inland + ridge + ahmadi, 2) + dunes
    land_h = 1.5 + 0.008 * np.minimum(np.maximum(d, 0), 500) + sstep(150, 2500, d) * up
    # the sea floor: shallow in Kuwait Bay and round Bubiyan, deeper out in the Gulf
    bay_x, bay_z = world(47.95, 29.45)
    bay = np.exp(-(((gx - bay_x) / 16000) ** 2 + ((gz - bay_z) / 11000) ** 2))
    north = sstep(-50000, -62000, gz)
    deep = 28 - 22 * np.maximum(bay, north)
    off = np.maximum(-d, Ds * 1000)              # m out to sea (the near shore exactly, then the regional)
    sea_h = -1.5 - 0.006 * np.minimum(off, 500) - deep * (1 - np.exp(-off / 9000))
    h = np.where(d >= 0, land_h, sea_h)
    h = np.clip(h, -60, 320)
    stats["terrain"] = {"n": GN, "m": GM, "min": round(float(h.min()), 1), "max": round(float(h.max()), 1)}
    return h, land_at, d


def height_at(T, x, z):
    """the bare ground's height (m) from the height grid T (cm, int16, GM x GN): bilinear between its
    points, clamped at its edges. tiles.ts TerrainGrid.heightAt is the same, step for step."""
    fx = np.clip((np.asarray(x, float) - GX0) / CELL, 0, GN - 1)
    fz = np.clip((np.asarray(z, float) - GZ0) / CELL, 0, GM - 1)
    c = np.minimum(np.floor(fx).astype(np.int64), GN - 2)
    r = np.minimum(np.floor(fz).astype(np.int64), GM - 2)
    tx, tz = fx - c, fz - r
    flat = T.reshape(-1)
    h00 = flat[r * GN + c] / 100
    h10 = flat[r * GN + c + 1] / 100
    h01 = flat[(r + 1) * GN + c] / 100
    h11 = flat[(r + 1) * GN + c + 1] / 100
    return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz


# ---------------------------------------------------------------- heights: the ground, bridges and underpasses

DECK = 6.75           # m: a deck over the road it crosses (5.5 m clearance + the deck), per layer
CLEAR = 5.0           # m: the least surface-to-surface separation where two roads cross
GRADE = 0.06          # the steepest ramp
MIN_ROAD = 1.2        # m: no road lower than this above the sea (a causeway on its embankment)
STEEPER = [0.09, 0.12, 0.15]   # the ramps allowed where GRADE can't clear a crossing, in turn
STEEP_REACH = 250.0   # m: how far round such a crossing

# a cable-stayed navigation span lifts its deck over the shipping channel (the OSM ways are tagged as
# one flat bridge): the deck's road surface at s m along the causeway from the pylon is at least
#   deck - drop(x), x = how far s is beyond the crest; drop: a vertical curve `curve` m long, then `grade`
# (src/world/real/causeway.ts has the same numbers, and the pylon, stays and piers: change both together)
NAV_SPANS = [
    {"name": "Sheikh Jaber Al-Ahmad Al-Sabah Causeway", "ways": (687403816, 687403818),
     "lat": 29.4341441, "lon": 47.9638029, "dir": (-0.6212, 0.7837),
     "deck": 30.0, "crest": (-20.0, 190.0), "curve": 300.0, "grade": 0.04},
]


def nav_span_floors(net):
    """{vertex: the least road height} along the navigation spans' ways"""
    out = {}
    for sp in NAV_SPANS:
        px, pz = world(sp["lon"], sp["lat"])
        ux, uz = sp["dir"]
        for w in net.ways:
            if w["way"] not in sp["ways"]:
                continue
            for v in w["v"]:
                s = (net.vx[v] / Q - px) * ux + (net.vz[v] / Q - pz) * uz
                x = max(0.0, sp["crest"][0] - s, s - sp["crest"][1])
                L, g = sp["curve"], sp["grade"]
                h = sp["deck"] - (g * x * x / (2 * L) if x < L else g * L / 2 + g * (x - L))
                if h > 0:
                    out[v] = max(out.get(v, -1e9), h)
    return out


class Graph:
    """the ways' edges as adjacency lists (for spreading the ramps along the roads)"""

    def __init__(self, net):
        W, K, U, V = edge_arrays(net)
        vx, vz = np.asarray(net.vx, float), np.asarray(net.vz, float)
        L = np.hypot(vx[U] - vx[V], vz[U] - vz[V]) / Q
        a = np.concatenate([U, V])
        b = np.concatenate([V, U])
        l = np.concatenate([L, L])
        o = np.argsort(a, kind="stable")
        self.nbr, self.len = b[o], l[o]
        self.eu, self.ev, self.el = U, V, L
        self.gr = np.full(len(self.nbr), GRADE)     # the steepest ramp along each (directed) edge
        self.start = np.searchsorted(a[o], np.arange(len(vx) + 1))

    def steepen(self, verts, reach, grade):
        """let ramps be as steep as `grade` within `reach` m (along the roads) of these vertices"""
        dist = {int(v): 0.0 for v in verts}
        heap = [(0.0, int(v)) for v in verts]
        while heap:
            d, u = heapq.heappop(heap)
            if d > dist[u]:
                continue
            for k in range(self.start[u], self.start[u + 1]):
                self.gr[k] = max(self.gr[k], grade)
                w = int(self.nbr[k])
                nd = d + self.len[k]
                if nd <= reach and nd < dist.get(w, 1e18):
                    dist[w] = nd
                    heapq.heappush(heap, (nd, w))
        # both directions of every edge touched
        return len(dist)

    def envelope(self, y, seeds, up):
        """y raised (up) to max over seeds s of (seeds[s] - grade * distance along the roads), or
        lowered (not up) to min over s of (seeds[s] + grade * distance); in place"""
        sign = 1.0 if up else -1.0
        heap = []
        for v, val in seeds.items():
            if sign * (val - y[v]) > 0:
                y[v] = val
            heap.append((-sign * y[v], v))
        heapq.heapify(heap)
        nbr, ln, st, gr = self.nbr, self.len, self.start, self.gr
        while heap:
            key, u = heapq.heappop(heap)
            val = -sign * key
            if sign * (val - y[u]) < -1e-9:
                continue
            for k in range(st[u], st[u + 1]):
                w = int(nbr[k])
                nv = val - sign * gr[k] * ln[k]
                if sign * (nv - y[w]) > 1e-4:
                    y[w] = nv
                    heapq.heappush(heap, (-sign * nv, w))


def solve_heights(net, base, floors, ceils, graph):
    """y at every vertex: the ground, eased to no steeper than GRADE where it's steeper (a sag filled);
    raised to the decks (floors: absolute heights) with ramps at GRADE, then lowered to the underpasses
    (ceils) the same way"""
    y = base.copy()
    U, V = graph.eu, graph.ev
    steep = np.abs(base[U] - base[V]) > GRADE * graph.el - 1e-9
    seeds = {int(v): float(base[v]) for v in np.unique(np.where(base[U] > base[V], U, V)[steep])}
    for v, h in floors.items():
        seeds[v] = max(seeds.get(v, -1e9), h)
    graph.envelope(y, seeds, True)
    graph.envelope(y, dict(ceils), False)
    return y


def find_crossings(net):
    """edge pairs that cross in plan without sharing a vertex: (way a, edge a, t, way b, edge b, s)"""
    W, K, U, V = edge_arrays(net)
    vx, vz = np.asarray(net.vx, float), np.asarray(net.vz, float)
    I, J = near_pairs(vx[U], vz[U], vx[V], vz[V], 0, 50 * Q)
    share = (U[I] == U[J]) | (U[I] == V[J]) | (V[I] == U[J]) | (V[I] == V[J])
    I, J = I[~share], J[~share]
    m, t, s = seg_cross(vx[U[I]], vz[U[I]], vx[V[I]], vz[V[I]], vx[U[J]], vz[U[J]], vx[V[J]], vz[V[J]])
    I, J, t, s = I[m], J[m], t[m], s[m]
    return [(int(W[a]), int(K[a]), float(ta), int(W[b]), int(K[b]), float(sb)) for a, b, ta, sb in zip(I, J, t, s)]


def insert_points(net, cuts):
    """put new vertices into ways: cuts = [(way, edge, t, key)] -> {key: vertex}; points of the same
    key share one position (the first cut's)"""
    pos, out = {}, {}
    per = defaultdict(list)
    for w, k, t, key in cuts:
        per[w].append((k, t, key))
        if key not in pos:
            v = net.ways[w]["v"]
            a, b = v[k], v[k + 1]
            pos[key] = (int(round(net.vx[a] + (net.vx[b] - net.vx[a]) * t)), int(round(net.vz[a] + (net.vz[b] - net.vz[a]) * t)))
    for w, lst in per.items():
        way = net.ways[w]
        v, st = way["v"], way["st"]
        lst.sort(key=lambda a: (a[0], a[1]), reverse=True)
        for k, t, key in lst:
            x, z = pos[key]
            same = [u for u in (v[k], v[k + 1]) if (net.vx[u], net.vz[u]) == (x, z)]
            if same:
                nv = same[0]
            else:
                nv = net.vertex(x, z, shared=False)
                v.insert(k + 1, nv)
                st.insert(k + 1, st[k])
            net.keep.add(nv)
            out.setdefault(key, []).append((w, nv))
    return out


def edge_at(way, v):
    """the index of an edge of the way that touches vertex v"""
    k = way["v"].index(v)
    return min(k, len(way["v"]) - 2)


GRADE_SEPARATE = {"motorway", "trunk", "motorway_link", "trunk_link"}


def resolve_level_crossings(net, pairs, stats):
    """crossings of two roads on one level (OSM has neither a shared node nor a bridge or tunnel tag):
    where one is a motorway or trunk (or their link), the higher class gets a bridge there (a short
    deck, ramps either side); otherwise the two meet (a junction is made). -> the crossings left"""
    left, bridged, joined = [], 0, 0
    for wa, va, wb, vb in pairs:
        A, Bw = net.ways[wa], net.ways[wb]
        if A["layer"] != Bw["layer"] or A["st"][edge_at(A, va)] or Bw["st"][edge_at(Bw, vb)]:
            left.append((wa, va, wb, vb))
            continue
        if A["cls"] in GRADE_SEPARATE or Bw["cls"] in GRADE_SEPARATE:
            (wu, vu, wl) = (wa, va, wb) if (RANK[A["cls"]], -wa) >= (RANK[Bw["cls"]], -wb) else (wb, vb, wa)
            U = net.ways[wu]
            half = net.ways[wl]["width"] / 2 + 5
            k0 = U["v"].index(vu)
            for step in (1, -1):
                d, k = 0.0, k0
                while 0 <= k + step < len(U["v"]) and d < half:
                    e = k if step == 1 else k - 1
                    U["st"][e] = 1
                    a, b = U["v"][k], U["v"][k + step]
                    d += math.hypot(net.vx[a] - net.vx[b], net.vz[a] - net.vz[b]) / Q
                    k += step
            bridged += 1
            left.append((wa, va, wb, vb))
        else:
            Bw["v"][Bw["v"].index(vb)] = va
            joined += 1
    stats["level_crossings"] = {"bridged": bridged, "joined": joined}
    return left


def lay_heights(net, T, pairs, stats, extra=None):
    """every vertex's height. pairs: the crossings, [(way a, vertex a, way b, vertex b)] at one point.

    The ground's height under the road (never below MIN_ROAD); bridge decks DECK per layer above it and
    underpasses DECK per layer below, with ramps at GRADE along the roads joined to them. Then every
    crossing is checked: where the upper road isn't CLEAR over the lower one (ramps that reach a
    crossing, decks over a road that's itself raised...), the bridge is raised (or the underpass dug
    deeper) and it's all laid again, until every crossing is clear."""
    vx, vz = np.asarray(net.vx, float) / Q, np.asarray(net.vz, float) / Q
    ground = height_at(T, vx, vz)
    base = np.maximum(ground, MIN_ROAD)
    floors, ceils = {}, {}
    for w in net.ways:
        L = w["layer"]
        for k, s in enumerate(w["st"]):
            if s == 1:
                for v in (w["v"][k], w["v"][k + 1]):
                    floors[v] = max(floors.get(v, -1e9), base[v] + DECK * max(1, L))
            elif s == -1:
                for v in (w["v"][k], w["v"][k + 1]):
                    ceils[v] = min(ceils.get(v, 1e9), base[v] + DECK * min(-1, L))
    for v, h in list((extra or {}).items()) + list(nav_span_floors(net).items()):
        floors[v] = max(floors.get(v, -1e9), h)
    graph = Graph(net)
    rec = {"crossings": len(pairs)}
    order = []
    for wa, va, wb, vb in pairs:
        A, Bw = net.ways[wa], net.ways[wb]
        la, lb = A["layer"], Bw["layer"]
        if la != lb:
            up = (wa, va, wb, vb) if la > lb else (wb, vb, wa, va)
        else:
            up = (wa, va, wb, vb) if (RANK[A["cls"]], -wa) >= (RANK[Bw["cls"]], -wb) else (wb, vb, wa, va)
        order.append(up)
    passes = []
    steeper = []
    floors0, ceils0 = dict(floors), dict(ceils)
    for rnd, grade in enumerate([GRADE] + STEEPER):
        if rnd:
            # what can't be cleared at GRADE (a road that climbs over one road and dives under another
            # within a few dozen metres, as mapped): steeper ramps round those crossings only
            stuck = [(vu, vl) for wu, vu, wl, vl in order if y[vu] - y[vl] < CLEAR]
            if not stuck:
                break
            steeper.append({"grade": grade, "crossings": len(stuck),
                            "vertices": graph.steepen([v for p in stuck for v in p], STEEP_REACH, grade)})
            floors, ceils = dict(floors0), dict(ceils0)
        for it in range(12):
            y = solve_heights(net, base, floors, ceils, graph)
            fixes = 0
            low_sep = 0
            for wu, vu, wl, vl in order:
                sep = y[vu] - y[vl]
                if sep >= CLEAR:
                    continue
                low_sep += 1
                U, Lw = net.ways[wu], net.ways[wl]
                need = DECK + GRADE * (Lw["width"] / 2 + 2)
                if U["st"][edge_at(U, vu)] == 1 or Lw["st"][edge_at(Lw, vl)] != -1:
                    floors[vu] = max(floors.get(vu, -1e9), y[vl] + need)
                else:
                    ceils[vl] = min(ceils.get(vl, 1e9), y[vu] - need)
                fixes += 1
            if rnd == 0 and it == 0:
                rec["clear_from_tags"] = len(pairs) - low_sep
            passes.append(fixes)
            if not fixes:
                break
    rec["raised_per_pass"] = passes
    rec["steeper_ramps"] = steeper
    rec["unresolved"] = sum(1 for wu, vu, wl, vl in order if y[vu] - y[vl] < CLEAR)
    stats["heights"] = rec
    return y, ground, base, order


def seg_dist(ax0, az0, ax1, az1, bx0, bz0, bx1, bz1):
    """the least distance between segment pairs (not crossing ones), and the parameters of the closest points"""
    def pt_seg(px, pz, x0, z0, x1, z1):
        dx, dz = x1 - x0, z1 - z0
        L2 = dx * dx + dz * dz
        with np.errstate(divide="ignore", invalid="ignore"):
            t = np.where(L2 > 0, ((px - x0) * dx + (pz - z0) * dz) / L2, 0)
        t = np.clip(t, 0, 1)
        return np.hypot(px - x0 - t * dx, pz - z0 - t * dz), t
    d1, t1 = pt_seg(ax0, az0, bx0, bz0, bx1, bz1)
    d2, t2 = pt_seg(ax1, az1, bx0, bz0, bx1, bz1)
    d3, t3 = pt_seg(bx0, bz0, ax0, az0, ax1, az1)
    d4, t4 = pt_seg(bx1, bz1, ax0, az0, ax1, az1)
    D = np.stack([d1, d2, d3, d4])
    k = D.argmin(0)
    ta = np.choose(k, [np.zeros_like(t1), np.ones_like(t1), t3, t4])
    tb = np.choose(k, [t1, t2, np.zeros_like(t1), np.ones_like(t1)])
    return D.min(0), ta, tb


def pieces_of(net):
    """split the ways at their nodes: [(way, i0, i1)] spans of each way's vertex list, and the nodes"""
    deg = np.zeros(len(net.vx), np.int64)
    for w in net.ways:
        v = w["v"]
        np.add.at(deg, v[:-1], 1)
        np.add.at(deg, v[1:], 1)
    node = deg != 2
    for w in net.ways:
        node[w["v"][0]] = node[w["v"][-1]] = True
        st = w["st"]
        for k in range(1, len(st)):
            if st[k] != st[k - 1]:
                node[w["v"][k]] = True
    pcs = []
    for wi, w in enumerate(net.ways):
        v = w["v"]
        i0 = 0
        for k in range(1, len(v)):
            if node[v[k]]:
                pcs.append((wi, i0, k))
                i0 = k
    return pcs, node, deg


def snap_dead_ends(net, stats, only=None):
    """a road that stops on another road's carriageway without a shared node (an OSM slip): joined to it
    (`only`: just the ends of these ways)"""
    deg = Counter()
    for w in net.ways:
        for v in w["v"][:-1] + w["v"][1:]:
            deg[v] += 1
    ends = [v for v, d in deg.items() if d == 1]
    if only is not None:
        mine = {v for k in only for v in (net.ways[k]["v"][0], net.ways[k]["v"][-1])}
        ends = [v for v in ends if v in mine]
    W, K, U, V = edge_arrays(net)
    vx, vz = np.asarray(net.vx, float) / Q, np.asarray(net.vz, float) / Q
    cell = 50.0
    grid = defaultdict(list)
    for e, (cx, cz) in enumerate(zip(np.floor((vx[U] + vx[V]) / 2 / cell).astype(int), np.floor((vz[U] + vz[V]) / 2 / cell).astype(int))):
        grid[(cx, cz)].append(e)
    end_way = {}
    for wi, w in enumerate(net.ways):
        for v in (w["v"][0], w["v"][-1]):
            end_way[v] = wi
    cuts, moved = [], {}
    for v in ends:
        x, z = vx[v], vz[v]
        i, j = int(math.floor(x / cell)), int(math.floor(z / cell))
        cand = np.array([e for di in (-1, 0, 1) for dj in (-1, 0, 1) for e in grid.get((i + di, j + dj), [])
                         if W[e] != end_way[v]], np.int64)
        if not len(cand):
            continue
        x0, z0, x1, z1 = vx[U[cand]], vz[U[cand]], vx[V[cand]], vz[V[cand]]
        dx, dz = x1 - x0, z1 - z0
        t = np.clip(((x - x0) * dx + (z - z0) * dz) / np.maximum(dx * dx + dz * dz, 1e-9), 0, 1)
        d = np.hypot(x - x0 - t * dx, z - z0 - t * dz)
        k = int(d.argmin())
        e = int(cand[k])
        other, mine = net.ways[W[e]], net.ways[end_way[v]]
        if d[k] >= other["width"] / 2 or other["layer"] != mine["layer"]:
            continue
        cuts.append((int(W[e]), int(K[e]), float(t[k]), ("snap", v)))
        moved[("snap", v)] = v
    if cuts:
        got = insert_points(net, cuts)
        for key, lst in got.items():
            v = moved[key]
            (w, nv), = lst
            # the dead end runs on to the new point (so the two roads share it)
            mine = net.ways[end_way[v]]["v"]
            mine[0 if mine[0] == v else -1] = nv
    stats["dead_ends"] = len(ends)
    stats["dead_ends_joined"] = len(cuts)


JOIN_FAR = 14.0       # m: a road that stops this close to the edge of one ahead of it runs on to it
JOIN_MAIN = 8.0       # ... where the one ahead is a primary or secondary road
LOOSE_FAR = 30.0      # ... where the service roads it belongs to touch no street at all
LOOSE_KEEP = 90.0     # m: service roads that touch no street even so are left out under this length together


def standing():
    """what a road can't be led through: the buildings' outlines and the walls round their lots (as last
    built by build_buildings.py), as segments in m by 50 m cell. Empty where there are none yet."""
    grid = defaultdict(list)
    d = os.path.join(OUT, "buildings")
    for f in sorted(os.listdir(d)) if os.path.isdir(d) else ():
        if not f.endswith(".bin"):
            continue
        with open(os.path.join(d, f), "rb") as fh:
            b = fh.read()
        i, j, ns = struct.unpack_from("<hhH", b, 6)
        nb, = struct.unpack_from("<I", b, 12)
        off = 32
        for _ in range(ns):
            off += 2 + struct.unpack_from("<H", b, off)[0]
        at = off + nb * 20
        for k in range(nb):
            flags, _, n, m = struct.unpack_from("<4B", b, off + k * 20 + 4)
            for cnt, stands in ((n, True), (m, bool(flags & 32))):
                q = np.frombuffer(b, "<i2", cnt * 2, at).reshape(-1, 2) / 16.0 + (i * TILE, j * TILE)
                at += cnt * 4
                if not stands or cnt < 3:
                    continue
                r = np.roll(q, -1, 0)
                for (x0, z0), (x1, z1) in zip(q.tolist(), r.tolist()):
                    for cx in range(int(min(x0, x1) // 50), int(max(x0, x1) // 50) + 1):
                        for cz in range(int(min(z0, z1) // 50), int(max(z0, z1) // 50) + 1):
                            grid[(cx, cz)].append((x0, z0, x1, z1))
    return grid


def join_ends(net, stats, walls, only=None, far=JOIN_FAR, main=JOIN_MAIN, key="ends_led_on"):
    """a road that stops a few metres short of the one ahead of it (OSM's line drawn too short): led on to
    it, straight or a little to a side, where nothing stands between them. Not to a motorway, a trunk road, a
    ramp or anything off the ground. (`only`: just the ends of these ways)"""
    deg = Counter()
    for w in net.ways:
        for v in w["v"][:-1] + w["v"][1:]:
            deg[v] += 1
    W, K, U, V = edge_arrays(net)
    vx, vz = np.asarray(net.vx, float) / Q, np.asarray(net.vz, float) / Q
    cell = 50.0
    grid = defaultdict(list)
    for e in range(len(W)):
        x0, z0, x1, z1 = vx[U[e]], vz[U[e]], vx[V[e]], vz[V[e]]
        for cx in range(int(min(x0, x1) // cell), int(max(x0, x1) // cell) + 1):
            for cz in range(int(min(z0, z1) // cell), int(max(z0, z1) // cell) + 1):
                grid[(cx, cz)].append(e)
    never = {"motorway", "trunk", "motorway_link", "trunk_link", "primary_link", "secondary_link"}
    cuts, moved, n_ends = [], {}, 0
    for wi in range(len(net.ways)) if only is None else only:
        w = net.ways[wi]
        if w["layer"] != 0 or w["cls"] in never or w["closed"]:
            continue
        for last in (False, True):
            v = w["v"][-1 if last else 0]
            if deg[v] != 1 or w["st"][-1 if last else 0]:
                continue
            n_ends += 1
            # its heading, from a point some way back
            vs = w["v"][::-1] if last else w["v"]
            x, z = vx[v], vz[v]
            back = next((u for u in vs[1:] if math.hypot(vx[u] - x, vz[u] - z) >= 5), vs[-1])
            hx, hz = x - vx[back], z - vz[back]
            L = math.hypot(hx, hz)
            if L < 1e-6:
                continue
            hx, hz = hx / L, hz / L
            reach = far + 16
            es = {e for c in ((math.floor((x + dx) / 50), math.floor((z + dz) / 50)) for dx in (-reach, 0, reach) for dz in (-reach, 0, reach)) for e in grid.get(c, ())}
            best = None
            for a in (0, 12, -12, 24, -24, 36, -36, 50, -50):
                c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
                dx, dz = hx * c - hz * s, hx * s + hz * c
                hit = None
                for e in es:
                    if v in (U[e], V[e]):
                        continue
                    x0, z0 = vx[U[e]], vz[U[e]]
                    ex, ez = vx[V[e]] - x0, vz[V[e]] - z0
                    den = dx * ez - dz * ex
                    if abs(den) < 0.2 * math.hypot(ex, ez) or abs(den) < 1e-9:
                        continue
                    t = ((x0 - x) * ez - (z0 - z) * ex) / den
                    q = ((x0 - x) * dz - (z0 - z) * dx) / den
                    if t > 0.05 and 0 <= q <= 1 and (hit is None or t < hit[0]):
                        hit = (t, q, int(e))
                if hit is None:
                    continue
                O = net.ways[W[hit[2]]]
                gap = hit[0] - O["width"] / 2
                if O["cls"] in never or O["layer"] != 0 or O["st"][K[hit[2]]] or gap > (main if O["cls"] in ("primary", "secondary") else far):
                    continue
                if W[hit[2]] == wi and hit[0] < 12:
                    continue              # (its own bend)
                score = hit[0] * (1 + abs(a) / 40)
                if best is None or score < best[0]:
                    best = (score, hit, x + dx * hit[0], z + dz * hit[0])
            if best is None:
                continue
            _, (t, q, e), tx, tz = best
            half = min(w["width"], 5.0) / 2
            nx, nz = (tz - z) / t, -(tx - x) / t
            stop = {sg for c in {(math.floor(px / 50), math.floor(pz / 50)) for px in (x - 4, x + 4, tx - 4, tx + 4) for pz in (z - 4, z + 4, tz - 4, tz + 4)} for sg in walls.get(c, ())}
            blocked = False
            for x0, z0, x1, z1 in stop:
                for o in (-half, 0, half):
                    ax, az, bx, bz = x + nx * o, z + nz * o, tx + nx * o, tz + nz * o
                    d1 = (bx - ax) * (z0 - az) - (bz - az) * (x0 - ax)
                    d2 = (bx - ax) * (z1 - az) - (bz - az) * (x1 - ax)
                    d3 = (x1 - x0) * (az - z0) - (z1 - z0) * (ax - x0)
                    d4 = (x1 - x0) * (bz - z0) - (z1 - z0) * (bx - x0)
                    if d1 * d2 < 0 and d3 * d4 < 0:
                        blocked = True
                        break
                if blocked:
                    break
            if blocked:
                continue
            tag = ("led", wi, last)
            cuts.append((int(W[e]), int(K[e]), float(q), tag))
            moved[tag] = (wi, last)
    if cuts:
        got = insert_points(net, cuts)
        # (a way's first point last: its other indices hold)
        for tag, lst in got.items():
            wi, last = moved[tag]
            nv = lst[0][1]
            w = net.ways[wi]
            if nv in (w["v"][0], w["v"][-1]):
                continue
            if last:
                w["v"].append(nv)
                w["st"].append(0)
            else:
                w["v"].insert(0, nv)
                w["st"].insert(0, 0)
            net.keep.add(nv)
    stats[key] = {"ends": n_ends, "led on": len(cuts)}


HEAD_MIN = 7.0        # m: a turning head's radius, at least (layout.ts draws them)


def turning_heads(net, n_main, walls, points, stats):
    """a residential street that really does end has a turning head there, where there's room for one: a
    turning_circle point, as the map has for a few of them"""
    deg, at = Counter(), {}
    for w in net.ways:
        for v in w["v"][:-1] + w["v"][1:]:
            deg[v] += 1
    vx, vz = np.asarray(net.vx, float) / Q, np.asarray(net.vz, float) / Q
    W, K, U, V = edge_arrays(net)
    half = np.array([w["width"] / 2 for w in net.ways])[W]
    n = 0
    for wi, w in enumerate(net.ways[:n_main]):
        if w["cls"] not in ("residential", "unclassified", "living_street") or w["layer"] != 0:
            continue
        for last in (False, True):
            v = w["v"][-1 if last else 0]
            if deg[v] != 1 or w["st"][-1 if last else 0]:
                continue
            x, z, R = vx[v], vz[v], max(w["width"] / 2 + 3.5, HEAD_MIN)
            if min(x % TILE, z % TILE, TILE - x % TILE, TILE - z % TILE) < R + 4:
                continue
            if any(d < R + 2 for d in (pt_seg_dist(x, z, *sg) for c in {(math.floor((x + a) / 50), math.floor((z + b) / 50)) for a in (-10, 10) for b in (-10, 10)} for sg in walls.get(c, ()))):
                continue
            x0, z0, x1, z1 = vx[U], vz[U], vx[V], vz[V]
            m = (np.minimum(x0, x1) < x + 40) & (np.maximum(x0, x1) > x - 40) & (np.minimum(z0, z1) < z + 40) & (np.maximum(z0, z1) > z - 40) & (W != wi)
            if any(pt_seg_dist(x, z, x0[e], z0[e], x1[e], z1[e]) < R + half[e] + 1.5 for e in np.flatnonzero(m)):
                continue
            lat, lon = to_ll(x, z)
            points.append({"kind": "turning_circle", "lon": float(lon), "lat": float(lat), "name": None})
            n += 1
    stats["turning_heads"] = n


def pt_seg_dist(px, pz, x0, z0, x1, z1):
    dx, dz = x1 - x0, z1 - z0
    t = max(0.0, min(1.0, ((px - x0) * dx + (pz - z0) * dz) / max(dx * dx + dz * dz, 1e-9)))
    return math.hypot(px - x0 - t * dx, pz - z0 - t * dz)


def loose_service(net, svc):
    """the service ways that touch no street, in groups that touch each other: [[way]]"""
    up = {}

    def root(a):
        while up.setdefault(a, a) != a:
            up[a] = up[up[a]]
            a = up[a]
        return a
    street = set()
    mine = set(svc)
    for wi, w in enumerate(net.ways):
        if wi not in mine:
            street.update(w["v"])
    for k in svc:
        vs = net.ways[k]["v"]
        for v in vs:
            up[root(("v", v))] = root(("w", k))
            if v in street:
                up[root(("street",))] = root(("w", k))
    groups = defaultdict(list)
    for k in svc:
        r = root(("w", k))
        if r != root(("street",)):
            groups[r].append(k)
    return list(groups.values())


def piece_edges(net, pcs):
    PE, U, V = [], [], []
    for pi, (w, i0, i1) in enumerate(pcs):
        v = net.ways[w]["v"]
        PE.extend([pi] * (i1 - i0))
        U.extend(v[i0:i1])
        V.extend(v[i0 + 1:i1 + 1])
    return np.asarray(PE, np.int64), np.asarray(U, np.int64), np.asarray(V, np.int64)


def find_overlaps(net, pcs, width, y, through=(), hold=None):
    """pairs of pieces whose carriageways overlap in plan at the same level (less than CLEAR apart)
    without being part of one junction: {(p, q): (least distance, worst overlap, at (x, z), dy, taper)}.
    Taper: the two leave (or join) a node within TAPER m and are level (one paved surface).
    hold (a dict): where two that leave one node within TAPER aren't level (one has started to climb
    while still beside the other), {lower vertex: the height it should be raised to}."""
    PE, U, V = piece_edges(net, pcs)
    vx, vz = np.asarray(net.vx, float) / Q, np.asarray(net.vz, float) / Q
    WD = width[PE]
    I, J = near_pairs(vx[U], vz[U], vx[V], vz[V], float(width.max()) / 2, 50.0)
    m = PE[I] != PE[J]
    I, J = I[m], J[m]
    d, ta, tb = seg_dist(vx[U[I]], vz[U[I]], vx[V[I]], vz[V[I]], vx[U[J]], vz[U[J]], vx[V[J]], vz[V[J]])
    m = d < (WD[I] + WD[J]) / 2
    I, J, d, ta, tb = I[m], J[m], d[m], ta[m], tb[m]
    ya = y[U[I]] * (1 - ta) + y[V[I]] * ta
    yb = y[U[J]] * (1 - tb) + y[V[J]] * tb
    m = np.abs(ya - yb) < CLEAR
    I, J, d, ta, tb, dy, ya, yb = I[m], J[m], d[m], ta[m], tb[m], np.abs(ya - yb)[m], ya[m], yb[m]
    ends = [(net.ways[w]["v"][i0], net.ways[w]["v"][i1]) for w, i0, i1 in pcs]
    at = defaultdict(set)
    for p, (a, b) in enumerate(ends):
        at[a].add(p)
        at[b].add(p)
    hop, chain = {}, {}
    through = set(through)

    def chain_ends(p):
        """the nodes at the ends of the run of pieces p is in (carried on through the `through` nodes)"""
        if p not in chain:
            seen, todo, out = {p}, [p], set()
            while todo:
                q = todo.pop()
                for n in ends[q]:
                    out.add(n)
                    if n in through:
                        for r in at[n]:
                            if r not in seen:
                                seen.add(r)
                                todo.append(r)
            for q in seen:
                chain[q] = out
        return chain[p]

    def near(p):
        if p not in hop:
            s = set(chain_ends(p))
            for n in list(s):
                if n not in through:
                    for q in at[n]:
                        s.update(chain_ends(q))
            hop[p] = s
        return hop[p]
    px = vx[U[I]] * (1 - ta) + vx[V[I]] * ta
    pz = vz[U[I]] * (1 - ta) + vz[V[I]] * ta
    out = {}
    for k in range(len(I)):
        p, q = int(PE[I[k]]), int(PE[J[k]])
        key = (min(p, q), max(p, q))
        common = near(p) & near(q)
        dn = min((math.hypot(vx[n] - px[k], vz[n] - pz[k]) for n in common), default=1e9)
        if dn <= 1.5 * max(WD[I[k]], WD[J[k]]) + 10:
            continue                           # inside the junction itself
        over = (WD[I[k]] + WD[J[k]]) / 2 - d[k]
        taper = dn <= TAPER and dy[k] <= 0.5
        if hold is not None and dn <= TAPER and dy[k] > 0.5:
            lo, hi = (I[k], yb[k]) if ya[k] < yb[k] else (J[k], ya[k])
            for v in (int(U[lo]), int(V[lo])):
                hold[v] = max(hold.get(v, -1e9), float(hi) - 0.25)
        o = out.get(key)
        if taper:
            if o is None:
                out[key] = (float(d[k]), float(over), (float(px[k]), float(pz[k])), float(dy[k]), True)
        elif o is None or o[4] or d[k] < o[0]:
            # the pair's closest approach outside its taper
            out[key] = (float(d[k]), float(over), (float(px[k]), float(pz[k])), float(dy[k]), False)
    return out


TAPER = 400.0         # m: two roads parting at a node at a small angle overlap that far (a slip road's taper)
GAP = 0.3             # m: left between two carriageways that were drawn too close together
NARROW = 0.6          # a carriageway is narrowed to no less than this share of its width


def narrow(width, base_width, overlaps):
    """narrow both of each pair of too-close (parallel) carriageways to fit, down to NARROW of their widths"""
    for _ in range(4):
        changed = False
        for (p, q), (d, over, at, dy, taper) in overlaps.items():
            if taper:
                continue
            room = 2 * (d - GAP)
            tot = width[p] + width[q]
            if tot <= room + 1e-6:
                continue
            f = max(0.0, room / tot)
            for r in (p, q):
                nw = max(base_width[r] * NARROW, width[r] * f)
                if nw < width[r] - 1e-6:
                    width[r] = nw
                    changed = True
        if not changed:
            break


# ---------------------------------------------------------------- nodes: kinds, traffic lights

SIG_ALONG = 30.0      # m: a signal on a road this close before a junction is that junction's
SIG_NEAR = 25.0       # m: a signal not on a kept road: the nearest junction this close
SIG_CLUSTER = 45.0    # m: the other junctions of the same crossing (dual carriageways) this close


def mark_signals(net, deg, node, points, stats):
    """the junction vertices with traffic lights"""
    on = defaultdict(list)               # vertex -> (way, index)
    for wi, w in enumerate(net.ways):
        for k, v in enumerate(w["v"]):
            on[v].append((wi, k))
    vx, vz = np.asarray(net.vx, float) / Q, np.asarray(net.vz, float) / Q
    junc = np.flatnonzero(node & (deg >= 3))
    cell = 50.0
    grid = defaultdict(list)
    for v in junc:
        grid[(int(vx[v] // cell), int(vz[v] // cell))].append(int(v))

    def nearest_junction(x, z, r):
        best, bd = None, r
        i, j = int(x // cell), int(z // cell)
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                for v in grid.get((i + di, j + dj), []):
                    d = math.hypot(vx[v] - x, vz[v] - z)
                    if d <= bd:
                        best, bd = v, d
        return best

    sig = set()
    how = Counter()
    for p in points:
        if p["kind"] != "traffic_signals":
            continue
        x, z = to_q(p["lon"], p["lat"])
        v = net.hash.get((int(x), int(z)))
        hit = None
        if v is not None and node[v] and deg[v] >= 3:
            hit, h = v, "at a junction"
        elif v is not None and v in on:
            best = (SIG_ALONG + 1, None)
            for wi, k in on[v]:
                vs = net.ways[wi]["v"]
                for step in (1, -1):
                    d, kk = 0.0, k
                    while 0 <= kk + step < len(vs) and d <= SIG_ALONG:
                        a, b = vs[kk], vs[kk + step]
                        d += math.hypot(vx[a] - vx[b], vz[a] - vz[b])
                        kk += step
                        if node[b] and deg[b] >= 3:
                            if d < best[0]:
                                best = (d, b)
                            break
            hit, h = best[1], "on the approach"
        if hit is None:
            hit, h = nearest_junction(float(x[()]) / Q, float(z[()]) / Q, SIG_NEAR), "nearby"
        if hit is None:
            how["no junction near"] += 1
            continue
        how[h] += 1
        sig.add(int(hit))
    # a signalled crossing of dual carriageways is several junction vertices: the others of the same
    # crossing (within SIG_CLUSTER, along the roads, where every road there is one of this junction's
    # or a one-way carriageway) get the lights too
    ways_at = defaultdict(set)
    for v, lst in on.items():
        if node[v] and deg[v] >= 3:
            ways_at[v] = {wi for wi, k in lst}
    more = set()
    for v in sig:
        dist = {v: 0.0}
        frontier = [(0.0, v)]
        while frontier:
            d, u = heapq.heappop(frontier)
            if d > dist.get(u, 1e9):
                continue
            for wi, k in on[u]:
                vs = net.ways[wi]["v"]
                for kk in (k - 1, k + 1):
                    if 0 <= kk < len(vs):
                        b = vs[kk]
                        nd = d + math.hypot(vx[u] - vx[b], vz[u] - vz[b])
                        if nd <= SIG_CLUSTER * 1.4 and nd < dist.get(b, 1e9) and math.hypot(vx[b] - vx[v], vz[b] - vz[v]) <= SIG_CLUSTER:
                            dist[b] = nd
                            heapq.heappush(frontier, (nd, b))
        for u in dist:
            if u != v and u in ways_at and all(wi in ways_at[v] or net.ways[wi]["oneway"] for wi in ways_at[u]):
                more.add(u)
    stats["signals"] = {**how, "junctions": len(sig | more)}
    return sig | more


# ---------------------------------------------------------------- the service roads

UNPAVED = {"unpaved", "ground", "sand", "dirt", "compacted", "clay", "gravel", "fine_gravel", "earth", "mud", "grass"}
SERVICE_STEEP = 0.15  # a service road that would have to be steeper than this (to reach a raised road it joins) is left out


def load_service(ways, stats):
    """the service ways worth drawing: on the ground (no bridge, tunnel, cover or layer: a car park's
    decks and ramps, a drive under a building), paved (or not said)"""
    out, km = [], Counter()
    for w in ways:
        if w["cls"] != "service":
            continue
        x, z = to_q(w["lonlat"][:, 0], w["lonlat"][:, 1])
        L = float(np.hypot(np.diff(x), np.diff(z)).sum()) / Q / 1000
        off = any((w[k] or "no") != "no" for k in ("bridge", "tunnel", "covered")) or int(num(w["layer"]) or 0) != 0
        why = "off the ground" if off else "unpaved" if (w["surface"] or "") in UNPAVED else None
        if why:
            km[why] += L
            continue
        keep = np.ones(len(x), bool)
        keep[1:] = (np.diff(x) != 0) | (np.diff(z) != 0)
        x, z = x[keep], z[keep]
        if len(x) < 2:
            continue
        a = attrs(w)
        if a["rev"]:
            x, z = x[::-1], z[::-1]
        out.append({"w": w, "a": a, "x": x, "z": z})
        km["kept"] += L
    stats["service_km"] = {k: round(v) for k, v in km.items()}
    return out


def add_service(net, service, T, y, pcs, width, stats):
    """Stage two: the service roads (car parks' aisles, driveways, back lanes) put into the finished
    streets without moving any of them. They join where OSM joins them (a shared vertex), where they
    cross a street or each other on the ground (a junction is made: the street gets a vertex there, at
    its own height), and where one stops on a carriageway (snapped). Their heights are the ground's,
    eased at GRADE to the streets' heights where they join; one that would have to be steeper than
    SERVICE_STEEP, or that crosses a street (a bridge, a motorway, a ramp) less than CLEAR apart, is
    left out. -> y, pieces, widths, node, deg for the whole network"""
    n_main = len(net.ways)
    rec = Counter()
    # (the streets' pieces' widths by their first vertex: given back once the pieces are cut again)
    wstart = {(wi, net.ways[wi]["v"][i0]): float(width[p]) for p, (wi, i0, i1) in enumerate(pcs)}
    for sv in service:
        w, a = sv["w"], sv["a"]
        vids = [net.vertex(int(sv["x"][i]), int(sv["z"][i])) for i in range(len(sv["x"]))]
        if len(set(vids)) < 2:
            continue
        net.ways.append({**a, "way": w["way"], "cls": "service", "name": w["name"], "nameAr": w["nameAr"], "ref": None,
                         "v": vids, "st_way": 0, "st": [0] * (len(vids) - 1), "closed": vids[0] == vids[-1]})
    svc = list(range(n_main, len(net.ways)))
    densify(net, [net.ways[k] for k in svc])
    nv0 = len(y)
    vx, vz = np.asarray(net.vx, float) / Q, np.asarray(net.vz, float) / Q

    def main_y(wi, k, t):
        vs = net.ways[wi]["v"]
        return y[vs[k]] + (y[vs[k + 1]] - y[vs[k]]) * t
    # crossings with a service way in them: joined on the ground, else checked once the heights are in
    cr = [c for c in find_crossings(net) if c[0] >= n_main or c[3] >= n_main]
    cuts, over = [], []
    for n, (wa, ka, ta, wb, kb, sb) in enumerate(cr):
        if wa < n_main:
            wa, ka, ta, wb, kb, sb = wb, kb, sb, wa, ka, ta
        O = net.ways[wb]
        join = wb >= n_main
        if not join and O["cls"] not in GRADE_SEPARATE and O["layer"] == 0 and O["st"][kb] == 0:
            u, v = O["v"][kb], O["v"][kb + 1]
            px, pz = vx[u] + (vx[v] - vx[u]) * sb, vz[u] + (vz[v] - vz[u]) * sb
            join = abs(main_y(wb, kb, sb) - max(float(height_at(T, px, pz)), MIN_ROAD)) < 1.0
        if join:
            cuts += [(wa, ka, ta, ("s", n)), (wb, kb, sb, ("s", n))]
        else:
            u, v = O["v"][kb], O["v"][kb + 1]
            over.append((wa, wb, vx[u] + (vx[v] - vx[u]) * sb, vz[u] + (vz[v] - vz[u]) * sb))
    got = insert_points(net, cuts)
    for key, lst in got.items():
        if len(lst) != 2:
            continue
        (w1, v1), (w2, v2) = lst
        if w1 >= n_main and w2 < n_main:
            (w1, v1), (w2, v2) = (w2, v2), (w1, v1)
        # (the service way takes the street's vertex: one node)
        vs = net.ways[w2]["v"]
        if v1 == v2 or v2 not in vs:
            continue
        net.ways[w2]["v"] = [v1 if u == v2 else u for u in vs]
        rec["joined at a crossing"] += 1
    sn = {}
    snap_dead_ends(net, sn, only=svc)
    rec["dead ends snapped"] = sn.get("dead_ends_joined", 0)
    # those that stop just short of the road ahead, and those that belong to nothing at all
    walls = standing()
    join_ends(net, sn, walls, only=svc)
    rec["led on to the road ahead"] = sn["ends_led_on"]["led on"]
    lone = [k for g in loose_service(net, svc) for k in g]
    join_ends(net, sn, walls, only=lone, far=LOOSE_FAR, key="loose")
    rec["loose ones led on"] = sn["loose"]["led on"]
    loose = set()
    for g in loose_service(net, svc):
        if sum(math.hypot(net.vx[b] - net.vx[a], net.vz[b] - net.vz[a]) / Q for k in g for a, b in zip(net.ways[k]["v"], net.ways[k]["v"][1:])) < LOOSE_KEEP:
            loose.update(g)
    rec["left out: touching nothing"] = len(loose)
    # the heights: the streets' as they are (a vertex put into a street: between its neighbours)
    y = np.concatenate([y, np.full(len(net.vx) - nv0, np.nan)])
    vx, vz = np.asarray(net.vx, float) / Q, np.asarray(net.vz, float) / Q
    fixed = np.zeros(len(net.vx), bool)
    for wi in range(n_main):
        vs = net.ways[wi]["v"]
        fixed[vs] = True
        if any(v >= nv0 for v in vs):
            ys = y[vs]
            known = ~np.isnan(ys)
            d = np.r_[0, np.cumsum(np.hypot(np.diff(vx[vs]), np.diff(vz[vs])))]
            y[vs] = np.interp(d, d[known], ys[known])
    base = np.maximum(height_at(T, vx, vz), MIN_ROAD)
    sub = Net()
    sub.vx, sub.vz, sub.ways = net.vx, net.vz, [net.ways[k] for k in svc]
    graph = Graph(sub)
    yy = np.where(fixed, y, base)
    U, V = graph.eu, graph.ev
    steep = np.abs(yy[U] - yy[V]) > GRADE * graph.el - 1e-9
    seeds = {int(v): float(yy[v]) for v in np.unique(np.where(yy[U] > yy[V], U, V)[steep])}
    for v in np.flatnonzero(fixed):
        seeds[int(v)] = float(y[v])
    graph.envelope(yy, seeds, True)
    graph.envelope(yy, {int(v): float(y[v]) for v in np.flatnonzero(fixed)}, False)
    y = np.where(fixed, y, yy)
    # what's left out: too steep, or crossing a street too close over or under it
    drop = set(loose)
    for k in svc:
        vs = net.ways[k]["v"]
        if k in drop:
            continue
        L = np.hypot(np.diff(vx[vs]), np.diff(vz[vs]))
        if (L > 0.5).any() and (np.abs(np.diff(y[vs]))[L > 0.5] / L[L > 0.5]).max() > SERVICE_STEEP:
            drop.add(k)
            rec["left out: too steep"] += 1
    def y_near(vs, px, pz):
        """the way's height at its point nearest (px, pz)"""
        vs = np.asarray(vs)
        x0, z0, x1, z1 = vx[vs[:-1]], vz[vs[:-1]], vx[vs[1:]], vz[vs[1:]]
        dx, dz = x1 - x0, z1 - z0
        t = np.clip(((px - x0) * dx + (pz - z0) * dz) / np.maximum(dx * dx + dz * dz, 1e-9), 0, 1)
        k = int(np.hypot(x0 + t * dx - px, z0 + t * dz - pz).argmin())
        return y[vs[k]] + (y[vs[k + 1]] - y[vs[k]]) * t[k]
    for wa, wb, px, pz in over:
        if wa in drop:
            continue
        if abs(y_near(net.ways[wa]["v"], px, pz) - y_near(net.ways[wb]["v"], px, pz)) < CLEAR:
            drop.add(wa)
            rec["left out: crossing a street too close"] += 1
    km = Counter()
    for k in svc:
        vs = net.ways[k]["v"]
        km["left out" if k in drop else "drawn"] += float(np.hypot(np.diff(vx[vs]), np.diff(vz[vs])).sum()) / 1000
    net.ways = [w for k, w in enumerate(net.ways) if k not in drop]
    # (the streets are cut into pieces as before, by their own nodes: a service way that comes in
    # partway along one doesn't split it, its end just abuts the street there; the service ways are
    # cut at every node, theirs and the streets')
    pcs, node, deg = pieces_of(net)
    main_pcs, _, _ = pieces_of(SimpleNamespace(vx=net.vx, ways=net.ways[:n_main]))
    pcs = main_pcs + [pc for pc in pcs if pc[0] >= n_main]
    width = []
    for wi, i0, i1 in pcs:
        if wi >= n_main:
            width.append(net.ways[wi]["width"])
            continue
        vs, k = net.ways[wi]["v"], i0
        while (wi, vs[k]) not in wstart:
            k -= 1
        width.append(wstart[(wi, vs[k])])
    stats["service"] = {**rec, "km": {k: round(v) for k, v in km.items()}}
    return y, pcs, np.asarray(width), node, deg


# ---------------------------------------------------------------- cutting into tiles

def cut(xs, zs, ys=None, keep=None):
    """a polyline (integer 1/64 m coordinates; heights m) cut where it crosses the tiles' edges (the
    exact crossing points put in) -> [(i, j, xs, zs, ys, keep)] runs, each inside one tile (edges
    included), each run starting where the last one stopped"""
    X, Z, Y, K = [xs[0]], [zs[0]], [ys[0] if ys is not None else 0.0], [True]
    for k in range(len(xs) - 1):
        x0, z0, x1, z1 = xs[k], zs[k], xs[k + 1], zs[k + 1]
        ts = []
        if x0 != x1:
            lo, hi = min(x0, x1), max(x0, x1)
            for g in range(-(-lo // TQ), hi // TQ + 1):
                gx = g * TQ
                if lo < gx < hi:
                    ts.append(((gx - x0) / (x1 - x0), "x", gx))
        if z0 != z1:
            lo, hi = min(z0, z1), max(z0, z1)
            for g in range(-(-lo // TQ), hi // TQ + 1):
                gz = g * TQ
                if lo < gz < hi:
                    ts.append(((gz - z0) / (z1 - z0), "z", gz))
        ts.sort()
        last = None
        for t, ax, g in ts:
            if ax == "x":
                px, pz = g, int(round(z0 + (z1 - z0) * t))
            else:
                px, pz = int(round(x0 + (x1 - x0) * t)), g
            if last is not None and abs(t - last[0]) < 1e-9:
                # through a corner: one point, exact on both lines
                X[-1] = g if ax == "x" else X[-1]
                Z[-1] = g if ax == "z" else Z[-1]
                continue
            if (px, pz) == (X[-1], Z[-1]) or (px, pz) == (x1, z1):
                last = (t,)
                continue
            X.append(px)
            Z.append(pz)
            Y.append(ys[k] + (ys[k + 1] - ys[k]) * t if ys is not None else 0.0)
            K.append(True)
            last = (t,)
        X.append(x1)
        Z.append(z1)
        Y.append(ys[k + 1] if ys is not None else 0.0)
        K.append(bool(keep[k + 1]) if keep is not None else True)
    runs = []
    cur_t, start = None, 0
    for k in range(len(X) - 1):
        mx, mz = (X[k] + X[k + 1]) / 2, (Z[k] + Z[k + 1]) / 2
        t = (int(mx // TQ), int(mz // TQ))
        if t != cur_t:
            if cur_t is not None:
                runs.append((cur_t, start, k))
            cur_t, start = t, k
    runs.append((cur_t, start, len(X) - 1))
    return [(i, j, X[a:b + 1], Z[a:b + 1], Y[a:b + 1], K[a:b + 1]) for (i, j), a, b in runs]


def simplify_ys(xs, zs, ys, keep, tol=0.02):
    """drop the points that were only put in for the heights where the height runs straight (within tol)"""
    n = len(xs)
    if n <= 2:
        return list(range(n))
    out = [0]
    a = 0
    L = [0.0]
    for k in range(1, n):
        L.append(L[-1] + math.hypot(xs[k] - xs[k - 1], zs[k] - zs[k - 1]) / Q)
    k = 1
    while k < n - 1:
        if keep[k]:
            out.append(k)
            a = k
            k += 1
            continue
        # can the run from a reach k + 1 straight, skipping everything up to k?
        b = k + 1
        ok = True
        span = L[b] - L[a]
        for m in range(a + 1, b):
            f = (L[m] - L[a]) / span if span > 0 else 0
            if abs(ys[a] + (ys[b] - ys[a]) * f - ys[m]) > tol:
                ok = False
                break
        if not ok:
            out.append(k)
            a = k
        k += 1
    out.append(n - 1)
    return out


def dp(pts, tol):
    """Douglas-Peucker: the indices kept"""
    pts = np.asarray(pts, float)
    keep = np.zeros(len(pts), bool)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        if b <= a + 1:
            continue
        p, q = pts[a], pts[b]
        d = q - p
        L = math.hypot(*d)
        seg = pts[a + 1:b] - p
        if L > 0:
            dist = np.abs(seg[:, 0] * d[1] - seg[:, 1] * d[0]) / L
        else:
            dist = np.hypot(seg[:, 0], seg[:, 1])
        m = int(dist.argmax())
        if dist[m] > tol:
            keep[a + 1 + m] = True
            stack.append((a, a + 1 + m))
            stack.append((a + 1 + m, b))
    return np.flatnonzero(keep)


NEAR_SEA = 6          # tiles: sea this close to Kuwait's land is listed (Kuwait Bay, the shore's view)


def tiles_of_kuwait(land, island, cty, road_tiles):
    """{(i, j): 0 sea / 1 land} for every tile of Kuwait: its land (Natural Earth's outline says whose
    land is whose; land it leaves out, along the coast, is the nearest country's; the islands are
    Kuwait's), the sea within NEAR_SEA tiles of it, and any other tile a road of Kuwait's runs through"""
    K = int(TILE / PXM)
    i0, j0 = int(GX0 // TILE), int(GZ0 // TILE)
    ni, nj = PW // K, PH // K

    def blocks(a):
        return a[:nj * K, :ni * K].reshape(nj, K, ni, K)
    lb = blocks(land)
    any_land = lb.any((1, 3))
    c1 = blocks(land & (cty == 1)).sum((1, 3))
    c2 = blocks(land & (cty == 2)).sum((1, 3))
    isl = blocks(land & island & (cty != 2)).any((1, 3))
    lab = np.where((c1 > 0) & (c1 >= c2), 1, np.where(c2 > 0, 2, 0))
    lab = np.where(isl & (c2 == 0), 1, lab)
    # the unlabelled land tiles: the nearest label (over land)
    for _ in range(40):
        todo = any_land & (lab == 0)
        if not todo.any():
            break
        p = np.pad(lab, 1)
        nb = np.maximum.reduce([np.where(q == 1, 1, 0) for q in (p[:-2, 1:-1], p[2:, 1:-1], p[1:-1, :-2], p[1:-1, 2:])])
        nb2 = np.maximum.reduce([np.where(q == 2, 2, 0) for q in (p[:-2, 1:-1], p[2:, 1:-1], p[1:-1, :-2], p[1:-1, 2:])])
        new = np.where(nb2 > 0, 2, nb)
        lab = np.where(todo & (new > 0), new, lab)
    kw = any_land & (lab == 1)
    centre = lb[:, K // 2, :, K // 2]
    near = kw.copy()
    for _ in range(NEAR_SEA):
        p = np.pad(near, 1)
        near = p[1:-1, 1:-1] | p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:] | p[:-2, :-2] | p[:-2, 2:] | p[2:, :-2] | p[2:, 2:]
    pick = kw | (near & ~any_land)
    for (i, j) in road_tiles:
        jj, ii = j - j0, i - i0
        if 0 <= jj < nj and 0 <= ii < ni and lab[jj, ii] != 2 and (near[jj, ii] or not any_land[jj, ii]):
            pick[jj, ii] = True
    out = {}
    for jj, ii in zip(*np.nonzero(pick)):
        out[(int(ii) + i0, int(jj) + j0)] = 1 if centre[jj, ii] else 0
    return out


def border_lines(b, land):
    """Kuwait's land borders (Natural Earth's outline where it runs with Iraq's or Saudi Arabia's, on land), world m"""
    segs = []
    for iso in ("IRQ", "SAU"):
        for poly in b[iso]:
            a = np.asarray(poly[0], float)
            x, z = world(a[:, 0], a[:, 1])
            segs.append(np.stack([x, z], 1))
    out = []
    ring = np.asarray(b["KWT"][0][0], float)
    x, z = world(ring[:, 0], ring[:, 1])
    pts = np.stack([x, z], 1)
    ok = np.zeros(len(pts), bool)
    for s in segs:
        d, _, _ = polyline_dist(pts[:, 0], pts[:, 1], s, 0)
        ok |= np.abs(d) < 2000
    pc = np.clip(((pts[:, 0] - GX0) / PXM).astype(int), 0, PW - 1)
    pr = np.clip(((pts[:, 1] - GZ0) / PXM).astype(int), 0, PH - 1)
    ok &= land[pr, pc]
    # the ring is closed: start the runs where a run begins
    n = len(pts) - 1
    start = next((k for k in range(n) if ok[k] and not ok[k - 1]), 0)
    cur = []
    for s in range(n + 1):
        k = (start + s) % n
        if ok[k]:
            cur.append([round(float(pts[k, 0]), 1), round(float(pts[k, 1]), 1)])
        else:
            if len(cur) > 1:
                out.append(cur)
            cur = []
    if len(cur) > 1:
        out.append(cur)
    return out


# ---------------------------------------------------------------- areas

LANDUSE = {"residential": "residential", "commercial": "commercial", "retail": "retail", "industrial": "industrial",
           "farmland": "farmland", "farmyard": "farmland", "farm": "farmland", "orchard": "farmland",
           "plant_nursery": "farmland", "military": "military", "cemetery": "cemetery", "construction": "construction",
           "grass": "grass", "meadow": "grass", "grassland": "grass", "greenfield": "grass", "recreation_ground": "park",
           "forest": "forest", "brownfield": "brownfield", "landfill": "landfill", "quarry": "quarry",
           "basin": "water", "reservoir": "water", "salt_pond": "water", "garages": "commercial", "depot": "industrial",
           "harbour": "industrial", "oilfield": "industrial", "education": "school", "institutional": "commercial"}
LEISURE = {"park": "park", "garden": "garden", "pitch": "pitch", "stadium": "stadium"}
AMENITY = {"school": "school", "hospital": "hospital", "fuel": "fuel", "parking": "parking", "marketplace": "market",
           "grave_yard": "cemetery"}
SHOP = {"mall": "mall", "supermarket": "supermarket"}


def area_kind(t):
    if t.get("amenity") == "place_of_worship":
        return "mosque" if t.get("religion") in (None, "muslim") else "worship"
    for key, table in (("amenity", AMENITY), ("shop", SHOP), ("leisure", LEISURE), ("landuse", LANDUSE)):
        if t.get(key) in table:
            return table[t[key]]
    return None


def clip_ring(ring, x0, z0, x1, z1):
    """Sutherland-Hodgman: a ring clipped to the box"""
    def clip(pts, inside, inter):
        out = []
        n = len(pts)
        for k in range(n):
            p, q = pts[k], pts[(k + 1) % n]
            ip, iq = inside(p), inside(q)
            if ip:
                out.append(p)
                if not iq:
                    out.append(inter(p, q))
            elif iq:
                out.append(inter(p, q))
        return out

    def ix(c):
        return lambda p, q: (c, p[1] + (q[1] - p[1]) * (c - p[0]) / (q[0] - p[0]))

    def iz(c):
        return lambda p, q: (p[0] + (q[0] - p[0]) * (c - p[1]) / (q[1] - p[1]), c)
    pts = ring
    for inside, inter in ((lambda p: p[0] >= x0, ix(x0)), (lambda p: p[0] <= x1, ix(x1)),
                          (lambda p: p[1] >= z0, iz(z0)), (lambda p: p[1] <= z1, iz(z1))):
        if not pts:
            break
        pts = clip(pts, inside, inter)
    return pts


def load_areas(stats):
    """[(kind, name, ring in world m)]"""
    out = []
    kinds = Counter()
    for e in load_json_gz("osm-landuse.json.gz"):
        t = e.get("tags", {})
        k = area_kind(t)
        g = e.get("geometry")
        if not k or not g or len(g) < 4:
            continue
        if (g[0]["lat"], g[0]["lon"]) != (g[-1]["lat"], g[-1]["lon"]):
            kinds["(not closed: left out)"] += 1
            continue
        x, z = world([p["lon"] for p in g[:-1]], [p["lat"] for p in g[:-1]])
        out.append((k, t.get("name:en") or t.get("name"), list(zip(x.tolist(), z.tolist()))))
        kinds[k] += 1
    stats["areas"] = dict(kinds)
    return out


# ---------------------------------------------------------------- the files

MAGIC = 0x31544B52          # "RKT1"
OMAGIC = 0x314F4B52         # "RKO1"
NODE_KINDS = ["junction", "end", "edge", "roundabout"]


class Strings:
    def __init__(self):
        self.idx, self.list = {}, []

    def __call__(self, s):
        if not s:
            return 0
        if s not in self.idx:
            self.idx[s] = len(self.list)
            self.list.append(s)
        return self.idx[s] + 1

    def pack(self):
        out = bytearray()
        for s in self.list:
            b = s.encode("utf-8")[:65535]
            out += struct.pack("<H", len(b)) + b
        return bytes(out)


def encode_tile(t):
    """a tile's bytes (the format: see the module's notes)"""
    i, j = t["i"], t["j"]
    ox, oz = i * TQ, j * TQ
    S = Strings()
    nodes = t["nodes"]
    nidx = {n["id"]: k for k, n in enumerate(nodes)}
    nb = bytearray()
    for n in nodes:
        nb += struct.pack("<IHHhBBHH", n["id"], n["x"] - ox, n["z"] - oz, n["y"], NODE_KINDS.index(n["kind"]),
                          1 if n["signals"] else 0, n["degree"], 0)
    rb, pb = bytearray(), bytearray()
    npts = 0
    for r in t["roads"]:
        fl = (1 if r["oneWay"] else 0) | (2 if r["bridge"] else 0) | (4 if r["tunnel"] else 0) | (8 if r["roundabout"] else 0)
        rb += struct.pack("<IBBbBHHHHHHHH", r["way"], CLS[r["cls"]], fl, r["layer"], r["lanes"], int(round(r["width"] * 100)),
                          int(round(r["speed"] * 100)), S(r["name"]), S(r["nameAr"]), S(r["ref"]), nidx[r["a"]], nidx[r["b"]],
                          len(r["x"]))
        a = np.empty((len(r["x"]), 3), "<i2")
        a[:, 0] = (np.asarray(r["x"]) - ox).astype(np.uint16).view(np.int16)
        a[:, 1] = (np.asarray(r["z"]) - oz).astype(np.uint16).view(np.int16)
        a[:, 2] = r["y"]
        pb += a.tobytes()
        npts += len(r["x"])
    ptb = bytearray()
    for p in t["points"]:
        ptb += struct.pack("<BBHHH", POINT_KINDS.index(p["kind"]), 0, p["x"] - ox, p["z"] - oz, S(p["name"]))
    ab, cb, ringb = bytearray(), bytearray(), bytearray()
    nring = 0
    for kind, name, xs, zs in t["areas"]:
        ab += struct.pack("<HHH", S(kind), S(name), len(xs))
        ringb += np.stack([np.asarray(xs) - ox, np.asarray(zs) - oz], 1).astype("<u2").tobytes()
        nring += len(xs)
    for xs, zs in t["coast"]:
        cb += struct.pack("<H", len(xs))
        ringb += np.stack([np.asarray(xs) - ox, np.asarray(zs) - oz], 1).astype("<u2").tobytes()
        nring += len(xs)
    head = struct.pack("<IHhhBBHHHHHHII", MAGIC, 1, i, j, t["ground"], 0, len(S.list), len(nodes), len(t["roads"]),
                       len(t["points"]), len(t["areas"]), len(t["coast"]), npts, nring)
    return head + S.pack() + bytes(nb) + bytes(rb) + bytes(pb) + bytes(ptb) + bytes(ab) + bytes(cb) + bytes(ringb)


def decode_tile(b):
    """the bytes back (as encode_tile's input, in world coordinates of 1/64 m) - for --check"""
    (magic, ver, i, j, ground, _, ns, nn, nr, npt, na, nc, nrp, nring) = struct.unpack_from("<IHhhBBHHHHHHII", b, 0)
    assert magic == MAGIC and ver == 1
    off = 32
    strs = [None]
    for _ in range(ns):
        (L,) = struct.unpack_from("<H", b, off)
        strs.append(bytes(b[off + 2:off + 2 + L]).decode("utf-8"))
        off += 2 + L
    ox, oz = i * TQ, j * TQ
    nodes = []
    for _ in range(nn):
        nid, x, z, y, kind, fl, dg, _p = struct.unpack_from("<IHHhBBHH", b, off)
        off += 16
        nodes.append({"id": nid, "x": x + ox, "z": z + oz, "y": y, "kind": NODE_KINDS[kind], "signals": bool(fl & 1), "degree": dg})
    heads = []
    for _ in range(nr):
        heads.append(struct.unpack_from("<IBBbBHHHHHHHH", b, off))
        off += 24
    roads = []
    for (way, cls, fl, layer, lanes, w, sp, nm, na_, rf, a, bb, n) in heads:
        arr = np.frombuffer(b, "<i2", n * 3, off).reshape(n, 3)
        off += n * 6
        roads.append({"way": way, "cls": KEEP[cls], "oneWay": bool(fl & 1), "bridge": bool(fl & 2), "tunnel": bool(fl & 4),
                      "roundabout": bool(fl & 8), "layer": layer, "lanes": lanes, "width": w / 100, "speed": sp / 100,
                      "name": strs[nm], "nameAr": strs[na_], "ref": strs[rf], "a": nodes[a]["id"], "b": nodes[bb]["id"],
                      "x": (arr[:, 0].view(np.uint16).astype(np.int64) + ox).tolist(),
                      "z": (arr[:, 1].view(np.uint16).astype(np.int64) + oz).tolist(), "y": arr[:, 2].tolist()})
    points = []
    for _ in range(npt):
        k, _p, x, z, nm = struct.unpack_from("<BBHHH", b, off)
        off += 8
        points.append({"kind": POINT_KINDS[k], "x": x + ox, "z": z + oz, "name": strs[nm]})
    areas_h = []
    for _ in range(na):
        areas_h.append(struct.unpack_from("<HHH", b, off))
        off += 6
    coast_h = []
    for _ in range(nc):
        coast_h.append(struct.unpack_from("<H", b, off)[0])
        off += 2
    areas, coast = [], []
    for kind, nm, n in areas_h:
        arr = np.frombuffer(b, "<u2", n * 2, off).reshape(n, 2).astype(np.int64)
        off += n * 4
        areas.append((strs[kind], strs[nm], (arr[:, 0] + ox).tolist(), (arr[:, 1] + oz).tolist()))
    for n in coast_h:
        arr = np.frombuffer(b, "<u2", n * 2, off).reshape(n, 2).astype(np.int64)
        off += n * 4
        coast.append(((arr[:, 0] + ox).tolist(), (arr[:, 1] + oz).tolist()))
    assert off == len(b), (off, len(b))
    return {"i": i, "j": j, "ground": ground, "nodes": nodes, "roads": roads, "points": points, "areas": areas, "coast": coast}


# ---------------------------------------------------------------- putting the tiles together

def assemble(net, pcs, width, y, deg, node, sig, kuwait, points, areas, coast_chains, stats):
    tiles = {}

    def tile(i, j):
        t = tiles.get((i, j))
        if t is None:
            t = tiles[(i, j)] = {"i": i, "j": j, "roads": [], "nodes": {}, "points": [], "areas": [], "coast": []}
        return t
    orig = np.zeros(len(net.vx), bool)
    orig[list(net.hash.values())] = True
    orig[list(net.keep)] = True
    gid = {}

    def node_id(v):
        if v not in gid:
            gid[v] = len(gid) + 1
        return gid[v]
    rb_at = defaultdict(bool)
    for w in net.ways:
        if w["rb"]:
            for v in w["v"]:
                rb_at[v] = True
    yc = np.round(y * 100).astype(np.int64)
    edge_ids = 0
    cut_off = 0
    for p, (wi, i0, i1) in enumerate(pcs):
        w = net.ways[wi]
        vs = w["v"][i0:i1 + 1]
        xs = [net.vx[v] for v in vs]
        zs = [net.vz[v] for v in vs]
        ys = [float(yc[v]) for v in vs]
        runs = cut(xs, zs, ys, orig[vs])
        st = w["st"][i0]
        ends = []                       # the node record at each run boundary
        for k in range(len(runs) + 1):
            if k == 0 or k == len(runs):
                v = vs[0] if k == 0 else vs[-1]
                kind = "end" if deg[v] == 1 else ("roundabout" if rb_at[v] and deg[v] >= 3 else "junction")
                ends.append({"id": node_id(v), "x": net.vx[v], "z": net.vz[v], "y": int(yc[v]), "kind": kind,
                             "signals": v in sig, "degree": int(deg[v])})
            else:
                X, Z, Y = runs[k][2][0], runs[k][3][0], runs[k][4][0]
                edge_ids += 1
                ends.append({"id": None, "x": X, "z": Z, "y": int(round(Y)), "kind": "edge", "signals": False, "degree": 2})
        for k, (ti, tj, X, Z, Y, KP) in enumerate(runs):
            if (ti, tj) not in kuwait:
                cut_off += 1
                # the road stops at this tile's edge (abroad): the neighbours' edge node becomes an end
                for e in (ends[k], ends[k + 1]):
                    if e["kind"] == "edge":
                        e["kind"], e["degree"] = "end", 1
                continue
            keep = simplify_ys(X, Z, Y, KP)
            t = tile(ti, tj)
            a, b = ends[k], ends[k + 1]
            t["roads"].append({
                "way": w["way"], "cls": w["cls"], "name": w["name"], "nameAr": w["nameAr"], "ref": w["ref"],
                "width": float(width[p]), "lanes": int(w["lanes"]), "oneWay": bool(w["oneway"]), "speed": float(w["speed"]),
                "bridge": st == 1, "tunnel": st == -1, "roundabout": bool(w["rb"]),
                "layer": max(1, int(w["layer"])) if st == 1 else (min(-1, int(w["layer"])) if st == -1 else int(w["layer"])),
                "x": [X[m] for m in keep], "z": [Z[m] for m in keep], "y": [int(round(Y[m])) for m in keep],
                "a": a, "b": b})
    # edge node ids, after the graph's nodes (in the order met)
    nid = len(gid)
    for t in tiles.values():
        for r in t["roads"]:
            for e in (r["a"], r["b"]):
                if e["id"] is None:
                    nid += 1
                    e["id"] = nid
    for t in tiles.values():
        for r in t["roads"]:
            for key in ("a", "b"):
                e = r[key]
                t["nodes"][e["id"]] = e
                r[key] = e["id"]
    stats["graph_nodes"] = len(gid)
    stats["edge_nodes"] = nid - len(gid)
    stats["runs_abroad"] = cut_off
    # points
    pk = Counter()
    for p in points:
        if p["kind"] not in POINT_KINDS:
            continue
        x, z = to_q(p["lon"], p["lat"])
        x, z = int(x), int(z)
        key = (x // TQ, z // TQ)
        if key not in kuwait:
            continue
        tile(*key)["points"].append({"kind": p["kind"], "x": x, "z": z, "name": p["name"]})
        pk[p["kind"]] += 1
    stats["points"] = dict(pk)
    # areas, clipped to the tiles
    na = 0
    for kind, name, ring in areas:
        xs = [x for x, z in ring]
        zs = [z for x, z in ring]
        for ti in range(int(min(xs) // TILE), int(max(xs) // TILE) + 1):
            for tj in range(int(min(zs) // TILE), int(max(zs) // TILE) + 1):
                if (ti, tj) not in kuwait:
                    continue
                c = clip_ring(ring, ti * TILE, tj * TILE, (ti + 1) * TILE, (tj + 1) * TILE)
                if len(c) < 3:
                    continue
                qx = [min(max(int(round(x * Q)), ti * TQ), (ti + 1) * TQ) for x, z in c]
                qz = [min(max(int(round(z * Q)), tj * TQ), (tj + 1) * TQ) for x, z in c]
                pts = [(a, b) for k2, (a, b) in enumerate(zip(qx, qz)) if k2 == 0 or (a, b) != (qx[k2 - 1], qz[k2 - 1])]
                if len(pts) > 1 and pts[0] == pts[-1]:
                    pts.pop()
                if len(pts) < 3 or abs(shoelace([a for a, b in pts], [b for a, b in pts])) < Q * Q:
                    continue
                tile(ti, tj)["areas"].append((kind, name, [a for a, b in pts], [b for a, b in pts]))
                na += 1
    stats["area_pieces"] = na
    # the coast
    ncoast = 0
    for c in coast_chains:
        xs = np.round(c[:, 0] * Q).astype(np.int64).tolist()
        zs = np.round(c[:, 1] * Q).astype(np.int64).tolist()
        keep = [k for k in range(len(xs)) if k == 0 or (xs[k], zs[k]) != (xs[k - 1], zs[k - 1])]
        xs, zs = [xs[k] for k in keep], [zs[k] for k in keep]
        for ti, tj, X, Z, _, _ in cut(xs, zs):
            if (ti, tj) in kuwait and len(X) > 1:
                tile(ti, tj)["coast"].append((X, Z))
                ncoast += 1
    stats["coast_pieces"] = ncoast
    for key, t in tiles.items():
        t["nodes"] = sorted(t["nodes"].values(), key=lambda n: n["id"])
        t["ground"] = 2 if t["coast"] else kuwait[key]
    return tiles


OVERVIEW = {"motorway", "trunk", "primary", "secondary", "tertiary", "motorway_link", "trunk_link", "primary_link"}
OVERVIEW_TOL = 4.0    # m: Douglas-Peucker


def encode_overview(net, kuwait):
    """The main roads, simplified, but every point where two of them meet kept in both: the mini
    map finds its way through them (src/playground/ui/route.ts joins roads at the points they share)."""
    S = Strings()
    meets = Counter(v for w in net.ways if w["cls"] in OVERVIEW for v in set(w["v"]))
    shared = set(net.hash.values()) | {v for v, c in meets.items() if c > 1}
    body = bytearray()
    n = 0
    for w in net.ways:
        if w["cls"] not in OVERVIEW:
            continue
        vs = [v for v in w["v"] if v in shared]
        pts = np.array([[net.vx[v] / Q, net.vz[v] / Q] for v in vs])
        if not any((int(x // TILE), int(z // TILE)) in kuwait for x, z in pts):
            continue
        pins = [0] + [k for k in range(1, len(vs) - 1) if meets[vs[k]] > 1] + [len(vs) - 1]
        keep = sorted({a + int(k) for a, b in zip(pins, pins[1:]) for k in dp(pts[a:b + 1], OVERVIEW_TOL)})
        q = np.round(pts[keep] * 10).astype("<i4")
        body += struct.pack("<BBHHH", CLS[w["cls"]], 0, S(w["name"]), S(w["ref"]), len(q)) + q.tobytes()
        n += 1
    sb = S.pack()
    return struct.pack("<IHHI", OMAGIC, 1, len(S.list), n) + sb + bytes(body)


def keep_ids(tiles, tdir):
    """A junction that was there in the tiles before keeps the number it had (they're counted off as they
    come, so one new junction would number all that follow it afresh: every tile's file another, and what
    the game picks by a junction's number - its bins, its yellow box - another too). New ones: after them all."""
    was, top = {}, 0
    for (i, j) in tiles:
        f = os.path.join(tdir, f"{i}_{j}.bin")
        if os.path.exists(f):
            for n in decode_tile(open(f, "rb").read())["nodes"]:
                top = max(top, n["id"])
                was.setdefault((n["x"], n["z"], n["y"], n["kind"]), set()).add(n["id"])
    if not was:
        return 0
    now = {}
    for t in tiles.values():
        for n in t["nodes"]:
            now.setdefault((n["x"], n["z"], n["y"], n["kind"]), set()).add(n["id"])
    new, taken = {}, set()
    for k, ids in now.items():
        for a, b in zip(sorted(ids), sorted(was.get(k, ()))):
            if a not in new and b not in taken:
                new[a] = b
                taken.add(b)
    kept = len(new)
    for ids in now.values():
        for a in sorted(ids):
            if a not in new:
                top += 1
                new[a] = top
    for t in tiles.values():
        # (a node may be one object in two tiles' lists: made afresh)
        t["nodes"] = sorted(({**n, "id": new[n["id"]]} for n in t["nodes"]), key=lambda n: n["id"])
        for r in t["roads"]:
            r["a"], r["b"] = new[r["a"]], new[r["b"]]
    return kept


def write_outputs(tiles, kuwait, T, borders, net, stats):
    tdir = os.path.join(OUT, "tiles")
    stats["nodes_kept"] = keep_ids(tiles, tdir)
    os.makedirs(tdir, exist_ok=True)
    for f in os.listdir(tdir):
        if f.endswith(".bin"):
            os.remove(os.path.join(tdir, f))
    listed = []
    total, biggest = 0, (0, None)
    for (i, j), t in sorted(tiles.items()):
        if not (t["roads"] or t["points"] or t["areas"] or t["coast"]):
            continue
        b = encode_tile(t)
        with open(os.path.join(tdir, f"{i}_{j}.bin"), "wb") as f:
            f.write(b)
        listed.append([i, j, len(b), len(t["roads"])])
        total += len(b)
        biggest = max(biggest, (len(b), f"{i}_{j}"))
    with open(os.path.join(OUT, "terrain.bin"), "wb") as f:
        f.write(T.astype("<i2").tobytes())
    ov = encode_overview(net, kuwait)
    with open(os.path.join(OUT, "overview.bin"), "wb") as f:
        f.write(ov)
    index = {
        "version": 1, "tile": TILE, "origin": {"lat": LAT0, "lon": LON0},
        "note": "built by tools/kuwait/build_streets.py from OpenStreetMap (© OpenStreetMap contributors, ODbL 1.0)",
        "tiles": listed,
        "ground": [[i, j, (tiles[(i, j)]["ground"] if (i, j) in tiles else g)] for (i, j), g in sorted(kuwait.items())],
        "terrain": {"x0": GX0, "z0": GZ0, "cell": CELL, "n": GN, "m": GM},
        "borders": borders,
    }
    with open(os.path.join(OUT, "index.json"), "w") as f:
        json.dump(index, f, separators=(",", ":"))
    stats["files"] = {"tiles": len(listed), "tile_bytes": total, "biggest_tile": biggest[1], "biggest_bytes": biggest[0],
                      "terrain_bytes": T.size * 2, "overview_bytes": len(ov),
                      "index_bytes": os.path.getsize(os.path.join(OUT, "index.json"))}


def build():
    t0 = time.time()
    stats = {}
    log("roads …")
    ways, points = load_roads()
    net = build_net(ways, stats)
    orient_roundabouts(net, stats)
    log(f"  {len(net.ways)} ways kept ({time.time() - t0:.0f} s)")
    log("land, sea and heights …")
    closed, opened = load_coast(stats)
    land = land_picture(closed, opened)
    island = land_picture(closed, opened, True)
    cty, borders_src = country_picture()
    h, _, _ = build_terrain(land, closed + opened, stats)
    T = np.round(h * 100).astype(np.int16)
    log("the graph …")
    densify(net)
    cr = find_crossings(net)
    cuts = []
    for n, (wa, ka, ta, wb, kb, sb) in enumerate(cr):
        cuts += [(wa, ka, ta, ("x", n)), (wb, kb, sb, ("x", n))]
    got = insert_points(net, cuts)
    pairs = [(lst[0][0], lst[0][1], lst[1][0], lst[1][1]) for key, lst in sorted(got.items(), key=lambda a: a[0][1])]
    snap_dead_ends(net, stats)
    join_ends(net, stats, standing())
    pairs = resolve_level_crossings(net, pairs, stats)
    log(f"  {len(cr)} crossings ({time.time() - t0:.0f} s)")
    log("heights …")
    y, ground, base, order = lay_heights(net, T, pairs, stats)
    from_tags = stats["heights"]["clear_from_tags"]
    pcs, node, deg = pieces_of(net)
    width0 = np.array([net.ways[w]["width"] for w, i0, i1 in pcs])
    width = width0.copy()
    log("overlaps …")
    # a slip road that starts to climb while still beside the road it leaves: that road rides up
    # with it until they part (and the heights are laid again)
    held = {}
    stats["held"] = []
    for rnd in range(3):
        hold = {}
        find_overlaps(net, pcs, width, y, hold=hold)
        new = {v: h for v, h in hold.items() if h > held.get(v, -1e9) + 0.05}
        stats["held"].append(len(new))
        if not new:
            break
        for v, h in new.items():
            held[v] = max(held.get(v, -1e9), h)
        y, ground, base, order = lay_heights(net, T, pairs, stats, held)
    stats["heights"]["clear_from_tags"] = from_tags
    ov = find_overlaps(net, pcs, width, y)
    narrow(width, width0, ov)
    ov2 = find_overlaps(net, pcs, width, y)
    stats["overlaps"] = {
        "pairs_found": len(ov), "tapers": sum(1 for o in ov.values() if o[4]),
        "narrowed_pieces": int((width < width0 - 1e-6).sum()),
        "left": sum(1 for o in ov2.values() if not o[4]),
        "left_list": sorted(([round(o[1], 2), round(o[3], 2), net.ways[pcs[p][0]]["cls"], net.ways[pcs[q][0]]["cls"],
                              net.ways[pcs[p][0]]["way"], net.ways[pcs[q][0]]["way"],
                              [round(v, 6) for v in to_ll(*o[2])]]
                             for (p, q), o in ov2.items() if not o[4]), key=lambda a: -a[0]),
    }
    sig = mark_signals(net, deg, node, points, stats)
    log(f"service roads … ({time.time() - t0:.0f} s)")
    n_main = len(net.ways)
    y, pcs, width, node, deg = add_service(net, load_service(ways, stats), T, y, pcs, width, stats)
    turning_heads(net, n_main, standing(), points, stats)
    log("tiles …")
    road_tiles = set()
    for w in net.ways:
        for v in w["v"][::8]:
            road_tiles.add((net.vx[v] // TQ, net.vz[v] // TQ))
    kuwait = tiles_of_kuwait(land, island, cty, road_tiles)
    tiles = assemble(net, pcs, width, y, deg, node, sig, kuwait, points, load_areas(stats), closed + opened, stats)
    borders = border_lines(borders_src, land)
    write_outputs(tiles, kuwait, T, borders, net, stats)
    stats["pieces"] = len(pcs)
    stats["seconds"] = round(time.time() - t0)
    with open(os.path.join(ROOT, "assets-src", "maps", ".cache", "build_streets_stats.json"), "w") as f:
        json.dump(stats, f, indent=1, default=float)
    return stats


def to_ll(x, z):
    """world m -> (lat, lon)"""
    return LAT0 - z / M_LAT, LON0 + x / M_LON


# ---------------------------------------------------------------- the whole-country check

def check():
    """read the written tiles back and check them all: pieces end at their nodes, edge nodes agree
    across tiles, no junction part-way along a piece, every crossing CLEAR, overlaps, connectivity"""
    t0 = time.time()
    index = json.load(open(os.path.join(OUT, "index.json")))
    tiles = {}
    total = 0
    for i, j, size, n in index["tiles"]:
        b = open(os.path.join(OUT, "tiles", f"{i}_{j}.bin"), "rb").read()
        assert len(b) == size
        total += size
        tiles[(i, j)] = decode_tile(b)
    res = {"tiles": len(tiles), "bytes": total, "terrain_bytes": os.path.getsize(os.path.join(OUT, "terrain.bin")),
           "overview_bytes": os.path.getsize(os.path.join(OUT, "overview.bin"))}
    big = max(index["tiles"], key=lambda t: t[2])
    res["biggest"] = f"{big[0]}_{big[1]}: {big[2]} bytes, {big[3]} pieces"
    problems = Counter()
    seen = {}
    occ = Counter()
    net = Net()
    pieces = []
    for (i, j), t in tiles.items():
        nodes = {n["id"]: n for n in t["nodes"]}
        for n in t["nodes"]:
            occ[n["id"]] += 1
            key = (n["x"], n["z"], n["y"])
            if seen.setdefault(n["id"], key) != key:
                problems["node differs between tiles"] += 1
        for r in t["roads"]:
            a, b = nodes[r["a"]], nodes[r["b"]]
            if (r["x"][0], r["z"][0], r["y"][0]) != (a["x"], a["z"], a["y"]):
                problems["piece doesn't start at its node"] += 1
            if (r["x"][-1], r["z"][-1], r["y"][-1]) != (b["x"], b["z"], b["y"]):
                problems["piece doesn't end at its node"] += 1
            for x, z in zip(r["x"], r["z"]):
                if not (i * TQ <= x <= (i + 1) * TQ and j * TQ <= z <= (j + 1) * TQ):
                    problems["point outside its tile"] += 1
            if r["a"] not in net.hash:
                net.hash[r["a"]] = len(net.vx)
                net.vx.append(a["x"]); net.vz.append(a["z"])
            if r["b"] not in net.hash:
                net.hash[r["b"]] = len(net.vx)
                net.vx.append(b["x"]); net.vz.append(b["z"])
            vs = [net.hash[r["a"]]] + [net.vertex(x, z, shared=False) for x, z in zip(r["x"][1:-1], r["z"][1:-1])] + [net.hash[r["b"]]]
            net.ways.append({"v": vs, "st": [0] * (len(vs) - 1), "layer": r["layer"], "cls": r["cls"], "way": r["way"]})
            pieces.append(r)
    for nid, k in occ.items():
        n = seen[nid]
    edge_bad = sum(1 for (i, j), t in tiles.items() for n in t["nodes"] if n["kind"] == "edge" and occ[n["id"]] != 2)
    if edge_bad:
        problems["edge node not in exactly two tiles"] += edge_bad
    # a service road's end abutting a street (on one of its points, not one of its nodes) meets it there:
    # that point of the street is the node
    svc = [r["cls"] == "service" for r in pieces]
    svc_end, main_end = {}, set()
    for w, sv in zip(net.ways, svc):
        for v in (w["v"][0], w["v"][-1]):
            if sv:
                svc_end[(net.vx[v], net.vz[v])] = v
            else:
                main_end.add((net.vx[v], net.vz[v]))
    for w, sv in zip(net.ways, svc):
        if not sv:
            # (its ends too: a street's end at a tile's edge is an edge node, the service road's end there the graph's)
            w["v"] = [svc_end.get((net.vx[v], net.vz[v]), v) for v in w["v"]]
    y = np.zeros(len(net.vx))
    for w, r in zip(net.ways, pieces):
        y[w["v"]] = np.asarray(r["y"]) / 100
    vx, vz = np.asarray(net.vx, float), np.asarray(net.vz, float)
    # junctions part-way: an interior point on another piece's node (a street's: the service roads only abut)
    node_at = {(net.vx[v], net.vz[v]) for v in net.hash.values()}
    for w, sv in zip(net.ways, svc):
        for v in w["v"][1:-1]:
            if (net.vx[v], net.vz[v]) in (node_at if sv else main_end):
                problems["a node part-way along a piece"] += 1
    # crossings
    cr = find_crossings(net)
    worst, crossings = [], {}
    for wa, ka, ta, wb, kb, sb in cr:
        A, Bw = net.ways[wa]["v"], net.ways[wb]["v"]
        ya = y[A[ka]] + (y[A[ka + 1]] - y[A[ka]]) * ta
        yb = y[Bw[kb]] + (y[Bw[kb + 1]] - y[Bw[kb]]) * sb
        px = vx[A[ka]] + (vx[A[ka + 1]] - vx[A[ka]]) * ta
        pz = vz[A[ka]] + (vz[A[ka + 1]] - vz[A[ka]]) * ta
        key = (min(wa, wb), max(wa, wb), round(px / Q, 1), round(pz / Q, 1))
        crossings[key] = min(crossings.get(key, 1e9), abs(ya - yb))
        if abs(ya - yb) < CLEAR:
            worst.append((round(abs(ya - yb), 2), [round(v, 6) for v in to_ll(px / Q, pz / Q)]))
    res["crossings"] = len(crossings)
    res["crossings_under_clear"] = sum(1 for v in crossings.values() if v < CLEAR)
    res["least_separation"] = round(min(crossings.values()), 2) if crossings else None
    res["unclear"] = sorted(set(map(lambda a: (a[0], tuple(a[1])), worst)))[:20]
    # overlaps (of the streets: a service road runs in under a street's edge, and is cut there)
    pcs = [(k, 0, len(w["v"]) - 1) for k, w in enumerate(net.ways) if not svc[k]]
    width = np.array([r["width"] for r, sv in zip(pieces, svc) if not sv])
    edge_v = {net.hash[n["id"]] for t in tiles.values() for n in t["nodes"] if n["kind"] == "edge" and n["id"] in net.hash}
    ov = find_overlaps(net, pcs, width, y, edge_v)
    res["overlaps"] = sum(1 for o in ov.values() if not o[4])
    res["tapers"] = sum(1 for o in ov.values() if o[4])
    # connectivity
    parent = {}

    def find(a):
        while parent.setdefault(a, a) != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    # (the streets': a service road abuts one without a node of its own there)
    streets = [r for r, sv in zip(pieces, svc) if not sv]
    for r in streets:
        ra, rb = find(r["a"]), find(r["b"])
        if ra != rb:
            parent[ra] = rb
    comp = Counter()
    km = 0.0
    for r in streets:
        L = float(np.hypot(np.diff(r["x"]), np.diff(r["z"])).sum()) / Q / 1000
        comp[find(r["a"])] += L
        km += L
    res["service_km"] = round(sum(float(np.hypot(np.diff(r["x"]), np.diff(r["z"])).sum()) / Q / 1000 for r, sv in zip(pieces, svc) if sv))
    res["km"] = round(km)
    res["components"] = len(comp)
    res["largest_component_share"] = round(max(comp.values()) / km, 4)
    # grades and heights
    g = []
    for r in pieces:
        L = np.hypot(np.diff(r["x"]), np.diff(r["z"])) / Q
        dyy = np.abs(np.diff(r["y"])) / 100
        m = L > 5
        if m.any():
            g.append((dyy[m] / L[m]).max())
    res["steepest_grade"] = round(float(max(g)), 3)
    res["grade_over_8pc"] = int(sum(1 for v in g if v > 0.08))
    ally = np.concatenate([np.asarray(r["y"]) for r in pieces]) / 100
    res["heights"] = [round(float(ally.min()), 2), round(float(ally.max()), 2)]
    # roundabouts: anticlockwise seen from above (a negative shoelace in x, z)
    by_way = defaultdict(list)
    for r in pieces:
        if r["roundabout"]:
            by_way[r["way"]].append(r)
    cw = closed = 0
    for wid, rs in by_way.items():
        ends = Counter()
        for r in rs:
            ends[r["a"]] += 1
            ends[r["b"]] += 1
        if all(c % 2 == 0 for c in ends.values()):
            closed += 1
            a = sum(float(np.sum(np.asarray(r["x"][:-1], float) * np.asarray(r["z"][1:], float) - np.asarray(r["x"][1:], float) * np.asarray(r["z"][:-1], float))) for r in rs)
            if a > 0:
                cw += 1
    res["closed_roundabouts"] = closed
    res["clockwise_roundabouts"] = cw
    res["problems"] = dict(problems)
    res["seconds"] = round(time.time() - t0)
    return res


def main():
    args = sys.argv[1:]
    if "--check-only" not in args:
        stats = build()
        show = {k: v for k, v in stats.items() if k != "overlaps"}
        log(json.dumps(show, indent=1, default=float))
        ov = dict(stats["overlaps"])
        lst = ov.pop("left_list")
        log("overlaps:", json.dumps(ov))
        for o in lst[:40]:
            log("   ", o)
    if "--check" in args or "--check-only" in args:
        log("check …")
        log(json.dumps(check(), indent=1, default=float))


if __name__ == "__main__":
    main()

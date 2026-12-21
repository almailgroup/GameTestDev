"""Real-size Kuwait: the outskirts' infrastructure, as 1 km tiles beside the street and building tiles.

    python3 -I tools/kuwait/build_infra.py            (about a minute; numpy)
    python3 -I tools/kuwait/build_infra.py --fetch    (downloads osm-infra.json.gz again first)

In: assets-src/maps/real/osm-infra.json.gz (OpenStreetMap, © OpenStreetMap contributors, ODbL 1.0: the
queries are QUERIES below, over Kuwait's box; Overpass API), osm-landuse.json.gz (the farmland, orchards
and nurseries), osm-buildings.json.gz (which storage tanks are buildings already), and what the game
already has: the street tiles (public/assets/real/tiles/, build_streets.py), the building tiles
(public/assets/real/buildings/, build_buildings.py), the terrain (terrain.bin) and the tile index.

What's made (everything placed clear of every carriageway and its shoulders, and of every building and
walled lot, nudged a little or left out where it can't be):
  - the power lines: every `power=line` / `minor_line` way's towers (`power=tower/pole/portal`), steel
    lattice pylons by the line's voltage (400, 275, 132 kV), concrete poles on the minor lines, gantries
    in the substations; each pylon turned to the line, the spans between them with the sag each may have
    (so the lowest wire clears every road it crosses by CLEAR and the ground by GROUND_CLEAR, a pylon
    made taller where it must)
  - the substations: a fence round each yard (gaps where a road runs in), transformers and gantries in
    it, a control building where it has none
  - the power stations: stacks at their mapped chimneys (or a row of them), a turbine hall where the
    buildings have none; the solar farms' rows of panels
  - oil and gas: surface pipelines (`man_made=pipeline`, not underground) cut where they pass under a
    road; every wellhead (`man_made=petroleum_well`), fenced, some with a beam pump; the storage tanks
    that aren't buildings already; the flares (`man_made=flare`) and chimneys; the gathering centres'
    fences (`industrial=oil`), with vessels and a flare where the map has none
  - the farms: a wall round each mapped plot (`landuse=farmland/orchard/plant_nursery/farmyard`) with a
    gate on the side nearest a road, a farmhouse and sheds by it, rows of plastic greenhouses, a field
    of sprinkler lines; the big mapped farmlands (over FARM_SPLIT) split into walled plots of their own
    (the plots between tracks, as Abdali's are), some with a centre-pivot rig over a round field
  - the ground the trees mustn't take (flora/plan.ts reads it): the greenhouses, the yards, the pads,
    the pivots' fields, the walls

Out (public/assets/real/infra/):
  {i}_{j}.bin    a tile's pieces (each is in the tile its anchor is in; a reserved polygon in every
                 tile it touches): the format is in src/world/real/infra/data.ts (decodeInfra)
  index.json     the tiles there are (i, j, bytes) and the counts; the flares (x, z, the stack's height)
                 and the aviation lights (x, z, height), for the whole country at once (RealInfra.ts's
                 lights seen from afar)
  (and the lorries' bays in the park by the Nuwaiseeb border post, as spots: NUWAISEEB_PARK)
"""
import gzip, json, math, os, struct, sys, time, urllib.parse, urllib.request
from collections import Counter, defaultdict
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import build_streets as bs  # noqa: E402  (the street tiles' reader and the projection)

ROOT, SRC = bs.ROOT, bs.SRC
REAL = os.path.join(ROOT, "public", "assets", "real")
OUT = os.path.join(REAL, "infra")
TILE = 1000.0

ENDPOINTS = ["https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass-api.de/api/interpreter"]
BOX = "[bbox:28.45,46.5,30.15,48.7]"
# (split up: the servers time out on one big query)
QUERIES = [
    'way["power"~"^(line|minor_line|cable)$"];way["power"~"^(substation|plant|generator|switch)$"];relation["power"~"^(substation|plant)$"];node["power"~"^(substation|plant)$"];',
    'node["power"~"^(tower|pole|portal|terminal)$"];',
    'way["man_made"="pipeline"];',
    'node["man_made"="petroleum_well"];',
    'way["man_made"="storage_tank"];',
    'node["man_made"~"^(flare|chimney)$"];way["man_made"~"^(flare|chimney)$"];',
    'way["landuse"~"^(industrial|oilfield)$"];relation["landuse"~"^(industrial|oilfield)$"];',
    'node["barrier"="border_control"];way["barrier"="border_control"];',
]


def log(*a):
    print(*a, flush=True)


def fetch():
    """every query in turn (each from the first server that answers), the elements together, deduplicated"""
    seen, out = set(), []
    for q in QUERIES:
        body = urllib.parse.urlencode({"data": f"[out:json][timeout:300]{BOX};({q});out geom;"}).encode()
        got = None
        for attempt in range(8):
            url = ENDPOINTS[attempt % len(ENDPOINTS)]
            try:
                req = urllib.request.Request(url, data=body, headers={"User-Agent": "nation965-build/1.0"})
                d = json.loads(urllib.request.urlopen(req, timeout=400).read())
                if "elements" not in d:
                    raise ValueError("no elements")
                got = d["elements"]
                break
            except Exception as e:  # (busy: wait, then the next server)
                log(f"  {url}: {e}")
                time.sleep(15)
        if got is None:
            raise SystemExit(f"couldn't fetch: {q}")
        log(f"{q[:60]}…  {len(got)} elements")
        for e in got:
            k = (e["type"], e["id"])
            if k not in seen:
                seen.add(k)
                out.append(e)
    with gzip.open(os.path.join(SRC, "osm-infra.json.gz"), "wt", encoding="utf-8") as f:
        json.dump({"elements": out}, f, separators=(",", ":"))
    log(f"osm-infra.json.gz: {len(out)} elements")


# ---------------------------------------------------------------- the format (src/world/real/infra/data.ts)

MAGIC = 0x31494B52  # "RKI1"
QP = 16             # positions: int16 of 1/16 m from the tile's corner
# pylons' kinds
L400, L275, L132, POLE, GANTRY = 0, 1, 2, 3, 4
PYLON_H = {L400: 52.0, L275: 46.0, L132: 38.0, POLE: 11.0, GANTRY: 16.0}
# walls' kinds
W_FARM, W_FENCE, W_CHAIN = 0, 1, 2
# props' kinds
(P_WELL, P_PUMP, P_TANK, P_FLARE, P_TRANSFORMER, P_GANTRY_ROW, P_CONTROL, P_HALL, P_STACK, P_GREENHOUSE, P_SHED,
 P_FARMHOUSE, P_GATE, P_PIVOT, P_SPRINKLER, P_SOLAR, P_VESSEL, P_SPOT) = range(18)
# a vehicle's spot (P_SPOT's `a`): 0 car, 1 pickup, 2 truck (left empty: the game's vehicles are its catalog's)
SPOT_CAR, SPOT_PICKUP, SPOT_TRUCK = 0, 1, 2

# the clearances
ROAD_SIDE = 4.0          # m past a carriageway's edge that's its shoulder or pavement (nothing stands there)
CLEAR = {"motorway": 10.0, "trunk": 10.0, "primary": 9.0, "motorway_link": 9.0, "trunk_link": 9.0}
CLEAR_DEFAULT = 8.0      # m: the lowest wire over a road's surface (deck) where it crosses
GROUND_CLEAR = 7.0       # m: the lowest wire over the ground anywhere along a span
SAG = 0.032              # a span's sag, of its length (before the clearances)
FARM_SPLIT = 600000.0    # m²: a mapped farmland bigger than this is a district of plots (flora plants up to this)
FARM_MAX = 30e6          # m²: and bigger than this, not Kuwait's (the Zubair-Rumaila-Safwan farms polygon)


def lattice_arms(h):
    """a lattice pylon's conductors' attachment points (local x across the line, y), lowest first; and its earth wire"""
    pts = []
    for fy, fh in ((0.62, 0.17), (0.75, 0.21), (0.88, 0.15)):
        for s in (-1, 1):
            pts.append((s * fh * h, fy * h - 0.06 * h))
    return pts, (0.0, h)


def attach(kind, h):
    """(conductors, earth wire or None): src/world/real/infra/data.ts attachPoints, the same"""
    if kind in (L400, L275, L132):
        return lattice_arms(h)
    if kind == POLE:
        return [(-1.3, h - 0.35), (1.3, h - 0.35), (0.0, h + 0.25)], None
    return [(-5.0, h - 1.5), (-3.0, h - 1.5), (-1.0, h - 1.5), (1.0, h - 1.5), (3.0, h - 1.5), (5.0, h - 1.5)], (0.0, h + 1.0)


def lowest(kind, h):
    return min(y for _, y in attach(kind, h)[0])


# ---------------------------------------------------------------- the inputs

def load_index():
    idx = json.load(open(os.path.join(REAL, "index.json")))
    ground = {(i, j): g for i, j, g in idx["ground"]}
    road_tiles = {(i, j) for i, j, _, _ in idx["tiles"]}
    T = idx["terrain"]
    h = np.frombuffer(open(os.path.join(REAL, "terrain.bin"), "rb").read(), "<i2").astype(np.float32).reshape(T["m"], T["n"]) / 100.0
    return ground, road_tiles, T, h


class Terrain:
    def __init__(self, T, h):
        self.x0, self.z0, self.cell, self.n, self.m, self.h = T["x0"], T["z0"], T["cell"], T["n"], T["m"], h

    def at(self, x, z):
        """the same bilinear sampler as TerrainGrid.heightAt"""
        fx = min(max((x - self.x0) / self.cell, 0), self.n - 1)
        fz = min(max((z - self.z0) / self.cell, 0), self.m - 1)
        c, r = min(int(fx), self.n - 2), min(int(fz), self.m - 2)
        tx, tz = fx - c, fz - r
        h = self.h
        return float((h[r, c] * (1 - tx) + h[r, c + 1] * tx) * (1 - tz) + (h[r + 1, c] * (1 - tx) + h[r + 1, c + 1] * tx) * tz)


def decode_buildings(b):
    """a building tile's bytes (src/world/real/blocks/decode.ts decodeBuildings): [(kind, ring, lot)]"""
    magic, ver, i, j, ns, nb, npts = struct.unpack_from("<IHhhHII", b, 0)
    assert magic == 0x31424B52 and ver == 1
    off = 32
    for _ in range(ns):
        (L,) = struct.unpack_from("<H", b, off)
        off += 2 + L
    heads = [struct.unpack_from("<BBHBBBBH", b, off + 20 * k) for k in range(nb)]
    p = off + nb * 20
    ox, oz = i * TILE, j * TILE
    pts = np.frombuffer(b, "<i2", npts * 2, p).reshape(-1, 2).astype(np.float64) / 16.0
    pts[:, 0] += ox
    pts[:, 1] += oz
    out, q = [], 0
    for (kind, _lv, _h, _fl, _g, n, m, _nm) in heads:
        ring = pts[q:q + n]
        q += n
        lot = pts[q:q + m] if m else None
        q += m
        out.append((kind, ring, lot))
    return out


class World:
    """what's there already: the roads (carriageways with their widths and heights) and the buildings and lots, by tile"""

    def __init__(self, ground, road_tiles, terrain):
        self.ground, self.road_tiles, self.terrain = ground, road_tiles, terrain
        self.roads, self.blds = {}, {}
        # the land border (index.json's), and the tiles by it: on those, which side of it a point is
        self.border = []
        for line in json.load(open(os.path.join(REAL, "index.json"))).get("borders", []):
            self.border += [(line[k][0], line[k][1], line[k + 1][0], line[k + 1][1]) for k in range(len(line) - 1)]
        self.by_border = set()
        for ax, az, bx, bz in self.border:
            n = max(1, int(math.hypot(bx - ax, bz - az) / 200))
            for q in range(n + 1):
                i, j = math.floor((ax + (bx - ax) * q / n) / TILE), math.floor((az + (bz - az) * q / n) / TILE)
                self.by_border |= {(i + a, j + b) for a in (-1, 0, 1) for b in (-1, 0, 1)}

    def abroad(self, x, z):
        """over the land border (the line from here to Safat crosses it an odd number of times)"""
        n = 0
        for ax, az, bx, bz in self.border:
            d1 = (bx - ax) * (0 - az) - (bz - az) * (0 - ax)
            d2 = (bx - ax) * (z - az) - (bz - az) * (x - ax)
            if d1 * d2 >= 0:
                continue
            d3 = (x - 0) * (az - 0) - (z - 0) * (ax - 0)
            d4 = (x - 0) * (bz - 0) - (z - 0) * (bx - 0)
            if d3 * d4 < 0:
                n += 1
        return n % 2 == 1

    def kuwait(self, x, z):
        """on one of Kuwait's tiles, on land (the land and the coast tiles, above the sea), this side of the border"""
        k = (math.floor(x / TILE), math.floor(z / TILE))
        g = self.ground.get(k)
        return g in (1, 2) and self.terrain.at(x, z) > 0.3 and not (k in self.by_border and self.abroad(x, z))

    def tile_roads(self, k):
        r = self.roads.get(k)
        if r is None:
            segs = []
            if k in self.road_tiles:
                t = bs.decode_tile(open(os.path.join(REAL, "tiles", f"{k[0]}_{k[1]}.bin"), "rb").read())
                for rd in t["roads"]:
                    if rd["tunnel"]:
                        continue
                    xs = np.array(rd["x"], float) / bs.Q
                    zs = np.array(rd["z"], float) / bs.Q
                    ys = np.array(rd["y"], float) / 100.0
                    half = max(1.2, rd["width"] / 2)
                    side = 1.0 if rd["cls"] == "service" else ROAD_SIDE
                    clr = CLEAR.get(rd["cls"], CLEAR_DEFAULT)
                    for q in range(len(xs) - 1):
                        segs.append((xs[q], zs[q], xs[q + 1], zs[q + 1], half, side, ys[q], ys[q + 1], clr))
            r = np.array(segs, float).reshape(-1, 9)
            self.roads[k] = r
        return r

    def tile_blds(self, k):
        b = self.blds.get(k)
        if b is None:
            b = []
            f = os.path.join(REAL, "buildings", f"{k[0]}_{k[1]}.bin")
            if os.path.exists(f):
                for kind, ring, lot in decode_buildings(open(f, "rb").read()):
                    for poly, is_lot in ((ring, False), (lot, True)):
                        if poly is None or len(poly) < 3:
                            continue
                        b.append((poly, poly[:, 0].min(), poly[:, 1].min(), poly[:, 0].max(), poly[:, 1].max(), is_lot))
            self.blds[k] = b
        return b

    def near_roads(self, x0, z0, x1, z1, pad=60.0):
        out = []
        for i in range(math.floor((x0 - pad) / TILE), math.floor((x1 + pad) / TILE) + 1):
            for j in range(math.floor((z0 - pad) / TILE), math.floor((z1 + pad) / TILE) + 1):
                r = self.tile_roads((i, j))
                if len(r):
                    out.append(r)
        if not out:
            return np.zeros((0, 9))
        a = np.concatenate(out)
        m = (np.minimum(a[:, 0], a[:, 2]) < x1 + pad) & (np.maximum(a[:, 0], a[:, 2]) > x0 - pad) & \
            (np.minimum(a[:, 1], a[:, 3]) < z1 + pad) & (np.maximum(a[:, 1], a[:, 3]) > z0 - pad)
        return a[m]

    def road_gap(self, x, z, segs=None):
        """how far (x, z) is past the nearest road's shoulder (− on it), m (99: none near)"""
        a = self.near_roads(x, z, x, z) if segs is None else segs
        if not len(a):
            return 99.0
        d = seg_dist(x, z, a[:, 0], a[:, 1], a[:, 2], a[:, 3]) - a[:, 4] - a[:, 5]
        return float(d.min())

    def in_building(self, x, z, m=0.0, lots=True):
        """in a building (within m of its outline), or in a walled lot"""
        for i in range(math.floor((x - 40) / TILE), math.floor((x + 40) / TILE) + 1):
            for j in range(math.floor((z - 40) / TILE), math.floor((z + 40) / TILE) + 1):
                for poly, bx0, bz0, bx1, bz1, is_lot in self.tile_blds((i, j)):
                    if is_lot and not lots:
                        continue
                    mm = 0.5 if is_lot else m
                    if x < bx0 - mm or x > bx1 + mm or z < bz0 - mm or z > bz1 + mm:
                        continue
                    if inside(x, z, poly) or (mm > 0 and ring_dist(x, z, poly) < mm):
                        return True
        return False

    def clear(self, x, z, road=0.0, bld=1.0, lots=True):
        return self.kuwait(x, z) and self.road_gap(x, z) > road and not self.in_building(x, z, bld, lots)

    def rect_clear(self, cx, cz, yaw, a, b, road=1.0, bld=1.5):
        """a turned rectangle (half sizes a across, b along) clear: its corners, edges' middles and middle"""
        c, s = math.cos(yaw), math.sin(yaw)
        for u, v in ((0, 0), (-1, -1), (1, -1), (1, 1), (-1, 1), (0, -1), (0, 1), (-1, 0), (1, 0), (-0.5, 0), (0.5, 0), (0, 0.5), (0, -0.5)):
            x, z = cx + u * a * c + v * b * s, cz - u * a * s + v * b * c
            if not self.clear(x, z, road, bld):
                return False
        return True


def seg_dist(px, pz, ax, az, bx, bz):
    dx, dz = bx - ax, bz - az
    L2 = dx * dx + dz * dz
    t = np.clip(((px - ax) * dx + (pz - az) * dz) / np.where(L2 > 0, L2, 1), 0, 1)
    return np.hypot(ax + dx * t - px, az + dz * t - pz)


def inside(x, z, r):
    c = False
    n = len(r)
    for a in range(n):
        xa, za = r[a]
        xb, zb = r[a - 1]
        if (za > z) != (zb > z) and x < (xb - xa) * (z - za) / (zb - za) + xa:
            c = not c
    return c


def ring_dist(x, z, r):
    a = np.asarray(r)
    b = np.roll(a, -1, axis=0)
    return float(seg_dist(x, z, a[:, 0], a[:, 1], b[:, 0], b[:, 1]).min())


def area(r):
    a = np.asarray(r)
    return 0.5 * float(np.sum(a[:, 0] * np.roll(a[:, 1], -1) - np.roll(a[:, 0], -1) * a[:, 1]))


def min_rect(r):
    """the smallest rectangle round a ring: middle, yaw (of its long side, as atan2(dx, dz)), half long, half short"""
    a = np.asarray(r, float)
    best = None
    for k in range(len(a)):
        e = a[(k + 1) % len(a)] - a[k]
        L = math.hypot(*e)
        if L < 1e-6:
            continue
        u = e / L
        v = np.array([-u[1], u[0]])
        pu, pv = a @ u, a @ v
        w, d = pu.max() - pu.min(), pv.max() - pv.min()
        if best is None or w * d < best[0]:
            c = u * (pu.max() + pu.min()) / 2 + v * (pv.max() + pv.min()) / 2
            if w >= d:
                best = (w * d, c, math.atan2(u[0], u[1]), w / 2, d / 2)
            else:
                best = (w * d, c, math.atan2(v[0], v[1]), d / 2, w / 2)
    _, c, yaw, hl, hs = best
    return float(c[0]), float(c[1]), yaw, hl, hs


def hash01(*a):
    h = 2166136261
    for v in a:
        for ch in str(v).encode():
            h = ((h ^ ch) * 16777619) & 0xFFFFFFFF
    h ^= h >> 15
    h = (h * 0x85EBCA6B) & 0xFFFFFFFF
    h ^= h >> 13
    return h / 4294967296.0


class Rnd:
    def __init__(self, *seed):
        self.s = int(hash01(*seed) * 4294967296) or 1

    def __call__(self):
        self.s = (self.s * 1103515245 + 12345) & 0x7FFFFFFF
        return self.s / 2147483648.0


def ll(p):
    return bs.world(p["lon"], p["lat"])


def ring_of(e):
    g = e.get("geometry") or []
    pts = [tuple(map(float, ll(p))) for p in g if p]
    if len(pts) > 2 and pts[0] == pts[-1]:
        pts = pts[:-1]
    return np.array(pts, float) if len(pts) >= 3 else None


def rings_of(e):
    """a way's ring, or a multipolygon relation's outer rings (each way of it a ring, where it closes)"""
    if e["type"] == "way":
        r = ring_of(e)
        return [r] if r is not None else []
    out = []
    for m in e.get("members", []):
        if m.get("role") == "outer" and m.get("geometry"):
            g = m["geometry"]
            if len(g) > 3 and g[0] == g[-1]:
                r = np.array([tuple(map(float, ll(p))) for p in g[:-1]], float)
                out.append(r)
    return out


# ---------------------------------------------------------------- the output, by tile

class Out:
    def __init__(self):
        self.t = defaultdict(lambda: {"pylons": [], "spans": [], "walls": [], "props": [], "pipes": [], "keep": [], "segs": []})
        self.stats = Counter()

    def tile(self, x, z):
        return self.t[(math.floor(x / TILE), math.floor(z / TILE))]

    def pylon(self, p):
        self.tile(p["x"], p["z"])["pylons"].append(p)

    def span(self, a, b, sag, flags):
        mx, mz = (a["x"] + b["x"]) / 2, (a["z"] + b["z"]) / 2
        self.tile(mx, mz)["spans"].append((a, b, sag, flags))

    def wall(self, ax, az, bx, bz, kind, h):
        self.tile((ax + bx) / 2, (az + bz) / 2)["walls"].append((ax, az, bx, bz, kind, h))
        self.stats[f"walls {kind}"] += 1
        # (the trees keep a little off a wall)
        self.keep_seg(ax, az, bx, bz)

    def keep_seg(self, ax, az, bx, bz):
        for k in tiles_touched([(ax, az), (bx, bz)], 2):
            self.t[k]["segs"].append((ax, az, bx, bz))

    def prop(self, kind, x, z, yaw=0.0, a=0.0, b=0.0, c=0.0):
        self.tile(x, z)["props"].append((kind, x, z, yaw, a, b, c))
        self.stats[f"props {kind}"] += 1

    def pipe(self, ax, az, bx, bz, r, n, flags):
        self.tile((ax + bx) / 2, (az + bz) / 2)["pipes"].append((ax, az, bx, bz, r, n, flags))

    def keep(self, ring):
        """ground the trees keep off"""
        if len(ring) < 3 or len(ring) > 255:
            return
        for k in tiles_touched(ring, 1):
            self.t[k]["keep"].append(ring)

    def keep_rect(self, cx, cz, yaw, a, b):
        c, s = math.cos(yaw), math.sin(yaw)
        self.keep([(cx + u * a * c + v * b * s, cz - u * a * s + v * b * c) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))])

    def keep_circle(self, cx, cz, r, n=16):
        self.keep([(cx + math.cos(t * 2 * math.pi / n) * r, cz + math.sin(t * 2 * math.pi / n) * r) for t in range(n)])


def tiles_touched(pts, pad):
    a = np.asarray(pts, float)
    out = []
    for i in range(math.floor((a[:, 0].min() - pad) / TILE), math.floor((a[:, 0].max() + pad) / TILE) + 1):
        for j in range(math.floor((a[:, 1].min() - pad) / TILE), math.floor((a[:, 1].max() + pad) / TILE) + 1):
            out.append((i, j))
    return out


def q16(v, o):
    return max(-32768, min(32767, int(round((v - o) * QP))))


def angle16(a):
    return int(round((a % (2 * math.pi)) / (2 * math.pi) * 65536)) % 65536


def u16(v, k=10):
    return max(0, min(65535, int(round(v * k))))


def encode(i, j, t):
    ox, oz = i * TILE, j * TILE
    b = bytearray(struct.pack("<IHhhHHHHHHH", MAGIC, 1, i, j, len(t["pylons"]), len(t["spans"]), len(t["walls"]),
                              len(t["props"]), len(t["pipes"]), len(t["keep"]), len(t["segs"])))
    b += bytes(32 - len(b))
    for p in t["pylons"]:
        b += struct.pack("<hhHBBBB", q16(p["x"], ox), q16(p["z"], oz), angle16(p["yaw"]), p["kind"], min(255, int(round(p["h"]))), p.get("flags", 0), 0)
    for a, c, sag, fl in t["spans"]:
        b += struct.pack("<hhhhHHBBBBBB", q16(a["x"], ox), q16(a["z"], oz), q16(c["x"], ox), q16(c["z"], oz), angle16(a["yaw"]), angle16(c["yaw"]),
                         a["kind"], c["kind"], min(255, int(round(a["h"]))), min(255, int(round(c["h"]))), min(255, int(round(sag * 4))), fl)
    for ax, az, bx, bz, kind, h in t["walls"]:
        b += struct.pack("<hhhhBB", q16(ax, ox), q16(az, oz), q16(bx, ox), q16(bz, oz), kind, min(255, int(round(h * 10))))
    for kind, x, z, yaw, a, c, d in t["props"]:
        b += struct.pack("<BBhhHHHH", kind, 0, q16(x, ox), q16(z, oz), angle16(yaw), u16(a), u16(c), u16(d))
    for ax, az, bx, bz, r, n, fl in t["pipes"]:
        b += struct.pack("<hhhhBBBB", q16(ax, ox), q16(az, oz), q16(bx, ox), q16(bz, oz), min(255, int(round(r * 100))), n, fl, 0)
    for ring in t["keep"]:
        b += struct.pack("<B", len(ring))
        for x, z in ring:
            b += struct.pack("<hh", q16(x, ox), q16(z, oz))
    for ax, az, bx, bz in t["segs"]:
        b += struct.pack("<hhhh", q16(ax, ox), q16(az, oz), q16(bx, ox), q16(bz, oz))
    return bytes(b)


# ---------------------------------------------------------------- the power lines

def voltage_kind(tags):
    if tags.get("power") == "minor_line":
        return POLE
    vs = []
    for v in str(tags.get("voltage", "")).split(";"):
        try:
            vs.append(float(v))
        except ValueError:
            pass
    v = max(vs) if vs else 132000.0
    return L400 if v >= 380000 else L275 if v >= 220000 else L132 if v >= 90000 else POLE


def nudge(W, x, z, dx, dz, road, bld, reach=60.0):
    """the nearest clear point to (x, z): along (dx, dz) first (a line stays straight), then across it"""
    if W.clear(x, z, road, bld):
        return x, z
    nx, nz = -dz, dx
    for s in np.arange(4.0, reach + 0.1, 4.0):
        for sg in (1, -1):
            px, pz = x + dx * s * sg, z + dz * s * sg
            if W.clear(px, pz, road, bld):
                return px, pz
    for s in np.arange(3.0, 18.1, 3.0):
        for sg in (1, -1):
            px, pz = x + nx * s * sg, z + nz * s * sg
            if W.clear(px, pz, road, bld):
                return px, pz
    return None


def power(els, W, out, subs):
    towers = {e["id"]: e["tags"].get("power") for e in els if e["type"] == "node" and e.get("tags", {}).get("power") in ("tower", "pole", "portal", "terminal")}
    lines = [e for e in els if e["type"] == "way" and e.get("tags", {}).get("power") in ("line", "minor_line")
             and e["tags"].get("location") not in ("underground", "underwater") and e.get("geometry")]
    node_xy, node_kind, node_ways = {}, {}, defaultdict(list)
    for e in lines:
        k = voltage_kind(e["tags"])
        for nid, p in zip(e["nodes"], e["geometry"]):
            node_xy[nid] = tuple(map(float, ll(p)))
            # (the bigger line's pylon where two share one)
            node_kind[nid] = min(node_kind.get(nid, 9), k)
            node_ways[nid].append(e["id"])
    sub_rings = [(r, r[:, 0].min(), r[:, 1].min(), r[:, 0].max(), r[:, 1].max()) for r in subs]

    def in_sub(x, z):
        return any(x0 <= x <= x1 and z0 <= z <= z1 and inside(x, z, r) for r, x0, z0, x1, z1 in sub_rings)

    pylons = {}
    for e in lines:
        g = [node_xy[n] for n in e["nodes"]]
        for q, nid in enumerate(e["nodes"]):
            if nid in pylons:
                continue
            x, z = node_xy[nid]
            if not W.kuwait(x, z):
                pylons[nid] = None
                continue
            a, b = g[max(0, q - 1)], g[min(len(g) - 1, q + 1)]
            dx, dz = b[0] - a[0], b[1] - a[1]
            L = math.hypot(dx, dz) or 1.0
            dx, dz = dx / L, dz / L
            kind = node_kind[nid]
            if towers.get(nid) in ("portal", "terminal") or in_sub(x, z):
                kind = GANTRY
            elif towers.get(nid) == "pole" and kind != POLE and voltage_kind(e["tags"]) == L132:
                kind = L132
            # (clear of the carriageways and their shoulders by the pylon's own spread, of the buildings by a few metres)
            spread = {L400: 6.0, L275: 5.5, L132: 4.5, POLE: 1.0, GANTRY: 7.0}[kind]
            at = nudge(W, x, z, dx, dz, spread, spread + 1.5, 40.0 if kind != POLE else 16.0)
            if at is None:
                out.stats["pylons left out (no room)"] += 1
                pylons[nid] = None
                continue
            if at != (x, z):
                out.stats["pylons moved"] += 1
            pylons[nid] = {"x": at[0], "z": at[1], "kind": kind, "h": PYLON_H[kind], "dirs": [], "id": nid}
    # the spans, along each line, between the pylons it kept
    spans = []
    seen = set()
    for e in lines:
        kept = [pylons[n] for n in e["nodes"] if pylons.get(n)]
        for a, b in zip(kept, kept[1:]):
            if a is b:
                continue
            key = tuple(sorted((a["id"], b["id"])))
            if key in seen:
                continue
            L = math.hypot(b["x"] - a["x"], b["z"] - a["z"])
            if L < 4 or L > 1900:
                continue
            seen.add(key)
            d = ((b["x"] - a["x"]) / L, (b["z"] - a["z"]) / L)
            a["dirs"].append(d)
            b["dirs"].append(d)
            spans.append([a, b, L])
    for p in pylons.values():
        if not p:
            continue
        if p["dirs"]:
            # (turned to the line: the bisector of its spans, each taken the same way round)
            d0 = p["dirs"][0]
            sx = sum(d[0] if d[0] * d0[0] + d[1] * d0[1] >= 0 else -d[0] for d in p["dirs"][:2])
            sz = sum(d[1] if d[0] * d0[0] + d[1] * d0[1] >= 0 else -d[1] for d in p["dirs"][:2])
            p["yaw"] = math.atan2(sx, sz)
        else:
            p["yaw"] = 0.0
        p["base"] = W.terrain.at(p["x"], p["z"])
    # the sag each span may have: its lowest wire over every road it crosses, and over the ground
    for s in spans:
        a, b, L = s
        sag = sag_for(W, a, b, L)
        if sag is None:
            # (too low even taut: both pylons taller, a body extension, until it clears)
            for _ in range(8):
                a["h"] = min(a["h"] + 4, PYLON_H[a["kind"]] + 30)
                b["h"] = min(b["h"] + 4, PYLON_H[b["kind"]] + 30)
                sag = sag_for(W, a, b, L)
                if sag is not None:
                    break
            out.stats["pylons raised"] += 1
            if sag is None:
                out.stats["spans too low (left out)"] += 1
                s.append(None)
                continue
        s.append(sag)
    # (raising a pylon for one span changes its other spans' wires: their sag again, where it's less now)
    for s in spans:
        if s[3] is not None:
            again = sag_for(W, s[0], s[1], s[2])
            s[3] = min(s[3], again) if again is not None else s[3]
    n = 0
    for p in pylons.values():
        if p and p["dirs"]:
            # (a tall one by a big road, or a very tall one: its red aviation light)
            p["flags"] = 1 if p["h"] >= 60 else 0
            out.pylon(p)
            n += 1
    for a, b, L, sag in spans:
        if sag is None:
            continue
        # (marker balls on the earth wire of a long span over a big road)
        fl = 1 if L > 250 and crosses_big(W, a, b) else 0
        out.span(a, b, sag, fl)
        out.stats["spans"] += 1
    out.stats["pylons"] = n


def crosses_big(W, a, b):
    segs = W.near_roads(min(a["x"], b["x"]), min(a["z"], b["z"]), max(a["x"], b["x"]), max(a["z"], b["z"]), 5)
    for s in segs:
        if s[8] >= 10.0 and seg_cross(a["x"], a["z"], b["x"], b["z"], s[0], s[1], s[2], s[3]) is not None:
            return True
    return False


def seg_cross(ax, az, bx, bz, cx, cz, dx, dz):
    rx, rz, sx, sz = bx - ax, bz - az, dx - cx, dz - cz
    den = rx * sz - rz * sx
    if abs(den) < 1e-9:
        return None
    t = ((cx - ax) * sz - (cz - az) * sx) / den
    u = ((cx - ax) * rz - (cz - az) * rx) / den
    return (t, u) if 0 <= t <= 1 and 0 <= u <= 1 else None


def sag_for(W, a, b, L):
    """the most a span may sag, under SAG of its length (None: its lowest wire won't clear even taut)"""
    ya = a["base"] + lowest(a["kind"], a["h"])
    yb = W.terrain.at(b["x"], b["z"]) + lowest(b["kind"], b["h"])
    want = min(SAG * L, 0.3 * min(a["h"], b["h"]))
    if a["kind"] == POLE or b["kind"] == POLE:
        want = min(want, 2.5)
    lim = want
    need = []
    # (the ground under it, every 20 m)
    n = max(2, int(L / 20))
    for k in range(1, n):
        t = k / n
        g = W.terrain.at(a["x"] + (b["x"] - a["x"]) * t, a["z"] + (b["z"] - a["z"]) * t)
        need.append((t, g + GROUND_CLEAR))
    # (each road it crosses: over its surface there, by the road's clearance)
    segs = W.near_roads(min(a["x"], b["x"]), min(a["z"], b["z"]), max(a["x"], b["x"]), max(a["z"], b["z"]), 5)
    for s in segs:
        c = seg_cross(a["x"], a["z"], b["x"], b["z"], s[0], s[1], s[2], s[3])
        if c is None:
            # (it may pass over the road's edge without crossing its middle line: near enough to count)
            continue
        t, u = c
        ry = s[6] + (s[7] - s[6]) * u
        # (a margin for the ground the game lays by the roads being a little higher than the terrain)
        need.append((t, ry + s[8] + 1.0))
    for t, y in need:
        line = ya + (yb - ya) * t
        room = line - y
        k = 4 * t * (1 - t)
        if room < 0:
            return None
        lim = min(lim, room / k if k > 1e-6 else lim)
    return max(0.0, lim)


# ---------------------------------------------------------------- substations, power stations

def substations(els, W, out):
    rings = []
    for e in els:
        if e.get("tags", {}).get("power") != "substation" or e["type"] == "node":
            continue
        for r in rings_of(e):
            A = abs(area(r))
            if A < 150 or A > 400000:
                continue
            cx, cz = float(r[:, 0].mean()), float(r[:, 1].mean())
            if not W.kuwait(cx, cz):
                continue
            rings.append(r)
            fence(W, out, r, W_FENCE, 2.6, e["id"])
            out.keep(r.tolist())
            # inside: the transformers in a row along its long side, the gantries behind them; a control building
            mx, mz, yaw, hl, hs = min_rect(r)
            if hs < 9:
                continue
            c, s = math.cos(yaw), math.sin(yaw)
            at = lambda u, v: (mx + v * c + u * s, mz - v * s + u * c)  # (u along the long side, v across)
            n = 0
            for u in np.arange(-hl + 10, hl - 9, 16.0):
                x, z = at(u, -hs * 0.35)
                if inside(x, z, r) and W.rect_clear(x, z, yaw, 3.5, 3.0, 2.0, 2.0) and n < 12:
                    out.prop(P_TRANSFORMER, x, z, yaw, 6.0, 4.5, 4.5)
                    n += 1
            if hs > 16:
                for u in np.arange(-hl + 12, hl - 11, 24.0):
                    x, z = at(u, hs * 0.25)
                    if inside(x, z, r) and W.rect_clear(x, z, yaw, 8.0, 1.5, 2.0, 2.0):
                        out.prop(P_GANTRY_ROW, x, z, yaw, 16.0, 0, 14.0)
            # (a control building, if there's no building in the yard)
            has = any(W.in_building(float(x), float(z), 0, False) for x, z in r[:: max(1, len(r) // 8)])
            if not has and hs > 12:
                x, z = at(hl - 9, hs * 0.55)
                if inside(x, z, r) and W.rect_clear(x, z, yaw, 6, 4, 2.0, 2.0):
                    out.prop(P_CONTROL, x, z, yaw, 12, 8, 5)
    return rings


def fence(W, out, r, kind, h, seed, gate=True):
    """a fence (or wall) round a ring, in pieces clear of the roads and the buildings; a gate where a road runs nearest"""
    pts = np.asarray(r, float)
    n = len(pts)
    best = None
    pieces = []
    for k in range(n):
        a, b = pts[k], pts[(k + 1) % n]
        L = math.hypot(*(b - a))
        if L < 0.5:
            continue
        steps = max(1, int(math.ceil(L / 4.0)))
        run = None
        for q in range(steps + 1):
            t = q / steps
            x, z = a + (b - a) * t
            ok = W.kuwait(x, z) and W.road_gap(x, z) > 0.6 and not W.in_building(x, z, 0.8, False) and not in_lot(W, x, z)
            if ok:
                if run is None:
                    run = [t, t]
                run[1] = t
            if not ok or q == steps:
                if run and run[1] > run[0]:
                    pieces.append((a + (b - a) * run[0], a + (b - a) * run[1]))
                run = None
        mx, mz = (a + b) / 2
        g = W.road_gap(mx, mz)
        if gate and L > 10 and (best is None or g < best[0]):
            best = (g, k, a, b, L)
    gx = None
    if best and best[0] < 60:
        _, k, a, b, L = best
        mid = (a + b) / 2
        gx = (float(mid[0]), float(mid[1]))
        d = (b - a) / L
        out.prop(P_GATE, gx[0], gx[1], math.atan2(d[0], d[1]) - math.pi / 2, 6.0, h, 0)  # (its width, the model's x, along the wall)
    for p, q in pieces:
        segs = [(p, q)]
        if gx is not None:
            # (the gate's gap)
            segs = cut_gap(p, q, gx, 3.2)
        for p2, q2 in segs:
            if math.hypot(*(q2 - p2)) > 0.4:
                out.wall(float(p2[0]), float(p2[1]), float(q2[0]), float(q2[1]), kind, h)
    return gx


def in_lot(W, x, z):
    """in a building tile's walled lot (its own walls are there)"""
    for poly, bx0, bz0, bx1, bz1, is_lot in W.tile_blds((math.floor(x / TILE), math.floor(z / TILE))):
        if is_lot and bx0 - 1 <= x <= bx1 + 1 and bz0 - 1 <= z <= bz1 + 1 and (inside(x, z, poly) or ring_dist(x, z, poly) < 1.0):
            return True
    return False


def cut_gap(p, q, g, half):
    d = q - p
    L = math.hypot(*d)
    if L < 1e-6:
        return [(p, q)]
    u = d / L
    t = float(np.dot(np.array(g) - p, u))
    w_ = np.array(g) - p
    off = abs(float(u[0] * w_[1] - u[1] * w_[0]))
    if off > 1.0 or t < -half or t > L + half:
        return [(p, q)]
    out = []
    if t - half > 0.3:
        out.append((p, p + u * (t - half)))
    if t + half < L - 0.3:
        out.append((p + u * (t + half), q))
    return out


def plants(els, W, out, chimneys):
    for e in els:
        t = e.get("tags", {})
        if t.get("power") != "plant" or e["type"] == "node":
            continue
        for r in rings_of(e):
            cx, cz = float(r[:, 0].mean()), float(r[:, 1].mean())
            if not W.kuwait(cx, cz):
                continue
            src = t.get("plant:source", "")
            A = abs(area(r))
            mx, mz, yaw, hl, hs = min_rect(r)
            c, s = math.cos(yaw), math.sin(yaw)
            at = lambda u, v: (mx + v * c + u * s, mz - v * s + u * c)
            if "solar" in src:
                solar(W, out, r, mx, mz, yaw, hl, hs, at)
                continue
            if "oil" not in src and "gas" not in src and not t.get("name"):
                continue
            # the stacks: the mapped chimneys in it, or a row down its middle
            mine = [(x, z) for x, z in chimneys if inside(x, z, r)]
            for x, z in mine:
                chimneys.discard((x, z))
                out.prop(P_STACK, x, z, 0, 3.5, 0, 90.0)
            if not mine:
                n = 0
                for u in np.arange(-hl * 0.5, hl * 0.5 + 1, max(30.0, hl / 4)):
                    x, z = at(u, 0)
                    if W.clear(x, z, 4, 4) and inside(x, z, r) and n < 6:
                        out.prop(P_STACK, x, z, 0, 3.5, 0, 90.0)
                        n += 1
            # (a hall, if the buildings there are few)
            built = sum(1 for x, z in r[:: max(1, len(r) // 12)] if W.in_building(float(x), float(z), 0, False))
            for v in (-hs * 0.4, hs * 0.4):
                x, z = at(0, v)
                L = min(160.0, hl * 0.9)
                if built < 2 and L > 30 and W.rect_clear(x, z, yaw, 20, L / 2, 3, 3):
                    out.prop(P_HALL, x, z, yaw, L, 40, 32)
                    out.keep_rect(x, z, yaw, 22, L / 2 + 2)
                    break
            out.stats["power stations"] += 1


def solar(W, out, r, mx, mz, yaw, hl, hs, at):
    n = 0
    for u in np.arange(-hl + 6, hl - 5, 44.0):
        for v in np.arange(-hs + 5, hs - 4, 8.0):
            x, z = at(u, v)
            if n >= 4000:
                return
            if inside(x, z, r) and W.clear(x, z, 3, 3):
                # (the panels face south: turned square to the compass, not to the plot)
                out.prop(P_SOLAR, x, z, 0.0, 40.0, 4.0, 2.2)
                n += 1
    out.keep(r.tolist())
    out.stats["solar farms"] += 1


# ---------------------------------------------------------------- oil and gas

def pipelines(els, W, out):
    for e in els:
        t = e.get("tags", {})
        if t.get("man_made") != "pipeline" or e["type"] != "way" or t.get("location") in ("underground", "underwater"):
            continue
        g = [tuple(map(float, ll(p))) for p in e.get("geometry") or []]
        rnd = Rnd("pipe", e["id"])
        n = 1 + int(rnd() * 3)
        rad = [0.3, 0.38, 0.45, 0.55][int(rnd() * 4)]
        for a, b in zip(g, g[1:]):
            L = math.hypot(b[0] - a[0], b[1] - a[1])
            if L < 1:
                continue
            # (in pieces of up to 120 m; a piece whose ground is a road, a building or abroad is left out, and where
            # it meets a road the pipe dips under: the piece ends at the road's shoulder, buried)
            steps = max(1, int(math.ceil(L / 3.0)))
            run = None
            for q in range(steps + 1):
                tt = q / steps
                x, z = a[0] + (b[0] - a[0]) * tt, a[1] + (b[1] - a[1]) * tt
                gap = W.road_gap(x, z)
                ok = W.kuwait(x, z) and gap > 1.0 and not W.in_building(x, z, 1.0)
                if ok:
                    if run is None:
                        run = [tt, tt, gap < 8]
                    run[1] = tt
                if (not ok or q == steps) and run is not None:
                    end_buried = (not ok) and gap <= 1.0
                    emit_pipe(out, a, b, run[0], run[1], rad, n, run[2], end_buried, L)
                    run = None
        out.stats["pipelines"] += 1


def emit_pipe(out, a, b, t0, t1, rad, n, b0, b1, L):
    if (t1 - t0) * L < 2:
        return
    k = max(1, int(math.ceil((t1 - t0) * L / 120.0)))
    for q in range(k):
        s0, s1 = t0 + (t1 - t0) * q / k, t0 + (t1 - t0) * (q + 1) / k
        fl = (1 if (q == 0 and b0) else 0) | (2 if (q == k - 1 and b1) else 0)
        out.pipe(a[0] + (b[0] - a[0]) * s0, a[1] + (b[1] - a[1]) * s0, a[0] + (b[0] - a[0]) * s1, a[1] + (b[1] - a[1]) * s1, rad, n, fl)
        out.stats["pipe pieces"] += 1


def wells(els, W, out):
    n = 0
    nodes = [e for e in els if e["type"] == "node" and e.get("tags", {}).get("man_made") == "petroleum_well"]
    pts = np.array([tuple(map(float, ll(e))) for e in nodes], float).reshape(-1, 2)
    for k, e in enumerate(nodes):
        x, z = pts[k]
        if not W.kuwait(x, z):
            continue
        # (a well in a field: with others round it; the odd lone one the map has, mistagged or a water
        # well in the desert, isn't drawn)
        if int((np.hypot(pts[:, 0] - x, pts[:, 1] - z) < 4000).sum()) < 4:
            out.stats["wells left out (alone)"] += 1
            continue
        rnd = Rnd("well", e["id"])
        a = rnd() * 6.283
        at = nudge(W, x, z, math.sin(a), math.cos(a), 9.0, 8.0, 24.0)
        if at is None:
            out.stats["wells left out (no room)"] += 1
            continue
        x, z = at
        kind = P_PUMP if rnd() < 0.12 else P_WELL
        # (the gate to the nearest track or road)
        out.prop(kind, x, z, rnd() * 6.283, 0, 0, 0)
        out.keep_rect(x, z, 0, 8.5, 8.5)
        n += 1
    out.stats["wells"] = n


def tanks(els, W, out, building_ids):
    for e in els:
        t = e.get("tags", {})
        if t.get("man_made") != "storage_tank" or e["type"] != "way" or e["id"] in building_ids:
            continue
        r = ring_of(e)
        if r is None:
            continue
        A = abs(area(r))
        rad = math.sqrt(A / math.pi)
        cx, cz = float(r[:, 0].mean()), float(r[:, 1].mean())
        # (the fuel stations' small ones are underground)
        if rad < 3 or rad > 60 or not W.kuwait(cx, cz):
            continue
        if W.road_gap(cx, cz) < rad + 1 or W.in_building(cx, cz, 0.5, False):
            continue
        h = min(22.0, 4 + rad * 0.55)
        out.prop(P_TANK, cx, cz, 0, rad, 0, h)
        out.keep_circle(cx, cz, rad + 2, 12)
        out.stats["tanks"] += 1


def flares(els, W, out):
    pts = []
    for e in els:
        if e.get("tags", {}).get("man_made") != "flare":
            continue
        if e["type"] == "node":
            x, z = map(float, ll(e))
        else:
            r = ring_of(e)
            if r is None:
                continue
            x, z = float(r[:, 0].mean()), float(r[:, 1].mean())
        if not W.kuwait(x, z) or W.road_gap(x, z) < 6:
            continue
        h = 45.0 + hash01("flare", e["id"]) * 30
        out.prop(P_FLARE, x, z, 0, 0, 0, h)
        out.keep_circle(x, z, 6, 8)
        pts.append((x, z))
        out.stats["flares"] += 1
    return pts


def chimneys_of(els, W):
    s = set()
    for e in els:
        if e["type"] == "node" and e.get("tags", {}).get("man_made") == "chimney":
            x, z = map(float, ll(e))
            if W.kuwait(x, z):
                s.add((x, z))
    return s


def gathering(els, W, out, flare_pts):
    for e in els:
        t = e.get("tags", {})
        if t.get("industrial") not in ("oil", "wellsite") and t.get("landuse") != "oilfield":
            continue
        for r in rings_of(e):
            A = abs(area(r))
            cx, cz = float(r[:, 0].mean()), float(r[:, 1].mean())
            if A < 400 or A > 3e6 or not W.kuwait(cx, cz):
                continue
            fence(W, out, r, W_CHAIN, 2.4, e["id"])
            out.stats["oil yards"] += 1
            if t.get("industrial") != "oil" or A < 8000:
                continue
            # a gathering centre: its vessels, and a flare where the map has none near
            mx, mz, yaw, hl, hs = min_rect(r)
            c, s = math.cos(yaw), math.sin(yaw)
            at = lambda u, v: (mx + v * c + u * s, mz - v * s + u * c)
            for u in np.arange(-hl * 0.4, hl * 0.4 + 1, 14.0)[:5]:
                x, z = at(u, -hs * 0.2)
                if inside(x, z, r) and W.rect_clear(x, z, yaw, 8, 3, 2, 2):
                    out.prop(P_VESSEL, x, z, yaw, 14.0, 2.0, 0)
            if not any(math.hypot(px - cx, pz - cz) < 900 for px, pz in flare_pts):
                for v in (hs * 0.7, -hs * 0.7, 0):
                    x, z = at(hl * 0.7, v)
                    if inside(x, z, r) and W.clear(x, z, 8, 8):
                        out.prop(P_FLARE, x, z, 0, 0, 0, 50.0)
                        out.keep_circle(x, z, 6, 8)
                        flare_pts.append((x, z))
                        out.stats["flares (gathering centres)"] += 1
                        break


# ---------------------------------------------------------------- the farms

def farms(W, out):
    els = bs.load_json_gz("osm-landuse.json.gz")
    walls = []  # (the walls already up: a shared edge gets one)
    n = 0
    for e in els:
        t = e.get("tags", {})
        if t.get("landuse") not in ("farmland", "orchard", "plant_nursery", "farmyard") or e["type"] != "way":
            continue
        r = ring_of(e)
        if r is None:
            continue
        A = abs(area(r))
        cx, cz = float(r[:, 0].mean()), float(r[:, 1].mean())
        if A < 1500 or A > FARM_MAX or not W.kuwait(cx, cz):
            continue
        if A <= FARM_SPLIT:
            plot(W, out, r, e["id"], t.get("landuse"), walls, mapped=True)
            n += 1
        else:
            n += district(W, out, r, e["id"], walls)
    out.stats["farm plots"] = n


def district(W, out, r, seed, walls):
    """a big mapped farmland: a grid of plots between sand tracks, square to its smallest rectangle"""
    mx, mz, yaw, hl, hs = min_rect(r)
    c, s = math.cos(yaw), math.sin(yaw)
    rnd = Rnd("district", seed)
    PW, PD, LANE = 190.0 + rnd() * 40, 240.0 + rnd() * 60, 12.0
    n = 0
    u = -hl + LANE
    while u + PD < hl:
        v = -hs + LANE
        while v + PW < hs:
            uc, vc = u + PD / 2, v + PW / 2
            pts = [(mx + vv * c + uu * s, mz - vv * s + uu * c) for uu, vv in ((u, v), (u + PD, v), (u + PD, v + PW), (u, v + PW))]
            ok = all(inside(x, z, r) for x, z in pts)
            cxp, czp = mx + vc * c + uc * s, mz - vc * s + uc * c
            # (no road across it, no building's lot in it)
            if ok and W.rect_clear(cxp, czp, yaw, PW / 2, PD / 2, 0.0, 0.5):
                plot(W, out, np.array(pts), hash((seed, round(u), round(v))) & 0xFFFFFF, "district", walls, mapped=False)
                n += 1
            v += PW + LANE
        u += PD + LANE
    return n


def plot(W, out, r, seed, kind, walls, mapped):
    rnd = Rnd("plot", seed)
    A = abs(area(r))
    # the wall round it (a shared edge with a plot walled already: once), its gate on the side nearest a road
    ring = [p for p in np.asarray(r, float)]
    pieces = []
    for k in range(len(ring)):
        a, b = ring[k], ring[(k + 1) % len(ring)]
        if any(seg_near(a, b, w) for w in walls):
            continue
        pieces.append((a, b))
    gate = None
    best = None
    for a, b in pieces:
        L = math.hypot(*(b - a))
        if L < 12:
            continue
        m = (a + b) / 2
        g = W.road_gap(float(m[0]), float(m[1]))
        if best is None or g < best[0]:
            best = (g, a, b, L)
    h = 2.4 if kind != "district" else 2.2
    sub = np.array([p for ab in pieces for p in ab]) if pieces else None
    if best:
        _, a, b, L = best
        m = (a + b) / 2
        d = (b - a) / L
        gate = (float(m[0]), float(m[1]), d)
    for a, b in pieces:
        walls.append((a, b))
        # (in steps, so a road or a building on the line cuts it)
        L = math.hypot(*(b - a))
        steps = max(1, int(math.ceil(L / 3.0)))
        run = None
        for q in range(steps + 1):
            tt = q / steps
            x, z = a + (b - a) * tt
            ok = W.kuwait(x, z) and W.road_gap(x, z) > 0.8 and not W.in_building(x, z, 0.8, False) and not in_lot(W, x, z)
            if ok:
                if run is None:
                    run = [tt, tt]
                run[1] = tt
            if (not ok or q == steps) and run is not None:
                if run[1] > run[0]:
                    p, qq = a + (b - a) * run[0], a + (b - a) * run[1]
                    for p2, q2 in (cut_gap(p, qq, gate[:2], 3.5) if gate else [(p, qq)]):
                        if math.hypot(*(q2 - p2)) > 0.5:
                            out.wall(float(p2[0]), float(p2[1]), float(q2[0]), float(q2[1]), W_FARM, h)
                run = None
    if gate is None:
        return
    gx, gz, d = gate
    out.prop(P_GATE, gx, gz, math.atan2(d[0], d[1]) - math.pi / 2, 6.0, h, 1)
    # inwards from the gate
    nx, nz = -d[1], d[0]
    if not inside(gx + nx * 5, gz + nz * 5, r):
        nx, nz = -nx, -nz
    fyaw = math.atan2(nx, nz)
    # the farmhouse and a shed or two by the gate (where the buildings have none already)
    has_bld = any(W.in_building(float(x), float(z), 0, False) for x, z in sample_in(r, 9, rnd))
    if not has_bld:
        for side in (1, -1):
            hx, hz = gx + nx * 16 + d[0] * side * 18, gz + nz * 16 + d[1] * side * 18
            if inside(hx, hz, r) and W.rect_clear(hx, hz, fyaw, 7.5, 6.5, 2, 2):
                out.prop(P_FARMHOUSE, hx, hz, fyaw + math.pi, 14.0, 12.0, 4.2)
                out.keep_rect(hx, hz, fyaw, 11, 10)
                # the farm's pickup, by the house (a spot: the game's vehicles are its catalog's)
                px, pz = hx - d[0] * side * 11, hz - d[1] * side * 11
                if inside(px, pz, r) and W.clear(px, pz, 1, 1):
                    out.prop(P_SPOT, px, pz, fyaw + math.pi / 2, SPOT_PICKUP, 0, 0)
                break
        for k in range(1 + int(rnd() * 2)):
            sx, sz = gx + nx * (34 + k * 16) - d[0] * 14, gz + nz * (34 + k * 16) - d[1] * 14
            if inside(sx, sz, r) and W.rect_clear(sx, sz, fyaw, 6, 5, 2, 2):
                out.prop(P_SHED, sx, sz, fyaw, 12.0, 9.0, 4.5)
                out.keep_rect(sx, sz, fyaw, 8, 7)
    # the greenhouses in rows, in a band across the plot, from the far side of the house's yard
    mx, mz, yaw, hl, hs = min_rect(r)
    c, s = math.cos(yaw), math.sin(yaw)
    nursery = kind == "plant_nursery"
    q = rnd()
    if A > 12000 and (nursery or q < 0.55):
        band = 0.55 if nursery else 0.3 + rnd() * 0.2
        # (the band: one end of its long side)
        end = 1 if rnd() < 0.5 else -1
        u0, u1 = (hl - 2 * hl * band, hl - 6) if end > 0 else (-hl + 6, -hl + 2 * hl * band)
        GW, GAP = 9.0, 3.0
        glen = min(44.0, 2 * hs - 14)
        got = 0
        if glen > 16:
            for u in np.arange(u0 + GW / 2, u1 - GW / 2, GW + GAP):
                x, z = mx + u * s, mz + u * c
                # (each a tunnel across the long side)
                if all(inside(px, pz, r) for px, pz in rect_pts(x, z, yaw + math.pi / 2, GW / 2 + 1, glen / 2 + 3)) and \
                        W.rect_clear(x, z, yaw + math.pi / 2, GW / 2, glen / 2, 1.5, 1.5) and not near_gate(x, z, gate, 25):
                    out.prop(P_GREENHOUSE, x, z, yaw + math.pi / 2, glen, GW, 3.6)
                    got += 1
            if got:
                ua, ub = u0, u1
                out.keep([(mx + vv * c + uu * s, mz - vv * s + uu * c) for uu, vv in ((ua, -glen / 2 - 3), (ub, -glen / 2 - 3), (ub, glen / 2 + 3), (ua, glen / 2 + 3))])
                out.stats["greenhouses"] += got
    elif kind == "district" and q > 0.7 and A > 40000:
        # a centre pivot over a round field
        R = min(hl, hs) - 12
        if R > 50 and W.rect_clear(mx, mz, yaw, R, R, 1, 1):
            out.prop(P_PIVOT, mx, mz, rnd() * 6.283, R, 0, 0)
            out.keep_circle(mx, mz, R + 2, 20)
            out.stats["pivots"] += 1
    elif A > 8000 and q > 0.8:
        # a field of sprinkler lines across the plot's middle (no palms on it)
        fl = min(hs * 2 - 16, 120.0)
        band = min(hl * 0.5, 60.0)
        if fl > 20:
            for u in np.arange(-band, band + 1, 18.0):
                x, z = mx + u * s, mz + u * c
                if inside(x, z, r) and W.rect_clear(x, z, yaw, fl / 2, 1, 1, 1):
                    out.prop(P_SPRINKLER, x, z, yaw, fl, 0, 0)  # (its length, the model's x, across the plot)
            out.keep([(mx + vv * c + uu * s, mz - vv * s + uu * c) for uu, vv in ((-band - 6, -fl / 2 - 2), (band + 6, -fl / 2 - 2), (band + 6, fl / 2 + 2), (-band - 6, fl / 2 + 2))])
            out.stats["sprinkler fields"] += 1


# the lorries' park by the Nuwaiseeb border post (OpenStreetMap's amenity=parking, way 956120647; world
# x, z): its bays, as spots for the game's lorries (left empty here: the vehicles are its catalog's)
NUWAISEEB_PARK = [(40514, 91959), (40478, 91798), (40462, 91722), (40703, 91673), (40741, 91922)]


def lorry_park(W, out):
    r = np.array(NUWAISEEB_PARK, float)
    mx, mz, yaw, hl, hs = min_rect(r)
    c, s = math.cos(yaw), math.sin(yaw)
    n = 0
    # (rows across the short side, the lorries nose to tail along the long side: 4.5 m a bay, 20 m a row, 14 m aisles)
    for v in np.arange(-hs + 12, hs - 10, 34.0):
        for row in (0, 1):
            vv = v + row * 20
            for u in np.arange(-hl + 6, hl - 6, 4.5):
                x, z = mx + vv * c + u * s, mz - vv * s + u * c
                # (a bay is square to the row: its length along v)
                if all(inside(px, pz, r) for px, pz in rect_pts(x, z, yaw + math.pi / 2, 2.2, 9.5)) and \
                        W.rect_clear(x, z, yaw + math.pi / 2, 2.2, 9.5, 1.0, 1.5):
                    out.prop(P_SPOT, x, z, yaw + math.pi / 2 + (math.pi if row else 0), SPOT_TRUCK, 0, 0)
                    n += 1
    out.stats["lorry bays (Nuwaiseeb)"] = n


def rect_pts(x, z, yaw, a, b):
    c, s = math.cos(yaw), math.sin(yaw)
    return [(x + u * a * c + v * b * s, z - u * a * s + v * b * c) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def near_gate(x, z, gate, r):
    return gate is not None and math.hypot(x - gate[0], z - gate[1]) < r


def sample_in(r, n, rnd):
    a = np.asarray(r)
    x0, z0, x1, z1 = a[:, 0].min(), a[:, 1].min(), a[:, 0].max(), a[:, 1].max()
    out = []
    for _ in range(n * 4):
        x, z = x0 + rnd() * (x1 - x0), z0 + rnd() * (z1 - z0)
        if inside(x, z, a):
            out.append((x, z))
            if len(out) >= n:
                break
    return out


def seg_near(a, b, w):
    """does edge a–b lie along a wall already up (within 2 m, the same way or the other)?"""
    c, d = w
    for p in (a, (a + b) / 2, b):
        if seg_dist(p[0], p[1], c[0], c[1], d[0], d[1]) > 2.0:
            return False
    return True


# ---------------------------------------------------------------- it all

def build():
    t0 = time.time()
    ground, road_tiles, T, h = load_index()
    W = World(ground, road_tiles, Terrain(T, h))
    els = json.load(gzip.open(os.path.join(SRC, "osm-infra.json.gz")))["elements"]
    log(f"{len(els)} OSM elements")
    building_ids = {e["id"] for e in bs.load_json_gz("osm-buildings.json.gz")}
    out = Out()
    subs = substations(els, W, out)
    log(f"substations: {len(subs)} ({time.time() - t0:.0f} s)")
    power(els, W, out, subs)
    log(f"power lines ({time.time() - t0:.0f} s)")
    chim = chimneys_of(els, W)
    plants(els, W, out, chim)
    for x, z in chim:
        if W.road_gap(x, z) > 3:
            out.prop(P_STACK, x, z, 0, 2.2, 0, 50.0)
            out.stats["chimneys"] += 1
    pipelines(els, W, out)
    log(f"pipelines ({time.time() - t0:.0f} s)")
    wells(els, W, out)
    tanks(els, W, out, building_ids)
    fl = flares(els, W, out)
    gathering(els, W, out, fl)
    log(f"oil and gas ({time.time() - t0:.0f} s)")
    farms(W, out)
    log(f"farms ({time.time() - t0:.0f} s)")
    lorry_park(W, out)
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        if f.endswith(".bin"):
            os.remove(os.path.join(OUT, f))
    tiles, total = [], 0
    for (i, j), t in sorted(out.t.items()):
        if (i, j) not in ground:
            continue
        b = encode(i, j, t)
        open(os.path.join(OUT, f"{i}_{j}.bin"), "wb").write(b)
        tiles.append([i, j, len(b)])
        total += len(b)
    stats = dict(sorted(out.stats.items()))
    # (the lights seen from afar, for the whole country at once: the flares' flames, x, z, the stack's
    # height; the aviation lights on the tallest pylons and the stacks, x, z, height above the ground)
    flares_out, beacons = [], []
    for (i, j), t in sorted(out.t.items()):
        if (i, j) not in ground:
            continue
        for (kind, x, z, yaw, a, b, c) in t["props"]:
            if kind == P_FLARE:
                flares_out.append([round(x, 1), round(z, 1), round(c, 1)])
            elif kind == P_STACK and c >= 45:
                beacons.append([round(x, 1), round(z, 1), round(c + 0.5, 1)])
        for p in t["pylons"]:
            if p.get("flags", 0) & 1:
                beacons.append([round(p["x"], 1), round(p["z"], 1), round(p["h"] + 0.6, 1)])
    json.dump({"version": 1, "note": "src/world/real/infra/data.ts; tools/kuwait/build_infra.py", "tiles": tiles, "stats": stats,
               "flares": flares_out, "beacons": beacons},
              open(os.path.join(OUT, "index.json"), "w"), separators=(",", ":"))
    log(json.dumps(stats, indent=1))
    log(f"{len(tiles)} tiles, {total / 1e6:.2f} MB, in {time.time() - t0:.0f} s")


if __name__ == "__main__":
    if "--fetch" in sys.argv:
        fetch()
    build()

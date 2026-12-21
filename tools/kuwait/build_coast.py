"""Real-size Kuwait: what kind of shore each stretch of the coast is, and the breakwaters and piers.

    python3 -I tools/kuwait/build_coast.py            (a few seconds; numpy)
    python3 -I tools/kuwait/build_coast.py --fetch    (first downloads osm-shore.json.gz again from Overpass)

In (assets-src/maps/real/, OpenStreetMap, © OpenStreetMap contributors, ODbL 1.0): osm-coast.json.gz
(natural=coastline, as build_streets.py reads it), osm-shore.json.gz (the shore's structures and
kinds: man_made=breakwater/groyne/pier/quay, wall=seawall, natural=beach/sand, landuse=port/harbour,
industrial=port, leisure=marina, waterway=dock; see QUERY), and the street tiles
(public/assets/real/tiles/, build_streets.py) for the roads along the shore.

Out: public/assets/real/shore.bin (little-endian):

  header, 24 bytes:  u32 magic "RKS1" (0x31534B52) · u16 version (1) · u16 0 · u32 coast vertices
                     · u32 moles · u32 piers · u32 points (all the moles' and piers' points)
  coast vertices, 10 bytes each: i32 x · i32 z (world, 1/64 m: the street tiles' own coastline
                     points, the same numbers) · u8 the kind of the shore from this vertex on (the
                     segment it starts) · u8 the kind up to it (the segment it ends)
  moles, 8 bytes:    u16 point count · u8 0 a line, 1 a ring (land on its left) · u8 kind · u16 half
                     width (cm: a line's) · u16 crest (cm over the sea)
  piers, 8 bytes:    u16 point count · u8 0 a line, 1 an outline · u8 1 floating · u16 width (cm: a
                     line's) · i16 deck (cm over the sea)
  points, 8 bytes:   i32 x · i32 z (world, 1/64 m), the moles' then the piers'

The kinds (SHORE in src/world/real/shore.ts): 0 sand (a beach, or the bare shore), 1 rock (rip-rap,
breakwaters, the revetments along the roads by the sea), 2 a seawall (vertical, concrete), 3 a quay
(a port's or a marina's: vertical, deeper water). Each coastline segment is looked at every few
metres along it: within BW m of a breakwater or groyne, rock; of a pier's outline lying on the
coast, a quay; of a seawall or quay way, a seawall; in (or within PORT m of) a port, harbour,
marina or dock, or within MARINA m of any pier, a quay; in (or within BEACH m of) a beach, sand; a
headland, an arm or a mole (less than HEAD of the rings round the point is land), rock; else a road within ROAD
m of the water means a built shore (rock), and anywhere else it's sand. The segment is what most of its
points say.

Moles: the breakwaters and groynes (lines, and outlines) that lie out in the sea, beyond the
coastline: the ground takes them in as land (the union of the coast's land and theirs). Piers:
man_made=pier lines (a deck `width` wide, DEF_PIER_W if not tagged) and outlines that stand over the
sea (most of their points more than a metre out), floating ones (pontoons) low on the water.

ODbL: a database derived from OpenStreetMap, © OpenStreetMap contributors, Open Database License 1.0.
"""
import gzip, json, math, os, struct, sys, time, urllib.parse, urllib.request
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_streets as bs  # noqa: E402  (the coastline's reader, the projection, the street tiles)

SRC, OUT = bs.SRC, bs.OUT
Q, TQ = bs.Q, bs.TQ
MAGIC = 0x31534B52  # "RKS1"

SAND, ROCK, WALL, QUAY = 0, 1, 2, 3
NAMES = ["sand", "rock", "wall", "quay"]

BW = 9.0          # m: a coastline point this close to a breakwater is rock
PIER_ON = 3.0     # a pier outline's edge this close is a quay's edge
MARINA = 25.0     # a pier (any) this close: the coast's a marina's or a harbour's quay
HEAD_R = (22.0, 45.0)  # m: the rings a point's surroundings are looked at on, for a headland
HEAD = 0.36       # less of them land than this: a headland (built out into the sea: rock)
HEAD_EVERY = 40.0  # m: how far apart along the coast that's looked at
WALLD = 8.0       # a seawall or quay way
PORT = 15.0       # a port's, harbour's, marina's or dock's outline
BEACH = 12.0      # a beach's
ROAD = 55.0       # a road this close to the water (a corniche between): a built shore
STEP = 6.0        # the points looked at along a segment, m apart
DEF_MOLE_W = 9.0  # m: a breakwater line's width when not tagged
CREST = 2.4       # m over the sea: a breakwater's top
DEF_PIER_W = 4.0
PONTOON_W = 2.4
PIER_DECK, PONTOON_DECK = 1.6, 0.5

ENDPOINTS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]
QUERY = """[out:json][timeout:300][bbox:28.45,46.5,30.15,48.7];
(
  nwr["man_made"~"^(breakwater|pier|groyne|quay|jetty|dyke|seawall)$"];
  nwr["natural"~"^(beach|shoal|reef|sand|bare_rock)$"];
  nwr["natural"="wetland"]["wetland"~"^(tidalflat|saltmarsh|mangrove)$"];
  nwr["barrier"~"^(wall|retaining_wall)$"]["wall"~"seawall|sea_wall"];
  way["wall"~"seawall|sea_wall"];
  nwr["landuse"~"^(port|harbour)$"];
  nwr["industrial"="port"];
  nwr["leisure"~"^(marina|slipway)$"];
  nwr["harbour"];
  nwr["waterway"~"^(dock|boatyard)$"];
  nwr["leisure"="beach_resort"];
  nwr["seamark:type"~"^(harbour|small_craft_facility)$"];
);
out geom;
"""


def log(*a):
    print(*a, flush=True)


def fetch():
    body = urllib.parse.urlencode({"data": QUERY}).encode()
    last = None
    for url in ENDPOINTS:
        try:
            log(f"fetching {url} …")
            req = urllib.request.Request(url, data=body, headers={"User-Agent": "nation965-build/1.0"})
            raw = urllib.request.urlopen(req, timeout=400).read()
            d = json.loads(raw)
            if not d.get("elements"):
                raise ValueError("no elements")
            with gzip.open(os.path.join(SRC, "osm-shore.json.gz"), "wt", encoding="utf-8") as f:
                json.dump(d, f, separators=(",", ":"))
            log(f"  {len(d['elements'])} elements")
            return
        except Exception as e:  # (the next server)
            last = e
            log("  failed:", e)
    raise SystemExit(f"couldn't fetch the shore's data: {last}")


# ---------------------------------------------------------------- geometry

class Segs:
    """segments (n × 4: ax az bx bz, metres) binned for the distance to the nearest"""
    BIN = 64.0

    def __init__(self, segs):
        self.s = np.asarray(segs, float).reshape(-1, 4)
        self.bins = {}
        for k, (ax, az, bx, bz) in enumerate(self.s):
            for i in range(int(math.floor(min(ax, bx) / self.BIN)), int(math.floor(max(ax, bx) / self.BIN)) + 1):
                for j in range(int(math.floor(min(az, bz) / self.BIN)), int(math.floor(max(az, bz) / self.BIN)) + 1):
                    self.bins.setdefault((i, j), []).append(k)

    def near(self, x, z, r):
        out = set()
        for i in range(int(math.floor((x - r) / self.BIN)), int(math.floor((x + r) / self.BIN)) + 1):
            for j in range(int(math.floor((z - r) / self.BIN)), int(math.floor((z + r) / self.BIN)) + 1):
                out.update(self.bins.get((i, j), ()))
        return np.fromiter(out, int, len(out))

    def dist(self, x, z, r):
        """distance to the nearest segment (r if none within r), and its index (-1)"""
        ks = self.near(x, z, r)
        if not len(ks):
            return r, -1
        s = self.s[ks]
        dx, dz = s[:, 2] - s[:, 0], s[:, 3] - s[:, 1]
        l2 = dx * dx + dz * dz
        l2[l2 == 0] = 1
        t = np.clip(((x - s[:, 0]) * dx + (z - s[:, 1]) * dz) / l2, 0, 1)
        d = np.hypot(x - s[:, 0] - dx * t, z - s[:, 1] - dz * t)
        m = int(np.argmin(d))
        return (float(d[m]), int(ks[m])) if d[m] < r else (r, -1)


def ring_segs(pts):
    a = np.asarray(pts, float)
    return np.concatenate([a[:-1], a[1:]], 1)


def inside(pts, x, z):
    a = np.asarray(pts, float)
    xs, zs = a[:, 0], a[:, 1]
    x0, z0, x1, z1 = xs[:-1], zs[:-1], xs[1:], zs[1:]
    c = ((z0 > z) != (z1 > z)) & (x < (x1 - x0) * (z - z0) / np.where(z1 == z0, 1e-12, z1 - z0) + x0)
    return bool(c.sum() % 2)


class Areas:
    """polygons (outer rings), binned by their boxes"""
    def __init__(self, rings):
        self.rings = [np.asarray(r, float) for r in rings if len(r) >= 4]
        self.box = [(r[:, 0].min(), r[:, 1].min(), r[:, 0].max(), r[:, 1].max()) for r in self.rings]
        self.edges = Segs(np.concatenate([ring_segs(r) for r in self.rings]) if self.rings else np.zeros((0, 4)))

    def near(self, x, z, r):
        """in one, or within r of one's edge"""
        if self.edges.dist(x, z, r)[1] >= 0:
            return True
        for (x0, z0, x1, z1), ring in zip(self.box, self.rings):
            if x0 <= x <= x1 and z0 <= z <= z1 and inside(ring, x, z):
                return True
        return False


def world_pts(geom):
    return [tuple(bs.world(g["lon"], g["lat"])) for g in geom if g]


def width_of(t, default):
    try:
        w = float(str(t.get("width", "")).replace("m", "").strip())
        return w if 0.5 < w < 60 else default
    except ValueError:
        return default


def load_shore():
    els = json.load(gzip.open(os.path.join(SRC, "osm-shore.json.gz")))["elements"]
    feats = []
    for e in els:
        t = e.get("tags", {})
        if e["type"] == "way" and e.get("geometry"):
            feats.append((t, [world_pts(e["geometry"])]))
        elif e["type"] == "relation":
            rings = [world_pts(m["geometry"]) for m in e.get("members", []) if m.get("geometry") and m.get("role", "outer") in ("outer", "")]
            # (a multipolygon's outer ways joined end to end)
            feats.append((t, join_rings(rings) if t.get("type") == "multipolygon" or len(rings) > 1 else rings))
    return feats


def join_rings(parts):
    parts = [list(p) for p in parts if len(p) >= 2]
    out = []
    while parts:
        cur = parts.pop(0)
        grew = True
        while grew and cur[0] != cur[-1]:
            grew = False
            for k, p in enumerate(parts):
                if p[0] == cur[-1]:
                    cur += p[1:]
                elif p[-1] == cur[-1]:
                    cur += p[::-1][1:]
                elif p[-1] == cur[0]:
                    cur = p[:-1] + cur
                elif p[0] == cur[0]:
                    cur = p[::-1][:-1] + cur
                else:
                    continue
                parts.pop(k)
                grew = True
                break
        out.append(cur)
    return out


def closed(r):
    return len(r) >= 4 and math.hypot(r[0][0] - r[-1][0], r[0][1] - r[-1][1]) < 0.01


def area2(r):
    a = np.asarray(r, float)
    return float((a[:-1, 0] * a[1:, 1] - a[1:, 0] * a[:-1, 1]).sum())


# ---------------------------------------------------------------- the coast's side (as the game finds it)

class Coast:
    """the coastline's segments with their left normals: the signed distance (+ land) as ground.ts works it out"""
    def __init__(self, chains):
        segs, nrm = [], []
        for c in chains:
            a = np.asarray(c, float)
            if len(a) < 2:
                continue
            d = a[1:] - a[:-1]
            l = np.hypot(d[:, 0], d[:, 1])
            ok = l > 0
            segs.append(np.concatenate([a[:-1][ok], a[1:][ok]], 1))
            nrm.append(np.stack([d[ok, 1] / l[ok], -d[ok, 0] / l[ok]], 1))
        self.segs = Segs(np.concatenate(segs))
        self.nrm = np.concatenate(nrm)

    def signed(self, x, z, r=300.0):
        d, k = self.segs.dist(x, z, r)
        if k < 0:
            return None
        ax, az, bx, bz = self.segs.s[k]
        dx, dz = bx - ax, bz - az
        l2 = dx * dx + dz * dz or 1
        t = min(1, max(0, ((x - ax) * dx + (z - az) * dz) / l2))
        if t <= 0 or t >= 1:
            # (at an end: the side the point is on of the corner, from the two segments' normals)
            px, pz = (ax, az) if t <= 0 else (bx, bz)
            n = self.nrm[k].copy()
            ks = self.segs.near(px, pz, 0.01)
            for q in ks:
                s = self.segs.s[q]
                if (t <= 0 and abs(s[2] - px) < 1e-6 and abs(s[3] - pz) < 1e-6) or (t >= 1 and abs(s[0] - px) < 1e-6 and abs(s[1] - pz) < 1e-6):
                    n = n + self.nrm[q]
            side = (x - px) * n[0] + (z - pz) * n[1]
        else:
            side = (x - ax) * self.nrm[k][0] + (z - az) * self.nrm[k][1]
        return d if side >= 0 else -d


# ---------------------------------------------------------------- the roads along the shore

def shore_roads(tiles):
    segs = []
    for (i, j) in sorted(tiles):
        p = os.path.join(OUT, "tiles", f"{i}_{j}.bin")
        if not os.path.exists(p):
            continue
        t = bs.decode_tile(open(p, "rb").read())
        for r in t["roads"]:
            # (a service road, a beach car park's aisle, is no corniche: it doesn't make the shore a built one)
            if r["tunnel"] or r["bridge"] or r.get("cls") == "service":
                continue
            xs, zs = np.array(r["x"], float) / Q, np.array(r["z"], float) / Q
            w = r["width"] / 2
            for k in range(len(xs) - 1):
                segs.append((xs[k], zs[k], xs[k + 1], zs[k + 1], w))
    return segs


# ---------------------------------------------------------------- building it

def build():
    t0 = time.time()
    stats = {}
    closed_c, opened_c = bs.load_coast(stats)
    chains = closed_c + opened_c
    coast = Coast(chains)
    feats = load_shore()
    log(f"{len(feats)} shore features, {stats['coast_km']} km of coast ({time.time() - t0:.0f} s)")

    def pick(test):
        return [(t, rings) for t, rings in feats if test(t)]
    bw = pick(lambda t: t.get("man_made") in ("breakwater", "groyne"))
    piers = pick(lambda t: t.get("man_made") == "pier")
    walls = pick(lambda t: t.get("man_made") == "quay" or "seawall" in t.get("wall", "") or "sea_wall" in t.get("wall", ""))
    ports = pick(lambda t: t.get("landuse") in ("port", "harbour") or t.get("industrial") == "port" or t.get("leisure") == "marina"
                 or t.get("waterway") in ("dock", "boatyard") or t.get("harbour") == "yes")
    beaches = pick(lambda t: t.get("natural") in ("beach", "sand") or t.get("leisure") == "beach_resort")

    def lines_of(fs, closed_only=False):
        out = []
        for t, rings in fs:
            for r in rings:
                if len(r) >= 2 and (not closed_only or closed(r)):
                    out.append(ring_segs(r))
        return Segs(np.concatenate(out)) if out else Segs(np.zeros((0, 4)))
    bw_segs = lines_of(bw)
    wall_segs = lines_of(walls)
    pier_edges = lines_of(piers, True)
    pier_any = lines_of(piers)
    port_areas = Areas([r for t, rings in ports for r in rings if closed(r)])
    beach_areas = Areas([r for t, rings in beaches for r in rings if closed(r)])

    # the roads of the coast's tiles (and their neighbours)
    ctiles = set()
    for c in chains:
        for x, z in c[::4]:
            i, j = int(x // bs.TILE), int(z // bs.TILE)
            for di in (-1, 0, 1):
                for dj in (-1, 0, 1):
                    ctiles.add((i + di, j + dj))
    rsegs = shore_roads(ctiles)
    roads = Segs([s[:4] for s in rsegs])
    rhalf = np.array([s[4] for s in rsegs]) if rsegs else np.zeros(0)
    log(f"{len(rsegs)} road segments by the shore ({time.time() - t0:.0f} s)")

    def kind_at(x, z, head=False):
        if bw_segs.dist(x, z, BW)[1] >= 0:
            return ROCK
        if pier_edges.dist(x, z, PIER_ON)[1] >= 0:
            return QUAY
        if wall_segs.dist(x, z, WALLD)[1] >= 0:
            return WALL
        if port_areas.near(x, z, PORT) or pier_any.dist(x, z, MARINA)[1] >= 0:
            return QUAY
        if beach_areas.near(x, z, BEACH):
            return SAND
        if head:
            return ROCK
        ks = roads.near(x, z, ROAD + 20)
        if len(ks):
            s = roads.s[ks]
            dx, dz = s[:, 2] - s[:, 0], s[:, 3] - s[:, 1]
            l2 = dx * dx + dz * dz
            l2[l2 == 0] = 1
            t = np.clip(((x - s[:, 0]) * dx + (z - s[:, 1]) * dz) / l2, 0, 1)
            d = np.hypot(x - s[:, 0] - dx * t, z - s[:, 1] - dz * t) - rhalf[ks]
            if d.min() < ROAD:
                return ROCK
        return SAND

    # each coastline segment's kind, by the vertices as the street tiles have them (1/64 m)
    verts = {}
    counts = [0, 0, 0, 0]
    lengths = [0.0, 0.0, 0.0, 0.0]
    for c in chains:
        xs = np.round(c[:, 0] * Q).astype(np.int64).tolist()
        zs = np.round(c[:, 1] * Q).astype(np.int64).tolist()
        keep = [k for k in range(len(xs)) if k == 0 or (xs[k], zs[k]) != (xs[k - 1], zs[k - 1])]
        xs, zs = [xs[k] for k in keep], [zs[k] for k in keep]
        for k in range(len(xs) - 1):
            ax, az, bx, bz = xs[k] / Q, zs[k] / Q, xs[k + 1] / Q, zs[k + 1] / Q
            L = math.hypot(bx - ax, bz - az)
            n = max(1, int(math.ceil(L / STEP)))
            # (a headland, an arm or a mole, the land round it mostly sea: built out, rock; looked
            # at every HEAD_EVERY m along)
            nh = max(1, int(math.ceil(L / HEAD_EVERY)))
            heads = []
            for h in range(nh):
                u = (h + 0.5) / nh
                mx, mz = ax + (bx - ax) * u, az + (bz - az) * u
                cnt = land = 0
                for r in HEAD_R:
                    for q in range(12):
                        a = q * math.pi / 6
                        d = coast.signed(mx + r * math.cos(a), mz + r * math.sin(a))
                        cnt += 1
                        land += 1 if d is not None and d > 0 else 0
                heads.append(land / cnt < HEAD)
            votes = [0, 0, 0, 0]
            for s in range(n):
                u = (s + 0.5) / n
                votes[kind_at(ax + (bx - ax) * u, az + (bz - az) * u, heads[min(nh - 1, int(u * nh))])] += 1
            # (sand only if most of it is; a built stretch wins a tie)
            kd = max(range(4), key=lambda q: (votes[q], q))
            counts[kd] += 1
            lengths[kd] += L
            a, b = (xs[k], zs[k]), (xs[k + 1], zs[k + 1])
            verts.setdefault(a, [SAND, SAND])[0] = kd
            verts.setdefault(b, [SAND, SAND])[1] = kd
    stats["shore_km"] = {NAMES[q]: round(lengths[q] / 1000, 1) for q in range(4)}
    log(f"kinds: {stats['shore_km']} ({time.time() - t0:.0f} s)")

    def sea_share(r):
        n = 0
        for x, z in r:
            d = coast.signed(x, z)
            if d is not None and d < -1.0:
                n += 1
        return n / max(1, len(r))

    # moles: the breakwaters and groynes out in the sea
    moles = []
    for t, rings in bw:
        for r in rings:
            if len(r) < 2 or sea_share(r) < 0.25:
                continue
            if closed(r) and len(r) >= 4:
                if abs(area2(r)) < 4:
                    continue
                pts = r if area2(r) < 0 else r[::-1]   # (land on the left: anticlockwise on the map)
                moles.append((1, ROCK, 0.0, CREST, pts))
            else:
                moles.append((0, ROCK, width_of(t, DEF_MOLE_W) / 2, CREST, r))
    stats["moles"] = len(moles)

    # piers over the sea
    pout = []
    for t, rings in piers:
        floating = t.get("floating") == "yes" or t.get("seamark:type") == "pontoon"
        for r in rings:
            if len(r) < 2 or sea_share(r) < 0.5:
                continue
            if closed(r) and len(r) >= 4 and (t.get("area") == "yes" or abs(area2(r)) > 2 * 30):
                pts = r if area2(r) < 0 else r[::-1]
                pout.append((1, floating, 0.0, PONTOON_DECK if floating else PIER_DECK, pts))
            else:
                w = width_of(t, PONTOON_W if floating else DEF_PIER_W)
                pout.append((0, floating, w, PONTOON_DECK if floating else PIER_DECK, r))
    stats["piers"] = len(pout)
    stats["vertices"] = len(verts)

    # the file
    pts_all = [p for m in moles for p in m[4]] + [p for m in pout for p in m[4]]
    b = bytearray(struct.pack("<IHHIIII", MAGIC, 1, 0, len(verts), len(moles), len(pout), len(pts_all)))
    for (x, z), (ks, ke) in sorted(verts.items()):
        b += struct.pack("<iiBB", x, z, ks, ke)
    for kind, typ, half, crest, pts in moles:
        b += struct.pack("<HBBHH", len(pts), kind, typ, int(round(half * 100)), int(round(crest * 100)))
    for kind, floating, w, deck, pts in pout:
        b += struct.pack("<HBBHh", len(pts), kind, 1 if floating else 0, int(round(w * 100)), int(round(deck * 100)))
    for x, z in pts_all:
        b += struct.pack("<ii", int(round(x * Q)), int(round(z * Q)))
    path = os.path.join(OUT, "shore.bin")
    with open(path, "wb") as f:
        f.write(b)
    stats["bytes"] = len(b)
    log(json.dumps(stats, default=float))
    log(f"wrote {path} ({time.time() - t0:.0f} s)")
    return stats


if __name__ == "__main__":
    if "--fetch" in sys.argv[1:]:
        fetch()
    build()

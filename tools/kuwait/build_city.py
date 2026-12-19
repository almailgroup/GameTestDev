"""
Kuwait City from OpenStreetMap, 4 times smaller than real, in its own area of the game world.

The country map (kuwait.bin, 40 times smaller than real) is left exactly as it is: the city is far
too big for it at this scale, so it has its own ground, sea and coastline, 15 km east of the map
(out of sight of it), and the map's Kuwait City mark takes you there.

Reads  assets-src/maps/kuwait-base.npz     the country map's layers (heights, coast, solid)
       assets-src/maps/kuwait-base.json    and its info (places)
       assets-src/maps/osm-kuwait-city.json OSM roads, coastline and landmarks (ODbL)
Writes public/assets/maps/kuwait.bin/.json the country map, as it is
       public/assets/maps/city-ground.bin  the city's own ground: heights, coast, solid (as kuwait.bin)
       public/assets/maps/city-ground.json its grid
       public/assets/maps/city.json        the city: roads, lane markings, buildings, palms, lamps,
                                           landmarks (game metres)

The city is the area of real Kuwait City from the National Assembly to Dasman and the Kuwait
Towers, and from the Gulf down to just past the First Ring Road (5 x 4.4 km, so 1.25 x 1.1 km in
the game). Its ground reaches about 1.2 km further each way, with OSM's real coast (the sea to the
north and east, the city's land to the south and west), and an invisible wall round the edge.
Roads keep their real layout but are drawn at game widths; buildings line the streets.

Run: python3 -I tools/kuwait/build_city.py
"""
import json, math, os, random
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MAPS = os.path.join(ROOT, "public", "assets", "maps")

SCALE = 4.0
LAT0, LON0 = 29.36, 47.985
# the same degrees-to-metres as the map (kuwait.json "geo")
KX, KY = 97078.75140714366, 110600.0
# the city's area, real metres from (LAT0, LON0): x east, y south
RX0, RX1, RY0, RY1 = -2400.0, 2600.0, -4100.0, 300.0
W, H = int((RX1 - RX0) / SCALE), int((RY1 - RY0) / SCALE)  # its size in game metres (1 px = 1 m)
# where the city's area is centred in the game (far from the country map, out of its sight)
OX, OZ = 15000.0, 0.0
# its ground: a square of S game metres round it, with the city's area MX, MY in from its corner
S = 3600
MX, MY = 1175, 1250
N = 1024  # the ground grid's points along a side
SEA = -1.0

# road widths (game m): two-way, one-way (a dual carriageway's half)
WIDTH = {
    "motorway": (18, 10), "trunk": (16, 9), "primary": (14, 8), "secondary": (12, 7), "tertiary": (10, 6.5),
    "motorway_link": (7, 6), "trunk_link": (7, 6), "primary_link": (7, 6), "secondary_link": (7, 6), "tertiary_link": (7, 6),
    "unclassified": (8, 6),
}
# (the city's small residential streets are left out: at game widths they'd leave no room for buildings)
SIDEWALK = 3.0

R = random.Random(965)


def local(lat, lon):
    """real (lat, lon) to the city's raster: game metres from the area's north-west corner"""
    return ((lon - LON0) * KX - RX0) / SCALE, ((LAT0 - lat) * KY - RY0) / SCALE


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def land_mask(osm):
    """land (True) and sea over the whole ground (1 px = 1 game m, from its north-west corner), from
    OSM's coastline. The coastline data covers a box: inside it the sea is what's joined to Kuwait Bay;
    north of it is all sea, and south of it the land and coast carry on as at its southern edge."""
    coast = [w for w in osm["ways"] if w["k"] == "coastline"]
    lats = [a for w in coast for a, _ in w["g"]]
    top = int(math.ceil(local(max(lats), LON0)[1] + MY)) + 1
    bot = int(math.floor(local(min(lats), LON0)[1] + MY)) - 1
    img = Image.new("L", (S, bot - top), 0)
    g = ImageDraw.Draw(img)
    for w in coast:
        g.line([(x + MX, y + MY - top) for x, y in (local(a, b) for a, b in w["g"])], fill=1, width=2)
    line = np.asarray(img, bool)
    lab, _ = ndimage.label(~line)
    seed = lab[2, MX + W // 2]  # Kuwait Bay, north of the city
    assert seed > 0
    win = lab != seed
    land = np.zeros((S, S), bool)
    land[top:bot] = win
    land[bot:] = win[-1]
    return land


def rdp(pts, eps):
    if len(pts) < 3:
        return pts
    a, b = np.array(pts[0]), np.array(pts[-1])
    ab = b - a
    L = np.hypot(*ab)
    best, k = 0.0, 0
    for i in range(1, len(pts) - 1):
        p = np.array(pts[i]) - a
        d = abs(ab[0] * p[1] - ab[1] * p[0]) / L if L > 1e-9 else np.hypot(*p)
        if d > best:
            best, k = d, i
    if best < eps:
        return [pts[0], pts[-1]]
    return rdp(pts[: k + 1], eps)[:-1] + rdp(pts[k:], eps)


def clip(pts):
    """a polyline cut to the city's area: the pieces inside it"""
    out, cur = [], []
    for a, b in zip(pts, pts[1:]):
        t0, t1 = 0.0, 1.0
        dx, dy = b[0] - a[0], b[1] - a[1]
        ok = True
        for p, q in ((-dx, a[0]), (dx, W - a[0]), (-dy, a[1]), (dy, H - a[1])):
            if abs(p) < 1e-12:
                if q < 0:
                    ok = False
                continue
            r = q / p
            if p < 0:
                t0 = max(t0, r)
            else:
                t1 = min(t1, r)
        if not ok or t0 > t1:
            if len(cur) > 1:
                out.append(cur)
            cur = []
            continue
        pa = (a[0] + dx * t0, a[1] + dy * t0)
        pb = (a[0] + dx * t1, a[1] + dy * t1)
        if not cur:
            cur = [pa]
        elif t0 > 0:
            if len(cur) > 1:
                out.append(cur)
            cur = [pa]
        cur.append(pb)
        if t1 < 1:
            out.append(cur)
            cur = []
    if len(cur) > 1:
        out.append(cur)
    return out


def main():
    # (the map before the city: so this can be run again)
    info = json.load(open(os.path.join(ROOT, "assets-src", "maps", "kuwait-base.json")))
    n, x0, z0, cell = info["n"], info["x0"], info["z0"], info["cell"]
    base = np.load(os.path.join(ROOT, "assets-src", "maps", "kuwait-base.npz"))["b"].reshape(3, n, n)
    height, coast, solid = (base[k].astype(np.float32) for k in range(3))
    osm = json.load(open(os.path.join(ROOT, "assets-src", "maps", "osm-kuwait-city.json")))

    # the country map, as it is (no Playground mark: the playground's gone)
    json.dump({**info, "places": [p for p in info["places"] if p["name"] != "Playground"]}, open(os.path.join(MAPS, "kuwait.json"), "w"))
    base.astype(np.int16).tofile(os.path.join(MAPS, "kuwait.bin"))

    # --- the city's own ground
    land = land_mask(osm)
    sdf = np.where(land, ndimage.distance_transform_edt(land), -ndimage.distance_transform_edt(~land)).astype(np.float32)
    GX0, GZ0 = OX - W / 2, OZ - H / 2
    gx0, gz0 = GX0 - MX, GZ0 - MY
    cell = (S - 1) / (N - 1)
    J, I = np.meshgrid(np.arange(N) * cell, np.arange(N) * cell, indexing="ij")
    s_ = ndimage.map_coordinates(sdf, [J, I], order=1)
    h = np.where(s_ > 0, -1.0 + 1.0 * smooth(0, 6, s_), -1.4 - np.minimum(5.0, -s_ * 0.03))
    # an invisible wall round the edge (the grid's last 20 m)
    edge = np.minimum(np.minimum(I, (N - 1) * cell - I), np.minimum(J, (N - 1) * cell - J))
    solid = np.where(edge < 20, np.maximum(h, 0) + 40, h)
    layers = np.stack([h * 100, np.clip(s_ * 2, -32767, 32767), solid * 100])
    np.round(layers).astype(np.int16).tofile(os.path.join(MAPS, "city-ground.bin"))
    json.dump({"note": "Kuwait City's own ground (tools/kuwait/build_city.py): OSM's coast, 4 times smaller than real",
               "n": N, "x0": round(gx0, 3), "z0": round(gz0, 3), "cell": cell, "sea": SEA, "shrink": SCALE,
               "places": [], "borders": [], "labels": []},
              open(os.path.join(MAPS, "city-ground.json"), "w"))
    sdf = sdf[MY:MY + H, MX:MX + W]  # (the city's area, for placing things)
    print(f"city {W} x {H} m at x {GX0:.0f}..{GX0 + W:.0f}, z {GZ0:.0f}..{GZ0 + H:.0f}; ground {S} m, land {land.mean():.0%}")

    g = lambda p: [round(GX0 + p[0], 2), round(GZ0 + p[1], 2)]
    lm = {e["name"]: local(e["lat"], e["lon"]) for e in osm["landmarks"]}
    LAND = {
        "towers": lm["Kuwait Towers"], "hamra": lm["Al Hamra Tower"], "liberation": lm["Liberation Tower"],
        "mosque": lm["Grand Mosque"], "seif": lm["Seif Palace"], "safat": lm["Safat Square"],
        "souq": lm["Souk Al-Mubarakiya"], "assembly": lm["Kuwait National Assembly"],
    }
    # (room round the landmarks: the Kuwait Towers stand in their own park)
    reserve = {"towers": 70, "hamra": 22, "liberation": 16, "mosque": 34, "seif": 34, "safat": 26, "assembly": 30}

    # --- roads
    junctions = {}
    roads = []
    for wy in osm["ways"]:
        k = wy["k"]
        if k not in WIDTH or wy.get("tunnel") in ("yes", "building_passage"):
            continue
        one = wy.get("oneway") in ("yes", "1", "-1") or wy.get("junction") == "roundabout" or k.endswith("_link") or k == "motorway"
        width = WIDTH[k][1 if one else 0]
        for pts in clip([local(a, b) for a, b in wy["g"]]):
            pts = rdp(pts, 0.5)
            roads.append({"k": k, "w": width, "o": one, "p": pts, "name": wy.get("name:en") or wy.get("name") or ""})
        for nd in (wy["n"][0], wy["n"][-1]):
            junctions[nd] = junctions.get(nd, 0) + 1
        for nd in wy["n"][1:-1]:
            junctions[nd] = junctions.get(nd, 0) + 1
    # junction points: OSM nodes in more than one road
    node_at = {}
    for wy in osm["ways"]:
        if wy["k"] in WIDTH:
            for nd, (a, b) in zip(wy["n"], wy["g"]):
                node_at[nd] = local(a, b)
    jpts = np.array([node_at[nd] for nd, c in junctions.items() if c > 1 and nd in node_at])
    jtree = None
    if len(jpts):
        from scipy.spatial import cKDTree
        jtree = cKDTree(jpts)
    print(f"{len(roads)} roads, {len(jpts)} junctions")

    # road and pavement raster: where buildings can't go
    occ = Image.new("L", (W, H), 0)
    og = ImageDraw.Draw(occ)
    for r in roads:
        og.line(r["p"], fill=1, width=int(round(r["w"] + 2 * SIDEWALK)), joint="curve")
        for p in (r["p"][0], r["p"][-1]):
            rr = r["w"] / 2 + SIDEWALK
            og.ellipse([p[0] - rr, p[1] - rr, p[0] + rr, p[1] + rr], fill=1)
    for k, rad in reserve.items():
        x, y = LAND[k]
        og.ellipse([x - rad, y - rad, x + rad, y + rad], fill=1)
    blocked = np.asarray(occ, bool) | (sdf < 12)
    # the edge of the area
    blocked[:6, :] = blocked[-6:, :] = True
    blocked[:, :6] = blocked[:, -6:] = True
    blocked = blocked.copy()

    # --- lane markings: dashes down the middle of two-way roads and one-way carriageways
    dashes = []
    for r in roads:
        if r["k"] in ("pedestrian", "living_street") or r["w"] < 6.5:
            continue
        pts = r["p"]
        acc = 0.0  # distance along the road: a 3 m dash every 9 m
        for (ax_, ay), (bx, by) in zip(pts, pts[1:]):
            L = math.hypot(bx - ax_, by - ay)
            if L < 1e-6:
                continue
            tx, ty = (bx - ax_) / L, (by - ay) / L
            for k in range(int(acc // 9), int((acc + L) // 9) + 1):
                s0, s1 = max(9.0 * k, acc) - acc, min(9.0 * k + 3, acc + L) - acc
                if s1 - s0 < 0.5:
                    continue
                p0 = (ax_ + tx * s0, ay + ty * s0)
                p1 = (ax_ + tx * s1, ay + ty * s1)
                mid = ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2)
                if 0 <= mid[0] < W and 0 <= mid[1] < H and (jtree is None or jtree.query(mid)[0] > r["w"] / 2 + 7):
                    dashes.append(g(p0) + g(p1))
            acc += L

    # --- buildings, along both sides of every street, in rows going back from it
    al = np.array(LAND["hamra"])
    buildings = []
    COLORS = 8

    def place(cx, cy, fw, fd, yaw, margin=1.5):
        ca, sa = math.cos(yaw), math.sin(yaw)
        hw, hd = fw / 2 + margin, fd / 2 + margin
        us = np.arange(-hw, hw + 0.01, 1.0)
        vs = np.arange(-hd, hd + 0.01, 1.0)
        U, V = np.meshgrid(us, vs)
        X = np.round(cx + U * ca - V * sa).astype(int)
        Y = np.round(cy + U * sa + V * ca).astype(int)
        if X.min() < 0 or Y.min() < 0 or X.max() >= W or Y.max() >= H:
            return False
        if blocked[Y, X].any():
            return False
        blocked[Y, X] = True
        return True

    def add(cx, cy, fw, fd, tx, ty, dcbd):
        core = dcbd < 330
        if core and R.random() < 0.4 * (1 - dcbd / 330) + 0.06:
            floors = R.randint(25, 48) if R.random() < 0.25 else R.randint(10, 24)
            style = 1 if R.random() < 0.6 else 0
        elif dcbd < 560:
            floors, style = R.randint(3, 9), (2 if R.random() < 0.3 else (1 if R.random() < 0.1 else 0))
        else:
            floors, style = R.randint(2, 4), (2 if R.random() < 0.35 else 0)
        yaw = -math.atan2(ty, tx)  # three.js turns about y the other way
        buildings.append(g((cx, cy)) + [round(fw, 1), round(fd, 1), round(yaw, 4), floors, style, R.randrange(COLORS)])

    order = sorted(roads, key=lambda r: -r["w"])
    for row in range(2):
        for r in order:
            if r["k"] in ("motorway", "motorway_link", "trunk_link"):
                continue
            pts = r["p"]
            for side in (1, -1):
                for (ax_, ay), (bx, by) in zip(pts, pts[1:]):
                    L = math.hypot(bx - ax_, by - ay)
                    if L < 10:
                        continue
                    tx, ty = (bx - ax_) / L, (by - ay) / L
                    nx, ny = -ty * side, tx * side
                    t = 2.0
                    while t < L - 6:
                        mx, my = ax_ + tx * t, ay + ty * t
                        dcbd = math.hypot(mx - al[0], my - al[1])
                        core = dcbd < 330
                        fw = R.uniform(18, 34) if core else R.uniform(12, 22)
                        fd = R.uniform(16, 28) if core else R.uniform(12, 18)
                        if t + fw > L:
                            break
                        back = r["w"] / 2 + SIDEWALK + 0.5 + row * (26 if core else 16)
                        cx = mx + tx * fw / 2 + nx * (back + fd / 2)
                        cy = my + ty * fw / 2 + ny * (back + fd / 2)
                        if place(cx, cy, fw, fd, math.atan2(ty, tx)):
                            add(cx, cy, fw, fd, tx, ty, dcbd)
                            t += fw + R.uniform(0.5, 2.5)
                        else:
                            t += 1.5

    # then whatever room is left: buildings facing the nearest street, biggest that fits
    from scipy.spatial import cKDTree
    samples, dirs = [], []
    for r in roads:
        for (ax_, ay), (bx, by) in zip(r["p"], r["p"][1:]):
            L = math.hypot(bx - ax_, by - ay)
            for k in range(int(L // 2) + 1):
                samples.append((ax_ + (bx - ax_) * k * 2 / max(L, 1e-6), ay + (by - ay) * k * 2 / max(L, 1e-6)))
                dirs.append(((bx - ax_) / max(L, 1e-6), (by - ay) / max(L, 1e-6)))
    rtree = cKDTree(np.array(samples))
    lattice = [(x, y) for x in range(8, W - 8, 5) for y in range(8, H - 8, 5)]
    R.shuffle(lattice)
    for x, y in lattice:
        if blocked[y, x]:
            continue
        tx, ty = dirs[rtree.query((x, y))[1]]
        dcbd = math.hypot(x - al[0], y - al[1])
        sizes = [(30, 24), (24, 20), (18, 16), (14, 12)] if dcbd < 330 else [(20, 16), (16, 14), (12, 12), (10, 10)]
        for fw, fd in sizes:
            if place(x, y, fw, fd, math.atan2(ty, tx)):
                add(x, y, fw, fd, tx, ty, dcbd)
                break
    print(f"{len(buildings)} buildings")

    # --- the street surfaces: asphalt, raised sidewalks with kerbs, medians, the land between
    from shapely.geometry import LineString, Point, Polygon, box
    from shapely.ops import unary_union
    from shapely.prepared import prep
    from shapely import STRtree
    lines_ = [LineString(r["p"]) for r in roads]
    road = unary_union([ln.buffer(r["w"] / 2, quad_segs=6) for ln, r in zip(lines_, roads)])
    road = road.buffer(0.7, quad_segs=6).buffer(-0.7, quad_segs=6).simplify(0.05)  # (no slivers between carriageways)
    # (the squares round Safat and the Kuwait Towers are raised paving, not road)
    road = road.difference(unary_union([Point(*LAND[k]).buffer(r_, quad_segs=16) for k, r_ in (("safat", 25), ("towers", 31))]))
    # the land the city stands on: 9 m back from the water (as the buildings), inside its area
    lm_ = sdf[::2, ::2] >= 9
    cells_ = []
    for y in range(lm_.shape[0]):
        row = lm_[y]
        x = 0
        while x < row.size:
            if row[x]:
                x1 = x
                while x1 < row.size and row[x1]:
                    x1 += 1
                cells_.append(box(x * 2, y * 2, x1 * 2, y * 2 + 2))
                x = x1
            else:
                x += 1
    land_ = unary_union(cells_).buffer(1.5).buffer(-1.5).simplify(0.8).intersection(box(0.5, 0.5, W - 0.5, H - 0.5))
    plinth = land_.difference(road).buffer(0)  # raised: sidewalks, medians, the plots behind
    walk = plinth.intersection(road.buffer(SIDEWALK, quad_segs=6))
    lots = plinth.difference(road.buffer(SIDEWALK, quad_segs=6))
    parts = list(plinth.geoms) if plinth.geom_type == "MultiPolygon" else [plinth]
    islands = unary_union([q for q in parts if q.buffer(-(SIDEWALK - 0.1)).is_empty])  # medians and traffic islands
    road_p, plinth_p, islands_p = prep(road), prep(plinth), prep(islands.buffer(0.05))
    rtree_ = STRtree(lines_)

    def near_road(x, y):
        return roads[int(rtree_.nearest(Point(x, y)))]

    def flat(cs):
        return [c for q in list(cs)[:-1] for c in g(q)]

    def polys(geom, keep=0.5):
        out = []
        for q in (geom.geoms if hasattr(geom, "geoms") else [geom]):
            if q.geom_type != "Polygon" or q.area < keep:
                continue
            out.append([flat(q.exterior.coords)] + [flat(h.coords) for h in q.interiors if Polygon(h).area > 0.2])
        return out

    def segs(geom):
        out = []
        for q in (geom.geoms if hasattr(geom, "geoms") else [geom]):
            if q.geom_type == "LineString" and q.length > 0.3:
                out.append(list(q.coords))
            elif hasattr(q, "geoms"):
                out += segs(q)
        return out

    def oriented(cs):
        """the line turned so the road is on its right (the raised side on its left)"""
        votes = 0
        for (ax_, ay), (bx, by) in zip(cs, cs[1:]):
            L = math.hypot(bx - ax_, by - ay)
            if L < 1e-6:
                continue
            lx, ly = -(by - ay) / L, (bx - ax_) / L
            votes += 1 if road_p.contains(Point((ax_ + bx) / 2 + lx * 0.3, (ay + by) / 2 + ly * 0.3)) else -1
        return cs[::-1] if votes > 0 else cs

    def along(cs, step, first):
        """points every `step` m along a line: (x, y, tx, ty)"""
        out, acc, nxt = [], 0.0, first
        for (ax_, ay), (bx, by) in zip(cs, cs[1:]):
            L = math.hypot(bx - ax_, by - ay)
            if L < 1e-6:
                continue
            tx, ty = (bx - ax_) / L, (by - ay) / L
            while nxt <= acc + L:
                t = nxt - acc
                out.append((ax_ + tx * t, ay + ty * t, tx, ty))
                nxt += step
            acc += L
        return out

    edge_all = road.boundary.intersection(land_)
    kerbs = [oriented(c) for c in segs(edge_all)]
    kerb_out = []
    for cs in kerbs:
        mid = LineString(cs).interpolate(0.5, normalized=True)
        kerb_out.append([1 if islands_p.contains(mid) else 0] + [c for q in cs for c in g(q)])
    edges = [[c for q in cs for c in g(q)] for cs in segs(land_.boundary.difference(road.buffer(0.05)))]
    print("islands", len(getattr(islands, "geoms", [islands])), "wide enough for lamps", sum(1 for q in getattr(islands, "geoms", [islands]) if not q.buffer(-0.5).is_empty))
    print(f"streets: road {road.area / 1e3:.0f}k m2, sidewalks {walk.area / 1e3:.0f}k m2, kerbs {sum(LineString(c).length for c in kerbs) / 1e3:.1f} km")

    # --- trees and lamps: only on the raised parts (sidewalks and medians), never on the road
    MAIN = ("motorway", "trunk", "primary", "secondary", "tertiary")
    palms, lamps = [], []
    taken, lamp_at = [], []

    def free(x, y, r):
        return all((x - a) ** 2 + (y - b) ** 2 > r * r for a, b in taken)

    def clear_of_road(x, y, r):
        return plinth_p.contains(Point(x, y)) and not road_p.intersects(Point(x, y).buffer(r, quad_segs=4))

    def far_from_junction(x, y, r):
        return jtree is None or jtree.query((x, y))[0] > r

    # down the middle of the medians: double lamps on the main roads, palms between them
    for q in (islands.geoms if hasattr(islands, "geoms") else [islands]):
        if q.geom_type != "Polygon":
            continue
        for inset, step, kind in ((0.5, 34.0, "lamp"), (1.3, 11.0, "palm")):
            core = q.buffer(-inset)
            for c in (core.geoms if hasattr(core, "geoms") else [core]):
                if c.is_empty or c.geom_type != "Polygon":
                    continue
                for x, y, tx, ty in along(list(c.exterior.coords), step, step / 2):
                    if not clear_of_road(x, y, inset - 0.05) or not far_from_junction(x, y, 12):
                        continue
                    r = near_road(x, y)
                    if kind == "lamp":
                        if r["k"] in MAIN and free(x, y, 16):
                            lamps.append(g((x, y)) + [round(-ty, 3), round(tx, 3), 1])
                            taken.append((x, y))
                            lamp_at.append((x, y))
                    elif free(x, y, 7):
                        palms.append(g((x, y)) + [0])
                        taken.append((x, y))
    # along the sidewalks: lamps by the kerb on two-way main roads, trees a little further in
    for cs in kerbs:
        mid = LineString(cs).interpolate(0.5, normalized=True)
        if islands_p.contains(mid):
            continue
        r = near_road(mid.x, mid.y)
        if r["k"].startswith("motorway"):
            continue
        gulf = "Gulf" in r["name"]
        if r["k"] in MAIN:
            for x, y, tx, ty in along(cs, 32.0, 6.0):
                lx, ly = -ty, tx
                px, py = x + lx * 0.6, y + ly * 0.6
                if clear_of_road(px, py, 0.4) and far_from_junction(px, py, 10) and free(px, py, 12) and all((px - a) ** 2 + (py - b) ** 2 > 22 * 22 for a, b, *_ in lamp_at):
                    lamps.append(g((px, py)) + [round(-lx, 3), round(-ly, 3), 0])  # (its arm out over the road)
                    taken.append((px, py))
                    lamp_at.append((px, py))
        for x, y, tx, ty in along(cs, 10.0 if gulf else 13.0, 5.0):
            lx, ly = -ty, tx
            px, py = x + lx * 1.4, y + ly * 1.4
            if clear_of_road(px, py, 1.1) and far_from_junction(px, py, 9) and free(px, py, 6):
                palms.append(g((px, py)) + [0 if gulf or r["k"] in MAIN else 1])
                taken.append((px, py))
    print(f"{len(palms)} trees, {len(lamps)} lamps")

    # --- the files
    city = {
        "note": "built by tools/kuwait/build_city.py from OpenStreetMap data (c) OpenStreetMap contributors, ODbL 1.0",
        "scale": SCALE, "rect": [round(GX0, 2), round(GZ0, 2), round(GX0 + W, 2), round(GZ0 + H, 2)],
        "roads": [{"k": r["k"], "w": r["w"], "o": int(r["o"]), "p": [c for p in r["p"] for c in g(p)]} for r in roads],
        "dashes": dashes, "buildings": buildings, "palms": palms, "lamps": lamps,
        "surface": {"road": polys(road.intersection(box(0, 0, W, H)), 1.0), "walk": polys(walk), "lots": polys(lots, 2.0),
                    "kerbs": kerb_out, "edges": edges},
        "landmarks": {k: g(v) for k, v in LAND.items()},
    }
    json.dump(city, open(os.path.join(MAPS, "city.json"), "w"), separators=(",", ":"))
    print(f"city.json {os.path.getsize(os.path.join(MAPS, 'city.json')) / 1e6:.2f} MB")


if __name__ == "__main__":
    main()

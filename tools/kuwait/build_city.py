"""
Kuwait City from OpenStreetMap, 4 times smaller than real (the rest of the map is 40 times smaller).

Reads  assets-src/maps/kuwait-base.npz     the map's layers before the city (heights, coast, solid)
       assets-src/maps/kuwait-base.json    and its info (places) before the city
       assets-src/maps/osm-kuwait-city.json OSM roads, coastline and landmarks (ODbL)
Writes public/assets/maps/kuwait.bin       the map with the city's real coast blended into it
       public/assets/maps/kuwait.json      its places, and where the city is ("city")
       public/assets/maps/city.json        the city: roads, lane markings, buildings, palms, lamps,
                                           landmarks (game metres)

The city is the area of real Kuwait City from the National Assembly to Dasman and the Kuwait
Towers, and from the Gulf down to just past the First Ring Road (5 x 4.4 km, so 1.25 x 1.1 km in
the game). Inside it the coast is OSM's; round it the coast blends over 160 m into the map's own.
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
BAND = 160.0  # game m round it over which the coast blends into the map's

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
    """land (True) and sea on the raster, from OSM's coastline (land on its left)"""
    img = Image.new("L", (W, H), 0)
    g = ImageDraw.Draw(img)
    for w in osm["ways"]:
        if w["k"] == "coastline":
            g.line([local(a, b) for a, b in w["g"]], fill=1, width=2)
    line = np.asarray(img, bool)
    lab, _ = ndimage.label(~line)
    seed = lab[4, W // 2]  # the Gulf, north of the city
    assert seed > 0
    return lab != seed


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

    land = land_mask(osm)
    sdf = np.where(land, ndimage.distance_transform_edt(land), -ndimage.distance_transform_edt(~land)).astype(np.float32)
    print(f"city {W} x {H} m, land {land.mean():.0%}")

    # --- where on the map: the city's edges should meet the map's own land and sea
    places = {p["name"]: (p["x"], p["z"]) for p in info["places"]}
    keep_out = [places[k] for k in ("Jahra", "Ahmadi", "Fahaheel", "Failaka Island", "Subiya", "Jal Az-Zor ridge") if k in places]
    ring = []
    for t in np.linspace(0, 1, 120, endpoint=False):
        ring += [(t * W, -20), (t * W, H + 20), (-20, t * H), (W + 20, t * H)]
    ring = np.array(ring)
    inside = np.clip(ring, 0, [W - 1, H - 1]).astype(int)
    city_side = sdf[inside[:, 1], inside[:, 0]] > 0
    home = ((RX0 + RX1) / 2 / 40 + 449.0, (RY0 + RY1) / 2 / 40 - 387.0)  # where the 1:40 map has it
    best = None
    for ax in range(-200, 1000, 8):
        for az in range(-1100, 300, 8):
            gx0, gz0 = ax - W / 2, az - H / 2
            if any(gx0 - 40 < px < gx0 + W + 40 and gz0 - 40 < pz < gz0 + H + 40 for px, pz in keep_out):
                continue
            gx, gz = gx0 + ring[:, 0], gz0 + ring[:, 1]
            i = np.clip(np.round((gx - x0) / cell).astype(int), 0, n - 1)
            j = np.clip(np.round((gz - z0) / cell).astype(int), 0, n - 1)
            score = np.mean((coast[j, i] > 0) == city_side) - 0.00015 * math.hypot(ax - home[0], az - home[1])
            if best is None or score > best[0]:
                best = (score, gx0, gz0)
    _, GX0, GZ0 = best
    print(f"placed at x {GX0:.0f}..{GX0 + W:.0f}, z {GZ0:.0f}..{GZ0 + H:.0f} (edges agree {best[0]:.2f})")

    # --- the map's layers round the city: its coast, blended into the map's over BAND
    lo_i, hi_i = int((GX0 - BAND - x0) / cell) - 1, int((GX0 + W + BAND - x0) / cell) + 2
    lo_j, hi_j = int((GZ0 - BAND - z0) / cell) - 1, int((GZ0 + H + BAND - z0) / cell) + 2
    I, J = np.meshgrid(np.arange(lo_i, hi_i), np.arange(lo_j, hi_j))
    gx, gz = x0 + I * cell, z0 + J * cell
    u, v = gx - GX0, gz - GZ0
    cu, cv = np.clip(u, 0, W - 1), np.clip(v, 0, H - 1)
    out = np.hypot(u - cu, v - cv)
    w = smooth(0, BAND, out)
    s_city = ndimage.map_coordinates(sdf, [cv, cu], order=1)
    s_map = coast[J, I] / 2.0
    s = (1 - w) * s_city + w * s_map
    h_rule = np.where(s > 0, -1.0 + 1.0 * smooth(0, 6, s), -1.4 - np.minimum(5.0, -s * 0.03))
    h_map = height[J, I] / 100.0
    h = (1 - w) * h_rule + w * h_map
    h = np.where(s > 0, np.maximum(h, -1.0 + 0.9 * smooth(0, 6, s)), np.minimum(h, -1.05))
    near = w < 1
    height[J[near], I[near]] = h[near] * 100
    coast[J[near], I[near]] = np.clip(s[near] * 2, -32767, 32767)
    solid[J[near], I[near]] = h[near] * 100
    np.stack([height, coast, solid]).astype(np.int16).tofile(os.path.join(MAPS, "kuwait.bin"))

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

    # --- palms along Gulf Road, lamps along the main roads
    palms, lamps = [], []
    for r in roads:
        gulf = "Gulf" in r["name"]
        main = r["k"] in ("trunk", "primary", "secondary", "motorway")
        if not (gulf or main):
            continue
        pts = r["p"]
        for (ax_, ay), (bx, by) in zip(pts, pts[1:]):
            L = math.hypot(bx - ax_, by - ay)
            if L < 1e-6:
                continue
            tx, ty = (bx - ax_) / L, (by - ay) / L
            for side in (1, -1):
                nx, ny = -ty * side, tx * side
                off = r["w"] / 2 + 1.6
                step = 15.0 if gulf else 32.0
                t = step / 2
                while t < L:
                    px, py = ax_ + tx * t + nx * off, ay + ty * t + ny * off
                    ix, iy = int(px), int(py)
                    if 0 <= ix < W and 0 <= iy < H and sdf[iy, ix] > 3 and (jtree is None or jtree.query((px, py))[0] > 14):
                        if gulf:
                            palms.append(g((px, py)))
                        else:
                            lamps.append(g((px, py)) + [round(-nx, 3), round(-ny, 3)])  # (its arm out over the road)
                    t += step

    # --- the files
    city = {
        "note": "built by tools/kuwait/build_city.py from OpenStreetMap data (c) OpenStreetMap contributors, ODbL 1.0",
        "scale": SCALE, "rect": [round(GX0, 2), round(GZ0, 2), round(GX0 + W, 2), round(GZ0 + H, 2)],
        "roads": [{"k": r["k"], "w": r["w"], "o": int(r["o"]), "p": [c for p in r["p"] for c in g(p)]} for r in roads],
        "dashes": dashes, "buildings": buildings, "palms": palms, "lamps": lamps,
        "landmarks": {k: g(v) for k, v in LAND.items()},
    }
    json.dump(city, open(os.path.join(MAPS, "city.json"), "w"), separators=(",", ":"))
    # places: the ones the city now covers go; the city's own come in
    rx0, rz0, rx1, rz1 = city["rect"]
    keep = [p for p in info["places"] if p["name"] != "Kuwait City" and not (rx0 - 40 < p["x"] < rx1 + 40 and rz0 - 40 < p["z"] < rz1 + 40)]
    sx, sz = city["landmarks"]["safat"]
    tx_, tz_ = city["landmarks"]["towers"]
    info["places"] = [{"name": "Kuwait City", "x": sx, "z": sz, "note": "Safat Square"},
                      {"name": "Kuwait Towers", "x": tx_, "z": tz_ + 40}] + keep
    info["city"] = {"rect": city["rect"], "scale": SCALE, "note": "Kuwait City, 4 times smaller than real (tools/kuwait/build_city.py)"}
    json.dump(info, open(os.path.join(MAPS, "kuwait.json"), "w"))
    print("places:", [p["name"] for p in info["places"]])
    print(f"city.json {os.path.getsize(os.path.join(MAPS, 'city.json')) / 1e6:.2f} MB")


if __name__ == "__main__":
    main()

"""Basra's (or Al Khafji's) buildings, in build_buildings.py's own format, with its measures of what's clear of a street.

    python3 tools/kuwait/basra_buildings.py [khafji]  (after its streets and basra_ground.py; about 9 minutes, Khafji 1)

OpenStreetMap has only some of them: its outlines stand where they are, but where one's in a street's way it's left out. The rest are
lots along the streets, where WorldCover says the ground is built on: a Basra house's plot, 8 to 13 m wide (wider where the streets are closest) and 14 to 21 m deep, wall to
wall with the next, a small forecourt behind its gate and one or two storeys; shops with a flat or an office over them on the main
streets, sheds and workshops on industrial land. In Al Khafji the plots are a Saudi town's: 18 to 25 m wide and 22 to 28 m deep, a villa
standing clear inside its wall. Mosques, schools, hospitals and fuel stations stand where the map has them. Nothing
military is taken in. Kuwait's tiles aren't touched.
"""
import json, math, os, pickle, sys, time
from collections import Counter, defaultdict
import numpy as np
import shapely
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon
import basra_ground as G
import build_buildings as bb
import build_streets as bs
from build_basra import src, wline
from build_streets import log

RESERVED = {"park", "garden", "pitch", "stadium", "school", "hospital", "mosque", "fuel", "mall", "supermarket", "parking", "market",
            "cemetery", "quarry", "landfill", "water", "farmland", "forest", "construction", "worship", "grass"}
FULL = 1200.0                       # how many buildings a square kilometre has at the most, or near it
BUILT = 0.5                         # how much of a lot WorldCover must have as built on
SHOPPING = {"primary", "secondary", "tertiary"}


class Placed:
    """what stands already: shapes by 50 m square, so a new one is tried only against those near it"""

    def __init__(self):
        self.cells = defaultdict(list)

    def keys(self, p):
        x0, z0, x1, z1 = p.bounds
        for a in range(int(x0 // 50), int(x1 // 50) + 1):
            for b in range(int(z0 // 50), int(z1 // 50) + 1):
                yield a, b

    def hits(self, p, slack=0.12):
        q = p.buffer(-slack)
        for k in self.keys(p):
            for o in self.cells.get(k, ()):
                if o.intersects(q):
                    return True
        return False

    def add(self, p):
        for k in self.keys(p):
            self.cells[k].append(p)


def main():
    t0 = time.time()
    with open(os.path.join(bs.ROOT, "assets-src", "maps", ".cache", G.PLACE + ".pickle"), "rb") as f:
        P = pickle.load(f)
    gulf = G.PLACE == "khafji"
    fresh, region, land = set(P["fresh"]), P["region"], P["land"]
    shapely.prepare(region)
    shapely.prepare(land)
    tiles, _ = bb.load_tiles()
    near = {(i + a, j + b) for i, j in fresh for a in (-1, 0, 1) for b in (-1, 0, 1)}
    lines, clear, roads = [], [], []
    seen_nodes = {}
    for k in sorted(near & set(tiles)):
        t = tiles[k]
        at = defaultdict(list)
        for r in t["roads"]:
            keep = np.r_[True, np.hypot(*np.diff(r["p"], axis=0).T) > 0.02]
            p = r["p"][keep]
            if len(p) < 2:
                continue
            lane = r["cls"] == "service"
            lines.append(LineString(p))
            clear.append((bb.lane_clearance(r) if lane else bb.clearance(r)) + bb.SAFE)
            at[r["a"]].append(r)
            at[r["b"]].append(r)
            if not lane and k in fresh:
                roads.append((k, r, p))
        for n, rs in at.items():
            x, z, deg, kind = t["nodes"][n]
            rs = [r for r in rs if r["cls"] != "service"]
            if len(rs) >= 3 and n not in seen_nodes:
                seen_nodes[n] = 1
                lines.append(Point(x, z))
                clear.append(bb.junction_r(rs))
    clear = np.array(clear)
    lines = np.array(lines, dtype=object)
    tree, reach = STRtree(lines), float(clear.max())
    def off_streets(p, slack=0.0):
        k = tree.query(p.buffer(reach))
        return not len(k) or bool((shapely.distance(lines[k], p) >= clear[k] - slack).all())
    log(f"{len(roads)} streets' pieces ({time.time() - t0:.0f} s)")
    # the land: mapped areas, and what the satellite saw built on
    areas = []
    for e in src("areas"):
        k = bs.area_kind(e["t"])
        if k and len(e["g"]) > 3 and e["g"][0] == e["g"][-1]:
            q = Polygon(wline(e["g"][:-1])).buffer(0)
            if q.area > 30:
                areas.append((k, e["t"].get("name:en") or e["t"].get("name"), q, e["id"]))
    shut = STRtree([a[2] for a in areas if a[0] in RESERVED])
    works = [a[2] for a in areas if a[0] == "industrial"]
    trade = [a[2] for a in areas if a[0] in ("commercial", "retail")]
    works_t, trade_t = STRtree(works), STRtree(trade)
    in_any = lambda tr, p: len(tr.query(p, predicate="intersects")) > 0
    wc = G.crop() == 50
    lat1, lon0 = G.BOX[1], G.BOX[2]
    def built(p, n=4):
        """how much of a rectangle (its corners) is built on"""
        c = np.asarray(p)
        u, v = np.meshgrid((np.arange(n) + 0.5) / n, (np.arange(n) + 0.5) / n)
        q = c[0] + (c[1] - c[0]) * u.reshape(-1, 1) + (c[3] - c[0]) * v.reshape(-1, 1)
        r = ((lat1 - (bs.LAT0 - q[:, 1] / bs.M_LAT)) * 12000).astype(int)
        s = ((bs.LON0 + q[:, 0] / bs.M_LON - lon0) * 12000).astype(int)
        ok = (r >= 0) & (r < wc.shape[0]) & (s >= 0) & (s < wc.shape[1])
        return float(wc[np.clip(r, 0, wc.shape[0] - 1), np.clip(s, 0, wc.shape[1] - 1)][ok].sum()) / (n * n)
    recs, placed, st = defaultdict(list), Placed(), Counter()
    def put(kind, ring, seed, **more):
        c = bb.centroid(np.asarray(more["lot"] if more.get("lot") is not None and not len(ring) else ring, float))
        k = (int(c[0] // 1000), int(c[1] // 1000))
        if k not in fresh or not region.contains(Point(*c)):
            return False
        r = {"kind": kind, "p": ring, "lot": None, "gate": 255, "flags": 0, "levels": None, "height": None, "seed": seed, "name": None, **more}
        recs[k].append(r)
        return True
    # what's mapped
    for b in src("buildings"):
        t, g = b["t"], b["g"]
        if len(g) < 4 or g[0] != g[-1]:
            continue
        ring = wline(g[:-1])
        if len(ring) > 60:
            ring = bb.dp(ring, 0.4)
        q = Polygon(ring)
        if not q.is_valid or q.area < 12 or len(ring) > 120:
            st["mapped: no good shape"] += 1
            continue
        # (one that reaches onto a street's pavement is drawn in a little, as Kuwait's are)
        about = bb.centroid(ring)
        for f in (1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7):
            r = Polygon(about + (ring - about) * f)
            if land.contains(r) and off_streets(r) and not placed.hits(r, 0.3):
                q, ring = r, about + (ring - about) * f
                break
        else:
            st["mapped: in a street's, the water's or another's way"] += 1
            continue
        kind = bb.osm_kind(t, q.area) or ("villa" if q.area < 320 else "commercial" if q.area < 1600 else "warehouse")
        lv, h = bb.num(t.get("building:levels")), bb.num(t.get("height"))
        rnd = bb.Rnd(b["id"])
        levels = int(lv) if lv else None if h else {"villa": 1 if rnd() < 0.45 else 2, "commercial": 2 + int(rnd() * 2), "apartment": 3 + int(rnd() * 2),
                                                     "school": 2, "hospital": 3, "tower": 6}.get(kind, 1)
        if levels is None:
            levels = max(1, round(h / 3.4))
        # (a house of five storeys is flats; one of forty is a slip of the hand)
        if kind == "villa" and levels > 4:
            kind, levels = ("apartment", levels) if levels <= 12 else ("villa", 2)
        name = (t.get("name:en") or t.get("name")) if kind in ("mosque", "mall", "coop", "school", "hospital", "tower") else None
        if put(kind, ring, b["id"], flags=bb.REAL, levels=min(levels, 40), height=h, name=name):
            placed.add(q)
            st["mapped"] += 1
    # places mapped with no building in them
    for kind, name, q, oid in areas:
        k = bb.FACILITY.get(kind)
        if not k or placed.hits(q, 1.0):
            continue
        c, u, a, b = bb.min_rect(np.asarray(q.exterior.coords)[:-1])[:4]
        for f in (0.8, 0.65, 0.5, 0.35):
            w, d = min(a * f, 34.0), min(b * f, 26.0)
            if min(w, d) < 7:
                break
            ring = bb.rect_pts(c, u, w / 2, d / 2)
            r = Polygon(ring)
            if q.contains(r) and off_streets(r) and land.contains(r):
                if put(k, np.asarray(ring), oid, levels=2 if k in ("school", "hospital", "coop", "mall") else 1, name=name if k != "fuel" else None):
                    placed.add(r)
                    st["place: " + k] += 1
                break
    log(f"mapped: {dict(st)} ({time.time() - t0:.0f} s)")
    # lots along the streets: the side streets last, so the shops get the main ones
    order = {"primary": 0, "secondary": 1, "tertiary": 2, "unclassified": 3, "residential": 4, "living_street": 5}
    roads = sorted((r for r in roads if r[1]["cls"] in bb.FRONTS and not (r[1]["br"] or r[1]["tu"] or r[1]["rb"])),
                   key=lambda r: (order[r[1]["cls"]], r[0], r[1]["way"], r[1]["a"]))
    # (where the streets are closest the plots are wider, so that no square kilometre has many more buildings than Kuwait's fullest:
    #  a phone has to hold them)
    long = Counter()
    for k, r, p in roads:
        long[k] += float(np.hypot(*np.diff(p, axis=0).T).sum())
    wider = {k: min(1.5, max(1.0, v * 0.075 / FULL)) for k, v in long.items()}
    for n, (k, r, p) in enumerate(roads):
        line = LineString(p)
        L = line.length
        rnd = bb.Rnd(bb.h32(G.PLACE, r["way"], r["a"], r["b"]))
        main_ = r["cls"] in SHOPPING
        for side in ((1,) if r["one"] and r["cls"] in bb.DUAL else (1, -1)):
            s = 1.0 + 2 * rnd()
            while s < L - 6:
                m = line.interpolate(min(L, s + 5))
                a0, a1 = line.interpolate(max(0, s + 1)), line.interpolate(min(L, s + 10))
                ux, uz = a1.x - a0.x, a1.y - a0.y
                e = math.hypot(ux, uz) or 1
                # (the right of the way it runs: z south, so (-uz, ux))
                vx, vz = -uz / e * side, ux / e * side
                off = bb.clearance(r) + bb.SAFE + 0.05
                at = (m.x + vx * (off + 7), m.y + vz * (off + 7))
                spot = Point(at)
                if built([(at[0] - 5, at[1] - 5), (at[0] + 5, at[1] - 5), (at[0] + 5, at[1] + 5), (at[0] - 5, at[1] + 5)], 3) < BUILT or in_any(shut, spot):
                    s += 9
                    continue
                # (Al Khafji's seafront: the sand between the coast road and the water stays open)
                if gulf and land.boundary.distance(spot) < 90 and land.boundary.distance(spot) < land.boundary.distance(m):
                    s += 9
                    continue
                work, shops = in_any(works_t, spot), (main_ and not (gulf and r["cls"] == "tertiary" and rnd() < 0.6)) or in_any(trade_t, spot)
                if work:
                    kind, w, deep = "warehouse" if rnd() < 0.5 else "workshop", rnd.uni(18, 32), (rnd.uni(24, 34), 18.0)
                elif shops:
                    kind, w, deep = "commercial", rnd.uni(10, 18) * wider[k], (rnd.uni(16, 22), 14.0, 11.5)
                elif gulf:
                    kind, w, deep = "villa", rnd.uni(18, 25), (rnd.uni(24, 28), 21.0, 17.5)
                else:
                    kind, w, deep = "villa", rnd.uni(8.6, 13) * wider[k], (rnd.uni(18, 21), 16.5, 14.2)
                got = False
                for tryw in (w, max(8.6, w * 0.75)):
                    b0, b1 = line.interpolate(s), line.interpolate(min(L, s + tryw))
                    gx, gz = b1.x - b0.x, b1.y - b0.y
                    g = math.hypot(gx, gz)
                    if g < tryw * 0.93:
                        continue
                    gx, gz = gx / g, gz / g
                    nx, nz = -gz * side, gx * side
                    o = np.array([b0.x + nx * off, b0.y + nz * off])
                    u, v = np.array([gx, gz]), np.array([nx, nz])
                    for d in deep:
                        lot = np.array([o, o + u * tryw, o + u * tryw + v * d, o + v * d])
                        q = Polygon(lot)
                        if not placed.hits(q) and off_streets(q) and land.contains(q) and built(lot) >= BUILT and not in_any(shut, q):
                            got = True
                            break
                    if got:
                        break
                if not got:
                    s += 4
                    continue
                fr = lambda a, b, c, e: np.array([o + u * a + v * c, o + u * b + v * c, o + u * b + v * e, o + u * a + v * e])
                seed = bb.h32("lot", r["way"], side, round(float(o[0]), 1), round(float(o[1]), 1))
                if kind == "villa" and gulf:
                    sides = rnd.uni(1.6, 2.6)
                    ring, flags, lv = fr(sides, tryw - sides, rnd.uni(3.6, 5.6), d - rnd.uni(1.6, 2.8)), bb.WALLED | (bb.TREE if rnd() < 0.5 else 0), 2 if rnd() < 0.72 else 3 if rnd() < 0.3 else 1
                elif kind == "villa":
                    front = rnd.uni(2.6, 3.6) if d < 15 else rnd.uni(3.2, 5.4)
                    ring, flags, lv = fr(0.25, tryw - 0.25, front, d - rnd.uni(0.4, 1.4)), bb.WALLED | (bb.TREE if rnd() < 0.4 else 0), 1 if rnd() < 0.4 else 2
                elif kind == "commercial":
                    ring, flags, lv = fr(0.2, tryw - 0.2, 0.4, d - rnd.uni(0.5, 1.5)), bb.SHOPS, 1 + int(rnd() * (3.2 if r["cls"] != "tertiary" else 2.4))
                else:
                    ring, flags, lv = fr(1.0, tryw - 1.0, rnd.uni(5, 8), d - 1.0), bb.WALLED, 1
                walled = bool(flags & bb.WALLED)
                if put(kind, ring, seed, lot=lot if walled else None, gate=0 if walled else 255, flags=flags, levels=lv):
                    placed.add(q)
                    st["lot: " + kind] += 1
                s += tryw + (0.0 if kind != "warehouse" else 2.0)
        if n % 6000 == 0:
            log(f"  {n} / {len(roads)} ({time.time() - t0:.0f} s)")
    out = bb.OUT
    with open(os.path.join(out, "index.json")) as f:
        idx = json.load(f)
    rows = {(t[0], t[1]): t for t in idx["tiles"]}
    size = 0
    for k, rs in sorted(recs.items()):
        b = bb.encode(k, rs)
        with open(os.path.join(out, f"{k[0]}_{k[1]}.bin"), "wb") as f:
            f.write(b)
        rows[k] = [k[0], k[1], len(b), len(rs)]
        size += len(b)
    idx["tiles"] = [rows[k] for k in sorted(rows)]
    idx["counts"] = {"buildings": sum(t[3] for t in idx["tiles"]), "bytes": sum(t[2] for t in idx["tiles"])}
    with open(os.path.join(out, "index.json"), "w") as f:
        json.dump(idx, f, separators=(",", ":"))
    log(f"{dict(st)}; {len(recs)} tiles, {size / 1e6:.1f} MB, {time.time() - t0:.0f} s")


if __name__ == "__main__":
    G.at_place((sys.argv + ["basra"])[1])
    main()

"""Real-size Kuwait: what stands beside the roads that needs the whole country's map to place (the rest
is placed tile by tile in the game: src/world/real/roadside/plan.ts).

    python3 -I tools/kuwait/build_roadside.py            (about half a minute)

In: the street tiles (public/assets/real/tiles/, build_streets.py) and, from assets-src/maps/real/
(OpenStreetMap, (c) OpenStreetMap contributors, ODbL 1.0): osm-waytags.json.gz (the exits' `destination`,
`destination:lang:en`, `destination:ref`; `maxspeed`), osm-landuse.json.gz (the fuel stations,
`amenity=fuel`; the schools' grounds), osm-buildings.json.gz (police stations, ministries and government
offices, courts, fire stations, schools: where a flag of Kuwait flies) and osm-busstations.json.gz (the
bus stations: Kuwait City's, in Mirqab).

Out (public/assets/real/roadside/):
  index.json     the fuel stations (each a lot: its middle, turn, size, whether it has room for a car
                 wash) and the city's bus station, and the tiles that have a file of their own
  {i}_{j}.json   a tile's
                   "g": overhead signs before the motorways' and trunk roads' exits: each
                        [x, z, y, yaw, half, kind, panels] (world m; yaw the Kit's, the way the signs face,
                        towards the traffic; `half` the carriageway's half width; kind 0 a gantry across
                        the carriageway, 1 a cantilever from the right-hand shoulder); a panel is
                        [arabic, english, route number or "", arrow] (arrow 0 ahead, 1 off to the right)
                   "s": the ways whose speed limit OpenStreetMap knows (maxspeed): their limit signs
                        say what it says (the others' speed is the class's guess: no sign)
                   "f": flagpoles by the civic buildings: [x, z, poles, yaw, height] (a row of `poles`
                        4 m apart across yaw)
Everything is placed off the carriageways: a gantry's legs on the shoulders, clear of every other road;
a flagpole in front of its building, beyond the street's pavement, outside every building's outline.
The tool prints how many of each it placed and why the others weren't.

ODbL: the files are a database derived from OpenStreetMap, (c) OpenStreetMap contributors, under the
Open Database License 1.0; the game credits "(c) OpenStreetMap contributors".
"""
import gzip, json, math, os, sys
from collections import Counter, defaultdict
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_streets as bs  # noqa: E402

ROOT = bs.ROOT
TILES = os.path.join(ROOT, "public", "assets", "real", "tiles")
OUT = os.path.join(ROOT, "public", "assets", "real", "roadside")
TILE = 1000.0
CELL = 64.0

MAIN = {"motorway", "trunk"}
LINKS = {"motorway_link", "trunk_link", "primary_link"}
SIDE = {"motorway": 3, "motorway_link": 2.5, "trunk": 3, "trunk_link": 2.5, "primary": 3, "primary_link": 2,
        "secondary": 3, "secondary_link": 2, "tertiary": 2.5, "tertiary_link": 2, "unclassified": 2.5,
        "residential": 2.5, "living_street": 2, "service": 0}
KERB_W = 0.3

# Arabic for the places the signs point to, where OpenStreetMap only has them in English
AR = {
    "Kuwait City": "مدينة الكويت", "Jahra": "الجهراء", "Salmiya": "السالمية", "Fahaheel": "الفحيحيل", "Airport": "المطار",
    "Ahmadi": "الأحمدي", "Hawalli": "حولي", "Farwaniya": "الفروانية", "Doha": "الدوحة", "Doha Port": "ميناء الدوحة",
    "Messila": "المسيلة", "Sulaibiya": "الصليبية", "Sulaibikhat": "الصليبيخات", "Sharq": "الشرق", "Abdali": "العبدلي",
    "Nuwaiseeb": "النويصيب", "Wafra": "الوفرة", "Subiya": "الصبية", "Mangaf": "المنقف", "Shuwaikh": "الشويخ",
    "Khiran": "الخيران", "Saudi Arabia": "السعودية", "Iraq": "العراق", "Mutla": "المطلاع", "Sabah Al-Ahmad": "صباح الأحمد",
    "Jaber Al-Ahmad": "جابر الأحمد", "Shuwaikh Industrial Area": "الشويخ الصناعية", "Mubarak Al-Kabeer": "مبارك الكبير",
    "Abu Halifa": "أبو حليفة", "Fintas": "الفنطاس", "Mahboula": "المهبولة", "Rumaithiya": "الرميثية", "Jabriya": "الجابرية",
    "Qurain": "القرين", "Adan": "العدان", "Egaila": "العقيلة", "Sabahiya": "الصباحية", "Rai": "الري", "Ardhiya": "العارضية",
    "Kaifan": "كيفان", "Surra": "السرة", "Mishref": "مشرف", "Bayan": "بيان", "Salwa": "سلوى", "Shuwaikh Port": "ميناء الشويخ",
    "Ring Road": "الدائري",
}
ORD = {"1": ("First", "الأول"), "2": ("Second", "الثاني"), "3": ("Third", "الثالث"), "4": ("Fourth", "الرابع"),
       "5": ("Fifth", "الخامس"), "6": ("Sixth", "السادس"), "6.5": ("Sixth-and-a-half", "السادس والنصف"), "7": ("Seventh", "السابع")}


def log(*a):
    print(*a, flush=True)


# ---------------------------------------------------------------- the roads

class Roads:
    def __init__(self):
        idx = json.load(open(os.path.join(ROOT, "public", "assets", "real", "index.json")))
        self.pieces = []
        self.nodes = {}
        for i, j, _, _ in idx["tiles"]:
            t = bs.decode_tile(open(os.path.join(TILES, f"{i}_{j}.bin"), "rb").read())
            for n in t["nodes"]:
                self.nodes[n["id"]] = (n["x"] / bs.Q, n["z"] / bs.Q, n["degree"], n["kind"])
            for r in t["roads"]:
                p = np.stack([np.array(r["x"], float) / bs.Q, np.array(r["z"], float) / bs.Q], axis=1)
                seg = np.hypot(*(p[1:] - p[:-1]).T)
                self.pieces.append({**{k: r[k] for k in ("way", "cls", "oneWay", "bridge", "tunnel", "roundabout", "layer", "width", "name", "nameAr", "ref", "a", "b")},
                                    "p": p, "y": np.array(r["y"], float) / 100, "cum": np.concatenate([[0], np.cumsum(seg)]), "tile": (i, j)})
        # the segments, by cell
        ax, az, bx, bz, half, own = [], [], [], [], [], []
        for k, r in enumerate(self.pieces):
            p = r["p"]
            ax.append(p[:-1, 0]); az.append(p[:-1, 1]); bx.append(p[1:, 0]); bz.append(p[1:, 1])
            half.append(np.full(len(p) - 1, r["width"] / 2)); own.append(np.full(len(p) - 1, k))
        self.ax, self.az, self.bx, self.bz = (np.concatenate(v) for v in (ax, az, bx, bz))
        self.half, self.own = np.concatenate(half), np.concatenate(own)
        self.clear = np.array([self.pieces[k]["width"] / 2 + (KERB_W if self.pieces[k]["cls"] not in MAIN | LINKS else 0) + SIDE.get(self.pieces[k]["cls"], 2.5) for k in self.own])
        self.grid = defaultdict(list)
        c0 = np.floor(np.minimum(self.ax, self.bx) / CELL).astype(int), np.floor(np.minimum(self.az, self.bz) / CELL).astype(int)
        c1 = np.floor(np.maximum(self.ax, self.bx) / CELL).astype(int), np.floor(np.maximum(self.az, self.bz) / CELL).astype(int)
        for s in range(len(self.ax)):
            for ci in range(c0[0][s], c1[0][s] + 1):
                for cj in range(c0[1][s], c1[1][s] + 1):
                    self.grid[(ci, cj)].append(s)
        self.into, self.out = defaultdict(list), defaultdict(list)
        for k, r in enumerate(self.pieces):
            self.into[r["b"]].append(k)
            self.out[r["a"]].append(k)
            if not r["oneWay"]:
                self.into[r["a"]].append(k)
                self.out[r["b"]].append(k)
        log(f"roads: {len(self.pieces)} pieces, {len(self.ax)} segments, {len(self.nodes)} nodes")

    def near(self, x, z, r):
        """the segments within r of (x, z) (and their distances from it)"""
        ids = set()
        for ci in range(int(math.floor((x - r) / CELL)), int(math.floor((x + r) / CELL)) + 1):
            for cj in range(int(math.floor((z - r) / CELL)), int(math.floor((z + r) / CELL)) + 1):
                ids.update(self.grid.get((ci, cj), ()))
        if not ids:
            return np.zeros(0, int), np.zeros(0)
        s = np.fromiter(ids, int)
        dx, dz = self.bx[s] - self.ax[s], self.bz[s] - self.az[s]
        l2 = np.maximum(dx * dx + dz * dz, 1e-9)
        t = np.clip(((x - self.ax[s]) * dx + (z - self.az[s]) * dz) / l2, 0, 1)
        d = np.hypot(self.ax[s] + dx * t - x, self.az[s] + dz * t - z)
        keep = d < r
        return s[keep], d[keep]

    def at(self, k, s):
        """the point s along piece k: x, z, direction, height, the segment"""
        r = self.pieces[k]
        cum, p = r["cum"], r["p"]
        s = min(max(s, 0), cum[-1])
        q = int(min(max(np.searchsorted(cum, s) - 1, 0), len(p) - 2))
        L = max(cum[q + 1] - cum[q], 1e-9)
        u = (s - cum[q]) / L
        d = (p[q + 1] - p[q]) / L
        x, z = p[q] + (p[q + 1] - p[q]) * u
        return x, z, d[0], d[1], r["y"][q] + (r["y"][q + 1] - r["y"][q]) * u, q


# ---------------------------------------------------------------- the names on the signs

def split(s):
    return [v.strip() for v in (s or "").split(";") if v.strip()]


def ring_name(ref):
    if ref in ORD:
        en, ar = ORD[ref]
        return f"الدائري {ar}", f"{en} Ring Road"
    return None


def road_text(r, tags):
    """a road's name as a sign gives it: arabic, english, route number"""
    ref = (r.get("ref") or tags.get("ref") or "").split(";")[0]
    rn = ring_name(ref)
    if rn:
        return rn[0], rn[1], ref
    en, ar = r.get("name") or tags.get("name:en"), r.get("nameAr") or tags.get("name:ar")
    if en and not ar:
        ar = AR.get(en)
    if ar and not en:
        en = None
    if not en and not ar:
        return None
    return ar or "", en or "", ref if ref and len(ref) <= 3 else ""


def dest_text(tags):
    """an exit's destinations (OpenStreetMap's destination tags)"""
    en = split(tags.get("destination:lang:en"))
    ar = split(tags.get("destination"))
    if ar and not any(bs.is_arabic(a) for a in ar):
        en, ar = en or ar, []
    if not ar and en:
        ar = [AR[e] for e in en if e in AR]
    if not en and not ar:
        return None
    ref = split(tags.get("destination:ref"))
    return " · ".join(ar[:2]), " / ".join(en[:2]), ref[0] if ref and len(ref[0]) <= 3 else ""


# ---------------------------------------------------------------- the overhead signs

PLACES = []


def load_places():
    for e in bs.load_json_gz("osm-places.json.gz"):
        t = e.get("tags", {})
        if t.get("place") not in ("suburb", "town", "city", "village") or "lat" not in e:
            continue
        en = t.get("name:en") or (t.get("name") if not bs.is_arabic(t.get("name")) else None)
        ar = t.get("name:ar") or (t.get("name") if bs.is_arabic(t.get("name")) else None)
        if en and ar:
            x, z = bs.world(e["lon"], e["lat"])
            PLACES.append((float(x), float(z), ar, en))


def gantries(R, tags, stats):
    out = defaultdict(list)
    placed = []   # (x, z, piece way, yaw) to keep them apart

    def tg(k):
        return tags.get(R.pieces[k]["way"], {})

    def downstream_name(k):
        """where a slip road goes: the first road that isn't a slip road, else the suburb it leads into"""
        seen, run, end = set(), 0.0, None
        while k is not None and k not in seen and len(seen) < 40:
            seen.add(k)
            r = R.pieces[k]
            if r["cls"] not in LINKS:
                txt = road_text(r, tg(k))
                if txt:
                    return txt
            run += r["cum"][-1]
            end = r["p"][-1]
            if run > 900:
                break
            nxt = [q for q in R.out[r["b"]] if q != k and q not in seen]
            nxt.sort(key=lambda q: R.pieces[q]["cls"] in LINKS)
            k = nxt[0] if nxt else None
        if end is None:
            return None
        best = None
        for (px, pz, ar, en) in PLACES:
            d = math.hypot(px - end[0], pz - end[1])
            if d < 8000 and (best is None or d < best[0]):
                best = (d, ar, en)
        return (best[1], best[2], "") if best else None

    for nid, (nx, nz, deg, kind) in R.nodes.items():
        if deg < 3 or kind == "edge":
            continue
        ins = [k for k in R.into[nid] if R.pieces[k]["cls"] in MAIN and R.pieces[k]["oneWay"] and R.pieces[k]["b"] == nid]
        if len(ins) != 1:
            continue
        kin = ins[0]
        outs = [k for k in R.out[nid] if k != kin and R.pieces[k]["a"] == nid and (R.pieces[k]["cls"] in MAIN | LINKS)]
        if len(outs) < 2:
            continue
        rin = R.pieces[kin]
        # (ahead: the one that carries on as the same road; the exit: the other)
        def same(k):
            r = R.pieces[k]
            return (r["way"] == rin["way"]) * 4 + (r["cls"] in MAIN) * 2 + ((r["ref"] or "") == (rin["ref"] or "") and bool(r["ref"])) + ((r["name"] or "") == (rin["name"] or "") and bool(r["name"]))
        outs.sort(key=lambda k: -same(k))
        ahead, exit_ = outs[0], outs[1]
        stats["diverges"] += 1
        a_txt = None
        t_ahead = tg(ahead)
        if t_ahead.get("destination"):
            a_txt = dest_text(t_ahead)
        if not a_txt:
            a_txt = road_text(R.pieces[ahead], t_ahead)
        e_txt = dest_text(tg(exit_)) if tg(exit_).get("destination") else None
        if not e_txt:
            e_txt = downstream_name(exit_)
        if not e_txt:
            stats["gantry: exit unnamed"] += 1
            continue
        panels = [[e_txt[0], e_txt[1], e_txt[2], 1]]
        if a_txt:
            panels.append([a_txt[0], a_txt[1], a_txt[2], 0])
        # walk back up the carriageway for a place for it
        done = False
        for back in (300, 250, 350, 200, 420, 160, 500, 120):
            k, rem = kin, back
            while k is not None:
                L = R.pieces[k]["cum"][-1]
                if rem <= L:
                    break
                rem -= L
                a = R.pieces[k]["a"]
                if R.nodes.get(a, (0, 0, 2, ""))[2] >= 3:
                    k = None
                    break
                prev = [q for q in R.into[a] if q != k and R.pieces[q]["cls"] in MAIN and R.pieces[q]["oneWay"] and R.pieces[q]["b"] == a]
                k = prev[0] if len(prev) == 1 else None
            if k is None:
                continue
            r = R.pieces[k]
            if r["bridge"] or r["tunnel"] or r["layer"] != 0:
                continue
            x, z, dx, dz, y, q = R.at(k, r["cum"][-1] - rem)
            h = r["width"] / 2
            nx_, nz_ = -dz, dx          # the right-hand side, going along
            if any(abs(px - x) < 160 and abs(pz - z) < 160 and math.hypot(px - x, pz - z) < 160 and abs(math.atan2(math.sin(pyaw - math.atan2(-dx, -dz)), math.cos(pyaw - math.atan2(-dx, -dz)))) < 0.6 for px, pz, pyaw in placed):
                stats["gantry: one near already"] += 1
                done = True
                break
            # (nothing passing over or under it)
            segs, dist = R.near(x, z, 40)
            if any(R.pieces[R.own[s]]["layer"] != 0 or R.pieces[R.own[s]]["bridge"] or R.pieces[R.own[s]]["tunnel"] for s, d in zip(segs, dist) if d < 25):
                continue

            def leg_ok(lx, lz):
                segs, dist = R.near(lx, lz, 40)
                for s, d in zip(segs, dist):
                    if R.own[s] == k:
                        continue
                    if d < R.half[s] + 1.4:
                        return False
                return True
            off = h + 2.2
            right = leg_ok(x + nx_ * off, z + nz_ * off)
            left = leg_ok(x - nx_ * off, z - nz_ * off)
            if not right:
                continue
            yaw = math.atan2(-dx, -dz)
            kind = 0 if left else 1
            ps = panels if kind == 0 else panels[:1]
            tile = (int(math.floor(x / TILE)), int(math.floor(z / TILE)))
            out[tile].append([round(x, 2), round(z, 2), round(y, 2), round(yaw, 4), round(h, 2), kind, ps])
            placed.append((x, z, yaw))
            stats["gantry" if kind == 0 else "cantilever"] += 1
            done = True
            break
        if not done:
            stats["gantry: no room before the exit"] += 1
    return out


# ---------------------------------------------------------------- flagpoles by civic buildings

def lonlat_ring(g):
    x, z = bs.world([p["lon"] for p in g], [p["lat"] for p in g])
    pts = np.stack([x, z], axis=1)
    if len(pts) > 1 and np.allclose(pts[0], pts[-1]):
        pts = pts[:-1]
    return pts


def pip(x, z, ring):
    c = False
    n = len(ring)
    for a in range(n):
        xa, za = ring[a]
        xb, zb = ring[a - 1]
        if (za > z) != (zb > z) and x < (xb - xa) * (z - za) / (zb - za) + xa:
            c = not c
    return c


class Outlines:
    def __init__(self, rings):
        self.rings = rings
        self.grid = defaultdict(list)
        for k, r in enumerate(rings):
            lo, hi = r.min(axis=0), r.max(axis=0)
            for ci in range(int(lo[0] // 100), int(hi[0] // 100) + 1):
                for cj in range(int(lo[1] // 100), int(hi[1] // 100) + 1):
                    self.grid[(ci, cj)].append(k)

    def inside(self, x, z, grow=0.0):
        for k in self.grid.get((int(x // 100), int(z // 100)), ()):
            r = self.rings[k]
            lo, hi = r.min(axis=0) - grow, r.max(axis=0) + grow
            if x < lo[0] or x > hi[0] or z < lo[1] or z > hi[1]:
                continue
            if pip(x, z, r) or (grow and ring_dist(x, z, r) < grow):
                return True
        return False


def ring_dist(x, z, r):
    a, b = r, np.roll(r, -1, axis=0)
    d = b - a
    l2 = np.maximum((d ** 2).sum(axis=1), 1e-9)
    t = np.clip(((x - a[:, 0]) * d[:, 0] + (z - a[:, 1]) * d[:, 1]) / l2, 0, 1)
    return float(np.hypot(a[:, 0] + d[:, 0] * t - x, a[:, 1] + d[:, 1] * t - z).min())


def road_clear(R, x, z, margin):
    """is (x, z) beyond every road's pavement or shoulder by `margin`?"""
    segs, dist = R.near(x, z, 40)
    return all(d >= R.clear[s] + margin for s, d in zip(segs, dist))


def civic_flags(R, buildings, stats):
    out = defaultdict(list)
    rings, civic = [], []
    for e in buildings:
        g = e.get("geometry")
        if not g or len(g) < 4:
            continue
        ring = lonlat_ring(g)
        rings.append(ring)
        t = e.get("tags", {})
        name = (t.get("name:en") or t.get("name") or "")
        what = None
        if t.get("amenity") in ("police", "courthouse", "townhall", "fire_station") or t.get("office") == "government" or "government" in t \
                or t.get("building") in ("government", "public") or "inistry" in name or "وزارة" in (t.get("name") or ""):
            what = "gov"
        elif t.get("amenity") == "school" or t.get("building") == "school":
            what = "school"
        if what and "Mosque" not in name and t.get("amenity") != "place_of_worship":
            civic.append((ring, what, "inistry" in name or "وزارة" in (t.get("name") or "") or t.get("amenity") in ("courthouse", "townhall")))
    O = Outlines(rings)
    log(f"buildings: {len(rings)} outlines, {len(civic)} civic")
    return O, civic


def place_flags(R, O, places, stats):
    out = defaultdict(list)
    used = []
    for ring, what, big in places:
        c = ring.mean(axis=0)
        if any(abs(c[0] - u[0]) < 60 and abs(c[1] - u[1]) < 60 for u in used):
            stats["flags: one near already"] += 1
            continue
        # the street it fronts: the nearest that isn't a service lane
        segs, dist = R.near(c[0], c[1], 160)
        best = None
        for s, d in zip(segs, dist):
            if R.pieces[R.own[s]]["cls"] in ("service",) or R.pieces[R.own[s]]["tunnel"]:
                continue
            if best is None or d < best[1]:
                best = (s, d)
        if best is None:
            stats["flags: no street near"] += 1
            continue
        s = best[0]
        dx, dz = R.bx[s] - R.ax[s], R.bz[s] - R.az[s]
        L = math.hypot(dx, dz) or 1
        t = max(0, min(1, ((c[0] - R.ax[s]) * dx + (c[1] - R.az[s]) * dz) / (L * L)))
        fx, fz = R.ax[s] + dx * t, R.az[s] + dz * t
        # the outline's point nearest the street, then out towards it
        a, b = ring, np.roll(ring, -1, axis=0)
        d = b - a
        l2 = np.maximum((d ** 2).sum(axis=1), 1e-9)
        tt = np.clip(((fx - a[:, 0]) * d[:, 0] + (fz - a[:, 1]) * d[:, 1]) / l2, 0, 1)
        px, pz = a[:, 0] + d[:, 0] * tt, a[:, 1] + d[:, 1] * tt
        m = int(np.argmin(np.hypot(px - fx, pz - fz)))
        qx, qz = px[m], pz[m]
        ux, uz = fx - qx, fz - qz
        ul = math.hypot(ux, uz) or 1
        ux, uz = ux / ul, uz / ul
        yaw = math.atan2(ux, uz)
        n = 3 if big else 1
        ok = None
        steps = (-4.0, -6.0) if what == "school-area" else (3.0, 4.5, 2.2, 6.0)
        for step in steps:
            x, z = qx + ux * step, qz + uz * step
            # (a row of poles across the way it faces)
            pts = [(x + uz * (i - (n - 1) / 2) * 4, z - ux * (i - (n - 1) / 2) * 4) for i in range(n)]
            if all(road_clear(R, X, Z, 1.2) and not O.inside(X, Z, 1.0) for X, Z in pts):
                ok = (x, z)
                break
        if not ok and n > 1:
            n = 1
            for step in steps:
                x, z = qx + ux * step, qz + uz * step
                if road_clear(R, x, z, 1.2) and not O.inside(x, z, 1.0):
                    ok = (x, z)
                    break
        if not ok:
            stats["flags: no room in front"] += 1
            continue
        x, z = ok
        tile = (int(math.floor(x / TILE)), int(math.floor(z / TILE)))
        out[tile].append([round(x, 2), round(z, 2), n, round(yaw, 3), 12 if big else 9])
        used.append((x, z))
        stats[f"flags: {what}"] += 1
    return out


# ---------------------------------------------------------------- fuel stations and the bus station

def min_rect(p):
    """the smallest rectangle round the points: middle, unit axis u, half lengths along u and across"""
    best = None
    n = len(p)
    for k in range(n):
        e = p[(k + 1) % n] - p[k]
        L = math.hypot(*e)
        if L < 1e-6:
            continue
        u = e / L
        v = np.array([-u[1], u[0]])
        a, b = p @ u, p @ v
        area = (a.max() - a.min()) * (b.max() - b.min())
        if best is None or area < best[0]:
            c = u * (a.max() + a.min()) / 2 + v * (b.max() + b.min()) / 2
            best = (area, c, u, (a.max() - a.min()) / 2, (b.max() - b.min()) / 2)
    _, c, u, ha, hb = best
    return c, u, ha, hb


def rect_clear(R, c, f, w, d, margin=0.8):
    """is the lot (middle c, front f unit, w across, d deep) clear of every road's carriageway, kerb and pavement?"""
    sx, sz = f[1], -f[0]
    for a in np.linspace(-0.5, 0.5, 7):
        for b in np.linspace(-0.5, 0.5, 5):
            x, z = c[0] + sx * a * w + f[0] * b * d, c[1] + sz * a * w + f[1] * b * d
            segs, dist = R.near(x, z, 40)
            for s, dd in zip(segs, dist):
                if R.pieces[R.own[s]]["cls"] == "service" or R.pieces[R.own[s]]["tunnel"]:
                    continue
                if dd < R.clear[s] + margin:
                    return False
    return True


def lot(R, ring, stats, kind, max_w=58, max_d=44, min_w=30, min_d=22, want=(46, 32)):
    """a lot for a station on its mapped place: square to it, its front (+z) to the street, clear of the roads"""
    c, u, ha, hb = min_rect(ring)
    # the street it's on: the nearest road but a service lane
    segs, dist = R.near(c[0], c[1], 260)
    best = None
    for s, dd in zip(segs, dist):
        r = R.pieces[R.own[s]]
        if r["cls"] == "service" or r["tunnel"] or r["bridge"] or r["layer"] != 0:
            continue
        if best is None or dd < best[1]:
            best = (s, dd)
    if best is None:
        stats[f"{kind}: no street"] += 1
        return None
    s = best[0]
    dx, dz = R.bx[s] - R.ax[s], R.bz[s] - R.az[s]
    L = math.hypot(dx, dz) or 1
    t = max(0, min(1, ((c[0] - R.ax[s]) * dx + (c[1] - R.az[s]) * dz) / (L * L)))
    fx, fz = R.ax[s] + dx * t - c[0], R.az[s] + dz * t - c[1]
    fl = math.hypot(fx, fz) or 1
    # (the rectangle's axis nearest the way to the street is its depth)
    v = np.array([-u[1], u[0]])
    cand = [(u, hb, ha), (-u, hb, ha), (v, ha, hb), (-v, ha, hb)]
    f, hw, hd = max(cand, key=lambda q: q[0][0] * fx / fl + q[0][1] * fz / fl)
    w, d = min(max(2 * hw, want[0]), max_w), min(max(2 * hd, want[1]), max_d)
    road_gap = fl - R.clear[s]   # from the middle to the pavement's back
    # (from the street side: its front a metre behind the pavement, or the mapped front if that's further back)
    cc = np.array(c, float)
    front = min(hd, road_gap - 1.0)
    cc = cc + f * (front - d / 2)
    for _ in range(40):
        if rect_clear(R, cc, f, w, d):
            break
        if w > min_w + 1:
            w -= 2
        elif d > min_d + 1:
            d -= 2
            cc = cc - f * 1.0
        else:
            cc = cc - f * 1.5
    else:
        stats[f"{kind}: no room"] += 1
        return None
    if not rect_clear(R, cc, f, w, d):
        stats[f"{kind}: no room"] += 1
        return None
    lat = bs.LAT0 - cc[1] / bs.M_LAT
    lon = bs.LON0 + cc[0] / bs.M_LON
    yaw = math.degrees(math.atan2(f[0], f[1]))
    gap = float(R.near(cc[0] + f[0] * d / 2, cc[1] + f[1] * d / 2, 60)[1].min()) if len(R.near(cc[0] + f[0] * d / 2, cc[1] + f[1] * d / 2, 60)[1]) else 60.0
    return {"lat": round(lat, 7), "lon": round(lon, 7), "rot": round(yaw, 2), "w": round(w, 1), "d": round(d, 1), "street": round(gap, 1)}


def fuel_stations(R, landuse, stats):
    out = []
    for e in landuse:
        t = e.get("tags", {})
        if t.get("amenity") != "fuel" or not e.get("geometry"):
            continue
        ring = lonlat_ring(e["geometry"])
        if len(ring) < 3:
            continue
        st = lot(R, ring, stats, "fuel")
        if not st:
            continue
        if any(math.hypot((o["lon"] - st["lon"]) * bs.M_LON, (o["lat"] - st["lat"]) * bs.M_LAT) < 45 for o in out):
            stats["fuel: same station twice"] += 1
            continue
        st["id"] = f"fuel-{e['id']}"
        st["wash"] = bool(st["w"] >= 42 and st["d"] >= 28)
        out.append(st)
        stats["fuel stations"] += 1
    return out


def bus_station(R, stations, stats):
    """Kuwait City's bus station (the one in Mirqab, by the Liberation Tower): its mapped outline"""
    for e in stations:
        if e.get("type") != "way" or not e.get("geometry"):
            continue
        ring = lonlat_ring(e["geometry"])
        c = ring.mean(axis=0)
        lat = bs.LAT0 - c[1] / bs.M_LAT
        lon = bs.LON0 + c[0] / bs.M_LON
        if abs(lat - 29.3695) > 0.003 or abs(lon - 47.977) > 0.003:
            continue
        st = lot(R, ring, stats, "bus", max_w=96, max_d=60, min_w=60, min_d=36, want=(84, 50))
        if st:
            st["id"] = "bus-hub"
            st["osm"] = e["id"]
            stats["bus station"] += 1
            return st
    stats["bus station: not found"] += 1
    return None


# ---------------------------------------------------------------- the files

def main():
    stats = Counter()
    R = Roads()
    tags = {e["id"]: e["tags"] for e in bs.load_json_gz("osm-waytags.json.gz")}
    load_places()
    g = gantries(R, tags, stats)
    log("gantries placed")
    # the ways whose limit is known, by tile
    known = {w for w, t in tags.items() if bs.num(t.get("maxspeed"))}
    speeds = defaultdict(set)
    for r in R.pieces:
        if r["way"] in known:
            speeds[r["tile"]].add(r["way"])
    landuse = bs.load_json_gz("osm-landuse.json.gz")
    buildings = bs.load_json_gz("osm-buildings.json.gz")
    O, civic = civic_flags(R, buildings, stats)
    for e in landuse:
        t = e.get("tags", {})
        if t.get("amenity") == "school" and e.get("geometry") and len(e["geometry"]) >= 4:
            civic.append((lonlat_ring(e["geometry"]), "school-area", False))
    f = place_flags(R, O, civic, stats)
    log("flags placed")
    fuel = fuel_stations(R, landuse, stats)
    hub = bus_station(R, bs.load_json_gz("osm-busstations.json.gz"), stats)
    os.makedirs(OUT, exist_ok=True)
    for name in os.listdir(OUT):
        if name.endswith(".json"):
            os.remove(os.path.join(OUT, name))
    tiles = sorted(set(g) | set(speeds) | set(f))
    total = 0
    for (i, j) in tiles:
        body = {}
        if g.get((i, j)):
            body["g"] = g[(i, j)]
        if speeds.get((i, j)):
            body["s"] = sorted(speeds[(i, j)])
        if f.get((i, j)):
            body["f"] = f[(i, j)]
        s = json.dumps(body, ensure_ascii=False, separators=(",", ":"))
        total += len(s.encode())
        with open(os.path.join(OUT, f"{i}_{j}.json"), "w", encoding="utf-8") as o:
            o.write(s)
    index = {"version": 1, "tiles": [[i, j] for i, j in tiles], "fuel": fuel, "hub": hub}
    s = json.dumps(index, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(OUT, "index.json"), "w", encoding="utf-8") as o:
        o.write(s)
    log(f"wrote {len(tiles)} tiles ({total / 1024:.0f} KB) and index.json ({len(s) / 1024:.0f} KB)")
    for k, v in sorted(stats.items()):
        log(f"  {k}: {v}")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""
Kuwait International Airport's airfield for real-size Kuwait: its runways, taxiways, aprons, their
markings, lights, stands and fence, from OpenStreetMap's outlines and centre lines
(assets-src/maps/real/osm-airport.json.gz, © OpenStreetMap contributors, ODbL 1.0).

    python3 tools/kuwait/build_airport.py            (needs numpy and shapely 2.1)

writes
  public/assets/real/airfield.bin       the surfaces as triangles, a square kilometre at a time ("RKA1", below)
  src/world/real/airfield/field.json    what else needs to know of it: the runways (their ends, headings,
                                        lengths), the taxiways' centre lines, the stands (where a plane's
                                        nose stops and which way it faces), the lights, the fence
  src/world/real/airfield/near.json     how far any point is from the pavement (for the ground, the
                                        streets and the plants to keep off it)

The game's metres: x east, z south, from the origin of src/world/real/geo.ts. Heights aren't written:
the game lays all of it on its own bare ground (terrain.bin), which the airfield's kept to.

What isn't the map's: the widths (a runway's 45 m is tagged; a code E taxiway is 23 m, about 38 with its
shoulders), the markings (ICAO Annex 14's), the lights' spacing, the fence, and the apron round Terminal 2
with its two links to the taxiways, which was still a building site when the map was drawn.

airfield.bin: "RKA1", u32 cells; a cell: i32 i, i32 j (its corner is i, j km), u32 verts, u32 indices of the
pavement, u32 indices of the paint; verts: u16 x, u16 z (2 cm), i16 along, i16 across (runways: dm from the
nearer threshold, cm from the centre line), u8 kind, 3 spare; indices u16, padded to 4 bytes.
"""
import base64, collections, gzip, json, math, os, struct, sys
import numpy as np
import shapely
from shapely import affinity
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import substring, unary_union

from fleet import SIZES, fits

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, "assets-src/maps/real/osm-airport.json.gz")
BIN = os.path.join(ROOT, "public/assets/real/airfield.bin")
FIELD = os.path.join(ROOT, "src/world/real/airfield/field.json")
LAT0, LON0, KX, KZ = 29.3727, 47.9758, 97078.75140714366, 110600.0

# what a surface is (src/world/real/airfield/Airfield.ts reads these)
TAXI, RUNWAY, RUNWAY_CONCRETE, APRON, SHOULDER, GREEN, PAVING = range(7)
WHITE, YELLOW, BLACK, RED = 8, 9, 10, 11

T2, T4 = 729333405, 509505110
CONCRETE_RUNWAY = {35344491}
# Terminal 2's apron, from the building: the stands, then a taxi lane, m
LANE2, APRON2 = 140, 168
# the taxiways south of Terminal 1 are concrete: those whose middle lies in here
CONCRETE_TAXI = Polygon([(-640, 15040), (420, 14640), (640, 14900), (600, 15420), (430, 15420), (380, 14980), (-430, 15370), (-700, 15330)])


def world(p):
    return ((p[1] - LON0) * KX, -(p[0] - LAT0) * KZ)


def load():
    out = collections.defaultdict(list)
    for w in json.loads(gzip.open(SRC).read())["ways"]:
        k = w["tags"].get("aeroway") or w["tags"].get("man_made")
        out[k].append((w["id"], w["tags"], [world(p) for p in w["pts"]]))
    return out


def streets():
    """the game's streets about the airport: class, width, line (build_streets.py's tiles)"""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from build_streets import decode_tile
    out = []
    for j in range(12, 21):
        for i in range(-5, 4):
            f = os.path.join(ROOT, f"public/assets/real/tiles/{i}_{j}.bin")
            if not os.path.exists(f): continue
            t = decode_tile(open(f, "rb").read())
            for r in t["roads"]:
                if len(r["x"]) > 1: out.append((r["cls"], r["width"], LineString([(x / 64, z / 64) for x, z in zip(r["x"], r["z"])])))
    return out


def polys(g):
    if g.is_empty: return []
    if g.geom_type == "Polygon": return [g]
    return [p for q in getattr(g, "geoms", []) for p in polys(q)]


def lines(g):
    if g.is_empty: return []
    if g.geom_type == "LineString": return [g]
    return [p for q in getattr(g, "geoms", []) for p in lines(q)]


def rect(x, z, d, along, across):
    """a rectangle about (x, z), `along` the direction d and `across` it"""
    n = (-d[1], d[0]); a, c = along / 2, across / 2
    return Polygon([(x + d[0] * s * a + n[0] * t * c, z + d[1] * s * a + n[1] * t * c) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))])


class Runway:
    def __init__(self, id, ref, a, b, concrete):
        """from its north end (landing 155°) to its south"""
        if a[1] > b[1]: a, b = b, a
        self.id, self.ref, self.a, self.b, self.concrete = id, ref, a, b, concrete
        self.len = math.dist(a, b); self.d = ((b[0] - a[0]) / self.len, (b[1] - a[1]) / self.len)
        self.n = (-self.d[1], self.d[0])  # to the right, landing from the south ... its left is the other
        self.w = 45.0

    def at(self, s, u=0.0):
        return (self.a[0] + self.d[0] * s + self.n[0] * u, self.a[1] + self.d[1] * s + self.n[1] * u)

    def body(self, extra=0.0, past=0.0):
        return LineString([self.at(-past), self.at(self.len + past)]).buffer(self.w / 2 + extra, cap_style="flat")


# ---- letters and numbers, as strokes in a 1 by 1 box, x right, y up ----
G = {
    "0": [[(0, 0), (1, 0), (1, 1), (0, 1), (0, 0)]], "1": [[(.5, 0), (.5, 1), (.18, .8)]],
    "2": [[(0, 1), (1, 1), (1, .5), (0, .5), (0, 0), (1, 0)]], "3": [[(0, 1), (1, 1), (1, 0), (0, 0)], [(.25, .5), (1, .5)]],
    "4": [[(.75, 0), (.75, 1), (0, .3), (1, .3)]], "5": [[(1, 1), (0, 1), (0, .55), (1, .55), (1, 0), (0, 0)]],
    "6": [[(1, 1), (0, 1), (0, 0), (1, 0), (1, .52), (0, .52)]], "7": [[(0, 1), (1, 1), (.35, 0)]],
    "8": [[(0, 0), (1, 0), (1, 1), (0, 1), (0, 0)], [(0, .52), (1, .52)]], "9": [[(0, 0), (1, 0), (1, 1), (0, 1), (0, .48), (1, .48)]],
    "L": [[(0, 1), (0, 0), (1, 0)]], "R": [[(0, 0), (0, 1), (1, 1), (1, .5), (0, .5)], [(.45, .5), (1, 0)]],
    "K": [[(0, 0), (0, 1)], [(1, 1), (0, .42)], [(.3, .6), (1, 0)]], "U": [[(0, 1), (0, 0), (1, 0), (1, 1)]],
    "W": [[(0, 1), (.22, 0), (.5, .75), (.78, 0), (1, 1)]], "A": [[(0, 0), (.5, 1), (1, 0)], [(.2, .36), (.8, .36)]],
    "I": [[(.5, 0), (.5, 1)]], "T": [[(0, 1), (1, 1)], [(.5, 0), (.5, 1)]],
}


def text(s, x, z, up, h, w, t, gap):
    """the letters of `s`, read with `up` upwards, in the middle of (x, z): `h` tall, `w` wide, `t` thick"""
    right = (-up[1], up[0]); out = []; W = len(s) * w + (len(s) - 1) * gap
    for k, c in enumerate(s):
        for st in G[c]:
            pts = []
            for px, py in st:
                a = -W / 2 + k * (w + gap) + t / 2 + px * (w - t); b = -h / 2 + t / 2 + py * (h - t)
                pts.append((x + right[0] * a + up[0] * b, z + right[1] * a + up[1] * b))
            out.append(LineString(pts).buffer(t / 2, cap_style="square", join_style="mitre"))
    return unary_union(out)


def runway_paint(r):
    """ICAO's: the threshold's stripes, its number, the centre line, the aiming points, the touchdown zones, the sides"""
    white = []
    D = r.d
    for end in (0, 1):
        s = (lambda q: q) if end == 0 else (lambda q: r.len - q)
        up = D if end == 0 else (-D[0], -D[1])           # the way a plane lands on this end
        heading = math.degrees(math.atan2(up[0], -up[1])) % 360
        name = min(r.ref.split("/"), key=lambda n: abs((int(n[:2]) * 10 - heading + 180) % 360 - 180))
        r.names = getattr(r, "names", []) + [name]
        for k in range(12):                              # 12 stripes for 45 m, a wider gap in the middle
            u = (k - 5.5) * 3.6 + (0.9 if k > 5 else -0.9)
            white.append(rect(*r.at(s(6 + 15), u), D, 30, 1.8))
        q = 48
        if len(name) > 2: white.append(text(name[2], *r.at(s(q + 6)), up, 12, 5, 1.4, 2)); q += 24
        white.append(text(name[:2], *r.at(s(q + 6)), up, 12, 5, 1.4, 2.5))
        for dist, n in ((150, 3), (450, 2), (600, 2), (750, 1), (900, 1)):  # the touchdown zone's bars
            for side in (-1, 1):
                for k in range(n): white.append(rect(*r.at(s(dist + 11), side * (10.5 + k * 3.3)), D, 22.5, 1.8))
        for side in (-1, 1): white.append(rect(*r.at(s(400 + 25), side * 13), D, 55, 8))
        white.append(rect(*r.at(s(2.4)), D, 1.8, r.w - 2))
    s = 108.0
    while s + 30 < r.len - 108:
        white.append(rect(*r.at(s + 15), D, 30, 0.9)); s += 50
    for side in (-1, 1): white.append(rect(*r.at(r.len / 2, side * (r.w / 2 - 0.9)), D, r.len, 0.9))
    return unary_union(white)


def chevrons(r, end, length):
    """a stopway's yellow chevrons"""
    out = []; q = 8
    while q + 14 < length:
        sg = -1 if end == 0 else 1; base = 0 if end == 0 else r.len
        for u in (-1, 1):
            out.append(LineString([r.at(base + sg * q), r.at(base + sg * (q + 18), u * 18)]).buffer(0.45, cap_style="flat"))
        q += 30
    return unary_union(out)


def main():
    src = load()
    field = {"note": "written by tools/kuwait/build_airport.py from OpenStreetMap (© OpenStreetMap contributors, ODbL 1.0)"}

    # ---- the pavement ----
    runways = [Runway(i, t["ref"], p[0], p[-1], i in CONCRETE_RUNWAY) for i, t, p in src["runway"]]
    runways.sort(key=lambda r: r.ref)
    stop = {}
    for i, t, p in src["stopway"]:
        c = LineString(p).interpolate(.5, normalized=True)
        r = min(runways, key=lambda r: min(c.distance(Point(r.a)), c.distance(Point(r.b))))
        stop[(r.ref, 0 if c.distance(Point(r.a)) < c.distance(Point(r.b)) else 1)] = LineString(p).length
    strip = unary_union([r.body() for r in runways])
    outline = {i: Polygon(p).buffer(0) for i, t, p in src["terminal"]}
    built = unary_union(list(outline.values()))
    hangars = unary_union([Polygon(p).buffer(0) for i, t, p in src["hangar"]])

    # Terminal 2's own apron, and its links to the taxiways either side
    t2 = outline[T2]; C = (1047.0, 17572.0); tipE, tipS, tipN = (1685, 17619), (706, 18052), (801, 16992)
    land = Polygon([C, (C[0] + (tipE[0] - C[0]) * 3, C[1] + (tipE[1] - C[1]) * 3), (3600, 20200), (C[0] + (tipS[0] - C[0]) * 3, C[1] + (tipS[1] - C[1]) * 3)])
    fore = land.difference(Point(tipE).buffer(215)).difference(Point(tipS).buffer(215))
    t2apron = t2.buffer(APRON2, join_style="round").difference(fore).buffer(-25).buffer(25)
    taxis = [(t.get("ref"), p) for i, t, p in src["taxiway"] if len(p) > 1]
    links = [[(1330, 17330), (1480, 17285), (1640, 17215)], [(980, 17060), (1330, 17000), (1520, 16940)],
             [(760, 17530), (480, 17500), (150, 17470)], [(700, 17130), (330, 17090), (-20, 17070)]]
    # (each run on to the nearest taxiway's own line)
    trunk = unary_union([LineString(p) for _, p in taxis])
    for l in links:
        e = Point(l[-1]); n = shapely.ops.nearest_points(trunk, e)[0]; l[-1] = (n.x, n.y); taxis.append((None, l))
    # a taxi lane round the terminal, clear of the stands' tails, and out along the links
    lane = [l for l in lines(t2.buffer(LANE2, join_style="round").exterior.intersection(t2apron.buffer(-20))) if l.length > 120]
    for l in lane: taxis.append((None, list(l.coords)))

    # Terminal 4's apron runs on to the taxiway behind it, in asphalt (the satellite picture; the map leaves sand between)
    t4side = Polygon([(-1748, 13352), (-1700, 13300), (-1632, 13290), (-1580, 13290), (-1512, 13594), (-1549, 13611), (-1219, 14329), (-1282, 14358), (-1612, 13640)])
    aprons = unary_union([Polygon(p).buffer(0) for i, t, p in src["apron"]] + [t2apron]).difference(built).difference(hangars)
    centre = unary_union([LineString(p) for _, p in taxis])
    taxi = unary_union([l.buffer(19, join_style="round") for l in lines(shapely.line_merge(centre.difference(aprons.buffer(-1)))) if l.length > 34])
    # the corners between them filled round, as they're built
    taxi = unary_union([taxi, strip]).buffer(16).buffer(-16).buffer(-2).buffer(2)
    wide = unary_union([r.body(7.5, stop.get((r.ref, 0), 0) and 0) for r in runways])
    stops = unary_union([rect(*r.at((-l / 2) if e == 0 else r.len + l / 2), r.d, l, r.w + 6) for r in runways for (f, e), l in stop.items() if f == r.ref]
                        + [rect(*r.at((-30) if e == 0 else r.len + 30), r.d, 60, r.w + 6) for r in runways for e in (0, 1) if (r.ref, e) not in stop])
    aprons = aprons.difference(strip.buffer(8)).simplify(0.3)
    concrete = unary_union([LineString(p).buffer(19, cap_style="flat") for _, p in taxis if CONCRETE_TAXI.contains(LineString(p).interpolate(.5, normalized=True)) and LineString(p).length > 60]).buffer(12).buffer(-12)
    apron_all = unary_union([aprons, concrete.difference(wide)])
    keep = unary_union([built.buffer(0.4), hangars])
    pavement = unary_union([taxi, wide, stops, apron_all, t4side]).difference(keep)
    # slivers of sand narrower than a few metres aren't left between
    pavement = unary_union([pavement, unary_union([Polygon(h) for p in polys(pavement) for h in p.interiors if Polygon(h).area < 260])]).difference(keep).simplify(0.15)
    green = unary_union([Polygon(h) for p in polys(pavement) for h in p.interiors
                         if CONCRETE_TAXI.contains(Polygon(h).representative_point()) and Polygon(h).area < 9000]).buffer(-3)

    side = landside()
    side_all = unary_union([side["tar"], side["walk"]]).difference(pavement.buffer(0.5)).difference(built)
    kinds = []
    left = pavement
    def take(kind, g):
        nonlocal left
        g = shapely.set_precision(g.intersection(left), 0.02); kinds.append((kind, g)); left = left.difference(g)
    for r in runways: take(RUNWAY_CONCRETE if r.concrete else RUNWAY, r.body())
    take(APRON, apron_all)
    take(TAXI, unary_union([LineString(p).buffer(12.5, join_style="round") for _, p in taxis]).buffer(14).buffer(-14).simplify(0.15))
    take(SHOULDER, left)
    kinds.append((GREEN, shapely.set_precision(green, 0.02)))
    kinds.append((TAXI, shapely.set_precision(side["tar"].intersection(side_all), 0.02)))
    kinds.append((PAVING, shapely.set_precision(side["walk"].intersection(side_all).difference(side["tar"]), 0.02)))
    # (the paving runs on under the eaves, to the glass)
    kinds.append((PAVING, shapely.set_precision(outline[T2].difference(outline[T2].buffer(-14)).intersection(side["walk"].buffer(12)), 0.02)))
    kinds.append((GREEN, shapely.set_precision(side["lawn"].difference(pavement.buffer(4)), 0.02)))
    # "KUWAIT", planted in letters 90 m tall beside the eastern apron, read from the north-east
    d = runways[0].d
    kinds.append((GREEN, shapely.set_precision(text("KUWAIT", 404, 14036, (d[1], -d[0]), 104, 48, 13, 16).difference(pavement.buffer(6)), 0.02)))

    # ---- the paint ----
    white = [runway_paint(r).intersection(r.body()) for r in runways]
    yellow, black, red = [], [], []
    for (ref, e), l in stop.items():
        r = next(r for r in runways if r.ref == ref); yellow.append(chevrons(r, e, l))
    on_taxi = shapely.line_merge(centre).simplify(0.08).difference(unary_union([r.body(-1.5) for r in runways])).intersection(pavement)
    # (a stand's own line, straight back from its mark: as far as the map's lead-in leaves it, that isn't painted twice)
    stands = stands_of(src, outline, t2, fore, pavement, runways); own = {}
    for st in stands:
        a = math.radians(st["turn"]); at = lambda d, st=st, a=a: (st["x"] - math.sin(a) * d, st["z"] - math.cos(a) * d); most = st["len"] + 16
        by = [d for d in range(8, int(most)) if on_taxi.distance(Point(at(d))) < 1.2]
        own[st["name"]] = (at, by[-1] + 0.5 if by else most)
    on_taxi = on_taxi.difference(unary_union([LineString([at(0), at(d - 1)]).buffer(2.2, cap_style="flat") for at, d in own.values()]))
    yellow.append(on_taxi.buffer(0.18, cap_style="flat"))
    black.append(on_taxi.intersection(apron_all).buffer(0.34, cap_style="flat"))
    # the taxiways' double edge line, on the asphalt
    edge = unary_union([LineString(p).buffer(11.4, join_style="round") for _, p in taxis] + [aprons.buffer(1), t4side]).buffer(14).buffer(-14).simplify(0.15).boundary
    edge = edge.difference(strip.buffer(9)).difference(aprons.buffer(4)).intersection(pavement.buffer(-2))
    yellow.append(edge.buffer(0.42, cap_style="flat").difference(edge.buffer(0.14, cap_style="flat")))
    # the holding positions: where a taxiway comes within 90 m of a runway's centre line
    holds = []
    for r in runways:
        near = LineString([r.at(-60), r.at(r.len + 60)]).buffer(90, cap_style="flat").boundary
        seen = []
        for _, p in taxis:
            l = LineString(p)
            if r.body().distance(l) > 25: continue
            for q in ([l.intersection(near)] if l.intersection(near).geom_type == "Point" else list(getattr(l.intersection(near), "geoms", []))):
                if q.geom_type != "Point" or any(q.distance(o) < 30 for o in seen): continue
                s = l.project(q); a, b = l.interpolate(max(0, s - 2)), l.interpolate(min(l.length, s + 2))
                L = math.hypot(b.x - a.x, b.y - a.y)
                if L < 1: continue
                t = ((b.x - a.x) / L, (b.y - a.y) / L); m = (q.x - r.at(0)[0]) * r.n[0] + (q.y - r.at(0)[1]) * r.n[1]
                if (t[0] * r.n[0] + t[1] * r.n[1]) * m > 0: t = (-t[0], -t[1])   # towards the runway
                if abs(t[0] * r.n[0] + t[1] * r.n[1]) < 0.35: continue
                seen.append(q); holds.append((q.x, q.y, t[0], t[1], r.ref))
                black.append(rect(q.x + t[0] * 0.9, q.y + t[1] * 0.9, t, 3.0, 24))
                for k in (0, 1): yellow.append(rect(q.x + t[0] * k * .6, q.y + t[1] * k * .6, t, .3, 23))
                for k in (2, 3):
                    for u in range(-6, 6): yellow.append(rect(q.x + t[0] * k * .6 - t[1] * (u * 1.8 + .9), q.y + t[1] * k * .6 + t[0] * (u * 1.8 + .9), t, .3, .9))
    # a red line round every apron, 1.5 m in, where it meets the buildings' side
    red_line = aprons.buffer(-1.6).boundary.intersection(unary_union([built, hangars]).buffer(26)).difference(built.buffer(1))
    red.append(red_line.buffer(0.15, cap_style="flat"))

    # ---- the stands ----
    for st in stands:
        x, z, a, L, W = st["x"], st["z"], math.radians(st["turn"]), st["len"], st["span"]
        f = (math.sin(a), math.cos(a))                      # the way the nose points (the game's own turn: 0 is +z)
        at, back = own[st["name"]]
        # (and over the last of it across to the map's own line, that's never quite on it)
        end = [at(back)]; q = shapely.ops.nearest_points(on_taxi, Point(at(back)))[0]
        if q.distance(Point(at(back))) < 4: end = [at(back - 14), (q.x, q.y)]
        yellow.append(LineString([(x, z), *end]).buffer(0.18, cap_style="flat"))
        black.append(LineString([(x + f[0] * .3, z + f[1] * .3), *end]).buffer(0.34, cap_style="flat"))
        yellow.append(rect(x - f[0] * 5, z - f[1] * 5, f, .4, 5)); yellow.append(rect(x - f[0] * 7.4, z - f[1] * 7.4, f, .4, 3))
        n = (-f[1], f[0]); half = W / 2 + 3.2
        for sd in (-1, 1):                                  # its sides, in red, dashed
            for k in range(int((L + 6) / 6)):
                q = 3 - k * 6 - 3; red.append(rect(x + f[0] * (q - 1.5) + n[0] * sd * half, z + f[1] * (q - 1.5) + n[1] * sd * half, f, 3.2, .3).difference(st["near"]))
        white.append(text(st["name"][-2:] if len(st["name"]) > 2 else st["name"], x - f[0] * 14 + n[0] * 6, z - f[1] * 14 + n[1] * 6, f, 4, 2.0, .5, .7))
    for st in stands: del st["clear"], st["where"], st["near"]

    done = unary_union([p for p in white]); paint = []
    solid = pavement.buffer(-0.3)
    W_ = done.intersection(solid); R_ = unary_union(red).intersection(solid).difference(W_)
    Y_ = unary_union(yellow).intersection(solid).difference(W_).difference(strip.buffer(-1)).difference(R_)
    B_ = unary_union(black).intersection(solid).difference(Y_).difference(W_).difference(R_)
    for k, g in ((WHITE, W_), (YELLOW, Y_), (BLACK, B_), (RED, R_)): paint.append((k, g.simplify(0.05)))

    paint.append((WHITE, side["paint"].intersection(side_all)))

    write_bin(kinds, paint, runways)
    write_field(field, runways, taxis, stands, holds, pavement, taxi, strip, aprons, built, hangars, unary_union([green]), src, unary_union([side_all, side["lawn"]]), side["end"])


def landside():
    """Terminal 2's roads and its car park, on its landward side: a one-way loop past its doors off the dual
    road from the south, round a fan of parking rows about the terminal's middle (as the satellite picture has
    them: OpenStreetMap hasn't drawn them yet). Its asphalt, its lawns, its paving, its paint, and its end at the road"""
    C = (1047.0, 17572.0); at = lambda deg, r: (C[0] + math.sin(math.radians(deg)) * r, C[1] + math.cos(math.radians(deg)) * r)
    end = (1768.5, 18203.0)
    loop = [end, (1725, 18150), (1703, 18085), (1694, 18007), (1656, 17925), (1594, 17852), (1520, 17800), (1455, 17755), (1400, 17715), (1360, 17691), (1243, 17706),
            (1161, 17738), (1089, 17774), (1010, 17826), (984, 17872), (984, 17960), (990, 18060), (1005, 18180), (1050, 18272), (1150, 18330), (1350, 18340), (1560, 18290), (1690, 18215), (1736, 18178)]
    def curve(p, n=12):   # (through its corners, rounded)
        q = LineString(p); q = LineString([q.interpolate(k * 4) for k in range(int(q.length / 4) + 1)] + [q.coords[-1]]); c = np.array(q.coords)
        for _ in range(60): c[1:-1] = (c[:-2] + 2 * c[1:-1] + c[2:]) / 4
        return LineString(c).simplify(0.1)
    line = curve(loop); W = 11.0
    ring = lambda r0, r1, a0, a1: Polygon([at(a, r1) for a in np.arange(a0, a1 + .01, 1)] + [at(a, r0) for a in np.arange(a1, a0 - .01, -1)])
    park = ring(296, 690, 4, 54)
    spurs = [LineString([(1688, 17990), at(54, 640), at(53, 610)]), LineString([(990, 18060), at(4, 480), at(6, 480)]), LineString([(1250, 18338), at(18, 688), at(18, 670)])]
    # (before the doors, room to stop)
    front = LineString([(1330, 17697), (1243, 17706), (1161, 17738), (1089, 17774), (1040, 17806)])
    road = unary_union([line.buffer(W / 2, cap_style="flat", join_style="round"), front.buffer(9.5, join_style="round")] + [q.buffer(4.5) for q in spurs]).buffer(9).buffer(-9)
    tar = unary_union([road, park])
    walk = unary_union([ring(196, 298, 24, 34), front.buffer(23, cap_style="flat")]).difference(tar)
    lawn = unary_union([ring(226, 288, 6, 22), ring(226, 288, 36, 52), Polygon([(1290, 18215), (1530, 18160), (1640, 18080), (1672, 18130), (1640, 18200), (1540, 18262), (1340, 18306)])]).difference(unary_union([tar, walk]).buffer(3)).buffer(-4).buffer(4)
    paint = [line.buffer(W / 2 - .35, cap_style="flat").boundary.buffer(.09).difference(front.buffer(12))]
    paint = [g.difference(unary_union([q.buffer(7) for q in spurs])) for g in paint]
    k = 6.0
    while k < line.length - 6: q = shapely.ops.substring(line, k, k + 3); paint.append(q.buffer(.07, cap_style="flat")); k += 9
    for a in (26.5, 31.5):          # two crossings to the car park
        q = front.intersection(LineString([at(a, 120), at(a, 290)])); b = front.interpolate(front.project(q) + 1); t = (b.x - q.x, b.y - q.y)
        for u in range(-8, 9): paint.append(rect(q.x - t[1] * u * 1.1, q.y + t[0] * u * 1.1, t, 4, .55))
    r = 312.0
    while r < 684:                   # the rows: two bays nose to nose, 7 m between one row and the next
        n = int(r * math.radians(47) / 2.75)
        for i in range(n + 1):
            a = 5.5 + 47 * i / n
            if abs(a - 29) < math.degrees(4.5 / r): continue
            paint.append(rect(*at(a, r), (math.sin(math.radians(a)), math.cos(math.radians(a))), 10.4, .1))
        r += 17.6
    return {"tar": tar, "walk": walk, "lawn": lawn, "paint": unary_union(paint).intersection(tar.buffer(-.1)), "end": Point(end)}


def stands_of(src, outline, t2, fore, pavement, runways):
    """where the planes stand: [name, where the nose wheel stops, which way it faces, the longest and widest that fits]"""
    out = []; built = unary_union(list(outline.values()))
    def add(name, x, z, nx, nz, size, jet=False):
        L, W, clear = SIZES[size]; turn = round(math.degrees(math.atan2(nx, nz)), 1)
        out.append({"name": name, "x": round(x, 1), "z": round(z, 1), "turn": turn, "len": L, "span": W, "size": size, "bridge": jet, "clear": clear, "where": unary_union([t.stood(x, z, turn) for t in fits(size)])})
    # Terminal 1: at the ends of the map's lines, by the terminal's own bridges, from its hall round the pier
    for k, (x, z, nx, nz, s) in enumerate((
            (-545, 14787, .426, -.905, "E"), (-473.5, 14816, .35, -.937, "D"), (-399, 14882.5, .997, -.077, "D"), (-385, 14930, .92, -.392, "C"), (-365, 14972.5, .92, -.392, "d"),
            (-265, 14958.5, -1, 0, "D"), (-294, 14902.6, -.914, .405, "E"), (-316, 14828.5, -.90, .435, "D"), (-329, 14732, -.935, -.355, "D"))):
        add(f"{k + 1}", x, z, nx, nz, s, True)
    # Terminal 5's: one at a bridge, the rest along the eastern apron, where its own airline's really stand
    add("501", -303, 14672.5, -.825, -.565, "C", True)
    for k, (x, z) in enumerate(((229, 14302), (266, 14364), (289, 14420), (315, 14471.5), (337, 14524), (358, 14577))): add(f"50{k + 2}", x, z, -.906, .423, "C")
    # Terminal 4's: the map has their lead-in lines; the end nearer the terminal's the nose's; all square to the terminal's face
    t4 = outline[T4]; got = []
    for i, t, p in src["parking_position"]:
        l = LineString(p)
        if l.length < 20: continue
        e = p[-1] if Point(p[-1]).distance(t4) < Point(p[0]).distance(t4) else p[0]
        if e[0] * .904 - e[1] * .427 > -7170: got.append(e)          # (not the ones out on the taxiway's side)
    got.sort(key=lambda g: g[1])
    keep = []
    for g in got:
        if all(math.dist(g, k) > 47 for k in keep): keep.append(g)
    for k, p in enumerate(keep): add(f"4{k + 1:02d}", p[0], p[1], .904, -.427, "E", k < 5)
    # Terminal 2: along its three airside faces, one every 70 m, 24 m out from the glass (two of the widest never stand side by side there: ops.ts)
    ring = LineString(list(t2.buffer(24, join_style="round").exterior.coords)); q = 30.0; k = 0; was = []
    while q < ring.length - 30:
        a, b = ring.interpolate(q - 6), ring.interpolate(q + 6); L = math.hypot(b.x - a.x, b.y - a.y)
        n = ((b.y - a.y) / L, -(b.x - a.x) / L); m = ring.interpolate(q)
        if t2.contains(Point(m.x + n[0] * 40, m.y + n[1] * 40)): pass
        else: n = (-n[0], -n[1])
        body = LineString([(m.x, m.y), (m.x - n[0] * 82, m.y - n[1] * 82)]); wing = rect(m.x - n[0] * 40, m.y - n[1] * 40, n, 80, 68); box = rect(m.x - n[0] * 37, m.y - n[1] * 37, n, 74, 65)
        ok = pavement.contains(body) and not fore.intersects(wing) and all(not wing.buffer(-1.5).intersects(o) for o in was)
        if ok: k += 1; add(f"2{k:02d}", m.x, m.y, *n, "E", True); out[-1]["clear"] = 3.0; was.append(box); q += 70
        else: q += 6
    # the freighters': either side of the lane up the middle of their apron
    u, n = (.9167, -.4), (-.4, -.9167)
    for k, (t, sd) in enumerate(((40, 1), (108, 1), (40, -1), (108, -1))): add(f"60{k + 1}", -1075 + u[0] * t + n[0] * 104 * sd, 14420 + u[1] * t + n[1] * 104 * sd, n[0] * sd, n[1] * sd, "D")
    # the open apron west of Terminal 1, its lines as the map has them: three big ones on the town's side, small ones over against them
    for k, (x, z, s, sd) in enumerate(((-791, 14897, "D", -1), (-711, 14863, "F", -1), (-647.5, 14839, "C", -1), (-721, 15101, "C", 1), (-678, 15081, "C", 1), (-639, 15060, "C", 1), (-602, 15040, "C", 1), (-560, 15028, "C", 1))): add(f"80{k + 1}", x, z, .39 * sd, .921 * sd, s)
    good = []
    for s in out:
        w = s["where"]
        if not pavement.buffer(3).contains(w): print("  off the pavement:", s["name"], round(w.difference(pavement).area)); continue
        if w.distance(built) < s["clear"]: print("  too near a building:", s["name"], round(w.distance(built), 1)); continue
        bad = [(o["name"], round(o["where"].distance(w), 1)) for o in good if o["where"].distance(w) < (min if o["name"][0] == s["name"][0] == "2" else max)(o["clear"], s["clear"])]
        if bad: print("  too near its neighbour:", s["name"], bad); continue
        good.append(s)
    for s in good: s["near"] = unary_union([o["where"] for o in good if o is not s and math.dist((o["x"], o["z"]), (s["x"], s["z"])) < 160]).buffer(2).union(unary_union([rect(o["x"] - math.sin(math.radians(o["turn"])) * (o["len"] / 2 - 2), o["z"] - math.cos(math.radians(o["turn"])) * (o["len"] / 2 - 2), (math.sin(math.radians(o["turn"])), math.cos(math.radians(o["turn"]))), o["len"], o["span"] - 2) for o in good if o is not s and math.dist((o["x"], o["z"]), (s["x"], s["z"])) < 160]))
    print("stands", len(good), collections.Counter(s["size"] for s in good))
    return good


GRID = 50.0


def write_bin(kinds, paint, runways):
    cells = collections.defaultdict(lambda: {"v": {}, "a": [], "p": []})
    def put(kind, g, key):
        for p in polys(g):
            x0, z0, x1, z1 = p.bounds
            for gx in range(math.floor(x0 / GRID), math.floor(x1 / GRID) + 1):
                for gz in range(math.floor(z0 / GRID), math.floor(z1 / GRID) + 1):
                    q = shapely.clip_by_rect(p, gx * GRID, gz * GRID, (gx + 1) * GRID, (gz + 1) * GRID)
                    if q.is_empty: continue
                    i, j = math.floor((gx + .5) * GRID / 1000), math.floor((gz + .5) * GRID / 1000); c = cells[(i, j)]
                    for part in polys(q):
                        part = part.buffer(0)
                        for one in polys(part):
                            if one.area < 1e-3: continue
                            for t in shapely.constrained_delaunay_triangles(one).geoms:
                                co = list(t.exterior.coords)[:3]
                                if t.area < 1e-4: continue
                                if (co[1][0] - co[0][0]) * (co[2][1] - co[0][1]) - (co[1][1] - co[0][1]) * (co[2][0] - co[0][0]) > 0: co.reverse()  # (up is +y: x east, z south)
                                for x, z in co: c[key].append(vert(c, kind, x, z, i, j))
    def vert(c, kind, x, z, i, j):
        s = u = 0
        if kind in (RUNWAY, RUNWAY_CONCRETE, SHOULDER, TAXI):
            r = min(runways, key=lambda r: abs((x - r.a[0]) * r.n[0] + (z - r.a[1]) * r.n[1]))
            a = (x - r.a[0]) * r.d[0] + (z - r.a[1]) * r.d[1]; e = (x - r.a[0]) * r.n[0] + (z - r.a[1]) * r.n[1]
            if kind in (RUNWAY, RUNWAY_CONCRETE): s, u = round(min(a, r.len - a) * 10), round(e * 100)
        k = (round((x - i * 1000) * 50), round((z - j * 1000) * 50), s, u, kind)
        return c["v"].setdefault(k, len(c["v"]))
    for k, g in kinds: put(k, g, "a")
    for k, g in paint: put(k, g, "p")
    out = [b"RKA1", struct.pack("<I", len(cells))]; tris = 0
    for (i, j), c in sorted(cells.items()):
        n = len(c["v"]); assert n < 65536, (i, j, n)
        out.append(struct.pack("<iiIII", i, j, n, len(c["a"]), len(c["p"])))
        out.append(b"".join(struct.pack("<HHhhBBBB", x, z, s, u, k, 0, 0, 0) for x, z, s, u, k in c["v"]))
        ix = np.array(c["a"] + c["p"], "<u2").tobytes(); out.append(ix + b"\0" * (-len(ix) % 4)); tris += (len(c["a"]) + len(c["p"])) // 3
    b = b"".join(out); open(BIN, "wb").write(b)
    print("airfield.bin", len(b), "bytes;", len(cells), "cells;", tris, "triangles")


def shades(near, town, pavement):
    """the shades over the car parks round the terminals: a row along each side of the straight aisles there, as the
    satellite picture has them: x, z, how long, and its turn (the game's; its back's away from the aisle)"""
    B = Polygon([(-1330, 13000), (-150, 13000), (-150, 14560), (-800, 14900), (-1330, 14000)])
    all_ = [r for r in streets() if r[2].intersects(B)]
    road = unary_union([l.buffer(w / 2 + .5, cap_style="flat") for c, w, l in all_]); shapely.prepare(road)
    block = unary_union([town.buffer(2.5), pavement.buffer(4), Polygon([(-640, 14420), (-500, 14360), (-430, 14540), (-600, 14590)])] + [l.buffer(w / 2 + 5) for c, w, l in all_ if c != "service"] ); shapely.prepare(block)
    out, taken = [], []
    for c, w, l in all_:
        if c != "service": continue
        p = list(l.simplify(0.8).coords)
        for a, b in zip(p, p[1:]):
            L = math.dist(a, b)
            if L < 26: continue
            d = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
            for sd in (-1, 1):
                n = (-d[1] * sd, d[0] * sd); k = 7.0
                while k + 18 < L - 6:
                    e = min(27.0, L - 7 - k); m = k + e / 2; o = w / 2 + 3.4; x, z = a[0] + d[0] * m + n[0] * o, a[1] + d[1] * m + n[1] * o
                    r = rect(x, z, d, e - .6, 5.2); k += 27.4
                    if not B.contains(r) or road.intersects(r) or block.intersects(r) or any(r.intersects(q) for q in taken): continue
                    taken.append(r); out += [round(x, 1), round(z, 1), round(e - .6, 1), round(math.atan2(-n[0], -n[1]), 3)]
    print("shades", len(taken))
    return out


def write_field(field, runways, taxis, stands, holds, pavement, taxi, strip, aprons, built, hangars, green, src, side, side_end):
    R = lambda v: round(v, 1)
    field["runways"] = [{"names": r.names, "a": [R(r.a[0]), R(r.a[1])], "b": [R(r.b[0]), R(r.b[1])], "length": round(r.len), "width": r.w, "surface": "concrete" if r.concrete else "asphalt"} for r in runways]
    field["taxiways"] = [{**({"ref": ref} if ref else {}), "pts": [R(v) for q in LineString(p).simplify(0.4).coords for v in q]} for ref, p in taxis]
    field["stands"] = stands
    field["holds"] = [[R(a), R(b), round(c, 3), round(d, 3), ref] for a, b, c, d, ref in holds]

    # ---- the lights: [x, z] by what they are ----
    L = collections.defaultdict(list)
    for r in runways:
        k = 30.0
        while k < r.len - 20:
            for u in (-1, 1): L["edgeYellow" if min(k, r.len - k) < 0 else "edge"].append(r.at(k, u * (r.w / 2 + 1.5)))
            k += 60
        k = 60.0
        while k < r.len - 40: L["centre"].append(r.at(k, 0.8)); k += 30
        for e in (0, 1):
            q = (lambda s: s) if e == 0 else (lambda s, r=r: r.len - s)
            for i in range(16): L["threshold"].append((*r.at(q(-1.5), (i - 7.5) * 3), *([-r.d[0], -r.d[1]] if e == 0 else [r.d[0], r.d[1]])))
            for i in range(13): L["touch"] += [r.at(q(60 + i * 60), u) for u in (-10.5, -9, 9, 10.5)]
            for i in range(1, 15):  # the approach's: a bar every 30 m for 420 m, a long one at 300
                for u in ([-1.5, 0, 1.5] if i != 10 else [k * 2.7 for k in range(-5, 6)]): L["approach"].append(r.at(q(-30 * i), u))
            for i in range(4): L["papi"].append((*r.at(q(400), -(r.w / 2 + 15 + i * 9) * (1 if e == 0 else -1)), i))
    # the taxiways' blue ones along the pavement's edge
    rim = pavement.boundary.difference(unary_union([r.body(14) for r in runways])).difference(aprons.buffer(6)).difference(unary_union([built, hangars]).buffer(8))
    for l in lines(shapely.line_merge(rim)):
        if l.length < 25: continue
        n = max(1, round(l.length / 42))
        for i in range(n): p = l.interpolate((i + .5) / n, normalized=True); L["taxi"].append((p.x, p.y))
    field["lights"] = {k: [round(v, 1 if len(p) != 4 or a < 2 else 3) for p in g for a, v in enumerate(p)] for k, g in L.items()}

    # the floodlight masts at the aprons' edges
    masts = []
    for p in polys(aprons.buffer(-0.5)):
        if p.area < 9000: continue
        e = p.exterior; n = round(e.length / 150)
        for i in range(n):
            m = e.interpolate((i + .5) / n, normalized=True)
            q = shapely.ops.nearest_points(p.centroid, m)[1]
            out = Point(m.x + (m.x - p.representative_point().x) * 0, m.y)
            for a in range(0, 360, 15):
                c = Point(m.x + 5 * math.cos(math.radians(a)), m.y + 5 * math.sin(math.radians(a)))
                if c.distance(pavement) > 3 and c.distance(built) > 5 and c.distance(hangars) > 4 and all(math.dist((c.x, c.y), o) > 110 for o in masts): masts.append((c.x, c.y)); break
    # (Terminal 2's own: before its glass, between every other two stands)
    face = [s for s in stands if len(s["name"]) == 3 and s["name"][0] == "2"]; lit = None
    for a, b in zip(face, face[1:]):
        t = [(math.sin(math.radians(q["turn"])), math.cos(math.radians(q["turn"]))) for q in (a, b)]
        c = ((a["x"] + b["x"]) / 2 + (t[0][0] + t[1][0]) * 6.5, (a["z"] + b["z"]) / 2 + (t[0][1] + t[1][1]) * 6.5)
        if math.dist((a["x"], a["z"]), (b["x"], b["z"])) > 85 or (lit and math.dist(c, lit) < 105) or Point(c).distance(built) < 5: continue
        masts.append(c); lit = c
    field["masts"] = [R(v) for m in masts for v in m]
    # where their floodlights are pointed, out over the big aprons' middles that none of them stands by (the light's there, no lamp)
    aimed = []; within = aprons.buffer(-24).difference(built.buffer(32)).difference(hangars.buffer(20)); x0, z0, x1, z1 = within.bounds
    for i in range(int((z1 - z0) / 56) + 1):
        for j in range(int((x1 - x0) / 65) + 2):
            c = (x0 + (j - .5 * (i % 2)) * 65, z0 + i * 56)
            if within.contains(Point(c)) and all(math.dist(c, m) > 52 for m in masts): aimed.append(c)
    field["aimed"] = [round(v) for c in aimed for v in c]

    # the fence: 45 m out, or as near as the town's buildings and streets leave room for; a gate where a service road runs in
    town = unary_union([Polygon(p).buffer(0) for _, _, p in src["building"]] + [built, hangars])
    roads = [r for r in streets() if r[2].distance(pavement) < 200]
    into = [r for r in roads if r[2].intersects(pavement.buffer(-1))]
    block = unary_union([town.buffer(2)] + [l.buffer(w / 2 + 3) for c, w, l in roads if (c, w, l) not in into] + [side.buffer(9)])
    air = pavement.buffer(45).buffer(30).buffer(-30)
    air = unary_union([Polygon(p.exterior) for p in polys(air)]).difference(block.difference(pavement.buffer(1.5)))
    air = max(polys(air.buffer(-1.4).buffer(1.4)), key=lambda p: p.area)
    ring = LineString(air.exterior).difference(unary_union([built, hangars, town]).buffer(3.2))
    gates = []
    for c, w, l in into:
        for q in [g for g in getattr(ring.intersection(l), "geoms", [ring.intersection(l)]) if g.geom_type == "Point"]:
            if any(math.dist((q.x, q.y), g[:2]) < 14 for g in gates): continue
            s = l.project(q); a, b = l.interpolate(max(0, s - 1)), l.interpolate(min(l.length, s + 1)); L_ = math.hypot(b.x - a.x, b.y - a.y) or 1
            gates.append([R(q.x), R(q.y), round((b.x - a.x) / L_, 3), round((b.y - a.y) / L_, 3), R(w + 3)])
    ring = ring.difference(unary_union([Point(g[0], g[1]).buffer(g[4] / 2) for g in gates]))
    field["gates"] = gates
    field["fence"] = [[R(v) for q in l.simplify(0.5).coords for v in q] for l in lines(shapely.line_merge(ring)) if l.length > 45]
    field["shades"] = shades(roads, town, unary_union([pavement, side]))

    # how far from the pavement: a grid of 16 m, m, 0 … 60 outside it, from −30 inside, a byte each, run by run
    C = 16.0; x0, z0, x1, z1 = pavement.bounds
    x0, z0 = math.floor((x0 - 80) / C) * C, math.floor((z0 - 80) / C) * C; n, m = math.ceil((x1 + 80 - x0) / C) + 1, math.ceil((z1 + 80 - z0) / C) + 1
    gx, gz = np.meshgrid(x0 + np.arange(n) * C, z0 + np.arange(m) * C); pts = shapely.points(gx.ravel(), gz.ravel())
    whole = unary_union([pavement, built, hangars, green, side.difference(side_end.buffer(20))]); shapely.prepare(whole)
    inside = shapely.contains(whole, pts); d = np.where(inside, 0, shapely.distance(whole, pts)); b = whole.boundary; shapely.prepare(b)
    d = np.where(inside, -shapely.distance(b, pts), d); v = np.clip(np.round(d * 2), -16, 72).astype(int) + 60
    out = bytearray(); k = 0; v = v.tolist()
    while k < len(v):
        e = k
        while e + 1 < len(v) and v[e + 1] == v[k] and e - k < 254: e += 1
        out += bytes((v[k], e - k + 1)); k = e + 1
    near = {"x0": x0, "z0": z0, "cell": C, "n": n, "m": m, "half": 60, "rle": base64.b64encode(bytes(out)).decode()}
    os.makedirs(os.path.dirname(FIELD), exist_ok=True)
    open(os.path.join(os.path.dirname(FIELD), "near.json"), "w").write(json.dumps(near, separators=(",", ":")) + "\n")
    s = json.dumps(field, ensure_ascii=False, separators=(",", ":")); open(FIELD, "w").write(s + "\n")
    print("field.json", len(s), "bytes;", {k: len(g) for k, g in L.items()}, "masts", len(masts), "holds", len(holds), "fence", len(field["fence"]), "near", n, m, len(out))
    json.dump({"pav": [list(p.exterior.coords) for p in polys(pavement)], "holes": [list(h.coords) for p in polys(pavement) for h in p.interiors]}, open(os.environ["DEBUG"], "w")) if os.environ.get("DEBUG") else None


if __name__ == "__main__":
    main()

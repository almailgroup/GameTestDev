#!/usr/bin/env python3
"""
The ways a plane taxies at Kuwait International: from each stand it fits out to the runway they take
off from (33R), and from the one they land on (33L) in to the stand. Along the taxiways' painted lines
(field.json, from OpenStreetMap), never turning from one line into another but by the curve painted
for it. Written to src/world/real/airfield/routes.json; what drives along them is ops.ts.

    python3 tools/kuwait/build_planes.py
"""
import heapq
import json
import math
import re
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
from shapely.geometry import Polygon
from shapely.ops import unary_union

from fleet import fits, num

HERE = Path(__file__).resolve().parents[2] / "src/world/real/airfield"
F = json.loads((HERE / "field.json").read_text())
STEP = 3.0                 # metres between points of the network
BEND = math.radians(24)    # the most a way turns from one step to the next
SHARP = math.radians(105)   # ... and at a corner with no curve painted for it
CORNER = 90.0              # what one of those costs, m a radian
TIGHT = 32.0               # the tightest a way may turn, m

# ---- the network: points along every line, those of two lines that meet made one ------------------------
raw, runs = [], []
def line(pts, runway):
    pts = np.array(pts, float)
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]
    n = max(1, round(d[-1] / STEP))
    s = np.linspace(0, d[-1], n + 1)
    p = np.c_[np.interp(s, d, pts[:, 0]), np.interp(s, d, pts[:, 1])]
    runs.append((len(raw), len(raw) + len(p), runway))
    raw.extend(p.tolist())
for t in F["taxiways"]:
    line([(t["pts"][i], t["pts"][i + 1]) for i in range(0, len(t["pts"]), 2)], None)
for r in F["runways"]:
    line([r["a"], r["b"]], r["names"][1])
raw = np.array(raw)
ident = np.arange(len(raw))
def root(i):
    while ident[i] != i:
        ident[i] = ident[ident[i]]
        i = ident[i]
    return i
owner = np.zeros(len(raw), int)
for k, (a, b, _) in enumerate(runs):
    owner[a:b] = k
tree = cKDTree(raw)
links = [(int(a), int(b)) for a, b in tree.query_pairs(STEP * 1.05) if owner[a] != owner[b]]
adj = [set() for _ in raw]
on_runway = np.zeros(len(raw), bool)
for a, b, w in runs:
    on_runway[a:b] = w is not None
    for i in range(a, b - 1):
        adj[i].add(i + 1); adj[i + 1].add(i)
for a, b in links:
    adj[a].add(b); adj[b].add(a)

def ang(a, b):
    return abs((b - a + math.pi) % (2 * math.pi) - math.pi)
HEAD = {}
def heading(a, b):
    h = HEAD.get((a, b))
    if h is None:
        d = raw[b] - raw[a]
        h = HEAD[(a, b)] = math.atan2(d[0], d[1])
    return h

def ways(starts, block):
    """The shortest ways from `starts` ((point, heading) pairs) to everywhere, keeping to a line's own curves: a corner with none painted costs CORNER more (and is rounded after). Returns to(i, h): the way to a point, arriving heading about `h`, and its length."""
    q, best, back, at = [], {}, {}, {}
    for i, h in starts:
        k = (i, round(h, 1)); best[k] = 0.0
        heapq.heappush(q, (0.0, i, h, k))
    while q:
        c, i, h, k = heapq.heappop(q)
        if c > best[k] + 1e-9:
            continue
        at.setdefault(i, []).append((c, h, k))
        for j in adj[i]:
            if block(j):
                continue
            L = float(np.hypot(*(raw[j] - raw[i]))); more = 0.0
            if owner[i] != owner[j] or L < 1e-6:
                nh = h                                             # (over to the line beside it: turning nothing yet)
                if L > 1.2 and ang(h, heading(i, j)) > math.radians(100): continue
                more = 4.0
            else:
                nh = heading(i, j); turn = ang(h, nh)
                if turn > SHARP: continue
                if turn > BEND: more = CORNER * turn
            nc = c + L + more + (1.5 * L if on_runway[j] else 0)
            nk = (j, round(nh, 1))
            if nc < best.get(nk, 1e18) - 1e-9:
                best[nk] = nc; back[nk] = (k, i)
                heapq.heappush(q, (nc, j, nh, nk))
    def to(i, h):
        got = [(c, k) for c, hh, k in at.get(i, []) if ang(hh, h) < 0.6]
        if not got: return None, None
        c, k = min(got); out = [i]
        while k in back:
            k, j = back[k]; out.append(j)
        return out[::-1], c
    return to

def even(p, step=2.0):
    p = np.asarray(p, float)
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    keep = np.r_[True, np.diff(d) > 1e-6]; p, d = p[keep], d[keep]
    n = max(2, round(d[-1] / step)); s = np.linspace(0, d[-1], n + 1)
    return np.c_[np.interp(s, d, p[:, 0]), np.interp(s, d, p[:, 1])]

def smooth(p, sigma=5.0, tight=TIGHT):
    """Evenly spaced, its small wiggles taken out and every corner rounded to `tight` or gentler; its ends where they were."""
    p = even(p, 1.0)
    if len(p) < 40: return p
    def soft(p, sigma):
        pad = min(int(sigma * 4), len(p) - 2)
        q = np.r_[2 * p[0] - p[pad:0:-1], p, 2 * p[-1] - p[-2:-pad - 2:-1]]
        q = gaussian_filter1d(q, sigma, axis=0)[pad:-pad]
        q[0], q[-1] = p[0], p[-1]
        return q
    p = even(soft(p, sigma), 1.0)
    for _ in range(400):
        h = np.unwrap(np.arctan2(*np.diff(p, axis=0).T))
        k = np.zeros(len(p)); k[3:-4] = np.abs(h[6:] - h[:-6]) / 6
        bad = (k > 0.97 / tight).astype(float)
        if not bad.any(): break
        w = np.clip(gaussian_filter1d(bad, 9) * 6, 0, 1)[:, None]
        p = even(p + w * (soft(p, 6) - p), 1.0)
    return p

def tightest(p, over=6):
    h = np.unwrap(np.arctan2(*np.diff(p, axis=0).T)); s = np.hypot(*np.diff(p, axis=0).T).mean()
    k = np.abs(h[over:] - h[:-over]) / (over * s)
    return 1 / max(k.max(), 1e-6)

def corner(a, u, b, v, r):
    """From a point `a` heading `u` onto the line through `b` heading `v`: straight, a curve of radius `r`, straight; the curve's end."""
    cross = u[0] * v[1] - u[1] * v[0]
    if abs(cross) < 0.05: return None
    w = b - a
    t = (w[0] * v[1] - w[1] * v[0]) / cross                       # along u to where the lines cross
    X = a + u * t
    th = math.acos(max(-1, min(1, float(u @ v)))); cut = r * math.tan(th / 2)
    if t < cut + 4: return None
    p0, p1 = X - u * cut, X + v * cut
    n = np.array([-u[1], u[0]]) * (1 if cross > 0 else -1); c = p0 + n * r
    a0 = math.atan2(*(p0 - c)[::-1]); da = math.atan2(*(p1 - c)[::-1]) - a0
    da = (da + math.pi) % (2 * math.pi) - math.pi
    arc = [c + r * np.array([math.cos(a0 + da * k / 24), math.sin(a0 + da * k / 24)]) for k in range(25)]
    return np.array([a, *arc]), p1

taxi = np.where(~on_runway)[0]
ttree = cKDTree(raw[taxi])
def dep():
    """where a plane lines up to take off: on 33R's middle, near its south end, facing down it"""
    r = next(r for r in F["runways"] if "33R" in r["names"]); a, b = np.array(r["a"]), np.array(r["b"])
    return b, (a - b) / np.linalg.norm(a - b), "33R"
def arr():
    r = next(r for r in F["runways"] if "33L" in r["names"]); a, b = np.array(r["a"]), np.array(r["b"])
    return b, (a - b) / np.linalg.norm(a - b), "33L"
D0, DU, DN = dep(); A0, AU, AN = arr()
def along(p, o, u): return float((p - o) @ u)
rw = {w: np.concatenate([np.arange(a, b) for a, b, x in runs if x == w]) for *_, w in runs if w}
dgoal = {int(i) for i in rw[DN] if 60 < along(raw[i], D0, DU) < 420}
dh, ah = math.atan2(DU[0], DU[1]), math.atan2(AU[0], AU[1])
astart = [(int(i), ah) for i in rw[AN] if 1750 < along(raw[i], A0, AU) < 2900]
SETS = {k: set(map(int, v)) for k, v in rw.items()}
RW16 = "34"
arrive = ways(astart, lambda i: i in SETS[DN] or i in SETS[RW16])
# (the ways out found from the runway's end back: the same lines, the other way along them)
depart = ways([(i, dh + math.pi) for i in dgoal], lambda i: i in SETS[AN] or i in SETS[RW16])

def first(ways, p, h, loose):
    """the way by the nearest point of a taxiway to `p` that has one"""
    d, near = ttree.query(p, k=24)
    for e in (int(taxi[k]) for q, k in sorted(zip(d, near))[:24 if loose else 1] if q < 14):
        w, cost = ways(e, h)
        if w: return w, cost
    return None, None

out = []
for s in F["stands"]:
    RADIUS = 30.0 if s["size"] == "C" else 36.0                    # of the curve between its line and the taxiway, m
    p, t = np.array([s["x"], s["z"]]), math.radians(s["turn"])
    f = np.array([math.sin(t), math.cos(t)])                      # the way it faces, parked
    # (the taxiways behind it: wherever the stand's own line, gone back along, crosses one)
    hits, had = [], None
    for k in np.arange(30, 230, 1.5):
        d, j = ttree.query(p - f * k); j = int(taxi[j])
        if d > 1.6 or (had is not None and k - had < 9): continue
        n = max((n for n in adj[j] if owner[n] == owner[j]), key=lambda n: np.hypot(*(raw[n] - raw[j])), default=None)
        if n is None or abs(math.sin(heading(j, n) - t)) < 0.45: continue
        hits.append(j); had = k
    row = {"name": s["name"], "x": s["x"], "z": s["z"], "turn": s["turn"], "bridge": s["bridge"]}
    for loose, j in [(l, j) for l in (False, True) for j in hits]:
        # ---- in: along the taxiway to it, the curve off it, straight up to the stand
        best = None
        for n in adj[j]:
            if owner[n] != owner[j]: continue
            h = heading(n, j); v = np.array([math.sin(h), math.cos(h)])
            c = corner(p, -f, raw[j], -v, RADIUS)
            if c is None: continue
            pts, end = c
            w, cost = first(arrive, end, h, loose)
            if w and (best is None or cost < best[0]): best = (cost, w, pts)
        if best and "in" not in row:
            w = raw[best[1]]; on = along(w[0], A0, AU) - 45; q = smooth(np.r_[[A0 + AU * on], w[:-1], best[2][::-1]]); row["in"] = q; row["from"] = round(on, 1)   # (off the runway's middle without a jerk)
        # ---- out: pushed back off the stand round onto the taxiway, tail first, then along it to the runway
        best = None
        for n in adj[j]:
            if owner[n] != owner[j]: continue
            h = heading(n, j); v = np.array([math.sin(h), math.cos(h)])          # the way it will taxi off
            c = corner(p, -f, raw[j], -v, RADIUS)
            if c is None: continue
            pts, end = c
            # (it goes on back along the line till its nose is on it too)
            for far in (30, 22) if s["size"] == "C" else (46, 36):
                tail = end - v * far; w, cost = first(depart, tail, h + math.pi, loose)
                if w: break
            w = w and w[::-1]
            if w and (best is None or cost < best[0]): best = (cost, w, np.r_[pts, [tail]])
        if best and "out" not in row:
            push, away = smooth(best[2], 3.0), smooth(raw[best[1]])
            # (it must drive off the way it was left pointing)
            u, v = push[-12] - push[-1], away[12] - away[0]
            if u @ v > 0.85 * np.hypot(*u) * np.hypot(*v): row["push"], row["out"] = push, away
    if "in" in row and "out" in row: out.append(row)
    else: out.append({k: row[k] for k in ("name", "x", "z", "turn", "bridge")}); print("no way", s["name"], "in" in row, "out" in row, len(hits))

# ---- does the biggest that stands there sweep over anything on its way: a building, or the biggest at any other stand? ----
sites = re.sub(r"\s+", " ", (HERE.parent / "sitesAirport.ts").read_text())
built = [Polygon(np.array(num(m)).reshape(-1, 2)).buffer(0) for m in re.findall(r"flat\(([-\d., ]+)\)", sites) if m.count(",") > 5]
SIZE = {s["name"]: s["size"] for s in F["stands"]}
stood = {s["name"]: unary_union([t.stood(s["x"], s["z"], s["turn"]) for t in fits(s["size"])]) for s in F["stands"]}
def drawn(t, way, back):
    """the plane every 6 m of its way: its nose wheel on it and the rest after it; or pushed, its main wheels on it"""
    b = t.base; a = way[0]; q = a - (way[8] - a) / np.hypot(*(way[8] - a)) * b
    if back: k = int(b); q, a = way[k], way[0]
    for i in range(int(b) if back else 0, len(way)):
        if back: q = way[i]; a = q + (a - q) / np.hypot(*(a - q)) * b
        else: a = way[i]; q = a + (q - a) / np.hypot(*(q - a)) * b
        if i % 6 == 0: f = (a - q) / b; yield t.at(*q, f)
worst, ways = [], [r for r in out if "out" in r]
for r in ways:
    # (at Terminal 2 two of the widest are never side by side: ops.ts)
    room = fits("D" if len(r["name"]) == 3 and r["name"][0] == "2" else SIZE[r["name"]])
    for t in {max(room, key=lambda t: t.span), max(room, key=lambda t: t.length)}:
        near = {}
        for k in ("in", "push", "out"):
            for g in drawn(t, r[k], k == "push"):
                x, z = g.centroid.coords[0]
                for n, o in stood.items():
                    if n == r["name"] or math.dist((o.centroid.x, o.centroid.y), (x, z)) > 120: continue
                    d = g.distance(o)
                    if d < near.get(n, (9.0,))[0]: near[n] = (round(d, 1), k, round(x), round(z))
                for i, o in enumerate(built):
                    if math.dist((o.centroid.x, o.centroid.y), (x, z)) > 900: continue
                    d = g.distance(o)
                    if d < near.get(f"built {i}", (6.0,))[0]: near[f"built {i}"] = (round(d, 1), k, round(x), round(z))
        for n, v in near.items(): worst.append((v[0], r["name"], t.id, n, *v[1:]))
# (who can't get by the others without brushing them stays where it stands all day)
for d, name, _, o, *_ in worst:
    if d < (2.5 if name[0] == o[0] == "2" and len(name) == 3 else 5.15):
        r = next(r for r in out if r["name"] == name)
        if r.pop("out", None) is not None: del r["in"], r["push"], r["from"]; print("stays", name, "for", o, d)
ways = [r for r in ways if "out" in r]
worst.sort(); print("comes nearer than 9 m to:", *worst[:60], sep="\n  ")

print(len(out), "stands,", len(ways), "with ways")
for k in ("in", "push", "out"):
    L = [len(r[k]) for r in ways]; T = [tightest(r[k]) for r in ways]
    print(k, "m", min(L), sorted(L)[len(L) // 2], max(L), " tightest bend m", round(min(T), 1), round(sorted(T)[len(T) // 2], 1))
def pack(p):
    """a line as few points as it can be, 5 cm out at the most: whole tenths of a metre, each from the one before"""
    from math import hypot
    keep, st = {0, len(p) - 1}, [(0, len(p) - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2: continue
        d = p[b] - p[a]; L = hypot(*d) or 1; e = np.abs((p[a:b + 1] - p[a]) @ np.array([d[1], -d[0]]) / L); m = int(e.argmax())
        if e[m] > 0.05 or b - a > 60: m = m if e[m] > 0.05 and 0 < m < b - a else (b - a) // 2; keep.add(a + m); st += [(a, a + m), (a + m, b)]
    q = np.round(p[sorted(keep)] * 10).astype(int); return np.r_[q[:1], np.diff(q, axis=0)].ravel().tolist()
for r in ways:
    for k in ("in", "push", "out"): r[k] = pack(r[k])
text = json.dumps({"depart": DN, "arrive": AN, "stands": out}, separators=(",", ":"))
(HERE / "routes.json").write_text(text + "\n"); print(len(text) // 1024, "KB")

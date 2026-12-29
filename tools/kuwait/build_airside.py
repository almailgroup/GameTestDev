"""The ground inside Kuwait International Airport's fence, as one ring: where nobody walks and nothing but the
airport's own drives (src/world/real/airfield/airside.ts reads it). The fence (field.json, from build_airport.py)
is broken where the buildings stand in it; there the ring goes along their side towards the town.

    python tools/kuwait/build_airside.py        -> src/world/real/airfield/airside.json
"""
import json, math, re

F = json.load(open("src/world/real/airfield/field.json"))["fence"]
LINES = [[(l[i], l[i + 1]) for i in range(0, len(l), 2)] for l in F]
SITES = open("src/world/real/sitesAirport.ts").read()


def outline(name):
    v = [float(q) for q in re.search(r"const " + name + r"\b[^=]*= flat\(([-0-9., ]+)\)", SITES)[1].split(",")]
    return [(v[i], v[i + 1]) for i in range(0, len(v), 2)]


def fence(a, b):
    """the piece of fence that ends nearest a and b, run from a to b (a, b: about where its ends are)"""
    best = min(((min(math.dist(l[0], a) + math.dist(l[-1], b), math.dist(l[0], b) + math.dist(l[-1], a)), k) for k, l in enumerate(LINES)))
    l = LINES[best[1]]
    assert best[0] < 30, (a, b, best)
    return l if math.dist(l[0], a) < math.dist(l[0], b) else l[::-1]


def part(r, a, b):
    """round an outline from its corner nearest a to the one nearest b, going up its list"""
    i, j = (min(range(len(r)), key=lambda k: math.dist(r[k], p)) for p in (a, b))
    return r[i:j + 1] if i <= j else r[i:] + r[:j + 1]


T1, T2, T4, T5 = (outline(n) for n in ("T1", "T2", "T4", "T5"))
seven = fence((-1126.7, 14288.5), (-1674.1, 13307))
by = fence((-544.7, 15091.6), (-511.1, 14764.3))
ring = (
    fence((1897.5, 17725.2), (212.9, 13935.9)) + fence((208.1, 13929), (-27.6, 14017))
    # the state's pavilion, the hangars, Terminals 5 and 1: round them on the town's side
    + [(-63, 14036), (-34, 14103)] + fence((3.7, 14090.4), (142.5, 14285.7)) + [(57, 14325), (127, 14488)] + fence((157.7, 14564), (-54.3, 14639.4))
    + [(-202, 14583)] + part(T5, (-204, 14580), (-262, 14607)) + [(-316, 14633)] + part(T1, (-504, 14755), (-336, 14619))[::-1]
    + by[::-1][:next(i for i, p in enumerate(by[::-1]) if math.dist(p, (-843, 14890)) < 14) + 1]
    + [(-861.5, 14892)] + fence((-916.7, 14917), (-1035.7, 14549.4)) + fence((-1029, 14544.5), (-1119.8, 14292.3))
    # Terminal 4: up to its own wall
    + [p for p in seven if p[1] > 13560] + [(-1405, 13545), T4[3], T4[2], (-1560, 13262)]
    + fence((-1682.2, 13309), (-1803, 13356.5)) + fence((-1799.6, 13364.3), (-1749.9, 15953.3)) + fence((-1766.4, 15979.4), (-3329.8, 15753.1))
    + fence((-3338.2, 15751.8), (-1236.9, 20304.9)) + fence((-1230, 20300), (-1612.1, 18918.7)) + fence((-1615.7, 18911.1), (-1641.7, 18856.6))
    + fence((-1645.3, 18848.9), (-2353, 17330.5)) + fence((-2356.6, 17322.8), (-2472.8, 17076.9)) + fence((-2476.5, 17069.3), (694.6, 18282.8))
    + fence((704.5, 18284.4), (911.7, 17894.1))
    # Terminal 2: along its front, between the kerb and the glass
    + part(T2, (1358, 17667), (861, 17945))[::-1]
    + fence((1428.9, 17662.3), (1824.1, 17786.6)) + fence((1831.4, 17778.4), (1889.4, 17722.6))
)
out = [ring[0]]
for p in ring[1:]:
    if math.dist(p, out[-1]) > 1: out.append(p)
json.dump({"ring": [round(v, 1) for p in out for v in p]}, open("src/world/real/airfield/airside.json", "w"), separators=(",", ":"))
print(len(out), "corners,", round(abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(out, out[1:] + out[:1]))) / 2e6, 2), "km2")

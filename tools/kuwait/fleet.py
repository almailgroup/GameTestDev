"""The airliners' outlines from above, off src/world/real/airfield/fleet.ts: for what fits where (build_airport.py, build_planes.py)."""
import math
import re
from pathlib import Path

from shapely.geometry import Polygon, box
from shapely.ops import unary_union

TEXT = (Path(__file__).resolve().parents[2] / "src/world/real/airfield/fleet.ts").read_text()
num = lambda s: [float(q) for q in re.findall(r"-?\d+\.?\d*", s)]


class Type:
    def __init__(self, id, t):
        g = lambda k: num(re.search(rf"\b{k}: (\[[^\]]*\]|-?[\d.]+)", t).group(1))
        self.id = id; self.length, self.span, _ = g("size"); self.base, self.nose, self.track = g("base")[0], g("nose")[0], g("track")[0]; wide = g("body")[0]
        w = re.search(r"wing: \{ root: \[([^\]]*)\], tip: \[([^\]]*)\], deep: \[([^\]]*)\]", t); R, P, D = [num(x) for x in w.groups()]
        q = re.search(r"tailplane: \{ at: \[([^\]]*)\], span: ([\d.]+), deep: ([\d.]+)", t); T, ts, td = num(q.group(1)), float(q.group(2)), float(q.group(3))
        L, S, n = self.length, self.span, self.nose
        parts = [Polygon([(-wide / 2, n - L * .82), (-wide / 2, n - 5), (-wide * .2, n), (wide * .2, n), (wide / 2, n - 5), (wide / 2, n - L * .82), (.8, n - L), (-.8, n - L)])]
        for s in (1, -1):
            parts.append(Polygon([(0, R[2] + D[0] / 2 + 1), (s * P[0], P[2] + D[1] / 2 + .4), (s * S / 2, P[2]), (s * S / 2, P[2] - D[1] / 2 - .6), (s * P[0] * .4, R[2] - D[0] / 2 - 1), (0, R[2] - D[0] / 2 - 1)]))
            parts.append(Polygon([(0, T[2] + td), (s * ts / 2, T[2] - td * .2), (s * ts / 2, T[2] - td * .75), (0, T[2] - td * .6)]))
        for m in re.finditer(r"pair\((-?[\d.]+), (-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\)", t):
            x, _, z, r = map(float, m.groups())
            for s in (1, -1): parts.append(box(s * x - r, z - r * 4, s * x + r, z + .3))
        # (left of its middle line, ahead of its main wheels)
        self.shape = unary_union(parts); self.ring = list(self.shape.exterior.coords)

    def at(self, x, z, f):
        """with its main wheels at (x, z), facing along `f`"""
        return Polygon([(x + f[1] * l + f[0] * a, z - f[0] * l + f[1] * a) for l, a in self.ring])

    def stood(self, x, z, turn):
        """with its nose wheel on a stand's mark, facing `turn` (degrees: 0 +z, 90 +x)"""
        a = math.radians(turn); f = (math.sin(a), math.cos(a)); return self.at(x - f[0] * self.base, z - f[1] * self.base, f)


TYPES = {m.group(1): Type(m.group(1), m.group(2)) for m in re.finditer(r"^  (\w+): T\(\{(.*?)\}\),?$", TEXT, re.S | re.M)}
# a stand's size: the longest and widest it takes, and how far clear of everything the wings must be (the rules' own)
SIZES = {"C": (45, 36, 4.5), "d": (57, 61, 7.5), "D": (64, 61, 7.5), "E": (74, 65, 7.5), "F": (75, 80, 7.5)}


def fits(size):
    """the types there's room for"""
    L, W, _ = SIZES[size]; return [t for t in TYPES.values() if t.length <= L and t.span <= W]

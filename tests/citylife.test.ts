import { describe, expect, it } from "vitest";
import type { Road } from "../src/world/traffic/roads";
import { BAND, lineDist, offsetLine, peopleOut, pickSpawn, queueSlot, ringSlot, seen, spawnable, walkOffsets, WalkNet, type Spot, type Terrain, type View } from "../src/playground/crowd/walks";

/** open ground everywhere, but for boxes [x0, z0, x1, z1] nobody can stand in or walk through */
function terrain(boxes: [number, number, number, number][] = []): Terrain {
  const inside = (x: number, z: number) => boxes.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
  return {
    clear: (x, z) => !inside(x, z),
    way: (ax, az, bx, bz) => {
      const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2);
      for (let k = 0; k <= n; k++) if (inside(ax + (bx - ax) * k / n, az + (bz - az) * k / n)) return false;
      return true;
    },
  };
}

const road = (pts: [number, number][], kind: Road["kind"], width: number, oneWay = false): Road => ({ pts, width, lanes: 1, oneWay, kind, speed: 8 });
/** a seeded random (the same walk every run) */
const random = (seed: number) => () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
/** an arc of `r` about the origin, `deg` degrees round, a point every 2° */
const arc = (r: number, deg: number): [number, number][] => Array.from({ length: deg / 2 + 1 }, (_, i) => [r * Math.sin(i * 2 * Math.PI / 180), r * Math.cos(i * 2 * Math.PI / 180)] as [number, number]);

describe("the lines people walk beside a road", () => {
  it("keep to the middle of the sidewalk: the right distance from the centre line, on both sides", () => {
    const cases: [Road, number][] = [
      [road([[0, 0], [400, 0]], "highway", 26), 13 + 1.6],
      [road(arc(780, 40), "highway", 26), 13 + 1.6],
      [road([[0, 0], [120, 30], [260, 20]], "main", 13), 6.5 + 1.3],
      [road([[0, 0], [150, 0]], "street", 7), 3.5 - 0.35],
    ];
    for (const [r, off] of cases) {
      expect(walkOffsets(r)[0]).toBeCloseTo(off, 6);
      const net = new WalkNet(terrain());
      net.add([r]);
      const walks = net.near(r.pts[0]![0], r.pts[0]![1], 1000);
      expect(new Set(walks.map(w => w.side)).size, r.kind).toBe(2);
      let len = 0;
      for (const w of walks) {
        len += w.len;
        // (on the inside of a bend the corner is a little nearer)
        for (const [x, z] of w.pts) expect(Math.abs(lineDist(r.pts, x, z) - off), `${r.kind} ${x},${z}`).toBeLessThan(0.25);
        for (let i = 1; i < w.pts.length; i++) expect(Math.hypot(w.pts[i]![0] - w.pts[i - 1]![0], w.pts[i]![1] - w.pts[i - 1]![1])).toBeLessThan(7);
      }
      // both sides, nearly the whole way
      const whole = r.pts.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - r.pts[i - 1]![0], p[1] - r.pts[i - 1]![1]) : 0), 0);
      expect(len).toBeGreaterThan(whole * 2 * 0.9);
    }
    // (and the sum behind it: a line a set distance to the right of another)
    for (const [x, z] of offsetLine([[0, 0], [0, 50]], 4)) { expect(x).toBeCloseTo(-4, 6); expect(z).toBeGreaterThanOrEqual(0); }
  });

  it("are not laid on tracks, bridges or a roundabout's arcs, and only on the kerb side of a one-way road", () => {
    expect(walkOffsets(road([[0, 0], [100, 0]], "track", 5))).toEqual([]);
    expect(walkOffsets({ ...road([[0, 0], [100, 0]], "highway", 24), ys: [0, 18] })).toEqual([]);
    expect(walkOffsets(road(arc(10.8, 180), "main", 7, true))).toEqual([]);
    const net = new WalkNet(terrain());
    net.add([road([[0, 0], [0, 100]], "highway", 9, true)]);
    const walks = net.near(0, 50, 200);
    expect(walks.map(w => w.side)).toEqual([1]);
    // heading south (+z), the right-hand side is the west (−x)
    expect(walks[0]!.pts[3]![0]).toBeLessThan(-4.5);
  });

  it("step round what's in the way, and stop where there's no way round", () => {
    // a post in the middle of a highway's sidewalk (x 100, 14.6 out): round it, still on the paving or the shoulder
    const post: [number, number, number, number] = [99.6, 14.2, 100.4, 15];
    const net = new WalkNet(terrain([post]));
    const r = road([[0, 0], [200, 0]], "highway", 26);
    net.add([r]);
    const right = net.near(100, 0, 300).filter(w => w.side === 1);
    expect(right.length).toBe(1);
    expect(right[0]!.len).toBeGreaterThan(190);
    for (const [x, z] of right[0]!.pts) {
      expect(x > post[0] - 0.25 && x < post[2] + 0.25 && z > post[1] - 0.25 && z < post[3] + 0.25).toBe(false);
      expect(z).toBeGreaterThan(13.5);
      expect(z).toBeLessThan(18);
    }
    // a wall right across it: the walk is in two parts, neither through the wall
    const wall = new WalkNet(terrain([[99, 10, 101, 30]]));
    wall.add([r]);
    const parts = wall.near(100, 0, 300).filter(w => w.side === 1);
    expect(parts.length).toBe(2);
    for (const w of parts) for (const [x] of w.pts) expect(x <= 99 || x >= 101).toBe(true);
  });

  it("never run along a highway's carriageway, and cross a side street's mouth straight over", () => {
    // a ring (east–west) crossed by a radial highway and, further on, met by a side street
    const ring = road([[-200, 0], [200, 0]], "highway", 26), radial = road([[0, -200], [0, 200]], "highway", 28);
    const side = road([[120, 0], [120, 150]], "street", 7);
    const net = new WalkNet(terrain());
    net.add([ring, radial, side]);
    const walks = net.near(0, 0, 500);
    for (const w of walks) {
      w.pts.forEach(([x, z], i) => {
        const on = net.onRoad(x, z, 0, w.road);
        if (on) expect(on.kind, `${w.road.kind} walk at ${x},${z}`).toBe("street");
        expect(!!on).toBe(w.cross[i]);
      });
      // (no walk starts or ends out on a road)
      expect(w.cross[0] || w.cross[w.cross.length - 1]).toBe(false);
    }
    // the ring's south sidewalk goes over the side street's mouth without a break
    const south = walks.filter(w => w.road === ring && w.pts[0]![1] > 0 && w.pts.some(p => p[0] > 100 && p[0] < 140));
    expect(south.length).toBe(1);
    expect(south[0]!.cross.some(Boolean)).toBe(true);
    // but it stops for the radial: nobody's on that
    expect(walks.filter(w => w.road === ring).length).toBe(4);
  });
});

describe("a walk from one road to the next", () => {
  /** walk on from a spot until on another road's walk (or give up); returns the points passed and where they got to */
  function walkOn(net: WalkNet, from: Spot, rnd: () => number, until: (s: Spot) => boolean): { pts: [number, number][]; at: Spot; legs: number } {
    const pts: [number, number][] = [];
    let at = from, legs = 0;
    for (; legs < 60 && !until(at); legs++) {
      const leg = net.leg(at, rnd, 30, 0.3);
      pts.push(...leg.pts);
      at = leg.end;
    }
    return { pts, at, legs };
  }

  it("turns the corner where two highways cross, staying off both carriageways", () => {
    // a ring road (east–west) crossed by a radial: four corners, and no way over either road
    const a = road([[-300, 0], [300, 0]], "highway", 26), b = road([[0, -300], [0, 300]], "highway", 28);
    const net = new WalkNet(terrain());
    net.add([a, b]);
    for (const side of [1, -1] as const) {
      const start = net.near(-250, 0, 40).find(w => w.road === a && w.side === side)!;
      expect(start).toBeTruthy();
      const { pts, at } = walkOn(net, { walk: start, i: 0, dir: 1 }, random(7), s => s.walk.road === b);
      // onto the radial's sidewalk, on the same corner: west of the radial, the same side of the ring
      expect(at.walk.road).toBe(b);
      const [ex, ez] = at.walk.pts[at.i]!;
      expect(ex).toBeLessThan(-14);
      expect(Math.sign(ez)).toBe(side);
      for (const [x, z] of pts) {
        expect(lineDist(a.pts, x, z), `${x},${z}`).toBeGreaterThan(13);
        expect(lineDist(b.pts, x, z), `${x},${z}`).toBeGreaterThan(14);
      }
      // each step is a short one: the corner is walked round, not jumped
      for (let i = 1; i < pts.length; i++) expect(Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1])).toBeLessThan(5);
    }
  });

  it("carries on over a collector from a street's end, and marks the crossing", () => {
    // a block street ends at a collector road; another street starts across it, a little out of line
    const street = road([[-120, 0], [-1, 0]], "street", 7), collector = road([[0, -150], [0, 150]], "main", 13), beyond = road([[1, 4], [120, 4]], "street", 7);
    const net = new WalkNet(terrain());
    net.add([street, collector, beyond]);
    const start = net.near(-60, 0, 40).find(w => w.road === street && w.side === 1)!;
    // straight on only (no turning off): to the street's end and whatever it leads to
    const seenRoads = new Set<Road>();
    let crossed = false;
    for (let seed = 1; seed <= 12; seed++) {
      const rnd = random(seed);
      let at: Spot = { walk: start, i: 0, dir: 1 };
      for (let legs = 0; legs < 12 && at.walk.road === street; legs++) {
        const leg = net.leg(at, rnd, 40, 0);
        expect(leg.dead, "a dead end where there's a way on").toBe(false);
        if (leg.end.walk.road !== street) {
          seenRoads.add(leg.end.walk.road);
          // over the collector: the way there is marked as a crossing
          if (leg.end.walk.road === beyond || (leg.end.walk.road === collector && leg.end.walk.pts[leg.end.i]![0] > 0)) { crossed = true; expect(leg.cross[leg.cross.length - 1]).toBe(true); }
        }
        at = leg.end;
      }
      expect(at.walk.road).not.toBe(street);
    }
    expect(seenRoads.has(collector)).toBe(true);
    expect(crossed).toBe(true);
  });

  it("turns back at a dead end, and never crosses a highway to get on", () => {
    const street = road([[-120, 0], [-14, 0]], "street", 7), highway = road([[0, -150], [0, 150]], "highway", 26);
    const far = road([[14, 0], [120, 0]], "street", 7);
    const net = new WalkNet(terrain());
    net.add([street, highway, far]);
    const start = net.near(-60, 0, 40).find(w => w.road === street && w.side === 1)!;
    const rnd = random(3);
    let at: Spot = { walk: start, i: 0, dir: 1 };
    for (let legs = 0; legs < 80; legs++) {
      const leg = net.leg(at, rnd, 30, 0.3);
      for (const [x, z] of leg.pts) expect(Math.abs(x) > 13 || Math.abs(z) > 150, `on the highway at ${x},${z}`).toBe(true);
      expect(leg.end.walk.road).not.toBe(far);
      at = leg.end;
    }
  });
});

describe("where someone may appear", () => {
  // the player at the origin, the camera 5 m behind them looking north (−z), 100° wide
  const view: View = { x: 0, z: 5, fx: 0, fz: -1, cos: Math.cos(50 * Math.PI / 180) };

  it("is between 35 and 120 m of the player, and in view only from far off or hidden", () => {
    expect(seen(view, 0, -50)).toBe(true);
    expect(seen(view, 0, 60)).toBe(false);
    expect(seen(view, 80, 0)).toBe(false);
    // behind the camera: anywhere in the band
    expect(spawnable(0, 0, view, 0, 34)).toBe(false);
    expect(spawnable(0, 0, view, 0, 36)).toBe(true);
    expect(spawnable(0, 0, view, 0, 119)).toBe(true);
    expect(spawnable(0, 0, view, 0, 121)).toBe(false);
    // in front of it: not close, unless a building hides the place
    expect(spawnable(0, 0, view, 0, -50)).toBe(false);
    expect(spawnable(0, 0, view, 10, -80)).toBe(false);
    expect(spawnable(0, 0, view, 0, -95)).toBe(true);
    expect(spawnable(0, 0, view, 0, -50, true)).toBe(true);
    expect(spawnable(0, 0, view, 0, -20, true)).toBe(false);
  });

  it("is chosen among the places that allow it, sooner out of sight and nearer", () => {
    const rnd = random(11);
    const list: { x: number; z: number; w: number; hid?: boolean }[] = [];
    for (let i = 0; i < 400; i++) list.push({ x: (rnd() - 0.5) * 300, z: (rnd() - 0.5) * 300, w: 0.2 + rnd(), hid: rnd() < 0.2 });
    let behind = 0, near = 0, hid = 0;
    const N = 600;
    for (let n = 0; n < N; n++) {
      const c = pickSpawn(list, 0, 0, view, rnd, BAND, o => !!o.hid)!;
      expect(c).toBeTruthy();
      const d = Math.hypot(c.x, c.z);
      expect(d).toBeGreaterThanOrEqual(BAND.near);
      expect(d).toBeLessThanOrEqual(BAND.far);
      if (seen(view, c.x, c.z) && d < BAND.shown) { expect(c.hid).toBe(true); hid++; }
      if (!seen(view, c.x, c.z)) behind++;
      if (d < 75) near++;
    }
    expect(behind).toBeGreaterThan(N * 0.7);
    expect(near).toBeGreaterThan(N * 0.6);
    expect(hid).toBeGreaterThan(0);
    // nowhere that will do: nobody appears
    expect(pickSpawn([{ x: 0, z: -40, w: 1 }, { x: 3, z: 10, w: 1 }, { x: 0, z: 400, w: 1 }], 0, 0, view, rnd)).toBeNull();
    expect(pickSpawn([], 0, 0, view, rnd)).toBeNull();
    // (weightless places are never chosen)
    for (let n = 0; n < 50; n++) expect(pickSpawn([{ x: 0, z: 60, w: 0 }, { x: 0, z: 70, w: 1 }], 0, 0, view, rnd)!.z).toBe(70);
  });
});

describe("standing about", () => {
  it("a queue lines up behind its point, a step apart, the first at the point", () => {
    for (const heading of [0, 0.7, Math.PI / 2, -2.2]) {
      const h = { x: 10, z: -4, heading };
      const fx = Math.sin(heading), fz = Math.cos(heading);
      const first = queueSlot(h, 0);
      expect(first[0]).toBeCloseTo(10, 9);
      expect(first[1]).toBeCloseTo(-4, 9);
      for (let k = 1; k < 6; k++) {
        const [x, z] = queueSlot(h, k), [px, pz] = queueSlot(h, k - 1);
        // behind the point (the way they face is `heading`), on the line through it
        expect((x - h.x) * fx + (z - h.z) * fz).toBeCloseTo(-0.85 * k, 6);
        expect(Math.abs((x - h.x) * fz - (z - h.z) * fx)).toBeLessThan(1e-9);
        expect(Math.hypot(x - px, z - pz)).toBeCloseTo(0.85, 6);
      }
    }
  });

  it("people talking stand in a ring, facing in", () => {
    const h = { x: 3, z: 8, heading: 0.4, r: 0.9 };
    for (const n of [2, 3]) {
      const slots = Array.from({ length: n }, (_, k) => ringSlot(h, k, n));
      for (const s of slots) {
        expect(Math.hypot(s.at[0] - h.x, s.at[1] - h.z)).toBeCloseTo(0.9, 6);
        // facing the middle
        expect(s.at[0] + Math.sin(s.face) * 0.9).toBeCloseTo(h.x, 6);
        expect(s.at[1] + Math.cos(s.face) * 0.9).toBeCloseTo(h.z, 6);
      }
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) expect(Math.hypot(slots[i]!.at[0] - slots[j]!.at[0], slots[i]!.at[1] - slots[j]!.at[1])).toBeGreaterThan(1.2);
    }
  });

  it("fewer people are out in the small hours, most in the evening", () => {
    for (let h = 0; h <= 24; h += 0.25) { expect(peopleOut(h)).toBeGreaterThanOrEqual(0.25); expect(peopleOut(h)).toBeLessThanOrEqual(1); }
    expect(peopleOut(3)).toBeLessThan(0.4);
    expect(peopleOut(13)).toBeLessThan(peopleOut(9));
    for (const h of [17, 19, 21, 23]) expect(peopleOut(h)).toBe(1);
    expect(peopleOut(24)).toBeCloseTo(peopleOut(0), 9);
  });
});

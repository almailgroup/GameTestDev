import { afterAll, describe, expect, test } from "vitest";
import { groundLimit } from "../src/world/real/ground";
import { levelRoads } from "../src/world/real/level";
import { streetParts } from "../src/world/real/streets";
import type { RealTile, RoadClass, TileRoad } from "../src/world/real/types";
import { edgeFaults, farFaults, groundFaults, HAVE_REAL, RealStreets, streetFaults, type Fault, type Kind } from "./helpers/roadcheck";

/**
 * The streets' joins (tests/helpers/roadcheck.ts looks for every kind of fault; here on a few real
 * tiles, the tangled ones: an interchange on the Sixth Ring Road, one on the Fourth, and what lies over
 * a tile's edge), and what mends them: roads made level where they share their asphalt (level.ts), a
 * wall where one's higher than the next (streets/sides.ts), no ground higher than the road it's beside (ground.ts).
 */
const road = (id: number, cls: RoadClass, width: number, a: number, b: number, pts: [number, number][], ys: number[], more: Partial<TileRoad> = {}): TileRoad => ({ id, cls, width, lanes: 2, oneWay: true, speed: 80, a, b, pts, ys, ...more }) as TileRoad;
const heightAt = (r: TileRoad, x: number): number => { for (let k = 1; k < r.pts.length; k++) { const a = r.pts[k - 1]!, b = r.pts[k]!; if (x >= a[0] && x <= b[0]) return r.ys[k - 1]! + (r.ys[k]! - r.ys[k - 1]!) * (x - a[0]) / (b[0] - a[0] || 1); } return NaN; };
/** a main road along z = 500, and a slip road that runs beside it, its asphalt over it, then leaves it, climbing from the start; and a bridge over them both */
function merge(): RealTile {
  const main = road(1, "motorway", 12, 1, 2, [[0, 500], [250, 500], [500, 500], [1000, 500]], [10, 10, 10, 10]);
  const slip = road(2, "motorway_link", 6, 3, 4, [[250, 507], [330, 508], [420, 530], [600, 640]], [10.9, 11.4, 12.5, 16]);
  const over = road(3, "primary", 10, 5, 6, [[300, 400], [300, 600]], [16.5, 16.5], { bridge: true, layer: 1 } as Partial<TileRoad>);
  const node = (id: number, x: number, z: number, y: number, kind: string) => ({ id, x, z, y, kind, signals: false, degree: 1 });
  return { i: 0, j: 0, ground: 1, coast: [], roads: [main, slip, over], points: [], areas: [], nodes: [node(1, 0, 500, 10, "edge"), node(2, 1000, 500, 10, "edge"), node(3, 250, 507, 10.9, "dead"), node(4, 600, 640, 16, "dead"), node(5, 300, 400, 16.5, "dead"), node(6, 300, 600, 16.5, "dead")] } as unknown as RealTile;
}

describe("roads level where they share their asphalt", () => {
  const t = levelRoads(merge()), [main, slip, over] = t.roads as [TileRoad, TileRoad, TileRoad];
  test("the slip road and the main one are one height where they overlap", () => {
    for (let x = 255; x <= 330; x += 5) expect(Math.abs(heightAt(slip, x) - heightAt(main, x))).toBeLessThan(0.12);
  });
  test("the lesser one moves most, and is itself again further on", () => {
    expect(10 - heightAt(slip, 260)).toBeGreaterThan(-0.4);
    expect(Math.abs(heightAt(main, 260) - 10)).toBeLessThan(0.3);
    expect(Math.abs(slip.ys[slip.ys.length - 1]! - 16)).toBeLessThan(0.05);
  });
  test("nothing changes at the tile's edge, nor on a bridge over them", () => {
    expect(main.ys[0]).toBe(10); expect(main.ys[main.ys.length - 1]).toBe(10);
    expect(over.ys).toEqual([16.5, 16.5]);
  });
  test("no steeper than a slip road is, no kink; its node goes with it; the same every time", () => {
    for (const r of t.roads) for (let k = 1; k < r.pts.length; k++) { const l = Math.hypot(r.pts[k]![0] - r.pts[k - 1]![0], r.pts[k]![1] - r.pts[k - 1]![1]); expect(Math.abs(r.ys[k]! - r.ys[k - 1]!) / l).toBeLessThan(0.05); }
    expect(t.nodes.find(n => n.id === 3)!.y).toBeCloseTo(slip.ys[0]!, 6);
    expect(levelRoads(merge())).toEqual(t);
  });
});

test("the ground beside a road comes no higher than it, and climbs from there no steeper than a bank", () => {
  expect(groundLimit(0, 3)).toBe(0);
  expect(groundLimit(4, 3)).toBe(0);
  expect(groundLimit(10, 3)).toBeGreaterThan(3);
  expect(groundLimit(10, 3)).toBeLessThan(7);
});

describe.skipIf(!HAVE_REAL)("the real streets' joins", () => {
  const R = new RealStreets(), all: Fault[] = [];
  const of = (kind: Kind, by = 0) => all.filter(f => f.kind === kind && f.by > by), m = (kind: Kind, by = 0) => of(kind, by).reduce((s, f) => s + f.size, 0);
  test("built, and looked over", () => {
    for (const [i, j] of [[5, 10], [2, 7]] as const) all.push(...streetFaults(i, j, R.parts(i, j)!));
    expect(R.parts(5, 10)!.surf.set.frags.length).toBeGreaterThan(500);
  }, 120_000);
  test("no two roads one over the other without room to drive between them", () => expect(of("overlap")).toEqual([]));
  test("the asphalt's level where two pieces meet: no step a wheel would feel", () => {
    // (a hand's breadth of one, at most, at the tip where a wall begins)
    expect(m("step", 0.3)).toBeLessThan(1.5);
    expect(m("step", 0.05)).toBeLessThan(15);
    expect(m("step")).toBeLessThan(40);
  });
  test("no crack wider than a kerb hides", () => expect(m("gap", 0.06)).toBeLessThan(6));
  test("no kerb, pavement or parapet in a lane; the paint's on the road", () => {
    expect(of("solid").filter(f => f.what !== "concrete")).toEqual([]);
    expect(m("paint")).toBeLessThan(3);
  });
  test("over the tile's edge each road meets itself, whole and level", () => {
    const f = edgeFaults(5, 10, R.parts(5, 10)!, R.parts(5, 11)!, 1);
    expect(f.reduce((s, q) => s + q.size, 0)).toBeLessThan(2);
  }, 60_000);
  test("the ground stays under the roads, near by and far off", () => {
    const g = R.grid(2, 7), p = R.parts(2, 7)!, f = [...groundFaults(2, 7, p, g, [1, 2]), ...farFaults(2, 7, p, g)];
    expect(f.filter(q => q.by > 0.05 && /asphalt|deck/.test(q.what))).toEqual([]);
    expect(f.reduce((s, q) => s + q.size, 0)).toBeLessThan(120);
  }, 60_000);
  test("a road is where its neighbours' tile has it, though that tile isn't built", () => {
    // (what's just past a tile's edge counts: the same tile by itself is short of what it shares there)
    const alone = streetParts(R.tile(5, 10)!, R.env, 0), far = edgeFaults(5, 10, alone, R.parts(5, 11)!, 1);
    expect(far.reduce((s, q) => s + q.size, 0)).toBeGreaterThan(20);
  }, 60_000);
  afterAll(() => { all.length = 0; });
});

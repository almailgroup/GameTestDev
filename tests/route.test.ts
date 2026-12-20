import { describe, expect, it } from "vitest";
import { RouteFinder } from "../src/playground/ui/route";
import type { Road } from "../src/world/traffic/roads";

const road = (pts: [number, number][], kind: Road["kind"] = "street"): Road => ({ pts, width: 8, lanes: 1, oneWay: false, kind, speed: 12 });

describe("finding the way along the roads", () => {
  // a square of four roads, 100 m a side, and a long way round to a cul-de-sac off one corner
  const roads = [
    road([[0, 0], [100, 0]]),
    road([[100, 0], [100, 100]]),
    road([[100, 100], [0, 100]]),
    road([[0, 100], [0, 0]]),
    road([[100, 100], [160, 100], [160, 160]]),
    // (an island: no road joins it)
    road([[500, 500], [600, 500]]),
  ];
  const f = new RouteFinder(roads);

  it("takes the shorter way round, along the roads, from where you stand to where you're going", () => {
    // from beside the bottom road's middle to beside the top road's middle: either way round is 200 m
    const w = f.find(50, -3, 50, 103)!;
    expect(w).not.toBeNull();
    expect(w.length).toBeCloseTo(3 + 200 + 3, 3);
    // from near the bottom-left corner to the cul-de-sac's end: up the left side or along the bottom, then 120 m on
    const v = f.find(10, 0, 160, 160)!;
    expect(v.length).toBeCloseTo(90 + 100 + 120, 3);
    // (it starts where you are and ends where you're going, every point on a road in between)
    expect(v.pts[0]).toEqual([10, 0]);
    expect(v.pts[v.pts.length - 1]).toEqual([160, 160]);
    expect(v.pts.some(([x, z]) => x === 160 && z === 100)).toBe(true);
  });

  it("goes straight along when both ends are on the same road", () => {
    const w = f.find(10, 2, 90, -2)!;
    expect(w.length).toBeCloseTo(2 + 80 + 2, 3);
    expect(w.pts.length).toBe(4);
  });

  it("finds no way to a road no road joins, nor from far off every road", () => {
    expect(f.find(50, 0, 550, 500)).toBeNull();
    expect(f.find(50, 0, 9000, 9000)).toBeNull();
  });
});

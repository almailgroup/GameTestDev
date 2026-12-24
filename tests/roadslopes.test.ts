/**
 * No cliffs across the roads: a road's height at its tile's edge stays what the map gave it, and what
 * was brought level beside another road (real/level.ts) comes back to it over some way, not at once.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeTile } from "../src/world/real/tiles";

/** the steepest stretch of any road in a tile, up or down (a step of a hand's breadth or two isn't counted) */
function steepest(name: string): number {
  let most = 0;
  for (const r of decodeTile(readFileSync(`public/assets/real/tiles/${name}.bin`)).roads) for (let k = 1; k < r.pts.length; k++) {
    const up = Math.abs(r.ys[k]! - r.ys[k - 1]!), l = Math.hypot(r.pts[k]![0] - r.pts[k - 1]![0], r.pts[k]![1] - r.pts[k - 1]![1]);
    if (up > 0.35) most = Math.max(most, up / Math.max(l, 0.5));
  }
  return most;
}

describe("the roads' slopes", () => {
  // (there were steps of 2 to 5 m in 6 at these tiles' edges: Al Ghous Street, the Jahra Expressway, Ghazali Road …)
  for (const name of ["11_24", "4_5", "-10_6", "12_25", "5_5", "-5_4", "-9_6", "-11_8", "-36_-12", "-18_5"]) it(`${name}: nothing a car would fall off or run into`, () => {
    expect(steepest(name)).toBeLessThan(0.22);
  });
});

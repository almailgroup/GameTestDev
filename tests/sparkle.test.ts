import { describe, expect, it } from "vitest";
import { Kit } from "../src/world/kit/Kit";
import * as marks from "../src/world/kit/lib/landmarks";
import * as sky from "../src/world/kit/lib/skyline";
import { clearSkyLights, SKY_SPOTS } from "../src/world/env/skySpots";
import { SPARKLE_EVERY, SPARKLE_FOR, sparkleBurst, sparkleFlash, sparkleSeed } from "../src/world/real/sparkle";

/** the sky lights a builder plants, built at (x, z) */
function plant(fn: (k: Kit) => void, x = 0, z = 0) {
  clearSkyLights();
  const k = new Kit("sparkle test");
  k.place(x, 0, z, 0, () => fn(k));
  k.build();
  const out = SKY_SPOTS.list.slice();
  clearSkyLights();
  return out;
}

describe("the skyline's lights", () => {
  it("bursts the sparkle on a schedule, each point flashing at random, the same on every visit", () => {
    expect(sparkleBurst(SPARKLE_FOR / 2)).toBeCloseTo(1);
    expect(sparkleBurst(SPARKLE_FOR + 5)).toBe(0);
    expect(sparkleBurst(SPARKLE_EVERY + SPARKLE_FOR / 2)).toBeCloseTo(1);
    expect(sparkleSeed(10, 200, -30)).toBe(sparkleSeed(10, 200, -30));
    expect(sparkleSeed(10, 200, -30)).not.toBe(sparkleSeed(10, 201, -30));
    // (over a second, a point is lit only a little of the time; points don't flash together)
    const seeds = Array.from({ length: 200 }, (_, i) => sparkleSeed(i * 3.1, 50 + i, 7));
    const lit = (t: number) => seeds.filter(s => sparkleFlash(t, s) > 0.5).length;
    for (const t of [1, 5.3, 12.7]) { expect(lit(t)).toBeGreaterThan(0); expect(lit(t)).toBeLessThan(60); }
  });

  it("gives the tallest towers their sparkle, and every beacon a colour and a rhythm of its own", () => {
    for (const [name, fn] of [["Al Hamra", marks.alHamra], ["Liberation", marks.liberationTower], ["Arraya", sky.arrayaTower], ["NBK", sky.nbkTower], ["KIPCO", sky.kipcoTower]] as const) {
      const spots = plant(fn);
      expect(spots.filter(s => s.kind === 3).length, name).toBeGreaterThan(150);
    }
    const beacons = [...plant(sky.nbkTower), ...plant(sky.arrayaTower, 300, 0), ...plant(marks.alHamra, 600, 0), ...plant(marks.kuwaitTowers, 900, 0)].filter(s => s.kind === 0);
    expect(beacons.length).toBeGreaterThan(8);
    expect(new Set(beacons.map(b => `${b.r.toFixed(2)},${b.g.toFixed(2)}`)).size).toBeGreaterThan(2);
    expect(new Set(beacons.map(b => b.period!.toFixed(2))).size).toBeGreaterThan(beacons.length / 2);
    // (the same beacon the same each time it's built)
    expect(plant(sky.nbkTower).filter(s => s.kind === 0).map(b => [b.r, b.period, b.phase])).toEqual(plant(sky.nbkTower).filter(s => s.kind === 0).map(b => [b.r, b.period, b.phase]));
  });
});

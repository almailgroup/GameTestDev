import { describe, expect, it } from "vitest";
import { loadGrip } from "../src/engine/vehicle/Vehicle";
import { catalogModel } from "../src/world/traffic/catalog";
import { describeHandling, measure } from "./helpers/handling";

/**
 * A road test of each driveable vehicle on flat ground (tests/helpers/handling.ts): its pace,
 * top speed, brakes, grip and how it leans, within what a real one of its kind does.
 */

// [name, variant, 0–100 km/h in (s), top speed (km/h)]
const CASES: [string, number, [number, number] | null, [number, number]][] = [
  ["suv", 0, [6.5, 10], [165, 200]],
  ["pickup", 0, [6.5, 10.5], [160, 195]],
  ["sedan", 0, [7, 10.5], [180, 215]],
  ["taxi", 0, [7, 10.5], [180, 215]],
  // (the electric one: 0–60 mph in 4.1 s; limited to 180)
  ["cybertruck", 0, [3.9, 5.2], [170, 190]],
  // (the full-size SUVs from real models: the Land Cruiser 300's 0–100 km/h in about 6.7 s, the
  // QX80's 6.7, the LX700h's 6.5; all held to about 210 km/h)
  ["lc300", 0, [6.2, 7.8], [195, 216]],
  ["qx80", 0, [6.2, 7.8], [195, 216]],
  ["lx700h", 0, [6.0, 7.6], [195, 216]],
];

describe("driving, as a road test", () => {
  for (const [name, variant, to100, top] of CASES) {
    it(`${name}${variant ? "/" + variant : ""}: pace, brakes, grip, and it stays on its wheels`, async () => {
      const h = await measure(name, variant);
      console.log(describeHandling(h));
      if (to100) {
        expect(h.to100).not.toBeNull();
        expect(h.to100!).toBeGreaterThan(to100[0]);
        expect(h.to100!).toBeLessThan(to100[1]);
      }
      expect(h.to50).not.toBeNull();
      expect(h.to50!).toBeLessThan(5);
      expect(h.top).toBeGreaterThan(top[0]);
      expect(h.top).toBeLessThan(top[1]);
      // stops from 100 in about 40 m (scaled to 100 from whatever it was braked from)
      expect(h.brake * (100 / h.brakeFrom) ** 2).toBeLessThan(46);
      expect(h.brake * (100 / h.brakeFrom) ** 2).toBeGreaterThan(30);
      // grips like a road tyre: neither ice nor glue (the catalog's cars hold what the real ones do on a
      // skidpad, which for a big SUV is 0.70–0.75 g: docs/car-physics.md)
      const real = catalogModel(name)?.specs.handling?.pad;
      expect(h.lateral).toBeGreaterThan(real ? real * 0.93 : 0.75);
      expect(h.lateral).toBeLessThan(1.15);
      // leans in a hard turn at 60 km/h (a little), but doesn't roll over or spin, even flung to full lock
      expect(h.rollNormal).toBeLessThan(0.9998);
      expect(h.rollNormal).toBeGreaterThan(0.98);
      expect(h.rollFull).toBeGreaterThan(0.98);
      expect(h.spun).toBe(false);
      // the handbrake lets the tail out
      expect(h.slide).toBeGreaterThan(35);
    }, 120000);
  }

  it("a tyre pressed harder grips less per newton: a tall, heavy SUV corners less hard than a saloon", async () => {
    expect(loadGrip(1)).toBe(1);
    expect(loadGrip(1.5)).toBeLessThan(0.92);
    expect(loadGrip(0.5)).toBeGreaterThan(1.08);
    // (so the pair across an axle, one loaded and one lightened, has less grip between them than at rest)
    expect(1.5 * loadGrip(1.5) + 0.5 * loadGrip(0.5)).toBeLessThan(2 * 0.95);
    const saloon = await measure("sedan", 0), suv = await measure("qx80", 0);
    // (a saloon on road tyres about 0.85 g; a full-size SUV nearer 0.75–0.8)
    expect(suv.lateral).toBeLessThan(saloon.lateral - 0.03);
    expect(suv.lateral).toBeLessThan(0.86);
  }, 120000);
});

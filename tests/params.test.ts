import { describe, expect, it } from "vitest";
import { HEIGHT, SKIN, fromSeed, massOf, rng, skinColor } from "../src/engine/character/params";
import { shapeWeights } from "../src/engine/character/bodyShapes";

describe("people from a seed", () => {
  it("the same seed always gives the same person", () => {
    expect(fromSeed(42)).toEqual(fromSeed(42));
    expect(fromSeed(42)).not.toEqual(fromSeed(43));
  });

  it("every value stays in its range", () => {
    for (let s = 0; s < 2000; s++) {
      const p = fromSeed(s);
      expect(p.height).toBeGreaterThanOrEqual(HEIGHT.min);
      expect(p.height).toBeLessThanOrEqual(HEIGHT.max);
      expect(Number.isInteger(p.height)).toBe(true);
      expect(Math.abs(p.weight)).toBeLessThanOrEqual(1);
      expect(p.muscle).toBeGreaterThanOrEqual(0);
      expect(p.muscle).toBeLessThanOrEqual(1);
      for (const k of ["shoulders", "legs", "arms", "head"] as const) expect(Math.abs(p[k])).toBeLessThanOrEqual(1);
      expect(p.look.skin).toBeGreaterThanOrEqual(0);
      expect(p.look.skin).toBeLessThan(1);
      expect(p.look.top.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(p.look.bottom.length).toBeGreaterThan(0);
      expect(p.look.bottom.length).toBeLessThanOrEqual(1);
    }
  });

  it("a crowd has both sexes and men are taller on average", () => {
    const people = Array.from({ length: 2000 }, (_, s) => fromSeed(s));
    const mean = (sex: string) => {
      const h = people.filter(p => p.sex === sex).map(p => p.height);
      return h.reduce((a, b) => a + b, 0) / h.length;
    };
    const women = people.filter(p => p.sex === "female").length;
    expect(women).toBeGreaterThan(800);
    expect(women).toBeLessThan(1200);
    expect(mean("female")).toBeGreaterThan(160);
    expect(mean("female")).toBeLessThan(168);
    expect(mean("male")).toBeGreaterThan(173);
    expect(mean("male")).toBeLessThan(181);
  });

  it("the random numbers are between 0 and 1", () => {
    const r = rng(7);
    for (let i = 0; i < 1000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe("mass", () => {
  it("an average 1.75 m person weighs about 67 kg", () => {
    expect(massOf({ height: 175, weight: 0, muscle: 0 })).toBe(67);
  });

  it("heavier with height, build and muscle", () => {
    const base = massOf({ height: 175, weight: 0, muscle: 0 });
    expect(massOf({ height: 190, weight: 0, muscle: 0 })).toBeGreaterThan(base);
    expect(massOf({ height: 175, weight: 1, muscle: 0 })).toBeGreaterThan(base);
    expect(massOf({ height: 175, weight: -1, muscle: 0 })).toBeLessThan(base);
    expect(massOf({ height: 175, weight: 0, muscle: 1 })).toBeGreaterThan(base);
  });

  it("stays human across the whole range", () => {
    // (the smallest are 1.44 m now, not 1.55: as thin as anyone gets, she weighs 37 kg)
    expect(massOf({ height: HEIGHT.min, weight: -1, muscle: 0 })).toBeGreaterThan(36);
    expect(massOf({ height: HEIGHT.max, weight: 1, muscle: 1 })).toBeLessThan(140);
  });
});

describe("skin and body shapes", () => {
  it("skin tones run from the first to the last colour", () => {
    expect(skinColor(0)).toBe(SKIN[0]);
    expect(skinColor(1)).toBe(SKIN[SKIN.length - 1]);
    expect(skinColor(-5)).toBe(SKIN[0]);
    expect(skinColor(0.5)).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("build picks heavy or thin, never both", () => {
    expect(shapeWeights(0.6, 0.2)).toEqual({ heavy: 0.6, thin: 0, muscle: 0.2 });
    expect(shapeWeights(-0.4, 0)).toEqual({ heavy: 0, thin: 0.4, muscle: 0 });
  });
});

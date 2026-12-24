import { describe, expect, it } from "vitest";
import { AreaCall, SETTLED, STAYS } from "../src/playground/ui/AreaLabel";
import { blown } from "../src/world/env/breeze";

const A = { en: "Salmiya", ar: "السالمية" }, B = { en: "Hawalli", ar: "حولي" };

describe("the area's name", () => {
  const run = (c: AreaCall, s: number, at: typeof A | null) => { let seen = 0; for (let i = 0; i < s * 60; i++) if (c.tick(1 / 60, at)) seen++; return seen / 60; };
  it("is said once you're in it, for a few seconds, and not again till you've been in another", () => {
    const c = new AreaCall();
    expect(run(c, SETTLED - 0.1, A)).toBe(0);
    expect(run(c, 20, A)).toBeCloseTo(STAYS, 1);
    // (out of any and back into the same one: nothing)
    expect(run(c, 5, null) + run(c, 10, A)).toBe(0);
    expect(run(c, 20, B)).toBeCloseTo(STAYS, 1);
    expect(run(c, 20, A)).toBeCloseTo(STAYS, 1);
  });
  it("isn't said flickering along a border", () => {
    const c = new AreaCall();
    let seen = 0;
    for (let i = 0; i < 20; i++) seen += run(c, 0.5, i % 2 ? A : B);
    expect(seen).toBe(0);
  });
});

describe("the breeze in the trees", () => {
  it("leans a tall palm centimetres, a storm more, and leaves the foot of a trunk where it is", () => {
    const most = (h: number, out: number, storm = 0) => { let l = 0, s = 0; for (let t = 0; t < 120; t += 0.1) { const b = blown(h, out, t, 1, storm); l = Math.max(l, Math.abs(b.lean)); s = Math.max(s, Math.abs(b.stir)); } return { l, s }; };
    expect(most(0, 0)).toEqual({ l: 0, s: 0 });
    const palm = most(8, 2.5), storm = most(8, 2.5, 1);
    expect(palm.l).toBeGreaterThan(0.03); expect(palm.l).toBeLessThan(0.1);
    expect(palm.s).toBeGreaterThan(0.02); expect(palm.s).toBeLessThan(0.08);
    expect(storm.l / palm.l).toBeGreaterThan(3);
  });
});

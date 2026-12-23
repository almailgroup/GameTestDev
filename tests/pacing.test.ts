import { describe, expect, it } from "vitest";
import { everyFor, limitsFor, maxSteps, snapStep } from "../src/engine/core/pacing";

const spread = (v: number[]) => Math.max(...v) - Math.min(...v);

describe("the frame's time", () => {
  it("is even on a screen that's even, though the browser's clock is rounded to 1 ms", () => {
    for (const hz of [120, 60, 30]) for (const every of [1, 2]) {
      const at = Array.from({ length: 400 }, (_, i) => Math.round(i * every * 1000 / hz)), dts = at.slice(1).map((t, i) => (t - at[i]!) / 1000);
      expect(spread(dts)).toBeCloseTo(0.001, 6);
      const even = dts.map(d => snapStep(d, hz));
      expect(spread(even), `${hz} Hz, every ${every}`).toBe(0);
      expect(even[0]).toBeCloseTo(every / hz, 9);
    }
  });
  it("leaves a frame that was truly late as it was", () => {
    for (const hz of [60, 120]) for (const k of [0.6, 1.4, 2.5, 5, 7.02]) expect(snapStep(k / hz, hz)).toBe(k / hz);
    expect(snapStep(-0.002, 60)).toBe(0);
    expect(snapStep(0, 60)).toBe(0);
  });
});

describe("catching up", () => {
  it("is one step more than a frame needs, never more than five", () => {
    expect([120, 60, 30].map(hz => maxSteps(1 / hz))).toEqual([2, 2, 3]);
    // (a machine that takes 60 ms for every frame isn't slowed down)
    expect(maxSteps(0.06)).toBe(5);
    expect(maxSteps(1)).toBe(5);
  });
});

describe("the frame limits", () => {
  it("are the screen's own rate and its even parts, 30 and up", () => {
    expect(limitsFor(60)).toEqual([30, 60]);
    expect(limitsFor(90)).toEqual([30, 45, 90]);
    expect(limitsFor(120)).toEqual([30, 40, 60, 120]);
    expect(limitsFor(144)).toEqual([36, 48, 72, 144]);
    expect(limitsFor(24)).toEqual([24]);
  });
  it("are kept as so many refreshes to a frame, on another screen the nearest", () => {
    for (const hz of [60, 90, 120, 144]) for (const l of limitsFor(hz)) expect(Math.round(hz / everyFor(hz, l))).toBe(l);
    expect(everyFor(120, null)).toBe(1);
    expect(everyFor(144, 60)).toBe(2);
    expect(everyFor(30, 60)).toBe(1);
    expect(everyFor(60, 120)).toBe(1);
  });
});

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SCALE, Speedometer, type Gauged } from "../src/playground/ui/Speedometer";
import { El, installDom } from "./helpers/fakeDom";

/** The speed in the bottom right: what it says, how its arcs move, and when it's there at all. */
let dial: Speedometer;
const part = (c: string) => dial.el.querySelector(c) as unknown as { textContent: string; style: Record<string, string>; classList: { contains(c: string): boolean } };
const g = (kmh: number, more: Partial<Gauged> = {}): Gauged => ({ shown: Math.round(kmh), exact: kmh, unit: "kmh", gear: "3", revs: 0.4, ...more });
const filled = (c: string) => 1 - Number(part(c).style.strokeDashoffset);

describe("the speedometer", () => {
  let back: () => void;
  beforeAll(() => { back = installDom().restore; dial = new Speedometer(new El("div") as unknown as HTMLElement); });
  afterAll(() => back());

  it("isn't there on foot, and is in a car", () => {
    expect(dial.el.hidden).toBe(true);
    dial.update(1 / 60, g(0));
    expect(dial.el.hidden).toBe(false);
    dial.update(1 / 60, null);
    expect(dial.el.hidden).toBe(true);
  });

  it("says the speed, its unit and the gear", () => {
    dial.update(1 / 60, g(87.6));
    expect(part(".sp-n").textContent).toBe("88");
    expect(part(".sp-unit").textContent).toBe("km/h");
    expect(part(".sp-gear").textContent).toBe("3");
    dial.update(1 / 60, g(54, { unit: "mph", gear: "R" }));
    expect(part(".sp-unit").textContent).toBe("mph");
    expect(part(".sp-gear").textContent).toBe("R");
  });

  it("its arc sweeps to the speed smoothly, never past the end; the revs turn red near the top", () => {
    dial.update(1 / 60, null);
    let last = 0;
    for (let i = 0; i < 120; i++) { dial.update(1 / 60, g(120)); const f = filled(".sp-speed"); expect(f).toBeGreaterThanOrEqual(last); expect(f - last).toBeLessThan(0.15); last = f; }
    expect(last).toBeCloseTo(120 / SCALE.kmh.top, 2);
    expect(part(".sp-revs").classList.contains("red")).toBe(false);
    for (let i = 0; i < 120; i++) dial.update(1 / 60, g(400, { revs: 0.97 }));
    expect(filled(".sp-speed")).toBeLessThanOrEqual(1);
    expect(part(".sp-revs").classList.contains("red")).toBe(true);
  });
});

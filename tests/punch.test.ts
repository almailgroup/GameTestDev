import { describe, expect, it } from "vitest";
import { Punch } from "../src/engine/combat/Punch";

const run = (p: Punch, secs: number) => {
  let hits = 0;
  for (let t = 0; t < secs; t += 1 / 60) if (p.update(1 / 60)) hits++;
  return hits;
};

describe("punch", () => {
  it("lands once per punch, at full stretch, then comes back to the guard", () => {
    const p = new Punch();
    p.start();
    expect(p.busy).toBe(true);
    let hitAt = -1;
    for (let t = 0; t < 1; t += 1 / 60) if (p.update(1 / 60) && hitAt < 0) hitAt = t;
    expect(hitAt).toBeGreaterThan(0.05);
    expect(hitAt).toBeLessThan(0.2);
    expect(p.busy).toBe(false);
    expect(p.ext).toBe(0);
  });

  it("a quick second click throws a one-two: jab with the left, then a cross with the right", () => {
    const p = new Punch();
    p.start();
    expect(p.side).toBe("l");
    let hits = run(p, 0.1);
    p.start(); // queued while the jab is still out
    hits += run(p, 1);
    expect(hits).toBe(2);
    expect(p.side).toBe("r");
    // after a pause it starts again with the jab
    run(p, 1);
    p.start();
    expect(p.side).toBe("l");
  });

  it("the cross hits harder than the jab", () => {
    const p = new Punch();
    p.start();
    const jab = p.impulse();
    run(p, 0.1); p.start(); run(p, 0.5);
    expect(p.side).toBe("r");
    expect(p.impulse()).toBeGreaterThan(jab);
  });
});

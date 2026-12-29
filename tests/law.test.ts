import { describe, expect, it } from "vitest";
import { BLIND, CALL, guarded, Law, LOSE, woundOf } from "../src/game/body/law";
const run = (l: Law, secs: number, sees = true, watched = false) => { let last = null; for (let t = 0; t < secs; t += 0.1) last = l.step(0.1, () => sees, watched) ?? last; return last; };
describe("the law", () => {
  it("knows nothing till somebody's rung, and the call's got through", () => {
    const l = new Law();
    l.did("punch");
    expect(run(l, 30)).toBeNull();
    expect(l.stars).toBe(0);
    l.did("punch"); l.ring(1);
    expect(run(l, CALL - 0.5)).toBeNull();
    expect(run(l, 1)).toBe("reported");
    expect(l.stars).toBe(1);
  });
  it("a call comes to nothing once he's out of their sight", () => {
    const l = new Law();
    l.did("theft"); l.ring(1);
    run(l, 3);
    expect(run(l, BLIND + 0.3, false)).toBe("dropped");
    expect(run(l, 20)).toBeNull();
    expect(l.stars).toBe(0);
  });
  it("one push isn't worth a call, and small things can be made up for", () => {
    const l = new Law();
    l.did("shove");
    expect(l.worth).toBe(false);
    l.did("shove"); l.ring(1);
    expect(l.worth && l.minor && l.forgive()).toBe(true);
    expect(l.calls.size).toBe(0);
    l.did("theft");
    expect(l.forgive()).toBe(false);
  });
  it("gives up after a while out of sight, longer the worse it was; never while they can see him", () => {
    const l = new Law();
    l.caught("theft");
    expect(l.stars).toBe(2);
    expect(run(l, 90, true, true)).toBeNull();
    expect(run(l, LOSE * 2 - 1)).toBeNull();
    expect(run(l, 2)).toBe("lost");
    expect(l.stars).toBe(0);
  });
  it("fines 10 to 50 dinars, half as much again for running, and takes no surrender at three stars", () => {
    const l = new Law();
    l.caught("shove");
    expect(l.fine(false)).toBe(10_000);
    expect(l.fine(true)).toBe(15_000);
    expect(l.fine(false, 5)).toBe(8_000); expect(l.fine(true, 5)).toBe(15_000);
    expect(l.canYield).toBe(true);
    for (let i = 0; i < 9; i++) l.caught("theft");
    expect(l.stars).toBe(3);
    expect(l.canYield).toBe(false);
    expect(l.fine(false)).toBeLessThanOrEqual(50_000);
  });
});
describe("the guard", () => {
  it("turns a blow aside just as it's raised, takes most of it after, and none from behind or when it's down", () => {
    expect(guarded(0.1, true, 100)).toEqual({ k: 0, how: "parry" });
    expect(guarded(1, true, 100)).toEqual({ k: 0.3, how: "block" });
    expect(guarded(1, true, 3).k).toBeGreaterThan(0.3);
    expect(guarded(0.1, false, 100).k).toBe(1);
    expect(guarded(-1, true, 100).k).toBe(1);
  });
  it("a man can take several blows", () => { expect(100 / woundOf(35, "chest")).toBeGreaterThan(6); expect(woundOf(500, "head")).toBeLessThanOrEqual(34); });
});

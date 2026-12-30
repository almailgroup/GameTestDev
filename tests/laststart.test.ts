import { describe, expect, it } from "vitest";
import { LastStart, LIGHTER_FOR } from "../src/engine/core/lastStart";

const box = () => { let v: string | null = null; return { getItem: () => v, setItem: (_: string, x: string) => { v = x; } }; };

describe("what became of the last visit", () => {
  it("a first visit starts as ever", () => { const l = new LastStart(box(), () => 1000); expect([l.stopped, l.light]).toEqual([null, false]); });
  it("a page that was closed on is known by what it was loading, and the next visits start lighter for a while", () => {
    const b = box(); let t = 1e12;
    new LastStart(b, () => t).step("Building the city round you…");
    const next = new LastStart(b, () => t += 5000);
    expect([next.stopped, next.light]).toEqual(["Building the city round you…", true]);
    next.inFront(false);
    const after = new LastStart(b, () => t += 60_000); expect([after.stopped, after.light]).toEqual([null, true]); after.inFront(false);
    expect(new LastStart(b, () => t += LIGHTER_FOR).light).toBe(false);
  });
  it("leaving, or being behind another page when it's closed, isn't a crash", () => {
    const b = box(); const l = new LastStart(b, () => 1e12); l.step("playing"); l.inFront(false);
    expect(new LastStart(b, () => 1e12 + 9).light).toBe(false);
  });
  it("does without a store, and with rubbish in it", () => {
    expect(new LastStart(null).light).toBe(false);
    expect(new LastStart({ getItem: () => "{nonsense", setItem: () => { throw new Error("full"); } }).light).toBe(false);
  });
});

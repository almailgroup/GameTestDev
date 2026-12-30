import { describe, expect, it } from "vitest";
import { LastStart, LIGHTER_FOR, MOST, readNotes } from "../src/engine/core/lastStart";

const box = () => { let v: string | null = null; return { getItem: () => v, setItem: (_: string, x: string) => { v = x; } }; };

describe("what became of the last visits", () => {
  it("a first visit starts as ever", () => { const l = new LastStart(box(), () => 1000); expect([l.stopped, l.level]).toEqual([null, 0]); });
  it("each time the phone closes the page the next visit does without more, and one that holds stays as it is", () => {
    const b = box(); let t = 1e12; const go = () => new LastStart(b, () => t += 5000);
    go().step("Building the city round you…");
    const second = go(); expect([second.stopped, second.level, second.spares("jets")]).toEqual(["Building the city round you…", 1, false]);
    const third = go(); expect([third.level, third.spares("jets"), third.spares("flora")]).toEqual([2, true, false]);
    const fourth = go(); expect([fourth.level, fourth.spares("flora")]).toEqual([MOST, true]);
    expect(go().level).toBe(MOST);
    const held = go(); held.step("playing"); held.inFront(false);
    const next = go(); expect([next.stopped, next.level]).toEqual([null, MOST]); next.inFront(false);
    t += LIGHTER_FOR * 1.5; expect(go().level).toBe(MOST - 1);
  });
  it("leaving, or being behind another page when it's closed, isn't a crash; a computer never does without", () => {
    const b = box(); const l = new LastStart(b, () => 1e12); l.step("playing"); l.inFront(false);
    expect(new LastStart(b, () => 1e12 + 9).light).toBe(false);
    const c = box(); new LastStart(c, () => 1e12, false); expect(new LastStart(c, () => 1e12 + 9, false).level).toBe(0);
  });
  it("keeps the last five, and does without a store or with rubbish in it", () => {
    const b = box(); for (let i = 0; i < 8; i++) new LastStart(b, () => 1e12 + i).inFront(false); expect(readNotes(b).visits.length).toBe(5);
    expect(new LastStart(null).light).toBe(false);
    expect(new LastStart({ getItem: () => "{nonsense", setItem: () => { throw new Error("full"); } }).light).toBe(false);
  });
});

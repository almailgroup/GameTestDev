import { describe, expect, it } from "vitest";
import { FEEL, Pace, rubber, Scroller, Spring, unrubber } from "../src/engine/phone/screen/motion";

const RATES = [30, 60, 120, 165];
/** `f` run for `s` seconds at each rate, what it says each tenth of a second */
const same = (make: () => { step(t: number): unknown; x: number }, s = 2, each?: (it: never, t: number) => void) => RATES.map(fps => {
  const it_ = make(), out: number[] = [];
  let t = 0, due = 0.1;
  while (t < s - 1e-9) {
    // (each rate's frames, cut where a sample's due, as an uneven frame would be)
    const d = Math.min(1 / fps, due - t);
    each?.(it_ as never, t);
    it_.step(d); t += d;
    if (t >= due - 1e-9) { out.push(it_.x); due += 0.1; }
  }
  return out;
});
const alike = (runs: number[][], near: number) => { for (const r of runs) r.forEach((v, i) => expect(Math.abs(v - runs[2]![i]!)).toBeLessThan(near)); };

describe("the phone's motion is the same at 30, 60, 120 and 165 frames a second", () => {
  it("springs", () => {
    for (const feel of Object.values(FEEL)) alike(same(() => { const s = new Spring(0, feel); s.to = 300; s.v = 900; return s; }), 0.05);
  });
  it("a thrown list, and over its end and back", () => {
    for (const v of [300, 1400, 5000]) alike(same(() => { const s = new Scroller(); s.ends(0, 900, 600); s.release(v); return s; }, 3), 0.6);
    const s = new Scroller(); s.ends(0, 900, 600); s.release(5000);
    let most = 0;
    for (let i = 0; i < 600; i++) { s.step(1 / 60); most = Math.max(most, s.x); }
    expect(most).toBeGreaterThan(905);
    expect(s.x).toBe(900);
    expect(s.moving).toBe(false);
  });
  it("pages, whichever way they're flicked", () => {
    alike(same(() => { const s = new Scroller(); s.page = 300; s.ends(0, 900, 300); s.jump(300); s.drag(60); s.release(500); return s; }), 0.05);
    for (const [v, to] of [[500, 600], [-500, 300], [0, 300]] as const) { const s = new Scroller(); s.page = 300; s.ends(0, 900, 300); s.jump(300); s.grab(); s.drag(60); s.release(v); for (let i = 0; i < 200; i++) s.step(1 / 60); expect(s.x).toBe(to); }
  });
  it("the right stick, held and let go of", () => {
    alike(same(() => { const s = new Scroller(); s.ends(0, 1e5, 600); return s; }, 2, (s: Scroller, t: number) => s.drive(t < 0.999 ? 900 : 0)), 12);
  });
});

describe("a finger on a list", () => {
  it("has it one to one, and like rubber past its end", () => {
    const s = new Scroller(); s.ends(0, 500, 600); s.jump(200); s.grab(); s.drag(37);
    expect(s.x).toBe(237);
    s.drag(-300);
    expect(s.x).toBeLessThan(0);
    expect(s.x).toBeGreaterThan(-63);
    expect(unrubber(rubber(80, 600), 600)).toBeCloseTo(80, 6);
  });
  it("catches it wherever it is, without a jump", () => {
    const s = new Scroller(); s.ends(0, 500, 600); s.release(2000);
    for (let i = 0; i < 25; i++) s.step(1 / 60);
    const at = s.x; s.grab(); s.drag(0);
    expect(s.x).toBeCloseTo(at, 6);
  });
  it("throws it by when it moved, not by how many times it was told", () => {
    const speed = (n: number) => { const p = new Pace(); p.start(0, 0); for (let i = 1; i <= n; i++) p.add((i / n) * 80, (i / n) * 0.1); return p.at(0.1); };
    for (const n of [3, 6, 12, 16]) expect(speed(n)).toBeCloseTo(800, 3);
    const p = new Pace(); p.start(0, 0); p.add(80, 0.1);
    expect(p.at(0.3)).toBe(0);
  });
});

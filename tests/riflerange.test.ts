/** The soldiers' rifle range (military/base/firing.ts, Shooting.ts): where they shoot, by turns, and that nobody past the line is ever shot at. */
import { describe, expect, it, vi } from "vitest";
import { CYCLE, FIRE, fireAt, fireOf, inLine, turnAt, TURN } from "../src/world/real/military/base/firing";
import { APRONS, BATTERY, PLOTS, RUN, STANDS_AT, TOWERS, toWorldUV } from "../src/world/real/military/base/layout";
import { BLADED, POSTS } from "../src/world/real/military/base/posts";
import { Shooting } from "../src/world/real/military/base/Shooting";

describe("the rifle range", () => {
  it("shoots over nothing: no post, stand, tower, building or runway is past its line", () => {
    for (const p of POSTS) expect(inLine(p.u, p.v), p.id).toBe(false);
    for (const p of POSTS) for (const [u, v] of p.way ?? []) expect(inLine(u, v), p.id).toBe(false);
    for (const s of STANDS_AT) expect(inLine(s.u, s.v), s.name).toBe(false);
    for (const [u, v] of TOWERS) expect(inLine(u, v), `${u},${v}`).toBe(false);
    // (and far beyond the bank, nobody's post is on the way they shoot)
    for (const p of POSTS) for (const q of [[p.u, p.v] as const, ...(p.way ?? [])]) { const [x, z] = fireOf(q[0], q[1]); if (z > 1) expect(Math.abs(x) / z, p.id).toBeGreaterThan(0.17); }
    for (const p of [...PLOTS.filter(q => q.id !== "rifles"), ...BATTERY.map(b => ({ ...b, id: b.name, w: 44, d: 44 }))]) for (const s of [-1, 1]) for (const t of [-1, 1]) expect(inLine(p.u + s * p.w / 2, p.v + t * p.d / 2), p.id).toBe(false);
    for (const a of APRONS) expect(inLine(a.box[2], (a.box[1] + a.box[3]) / 2), a.name).toBe(false);
    expect(RUN.v).toBeLessThan(FIRE.v - 200);
    const q = fireOf(...fireAt(3, 40)); expect(q[0]).toBeCloseTo(3); expect(q[1]).toBeCloseTo(40);
  });
  it("one at a time, each in his turn, and a rest after", () => {
    const seen = new Set<number>(); let shots = 0, last = 0;
    for (let t = 0; t < CYCLE; t += 0.05) { const n = turnAt(t); if (n.up) seen.add(n.lane); if (n.fired > last) { shots++; expect(n.up).toBe(true); } last = n.fired; }
    expect([...seen]).toEqual([0, 1, 2, 3]); expect(shots).toBe(FIRE.lanes.length * TURN.shots.length); expect(turnAt(CYCLE - 1).lane).toBe(-1);
    // (the four stand turned from their paper, all by the same)
    for (const p of POSTS.filter(q => q.does === "shoot")) { const [x, z] = fireOf(p.u, p.v); expect(x).toBeCloseTo(FIRE.lanes[p.n!]!); expect(z).toBeCloseTo(0); expect(FIRE.turn - p.turn).toBeCloseTo(BLADED); expect(p.greets).toBeUndefined(); }
  });
  it("stops the moment somebody's past the line, and waits till they've been back a while", () => {
    const sound = vi.fn(), s = new Shooting({} as never, { sound, day: () => 1 });
    const fire = vi.fn(); Object.assign(s, { fire }); let up = 0; const go = (secs: number, blocked: boolean) => { for (let t = 0; t < secs; t += 0.05) { s.update(0.05, blocked, () => true, () => true); if (s.up >= 0) up++; } };
    go(8, false); expect(up).toBeGreaterThan(0); expect(fire).toHaveBeenCalled();
    const [x, z] = toWorldUV(...fireAt(0, 20)); expect(Shooting.blocked([{ x, z }])).toBe(true); const [bx, bz] = toWorldUV(...fireAt(0, -1)); expect(Shooting.blocked([{ x: bx, z: bz }])).toBe(false);
    up = 0; fire.mockClear(); go(20, true); expect(up).toBe(0); expect(s.stopped).toBe(true);
    go(4.5, false); expect(up).toBe(0); go(10, false); expect(up).toBeGreaterThan(0); expect(s.stopped).toBe(false);
  });
});

/** The Patriots' drill (military/drill.ts): how often, how it flies, where it bursts and when it's heard. */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bangCut, bangLoud, clearOf, DRILL_EVERY, DrillClock, emptyAt, FIRES_AT, HIGH, LAUNCHERS, leftAt, MISSILE, mouthAt, PLAN, plan, ROUND, roundAt, sirenAt, sirenLoud, SKIES, SOUND, STEP, upAt, whereAt, WIDE_OF, type Launch } from "../src/world/real/military/drill";
import { partsOf, SAM, SAM_PARTS } from "../src/world/real/military/patriotParts";
import { TARGETS } from "../src/world/real/military/range";
import { decodeTile } from "../src/world/real/tiles";
import { rng } from "../src/world/kit/Kit";

const some = (n: number): Launch[] => { const r = rng(77); return Array.from({ length: n }, () => plan(r, [])!); };
describe("the drill's clock", () => {
  it("every three minutes of the game going on, none while it's paused, never two at once", () => {
    expect(DRILL_EVERY).toBe(180); const c = new DrillClock(), at: number[] = []; let t = 0;
    for (; t < 1000; t += 0.1) { if (c.tick(0.1)) at.push(t); for (let k = 0; k < 3; k++) expect(c.tick(0)).toBe(false); }
    expect(at.map(q => Math.round(q))).toEqual([180, 360, 540, 720, 900]);
    // (set quicker than a drill lasts, they still wait for each other)
    const q = new DrillClock(30); let last = -1e9; for (t = 0; t < 1000; t += 0.1) if (q.tick(0.1)) { expect(t - last).toBeGreaterThan(PLAN.over - 0.2); last = t; }
  });
  it("in order: sirens, clear, turned and raised, fired, quiet, back, full", () => {
    const o = [0, PLAN.clear, PLAN.turn, PLAN.aimed, PLAN.fire, PLAN.fire + PLAN.second, PLAN.quiet, PLAN.back, PLAN.home, PLAN.reload, PLAN.full, PLAN.over]; expect([...o].sort((a, b) => a - b)).toEqual(o); expect(PLAN.over).toBeLessThan(DRILL_EVERY);
    for (const l of some(30)) {
      expect(roundAt(l, 0)).toBeCloseTo(0); expect(roundAt(l, PLAN.fire)).toBeCloseTo(l.aim); expect(upAt(PLAN.fire)).toBeCloseTo(FIRES_AT); expect(roundAt(l, PLAN.home)).toBeCloseTo(0); expect(upAt(PLAN.home)).toBeCloseTo(SAM.stands); expect(Math.abs(l.aim)).toBeLessThanOrEqual(ROUND + 1e-9);
      for (let t = 0; t < PLAN.over; t += 0.1) expect(Math.abs(roundAt(l, t + 0.1) - roundAt(l, t)) / 0.1).toBeLessThan(0.4);
      expect(emptyAt(l, 0, PLAN.fire - 0.01)).toBe(0); expect(emptyAt(l, 0, PLAN.fire + 0.01)).toBe(1); expect(emptyAt(l, 0, PLAN.over)).toBe(0); expect(emptyAt(l, 3, PLAN.fire + 9)).toBe(0);
    }
  });
});
describe("its flight", () => {
  it("leaves its tube hard, burns, coasts, and bursts at its point high up", () => {
    for (const l of some(40)) for (const f of l.shots) {
      const p = { x: 0, y: 0, z: 0 }; whereAt(f, f.time, p); expect(Math.hypot(p.x - f.to[0], p.y - f.to[1], p.z - f.to[2]), l.site).toBeLessThan(140); expect(p.y).toBeGreaterThan(HIGH[0] - 200);
      // (many times its own weight to begin with; some three or four times the speed of sound)
      const a = whereAt(f, 0.5, { x: 0, y: 0, z: 0 }), gone = Math.hypot(a.x - f.from[0], a.y - f.from[1], a.z - f.from[2]); expect(gone).toBeGreaterThan(10); expect(gone).toBeLessThan(25);
      expect(f.top).toBeGreaterThan(700); expect(f.top).toBeLessThan(1700); expect(f.burn).toBeLessThanOrEqual(MISSILE.burn); expect(f.time).toBeLessThan(25);
      // (never down again, never a corner, never anywhere near the ground once it's gone)
      let was: number[] | null = null; for (let i = 40; i + 1 < f.n; i++) { const o = i * 3, d = [f.at[o + 3]! - f.at[o]!, f.at[o + 4]! - f.at[o + 1]!, f.at[o + 5]! - f.at[o + 2]!], L = Math.hypot(...d); if (L < 0.01) continue; const u = d.map(q => q / L); expect(u[1]!).toBeGreaterThan(0); if (was) expect(was[0]! * u[0]! + was[1]! * u[1]! + was[2]! * u[2]!).toBeGreaterThan(Math.cos(1.2 * STEP)); was = u; }
    }
  });
  it("starts from its tube's mouth", () => { mouthAt(0, 0, SAM.stands).forEach((q, i) => expect(q).toBeCloseTo(SAM.mouths[0][i]!)); const t = mouthAt(0, Math.PI / 2, SAM.stands); expect(t[0]).toBeCloseTo(SAM.mouths[0][2] - SAM.turn); });
  it("goes wide of everything that flies, or isn't fired", () => {
    const l = some(1)[0]!, f = l.shots[0]!, p = whereAt(f, 6, { x: 0, y: 0, z: 0 }), still = { ...p, vx: 0, vy: 0, vz: 0 }; expect(clearOf(f, [still], PLAN.fire)).toBe(false); expect(clearOf(f, [{ ...still, x: p.x + 60000 }], PLAN.fire)).toBe(true);
    const r = rng(5); for (let k = 0; k < 25; k++) { const you = { x: -14000 + r() * 8000, y: 1500 + r() * 4000, z: -28000 + r() * 8000, vx: 150, vy: 0, vz: 60 }, q = plan(r, [you]); if (!q) continue; q.shots.forEach((s, i) => { for (let t = 0; t < s.time; t += 0.2) { const w = whereAt(s, t, { x: 0, y: 0, z: 0 }), a = PLAN.fire + i * PLAN.second + t; expect(Math.hypot(w.x - you.x - you.vx * a, w.y - you.y, w.z - you.z - you.vz * a)).toBeGreaterThan(WIDE_OF * 0.8); } }); }
    const wall = Array.from({ length: 900 }, (_, i) => ({ x: -22000 + (i % 30) * 800, y: 2500, z: -32000 + Math.floor(i / 30) * 700, vx: 0, vy: 0, vz: 0 })); expect(plan(rng(1), wall)).toBeNull();
  });
  it("bursts over empty desert: no house, farm, home or street under it or under its way there", () => {
    const D = "public/assets/real/", near = new Map<string, boolean>();
    const lived = (x: number, z: number): boolean => { const i = Math.floor(x / 1000), j = Math.floor(z / 1000), k = `${i}_${j}`; if (!near.has(k)) near.set(k, existsSync(`${D}buildings/${k}.bin`)); return near.get(k)!; };
    for (const [x, z, r] of SKIES) for (let a = -r - 1000; a <= r + 1000; a += 250) for (let b = -r - 1000; b <= r + 1000; b += 250) if (Math.hypot(a, b) < r + 900) expect(lived(x + a, z + b), `${x + a},${z + b}`).toBe(false);
    for (const l of some(60)) for (const f of l.shots) for (let i = 0; i < f.n; i += 20) expect(lived(f.at[i * 3]!, f.at[i * 3 + 2]!), l.site).toBe(false);
    for (const f of readdirSync(`${D}tiles`)) { const [i, j] = f.slice(0, -4).split("_").map(Number) as [number, number]; if (!SKIES.some(([x, z, r]) => Math.hypot((i + 0.5) * 1000 - x, (j + 0.5) * 1000 - z) < r + 800)) continue; for (const a of decodeTile(readFileSync(`${D}tiles/${f}`)).areas) expect(a.kind).not.toMatch(/residential|military|farm/); }
    // (tens of kilometres from the city, and from the firing range)
    for (const [x, z] of SKIES) { expect(Math.hypot(x - 15000, z)).toBeGreaterThan(30000); for (const t of TARGETS) expect(Math.hypot(x - t.x, z - t.z)).toBeGreaterThan(15000); }
    expect(new Set(some(60).map(l => l.site)).size).toBe(LAUNCHERS.length);
  });
});
describe("its sound", () => {
  it("comes late by the distance, from where the missile was", () => {
    const f = some(1)[0]!.shots[0]!, x = f.from[0] + 1000, y = f.from[1], z = f.from[2]; expect(leftAt(f, 1000 / SOUND - 0.05, x, y, z)).toBeNull(); expect(leftAt(f, 1000 / SOUND + 0.15, x, y, z)).not.toBeNull();
    for (let t = 4; t < 40; t += 0.7) { const q = leftAt(f, t, x, y, z); if (q === null) continue; const p = whereAt(f, q, { x: 0, y: 0, z: 0 }); expect(Math.abs(q + Math.hypot(p.x - x, p.y - y, p.z - z) / SOUND - t)).toBeLessThan(0.55); }
  });
  it("quieter and duller with distance; the sirens not heard in the city at all", () => {
    for (let d = 200; d < 18000; d += 200) { expect(bangLoud(d + 200)).toBeLessThanOrEqual(bangLoud(d)); expect(bangCut(d + 200)).toBeLessThanOrEqual(bangCut(d)); }
    expect(bangLoud(50)).toBe(1); expect(bangLoud(6000)).toBeGreaterThan(0.08); expect(bangCut(100)).toBeGreaterThan(7000); expect(bangCut(6000)).toBeLessThan(400); expect(bangLoud(20000)).toBe(0);
    expect(sirenLoud(100)).toBeGreaterThan(0.6); expect(sirenLoud(5100)).toBe(0); for (const l of LAUNCHERS) expect(Math.hypot(l.x - 15000, l.z)).toBeGreaterThan(20000);
    expect(sirenAt(0.2).hz).toBeLessThan(100); expect(sirenAt(20).loud).toBe(1); expect(sirenAt(PLAN.quiet + 12).loud).toBe(0);
  });
});
it("the launcher's pieces: all four tubes are lifted", () => { const n = { F: 0, T: 0, L: 0, B: 0, R: 0 }; for (const l of SAM_PARTS) for (const [p, , k] of partsOf(l)) n[p] += k; expect(n).toEqual({ F: 10089, T: 283, L: 2891, B: 192, R: 194 }); });
it("the launcher's pieces: every triangle of its model, once", () => {
  const b = readFileSync("public/assets/military/patriot.glb"), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as { nodes: { mesh: number }[]; meshes: { primitives: { indices: number }[] }[]; accessors: { count: number }[] };
  expect(SAM_PARTS.length).toBe(j.nodes.length); SAM_PARTS.forEach((l, i) => expect(partsOf(l).reduce((n, p) => n + p[2], 0)).toBe(j.accessors[j.meshes[j.nodes[i]!.mesh]!.primitives[0]!.indices]!.count / 3));
});

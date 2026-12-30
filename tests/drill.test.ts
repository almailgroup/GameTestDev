import { Battery } from "../src/world/real/military/launchPanel";
/** The Patriots' drill (military/drill.ts): how often, how it flies, where it bursts and when it's heard. */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bangCut, bangLoud, clearOf, crackHeard, DRILL_EVERY, DrillClock, emptyAt, FIRES_AT, HIGH, INSIDE, LAUNCHERS, leftAt, MISSILE, mouthAt, plan, PLAN, recoil, rocks, ROUND, roundAt, shaken, sirenAt, sirenLoud, SKIES, SOUND, STEP, type Flying, type Launch, upAt, whereAt, WIDE_OF } from "../src/world/real/military/drill";
import * as THREE from "three";
import type { Arms } from "../src/world/real/military/base/Arms";
import { BASE } from "../src/world/real/military/base/layout";
import { PatriotDrill } from "../src/world/real/military/PatriotDrill";
import { partsOf, SAM, SAM_PARTS } from "../src/world/real/military/patriotParts";
import { TARGETS } from "../src/world/real/military/range";
import { decodeTile } from "../src/world/real/tiles";
import { rng } from "../src/world/kit/Kit";

const some = (n: number): Launch[] => { const r = rng(77); return Array.from({ length: n }, () => plan(r, [])!); };
describe("the drill's clock", () => {
  it("every three minutes of the game going on, none while it's paused, never two at once", () => {
    expect(DRILL_EVERY).toBe(3600); const c = new DrillClock(180), at: number[] = []; let t = 0;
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

describe("a drill going on", () => {
  const cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 5300);
  const world = (flying: () => Flying[] = () => []) => { const pushed: number[] = [], scene = new THREE.Scene(), d = new PatriotDrill({ scene, mobile: true, arms: { launcher: () => undefined } as unknown as Arms, flying, wind: () => ({ windX: 2, windZ: 1 }), push: (_x, _z, k) => pushed.push(k), flash: () => {} }, 180); return { d, pushed, scene }; };
  it("comes at three minutes, stops dead while the game's paused, and is all gone after", () => {
    const { d, pushed } = world(), L = LAUNCHERS[0]!; cam.position.set(L.x + 60, 24, L.z); const you = { x: L.x + 60, y: 21, z: L.z };
    for (let i = 0; i < 179 * 30; i++) d.update(1 / 30, cam, you); expect(d.now).toBeNull(); expect(d.heard).toBeNull();
    for (let i = 0; i < 60; i++) d.update(1 / 30, cam, you); expect(d.now).not.toBeNull(); expect(d.clearing === null || d.clearing === d.now!.site).toBe(true); expect(d.about(BASE.x, BASE.z)).toBe(true); expect(d.about(15000, 0)).toBe(false);
    while (d.into! < PLAN.fire + 1) d.update(1 / 30, cam, you); expect(d.clearing).toBe(d.now!.site); expect(d.heard!.bangs[0]!.what).toBe("launch"); expect(d.heard!.bangs[0]!.t).toBeCloseTo(PLAN.fire, 0); const t = d.into; for (let i = 0; i < 100; i++) d.update(0, cam, you); expect(d.into).toBe(t);
    const bangs = d.heard!.bangs; let most = 0; while (d.now) { most = Math.max(most, bangs.length); d.update(1 / 30, cam, you); } expect(most === 2 || most === 4).toBe(true); expect(d.heard).toBeNull(); expect(d.clearing).toBeNull(); expect(d.stats.drills).toBe(1);
    // (sixty metres off nobody's pushed)
    if (Math.hypot(you.x - L.x, you.z - L.z) > 26) expect(pushed.length).toBe(0);
  });
  it("pushes you back only close by; fires nothing with a plane in the way; does nothing seen from the far side of the country", () => {
    const { d, pushed } = world(); cam.position.set(BASE.x, 30, BASE.z); d.begin(); d.update(0.01, cam, { x: 0, y: 0, z: 0 }); const s = d.now!; while (d.into! < PLAN.fire + 1) d.update(1 / 30, cam, { x: s.x + 8, y: 21, z: s.z }); expect(pushed.length).toBe(1); expect(pushed[0]!).toBeGreaterThan(0.5);
    let all: Flying[] = []; const w = world(() => all); w.d.begin(); w.d.update(0.01, cam, { x: 0, y: 0, z: 0 }); const m = w.d.now!.shots[0]!.at; all = [{ x: m[600]!, y: m[601]!, z: m[602]!, vx: 0, vy: 0, vz: 0 }]; while (w.d.into! < PLAN.fire + 10) { w.d.update(1 / 30, cam, { x: 0, y: 0, z: 0 }); } expect(w.d.heard!.bangs.length).toBe(0); expect(w.d.stats.held).toBeGreaterThan(0);
    cam.position.set(20000, 30, 40000); const f = world(); f.d.begin(); f.d.update(0.01, cam, { x: 0, y: 0, z: 0 }); expect(f.d.now).toBeNull(); expect(f.scene.children[0]!.visible).toBe(false);
  });
  it("at your own word: all five at once, each again straight after, called back before it's fired, and by itself or not", () => {
    const L = LAUNCHERS[2]!; cam.position.set(L.x + 60, 24, L.z); const you = { x: L.x + 60, y: 21, z: L.z }, all = Array.from({ length: 12 }, () => world().d), b = new Battery(all), go = (s: number) => { for (let i = 0; i < s * 30; i++) { b.tick(); for (const d of all) d.update(1 / 30, cam, you); } };
    // (only the first has the clock, as in the game)
    for (const d of all.slice(1)) d.clock.set(Infinity); b.every = 0; go(1); b.many = 1;
    for (const l of LAUNCHERS) { expect(b.launch(l.name)).toBe("ok"); expect(b.state(l.name)).toMatch(/^Firing in 1\d s$/); }
    expect(all.filter(d => d.now).length).toBe(5); expect(all.filter(d => d.now && d.heard === null).length).toBeLessThanOrEqual(5);
    go(14); expect(LAUNCHERS.every(l => b.state(l.name) === "Fired")).toBe(true); expect(b.cancel("P3")).toBe(false);
    // the same again, its tubes still up: gone in a moment, while the last one's still on its way
    const first = all.find(d => d.site === "P3")!, aim = first.now!.aim; expect(b.launch("P3")).toBe("ok"); expect(first.site).toBeNull(); expect(first.now).not.toBeNull(); const second = all.find(d => d.site === "P3")!; expect(second.now!.aim).toBe(aim); expect(second.wait).toBeLessThan(1.6);
    // (asked for while it's still about to: that comes next)
    b.launch("P3"); go(2); expect(all.filter(d => d.now?.site === "P3").length).toBe(3); go(3); for (let i = 0; i < 40; i++) { b.launch("P3"); go(1.5); } expect(all.filter(d => d.site === "P3").length).toBe(1);
    go(110); expect(LAUNCHERS.every(l => b.state(l.name) === "Ready")).toBe(true); expect(b.now).toBeNull();
    b.launch("P1"); go(6); expect(b.clearing("P1")).toBe(true); expect(b.cancel("P1")).toBe(true); expect(b.state("P1")).toBe("Standing down"); go(12); expect(b.state("P1")).toBe("Ready");
    go(400); expect(b.now).toBeNull(); b.every = 180; expect(b.every).toBe(180); go(179); expect(b.now).toBeNull(); go(3); expect(b.now).not.toBeNull();
    cam.position.set(20000, 30, 40000); go(1); expect(b.launch("P5")).toBe("far");
  });
  it("at your own word it's fired whatever's flying about; the drill by itself still waits", () => {
    let all: Flying[] = []; const { d } = world(() => all), L = LAUNCHERS[0]!; cam.position.set(L.x + 60, 24, L.z); d.update(1 / 30, cam, { x: 0, y: 0, z: 0 }); all = [{ x: L.x, y: 300, z: L.z, vx: 0, vy: 0, vz: 0 }];
    expect(d.launch("P1", 2)).toBe("ok"); while (d.into! < PLAN.fire + PLAN.second + 1) d.update(1 / 30, cam, { x: 0, y: 0, z: 0 }); expect(d.stats.held).toBe(0); expect(d.heard!.bangs.filter(b => b.what === "launch").length).toBe(2);
  });
  it("starts inside its tube, its nose behind the lid", () => {
    const l = plan(rng(3), [])!; for (const f of l.shots) { const way = l.yaw + l.aim, c = Math.cos(FIRES_AT), a = whereAt(f, 0, { x: 0, y: 0, z: 0 }), b = whereAt(f, 0.05, { x: 0, y: 0, z: 0 }); expect((b.x - a.x) * Math.sin(way) * c + (b.y - a.y) * Math.sin(FIRES_AT) + (b.z - a.z) * Math.cos(way) * c).toBeGreaterThan(0); }
    expect(INSIDE).toBeGreaterThan(MISSILE.long / 2);
  });
  it("shakes the ground: hardest close by, not before it gets there, none far off, and only rolling on while the motor's near", () => {
    expect(shaken(40, 0.2, 60)).toBeGreaterThan(shaken(300, 0.95, 60)); expect(shaken(40, 0.2, 60)).toBeGreaterThan(0.7);
    expect(shaken(340, 0.9, 60)).toBe(0); expect(shaken(720, 3, 60)).toBe(0); expect(shaken(40, 4, 300)).toBeGreaterThan(shaken(40, 8, 3000)); expect(shaken(40, 8, Infinity)).toBeLessThan(0.01);
  });
  it("rocks the launcher as it goes, and comes to a stand", () => { let top = 0; for (let q = 0; q < 1; q += 0.01) top = Math.max(top, Math.abs(recoil(q))); expect(top).toBeGreaterThan(0.012); expect(top).toBeLessThan(0.04); expect(Math.abs(recoil(4))).toBeLessThan(0.0005); expect(rocks(0)).toBe(0); });
  it("cracks only where it comes at you faster than its own sound", () => {
    const f = plan(rng(1), [])!.shots[0]!, e = { x: 0, y: 0, z: 0 }; whereAt(f, f.time, e); expect(crackHeard(f, f.from[0], f.from[1], f.from[2])).toBeNull();
    // (from under the way it goes)
    const o = crackHeard(f, f.from[0] + (e.x - f.from[0]) * 0.8, BASE.y, f.from[2] + (e.z - f.from[2]) * 0.8)!; expect(o.left).toBeGreaterThan(1); expect(o.left).toBeLessThan(f.time); expect(o.at).toBeGreaterThan(o.left);
  });
});

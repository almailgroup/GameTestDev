import * as THREE from "three";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { berthOf, DUE, Ferry, type FerryOptions } from "../src/playground/world/ferry";
import { passengers } from "../src/playground/sea/crew";
import { FERRY, ferryShape } from "../src/world/real/sea/ferryShape";
import { Kit } from "../src/world/kit/Kit";
import { waveAt } from "../src/world/kuwait/waves";

/** The Failaka ferries on their own timetable (playground/world/ferry.ts, `runs`). */
const A = { name: "Ras Salmiya", x: 0, z: 0, dir: [0, 1] as [number, number], len: 60, top: 2.4 }, B = { name: "Failaka", x: 6000, z: 12000, dir: [0, -1] as [number, number], len: 60, top: 2.4 };
const had = globalThis.document;
beforeAll(() => { const el = () => ({ className: "", hidden: false, innerHTML: "", append() {}, getContext: () => new Proxy({}, { get: () => () => ({ width: 40, addColorStop() {}, data: [] }), set: () => true }) }); (globalThis as { document: unknown }).document = { createElement: el }; }); afterAll(() => { (globalThis as { document: unknown }).document = had; });
function port(over: { blocked?: () => boolean } = {}) {
  let clock = 0; const root = { position: new THREE.Vector3(0, 0, -5000), rotation: new THREE.Euler(), updateMatrixWorld() {} }, said: string[] = [], seen = 1900;
  const player = { character: { root, play() {}, update() {} }, active: false, gettingUp: 0, body: { ground: "floor" }, rag: { ragdoll: { parts: [] } }, move: { heading: 0 }, params: { height: 175 }, respawn(p: THREE.Vector3) { root.position.copy(p); } };
  const keys = new Set<string>(), f = new Ferry({ scene: new THREE.Scene(), world: { setLayer() {}, bodies: { DeactivateBody() {} } }, stage: { append() {} }, input: { tapped: (k: string) => keys.delete(k), padTapped: () => false, lastDevice: "keyboard" }, player, follow: { snapBehind() {} }, toast: (t: string) => said.push(t), seaAt: () => 0, cruise: 30,
    runs: { dwell: 150, pace: 18, seen, surface: (x: number, z: number) => waveAt(x, z, clock, 1), shape: (_k: Kit) => [0, FERRY.deck, -12] as [number, number, number], ...over } } as unknown as FerryOptions, [A, B] as never);
  const run = (secs: number, each?: () => void, dt = 1 / 20) => { for (let t = 0; t < secs; t += dt) { clock += dt; f.update(dt, true, false); f.pose(dt); each?.(); } }; return { f, run, root, said, keys, seen };
}

describe("the ferries' timetable", () => {
  it("they lie, both leave at once, cross, both come in, and lie again; nobody need be aboard", () => {
    const p = port(); expect(p.f.docked(0)).not.toBeNull(); p.run(140); expect(p.f.docked(0)).not.toBeNull(); p.run(20); expect(p.f.docked(0)).toBeNull(); expect(p.f.docked(1)).toBeNull();
    const [a, b] = p.f.boats as [(typeof p.f.boats)[0], (typeof p.f.boats)[0]]; let near = 1e9; p.run(a.trip!.duration - a.t + 2, () => { near = Math.min(near, Math.hypot(a.pose.x - b.pose.x, a.pose.z - b.pose.z)); }, 1 / 8); expect(near).toBeGreaterThan(100); expect(p.f.docked(0)).toBe(b); expect(p.f.docked(1)).toBe(a); const w = berthOf(A as never); expect(Math.hypot(b.pose.x - w.x, b.pose.z - w.z)).toBeLessThan(0.01);
  });
  it("come to a pier once somebody's by it and there's none in sight, never appearing nearer than they're seen from, and the wait's told right", () => {
    const p = port(); p.run(200); p.root.position.set(3, 2.4, 55); let waited = 0; p.run(5); const last = new Map(p.f.boats.map(b => [b, { x: b.pose.x, z: b.pose.z }])), told = p.f.due(0); expect(told).toBeLessThan(60 + 1900 / 18 + DUE);
    while (!p.f.docked(0) && waited < 700) { p.run(1, () => { for (const b of p.f.boats) { const q = last.get(b)!, d = Math.hypot(b.pose.x - q.x, b.pose.z - q.z); if (d > 3) { expect(Math.hypot(q.x - 3, q.z - 55)).toBeGreaterThan(p.seen); expect(Math.hypot(b.pose.x - 3, b.pose.z - 55)).toBeGreaterThan(p.seen); } q.x = b.pose.x; q.z = b.pose.z; } }); waited++; }
    expect(waited).toBeLessThan(420); expect(Math.abs(waited - told)).toBeLessThan(45);
  });
  it("one leaves soon after you're aboard, and sets you down at the other end", () => {
    const p = port(); p.run(10); p.root.position.set(0, 2.42, 50); p.run(0.2); expect(p.f.prompting).toBe(true); p.f.board(0); expect(p.f.riding).toBe(true); expect(p.f.docked(0)).not.toBeNull(); p.run(9); expect(p.f.docked(0)).toBeNull(); p.run(2); p.keys.add("KeyE"); p.run(170, undefined, 1 / 30); expect(p.f.riding).toBe(false); expect(Math.hypot(p.root.position.x - B.x, p.root.position.z - B.z)).toBeLessThan(70); expect(p.said.at(-1)).toContain("Failaka");
  });
  it("ride the waves without a jolt, their pace changing gently; and wait for whoever's in the way", () => {
    let there = false; const p = port({ blocked: () => there }); p.root.position.set(200, 0, 300); p.run(150); const b = p.f.boats[0]!; let y = b.at3.y, vy = 0, jolt = 0, low = 0, was = 0, brake = 0, n = 0; const each = () => { const v = (b.at3.y - y) * 60; if (n++ > 30) { jolt = Math.max(jolt, Math.abs(v - vy) * 60); low = Math.max(low, Math.abs(b.at3.y)); if (b.v > 0) brake = Math.max(brake, (was - b.v) * 60); } vy = v; y = b.at3.y; was = b.v; };
    p.run(30, each, 1 / 60); expect(b.v).toBeGreaterThan(10); there = true; p.run(16, each, 1 / 60); expect(b.v).toBeLessThan(1.5); there = false; p.run(14, each, 1 / 60); expect(b.v).toBeGreaterThan(8); expect(jolt).toBeLessThan(3); expect(low).toBeLessThan(0.7); expect(brake).toBeLessThan(5);
  });
});

describe("the ferry itself", () => {
  it("is sound: no broken numbers, not heavy, its passengers' places on its deck, no two in one", () => {
    let at: number[] = []; const g = Kit.geometry(k => { at = ferryShape(k, 1); }), pos = g.getAttribute("position"); for (let i = 0; i < pos.count * 3; i += 7) expect(Number.isFinite(pos.array[i])).toBe(true); expect(g.index!.count / 3).toBeLessThan(16000); g.computeBoundingBox(); expect(g.boundingBox!.max.z - g.boundingBox!.min.z).toBeLessThan(36); expect(at[1]).toBe(FERRY.deck);
    for (let t = 0; t < 12; t++) for (const few of [false, true]) { const m = passengers(t % 2, t, t * 2, t % 3 === 0, false, few); expect(m.length).toBeGreaterThan(0); expect(m.length).toBeLessThanOrEqual(few ? 4 : 12); for (const [i, q] of m.entries()) { expect(Math.abs(q.place.at[0])).toBeLessThan(FERRY.side); expect(q.place.at[2]).toBeGreaterThan(FERRY.stern); for (let j = 0; j < i; j++) expect(Math.hypot(q.place.at[0] - m[j]!.place.at[0], q.place.at[2] - m[j]!.place.at[2])).toBeGreaterThan(0.6); } }
  });
});

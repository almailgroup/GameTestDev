import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Controls } from "../src/engine/core/Input";
import { Pushing } from "../src/game/body/Pushing";
import type { ServiceCar } from "../src/playground/drive/Drive";
import { actAssets, Bench, STEP } from "./helpers/bench";
import { seeded } from "./helpers/puppets";

/** A car pushed by hand, on a flat yard: from behind and from in front, steered, stopped by a wall, up a hill, out of breath. */
let b: Bench;
beforeAll(async () => { vi.spyOn(Math, "random").mockImplementation(seeded(6)); b = await Bench.make(await actAssets(["idle-relaxed"])); }, 120000);

function by(way: 1 | -1, o: { wall?: number; slope?: number; breath?: number } = {}) {
  const car: ServiceCar = { id: 7, x: 0, y: 0.5, z: 0, yaw: 0, speed: 0, up: 1, deep: 0, bogged: false, sunk: 0, driven: false, length: 4.6, width: 1.85, height: 1.5 };
  const rot = new THREE.Quaternion(), p = b.start(0, -2.85 * way, way > 0 ? 0 : Math.PI);
  let breath = o.breath ?? Infinity, held = false, metres = 0;
  const prompts = new Map<string, () => void>(), taps = new Set<string>(), said: string[] = [];
  const push = new Pushing({
    input: { padTapped: (k: string) => taps.has(k), tapped: () => false, lastDevice: "controller" } as never, player: p, toast: t => said.push(t),
    prompt: (k, q) => { if (q) prompts.set(k, q.act); else prompts.delete(k); }, cars: () => [car], get: () => car, hold: (_i, on) => { held = on; return true; }, turn: () => rot.clone(),
    carry: (_i, at, q) => { car.x = at.x; car.y = at.y; car.z = at.z; rot.copy(q); car.yaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x)); },
    clear: (_i, _x, z, yaw, w) => o.wall === undefined || z + Math.cos(yaw) * 2.42 * w < o.wall, ground: (_x, z) => (o.slope ?? 0) * z,
    tire: n => (breath -= n) > 0, pushed: (_i, m) => { metres += m; },
  });
  const go = (secs: number, x = 0, z = 0) => {
    for (let t = 0; t < secs; t += STEP) {
      const k = push.update(STEP, STEP, true, {} as Controls, { x, z });
      taps.clear();
      b.tick(k ? { x: k.x, z: k.z, face: true, aimYaw: k.yaw } : { x, z });
    }
  };
  const on = () => { go(1.5); prompts.get("push")!(); go(1.2); expect(push.now?.set).toBe(true); };
  return { car, p, push, go, on, prompts, taps, said, get held() { return held; }, get metres() { return metres; } };
}
const at = (p: { character: { bone(n: string): THREE.Object3D | null | undefined } }, n: string) => p.character.bone(n)!.getWorldPosition(new THREE.Vector3());

describe("a car", () => {
  it("is pushed from behind, slow to get going, his hands on it all the way; and rolls to a stop", () => {
    const g = by(1); g.on();
    g.go(0.5, 0, 1); expect(g.push.now!.v).toBeLessThan(0.35);
    const reach: number[] = [];
    for (let i = 0; i < 240; i++) { g.go(STEP, 0, 1); if (i > 40) for (const h of ["hand_l", "hand_r"]) reach.push(g.car.z - 2.3 - at(g.p, h).z); }
    expect(g.push.now!.v).toBeCloseTo(1.25, 1); expect(g.car.z).toBeGreaterThan(3.5); expect(Math.abs(g.car.x)).toBeLessThan(0.02);
    expect(Math.min(...reach)).toBeGreaterThan(-0.12); expect(Math.max(...reach)).toBeLessThan(0.22);
    const z = g.car.z; g.go(4); expect(g.car.z - z).toBeGreaterThan(0.5); expect(g.push.now!.v).toBe(0);
    g.taps.add("B"); g.go(0.1); expect(g.push.now).toBe(null); expect(g.held).toBe(false);
  }, 60000);
  it("from in front goes back; and turned by the stick's sideways", () => {
    const g = by(-1); g.on(); g.go(4, 0, -1); expect(g.car.z).toBeLessThan(-2); g.push.stop();
    const r = by(1); r.on(); r.go(6, 0.7, 0.7); expect(r.car.x).toBeGreaterThan(0.4); expect(r.car.yaw).toBeGreaterThan(0.15);
    const l = by(1); l.on(); l.go(6, -0.7, 0.7); expect(l.car.x).toBeLessThan(-0.4);
  }, 60000);
  it("stops against what's in its way, won't go up too steep a hill, and is let go of when he's out of breath", () => {
    const w = by(1, { wall: 3.4 }); w.on(); w.go(6, 0, 1); expect(w.car.z).toBeLessThan(1); expect(w.car.z).toBeGreaterThan(0.8); expect(Math.hypot(w.p.character.root.position.x, w.p.character.root.position.z - (w.car.z - 2.9))).toBeLessThan(0.15);
    const s = by(1, { slope: 0.28 }); s.on(); s.go(3, 0, 1); expect(s.car.z).toBeLessThan(0.05);
    const t = by(1, { breath: 12 }); t.on(); t.go(4, 0, 1); expect(t.push.now).toBe(null); expect(t.said).toContain("Out of breath");
  }, 60000);
  it("isn't offered to somebody facing away, or not yet stood there", () => {
    const g = by(1); g.go(0.4); expect(g.prompts.has("push")).toBe(false); g.go(1); expect(g.prompts.has("push")).toBe(true);
    const f = by(1); f.p.move.heading = Math.PI; f.go(1.5); expect(f.prompts.has("push")).toBe(false);
  });
});

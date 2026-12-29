import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Controls } from "../src/engine/core/Input";
import type { Player } from "../src/engine/player/Player";
import { Rest } from "../src/game/body/Rest";
import { actAssets, Bench, STEP } from "./helpers/bench";
import { seeded } from "./helpers/puppets";

/** Taking the weight off: down onto a seat from wherever he's stood, up again; a wall at his back, a rail under his hands; along a wall, his back to it. */
let b: Bench;
beforeAll(async () => { vi.spyOn(Math, "random").mockImplementation(seeded(4)); b = await Bench.make(await actAssets(["jump", "traversal", "ragdoll", "slide", "idle-relaxed", "interactions"])); }, 120000);
const at = (p: Player, n: string) => p.character.bone(n)!.getWorldPosition(new THREE.Vector3());

describe("sitting down", () => {
  it("from in front, from either side, and facing it: hips over the seat, knees out in front, feet down; and never a leap on the way", () => {
    const seat = { x: 0, y: 0, z: 0, yaw: 0 };
    for (const [x, z, h] of [[0, 0.9, 0], [0, 0.9, Math.PI], [0.9, 0.5, -Math.PI / 2], [-0.9, 0.5, Math.PI / 2], [0.7, 0.9, 2.5]] as const) {
      const p = b.start(x, z, h), was = new THREE.Vector3(), far: number[] = [];
      b.hold(0.4);
      expect(p.sitDown(seat), `${x}, ${z}`).toBe(true);
      was.copy(p.character.root.position);
      for (let t = 0; t < 4; t += STEP) { b.tick(); const q = p.character.root.position; far.push(q.distanceTo(was)); was.copy(q); }
      expect(Math.max(...far) / STEP, `${x}, ${z}: how fast he's moved`).toBeLessThan(3);
      expect(p.perch?.sat).toBe(true);
      const hips = at(p, "pelvis"), knee = at(p, "calf_l"), foot = at(p, "foot_l");
      expect(Math.hypot(hips.x, hips.z), `${x}, ${z}: hips`).toBeLessThan(0.16);
      expect(hips.y).toBeGreaterThan(0.38); expect(hips.y).toBeLessThan(0.72);
      expect(knee.z).toBeGreaterThan(hips.z + 0.25); expect(foot.y).toBeLessThan(0.2);
      p.standUp();
      for (let t = 0; t < 2.6; t += STEP) { b.tick(); }
      expect(p.perch).toBe(null); expect(at(p, "Head").y).toBeGreaterThan(1.45); expect(p.body.ground).toBe("ground");
    }
  }, 60000);
  it("on a cushion on the ground: his hips down on it, his legs folded, nothing under the floor; and on his feet again after, as he was", () => {
    const p = b.start(0, 0.9, 0), was = new Map<string, number>(), low = 0.2;
    b.hold(0.5);
    for (const n of ["pelvis", "thigh_l", "calf_r"]) was.set(n, p.character.bone(n)!.position.length());
    expect(p.sitDown({ x: 0, y: 0, z: 0, yaw: 0, low })).toBe(true);
    let last = at(p, "pelvis"), quick = 0;
    for (let t = 0; t < 5; t += STEP) { b.tick(); const q = at(p, "pelvis"); quick = Math.max(quick, q.distanceTo(last) / STEP); last = q; }
    expect(quick, "how fast his hips went").toBeLessThan(3.2);
    const hips = at(p, "pelvis"), k = p.character.scale;
    expect(hips.y).toBeGreaterThan(low + 0.06 * k); expect(hips.y).toBeLessThan(low + 0.16 * k);
    expect(Math.hypot(hips.x, hips.z)).toBeLessThan(0.2);
    for (const side of ["l", "r"]) {
      expect(at(p, `foot_${side}`).y, `ankle ${side}`).toBeGreaterThan(0.03); expect(at(p, `foot_${side}`).y).toBeLessThan(0.16); expect(at(p, `ball_${side}`).y).toBeGreaterThan(-0.01);
      expect(at(p, `calf_${side}`).y, `knee ${side}`).toBeLessThan(0.5); expect(Math.abs(at(p, `calf_${side}`).x)).toBeGreaterThan(0.2);
      expect(at(p, `hand_${side}`).y, `hand ${side}`).toBeGreaterThan(0.12);
    }
    expect(at(p, "Head").z).toBeLessThan(0.45); expect(at(p, "Head").y).toBeGreaterThan(0.75);
    p.standUp();
    for (let t = 0; t < 2.8; t += STEP) b.tick();
    expect(p.perch).toBe(null); expect(at(p, "Head").y).toBeGreaterThan(1.45);
    for (const [n, l] of was) if (n !== "pelvis") expect(p.character.bone(n)!.position.length()).toBeCloseTo(l, 4);
  }, 60000);
  it("at a bench by a table: up again, and back over it to where he can walk off, gently", () => {
    const p = b.start(0, -1, 0), back = 0.78;
    b.hold(0.4); expect(p.sitDown({ x: 0, y: 0, z: 0, yaw: 0, tight: true, back })).toBe(true);
    for (let t = 0; t < 4; t += STEP) b.tick();
    // (even pushed to go: he gets up first)
    p.standUp(true);
    const was = p.character.root.position.clone(); let quick = 0;
    for (let t = 0; t < 2.6; t += STEP) { b.tick(); const q = p.character.root.position; quick = Math.max(quick, q.distanceTo(was) / STEP); was.copy(q); }
    expect(p.perch).toBe(null); expect(quick).toBeLessThan(1.6);
    // (the bench's own half depth and his own, clear)
    expect(p.character.root.position.z).toBeLessThan(-0.5); expect(Math.abs(p.character.root.position.x)).toBeLessThan(0.1);
  }, 60000);
  it("on a mattress as deep as his folded legs, they lie on it", () => {
    const p = b.start(0, 0.9, 0), low = 0.21, legs = 0.16;
    b.hold(0.3); expect(p.sitDown({ x: 0, y: 0, z: 0, yaw: 0, low, legs })).toBe(true);
    for (let t = 0; t < 5; t += STEP) b.tick();
    for (const side of ["l", "r"]) { expect(at(p, `foot_${side}`).y).toBeGreaterThan(legs + 0.02); expect(at(p, `foot_${side}`).y).toBeLessThan(legs + 0.16); expect(Math.hypot(at(p, `foot_${side}`).x, at(p, `foot_${side}`).z)).toBeLessThan(0.5); }
  }, 60000);
  it("is one way of sitting for every seat: a camp's cushions and chairs, a street's and a room's, and never two asked at once", () => {
    for (const [out, camp] of [[true, true], [false, true], [true, false]] as const) {
      const p = b.start(0, 0.9, 0), up = new Map<string, { text: { en: string }; act: () => void }>(), place = { yours: false };
      b.hold(0.4);
      const rest = new Rest({
        input: { padHeld: () => false, keyHeld: () => false, padTapped: () => false, tapped: () => false, lastDevice: "keyboard" } as never, player: p, inside: () => [], cast: () => null,
        life: { freeSeat: () => (out ? { x: 0, z: 0, yaw: 0, place } : null) } as never, camp: () => (camp ? { x: 0.1, y: 0, z: 0, yaw: 0, low: 0.2, text: { en: "Sit by the fire", ar: "" } } : null),
        prompt: (k, q) => { if (q) up.set(k, q); else up.delete(k); },
      });
      rest.update(0.3, 0.3, { free: true, wary: false, indoors: false }, { moveX: 0, moveY: 0 } as Controls, { x: 0, z: 0 });
      expect([...up.keys()]).toEqual(["rest"]); expect(up.get("rest")!.text.en).toBe(camp && !out ? "Sit by the fire" : "Sit down");
      up.get("rest")!.act(); expect(p.perch).not.toBe(null); expect(up.size).toBe(0); expect(rest.resting).toBe(true);
    }
  });
  it("not in the air, or twice over; and knocked off it he's off it", () => {
    const p = b.start(0, 0.9), seat = { x: 0, y: 0, z: 0, yaw: 0 };
    b.hold(0.3);
    expect(p.sitDown(seat)).toBe(true); expect(p.sitDown(seat)).toBe(false);
    for (let t = 0; t < 3; t += STEP) b.tick();
    p.runDown(4, 0);
    expect(p.perch).toBe(null);
  });
});

describe("by a wall", () => {
  const none = (): Controls => ({ moveX: 0, moveY: 0, lookX: 0, lookY: 0, zoom: 0, aim: 0, jump: false, punch: false, crouch: false, sprint: false, dash: false } as unknown as Controls);
  /** a wall along x at z = 1 (its top `high`), that ends at x = 2 */
  function by(high: number, h: number) {
    const p = b.start(0, 0.4, h), taps = new Set<string>(), held = new Set<string>(), prompts = new Map<string, { act: () => void; text: { en: string } }>();
    const cast = (o: THREE.Vector3, d: THREE.Vector3, far: number) => { if (o.y > high || d.z <= 1e-6) return null; const t = (1 - o.z) / d.z; return t >= 0 && t <= far && o.x + d.x * t < 2 ? t : null; };
    const r = new Rest({
      input: { tapped: (k: string) => taps.has(k), keyHeld: (k: string) => held.has(k), padHeld: () => false, padTapped: () => false } as never, player: p, life: null, inside: () => [], cast,
      prompt: (k, q) => { if (q) prompts.set(k, q as never); else prompts.delete(k); },
    });
    const run = (secs: number, move = { x: 0, z: 0 }) => { for (let t = 0; t < secs; t += STEP) {
      const k = r.update(STEP, STEP, { free: true, wary: false, indoors: false }, none(), move); taps.clear();
      b.tick(k ? { x: k.x, z: k.z, aim: false, aimYaw: k.yaw, face: true } : move);
    } };
    return { p, r, run, taps, held, prompts };
  }
  it("stood facing one a moment, he's offered a lean: turned about, his shoulders to it, his feet out", () => {
    const s = by(3, 0);
    s.run(1.6);
    expect(s.prompts.get("rest")?.text.en).toBe("Lean on the wall");
    s.prompts.get("rest")!.act(); s.run(4);
    expect(s.p.propped?.kind).toBe("wall");
    const chest = at(s.p, "spine_03"), foot = at(s.p, "foot_l");
    expect(Math.abs(Math.abs(s.p.move.heading) - Math.PI)).toBeLessThan(0.3);
    expect(chest.z).toBeGreaterThan(foot.z + 0.04); expect(chest.z).toBeLessThan(0.95);
    s.run(0.8, { x: 0, z: -1 });
    expect(s.p.propped).toBe(null); expect(s.p.character.root.position.z).toBeLessThan(0.4);
  }, 30000);
  it("a rail he leans over, a hand on it either side", () => {
    const s = by(1.05, 0);
    s.run(1.6);
    expect(s.prompts.get("rest")?.text.en).toBe("Lean on the rail");
    s.prompts.get("rest")!.act(); s.run(4);
    expect(s.p.propped?.kind).toBe("rail");
    for (const h of ["l", "r"]) { const q = at(s.p, `hand_${h}`); expect(q.y, h).toBeGreaterThan(1); expect(q.y, h).toBeLessThan(1.25); expect(q.z, h).toBeGreaterThan(0.75); }
  }, 30000);
  it("a tap of the button and he keeps along it, back to it, to its end and no further; pulled off it, he's away", () => {
    const s = by(3, 0);
    s.run(0.3); s.held.add("KeyZ"); s.taps.add("KeyZ"); s.run(0.1); s.held.clear(); s.run(1);
    expect(s.r.cover?.high).toBe(true); expect(s.r.cover!.nz).toBeCloseTo(-1, 1);
    s.run(6, { x: 1, z: 0 });
    const q = s.p.character.root.position;
    expect(q.x).toBeGreaterThan(0.9); expect(q.x).toBeLessThan(2); expect(q.z).toBeGreaterThan(0.55); expect(q.z).toBeLessThan(0.8);
    expect(Math.abs(Math.abs(s.p.move.heading) - Math.PI)).toBeLessThan(0.35);
    s.run(0.8, { x: 0, z: -1 });
    expect(s.r.cover).toBe(null);
  }, 30000);
  it("behind a low one he's down out of sight", () => {
    const s = by(1.1, 0);
    s.run(0.3); s.held.add("KeyZ"); s.taps.add("KeyZ"); s.run(0.1); s.held.clear(); s.run(1.2);
    expect(s.r.cover?.high).toBe(false); expect(s.p.crouched).toBe(true);
    s.taps.add("KeyZ"); s.run(0.6);
    expect(s.r.cover).toBe(null); expect(s.p.crouched).toBe(false);
  }, 30000);
});

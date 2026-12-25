import { readFileSync } from "node:fs";
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import type { CharacterAssets } from "../src/engine/character/assets";
import { readUnrealPack } from "../src/engine/character/unrealPack";
import { Against } from "../src/engine/motion/Against";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Player, type MoveIntent } from "../src/engine/player/Player";
import { StaticProbe } from "../src/engine/vehicle/probe";
import { PLAYER, playerAssets } from "./helpers/character";

/**
 * The player on foot, with the clips and the physics the game has: what's on the ground stays where it is, a thigh
 * never spins about itself, nothing's under the floor or in the wall, whatever's asked and however fast the screen is.
 */
const STEP = 1 / 60, UP = new THREE.Vector3(0, 1, 0), WALL = 4;
let assets: CharacterAssets, world: PhysicsWorld, probe: StaticProbe;
beforeAll(async () => {
  assets = await playerAssets();
  for (const g of ["idle", "walk-neutral", "run-neutral", "sprint", "poses", "idle-relaxed"]) {
    const b = readFileSync(`public/assets/characters/ue/${g}.bin`);
    for (const c of await readUnrealPack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)) assets.clips.set(c.name, c);
  }
  world = await PhysicsWorld.create();
  world.addBox({ x: 200, y: 2, z: 200 }, { x: 0, y: -1, z: 0 }, { friction: 0.8 });
  world.addBox({ x: 8, y: 3, z: 0.4 }, { x: -30, y: 1.5, z: WALL + 0.2 });
  world.step(STEP);
  probe = new StaticProbe(world, true);
}, 60000);

/** `secs` of it: how the feet on the ground slide (m/s, the mean), the fastest a thigh turns about its own length (degrees a second), how deep a foot goes (m), the furthest a toe gets (z) */
function go(secs: number, fps: number, ask: (t: number) => Partial<MoveIntent>, x0 = 0) {
  let sd = 12345; const was = Math.random; Math.random = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const p = new Player(assets, world, PLAYER, new THREE.Vector3(x0, 0, 0), 0), c = p.character, dt = 1 / fps;
  p.sense = (from, dir, far) => { const d = probe.cast(from, dir, far); return d === null ? null : { point: from.clone().addScaledVector(dir, d), normal: Math.abs(dir.y) > 0.7 ? UP.clone() : dir.clone().negate(), distance: d }; };
  const at = (n: string) => new THREE.Vector3().setFromMatrixPosition(c.bone(n)!.matrixWorld);
  let acc = 0, slid = 0, n = 0, spin = 0, under = 0, toe = -9, rest = { a: 0, b: 0 }, steps = 0;
  const feet = ["l", "r"].map(s => ({ s, a: new THREE.Vector3(), b: new THREE.Vector3(), q: new THREE.Quaternion(), up: false }));
  for (let i = 0; i < (secs + 0.6) * fps; i++) {
    const t = i * dt - 0.6;
    p.control({ x: 0, z: 0, mode: "walk", jump: false, ...(t > 0 ? ask(t) : { ...ask(0), x: 0, z: 0 }) });
    for (acc += dt; acc >= STEP; acc -= STEP) { p.fixedStep(STEP); world.step(STEP); }
    p.frame(dt, acc / STEP, (x, z, y, down) => { const g = probe.groundY(x, y, z, down); return g === null ? null : { y: g, normal: UP }; });
    c.root.updateMatrixWorld(true);
    if (t < 0) { rest = { a: at("foot_l").y, b: at("ball_l").y }; }
    let best = Infinity;
    for (const f of feet) {
      const a = at(`foot_${f.s}`), b = at(`ball_${f.s}`), q = c.bone(`thigh_${f.s}`)!.quaternion;
      if (t > 0) {
        // (down in this picture and the last: at 20 a second a landing foot's still coming in for one)
        if (Math.max(a.y, f.a.y) - rest.a < 0.02) best = Math.min(best, Math.hypot(a.x - f.a.x, a.z - f.a.z) / dt);
        if (Math.max(b.y, f.b.y) - rest.b < 0.02) best = Math.min(best, Math.hypot(b.x - f.b.x, b.z - f.b.z) / dt);
        const d = f.q.clone().invert().multiply(q), w = Math.abs(2 * Math.atan2(d.y, d.w)) * 57.3;
        spin = Math.max(spin, Math.min(w, 360 - w) / dt);
        under = Math.max(under, rest.a - a.y, rest.b - b.y);
        if (b.y - rest.b > 0.05) f.up = true; else if (f.up && b.y - rest.b < 0.015) { f.up = false; steps++; }
      }
      toe = Math.max(toe, b.z);
      f.a.copy(a); f.b.copy(b); f.q.copy(q);
    }
    if (best < Infinity) { slid += best; n++; }
  }
  const end = c.root.position.clone();
  p.dispose?.();
  Math.random = was;
  return { slide: slid / Math.max(1, n), spin, under, toe, end, steps };
}
const ahead = (mode: MoveIntent["mode"]) => () => ({ x: 0, z: 1, mode });

describe("on foot", () => {
  it.each([20, 60, 165])("walking, at %i pictures a second: the foot on the ground stays there", fps => {
    const r = go(4, fps, ahead("walk"));
    expect(r.steps).toBeGreaterThan(5);
    // (0.13 before, at 60; at 20 most of what's left is a foot rolling from heel to toe between two pictures)
    expect(r.slide).toBeLessThan(fps === 20 ? 0.17 : 0.08);
    expect(r.under).toBeLessThan(0.02);
  }, 60000);

  it.each([20, 60])("stands on the ground from the first picture, at %i a second", fps => {
    const p = new Player(assets, world, PLAYER, new THREE.Vector3(0, 0, 0), 0), c = p.character, dt = 1 / fps, ball = new THREE.Vector3();
    p.control({ x: 0, z: 0, mode: "walk", jump: false });
    let low = 9, high = -9;
    for (let i = 0, acc = 0; i < fps; i++) {
      for (acc += dt; acc >= STEP; acc -= STEP) { p.fixedStep(STEP); world.step(STEP); }
      p.frame(dt, acc / STEP, (x, z, y, down) => { const g = probe.groundY(x, y, z, down); return g === null ? null : { y: g, normal: UP }; });
      c.root.updateMatrixWorld(true);
      // (the lower of the two: he may shift a foot as he settles)
      const y = Math.min(...["ball_l", "ball_r"].map(n => ball.setFromMatrixPosition(c.bone(n)!.matrixWorld).y));
      low = Math.min(low, y); high = Math.max(high, y);
    }
    p.dispose?.();
    // (it came up out of the ground from its hips at its feet, and then hung 35 cm over it for the first second)
    expect(low).toBeGreaterThan(0); expect(high).toBeLessThan(0.05);
  }, 60000);

  it("a sharp turn: no thigh spun about itself, and it isn't slid round", () => {
    const r = go(4.5, 60, t => (t < 2 ? { x: 0, z: 1, mode: "walk" } : { x: 1, z: 0, mode: "walk" }));
    expect(r.spin).toBeLessThan(900); // (2300 before)
    expect(r.slide).toBeLessThan(0.12); // (0.17)
  }, 60000);

  it("backwards and sideways, looking ahead", () => {
    const back = go(3, 60, t => ({ x: 0, z: t > 0 ? -1 : 0, mode: "walk", face: true, aimYaw: 0 })), side = go(3, 60, t => ({ x: t > 0 ? 1 : 0, z: 0, mode: "walk", face: true, aimYaw: 0 }));
    expect(back.end.z).toBeLessThan(-1.5); expect(side.end.x).toBeGreaterThan(1.5);
    expect(back.slide).toBeLessThan(0.07); expect(side.slide).toBeLessThan(0.11);
    expect(Math.max(back.spin, side.spin)).toBeLessThan(900);
  }, 60000);

  it("running in a circle, and flat out", () => {
    const round = go(5, 60, t => ({ x: Math.sin(t * 1.2), z: Math.cos(t * 1.2), mode: "sprint" })), fast = go(4, 60, ahead("dash"));
    expect(round.slide).toBeLessThan(0.3); expect(round.spin).toBeLessThan(900); // (0.96 and 3200)
    expect(fast.end.z).toBeGreaterThan(15);
    expect(fast.slide).toBeLessThan(0.45); // (0.56)
  }, 60000);

  it("up to a wall: stands at it, on the floor and out of it, not walking on the spot", () => {
    const r = go(6, 60, ahead("walk"), -30), so = go(4.5, 60, ahead("walk"), -30);
    expect(r.end.z).toBeGreaterThan(WALL - 0.7);
    expect(r.toe).toBeLessThan(WALL + 0.09); // (the ball of the foot, a shoe's toe short of its end)
    expect(r.under).toBeLessThan(0.045);
    expect(r.steps - so.steps).toBeLessThan(3);
  }, 60000);
});

describe("against something solid", () => {
  const met = (walls: { x: number; z: number; loose?: boolean }[], x: number, z: number) => { const a = new Against(); for (let i = 0; i < 5; i++) a.touched(walls, x, z, STEP); a.steer(x, z); return a; };
  it("square on stands, at an angle goes along it, in a corner stands, away from it is free", () => {
    const on = met([{ x: 0, z: -1 }], 0, 1.4);
    expect([on.x, on.z]).toEqual([0, 0]); expect(on.feelZ).toBeGreaterThan(0);
    const along = met([{ x: 0, z: -1 }], 1.2, 0.5);
    expect(along.z).toBeCloseTo(0); expect(along.x).toBeGreaterThan(0.9);
    const corner = met([{ x: 0, z: -1 }, { x: -1, z: 0 }], 1, 1);
    expect([corner.x, corner.z]).toEqual([0, 0]);
    const off = met([{ x: 0, z: -1 }], 0, -1.4);
    expect(off.z).toBe(-1.4);
    const ball = met([{ x: 0, z: -1, loose: true }], 0, 1.4);
    expect(ball.z).toBe(1.4);
  });
  it("is let go of a moment after it's left", () => {
    const a = met([{ x: 0, z: -1 }], 0, 1.4);
    for (let i = 0; i < 12; i++) a.touched([], 0, 1.4, STEP);
    a.steer(0, 1.4);
    expect(a.z).toBe(1.4);
  });
});

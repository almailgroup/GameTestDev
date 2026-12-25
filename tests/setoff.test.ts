import { readFileSync } from "node:fs";
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import type { CharacterAssets } from "../src/engine/character/assets";
import { readUnrealPack } from "../src/engine/character/unrealPack";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Player, type MoveIntent } from "../src/engine/player/Player";
import { StaticProbe } from "../src/engine/vehicle/probe";
import { PLAYER, playerAssets } from "./helpers/character";

/**
 * Standing about, and setting off from it: nothing moves all at once. Looked at every frame, at 60 and 120 pictures
 * a second (a jump of one frame is twice as fast at 120, and a look every twentieth of a second never sees it).
 */
const STEP = 1 / 60, UP = new THREE.Vector3(0, 1, 0), DEG = 180 / Math.PI;
let assets: CharacterAssets, world: PhysicsWorld, probe: StaticProbe;
beforeAll(async () => {
  assets = await playerAssets();
  for (const g of ["idle", "walk-neutral", "run-neutral", "sprint", "poses", "idle-relaxed"]) {
    const b = readFileSync(`public/assets/characters/ue/${g}.bin`);
    for (const c of await readUnrealPack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)) assets.clips.set(c.name, c);
  }
  world = await PhysicsWorld.create();
  world.addBox({ x: 400, y: 2, z: 400 }, { x: 0, y: -1, z: 0 }, { friction: 0.8 });
  world.step(STEP);
  probe = new StaticProbe(world, true);
}, 60000);

interface Seen {
  /** the most the upper arms', the head's and the chest's turning changed between two frames (degrees a second, per sixtieth) */
  arm: number; head: number; chest: number;
  /** and the head's in a fidget, a clip of its own */
  fidget: number;
  /** the furthest the hips moved against the body in a sixtieth (m) */
  hip: number;
  /** the furthest the ball of a foot went over the ground while that foot stood on it, in the half second after `from` (m) */
  swivel: number;
  /** seconds from `from` to the first clip that isn't a standing one */
  late: number;
}
/** `secs` of the player doing what `ask` says, at `fps`; what's seen is counted from `from` seconds on. */
function go(fps: number, secs: number, from: number, ask: (t: number) => Partial<MoveIntent>): Seen {
  let sd = 4321; Math.random = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const p = new Player(assets, world, PLAYER, new THREE.Vector3(0, 0, 0), 0), c = p.character, dt = 1 / fps, k60 = STEP / dt;
  p.sense = (o, dir, far) => { const d = probe.cast(o, dir, far); return d === null ? null : { point: o.clone().addScaledVector(dir, d), normal: Math.abs(dir.y) > 0.7 ? UP.clone() : dir.clone().negate(), distance: d }; };
  const feet = (p as unknown as { ik: { standing(i: number): boolean } }).ik;
  const r: Seen = { arm: 0, head: 0, chest: 0, fidget: 0, hip: 0, swivel: 0, late: Infinity };
  const bones = ["upperarm_l", "upperarm_r", "Head", "spine_03"].map(n => ({ b: c.bone(n)!, q: new THREE.Quaternion(), w: new THREE.Vector3(), n: 0 }));
  const balls = ["ball_l", "ball_r"].map(n => ({ b: c.bone(n)!, at: new THREE.Vector3(), went: 0, on: false }));
  const hips = c.bone("pelvis")!, hipWas = new THREE.Vector3(), hip = new THREE.Vector3(), q = new THREE.Quaternion(), rq = new THREE.Quaternion(), w = new THREE.Vector3(), v = new THREE.Vector3();
  let acc = 0, n = 0;
  for (let t = 0; t < secs; t += dt, n++) {
    p.control({ x: 0, z: 0, mode: "walk", jump: false, ...ask(t + dt) });
    acc += dt;
    while (acc >= STEP - 1e-9) { acc -= STEP; p.fixedStep(STEP); world.step(STEP); }
    p.frame(dt, Math.max(0, acc) / STEP, (x, z, y, down) => { const g = probe.groundY(x, y, z, down); return g === null ? null : { y: g, normal: UP }; });
    c.root.updateMatrixWorld(true);
    const count = t >= from - 1e-9;
    if (count && r.late === Infinity && !/Stand_Idle/.test(c.playing)) r.late = t - from;
    c.root.getWorldQuaternion(rq).invert();
    bones.forEach((o, i) => {
      o.b.getWorldQuaternion(q).premultiply(rq);
      if (o.n > 0) {
        const d = q.clone().multiply(o.q.clone().invert()); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
        const sn = Math.hypot(d.x, d.y, d.z);
        w.set(d.x, d.y, d.z).multiplyScalar(sn < 1e-9 ? 0 : 2 * Math.atan2(sn, d.w) / sn / dt * DEG);
        if (o.n > 1 && count) { const a = w.distanceTo(o.w) * k60; if (i < 2) r.arm = Math.max(r.arm, a); else if (i === 2) { if (/Break/.test(c.playing)) r.fidget = Math.max(r.fidget, a); else r.head = Math.max(r.head, a); } else r.chest = Math.max(r.chest, a); }
        o.w.copy(w);
      }
      o.q.copy(q); o.n++;
    });
    hip.setFromMatrixPosition(hips.matrixWorld).sub(c.root.position);
    if (n > 0 && count) r.hip = Math.max(r.hip, hip.distanceTo(hipWas) * k60);
    hipWas.copy(hip);
    balls.forEach((o, i) => {
      v.setFromMatrixPosition(o.b.matrixWorld);
      const on = feet.standing(i);
      if (on && o.on && count && t < from + 0.5) { o.went += Math.hypot(v.x - o.at.x, v.z - o.at.z); r.swivel = Math.max(r.swivel, o.went); }
      o.at.copy(v); o.on = on;
    });
  }
  p.dispose();
  return r;
}

describe("standing, and setting off", () => {
  for (const fps of [60, 120]) {
    it(`sets off at a walk with no snap of the arms, no foot swivelled where it stands, and no waiting (${fps} a second)`, () => {
      const r = go(fps, 5, 3, t => (t > 3 ? { z: 1, mode: "walk" } : {}));
      // (the arms began at 440 degrees a second in one frame, 925 at 120 pictures a second; a walk start's own is about 110)
      expect(r.arm).toBeLessThan(200);
      expect(r.head).toBeLessThan(120);
      // (the balls of both feet went 5 to 6 cm round on the ground as the stance let go)
      expect(r.swivel).toBeLessThan(0.02);
      // (and the start came a tenth of a second late)
      expect(r.late).toBeLessThan(0.04);
    });
    it(`stands for forty seconds without a start in the hips, the chest or the arms (${fps} a second)`, () => {
      const r = go(fps, 40, 2, () => ({}));
      // (the hips went 0.9 cm in one frame, 1.8 at 120, as the weight changed legs; easing over they do 0.64 at most)
      expect(r.hip).toBeLessThan(0.0075);
      expect(r.chest).toBeLessThan(30);
      // (60 with the hips' start. What's left, 35 in one frame of the idle itself, was there before the stance was)
      expect(r.head).toBeLessThan(45);
      // (one of the fidgets has him look quickly over his shoulder: 62, as it was filmed, up and down over a tenth of a second)
      expect(r.fidget).toBeLessThan(70);
      expect(r.arm).toBeLessThan(150);
    });
  }

  it("turns on the spot without a foot let go and caught again", () => {
    const r = go(60, 5, 3, t => (t > 3 && t < 3.25 ? { z: -1, mode: "walk" } : {}));
    expect(r.arm).toBeLessThan(200);
    expect(r.hip).toBeLessThan(0.02);
  });
});

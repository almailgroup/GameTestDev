import { readFileSync } from "node:fs";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { beforeAll, describe, expect, it } from "vitest";
import type { CharacterAssets } from "../src/engine/character/assets";
import { PeopleKit } from "../src/engine/character/people/kit";
import { playerBody } from "../src/engine/character/people/player";
import { standKit } from "../src/engine/character/people/stand";
import { readUnrealPack } from "../src/engine/character/unrealPack";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Player, type MoveIntent } from "../src/engine/player/Player";
import { StaticProbe } from "../src/engine/vehicle/probe";
import { playerAssets } from "./helpers/character";

/**
 * Knees at a run: none spun about its leg in a frame, none bent backwards. Each leg is looked at every frame: which
 * way its knee points round the line from hip to ankle, how fast the thigh turns about its own length, and how fast
 * the knee's bending changes. The body is the game's own player, robe, own way of walking and all: the plain test
 * body, with no way of walking of its own, has its legs solved less and showed none of this.
 */
const STEP = 1 / 60, UP = new THREE.Vector3(0, 1, 0), DEG = 180 / Math.PI;
let assets: CharacterAssets, world: PhysicsWorld, probe: StaticProbe;
beforeAll(async () => {
  await MeshoptDecoder.ready;
  const buf = (f: string) => { const b = readFileSync(`public/assets/characters/${f}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
  const base = await playerAssets(), blank = new THREE.Texture();
  for (const g of ["idle", "walk-neutral", "run-neutral", "sprint", "poses", "idle-relaxed"]) for (const c of await readUnrealPack(buf(`ue/${g}.bin`))) base.clips.set(c.name, c);
  const kit = PeopleKit.read(buf("people/people.bin"), { colour: blank, normal: blank, mask: blank } as never);
  assets = { ...base, people: { kit, finest: 0, m: standKit(kit, "m", base.bodies.male.scene), f: standKit(kit, "f", base.bodies.male.scene) } } as unknown as CharacterAssets;
  world = await PhysicsWorld.create();
  world.addBox({ x: 400, y: 2, z: 400 }, { x: 0, y: -1, z: 0 }, { friction: 0.8 });
  world.step(STEP);
  probe = new StaticProbe(world, true);
}, 60000);

interface Seen {
  /** the fastest a knee's pointing went round its leg, and a thigh turned about its own length (degrees a second) */
  spin: number; twist: number;
  /** the most a knee's bending speed changed in a frame (degrees a second, a second) */
  jerk: number;
  /** the furthest a knee was bent backwards (degrees) */
  back: number;
}
function go(secs: number, ask: (t: number) => Partial<MoveIntent>): Seen {
  let sd = 2468; Math.random = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const p = new Player(assets, world, playerBody("dishdasha", 1459, true), new THREE.Vector3(0, 0, 0), 0), c = p.character, dt = STEP;
  p.sense = (o, dir, far) => { const d = probe.cast(o, dir, far); return d === null ? null : { point: o.clone().addScaledVector(dir, d), normal: Math.abs(dir.y) > 0.7 ? UP.clone() : dir.clone().negate(), distance: d }; };
  const at = (n: string, v: THREE.Vector3) => v.setFromMatrixPosition(c.bone(n)!.matrixWorld);
  const r: Seen = { spin: 0, twist: 0, jerk: 0, back: 0 };
  const legs = ["l", "r"].map(s => ({ s, round: NaN, q: new THREE.Quaternion(), ang: NaN, rate: NaN, n: 0 }));
  const hip = new THREE.Vector3(), knee = new THREE.Vector3(), foot = new THREE.Vector3(), other = new THREE.Vector3(), fwd = new THREE.Vector3(), ax = new THREE.Vector3(), pole = new THREE.Vector3(), ref = new THREE.Vector3(), x = new THREE.Vector3(), turn = new THREE.Quaternion();
  for (let t = 0; t < secs; t += dt) {
    p.control({ x: 0, z: 0, mode: "walk", jump: false, ...ask(t + dt) });
    p.fixedStep(STEP); world.step(STEP);
    p.frame(dt, 1, (gx, gz, gy, down) => { const g = probe.groundY(gx, gy, gz, down); return g === null ? null : { y: g, normal: UP }; });
    c.root.updateMatrixWorld(true);
    fwd.subVectors(at("thigh_l", hip), at("thigh_r", other)).setY(0).normalize().cross(UP);
    for (const leg of legs) {
      at(`thigh_${leg.s}`, hip); at(`calf_${leg.s}`, knee); at(`foot_${leg.s}`, foot);
      const ang = x.subVectors(hip, knee).angleTo(pole.subVectors(foot, knee)) * DEG;
      ax.subVectors(foot, hip); const len = ax.length(); ax.divideScalar(len);
      pole.subVectors(knee, hip).addScaledVector(ax, -pole.subVectors(knee, hip).dot(ax));
      ref.copy(fwd).addScaledVector(ax, -fwd.dot(ax));
      const q = c.bone(`thigh_${leg.s}`)!.quaternion, count = t > 1.5;
      if (pole.length() > 0.035 * len && ref.lengthSq() > 0.05) {
        const round = Math.atan2(x.crossVectors(ref, pole).dot(ax), ref.dot(pole)) * DEG;
        if (count && Math.abs(round) > 100) r.back = Math.max(r.back, 180 - ang);
        if (count && !Number.isNaN(leg.round)) { let d = Math.abs(round - leg.round); if (d > 180) d = 360 - d; r.spin = Math.max(r.spin, d / dt); }
        leg.round = round;
      } else leg.round = NaN;
      if (leg.n > 0) {
        turn.copy(leg.q).invert().multiply(q);
        if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
        if (count) r.twist = Math.max(r.twist, Math.abs(2 * Math.atan2(turn.y, turn.w)) * DEG / dt);
        const rate = (ang - leg.ang) / dt;
        if (count && leg.n > 1) r.jerk = Math.max(r.jerk, Math.abs(rate - leg.rate) / dt);
        leg.rate = rate;
      }
      leg.q.copy(q); leg.ang = ang; leg.n++;
    }
  }
  p.dispose();
  return r;
}

describe("knees at a run", () => {
  it("sprints without a folded knee spun round as it comes through", () => {
    const r = go(6, t => (t > 1 ? { z: 1, mode: "dash" } : {}));
    if (process.env.SHOW) console.log("KNEES sprint", JSON.stringify(r));
    // (1726 degrees a second: 28 degrees in one frame, every stride. Before this round of work, 1000)
    expect(r.spin).toBeLessThan(1250);
    // (122 thousand, with a foot put up two centimetres in the frame before it landed; before this round, 81)
    expect(r.jerk).toBeLessThan(110000);
    expect(r.back).toBeLessThan(5);
  });

  it("jogs without a thigh twisted about itself", () => {
    const r = go(6, t => (t > 1 ? { z: 1, mode: "sprint" } : {}));
    if (process.env.SHOW) console.log("KNEES jog", JSON.stringify(r));
    // (356 degrees a second, and 83 thousand; before this round of work 325 and 60)
    expect(r.twist).toBeLessThan(330);
    expect(r.jerk).toBeLessThan(72000);
    expect(r.back).toBeLessThan(5);
  });

  it("turns a right angle at a run, at three points in the stride, without a knee bent backwards or a thigh spun", () => {
    let twist = 0, back = 0;
    for (const at of [3, 3.1, 3.2]) {
      const r = go(5.5, t => (t > 1 ? (t < at ? { z: 1, mode: "sprint" } : { x: 1, mode: "sprint" }) : {}));
      if (process.env.SHOW) console.log("KNEES turn", at, JSON.stringify(r));
      twist = Math.max(twist, r.twist); back = Math.max(back, r.back);
    }
    // (770, 970 and 1040 degrees a second; before this round of work 2100, 890 and 2700. Asked a tenth of a second
    // later still, a second turning clip two seconds on has a thigh go round at 2300, as it did before: not held to here)
    expect(twist).toBeLessThan(850);
    expect(back).toBeLessThan(5);
  });
});

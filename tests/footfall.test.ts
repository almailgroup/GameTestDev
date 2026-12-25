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
 * A foot on the ground stays where it is. Each foot is looked at every frame, heel and toes apart: whichever end is
 * within a centimetre and a half of the lowest it gets is on the ground, and how fast it goes over the ground then is
 * what it slides (both ends down, the slower of the two: the other may be rolling over it). The body is the game's
 * own player, robe, own way of walking and all.
 */
const STEP = 1 / 60, UP = new THREE.Vector3(0, 1, 0);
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

// (m/s. A walk: 0.21 before this round of work, 0.13 as it was handed over, 0.04 now. The circle: 0.25, 0.22, 0.065.
// The stop: 0.033, 0.047, 0.025)
const WALK = 0.07, CIRCLE = 0.1, STOP = 0.03;
/** how fast (m/s, a mean over the frames it's down) a foot goes over the ground while it's on it, from `from` seconds in */
function slide(secs: number, from: number, ask: (t: number) => Partial<MoveIntent>): number {
  let sd = 2468; Math.random = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const p = new Player(assets, world, playerBody("dishdasha", 1459, true), new THREE.Vector3(0, 0, 0), 0), c = p.character, dt = STEP;
  p.sense = (o, dir, far) => { const d = probe.cast(o, dir, far); return d === null ? null : { point: o.clone().addScaledVector(dir, d), normal: Math.abs(dir.y) > 0.7 ? UP.clone() : dir.clone().negate(), distance: d }; };
  const ends = ["ball_l", "foot_l", "ball_r", "foot_r"].map(n => ({ bone: c.bone(n)!, was: new THREE.Vector3(), y: [] as number[], v: [] as number[] })), now = new THREE.Vector3();
  for (let t = 0; t < secs; t += dt) {
    p.control({ x: 0, z: 0, mode: "walk", jump: false, ...ask(t + dt) });
    p.fixedStep(STEP); world.step(STEP);
    p.frame(dt, 1, (gx, gz, gy, down) => { const g = probe.groundY(gx, gy, gz, down); return g === null ? null : { y: g, normal: UP }; });
    c.root.updateMatrixWorld(true);
    for (const e of ends) {
      now.setFromMatrixPosition(e.bone.matrixWorld);
      if (t >= from) { e.y.push(now.y); e.v.push(Math.hypot(now.x - e.was.x, now.z - e.was.z) / dt); }
      e.was.copy(now);
    }
  }
  p.dispose();
  let sum = 0, n = 0;
  for (let f = 0; f < 2; f++) {
    const b = ends[2 * f]!, a = ends[2 * f + 1]!, lb = Math.min(...b.y), la = Math.min(...a.y);
    for (let i = 0; i < b.y.length; i++) {
      const bd = b.y[i]! - lb < 0.015, ad = a.y[i]! - la < 0.015;
      if (!bd && !ad) continue;
      sum += bd && ad ? Math.min(b.v[i]!, a.v[i]!) : bd ? b.v[i]! : a.v[i]!; n++;
    }
  }
  return n ? sum / n : 0;
}

describe("feet on the ground", () => {
  it("walks without a heel skimmed in along the ground before it's stopped", () => {
    const v = slide(6, 1.5, t => (t > 1 ? { z: 1 } : {}));
    if (process.env.SHOW) console.log("FOOTFALL walk", v.toFixed(3));
    expect(v).toBeLessThan(WALK);
  });

  it("walks round in a circle without a foot turned round with the body where it stands", () => {
    const v = slide(8, 1.5, t => (t > 1 ? { x: Math.sin(t * 1.2), z: Math.cos(t * 1.2) } : {}));
    if (process.env.SHOW) console.log("FOOTFALL circle", v.toFixed(3));
    expect(v).toBeLessThan(CIRCLE);
  });

  it("stops from a jog without a foot swivelled where it lies as the body comes to stand", () => {
    const v = slide(6, 3.9, t => (t > 1 && t < 3.5 ? { z: 1, mode: "sprint" } : {}));
    if (process.env.SHOW) console.log("FOOTFALL stop", v.toFixed(3));
    expect(v).toBeLessThan(STOP);
  });
});

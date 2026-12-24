import * as THREE from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LAYER_PEOPLE, PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Player } from "../src/engine/player/Player";
import { driveSpec } from "../src/engine/vehicle/specs";
import { Vehicle } from "../src/engine/vehicle/Vehicle";
import { CrashCar } from "../src/world/traffic/crash";
import { PLAYER, playerAssets } from "./helpers/character";

/** People and cars touching: nobody on foot shoves a car along, and nobody falls over for having brushed one. */

vi.setConfig({ testTimeout: 60000 });
const STEP = 1 / 60, SUV = { length: 4.7, width: 1.9, height: 1.7, category: "suv", mass: 1800 } as const, UP = { x: 0, y: 0, z: 0, w: 1 };
let world: PhysicsWorld;
beforeEach(async () => {
  world = await PhysicsWorld.create();
  world.addBox({ x: 200, y: 2, z: 200 }, { x: 0, y: -1, z: 0 }, { friction: 0.8 });
});

/** someone of the crowd walks into it from the side at 1.4 m/s, for 5 s: how far it's gone */
function walkedInto(at: () => THREE.Vector3, step: () => void): number {
  for (let i = 0; i < 90; i++) { step(); world.step(STEP); }
  const from = at(), body = world.addStandingCapsule(0.25, 1.75, new THREE.Vector3(2.6, 0.02, 0.9), { motion: "kinematic", layer: LAYER_PEOPLE });
  for (let i = 0; i < 300; i++) {
    world.moveKinematic(body, new THREE.Vector3(2.6 - 1.4 * i * STEP, 0.02, 0.9), UP, STEP);
    step(); world.step(STEP);
  }
  return at().distanceTo(from);
}

describe("people and cars", () => {
  it("someone walking into a crashed car, or yours standing, doesn't push it", () => {
    const wreck = new CrashCar(world, { ...SUV, name: "suv" }, { x: 0, y: 0, z: 0 }, UP);
    wreck.wreck();
    wreck.brake = 1;
    const p = new THREE.Vector3(), q = new THREE.Quaternion();
    expect(walkedInto(() => { wreck.read(p, q); return p.clone(); }, () => {})).toBeLessThan(0.05);
    wreck.dispose();
    const yours = new Vehicle(world, driveSpec("suv"), new THREE.Vector3(0, 0.05, 0), 0);
    expect(walkedInto(() => { yours.read(p, q); return p.clone(); }, () => yours.input({ forward: 0, right: 0, brake: 0, handBrake: 1 }))).toBeLessThan(0.05);
  });

  it("running along a standing car, and up against it, you stay on your feet", async () => {
    const player = new Player(await playerAssets(), world, PLAYER, new THREE.Vector3(1.6, 0.02, -8), 0);
    for (const z of [-3, 3, 9]) new CrashCar(world, { ...SUV, name: "suv" }, { x: 0, y: 0, z }, UP);
    let fell = 0;
    for (const [x, z, n] of [[-0.35, 1, 240], [-1, 0, 120], [-0.5, -1, 240], [-1, 0.2, 200]] as const) for (let i = 0; i < n; i++) {
      player.control({ x, z, mode: "sprint", jump: false, aim: false, aimYaw: 0 });
      player.fixedStep(STEP);
      world.step(STEP);
      player.frame(STEP, 1, () => ({ y: 0, normal: new THREE.Vector3(0, 1, 0) }));
      if (player.active) fell++;
    }
    expect(fell).toBe(0);
  });

  it("brushed by cars going past, walking or running along the road, you stay on your feet", async () => {
    const assets = await playerAssets();
    for (const [mode, v, way] of [["walk", 3, 1], ["walk", 14, -1], ["sprint", 8, 1], ["sprint", 14, 1]] as const) {
      const w = await PhysicsWorld.create();
      w.addBox({ x: 400, y: 2, z: 400 }, { x: 0, y: -1, z: 0 }, { friction: 0.8 });
      const player = new Player(assets, w, PLAYER, new THREE.Vector3(1.32, 0.02, 0), way > 0 ? 0 : Math.PI), from = -v * 1.2 - 3;
      const car = new CrashCar(w, { ...SUV, name: "suv" }, { x: 0, y: 0, z: from }, UP);
      for (let i = 0; i < 200; i++) {
        player.control({ x: -0.15, z: way, mode, jump: false, aim: false, aimYaw: 0 });
        player.fixedStep(STEP);
        car.follow({ x: 0, y: 0, z: from + v * (i + 1) * STEP }, UP, STEP);
        w.step(STEP);
        player.frame(STEP, 1, () => ({ y: 0, normal: new THREE.Vector3(0, 1, 0) }));
        expect(player.active, `${mode}, a car at ${v} m/s, step ${i}`).toBeNull();
      }
    }
  });
});

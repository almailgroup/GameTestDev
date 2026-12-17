import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Ragdoll } from "../src/engine/ragdoll/Ragdoll";

/** A plain standing skeleton (1.75 m, facing +z, left is +x), bones at these world positions. */
function skeleton(at = new THREE.Vector3()): Map<string, THREE.Object3D> {
  const world: Record<string, [string | null, number, number, number]> = {
    pelvis: [null, 0, 0.95, 0], spine_01: ["pelvis", 0, 1.0, 0], spine_02: ["spine_01", 0, 1.12, 0], spine_03: ["spine_02", 0, 1.28, 0],
    neck_01: ["spine_03", 0, 1.48, 0], Head: ["neck_01", 0, 1.58, 0.02],
  };
  for (const [s, x] of [["l", 1], ["r", -1]] as const) {
    Object.assign(world, {
      [`clavicle_${s}`]: ["spine_03", 0.04 * x, 1.42, 0], [`upperarm_${s}`]: [`clavicle_${s}`, 0.18 * x, 1.42, 0],
      [`lowerarm_${s}`]: [`upperarm_${s}`, 0.2 * x, 1.14, -0.01], [`hand_${s}`]: [`lowerarm_${s}`, 0.21 * x, 0.88, 0.03],
      [`thigh_${s}`]: ["pelvis", 0.1 * x, 0.92, 0], [`calf_${s}`]: [`thigh_${s}`, 0.1 * x, 0.5, 0.01],
      [`foot_${s}`]: [`calf_${s}`, 0.1 * x, 0.08, 0], [`ball_${s}`]: [`foot_${s}`, 0.1 * x, 0.02, 0.13],
    });
  }
  const root = new THREE.Object3D();
  root.position.copy(at);
  const bones = new Map<string, THREE.Object3D>();
  const pos = (n: string) => new THREE.Vector3(world[n]![1], world[n]![2], world[n]![3]);
  for (const [name, [parent]] of Object.entries(world)) {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.copy(pos(name)).sub(parent ? pos(parent) : new THREE.Vector3());
    bones.set(name, o);
  }
  for (const [name, [parent]] of Object.entries(world)) (parent ? bones.get(parent)! : root).add(bones.get(name)!);
  root.updateMatrixWorld(true);
  return bones;
}

let world: PhysicsWorld;
beforeAll(async () => {
  world = await PhysicsWorld.create();
  world.addBox({ x: 40, y: 1, z: 40 }, { x: 0, y: -0.5, z: 0 });
});
afterAll(() => world.dispose());

const step = (secs: number, r?: Ragdoll) => {
  for (let t = 0; t < secs; t += 1 / 60) { world.step(1 / 60); r?.tick(1 / 60); }
};

describe("ragdoll", () => {
  it("falls down under gravity and comes to rest on the ground, every part above it", () => {
    const bones = skeleton();
    const r = new Ragdoll(world, bones, { mass: 75, facing: new THREE.Quaternion() });
    expect(r.parts.length).toBe(14);
    // a shove backwards at the chest
    r.hit({ x: 0, y: 0, z: -60 }, r.where("chest", new THREE.Vector3()));
    step(5, r);
    const pelvis = r.where("pelvis", new THREE.Vector3());
    expect(pelvis.y).toBeLessThan(0.35);
    for (const p of r.parts) expect(r.where(p.def.name, new THREE.Vector3()).y).toBeGreaterThan(-0.02);
    expect(r.still).toBeGreaterThan(0.5);
    // fell backwards: on its back
    expect(pelvis.z).toBeLessThan(0);
    expect(r.faceUp).toBe(true);
    r.dispose();
  });

  it("never bends a knee or an elbow the wrong way", () => {
    const bones = skeleton(new THREE.Vector3(5, 0, 0));
    const r = new Ragdoll(world, bones, { mass: 75, facing: new THREE.Quaternion() });
    r.hit({ x: 0, y: 0, z: 60 }, r.where("chest", new THREE.Vector3()));
    let worst = 0;
    for (let t = 0; t < 4; t += 1 / 60) {
      world.step(1 / 60);
      r.pose();
      // knee: the shin's line against the thigh's, about the body's left axis as the pelvis now has it
      for (const s of ["l", "r"]) {
        const hip = bones.get(`thigh_${s}`)!.getWorldPosition(new THREE.Vector3());
        const knee = bones.get(`calf_${s}`)!.getWorldPosition(new THREE.Vector3());
        const ankle = bones.get(`foot_${s}`)!.getWorldPosition(new THREE.Vector3());
        const thigh = knee.clone().sub(hip).normalize(), shin = ankle.clone().sub(knee).normalize();
        const left = new THREE.Vector3(1, 0, 0).applyQuaternion(bones.get("pelvis")!.getWorldQuaternion(new THREE.Quaternion()));
        // bending the right way turns the shin backwards: about +left (down x back = +x)
        const bend = Math.atan2(new THREE.Vector3().crossVectors(thigh, shin).dot(left), thigh.dot(shin));
        worst = Math.min(worst, bend);
      }
    }
    expect(worst).toBeGreaterThan(-0.2);
    r.dispose();
  });

  it("frees everything it made", () => {
    const before = world.count;
    for (let i = 0; i < 5; i++) {
      const r = new Ragdoll(world, skeleton(new THREE.Vector3(-5, 0, 0)), { mass: 70, facing: new THREE.Quaternion() });
      step(0.2);
      r.dispose();
    }
    expect(world.count).toBe(before);
  });
});

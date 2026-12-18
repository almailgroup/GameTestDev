import * as THREE from "three";

/** A plain standing skeleton (1.75 m, facing +z, left is +x), bones at these world positions. */
export function skeleton(at = new THREE.Vector3()): Map<string, THREE.Object3D> {
  const world: Record<string, [string | null, number, number, number]> = {
    pelvis: [null, 0, 0.95, 0], spine_01: ["pelvis", 0, 1.0, 0], spine_02: ["spine_01", 0, 1.12, 0], spine_03: ["spine_02", 0, 1.28, 0],
    neck_01: ["spine_03", 0, 1.48, 0], Head: ["neck_01", 0, 1.58, 0.02],
  };
  for (const [s, x] of [["l", 1], ["r", -1]] as const) {
    Object.assign(world, {
      [`clavicle_${s}`]: ["spine_03", 0.04 * x, 1.42, 0], [`upperarm_${s}`]: [`clavicle_${s}`, 0.18 * x, 1.42, 0],
      [`lowerarm_${s}`]: [`upperarm_${s}`, 0.2 * x, 1.14, -0.01], [`hand_${s}`]: [`lowerarm_${s}`, 0.21 * x, 0.88, 0.03], [`middle_01_${s}`]: [`hand_${s}`, 0.215 * x, 0.79, 0.035],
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

import * as THREE from "three";

/**
 * The body shapes every person blends between: "heavy", "thin" and "muscular". The base models
 * have none, so they're made here once per body: each point of the skin moves out (or in) along the
 * surface, by an amount that depends on which bones it follows. A point on the belly follows the
 * lower spine, so it moves a lot for "heavy"; one on the hand moves not at all.
 */

export const SHAPES = ["heavy", "thin", "muscle"] as const;
export type Shape = (typeof SHAPES)[number];

/** How far (metres) each bone's skin moves for each shape. Bones not listed don't move. */
const AMOUNT: Record<Shape, Record<string, number>> = {
  heavy: {
    pelvis: 0.05, spine_01: 0.07, spine_02: 0.05, spine_03: 0.03, neck_01: 0.016, Head: 0.006,
    clavicle: 0.015, upperarm: 0.026, lowerarm: 0.013, thigh: 0.038, calf: 0.016,
  },
  thin: {
    pelvis: -0.014, spine_01: -0.022, spine_02: -0.016, spine_03: -0.01, neck_01: -0.004,
    upperarm: -0.008, lowerarm: -0.004, thigh: -0.013, calf: -0.006,
  },
  muscle: {
    pelvis: 0.004, spine_02: 0.012, spine_03: 0.022, neck_01: 0.01, clavicle: 0.018,
    upperarm: 0.022, lowerarm: 0.013, thigh: 0.02, calf: 0.013,
  },
};

/** "upperarm_l" -> "upperarm" */
const kind = (bone: string) => bone.replace(/_(l|r)$/, "");

/**
 * Where on the body the extra goes: the belly sticks out at the front, the seat at the back, and
 * the chest at the front for muscle.
 */
function bias(shape: Shape, bone: string, front: number): number {
  const k = kind(bone);
  if (shape === "heavy" && (k === "spine_01" || k === "spine_02")) return 1 + 1.3 * Math.max(0, front) - 0.4 * Math.max(0, -front);
  if (shape === "heavy" && k === "pelvis") return 1 + 0.5 * Math.max(0, -front);
  if (shape === "muscle" && k === "spine_03") return 1 + 0.8 * Math.max(0, front);
  return 1;
}

/**
 * Add the three body shapes to a skinned mesh's geometry (once; every person with this body shares
 * the geometry and only sets how much of each shape they have).
 */
export function addBodyShapes(mesh: THREE.SkinnedMesh): void {
  const g = mesh.geometry;
  if (g.morphAttributes.position?.length) return;
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  const nrm = g.getAttribute("normal") as THREE.BufferAttribute;
  const idx = g.getAttribute("skinIndex") as THREE.BufferAttribute;
  const wgt = g.getAttribute("skinWeight") as THREE.BufferAttribute;
  const names = mesh.skeleton.bones.map(b => b.name);

  // Points at the same place (where the mesh is split) must move the same way, or the skin tears:
  // use one normal per place, the average of its copies.
  const key = (i: number) => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  const sum = new Map<string, THREE.Vector3>();
  for (let i = 0; i < pos.count; i++) {
    const k = key(i);
    const n = sum.get(k) ?? new THREE.Vector3();
    n.x += nrm.getX(i); n.y += nrm.getY(i); n.z += nrm.getZ(i);
    sum.set(k, n);
  }
  for (const n of sum.values()) n.normalize();

  g.morphAttributes.position = SHAPES.map(shape => {
    const out = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const n = sum.get(key(i))!;
      let amount = 0;
      for (let j = 0; j < 4; j++) {
        const w = wgt.getComponent(i, j);
        if (!w) continue;
        const bone = names[idx.getComponent(i, j)] ?? "";
        const a = AMOUNT[shape][kind(bone)] ?? AMOUNT[shape][bone] ?? 0;
        amount += w * a * bias(shape, bone, n.z);
      }
      out[i * 3] = n.x * amount;
      out[i * 3 + 1] = n.y * amount;
      out[i * 3 + 2] = n.z * amount;
    }
    const attr = new THREE.BufferAttribute(out, 3);
    attr.name = shape;
    return attr;
  });
  g.morphTargetsRelative = true;
  mesh.updateMorphTargets();
}

/** How much of each shape a person with this build has. */
export function shapeWeights(weight: number, muscle: number): Record<Shape, number> {
  return { heavy: Math.max(0, weight), thin: Math.max(0, -weight), muscle };
}

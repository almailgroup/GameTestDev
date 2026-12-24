import * as THREE from "three";
import { put, turned } from "../character/bones";
import type { Character } from "../character/Character";
import { face } from "./FootIK";

const AXIS = new THREE.Vector3(), R = new THREE.Quaternion();
const WORLD = new THREE.Quaternion(), THIGHS = [new THREE.Quaternion(), new THREE.Quaternion()] as const;

/**
 * Lean forward (+) or back from the hips, by `angle` radians about the body's own side: the pelvis
 * and everything above it tilt, the legs keep where the animation had them (each thigh keeps its turn
 * in the world). Tilting the whole body over the feet instead pushes the foot swinging forward into
 * the floor and lifts the planted one off it, so both slide. Redo it each frame, after the animation.
 */
export function tiltHips(c: Character, angle: number): void {
  if (Math.abs(angle) < 1e-4) return;
  const pelvis = c.bone("pelvis"), tl = c.bone("thigh_l"), tr = c.bone("thigh_r");
  if (!pelvis?.parent || !tl || !tr) return;
  // (only the hips and the thighs are worked out here: what hangs from them is, once, when it's needed)
  pelvis.updateWorldMatrix(true, false);
  put(tl); put(tr);
  AXIS.set(1, 0, 0).applyQuaternion(c.root.quaternion);
  R.setFromAxisAngle(AXIS, angle);
  turned(tl, THIGHS[0]);
  turned(tr, THIGHS[1]);
  face(pelvis, R.multiply(turned(pelvis, WORLD)));
  face(tl, THIGHS[0]);
  face(tr, THIGHS[1]);
}

/** how far back (radians) a walk is straightened: the sample's walk stoops forward about 10°, a person walking about 4° */
export const UPRIGHT = 0.1;
/** and a jog or a sprint: the sample's run bends 25° from the hips, as if about to fall; a runner leans some 10° */
export const UPRIGHT_RUN = 0.19;

/** How much to straighten the body going at `v` m/s (body `scale`): nothing standing still, UPRIGHT at a walk, UPRIGHT_RUN at a run. */
export function uprightFor(v: number, scale = 1): number {
  const u = v / Math.max(0.1, scale);
  return UPRIGHT * THREE.MathUtils.smoothstep(u, 0.3, 0.9) + (UPRIGHT_RUN - UPRIGHT) * THREE.MathUtils.smoothstep(u, 2, 3.4);
}

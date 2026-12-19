import * as THREE from "three";
import type { Character } from "../character/Character";

const AXIS = new THREE.Vector3(), R = new THREE.Quaternion();
const PARENT = new THREE.Quaternion(), WORLD = new THREE.Quaternion(), PW = new THREE.Quaternion();
const THIGHS = [new THREE.Quaternion(), new THREE.Quaternion()];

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
  c.root.updateMatrixWorld(true);
  AXIS.set(1, 0, 0).applyQuaternion(c.root.quaternion);
  R.setFromAxisAngle(AXIS, angle);
  tl.getWorldQuaternion(THIGHS[0]!);
  tr.getWorldQuaternion(THIGHS[1]!);
  pelvis.parent.getWorldQuaternion(PARENT);
  pelvis.getWorldQuaternion(WORLD);
  // the pelvis's new world turn, back into its parent's frame
  pelvis.quaternion.copy(PARENT.invert().multiply(R.multiply(WORLD)));
  pelvis.updateMatrixWorld(true);
  pelvis.getWorldQuaternion(PW).invert();
  [tl, tr].forEach((t, i) => {
    const tp = t.parent === pelvis ? PW.clone() : t.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
    t.quaternion.copy(tp.multiply(THIGHS[i]!));
    t.updateMatrixWorld(true);
  });
}

/** how far back (radians) a walk is straightened: the sample's walk stoops forward about 10°, a person walking about 4° */
export const UPRIGHT = 0.1;

/**
 * How much to straighten the body walking at `v` m/s (body `scale`): all of UPRIGHT at a walk,
 * nothing standing still or running (a run leans on purpose).
 */
export function uprightFor(v: number, scale = 1): number {
  const u = v / Math.max(0.1, scale);
  const on = THREE.MathUtils.smoothstep(u, 0.3, 0.9), off = 1 - THREE.MathUtils.smoothstep(u, 1.9, 2.8);
  return UPRIGHT * on * off;
}

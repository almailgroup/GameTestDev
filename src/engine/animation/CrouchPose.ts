import * as THREE from "three";
import type { Character } from "../character/Character";
import { solveTwoBone } from "./FootIK";

/**
 * Crouching, over whatever the legs are doing (standing, walking): the hips go down, the knees bend
 * forward to keep the feet exactly where the animation put them, the back leans in over the knees
 * and the head comes up to look ahead. `k` 0 (standing) … 1 (crouched right down).
 *
 * Done each frame after the animation (which puts its own pose back first), before the foot IK.
 */
export class CrouchPose {
  /** how far the hips drop crouched, × height */
  depth = 0.26;
  /** how far the back leans forward crouched, radians */
  lean = 0.42;

  apply(c: Character, k: number): void {
    if (k < 0.005) return;
    const pelvis = c.bone("pelvis"), spine = c.bone("spine_01"), neck = c.bone("neck_01");
    if (!pelvis?.parent) return;
    const legs = (["l", "r"] as const).map(s => ({ thigh: c.bone(`thigh_${s}`), calf: c.bone(`calf_${s}`), foot: c.bone(`foot_${s}`) }));
    if (legs.some(l => !l.thigh || !l.calf || !l.foot)) return;
    c.root.updateMatrixWorld(true);
    const H = c.params.height / 100;
    // where the feet are, and how they're turned, before the hips move
    const feet = legs.map(l => l.foot!.getWorldPosition(new THREE.Vector3()));
    const turns = legs.map(l => l.foot!.getWorldQuaternion(new THREE.Quaternion()));
    // the hips down (in the world, then back into the pelvis's parent's terms)
    const at = pelvis.getWorldPosition(new THREE.Vector3());
    at.y -= this.depth * H * k;
    pelvis.position.copy(pelvis.parent.worldToLocal(at));
    pelvis.updateMatrixWorld(true);
    // the knees bend forward (the way the body faces) to keep the feet where they were
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(c.root.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
    const left = new THREE.Vector3(fwd.z, 0, -fwd.x);
    legs.forEach((l, i) => {
      solveTwoBone(l as { thigh: THREE.Object3D; calf: THREE.Object3D; foot: THREE.Object3D }, feet[i]!, left);
      const pq = l.foot!.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
      l.foot!.quaternion.copy(pq.multiply(turns[i]!));
      l.foot!.updateMatrixWorld(true);
    });
    // lean in over the knees, the head up again to look where it's going
    const tilt = (b: THREE.Bone | undefined, a: number) => {
      if (!b?.parent) return;
      const wq = b.getWorldQuaternion(new THREE.Quaternion());
      wq.premultiply(new THREE.Quaternion().setFromAxisAngle(left, a));
      b.quaternion.copy(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(wq));
      b.updateMatrixWorld(true);
    };
    tilt(spine, this.lean * k);
    tilt(neck, -this.lean * 0.7 * k);
  }
}

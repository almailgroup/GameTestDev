import * as THREE from "three";
import type { Character } from "../character/Character";
import { KNEE_SPREAD, solveTwoBone } from "./FootIK";

/**
 * A relaxed human standing posture over the idle clip. The idle animation stands wide with bent
 * knees (a ready stance); a person just standing has their feet about hip-width apart and their
 * knees nearly straight, the weight resting on the bones rather than the muscles. This brings each
 * foot in towards the middle and raises the hips until the legs are almost straight, solving each
 * leg with two-bone IK so the feet keep the ground and their own angle. The rest of the idle (its
 * breathing, the weight shifting) carries on above.
 *
 * Applied after the animation and before foot placement, by `weight` (0 moving … 1 standing), so it
 * fades in and out with stopping and setting off. The character's update puts the clip's own pose
 * back each frame, so nothing needs undoing.
 */

export interface StandSettings {
  /** 0 … 1, how much of the relaxed posture */
  amount: number;
  /** metres between the ankles (for a 1.75 m person) */
  width: number;
  /** how straight the legs stand: hip-to-ankle as a share of the leg's full length */
  straight: number;
  /** metres one foot may stand ahead of the other */
  stagger: number;
}

export const STAND: StandSettings = { amount: 1, width: 0.2, straight: 0.995, stagger: 0.06 };

const A = new THREE.Vector3(), C = new THREE.Vector3(), T = new THREE.Vector3(), mid = new THREE.Vector3();
const left = new THREE.Vector3(), fwd = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

export class StandPose {
  /** 0 … 1, eased towards how still the body is */
  weight = 0;
  /** how far the hips were raised last frame (for the readout) */
  raised = 0;

  constructor(private readonly c: Character, readonly settings: StandSettings = STAND) {}

  /** `standing` 0 … 1: how much the body is standing still (not stepping) right now. */
  apply(standing: number, dt: number): void {
    const want = THREE.MathUtils.clamp(standing, 0, 1) * this.settings.amount;
    // eases in over about a third of a second (the feet re-set as the body settles), out quicker
    const tau = want > this.weight ? 0.3 : 0.12;
    this.weight += (want - this.weight) * (1 - Math.exp(-dt / tau));
    this.raised = 0;
    const w = this.weight;
    if (w < 0.01) return;
    const c = this.c;
    const pelvis = c.bone("pelvis");
    const legs = (["l", "r"] as const).map(s => ({ thigh: c.bone(`thigh_${s}`), calf: c.bone(`calf_${s}`), foot: c.bone(`foot_${s}`) }));
    if (!pelvis || legs.some(l => !l.thigh || !l.calf || !l.foot)) return;
    const L = legs as { thigh: THREE.Bone; calf: THREE.Bone; foot: THREE.Bone }[];
    c.root.updateMatrixWorld(true);
    const k = c.scale;
    left.set(1, 0, 0).applyQuaternion(c.root.quaternion);
    fwd.set(0, 0, 1).applyQuaternion(c.root.quaternion);

    // where each ankle goes: in towards the middle of the two, and nearly level with the other
    // (the idle stands one foot well ahead), keeping its height
    const ankles = L.map(l => l.foot.getWorldPosition(new THREE.Vector3()));
    const feetQ = L.map(l => l.foot.getWorldQuaternion(new THREE.Quaternion()));
    mid.addVectors(ankles[0]!, ankles[1]!).multiplyScalar(0.5);
    const targets = ankles.map(a => {
      const side = a.clone().sub(mid).dot(left);
      const s = Math.sign(side) || 1;
      const half = Math.min(Math.abs(side), (this.settings.width * k) / 2);
      const ahead = a.clone().sub(mid).dot(fwd);
      const lim = (this.settings.stagger * k) / 2;
      const along = THREE.MathUtils.clamp(ahead, -lim, lim);
      return a.clone().addScaledVector(left, (s * half - side) * w).addScaledVector(fwd, (along - ahead) * w);
    });

    // how far the hips can rise before a leg is straighter than wanted
    let rise = Infinity;
    L.forEach((l, i) => {
      l.thigh.getWorldPosition(A);
      const la = A.distanceTo(l.calf.getWorldPosition(C)), lb = C.distanceTo(l.foot.getWorldPosition(T));
      const reach = (la + lb) * this.settings.straight;
      const d = targets[i]!.clone().sub(A);
      const flat = d.x * d.x + d.z * d.z;
      // the hip at height A.y + r: (A.y + r - target.y)² + flat = reach²
      const needY = Math.sqrt(Math.max(0, reach * reach - flat));
      rise = Math.min(rise, needY - (A.y - targets[i]!.y));
    });
    rise = THREE.MathUtils.clamp(rise, 0, 0.15 * k) * w;
    this.raised = rise;
    if (rise > 0) {
      // the hips go up in the world: into the pelvis's parent's frame
      const p = pelvis.parent!;
      const worldUp = up.clone().multiplyScalar(rise);
      const inv = new THREE.Matrix4().copy(p.matrixWorld).invert();
      const o = new THREE.Vector3().applyMatrix4(inv);
      const local = worldUp.applyMatrix4(inv).sub(o);
      pelvis.position.add(local);
      pelvis.updateMatrixWorld(true);
    }
    L.forEach((l, i) => {
      solveTwoBone(l, targets[i]!, left, KNEE_SPREAD);
      // the foot keeps its own angle to the ground
      const parent = l.foot.parent!.getWorldQuaternion(new THREE.Quaternion());
      l.foot.quaternion.copy(parent.invert().multiply(feetQ[i]!));
      l.foot.updateMatrixWorld(true);
    });
  }
}

import * as THREE from "three";
import { put, turned } from "../character/bones";
import type { Character } from "../character/Character";
import { bend, face, KNEE_SPREAD, putLegs, type Leg } from "./FootIK";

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

const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), mid = new THREE.Vector3();
const left = new THREE.Vector3(), fwd = new THREE.Vector3(), up = new THREE.Vector3(), base = new THREE.Matrix4();
const TARGETS = [new THREE.Vector3(), new THREE.Vector3()] as const, FEET = [new THREE.Quaternion(), new THREE.Quaternion()] as const;

export class StandPose {
  /** 0 … 1, eased towards how still the body is */
  weight = 0;
  /** how far the hips were raised last frame (for the readout) */
  raised = 0;

  private known: Leg[] | null = null;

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
    if (this.known?.[0]!.thigh !== c.bone("thigh_l")) {
      const L = (["l", "r"] as const).map(s => ({ thigh: c.bone(`thigh_${s}`), calf: c.bone(`calf_${s}`), foot: c.bone(`foot_${s}`) }));
      this.known = L.some(l => !l.thigh || !l.calf || !l.foot) ? null : L as Leg[];
    }
    const L = this.known;
    if (!pelvis || !L) return;
    // (only the legs are worked out here: what else hangs from the hips is, once, when it's needed)
    putLegs(L);
    const k = c.scale;
    left.set(1, 0, 0).applyQuaternion(c.root.quaternion);
    fwd.set(0, 0, 1).applyQuaternion(c.root.quaternion);

    // where each ankle goes: in towards the middle of the two, and nearly level with the other
    // (the idle stands one foot well ahead), keeping its height
    L.forEach((l, i) => { TARGETS[i]!.setFromMatrixPosition(l.foot.matrixWorld); turned(l.foot, FEET[i]!); });
    mid.addVectors(TARGETS[0], TARGETS[1]).multiplyScalar(0.5);
    for (const a of TARGETS) {
      A.subVectors(a, mid);
      const side = A.dot(left);
      const s = Math.sign(side) || 1;
      const half = Math.min(Math.abs(side), (this.settings.width * k) / 2);
      const ahead = A.dot(fwd);
      const lim = (this.settings.stagger * k) / 2;
      const along = THREE.MathUtils.clamp(ahead, -lim, lim);
      a.addScaledVector(left, (s * half - side) * w).addScaledVector(fwd, (along - ahead) * w);
    }

    // how far the hips can rise before a leg is straighter than wanted
    let rise = Infinity;
    L.forEach((l, i) => {
      A.setFromMatrixPosition(l.thigh.matrixWorld);
      B.setFromMatrixPosition(l.calf.matrixWorld);
      const la = A.distanceTo(B), lb = B.distanceTo(C.setFromMatrixPosition(l.foot.matrixWorld));
      const reach = (la + lb) * this.settings.straight, to = TARGETS[i]!;
      const flat = (to.x - A.x) ** 2 + (to.z - A.z) ** 2;
      // the hip at height A.y + r: (A.y + r - target.y)² + flat = reach²
      const needY = Math.sqrt(Math.max(0, reach * reach - flat));
      rise = Math.min(rise, needY - (A.y - to.y));
    });
    rise = THREE.MathUtils.clamp(rise, 0, 0.15 * k) * w;
    this.raised = rise;
    if (rise > 0) {
      // the hips go up in the world: into the pelvis's parent's frame
      const e = base.copy(pelvis.parent!.matrixWorld).invert().elements;
      pelvis.position.add(up.set(e[4]! * rise, e[5]! * rise, e[6]! * rise));
      put(pelvis);
      for (const l of L) { put(l.thigh); put(l.calf); put(l.foot); }
    }
    L.forEach((l, i) => {
      bend(l, TARGETS[i]!, left, KNEE_SPREAD);
      // the foot keeps its own angle to the ground
      face(l.foot, FEET[i]!);
    });
  }
}

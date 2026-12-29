import * as THREE from "three";
import type { Character } from "../character/Character";
import { orientHand, reach } from "./Seated";

/**
 * Sat on a bench or a chair: the hands lie on the thighs. The clip has them where somebody of its own build and in
 * its own trousers would, which on another body, or in a robe, is a finger or two up in the air.
 *
 * Laid over the clip, as FloorSit is: `undo` before the animation moves on, `apply` after it.
 */
const SIDES = ["l", "r"] as const;
const F = new THREE.Vector3(), L = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), H = new THREE.Vector3(), T = new THREE.Vector3(), P = new THREE.Vector3();

/** the wrist's height over a thigh's middle line with the palm down on it, m (a body of 1.75); over the robe's cloth; and how far it is back from the palm's middle */
export const PALM = 0.105, ON_ROBE = 0.03, WRIST = 0.07;
/** the robe over a thigh when it isn't hanging by itself: how high, and how it falls away along the leg and to the side */
const ABOUT = [0.156, 0, -0.45, 0] as const;
const UP = new THREE.Vector3(), ALONG = new THREE.Vector3(), ASIDE = new THREE.Vector3(), LIE = new Float32Array(4);

export class LapHands {
  weight = 0;
  private readonly was = new Map<THREE.Object3D, THREE.Quaternion>();
  private moved = false;
  /** how the robe lies under each hand, eased */
  private readonly lies = { l: new Float32Array(4), r: new Float32Array(4) };
  constructor(private readonly c: Character) {}

  undo(): void {
    if (!this.moved) return;
    this.moved = false;
    for (const [b, q] of this.was) b.quaternion.copy(q);
  }

  /** `yaw`: the way they face */
  apply(dt: number, on: boolean, yaw: number): void {
    this.weight = Math.max(0, Math.min(1, this.weight + (on ? dt : -dt) / 0.6));
    if (this.weight <= 0) return;
    const c = this.c, s = c.scale, k = this.weight * this.weight * (3 - 2 * this.weight);
    F.set(Math.sin(yaw), 0, Math.cos(yaw)); L.set(F.z, 0, -F.x);
    for (const side of SIDES) {
      const up = c.bone(`upperarm_${side}`), lo = c.bone(`lowerarm_${side}`), ha = c.bone(`hand_${side}`), hip = c.bone(`thigh_${side}`), knee = c.bone(`calf_${side}`);
      if (!up || !lo || !ha || !hip || !knee) continue;
      this.moved = true;
      const kept = [up, lo, ha].map(b => { let q = this.was.get(b); if (!q) this.was.set(b, q = new THREE.Quaternion()); return q.copy(b.quaternion); });
      ha.updateWorldMatrix(true, false); knee.updateWorldMatrix(true, false);
      hip.getWorldPosition(A); knee.getWorldPosition(B); ha.getWorldPosition(H);
      const out = side === "l" ? 1 : -1;
      P.subVectors(B, A);
      // (as far along the thigh as the clip has it, about its middle: over the knee there'd be nothing under the fingers)
      const along = THREE.MathUtils.clamp(P.dot(T.subVectors(H, A)) / Math.max(1e-6, P.lengthSq()), 0.4, 0.68);
      ALONG.copy(P).normalize();
      UP.set(0, 1, 0).addScaledVector(ALONG, -ALONG.y).normalize();
      ASIDE.crossVectors(UP, ALONG).multiplyScalar(out);
      T.copy(A).addScaledVector(P, along).addScaledVector(L, -out * 0.012 * s);
      F.copy(ALONG).addScaledVector(L, -out * 0.22).normalize();
      // (the thumb's side a little up, or it goes in under the cloth)
      H.copy(L).multiplyScalar(out * 0.12).setY(-1);
      if (c.robed) {
        // (a robe's drawn across from knee to knee, well over the leg and higher toward the middle: the hand lies on it as it is there)
        const lie = this.lies[side], fresh = lie[0] === 0;
        if (!c.robeOver(T, UP, ALONG, ASIDE, LIE)) { LIE.set(ABOUT); LIE[0]! *= s; }
        for (let j = 0; j < 4; j++) lie[j]! += (LIE[j]! - lie[j]!) * (fresh ? 1 : 1 - Math.exp(-dt * 5));
        F.addScaledVector(UP, lie[1]! * F.dot(ALONG) + lie[2]! * F.dot(ASIDE)).normalize();
        H.copy(UP).addScaledVector(ALONG, -lie[1]!).addScaledVector(ASIDE, -lie[2]!).normalize().negate();
        T.addScaledVector(UP, lie[0]!).addScaledVector(H, -(ON_ROBE * s + lie[3]!)).addScaledVector(F, -WRIST * s);
      } else { F.y -= 0.1; T.addScaledVector(UP, PALM * s); }
      const palm = H.clone();
      reach(up, lo, ha, T, H.copy(L).multiplyScalar(out * 0.8).setY(-0.5).normalize());
      orientHand(ha, side, F, palm);
      F.set(Math.sin(yaw), 0, Math.cos(yaw));
      if (k < 1) [up, lo, ha].forEach((b, i) => b.quaternion.copy(kept[i]!.clone().slerp(b.quaternion, k)));
      up.updateMatrixWorld(true);
    }
  }
}

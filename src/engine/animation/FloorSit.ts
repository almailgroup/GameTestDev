import * as THREE from "three";
import type { Character } from "../character/Character";
import { ON_ROBE, WRIST } from "./LapHands";
import { orientHand, reach, setWorldQuaternion, turnWorld } from "./Seated";

/** how much higher the hands are over a robe, that spans the legs, m */
const OVER_ROBE = 0.016;
const ON = new THREE.Vector3(), SIDE = new THREE.Vector3(), LIE = new Float32Array(4);

/**
 * Sitting on the ground, on a cushion, as people do round a fire or in a tent: laid over the clip of sitting on a
 * bench. The hips come down to the cushion, the back rounds a little, and the legs are folded, one of three ways:
 *
 * - `crossed`: cross-legged, both knees out and low, the hands lying on them;
 * - `knee`: one leg folded in front, the other knee up with a forearm on it;
 * - `side`: both legs folded away to one side, sitting on the other hip, upright (as most women do, and in an abaya);
 *
 * Eased in and out by weight, so it can come in while they lower themselves. Call `undo` before the animation moves on
 * and `apply` after it, before what the hands do (Manners, Sip).
 */
export type FloorWay = "crossed" | "knee" | "side";

const F = new THREE.Vector3(), L = new THREE.Vector3(), H = new THREE.Vector3(), T = new THREE.Vector3(), P = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), W = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const BONES = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "Head", "thigh_l", "calf_l", "foot_l", "thigh_r", "calf_r", "foot_r", "upperarm_l", "lowerarm_l", "hand_l", "upperarm_r", "lowerarm_r", "hand_r"];

/** each way, for the left side out in front: where each ankle goes and which way its knee points ([out to its own side, up, ahead], m for a body of 1.75), how far the hips are rolled back and turned, how far the back comes forward over them (the bench has a back to lean on), and where the hands lie */
interface Leg { at: readonly [number, number, number]; knee: readonly [number, number, number]; toes: readonly [number, number, number] }
const WAYS: Record<FloorWay, { l: Leg; r: Leg; back: number; up: number; turn: number; lean: number }> = {
  crossed: { l: { at: [-0.13, 0.05, 0.36], knee: [1, 0.22, 0.35], toes: [-0.8, -0.1, 0.5] }, r: { at: [-0.11, 0.07, 0.24], knee: [1, 0.2, 0.3], toes: [-0.8, -0.1, 0.5] }, back: -0.2, up: 0.26, turn: 0, lean: 0 },
  knee: { l: { at: [-0.05, 0.055, 0.27], knee: [1, 0.15, 0.3], toes: [-0.85, -0.1, 0.4] }, r: { at: [0.13, 0.085, 0.42], knee: [0.18, 1, 0.3], toes: [0.12, -0.12, 1] }, back: -0.12, up: 0.3, turn: 0.05, lean: 0.03 },
  side: { l: { at: [0.42, 0.06, 0.10], knee: [0.28, 0.1, 1], toes: [0.8, -0.1, -0.5] }, r: { at: [-0.36, 0.055, 0.32], knee: [-0.02, 0.12, 1], toes: [-0.9, -0.1, 0.1] }, back: -0.16, up: 0.24, turn: -0.18, lean: -0.05 },
};

export class FloorSit {
  /** how much of it there is, 0 … 1 (eased) */
  weight = 0;
  private readonly was = new Map<THREE.Object3D, THREE.Quaternion>();
  private readonly hipsWas = new THREE.Vector3();
  private moved = false;
  constructor(private readonly c: Character, readonly way: FloorWay = "crossed", private readonly flip = false) {}

  undo(): void {
    if (!this.moved) return;
    this.moved = false;
    for (const [b, q] of this.was) b.quaternion.copy(q);
    this.c.bone("pelvis")?.position.copy(this.hipsWas);
  }

  /** `seat`: the cushion's top (world y); `floor`: the ground's in front of it; `yaw`: the way they face. */
  apply(dt: number, on: boolean, seat: number, floor: number, yaw: number, hands = true): void {
    this.weight = Math.max(0, Math.min(1, this.weight + (on ? dt : -dt) / 0.9));
    if (this.weight <= 0) { this.c.fold(0); return; }
    const c = this.c, s = c.scale, w = WAYS[this.way], k = this.weight * this.weight * (3 - 2 * this.weight), m = this.flip ? -1 : 1;
    const hips = c.bone("pelvis");
    if (!hips) return;
    this.moved = true;
    c.fold(k);
    for (const n of BONES) { const b = c.bone(n); if (!b) continue; let q = this.was.get(b); if (!q) this.was.set(b, q = new THREE.Quaternion()); q.copy(b.quaternion); }
    this.hipsWas.copy(hips.position);
    F.set(Math.sin(yaw), 0, Math.cos(yaw)); L.set(F.z, 0, -F.x);
    // the hips down on the cushion, rolled back; the back and the neck bring the head up again
    hips.updateWorldMatrix(true, false);
    hips.getWorldPosition(H);
    T.copy(H); T.y += (seat + 0.105 * s - H.y) * k;
    hips.position.copy(hips.parent!.worldToLocal(T));
    hips.updateMatrixWorld(true);
    turnWorld(hips, UP, w.turn * m * k);
    turnWorld(hips, L, -w.back * k);
    for (const [n, a] of [["spine_01", 0.4], ["spine_02", 0.35], ["spine_03", 0.3], ["neck_01", -0.45]] as const) { const b = c.bone(n); if (b) { turnWorld(b, L, a * w.up * k); turnWorld(b, F, w.lean * m * a * k); } }
    hips.getWorldPosition(H);
    // (the legs nearly as high as the seat, on a mattress: the knees ride up, or the shins come through a robe)
    const flat = Math.max(0, Math.min(1, 1 - (seat - floor) / 0.12));
    // the legs, folded
    for (const side of ["l", "r"] as const) {
      const leg = (side === "l") === (m === 1) ? w.l : w.r, out = side === "l" ? 1 : -1;
      const th = c.bone(`thigh_${side}`), ca = c.bone(`calf_${side}`), fo = c.bone(`foot_${side}`);
      if (!th || !ca || !fo) continue;
      const q0 = th.quaternion.clone(), q1 = ca.quaternion.clone(), q2 = fo.quaternion.clone();
      T.copy(H).addScaledVector(L, leg.at[0] * out * s).addScaledVector(F, leg.at[2] * s); T.y = floor + leg.at[1] * s;
      P.copy(L).multiplyScalar(leg.knee[0] * out).addScaledVector(F, leg.knee[2]); P.y = leg.knee[1] + (leg.knee[0] >= 1 ? 0.52 * flat : 0);
      reach(th, ca, fo, T, P.normalize());
      // the foot lies along the ground: from ankle to ball, the way its toes point
      const ball = c.bone(`ball_${side}`);
      if (ball) {
        fo.getWorldPosition(A); ball.getWorldPosition(B).sub(A).normalize();
        P.copy(L).multiplyScalar(leg.toes[0] * out).addScaledVector(F, leg.toes[2]); P.y = leg.toes[1]; P.normalize();
        W.setFromUnitVectors(B, P).multiply(fo.getWorldQuaternion(new THREE.Quaternion()));
        setWorldQuaternion(fo, W);
      }
      if (k < 1) { th.quaternion.copy(q0.slerp(th.quaternion, k)); ca.quaternion.copy(q1.slerp(ca.quaternion, k)); fo.quaternion.copy(q2.slerp(fo.quaternion, k)); }
      th.updateMatrixWorld(true);
    }
    if (!hands) return;
    // the hands on the knees, or in the lap
    for (const side of ["l", "r"] as const) {
      const out = side === "l" ? 1 : -1, up = c.bone(`upperarm_${side}`), lo = c.bone(`lowerarm_${side}`), ha = c.bone(`hand_${side}`), knee = c.bone(`calf_${side}`), hip = c.bone(`thigh_${side}`);
      if (!up || !lo || !ha || !knee || !hip) continue;
      const q0 = up.quaternion.clone(), q1 = lo.quaternion.clone(), q2 = ha.quaternion.clone();
      hip.getWorldPosition(A); knee.getWorldPosition(B);
      if (this.way === "side") { T.copy(H).addScaledVector(F, 0.27 * s).addScaledVector(L, (out * 0.07 + 0.04 * m) * s); T.y = Math.max(A.y, B.y) + 0.1 * s; }
      else { T.copy(A).lerp(B, 0.84); T.y += ((this.way === "knee" && (side === "r") === (m === 1) ? 0.12 : 0.105) + (c.robed ? OVER_ROBE : 0)) * s; }
      A.subVectors(B, A).setY(0).normalize().addScaledVector(L, -out * 0.35).normalize();
      // (on their robe, as it lies there: not on the raised knee, where the hand hangs over the front of it)
      let falls = -0.28, leans = 0;
      if (c.robed && !(this.way === "knee" && (side === "r") === (m === 1))) {
        ON.copy(T).addScaledVector(A, WRIST * s); ON.y -= 0.12 * s;
        if (c.robeOver(ON, UP, A, SIDE.crossVectors(UP, A).multiplyScalar(out), LIE)) { falls = THREE.MathUtils.clamp(LIE[1]!, -0.55, 0.1); leans = THREE.MathUtils.clamp(LIE[2]!, -0.6, 0.6); T.y = ON.y + LIE[0]! - falls * WRIST * s + LIE[3]! + ON_ROBE * s; }
      }
      P.copy(L).multiplyScalar(out * 0.9).addScaledVector(F, -0.35); P.y = -0.35;
      reach(up, lo, ha, T, P.normalize());
      A.y = falls;
      // (the thumb's side a little up, or it goes in through the cloth)
      orientHand(ha, side, A, leans ? B.copy(SIDE).multiplyScalar(leans).setY(-1) : B.copy(L).multiplyScalar(out * 0.22).setY(-1));
      if (k < 1) { up.quaternion.copy(q0.slerp(up.quaternion, k)); lo.quaternion.copy(q1.slerp(lo.quaternion, k)); ha.quaternion.copy(q2.slerp(ha.quaternion, k)); up.updateMatrixWorld(true); }
    }
  }
}

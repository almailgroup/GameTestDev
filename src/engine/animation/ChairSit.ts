import * as THREE from "three";
import type { Character } from "../character/Character";
import { reach, setWorldQuaternion, turnWorld } from "./Seated";

/**
 * Sat on a sofa, a chair, a bench: laid over the sample's clips of sitting down, sitting and getting up.
 *
 * - The clips double over to 60° and more on the way down and up; people at somebody's house don't, and a headdress
 *   falls over the face. The back's kept nearer upright there, the hips and legs going as the clip has them.
 * - Sat, the clip slides down in its seat with the feet far out. Here the back's straighter, the knees are over the
 *   feet and the shins upright, so there's a lap, and a robe breaks over the knees and hangs down from them. Each
 *   has his own way with his feet.
 *
 * As FloorSit: `undo` before the animation moves on, `apply` after it (before FloorSit, that has the legs on a cushion).
 */
const F = new THREE.Vector3(), L = new THREE.Vector3(), H = new THREE.Vector3(), T = new THREE.Vector3(), P = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), W = new THREE.Quaternion(), V = new THREE.Quaternion();
const BONES = ["spine_01", "spine_02", "spine_03", "neck_01", "thigh_l", "calf_l", "foot_l", "thigh_r", "calf_r", "foot_r", "upperarm_l", "lowerarm_l", "hand_l", "upperarm_r", "lowerarm_r", "hand_r"];
/** what of a hand mustn't go down into the lap; how high over the thighs' middle line that is, in a robe (drawn across from knee to knee) and in trousers, m */
const HAND = ["hand", "middle_01", "middle_03", "thumb_03"] as const, OVER = { robe: 0.178, cloth: 0.095 };

/** where each foot is from under its own hip: [out to its own side, ahead of the knee], m for a body of 1.75, and how far its knee's out */
type Foot = readonly [number, number, number];
const FEET: readonly (readonly [Foot, Foot])[] = [
  [[0.045, -0.05, 0.1], [0.05, -0.02, 0.1]],      // both flat, under the knees
  [[0.05, -0.12, 0.1], [0.04, 0.02, 0.08]],      // one drawn back, one a little ahead
  [[0.11, -0.05, 0.2], [0.1, -0.03, 0.18]],         // knees apart
  [[0.02, 0.03, 0.07], [0.03, 0.0, 0.07]],      // close together, a little out in front
];
/** the furthest he bows before the back's held, and leans back, radians; and how much of what's past that is left */
const BOW = 0.36, BOW_LOW = 0.08, BACK = -0.1, LEFT = { bow: 0.26, back: 0.4 };
/** the hips are this low when he's down, m */
const DOWN = 0.6;

export class ChairSit {
  /** how much the legs are as here, 0 … 1 (eased) */
  weight = 0;
  private held = 0;
  /** nothing of it left */
  get over(): boolean { return this.held <= 0 && this.weight <= 0; }
  private readonly was = new Map<THREE.Object3D, THREE.Quaternion>();
  private moved = false;
  private readonly feet: readonly [Foot, Foot];
  constructor(private readonly c: Character, seed = 0) { const n = Math.abs(Math.floor(seed)), f = FEET[n % FEET.length]!; this.feet = (n >> 3) % 2 ? [f[1], f[0]] : f; }

  undo(): void {
    if (!this.moved) return;
    this.moved = false;
    for (const [b, q] of this.was) b.quaternion.copy(q);
  }

  /** `on`: sitting down, sat, or getting up; `legs`: and not getting up yet, on something as high as a chair; `floor`: under the feet (world y); `yaw`: the way he faces; `low`: onto a cushion on the ground (FloorSit rounds the back some more, laid over this). */
  apply(dt: number, on: boolean, legs: boolean, floor: number, yaw: number, low = false): void {
    const c = this.c, s = c.scale, bow = low ? BOW_LOW : BOW, hips = c.bone("pelvis"), neck = c.bone("neck_01");
    if (!hips || !neck) return;
    neck.updateWorldMatrix(true, false);
    hips.getWorldPosition(H);
    this.held = Math.max(0, Math.min(1, this.held + (on ? dt : -dt) / 0.35));
    const sat = legs && H.y - floor < DOWN * s;
    this.weight = Math.max(0, Math.min(1, this.weight + (sat ? dt : -dt) / (sat ? 0.8 : 0.5)));
    if (this.over) return;
    this.moved = true;
    for (const n of BONES) { const b = c.bone(n); if (!b) continue; let q = this.was.get(b); if (!q) this.was.set(b, q = new THREE.Quaternion()); q.copy(b.quaternion); }
    F.set(Math.sin(yaw), 0, Math.cos(yaw)); L.set(F.z, 0, -F.x);
    // the back
    neck.getWorldPosition(A).sub(H);
    const lean = Math.atan2(A.dot(F), A.y), want = lean > bow ? bow + (lean - bow) * LEFT.bow : legs && lean < BACK ? BACK + (lean - BACK) * LEFT.back : lean, by = (want - lean) * this.held;
    if (Math.abs(by) > 1e-4) for (const [n, a] of [["spine_01", 0.62], ["spine_02", 0.38], ["spine_03", 0.2], ["neck_01", by < 0 ? -0.45 : -0.75]] as const) { const b = c.bone(n); if (b) turnWorld(b, L, by * a); }
    if (this.weight <= 0) return;
    // the legs
    const k = this.weight * this.weight * (3 - 2 * this.weight);
    for (const side of ["l", "r"] as const) {
      const [out, ahead, wide] = this.feet[side === "l" ? 0 : 1], sg = side === "l" ? 1 : -1;
      const th = c.bone(`thigh_${side}`), ca = c.bone(`calf_${side}`), fo = c.bone(`foot_${side}`), ball = c.bone(`ball_${side}`);
      if (!th || !ca || !fo || !ball) continue;
      th.updateWorldMatrix(false, true);
      const q0 = th.quaternion.clone(), q1 = ca.quaternion.clone(), q2 = fo.quaternion.clone();
      th.getWorldPosition(A); ca.getWorldPosition(B);
      const long = A.distanceTo(B);
      T.copy(A).addScaledVector(L, sg * (out + wide * 0.35) * s).addScaledVector(F, long * 0.985 + ahead * s); T.y = floor + 0.106 * s;
      P.copy(F).multiplyScalar(0.55).addScaledVector(L, sg * wide * 1.5).setY(1);
      reach(th, ca, fo, T, P.normalize());
      // (the foot flat, its toes a little out)
      fo.getWorldPosition(A); ball.getWorldPosition(B).sub(A).normalize();
      P.copy(F).addScaledVector(L, sg * (0.1 + wide * 0.8)).normalize().multiplyScalar(0.86).setY(-0.51).normalize();
      W.setFromUnitVectors(B, P).multiply(fo.getWorldQuaternion(V));
      setWorldQuaternion(fo, W);
      if (k < 1) { th.quaternion.copy(q0.slerp(th.quaternion, k)); ca.quaternion.copy(q1.slerp(ca.quaternion, k)); fo.quaternion.copy(q2.slerp(fo.quaternion, k)); }
      th.updateMatrixWorld(true);
    }
    // the hands: wherever the clip has them, not down in the lap that's there now
    for (const side of ["l", "r"] as const) this.lift(side, side === "l" ? 1 : -1, k * s, dt);
  }
  private readonly up = { l: 0, r: 0 };
  private lift(side: "l" | "r", sg: number, k: number, dt: number): void {
    const c = this.c, hip = c.bone(`thigh_${side}`), knee = c.bone(`calf_${side}`), ua = c.bone(`upperarm_${side}`), la = c.bone(`lowerarm_${side}`), ha = c.bone(`hand_${side}`);
    if (!hip || !knee || !ua || !la || !ha) return;
    ha.updateWorldMatrix(true, true);
    hip.getWorldPosition(A); knee.getWorldPosition(B).sub(A);
    const run = Math.max(0.1, B.dot(F)), rise = B.y / run, over = (c.robed ? OVER.robe : OVER.cloth);
    let up = 0;
    for (const n of HAND) {
      const b = c.bone(`${n}_${side}`);
      if (!b) continue;
      b.getWorldPosition(T).sub(A);
      const on = T.dot(F), out = T.dot(L) * sg, t = Math.min(run, Math.max(0, on));
      // (beside the thigh, behind the hip or past the knee it's where it likes)
      const w = Math.min(1, Math.max(0, (0.2 - out) / 0.07)) * Math.min(1, Math.max(0, (on + 0.06) / 0.08)) * Math.min(1, Math.max(0, (run + 0.16 - on) / 0.08));
      up = Math.max(up, (t * rise + over * k - T.y) * w);
    }
    // (eased, so a hand coming over the lap isn't thrown up)
    this.up[side] += (up - this.up[side]) * (1 - Math.exp(-dt * 20));
    if (this.up[side] < 0.003) return;
    ha.getWorldPosition(T); ua.getWorldPosition(A); la.getWorldPosition(B);
    ha.getWorldQuaternion(V);
    P.copy(B).sub(A.add(T).multiplyScalar(0.5));
    if (P.lengthSq() < 1e-6) P.copy(L).multiplyScalar(sg);
    T.y += this.up[side];
    reach(ua, la, ha, T, P.normalize());
    setWorldQuaternion(ha, V);
    ua.updateMatrixWorld(true);
  }
}

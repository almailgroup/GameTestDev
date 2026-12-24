import * as THREE from "three";

/**
 * Sitting at the wheel: the pieces a driver's body is posed with, after the animation.
 *
 * - `reach`: two-bone IK (shoulder–elbow–wrist, hip–knee–ankle) with the elbow or knee pointing
 *   where it's told (a hand on a steering wheel keeps its elbow down and out; a seated knee points
 *   up), so arms never flip or twist through themselves.
 * - `orientHand` / `curlFingers`: the hand turned to hold a rim, a bar or a handle, its fingers
 *   closed round it.
 * - `wheelAngle`: the steering wheel's turn from the road wheels', at a fixed ratio.
 * - `SteeringHands`: where each hand is on the rim as it turns. Both stay on it, always: from 9 and 3
 *   they go round with it, less and less as the wrist nears its reach, and the rim slides on through
 *   them; coming back it slides back. No hand ever lets go, so nothing flies about.
 * - `WheelTurn`: the wheel's own motion, with a hand's weight on it: it gathers speed and slows, however
 *   suddenly the steering's tapped.
 */

const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3();
const E = new THREE.Vector3(), P = new THREE.Vector3(), T = new THREE.Vector3(), U = new THREE.Vector3();
const Q = new THREE.Quaternion(), QW = new THREE.Quaternion(), QP = new THREE.Quaternion();
const M = new THREE.Matrix4();

/** Give a bone this world-space rotation (its children come along). */
export function setWorldQuaternion(bone: THREE.Object3D, world: THREE.Quaternion): void {
  bone.parent!.getWorldQuaternion(QP);
  bone.quaternion.copy(QP.invert().multiply(world));
  bone.updateMatrixWorld(true);
}

/** Turn a bone by `angle` about a world-space axis. */
export function turnWorld(bone: THREE.Object3D, axis: THREE.Vector3, angle: number): void {
  if (Math.abs(angle) < 1e-6) return;
  Q.setFromAxisAngle(axis, angle);
  bone.getWorldQuaternion(QW);
  setWorldQuaternion(bone, Q.multiply(QW));
}

/** Turn a bone (in the world) so that the direction `from` points along `to` (both world, any length). */
export function swing(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, weight = 1): void {
  const lf = from.length(), lt = to.length();
  if (lf < 1e-8 || lt < 1e-8) return;
  Q.setFromUnitVectors(U.copy(from).divideScalar(lf), T.copy(to).divideScalar(lt));
  if (weight < 1) Q.slerp(QW.identity(), 1 - weight);
  bone.getWorldQuaternion(QW);
  setWorldQuaternion(bone, Q.multiply(QW));
}

/**
 * Two-bone IK: turn `a` (upper arm, thigh) and `b` (forearm, shin) so `c` (wrist, ankle) reaches
 * `target` (as near as the limb's length allows), the middle joint bending towards `pole` (a world
 * direction: where the elbow or knee should point). Returns how far short it fell, m (0: reached).
 */
export function reach(a: THREE.Object3D, b: THREE.Object3D, c: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3): number {
  a.getWorldPosition(A);
  b.getWorldPosition(B);
  c.getWorldPosition(C);
  const la = A.distanceTo(B), lb = B.distanceTo(C);
  D.subVectors(target, A);
  const want = D.length();
  if (want < 1e-6 || la < 1e-6 || lb < 1e-6) return 0;
  const dist = THREE.MathUtils.clamp(want, Math.abs(la - lb) + 1e-3, (la + lb) * 0.9995);
  D.divideScalar(want);
  // the bend's plane: the pole, square to the line from the root to the target
  P.copy(pole).addScaledVector(D, -pole.dot(D));
  if (P.lengthSq() < 1e-8) {
    // (pole along the line: keep the bend the limb has)
    P.subVectors(B, A).addScaledVector(D, -B.clone().sub(A).dot(D));
    if (P.lengthSq() < 1e-8) P.set(0, 1, 0).addScaledVector(D, -D.y);
  }
  P.normalize();
  const cos = THREE.MathUtils.clamp((la * la + dist * dist - lb * lb) / (2 * la * dist), -1, 1);
  const sin = Math.sqrt(1 - cos * cos);
  // where the middle joint goes
  E.copy(A).addScaledVector(D, la * cos).addScaledVector(P, la * sin);
  swing(a, B.sub(A), E.clone().sub(A));
  b.getWorldPosition(B);
  c.getWorldPosition(C);
  T.copy(A).addScaledVector(D, dist);
  swing(b, C.clone().sub(B), T.sub(B));
  return Math.max(0, want - dist);
}

/**
 * Turn a hand (the game skeleton's hand_l / hand_r: fingers along its +y, the index–pinky line along
 * its −z) so its fingers point along `fingers` and its palm faces `palm` (world directions; `palm`
 * is made square to `fingers`), by `weight`.
 */
export function orientHand(hand: THREE.Object3D, side: "l" | "r", fingers: THREE.Vector3, palm: THREE.Vector3, weight = 1): void {
  if (weight <= 1e-3) return;
  const y = U.copy(fingers).normalize();
  const x = T.copy(palm).addScaledVector(y, -palm.dot(y));
  if (x.lengthSq() < 1e-8) return;
  x.normalize();
  // the left hand's palm is its +x, the right's its −x (the skeleton's hands mirror each other)
  if (side === "r") x.negate();
  const z = P.crossVectors(x, y);
  M.makeBasis(x, y, z);
  QW.setFromRotationMatrix(M);
  if (weight < 1) {
    hand.getWorldQuaternion(Q);
    QW.copy(Q.slerp(QW, weight));
  }
  setWorldQuaternion(hand, QW);
}

const FINGERS = ["index", "middle", "ring", "pinky"] as const;
/** how far each finger joint closes for a full grip, radians (knuckle, middle, tip) */
const CURL = [1.05, 1.2, 0.75];

/** Close the fingers (and thumb) by `amount` (0 open as animated … 1 a grip round a bar). */
export function curlFingers(bone: (name: string) => THREE.Object3D | undefined, side: "l" | "r", amount: number): void {
  if (amount <= 1e-3) return;
  const X = U.set(1, 0, 0);
  for (const f of FINGERS) {
    for (let j = 0; j < 3; j++) {
      const b = bone(`${f}_0${j + 1}_${side}`);
      if (!b) continue;
      // (a little less for the index: a hand on a wheel has it a touch more open)
      Q.setFromAxisAngle(X, CURL[j]! * amount * (f === "index" ? 0.85 : f === "pinky" ? 1.08 : 1));
      b.quaternion.multiply(Q);
    }
  }
  for (let j = 0; j < 3; j++) {
    const b = bone(`thumb_0${j + 1}_${side}`);
    if (!b) continue;
    Q.setFromAxisAngle(X, [0.25, 0.45, 0.4][j]! * amount);
    b.quaternion.multiply(Q);
  }
}

// ---- the steering wheel --------------------------------------------------------------------------

/**
 * The steering wheel's turn (radians, + left) for the road wheels' steering angle `road` (radians, +
 * left), when `maxRoad` of road-wheel steer is the wheel at `lock`: a fixed ratio, as a rack does.
 */
export function wheelAngle(road: number, maxRoad: number, lock: number): number {
  if (!(maxRoad > 0)) return 0;
  return THREE.MathUtils.clamp(road / maxRoad, -1, 1) * lock;
}

/**
 * Where each hand is on the steering wheel (see the file's notes). Angles are about the column, +
 * anticlockwise as the driver sees it (turning left), measured from each hand's home (9 o'clock for
 * the left, 3 for the right).
 */
export class SteeringHands {
  /** how far round from home each hand goes with the rim, radians: [toward the top, toward the bottom] */
  static readonly REACH = { up: 1.15, down: 0.95 };
  /** the wheel's angle when last updated */
  wheel = 0;

  reset(w = 0): void { this.wheel = w; }
  update(w: number, _dt: number): void { this.wheel = w; }

  /** Where hand `i` (0 left, 1 right) holds the rim now: its angle from home. */
  hand(i: 0 | 1): { angle: number } {
    // (for the left hand + is down the rim, for the right it's up it)
    const R = SteeringHands.REACH, w = this.wheel, far = (w > 0) === (i === 0) ? R.down : R.up;
    return { angle: far * Math.tanh(w / far) };
  }
}

/** The steering wheel's turn as it's shown: after what's asked of it, but with weight (critically damped, so it never swings past). */
export class WheelTurn {
  /** seconds it lags a steady turn by, and the fastest hands turn it, rad/s */
  static readonly LAG = 0.11;
  static readonly FASTEST = 7;
  at = 0;
  private v = 0;

  set(w: number): void { this.at = w; this.v = 0; }

  update(want: number, dt: number): number {
    const k = 2 / WheelTurn.LAG;
    // (small steps, so it's the same at any frame rate)
    for (let left = Math.min(dt, 0.25); left > 1e-6;) {
      const h = Math.min(left, 1 / 240);
      this.v = THREE.MathUtils.clamp(this.v + ((want - this.at) * k * k - this.v * 2 * k) * h, -WheelTurn.FASTEST, WheelTurn.FASTEST);
      this.at += this.v * h;
      left -= h;
    }
    return this.at;
  }
}

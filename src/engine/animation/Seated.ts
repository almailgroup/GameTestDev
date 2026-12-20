import * as THREE from "three";

/**
 * Sitting at the wheel: the pieces a driver's body is posed with, after the animation.
 *
 * - `reach`: two-bone IK (shoulder–elbow–wrist, hip–knee–ankle) with the elbow or knee pointing
 *   where it's told (a hand on a steering wheel keeps its elbow down and out; a seated knee points
 *   up), so arms never flip or twist through themselves.
 * - `orientHand` / `curlFingers`: the hand turned to hold a rim, a bar or a handle, its fingers
 *   closed round it.
 * - `wheelAngle`: the steering wheel's turn from the road wheels' (as a real car's steering ratio:
 *   full lock of the road wheels is the wheel's own lock, about one and a quarter turns).
 * - `SteeringHands`: where each hand is on the rim as it turns. Both hold it at 9 and 3; through a
 *   small turn they turn with it; past what a wrist can follow, one hand lets go and takes a new hold
 *   further round (hand over hand) while the other keeps the wheel; back near the straight, the rim
 *   slides through loose hands back to 9 and 3, as a driver lets it self-centre.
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

/** One hand on the rim: holding at `at` (radians round from its home, 9 or 3 o'clock, on the rim as it turns), or moving to a new hold. */
interface Hold {
  /** the rim's angle at this hand's hold, less the wheel's: where on the rim it holds (rim-fixed) */
  at: number;
  /** moving to a new hold: from (stationary angle), to (rim-fixed), how far (0 … 1) */
  move: { from: number; to: number; u: number } | null;
}

/**
 * Where each hand is on the steering wheel (see the file's notes). Angles are about the column, +
 * anticlockwise as the driver sees it (turning left), measured from each hand's home (9 o'clock for
 * the left, 3 for the right): with the wheel at `w` a hand holding at `at` is at `w + at` from home.
 */
export class SteeringHands {
  /** how far round from home each hand can follow the rim, radians: [toward the top, toward the bottom] */
  static readonly REACH = { up: 1.2, down: 1.05 };
  /** seconds a new hold takes (less when the wheel's turning fast) */
  static readonly MOVE = 0.3;
  /** how far past its reach a hand may be carried before the rim slips through it, radians */
  static readonly SLIP = 0.35;
  readonly holds: [Hold, Hold] = [{ at: 0, move: null }, { at: 0, move: null }];
  private last = 0;
  /** the wheel's angle when last updated */
  wheel = 0;

  /** Both hands at 9 and 3, the wheel at `w`. */
  reset(w = 0): void {
    this.wheel = this.last = w;
    for (const h of this.holds) { h.at = -w; h.move = null; }
  }

  /** Where hand `i` (0 left, 1 right) is now: its angle from home (stationary), and how far off the rim it's lifted (0 … 1). */
  hand(i: 0 | 1): { angle: number; lift: number } {
    const h = this.holds[i];
    if (!h.move) return { angle: this.wheel + h.at, lift: 0 };
    const u = h.move.u, e = u * u * (3 - 2 * u);
    const to = this.wheel + h.move.to;
    return { angle: h.move.from + (to - h.move.from) * e, lift: Math.sin(Math.PI * u) };
  }

  /** the range (stationary, from home) hand `i` can follow: for the left hand + is down the rim, for the right + is up it */
  private range(i: number): [number, number] {
    const R = SteeringHands.REACH;
    return i === 0 ? [-R.up, R.down] : [-R.down, R.up];
  }

  update(w: number, dt: number): void {
    const rate = dt > 0 ? (w - this.last) / dt : 0;
    this.last = w;
    this.wheel = w;
    // (a quick hand on a fast-turning wheel)
    const R = SteeringHands.MOVE / (1 + Math.abs(rate) / 6);
    this.holds.forEach(h => {
      if (!h.move) return;
      h.move.u = Math.min(1, h.move.u + dt / R);
      if (h.move.u >= 1) { h.at = h.move.to; h.move = null; }
    });
    for (const i of [0, 1] as const) {
      const h = this.holds[i], other = this.holds[1 - i]!;
      if (h.move) continue;
      const [lo, hi] = this.range(i), s = w + h.at;
      // past where the wrist can follow: let go and take a new hold back round the other way
      // (only while the other hand has the wheel)
      if ((s > hi || s < lo) && !other.move) {
        const to = s > hi ? lo + 0.25 : hi - 0.25;
        h.move = { from: s, to: to - w, u: 0 };
      } else if (s > hi + SteeringHands.SLIP || s < lo - SteeringHands.SLIP) {
        // (the other hand still moving and the wheel turning on: the rim slips through this one)
        h.at = THREE.MathUtils.clamp(s, lo - SteeringHands.SLIP, hi + SteeringHands.SLIP) - w;
      }
    }
    // at the straight, and not being turned: the rim slides back through the hands to 9 and 3
    if (Math.abs(w) < 0.3 && Math.abs(rate) < 1 && dt > 0) {
      const k = 1 - Math.exp(-dt * 2.2);
      for (const h of this.holds) if (!h.move) h.at += (-w - h.at) * k;
    }
  }
}

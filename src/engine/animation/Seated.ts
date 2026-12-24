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
 * - `SteeringHands`: where each hand is as the wheel turns: going round with the rim, letting go and
 *   taking a new hold hand over hand in a big turn, changing its hold now and then, or resting on the
 *   thigh with the other hand driving. One hand always has the wheel.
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

/** What one hand's doing, for the body to be posed by. */
export interface HandHold {
  /** where on the rim it is (or is on its way to or from): radians from home about the column, + anticlockwise as the driver sees it */
  angle: number;
  /** how far off the rim it's lifted, toward the driver, m */
  lift: number;
  /** how closed its fingers are, 0 … 1 (1: a grip) */
  grip: number;
  /** 0 on the wheel … 1 resting on the thigh */
  rest: number;
}

/** A way of holding the wheel while there's little to do: how far up from 9 and 3 each hand is, radians (− down; null: resting on the thigh). */
interface Hold { l: number | null; r: number | null; often: number; fast: number }
const HOLDS: readonly Hold[] = [
  { l: 0.05, r: 0.05, often: 2.4, fast: 3 },     // 9 and 3
  { l: 0.5, r: 0.45, often: 2, fast: 2.4 },      // 10 and 2
  { l: -0.6, r: -0.55, often: 1.8, fast: 1 },    // low, 8 and 4
  { l: 0.2, r: -0.85, often: 1.4, fast: 1 },     // one up, one down
  { l: 0.4, r: null, often: 2.6, fast: 0.8 },    // the left alone, at 10
  { l: 1.25, r: null, often: 1.3, fast: 0.3 },   // the left alone, over the top
  { l: null, r: 0.5, often: 1.8, fast: 0.6 },    // the right alone, at 2
];

/** a hand on its way from one hold to another */
interface Move { t: number; time: number; from: number; to: number; rest0: number; rest1: number; lift: number }
interface HandState { u: number; rest: number; grip: number; hold: number; move: Move | null; since: number }

/** eased at both ends, with no jolt at either */
const smoother = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/**
 * Where each hand is on the steering wheel, as people have them.
 *
 * A hand holding the rim goes round with it. When a turn takes it near the end of its reach and the
 * wheel's still going, it lets go, comes back over the rim and takes a new hold, the other hand
 * turning the wheel meanwhile: hand over hand. With the other hand busy, the rim slides through it
 * instead. One hand always has the wheel. Once the wheel's quiet they go back to an easy hold, and
 * every so often change it: 9 and 3, 10 and 2, low down, or one hand with the other resting on the
 * thigh, which comes back to help as soon as there's a proper turn to make.
 *
 * Inside, `u` is how far up from home (9 o'clock for the left, 3 for the right) a hand is, radians,
 * so both hands go by the same rules.
 */
export class SteeringHands {
  /** the furthest from home a hand goes, radians: toward the top, toward the bottom; and how near each other the two may be */
  static readonly REACH = { up: 1.4, down: 1.1, apart: 0.75 };
  /** the wheel's angle when last updated */
  wheel = 0;
  private rate = 0;
  /** seconds the wheel's been quiet, and till the next change of hold */
  private quiet = 0;
  private next = 5;
  private want: Hold = HOLDS[0]!;
  private readonly hands: [HandState, HandState] = [fresh(), fresh()];
  /** (a bar, not a wheel: both hands stay where they are on it) */
  bar = false;

  constructor(private readonly random: () => number = Math.random) { this.reset(); }

  /** Both hands on it at 9 and 3, the wheel at `w`. */
  reset(w = 0): void {
    this.wheel = w;
    this.rate = this.quiet = 0;
    this.want = HOLDS[0]!;
    this.next = 3 + this.random() * 5;
    for (const h of this.hands) Object.assign(h, fresh());
  }

  /** The wheel's at `w` now, `dt` on; `speed` the car's, m/s. */
  update(w: number, dt: number, speed = 0): void {
    const all = w - this.wheel;
    if (!(dt > 0)) { this.wheel = w; return; }
    // (small steps, so it's the same at any frame rate)
    const n = Math.max(1, Math.min(30, Math.ceil(dt / (1 / 120) - 1e-6)));
    for (let k = 0; k < n; k++) this.step(all / n, Math.min(dt, 0.25) / n, Math.abs(speed));
    this.wheel = w;
  }

  /** Both back to 9 and 3, now (about to get out). */
  home(dt: number): void {
    this.want = HOLDS[0]!;
    this.next = 5;
    this.quiet = 1;
    this.update(this.wheel, dt);
  }

  /** Where hand `i` (0 left, 1 right) is now. */
  hand(i: 0 | 1): HandHold {
    const h = this.hands[i], sign = i === 0 ? -1 : 1, m = h.move;
    if (this.bar) return { angle: this.wheel, lift: 0, grip: 1, rest: 0 };
    const off = m ? Math.sin(Math.PI * smoother(m.t)) : 0;
    return { angle: sign * h.u, lift: m ? m.lift * off : 0, grip: h.grip, rest: h.rest };
  }

  /** how far up hand `i` can go, for the other one */
  private top(i: 0 | 1): number {
    const o = this.hands[1 - i]!, R = SteeringHands.REACH;
    if ((o.move ? o.move.rest1 : o.rest) > 0.5) return R.up;
    return Math.min(R.up, Math.PI - R.apart - Math.max(o.u, o.move?.to ?? o.u));
  }

  /** has hand `i` the wheel: on it, its fingers round it */
  private has(i: 0 | 1): boolean { const h = this.hands[i]; return !h.move && h.rest < 0.01 && h.hold > 0.7; }

  private go(i: 0 | 1, to: number | null, time: number): void {
    const h = this.hands[i], R = SteeringHands.REACH;
    const u = to === null ? h.u : THREE.MathUtils.clamp(to, -R.down, Math.max(-R.down, this.top(i) - 0.05));
    // (off the thigh, or onto it: it's a longer way, and it's off the rim anyway)
    const far = to === null || h.rest > 0.5;
    // (no quicker than an arm goes, however far)
    h.move = { t: 0, time: far ? Math.max(0.5, time * 1.4) : Math.max(time, Math.abs(u - h.u) / 5), from: h.u, to: u, rest0: h.rest, rest1: to === null ? 1 : 0, lift: far ? 0.05 : 0.035 + 0.025 * Math.min(1, Math.abs(u - h.u) / 1.2) };
    h.since = 0;
  }

  private step(dw: number, dt: number, speed: number): void {
    const R = SteeringHands.REACH;
    this.rate += (dw / dt - this.rate) * (1 - Math.exp(-dt / 0.05));
    const rate = this.rate, w = this.wheel;
    this.quiet = Math.abs(rate) < 0.35 ? this.quiet + dt : 0;
    for (const i of [0, 1] as const) {
      const h = this.hands[i];
      h.since += dt;
      const m = h.move;
      if (m) {
        m.t = Math.min(1, m.t + dt / m.time);
        const k = smoother(m.t);
        h.u = m.from + (m.to - m.from) * k;
        h.rest = m.rest0 + (m.rest1 - m.rest0) * k;
        h.hold = 0;
        // (open on the way, closing as it gets there; lying easy on the thigh)
        const there = m.rest1 > 0.5 ? 0.3 : 1, open = m.rest1 > 0.5 ? 0.3 : 0.25;
        const g = m.t < 0.7 ? open : open + (there - open) * smoother((m.t - 0.7) / 0.3);
        h.grip += (g - h.grip) * (1 - Math.exp(-dt / 0.045));
        if (m.t >= 1) { h.move = null; h.since = 0; }
        continue;
      }
      if (h.rest > 0.5) { h.grip += (0.3 - h.grip) * (1 - Math.exp(-dt / 0.15)); continue; }
      h.hold = Math.min(1, h.hold + dt / 0.12);
      // with the rim, less and less as it nears the end of its reach: there it slides on through
      let du = (i === 0 ? -dw : dw) * smoother(h.hold);
      const room = du > 0 ? this.top(i) - h.u : h.u + R.down, slide = 1 - THREE.MathUtils.clamp(room / 0.4, 0, 1);
      du *= 1 - slide * slide;
      h.u += du;
      const loose = Math.min(1, Math.abs(rate) / 1.5) * slide;
      h.grip += (1 - 0.35 * loose - h.grip) * (1 - Math.exp(-dt / 0.08));
    }
    if (this.bar) return;
    // a proper turn: both hands to it
    const turning = Math.abs(w) > 0.6 || Math.abs(rate) > 1.6;
    if (turning && (this.want.l === null || this.want.r === null)) { this.want = HOLDS[0]!; this.next = 4 + this.random() * 6; }
    for (const i of [0, 1] as const) {
      const h = this.hands[i];
      if (h.move || !this.has((1 - i) as 0 | 1)) continue;
      const easy = i === 0 ? this.want.l : this.want.r;
      if (h.rest > 0.5) { if (easy !== null) { this.go(i, turning ? 0.1 : easy, turning ? 0.3 : 0.55); break; } continue; }
      const up = i === 0 ? -rate : rate;
      // hand over hand: at the end of its reach with the wheel still going, back the other way for more
      if (Math.abs(rate) > 0.7 && h.since > 0.12) {
        const quick = THREE.MathUtils.clamp(0.42 - 0.03 * Math.abs(rate), 0.26, 0.42);
        if (up < 0 && h.u < -0.72 * R.down) { this.go(i, 0.75, quick); break; }
        if (up > 0 && h.u > 0.8 * R.up) { this.go(i, -0.35, quick); break; }
      }
      // quiet again: back to an easy hold
      if (this.quiet > 0.35 && h.since > 0.35) {
        if (easy === null) { if (this.quiet > 0.9) { this.go(i, null, 0.6); break; } continue; }
        const off = Math.min(easy, this.top(i) - 0.05) - h.u;
        if (Math.abs(off) > 0.5) { this.go(i, easy, 0.5 + 0.1 * this.random()); break; }
        // (near enough: it slides along the rim to it)
        h.u += off * (1 - Math.exp(-dt * 1.6 * Math.min(1, (this.quiet - 0.35) / 0.6)));
      }
    }
    // and now and then another
    if (this.quiet > 0.5 && Math.abs(w) < 0.35) this.next -= dt;
    if (this.next <= 0) {
      this.next = 7 + this.random() * 13;
      const k = THREE.MathUtils.clamp((speed - 18) / 14, 0, 1), weigh = (h: Hold) => (h === this.want ? 0 : h.often + (h.fast - h.often) * k);
      let at = this.random() * HOLDS.reduce((a, h) => a + weigh(h), 0);
      this.want = HOLDS.find(h => (at -= weigh(h)) <= 0 && h !== this.want) ?? HOLDS[0]!;
    }
  }
}

function fresh(): HandState { return { u: 0, rest: 0, grip: 1, hold: 1, move: null, since: 9 }; }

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

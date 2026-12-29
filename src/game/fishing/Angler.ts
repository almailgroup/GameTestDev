import * as THREE from "three";
import { handsOf } from "../../engine/animation/Hands";
import { shapesOf } from "../../engine/animation/HandShape";
import { holdOf } from "../../engine/animation/HandHold";
import { orientHand, reach, setWorldQuaternion, turnWorld } from "../../engine/animation/Seated";
import type { Character } from "../../engine/character/Character";
import type { Rod } from "./Rod";

/**
 * How whoever's fishing holds the rod and what's on it, over whatever the body's doing: the right hand round the reel's seat, the left going
 * round with the crank, or on the butt for the cast, or holding up the fish; the back leant against a strong one. `undo` before the body's
 * animated, `apply` after.
 */
export interface Stance {
  /** the reel's seat from between the shoulders: ahead, to the right, up (m, for somebody 1.8 m tall) */
  ahead: number; right: number; up: number;
  /** the rod's rise over the level, and how far it's laid over to the left, rad */
  rise: number; over: number;
  /** the back leant (+ backward), and turned to the left, rad */
  back: number; twist: number;
  /** the left hand: on the crank, on the butt, holding the catch up (0 … 1 each, the rest hangs as it does) */
  crank: number; butt: number; lift: number;
}
export const STANCES = {
  /** reaching round behind for it */ away: { ahead: -0.1, right: 0.24, up: -0.5, rise: 0.5, over: -0.5, back: -0.05, twist: -0.25, crank: 0, butt: 0, lift: 0 },
  carry: { ahead: 0.25, right: 0.12, up: -0.31, rise: 0.92, over: 0.05, back: 0, twist: 0, crank: 0.9, butt: 0, lift: 0 },
  back: { ahead: 0.02, right: 0.16, up: 0.2, rise: 2.25, over: 0.05, back: 0.12, twist: -0.24, crank: 0, butt: 1, lift: 0 },
  forth: { ahead: 0.42, right: 0.06, up: 0.02, rise: 0.62, over: 0, back: -0.14, twist: 0.12, crank: 0, butt: 1, lift: 0 },
  wait: { ahead: 0.25, right: 0.1, up: -0.31, rise: 0.6, over: 0, back: 0.01, twist: 0, crank: 1, butt: 0, lift: 0 },
  fight: { ahead: 0.24, right: 0.09, up: -0.27, rise: 1.02, over: 0, back: 0.1, twist: 0, crank: 1, butt: 0, lift: 0 },
  lift: { ahead: 0.22, right: 0.17, up: -0.2, rise: 1.36, over: 0.08, back: 0.06, twist: -0.05, crank: 1, butt: 0, lift: 0 },
  hold: { ahead: 0.14, right: 0.3, up: -0.44, rise: 1.24, over: -0.32, back: 0.02, twist: -0.08, crank: 0, butt: 0, lift: 1 },
} as const satisfies Record<string, Stance>;
export type StanceName = keyof typeof STANCES;
const KEYS = Object.keys(STANCES.wait) as (keyof Stance)[];
/** how briskly he goes from one to another, 1/s: the cast's whipped */
const PACE: Record<StanceName, number> = { away: 6, carry: 6, back: 8.5, forth: 26, wait: 5.5, fight: 6.5, lift: 4.5, hold: 5 };

const F = new THREE.Vector3(), R = new THREE.Vector3(), U = new THREE.Vector3(), O = new THREE.Vector3(), D = new THREE.Vector3(), P = new THREE.Vector3(), V = new THREE.Vector3(), W = new THREE.Vector3(), POLE = new THREE.Vector3(), X = new THREE.Vector3(), Q = new THREE.Quaternion(), QH = new THREE.Quaternion(), M = new THREE.Matrix4();
const BONES = ["spine_01", "spine_02", "spine_03", "neck_01", "Head", "upperarm_l", "lowerarm_l", "hand_l", "upperarm_r", "lowerarm_r", "hand_r"] as const;

export class Angler {
  readonly now: Stance = { ...STANCES.away }; private readonly rate = Object.fromEntries(KEYS.map(k => [k, 0])) as unknown as Stance;
  want: StanceName = "away";
  /** 0 … 1: how much of it there is over what the body's doing */
  k = 0; shown = false;
  /** leant over to the left by the thumb, −1 … 1; how hard it's pulled, 0 … 1; where he looks (the world), or null */
  lean = 0; load = 0; looks: THREE.Vector3 | null = null;
  /** where the reel's seat is, and how the rod's turned; where the left hand holds the catch */
  readonly seat = new THREE.Vector3(); readonly rodQ = new THREE.Quaternion(); readonly fist = new THREE.Vector3();
  /** how far short of what they hold the hands fell, m */ readonly short = [0, 0];
  private readonly saved = new Map<THREE.Object3D, THREE.Quaternion>(); private t = 0; private leanK = 0; private loadK = 0; private pace = 5;
  constructor(private readonly c: Character) {}

  begin(): void { Object.assign(this.now, STANCES.away); for (const k of KEYS) this.rate[k] = 0; this.want = "away"; this.k = 0; this.lean = this.load = this.leanK = this.loadK = 0; this.pace = 5; }
  undo(): void { for (const [b, q] of this.saved) b.quaternion.copy(q); this.saved.clear(); }

  /** On by `dt`: toward how he's to stand. */
  step(dt: number): void {
    this.t += dt; const to = STANCES[this.want]; this.pace += (PACE[this.want] - this.pace) * Math.min(1, dt * 14); const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n, w = this.pace * 1.35;
    for (let i = 0; i < n; i++) for (const k of KEYS) { this.rate[k] += (w * w * (to[k] - this.now[k]) - 2 * w * this.rate[k]) * h; this.now[k] += this.rate[k] * h; }
    this.leanK += (this.lean - this.leanK) * Math.min(1, dt * 4.5); this.loadK += (this.load - this.loadK) * Math.min(1, dt * 6); this.k += ((this.shown ? 1 : 0) - this.k) * Math.min(1, dt * 9); if (!this.shown && this.k < 0.01) this.k = 0;
  }
  /** After the body's drawn as it stands: the back, then where the rod is, then the arms to it. */
  apply(rod: Rod): void {
    const c = this.c, k = this.k, s = this.now, b = (n: (typeof BONES)[number]) => c.bone(n) ?? null; if (k <= 0) return; for (const n of BONES) { const o = b(n); if (o && !this.saved.has(o)) this.saved.set(o, o.quaternion.clone()); } c.root.updateMatrixWorld(true);
    c.root.getWorldQuaternion(Q); F.set(0, 0, 1).applyQuaternion(Q); U.set(0, 1, 0).applyQuaternion(Q); R.set(-1, 0, 0).applyQuaternion(Q);
    const breathe = Math.sin(this.t * 1.35), back = (s.back + 0.17 * this.loadK) * k, twist = (s.twist + 0.22 * this.leanK) * k, tilt = -0.1 * this.leanK * k; const spine = [b("spine_01"), b("spine_02"), b("spine_03")];
    for (const j of spine) if (j) { turnWorld(j, R, back / 3); turnWorld(j, U, twist / 3); turnWorld(j, F, tilt / 3); }
    // (the eyes stay on the float, or on what's in his hand)
    const head = b("Head"), neck = b("neck_01"); if (head && neck) { let yaw = -twist * 0.8, pitch = -back * 0.8; if (this.looks) { head.getWorldPosition(P); V.subVectors(this.looks, P); const a = Math.atan2(-V.dot(R), V.dot(F)), e = Math.atan2(V.dot(U), Math.hypot(V.dot(F), V.dot(R))); yaw += THREE.MathUtils.clamp(a, -0.75, 0.75) * 0.75 * k; pitch += THREE.MathUtils.clamp(e, -0.6, 0.35) * 0.7 * k; } for (const j of [neck, head]) { turnWorld(j, U, yaw / 2); turnWorld(j, R, pitch / 2); } }
    const ul = b("upperarm_l"), ur = b("upperarm_r"); if (!ul || !ur) return; ul.getWorldPosition(O); ur.getWorldPosition(P); O.add(P).multiplyScalar(0.5);
    // the rod: out ahead of him, its tip nodding a little as he breathes, laid over against the fish
    const m = c.scale, rise = s.rise - 0.22 * Math.abs(this.leanK) * s.crank + 0.012 * breathe - 0.1 * this.loadK * s.crank, over = s.over + 0.85 * this.leanK; this.seat.copy(O).addScaledVector(F, (s.ahead - 0.05 * this.loadK) * m).addScaledVector(R, (s.right - 0.06 * this.leanK) * m).addScaledVector(U, (s.up + 0.004 * breathe) * m);
    D.copy(F).multiplyScalar(Math.cos(over)).addScaledVector(R, -Math.sin(over)); D.multiplyScalar(Math.cos(rise)).addScaledVector(U, Math.sin(rise)); V.copy(U).multiplyScalar(Math.cos(rise)).addScaledVector(F, -Math.sin(rise) * Math.cos(over)).addScaledVector(R, Math.sin(rise) * Math.sin(over)); X.crossVectors(V, D).normalize(); V.crossVectors(D, X); this.rodQ.setFromRotationMatrix(M.makeBasis(X, V, D));
    rod.rod.position.copy(this.seat); rod.rod.quaternion.copy(this.rodQ);
    // the right hand over the seat, the stem between its fingers: the palm on it from above and outside, the thumb along the top
    const g = shapesOf(c); this.hand(1, g?.[1] ?? null, this.seat, W.copy(V).multiplyScalar(-0.86).addScaledVector(X, 0.52), P.copy(X).multiplyScalar(0.86).addScaledVector(V, 0.52), "bar", k, POLE.copy(R).multiplyScalar(0.75).addScaledVector(U, -0.75).addScaledVector(F, -0.35));
    // the left
    const lift = s.lift * k, butt = s.butt * k, crank = s.crank * k, most = Math.max(lift, butt, crank); if (most > 0.01) {
      this.fist.copy(O).addScaledVector(F, 0.37 * m).addScaledVector(R, -0.16 * m).addScaledVector(U, (-0.1 + 0.005 * breathe) * m); const sum = lift + butt + crank, a = lift / sum, z = butt / sum, y = crank / sum; rod.knob(P); X.set(0, 0, 0).addScaledVector(P, y); rod.place(P.set(0, 0, -0.26), P); X.addScaledVector(P, z).addScaledVector(this.fist, a);
      const fing = W.set(0, 0, 0).addScaledVector(F, 0.85 * y).addScaledVector(D, 0.5 * y).addScaledVector(U, -0.15 * y), palm = V.set(0, 0, 0).addScaledVector(R, y); fing.addScaledVector(U, -0.45 * z).addScaledVector(R, 0.75 * z).addScaledVector(F, 0.6 * z).addScaledVector(F, 0.55 * a).addScaledVector(R, 0.85 * a); palm.addScaledVector(R, 0.5 * z).addScaledVector(F, -0.6 * z).addScaledVector(F, -0.85 * a).addScaledVector(R, 0.5 * a);
      this.hand(0, g?.[0] ?? null, P.copy(X), fing, palm, y > 0.5 ? "knob" : "bar", Math.min(1, most * 1.15), POLE.copy(R).multiplyScalar(-0.8).addScaledVector(U, -0.75).addScaledVector(F, -0.25));
    }
  }
  /** a hand's hold on what's at `at`, its fingers and palm turned so: the wrist put where that has it, the elbow out toward `pole` */
  private hand(side: 0 | 1, shape: Parameters<typeof holdOf>[0], at: THREE.Vector3, fingers: THREE.Vector3, palm: THREE.Vector3, what: "bar" | "knob", k: number, pole: THREE.Vector3): void {
    const c = this.c, s = side ? "r" : "l", up = c.bone(`upperarm_${s}`), low = c.bone(`lowerarm_${s}`), hand = c.bone(`hand_${s}`); if (!up || !low || !hand || k <= 0.01) return; const h = holdOf(shape, c.scale, what, side === 0), was = hand.getWorldPosition(new THREE.Vector3()), wasQ = hand.getWorldQuaternion(new THREE.Quaternion());
    orientHand(hand, s, fingers, palm); hand.getWorldQuaternion(QH); const to = X.copy(h.at).applyQuaternion(QH).add(at); QH.multiply(h.turn); to.lerpVectors(was, to.clone(), k); QH.slerpQuaternions(wasQ, QH.clone(), k); this.short[side] = reach(up, low, hand, to, pole); setWorldQuaternion(hand, QH); const hands = handsOf(c); hands.unwring(side); hands.set(side, h.angles, k);
  }
}

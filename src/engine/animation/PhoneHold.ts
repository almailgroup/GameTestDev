import * as THREE from "three";
import { type Hold, take, type Taking, type Thing, Touching } from "./Grasp";
import { type HandAngles, type HandShape, LEAST, MOST, THUMB, THUMB_OUT, THUMB_ROLL } from "./HandShape";

/**
 * A phone in one hand, as people hold one: its back across the fingers' middle parts, their ends round its far edge,
 * its near edge in the crook of the thumb, the little finger low down under its weight, and the thumb free over the
 * screen: `thumbAt` has it anywhere there, touching or just off it.
 *
 * In the phone's own frame: x to the right of the screen, y up it, z out of it; its middle the origin; metres.
 */
export interface Size { w: number; h: number; d: number }

/** a slab with its edges rounded, `r` */
export function slab(s: Size, r = s.d * 0.42): Thing {
  const x0 = s.w / 2 - r, y0 = s.h / 2 - r, z0 = s.d / 2 - r;
  return {
    distance(x, y, z) {
      const a = Math.abs(x) - x0, b = Math.abs(y) - y0, c = Math.abs(z) - z0, m = Math.max(a, b, c);
      return m < 0 ? m - r : Math.hypot(Math.max(0, a), Math.max(0, b), Math.max(0, c)) - r;
    },
  };
}

const deg = Math.PI / 180;
/** how far up across its back the fingers point, and how far round behind it the palm's turned, so that it lies on the fingers and not flat in the palm */
const UP = 50 * deg, ROUND = 28 * deg;
/** the places over the screen the thumb's worked out for (across from the hand's side, and up), as shares of the phone's width and height */
const ACROSS = [0.56, 0.4, 0.2, 0, -0.2, -0.42], ALONG = [-0.42, -0.28, -0.14, -0.03, 0.08, 0.2, 0.32];
/** how far off the glass it waits, m */
const OFF = 0.011;
/** how far into the glass its skin may be let, m (flesh gives) */
const DIP = 0.0006;
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4(), P = new THREE.Vector3(), N = new THREE.Vector3();

/** An ordinary right hand and a phone, where there's no hand to work it out from (seen from far off): the wrist and the hand's turn in the phone's frame. */
export const IN_HAND_AT = new THREE.Vector3(0.0736, -0.1225, 0.0105), IN_HAND_TURN = new THREE.Quaternion(-0.3954, 0.5862, 0.0739, 0.7032).normalize();

export class PhoneHold {
  /** the wrist and the hand in the phone's frame, and the phone in the hand's */
  readonly hold: Hold;
  readonly inPhone = new THREE.Matrix4();
  readonly inHand = new THREE.Matrix4();
  /** the thumb's five angles at each of the places, off the glass and on it */
  private readonly table: Float32Array[] = [];
  private made = 0;
  private readonly touching: Touching;
  private readonly side: 1 | -1;

  constructor(private readonly hand: HandShape, scale: number, readonly size: Size) {
    const o = (this.side = hand.left ? -1 : 1), thing = slab(size);
    // the way the fingers point, up and across behind it; the palm toward it, turned in from its near side
    Y.set(-o * Math.cos(UP), Math.sin(UP), 0);
    N.set(0, 0, 1);
    X.copy(N).multiplyScalar(Math.cos(ROUND)).addScaledVector(Y, Math.sin(ROUND));
    Y.multiplyScalar(Math.cos(ROUND)).addScaledVector(N, -Math.sin(ROUND));
    if (!hand.left) X.negate();
    Z.crossVectors(X, Y);
    const how: Taking = {
      turn: new THREE.Quaternion().setFromRotationMatrix(M.makeBasis(X, Y, Z)), on: new THREE.Vector3(o * -0.004, -0.03, 0), along: 0.97, across: 0,
      spread: [0.05, 0.01, -0.03, -0.12], open: [0, 0.4, 0.25, 0, 0.55, 0.35, 0, 0.6, 0.4, 0, 0.55, 0.35],
      thumb: { way: Y, still: true, from: [-0.35, 0.15, 0.1, 0.25, 0] }, press: 0.0004,
    };
    this.hold = take(hand, scale, thing, how);
    this.inPhone.compose(this.hold.at, this.hold.turn, new THREE.Vector3(1, 1, 1));
    this.inHand.copy(this.inPhone).invert();
    this.touching = new Touching(hand, scale, thing);
    this.touching.at.copy(this.hold.at); this.touching.turn.copy(this.hold.turn);
  }

  /** Work out one more of the thumb's places (true: they're all there). */
  more(): boolean {
    const all = ACROSS.length * ALONG.length * 2;
    if (this.made >= all) return true;
    const n = this.made++, on = n % 2, place = n >> 1, i = place % ACROSS.length, j = (place / ACROSS.length) | 0;
    // (from the ones beside and below: a thumb on its way from one to the next never swings about)
    const beside = i ? this.table[n - 2] : undefined, below = j ? this.table[n - ACROSS.length * 2] : undefined;
    const from = on ? this.table[n - 1]! : beside && below ? beside.map((v, k) => (v + below[k]!) / 2) : beside ?? below ?? Float32Array.from([-0.2, 0.2, 0.2, 0.3, 0]);
    this.table.push(this.reach(from, ACROSS[i]! * this.side * this.size.w, ALONG[j]! * this.size.h, on ? 0 : OFF));
    return this.made >= all;
  }

  /** the thumb's end put there on the glass, or that far off it */
  private reach(from: Float32Array, x: number, y: number, off: number): Float32Array {
    const { hand, hold } = this, t = this.touching, a = hold.angles.slice() as HandAngles, on = [THUMB, THUMB + 1, THUMB + 2, THUMB_OUT, THUMB_ROLL], z = this.size.d / 2 + off;
    on.forEach((k, n) => { a[k] = from[n]!; });
    hand.pose(a);
    const out = hand.at[THUMB + 2]!.length();
    const cost = (): number => {
      hand.pose(a, 4);
      const e = hand.posed[THUMB + 2]!;
      // its pad: most of the way along the last part, on the side it bends to
      P.setFromMatrixPosition(e).addScaledVector(Y.setFromMatrixColumn(e, 1), out * 0.85).addScaledVector(Z.setFromMatrixColumn(e, 2), 0.0075).multiplyScalar(t.scale).applyQuaternion(t.turn).add(t.at);
      Z.applyQuaternion(t.turn); Y.applyQuaternion(t.turn);
      const dx = (P.x - x) * 1000, dy = (P.y - y) * 1000;
      let k = (dx * dx + dy * dy) * 0.25 + Math.max(0, z - P.z) * 1e6 * Math.max(0, z - P.z) * 0.3;
      // (the pad to the glass, coming down on it at a slant, not lying along it nor on its tip)
      k += (1 + Z.z) * 12 + Math.max(0, -0.2 - Y.z - 0.5) * 20 + Math.max(0, Y.z - 0.05) * 60;
      // (its skin just touching, or that far off, whatever its thickness; nothing of it in the phone)
      for (let j = 0; j < 3; j++) { const d = (t.least(t.few[THUMB + j]!) - (j ? Math.min(off, 0.004) : -0.002)) * 1000; if (d < 0) k += d * d * (j ? 6 : 3); else if (j === 2) k += (d - (off - Math.min(off, 0.004)) * 1000) ** 2 * 0.3; }
      for (let n = 0; n < 5; n++) k += ((a[on[n]!]! - 0.25 * [-0.1, 0.25, 0.35, 0.35, 0][n]! - 0.75 * from[n]!) / (MOST[on[n]!]! - LEAST[on[n]!]!)) ** 2 * 60;
      return k;
    };
    const look = (first: number) => {
      let now = cost();
      for (let step = first; step > 0.006; step /= 1.8) for (let go = 0; go < 2; go++) for (const i of on) for (const s of [1, -1]) {
        const was = a[i]!;
        a[i] = Math.min(MOST[i]!, Math.max(LEAST[i]!, was + s * step));
        const c = cost();
        if (c < now - 1e-6) { now = c; break; }
        a[i] = was;
      }
      hand.pose(a, 4);
      return now;
    };
    // (from where it was for the place beside this one; and from high over the glass, for fear of the first way in being a dead end)
    const one = look(0.3), kept = on.map(i => a[i]!);
    if (off) {
      on.forEach((k, n) => { a[k] = [0.35, 0.2, 0.15, 0.7, 0.5][n]!; });
      if (look(0.3) > one * 0.6) { on.forEach((k, n) => { a[k] = kept[n]!; }); hand.pose(a, 4); }
    }
    for (let again = 0; again < 4; again++) {
      let more = false;
      for (let j = 1; j < 3; j++) more = t.missed(THUMB + j, 0.0008) || more;
      if (!more) break;
      look(0.05);
    }
    return Float32Array.from(on, i => a[i]!);
  }

  /** The thumb's five angles for a place on the glass (the phone's frame, m), `press` 0 waiting over it … 1 on it: put into `a` (a whole hand's). */
  thumbAt(x: number, y: number, press: number, a: HandAngles): void {
    while (!this.more());
    this.mix(x, y, press, a);
    if (press < 0.05) return;
    // (between two of the places it was worked out for, its end can dip into the glass: then not quite so far down)
    let d0 = 0, p = press, d = this.off(a);
    for (let n = 0; n < 6 && d < -DIP * 1.4; n++) {
      if (!n) { this.mix(x, y, 0, a); d0 = Math.max(0.001, this.off(a)); }
      p *= (d0 + DIP * 0.7) / (d0 - d);
      this.mix(x, y, p, a);
      d = this.off(a);
    }
  }
  /** how far off the phone the thumb's last two parts are, m */
  private off(a: HandAngles): number { this.hand.pose(a, 4); const t = this.touching, few = this.hand.all; return Math.min(t.least(few[THUMB + 1]!), t.least(few[THUMB + 2]!)); }
  private mix(x: number, y: number, press: number, a: HandAngles): void {
    const u = spot(ACROSS, (x * this.side) / this.size.w), v = spot(ALONG, y / this.size.h), w = ACROSS.length;
    const i = Math.min(w - 2, Math.floor(u)), j = Math.min(ALONG.length - 2, Math.floor(v)), fu = u - i, fv = v - j;
    for (let n = 0; n < 5; n++) {
      let k = 0;
      for (let c = 0; c < 8; c++) k += this.table[((j + ((c >> 1) & 1)) * w + i + (c & 1)) * 2 + (c >> 2)]![n]! * (c & 1 ? fu : 1 - fu) * ((c >> 1) & 1 ? fv : 1 - fv) * (c >> 2 ? press : 1 - press);
      a[n < 3 ? THUMB + n : n === 3 ? THUMB_OUT : THUMB_ROLL] = k;
    }
  }
}

/** where along a list of places (in order) something is, counted in places */
function spot(list: readonly number[], x: number): number {
  const up = list[1]! > list[0]!, n = list.length;
  for (let i = 0; i < n - 1; i++) {
    const a = list[i]!, b = list[i + 1]!;
    if (up ? x <= b : x >= b) return Math.max(0, i + (x - a) / (b - a));
  }
  return n - 1;
}

const HOLDS = new WeakMap<HandShape, PhoneHold>();
/** How this hand holds a phone of that size: worked out once, and kept. */
export function phoneHold(hand: HandShape, scale: number, size: Size): PhoneHold {
  let h = HOLDS.get(hand);
  if (!h || h.size.w !== size.w || h.size.h !== size.h || h.size.d !== size.d) HOLDS.set(hand, (h = new PhoneHold(hand, scale, size)));
  return h;
}

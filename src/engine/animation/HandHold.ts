import * as THREE from "three";
import type { RimShape } from "../../world/traffic/rimShape";
import { type Hold, onRim, rimFrame, take, taking, type Taking, type Thing, turnOnRim } from "./Grasp";
import { ANGLES, type HandAngles, type HandShape, SIDE, THUMB, THUMB_OUT, THUMB_ROLL } from "./HandShape";

/**
 * Hands on things, frame by frame: which hold a hand has, and how it eases from one to the next. The holds
 * themselves are worked out by Grasp.ts, once each, and kept with the hand they're for.
 */

/** a hand closed round a wheel, as most are: for hands too far off to be worked out */
const STOCK = angles([0.7, 0.95, 0.5, 0.85, 0.95, 0.5, 0.95, 0.85, 0.5, 1, 0.75, 0.45], [-0.5, 0.2, 0.18], 0.2);
/** and one let go of it, on its way somewhere: open, but not stiff */
const LOOSE = angles([0.28, 0.42, 0.22, 0.32, 0.48, 0.25, 0.38, 0.5, 0.25, 0.42, 0.46, 0.22], [-0.2, 0.15, 0.12], 0.1);
function angles(fingers: readonly number[], thumb: readonly number[], out: number, roll = 0): HandAngles {
  const a = new Float32Array(ANGLES);
  a.set(fingers); a.set(thumb, THUMB); a.set([0.03, 0, -0.03, -0.07], SIDE);
  a[THUMB_OUT] = out; a[THUMB_ROLL] = roll;
  return a;
}
/** which finger an angle's of */
const OF = Array.from({ length: ANGLES }, (_, i) => (i < 15 ? (i / 3) | 0 : i < 19 ? i - 15 : 4));
/** how long each finger takes to follow, s: the little finger's first to close, the first finger last */
const LAG = [0.085, 0.07, 0.056, 0.046, 0.075];

// ---- a wheel -------------------------------------------------------------------------------------

const deg = Math.PI / 180;
/** the ways a hand may be laid on a rim: how far round it (`turnOnRim`), and how slanted */
const ROLL = [5, 20, 35, 50, 65, 80, 95, 110].map(d => d * deg), TILT = [-14, 0, 14, 28, 40].map(d => d * deg);
/** how far round the wheel one hold does for */
const EVERY = 3 * deg, WAYS = ROLL.length * TILT.length * 2;
const F = new THREE.Vector3(), P = new THREE.Vector3(), QA = new THREE.Quaternion(), QB = new THREE.Quaternion(), QR = new THREE.Quaternion();

/** How uncomfortable a wrist is: `fore`, the way the forearm points, in the hand's own frame. */
function strain(fore: THREE.Vector3, left: boolean): number {
  const y = Math.max(0.05, fore.y), bend = Math.atan2(fore.x * (left ? 1 : -1), y) / (42 * deg), side = Math.atan2(fore.z, y) / (17 * deg);
  // (up to 35° is nothing much; past that, more and more)
  return bend * bend + Math.max(0, Math.abs(bend) - 0.83) ** 2 * 14 + side * side + (fore.y < 0.2 ? 20 : 0);
}

/** what's been worked out for a hand on a rim, by where and how */
const DONE = new WeakMap<HandShape, WeakMap<RimShape, Map<number, Hold>>>();

/** One hand on a wheel, or coming and going from it. */
export class WheelHand {
  private roll = -1;
  private tilt = -1;
  private key = -1;
  private hand: HandShape | null = null;
  private rim: RimShape | null = null;
  private job: { key: number; steps: Generator<undefined, Hold> } | null = null;
  private hold: Hold | null = null;
  /** as it is now: the wrist and the hand's turn in the rim's frame where it is, and its fingers */
  readonly at = new THREE.Vector3();
  readonly turn = new THREE.Quaternion();
  readonly angles: HandAngles = new Float32Array(LOOSE);
  private fresh = true;

  constructor(private readonly left: boolean) {}

  /** Not on the wheel for a while: the next hold's taken up at once, not eased to. */
  forget(): void { this.fresh = true; this.job = null; }

  /**
   * `dt` on. The rim at `angle` (the wheel's own frame); `fore`, the way the forearm points there now (the rim's frame);
   * `grip` 0 … 1 how closed, `loose` with the thumb open along it; `hand` null: too far off to be worked out, only laid there.
   */
  update(dt: number, hand: HandShape | null, scale: number, rim: RimShape, angle: number, fore: THREE.Vector3, grip: number, loose = false): void {
    // how it's best laid on: the wrist as straight as may be, and no change for a little better
    {
      let least = Infinity, r = 0, t = 0;
      for (let i = 0; i < ROLL.length; i++) for (let j = 0; j < TILT.length; j++) {
        const roll = ROLL[i]!, tilt = TILT[j]!;
        F.copy(fore).applyQuaternion(turnOnRim(this.left, roll, tilt, QA).invert());
        const k = strain(F, this.left) + ((roll - 0.8) / 0.55) ** 2 + ((tilt - 0.26) / 0.36) ** 2 - (!this.fresh && i === this.roll && j === this.tilt ? 0.3 : 0);
        if (k < least) { least = k; r = i; t = j; }
      }
      this.roll = r; this.tilt = t;
    }
    if (hand && (this.fresh || grip > 0.3 || !this.hold)) {
      // (the place it's at, till it's well out of it)
      const every = Math.round((Math.PI * 2) / EVERY), at = (((Math.round(angle / EVERY) % every) + every) % every), key = ((at * ROLL.length + this.roll) * TILT.length + this.tilt) * 2 + (loose ? 1 : 0);
      const was = this.key < 0 ? -1 : Math.floor(this.key / WAYS), off = was < 0 ? Infinity : Math.abs((((angle / EVERY - was + every * 1.5) % every) + every) % every - every / 2);
      const same = this.hand === hand && this.rim === rim && this.key % WAYS === key % WAYS && off < 0.8;
      if (!same && this.job?.key !== key) {
        let of = DONE.get(hand);
        if (!of) DONE.set(hand, (of = new WeakMap()));
        let done = of.get(rim);
        if (!done) of.set(rim, (done = new Map()));
        const had = done.get(key);
        if (had) { this.hold = had; this.key = key; this.hand = hand; this.rim = rim; this.job = null; }
        else if (!this.job || this.hand !== hand || this.rim !== rim) {
          const [thing, how] = onRim(hand, rim, at * EVERY, ROLL[this.roll]!, TILT[this.tilt]!, loose), kept = done;
          this.job = { key, steps: (function* () { const h = yield* taking(hand, scale, thing, how); if (kept.size > 400) kept.clear(); kept.set(key, h); return h; })() };
          this.hand = hand; this.rim = rim;
        }
      }
      while (this.job) {
        const r = this.job.steps.next();
        // (a bit of it a frame: till the first is done the hand's laid there by rule, and eases into it)
        if (r.done) { this.hold = r.value; this.key = this.job.key; this.job = null; } else break;
      }
    }
    const h = this.hold;
    turnOnRim(this.left, ROLL[this.roll]!, TILT[this.tilt]!, QA);
    // (as it was worked out; the same hold turned round the rim, while the next is)
    if (hand && h) P.copy(h.at).applyQuaternion(QB.copy(h.turn).invert()).applyQuaternion(QA);
    else {
      // (laid there by rule: the wrist back from it along the fingers, and off the palm)
      P.set((this.left ? -1 : 1) * 0.034 * scale, -0.08 * scale, 0).applyQuaternion(QA);
    }
    const now = this.fresh ? 1 : 1 - Math.exp(-dt / 0.07), full = (hand && h ? h.angles : STOCK), g = THREE.MathUtils.clamp((grip - 0.25) / 0.75, 0, 1);
    this.at.lerp(P, now);
    this.turn.slerp(QA, now);
    for (let i = 0; i < ANGLES; i++) {
      const k = this.fresh ? 1 : 1 - Math.exp(-dt / LAG[OF[i]!]!);
      this.angles[i]! += (LOOSE[i]! + (full[i]! - LOOSE[i]!) * g - this.angles[i]!) * k;
    }
    this.fresh = false;
  }

  /** Where the wrist is and how the hand's turned, in the wheel's own frame, at `angle` on the rim and lifted off it by `lift`, m: toward the driver, and out clear of it. */
  place(rim: RimShape, angle: number, lift: number, at: THREE.Vector3, turn: THREE.Quaternion): void {
    rimFrame(rim, angle, at, QR);
    at.add(P.set(this.at.x + lift * 0.9, this.at.y, this.at.z + lift).applyQuaternion(QR));
    turn.copy(QR).multiply(this.turn);
  }
}

// ---- everything else -----------------------------------------------------------------------------

/** how round what a resting hand lies on is, m: a leg in trousers; a robe drawn across both */
const THIGH = 0.084, LAP = 0.17;

/** What else there is to hold, all of it lying across the hand's own frame (fingers y, the thumb's side z), its middle where the hand's sent. */
export type Held = "bar" | "pull" | "knob" | "flat" | "thigh" | "lap" | "cloth";

/** how big a gear lever's knob is (half), m */
export const KNOB = 0.026;

/** a rod through the middle, `slant` radians from straight across toward the fingers, `r` thick (half) */
const rod = (r: number, slant: number): Thing => {
  const s = Math.sin(slant), c = Math.cos(slant);
  return { distance: (x, y, z) => Math.hypot(x, y * c - z * s) - r };
};

function held(what: Held, o: 1 | -1): [Thing, Omit<Taking, "turn" | "on">] {
  switch (what) {
    // (a quad's grip: the thumb round under it)
    case "bar": return [rod(0.0165, 0.18), { along: 0.86, across: 0, thumb: { way: new THREE.Vector3(o * 0.8, 0.25, 0.55), from: [0.1, 0.2, 0.3, 0.6, 0] } }];
    // (a door's handle: hooked over the fingers, the palm off it, the thumb easy)
    case "pull": return [rod(0.0095, 0.05), { along: 0.99, across: 0, off: 0.016, open: [0.25, 0.7, 0.35, 0.25, 0.75, 0.35, 0.3, 0.75, 0.35, 0.35, 0.7, 0.35], thumb: { way: new THREE.Vector3(o * 0.3, 0.8, 0.4), still: true, from: [0.15, 0.2, 0.25, 0.15, 0] } }];
    case "knob": return [{ distance: (x, y, z) => Math.hypot(x, y, z) - KNOB }, { along: 0.86, across: 0.004, thumb: { way: new THREE.Vector3(o * 0.75, 0.4, 0.45), from: [0, 0.2, 0.3, 0.4, 0] } }];
    // (the middle of a wheel, pressed with the heel of the hand)
    case "flat": return [{ distance: x => -x * o }, { along: 0.5, across: 0, spread: [-0.01, 0, 0.01, 0.02], thumb: { way: new THREE.Vector3(0, 0.7, 0.7) } }];
    // (lying on a leg, the fingers down its inner side)
    case "thigh": case "lap": return [rod(what === "lap" ? LAP : THIGH, Math.PI / 2 - 0.32), { along: 0.7, across: 0, spread: [-0.07, -0.01, 0.05, 0.12], open: [0.06, 0.34, 0.16, 0.08, 0.38, 0.18, 0.12, 0.42, 0.2, 0.16, 0.4, 0.2], thumb: { way: new THREE.Vector3(o * (what === "lap" ? -0.22 : 0.2), 0.86, 0.46) } }];
    case "cloth": return [rod(0.02, 0.1), { along: 0.9, across: 0, thumb: { way: new THREE.Vector3(o * 0.6, 0.6, 0.5), from: [0.2, 0.3, 0.4, 0.4, 0] } }];
  }
}

const HELD = new WeakMap<HandShape, Map<Held, Hold>>();
const PLAIN = new Map<Held, Hold>();
/** How this hand holds that (`hand` null: too far off to matter, near enough): the wrist from the middle of it, the hand's own frame there. */
export function holdOf(hand: HandShape | null, scale: number, what: Held, left: boolean): Hold {
  if (!hand) {
    let h = PLAIN.get(what);
    if (!h) PLAIN.set(what, (h = { at: new THREE.Vector3(-0.03, -0.092, 0), turn: new THREE.Quaternion(), angles: what === "flat" || what === "thigh" || what === "lap" ? LOOSE : STOCK }));
    h.at.x = left ? -0.03 : 0.03;
    return h;
  }
  let of = HELD.get(hand);
  if (!of) HELD.set(hand, (of = new Map()));
  let h = of.get(what);
  if (!h) {
    const [thing, how] = held(what, left ? 1 : -1);
    of.set(what, (h = take(hand, scale, thing, { ...how, turn: new THREE.Quaternion(), on: new THREE.Vector3() })));
    // (what's aimed at is the top of the leg, not the middle of it)
    if (what === "thigh" || what === "lap") h.at.x += (left ? 1 : -1) * (what === "lap" ? LAP : THIGH);
    // (the thumb lying beside the hand, not pressed down into what's soft)
    if (what === "lap") h.angles[THUMB]! -= 0.18;
  }
  return h;
}

/** Ease `a` toward `to`, finger by finger. */
export function follow(a: HandAngles, to: ArrayLike<number>, dt: number): void {
  for (let i = 0; i < ANGLES; i++) a[i]! += (to[i]! - a[i]!) * (1 - Math.exp(-dt / LAG[OF[i]!]!));
}

// ---- the forearm ---------------------------------------------------------------------------------

/**
 * A forearm turned over along its length, not all at the wrist: `share` of how far the hand's turned about it (from how
 * it lies in the body as made, `flat`) is put in the forearm. The hand stays as it is.
 */
export function shareTwist(fore: THREE.Object3D, hand: THREE.Object3D, flat: THREE.Quaternion, share = 0.55): void {
  P.copy(hand.position).normalize();
  // the turn from the made pose to now, and the part of it that's about the forearm
  QA.copy(hand.quaternion).multiply(QB.copy(flat).invert());
  const s = QA.x * P.x + QA.y * P.y + QA.z * P.z, angle = 2 * Math.atan2(QA.w < 0 ? -s : s, Math.abs(QA.w)) * share;
  if (Math.abs(angle) < 1e-4) return;
  QB.setFromAxisAngle(P, angle);
  fore.quaternion.multiply(QB);
  hand.quaternion.premultiply(QB.invert());
  fore.updateMatrixWorld(true);
}

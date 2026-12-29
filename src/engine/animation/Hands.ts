import * as THREE from "three";
import type { Character } from "../character/Character";
import { shareTwist } from "./HandHold";
import { ANGLES, type HandAngles, jointTurn, MOST } from "./HandShape";

/**
 * Fingers, one hand at a time, each joint by its own angle from the hand laid flat: a hand at rest (every finger
 * a little more closed than the one before it, the first nearly straight, the thumb along its side), and a hand
 * round something. Said as places to be, not as so much more than the clip has: the clips' own are a runner's
 * half fist, and more of that is a claw.
 */

/** What a hand has in it: nothing, a bag's handle, a phone to read, a cup, a string of beads, a strap at the shoulder; or it's open, or points, or pulls through water. */
export type Grip = "rest" | "fist" | "handle" | "phone" | "cup" | "finjan" | "beads" | "strap" | "open" | "point" | "paddle" | "flat" | "thumb" | "pinch";

/** A hand by its angles (HandShape.ts), said in degrees: knuckle, middle and tip of the four fingers, the thumb's three, how the fingers are spread, and the thumb's swing out of the palm and roll. */
const hand = (index: number[], middle: number[], ring: number[], pinky: number[], thumb: number[], spread: number[], out: number, roll: number): HandAngles =>
  Float32Array.from([...index, ...middle, ...ring, ...pinky, ...thumb, ...spread, out, roll], d => (d * Math.PI) / 180);

export const SHAPES: Record<Grip, HandAngles> = {
  rest: hand([12, 24, 9], [18, 30, 12], [24, 33, 14], [29, 33, 14], [-12, 17, 14], [-3, 0, 2, 5], -2, 12),
  fist: hand([80, 96, 58], [84, 100, 60], [87, 100, 60], [88, 96, 58], [28, 40, 46], [0, 0, 2, 5], 34, 30),
  // (hooked over the fingers, not squeezed; the thumb resting on the first)
  handle: hand([34, 86, 38], [38, 90, 40], [42, 90, 40], [46, 86, 38], [4, 26, 30], [0, 0, 1, 3], 24, 20),
  // (across the fingers, their ends round its far edge, the thumb over the screen: PhoneHold.ts's own, for an ordinary hand)
  phone: hand([33, 23, 14], [31, 32, 20], [34, 34, 23], [41, 32, 20], [2, 16, 8], [3, 1, -2, -7], 24, 44),
  // (a glass's side against the fingers' middles, the thumb round the near side of it)
  cup: hand([20, 50, 8], [24, 54, 8], [28, 46, 8], [28, 30, 8], [-1, 31, 0], [2, 0, -2, -4], 33, -23),
  // (a finjan or a tea glass, half as wide: the fingers further round it)
  finjan: hand([27, 57, 20], [31, 62, 20], [35, 56, 20], [36, 42, 16], [4, 36, 10], [1, 0, -1, -3], 33, -20),
  beads: hand([26, 40, 24], [33, 46, 28], [48, 58, 32], [54, 58, 32], [14, 20, 22], [2, 0, 0, 0], 22, 20),
  // (talking, giving, held up to somebody: open and easy; and one finger out at something, the rest folded)
  open: hand([8, 13, 6], [11, 17, 8], [14, 19, 9], [15, 17, 8], [-14, 10, 8], [5, 1, -3, -8], 8, 6),
  point: hand([8, 10, 5], [66, 82, 46], [74, 88, 48], [78, 84, 46], [16, 30, 36], [1, 0, 1, 3], 34, 26),
  // (pressed on something, or held up to somebody: straight and a little apart; a fist with the thumb up; the five fingertips together)
  flat: hand([4, 7, 4], [5, 8, 4], [6, 9, 5], [7, 9, 5], [-14, 6, 4], [6, 1, -4, -10], 2, 6),
  thumb: hand([80, 96, 58], [84, 100, 60], [87, 100, 60], [88, 96, 58], [-20, -4, -8], [0, 0, 2, 5], -8, 0),
  pinch: hand([74, 46, 16], [74, 46, 16], [70, 46, 16], [74, 35, 6], [26, 19, -4], [13, -2, -7, -13], 40, 0),
  // (swimming: a hand to pull water with, nearly flat, the fingers together)
  paddle: hand([8, 11, 5], [9, 13, 6], [11, 14, 6], [13, 13, 6], [-14, 10, 8], [-2, 0, 1, 4], 2, 8),
  strap: hand([44, 52, 34], [48, 56, 36], [52, 56, 36], [54, 52, 34], [16, 26, 28], [1, 0, 0, 1], 24, 20),
};
/** a little more or less of the rest's curl in each finger, for one person's hand */
const OWN = 0.1;
/** the left hand's a little more open than the right, and its first finger straighter: nobody's two hang alike */
export const LEFT = [0.8, 0.94, 0.9, 1.04, 1.1];
const FINGERS = ["index", "middle", "ring", "pinky", "thumb"] as const;
const M = new THREE.Matrix4(), I = new THREE.Matrix4(), P = new THREE.Vector3(), S = new THREE.Vector3();

/**
 * Where what's held sits, from the wrist, m for a hand of ordinary size: [out from the palm, along the fingers, toward
 * the first finger]. A handle runs along the knuckles (the last of the three); a phone lies on the
 * fingers, its long side toward the first (this is its middle).
 */
export const GRIPS = { handle: [0.022, 0.117, -0.006], phone: [0.056, 0.1246, 0.0215], cup: [0.057, 0.105, 0.012], finjan: [0.05, 0.102, 0.012], beads: [0.044, 0.128, 0.028], strap: [0.03, 0.108, 0] } as const;

/** Where that is in the world, for this hand (its bone up to date): `left` or right, a body `s` times the ordinary size. */
export function gripAt(hand: THREE.Object3D, left: boolean, what: keyof typeof GRIPS, s: number, out: THREE.Vector3): THREE.Vector3 {
  const m = hand.matrixWorld.elements, k = s / (Math.sqrt(m[0]! * m[0]! + m[1]! * m[1]! + m[2]! * m[2]!) || 1), g = GRIPS[what], x = g[0] * (left ? k : -k), y = g[1] * k, z = g[2] * k;
  return out.set(m[12]! + m[0]! * x + m[4]! * y + m[8]! * z, m[13]! + m[1]! * x + m[5]! * y + m[9]! * z, m[14]! + m[2]! * x + m[6]! * y + m[10]! * z);
}

const ALL = new WeakMap<Character, Hands>();
/** The hands of `c`: one pair, whoever asks. */
export function handsOf(c: Character): Hands {
  let h = ALL.get(c);
  if (!h) ALL.set(c, (h = new Hands(c)));
  return h;
}

export class Hands {
  private from: THREE.Object3D | undefined;
  /** left, then right: fifteen joints each, and how they lie in a flat hand */
  private readonly joints: (THREE.Object3D | undefined)[][] = [[], []];
  private readonly flat: THREE.Quaternion[][] = [[], []];
  /** how each hand lies on its forearm in the body as made */
  private readonly wrists: (THREE.Quaternion | undefined)[] = [];
  private readonly own: number[] = [];
  private loose = 1;

  constructor(private readonly c: Character) { this.belongTo(1, 0); }

  /** Whose they are: `loose` × how closed they are at rest (0.6 long open fingers … 1.4 half a fist); `seed` how one finger differs from the next. */
  belongTo(loose: number, seed: number): void {
    // (nearer the middle than asked for: at 0.55 the index was a mannequin's, and at 1.6 all of it a claw)
    this.loose = 1 + 0.65 * (loose - 1);
    for (let i = 0; i < 10; i++) this.own[i] = 1 + OWN * Math.sin((seed % 997) * 1.7 + i * 2.39996);
  }

  private know(): boolean {
    const c = this.c, hand = c.bone("hand_l");
    if (hand && hand === this.from) return true;
    let mesh: THREE.SkinnedMesh | null = null;
    c.body.traverse(o => { if (!mesh && (o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh; });
    if (!hand || !mesh) return false;
    const { bones, boneInverses } = (mesh as THREE.SkinnedMesh).skeleton, at = (b: THREE.Object3D | null | undefined) => (b ? bones.indexOf(b as THREE.Bone) : -1);
    for (let s = 0; s < 2; s++) for (let f = 0; f < 5; f++) for (let j = 0; j < 3; j++) {
      const b = c.bone(`${FINGERS[f]}_0${j + 1}_${s ? "r" : "l"}`), k = f * 3 + j, me = at(b), it = at(b?.parent);
      this.joints[s]![k] = me >= 0 && it >= 0 ? b : undefined;
      // (how it's turned against the joint before it where the skin was fitted: a hand held out flat)
      const q = (this.flat[s]![k] ??= new THREE.Quaternion());
      if (me >= 0 && it >= 0) M.copy(boneInverses[it]!).multiply(I.copy(boneInverses[me]!).invert()).decompose(P, q, S);
      // (a body made with its fingers part closed has them opened out first)
      const bent = f < 4 && j ? 2 * Math.atan2(q.x, q.w) : 0;
      if (bent > 0.3) q.multiply(Q.setFromAxisAngle(AXIS, -bent));
    }
    for (let s = 0; s < 2; s++) {
      const me = at(c.bone(s ? "hand_r" : "hand_l")), it = at(c.bone(s ? "lowerarm_r" : "lowerarm_l"));
      this.wrists[s] = undefined;
      if (me >= 0 && it >= 0) M.copy(boneInverses[it]!).multiply(I.copy(boneInverses[me]!).invert()).decompose(P, (this.wrists[s] = new THREE.Quaternion()), S);
    }
    this.from = hand;
    return true;
  }

  /** Have the left (0) or the right (1) hand so, `k` of the way there from how it is. `busy`: a little working of the fingers (−1 … 1; round a phone, of the thumb alone); `much` × how closed that is. */
  pose(side: 0 | 1, grip: Grip, k: number, busy = 0, much = 1): void {
    if (k < 0.004 || !this.know()) return;
    const shape = SHAPES[grip], rest = grip === "rest", a = NOW;
    a.set(shape);
    for (let i = 0; i < 15; i++) {
      const f = i < 12 ? (i / 3) | 0 : 4;
      a[i] = Math.min(MOST[i]!, shape[i]! * (rest ? this.loose * this.own[side * 5 + f]! * (side ? 1 : LEFT[f]!) : much) + busy * (grip === "phone" ? (f === 4 ? 0.12 : 0) : f === 0 ? 0.16 : f === 4 ? 0.12 : 0.05));
    }
    this.set(side, a, k);
  }

  /** A hand that's been turned (its bones brought up to date): half that turn taken by the forearm, along it, so the cuff isn't wrung at the wrist. */
  unwring(side: 0 | 1): void {
    const s = side ? "r" : "l", fore = this.c.bone(`lowerarm_${s}`), hand = this.c.bone(`hand_${s}`), flat = this.know() ? this.wrists[side] : undefined;
    if (fore && hand && flat) shareTwist(fore, hand, flat);
  }

  /** The hand by its angles, `k` of the way there from how it is. */
  set(side: 0 | 1, a: ArrayLike<number>, k = 1): void {
    if (k < 0.004 || !this.know()) return;
    const joints = this.joints[side]!, flat = this.flat[side]!;
    for (let i = 0; i < 15; i++) {
      const b = joints[i];
      if (!b) continue;
      jointTurn(Q, flat[i]!, i, a, side === 0);
      if (k >= 0.999) b.quaternion.copy(Q); else b.quaternion.slerp(Q, k);
    }
  }
}
const Q = new THREE.Quaternion(), AXIS = new THREE.Vector3(1, 0, 0), NOW: HandAngles = new Float32Array(ANGLES);

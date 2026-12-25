import * as THREE from "three";
import type { Character } from "../character/Character";

/**
 * Fingers, one hand at a time, each joint by its own angle from the hand laid flat: a hand at rest (every finger
 * a little more closed than the one before it, the first nearly straight, the thumb along its side), and a hand
 * round something. Said as places to be, not as so much more than the clip has: the clips' own are a runner's
 * half fist, and more of that is a claw.
 */

/** What a hand has in it: nothing, a bag's handle, a phone to read, a cup, a string of beads, a strap at the shoulder. */
export type Grip = "rest" | "fist" | "handle" | "phone" | "cup" | "beads" | "strap";

/**
 * Knuckle, middle and tip joint of the index, middle, ring and little finger, and the thumb's three; radians more
 * closed than where the skin was fitted, which has the middle joints bent by some 0.6 already (so less than nothing
 * is a straighter finger).
 */
const SHAPES: Record<Grip, readonly number[]> = {
  rest: [0.3, 0.42, 0.14, 0.36, 0.48, 0.16, 0.41, 0.51, 0.17, 0.44, 0.48, 0.17, 0.12, 0.16, 0.2],
  fist: [1.15, 1.6, 0.95, 1.22, 1.65, 1.0, 1.27, 1.65, 1.0, 1.25, 1.6, 0.95, 0.42, 0.55, 0.7],
  // (hooked over the fingers, not squeezed; the thumb resting on the first)
  handle: [0.8, 1.45, 0.85, 0.88, 1.5, 0.88, 0.95, 1.5, 0.88, 0.98, 1.45, 0.85, 0.34, 0.45, 0.6],
  // (upright across the hand: the fingers come round its far edge, the thumb's over the screen)
  phone: [0.34, 0.62, 0.5, 0.42, 0.66, 0.5, 0.5, 0.66, 0.5, 0.6, 0.55, 0.45, 0.12, 0.2, 0.3],
  cup: [0.5, 0.28, 0.42, 0.56, 0.32, 0.44, 0.62, 0.36, 0.46, 0.7, 0.38, 0.46, 0.28, 0.2, 0.25],
  beads: [0.45, 0.5, 0.5, 0.58, 0.6, 0.55, 0.8, 0.7, 0.6, 0.9, 0.7, 0.6, 0.22, 0.25, 0.3],
  strap: [0.75, 0.7, 0.6, 0.8, 0.75, 0.65, 0.86, 0.75, 0.65, 0.9, 0.7, 0.6, 0.28, 0.4, 0.45],
};
/** a little more or less of the rest's curl in each finger, for one person's hand */
const OWN = 0.1;
/** what's counted as straight when a hand at rest is more or less closed */
const BENT = 0.05;
const FINGERS = ["index", "middle", "ring", "pinky", "thumb"] as const;
const M = new THREE.Matrix4(), I = new THREE.Matrix4(), P = new THREE.Vector3(), S = new THREE.Vector3();

/**
 * Where what's held sits, from the wrist, m for a hand of ordinary size: [out from the palm, along the fingers, toward
 * the first finger]. A handle runs along the knuckles (the last of the three); a phone stands across the
 * palm, its long side toward the first finger.
 */
export const GRIPS = { handle: [0.026, 0.118, -0.002], phone: [0.034, 0.074, 0.012], strap: [0.03, 0.108, 0] } as const;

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
  private readonly own: number[] = [];
  private loose = 1;

  constructor(private readonly c: Character) { this.belongTo(1, 0); }

  /** Whose they are: `loose` × how closed they are at rest (0.6 long open fingers … 1.4 half a fist); `seed` how one finger differs from the next. */
  belongTo(loose: number, seed: number): void {
    this.loose = loose;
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
    }
    this.from = hand;
    return true;
  }

  /** Have the left (0) or the right (1) hand so, `k` of the way there from how it is. `busy`: a little working of the fingers (−1 … 1); `much` × how closed that is. */
  pose(side: 0 | 1, grip: Grip, k: number, busy = 0, much = 1): void {
    if (k < 0.004 || !this.know()) return;
    const joints = this.joints[side]!, flat = this.flat[side]!, shape = SHAPES[grip], rest = grip === "rest";
    for (let i = 0; i < 15; i++) {
      const b = joints[i];
      if (!b) continue;
      const f = i < 12 ? (i / 3) | 0 : 4, x = ((rest ? (shape[i]! + BENT) * this.loose * this.own[side * 5 + f]! - BENT : shape[i]! * much) + busy * (f === 0 ? 0.16 : f === 4 ? 0.12 : 0.05)) / 2;
      // flat × a turn about its own x, and that far toward it
      const s = Math.sin(x), c = Math.cos(x), q = flat[i]!, a = q.x * c + q.w * s, d = q.y * c + q.z * s, e = q.z * c - q.y * s, w = q.w * c - q.x * s, o = b.quaternion;
      if (k >= 0.999) { o.set(a, d, e, w); continue; }
      const m = (o.x * a + o.y * d + o.z * e + o.w * w < 0 ? -k : k), l = 1 - k, nx = o.x * l + a * m, ny = o.y * l + d * m, nz = o.z * l + e * m, nw = o.w * l + w * m, n = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw);
      o.set(nx * n, ny * n, nz * n, nw * n);
    }
  }
}

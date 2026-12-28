import * as THREE from "three";
import { jointTurn } from "./HandShape";
import { LEFT, SHAPES } from "./Hands";

/**
 * The clips' own fingers. They were recorded with a hand that isn't a person's: the middle joints bent by 60 degrees
 * and every tip bent back by 30 to 80, on everybody, in every clip. Whoever is seen close has their fingers posed over
 * that (Hands.ts), but not somebody a little further off, or driving by, or falling. So as the clips are read, that hand
 * is a hand at rest, a little more closed or more open as the clip's was: how far its fingers were bent in all is the
 * one thing kept of it. (It's less to keep, too, and to work out each frame: most clips' hands hardly change.)
 */

const NAMES = ["index", "middle", "ring", "pinky", "thumb"] as const;
const H = Math.SQRT1_2;
/** how each joint lies in a flat hand, the left's (the right's is the same the other way round): knuckles, then the rest */
const KNUCKLES = [[0, H, 0, H], [-0.0167, 0.7069, -0.0167, 0.7069], [-0.0126, 0.707, -0.0126, 0.707], [-0.0237, 0.7067, -0.0237, 0.7067], [0.2474, 0.9458, 0.2034, 0.0536]] as const;
const flatOf = (i: number, left: boolean) => {
  const k = i % 3 ? [0, 0, 0, 1] as const : KNUCKLES[(i / 3) | 0]!;
  return left ? new THREE.Quaternion(k[0], k[1], k[2], k[3]) : i === 12 ? new THREE.Quaternion(-k[0], k[1], k[2], -k[3]) : new THREE.Quaternion(k[0], -k[1], -k[2], k[3]);
};

/** how much more or less closed than at rest a clip's hand may be, and how many hands between are kept */
export const LOOSEST = 0.8, TIGHTEST = 1.35;
const STEPS = 48;
const tables: (Float32Array | undefined)[] = [];
/** every joint's turn (the first number) for each of those hands */
function table(left: boolean): Float32Array {
  let t = tables[left ? 0 : 1];
  if (t) return t;
  t = tables[left ? 0 : 1] = new Float32Array(15 * (STEPS + 1) * 4);
  const a = SHAPES.rest.slice(), q = new THREE.Quaternion(), was = new THREE.Quaternion();
  for (let i = 0; i < 15; i++) for (let s = 0; s <= STEPS; s++) {
    a[i] = SHAPES.rest[i]! * (LOOSEST + ((TIGHTEST - LOOSEST) * s) / STEPS) * (left ? LEFT[Math.min(4, (i / 3) | 0)]! : 1);
    jointTurn(q, flatOf(i, left), i, a, left);
    if (s && q.dot(was) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    was.copy(q).toArray(t, (i * (STEPS + 1) + s) * 4);
  }
  return t;
}

/** which finger joint of which hand a bone is: 0-14 of the left, 15-29 of the right; -1: none */
export function fingerOf(bone: string): number {
  const m = /^(index|middle|ring|pinky|thumb)_0([123])_([lr])$/.exec(bone);
  return m ? NAMES.indexOf(m[1] as "index") * 3 + +m[2]! - 1 + (m[3] === "r" ? 15 : 0) : -1;
}

/** how far a finger joint is bent, from its turn as recorded (radians; `i` 0-11) */
const bent = (i: number, left: boolean, x: number, y: number, z: number, w: number): number => {
  if (i % 3 === 0) {
    const k = KNUCKLES[i / 3]!, s = left ? 1 : -1, a = -k[0], b = -k[1] * s, c = -k[2] * s, d = k[3];
    [x, w] = [d * x + a * w + b * z - c * y, d * w - a * x - b * y - c * z];
  }
  return 2 * Math.atan2(w < 0 ? -x : x, Math.abs(w));
};

/**
 * A clip's fingers, from its turns as they're kept in the file (`q`: 16-bit, track after track of `n` frames; `at`: which
 * track each joint's is, by `fingerOf`). One turn for the whole clip where the hand hardly changes, or a turn a frame.
 */
export function clipFingers(q: Int16Array, at: ArrayLike<number>, n: number): (Float32Array | null)[] {
  const out: (Float32Array | null)[] = Array.from({ length: 30 }, () => null);
  for (let side = 0; side < 2; side++) {
    const left = side === 0, t = table(left), how = new Float32Array(n);
    let lo = Infinity, hi = -Infinity, sum = 0;
    for (let k = 0; k < n; k++) {
      let all = 0, of = 0;
      for (let f = 0; f < 4; f++) for (let j = 0; j < 2; j++) {
        const tr = at[side * 15 + f * 3 + j]!;
        if (tr < 0) continue;
        const o = (tr * n + k) * 4;
        all += Math.max(0, bent(f * 3 + j, left, q[o]!, q[o + 1]!, q[o + 2]!, q[o + 3]!)); of++;
      }
      // (35 degrees a joint: as they stand about)
      const v = Math.min(TIGHTEST, Math.max(LOOSEST, 0.6 + 0.4 * (of ? all / of / 0.61 : 1)));
      how[k] = v; sum += v; lo = Math.min(lo, v); hi = Math.max(hi, v);
    }
    // (eased over a fifth of a second: a runner's fingers were flung about as fast as his arms; the ends stay as they are, for the next clip)
    for (let k = 0, raw = how.slice(); k < n; k++) {
      const r = Math.min(3, k, n - 1 - k);
      let v = 0;
      for (let i = -r; i <= r; i++) v += raw[k + i]!;
      how[k] = v / (2 * r + 1);
    }
    const still = hi - lo < 0.12, frames = still ? 1 : n;
    if (still) how[0] = sum / n;
    for (let i = 0; i < 15; i++) {
      if (at[side * 15 + i]! < 0) continue;
      const v = (out[side * 15 + i] = new Float32Array(frames * 4)), row = i * (STEPS + 1) * 4;
      for (let k = 0; k < frames; k++) {
        const s = ((how[k]! - LOOSEST) / (TIGHTEST - LOOSEST)) * STEPS, s0 = Math.min(STEPS - 1, s | 0), u = s - s0, a = row + s0 * 4;
        for (let c = 0; c < 4; c++) v[k * 4 + c] = t[a + c]! * (1 - u) + t[a + 4 + c]! * u;
      }
    }
  }
  return out;
}

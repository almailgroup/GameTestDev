import type { Piece } from "./kit";

/**
 * How one man has his headcloth laid, past which way it's worn (the kit's piece: tools/people/headcloth.py): pinched to a
 * peak or not, the starched sides standing out, how far it comes down over the brow, one end longer than the other, the
 * wrong way round; and where his agal sits. Two men in the same piece don't match. Small moves of the cloth as it was
 * hung, made once as his mesh is, the same at every level of detail.
 */
export interface Laid {
  /** left for right */
  flip?: boolean;
  /** the point over the forehead, m that it stands out, and how wide the pinch is, m */
  peak?: number;
  pinch?: number;
  /** its sides beside the face starched and pressed to stand out and forward, like a cobra's hood, 0 … 1 */
  hood?: number;
  /** lower over the brow (less than 0: higher), m */
  brow?: number;
  /** the end on his left that much longer, the other shorter, as a share of what hangs */
  uneven?: number;
  /** drawn closer to the neck (less than 0) or let hang wide, a share */
  wide?: number;
  /** no cord on it: the groove it's pressed in isn't there */
  loose?: boolean;
  /** the agal: up, its front up and its left side up (a metre a metre), and how thick its cord is (1: as made) */
  cord?: readonly [up: number, back: number, side: number, thick: number];
}

/** how finely a man's own measures are said, m */
export const BUILD_STEP = 0.0005;

/** where the agal goes round (headcloth.py CORD), m: a place on the head's height over the cord's middle */
const over = (y: number, z: number): number => y - (1.68 - 0.05 * (0.155 - z));
const smooth = (from: number, to: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - from) / (to - from))); return t * t * (3 - 2 * t); };
/** what hangs below here is an end; the middle of the head, from the front */
const ENDS = 1.44, MID = 0.06;

/** the cloth's points, moved */
export function layCloth(v: Float32Array, n: number, l: Laid): void {
  const { peak = 0, pinch = 0.045, hood = 0, brow = 0, uneven = 0, wide = 0, loose } = l;
  for (let i = 0; i < n; i++) {
    const q = i * 3;
    let x = v[q]!, y = v[q + 1]!, z = v[q + 2]!;
    const h = over(y, z), ax = Math.abs(x);
    if (h > -0.05 && z > 0.10 && ax < 0.085) {
      // (from under the cord down to the fold's edge)
      const down = smooth(-0.005, -0.022, h);
      y -= brow * down * (1 - smooth(0.05, 0.085, ax));
      const k = peak * Math.max(0, 1 - ax / pinch) ** 1.3 * down;
      z += k; y -= k * 0.35;
    }
    if (hood && y > 1.44 && h < -0.004 && z > 0.02) {
      const k = hood * smooth(-0.004, -0.05, h) * smooth(1.44, 1.54, y) * smooth(0.02, 0.09, z) * smooth(0.055, 0.085, ax);
      x += Math.sign(x) * 0.020 * k; z += 0.016 * k;
    }
    if (loose) {
      const r = Math.hypot(x, z - MID) || 1, k = 0.0075 * (1 - smooth(0.008, 0.030, Math.abs(h)));
      x += (x / r) * k; z += ((z - MID) / r) * k;
    }
    if (y < ENDS) {
      const side = smooth(0.02, 0.12, ax) * Math.sign(x);
      y -= (ENDS - y) * uneven * side;
      // (out from the chest or the back it lies on, never into it)
      x *= 1 + wide * smooth(ENDS, 1.25, y);
    }
    v[q] = x; v[q + 1] = y; v[q + 2] = z;
  }
}

/** the agal's points, moved: thicker or thinner about each place's own middle, its inside where it was; up, and tilted */
export function layCord(v: Float32Array, n: number, cord: NonNullable<Laid["cord"]>): void {
  const [up, back, side, thick] = cord, BINS = 36, sum = new Float32Array(BINS), least = new Float32Array(BINS).fill(9), many = new Uint16Array(BINS);
  const bin = (x: number, z: number) => Math.floor((Math.atan2(x, z - MID) / (Math.PI * 2) + 1) * BINS) % BINS;
  for (let i = 0; i < n; i++) {
    const x = v[i * 3]!, z = v[i * 3 + 2]!, b = bin(x, z);
    sum[b]! += v[i * 3 + 1]!; many[b]!++; least[b] = Math.min(least[b]!, Math.hypot(x, z - MID));
  }
  for (let i = 0; i < n; i++) {
    const x = v[i * 3]!, y = v[i * 3 + 1]!, z = v[i * 3 + 2]!, b = bin(x, z), r = Math.hypot(x, z - MID) || 1, mid = sum[b]! / many[b]!, to = (least[b]! + (r - least[b]!) * thick) / r;
    v[i * 3] = x * to;
    v[i * 3 + 1] = mid + (y - mid) * thick + up + back * (z - MID) + side * x;
    v[i * 3 + 2] = MID + (z - MID) * to;
  }
}

/** where the robe's collar is set on, and how much of its height is left of it pressed flat under a neck band (gulfmen.py SEAM) */
const SEAM = 1.494, FLAT = 0.14;
/** how high the collar's sewn on, by how far out from the middle: higher on the shoulders than at the throat (gulfmen.py, seam) */
export const seamAt = (x: number): number => { const t = Math.min(1, Math.max(0, (Math.abs(x) - 0.015) / 0.035)); return SEAM + 0.016 * t * t * (3 - 2 * t); };
/** a robe cut without a collar: what stands round the neck, laid down */
export function noCollar(v: Float32Array, n: number): void {
  for (let i = 0; i < n; i++) {
    const y = v[i * 3 + 1]!, seam = seamAt(v[i * 3]!);
    if (y > seam && Math.abs(v[i * 3]!) < 0.12) v[i * 3 + 1] = seam + (y - seam) * FLAT;
  }
}

/** The cords down the back of a Qatari's agal: on whichever way his cloth hangs there, and with it. `cloth`: its places, bones and shares. */
export function layTail(v: Float32Array, n: number, bone: Uint8Array, wgt: Uint8Array, cloth: { v: Float32Array; n: number; bone: Uint8Array; wgt: Uint8Array }): void {
  const near: number[] = [];
  for (let i = 0; i < cloth.n; i++) if (Math.abs(cloth.v[i * 3]!) < 0.05 && cloth.v[i * 3 + 2]! < 0.02) near.push(i);
  if (!near.length) return;
  // (the cord's middle at each height first, then every point of it by as much)
  const BINS = 12, at = (y: number) => Math.min(BINS - 1, Math.max(0, Math.floor((1.70 - y) / 0.035))), out = new Float32Array(BINS).fill(-9), its = new Float32Array(BINS).fill(-9);
  for (const i of near) { const b = at(cloth.v[i * 3 + 1]!); out[b] = Math.max(out[b]!, -cloth.v[i * 3 + 2]!); }
  for (let i = 0; i < n; i++) { const b = at(v[i * 3 + 1]!); its[b] = Math.max(its[b]!, -v[i * 3 + 2]! - 0.004); }
  const by = [...out].map((o, b) => (o > -9 && its[b]! > -9 ? Math.max(-0.03, o + 0.0035 - its[b]!) : NaN));
  for (let b = 0; b < BINS; b++) if (Number.isNaN(by[b]!)) by[b] = by.slice(0, b).reverse().find(x => !Number.isNaN(x)) ?? by.find(x => !Number.isNaN(x)) ?? 0;
  for (let i = 0; i < n; i++) {
    const x = v[i * 3]!, y = v[i * 3 + 1]!, f = Math.min(BINS - 1.001, Math.max(0, (1.70 - y) / 0.035 - 0.5)), b = Math.floor(f);
    v[i * 3 + 2]! -= by[b]! + (by[b + 1]! - by[b]!) * (f - b);
    let best = Infinity, j = near[0]!;
    for (const c of near) { const d = (cloth.v[c * 3]! - x) ** 2 + (cloth.v[c * 3 + 1]! - y) ** 2 * 2 + (cloth.v[c * 3 + 2]! - v[i * 3 + 2]!) ** 2; if (d < best) { best = d; j = c; } }
    if (y < 1.66) for (let c = 0; c < 4; c++) { bone[i * 4 + c] = cloth.bone[j * 4 + c]!; wgt[i * 4 + c] = cloth.wgt[j * 4 + c]!; }
  }
}

const covered = new WeakMap<Piece, Piece>();
/**
 * A piece under a headcloth that's laid the other way round: what that hides of it is on the other side. `bits`: the headcloths',
 * in each of the two numbers a point's covers are kept in. (Each point has its answer from the one nearest its place in a mirror.)
 */
export function hiddenAcross(p: Piece, bits: readonly [number, number]): Piece {
  if (!p.cover && !p.cover2) return p;
  let q = covered.get(p);
  if (q) return q;
  const CELL = 0.02, key = (x: number, y: number, z: number) => (Math.floor(x / CELL) + 100) * 1e6 + (Math.floor(y / CELL) + 10) * 1000 + Math.floor(z / CELL) + 100, near = new Map<number, number[]>();
  for (let i = 0; i < p.n; i++) { const k = key(p.pos[i * 3]!, p.pos[i * 3 + 1]!, p.pos[i * 3 + 2]!), l = near.get(k); if (l) l.push(i); else near.set(k, [i]); }
  const a = p.cover?.slice() ?? null, b = p.cover2?.slice() ?? null;
  for (let i = 0; i < p.n; i++) {
    const x = -p.pos[i * 3]!, y = p.pos[i * 3 + 1]!, z = p.pos[i * 3 + 2]!;
    let at = -1, best = Infinity;
    for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (let w = -1; w < 2; w++) for (const j of near.get(key(x + u * CELL, y + v * CELL, z + w * CELL)) ?? []) {
      const d = (p.pos[j * 3]! - x) ** 2 + (p.pos[j * 3 + 1]! - y) ** 2 + (p.pos[j * 3 + 2]! - z) ** 2;
      if (d < best) { best = d; at = j; }
    }
    if (a) a[i] = (a[i]! & ~bits[0]) | (at < 0 ? 0 : p.cover![at]! & bits[0]);
    if (b) b[i] = (b[i]! & ~bits[1]) | (at < 0 ? 0 : p.cover2![at]! & bits[1]);
  }
  q = { ...p, cover: a, cover2: b };
  covered.set(p, q);
  return q;
}

const turnedRound = new WeakMap<Piece, Piece>();
/** A piece the other way round: its left for its right, points, bones and triangles. (How its cloth lies over a lifted arm is turned by the shader: scarf.ts.) */
export function mirrored(p: Piece, bones: readonly string[]): Piece {
  let q = turnedRound.get(p);
  if (q) return q;
  const other = bones.map((b, i) => { const o = b.endsWith("_l") ? b.slice(0, -2) + "_r" : b.endsWith("_r") ? b.slice(0, -2) + "_l" : b, at = bones.indexOf(o); return at < 0 ? i : at; });
  const across = <T extends Float32Array | Int8Array>(a: T, step: number): T => { const o = a.slice() as T; for (let i = 0; i < o.length; i += step) o[i] = -o[i]!; return o; };
  const moves = (m: { by: number; d: Int8Array } | null) => m && { by: m.by, d: across(m.d, 4) };
  q = {
    ...p, pos: across(p.pos, 3), nrm: across(p.nrm, 4), bone: p.bone.map(b => other[b]!),
    // (its shape on a stouter or broader man is the same both ways round, near enough: the skin it's tied to is even)
    moves: p.moves?.map(moves) ?? null, faces: p.faces?.map(m => moves(m)!) ?? null,
    lods: p.lods.map(ix => { const o = ix.slice(); for (let t = 0; t < o.length; t += 3) { o[t + 1] = ix[t + 2]!; o[t + 2] = ix[t + 1]!; } return o; }),
  };
  turnedRound.set(p, q);
  return q;
}

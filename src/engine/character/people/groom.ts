import { rng } from "../params";
import type { Figure } from "./build";
import type { Piece } from "./kit";
import { SCALPS, BEARDS, brows, type Lay, type Place, type Style, type Vary } from "./cuts";
import { clearBy, fall, HANGS, partsOf } from "./falls";

/**
 * Hair and beards with a shape: grown on a person's own head when they're put together (build.ts), not fetched.
 *
 * The head is laid out as a map first (`Head`): from a point in the middle of it, how far out the skin is each way,
 * and what grows there. On that lies a volume, the haircut or the beard as a barber leaves it (cuts.ts says how thick
 * it stands at each place and which way it's combed). Then three things fill the volume:
 *   the mass    one closed dark surface a little under the outside of it, furrowed along the combing: no skin shows
 *   the locks   strips of strands, each from its root in the skin up through the volume and along it, in layers from
 *               deep to top, bent, tapered, twisted, and cut off where they'd grow out of the shape
 *   the strays  thin single wisps that go past it, for the outline
 * All of it follows from the figure alone, so the same person has the same hair every time.
 */

const NA = 180, NB = 90, CELLS = NA * NB;
/** the middle of the head the map is drawn from, as the body rests, m */
const MIDDLE = [0, 1.62, 0.03] as const;
const TAU = Math.PI * 2;
/** what the map holds at each place: how far out the skin is; the same place on the kit's own head; how much grows (scalp, beard, moustache); whether something's worn over it; how much it goes with the neck and the chest; how it goes with the jaw and a smile */
const X0 = 1, SCALP = 4, BEARD = 5, TACHE = 6, WORN = 7, NECK = 8, CHEST = 9, JAW = 10, SMILE = 11, CH = 12;

export const ease = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
export type V3 = [number, number, number];
const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
export const unit = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; };
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** an even, smooth wander over a place, -1 … 1 (two octaves of value noise) */
function wander(x: number, y: number, z: number, seed: number): number {
  const at = (i: number, j: number, k: number) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1440662683) ^ seed; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1; };
  let sum = 0;
  for (let o = 0, s = 1, w = 0.67; o < 2; o++, s *= 2.1, w *= 0.5) {
    const X = x * s, Y = y * s, Z = z * s, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z);
    const f = X - i, g = Y - j, h = Z - k, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), t = h * h * (3 - 2 * h);
    const e = (c: number) => mix(mix(at(i, j, c), at(i + 1, j, c), u), mix(at(i, j + 1, c), at(i + 1, j + 1, c), u), v);
    sum += w * mix(e(k), e(k + 1), t);
  }
  return sum;
}

/**
 * Her head as if it were his: haircuts are written for the kit's man, and her crown, her eyes and her chin are elsewhere.
 * Place by place, m; and there and back for what hangs from it.
 */
const HER = { x: 0.8875, eye: 1.708, up: 0.867, y: 1.666, front: 0.069, z: 0.105, deep: 0.96 };
export const asHis = (f: boolean, x: number, y: number, z: number): V3 => (f ? [x * HER.x, HER.y + (y - HER.eye) * (y > HER.eye ? HER.up : 1), HER.z + (z - HER.front) * HER.deep] : [x, y, z]);
export const asHers = (f: boolean, p: readonly number[]): V3 => (f ? [p[0]! / HER.x, HER.eye + (p[1]! - HER.y) / (p[1]! > HER.y ? HER.up : 1), HER.front + (p[2]! - HER.z) / HER.deep] : [p[0]!, p[1]!, p[2]!]);
/** every point of a skin as it would be on his head */
const his = new WeakMap<object, Float32Array>();
function hisPlaces(skin: Ground["skin"]): Float32Array {
  let p = his.get(skin);
  if (p) return p;
  if (skin.sex !== "f") p = skin.pos;
  else { p = new Float32Array(skin.pos.length); for (let i = 0; i < p.length; i += 3) p.set(asHis(true, skin.pos[i]!, skin.pos[i + 1]!, skin.pos[i + 2]!), i); }
  his.set(skin, p);
  return p;
}

/** where a way from the middle lies on the map: round the line through the ears, and out along it */
const lon = (y: number, z: number): number => ((Math.atan2(y, z) + Math.PI) / TAU) * NA;
const lat = (x: number): number => (Math.asin(Math.min(1, Math.max(-1, x))) / Math.PI + 0.5) * NB - 0.5;

/** a head as a map (see above) */
export class Head {
  readonly m = new Float32Array(CELLS * CH);
  /** the skin's place and the way it faces, at each place of the map */
  readonly at = new Float32Array(CELLS * 3);
  readonly n = new Float32Array(CELLS * 3);
  /** the middle it's laid out round; is it hers */
  readonly mid: V3; readonly hers: boolean;

  constructor(skin: Ground["skin"], v: Float32Array, worn: Worn, neck: readonly number[], chest: readonly number[]) {
    const full = new Uint8Array(CELLS), m = this.m, p = hisPlaces(skin), ix = skin.lods[0]!, hers = this.hers = skin.sex === "f", MID = this.mid = asHers(hers, MIDDLE);
    const d = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0];
    for (let t = 0; t < ix.length; t += 3) {
      const I = [ix[t]!, ix[t + 1]!, ix[t + 2]!];
      if (I.some(i => p[i * 3 + 1]! < 1.49 || ear(p, i) || nose(p, i))) continue;
      for (let k = 0; k < 3; k++) {
        const x = v[I[k]! * 3]! - MID[0], y = v[I[k]! * 3 + 1]! - MID[1], z = v[I[k]! * 3 + 2]! - MID[2];
        d[k] = Math.hypot(x, y, z); a[k] = lon(y / d[k]!, z / d[k]!); b[k] = lat(x / d[k]!);
      }
      for (const k of [1, 2]) { if (a[k]! - a[0]! > NA / 2) a[k]! -= NA; else if (a[k]! - a[0]! < -NA / 2) a[k]! += NA; }
      const area = (a[1]! - a[0]!) * (b[2]! - b[0]!) - (a[2]! - a[0]!) * (b[1]! - b[0]!);
      // (what faces in: the back of a lip, the lining of a nostril)
      if (area > -1e-6) continue;
      const lo = Math.ceil(Math.min(a[0]!, a[1]!, a[2]!)), hi = Math.floor(Math.max(a[0]!, a[1]!, a[2]!));
      if (hi - lo > NA / 3) continue;
      for (let j = Math.max(0, Math.ceil(Math.min(b[0]!, b[1]!, b[2]!))); j <= Math.min(NB - 1, Math.floor(Math.max(b[0]!, b[1]!, b[2]!))); j++) for (let i = lo; i <= hi; i++) {
        const w1 = ((i - a[0]!) * (b[2]! - b[0]!) - (a[2]! - a[0]!) * (j - b[0]!)) / area, w2 = ((a[1]! - a[0]!) * (j - b[0]!) - (i - a[0]!) * (b[1]! - b[0]!)) / area, w0 = 1 - w1 - w2;
        if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
        const c = j * NA + ((i % NA) + NA) % NA, o = c * CH, r = d[0]! * w0 + d[1]! * w1 + d[2]! * w2;
        if (full[c] && m[o]! >= r) continue;
        full[c] = 1;
        const of = (f: (i: number) => number) => f(I[0]!) * w0 + f(I[1]!) * w1 + f(I[2]!) * w2;
        m[o] = r;
        for (let k = 0; k < 3; k++) m[o + X0 + k] = of(i => p[i * 3 + k]!);
        for (let k = 0; k < 3; k++) m[o + SCALP + k] = of(i => skin.paint![i * 4 + k]! / 255);
        m[o + WORN] = of(i => ((skin.cover ? skin.cover[i]! & worn[0] : 0) || (skin.cover2 ? skin.cover2[i]! & worn[1] : 0) ? 1 : 0));
        const share = (bones: readonly number[]) => of(i => { let s = 0; for (let k = 0; k < 4; k++) if (bones.includes(skin.bone[i * 4 + k]!)) s += skin.wgt[i * 4 + k]! / 255; return s; });
        m[o + NECK] = share(neck); m[o + CHEST] = share(chest);
        if (skin.mime) { m[o + JAW] = of(i => skin.mime![i * 4 + 1]! / 127); m[o + SMILE] = of(i => skin.mime![i * 4 + 2]! / 127); }
      }
    }
    // where nothing was drawn (the ears, the nose, down in the neck): on from what's round it, a ring at a time, with no beard there (the hair goes on behind an ear)
    let ring: number[] = [];
    const round = (c: number): number[] => { const i = c % NA, j = (c - i) / NA; return [j * NA + ((i + 1) % NA), j * NA + ((i + NA - 1) % NA), ...(j > 0 ? [c - NA] : []), ...(j < NB - 1 ? [c + NA] : [])]; };
    for (let c = 0; c < CELLS; c++) if (!full[c] && round(c).some(q => full[q])) ring.push(c);
    while (ring.length) {
      const next = new Set<number>();
      for (const c of ring) {
        const from = round(c).filter(q => full[q] === 1);
        for (let k = 0; k < CH; k++) { let s = 0; for (const q of from) s += m[q * CH + k]!; m[c * CH + k] = (k === SCALP && Math.abs(from.reduce((x, q) => x + m[q * CH + X0]!, 0) / from.length) < 0.05) || k === BEARD || k === TACHE ? 0 : s / from.length; }
      }
      for (const c of ring) full[c] = 1;
      for (const c of ring) for (const q of round(c)) if (!full[q]) next.add(q);
      ring = [...next];
    }
    this.soften(0, 3); this.soften(SCALP, 1); this.soften(BEARD, 1); this.soften(TACHE, 1); this.soften(WORN, 3);
    for (let j = 0; j < NB; j++) for (let i = 0; i < NA; i++) {
      const c = j * NA + i, r = m[c * CH]!, w = way(i, j);
      for (let k = 0; k < 3; k++) this.at[c * 3 + k] = MID[k]! + w[k]! * r;
    }
    facingOf(this.at, this.n);
  }

  private soften(k: number, times: number): void {
    let f: Float32Array = new Float32Array(CELLS);
    for (let c = 0; c < CELLS; c++) f[c] = this.m[c * CH + k]!;
    for (; times > 0; times--) f = evened(f);
    for (let c = 0; c < CELLS; c++) this.m[c * CH + k] = f[c]!;
  }
}
/** a number over the map, evened out a little with what's round it */
function evened(f: Float32Array): Float32Array<ArrayBuffer> {
  const t = new Float32Array(CELLS);
  for (let j = 0; j < NB; j++) for (let i = 0; i < NA; i++) t[j * NA + i] = f[j * NA + i]! * 0.4 + 0.15 * (f[j * NA + ((i + 1) % NA)]! + f[j * NA + ((i + NA - 1) % NA)]! + f[Math.max(0, j - 1) * NA + i]! + f[Math.min(NB - 1, j + 1) * NA + i]!);
  return t;
}
/** the ear, and the nose down to where the lip starts: they stand out of what hair grows on (by the kit's own head) */
const ear = (p: Float32Array, i: number): boolean => Math.abs(p[i * 3]!) > 0.0715 && p[i * 3 + 1]! > 1.592 && p[i * 3 + 1]! < 1.668 && p[i * 3 + 2]! > -0.03 && p[i * 3 + 2]! < 0.022;
const nose = (p: Float32Array, i: number): boolean => Math.abs(p[i * 3]!) < 0.021 && p[i * 3 + 1]! > 1.6125 && p[i * 3 + 1]! < 1.655 && p[i * 3 + 2]! > 0.118;

function way(i: number, j: number): V3 {
  const a = (i / NA) * TAU - Math.PI, b = ((j + 0.5) / NB - 0.5) * Math.PI, c = Math.cos(b);
  return [Math.sin(b), Math.sin(a) * c, Math.cos(a) * c];
}
/** which way a surface over the map faces, at each place */
function facingOf(at: Float32Array, out: Float32Array): void {
  for (let j = 0; j < NB; j++) for (let i = 0; i < NA; i++) {
    const c = (j * NA + i) * 3, e = (j * NA + ((i + 1) % NA)) * 3, w = (j * NA + ((i + NA - 1) % NA)) * 3, s = (Math.max(0, j - 1) * NA + i) * 3, n = (Math.min(NB - 1, j + 1) * NA + i) * 3;
    const ux = at[e]! - at[w]!, uy = at[e + 1]! - at[w + 1]!, uz = at[e + 2]! - at[w + 2]!, vx = at[n]! - at[s]!, vy = at[n + 1]! - at[s + 1]!, vz = at[n + 2]! - at[s + 2]!;
    // (east then north turn the same way round everywhere on the map: a beard that juts out over a chin faces up on top)
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, k = OUT / (Math.hypot(x, y, z) || 1);
    out[c] = x * k; out[c + 1] = y * k; out[c + 2] = z * k;
  }
}
/** which way round that is, seen from outside: 1 or -1 */
const OUT = (() => { const j = NB >> 1, a = way(1, j), b = way(NA - 1, j), c = way(0, j + 1), d = way(0, j - 1); return dot(cross([a[0] - b[0], a[1] - b[1], a[2] - b[2]], [c[0] - d[0], c[1] - d[1], c[2] - d[2]]), way(0, j)) < 0 ? -1 : 1; })();

/** how much of it there is: how far apart the locks are, how many points they have, how coarse the mass is */
// (`most`: about how many triangles of locks one head may have, its beard and all: what would have more has them wider and further apart)
// (`layers`: how high each layer of locks lies, from the top of the mass, 0, to the outside, 1)
export interface Fineness { gap: number; steps: number; across: 2 | 3; mass: number; strays: number; wide: number; layers: readonly number[]; most: number }
export const FINE: Record<"near" | "phone" | "middle" | "far", Fineness> = {
  near: { gap: 1, steps: 4, across: 3, mass: 2.4, strays: 1, wide: 1, layers: [0.4, 0.75, 1], most: 5350 },
  phone: { gap: 1.2, steps: 3, across: 2, mass: 3.6, strays: 0, wide: 1.4, layers: [0.6, 1], most: 1500 },
  middle: { gap: 3.4, steps: 2, across: 2, mass: 5.8, strays: 0, wide: 2.8, layers: [1], most: 900 },
  far: { gap: 0, steps: 0, across: 2, mass: 9.6, strays: 0, wide: 1, layers: [], most: 0 },
};

/** hair as a mesh, its streams laid out as build.ts has a person's */
export interface Grown {
  n: number;
  pos: Float32Array; nrm: Int8Array; uv: Uint16Array; bone: Uint8Array; wgt: Uint8Array; meta: Uint8Array; shade: Uint8Array; mime: Int8Array;
  index: number[];
  /** how many triangles are the mass, the locks, the strays */
  parts: [number, number, number];
}

/** (a hair point's kind, in aMeta.w: from this up, with how light its lock is) */
export const GROWN = 5;
/** how far a lock keeps off what it lies on, at the least, m (cropped hair's layers are nearer to each other than a picture can tell) */
const CLEAR = 0.0006;

export class Mesh {
  readonly pos: number[] = []; readonly nrm: number[] = []; readonly uv: number[] = []; readonly bw: number[] = []; readonly meta: number[] = []; readonly shade: number[] = []; readonly mime: number[] = [];
  readonly index: number[] = [];
  n = 0;
  /** what its strands are like, 0 straight … 3 coiled, and whether it's a brow: said by where on the strands' picture a point is (material.ts) */
  curl = 0; brow = 0;
  /** `u`, `v`: m, across the strands (to 1) and along them (to 0.5) */
  point(p: V3, n: V3, u: number, v: number, w: readonly number[], slot: number, much: number, deep: number, tone: number, sky: number, along: V3): number {
    const b = (x: number, k = 255) => Math.round(Math.min(1, Math.max(0, x)) * k);
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(Math.round(n[0] * 127), Math.round(n[1] * 127), Math.round(n[2] * 127), slot);
    this.uv.push(b((Math.min(1, Math.max(0, u)) + this.brow) / 2, 65535), b((Math.min(0.499, Math.max(0.001, v)) + this.curl * 0.5) / 2, 65535));
    this.bw.push(w[0]!, w[1]!); this.mime.push(0, Math.round(w[2]! * 127), Math.round(w[3]! * 127), 0);
    this.meta.push(slot, 4 + b(much, 251), b(deep), GROWN + b(tone, 250));
    // (the way it runs, as long as it's bright: how much of a shine there is along it)
    this.shade.push(b(sky), b(along[0] * 0.5 + 0.5), b(along[1] * 0.5 + 0.5), b(along[2] * 0.5 + 0.5));
    return this.n++;
  }
  /** a point's place on the strands' picture, m */
  lies(i: number): [number, number] { return [(this.uv[i * 2]! / 65535) * 2 - this.brow, (this.uv[i * 2 + 1]! / 65535) * 2 - this.curl * 0.5]; }
  lay(i: number, u: number, v: number): void {
    this.uv[i * 2] = Math.round(((Math.min(1, Math.max(0, u)) + this.brow) / 2) * 65535);
    this.uv[i * 2 + 1] = Math.round(((Math.min(0.499, Math.max(0.001, v)) + this.curl * 0.5) / 2) * 65535);
  }
  /** less of a shine, and strands less told apart (material.ts) */
  dull(i: number, k: number): void { for (let q = 1; q < 4; q++) this.shade[i * 4 + q] = Math.round(127.5 + (this.shade[i * 4 + q]! - 127.5) * (0.04 + 0.96 * k)); }
  /** the same point once more */
  again(i: number): number {
    for (const [a, k] of [[this.pos, 3], [this.nrm, 4], [this.uv, 2], [this.bw, 2], [this.meta, 4], [this.shade, 4], [this.mime, 4]] as const) for (let q = 0; q < k; q++) a.push(a[i * k + q]!);
    return this.n++;
  }
}

/** One head's growth of one kind (the scalp's, or the face's): the volume, and what fills it. */
export class Crop {
  /** at each place of the map: how far in from the edge of what grows, how thick it stands, which way it's combed; the outside of it, and how that faces */
  readonly edge = new Float32Array(CELLS); /** (the edge as it is with nothing on the head) */ readonly bare = new Float32Array(CELLS); readonly thick = new Float32Array(CELLS); readonly flow = new Float32Array(CELLS * 3); /** how much of it there is, 0 … 1: less where it's thinning */ readonly full = new Float32Array(CELLS);
  /** where hair is combed apart, 0 … 1: down in there it's dark */
  readonly parts = new Float32Array(CELLS);
  /** how far in from where the hair starts it really is, over the skin, m (to 5 cm) */
  readonly inside = new Float32Array(CELLS);
  readonly out = new Float32Array(CELLS * 3); readonly face = new Float32Array(CELLS * 3);

  constructor(readonly head: Head, readonly style: Style, readonly seed: number, readonly slot: number) {
    const { m, at, n } = head, lay: Lay = { edge: 0, thick: 0, way: [0, -1, 0], full: 1 };
    for (let c = 0; c < CELLS; c++) {
      const o = c * CH, N: V3 = [n[c * 3]!, n[c * 3 + 1]!, n[c * 3 + 2]!];
      const p: Place = { x: m[o + X0]!, y: m[o + X0 + 1]!, z: m[o + X0 + 2]!, side: m[o + X0]! < 0 ? -1 : 1, n: N, scalp: m[o + SCALP]!, beard: m[o + BEARD]!, tache: m[o + TACHE]! };
      lay.full = 1;
      style.lay(p, lay);
      this.full[c] = lay.full;
      // (no hairline is drawn with a ruler)
      lay.edge += style.ragged * Math.min(1, Math.max(0, 1 - Math.abs(lay.edge) / 0.02)) * wander(p.x * 95, p.y * 95, p.z * 95, seed + 21);
      // (under a hat it's pressed flat, and a finger's breadth in from its rim not there)
      const free = 1 - m[o + WORN]!;
      this.bare[c] = lay.edge;
      this.edge[c] = Math.min(lay.edge, (free - 0.25) * 0.03);
      // (a tip may hang over the edge a little way: there's room for it there)
      this.thick[c] = lay.edge > -0.012 ? mix(Math.min(0.0012, lay.thick), lay.thick, ease(0.4, 1, free)) : 0;
      // (along the skin)
      const f: V3 = [lay.way[0], lay.way[1], lay.way[2]], by = dot(f, N);
      f[0] -= N[0] * by; f[1] -= N[1] * by; f[2] -= N[2] * by; unit(f);
      this.flow.set(f, c * 3);
    }
    // (one way goes over into the next: no comb turns on the spot)
    for (let t = 0; t < style.even; t++) {
      const was = this.flow.slice();
      for (let j = 0; j < NB; j++) for (let i = 0; i < NA; i++) {
        const c = (j * NA + i) * 3, e = (j * NA + ((i + 1) % NA)) * 3, w = (j * NA + ((i + NA - 1) % NA)) * 3, d = (Math.max(0, j - 1) * NA + i) * 3, u = (Math.min(NB - 1, j + 1) * NA + i) * 3;
        const x = was[c]! * 0.4 + 0.15 * (was[e]! + was[w]! + was[d]! + was[u]!), y = was[c + 1]! * 0.4 + 0.15 * (was[e + 1]! + was[w + 1]! + was[d + 1]! + was[u + 1]!), z = was[c + 2]! * 0.4 + 0.15 * (was[e + 2]! + was[w + 2]! + was[d + 2]! + was[u + 2]!);
        const by = x * n[c]! + y * n[c + 1]! + z * n[c + 2]!, p = x - n[c]! * by, q = y - n[c + 1]! * by, o = z - n[c + 2]! * by, l = 1 / (Math.hypot(p, q, o) || 1);
        this.flow[c] = p * l; this.flow[c + 1] = q * l; this.flow[c + 2] = o * l;
      }
    }
    for (let j = 0; j < NB; j++) for (let i = 0; i < NA; i++) {
      let x = 0, y = 0, z = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = (Math.min(NB - 1, Math.max(0, j + b)) * NA + ((i + a + NA) % NA)) * 3; x += this.flow[q]!; y += this.flow[q + 1]!; z += this.flow[q + 2]!; }
      this.parts[j * NA + i] = ease(0.985, 0.90, Math.hypot(x, y, z) / 9);
    }
    this.measure();
    // (it starts thin at its line and stands up from there)
    for (let c = 0; c < CELLS; c++) {
      if (this.inside[c]! >= 0.05) continue;
      const o = c * CH + X0, [from, over] = style.taper([m[o]!, m[o + 1]!, m[o + 2]!]);
      this.thick[c]! *= mix(from, 1, ease(0, over, this.inside[c]!));
    }
    // (it fills a fold in the skin, as under a lower lip: hair doesn't lie down into it)
    let even: Float32Array = new Float32Array(CELLS);
    for (let c = 0; c < CELLS; c++) even[c] = m[c * CH]! + this.thick[c]!;
    for (let t = 0; t < 4; t++) even = evened(even);
    for (let c = 0; c < CELLS; c++) this.thick[c]! += Math.max(0, even[c]! - m[c * CH]! - this.thick[c]!) * ease(0.0015, 0.005, this.edge[c]!);
    for (let c = 0; c < CELLS * 3; c++) this.out[c] = at[c]! + n[c]! * this.thick[(c / 3) | 0]!;
    facingOf(this.out, this.face);
    // (let down, it's lit as what hangs over it is: a head turns in under its back, hair doesn't)
    if (style.down) for (let c = 0; c < CELLS; c++) { const f = unit([this.face[c * 3]!, 0, this.face[c * 3 + 2]!]), y = Math.max(0.12, this.face[c * 3 + 1]!); if (this.face[c * 3 + 1]! < 0.12) this.face.set(unit([f[0], y, f[2]]), c * 3); }
  }

  /** how far in from its line each place is: on from what's outside, over the skin, there and back over the map */
  private measure(): void {
    const { inside: d, bare, head: { at } } = this;
    for (let c = 0; c < CELLS; c++) d[c] = bare[c]! > 0 ? 0.05 : 0;
    const from = (c: number, q: number) => { if (d[q]! + 0.0005 < d[c]!) d[c] = Math.min(d[c]!, d[q]! + Math.hypot(at[c * 3]! - at[q * 3]!, at[c * 3 + 1]! - at[q * 3 + 1]!, at[c * 3 + 2]! - at[q * 3 + 2]!)); };
    for (let t = 0; t < 4; t++) {
      const s = t % 2 ? -1 : 1;
      for (let y = 0; y < NB; y++) for (let x = 0; x < NA; x++) {
        const j = s > 0 ? y : NB - 1 - y, i = s > 0 ? x : NA - 1 - x, c = j * NA + i, back = j - s >= 0 && j - s < NB ? j - s : j;
        if (!d[c]) continue;
        from(c, j * NA + ((i - s + NA) % NA));
        for (const k of [-1, 0, 1]) from(c, back * NA + ((i + k + NA) % NA));
      }
    }
  }

  /** a number, or three, of the map between its places */
  one(f: Float32Array, i: number, j: number, stride = 1, k = 0): number {
    const J = Math.min(NB - 1.001, Math.max(0, j)), a = Math.floor(i), b = Math.floor(J), u = i - a, v = J - b, i0 = ((a % NA) + NA) % NA, i1 = (i0 + 1) % NA;
    return mix(mix(f[(b * NA + i0) * stride + k]!, f[(b * NA + i1) * stride + k]!, u), mix(f[((b + 1) * NA + i0) * stride + k]!, f[((b + 1) * NA + i1) * stride + k]!, u), v);
  }
  three(f: Float32Array, i: number, j: number, stride = 3, k = 0): V3 { return [this.one(f, i, j, stride, k), this.one(f, i, j, stride, k + 1), this.one(f, i, j, stride, k + 2)]; }
  /** where a point in space lies on the map */
  over(p: V3): [number, number] {
    const M = this.head.mid, x = p[0] - M[0], y = p[1] - M[1], z = p[2] - M[2], r = Math.hypot(x, y, z);
    return [lon(y / r, z / r), lat(x / r)];
  }
  /** how light it is at a place, 0 … 1: slowly from one part of a head to another, and where it goes grey first */
  toneAt(p: V3): number { return Math.min(0.95, Math.max(0.05, 0.5 + this.style.pale(p) + 0.17 * wander(p[0] * 17, p[1] * 17, p[2] * 17, this.seed + 3))); }
  /** what share of its thickness the mass fills (less where it's short: there's little room over it for the locks) */
  massAt(T: number): number { return mix(mix(this.style.mass * mix(0.6, 1, ease(0.004, 0.016, T)), 1 - this.style.free / Math.max(T, 0.008), ease(0.008, 0.018, T)), 1, this.lift); }
  /** how much nearer to the outside the mass lies than that: of few big triangles, it would cut under a chin */
  private lift = 0;
  /** how dark it gets down between the locks: cropped close there's no depth for the light to be lost in, 0 … 1 */
  deepAt(i: number, j: number): number { return (this.style.shade ?? 1) * mix(0.3, 1, ease(0.003, 0.015, this.one(this.thick, i, j))); }
  /** what it goes with: the neck, the chest, the jaw, a smile */
  goes(i: number, j: number): number[] { return [NECK, CHEST, JAW, SMILE].map(k => this.one(this.head.m, i, j, CH, k)); }
  /** how it lies in furrows: high along the middle of a bunch, low between two, -1 … 1; long the way it's combed */
  furrow(i: number, j: number): number {
    let p = this.three(this.head.at, i, j), sum = 0, w = 0;
    const from = this.over(p);
    let [a, b] = from;
    // (curls lie in lumps, as long as they're wide)
    for (let s = 0; s < (this.curly && this.style.curl.strands > 1 ? 1 : 4); s++) {
      const k = 1 - s / 5;
      sum += k * wander(p[0] * this.style.bunch, p[1] * this.style.bunch, p[2] * this.style.bunch, this.seed); w += k;
      const f = this.three(this.flow, a, b);
      p = [p[0] - f[0] * 0.009, p[1] - f[1] * 0.009, p[2] - f[2] * 0.009];
      [a, b] = this.over(p);
      p = this.three(this.head.at, a, b);
    }
    return Math.min(1, Math.max(-1, (sum / w) * 2.2));
  }

  /** where over the top of the head, on the map, a place `x` m to a side is */
  partAt(x: number): number {
    const i = Math.round(lon(1, 0)) % NA, at = (j: number) => this.head.m[(j * NA + i) * CH + X0]!;
    for (let j = 1; j + 1 < NB; j++) if ((at(j) - x) * (at(j + 1) - x) <= 0) return j + (x - at(j)) / ((at(j + 1) - at(j)) || 1);
    return 0;
  }
  /**
   * Along the way it's combed from a place, over the outside of it, `by` m at a time (less than 0: back towards the
   * roots), so far at the most: to its line, to a parting, or to where it's combed too many ways at once.
   */
  follow(p: V3, by: number, far: number, stop: (p: V3) => boolean = () => false): V3[] {
    const { style } = this, path: V3[] = [];
    // (the outside of the hair isn't straight out over its own place, seen from the middle: found by coming nearer)
    const onto = (q: V3): [number, number] => { let t = q, c = this.over(t); for (let k = 0; k < 3; k++) { const o = this.three(this.out, c[0], c[1]); t = [t[0] + (q[0] - o[0]) * 0.8, t[1] + (q[1] - o[1]) * 0.8, t[2] + (q[2] - o[2]) * 0.8]; c = this.over(t); } return c; };
    let [a, b] = onto(p), was: V3 | null = null;
    p = this.three(this.out, a, b); path.push(p);
    for (let gone = 0; gone < far; gone += Math.abs(by)) {
      const f = unit(this.three(this.flow, a, b));
      if (was && dot(f, was) < 0.6) break;
      const q: V3 = [p[0] + f[0] * by, p[1] + f[1] * by, p[2] + f[2] * by];
      [a, b] = onto(q);
      const m = this.three(this.head.m, a, b, CH, X0);
      if (this.one(this.edge, a, b) < 0.0015 || (style.part !== undefined && m[1] > 1.695 && Math.abs(m[0] - style.part) < (m[2] > -0.045 ? 0.0055 : 0.003)) || (style.part !== undefined && this.one(this.parts, a, b) > 0.5)) break;
      p = this.three(this.out, a, b); was = f;
      if (stop(p)) break;
      path.push(p);
    }
    return path;
  }

  /** how far under what's worn a place is, 0 … 1 */
  under(p: V3): number { const [i, j] = this.over(p); return this.one(this.head.m, i, j, CH, WORN); }

  /** the mass: the volume's own surface, drawn in a little, furrowed, down to the skin at its edge */
  mass(to: Mesh, fine: Fineness): void {
    // (a mouth is small: with a head's big triangles a beard lay across the lips)
    const { style } = this, step = fine.mass * (style.tuft && fine.layers.length <= 1 ? 1.25 : 1) * style.coarse * (this.slot !== 2 && fine.layers.length === 1 ? 0.76 : 1), nb = Math.ceil(NB / step), lone = !fine.layers.length;
    interface P { a: number; b: number; e: number; id: number; /** (the same place, where the map's two sides meet) */ twin?: P; /** on a parting */ part?: boolean }
    const grid: P[][] = [], rows = Array.from({ length: nb + 1 }, (_, j) => (j / nb) * (NB - 1)), part = fine.layers.length > 1 && style.part !== undefined ? this.partAt(style.part) : 0;
    // (a parting is a line of its own points, open down to the skin, and one to either side of it: it's narrower than what's between two rows)
    if (part) { const by = 0.8, near = rows.filter(b => Math.abs(b - part) > by * 1.7); rows.splice(0, rows.length, ...[...near, part - by, part, part + by].sort((a, b) => a - b)); }
    for (let j = 0; j < rows.length; j++) {
      const b = rows[j]!, many = Math.max(6, Math.round((NA / step) * Math.max(0.12, Math.cos(((b + 0.5) / NB - 0.5) * Math.PI))));
      grid.push(Array.from({ length: many + 1 }, (_, i) => { const a = (i / many) * NA; return { a, b, e: this.one(this.edge, a, b), id: -1, ...(b === part && part ? { part: true } : {}) }; }));
      grid[j]![many]!.twin = grid[j]![0]!;
    }
    const first = to.n, start = to.index.length;
    const put = (p: P): number => {
      if (p.twin) return put(p.twin);
      if (p.id >= 0) return p.id;
      const S = this.three(this.head.at, p.a, p.b), N = unit(this.three(this.head.n, p.a, p.b)), T = this.one(this.thick, p.a, p.b), f = lone ? 0 : this.furrow(p.a, p.b);
      const rim = ease(0, 0.006, p.e), h = (lone ? T * 0.97 : Math.max(T * this.massAt(T) * (1 + style.furrow * (f - 0.7) * 0.7), Math.min(0.0022, T * 0.8))) - (1 - rim) * 0.0012;
      // (a parting's own line lies on the skin where it's open and climbs behind that: left up at the hair's height it was a hole with a black inside)
      const X = this.three(this.head.m, p.a, p.b, CH, X0), up = p.part ? mix(h, 0.0012, ease(-0.020, 0.014, X[2]) * ease(1.690, 1.700, X[1])) : h;
      const x: V3 = [S[0] + N[0] * up, S[1] + N[1] * up, S[2] + N[2] * up], along = this.runs(p.a, p.b);
      const lit = style.shine(X), [thin, rimBy] = style.rim(X), much = this.deepAt(p.a, p.b);
      for (let q = 0; q < 3; q++) along[q]! *= lit;
      return p.id = to.point(x, unit(this.three(this.face, p.a, p.b)), 0.5, 0.5, this.goes(p.a, p.b), this.slot, (lone ? 1 : mix(thin, 1, ease(0, rimBy, this.one(this.inside, p.a, p.b)))) * this.one(this.full, p.a, p.b) * (p.part ? 1 - 0.97 * ease(-0.010, 0.025, X[2]) * ease(1.690, 1.700, X[1]) : 1), lone || p.part ? 0.85 : (1 - much * (0.34 - 0.2 * f)) * (1 - (style.part === undefined ? 0.45 : 0.2) * this.one(this.parts, p.a, p.b)), this.toneAt(X), lone || p.part ? 0.95 : 1 - much * (0.26 - 0.2 * f), along);
    };
    const cut = new Map<string, P>();
    const tri = (a: P, b: P, c: P): void => {
      const q = [a, b, c], on = q.map(p => p.e > 0);
      if (!on.some(Boolean)) return;
      const poly: P[] = [];
      for (let k = 0; k < 3; k++) {
        const p = q[k]!, r = q[(k + 1) % 3]!;
        if (on[k]) poly.push(p);
        if (on[k] !== on[(k + 1) % 3]) {
          const [s, t] = on[k] ? [p, r] : [r, p], key = `${s.a},${s.b},${t.a},${t.b}`;
          let x = cut.get(key);
          if (!x) { const w = s.e / (s.e - t.e); cut.set(key, x = { a: mix(s.a, t.a, w), b: mix(s.b, t.b, w), e: 0, id: -1 }); }
          poly.push(x);
        }
      }
      for (let k = 1; k + 1 < poly.length; k++) to.index.push(put(poly[0]!), put(poly[k]!), put(poly[k + 1]!));
    };
    // (rows have as many places as they're long: stitched like the lanes of a race)
    for (let j = 0; j + 1 < grid.length; j++) {
      const lo = grid[j]!, hi = grid[j + 1]!;
      let i = 0, k = 0;
      while (i < lo.length - 1 || k < hi.length - 1) {
        if (k >= hi.length - 1 || (i < lo.length - 1 && lo[i + 1]!.a <= hi[k + 1]!.a)) { tri(lo[i]!, hi[k]!, lo[i + 1]!); i++; } else { tri(lo[i]!, hi[k]!, hi[k + 1]!); k++; }
      }
    }
    if (lone) return;
    // its furrows shade it: two fifths the volume's own facing, the rest the surface's
    const g = new Float32Array((to.n - first) * 3);
    const P = to.pos;
    for (let t = 0; t < to.index.length; t += 3) {
      const [a, b, c] = [to.index[t]!, to.index[t + 1]!, to.index[t + 2]!];
      if (a < first) continue;
      const w = cross([P[b * 3]! - P[a * 3]!, P[b * 3 + 1]! - P[a * 3 + 1]!, P[b * 3 + 2]! - P[a * 3 + 2]!], [P[c * 3]! - P[a * 3]!, P[c * 3 + 1]! - P[a * 3 + 1]!, P[c * 3 + 2]! - P[a * 3 + 2]!]);
      for (const i of [a, b, c]) for (let q = 0; q < 3; q++) g[(i - first) * 3 + q]! += w[q]!;
    }
    for (let i = first; i < to.n; i++) {
      const o = (i - first) * 3, s = unit([g[o]!, g[o + 1]!, g[o + 2]!]), was: V3 = [to.nrm[i * 4]! / 127, to.nrm[i * 4 + 1]! / 127, to.nrm[i * 4 + 2]! / 127], k = dot(s, was) < 0 ? -0.5 : 0.5;
      const x = unit([was[0] * 0.4 + s[0] * k * 1.2, was[1] * 0.4 + s[1] * k * 1.2, was[2] * 0.4 + s[2] * k * 1.2]);
      for (let q = 0; q < 3; q++) to.nrm[i * 4 + q] = Math.round(x[q]! * 127);
    }
    this.comb(to, start);
  }

  /**
   * Which strands are drawn on the mass, and which way they run: it's parted into patches, in each of which hair is
   * combed one way (a side of a head is one, a swept top several), and each has its strands along that, measured over
   * the skin. (By one rule for a whole head they bent at every triangle, like the lines of a maze; laid out flat patch
   * by patch they broke off along a line across the back.) From `start` on in the index.
   */
  private comb(to: Mesh, start: number): void {
    const { pos: P, index } = to, many = (index.length - start) / 3, r = rng(this.seed + 11);
    const way: V3[] = [], face: V3[] = [], beside = new Map<number, number[]>(), edgeOf = (a: number, b: number) => (a < b ? a * 1048576 + b : b * 1048576 + a);
    for (let t = 0; t < many; t++) {
      const v = [0, 1, 2].map(k => index[start + t * 3 + k]!), c = [0, 1, 2].map(q => (P[v[0]! * 3 + q]! + P[v[1]! * 3 + q]! + P[v[2]! * 3 + q]!) / 3) as V3, [i, j] = this.over(c);
      way.push(unit(this.three(this.flow, i, j))); face.push(unit(this.three(this.face, i, j)));
      for (let k = 0; k < 3; k++) { const e = edgeOf(v[k]!, v[(k + 1) % 3]!); if (!beside.has(e)) beside.set(e, []); beside.get(e)!.push(t); }
    }
    const patch = new Int32Array(many).fill(-1), taken = new Uint8Array(to.n), was = to.shade.slice();
    // (from all over, not row by row)
    const order = Array.from({ length: many }, (_, t) => t);
    for (let t = many - 1; t > 0; t--) { const o = Math.floor(r() * (t + 1)), was = order[t]!; order[t] = order[o]!; order[o] = was; }
    for (const s of order) {
      if (patch[s] !== -1) continue;
      // where each point lies in it: across its strands, along them (as they'd run on the skin there: over the crown and down is still one way)
      const f = way[s]!, all = [s], put = new Map<number, [number, number]>([[index[start + s * 3]!, [0, 0]]]);
      patch[s] = s;
      for (let q = 0; q < all.length; q++) {
        const t = all[q]!, across = unit(cross(face[t]!, way[t]!)), on = cross(across, face[t]!), v = [0, 1, 2].map(k => index[start + t * 3 + k]!), had = v.filter(i => put.has(i));
        for (const i of v) {
          if (put.has(i)) continue;
          let x = 0, y = 0;
          for (const o of had) {
            const d: V3 = [P[i * 3]! - P[o * 3]!, P[i * 3 + 1]! - P[o * 3 + 1]!, P[i * 3 + 2]! - P[o * 3 + 2]!], was = put.get(o)!;
            x += was[0] + dot(d, across); y += was[1] + dot(d, on);
          }
          put.set(i, [x / had.length, y / had.length]);
        }
        for (let k = 0; k < 3; k++) for (const o of beside.get(edgeOf(v[k]!, v[(k + 1) % 3]!))!) if (patch[o] === -1 && Math.abs(dot(way[o]!, unit(cross(face[o]!, f)))) < 0.34 && dot(way[o]!, on) > 0.8) { patch[o] = s; all.push(o); }
      }
      // (each point where all its neighbours have it, not only the first that was asked: no strand bends at one triangle alone)
      const names = [...put.keys()], nth = new Map(names.map((i, q) => [i, q])), many = names.length, X = new Float64Array(many), Y = new Float64Array(many), sides: number[] = [], deg = new Uint16Array(many);
      names.forEach((i, q) => { [X[q], Y[q]] = put.get(i)!; });
      for (const t of all) {
        const a = unit(cross(face[t]!, way[t]!)), on = cross(a, face[t]!);
        for (let k = 0; k < 3; k++) {
          const i = index[start + t * 3 + k]!, o = index[start + t * 3 + ((k + 1) % 3)]!, d: V3 = [P[i * 3]! - P[o * 3]!, P[i * 3 + 1]! - P[o * 3 + 1]!, P[i * 3 + 2]! - P[o * 3 + 2]!], p = nth.get(i)!, q = nth.get(o)!;
          sides.push(p, q, dot(d, a), dot(d, on)); deg[p]!++; deg[q]!++;
        }
      }
      const X1 = new Float64Array(many), Y1 = new Float64Array(many);
      for (let pass = 0; pass < 30; pass++) {
        X1.fill(0); Y1.fill(0);
        for (let e = 0; e < sides.length; e += 4) {
          const p = sides[e]!, q = sides[e + 1]!, x = sides[e + 2]!, y = sides[e + 3]!;
          X1[p]! += X[q]! + x; Y1[p]! += Y[q]! + y; X1[q]! += X[p]! - x; Y1[q]! += Y[p]! - y;
        }
        for (let q = 0; q < many; q++) { X[q] = X1[q]! / deg[q]!; Y[q] = Y1[q]! / deg[q]!; }
      }
      names.forEach((i, q) => put.set(i, [X[q]!, Y[q]!]));
      // (where hair is combed too many ways at once for strands to be drawn along it, they fade out: the next would run zigzag)
      const off = new Float32Array(many);
      for (const t of all) {
        const v = [0, 1, 2].map(k => index[start + t * 3 + k]!), n = v.map(i => nth.get(i)!), a = unit(cross(face[t]!, way[t]!)), on = cross(a, face[t]!);
        const e = [1, 2].map(k => { const d: V3 = [P[v[k]! * 3]! - P[v[0]! * 3]!, P[v[k]! * 3 + 1]! - P[v[0]! * 3 + 1]!, P[v[k]! * 3 + 2]! - P[v[0]! * 3 + 2]!]; return [dot(d, a), dot(d, on), X[n[k]!]! - X[n[0]!]!] as const; }) as [readonly [number, number, number], readonly [number, number, number]];
        const [[p1, q1, x1], [p2, q2, x2]] = e, det = p1 * q2 - p2 * q1, ga = x1 * q2 - x2 * q1, go = p1 * x2 - p2 * x1;
        const bent = Math.abs(det) < 1e-12 ? 1 : Math.abs(Math.atan2(go * Math.sign(det), ga * Math.sign(det)));
        for (const q of n) off[q] = Math.max(off[q]!, bent);
      }
      // (on from the patches beside it: a strand that crosses a border goes on over it)
      let u0 = 0, v0 = 0, shared = 0;
      for (const [i, [x, y]] of put) if (taken[i]) { const [u, v] = to.lies(i); u0 += u - x; v0 += v - y; shared++; }
      u0 = shared ? u0 / shared : 0.5; v0 = shared ? v0 / shared : 0.25;
      let lo = 9, hi = -9;
      for (const [, y] of put.values()) { lo = Math.min(lo, v0 + y); hi = Math.max(hi, v0 + y); }
      if (lo < 0 || hi > 0.5) v0 += 0.25 - (lo + hi) / 2;
      const mine = new Map<number, number>();
      for (const [i, [x, y]] of put) {
        // (a point two patches share is there twice)
        const at = taken[i] ? to.again(i) : i;
        taken[i] = 1; mine.set(i, at);
        to.lay(at, u0 + x, v0 + y);
        // (twice there, it had been dulled twice; and single short hairs run every way as it is: dulled patch by patch a cropped head had a crease at the temples)
        for (let q = 0; q < 4; q++) to.shade[at * 4 + q] = was[i * 4 + q]!;
        if (!(to.brow && to.curl)) to.dull(at, ease(0.42, 0.12, off[nth.get(i)!]!) ** 2);
      }
      for (const t of all) for (let k = 0; k < 3; k++) index[start + t * 3 + k] = mine.get(index[start + t * 3 + k]!)!;
    }
  }

  /** where locks start: spread evenly over what grows (`within` so far of its line, m), no two nearer than the style has them (`by`: times that) */
  roots(by: number, r: () => number, within = 1): [number, number][] {
    const cells: number[] = [], sum: number[] = [];
    let all = 0;
    const { edge, head } = this;
    for (let j = 0; j < NB; j++) {
      const cos = Math.cos(((j + 0.5) / NB - 0.5) * Math.PI);
      for (let i = 0; i < NA; i++) { const c = j * NA + i; if (edge[c]! <= 0 || this.inside[c]! > within) continue; const x = head.m[c * CH]!; all += (x * x * cos * TAU * Math.PI) / CELLS / Math.max(0.2, dot(way(i, j), [head.n[c * 3]!, head.n[c * 3 + 1]!, head.n[c * 3 + 2]!])); cells.push(c); sum.push(all); }
    }
    // (those there are already, by where in the space round the head they are: the last in each box, and the one before each)
    const out: [number, number][] = [], SIDE = 0.012, BOX = 28, last = new Int32Array(BOX ** 3).fill(-1), before: number[] = [], P: number[] = [], box = (v: number, k: number) => Math.min(BOX - 1, Math.max(0, Math.floor((v - this.head.mid[k]!) / SIDE) + BOX / 2));
    const tries = Math.min(30000, Math.round((all / (this.style.gap * by) ** 2) * 7));
    for (let t = 0; t < tries; t++) {
      const x = r() * all;
      let lo = 0, hi = sum.length - 1;
      while (lo < hi) { const k = (lo + hi) >> 1; if (sum[k]! < x) lo = k + 1; else hi = k; }
      const c = cells[lo]!, i = (c % NA) + r() - 0.5, j = Math.floor(c / NA) + r() - 0.5;
      const p = this.three(head.at, i, j), o = c * CH + X0, gap = this.style.gap * by * this.style.apart([head.m[o]!, head.m[o + 1]!, head.m[o + 2]!]);
      let clear = true;
      const lows = p.map((v, k) => box(v - gap, k)), tops = p.map((v, k) => box(v + gap, k));
      for (let a = lows[0]!; a <= tops[0]! && clear; a++) for (let b = lows[1]!; b <= tops[1]! && clear; b++) for (let d = lows[2]!; d <= tops[2]! && clear; d++) {
        for (let q = last[(a * BOX + b) * BOX + d]!; q >= 0; q = before[q]!) if ((P[q * 3]! - p[0]) ** 2 + (P[q * 3 + 1]! - p[1]) ** 2 + (P[q * 3 + 2]! - p[2]) ** 2 < gap * gap) { clear = false; break; }
      }
      if (!clear || this.one(edge, i, j) <= 0) continue;
      const k = (box(p[0], 0) * BOX + box(p[1], 1)) * BOX + box(p[2], 2);
      before.push(last[k]!); last[k] = P.length / 3; P.push(p[0], p[1], p[2]);
      out.push([i, j]);
    }
    return out;
  }

  /**
   * (Short hair climbs slowly and keeps to the head: a lock that shot up out of it was cut off at a fleck.)
   * One lock from its root: out of the skin, up to its layer (`layer`: the share of the volume's thickness it lies at),
   * then the way it's combed, holding its own course a little; where the head curves away under it, it goes on, and is
   * cut where it would leave the shape by more than `past`.
   */
  lock(i: number, j: number, layer: number, long: number, steps: number, past: number, turn: number, up: number): { path: V3[]; out: V3[]; high: number[]; long: number } | null {
    const small = Math.max(steps * 2, Math.ceil(long / (this.style.curl.by > 0 ? 0.0025 : 0.004))), ds = long / small, close = ease(0.016, 0.009, this.one(this.thick, i, j)), most = Math.tan(this.style.stiff * mix(1, Math.max(1, 80 / this.style.stiff), close) * ds), ct = Math.cos(turn), st = Math.sin(turn);
    let a = i, b = j, N = unit(this.three(this.head.n, a, b)), S = this.three(this.head.at, a, b);
    // (where hair is thick it starts just under the mass's top, not on the skin: what's down in there is never seen, and
    // a lock that climbed all the way through came out so far on that the front of a head had none)
    const T0 = this.one(this.thick, a, b), from = this.style.mass ? Math.min(0.9, (0.86 * this.massAt(T0)) / layer) * ease(0.005, 0.011, T0) : 0, h0 = from > 0 ? from * layer * T0 : -0.001;
    let p: V3 = [S[0] + N[0] * h0, S[1] + N[1] * h0, S[2] + N[2] * h0], d: V3 | null = null;
    const path: V3[] = [p], out: V3[] = [N], high: number[] = [from * layer], bent: V3[] = [];
    for (let s = 1; s <= small; s++) {
      const f = unit(this.three(this.flow, a, b)), side = cross(N, f), T = this.one(this.thick, a, b), H = layer * T + CLEAR, run = 0.002 + up * mix(1, 2.2, close) * mix(1, 0.7, ease(0.012, 0.030, T)) * H, u = Math.min(1, (s * ds) / run);
      // on along the skin, less while it's still climbing; and as high over that as it is by now
      const go = ds / Math.hypot(1, (2 * H * (1 - from) * (1 - u)) / run), t: V3 = [S[0] + (f[0] * ct + side[0] * st) * go, S[1] + (f[1] * ct + side[1] * st) * go, S[2] + (f[2] * ct + side[2] * st) * go];
      [a, b] = this.over(t);
      N = unit(this.three(this.head.n, a, b)); S = this.three(this.head.at, a, b);
      let T2 = this.one(this.thick, a, b), h2 = (layer * T2 + CLEAR) * mix(from, 1, 1 - (1 - u) ** 2), q: V3 = [S[0] + N[0] * h2, S[1] + N[1] * h2, S[2] + N[2] * h2];
      const to = unit([q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
      if (d && u >= 1) {
        // (over the edge of a jaw it goes on, it doesn't fold under: it turns in only so much)
        const by = dot(to, d), x: V3 = [to[0] - d[0] * by, to[1] - d[1] * by, to[2] - d[2] * by], l = Math.hypot(x[0], x[1], x[2]);
        if (dot(x, N) < 0 && l > most * Math.max(by, 0.01)) {
          const e = unit([d[0] + (x[0] / l) * most, d[1] + (x[1] / l) * most, d[2] + (x[2] / l) * most]);
          q = [p[0] + e[0] * ds, p[1] + e[1] * ds, p[2] + e[2] * ds];
          [a, b] = this.over(q);
          N = unit(this.three(this.head.n, a, b)); S = this.three(this.head.at, a, b); T2 = this.one(this.thick, a, b);
          h2 = dot([q[0] - S[0], q[1] - S[1], q[2] - S[2]], N);
        }
      }
      d = unit([q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
      // never in the head
      const E = this.one(this.edge, a, b), least = Math.max(Math.min(0.0012, T2 * 0.3 + 0.0006), E < 0 ? 0.0022 : 0) * Math.min(1, s / 2);
      if (h2 < least) { for (let c = 0; c < 3; c++) q[c]! += N[c]! * (least - h2); h2 = least; }
      // (out of the shape: cut here, as a barber would)
      if (h2 > Math.max(T2, E < 0 ? 0.0024 : 0) + past * Math.min(1, T2 / 0.0025) || E < -this.style.over(this.three(this.head.m, a, b, CH, X0))) { if (s < 3) return null; break; }
      p = q; path.push(p); out.push(N); high.push(T2 > 0.0005 ? Math.min(1.2, h2 / T2) : 1);
    }
    const many = path.length - 1;
    if (many < 2) return null;
    // (hair has no elbows)
    for (let t = 0; t < 2; t++) for (let s = 1, was = path[0]!; s < many; s++) { const a = was, b = path[s]!, c = path[s + 1]!; was = b; path[s] = [0, 1, 2].map(k => (a[k]! + 2 * b[k]! + c[k]!) / 4) as V3; }
    // (its tip lies down among the others again: standing off, it showed as a loop along the top of a head)
    if (this.slot === 2 && !this.style.brow && !this.curly && past < 0.004) for (let s = 1; s <= many; s++) {
      const [a, b] = this.over(path[s]!), T = this.one(this.thick, a, b), down = ease(0.55, 1, s / many) * 0.28 * T * ease(0.008, 0.013, T) * ease(0.004, 0.012, this.one(this.edge, a, b));
      if (down > 0) path[s] = [0, 1, 2].map(k => path[s]![k]! - out[s]![k]! * down) as V3;
    }
    const { curl } = this.style;
    if (curl.by > 0) {
      const from = turn * 40;
      for (let s = 1; s <= many; s++) {
        const N = out[s]!, a = path[s - 1]!, b = path[Math.min(many, s + 1)]!, d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), side = unit(cross(N, d)), w = (s * ds * TAU) / curl.each + from, far = curl.by * ease(0, 0.012, s * ds), x = Math.cos(w) * far, y = (Math.sin(w) + (this.style.curl.strands > 1 ? 0.15 : 0.6)) * far * curl.up;
        bent.push([path[s]![0] + side[0] * x + N[0] * y, path[s]![1] + side[1] * x + N[1] * y, path[s]![2] + side[2] * x + N[2] * y]);
      }
      for (let s = 1; s <= many; s++) path[s] = bent[s - 1]!;
    }
    // as few points as were asked for
    const at = (k: number): [number, number, number] => { const x = (k / steps) * many, i = Math.min(many - 1, Math.floor(x)); return [i, i + 1, x - i]; };
    const pick = (of: V3[]) => Array.from({ length: steps + 1 }, (_, k): V3 => { const [i, j, w] = at(k); return [0, 1, 2].map(c => mix(of[i]![c]!, of[j]![c]!, w)) as V3; });
    return { path: pick(path), out: pick(out).map(unit), high: Array.from({ length: steps + 1 }, (_, k) => { const [i, j, w] = at(k); return mix(high[i]!, high[j]!, w); }), long: many * ds };
  }

  /** a lock as a strip: bowed across, twisted a little, its middle full of strands and its sides and end thinning out to single ones */
  strip(to: Mesh, l: { path: V3[]; out: V3[]; high: number[]; long: number }, wide: number, across: 2 | 3 | 1, tone: number, deep: number, r: () => number, full = 1): void {
    const K = l.path.length - 1, twist = (r() - 0.5) * this.style.twist, u0 = 0.05 + r() * 0.85, v0 = 0.02 + r() * 0.3, first = to.n;
    let gone = 0;
    for (let k = 0; k <= K; k++) {
      const p = l.path[k]!, a = l.path[Math.max(0, k - 1)]!, b = l.path[Math.min(K, k + 1)]!, d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), t = k / K;
      if (k) gone += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
      const [i, j] = this.over(p), F = unit(this.three(this.face, i, j)), by = dot(l.out[k]!, d);
      const o = unit([l.out[k]![0] - d[0] * by, l.out[k]![1] - d[1] * by, l.out[k]![2] - d[2] * by]), s = cross(d, o);
      const an = twist * (t - 0.3), ca = Math.cos(an), sa = Math.sin(an), A: V3 = [s[0] * ca + o[0] * sa, s[1] * ca + o[1] * sa, s[2] * ca + o[2] * sa], O = cross(A, d);
      const w = (wide / 2) * (t < 0.3 ? mix(0.12, 1, t / 0.3) : mix(1, this.style.tip, ((t - 0.3) / 0.7) ** 1.5));
      const g = this.goes(i, j), hi = l.high[k]!, much = this.deepAt(i, j), sky = 1 - much * (1 - mix(0.6, 1, ease(0.2, 1, hi)) * mix(0.85, 1, deep)), dep = 1 - much * (1 - mix(0.55, 1, ease(0.3, 1, hi * mix(0.9, 1, t))) * deep);
      const c = this.style.own * mix(0.7, 1, much), here = this.one(this.full, i, j), low = this.massAt(this.one(this.thick, i, j));
      // (the light runs along it as along the hair round it: by its own bend alone every lock would have a bright spot on its knee)
      const w0 = this.runs(i, j), own = this.style.down ? 0 : 0.3, shine = unit([mix(w0[0], d[0], own), mix(w0[1], d[1], own), mix(w0[2], d[2], own)]), lit = this.style.shine(this.three(this.head.m, i, j, CH, X0));
      for (let q = 0; q < 3; q++) shine[q]! *= lit;
      // (it comes out of the mass strand by strand, and ends so)
      const end = full * here * mix(1, this.style.end, ease(0.45, 1, t)) * mix(0.1, 1, ease(low * 0.85, low * 0.85 + 0.12, hi) * ease(0, 0.45, t));
      const put = (x: number, full: number, low_: number, dim: number) => {
        // (flat where it comes out of the skin)
        // (and it comes out of the rest by its middle first, not all along a line)
        const low = k ? Math.min(low_ * mix(2.6, 1, ease(0.15, 0.6, t)), Math.max(low_, hi * this.one(this.thick, i, j) * 0.7)) : 0;
        const q: V3 = [p[0] + A[0] * w * x - O[0] * low, p[1] + A[1] * w * x - O[1] * low, p[2] + A[2] * w * x - O[2] * low];
        // (bowed across, hardly by how it climbs: by that every lock had a bright patch where it comes up out of the rest)
        const e = c * 0.35, bow = x * 1.15 * c, n = unit([mix(F[0], O[0], e) + A[0] * bow, mix(F[1], O[1], e) + A[1] * bow, mix(F[2], O[2], e) + A[2] * bow]);
        to.point(q, n, u0 + x * w, v0 + gone, g, this.slot, full, dep * dim, tone, sky, shine);
      };
      if (k === K || across === 1) { put(0, end, 0, 1); if (across === 1 && k < K) put(0.8, end, 0, 1); }
      else if (across === 2) { const thin = end * mix(this.style.side, 1, 0.45); put(-1, thin, w * 0.2, 0.92); put(1, thin, w * 0.2, 0.92); }
      else {
        // (its sides come down to the mass: standing over it like a bridge, a lock along the top of a head had the sky under it)
        const down = this.slot === 2 ? Math.min(w * 1.5, Math.max(w * 0.4, (hi - low) * this.one(this.thick, i, j) + (this.curly ? 0.0018 : 0.0008))) : w * 0.4;
        put(-1, end * this.style.side, down, 0.82); put(0, end, 0, 1); put(1, end * this.style.side, down, 0.82);
      }
    }
    const row = across === 1 ? 2 : across;
    for (let k = 0; k < K; k++) for (let x = 0; x + 1 < row; x++) {
      const a = first + k * row + x, b = a + row;
      if (k === K - 1) to.index.push(a, first + K * row, a + 1); else to.index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  /** how many points along its locks have */
  private steps(fine: Fineness): number { return this.tufted(fine) ? 2 + (this.curly ? 1 : 0) : fine.steps + (this.style.curl.by > 0 ? Math.round(this.style.curl.more * (fine.steps / 4)) : 0); }

  /** near by, cropped hair is tufts, not locks in layers */
  private tufted(fine: Fineness): boolean { return !!this.style.tuft && fine.layers.length > 1; }
  private layers(fine: Fineness): readonly number[] { return this.tufted(fine) ? [1] : fine.layers; }
  /** a curl keeps its width (what's between them is the mass's) */
  get curly(): boolean { return this.style.curl.by > 0; }

  /** about how many triangles its locks would come to */
  plan(fine: Fineness): number {
    const { head, style, edge } = this, k = this.steps(fine);
    let locks = 0;
    for (let c = 0; c < CELLS; c++) {
      if (edge[c]! <= 0) continue;
      const i = c % NA, j = (c - i) / NA, o = c * CH + X0, x = head.m[c * CH]!, cos = Math.cos(((j + 0.5) / NB - 0.5) * Math.PI), T = this.thick[c]!, apart = style.apart([head.m[o]!, head.m[o + 1]!, head.m[o + 2]!]);
      const here = (x * x * cos * TAU * Math.PI) / CELLS / Math.max(0.2, dot(way(i, j), [head.n[c * 3]!, head.n[c * 3 + 1]!, head.n[c * 3 + 2]!])) / (style.gap * fine.gap * apart) ** 2;
      // (0.6: how close to even spots thrown at random come; shorter hair has fewer layers)
      const layers = this.layers(fine);
      layers.forEach((q, l) => { if (this.curly && layers.length > 2 && !l) return; const across = q < 1 || this.tufted(fine) ? 2 : fine.across; locks += 0.6 * here * (T < 0.005 && l !== 1 && q < 1 ? 0 : Math.min(1, Math.max(0, (T / Math.max(1e-6, style.nap) - 0.6) / 1.1))) * ((across - 1) * (2 * k - 1)); });
    }
    return locks;
  }

  /** the way the light finds hair running there: as it's combed; let down, straight on down over where the head turns in under it */
  private runs(i: number, j: number): V3 {
    const w = unit(this.three(this.flow, i, j));
    if (!this.style.down) return w;
    const f = unit(this.three(this.face, i, j)), by = dot(w, f);
    return unit([w[0] - f[0] * by, w[1] - f[1] * by, w[2] - f[2] * by]);
  }

  /** short hairs all over it, each one by itself (material.ts: past the first metre across, where the brows are, and in the second half along) */
  nap(to: Mesh, fine: Fineness): void { to.curl = to.brow = 1; this.mass(to, fine); }

  fill(to: Mesh, fine: Fineness): [number, number, number] {
    this.lift = fine.layers.length === 1 && this.style.mass ? 0.45 : 0;
    const { style } = this, r = rng(this.seed), at = () => to.index.length / 3, t0 = at(), steps = this.steps(fine);
    to.curl = style.curl.strands; to.brow = style.brow ? 1 : 0;
    // (cropped, or in tight coils, no hair is followed further than a few millimetres: short ones, as in a fade)
    if (style.curl.strands === 3) to.brow = 1; else if (this.tufted(fine) && !this.curly) to.curl = to.brow = 1;
    if (style.mass) this.mass(to, fine);
    const t1 = at();
    if (fine.layers.length) {
      for (const q of this.layers(fine)) {
        // (curls lie in one tangle: none deep under it)
        if (this.curly && fine.layers.length > 2 && !this.tufted(fine) && q === fine.layers[0]) continue;
        const roots = this.roots(fine.gap * mix(1.15, 0.95, ease(0.3, 1, q)), r);
        for (const [i, j] of roots) {
          const p0 = this.three(this.head.m, i, j, CH, X0), e = this.one(this.edge, i, j), T = this.one(this.thick, i, j);
          if (style.part !== undefined && p0[1] > 1.69 && p0[2] > -0.045 && Math.abs(p0[0] - style.part) < 0.004) continue;
          // (where it's cut close there's room for one layer, and closer still it's an even nap; one goes over into the other lock by lock)
          if (T < style.nap * (0.6 + 1.1 * r()) || (T < 0.005 && q < 1 && q !== fine.layers[1])) continue;
          // (of only one layer, on a head, it lies down on the mass: at its outside, few as they are, locks hovered over it like crumbs)
          const layer = mix(this.massAt(T), 1, fine.layers.length > 1 || this.slot !== 2 || style.brow ? q : this.curly ? 0.05 : 0.35);
          // (short hair lies straighter)
          const bend = (0.32 * wander(p0[0] * 38, p0[1] * 38, p0[2] * 38, this.seed + 7) + (r() - 0.5) * style.loose) * mix(0.55, 1, ease(0.004, 0.010, T));
          const l = this.lock(i, j, layer * (1 + (r() - 0.5) * Math.min(0.14, 0.0022 / Math.max(T, 0.001))), Math.min(style.long(p0, T), 0.055) * (0.78 + 0.44 * r()) * mix(0.72, 1, ease(0, 0.012, e)), steps + (fine.steps > 3 && !style.curl.by && !style.tuft ? (T > 0.014 ? 2 : T > 0.009 ? 1 : 0) : 0), style.past, bend, style.up * mix(0.4, 1, q));
          if (!l || (!style.curl.by && kinked(l.path))) continue;
          // (what hangs over the line comes from behind it: a lock from right at it would be a tuft by itself out on the skin)
          const tip = this.over(l.path[l.path.length - 1]!);
          const past = this.one(this.edge, ...tip);
          if (!this.curly && style.over(p0) > 0.0035 && past < 0 && this.one(this.inside, i, j) < 0.014) continue;
          // (few wide locks: one over the line is a black fleck on the brow or an ear)
          if (fine.layers.length < 3 && !style.brow) {
            const least = Math.min(...l.path.slice(1).map(p => this.one(this.edge, ...this.over(p))));
            if (p0[1] > 1.63 && least < 0.001) continue;
          }
          // (one lock hardly differs from the next: it's the strands in them that do)
          const lean = this.toneAt(p0) + (r() - 0.5) * style.mixed;
          this.strip(to, l, style.wide(p0) * fine.wide * (0.75 + 0.5 * r()) * mix(0.55, 1, ease(0, 0.008, e)), q < 1 || this.tufted(fine) ? 2 : fine.across, Math.min(1, Math.max(0, lean)), mix(0.75, 1, ease(0.2, 1, q)), r, mix(0.55, 1, ease(0, 0.009, e)));
        }
      }
    }
    // the finest and shortest along its line, a few strands together, further and further apart to the last of them
    if (fine.strays && style.wisps) for (const [i, j] of this.roots((style.wisps / style.gap) / Math.sqrt(fine.strays), r, 0.011)) {
      const p0 = this.three(this.head.m, i, j, CH, X0), e = this.one(this.inside, i, j), T = this.one(this.thick, i, j);
      if (r() > mix(0.35, 1, ease(0, 0.007, e))) continue;
      const l = this.lock(i, j, 1, mix(0.007, 0.017, ease(0, 0.01, e)) * (0.7 + 0.6 * r()), 3, 0.004, (r() - 0.5) * 0.7, 1);
      if (l && !kinked(l.path)) this.strip(to, l, 0.0034 + 0.0022 * r(), 2, this.toneAt(p0) + 0.06, 1, r, mix(0.34, 0.75, ease(0.001, 0.010, e)) * (T > 0.0005 ? 1 : 0.6));
    }
    const t2 = at();
    if (fine.strays) {
      for (const [i, j] of this.roots(style.strays / style.gap / fine.strays, r)) {
        const p0 = this.three(this.head.m, i, j, CH, X0), T = this.one(this.thick, i, j);
        const l = this.lock(i, j, 1 + (14 + 51 * r()) * style.past, style.long(p0, T) * (0.8 + 0.5 * r()), 6, style.past * 1.3, (r() - 0.5) * 1.1, style.up);
        // (none by itself out on the skin: from the front that's a scratch on a temple)
        if (l && !kinked(l.path) && (this.slot !== 2 || l.path.every(p => this.one(this.edge, ...this.over(p)) > 0.0015 || p[2] < this.head.mid[2]))) this.strip(to, l, 0.0010 + 0.0007 * r(), 1, this.toneAt(p0) + (r() - 0.5) * 0.2, 1, r, 1);
      }
    }
    return [t1 - t0, t2 - t1, at() - t2];
  }
}

/** does a path turn back on itself (where hair is combed two ways side by side) */
const kinked = (p: V3[]): boolean => { for (let k = 2; k < p.length; k++) { const a = p[k - 2]!, b = p[k - 1]!, c = p[k]!; if (dot(unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), unit([c[0] - b[0], c[1] - b[1], c[2] - b[2]])) < 0.5) return true; } return false; };

/** (how many of the kit's ways are anybody's: a child's come after them, and count only on a child) */
const ANYBODYS = 38;
export const seedOf = (f: Figure): number => { let h = 0x2f6b1d + f.face; f.ways.forEach((w, i) => { if (i < ANYBODYS || w) h = Math.imul(h ^ Math.round(w * 1000), 0x5bd1e995) + 0x3c6ef; }); return h >>> 0; };

/** what's one's own in a cut, of who they are: an old man's hairline has mostly gone back */
const partSide = (seed: number): 1 | -1 => ((seed >>> 7) % 100 < 72 ? 1 : -1);
function varyOf(ways: readonly string[], f: Figure, seed: number): Vary {
  const r = rng(seed ^ 0x51ed27), old = Math.min(1, Math.max(0, f.ways[ways.indexOf("old")] ?? 0));
  const long = r() * 2 - 1, back = r(), thin = r(), low = r(), round = r(), peak = r(), soon = r();
  const way = (n: string) => f.ways[ways.indexOf(n)] ?? 0, young = way("child") + way("little") > 0.5 ? 1 : 0;
  // (a young man's is where it was, but for one in seven; from forty on it goes, sooner with some)
  const gone = young ? 0 : mix(soon < 0.14 ? 0.25 + 0.3 * back : 0.10 * back, Math.min(1, 0.12 + 0.88 * back), ease(0.15, 0.85, old));
  return { long, part: partSide(seed), back: gone, thin: old * thin * 0.5, pale: old, low: young ? 0.7 + 0.8 * low : low * (1 - 0.35 * old), round, young, peak: peak < 0.24 ? 0.4 + 2.4 * peak : 0 };
}

/** the styles among what someone wears that are grown here */
export const grownOf = (f: Pick<Figure, "parts" | "sex">): { scalp?: string; beard?: string } => ({ scalp: f.parts.find(n => n in SCALPS), beard: f.sex === "m" ? f.parts.find(n => n in BEARDS) : undefined });

/** some of what's worn, by the bits of `cover` and of `cover2` */
export type Worn = readonly [number, number];

/** what a head's hair is grown on: its skin as the kit has it, as plain numbers (another thread is sent it) */
export interface Ground { skin: Pick<Piece, "sex" | "n" | "pos" | "nrm" | "paint" | "cover" | "cover2" | "mime" | "bone" | "wgt" | "lods">; bones: readonly string[]; ways: readonly string[] }
export interface Coiffure { hair: Grown; /** how much of the picture's painted hair shows on each point of the skin, and how much short hair there is on the scalp besides, two numbers a point, 0 … 255 */ paint: Uint8Array }

/** on a phone the player, who's always near, has a phone's hair too, whatever his kit has */
let small = false;
export function phoneHair(yes: boolean): void { small = yes; }

/** how fine someone's hair is at a level of detail of a kit that has so many */
export const finenessAt = (levels: number, level: number): keyof typeof FINE => (level >= levels - 1 ? "far" : levels - level > 2 ? (small ? "phone" : "near") : levels > 2 && !small ? "middle" : "phone");

/** which of what's worn covers any of a head */
const onHeads = new WeakMap<object, [number, number]>();
function onHead(skin: Ground["skin"], worn: Worn): Worn {
  let bits = onHeads.get(skin);
  if (!bits) { bits = [0, 0]; for (let i = 0; i < skin.n; i++) if (hisPlaces(skin)[i * 3 + 1]! > 1.49) { bits[0] |= skin.cover?.[i] ?? 0; bits[1] |= skin.cover2?.[i] ?? 0; } onHeads.set(skin, bits); }
  return [worn[0] & bits[0], worn[1] & bits[1]];
}
/** (what's worn under hair that hangs, in a number) */
const sumOf = (c: Float32Array | null): number => { let h = 0; if (c) for (const x of c) h = (Math.imul(h, 31) + Math.round(x * 2000)) | 0; return h; };
/** all that someone's hair depends on, or "" for who has none grown */
export function hairKey(f: Figure, skin: Ground["skin"], worn: Worn, clear: Float32Array | null, fine: keyof typeof FINE): string {
  const has = grownOf(f), brow = fine === "near" && f.sex === "m" ? f.brow : undefined;
  return has.scalp || has.beard || brow ? JSON.stringify([has, brow, f.sex, f.ways, f.face, f.heavy, f.thin, f.muscle, f.belly, f.frame, f.aged, onHead(skin, worn), sumOf(clear), fine]) : "";
}
/** the last few heads of hair, by `hairKey`: another coat doesn't grow anybody's hair again */
const kept = new Map<string, Coiffure>();
const KEEP = 4;
export const hasHair = (key: string): boolean => !key || kept.has(key);
export function keepHair(key: string, c: Coiffure): Coiffure {
  kept.delete(key); kept.set(key, c);
  for (const k of kept.keys()) if (kept.size > KEEP) kept.delete(k);
  return c;
}
/** the far level's: grown once a cut on the kit's own head, and which point of the skin each point of it goes with */
const farther = new WeakMap<object, Map<string, { c: Coiffure; by: Uint16Array }>>();
/**
 * Someone's hair as it's seen from far off: everybody's of that cut, moved with their own head. (It's made where
 * they turn up, not by the worker, a crowd's worth of times: it has to cost next to nothing.)
 */
function farHair(g: Ground, f: Figure, at: Float32Array, worn: Worn, clear: Float32Array | null): Coiffure | null {
  const has = grownOf(f), { skin } = g;
  if (!has.scalp && !has.beard) return null;
  const seed = seedOf(f), part = partSide(seed), old = (f.ways[g.ways.indexOf("old")] ?? 0) > 0.4, over = HANGS[has.scalp ?? ""]?.kind === "down" ? partsOf(seed) : [2, 2] as [number, number], key = `${has.scalp} ${has.beard} ${part} ${old} ${onHead(skin, worn)} ${over}`;
  let all = farther.get(skin);
  if (!all) farther.set(skin, (all = new Map()));
  let it = all.get(key);
  if (!it) {
    const c = grow(g, { ...f, ways: [], face: 0 }, skin.pos, worn, null, FINE.far, false, { long: 0, part, back: old ? 0.6 : 0.15, thin: old ? 0.4 : 0, pale: old ? 1 : 0, low: 0.5, round: 0.5, peak: 0 }, over), by = new Uint16Array(c.hair.n), P = c.hair.pos, Q = skin.pos, neck = asHers(skin.sex === "f", [0, 1.49, 0])[1];
    for (let i = 0; i < by.length; i++) {
      let near = 1;
      for (let j = 0; j < skin.n; j++) { const y = Q[j * 3 + 1]!; if (y < neck) continue; const d = (Q[j * 3]! - P[i * 3]!) ** 2 + (y - P[i * 3 + 1]!) ** 2 + (Q[j * 3 + 2]! - P[i * 3 + 2]!) ** 2; if (d < near) { near = d; by[i] = j; } }
    }
    all.set(key, (it = { c, by }));
  }
  const { hair } = it.c, pos = hair.pos.slice();
  for (let i = 0; i < hair.n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k]! += at[it.by[i]! * 3 + k]! - skin.pos[it.by[i]! * 3 + k]!;
  // (what hangs, out over what's worn)
  if (clear) {
    const off = clearBy(clear);
    // (straight forward or back, whichever side of the shoulder it falls on, as falls.ts has it)
    for (let i = 0; i < hair.n; i++) {
      const x = pos[i * 3]!, y = pos[i * 3 + 1]!, to = pos[i * 3 + 2]! > 0 ? 1 : -1;
      for (let t = 0, z = pos[i * 3 + 2]!; t < 24 && Math.abs(z) < 0.24 && Math.hypot(x, z) < off(Math.atan2(x, -z), y, true) + (to > 0 ? 0.024 : 0.014); t++) pos[i * 3 + 2] = z += to * 0.008;
    }
  }
  return { hair: { ...hair, pos }, paint: it.c.paint };
}
/** someone's hair, as it was grown before or now */
export function hairOf(g: Ground, f: Figure, at: Float32Array, worn: Worn, clear: Float32Array | null, fine: keyof typeof FINE): Coiffure | null {
  if (fine === "far") return farHair(g, f, at, worn, clear);
  const key = hairKey(f, g.skin, worn, clear, fine);
  return key ? kept.get(key) ?? keepHair(key, grow(g, f, at, worn, clear, FINE[fine], fine === "near")) : null;
}

/**
 * Someone's hair and beard, grown on `skin` as their face and build have it (`at`). `worn`: what they have on, by
 * their bits: nothing grows out through it. `clear`: how far out it lies, for what hangs (falls.ts). `close`: near enough for eyebrows to have hairs.
 */
export function grow({ skin, bones, ways }: Ground, f: Figure, at: Float32Array, worn: Worn, clear: Float32Array | null, fine: Fineness, close = false, as?: Vary, over = partsOf(seedOf(f))): Coiffure {
  const has = grownOf(f), head = new Head(skin, at, worn, [bones.indexOf("neck_01"), bones.indexOf("neck_02")], bones.map((b, i) => (b.startsWith("spine") ? i : -1)).filter(i => i >= 0));
  const to = new Mesh(), seed = seedOf(f), vary = as ?? varyOf(ways, f, seed), parts: [number, number, number] = [0, 0, 0], crops: (Crop | null)[] = [null, null];
  for (const k of [0, 1]) {
    const name = k ? has.beard : has.scalp, style: Style | undefined = name ? (k ? BEARDS : SCALPS)[name]!(vary) : undefined;
    if (style) crops[k] = new Crop(head, style, seed + k * 977, k ? 14 : 2);
  }
  // the short hairs of a fade (a phone's shader draws no single hairs: the paint is all there is of them there)
  const fade = fine.layers.length > 2 ? crops[0]?.style.stubble : undefined, short = fade && new Crop(head, fade, seed + 53, 2);
  // (and what strands it reckons are too wide for a line to thin out in them: a few of those were loose strips on a brow. There it thins less, over its soft shade)
  if (!short && crops[0]?.style.soft) { const { full } = crops[0]; for (let c = 0; c < CELLS; c++) full[c] = Math.min(1, full[c]! * 2.4); }
  if (short) { const t = to.index.length / 3; short.nap(to, fine); parts[0] += to.index.length / 3 - t; }
  const hangs = HANGS[has.scalp ?? ""], most = (fine.most - (to.index.length / 3) * 1.3) * (hangs && fine.layers.length > 2 ? 0.92 : 1);
  // (a head and a beard both, or a great deal of curls: fewer locks, and wider)
  const both = !!crops[0] && !!crops[1], less = Math.sqrt(Math.max(1, crops.reduce((a, c) => a + (c?.plan(fine) ?? 0), 0) / Math.max(1, most * (both ? 0.79 : hangs ? hangs.head : 1))));
  for (const c of crops) c?.fill(to, { ...fine, gap: fine.gap * less, wide: fine.wide * less ** (c!.curly ? 0.35 : 0.8), mass: fine.mass * (both && fine.layers.length <= 1 && crops[0]!.style.curl.strands === 3 ? 1.22 : both && fine.layers.length === 1 ? 1.16 : (both || hangs) && fine.layers.length > 1 ? 1.1 : 1), strays: fine.strays / less }).forEach((many, q) => { parts[q]! += many; });
  if (hangs) { const t = to.index.length / 3; fall(to, crops[0]!, hangs, fine, most * (fine.layers.length > 1 ? 1.1 : 0.75) * (1 - hangs.head), seed + 31, clear && clearBy(clear), vary.long * 0.5 + 0.5, over); parts[1] += to.index.length / 3 - t; }
  // (few enough hairs that each is one of them: the paint under them is their mass)
  if (close && f.brow && f.sex === "m") new Crop(head, brows(...f.brow, vary), seed + 31, 2).fill(to, { ...fine, across: 2, layers: [1], steps: 3 }).forEach((many, q) => { parts[q]! += many; });
  const n = to.n, H = bones.indexOf("Head"), N = bones.indexOf("neck_01"), C = Math.max(bones.indexOf("spine_05"), bones.indexOf("spine_03"));
  const bone = new Uint8Array(n * 4), wgt = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const a = Math.round(to.bw[i * 2]! * 255), b = Math.min(255 - a, Math.round(to.bw[i * 2 + 1]! * 255));
    bone[i * 4] = H; wgt[i * 4] = 255 - a - b;
    if (a) { bone[i * 4 + 1] = N; wgt[i * 4 + 1] = a; }
    if (b) { bone[i * 4 + 2] = C; wgt[i * 4 + 2] = b; }
  }
  const paint = new Uint8Array(skin.n * 2), pos = hisPlaces(skin), cloth = f.sex === "m" && !!(worn[0] || worn[1]);
  for (let i = 0; i < skin.n; i++) {
    const y = pos[i * 3 + 1]!, scalp = skin.paint![i * 4]! / 255, beard = skin.paint![i * 4 + 1]! / 255, tache = skin.paint![i * 4 + 2]! / 255, [c, b] = crops, on = scalp > Math.max(beard, tache);
    paint[i * 2] = 255;
    if (y < 1.49) continue;
    let much = 1;
    if (c && !ear(pos, i)) {
      const x = pos[i * 3]!;
      let cover = (!short && c.style.soft ? c.style.soft : c.style.cover)({ x, y, z: pos[i * 3 + 2]!, side: x < 0 ? -1 : 1, n: [skin.nrm[i * 4]! / 127, skin.nrm[i * 4 + 1]! / 127, skin.nrm[i * 4 + 2]! / 127], scalp, beard, tache });
      if (short) { const here = short.over([at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!]); cover *= 1 - 0.25 * ease(0, 0.004, short.one(short.edge, ...here)) * ease(0.95, 0.6, short.one(short.full, ...here)); }
      paint[i * 2 + 1] = Math.round(255 * Math.min(1, cover));
    }
    if (c && on) much = 0;
    // (what shows at his temples under a headcloth: a painted patch, with no hair standing on it)
    else if (!c && on && cloth) much = ease(0.045, 0.015, pos[i * 3 + 2]!);
    // (at the mouth all the way to the lip: the skin between its hairs was a pale jagged line)
    else if (b && !on) { const [i0, j0] = b.over([at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!]); const lip = ease(1.606, 1.600, y) * ease(1.585, 1.590, y) * ease(0.085, 0.092, pos[i * 3 + 2]!) * ease(0.036, 0.030, Math.abs(pos[i * 3]!)); much = ease(mix(-0.002, -0.009, lip), mix(0.010, -0.001, lip), b.one(b.bare, i0, j0)); }
    paint[i * 2] = Math.round(much * 255);
  }
  return {
    hair: { n, pos: new Float32Array(to.pos), nrm: new Int8Array(to.nrm), uv: new Uint16Array(to.uv), bone, wgt, meta: new Uint8Array(to.meta), shade: new Uint8Array(to.shade), mime: new Int8Array(to.mime), index: to.index, parts },
    paint,
  };
}

/** somebody's hair to be grown on another thread: everything it takes, as plain numbers of its own */
export interface HairJob { key: string; ground: Ground; figure: Figure; at: Float32Array; worn: Worn; clear: Float32Array | null; fine: keyof typeof FINE }
export const comb = (j: HairJob): Coiffure => grow(j.ground, j.figure, j.at, j.worn, j.clear, FINE[j.fine], j.fine === "near");

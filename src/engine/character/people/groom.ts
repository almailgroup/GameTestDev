import { rng } from "../params";
import type { Figure } from "./build";
import type { PeopleKit, Piece } from "./kit";
import { SCALPS, BEARDS, nape, theirs, type Lay, type Place, type Style } from "./cuts";
import { fall, HANGS } from "./falls";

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

/** where a way from the middle lies on the map: round the line through the ears, and out along it */
const lon = (y: number, z: number): number => ((Math.atan2(y, z) + Math.PI) / TAU) * NA;
const lat = (x: number): number => (Math.asin(Math.min(1, Math.max(-1, x))) / Math.PI + 0.5) * NB - 0.5;

/** every point of a skin as it would be on his head */
const his = new WeakMap<Piece, Float32Array>();
function hisPlaces(skin: Piece): Float32Array {
  let p = his.get(skin);
  if (p) return p;
  if (skin.sex !== "f") p = skin.pos;
  else { p = new Float32Array(skin.pos.length); for (let i = 0; i < p.length; i += 3) p.set(asHis(true, skin.pos[i]!, skin.pos[i + 1]!, skin.pos[i + 2]!), i); }
  his.set(skin, p);
  return p;
}

/** a head as a map (see above) */
export class Head {
  readonly m = new Float32Array(CELLS * CH);
  /** the skin's place and the way it faces, at each place of the map */
  readonly at = new Float32Array(CELLS * 3);
  readonly n = new Float32Array(CELLS * 3);
  /** the middle it's laid out round; is it hers */
  readonly mid: V3; readonly hers: boolean;

  constructor(skin: Piece, v: Float32Array, worn: readonly number[], neck: readonly number[], chest: readonly number[]) {
    const full = new Uint8Array(CELLS), m = this.m, ix = skin.lods[0]!, hers = this.hers = skin.sex === "f", MID = this.mid = asHers(hers, MIDDLE), p = hisPlaces(skin);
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
        const of = (f: (i: number) => number) => f(I[0]!) * w0 + f(I[1]!) * w1 + f(I[2]!) * w2, [p0, p1, p2] = I as [number, number, number], ink = skin.paint!;
        m[o] = r;
        for (let k = 0; k < 3; k++) {
          m[o + X0 + k] = p[p0 * 3 + k]! * w0 + p[p1 * 3 + k]! * w1 + p[p2 * 3 + k]! * w2;
          m[o + SCALP + k] = (ink[p0 * 4 + k]! * w0 + ink[p1 * 4 + k]! * w1 + ink[p2 * 4 + k]! * w2) / 255;
        }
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
    let f = Float32Array.from({ length: CELLS }, (_, c) => this.m[c * CH + k]!);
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
    const u: V3 = [at[e]! - at[w]!, at[e + 1]! - at[w + 1]!, at[e + 2]! - at[w + 2]!], v: V3 = [at[n]! - at[s]!, at[n + 1]! - at[s + 1]!, at[n + 2]! - at[s + 2]!];
    const x = unit(cross(v, u)), up = way(i, j);
    const k = dot(x, up) < 0 ? -1 : 1;
    for (let q = 0; q < 3; q++) out[c + q] = x[q]! * k;
  }
}

/** how much of it there is: how far apart the locks are, how many points they have, how coarse the mass is */
// (`layers`: how high each layer of locks lies, from the top of the mass, 0, to the outside, 1)
// (`hair`, `beard`: the most triangles there are for either)
export interface Fineness { gap: number; steps: number; across: 2 | 3; mass: number; strays: number; wide: number; layers: readonly number[]; hair: number; beard: number }
export const FINE: Record<"near" | "phone" | "middle" | "far", Fineness> = {
  near: { gap: 1.2, steps: 3, across: 2, mass: 4, strays: 0.5, wide: 1.2, layers: [0.4, 0.75, 1], hair: 3300, beard: 2300 },
  phone: { gap: 1.7, steps: 2, across: 2, mass: 4.6, strays: 0, wide: 1.8, layers: [0.6, 1], hair: 700, beard: 430 },
  middle: { gap: 3, steps: 2, across: 2, mass: 5.4, strays: 0, wide: 2.6, layers: [1], hair: 420, beard: 230 },
  far: { gap: 0, steps: 0, across: 2, mass: 10, strays: 0, wide: 1, layers: [], hair: 200, beard: 60 },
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

/** how far out what's worn lies, from the middle line of the body, round it (from the back) and down: what hanging hair keeps off (build.ts) */
export type Clear = (angle: number, y: number) => number;

export class Mesh {
  readonly pos: number[] = []; readonly nrm: number[] = []; readonly uv: number[] = []; readonly bw: number[] = []; readonly meta: number[] = []; readonly shade: number[] = []; readonly mime: number[] = [];
  readonly index: number[] = [];
  n = 0;
  point(p: V3, n: V3, u: number, v: number, w: readonly number[], slot: number, much: number, deep: number, tone: number, sky: number, along: V3): number {
    const b = (x: number, k = 255) => Math.round(Math.min(1, Math.max(0, x)) * k);
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(Math.round(n[0] * 127), Math.round(n[1] * 127), Math.round(n[2] * 127), slot);
    this.uv.push(b(u, 65535), b(v, 65535));
    this.bw.push(w[0]!, w[1]!); this.mime.push(0, Math.round(w[2]! * 127), Math.round(w[3]! * 127), 0);
    this.meta.push(slot, 4 + b(much, 251), b(deep), GROWN + b(tone, 250));
    // (the way it runs, as long as it's bright: how much of a shine there is along it)
    this.shade.push(b(sky), b(along[0] * 0.5 + 0.5), b(along[1] * 0.5 + 0.5), b(along[2] * 0.5 + 0.5));
    return this.n++;
  }
  /** the same point once more */
  again(i: number): number {
    for (const [a, k] of [[this.pos, 3], [this.nrm, 4], [this.uv, 2], [this.bw, 2], [this.meta, 4], [this.shade, 4], [this.mime, 4]] as const) for (let q = 0; q < k; q++) a.push(a[i * k + q]!);
    return this.n++;
  }
}

/** One head's growth of one kind (the scalp's, or the face's): the volume, and what fills it. */
export class Crop {
  /** at each place of the map: how far in from the edge of what grows, how thick it stands, which way it's combed; the outside of it, and how that faces */
  readonly edge = new Float32Array(CELLS); /** (the edge as it is with nothing on the head) */ readonly bare = new Float32Array(CELLS); readonly thick = new Float32Array(CELLS); readonly flow = new Float32Array(CELLS * 3);
  /** how far in from where the hair starts it really is, over the skin, m (to 5 cm) */
  readonly inside = new Float32Array(CELLS);
  readonly out = new Float32Array(CELLS * 3); readonly face = new Float32Array(CELLS * 3);

  constructor(readonly head: Head, readonly style: Style, readonly seed: number, readonly slot: number) {
    const { m, at, n } = head, lay: Lay = { edge: 0, thick: 0, way: [0, -1, 0] };
    for (let c = 0; c < CELLS; c++) {
      const o = c * CH, N: V3 = [n[c * 3]!, n[c * 3 + 1]!, n[c * 3 + 2]!];
      const p: Place = { x: m[o + X0]!, y: m[o + X0 + 1]!, z: m[o + X0 + 2]!, side: m[o + X0]! < 0 ? -1 : 1, n: N, scalp: m[o + SCALP]!, beard: m[o + BEARD]!, tache: m[o + TACHE]! };
      style.lay(p, lay);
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
    this.measure();
    // (it starts thin at its line and stands up from there)
    for (let c = 0; c < CELLS; c++) {
      if (this.inside[c]! >= 0.05) continue;
      const o = c * CH + X0, [from, over] = style.taper([m[o]!, m[o + 1]!, m[o + 2]!]);
      this.thick[c]! *= mix(from, 1, ease(0, over, this.inside[c]!));
    }
    // (it fills a fold in the skin, as under a lower lip: hair doesn't lie down into it)
    let even = Float32Array.from({ length: CELLS }, (_, c) => m[c * CH]! + this.thick[c]!);
    for (let t = 0; t < 4; t++) even = evened(even);
    for (let c = 0; c < CELLS; c++) this.thick[c]! += Math.max(0, even[c]! - m[c * CH]! - this.thick[c]!) * ease(0.0015, 0.005, this.edge[c]!);
    for (let c = 0; c < CELLS * 3; c++) this.out[c] = at[c]! + n[c]! * this.thick[(c / 3) | 0]!;
    facingOf(this.out, this.face);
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
  /** how dark it gets down between the locks: cropped close there's no depth for the light to be lost in, 0 … 1 */
  deepAt(i: number, j: number): number { return (this.style.shade ?? 1) * mix(0.3, 1, ease(0.003, 0.015, this.one(this.thick, i, j))); }
  /** what it goes with: the neck, the chest, the jaw, a smile */
  goes(i: number, j: number): number[] { return [NECK, CHEST, JAW, SMILE].map(k => this.one(this.head.m, i, j, CH, k)); }
  /** how it lies in furrows: high along the middle of a bunch, low between two, -1 … 1; long the way it's combed */
  furrow(i: number, j: number): number {
    let p = this.three(this.head.at, i, j), sum = 0, w = 0;
    const from = this.over(p);
    let [a, b] = from;
    for (let s = 0; s < 6; s++) {
      const k = 1 - s / 7;
      sum += k * wander(p[0] * this.style.bunch, p[1] * this.style.bunch, p[2] * this.style.bunch, this.seed); w += k;
      const f = this.three(this.flow, a, b);
      p = [p[0] - f[0] * 0.006, p[1] - f[1] * 0.006, p[2] - f[2] * 0.006];
      [a, b] = this.over(p);
      p = this.three(this.head.at, a, b);
    }
    return Math.min(1, Math.max(-1, (sum / w) * 2.2));
  }

  /** the mass: the volume's own surface, drawn in a little, furrowed, down to the skin at its edge */
  mass(to: Mesh, fine: Fineness): void {
    const { style } = this, step = fine.mass * style.coarse, nb = Math.ceil(NB / step), lone = !fine.layers.length;
    interface P { a: number; b: number; e: number; id: number; /** (the same place, where the map's two sides meet) */ twin?: P }
    const grid: P[][] = [];
    for (let j = 0; j <= nb; j++) {
      const b = (j / nb) * (NB - 1), many = Math.max(6, Math.round((NA / step) * Math.max(0.12, Math.cos(((b + 0.5) / NB - 0.5) * Math.PI))));
      grid.push(Array.from({ length: many + 1 }, (_, i) => { const a = (i / many) * NA; return { a, b, e: this.one(this.edge, a, b), id: -1 }; }));
      grid[j]![many]!.twin = grid[j]![0]!;
    }
    const first = to.n, start = to.index.length;
    const put = (p: P): number => {
      if (p.twin) return put(p.twin);
      if (p.id >= 0) return p.id;
      const S = this.three(this.head.at, p.a, p.b), N = unit(this.three(this.head.n, p.a, p.b)), T = this.one(this.thick, p.a, p.b), f = lone ? 0 : this.furrow(p.a, p.b);
      const rim = ease(0, 0.006, p.e), h = (lone ? T * 0.97 : Math.max(T * style.mass * mix(0.62, 1, ease(0.004, 0.013, T)) * (1 + 0.16 * f), Math.min(0.0024, T * 0.9))) - (1 - rim) * 0.0012 + (style.lump ? style.lump * wander(S[0] * 75, S[1] * 75, S[2] * 75, this.seed + 21) * rim : 0);
      const x: V3 = [S[0] + N[0] * h, S[1] + N[1] * h, S[2] + N[2] * h], along = unit(this.three(this.flow, p.a, p.b));
      const X = this.three(this.head.m, p.a, p.b, CH, X0), lit = style.shine(X), [thin, rimBy] = style.rim(X), much = this.deepAt(p.a, p.b);
      for (let q = 0; q < 3; q++) along[q]! *= lit;
      return p.id = to.point(x, unit(this.three(this.face, p.a, p.b)), 0.5, 0.5, this.goes(p.a, p.b), this.slot, lone ? 1 : mix(thin, 1, ease(0, rimBy, this.one(this.inside, p.a, p.b))), lone ? 0.85 : 1 - much * (0.4 - 0.16 * f), 0.5 + 0.1 * f, lone ? 0.95 : 1 - much * (0.28 - 0.2 * f), along);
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
    for (let j = 0; j < nb; j++) {
      const lo = grid[j]!, hi = grid[j + 1]!;
      let i = 0, k = 0;
      while (i < lo.length - 1 || k < hi.length - 1) {
        if (k >= hi.length - 1 || (i < lo.length - 1 && lo[i + 1]!.a <= hi[k + 1]!.a)) { tri(lo[i]!, hi[k]!, lo[i + 1]!); i++; } else { tri(lo[i]!, hi[k]!, hi[k + 1]!); k++; }
      }
    }
    if (lone) return;
    // its furrows shade it: half the volume's own facing, half the surface's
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
      const x = unit([was[0] * 0.5 + s[0] * k, was[1] * 0.5 + s[1] * k, was[2] * 0.5 + s[2] * k]);
      for (let q = 0; q < 3; q++) to.nrm[i * 4 + q] = Math.round(x[q]! * 127);
    }
    this.comb(to, start);
  }

  /**
   * Which strands are drawn on the mass, and which way they run: it's parted into patches about as wide as a bunch, in
   * each of which hair runs one way, and each has its strands straight along that. (Laid out in one piece over a whole
   * head they bent at every triangle, like the lines of a maze.) From `start` on in the index.
   */
  private comb(to: Mesh, start: number): void {
    const { pos: P, index } = to, many = (index.length - start) / 3, r = rng(this.seed + 11);
    const mid: V3[] = [], way: V3[] = [], face: V3[] = [], beside = new Map<number, number[]>(), edgeOf = (a: number, b: number) => (a < b ? a * 1048576 + b : b * 1048576 + a);
    for (let t = 0; t < many; t++) {
      const v = [0, 1, 2].map(k => index[start + t * 3 + k]!), c = [0, 1, 2].map(q => (P[v[0]! * 3 + q]! + P[v[1]! * 3 + q]! + P[v[2]! * 3 + q]!) / 3) as V3, [i, j] = this.over(c);
      mid.push(c); way.push(unit(this.three(this.flow, i, j))); face.push(unit(this.three(this.face, i, j)));
      for (let k = 0; k < 3; k++) { const e = edgeOf(v[k]!, v[(k + 1) % 3]!); if (!beside.has(e)) beside.set(e, []); beside.get(e)!.push(t); }
    }
    const patch = new Int32Array(many).fill(-1), taken = new Uint8Array(to.n);
    // (from all over, not row by row, and long: where two meet end to end there's a step, and a row of steps is a line across a head)
    const order = Array.from({ length: many }, (_, t) => t);
    for (let t = many - 1; t > 0; t--) { const o = Math.floor(r() * (t + 1)), was = order[t]!; order[t] = order[o]!; order[o] = was; }
    for (const s of order) {
      if (patch[s] !== -1) continue;
      const f = way[s]!, n = face[s]!, c = mid[s]!, across = unit(cross(n, f)), mine = new Map<number, number>(), all = [s];
      patch[s] = s;
      for (let q = 0; q < all.length; q++) {
        const t = all[q]!;
        for (let k = 0; k < 3; k++) {
          const a = index[start + t * 3 + k]!, b = index[start + t * 3 + (k + 1) % 3]!;
          for (const o of beside.get(edgeOf(a, b))!) {
            if (patch[o] !== -1 || dot(way[o]!, f) < 0.95 || dot(face[o]!, n) < 0.8) continue;
            const d: V3 = [mid[o]![0] - c[0], mid[o]![1] - c[1], mid[o]![2] - c[2]];
            if (Math.abs(dot(d, across)) < 0.016 && Math.abs(dot(d, f)) < 0.04 + 0.08 * r()) { patch[o] = s; all.push(o); }
          }
        }
      }
      // (on from the patches beside it: a strand that crosses a border goes on over it)
      let u0 = 0, v0 = 0, shared = 0;
      for (const t of all) for (let k = 0; k < 3; k++) {
        const i = index[start + t * 3 + k]!;
        if (!taken[i]) continue;
        const d: V3 = [P[i * 3]! - c[0], P[i * 3 + 1]! - c[1], P[i * 3 + 2]! - c[2]];
        u0 += to.uv[i * 2]! / 65535 - dot(d, across); v0 += to.uv[i * 2 + 1]! / 65535 - dot(d, f); shared++;
      }
      u0 = shared ? u0 / shared : 0.5; v0 = shared ? v0 / shared : 0.5;
      if (Math.abs(u0 - 0.5) > 0.42) u0 = 0.35 + 0.3 * r();
      if (Math.abs(v0 - 0.5) > 0.4) v0 = 0.35 + 0.3 * r();
      for (const t of all) for (let k = 0; k < 3; k++) {
        const at = start + t * 3 + k, i = index[at]!;
        let mineI = mine.get(i);
        if (mineI === undefined) {
          // (a point two patches share is there twice)
          mineI = taken[i] ? to.again(i) : i;
          taken[i] = 1; mine.set(i, mineI);
          const d: V3 = [P[i * 3]! - c[0], P[i * 3 + 1]! - c[1], P[i * 3 + 2]! - c[2]];
          to.uv[mineI * 2] = Math.round((u0 + dot(d, across)) * 65535); to.uv[mineI * 2 + 1] = Math.round((v0 + dot(d, f)) * 65535);
        }
        index[at] = mineI;
      }
    }
  }

  /** where locks start: spread evenly over what grows, no two nearer than the style has them (`by`: times that) */
  roots(by: number, r: () => number): [number, number][] {
    const cells: number[] = [], sum: number[] = [];
    let all = 0;
    const { edge, head } = this;
    for (let j = 0; j < NB; j++) {
      const cos = Math.cos(((j + 0.5) / NB - 0.5) * Math.PI);
      for (let i = 0; i < NA; i++) { const c = j * NA + i; if (edge[c]! <= 0) continue; const x = head.m[c * CH]!; all += (x * x * cos * TAU * Math.PI) / CELLS / Math.max(0.2, dot(way(i, j), [head.n[c * 3]!, head.n[c * 3 + 1]!, head.n[c * 3 + 2]!])); cells.push(c); sum.push(all); }
    }
    const near = new Map<number, [V3, number][]>(), out: [number, number][] = [], SIDE = 0.012;
    const cell = (x: number, y: number, z: number) => (Math.floor(x / SIDE) + 512) * 1048576 + (Math.floor(y / SIDE) + 512) * 1024 + Math.floor(z / SIDE) + 512;
    const tries = Math.min(40000, Math.round((all / (this.style.gap * by) ** 2) * 9));
    for (let t = 0; t < tries; t++) {
      const x = r() * all;
      let lo = 0, hi = sum.length - 1;
      while (lo < hi) { const k = (lo + hi) >> 1; if (sum[k]! < x) lo = k + 1; else hi = k; }
      const c = cells[lo]!, i = (c % NA) + r() - 0.5, j = Math.floor(c / NA) + r() - 0.5;
      if (this.one(edge, i, j) <= 0) continue;
      const p = this.three(head.at, i, j), gap = this.style.gap * by * this.style.apart(this.three(head.m, i, j, CH, X0));
      let clear = true;
      const reach = Math.ceil(gap / SIDE);
      for (let a = -reach; a <= reach && clear; a++) for (let b = -reach; b <= reach && clear; b++) for (let d = -reach; d <= reach && clear; d++) {
        for (const [q] of near.get(cell(p[0] + a * SIDE, p[1] + b * SIDE, p[2] + d * SIDE)) ?? []) if (Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < gap) { clear = false; break; }
      }
      if (!clear) continue;
      const k = cell(p[0], p[1], p[2]);
      if (!near.has(k)) near.set(k, []);
      near.get(k)!.push([p, gap]);
      out.push([i, j]);
    }
    return out;
  }

  /**
   * One lock from its root: out of the skin, up to its layer (`layer`: the share of the volume's thickness it lies at),
   * then the way it's combed, holding its own course a little; where the head curves away under it, it goes on, and is
   * cut where it would leave the shape by more than `past`.
   */
  lock(i: number, j: number, layer: number, long: number, steps: number, past: number, turn: number, up: number): { path: V3[]; out: V3[]; high: number[]; long: number } | null {
    const small = Math.max(steps * 2, Math.ceil(long / 0.004)), ds = long / small, most = Math.tan(this.style.stiff * ds), ct = Math.cos(turn), st = Math.sin(turn);
    let a = i, b = j, N = unit(this.three(this.head.n, a, b)), S = this.three(this.head.at, a, b);
    let p: V3 = [S[0] - N[0] * 0.001, S[1] - N[1] * 0.001, S[2] - N[2] * 0.001], d: V3 | null = null;
    const path: V3[] = [p], out: V3[] = [N], high: number[] = [0];
    for (let s = 1; s <= small; s++) {
      const f = unit(this.three(this.flow, a, b)), side = cross(N, f), T = this.one(this.thick, a, b), H = layer * T + CLEAR, run = 0.002 + up * H, u = Math.min(1, (s * ds) / run);
      // on along the skin, less while it's still climbing; and as high over that as it is by now
      const go = ds / Math.hypot(1, (2 * H * (1 - u)) / run), t: V3 = [S[0] + (f[0] * ct + side[0] * st) * go, S[1] + (f[1] * ct + side[1] * st) * go, S[2] + (f[2] * ct + side[2] * st) * go];
      [a, b] = this.over(t);
      N = unit(this.three(this.head.n, a, b)); S = this.three(this.head.at, a, b);
      let T2 = this.one(this.thick, a, b), h2 = (layer * T2 + CLEAR) * (1 - (1 - u) ** 2), q: V3 = [S[0] + N[0] * h2, S[1] + N[1] * h2, S[2] + N[2] * h2];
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
      const least = Math.min(0.0012, T2 * 0.3 + 0.0006) * Math.min(1, s / 2);
      if (h2 < least) { for (let c = 0; c < 3; c++) q[c]! += N[c]! * (least - h2); h2 = least; }
      // (out of the shape: cut here, as a barber would)
      const E = this.one(this.edge, a, b);
      if (h2 > T2 + past * Math.min(1, T2 / 0.0025) || E < -this.style.over(this.three(this.head.m, a, b, CH, X0))) { if (s < 3) return null; break; }
      p = q; path.push(p); out.push(N); high.push(T2 > 0.0005 ? Math.min(1.2, h2 / T2) : 1);
    }
    const many = path.length - 1;
    if (many < 2) return null;
    // as few points as were asked for
    const at = (k: number): [number, number, number] => { const x = (k / steps) * many, i = Math.min(many - 1, Math.floor(x)); return [i, i + 1, x - i]; };
    const pick = (of: V3[]) => Array.from({ length: steps + 1 }, (_, k): V3 => { const [i, j, w] = at(k); return [0, 1, 2].map(c => mix(of[i]![c]!, of[j]![c]!, w)) as V3; });
    return { path: pick(path), out: pick(out).map(unit), high: Array.from({ length: steps + 1 }, (_, k) => { const [i, j, w] = at(k); return mix(high[i]!, high[j]!, w); }), long: many * ds };
  }

  /** a lock as a strip: bowed across, twisted a little, its middle full of strands and its sides and end thinning out to single ones */
  strip(to: Mesh, l: { path: V3[]; out: V3[]; high: number[]; long: number }, wide: number, across: 2 | 3 | 1, tone: number, deep: number, r: () => number, full = 1): void {
    const K = l.path.length - 1, twist = (r() - 0.5) * this.style.twist, u0 = 0.05 + r() * 0.85, v0 = 0.05 + r() * 0.5, first = to.n;
    let gone = 0;
    for (let k = 0; k <= K; k++) {
      const p = l.path[k]!, a = l.path[Math.max(0, k - 1)]!, b = l.path[Math.min(K, k + 1)]!, d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), t = k / K;
      if (k) gone += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
      const [i, j] = this.over(p), F = unit(this.three(this.face, i, j)), by = dot(l.out[k]!, d);
      const o = unit([l.out[k]![0] - d[0] * by, l.out[k]![1] - d[1] * by, l.out[k]![2] - d[2] * by]), s = cross(d, o);
      const an = twist * (t - 0.3), ca = Math.cos(an), sa = Math.sin(an), A: V3 = [s[0] * ca + o[0] * sa, s[1] * ca + o[1] * sa, s[2] * ca + o[2] * sa], O = cross(A, d);
      const w = (wide / 2) * (t < 0.3 ? mix(0.62, 1, t / 0.3) : mix(1, this.style.tip, ((t - 0.3) / 0.7) ** 1.5));
      const g = this.goes(i, j), hi = l.high[k]!, much = this.deepAt(i, j), sky = 1 - much * (1 - mix(0.6, 1, ease(0.2, 1, hi)) * mix(0.85, 1, deep)), dep = 1 - much * (1 - mix(0.55, 1, ease(0.3, 1, hi * mix(0.9, 1, t))) * deep);
      const c = this.style.own * mix(0.35, 1, much);
      // (the light runs along it as along the hair round it: by its own bend alone every lock would have a bright spot on its knee)
      const w0 = unit(this.three(this.flow, i, j)), shine = unit([mix(w0[0], d[0], 0.3), mix(w0[1], d[1], 0.3), mix(w0[2], d[2], 0.3)]), lit = this.style.shine(this.three(this.head.m, i, j, CH, X0));
      for (let q = 0; q < 3; q++) shine[q]! *= lit;
      // (it comes out of the mass strand by strand, and ends so)
      const end = full * mix(1, this.style.end, ease(0.45, 1, t)) * mix(0.3, 1, ease(this.style.mass * 0.8, this.style.mass * 0.8 + 0.3, hi) * ease(0, 0.4, t));
      const put = (x: number, full: number, low_: number, dim: number) => {
        // (flat where it comes out of the skin)
        const low = k ? low_ : 0;
        const q: V3 = [p[0] + A[0] * w * x - O[0] * low, p[1] + A[1] * w * x - O[1] * low, p[2] + A[2] * w * x - O[2] * low];
        const n = unit([F[0] * (1 - c) + (O[0] + A[0] * x * 0.8) * c, F[1] * (1 - c) + (O[1] + A[1] * x * 0.8) * c, F[2] * (1 - c) + (O[2] + A[2] * x * 0.8) * c]);
        to.point(q, n, u0 + x * w, v0 + gone, g, this.slot, full, dep * dim, tone, sky, shine);
      };
      if (k === K || across === 1) { put(0, end, 0, 1); if (across === 1 && k < K) put(0.8, end, 0, 1); }
      else if (across === 2) { const thin = end * mix(this.style.side, 1, 0.45); put(-1, thin, w * 0.3, 0.9); put(1, thin, w * 0.3, 0.9); }
      else { put(-1, end * this.style.side, w * 0.55, 0.8); put(0, end, 0, 1); put(1, end * this.style.side, w * 0.55, 0.8); }
    }
    const row = across === 1 ? 2 : across;
    for (let k = 0; k < K; k++) for (let x = 0; x + 1 < row; x++) {
      const a = first + k * row + x, b = a + row;
      if (k === K - 1) to.index.push(a, first + K * row, a + 1); else to.index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  /** `most`: how many triangles there are for it */
  fill(to: Mesh, fine: Fineness, most: number): [number, number, number] {
    const { style } = this, r = rng(this.seed), at = () => to.index.length / 3, t0 = at();
    // (coarser, where it alone would take more than there's room for)
    if (!fine.strays && fine.layers.length) for (let k = 0; k < 4; k++) {
      const trial = new Mesh();
      this.mass(trial, fine);
      if (trial.index.length / 3 <= most * 0.8) break;
      fine = { ...fine, mass: fine.mass * 1.2 };
    }
    this.mass(to, fine);
    const t1 = at();
    if (fine.layers.length) {
      const all: { l: NonNullable<ReturnType<Crop["lock"]>>; wide: number; across: 2 | 3 | 1; tone: number; deep: number; full: number }[] = [];
      for (const q of fine.layers) {
        const layer = mix(style.mass, 1, q), roots = this.roots(fine.gap * mix(1.15, 0.95, ease(0.3, 1, q)), r);
        for (const [i, j] of roots) {
          const p0 = this.three(this.head.m, i, j, CH, X0), e = this.one(this.edge, i, j), T = this.one(this.thick, i, j);
          // (where it's cut close there's room for one layer, and closer still it's an even nap; one goes over into the other lock by lock)
          if (T < style.nap * (0.6 + 1.1 * r()) || (T < 0.007 && q < 1 && q !== fine.layers[1])) continue;
          // (short hair lies straighter)
          const bend = (0.32 * wander(p0[0] * 38, p0[1] * 38, p0[2] * 38, this.seed + 7) + (r() - 0.5) * style.loose) * mix(0.55, 1, ease(0.004, 0.010, T));
          const l = this.lock(i, j, layer * (0.93 + 0.14 * r()), style.long(p0, T) * (0.78 + 0.44 * r()) * mix(0.72, 1, ease(0, 0.012, e)), fine.steps + (fine.steps > 2 ? (T > 0.014 || style.curl > 0.002 ? 2 : T > 0.009 ? 1 : 0) : 0), style.past, bend, style.up * mix(0.4, 1, q));
          if (!l || kinked(l.path)) continue;
          if (style.curl) this.wind(l, r() * TAU);
          const lean = 0.5 + style.pale(p0) + (r() - 0.5) * 0.5 + 0.25 * wander(p0[0] * 60, p0[1] * 60, p0[2] * 60, this.seed + 3);
          // (cut to nothing at the nape: fewer strands in the last of them)
          const [least, tapered] = style.taper(p0), full = mix(1, mix(least, 1, ease(0, tapered * 1.3, e)), nape(p0));
          all.push({ l, full, wide: style.wide(p0) * fine.wide * (0.75 + 0.5 * r()) * mix(0.55, 1, ease(0, 0.008, e)), across: q < 1 ? 2 : fine.across, tone: Math.min(1, Math.max(0, lean)), deep: mix(0.75, 1, ease(0.2, 1, q)) });
        }
      }
      // as many as there's room for, spread over all of it, each as much wider as there are fewer
      const costs = (x: (typeof all)[number]) => (x.l.path.length - 2) * 2 * (x.across - 1) + x.across - 1, sum = all.reduce((a, x) => a + costs(x), 0), room = Math.max(0, most - (t1 - t0)) * (fine.strays ? 0.93 : 1), k = Math.min(1, room / Math.max(1, sum)), w = Math.min(1.5, 1 / Math.sqrt(Math.max(k, 0.2)));
      let owed = 0;
      for (const x of all) { owed += k; if (owed < 1 - 1e-9) continue; owed -= 1; this.strip(to, x.l, x.wide * w, x.across, x.tone, x.deep, r, x.full); }
    }
    const t2 = at();
    if (fine.strays) {
      for (const [i, j] of this.roots(style.strays / style.gap / fine.strays, r)) {
        if (at() - t0 > most - 14) break;
        const p0 = this.three(this.head.m, i, j, CH, X0), T = this.one(this.thick, i, j);
        const l = this.lock(i, j, 1 + (14 + 51 * r()) * style.past, style.long(p0, T) * (0.8 + 0.5 * r()), 4, style.past * 1.3, (r() - 0.5) * 1.1, style.up);
        if (l && style.curl) this.wind(l, r() * TAU);
        if (l && !kinked(l.path)) this.strip(to, l, 0.0011 + 0.0008 * r(), 1, 0.3 + 0.6 * r(), 1, r, 1);
      }
    }
    return [t1 - t0, t2 - t1, at() - t2];
  }

  /** a lock that winds: from side to side and in and out on its way, from its root on */
  private wind(l: { path: V3[]; out: V3[] }, from: number): void {
    const K = l.path.length - 1, c = this.style.curl;
    const was = l.path.map(p => [...p] as V3);
    for (let k = 1; k <= K; k++) {
      const d = unit([was[Math.min(K, k + 1)]![0] - was[k - 1]![0], was[Math.min(K, k + 1)]![1] - was[k - 1]![1], was[Math.min(K, k + 1)]![2] - was[k - 1]![2]]), s = cross(d, l.out[k]!), a = from + k * (c > 0.003 ? 2.1 : 1.3), by = c * Math.min(1, k / 1.5);
      for (let q = 0; q < 3; q++) l.path[k]![q]! += s[q]! * Math.sin(a) * by + l.out[k]![q]! * Math.max(0, Math.cos(a)) * by * 0.7;
    }
  }
}

/** does a path turn back on itself (where hair is combed two ways side by side) */
const kinked = (p: V3[]): boolean => { for (let k = 2; k < p.length; k++) { const a = p[k - 2]!, b = p[k - 1]!, c = p[k]!; if (dot(unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), unit([c[0] - b[0], c[1] - b[1], c[2] - b[2]])) < 0.5) return true; } return false; };

const seedOf = (f: Figure): number => { let h = 0x2f6b1d + f.face; for (const w of f.ways) h = Math.imul(h ^ Math.round(w * 1000), 0x5bd1e995) + 0x3c6ef; return h >>> 0; };

/** the styles among what someone wears that are grown here */
export const grownOf = (f: Pick<Figure, "parts" | "sex">): { scalp?: string; beard?: string } => ({ scalp: f.parts.find(n => n in SCALPS), beard: f.sex === "m" ? f.parts.find(n => n in BEARDS) : undefined });

/** the last few heads mapped, with what's cut on them: a person's near, middle and far shape come one after the other, on the same head */
const maps = new Map<string, { head: Head; cuts: (Crop | null)[] }>();
function mapOf(f: Figure, skin: Piece, at: Float32Array, worn: readonly number[], make: () => Head): { head: Head; cuts: (Crop | null)[] } {
  let sum = 0;
  for (let i = 0; i < at.length; i++) sum = (Math.imul(sum, 31) + Math.round(at[i]! * 1e5)) | 0;
  const key = `${skin.name} ${skin.n} ${seedOf(f)} ${sum} ${worn.join()} ${f.parts.join()}`;
  let m = maps.get(key);
  if (!m) { maps.set(key, m = { head: make(), cuts: [null, null] }); if (maps.size > 4) maps.delete(maps.keys().next().value!); }
  return m;
}

/**
 * Someone's hair and beard, grown on `skin` as their face and build have it (`at`). `worn`: what they have on, by
 * the bits of `cover`: nothing grows out through it. `room`: how many triangles there are for it. `clear`: what hair that hangs keeps off. null: they've none of the styles made here.
 */
export function grow(kit: PeopleKit, f: Figure, skin: Piece, at: Float32Array, worn: readonly number[], fine: Fineness, room = Infinity, clear: Clear | null = null): { hair: Grown; paint: (i: number) => number } | null {
  const has = grownOf(f);
  if (!has.scalp && !has.beard || !skin.paint) return null;
  const bones = kit.header.bones, { head, cuts } = mapOf(f, skin, at, worn, () => new Head(skin, at, worn, [bones.indexOf("neck_01"), bones.indexOf("neck_02")], bones.map((b, i) => (b.startsWith("spine") ? i : -1)).filter(i => i >= 0)));
  const to = new Mesh(), seed = seedOf(f), parts: [number, number, number] = [0, 0, 0], crops: (Crop | null)[] = [null, null];
  // (a little less of each, where there isn't room for all of both)
  const wants = (has.scalp ? fine.hair : 0) + (has.beard ? fine.beard : 0), share = Math.min(1, Math.max(fine.layers.length === 1 ? 0.12 : 0.25, room / wants));
  if (share < 0.75 && fine.layers.length) fine = { ...fine, mass: fine.mass * 1.15 };
  // (under a headcloth there's a temple of it to be seen, and all of the beard)
  const under = worn.some(w => w) && f.parts.some(n => /^(ghutra|gahfiya|cap_|hardhat|helmet|hood_)/.test(n));
  const r = rng(seed ^ 0x51ab7), flip = r() < 0.5, mine = [r(), r(), r(), r()] as const;
  for (const k of [0, 1]) {
    const name = k ? has.beard : has.scalp, made: Style | undefined = name ? (k ? BEARDS : SCALPS)[name] : undefined, slot = k ? 14 : 2;
    if (!made) continue;
    const c = cuts[k] ??= new Crop(head, theirs(made, !k && flip, mine[k * 2]!, mine[1 + k * 2]!), seed + k * 977, slot), hangs = k ? undefined : HANGS[name!], t0 = to.index.length / 3, all = k ? Math.min(fine.beard, Math.max(fine.beard * share, room - to.index.length / 3)) : fine.hair * (has.beard && under ? Math.min(share, 0.35) : share);
    crops[k] = c;
    c.fill(to, fine, hangs ? all * hangs.head : all).forEach((many, q) => { parts[q]! += many; });
    if (hangs) { const t = to.index.length / 3; fall(to, c, hangs, fine, all - (t - t0), seed + 31, clear, mine[0]); parts[1] += to.index.length / 3 - t; }
  }
  const P = hisPlaces(skin), n = to.n, H = bones.indexOf("Head"), N = bones.indexOf("neck_01"), C = Math.max(bones.indexOf("spine_05"), bones.indexOf("spine_03"));
  const bone = new Uint8Array(n * 4), wgt = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const a = Math.round(to.bw[i * 2]! * 255), b = Math.min(255 - a, Math.round(to.bw[i * 2 + 1]! * 255));
    bone[i * 4] = H; wgt[i * 4] = 255 - a - b;
    if (a) { bone[i * 4 + 1] = N; wgt[i * 4 + 1] = a; }
    if (b) { bone[i * 4 + 2] = C; wgt[i * 4 + 2] = b; }
  }
  return {
    hair: { n, pos: new Float32Array(to.pos), nrm: new Int8Array(to.nrm), uv: new Uint16Array(to.uv), bone, wgt, meta: new Uint8Array(to.meta), shade: new Uint8Array(to.shade), mime: new Int8Array(to.mime), index: to.index, parts },
    // how much of the painted hair there is on a point of the skin: under what's grown, and a millimetre or three out from it
    paint: i => {
      if (P[i * 3 + 1]! < 1.49) return 1;
      const low = Math.max(skin.paint![i * 4 + 1]!, skin.paint![i * 4 + 2]!), c = crops[skin.paint![i * 4]! > low ? 0 : 1];
      if (!c) return 1;
      const [a, b] = c.over([at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!]);
      if (c !== crops[0]) return ease(-0.003, 0.007, c.one(c.bare, a, b));
      if (ear(P, i)) return 0;
      // (over the ears and down the nape the stubble a fade goes over into; on the forehead it stands up from its line, and what's painted there would show under it as a white rim)
      return 0.85 * mix(ease(-0.011, -0.004, c.one(c.bare, a, b)), ease(0.001, 0.012, c.one(c.bare, a, b)), ease(0.02, 0.045, P[i * 3 + 2]!));
    },
  };
}

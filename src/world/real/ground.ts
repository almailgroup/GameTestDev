/**
 * Real-size Kuwait: the ground's shape, as a pure function of where you are (no three.js, so a worker
 * can run it). For a tile it takes the tile's and its eight neighbours' street corridors and coast
 * lines (everything that can reach into it), so the same point gives the same height whichever tile
 * asks: that is what keeps neighbouring tiles' edges, and a tile's levels of detail, meeting exactly.
 *
 * - bare ground: the coarse height grid (TerrainGrid), plus a little desert relief (soft swells,
 *   ripples, dune fields out in the open desert), fading out near roads and the shore;
 * - the coast: the signed distance to the coastline (land on its left; the breakwaters out in the
 *   sea taken in as land) and the kind of shore there shape the ground through the water's edge
 *   (shore.ts `shoreHeight`: a beach, rock, a seawall, a quay), then the grid's own sea floor;
 * - the roads: each corridor lays the ground to the road's heights within `half` (and a little more,
 *   so the triangles under a road's edge are flat too), blending back over `blend`; `cut` only digs,
 *   `raise` only banks up;
 * - the sites: the plots they stand on are graded level (sitePads.ts).
 */
import { FIELD_FAR, airfieldDist } from "./airfield/near";
import { baseEase } from "./military/base/ground";
import { rangeEase } from "./military/range";
import { TILE } from "./geo";
import { KINDS, LAND_MIN, ROCK, ROCK_CREST, SAND, SEA_MIN, fieldDist, kindWeights, shoreField, shoreHeight, shorePoint, type Mole, type ShorePoint } from "./shore";

import { harbourCap } from "./harbour";
import { levelled, padsOver, type Pad } from "./sitePads";
import { dunesAt } from "./dunes";
import { dug } from "./wildLand";

/** fine cells along a tile's side (1.953 m each: ≤ 2 m, and a power of two, for the levels of detail) */
export const CELLS = 512;
/** the fine cell, m (125/64: exact in binary, so every tile works out the same positions) */
export const FINE = TILE / CELLS;
/** fine samples kept beyond a tile's edge (for its normals, and the physics patches' overlap) */
export const APRON = 4;
/** the normals are taken across ±this many fine cells, at every level of detail (so they all agree) */
export const NSTEP = 2;
/** the sea's level */
export const SEA = 0;

/** the bare ground's height where no grid's in yet, by what the index says is there (0 sea, 1 land, 2 coast, −1 not in it), and how far that is from the coast */
export const bareHeight = (h: number, flag: number): number => (flag === 0 ? Math.min(h, -1.5) : flag === 1 ? Math.max(h, 0.4) : h);
export const bareCoast = (h: number, flag: number): number => (flag === 1 ? 150 : flag === 0 ? -150 : h > SEA ? 150 : -150);
/** flat ground kept beyond a corridor's `half` (so a grid cell under a road's edge is flat as well), m */
export const EXTRA = 2;
/** how far the coastline is looked for; beyond it a point is plain land or sea, m */
export const COAST_REACH = 150;
export { LAND_MIN, SEA_MIN } from "./shore";

/** what the ground has to make way for (streets.ts Corridor) */
export interface CorridorLike {
  pts: [number, number][];
  ys: number[];
  half: number;
  blend: number;
  mode: "flatten" | "cut" | "raise" | "land" | "under";
  /** the ground never comes over `ys` this near the line, whatever else would lift it there (0: as may be) */
  clear?: number;
}

/** everything a tile's ground depends on */
export interface GroundInput {
  i: number;
  j: number;
  /** the corridors of the tile and its eight neighbours */
  corridors: CorridorLike[];
  /** the coastline pieces of the tile and its eight neighbours (land on the left) */
  coast: [number, number][][];
  /** each piece's segments' kinds of shore (shore.ts; sand if not given) */
  coastKinds?: number[][];
  /** the breakwaters out in the sea reaching the 3 × 3 tiles (shore.ts) */
  moles?: Mole[];
  /** the 3 × 3 tiles' ground, row by row from (i − 1, j − 1): 0 sea, 1 land, 2 coast, −1 not in the index */
  flags: number[];
  /** the 3 × 3 tiles' road pieces (how built-up each is) */
  density: number[];
}

/**
 * One tile's corridors and coast, packed flat (a worker gets them as a copy of two arrays, not
 * thousands of little ones; worked out once a tile). Corridors: n, half, blend, mode (0 flatten,
 * 1 cut, 2 raise, 3 land: levels the land, not the sea, 4 under: only keeps it down), clear, then n × (x, z, y). Coast: n, then n × (x, z). Shore: each coast piece's segments'
 * kinds in turn, then the moles: ring (0/1), kind, half, crest, n, then n × (x, z).
 */
export interface PackedTile { corridors: Float64Array; coast: Float64Array; shore?: Float64Array }

/** what a worker's given: the 3 × 3 tiles' packed pieces (any order), their flags and density */
export interface PackedInput { i: number; j: number; tiles: PackedTile[]; flags: number[]; density: number[] }

const MODES = ["flatten", "cut", "raise", "land", "under"] as const;

/** the corridors alone, packed (the streets' worker's share: streetsBuilder.ts) */
export function packCorridors(corridors: readonly CorridorLike[]): Float64Array {
  let n = 0;
  for (const c of corridors) n += 5 + c.pts.length * 3;
  const a = new Float64Array(n);
  let o = 0;
  for (const c of corridors) {
    a[o++] = c.pts.length; a[o++] = c.half; a[o++] = c.blend; a[o++] = MODES.indexOf(c.mode); a[o++] = c.clear ?? 0;
    for (let k = 0; k < c.pts.length; k++) { a[o++] = c.pts[k]![0]; a[o++] = c.pts[k]![1]; a[o++] = c.ys[k]!; }
  }
  return a;
}

/** `corridors`: as they are, or packed already */
export function packTile(corridors: readonly CorridorLike[] | Float64Array, coast: readonly (readonly [number, number])[][], kinds?: readonly number[][], moles?: readonly Mole[]): PackedTile {
  const a = corridors instanceof Float64Array ? corridors : packCorridors(corridors);
  let m = 0;
  for (const l of coast) m += 1 + l.length * 2;
  const b = new Float64Array(m);
  let o = 0;
  for (const l of coast) { b[o++] = l.length; for (const p of l) { b[o++] = p[0]; b[o++] = p[1]; } }
  if (!kinds && !moles?.length) return { corridors: a, coast: b };
  const sh: number[] = [];
  coast.forEach((l, k) => { for (let q = 0; q + 1 < l.length; q++) sh.push(kinds?.[k]?.[q] ?? SAND); });
  for (const m of moles ?? []) { sh.push(m.ring ? 1 : 0, m.kind, m.half, m.crest, m.pts.length); for (const p of m.pts) sh.push(p[0], p[1]); }
  return { corridors: a, coast: b, shore: Float64Array.from(sh) };
}

export function unpackInput(p: PackedInput): GroundInput {
  const input: GroundInput = { i: p.i, j: p.j, corridors: [], coast: [], flags: p.flags, density: p.density };
  for (const t of p.tiles) {
    const a = t.corridors;
    for (let o = 0; o < a.length; ) {
      const n = a[o]!, half = a[o + 1]!, blend = a[o + 2]!, mode = MODES[a[o + 3]!]!, clear = a[o + 4]!;
      o += 5;
      const pts: [number, number][] = [], ys: number[] = [];
      for (let k = 0; k < n; k++, o += 3) { pts.push([a[o]!, a[o + 1]!]); ys.push(a[o + 2]!); }
      input.corridors.push({ pts, ys, half, blend, mode, clear });
    }
    const b = t.coast, sh = t.shore;
    let q = 0;
    for (let o = 0; o < b.length; ) {
      const n = b[o++]!, l: [number, number][] = [];
      for (let k = 0; k < n; k++, o += 2) l.push([b[o]!, b[o + 1]!]);
      input.coast.push(l);
      const kinds: number[] = [];
      for (let k = 0; k + 1 < n; k++) kinds.push(sh ? sh[q++]! : SAND);
      (input.coastKinds ??= []).push(kinds);
    }
    while (sh && q < sh.length) {
      const ring = sh[q++] === 1, kind = sh[q++]!, half = sh[q++]!, crest = sh[q++]!, n = sh[q++]!, pts: [number, number][] = [];
      for (let k = 0; k < n; k++, q += 2) pts.push([sh[q]!, sh[q + 1]!]);
      (input.moles ??= []).push({ ring, kind, half, crest, pts });
    }
  }
  return input;
}

/** the bare ground's height (TerrainGrid.heightAt) */
export type Bare = (x: number, z: number) => number;

/** what a sample gives */
export interface Sample {
  h: number;
  /** signed distance to the coast (+ land, − sea), capped at ±COAST_REACH */
  coast: number;
  /** how far beyond the nearest road's flat ground (capped) */
  road: number;
  /** 0 open desert … 1 built up */
  urban: number;
  /** how much of the desert relief is there here (0 … 1): dune field */
  dune: number;
  /** how much of the shore here is a sandy one (0 … 1: rock, walls, quays have no beach) */
  sand?: number;
}

const BIN = 25;
/** the slow fields (tones, the dune fields) are worked out every LAT m and blended between */
const LAT = 8 * (1000 / 512);
/** the slow fields: dune field, big tone, small tone, gravel, salt, mud */
const NF = 6;
function slowFields(x: number, z: number, out: Float32Array, o: number): void {
  out[o] = smooth(0.58, 0.74, fbm(x / 2600 + 3.1, z / 2600 + 9.7));
  out[o + 1] = fbm(x / 1700, z / 1450);
  out[o + 2] = fbm(x / 260 + 7, z / 210 + 3);
  out[o + 3] = smooth(0.4, 0.58, fbm(x / 3500 + 11.3, z / 3500 + 5.1));
  out[o + 4] = smooth(0.38, 0.55, fbm(x / 1000 + 31, z / 1000 + 17));
  out[o + 5] = smooth(0.45, 0.7, fbm(x / 240 + 2, z / 240 + 8));
}
const ROAD_FADE = 30;
const ROAD_FAR = 60;

const smooth = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

function hash(i: number, j: number): number {
  let h = (Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** smooth noise, 0 … 1 */
export function fbm(x: number, z: number): number { return 0.55 * noise(x, z) + 0.3 * noise(x * 2.1 + 5, z * 2.1 + 9) + 0.15 * noise(x * 4.3 + 17, z * 4.3 + 3); }

/** segments sorted into square bins: CSR lists of segment indices */
class Bins {
  readonly start: Int32Array;
  readonly items: Int32Array;
  constructor(readonly x0: number, readonly z0: number, readonly n: number, boxes: Float64Array, count: number) {
    const N = n * n, counts = new Int32Array(N + 1);
    const range = (k: number): [number, number, number, number] => {
      const i0 = Math.max(0, Math.floor((boxes[k * 4]! - x0) / BIN)), i1 = Math.min(n - 1, Math.floor((boxes[k * 4 + 2]! - x0) / BIN));
      const j0 = Math.max(0, Math.floor((boxes[k * 4 + 1]! - z0) / BIN)), j1 = Math.min(n - 1, Math.floor((boxes[k * 4 + 3]! - z0) / BIN));
      return [i0, i1, j0, j1];
    };
    for (let k = 0; k < count; k++) {
      const [i0, i1, j0, j1] = range(k);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) counts[j * n + i + 1]!++;
    }
    for (let b = 0; b < N; b++) counts[b + 1]! += counts[b]!;
    this.start = counts;
    this.items = new Int32Array(counts[N]!);
    const fill = counts.slice(0, N);
    for (let k = 0; k < count; k++) {
      const [i0, i1, j0, j1] = range(k);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.items[fill[j * n + i]!++] = k;
    }
  }
  /** the bin (x, z) is in, or −1 */
  at(x: number, z: number): number {
    const i = Math.floor((x - this.x0) / BIN), j = Math.floor((z - this.z0) / BIN);
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : j * this.n + i;
  }
}

/** coastline pieces joined into lines where one ends exactly where the next begins */
export function joinLines(pieces: [number, number][][]): { pts: [number, number][]; closed: boolean }[] {
  const key = (p: [number, number]) => `${p[0]},${p[1]}`;
  const byStart = new Map<string, number>();
  pieces.forEach((p, k) => { if (p.length >= 2) byStart.set(key(p[0]!), k); });
  const used = new Uint8Array(pieces.length), hasPrev = new Uint8Array(pieces.length);
  pieces.forEach(p => { if (p.length < 2) return; const n = byStart.get(key(p[p.length - 1]!)); if (n !== undefined) hasPrev[n] = 1; });
  const out: { pts: [number, number][]; closed: boolean }[] = [];
  const follow = (k0: number) => {
    const pts: [number, number][] = [...pieces[k0]!];
    used[k0] = 1;
    let closed = false;
    for (;;) {
      const nk = byStart.get(key(pts[pts.length - 1]!));
      if (nk === undefined) break;
      if (nk === k0) { closed = true; break; }
      if (used[nk]) break;
      used[nk] = 1;
      pts.push(...pieces[nk]!.slice(1));
    }
    if (closed) pts.pop();
    out.push({ pts, closed });
  };
  // lines that start somewhere (no piece runs into them) first, then the loops
  pieces.forEach((p, k) => { if (p.length >= 2 && !used[k] && !hasPrev[k]) follow(k); });
  pieces.forEach((p, k) => { if (p.length >= 2 && !used[k]) follow(k); });
  return out;
}

/** numbers a corridor's segment takes */
const CS = 10;
/** how far past what's to be clear of the ground its samples are kept down (the corners of a cell that reaches in), and how steeply it may rise from there */
const ACROSS = FINE * Math.SQRT2, STEEP = 1.5;
/** how high over a road's own height the ground may be `d` metres from its line, where it's kept clear to `clear` (Corridor) */
export const groundLimit = (d: number, clear: number): number => Math.max(0, d - clear - ACROSS) * STEEP;

/** The ground of one tile (and a few metres round it): see the file's notes. */
export class Ground {
  readonly x0: number;
  readonly z0: number;
  // corridor segments: ax az bx bz ya yb flatHalf blend mode clear
  private readonly cs: Float64Array;
  private readonly cBins: Bins;
  // coast segments: ax az bx bz, the pseudo-normals at a and b, the segment's own left normal; and each one's kind
  private readonly ks: Float64Array;
  private readonly kk: Uint8Array;
  private readonly kBins: Bins;
  // the moles' segments: as the coast's, then the half width (−1: an outline's), and the crest
  private readonly ms: Float64Array;
  private readonly mBins: Bins;
  private readonly sp: ShorePoint = shorePoint();
  private readonly kd = new Float64Array(KINDS);
  private readonly flags: number[];
  private readonly density: number[];
  /** the plots levelled here (sitePads.ts) */
  private readonly pads: readonly Pad[];
  // the slow fields on their lattice (absolute multiples of LAT)
  private readonly li0: number;
  private readonly lj0: number;
  private readonly ln: number;
  private readonly lat: Float32Array;
  /** the slow fields at the last point asked (see fieldsAt) */
  readonly fields = new Float32Array(NF);

  constructor(readonly input: GroundInput, readonly bare: Bare) {
    const { i, j } = input, pad = (APRON + NSTEP + 2) * FINE;
    this.x0 = i * TILE - pad;
    this.z0 = j * TILE - pad;
    const n = Math.ceil((TILE + 2 * pad) / BIN);
    this.flags = input.flags;
    this.density = input.density;
    this.pads = padsOver(this.x0, this.z0, this.x0 + TILE + 2 * pad, this.z0 + TILE + 2 * pad);
    const lo = [this.x0, this.z0], hi = [this.x0 + n * BIN, this.z0 + n * BIN];
    const overlaps = (b: number[]) => b[0]! <= hi[0]! && b[2]! >= lo[0]! && b[1]! <= hi[1]! && b[3]! >= lo[1]!;
    // the corridors' segments that reach the area
    const cs: number[] = [], cb: number[] = [];
    for (const c of input.corridors) {
      const flat = c.half + EXTRA, reach = flat + c.blend + ROAD_FAR;
      const mode = MODES.indexOf(c.mode);
      for (let k = 0; k + 1 < c.pts.length; k++) {
        const [ax, az] = c.pts[k]!, [bx, bz] = c.pts[k + 1]!;
        const box = [Math.min(ax, bx) - reach, Math.min(az, bz) - reach, Math.max(ax, bx) + reach, Math.max(az, bz) + reach];
        if (!overlaps(box)) continue;
        cs.push(ax, az, bx, bz, c.ys[k]!, c.ys[k + 1]!, flat, Math.max(0.01, c.blend), mode, c.clear ?? 0);
        cb.push(...box);
      }
    }
    this.cs = Float64Array.from(cs);
    this.cBins = new Bins(this.x0, this.z0, n, Float64Array.from(cb), cs.length / CS);
    // the coastline's segments, each with its ends' pseudo-normals (the sum of the two segments'
    // left normals meeting there: the side a point is on comes right at a corner too)
    const ks: number[] = [], kb: number[] = [], kk: number[] = [];
    // (the kind of the segment starting at each vertex: the pieces are joined into lines first)
    const kindAt = new Map<string, number>();
    input.coast.forEach((l, k) => { const kn = input.coastKinds?.[k]; if (kn) for (let q = 0; q + 1 < l.length; q++) kindAt.set(`${l[q]![0]},${l[q]![1]}`, kn[q]!); });
    for (const line of joinLines(input.coast)) {
      const p = line.pts, m = p.length, segs = line.closed ? m : m - 1;
      if (segs < 1) continue;
      const nrm: [number, number][] = [];
      for (let k = 0; k < segs; k++) {
        const [ax, az] = p[k]!, [bx, bz] = p[(k + 1) % m]!, dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
        // (land on the left going along, seen from above with north up: x east, z south)
        nrm.push([dz / l, -dx / l]);
      }
      for (let k = 0; k < segs; k++) {
        const [ax, az] = p[k]!, [bx, bz] = p[(k + 1) % m]!;
        const prev = line.closed || k > 0 ? nrm[(k - 1 + segs) % segs]! : nrm[k]!;
        const next = line.closed || k < segs - 1 ? nrm[(k + 1) % segs]! : nrm[k]!;
        const own = nrm[k]!;
        const box = [Math.min(ax, bx) - COAST_REACH, Math.min(az, bz) - COAST_REACH, Math.max(ax, bx) + COAST_REACH, Math.max(az, bz) + COAST_REACH];
        if (!overlaps(box)) continue;
        ks.push(ax, az, bx, bz, prev[0] + own[0], prev[1] + own[1], own[0] + next[0], own[1] + next[1], own[0], own[1]);
        kb.push(...box);
        kk.push(kindAt.get(`${ax},${az}`) ?? SAND);
      }
    }
    this.ks = Float64Array.from(ks);
    this.kk = Uint8Array.from(kk);
    this.kBins = new Bins(this.x0, this.z0, n, Float64Array.from(kb), ks.length / 10);
    // the moles: an outline's segments as the coast's (its own pseudo-normals), a line's with its half width
    const ms: number[] = [], mb: number[] = [];
    for (const m of input.moles ?? []) {
      const p = m.pts, L = p.length;
      if (L < 2) continue;
      const segs = L - 1, nrm: [number, number][] = [];
      for (let k = 0; k < segs; k++) {
        const [ax, az] = p[k]!, [bx, bz] = p[k + 1]!, dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
        nrm.push([dz / l, -dx / l]);
      }
      for (let k = 0; k < segs; k++) {
        const [ax, az] = p[k]!, [bx, bz] = p[k + 1]!;
        const prev = m.ring ? nrm[(k - 1 + segs) % segs]! : nrm[k]!, next = m.ring ? nrm[(k + 1) % segs]! : nrm[k]!, own = nrm[k]!;
        const r = COAST_REACH + m.half;
        const box = [Math.min(ax, bx) - r, Math.min(az, bz) - r, Math.max(ax, bx) + r, Math.max(az, bz) + r];
        if (!overlaps(box)) continue;
        ms.push(ax, az, bx, bz, prev[0] + own[0], prev[1] + own[1], own[0] + next[0], own[1] + next[1], own[0], own[1], m.ring ? -1 : m.half, m.crest);
        mb.push(...box);
      }
    }
    this.ms = Float64Array.from(ms);
    this.mBins = new Bins(this.x0, this.z0, n, Float64Array.from(mb), ms.length / 12);
    this.li0 = Math.floor(this.x0 / LAT) - 1;
    this.lj0 = Math.floor(this.z0 / LAT) - 1;
    this.ln = Math.ceil((n * BIN) / LAT) + 3;
    this.lat = new Float32Array(this.ln * this.ln * NF);
    for (let b = 0; b < this.ln; b++) for (let a = 0; a < this.ln; a++) slowFields((this.li0 + a) * LAT, (this.lj0 + b) * LAT, this.lat, (b * this.ln + a) * NF);
  }

  /** the slow fields at (x, z), into `fields` (blended between the lattice's points: the same for every tile) */
  fieldsAt(x: number, z: number): Float32Array {
    const gx = x / LAT, gz = z / LAT, ax = Math.floor(gx), az = Math.floor(gz), u = gx - ax, v = gz - az;
    const a = Math.max(0, Math.min(this.ln - 2, ax - this.li0)), b = Math.max(0, Math.min(this.ln - 2, az - this.lj0));
    const L = this.lat, o0 = (b * this.ln + a) * NF, o1 = o0 + NF, o2 = o0 + this.ln * NF, o3 = o2 + NF, f = this.fields;
    const w0 = (1 - u) * (1 - v), w1 = u * (1 - v), w2 = (1 - u) * v, w3 = u * v;
    for (let q = 0; q < NF; q++) f[q] = L[o0 + q]! * w0 + L[o1 + q]! * w1 + L[o2 + q]! * w2 + L[o3 + q]! * w3;
    return f;
  }

  /** which of the 3 × 3 tiles a point is in (clamped) */
  private cellOf(x: number, z: number): number {
    const di = Math.max(-1, Math.min(1, Math.floor(x / TILE) - this.input.i)), dj = Math.max(-1, Math.min(1, Math.floor(z / TILE) - this.input.j));
    return (dj + 1) * 3 + di + 1;
  }

  /** how built-up it is here (the tiles' road counts, blended between the tiles' middles) */
  private urban(x: number, z: number): number {
    // (worked out from the point alone, not the tile asking, so neighbours agree to the last bit)
    const gx = x / TILE - 0.5, gz = z / TILE - 0.5, ax = Math.floor(gx), az = Math.floor(gz), u = gx - ax, v = gz - az;
    const a = Math.max(-1, Math.min(0, ax - this.input.i)), b = Math.max(-1, Math.min(0, az - this.input.j));
    const d = (di: number, dj: number) => this.density[(dj + 1) * 3 + di + 1] ?? 0;
    const r = d(a, b) * (1 - u) * (1 - v) + d(a + 1, b) * u * (1 - v) + d(a, b + 1) * (1 - u) * v + d(a + 1, b + 1) * u * v;
    return smooth(4, 40, r);
  }

  /** is there any coast (or mole) near the tile at all? */
  get hasShore(): boolean { return this.ks.length > 0 || this.ms.length > 0; }

  /**
   * The shore at (x, z): the signed distance (+ land) to the coast and the moles (their land and
   * the coast's taken together), capped at ±COAST_REACH, whether it's within reach, and the kinds'
   * weights (from the nearest shore of each kind: the same whichever order the segments come in).
   */
  shoreAt(x: number, z: number, o: ShorePoint): ShorePoint {
    const kd = this.kd;
    kd.fill(Infinity);
    let best = Infinity, side = 0;
    const kb = this.kBins.at(x, z);
    if (kb >= 0) {
      const ks = this.ks, kk = this.kk, items = this.kBins.items;
      for (let q = this.kBins.start[kb]!, e = this.kBins.start[kb + 1]!; q < e; q++) {
        const s = items[q]!, o = s * 10, ax = ks[o]!, az = ks[o + 1]!, dx = ks[o + 2]! - ax, dz = ks[o + 3]! - az;
        const l2 = dx * dx + dz * dz, px = x - ax, pz = z - az;
        let t = l2 > 0 ? (px * dx + pz * dz) / l2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - dx * t, ez = pz - dz * t, d2 = ex * ex + ez * ez;
        if (d2 < kd[kk[s]!]!) kd[kk[s]!] = d2;
        if (d2 < best) {
          best = d2;
          side = t <= 0 ? px * ks[o + 4]! + pz * ks[o + 5]! : t >= 1 ? (x - ks[o + 2]!) * ks[o + 6]! + (z - ks[o + 3]!) * ks[o + 7]! : px * ks[o + 8]! + pz * ks[o + 9]!;
        }
      }
    }
    const dc = Math.sqrt(best);
    let d = dc <= COAST_REACH ? (side >= 0 ? dc : -dc) : NaN;
    for (let k = 0; k < KINDS; k++) kd[k] = Math.sqrt(kd[k]!);
    // the moles: an outline's signed distance (the nearest segment's side), a line's half width less the distance
    let mBest = Infinity, mSide = 0, mLine = -Infinity, crestR = ROCK_CREST, crestL = ROCK_CREST;
    const mb = this.mBins.at(x, z);
    if (mb >= 0) {
      const ms = this.ms, items = this.mBins.items;
      for (let q = this.mBins.start[mb]!, e = this.mBins.start[mb + 1]!; q < e; q++) {
        const o = items[q]! * 12, ax = ms[o]!, az = ms[o + 1]!, dx = ms[o + 2]! - ax, dz = ms[o + 3]! - az;
        const l2 = dx * dx + dz * dz, px = x - ax, pz = z - az;
        let t = l2 > 0 ? (px * dx + pz * dz) / l2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - dx * t, ez = pz - dz * t, d2 = ex * ex + ez * ez, half = ms[o + 10]!;
        if (half >= 0) {
          const v = half - Math.sqrt(d2);
          if (v > mLine) { mLine = v; crestL = ms[o + 11]!; }
        } else if (d2 < mBest) {
          mBest = d2; crestR = ms[o + 11]!;
          mSide = t <= 0 ? px * ms[o + 4]! + pz * ms[o + 5]! : t >= 1 ? (x - ms[o + 2]!) * ms[o + 6]! + (z - ms[o + 3]!) * ms[o + 7]! : px * ms[o + 8]! + pz * ms[o + 9]!;
        }
      }
    }
    const mr = Math.sqrt(mBest), ring = mr <= COAST_REACH ? (mSide >= 0 ? mr : -mr) : -Infinity, line = mLine >= -COAST_REACH ? mLine : -Infinity;
    const dm = Math.max(ring, line);
    o.crest = ring >= line ? crestR : crestL;
    o.mole = 0;
    if (dm > -Infinity) {
      // (the coast's kinds count where the coast makes the shore, the mole's rock where the mole
      // does, both where they're near alike: no step in the ground where one takes over)
      const dcs = Number.isNaN(d) ? -COAST_REACH : d;
      const relC = Math.min(1, Math.max(0, (dcs - dm) / 8 + 1)), relM = Math.min(1, Math.max(0, (dm - dcs) / 8 + 1));
      for (let k = 0; k < KINDS; k++) if (relC < 1) kd[k] = relC <= 0 ? Infinity : kd[k]! + (1 - relC) * 12;
      const am = Math.abs(dm) + (1 - relM) * 12;
      if (relM > 0 && am < kd[ROCK]!) kd[ROCK] = am;
      o.mole = relM;
      d = Number.isNaN(d) ? dm : Math.max(d, dm);
    }
    o.near = !Number.isNaN(d);
    if (o.near) o.d = Math.max(-COAST_REACH, Math.min(COAST_REACH, d));
    else {
      // (no shore within reach: land or sea by the tile's ground, and on a coast's tile, the bare ground's height)
      const f = this.flags[this.cellOf(x, z)] ?? -1;
      o.d = f === 1 || ((f === 2 || f === -1) && this.bare(x, z) > SEA) ? COAST_REACH : -COAST_REACH;
    }
    kindWeights(kd, o.w);
    return o;
  }

  /** The ground at (x, z). */
  sample(x: number, z: number, out: Sample): Sample {
    const bare = this.bare(x, z);
    // ---- the coast ----
    const sp = this.shoreAt(x, z, this.sp);
    const coast = sp.d, land = coast >= 0;
    const h0 = sp.near ? shoreHeight(coast, sp.w, bare, sp.crest, sp.mole) : land ? Math.max(bare, LAND_MIN) : Math.min(bare, SEA_MIN);
    // (a harbour's walls and piers stand clear of the ground under them)
    let h = land || coast > -20 ? Math.min(h0, harbourCap(x, z)) : h0;
    out.sand = sp.near ? sp.w[SAND]! : 1;
    // ---- the roads ----
    let bw = 0, bd = Infinity, by = 0, bm = 0, road = ROAD_FAR, most = Infinity;
    const cb = this.cBins.at(x, z);
    if (cb >= 0) {
      const cs = this.cs, items = this.cBins.items;
      for (let q = this.cBins.start[cb]!, e = this.cBins.start[cb + 1]!; q < e; q++) {
        const o = items[q]! * CS, ax = cs[o]!, az = cs[o + 1]!, dx = cs[o + 2]! - ax, dz = cs[o + 3]! - az;
        const l2 = dx * dx + dz * dz, px = x - ax, pz = z - az;
        let t = l2 > 0 ? (px * dx + pz * dz) / l2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - dx * t, ez = pz - dz * t, d = Math.sqrt(ex * ex + ez * ez);
        const flat = cs[o + 6]!, blend = cs[o + 7]!, beyond = d - flat;
        if (beyond < road) road = beyond;
        // (a road's own ground: no other road's bank comes up over it, nor out of it but steeply)
        const clear = cs[o + 9]!;
        if (clear > 0) { const c = cs[o + 4]! + (cs[o + 5]! - cs[o + 4]!) * t + groundLimit(d, clear); if (c < most) most = c; }
        if (beyond >= blend || cs[o + 8]! === 4) continue;
        // (a service road levels the land, never the sea beside it)
        const m = cs[o + 8]!;
        if (m === 3 && !land) continue;
        const w = beyond <= 0 ? 1 : 1 - smooth(0, blend, beyond);
        const y = cs[o + 4]! + (cs[o + 5]! - cs[o + 4]!) * t;
        // (the best-laid one wins: the fullest weight; on the flat of two, a cut (its walls stand
        // there: the ground mustn't step up to the next road's height over its asphalt); then the
        // nearest; then the higher. The same whatever the order.)
        const better = w !== bw ? w > bw : w === 1 && (m === 1) !== (bm === 1) ? m === 1 : d < bd || (d === bd && y > by);
        if (better) { bw = w; bd = d; by = y; bm = m; }
      }
    }
    // ---- the desert's own relief (on land, away from the shore and the roads) ----
    const urban = this.urban(x, z), field = airfieldDist(x, z);
    let dune = 0;
    if (land) {
      const fade = smooth(20, 80, coast) * smooth(2, ROAD_FADE, road) * smooth(6, FIELD_FAR, field) * baseEase(x, z) * rangeEase(x, z);
      if (fade > 0) {
        const amp = 1 - 0.75 * urban;
        let r = (fbm(x / 90, z / 90) - 0.5) * 1.1 * amp + (fbm(x / 17 + 3.3, z / 17 + 7.1) - 0.5) * 0.2 * amp;
        // dune fields out in the open desert: long soft ridges across the wind
        dune = this.fieldsAt(x, z)[0]! * (1 - urban) * smooth(40, ROAD_FAR, road);
        if (dune > 0.001) {
          const qd = (x * 0.78 + z * 0.62) / 70 + 2.4 * fbm(x / 240, z / 240);
          const crest = Math.pow(1 - Math.abs(Math.sin(qd * Math.PI)), 1.6);
          r += dune * (0.4 + 2.6 * crest) * (0.6 + 0.8 * fbm(x / 300 + 5, z / 300));
        }
        // (and the dunes by the camps, dunes.ts)
        const d = dunesAt(x, z);
        if (d.share > 0) { r += d.h; dune = Math.max(dune, d.share); }
        h += r * fade;
      }
    }
    // (the plots the sites stand on, graded level: the roads by them keep their own ground)
    if (land && this.pads.length) h = levelled(this.pads, x, z, h, coast);
    if (bw > 0) {
      const to = h + (by - h) * bw;
      h = bm === 0 || bm === 3 ? to : bm === 1 ? Math.min(h, to) : Math.max(h, to);
    }
    if (h > most) h = most;
    // (the airfield's pavement lies on the bare ground, whatever's beside it)
    if (field < FIELD_EASE) h = h0 + (h - h0) * smooth(3, FIELD_EASE, field);
    // (dug for standing water: the reserve's pools, the Heritage Village's lake)
    h -= dug(x, z);
    out.h = h; out.coast = coast; out.road = road; out.urban = urban; out.dune = dune;
    return out;
  }

  /** the height alone */
  heightAt(x: number, z: number): number {
    return this.sample(x, z, SCRATCH).h;
  }
}
/** how far from the airfield's pavement the ground's its own again, m */
const FIELD_EASE = 16;
const SCRATCH: Sample = { h: 0, coast: 0, road: 0, urban: 0, dune: 0, sand: 1 };

/** A tile's ground, sampled on a grid: what the meshes and the physics are made from. */
export interface GroundGrid {
  i: number;
  j: number;
  /** cells along the side (512: every fine cell; 32: every 16th) */
  cells: number;
  /** samples kept beyond the edge, in this grid's cells */
  apron: number;
  /** heights, (cells + 1 + 2·apron)² row by row from the apron's corner */
  heights: Float32Array;
  /** per inner vertex ((cells + 1)²): the normal (×32767: a byte's steps show as blocks in the light), the colour (linear, ×255), gravel and salt (×255) */
  normals: Int16Array;
  colors: Uint8Array;
  biome: Uint8Array;
  /** per inner vertex: how far the nearest road's flat ground is, m (0 on it, 255 at most) */
  road: Uint8Array;
  /** a far grid's (every 16th sample) heights for its mesh: near a road, the lowest round it (see lowWindow); null on a fine grid */
  low: Float32Array | null;
  /** the coast's signed distance on a 33 × 33 grid over the tile (every 31.25 m) */
  coast: Float32Array;
  /** the shore field (shore.ts shoreField: (shoreN + 1)² × 2 bytes), null if there's no shore near (or none was asked for) */
  shore: Uint8Array | null;
  shoreN: number;
  /** the heights' range over the tile */
  minH: number;
  maxH: number;
  /** how long it took, ms */
  ms: number;
}

/** sand tones (linear), as KuwaitMap's desert */
const C = (hex: string): [number, number, number] => {
  const v = parseInt(hex.slice(1), 16), s = [(v >> 16) & 255, (v >> 8) & 255, v & 255].map(c => c / 255);
  return s.map(c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))) as [number, number, number];
};
const DRY = C("#d9bb8b"), PALE = C("#e6d2a8"), FLAT = C("#c7a777"), BEACH_C = C("#ecdcb8"), WET = C("#a38a66"), UNDER = C("#c4ab80"),
  GRAVEL = C("#b29a78"), GRAVEL_D = C("#9d8769"), DUNE = C("#ecd6a6"), CRUST = C("#e8e2d4"), MUD = C("#a58d6c"), TOWN = C("#c2ad8c");
const mix = (o: number[], c: readonly number[], t: number) => { if (t <= 0) return; t = Math.min(1, t); o[0] = o[0]! + (c[0]! - o[0]!) * t; o[1] = o[1]! + (c[1]! - o[1]!) * t; o[2] = o[2]! + (c[2]! - o[2]!) * t; };

/** the desert's colour at a point, and its gravel and salt (0 … 1) */
export function toneAt(f: Float32Array, s: Sample, out: number[]): void {
  out[0] = DRY[0]; out[1] = DRY[1]; out[2] = DRY[2];
  const big = f[1]!, small = f[2]!;
  mix(out, FLAT, smooth(0.45, 0.75, big) * 0.7);
  mix(out, PALE, smooth(0.5, 0.8, small) * 0.45);
  const d = s.coast, above = s.h - SEA;
  let gravel = 0, salt = 0;
  if (d > 0) {
    // the gravel plain (dibdibba): hard, darker; soft pale sand on the dunes; packed ground in town
    const g = f[3]! * (1 - s.dune) * smooth(60, 200, d) * (1 - s.urban);
    const gc = [GRAVEL[0], GRAVEL[1], GRAVEL[2]];
    mix(gc, GRAVEL_D, smooth(0.35, 0.7, small));
    mix(out, gc, g * 0.85);
    mix(out, DUNE, s.dune * (0.55 + 0.3 * smooth(0.3, 0.8, small)));
    mix(out, TOWN, s.urban * 0.5 * smooth(0, 25, s.road));
    // salt flats (sabkha) on low ground near the sea
    const low = smooth(3.4, 1.4, above) * smooth(25, 70, d) * (1 - s.urban) * f[4]!;
    const sc = [CRUST[0], CRUST[1], CRUST[2]];
    mix(sc, MUD, f[5]!);
    mix(out, sc, low * 0.9);
    gravel = g * (1 - low);
    salt = low;
    if (d < 18) mix(out, BEACH_C, 0.75 * (1 - d / 18) * (s.sand ?? 1));
  }
  if (above < 0.5) mix(out, WET, Math.min(1, Math.max(0, 1 - above / 0.5)) * 0.85);
  if (above < 0) { out[0] = UNDER[0]; out[1] = UNDER[1]; out[2] = UNDER[2]; mix(out, WET, Math.min(0.7, -above / 5)); }
  out[3] = gravel; out[4] = salt;
}

/**
 * Sample a tile's ground: every `step`th fine cell (1 or 16), with `apron` of this grid's samples
 * round the edge. Heights, normals (across ±NSTEP fine cells, the same at any step), colours.
 */
/**
 * A far grid's vertex near a road is drawn at the lowest of the heights round it (every 4th fine
 * sample within ±16, inside the tile: a cutting's floor is never narrower), so its 31 m triangles don't rise over a road cut into a
 * slope or dug down to an underpass. The same from the worker's samples and from a fine grid.
 */
export const LOW_NEAR = 1.5 * 16 * FINE + 1;
function lowAt(fa: number, fb: number, at: (fa: number, fb: number) => number, h: number): number {
  let m = h;
  for (let db = -16; db <= 16; db += 4) {
    const b = fb + db;
    if (b < 0 || b > CELLS) continue;
    for (let da = -16; da <= 16; da += 4) {
      const a = fa + da;
      if (a < 0 || a > CELLS || (da === 0 && db === 0)) continue;
      const q = at(a, b);
      if (q < m) m = q;
    }
  }
  return m;
}

/**
 * A far grid's vertex on the land within a cell and a half of the shore is drawn just under the sea
 * (the shaders put the water's edge where the shore field says: a 31 m triangle over the water's
 * edge mustn't hide the sea in front of it). (a, b): the vertex on the 33 × 33 grid.
 */
function shoreLow(h: number, shore: Uint8Array | null, n: number, coast: Float32Array, i: number, j: number, a: number, b: number): number {
  const d = shore ? fieldDist(shore, n, i, j, i * TILE + a * 16 * FINE, j * TILE + b * 16 * FINE) : coast[b * 33 + a]!;
  return d >= 0 && d < 1.5 * 16 * FINE ? Math.min(h, SEA - 0.05) : h;
}

export function buildGrid(g: Ground, step: number, apron: number, shoreN = 0): GroundGrid {
  const t0 = performance.now();
  const { i, j } = g.input, cells = CELLS / step, W = cells + 1 + 2 * apron, V = cells + 1;
  const tx = i * TILE, tz = j * TILE;
  // (positions in fine cells from the tile's corner: exact, so a tile's edge is its neighbour's)
  const X = (k: number) => tx + k * FINE, Z = (k: number) => tz + k * FINE;
  const heights = new Float32Array(W * W);
  const s: Sample = { h: 0, coast: 0, road: 0, urban: 0, dune: 0, sand: 1 };
  // (what the colours need of each inner sample)
  const sCoast = new Float32Array(V * V), sRoad = new Float32Array(V * V), sUrban = new Float32Array(V * V), sDune = new Float32Array(V * V), sH = new Float32Array(V * V), sSand = new Float32Array(V * V);
  for (let b = 0; b < W; b++) for (let a = 0; a < W; a++) {
    const fa = (a - apron) * step, fb = (b - apron) * step;
    g.sample(X(fa), Z(fb), s);
    heights[b * W + a] = s.h;
    const ia = a - apron, ib = b - apron;
    if (ia >= 0 && ib >= 0 && ia < V && ib < V) { const k = ib * V + ia; sCoast[k] = s.coast; sRoad[k] = s.road; sUrban[k] = s.urban; sDune[k] = s.dune; sH[k] = s.h; sSand[k] = s.sand ?? 1; }
  }
  const normals = new Int16Array(V * V * 3), colors = new Uint8Array(V * V * 3), biome = new Uint8Array(V * V * 2), road = new Uint8Array(V * V);
  const tone = [0, 0, 0, 0, 0];
  let minH = Infinity, maxH = -Infinity;
  for (let b = 0; b < V; b++) for (let a = 0; a < V; a++) {
    const fa = a * step, fb = b * step, x = X(fa), z = Z(fb);
    let hl: number, hr: number, hu: number, hd: number;
    if (step === 1 && apron >= NSTEP) {
      const o = (b + apron) * W + a + apron;
      hl = heights[o - NSTEP]!; hr = heights[o + NSTEP]!; hu = heights[o - NSTEP * W]!; hd = heights[o + NSTEP * W]!;
    } else {
      // (rounded as the stored fine heights are, so every level gets the same normals)
      const f = Math.fround;
      hl = f(g.heightAt(X(fa - NSTEP), z)); hr = f(g.heightAt(X(fa + NSTEP), z)); hu = f(g.heightAt(x, Z(fb - NSTEP))); hd = f(g.heightAt(x, Z(fb + NSTEP)));
    }
    let nx = hl - hr, ny = 2 * NSTEP * FINE, nz = hu - hd;
    const l = Math.hypot(nx, ny, nz);
    nx /= l; ny /= l; nz /= l;
    const k = b * V + a;
    normals[k * 3] = Math.round(nx * 32767); normals[k * 3 + 1] = Math.round(ny * 32767); normals[k * 3 + 2] = Math.round(nz * 32767);
    const sm = s;
    sm.h = sH[k]!; sm.coast = sCoast[k]!; sm.road = sRoad[k]!; sm.urban = sUrban[k]!; sm.dune = sDune[k]!; sm.sand = sSand[k]!;
    toneAt(g.fieldsAt(x, z), sm, tone);
    colors[k * 3] = Math.round(tone[0]! * 255); colors[k * 3 + 1] = Math.round(tone[1]! * 255); colors[k * 3 + 2] = Math.round(tone[2]! * 255);
    biome[k * 2] = Math.round(tone[3]! * 255); biome[k * 2 + 1] = Math.round(tone[4]! * 255);
    road[k] = Math.min(255, Math.max(0, Math.ceil(sm.road)));
    if (sm.h < minH) minH = sm.h;
    if (sm.h > maxH) maxH = sm.h;
  }
  // the coast on the 33 × 33 grid
  const coast = new Float32Array(33 * 33), cstep = CELLS / 32;
  for (let b = 0; b <= 32; b++) for (let a = 0; a <= 32; a++) {
    const ia = (a * cstep) / step, ib = (b * cstep) / step;
    coast[b * 33 + a] = step <= cstep && Number.isInteger(ia) ? sCoast[ib * V + ia]! : g.sample(X(a * cstep), Z(b * cstep), s).coast;
  }
  const shore = shoreN > 0 ? shoreField(g, i, j, shoreN) : null;
  let low: Float32Array | null = null;
  if (step === 16) {
    low = new Float32Array(V * V);
    // (each asked for by up to 81 of them: worked out once)
    const N = CELLS / 4 + 1, seen = new Float32Array(N * N).fill(NaN), at = (fa: number, fb: number) => { const k = fb / 4 * N + fa / 4; return Number.isNaN(seen[k]!) ? seen[k] = Math.fround(g.heightAt(X(fa), Z(fb))) : seen[k]!; };
    for (let b = 0; b < V; b++) for (let a = 0; a < V; a++) {
      const k = b * V + a, h = heights[(b + apron) * W + a + apron]!;
      low[k] = shoreLow(road[k]! <= LOW_NEAR ? lowAt(a * 16, b * 16, at, h) : h, shore, shoreN, coast, i, j, a, b);
    }
  }
  return { i, j, cells, apron, heights, normals, colors, biome, road, low, coast, shore, shoreN, minH, maxH, ms: performance.now() - t0 };
}

/** A fine grid's every 16th sample: the tile's far level of detail (the same points, so the same values). */
export function coarsen(f: GroundGrid, step = 16): GroundGrid {
  const cells = f.cells / step, V = cells + 1, FV = f.cells + 1, FW = f.cells + 1 + 2 * f.apron;
  const heights = new Float32Array(V * V), normals = new Int16Array(V * V * 3), colors = new Uint8Array(V * V * 3), biome = new Uint8Array(V * V * 2), road = new Uint8Array(V * V);
  for (let b = 0; b < V; b++) for (let a = 0; a < V; a++) {
    const k = b * V + a, fk = b * step * FV + a * step;
    heights[k] = f.heights[(b * step + f.apron) * FW + a * step + f.apron]!;
    for (let q = 0; q < 3; q++) { normals[k * 3 + q] = f.normals[fk * 3 + q]!; colors[k * 3 + q] = f.colors[fk * 3 + q]!; }
    biome[k * 2] = f.biome[fk * 2]!; biome[k * 2 + 1] = f.biome[fk * 2 + 1]!;
    road[k] = f.road[fk]!;
  }
  let low: Float32Array | null = null;
  if (step === 16) {
    low = new Float32Array(V * V);
    const at = (fa: number, fb: number) => f.heights[(fb + f.apron) * FW + fa + f.apron]!;
    for (let k = 0, b = 0; b < V; b++) for (let a = 0; a < V; a++, k++) low[k] = shoreLow(road[k]! <= LOW_NEAR ? lowAt(a * step, b * step, at, heights[k]!) : heights[k]!, f.shore, f.shoreN, f.coast, f.i, f.j, a, b);
  }
  return { i: f.i, j: f.j, cells, apron: 0, heights, normals, colors, biome, road, low, coast: f.coast, shore: f.shore, shoreN: f.shoreN, minH: f.minH, maxH: f.maxH, ms: 0 };
}

/** a grid's height at (x, z), between its samples as the mesh and the physics split each cell (along the diagonal from (a, b) to (a + 1, b + 1)) */
export function gridHeight(g: GroundGrid, x: number, z: number): number {
  const step = CELLS / g.cells, cell = FINE * step, W = g.cells + 1 + 2 * g.apron;
  const fx = (x - g.i * TILE) / cell + g.apron, fz = (z - g.j * TILE) / cell + g.apron;
  const a = Math.max(0, Math.min(W - 2, Math.floor(fx))), b = Math.max(0, Math.min(W - 2, Math.floor(fz)));
  const u = Math.min(1, Math.max(0, fx - a)), v = Math.min(1, Math.max(0, fz - b));
  const k = b * W + a, h = g.heights, p = h[k]!, q = h[k + 1]!, r = h[k + W]!, t = h[k + W + 1]!;
  return u >= v ? p + (q - p) * u + (t - q) * v : p + (r - p) * v + (t - r) * u;
}

/** a grid's coast distance at (x, z) (its shore field's if it has one; else bilinear on its 33 × 33 grid) */
export function gridCoast(g: GroundGrid, x: number, z: number): number {
  if (g.shore) return fieldDist(g.shore, g.shoreN, g.i, g.j, x, z);
  const fx = Math.min(32, Math.max(0, (x - g.i * TILE) / (TILE / 32))), fz = Math.min(32, Math.max(0, (z - g.j * TILE) / (TILE / 32)));
  const a = Math.min(31, Math.floor(fx)), b = Math.min(31, Math.floor(fz)), u = fx - a, v = fz - b, c = g.coast;
  return (c[b * 33 + a]! * (1 - u) + c[b * 33 + a + 1]! * u) * (1 - v) + (c[(b + 1) * 33 + a]! * (1 - u) + c[(b + 1) * 33 + a + 1]! * u) * v;
}

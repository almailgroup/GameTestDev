/**
 * Real-size Kuwait: what the ground is, tile by tile (public/assets/real/cover/, built by
 * tools/kuwait/build_cover.py from ESA WorldCover 2021, © ESA WorldCover project 2021 / Contains modified
 * Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, CC BY 4.0, and from
 * OpenStreetMap, © OpenStreetMap contributors, ODbL 1.0): paved, a car park, green, an empty lot,
 * wet, or bare sand, on a 7.8 m grid.
 *
 * A tile's file, little-endian: u32 magic "RKC1" (0x31434B52) · u16 version (1) · i16 i · i16 j · u16 N
 * (132) · u16 0 · then N × N class bytes (row by row, z then x), zlib-deflated. The grid's cells are
 * COVER_CELL m and run COVER_APRON cells beyond the tile on every side (the neighbours' own cells, so
 * two tiles blend into each other exactly at their edge). A tile with no file is bare sand.
 *
 * The ground's shader (terrainMesh.ts) reads a tile's cover as a small texture: per cell how much of it
 * is paved, green, asphalt and soft ground (a lot, or wet), blurred a little so its 7.8 m steps don't
 * show, and broken up with noise where it's drawn.
 */
import * as THREE from "three";
import { fetchRetry } from "./fetchRetry";
import { wildClass, wildShare, wildTile, type WildClass } from "./wildLand";

export const COVER_MAGIC = 0x31434b52;
/** the grid's cells along a side, with the apron */
export const COVER_N = 132;
export const COVER_APRON = 2;
/** a cell, m (a tile's 1000 m in 128) */
export const COVER_CELL = 7.8125;

export const COVER_CLASSES = ["sand", "paved", "lot", "asphalt", "grass", "trees", "crop", "scrub", "wet", "plaza", "yard"] as const;
export type CoverClass = (typeof COVER_CLASSES)[number];

/**
 * What each class is made of: paved (concrete, interlock), green, asphalt, soft (packed sand; wet on low
 * ground), as shares of the cell (what's left is bare sand). The shader lays each share as patches.
 */
export const COVER_MIX: Record<CoverClass, [number, number, number, number]> = {
  sand: [0, 0, 0, 0],
  paved: [1, 0, 0, 0],
  lot: [0.12, 0, 0, 0.88],
  asphalt: [0, 0, 1, 0],
  grass: [0, 1, 0, 0],
  trees: [0, 1, 0, 0],
  crop: [0, 0.62, 0, 0.38],
  scrub: [0, 0.22, 0, 0.12],
  wet: [0, 0.08, 0, 1],
  plaza: [1, 0, 0, 0],
  yard: [0.45, 0, 0.35, 0.2],
};

/** the wild ground's own classes (wildLand.ts), numbered on after the files': what they're made of (a marsh both green and soft in full: the shader's sign for its dark mud) */
export const WILD_CLASSES = ["marsh", "bush", "thicket"] as const satisfies readonly WildClass[];
const WILD_MIX: Record<WildClass, [number, number, number, number]> = { marsh: [0, 0.55, 0, 1], bush: [0, 0.38, 0, 0.16], thicket: [0, 0.68, 0, 0.12] };
const WILD_NAMES: readonly string[] = [...COVER_CLASSES, ...WILD_CLASSES];

/** public/assets/real/cover/index.json */
export interface CoverIndex {
  version: number;
  n: number;
  cell: number;
  apron: number;
  classes: string[];
  /** the tiles with a file: i, j, bytes */
  tiles: [number, number, number][];
}

export interface CoverTile {
  i: number;
  j: number;
  /** COVER_N² classes (indices into COVER_CLASSES, then WILD_CLASSES) */
  cls: Uint8Array;
}

const BASE = `${import.meta.env?.BASE_URL ?? "/"}assets/real/cover/`;

export async function loadCoverIndex(base = BASE): Promise<CoverIndex | null> {
  try {
    const r = await fetch(`${base}index.json`);
    return r.ok ? (await r.json()) as CoverIndex : null;
  } catch {
    return null;
  }
}

/** one tile's cover (null: none, all sand) */
export async function loadCover(i: number, j: number, base = BASE): Promise<CoverTile | null> {
  const r = await fetchRetry(`${base}${i}_${j}.bin`);
  return r.ok ? decodeCover(await r.arrayBuffer()) : null;
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** a tile's cover from its file's bytes */
export async function decodeCover(bytes: ArrayBuffer | ArrayBufferView): Promise<CoverTile> {
  const u8 = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== COVER_MAGIC) throw new Error("not a cover tile");
  if (dv.getUint16(4, true) !== 1) throw new Error("unknown cover tile version");
  const i = dv.getInt16(6, true), j = dv.getInt16(8, true), n = dv.getUint16(10, true);
  if (n !== COVER_N) throw new Error(`cover tile ${i}_${j}: ${n} cells, not ${COVER_N}`);
  const cls = await inflate(u8.subarray(14));
  if (cls.length !== n * n) throw new Error(`cover tile ${i}_${j}: ${cls.length} cells, not ${n * n}`);
  for (let k = 0; k < cls.length; k++) if (cls[k]! >= COVER_CLASSES.length) throw new Error(`cover tile ${i}_${j}: class ${cls[k]}`);
  // (the wild places the satellite's classes have wrong: Jahra's reed beds, the islands' scrub)
  if (wildTile(i, j)) for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
    const was = COVER_CLASSES[cls[b * n + a]!]!, is = wildClass(was, i * 1000 + (a - COVER_APRON + 0.5) * COVER_CELL, j * 1000 + (b - COVER_APRON + 0.5) * COVER_CELL);
    if (is !== was) cls[b * n + a] = WILD_NAMES.indexOf(is);
  }
  return { i, j, cls };
}

/**
 * A tile's cover as the shader reads it: COVER_N² × RGBA (paved, green, asphalt, soft, ×255), each
 * class's mix (COVER_MIX), blurred once with a 1-2-1 tent. (Every cell a tile's own ground reads is blurred
 * from real cells, its neighbours' among them, so two tiles agree at their edge; only the outermost ring,
 * which none reads, is blurred against itself.)
 */
export function coverWeights(c: CoverTile): Uint8Array {
  const n = COVER_N, row = n * 4, raw = RAW, tmp = TMP, out = new Uint8Array(n * n * 4);
  for (let k = 0, o = 0; k < n * n; k++, o += 4) { const m = MIXES[c.cls[k]!]!; raw[o] = m[0]; raw[o + 1] = m[1]; raw[o + 2] = m[2]; raw[o + 3] = m[3]; }
  // (along x, then z; the edges against themselves; rounded as it's stored)
  for (let b = 0; b < n; b++) {
    const k0 = b * row, k1 = k0 + row - 4;
    for (let k = k0; k < k0 + 4; k++) tmp[k] = 0.25 * raw[k]! + 0.5 * raw[k]! + 0.25 * raw[k + 4]!;
    for (let k = k0 + 4; k < k1; k++) tmp[k] = 0.25 * raw[k - 4]! + 0.5 * raw[k]! + 0.25 * raw[k + 4]!;
    for (let k = k1; k < k1 + 4; k++) tmp[k] = 0.25 * raw[k - 4]! + 0.5 * raw[k]! + 0.25 * raw[k]!;
  }
  for (let b = 0; b < n; b++) {
    const u = b > 0 ? -row : 0, d = b < n - 1 ? row : 0;
    for (let k = b * row; k < (b + 1) * row; k++) out[k] = 255 * (0.25 * tmp[k + u]! + 0.5 * tmp[k]! + 0.25 * tmp[k + d]!) + 0.5;
  }
  return out;
}
/** (what it's worked out in: used again for the next tile) */
const RAW = new Float32Array(COVER_N * COVER_N * 4), TMP = new Float32Array(COVER_N * COVER_N * 4), MIXES = [...COVER_CLASSES.map(k => COVER_MIX[k]), ...WILD_CLASSES.map(k => WILD_MIX[k])];

/** the cover's shares at (x, z) (world), bilinear between the cells' centres as the shader samples them */
export function coverAt(c: CoverTile, w: Uint8Array, x: number, z: number, out: number[] = [0, 0, 0, 0]): number[] {
  const n = COVER_N;
  const fx = Math.min(n - 1, Math.max(0, (x - c.i * 1000) / COVER_CELL + COVER_APRON - 0.5));
  const fz = Math.min(n - 1, Math.max(0, (z - c.j * 1000) / COVER_CELL + COVER_APRON - 0.5));
  const a = Math.min(n - 2, Math.floor(fx)), b = Math.min(n - 2, Math.floor(fz)), u = fx - a, v = fz - b;
  for (let q = 0; q < 4; q++) {
    const p = (k: number) => w[k * 4 + q]! / 255;
    out[q] = (p(b * n + a) * (1 - u) + p(b * n + a + 1) * u) * (1 - v) + (p((b + 1) * n + a) * (1 - u) + p((b + 1) * n + a + 1) * u) * v;
  }
  return out;
}

/** a tile's cover as a texture (dispose it with the tile) */
export function coverTexture(w: Uint8Array): THREE.DataTexture {
  const t = new THREE.DataTexture(w, COVER_N, COVER_N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

/** how wild each of a tile's cells is (wildLand.ts wildShare), ×255: COVER_N², the cover's own cells; null where none is */
export function wildMask(i: number, j: number): Uint8Array | null {
  if (!wildTile(i, j)) return null;
  const n = COVER_N, m = new Uint8Array(n * n);
  let any = false;
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
    const v = Math.round(255 * wildShare(i * 1000 + (a - COVER_APRON + 0.5) * COVER_CELL, j * 1000 + (b - COVER_APRON + 0.5) * COVER_CELL));
    if (v) { m[b * n + a] = v; any = true; }
  }
  return any ? m : null;
}

/** that as a texture for the shader, cell for cell with the cover's (dispose it with the tile) */
export function wildTexture(m: Uint8Array, n = COVER_N): THREE.DataTexture {
  const t = new THREE.DataTexture(m, n, n, THREE.RedFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

let blank: THREE.DataTexture | null = null;
/** bare sand (a tile with no cover) */
export function blankCover(): THREE.DataTexture {
  if (!blank) blank = coverTexture(new Uint8Array(COVER_N * COVER_N * 4));
  return blank;
}

let tame: THREE.DataTexture | null = null;
/** nothing wild (every tile but the few wildLand.ts knows) */
export function blankWild(): THREE.DataTexture { return tame ??= wildTexture(new Uint8Array(1), 1); }

let noiseTex: THREE.DataTexture | null = null;
/**
 * Four smooth noises that tile (128², RGBA, each a value noise of a few octaves at its own scale): the
 * shader breaks the cover's edges with them, mottles the green, lays the paving's patches.
 */
export function coverNoise(): THREE.DataTexture {
  if (noiseTex) return noiseTex;
  const S = 128, d = new Uint8Array(S * S * 4);
  const hash = (i: number, j: number, s: number) => {
    let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  // (a value noise with `p` cells across, wrapping)
  const vn = (x: number, y: number, p: number, s: number) => {
    const fx = x * p / S, fy = y * p / S, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v), w = (a: number, b: number) => hash(((a % p) + p) % p, ((b % p) + p) % p, s);
    return (w(i, j) * (1 - su) + w(i + 1, j) * su) * (1 - sv) + (w(i, j + 1) * (1 - su) + w(i + 1, j + 1) * su) * sv;
  };
  const octaves: [number, number][][] = [[[4, 0.5], [8, 0.3], [16, 0.2]], [[8, 0.5], [16, 0.3], [32, 0.2]], [[16, 0.55], [32, 0.3], [64, 0.15]], [[2, 0.5], [4, 0.3], [8, 0.2]]];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) for (let c = 0; c < 4; c++) {
    let v = 0;
    octaves[c]!.forEach(([p, a], o) => { v += a * vn(x, y, p, c * 7 + o); });
    // (stretched out from the middle: value noise bunches up round 0.5)
    v = 0.5 + (v - 0.5) * 1.7;
    d[(y * S + x) * 4 + c] = Math.round(255 * Math.min(1, Math.max(0, v)));
  }
  noiseTex = new THREE.DataTexture(d, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  noiseTex.colorSpace = THREE.NoColorSpace;
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.magFilter = THREE.LinearFilter;
  noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTex.generateMipmaps = true;
  noiseTex.needsUpdate = true;
  return noiseTex;
}

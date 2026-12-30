/**
 * Real-size Kuwait: the shore.
 *
 * - What kind of shore each stretch of the coast is, and the breakwaters and piers: `shore.bin`
 *   (tools/kuwait/build_coast.py, from OpenStreetMap, © OpenStreetMap contributors, ODbL 1.0). The
 *   kinds: sand (a beach, or the bare shore), rock (rip-rap, breakwaters, the revetments along the
 *   roads), a seawall (vertical concrete) and a quay (a port's or a marina's: vertical, deep water).
 *   Moles are the breakwaters out in the sea beyond the coastline: the ground takes them in as land.
 * - How the ground meets the sea for each kind (`shoreHeight`): the water's edge is always exactly
 *   where the coast's signed distance is 0, the ground crossing the sea's level there at a slope (a
 *   beach's 1:7 to 1:12, rock's 1:1, a wall's or a quay's near vertical), so the fine ground (and the
 *   physics made from it) puts the shore where the coastline is to well under a cell.
 * - Each tile's shore field: the signed distance and the kind on a (n + 1)² grid over the tile (a
 *   byte each: `encodeDist`), worked out in the ground's worker with the tile's ground. The shaders
 *   (the ground's and the sea's) read it from one texture array, a layer a tile, round the focus:
 *   the sea's edge, its depth near the shore, its foam, and the shore's own look follow the coastline
 *   at any level of detail, and all tiles read the same field, so nothing shows a seam.
 */
import { TILE } from "./geo";
import { RIVERS, SHELTERS, basinWall } from "./harbour";

export const SAND = 0, ROCK = 1, WALL = 2, QUAY = 3;
/** how many kinds */
export const KINDS = 4;
export const KIND_NAMES = ["sand", "rock", "wall", "quay"] as const;

/** the land never lies lower than this (beyond the beach), m: the sea mustn't show through it */
export const LAND_MIN = 0.4;
/** the shallowest sea floor beyond the shelf, m */
export const SEA_MIN = -1.5;
/** a breakwater's (or a rock shore's) top, a wall's, a quay's: at least this over the sea, m */
export const ROCK_CREST = 1.6, WALL_TOP = 1.9, QUAY_TOP = 2.3;
/** the water at a wall's foot, a quay's, m */
export const WALL_DEEP = 2.5, QUAY_DEEP = 5;

export interface Mole {
  /** an outline (land on its left) or a line `half` either side */
  ring: boolean;
  kind: number;
  half: number;
  /** its top, m over the sea */
  crest: number;
  pts: [number, number][];
}

export interface Pier {
  /** an outline (the deck's) or a line `width` wide */
  area: boolean;
  floating: boolean;
  width: number;
  /** the deck's top, m over the sea */
  deck: number;
  pts: [number, number][];
}

export interface ShoreData {
  /** a coastline vertex (vertexKey) → the kind of the segment it starts (low 4 bits) and ends (next 4) */
  kinds: Map<number, number>;
  moles: Mole[];
  piers: Pier[];
  /** the moles and piers reaching into each tile (by tileKey) */
  byTile: Map<string, { moles: Mole[]; piers: Pier[] }>;
}

export const SHORE_MAGIC = 0x31534b52;
const Q = 64;
/** Banks of a channel boats go through, tagged as bare shore: they're rip-rap, and the water at their foot is deep enough for a dhow (Souq Sharq's way out to sea). [x0, z0, x1, z1] */
const BANKS: readonly (readonly [number, number, number, number])[] = [[770, -1926, 900, -1845], [944, -1984, 1050, -1925]];

/** a coastline vertex's key (its 1/64 m coordinates, as the street tiles have them) */
export const vertexKey = (x: number, z: number): number => (Math.round(x * Q) + 16777216) * 33554432 + (Math.round(z * Q) + 16777216);

/** shore.bin's bytes (see build_coast.py) */
export function decodeShore(bytes: ArrayBuffer | ArrayBufferView): ShoreData {
  const dv = bytes instanceof ArrayBuffer ? new DataView(bytes) : new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== SHORE_MAGIC) throw new Error("not a shore file");
  if (dv.getUint16(4, true) !== 1) throw new Error("unknown shore file version");
  const nv = dv.getUint32(8, true), nm = dv.getUint32(12, true), np = dv.getUint32(16, true), npts = dv.getUint32(20, true);
  let off = 24;
  const kinds = new Map<number, number>();
  for (let k = 0; k < nv; k++, off += 10) {
    const x = dv.getInt32(off, true), z = dv.getInt32(off + 4, true);
    let a = dv.getUint8(off + 8), b = dv.getUint8(off + 9);
    if (BANKS.some(([x0, z0, x1, z1]) => x > x0 * Q && x < x1 * Q && z > z0 * Q && z < z1 * Q)) { if (a === SAND) a = ROCK; if (b === SAND) b = ROCK; }
    kinds.set((x + 16777216) * 33554432 + (z + 16777216), a | (b << 4));
  }
  const heads: [number, number, number, number, number][] = [];
  for (let k = 0; k < nm + np; k++, off += 8) heads.push([dv.getUint16(off, true), dv.getUint8(off + 2), dv.getUint8(off + 3), dv.getUint16(off + 4, true), dv.getInt16(off + 6, true)]);
  let p = off;
  const take = (n: number): [number, number][] => {
    const out: [number, number][] = new Array(n);
    for (let m = 0; m < n; m++, p += 8) out[m] = [dv.getInt32(p, true) / Q, dv.getInt32(p + 4, true) / Q];
    return out;
  };
  const moles: Mole[] = [], piers: Pier[] = [];
  heads.forEach(([n, a, b, w, h], k) => {
    const pts = take(n);
    if (k < nm) moles.push({ ring: a === 1, kind: b, half: w / 100, crest: h / 100, pts });
    else piers.push({ area: a === 1, floating: b === 1, width: w / 100, deck: h / 100, pts });
  });
  if (p - off !== npts * 8 || p !== dv.byteLength) throw new Error("shore file doesn't add up");
  return withTiles({ kinds, moles, piers, byTile: new Map() });
}

/** the moles and piers sorted into the tiles their boxes reach */
export function withTiles(d: ShoreData): ShoreData {
  const put = (pts: [number, number][], pad: number, f: (e: { moles: Mole[]; piers: Pier[] }) => void) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let j = Math.floor((z0 - pad) / TILE); j <= Math.floor((z1 + pad) / TILE); j++) for (let i = Math.floor((x0 - pad) / TILE); i <= Math.floor((x1 + pad) / TILE); i++) {
      const k = `${i}_${j}`;
      let e = d.byTile.get(k);
      if (!e) d.byTile.set(k, e = { moles: [], piers: [] });
      f(e);
    }
  };
  for (const m of d.moles) put(m.pts, m.half, e => e.moles.push(m));
  for (const p of d.piers) put(p.pts, p.width, e => e.piers.push(p));
  return d;
}

/** shore.bin (null: not there) */
export async function loadShore(base: string): Promise<ShoreData | null> {
  try {
    const r = await fetch(`${base}shore.bin`);
    return r.ok ? decodeShore(await r.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** the kind of each segment of a coastline piece (sand where it's not known) */
export function pieceKinds(d: ShoreData | null, pts: readonly (readonly [number, number])[]): number[] {
  const out: number[] = [];
  for (let k = 0; k + 1 < pts.length; k++) {
    if (!d) { out.push(SAND); continue; }
    // (walls the map leaves out)
    if (basinWall(pts[k]![0], pts[k]![1], pts[k + 1]![0], pts[k + 1]![1])) { out.push(WALL); continue; }
    const a = d.kinds.get(vertexKey(pts[k]![0], pts[k]![1]));
    if (a !== undefined) { out.push(a & 15); continue; }
    // (a piece starts where the coastline was cut at the tile's edge: the kind the next vertex ends)
    const b = d.kinds.get(vertexKey(pts[k + 1]![0], pts[k + 1]![1]));
    out.push(b !== undefined ? b >> 4 : SAND);
  }
  return out;
}

// ---- the profile -------------------------------------------------------------------------------

const smooth = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
/** 0 … 1, steepest at 0 (so the ground crosses the sea's level at a slope, not flat) */
const ramp = (t: number): number => (t >= 1 ? 1 : t <= 0 ? 0 : t * (2 - t));

/** how wide a beach's slope from the water up to the land's own height is, m (`top` the land's) */
const beachWidth = (top: number): number => Math.min(35, Math.max(8, top * 14));
/** and from the water's edge out to the sea floor (`floor` < 0) */
export const shelfWidth = (floor: number): number => Math.min(150, Math.max(25, -floor * 25));

/** the sea floor's height `e` m out from a shore of each kind (w: the kinds' weights), the floor beyond `floor` */
export function seaBed(e: number, w: ArrayLike<number>, floor: number): number {
  const bed = floor * ramp(e / shelfWidth(floor));
  let h = w[SAND]! * bed;
  if (w[ROCK]! > 0) h += w[ROCK]! * Math.min(bed, -Math.min(e * 1.2, 2) * (1 - smooth(5, 18, e)));
  if (w[WALL]! > 0) h += w[WALL]! * Math.min(bed, -Math.min(e * WALL_DEEP, WALL_DEEP) * (1 - smooth(6, 25, e)));
  if (w[QUAY]! > 0) h += w[QUAY]! * Math.min(bed, -Math.min(e * QUAY_DEEP, QUAY_DEEP) * (1 - smooth(12, 60, e)));
  return h;
}

/**
 * The ground's height `d` m from the shore (+ on land, − at sea), for a shore of the kinds `w`
 * (weights, summing to 1), where the bare ground's `bare`; a rock shore's top at least `crest`, and
 * kept there inland as much as `hold` says (a breakwater's: it's all the land there is).
 */
export function shoreHeight(d: number, w: ArrayLike<number>, bare: number, crest = ROCK_CREST, hold = 0): number {
  if (d < 0) return seaBed(-d, w, Math.min(bare, SEA_MIN));
  const top = Math.max(bare, LAND_MIN);
  let h = w[SAND]! * top * ramp(d / beachWidth(top));
  // (the hard shores rise straight from the water to their top, then ease back to the land's own height)
  const rise = (k: number, c: number, slope: number, back: number, keep: number) => {
    const t = Math.max(top, c);
    h += w[k]! * Math.min(d * slope, top + (t - top) * Math.max(keep, 1 - smooth(back, back + 8, d)));
  };
  if (w[ROCK]! > 0) rise(ROCK, crest, 1.2, 5, hold);
  if (w[WALL]! > 0) rise(WALL, WALL_TOP, WALL_TOP, 6, 0);
  if (w[QUAY]! > 0) rise(QUAY, QUAY_TOP, QUAY_TOP, 6, 0);
  return h;
}

/** the kinds' weights from the nearest distance to a shore of each kind (Infinity: none near) */
export function kindWeights(dist: ArrayLike<number>, out: Float64Array): Float64Array {
  let m = Infinity;
  for (let k = 0; k < KINDS; k++) if (dist[k]! < m) m = dist[k]!;
  let s = 0;
  for (let k = 0; k < KINDS; k++) {
    const t = Math.max(0, 1 - (dist[k]! - m) / 12);
    out[k] = t * t;
    s += out[k]!;
  }
  if (s <= 0) { out.fill(0); out[SAND] = 1; return out; }
  for (let k = 0; k < KINDS; k++) out[k] = out[k]! / s;
  return out;
}

// ---- the field ---------------------------------------------------------------------------------

/** the field's samples along a tile's side, by platform (a cell of 3.9 m, 7.8 m on a phone) */
export const FIELD_N = { desktop: 256, phone: 128 };

/** a signed distance (m) as a byte: 0.25 m steps within 16 m, 2 m steps out to 142 m */
export function encodeDist(d: number): number {
  const a = Math.abs(d), u = a <= 16 ? a * 4 : 64 + (a - 16) / 2;
  return Math.max(1, Math.min(255, Math.round(128 + Math.sign(d) * Math.min(127, u))));
}
export function decodeDist(b: number): number {
  const r = b - 128, u = Math.abs(r);
  return Math.sign(r) * (u <= 64 ? u / 4 : 16 + (u - 64) * 2);
}

/** what the field's made from: the signed distance and the kinds at a point (Ground.shoreAt) */
export interface ShoreProbe {
  shoreAt(x: number, z: number, out: ShorePoint): ShorePoint;
  /** is there any coast (or mole) near the tile at all? */
  readonly hasShore: boolean;
}
export interface ShorePoint {
  /** signed distance, + land (capped at ±reach) */
  d: number;
  /** within reach of the shore */
  near: boolean;
  /** the kinds' weights */
  w: Float64Array;
  /** a rock shore's top here */
  crest: number;
  /** how much a breakwater out in the sea makes the shore here (0 … 1) */
  mole: number;
}
export const shorePoint = (): ShorePoint => ({ d: 0, near: false, w: new Float64Array(KINDS), crest: ROCK_CREST, mole: 0 });

/** a tile's field, (n + 1)² × 2 bytes (distance, then the kind as 0 … 255 for 0 … 3), row by row; null if there's no shore near */
export function shoreField(g: ShoreProbe, i: number, j: number, n: number): Uint8Array | null {
  if (!g.hasShore) return null;
  const V = n + 1, out = new Uint8Array(V * V * 2), p = shorePoint(), step = TILE / n;
  for (let b = 0; b < V; b++) for (let a = 0; a < V; a++) {
    g.shoreAt(i * TILE + a * step, j * TILE + b * step, p);
    const k = (b * V + a) * 2, w = p.w;
    out[k] = encodeDist(p.d);
    out[k + 1] = Math.round(((w[ROCK]! + 2 * w[WALL]! + 3 * w[QUAY]!) / 3) * 255);
  }
  return out;
}

/** a field's signed distance at (x, z) in its tile (bilinear, as the shaders read it) */
export function fieldDist(f: Uint8Array, n: number, i: number, j: number, x: number, z: number): number {
  const V = n + 1, fx = Math.min(n, Math.max(0, ((x - i * TILE) / TILE) * n)), fz = Math.min(n, Math.max(0, ((z - j * TILE) / TILE) * n));
  const a = Math.min(n - 1, Math.floor(fx)), b = Math.min(n - 1, Math.floor(fz)), u = fx - a, v = fz - b;
  // (the bytes are blended, then decoded: as a GPU's filtering does)
  const at = (aa: number, bb: number) => f[(bb * V + aa) * 2]!;
  return decodeDist(((at(a, b) * (1 - u) + at(a + 1, b) * u) * (1 - v) + (at(a, b + 1) * (1 - u) + at(a + 1, b + 1) * u) * v));
}

// ---- the shaders -------------------------------------------------------------------------------

/** the window of tiles the shaders know the field of (10 × 10 round the focus, the sea's own: past the far ring however it's off centre) */
export const WINDOW = 10;

/**
 * GLSL: the field at a point. `shoreAt(xz)` → (signed distance, kind 0 … 3, known 0/1): known is 0
 * outside the window or before the tile's field is in (the caller falls back to its coarse grid).
 * The slot states: 0 not in yet, 1 the field, 2 no shore near and land, 3 and sea.
 */
export const SHORE_GLSL = /* glsl */ `
  uniform highp sampler2DArray shoreTex;
  uniform vec4 shoreSlots[${WINDOW * WINDOW / 4}];
  uniform vec2 shoreOrigin;
  uniform float shoreN;
  vec3 shoreAt(vec2 xz) {
    vec2 w = floor((xz - shoreOrigin) / ${TILE.toFixed(1)});
    if (any(lessThan(w, vec2(0.0))) || any(greaterThanEqual(w, vec2(${WINDOW.toFixed(1)})))) return vec3(0.0);
    vec2 ij = floor(xz / ${TILE.toFixed(1)});
    float slot = mod(ij.x, ${WINDOW.toFixed(1)}) + ${WINDOW.toFixed(1)} * mod(ij.y, ${WINDOW.toFixed(1)});
    int si = int(slot + 0.5);
    float st = shoreSlots[si / 4][si % 4];
    if (st < 0.5) return vec3(0.0);
    if (st > 1.5) return vec3(st > 2.5 ? -150.0 : 150.0, 0.0, 1.0);
    vec2 uv = ((xz - ij * ${TILE.toFixed(1)}) / ${TILE.toFixed(1)} * shoreN + 0.5) / (shoreN + 1.0);
    vec2 v = texture(shoreTex, vec3(uv, slot)).rg;
    float r = v.r * 255.0 - 128.0, u = abs(r);
    return vec3(sign(r) * (u <= 64.0 ? u * 0.25 : 16.0 + (u - 64.0) * 2.0), v.g * 3.0, 1.0);
  }
  // the kinds' weights from the blended kind
  vec4 shoreKinds(float k) { return max(vec4(0.0), 1.0 - abs(vec4(k) - vec4(0.0, 1.0, 2.0, 3.0))); }
  // how much of the open sea's swell and surf gets here: hardly any behind a harbour's breakwaters
  // how far into the silty river water by Basra it is, 0 … 1
  float shoreRiver(vec2 xz) { return 1.0 - smoothstep(${RIVERS[1].toFixed(1)}, ${RIVERS[0].toFixed(1)}, xz.y); }
  float shoreSwell(vec2 xz) {
    float open = 1.0 - shoreRiver(xz);
${SHELTERS.map(([x, z, r]) => `    open = min(open, smoothstep(${(r - 12).toFixed(1)}, ${(r + 18).toFixed(1)}, distance(xz, vec2(${x.toFixed(1)}, ${z.toFixed(1)}))));`).join("\n")}
    return 0.12 + 0.88 * open;
  }
  float shoreRamp(float t) { t = clamp(t, 0.0, 1.0); return t * (2.0 - t); }
  // the sea floor e m out (seaBed in shore.ts)
  float shoreBed(float e, vec4 w, float floorH) {
    float bed = floorH * shoreRamp(e / clamp(-floorH * 25.0, 25.0, 150.0));
    float h = w.x * bed;
    h += w.y * min(bed, -min(e * 1.2, 2.0) * (1.0 - smoothstep(5.0, 18.0, e)));
    h += w.z * min(bed, -min(e * ${WALL_DEEP.toFixed(1)}, ${WALL_DEEP.toFixed(1)}) * (1.0 - smoothstep(6.0, 25.0, e)));
    h += w.w * min(bed, -min(e * ${QUAY_DEEP.toFixed(1)}, ${QUAY_DEEP.toFixed(1)}) * (1.0 - smoothstep(12.0, 60.0, e)));
    return h;
  }
`;

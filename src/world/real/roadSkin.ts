/**
 * The streets as they're drawn, for tyres (real-size Kuwait's, and the small world's). The physics' ground is the bare ground
 * laid flat under each road; the asphalt is drawn 5 cm over it, a pavement 18, a kerb's top 20 (and a
 * bridge's deck 5 over its own slab; the small world's roads 2 to 7), so a car stood on the physics' ground alone has its tyres sunk
 * into the road. This gives the wheels the drawn surfaces themselves:
 *
 * - `update`: round each car near enough to need it, the drawn triangles (asphalt, paving, verges,
 *   the kerbs' tops) as physics meshes only wheels meet (LAYER_ROAD), in squares of 31 m, one or two
 *   put in a frame, let go of behind;
 * - `top`: the drawn street's height at a point and what it is, from the same triangles (parked cars
 *   and wrecks are set down on it).
 *
 * The paint isn't in it: a line's 14 mm would be felt as a ripple at every lane change.
 */
import type * as THREE from "three";
import { LAYER_ROAD, type Body, type BodyOptions } from "../../engine/physics/PhysicsWorld";
import type { Ground } from "../../engine/vehicle/tyres";
import { Surface } from "../kuwait/roadLook";
import { TILE, tileKey } from "./geo";
import { FLAT_LAYERS } from "./streets/meshes";

/** what this needs of the physics world (the tests' mock) */
export interface SkinPhysics { addMesh(tris: ArrayLike<number>, o?: BodyOptions): Body; remove(b: Body): void }

/** some drawn triangles: their corners (`ox`, `oz` added), and what each is, by its number (−1: not for wheels, a film of paint) */
interface Piece { pos: Float32Array; index: ArrayLike<number> | null; triangles: number; ox: number; oz: number; what: (t: number) => number }
/** a kilometre square's drawn streets (`src`: the same as long as they are), or null: none, or not built */
export type StreetSource = (i: number, j: number) => { src: object; pieces: () => Piece[];
  /** find them, until `end` (performance.now) at most: true once they're all found (none given: `pieces` is quick) */
  find?: (end: number) => boolean } | null;

/** what a triangle is: a verge (sand, gravel), asphalt, paving (raised), a kerb's top */
const VERGE = 0, ASPHALT = 1, PAVING = 2, KERB = 3;

/** The real-size world's: each near tile's street meshes (streets.ts: its flat surfaces' layers in turn, verges, asphalt, paint, raised paving; and its kerbs' tops). */
export function tileStreets(streets: (i: number, j: number) => { group: THREE.Group } | null): StreetSource {
  return (i, j) => {
    const s = streets(i, j);
    return s && {
      src: s.group, pieces: () => {
        const out: Piece[] = [], ox = i * TILE, oz = j * TILE;
        for (const m of s.group.children as THREE.Mesh[]) {
          const pos = m.geometry.getAttribute("position").array as Float32Array;
          if (m.name === "streets: surfaces") {
            const index = m.geometry.index!.array, layers = m.geometry.userData[FLAT_LAYERS] as number[] | undefined;
            if (!layers) continue;
            const ends = layers.map((_, l) => layers.slice(0, l + 1).reduce((a, b) => a + b, 0) / 3);
            out.push({ pos, index, triangles: index.length / 3, ox, oz, what: t => (t < ends[0]! ? VERGE : t < ends[1]! ? ASPHALT : t < ends[2]! ? -1 : PAVING) });
          } else if (m.name === "streets: kerbs") {
            // (a kerb's top and its rounded edge: not its face, or a pavement's side)
            const index = m.geometry.index!.array;
            const up = (t: number) => {
              const a = index[t * 3]! * 3, b = index[t * 3 + 1]! * 3, c = index[t * 3 + 2]! * 3;
              const ux = pos[b]! - pos[a]!, uy = pos[b + 1]! - pos[a + 1]!, uz = pos[b + 2]! - pos[a + 2]!, vx = pos[c]! - pos[a]!, vy = pos[c + 1]! - pos[a + 1]!, vz = pos[c + 2]! - pos[a + 2]!;
              const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
              return ny > 0.5 * Math.hypot(nx, ny, nz);
            };
            out.push({ pos, index, triangles: index.length / 3, ox, oz, what: t => (up(t) ? KERB : -1) });
          }
        }
        return out;
      },
    };
  };
}

/** The parking strips and ramps before the houses (blocks/parking.ts), laid over the pavements: triangles, 9 numbers each in the world; as long as a tile's are the same ones, so's their square. */
export function houseFronts(pads: (i: number, j: number) => Float32Array | null): StreetSource {
  return (i, j) => { const pos = pads(i, j); return pos && { src: pos, pieces: () => [{ pos, index: null, triangles: pos.length / 9, ox: 0, oz: 0, what: () => PAVING }] }; };
}

/** what this needs of the built sites (RealSites.built) */
export interface FloorSites { readonly built: ReadonlyMap<string, Built> }
interface Built { site: { x: number; z: number; foot: readonly (number | undefined)[] }; y: number; dy: number; fine: boolean; group: THREE.Object3D }

/**
 * The built sites' floors: a fuel station's slab and driveways, a hub's, a mall's lot, drawn 6 cm and
 * more over ground the physics has bare. Of each site near, the level (or gently ramped) faces no
 * more than a kerb's height over its own ground.
 */
export function siteFloors(sites: FloorSites): StreetSource {
  const tiles = new Map<string, { version: number; got: ReturnType<StreetSource> }>();
  // (each site's own, found once: a kilometre's landmarks come and go one at a time, and lie over several squares)
  const found = new WeakMap<object, { dy: number; steps: Generator<void, Piece>; piece: Piece | null }>();
  const floor = (b: Built, end: number): Piece | null => {
    let f = found.get(b.group);
    if (!f || f.dy !== b.dy) found.set(b.group, f = { dy: b.dy, steps: floorsOf(b), piece: null });
    while (!f.piece) {
      const n = f.steps.next();
      if (n.done) f.piece = n.value;
      else if (performance.now() > end) return null;
    }
    return f.piece;
  };
  return (i, j) => {
    // (what's built now, in a number: it changes with any site in, gone, or set down again)
    let version = 0, n = 0;
    for (const b of sites.built.values()) if (b.fine) { n++; version = (version * 31 + Math.round(b.site.x * 7 + b.site.z * 13 + b.dy * 1000)) | 0; }
    version = version * 64 + (n & 63);
    const key = tileKey(i, j);
    let t = tiles.get(key);
    if (t && t.version === version) return t.got;
    const here = [...sites.built.values()].filter(b => {
      const r = Math.hypot(b.site.foot[0]!, b.site.foot[1]!) / 2 + Math.hypot(b.site.foot[2] ?? 0, b.site.foot[3] ?? 0) + 20;
      return b.fine && b.site.x > i * TILE - r && b.site.x < (i + 1) * TILE + r && b.site.z > j * TILE - r && b.site.z < (j + 1) * TILE + r;
    });
    // (the same ones as before: nothing to do again)
    const same = t?.got && (t.got as { of?: string }).of === here.map(b => `${b.site.x},${b.site.z},${b.dy}`).join(";");
    if (t && same) { t.version = version; return t.got; }
    const got = here.length ? { src: {}, of: here.map(b => `${b.site.x},${b.site.z},${b.dy}`).join(";"), pieces: () => here.map(b => floor(b, Infinity)!), find: (end: number) => here.every(b => floor(b, end)) } : null;
    tiles.set(key, t = { version, got });
    return t.got;
  };
}

/** how far over (and under) a site's ground a face may be to be its floor, m; and how level */
const FLOOR_UP = 0.32, FLOOR_DOWN = 1.2, LEVEL = 0.93;

/** a palace's fifty thousand triangles gone through a slice at a time (from its own middle: nothing's lost to rounding) */
function* floorsOf(b: Built): Generator<void, Piece> {
  const out: number[] = [], kinds: number[] = [], y0 = b.y + b.dy, ox = b.site.x, oz = b.site.z, meshes: THREE.Mesh[] = [];
  b.group.updateMatrixWorld(true);
  b.group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh) meshes.push(m); });
  const P = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  let seen = 0;
  for (const m of meshes) {
    const p = m.geometry.getAttribute("position"), ix = m.geometry.index, e = [...m.matrixWorld.elements], n = ix ? ix.count : p.count, col = m.geometry.getAttribute("color");
    for (let t = 0; t + 2 < n; t += 3) {
      if ((++seen & 1023) === 0) yield;
      let low = Infinity, high = -Infinity;
      for (let c = 0; c < 3; c++) {
        const v = ix ? ix.getX(t + c) : t + c, x = p.getX(v), y = p.getY(v), z = p.getZ(v), wy = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
        P[c * 3] = e[0]! * x + e[4]! * y + e[8]! * z + e[12]! - ox; P[c * 3 + 1] = wy; P[c * 3 + 2] = e[2]! * x + e[6]! * y + e[10]! * z + e[14]! - oz;
        low = Math.min(low, wy); high = Math.max(high, wy);
      }
      if (high > y0 + FLOOR_UP || low < y0 - FLOOR_DOWN) continue;
      const ax = P[3]! - P[0]!, ay = P[4]! - P[1]!, az = P[5]! - P[2]!, bx = P[6]! - P[0]!, by = P[7]! - P[1]!, bz = P[8]! - P[2]!;
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      if (ny < LEVEL * Math.hypot(nx, ny, nz) || ny < 1e-4) continue;
      out.push(...P);
      // (a lawn's no road)
      const v = ix ? ix.getX(t) : t;
      kinds.push(col && col.getY(v) > col.getX(v) * 1.15 ? VERGE : ASPHALT);
    }
  }
  return { pos: new Float32Array(out), index: null, triangles: kinds.length, ox, oz, what: t => kinds[t]! };
}

/** The small world's: every mesh in the scene drawn in the road material (roadLook.ts), found once. */
export function sceneStreets(scene: THREE.Object3D): StreetSource {
  let all: { m: THREE.Mesh; x0: number; x1: number; z0: number; z1: number }[] | null = null;
  const tiles = new Map<string, { src: object; pieces: () => Piece[] } | null>();
  const kinds: Record<number, number> = { [Surface.Asphalt]: ASPHALT, [Surface.Paving]: PAVING, [Surface.Sand]: VERGE, [Surface.Other]: VERGE, [Surface.Paint]: -1 };
  return (i, j) => {
    const key = tileKey(i, j), had = tiles.get(key);
    if (had !== undefined) return had;
    if (!all) {
      all = [];
      scene.traverse(o => {
        const m = o as THREE.Mesh, mat = m.material as THREE.Material | undefined;
        if (!m.isMesh || Array.isArray(mat) || mat?.userData.road === undefined) return;
        m.updateWorldMatrix(true, false);
        const e = m.matrixWorld.elements, g = m.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        const b = g.boundingBox!;
        // (they're only ever moved, not turned)
        all!.push({ m, x0: b.min.x + e[12]!, x1: b.max.x + e[12]!, z0: b.min.z + e[14]!, z1: b.max.z + e[14]! });
      });
    }
    const X = i * TILE, Z = j * TILE, mine = all.filter(a => a.x1 > X && a.x0 < X + TILE && a.z1 > Z && a.z0 < Z + TILE);
    const made = mine.length ? {
      src: {}, pieces: () => mine.map(({ m }): Piece => {
        const g = m.geometry, pos = g.getAttribute("position").array as Float32Array, index = g.index?.array ?? null, road = g.getAttribute("aRoad")?.array, fixed = (m.material as THREE.Material).userData.road as number;
        return { pos, index, triangles: (index ? index.length : pos.length / 3) / 3, ox: m.matrixWorld.elements[12]!, oz: m.matrixWorld.elements[14]!, what: road ? t => kinds[road[(index ? index[t * 3]! : t * 3) * 4]!] ?? VERGE : () => kinds[fixed] ?? VERGE };
      }),
    } : null;
    tiles.set(key, made);
    return made;
  };
}

/** squares along a tile's side, and one's size, m */
const N = 32, SQ = TILE / N;
/** put in this near a car, let go of beyond, m */
const IN = 34, OUT = 52;
/** tiles this near a car are sorted ready, m */
const AHEAD = 160;

/** a tile's triangles being sorted: which pass (counting, filling), and how far through it */
interface Sorting { src: object; pieces: Piece[]; pass: number; piece: number; at: number; count: Int32Array; fill: Int32Array | null; tri: Int32Array; kind: Uint8Array }

/** a tile's triangles, by square: each one's piece and its three corners, and what it is */
interface Tile { src: object; pieces: Piece[]; start: Int32Array; tri: Int32Array; what: Uint8Array }

export interface Top { y: number; ground: Ground }

export class RoadSkin {
  private readonly tiles = new Map<string, Tile>();
  private readonly squares = new Map<number, { bodies: Body[]; src: object; x: number; z: number }>();
  private readonly found: Top = { y: 0, ground: "tarmac" };
  readonly stats = { tiles: 0, squares: 0, triangles: 0, indexMs: 0, addMs: 0, addMaxMs: 0 };

  constructor(private readonly physics: SkinPhysics, private readonly streets: StreetSource) {}

  /**
   * A tile's triangles, sorted into squares: once, when it's first wanted (again if its streets are
   * built again), a slice at a time until `end` (performance.now: a big tile's fifty thousand triangles
   * would hold a frame up). Null: it has no streets, or isn't sorted yet (`known`).
   */
  private tile(i: number, j: number, end = 0): Tile | null {
    const s = this.streets(i, j), key = tileKey(i, j), had = this.tiles.get(key);
    if (!s) { if (had) this.tiles.delete(key); return null; }
    if (had?.src === s.src) return had;
    if (s.find && !s.find(end)) return null;
    let w = this.sorting.get(key);
    if (!w || w.src !== s.src) this.sorting.set(key, w = { src: s.src, pieces: s.pieces(), pass: 0, piece: 0, at: 0, count: new Int32Array(N * N + 1), fill: null, tri: new Int32Array(0), kind: new Uint8Array(0) });
    if (!this.sort(w, i * TILE, j * TILE, end)) return null;
    this.sorting.delete(key);
    const made: Tile = { src: w.src, pieces: w.pieces, start: w.count, tri: w.tri, what: w.kind };
    this.tiles.set(key, made);
    this.stats.tiles = this.tiles.size;
    return made;
  }
  private readonly sorting = new Map<string, Sorting>();

  /** a slice of the sorting (each triangle into the squares its box touches: counted, then filled); true once it's done */
  private sort(w: Sorting, X: number, Z: number, end: number): boolean {
    const t0 = performance.now(), lim = (v: number) => Math.min(N - 1, Math.max(0, Math.floor(v / SQ)));
    for (; w.pass < 2; w.pass++, w.piece = 0) {
      if (w.pass === 1 && !w.fill) {
        for (let q = 0; q < N * N; q++) w.count[q + 1]! += w.count[q]!;
        w.fill = w.count.slice(0, N * N); w.tri = new Int32Array(w.count[N * N]! * 4); w.kind = new Uint8Array(w.count[N * N]!);
      }
      for (; w.piece < w.pieces.length; w.piece++, w.at = 0) {
        const p = w.pieces[w.piece]!, P = p.pos, I = p.index, dx = p.ox - X, dz = p.oz - Z;
        for (; w.at < p.triangles; w.at++) {
          if ((w.at & 1023) === 1023 && performance.now() > end) { w.at++; this.one(w, p, P, I, w.at - 1, dx, dz, lim); this.stats.indexMs += performance.now() - t0; return false; }
          this.one(w, p, P, I, w.at, dx, dz, lim);
        }
      }
    }
    this.stats.indexMs += performance.now() - t0;
    return true;
  }

  private one(w: Sorting, p: Piece, P: Float32Array, I: ArrayLike<number> | null, t: number, dx: number, dz: number, lim: (v: number) => number): void {
    const what = p.what(t);
    if (what < 0) return;
    const va = I ? I[t * 3]! : t * 3, vb = I ? I[t * 3 + 1]! : t * 3 + 1, vc = I ? I[t * 3 + 2]! : t * 3 + 2, a = va * 3, b = vb * 3, c = vc * 3;
    const x0 = Math.min(P[a]!, P[b]!, P[c]!) + dx, x1 = Math.max(P[a]!, P[b]!, P[c]!) + dx, z0 = Math.min(P[a + 2]!, P[b + 2]!, P[c + 2]!) + dz, z1 = Math.max(P[a + 2]!, P[b + 2]!, P[c + 2]!) + dz;
    if (x1 < 0 || z1 < 0 || x0 > TILE || z0 > TILE) return;
    for (let v = lim(z0), v1 = lim(z1); v <= v1; v++) for (let u = lim(x0), u1 = lim(x1); u <= u1; u++) {
      const q = v * N + u;
      if (!w.fill) { w.count[q + 1]!++; continue; }
      const o = w.fill[q]!++;
      w.tri[o * 4] = w.piece; w.tri[o * 4 + 1] = va; w.tri[o * 4 + 2] = vb; w.tri[o * 4 + 3] = vc;
      w.kind[o] = what;
    }
  }

  /** Is the drawn street round (x, z) sorted (or is there none)? Until it is, `top` can't say. */
  known(x: number, z: number): boolean {
    const i = Math.floor(x / TILE), j = Math.floor(z / TILE), s = this.streets(i, j);
    return !s || this.tiles.get(tileKey(i, j))?.src === s.src;
  }

  /** Bring the squares in and out round the cars (`points`: near and moving), a couple a frame, the nearest first; the tiles about them sorted in what's left of `ms`. */
  update(points: readonly { x: number; z: number }[], most = 2, ms = 1.5): void {
    const end = performance.now() + ms;
    for (const p of points) for (let k = 0; k < 9; k++) {
      // (the tile it's on first, then those within reach of it)
      const a = k === 0 ? 0 : ((k + 3) % 9 % 3) - 1, b = k === 0 ? 0 : (Math.floor(((k + 3) % 9) / 3)) - 1;
      const i = Math.floor((p.x + a * AHEAD) / TILE), j = Math.floor((p.z + b * AHEAD) / TILE);
      if (!this.tile(i, j, end) && performance.now() > end) break;
    }
    const far = (x: number, z: number) => { let d = Infinity; for (const p of points) d = Math.min(d, Math.max(Math.abs(p.x - x), Math.abs(p.z - z)) - SQ / 2); return d; };
    for (const [k, s] of this.squares) {
      // (its tile built again: kept until the new one's sorted, so nothing drops through meanwhile)
      const now = this.streets(Math.floor(s.x / TILE), Math.floor(s.z / TILE));
      if (far(s.x, s.z) < OUT && now && (now.src === s.src || !this.known(s.x, s.z))) continue;
      for (const b of s.bodies) this.physics.remove(b);
      this.squares.delete(k);
    }
    for (let n = 0; n < most; n++) {
      let best = IN, at: [number, number] | null = null;
      for (const p of points) {
        const u = Math.floor(p.x / SQ), v = Math.floor(p.z / SQ);
        for (let b = v - 2; b <= v + 2; b++) for (let a = u - 2; a <= u + 2; a++) {
          if (this.squares.has(key(a, b))) continue;
          const x = (a + 0.5) * SQ, z = (b + 0.5) * SQ, d = Math.max(Math.abs(p.x - x), Math.abs(p.z - z)) - SQ / 2;
          if (d < best && this.known(x, z) && this.streets(Math.floor(x / TILE), Math.floor(z / TILE))) { best = d; at = [a, b]; }
        }
      }
      if (!at) break;
      this.put(at[0], at[1]);
    }
    this.stats.squares = this.squares.size;
  }

  /** Is the drawn street under (x, z) in the physics (or is there none there)? */
  ready(x: number, z: number): boolean {
    return this.squares.has(key(Math.floor(x / SQ), Math.floor(z / SQ))) || !this.streets(Math.floor(x / TILE), Math.floor(z / TILE));
  }

  private put(a: number, b: number): void {
    const x = (a + 0.5) * SQ, z = (b + 0.5) * SQ, i = Math.floor(x / TILE), j = Math.floor(z / TILE), t = this.tile(i, j);
    if (!t) return;
    const t0 = performance.now(), q = (b - j * N) * N + (a - i * N);
    const n = t.start[q + 1]! - t.start[q]!, out = new Float32Array(n * 9);
    for (let k = 0; k < n; k++) {
      const o = (t.start[q]! + k) * 4, p = t.pieces[t.tri[o]!]!;
      for (let c = 0; c < 3; c++) { const v = t.tri[o + 1 + c]! * 3; out[k * 9 + c * 3] = p.pos[v]! + p.ox; out[k * 9 + c * 3 + 1] = p.pos[v + 1]!; out[k * 9 + c * 3 + 2] = p.pos[v + 2]! + p.oz; }
    }
    const bodies = n ? [this.physics.addMesh(out, { friction: 0.8, layer: LAYER_ROAD, quick: true })] : [];
    this.squares.set(key(a, b), { bodies, src: t.src, x, z });
    this.stats.triangles = n;
    this.stats.addMs = performance.now() - t0;
    this.stats.addMaxMs = Math.max(this.stats.addMaxMs, this.stats.addMs);
  }

  /**
   * The top of the drawn street at (x, z), no higher than `below`, and what it is; null where there's
   * none (bare ground), or its tile isn't built. (The same object each time.)
   */
  top(x: number, z: number, below = Infinity): Top | null {
    const i = Math.floor(x / TILE), j = Math.floor(z / TILE), t = this.tile(i, j);
    if (!t) return null;
    const q = Math.min(N - 1, Math.floor((z - j * TILE) / SQ)) * N + Math.min(N - 1, Math.floor((x - i * TILE) / SQ));
    let best = -Infinity, kind = -1;
    for (let k = t.start[q]!; k < t.start[q + 1]!; k++) {
      const p = t.pieces[t.tri[k * 4]!]!, P = p.pos, lx = x - p.ox, lz = z - p.oz, a = t.tri[k * 4 + 1]! * 3, b = t.tri[k * 4 + 2]! * 3, c = t.tri[k * 4 + 3]! * 3;
      const ax = P[a]!, az = P[a + 2]!, bx = P[b]!, bz = P[b + 2]!, cx = P[c]!, cz = P[c + 2]!, d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((bz - cz) * (lx - cx) + (cx - bx) * (lz - cz)) / d, v = ((cz - az) * (lx - cx) + (ax - cx) * (lz - cz)) / d, w = 1 - u - v;
      if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
      const y = u * P[a + 1]! + v * P[b + 1]! + w * P[c + 1]!;
      if (y <= below && y > best) { best = y; kind = t.what[k]!; }
    }
    if (kind < 0) return null;
    this.found.y = best;
    this.found.ground = kind === ASPHALT ? "tarmac" : kind === VERGE ? "gravel" : "paving";
    return this.found;
  }

  dispose(): void {
    for (const s of this.squares.values()) for (const b of s.bodies) this.physics.remove(b);
    this.squares.clear();
    this.tiles.clear();
  }
}

const key = (a: number, b: number): number => (a + 65536) * 262144 + (b + 65536);

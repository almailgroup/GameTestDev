/**
 * Real-size Kuwait: the physics' ground, only round the player and the moving vehicles. Each near
 * tile's fine ground is split into 4 × 4 patches of 250 m (height fields of 129 × 129 samples, a
 * 1.95 m cell); a patch is put in within `add` of any of the points and taken out once it's `keep`
 * from all of them. The streets as they're drawn (the asphalt a few centimetres over the ground, the
 * kerbs, pavements, medians and islands) go in as small meshes close round the bodies. A tile's bridge decks (a mesh) and its stretch of the land border (an invisible
 * wall) come and go with its patches, and so do the buildings on each patch (their boxes as one
 * body, their odd shapes' triangles another), once the tile's drawn them.
 */
import { CELLS, FINE, type GroundGrid } from "./ground";
import { TILE, tileKey } from "./geo";
import { PATCH, patchKey, wantedPatches } from "./ring";

/** what this needs of the physics world (PhysicsWorld; the tests' mock) */
export interface PhysicsLike {
  addHeightField(heights: Float32Array, n: number, x0: number, z0: number, cell: number, o?: { friction?: number }): unknown;
  addMesh(tris: ArrayLike<number>, o?: { friction?: number }): unknown;
  addBoxes(boxes: { size: { x: number; y: number; z: number }; pos: { x: number; y: number; z: number }; yaw: number }[], o?: { friction?: number }): unknown;
  /** a mesh that's ground (pavements, kerbs), not something in the way (addMesh, if there's no telling them apart) */
  addGround?(tris: ArrayLike<number>, o?: { friction?: number }): unknown;
  remove(body: never): void;
}

/** a tile's fine ground and bridge decks, if they're there */
export interface FineSource {
  fine(i: number, j: number): GroundGrid | null;
  decks(i: number, j: number): Float32Array | null;
  /** its streets' surfaces (asphalt, verges, kerbs, pavements, medians, islands), square by square (streetSquares), once they're laid */
  streets?(i: number, j: number): (Float32Array | null)[] | null;
  /** its buildings' physics, patch by patch (patchSolids), if it's drawn them */
  solids?(i: number, j: number): PatchSolids | null;
}

/** a tile's buildings' solids split by the physics patch they're in (by their centres): 16 of them, row by row */
export type PatchSolids = ({ boxes: Float32Array; tris: Float32Array } | null)[];

/** split a tile's building solids (blocks.ts BlockSolids: boxes 7 numbers each, triangles 9) by patch */
export function patchSolids(i: number, j: number, boxes: Float32Array, tris: Float32Array): PatchSolids {
  const pb: number[][] = Array.from({ length: 16 }, () => []), pt: number[][] = Array.from({ length: 16 }, () => []);
  const at = (x: number, z: number) => Math.min(3, Math.max(0, Math.floor((z - j * TILE) / PATCH))) * 4 + Math.min(3, Math.max(0, Math.floor((x - i * TILE) / PATCH)));
  for (let k = 0; k + 6 < boxes.length; k += 7) { const a = pb[at(boxes[k]!, boxes[k + 2]!)]!; for (let q = 0; q < 7; q++) a.push(boxes[k + q]!); }
  for (let k = 0; k + 8 < tris.length; k += 9) {
    const a = pt[at((tris[k]! + tris[k + 3]! + tris[k + 6]!) / 3, (tris[k + 2]! + tris[k + 5]! + tris[k + 8]!) / 3)]!;
    for (let q = 0; q < 9; q++) a.push(tris[k + q]!);
  }
  return pb.map((b, q) => (b.length || pt[q]!.length ? { boxes: new Float32Array(b), tris: new Float32Array(pt[q]!) } : null));
}

/** the streets go in in squares this big, m (a small mesh at a time), near a body: in within, out beyond, m */
const STREET = TILE / 8, STREET_IN = 130, STREET_OUT = 210;

/** split a tile's street triangles (9 numbers each) by the square (STREET) their middles are in: 64 of them, row by row (null: none there) */
export function streetSquares(i: number, j: number, tris: Float32Array): (Float32Array | null)[] {
  const n = Math.floor(tris.length / 9), of = new Uint8Array(n), count = new Uint32Array(64);
  const at = (v: number) => Math.min(7, Math.max(0, Math.floor(v / STREET)));
  for (let t = 0, k = 0; t < n; t++, k += 9) {
    const q = at((tris[k + 2]! + tris[k + 5]! + tris[k + 8]!) / 3 - j * TILE) * 8 + at((tris[k]! + tris[k + 3]! + tris[k + 6]!) / 3 - i * TILE);
    of[t] = q;
    count[q]!++;
  }
  const out = Array.from(count, c => (c ? new Float32Array(c * 9) : null)), next = new Uint32Array(64);
  for (let t = 0; t < n; t++) { const q = of[t]!; out[q]!.set(tris.subarray(t * 9, t * 9 + 9), next[q]!); next[q]! += 9; }
  return out;
}

/** the streets in square (a, b) (null: none, or its tile's aren't laid) */
function streetsAt(src: FineSource, a: number, b: number): Float32Array | null {
  const i = Math.floor(a / 8), j = Math.floor(b / 8);
  return src.streets?.(i, j)?.[(b - j * 8) * 8 + (a - i * 8)] ?? null;
}

const PC = CELLS / 4;

export class PhysicsStream {
  readonly patches = new Map<string, { pi: number; pj: number; body: unknown; tile: string }>();
  private readonly deckBodies = new Map<string, { body: unknown; tris: Float32Array }>();
  private readonly wallBodies = new Map<string, unknown>();
  /** the streets, by square */
  private readonly streetBodies = new Map<string, { a: number; b: number; body: unknown; src: Float32Array }>();
  /** each patch's buildings (boxes as one body, triangles another) */
  private readonly blockBodies = new Map<string, { bodies: unknown[]; src: object }>();
  /** the land border, cut into short lengths, by tile */
  private readonly border = new Map<string, { x: number; z: number; len: number; yaw: number }[]>();
  readonly stats = { patches: 0, decks: 0, walls: 0, addMs: 0, maxAddMs: 0, blocks: 0, boxes: 0, blockMs: 0, maxBlockMs: 0, streets: 0, streetMs: 0, maxStreetMs: 0 };

  constructor(private readonly world: PhysicsLike, private readonly add = 600, private readonly keep = 760, borders: [number, number][][] = []) {
    for (const line of borders) for (let k = 0; k + 1 < line.length; k++) {
      const [ax, az] = line[k]!, [bx, bz] = line[k + 1]!, L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 80));
      for (let s = 0; s < n; s++) {
        const x0 = ax + ((bx - ax) * s) / n, z0 = az + ((bz - az) * s) / n, x1 = ax + ((bx - ax) * (s + 1)) / n, z1 = az + ((bz - az) * (s + 1)) / n;
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, key = tileKey(Math.floor(mx / TILE), Math.floor(mz / TILE));
        (this.border.get(key) ?? this.border.set(key, []).get(key)!).push({ x: mx, z: mz, len: L / n + 1, yaw: Math.atan2(x1 - x0, z1 - z0) });
      }
    }
  }

  /** are the buildings on (x, z)'s patch in the physics? */
  hasBlocks(x: number, z: number): boolean {
    return this.blockBodies.has(patchKey(Math.floor(x / PATCH), Math.floor(z / PATCH)));
  }

  /** are the streets round (x, z) in the physics (or none there, by `src`)? */
  hasStreets(x: number, z: number, src: FineSource): boolean {
    const a = Math.floor(x / STREET), b = Math.floor(z / STREET);
    return this.streetBodies.has(patchKey(a, b)) || !streetsAt(src, a, b);
  }

  /** is there solid ground under (x, z) in the physics? */
  solid(x: number, z: number): boolean {
    return this.patches.has(patchKey(Math.floor(x / PATCH), Math.floor(z / PATCH)));
  }

  /**
   * Bring the physics up to date: patches (and decks, walls) for `points`. `more()` says whether
   * there's time for another patch this frame (one always goes in).
   */
  update(points: readonly { x: number; z: number }[], src: FineSource, more: () => boolean): void {
    const want = wantedPatches(points, this.add, this.keep, new Set(this.patches.keys()));
    const keys = new Set(want.map(w => w.key));
    for (const [k, p] of this.patches) if (!keys.has(k)) { this.world.remove(p.body as never); this.patches.delete(k); }
    for (const [k, b] of this.blockBodies) {
      const p = this.patches.get(k), cur = p ? this.solidsOf(src, p) : null;
      if (!p || cur !== b.src) { for (const body of b.bodies) this.world.remove(body as never); this.blockBodies.delete(k); }
    }
    // nearest first, each patch's ground and then the buildings on it (one heavy thing a frame, more if there's time)
    let added = 0;
    for (const w of want) {
      if (!this.patches.has(w.key)) {
        if (added > 0 && !more()) break;
        const i = Math.floor(w.pi / 4), j = Math.floor(w.pj / 4), g = src.fine(i, j);
        if (!g) continue;
        const t0 = performance.now();
        this.patches.set(w.key, { pi: w.pi, pj: w.pj, body: this.patchBody(g, w.pi - i * 4, w.pj - j * 4), tile: tileKey(i, j) });
        const ms = performance.now() - t0;
        this.stats.addMs = ms;
        this.stats.maxAddMs = Math.max(this.stats.maxAddMs, ms);
        added++;
      }
      if (!src.solids || this.blockBodies.has(w.key)) continue;
      const sol = this.solidsOf(src, this.patches.get(w.key)!);
      if (!sol) continue;
      if (added > 0 && !more()) break;
      const t0 = performance.now(), bodies: unknown[] = [], B = sol.boxes;
      if (B.length) {
        const list: { size: { x: number; y: number; z: number }; pos: { x: number; y: number; z: number }; yaw: number }[] = new Array(B.length / 7);
        for (let q = 0, k = 0; q < B.length; q += 7, k++) list[k] = { size: { x: B[q + 3]! * 2, y: B[q + 4]! * 2, z: B[q + 5]! * 2 }, pos: { x: B[q]!, y: B[q + 1]!, z: B[q + 2]! }, yaw: B[q + 6]! };
        bodies.push(this.world.addBoxes(list, { friction: 0.6 }));
      }
      if (sol.tris.length >= 9) bodies.push(this.world.addMesh(sol.tris, { friction: 0.6 }));
      this.blockBodies.set(w.key, { bodies, src: sol });
      const ms = performance.now() - t0;
      this.stats.blockMs = ms;
      this.stats.maxBlockMs = Math.max(this.stats.maxBlockMs, ms);
      added++;
    }
    this.updateStreets(points, src, more);
    // the decks and walls of every tile that has a patch in
    const tiles = new Set<string>();
    for (const p of this.patches.values()) tiles.add(p.tile);
    for (const [k, d] of this.deckBodies) if (!tiles.has(k)) { this.world.remove(d.body as never); this.deckBodies.delete(k); }
    for (const [k, b] of this.wallBodies) if (!tiles.has(k)) { this.world.remove(b as never); this.wallBodies.delete(k); }
    for (const k of tiles) {
      const [i, j] = k.split("_").map(Number) as [number, number];
      const tris = src.decks(i, j), have = this.deckBodies.get(k);
      if (have && have.tris !== tris) { this.world.remove(have.body as never); this.deckBodies.delete(k); }
      if (tris && tris.length >= 9 && !this.deckBodies.has(k)) this.deckBodies.set(k, { body: this.world.addMesh(tris, { friction: 0.8 }), tris });
      const wall = this.border.get(k);
      if (wall && !this.wallBodies.has(k)) {
        this.wallBodies.set(k, this.world.addBoxes(wall.map(s => ({ size: { x: 2, y: 80, z: s.len }, pos: { x: s.x, y: 20, z: s.z }, yaw: s.yaw })), { friction: 0.2 }));
      }
    }
    this.stats.patches = this.patches.size;
    this.stats.decks = this.deckBodies.size;
    this.stats.walls = this.wallBodies.size;
    this.stats.blocks = this.blockBodies.size;
    this.stats.streets = this.streetBodies.size;
    let boxes = 0;
    for (const b of this.blockBodies.values()) boxes += (b.src as { boxes: Float32Array }).boxes.length / 7;
    this.stats.boxes = boxes;
  }

  /** the streets close round the bodies: the nearest square that's missing goes in (one a frame, more if there's time) */
  private updateStreets(points: readonly { x: number; z: number }[], src: FineSource, more: () => boolean): void {
    if (!src.streets) return;
    const off = (a: number, b: number) => {
      let d = Infinity;
      for (const p of points) d = Math.min(d, Math.hypot(Math.max(a * STREET - p.x, 0, p.x - (a + 1) * STREET), Math.max(b * STREET - p.z, 0, p.z - (b + 1) * STREET)));
      return d;
    };
    for (const [k, s] of this.streetBodies) if (off(s.a, s.b) > STREET_OUT || streetsAt(src, s.a, s.b) !== s.src) { this.world.remove(s.body as never); this.streetBodies.delete(k); }
    const want = new Map<string, { a: number; b: number; d: number; tris: Float32Array }>();
    for (const p of points) {
      for (let b = Math.floor((p.z - STREET_IN) / STREET); b <= Math.floor((p.z + STREET_IN) / STREET); b++) for (let a = Math.floor((p.x - STREET_IN) / STREET); a <= Math.floor((p.x + STREET_IN) / STREET); a++) {
        const k = patchKey(a, b);
        if (this.streetBodies.has(k) || want.has(k)) continue;
        const d = off(a, b), tris = d <= STREET_IN ? streetsAt(src, a, b) : null;
        if (tris) want.set(k, { a, b, d, tris });
      }
    }
    let n = 0;
    for (const [k, w] of [...want].sort((p, q) => p[1].d - q[1].d)) {
      if (n++ > 0 && !more()) break;
      const t0 = performance.now();
      this.streetBodies.set(k, { a: w.a, b: w.b, body: (this.world.addGround ?? this.world.addMesh).call(this.world, w.tris, { friction: 0.8 }), src: w.tris });
      const ms = performance.now() - t0;
      this.stats.streetMs = ms;
      this.stats.maxStreetMs = Math.max(this.stats.maxStreetMs, ms);
    }
  }

  /** the buildings' solids on a patch (null: none, or its tile hasn't drawn them) */
  private solidsOf(src: FineSource, p: { pi: number; pj: number }): { boxes: Float32Array; tris: Float32Array } | null {
    const i = Math.floor(p.pi / 4), j = Math.floor(p.pj / 4);
    return src.solids?.(i, j)?.[(p.pj - j * 4) * 4 + (p.pi - i * 4)] ?? null;
  }

  /** one patch's height field, from its tile's fine ground */
  private patchBody(g: GroundGrid, lp: number, lq: number): unknown {
    const n = PC + 1, W = g.cells + 1 + 2 * g.apron, h = new Float32Array(n * n);
    for (let b = 0; b < n; b++) {
      const row = (lq * PC + b + g.apron) * W + lp * PC + g.apron;
      h.set(g.heights.subarray(row, row + n), b * n);
    }
    return this.world.addHeightField(h, n, g.i * TILE + lp * PC * FINE, g.j * TILE + lq * PC * FINE, FINE, { friction: 0.8 });
  }

  /** take everything out */
  clear(): void {
    for (const p of this.patches.values()) this.world.remove(p.body as never);
    for (const r of this.streetBodies.values()) this.world.remove(r.body as never);
    this.streetBodies.clear();
    for (const d of this.deckBodies.values()) this.world.remove(d.body as never);
    for (const b of this.wallBodies.values()) this.world.remove(b as never);
    for (const b of this.blockBodies.values()) for (const body of b.bodies) this.world.remove(body as never);
    this.patches.clear(); this.deckBodies.clear(); this.wallBodies.clear(); this.blockBodies.clear();
  }
}

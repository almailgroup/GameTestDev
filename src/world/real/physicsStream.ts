/**
 * Real-size Kuwait: the physics' ground, only round the player and the moving vehicles. Each near
 * tile's fine ground is split into 4 × 4 patches of 250 m (height fields of 129 × 129 samples, a
 * 1.95 m cell); a patch is put in within `add` of any of the points and taken out once it's `keep`
 * from all of them. The streets as they're drawn (the asphalt a few centimetres over the ground, the
 * kerbs, pavements, medians and islands) go in as small meshes close round the bodies. A tile's bridge decks (a mesh) and its stretch of the land border (an invisible
 * wall) come and go with its patches, and so do the buildings on each patch (their boxes in a few
 * bodies, their odd shapes' triangles in another), once the tile's drawn them.
 */
import { CELLS, FINE, type GroundGrid } from "./ground";
import { TILE, tileKey } from "./geo";
import { PATCH, patchKey, wantedPatches, type PatchWant } from "./ring";

/** what this needs of the physics world (PhysicsWorld; the tests' mock) */
export interface PhysicsLike {
  addHeightField(heights: Float32Array, n: number, x0: number, z0: number, cell: number, o?: { friction?: number }): unknown;
  addMesh(tris: ArrayLike<number>, o?: { friction?: number; quick?: boolean }): unknown;
  addBoxes(boxes: { size: { x: number; y: number; z: number }; pos: { x: number; y: number; z: number }; yaw: number }[], o?: { friction?: number }): unknown;
  /** a mesh that's ground (pavements, kerbs), not something in the way (addMesh, if there's no telling them apart) */
  addGround?(tris: ArrayLike<number>, o?: { friction?: number; quick?: boolean }): unknown;
  remove(body: never): void;
  /** the physics itself, when this one tells somebody of each solid that comes and goes (the people's map: crowd/footmap.ts); and bodies put in by it to take others' places */
  quiet?: PhysicsLike;
  swap?(from: readonly unknown[], to: readonly unknown[]): void;
}

/** a tile's fine ground and bridge decks, if they're there */
export interface FineSource {
  fine(i: number, j: number): GroundGrid | null;
  decks(i: number, j: number): Float32Array | null;
  /** its streets' surfaces (asphalt, verges, kerbs, pavements, medians, islands), square by square (streetSquares), once they're laid */
  streets?(i: number, j: number): (Float32Array | null)[] | null;
  /** its buildings' physics, patch by patch (patchSolids), if it's drawn them */
  solids?(i: number, j: number): PatchSolids | null;
  /** the buildings (1 + their place in the tile) whose solids are left out: they're opened (../interiors), their own in their place */
  opened?(i: number, j: number): ReadonlySet<number> | null;
}

/** a tile's buildings' solids split by the physics patch they're in (by their centres): 16 of them, row by row; whose each box and triangle is (blocks/draw.ts `boxOf`), if it's anybody's */
export type PatchSolids = ({ boxes: Float32Array; tris: Float32Array; boxOf?: Uint16Array; triOf?: Uint16Array } | null)[];

/** split a tile's building solids (blocks.ts BlockSolids: boxes 7 numbers each, triangles 9) by patch */
export function patchSolids(i: number, j: number, boxes: Float32Array, tris: Float32Array, boxOf?: Uint16Array, triOf?: Uint16Array): PatchSolids {
  const bo: number[][] = Array.from({ length: 16 }, () => []), to: number[][] = Array.from({ length: 16 }, () => []);
  const pb: number[][] = Array.from({ length: 16 }, () => []), pt: number[][] = Array.from({ length: 16 }, () => []);
  const at = (x: number, z: number) => Math.min(3, Math.max(0, Math.floor((z - j * TILE) / PATCH))) * 4 + Math.min(3, Math.max(0, Math.floor((x - i * TILE) / PATCH)));
  for (let k = 0; k + 6 < boxes.length; k += 7) { const n = at(boxes[k]!, boxes[k + 2]!), a = pb[n]!; for (let q = 0; q < 7; q++) a.push(boxes[k + q]!); bo[n]!.push(boxOf?.[k / 7] ?? 0); }
  for (let k = 0; k + 8 < tris.length; k += 9) {
    const n = at((tris[k]! + tris[k + 3]! + tris[k + 6]!) / 3, (tris[k + 2]! + tris[k + 5]! + tris[k + 8]!) / 3), a = pt[n]!;
    for (let q = 0; q < 9; q++) a.push(tris[k + q]!);
    to[n]!.push(triOf?.[k / 9] ?? 0);
  }
  return pb.map((b, q) => (b.length || pt[q]!.length ? { boxes: new Float32Array(b), tris: new Float32Array(pt[q]!), boxOf: new Uint16Array(bo[q]!), triOf: new Uint16Array(to[q]!) } : null));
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

/** a square's key (a number: they're looked up by the hundred every frame) */
const squareKey = (a: number, b: number): number => (a + 8192) * 16384 + b + 8192;

/** the streets in square (a, b) (null: none, or its tile's aren't laid) */
function streetsAt(src: FineSource, a: number, b: number): Float32Array | null {
  const i = Math.floor(a / 8), j = Math.floor(b / 8);
  return src.streets?.(i, j)?.[(b - j * 8) * 8 + (a - i * 8)] ?? null;
}

/** how far square (a, b) is from the nearest of the points, m */
function offSquare(points: readonly { x: number; z: number }[], a: number, b: number): number {
  let d = Infinity;
  for (const p of points) {
    const dx = Math.max(a * STREET - p.x, 0, p.x - (a + 1) * STREET), dz = Math.max(b * STREET - p.z, 0, p.z - (b + 1) * STREET);
    d = Math.min(d, Math.sqrt(dx * dx + dz * dz));
  }
  return d;
}

const PC = CELLS / 4;
/** into how many bodies a patch's buildings' boxes go; the one their odd shapes' triangles are in */
const GROUPS = 12, TRIS = -1;

export class PhysicsStream {
  readonly patches = new Map<string, { pi: number; pj: number; body: unknown; tile: string }>();
  private readonly deckBodies = new Map<string, { body: unknown; tris: Float32Array }>();
  private readonly wallBodies = new Map<string, unknown>();
  /** the streets, by square */
  private readonly streetBodies = new Map<number, { a: number; b: number; body: unknown; src: Float32Array }>();
  /** each patch's buildings (their boxes in a few bodies, their triangles in the last) */
  private readonly blockBodies = new Map<string, { bodies: unknown[]; src: object; out: string }>();
  /** the land border, cut into short lengths, by tile */
  private readonly border = new Map<string, { x: number; z: number; len: number; yaw: number }[]>();
  /** the patches wanted, nearest first, and where the points were when that was worked out (x, z, x, z …) */
  private want: PatchWant[] = [];
  private readonly wantAt: number[] = [];
  /** the tiles that have a patch in (worked out again when `changed`) */
  private readonly tiles = new Map<string, { i: number; j: number }>();
  private changed = false;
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
    return this.streetBodies.has(squareKey(a, b)) || !streetsAt(src, a, b);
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
    if (this.moved(points)) {
      this.want = wantedPatches(points, this.add, this.keep, new Set(this.patches.keys()));
      const keys = new Set(this.want.map(w => w.key));
      for (const [k, p] of this.patches) if (!keys.has(k)) { this.world.remove(p.body as never); this.patches.delete(k); this.changed = true; }
    }
    for (const [k, b] of this.blockBodies) {
      const p = this.patches.get(k), cur = p ? this.solidsOf(src, p) : null;
      if (!p || cur !== b.src) { for (const body of b.bodies) if (body) this.world.remove(body as never); this.blockBodies.delete(k); this.changed = true; }
    }
    // nearest first, each patch's ground and then the buildings on it (one heavy thing a frame, more if there's time)
    let added = 0;
    for (const w of this.want) {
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
        this.changed = true;
      }
      if (!src.solids || this.blockBodies.has(w.key)) continue;
      const sol = this.solidsOf(src, this.patches.get(w.key)!);
      if (!sol) continue;
      if (added > 0 && !more()) break;
      const t0 = performance.now(), out = this.outOf(src, this.patches.get(w.key)!, sol);
      this.blockBodies.set(w.key, { bodies: this.bodiesOf(sol, out.set), src: sol, out: out.key });
      const ms = performance.now() - t0;
      this.stats.blockMs = ms;
      this.stats.maxBlockMs = Math.max(this.stats.maxBlockMs, ms);
      added++;
      this.changed = true;
    }
    this.updateStreets(points, src, more, added > 0);
    // the decks and walls of every tile that has a patch in
    const tiles = this.tiles;
    if (this.changed) {
      tiles.clear();
      for (const p of this.patches.values()) if (!tiles.has(p.tile)) tiles.set(p.tile, { i: Math.floor(p.pi / 4), j: Math.floor(p.pj / 4) });
      for (const [k, d] of this.deckBodies) if (!tiles.has(k)) { this.world.remove(d.body as never); this.deckBodies.delete(k); }
      for (const [k, b] of this.wallBodies) if (!tiles.has(k)) { this.world.remove(b as never); this.wallBodies.delete(k); }
    }
    // (a whole tile's bridges are some milliseconds: one tile's a frame, the nearest first, more if there's time)
    let laid = 0;
    for (const [k, { i, j }] of tiles) {
      const tris = src.decks(i, j), have = this.deckBodies.get(k);
      // (one that's changed stays till the new one goes in)
      if (tris !== (have?.tris ?? null) && (!tris || !laid++ || more())) {
        if (have) { this.world.remove(have.body as never); this.deckBodies.delete(k); }
        if (tris && tris.length >= 9) this.deckBodies.set(k, { body: this.world.addMesh(tris, { friction: 0.8, quick: true }), tris });
      }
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
    if (!this.changed) return;
    this.changed = false;
    let boxes = 0;
    for (const b of this.blockBodies.values()) boxes += (b.src as { boxes: Float32Array }).boxes.length / 7;
    this.stats.boxes = boxes;
  }

  /** has any of the points moved (a little counts for nothing at these distances), or is there one more or less, since the patches wanted were worked out? */
  private moved(points: readonly { x: number; z: number }[]): boolean {
    const at = this.wantAt;
    let same = at.length === points.length * 2;
    for (let k = 0; same && k < points.length; k++) same = Math.abs(points[k]!.x - at[k * 2]!) < 8 && Math.abs(points[k]!.z - at[k * 2 + 1]!) < 8;
    if (same) return false;
    at.length = 0;
    for (const p of points) at.push(p.x, p.z);
    return true;
  }

  /** the streets close round the bodies: the nearest square that's missing goes in (one a frame, more if there's time; `busy`: something else has this frame, so only one that's right here) */
  private updateStreets(points: readonly { x: number; z: number }[], src: FineSource, more: () => boolean, busy: boolean): void {
    if (!src.streets) return;
    for (const [k, s] of this.streetBodies) if (offSquare(points, s.a, s.b) > STREET_OUT || streetsAt(src, s.a, s.b) !== s.src) { this.world.remove(s.body as never); this.streetBodies.delete(k); }
    for (let n = 0; ; n++) {
      let wa = 0, wb = 0, wd = Infinity, tris: Float32Array | null = null;
      for (const p of points) {
        for (let b = Math.floor((p.z - STREET_IN) / STREET); b <= Math.floor((p.z + STREET_IN) / STREET); b++) for (let a = Math.floor((p.x - STREET_IN) / STREET); a <= Math.floor((p.x + STREET_IN) / STREET); a++) {
          if (this.streetBodies.has(squareKey(a, b))) continue;
          const d = offSquare(points, a, b), t = d <= STREET_IN && d < wd ? streetsAt(src, a, b) : null;
          if (t) { wa = a; wb = b; wd = d; tris = t; }
        }
      }
      if (!tris || ((n > 0 || (busy && wd > 12)) && !more())) return;
      const t0 = performance.now();
      this.streetBodies.set(squareKey(wa, wb), { a: wa, b: wb, body: (this.world.addGround ?? this.world.addMesh).call(this.world, tris, { friction: 0.8, quick: true }), src: tris });
      const ms = performance.now() - t0;
      this.stats.streetMs = ms;
      this.stats.maxStreetMs = Math.max(this.stats.maxStreetMs, ms);
    }
  }

  /**
   * The patch at (x, z) and those round it (within `r` m) put right at once, if a building on them has been
   * opened or shut: the new bodies go in before the old ones go out, so there's never a step without them.
   */
  refresh(src: FineSource, x: number, z: number, r: number): void {
    for (let pj = Math.floor((z - r) / PATCH); pj <= Math.floor((z + r) / PATCH); pj++) for (let pi = Math.floor((x - r) / PATCH); pi <= Math.floor((x + r) / PATCH); pi++) {
      const k = patchKey(pi, pj), b = this.blockBodies.get(k), p = this.patches.get(k);
      if (!b || !p) continue;
      const sol = this.solidsOf(src, p);
      if (!sol || sol !== b.src) continue;
      const out = this.outOf(src, p, sol);
      if (out.key === b.out) continue;
      // (only the bodies that the buildings opened or shut are in are made again)
      const was = new Set(b.out.split(",")), now = new Set(out.key.split(",")), n = b.bodies.length - 1, only = new Set<number>();
      for (const id of [...was, ...now]) if (id && was.has(id) !== now.has(id)) { only.add(Number(id) % n); if (sol.triOf?.includes(Number(id))) only.add(TRIS); }
      // (whoever keeps count of what's solid isn't told: seen from the street nothing's changed)
      const W = this.world, made = this.bodiesOf(sol, out.set, W.quiet ?? W, only), bodies = [...b.bodies];
      for (const g of only) {
        const at = g === TRIS ? n : g, from = b.bodies[at] ? [b.bodies[at]] : [];
        // (nothing left in that one: a crumb far under the ground stands for it, and for what the count had there)
        const to = [made[at] ?? (W.quiet ?? W).addBoxes([{ size: { x: 0.02, y: 0.02, z: 0.02 }, pos: { x: (p.pi + 0.5) * PATCH, y: -80, z: (p.pj + 0.5) * PATCH }, yaw: 0 }], { friction: 0.6 })];
        if (W.swap) W.swap(from, to); else for (const body of from) W.remove(body as never);
        bodies[at] = to[0]!;
      }
      this.blockBodies.set(k, { bodies, src: sol, out: out.key });
    }
  }

  /** which of a patch's buildings are opened (left out of its bodies) */
  private outOf(src: FineSource, p: { pi: number; pj: number }, sol: NonNullable<PatchSolids[number]>): { set: ReadonlySet<number> | null; key: string } {
    const set = src.opened?.(Math.floor(p.pi / 4), Math.floor(p.pj / 4)) ?? null;
    if (!set?.size) return { set: null, key: "" };
    const here: number[] = [];
    for (const id of set) if (sol.boxOf?.includes(id) || sol.triOf?.includes(id)) here.push(id);
    return here.length ? { set, key: here.sort((a, b) => a - b).join() } : { set: null, key: "" };
  }

  /** a patch's buildings as bodies: their boxes in a few (each building's in the one its number says, so that opening one makes only that one again), their odd shapes' triangles another; null where there's nothing. `only`: those alone */
  private bodiesOf(sol: NonNullable<PatchSolids[number]>, out: ReadonlySet<number> | null, world: PhysicsLike = this.world, only?: ReadonlySet<number>): unknown[] {
    const B = sol.boxes, many = B.length > 7 * 60 && !!sol.boxOf, n = many ? GROUPS : 1, lists: { size: { x: number; y: number; z: number }; pos: { x: number; y: number; z: number }; yaw: number }[][] = Array.from({ length: n }, () => []);
    for (let q = 0, k = 0; q < B.length; q += 7, k++) {
      const id = sol.boxOf?.[k] ?? 0, g = id % n;
      if ((out && id && out.has(id)) || (only && !only.has(g))) continue;
      lists[g]!.push({ size: { x: B[q + 3]! * 2, y: B[q + 4]! * 2, z: B[q + 5]! * 2 }, pos: { x: B[q]!, y: B[q + 1]!, z: B[q + 2]! }, yaw: B[q + 6]! });
    }
    const bodies: unknown[] = lists.map(l => (l.length ? world.addBoxes(l, { friction: 0.6 }) : null));
    if (only && !only.has(TRIS)) { bodies.push(null); return bodies; }
    let T = sol.tris;
    if (out && sol.triOf?.some(id => id && out.has(id))) { const t: number[] = []; for (let k = 0; k < sol.triOf.length; k++) if (!sol.triOf[k] || !out.has(sol.triOf[k]!)) for (let q = 0; q < 9; q++) t.push(T[k * 9 + q]!); T = new Float32Array(t); }
    bodies.push(T.length >= 9 ? world.addMesh(T, { friction: 0.6, quick: true }) : null);
    return bodies;
  }

  /** the buildings' solids on a patch (null: none, or its tile hasn't drawn them) */
  private solidsOf(src: FineSource, p: { pi: number; pj: number }): PatchSolids[number] {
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
    for (const b of this.blockBodies.values()) for (const body of b.bodies) if (body) this.world.remove(body as never);
    this.want = []; this.wantAt.length = 0; this.tiles.clear(); this.patches.clear(); this.deckBodies.clear(); this.wallBodies.clear(); this.blockBodies.clear();
  }
}

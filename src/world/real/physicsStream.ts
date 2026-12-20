/**
 * Real-size Kuwait: the physics' ground, only round the player and the moving vehicles. Each near
 * tile's fine ground is split into 4 × 4 patches of 250 m (height fields of 129 × 129 samples, a
 * 1.95 m cell); a patch is put in within `add` of any of the points and taken out once it's `keep`
 * from all of them. A tile's bridge decks (a mesh) and its stretch of the land border (an invisible
 * wall) come and go with its patches.
 */
import { CELLS, FINE, type GroundGrid } from "./ground";
import { TILE, tileKey } from "./geo";
import { PATCH, patchKey, wantedPatches } from "./ring";

/** what this needs of the physics world (PhysicsWorld; the tests' mock) */
export interface PhysicsLike {
  addHeightField(heights: Float32Array, n: number, x0: number, z0: number, cell: number, o?: { friction?: number }): unknown;
  addMesh(tris: ArrayLike<number>, o?: { friction?: number }): unknown;
  addBoxes(boxes: { size: { x: number; y: number; z: number }; pos: { x: number; y: number; z: number }; yaw: number }[], o?: { friction?: number }): unknown;
  remove(body: never): void;
}

/** a tile's fine ground and bridge decks, if they're there */
export interface FineSource {
  fine(i: number, j: number): GroundGrid | null;
  decks(i: number, j: number): Float32Array | null;
}

const PC = CELLS / 4;

export class PhysicsStream {
  readonly patches = new Map<string, { pi: number; pj: number; body: unknown; tile: string }>();
  private readonly deckBodies = new Map<string, { body: unknown; tris: Float32Array }>();
  private readonly wallBodies = new Map<string, unknown>();
  /** the land border, cut into short lengths, by tile */
  private readonly border = new Map<string, { x: number; z: number; len: number; yaw: number }[]>();
  readonly stats = { patches: 0, decks: 0, walls: 0, addMs: 0, maxAddMs: 0 };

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
    let added = 0;
    for (const w of want) {
      if (this.patches.has(w.key)) continue;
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
    for (const d of this.deckBodies.values()) this.world.remove(d.body as never);
    for (const b of this.wallBodies.values()) this.world.remove(b as never);
    this.patches.clear(); this.deckBodies.clear(); this.wallBodies.clear();
  }
}

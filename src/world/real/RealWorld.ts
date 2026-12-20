/**
 * Real-size Kuwait, streamed: only the 1 km tiles round the player are built.
 *
 * - Near tiles (within `rings.near` of the focus: the player, or the car they drive, or the hover
 *   camera) get their fine ground (a 1.95 m grid, worked out in a worker: ground.ts) drawn in 16
 *   chunks whose detail follows the camera's distance, and every street (`buildStreets(tile, env, 0)`).
 * - Far tiles, out to the haze, get a coarse ground (31 m) and the asphalt only (lod 1).
 * - Tiles change level with some give either way (ring.ts), the nearest first; a tile's new level is
 *   built before its old one goes, so nothing goes missing while it changes.
 * - The work on this thread (geometry, streets) is spread over frames in a time budget; the ground's
 *   sampling runs in workers.
 * - The physics' ground (physicsStream.ts) is kept round the player and every moving vehicle.
 * - The sea: the game's water, one surface following the camera, told the sea floor's depth round
 *   the focus (a 256² texture over 8 × 8 tiles) for its colour and its surf.
 */
import * as THREE from "three";
import { TILE, tileKey, tileOf } from "./geo";
import { CELLS, FINE, SEA, coarsen, gridCoast, gridHeight, packTile, type GroundGrid, type PackedInput, type PackedTile } from "./ground";
import { InlineBuilder, WorkerBuilder, type BareSpec, type GroundBuilder } from "./builder";
import { RINGS, tileDistance, wantedTiles, type Level, type Rings } from "./ring";
import { CHUNKS, chunkGeometry, chunkRange, gridGeometry, terrainMaterial, triangles } from "./terrainMesh";
import { PhysicsStream, type PhysicsLike } from "./physicsStream";
import { Decks } from "./decks";
import { buildStreets, streetCorridors, type StreetBuild, type StreetEnv } from "./streets";
import { loadIndex, loadOverview, loadTile, TerrainGrid, type RealOverview } from "./tiles";
import { makeFixture } from "./fixture";
import { makeWater } from "../kuwait/water";
import type { RealIndex, RealTile } from "./types";

/** where the world comes from: the real tiles, or the made-up ones */
export interface RealSource {
  index: RealIndex;
  grid: TerrainGrid;
  overview: RealOverview | null;
  loadTile(i: number, j: number): Promise<RealTile | null>;
  bare: BareSpec;
  fixture: boolean;
}

/** The real tiles (null if they aren't there), or the made-up world. */
export async function loadRealSource(fixture: boolean): Promise<RealSource | null> {
  if (fixture) {
    const f = makeFixture();
    return { index: f.index, grid: f.grid, overview: f.overview, loadTile: async (i, j) => f.tiles.get(tileKey(i, j)) ?? null, bare: { kind: "fixture" }, fixture: true };
  }
  const index = await loadIndex();
  if (!index) return null;
  const [grid, overview] = await Promise.all([TerrainGrid.load(index), loadOverview()]);
  return { index, grid, overview, loadTile: (i, j) => loadTile(i, j), bare: { kind: "grid", terrain: index.terrain, heights: grid.heights }, fixture: false };
}

export interface RealWorldOptions {
  scene: THREE.Scene;
  physics: PhysicsLike;
  /** null: no textures, no sea (the tests) */
  renderer: THREE.WebGLRenderer | null;
  mobile: boolean;
  source: RealSource;
  /** where the ground's worked out (default: workers in a browser, here otherwise) */
  builder?: GroundBuilder;
  rings?: Rings;
  /** this thread's time for the world each frame, ms */
  budget?: number;
  /** the physics' ground round the player and the vehicles: put in within, taken out beyond, m */
  physicsAdd?: number;
  physicsKeep?: number;
  /** the street builder (streets.ts; the tests may give their own) */
  streets?: { corridors: typeof streetCorridors; build: typeof buildStreets };
}

/** a near tile's chunk: its mesh at the detail it has, and the detail it wants */
interface Chunk { ci: number; cj: number; mesh: THREE.Mesh | null; step: number; want: number; box: THREE.Box3 }

interface Near { grid: GroundGrid; chunks: Chunk[]; streets: StreetBuild | null; decks: Decks | null; ready: boolean }
interface Far { grid: GroundGrid; mesh: THREE.Mesh; streets: StreetBuild | null }

interface Slot {
  i: number; j: number; key: string;
  /** the level wanted (null: not wanted, about to go) */
  level: Level | null;
  dist: number;
  near: Near | null;
  far: Far | null;
  /** a fine grid back from the worker, not yet made into meshes */
  fineGrid: GroundGrid | null;
  coarseGrid: GroundGrid | null;
  pendingFine: boolean;
  pendingCoarse: boolean;
}

/** the steps (in fine cells) of a near chunk's levels of detail, and how far (m) each reaches */
const STEPS = [1, 2, 4, 8, 16];
const REACH = { desktop: [160, 380, 760, 1500], phone: [100, 240, 480, 950] };

export interface RealStats {
  near: number; far: number; chunks: number; triangles: number;
  /** ms: the worker's last and slowest fine tile, this thread's slowest task and frame */
  workerMs: number; workerMaxMs: number; taskMaxMs: number; frameMs: number; frameMaxMs: number;
  streetsMs: number; streetsMaxMs: number;
  pending: number; fetching: number; tilesData: number;
  patches: number; memoryMB: number;
}

export class RealWorld {
  readonly group = new THREE.Group();
  readonly stats: RealStats = { near: 0, far: 0, chunks: 0, triangles: 0, workerMs: 0, workerMaxMs: 0, taskMaxMs: 0, frameMs: 0, frameMaxMs: 0, streetsMs: 0, streetsMaxMs: 0, pending: 0, fetching: 0, tilesData: 0, patches: 0, memoryMB: 0 };
  readonly physics: PhysicsStream;
  readonly index: RealIndex;
  readonly overview: RealOverview | null;
  private readonly slots = new Map<string, Slot>();
  private readonly data = new Map<string, RealTile | null>();
  /** each tile's corridors and coast, packed for the workers (made once a tile) */
  private readonly packed = new Map<string, PackedTile>();
  private packedThisFrame = 0;
  private readonly fetching = new Set<string>();
  private readonly listed = new Set<string>();
  private readonly flags = new Map<string, 0 | 1 | 2>();
  private readonly density = new Map<string, number>();
  private readonly builder: GroundBuilder;
  private readonly rings: Rings;
  private readonly reach: number[];
  private readonly budget: number;
  private readonly material: THREE.Material;
  private readonly time = { value: 0 };
  private readonly streets: { corridors: typeof streetCorridors; build: typeof buildStreets };
  private readonly env: StreetEnv;
  private readonly waiters: { x: number; z: number; resolve: () => void }[] = [];
  private readonly sea: RealSea | null;
  private lastFocus = new THREE.Vector2(Infinity, Infinity);
  private frameMaxAt = 0;
  private disposed = false;

  constructor(private readonly o: RealWorldOptions) {
    const src = o.source;
    this.index = src.index;
    this.overview = src.overview;
    for (const [i, j] of src.index.tiles) this.listed.add(tileKey(i, j));
    for (const [i, j, g] of src.index.ground) this.flags.set(tileKey(i, j), g);
    for (const [i, j, , roads] of src.index.tiles) this.density.set(tileKey(i, j), roads);
    this.rings = o.rings ?? (o.mobile ? RINGS.phone : RINGS.desktop);
    this.reach = o.mobile ? REACH.phone : REACH.desktop;
    this.budget = o.budget ?? (o.mobile ? 3 : 4);
    this.streets = o.streets ?? { corridors: streetCorridors, build: buildStreets };
    this.env = { ground: (x, z) => src.grid.heightAt(x, z), mobile: o.mobile };
    const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 2 : 2;
    this.builder = o.builder ?? (typeof Worker !== "undefined" ? new WorkerBuilder(src.bare, cores >= 4 ? 2 : 1) : new InlineBuilder((x, z) => src.grid.heightAt(x, z)));
    this.material = terrainMaterial(o.renderer, this.time);
    this.physics = new PhysicsStream(o.physics, o.physicsAdd ?? 600, o.physicsKeep ?? 760, src.index.borders);
    this.group.name = "real kuwait";
    o.scene.add(this.group);
    this.sea = o.renderer ? new RealSea(this) : null;
    if (this.sea) this.group.add(this.sea.mesh);
  }

  // ---- asking about the ground -------------------------------------------------------------------

  /** the tile's ground flag: 0 sea, 1 land, 2 coast, −1 not in the index (abroad, or the open sea) */
  flagAt(i: number, j: number): number { return this.flags.get(tileKey(i, j)) ?? -1; }

  /** the finest grid there is for a tile */
  private gridOf(i: number, j: number): GroundGrid | null {
    const s = this.slots.get(tileKey(i, j));
    return s?.near?.grid ?? s?.fineGrid ?? s?.far?.grid ?? s?.coarseGrid ?? null;
  }

  /** the ground's height at (x, z) (no bridge decks: see floorAt) */
  heightAt(x: number, z: number): number {
    const [i, j] = tileOf(x, z), g = this.gridOf(i, j);
    if (g) return gridHeight(g, x, z);
    const b = this.o.source.grid.heightAt(x, z), f = this.flagAt(i, j);
    return f === 0 ? Math.min(b, -1.5) : f === 1 ? Math.max(b, 0.4) : b;
  }

  /** the top of what's underfoot at (x, z): the ground or a bridge deck, the highest no higher than `fromY` (any, if not given) */
  floorAt(x: number, z: number, fromY = Infinity): number {
    const h = this.heightAt(x, z);
    const [i, j] = tileOf(x, z), d = this.slots.get(tileKey(i, j))?.near?.decks;
    const top = d ? d.top(x, z, fromY + 0.3) : null;
    return top !== null && top > h ? top : h;
  }

  /** the ground's slope at (x, z), as an upward normal */
  normalAt(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    const e = 2 * FINE;
    return out.set(this.heightAt(x - e, z) - this.heightAt(x + e, z), 2 * e, this.heightAt(x, z - e) - this.heightAt(x, z + e)).normalize();
  }

  /** how far (x, z) is from the coast, m (+ on land, − at sea; ±150 means at least that) */
  coastAt(x: number, z: number): number {
    const [i, j] = tileOf(x, z), g = this.gridOf(i, j);
    if (g) return gridCoast(g, x, z);
    const f = this.flagAt(i, j);
    return f === 1 ? 150 : f === 0 ? -150 : this.o.source.grid.heightAt(x, z) > SEA ? 150 : -150;
  }

  /** outside Kuwait (a tile the index doesn't list, on land) */
  abroadAt(x: number, z: number): boolean {
    const [i, j] = tileOf(x, z);
    return !this.flags.has(tileKey(i, j)) && this.o.source.grid.heightAt(x, z) > SEA;
  }

  /** is (x, z) ready to stand on: its tile drawn in full, its physics in? */
  isLoaded(x: number, z: number): boolean {
    const [i, j] = tileOf(x, z);
    return !!this.slots.get(tileKey(i, j))?.near?.ready && this.physics.solid(x, z);
  }

  /** resolves once (x, z) is loaded (keep calling update with a focus there) */
  ready(x: number, z: number): Promise<void> {
    if (this.isLoaded(x, z)) return Promise.resolve();
    return new Promise(resolve => this.waiters.push({ x, z, resolve }));
  }

  /** the tile data there is for (i, j) (null: none, or not loaded) */
  tile(i: number, j: number): RealTile | null { return this.data.get(tileKey(i, j)) ?? null; }

  /** every near tile's roads (for the mini map, the spawn) */
  *nearTiles(): Generator<RealTile> {
    for (const s of this.slots.values()) if (s.near) { const t = this.data.get(s.key); if (t) yield t; }
  }

  // ---- each frame --------------------------------------------------------------------------------

  /**
   * Stream round `focus` (what's drawn in detail), keep the physics round `bodies` (the player, the
   * moving vehicles), and give the chunks their detail by the camera's distance.
   */
  update(focus: { x: number; z: number }, camera: THREE.Camera | null, dt: number, bodies: readonly { x: number; z: number }[] = [focus]): void {
    if (this.disposed) return;
    const t0 = performance.now(), end = t0 + this.budget;
    this.time.value += dt;
    const cam = camera ? camera.position : new THREE.Vector3(focus.x, 0, focus.z);
    // 1. what's wanted (worked out again once the focus has moved a little)
    if (Math.hypot(focus.x - this.lastFocus.x, focus.z - this.lastFocus.y) > 20 || this.slots.size === 0 || this.dirty) {
      this.lastFocus.set(focus.x, focus.z);
      this.dirty = false;
      this.plan(focus, bodies);
      this.part("plan", t0);
    }
    // 2. the tiles' data, and the workers' jobs, nearest first
    let tp = performance.now();
    this.feed(tp + this.budget / 2);
    this.part("feed", tp);
    // 3. this thread's work, nearest first, in the frame's budget (one thing always gets done)
    tp = performance.now();
    const todo = this.work(cam);
    let did = 0, heavy = 0;
    for (const t of todo) {
      if (did > 0 && performance.now() > end) break;
      // (a street build is the heavy one: 5–80 ms; one a frame at most)
      if (t.name.startsWith("streets") && heavy++ > 0) continue;
      const s = performance.now();
      t.run();
      this.stats.taskMaxMs = Math.max(this.stats.taskMaxMs, performance.now() - s);
      this.part(t.name, s);
      did++;
    }
    this.part("tasks", tp);
    tp = performance.now();
    // 4. the physics round the bodies
    this.physics.update(bodies, { fine: (i, j) => this.slots.get(tileKey(i, j))?.near?.grid ?? null, decks: (i, j) => this.slots.get(tileKey(i, j))?.near?.streets?.deckTris ?? null }, () => performance.now() < end);
    this.part("physics", tp);
    // 5. what's shown: a near tile once it's all there, its far self until then
    let near = 0, far = 0, chunks = 0, tris = 0;
    for (const s of this.slots.values()) {
      const showNear = !!s.near?.ready && (s.level === 0 || !s.far);
      if (s.near) {
        for (const c of s.near.chunks) if (c.mesh) { c.mesh.visible = showNear; if (showNear) { chunks++; tris += triangles(c.mesh.geometry); } }
        if (s.near.streets) s.near.streets.group.visible = showNear;
        if (showNear) near++;
      }
      if (s.far) {
        s.far.mesh.visible = !showNear;
        if (s.far.streets) s.far.streets.group.visible = !showNear;
        if (!showNear) { far++; tris += triangles(s.far.mesh.geometry); }
      }
    }
    for (let k = this.waiters.length - 1; k >= 0; k--) { const w = this.waiters[k]!; if (this.isLoaded(w.x, w.z)) { this.waiters.splice(k, 1); w.resolve(); } }
    tp = performance.now();
    this.sea?.update(focus, this.time.value);
    this.part("sea", tp);
    const ms = performance.now() - t0, st = this.stats;
    st.near = near; st.far = far; st.chunks = chunks; st.triangles = tris; st.frameMs = ms;
    if (ms > st.frameMaxMs || t0 - this.frameMaxAt > 3000) { st.frameMaxMs = ms; this.frameMaxAt = t0; }
    st.pending = [...this.slots.values()].filter(s => s.pendingFine || s.pendingCoarse).length;
    st.fetching = this.fetching.size;
    st.tilesData = this.data.size;
    st.patches = this.physics.stats.patches;
    st.memoryMB = this.memory() / 1048576;
  }
  /** (set when a worker's job comes back: the plan's looked at again) */
  private dirty = false;
  /** the slowest of each part of `update` over the last few seconds, ms (for finding a hitch) */
  readonly parts: Record<string, number> = {};
  private partsAt = 0;
  private part(name: string, from: number): void {
    const now = performance.now(), ms = now - from;
    if (now - this.partsAt > 3000) { for (const k of Object.keys(this.parts)) this.parts[k] = 0; this.partsAt = now; }
    if (ms > (this.parts[name] ?? 0)) this.parts[name] = ms;
  }

  /** which tiles at which level: slots made for new ones, the ones no longer wanted let go */
  private plan(focus: { x: number; z: number }, bodies: readonly { x: number; z: number }[]): void {
    const now = new Map<string, Level>();
    for (const s of this.slots.values()) if (s.level !== null) now.set(s.key, s.level);
    const want = wantedTiles(focus.x, focus.z, this.rings, now);
    const wanted = new Map(want.map(w => [w.key, w]));
    // (a vehicle's tile, and those round it, near too: its physics needs the fine ground)
    for (const b of bodies) {
      const R = this.o.physicsKeep ?? 760;
      for (let j = Math.floor((b.z - R) / TILE); j <= Math.floor((b.z + R) / TILE); j++) for (let i = Math.floor((b.x - R) / TILE); i <= Math.floor((b.x + R) / TILE); i++) {
        const d = tileDistance(b.x, b.z, i, j);
        if (d > R) continue;
        const key = tileKey(i, j), w = wanted.get(key);
        if (!w) wanted.set(key, { i, j, key, level: 0, dist: d });
        else if (w.level !== 0) w.level = 0;
      }
    }
    for (const w of wanted.values()) {
      let s = this.slots.get(w.key);
      if (!s) { s = { i: w.i, j: w.j, key: w.key, level: w.level, dist: w.dist, near: null, far: null, fineGrid: null, coarseGrid: null, pendingFine: false, pendingCoarse: false }; this.slots.set(w.key, s); }
      s.level = w.level;
      s.dist = tileDistance(focus.x, focus.z, w.i, w.j);
    }
    for (const s of this.slots.values()) if (!wanted.has(s.key)) s.level = null;
    // (the data of tiles well out of reach is let go)
    const R = this.rings.far + this.rings.hysteresis + 2 * TILE;
    for (const k of this.data.keys()) {
      const [i, j] = k.split("_").map(Number) as [number, number];
      if (tileDistance(focus.x, focus.z, i, j) > R && !this.slots.has(k)) { this.data.delete(k); this.packed.delete(k); }
    }
  }

  /** is the data of (i, j) here (or known not to be)? Fetch it if not. */
  private haveData(i: number, j: number): boolean {
    const k = tileKey(i, j);
    if (!this.listed.has(k) || this.data.has(k)) return true;
    if (!this.fetching.has(k) && this.fetching.size < 8) {
      this.fetching.add(k);
      this.o.source.loadTile(i, j).then(t => this.data.set(k, t), e => { console.warn(`tile ${k}`, e); this.data.set(k, null); })
        .finally(() => { this.fetching.delete(k); this.dirty = true; });
    }
    return false;
  }

  /** everything the ground of (i, j) depends on (its own and its neighbours' corridors and coast) */
  private groundInput(i: number, j: number, until: number): PackedInput | null {
    let ok = true;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (!this.haveData(i + di, j + dj)) ok = false;
    if (!ok) return null;
    // (the street layout behind each tile's corridors costs a few ms: as many a frame as there's time for, one at least)
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const k = tileKey(i + di, j + dj), t = this.data.get(k);
      if (!t || this.packed.has(k)) continue;
      if (this.packedThisFrame > 0 && performance.now() > until) return null;
      this.packed.set(k, packTile(this.streets.corridors(t, this.env.ground), t.coast));
      this.packedThisFrame++;
    }
    const input: PackedInput = { i, j, tiles: [], flags: [], density: [] };
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const k = tileKey(i + di, j + dj), t = this.data.get(k);
      if (t) {
        input.tiles.push(this.packed.get(k)!);
      }
      input.flags.push(this.flags.get(k) ?? -1);
      input.density.push(this.density.get(k) ?? 0);
    }
    return input;
  }

  /** start the workers on what's wanted, nearest first */
  private feed(until: number): void {
    this.packedThisFrame = 0;
    const order = [...this.slots.values()].filter(s => s.level !== null).sort((a, b) => a.dist - b.dist);
    // (the data first, nearest first, so it's here by the time a worker's free)
    for (const s of order) {
      if (this.fetching.size >= 8) break;
      if (s.near || s.far) continue;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) this.haveData(s.i + di, s.j + dj);
    }
    let started = 0;
    for (const s of order) {
      if (this.builder.free <= 0 || (started > 0 && performance.now() > until)) break;
      const fine = s.level === 0 && !s.near && !s.fineGrid && !s.pendingFine;
      const coarse = s.level === 1 && !s.far && !s.coarseGrid && !s.pendingCoarse && !s.near && !s.fineGrid && !s.pendingFine;
      if (!fine && !coarse) continue;
      const input = this.groundInput(s.i, s.j, until);
      if (!input) continue;
      const key = s.key;
      if (fine) s.pendingFine = true; else s.pendingCoarse = true;
      started++;
      this.builder.build({ input, step: fine ? 1 : 16, apron: fine ? 4 : 0 }).then(g => {
        const t = this.slots.get(key);
        if (fine) {
          this.stats.workerMs = g.ms;
          this.stats.workerMaxMs = Math.max(this.stats.workerMaxMs, g.ms);
        }
        if (!t || this.disposed) return;
        if (fine) { t.pendingFine = false; t.fineGrid = g; } else { t.pendingCoarse = false; t.coarseGrid = g; }
        this.dirty = true;
      }, e => {
        const t = this.slots.get(key);
        if (t) { if (fine) t.pendingFine = false; else t.pendingCoarse = false; }
        if (!this.disposed) console.warn(`ground ${key}`, e);
      });
    }
  }

  /** this thread's jobs this frame, the most pressing first */
  private work(cam: THREE.Vector3): { pri: number; name: string; run: () => void }[] {
    const todo: { pri: number; name: string; run: () => void }[] = [];
    for (const s of this.slots.values()) {
      // let go: a tile no longer wanted, once nothing's waiting on it
      if (s.level === null) {
        if (!s.pendingFine && !s.pendingCoarse) todo.push({ pri: -1, name: "drop", run: () => this.drop(s) });
        continue;
      }
      // a fine grid back: the near tile's chunks (made at its farthest detail first, then refined)
      if (s.fineGrid && !s.near) {
        const g = s.fineGrid;
        todo.push({ pri: s.dist, name: "makeNear", run: () => { s.near = this.makeNear(g); s.fineGrid = null; } });
        continue;
      }
      if (s.near) {
        const n = s.near, tile = this.data.get(s.key) ?? null;
        for (const c of n.chunks) {
          const d = c.box.distanceToPoint(cam);
          let lod = 0;
          const cur = STEPS.indexOf(c.step);
          while (lod < this.reach.length && d > this.reach[lod]! + (c.mesh && lod < cur ? -25 : 25)) lod++;
          c.want = STEPS[lod]!;
          if (!c.mesh || c.want !== c.step) todo.push({ pri: c.mesh ? d : s.dist - 1, name: `chunk${c.mesh ? c.want : Math.max(c.want, 8)}`, run: () => this.buildChunk(s, c) });
        }
        if (s.level === 0 && !n.streets && tile && tile.roads.length) todo.push({ pri: s.dist + 30, name: "streets0", run: () => this.buildNearStreets(s, tile) });
        if (!n.ready && n.chunks.every(c => c.mesh) && (n.streets || !tile || !tile.roads.length)) n.ready = true;
        // going far: its far self made from the fine grid (the same points), then the near one goes
        if (s.level === 1) {
          if (!s.far) todo.push({ pri: s.dist, name: "demote", run: () => { s.far = this.makeFar(s, coarsen(n.grid)); } });
          else if (s.far.streets || !tile || !tile.roads.length) todo.push({ pri: s.dist, name: "dropNear", run: () => this.dropNear(s) });
        }
      }
      if (s.coarseGrid && !s.far) {
        const g = s.coarseGrid;
        todo.push({ pri: s.dist, name: "makeFar", run: () => { s.far = this.makeFar(s, g); s.coarseGrid = null; } });
      }
      if (s.far && !s.far.streets && !(s.near?.ready)) {
        const tile = this.data.get(s.key);
        if (tile && tile.roads.length) todo.push({ pri: s.dist + 60, name: "streets1", run: () => this.buildFarStreets(s, tile) });
      }
    }
    return todo.sort((a, b) => a.pri - b.pri);
  }

  private mesh(geo: THREE.BufferGeometry, i: number, j: number, name: string): THREE.Mesh {
    const m = new THREE.Mesh(geo, this.material);
    m.position.set(i * TILE, 0, j * TILE);
    m.receiveShadow = true;
    m.name = name;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    this.group.add(m);
    return m;
  }

  private makeNear(g: GroundGrid): Near {
    const chunks: Chunk[] = [];
    const cs = (CELLS / CHUNKS) * FINE;
    for (let cj = 0; cj < CHUNKS; cj++) for (let ci = 0; ci < CHUNKS; ci++) {
      const [lo, hi] = chunkRange(g, ci, cj);
      const box = new THREE.Box3(new THREE.Vector3(g.i * TILE + ci * cs, lo, g.j * TILE + cj * cs), new THREE.Vector3(g.i * TILE + (ci + 1) * cs, hi, g.j * TILE + (cj + 1) * cs));
      chunks.push({ ci, cj, mesh: null, step: 16, want: 16, box });
    }
    this.sea?.write(g);
    return { grid: g, chunks, streets: null, decks: null, ready: false };
  }

  private buildChunk(s: Slot, c: Chunk): void {
    const n = s.near;
    if (!n) return;
    // (a chunk not yet drawn at all is made at its coarsest first: the tile's whole there sooner)
    const step = c.mesh ? c.want : Math.max(c.want, 8);
    const geo = chunkGeometry(n.grid, c.ci, c.cj, step);
    if (c.mesh) { c.mesh.geometry.dispose(); c.mesh.geometry = geo; }
    else { c.mesh = this.mesh(geo, s.i, s.j, `ground ${s.key} ${c.ci},${c.cj}`); c.mesh.visible = false; }
    c.step = step;
  }

  private buildNearStreets(s: Slot, tile: RealTile): void {
    const n = s.near;
    if (!n || n.streets) return;
    const t0 = performance.now();
    const b = this.streets.build(tile, this.env, 0);
    this.noteStreets(performance.now() - t0);
    b.group.visible = false;
    this.group.add(b.group);
    n.streets = b;
    n.decks = b.deckTris.length ? new Decks(b.deckTris) : null;
  }

  private buildFarStreets(s: Slot, tile: RealTile): void {
    const f = s.far;
    if (!f || f.streets) return;
    const t0 = performance.now();
    const b = this.streets.build(tile, this.env, 1);
    this.noteStreets(performance.now() - t0);
    this.group.add(b.group);
    f.streets = b;
  }

  private noteStreets(ms: number): void {
    this.stats.streetsMs = ms;
    this.stats.streetsMaxMs = Math.max(this.stats.streetsMaxMs, ms);
  }

  private makeFar(s: Slot, g: GroundGrid): Far {
    const mesh = this.mesh(gridGeometry(g, 0, 0, g.cells, 1), s.i, s.j, `ground ${s.key} far`);
    this.sea?.write(g);
    return { grid: g, mesh, streets: null };
  }

  private dropNear(s: Slot): void {
    const n = s.near;
    if (!n) return;
    for (const c of n.chunks) if (c.mesh) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); }
    if (n.streets) { this.group.remove(n.streets.group); n.streets.dispose(); }
    s.near = null;
  }

  private dropFar(s: Slot): void {
    const f = s.far;
    if (!f) return;
    this.group.remove(f.mesh);
    f.mesh.geometry.dispose();
    if (f.streets) { this.group.remove(f.streets.group); f.streets.dispose(); }
    s.far = null;
  }

  private drop(s: Slot): void {
    this.dropNear(s);
    this.dropFar(s);
    this.slots.delete(s.key);
  }

  /** what the tiles hold (their grids and geometry), bytes */
  private memory(): number {
    let b = 0;
    const grid = (g: GroundGrid | null) => (g ? g.heights.byteLength + g.normals.byteLength + g.colors.byteLength + g.biome.byteLength + g.road.byteLength + (g.low?.byteLength ?? 0) + g.coast.byteLength : 0);
    const geo = (m: THREE.Mesh | null) => { if (!m) return 0; let n = 0; for (const a of Object.values(m.geometry.attributes)) n += (a as THREE.BufferAttribute).array.byteLength; return n + (m.geometry.index?.array.byteLength ?? 0); };
    for (const s of this.slots.values()) {
      b += grid(s.near?.grid ?? null) + grid(s.far?.grid ?? null) + grid(s.fineGrid) + grid(s.coarseGrid);
      for (const c of s.near?.chunks ?? []) b += geo(c.mesh);
      b += geo(s.far?.mesh ?? null);
    }
    return b;
  }

  /** every tile's grid there is (for the sea's depth) */
  *grids(): Generator<GroundGrid> {
    for (const s of this.slots.values()) { const g = s.far?.grid ?? s.near?.grid; if (g) yield g; }
  }

  dispose(): void {
    this.disposed = true;
    for (const s of [...this.slots.values()]) this.drop(s);
    this.physics.clear();
    this.builder.dispose();
    this.o.scene.remove(this.group);
    this.material.dispose();
  }
}

/** the sea round the focus: the game's water, told the depth and the coast over 8 × 8 tiles */
class RealSea {
  readonly mesh: THREE.Mesh;
  private readonly N = 256;
  private readonly depth: Float32Array;
  private readonly coast: Float32Array;
  private readonly depthTex: THREE.DataTexture;
  private readonly coastTex: THREE.DataTexture;
  private readonly uniforms: Record<string, THREE.IUniform>;
  private ti0 = NaN;
  private tj0 = NaN;
  private stale = false;

  constructor(private readonly world: RealWorld) {
    this.mesh = makeWater(new Float32Array(4).fill(-20), new Float32Array(4).fill(-3000), 2, 0, 0, 1, SEA);
    this.uniforms = (this.mesh.material as THREE.ShaderMaterial).uniforms;
    // (none over the land: kilometres off, a beach a metre over the sea is within a step of the
    // depth buffer, and the water would show through it. The coast's distance is exact enough to cut by.)
    for (const m of [this.mesh.material, (this.mesh.children[0] as THREE.Mesh).material] as THREE.ShaderMaterial[]) {
      const at = m.fragmentShader.lastIndexOf("void main() {");
      m.fragmentShader = `${m.fragmentShader.slice(0, at)}void main() {
        { vec2 cuv = (vWorld.xz - gridMin) / gridSize;
          if (all(greaterThanEqual(cuv, vec2(0.0))) && all(lessThanEqual(cuv, vec2(1.0))) && texture2D(coast, gridUv(cuv)).r > 0.5) discard; }
        ${m.fragmentShader.slice(at + "void main() {".length)}`;
    }
    this.depth = new Float32Array(this.N * this.N);
    this.coast = new Float32Array(this.N * this.N);
    const tex = (a: Float32Array) => {
      const t = new THREE.DataTexture(a, this.N, this.N, THREE.RedFormat, THREE.FloatType);
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.needsUpdate = true;
      return t;
    };
    this.depthTex = tex(this.depth);
    this.coastTex = tex(this.coast);
    this.uniforms.ground!.value = this.depthTex;
    this.uniforms.coast!.value = this.coastTex;
    this.uniforms.gridN!.value = this.N;
    this.uniforms.gridSize!.value = (this.N - 1) * (TILE / 32);
  }

  update(focus: { x: number; z: number }, t: number): void {
    this.uniforms.time!.value = t;
    const [fi, fj] = tileOf(focus.x, focus.z);
    if (!(Math.abs(fi - 4 - this.ti0) >= 2 || Math.abs(fj - 4 - this.tj0) >= 2 || Number.isNaN(this.ti0))) {
      if (this.stale) { this.depthTex.needsUpdate = this.coastTex.needsUpdate = true; this.stale = false; }
      return;
    }
    // recentred: every tile's grid there is, the bare ground elsewhere
    this.ti0 = fi - 4; this.tj0 = fj - 4;
    const x0 = this.ti0 * TILE, z0 = this.tj0 * TILE, c = TILE / 32;
    (this.uniforms.gridMin!.value as THREE.Vector2).set(x0, z0);
    const have = new Set<string>();
    for (const g of this.world.grids()) if (this.write(g)) have.add(tileKey(g.i, g.j));
    // (a tile not in yet: open sea or dry land by its flag, the bare ground every 125 m on a coast:
    // it's far off, and its own grid comes soon)
    for (let tj = 0; tj < 8; tj++) for (let ti = 0; ti < 8; ti++) {
      const i = this.ti0 + ti, j = this.tj0 + tj;
      if (have.has(tileKey(i, j))) continue;
      const f = this.world.flagAt(i, j);
      for (let b = tj * 32; b < tj * 32 + 32; b += 4) for (let a = ti * 32; a < ti * 32 + 32; a += 4) {
        const x = x0 + (a + 2) * c, z = z0 + (b + 2) * c;
        const h = f === 0 ? -10 : f === 1 ? 2 : this.world.heightAt(x, z), d = f === 0 ? -150 : f === 1 ? 150 : this.world.coastAt(x, z);
        for (let q = 0; q < 4; q++) { const k = (b + q) * this.N + a; this.depth.fill(h, k, k + 4); this.coast.fill(d, k, k + 4); }
      }
    }
    this.depthTex.needsUpdate = this.coastTex.needsUpdate = true;
  }

  /** a tile's grid into the textures (its 32 × 32 points: the 33rd is the next tile's first) */
  write(g: GroundGrid): boolean {
    const a0 = (g.i - this.ti0) * 32, b0 = (g.j - this.tj0) * 32;
    if (Number.isNaN(a0) || a0 < 0 || b0 < 0 || a0 >= this.N || b0 >= this.N) return false;
    const step = g.cells / 32, W = g.cells + 1 + 2 * g.apron;
    for (let b = 0; b < 32; b++) for (let a = 0; a < 32; a++) {
      const k = (b0 + b) * this.N + a0 + a;
      this.depth[k] = g.heights[(b * step + g.apron) * W + a * step + g.apron]!;
      this.coast[k] = g.coast[b * 33 + a]!;
    }
    this.stale = true;
    return true;
  }
}

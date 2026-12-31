/**
 * Real-size Kuwait, streamed: only the 1 km tiles round the player are built.
 *
 * - Near tiles (within `rings.near` of the focus: the player, or the car they drive, or the hover
 *   camera) get their fine ground (a 1.95 m grid, worked out in a worker: ground.ts) drawn in 16
 *   chunks whose detail follows the camera's distance, and every street (`buildStreets(tile, env, 0)`).
 * - Far tiles, out to the haze, get a coarse ground (31 m) and the asphalt only (lod 1).
 * - Tiles change level with some give either way (ring.ts), the nearest first; a tile's new level is
 *   built before its old one goes, so nothing goes missing while it changes.
 * - The work on this thread (geometry, uploads) is spread over frames in a time budget; the ground's
 *   sampling, the streets (streetsBuilder.ts), the buildings and the planting run in workers.
 * - The physics' ground (physicsStream.ts) is kept round the player and every moving vehicle.
 * - The sea: the game's water, one surface following the camera, told the sea floor's depth round
 *   the focus (a 320² texture over 10 × 10 tiles), and the shore field of each of those tiles (shore.ts,
 *   shoreAtlas.ts: the water's edge, its depth by the shore, where the surf breaks); the ground's
 *   material reads the same field for the shore's own look.
 */
import { COVER_FAR, coverOf, type Cover } from "../../engine/core/sight";
import { dunesAt } from "./dunes";
import * as THREE from "three";
import { airfieldDist } from "./airfield/near";
import { basePaved } from "./military/base/ground";
import { TILE, tileKey, tileOf } from "./geo";
import { bareCoast, bareHeight, CELLS, FINE, SEA, coarsen, fbm, gridCoast, gridHeight, packTile, type GroundGrid, type PackedInput, type PackedTile } from "./ground";
import { InlineBuilder, WorkerBuilder, type BareSpec, type GroundBuilder } from "./builder";
import { BLOCK_RINGS, blockLod, PATCH, RINGS, tileDistance, wantedTiles, type BlockRings, type Level, type Rings } from "./ring";
import { CHUNKS, chunkGeometry, chunkRange, gridGeometry, terrainMaterial, triangles } from "./terrainMesh";
import { PhysicsStream, patchSolids, type FineSource, type PatchSolids, type PhysicsLike } from "./physicsStream";
import { Decks } from "./decks";
import type { Ground } from "../../engine/vehicle/tyres";
import { layPiers, type PierBuild } from "./piers";
import { roadLines, type RoadLines, type SiteGround } from "./siteGround";
import { finishStreets, type StreetBuild } from "./streets";
import { Uploads } from "./uploads";
import { InlineStreets, paintsGround, WorkerStreets, type SignsJob, type StreetLife, type StreetResult, type StreetsBuilder } from "./streetsBuilder";
import { loadIndex, loadOverview, loadTile, TerrainGrid, type RealOverview } from "./tiles";
import { makeFixture } from "./fixture";
import { FOG } from "../env/fog3d";
import { dayOnSea, makeWater } from "../kuwait/water";
import { FIELD_N, SHORE_GLSL, WINDOW, loadShore, pieceKinds, type ShoreData } from "./shore";
import { withBasins } from "./basins";
import { ShoreAtlas } from "./shoreAtlas";
import { shoreMaterial, type ShoreMaterial } from "./shoreLook";
import { finishBlocks, keepOneCopy, loadBuildings, loadBuildingsIndex, REAL_BASE, type BlockBuild, type BlockSpots, type BuildingTile } from "./blocks";
import { USE, useAt } from "./blocks/landUse";
import { InlineBlocks, WorkerBlocks, type BlocksBuilder, type BlocksGround, type BlocksResult, type OpenResult } from "./blocksBuilder";
import { HOME } from "./blocks/draw";
import { setPhone } from "./blocks/material";
import { lastStart } from "../../engine/core/lastStart";
import { resendSurfaces } from "./blocks/textures";
import type { RealIndex, RealTile } from "./types";
import { streetsTurn } from "./coverShader";
import { coverAt, coverTexture, coverWeights, loadCover, loadCoverIndex, wildMask, wildTexture, type CoverTile } from "./cover";
import type { FloraBuilder } from "./flora/builder";
import type { FloraPlan } from "./flora/plan";
import type { RoadsidePlan } from "./roadside/plan";
import { roofInstances, type FloraLayer } from "./flora/RealFlora";

/** where the world comes from: the real tiles, or the made-up ones */
export interface RealSource {
  index: RealIndex;
  grid: TerrainGrid;
  overview: RealOverview | null;
  loadTile(i: number, j: number): Promise<RealTile | null>;
  bare: BareSpec;
  fixture: boolean;
  /** the tiles that have buildings (null: no buildings) */
  buildings: Set<string> | null;
  /** a tile's buildings (where there are no workers to fetch them: the tests) */
  loadBuildings?(i: number, j: number): Promise<BuildingTile | null>;
  /** the kinds of shore, the breakwaters and piers (shore.ts; null: a plain sandy shore, no moles) */
  shore?: ShoreData | null;
  /** what the ground is, by tile (cover.ts; null or left out: bare sand everywhere) */
  cover?: { tiles: Set<string>; load(i: number, j: number): Promise<CoverTile | null> } | null;
}

/** The real tiles (null if they aren't there), or the made-up world. */
export async function loadRealSource(fixture: boolean): Promise<RealSource | null> {
  if (fixture) {
    const f = makeFixture();
    return { index: f.index, grid: f.grid, overview: f.overview, loadTile: async (i, j) => f.tiles.get(tileKey(i, j)) ?? null, bare: { kind: "fixture" }, fixture: true, buildings: null };
  }
  const index = await loadIndex();
  if (!index) return null;
  const [grid, overview, bidx, shore, cidx] = await Promise.all([TerrainGrid.load(index), loadOverview(), loadBuildingsIndex().catch(() => null), loadShore(REAL_BASE), loadCoverIndex()]);
  return {
    index, grid, overview, loadTile: (i, j) => loadTile(i, j), bare: { kind: "grid", terrain: index.terrain, heights: grid.heights }, fixture: false, shore,
    buildings: bidx ? new Set(bidx.tiles.map(([i, j]) => tileKey(i, j))) : null, loadBuildings: (i, j) => loadBuildings(i, j),
    cover: cidx ? { tiles: new Set(cidx.tiles.map(([i, j]) => tileKey(i, j))), load: (i, j) => loadCover(i, j) } : null,
  };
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
  /** where the streets are worked out (default: a worker in a browser, here otherwise) */
  streets?: StreetsBuilder;
  /** where the buildings are drawn (default: a worker in a browser, here otherwise; null: no buildings) */
  blocks?: BlocksBuilder | null;
  /** the buildings' levels of detail in the near ring */
  blockRings?: BlockRings;
  /** the lamps' light at night (env/NightLights): every tile's gate and shop lamps are lit, from as far off as its buildings are drawn */
  lamps?: LampLayer | null;
  /** the ground over a tile the landmarks stand on, its buildings left out (sites.ts `suppression`) */
  clearAt?: (i: number, j: number) => Float32Array | null;
  /** where a landmark builds its own pier or jetty: the map's piers there are left out */
  pierClear?: (x: number, z: number) => boolean;
  /** the trees and small things (flora/): where each near tile's are planted, and the layer that draws them (and the
   * buildings' rooftop things); left out, the buildings draw their own plain palms and rooftop shapes */
  flora?: { layer: FloraLayer; builder: FloraBuilder } | null;
}

/** what the lamps at night need (env/NightLights) */
export interface LampLayer {
  addGroup(key: string, flat: ArrayLike<number>, ground?: (x: number, z: number) => number): void;
  removeGroup(key: string): void;
}

/** how far below the lowest ground round it a building's foundations go, by its level of detail, m (the
 * ground's mesh is coarser further off, and may lie a little under the fine ground it's made from) */
const SINK = [0.3, 0.6, 1.5] as const;

/** how far off a tile's planting is kept (past the farthest impostors), m */
const FLORA_KEEP = 2200;

/** a near tile's chunk: its mesh at the detail it has, and the detail it wants */
interface Chunk { ci: number; cj: number; mesh: THREE.Mesh | null; step: number; want: number; box: THREE.Box3 }

/** a tile's streets at a level: out at the worker (`job`), back from it (`back`: not yet made into meshes), made and on their way to the graphics card (`going`), there */
interface Laid { streets: StreetBuild | null; back: StreetResult | null; job: boolean; going: StreetBuild | null }
/** `decks`: what's underfoot of the streets, and of the piers */
interface Near extends Laid { grid: GroundGrid; chunks: Chunk[]; piers: PierBuild | null; /** (its piers, being built) */ laying: ReturnType<typeof layPiers> | null; /** the streets' decks (bridges), and those with the piers' */ laidDecks: Float32Array | null; deckTris: Float32Array | null; squares: (Float32Array | null)[] | null; decks: Decks[]; life: StreetLife | null; ready: boolean }
interface Far extends Laid { grid: GroundGrid; mesh: THREE.Mesh }

/** a tile's buildings, drawn */
interface Drawn { lod: 0 | 1 | 2; build: BlockBuild; bytes: number; spots: Pick<BlockSpots, "cars" | "people" | "rails"> | null }

/** a tile's buildings' lamps go to the night lights by square of the tile, this many a side (250 m), each a group: only a square where something's changed is put in again */
const LAMP_SQUARES = 4;
/** how far a lamp may be from where it was put, sideways and up or down, before its square is: less than is seen of its glow, m */
const LAMP_OFF = { side: 0.05, up: 0.15 } as const;
/** a tile's buildings' lamps as they're lit: x, y, z of each, square by square (null: none there), and whether they were worked out on the fine ground */
interface Lit { squares: (Float32Array | null)[]; fine: boolean; count: number }

interface Slot {
  i: number; j: number; key: string;
  /** its and its eight neighbours' keys, row by row */
  around: string[];
  /** its buildings: drawn, back from the worker (not yet made into meshes), the level out at the worker, the level wanted */
  blocks: Drawn | null;
  blocksIn: BlocksResult | null;
  /** those made into meshes, on their way to the graphics card */
  blocksUp: BlockBuild | null;
  blocksJob: 0 | 1 | 2 | null;
  blocksWant: 0 | 1 | 2 | null;
  /** its buildings' lamps, lit (null: it has none) */
  lit: Lit | null;
  /** the lamps that came with its buildings' last drawing, to be lit (a job of their own: not on top of the frame the meshes were made in) */
  lampsIn: { lamps: Float32Array; lod: 0 | 1 | 2 } | null;
  /** none there (or its file wouldn't load) */
  noBlocks: boolean;
  /** its buildings' drawing went with the graphics card's memory: to be drawn again */
  redraw: boolean;
  /** its buildings' physics (from a lod-0 drawing), patch by patch; wanted when a body's within the physics' reach */
  solids: PatchSolids | null;
  solidsJob: boolean;
  needSolids: boolean;
  /** the parking strips and ramps before its houses (blocks/parking.ts): all of them, and by the streets' squares */
  pads: { tris: Float32Array; squares: (Float32Array | null)[] } | null;
  /** its streets' ground with those on it (made when either changes) */
  paved: { a: (Float32Array | null)[]; b: (Float32Array | null)[]; out: (Float32Array | null)[] } | null;
  /** the buildings you can go into and their doors (drawn in full: blocks/draw.ts HOME, DOOR), and the ones opened (their row in `homes`), each with the piece of the mesh's index it hides */
  homes: { homes: Float32Array; doors: Float32Array } | null;
  opened: Map<number, { first: number; idx: Uint32Array | Uint16Array }[]>;
  /** the same by their place in the tile (+ 1), for the physics */
  openedIds: Set<number>;
  /** its buildings as what they hide from view */
  cover: Cover | null;
  /** its buildings' outlines (the mini map) */
  outlines: Float32Array | null;
  /** what its ground's used for (blocks/landUse.ts); undefined: its buildings aren't in yet to tell */
  uses: Uint8Array | null | undefined;
  /** its trees and small things (planted once its fine ground's in; kept while it's within the impostors' reach), the job out, their trunks' physics */
  flora: FloraPlan | null;
  floraJob: boolean;
  floraSolids: PatchSolids | null;
  /** the buildings' and the trunks' physics as one (made when either changes) */
  merged: { b: PatchSolids | null; f: PatchSolids | null; out: PatchSolids | null } | null;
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
  patches: number; readonly memoryMB: number;
  /** the buildings: tiles drawn at each level, their triangles, this thread's making them into meshes (ms), the worker's drawing (ms), jobs out, bytes held */
  blocks: [number, number, number]; blockTris: number; blocksMs: number; blocksMaxMs: number; blocksWorkerMs: number; blocksWorkerMaxMs: number; blocksPending: number; blocksMB: number;
  /** the buildings' physics: patches with their bodies in, boxes, the last and slowest add (ms) */
  blockBodies: number; blockBoxes: number; blockAddMs: number; blockAddMaxMs: number;
  /** lamps lit at night from the buildings, of every tile drawn */
  lamps: number;
  /** buildings left out for the landmarks (each tile counted once) */
  blocksCleared: number;
  /** the trees and small things: tiles planted, jobs out, the worker's last and slowest tile (ms) */
  floraTiles: number; floraPending: number; floraMs: number; floraMaxMs: number;
}

export class RealWorld {
  readonly group = new THREE.Group();
  readonly stats: RealStats = ((w: RealWorld) => ({
    near: 0, far: 0, chunks: 0, triangles: 0, workerMs: 0, workerMaxMs: 0, taskMaxMs: 0, frameMs: 0, frameMaxMs: 0, streetsMs: 0, streetsMaxMs: 0, pending: 0, fetching: 0, tilesData: 0, patches: 0,
    // (counted up only when it's asked for)
    get memoryMB() { return w.memory() / 1048576; },
    blocks: [0, 0, 0], blockTris: 0, blocksMs: 0, blocksMaxMs: 0, blocksWorkerMs: 0, blocksWorkerMaxMs: 0, blocksPending: 0, blocksMB: 0, blockBodies: 0, blockBoxes: 0, blockAddMs: 0, blockAddMaxMs: 0, lamps: 0, blocksCleared: 0,
    floraTiles: 0, floraPending: 0, floraMs: 0, floraMaxMs: 0,
  }))(this);
  readonly physics: PhysicsStream;
  readonly index: RealIndex;
  readonly overview: RealOverview | null;
  private readonly slots = new Map<string, Slot>();
  /** the same by a number: asked for by the hundred every frame (the ground's height under everything) */
  private readonly slotsAt = new Map<number, Slot>();
  private slotAt(i: number, j: number): Slot | undefined { return this.slotsAt.get((i + 4096) * 8192 + j + 4096); }
  /** the slots wanted, nearest first (as of the last plan) */
  private readonly order: Slot[] = [];
  private readonly data = new Map<string, RealTile | null>();
  /** each tile's corridors and coast, packed for the workers (made once a tile) */
  private readonly packed = new Map<string, PackedTile>();
  /** the tiles whose corridors are being worked out */
  private readonly packing = new Set<string>();
  /** how long this frame has been at handing tiles to the streets' worker, ms (each is flattened for it here) */
  private packMs = 0;
  private readonly fetching = new Set<string>();
  private readonly listed = new Set<string>();
  private readonly flags = new Map<string, 0 | 1 | 2>();
  private readonly density = new Map<string, number>();
  private readonly builder: GroundBuilder;
  private readonly blocks: BlocksBuilder | null;
  private readonly blockRings: BlockRings;
  private readonly roadsPacked = new Map<string, Float32Array>();
  private readonly rings: Rings;
  private readonly reach: number[];
  private readonly budget: number;
  private readonly material: THREE.Material;
  private readonly time = { value: 0 };
  private readonly streets: StreetsBuilder;
  /** the way to the graphics card (none in the tests), for whatever else is big and new */
  readonly uploads: Uploads | null;
  /** where the focus was last frame; for how much longer (s) this is a new place that isn't in yet */
  private readonly wasAt = new THREE.Vector2(NaN, NaN);
  private settling = 0;
  private readonly waiters: { x: number; z: number; resolve: () => void }[] = [];
  private readonly sea: RealSea | null;
  /** the shore fields' samples along a tile's side (every tile's grid gets one), and the shaders' copy of them round the focus */
  private readonly fieldN: number;
  private readonly atlas: ShoreAtlas | null;
  private readonly shoreLook: ShoreMaterial | undefined;
  private lastFocus = new THREE.Vector2(Infinity, Infinity);
  private frameMaxAt = 0;
  private disposed = false;

  constructor(private readonly o: RealWorldOptions) {
    const src = o.source;
    // (before the first building's drawn: a phone's textures are a quarter of the size)
    setPhone(o.mobile);
    if (o.mobile) o.renderer?.domElement?.addEventListener?.("webglcontextlost", () => this.lostDrawing());
    o.renderer?.domElement?.addEventListener?.("webglcontextrestored", () => { this.atlas?.resend(); resendSurfaces(); });
    this.index = src.index;
    this.overview = src.overview;
    for (const [i, j] of src.index.tiles) this.listed.add(tileKey(i, j));
    for (const [i, j, g] of src.index.ground) this.flags.set(tileKey(i, j), g);
    for (const [i, j, , roads] of src.index.tiles) this.density.set(tileKey(i, j), roads);
    this.rings = o.rings ?? (o.mobile ? RINGS.phone : RINGS.desktop);
    this.uploads = o.renderer ? new Uploads(o.scene) : null;
    this.reach = o.mobile ? REACH.phone : REACH.desktop;
    this.budget = o.budget ?? (o.mobile ? 3 : 4);
    this.streets = o.streets ?? (typeof Worker !== "undefined" ? new WorkerStreets(src.grid, o.mobile) : new InlineStreets((x, z) => src.grid.heightAt(x, z), o.mobile));
    const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 2 : 2;
    this.builder = o.builder ?? (typeof Worker !== "undefined" ? new WorkerBuilder(src.bare, cores >= 4 && !(o.mobile && lastStart().light) ? 2 : 1) : new InlineBuilder((x, z) => src.grid.heightAt(x, z)));
    this.fieldN = o.mobile ? FIELD_N.phone : FIELD_N.desktop;
    this.atlas = o.renderer ? new ShoreAtlas(this.fieldN) : null;
    this.shoreLook = this.atlas ? shoreMaterial(this.atlas.uniforms as unknown as Record<string, THREE.IUniform>) : undefined;
    this.material = terrainMaterial(o.renderer, this.time, o.mobile, null, this.shoreLook);
    this.blockRings = o.blockRings ?? (o.mobile ? BLOCK_RINGS.phone : BLOCK_RINGS.desktop);
    this.blocks = o.blocks !== undefined ? o.blocks
      : !src.buildings ? null
      : typeof Worker !== "undefined" ? new WorkerBlocks(REAL_BASE, cores >= 8 ? 2 : 1)
      : src.loadBuildings ? new InlineBlocks((i, j) => src.loadBuildings!(i, j)) : null;
    this.physics = new PhysicsStream(o.physics, o.physicsAdd ?? 600, o.physicsKeep ?? 760, src.index.limits ?? src.index.borders);
    this.group.name = "real kuwait";
    o.scene.add(this.group);
    this.sea = o.renderer && this.atlas ? new RealSea(this, this.atlas) : null;
    if (this.sea) this.group.add(this.sea.mesh);
  }

  // ---- asking about the ground -------------------------------------------------------------------

  /** the tile's ground flag: 0 sea, 1 land, 2 coast, −1 not in the index (abroad, or the open sea) */
  flagAt(i: number, j: number): number { return this.flags.get(tileKey(i, j)) ?? -1; }

  /** the finest grid there is for a tile */
  private gridOf(i: number, j: number): GroundGrid | null {
    const s = this.slotAt(i, j);
    return s?.near?.grid ?? s?.fineGrid ?? s?.far?.grid ?? s?.coarseGrid ?? null;
  }

  /** From high up (`far` 0 … 1 the far land there, `over` 1 it covers everything): the near sea only as far as the tiles, `edge` m, then the far one; `chart`: land and sea by the far one's pictures. */
  seaOut(far: number, over: number, edge: number, chart: SeaChart | null): void { const s = this.sea; if (!s) return; s.mesh.visible = over < 0.999; const on = far > 0.004 && !!chart && edge > 0; s.letGo(on ? edge + 1100 : 1e8, on ? edge + 2300 : 1e9, chart, far); }
  /** the sea's clock, s: what its waves go by */
  get seaTime(): number { return this.time.value; }

  /** the ground's height at (x, z) (no bridge decks: see floorAt) */
  heightAt(x: number, z: number): number {
    const [i, j] = tileOf(x, z), g = this.gridOf(i, j);
    if (g) return gridHeight(g, x, z);
    return bareHeight(this.o.source.grid.heightAt(x, z), this.flagAt(i, j));
  }

  /** the top of what's underfoot at (x, z): the ground, a street (its asphalt, a kerb, a pavement), a bridge deck: the highest no higher than `fromY` (any, if not given) */
  floorAt(x: number, z: number, fromY = Infinity): number {
    const h = this.heightAt(x, z);
    const [i, j] = tileOf(x, z), d = this.slotAt(i, j)?.near?.decks;
    let y = h;
    if (d) for (const q of d) { const top = q.top(x, z, fromY + 0.3); if (top !== null && top > y) y = top; }
    return y;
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
    return bareCoast(this.o.source.grid.heightAt(x, z), this.flagAt(i, j));
  }

  /** whether there may be sea in a tile (outside Kuwait: unless it's dry at its corners and in the middle) */
  seaIn(i: number, j: number): boolean {
    const f = this.flagAt(i, j);
    if (f >= 0) return f !== 1;
    for (const [a, b] of [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]] as const) if (this.o.source.grid.heightAt((i + a) * TILE, (j + b) * TILE) <= SEA) return true;
    return false;
  }

  /** outside Kuwait, Basra and Al Khafji (a tile the index doesn't list, on land) */
  abroadAt(x: number, z: number): boolean {
    const [i, j] = tileOf(x, z);
    return !this.flags.has(tileKey(i, j)) && this.o.source.grid.heightAt(x, z) > SEA;
  }

  /** how fine the ground known at (x, z) is: 2 a near tile's own, 1 a far tile's, 0 only the country's grid */
  groundDetail(x: number, z: number): 0 | 1 | 2 {
    const [i, j] = tileOf(x, z), s = this.slotAt(i, j);
    return s?.near?.grid || s?.fineGrid ? 2 : s?.far?.grid || s?.coarseGrid ? 1 : 0;
  }

  /** what the near tiles give the physics */
  private readonly fine: FineSource = {
    fine: (i, j) => this.slotAt(i, j)?.near?.grid ?? null,
    decks: (i, j) => this.slotAt(i, j)?.near?.deckTris ?? null,
    streets: (i, j) => this.groundOf(this.slotAt(i, j)),
    solids: (i, j) => this.physicsSolids(this.slotAt(i, j)),
    opened: (i, j) => this.slotAt(i, j)?.openedIds ?? null,
  };

  /** a tile's streets, and the strips and ramps before its houses, by square */
  private groundOf(s: Slot | null | undefined): (Float32Array | null)[] | null {
    const a = s?.near?.squares ?? null, b = s?.pads?.squares ?? null;
    if (!s || !a || !b) return a;
    if (s.paved?.a === a && s.paved.b === b) return s.paved.out;
    const out = a.map((p, k) => { const q = b[k]; if (!p || !q) return p ?? q ?? null; const m = new Float32Array(p.length + q.length); m.set(p); m.set(q, p.length); return m; });
    s.paved = { a, b, out };
    return out;
  }

  /** the parking strips and ramps before a tile's houses (world, 9 numbers a triangle; null: none, or not drawn in full yet) */
  padsOf(i: number, j: number): Float32Array | null {
    return this.slotAt(i, j)?.pads?.tris ?? null;
  }

  /** is the tile (x, z) is on drawn in full (its roads known), whether or not it's near enough to be stood on yet? */
  isDrawn(x: number, z: number): boolean { return !!this.slotAt(...tileOf(x, z))?.near?.ready; }

  /** is (x, z) ready to stand on: its tile drawn in full, its physics in? */
  /** somewhere else that's about to be looked at (a rocket's target): its ground, streets and buildings got ready too, after yours */
  also: { x: number; z: number } | null = null; private lastAlso: { x: number; z: number } | null = null;
  /** is the ground there to be looked at, that far round? */
  seen(x: number, z: number, r: number): boolean {
    for (let j = Math.floor((z - r) / TILE); j <= Math.floor((z + r) / TILE); j++) for (let i = Math.floor((x - r) / TILE); i <= Math.floor((x + r) / TILE); i++) {
      if (tileDistance(x, z, i, j) > r) continue; const s = this.slotAt(i, j); if (!s || !(s.near?.ready || s.far)) return false;
      if (this.blocks && !s.noBlocks && !s.blocks) return false;
    } return true;
  }
  isLoaded(x: number, z: number): boolean {
    const [i, j] = tileOf(x, z), s = this.slotAt(i, j);
    if (!s?.near?.ready || !this.physics.solid(x, z) || !this.physics.hasStreets(x, z, this.fine)) return false;
    // (and its buildings drawn, and those on the patch in the physics: no walking through a wall at the start)
    if (!this.blocks || s.noBlocks || !this.o.source.buildings?.has(s.key)) return true;
    if (!s.blocks || !s.solids) return false;
    const pi = Math.floor(x / PATCH), pj = Math.floor(z / PATCH);
    return !s.solids[(pj - j * 4) * 4 + (pi - i * 4)] || this.physics.hasBlocks(x, z);
  }

  /** resolves once (x, z) is loaded (keep calling update with a focus there) */
  ready(x: number, z: number): Promise<void> {
    if (this.isLoaded(x, z)) return Promise.resolve();
    return new Promise(resolve => this.waiters.push({ x, z, resolve }));
  }

  /** the tile data there is for (i, j) (null: none, or not loaded) */
  tile(i: number, j: number): RealTile | null { return this.data.get(tileKey(i, j)) ?? null; }

  /** how much of a tile's buildings is on the screen: 0 nothing (yet), 1 the skyline, 2 all of them (far/FarTowns.ts draws the rest) */
  drawnAt(i: number, j: number): 0 | 1 | 2 { const b = this.slotAt(i, j)?.blocks; return !b || !b.build.group.visible ? 0 : b.lod === 2 ? 1 : 2; }
  /** a tile's buildings as drawn (null: none, or not yet) */
  blocksOf(i: number, j: number): { lod: 0 | 1 | 2; triangles: number; group: THREE.Group } | null {
    const b = this.slotAt(i, j)?.blocks;
    return b ? { lod: b.lod, triangles: b.build.triangles, group: b.build.group } : null;
  }

  /** the ground of some tiles, for a landmark's worker (a copy: it's handed over), and the roads of the near ones (sitesBuilder.ts) */
  siteGround(ground: Iterable<string>, roads: Iterable<string>): SiteGround {
    const out: SiteGround = { grids: [], roads: [] };
    for (const k of ground) {
      const s = this.slots.get(k), g = s && this.gridOf(s.i, s.j);
      if (g) out.grids.push({ i: g.i, j: g.j, cells: g.cells, apron: g.apron, heights: g.heights.slice(), coast: g.coast.slice(), shore: g.shore ? g.shore.slice() : null, shoreN: g.shoreN });
    }
    for (const k of roads) { const t = this.slots.get(k)?.near ? this.data.get(k) : null; if (t) out.roads.push(roadLines(t)); }
    return out;
  }

  /** the near tiles' roads, for asking whether a point's on one (siteGround.ts onRoads) */
  *nearRoads(): Generator<RoadLines> { for (const t of this.nearTiles()) yield roadLines(t); }

  /** a near tile's streets as they're drawn (null: not built) */
  streetsOf(i: number, j: number): { group: THREE.Group } | null {
    return this.slotAt(i, j)?.near?.streets ?? null;
  }

  /**
   * What the bare ground is at (x, z), off the streets (for tyres): paved lots and yards, and out of
   * town gravel plains, salt flats, loose sand (beaches, dune fields, the soft ground the map marks),
   * and firm desert between.
   */
  groundKind(x: number, z: number): Ground {
    if (airfieldDist(x, z) < 0 || basePaved(x, z)) return "tarmac";
    if (dunesAt(x, z).share > 0.3) return "dune";
    const [i, j] = tileOf(x, z), g = this.gridOf(i, j), c = this.covers.get(tileKey(i, j));
    if (c) {
      const [paved, green, asphalt, soft] = coverAt(c.tile, c.weights, x, z, this.coverNow) as [number, number, number, number];
      if (asphalt > 0.45) return "tarmac";
      if (paved + asphalt > 0.5) return "paving";
      if (green > 0.5) return "dirt";
      if (soft > 0.4) return "sand";
    }
    if (!g) return "sand";
    const coast = gridCoast(g, x, z), V = g.cells + 1, step = TILE / g.cells;
    const k = Math.min(g.cells, Math.max(0, Math.round((z - j * TILE) / step))) * V + Math.min(g.cells, Math.max(0, Math.round((x - i * TILE) / step)));
    if (coast < 45) return "sand";
    if (g.biome[k * 2 + 1]! > 130) return "sabkha";
    if (g.biome[k * 2]! > 110) return "gravel";
    // (firm ground with soft patches in it)
    return fbm(x / 90 + 5.3, z / 90 + 2.9) > 0.42 ? "sand" : "dirt";
  }
  private readonly coverNow: [number, number, number, number] = [0, 0, 0, 0];

  /** a tile's buildings' physics, patch by patch (null: none, or not drawn) */
  solidsOf(i: number, j: number): PatchSolids | null {
    return this.slotAt(i, j)?.solids ?? null;
  }

  // ---- opened buildings (interiors/) --------------------------------------------------------------------

  /** every tile whose buildings are drawn in full, with the buildings you can go into and their doors */
  *homeTiles(): Generator<{ i: number; j: number; dist: number; homes: Float32Array; doors: Float32Array }> {
    for (const s of this.slots.values()) if (s.homes && s.blocks?.lod === 0 && s.near?.ready) yield { i: s.i, j: s.j, dist: s.dist, homes: s.homes.homes, doors: s.homes.doors };
  }

  /** have an opened building's shell and storeys built (null: its tile's gone, or it can't be) */
  async buildOpen(i: number, j: number, index: number, o: { shell: boolean; storeys: number[]; lite: boolean; focus: number }): Promise<OpenResult | null> {
    const s = this.slotAt(i, j), B = this.blocks;
    if (!s?.near || !B?.open) return null;
    const job = { i, j, index, ...o, drawn: o.shell ? this.drawnJob(s) : null }, r = await B.open(job);
    if (!r?.lost) return r;
    return s.near && this.slots.get(s.key) === s ? B.open({ ...job, drawn: this.drawnJob(s) }) : null;
  }

  /** what a tile's buildings were drawn from (a copy of its ground: it's handed over) */
  private drawnJob(s: Slot): { ground: BlocksGround; roads: Float32Array | null; clear: Float32Array | null; mobile: boolean; sink: number } {
    const g = s.near!.grid, clear = this.clears.get(s.key) ?? null;
    return { ground: { i: g.i, j: g.j, cells: g.cells, apron: g.apron, heights: g.heights.slice(), low: g.low ? g.low.slice() : null }, roads: this.roadsPacked.get(s.key) ?? null, clear: clear ? clear.slice() : null, mobile: this.o.mobile, sink: SINK[0] };
  }

  /**
   * A building opened (`on`: its own walls, roofs and gates taken out of the tile's drawing and the physics, at
   * once) or shut again. `row`: which of `homeTiles`' homes. False if its tile isn't drawn in full any more.
   */
  setOpen(i: number, j: number, row: number, on: boolean): boolean {
    const s = this.slotAt(i, j), H = s?.homes?.homes;
    if (!s || !H || s.blocks?.lod !== 0) return false;
    const at = row * HOME.SIZE, id = H[at + HOME.index]! + 1;
    if (on === s.opened.has(row)) return true;
    if (on) { s.opened.set(row, this.hide(s, row)); s.openedIds.add(id); }
    else { this.unhide(s, row); s.opened.delete(row); s.openedIds.delete(id); }
    this.physics.refresh(this.fine, H[at + HOME.x]!, H[at + HOME.z]!, H[at + HOME.r]! + 30);
    return true;
  }

  /** a building's pieces of its tile's mesh made to draw nothing (what they were, to put back) */
  private hide(s: Slot, row: number): { first: number; idx: Uint32Array | Uint16Array }[] {
    const H = s.homes!.homes, at = row * HOME.SIZE, mesh = s.blocks!.build.group.getObjectByName("buildings") as THREE.Mesh | undefined, ix = mesh?.geometry.index, out: { first: number; idx: Uint32Array | Uint16Array }[] = [];
    if (!ix) return out;
    const a = ix.array as Uint32Array | Uint16Array;
    for (const [f, n] of [[H[at + HOME.first]!, H[at + HOME.count]!], [H[at + HOME.gateFirst]!, H[at + HOME.gateCount]!]] as const) {
      if (!n) continue;
      out.push({ first: f, idx: a.slice(f, f + n) });
      a.fill(a[f]!, f, f + n);
      ix.addUpdateRange(f, n);
    }
    ix.needsUpdate = true;
    return out;
  }
  private unhide(s: Slot, row: number): void {
    const mesh = s.blocks!.build.group.getObjectByName("buildings") as THREE.Mesh | undefined, ix = mesh?.geometry.index;
    if (!ix) return;
    const a = ix.array as Uint32Array | Uint16Array;
    for (const p of s.opened.get(row) ?? []) { a.set(p.idx, p.first); ix.addUpdateRange(p.first, p.idx.length); }
    ix.needsUpdate = true;
  }

  /** the buildings' outlines (n, then n × (x, z), outline after outline) of every tile drawn at lod 0 or 1 (the mini map) */
  *blockOutlines(): Generator<{ i: number; j: number; outlines: Float32Array }> {
    for (const s of this.slots.values()) if (s.outlines && s.blocks && s.blocks.lod < 2) yield { i: s.i, j: s.j, outlines: s.outlines };
  }

  /**
   * Each near tile, for the life layers (traffic, parked cars, people, street lamps): its roads, whether
   * its ground's in and shown, and (its buildings drawn in full) where cars are parked and people gather.
   */
  *lifeTiles(): Generator<{ key: string; i: number; j: number; tile: RealTile; ready: boolean; dist: number; spots: Pick<BlockSpots, "cars" | "people" | "rails"> | null; owner: THREE.Object3D | null; laid: StreetLife | null }> {
    for (const s of this.slots.values()) {
      if (!s.near || s.level === null) continue;
      const t = this.data.get(s.key);
      if (!t) continue;
      const b = s.blocks?.lod === 0 ? s.blocks : null;
      yield { key: s.key, i: s.i, j: s.j, tile: t, ready: s.near.ready, dist: s.dist, spots: b?.spots ?? null, owner: b?.build.group ?? null, laid: s.near.life };
    }
  }

  /** a tile's road signs, planned (roadside/plan.ts: by the streets' worker, from the layout it has) */
  planSigns(tile: RealTile, job: SignsJob): Promise<RoadsidePlan> { return this.streets.signs(tile, job); }

  /** What's mostly built round (x, z): homes, works, or neither (null); undefined: not known yet. */
  usedFor(x: number, z: number): "homes" | "works" | null | undefined {
    const [i, j] = tileOf(x, z), s = this.slotAt(i, j);
    if (!s || (s.uses === undefined && !s.noBlocks && this.blocks)) return undefined;
    const u = s.uses ? useAt(s.uses, i, j, x, z) : USE.other;
    return u === USE.homes ? "homes" : u === USE.works ? "works" : null;
  }

  /** each tile drawn further off, for its street lamps' lights: its roads, and how far it is */
  *farTiles(): Generator<{ key: string; tile: RealTile; dist: number }> {
    for (const s of this.slots.values()) {
      if (s.level === null || s.near?.ready) continue;
      const t = this.data.get(s.key);
      if (t) yield { key: s.key, tile: t, dist: s.dist };
    }
  }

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
    // (as much as there is while you're being put somewhere: nobody's moving)
    if (Math.hypot(focus.x - this.wasAt.x, focus.z - this.wasAt.y) > 300 || Number.isNaN(this.wasAt.x)) this.settling = 10;
    this.wasAt.set(focus.x, focus.z);
    if (this.settling > 0) this.settling = this.isLoaded(focus.x, focus.z) ? 0 : this.settling - dt;
    this.uploads?.update(this.settling > 0 ? 16e6 : this.o.mobile ? 384e3 : 768e3);
    const cam = camera ? camera.position : new THREE.Vector3(focus.x, 0, focus.z);
    // 1. what's wanted (worked out again once the focus has moved a little)
    if (Math.hypot(focus.x - this.lastFocus.x, focus.z - this.lastFocus.y) > 20 || this.slots.size === 0 || this.dirty || this.also?.x !== this.lastAlso?.x || this.also?.z !== this.lastAlso?.z) {
      this.lastAlso = this.also && { ...this.also };
      this.lastFocus.set(focus.x, focus.z);
      this.dirty = false;
      this.plan(focus, bodies);
      this.part("plan", t0);
    }
    // 2. the tiles' data, and the workers' jobs, nearest first
    let tp = performance.now();
    this.feed();
    this.part("feed", tp);
    tp = performance.now();
    this.copied = false;
    this.feedStreets();
    this.feedBlocks();
    this.feedFlora();
    this.part("feedBlocks", tp);
    // 3. this thread's work, nearest first, in the frame's budget (one thing always gets done)
    tp = performance.now();
    const todo = this.work(cam);
    let did = 0, heavy = 0;
    for (const t of todo) {
      if (did > 0 && performance.now() > end) break;
      // (the heavy ones, one a frame at most: a tile's streets, or its buildings in full, made into meshes,
      // 1–7 ms, and their upload when they're first drawn, a few MB)
      if ((t.name.startsWith("streets") || t.name === "blocks0") && heavy++ > 0) continue;
      const s = performance.now();
      t.run();
      this.stats.taskMaxMs = Math.max(this.stats.taskMaxMs, performance.now() - s);
      this.part(t.name, s);
      did++;
    }
    this.part("tasks", tp);
    tp = performance.now();
    // 4. the physics round the bodies
    this.physics.update(bodies, this.fine, () => performance.now() < end);
    this.part("physics", tp);
    // 5. what's shown: a near tile once it's all there, its far self until then
    let near = 0, far = 0, chunks = 0, tris = 0, blockTris = 0;
    const bl = this.stats.blocks;
    bl[0] = bl[1] = bl[2] = 0;
    for (const s of this.slots.values()) {
      const showNear = !!s.near?.ready && (s.level === 0 || !s.far || !this.whole(s, s.far));
      // (a tile's buildings once its ground shows)
      if (s.blocks) {
        const vis = showNear || !!s.far;
        s.blocks.build.group.visible = vis;
        if (vis) { bl[s.blocks.lod]++; blockTris += s.blocks.build.triangles; }
      }
      if (s.near) {
        for (const c of s.near.chunks) if (c.mesh) { c.mesh.visible = showNear; if (showNear) { chunks++; tris += triangles(c.mesh.geometry); } }
        if (s.near.streets) s.near.streets.group.visible = showNear;
        if (s.near.piers?.mesh) s.near.piers.mesh.visible = showNear;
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
    st.fetching = this.fetching.size;
    st.tilesData = this.data.size;
    st.patches = this.physics.stats.patches;
    st.blockTris = blockTris;
    let pending = 0, jobs = 0, bytes = 0, lamps = 0, ft = 0, fj = 0;
    for (const s of this.slots.values()) {
      if (s.pendingFine || s.pendingCoarse) pending++;
      if (s.blocksJob !== null || s.solidsJob) jobs++;
      if (s.blocks) bytes += s.blocks.bytes;
      if (s.lit) lamps += s.lit.count;
      if (s.solids) for (const p of s.solids) if (p) bytes += p.boxes.byteLength + p.tris.byteLength;
      if (s.flora) ft++;
      if (s.floraJob) fj++;
    }
    st.pending = pending; st.blocksPending = jobs; st.blocksMB = bytes / 1048576; st.lamps = lamps;
    st.floraTiles = ft; st.floraPending = fj;
    const ps = this.physics.stats;
    st.blockBodies = ps.blocks; st.blockBoxes = ps.boxes; st.blockAddMs = ps.blockMs; st.blockAddMaxMs = ps.maxBlockMs;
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
    const also = this.also; if (also) for (const w of wantedTiles(also.x, also.z, { ...this.rings, near: Math.min(this.rings.near, 900), far: Math.min(this.rings.far, 2600) }, now)) { const q = wanted.get(w.key); if (!q) wanted.set(w.key, w); else if (w.level < q.level) q.level = w.level; }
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
      if (!s) {
        s = {
          i: w.i, j: w.j, key: w.key, around: Array.from({ length: 9 }, (_, k) => tileKey(w.i + (k % 3) - 1, w.j + Math.floor(k / 3) - 1)), level: w.level, dist: w.dist, near: null, far: null, fineGrid: null, coarseGrid: null, pendingFine: false, pendingCoarse: false,
          blocks: null, cover: null, blocksIn: null, blocksUp: null, blocksJob: null, blocksWant: null, lit: null, lampsIn: null, noBlocks: !this.o.source.buildings?.has(w.key), redraw: false, solids: null, solidsJob: false, needSolids: false, pads: null, paved: null, homes: null, opened: new Map(), openedIds: new Set(), outlines: null, uses: undefined,
          flora: null, floraJob: false, floraSolids: null, merged: null,
        };
        this.slots.set(w.key, s);
        this.slotsAt.set((s.i + 4096) * 8192 + s.j + 4096, s);
        this.fetchCover(w.i, w.j);
      }
      s.level = w.level;
      s.dist = Math.min(tileDistance(focus.x, focus.z, w.i, w.j), also ? tileDistance(also.x, also.z, w.i, w.j) + 200 : Infinity);
    }
    this.order.length = 0;
    for (const s of this.slots.values()) if (wanted.has(s.key)) this.order.push(s); else s.level = null;
    this.order.sort((a, b) => a.dist - b.dist);
    // the buildings' levels (kept a little past the edge), and the physics of them round every body
    const keep = this.o.physicsKeep ?? 760;
    for (const s of this.slots.values()) {
      const at0 = s.blocks?.lod === 0 || s.blocksJob === 0 || s.blocksIn?.arrays.lod === 0;
      s.blocksWant = blockLod(s.level, s.dist, at0 ? 0 : null, this.blockRings);
      // (the building you're in stays, however far off you're looking round from: in hover mode)
      if (s.level === 0 && s.opened.size && bodies[0] && tileDistance(bodies[0].x, bodies[0].z, s.i, s.j) < 60) s.blocksWant = 0;
      s.needSolids = s.level === 0 && bodies.some(b => tileDistance(b.x, b.z, s.i, s.j) <= keep);
      if (s.level !== 0) { s.solids = null; s.pads = s.paved = null; }
      // (a tile's planting let go well beyond the impostors' reach: planted again if it comes near)
      if (s.flora && s.level !== 0 && s.dist > FLORA_KEEP) this.dropFlora(s);
    }
    // (the data of tiles well out of reach is let go)
    const R = this.rings.far + this.rings.hysteresis + 2 * TILE;
    for (const k of this.data.keys()) {
      const [i, j] = k.split("_").map(Number) as [number, number];
      if (tileDistance(focus.x, focus.z, i, j) > R && !this.slots.has(k)) { const t = this.data.get(k); if (t) this.streets.forget(t); this.data.delete(k); this.packed.delete(k); this.roadsPacked.delete(k); }
    }
  }

  /** each tile's land cover, in its own copy of the ground's material (none: bare sand, or not here yet) */
  private readonly covers = new Map<string, { texture: THREE.Texture; wild: THREE.Texture | null; material: THREE.Material; tile: CoverTile; weights: Uint8Array } | null>();
  private fetchCover(i: number, j: number): void {
    const c = this.o.source.cover, k = tileKey(i, j);
    if (!c || !this.o.renderer || !c.tiles.has(k) || this.covers.has(k)) return;
    this.covers.set(k, null);
    c.load(i, j).then(t => {
      // (gone by the time it came: let go)
      if (!t || !this.covers.has(k) || this.disposed) return;
      const weights = coverWeights(t), mask = wildMask(t.i, t.j), texture = coverTexture(weights), wild = mask && wildTexture(mask);
      const material = terrainMaterial(this.o.renderer!, this.time, this.o.mobile, texture, this.shoreLook, wild, streetsTurn(this.data.get(k)?.roads ?? []));
      this.covers.set(k, { texture, wild, material, tile: t, weights });
      // (its meshes drawn so far with the plain one)
      const s = this.slots.get(k);
      for (const c of s?.near?.chunks ?? []) if (c.mesh) c.mesh.material = material;
      if (s?.far) s.far.mesh.material = material;
    }, e => console.warn(`cover ${k}`, e));
  }

  /** is the data of a slot's neighbour (or its own: `around`) here (or known not to be)? Fetch it if not. */
  private haveData(s: Slot, n: number): boolean {
    const k = s.around[n]!, i = s.i + (n % 3) - 1, j = s.j + Math.floor(n / 3) - 1;
    if (!this.listed.has(k) || this.data.has(k)) return true;
    if (!this.fetching.has(k) && this.fetching.size < 8) {
      this.fetching.add(k);
      this.o.source.loadTile(i, j).then(t => {
        this.data.set(k, t);
        // (the paving's laid square to its streets)
        const turn = this.covers.get(k)?.material.userData.coverTurn as { value: THREE.Vector2 } | undefined, a = t && turn ? streetsTurn(t.roads) : 0;
        turn?.value.set(Math.cos(a), Math.sin(a));
      }, e => { console.warn(`tile ${k}`, e); this.data.set(k, null); })
        .finally(() => { this.fetching.delete(k); this.dirty = true; });
    }
    return false;
  }

  /** are a tile's corridors, coast and roads packed? Ask for them if not (its street layout is behind them: the streets' worker's) */
  private pack(k: string): boolean {
    const t = this.data.get(k);
    if (!t || this.packed.has(k)) return true;
    // (several can come in at once: about a millisecond of them a frame, unless you're being put somewhere)
    if (this.packing.has(k) || this.packing.size >= 12 || (this.packMs > 1 && this.settling <= 0)) return false;
    this.packing.add(k);
    const done = (c: Float64Array, roads: Float32Array | null) => {
      this.packing.delete(k);
      if (this.disposed || this.data.get(k) !== t) return;
      const sh = this.o.source.shore ?? null, shore = withBasins(k, t.coast, sh ? t.coast.map(p => pieceKinds(sh, p)) : undefined);
      if (roads) this.roadsPacked.set(k, roads);
      this.packed.set(k, packTile(c, shore.coast, shore.kinds, sh?.byTile.get(k)?.moles));
    };
    // (no roads, no corridors: nothing to ask)
    if (!t.roads.length) { done(new Float64Array(0), null); return true; }
    const t0 = performance.now();
    this.streets.packs(t).then(r => done(r.corridors, r.roads), e => { if (!this.disposed) console.warn(`corridors ${k}`, e); done(new Float64Array(0), null); });
    this.packMs += performance.now() - t0;
    return false;
  }

  /** everything a slot's ground depends on (its own and its neighbours' corridors and coast); null: not all here yet */
  private groundInput(s: Slot): PackedInput | null {
    let ok = true;
    for (let n = 0; n < 9; n++) if (!this.haveData(s, n)) ok = false;
    if (!ok) return null;
    for (const k of s.around) if (!this.pack(k)) ok = false;
    if (!ok) return null;
    const input: PackedInput = { i: s.i, j: s.j, tiles: [], flags: [], density: [] };
    for (const k of s.around) {
      if (this.data.get(k)) input.tiles.push(this.packed.get(k)!);
      input.flags.push(this.flags.get(k) ?? -1);
      input.density.push(this.density.get(k) ?? 0);
    }
    return input;
  }

  /** start the workers on what's wanted, nearest first */
  private feed(): void {
    this.packMs = 0;
    // (the data first, nearest first, so it's here by the time a worker's free)
    for (const s of this.order) {
      if (this.fetching.size >= 8) break;
      if (s.near || s.far) continue;
      for (let n = 0; n < 9; n++) this.haveData(s, n);
    }
    for (const s of this.order) {
      if (this.builder.free <= 0) break;
      const fine = s.level === 0 && !s.near && !s.fineGrid && !s.pendingFine;
      const coarse = s.level === 1 && !s.far && !s.coarseGrid && !s.pendingCoarse && !s.near && !s.fineGrid && !s.pendingFine;
      if (!fine && !coarse) continue;
      const input = this.groundInput(s);
      if (!input) continue;
      const key = s.key;
      if (fine) s.pendingFine = true; else s.pendingCoarse = true;
      this.builder.build({ input, step: fine ? 1 : 16, apron: fine ? 4 : 0, shore: this.fieldN }).then(g => {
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

  /** has a tile's level its streets (or it's none to have)? */
  private whole(s: Slot, l: Laid): boolean {
    return !!l.streets || !this.data.get(s.key)?.roads.length;
  }

  /** does a tile's level want its streets worked out? */
  private bare(s: Slot, l: Laid | null): l is Laid {
    return !!l && !l.streets && !l.back && !l.job && !l.going && !!this.data.get(s.key)?.roads.length;
  }

  /** the tiles round one that have roads (their data's here: its ground was made from it) */
  private beside(s: Slot): RealTile[] { return s.around.flatMap(k => { const t = k === s.key ? null : this.data.get(k); return t?.roads.length ? [t] : []; }); }

  /** start the streets' worker on the tiles that want theirs, nearest first (a near tile's before a far one's as near) */
  private feedStreets(): void {
    while (this.streets.free > 0) {
      let best: Laid | null = null, at: Slot | null = null, lod: 0 | 1 = 0, d = Infinity;
      for (const s of this.order) {
        if (s.dist + 30 >= d) break;
        if (s.level === 0 && this.bare(s, s.near)) { best = s.near; at = s; lod = 0; d = s.dist + 30; }
        // (going far, or far till its near self's all there)
        else if (s.dist + 60 < d && (s.level === 1 || !s.near?.ready) && this.bare(s, s.far)) { best = s.far; at = s; lod = 1; d = s.dist + 60; }
      }
      if (!best || !at) return;
      const into = best, s = at, tile = this.data.get(s.key)!, g = lod === 0 && paintsGround(tile) ? s.near!.grid : null;
      if (g && this.copied) return;
      if (g) this.copied = true;
      into.job = true;
      // (a copy of the ground, for the car parks' paint: it's handed over)
      this.streets.streets(tile, lod, g && { i: g.i, j: g.j, cells: g.cells, apron: g.apron, heights: g.heights.slice() }, this.beside(s)).then(r => {
        into.job = false;
        this.stats.streetsMs = r.ms;
        this.stats.streetsMaxMs = Math.max(this.stats.streetsMaxMs, r.ms);
        into.back = r;
      }, e => {
        if (this.disposed) return;
        // (none, rather than a tile that never comes in)
        console.warn(`streets ${s.key}`, e);
        into.job = false;
        into.streets = finishStreets({ i: s.i, j: s.j, meshes: [], deckTris: new Float32Array(0), laidTris: new Float32Array(0), stats: { ms: 0, triangles: 0, drawCalls: 0, pieces: 0, junctions: 0 } });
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
        const n = s.near;
        for (const c of n.chunks) {
          const d = c.box.distanceToPoint(cam);
          let lod = 0;
          const cur = STEPS.indexOf(c.step);
          while (lod < this.reach.length && d > this.reach[lod]! + (c.mesh && lod < cur ? -25 : 25)) lod++;
          c.want = STEPS[lod]!;
          if (!c.mesh || c.want !== c.step) todo.push({ pri: c.mesh ? d : s.dist - 1, name: `chunk${c.mesh ? c.want : Math.max(c.want, 8)}`, run: () => this.buildChunk(s, c) });
        }
        if (n.back) todo.push({ pri: s.dist + 30, name: "streets0", run: () => this.layNear(n) });
        if (s.level === 0 && !n.piers && this.o.source.shore?.byTile.get(s.key)?.piers.length) todo.push({ pri: s.dist + 35, name: "piers", run: () => this.buildNearPiers(s) });
        if (!n.ready && n.chunks.every(c => c.mesh) && this.whole(s, n)) n.ready = true;
        // going far: its far self made from the fine grid (the same points), then the near one goes
        if (s.level === 1) {
          if (!s.far) todo.push({ pri: s.dist, name: "demote", run: () => { s.far = this.makeFar(s, coarsen(n.grid)); } });
          else if (this.whole(s, s.far)) todo.push({ pri: s.dist, name: "dropNear", run: () => this.dropNear(s) });
        }
      }
      if (s.coarseGrid && !s.far) {
        const g = s.coarseGrid;
        todo.push({ pri: s.dist, name: "makeFar", run: () => { s.far = this.makeFar(s, g); s.coarseGrid = null; } });
      }
      // (a tile's buildings back from the worker: made into meshes; in full (lod 0), one of the heavy jobs)
      if (s.blocksIn && !s.blocksUp) todo.push({ pri: s.dist + 40, name: s.blocksIn.arrays.lod === 0 ? "blocks0" : "blocks", run: () => this.attachBlocks(s) });
      // (and their lamps lit: a far tile's too, so no street's dark till you're in it)
      if (s.lampsIn) { const l = s.lampsIn; todo.push({ pri: s.dist + 41, name: "lamps", run: () => { s.lampsIn = null; this.light(s, l.lamps, l.lod); } }); }
      const f = s.far;
      if (f?.back) todo.push({ pri: s.dist + 60, name: "streets1", run: () => this.layFar(f) });
    }
    return todo.sort((a, b) => a.pri - b.pri);
  }

  private mesh(geo: THREE.BufferGeometry, i: number, j: number, name: string): THREE.Mesh {
    const m = new THREE.Mesh(geo, this.covers.get(tileKey(i, j))?.material ?? this.material);
    m.position.set(i * TILE, 0, j * TILE);
    m.receiveShadow = true;
    m.name = name;
    // (after what stands on it and the streets, which lie clear above it: the ground under them isn't worked out for nothing)
    m.renderOrder = 2;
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
    return { grid: g, chunks, streets: null, back: null, job: false, going: null, piers: null, laying: null, laidDecks: null, deckTris: null, squares: null, decks: [], life: null, ready: false };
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

  /** a near tile's streets, back from the worker */
  private layNear(n: Near): void {
    const r = n.back;
    n.back = null;
    if (!r || n.streets) return;
    n.life = r.life;
    n.squares = r.squares;
    if (r.decks) n.decks.push(r.decks);
    n.laidDecks = r.arrays.deckTris;
    this.setDecks(n);
    this.lay(n, r);
  }

  /** a level's streets made into meshes, sent to the graphics card and then put in the scene */
  private lay(l: Laid, r: StreetResult): void {
    const b = l.going = finishStreets(r.arrays);
    b.group.visible = false;
    this.send(b.group, () => { l.going = null; l.streets = b; this.group.add(b.group); });
  }

  /** a new group's meshes sent to the graphics card, a bit a frame, then `there` (at once where there's no card: the tests) */
  private send(g: THREE.Group, there: () => void): void {
    if (this.uploads) this.uploads.add((g.children as THREE.Mesh[]).map(m => m.geometry), there); else there();
  }

  /** a near tile's piers and jetties (piers.ts), a few a frame */
  private buildNearPiers(s: Slot): void {
    const n = s.near, list = this.o.source.shore?.byTile.get(s.key)?.piers;
    if (!n || n.piers || !list) return;
    const steps = n.laying ??= layPiers(list, s.i, s.j, (x, z) => this.heightAt(x, z), this.o.mobile, this.o.pierClear);
    let p: PierBuild | null = null;
    for (const end = performance.now() + 1.5; !p;) { const r = steps.next(); if (r.done) p = r.value; else if (performance.now() > end) return; }
    n.laying = null;
    const mesh = p.mesh;
    if (mesh) {
      mesh.visible = false;
      const there = () => this.group.add(mesh);
      if (this.uploads) this.uploads.add([mesh.geometry], there); else there();
    }
    n.piers = p;
    if (p.tris.length) n.decks.push(new Decks(p.tris));
    this.setDecks(n);
  }

  /** a near tile's decks for the physics: its bridges' and its piers' */
  private setDecks(n: Near): void {
    const a = n.laidDecks, b = n.piers?.tris;
    if (!a?.length || !b?.length) { n.deckTris = a?.length ? a : b?.length ? b : null; return; }
    const t = (n.deckTris = new Float32Array(a.length + b.length));
    t.set(a);
    t.set(b, a.length);
  }

  /** a far tile's streets, back from the worker */
  private layFar(f: Far): void {
    const r = f.back;
    f.back = null;
    if (!r || f.streets) return;
    this.lay(f, r);
  }

  private makeFar(s: Slot, g: GroundGrid): Far {
    const mesh = this.mesh(gridGeometry(g, 0, 0, g.cells, 1), s.i, s.j, `ground ${s.key} far`);
    this.sea?.write(g);
    return { grid: g, mesh, streets: null, back: null, job: false, going: null };
  }

  private dropNear(s: Slot): void {
    const n = s.near;
    if (!n) return;
    for (const c of n.chunks) if (c.mesh) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); }
    if (n.streets) { this.group.remove(n.streets.group); n.streets.dispose(); }
    n.going?.dispose();
    if (n.piers?.mesh) { this.group.remove(n.piers.mesh); n.piers.mesh.geometry.dispose(); }
    s.near = null;
  }

  private dropFar(s: Slot): void {
    const f = s.far;
    if (!f) return;
    this.group.remove(f.mesh);
    f.mesh.geometry.dispose();
    if (f.streets) { this.group.remove(f.streets.group); f.streets.dispose(); }
    f.going?.dispose();
    s.far = null;
  }

  private drop(s: Slot): void {
    this.dropNear(s);
    this.dropFar(s);
    this.dropBlocks(s);
    this.dropFlora(s);
    const c = this.covers.get(s.key);
    if (c) { c.material.dispose(); c.texture.dispose(); c.wild?.dispose(); }
    this.covers.delete(s.key);
    this.slots.delete(s.key);
    this.slotsAt.delete((s.i + 4096) * 8192 + s.j + 4096);
  }

  // ---- the buildings -----------------------------------------------------------------------------

  /** start the worker on the buildings wanted, nearest first: a tile's new level (once its ground's in), the physics of a tile near a body */
  private feedBlocks(): void {
    const B = this.blocks;
    if (!B || B.free <= 0) return;
    for (const s of this.order) {
      if (s.noBlocks) continue;
      if (B.free <= 0 || this.copied) break;
      const want = s.blocksWant, have = s.blocksIn?.arrays.lod ?? s.blocks?.lod ?? null;
      if (want !== null && s.blocksJob === null && (want !== have || (s.redraw && !s.blocksIn))) {
        const g = want === 2 ? s.far?.grid ?? null : s.near?.grid ?? null;
        if (g) this.startBlocks(s, want, false, g);
      } else if (s.needSolids && !s.solids && !s.solidsJob && s.blocksJob !== 0 && s.near) {
        this.startBlocks(s, 0, true, s.near.grid);
      }
    }
  }

  /** has a worker had its copy of a tile's ground this frame? (a megabyte or more: one a frame, whoever it's for) */
  private copied = false;
  /** each tile's ground cleared for the landmarks (null: none), and the buildings it took out */
  private readonly clears = new Map<string, Float32Array | null>();
  readonly clearedTiles = new Map<string, number>();

  private startBlocks(s: Slot, lod: 0 | 1 | 2, solidsOnly: boolean, g: GroundGrid): void {
    this.copied = true;
    // (a copy of the ground: it's handed over to the worker)
    const ground: BlocksGround = { i: g.i, j: g.j, cells: g.cells, apron: g.apron, heights: g.heights.slice(), low: g.low ? g.low.slice() : null };
    if (solidsOnly) s.solidsJob = true; else s.blocksJob = lod;
    let clear = this.clears.get(s.key);
    if (clear === undefined) this.clears.set(s.key, clear = this.o.clearAt?.(s.i, s.j) ?? null);
    const job = { i: s.i, j: s.j, lod, solidsOnly, mobile: this.o.mobile, sink: SINK[lod], ground, roads: this.roadsPacked.get(s.key) ?? null, outlines: !s.outlines && lod < 2, clear: clear ? clear.slice() : null, furnish: !!this.o.flora };
    this.blocks!.build(job).then(r => {
      if (this.slots.get(s.key) !== s || this.disposed) return;
      if (solidsOnly) s.solidsJob = false; else s.blocksJob = null;
      if (!r) { s.noBlocks = true; return; }
      this.stats.blocksWorkerMs = r.ms;
      this.stats.blocksWorkerMaxMs = Math.max(this.stats.blocksWorkerMaxMs, r.ms);
      if (r.cleared && !this.clearedTiles.has(s.key)) { this.clearedTiles.set(s.key, r.cleared); this.stats.blocksCleared += r.cleared; }
      if (r.solids && !s.solids && s.level === 0) s.solids = r.solids;
      if (r.pads && !s.pads && s.level === 0) s.pads = { tris: r.arrays.pads, squares: r.pads };
      if (r.outlines && !s.outlines) s.outlines = r.outlines;
      if (s.uses === undefined) s.uses = r.uses ?? null;
      if (!solidsOnly) s.blocksIn = r;
    }, e => {
      if (this.slots.get(s.key) !== s || this.disposed) return;
      if (solidsOnly) s.solidsJob = false; else s.blocksJob = null;
      s.noBlocks = true;
      console.warn(`buildings ${s.key}`, e);
    });
  }

  /** a tile's buildings back from the worker made into meshes, in place of the ones it had (if it's still the level wanted, or nearer it) */
  private attachBlocks(s: Slot): void {
    const r = s.blocksIn;
    if (!r || s.level === null || !this.wanted(s, r)) { s.blocksIn = null; return; }
    const t0 = performance.now(), build = s.blocksUp = finishBlocks(r.arrays);
    if (this.o.mobile && this.o.renderer) keepOneCopy(build);
    build.group.visible = false;
    build.group.matrixAutoUpdate = false;
    const mesh = build.group.getObjectByName("buildings") as THREE.Mesh | undefined;
    this.blocksTook(t0);
    // (sent to the graphics card first, a bit a frame: they're the most of a tile)
    if (this.uploads && mesh) this.uploads.add([mesh.geometry], () => this.showBlocks(s, r, build)); else this.showBlocks(s, r, build);
  }

  /** are these buildings the level wanted, or nearer it than the ones a tile has? */
  private wanted(s: Slot, r: BlocksResult): boolean {
    const lod = r.arrays.lod, want = s.blocksWant ?? lod, old = s.blocks;
    return !old || s.redraw || Math.abs(lod - want) < Math.abs(old.lod - want);
  }

  /** (sent) in place of the ones it had, if they're still wanted */
  private showBlocks(s: Slot, r: BlocksResult, build: BlockBuild): void {
    if (s.blocksIn === r) s.blocksIn = null;
    s.blocksUp = null;
    if (s.level === null || !this.wanted(s, r)) { build.dispose(); return; }
    const t0 = performance.now(), lod = r.arrays.lod, old = s.blocks, again = s.redraw && old?.lod === lod;
    s.redraw = false;
    this.group.add(build.group);
    s.cover = r.arrays.covers.length ? coverOf(r.arrays.covers, s.openedIds) : null;
    let bytes = 0;
    const m = r.arrays.mesh;
    if (m) bytes += m.pos.byteLength + m.nor.byteLength + m.col.byteLength + m.fx.byteLength + m.win.byteLength + m.wal.byteLength + m.mat.byteLength + m.idx.byteLength;
    for (const v of Object.values(r.arrays.inst)) if (v) bytes += v.byteLength * (64 / 24);
    if (old) old.build.dispose();
    s.homes = lod === 0 && r.arrays.homes.length ? { homes: r.arrays.homes, doors: r.arrays.doors } : null;
    s.blocks = { lod, build, bytes, spots: again ? old!.spots : lod === 0 ? { cars: r.arrays.spots.cars ?? [], people: r.arrays.spots.people ?? [], rails: r.arrays.spots.rails ?? [] } : null };
    // (drawn again in full while some are open: hidden in the new drawing too; drawn plainer: nobody's in them)
    if (lod === 0) for (const row of [...s.opened.keys()]) s.opened.set(row, this.hide(s, row));
    else { s.opened.clear(); s.openedIds.clear(); }
    if (this.o.lamps) s.lampsIn = { lamps: r.lamps, lod };
    // (the rooftop tanks, AC units and dishes, drawn with the trees: in full only)
    const fl = this.o.flora?.layer;
    if (fl) {
      if (lod === 0 && r.roof?.length) fl.addTile(`${s.key}:roof`, roofInstances(r.roof));
      else fl.removeTile(`${s.key}:roof`);
    }
    this.blocksTook(t0);
  }

  private blocksTook(t0: number): void {
    const ms = performance.now() - t0;
    this.stats.blocksMs = ms;
    this.stats.blocksMaxMs = Math.max(this.stats.blocksMaxMs, ms);
  }

  /**
   * The graphics card has lost everything (a phone does that to a page that's been away): three.js sends it
   * again from what's kept here, but the buildings aren't (keepOneCopy), so they're out of sight till the
   * workers have drawn them again: a second or two, and nobody's moved.
   */
  private lostDrawing(): void {
    for (const s of this.slots.values()) {
      const m = s.blocks?.build.group.getObjectByName("buildings");
      if (m) { m.visible = false; s.redraw = true; }
      // (some on their way there: sent again, from what the worker drew)
      s.blocksUp?.dispose();
      s.blocksUp = null;
    }
  }

  /**
   * A tile's gate and shop lamps, lit: `lamps` as the worker gives them with every drawing (x, height over the ground, z).
   * They're the same lamps however plainly the tile's drawn, so they're put in when it's first seen, far off, and left as
   * they are while it comes near and goes: nothing of them changes on the way, in their glow or in the map of their light.
   * (The few that the fine ground puts elsewhere than the coarse did are put right when it comes in, a tile's width away,
   * a square of the tile at a time; and what was worked out on the fine ground isn't given up for a coarser drawing's.)
   */
  private light(s: Slot, lamps: Float32Array, lod: 0 | 1 | 2): void {
    const L = this.o.lamps, old = s.lit, fine = lod !== 2;
    // (lit already from the fine ground: a coarser drawing's aren't taken for them, and another fine one's are the same)
    if (!L || !s.blocks || (old?.fine && (!fine || old.count === lamps.length / 3))) return;
    const N = LAMP_SQUARES, ground = (x: number, z: number) => this.heightAt(x, z);
    const square = (k: number) => Math.min(N - 1, Math.max(0, Math.floor((lamps[k]! / TILE - s.i) * N))) + N * Math.min(N - 1, Math.max(0, Math.floor((lamps[k + 2]! / TILE - s.j) * N)));
    const fill = new Uint16Array(N * N);
    for (let k = 0; k < lamps.length; k += 3) fill[square(k)]!++;
    const squares: (Float32Array | null)[] = Array.from(fill, n => (n ? new Float32Array(n * 3) : null));
    fill.fill(0);
    for (let k = 0; k < lamps.length; k += 3) {
      const q = square(k), f = squares[q]!, o = fill[q]!++ * 3, x = lamps[k]!, z = lamps[k + 2]!;
      f[o] = x; f[o + 1] = ground(x, z) + lamps[k + 1]!; f[o + 2] = z;
    }
    squares.forEach((f, q) => {
      const was = old?.squares[q] ?? null, key = `${s.key} ${q}`;
      if (!f) { if (was) L.removeGroup(key); return; }
      let same = was?.length === f.length;
      for (let k = 0; same && k < f.length; k += 3) same = Math.abs(was![k]! - f[k]!) <= LAMP_OFF.side && Math.abs(was![k + 2]! - f[k + 2]!) <= LAMP_OFF.side && Math.abs(was![k + 1]! - f[k + 1]!) <= LAMP_OFF.up;
      if (same) squares[q] = was; else L.addGroup(key, f, ground);
    });
    s.lit = lamps.length ? { squares, fine, count: lamps.length / 3 } : null;
  }

  private unlight(s: Slot): void {
    s.lampsIn = null;
    s.lit?.squares.forEach((f, q) => { if (f) this.o.lamps?.removeGroup(`${s.key} ${q}`); });
    s.lit = null;
  }

  private dropBlocks(s: Slot): void {
    s.redraw = false;
    if (s.blocks) { s.blocks.build.dispose(); s.blocks = null; s.cover = null; }
    s.blocksUp?.dispose();
    s.blocksUp = null;
    this.unlight(s);
    this.o.flora?.layer.removeTile(`${s.key}:roof`);
    s.blocksIn = null;
    s.solids = null;
    s.pads = s.paved = null;
    s.homes = null;
    s.opened.clear();
    s.openedIds.clear();
  }

  // ---- the trees and small things -------------------------------------------------------------------

  /** plant the near tiles that aren't yet (once their fine ground's in), nearest first, one a frame (each copies its ground) */
  private feedFlora(): void {
    const F = this.o.flora;
    if (!F || F.builder.free <= 0 || this.copied) return;
    let best: Slot | null = null;
    for (const s of this.slots.values()) {
      if (s.level !== 0 || !s.near || s.flora || s.floraJob) continue;
      if (!best || s.dist < best.dist) best = s;
    }
    if (!best) return;
    const s = best, g = s.near!.grid;
    s.floraJob = this.copied = true;
    let clear = this.clears.get(s.key);
    if (clear === undefined) this.clears.set(s.key, clear = this.o.clearAt?.(s.i, s.j) ?? null);
    const ground = { i: g.i, j: g.j, cells: g.cells, apron: g.apron, heights: g.heights.slice(), road: g.road.slice(), coast: g.coast.slice(), shore: g.shore ? g.shore.slice() : null, shoreN: g.shoreN };
    F.builder.build({ i: s.i, j: s.j, mobile: this.o.mobile, ground, clear: clear ? clear.slice() : null }).then(r => {
      if (this.slots.get(s.key) !== s || this.disposed) return;
      s.floraJob = false;
      this.stats.floraMs = r.ms;
      this.stats.floraMaxMs = Math.max(this.stats.floraMaxMs, r.ms);
      s.flora = r.plan;
      s.floraSolids = r.plan.boxes.length ? patchSolids(s.i, s.j, r.plan.boxes, new Float32Array(0)) : null;
      F.layer.addTile(s.key, r.plan.inst, r.plan.lit);
    }, e => {
      if (this.slots.get(s.key) !== s || this.disposed) return;
      // (left unplanted: tried again when it next comes near)
      s.floraJob = false;
      s.flora = { i: s.i, j: s.j, inst: [], boxes: new Float32Array(0), count: 0, lit: new Float32Array(0) };
      console.warn(`flora ${s.key}`, e);
    });
  }

  private dropFlora(s: Slot): void {
    if (s.flora) this.o.flora?.layer.removeTile(s.key);
    s.flora = null;
    s.floraSolids = null;
    s.merged = null;
  }

  /** a near tile's physics on top of its ground: its buildings', and its trees' trunks */
  private physicsSolids(s: Slot | undefined): PatchSolids | null {
    if (!s) return null;
    const b = s.solids, f = s.level === 0 ? s.floraSolids : null;
    if (!f) return b;
    const m = s.merged;
    if (m && m.b === b && m.f === f) return m.out;
    const out: PatchSolids = f.map((fp, k) => {
      const bp = b?.[k] ?? null;
      if (!fp) return bp;
      if (!bp) return fp;
      const boxes = new Float32Array(bp.boxes.length + fp.boxes.length), boxOf = new Uint16Array(boxes.length / 7);
      boxes.set(bp.boxes);
      boxes.set(fp.boxes, bp.boxes.length);
      if (bp.boxOf) boxOf.set(bp.boxOf);
      return bp.triOf ? { boxes, tris: bp.tris, boxOf, triOf: bp.triOf } : { boxes, tris: bp.tris, boxOf };
    });
    s.merged = { b, f, out };
    return out;
  }

  /** the buildings drawn round a place, as what they hide from it (engine/core/sight.ts) */
  *hiders(x: number, z: number): Generator<Cover> {
    for (let j = Math.floor((z - COVER_FAR) / TILE); j <= Math.floor((z + COVER_FAR) / TILE); j++) for (let i = Math.floor((x - COVER_FAR) / TILE); i <= Math.floor((x + COVER_FAR) / TILE); i++) {
      const s = this.slotAt(i, j);
      if (s?.cover && s.blocks?.build.group.visible) yield s.cover;
    }
  }

  /** what the tiles hold (their grids and geometry; the buildings' too), bytes */
  private memory(): number {
    let b = 0;
    const grid = (g: GroundGrid | null) => (g ? g.heights.byteLength + g.normals.byteLength + g.colors.byteLength + g.biome.byteLength + g.road.byteLength + (g.low?.byteLength ?? 0) + g.coast.byteLength + (g.shore?.byteLength ?? 0) : 0);
    const geo = (m: THREE.Mesh | null) => { if (!m) return 0; let n = 0; for (const a of Object.values(m.geometry.attributes)) n += (a as THREE.BufferAttribute).array.byteLength; return n + (m.geometry.index?.array.byteLength ?? 0); };
    for (const s of this.slots.values()) {
      b += grid(s.near?.grid ?? null) + grid(s.far?.grid ?? null) + grid(s.fineGrid) + grid(s.coarseGrid);
      for (const c of s.near?.chunks ?? []) b += geo(c.mesh);
      b += geo(s.far?.mesh ?? null);
      b += s.blocks?.bytes ?? 0;
    }
    return b;
  }

  /** every tile's grid there is (for the sea's depth) */
  *grids(): Generator<GroundGrid> {
    for (const s of this.slots.values()) { const g = s.far?.grid ?? s.near?.grid; if (g) yield g; }
  }

  /** a tile's grid, if it has one (for the shore fields) */
  gridAt(i: number, j: number): GroundGrid | null { return this.gridOf(i, j); }

  dispose(): void {
    this.disposed = true;
    for (const s of [...this.slots.values()]) this.drop(s);
    this.physics.clear();
    this.builder.dispose();
    this.streets.dispose();
    this.uploads?.dispose();
    this.blocks?.dispose();
    this.o.flora?.builder.dispose();
    this.o.scene.remove(this.group);
    this.material.dispose();
    this.atlas?.dispose();
  }
}

/** the ways the sea lies are looked at again every so many m */
const AGAIN = 60;

/** the sea round the focus: the game's water, told the depth and the coast over WINDOW × WINDOW tiles (past the far ring) */
type SeaChart = { land: THREE.Texture; city: THREE.Texture; landAt: THREE.Vector4; cityAt: THREE.Vector4 };
class RealSea {
  readonly mesh: THREE.Mesh;
  private readonly N = WINDOW * 32;
  private readonly depth: Float32Array;
  private readonly coast: Float32Array;
  private readonly depthTex: THREE.DataTexture;
  private readonly coastTex: THREE.DataTexture;
  private readonly uniforms: Record<string, THREE.IUniform>;
  private ti0 = NaN;
  private tj0 = NaN;
  private stale = false;
  /** which ways there's any sea to be seen (makeWater draws no others), and where that was worked out from */
  private readonly open = new Uint8Array(96);
  private fromX = NaN;
  private fromZ = NaN;
  private fromEdge = 0;

  constructor(private readonly world: RealWorld, private readonly atlas: ShoreAtlas) {
    // (the shore field gives the water's edge, the depth by the shore and the surf where it's in; the
    // coarse grids below, everywhere else)
    this.mesh = makeWater(new Float32Array(4).fill(-20), new Float32Array(4).fill(-3000), 2, 0, 0, 1, SEA, undefined, undefined,
      { glsl: SHORE_GLSL, uniforms: atlas.uniforms as unknown as Record<string, THREE.IUniform> });
    this.uniforms = (this.mesh.material as THREE.ShaderMaterial).uniforms;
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
    this.mesh.userData.open = this.open;
  }

  letGo(from: number, to: number, chart: SeaChart | null, far: number): void {
    const u = this.uniforms; (u.farOut!.value as THREE.Vector2).set(from, to); u.pale!.value = 1 + (dayOnSea() - 1) * far;
    if (chart && u.farLand!.value !== chart.land) { u.farLand!.value = chart.land; u.farCity!.value = chart.city; u.farLandAt!.value = chart.landAt; u.farCityAt!.value = chart.cityAt; }
  }

  /** Look round from (x, z): the ways any tile with sea in it lies, as far as the world's drawn (its edge fades out: fog3d.ts). */
  private lookRound(x: number, z: number): void {
    this.fromX = x; this.fromZ = z;
    this.fromEdge = FOG.fogEdge.value.w;
    this.open.fill(0);
    // (looked round from a little way off next time: every tile counts as that much nearer and wider)
    const slack = AGAIN * 1.5, R = Math.min(this.uniforms.farOut!.value.y < 2e4 ? this.uniforms.farOut!.value.y : 19000, this.fromEdge) + slack, n = this.open.length, turn = Math.PI * 2;
    const [i0, j0] = tileOf(x - R, z - R), [i1, j1] = tileOf(x + R, z + R);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const cx = (i + 0.5) * TILE - x, cz = (j + 0.5) * TILE - z, d = Math.hypot(cx, cz), r = TILE * 0.7072 + slack;
      if (d - r > R || !this.world.seaIn(i, j)) continue;
      if (d <= r) { this.open.fill(1); return; }
      const a = Math.atan2(cz, cx), w = Math.asin(r / d);
      for (let k = Math.floor((a - w) / turn * n); k <= Math.floor((a + w) / turn * n); k++) this.open[((k % n) + n) % n] = 1;
    }
  }

  update(focus: { x: number; z: number }, t: number): void {
    this.uniforms.time!.value = t;
    if (!(Math.hypot(focus.x - this.fromX, focus.z - this.fromZ) < AGAIN) || Math.abs(FOG.fogEdge.value.w - this.fromEdge) > 100) this.lookRound(focus.x, focus.z);
    const [fi, fj] = tileOf(focus.x, focus.z);
    const H = WINDOW / 2;
    if (!(Math.abs(fi - H - this.ti0) >= 2 || Math.abs(fj - H - this.tj0) >= 2 || Number.isNaN(this.ti0))) {
      if (this.stale) { this.depthTex.needsUpdate = this.coastTex.needsUpdate = true; this.stale = false; }
      return;
    }
    // recentred: every tile's grid there is, the bare ground elsewhere
    this.ti0 = fi - H; this.tj0 = fj - H;
    const x0 = this.ti0 * TILE, z0 = this.tj0 * TILE, c = TILE / 32;
    (this.uniforms.gridMin!.value as THREE.Vector2).set(x0, z0);
    this.atlas.recentre(this.ti0, this.tj0, (i, j) => this.world.gridAt(i, j));
    const have = new Set<string>();
    for (const g of this.world.grids()) if (this.write(g)) have.add(tileKey(g.i, g.j));
    // (a tile not in yet: the bare ground every 125 m (the sea floor the far tiles will have, as they
    // will: a flat guess here would show as a square of other water); it's far off, and its own grid comes soon)
    for (let tj = 0; tj < WINDOW; tj++) for (let ti = 0; ti < WINDOW; ti++) {
      const i = this.ti0 + ti, j = this.tj0 + tj;
      if (have.has(tileKey(i, j))) continue;
      for (let b = tj * 32; b < tj * 32 + 32; b += 4) for (let a = ti * 32; a < ti * 32 + 32; a += 4) {
        const x = x0 + (a + 2) * c, z = z0 + (b + 2) * c;
        const h = this.world.heightAt(x, z), d = this.world.coastAt(x, z);
        for (let q = 0; q < 4; q++) { const k = (b + q) * this.N + a; this.depth.fill(h, k, k + 4); this.coast.fill(d, k, k + 4); }
      }
    }
    this.depthTex.needsUpdate = this.coastTex.needsUpdate = true;
  }

  /** a tile's grid into the textures (its 32 × 32 points: the 33rd is the next tile's first) */
  write(g: GroundGrid): boolean {
    this.atlas.write(g);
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

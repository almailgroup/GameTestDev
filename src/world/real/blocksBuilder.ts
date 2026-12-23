/**
 * Real-size Kuwait: where the tiles' buildings are drawn. A dense tile's buildings take 15–60 ms to
 * draw (draw.ts), far more than a frame can spare, so in the game they're drawn in a Web Worker (it
 * reads the buildings' file itself, draws them on the ground it's sent, and sends back plain arrays:
 * this thread only makes the meshes and the physics of them); in the tests, right here.
 */
import { decodeBuildings, type BuildingTile } from "./blocks/decode";
import { drawArrays, planTile, roadFinder, type BlockArrays } from "./blocks/draw";
import { landUse } from "./blocks/landUse";
import type { Plan } from "./blocks/plan";
import { buildShell, buildStorey, type BuiltShell, type BuiltStorey } from "./interiors/build";
import { gridHeight, type GroundGrid } from "./ground";
import { TILE } from "./geo";
import { patchSolids, type PatchSolids } from "./physicsStream";
import { keepClear, unpackPolys } from "./sites";
import { urbanRoads } from "./streets/layout";
import { lampPhase } from "./life/roads";
import type { RealTile, RoadClass } from "./types";
import { fetchRetry } from "./fetchRetry";

/** the ground a tile's buildings stand on: a grid's heights (what the meshes the player sees are made of) */
export interface BlocksGround {
  i: number;
  j: number;
  cells: number;
  apron: number;
  heights: Float32Array;
  /** a far grid's mesh heights (lower by the roads: see ground.ts lowAt), or null */
  low: Float32Array | null;
}

export interface BlocksJob {
  i: number;
  j: number;
  lod: 0 | 1 | 2;
  /** only the physics wanted (drawn at lod 0, the meshes thrown away) */
  solidsOnly: boolean;
  mobile: boolean;
  /** how far foundations go below the lowest ground round a building, m */
  sink: number;
  ground: BlocksGround;
  /** the tile's roads (which way the shops face): packRoads */
  roads: Float32Array | null;
  /** send the buildings' outlines back too (the mini map) */
  outlines: boolean;
  /** the ground the landmarks stand on (sites.ts `suppression`): no building whose outline or lot reaches it is drawn */
  clear?: Float32Array | null;
  /** the trees and the rooftop things are another layer's (flora/): none drawn here, the rooftop ones sent back in `roof` */
  furnish?: boolean;
}

export interface BlocksResult {
  arrays: BlockArrays;
  /**
   * The lamps (gate pillars, shop fronts, minarets): x, how high over the ground it was drawn on, z, of each. The same
   * lamps in the same order at every level of detail: a tile's are lit from as far off as it's seen, and stay as they are when it comes near.
   */
  lamps: Float32Array;
  /** the physics (lod 0), split by the physics patch each piece is on */
  solids: PatchSolids | null;
  /** the outlines (if asked): n, then n × (x, z), outline after outline (world) */
  outlines: Float32Array | null;
  /** how long it took to draw, ms */
  ms: number;
  /** how many buildings were left out for the landmarks */
  cleared?: number;
  /** (a `furnish` job, lod 0) the rooftop tanks, AC units and dishes: kind (0, 1, 2), x, y, z (world), yaw each */
  roof?: Float32Array | null;
  /** what the ground's used for, square by square (blocks/landUse.ts) */
  uses?: Uint8Array | null;
}

/**
 * An opened building (interiors/): its shell and some of its storeys. `drawn`: the job its tile's buildings
 * were drawn by, for the same plan (the ground, the roads, what's cleared); left out once the builder has
 * the plan (`OpenResult.lost`: it hasn't any more, ask again with it).
 */
export interface OpenJob {
  i: number;
  j: number;
  /** its place in the tile (blocks/draw.ts HOME.index) */
  index: number;
  shell: boolean;
  storeys: number[];
  /** simpler furniture (a phone's) */
  lite: boolean;
  /** which bay of its front somebody's come up to (a long parade of shops opens only those round it; −1: all) */
  focus: number;
  drawn: Pick<BlocksJob, "ground" | "roads" | "clear" | "mobile" | "sink"> | null;
}
export interface OpenResult { lost?: boolean; shell: BuiltShell | null; storeys: BuiltStorey[]; ms: number }

export interface BlocksBuilder {
  /** open a building: always the same worker's job, so the plan it made is there for the next storey */
  open?(job: OpenJob): Promise<OpenResult | null>;
  /** how many more jobs it takes now */
  readonly free: number;
  /** a tile's buildings (null: there are none) */
  build(job: BlocksJob): Promise<BlocksResult | null>;
  dispose(): void;
}

/** the road classes, by their number in a packed road */
const CLASSES: RoadClass[] = ["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link", "service"];

/** a tile's road as the worker has it (enough to face the shops and park the cars along the kerbs) */
export interface PackedRoad {
  pts: [number, number][];
  ys: number[];
  width: number;
  cls: RoadClass;
  oneWay: boolean;
  /** on the ground (not a bridge, a tunnel, a flyover or an underpass) */
  flat: boolean;
  roundabout: boolean;
  /** in town: kerbs and pavements beside it (streets/layout.ts) */
  urban: boolean;
  /** its start, its end, is a junction (three or more roads meet there) */
  ja: boolean;
  jb: boolean;
  /** where its street lamps start (life/roads.ts lampPhase) */
  phase: number;
}

/** a tile's roads, flat (count, then each road's n, width, flags, lamp phase and n × (x, z, y)): cheap to send */
export function packRoads(tile: RealTile): Float32Array {
  const urban = urbanRoads(tile), deg = new Map<number, number>();
  for (const nd of tile.nodes) deg.set(nd.id, nd.kind === "edge" ? 0 : nd.degree);
  let n = 1;
  for (const r of tile.roads) n += 4 + r.pts.length * 3;
  const a = new Float32Array(n);
  let o = 0;
  a[o++] = tile.roads.length;
  tile.roads.forEach((r, k) => {
    a[o++] = r.pts.length;
    a[o++] = r.width;
    a[o++] = Math.max(0, CLASSES.indexOf(r.cls)) | (r.oneWay ? 16 : 0) | (!r.bridge && !r.tunnel && r.layer === 0 ? 32 : 0) | (r.roundabout ? 64 : 0)
      | (urban[k] ? 128 : 0) | ((deg.get(r.a) ?? 0) >= 3 ? 256 : 0) | ((deg.get(r.b) ?? 0) >= 3 ? 512 : 0);
    a[o++] = lampPhase(r.way);
    r.pts.forEach(([x, z], q) => { a[o++] = x; a[o++] = z; a[o++] = r.ys[q] ?? 0; });
  });
  return a;
}

export function unpackRoads(a: Float32Array): PackedRoad[] {
  const out: PackedRoad[] = [];
  let o = 1;
  for (let k = 0, n = a[0]!; k < n; k++) {
    const m = a[o++]!, width = a[o++]!, f = a[o++]!, phase = a[o++]!, pts: [number, number][] = new Array(m), ys: number[] = new Array(m);
    for (let q = 0; q < m; q++, o += 3) { pts[q] = [a[o]!, a[o + 1]!]; ys[q] = a[o + 2]!; }
    out.push({ pts, ys, width, cls: CLASSES[f & 15] ?? "residential", oneWay: !!(f & 16), flat: !!(f & 32), roundabout: !!(f & 64), urban: !!(f & 128), ja: !!(f & 256), jb: !!(f & 512), phase });
  }
  return out;
}

/** the ground's height function for a job's grid (a far grid: the lower of its samples and its mesh) */
export function groundOf(g: BlocksGround): (x: number, z: number) => number {
  const grid = g as unknown as GroundGrid;
  if (!g.low) return (x, z) => gridHeight(grid, x, z);
  const low = { ...g, heights: g.low } as unknown as GroundGrid;
  return (x, z) => Math.min(gridHeight(grid, x, z), gridHeight(low, x, z));
}

/** draw a job's buildings (wherever: here, or in the worker) */
export function runBlocks(job: BlocksJob, bt: BuildingTile): BlocksResult {
  const t0 = performance.now();
  let cleared = 0;
  if (job.clear) {
    const { kept, removed } = keepClear(bt.buildings, unpackPolys(job.clear));
    if (removed) { bt = { ...bt, buildings: kept }; cleared = removed; }
  }
  const roads = job.roads ? unpackRoads(job.roads) : undefined;
  // (the buildings face the streets, not the service lanes behind them; the cars along the kerbs keep off both)
  const tile = { i: job.i, j: job.j, roads: roads?.filter(r => r.cls !== "service") } as unknown as Pick<RealTile, "i" | "j"> & Partial<RealTile>;
  const ground = groundOf(job.ground);
  const a = drawArrays(tile, bt, { ground, mobile: job.mobile, sink: job.sink, trees: !job.furnish }, job.lod, roads);
  let roof: Float32Array | null = null;
  if (job.furnish) {
    const ox = job.i * TILE, oz = job.j * TILE, by = [a.inst.tank, a.inst.ac, a.inst.dish];
    roof = new Float32Array(by.reduce((n, v) => n + (v ? (v.length / 6) * 5 : 0), 0));
    let o = 0;
    by.forEach((v, kind) => {
      for (let k = 0; v && k + 6 <= v.length; k += 6) { roof![o++] = kind; roof![o++] = v[k]! + ox; roof![o++] = v[k + 1]!; roof![o++] = v[k + 2]! + oz; roof![o++] = v[k + 3]!; }
    });
    a.inst = {};
  }
  // (what nothing on the other side uses isn't sent: the props' and trees' spots, a solids-only job's meshes)
  a.spots.props = [];
  a.spots.trees = [];
  // (the lamps by their height over this job's ground: a far tile's coarse ground isn't the fine one's, and where it lies is the other side's to say)
  const L = a.spots.lamps, lamps = new Float32Array(L.length * 3);
  for (let k = 0; k < L.length; k++) { lamps[k * 3] = L[k]![0]; lamps[k * 3 + 1] = L[k]![1] - ground(L[k]![0], L[k]![2]); lamps[k * 3 + 2] = L[k]![2]; }
  a.spots.lamps = [];
  if (job.solidsOnly) { a.mesh = null; a.inst = {}; a.triangles = 0; }
  let outlines: Float32Array | null = null;
  if (job.outlines) {
    let n = 0;
    for (const b of bt.buildings) if (b.ring.length >= 3 && b.kind !== "yard") n += 1 + b.ring.length * 2;
    outlines = new Float32Array(n);
    let o = 0;
    for (const b of bt.buildings) {
      if (b.ring.length < 3 || b.kind === "yard") continue;
      outlines[o++] = b.ring.length;
      for (const [x, z] of b.ring) { outlines[o++] = x; outlines[o++] = z; }
    }
  }
  const solids = job.lod === 0 ? patchSolids(job.i, job.j, a.boxes, a.tris, a.boxOf, a.triOf) : null;
  return { arrays: a, lamps, solids, outlines, ms: performance.now() - t0, cleared, roof, uses: landUse(bt) };
}

/** the plans of the buildings opened lately */
const plans = new Map<string, Plan>();
/** build an opened building's shell and storeys (wherever: here, or in the worker) */
export function runOpen(job: OpenJob, bt: BuildingTile): OpenResult {
  const t0 = performance.now(), key = `${job.i}_${job.j}_${job.index}`;
  let p = plans.get(key);
  if (!p && !job.drawn) return { lost: true, shell: null, storeys: [], ms: 0 };
  if (job.drawn && (job.shell || !p)) {
    const d = job.drawn;
    if (d.clear) bt = { ...bt, buildings: keepClear(bt.buildings, unpackPolys(d.clear)).kept };
    const roads = d.roads ? unpackRoads(d.roads).filter(r => r.cls !== "service") : undefined;
    const tile = { i: job.i, j: job.j, roads } as unknown as Pick<RealTile, "i" | "j"> & Partial<RealTile>;
    p = planTile(tile, bt, { ground: groundOf(d.ground), mobile: d.mobile, sink: d.sink }, roadFinder(tile), job.index)[job.index]?.plan ?? undefined;
    if (!p) return { shell: null, storeys: [], ms: 0 };
    plans.delete(key);
    plans.set(key, p);
    if (plans.size > 24) plans.delete(plans.keys().next().value!);
  }
  const ox = job.i * TILE, oz = job.j * TILE, storeys: BuiltStorey[] = [];
  const shell = job.shell ? buildShell(p!, ox, oz) : null;
  for (const s of job.storeys) { const b = buildStorey(p!, s, ox, oz, job.lite, job.focus); if (b) storeys.push(b); }
  return { shell, storeys, ms: performance.now() - t0 };
}

/** the buffers of an opened building's result to hand over */
export function openTransferables(r: OpenResult): Transferable[] {
  const t: ArrayBufferLike[] = [];
  const geo = (g: BlockArrays["mesh"]) => { if (g) t.push(g.pos.buffer, g.nor.buffer, g.col.buffer, g.fx.buffer, g.win.buffer, g.wal.buffer, g.mat.buffer, g.idx.buffer); };
  if (r.shell) geo(r.shell.outer);
  for (const s of r.storeys) {
    geo(s.outer);
    t.push(s.walk.free.buffer);
    for (const a of [s.inner, s.glass]) if (a) t.push(a.pos.buffer, a.nor.buffer, a.col.buffer, a.uv.buffer, a.surf.buffer, a.lit.buffer, a.idx.buffer);
  }
  return t as Transferable[];
}

/** the buffers a result can hand over rather than copy */
export function transferables(r: BlocksResult): Transferable[] {
  const a = r.arrays, t: ArrayBufferLike[] = [a.boxes.buffer, a.tris.buffer, r.lamps.buffer];
  if (a.mesh) t.push(a.mesh.pos.buffer, a.mesh.nor.buffer, a.mesh.col.buffer, a.mesh.fx.buffer, a.mesh.win.buffer, a.mesh.wal.buffer, a.mesh.mat.buffer, a.mesh.idx.buffer);
  t.push(a.homes.buffer, a.doors.buffer);
  for (const v of Object.values(a.inst)) if (v) t.push(v.buffer);
  if (r.outlines) t.push(r.outlines.buffer);
  if (r.roof) t.push(r.roof.buffer);
  for (const p of r.solids ?? []) if (p) { t.push(p.boxes.buffer, p.tris.buffer); if (p.boxOf) t.push(p.boxOf.buffer); if (p.triOf) t.push(p.triOf.buffer); }
  return t as Transferable[];
}

/** draws each job here and now (the tests, and anywhere without workers) */
export class InlineBlocks implements BlocksBuilder {
  free = 4;
  private readonly cache = new Map<string, Promise<BuildingTile | null>>();
  constructor(private readonly load: (i: number, j: number) => Promise<BuildingTile | null>) {}
  async build(job: BlocksJob): Promise<BlocksResult | null> {
    const k = `${job.i}_${job.j}`;
    let p = this.cache.get(k);
    if (!p) { p = this.load(job.i, job.j).catch(() => null); this.cache.set(k, p); if (this.cache.size > 48) this.cache.delete(this.cache.keys().next().value!); }
    const bt = await p;
    return bt ? runBlocks(job, bt) : null;
  }
  async open(job: OpenJob): Promise<OpenResult | null> {
    const bt = await this.load(job.i, job.j).catch(() => null);
    return bt ? runOpen(job, bt) : null;
  }
  dispose(): void { this.cache.clear(); }
}

/** a worker (or two) drawing the buildings, each taking a couple of jobs at a time */
export class WorkerBlocks implements BlocksBuilder {
  private readonly workers: { w: Worker; busy: number }[] = [];
  private readonly waiting = new Map<number, { resolve: (r: never) => void; reject: (e: Error) => void; worker: { busy: number } }>();
  private next = 1;
  private static readonly PER = 2;

  constructor(base: string, count: number) {
    for (let k = 0; k < count; k++) {
      const w = new Worker(new URL("./blocksWorker.ts", import.meta.url), { type: "module" });
      const slot = { w, busy: 0 };
      w.onmessage = (e: MessageEvent<{ id: number; result?: BlocksResult | OpenResult | null; error?: string }>) => {
        const p = this.waiting.get(e.data.id);
        if (!p) return;
        this.waiting.delete(e.data.id);
        p.worker.busy--;
        if (e.data.error) p.reject(new Error(e.data.error));
        else p.resolve((e.data.result ?? null) as never);
      };
      w.onerror = e => console.error("buildings worker", e.message);
      // (absolute: a relative base like "./assets/real/" would resolve against the worker's own
      // URL, /assets/<chunk>.js in a build, and every fetch would 404)
      w.postMessage({ type: "init", base: absoluteBase(base) });
      this.workers.push(slot);
    }
  }

  get free(): number {
    let n = 0;
    for (const s of this.workers) n += WorkerBlocks.PER - s.busy;
    return n;
  }

  build(job: BlocksJob): Promise<BlocksResult | null> {
    const slot = this.workers.reduce((a, b) => (b.busy < a.busy ? b : a));
    slot.busy++;
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject, worker: slot });
      // (the ground's heights are handed over: the caller sends a copy)
      const t: Transferable[] = [job.ground.heights.buffer as ArrayBuffer];
      if (job.ground.low) t.push(job.ground.low.buffer as ArrayBuffer);
      slot.w.postMessage({ type: "job", id, job }, t);
    });
  }

  open(job: OpenJob): Promise<OpenResult | null> {
    const slot = this.workers[0]!, id = this.next++;
    slot.busy++;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject, worker: slot });
      const g = job.drawn?.ground, t: Transferable[] = g ? [g.heights.buffer as ArrayBuffer] : [];
      if (g?.low) t.push(g.low.buffer as ArrayBuffer);
      slot.w.postMessage({ type: "open", id, job }, t);
    });
  }

  dispose(): void {
    for (const s of this.workers) s.w.terminate();
    for (const p of this.waiting.values()) p.reject(new Error("disposed"));
    this.waiting.clear();
  }
}

/** a tile's buildings' file, fetched and read (null: none) */
/** `base` resolved against the page, so a worker fetches the same files the page would. */
export function absoluteBase(base: string, page: string | undefined = globalThis.location?.href): string {
  if (!page) return base;
  return new URL(base, page).href;
}

export async function fetchBuildings(base: string, i: number, j: number): Promise<BuildingTile | null> {
  try {
    const r = await fetchRetry(`${base}buildings/${i}_${j}.bin`);
    return r.ok ? decodeBuildings(await r.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

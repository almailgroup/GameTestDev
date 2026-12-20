/**
 * Real-size Kuwait: where the tiles' buildings are drawn. A dense tile's buildings take 15–60 ms to
 * draw (draw.ts), far more than a frame can spare, so in the game they're drawn in a Web Worker (it
 * reads the buildings' file itself, draws them on the ground it's sent, and sends back plain arrays:
 * this thread only makes the meshes and the physics of them); in the tests, right here.
 */
import { decodeBuildings, type BuildingTile } from "./blocks/decode";
import { drawArrays, type BlockArrays } from "./blocks/draw";
import { gridHeight, type GroundGrid } from "./ground";
import { patchSolids, type PatchSolids } from "./physicsStream";
import type { RealTile } from "./types";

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
}

export interface BlocksResult {
  arrays: BlockArrays;
  /** the lamps (gate pillars, shop fronts, minarets): x, y, z each */
  lamps: Float32Array;
  /** the physics (lod 0), split by the physics patch each piece is on */
  solids: PatchSolids | null;
  /** the outlines (if asked): n, then n × (x, z), outline after outline (world) */
  outlines: Float32Array | null;
  /** how long it took to draw, ms */
  ms: number;
}

export interface BlocksBuilder {
  /** how many more jobs it takes now */
  readonly free: number;
  /** a tile's buildings (null: there are none) */
  build(job: BlocksJob): Promise<BlocksResult | null>;
  dispose(): void;
}

/** a tile's roads' points, flat (count, then each road's n and n × (x, z)): cheap to send */
export function packRoads(tile: RealTile): Float32Array {
  let n = 1;
  for (const r of tile.roads) n += 1 + r.pts.length * 2;
  const a = new Float32Array(n);
  let o = 0;
  a[o++] = tile.roads.length;
  for (const r of tile.roads) { a[o++] = r.pts.length; for (const [x, z] of r.pts) { a[o++] = x; a[o++] = z; } }
  return a;
}

function unpackRoads(a: Float32Array): { pts: [number, number][] }[] {
  const out: { pts: [number, number][] }[] = [];
  let o = 1;
  for (let k = 0, n = a[0]!; k < n; k++) {
    const m = a[o++]!, pts: [number, number][] = new Array(m);
    for (let q = 0; q < m; q++, o += 2) pts[q] = [a[o]!, a[o + 1]!];
    out.push({ pts });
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
  const tile = { i: job.i, j: job.j, roads: job.roads ? unpackRoads(job.roads) : undefined } as Pick<RealTile, "i" | "j"> & Partial<RealTile>;
  const a = drawArrays(tile, bt, { ground: groundOf(job.ground), mobile: job.mobile, sink: job.sink }, job.lod);
  // (what nothing on the other side uses isn't sent: the props' and trees' spots, a solids-only job's meshes)
  a.spots.props = [];
  a.spots.trees = [];
  const L = a.spots.lamps, lamps = new Float32Array(L.length * 3);
  for (let k = 0; k < L.length; k++) { lamps[k * 3] = L[k]![0]; lamps[k * 3 + 1] = L[k]![1]; lamps[k * 3 + 2] = L[k]![2]; }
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
  const solids = job.lod === 0 ? patchSolids(job.i, job.j, a.boxes, a.tris) : null;
  return { arrays: a, lamps, solids, outlines, ms: performance.now() - t0 };
}

/** the buffers a result can hand over rather than copy */
export function transferables(r: BlocksResult): Transferable[] {
  const a = r.arrays, t: ArrayBufferLike[] = [a.boxes.buffer, a.tris.buffer, r.lamps.buffer];
  if (a.mesh) t.push(a.mesh.pos.buffer, a.mesh.nor.buffer, a.mesh.col.buffer, a.mesh.fx.buffer, a.mesh.win.buffer, a.mesh.idx.buffer);
  for (const v of Object.values(a.inst)) if (v) t.push(v.buffer);
  if (r.outlines) t.push(r.outlines.buffer);
  for (const p of r.solids ?? []) if (p) t.push(p.boxes.buffer, p.tris.buffer);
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
  dispose(): void { this.cache.clear(); }
}

/** a worker (or two) drawing the buildings, each taking a couple of jobs at a time */
export class WorkerBlocks implements BlocksBuilder {
  private readonly workers: { w: Worker; busy: number }[] = [];
  private readonly waiting = new Map<number, { resolve: (r: BlocksResult | null) => void; reject: (e: Error) => void; worker: { busy: number } }>();
  private next = 1;
  private static readonly PER = 2;

  constructor(base: string, count: number) {
    for (let k = 0; k < count; k++) {
      const w = new Worker(new URL("./blocksWorker.ts", import.meta.url), { type: "module" });
      const slot = { w, busy: 0 };
      w.onmessage = (e: MessageEvent<{ id: number; result?: BlocksResult | null; error?: string }>) => {
        const p = this.waiting.get(e.data.id);
        if (!p) return;
        this.waiting.delete(e.data.id);
        p.worker.busy--;
        if (e.data.error) p.reject(new Error(e.data.error));
        else p.resolve(e.data.result ?? null);
      };
      w.onerror = e => console.error("buildings worker", e.message);
      w.postMessage({ type: "init", base });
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

  dispose(): void {
    for (const s of this.workers) s.w.terminate();
    for (const p of this.waiting.values()) p.reject(new Error("disposed"));
    this.waiting.clear();
  }
}

/** a tile's buildings' file, fetched and read (null: none) */
export async function fetchBuildings(base: string, i: number, j: number): Promise<BuildingTile | null> {
  try {
    const r = await fetch(`${base}buildings/${i}_${j}.bin`);
    return r.ok ? decodeBuildings(await r.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

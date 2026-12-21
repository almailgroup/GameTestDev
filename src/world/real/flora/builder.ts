/**
 * Real-size Kuwait: where a tile's trees and small things are planted (plan.ts). A dense tile takes
 * 40–200 ms to plan, so in the game it's done in a Web Worker (it fetches the tile's streets, buildings
 * and land cover itself, plants them on the ground it's sent, and sends back plain arrays); in the
 * tests, right here.
 */
import { gridCoast, gridHeight, type GroundGrid } from "../ground";
import { TILE } from "../geo";
import { decodeTile } from "../tiles";
import { decodeBuildings, type BuildingTile } from "../blocks/decode";
import { decodeCover, type CoverTile } from "../cover";
import { unpackPolys } from "../sites";
import { decodeInfra, type InfraTile } from "../infra/data";
import type { RealTile } from "../types";
import { planFlora, type FloraPlan, type PlanGround } from "./plan";
import { fetchRetry } from "../fetchRetry";

/** the ground a tile's planting stands on: its fine grid's heights, road distances and coast */
export interface FloraGround {
  i: number;
  j: number;
  cells: number;
  apron: number;
  heights: Float32Array;
  road: Uint8Array;
  coast: Float32Array;
  shore: Uint8Array | null;
  shoreN: number;
}

export interface FloraJob {
  i: number;
  j: number;
  mobile: boolean;
  ground: FloraGround;
  /** the landmarks' ground (sites.ts suppression), or null */
  clear: Float32Array | null;
}

export interface FloraResult { plan: FloraPlan; ms: number }

export interface FloraBuilder {
  /** how many more jobs it takes now */
  readonly free: number;
  build(job: FloraJob): Promise<FloraResult>;
  dispose(): void;
}

/** what a tile's planting is made from (fetched, or read from disk in the tests) */
export interface FloraSource {
  tile(i: number, j: number): Promise<RealTile | null>;
  buildings(i: number, j: number): Promise<BuildingTile | null>;
  cover(i: number, j: number): Promise<CoverTile | null>;
  /** the outskirts' infrastructure (infra/data.ts: the ground the trees keep off), if any */
  infra?(i: number, j: number): Promise<InfraTile | null>;
}

/** a job's ground, as the planter asks it */
export function groundOf(g: FloraGround): PlanGround {
  const grid = g as unknown as GroundGrid, step = TILE / g.cells, V = g.cells + 1;
  return {
    height: (x, z) => gridHeight(grid, x, z),
    coast: (x, z) => gridCoast(grid, x, z),
    road: (x, z) => {
      const a = Math.round((x - g.i * TILE) / step), b = Math.round((z - g.j * TILE) / step);
      return a < 0 || b < 0 || a >= V || b >= V ? 255 : g.road[b * V + a]!;
    },
  };
}

/** plan a job's tile (wherever: here, or in the worker) */
export async function runFlora(job: FloraJob, src: FloraSource): Promise<FloraResult> {
  const [tile, buildings, cover, infra] = await Promise.all([src.tile(job.i, job.j), src.buildings(job.i, job.j), src.cover(job.i, job.j), src.infra?.(job.i, job.j) ?? null]);
  const t0 = performance.now();
  const keep = infra ? { rings: infra.keep, segs: infra.segs } : null;
  const plan = planFlora({ i: job.i, j: job.j, tile, buildings, cover, ground: groundOf(job.ground), mobile: job.mobile, clear: job.clear ? unpackPolys(job.clear) : null, keep });
  return { plan, ms: performance.now() - t0 };
}

async function bytes(url: string): Promise<ArrayBuffer | null> {
  try {
    const r = await fetchRetry(url);
    return r.ok ? await r.arrayBuffer() : null;
  } catch {
    return null;
  }
}

/** a file read (null: there's none: a missing file may come back as a page, not a 404) */
async function read<T>(b: ArrayBuffer | null, decode: (b: ArrayBuffer) => T | Promise<T>): Promise<T | null> {
  if (!b) return null;
  try { return await decode(b); } catch { return null; }
}

/** the files, fetched from `base` (the real world's folder: …/assets/real/) */
export function fetchSource(base: string): FloraSource {
  return {
    tile: async (i, j) => read(await bytes(`${base}tiles/${i}_${j}.bin`), decodeTile),
    buildings: async (i, j) => read(await bytes(`${base}buildings/${i}_${j}.bin`), decodeBuildings),
    cover: async (i, j) => read(await bytes(`${base}cover/${i}_${j}.bin`), decodeCover),
    infra: async (i, j) => read(await bytes(`${base}infra/${i}_${j}.bin`), decodeInfra),
  };
}

/** the buffers a result can hand over rather than copy */
export function transferables(r: FloraResult): Transferable[] {
  return [r.plan.boxes.buffer, r.plan.lit.buffer, ...r.plan.inst.map(a => a.buffer)] as Transferable[];
}

/** plans each job here and now (the tests, and anywhere without workers) */
export class InlineFlora implements FloraBuilder {
  free = 2;
  constructor(private readonly src: FloraSource) {}
  build(job: FloraJob): Promise<FloraResult> { return runFlora(job, this.src); }
  dispose(): void {}
}

/** a worker planting the tiles, two jobs at a time */
export class WorkerFlora implements FloraBuilder {
  private readonly w: Worker;
  private busy = 0;
  private next = 1;
  private readonly waiting = new Map<number, { resolve: (r: FloraResult) => void; reject: (e: Error) => void }>();

  constructor(base: string) {
    this.w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    this.w.onmessage = (e: MessageEvent<{ id: number; result?: FloraResult; error?: string }>) => {
      const p = this.waiting.get(e.data.id);
      if (!p) return;
      this.waiting.delete(e.data.id);
      this.busy--;
      if (e.data.error || !e.data.result) p.reject(new Error(e.data.error ?? "no result"));
      else p.resolve(e.data.result);
    };
    this.w.onerror = e => console.error("flora worker", e.message);
    // (absolute: a relative base would resolve against the worker's own URL)
    this.w.postMessage({ type: "init", base: globalThis.location ? new URL(base, globalThis.location.href).href : base });
  }

  get free(): number { return 2 - this.busy; }

  build(job: FloraJob): Promise<FloraResult> {
    this.busy++;
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      // (the ground's arrays are handed over: the caller sends copies)
      const t: Transferable[] = [job.ground.heights.buffer as ArrayBuffer, job.ground.road.buffer as ArrayBuffer];
      this.w.postMessage({ type: "job", id, job }, t);
    });
  }

  dispose(): void {
    this.w.terminate();
    for (const p of this.waiting.values()) p.reject(new Error("disposed"));
    this.waiting.clear();
  }
}

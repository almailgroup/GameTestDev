/**
 * Real-size Kuwait: the landmarks and sites built in a worker of their own. A big one's builder takes
 * 20 to 200 ms, and its parts can't be cut any finer from outside; but all it knows of the world is
 * its Kit and what it asks of the ground (siteBuilders.ts SiteCtx), so it's sent the ground and the
 * roads round it, and sends back its meshes as plain arrays (kit/Kit.ts KitPart) and what it wrote
 * down: solids, lamps, trees, props, flags, parked cars, sounds, the places people gather. RealSites.ts
 * only makes the meshes of them (and builds here, a part a frame, where there are no workers).
 */
import { CAR_SPOTS, type CarSpot } from "../env/carSpots";
import { JET_SPOTS, type JetSpot } from "../env/Jets";
import { FLAG_SPOTS, type FlagSpot } from "../env/flagSpots";
import { PROP_SPOTS, type PropSpot } from "../env/propSpots";
import { SKY_SPOTS, type SkySpot } from "../env/skySpots";
import { SOUND_SPOTS, type SoundSpot } from "../env/soundSpots";
import { TREE_SPOTS, type TreeSpot } from "../env/treeSpots";
import { Kit, type KitPart, type KitSolid } from "../kit/Kit";
import { newLife, type Life } from "../kit/lib/places";
import { tileKey, tileOf } from "./geo";
import { bareCoast, bareHeight, gridCoast, gridHeight, SEA, type GroundGrid } from "./ground";
import { builderOf, type SiteCtx } from "./siteBuilders";
import { onRoads, reaches, type SiteGround } from "./siteGround";
import { sitePoint, type Site } from "./sites";
import { TerrainGrid } from "./tiles";
import type { RealIndex } from "./types";

export interface SiteJob { site: Site; /** its frame's 0, world */ y: number; ground: SiteGround }

export interface SiteResult {
  parts: KitPart[];
  /** x, z, w, d, y0, y1, yaw, piece each */
  solids: Float64Array;
  life: Life;
  pierTop?: number;
  /** the ground it makes of its own: its triangles, world */
  floor: Float32Array;
  trees: TreeSpot[]; props: PropSpot[]; flags: FlagSpot[]; sky: SkySpot[]; jets: JetSpot[]; cars: CarSpot[]; sounds: SoundSpot[];
  /** tiles it asked about whose ground (or roads) it wasn't sent: it had the bare ground there (no roads). If they're to be had, it's asked for again with them */
  missing: { ground: string[]; roads: string[] };
  ms: number;
}

/** what a site's builder is told of the world, in its own frame */
export function siteCtx(s: Site, y: number, life: Life, w: { heightAt(x: number, z: number): number; coastAt(x: number, z: number): number; onRoad?(x: number, z: number, r: number): boolean }): SiteCtx {
  const k = s.scale;
  return {
    site: s, life, sea: (SEA - y) / k, floor: [],
    ground: (u, v) => { const [x, z] = sitePoint(s, u * k, v * k); return (w.heightAt(x, z) - y) / k; },
    coast: (u, v) => { const [x, z] = sitePoint(s, u * k, v * k); return w.coastAt(x, z); },
    onRoad: (u, v, r) => { const [x, z] = sitePoint(s, u * k, v * k); return w.onRoad?.(x, z, r) ?? false; },
  };
}

/** a site's builder run in its frame, a part at a time (a builder that's a generator stops after each) */
export function siteSteps(kit: Kit, c: SiteCtx, y: number): Generator<void, void, unknown> {
  const s = c.site, all = function* (): Generator<void, void, unknown> { const parts = builderOf(s)!(kit, c); if (parts) yield* parts; };
  return kit.steps(s.x, y, s.z, s.yaw, all(), s.scale);
}

/** build a site where there's no page (its signs left for the page to letter) */
export function runSite(job: SiteJob, terrain: (x: number, z: number) => number, flags: ReadonlyMap<string, number>): SiteResult {
  const t0 = performance.now(), { site: s, y, ground } = job, solids: KitSolid[] = [], life = newLife();
  const grids = new Map(ground.grids.map(g => [tileKey(g.i, g.j), g as GroundGrid])), roads = new Set(ground.roads.map(r => tileKey(r.i, r.j)));
  const noGround = new Set<string>(), noRoads = new Set<string>();
  const at = <T>(x: number, z: number, there: (g: GroundGrid) => T, bare: (flag: number) => T): T => {
    const k = tileKey(...tileOf(x, z)), g = grids.get(k);
    if (g) return there(g);
    noGround.add(k);
    return bare(flags.get(k) ?? -1);
  };
  const ctx = siteCtx(s, y, life, {
    heightAt: (x, z) => at(x, z, g => gridHeight(g, x, z), f => bareHeight(terrain(x, z), f)),
    coastAt: (x, z) => at(x, z, g => gridCoast(g, x, z), f => bareCoast(terrain(x, z), f)),
    onRoad: (x, z, r) => {
      const [i, j] = tileOf(x, z);
      for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) if (reaches(a, b, x, z, r) && !roads.has(tileKey(a, b))) noRoads.add(tileKey(a, b));
      return onRoads(ground.roads, x, z, r);
    },
  });
  const lists = [TREE_SPOTS, PROP_SPOTS, FLAG_SPOTS, SKY_SPOTS, JET_SPOTS, CAR_SPOTS, SOUND_SPOTS] as { list: unknown[] }[], was = lists.map(l => l.list.length);
  const kit = new Kit(`site ${s.id}`, b => solids.push(b), 96, [s.x, s.z]), pictures = Kit.pictures;
  Kit.pictures = false;
  try {
    const steps = siteSteps(kit, ctx, y);
    while (!steps.next().done);
  } finally { Kit.pictures = pictures; }
  // (what it wrote down, taken off the lists; whose it is, the page knows)
  const [trees, props, flagsDown, sky, jets, cars, sounds] = lists.map((l, k) => l.list.splice(was[k]!).map(p => (l === (SOUND_SPOTS as { list: unknown[] }) ? p : { ...(p as object), owner: null })));
  const flat = new Float64Array(solids.length * 8);
  solids.forEach((q, k) => flat.set([q.x, q.z, q.w, q.d, q.y0, q.y1, q.yaw, q.piece ?? 0], k * 8));
  return { parts: [...kit.parts()], solids: flat, life, pierTop: ctx.pierTop, floor: new Float32Array(ctx.floor ?? []), trees, props, flags: flagsDown, sky, jets, cars, sounds, missing: { ground: [...noGround], roads: [...noRoads] }, ms: performance.now() - t0 } as unknown as SiteResult;
}

export function siteTransferables(r: SiteResult): Transferable[] {
  const t: ArrayBufferLike[] = [r.solids.buffer, r.floor.buffer];
  for (const p of r.parts) for (const a of [p.pos, p.nor, p.col, p.fx, p.uv, p.tree, p.idx]) if (a) t.push(a.buffer);
  return t as Transferable[];
}

export interface SitesBuilder {
  /** how many more sites it takes now */
  readonly free: number;
  build(job: SiteJob): Promise<SiteResult>;
  dispose(): void;
}

export type SitesMessage =
  | { type: "init"; terrain: RealIndex["terrain"]; heights: Float32Array; ground: RealIndex["ground"] }
  | { type: "site"; id: number; job: SiteJob };

export class WorkerSites implements SitesBuilder {
  private readonly w: Worker;
  private readonly waiting = new Map<number, { resolve: (r: SiteResult) => void; reject: (e: Error) => void }>();
  private next = 1;

  constructor(grid: TerrainGrid, index: RealIndex) {
    this.w = new Worker(new URL("./sitesWorker.ts", import.meta.url), { type: "module" });
    this.w.onmessage = (e: MessageEvent<{ id: number; result?: SiteResult; error?: string }>) => {
      const p = this.waiting.get(e.data.id);
      this.waiting.delete(e.data.id);
      if (e.data.result) p?.resolve(e.data.result); else p?.reject(new Error(e.data.error));
    };
    this.w.onerror = e => console.error("sites worker", e.message);
    this.w.postMessage({ type: "init", terrain: grid.index, heights: grid.heights, ground: index.ground } satisfies SitesMessage);
  }

  get free(): number { return 2 - this.waiting.size; }

  build(job: SiteJob): Promise<SiteResult> {
    const id = this.next++, give: Transferable[] = [];
    for (const g of job.ground.grids) { give.push(g.heights.buffer as ArrayBuffer, g.coast.buffer as ArrayBuffer); if (g.shore) give.push(g.shore.buffer as ArrayBuffer); }
    return new Promise((resolve, reject) => { this.waiting.set(id, { resolve, reject }); this.w.postMessage({ type: "site", id, job } satisfies SitesMessage, give); });
  }

  dispose(): void {
    this.w.terminate();
    for (const p of this.waiting.values()) p.reject(new Error("disposed"));
    this.waiting.clear();
  }
}

/**
 * Real-size Kuwait: where the tiles' streets are worked out: their layout and the ground's corridors
 * (streets.ts), the meshes and what goes with them (what's underfoot, the physics' squares), the street
 * lamps, walks and crossings (life/roads.ts), the road signs (roadside/plan.ts). All of it hangs on a
 * tile's layout, so one worker does it, each tile sent once and kept there with its layout: tens of
 * milliseconds a tile that mustn't hold up a frame. In the tests, right here.
 */
import { archSpots, type ArchSpot } from "./season/arches";
import { Decks } from "./decks";
import { gridHeight, packCorridors, type GroundGrid } from "./ground";
import { crossingsOf, lampPosts, walksOf, type LampPost, type TileCrossing, type Walk } from "./life/roads";
import { packRoads } from "./packedRoads";
import { streetSquares } from "./physicsStream";
import { planRoadside, type PlanInput, type RoadsidePlan } from "./roadside/plan";
import { streetArrays, streetCorridors, type StreetArrays } from "./streets";
import { CLASSES, NODE_KINDS, POINT_KINDS, TerrainGrid } from "./tiles";
import type { RealIndex, RealTile, TileRoad } from "./types";

/** a near tile's fine ground (a copy: it's handed over), for the car parks' bays painted on it */
export type StreetGround = Pick<GroundGrid, "i" | "j" | "cells" | "apron" | "heights">;

/** what the other workers want of a tile's roads: the corridors they make in the ground (ground.ts packTile), and the roads for the buildings (packedRoads.ts) */
export interface StreetPacks { corridors: Float64Array; roads: Float32Array }

/** what the life layers want of a tile's streets (life/RealLife.ts) */
export interface StreetLife { lamps: LampPost[]; walks: Walk[]; crossings: TileCrossing[]; /** where the season's arches would stand (season/arches.ts) */ arches: ArchSpot[] }

/** a tile's streets, worked out */
export interface StreetResult {
  arrays: StreetArrays;
  /** near only: its surfaces filed for asking what's underfoot, split for the physics (physicsStream.ts), and its life */
  decks: Decks | null;
  squares: (Float32Array | null)[] | null;
  life: StreetLife | null;
  ms: number;
}

/** the signs' plan, asked for: all but the tile */
export type SignsJob = Omit<PlanInput, "tile" | "outlines"> & { /** the buildings' outlines, flat: each one's n, then n × (x, z) */ outlines?: Float32Array | null };

export interface StreetsBuilder {
  /** how many more tiles' streets it takes now */
  readonly free: number;
  packs(tile: RealTile): Promise<StreetPacks>;
  /** `near`: the tiles round it (those there are), whose roads reach into it */
  streets(tile: RealTile, lod: 0 | 1, ground: StreetGround | null, near?: readonly RealTile[]): Promise<StreetResult>;
  signs(tile: RealTile, job: SignsJob): Promise<RoadsidePlan>;
  /** a tile's data let go of */
  forget(tile: RealTile): void;
  dispose(): void;
}

type Height = (x: number, z: number) => number;

/** does a tile's paint need its fine ground? (only the car parks' bays lie on it) */
export const paintsGround = (tile: RealTile): boolean => tile.areas.some(a => a.kind === "parking");

export const runPacks = (tile: RealTile, ground: Height): StreetPacks => ({ corridors: packCorridors(streetCorridors(tile, ground)), roads: packRoads(tile) });

export function runStreets(tile: RealTile, lod: 0 | 1, ground: Height, fine: StreetGround | null, mobile: boolean, near: readonly RealTile[] = []): StreetResult {
  const t0 = performance.now();
  const g = fine as GroundGrid | null, arrays = streetArrays(tile, g ? { ground, mobile, surface: (x, z) => gridHeight(g, x, z) } : { ground, mobile }, lod, near);
  if (lod) return { arrays, decks: null, squares: null, life: null, ms: performance.now() - t0 };
  // (both in one array: streets.ts)
  const all = new Float32Array(arrays.deckTris.buffer as ArrayBuffer);
  return {
    arrays, decks: all.length ? new Decks(all) : null, squares: arrays.laidTris.length ? streetSquares(tile.i, tile.j, arrays.laidTris) : null,
    life: { lamps: lampPosts(tile, mobile), walks: walksOf(tile), crossings: crossingsOf(tile), arches: archSpots(tile, mobile) }, ms: performance.now() - t0,
  };
}

export function runSigns(tile: RealTile, job: SignsJob): RoadsidePlan {
  const { outlines, ...rest } = job, rings: [number, number][][] = [];
  for (let p = 0; outlines && p < outlines.length;) {
    const n = outlines[p++]!, ring: [number, number][] = [];
    for (let q = 0; q < n; q++, p += 2) ring.push([outlines[p]!, outlines[p + 1]!]);
    rings.push(ring);
  }
  return planRoadside({ ...rest, tile, outlines: outlines ? rings : undefined });
}

/** the buffers of a result to hand over */
export function streetTransferables(r: StreetResult): Transferable[] {
  const t = new Set<ArrayBufferLike>([r.arrays.deckTris.buffer]);
  for (const m of r.arrays.meshes) for (const a of [m.pos, m.nor, m.col, m.road, m.s, m.stripe, m.idx, m.parts]) if (a) t.add(a.buffer);
  if (r.decks) { t.add(r.decks.start.buffer); t.add(r.decks.items.buffer); }
  for (const s of r.squares ?? []) if (s) t.add(s.buffer);
  return [...t] as Transferable[];
}

// ---- a tile, flat ----------------------------------------------------------------------------------

/** a tile as two flat things (a copy of its thousands of little arrays, one by one, takes this thread a few ms) */
export interface PackedStreets { n: Float64Array; text: string[] }

export function packStreets(t: RealTile): PackedStreets {
  let size = 9;
  const ring = (r: readonly unknown[]) => { size += 1 + r.length * 2; };
  for (const c of t.coast) ring(c);
  for (const a of t.areas) { size += 2; ring(a.ring); }
  for (const r of t.roads) size += 13 + r.pts.length * 3;
  size += t.nodes.length * 7 + t.points.length * 4;
  const n = new Float64Array(size), text: string[] = [], known = new Map<string, number>();
  let o = 0;
  // (0: none; else the text's place and one)
  const word = (s: string | undefined) => { if (s === undefined) return 0; let k = known.get(s); if (k === undefined) known.set(s, k = text.push(s)); return k; };
  const put = (r: readonly (readonly [number, number])[]) => { n[o++] = r.length; for (const p of r) { n[o++] = p[0]; n[o++] = p[1]; } };
  for (const v of [t.i, t.j, t.ground, t.coast.length, t.roads.length, t.nodes.length, t.points.length, t.areas.length]) n[o++] = v;
  for (const c of t.coast) put(c);
  for (const r of t.roads) {
    n[o++] = r.way; n[o++] = CLASSES.indexOf(r.cls); n[o++] = word(r.name); n[o++] = word(r.nameAr); n[o++] = word(r.ref); n[o++] = r.width; n[o++] = r.lanes; n[o++] = r.speed;
    n[o++] = (r.oneWay ? 1 : 0) | (r.bridge ? 2 : 0) | (r.tunnel ? 4 : 0) | (r.roundabout ? 8 : 0); n[o++] = r.layer; n[o++] = r.a; n[o++] = r.b;
    n[o++] = r.pts.length;
    r.pts.forEach((p, k) => { n[o++] = p[0]; n[o++] = p[1]; n[o++] = r.ys[k]!; });
  }
  for (const d of t.nodes) { n[o++] = d.id; n[o++] = d.x; n[o++] = d.z; n[o++] = d.y; n[o++] = NODE_KINDS.indexOf(d.kind); n[o++] = d.signals ? 1 : 0; n[o++] = d.degree; }
  for (const p of t.points) { n[o++] = POINT_KINDS.indexOf(p.kind); n[o++] = p.x; n[o++] = p.z; n[o++] = word(p.name); }
  for (const a of t.areas) { n[o++] = word(a.kind); n[o++] = word(a.name); put(a.ring); }
  return { n: o === size ? n : n.slice(0, o), text };
}

export function unpackStreets({ n, text }: PackedStreets): RealTile {
  let o = 8;
  const word = (k: number) => (k ? text[k - 1] : undefined);
  const ring = () => { const out: [number, number][] = new Array(n[o++]!); for (let k = 0; k < out.length; k++, o += 2) out[k] = [n[o]!, n[o + 1]!]; return out; };
  const times = <T>(k: number, f: () => T): T[] => { const out: T[] = new Array(k); for (let q = 0; q < k; q++) out[q] = f(); return out; };
  const coast = times(n[3]!, ring);
  const roads = times(n[4]!, () => {
    const name = word(n[o + 2]!), nameAr = word(n[o + 3]!), ref = word(n[o + 4]!), f = n[o + 8]!, k = n[o + 12]!, pts: [number, number][] = new Array(k), ys: number[] = new Array(k);
    const r: TileRoad = {
      way: n[o]!, cls: CLASSES[n[o + 1]!]!, width: n[o + 5]!, lanes: n[o + 6]!, oneWay: !!(f & 1), speed: n[o + 7]!, bridge: !!(f & 2), tunnel: !!(f & 4), layer: n[o + 9]!, roundabout: !!(f & 8), pts, ys, a: n[o + 10]!, b: n[o + 11]!,
    };
    if (name !== undefined) r.name = name;
    if (nameAr !== undefined) r.nameAr = nameAr;
    if (ref !== undefined) r.ref = ref;
    o += 13;
    for (let q = 0; q < k; q++, o += 3) { pts[q] = [n[o]!, n[o + 1]!]; ys[q] = n[o + 2]!; }
    return r;
  });
  const nodes = times(n[5]!, () => { o += 7; return { id: n[o - 7]!, x: n[o - 6]!, z: n[o - 5]!, y: n[o - 4]!, kind: NODE_KINDS[n[o - 3]!]!, signals: n[o - 2] === 1, degree: n[o - 1]! }; });
  const points = times(n[6]!, () => { o += 4; const name = word(n[o - 1]!), p = { kind: POINT_KINDS[n[o - 4]!]!, x: n[o - 3]!, z: n[o - 2]! }; return name === undefined ? p : { ...p, name }; });
  const areas = times(n[7]!, () => { const kind = word(n[o++]!) ?? "", name = word(n[o++]!), r = ring(); return name === undefined ? { kind, ring: r } : { kind, name, ring: r }; });
  return { i: n[0]!, j: n[1]!, ground: n[2] as 0 | 1 | 2, coast, roads, nodes, points, areas };
}

// ---- where it's done -------------------------------------------------------------------------------

/** works each job out at once (tests, and anywhere without workers) */
export class InlineStreets implements StreetsBuilder {
  free = 4;
  constructor(private readonly ground: Height, private readonly mobile: boolean) {}
  async packs(tile: RealTile): Promise<StreetPacks> { return runPacks(tile, this.ground); }
  async streets(tile: RealTile, lod: 0 | 1, ground: StreetGround | null, near?: readonly RealTile[]): Promise<StreetResult> { return runStreets(tile, lod, this.ground, ground, this.mobile, near); }
  async signs(tile: RealTile, job: SignsJob): Promise<RoadsidePlan> { return runSigns(tile, job); }
  forget(): void {}
  dispose(): void {}
}

/** what the worker's told */
export type StreetsMessage =
  | { type: "init"; terrain: RealIndex["terrain"]; heights: Float32Array; mobile: boolean }
  | { type: "tile"; tile: number; data: PackedStreets }
  | { type: "forget"; tile: number }
  | { type: "packs"; id: number; tile: number }
  | { type: "streets"; id: number; tile: number; lod: 0 | 1; ground: StreetGround | null; near: number[] }
  | { type: "signs"; id: number; tile: number; job: SignsJob };

/** a worker of its own, taking the jobs in turn */
export class WorkerStreets implements StreetsBuilder {
  private readonly w: Worker;
  private readonly waiting = new Map<number, { resolve: (r: never) => void; reject: (e: Error) => void; streets: boolean }>();
  /** the tiles it has, by their number there */
  private readonly sent = new Map<RealTile, number>();
  private next = 1;
  private busy = 0;
  /** (the rest wait here, where the nearest can still go first) */
  private static readonly PER = 2;

  constructor(grid: TerrainGrid, mobile: boolean) {
    const w = (this.w = new Worker(new URL("./streetsWorker.ts", import.meta.url), { type: "module" }));
    w.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const p = this.waiting.get(e.data.id);
      if (!p) return;
      this.waiting.delete(e.data.id);
      if (p.streets) this.busy--;
      if (e.data.error !== undefined) { p.reject(new Error(e.data.error)); return; }
      const r = e.data.result as StreetResult;
      // (its class doesn't come over with it)
      if (p.streets && r.decks) r.decks = Decks.from(r.decks);
      p.resolve(r as never);
    };
    w.onerror = e => console.error("streets worker", e.message);
    this.send({ type: "init", terrain: grid.index, heights: grid.heights, mobile });
  }

  get free(): number { return WorkerStreets.PER - this.busy; }

  private send(m: StreetsMessage, transfer: Transferable[] = []): void { this.w.postMessage(m, transfer); }

  /** the tile's number there (sent, the first time) */
  private tile(t: RealTile): number {
    let n = this.sent.get(t);
    if (n === undefined) {
      this.sent.set(t, n = this.next++);
      const data = packStreets(t);
      this.send({ type: "tile", tile: n, data }, [data.n.buffer as ArrayBuffer]);
    }
    return n;
  }

  private ask<T>(streets: boolean, make: (id: number) => [StreetsMessage, Transferable[]?]): Promise<T> {
    const id = this.next++;
    if (streets) this.busy++;
    return new Promise<T>((resolve, reject) => { this.waiting.set(id, { resolve, reject, streets }); this.send(...make(id)); });
  }

  packs(tile: RealTile): Promise<StreetPacks> { const t = this.tile(tile); return this.ask(false, id => [{ type: "packs", id, tile: t }]); }
  streets(tile: RealTile, lod: 0 | 1, ground: StreetGround | null, near: readonly RealTile[] = []): Promise<StreetResult> {
    const t = this.tile(tile), n = near.map(q => this.tile(q));
    return this.ask(true, id => [{ type: "streets", id, tile: t, lod, ground, near: n }, ground ? [ground.heights.buffer as ArrayBuffer] : []]);
  }
  signs(tile: RealTile, job: SignsJob): Promise<RoadsidePlan> { const t = this.tile(tile); return this.ask(false, id => [{ type: "signs", id, tile: t, job }]); }

  forget(tile: RealTile): void {
    const n = this.sent.get(tile);
    if (n !== undefined) { this.sent.delete(tile); this.send({ type: "forget", tile: n }); }
  }

  dispose(): void {
    this.w.terminate();
    for (const p of this.waiting.values()) p.reject(new Error("disposed"));
    this.waiting.clear();
    this.sent.clear();
  }
}

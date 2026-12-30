/**
 * Real-size Kuwait: reading the street tiles, the coarse height grid and the overview
 * (public/assets/real/, built by tools/kuwait/build_streets.py from OpenStreetMap,
 * © OpenStreetMap contributors, ODbL 1.0). What the tiles mean: types.ts.
 *
 * A tile's file, `tiles/{i}_{j}.bin`, little-endian throughout:
 *
 *   header, 32 bytes:  u32 magic "RKT1" (0x31544B52) · u16 version (1) · i16 i · i16 j · u8 ground · u8 0
 *                      · u16 strings · u16 nodes · u16 roads · u16 points · u16 areas · u16 coast pieces
 *                      · u32 road points (all roads) · u32 ring points (all areas, then all coast pieces)
 *   strings:           each u16 byte length + UTF-8. A string field below is an index: 0 none, k the k-th.
 *   nodes, 16 bytes:   u32 id · u16 x · u16 z · i16 y (cm) · u8 kind (junction, end, edge, roundabout)
 *                      · u8 flags (1 signals) · u16 degree · u16 0
 *   roads, 24 bytes:   u32 way · u8 class (CLASSES) · u8 flags (1 one-way, 2 bridge, 4 tunnel, 8 roundabout)
 *                      · i8 layer · u8 lanes · u16 width (cm) · u16 speed (cm/s) · u16 name · u16 nameAr
 *                      · u16 ref · u16 a · u16 b (indices into this tile's nodes) · u16 point count
 *   road points:       for each road in turn, 6 bytes a point: u16 x · u16 z · i16 y (cm)
 *   points, 8 bytes:   u8 kind (POINT_KINDS) · u8 0 · u16 x · u16 z · u16 name
 *   areas, 6 bytes:    u16 kind (a string) · u16 name · u16 point count
 *   coast, 2 bytes:    u16 point count
 *   ring points:       4 bytes a point: u16 x · u16 z (the areas' rings, then the coast's pieces)
 *
 * x and z are in 1/64 m from the tile's corner (i·TILE, j·TILE), 0 … 64000: so a point on a tile's edge
 * is exactly the same number in both tiles (an edge node is the same id, x, z and y on both sides).
 *
 * `overview.bin`: u32 magic "RKO1" (0x314F4B52) · u16 version (1) · u16 strings · u32 roads · the
 * strings (as above) · each road: u8 class · u8 0 · u16 name · u16 ref · u16 point count, then i32 x,
 * i32 z a point (world decimetres).
 *
 * `terrain.bin`: int16 cm, row by row (z) from (x0, z0), `n` points a row, `m` rows, `cell` m apart
 * (index.json `terrain`). TerrainGrid.heightAt is bilinear between them, the tool's `height_at` step
 * for step: the roads' heights were laid on it.
 */
import { grade } from "./military/base/ground";
import { roundBends } from "./bends";
import { levelRoads } from "./level";
import { TILE } from "./geo";
import type { NodeKind, PointKind, RealIndex, RealTile, RoadClass, TileArea, TileNode, TilePoint, TileRoad } from "./types";
import { fetchRetry } from "./fetchRetry";
import { islandRise, scrubPlot } from "./wildLand";

const BASE = `${import.meta.env?.BASE_URL ?? "/"}assets/real/`;

/** the road classes, in the files' order */
export const CLASSES: readonly RoadClass[] = [
  "motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street",
  "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link", "service",
];
export const NODE_KINDS: readonly NodeKind[] = ["junction", "end", "edge", "roundabout"];
export const POINT_KINDS: readonly PointKind[] = ["street_lamp", "crossing", "bus_stop", "speed_camera", "motorway_junction", "turning_circle", "stop", "give_way"];
export const TILE_MAGIC = 0x31544b52, OVERVIEW_MAGIC = 0x314f4b52;
/** 1/64 m: the files' unit for x and z */
const Q = 1 / 64;

async function get(url: string): Promise<Response | null> {
  try {
    const r = await fetchRetry(url);
    return r.ok ? r : null;
  } catch {
    return null;
  }
}

/** the index of every tile (null: the tiles aren't there) */
export async function loadIndex(base = BASE): Promise<RealIndex | null> {
  const r = await get(`${base}index.json`);
  return r ? (await r.json()) as RealIndex : null;
}

/** one tile (null: no such tile) */
export async function loadTile(i: number, j: number, base = BASE): Promise<RealTile | null> {
  const r = await get(`${base}tiles/${i}_${j}.bin`);
  if (!r) return null;
  // (the two halves of decodeTile, a frame allowed between: this runs while you drive)
  const t = roundBends(mappedTile(await r.arrayBuffer()));
  await new Promise(done => setTimeout(done));
  return levelRoads(t);
}

function view(bytes: ArrayBuffer | ArrayBufferView): DataView {
  return bytes instanceof ArrayBuffer ? new DataView(bytes) : new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

const utf8 = new TextDecoder();

function readStrings(dv: DataView, off: number, n: number): [(string | undefined)[], number] {
  const out: (string | undefined)[] = [undefined];
  for (let k = 0; k < n; k++) {
    const len = dv.getUint16(off, true);
    out.push(utf8.decode(new Uint8Array(dv.buffer, dv.byteOffset + off + 2, len)));
    off += 2 + len;
  }
  return [out, off];
}

/** a tile from its file's bytes, its roads' bends rounded (bends.ts) and level where they share their asphalt (level.ts; pure: no fetching) */
export const decodeTile = (bytes: ArrayBuffer | ArrayBufferView): RealTile => levelRoads(roundBends(mappedTile(bytes)));

/** the same with its roads as they're mapped, in straight pieces from point to point */
export function mappedTile(bytes: ArrayBuffer | ArrayBufferView): RealTile {
  const dv = view(bytes);
  if (dv.getUint32(0, true) !== TILE_MAGIC) throw new Error("not a street tile");
  if (dv.getUint16(4, true) !== 1) throw new Error("unknown street tile version");
  const i = dv.getInt16(6, true), j = dv.getInt16(8, true), ground = dv.getUint8(10) as 0 | 1 | 2;
  const ns = dv.getUint16(12, true), nn = dv.getUint16(14, true), nr = dv.getUint16(16, true);
  const np = dv.getUint16(18, true), na = dv.getUint16(20, true), nc = dv.getUint16(22, true);
  const ox = i * TILE, oz = j * TILE;
  let [str, off] = readStrings(dv, 32, ns);

  const nodes: TileNode[] = new Array(nn);
  for (let k = 0; k < nn; k++, off += 16) {
    nodes[k] = {
      id: dv.getUint32(off, true), x: ox + dv.getUint16(off + 4, true) * Q, z: oz + dv.getUint16(off + 6, true) * Q,
      y: dv.getInt16(off + 8, true) / 100, kind: NODE_KINDS[dv.getUint8(off + 10)]!, signals: (dv.getUint8(off + 11) & 1) !== 0,
      degree: dv.getUint16(off + 12, true),
    };
  }
  const roads: TileRoad[] = new Array(nr);
  let p = off + nr * 24;
  for (let k = 0; k < nr; k++, off += 24) {
    const fl = dv.getUint8(off + 5), n = dv.getUint16(off + 22, true);
    const pts: [number, number][] = new Array(n), ys: number[] = new Array(n);
    for (let m = 0; m < n; m++, p += 6) {
      pts[m] = [ox + dv.getUint16(p, true) * Q, oz + dv.getUint16(p + 2, true) * Q];
      ys[m] = dv.getInt16(p + 4, true) / 100;
    }
    const r: TileRoad = {
      way: dv.getUint32(off, true), cls: CLASSES[dv.getUint8(off + 4)]!, width: dv.getUint16(off + 8, true) / 100,
      lanes: dv.getUint8(off + 7), oneWay: (fl & 1) !== 0, speed: dv.getUint16(off + 10, true) / 100,
      bridge: (fl & 2) !== 0, tunnel: (fl & 4) !== 0, layer: dv.getInt8(off + 6), roundabout: (fl & 8) !== 0,
      pts, ys, a: nodes[dv.getUint16(off + 18, true)]!.id, b: nodes[dv.getUint16(off + 20, true)]!.id,
    };
    const name = str[dv.getUint16(off + 12, true)], nameAr = str[dv.getUint16(off + 14, true)], ref = str[dv.getUint16(off + 16, true)];
    if (name !== undefined) r.name = name;
    if (nameAr !== undefined) r.nameAr = nameAr;
    if (ref !== undefined) r.ref = ref;
    roads[k] = r;
  }
  off = p;
  const points: TilePoint[] = new Array(np);
  for (let k = 0; k < np; k++, off += 8) {
    const pt: TilePoint = { kind: POINT_KINDS[dv.getUint8(off)]!, x: ox + dv.getUint16(off + 2, true) * Q, z: oz + dv.getUint16(off + 4, true) * Q };
    const name = str[dv.getUint16(off + 6, true)];
    if (name !== undefined) pt.name = name;
    points[k] = pt;
  }
  const areaHead = off, coastHead = off + na * 6;
  p = coastHead + nc * 2;
  const ring = (n: number): [number, number][] => {
    const out: [number, number][] = new Array(n);
    for (let m = 0; m < n; m++, p += 4) out[m] = [ox + dv.getUint16(p, true) * Q, oz + dv.getUint16(p + 2, true) * Q];
    return out;
  };
  const areas: TileArea[] = new Array(na);
  for (let k = 0; k < na; k++) {
    const h = areaHead + k * 6;
    const a: TileArea = { kind: str[dv.getUint16(h, true)] ?? "", ring: ring(dv.getUint16(h + 4, true)) };
    const name = str[dv.getUint16(h + 2, true)];
    if (name !== undefined) a.name = name;
    // (an orchard on the map that's scrub in fact: no palms in rows)
    if (a.kind === "farmland" && a.ring[0] && scrubPlot(a.ring[0][0], a.ring[0][1], 3)) a.kind = "scrub";
    areas[k] = a;
  }
  const coast: [number, number][][] = new Array(nc);
  for (let k = 0; k < nc; k++) coast[k] = ring(dv.getUint16(coastHead + k * 2, true));
  if (p !== dv.byteLength) throw new Error(`street tile ${i}_${j}: ${dv.byteLength - p} bytes left over`);
  return { i, j, ground, coast, roads, nodes, points, areas };
}

/** the coarse height grid: the bare ground's height anywhere (before the roads are laid) */
export class TerrainGrid {
  /** heights: m, row by row (z) from (x0, z0), index.n a row */
  constructor(readonly index: RealIndex["terrain"], readonly heights: Float32Array) {}
  static async load(index: RealIndex, base = BASE): Promise<TerrainGrid> {
    const r = await get(`${base}terrain.bin`);
    if (!r) throw new Error("no terrain.bin");
    return TerrainGrid.fromBytes(index.terrain, await r.arrayBuffer());
  }
  /** from terrain.bin's bytes */
  static fromBytes(index: RealIndex["terrain"], bytes: ArrayBuffer | ArrayBufferView): TerrainGrid {
    const dv = view(bytes), n = index.n * index.m;
    if (dv.byteLength !== n * 2) throw new Error("terrain.bin doesn't match the index");
    const h = new Float32Array(n);
    for (let k = 0; k < n; k++) h[k] = dv.getInt16(k * 2, true) / 100;
    // (the air base's plot, graded level)
    grade(index, h);
    return new TerrainGrid(index, h);
  }
  /** the bare ground's height, m (the same sampler the tool laid the roads' heights by: bilinear, clamped at the grid's edges) */
  heightAt(x: number, z: number): number {
    const { x0, z0, cell, n, m } = this.index, h = this.heights;
    const fx = Math.min(Math.max((x - x0) / cell, 0), n - 1), fz = Math.min(Math.max((z - z0) / cell, 0), m - 1);
    const c = Math.min(Math.floor(fx), n - 2), r = Math.min(Math.floor(fz), m - 2);
    const tx = fx - c, tz = fz - r, k = r * n + c;
    const y = (h[k]! * (1 - tx) + h[k + 1]! * tx) * (1 - tz) + (h[k + n]! * (1 - tx) + h[k + n + 1]! * tx) * tz;
    // (an island too small for the grid: no roads on it to have been laid by it)
    return Math.max(y, islandRise(x, z));
  }
}

/** every road from motorways to tertiary streets, simplified (for the map screen and the mini map) */
export interface RealOverview {
  roads: { cls: RoadClass; name?: string; ref?: string; pts: [number, number][] }[];
}

/** the overview from overview.bin's bytes */
export function decodeOverview(bytes: ArrayBuffer | ArrayBufferView): RealOverview {
  const dv = view(bytes);
  if (dv.getUint32(0, true) !== OVERVIEW_MAGIC) throw new Error("not a street overview");
  const ns = dv.getUint16(6, true), nr = dv.getUint32(8, true);
  let [str, off] = readStrings(dv, 12, ns);
  const roads: RealOverview["roads"] = new Array(nr);
  for (let k = 0; k < nr; k++) {
    const n = dv.getUint16(off + 6, true);
    const r: RealOverview["roads"][number] = { cls: CLASSES[dv.getUint8(off)]!, pts: new Array(n) };
    const name = str[dv.getUint16(off + 2, true)], ref = str[dv.getUint16(off + 4, true)];
    if (name !== undefined) r.name = name;
    if (ref !== undefined) r.ref = ref;
    off += 8;
    for (let m = 0; m < n; m++, off += 8) r.pts[m] = [dv.getInt32(off, true) / 10, dv.getInt32(off + 4, true) / 10];
    roads[k] = r;
  }
  return { roads };
}

export async function loadOverview(base = BASE): Promise<RealOverview | null> {
  const r = await get(`${base}overview.bin`);
  return r ? decodeOverview(await r.arrayBuffer()) : null;
}

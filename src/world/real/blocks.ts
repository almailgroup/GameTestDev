/**
 * Real-size Kuwait: a tile's buildings, as meshes, physics and the spots later layers furnish
 * (public/assets/real/buildings/, built by tools/kuwait/build_buildings.py from OpenStreetMap,
 * © OpenStreetMap contributors, ODbL 1.0).
 *
 * What's in a tile: every OSM building outline (its kind from its tags, its storeys), kept clear of the
 * streets' carriageways and pavements and of each other; a walled yard round every house, its gate on
 * the street; and where OSM maps nothing, generated lots behind the pavements of every street that has
 * a town round it: villas with their walls, gates, mazallat and diwaniyas, Hawalli-style apartment
 * blocks over shops, the city's offices, warehouses and workshops in the industrial areas, walled farms
 * with greenhouses; in every block group a neighbourhood mosque, a pocket park and a corner baqala, in
 * every suburb a co-op; mosques, schools, fuel stations, malls where OSM maps the place but not the
 * building. Every building is in the tile its outline's centroid is in (it may reach a little over).
 *
 * A tile's file, `buildings/{i}_{j}.bin`, little-endian throughout:
 *
 *   header, 32 bytes:  u32 magic "RKB1" (0x31424B52) · u16 version (1) · i16 i · i16 j · u16 strings
 *                      · u32 buildings · u32 points · (zero to 32)
 *   strings:           each u16 byte length + UTF-8; a name below is an index: 0 none, k the k-th
 *   buildings, 20 bytes each: u8 kind (KINDS) · u8 storeys · u16 height (dm; 0: from the storeys)
 *                      · u8 flags (FLAG) · u8 gate (the lot's edge with the gate: edge k runs from lot
 *                      point k to k + 1; 255 none) · u8 outline points · u8 lot points · u16 name · u16 0
 *                      · u32 seed (an OSM building's way id) · u32 block group (0 none)
 *   points:            4 bytes a point: i16 x · i16 z, 1/16 m from the tile's corner (i·TILE, j·TILE):
 *                      each building's outline, then its lot (the yard its walls ring), in turn
 *
 * Every ring is anticlockwise seen from above (in x east, z south: a negative shoelace sum).
 * `buildings/index.json`: the tiles there are ([i, j, bytes, buildings]), KINDS, the counts.
 */
import * as THREE from "three";
import { TILE } from "./geo";
import type { RealTile } from "./types";
import { drawTile, type BlockSpots } from "./blocks/draw";

export type { BlockSpots } from "./blocks/draw";

const BASE = `${import.meta.env?.BASE_URL ?? "/"}assets/real/`;

/** what a building is (the files' numbers: the same list as tools/kuwait/build_buildings.py KINDS) */
export const KINDS = [
  "villa", "apartment", "commercial", "tower", "mosque", "school", "hospital", "warehouse", "workshop",
  "fuel", "mall", "coop", "baqala", "park", "farm", "greenhouse", "canopy", "tank", "civic", "hangar",
  "shed", "stadium", "diwaniya", "yard",
] as const;
export type BuildingKind = (typeof KINDS)[number];

/** a building's flags */
export const FLAG = {
  /** an OpenStreetMap outline (else generated) */
  REAL: 1,
  /** a corner lot (a street past one of its ends) */
  CORNER: 2,
  /** a villa with a diwaniya of its own (its own record, kind "diwaniya") */
  DIWANIYA: 4,
  /** a mazalla (carport) in its front yard */
  CARPORT: 8,
  /** shops on the ground floor */
  SHOPS: 16,
  /** its lot is walled */
  WALLED: 32,
  /** a tree in its yard (palms on a farm) */
  TREE: 64,
  /** being built */
  SITE: 128,
} as const;

export const BUILDINGS_MAGIC = 0x31424b52;

export interface RealBuilding {
  kind: BuildingKind;
  /** storeys (0: none, a park) */
  levels: number;
  /** its height to the roof, m (0: from its storeys) */
  height: number;
  flags: number;
  /** its lot's edge with the gate (from lot[gate] to lot[gate + 1]), -1 none */
  gate: number;
  name?: string;
  /** OSM's way id for a real outline, else a hash: the same building looks the same every time */
  seed: number;
  /** its block group (0: none) */
  group: number;
  /** its outline (world x, z), anticlockwise from above; empty for a park */
  ring: [number, number][];
  /** the lot its walls ring (world x, z), or null */
  lot: [number, number][] | null;
}

export interface BuildingTile {
  i: number;
  j: number;
  buildings: RealBuilding[];
}

function view(bytes: ArrayBuffer | ArrayBufferView): DataView {
  return bytes instanceof ArrayBuffer ? new DataView(bytes) : new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
const utf8 = new TextDecoder();

/** a tile's buildings from its file's bytes (pure: no fetching) */
export function decodeBuildings(bytes: ArrayBuffer | ArrayBufferView): BuildingTile {
  const dv = view(bytes);
  if (dv.getUint32(0, true) !== BUILDINGS_MAGIC) throw new Error("not a buildings tile");
  if (dv.getUint16(4, true) !== 1) throw new Error("unknown buildings tile version");
  const i = dv.getInt16(6, true), j = dv.getInt16(8, true), ns = dv.getUint16(10, true);
  const nb = dv.getUint32(12, true), np = dv.getUint32(16, true);
  const ox = i * TILE, oz = j * TILE;
  const str: (string | undefined)[] = [undefined];
  let off = 32;
  for (let k = 0; k < ns; k++) {
    const len = dv.getUint16(off, true);
    str.push(utf8.decode(new Uint8Array(dv.buffer, dv.byteOffset + off + 2, len)));
    off += 2 + len;
  }
  let p = off + nb * 20;
  const out: RealBuilding[] = new Array(nb);
  const pt = (): [number, number] => {
    const v: [number, number] = [ox + dv.getInt16(p, true) / 16, oz + dv.getInt16(p + 2, true) / 16];
    p += 4;
    return v;
  };
  for (let k = 0; k < nb; k++, off += 20) {
    const kind = KINDS[dv.getUint8(off)];
    if (!kind) throw new Error(`buildings tile ${i}_${j}: unknown kind ${dv.getUint8(off)}`);
    const n = dv.getUint8(off + 6), m = dv.getUint8(off + 7), gate = dv.getUint8(off + 5);
    const ring: [number, number][] = new Array(n);
    for (let q = 0; q < n; q++) ring[q] = pt();
    let lot: [number, number][] | null = null;
    if (m) { lot = new Array(m); for (let q = 0; q < m; q++) lot[q] = pt(); }
    const b: RealBuilding = {
      kind, levels: dv.getUint8(off + 1), height: dv.getUint16(off + 2, true) / 10, flags: dv.getUint8(off + 4),
      gate: gate === 255 || !lot ? -1 : gate, seed: dv.getUint32(off + 12, true), group: dv.getUint32(off + 16, true), ring, lot,
    };
    const name = str[dv.getUint16(off + 8, true)];
    if (name !== undefined) b.name = name;
    out[k] = b;
  }
  if (p !== dv.byteLength || np * 4 !== p - (off)) throw new Error(`buildings tile ${i}_${j}: ${dv.byteLength - p} bytes left over`);
  return { i, j, buildings: out };
}

async function get(url: string): Promise<Response | null> {
  try {
    const r = await fetch(url);
    return r.ok ? r : null;
  } catch {
    return null;
  }
}

/** a tile's buildings (null: none there) */
export async function loadBuildings(i: number, j: number, base = BASE): Promise<BuildingTile | null> {
  const r = await get(`${base}buildings/${i}_${j}.bin`);
  return r ? decodeBuildings(await r.arrayBuffer()) : null;
}

/** buildings/index.json */
export interface BuildingsIndex {
  version: number;
  tile: number;
  kinds: string[];
  /** i, j, bytes, buildings */
  tiles: [number, number, number, number][];
  counts: { buildings: number; bytes: number };
}

export async function loadBuildingsIndex(base = BASE): Promise<BuildingsIndex | null> {
  const r = await get(`${base}buildings/index.json`);
  return r ? (await r.json()) as BuildingsIndex : null;
}

/** what the buildings need to know about the ground (the streets' StreetEnv will do) */
export interface BlockEnv {
  /** the bare ground's height (TerrainGrid.heightAt) */
  ground(x: number, z: number): number;
  mobile: boolean;
  /** draw the trees (palms in yards, on farms, in parks) as plain shapes too (default true: until a tree layer draws BlockSpots.trees) */
  trees?: boolean;
}

/** the solid parts, for the physics (world coordinates) */
export interface BlockSolids {
  /** boxes, 7 numbers each: centre x, y, z · half sizes x, y, z (x along the turn) · turn (yaw, radians, as three.js turns) */
  boxes: Float32Array;
  /** triangles, x, y, z × 3 each: outlines no box fits (their walls and roofs) */
  tris: Float32Array;
}

export interface BlockBuild {
  /** the tile's building meshes, placed at the tile's corner (i·TILE, 0, j·TILE): a few draw calls (one joined mesh, instanced small things) */
  group: THREE.Group;
  /** the physics (lod 0 only: empty at 1 and 2) */
  solids: BlockSolids;
  /** where later layers put trees, props, lamps, flags and sounds (lod 0 only) */
  spots: BlockSpots;
  /** triangles drawn (instances counted) */
  triangles: number;
  dispose(): void;
}

/**
 * A tile's buildings. lod 0: near, everything (walls, gates, mazallat, rooftop tanks, dishes and AC
 * units, palms, signs, the physics and the spots); 1: middle distance, the buildings' plain volumes (their
 * facades still drawn by the shader) and the walls; 2: far, the skyline only (buildings 15 m and taller),
 * joined. The street tile (or just its i, j) says where.
 */
export function buildBlocks(tile: Pick<RealTile, "i" | "j"> & Partial<RealTile>, buildings: BuildingTile, env: BlockEnv, lod: 0 | 1 | 2): BlockBuild {
  return drawTile(tile, buildings, env, lod);
}

/** a building's height to its roof (m): its own, else from its storeys and kind */
export { buildingHeight } from "./blocks/draw";

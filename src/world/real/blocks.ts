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
import type * as THREE from "three";
import type { RealTile } from "./types";
import { decodeBuildings, type BlockEnv, type BuildingTile } from "./blocks/decode";
import { drawArrays, type BlockSpots } from "./blocks/draw";
import { finishBlocks } from "./blocks/finish";
import { fetchRetry } from "./fetchRetry";

export type { BlockSpots, BlockArrays, InstKind } from "./blocks/draw";
export { drawArrays } from "./blocks/draw";
export { finishBlocks, keepOneCopy } from "./blocks/finish";

const BASE = `${import.meta.env?.BASE_URL ?? "/"}assets/real/`;
/** where the real world's files are served from */
export const REAL_BASE = BASE;

export { KINDS, FLAG, BUILDINGS_MAGIC, decodeBuildings } from "./blocks/decode";
export type { BuildingKind, RealBuilding, BuildingTile, BlockEnv } from "./blocks/decode";

async function get(url: string): Promise<Response | null> {
  try {
    const r = await fetchRetry(url);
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
  /** where later layers put trees, props, flags and sounds (lod 0 only), and the lamps (every level) */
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
  return finishBlocks(drawArrays(tile, buildings, env, lod));
}

/** a building's height to its roof (m): its own, else from its storeys and kind */
export { buildingHeight } from "./blocks/draw";

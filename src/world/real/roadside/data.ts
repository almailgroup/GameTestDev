/**
 * Real-size Kuwait's roadside data (public/assets/real/roadside/, written by
 * tools/kuwait/build_roadside.py from OpenStreetMap, © OpenStreetMap contributors, ODbL 1.0): what needs
 * the whole country's map to place. No three.js here: the tests read it too.
 *
 * - index.json: the fuel stations (a lot each, on its mapped place, its front to its street), the city's
 *   bus station, and the tiles that have a file of their own;
 * - {i}_{j}.json: a tile's overhead signs before the exits, the ways whose speed limit is known, and the
 *   flagpoles in front of its civic buildings.
 *
 * The fuel stations and the bus station are sites (sites.ts), built where they stand by stations.ts.
 */
import { tileKey } from "../geo";
import type { SiteDef } from "../sites";
import { fetchRetry } from "../fetchRetry";

/** a station's lot: its middle, its turn (sites.ts `rot`: the way its front faces), its size, m */
export interface StationLot {
  id: string;
  lat: number;
  lon: number;
  rot: number;
  w: number;
  d: number;
  /** from its front edge's middle to the nearest road's centre line, m */
  street: number;
  /** room for a car wash */
  wash?: boolean;
}

export interface RoadsideIndex {
  version: number;
  tiles: [number, number][];
  fuel: StationLot[];
  hub: StationLot | null;
}

/** one panel of an overhead sign: Arabic, English, route number ("" none), arrow (0 ahead, 1 off to the right) */
export type Panel = [ar: string, en: string, ref: string, arrow: 0 | 1];

/** an overhead sign before an exit: where (world m, the road's height), which way it faces (the Kit's yaw), the carriageway's half width, 0 a gantry or 1 a cantilever */
export type GantryRec = [x: number, z: number, y: number, yaw: number, half: number, kind: 0 | 1, panels: Panel[]];

/** a row of flagpoles: where, how many (4 m apart, across `yaw`), the way they face, their height */
export type FlagRec = [x: number, z: number, poles: number, yaw: number, h: number];

export interface RoadsideTile {
  g?: GantryRec[];
  s?: number[];
  f?: FlagRec[];
}

export const ROADSIDE_BASE = `${import.meta.env?.BASE_URL ?? "/"}assets/real/roadside/`;

export async function loadRoadsideIndex(base = ROADSIDE_BASE): Promise<RoadsideIndex | null> {
  try {
    const r = await fetch(`${base}index.json`);
    return r.ok ? (await r.json()) as RoadsideIndex : null;
  } catch {
    return null;
  }
}

/** a tile's file (an empty one where the index lists none) */
export async function loadRoadsideTile(index: RoadsideIndex | null, i: number, j: number, base = ROADSIDE_BASE): Promise<RoadsideTile> {
  if (!index || !listed(index).has(tileKey(i, j))) return {};
  try {
    const r = await fetchRetry(`${base}${i}_${j}.json`);
    return r.ok ? (await r.json()) as RoadsideTile : {};
  } catch {
    return {};
  }
}

const sets = new WeakMap<RoadsideIndex, Set<string>>();
function listed(index: RoadsideIndex): Set<string> {
  let s = sets.get(index);
  if (!s) sets.set(index, s = new Set(index.tiles.map(([i, j]) => tileKey(i, j))));
  return s;
}

/**
 * The fuel stations and the bus station, as sites (built by stations.ts's builders where they stand;
 * the buildings and service lanes on their ground left out, as for every site). Only the bus station is
 * on the map screen's list.
 */
export function roadsideSites(index: RoadsideIndex | null): SiteDef[] {
  if (!index) return [];
  for (const f of [...index.fuel, ...(index.hub ? [index.hub] : [])]) STREET_GAP.set(f.id, f.street);
  const out: SiteDef[] = index.fuel.map(f => ({
    id: f.id, name: "Fuel station", lat: f.lat, lon: f.lon, rot: f.rot, height: 8, build: "fuelStation", scale: 1,
    w: f.w, d: f.d, foot: [f.w, f.d] as [number, number], listed: false, seed: hashId(f.id), kind: "roadside" as const,
    spot: [0, f.d / 2 + 4] as [number, number],
  }));
  const h = index.hub;
  if (h) out.push({
    id: "bus-hub", name: "Kuwait City Bus Station", lat: h.lat, lon: h.lon, rot: h.rot, height: 8, build: "busHub", scale: 1,
    w: h.w, d: h.d, foot: [h.w, h.d], seed: 965, kind: "roadside", spot: [0, h.d / 2 + 4],
  });
  return out;
}

/** each station's gap from its front edge's middle to its street's centre line, m (by site id) */
export const STREET_GAP = new Map<string, number>();

function hashId(s: string): number {
  let h = 2166136261;
  for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 16777619);
  return h >>> 0;
}

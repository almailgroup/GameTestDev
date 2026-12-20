/**
 * Real-size Kuwait: reading the street tiles and the coarse height grid (public/assets/real/, built by
 * tools/kuwait/build_streets.py). The format is the tool's: see its notes and types.ts.
 *
 * (A placeholder until the tool's first tiles land: the same calls, answering with nothing.)
 */
import type { RealIndex, RealTile, RoadClass } from "./types";

const BASE = `${import.meta.env?.BASE_URL ?? "/"}assets/real/`;

/** the index of every tile (null: the tiles aren't there) */
export async function loadIndex(base = BASE): Promise<RealIndex | null> {
  void base;
  return null;
}

/** one tile (null: no such tile) */
export async function loadTile(i: number, j: number, base = BASE): Promise<RealTile | null> {
  void i; void j; void base;
  return null;
}

/** a tile from its file's bytes */
export function decodeTile(bytes: ArrayBuffer): RealTile {
  void bytes;
  throw new Error("no tile format yet");
}

/** the coarse height grid: the bare ground's height anywhere (before the roads are laid) */
export class TerrainGrid {
  constructor(readonly index: RealIndex["terrain"], readonly heights: Float32Array) {}
  static async load(index: RealIndex, base = BASE): Promise<TerrainGrid> {
    void base;
    return new TerrainGrid(index.terrain, new Float32Array(index.terrain.n * index.terrain.m));
  }
  /** the bare ground's height, m (the same sampler the tool laid the roads' heights by) */
  heightAt(x: number, z: number): number {
    void x; void z;
    return 0;
  }
}

/** every road from motorways to tertiary streets, simplified (for the map screen and the mini map) */
export interface RealOverview {
  roads: { cls: RoadClass; name?: string; ref?: string; pts: [number, number][] }[];
}
export async function loadOverview(base = BASE): Promise<RealOverview | null> {
  void base;
  return null;
}

import { TILE } from "../geo";
import type { BuildingKind, BuildingTile } from "./decode";

/**
 * What a tile's ground is used for, square by square, from what's built there: the map marks out few
 * neighbourhoods and hardly any of the workshops' streets, but every villa and warehouse is on it.
 */

/** squares across a tile, and what one is mostly */
export const USE_N = 10;
export const USE = { other: 0, homes: 1, works: 2 } as const;

/** Villas make a neighbourhood. (Not blocks of flats: over shops on busy streets, everybody's about.) */
const KIND: Partial<Record<BuildingKind, 1 | 2>> = { villa: 1, diwaniya: 1, workshop: 2, warehouse: 2, hangar: 2 };

const cellOf = (v: number, k: number) => Math.min(USE_N - 1, Math.max(0, Math.floor(((v - k * TILE) / TILE) * USE_N)));

/** USE of each square, row by row (z), or null where there's neither homes nor works in the whole tile */
export function landUse(t: BuildingTile): Uint8Array | null {
  const n = [0, 1, 2].map(() => new Uint16Array(USE_N * USE_N));
  let any = false;
  for (const b of t.buildings) {
    // (yards, parks and sheds say nothing by themselves)
    if (b.ring.length < 3 || b.kind === "yard" || b.kind === "shed" || b.kind === "canopy" || b.kind === "tank") continue;
    let x = 0, z = 0;
    for (const p of b.ring) { x += p[0]; z += p[1]; }
    const use = KIND[b.kind] ?? 0;
    any ||= use > 0;
    n[use]![cellOf(z / b.ring.length, t.j) * USE_N + cellOf(x / b.ring.length, t.i)]!++;
  }
  if (!any) return null;
  const out = new Uint8Array(USE_N * USE_N);
  for (let r = 0; r < USE_N; r++) for (let c = 0; c < USE_N; c++) {
    // the square itself counts most, those round it a little (a street with houses along one side of it)
    const s = [0, 0, 0];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= USE_N || cc >= USE_N) continue;
      for (let u = 0; u < 3; u++) s[u]! += n[u]![rr * USE_N + cc]! * (dr || dc ? 0.25 : 1);
    }
    out[r * USE_N + c] = s[1]! > s[2]! ? (s[1]! > s[0]! ? 1 : 0) : s[2]! > s[0]! ? 2 : 0;
  }
  return out;
}

/** the use of the square (x, z) is in, of tile (i, j) */
export const useAt = (u: Uint8Array, i: number, j: number, x: number, z: number): number => u[cellOf(z, j) * USE_N + cellOf(x, i)]!;

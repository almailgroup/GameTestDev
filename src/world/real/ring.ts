/**
 * Real-size Kuwait: which tiles are wanted round the player, at which level of detail, and which
 * physics patches. Pure functions (the tests run them).
 */
import { TILE, tileKey } from "./geo";

/** 0: near (fine ground, every street), 1: far (coarse ground, the asphalt only) */
export type Level = 0 | 1;

export interface Rings {
  /** tiles this close (m, from the focus to the tile's nearest point) are near */
  near: number;
  /** and this close, far */
  far: number;
  /** a tile keeps its level until it's this much further out (so it doesn't flip at the edge) */
  hysteresis: number;
}

/** a computer's rings and a phone's, and the ones between and beyond that the player may have instead (the settings' View distance) */
export const RINGS = {
  desktop: { near: 1200, far: 3800, hysteresis: 250 } as Rings,
  phone: { near: 800, far: 2600, hysteresis: 200 } as Rings,
  between: { near: 1000, far: 3200, hysteresis: 225 } as Rings,
  beyond: { near: 1500, far: 4600, hysteresis: 250 } as Rings,
};

/** The rings for a view distance as the settings name it. */
export const ringsFor = (view: "near" | "medium" | "far" | "ultra"): Rings => ({ near: RINGS.phone, medium: RINGS.between, far: RINGS.desktop, ultra: RINGS.beyond })[view];

export interface TileWant { i: number; j: number; key: string; level: Level; dist: number }

/** how far (x, z) is from tile (i, j): 0 inside it */
export function tileDistance(x: number, z: number, i: number, j: number): number {
  const dx = Math.max(i * TILE - x, 0, x - (i + 1) * TILE), dz = Math.max(j * TILE - z, 0, z - (j + 1) * TILE);
  return Math.hypot(dx, dz);
}

/**
 * The tiles wanted round (x, z): near within `near`, far within `far`; a tile that has a level now
 * keeps it until `hysteresis` beyond. Nearest first.
 */
export function wantedTiles(x: number, z: number, rings: Rings, now: ReadonlyMap<string, Level>): TileWant[] {
  const out: TileWant[] = [];
  const R = rings.far + rings.hysteresis;
  const i0 = Math.floor((x - R) / TILE), i1 = Math.floor((x + R) / TILE), j0 = Math.floor((z - R) / TILE), j1 = Math.floor((z + R) / TILE);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const key = tileKey(i, j), dist = tileDistance(x, z, i, j), cur = now.get(key);
    const near = dist <= rings.near || (cur === 0 && dist <= rings.near + rings.hysteresis);
    const far = dist <= rings.far || (cur !== undefined && dist <= rings.far + rings.hysteresis);
    if (near) out.push({ i, j, key, level: 0, dist });
    else if (far) out.push({ i, j, key, level: 1, dist });
  }
  return out.sort((a, b) => a.dist - b.dist || a.level - b.level);
}

/** the physics patch's side, m (a quarter of a tile) */
export const PATCH = TILE / 4;
export const patchKey = (pi: number, pj: number): string => `${pi}_${pj}`;

export interface PatchWant { pi: number; pj: number; key: string; dist: number }

/**
 * The physics patches wanted round some points (the player, every moving vehicle): every patch
 * within `add` of one, and those there now until they're `keep` from all of them. Nearest first.
 */
export function wantedPatches(points: readonly { x: number; z: number }[], add: number, keep: number, now: ReadonlySet<string>): PatchWant[] {
  const best = new Map<string, PatchWant>();
  for (const p of points) {
    const i0 = Math.floor((p.x - keep) / PATCH), i1 = Math.floor((p.x + keep) / PATCH), j0 = Math.floor((p.z - keep) / PATCH), j1 = Math.floor((p.z + keep) / PATCH);
    for (let pj = j0; pj <= j1; pj++) for (let pi = i0; pi <= i1; pi++) {
      const dx = Math.max(pi * PATCH - p.x, 0, p.x - (pi + 1) * PATCH), dz = Math.max(pj * PATCH - p.z, 0, p.z - (pj + 1) * PATCH);
      const dist = Math.hypot(dx, dz), key = patchKey(pi, pj);
      if (dist > (now.has(key) ? keep : add)) continue;
      const b = best.get(key);
      if (!b || dist < b.dist) best.set(key, { pi, pj, key, dist });
    }
  }
  return [...best.values()].sort((a, b) => a.dist - b.dist);
}

/** the buildings' levels of detail in the near ring: everything (0) within `lod0`, kept to `lod0 + give`; the plain volumes (1) beyond */
export interface BlockRings { lod0: number; give: number }

export const BLOCK_RINGS = {
  desktop: { lod0: 600, give: 150 } as BlockRings,
  phone: { lod0: 280, give: 100 } as BlockRings,
};

/**
 * A tile's buildings' level of detail: by its ground's level (near: 0 or 1 by distance; far: the
 * skyline, 2), keeping 0 a little past its edge; null when the tile isn't wanted.
 */
export function blockLod(level: Level | null, dist: number, cur: 0 | 1 | 2 | null, r: BlockRings): 0 | 1 | 2 | null {
  if (level === null) return null;
  if (level === 1) return 2;
  return dist <= r.lod0 || (cur === 0 && dist <= r.lod0 + r.give) ? 0 : 1;
}

/**
 * The ground inside Kuwait International Airport's fence: runways, taxiways, aprons, stands and what lies
 * between them (airside.json, from tools/kuwait/build_airside.py). Nobody's on foot there and no street
 * traffic: people are in the terminals and before them. Along a terminal it ends at its wall on the town's side.
 *
 * Pure (no three.js).
 */
import type { RealTile, TileRoad } from "../types";
import DATA from "./airside.json";

const R: readonly number[] = DATA.ring, N = R.length / 2, CELL = 32;
let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
for (let i = 0; i < N; i++) { x0 = Math.min(x0, R[i * 2]!); x1 = Math.max(x1, R[i * 2]!); z0 = Math.min(z0, R[i * 2 + 1]!); z1 = Math.max(z1, R[i * 2 + 1]!); }
export const AIRSIDE_BOX = { x0, z0, x1, z1 } as const;
const W = Math.ceil((x1 - x0) / CELL) + 1, H = Math.ceil((z1 - z0) / CELL) + 1;
/** each 32 m square: not looked at yet, out of it, in it, or the fence runs through it */
const cells = new Uint8Array(W * H);

function inRing(x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = N - 1; i < N; j = i++) {
    const a = R[i * 2]!, b = R[i * 2 + 1]!, p = R[j * 2]!, q = R[j * 2 + 1]!;
    if (b > z !== q > z && x < ((p - a) * (z - b)) / (q - b) + a) c = !c;
  }
  return c;
}
/** m² to the fence's nearest */
function toFence(x: number, z: number): number {
  let d = Infinity;
  for (let i = 0, j = N - 1; i < N; j = i++) {
    const a = R[j * 2]!, b = R[j * 2 + 1]!, dx = R[i * 2]! - a, dz = R[i * 2 + 1]! - b, t = Math.min(1, Math.max(0, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)));
    d = Math.min(d, (a + dx * t - x) ** 2 + (b + dz * t - z) ** 2);
  }
  return d;
}

/** Is (x, z) inside the airfield's fence? */
export function airside(x: number, z: number): boolean {
  if (!(x > x0 && x < x1 && z > z0 && z < z1)) return false;
  const a = Math.floor((x - x0) / CELL), b = Math.floor((z - z0) / CELL), k = b * W + a;
  let c = cells[k]!;
  if (!c) { const mx = x0 + (a + 0.5) * CELL, mz = z0 + (b + 0.5) * CELL; c = cells[k] = toFence(mx, mz) < (CELL * 0.71) ** 2 ? 3 : inRing(mx, mz) ? 2 : 1; }
  return c === 3 ? inRing(x, z) : c === 2;
}

/** does the fence's box come near a tile? */
const near = (i: number, j: number, tile = 1000): boolean => (i + 1) * tile + 60 > x0 && i * tile - 60 < x1 && (j + 1) * tile + 60 > z0 && j * tile - 60 < z1;

const cut = new WeakMap<RealTile, RealTile>();
/** The tile as the town's own traffic and people have it: its streets as far as the fence, no further. (the same tile, where none goes in) */
export function townOf(tile: RealTile): RealTile {
  if (!near(tile.i, tile.j)) return tile;
  let t = cut.get(tile);
  if (!t) cut.set(tile, t = clipped(tile));
  return t;
}
function clipped(tile: RealTile): RealTile {
  const roads: TileRoad[] = [];
  let any = false, fresh = 0;
  for (const r of tile.roads) {
    const p = r.pts, inside = (k: number): boolean => airside(p[k]![0], p[k]![1]);
    const at = p.map((_, k) => inside(k)), mid = p.some((q, k) => k > 0 && airside((q[0] + p[k - 1]![0]) / 2, (q[1] + p[k - 1]![1]) / 2));
    if (r.tunnel || (!at.includes(true) && !mid)) { roads.push(r); continue; }
    any = true;
    if (!at.includes(false)) continue;
    // (the stretches outside, each to within a metre of the fence)
    let run: [number, number][] = [], ys: number[] = [], first = true;
    const end = (last: boolean): void => {
      if (run.length > 1 && (first || last)) {
        const id = 0x7d000000 + ((r.way * 5 + fresh++) & 0xffffff);
        roads.push({ ...r, pts: run, ys, a: first ? r.a : id, b: last ? r.b : id });
      }
      run = []; ys = []; first = false;
    };
    const near1 = (k: number, m: number): [number, number, number] => {
      let a = 0, b = 1;
      for (let q = 0; q < 9; q++) { const t = (a + b) / 2, x = p[k]![0] + (p[m]![0] - p[k]![0]) * t, z = p[k]![1] + (p[m]![1] - p[k]![1]) * t; if (airside(x, z)) b = t; else a = t; }
      return [p[k]![0] + (p[m]![0] - p[k]![0]) * a, p[k]![1] + (p[m]![1] - p[k]![1]) * a, r.ys[k]! + (r.ys[m]! - r.ys[k]!) * a];
    };
    for (let k = 0; k < p.length; k++) {
      if (at[k]) continue;
      if (k > 0 && at[k - 1]) { const [x, z, y] = near1(k, k - 1); run.push([x, z]); ys.push(y); }
      run.push([p[k]![0], p[k]![1]]); ys.push(r.ys[k]!);
      if (k + 1 < p.length && at[k + 1]) { const [x, z, y] = near1(k, k + 1); run.push([x, z]); ys.push(y); end(false); }
      else if (k + 1 === p.length) end(true);
    }
  }
  return any ? { ...tile, roads, nodes: tile.nodes.filter(n => !airside(n.x, n.z)), points: tile.points.filter(q => !airside(q.x, q.z)) } : tile;
}

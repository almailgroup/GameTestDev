/**
 * The street lamps of the tiles further off, whose streets are only drawn coarsely: where their lights
 * are, and no more (nothing stands there you could see). They're the same lamps `lampPosts` puts up when
 * the tile comes near (life/roads.ts), so a street's lights don't move as you come to it, but worked out
 * from the roads alone, without the streets' whole plan (junctions, kerbs, medians), a few roads at a time.
 */
import { TILE } from "../geo";
import { urbanRoads } from "../streets/layout";
import { H, KERB_W, styleOf } from "../streets/style";
import type { RealTile } from "../types";
import { lampStations } from "./lampPlan";
import { along, lampPhase } from "./roads";

/** roads a step */
const STEP = 16;
const CELL = 32, SIDE = Math.ceil(TILE / CELL) + 4;

/** where a tile's street lamps' lights are: x, y, z of each, flat (as `lampLight` gives them) */
export function farLamps(tile: RealTile, sparse = false): Float32Array {
  const g = farLampSteps(tile, sparse);
  for (;;) { const s = g.next(); if (s.done) return s.value; }
}

/** the same, a few roads a step: a tile's takes a few milliseconds in all, too long for one frame */
export function* farLampSteps(tile: RealTile, sparse = false): Generator<void, Float32Array> {
  const ox = tile.i * TILE, oz = tile.j * TILE, town = urbanRoads(tile);
  const node = new Map(tile.nodes.map(n => [n.id, n.kind !== "edge" && n.degree >= 3]));
  // (every road's centre line by 32 m square: a lamp mustn't stand on another road; each square's pieces a chain)
  const head = new Int32Array(SIDE * SIDE).fill(-1), next: number[] = [], seg: number[] = [], own: number[] = [];
  const cell = (v: number) => Math.min(SIDE - 1, Math.max(0, Math.floor(v / CELL) + 2));
  for (const [k, r] of tile.roads.entries()) {
    if (k % STEP === 0) yield;
    if (r.tunnel) continue;
    const wide = r.width / 2 + 1.2;
    for (let q = 1; q < r.pts.length; q++) {
      const ax = r.pts[q - 1]![0] - ox, az = r.pts[q - 1]![1] - oz, bx = r.pts[q]![0] - ox, bz = r.pts[q]![1] - oz;
      for (let cx = cell(Math.min(ax, bx) - wide); cx <= cell(Math.max(ax, bx) + wide); cx++) for (let cz = cell(Math.min(az, bz) - wide); cz <= cell(Math.max(az, bz) + wide); cz++) {
        next.push(head[cx + cz * SIDE]!);
        head[cx + cz * SIDE] = own.length;
        own.push(k);
        seg.push(ax, az, bx, bz, wide);
      }
    }
  }
  const onRoad = (x: number, z: number, mine: number) => {
    for (let i = head[cell(x) + cell(z) * SIDE]!; i >= 0; i = next[i]!) {
      if (own[i] === mine) continue;
      const ax = seg[i * 5]!, az = seg[i * 5 + 1]!, dx = seg[i * 5 + 2]! - ax, dz = seg[i * 5 + 3]! - az, l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
      if (Math.hypot(ax + dx * t - x, az + dz * t - z) < seg[i * 5 + 4]!) return true;
    }
    return false;
  };
  const out: number[] = [];
  for (const [k, r] of tile.roads.entries()) {
    if (k % STEP === 0) yield;
    if (r.tunnel || r.pts.length < 2) continue;
    const fast = styleOf(r.cls).fast;
    let len = 0;
    for (let q = 1; q < r.pts.length; q++) len += Math.hypot(r.pts[q]![0] - r.pts[q - 1]![0], r.pts[q]![1] - r.pts[q - 1]![1]);
    for (const { s, side } of lampStations({ ...r, urban: town[k]!, ja: !!node.get(r.a), jb: !!node.get(r.b) }, len, lampPhase(r.way), sparse)) {
      const [x, z, tx, tz, y] = along(r, s), off = r.width / 2 + (fast ? 1.4 : KERB_W + 0.12);
      const px = x - tz * off * side - ox, pz = z + tx * off * side - oz;
      if (px < 0 || px >= TILE || pz < 0 || pz >= TILE || onRoad(px, pz, k)) continue;
      // (the head's 1.7 m out over the road from its foot, 7.9 m up: lampLight)
      out.push(px + ox + tz * side * 1.7, y + (fast || r.bridge ? H.road : H.road + H.raised) + 7.9, pz + oz - tx * side * 1.7);
    }
  }
  return Float32Array.from(out);
}

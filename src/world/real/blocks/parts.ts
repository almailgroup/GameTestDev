import type * as THREE from "three";
import { drawCells, PART } from "../../../engine/core/cells";
import { TILE } from "../geo";
import { floorLift, LIFT_PIXELS } from "./material";

/**
 * A tile's buildings are one mesh, a square kilometre of them, and most of it isn't in the picture;
 * the sun's shadow map takes in some 45 m of it. So its triangles are filed by where they stand, in
 * strips from north to south, each in blocks from west to east, and only the blocks that are in view (and
 * not behind others) are drawn (engine/core/cells.ts): still one mesh.
 */
export const STRIPS = 20, BLOCKS = 20;

/** a building's triangles: from which number of the index to which, and its corners likewise; whereabouts it stands (from the tile's corner) */
export interface Span { i0: number; i1: number; v0: number; v1: number; x: number; z: number }

/**
 * File the buildings' triangles (their spans in the order they were drawn, one after another) by
 * where they stand. Returns the blocks, and where each building's triangles start now.
 */
export function fileParts(idx: Uint32Array | Uint16Array, pos: Float32Array, spans: readonly Span[]): { parts: Float32Array; starts: number[] } {
  const at = (v: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(v / TILE * n)));
  const block = spans.map(s => at(s.z, STRIPS) * BLOCKS + at(s.x, BLOCKS)), order = spans.map((_, k) => k).sort((a, b) => block[a]! - block[b]! || a - b);
  const was = idx.slice(), starts: number[] = [], parts: number[] = [];
  let o = 0, last = -1;
  for (const k of order) {
    const s = spans[k]!;
    starts[k] = o;
    if (s.i1 === s.i0) continue;
    if (block[k] !== last) { last = block[k]!; parts.push(o, 0, Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity); }
    idx.set(was.subarray(s.i0, s.i1), o);
    o += s.i1 - s.i0;
    const p = parts.length - PART;
    parts[p + 1]! += s.i1 - s.i0;
    for (let v = s.v0 * 3; v < s.v1 * 3; v += 3) for (let a = 0; a < 3; a++) {
      parts[p + 2 + a] = Math.min(parts[p + 2 + a]!, pos[v + a]!);
      parts[p + 5 + a] = Math.max(parts[p + 5 + a]!, pos[v + a]!);
    }
  }
  return { parts: new Float32Array(parts), starts };
}

/** Have a tile's buildings drawn a block at a time: those in view and not behind other buildings, in the picture; in a shadow map, those in its view. */
export function drawParts(m: THREE.Mesh, parts: Float32Array): void {
  drawCells(m, parts, (r, camera) => {
    // (a pixel's height a metre off)
    const tall = r?.getRenderTarget?.()?.height ?? r?.domElement?.height ?? 720;
    floorLift.value = (2 * LIFT_PIXELS) / (camera.projectionMatrix.elements[5]! * tall);
  });
}

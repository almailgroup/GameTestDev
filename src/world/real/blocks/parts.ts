import * as THREE from "three";
import { TILE } from "../geo";
import { floorLift, LIFT_PIXELS } from "./material";

/**
 * A tile's buildings are one mesh, a square kilometre of them, and most of it isn't in the picture;
 * the sun's shadow map takes in some 45 m of it. So its triangles are filed by where they stand, in
 * strips from north to south, each in blocks from west to east, and only the run of them from the
 * first block in view to the last is drawn: still one mesh, one draw.
 */
export const STRIPS = 16, BLOCKS = 4;

/** a building's triangles: from which number of the index to which, and its corners likewise; whereabouts it stands (from the tile's corner) */
export interface Span { i0: number; i1: number; v0: number; v1: number; x: number; z: number }

/** each block with anything in it: its first number in the index and how many, and its bounds (x0, y0, z0, x1, y1, z1) */
export const PART = 8;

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

/** the run of the index from the first block a view (in the mesh's own place) meets to the last */
export function runIn(parts: Float32Array, view: { intersectsBox(b: THREE.Box3): boolean }): [first: number, count: number] {
  let first = -1, end = 0;
  for (let p = 0; p < parts.length; p += PART) {
    BOX.min.set(parts[p + 2]!, parts[p + 3]!, parts[p + 4]!);
    BOX.max.set(parts[p + 5]!, parts[p + 6]!, parts[p + 7]!);
    if (!view.intersectsBox(BOX)) continue;
    if (first < 0) first = parts[p]!;
    end = parts[p]! + parts[p + 1]!;
  }
  return first < 0 ? [0, 0] : [first, end - first];
}
const BOX = new THREE.Box3(), VIEW = new THREE.Frustum(), M = new THREE.Matrix4();

/** Have a mesh draw only the blocks in view, in the picture and in a shadow map each. */
export function drawParts(m: THREE.Mesh, parts: Float32Array): void {
  const only = (camera: THREE.Camera) => {
    VIEW.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(m.matrixWorld), camera.coordinateSystem, camera.reversedDepth);
    m.geometry.setDrawRange(...runIn(parts, VIEW));
  };
  m.onBeforeRender = (r, _s, camera) => {
    only(camera);
    // (a pixel's height a metre off)
    const tall = r?.getRenderTarget?.()?.height ?? r?.domElement?.height ?? 720;
    floorLift.value = (2 * LIFT_PIXELS) / (camera.projectionMatrix.elements[5]! * tall);
  };
  m.onBeforeShadow = (_r, _o, _c, light) => only(light);
}

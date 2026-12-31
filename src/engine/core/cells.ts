import * as THREE from "three";
import { SIGHT } from "./sight";

/**
 * Big things drawn a piece at a time. A square kilometre's streets, or its buildings, are one mesh: filed by where
 * they stand, in small squares, only those in the picture and not hidden behind buildings are drawn: as many runs of the
 * mesh's index as that takes, in one go (WEBGL_multi_draw; one after another where there's none).
 */

/** each piece: its first number in the index and how many, and its bounds (x0, y0, z0, x1, y1, z1) */
export const PART = 8;

/**
 * File an index's triangles by the square (`n` a side, of `size` m) their middles are in: within each of the
 * index's `layers` (how many numbers each has; left out: it's all one), which keep their order. The index is
 * put in the new order; the pieces come back in it too.
 */
export function fileCells(idx: Uint32Array | Uint16Array, pos: Float32Array, size: number, n: number, layers: readonly number[] = [idx.length]): Float32Array {
  const was = idx.slice(), parts: number[] = [], at = (v: number) => Math.min(n - 1, Math.max(0, Math.floor(v / size * n)));
  let from = 0;
  for (const len of layers) {
    // (a count of each square's triangles, then each put in its place: they keep their order within it)
    const T = len / 3, cell = new Uint32Array(T), start = new Uint32Array(n * n + 1);
    for (let t = 0; t < T; t++) {
      const o = from + t * 3, a = was[o]! * 3, b = was[o + 1]! * 3, c = was[o + 2]! * 3;
      const q = cell[t] = at((pos[a + 2]! + pos[b + 2]! + pos[c + 2]!) / 3) * n + at((pos[a]! + pos[b]! + pos[c]!) / 3);
      start[q + 1]!++;
    }
    for (let q = 0; q < n * n; q++) start[q + 1]! += start[q]!;
    const next = start.slice(), box = new Map<number, number>();
    for (let q = 0; q < n * n; q++) {
      const count = (start[q + 1]! - start[q]!) * 3;
      if (count) { box.set(q, parts.length); parts.push(from + start[q]! * 3, count, Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity); }
    }
    for (let t = 0; t < T; t++) {
      const o = from + t * 3, q = cell[t]!, to = from + next[q]!++ * 3, p = box.get(q)!;
      for (let k = 0; k < 3; k++) {
        const v = was[o + k]!;
        idx[to + k] = v;
        for (let a = 0; a < 3; a++) {
          const w = pos[v * 3 + a]!;
          if (w < parts[p + 2 + a]!) parts[p + 2 + a] = w;
          if (w > parts[p + 5 + a]!) parts[p + 5 + a] = w;
        }
      }
    }
    from += len;
  }
  return new Float32Array(parts);
}

/** runs of an index: first and how many, one after another; those hardly apart are drawn as one */
export class Runs {
  n = 0;
  at = new Int32Array(64);
  clear(): void { this.n = 0; }
  add(first: number, count: number, gap = 90): void {
    const a = this.at, l = this.n - 2;
    if (l >= 0 && first >= a[l]! && first - (a[l]! + a[l + 1]!) <= gap) { a[l + 1] = Math.max(a[l + 1]!, first + count - a[l]!); return; }
    if (this.n + 2 > a.length) { this.at = new Int32Array(a.length * 2); this.at.set(a); }
    this.at[this.n++] = first; this.at[this.n++] = count;
  }
}

/** the pieces a view meets, `hides`' left out (their bounds are moved by `dx`, `dy`, `dz` for it: the mesh's own place) */
export function runsIn(out: Runs, parts: Float32Array, view: { intersectsBox(b: THREE.Box3): boolean }, hides: { hidesBox(x0: number, z0: number, x1: number, z1: number, top: number): boolean } | null = null, dx = 0, dy = 0, dz = 0): Runs {
  out.clear();
  for (let p = 0; p < parts.length; p += PART) {
    BOX.min.set(parts[p + 2]!, parts[p + 3]!, parts[p + 4]!);
    BOX.max.set(parts[p + 5]!, parts[p + 6]!, parts[p + 7]!);
    if (!view.intersectsBox(BOX) || hides?.hidesBox(BOX.min.x + dx, BOX.min.z + dz, BOX.max.x + dx, BOX.max.z + dz, BOX.max.y + dy)) continue;
    out.add(parts[p]!, parts[p + 1]!);
  }
  return out;
}

const BOX = new THREE.Box3(), VIEW = new THREE.Frustum(), M = new THREE.Matrix4(), RUNS = new Runs();
let starts = new Int32Array(64), counts = new Int32Array(64);

/** What was left out just now, its shader not made yet (firstSight.ts): its other pieces are too, or they'd be drawn from the mesh before it. */
export const LEFT: { out: THREE.Object3D | null } = { out: null };

/** (the ones after the first, which three.js draws itself: its program and buffers are still the ones in use) */
function rest(renderer: THREE.WebGLRenderer, g: THREE.BufferGeometry): void {
  const more = RUNS.n / 2 - 1;
  if (more <= 0) return;
  const gl = renderer.getContext() as WebGL2RenderingContext, wide = g.index!.array instanceof Uint32Array, bytes = wide ? 4 : 2, type = wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, info = renderer.info.render;
  if (starts.length < more) { starts = new Int32Array(more * 2); counts = new Int32Array(more * 2); }
  let sum = 0;
  for (let k = 0; k < more; k++) { starts[k] = RUNS.at[k * 2 + 2]! * bytes; sum += counts[k] = RUNS.at[k * 2 + 3]!; }
  const ext = renderer.extensions.get("WEBGL_multi_draw") as { multiDrawElementsWEBGL(mode: number, c: Int32Array, co: number, type: number, o: Int32Array, oo: number, n: number): void } | null;
  if (ext) { ext.multiDrawElementsWEBGL(gl.TRIANGLES, counts, 0, type, starts, 0, more); info.calls++; }
  else for (let k = 0; k < more; k++) { gl.drawElements(gl.TRIANGLES, counts[k]!, type, starts[k]!); info.calls++; }
  info.triangles += sum / 3;
}

/** Have a mesh (moved, not turned) draw only its pieces in view, in the picture and in a shadow map each. `before`: what else it does before it's drawn in the picture. */
export function drawCells(m: THREE.Mesh, parts: Float32Array, before?: (r: THREE.WebGLRenderer, camera: THREE.Camera) => void): void {
  const only = (camera: THREE.Camera) => {
    VIEW.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(m.matrixWorld), camera.coordinateSystem, camera.reversedDepth);
    const e = m.matrixWorld.elements;
    runsIn(RUNS, parts, VIEW, SIGHT.of(camera), e[12], e[13], e[14]);
    m.geometry.setDrawRange(RUNS.n ? RUNS.at[0]! : 0, RUNS.n ? RUNS.at[1]! : 0);
  };
  m.onBeforeRender = (r, _s, camera) => { only(camera); before?.(r, camera); };
  m.onBeforeShadow = (_r, _o, _c, light) => only(light);
  m.onAfterRender = r => { if (LEFT.out !== m) rest(r, m.geometry); };
  m.onAfterShadow = r => rest(r, m.geometry);
}

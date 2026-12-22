import * as THREE from "three";

/**
 * Lighter versions of the near models. A near file is up to 230,000 triangles, half of them the cabin,
 * for sitting in it; eight of the traffic close by are drawn from theirs, each with someone at the
 * wheel, most of them twenty or forty metres off. So each of its shapes gets a few more lists of
 * triangles over the same corners, with fewer in them, for further away: the surface moved by no more
 * than what's under a pixel there. (Worked out once the file's in, on a worker: a second or so.)
 */

/**
 * for each: from how far off it's drawn (from the car's nearest end), and how far its surface may be from
 * the real one, m; and how much a bend in its shading counts next to that, on what's glossy (paint and
 * glass: the sky in them shows a dent the eye would never find by its shape) and on the rest
 */
export const LIGHTER = [
  { from: 3.5, off: 0.0025, gloss: 1000, dull: 100 },
  { from: 10, off: 0.006, gloss: 600, dull: 60 },
  { from: 26, off: 0.015, gloss: 400, dull: 30 },
] as const;

/** numbers for each corner, as they lie in a file's buffer: `count` corners, each three numbers from `offset`, `stride` apart, each worth `unit` */
export interface Corners { array: ArrayLike<number>; count: number; stride: number; offset: number; unit: number }
export interface Shape { position: Corners; normal: Corners; index: Uint16Array | Uint32Array; /** what a metre is in its own numbers */ metre: number; /** paint or glass */ glossy: boolean }
export type Triangles = Uint16Array | Uint32Array;

/** meshoptimizer's simplifier (three/examples/jsm/libs/meshopt_simplifier.module.js), as much of it as is used here */
export interface Simplifier {
  ready: Promise<void>;
  simplifyWithAttributes(indices: Uint32Array, positions: Float32Array, stride: number, attributes: Float32Array, attributeStride: number, weights: number[], lock: null, target: number, error: number, flags: string[]): [Uint32Array, number];
}

const flat = (c: Corners): Float32Array => {
  const out = new Float32Array(c.count * 3);
  for (let i = 0, o = c.offset, k = 0; i < c.count; i++, o += c.stride) { out[k++] = c.array[o]! * c.unit; out[k++] = c.array[o + 1]! * c.unit; out[k++] = c.array[o + 2]! * c.unit; }
  return out;
};

/** A shape's lighter lists of triangles, one for each of LIGHTER. */
export function lighten(s: Shape, by: Simplifier): Triangles[] {
  const pos = flat(s.position), nor = flat(s.normal);
  let from = Uint32Array.from(s.index);
  return LIGHTER.map(({ off, gloss, dull }) => {
    const e = off * s.metre, w = (s.glossy ? gloss : dull) * e;
    from = Uint32Array.from(by.simplifyWithAttributes(from, pos, 3, nor, 3, [w, w, w], null, 0, e, ["ErrorAbsolute", "Prune"])[0]);
    return s.position.count > 65535 ? from : Uint16Array.from(from);
  });
}

function corners(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Corners {
  const by = a as THREE.InterleavedBufferAttribute, inter = by.isInterleavedBufferAttribute === true, array = a.array;
  const unit = !a.normalized ? 1 : array instanceof Int16Array ? 1 / 32767 : array instanceof Int8Array ? 1 / 127 : array instanceof Uint16Array ? 1 / 65535 : array instanceof Uint8Array ? 1 / 255 : 1;
  return { array, count: a.count, stride: inter ? by.data.stride : a.itemSize, offset: inter ? by.offset : 0, unit };
}

/** each shape's lighter ones, once they're worked out */
const made = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry[]>();

/** A near model's shape's lighter ones, for each of LIGHTER (none yet: undefined). */
export const lighterOf = (g: THREE.BufferGeometry): readonly THREE.BufferGeometry[] | undefined => made.get(g);

/** the near models' materials that shine (modelCars.ts) */
const GLOSSY = new Set(["paint", "clear"]);

/** what's to be made lighter in these: each shape, and how big its numbers are where it stands in them */
function shapesIn(things: readonly THREE.Object3D[]): Map<THREE.BufferGeometry, Shape> {
  const out = new Map<THREE.BufferGeometry, Shape>(), one = new THREE.Vector3();
  for (const t of things) {
    t.updateMatrixWorld(true);
    t.traverse(o => {
      const g = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry : null, ix = g?.index;
      if (!g || !ix || g.groups.length || out.has(g) || made.has(g)) return;
      one.setFromMatrixScale(o.matrixWorld);
      out.set(g, { position: corners(g.getAttribute("position")), normal: corners(g.getAttribute("normal")), index: ix.array as Triangles, metre: 1 / one.x, glossy: GLOSSY.has(((o as THREE.Mesh).material as THREE.Material).name) });
    });
  }
  return out;
}

/** Work out the lighter ones of all the shapes in these (a near model's parts), with `how`: in the game, `onWorker`. */
export async function makeLighter(things: readonly THREE.Object3D[], how: (s: Shape) => Promise<Triangles[]>): Promise<void> {
  const lists: [THREE.BufferGeometry, Triangles[]][] = [];
  for (const [g, s] of shapesIn(things)) lists.push([g, await how(s)]);
  // (all of them at once: a car's never half and half)
  for (const [g, list] of lists) made.set(g, list.map(l => {
    const lighter = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) lighter.setAttribute(name, a);
    lighter.setIndex(new THREE.BufferAttribute(l, 1));
    lighter.boundingBox = g.boundingBox;
    lighter.boundingSphere = g.boundingSphere;
    return lighter;
  }));
}

let worker: Worker | null = null;
const waiting: ((l: Triangles[] | null) => void)[] = [];

/** a shape's lighter lists from the worker, one shape after another */
export function onWorker(s: Shape): Promise<Triangles[]> {
  if (!worker) {
    worker = new Worker(new URL("./lighterWorker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<Triangles[]>) => waiting.shift()?.(e.data);
    // (one it can't do is drawn in full, as before)
    worker.onerror = e => { console.warn("lighter models", e.message); waiting.shift()?.(null); };
  }
  return new Promise((resolve, reject) => { waiting.push(l => l ? resolve(l) : reject(new Error("no lighter one"))); worker!.postMessage(s); });
}

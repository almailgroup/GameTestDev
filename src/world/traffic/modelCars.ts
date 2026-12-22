import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { ENV } from "../env/shared";
import { MODELS, catalogModel, type CatalogModel } from "./catalog";
import { fetchRetry } from "../real/fetchRetry";
import { PART, type LampSpot, type Part, type V3 } from "./carMesh";
import { cyberMade, cyberSource, loadCybertruck } from "./cybertruck";
import { fitPlates, plateSpot, type PlateSpot } from "./plates";
import { measuredOf, type Measured } from "./measured";
import { knowRim } from "./rimBlur";
import { WHEEL_DETAIL, type WheelLevel, type WheelSpot } from "./wheels";
import { dressPacked, PACKED_LAMPS, packedKind } from "./packed";
import { lighterOf, makeLighter, onWorker } from "./lighter";
import { setWheelShapes } from "./wheelShapes";
import { doorPlaces, eachTriangle, meshesOf } from "./doorShape";

/**
 * The vehicles' models (catalog.ts lists them; tools/build-model-cars.mjs builds them from their
 * Sketchfab models: public/assets/vehicles/CREDITS.md). Each has, in the vehicle frame (front +z,
 * +x its left, the tyres on y = 0):
 *
 * - `<id>.lods.glb`, for the traffic and the car parks: three bodies of its outside, near
 *   (about 30,000 triangles), middling (10,000) and far (3,000), coloured by corner and told face by
 *   face what each is (paint, glass, chrome, the lamps: carMesh.ts's PART, for the car material),
 *   and in its scene's extras where its wheels are and their size. Small and quick: these are
 *   loaded first, every one, and a model's car isn't in the traffic or parked until its file's in;
 * - `<id>.glb` (a phone's: `<id>.phone.glb`, fewer triangles and smaller pictures), for driving it
 *   and the few close by: its own materials and pictures, the glass see-through, the whole cabin;
 *   the body (`near.body`), the driver's door (`near.door`, where it is on the car; none if the
 *   model's isn't a piece of its own), the steering wheel (`near.steer`, in its own frame: its rim
 *   in x-y, +z its column, towards the driver) and one wheel (`near.wheel`, the front left, in its
 *   own frame: the axle along x, outside +x). Loaded when one's wanted close by (and, on a desktop,
 *   one after another once the traffic's are in).
 *
 * The Cybertruck is its own (cybertruck.ts): it has no cabin of its own, so one's built inside it.
 */

/** a piece of a model: plain arrays in the vehicle frame */
export interface Piece { pos: Float32Array; nor: Float32Array; col: Uint8Array; fx: Uint8Array; part: Uint8Array; idx: Uint32Array }

export const LOD_PIECES = ["lod.body", "mid.body", "far.body"] as const;
export type LodPiece = (typeof LOD_PIECES)[number];
/** its own wheel at the same three levels (wheelShapes.ts draws them) */
const WHEEL_PIECES = { near: "lod.wheel", mid: "mid.wheel", far: "far.wheel" } as const;

/** what the build tool measured (each file's scene's extras) */
export interface ModelInfo {
  scale: number;
  size: { length: number; width: number; height: number };
  wheels: { x: number; y: number; z: number }[];
  wheel: { radius: number; width: number; outside: number; inside: number };
  steer: { at: V3; tilt: number; radius: number; own: boolean };
  door: { lo: V3; hi: V3 } | null;
  triangles: Record<string, number>;
}

/** a model's traffic file, read */
export interface ModelSource { id: string; pieces: Record<LodPiece, Piece>; wheels: Record<WheelLevel, Piece>; info: ModelInfo }

const sources = new Map<string, ModelSource>();
const loading = new Map<string, Promise<boolean>>();
const settled = new Set<string>();
let wanted = false;
const lodsOf = new Map<string, ModelLods>();

/** the mark of what's in one of a model's files */
export const fileMark = (m: CatalogModel, which: "file" | "phone" | "lods"): string | undefined => m.v?.split(" ")[["file", "phone", "lods"].indexOf(which)];

/** the address of one of a model's files, with the mark of what's in it */
export function modelUrl(m: CatalogModel, which: "file" | "phone" | "lods"): string {
  const mark = fileMark(m, which);
  return `${import.meta.env.BASE_URL}assets/vehicles/${m[which]}${mark ? `?v=${mark}` : ""}`;
}

function loader(): GLTFLoader {
  const l = new GLTFLoader();
  l.setMeshoptDecoder(MeshoptDecoder);
  return l;
}

/** a model's file, downloaded (tried again if the host stumbles: a car missing for one passing 503 would stay missing) and read */
async function readFile(at: string) {
  const r = await fetchRetry(at);
  if (!r.ok) throw new Error(`${at}: ${r.status}`);
  return loader().parseAsync(await r.arrayBuffer(), "");
}

/** A model's traffic file, read (null: not loaded yet, or it failed). */
export function modelSource(id: string): ModelSource | null {
  return sources.get(id) ?? null;
}

/** Use this model (tests: one read from its file; null to forget it). */
export function setModelSource(id: string, s: ModelSource | null): void {
  if (s) { sources.set(id, s); setWheelShapes(id, s.wheels); } else sources.delete(id);
  lodsOf.delete(id);
}

/** Is a model's car ready to be drawn (its traffic file in: the Cybertruck's own file)? */
export function modelReady(id: string): boolean {
  const m = catalogModel(id);
  if (!m) return false;
  return m.format === "cyber" ? !!cyberSource() : sources.has(id);
}

/** Is a model's file still on its way (loading started, not finished)? (Places that park one wait for it.) */
export function modelPending(id: string): boolean {
  const m = catalogModel(id);
  if (!m) return false;
  if (m.format === "cyber") return wanted && !cyberSettled;
  return wanted && !settled.has(id);
}

/** how long the traffic waits for every model before it starts with those that are in, ms (a slow line, a file that never comes) */
const WAIT = 25000;
let since = 0;

/** Is any model still on its way (and worth waiting for)? */
export function modelsPending(): boolean {
  if (since && performance.now() - since > WAIT) return false;
  return MODELS.some(m => modelPending(m.id));
}

let cyberSettled = false;

/** Load a model's traffic file (once; later calls get the same promise). Resolves true once it's ready. */
export function loadModel(id: string): Promise<boolean> {
  let p = loading.get(id);
  if (p) return p;
  const m = catalogModel(id);
  if (!m) return Promise.resolve(false);
  if (m.format === "cyber") p = loadCybertruck(modelUrl(m, "file")).finally(() => { cyberSettled = true; });
  else p = readFile(modelUrl(m, m.lods ? "lods" : "file")).then(g => { setModelSource(id, lodsFromScene(id, g.scene)); return true; }).catch(e => {
    // (not there, or not what it should be: the traffic goes on without it)
    console.warn(`no ${id} model: it isn't in the traffic`, e);
    return false;
  }).finally(() => { settled.add(id); });
  loading.set(id, p);
  return p;
}

/**
 * Load every model: the traffic's files, a few at a time (each a few hundred KB); resolves once
 * they're in. (The near ones only when one's wanted close by: `loadNear`.) (Use `modelsLoaded`: this
 * once.)
 */
async function loadModels(): Promise<void> {
  wanted = true;
  since = performance.now();
  // (the most common first)
  const order = [...MODELS].sort((a, b) => b.weight - a.weight);
  const queue = [...order];
  await Promise.all([0, 1, 2].map(async () => { for (let m = queue.shift(); m; m = queue.shift()) await loadModel(m.id); }));
}

let all: Promise<void> | null = null;
/** Every model's traffic file loading (once): resolves once they're in (or failed). */
export function modelsLoaded(): Promise<void> {
  return (all ??= loadModels());
}

/** A loaded traffic file's pieces, as plain arrays. */
export function lodsFromScene(id: string, scene: THREE.Object3D): ModelSource {
  scene.updateMatrixWorld(true);
  const pieces: Record<string, Piece> = {}, all = [...LOD_PIECES, ...Object.values(WHEEL_PIECES)];
  const nm = new THREE.Matrix3(), v = new THREE.Vector3();
  // (three's loader takes the dots out of the names: "lod.body" is "lodbody")
  const byName = new Map<string, string>(all.map(p => [p.replace(".", ""), p]));
  scene.traverse(o => {
    const m = o as THREE.Mesh, piece = m.isMesh ? byName.get(m.name.replace(".", "")) : undefined;
    if (!piece) return;
    const g = m.geometry, p = g.getAttribute("position"), n = g.getAttribute("normal"), c = g.getAttribute("color"), f = g.getAttribute("_fx");
    const count = p.count;
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Uint8Array(count * 3), fx = new Uint8Array(count * 2), part = new Uint8Array(count);
    nm.getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      nor[i * 3] = v.x; nor[i * 3 + 1] = v.y; nor[i * 3 + 2] = v.z;
      col[i * 3] = Math.round(c.getX(i) * 255); col[i * 3 + 1] = Math.round(c.getY(i) * 255); col[i * 3 + 2] = Math.round(c.getZ(i) * 255);
      fx[i * 2] = f.getX(i); fx[i * 2 + 1] = f.getY(i); part[i] = f.getZ(i);
    }
    pieces[piece] = { pos, nor, col, fx, part, idx: Uint32Array.from(g.index!.array as ArrayLike<number>) };
  });
  const missing = all.filter(r => !pieces[r]);
  if (missing.length) throw new Error(`the ${id} model has no ${missing.join(", ")}`);
  return { id, pieces: pieces as Record<LodPiece, Piece>, wheels: { near: pieces[WHEEL_PIECES.near]!, mid: pieces[WHEEL_PIECES.mid]!, far: pieces[WHEEL_PIECES.far]! }, info: scene.userData as ModelInfo };
}

// ---- the traffic's shapes ---------------------------------------------------------------------------

/** Pieces as one geometry for the car material. */
function geometryOf(list: Piece[]): THREE.BufferGeometry {
  let nv = 0;
  for (const p of list) nv += p.pos.length / 3;
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 3), col = new Uint8Array(nv * 3), fx = new Uint8Array(nv * 2), part = new Uint8Array(nv);
  const idx: number[] = [];
  let vo = 0;
  for (const p of list) {
    const n = p.pos.length / 3;
    for (let i = 0; i < n; i++) {
      for (let a = 0; a < 3; a++) { pos[(vo + i) * 3 + a] = p.pos[i * 3 + a]!; nor[(vo + i) * 3 + a] = Math.round(p.nor[i * 3 + a]! * 127); col[(vo + i) * 3 + a] = p.col[i * 3 + a]!; }
      fx[(vo + i) * 2] = p.fx[i * 2]!; fx[(vo + i) * 2 + 1] = p.fx[i * 2 + 1]!; part[vo + i] = p.part[i]!;
    }
    for (let t = 0; t < p.idx.length; t++) idx.push(p.idx[t]! + vo);
    vo += n;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3, true));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
  g.setAttribute("aFx", new THREE.BufferAttribute(fx, 2, true));
  g.setAttribute("aPart", new THREE.BufferAttribute(part, 1));
  g.setIndex(new THREE.BufferAttribute(nv > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx), 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** a baked piece's triangles, for laying the number plates on it */
function* pieceCorners(p: Piece): Generator<number[]> {
  const P = p.pos, I = p.idx;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t]! * 3, b = I[t + 1]! * 3, c = I[t + 2]! * 3;
    yield [P[a]!, P[a + 1]!, P[a + 2]!, P[b]!, P[b + 1]!, P[b + 2]!, P[c]!, P[c + 1]!, P[c + 2]!];
  }
}

/** a geometry's triangles, the same (nothing moved or scaled: it's in the vehicle's frame) */
function* geometryCorners(g: THREE.BufferGeometry): Generator<number[]> {
  const p = g.getAttribute("position"), I = g.index, n = I ? I.count : p.count;
  for (let t = 0; t < n; t += 3) {
    const a = I ? I.getX(t) : t, b = I ? I.getX(t + 1) : t + 1, c = I ? I.getX(t + 2) : t + 2;
    yield [p.getX(a), p.getY(a), p.getZ(a), p.getX(b), p.getY(b), p.getZ(b), p.getX(c), p.getY(c), p.getZ(c)];
  }
}

/** The lamps' spots (for their halos and where the beams come from): each kind of lamp's faces on each side, their middle. */
export function lampSpots(tris: Iterable<{ a: V3; b: V3; c: V3; part: number }>): LampSpot[] {
  const sums = new Map<string, { s: V3; w: number; z: number; lo: number; hi: number }>();
  const kinds = new Set<number>([PART.HEAD, PART.TAIL, PART.BRAKE, PART.REVERSE, PART.IND_L, PART.IND_R]);
  for (const { a: A, b: B, c: C, part: pt } of tris) {
    if (!kinds.has(pt)) continue;
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const area = Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2;
    const cx = (A[0] + B[0] + C[0]) / 3, cy = (A[1] + B[1] + C[1]) / 3, cz = (A[2] + B[2] + C[2]) / 3;
    // (the mirrors' repeaters apart from the front and back ones)
    const where = pt === PART.IND_L || pt === PART.IND_R ? (Math.abs(cz) < 1.5 ? "m" : cz > 0 ? "f" : "b") : "";
    const key = `${pt}|${Math.sign(cx)}|${where}`;
    const e = sums.get(key) ?? { s: [0, 0, 0], w: 0, z: cz, lo: cx, hi: cx };
    e.s[0] += cx * area; e.s[1] += cy * area; e.s[2] += cz * area; e.w += area;
    e.z = cz > 0 ? Math.max(e.z, cz) : Math.min(e.z, cz);
    e.lo = Math.min(e.lo, cx); e.hi = Math.max(e.hi, cx);
    sums.set(key, e);
  }
  const out: LampSpot[] = [];
  for (const [key, e] of sums) {
    if (e.w < 1e-5) continue;
    const pt = Number(key.split("|")[0]) as Part, front = e.z > 0;
    const dir: V3 = key.endsWith("|m") ? [Math.sign(e.s[0]), 0, 0] : [0, 0, front ? 1 : -1];
    const size = pt === PART.HEAD ? 0.2 : pt === PART.TAIL ? Math.min(0.24, Math.max(0.12, (e.hi - e.lo) * 0.6)) : pt === PART.REVERSE ? 0.08 : 0.06;
    out.push({ p: [e.s[0] / e.w, e.s[1] / e.w, e.z + (front ? 0.01 : -0.01)], dir, size, part: pt });
  }
  return out;
}

function* pieceTris(p: Piece): Generator<{ a: V3; b: V3; c: V3; part: number }> {
  const P = (i: number): V3 => [p.pos[i * 3]!, p.pos[i * 3 + 1]!, p.pos[i * 3 + 2]!];
  for (let t = 0; t < p.idx.length; t += 3) yield { a: P(p.idx[t]!), b: P(p.idx[t + 1]!), c: P(p.idx[t + 2]!), part: p.part[p.idx[t]!]! };
}

/** where a model's wheels go (front axle first, left before right), their size from the model */
export function wheelSpots(id: string, info: ModelInfo): WheelSpot[] {
  const r = info.wheel.radius, front = Math.max(...info.wheels.map(w => w.z));
  const sorted = [...info.wheels].sort((a, b) => b.z - a.z || b.x - a.x);
  return sorted.map(w => ({ x: w.x, z: w.z, radius: r, width: info.wheel.width, front: w.z > front - 0.3, style: id, side: w.x > 0 ? 1 : -1, shade: 1 }));
}

/** A model's shapes for the traffic and car parks: near, middling, far (the car material's); its wheels and lamps. */
export interface ModelLods { geometries: THREE.BufferGeometry[]; wheels: WheelSpot[]; lamps: LampSpot[]; /** its number plates' places on each of the shapes (plates.ts) */ plates: PlateSpot[][] }

/** A model's shapes (made the first time, from its loaded file), or null if it isn't loaded. */
export function modelLods(id: string): ModelLods | null {
  let l = lodsOf.get(id);
  if (l) return l;
  const m = catalogModel(id);
  if (m?.format === "cyber") {
    // (the Cybertruck's model is a few thousand triangles: the same near and far)
    const c = cyberMade();
    if (!c) return null;
    const at = fitPlates(id, use => { for (const t of geometryCorners(c.far)) use(t); }, c.spots[0]?.radius ?? 0.45, m.size);
    l = { geometries: [c.far, c.far, c.far], wheels: c.spots.map(w => ({ ...w })), lamps: c.lamps, plates: [at, at, at] };
    lodsOf.set(id, l);
    return l;
  }
  const src = sources.get(id);
  if (!src) return null;
  const P = src.pieces, shapes = [P["lod.body"], P["mid.body"], P["far.body"]];
  l = {
    geometries: shapes.map(p => geometryOf([p])),
    wheels: wheelSpots(id, src.info), lamps: lampSpots(pieceTris(P["lod.body"])),
    plates: [],
  };
  // (a far shape too plain to have anything there: where the one before it has its plate)
  let before: PlateSpot[] = [];
  for (const p of shapes) {
    const at = fitPlates(id, use => { for (const t of pieceCorners(p)) use(t); }, src.info.wheel.radius, src.info.size), was = before;
    l.plates.push(before = ([1, -1] as const).flatMap(end => at.find(s => s.end === end) ?? was.find(s => s.end === end) ?? []));
  }
  lodsOf.set(id, l);
  return l;
}

// ---- the near pieces: the model's own materials ---------------------------------------------------

const onPhone = () => WHEEL_DETAIL.nearMax < 10;

/** a model's near file, read: its pieces as three.js objects (their materials made ready), and what's measured */
export interface NearSource { id: string; body: THREE.Object3D; door: THREE.Object3D | null; steer: THREE.Object3D | null; wheel: THREE.Object3D; info: ModelInfo; /** the mark of the file's bytes (measured.ts goes by it) */ mark?: string }

const nears = new Map<string, NearSource>();
const nearLoading = new Map<string, Promise<boolean>>();

/** A model's near file, if it's in. */
export function nearSource(id: string): NearSource | null {
  return nears.get(id) ?? null;
}

/**
 * How many models' near files are kept: each is 20 to 60 MB of memory once it's drawn (its pictures
 * unpacked, its faces), so they're fetched when a car of theirs is wanted close by, and those longest
 * out of use go when there are more than this. (One that's on show, or put by for a moment, stays.)
 */
export const NEAR_KEPT = { desktop: 9, phone: 4 } as const;
/** fetched (not put here by a test); how many rigs are made of each; and when each was last wanted */
const fetched = new Set<string>(), held = new Map<string, number>(), lastUse = new Map<string, number>();
let use = 0;
/** just fetched, for a car that's about to have a rig of it: not given back for a moment, however many others are on show */
const justIn = new Map<string, ReturnType<typeof setTimeout>>();
const MOMENT = 6000;

/**
 * A near file's come in. (With as many models on show as are kept, as a phone's four in busy traffic,
 * the newcomer would be the only one to give back, before the car it was fetched for could take it:
 * the player's own car would never have its cabin.)
 */
export function nearCame(id: string, src: NearSource): void {
  nears.set(id, src);
  madeOf.delete(id);
  fetched.add(id);
  lastUse.set(id, ++use);
  clearTimeout(justIn.get(id));
  justIn.set(id, setTimeout(() => { justIn.delete(id); trimNears(); }, MOMENT));
  trimNears();
}

/** A rig's been made of a model's near file: it stays while there is one. */
export function holdNear(id: string): void {
  held.set(id, (held.get(id) ?? 0) + 1);
  lastUse.set(id, ++use);
}

/** A rig made of it is gone. */
export function letNearGo(id: string): void {
  held.set(id, Math.max(0, (held.get(id) ?? 0) - 1));
  lastUse.set(id, ++use);
  trimNears();
}

/** the models whose near files are in memory now (for a readout, and tests) */
export const nearsHeld = (): string[] => [...nears.keys()];

function trimNears(): void {
  const most = onPhone() ? NEAR_KEPT.phone : NEAR_KEPT.desktop;
  while (fetched.size > most) {
    let old: string | null = null;
    for (const id of fetched) if (!held.get(id) && !justIn.has(id) && (old === null || (lastUse.get(id) ?? 0) < (lastUse.get(old) ?? 0))) old = id;
    if (old === null) return;
    forgetNear(old);
  }
}

/** Give a near file's memory back: its shapes, its materials, its pictures (the browser's copies of them too). It's fetched again (from the browser's cache) if it's wanted. */
function forgetNear(id: string): void {
  const src = nears.get(id);
  nears.delete(id); nearLoading.delete(id); madeOf.delete(id); fetched.delete(id); lastUse.delete(id);
  clearTimeout(justIn.get(id));
  justIn.delete(id);
  if (!src) return;
  const done = new Set<object>();
  for (const o of [src.body, src.door, src.steer, src.wheel]) o?.traverse(x => {
    const mesh = x as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    for (const g of lighterOf(mesh.geometry) ?? []) g.dispose();
    for (const mat of [mesh.material].flat()) {
      if (done.has(mat)) continue;
      done.add(mat);
      // (every picture of its own: not the sky they all reflect)
      for (const v of Object.values(mat)) {
        const t = v as THREE.Texture | null;
        if (!t?.isTexture || t === envTex || done.has(t)) continue;
        done.add(t);
        const im = t.image as { close?: () => void } | null;
        t.dispose();
        im?.close?.();
      }
      mat.dispose();
    }
  });
}

type Ready = (parts: THREE.Object3D[], work: Iterator<unknown>) => Promise<void>;
let readied: Ready | null = null, measured: ((id: string) => void) | null = null;
/**
 * How a near model's made ready before any car shows it (the game's: FirstSight.ready), so the first
 * of each doesn't stop the picture: its parts to be drawn, and what's worked out from its shape, a
 * piece at a time. `first`: what else the first rig of a model has measured (its cabin: DriverBody.ts).
 */
export function readyNears(how: Ready, first: (id: string) => void): void { readied = how; measured = first; }

/** what a rig's made of, worked out before the model's given out */
function* workOut(id: string, src: NearSource, out: { made?: ModelMade }): Generator<void> {
  const made = out.made = yield* rigParts(src);
  yield;
  // (as if it were in already, for as long as it takes to have a rig of it)
  nears.set(id, src);
  madeOf.set(id, made);
  try { measured?.(id); } finally { nears.delete(id); madeOf.delete(id); }
}

/** Load a model's near file (a phone's on a phone), if it isn't in or on its way. */
export function loadNear(id: string): Promise<boolean> {
  let p = nearLoading.get(id);
  if (p) return p;
  const m = catalogModel(id);
  if (!m || m.format !== "model") return Promise.resolve(false);
  const which = onPhone() && m.phone ? "phone" : "file";
  p = readFile(modelUrl(m, which)).then(async g => {
    const src: NearSource = { ...nearFromScene(id, g.scene), mark: fileMark(m, which) }, parts = [src.body, src.door, src.steer, src.wheel].filter(o => o !== null);
    const out: { made?: ModelMade } = {};
    await readied?.(parts, workOut(id, src, out));
    nearCame(id, src);
    if (out.made) madeOf.set(id, out.made);
    // (and its lighter versions, for further off, once they're worked out)
    if (typeof Worker !== "undefined") makeLighter(parts, onWorker).catch(e => console.warn(`no lighter ${id}`, e));
    return true;
  }).catch(e => {
    console.warn(`no near ${id} model`, e);
    // (asked for again, another time)
    setTimeout(() => { if (!nears.has(id)) nearLoading.delete(id); }, 15000);
    return false;
  });
  nearLoading.set(id, p);
  return p;
}

/** the reflections' sky: overhead blue, the haze at the horizon, the ground (equirectangular; the renderer makes it a prefiltered map) */
let envTex: THREE.DataTexture | null = null;
export function carEnvMap(): THREE.Texture {
  if (envTex) return envTex;
  const W = 64, H = 32, d = new Uint8Array(W * H * 4);
  const sky = new THREE.Color("#5b8fcf"), haze = new THREE.Color("#dfe6ec"), ground = new THREE.Color("#6a5f4e"), c = new THREE.Color();
  for (let y = 0; y < H; y++) {
    const up = 1 - (y + 0.5) / H * 2;
    if (up > 0) c.copy(haze).lerp(sky, Math.pow(up, 0.55)); else c.copy(haze).multiplyScalar(0.6).lerp(ground, Math.min(1, -up * 4));
    // (the sun's glare low in the east: a highlight for chrome to catch)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4, sun = up > 0.15 && up < 0.5 && Math.abs(x - W * 0.3) < 3 ? 1.5 : 1;
      d[o] = Math.min(255, c.r * 255 * sun); d[o + 1] = Math.min(255, c.g * 255 * sun); d[o + 2] = Math.min(255, c.b * 255 * sun); d[o + 3] = 255;
    }
  }
  envTex = new THREE.DataTexture(d, W, H);
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  envTex.colorSpace = THREE.SRGBColorSpace;
  envTex.magFilter = envTex.minFilter = THREE.LinearFilter;
  envTex.flipY = true;
  envTex.needsUpdate = true;
  return envTex;
}

/** how bright the reflections are now (dim at night) */
export function envLevel(): number {
  return 1 - 0.85 * Math.min(1, ENV.night.value);
}

/** a car's lamps, by what they're for (a near model's: packed.ts) */
export type LampKind = "head" | "drl" | "tail" | "brake" | "reverse" | "indL" | "indR";
const LAMP_PART: Record<LampKind, Part> = { head: PART.HEAD, drl: PART.DRL, tail: PART.TAIL, brake: PART.BRAKE, reverse: PART.REVERSE, indL: PART.IND_L, indR: PART.IND_R };

/** The near file's pieces, their materials made ready: reflections, the glass see-through, the lamps told what they are. */
export function nearFromScene(id: string, scene: THREE.Object3D): NearSource {
  // (each piece in a group of its own in the vehicle frame: the node's own place and scale are the
  // file's quantisation's, kept inside it, so the rig can move and turn the piece as it likes)
  const find = (name: string) => {
    const n = scene.getObjectByName(name.replace(".", "")) ?? scene.getObjectByName(name);
    if (!n) return null;
    const g = new THREE.Group();
    g.name = name;
    g.add(n);
    return g;
  };
  const env = carEnvMap();
  const done = new Set<THREE.Material>();
  scene.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = mesh.receiveShadow = true;
    for (const mat of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshStandardMaterial[]) {
      if (done.has(mat)) continue;
      done.add(mat);
      const role = mat.userData.role as string | undefined;
      mat.envMap = env;
      mat.envMapIntensity = 1;
      if (role === "glass") {
        mat.transparent = true;
        mat.depthWrite = false;
        mat.envMapIntensity = 1.6;
        mesh.castShadow = false;
      }
      // (see-through and seen from both sides: drawn once, not its back and then its front)
      if (mat.transparent) mat.forceSinglePass = true;
      if (mat.userData.packed) dressPacked(mat);
    }
  });
  const body = find("near.body"), wheel = find("near.wheel");
  if (!body || !wheel) throw new Error(`the ${id} model has no near body or wheel`);
  return { id, body, door: find("near.door"), steer: find("near.steer"), wheel, info: scene.userData as ModelInfo };
}

/** Every triangle of an object's meshes, its corners in the object's frame (the same nine numbers each time: copy them to keep them). */
function eachFace(root: THREE.Object3D, use: (t: Float64Array) => void): void {
  const t = new Float64Array(9);
  root.updateMatrixWorld(true);
  eachTriangle(root, meshesOf(root), (ax, ay, az, bx, by, bz, cx, cy, cz) => {
    t[0] = ax; t[1] = ay; t[2] = az; t[3] = bx; t[4] = by; t[5] = bz; t[6] = cx; t[7] = cy; t[8] = cz;
    use(t);
  });
}

/** Those of its lamps, each with which one it's part of (it's on its corners). */
function eachLampFace(root: THREE.Object3D, use: (t: Float64Array, part: number) => void): void {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), m = new THREE.Matrix4(), v = new THREE.Vector3(), t = new Float64Array(9);
  root.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry, p = g.getAttribute("position"), I = g.index?.array, its = g.getAttribute("_look");
    if (!its) return;
    m.multiplyMatrices(inv, mesh.matrixWorld);
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const gr of g.groups.length ? g.groups : [{ start: 0, count: I ? I.length : p.count, materialIndex: 0 }]) {
      if (!mats[gr.materialIndex ?? 0]?.userData.packed) continue;
      for (let f = gr.start; f < gr.start + gr.count; f += 3) {
        const k = PACKED_LAMPS[packedKind(its.getZ(I ? I[f]! : f))], part = k ? LAMP_PART[k] : 0;
        if (!part) continue;
        for (let c = 0; c < 3; c++) v.fromBufferAttribute(p, I ? I[f + c]! : f + c).applyMatrix4(m).toArray(t as unknown as number[], c * 3);
        use(t, part);
      }
    }
  });
}

/** an object's lamps' faces */
function lampFaces(...roots: (THREE.Object3D | null)[]): { a: V3; b: V3; c: V3; part: number }[] {
  const out: { a: V3; b: V3; c: V3; part: number }[] = [];
  for (const r of roots) if (r) eachLampFace(r, (t, part) => { out.push({ a: [t[0]!, t[1]!, t[2]!], b: [t[3]!, t[4]!, t[5]!], c: [t[6]!, t[7]!, t[8]!], part }); });
  return out;
}

/** an object's outermost (or innermost, `inner`) x within r (in y and z) of (y, z), on its +x side */
function sideX(root: THREE.Object3D, y: number, z: number, r: number, inner = false, fallback = 0.9): number {
  let best = inner ? Infinity : -Infinity;
  eachFace(root, t => {
    for (let k = 0; k < 9; k += 3) {
      if (Math.abs(t[k + 1]! - y) > r || Math.abs(t[k + 2]! - z) > r || t[k]! < 0.3) continue;
      best = inner ? Math.min(best, t[k]!) : Math.max(best, t[k]!);
    }
  });
  return Number.isFinite(best) ? best : fallback;
}

// ---- the rig's parts --------------------------------------------------------------------------------

/** What a rig (vehicleRig.ts) is made of: its parts, and where things are on it. */
export interface ModelMade {
  /** the body with its cabin; the door in its hinge's frame (null: none opens); the steering wheel in its own frame; one wheel in its own */
  body: THREE.Object3D;
  door: THREE.Object3D | null;
  /** the model's own steering wheel, or null (one's drawn) */
  steer: THREE.Object3D | null;
  wheel: THREE.Object3D;
  lamps: LampSpot[];
  hinge: V3; handleOut: V3; handleIn: V3; standAt: V3;
  /** the top of the door's frame, m (none: no door) */
  doorTop?: number;
  wheelAt: V3; r: number; tilt: number;
  lock: number;
  hip: V3; feet: V3;
  swing: number;
  spots: WheelSpot[];
  /** where its number plates go (plates.ts) */
  plates: PlateSpot[];
  /** its cabin, measured beforehand (null: it's measured from its first rig) */
  measured: Measured["cabin"] | null;
  tris: number;
}

const madeOf = new Map<string, ModelMade>();

/** A model's rig parts (made the first time, from its near file), or null if that isn't in (its loading started). */
export function modelMade(id: string): ModelMade | null {
  lastUse.set(id, ++use);
  let m = madeOf.get(id);
  if (m) return m;
  const src = nears.get(id);
  if (!src) { void loadNear(id); return null; }
  // (all at once: it's wanted now)
  const steps = rigParts(src);
  let s = steps.next();
  while (!s.done) s = steps.next();
  madeOf.set(id, m = s.value);
  return m;
}

/**
 * Where the driver sits, from the steering wheel (as real driving positions are, SAE J1100: the
 * wheel's middle 0.3–0.35 m over the hip and half a metre ahead of it, the heels a quarter metre
 * under the hip and a third of a metre past the wheel).
 */
export function seatFor(at: V3): { hip: V3; feet: V3 } {
  const hipY = at[1] - 0.31, hipZ = at[2] - 0.52;
  return { hip: [at[0], hipY, hipZ], feet: [at[0], hipY - 0.24, at[2] + 0.32] };
}

type Places = Pick<ModelMade, "hinge" | "handleOut" | "handleIn" | "standAt" | "doorTop" | "lamps" | "plates">;

/** Where things are on a near model, measured from its shape. (It goes over all of it several times: stops for breath after each.) */
function* measure(src: NearSource, hip: V3): Generator<void, Places> {
  const info = src.info;
  // the door's hinge: at its front edge, just inside its skin, half way up; its handle near its back edge at the belt
  let hinge: V3 = [0.9, 0, 1], handleIn: V3 = [0.8, hip[1] + 0.33, 0.5], standAt: V3 = [1.6, 0, 0.8];
  // (measured from the door's own shape: doorShape.ts; its box takes in its mirror and more)
  const at = doorPlaces(src.door && info.door ? src.door : src.body, hip, !!(src.door && info.door));
  yield;
  let doorTop: number | undefined;
  const handleOut: V3 = at.handle.toArray();
  if (src.door && info.door) {
    const d = info.door, dz = d.hi[2], midY = (d.lo[1] + d.hi[1]) / 2;
    hinge = at.hinge ? [at.hinge.x, 0, at.hinge.z] : [sideX(src.door, midY - 0.2, dz - 0.06, 0.08, false, d.hi[0]) - 0.03, 0, dz - 0.02];
    doorTop = at.top ?? d.hi[1];
    const yIn = hip[1] + 0.33, zIn = hinge[2] - 0.3;
    handleIn = [sideX(src.door, yIn, zIn, 0.06, true, hinge[0] - 0.12) - 0.02, yIn, zIn];
    standAt = [handleOut[0] + 0.55, 0, hinge[2] - 0.15];
  } else {
    // (no door that opens: they stand by the front of the cabin and climb in)
    standAt = [info.size.width / 2 + 0.45, 0, hip[2] + 0.2];
  }
  yield;
  const lamps = lampSpots(lampFaces(src.body, src.door));
  yield;
  const plates = fitPlates(src.id, use => eachFace(src.body, use), info.wheel.radius, info.size);
  yield;
  return { hinge, handleOut, handleIn, standAt, doorTop, lamps, plates };
}

function* rigParts(src: NearSource): Generator<void, ModelMade> {
  const info = src.info, st = info.steer, { hip, feet } = seatFor(st.at);
  const tris = (o: THREE.Object3D | null) => { let n = 0; o?.traverse(x => { const g = (x as THREE.Mesh).geometry; if (g) n += (g.index ? g.index.count : g.getAttribute("position").count) / 3; }); return n; };
  // (measured beforehand, nearly always)
  const known = measuredOf(src.mark);
  if (known) knowRim(src.wheel, known.rim);
  const { hinge, handleOut, handleIn, standAt, doorTop, lamps, plates }: Places = known
    ? { ...known, plates: known.plates.map(p => plateSpot(p.shape, p.end, p.x, p.y, p.z, p.tilt)) }
    : yield* measure(src, hip);
  let door: THREE.Object3D | null = null;
  if (src.door && info.door) {
    door = src.door.clone();
    door.position.set(-hinge[0], 0, -hinge[2]);
  }
  return {
    body: src.body, door, steer: st.own ? src.steer : null, wheel: src.wheel, lamps, plates, measured: known?.cabin ?? null,
    hinge, handleOut, handleIn, standAt, doorTop,
    wheelAt: [st.at[0], st.at[1], st.at[2]], r: st.radius, tilt: st.tilt,
    // (a hydraulic rack: about 1.3 turns each way)
    lock: THREE.MathUtils.degToRad(470),
    hip, feet, swing: THREE.MathUtils.degToRad(65), spots: wheelSpots(src.id, info), tris: tris(src.body) + tris(src.door),
  };
}

/** for tests: a near source as if loaded (`asFetched`: and like one that was, given back when there are too many) */
export function setNearSource(id: string, s: NearSource | null, asFetched = false): void {
  if (s) nears.set(id, s); else nears.delete(id);
  madeOf.delete(id);
  fetched.delete(id);
  if (s && asFetched) { fetched.add(id); lastUse.set(id, ++use); trimNears(); }
}

export type { CatalogModel };

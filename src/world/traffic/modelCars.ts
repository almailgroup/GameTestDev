import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { ENV } from "../env/shared";
import { MODELS, catalogModel, type CatalogModel } from "./catalog";
import { fetchRetry } from "../real/fetchRetry";
import { PART, type LampSpot, type Part, type V3 } from "./carMesh";
import { cyberMade, cyberSource, loadCybertruck } from "./cybertruck";
import { sandMade } from "./sandCars";
import { fitPlates, plateSpot, type PlateSpot } from "./plates";
import { WHEEL_DETAIL, type WheelLevel, type WheelSpot } from "./wheels";
import { dressPacked, PACKED_LAMPS, packedKind } from "./packed";
import { lighterOf, makeLighter, onWorker } from "./lighter";
import { dropWheelShapes, setWheelShapes } from "./wheelShapes";
import { doorPlaces, eachTriangle, meshesOf } from "./doorShape";
import { measuresOf, type Measures } from "./measures";

/**
 * The vehicles' models (catalog.ts lists them; tools/build-model-cars.mjs builds them from their
 * Sketchfab models: public/assets/vehicles/CREDITS.md). Each has, in the vehicle frame (front +z,
 * +x its left, the tyres on y = 0):
 *
 * - `<id>.lods.glb`, for the traffic and the car parks: three bodies of its outside, near
 *   (about 30,000 triangles), middling (10,000) and far (3,000), coloured by corner and told face by
 *   face what each is (paint, glass, chrome, the lamps: carMesh.ts's PART, for the car material),
 *   and in its scene's extras where its wheels are and their size. Small and quick: the ones in
 *   play are loaded first (carPool.ts: a dozen or so of the catalog at a time; with no pool, as in
 *   the tools, every one), and a model's car isn't in the traffic or parked until its file's in.
 *   One that leaves play gives its shapes back (`forgetModel`);
 * - `<id>.glb` (a phone's: `<id>.phone.glb`, fewer triangles and smaller pictures), for driving it
 *   and the few close by: its own materials and pictures, the glass see-through, the whole cabin;
 *   the body (`near.body`), the driver's door (`near.door`, where it is on the car; none if the
 *   model's isn't a piece of its own), the steering wheel (`near.steer`, in its own frame: its rim
 *   in x-y, +z its column, towards the driver), one wheel (`near.wheel`, the front left, in its
 *   own frame: the axle along x, outside +x) and its brake's caliper (`near.caliper`, in the same
 *   frame, if the model has one). Loaded when one's wanted close by (and, on a desktop,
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

/** a model's traffic file, read (the game's own, fetched: its bodies' `pieces` are let go, left empty, once its shapes are made of them) */
export interface ModelSource { id: string; pieces: Record<LodPiece, Piece>; wheels: Record<WheelLevel, Piece>; info: ModelInfo }
const NOTHING: Piece = { pos: new Float32Array(0), nor: new Float32Array(0), col: new Uint8Array(0), fx: new Uint8Array(0), part: new Uint8Array(0), idx: new Uint32Array(0) };
const NO_PIECES: Record<LodPiece, Piece> = { "lod.body": NOTHING, "mid.body": NOTHING, "far.body": NOTHING };

const sources = new Map<string, ModelSource>();
const loading = new Map<string, Promise<boolean>>();
const settled = new Set<string>();
/** the models the start waits for (`loadFirst`; none said: every one), once their loading's begun */
let first: readonly string[] | null = null, wanted: ReadonlySet<string> | null = null;
const lodsOf = new Map<string, ModelLods>();
/** the models whose files the game fetched itself (not put here by a test) */
const fetchedLods = new Set<string>();

/** the address of one of a model's files, with the mark of what's in it */
export function modelUrl(m: CatalogModel, which: "file" | "phone" | "lods"): string {
  const mark = m.v?.split(" ")[["file", "phone", "lods"].indexOf(which)];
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
  fetchedLods.delete(id);
}

/**
 * Give a model's traffic shapes back (it's left play, and nothing's drawn with them any more: the
 * traffic's, the car parks' and the driving's own copies let go of first): its file's pieces, the
 * shapes made of them, its wheels' row. It's fetched again (from the browser's cache) if it comes
 * back. (The Cybertruck's stay: they're a few thousand triangles, and shared with its rig.)
 */
export function forgetModel(id: string): void {
  if (catalogModel(id)?.format !== "model") return;
  for (const g of lodsOf.get(id)?.geometries ?? []) g.dispose();
  lodsOf.delete(id);
  sources.delete(id);
  fetchedLods.delete(id);
  loading.delete(id);
  settled.delete(id);
  dropWheelShapes(id);
}

/** Did a model's traffic file fail to come (asked for, and not there)? */
export function modelFailed(id: string): boolean {
  return settled.has(id) && !sources.has(id) && catalogModel(id)?.format === "model";
}

/** the models whose traffic shapes are held now (for a readout, and tests) */
export const modelsHeld = (): string[] => [...sources.keys()];

/** Is a model's car ready to be drawn (its traffic file in: the Cybertruck's own file)? */
export function modelReady(id: string): boolean {
  const m = catalogModel(id);
  if (!m) return false;
  if (m.format === "made") return true;
  return m.format === "cyber" ? !!cyberSource() : sources.has(id);
}

/** Is a model the start waits for still on its way (their loading started, its own not finished)? (Places that park one wait for it.) */
export function modelPending(id: string): boolean {
  const m = catalogModel(id);
  if (!m || !wanted?.has(id)) return false;
  return m.format === "cyber" ? !cyberSettled : !settled.has(id);
}

/** how long the traffic waits for the start's models before it starts with those that are in, ms (a slow line, a file that never comes) */
const WAIT = 25000;
let since = 0, waiting = false;

/** Is any of the start's models still on its way (and worth waiting for)? (One that comes into play later is never waited for.) */
export function modelsPending(): boolean {
  if (!waiting) return false;
  if (performance.now() - since > WAIT) return waiting = false;
  for (const id of wanted!) if (modelPending(id)) return true;
  return waiting = false;
}

let cyberSettled = false;

/** a moment for the frame that's due, between two pieces of work (none when the page is out of sight: no frame's due, and its timers are slowed to one a second) */
const breath = () => new Promise<void>(done => { if (typeof document !== "undefined" && document.hidden) done(); else setTimeout(done, 0); });

/**
 * A model's traffic file, fetched and made ready. `gently` (the game's, with its pool of models:
 * carPool.ts): a piece at a time with the frames let through between (each of the file's pieces
 * read, its wheels' row written, each of its three shapes and their plates' places made), so no
 * frame has more than one piece's work, and the one that first draws it has none; otherwise at once,
 * and its shapes made the first time one's drawn.
 */
async function fetchModel(m: CatalogModel, gently: boolean): Promise<boolean> {
  const g = await readFile(modelUrl(m, m.lods ? "lods" : "file"));
  const read = sceneSteps(m.id, g.scene);
  let step = read.next();
  for (; !step.done; step = read.next()) if (gently) await breath();
  setModelSource(m.id, step.value);
  fetchedLods.add(m.id);
  if (!gently) return true;
  await breath();
  await shapesGently(m.id);
  return true;
}

/**
 * Load a model's traffic file (once; later calls get the same promise). Resolves true once it's
 * ready. `gently`: a bit of the work at a time (see `fetchModel`; the start's are, when the game
 * has a pool).
 */
export function loadModel(id: string, gently = first !== null): Promise<boolean> {
  const was = loading.get(id);
  if (was) return was;
  const m = catalogModel(id);
  if (!m) return Promise.resolve(false);
  if (m.format === "made") return Promise.resolve(true);
  let p: Promise<boolean>;
  if (m.format === "cyber") p = loadCybertruck(modelUrl(m, "file")).finally(() => { cyberSettled = true; });
  else p = fetchModel(m, gently).catch(e => {
    // (not there, or not what it should be: the traffic goes on without it)
    console.warn(`no ${id} model: it isn't in the traffic`, e);
    return false;
  }).finally(() => { settled.add(id); });
  loading.set(id, p);
  return p;
}

/** The models the start loads and waits for: those in play (carPool.ts). Not said: every one. */
export function loadFirst(ids: readonly string[] | null): void {
  first = ids;
}

/**
 * Load the start's models: the traffic's files, a few at a time (each a few hundred KB); resolves
 * once they're in. (The near ones only when one's wanted close by: `loadNear`.) (Use `modelsLoaded`:
 * this once.)
 */
async function loadModels(): Promise<void> {
  // (the most common first)
  const queue = (first ? first.flatMap(id => catalogModel(id) ?? []) : [...MODELS]).sort((a, b) => b.weight - a.weight);
  wanted = new Set(queue.map(m => m.id));
  waiting = true;
  since = performance.now();
  await Promise.all([0, 1, 2].map(async () => { for (let m = queue.shift(); m; m = queue.shift()) await loadModel(m.id); }));
}

let all: Promise<void> | null = null;
/** The start's models' traffic files loading (once): resolves once they're in (or failed). */
export function modelsLoaded(): Promise<void> {
  return (all ??= loadModels());
}

/** A loaded traffic file's pieces, as plain arrays. */
export function lodsFromScene(id: string, scene: THREE.Object3D): ModelSource {
  const read = sceneSteps(id, scene);
  let step = read.next();
  while (!step.done) step = read.next();
  return step.value;
}

/** The same, a piece at a time (each `yield` a place to stop for a frame). */
function* sceneSteps(id: string, scene: THREE.Object3D): Generator<void, ModelSource> {
  scene.updateMatrixWorld(true);
  const pieces: Record<string, Piece> = {}, all = [...LOD_PIECES, ...Object.values(WHEEL_PIECES)];
  const nm = new THREE.Matrix3(), v = new THREE.Vector3();
  // (three's loader takes the dots out of the names: "lod.body" is "lodbody")
  const byName = new Map<string, string>(all.map(p => [p.replace(".", ""), p]));
  const meshes: THREE.Mesh[] = [];
  scene.traverse(o => { if ((o as THREE.Mesh).isMesh && byName.has(o.name.replace(".", ""))) meshes.push(o as THREE.Mesh); });
  for (const m of meshes) {
    yield;
    const piece = byName.get(m.name.replace(".", ""))!;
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
  }
  const missing = all.filter(r => !pieces[r]);
  if (missing.length) throw new Error(`the ${id} model has no ${missing.join(", ")}`);
  return { id, pieces: pieces as Record<LodPiece, Piece>, wheels: { near: pieces[WHEEL_PIECES.near]!, mid: pieces[WHEEL_PIECES.mid]!, far: pieces[WHEEL_PIECES.far]! }, info: scene.userData as ModelInfo };
}

// ---- the traffic's shapes ---------------------------------------------------------------------------

/** Pieces as one geometry for the car material. */
function geometryOf(list: Piece[]): THREE.BufferGeometry {
  let nv = 0, ni = 0;
  for (const p of list) { nv += p.pos.length / 3; ni += p.idx.length; }
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 3), col = new Uint8Array(nv * 3), fx = new Uint8Array(nv * 2), part = new Uint8Array(nv);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  for (const p of list) {
    const n = p.pos.length / 3;
    for (let i = 0; i < n; i++) {
      for (let a = 0; a < 3; a++) { pos[(vo + i) * 3 + a] = p.pos[i * 3 + a]!; nor[(vo + i) * 3 + a] = Math.round(p.nor[i * 3 + a]! * 127); col[(vo + i) * 3 + a] = p.col[i * 3 + a]!; }
      fx[(vo + i) * 2] = p.fx[i * 2]!; fx[(vo + i) * 2 + 1] = p.fx[i * 2 + 1]!; part[vo + i] = p.part[i]!;
    }
    for (let t = 0; t < p.idx.length; t++) idx[io++] = p.idx[t]! + vo;
    vo += n;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3, true));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
  g.setAttribute("aFx", new THREE.BufferAttribute(fx, 2, true));
  g.setAttribute("aPart", new THREE.BufferAttribute(part, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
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

/** the parts that are lamps with a spot of their own */
const LAMP_PARTS: ReadonlySet<number> = new Set<number>([PART.HEAD, PART.TAIL, PART.BRAKE, PART.REVERSE, PART.IND_L, PART.IND_R]);

/** a lamp face, for its halo's place: its middle, how big it is, its box seen from ahead (x and y) */
interface LampFace { x: number; y: number; z: number; area: number; x0: number; x1: number; y0: number; y1: number }

/**
 * The lamps' spots (for their halos and where the beams come from): each kind of lamp's faces on
 * each side, their middle; or, where that's no lamp at all (between a tail lamp and the strip under
 * it, in the crook of a hooked one), the middle of the most of it that's in one place.
 */
export function lampSpots(tris: Iterable<{ a: V3; b: V3; c: V3; part: number }>): LampSpot[] {
  const lamps = new Map<string, LampFace[]>();
  for (const { a: A, b: B, c: C, part: pt } of tris) {
    if (!LAMP_PARTS.has(pt)) continue;
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const area = Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2;
    const x = (A[0] + B[0] + C[0]) / 3, y = (A[1] + B[1] + C[1]) / 3, z = (A[2] + B[2] + C[2]) / 3;
    // (the mirrors' repeaters apart from the front and back ones)
    const where = pt === PART.IND_L || pt === PART.IND_R ? (Math.abs(z) < 1.5 ? "m" : z > 0 ? "f" : "b") : "";
    const key = `${pt}|${Math.sign(x)}|${where}`, l = lamps.get(key) ?? lamps.set(key, []).get(key)!;
    l.push({ x, y, z, area, x0: Math.min(A[0], B[0], C[0]), x1: Math.max(A[0], B[0], C[0]), y0: Math.min(A[1], B[1], C[1]), y1: Math.max(A[1], B[1], C[1]) });
  }
  const middle = (l: readonly LampFace[]) => { let x = 0, y = 0, a = 0; for (const f of l) { x += f.x * f.area; y += f.y * f.area; a += f.area; } return { x: x / a, y: y / a, a }; };
  const out: LampSpot[] = [];
  for (const [key, l] of lamps) {
    let at = middle(l);
    if (at.a < 1e-5) continue;
    const near = (x: number, y: number, r: number) => l.filter(f => f.x1 > x - r && f.x0 < x + r && f.y1 > y - r && f.y0 < y + r);
    if (!near(at.x, at.y, 0.012).length) {
      // (the middles of its biggest faces tried: the one with the most lamp within a hand's breadth)
      let most = 0, best = l[0]!;
      const big = [...l].sort((a, b) => b.area - a.area).slice(0, 60);
      for (const f of big) { let s = 0; for (const g of l) if ((g.x - f.x) ** 2 + (g.y - f.y) ** 2 < 0.0081) s += g.area; if (s > most) { most = s; best = f; } }
      const its = middle(l.filter(g => (g.x - best.x) ** 2 + (g.y - best.y) ** 2 < 0.0081));
      at = near(its.x, its.y, 0.012).length ? its : { x: best.x, y: best.y, a: 1 };
    }
    const pt = Number(key.split("|")[0]) as Part, here = near(at.x, at.y, 0.04), front = here[0]!.z > 0;
    // (as far out as the lamp is there: one that runs round the car's corner is further back at its outer end)
    const z = front ? Math.max(...here.map(f => f.z)) + 0.01 : Math.min(...here.map(f => f.z)) - 0.01;
    const lo = Math.min(...l.map(f => f.x)), hi = Math.max(...l.map(f => f.x));
    const dir: V3 = key.endsWith("|m") ? [Math.sign(at.x), 0, 0] : [0, 0, front ? 1 : -1];
    const size = pt === PART.HEAD ? 0.2 : pt === PART.TAIL ? Math.min(0.24, Math.max(0.12, (hi - lo) * 0.6)) : pt === PART.REVERSE ? 0.08 : 0.06;
    out.push({ p: [at.x, at.y, z], dir, size, part: pt });
  }
  return out;
}

/** a baked piece's lamps' triangles (the few that `lampSpots` wants: nothing's made for the rest) */
function* pieceTris(p: Piece): Generator<{ a: V3; b: V3; c: V3; part: number }> {
  const P = (i: number): V3 => [p.pos[i * 3]!, p.pos[i * 3 + 1]!, p.pos[i * 3 + 2]!];
  for (let t = 0; t < p.idx.length; t += 3) {
    const part = p.part[p.idx[t]!]!;
    if (LAMP_PARTS.has(part)) yield { a: P(p.idx[t]!), b: P(p.idx[t + 1]!), c: P(p.idx[t + 2]!), part };
  }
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
  if (m?.format === "made") {
    // (made here: nothing to fetch; no number plates on a camp's own)
    const c = sandMade(id)!;
    lodsOf.set(id, l = { geometries: c.lods, wheels: c.spots.map(w => ({ ...w })), lamps: c.lamps, plates: [[], [], []] });
    return l;
  }
  const src = sources.get(id);
  if (!src) return null;
  const made = shapeSteps(src);
  let step = made.next();
  while (!step.done) step = made.next();
  lodsOf.set(id, l = step.value);
  if (fetchedLods.has(id)) src.pieces = NO_PIECES;
  return l;
}

/** A model's shapes made of its file's pieces, a level at a time (each `yield` a place to stop for a frame); what it returns in the end is them all. */
function* shapeSteps(src: ModelSource): Generator<void, ModelLods> {
  const P = src.pieces, shapes = [P["lod.body"], P["mid.body"], P["far.body"]], id = src.id;
  const l: ModelLods = { geometries: [], wheels: wheelSpots(id, src.info), lamps: lampSpots(pieceTris(P["lod.body"])), plates: [] };
  // (a far shape too plain to have anything there: where the one before it has its plate)
  let before: PlateSpot[] = [];
  const known = measuresOf(id);
  for (const p of shapes) {
    yield;
    l.geometries.push(geometryOf([p]));
    yield;
    const at = fitPlates(id, use => { for (const t of pieceCorners(p)) use(t); }, src.info.wheel.radius, src.info.size), was = before;
    // (one that's well behind where the near model has it lies in a hole, its grille's mesh gone from this shape: there, then)
    const right = (s: PlateSpot | undefined, end: 1 | -1) => { const k = s && known?.plates.find(q => q.end === end); return k && (k.z - s.z) * end > 0.06 ? plateSpot(k.shape, end, k.x, k.y, k.z, k.tilt) : s; };
    l.plates.push(before = ([1, -1] as const).flatMap(end => right(at.find(s => s.end === end), end) ?? was.find(s => s.end === end) ?? []));
  }
  return l;
}

/** A model's shapes made ahead of its first car, with the frames let through between the levels. */
async function shapesGently(id: string): Promise<void> {
  const src = sources.get(id);
  if (!src || lodsOf.has(id)) return;
  const made = shapeSteps(src);
  let step = made.next();
  for (; !step.done; step = made.next()) await breath();
  // (unless it's gone, or been made, meanwhile)
  if (sources.get(id) === src && !lodsOf.has(id)) {
    lodsOf.set(id, step.value);
    if (fetchedLods.has(id)) src.pieces = NO_PIECES;
  } else for (const g of step.value.geometries) g.dispose();
}

// ---- the near pieces: the model's own materials ---------------------------------------------------

const onPhone = () => WHEEL_DETAIL.nearMax < 10;

/** a model's near file, read: its pieces as three.js objects (their materials made ready), and what's measured (`known`: on its shape, beforehand; without it, that's done as its rig is made) */
export interface NearSource { id: string; body: THREE.Object3D; door: THREE.Object3D | null; steer: THREE.Object3D | null; wheel: THREE.Object3D; caliper: THREE.Object3D | null; info: ModelInfo; known?: Measures | null }

const nears = new Map<string, NearSource>();
const nearLoading = new Map<string, Promise<boolean>>();

/** A model's near file, if it's in. */
export function nearSource(id: string): NearSource | null {
  return nears.get(id) ?? null;
}

/**
 * How many models' near files are kept: each is 20 to 60 MB of memory once it's drawn (its pictures
 * unpacked, its faces: tools/model-cars/pack.mjs's `room` sees to the pictures), so they're fetched when a car of theirs is wanted close by, and those longest
 * out of use go when there are more than this. (One that's on show, or put by for a moment, stays.)
 */
export const NEAR_KEPT = { desktop: 16, phone: 7 } as const;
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

/** A model that'll be wanted close by in a moment: its near file fetched now, or kept if it's in. True once it's in. */
export function soonNear(id: string): boolean {
  lastUse.set(id, ++use);
  if (nears.has(id)) return true;
  void loadNear(id);
  return false;
}

/** Is a model's near file in? */
export const nearIn = (id: string): boolean => nears.has(id);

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
  for (const o of [src.body, src.door, src.steer, src.wheel, src.caliper]) o?.traverse(x => {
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
  p = readFile(modelUrl(m, onPhone() && m.phone ? "phone" : "file")).then(async g => {
    const src: NearSource = { ...nearFromScene(id, g.scene), known: measuresOf(id) }, parts = [src.body, src.door, src.steer, src.wheel].filter(o => o !== null);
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
  return { id, body, door: find("near.door"), steer: find("near.steer"), wheel, caliper: find("near.caliper"), info: scene.userData as ModelInfo };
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
  /** its front left brake's caliper, in the wheel's frame (null: it has none) */
  caliper: THREE.Object3D | null;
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
  tris: number;
  /** what was measured beforehand (none: its rig measures itself) */
  known: Measures | null;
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

/** (unless it's been measured beforehand, it goes over the whole model several times: stops for breath after each) */
function* rigParts(src: NearSource): Generator<void, ModelMade> {
  const info = src.info, st = info.steer, known = src.known ?? null;
  const { hip, feet } = seatFor(st.at);
  const tris = (o: THREE.Object3D | null) => { let n = 0; o?.traverse(x => { const g = (x as THREE.Mesh).geometry; if (g) n += (g.index ? g.index.count : g.getAttribute("position").count) / 3; }); return n; };
  // the door's hinge: at its front edge, just inside its skin, half way up; its handle near its back edge at the belt
  let hinge: V3 = [0.9, 0, 1], handleOut: V3 = [1, hip[1] + 0.24, 0], handleIn: V3 = [0.8, hip[1] + 0.33, 0.5], standAt: V3 = [1.6, 0, 0.8];
  // (measured from the door's own shape: doorShape.ts; its box takes in its mirror and more)
  let doorTop: number | undefined;
  const at = known ? null : doorPlaces(src.door && info.door ? src.door : src.body, hip, !!(src.door && info.door));
  if (at) { handleOut = at.handle.toArray(); yield; }
  if (known) {
    ({ hinge, handleOut, handleIn, standAt, doorTop } = known);
  } else if (at && src.door && info.door) {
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
  let door: THREE.Object3D | null = null;
  if (src.door && info.door) {
    door = src.door.clone();
    door.position.set(-hinge[0], 0, -hinge[2]);
  }
  yield;
  const lamps = known?.lamps ?? lampSpots(lampFaces(src.body, src.door));
  yield;
  const plates = known?.plates.map(p => plateSpot(p.shape, p.end, p.x, p.y, p.z, p.tilt)) ?? fitPlates(src.id, use => eachFace(src.body, use), info.wheel.radius, info.size);
  yield;
  return {
    body: src.body, door, steer: st.own ? src.steer : null, wheel: src.wheel, caliper: src.caliper, lamps, plates,
    hinge, handleOut, handleIn, standAt, doorTop,
    wheelAt: [st.at[0], st.at[1], st.at[2]], r: st.radius, tilt: st.tilt,
    // (a hydraulic rack: about 1.3 turns each way)
    // (a real one's about 470: shown as less, so hands that never leave the rim can follow it)
    lock: THREE.MathUtils.degToRad(140),
    hip, feet, swing: THREE.MathUtils.degToRad(65), spots: wheelSpots(src.id, info), tris: tris(src.body) + tris(src.door), known,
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

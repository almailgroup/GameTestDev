import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { ENV } from "../env/shared";
import { MODELS, catalogModel, type CatalogModel } from "./catalog";
import { CarMesh, PART, type LampSpot, type Part, type V3 } from "./carMesh";
import { cyberMade, cyberSource, loadCybertruck } from "./cybertruck";
import { WHEEL_DETAIL, type WheelSpot } from "./wheels";
import { doorPlaces } from "./doorShape";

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
export interface ModelSource { id: string; pieces: Record<LodPiece, Piece>; info: ModelInfo }

const sources = new Map<string, ModelSource>();
const loading = new Map<string, Promise<boolean>>();
const settled = new Set<string>();
let wanted = false;
const lodsOf = new Map<string, ModelLods>();

const url = (file: string) => `${import.meta.env.BASE_URL}assets/vehicles/${file}`;

function loader(): GLTFLoader {
  const l = new GLTFLoader();
  l.setMeshoptDecoder(MeshoptDecoder);
  return l;
}

/** A model's traffic file, read (null: not loaded yet, or it failed). */
export function modelSource(id: string): ModelSource | null {
  return sources.get(id) ?? null;
}

/** Use this model (tests: one read from its file; null to forget it). */
export function setModelSource(id: string, s: ModelSource | null): void {
  if (s) sources.set(id, s); else sources.delete(id);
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

/** Is any model still on its way? */
export function modelsPending(): boolean {
  return MODELS.some(m => modelPending(m.id));
}

let cyberSettled = false;

/** Load a model's traffic file (once; later calls get the same promise). Resolves true once it's ready. */
export function loadModel(id: string): Promise<boolean> {
  let p = loading.get(id);
  if (p) return p;
  const m = catalogModel(id);
  if (!m) return Promise.resolve(false);
  if (m.format === "cyber") p = loadCybertruck(url(m.file)).finally(() => { cyberSettled = true; });
  else p = loader().loadAsync(url(m.lods ?? m.file)).then(g => { setModelSource(id, lodsFromScene(id, g.scene)); settled.add(id); return true; }, e => {
    console.warn(`no ${id} model: it isn't in the traffic`, e);
    settled.add(id);
    return false;
  });
  loading.set(id, p);
  return p;
}

/**
 * Load every model: the traffic's files, a few at a time (each a few hundred KB); resolves once
 * they're in. Then, on a desktop, the near ones one after another (on a phone only when one's
 * wanted close by). (Use `modelsLoaded`: this once.)
 */
async function loadModels(): Promise<void> {
  wanted = true;
  // (the most common first)
  const order = [...MODELS].sort((a, b) => b.weight - a.weight);
  const queue = [...order];
  await Promise.all([0, 1, 2].map(async () => { for (let m = queue.shift(); m; m = queue.shift()) await loadModel(m.id); }));
  // (resolved here: the near ones load on behind)
  if (!onPhone()) void (async () => { for (const m of order) if (m.format === "model") await loadNear(m.id); })();
}

let all: Promise<void> | null = null;
/** Every model's traffic file loading (once): resolves once they're in (or failed). */
export function modelsLoaded(): Promise<void> {
  return (all ??= loadModels());
}

/** A loaded traffic file's pieces, as plain arrays. */
export function lodsFromScene(id: string, scene: THREE.Object3D): ModelSource {
  scene.updateMatrixWorld(true);
  const pieces: Partial<Record<LodPiece, Piece>> = {};
  const nm = new THREE.Matrix3(), v = new THREE.Vector3();
  // (three's loader takes the dots out of the names: "lod.body" is "lodbody")
  const byName = new Map<string, LodPiece>(LOD_PIECES.map(p => [p.replace(".", ""), p]));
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
  const missing = LOD_PIECES.filter(r => !pieces[r]);
  if (missing.length) throw new Error(`the ${id} model has no ${missing.join(", ")}`);
  return { id, pieces: pieces as Record<LodPiece, Piece>, info: scene.userData as ModelInfo };
}

// ---- the traffic's shapes ---------------------------------------------------------------------------

/** Pieces as one geometry for the car material (and a CarMesh's faces: the number plates). */
function geometryOf(list: Piece[], extra: CarMesh | null): THREE.BufferGeometry {
  let nv = 0;
  for (const p of list) nv += p.pos.length / 3;
  const en = extra ? extra.pos.length / 3 : 0;
  nv += en;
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
  if (extra) {
    for (let i = 0; i < en; i++) {
      for (let a = 0; a < 3; a++) { pos[(vo + i) * 3 + a] = extra.pos[i * 3 + a]!; nor[(vo + i) * 3 + a] = Math.round(extra.nor[i * 3 + a]! * 127); col[(vo + i) * 3 + a] = Math.round(extra.col[i * 3 + a]! * 255); }
      fx[(vo + i) * 2] = Math.round(extra.fx[i * 2]! * 255); fx[(vo + i) * 2 + 1] = Math.round(extra.fx[i * 2 + 1]! * 255); part[vo + i] = extra.part[i]!;
    }
    for (let t = 0; t < extra.idx.length; t++) idx.push(extra.idx[t]! + vo);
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

/** the body's nose (1) or tail (−1) at height y round the middle: where its faces are furthest out along lines down the length at x = 0 and ±0.2 (−Infinity·end: none there) */
export function endZ(p: Piece, y: number, end: 1 | -1): number {
  let best = -Infinity;
  const P = p.pos, I = p.idx;
  for (const x of [0, -0.2, 0.2]) {
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t]! * 3, b = I[t + 1]! * 3, c = I[t + 2]! * 3;
      const ax = P[a]!, ay = P[a + 1]!, bx = P[b]!, by = P[b + 1]!, cx = P[c]!, cy = P[c + 1]!;
      if (Math.min(ax, bx, cx) > x || Math.max(ax, bx, cx) < x || Math.min(ay, by, cy) > y || Math.max(ay, by, cy) < y) continue;
      const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
      if (u < 0 || v < 0 || u + v > 1) continue;
      best = Math.max(best, end * (u * P[a + 2]! + v * P[b + 2]! + (1 - u - v) * P[c + 2]!));
    }
  }
  return end * best;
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
export function wheelSpots(info: ModelInfo): WheelSpot[] {
  const r = info.wheel.radius, front = Math.max(...info.wheels.map(w => w.z));
  const sorted = [...info.wheels].sort((a, b) => b.z - a.z || b.x - a.x);
  return sorted.map(w => ({ x: w.x, z: w.z, radius: r, width: info.wheel.width, front: w.z > front - 0.3, style: "alloy", side: w.x > 0 ? 1 : -1, shade: 1 }));
}

/** A model's shapes for the traffic and car parks: near, middling, far (the car material's); its wheels and lamps. */
export interface ModelLods { geometries: THREE.BufferGeometry[]; wheels: WheelSpot[]; lamps: LampSpot[] }

/** A model's shapes (made the first time, from its loaded file), or null if it isn't loaded. */
export function modelLods(id: string): ModelLods | null {
  let l = lodsOf.get(id);
  if (l) return l;
  const m = catalogModel(id);
  if (m?.format === "cyber") {
    // (the Cybertruck's model is a few thousand triangles: the same near and far)
    const c = cyberMade();
    if (!c) return null;
    l = { geometries: [c.body, c.body, c.body], wheels: c.spots.map(w => ({ ...w })), lamps: c.lamps };
    lodsOf.set(id, l);
    return l;
  }
  const src = sources.get(id);
  if (!src) return null;
  const P = src.pieces, near = new CarMesh(), plain = new CarMesh();
  const ys = plateHeights(src);
  plates(near, P["lod.body"], ys, true);
  plates(plain, P["mid.body"], ys, false);
  l = {
    geometries: [geometryOf([P["lod.body"]], near), geometryOf([P["mid.body"]], plain), geometryOf([P["far.body"]], null)],
    wheels: wheelSpots(src.info), lamps: lampSpots(pieceTris(P["lod.body"])),
  };
  lodsOf.set(id, l);
  return l;
}

// ---- number plates ---------------------------------------------------------------------------------

const RUBBER = "#151618";

/** where the plates go: front and back, in the middle of the bumpers (a little over the wheels' middles: under the lamps) */
function plateHeights(src: ModelSource): [number, number] {
  const r = src.info.wheel.radius, h = src.info.size.height;
  return [r * 1.25 + 0.02 * h, Math.min(r * 2.4, r * 1.6 + 0.15 * h)];
}

/** The number plates, front and back: the game's own made-up ones (blank white, dark marks no one can read). */
function plates(m: CarMesh, body: Piece, ys: [number, number], fine: boolean): void {
  const hw = 0.26, hh = 0.058;
  for (const [end, y] of [[1, ys[0]], [-1, ys[1]]] as const) {
    const z0 = endZ(body, y, end);
    if (!Number.isFinite(z0)) continue;
    const z = z0 + end * 0.012;
    m.rbox([0, y, z - end * 0.01], [hw + 0.012, hh + 0.012, 0.01], 0.008, { color: RUBBER }, { k: 1 });
    m.zpanel(z + end * 0.002, end, 0, y, hw, hh, 0.008, { color: "#efeee8", gloss: 0.3 }, false, 1);
    if (!fine) continue;
    const zz = z + end * 0.004, at = (u: number) => end * u;
    m.zpanel(zz, end, at(-hw + 0.05), y + 0.018, 0.035, 0.008, 0.002, { color: "#2a2c30" }, false, 0);
    m.zpanel(zz, end, at(-hw + 0.05), y - 0.016, 0.03, 0.01, 0.002, { color: "#2a2c30" }, false, 0);
    m.zpanel(zz, end, at(-hw + 0.105), y, 0.002, hh - 0.01, 0, { color: "#2a2c30" }, false, 0);
    for (let i = 0; i < 5; i++) m.zpanel(zz, end, at(-hw + 0.16 + i * 0.07), y, 0.016, 0.03, 0.006, { color: "#3a3c40" }, false, 1);
  }
}

// ---- the near pieces: the model's own materials ---------------------------------------------------

const onPhone = () => WHEEL_DETAIL.nearMax < 10;

/** a model's near file, read: its pieces as three.js objects (their materials made ready), and what's measured */
export interface NearSource { id: string; body: THREE.Object3D; door: THREE.Object3D | null; steer: THREE.Object3D | null; wheel: THREE.Object3D; info: ModelInfo }

const nears = new Map<string, NearSource>();
const nearLoading = new Map<string, Promise<boolean>>();

/** A model's near file, if it's in. */
export function nearSource(id: string): NearSource | null {
  return nears.get(id) ?? null;
}

/** Load a model's near file (once; a phone's on a phone). */
export function loadNear(id: string): Promise<boolean> {
  let p = nearLoading.get(id);
  if (p) return p;
  const m = catalogModel(id);
  if (!m || m.format !== "model") return Promise.resolve(false);
  const file = onPhone() && m.phone ? m.phone : m.file;
  p = loader().loadAsync(url(file)).then(g => { nears.set(id, nearFromScene(id, g.scene)); madeOf.delete(id); return true; }, e => {
    console.warn(`no near ${id} model`, e);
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

/** the lamps a material lights (its extras' `lamp`, the build tool's) */
export type LampKind = "head" | "drl" | "tail" | "brake" | "reverse" | "indL" | "indR";
const LAMP_KINDS = new Set<string>(["head", "drl", "tail", "brake", "reverse", "indL", "indR"]);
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
      if (role === "lamp" && LAMP_KINDS.has(mat.userData.lamp)) {
        mat.userData.lampKind = mat.userData.lamp as LampKind;
        if (!mat.emissiveMap) mat.emissive.set(0x000000);
      }
    }
  });
  const body = find("near.body"), wheel = find("near.wheel");
  if (!body || !wheel) throw new Error(`the ${id} model has no near body or wheel`);
  return { id, body, door: find("near.door"), steer: find("near.steer"), wheel, info: scene.userData as ModelInfo };
}

/** every triangle of an object's meshes (in the object's frame), each with its lamp's part (0 if not a lamp) */
function* objectTris(root: THREE.Object3D): Generator<{ a: V3; b: V3; c: V3; part: number }> {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), m = new THREE.Matrix4(), v = new THREE.Vector3();
  const meshes: THREE.Mesh[] = [];
  root.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  for (const mesh of meshes) {
    m.multiplyMatrices(inv, mesh.matrixWorld);
    const g = mesh.geometry, p = g.getAttribute("position"), I = g.index;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups = g.groups.length ? g.groups : [{ start: 0, count: I ? I.count : p.count, materialIndex: 0 }];
    for (const gr of groups) {
      const kind = mats[gr.materialIndex ?? 0]?.userData.lampKind as LampKind | undefined;
      const part = kind ? LAMP_PART[kind] : 0;
      const P = (i: number): V3 => { v.fromBufferAttribute(p, i).applyMatrix4(m); return [v.x, v.y, v.z]; };
      for (let t = gr.start; t < gr.start + gr.count; t += 3) {
        const a = I ? I.getX(t) : t, b = I ? I.getX(t + 1) : t + 1, c = I ? I.getX(t + 2) : t + 2;
        yield { a: P(a), b: P(b), c: P(c), part };
      }
    }
  }
}

/** an object's outermost (or innermost, `inner`) x within r (in y and z) of (y, z), on its +x side */
function sideX(root: THREE.Object3D, y: number, z: number, r: number, inner = false, fallback = 0.9): number {
  let best = inner ? Infinity : -Infinity;
  for (const t of objectTris(root)) for (const q of [t.a, t.b, t.c]) {
    if (Math.abs(q[1] - y) > r || Math.abs(q[2] - z) > r || q[0] < 0.3) continue;
    best = inner ? Math.min(best, q[0]) : Math.max(best, q[0]);
  }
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
  tris: number;
}

const madeOf = new Map<string, ModelMade>();

/** A model's rig parts (made the first time, from its near file), or null if that isn't in (its loading started). */
export function modelMade(id: string): ModelMade | null {
  let m = madeOf.get(id);
  if (m) return m;
  const src = nears.get(id);
  if (!src) { void loadNear(id); return null; }
  madeOf.set(id, m = makeRigParts(src));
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

function makeRigParts(src: NearSource): ModelMade {
  const info = src.info, st = info.steer;
  const { hip, feet } = seatFor(st.at);
  const tris = (o: THREE.Object3D | null) => { let n = 0; o?.traverse(x => { const g = (x as THREE.Mesh).geometry; if (g) n += (g.index ? g.index.count : g.getAttribute("position").count) / 3; }); return n; };
  // the door's hinge: at its front edge, just inside its skin, half way up; its handle near its back edge at the belt
  let hinge: V3 = [0.9, 0, 1], handleOut: V3 = [1, hip[1] + 0.24, 0], handleIn: V3 = [0.8, hip[1] + 0.33, 0.5], standAt: V3 = [1.6, 0, 0.8];
  // (measured from the door's own shape: doorShape.ts; its box takes in its mirror and more)
  const at = doorPlaces(objectTris(src.door && info.door ? src.door : src.body), hip, !!(src.door && info.door));
  let doorTop: number | undefined;
  handleOut = at.handle.toArray();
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
  let door: THREE.Object3D | null = null;
  if (src.door && info.door) {
    door = src.door.clone();
    door.position.set(-hinge[0], 0, -hinge[2]);
  }
  return {
    body: src.body, door, steer: st.own ? src.steer : null, wheel: src.wheel,
    lamps: lampSpots([...objectTris(src.body), ...(src.door ? objectTris(src.door) : [])]),
    hinge, handleOut, handleIn, standAt, doorTop,
    wheelAt: [st.at[0], st.at[1], st.at[2]], r: st.radius, tilt: st.tilt,
    // (a hydraulic rack: about 1.3 turns each way)
    lock: THREE.MathUtils.degToRad(470),
    hip, feet, swing: THREE.MathUtils.degToRad(65), spots: wheelSpots(info), tris: tris(src.body) + tris(src.door),
  };
}

/** for tests: a near source as if loaded */
export function setNearSource(id: string, s: NearSource | null): void {
  if (s) nears.set(id, s); else nears.delete(id);
  madeOf.delete(id);
}

export type { CatalogModel };

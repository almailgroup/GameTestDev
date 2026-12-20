import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { CarMesh, PART, type LampSpot, type Look, type Part, type V3 } from "./carMesh";
import type { CyberMade } from "./cybertruck";
import type { WheelSpot } from "./wheels";

/**
 * The full-size SUVs made from real models (public/assets/vehicles/<name>.glb, built by
 * tools/build-model-cars.mjs from Ddiaz Design's models on Sketchfab, CC BY-NC-SA 4.0: see
 * CREDITS.md there): a full-size SUV in the Land Cruiser 300's style, a luxury one in the QX80's,
 * a hybrid one in the LX700h's. The makers' badges and lettering were taken out when they were built.
 *
 * Each file holds, in the vehicle frame (front +z, +x its left, the tyres on y = 0), already
 * coloured by corner and told face by face what each is (paint, glass, chrome, the cabin, the
 * lamps: carMesh.ts's PART, for the car material):
 *
 * - `near.body`: the body with its cabin (what's seen, from outside and from the seats), its
 *   lamps as their own faces (headlamps, running lights, tail lamps, reversing lamps, indicators);
 * - `near.door`: the driver's door (front left), the model's own, where it is on the car;
 * - `near.steer`: the steering wheel in its own frame (its rim in x-y, +z its column, towards the driver);
 * - `near.wheel`: one wheel (the front left) in its own frame (its axle along x, outside +x);
 * - `mid.body`, `far.body`: cheaper bodies, outside only, for further off;
 * - in its scene's extras: its size, where the four wheels are, a wheel's size, the steering
 *   wheel's middle, tilt and radius, the door's bounds.
 *
 * This makes the driveable rig's parts (vehicleRig.ts: the same as the Cybertruck's) and the
 * traffic's and car parks' shapes from them. Until a car's file has loaded it has no rig and is
 * drawn as the plain 4×4 (vehicles.ts).
 */

export const MODEL_CARS = ["lc300", "qx80", "lx700h"] as const;
export type ModelCarName = (typeof MODEL_CARS)[number];

export function isModelCar(name: string): name is ModelCarName {
  return (MODEL_CARS as readonly string[]).includes(name);
}

/** a piece of a model: plain arrays in the vehicle frame (or the piece's own) */
export interface Piece { pos: Float32Array; nor: Float32Array; col: Uint8Array; fx: Uint8Array; part: Uint8Array; idx: Uint32Array }

export const PIECES = ["near.body", "near.door", "near.steer", "near.wheel", "mid.body", "far.body"] as const;
export type PieceName = (typeof PIECES)[number];

/** what the build tool measured (the scene's extras) */
export interface ModelInfo {
  title: string; author: string; source: string; licence: string; scale: number;
  size: { length: number; width: number; height: number };
  wheels: { x: number; y: number; z: number }[];
  wheel: { radius: number; width: number; outside: number; inside: number };
  steer: { at: V3; tilt: number; radius: number };
  door: { lo: V3; hi: V3 };
  triangles: Record<string, number>;
}

export interface ModelSource { name: ModelCarName; pieces: Record<PieceName, Piece>; info: ModelInfo }

/**
 * Where things are in each (measured off the models): the driver's hip and heels (y, z: x is the
 * steering wheel's), the outside door handle (z, y), how far the door opens, the number plates'
 * heights (front, back), and the paints of its variants (null: the model's own white).
 */
interface Fit { hip: [number, number]; feet: [number, number]; handle: [number, number]; swing: number; plates: [number, number]; paints: (string | null)[] }
export const FIT: Record<ModelCarName, Fit> = {
  // (the VX.R's pearl white, its silver and its black; white is most of Kuwait's)
  lc300: { hip: [0.92, -0.04], feet: [0.68, 0.78], handle: [-0.08, 1.16], swing: 66, plates: [0.55, 1.0], paints: [null, null, "#a9adb1", "#16181b"] },
  // (the QX80-style one's own white twice, black and grey; the LX700h-style one white, its model's
  // own bronze-grey, black and silver)
  qx80: { hip: [0.9, 0.08], feet: [0.64, 0.92], handle: [0.15, 1.16], swing: 64, plates: [0.444, 1.071], paints: [null, null, "#1a1c20", "#6b6e70"] },
  lx700h: { hip: [0.84, -0.14], feet: [0.62, 0.72], handle: [-0.01, 1.08], swing: 64, plates: [0.696, 0.88], paints: ["#ecebe6", null, "#1b1c1f", "#8c8f93"] },
};

const sources = new Map<ModelCarName, ModelSource>();
const loading = new Map<ModelCarName, Promise<boolean>>();
/** the ones whose loading has finished (well or not) */
const settled = new Set<ModelCarName>();
let wanted = false;
const madeOf = new Map<ModelCarName, CyberMade>();
const lodsOf = new Map<ModelCarName, ModelLods>();

/** A car's loaded model, or null (not loaded yet, or it failed). */
export function modelCarSource(name: ModelCarName): ModelSource | null {
  return sources.get(name) ?? null;
}

/** Use this model (tests: one read from the file; null to forget it). */
export function setModelCarSource(name: ModelCarName, s: ModelSource | null): void {
  if (s) sources.set(name, s); else sources.delete(name);
  madeOf.delete(name);
  lodsOf.delete(name);
}

/** Load a car's model (once; later calls get the same promise). Resolves true once it's ready. */
export function loadModelCar(name: ModelCarName, url = `${import.meta.env.BASE_URL}assets/vehicles/${name}.glb`): Promise<boolean> {
  let p = loading.get(name);
  if (p) return p;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  p = loader.loadAsync(url).then(g => { setModelCarSource(name, modelFromScene(name, g.scene)); settled.add(name); return true; }, e => {
    console.warn(`no ${name} model: it stays a plain 4×4`, e);
    settled.add(name);
    return false;
  });
  loading.set(name, p);
  return p;
}

/** Load every one of them (main.ts: one after another, so the first is ready soonest). */
export async function loadModelCars(): Promise<void> {
  wanted = true;
  for (const n of MODEL_CARS) await loadModelCar(n);
}

/** Is a car's model still on its way (loadModelCars called, its file not in yet)? (Places that park one wait for it.) */
export function modelCarPending(name: ModelCarName): boolean {
  return wanted && !settled.has(name);
}

/** A loaded scene's pieces (each mesh named for its piece), in their frames, as plain arrays. */
export function modelFromScene(name: ModelCarName, scene: THREE.Object3D): ModelSource {
  scene.updateMatrixWorld(true);
  const pieces: Partial<Record<PieceName, Piece>> = {};
  const nm = new THREE.Matrix3(), v = new THREE.Vector3();
  // (three's loader takes the dots out of the names: "near.body" is "nearbody")
  const byName = new Map<string, PieceName>(PIECES.map(p => [p.replace(".", ""), p]));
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
    const idx = Uint32Array.from(g.index!.array as ArrayLike<number>);
    pieces[piece] = { pos, nor, col, fx, part, idx };
  });
  const missing = PIECES.filter(r => !pieces[r]);
  if (missing.length) throw new Error(`the ${name} model has no ${missing.join(", ")}`);
  return { name, pieces: pieces as Record<PieceName, Piece>, info: scene.userData as ModelInfo };
}

// ---- geometry -------------------------------------------------------------------------------------

/** Pieces (each moved by `shift`, and only the faces `keep` lets through) and a CarMesh's faces as one geometry, glass in group 1 if `groups`. */
function geometryOf(list: { p: Piece; shift?: V3; keep?: (part: number) => boolean }[], extra: CarMesh | null, groups: boolean): THREE.BufferGeometry {
  let nv = 0;
  for (const { p } of list) nv += p.pos.length / 3;
  const en = extra ? extra.pos.length / 3 : 0;
  nv += en;
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 3), col = new Uint8Array(nv * 3), fx = new Uint8Array(nv * 2), part = new Uint8Array(nv);
  const solid: number[] = [], glass: number[] = [];
  let vo = 0;
  for (const { p, shift, keep } of list) {
    const n = p.pos.length / 3, s = shift ?? [0, 0, 0];
    for (let i = 0; i < n; i++) {
      for (let a = 0; a < 3; a++) { pos[(vo + i) * 3 + a] = p.pos[i * 3 + a]! + s[a]!; nor[(vo + i) * 3 + a] = Math.round(p.nor[i * 3 + a]! * 127); col[(vo + i) * 3 + a] = p.col[i * 3 + a]!; }
      fx[(vo + i) * 2] = p.fx[i * 2]!; fx[(vo + i) * 2 + 1] = p.fx[i * 2 + 1]!; part[vo + i] = p.part[i]!;
    }
    for (let t = 0; t < p.idx.length; t += 3) {
      const a = p.idx[t]!, pt = p.part[a]!;
      if (keep && !keep(pt)) continue;
      (groups && pt === PART.GLASS ? glass : solid).push(a + vo, p.idx[t + 1]! + vo, p.idx[t + 2]! + vo);
    }
    vo += n;
  }
  if (extra) {
    for (let i = 0; i < en; i++) {
      for (let a = 0; a < 3; a++) { pos[(vo + i) * 3 + a] = extra.pos[i * 3 + a]!; nor[(vo + i) * 3 + a] = Math.round(extra.nor[i * 3 + a]! * 127); col[(vo + i) * 3 + a] = Math.round(extra.col[i * 3 + a]! * 255); }
      fx[(vo + i) * 2] = Math.round(extra.fx[i * 2]! * 255); fx[(vo + i) * 2 + 1] = Math.round(extra.fx[i * 2 + 1]! * 255); part[vo + i] = extra.part[i]!;
    }
    for (let t = 0; t < extra.idx.length; t += 3) (groups && extra.part[extra.idx[t]!] === PART.GLASS ? glass : solid).push(extra.idx[t]! + vo, extra.idx[t + 1]! + vo, extra.idx[t + 2]! + vo);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3, true));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
  g.setAttribute("aFx", new THREE.BufferAttribute(fx, 2, true));
  g.setAttribute("aPart", new THREE.BufferAttribute(part, 1));
  const idx = [...solid, ...glass];
  g.setIndex(new THREE.BufferAttribute(nv > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx), 1));
  if (groups) { g.addGroup(0, solid.length, 0); g.addGroup(solid.length, glass.length, 1); }
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** a piece's corners within `r` (in y and z) of (y, z): their x, outermost (or innermost with `inner`) */
function sideX(p: Piece, y: number, z: number, r: number, inner = false, fallback = 0.9): number {
  let best = inner ? Infinity : -Infinity;
  for (let i = 0; i < p.pos.length; i += 3) {
    if (Math.abs(p.pos[i + 1]! - y) > r || Math.abs(p.pos[i + 2]! - z) > r || p.pos[i]! < 0.3) continue;
    best = inner ? Math.min(best, p.pos[i]!) : Math.max(best, p.pos[i]!);
  }
  return Number.isFinite(best) ? best : fallback;
}

/** the body's nose (1) or tail (−1) at height y round the middle: where its faces are furthest out along
 *  lines down the length at x = 0 and ±0.2 (a plate's width). Rays, not corners: a simplified tailgate is
 *  a few big faces with no corner near the middle, so the corners found there were the cabin's. */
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

const RUBBER = "#151618";

/** The number plates, front and back: the game's own made-up ones (blank white, dark marks no one can read). */
function plates(m: CarMesh, body: Piece, ys: [number, number], fine: boolean): void {
  const hw = 0.26, hh = 0.058;
  for (const [end, y] of [[1, ys[0]], [-1, ys[1]]] as const) {
    const z = endZ(body, y, end) + end * 0.012;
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

/** The lamps' spots (for their halos and where the beams come from): each kind of lamp's faces on each side, their middle. */
function lampSpots(pieces: Piece[]): LampSpot[] {
  const sums = new Map<string, { s: V3; w: number; z: number; lo: number; hi: number }>();
  const kinds = new Set<number>([PART.HEAD, PART.TAIL, PART.BRAKE, PART.REVERSE, PART.IND_L, PART.IND_R]);
  for (const p of pieces) for (let t = 0; t < p.idx.length; t += 3) {
    const a = p.idx[t]!, b = p.idx[t + 1]!, c = p.idx[t + 2]!, pt = p.part[a]!;
    if (!kinds.has(pt)) continue;
    const P = (i: number): V3 => [p.pos[i * 3]!, p.pos[i * 3 + 1]!, p.pos[i * 3 + 2]!];
    const A = P(a), B = P(b), C = P(c);
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const area = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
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

// ---- the rig's parts ------------------------------------------------------------------------------

/** The rig's parts (made the first time, from the loaded model), or null if it isn't loaded. */
export function modelCarMade(name: ModelCarName): CyberMade | null {
  const src = sources.get(name);
  if (!src) return null;
  let m = madeOf.get(name);
  if (!m) madeOf.set(name, m = makeRigParts(src));
  return m;
}

function wheelSpots(info: ModelInfo): WheelSpot[] {
  const r = info.wheel.radius;
  const sorted = [...info.wheels].sort((a, b) => b.z - a.z || b.x - a.x);
  return sorted.map(w => ({ x: w.x, z: w.z, radius: r, width: info.wheel.width, front: w.z > 0, style: "alloy", side: w.x > 0 ? 1 : -1, shade: 1 }));
}

function makeRigParts(src: ModelSource): CyberMade {
  const fit = FIT[src.name], info = src.info, P = src.pieces;
  const body = P["near.body"], door = P["near.door"];
  // the door's hinge: at its front edge, just inside its skin, low down
  const dz = info.door.hi[2], hingeY = (info.door.lo[1] + info.door.hi[1]) / 2;
  const hinge: V3 = [sideX(door, hingeY - 0.2, dz - 0.06, 0.08) - 0.03, 0, dz - 0.02];
  const [hz, hy] = fit.handle;
  const handleOut: V3 = [sideX(door, hy, hz, 0.05) + 0.03, hy, hz];
  const yIn = fit.hip[0] + 0.33, zIn = hinge[2] - 0.3;
  const handleIn: V3 = [sideX(door, yIn, zIn, 0.06, true, hinge[0] - 0.12) - 0.02, yIn, zIn];
  const standAt: V3 = [handleOut[0] + 0.55, 0, hinge[2] - 0.15];
  const extra = new CarMesh();
  plates(extra, body, fit.plates, true);
  const lamps = lampSpots([body, door]);
  const st = info.steer;
  const x = st.at[0];
  const tris = (body.idx.length + door.idx.length) / 3 + extra.triCount;
  const r = st.radius;
  return {
    body: geometryOf([{ p: body }], extra, true),
    door: geometryOf([{ p: door, shift: [-hinge[0], 0, -hinge[2]] }], null, true),
    steer: geometryOf([{ p: P["near.steer"] }], null, false),
    wheel: geometryOf([{ p: P["near.wheel"] }], null, false),
    lamps, hinge, handleOut, handleIn, standAt,
    wheelAt: [st.at[0], st.at[1], st.at[2]], r, tilt: st.tilt, rimRadius: () => r,
    // (a hydraulic rack: about 1.3 turns each way)
    lock: THREE.MathUtils.degToRad(470),
    hip: [x, fit.hip[0], fit.hip[1]], feet: [x, fit.feet[0], fit.feet[1]],
    swing: THREE.MathUtils.degToRad(fit.swing), spots: wheelSpots(info), tris,
  };
}

// ---- the traffic's and car parks' shapes ------------------------------------------------------------

/** A loaded car's shapes for the traffic: near (the outside of the rig's body and door), middling, far; its wheels and lamps. */
export interface ModelLods { geometries: THREE.BufferGeometry[]; wheels: WheelSpot[]; lamps: LampSpot[] }

export function modelCarLods(name: ModelCarName): ModelLods | null {
  const src = sources.get(name);
  if (!src) return null;
  let l = lodsOf.get(name);
  if (l) return l;
  const P = src.pieces, fit = FIT[name];
  const outside = (pt: number) => pt !== PART.INTERIOR;
  const near = new CarMesh(), plain = new CarMesh();
  plates(near, P["near.body"], fit.plates, true);
  plates(plain, P["near.body"], fit.plates, false);
  l = {
    geometries: [
      geometryOf([{ p: P["near.body"], keep: outside }, { p: P["near.door"], keep: outside }], near, false),
      geometryOf([{ p: P["mid.body"] }], plain, false),
      geometryOf([{ p: P["far.body"] }], null, false),
    ],
    wheels: wheelSpots(src.info), lamps: lampSpots([P["near.body"], P["near.door"]]),
  };
  lodsOf.set(name, l);
  return l;
}

/** The paint a car's variant is (null: the model's own). */
export function modelCarPaint(name: ModelCarName, variant: number): string | null {
  const p = FIT[name].paints;
  return p[variant % p.length] ?? null;
}

export type { Look };

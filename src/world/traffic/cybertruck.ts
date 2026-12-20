import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { CarMesh, PART, type LampSpot, type Look, type V3 } from "./carMesh";
import type { WheelSpot } from "./wheels";

/**
 * The Cybertruck, from a real model (public/assets/vehicles/cybertruck.glb: "Tesla Cybertruck" by
 * Lexyc16 on Sketchfab, CC BY 4.0, baked by tools/build-vehicles.mjs into the vehicle frame at real
 * size). This turns the model's parts into what a driveable rig needs (vehicleRig.ts):
 *
 * - the body, in the car material: brushed stainless steel (`PART.STEEL`), see-through tinted glass,
 *   glossy black window frames and bed cover, matt black cladding, and its lamps lit by the rig's
 *   lamps: the front light bar glowing as the daytime light, its two outer ends the headlamps (so
 *   the two beams, halos and road pools come from the ends of the bar, left and right); the rear bar
 *   the tail and brake lamps; the two small lamps low on the back the reversing lamps; the two in the
 *   front bumper the indicators;
 * - the driver's door (front left, +x), cut out of the body's side by its outline (the model's own
 *   panel seams), skin and glass, given a thickness, a door card with an armrest, pull and lever
 *   inside, hinged at its front edge; the opening it leaves lined (the A and B pillars' faces, the
 *   sill, the roof rail) so an open door shows the cabin, not through the car;
 * - a cabin inside: floor, firewall, the long flat dashboard under the windscreen with its big
 *   screen in the middle, the console, two front seats and a rear bench (low enough for the sloping
 *   roof), door cards, mirror, pedals, the column, and the squared-off steering wheel ("squircle");
 * - its own wheel (tyre and rim), drawn four times.
 *
 * Loading is async (`loadCybertruck`); until it's loaded `cyberSource()` is null and a Cybertruck is
 * drawn with its plain low-detail shape (vehicles.ts), as far-off and parked ones are.
 *
 * Frame: the vehicle's (front +z, wheels on y = 0, +x its left; the driver sits on the left).
 */

export type CyberRole = "steel" | "glass" | "gloss" | "trim" | "front" | "rear" | "tyre" | "rim";
export const CYBER_ROLES: readonly CyberRole[] = ["steel", "glass", "gloss", "trim", "front", "rear", "tyre", "rim"];

/** triangles: corners (x y z), their normals, and the corners of each triangle */
export interface Tris { pos: Float32Array; nor: Float32Array; idx: Uint32Array }

/** what the build tool wrote about the model (its scene's extras) */
export interface CyberInfo {
  scale: number;
  size: { length: number; width: number; height: number };
  /** the four wheels' middles (what they turn about) */
  wheels: { x: number; y: number; z: number }[];
  /** a wheel: its radius and width, and how far its tyre reaches out (+x) and in from its middle */
  wheel: { radius: number; width: number; outside: number; inside: number };
}

export interface CyberSource { parts: Record<CyberRole, Tris>; info: CyberInfo }

let source: CyberSource | null = null;
let loading: Promise<boolean> | null = null;

/** The loaded model, or null (not loaded yet, or it failed). */
export function cyberSource(): CyberSource | null {
  return source;
}

/** Use this model (tests: one read from the file; null to forget it). */
export function setCyberSource(s: CyberSource | null): void {
  source = s;
  made = null;
}

/** Load the model (once; later calls get the same promise). Resolves true once it's ready. */
export function loadCybertruck(url = `${import.meta.env.BASE_URL}assets/vehicles/cybertruck.glb`): Promise<boolean> {
  if (loading) return loading;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  loading = loader.loadAsync(url).then(g => { setCyberSource(cyberFromScene(g.scene)); return true; }, e => {
    console.warn("no Cybertruck model: it stays in its plain shape", e);
    return false;
  });
  return loading;
}

/** The parts of a loaded scene (each mesh named for its part), in the vehicle frame, as plain triangles. */
export function cyberFromScene(scene: THREE.Object3D): CyberSource {
  scene.updateMatrixWorld(true);
  const parts: Partial<Record<CyberRole, Tris>> = {};
  const nm = new THREE.Matrix3(), v = new THREE.Vector3();
  scene.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !CYBER_ROLES.includes(m.name as CyberRole)) return;
    const g = m.geometry, p = g.getAttribute("position"), n = g.getAttribute("normal");
    // (the file's corners are quantised, their scale and place in the node: read out into floats in the vehicle's frame)
    const pos = new Float32Array(p.count * 3), nor = new Float32Array(p.count * 3);
    nm.getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      pos.set([v.x, v.y, v.z], i * 3);
      if (n) v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); else v.set(0, 1, 0);
      nor.set([v.x, v.y, v.z], i * 3);
    }
    const idx = g.index ? Uint32Array.from(g.index.array as ArrayLike<number>) : Uint32Array.from({ length: p.count }, (_, i) => i);
    parts[m.name as CyberRole] = { pos, nor, idx };
  });
  const missing = CYBER_ROLES.filter(r => !parts[r]);
  if (missing.length) throw new Error(`the Cybertruck model has no ${missing.join(", ")}`);
  return { parts: parts as Record<CyberRole, Tris>, info: scene.userData as CyberInfo };
}

// ---- the made parts --------------------------------------------------------------------------------

/** What the rig is made of (vehicleRig.ts draws it). */
export interface CyberMade {
  /** the body with its cabin (glass in group 1); the door in its hinge's frame (glass in group 1); the steering wheel in its own frame; one wheel in its own */
  body: THREE.BufferGeometry;
  door: THREE.BufferGeometry;
  steer: THREE.BufferGeometry;
  wheel: THREE.BufferGeometry;
  lamps: LampSpot[];
  hinge: V3; handleOut: V3; handleIn: V3; standAt: V3;
  /** the steering wheel: its rim's centre, its half width (to 9 and 3), the column's tilt up from level, and the rim's half width at an angle round it from 9 o'clock */
  wheelAt: V3; r: number; tilt: number;
  rimRadius(angle: number): number;
  /** the steering wheel's turn at full lock, rad */
  lock: number;
  hip: V3; feet: V3;
  swing: number;
  /** where the wheels are, FL FR RL RR as listed (the physics' spec has the same) */
  spots: WheelSpot[];
  /** how many triangles the body and the door are */
  tris: number;
}

let made: CyberMade | null = null;

/** The rig's parts (made the first time, from the loaded model), or null if it isn't loaded. */
export function cyberMade(): CyberMade | null {
  if (!source) return null;
  return made ??= makeCyber(source);
}

// ---- where things are (the vehicle frame; measured off the model's panel seams and outline) ----------

/**
 * The driver's door, seen from the side (z along, y up): two convex pieces, below and above the
 * belt's crease (its back edge bends there). The front edge runs up the front seam to the belt, then
 * back along the A pillar to the roof; the back edge follows the seam to the B pillar; the bottom is
 * the door's own lower edge, just over the black rocker; the top is past the roof's edge (the door
 * goes up to it: the roof itself faces up and isn't taken).
 */
export const DOOR_LOW: [number, number][] = [[0.236, 0.5], [1.317, 0.5], [1.307, 1.275], [0.196, 1.275]];
export const DOOR_HIGH: [number, number][] = [[0.196, 1.275], [1.307, 1.275], [1.306, 1.33], [0.9, 1.87], [0.12, 1.87], [0.121, 1.79]];
/** the door's outline all round (z, y), anticlockwise from its bottom back corner */
const DOOR_OUTLINE: [number, number][] = [[0.236, 0.5], [1.317, 0.5], [1.307, 1.275], [1.306, 1.33], [0.9, 1.87], [0.12, 1.87], [0.121, 1.79], [0.196, 1.275]];
/** the door's front (hinge) and back edges low down, and the top of its card (the window's sill) */
const Z0 = 1.317, Z1 = 0.236, SILL_IN = 1.36;
/** the outside handle: the little recess at the back of the door under the belt */
const HANDLE: [number, number] = [0.39, 1.23];
/** how thick the door is (and the opening's lining): below the window, and round the window */
const DEPTH = 0.09, FRAME = 0.035;

/**
 * The driving position (as vehicleRig.ts's: SAE J1100-style numbers): a pickup's high seat over the
 * floor (the battery is under it), the hip 1.45 m behind the front axle, the wheel 0.42 m ahead of
 * the hip and 0.345 m over it, its column 23° up; a seated adult's head (0.85 m over the hip) 0.11 m
 * under the roof.
 */
const POS = { x: 0.42, hip: [0.875, 0.5] as [number, number], floor: 0.56, feet: [0.6, 1.32] as [number, number], wheel: [1.22, 0.92] as [number, number], tilt: 0.4, rear: 0.92 };
/** the steering wheel: a squircle (a superellipse, power 4), wider than tall, as the real one */
export const RIM = { a: 0.178, b: 0.142, n: 4, tube: 0.017 };
/** the steering's turn at full lock: steer-by-wire, about 170° each way */
const LOCK = THREE.MathUtils.degToRad(170);

/** The squircle's half width at `angle` round from its 9 o'clock (its own frame). */
export function rimRadius(angle: number): number {
  const c = Math.abs(Math.cos(angle)) / RIM.a, s = Math.abs(Math.sin(angle)) / RIM.b;
  return 1 / Math.pow(c ** RIM.n + s ** RIM.n, 1 / RIM.n);
}

// ---- clipping triangles ------------------------------------------------------------------------------

interface Cv { p: V3; n: V3 }
type Half = (p: V3) => number;

function lerpV(a: V3, b: V3, t: number): V3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** the part of a convex polygon where f ≥ 0 (f linear in position) */
function clip(poly: Cv[], f: Half): Cv[] {
  const out: Cv[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!, fa = f(a.p), fb = f(b.p);
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) {
      const t = fa / (fa - fb);
      out.push({ p: lerpV(a.p, b.p, t), n: lerpV(a.n, b.n, t) });
    }
  }
  return out;
}

/** the half-planes (in z, y) inside an anticlockwise convex outline */
function halves(outline: [number, number][]): Half[] {
  return outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length]!;
    return (p: V3) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[2] - a[0]);
  });
}

/** Split a polygon by convex regions: the pieces inside each, and the pieces outside them all. */
function split(poly: Cv[], regions: Half[][]): { inside: Cv[][]; outside: Cv[][] } {
  const inside: Cv[][] = [];
  let outside: Cv[][] = [poly];
  for (const hs of regions) {
    const next: Cv[][] = [];
    for (const piece of outside) {
      let rest = piece;
      for (const h of hs) {
        const out = clip(rest, p => -h(p));
        if (out.length >= 3) next.push(out);
        rest = clip(rest, h);
        if (rest.length < 3) break;
      }
      if (rest.length >= 3) inside.push(rest);
    }
    outside = next;
  }
  return { inside, outside };
}

/** A convex polygon into the mesh as a fan of triangles, wound to face along its corners' normals. */
function emit(m: CarMesh, poly: Cv[], l: Look): void {
  m.look(l);
  for (let i = 1; i < poly.length - 1; i++) {
    const a = poly[0]!, b = poly[i]!, c = poly[i + 1]!;
    const u: V3 = [b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]], w: V3 = [c.p[0] - a.p[0], c.p[1] - a.p[1], c.p[2] - a.p[2]];
    const fn: V3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const area = Math.hypot(fn[0], fn[1], fn[2]);
    if (area < 1e-9) continue;
    const vn = a.n[0] + b.n[0] + c.n[0], vny = a.n[1] + b.n[1] + c.n[1], vnz = a.n[2] + b.n[2] + c.n[2];
    // (the model's double sided: some faces are wound inwards; their normals say which way is out)
    if (fn[0] * vn + fn[1] * vny + fn[2] * vnz >= 0) m.tri(a.p, b.p, c.p, a.n, b.n, c.n);
    else m.tri(a.p, c.p, b.p, a.n, c.n, b.n);
  }
}

// ---- the side's skin ----------------------------------------------------------------------------

/** The body's side surface, x at (y, z) on one side (`s`: 1 the left, −1 the right), as a lookup. */
class Side {
  private readonly t: { a: V3; b: V3; c: V3; z0: number; z1: number; y0: number; y1: number }[] = [];
  constructor(polys: { p: V3[]; n: V3 }[], readonly s: number) {
    for (const { p, n } of polys) {
      if (Math.abs(n[0]) < 0.4 || Math.sign(p[0]![0] + p[1]![0] + p[2]![0]) !== s) continue;
      const [a, b, c] = p as [V3, V3, V3];
      this.t.push({ a, b, c, z0: Math.min(a[2], b[2], c[2]), z1: Math.max(a[2], b[2], c[2]), y0: Math.min(a[1], b[1], c[1]), y1: Math.max(a[1], b[1], c[1]) });
    }
  }

  /** the outermost skin's |x| at (y, z), or NaN where there's none (a wheel arch, over the roof) */
  x(y: number, z: number): number {
    let best = NaN;
    for (const t of this.t) {
      if (z < t.z0 - 1e-6 || z > t.z1 + 1e-6 || y < t.y0 - 1e-6 || y > t.y1 + 1e-6) continue;
      const { a, b, c } = t;
      const d = (b[2] - a[2]) * (c[1] - a[1]) - (c[2] - a[2]) * (b[1] - a[1]);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((z - a[2]) * (c[1] - a[1]) - (c[2] - a[2]) * (y - a[1])) / d;
      const v = ((b[2] - a[2]) * (y - a[1]) - (z - a[2]) * (b[1] - a[1])) / d;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const x = Math.abs(a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v);
      if (!(x <= best)) best = x;
    }
    return best;
  }

  /** the same, looking a little up or down (`dy` steps) until there's skin, or `fallback` */
  near(y: number, z: number, fallback: number, dy = -0.005): number {
    for (let i = 0; i < 40; i++) {
      const x = this.x(y + dy * i, z);
      if (Number.isFinite(x)) return x;
    }
    return fallback;
  }
}

// ---- the looks --------------------------------------------------------------------------------------

const STEEL: Look = { color: "#b3b7ba", part: PART.STEEL, gloss: 0.5 };
const GLASS: Look = { color: "#10161a", part: PART.GLASS };
const GLOSS: Look = { color: "#141517", gloss: 0.7 };
const TRIM: Look = { color: "#1b1c1e", gloss: 0 };
const BAR: Look = { color: "#eef2f4", part: PART.DRL, gloss: 0.8 };
const HEADS: Look = { color: "#f4f2ec", part: PART.HEAD, gloss: 0.8 };
/** (the strip along the roof's peak: an off-road light bar, left unlit, a clear lens) */
const MARKER: Look = { color: "#c9ced2", part: PART.LENS, gloss: 0.8 };
const TAIL: Look = { color: "#a3121a", part: PART.TAIL, gloss: 0.8 };
const REVERSE: Look = { color: "#dfe3e6", part: PART.REVERSE, gloss: 0.8 };
const IND: Look = { color: "#d9dde0", part: PART.IND_L, gloss: 0.8 };
const TYRE: Look = { color: "#1b1c1e", gloss: 0 };
const RIMC: Look = { color: "#3c3f43", part: PART.CHROME, gloss: 0.4 };

/** the light bar's two ends, from this far out either side: the headlamps */
export const HEAD_FROM = 0.46;

/** a triangle of the model: its corners, its face's normal, and its corners' own normals */
interface Poly { p: V3[]; n: V3; vn: V3[] }

function polysOf(t: Tris): Poly[] {
  const out: Poly[] = [];
  const P = (i: number): V3 => [t.pos[i * 3]!, t.pos[i * 3 + 1]!, t.pos[i * 3 + 2]!];
  const N = (i: number): V3 => [t.nor[i * 3]!, t.nor[i * 3 + 1]!, t.nor[i * 3 + 2]!];
  for (let i = 0; i < t.idx.length; i += 3) {
    const a = P(t.idx[i]!), b = P(t.idx[i + 1]!), c = P(t.idx[i + 2]!);
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n: V3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    out.push({ p: [a, b, c], n: [n[0] / l, n[1] / l, n[2] / l], vn: [N(t.idx[i]!), N(t.idx[i + 1]!), N(t.idx[i + 2]!)] });
  }
  return out;
}

function corners(poly: Poly): Cv[] {
  return poly.p.map((p, i) => ({ p, n: poly.vn[i]! }));
}

function steps(a: number, b: number, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i <= n; i++) out.push(a + ((b - a) * i) / n);
  return out;
}

function makeCyber(src: CyberSource): CyberMade {
  const body = new CarMesh(), door = new CarMesh();
  const P = Object.fromEntries(CYBER_ROLES.map(r => [r, polysOf(src.parts[r])])) as Record<CyberRole, Poly[]>;
  const skin = [...P.steel, ...P.glass, ...P.gloss, ...P.trim];
  const left = new Side(skin, 1), right = new Side(skin, -1);
  const regions = [halves(DOOR_LOW), halves(DOOR_HIGH)];

  // the body's skin, the driver's door cut out of its left side
  const looks: [CyberRole, Look][] = [["steel", STEEL], ["glass", GLASS], ["gloss", GLOSS], ["trim", TRIM]];
  for (const [role, l] of looks) {
    for (const t of P[role]) {
      const c = corners(t), cx = (t.p[0]![0] + t.p[1]![0] + t.p[2]![0]) / 3;
      if (Math.abs(t.n[0]) > 0.45 && cx > 0.4) {
        const { inside, outside } = split(c, regions);
        for (const q of inside) emit(door, q, l);
        for (const q of outside) emit(body, q, l);
      } else emit(body, c, l);
    }
  }
  // the lamps: the front bar (its ends the headlamps), the marker strip over the windscreen, the indicators low in the bumper; the rear bar, the reversing lamps under it
  for (const t of P.front) {
    const c = corners(t), cy = (t.p[0]![1] + t.p[1]![1] + t.p[2]![1]) / 3, cx = (t.p[0]![0] + t.p[1]![0] + t.p[2]![0]) / 3;
    if (cy > 1.5) { emit(body, c, MARKER); continue; }
    if (cy < 0.8) { emit(body, c, { ...IND, part: cx > 0 ? PART.IND_L : PART.IND_R }); continue; }
    const { inside, outside } = split(c, [[p => p[0] - HEAD_FROM], [p => -p[0] - HEAD_FROM]]);
    for (const q of inside) emit(body, q, HEADS);
    for (const q of outside) emit(body, q, BAR);
  }
  for (const t of P.rear) {
    const cy = (t.p[0]![1] + t.p[1]![1] + t.p[2]![1]) / 3;
    emit(body, corners(t), cy > 1.1 ? TAIL : REVERSE);
  }

  // the lamps' spots (their halos, and where the beams come from)
  const lamps: LampSpot[] = [];
  const spotOf = (polys: { p: V3[] }[], part: LampSpot["part"], dir: V3, size: number, keep: (c: V3) => boolean) => {
    let w = 0, z = dir[2] > 0 ? -Infinity : Infinity;
    const c: V3 = [0, 0, 0];
    for (const t of polys) for (const p of t.p) {
      if (!keep(p)) continue;
      c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; w++;
      z = dir[2] > 0 ? Math.max(z, p[2]) : Math.min(z, p[2]);
    }
    if (w) lamps.push({ p: [c[0] / w, c[1] / w, z + dir[2] * 0.01], dir, size, part });
  };
  const bar = P.front.filter(t => { const y = (t.p[0]![1] + t.p[1]![1] + t.p[2]![1]) / 3; return y > 0.8 && y < 1.5; });
  for (const s of [1, -1]) spotOf(bar, PART.HEAD, [0, 0, 1], 0.2, p => s * p[0] >= HEAD_FROM);
  const ind = P.front.filter(t => (t.p[0]![1] + t.p[1]![1] + t.p[2]![1]) / 3 < 0.8);
  for (const s of [1, -1]) spotOf(ind, s > 0 ? PART.IND_L : PART.IND_R, [0, 0, 1], 0.06, p => s * p[0] > 0);
  const tail = P.rear.filter(t => (t.p[0]![1] + t.p[1]![1] + t.p[2]![1]) / 3 > 1.1);
  const rev = P.rear.filter(t => (t.p[0]![1] + t.p[1]![1] + t.p[2]![1]) / 3 <= 1.1);
  for (const [a, b] of [[0.45, 2], [-0.3, 0.3], [-2, -0.45]]) spotOf(tail, PART.TAIL, [0, 0, -1], 0.2, p => p[0] >= a! && p[0] <= b!);
  for (const s of [1, -1]) spotOf(rev, PART.REVERSE, [0, 0, -1], 0.09, p => s * p[0] > 0);

  // the door's thickness: its edges all round, from the skin in, and the opening's lining just outside them
  const depthAt = (y: number) => (y > SILL_IN ? FRAME : DEPTH);
  const lining = (m: CarMesh, out: number, l: (y: number) => Look) => {
    for (let i = 0; i < DOOR_OUTLINE.length; i++) {
      const a = DOOR_OUTLINE[i]!, b = DOOR_OUTLINE[(i + 1) % DOOR_OUTLINE.length]!;
      const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05));
      // (pushed this far out of the door's outline, square to the edge: the body's side of the seam)
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), oz = (b[1] - a[1]) / len * out, oy = -(b[0] - a[0]) / len * out;
      const rows: V3[][] = [];
      for (let k = 0; k <= n; k++) {
        const z = a[0] + (b[0] - a[0]) * (k / n) + oz, y0 = a[1] + (b[1] - a[1]) * (k / n) + oy;
        const x = left.near(y0, z, 0.86);
        // (the top runs past the roof's edge: down to the skin there)
        const y = Number.isFinite(left.x(y0, z)) ? y0 : skinTop(z, y0);
        rows.push([[x - 0.003, y, z], [x - depthAt(y), y, z]]);
      }
      m.grid(rows, (_i, _j) => l((a[1] + b[1]) / 2), {});
    }
  };
  const skinTop = (z: number, from: number) => { for (let y = from; y > from - 0.3; y -= 0.004) if (Number.isFinite(left.x(y, z))) return y; return from; };
  const trimIn: Look = { color: "#232426", part: PART.INTERIOR };
  const steelIn: Look = { color: "#8e9295", part: PART.STEEL, gloss: 0.3 };
  lining(door, 0, y => (y > SILL_IN ? GLOSS : steelIn));
  lining(body, -0.004, y => (y < 0.6 ? trimIn : y > SILL_IN ? GLOSS : steelIn));

  // the trim inside: dark (the real one's black and grey)
  const t = { base: "#2c2d30", seat: "#1d1e20", dash: "#1a1b1d", carpet: "#151516", head: "#3a3b3e" };
  const look = (color: string, gloss = 0, glow = 0): Look => ({ color, part: PART.INTERIOR, gloss, glow });
  const innerL = (y: number, z: number, by: number) => Math.max(0.2, left.near(y, z, 0.86) - by);
  const innerR = (y: number, z: number, by: number) => Math.max(0.2, right.near(y, z, 0.86) - by);

  // the door's card (a door's depth in from the skin), its armrest, the pull in it, the lever, a speaker
  {
    const z0 = Z0 - 0.02, z1 = Z1 + 0.012, y0 = 0.512;
    const zs = steps(z0, z1, 8), ys = steps(y0, SILL_IN, 7);
    door.grid(zs.map(z => ys.map((y): V3 => [innerL(y, z, DEPTH), y, z])), (_i, j) => (j === 5 ? look(t.seat) : look(t.base)), {});
    // (the window's sill along its top)
    door.grid(zs.map(z => [[left.near(SILL_IN, z, 0.86) - 0.004, SILL_IN, z], [innerL(SILL_IN, z, DEPTH), SILL_IN, z]] as V3[]), () => look(t.dash), { flip: true });
    const yArm = POS.hip[0] + 0.2, zArm = (z0 + z1) / 2 - 0.05, xArm = innerL(yArm, zArm, DEPTH);
    door.rbox([xArm - 0.04, yArm, zArm], [0.045, 0.03, (z0 - z1) * 0.3], 0.02, look(t.seat), { k: 2 });
    door.rbox([xArm - 0.02, yArm + 0.055, zArm + (z0 - z1) * 0.22], [0.025, 0.012, 0.06], 0.008, look("#18191b", 0.4), { k: 1 });
    const yLever = yArm + 0.13, zLever = z0 - 0.24;
    door.rbox([innerL(yLever, zLever, DEPTH) - 0.012, yLever, zLever], [0.012, 0.018, 0.05], 0.009, { color: "#9ea3a8", part: PART.CHROME, gloss: 0.8 }, { k: 1 });
    const ySpk = y0 + 0.16, zSpk = z0 - 0.22;
    door.lathe([innerL(ySpk, zSpk, DEPTH) - 0.004, ySpk, zSpk], [-1, 0, 0], [[0.0, 0.008], [0.075, 0.006], [0.085, 0.0]], 12, look("#111214"), true);
    // (a strip of light along the card, as the real one has: lit at night)
    door.rbox([innerL(SILL_IN - 0.06, zArm, DEPTH) - 0.006, SILL_IN - 0.06, zArm], [0.005, 0.005, (z0 - z1) * 0.4], 0.003, look("#cfd6dc", 0.3, 0.6), { k: 1 });
  }
  const hx = left.near(1.1, Z0 - 0.02, 0.88) - 0.01;
  const hinge: V3 = [hx, 0, Z0];
  const handleOut: V3 = [left.near(HANDLE[1], HANDLE[0], 0.9) + 0.025, HANDLE[1], HANDLE[0]];
  const yLever = POS.hip[0] + 0.33;
  const handleIn: V3 = [innerL(yLever, Z0 - 0.26, DEPTH) - 0.03, yLever, Z0 - 0.26];
  const standAt: V3 = [left.near(1.1, Z0, 0.9) + 0.55, 0, Z0 - 0.1];
  door.shift(0, [-hinge[0], 0, -hinge[2]]);

  // ---- the cabin
  const x = POS.x, [hipY, hipZ] = POS.hip, floor = POS.floor;
  const wheelAt: V3 = [x, POS.wheel[0], POS.wheel[1]];
  const back = -0.95, toe = POS.feet[1] + 0.2;
  const dashRear = wheelAt[2] + 0.13, dashTop = 1.335, front = 1.86;
  const half = (y: number, z: number, by: number) => Math.min(innerL(y, z, by), innerR(y, z, by));
  // the floor, from the toe board back, and the toe board up to the dash
  {
    const zs = steps(toe, back, 8);
    body.grid(zs.map(z => { const w = half(floor + 0.08, z, 0.08); return [[-w, floor, z], [0, floor + 0.01, z], [w, floor, z]] as V3[]; }), () => look(t.carpet), { flip: true });
    const w = half(floor + 0.2, toe, 0.1);
    body.quad([-w, floor, toe], [w, floor, toe], [w, 0.86, toe + 0.3], [-w, 0.86, toe + 0.3]);
    body.look(look(t.carpet));
    // (and the firewall up to the dash's underside)
    body.quad([-w, 0.86, toe + 0.3], [w, 0.86, toe + 0.3], [w, 1.0, front], [-w, 1.0, front]);
  }
  // the dashboard: one long flat slab under the windscreen, carried across the cabin
  {
    const prof: [number, number][] = [
      [dashTop, front], [dashTop + 0.01, dashRear + 0.2], [dashTop, dashRear + 0.04], [dashTop - 0.04, dashRear],
      [dashTop - 0.16, dashRear + 0.02], [dashTop - 0.24, dashRear + 0.1], [0.9, dashRear + 0.35], [0.9, front],
    ];
    const w = half(dashTop - 0.1, dashRear + 0.1, 0.05);
    const P2: V3[][] = prof.map(([y, z]) => [[-w, y, z], [w, y, z]]);
    P2.push(P2[0]!);
    body.grid(P2, () => look(t.dash, 0.15), {});
    body.cap(prof.map(([y, z]): V3 => [-w, y, z]), [-1, 0, 0], look(t.dash, 0.15));
    body.cap(prof.map(([y, z]): V3 => [w, y, z]), [1, 0, 0], look(t.dash, 0.15));
    // (a grey band along its face, and the vent's slot right across under the windscreen)
    body.look(look("#4a4b4d", 0.2));
    body.quad([-w + 0.02, dashTop - 0.13, dashRear + 0.003], [w - 0.02, dashTop - 0.13, dashRear + 0.003], [w - 0.02, dashTop - 0.06, dashRear - 0.005], [-w + 0.02, dashTop - 0.06, dashRear - 0.005]);
    body.panel([0, dashTop - 0.02, dashRear + 0.02], [-1, 0, 0], [0, 0.6, -0.8], w - 0.05, 0.008, 0.004, look("#0b0c0d"), 1);
    // the big screen in the middle, on its stand
    body.rbox([0, dashTop + 0.15, dashRear + 0.06], [0.215, 0.13, 0.014], 0.012, look("#0a0b0d", 0.95, 0.25), { k: 1, pitch: -0.3 });
    body.rbox([0, dashTop + 0.04, dashRear + 0.1], [0.05, 0.05, 0.02], 0.01, look(t.dash, 0.2), { k: 1, pitch: -0.3 });
  }
  // the console between the seats
  {
    const zf = dashRear + 0.05, zb = hipZ - 0.35, mid = (zf + zb) / 2;
    body.rbox([0, floor + (hipY - floor) * 0.55, mid], [0.13, (hipY - floor) * 0.55 + 0.04, (zf - zb) / 2], 0.05, look(t.dash, 0.15), { k: 2 });
    body.rbox([0, hipY + 0.16, zb + 0.18], [0.11, 0.035, 0.18], 0.03, look(t.seat), { k: 2 });
  }
  // the seats: the two in front, the bench behind (low and reclined: the roof slopes down over it)
  const seat = (cx: number, cz: number, y: number, hw: number, rest: number, recline: number) => {
    body.rbox([cx, y - 0.05, cz + 0.2], [hw, 0.065, 0.25], 0.05, look(t.seat, 0.15), { k: 2, pitch: -0.08 });
    body.rbox([cx, y - 0.16, cz + 0.2], [hw - 0.03, 0.06, 0.22], 0.02, look(t.carpet), { k: 1 });
    body.rbox([cx, y + 0.3, cz - 0.1], [hw, 0.33, 0.07], 0.06, look(t.seat, 0.15), { k: 2, pitch: -recline });
    if (rest > 0) body.rbox([cx, y + rest, cz - 0.1 - Math.sin(recline) * (rest - 0.05)], [Math.min(hw, 0.14), 0.09, 0.05], 0.045, look(t.seat, 0.15), { k: 2, pitch: -recline + 0.1 });
  };
  seat(x, hipZ, hipY, 0.25, 0.72, 0.3);
  seat(-x, hipZ, hipY, 0.25, 0.72, 0.3);
  const rz = hipZ - POS.rear;
  seat(0, rz, hipY - 0.04, Math.min(0.66, half(hipY, rz, 0.12)), 0.6, 0.38);
  // the door cards on the other side, behind the driver's door, and ahead of it
  const card = (s: 1 | -1, za: number, zb: number) => {
    if (za - zb < 0.05) return;
    const zs = steps(za, zb, 8), inner = s > 0 ? innerL : innerR;
    body.grid(zs.map(z => steps(floor + 0.03, SILL_IN, 5).map((y): V3 => [s * inner(y, z, 0.075), y, z])), (_i, j) => (j === 3 ? look(t.seat) : look(t.base)), { flip: s < 0 });
    body.grid(zs.map(z => [[s * ((s > 0 ? left : right).near(SILL_IN, z, 0.86) - 0.004), SILL_IN, z], [s * inner(SILL_IN, z, 0.075), SILL_IN, z]] as V3[]), () => look(t.dash), { flip: s > 0 });
  };
  card(-1, 1.6, back);
  card(1, 0.1, back);
  card(1, 1.6, Z0 + 0.03);
  // the back wall of the cab (the bed behind it)
  {
    const w = half(floor + 0.2, back, 0.06);
    body.quad([-w, floor, back], [-w, 1.62, back], [w, 1.62, back], [w, floor, back]);
    body.look(look(t.base));
  }
  // under the glass roof: no headliner, only a rail along each side; the mirror and the visors at the apex
  {
    for (const s of [1, -1]) {
      const zs = steps(back + 0.05, 1.3, 10);
      // (under the roof's line: ahead of the peak that's the windscreen's slope, behind it the back glass's)
      const roofY = (z: number) => (z > 0.364 ? 1.887 - ((z - 0.364) * (1.887 - 1.344)) / (1.985 - 0.364) : 1.887 - ((0.364 - z) * (1.887 - 1.726)) / (0.364 + 0.782));
      body.tube(zs.map((z): V3 => { const sd = s > 0 ? left : right, y = Math.min(skinTop(z, 1.87), roofY(z)) - 0.05; return [s * (sd.near(y, z, 0.7) - 0.04), y, z]; }), 0.025, look(t.head), 6);
    }
    body.rbox([0, 1.76, 0.5], [0.12, 0.035, 0.012], 0.01, look("#1a1b1d", 0.3), { k: 1, pitch: 0.25 });
    body.panel([0, 1.76, 0.487], [-1, 0, 0], [0, 1, 0], 0.11, 0.028, 0.008, { color: "#9fb0bd", part: PART.CHROME, gloss: 0.98 }, 1);
    body.tube([[0, 1.85, 0.46], [0, 1.79, 0.5]], 0.008, look("#1a1b1d"), 5);
    for (const vx of [x, -x]) body.rbox([vx, 1.8, 0.55], [0.17, 0.012, 0.08], 0.01, look(t.head), { k: 1, pitch: 0.33 });
  }
  // the column, from the wheel's hub down into the dash, and the pedals
  {
    const [cx, cy, cz] = wheelAt, tilt = POS.tilt;
    const ax: V3 = [0, Math.sin(tilt), -Math.cos(tilt)];
    const at = (k: number): V3 => [cx - ax[0] * k, cy - ax[1] * k, cz - ax[2] * k];
    body.tube([at(0.06), at(0.3)], 0.032, look("#141517", 0.2), 8);
    body.rbox(at(0.1), [0.05, 0.045, 0.06], 0.03, look("#141517", 0.2), { k: 1, pitch: -tilt });
    for (const [px, w] of [[x - 0.07, 0.035], [x + 0.07, 0.05]] as const) body.rbox([px, POS.feet[0] + 0.1, POS.feet[1] + 0.12], [w, 0.04, 0.01], 0.008, look("#232427", 0.3), { k: 1, pitch: -0.5 });
  }

  // the steering wheel (its own frame: the rim in x-y, +z the column towards the driver)
  const sw = new CarMesh();
  {
    const rim: V3[] = [];
    for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2, r = rimRadius(a); rim.push([Math.cos(a) * r, Math.sin(a) * r, 0]); }
    sw.tube(rim, RIM.tube, { color: "#151618", part: PART.INTERIOR, gloss: 0.25 }, 8, true);
    const spoke: Look = { color: "#1f2022", part: PART.INTERIOR, gloss: 0.3 };
    for (const s of [1, -1]) sw.rbox([s * RIM.a * 0.56, -0.01, -0.026], [RIM.a * 0.42, 0.028, 0.011], 0.01, spoke, { k: 1 });
    sw.rbox([0, -0.008, -0.034], [0.07, 0.055, 0.03], 0.025, { color: "#18191b", part: PART.INTERIOR, gloss: 0.2 }, { k: 2 });
    // (the scroll wheels under the thumbs)
    for (const s of [1, -1]) sw.lathe([s * RIM.a * 0.72, 0.012, -0.012], [1, 0, 0], [[0.012, -0.004], [0.012, 0.004]], 10, { color: "#5a5d61", part: PART.CHROME, gloss: 0.5 });
  }

  // the wheel (its own frame)
  const wheel = new CarMesh();
  for (const tt of P.tyre) emit(wheel, corners(tt), TYRE);
  for (const tt of P.rim) emit(wheel, corners(tt), RIMC);

  const info = src.info, r = info.wheel.radius;
  const sorted = [...info.wheels].sort((a, b) => b.z - a.z || b.x - a.x);
  const spots: WheelSpot[] = sorted.map(w => ({ x: w.x, z: w.z, radius: r, width: info.wheel.width, front: w.z > 0, style: "truck", side: w.x > 0 ? 1 : -1, shade: 0.45 }));

  const tris = body.triCount + door.triCount;
  return {
    body: body.geometry(true), door: door.geometry(true), steer: sw.geometry(), wheel: wheel.geometry(),
    lamps, hinge, handleOut, handleIn, standAt,
    wheelAt, r: RIM.a, tilt: POS.tilt, rimRadius, lock: LOCK,
    hip: [x, hipY, hipZ], feet: [x, POS.feet[0], POS.feet[1]],
    swing: THREE.MathUtils.degToRad(68), spots, tris,
  };
}

/**
 * Kuwait's number plates, front and back on every vehicle, each vehicle with a number of its own.
 *
 * The plates are the real ones' design (plateArt.ts): black on white for a private car, its code
 * 1 … 89; black on yellow for public transport (91 lorries, 92 buses, 93 taxis). Three sizes, as
 * the Ministry of Interior issues them: 335 × 155 mm (most cars), the long European 520 × 110 mm,
 * and the small 325 × 83 mm one for a nose with no room for more. The numbers are made up: a code
 * and a serial of up to five digits out of a random number, new each time the game's opened, and
 * a vehicle's own for as long as it's about (its plate comes with it when it's taken from the
 * traffic).
 *
 * One material draws them all: the shader puts each plate together from the one picture of ink and
 * the number in the instance's attribute, so a street of cars with a plate each is one draw call,
 * two triangles a plate, and no picture per car.
 *
 * Where they go: `PLATE_AT` says how high (and which size) for each model; how far out and how
 * tilted is measured on the body it's put on (`fitPlate`), so a plate lies flat on its bumper at
 * every level of detail.
 */
import * as THREE from "three";
import { lit } from "../env/shared";
import type { Category } from "./catalog";
import { ART, BLOCKS, CELL, drawPlateArt } from "./plateArt";
import { WHEEL_DETAIL } from "./wheels";

export type PlateShape = "gulf" | "long" | "small";
/** m, across and up */
export const PLATE_SIZE: Record<PlateShape, readonly [number, number]> = { gulf: [0.335, 0.155], long: [0.52, 0.11], small: [0.325, 0.083] };
const SHAPE_NO: Record<PlateShape, number> = { gulf: 0, long: 1, small: 2 };

// ---- the numbers -----------------------------------------------------------------------------------

export interface PlateNo { code: number; serial: number; public: boolean }

/** public transport's codes, by what it is (black on yellow) */
const PUBLIC_CODE: Partial<Record<Category, number>> = { truck: 91, bus: 92, taxi: 93 };

let salt = Math.floor(Math.random() * 0x7fffffff);
/** the numbers' own seed: random each time the game's opened; set it for tests and pictures that must come out the same */
export function setPlateSalt(n: number): void { salt = n | 0; }

function hash(n: number): number {
  let h = Math.imul(n | 0, 0x9e3779b1) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}

/** The number of the vehicle `seed` stands for (the same one each time it's asked for). */
export function plateFor(seed: number, category: Category): PlateNo {
  const a = hash(seed ^ salt), b = hash(a ^ 0x3c6ef372), c = hash(b ^ 0x1f83d9ab);
  const pub = PUBLIC_CODE[category];
  // (mostly five digits, as the codes in use have filled up; a few older and shorter ones)
  const r = (c % 1000) / 1000, [lo, hi] = r < 0.9 ? [10000, 99999] : r < 0.985 ? [1000, 9999] : [100, 999];
  return { code: pub ?? 1 + (a % 89), serial: lo + (b % (hi - lo + 1)), public: pub !== undefined };
}

/** a traffic vehicle's, by its number in the traffic */
export const trafficPlate = (uid: number, category: Category): PlateNo => plateFor(uid * 31 + 7, category);
/** a parked one's, by where it stands */
export const parkedPlate = (x: number, z: number, category: Category): PlateNo => plateFor(Math.round(x * 20) * 73856093 ^ Math.round(z * 20) * 19349663, category);

/** as it reads ("19 89246") */
export const plateText = (p: PlateNo): string => `${p.code} ${p.serial}`;

// ---- where they go -----------------------------------------------------------------------------------

/** a plate wanted: its size, its middle's height, m, and how far to the left of the middle */
export interface PlateWant { shape: PlateShape; y: number; x?: number }

/** each model's plates: its own recess, or where that car carries it */
export const PLATE_AT: Readonly<Record<string, { front: PlateWant; rear: PlateWant }>> = {
  lc250: { front: { shape: "long", y: 0.795 }, rear: { shape: "long", y: 1.055 } },
  lc300: { front: { shape: "gulf", y: 0.69 }, rear: { shape: "gulf", y: 0.93 } },
  rav4: { front: { shape: "gulf", y: 0.6 }, rear: { shape: "gulf", y: 0.935 } },
  escalade: { front: { shape: "gulf", y: 0.7 }, rear: { shape: "gulf", y: 1.11 } },
  g63: { front: { shape: "long", y: 0.535 }, rear: { shape: "long", y: 0.49 } },
  lx700h: { front: { shape: "gulf", y: 0.7 }, rear: { shape: "gulf", y: 0.875 } },
  qx80: { front: { shape: "gulf", y: 0.63 }, rear: { shape: "gulf", y: 1.04 } },
  cybertruck: { front: { shape: "gulf", y: 0.64 }, rear: { shape: "gulf", y: 0.7 } },
  f150: { front: { shape: "gulf", y: 0.5 }, rear: { shape: "gulf", y: 0.505 } },
  gladiator: { front: { shape: "gulf", y: 0.66 }, rear: { shape: "gulf", y: 0.685 } },
  "ram-trx": { front: { shape: "gulf", y: 0.66 }, rear: { shape: "gulf", y: 0.755 } },
  raptor: { front: { shape: "gulf", y: 0.66 }, rear: { shape: "gulf", y: 0.76 } },
  "raptor-r": { front: { shape: "small", y: 0.6 }, rear: { shape: "gulf", y: 0.71 } },
  silverado: { front: { shape: "gulf", y: 0.62 }, rear: { shape: "gulf", y: 0.675 } },
  "charger-hellcat": { front: { shape: "gulf", y: 0.5 }, rear: { shape: "gulf", y: 0.535 } },
  maybach: { front: { shape: "long", y: 0.47 }, rear: { shape: "gulf", y: 0.835 } },
  "express-van": { front: { shape: "gulf", y: 0.47 }, rear: { shape: "gulf", y: 0.975, x: -0.34 } },
  polo: { front: { shape: "long", y: 0.505 }, rear: { shape: "long", y: 0.525 } },
  camry: { front: { shape: "long", y: 0.485 }, rear: { shape: "gulf", y: 0.76 } },
  ls500h: { front: { shape: "long", y: 0.395 }, rear: { shape: "gulf", y: 0.775 } },
  canyon: { front: { shape: "gulf", y: 0.54 }, rear: { shape: "gulf", y: 0.645 } },
  "s63-coupe": { front: { shape: "long", y: 0.38 }, rear: { shape: "gulf", y: 0.4975 } },
  "range-sport": { front: { shape: "long", y: 0.645 }, rear: { shape: "gulf", y: 0.985 } },
  "bmw-330i": { front: { shape: "long", y: 0.465 }, rear: { shape: "gulf", y: 0.5 } },
  "mini-jcw": { front: { shape: "long", y: 0.465 }, rear: { shape: "long", y: 0.798 } },
  "charger-rt": { front: { shape: "gulf", y: 0.465 }, rear: { shape: "gulf", y: 0.585 } },
  "lc300-tt": { front: { shape: "long", y: 0.533 }, rear: { shape: "long", y: 0.946 } },
  es300h: { front: { shape: "gulf", y: 0.44 }, rear: { shape: "gulf", y: 0.766 } },
  ct5: { front: { shape: "gulf", y: 0.6 }, rear: { shape: "gulf", y: 0.8 } },
  traverse: { front: { shape: "gulf", y: 0.607 }, rear: { shape: "gulf", y: 1.09 } },
  "mustang-96": { front: { shape: "gulf", y: 0.395 }, rear: { shape: "gulf", y: 0.755 } },
  m4: { front: { shape: "gulf", y: 0.47 }, rear: { shape: "gulf", y: 0.79 } },
  panamera: { front: { shape: "gulf", y: 0.46 }, rear: { shape: "gulf", y: 0.62 } },
  "s65-coupe": { front: { shape: "gulf", y: 0.38 }, rear: { shape: "long", y: 0.507 } },
  cayenne: { front: { shape: "long", y: 0.43 }, rear: { shape: "long", y: 0.934 } },
  nx350h: { front: { shape: "long", y: 0.535 }, rear: { shape: "long", y: 0.82 } },
  "hummer-ev": { front: { shape: "gulf", y: 0.59 }, rear: { shape: "gulf", y: 0.655, x: 0.41 } },
  sierra: { front: { shape: "gulf", y: 0.665 }, rear: { shape: "gulf", y: 0.725 } },
  malibu: { front: { shape: "long", y: 0.455 }, rear: { shape: "long", y: 0.805 } },
  "raptor-2010": { front: { shape: "gulf", y: 0.75 }, rear: { shape: "gulf", y: 0.725 } },
  "c63-507": { front: { shape: "long", y: 0.455 }, rear: { shape: "gulf", y: 0.775 } },
  "c63s-coupe": { front: { shape: "long", y: 0.43 }, rear: { shape: "long", y: 0.585 } },
  "mustang-boss": { front: { shape: "gulf", y: 0.44 }, rear: { shape: "gulf", y: 0.575 } },
  q5: { front: { shape: "long", y: 0.587 }, rear: { shape: "long", y: 0.838 } },
  captiva: { front: { shape: "long", y: 0.557 }, rear: { shape: "long", y: 0.96 } },
  x5: { front: { shape: "long", y: 0.56 }, rear: { shape: "long", y: 0.8 } },
  avalon: { front: { shape: "gulf", y: 0.47 }, rear: { shape: "gulf", y: 0.787 } },
  bronco: { front: { shape: "gulf", y: 0.7 }, rear: { shape: "gulf", y: 0.6, x: 0.51 } },
  "is-f": { front: { shape: "long", y: 0.45 }, rear: { shape: "long", y: 0.803 } },
  continental: { front: { shape: "long", y: 0.488 }, rear: { shape: "long", y: 0.56 } },
  "blazer-k5": { front: { shape: "gulf", y: 0.63 }, rear: { shape: "gulf", y: 0.68 } },
};

/** where a model's plates go; one nobody has placed: the middle of the bumper, and of the boot lid or tailgate's foot */
export function plateWants(id: string, wheelRadius: number, height: number): { front: PlateWant; rear: PlateWant } {
  return PLATE_AT[id] ?? {
    front: { shape: "gulf", y: wheelRadius * 1.25 + 0.02 * height },
    rear: { shape: "gulf", y: Math.min(wheelRadius * 2.4, wheelRadius * 1.6 + 0.15 * height) },
  };
}

/** a plate in its place on a vehicle: its middle, how it leans back (rad, + its top further in than its foot is −: the top out), and the matrix that puts a unit square there */
export interface PlateSpot { shape: PlateShape; end: 1 | -1; x: number; y: number; z: number; tilt: number; matrix: THREE.Matrix4; normal: THREE.Vector3 }

/** triangles as their corners' coordinates, nine at a time (the vehicle's frame, m) */
export type Triangles = Iterable<ArrayLike<number>>;

/** how far a plate stands off what it's screwed to, m */
const OFF = 0.006;

/**
 * Lay a plate on a body: flat against what's furthest out over the ground it covers (its bumper, its
 * recess), leaning as that does. Null if there's nothing there to put it on. `spread`: by what's
 * over this many times its size (a plain far shape with a hole just there).
 */
export function fitPlate(tris: Triangles, want: PlateWant, end: 1 | -1, minZ: number, spread = 1): PlateSpot | null {
  const [w, h] = PLATE_SIZE[want.shape].map(v => v * spread) as [number, number], cx = want.x ?? 0, hw = w / 2, hh = h / 2, near: number[][] = [];
  for (const t of tris) {
    const z0 = t[2]! * end, z1 = t[5]! * end, z2 = t[8]! * end;
    if (z0 < minZ && z1 < minZ && z2 < minZ) continue;
    if (Math.min(t[0]!, t[3]!, t[6]!) > cx + hw || Math.max(t[0]!, t[3]!, t[6]!) < cx - hw) continue;
    if (Math.min(t[1]!, t[4]!, t[7]!) > want.y + hh || Math.max(t[1]!, t[4]!, t[7]!) < want.y - hh) continue;
    near.push(Array.from(t));
  }
  const NX = 9, NY = 7, at: [number, number][] = [];
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const dx = (i / (NX - 1) - 0.5) * w * 0.98, dy = (j / (NY - 1) - 0.5) * h * 0.96, x = cx + dx, y = want.y + dy;
    let best = -Infinity;
    for (const q of near) {
      const ax = q[0]!, ay = q[1]!, bx = q[3]!, by = q[4]!, gx = q[6]!, gy = q[7]!;
      const d = (by - gy) * (ax - gx) + (gx - bx) * (ay - gy);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((by - gy) * (x - gx) + (gx - bx) * (y - gy)) / d, v = ((gy - ay) * (x - gx) + (ax - gx) * (y - gy)) / d;
      if (u < 0 || v < 0 || u + v > 1) continue;
      best = Math.max(best, end * (u * q[2]! + v * q[5]! + (1 - u - v) * q[8]!));
    }
    if (best > minZ) at.push([dy, best]);
  }
  if (at.length < NX * NY * 0.25) return null;
  // the plane that touches it from outside with the least room behind it: out by a at its middle, b more a metre up
  let bestA = 0, bestB = 0, least = Infinity;
  for (let k = -28; k <= 28; k++) {
    const b = k * 0.02;
    let a = -Infinity, mean = 0;
    for (const [dy, z] of at) { const o = z - b * dy; if (o > a) a = o; mean += o; }
    const cost = a - mean / at.length + 0.012 * Math.abs(b);
    if (cost < least) { least = cost; bestA = a; bestB = b; }
  }
  return plateSpot(want.shape, end, cx, want.y, end * (bestA + OFF), Math.atan(bestB));
}

/** a plate at a place: `tilt` + leans its top outwards */
export function plateSpot(shape: PlateShape, end: 1 | -1, x: number, y: number, z: number, tilt: number): PlateSpot {
  const [w, h] = PLATE_SIZE[shape];
  // (as you face it: turned round for the back; then its top out)
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), end > 0 ? 0 : Math.PI)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tilt));
  const matrix = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(w, h, 1));
  return { shape, end, x, y, z, tilt, matrix, normal: new THREE.Vector3(0, 0, 1).applyQuaternion(q) };
}

/** a model's two plates, front and back, on one of its bodies */
export function fitPlates(id: string, each: (use: (t: ArrayLike<number>) => void) => void, wheelRadius: number, size: { length: number; height: number }): PlateSpot[] {
  const want = plateWants(id, wheelRadius, size.height), out: PlateSpot[] = [], minZ = size.length * 0.3;
  // (gone over once: what's anywhere near either plate is kept)
  const ends = ([[want.front, 1], [want.rear, -1]] as const).map(([w, end]) => ({ w, end, x: w.x ?? 0, hw: PLATE_SIZE[w.shape][0] * 1.6, hh: PLATE_SIZE[w.shape][1] * 1.6, near: [] as number[][] }));
  each(t => {
    for (const e of ends) {
      if (Math.max(t[2]! * e.end, t[5]! * e.end, t[8]! * e.end) < minZ) continue;
      if (Math.min(t[0]!, t[3]!, t[6]!) > e.x + e.hw || Math.max(t[0]!, t[3]!, t[6]!) < e.x - e.hw) continue;
      if (Math.min(t[1]!, t[4]!, t[7]!) > e.w.y + e.hh || Math.max(t[1]!, t[4]!, t[7]!) < e.w.y - e.hh) continue;
      e.near.push(Array.from(t));
    }
  });
  for (const { w, end, near } of ends) {
    const s = fitPlate(near, w, end, minZ) ?? fitPlate(near, w, end, minZ, 2) ?? fitPlate(near, w, end, minZ, 3.2);
    // (nothing at all there: at the end of the car, upright)
    out.push(s ?? plateSpot(w.shape, end, w.x ?? 0, w.y, end * (size.length / 2 + 0.01), 0));
  }
  return out;
}

// ---- the material -----------------------------------------------------------------------------------

const onPhone = () => WHEEL_DETAIL.nearMax < 10;

let ink: THREE.Texture | null = null;
/** the picture of ink (one channel, with its smaller copies), drawn the first time it's wanted */
function inkTexture(): THREE.Texture {
  if (ink) return ink;
  const px = onPhone() ? 512 : 1024;
  let data = new Uint8Array(1), size = 1;
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = c.height = px;
    const g = c.getContext("2d", { willReadFrequently: true });
    if (g) {
      g.fillStyle = "#000";
      g.fillRect(0, 0, px, px);
      drawPlateArt(g, px / ART);
      const im = g.getImageData(0, 0, px, px).data;
      data = new Uint8Array(px * px);
      for (let i = 0; i < data.length; i++) data[i] = im[i * 4]!;
      size = px;
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.UnsignedByteType);
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return (ink = t);
}

const f1 = (n: number) => n.toFixed(3);
const v2 = (a: readonly number[], i = 0) => `vec2(${f1(a[i]!)}, ${f1(a[i + 1]!)})`;

const FRAG = /* glsl */ `
uniform sampler2D uInk;
varying vec2 vMm;
flat varying vec4 vNo;
vec4 plSize() { return vNo.z < 0.5 ? vec4(335.0, 155.0, 13.0, 2.6) : vNo.z < 1.5 ? vec4(520.0, 110.0, 11.0, 2.2) : vec4(325.0, 83.0, 9.0, 1.8); }
// the ink at a place in the picture (mm); how fast that runs across the screen given, as places jump from piece to piece
float inkAt(vec2 q, vec2 gx, vec2 gy) { return textureGrad(uInk, q / ${f1(ART)}, gx / ${f1(ART)}, gy / ${f1(ART)}).r; }
float block(vec2 p, vec2 at, vec2 from, vec2 size, vec2 gx, vec2 gy) {
  vec2 q = p - at;
  if (q.x < 0.0 || q.y < 0.0 || q.x > size.x || q.y > size.y) return 0.0;
  return inkAt(from + q, gx, gy);
}
float glyph(vec2 q, int d, float s, vec2 gx, vec2 gy) {
  q /= s;
  if (abs(q.x) > ${f1(CELL.w / 2 - 0.5)} || abs(q.y) > ${f1(CELL.h / 2 - 0.5)}) return 0.0;
  return inkAt(vec2((float(d % ${CELL.row}) + 0.5) * ${f1(CELL.w)}, (float(d / ${CELL.row}) + 0.5) * ${f1(CELL.h)}) + q, gx / s, gy / s);
}
int places(int n) { return n > 9999 ? 5 : n > 999 ? 4 : n > 99 ? 3 : n > 9 ? 2 : 1; }
int digitOf(int n, int fromRight) { for (int i = 0; i < fromRight; i++) n /= 10; return n % 10; }
// a number set round a middle (x, y), its digits a pitch apart, at a scale
float number(vec2 p, vec2 mid, float pitch, float s, int n, vec2 gx, vec2 gy) {
  int c = places(n);
  float x = p.x - mid.x + 0.5 * pitch * float(c);
  int i = int(floor(x / pitch));
  if (i < 0 || i >= c) return 0.0;
  return glyph(vec2(x - (float(i) + 0.5) * pitch, p.y - mid.y), digitOf(n, c - 1 - i), s, gx, gy);
}
float plateInk(vec2 p, vec2 gx, vec2 gy) {
  int code = int(vNo.x + 0.5), serial = int(vNo.y + 0.5);
  if (vNo.z < 0.5) {
    if (p.x < 38.0) return block(p, vec2(8.5, 11.0), ${v2(BLOCKS.strip)}, ${v2(BLOCKS.strip, 2)}, gx, gy);
    if (p.y < 65.0) return p.x > 158.0 ? block(p, vec2(159.0, 19.0), ${v2(BLOCKS.arabic)}, ${v2(BLOCKS.arabic, 2)}, gx, gy) : number(p, vec2(105.0, 37.0), 36.0, 0.66, code, gx, gy);
    return number(p, vec2(188.0, 108.0), 53.5, 0.985, serial, gx, gy);
  }
  // (the small one is the long one's layout, in less room)
  if (vNo.z > 1.5) { vec2 k = vec2(520.0 / 325.0, 110.0 / 83.0); p *= k; gx *= k; gy *= k; }
  if (p.x < 151.0) return block(p, vec2(5.0, 18.0), ${v2(BLOCKS.long)}, ${v2(BLOCKS.long, 2)}, gx, gy);
  int c = places(code), n = places(serial);
  float pitch = 46.5, dash = 27.0, x = p.x - (331.0 - 0.5 * (pitch * float(c + n) + dash)), first = pitch * float(c);
  if (x < 0.0) return 0.0;
  if (x < first) { int i = int(floor(x / pitch)); return glyph(vec2(x - (float(i) + 0.5) * pitch, p.y - 55.0), digitOf(code, c - 1 - i), 0.93, gx, gy); }
  x -= first;
  if (x < dash) return glyph(vec2(x - 0.5 * dash, p.y - 55.0), 10, 0.93, gx, gy);
  x -= dash;
  int i = int(floor(x / pitch));
  return i >= n ? 0.0 : glyph(vec2(x - (float(i) + 0.5) * pitch, p.y - 55.0), digitOf(serial, n - 1 - i), 0.93, gx, gy);
}`;

let material: THREE.MeshStandardMaterial | null = null;
/** The plates' one material: draw a unit square with it as an instanced mesh with an `iPlate` (code, serial, size + 4 if yellow, its lamp). */
export function plateMaterial(): THREE.MeshStandardMaterial {
  if (material) return material;
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.onBeforeCompile = sh => {
    sh.uniforms.uInk = { value: inkTexture() };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 iPlate;\nvarying vec2 vMm;\nflat varying vec4 vNo;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vNo = vec4(iPlate.x, iPlate.y, mod(iPlate.z, 4.0), iPlate.w + (iPlate.z > 3.5 ? 10.0 : 0.0));
        vMm = vec2(position.x + 0.5, 0.5 - position.y) * (vNo.z < 0.5 ? vec2(335.0, 155.0) : vNo.z < 1.5 ? vec2(520.0, 110.0) : vec2(325.0, 83.0));`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAG}\nfloat plLamp;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        {
          vec2 p = vMm, gx = dFdx(p), gy = dFdy(p);
          vec4 sz = plSize();
          float px = max(length(gx), length(gy));
          // its outline: round corners, a black line a little in from the edge
          vec2 q = abs(p - 0.5 * sz.xy) - 0.5 * sz.xy + sz.z;
          float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - sz.z;
          if (d > 0.0) discard;
          float line = smoothstep(px, -px, abs(d + sz.w + 1.9) - 1.9);
          float dark = max(line, plateInk(p, gx, gy));
          if (vNo.z < 0.5) dark = max(dark, smoothstep(px, -px, abs(p.x - 39.0) - 0.9) * step(d, -sz.w));
          bool yellow = vNo.w > 5.0;
          plLamp = yellow ? vNo.w - 10.0 : vNo.w;
          diffuseColor.rgb = mix(yellow ? vec3(0.92, 0.6, 0.012) : vec3(0.8, 0.81, 0.8), vec3(0.014), dark);
          // (the lamp over it shines down its face)
          plLamp *= 0.55 + 0.75 * (1.0 - p.y / sz.y);
        }`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.95, 0.86) * plLamp * 0.42;");
  };
  m.customProgramCacheKey = () => "kuwait-plates";
  return (material = lit(m));
}

/** a unit square facing +z */
function square(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

function instances(n: number): { mesh: THREE.InstancedMesh; no: THREE.InstancedBufferAttribute } {
  const g = square(), no = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
  no.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("iPlate", no);
  const mesh = new THREE.InstancedMesh(g, plateMaterial(), n);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.receiveShadow = true;
  mesh.raycast = () => {};
  return { mesh, no };
}

// ---- drawing a whole street's -----------------------------------------------------------------------

/** how far off plates are drawn, m: past it one is a couple of pixels */
const RANGE = { desktop: 120, phone: 70 } as const;

/** Every plate of the traffic (or of the parked cars), in one draw: filled afresh each frame. */
export class PlateBatch {
  private mesh: THREE.InstancedMesh;
  private no: THREE.InstancedBufferAttribute;
  private n = 0;
  private r2 = 0;
  private readonly eye = new THREE.Vector3();

  constructor(private readonly scene: THREE.Object3D, private readonly name: string, size = 64) {
    ({ mesh: this.mesh, no: this.no } = this.make(size));
  }

  private make(size: number) {
    const i = instances(size);
    i.mesh.name = `${this.name} plates`;
    i.mesh.frustumCulled = false;
    i.mesh.count = 0;
    this.scene.add(i.mesh);
    return i;
  }

  begin(eye: THREE.Vector3): void {
    this.n = 0;
    this.eye.copy(eye);
    this.r2 = (onPhone() ? RANGE.phone : RANGE.desktop) ** 2;
  }

  /** A vehicle's plates that face the eye: its matrix (at `o` in an array), where they go on it, its number, how bright its lamps are (0 … 1). */
  add(m: ArrayLike<number>, o: number, spots: readonly PlateSpot[], no: PlateNo, lamp: number): void {
    const ex = this.eye.x - m[o + 12]!, ey = this.eye.y - m[o + 13]!, ez = this.eye.z - m[o + 14]!;
    if (ex * ex + ey * ey + ez * ez > this.r2) return;
    // (the eye in the vehicle's frame: which end it sees)
    const lx = ex * m[o]! + ey * m[o + 1]! + ez * m[o + 2]!, ly = ex * m[o + 4]! + ey * m[o + 5]! + ez * m[o + 6]!, lz = ex * m[o + 8]! + ey * m[o + 9]! + ez * m[o + 10]!;
    for (const s of spots) {
      if ((lx - s.x) * s.normal.x + (ly - s.y) * s.normal.y + (lz - s.z) * s.normal.z <= 0) continue;
      if (this.n >= this.no.count) this.grow();
      const a = this.mesh.instanceMatrix.array, b = s.matrix.elements, at = this.n * 16;
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        a[at + c * 4 + r] = m[o + r]! * b[c * 4]! + m[o + 4 + r]! * b[c * 4 + 1]! + m[o + 8 + r]! * b[c * 4 + 2]! + m[o + 12 + r]! * b[c * 4 + 3]!;
      }
      write(this.no.array, this.n, s, no, lamp);
      this.n++;
    }
  }

  private grow(): void {
    const old = this.mesh, was = this.no, i = this.make(this.no.count * 2);
    i.mesh.instanceMatrix.array.set(old.instanceMatrix.array);
    i.no.array.set(was.array);
    this.mesh = i.mesh; this.no = i.no;
    this.scene.remove(old);
    old.geometry.dispose();
    old.dispose();
  }

  end(): void {
    if (this.n || this.mesh.count) {
      for (const [a, k] of [[this.mesh.instanceMatrix, 16], [this.no, 4]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, this.n) * k); a.needsUpdate = true; }
    }
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
  }

  /** plates drawn now */
  get count(): number { return this.n; }

  dispose(): void {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}

/** a plate's numbers for the shader (only the back one has a lamp over it) */
function write(a: { [i: number]: number }, i: number, s: PlateSpot, no: PlateNo, lamp: number): void {
  a[i * 4] = no.code; a[i * 4 + 1] = no.serial; a[i * 4 + 2] = SHAPE_NO[s.shape] + (no.public ? 4 : 0); a[i * 4 + 3] = s.end < 0 ? lamp : 0;
}

/** One vehicle's two plates, to hang on it (a rig, a vehicle standing by itself). */
export class PlatePair {
  readonly mesh: THREE.InstancedMesh;
  private readonly no: THREE.InstancedBufferAttribute;
  private spots: readonly PlateSpot[] = [];
  private lamp = 0;

  constructor(private number: PlateNo, spots: readonly PlateSpot[]) {
    ({ mesh: this.mesh, no: this.no } = instances(2));
    this.mesh.name = "number plates";
    this.mesh.frustumCulled = false;
    this.place(spots);
  }

  /** put them on another body (its other level of detail) */
  place(spots: readonly PlateSpot[]): void {
    if (spots === this.spots) return;
    this.spots = spots;
    spots.forEach((s, i) => { if (i < 2) this.mesh.setMatrixAt(i, s.matrix); });
    this.mesh.count = Math.min(2, spots.length);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.fill();
  }

  /** the number they show */
  set plate(p: PlateNo) { this.number = p; this.fill(); }
  get plate(): PlateNo { return this.number; }

  /** the back plate's lamp (0 … 1: on with the headlamps) */
  light(level: number): void {
    if (Math.abs(level - this.lamp) < 0.01) return;
    this.lamp = level;
    this.fill();
  }

  private fill(): void {
    this.spots.forEach((s, i) => { if (i < 2) write(this.no.array, i, s, this.number, this.lamp); });
    this.no.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}

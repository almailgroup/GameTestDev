import * as THREE from "three";
import { lit } from "../env/shared";
import { CAR_LOOK, carLights, carReflects, lookKey, noDots } from "./carLook";
import { surfacesOf } from "./carMaterial";
import type { Piece } from "./modelCars";
import { FLAT } from "./tyreSquash";

/**
 * The models' own wheels, small enough to draw hundreds of at once: each vehicle's traffic file has
 * its wheel at three levels (`lod.wheel` about 2,200 triangles, `mid.wheel` 560, `far.wheel` 120:
 * tools/model-cars/traffic.mjs), in its own frame (the axle along x, its outside towards +x), at its
 * real size.
 *
 * Seventeen kinds at three levels would be fifty draw calls for every group of wheels, so a level's
 * are drawn as one: every kind's corners are kept in one picture of numbers (a row of it each), and
 * the shader looks up the corner it's drawing in the row its instance says. A wheel with fewer
 * corners than the level has room for draws the rest as nothing. Each tyre is pressed flat where it
 * meets the ground, and a fast wheel's spokes run together (tyreSquash.ts).
 *
 * Kinds come and go (carPool.ts: only the models in play are held): one that's gone leaves its row
 * to the next to come, and a newcomer's row is all that's sent to the graphics card. The pictures
 * have room for the pool's models; if ever more are in at once (a tool with every model), they're
 * made again, bigger.
 */

export type WheelLevel = "near" | "mid" | "far";
export const WHEEL_LEVELS: readonly WheelLevel[] = ["near", "mid", "far"];
/** the most triangles a wheel has at each level */
export const WHEEL_TRIANGLES: Record<WheelLevel, number> = { near: 2300, mid: 600, far: 130 };
/** how many kinds there's room for to begin with (more than a computer's pool holds), and how wide the pictures are */
export const WHEEL_ROOM = 28;
const WIDE = 1024;
let room = WHEEL_ROOM;

interface Kind { row: number; shapes: Record<WheelLevel, THREE.BufferGeometry>; r: number; w: number }
const kinds = new Map<string, Kind>();
/** the rows of kinds that have gone, for the next to come */
const spare: number[] = [];
/** each level's picture, as the shaders are handed it (the same holder for them all: a bigger picture takes the old one's place in it) */
const pictures = new Map<WheelLevel, { value: THREE.DataTexture }>();
/** the pictures the graphics card has whole: only the rows written since need sending */
const sent = new WeakSet<THREE.DataTexture>();

function newPicture(level: WheelLevel, rows: number): THREE.DataTexture {
  const texels = rows * WHEEL_TRIANGLES[level] * 3 * 2, high = Math.ceil(texels / WIDE);
  const t = new THREE.DataTexture(new Float32Array(WIDE * high * 4), WIDE, high, THREE.RGBAFormat, THREE.FloatType);
  t.name = `wheels ${level}`;
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.onUpdate = () => { sent.add(t); };
  t.needsUpdate = true;
  return t;
}

function picture(level: WheelLevel): { value: THREE.DataTexture } {
  let h = pictures.get(level);
  if (!h) pictures.set(level, h = { value: newPicture(level, room) });
  return h;
}

/** Room for more kinds: each picture made again, half as big again, with what the old one had. */
function grow(): void {
  room = Math.ceil(room * 1.5);
  for (const [level, h] of pictures) {
    const old = h.value, t = newPicture(level, room);
    (t.image.data as unknown as Float32Array).set(old.image.data as unknown as Float32Array);
    h.value = t;
    old.dispose();
  }
}

/** how many kinds the pictures have room for now, and how many are in (for a readout, and tests) */
export const wheelRoom = (): { room: number; kinds: number } => ({ room, kinds: kinds.size });

/** A baked piece as a geometry (its colours, and its surfaces: carMaterial.ts `aSurf`). */
function geometryOf(p: Piece): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(p.pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(p.nor, 3));
  g.setAttribute("color", new THREE.BufferAttribute(p.col, 3, true));
  g.setAttribute("aSurf", new THREE.BufferAttribute(p.surf, 3, true));
  g.setIndex(new THREE.BufferAttribute(p.idx, 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** Put a kind of wheel in (again, if its file's read again): its three shapes, each a baked piece or a geometry with the Kit's attributes. */
export function setWheelShapes(id: string, from: Record<WheelLevel, Piece | THREE.BufferGeometry>): void {
  const row = kinds.get(id)?.row ?? spare.pop() ?? kinds.size;
  while (row >= room) grow();
  const shapes = {} as Record<WheelLevel, THREE.BufferGeometry>;
  for (const level of WHEEL_LEVELS) {
    const g = from[level] instanceof THREE.BufferGeometry ? from[level] as THREE.BufferGeometry : geometryOf(from[level] as Piece);
    if (!g.getAttribute("aSurf")) g.setAttribute("aSurf", surfacesOf(g));
    const most = WHEEL_TRIANGLES[level] * 3, I = g.index!, P = g.getAttribute("position"), N = g.getAttribute("normal"), C = g.getAttribute("color"), X = g.getAttribute("aSurf");
    if (I.count > most) throw new Error(`the ${id}'s ${level} wheel has ${I.count / 3} triangles: over the ${WHEEL_TRIANGLES[level]} there's room for`);
    const t = picture(level).value, d = t.image.data as unknown as Float32Array;
    const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
    for (let k = 0; k < most; k++) {
      const o = (row * most + k) * 8;
      if (k >= I.count) { d.fill(0, o, o + 8); continue; }
      const i = I.getX(k);
      d[o] = P.getX(i); d[o + 1] = P.getY(i); d[o + 2] = P.getZ(i);
      // (its colour in one number: three bytes, whole in a float)
      d[o + 3] = byte(C.getX(i)) * 65536 + byte(C.getY(i)) * 256 + byte(C.getZ(i));
      d[o + 4] = N.getX(i); d[o + 5] = N.getY(i); d[o + 6] = N.getZ(i);
      // (and its roughness and metal in another)
      d[o + 7] = byte(X.getY(i)) * 256 + byte(X.getZ(i));
    }
    // (a picture the card has: only this kind's part of it sent, a line at a time; one it hasn't goes whole)
    if (sent.has(t)) {
      const from = row * most * 8, to = from + most * 8, line = WIDE * 4;
      for (let a = from; a < to; a = (Math.floor(a / line) + 1) * line) t.addUpdateRange(a, Math.min(to, (Math.floor(a / line) + 1) * line) - a);
    } else t.clearUpdateRanges();
    t.needsUpdate = true;
    shapes[level] = g;
  }
  const box = shapes.near.boundingBox ?? (shapes.near.computeBoundingBox(), shapes.near.boundingBox!);
  kinds.set(id, { row, shapes, r: box.max.y, w: box.max.x - box.min.x });
}

/** A kind of wheel is gone (its model's left play, and nothing's drawn with it): its shapes given back, its row left for the next. */
export function dropWheelShapes(id: string): void {
  const k = kinds.get(id);
  if (!k) return;
  kinds.delete(id);
  spare.push(k.row);
  for (const level of WHEEL_LEVELS) k.shapes[level].dispose();
}

/** The shape of a kind of wheel at a level, or null if it isn't in yet. */
export function wheelGeometry(id: string, level: WheelLevel): THREE.BufferGeometry | null {
  return kinds.get(id)?.shapes[level] ?? null;
}

/** The size a kind of wheel is made at (an instance is stretched from it, if its vehicle's says otherwise): radius, width; null if it isn't in yet. */
export function madeSize(id: string): { r: number; w: number } | null {
  return kinds.get(id) ?? null;
}

/** Its row in the picture (−1: not in yet). */
export function wheelRow(id: string): number {
  return kinds.get(id)?.row ?? -1;
}

const LOOK_UP = /* glsl */ `
uniform highp sampler2D uWheels;
uniform int uWheelCorners;
attribute float aWheel;`;
const FETCH = /* glsl */ `
int wheelAt = (int(aWheel + 0.5) * uWheelCorners + gl_VertexID) * 2;
vec4 wheelA = texelFetch(uWheels, ivec2(wheelAt % ${WIDE}, wheelAt / ${WIDE}), 0), wheelB = texelFetch(uWheels, ivec2(wheelAt % ${WIDE} + 1, wheelAt / ${WIDE}), 0);`;

function patch(sh: THREE.WebGLProgramParametersWithUniforms, level: WheelLevel): void {
  carLights(sh);
  sh.uniforms.uWheels = picture(level);
  sh.uniforms.uWheelCorners = { value: WHEEL_TRIANGLES[level] * 3 };
  sh.vertexShader = sh.vertexShader
    .replace("#include <common>", `#include <common>\n${LOOK_UP}\nvarying vec2 vSurf;`)
    .replace("#include <uv_vertex>", `${FETCH}\n#include <uv_vertex>`)
    .replace("#include <begin_vertex>", "vec3 transformed = wheelA.xyz;")
    .replace("#include <beginnormal_vertex>", "vec3 objectNormal = wheelB.xyz;")
    .replace("#include <color_vertex>", `#include <color_vertex>
      { vec3 c = vec3(floor(wheelA.w / 65536.0), floor(mod(wheelA.w, 65536.0) / 256.0), mod(wheelA.w, 256.0)) / 255.0; vColor.rgb *= c * c; }
      vSurf = vec2(floor(wheelB.w / 256.0), mod(wheelB.w, 256.0)) / 255.0;`)
    // (the tyre's flat on the ground)
    .replace("#include <common>", `#include <common>\n${FLAT.pars}`)
    .replace("vec3 transformed = wheelA.xyz;", `vec3 transformed = wheelA.xyz;\n${FLAT.vertex}`);
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <common>", `#include <common>\n${CAR_LOOK}\n${FLAT.varying}\nvarying vec2 vSurf;`)
    .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nroughnessFactor = vSurf.x; metalnessFactor = vSurf.y;")
    .replace("#include <color_fragment>", `#include <color_fragment>\n${FLAT.colour}`);
  noDots(sh);
}

const materials = new Map<WheelLevel, THREE.MeshStandardMaterial>();

/** The cars' look (carLook.ts), on the wheels in the picture. */
export function wheelMaterial(level: WheelLevel): THREE.MeshStandardMaterial {
  let m = materials.get(level);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0 });
    m.onBeforeCompile = sh => patch(sh, level);
    m.customProgramCacheKey = () => `wheels${lookKey()}`;
    carReflects(m, false);
    materials.set(level, m = lit(m));
  }
  return m;
}

/** What a level's wheels are drawn with: as many corners as its biggest has (where they are, the shader looks up), and which kind each instance is. */
export function wheelsGeometry(level: WheelLevel, instances: number): { geometry: THREE.BufferGeometry; kind: THREE.InstancedBufferAttribute } {
  const g = new THREE.BufferGeometry(), kind = new THREE.InstancedBufferAttribute(new Float32Array(instances), 1);
  g.setAttribute("position", new THREE.BufferAttribute(new Uint8Array(WHEEL_TRIANGLES[level] * 3 * 4), 4));
  kind.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("aWheel", kind);
  return { geometry: g, kind };
}

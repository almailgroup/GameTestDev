/**
 * Real-size Kuwait's outskirts' infrastructure, drawn: the power lines (lattice pylons, poles, the
 * substations' gantries, their sagging wires), the substations and power stations, the oil fields'
 * wellheads, beam pumps, tanks, vessels and flare stacks, the pipelines on their sleepers, and the
 * farms' walls, gates, greenhouses, sheds, pivots and sprinklers: tools/kuwait/build_infra.py's
 * tiles (data.ts), streamed in round where you are.
 *
 * - Each model (parts.ts) is one instanced draw per level of detail, refilled when the eye moves
 *   with the instances in range of tiles in view (each kind has its own reach: a wellhead's lost at
 *   a kilometre and a half, a power station's stacks are seen from four and a half).
 * - A tile's walls, pipes and wires are merged into one mesh and one set of lines.
 * - The flares' flames (a flicker of crossed cards on each stack the map has) and their glow, with
 *   the aviation lights on the tallest pylons and the stacks, are one draw each for the whole country:
 *   seen from far off at night (held at the edge of the view when they're past it). The five oil-field
 *   sites' own stacks (siteBuilders.ts) have their flames already: they get only the glow.
 * - What you can walk or drive into (walls, fences, pylons' legs, tanks, sheds…) has a box in the
 *   physics, a tile at a time, by you and the moving vehicles.
 * - No vehicle is placed: where one belongs (a farm's pickup by its house, the lorries' bays at
 *   Nuwaiseeb) is a spot, `spots()`, left for the game's vehicle catalog.
 *
 * The materials are standard ones (the fog, the lights and the clouds' shadows apply as anywhere);
 * the wires, the flames and the glows are shaders of their own, faded into the haze by fogAmount().
 */
import * as THREE from "three";
import { ENV, lit } from "../../env/shared";
import { sendFirst } from "../../traffic/upload";
import { TILE, tileKey } from "../geo";
import { footCentre, footRadius, onFoot, type Site } from "../sites";
import type { PhysicsLike } from "../physicsStream";
import { decodeInfra, PROP_KINDS, PropKind, type Prop, PYLON_H, PYLON_KINDS, PylonKind, SPOT_CATEGORY, spanWires, WallKind, wireY, type InfraIndex, type InfraTile } from "./data";
import { Mesher, pylonModel, propHeight, propModel, propScale } from "./parts";

type V3 = [number, number, number];
import { fieldFlares } from "./fields";
import { fetchRetry } from "../fetchRetry";

export interface InfraWorld {
  heightAt(x: number, z: number): number;
  groundDetail(x: number, z: number): 0 | 1 | 2;
}

/** where a vehicle belongs (left empty: the game's catalog fills it), facing `heading` (atan2(dx, dz) of its front) */
export interface VehicleSpot { x: number; z: number; heading: number; category: "car" | "pickup" | "truck" }

export interface InfraOptions {
  scene: THREE.Scene;
  world: InfraWorld;
  physics?: PhysicsLike | null;
  mobile?: boolean;
  /** the sites (their ground is theirs: nothing of this is put on it) */
  sites?: readonly Site[];
  base?: string;
}

/** the vehicle spots a tile's data has */
export function spotsOf(t: InfraTile): VehicleSpot[] {
  return t.props.filter(p => p.kind === PropKind.Spot).map(p => ({ x: p.x, z: p.z, heading: p.yaw, category: SPOT_CATEGORY[Math.min(2, Math.round(p.a))]! }));
}

// ---- how far each model is drawn, and at which level --------------------------------------------------

const MODELS = PYLON_KINDS + PROP_KINDS;
/** [full, lighter, out to], m, by model (the pylons' kinds, then the props') */
const RANGES: [number, number, number][] = [
  [350, 1300, 4600], [350, 1300, 4600], [300, 1100, 4000], [120, 450, 1100], [220, 800, 2400],
  // well, pump, tank, flare, transformer, gantry row, control, hall, stack
  [220, 650, 1500], [220, 650, 1600], [400, 1300, 4000], [400, 1500, 4600], [200, 600, 1500], [250, 900, 2400], [300, 900, 2400], [600, 2000, 4600], [600, 2000, 4600],
  // greenhouse, shed, farmhouse, gate, pivot, sprinkler, solar, vessel, spot
  [250, 800, 2200], [200, 700, 1800], [300, 900, 2200], [150, 400, 900], [300, 900, 2000], [120, 350, 700], [300, 900, 2400], [300, 900, 2000], [0, 0, 0],
];
/** how far a tile's walls and pipes are drawn, m */
const STATIC_FAR = 3200;
const PHONE = 0.6;

/** a tile's instances: per instance x, z, its reach round its middle, its model; and its matrix */
interface Inst { n: number; meta: Float32Array; mats: Float32Array }
interface Box { size: { x: number; y: number; z: number }; pos: { x: number; y: number; z: number }; yaw: number }
interface TileState {
  key: string;
  i: number;
  j: number;
  data: InfraTile;
  inst: Inst;
  statics: THREE.Mesh | null;
  wires: THREE.LineSegments | null;
  boxes: Box[];
  body: unknown;
  /** its walls, pipes and wires are still to be made (a frame after its models: finish()) */
  pending: boolean;
  /** its pylons' feet's heights (its wires hang from them) */
  feet: Map<string, number>;
  /** how fine the ground was when it was built (rebuilt when it's finer) */
  detail: number;
  y0: number;
  y1: number;
}
interface Draw { mesh: THREE.InstancedMesh | null; cap: number; n: number; want: number; tris: number }

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _east = new THREE.Vector3(1, 0, 0), _north = new THREE.Vector3(0, 0, 1), _tilt = new THREE.Quaternion();
const _frustum = new THREE.Frustum(), _pv = new THREE.Matrix4(), _box = new THREE.Box3(), _eye = new THREE.Vector3(), _dir = new THREE.Vector3();

// ---- the wires, the flames and the glows: shaders of their own ------------------------------------------

const WIRE_VERT = /* glsl */ `
uniform float uFar;
varying float vFade;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  // (a wire's a few centimetres across: a line a pixel wide is far too heavy past a few tens of metres, so
  // it's drawn fainter the further it is, as the little of a pixel it covers would be)
  float d = -mvPosition.z;
  vFade = clamp(70.0 / max(d, 1.0), 0.07, 0.85) * (1.0 - smoothstep(uFar * 0.5, uFar, d));
  #include <fog_vertex>
}`;
const WIRE_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uNight;
varying float vFade;
#include <fog_pars_fragment>
void main() {
  float f = 0.0;
#ifdef USE_FOG
  f = fogAmount();
#endif
  // (a thin dark line against the sky, lost into the haze and the distance)
  gl_FragColor = vec4(uColor * (1.0 - 0.6 * uNight), vFade * (1.0 - f));
}`;

const FLAME_VERT = /* glsl */ `
attribute vec4 aBase;
uniform float uTime;
varying vec2 vUv;
varying float vHeat;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  float s = aBase.w, t = uTime;
  // (it roars: its height and lean flicker, each its own way)
  float lick = 0.78 + 0.16 * sin(t * 11.0 + s * 17.0) + 0.1 * sin(t * 23.0 + s * 5.0) + 0.06 * sin(t * 37.0 + s);
  vec3 p = position;
  p.y *= lick;
  p.x += uv.y * uv.y * (1.6 + 0.6 * sin(t * 3.0 + s)) ;
  p.z += uv.y * uv.y * 0.5 * sin(t * 5.0 + s * 3.0);
  vHeat = lick;
  vec4 mvPosition = modelViewMatrix * vec4(aBase.xyz + p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FLAME_FRAG = /* glsl */ `
uniform float uNight;
varying vec2 vUv;
varying float vHeat;
#include <fog_pars_fragment>
void main() {
  // (a tongue: wide at its foot, to a point; white-yellow at the heart, orange, red at its tips)
  float w = 1.0 - abs(vUv.x * 2.0 - 1.0) / max(0.08, 1.0 - vUv.y * 0.85);
  if (w <= 0.0) discard;
  float a = smoothstep(0.0, 0.35, w) * (1.0 - smoothstep(0.55, 1.0, vUv.y)) * smoothstep(0.0, 0.06, vUv.y);
  vec3 col = mix(vec3(1.0, 0.92, 0.6), vec3(1.0, 0.45, 0.08), smoothstep(0.1, 0.6, vUv.y));
  col = mix(col, vec3(0.9, 0.18, 0.04), smoothstep(0.6, 1.0, vUv.y));
  float k = (0.9 + 0.6 * uNight) * vHeat;
  float f = 0.0;
#ifdef USE_FOG
  f = fogAmount();
#endif
  gl_FragColor = vec4(col * a * k * (1.0 - 0.75 * f), 1.0);
}`;

const GLOW_VERT = /* glsl */ `
attribute vec4 aGlow;
uniform float uScale, uTime, uNight, uCrown, uClamp;
varying vec3 vCol;
varying float vKind;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  float depth = max(-mvPosition.z, 0.1);
  // (past the edge of the view, held at it, as big as it would be: a flare's seen from across the desert)
  vec4 mvDraw = mvPosition;
  if (depth > uClamp) mvDraw.xyz *= uClamp / depth;
  gl_Position = projectionMatrix * mvDraw;
  gl_Position.z -= 0.0004 * gl_Position.w;
  float s = aGlow.y * 2.0 * uScale / depth;
  vKind = aGlow.x;
  if (aGlow.x < 0.5) {
    // a flare's glow: warm, flickering; faint by day
    float fl = 0.82 + 0.1 * sin(uTime * 9.0 + aGlow.z * 13.0) + 0.08 * sin(uTime * 21.0 + aGlow.z * 3.0);
    vCol = vec3(1.0, 0.5, 0.16) * fl * (0.12 + 1.2 * uNight);
    gl_PointSize = clamp(s, 4.5, 220.0);
  } else {
    // an aviation light: red, a flash every 1.5 s
    float ph = fract(uTime / 1.5 + aGlow.z);
    vCol = vec3(1.0, 0.1, 0.06) * uCrown * (0.08 + 0.92 * smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.2, 0.32, ph)));
    gl_PointSize = clamp(s, 3.0, 40.0);
  }
  #include <fog_vertex>
}`;
const GLOW_FRAG = /* glsl */ `
varying vec3 vCol;
varying float vKind;
#include <fog_pars_fragment>
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float a = vKind < 0.5 ? exp(-r2 * 4.0) * 0.9 + exp(-r2 * 18.0) * 0.6 : exp(-r2 * 9.0) * 1.4 + exp(-r2 * 2.6) * 0.4;
  float f = 0.0;
#ifdef USE_FOG
  f = fogAmount();
#endif
  // (the haze dims them but never hides them: they're meant to be seen)
  gl_FragColor = vec4(vCol * a * (1.0 - 0.6 * f), 1.0);
}`;

function fogShader(vert: string, frag: string, uniforms: Record<string, THREE.IUniform>, o: Partial<THREE.ShaderMaterialParameters> = {}): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]), fog: true, ...o });
  Object.assign(mat.uniforms, uniforms);
  return mat;
}

// ---- the layer -------------------------------------------------------------------------------------

export class RealInfra {
  readonly group = new THREE.Group();
  /** what's held and drawn (counted when the instances are refilled) */
  readonly stats = { tiles: 0, loading: 0, instances: 0, drawn: 0, draws: 0, triangles: 0, walls: 0, wires: 0, bodies: 0, boxes: 0, flares: 0, beacons: 0, buildMs: 0, buildMaxMs: 0, fillMs: 0 };
  /** false: none drawn (for comparing) */
  enabled = true;
  private index: InfraIndex | null = null;
  private readonly have = new Set<string>();
  /** (every one there is) */
  private readonly all: { i: number; j: number; key: string }[] = [];
  /** where the focus was, and how many were held and coming, when there was nothing more to fetch */
  private asked = { x: NaN, z: NaN, held: 0, loading: 0 };
  private readonly tiles = new Map<string, TileState>();
  private readonly loading = new Set<string>();
  private readonly queue: { key: string; data: InfraTile }[] = [];
  private readonly draws: Draw[] = Array.from({ length: MODELS * 3 }, () => ({ mesh: null, cap: 0, n: 0, want: 0, tris: 0 }));
  private readonly geos = new Map<number, THREE.BufferGeometry | null>();
  private readonly mat: THREE.MeshStandardMaterial;
  private readonly wireMat: THREE.ShaderMaterial;
  private readonly ranges: [number, number, number][];
  private readonly reach: number;
  private readonly staticFar: number;
  private readonly lastEye = new THREE.Vector3(Infinity, 0, 0);
  private readonly lastDir = new THREE.Vector3();
  private dirty = true;
  private checkAt = 0;
  // the lights for the whole country
  private flames: THREE.Mesh | null = null;
  private glows: THREE.Points | null = null;
  private readonly glowU = { uScale: { value: 500 }, uTime: ENV.time, uNight: ENV.night, uCrown: ENV.crown, uClamp: { value: 4000 } };
  private lightPts: { x: number; z: number; dy: number; flame: boolean; kind: number }[] = [];
  private lightsAt = 0;
  private readonly sitesNear = new Map<string, Site[]>();

  constructor(private readonly o: InfraOptions) {
    this.group.name = "real infrastructure";
    o.scene.add(this.group);
    const k = o.mobile ? PHONE : 1;
    this.ranges = RANGES.map(([a, b, c]) => [a * k, b * k, c * k]);
    this.reach = Math.max(...this.ranges.map(r => r[2])) + 300;
    this.staticFar = STATIC_FAR * k;
    this.mat = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.08, alphaHash: true }));
    this.wireMat = fogShader(WIRE_VERT, WIRE_FRAG, { uColor: { value: new THREE.Color("#4a4f53") }, uFar: { value: (o.mobile ? 1800 : 3200) }, uNight: ENV.night }, { transparent: true, depthWrite: false });
    void this.load(o.base ?? `${import.meta.env?.BASE_URL ?? "/"}assets/real/infra/`);
  }

  private async load(base: string): Promise<void> {
    try {
      const r = await fetch(`${base}index.json`);
      if (!r.ok) throw new Error(`${r.status}`);
      const idx = await r.json() as InfraIndex & { flares?: [number, number, number][]; beacons?: [number, number, number][] };
      this.index = idx;
      for (const [i, j] of idx.tiles) { const key = tileKey(i, j); this.have.add(key); this.all.push({ i, j, key }); }
      this.base = base;
      this.makeLights(idx.flares ?? [], idx.beacons ?? []);
    } catch (e) {
      console.warn("infrastructure index: not loaded", e);
    }
  }
  private base = "";

  // ---- the lights seen from afar ------------------------------------------------------------------

  private makeLights(flares: [number, number, number][], beacons: [number, number, number][]): void {
    const pts: { x: number; z: number; dy: number; flame: boolean; kind: number; size: number }[] = [];
    // (the map's flares: a flame on the stack, and its glow)
    for (const [x, z, h] of flares) pts.push({ x, z, dy: h, flame: true, kind: 0, size: 55 });
    // (the oil-field sites' own stacks have their flames: only the glow, at the flame)
    for (const f of fieldFlares(this.o.sites ?? [])) pts.push({ x: f.x, z: f.z, dy: f.h + 1.4, flame: false, kind: 0, size: 55 });
    for (const [x, z, h] of beacons) pts.push({ x, z, dy: h, flame: false, kind: 1, size: 7 });
    this.lightPts = pts;
    this.stats.flares = pts.filter(p => p.kind === 0).length;
    this.stats.beacons = beacons.length;
    // the flames: three crossed cards on each of the map's stacks
    const fl = pts.filter(p => p.flame), W = 3.4, H = 15;
    if (fl.length) {
      const pos: number[] = [], uv: number[] = [], base: number[] = [], idx: number[] = [];
      fl.forEach((p, n) => {
        for (let c = 0; c < 3; c++) {
          const a = c * Math.PI / 3, cx = Math.cos(a) * W, cz = Math.sin(a) * W, v0 = pos.length / 3;
          pos.push(-cx, 0, -cz, cx, 0, cz, cx, H, cz, -cx, H, -cz);
          uv.push(0, 0, 1, 0, 1, 1, 0, 1);
          for (let q = 0; q < 4; q++) base.push(p.x, 0, p.z, n * 1.37 + c * 0.4);
          idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
        }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute("aBase", new THREE.Float32BufferAttribute(base, 4));
      g.setIndex(idx);
      const mat = fogShader(FLAME_VERT, FLAME_FRAG, { uTime: ENV.time, uNight: ENV.night }, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
      this.flames = new THREE.Mesh(g, mat);
      this.flames.name = "flare flames";
      this.flames.frustumCulled = false;
      this.flames.renderOrder = 3;
      this.group.add(this.flames);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pts.length * 3), 3));
    g.setAttribute("aGlow", new THREE.Float32BufferAttribute(pts.flatMap((p, n) => [p.kind, p.size, (n * 0.618) % 1, 0]), 4));
    const gm = fogShader(GLOW_VERT, GLOW_FRAG, {}, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    Object.assign(gm.uniforms, this.glowU);
    this.glows = new THREE.Points(g, gm);
    this.glows.name = "flare and aviation lights";
    this.glows.frustumCulled = false;
    this.glows.renderOrder = 4;
    this.glows.raycast = () => {};
    this.group.add(this.glows);
    this.lightsAt = 0;
  }

  /** the lights' heights, from the ground as it's known now (finer as the tiles come in) */
  private placeLights(): void {
    if (!this.glows) return;
    const gp = this.glows.geometry.getAttribute("position") as THREE.BufferAttribute;
    const fb = this.flames?.geometry.getAttribute("aBase") as THREE.BufferAttribute | undefined;
    let f = 0;
    this.lightPts.forEach((p, n) => {
      const y = this.o.world.heightAt(p.x, p.z) + p.dy;
      gp.setXYZ(n, p.x, y + (p.flame ? 6 : p.kind === 0 ? 4 : 0), p.z);
      if (p.flame && fb) { for (let q = 0; q < 12; q++) fb.setY(f * 12 + q, y); f++; }
    });
    gp.needsUpdate = true;
    if (fb) fb.needsUpdate = true;
  }

  // ---- the tiles ----------------------------------------------------------------------------------

  private async fetchTile(key: string): Promise<void> {
    this.loading.add(key);
    try {
      const r = await fetchRetry(`${this.base}${key}.bin`);
      if (!r.ok) throw new Error(`${r.status}`);
      const data = decodeInfra(await r.arrayBuffer());
      this.queue.push({ key, data });
    } catch (e) {
      console.warn(`infrastructure tile ${key}: not loaded`, e);
      this.have.delete(key);
    } finally {
      this.loading.delete(key);
    }
  }

  /** the sites whose ground is on or by tile (i, j) */
  private sitesOf(i: number, j: number): Site[] {
    const key = tileKey(i, j);
    let s = this.sitesNear.get(key);
    if (!s) {
      const cx = (i + 0.5) * TILE, cz = (j + 0.5) * TILE;
      s = (this.o.sites ?? []).filter(q => { const [x, z] = footCentre(q); return Math.hypot(x - cx, z - cz) < footRadius(q) + TILE; });
      this.sitesNear.set(key, s);
    }
    return s;
  }

  /** the ground under a thing about (x, z) reaching r round it: the lowest of its middle and four points round it */
  private footY(x: number, z: number, r: number): number {
    const h = this.o.world.heightAt.bind(this.o.world);
    return Math.min(h(x, z), h(x + r, z), h(x - r, z), h(x, z + r), h(x, z - r));
  }

  /** where a prop stands and how it leans: see `standing` */
  private stand(p: Prop, sx: number, sz: number): { y: number; lean: number } {
    return standing(p.kind, p.x, p.z, p.yaw, sx, sz, p.c, this.o.world.heightAt.bind(this.o.world));
  }

  private build(key: string, data: InfraTile): TileState {
    const t0 = performance.now(), w = this.o.world, sites = this.sitesOf(data.i, data.j);
    const onSite = (x: number, z: number) => sites.some(s => onFoot(s, x, z, 4));
    // the instances
    const n = data.pylons.length + data.props.length, meta = new Float32Array(n * 4), mats = new Float32Array(n * 16);
    let k = 0, y0 = Infinity, y1 = -Infinity;
    const boxes: Box[] = [];
    const put = (model: number, x: number, y: number, z: number, yaw: number, sx: number, sy: number, sz: number, reach: number, top: number, lean = 0, along = _east) => {
      _p.set(x, y, z); _q.setFromAxisAngle(_up, yaw); _s.set(sx, sy, sz);
      if (lean) _q.multiply(_tilt.setFromAxisAngle(along, lean));
      _m.compose(_p, _q, _s).toArray(mats, k * 16);
      meta[k * 4] = x; meta[k * 4 + 1] = z; meta[k * 4 + 2] = reach; meta[k * 4 + 3] = model;
      k++;
      y0 = Math.min(y0, y); y1 = Math.max(y1, y + top);
    };
    const footOf = new Map<string, number>();
    for (const p of data.pylons) {
      const H = PYLON_H[p.kind], lattice = p.kind <= PylonKind.L132, s = p.h / H, y = this.footY(p.x, p.z, lattice ? 0.085 * p.h : 1) - 0.2;
      footOf.set(`${Math.round(p.x * 4)},${Math.round(p.z * 4)}`, y);
      put(p.kind, p.x, y, p.z, p.yaw, lattice ? s : 1, s, lattice ? s : 1, lattice ? 0.2 * p.h : 6, p.h);
      // (its legs, or its pole)
      if (lattice) {
        const b = 0.085 * p.h, c = Math.cos(p.yaw), sn = Math.sin(p.yaw);
        for (const [u, v] of [[-b, -b], [b, -b], [b, b], [-b, b]] as const) boxes.push({ size: { x: 1.2, y: 6, z: 1.2 }, pos: { x: p.x + u * c + v * sn, y: y + 2.5, z: p.z - u * sn + v * c }, yaw: p.yaw });
      } else if (p.kind === PylonKind.Pole) boxes.push({ size: { x: 0.45, y: p.h, z: 0.45 }, pos: { x: p.x, y: y + p.h / 2, z: p.z }, yaw: 0 });
      else for (const u of [-6, 6]) boxes.push({ size: { x: 0.8, y: p.h, z: 1.4 }, pos: { x: p.x + u * Math.cos(p.yaw), y: y + p.h / 2, z: p.z - u * Math.sin(p.yaw) }, yaw: p.yaw });
    }
    for (const p of data.props) {
      if (p.kind === PropKind.Spot || onSite(p.x, p.z)) continue;
      const [sx, sy, sz] = propScale(p.kind, p.a, p.b, p.c), top = propHeight(p.kind, p.c);
      // (how far it reaches round its middle)
      const half = p.kind === PropKind.Tank || p.kind === PropKind.Stack ? p.a
        : p.kind === PropKind.Hall || p.kind === PropKind.Greenhouse || p.kind === PropKind.Shed || p.kind === PropKind.Solar ? Math.max(sx, sz) / 2
          : p.kind === PropKind.Control ? Math.max(p.a, p.b) / 2 : p.kind === PropKind.Pivot || p.kind === PropKind.Sprinkler ? 1 : 3;
      const { y, lean } = this.stand(p, sx, sz);
      const reach = p.kind === PropKind.Pivot ? p.a : p.kind === PropKind.Sprinkler ? p.a / 2 : Math.max(half, 4);
      put(PYLON_KINDS + p.kind, p.x, y, p.z, p.yaw, sx, sy, sz, reach, top, lean, p.kind === PropKind.Greenhouse ? _east : _north);
      const solid = solidOf(p.kind, p.a, p.b, p.c, sx, sz);
      // (from the bottom of what it stands on)
      if (solid) { const deep = PLINTH[p.kind]?.(p.c) ?? 0; boxes.push({ size: { x: solid[0], y: solid[1] + deep, z: solid[2] }, pos: { x: p.x, y: y + (solid[1] - deep) / 2, z: p.z }, yaw: p.yaw }); }
      else if (p.kind === PropKind.Well) {
        // (its fence's four sides)
        const c = Math.cos(p.yaw), sn = Math.sin(p.yaw);
        for (const [u, v, a, b] of [[0, -6, 12, 0.1], [0, 6, 12, 0.1], [-6, 0, 0.1, 12], [6, 0, 0.1, 12]] as const) boxes.push({ size: { x: a, y: 2.2, z: b }, pos: { x: p.x + u * c + v * sn, y: y + 1.1, z: p.z - u * sn + v * c }, yaw: p.yaw });
      }
    }
    const ms = performance.now() - t0;
    this.stats.buildMs = ms;
    this.stats.buildMaxMs = Math.max(this.stats.buildMaxMs * 0.99, ms);
    return {
      key, i: data.i, j: data.j, data, inst: { n: k, meta, mats }, statics: null, wires: null, boxes, body: null, pending: true, feet: footOf,
      detail: w.groundDetail((data.i + 0.5) * TILE, (data.j + 0.5) * TILE), y0: Number.isFinite(y0) ? y0 : 0, y1: Number.isFinite(y1) ? y1 + 30 : 120,
    };
  }

  /** a tile's walls, fences, pipes and marker balls (one mesh) and its wires (one set of lines) */
  private finish(t: TileState): void {
    const t0 = performance.now(), w = this.o.world, data = t.data, key = t.key, footOf = t.feet, boxes = t.boxes, y0 = t.y0, y1 = t.y1;
    const sites = this.sitesOf(data.i, data.j), onSite = (x: number, z: number) => sites.some(s => onFoot(s, x, z, 4));
    const m = new Mesher();
    for (const wl of data.walls) if (!onSite((wl.ax + wl.bx) / 2, (wl.az + wl.bz) / 2)) wall(m, w, wl.ax, wl.az, wl.bx, wl.bz, wl.kind, wl.h, boxes);
    for (const p of data.pipes) if (!onSite((p.ax + p.bx) / 2, (p.az + p.bz) / 2)) pipe(m, w, p.ax, p.az, p.bx, p.bz, p.r, p.n, p.flags, boxes);
    const lines: number[] = [];
    for (const s of data.spans) {
      const ya = footOf.get(`${Math.round(s.ax * 4)},${Math.round(s.az * 4)}`) ?? this.footY(s.ax, s.az, s.akind <= PylonKind.L132 ? 0.085 * s.ah : 1) - 0.2;
      const yb = footOf.get(`${Math.round(s.bx * 4)},${Math.round(s.bz * 4)}`) ?? this.footY(s.bx, s.bz, s.bkind <= PylonKind.L132 ? 0.085 * s.bh : 1) - 0.2;
      const L = Math.hypot(s.bx - s.ax, s.bz - s.az), SEG = Math.max(2, Math.min(14, Math.round(L / 25)));
      for (const wr of spanWires(s, ya, yb)) {
        const sag = wr.earth ? s.sag * 0.92 : s.sag;
        let px = wr.a[0], py = wr.a[1], pz = wr.a[2];
        for (let q = 1; q <= SEG; q++) {
          const t = q / SEG, x = wr.a[0] + (wr.b[0] - wr.a[0]) * t, z = wr.a[2] + (wr.b[2] - wr.a[2]) * t, y = wireY(wr.a[1], wr.b[1], sag, t);
          lines.push(px, py, pz, x, y, z);
          px = x; py = y; pz = z;
        }
        // (the marker balls on the earth wire over a highway)
        if (wr.earth && s.flags & 1) for (const t of [0.35, 0.5, 0.65]) {
          const x = wr.a[0] + (wr.b[0] - wr.a[0]) * t, z = wr.a[2] + (wr.b[2] - wr.a[2]) * t, y = wireY(wr.a[1], wr.b[1], sag, t);
          m.cyl(x, y - 0.55, z, 0.4, 0.55, 0.55, 8, "#e8641c");
          m.cyl(x, y, z, 0.55, 0.4, 0.55, 8, "#e8641c");
        }
      }
    }
    let statics: THREE.Mesh | null = null, wires: THREE.LineSegments | null = null;
    if (m.triangles) {
      statics = new THREE.Mesh(m.geometry(new THREE.Sphere(new THREE.Vector3((data.i + 0.5) * TILE, (y0 + y1) / 2 || 0, (data.j + 0.5) * TILE), 900)), this.mat);
      statics.name = `infra ${key}`;
      statics.matrixAutoUpdate = false;
      this.group.add(statics);
    }
    if (lines.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(lines, 3));
      g.computeBoundingSphere();
      wires = new THREE.LineSegments(g, this.wireMat);
      wires.name = `infra wires ${key}`;
      wires.matrixAutoUpdate = false;
      wires.renderOrder = 2;
      this.group.add(wires);
    }
    t.statics = statics;
    t.wires = wires;
    t.pending = false;
    const ms = performance.now() - t0;
    this.stats.buildMs = ms;
    this.stats.buildMaxMs = Math.max(this.stats.buildMaxMs * 0.99, ms);
    this.dirty = true;
  }

  private drop(t: TileState): void {
    for (const o of [t.statics, t.wires]) if (o) { this.group.remove(o); o.geometry.dispose(); }
    if (t.body && this.o.physics) this.o.physics.remove(t.body as never);
    t.body = null;
    this.tiles.delete(t.key);
    this.dirty = true;
  }

  // ---- each frame ---------------------------------------------------------------------------------

  /** (call each frame) `focus`: where the world's streamed round; `bodies`: what the physics is kept round */
  update(focus: { x: number; z: number }, camera: THREE.PerspectiveCamera, bodies: readonly { x: number; z: number }[] = [focus], viewHeight = 1000): void {
    this.group.visible = this.enabled;
    if (!this.index || !this.enabled) return;
    const now = performance.now();
    // the tiles wanted: those in reach of the focus, nearest first
    const R = this.reach, held = this.tiles.size + this.queue.length;
    // (looked for again once the focus has moved a little, or a tile's come in or gone)
    if (this.loading.size < 4 && !(Math.abs(focus.x - this.asked.x) + Math.abs(focus.z - this.asked.z) < 40 && held === this.asked.held && this.loading.size === this.asked.loading)) {
      let next: string | null = null, nd = R;
      for (const { i, j, key } of this.all) {
        const d = rectDist(focus.x, focus.z, i, j);
        if (d >= nd || !this.have.has(key) || this.tiles.has(key) || this.loading.has(key) || this.queue.some(q => q.key === key)) continue;
        nd = d;
        next = key;
      }
      if (next) void this.fetchTile(next);
      else this.asked = { x: focus.x, z: focus.z, held, loading: this.loading.size };
    }
    // (built two a frame at most, nearest first, and none that's gone out of reach meanwhile)
    if (this.queue.length > 1) this.queue.sort((a, b) => rectDist(focus.x, focus.z, a.data.i, a.data.j) - rectDist(focus.x, focus.z, b.data.i, b.data.j));
    for (let n = 0, t0 = performance.now(); n < 2 && this.queue.length && performance.now() - t0 < 6; n++) {
      const q = this.queue.shift()!;
      if (rectDist(focus.x, focus.z, q.data.i, q.data.j) > R + 200) continue;
      this.tiles.set(q.key, this.build(q.key, q.data));
      this.dirty = true;
    }
    // (and one tile's walls, pipes and wires, the nearest waiting, if there's time left)
    if (performance.now() - now < 8) {
      let best: TileState | null = null, bd = Infinity;
      for (const t of this.tiles.values()) if (t.pending) { const d = rectDist(focus.x, focus.z, t.i, t.j); if (d < bd) { bd = d; best = t; } }
      if (best) this.finish(best);
    }
    // (out of reach: gone; the ground finer than it was built on: built again)
    if (now > this.checkAt) {
      this.checkAt = now + 500;
      for (const t of [...this.tiles.values()]) {
        if (rectDist(focus.x, focus.z, t.i, t.j) > R + 500) { this.drop(t); continue; }
        if (t.detail < 2 && this.o.world.groundDetail((t.i + 0.5) * TILE, (t.j + 0.5) * TILE) > t.detail) {
          this.drop(t);
          this.queue.push({ key: t.key, data: t.data });
        }
      }
      if (now > this.lightsAt) { this.lightsAt = now + 2000; this.placeLights(); }
    }
    this.physics(bodies);
    // the lights' scale (how big a metre looks a metre off), held inside the view's far end
    this.glowU.uScale.value = viewHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    this.glowU.uClamp.value = camera.far * 0.9;
    // the instances: refilled when the eye's moved or turned, or the tiles have changed
    camera.getWorldPosition(_eye);
    camera.getWorldDirection(_dir);
    if (this.dirty || _eye.distanceToSquared(this.lastEye) > 1 || _dir.dot(this.lastDir) < 0.99995) {
      this.lastEye.copy(_eye);
      this.lastDir.copy(_dir);
      this.dirty = false;
      this.fill(camera);
    }
    this.stats.tiles = this.tiles.size;
    this.stats.loading = this.loading.size + this.queue.length;
  }

  private fill(camera: THREE.PerspectiveCamera): void {
    const t0 = performance.now();
    camera.updateMatrixWorld();
    _frustum.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const d of this.draws) d.n = d.want = 0;
    const ex = _eye.x, ey = _eye.y, ez = _eye.z, far = this.reach;
    let held = 0, walls = 0, wires = 0;
    for (const t of this.tiles.values()) {
      held += t.inst.n;
      const td = rectDist(ex, ez, t.i, t.j);
      _box.min.set(t.i * TILE - 150, t.y0 - 5, t.j * TILE - 150);
      _box.max.set((t.i + 1) * TILE + 150, t.y1, (t.j + 1) * TILE + 150);
      const seen = td < far && _frustum.intersectsBox(_box);
      if (t.statics) { t.statics.visible = seen && td < this.staticFar; if (t.statics.visible) walls++; }
      if (t.wires) { t.wires.visible = seen && td < this.wireMat.uniforms.uFar!.value; if (t.wires.visible) wires++; }
      if (!seen) continue;
      const { meta, mats, n } = t.inst;
      for (let q = 0; q < n; q++) {
        const model = meta[q * 4 + 3]!, rg = this.ranges[model]!;
        const dx = meta[q * 4]! - ex, dz = meta[q * 4 + 1]! - ez, dy = mats[q * 16 + 13]! - ey;
        const d = Math.sqrt(dx * dx + dz * dz + dy * dy) - meta[q * 4 + 2]!;
        if (d > rg[2]) continue;
        const lod = d < rg[0] ? 0 : d < rg[1] ? 1 : 2, dr = this.draws[model * 3 + lod]!;
        dr.want++;
        if (dr.n < dr.cap && dr.mesh) { dr.mesh.instanceMatrix.array.set(mats.subarray(q * 16, q * 16 + 16), dr.n * 16); dr.n++; }
      }
    }
    let drawn = 0, draws = 0, tris = 0;
    this.draws.forEach((dr, idx) => {
      if (dr.want > dr.cap) { this.grow(idx, dr.want); this.dirty = true; }
      if (!dr.mesh) return;
      dr.mesh.count = dr.n;
      dr.mesh.visible = dr.n > 0;
      if (dr.n) { sendFirst(dr.mesh.instanceMatrix, dr.n); drawn += dr.n; draws++; tris += dr.n * dr.tris; }
    });
    Object.assign(this.stats, { instances: held, drawn, draws: draws + walls + wires, triangles: tris, walls, wires, fillMs: performance.now() - t0 });
  }

  /** a model's level's instanced mesh, room for `need` */
  private grow(idx: number, need: number): void {
    const dr = this.draws[idx]!, model = Math.floor(idx / 3), lod = (idx % 3) as 0 | 1 | 2;
    let geo = this.geos.get(idx);
    if (geo === undefined) {
      geo = model < PYLON_KINDS ? pylonModel(model as PylonKind, lod) : propModel((model - PYLON_KINDS) as PropKind, lod);
      this.geos.set(idx, geo);
    }
    if (!geo) { dr.cap = Infinity; return; }
    if (dr.mesh) { this.group.remove(dr.mesh); dr.mesh.dispose(); }
    const cap = Math.max(16, 2 ** Math.ceil(Math.log2(need * 1.3)));
    const mesh = new THREE.InstancedMesh(geo, this.mat, cap);
    mesh.name = `infra model ${model} lod ${lod}`;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.group.add(mesh);
    dr.mesh = mesh;
    dr.cap = cap;
    dr.tris = geo.getAttribute("position").count / 3;
  }

  /** each tile's boxes in the physics while you or a moving vehicle is near it (one tile's put in a frame) */
  private physics(bodies: readonly { x: number; z: number }[]): void {
    const ph = this.o.physics;
    if (!ph) return;
    const ADD = this.o.mobile ? 180 : 260, KEEP = ADD + 160;
    let added = false, nb = 0, nx = 0;
    for (const t of this.tiles.values()) {
      if (!t.boxes.length || t.pending) continue;
      let d = Infinity;
      for (const b of bodies) d = Math.min(d, rectDist(b.x, b.z, t.i, t.j));
      if (!t.body && !added && d < ADD) { t.body = ph.addBoxes(t.boxes, { friction: 0.8 }); added = true; }
      else if (t.body && d > KEEP) { ph.remove(t.body as never); t.body = null; }
      if (t.body) { nb++; nx += t.boxes.length; }
    }
    this.stats.bodies = nb;
    this.stats.boxes = nx;
  }

  // ---- what the game asks of it -------------------------------------------------------------------

  /** where vehicles belong in the tiles held now (a farm's pickup, the lorries' bays at Nuwaiseeb), within r of (x, z) */
  spots(x?: number, z?: number, r = Infinity): VehicleSpot[] {
    const out: VehicleSpot[] = [];
    for (const t of this.tiles.values()) for (const s of spotsOf(t.data)) if (x === undefined || z === undefined || Math.hypot(s.x - x, s.z - z) <= r) out.push(s);
    return out;
  }

  dispose(): void {
    for (const t of [...this.tiles.values()]) this.drop(t);
    for (const d of this.draws) d.mesh?.dispose();
    for (const g of this.geos.values()) g?.dispose();
    this.flames?.geometry.dispose();
    this.glows?.geometry.dispose();
    this.o.scene.remove(this.group);
  }
}

// ---- helpers ----------------------------------------------------------------------------------------

/** how far (x, z) is from tile (i, j) (0 on it) */
function rectDist(x: number, z: number, i: number, j: number): number {
  const dx = Math.max(i * TILE - x, 0, x - (i + 1) * TILE), dz = Math.max(j * TILE - z, 0, z - (j + 1) * TILE);
  return Math.sqrt(dx * dx + dz * dz);
}

/** a prop's physics box (x across, height, z along), if it's a simple block */
/** how far below its foot a model's plinth, slab or fence goes into the ground (parts.ts), m: `c` its height */
const PLINTH: Partial<Record<PropKind, (c: number) => number>> = {
  [PropKind.Well]: () => 0.9, [PropKind.Pump]: () => 0.9, [PropKind.Tank]: c => 0.18 * c, [PropKind.Transformer]: () => 0.9, [PropKind.Control]: c => 0.24 * c,
  [PropKind.Hall]: c => 0.06 * c, [PropKind.Shed]: c => 0.35 * c, [PropKind.Farmhouse]: () => 1.4, [PropKind.Gate]: () => 1, [PropKind.Vessel]: () => 0.9, [PropKind.GantryRow]: () => 1, [PropKind.Stack]: () => 0,
};
/** half a model's footprint (x, z), before its scale */
const HALF: Partial<Record<PropKind, [number, number]>> = {
  [PropKind.Well]: [6, 6], [PropKind.Pump]: [4, 7], [PropKind.Tank]: [1, 1], [PropKind.Transformer]: [2.2, 3.5], [PropKind.GantryRow]: [8, 3], [PropKind.Control]: [6.2, 4.2],
  [PropKind.Hall]: [0.5, 0.5], [PropKind.Stack]: [1.6, 1.6], [PropKind.Shed]: [0.5, 0.5], [PropKind.Farmhouse]: [7.2, 6.2], [PropKind.Gate]: [3.6, 0.4], [PropKind.Vessel]: [6, 1.8],
};

/**
 * Where a prop stands on ground `h`, and how it leans. What's built on a plinth or a slab has its floor
 * at the highest ground under it, as far as the plinth still reaches the lowest; what's long and laid on
 * the ground (a greenhouse, a line of sprinklers, a row of panels, a pivot's arm) lies along its slope.
 */
export function standing(kind: PropKind, x: number, z: number, yaw: number, sx: number, sz: number, c: number, h: (x: number, z: number) => number): { y: number; lean: number } {
  const co = Math.cos(yaw), si = Math.sin(yaw), at = (u: number, v: number) => h(x + u * co + v * si, z - u * si + v * co);
  // (stretched along x, or for the greenhouse along z; the pivot turns about its end)
  const long = kind === PropKind.Greenhouse ? sz / 2 : kind === PropKind.Solar ? sx / 2 : kind === PropKind.Sprinkler ? sx * 50 : kind === PropKind.Pivot ? sx * 100 : 0;
  if (long) {
    const gh = kind === PropKind.Greenhouse, a = kind === PropKind.Pivot ? at(0, 0) : gh ? at(0, -long) : at(-long, 0), b = gh ? at(0, long) : at(long, 0), run = kind === PropKind.Pivot ? long : long * 2;
    const slope = Math.atan2(b - a, run), mid = kind === PropKind.Pivot ? a : (a + b) / 2;
    // (down onto the lowest of the ground under its line, within what a hollow can hide)
    let y = mid;
    for (const t of [-0.5, 0, 0.5]) { if (kind === PropKind.Pivot && t <= 0) continue; const u = t * long; y = Math.min(y, mid + (gh ? at(0, u) : at(u, 0)) - (mid + Math.tan(slope) * u)); }
    y = Math.max(y, mid - 0.5);
    return { y: y - (gh ? 0.12 : 0.03), lean: gh ? -slope : slope };
  }
  const half = HALF[kind] ?? [0.8, 0.8], hx = half[0] * (kind === PropKind.Farmhouse || kind === PropKind.Well ? 1 : sx), hz = half[1] * (kind === PropKind.Farmhouse || kind === PropKind.Well ? 1 : sz);
  let lo = Infinity, hi = -Infinity;
  for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) { const g = at(u * hx, v * hz); lo = Math.min(lo, g); hi = Math.max(hi, g); }
  const deep = PLINTH[kind];
  if (!deep || kind === PropKind.Stack || kind === PropKind.GantryRow) return { y: lo - 0.1, lean: 0 };
  // (a well's pad and a pump's stand on their own middle's ground, their fence going down with it)
  return { y: Math.min(kind === PropKind.Well || kind === PropKind.Pump ? at(0, 0) : hi - 0.06, lo + deep(c) - 0.08), lean: 0 };
}

function solidOf(kind: PropKind, a: number, b: number, c: number, sx: number, sz: number): [number, number, number] | null {
  switch (kind) {
    case PropKind.Tank: return [a * 1.8, c, a * 1.8];
    case PropKind.Stack: return [a * 1.8, Math.min(c, 30), a * 1.8];
    case PropKind.Flare: return [1.4, 20, 1.4];
    case PropKind.Pump: return [2, 5, 9.4];
    case PropKind.Transformer: return [3.4, 3.4, 5.4];
    case PropKind.Control: return [a, c, b];
    case PropKind.Hall: return [sx, c, sz];
    case PropKind.Greenhouse: return [sx * 0.9, c * 0.85, sz];
    case PropKind.Shed: return [sx, c * 0.9, sz];
    case PropKind.Farmhouse: return [14, 4.6, 12];
    case PropKind.Vessel: return [14, 5, 4];
    default: return null;
  }
}

const WALL_COL = ["#d3c3a0", "#c9c4b8", "#9aa1a4"] as const;

/**
 * A line along the ground a → b in as few straight pieces as the ground allows: its height every
 * `step` m, runs merged while the ground between stays within `tol` of the straight line (at most
 * `max` m a run). Each piece: t0, t1 (0 … 1 along) and the ground's height at each.
 */
function groundRuns(w: InfraWorld, ax: number, az: number, bx: number, bz: number, L: number, step = 6, tol = 0.2, max = 30): [number, number, number, number][] {
  const n = Math.max(1, Math.ceil(L / step)), ys: number[] = [];
  for (let q = 0; q <= n; q++) ys.push(w.heightAt(ax + (bx - ax) * q / n, az + (bz - az) * q / n));
  const out: [number, number, number, number][] = [];
  let s = 0;
  while (s < n) {
    let e = s + 1;
    while (e < n && (e + 1 - s) * L / n <= max) {
      let ok = true;
      for (let q = s + 1; q <= e; q++) if (Math.abs(ys[q]! - (ys[s]! + (ys[e + 1]! - ys[s]!) * (q - s) / (e + 1 - s))) > tol) { ok = false; break; }
      if (!ok) break;
      e++;
    }
    out.push([s / n, e / n, ys[s]!, ys[e]!]);
    s = e;
  }
  return out;
}

/**
 * A wall along a → b following the ground (its long faces and its top; its ends' faces only at its
 * ends); a fence: a low kerb, the mesh between posts every 5 m, a rail (and a strand of barbed wire on
 * a substation's); its box for the physics.
 */
function wall(m: Mesher, w: InfraWorld, ax: number, az: number, bx: number, bz: number, kind: WallKind, h: number, boxes: Box[]): void {
  const L = Math.hypot(bx - ax, bz - az);
  if (L < 0.2) return;
  const yaw = Math.atan2(bx - ax, bz - az), nx = (bz - az) / L, nz = -(bx - ax) / L;
  const runs = groundRuns(w, ax, az, bx, bz, L);
  let lo = Infinity, hi = -Infinity;
  const farm = kind === WallKind.Farm, t = farm ? 0.15 : kind === WallKind.Fence ? 0.15 : 0.06, kerb = farm ? h : kind === WallKind.Fence ? 0.4 : 0.1;
  const col = WALL_COL[kind] ?? WALL_COL[0], top = farm ? "#e2d6ba" : col;
  runs.forEach(([t0, t1, ya, yb], q) => {
    const xa = ax + (bx - ax) * t0, za = az + (bz - az) * t0, xb = ax + (bx - ax) * t1, zb = az + (bz - az) * t1;
    lo = Math.min(lo, ya, yb); hi = Math.max(hi, ya + h, yb + h);
    // (the solid part: a farm's whole wall, a fence's kerb)
    const a0: V3 = [xa + nx * t, ya - 0.3, za + nz * t], b0: V3 = [xb + nx * t, yb - 0.3, zb + nz * t], b1: V3 = [xb + nx * t, yb + kerb, zb + nz * t], a1: V3 = [xa + nx * t, ya + kerb, za + nz * t];
    const c0: V3 = [xa - nx * t, ya - 0.3, za - nz * t], d0: V3 = [xb - nx * t, yb - 0.3, zb - nz * t], d1: V3 = [xb - nx * t, yb + kerb, zb - nz * t], c1: V3 = [xa - nx * t, ya + kerb, za - nz * t];
    m.quad(a0, b0, b1, a1, col);
    m.quad(d0, c0, c1, d1, col);
    m.quad(a1, b1, d1, c1, top);
    if (q === 0) m.quad(c0, a0, a1, c1, col);
    if (q === runs.length - 1) m.quad(b0, d0, d1, b1, col);
    if (!farm) {
      // (the mesh, the rail along the top)
      m.alpha = 0.22;
      m.quad([xa, ya + kerb, za], [xb, yb + kerb, zb], [xb, yb + h, zb], [xa, ya + h, za], "#a3a9ab", true);
      m.alpha = 1;
      m.beam([xa, ya + h, za], [xb, yb + h, zb], 0.06, "#8d9498", 3);
      if (kind === WallKind.Fence) m.beam([xa, ya + h + 0.4, za], [xb, yb + h + 0.4, zb], 0.03, "#6d7276", 3);
    }
  });
  if (!farm) {
    const posts = Math.max(1, Math.round(L / 5));
    for (let q = 0; q <= posts; q++) {
      const f = q / posts, x = ax + (bx - ax) * f, z = az + (bz - az) * f, y = w.heightAt(x, z);
      m.beam([x, y - 0.2, z], [x, y + h + (kind === WallKind.Fence ? 0.45 : 0), z], kind === WallKind.Fence ? 0.16 : 0.07, kind === WallKind.Fence ? "#cfcac0" : "#959b9f", 3);
    }
  }
  boxes.push({ size: { x: farm ? 0.3 : 0.2, y: hi - lo + 0.3, z: L }, pos: { x: (ax + bx) / 2, y: (lo - 0.3 + hi) / 2, z: (az + bz) / 2 }, yaw });
}

/** a pipeline's piece a → b: `n` pipes side by side on sleepers every 12 m, following the ground; dipping under at a buried end */
function pipe(m: Mesher, w: InfraWorld, ax: number, az: number, bx: number, bz: number, r: number, n: number, flags: number, boxes: Box[]): void {
  const L = Math.hypot(bx - ax, bz - az);
  if (L < 0.5) return;
  const ux = (bx - ax) / L, uz = (bz - az) / L, gap = r * 2 + 0.35, lift = 0.55 + r;
  // (its height over the ground at t: on its sleepers, or going down into the ground at a buried end, over its last 6 m)
  const dipAt = (t: number) => { const s = t * L; return Math.min(1, (flags & 1 && s < 6 ? 1 - s / 6 : 0) + (flags & 2 && L - s < 6 ? 1 - (L - s) / 6 : 0)) * (lift + r + 0.4); };
  // (the ground's runs, with the dips' ends as breaks of their own)
  const cuts = new Set<number>([0, 1]);
  for (const [t0, t1] of groundRuns(w, ax, az, bx, bz, L, 8, 0.25, 32)) { cuts.add(t0); cuts.add(t1); }
  if (flags & 1) for (const s of [2, 4, 6]) if (s < L) cuts.add(s / L);
  if (flags & 2) for (const s of [2, 4, 6]) if (s < L) cuts.add(1 - s / L);
  const ts = [...cuts].sort((a, b) => a - b), ys = ts.map(t => w.heightAt(ax + (bx - ax) * t, az + (bz - az) * t) + lift - dipAt(t));
  for (let k = 0; k < n; k++) {
    const off = (k - (n - 1) / 2) * gap, ox = -uz * off, oz = ux * off;
    for (let q = 0; q + 1 < ts.length; q++) {
      const t0 = ts[q]!, t1 = ts[q + 1]!;
      m.beam([ax + (bx - ax) * t0 + ox, ys[q]!, az + (bz - az) * t0 + oz], [ax + (bx - ax) * t1 + ox, ys[q + 1]!, az + (bz - az) * t1 + oz], r * 1.45, "#a9a59a", 6);
    }
  }
  // (the sleepers: a concrete block under the pipes every 12 m, where they're above the ground)
  const yaw = Math.atan2(ux, uz), across = n * gap + 0.4;
  for (let s = 5; s < L - 2; s += 12) {
    const t = s / L, x = ax + (bx - ax) * t, z = az + (bz - az) * t, g = w.heightAt(x, z), y = g + lift - dipAt(t);
    if (y - r - g < 0.2) continue;
    m.box(x, g - 0.2, z, across, y - r - g + 0.2, 0.5, "#c4bdae", yaw);
  }
  const g0 = w.heightAt(ax, az), g1 = w.heightAt(bx, bz);
  boxes.push({ size: { x: n * gap, y: lift + r + 0.5, z: L }, pos: { x: (ax + bx) / 2, y: Math.min(g0, g1) + (lift + r) / 2, z: (az + bz) / 2 }, yaw });
}

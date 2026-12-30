/**
 * Kuwait International Airport's airfield, drawn: the three runways, the taxiways and the aprons with
 * their markings (public/assets/real/airfield.bin, made by tools/kuwait/build_airport.py from
 * OpenStreetMap's lines), their lights after dark, the holding signs, the floodlight masts, the
 * windsocks and the fence round it all. The terminals and the hangars are sites (sitesAirport.ts).
 *
 * - The pavement lies 2 cm over the bare ground, which is levelled under it (ground.ts, near.ts): what's
 *   solid there is the ground itself. It's drawn a hair nearer than it is, more so the further off, so
 *   it never flickers through the ground, near or from the air.
 * - Everything's loaded as you come within a few kilometres, a piece a frame.
 * - Where a plane can stand, taxi, take off and land is in field.json (`AIRFIELD`).
 */
import * as THREE from "three";
import { ENV, lit } from "../../env/shared";
import { Kit, type KitSolid } from "../../kit/Kit";
import { roadTextures } from "../../kuwait/roadLook";
import { fetchRetry } from "../fetchRetry";
import { TILE } from "../geo";
import type { PhysicsLike } from "../physicsStream";
import type { SiteLamps } from "../RealSites";
import { FIELD_BOX } from "./near";
import { AIRFIELD } from "./data";

/** how far the pavement and the paint on it lie over the ground, m */
const LIFT = 0.02, PAINT = 0.026;
/** the loading's reach and the drawing's, m from the airfield's box */
const LOAD = 6000;
const MAGIC = 0x31414b52;

/** by the tool's kinds: taxiway, runway, concrete runway, apron, shoulder, grass, paving; then white, yellow, black, red paint */
const COLOUR: Record<number, string> = { 0: "#54555a", 1: "#494a4e", 2: "#a29d92", 3: "#a8a397", 4: "#5e5e60", 5: "#4f7a37", 6: "#cdbfa3", 8: "#eeeeea", 9: "#e3b322", 10: "#1f2022", 11: "#b9302a" };

const GLSL = /* glsl */ `
  float afRough = 0.92;
  vec3 afN = vec3(0.0, 1.0, 0.0);
  {
    vec2 wp = vEnvWP.xz;
    float far = length(vViewPosition), kind = floor(vAf.z + 0.5), along = vAf.x, across = vAf.y;
    vec2 fw = fwidth(wp);
    float px = max(fw.x, fw.y);
    vec3 t = texture2D(uAfPack, wp * 0.625).rgb;
    float macro = texture2D(uAfPack, wp * 0.0107).b, big = texture2D(uAfPack, wp * 0.00163 + 0.43).b, fine = texture2D(uAfPack, wp * 0.083 + 0.2).b;
    float grain = clamp(pow(t.r / 0.448, 2.2), 0.3, 2.4), nf = 1.0 - smoothstep(15.0, 90.0, far);
    vec3 col = diffuseColor.rgb;
    // the slabs lie square to the runways (all three run the same way)
    vec2 q = vec2(wp.x * AF_C + wp.y * AF_S, -wp.x * AF_S + wp.y * AF_C);
    if (kind > 7.5) {
      // paint: the grain through it, dirtied by tyres
      col *= mix(1.0, grain, 0.25 * nf) * (0.86 + 0.16 * fine);
      afRough = 0.7;
    } else if (kind > 5.5) {
      // paving: pavers of 60 cm, a darker band every 6 m
      vec2 f = abs(fract(q / 0.6) - 0.5), g = step(vec2(0.9), fract(q / 6.0));
      col *= (0.92 + 0.16 * macro) * mix(1.0, grain, 0.15 * nf) * (1.0 - 0.22 * max(g.x, g.y) * (1.0 - smoothstep(0.3, 1.5, px)));
      col *= 1.0 - 0.3 * step(0.485, max(f.x, f.y)) * (1.0 - smoothstep(0.01, 0.03, px));
      afRough = 0.8;
    } else if (kind > 4.5) {
      col *= mix(1.0, grain, 0.6) * (0.75 + 0.5 * macro);
      afRough = 0.98;
    } else if (kind == 2.0 || kind == 3.0) {
      // concrete: slabs of 7.5 m, each poured its own shade, their joints sealed with tar
      vec2 c = q / 7.5, id = floor(c), f = abs(fract(c) - 0.5) * 7.5;
      float h = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5453), show = 1.0 - smoothstep(0.6, 3.0, px);
      col *= mix(1.0, 0.93 + 0.13 * h, show) * (0.88 + 0.22 * macro) * mix(1.0, grain, 0.2 * nf);
      float e = 3.75 - max(f.x, f.y), w = 0.025 + px * 0.6;
      col *= 1.0 - 0.45 * (1.0 - smoothstep(w * 0.5, w, e)) * min(1.0, 0.03 / w * 1.6);
      col *= 0.93 + 0.1 * smoothstep(0.3, 0.7, big);
      afRough = 0.86;
    } else {
      // asphalt: older and newer strips laid along it, bleached by the sun
      float strip = fract(sin(floor(q.x / 7.5) * 91.7 + floor(q.y / 420.0) * 17.3) * 43758.5453);
      col *= mix(1.0, grain, 0.55 * nf) * (0.86 + 0.24 * macro) * (0.95 + 0.1 * strip * (1.0 - smoothstep(0.6, 3.0, px)));
      col = mix(col, vec3(dot(col, vec3(0.3333))) * 1.35, 0.5 * smoothstep(0.5, 0.9, big));
      if (kind > 3.5) col = mix(col, vec3(0.36, 0.29, 0.19), 0.1 + 0.3 * macro);
    }
    if ((kind > 0.5 && kind < 2.5) || (kind > 7.5 && along > 0.0)) {
      // the rubber the wheels leave where they touch down, in two dark bands down the middle
      float d = (along - 420.0) / (along < 420.0 ? 170.0 : 420.0), m = abs(across);
      float r = exp(-d * d) * exp(-pow((m - 3.6) / 3.4, 2.0)) * (0.55 + 0.6 * texture2D(uAfPack, vec2(across * 0.09, along * 0.0021)).b);
      col = mix(col, vec3(0.018), clamp(r * (kind > 7.5 ? 0.55 : 0.85), 0.0, 0.85));
    }
    diffuseColor.rgb = col;
    vec3 nt = texture2D(uAfNormal, wp * 0.625).xyz * 2.0 - 1.0;
    float ns = nf * (kind == 2.0 || kind == 3.0 || kind == 6.0 ? 0.25 : 0.7);
    afN = normalize(vec3(nt.x * ns, max(nt.z, 0.2), nt.y * ns));
  }`;

let made: THREE.MeshStandardMaterial | null = null;
/** the pavement's and the paint's (one: each corner says what it's of) */
function material(): THREE.MeshStandardMaterial {
  if (made) return made;
  const t = roadTextures(), r = AIRFIELD.runways[0]!, L = Math.hypot(r.b[0]! - r.a[0]!, r.b[1]! - r.a[1]!), dx = (r.b[0]! - r.a[0]!) / L, dz = (r.b[1]! - r.a[1]!) / L;
  const m = made = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }), { wet: true });
  const before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, g) => {
    before.call(m, sh, g);
    sh.uniforms.uAfPack = { value: t.pack };
    sh.uniforms.uAfNormal = { value: t.normal };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aAf;\nattribute float aKind;\nvarying vec3 vAf;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAf = vec3(aAf * vec2(0.1, 0.01), aKind);")
      // (towards the eye by a few thousandths of how far it is, paint more than what it's on)
      .replace("#include <project_vertex>", `#include <project_vertex>
        float afK = aKind > 7.5 ? 2.0 : 1.0;
        gl_Position.z += afK * (projectionMatrix[3][2] * 0.003 - 6e-7 * gl_Position.w);`);
    sh.fragmentShader = `#define AF_C ${dx.toFixed(5)}\n#define AF_S ${dz.toFixed(5)}\n` + sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uAfPack, uAfNormal;\nvarying vec3 vAf;")
      .replace("#include <color_fragment>", `#include <color_fragment>\n${GLSL}`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = afRough;")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize(mat3(viewMatrix) * afN);");
  };
  m.customProgramCacheKey = () => `${key.call(m)}|airfield`;
  return m;
}

export interface FieldCell { i: number; j: number; x: Uint16Array; z: Uint16Array; along: Int16Array; across: Int16Array; kind: Uint8Array; pave: number; index: Uint16Array }
/** the file's cells: each a square kilometre's corners (2 cm steps from its corner) and triangles, the paint's after the pavement's (`pave` of them numbers) */
export function decodeField(bytes: ArrayBuffer): FieldCell[] {
  const dv = new DataView(bytes);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error("not an airfield");
  const out: FieldCell[] = [];
  let o = 8;
  for (let c = dv.getUint32(4, true); c > 0; c--) {
    const i = dv.getInt32(o, true), j = dv.getInt32(o + 4, true), n = dv.getUint32(o + 8, true), pave = dv.getUint32(o + 12, true), paint = dv.getUint32(o + 16, true);
    o += 20;
    const x = new Uint16Array(n), z = new Uint16Array(n), along = new Int16Array(n), across = new Int16Array(n), kind = new Uint8Array(n);
    for (let k = 0; k < n; k++, o += 12) { x[k] = dv.getUint16(o, true); z[k] = dv.getUint16(o + 2, true); along[k] = dv.getInt16(o + 4, true); across[k] = dv.getInt16(o + 6, true); kind[k] = dv.getUint8(o + 8); }
    const index = new Uint16Array(bytes.slice(o, o + (pave + paint) * 2));
    o += Math.ceil((pave + paint) / 2) * 4;
    out.push({ i, j, x, z, along, across, kind, pave, index });
  }
  return out;
}

/** a field's lights, all in one draw of points (the air base's are drawn by the same: military/base/Pavement.ts) */
export const LIGHT_VERT = /* glsl */ `
attribute vec3 aCol;
attribute vec3 aAim;
attribute float aDay;
uniform float uScale, uTime, uNight;
uniform vec4 uFrom;
varying vec3 vCol;
varying vec3 vHue;
varying float vDay;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  float depth = max(-mvPosition.z, 0.1);
  gl_Position.z -= 0.0004 * gl_Position.w;
  // (near, a small bright lamp; far off, never less than a point)
  float s = 1.1 * uScale / depth;
  bool slope = aAim.y > 0.5;
  // (by day there's no glow round it: the lamp itself, 25 cm)
  s *= mix(0.23, 1.0, clamp(uNight, 0.0, 1.0));
  gl_PointSize = clamp(slope ? s * 1.6 : s, slope ? 5.0 : aDay > 0.5 ? 3.2 : 2.6, 26.0);
  float k = clamp(0.35 + s * 0.5, 0.35, 1.0);
  vec3 to = normalize(cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz);
  vec3 col = aCol;
  // (a threshold's are green coming in and red from the runway's side)
  if (aAim.y < 0.5 && abs(aAim.x) + abs(aAim.z) > 0.5) col = dot(to.xz, aAim.xz) > 0.0 ? vec3(0.1, 1.0, 0.35) : vec3(1.0, 0.12, 0.06);
  // (the slope's: white from over its angle, red from under it; the one next to the runway the steepest: two of each at three degrees.
  // Seen from behind a plane he's flying they say what the plane itself sees)
  else if (slope) col = (uFrom.w > 0.5 ? normalize(uFrom.xyz - (modelMatrix * vec4(position, 1.0)).xyz) : to).y > sin(radians(3.5 - aAim.x * 0.333)) ? vec3(1.0, 0.95, 0.85) : vec3(1.0, 0.12, 0.06);
  // (by day a lamp far off is a paler point, not a darker one; the slope's lamps can't be seen from behind)
  float ahead = slope ? smoothstep(-0.05, 0.12, dot(to.xz, vec2(sin(aAim.z), cos(aAim.z)))) : 1.0;
  vCol = col * k * ahead; vHue = col; vDay = aDay * ahead * k;
  #include <fog_vertex>
}`;
export const LIGHT_FRAG = /* glsl */ `
uniform float uNight;
varying vec3 vCol;
varying vec3 vHue;
varying float vDay;
#include <fog_pars_fragment>
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float f = 0.0;
#ifdef USE_FOG
  f = fogAmount();
#endif
  gl_FragColor = vec4((vCol * exp(-r2 * 3.5) + vec3(0.7) * vCol * exp(-r2 * 22.0)) * 1.5 * uNight * (1.0 - f), 0.0);
  // (those that lead a plane down burn by day too: they cover what's behind them, as light added to bright sand wouldn't show)
  float d = vDay * (1.0 - uNight) * (1.0 - f) * smoothstep(1.0, 0.45, r2);
  gl_FragColor += vec4(min(vHue * 1.15, 1.0) * d, d);
  if (gl_FragColor.a + gl_FragColor.r + gl_FragColor.g + gl_FragColor.b < 0.004) discard;
}`;

const LIGHT_COL: Record<string, [number, number, number]> = {
  edge: [1, 0.86, 0.6], centre: [1, 0.95, 0.88], threshold: [0.1, 1, 0.35], touch: [1, 0.95, 0.88], approach: [1, 0.95, 0.85], papi: [1, 1, 1], taxi: [0.12, 0.3, 1],
};
const STEP: Record<string, number> = { threshold: 4, papi: 3 };

export interface AirfieldOptions {
  scene: THREE.Scene;
  /** the bare ground (the terrain grid): what the pavement's laid on */
  heightAt(x: number, z: number): number;
  physics: PhysicsLike | null;
  lamps: SiteLamps | null;
  mobile: boolean;
  base?: string;
}

export class Airfield {
  readonly group = new THREE.Group();
  readonly stats = { cells: 0, triangles: 0, lights: 0, solids: 0, ready: false };
  private steps: Generator<void, void, unknown> | null = null;
  private asked = false;
  private kit: Kit | null = null;
  private lights: THREE.Points | null = null;
  private readonly u = { uScale: { value: 700 }, uNight: ENV.night, uTime: ENV.time, uFrom: { value: new THREE.Vector4() } };
  private readonly solids = new Map<string, KitSolid[]>();
  private readonly bodies = new Map<string, unknown>();

  /** the plane he flies, seen from outside: the lamps beside the runway show what's seen from it (null: from the camera) */
  set seenFrom(at: { x: number; y: number; z: number } | null) { if (at) this.u.uFrom.value.set(at.x, at.y + 8, at.z, 1); else this.u.uFrom.value.w = 0; }

  constructor(private readonly o: AirfieldOptions) {
    this.group.name = "airfield";
    this.group.matrixAutoUpdate = false;
    o.scene.add(this.group);
  }

  /** each frame: `at` where you are, `bodies` what moves and needs the fence's solids by it */
  update(at: { x: number; z: number }, camera: THREE.PerspectiveCamera, viewHeight: number, bodies: readonly { x: number; z: number }[]): void {
    const eye = camera.position;
    const dx = Math.max(FIELD_BOX.x0 - eye.x, eye.x - FIELD_BOX.x1, 0), dz = Math.max(FIELD_BOX.z0 - eye.z, eye.z - FIELD_BOX.z1, 0), d = Math.hypot(dx, dz);
    const by = Math.hypot(Math.max(FIELD_BOX.x0 - at.x, at.x - FIELD_BOX.x1, 0), Math.max(FIELD_BOX.z0 - at.z, at.z - FIELD_BOX.z1, 0));
    this.group.visible = d < camera.far;
    if (!this.asked && (d < LOAD || by < LOAD)) { this.asked = true; void this.load(); }
    if (this.steps) {
      const end = performance.now() + (this.stats.ready ? 1.5 : 2.5);
      do { if (this.steps.next().done) { this.steps = null; break; } } while (performance.now() < end);
    }
    if (!this.group.visible) return;
    this.kit?.update(eye);
    if (this.lights) {
      // (by day only the ones that lead down are left alight, and only near enough to be seen)
      const night = ENV.night.value > 0.02; this.lights.visible = night || d < 12000; this.lights.geometry.setDrawRange(0, night ? Infinity : this.leading);
      this.u.uScale.value = viewHeight / (2 * Math.tan(camera.fov * Math.PI / 360));
    }
    if (by < 200 && this.o.physics) this.solidsBy(bodies);
  }

  private async load(): Promise<void> {
    try {
      const r = await fetchRetry(`${this.o.base ?? import.meta.env.BASE_URL}assets/real/airfield.bin`);
      const cells = decodeField(await r.arrayBuffer());
      this.steps = this.build(cells);
    } catch (e) { console.warn("the airfield couldn't be loaded", e); this.asked = false; }
  }

  private *build(cells: FieldCell[]): Generator<void, void, unknown> {
    const cols = Object.fromEntries(Object.entries(COLOUR).map(([k, c]) => { const v = new THREE.Color(c); return [k, [v.r, v.g, v.b].map(q => Math.round(q * 255))]; }));
    const mat = material();
    for (const c of cells) {
      const n = c.x.length, pos = new Float32Array(n * 3), col = new Uint8Array(n * 3), nor = new Int8Array(n * 3), af = new Int16Array(n * 2), ox = c.i * TILE, oz = c.j * TILE;
      for (let k = 0; k < n; k++) {
        const x = c.x[k]! / 50, z = c.z[k]! / 50, kind = c.kind[k]!;
        pos[k * 3] = x; pos[k * 3 + 1] = this.o.heightAt(x + ox, z + oz) + (kind > 7 ? PAINT : LIFT); pos[k * 3 + 2] = z;
        nor[k * 3 + 1] = 127;
        const q = cols[kind]!;
        col[k * 3] = q[0]!; col[k * 3 + 1] = q[1]!; col[k * 3 + 2] = q[2]!;
        af[k * 2] = c.along[k]!; af[k * 2 + 1] = c.across[k]!;
      }
      const attr: [string, THREE.BufferAttribute][] = [["position", new THREE.BufferAttribute(pos, 3)], ["normal", new THREE.BufferAttribute(nor, 3, true)], ["color", new THREE.BufferAttribute(col, 3, true)], ["aAf", new THREE.BufferAttribute(af, 2)], ["aKind", new THREE.BufferAttribute(c.kind, 1)]];
      for (const paint of [false, true]) {
        const index = paint ? c.index.subarray(c.pave) : c.index.subarray(0, c.pave);
        if (!index.length) continue;
        const g = new THREE.BufferGeometry();
        for (const [name, a] of attr) g.setAttribute(name, a);
        g.setIndex(new THREE.BufferAttribute(index, 1));
        g.computeBoundingSphere();
        const m = new THREE.Mesh(g, mat);
        m.name = paint ? "airfield: paint" : "airfield: pavement";
        m.position.set(ox, 0, oz);
        m.updateMatrixWorld();
        m.matrixAutoUpdate = false;
        m.receiveShadow = true;
        // (after the ground and the streets; the paint after what it's on)
        m.renderOrder = paint ? 1.6 : 1.5;
        this.group.add(m);
        this.stats.triangles += index.length / 3;
      }
      this.stats.cells++;
      yield;
    }
    this.stats.ready = true;
    this.lightPoints();
    yield;
    yield* this.furniture();
  }

  /** how many of them burn by day: the first ones */
  private leading = 0;
  /** every light of the field's, in one draw */
  private lightPoints(): void {
    const pos: number[] = [], col: number[] = [], aim: number[] = [], day: number[] = [], leads = (k: string) => (k === "papi" || k === "approach" || k === "threshold" ? 1 : 0);
    // (a slope's lamps look the way the threshold by them does)
    const gate = AIRFIELD.lights.threshold ?? [], facing = (x: number, z: number): number => { let d = Infinity, a = 0; for (let k = 0; k + 4 <= gate.length; k += 4) { const q = Math.hypot(gate[k]! - x, gate[k + 1]! - z); if (q < d) { d = q; a = Math.atan2(gate[k + 2]!, gate[k + 3]!); } } return a; };
    for (const [kind, flat] of Object.entries(AIRFIELD.lights).sort((a, b) => leads(b[0]) - leads(a[0]))) {
      const st = STEP[kind] ?? 2, c = LIGHT_COL[kind] ?? [1, 1, 1];
      for (let k = 0; k + st <= flat.length; k += st) {
        const x = flat[k]!, z = flat[k + 1]!;
        pos.push(x, this.o.heightAt(x, z) + (kind === "centre" || kind === "touch" ? 0.06 : kind === "approach" ? 0.9 : kind === "papi" ? 0.7 : 0.4), z);
        col.push(c[0], c[1], c[2]); day.push(leads(kind));
        if (kind === "threshold") aim.push(flat[k + 2]!, 0, flat[k + 3]!); else if (kind === "papi") aim.push(flat[k + 2]!, 1, facing(x, z)); else aim.push(0, 0, 0);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aCol", new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute("aAim", new THREE.Float32BufferAttribute(aim, 3));
    g.setAttribute("aDay", new THREE.Float32BufferAttribute(day, 1)); this.leading = day.reduce((a, b) => a + b, 0);
    const m = new THREE.ShaderMaterial({ vertexShader: LIGHT_VERT, fragmentShader: LIGHT_FRAG, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]), fog: true, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, toneMapped: false });
    Object.assign(m.uniforms, this.u);
    this.lights = new THREE.Points(g, m);
    this.lights.name = "airfield: lights";
    this.lights.renderOrder = 4;
    this.lights.raycast = () => {};
    this.group.add(this.lights);
    this.stats.lights = pos.length / 3;
  }

  /** the lamps' bodies, the signs, the masts, the windsocks and the fence */
  private *furniture(): Generator<void, void, unknown> {
    const h = (x: number, z: number) => this.o.heightAt(x, z);
    const kit = new Kit("airfield furniture", s => {
      const key = `${Math.floor(s.x / 64)},${Math.floor(s.z / 64)}`;
      (this.solids.get(key) ?? this.solids.set(key, []).get(key)!).push(s);
      this.stats.solids++;
    }, 320, [-500, 16600]);
    let n = 0;
    // ---- the lamps ----
    for (const [kind, flat] of Object.entries(AIRFIELD.lights)) {
      const st = STEP[kind] ?? 2;
      if (kind === "centre" || kind === "touch") continue;
      for (let k = 0; k + st <= flat.length; k += st) {
        const x = flat[k]!, z = flat[k + 1]!;
        kit.place(x, h(x, z), z, 0, () => {
          kit.lod(2);
          if (kind === "papi") { kit.box(0, 0.3, 0, 1.1, 0.5, 1.1, "#d8602a"); return; }
          const top = kind === "approach" ? 0.85 : 0.34;
          kit.box(0, 0, 0, 0.07, top, 0.07, kind === "approach" ? "#d8602a" : "#d9a521");
          kit.box(0, top, 0, 0.17, 0.13, 0.17, kind === "taxi" ? "#2f55d8" : "#e9e6da");
        });
        if (++n % 60 === 0) yield;
      }
    }
    // ---- at each holding position, the red sign both sides ----
    for (const [x, z, dx, dz, ref] of AIRFIELD.holds) {
      const names = AIRFIELD.runways.find(r => r.names.join("/") === ref)?.names ?? [ref];
      for (const sd of [-1, 1]) {
        const px = x - dz * 24 * sd, pz = z + dx * 24 * sd;
        kit.place(px, h(px, pz), pz, Math.atan2(-dx, -dz), () => {
          kit.lod(1);
          kit.box(0, 0, 0, 3.4, 0.3, 0.5, "#8d8f90");
          kit.sign(0, 0.32, 0.1, 3.2, 1.05, { en: names.join("-"), style: "plate", bg: "#c4231d", fg: "#ffffff" }, { night: 0.8, thick: 0.25 });
          kit.solid(0, 0, 3.4, 0.5, 0, 1.4);
        });
      }
    }
    yield;
    // ---- the floodlight masts ----
    const lamps: number[] = [], M = AIRFIELD.masts;
    for (let k = 0; k + 1 < M.length; k += 2) {
      const x = M[k]!, z = M[k + 1]!, y = h(x, z);
      kit.place(x, y, z, 0, () => {
        kit.cyl(0, 0, 0, 0.85, 0.5, "#b7b3aa", { seg: 8 });
        kit.cyl(0, 0.5, 0, 0.32, 25, "#a9adaf", { seg: 6, top: 0.16 });
        kit.box(0, 25, 0, 2.6, 0.18, 2.6, "#8f9496");
        kit.lod(1);
        for (let a = 0; a < 4; a++) for (const u of [-0.8, 0, 0.8]) kit.place(Math.sin(a * Math.PI / 2) * 1.35, 25.3, Math.cos(a * Math.PI / 2) * 1.35, a * Math.PI / 2, () => {
          kit.box(u, 0, 0, 0.6, 0.45, 0.3, "#5d6264");
          kit.quad([u - 0.25, 0.04, 0.16], [u + 0.25, 0.04, 0.16], [u + 0.25, 0.4, 0.16], [u - 0.25, 0.4, 0.16], "#fff3da", { night: 1 });
        });
        kit.solid(0, 0, 1.2, 1.2, 0, 25);
        kit.lod(0);
        kit.beacon(0, 26, 0, 1.6);
      });
      lamps.push(x, y + 25.4, z);
      if (++n % 8 === 0) yield;
    }
    this.o.lamps?.addGroup("airfield", lamps, (a, b) => h(a, b), "mast");
    // (the light they throw out over the big aprons' middles; no lamp hangs there)
    const aimed: number[] = [], A = AIRFIELD.aimed; for (let k = 0; k + 1 < A.length; k += 2) aimed.push(A[k]!, h(A[k]!, A[k + 1]!) + 17, A[k + 1]!);
    this.o.lamps?.addGroup("airfield floodlit", aimed, (a, b) => h(a, b), "mast", false);
    // ---- a windsock by each runway's end ----
    for (const r of AIRFIELD.runways) for (const e of [0, 1]) {
      const dx = (r.b[0]! - r.a[0]!) / r.length, dz = (r.b[1]! - r.a[1]!) / r.length, s = e ? r.length - 330 : 330, u = (e ? 1 : -1) * (r.width / 2 + 52);
      const x = r.a[0]! + dx * s - dz * u, z = r.a[1]! + dz * s + dx * u;
      kit.place(x, h(x, z), z, 2.3, () => {
        kit.cyl(0, 0, 0, 0.09, 7.4, "#e9e6da", { seg: 6 });
        for (let q = 0; q < 5; q++) kit.cyl(0, 7 - q * 0.09, 0.1 + q * 0.72, 0.46 - q * 0.055, 0.72, q % 2 ? "#f2efe6" : "#e2641c", { seg: 8, top: 0.405 - q * 0.055, axis: "z", caps: false });
        kit.solid(0, 0, 0.3, 0.3, 0, 7);
      });
    }
    // ---- the fence: a low kerb, posts, the mesh, three strands of barbed wire ----
    for (const line of AIRFIELD.fence) {
      const f = line;
      let left = 0;
      for (let k = 0; k + 3 < f.length; k += 2) {
        const ax = f[k]!, az = f[k + 1]!, bx = f[k + 2]!, bz = f[k + 3]!, L = Math.hypot(bx - ax, bz - az), q = Math.max(1, Math.ceil(L / 24));
        if (L < 0.3) continue;
        for (let s = 0; s < q; s++) {
          const x0 = ax + (bx - ax) * s / q, z0 = az + (bz - az) * s / q, x1 = ax + (bx - ax) * (s + 1) / q, z1 = az + (bz - az) * (s + 1) / q, len = L / q;
          this.span(kit, x0, z0, x1, z1, len, left);
          left += len;
          if (++n % 12 === 0) yield;
        }
      }
    }
    // ---- the shades over the car parks: a low curved roof, a post every 5.5 m along its back ----
    for (let q = 0, S = AIRFIELD.shades; q + 3 < S.length; q += 4) {
      const x = S[q]!, z = S[q + 1]!, len = S[q + 2]!, g = Math.min(h(x, z)), col = (q / 4) % 5 === 0 ? "#b7c6c9" : "#e7e2d4";
      kit.place(x, g, z, S[q + 3]!, () => {
        // (its open side's +z)
        const at: [number, number][] = [[-2.5, 2.35], [-0.6, 2.95], [2.6, 2.7]];
        for (let a = 0; a < 2; a++) { const [z0, y0] = at[a]!, [z1, y1] = at[a + 1]!; kit.quad([-len / 2, y1, z1], [len / 2, y1, z1], [len / 2, y0, z0], [-len / 2, y0, z0], col, { both: true }); }
        kit.lod(1);
        for (let u = -len / 2 + 0.3; u < len / 2; u += 5.4) { kit.box(u, -0.3, -2.4, 0.14, 2.7, 0.14, "#c9c5b8"); kit.beam(u, 2.3, -2.4, u, 2.62, 2.5, 0.09, "#c9c5b8"); }
        kit.solid(0, -2.4, len, 0.16, 0, 2.3);
      });
      if (++n % 10 === 0) yield;
    }
    // (each gate's posts and its arm, up)
    for (const [x, z, dx, dz, w] of AIRFIELD.gates as [number, number, number, number, number][]) kit.place(x, h(x, z), z, Math.atan2(dx, dz), () => {
      for (const sd of [-1, 1]) { kit.box(sd * w / 2, -0.3, 0, 0.45, 3.1, 0.45, "#d8d2c2"); kit.solid(sd * w / 2, 0, 0.45, 0.45, -0.3, 2.8); }
      kit.lod(1);
      kit.box(-w / 2 + 0.6, 0, 0, 0.35, 1.05, 0.35, "#d9a521");
      for (let q = 0; q < 6; q++) kit.box(-w / 2 + 0.6, 1 + q * 0.7, 0.24, 0.12, 0.7, 0.06, q % 2 ? "#f2efe6" : "#c4231d");
    });
    yield;
    const g = kit.build();
    this.kit = kit;
    this.group.add(g);
    g.traverse(m => { if ((m as THREE.Mesh).isMesh) m.castShadow = m.castShadow && !this.o.mobile; });
  }

  private span(kit: Kit, ax: number, az: number, bx: number, bz: number, L: number, from: number): void {
    const ya = this.near(ax, az), yb = this.near(bx, bz), ux = (bx - ax) / L, uz = (bz - az) / L, H = 2.6;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, my = Math.min(ya, yb);
    kit.place(mx, my, mz, 0, () => {
      const P = (s: number, y: number): [number, number, number] => [ux * (s - L / 2), (ya + (yb - ya) * s / L) - my + y, uz * (s - L / 2)];
      kit.lod(1);
      kit.beam(...P(0, 0.05), ...P(L, 0.05), 0.24, "#b7b1a3", { tall: 0.5 });
      kit.beam(...P(0, H), ...P(L, H), 0.06, "#8d9396");
      kit.beam(...P(0, H * 0.5), ...P(L, H * 0.5), 0.04, "#8d9396");
      for (let s = (4 - from % 4) % 4; s < L; s += 4) kit.beam(...P(s, 0), ...P(s, H + 0.5), 0.08, "#9aa0a2");
      kit.lod(2);
      for (const y of [H + 0.16, H + 0.32, H + 0.48]) kit.beam(...P(0, y), ...P(L, y), 0.015, "#777d80");
      // (the mesh: upright wires, close enough together to read as chain-link)
      for (let s = 0.4; s < L; s += 0.4) kit.beam(...P(s, 0.3), ...P(s, H), 0.012, "#9aa0a2");
      for (let y = 0.6; y < H; y += 0.4) kit.beam(...P(0, y), ...P(L, y), 0.012, "#9aa0a2");
      kit.solid(0, 0, 0.16, L, -0.4, H + Math.abs(yb - ya), Math.atan2(ux, uz));
    });
  }
  private near(x: number, z: number): number { return this.o.heightAt(x, z); }

  /** the fence's and the masts' boxes in the physics, by what moves */
  private solidsBy(bodies: readonly { x: number; z: number }[]): void {
    const want = new Set<string>();
    for (const b of bodies) { const i = Math.floor(b.x / 64), j = Math.floor(b.z / 64); for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) want.add(`${i + a},${j + c}`); }
    for (const [key, body] of this.bodies) if (!want.has(key)) { this.o.physics!.remove(body as never); this.bodies.delete(key); }
    for (const key of want) {
      const s = this.solids.get(key);
      if (!s || this.bodies.has(key)) continue;
      this.bodies.set(key, this.o.physics!.addBoxes(s.map(b => ({ size: { x: b.w, y: b.y1 - b.y0, z: b.d }, pos: { x: b.x, y: (b.y0 + b.y1) / 2, z: b.z }, yaw: b.yaw }))));
      return;
    }
  }
}

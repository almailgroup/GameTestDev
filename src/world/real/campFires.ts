import * as THREE from "three";
import { ENV } from "../env/shared";
import type { NightLights } from "../env/NightLights";
import { campOf } from "./camps";
import { LAMPS, TENTS } from "../env/lampMap";
import { bulbsOf, hearthOf, lampBy, tentAt, type CampPlan, type Tent } from "../kit/lib/camp/plan";
import { sitePoint, type Site } from "./sites";

/**
 * The camps' fires, burning: the flames, the sparks that fly up off them and the smoke going away on the wind, for the few
 * fires nearest you, all in one draw of a hundred-odd small sheets worked out on the graphics card (nothing's sent to it but
 * where the fires are and how high they burn). What a fire lights is lit by the room lamp's own light (NightLights.lend),
 * which every material reads already: the faces round it, flickering with it. In a tent, that's the tent's lamp.
 *
 * They're lit at dusk and let die after midnight; wood put on one (`feed`) makes it leap up, whatever the hour.
 */
const MOST = 5, FLAMES = 3, SPARKS = 12, PUFFS = 9;
/** how far off the bulbs are seen to glow, m (fading over the last third) */
const BULBS_SEEN = 1500;
/** how brightly a lit tent's lamps light whatever's in it, at night, all round (lampMap.ts); and its coals */
const TENT_LIGHT = 1.15, COALS = 0.55;
/** how far off a fire's still drawn, m */
const SEEN = 420;
/** how high they burn through the day (as the sound of them goes: engine/audio/mix.ts `fire`) */
const HOURS: readonly (readonly [number, number])[] = [[0, 0.8], [2, 0.55], [3.5, 0.3], [6, 0.16], [9, 0.1], [15, 0.1], [16.5, 0.5], [18, 0.9], [20, 1], [24, 0.8]];
export function burnAt(hour: number): number {
  const h = ((hour % 24) + 24) % 24, i = Math.max(1, HOURS.findIndex(q => q[0] >= h)), [a, x] = HOURS[i - 1]!, [b, y] = HOURS[i]!;
  return x + (y - x) * ((h - a) / (b - a));
}
/** wood on it: how much higher it burns `s` seconds after, up in a few and down over five minutes */
export const fedBy = (s: number): number => s < 0 ? 0 : 0.75 * Math.min(1, s / 4) * Math.max(0, 1 - s / 300);

export interface CampFire { site: Site; plan: CampPlan; x: number; y: number; z: number; /** as big as this, 1 a family's */ size: number; /** the hearth's top above the ground, m */ foot: number; /** when wood was put on it (seconds of `now`; −1e9: not since) */ fed: number; burn: number }

const VERT = /* glsl */ `
attribute vec4 aWhat;
uniform vec4 uFire[${MOST}], uHow[${MOST}];
uniform vec2 uWind;
uniform float uTime;
varying vec2 vAt;
varying vec4 vHow;
flat varying float vKind;
float hash(float n) { return fract(sin(n * 91.345) * 47453.5); }
void main() {
  int f = int(aWhat.x + 0.5);
  vec4 fire = uFire[f], how = uHow[f];
  float burn = how.x, size = how.y, seed = aWhat.z + how.z;
  vKind = aWhat.y; vAt = position.xy; vHow = vec4(burn, seed, 0.0, 0.0);
  vec3 to = cameraPosition - fire.xyz, right = normalize(vec3(to.z, 0.0, -to.x) + vec3(1e-4, 0.0, 0.0)), p = fire.xyz;
  float t = uTime + how.z * 17.0;
  if (burn <= 0.01) { gl_Position = vec4(9.0, 9.0, 9.0, 1.0); return; }
  if (vKind < 0.5) {
    // a sheet of flame, stood up and turned to you; one behind another
    float k = aWhat.w - 1.0, high = size * (0.30 + 0.95 * burn) * (1.0 - 0.16 * abs(k)) * (0.94 + 0.06 * sin(t * 7.3 + seed * 9.0)), up = position.y * 0.5 + 0.5;
    vec3 away = normalize(vec3(to.x, 0.0, to.z) + vec3(1e-4, 0.0, 0.0));
    p += right * (position.x * size * (0.34 + 0.26 * min(burn, 1.2)) + k * 0.13 * size) - away * k * 0.13 * size + vec3(0.0, up * high - 0.03, 0.0);
    p.xz += uWind * up * up * 0.05 * high;
    vHow.z = up;
  } else if (vKind < 1.5) {
    // a spark: up, round and about, and out
    float life = 1.1 + 1.6 * hash(seed + 3.0), n = t / life + hash(seed), age = fract(n), one = hash(floor(n) + seed * 7.0), turn = one * 6.283 + age * 5.0;
    float keep = step(hash(floor(n) * 1.7 + seed), 0.15 + 0.75 * burn);
    float h = age * (1.0 + 2.4 * one) * (0.6 + 0.7 * burn);
    p += vec3(sin(turn) * (0.1 + age * 0.34), 0.25 * size + h, cos(turn * 1.1) * (0.1 + age * 0.34));
    p.xz += uWind * age * age * 0.4;
    float s = (0.006 + 0.007 * one) * (1.0 + 0.0016 * dot(to, to) / 9.0);
    p += right * position.x * min(s, 0.03) + vec3(0.0, position.y * min(s, 0.03) * 1.9, 0.0);
    vHow.z = keep * (1.0 - age) * smoothstep(0.0, 0.08, age);
  } else if (vKind < 2.5) {
    // smoke: a ball of it that rises, spreads and goes off downwind
    float n = t / 7.5 + aWhat.w / ${PUFFS}.0, age = fract(n), one = hash(floor(n) + seed * 3.0), r = (0.16 + 1.25 * pow(age, 0.75)) * (0.7 + 0.5 * size);
    p += vec3((one - 0.5) * 0.5 * age, 0.35 + size * 0.55 * burn + 4.6 * pow(age, 0.8), (hash(one * 9.0) - 0.5) * 0.5 * age);
    p.xz += uWind * (0.35 + 1.5 * age) * age * 1.5;
    vec3 look = normalize(cameraPosition - p), side = normalize(vec3(look.z, 0.0, -look.x) + vec3(1e-4, 0.0, 0.0)), over = cross(look, side);
    float a = (one - 0.5) * 3.0 + age * (one - 0.5) * 2.0;
    p += (side * (position.x * cos(a) - position.y * sin(a)) + over * (position.x * sin(a) + position.y * cos(a))) * r;
    // (none right in your eyes)
    vHow.z = smoothstep(0.0, 0.1, age) * pow(1.0 - age, 1.4) * smoothstep(0.5, 2.6, distance(cameraPosition, p)); vHow.w = age;
  } else {
    // the air lit round it
    p.y += 0.45 * size;
    vec3 look = normalize(cameraPosition - p), over = cross(look, right);
    p += (right * position.x + over * position.y) * size * (1.5 + 0.9 * burn);
    vHow.z = 1.0;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FRAG = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uSun, uSky;
uniform float uTime, uNight;
varying vec2 vAt;
varying vec4 vHow;
flat varying float vKind;
void main() {
  vec4 c = vec4(0.0);
  if (vKind < 0.5) {
    float y = vHow.z, t = uTime * 0.62, s = vHow.y;
    vec2 slow = texture2D(uNoise, vec2(vAt.x * 0.16 + s, y * 0.30 - t * 0.55)).rg, fast = texture2D(uNoise, vec2(vAt.x * 0.34 + s * 1.7, y * 0.55 - t * 1.05)).gr;
    // it leans about more the higher it is, and is torn into tongues
    float x = vAt.x + (slow.x - 0.5) * 1.5 * y + (fast.x - 0.5) * 0.5 * y, wide = 0.74 * sqrt(clamp(y * 9.0 + 0.25, 0.0, 1.0)) * pow(max(0.0, 1.0 - y), 0.72);
    float in1 = 1.0 - abs(x) / max(wide, 0.02), torn = fast.y * 0.75 + slow.y * 0.55 - 0.52;
    float heat = in1 * 0.95 + torn * (0.5 + 1.7 * y) - y * 0.42;
    // its foot is among the logs, not on a line
    heat *= smoothstep(0.0, 0.10, y + (slow.x - 0.4) * 0.1);
    float a = smoothstep(0.02, 0.34, heat) * smoothstep(1.0, 0.86, abs(vAt.x));
    if (a < 0.004) discard;
    vec3 col = mix(vec3(0.75, 0.085, 0.008), vec3(1.0, 0.30, 0.035), smoothstep(0.04, 0.34, heat));
    col = mix(col, vec3(1.0, 0.60, 0.16), smoothstep(0.3, 0.72, heat));
    col = mix(col, vec3(1.0, 0.86, 0.50), smoothstep(0.78, 1.25, heat));
    c = vec4(col * a * mix(0.74, 0.62, uNight), a * 0.5);
  } else if (vKind < 1.5) {
    float d = length(vAt), a = vHow.z * (1.0 - smoothstep(0.35, 1.0, d));
    if (a < 0.01) discard;
    c = vec4(mix(vec3(1.0, 0.20, 0.03), vec3(1.0, 0.62, 0.22), vHow.z) * a * 1.7, 0.0);
  } else if (vKind < 2.5) {
    float d = length(vAt);
    if (d > 1.0) discard;
    float n = texture2D(uNoise, vAt * 0.2 + vec2(vHow.y * 3.1 + vHow.w * 0.1, vHow.w * 0.35)).r * 0.65 + texture2D(uNoise, vAt * 0.47 + vec2(vHow.w * 0.2, vHow.y)).g * 0.35;
    float a = smoothstep(1.0, 0.1, d) * smoothstep(0.26, 0.74, n + 0.2 * (1.0 - d)) * vHow.z * (0.10 + 0.12 * min(vHow.x, 1.2));
    if (a < 0.003) discard;
    vec3 light = uSun * 0.5 + uSky * 0.62 + vec3(1.0, 0.36, 0.09) * 0.34 * uNight * min(vHow.x, 1.2) * pow(1.0 - vHow.w, 5.0);
    c = vec4(vec3(0.78, 0.77, 0.76) * light * a, a);
  } else {
    float d = length(vAt), a = pow(max(0.0, 1.0 - d), 2.6) * (0.03 + 0.09 * uNight) * min(vHow.x, 1.2);
    if (a < 0.002) discard;
    c = vec4(vec3(1.0, 0.42, 0.12) * a, 0.0);
  }
  gl_FragColor = c;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** a bulb's glow: the same for every one of them, about half a metre across; far off a point of light, fainter the further */
const BULB_VERT = /* glsl */ `
uniform float uScale;
varying float vK;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  float off = length(mvPosition.xyz), s = 0.56 * uScale / max(-mvPosition.z, 0.1);
  // (drawn a little nearer than the bulb, or the bulb hides it)
  mvPosition.xyz *= max(off - 0.2, 0.05) / max(off, 0.05);
  gl_Position = off < ${BULBS_SEEN.toFixed(1)} && position.y > -9000.0 ? projectionMatrix * mvPosition : vec4(2.0, 2.0, 2.0, 1.0);
  // (never smaller than its few dots can show: as much light in all as it had, down to a tenth)
  vK = clamp(s * s / 9.0, 0.10, 1.0) * (1.0 - smoothstep(${(BULBS_SEEN * 0.66).toFixed(1)}, ${BULBS_SEEN.toFixed(1)}, off));
  gl_PointSize = clamp(s, 3.0, 96.0);
  #include <fog_vertex>
}`;
const BULB_FRAG = /* glsl */ `
uniform float uNight;
varying float vK;
#include <fog_pars_fragment>
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float a = 0.62 * exp(-r2 * 5.0) * (1.0 - r2) + 0.5 * exp(-r2 * 60.0);
  #ifdef USE_FOG
  a *= 1.0 - 0.85 * fogAmount();
  #endif
  gl_FragColor = vec4(vec3(1.0, 0.62, 0.30) * (a * vK * uNight), 1.0);
}`;

/** soft noise that repeats, two of it: three sizes of lumps in each */
function noise(n = 128): THREE.DataTexture {
  const out = new Uint8Array(n * n * 2), fade = (t: number) => t * t * (3 - 2 * t);
  for (let c = 0; c < 2; c++) {
    const sum = new Float32Array(n * n);
    [[8, 0.55], [16, 0.28], [32, 0.17]].forEach(([m, k], o) => {
      const at = (i: number, j: number) => { const h = Math.sin((((i % m!) + m!) % m!) * 127.1 + (((j % m!) + m!) % m!) * 311.7 + c * 74.7 + o * 19.3) * 43758.5453; return h - Math.floor(h); };
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const u = x / n * m!, v = y / n * m!, i = Math.floor(u), j = Math.floor(v), a = fade(u - i), b = fade(v - j);
        sum[y * n + x]! += k! * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b);
      }
    });
    for (let i = 0; i < n * n; i++) out[i * 2 + c] = Math.max(0, Math.min(255, (sum[i]! - 0.5) * 1.5 * 255 + 128));
  }
  const t = new THREE.DataTexture(out, n, n, THREE.RGFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export class CampFires {
  readonly all: CampFire[] = [];
  readonly mesh: THREE.Mesh;
  private readonly uniforms: Record<string, THREE.IUniform>;
  private near: CampFire[] = [];
  private look = 0;
  private now = 0;
  private readonly lamp = { x: 0, y: 0, z: 0, i: 0 };
  /** every camp's bulbs' glow, in one draw */
  readonly bulbs: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly strung: { f: CampFire; from: number; n: number; y: number }[] = [];
  /** the lit tents nearest you */
  private tents: { t: Tent; f: CampFire; x: number; z: number; d: number }[] = [];

  constructor(private readonly o: { scene: THREE.Scene; lamps: NightLights; sites: readonly Site[]; ground: (s: Site) => number }) {
    for (const s of o.sites) {
      const plan = campOf(s);
      if (!plan) continue;
      const f = plan.fire, [x, z] = sitePoint(s, f.x, f.z);
      this.all.push({ site: s, plan, x, y: NaN, z, size: f.kind === "drum" ? 0.62 : Math.min(1.25, 0.35 + f.r * 0.85), foot: f.kind === "drum" ? 0.56 : f.kind === "bricks" ? 0.14 : 0.06, fed: -1e9, burn: 0 });
    }
    const what: number[] = [];
    // (what's furthest back first: the lit air, the smoke, the flames, the sparks)
    for (const [kind, n] of [[3, 1], [2, PUFFS], [0, FLAMES], [1, SPARKS]] as const) for (let f = 0; f < MOST; f++) for (let i = 0; i < n; i++) what.push(f, kind, (i * 0.377 + kind * 0.13) % 1 + i * 0.05, i);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setAttribute("aWhat", new THREE.InstancedBufferAttribute(new Float32Array(what), 4));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = what.length / 4;
    const four = () => Array.from({ length: MOST }, () => new THREE.Vector4());
    this.uniforms = { uFire: { value: four() }, uHow: { value: four() }, uWind: { value: new THREE.Vector2() }, uTime: { value: 0 }, uNight: ENV.night, uSun: ENV.lightCol, uSky: ENV.lightSky, uNoise: { value: null } };
    const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = "camp fires";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.mesh.visible = false;
    o.scene.add(this.mesh);
    // the bulbs (their camp's ground is known once you've come near it: till then they aren't drawn)
    const at: number[] = [];
    for (const f of this.all) { const l = bulbsOf(f.plan); this.strung.push({ f, from: at.length / 3, n: l.length, y: NaN }); for (const [x, , z] of l) { const [a, b] = sitePoint(f.site, x, z); at.push(a, -1e4, b); } }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(at), 3));
    this.bulbs = new THREE.Points(bg, new THREE.ShaderMaterial({ vertexShader: BULB_VERT, fragmentShader: BULB_FRAG, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uNight: ENV.night, uScale: { value: 500 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: true }));
    this.bulbs.name = "camp bulbs"; this.bulbs.frustumCulled = false; this.bulbs.renderOrder = 3; this.bulbs.visible = false; this.bulbs.raycast = () => {};
    const size = new THREE.Vector2();
    this.bulbs.onBeforeRender = (r, _s, cam) => { this.bulbs.material.uniforms.uScale!.value = (r.getRenderTarget()?.height ?? r.getDrawingBufferSize(size).y) / 2 * cam.projectionMatrix.elements[5]!; };
    o.scene.add(this.bulbs);
  }

  /** The bulbs of the camps within sight, each at its own height once its ground's known; and which tents are lit round you. */
  private string(you: { x: number; z: number }): void {
    const pos = this.bulbs.geometry.getAttribute("position") as THREE.BufferAttribute;
    let any = false;
    for (const s of this.strung) {
      if (Math.hypot(s.f.x - you.x, s.f.z - you.z) > BULBS_SEEN) continue;
      any = true;
      const y = this.o.ground(s.f.site);
      if (Math.abs(y - s.y) < 0.02) continue;
      s.y = y;
      bulbsOf(s.f.plan).forEach((b, i) => pos.setY(s.from + i, y + b[1]));
      pos.addUpdateRange(s.from * 3, s.n * 3); pos.needsUpdate = true;
    }
    this.bulbs.visible = any && ENV.night.value > 0.02;
    this.tents = [];
    for (const f of this.near) if (Math.hypot(f.x - you.x, f.z - you.z) < 90) for (const t of f.plan.tents) if (t.lit) { const [x, z] = sitePoint(f.site, t.x, t.z); this.tents.push({ t, f, x, z, d: Math.max(0, Math.hypot(x - you.x, z - you.z) - t.w / 2) }); }
    this.tents.sort((a, b) => a.d - b.d);
  }
  /** what's in the lit tents nearest you is lit by them, not only their cloth */
  private light(): void {
    const night = ENV.night.value, k = TENT_LIGHT * (0.1 + 0.9 * night), C = LAMPS.uTentCoals.value;
    C.w = 0;
    for (let i = 0; i < TENTS; i++) {
      const A = LAMPS.uTentAt.value[i]!, B = LAMPS.uTentIn.value[i]!, q = this.tents[i];
      if (!q) { B.w = 0; continue; }
      const yaw = q.f.site.yaw + q.t.yaw;
      A.set(q.x, q.z, Math.cos(yaw), Math.sin(yaw)); B.set(q.t.w / 2 + (q.t.kind === "hair" ? 0.1 : 0), q.t.d / 2, q.f.y, k);
      if (C.w || q.t.heat !== "coals") continue;
      const [u, v] = hearthOf(q.t);
      C.set(q.x + u * A.z + v * A.w, q.f.y + 0.4, q.z - u * A.w + v * A.z, COALS * (0.3 + 0.7 * night) * (0.92 + 0.08 * Math.sin(this.now * 2.3) * Math.sin(this.now * 0.9 + 1)));
    }
  }

  /** wood on it */
  feed(f: CampFire): void { f.fed = this.now; }
  fedFor(f: CampFire): number { return this.now - f.fed; }
  /** the nearest within `r` m of (x, z) */
  at(x: number, z: number, r: number): CampFire | null {
    let best: CampFire | null = null, d = r;
    for (const f of this.near) { const q = Math.hypot(f.x - x, f.z - z); if (q < d) { d = q; best = f; } }
    return best;
  }

  /** Once a frame, after the rooms have lent their lamps and before the lamps are drawn. `wind`: m/s. */
  update(dt: number, you: { x: number; y: number; z: number }, hour: number, windX: number, windZ: number): void {
    this.now += dt;
    if (--this.look <= 0) {
      this.look = 20;
      this.near = this.all.filter(f => Math.hypot(f.x - you.x, f.z - you.z) < SEEN).sort((a, b) => Math.hypot(a.x - you.x, a.z - you.z) - Math.hypot(b.x - you.x, b.z - you.z)).slice(0, MOST);
      for (const f of this.near) f.y = this.o.ground(f.site);
      this.string(you);
    }
    this.mesh.visible = this.near.length > 0;
    this.light();
    if (!this.near.length) { this.lamp.i = 0; return; }
    const u = this.uniforms, F = u.uFire!.value as THREE.Vector4[], H = u.uHow!.value as THREE.Vector4[], base = burnAt(hour);
    u.uNoise!.value ??= noise();
    u.uTime!.value = this.now % 4096;
    (u.uWind!.value as THREE.Vector2).set(windX, windZ).clampLength(0.35, 3.2);
    for (let i = 0; i < MOST; i++) {
      const f = this.near[i];
      if (!f) { H[i]!.set(0, 0, 0, 0); continue; }
      const want = Math.min(1.5, base * (0.85 + 0.3 * ((f.plan.seed * 0.37) % 1)) + fedBy(this.now - f.fed));
      f.burn += (want - f.burn) * Math.min(1, f.burn === 0 ? 1 : dt * 0.8);
      F[i]!.set(f.x, f.y + f.foot, f.z, 0); H[i]!.set(f.burn, f.size, (f.plan.seed * 0.618) % 1, 0);
    }
    this.lend(you);
  }

  /** the light on what's by it: the fire's, or in a tent its lamp's (a room's own comes first) */
  private lend(you: { x: number; y: number; z: number }): void {
    const L = this.lamp, S = this.o.lamps, f = this.near[0]!, night = ENV.night.value;
    if (S.lend && S.lend !== L) { L.i = 0; return; }
    let i = 0, x = f.x, y = f.y + f.foot + 0.75 * f.size, z = f.z;
    const s = f.site, c = Math.cos(s.yaw), n = Math.sin(s.yaw), dx = you.x - s.x, dz = you.z - s.z, at = tentAt(f.plan, dx * c - dz * n, dx * n + dz * c);
    if (at >= 0) {
      const t = f.plan.tents[at]!, [a, b] = sitePoint(s, ...lampBy(t, dx * c - dz * n, dx * n + dz * c));
      if (t.lit) { x = a; z = b; y = f.y + (t.kind === "hair" ? 1.9 : 2.3); i = 3.6 * (0.12 + 0.88 * night); }
    } else if (Math.hypot(f.x - you.x, f.z - you.z) < 13) {
      const t = this.now, w = 0.86 + 0.09 * Math.sin(t * 8.7) * Math.sin(t * 3.1 + 1) + 0.07 * Math.sin(t * 17.3 + Math.sin(t * 5.1));
      i = 2.6 * f.burn * f.size * w * (0.12 + 0.88 * night);
      // (what's under it lifts and shifts a little with the flames)
      y += 0.08 * Math.sin(t * 6.1); x += 0.05 * Math.sin(t * 9.3); z += 0.05 * Math.sin(t * 7.7);
    }
    // from one to the other by way of the dark, quickly
    if (Math.hypot(L.x - x, L.z - z) > 1) { L.i *= 0.72; if (L.i < 0.08) { L.x = x; L.y = y; L.z = z; } }
    else { L.x = x; L.y = y; L.z = z; L.i += (i - L.i) * 0.3; }
    S.lend = L.i > 0.02 ? L : null;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.bulbs.removeFromParent(); this.bulbs.geometry.dispose(); this.bulbs.material.dispose();
    (this.uniforms.uNoise!.value as THREE.Texture | null)?.dispose();
  }
}

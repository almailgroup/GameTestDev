import * as THREE from "three";
import { ENV } from "../../env/shared";
import type { JetId } from "./types";

/**
 * The cloud a fighter wrings out of the air. Where the air's drawn thin over a wing that's pulling hard it cools, and the damp in it
 * comes out as mist: a sheet of it lying on the wing, thickest where the wing lifts most, torn into wisps as it leaves the back edge.
 * Off the roots, where the body's sharp edges run into the wing, the air rolls up into two ropes that go back over it and burst. And
 * close to the speed of sound it stands about the whole body as a skirt, cut off clean where the air's squeezed again behind the shock.
 *
 * It has depth: a box round the jet is marched through, lit by the sun and shaded by itself, and each point of the picture has the depth
 * the cloud has there, so the wing hides it from below and the fins stand up out of it. Not drawn at all but when there's some.
 */

/** the wing it lies on, from the models (the plane's frame, m): how high; the root and the tip, each [out, front edge, back edge]; where the ropes begin [out, up, ahead] and how strong they are; its body's middle [up, ahead], how long it is and half its span */
interface Wing { y: number; root: readonly [number, number, number]; tip: readonly [number, number, number]; rope: readonly [number, number, number]; ropes: number; body: readonly [number, number]; long: number; half: number }
const WINGS: Partial<Record<JetId, Wing>> = {
  f16: { y: 1.98, root: [0.8, 2.7, -1.72], tip: [4.6, -0.55, -1.72], rope: [0.72, 2.06, 5.0], ropes: 0.75, body: [2.0, 1.8], long: 15, half: 5 },
  f15: { y: 2.75, root: [1.5, 3.0, -3.07], tip: [6.35, -1.65, -3.2], rope: [1.55, 2.8, 4.4], ropes: 0.45, body: [2.4, 2.4], long: 19.4, half: 6.5 },
  f18: { y: 2.72, root: [1.5, 2.3, -2.45], tip: [6.45, -0.1, -2.24], rope: [0.82, 2.86, 5.9], ropes: 1, body: [2.4, 2.4], long: 18.3, half: 6.8 },
  a10: { y: 2.52, root: [1.1, 1.33, -1.44], tip: [8.6, 0.95, -1.15], rope: [1.2, 2.6, 1.3], ropes: 0, body: [2.3, 0.6], long: 16.2, half: 8.8 },
};
export const makesCloud = (id: JetId): boolean => id in WINGS;

const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep;

/**
 * How much of each there is just now, 0 … 1 (pure). `g`: how hard it's turning; `air`: how fast it goes, m/s; `damp`: 0 a dry day … 1 rain;
 * `height` over the sea, m. The slower it goes the harder the wing has to work for the same turn, and the more it wrings out.
 */
export function wrung(g: number, air: number, mach: number, height: number, damp: number, out: { wings: number; ropes: number; cone: number }): { wings: number; ropes: number; cone: number } {
  // (the sea's always near, and the air low down is never quite dry; high up there's no damp left to come out)
  const thick = (0.62 + 0.38 * damp) * (1 - smooth(height, 4500, 9000)), work = air < 70 ? 0 : Math.abs(g) * clamp(230 / air, 0.8, 1.3), turn = clamp((work - 1.9) / 2.8, 0, 1);
  out.wings = turn ** 0.6 * thick; out.ropes = clamp((work - 1.5) / 1.7, 0, 1) ** 0.8 * thick;
  // (it comes up well before the speed of sound, stands thickest right by it, and is gone soon after)
  out.cone = (mach < 1 ? smooth(mach, 0.885, 0.975) : 1 - smooth(mach, 1.01, 1.06)) * (0.5 + 0.5 * damp) * (1 - smooth(height, 3000, 7500));
  return out;
}

const VERT = /* glsl */ `
uniform vec3 uLow, uHigh;
varying vec3 vAt, vEye;
#include <fog_pars_vertex>
void main() {
  vAt = mix(uLow, uHigh, position + 0.5);
  vEye = (cameraPosition - modelMatrix[3].xyz) * mat3(modelMatrix);
  vec4 mvPosition = modelViewMatrix * vec4(vAt, 1.0); gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAG = /* glsl */ `
precision highp float;
uniform vec3 uLow, uHigh, uSun, uSky, uDir, uRoot, uTip, uRope, uHow;
uniform vec4 uBody;
uniform float uWingY, uTime, uSeed;
uniform mat4 modelViewMatrix, projectionMatrix;
varying vec3 vAt, vEye;
#include <common>
#include <fog_pars_fragment>
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
/** how thick it is at a point of the plane's own frame */
float cloud(vec3 p) {
  float d = 0.0, ax = abs(p.x), side = p.x < 0.0 ? 31.0 : 0.0, back = uTime * 27.0;
  // ---- lying on the wings
  if (uHow.x > 0.005) {
    float u = (ax - uRoot.x) / (uTip.x - uRoot.x), front = mix(uRoot.y, uTip.y, u), rear = mix(uRoot.z, uTip.z, u), v = (front - p.z) / (front - rear), h = p.y - uWingY;
    if (u > -0.35 && u < 1.02 && v > 0.0 && v < 2.0 && h > -0.1) {
      // (the harder it pulls the nearer the front it begins, the higher it stands and the further behind it's drawn out)
      float w = uHow.x, high = (0.22 + 0.95 * w) * (1.0 - 0.6 * max(u, 0.0)) * smoothstep(0.0, 0.55, v) * (1.0 - 0.25 * smoothstep(1.0, 1.9, v)), from = mix(0.36, 0.03, w), end = 1.05 + 0.85 * w * (1.0 - 0.45 * max(u, 0.0));
      float n = noise(vec3(p.x * 1.5 + side + uSeed, h * 2.3, p.z * 0.62 + back * 0.62)) * 0.62 + noise(vec3(p.x * 4.1 + side, h * 5.2, p.z * 1.7 + back * 1.7)) * 0.38;
      float shape = smoothstep(high, high * 0.15, h) * smoothstep(-0.1, 0.02, h) * smoothstep(from, from + 0.28, v) * smoothstep(end, end * 0.55, v) * smoothstep(-0.35, 0.0, u) * smoothstep(1.02, 0.84, u);
      d += shape * (0.35 + 0.65 * w) * 7.0 * smoothstep(0.52 - 0.5 * w, 0.88 - 0.25 * w, n + 0.22 * shape);
    }
  }
  // ---- the ropes off the roots, winding as they go back, and bursting
  if (uHow.y > 0.005) {
    float k = (uRope.z - p.z) / (9.0 + 3.0 * uHow.y);
    if (k > 0.0 && k < 1.0) {
      float burst = smoothstep(0.5, 0.95, k), wide = 0.07 + 0.2 * sqrt(k) + 0.55 * burst;
      vec2 q = vec2(ax - (uRope.x + 0.85 * k), p.y - (uRope.y + 0.5 * k + 0.35 * k * k)); float r = length(q) / wide;
      if (r < 1.6) { float a = atan(q.y, q.x), coil = 0.5 + 0.5 * sin(a * 2.0 + p.z * 5.5 + back * 1.4), n = noise(vec3(q * 5.0 + side, p.z * 1.3 + back * 1.3));
        d += uHow.y * exp(-r * r * 2.6) * smoothstep(0.0, 0.05, k) * (1.0 - smoothstep(0.7, 1.0, k)) * mix(0.55 + 0.75 * coil, 2.0 * n * n, burst) * 8.5 * (1.0 - 0.65 * burst); }
    }
  }
  // ---- the skirt at the speed of sound: out from the body, wider and wider, to the shock
  if (uHow.z > 0.005) {
    float z0 = uBody.y + uBody.z * 0.13, z1 = uBody.y - uBody.z * 0.17, k = (z0 - p.z) / (z0 - z1);
    if (k > 0.0 && k < 1.04) {
      vec2 q = vec2(p.x, (p.y - uBody.x) * 1.12); float r = length(q), far = 0.8 + (uBody.w * 1.02 - 0.8) * pow(min(k, 1.0), 0.62), a = atan(q.y, q.x);
      float streak = noise(vec3(cos(a) * 9.0, sin(a) * 9.0, p.z * 0.5 + back * 0.4 + r * 0.7)) * 0.6 + noise(vec3(cos(a) * 24.0, sin(a) * 24.0, p.z * 1.1 + back)) * 0.4;
      // (thickest along its outer skin and by the shock; the shock itself is a clean edge)
      float skin = smoothstep(far, far * 0.86, r) * mix(0.12, 1.0, smoothstep(far * 0.3, far * 0.92, r));
      d += uHow.z * skin * smoothstep(0.0, 0.3, k) * (0.4 + 0.6 * k) * smoothstep(1.03, 0.985, k + 0.03 * (streak - 0.5)) * (0.35 + 1.1 * streak) * 1.5;
    }
  }
  return d;
}
void main() {
  vec3 dir = normalize(vAt - vEye), a = (uLow - vEye) / dir, b = (uHigh - vEye) / dir, lo = min(a, b), hi = max(a, b);
  float t0 = max(max(lo.x, lo.y), max(lo.z, 0.0)), t1 = min(hi.x, min(hi.y, hi.z)); if (t1 <= t0) discard;
  float step1 = (t1 - t0) / float(STEPS), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTime * 7.13), left = 1.0, sum = 0.0, at = 0.0, first = -1.0; vec3 col = vec3(0.0);
  float mu = dot(dir, uDir), fore = 0.75 + 0.42 / pow(1.36 - 1.2 * mu, 1.5);
  for (int i = 0; i < STEPS; i++) {
    float t = t0 + (float(i) + j) * step1; vec3 p = vEye + dir * t;
    // (inside the skirt the body itself is in the way of the far side of it)
    if (uHow.z > 0.005 && length((p.xy - vec2(0.0, uBody.x)) / vec2(1.25, 0.85)) < 1.0 && abs(p.z - uBody.y) < uBody.z * 0.45) break;
    float d = cloud(p); if (d < 0.004) continue;
    // (the sun through what's between it and here; white all through, a little blue where only the sky gets to it)
    float shade = cloud(p + uDir * 0.22) + cloud(p + uDir * 0.6) * 0.6, sun = exp(-shade * 0.34), take = 1.0 - exp(-d * step1 * 1.5), w = take * left;
    col += w * (uSun * sun * fore * 0.95 + uSky * (0.62 + 0.5 * sun)); sum += w; at += w * t; if (first < 0.0 && sum > 0.02) first = t; left *= 1.0 - take; if (left < 0.03) break;
  }
  if (sum < 0.006) discard;
  // (the skirt's near side is in front of what it goes round; the rest is where most of it is)
  float t = first > 0.0 ? mix(at / sum, first, step(0.005, uHow.z)) : at / sum;
  // (a hand's breadth nearer than it is, so what it lies on doesn't fray its edge; and without the steps' own scatter)
  t = max(t - (j - 0.5) * step1 - 0.12, t0);
  vec4 deep = projectionMatrix * modelViewMatrix * vec4(vEye + dir * t, 1.0); gl_FragDepth = clamp(0.5 + 0.5 * deep.z / deep.w, 0.0, 1.0);
  gl_FragColor = vec4(col / sum, sum * 0.96);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export class Condensation {
  readonly group = new THREE.Group();
  private readonly pool: THREE.Mesh[] = []; private n = 0;
  private readonly inv = new THREE.Quaternion(); private readonly box = new THREE.BoxGeometry(1, 1, 1);
  private readonly time = { value: 0 };
  constructor(scene: THREE.Object3D, private readonly most: number, private readonly mobile: boolean) { this.group.name = "condensation"; scene.add(this.group); }
  /** Start again, once a frame, then `add` each jet that's making some, then `done`. */
  begin(): void { this.n = 0; this.time.value = ENV.time.value % 256; }
  /** `at`: the jet's place; `turn`: how it's turned; `how`: wrung() */
  add(id: JetId, at: THREE.Vector3, turn: THREE.Quaternion, how: { wings: number; ropes: number; cone: number }, seed: number, world = turn): void {
    const w = WINGS[id]; if (!w || this.n >= this.most || (how.wings < 0.015 && how.cone < 0.015 && how.ropes * w.ropes < 0.03)) return;
    const m = this.pool[this.n] ??= this.make(), u = (m.material as THREE.ShaderMaterial).uniforms; this.n++; m.position.copy(at); m.quaternion.copy(turn); m.updateMatrix();
    const cone = how.cone > 0.015, far = w.half * 1.06, z = Math.max(w.rope[2], w.body[1] + w.long * 0.13);
    (u.uLow!.value as THREE.Vector3).set(-far, cone ? w.body[0] - w.half : w.y - 0.1, w.rope[2] - 12.2); (u.uHigh!.value as THREE.Vector3).set(far, cone ? w.body[0] + w.half : w.y + 1.75, z);
    (u.uRoot!.value as THREE.Vector3).set(...w.root); (u.uTip!.value as THREE.Vector3).set(...w.tip); (u.uRope!.value as THREE.Vector3).set(...w.rope); (u.uBody!.value as THREE.Vector4).set(w.body[0], w.body[1], w.long, w.half);
    (u.uHow!.value as THREE.Vector3).set(how.wings, how.ropes * w.ropes, how.cone); u.uWingY!.value = w.y; u.uSeed!.value = seed * 17.3;
    (u.uDir!.value as THREE.Vector3).copy(ENV.lightDir.value).applyQuaternion(this.inv.copy(world).invert());
  }
  done(): void { for (let i = 0; i < this.pool.length; i++) this.pool[i]!.visible = i < this.n; }
  private make(): THREE.Mesh {
    const V = () => ({ value: new THREE.Vector3() }), m = new THREE.Mesh(this.box, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, defines: { STEPS: this.mobile ? 16 : 34 }, transparent: true, depthWrite: false, side: THREE.BackSide, fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uLow: V(), uHigh: V(), uRoot: V(), uTip: V(), uRope: V(), uHow: V(), uDir: V(), uBody: { value: new THREE.Vector4() }, uWingY: { value: 0 }, uSeed: { value: 0 }, uTime: this.time, uSun: ENV.lightCol, uSky: ENV.lightSky } }));
    m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 6; m.castShadow = false; this.group.add(m); return m;
  }
  dispose(): void { this.group.removeFromParent(); this.box.dispose(); for (const m of this.pool) (m.material as THREE.Material).dispose(); }
}

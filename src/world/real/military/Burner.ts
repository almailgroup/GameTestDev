import * as THREE from "three";
import { ENV } from "../../env/shared";

/**
 * Afterburners: the flame behind each nozzle, as a fire that has depth. A box round it is marched through, so it's right from the side,
 * from above and from straight behind, down its middle: a sheath of blue at the nozzle, going to orange as it burns out; in it the row of
 * bright diamonds a jet's own shock waves make, closest and brightest by the nozzle; all of it streaming back and shivering. And in the
 * nozzle itself, the burning ring: dull red at full dry power, white hot with the burner lit.
 *
 * One draw for all the flames and one for all the rings. The flame's own metre is its nozzle's radius; it goes back along −z.
 */
const LONG = 17, WIDE = 1.75;
const COMMON = /* glsl */ `
attribute vec4 aFire;
varying vec3 vAt, vEye;
varying vec4 vFire;
#include <fog_pars_vertex>
void main() {
  mat4 m = modelMatrix * instanceMatrix;
  vec4 world = m * vec4(position, 1.0);
  // (turned and scaled alike all ways: its inverse is its transpose over the scale twice)
  float s2 = dot(m[0].xyz, m[0].xyz);
  vEye = (cameraPosition - m[3].xyz) * mat3(m) / s2; vAt = position; vFire = aFire;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  if (aFire.x < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  #include <fog_vertex>
}`;
const FLAME = /* glsl */ `
uniform float uTime, uNight;
varying vec3 vAt, vEye;
varying vec4 vFire;
#include <fog_pars_fragment>
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
void main() {
  vec3 dir = normalize(vAt - vEye), a = (vec3(-WIDE, -WIDE, -LONG) - vEye) / dir, b = (vec3(WIDE, WIDE, 0.0) - vEye) / dir, lo = min(a, b), hi = max(a, b);
  float t0 = max(max(lo.x, lo.y), max(lo.z, 0.0)), t1 = min(hi.x, min(hi.y, hi.z));
  if (t1 <= t0) discard;
  float power = vFire.x, len = 5.0 + 9.5 * power, seed = vFire.w, t = uTime, dt = (t1 - t0) / float(STEPS);
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + t * 7.13);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < STEPS; i++) {
    vec3 p = vEye + dir * (t0 + (float(i) + j) * dt);
    float back = -p.z, k = back / len; if (k > 1.2) continue;
    // (streaming back: the further from the nozzle, the more it's torn about)
    float shake = noise(vec3(p.xy * 1.3 + seed * 7.0, back * 0.55 - t * 34.0));
    float r = length(p.xy + (vec2(noise(vec3(back * 0.4 - t * 21.0, seed, 1.0)), noise(vec3(back * 0.4 - t * 21.0, seed, 5.0))) - 0.5) * 0.34 * k);
    float edge = 0.93 * (1.0 + 0.12 * sin(min(back, 3.0) * 1.0)) * (1.0 - 0.62 * k * k) * (0.9 + 0.2 * shake);
    float body = smoothstep(edge, edge * 0.45, r) * exp(-back * 0.17) * (1.0 - smoothstep(0.55, 1.15, k + 0.35 * (shake - 0.5)));
    // the sheath: brighter at its edge near the nozzle, where the last of the fuel meets the air
    float skin = exp(-pow((r - edge * 0.86) / 0.13, 2.0)) * exp(-back * 0.42);
    // the diamonds: a row of double cones, each a little further apart and dimmer than the last
    float n = back / (1.95 + 0.05 * back), c = abs(fract(n - 0.42) * 2.0 - 1.0), d = 1.0 - (r / (0.66 - 0.02 * back) + c * 1.05) + 0.16 * (shake - 0.5) * k * 3.0;
    float gem = smoothstep(-0.12 - 0.25 * k, 0.8, d) * exp(-back * 0.27) * smoothstep(0.35, 1.0, power) * smoothstep(0.25, 0.7, n);
    vec3 col = mix(vec3(0.34, 0.42, 1.0), vec3(1.0, 0.42, 0.13), smoothstep(0.02, 0.38, k)); col = mix(col, vec3(0.9, 0.22, 0.07), smoothstep(0.55, 1.0, k));
    sum += col * body * (0.55 + 0.5 * shake) + vec3(0.42, 0.45, 1.0) * skin * 0.55 + vec3(1.0, 0.8, 0.62) * gem * 4.6;
  }
  // (by day the sun all but drowns it; at night it lights up)
  vec3 c = sum * dt * power * (0.92 + 0.16 * noise(vec3(t * 23.0, seed * 9.0, 0.0))) * mix(0.62, 1.35, uNight);
#ifdef USE_FOG
  c *= 1.0 - fogAmount() * 0.8;
#endif
  gl_FragColor = vec4(c, 1.0);
}`;
const RING = /* glsl */ `
uniform float uTime, uNight;
varying vec3 vAt, vEye;
varying vec4 vFire;
#include <fog_pars_fragment>
void main() {
  float r = length(vAt.xy), a = atan(vAt.y, vAt.x), lit = vFire.y, dry = vFire.z;
  if (r > 1.0) discard;
  // the flame holders: three rings joined by spokes, the fire on them, and the turbine's dull glow behind
  float rings = exp(-pow((r - 0.86) / 0.07, 2.0)) + exp(-pow((r - 0.56) / 0.06, 2.0)) + exp(-pow((r - 0.27) / 0.06, 2.0));
  float spokes = pow(0.5 + 0.5 * cos(a * 12.0), 14.0) * smoothstep(0.2, 0.35, r) * 0.6, flick = 0.86 + 0.14 * sin(uTime * 61.0 + a * 5.0 + vFire.w * 20.0) * sin(uTime * 43.0 - a * 3.0);
  vec3 hot = (vec3(1.0, 0.72, 0.45) * (0.75 + rings * 1.5 + spokes) + vec3(0.35, 0.4, 1.0) * smoothstep(0.7, 1.0, r)) * lit * flick;
  vec3 warm = vec3(0.9, 0.16, 0.03) * (0.12 + 0.5 * rings + 0.3 * spokes) * dry * dry * 0.55;
  vec3 c = (hot * mix(1.1, 0.62, uNight) + warm) * (1.0 - smoothstep(0.93, 1.0, r));
#ifdef USE_FOG
  c *= 1.0 - fogAmount() * 0.8;
#endif
  gl_FragColor = vec4(c, 1.0);
}`;

const M = new THREE.Matrix4(), P = new THREE.Vector3(), S = new THREE.Vector3();

export class Burners {
  readonly group = new THREE.Group();
  private readonly flames: THREE.InstancedMesh; private readonly rings: THREE.InstancedMesh;
  private readonly fire: THREE.InstancedBufferAttribute; private readonly glow: THREE.InstancedBufferAttribute;
  private f = 0; private r = 0;
  private readonly u = { uTime: { value: 0 }, uNight: ENV.night };
  constructor(scene: THREE.Object3D, private readonly most: number, mobile: boolean) {
    const mat = (frag: string, side: THREE.Side) => { const m = new THREE.ShaderMaterial({ vertexShader: COMMON, fragmentShader: frag, defines: { STEPS: mobile ? 14 : 26, LONG: LONG.toFixed(1), WIDE: WIDE.toFixed(2) }, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side, fog: true }); m.uniforms.uTime = this.u.uTime; m.uniforms.uNight = this.u.uNight; return m; };
    // (its far side is what's drawn, so that it's still there with the eye inside it)
    this.flames = new THREE.InstancedMesh(new THREE.BoxGeometry(WIDE * 2, WIDE * 2, LONG).translate(0, 0, -LONG / 2), mat(FLAME, THREE.BackSide), most); this.rings = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 28), mat(RING, THREE.DoubleSide), most);
    this.fire = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage); this.glow = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.flames.geometry.setAttribute("aFire", this.fire); this.rings.geometry.setAttribute("aFire", this.glow);
    for (const m of [this.flames, this.rings]) { m.frustumCulled = false; m.count = 0; m.renderOrder = 6; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); }
    this.group.name = "burners"; scene.add(this.group);
  }
  /** Start again, once a frame, then `add` each engine that's running, then `done`. */
  begin(): void { this.f = this.r = 0; this.u.uTime.value = ENV.time.value % 1000; }
  /** `at`: the middle of the nozzle's end in the world; `turn`: the plane's own; `r`: its radius, m; `deep`: how far in the ring is, in radii */
  add(at: THREE.Vector3, turn: THREE.Quaternion, r: number, dry: number, lit: number, seed: number, deep = 0.9): void {
    if (this.r < this.most && (lit > 0.01 || dry > 0.25)) { this.rings.setMatrixAt(this.r, M.compose(P.set(0, 0, deep * r).applyQuaternion(turn).add(at), turn, S.setScalar(r * 0.92))); this.glow.setXYZW(this.r++, 1, lit, dry, seed); }
    if (this.f < this.most && lit > 0.01) { this.flames.setMatrixAt(this.f, M.compose(at, turn, S.setScalar(r))); this.fire.setXYZW(this.f++, lit, lit, dry, seed); }
  }
  done(): void {
    for (const [m, a, n] of [[this.flames, this.fire, this.f], [this.rings, this.glow, this.r]] as const) { m.count = n; m.visible = n > 0; if (!n) continue; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true; a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }
  dispose(): void { this.group.removeFromParent(); for (const m of [this.flames, this.rings]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); } }
}

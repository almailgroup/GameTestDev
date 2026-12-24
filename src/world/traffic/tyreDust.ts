import * as THREE from "three";
import { ENV } from "../env/shared";
import { send } from "./upload";

/**
 * What tyres throw up: dust and sand off the road, smoke from rubber really sliding on tarmac, spray
 * off a wet one. Soft puffs in one draw call with a fixed number of places (the oldest goes); each is
 * told once where it starts, how it's thrown and what it is, and the shader does the rest (drifts it
 * on the wind, slows it, grows it, thins it), so a frame costs only the new ones.
 *
 * A puff is a ball of the sky's own cloud noise, turning over as it goes: lit by the sun (or the moon) from its side
 * and through it against the light, and by the sky. It thins out into the ground and into nothing at its edge,
 * and none covers more than a part of the picture, however near it comes.
 */

export const DUST = 0, SMOKE = 1, SPRAY = 2;

const VERT = /* glsl */ `
attribute vec4 iFrom;
attribute vec4 iVel;
attribute vec4 iLook;
uniform float uTime;
uniform vec3 uWind;
uniform mat4 uCar;
varying vec3 vCar;
varying vec2 vUv;
varying vec4 vCol;
varying vec2 vTurn;
varying vec3 vSeed;
varying float vOver;
void main() {
  float age = uTime - iFrom.w, life = iVel.w, u = age / life;
  if (u < 0.0 || u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  // (its kind, how far over the ground it started, in twentieths of a metre, and its size, in one number)
  float whole = floor(iLook.w), kind = mod(whole, 4.0), over = floor(whole / 4.0) * 0.05, size0 = fract(iLook.w) * 4.0;
  // (thrown, then carried: the throw spent in half a second, the wind and its own rise taking over)
  float t = 0.45 * (1.0 - exp(-age / 0.45));
  vec3 p = iFrom.xyz + iVel.xyz * t + uWind * (age - t * 0.6) * (kind > 1.5 ? 0.15 : 0.8);
  p.y += kind < 0.5 ? 0.35 * age - 0.05 * age * age : kind < 1.5 ? 0.42 * age : -2.2 * age * age * 0.5;
  float size = size0 * (kind < 0.5 ? 1.0 + 3.2 * sqrt(u) : kind < 1.5 ? 0.8 + 3.9 * sqrt(u) : 1.0 + 1.2 * u);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float d = -mv.z;
  // (never more than a part of the picture, however near)
  size = min(size, 0.34 * d);
  float turn = iFrom.w * 37.0 + iFrom.x * 5.0 + age * (fract(iFrom.w * 7.0) - 0.5) * 1.2;
  float s = sin(turn), c = cos(turn);
  vTurn = vec2(c, s);
  vUv = position.xy;
  vec2 off = position.xy * size;
  mv.xy += off;
  // (how far this corner is over the ground it came from, in puffs: it thins out into it, not cut by it)
  vOver = (p.y + off.x * viewMatrix[1][0] + off.y * viewMatrix[1][1] - iFrom.y + over + 0.04) / size;
  // (where this corner is in the frame of the car it's round)
  vCar = (uCar * vec4(p + off.x * vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) + off.y * vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), 1.0)).xyz;
  gl_Position = projectionMatrix * mv;
  // (told to be a hand's breadth nearer the eye than it is, so the ground doesn't cut it; no more, or it's seen through the car it's behind)
  vec4 nearer = projectionMatrix * vec4(mv.xy, mv.z + min(size * 0.3, 0.12), 1.0);
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
  // (in fast, out slow; none right at the eye or far off; thinner the more it's spread)
  float a = smoothstep(0.0, 0.07, u) * pow(1.0 - u, 1.4) * smoothstep(0.8, 3.0, d) * (1.0 - smoothstep(110.0, 170.0, d));
  // (dust is lit from the bright ground under it as well)
  vCol = vec4(iLook.rgb * (kind < 0.5 ? 1.6 : 1.0), a * (kind < 0.5 ? 0.7 : kind < 1.5 ? 0.8 : 0.45));
  vSeed = vec3(fract(iFrom.w * 13.7), fract(iFrom.x * 3.1 + iFrom.w * 5.3), age * 0.03);
}`;
const FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vCol;
varying vec2 vTurn;
varying vec3 vSeed;
varying float vOver;
uniform sampler2D uNoise;
uniform vec3 uDir, uSun, uSky;
uniform vec3 uBox, uMid;
varying vec3 vCar;
void main() {
  float r2 = dot(vUv, vUv);
  if (r2 > 1.0) discard;
  // (its noise turns with it: a large slow one that shapes it, a small one that frays it)
  vec2 q = mat2(vTurn.x, vTurn.y, -vTurn.y, vTurn.x) * vUv;
  float big = texture2D(uNoise, q * 0.2 + vSeed.xy + vSeed.z).r, small = texture2D(uNoise, q * 0.55 - vSeed.yx - vSeed.z * 1.7).r;
  // (thinned from outside in, more where the noise is low: it's torn there, and never a disc)
  float n0 = 0.6 * big + 0.4 * small, thick = 1.0 - r2 - 1.7 * (0.78 - n0);
  float a = vCol.a * smoothstep(0.0, 0.8, thick) * smoothstep(0.0, 0.6, vOver);
  // (none of it inside the car: it goes under it and round it)
  vec3 in3 = abs(vCar - uMid) - uBox;
  a *= smoothstep(-0.02, 0.2, max(in3.x, max(in3.y, in3.z)));
  if (a < 0.004) discard;
  // the light on its side, as on a ball the noise has dented; and through it, against the sun
  vec3 n = normalize(vec3(vUv + (vec2(big, small) - 0.5) * 1.6, 0.35 + sqrt(1.0 - r2)));
  vec3 to = (viewMatrix * vec4(uDir, 0.0)).xyz;
  float lit = 0.5 + 0.5 * dot(n, to), through = max(-to.z, 0.0);
  vec3 c = vCol.rgb * (uSun * (0.12 + 0.78 * lit * lit + 0.5 * through * through * (1.0 - 0.6 * clamp(thick, 0.0, 1.0))) + uSky * (0.8 + 0.3 * vUv.y));
  gl_FragColor = vec4(c, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const _c = new THREE.Color();

export class TyreDust {
  readonly mesh: THREE.InstancedMesh;
  private readonly from: THREE.InstancedBufferAttribute;
  private readonly vel: THREE.InstancedBufferAttribute;
  private readonly look: THREE.InstancedBufferAttribute;
  private readonly uniforms = { uTime: { value: 0 }, uWind: { value: new THREE.Vector3() }, uNoise: ENV.weatherTex, uDir: ENV.lightDir, uSun: ENV.lightCol, uSky: ENV.lightSky, uCar: { value: new THREE.Matrix4() }, uBox: { value: new THREE.Vector3(-1e4, -1e4, -1e4) }, uMid: { value: new THREE.Vector3() } };
  private at = 0;
  private fresh = 0;
  private last = -1e9;
  thrown = 0;
  /** about how many are in the air now, a share of the places (so nothing's thrown that would push out one still seen) */
  get full(): number { return this.alive / this.max; }
  private alive = 0;
  private then = 0;

  constructor(parent: THREE.Object3D, readonly max: number) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage);
    this.from = at(4); this.vel = at(4); this.look = at(4);
    this.from.array.fill(-1e9);
    g.setAttribute("iFrom", this.from);
    g.setAttribute("iVel", this.vel);
    g.setAttribute("iLook", this.look);
    const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms, transparent: true, depthWrite: false, toneMapped: true });
    this.mesh = new THREE.InstancedMesh(g, m, max);
    this.mesh.name = "tyre dust";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  /** The car it's thrown up round (its frame, and its body in that: the middle and the half sizes): no puff is seen inside it. */
  round(car: THREE.Matrix4, mid: readonly [number, number, number], half: readonly [number, number, number]): void {
    this.uniforms.uCar.value.copy(car).invert();
    this.uniforms.uMid.value.set(...mid);
    this.uniforms.uBox.value.set(...half);
  }
  /** no car */
  alone(): void { this.uniforms.uBox.value.setScalar(-1e4); }

  /** One puff: from where (world), thrown how (m/s), what it is, its colour (sRGB hex), its size (m, its half width at first), how long it lasts (s), how far over the ground that is (m). */
  puff(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, colour: number, size: number, life: number, now: number, over = 0): void {
    const i = this.at, o = i * 4;
    this.at = (this.at + 1) % this.max;
    this.fresh = Math.min(this.max, this.fresh + 1);
    this.thrown++;
    this.alive++;
    const F = this.from.array, V = this.vel.array, L = this.look.array;
    F[o] = x; F[o + 1] = y; F[o + 2] = z; F[o + 3] = now;
    V[o] = vx; V[o + 1] = vy; V[o + 2] = vz; V[o + 3] = life;
    _c.setHex(colour);
    L[o] = _c.r; L[o + 1] = _c.g; L[o + 2] = _c.b; L[o + 3] = kind + 4 * Math.round(Math.max(0, Math.min(1.5, over)) * 20) + Math.min(0.99, size / 4);
    this.last = now + life;
  }

  /** Once a frame. `wind`: which way it blows on the ground, and how hard (m/s). */
  update(now: number, windX = 0, windZ = 0): void {
    this.uniforms.uTime.value = now;
    this.alive *= Math.exp(-Math.max(0, now - this.then) / 1.6);
    this.then = now;
    this.uniforms.uWind.value.set(windX, 0, windZ);
    if (this.fresh > 0) {
      // (the newest: the last `fresh` places, round the end)
      const from = (this.at - this.fresh + this.max) % this.max, over = from + this.fresh - this.max;
      for (const a of [this.from, this.vel, this.look]) {
        send(a, from * 4, Math.min(this.fresh, this.max - from) * 4);
        if (over > 0) send(a, 0, over * 4);
      }
      this.fresh = 0;
    }
    this.mesh.visible = now < this.last;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

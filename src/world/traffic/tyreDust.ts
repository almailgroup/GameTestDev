import * as THREE from "three";
import { ENV } from "../env/shared";
import { send } from "./upload";

/**
 * What tyres throw up: dust and sand off the road, smoke from rubber really sliding on tarmac, spray
 * off a wet one. Soft puffs in one draw call with a fixed number of places (the oldest goes); each is
 * told once where it starts, how it's thrown and what it is, and the shader does the rest (drifts it
 * on the wind, slows it, grows it, thins it), so a frame costs only the new ones.
 */

export const DUST = 0, SMOKE = 1, SPRAY = 2;

const VERT = /* glsl */ `
attribute vec4 iFrom;
attribute vec4 iVel;
attribute vec4 iLook;
uniform float uTime;
uniform vec3 uWind;
varying vec2 vUv;
varying vec4 vCol;
varying float vSeed;
varying float vOver;
void main() {
  float age = uTime - iFrom.w, life = iVel.w, u = age / life;
  if (u < 0.0 || u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float kind = floor(iLook.w), size0 = fract(iLook.w) * 4.0;
  // (thrown, then carried: the throw spent in half a second, the wind and its own rise taking over)
  float t = 0.45 * (1.0 - exp(-age / 0.45));
  vec3 p = iFrom.xyz + iVel.xyz * t + uWind * age * (kind > 1.5 ? 0.15 : 0.5);
  p.y += kind < 0.5 ? 0.35 * age - 0.05 * age * age : kind < 1.5 ? 0.55 * age : -2.2 * age * age * 0.5;
  float size = size0 * (kind < 0.5 ? 1.0 + 2.6 * u : kind < 1.5 ? 0.8 + 3.4 * u : 1.0 + 1.2 * u);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float d = -mv.z;
  float s = sin(iFrom.w * 37.0 + age * 0.7), c = cos(iFrom.w * 37.0 + age * 0.7);
  vUv = position.xy;
  vec2 off = mat2(c, s, -s, c) * position.xy * size;
  mv.xy += off;
  // (how far this corner is over the ground it came from, in puffs: it thins out into it, not cut by it)
  vOver = (p.y + off.x * viewMatrix[1][0] + off.y * viewMatrix[1][1] - iFrom.y + 0.04) / size;
  gl_Position = projectionMatrix * mv;
  // (told to be a little nearer the eye than it is: a wheel in the middle of a puff is all behind it, not cut in two by it)
  vec4 nearer = projectionMatrix * vec4(mv.xy, mv.z + min(size * 0.9, d * 0.35), 1.0);
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
  // (in fast, out slow; none right at the eye or far off)
  float a = smoothstep(0.0, 0.08, u) * pow(1.0 - u, 1.5) * smoothstep(0.6, 2.2, d) * (1.0 - smoothstep(90.0, 150.0, d));
  vCol = vec4(iLook.rgb, a);
  vSeed = iFrom.w;
}`;
const FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vCol;
varying float vSeed;
varying float vOver;
uniform float uLight;
void main() {
  float r = dot(vUv, vUv);
  if (r > 1.0) discard;
  // (a lumpy edge: two slow waves round it)
  float ang = atan(vUv.y, vUv.x), lump = 0.82 + 0.1 * sin(ang * 3.0 + vSeed * 19.0) + 0.08 * sin(ang * 5.0 - vSeed * 7.0);
  float a = vCol.a * (1.0 - smoothstep(0.05, lump * lump, r)) * smoothstep(0.0, 0.45, vOver);
  if (a < 0.004) discard;
  // (a little lit from above)
  gl_FragColor = vec4(vCol.rgb * uLight * (0.9 + 0.16 * vUv.y), a * 0.5);
  #include <colorspace_fragment>
}`;

const _c = new THREE.Color();

export class TyreDust {
  readonly mesh: THREE.InstancedMesh;
  private readonly from: THREE.InstancedBufferAttribute;
  private readonly vel: THREE.InstancedBufferAttribute;
  private readonly look: THREE.InstancedBufferAttribute;
  private readonly uniforms = { uTime: { value: 0 }, uWind: { value: new THREE.Vector3() }, uLight: { value: 1 } };
  private at = 0;
  private fresh = 0;
  private last = -1e9;
  thrown = 0;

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

  /** One puff: from where (world), thrown how (m/s), what it is, its colour (sRGB hex), its size (m, its half width at first), how long it lasts (s). */
  puff(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, colour: number, size: number, life: number, now: number): void {
    const i = this.at, o = i * 4;
    this.at = (this.at + 1) % this.max;
    this.fresh = Math.min(this.max, this.fresh + 1);
    this.thrown++;
    const F = this.from.array, V = this.vel.array, L = this.look.array;
    F[o] = x; F[o + 1] = y; F[o + 2] = z; F[o + 3] = now;
    V[o] = vx; V[o + 1] = vy; V[o + 2] = vz; V[o + 3] = life;
    _c.setHex(colour);
    L[o] = _c.r; L[o + 1] = _c.g; L[o + 2] = _c.b; L[o + 3] = kind + Math.min(0.99, size / 4);
    this.last = now + life;
  }

  /** Once a frame. `wind`: which way it blows on the ground, and how hard (m/s). */
  update(now: number, windX = 0, windZ = 0): void {
    this.uniforms.uTime.value = now;
    this.uniforms.uWind.value.set(windX, 0, windZ);
    this.uniforms.uLight.value = 1 - 0.88 * Math.min(1, ENV.night.value);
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

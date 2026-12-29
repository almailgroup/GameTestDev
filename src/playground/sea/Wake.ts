import * as THREE from "three";
import { SKY } from "../../world/kuwait/water";

/**
 * What a boat does to the sea: the churned water it leaves, spreading and dying away behind it with a low ridge running out on either
 * side; the white where its hull meets the water; and the spray it throws off its bow, out of its jet, and up when it comes down hard.
 * One strip laid on the moving surface and one lot of drops, two draws, however far it goes; nothing's drawn once it's all gone.
 */
export interface Wash {
  /** where the stern is, the way the boat goes over the ground (level, unit), its way, m/s; how wide it is there, m */
  x: number; z: number; dx: number; dz: number; speed: number; width: number;
  /** 0 … 1: how hard its screw's churning; how much it's planing; how much of it's in the water */
  churn: number; planing: number; wet: number;
}
const ACROSS = [-1, -0.8, -0.34, 0, 0.34, 0.8, 1] as const, K = ACROSS.length, RIM = 13, LONG = 9;
const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 4375.85); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }`;
const clamp = THREE.MathUtils.clamp;

interface Mark { x: number; z: number; nx: number; nz: number; half: number; out: number; hard: number; ridge: number; born: number; gap: boolean }

export class Wake {
  readonly mesh: THREE.Mesh;
  private readonly marks: Mark[] = [];
  private readonly pos: Float32Array; private readonly how: Float32Array;
  private readonly P: THREE.BufferAttribute; private readonly H: THREE.BufferAttribute; private readonly index: THREE.BufferAttribute;
  private clock = 0; private far = 0; private lastX = 0; private lastZ = 0; private live = false;

  /** `most`: how many places it's kept at (a phone, fewer); `surface`: the sea's height there now; `every`: that many times as far from one to the next (a boat further off) */
  constructor(private readonly most: number, private readonly surface: (x: number, z: number) => number, private readonly every = 1) {
    // (the trail, and round the hull two strips of three rows)
    const n = most * K + RIM * 3 * 2; this.pos = new Float32Array(n * 3); this.how = new Float32Array(n * 4);
    const g = new THREE.BufferGeometry(); this.P = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage); this.H = new THREE.BufferAttribute(this.how, 4).setUsage(THREE.DynamicDrawUsage);
    const idx = new Uint16Array(((most - 1) * (K - 1) + (RIM - 1) * 2 * 2) * 6); this.index = new THREE.BufferAttribute(idx, 1).setUsage(THREE.DynamicDrawUsage); g.setAttribute("position", this.P); g.setAttribute("aHow", this.H); g.setIndex(this.index);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { sunColor: { value: SKY.sunColor }, skyHorizon: { value: SKY.horizon } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      // how: how old (0 … 1), across (−1 … 1; the hull's own: 2 and more), how strong, how long the boat's been there
      vertexShader: /* glsl */ `attribute vec4 aHow; varying vec4 vHow; varying vec2 vP; void main() { vHow = aHow; vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z -= 0.0005 * gl_Position.w; }`,
      fragmentShader: /* glsl */ `uniform vec3 sunColor, skyHorizon; varying vec4 vHow; varying vec2 vP; ${NOISE}
      void main() {
        float u = vHow.x, s = abs(vHow.y), n = noise(vP * 1.35) * 0.5 + noise(vP * 3.4 + 7.0) * 0.32 + noise(vP * 8.7) * 0.18, a;
        if (s < 1.5) {
          // the churned middle, breaking up into lace; the ridges either side, thin lines of white
          float web = 1.0 - 0.6 * abs(2.0 * noise(vP * 1.7 + 3.0) - 1.0) - 0.4 * abs(2.0 * noise(vP * 4.6) - 1.0), wander = noise(vP * 0.55 + 19.0), fresh = exp(-u * 13.0), old = (1.0 - u) * (1.0 - u);
          float mid = smoothstep(0.62, 0.1, s + 0.24 * (wander - 0.5)) * old, arm = smoothstep(0.24, 0.0, abs(s - 0.82 + 0.16 * (wander - 0.5))) * (1.0 - u) * smoothstep(0.3, 0.72, wander) * 0.8;
          float d = max(mid * (0.42 + 0.5 * fresh), arm * 0.8), lace = web * 0.62 + n * 0.55;
          a = smoothstep(0.98 - 0.78 * d, 1.24 - 0.66 * d, lace + 0.1) * smoothstep(0.0, 0.2, d) * (0.45 + 0.5 * fresh + 0.2 * mid);
          a = max(a, mid * 0.2 * (0.35 + fresh));
        } else {
          float e = vHow.y - 2.0;
          a = smoothstep(0.25 + 0.6 * e, 0.75 + 0.35 * e, n + 0.35 * (1.0 - e)) * (1.0 - e * e);
        }
        a *= vHow.z; if (a < 0.006) discard;
        gl_FragColor = vec4(vec3(0.9, 0.96, 1.0) * (sunColor * 0.72 + skyHorizon * 0.6), min(a, 0.92));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    this.mesh.name = "wake"; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 3;
  }
  /** gone, all of it (the boat's somewhere else) */
  clear(): void { this.marks.length = 0; this.live = false; this.mesh.visible = false; this.mesh.geometry.setDrawRange(0, 0); }
  /** how much a wake of its own, more than a few seconds old, lifts the water at (x, z), m: what a boat bumps over crossing it */
  bump(x: number, z: number): number {
    let y = 0;
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i]!, age = this.clock - m.born; if (age < 1.6) continue; const ex = x - m.x, ez = z - m.z; if (Math.abs(ex) > 14 || Math.abs(ez) > 14) continue;
      const s = Math.abs(ex * m.nx + ez * m.nz), l = Math.abs(ex * -m.nz + ez * m.nx); if (l > 1.6) continue; const w = m.half + m.out * Math.min(age, 5), d = (s - w * 0.84) / 0.9; if (Math.abs(d) < 1.6) y = Math.max(y, m.ridge * Math.exp(-age / 4) * (1 - Math.abs(d) / 1.6) ** 2);
    }
    return y;
  }

  /** Once a frame: `w` the boat (null: none; what's left dies away). `rim(i, side)`: where its hull meets the water, bow to stern (x, z). */
  update(dt: number, w: Wash | null, rim: ((i: number, side: number, out: THREE.Vector2) => number) | null): void {
    this.clock += dt; const ms = this.marks;
    if (w && dt > 0) {
      const v = Math.abs(w.speed), on = v > 0.5 && w.wet > 0.1 || w.churn > 0.15, step = Math.max(0.55, v * 0.12) * this.every; this.far += Math.hypot(w.x - this.lastX, w.z - this.lastZ); this.lastX = w.x; this.lastZ = w.z;
      if (on && (this.far > step || !this.live)) { this.far = 0; ms.push({ x: w.x, z: w.z, nx: w.dz, nz: -w.dx, half: w.width * 0.5, out: 0.35 + Math.min(2.6, v * 0.2) * (1 - 0.25 * w.planing), hard: 0, ridge: Math.min(0.2, 0.014 * v + 0.05) * w.width / 2.4, born: this.clock, gap: !this.live }); if (ms.length > this.most) ms.shift(); }
      if (ms.length && on) { const m = ms[ms.length - 1]!; m.x = w.x; m.z = w.z; m.nx = w.dz; m.nz = -w.dx; m.born = this.clock; m.hard = clamp(0.35 * w.churn + v * 0.09, 0, 1) * (0.35 + 0.65 * w.wet); }
      this.live = on;
    } else if (!w) this.live = false;
    while (ms.length && this.clock - ms[0]!.born > LONG) ms.shift();
    const show = ms.length > 1 || !!(w && rim && Math.abs(w.speed) > 0.7); this.mesh.visible = show; if (!show) return;
    const { pos, how } = this, idx = this.index.array as Uint16Array; let q = 0, n = 0;
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i]!, age = this.clock - m.born, u = age / LONG, wide = m.half + m.out * (age < 5 ? age : 5 + (age - 5) * 0.4), sea = this.surface(m.x, m.z), low = Math.exp(-age / 3.2);
      for (let k = 0; k < K; k++) {
        const s = ACROSS[k]!, x = m.x + m.nx * s * wide, z = m.z + m.nz * s * wide, j = (i * K + k) * 3, h = (i * K + k) * 4, mid = Math.abs(s) < 0.5;
        // (the ridge either side; the middle a little hollow just behind the stern)
        pos[j] = x; pos[j + 1] = (mid && wide < 2 ? sea : this.surface(x, z)) + 0.03 + (Math.abs(s) === 0.8 ? m.ridge * low : mid ? -0.05 * low * m.ridge * 5 : 0); pos[j + 2] = z; how[h] = u; how[h + 1] = s; how[h + 2] = m.hard * Math.min(1, (ms.length - 1 - i) * 0.5 + 0.55); how[h + 3] = 0;
        if (i && k && !m.gap) { const a = i * K + k, b = a - 1, c = b - K, d = a - K; idx[q++] = a; idx[q++] = b; idx[q++] = c; idx[q++] = a; idx[q++] = c; idx[q++] = d; }
      }
      n = (i + 1) * K;
    }
    if (w && rim && Math.abs(w.speed) > 0.7) {
      const hard = clamp((Math.abs(w.speed) - 0.7) * 0.16, 0, 1) * w.wet, reach = 0.16 + Math.min(0.75, Math.abs(w.speed) * 0.05);
      for (const side of [-1, 1]) for (let i = 0; i < RIM; i++) {
        const more = rim(i, side, AT), nx = w.dz * side, nz = -w.dx * side, u = i / (RIM - 1);
        for (let r = 0; r < 3; r++) {
          const out = reach * (r / 2) * (0.35 + 0.65 * u), x = AT.x + nx * (out - 0.06), z = AT.y + nz * (out - 0.06), a = n++, j = a * 3, h = a * 4; pos[j] = x; pos[j + 1] = this.surface(x, z) + 0.03 + (r === 0 ? 0.1 : r === 1 ? 0.07 : 0) * hard * more; pos[j + 2] = z; how[h] = 0; how[h + 1] = 2 + r / 2; how[h + 2] = hard * more; how[h + 3] = 0;
          if (i && r) { const b = a - 1, c = b - 3, d = a - 3; idx[q++] = a; idx[q++] = b; idx[q++] = c; idx[q++] = a; idx[q++] = c; idx[q++] = d; }
        }
      }
    }
    this.P.clearUpdateRanges(); this.P.addUpdateRange(0, n * 3); this.P.needsUpdate = true; this.H.clearUpdateRanges(); this.H.addUpdateRange(0, n * 4); this.H.needsUpdate = true; this.index.clearUpdateRanges(); this.index.addUpdateRange(0, q); this.index.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, q);
  }
}
const AT = new THREE.Vector2();
export const RIM_POINTS = RIM;

/** The drops and the mist: each thrown once, and left to the shader till it's gone. */
export class Spray {
  readonly mesh: THREE.Mesh;
  private readonly at: Float32Array; private readonly go: Float32Array; private readonly how: Float32Array; private readonly attrs: THREE.InstancedBufferAttribute[];
  private readonly uniforms = { clock: { value: 0 }, sunColor: { value: SKY.sunColor }, skyHorizon: { value: SKY.horizon } };
  private next = 0; private until = 0; private low = Infinity; private high = -1;
  constructor(private readonly most: number) {
    const g = new THREE.InstancedBufferGeometry(), flat = new THREE.PlaneGeometry(2, 2); g.index = flat.index; g.setAttribute("position", flat.attributes.position!);
    this.at = new Float32Array(most * 4); this.go = new Float32Array(most * 4); this.how = new Float32Array(most * 4); for (let i = 0; i < most; i++) this.at[i * 4 + 3] = -99;
    this.attrs = ([["aAt", this.at], ["aGo", this.go], ["aHow", this.how]] as const).map(([n, a]) => { const t = new THREE.InstancedBufferAttribute(a, 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute; g.setAttribute(n, t); return t; }); g.instanceCount = most;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `attribute vec4 aAt, aGo, aHow; uniform float clock; varying vec2 vUv; varying vec3 vHow; varying float vUp;
      void main() { float t = clock - aAt.w, u = t / aGo.w; vUv = position.xy; vHow = vec3(u, aHow.z, aHow.w); if (u < 0.0 || u > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        // (the air takes the way off a mist far sooner than off a drop)
        float k = aHow.y, slow = k > 0.01 ? (1.0 - exp(-k * t)) / k : t; vec3 p = aAt.xyz + aGo.xyz * slow; p.y -= 4.9 * t * t * (1.0 - 0.62 * min(1.0, k * 0.4));
        vec4 v = viewMatrix * vec4(p, 1.0); vec3 g = (viewMatrix * vec4(aGo.xyz * exp(-k * t) - vec3(0.0, 9.8 * t, 0.0), 0.0)).xyz; float run = length(g.xy), len = 1.0 + min(2.2, run * 0.1) * (1.0 - min(1.0, k * 0.5)); vec2 d = run > 0.01 ? g.xy / run : vec2(0.0, 1.0);
        float size = aHow.x * (0.55 + 1.3 * u * min(1.0, k)); vec2 o = (d * position.y * len + vec2(-d.y, d.x) * position.x) * size; v.xy += o; vUp = p.y + viewMatrix[1][0] * o.x + viewMatrix[1][1] * o.y - aAt.y; gl_Position = projectionMatrix * v; }`,
      fragmentShader: /* glsl */ `uniform vec3 sunColor, skyHorizon; varying vec2 vUv; varying vec3 vHow; varying float vUp; ${NOISE}
      void main() { float r = length(vUv), n = noise(vUv * 2.6 + vHow.z * 60.0) * 0.6 + noise(vUv * 6.0 + vHow.z * 91.0) * 0.4, a = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.9) * (1.0 - vHow.x) * smoothstep(0.0, 0.08, vHow.x) * vHow.y * smoothstep(-0.04, 0.24, vUp); if (a < 0.006) discard;
        gl_FragColor = vec4(vec3(0.92, 0.97, 1.0) * (sunColor * 0.8 + skyHorizon * 0.62), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    this.mesh.name = "spray"; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 4;
  }
  /** one of them: where, how fast, how big, how it's slowed by the air (0 a drop … 3 a mist), how strong, how long it lasts */
  throw(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, air: number, strong: number, last: number): void {
    const i = this.next, q = i * 4; this.next = (i + 1) % this.most; this.at[q] = x; this.at[q + 1] = y; this.at[q + 2] = z; this.at[q + 3] = this.uniforms.clock.value; this.go[q] = vx; this.go[q + 1] = vy; this.go[q + 2] = vz; this.go[q + 3] = last;
    this.how[q] = size; this.how[q + 1] = air; this.how[q + 2] = strong; this.how[q + 3] = Math.random(); this.until = Math.max(this.until, this.uniforms.clock.value + last); this.low = Math.min(this.low, i); this.high = Math.max(this.high, i);
  }
  update(dt: number): void {
    this.uniforms.clock.value += dt; this.mesh.visible = this.uniforms.clock.value < this.until; if (this.high < 0) return;
    for (const a of this.attrs) { a.clearUpdateRanges(); a.addUpdateRange(this.low * 4, (this.high - this.low + 1) * 4); a.needsUpdate = true; } this.low = Infinity; this.high = -1;
  }
}

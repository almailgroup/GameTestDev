import * as THREE from "three";
import { SKY } from "./water";
import { WAVES } from "./waves";

/**
 * What a swimmer does to the water: rings running out over it, patches of foam where a hand goes in or
 * the feet kick, and drops thrown up by a splash. A fixed number of little patches, each used again
 * when its turn comes round; the shader moves them by the clock, on the same waves as the sea's
 * (waves.ts), so nothing's worked out a frame, and nothing's drawn when there are none.
 */

const MOST = 96;
/** how long each lasts, s: a ring, a patch of foam, a drop */
const LASTS = [1.7, 1.3, 0.9] as const;
const RING = 0, FOAM = 1, DROP = 2;

const glf = (x: number) => { const s = x.toFixed(6); return s; };
/** the sea's height at p, as its own shader has it (near enough: what the waves move sideways left out) */
const HEIGHT = WAVES.map(([x, z, q, l]) => { const d = Math.hypot(x, z), k = 6.28318 / l; return `y += ${glf(q / k)} * sin(${glf(k)} * (dot(vec2(${glf(x / d)}, ${glf(z / d)}), p) - ${glf(Math.sqrt(9.8 / k))} * seaTime));`; }).join("\n        ");

export class Splashes {
  readonly mesh: THREE.Mesh;
  private readonly at = new Float32Array(MOST * 4);
  private readonly how = new Float32Array(MOST * 4);
  private readonly go = new Float32Array(MOST * 3);
  private readonly attrs: THREE.InstancedBufferAttribute[];
  private readonly uniforms = { seaTime: { value: 0 }, clock: { value: 0 }, sunColor: { value: SKY.sunColor }, skyHorizon: { value: SKY.horizon } };
  private next = 0;
  private clock = 0;
  /** when the last of them's gone */
  private until = 0;
  private wake = 0;
  private wasX = 0;
  private wasZ = 0;

  /** `sea`: the still water's height; `swell`: how much of the waves there is at a place, 0 … 1 */
  constructor(private readonly sea: number, private readonly swell: (x: number, z: number) => number) {
    const g = new THREE.InstancedBufferGeometry(), flat = new THREE.PlaneGeometry(2, 2, 2, 2);
    g.index = flat.index;
    g.setAttribute("position", flat.attributes.position!);
    this.attrs = ([["aAt", this.at, 4], ["aHow", this.how, 4], ["aGo", this.go, 3]] as const).map(([n, a, k]) => {
      const at = new THREE.InstancedBufferAttribute(a, k);
      at.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(n, at);
      return at;
    });
    for (let i = 0; i < MOST; i++) this.how[i * 4 + 3] = -99;
    g.instanceCount = MOST;
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
      // where (the height for a drop) and which kind; how big, how strong, how much of the waves, when
      attribute vec4 aAt, aHow;
      attribute vec3 aGo;
      uniform float seaTime, clock;
      varying vec2 vUv;
      varying vec4 vHow;
      float swellOf(vec2 p) { float y = 0.0;
        ${HEIGHT}
        return y; }
      void main() {
        float age = clock - aHow.w, kind = aAt.w, last = kind < 0.5 ? ${glf(LASTS[RING])} : kind < 1.5 ? ${glf(LASTS[FOAM])} : ${glf(LASTS[DROP])}, u = age / last;
        vUv = position.xy;
        vHow = vec4(kind, u, aHow.y, fract(aAt.x * 7.31 + aAt.z * 3.17));
        if (u < 0.0 || u > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vec3 p = aAt.xyz;
        if (kind < 1.5) {
          p.xz += position.xy * aHow.x * (kind < 0.5 ? 1.0 : 0.6 + 0.4 * u);
          p.y += swellOf(p.xz) * aHow.z + 0.025;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          // (just in front of the water it lies on)
          gl_Position.z -= 0.0006 * gl_Position.w;
        } else {
          p += aGo * age - vec3(0.0, 4.9 * age * age, 0.0);
          vec4 v = viewMatrix * vec4(p, 1.0);
          v.xy += position.xy * aHow.x;
          gl_Position = projectionMatrix * v;
        }
      }`,
      fragmentShader: /* glsl */ `
      uniform vec3 sunColor, skyHorizon;
      varying vec2 vUv;
      varying vec4 vHow;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 4375.85); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
      void main() {
        float r = length(vUv), u = vHow.y, a;
        if (vHow.x < 0.5) {
          // the ring runs out, thinning, with a fainter one after it
          float at = 0.12 + 0.8 * sqrt(u), w = 0.05 + 0.05 * u;
          a = smoothstep(w, 0.0, abs(r - at)) * 0.55 + smoothstep(w, 0.0, abs(r - at * 0.62)) * 0.3;
          a *= (1.0 - u) * (0.6 + 0.4 * noise(vUv * 5.0 + vHow.w * 40.0));
        } else if (vHow.x < 1.5) {
          float n = noise(vUv * 4.5 + vHow.w * 60.0) * 0.65 + noise(vUv * 11.0 + vHow.w * 90.0) * 0.35;
          a = smoothstep(0.30 + 0.45 * u, 0.75 + 0.2 * u, n + 0.42 * (1.0 - r)) * smoothstep(1.0, 0.55, r) * (1.0 - u * u) * 0.9;
        } else a = smoothstep(1.0, 0.3, r) * (1.0 - u) * 0.8;
        a *= vHow.z;
        if (a < 0.004) discard;
        // (lit as the sea's own foam is: by the sun or the moon, and the sky)
        gl_FragColor = vec4(vec3(0.92, 0.97, 1.0) * (sunColor * 0.75 + skyHorizon * 0.6), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = "splashes";
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    // (after the sea and its light)
    this.mesh.renderOrder = 3;
  }

  private add(kind: 0 | 1 | 2, x: number, z: number, size: number, strength: number, y = 0, vx = 0, vy = 0, vz = 0): void {
    const i = this.next, q = i * 4;
    this.next = (i + 1) % MOST;
    this.at[q] = x; this.at[q + 1] = this.sea + y; this.at[q + 2] = z; this.at[q + 3] = kind;
    this.how[q] = size; this.how[q + 1] = strength; this.how[q + 2] = kind === DROP ? 0 : this.swell(x, z); this.how[q + 3] = this.clock;
    this.go[i * 3] = vx; this.go[i * 3 + 1] = vy; this.go[i * 3 + 2] = vz;
    this.until = Math.max(this.until, this.clock + LASTS[kind]);
    for (const a of this.attrs) a.needsUpdate = true;
  }

  /** something goes in through the surface at (x, z), `k` 0 … 1 how hard; `y` the surface there now, over the still water */
  splash(x: number, z: number, k: number, y = 0): void {
    this.add(RING, x, z, 1.2 + 2.4 * k, 0.9);
    this.add(FOAM, x, z, 0.5 + 0.9 * k, 1);
    if (k > 0.3) this.add(FOAM, x + 0.3 * k, z - 0.2 * k, 0.4 + 0.6 * k, 0.8);
    for (let i = 0, n = Math.round(6 + 26 * k); i < n; i++) {
      const a = Math.random() * Math.PI * 2, out = 0.4 + Math.random() * 1.7 * k, r = 0.15 + 0.2 * k;
      this.add(DROP, x + Math.cos(a) * r, z + Math.sin(a) * r, 0.015 + Math.random() * 0.03 * (0.5 + k), 1, y, Math.cos(a) * out, 0.9 + Math.random() * 3.2 * k, Math.sin(a) * out);
    }
  }

  /** a swimmer's hand going in */
  stroke(x: number, z: number, y = 0): void {
    this.add(RING, x, z, 0.75, 0.6);
    this.add(FOAM, x, z, 0.34, 0.8);
    for (let i = 0; i < 4; i++) this.add(DROP, x + (Math.random() - 0.5) * 0.2, z + (Math.random() - 0.5) * 0.2, 0.01 + Math.random() * 0.012, 0.8, y, (Math.random() - 0.5) * 0.9, 0.6 + Math.random() * 0.9, (Math.random() - 0.5) * 0.9);
  }

  /** what somebody in the water leaves behind them: rings round them wading or treading, foam at their feet at a crawl */
  trail(dt: number, x: number, z: number, heading: number, swimming: boolean, crawl: number): void {
    const v = Math.min(8, Math.hypot(x - this.wasX, z - this.wasZ) / Math.max(dt, 1e-3));
    this.wasX = x; this.wasZ = z;
    this.wake -= dt * (swimming ? 0.7 + 1.5 * crawl : Math.min(1.8, v * 1.3));
    if (this.wake > 0) return;
    this.wake = 1;
    const back = swimming ? 1.15 * Math.min(1, v) : 0, bx = x - Math.sin(heading) * back, bz = z - Math.cos(heading) * back;
    if (crawl > 0.4) this.add(FOAM, bx + (Math.random() - 0.5) * 0.25, bz + (Math.random() - 0.5) * 0.25, 0.45, 0.8 * crawl);
    else this.add(RING, bx, bz, swimming ? 1 : 0.55 + 0.25 * v, 0.45);
  }

  /** the clocks on: the game's, and the sea's own */
  update(dt: number, seaTime: number): void {
    this.clock += dt;
    this.mesh.visible = this.clock < this.until;
    if (!this.mesh.visible) return;
    this.uniforms.clock.value = this.clock;
    this.uniforms.seaTime.value = seaTime;
  }
}

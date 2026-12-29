import * as THREE from "three";
import { ENV } from "../../world/env/shared";

/**
 * The cloud a fighter makes of the air round it: over its wings when it's hauled round hard, and standing about its body for the
 * moment it goes through the speed of sound. Both hang on the plane itself, and aren't drawn at all but then.
 */
export interface CloudFrom { /** the wing's leading corner at its root, its tip, how deep it is at each; half the body's width */ root: readonly [number, number, number]; tip: readonly [number, number, number]; deep: readonly [number, number]; /** its middle, ahead of the wheels and up; its length and span */ middle: readonly [number, number, number]; length: number; span: number }
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep;

/** how thick each is just now, 0 … 1 (pure): over the wings by how hard it turns; about the body near the speed of sound, low in thick damp air */
export function cloudStrength(g: number, most: number, air: number, mach: number, height: number, damp: number): { wings: number; cone: number } {
  const thick = 1 - smooth(height, 4000, 9000), k = 0.4 + 0.6 * damp;
  return { wings: air < 90 ? 0 : clamp((g - 0.5 * most) / (0.4 * most), 0, 1) * k * thick, cone: Math.exp(-(((mach - 0.995) / 0.035) ** 2)) * (0.45 + 0.55 * damp) * (1 - smooth(height, 2500, 7000)) };
}

export class Cloud {
  readonly group = new THREE.Group();
  private readonly wings: THREE.Mesh; private readonly cone: THREE.Mesh;
  private readonly lit = { value: new THREE.Color(1, 1, 1) }; private readonly time = { value: 0 }; private w = 0; private c = 0;

  constructor(f: CloudFrom) {
    // a sheet over each wing: along it, across it, humped up off it
    const pos: number[] = [], uv: number[] = [], ix: number[] = [], NU = 9, NV = 9;
    for (const s of [1, -1]) for (const top of [0, 1]) {
      const at = pos.length / 3;
      for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) { const u = i / NU, v = j / NV, d = f.deep[0] + (f.deep[1] - f.deep[0]) * u, x = f.root[0] * 0.6 + (f.tip[0] - f.root[0] * 0.6) * u, z = f.root[2] + (f.tip[2] + f.deep[1] / 2 - f.root[2]) * u - v * d * 1.25;
        pos.push(s * x, f.root[1] + (f.tip[1] - f.root[1]) * u + 0.12 + Math.sin(Math.min(1, v * 1.15) * Math.PI) * (0.18 + 0.34 * top) * (1 - 0.6 * u) * Math.min(1, d / 2.5), z); uv.push(u, v); }
      for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = at + i * (NV + 1) + j; ix.push(a, a + 1, a + NV + 1, a + 1, a + NV + 2, a + NV + 1); }
    }
    this.wings = this.mesh(pos, uv, ix, 0);
    // a skirt about the body, wide at the back and cut off there
    const cp: number[] = [], cu: number[] = [], ci: number[] = [], A = 40, R = 8, z0 = f.middle[2] + f.length * 0.06, z1 = f.middle[2] - f.length * 0.2, r1 = f.span * 0.42;
    for (let i = 0; i <= A; i++) for (let j = 0; j <= R; j++) { const a = i / A * Math.PI * 2, v = j / R, r = 0.7 + (r1 - 0.7) * v ** 0.8; cp.push(Math.cos(a) * r, f.middle[1] + Math.sin(a) * r * 0.86, z0 + (z1 - z0) * v); cu.push(i / A, v); }
    for (let i = 0; i < A; i++) for (let j = 0; j < R; j++) { const a = i * (R + 1) + j; ci.push(a, a + 1, a + R + 1, a + 1, a + R + 2, a + R + 1); }
    this.cone = this.mesh(cp, cu, ci, 1); this.group.name = "condensation";
  }
  private mesh(pos: number[], uv: number[], ix: number[], cone: 0 | 1): THREE.Mesh {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uOn: { value: 0 }, uTime: this.time, uLit: this.lit }, defines: { CONE: cone }, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
      vertexShader: /* glsl */ `
        varying vec2 vAt; varying float vFace;
        #include <fog_pars_vertex>
        void main() { vAt = uv; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); vFace = abs(dot(normalize(normalMatrix * normal), normalize(mvPosition.xyz))); gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform float uOn, uTime; uniform vec3 uLit; varying vec2 vAt; varying float vFace;
        #include <common>
        #include <fog_pars_fragment>
        float n1(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
        void main() {
          float t = mod(uTime, 256.0);
          #if CONE == 1
            float w = n1(vec2(vAt.x * 40.0, vAt.y * 3.0 - t * 9.0)) * 0.5 + 0.5, a = uOn * smoothstep(0.02, 0.55, vAt.y) * (1.0 - smoothstep(0.93, 1.0, vAt.y)) * mix(0.62, w, 0.55) * smoothstep(0.02, 0.35, vFace);
          #else
            float w = n1(vec2(vAt.x * 7.0 + 3.0, vAt.y * 3.0 - t * 11.0)) * 0.6 + n1(vec2(vAt.x * 17.0, vAt.y * 6.0 - t * 19.0)) * 0.4, more = uOn * 1.35 - 0.35 * vAt.x;
            float a = clamp(more, 0.0, 1.0) * smoothstep(0.0, 0.12, vAt.y) * pow(1.0 - vAt.y, 0.8) * smoothstep(1.0, 0.86, vAt.x) * smoothstep(0.12, 0.75, w + 0.45 * more) * smoothstep(0.02, 0.3, vFace);
          #endif
          a *= 0.8; if (a < 0.004) discard; gl_FragColor = vec4(uLit * 1.4, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    m.visible = false; m.renderOrder = 6; m.frustumCulled = false; m.castShadow = false; this.group.add(m); return m;
  }
  update(dt: number, s: { wings: number; cone: number }): void {
    if (dt > 0) { this.time.value = ENV.time.value; const k = (v: number, to: number) => v + (to - v) * (1 - Math.exp(-dt * (to > v ? 12 : 6))); this.w = k(this.w, s.wings); this.c = k(this.c, s.cone); }
    this.lit.value.copy(ENV.lightCol.value).multiplyScalar(0.26); this.lit.value.r += ENV.lightSky.value.r * 0.8; this.lit.value.g += ENV.lightSky.value.g * 0.8; this.lit.value.b += ENV.lightSky.value.b * 0.8;
    for (const [m, v] of [[this.wings, this.w], [this.cone, this.c]] as const) { m.visible = v > 0.012; (m.material as THREE.ShaderMaterial).uniforms.uOn!.value = v; }
  }
  dispose(): void { this.group.removeFromParent(); for (const m of [this.wings, this.cone]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }
}

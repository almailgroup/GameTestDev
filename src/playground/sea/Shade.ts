import * as THREE from "three";

/**
 * The shade a hull gives the water it lies in: dark right against its side, gone a little way out, and laid on the moving surface so it
 * goes up and down with it. It's what sets a boat down in the sea (the sun's own shadow of it falls on the bed, metres off: the ground's
 * shader lets go of that in deep water). Every boat's in one draw.
 */
export interface Hull { at: THREE.Vector3; rot: THREE.Quaternion; length: number; far: number; /** how deep its keel is, m; and whether that's near the sand, or on it: its shade's laid on that then */ draft: number; ashore: boolean; /** half its breadth at the waterline, `t` 0 at the stern … 1 at the stem */ half(t: number): number }
/** the stations along it (a little past either end), and what's across each: 1 is the hull's side there, more is outside it (m), under 1 under it */
const ALONG = [-0.055, 0, 0.12, 0.27, 0.42, 0.56, 0.69, 0.8, 0.89, 0.96, 1.02] as const, ACROSS = [-3, -2, -1, 0, 1, 2, 3] as const, DARK = [0, 0.42, 1, 1, 1, 0.42, 0] as const, K = ACROSS.length, PER = ALONG.length * K;
/** how strong it is with the hull's waterline `up` m clear of the water there: a hull that's come up out of it throws less of a shade, and none from a leap */
export const shadeAt = (up: number): number => up <= 0 ? 1 : 1 / (1 + (up / 0.35) ** 2);

export class Shades {
  readonly mesh: THREE.Mesh; private readonly P: THREE.BufferAttribute; private readonly A: THREE.BufferAttribute; private n = 0; private readonly u = { much: { value: 0.62 } };
  constructor(private readonly most: number, private readonly surface: (x: number, z: number) => number, private readonly bed: (x: number, z: number) => number = () => -99) {
    const g = new THREE.BufferGeometry(); this.P = new THREE.BufferAttribute(new Float32Array(most * PER * 3), 3).setUsage(THREE.DynamicDrawUsage); this.A = new THREE.BufferAttribute(new Float32Array(most * PER), 1).setUsage(THREE.DynamicDrawUsage); g.setAttribute("position", this.P); g.setAttribute("aDark", this.A);
    const idx: number[] = []; for (let b = 0; b < most; b++) for (let i = 1; i < ALONG.length; i++) for (let k = 1; k < K; k++) { const a = b * PER + i * K + k, c = a - K; if (k <= K / 2) idx.push(a - 1, a, c - 1, a, c, c - 1); else idx.push(a - 1, a, c, a - 1, c, c - 1); }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: "attribute float aDark; varying float vD; void main() { vD = aDark; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z -= 0.0004 * gl_Position.w; }",
      fragmentShader: "uniform float much; varying float vD; void main() { float a = vD * vD * (3.0 - 2.0 * vD) * much; if (a < 0.005) discard; gl_FragColor = vec4(0.0, 0.012, 0.02, a); }" }));
    // (over the sea and its light, under the wake)
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 2.5; this.mesh.name = "boats' shade";
  }
  begin(): void { this.n = 0; }
  add(h: Hull): void {
    if (this.n >= this.most) return; const p = this.P.array as Float32Array, d = this.A.array as Float32Array, base = this.n++ * PER, L = h.length, wide = Math.min(h.half(0.4) * 2, 2.8), away = 1 - THREE.MathUtils.smoothstep(h.far, 60, 105);
    F.set(0, 0, 1).applyQuaternion(h.rot); S.set(1, 0, 0).applyQuaternion(h.rot); const sl = Math.hypot(S.x, S.z) || 1, sx = S.x / sl, sz = S.z / sl;
    for (let i = 0; i < ALONG.length; i++) {
      const t = ALONG[i]!, end = i === 0 || i === ALONG.length - 1 ? 0 : i === 1 || i === ALONG.length - 2 ? 0.8 : 1, w = h.half(Math.min(1, Math.max(0, t))) * 0.94, z = (t - 0.5) * L, mx = h.at.x + F.x * z, my = h.at.y + F.y * z, mz = h.at.z + F.z * z, out = w + wide * 0.4;
      // (the water's height at the middle and either side of it; between them, a line)
      const y0 = this.top(h, mx, mz), yp = this.top(h, mx + sx * out, mz + sz * out), ym = this.top(h, mx - sx * out, mz - sz * out), /* (on the sand it's the keel that's near it, the waterline well over it) */ dry = h.ashore && this.bed(mx, mz) > this.surface(mx, mz) - 0.03 ? h.draft : 0, port = shadeAt(my + S.y * w - (y0 + (yp - y0) * (w / out)) - 0.1 - dry), star = shadeAt(my - S.y * w - (y0 + (ym - y0) * (w / out)) - 0.1 - dry);
      for (let k = 0; k < K; k++) { const c = ACROSS[k]!, a = Math.abs(c), x = Math.sign(c) * (a === 0 ? 0 : a === 1 ? w : a === 2 ? w + wide * 0.13 : out), j = base + i * K + k; p[j * 3] = mx + sx * x; p[j * 3 + 1] = y0 + ((c > 0 ? yp : ym) - y0) * (Math.abs(x) / out) + 0.02; p[j * 3 + 2] = mz + sz * x; d[j] = DARK[k]! * end * away * (c > 0 ? port : c < 0 ? star : (port + star) / 2); }
    }
  }
  private top(h: Hull, x: number, z: number): number { const y = this.surface(x, z); return h.ashore ? Math.max(y, this.bed(x, z) + 0.02) : y; }
  end(): void {
    this.mesh.visible = this.n > 0; if (!this.n) return; const v = this.n * PER; this.mesh.geometry.setDrawRange(0, this.n * (ALONG.length - 1) * (K - 1) * 6);
    this.P.clearUpdateRanges(); this.P.addUpdateRange(0, v * 3); this.P.needsUpdate = true; this.A.clearUpdateRanges(); this.A.addUpdateRange(0, v); this.A.needsUpdate = true;
  }
}
const F = new THREE.Vector3(), S = new THREE.Vector3();

import * as THREE from "three";
import { ENV } from "../env/shared";

/**
 * The smoke of a burning tyre as a volume, as the clouds are (Clouds.ts): not pictures of puffs but air
 * with smoke in it. What the tyre gives off is a few hundred soft balls, thrown, slowed, carried on the
 * wind, rising and spreading; each frame they're gathered into a small block of cells round them (how
 * thick the smoke is in each), and the sun's or the moon's light is carried through the block from the
 * side it comes from, dimmed by all it passes: the smoke shades itself. The block is then drawn in
 * layers across the view, furthest first, each frayed by the clouds' own noise. Every layer's tested
 * against the scene's depth where it really is, so a car, a lamp post or a palm stands in the smoke, not
 * before or behind the whole of it (and it needs no picture of the depth, which isn't always there).
 * It lies round the car it comes from, never inside it.
 */

/** `each`: how much smoke a puff is (a phone has fewer, and as much smoke) */
export interface SmokeSize { puffs: number; cells: readonly [number, number, number]; layers: number; each: number; /** how many times a tyre's it is: a launch's cloud is as smoke of its own size (default 1); and its colour */ scale?: number; tint?: readonly [number, number, number]; /** some of it's dust off the ground, of this colour (puff's last number says how much) */ dust?: readonly [number, number, number] }
export const SMOKE_SIZE: Record<"phone" | "computer", SmokeSize> = {
  phone: { puffs: 130, cells: [32, 16, 32], layers: 18, each: 2.4 },
  computer: { puffs: 340, cells: [48, 22, 48], layers: 30, each: 1 },
};

/** how thick smoke of 1 is: what it stops, a metre */
const SIGMA = 2.2;
/** the thickest a cell's numbers go to */
const FULL = 1.5;
/** cells this wide, m (the smallest that has them all in it) */
const CELLS = [0.22, 0.28, 0.36, 0.46, 0.58, 0.74, 0.95];

const VERT = /* glsl */ `
uniform vec4 uSeen;
uniform vec2 uSpan;
uniform float uLayers;
flat varying float vLayer;
varying vec2 vRay;
void main() {
  vLayer = uLayers - 1.0 - float(gl_InstanceID);
  // (the part of the view the block's in)
  vRay = mix(uSeen.xy, uSeen.zw, position.xy * 0.5 + 0.5);
  float z = uSpan.x + (vLayer + 0.5) * uSpan.y;
  gl_Position = projectionMatrix * vec4(vRay * z, -z, 1.0);
}`;

const FRAG = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uGrid, uNoise;
uniform vec3 uMin, uSize, uWind, uDir, uSun, uSky, uBox, uMid, uGlow;
uniform float uTurn, uK;
uniform vec3 uTint;
#ifdef DUST
uniform vec3 uDust;
#endif
uniform vec4 uLamps[2];
uniform vec2 uSpan;
uniform mat4 uCar, uEye, uProj;
uniform float uTime;
flat varying float vLayer;
varying vec2 vRay;
float billow(vec3 q, float full, float small) {
  float big = smoothstep(0.38, 0.86, texture(uNoise, q * 0.27).r);
  return max(0.0, full * 1.5 - (1.0 - big) * 1.25 - (1.0 - small) * 0.5) * 1.3;
}
void main() {
  // each sight line meets the layers a different part of a step in, another each frame: no edges where they cut the ground
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)) + uTurn));
  float z = uSpan.x + (vLayer + n) * uSpan.y;
  vec3 v = vec3(vRay * z, -z), p = (uEye * vec4(v, 1.0)).xyz, at = (p - uMin) / uSize;
  if (min(at.x, min(at.y, at.z)) <= 0.0 || max(at.x, max(at.y, at.z)) >= 1.0) discard;
  vec4 cell = texture(uGrid, at);
  if (cell.r < 0.012) discard;
  // none inside the car: it goes under it and round it
  vec3 in3 = abs((uCar * vec4(p, 1.0)).xyz - uMid) - uBox;
  float clear = smoothstep(0.0, 0.16, max(in3.x, max(in3.y, in3.z))) * smoothstep(0.5, 2.2, z);
  if (clear <= 0.0) discard;
  // billows, and finer curls that fray them, carried and turned over as they rise: as thick as the cells say, less what's
  // worn away between them; and the same a little nearer the light, for each billow's own lit and shaded side
  vec3 q = (p - uWind * uTime * 0.8 - vec3(0.0, uTime * 0.5, 0.0)) / uK;
  // (looked at in two places of its depth: half the grain of one)
  vec3 on = mat3(uEye) * vec3(vRay, -1.0) * uSpan.y * 0.25, near = on / uK;
  float full = texture(uGrid, at - on / uSize).r * ${FULL.toFixed(1)}, then = texture(uGrid, at + on / uSize).r * ${FULL.toFixed(1)}, small = texture(uNoise, q * 0.62 + vec3(0.0, uTime * 0.03, 0.0)).g;
  // (none finer than the layers are apart: it'd only be grain)
  small = mix(small, 0.6, smoothstep(0.1, 0.42, uSpan.y / uK));
  float d = 0.5 * (billow(q - near, full, small) + billow(q + near, then, small)), side = billow(q + uDir * 0.24, texture(uGrid, at + uDir * 0.24 * uK / uSize).r * ${FULL.toFixed(1)}, small);
  float a = (1.0 - exp(-d * ${SIGMA.toFixed(1)} * uSpan.y / uK * length(vec3(vRay, 1.0)))) * clear;
  if (a < 0.004) discard;
  // the sun through it: what's left after all it's passed; some of it's been thrown about on the way
  float mu = dot(normalize(mat3(uEye) * v), uDir), thin = cell.g, soft = sqrt(sqrt(max(thin, 0.0)));
  float fore = 0.32 / pow(1.36 - 1.2 * mu, 1.5);
  float lit = exp(-side * 1.7), sunk = 1.0 - 0.5 * smoothstep(0.1, 1.3, side);
  vec3 light = uSun * (0.95 * thin * lit * (0.7 + fore) + 0.2 * soft * sunk) + uSky * (0.55 + 0.45 * soft) * sunk;
  // the car's own tail lamps, glowing in it
  for (int i = 0; i < 2; i++) { vec3 to = (p - uLamps[i].xyz) / uK; light += uGlow * uLamps[i].w / (0.1 + 3.0 * dot(to, to)); }
  vec3 of = uTint;
  #ifdef DUST
  of = mix(uTint, uDust, smoothstep(0.1, 0.85, cell.b));
  #endif
  gl_FragColor = vec4(of * light, a);
  vec4 deep = uProj * vec4(v, 1.0);
  gl_FragDepth = clamp(0.5 + 0.5 * deep.z / deep.w, 0.0, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const C = new THREE.Vector3(), M = new THREE.Matrix4();

export class TyreSmoke {
  readonly mesh: THREE.Mesh;
  readonly max: number;
  thrown = 0;
  /** how thick it is in each cell, and how much of the light gets there: two bytes each (x, then y, then z) */
  readonly cells: Uint8Array<ArrayBuffer>;
  /** the block: its corner and how big it is, m */
  readonly min = new THREE.Vector3();
  readonly size = new THREE.Vector3(1, 1, 1);
  private readonly thick: Float32Array;
  private readonly lit: Float32Array;
  private readonly sand: Float32Array | null;
  /** bytes a cell, numbers a ball */
  private readonly by: number;
  private readonly puffs: Float32Array;
  private readonly grid: THREE.Data3DTexture;
  private readonly n: readonly [number, number, number];
  /** what of it has any in it */
  private readonly lo = new THREE.Vector3();
  private readonly hi = new THREE.Vector3();
  private at = 0;
  private alive = 0;
  private step = 0;
  private last = -1e9;
  private readonly uniforms: Record<string, THREE.IUniform>;

  constructor(parent: THREE.Object3D, readonly quality: SmokeSize) {
    const [nx, ny, nz] = this.n = quality.cells, all = nx * ny * nz;
    this.max = quality.puffs;
    this.by = quality.dust ? 4 : 2; this.sand = quality.dust ? new Float32Array(all) : null; this.where = new Float32Array((quality.puffs + 1) * 6); this.dusty = new Float32Array(quality.puffs);
    this.cells = new Uint8Array(all * this.by);
    this.thick = new Float32Array(all);
    this.lit = new Float32Array(all);
    this.puffs = new Float32Array(this.max * 9).fill(-1e9);
    const t = this.grid = new THREE.Data3DTexture(this.cells, nx, ny, nz);
    t.format = quality.dust ? THREE.RGBAFormat : THREE.RGFormat;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
    const lamp = () => new THREE.Vector4(0, 0, 0, 0);
    this.uniforms = {
      uGrid: { value: t }, uNoise: ENV.cloudNoise, uMin: { value: this.min }, uSize: { value: this.size }, uWind: { value: new THREE.Vector3() },
      uDir: ENV.lightDir, uSun: ENV.lightCol, uSky: ENV.lightSky, uTime: { value: 0 }, uTurn: { value: 0 }, uK: { value: quality.scale ?? 1 }, uTint: { value: new THREE.Vector3(...(quality.tint ?? [0.93, 0.935, 0.95])) }, uLayers: { value: quality.layers }, uDust: { value: new THREE.Vector3(...(quality.dust ?? [1, 1, 1])) },
      uSeen: { value: new THREE.Vector4(-1, -1, 1, 1) }, uSpan: { value: new THREE.Vector2(1, 1) }, uEye: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() },
      uCar: { value: new THREE.Matrix4() }, uBox: { value: new THREE.Vector3(-1e4, -1e4, -1e4) }, uMid: { value: new THREE.Vector3() },
      uLamps: { value: [lamp(), lamp()] }, uGlow: { value: new THREE.Color(0.1, 0.006, 0.004) },
    };
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = quality.layers;
    const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, defines: quality.dust ? { DUST: 1 } : {}, uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: true });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = "tyre smoke";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
    this.mesh.onBeforeRender = (_r, _s, camera) => this.look(camera as THREE.PerspectiveCamera);
    parent.add(this.mesh);
  }

  /** about how many are in the air now, a share of the places */
  get full(): number { return this.alive / this.max; }

  /** The car it's thrown up round (its frame; its body in that: the middle and the half sizes), and how brightly its tail lamps burn (0 … 1). */
  round(car: THREE.Matrix4, mid: readonly [number, number, number], half: readonly [number, number, number], lamps: number): void {
    const u = this.uniforms;
    (u.uCar!.value as THREE.Matrix4).copy(car).invert();
    (u.uMid!.value as THREE.Vector3).set(...mid);
    (u.uBox!.value as THREE.Vector3).set(...half);
    (u.uLamps!.value as THREE.Vector4[]).forEach((l, i) => {
      C.set((i ? -0.72 : 0.72) * half[0], mid[1] + half[1] * 0.1, mid[2] - half[2] - 0.08).applyMatrix4(car);
      l.set(C.x, C.y, C.z, lamps);
    });
  }

  /** Something burning in it or by it (not a car's lamps): where, how bright, and of what colour. */
  fire(i: 0 | 1, x: number, y: number, z: number, how: number, colour?: THREE.Color): void { (this.uniforms.uLamps!.value as THREE.Vector4[])[i]!.set(x, y, z, how); if (colour) (this.uniforms.uGlow!.value as THREE.Color).copy(colour); }

  /** One ball of it: from where (world), thrown how (m/s), its half width at first (m), how long it lasts (s). */
  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, now: number, dust = 0): void {
    this.dusty[this.at] = dust;
    const o = this.at * 9, P = this.puffs;
    this.at = (this.at + 1) % this.max;
    P[o] = x; P[o + 1] = y; P[o + 2] = z; P[o + 3] = vx; P[o + 4] = vy; P[o + 5] = vz; P[o + 6] = size; P[o + 7] = life; P[o + 8] = now;
    this.thrown++;
    this.last = Math.max(this.last, now + life);
  }

  /** Once a frame. `wind`: which way it blows on the ground, and how hard (m/s). */
  update(now: number, windX = 0, windZ = 0): void {
    this.mesh.visible = now < this.last;
    if (!this.mesh.visible) { this.alive = 0; return; }
    (this.uniforms.uWind!.value as THREE.Vector3).set(windX, 0, windZ);
    this.uniforms.uTime!.value = now;
    this.uniforms.uTurn!.value = (this.uniforms.uTurn!.value + 0.61803) % 1;
    const K = this.quality.scale ?? 1, P = this.puffs, W = this.where, [nx, ny, nz] = this.n, CELL = CELLS.map(c => c * K);
    // where each one is by now, how big and how thick
    let k = 0, x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
    for (let i = 0; i < this.max; i++) {
      const o = i * 9, age = now - P[o + 8]!, life = P[o + 7]!, u = age / life;
      if (!(u >= 0 && u < 1)) continue;
      // (thrown, then carried: the throw spent in half a second, the wind and its own rise taking over)
      const t = 0.45 * K * (1 - Math.exp(-age / (0.45 * K))), w = Math.max(0, age - t * 0.6) * 0.8, r = P[o + 6]! * (1 + 3 * Math.sqrt(u));
      const x = P[o]! + P[o + 3]! * t + windX * w, y = P[o + 1]! + P[o + 4]! * t + 0.34 * K * age, z = P[o + 2]! + P[o + 5]! * t + windZ * w;
      const a = Math.min(1, K === 1 ? u / 0.05 : age / 0.18) * (1 - u) ** 1.3;
      W[k++] = x; W[k++] = y; W[k++] = z; W[k++] = r; W[k++] = a; W[k++] = this.dusty[i]!;
      if (a < 0.04) continue;
      x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); z0 = Math.min(z0, z - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); z1 = Math.max(z1, z + r);
    }
    this.alive = k / 6;
    if (x1 < x0) { this.mesh.visible = false; return; }
    this.lo.set(x0, y0, z0); this.hi.set(x1, y1, z1);
    // the smallest cells that hold it all (the same as last time while they do, and it isn't lost in them); its corner on whole cells, so it doesn't swim
    const holds = (c: number) => x1 - x0 < (nx - 3) * c && y1 - y0 < (ny - 3) * c && z1 - z0 < (nz - 3) * c;
    let s = 0;
    while (s < CELL.length - 1 && !holds(CELL[s]!)) s++;
    if (s === this.step - 1 && !holds(CELL[s]! * 0.86)) s = this.step;
    this.step = s;
    const c = CELL[s]!, snap = (lo: number, hi: number, n: number) => Math.round(((lo + hi) / 2 - (n * c) / 2) / c) * c;
    this.min.set(snap(x0, x1, nx), Math.floor(y0 / c - 1) * c, snap(z0, z1, nz));
    this.size.set(nx * c, ny * c, nz * c);
    this.gather(k, c);
    if (this.sand) (this.raw ??= new Float32Array(this.thick.length)).set(this.thick);
    // (however many are in one place it's only so thick)
    for (let i = 0, T = this.thick; i < T.length; i++) if (T[i]! > 0) T[i] = FULL * (1 - Math.exp(-T[i]! / FULL));
    this.shine(c);
    const T = this.thick, L = this.lit, B = this.cells, N = this.sand, R = this.raw;
    for (let i = 0, j = 0; i < T.length; i++) { B[j++] = Math.min(255, (T[i]! * 255) / FULL); B[j++] = L[i]! * 255; if (N) { B[j++] = N[i]! > 0 ? Math.min(255, N[i]! / R![i]! * 255) : 0; B[j++] = 255; } }
    this.grid.needsUpdate = true;
  }
  private readonly where: Float32Array; private readonly dusty: Float32Array; private raw: Float32Array | null = null;

  /** Every ball's smoke into the cells it's in: thick in its middle, none at its edge, and the thinner the more it's spread. */
  private gather(k: number, c: number): void {
    const K = this.quality.scale ?? 1, T = this.thick.fill(0), N = this.sand?.fill(0) ?? null, W = this.where, [nx, ny, nz] = this.n, m = this.min;
    for (let i = 0; i < k; i += 6) {
      const r = Math.max(W[i + 3]!, 1.1 * c), x = (W[i]! - m.x) / c - 0.5, y = (W[i + 1]! - m.y) / c - 0.5, z = (W[i + 2]! - m.z) / c - 0.5, R = r / c, R2 = R * R;
      const a = W[i + 4]! * this.quality.each * Math.min(0.9, 0.2 / (0.12 + r * r * 0.55 / (K * K)));
      const sand = a * W[i + 5]!;
      // (the block's edge is left empty)
      const xa = Math.max(1, Math.ceil(x - R)), xb = Math.min(nx - 2, Math.floor(x + R)), ya = Math.max(0, Math.ceil(y - R)), yb = Math.min(ny - 2, Math.floor(y + R)), za = Math.max(1, Math.ceil(z - R)), zb = Math.min(nz - 2, Math.floor(z + R));
      for (let l = za; l <= zb; l++) for (let j = ya; j <= yb; j++) {
        const yz = (l - z) * (l - z) + (j - y) * (j - y);
        if (yz >= R2) continue;
        let o = (l * ny + j) * nx + xa;
        for (let q = xa; q <= xb; q++, o++) { const f = 1 - ((q - x) * (q - x) + yz) / R2; if (f > 0) { T[o]! += a * f * f; if (N) N[o]! += sand * f * f; } }
      }
    }
  }

  /**
   * The light through it: from the side it comes from, a sheet of cells at a time, each lit by what's
   * left of the light at the place in the sheet before where its ray came through.
   */
  private shine(c: number): void {
    const T = this.thick, L = this.lit, n = this.n, d = ENV.lightDir.value, D = [d.x, d.y, d.z], stride = [1, n[0], n[0] * n[1]];
    const A = Math.abs(D[0]!) > Math.abs(D[1]!) && Math.abs(D[0]!) > Math.abs(D[2]!) ? 0 : Math.abs(D[1]!) >= Math.abs(D[2]!) ? 1 : 2, U = A === 0 ? 1 : 0, V = A === 2 ? 1 : 2;
    const s = D[A]! >= 0 ? 1 : -1, du = (D[U]! / Math.abs(D[A]!)), dv = (D[V]! / Math.abs(D[A]!)), far = Math.hypot(1, du, dv) * c * SIGMA / (this.quality.scale ?? 1), nu = n[U]!, nv = n[V]!, na = n[A]!, su = stride[U]!, sv = stride[V]!, sa = stride[A]!;
    const fu = Math.floor(du), wu = du - fu, fv = Math.floor(dv), wv = dv - fv;
    for (let e = 0; e < na; e++) {
      const a = s > 0 ? na - 1 - e : e, base = a * sa, before = (a + s) * sa;
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const o = base + j * sv + i * su;
        if (e === 0) { L[o] = 1; continue; }
        const i0 = i + fu, j0 = j + fv;
        let g = 0;
        for (let q = 0; q < 4; q++) {
          const w = (q & 1 ? wu : 1 - wu) * (q & 2 ? wv : 1 - wv), iu = i0 + (q & 1), iv = j0 + (q >> 1);
          if (w === 0) continue;
          if (iu < 0 || iv < 0 || iu >= nu || iv >= nv) { g += w; continue; }
          const b = before + iv * sv + iu * su, k = T[b]!;
          g += w * L[b]! * (k > 0 ? Math.exp(-k * far) : 1);
        }
        L[o] = g;
      }
    }
  }

  /** The layers laid across what this camera sees of the block. */
  private look(camera: THREE.PerspectiveCamera): void {
    const u = this.uniforms, seen = u.uSeen!.value as THREE.Vector4, e = camera.projectionMatrixInverse.elements;
    (u.uEye!.value as THREE.Matrix4).copy(camera.matrixWorld);
    (u.uProj!.value as THREE.Matrix4).copy(camera.projectionMatrix);
    M.copy(camera.matrixWorldInverse);
    const wide = e[0]!, high = e[5]!;
    let near = 1e9, far = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, behind = false;
    for (let i = 0; i < 8; i++) {
      C.set((i & 1 ? this.hi : this.lo).x, (i & 2 ? this.hi : this.lo).y, (i & 4 ? this.hi : this.lo).z).applyMatrix4(M);
      near = Math.min(near, -C.z); far = Math.max(far, -C.z);
      if (C.z > -0.3) { behind = true; continue; }
      x0 = Math.min(x0, C.x / -C.z); x1 = Math.max(x1, C.x / -C.z); y0 = Math.min(y0, C.y / -C.z); y1 = Math.max(y1, C.y / -C.z);
    }
    if (behind) seen.set(-wide, -high, wide, high);
    else seen.set(Math.max(-wide, x0), Math.max(-high, y0), Math.min(wide, x1), Math.min(high, y1));
    near = Math.max(0.5, near);
    (u.uSpan!.value as THREE.Vector2).set(near, Math.max(0.01, far - near) / this.quality.layers);
    // (out of sight: nothing to draw)
    if (far <= near || seen.z <= seen.x || seen.w <= seen.y) seen.set(9, 9, 9, 9);
    (this.mesh.material as THREE.ShaderMaterial).uniformsNeedUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.grid.dispose();
  }
}

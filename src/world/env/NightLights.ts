import * as THREE from "three";

/**
 * The street lamps' light at night, near and far.
 *
 * - Every lamp in sight is lit, however far: a soft pool of warm light on the ground under it and
 *   a glow round its head, drawn for all of them at once (two draws), fading only with the haze.
 *   (Far off the lamp itself isn't drawn, the world keeps only the big things there; its glow is.)
 * - The few nearest the player also throw real light (on the walls, the cars, the people), a handful
 *   of lights that move from lamp to lamp as you go. Their pools give way to them as they come up,
 *   so a lamp's light on the ground never doubles or drops at the hand-over.
 */

/** the lamps' colour (sodium-warm white) */
const WARM = new THREE.Color("#ffc98a");

const POOL_VERT = /* glsl */ `
attribute vec4 iPool;
varying vec2 vUv;
varying float vK;
#include <fog_pars_vertex>
void main() {
  vUv = position.xz;
  vK = iPool.w;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

// (how much the haze hides, as it does everything else: fog3d.ts)
const FADE = /* glsl */ `
#ifdef USE_FOG
  float fogF = fogAmount();
#else
  float fogF = 0.0;
#endif`;

const POOL_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uNight;
uniform float uPool;
varying vec2 vUv;
varying float vK;
#include <fog_pars_fragment>
void main() {
  // (a disc of light, brightest under the lamp, falling off smoothly to nothing at its rim)
  float r2 = dot(vUv, vUv);
  float a = exp(-r2 * 3.2) * (1.0 - smoothstep(0.7, 1.0, r2));
  ${FADE}
  gl_FragColor = vec4(uColor * (0.34 * uPool * a * vK * uNight * (1.0 - fogF)), 1.0);
}`;

const GLOW_VERT = /* glsl */ `
attribute float aK;
uniform float uScale;
uniform float uSize;
varying float vK;
varying float vSize;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  // (a lamp head's glow is about a metre and a half across; never under a pixel and a half)
  float s = 1.6 * uSize * uScale / max(-mvPosition.z, 0.1);
  // (drawn a little nearer the eye than the bulb it's on, so the lamp's own head, the bulb sits in,
  // doesn't hide the glow coming off it: it still goes behind anything that really stands in front)
  float eye = length(mvPosition.xyz);
  mvPosition.xyz *= max(eye - 0.6 * uSize, 0.05) / max(eye, 0.05);
  gl_Position = projectionMatrix * mvPosition;
  vSize = s;
  gl_PointSize = clamp(s, 1.5, 48.0 * uSize);
  vK = aK;
  #include <fog_vertex>
}`;

const GLOW_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uNight;
varying float vK;
varying float vSize;
#include <fog_pars_fragment>
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float a = exp(-r2 * 4.0);
  // (a far one, a point of light: as bright as its few pixels can show)
  float far = clamp(3.0 / max(vSize, 1.5), 0.0, 1.0);
  ${FADE}
  gl_FragColor = vec4(uColor * ((0.5 + 0.9 * far) * a * vK * uNight * (1.0 - fogF * 0.85)), 1.0);
}`;

export interface NightLightsOptions {
  /** how far lamps are drawn lit, m */
  range: number;
  /** at most this many lit lamps drawn at once (the nearest) */
  max: number;
  /** their colour (a street lamp's warm white unless said) */
  color?: string;
  /** how big a head's glow is, × a street lamp's (a stadium's floodlight: several) */
  size?: number;
  /** how bright the pools on the ground are, × a street lamp's */
  pool?: number;
}

interface Lamp {
  /** the head */
  x: number; y: number; z: number;
  /** the ground under it */
  g: number;
  /** how far its light spreads on the ground (radius), m */
  r: number;
}

const _m = new THREE.Matrix4();

export class NightLights {
  private readonly lights: THREE.PointLight[] = [];
  /** which lamp each real light is on, and how strongly (0 … 1) */
  private readonly lit: { i: number; t: number }[] = [];
  private readonly lamps: Lamp[] = [];
  private readonly near: { d: number; i: number }[] = [];
  private readonly inRange: { d: number; i: number }[] = [];
  /** where each lamp in range is drawn (lamp → slot), each slot's fade at the edge of the range, and the slots shaded for a real light */
  private readonly slot = new Map<number, number>();
  private readonly edge: Float32Array;
  private readonly shaded: number[] = [];
  private wait = 0;
  private far = 0;
  private readonly cells = new Map<string, number[]>();
  /** the lamps that come and go together, by key; and the places of lamps gone, to use again */
  private readonly groups = new Map<string, number[]>();
  private readonly spare: number[] = [];
  private readonly farCells = new Map<string, number[]>();
  readonly pools: THREE.InstancedMesh;
  private readonly poolAttr: THREE.InstancedBufferAttribute;
  readonly glows: THREE.Points;
  private readonly glowPos: THREE.BufferAttribute;
  private readonly glowK: THREE.BufferAttribute;
  private readonly uniforms = { uColor: { value: WARM.clone() }, uNight: { value: 0 }, uScale: { value: 500 }, uSize: { value: 1 }, uPool: { value: 1 } };
  /** 1: you're in a building (0: you're not) */
  indoors = 0;
  /** the last of the real lights, borrowed for a lamp in a room by day or by night (null: it's a street's again): one more light would be worked out on everything in the world, wherever it is */
  lend: { x: number; y: number; z: number; i: number } | null = null;
  /** how many lamps are drawn lit, and how many there are */
  readonly stats = { drawn: 0, lamps: 0 };

  constructor(scene: THREE.Scene, count = 6, readonly options: NightLightsOptions = { range: 2200, max: 3000 }) {
    if (options.color) this.uniforms.uColor.value.set(options.color);
    this.uniforms.uSize.value = options.size ?? 1;
    this.uniforms.uPool.value = options.pool ?? 1;
    for (let i = 0; i < count; i++) {
      const l = new THREE.PointLight(this.uniforms.uColor.value, 0, 46, 1.7);
      this.lights.push(l);
      scene.add(l);
    }
    const max = options.max;
    this.edge = new Float32Array(max);
    // the pools: a flat square per lamp (x, z: −1 … 1), lying on the ground
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    this.poolAttr = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("iPool", this.poolAttr);
    const additive = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, fog: true } as const;
    const poolMat = new THREE.ShaderMaterial({
      vertexShader: POOL_VERT, fragmentShader: POOL_FRAG, ...additive,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8,
    });
    Object.assign(poolMat.uniforms, { uColor: this.uniforms.uColor, uNight: this.uniforms.uNight, uPool: this.uniforms.uPool });
    this.pools = new THREE.InstancedMesh(g, poolMat, max);
    this.pools.name = "lamp pools";
    this.pools.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pools.frustumCulled = false;
    this.pools.count = 0;
    this.pools.renderOrder = 2;
    this.pools.raycast = () => {};
    scene.add(this.pools);
    // the heads' glow: a point per lamp
    const pg = new THREE.BufferGeometry();
    this.glowPos = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.glowK = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    pg.setAttribute("position", this.glowPos);
    pg.setAttribute("aK", this.glowK);
    pg.setDrawRange(0, 0);
    const glowMat = new THREE.ShaderMaterial({
      vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG, ...additive,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    });
    Object.assign(glowMat.uniforms, this.uniforms);
    this.glows = new THREE.Points(pg, glowMat);
    this.glows.name = "lamp glow";
    this.glows.frustumCulled = false;
    this.glows.renderOrder = 3;
    this.glows.raycast = () => {};
    scene.add(this.glows);
  }

  /**
   * More lamps: x, y, z of each head's bulb (where its light comes from); `ground` says how high the ground is under one (without it,
   * the ground is taken as 7.6 m below the head, a street lamp's height).
   */
  add(list: [number, number, number][], ground?: (x: number, z: number) => number): void {
    for (const p of list) this.place(p[0], p[1], p[2], ground);
    this.stats.lamps = this.lamps.length - this.spare.length;
    this.far = 0;
  }

  /**
   * Lamps that come and go together (a streamed tile's): x, y, z of each head's bulb, flat. Again
   * under the same key, they replace the ones there were.
   */
  addGroup(key: string, flat: ArrayLike<number>, ground?: (x: number, z: number) => number): void {
    this.removeGroup(key);
    const ids: number[] = [];
    for (let k = 0; k + 2 < flat.length; k += 3) ids.push(this.place(flat[k]!, flat[k + 1]!, flat[k + 2]!, ground));
    this.groups.set(key, ids);
    this.stats.lamps = this.lamps.length - this.spare.length;
    this.far = 0;
  }

  /** a group's lamps out */
  removeGroup(key: string): void {
    const ids = this.groups.get(key);
    if (!ids) return;
    this.groups.delete(key);
    const gone = new Set(ids);
    const drop = (m: Map<string, number[]>, k: string) => { const c = m.get(k); if (!c) return; const left = c.filter(i => !gone.has(i)); if (left.length) m.set(k, left); else m.delete(k); };
    const cellsDone = new Set<string>(), farDone = new Set<string>();
    for (const i of ids) {
      const p = this.lamps[i]!;
      const ck = `${Math.floor(p.x / 64)},${Math.floor(p.z / 64)}`, fk = `${Math.floor(p.x / 512)},${Math.floor(p.z / 512)}`;
      if (!cellsDone.has(ck)) { cellsDone.add(ck); drop(this.cells, ck); }
      if (!farDone.has(fk)) { farDone.add(fk); drop(this.farCells, fk); }
      this.spare.push(i);
    }
    // (looked at again at once: nothing's drawn on a lamp that's gone)
    this.near.length = 0;
    this.wait = 0;
    this.far = 0;
    this.stats.lamps = this.lamps.length - this.spare.length;
  }

  private place(x: number, y: number, z: number, ground?: (x: number, z: number) => number): number {
    const g = ground ? ground(x, z) : y - 7.6;
    const h = Math.max(3, y - g);
    const lamp = { x, y, z, g, r: h * 1.3 };
    const i = this.spare.length ? this.spare.pop()! : this.lamps.length;
    this.lamps[i] = lamp;
    const key = `${Math.floor(x / 64)},${Math.floor(z / 64)}`;
    (this.cells.get(key) ?? this.cells.set(key, []).get(key)!).push(i);
    const fk = `${Math.floor(x / 512)},${Math.floor(z / 512)}`;
    (this.farCells.get(fk) ?? this.farCells.set(fk, []).get(fk)!).push(i);
    return i;
  }

  /** `camera`: to draw every lamp in sight lit (without it, only the nearest few's real light). */
  update(dt: number, focus: THREE.Vector3, night: number, camera?: THREE.PerspectiveCamera, viewHeight = 720): void {
    this.uniforms.uNight.value = night;
    const off = night < 0.02;
    this.pools.visible = this.glows.visible = !off && !!camera;
    const lent = this.lend && this.lend.i > 0.01 ? this.lights[this.lights.length - 1] ?? null : null;
    this.lendOut(lent);
    if (off) { for (const l of this.lights) if (l !== lent) l.intensity = 0; return; }
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = 0.2;
      this.near.length = 0;
      const ci = Math.floor(focus.x / 64), cj = Math.floor(focus.z / 64);
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const k of this.cells.get(`${i},${j}`) ?? []) {
        const p = this.lamps[k]!;
        this.near.push({ d: Math.hypot(p.x - focus.x, p.z - focus.z), i: k });
      }
      this.near.sort((a, b) => a.d - b.d);
    }
    this.lit.length = 0;
    for (let n = 0; n < this.lights.length; n++) {
      const l = this.lights[n]!, hit = this.near[n];
      if (l === lent) continue;
      if (!hit) { l.intensity = 0; continue; }
      const p = this.lamps[hit.i]!;
      // (just under the bulb, so the head it hangs from doesn't cut it off)
      l.position.set(p.x, p.y - 0.3, p.z);
      // (full within 30 m, gone by 62: a lamp that's about to lose its light has already dimmed)
      const t = THREE.MathUtils.clamp((62 - Math.hypot(p.x - focus.x, p.z - focus.z)) / 32, 0, 1);
      const s = t * t * (3 - 2 * t);
      // (a low one, on a gate or over a shop, is a small lamp: a street lamp's light a metre from a wall burns it white;
      // and indoors the ones just outside don't shine in through the walls)
      const tall = Math.min(1, Math.max(0.1, ((p.y - p.g) / 7) ** 2));
      l.intensity = 150 * night * s * tall * (1 - this.indoors * THREE.MathUtils.clamp((24 - hit.d) / 10, 0, 1));
      this.lit.push({ i: hit.i, t: s });
    }
    if (camera) this.drawAll(dt, camera, viewHeight);
  }

  private lentOut = false;
  /** the borrowed light over in its room, or back as the others are */
  private lendOut(l: THREE.PointLight | null): void {
    if (l) { const at = this.lend!; l.position.set(at.x, at.y, at.z); l.intensity = at.i; if (!this.lentOut) { l.color.set("#ffe2b8"); l.distance = 7; l.decay = 1.6; } }
    else if (this.lentOut) { const b = this.lights[this.lights.length - 1]!; b.color.copy(this.uniforms.uColor.value); b.distance = 46; b.decay = 1.7; }
    this.lentOut = !!l;
  }

  /** every lamp in range lit: its pool on the ground, its head's glow */
  private drawAll(dt: number, camera: THREE.PerspectiveCamera, viewHeight: number): void {
    const R = this.options.range, max = this.options.max, eye = camera.position;
    this.uniforms.uScale.value = viewHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    const pool = this.poolAttr.array as Float32Array;
    // Which lamps are in range, and where their pools and glows are drawn: worked out again only
    // now and then (twice a second), all of it at once; between times only the few lamps whose real
    // light is coming or going change (their pools give way to it), so a whole city's lamps cost
    // next to nothing a frame.
    this.far -= dt;
    const fresh = this.far <= 0;
    if (fresh) {
      this.far = 0.5;
      const list = this.inRange;
      list.length = 0;
      const c0 = Math.floor((eye.x - R) / 512), c1 = Math.floor((eye.x + R) / 512), r0 = Math.floor((eye.z - R) / 512), r1 = Math.floor((eye.z + R) / 512);
      for (let cx = c0; cx <= c1; cx++) for (let cz = r0; cz <= r1; cz++) for (const k of this.farCells.get(`${cx},${cz}`) ?? []) {
        const p = this.lamps[k]!, d = Math.hypot(p.x - eye.x, p.z - eye.z);
        if (d < R) list.push({ d, i: k });
      }
      if (list.length > max) { list.sort((a, b) => a.d - b.d); list.length = max; }
      const gp = this.glowPos.array as Float32Array, gk = this.glowK.array as Float32Array;
      this.slot.clear();
      let n = 0;
      for (const { i, d } of list) {
        const p = this.lamps[i]!;
        // (fading out over the last fifth of the range, so the edge of it never shows)
        const edge = THREE.MathUtils.clamp((R - d) / (R * 0.2), 0, 1);
        // (raised a little off the ground, over the kerbs and the paving)
        _m.makeScale(p.r, 1, p.r).setPosition(p.x, p.g + 0.3, p.z);
        this.pools.setMatrixAt(n, _m);
        pool[n * 4 + 3] = edge;
        this.edge[n] = edge;
        // (the glow is on the bulb itself: a lamp's head is written down where its bulb is)
        gp[n * 3] = p.x; gp[n * 3 + 1] = p.y; gp[n * 3 + 2] = p.z;
        gk[n] = edge;
        this.slot.set(i, n);
        n++;
      }
      this.pools.count = n;
      this.pools.instanceMatrix.clearUpdateRanges();
      this.pools.instanceMatrix.needsUpdate = true;
      this.poolAttr.clearUpdateRanges();
      this.poolAttr.needsUpdate = true;
      this.glowPos.clearUpdateRanges();
      this.glowPos.needsUpdate = true;
      this.glowK.clearUpdateRanges();
      this.glowK.needsUpdate = true;
      this.glows.geometry.setDrawRange(0, n);
      this.stats.drawn = n;
      this.shaded.length = 0;
    }
    // (a lamp with a real light: its pool gives way to that light as it comes up, and back as it goes)
    // (just those few written again; the frame it was all worked out again, it all goes up anyway)
    let touched = false;
    for (const n of this.shaded) { pool[n * 4 + 3] = this.edge[n]!; if (!fresh) this.poolAttr.addUpdateRange(n * 4 + 3, 1); touched = true; }
    this.shaded.length = 0;
    for (const l of this.lit) {
      const n = this.slot.get(l.i);
      if (n === undefined) continue;
      pool[n * 4 + 3] = this.edge[n]! * (1 - l.t);
      if (!fresh) this.poolAttr.addUpdateRange(n * 4 + 3, 1);
      this.shaded.push(n);
      touched = true;
    }
    if (touched) this.poolAttr.needsUpdate = true;
  }
}

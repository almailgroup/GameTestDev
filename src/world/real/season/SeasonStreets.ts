import * as THREE from "three";
import { ENV } from "../../env/shared";
import { isRamadan } from "../../life/season";
import { Kit } from "../../kit/Kit";
import type { StreetLife } from "../streetsBuilder";
import { F, STRIDE } from "../flora/catalog";
import type { ArchSpot } from "./arches";
import { arch, HUES, railCrescent, railLantern } from "./shapes";

/**
 * The streets dressed for the season (world/life/season.ts), tile by tile round you: the lit arches over the
 * main streets (arches.ts says where), and on some balconies strings of little bulbs, lanterns hung out on
 * hooks and lit crescents. With the season off there's nothing: not a mesh, not a point, not a loop.
 *
 * What's put up stays put: where, and which, goes by the building's own number, so a street has the same
 * lights every night. The bulbs are one draw a tile (their glow after dark, the little glass ones by day),
 * the lanterns and crescents one draw each for the nearest of them, an arch one of its own; a phone has fewer
 * of each, and not so far.
 */
type Tile = { key: string; ready: boolean; dist: number; spots: { rails: number[] } | null; laid?: StreetLife | null };
export interface SeasonWorld { lifeTiles(): Iterable<Tile> }
export interface SeasonSolids { addBoxes(boxes: { size: { x: number; y: number; z: number }; pos: { x: number; y: number; z: number }; yaw: number }[], o?: { friction?: number }): unknown; remove(body: never): void }
export interface SeasonOptions {
  scene: THREE.Scene; world: SeasonWorld; mobile: boolean;
  /** what a tile has planted, by model (null: not in yet): no arch goes up through a palm */
  trees?: ((key: string) => readonly ArrayLike<number>[] | null) | null;
  lamps?: { addGroup(key: string, flat: ArrayLike<number>, ground: undefined, kind: "post", glow: boolean): void; removeGroup(key: string): void } | null;
  /** (as the crowd sees them too: FootMap.tap) */
  solids?: SeasonSolids | null;
}

/** how far off the bulbs are seen, m; and the lanterns; how many of those at once */
const FAR = { desktop: { bulbs: 420, hung: 130, most: 150, gap: 0.2 }, phone: { bulbs: 200, hung: 70, most: 50, gap: 0.34 } } as const;

/** this many balconies are done in a frame */
const SOME = 120;
/** shapes of arches kept, at most, before those not up anywhere are let go */
const KEPT = 160;

export type RailWear = { kind: "swag" | "drops" | "lantern" | "crescent" | null; hue: number };
const frac = (x: number) => x - Math.floor(x);
/** What a balcony has on: by its building's number and its own (blocks/draw.ts `rails`). More than half the buildings have made an evening of it; on the others a flat here and there has. */
export function wears(house: number, own: number): RailWear {
  const h = frac(Math.sin(house * 12.9898) * 43758.5453), o = frac(Math.sin(house * 3.71 + own * 78.233) * 24634.6345), k = frac(o * 97.3 + h * 3.1);
  if (o > (h < 0.56 ? 0.78 : 0.2)) return { kind: null, hue: 0 };
  // (mostly warm white; a colour here and there)
  return { kind: k < 0.42 ? "swag" : k < 0.62 ? "drops" : k < 0.88 ? "lantern" : "crescent", hue: frac(o * 31.7) < 0.6 ? 0 : 1 + Math.floor(frac(o * 53.9) * (HUES.length - 1)) };
}

/** The bulbs along one rail: x, y, z, hue each, a hand's breadth out from it; `gap` m apart. */
export function bulbs(r: ArrayLike<number>, i: number, w: RailWear, gap: number, out: number[], wires: number[]): void {
  const ax = r[i]!, az = r[i + 1]!, bx = r[i + 2]!, bz = r[i + 3]!, top = r[i + 4]!, L = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz * 0.06, nz = ux * 0.06;
  const at = (s: number, y: number): [number, number, number] => [ax + ux * s + nx, y, az + uz * s + nz];
  let was: [number, number, number] | null = null;
  const wire = (p: [number, number, number]): void => { if (was) wires.push(...was, ...p); was = p; };
  if (w.kind === "drops") {
    // (a line along the rail, and short ones let down from it, no two next to each other as long)
    const n = Math.max(3, Math.round(L / (gap * 1.7)));
    for (let k = 0; k <= n; k++) {
      const s = 0.04 + (L - 0.08) * k / n, long = 2 + (k * 5 + r[i + 6]!) % 4;
      wire(at(s, top - 0.03));
      const from = was!;
      for (let d = 0; d < long; d++) out.push(...at(s, top - 0.07 - d * gap * 0.8), w.hue);
      wires.push(...from, ...at(s, top - 0.07 - (long - 1) * gap * 0.8));
    }
    return;
  }
  // (hung from the rail in loops)
  const loops = Math.max(1, Math.round(L / 1.15)), sag = w.kind === "swag" ? 0.26 : 0.1, n = Math.max(4, Math.round(L / loops / gap)) * loops;
  for (let k = 0; k <= n; k++) { const t = k / n, u = t * loops % 1, p = at(0.03 + (L - 0.06) * t, top - 0.03 - (t === 1 ? 0 : 4 * sag * u * (1 - u))); wire(p); out.push(p[0], p[1] - 0.025, p[2], w.hue); }
}

const VERT = /* glsl */ `
attribute vec3 aHue;
uniform float uScale, uRange, uTime, uFine;
varying vec3 vHue;
varying float vK, vGlass;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  float d = max(-mvPosition.z, 0.1), s = 0.24 * uScale / d, least = 3.0 * uFine;
  // (each breathes a little, slowly, on its own: nothing blinks)
  float own = fract(sin(dot(position.xz, vec2(12.9898, 78.233))) * 43758.5453);
  vK = (0.84 + 0.16 * sin(uTime * (0.5 + own * 0.7) + own * 40.0)) * (1.0 - smoothstep(uRange * 0.55, uRange, d));
  // (smaller than a dot: only as bright as its real size there)
  vK *= pow(min(1.0, s / least), 0.55);
  vGlass = 1.0 - smoothstep(14.0, 34.0, d);
  vHue = aHue;
  gl_Position = vK > 0.004 ? projectionMatrix * mvPosition : vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = clamp(s, least, 44.0 * uFine);
  #include <fog_vertex>
}`;
const FRAG = /* glsl */ `
uniform float uNight;
uniform vec3 uSun, uSky;
varying vec3 vHue;
varying float vK, vGlass;
#include <fog_pars_fragment>
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  // a small hard bulb, and round it its glow; by day the glass alone
  float core = 1.0 - smoothstep(0.02, 0.07, r2), halo = max(0.0, exp(-r2 * 5.0) - 0.0067);
  float keep = 1.0;
  #ifdef USE_FOG
  keep = 1.0 - fogAmount();
  #endif
  vec3 glow = (vHue * halo * 1.5 + vec3(1.0, 0.95, 0.86) * core * 1.3) * (vK * uNight);
  float a = core * vGlass * (1.0 - uNight) * 0.9;
  gl_FragColor = vec4((glow + mix(vec3(0.75), vHue, 0.4) * (uSun * 0.25 + uSky * 0.6) * a) * keep, a * keep);
}`;

/** how wide the trees are in the way, m from their middles */
const WIDE: readonly [number, number][] = [[F["date-palm-juvenile"], 2], [F["date-palm-adult"], 3.1], [F["date-palm-old"], 3.1], [F["date-palm-dead"], 1.5], [F["fan-palm-adult"], 2], [F["fan-palm-old"], 2], [F["canary-palm"], 3.4], [F["tamarisk-adult"], 1.6], [F["tamarisk-old"], 2.2], [F.fig, 1.8], [F.bauhinia, 2.4], [F.frangipani, 1.5]];
/** Of the places an arch could stand, the first with no tree in its way (its line from foot to foot, and the crown's width either side of it); null: there's none. */
export function clearSpot(a: ArchSpot, planted: readonly ArrayLike<number>[]): ArchSpot | null {
  const near: [number, number, number][] = [];
  for (const [m, r] of WIDE) { const p = planted[m]; if (p) for (let k = 0; k + 5 < p.length; k += STRIDE) if (Math.abs(p[k]! - a.x) < a.w / 2 + 16 && Math.abs(p[k + 2]! - a.z) < a.w / 2 + 16) near.push([p[k]!, p[k + 2]!, r * p[k + 4]!]); }
  for (const s of [a, ...(a.or ?? [])]) {
    const c = Math.cos(s.yaw), n = -Math.sin(s.yaw);
    if (near.every(([x, z, r]) => { const u = Math.max(-s.w / 2, Math.min(s.w / 2, (x - s.x) * c + (z - s.z) * n)); return Math.hypot(x - s.x - c * u, z - s.z - n * u) > r + 0.5; })) return s;
  }
  return null;
}

interface Up { rails: number[] | null; arches: ArchSpot[] | null; meshes: THREE.Mesh[]; body: unknown; points: THREE.Points | null; wires: THREE.LineSegments | null; hung: { kind: "lantern" | "crescent"; hue: number; x: number; y: number; z: number; yaw: number }[] }

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _up = new THREE.Vector3(0, 1, 0);

export class SeasonStreets {
  private readonly group = new THREE.Group();
  private readonly tiles = new Map<string, Up>();
  private readonly shapes = new Map<string, THREE.BufferGeometry>();
  private bulbMat: THREE.ShaderMaterial | null = null;
  private wireMat: THREE.LineBasicMaterial | null = null;
  private hung: THREE.InstancedMesh[] = [];
  /** what's still to be made, a little a frame: an arch, a stretch of balconies */
  private readonly jobs: (() => void)[] = [];
  private look = 0;
  private hx = NaN;
  private hz = NaN;
  private stale = true;
  private on = false;
  private time = 0;
  private readonly far: { bulbs: number; hung: number; most: number; gap: number };
  readonly stats = { arches: 0, bulbs: 0, hung: 0, tiles: 0 };

  constructor(private readonly o: SeasonOptions) {
    this.far = o.mobile ? FAR.phone : FAR.desktop;
    this.group.name = "the season's lights";
    this.group.matrixAutoUpdate = false;
  }

  /** Once a frame. */
  update(focus: { x: number; z: number }, dt: number): void {
    const want = isRamadan();
    if (!want) { if (this.on) this.clear(); return; }
    if (!this.on) { this.on = true; this.o.scene.add(this.group); }
    this.time = (this.time + dt) % 4096;
    if (this.bulbMat) this.bulbMat.uniforms.uTime!.value = this.time;
    if (this.jobs.length) { this.jobs.shift()!(); if (!this.jobs.length) this.count(); return; }
    if ((this.look -= dt) > 0) return;
    this.look = 0.12;
    // (a tile a time: what's new of the nearest that has something new)
    const here = new Set<string>();
    let next: Tile | null = null;
    for (const t of this.o.world.lifeTiles()) {
      here.add(t.key);
      const u = this.tiles.get(t.key);
      // (the arches wait for the trees)
      const news = t.ready && (!u || u.arches !== (t.laid?.arches ?? null) && !!this.planted(t.key) || u.rails !== (t.spots?.rails ?? null));
      if (news && (!next || t.dist < next.dist)) next = t;
      if (u?.points) u.points.visible = t.dist < this.far.bulbs;
      if (u?.wires) u.wires.visible = t.dist < 40;
    }
    for (const [key, u] of this.tiles) if (!here.has(key)) { this.down(key, u); this.tiles.delete(key); this.stale = true; }
    if (this.shapes.size > KEPT) this.forget();
    if (next) this.put(next);
    if (this.stale || Math.hypot(focus.x - this.hx, focus.z - this.hz) > 14) this.hang(focus);
  }

  /** the arches of streets long left behind: their shapes let go */
  private forget(): void {
    const used = new Set<unknown>(this.hung.map(m => m.geometry));
    for (const u of this.tiles.values()) for (const m of u.meshes) used.add(m.geometry);
    for (const [k, g] of this.shapes) if (!used.has(g)) { g.dispose(); this.shapes.delete(k); }
  }

  private put(t: Tile): void {
    let u = this.tiles.get(t.key);
    if (!u) this.tiles.set(t.key, u = { rails: null, arches: null, meshes: [], body: null, points: null, wires: null, hung: [] });
    const arches = t.laid?.arches ?? null, rails = t.spots?.rails ?? null;
    if (u.arches !== arches && this.planted(t.key)) { this.archesDown(t.key, u); u.arches = arches; if (arches?.length) this.archesUp(t.key, u, arches); }
    if (u.rails !== rails) { this.railsDown(u); u.rails = rails; if (rails?.length) this.railsUp(t.key, u, rails); }
    this.count();
  }

  private planted(key: string): readonly ArrayLike<number>[] | null { return this.o.trees ? this.o.trees(key) : []; }

  private shape(key: string, build: (k: Kit) => void): THREE.BufferGeometry {
    let g = this.shapes.get(key);
    if (!g) { this.shapes.set(key, g = Kit.geometry(build)); g.computeBoundingSphere(); g.computeBoundingBox(); }
    return g;
  }

  private archesUp(key: string, u: Up, list: ArchSpot[]): void {
    const boxes: Parameters<SeasonSolids["addBoxes"]>[0] = [], lamps: number[] = [];
    const planted = this.planted(key)!;
    for (const one of list) this.jobs.push(() => {
      const a = u.arches === list && clearSpot(one, planted);
      if (!a) return;
      const m = new THREE.Mesh(this.shape(`arch ${a.w} ${a.look % 420}`, k => arch(k, a.w, a.look % 420)), Kit.material());
      m.position.set(a.x, Math.min(a.ya, a.yb), a.z); m.rotation.y = a.yaw; m.updateMatrix(); m.updateMatrixWorld(true); m.matrixAutoUpdate = false;
      m.name = "a lit arch"; m.castShadow = !this.o.mobile;
      this.group.add(m); u.meshes.push(m);
      const cx = Math.cos(a.yaw), cz = -Math.sin(a.yaw), y = m.position.y;
      for (const s of [-0.5, 0.5]) { const x = a.x + cx * a.w * s, z = a.z + cz * a.w * s; boxes.push({ size: { x: 0.5, y: 3.4, z: 0.4 }, pos: { x, y: y + 1.6, z }, yaw: a.yaw }); }
      // (what it lights: the road under it, softly)
      for (const s of a.w > 20 ? [-0.27, 0.27] : [0]) lamps.push(a.x + cx * a.w * s, y + 7.2, a.z + cz * a.w * s);
    });
    this.jobs.push(() => {
      if (u.arches !== list || !boxes.length) return;
      u.body = this.o.solids?.addBoxes(boxes, { friction: 0.6 }) ?? null;
      // (no glow of its own: the arch is what's seen to be lit)
      this.o.lamps?.addGroup(`season ${key}`, lamps, undefined, "post", false);
    });
  }
  private archesDown(key: string, u: Up): void {
    for (const m of u.meshes) this.group.remove(m);
    u.meshes.length = 0;
    if (u.body) this.o.solids?.remove(u.body as never);
    if (u.arches?.length) this.o.lamps?.removeGroup(`season ${key}`);
    u.body = null; u.arches = null;
  }

  private railsUp(key: string, u: Up, r: number[]): void {
    const at: number[] = [], wires: number[] = [];
    for (let from = 0; from < r.length; from += SOME * 7) this.jobs.push(() => { if (u.rails === r) for (let i = from; i + 6 < r.length && i < from + SOME * 7; i += 7) {
      const w = wears(r[i + 5]!, r[i + 6]!);
      if (!w.kind || (this.o.mobile && r[i + 6]! % 3 === 0)) continue;
      const ax = r[i]!, az = r[i + 1]!, dx = r[i + 2]! - ax, dz = r[i + 3]! - az, L = Math.hypot(dx, dz);
      if (L < 0.8) continue;
      if (w.kind === "swag" || w.kind === "drops") { bulbs(r, i, w, this.far.gap, at, wires); continue; }
      const yaw = Math.atan2(-dz, dx), n = w.kind === "lantern" && L > 2.2 ? 2 : 1;
      for (let k = 0; k < n; k++) { const t = n === 1 ? 0.5 : 0.16 + 0.68 * k; u.hung.push({ kind: w.kind, hue: (w.hue + k) % HUES.length, x: ax + dx * t, y: r[i + 4]!, z: az + dz * t, yaw }); }
    } });
    this.jobs.push(() => { if (u.rails === r) { this.stale = true; if (at.length) this.string(key, u, at, wires); } });
  }

  /** the bulbs and their wires, as they're drawn */
  private string(key: string, u: Up, at: number[], wires: number[]): void {
    const n = at.length / 4, pos = new Float32Array(n * 3), hue = new Uint8Array(n * 3), c = new THREE.Color();
    // (in numbers near nought, about the first of them)
    const ox = at[0]!, oz = at[2]!;
    for (let i = 0; i < n; i++) {
      pos[i * 3] = at[i * 4]! - ox; pos[i * 3 + 1] = at[i * 4 + 1]!; pos[i * 3 + 2] = at[i * 4 + 2]! - oz;
      const h = at[i * 4 + 3]!;
      c.set(h === 0 ? "#ffb861" : HUES[h]![i % 3 === 2 ? 1 : 0]!);
      hue[i * 3] = c.r * 255; hue[i * 3 + 1] = c.g * 255; hue[i * 3 + 2] = c.b * 255;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aHue", new THREE.BufferAttribute(hue, 3, true));
    g.computeBoundingSphere();
    const p = u.points = new THREE.Points(g, this.bulbStuff());
    p.position.set(ox, 0, oz); p.updateMatrix(); p.updateMatrixWorld(true); p.matrixAutoUpdate = false; p.renderOrder = 4; p.raycast = () => {}; p.name = `strings of lights ${key}`;
    const size = new THREE.Vector2();
    p.onBeforeRender = (R, _s2, cam) => { const h = R.getRenderTarget()?.height ?? R.getDrawingBufferSize(size).y, U = this.bulbMat!.uniforms; U.uScale!.value = h / 2 * cam.projectionMatrix.elements[5]!; U.uFine!.value = Math.max(1, h / 1080); };
    this.group.add(p);
    const wg = new THREE.BufferGeometry(), wp = new Float32Array(wires.length);
    for (let i = 0; i < wires.length; i += 3) { wp[i] = wires[i]! - ox; wp[i + 1] = wires[i + 1]!; wp[i + 2] = wires[i + 2]! - oz; }
    wg.setAttribute("position", new THREE.BufferAttribute(wp, 3));
    const l = u.wires = new THREE.LineSegments(wg, this.wireStuff());
    l.position.copy(p.position); l.updateMatrix(); l.updateMatrixWorld(true); l.matrixAutoUpdate = false; l.raycast = () => {}; l.visible = false; l.name = `their wires ${key}`;
    this.group.add(l);
  }
  private railsDown(u: Up): void {
    for (const m of [u.points, u.wires]) if (m) { this.group.remove(m); m.geometry.dispose(); }
    u.points = u.wires = null; u.hung.length = 0; u.rails = null;
  }

  private bulbStuff(): THREE.ShaderMaterial {
    return this.bulbMat ??= new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, toneMapped: false, fog: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uNight: ENV.night, uSun: ENV.lightCol, uSky: ENV.lightSky, uScale: { value: 500 }, uFine: { value: 1 }, uRange: { value: this.far.bulbs }, uTime: { value: 0 } },
    });
  }
  /** (seen only from close to: they fade out by forty metres) */
  private wireStuff(): THREE.LineBasicMaterial {
    if (this.wireMat) return this.wireMat;
    const m = this.wireMat = new THREE.LineBasicMaterial({ color: "#23211e", transparent: true, opacity: 0.8, depthWrite: false });
    m.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying float vOff;").replace("#include <fog_vertex>", "#include <fog_vertex>\nvOff = -mvPosition.z;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vOff;").replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.a *= 1.0 - smoothstep(12.0, 40.0, vOff);");
    };
    m.customProgramCacheKey = () => "seasonWires";
    return m;
  }

  /** The lanterns and crescents nearest you. */
  private hang(at: { x: number; z: number }): void {
    this.stale = false; this.hx = at.x; this.hz = at.z;
    if (!this.hung.length) {
      const make = (g: THREE.BufferGeometry, name: string) => { const m = new THREE.InstancedMesh(g, Kit.material(), this.far.most); m.count = 0; m.frustumCulled = false; m.castShadow = false; m.name = name; this.group.add(m); return m; };
      this.hung = [...HUES.map((_, h) => make(this.shape(`lantern ${h}`, k => railLantern(k, h)), "lanterns on the balconies")), make(this.shape("crescent", railCrescent), "crescents on the balconies")];
    }
    const near: { d: number; q: Up["hung"][number] }[] = [];
    for (const u of this.tiles.values()) for (const q of u.hung) { const d = Math.hypot(q.x - at.x, q.z - at.z); if (d < this.far.hung) near.push({ d, q }); }
    near.sort((a, b) => a.d - b.d);
    const n = this.hung.map(() => 0);
    for (const { q } of near.slice(0, this.far.most)) {
      const i = q.kind === "crescent" ? HUES.length : q.hue;
      _q.setFromAxisAngle(_up, q.yaw);
      this.hung[i]!.setMatrixAt(n[i]!++, _m.compose(_p.set(q.x, q.y, q.z), _q, _s));
    }
    this.hung.forEach((m, i) => { m.count = n[i]!; m.visible = n[i]! > 0; m.instanceMatrix.needsUpdate = true; });
    this.stats.hung = near.length;
  }

  private count(): void {
    const s = this.stats;
    s.arches = 0; s.bulbs = 0; s.tiles = this.tiles.size;
    for (const u of this.tiles.values()) { s.arches += u.meshes.length; s.bulbs += u.points?.geometry.getAttribute("position").count ?? 0; }
  }
  private down(key: string, u: Up): void { this.archesDown(key, u); this.railsDown(u); }

  /** The season's over: all of it down. */
  private clear(): void {
    this.on = false; this.stale = true; this.jobs.length = 0; this.hx = NaN;
    for (const [key, u] of this.tiles) this.down(key, u);
    this.tiles.clear();
    for (const m of this.hung) { this.group.remove(m); m.dispose(); }
    this.hung = [];
    for (const g of this.shapes.values()) g.dispose();
    this.shapes.clear();
    this.o.scene.remove(this.group);
    this.count(); this.stats.hung = 0;
  }
  dispose(): void { if (this.on) this.clear(); this.bulbMat?.dispose(); this.wireMat?.dispose(); }
}

import * as THREE from "three";
import { LAMPS, LampMap, lampPower, lampReach, type LampKind, type LampMapOptions, type LampSource } from "./lampMap";

/**
 * The street lamps at night: every one of them lit, all the time, however far.
 *
 * - Their light, on the road, the walls, the cars and the people, is one map of the ground that every
 *   material reads (lampMap.ts): the same at ten metres and at three kilometres, so a street doesn't
 *   light up as you come to it.
 * - Each lamp's head glows: a point a lamp, all of them in one draw, in a buffer that's only touched
 *   when lamps come or go. (Far off the lamp itself isn't drawn, the world keeps only the big things
 *   there; its glow is.)
 */

/**
 * How a small lamp's glow (a gate's, a shop's) is less seen the further off it is: from how far to how far, m, and what's left of
 * it. They're most of a district's lamps; as bright as a street lamp's all the way they made one white band of the horizon, where
 * the houses that hide them near by aren't drawn. (All of it nearer than that ring, so nothing changes as the houses come.)
 */
const FAINT = { from: 200, to: 800, left: 0.15 } as const;

const GLOW_VERT = /* glsl */ `
attribute float aK; // 0: none, 1: a street lamp's glow, 2: a small lamp's
uniform float uScale, uSize, uLeast, uRange;
varying float vK;
varying float vSize;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  // (fading out over the last fifth of the range, so the edge of it never shows)
  float off = distance(position.xz, cameraPosition.xz);
  vK = min(aK, 1.0) * clamp((uRange - off) / (uRange * 0.2), 0.0, 1.0);
  if (aK > 1.5) vK *= mix(1.0, ${FAINT.left.toFixed(2)}, smoothstep(${FAINT.from.toFixed(1)}, ${FAINT.to.toFixed(1)}, off));
  // (a lamp head's glow is about a metre and a half across; never less than a couple of the screen's dots)
  float s = 1.6 * uSize * uScale / max(-mvPosition.z, 0.1);
  // (drawn a little nearer the eye than the bulb it's on, so the lamp's own head, the bulb sits in,
  // doesn't hide the glow coming off it: it still goes behind anything that really stands in front)
  float eye = length(mvPosition.xyz);
  mvPosition.xyz *= max(eye - 0.6 * uSize, 0.05) / max(eye, 0.05);
  gl_Position = vK > 0.0 ? projectionMatrix * mvPosition : vec4(2.0, 2.0, 2.0, 1.0);
  vSize = s / uLeast;
  gl_PointSize = clamp(s, uLeast, 48.0 * uSize);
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
  float far = clamp(2.0 / max(vSize, 1.0), 0.0, 1.0);
#ifdef USE_FOG
  float fogF = fogAmount();
#else
  float fogF = 0.0;
#endif
  gl_FragColor = vec4(uColor * ((0.5 + 0.9 * far) * a * vK * uNight * (1.0 - fogF * 0.85)), 1.0);
}`;

export interface NightLightsOptions {
  /** how far lamps are seen lit, m */
  range: number;
  /** the map of their light (null: these only glow) */
  map: LampMapOptions | null;
  /** their glow's colour (a street lamp's warm white unless said) */
  color?: string;
  /** how big a head's glow is, × a street lamp's (a stadium's floodlight: several) */
  size?: number;
}

/** the map of the lamps' light: how fine, and how far (`range`: as far as they're seen; never so coarse that a street's lamps run together) */
export function lampMapFor(mobile: boolean, range: number): LampMapOptions {
  const size = mobile ? 640 : 1024;
  return { size, near: mobile ? 2 : 1.5, far: Math.min(12, Math.max(4, Math.ceil((range * 2.1) / size * 2) / 2)), share: mobile ? 400 : 1200 };
}

/** how high what a lamp stands on is: the ground at (x, z), or a deck, a terrace or a roof there under the lamp's own height y */
export type LampGround = (x: number, z: number, y: number) => number;

/** the lamps by 512 m square, to find those round a place */
const CELL = 512;
/**
 * In the map's far half small lamps that stand together, one after another in their tile's list (the two pillars of a door, two
 * shops side by side), are one, as strong as all of them, in the middle of them: no further from it than this, m. (Its texels are
 * 8 m wide or more, and four fifths of a district's lamps are small ones: a third fewer of all to draw, the same light.)
 */
const TOGETHER = 3;
/** a small lamp: one whose light goes less far than this, m (a street lamp's goes 35) */
const SMALL = 24;
const cellOf = (x: number, z: number): number => (Math.floor(x / CELL) + 32768) * 65536 + Math.floor(z / CELL) + 32768;

/** the spare places a stretch of the glows' buffers may take in, sent to the card with those that changed */
const GAP = 32;

/** fewer free places than this among the lamps aren't worth moving any for */
const TIDY = 1024;

/** a lamp as the map's drawn from it: x, z, height, reach, power */
function written(x: number, y: number, z: number, ground: LampGround | undefined, kind: LampKind): [number, number, number, number, number] {
  const h = Math.max(1.5, y - (ground ? ground(x, z, y) : y - 7.6));
  // (just under the bulb, so the head it hangs from doesn't shade it)
  return [x, z, y - 0.3, lampReach(h, kind), lampPower(h, kind)];
}

export class NightLights implements LampSource {
  /** every lamp, by number: x, z, height, reach, power (what the map's drawn from; see lampMap.ts) */
  data = new Float32Array(0);
  private count = 0;
  /** the lamps that come and go together, by key */
  private readonly groups = new Map<string, number[]>();
  /** which places hold a lamp, up to `count` (the glows are drawn that far); how many of those don't; none's free under `low` */
  private used = new Uint8Array(0);
  private free = 0;
  private low = 0;
  /** lamps have gone since it was last seen that few places are free */
  private untidy = false;
  private readonly cells = new Map<number, number[]>();
  /** each square's lamps as the map takes them, for its near half and for its far one: made again (not changed) when its lamps change */
  private readonly lists = [new Map<number, Float32Array>(), new Map<number, Float32Array>()] as const;
  /** the squares whose far list is to be made again */
  private readonly due = new Set<number>();
  readonly glows: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly map: LampMap | null;
  /** 1: you're in a building (0: you're not): the lamps just outside don't shine in through its walls */
  indoors = 0;
  /** the lamp of the room you're in, by day or by night (null: you're not in one, or it's dark) */
  lend: { x: number; y: number; z: number; i: number } | null = null;
  readonly stats = { lamps: 0 };

  constructor(scene: THREE.Scene, readonly options: NightLightsOptions) {
    this.map = options.map ? new LampMap(options.map) : null;
    const mat = new THREE.ShaderMaterial({
      vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, fog: true,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uColor: { value: new THREE.Color(options.color ?? "#ffc98a") }, uNight: { value: 0 },
        uScale: { value: 500 }, uSize: { value: options.size ?? 1 }, uLeast: { value: 1.5 }, uRange: { value: options.range },
      },
    });
    this.glows = new THREE.Points(new THREE.BufferGeometry(), mat);
    this.glows.name = "lamp glow";
    this.glows.frustumCulled = false;
    this.glows.renderOrder = 3;
    this.glows.raycast = () => {};
    this.room(256);
    scene.add(this.glows);
  }

  /** room for `n` lamps */
  private room(n: number): void {
    const had = this.data.length / 5;
    if (n <= had) return;
    const size = Math.max(n, had * 2), g = this.glows.geometry;
    const pos = new Float32Array(size * 3), k = new Float32Array(size), data = new Float32Array(size * 5), used = new Uint8Array(size);
    data.set(this.data);
    used.set(this.used);
    this.used = used;
    if (had) { pos.set(g.getAttribute("position").array as Float32Array); k.set(g.getAttribute("aK").array as Float32Array); }
    this.data = data;
    // (a new geometry: an attribute's buffer on the card can't grow)
    const next = new THREE.BufferGeometry();
    next.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    next.setAttribute("aK", new THREE.BufferAttribute(k, 1));
    next.setDrawRange(0, this.count);
    this.glows.geometry = next;
    g.dispose();
  }

  /**
   * More lamps: x, y, z of each head's bulb (where its light comes from); `ground` says how high what it stands on is (without it,
   * that's taken as 7.6 m below the head, a street lamp's height). `glow`: does its head glow? (Lamps whose glow another layer draws don't.)
   * `kind`: what they're on (lampMap.ts `LampKind`).
   */
  add(list: [number, number, number][], ground?: LampGround, glow = true, kind: LampKind = "post"): void {
    this.room(this.count + Math.max(0, list.length - this.free));
    this.touched(list.map(p => this.place(p[0], p[1], p[2], ground, glow, kind)));
  }

  /**
   * Lamps that come and go together (a streamed tile's): x, y, z of each head's bulb, flat. Again
   * under the same key, they replace the ones there were. (The very same lamps, as when a far tile comes near and its
   * posts are put up: nothing's touched, and the map isn't drawn again for them.) `glow`: as `add`'s.
   */
  addGroup(key: string, flat: ArrayLike<number>, ground?: LampGround, kind: LampKind = "post", glow = true): void {
    if (this.stands(key, flat, ground, kind)) return;
    this.removeGroup(key);
    this.room(this.count + Math.max(0, flat.length / 3 - this.free));
    const ids: number[] = [];
    for (let k = 0; k + 2 < flat.length; k += 3) ids.push(this.place(flat[k]!, flat[k + 1]!, flat[k + 2]!, ground, glow, kind));
    this.groups.set(key, ids);
    this.touched(ids);
  }

  /** a group's lamps out */
  removeGroup(key: string): void {
    const ids = this.groups.get(key);
    if (!ids) return;
    this.groups.delete(key);
    const gone = new Set(ids), done = new Set<number>(), glow = this.glows.geometry.getAttribute("aK").array as Float32Array;
    for (const i of ids) {
      const c = cellOf(this.data[i * 5]!, this.data[i * 5 + 1]!);
      if (!done.has(c)) {
        done.add(c);
        const left = this.cells.get(c)?.filter(k => !gone.has(k));
        if (left?.length) this.cells.set(c, left); else this.cells.delete(c);
      }
      glow[i] = 0;
    }
    for (const i of ids) this.leave(i);
    this.trim();
    this.untidy = true;
    this.touched(ids);
  }

  /** the lowest free place, taken */
  private take(): number {
    if (!this.free) { this.used[this.count] = 1; return this.count++; }
    while (this.used[this.low]) this.low++;
    this.used[this.low] = 1;
    this.free--;
    return this.low++;
  }

  private leave(i: number): void {
    this.used[i] = 0;
    this.free++;
    if (i < this.low) this.low = i;
  }

  /** the free places at the end aren't drawn any more */
  private trim(): void {
    while (this.count && !this.used[this.count - 1]) { this.count--; this.free--; }
    this.low = Math.min(this.low, this.count);
  }

  /**
   * Out of a district dense with lamps, the places it had are free, and the glows are drawn as far as the last one that isn't:
   * the group that has it goes down into the free ones, a few hundred lamps a frame, till few are left between. (The same lamps in
   * other places: the map of their light, made from copies, isn't touched.)
   */
  private tidy(): void {
    if (!this.untidy) return;
    let ids: number[] | null = null;
    if (this.free >= Math.max(TIDY, this.count / 8)) for (const g of this.groups.values()) if (g.includes(this.count - 1)) { ids = g; break; }
    if (!ids) { this.untidy = false; return; }
    const g = this.glows.geometry, pos = g.getAttribute("position").array as Float32Array, k = g.getAttribute("aK").array as Float32Array, d = this.data, to = new Map<number, number>();
    // (the last of them first, each into the lowest free place, as long as that's a lower one)
    for (const i of [...ids].sort((a, b) => b - a)) {
      if (!this.free || to.size === 256) break;
      while (this.used[this.low]) this.low++;
      if (this.low >= i) break;
      const j = this.take();
      d.copyWithin(j * 5, i * 5, i * 5 + 5);
      pos.copyWithin(j * 3, i * 3, i * 3 + 3);
      k[j] = k[i]!;
      k[i] = 0;
      this.leave(i);
      to.set(i, j);
    }
    const cells = new Set<number>();
    ids.forEach((i, q) => { const j = to.get(i); if (j !== undefined) { ids![q] = j; cells.add(cellOf(d[j * 5]!, d[j * 5 + 1]!)); } });
    for (const c of cells) { const l = this.cells.get(c)!; for (let q = 0; q < l.length; q++) l[q] = to.get(l[q]!) ?? l[q]!; }
    this.trim();
    this.sent([...to.values(), ...[...to.keys()].filter(i => i < this.count)]);
  }

  /** is the group lit already, lamp for lamp? (to a centimetre or two: less than is seen) */
  private stands(key: string, flat: ArrayLike<number>, ground: LampGround | undefined, kind: LampKind): boolean {
    const ids = this.groups.get(key), d = this.data;
    if (!ids || ids.length !== Math.floor(flat.length / 3)) return false;
    return ids.every((i, k) => {
      const l = written(flat[k * 3]!, flat[k * 3 + 1]!, flat[k * 3 + 2]!, ground, kind), at = i * 5;
      return Math.abs(l[0] - d[at]!) < 0.02 && Math.abs(l[1] - d[at + 1]!) < 0.02 && Math.abs(l[2] - d[at + 2]!) < 0.02 && Math.abs(l[3] - d[at + 3]!) < 0.2 && Math.abs(l[4] - d[at + 4]!) < 1;
    });
  }

  private place(x: number, y: number, z: number, ground: LampGround | undefined, glow: boolean, kind: LampKind): number {
    const i = this.take();
    const l = written(x, y, z, ground, kind);
    this.data.set(l, i * 5);
    const g = this.glows.geometry, c = cellOf(x, z);
    (g.getAttribute("position").array as Float32Array).set([x, y, z], i * 3);
    (g.getAttribute("aK").array as Float32Array)[i] = glow ? (l[3] < SMALL ? 2 : 1) : 0;
    (this.cells.get(c) ?? this.cells.set(c, []).get(c)!).push(i);
    return i;
  }

  /** these lamps are new, or gone: just their stretches of the buffers go to the card, and the map's drawn again */
  private touched(ids: number[]): void {
    this.stats.lamps = this.count - this.free;
    if (!ids.length) return;
    this.sent(ids);
    if (!this.map) return;
    // (and their squares' lists are made again when they're next wanted)
    let last = NaN;
    for (const i of ids) {
      const c = cellOf(this.data[i * 5]!, this.data[i * 5 + 1]!);
      if (c === last) continue;
      last = c;
      this.lists[0].delete(c);
      this.lists[1].delete(c);
      this.due.add(c);
    }
    this.map.changed();
  }

  /** these places have changed: their stretches of the glows' buffers go to the card */
  private sent(ids: number[]): void {
    const g = this.glows.geometry;
    g.setDrawRange(0, this.count);
    // (a group's places are a few stretches, where others' were: from the first to the last of them could be the whole buffer)
    const parts: [number, number][] = [];
    for (const i of ids) {
      const p = parts[parts.length - 1];
      if (p && i >= p[0] - GAP && i <= p[1] + GAP) { p[0] = Math.min(p[0], i); p[1] = Math.max(p[1], i); } else parts.push([i, i]);
    }
    for (const name of ["position", "aK"]) {
      const at = g.getAttribute(name) as THREE.BufferAttribute;
      // (a buffer never sent yet goes whole; several stretches before it's sent add up)
      if (at.version > 0) for (const [a, b] of parts) at.addUpdateRange(a * at.itemSize, (b - a + 1) * at.itemSize);
      at.needsUpdate = true;
    }
  }

  /** a square's lamps in the map's order, five numbers each; `coarse`: the small ones that stand together as one */
  private listOf(c: number, coarse: boolean): Float32Array | null {
    const had = this.lists[coarse ? 1 : 0].get(c), ids = this.cells.get(c);
    if (coarse) this.due.delete(c);
    if (had || !ids) return had ?? null;
    const d = this.data, out = new Float32Array(ids.length * 5);
    // (`o`: where the small lamp the last one went into is)
    let w = 0, o = -1;
    for (const i of ids) {
      const at = i * 5, x = d[at]!, z = d[at + 1]!, small = coarse && d[at + 3]! < SMALL;
      if (small && o >= 0 && Math.abs(x - out[o]!) < TOGETHER && Math.abs(z - out[o + 1]!) < TOGETHER) {
        // (one more there: the middle of them moves its way, by its share of their light)
        const power = out[o + 4]! + d[at + 4]!, k = d[at + 4]! / power;
        for (let q = 0; q < 4; q++) out[o + q] = out[o + q]! + (d[at + q]! - out[o + q]!) * k;
        out[o + 4] = power;
        continue;
      }
      o = small ? w : -1;
      for (let q = 0; q < 5; q++) out[w + q] = d[at + q]!;
      w += 5;
    }
    const list = w < out.length ? out.slice(0, w) : out;
    this.lists[coarse ? 1 : 0].set(c, list);
    return list;
  }

  squares(x: number, z: number, r: number, coarse: boolean): Float32Array[] {
    const out: Float32Array[] = [];
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
      const l = this.listOf((cx + 32768) * 65536 + cz + 32768, coarse);
      if (l) out.push(l);
    }
    return out;
  }

  /** `at`: you (whose room's lamp is lit, whose walls keep the street's out); `renderer`: to draw the map of their light with (none: the tests). */
  update(at: THREE.Vector3, night: number, camera: THREE.PerspectiveCamera, viewHeight = 720, renderer: THREE.WebGLRenderer | null = null): void {
    this.tidy();
    const on = night >= 0.02, u = this.glows.material.uniforms;
    this.glows.visible = on;
    if (on) {
      u.uNight!.value = night;
      u.uScale!.value = viewHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      u.uLeast!.value = Math.max(1.5, viewHeight / 540);
    }
    if (!this.map) return;
    if (on && renderer) this.map.update(renderer, this, camera.position.x, camera.position.z);
    // (the squares that have changed since are made ready for the next map, a couple a frame, not all in its first: by day too, or dusk began with a pause)
    let n = 0;
    for (const c of this.due) { this.listOf(c, true); if (++n === 2) break; }
    LAMPS.uLampNear.value.w = on && this.map.lit ? night : 0;
    LAMPS.uLampIn.value.set(at.x, at.y, at.z, this.indoors);
    const l = this.lend;
    if (l && l.i > 0.01) LAMPS.uLampRoom.value.set(l.x, l.y, l.z, l.i); else LAMPS.uLampRoom.value.w = 0;
  }

  dispose(): void {
    this.glows.removeFromParent();
    this.glows.geometry.dispose();
    this.glows.material.dispose();
    this.map?.dispose();
  }
}

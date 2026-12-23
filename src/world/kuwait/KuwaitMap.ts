import * as THREE from "three";
import type { PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import { caustics, makeWater } from "./water";
import { lit } from "../env/shared";
import { isleCoast, isleHeight, type Isle } from "./isles";
import { EDGE_FADE, fbm, feather, inside, meetCountry, outside, surveyOf, toCityLevel, type Layout, type Seam, type Square, type Survey } from "./seam";

/** A place marked on the map (a teleport spot). */
export interface Place { name: string; x: number; z: number; note?: string }

export interface MapInfo {
  n: number; x0: number; z0: number; cell: number; sea: number; shrink: number;
  places: Place[];
  /** the land borders (Kuwait with Iraq and Saudi Arabia, Iraq with Iran …), game metres */
  borders: [number, number][][];
  /** country and sea names for the map screen */
  /** the seas' and countries' names (`west`: the furthest west a sea's may be written) */
  labels: { name: string; x: number; z: number; west?: number }[];
}

/** cells along a chunk's side */
const CHUNK = 64;
/** how far (m) each level of detail reaches: every vertex, then every 2nd, 4th, 8th, 16th */
const LOD_REACH = [320, 750, 1600, 3200];

/**
 * Nation 965's map: Kuwait and its neighbours, shrunk 40 times (Kuwait is about
 * 4.6 × 4.4 km), built by tools/kuwait/build_kuwait.py. The ground is drawn as desert sand
 * (a real sand photo), in chunks: the camera only draws the chunks it can see,
 * and far chunks with fewer triangles. The Gulf round the coast, solid ground for the physics, and
 * the places marked for the map screen.
 *
 * The same class draws Kuwait City's own ground (city-ground: 4 times smaller than real, in its own
 * area 15 km east of the country, built by tools/kuwait/build_city.py). Only the area you're in is
 * drawn (`visible`).
 */
export class KuwaitMap {
  readonly info: MapInfo;
  readonly group = new THREE.Group();
  readonly height: Float32Array;
  readonly coast: Float32Array;
  private readonly water: THREE.Mesh;
  /** the clock the ground's shader moves the seabed caustics by */
  private readonly groundTime = { value: 0 };
  /** cells the physics walls off (out at sea, and over the land border) */
  readonly solidAbove: Uint8Array;
  /** the size of the grid's square, m */
  readonly size: number;
  private readonly chunks: { mesh: THREE.Mesh; i: number; j: number; box: THREE.Box3; lod: number; geos: (THREE.BufferGeometry | undefined)[] }[] = [];
  private readonly normals: Float32Array;
  /** drawn chunks and triangles last frame (for the readout) */
  readonly stats = { chunks: 0, of: 0, triangles: 0 };

  /** the country (its desert sculpted, its biomes coloured), not the city's own ground */
  private readonly wild: boolean;
  /** the survey's own grid, before it was laid in the world: where it starts, its cell, and how much larger the world is */
  private readonly survey: { x0: number; z0: number; cell: number; scale: number; rise: number };
  /** a square left out of the ground and the sea (the city's own ground lies there): x0, z0, x1, z1 */
  private readonly hole = new THREE.Vector4(0, 0, 0, 0);
  /** the square the sea's cut by, and how (see makeWater) */
  private readonly seaHole = new THREE.Vector4(0, 0, 0, 0);
  private readonly seaCut = { value: 0 };
  /** how far each level of detail reaches, m */
  private readonly reach: number[];
  /** the grid its ground's tones are laid on (the country's survey, for the city too), and whether it's toned as the desert (its gravel, salt flats and rock) */
  private readonly tone: { x0: number; z0: number; cell: number; scale: number; rise: number };
  private readonly desert: boolean;
  /** (the city's ground) where it meets the country's grid: see seam */
  seam: Seam | null = null;

  private constructor(info: MapInfo, bin: ArrayBuffer, scene: THREE.Scene, world: PhysicsWorld, renderer: THREE.WebGLRenderer, wild: boolean, country: Survey | null = null) {
    const lay = wild ? KuwaitMap.layout : null, S = lay?.scale ?? 1, R = lay?.rise ?? 1;
    this.wild = wild;
    this.survey = { x0: info.x0, z0: info.z0, cell: info.cell, scale: S, rise: R };
    // (the city's ground is toned as the country's is, in the country's survey: one desert across both)
    const own = !wild ? KuwaitMap.layout : null;
    this.tone = own ? { x0: own.from[0] + (info.x0 - own.at[0]) / own.scale, z0: own.from[1] + (info.z0 - own.at[1]) / own.scale, cell: info.cell / own.scale, scale: own.scale, rise: own.rise } : this.survey;
    this.desert = wild || !!own;
    if (lay) {
      // the survey, laid in the world: `from` goes to `at`, and everything else `scale` times as far from it
      const put = (x: number, z: number): [number, number] => [lay.at[0] + (x - lay.from[0]) * S, lay.at[1] + (z - lay.from[1]) * S];
      const [x0, z0] = put(info.x0, info.z0);
      info = { ...info, x0, z0, cell: info.cell * S, shrink: info.shrink / S,
        places: info.places.map(p => { const [x, z] = put(p.x, p.z); return { ...p, x, z }; }),
        borders: info.borders.map(b => b.map(([x, z]) => put(x, z))),
        labels: info.labels.map(l => { const [x, z] = put(l.x, l.z); return { ...l, x, z }; }) };
    }
    this.info = info;
    const { n, x0, z0, cell, sea } = info;
    this.size = cell * (n - 1);
    this.reach = LOD_REACH.map(r => r * Math.max(1, S));
    const raw = new Int16Array(bin);
    this.height = new Float32Array(n * n);
    this.coast = new Float32Array(n * n);
    const solid = new Float32Array(n * n);
    this.solidAbove = new Uint8Array(n * n);
    for (let k = 0; k < n * n; k++) {
      // (heights rise from the sea's level, so the shore stays where it is)
      this.height[k] = sea + (raw[k]! / 100 - sea) * R;
      this.coast[k] = raw[n * n + k]! / 2 * S;
      const wall = (raw[2 * n * n + k]! - raw[k]!) / 100;
      solid[k] = this.height[k]! + wall;
      if (wall > 1) this.solidAbove[k] = 1;
    }
    // The city's own ground was once an island of its own, walled round its edge: set into the
    // country, its edge is where the country's ground carries on (the roads run out over it), so
    // no walls there (they stopped anyone walking or driving out of the city).
    if (!wild) {
      const edge = 8;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        if (i >= edge && j >= edge && i < n - edge && j < n - edge) continue;
        const k = j * n + i;
        if (!this.solidAbove[k]) continue;
        this.solidAbove[k] = 0;
        solid[k] = this.height[k]!;
      }
      // ... and its ground and sea floor meet the country's at that edge (see seam)
      if (country) this.seam = meetCountry({ n, x0, z0, cell, sea, height: this.height, coast: this.coast, solid }, country);
    }
    if (wild) {
      // (whoever builds on the country can look at the survey now, and say where it wants its ground made ready)
      KuwaitMap.before?.(this);
      this.sculpt(solid);
      this.shape(solid);
    }
    this.drawn = this.height.slice();
    // normals from the heights (the same at every level of detail, so chunks meet without a seam)
    this.normals = new Float32Array(n * n * 3);
    const h = (i: number, j: number) => this.drawn[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))]!;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(h(i - 1, j) - h(i + 1, j), 2 * cell, h(i, j - 1) - h(i, j + 1)).normalize();
      this.normals.set([v.x, v.y, v.z], (j * n + i) * 3);
    }
    this.group.name = "kuwait";
    scene.add(this.group);
    this.makeTerrain(renderer);
    // (the country's sea leaves the city's square out; the city's own sea keeps to it)
    if (wild && KuwaitMap.inset) { this.seaCut.value = 1; KuwaitMap.inset.seaHole.copy(this.seaHole); KuwaitMap.inset.seaCut.value = 2; }
    this.water = makeWater(this.height, this.coast, n, x0, z0, this.size, info.sea, this.seaHole, this.seaCut);
    this.group.add(this.water);
    world.addHeightField(solid, n, x0, z0, cell, { friction: 0.8 });
    // (the city's ground near its edge takes the country's colours there, as the country draws them between its grid's points)
    if (wild && KuwaitMap.inset) KuwaitMap.inset.toneLike(this);
    // each small island's own ground, finer than the grid's (see isles)
    if (wild) for (const s of KuwaitMap.isles) {
      const N = 64, half = s.r * 1.5, step = 2 * half / (N - 1), hs = new Float32Array(N * N);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) hs[j * N + i] = Math.max(sea - 3, isleHeight(s, s.x - half + i * step, s.z - half + j * step, sea));
      world.addHeightField(hs, N, s.x - half, s.z - half, step, { friction: 0.8 });
    }
  }

  /**
   * The desert's relief, which the survey's too coarse to hold at this scale (the whole country
   * is within 11 m of flat): the Jal Az-Zor escarpment along the bay's north shore, up to Mutla
   * Ridge above Jahra (a steep rocky face to the bay, a long slope back into the desert), and fields
   * of soft dunes. Flat ground is kept where things are built (`KuwaitMap.level`).
   */
  private sculpt(solid: Float32Array): void {
    const { n } = this.info, world = this.info;
    // (worked in the survey's own metres, as it was drawn; the world's `scale` times that)
    const { x0, z0, cell, scale: S } = this.survey;
    const A = [-345, -455], B = [-40, -880], L = Math.hypot(B[0]! - A[0]!, B[1]! - A[1]!);
    const ux = (B[0]! - A[0]!) / L, uz = (B[1]! - A[1]!) / L, nx = uz, nz = -ux;
    const sm = THREE.MathUtils.smoothstep;
    // how high the escarpment and the dunes stand in the world, against the survey's metres
    const SCARP = S > 1 ? 1.9 : 1, DUNE = S > 1 ? 2.2 : 1;
    this.dunes = new Float32Array(n * n);
    // level ground where something's built: each place's disc and each road's corridor, drawn into the grid
    const keep = new Float32Array(n * n).fill(1), blend = 3 * world.cell;
    const disc = (lx: number, lz: number, r: number) => {
      const i0 = Math.max(0, Math.floor((lx - r - blend - world.x0) / world.cell)), i1 = Math.min(n - 1, Math.ceil((lx + r + blend - world.x0) / world.cell));
      const j0 = Math.max(0, Math.floor((lz - r - blend - world.z0) / world.cell)), j1 = Math.min(n - 1, Math.ceil((lz + r + blend - world.z0) / world.cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * n + i, d = Math.hypot(world.x0 + i * world.cell - lx, world.z0 + j * world.cell - lz);
        keep[k] = Math.min(keep[k]!, sm(d, r, r + blend));
      }
    };
    for (const [lx, lz, r] of [...KuwaitMap.level, ...KuwaitMap.pads]) disc(lx, lz, r);
    for (const c of KuwaitMap.corridors) for (const [x, z] of c.pts) disc(x, z, c.half + 60);
    if (KuwaitMap.inset) { const c = KuwaitMap.inset; disc(c.info.x0 + c.size / 2, c.info.z0 + c.size / 2, c.size * 0.82); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, d = this.coast[k]! / S;
      if (d < 20 || this.solidAbove[k]) continue;
      const x = x0 + i * cell, z = z0 + j * cell;
      let add = 0;
      // the escarpment: how far along it, and how far behind its face
      const t = ((x - A[0]!) * ux + (z - A[1]!) * uz) / L;
      if (t > -0.05 && t < 1.05) {
        const back = (x - A[0]!) * nx + (z - A[1]!) * nz + 26 * (fbm(t * L / 70, 3.3) - 0.5);
        if (back > -14 && back < 2200) {
          const top = 24 * SCARP * sm(t, 0, 0.1) * (1 - sm(t, 0.86, 1)) * (0.7 + 0.6 * fbm(t * L / 110 + 9, 1.7));
          add += top * (back < 22 ? sm(back, -6, 22) : Math.exp(-(back - 22) / 480)) * sm(d, 20, 90);
        }
      }
      // dunes: long soft ridges across the wind, in fields
      const field = sm(fbm(x / 760 + 3.1, z / 760 + 9.7), 0.56, 0.74) * sm(d, 80, 260);
      if (field > 0.01) {
        const q = (x * 0.78 + z * 0.62) / 58 + 2.4 * fbm(x / 140, z / 140);
        const crest = Math.pow(1 - Math.abs(Math.sin(q * Math.PI)), 1.6);
        add += DUNE * field * (0.5 + 3.1 * crest) * (0.6 + 0.8 * fbm(x / 210 + 5, z / 210));
        this.dunes[k] = field;
      }
      add *= keep[k]!;
      this.dunes[k] *= keep[k]!;
      this.height[k] += add;
      solid[k] += add;
    }
  }

  /**
   * The country's ground, fitted to what's built on it: the city's own ground set into its square,
   * a level bed under each highway (banked up where it crosses shallows), and a flat pad under each town.
   */
  private shape(solid: Float32Array): void {
    const { n, x0, z0, cell, sea } = this.info;
    const sm = THREE.MathUtils.smoothstep;
    const set = (k: number, h: number, w: number) => {
      if (w <= 0) return;
      const now = this.height[k]!, to = now + (h - now) * w;
      solid[k] = solid[k]! + (to - now);
      this.height[k] = to;
    };
    const box = (ax: number, az: number, bx: number, bz: number, m: number, each: (k: number, x: number, z: number) => void) => {
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - m - x0) / cell)), i1 = Math.min(n - 1, Math.ceil((Math.max(ax, bx) + m - x0) / cell));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - m - z0) / cell)), j1 = Math.min(n - 1, Math.ceil((Math.max(az, bz) + m - z0) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) each(j * n + i, x0 + i * cell, z0 + j * cell);
    };
    // The city: inside its square the ground and the shore are the city's own (and the physics has
    // the city's ground there, the country's well under it); along its edge the grid takes the
    // ground the city's edge has (see seam), and round it the country's land comes down to the city's
    // level, over a band of wandering width. The sea floor round it is the country's own (the city's
    // goes down to meet it).
    const c = KuwaitMap.inset;
    const sq: Square | null = c ? [c.info.x0, c.info.z0, c.info.x0 + c.size, c.info.z0 + c.size] : null;
    /** grid points the city decides (inside its square, or at its edge): the highways' beds leave them be */
    const city = new Uint8Array(n * n);
    if (c && sq) {
      // (the sea's cut exactly at the edge, both seas drawn on the same rings; the ground's left out
      // a little inside it, so the two grounds overlap there, as high as each other, and no crack shows between them)
      this.seaHole.set(sq[0], sq[1], sq[2], sq[3]);
      this.hole.set(sq[0] + 0.75, sq[1] + 0.75, sq[2] - 0.75, sq[3] - 0.75);
      box(sq[0], sq[1], sq[2], sq[3], 1700, (k, x, z) => {
        const seam = c.seam?.get(k), into = inside(sq, x, z);
        if (seam || into > 0) {
          const h = seam ? seam[0] : c.heightAt(x, z);
          solid[k] = into > cell ? h - 8 : h;
          this.height[k] = h;
          this.coast[k] = seam ? seam[1] : c.coastAt(x, z);
          this.solidAbove[k] = 0;
          city[k] = 1;
          return;
        }
        const w = feather(sq, x, z);
        set(k, toCityLevel(this.height[k]!, w, sea), 1);
        if (w > 0.5 && this.solidAbove[k]) { this.solidAbove[k] = 0; solid[k] = this.height[k]!; }
      });
    }
    // the highways' beds: the ground beside a road takes the road's own height (the ground along
    // it, smoothed), at least a metre over the sea
    const want = new Float32Array(n * n), got = new Float32Array(n * n);
    for (const r of KuwaitMap.corridors) {
      const hs = r.pts.map(([x, z]) => this.sample(this.height, x, z, sea)), m = hs.length;
      // (at least 1.2 m over the sea, but no higher than the city's own ground where it comes out of the city)
      const floor = r.pts.map(([x, z]) => sea + (sq ? 1 + 0.2 * THREE.MathUtils.smoothstep(outside(sq, x, z), 0, 400) : 1.2));
      const smooth = hs.map((_, i) => { let a = 0, q = 0; for (let j = Math.max(0, i - 8); j <= Math.min(m - 1, i + 8); j++) { a += hs[j]!; q++; } return Math.max(floor[i]!, a / q); });
      // (it starts and ends where it found the ground: at the city's edge, at a junction)
      const ends = Math.min(8, m >> 1);
      for (let i = 0; i < ends; i++) { const t = i / ends; smooth[i] = Math.max(floor[0]!, hs[0]!) * (1 - t) + smooth[i]! * t; smooth[m - 1 - i] = Math.max(floor[m - 1]!, hs[m - 1]!) * (1 - t) + smooth[m - 1 - i]! * t; }
      r.ys = smooth;
      const inner = r.half + 0.75 * cell, outer = r.half + 3.5 * cell;
      for (let i = 1; i < m; i++) {
        const [ax, az] = r.pts[i - 1]!, [bx, bz] = r.pts[i]!, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        box(ax, az, bx, bz, outer, (k, x, z) => {
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
          const w = 1 - sm(Math.hypot(x - ax - dx * t, z - az - dz * t), inner, outer);
          if (w > got[k]!) { got[k] = w; want[k] = smooth[i - 1]! + (smooth[i]! - smooth[i - 1]!) * t; }
        });
      }
    }
    for (let k = 0; k < n * n; k++) if (got[k]! > 0 && !this.solidAbove[k] && !city[k]) {
      // (banked up out of the shallows, the sea's edge moves out with it)
      if (this.height[k]! < sea + 0.3 && want[k]! > sea + 0.5 && got[k]! > 0.6) this.coast[k] = Math.max(this.coast[k]!, 12 * got[k]!);
      set(k, want[k]!, got[k]!);
    }
    // the small islands: the sea floor raised to each one's reef shelf (the island itself is drawn
    // and made solid apart, finer than this grid), the walls out at sea cleared over it
    for (const s of KuwaitMap.isles) {
      box(s.x, s.z, s.x, s.z, s.shelf + 3 * cell, (k, x, z) => {
        const d = Math.hypot(x - s.x, z - s.z), h = isleHeight(s, x, z, sea);
        const want = Number.isFinite(h) ? Math.min(h, sea - 0.35) : sea - s.deep - (d - s.shelf) * 0.25;
        if (want > this.height[k]!) { solid[k] = solid[k]! + (want - this.height[k]!); this.height[k] = want; }
        this.coast[k] = Math.max(this.coast[k]!, isleCoast(s, x, z));
        if (d < s.shelf - cell * 0.5 && this.solidAbove[k]) { this.solidAbove[k] = 0; solid[k] = this.height[k]!; }
      });
    }
    // the towns' and camps' pads: flat, at the height of their middle
    for (const [px, pz, r] of KuwaitMap.pads) {
      const h = Math.max(sea + 1.2, this.sample(this.height, px, pz, sea));
      box(px, pz, px, pz, r + 3 * cell, (k, x, z) => {
        if (this.solidAbove[k] || city[k]) return;
        set(k, h, (1 - sm(Math.hypot(x - px, z - pz), r + 0.5 * cell, r + 3 * cell)) * sm(this.coast[k]!, 0, 2 * cell) * (1 - got[k]!));
      });
    }
  }

  /** Places to keep level under the sculpted relief: x, z, radius (set before loading). */
  static level: [number, number, number][] = [];
  /** Places whose ground is made flat (a town, a camp, a farm): x, z, radius (set before loading). */
  static pads: [number, number, number][] = [];
  /**
   * The highways' ways (set before loading): the ground is bedded level along each, and each gets
   * back `ys`, the bed's height at each of its points.
   */
  static corridors: { pts: [number, number][]; half: number; ys?: number[] }[] = [];
  /**
   * How the country's survey is laid in the world (set before loading): its point `from` lies at
   * `at`, everything `scale` times as far from it as surveyed, and `rise` times as high over the sea.
   */
  static layout: Layout | null = null;
  /** Islands too small for the survey's grid (see isles), set before loading. */
  static isles: Isle[] = [];
  /** Called with the country's survey read but its ground not yet shaped: the moment to fill `level`, `pads` and `corridors`. */
  static before: ((map: KuwaitMap) => void) | null = null;
  /** The city's own ground, set into the country: its square is left out of the country's ground and sea. */
  static inset: KuwaitMap | null = null;
  private dunes: Float32Array | null = null;
  /** how much of each grid point is gravel plain, and how much salt flat */
  private biome!: Float32Array;

  private readonly drawn: Float32Array;
  private readonly c2 = new THREE.Color();
  /** the desert's colour at each grid point (sand, paler on beaches, wet at the water) */
  private colours!: Float32Array;

  /** Load a map: "kuwait" (the country) or "city-ground" (Kuwait City's own area). */
  static async load(scene: THREE.Scene, world: PhysicsWorld, renderer: THREE.WebGLRenderer, name = "kuwait"): Promise<KuwaitMap | null> {
    try {
      const [info, bin] = await KuwaitMap.fetch(name);
      // (the city's ground is made to meet the country's, laid round it: it reads the country's survey too)
      const lay = KuwaitMap.layout, country = name === "kuwait" || !lay ? null : await KuwaitMap.fetch("kuwait").then(([i, b]) => surveyOf(i, b, lay), () => null);
      const map = KuwaitMap.make(info, bin, scene, world, renderer, name, country);
      KuwaitMap.fetched.delete(name);
      return map;
    } catch (e) {
      console.warn(`no ${name} map`, e);
      return null;
    }
  }

  /** A map from its files' contents (as `load` reads them), with the country's survey laid round it for the city's ground. */
  static make(info: MapInfo, bin: ArrayBuffer, scene: THREE.Scene, world: PhysicsWorld, renderer: THREE.WebGLRenderer, name = "kuwait", country: Survey | null = null): KuwaitMap {
    return new KuwaitMap(info, bin, scene, world, renderer, name === "kuwait", country);
  }

  /** each map's files, fetched once (the city's ground reads the country's survey before the country's built) */
  private static readonly fetched = new Map<string, Promise<[MapInfo, ArrayBuffer]>>();
  private static fetch(name: string): Promise<[MapInfo, ArrayBuffer]> {
    let p = KuwaitMap.fetched.get(name);
    if (!p) {
      const base = `${import.meta.env.BASE_URL}assets/maps/`;
      p = Promise.all([
        fetch(`${base}${name}.json`).then(r => { if (!r.ok) throw new Error(r.statusText); return r.json() as Promise<MapInfo>; }),
        fetch(`${base}${name}.bin`).then(r => r.arrayBuffer()),
      ]);
      KuwaitMap.fetched.set(name, p);
      p.catch(() => KuwaitMap.fetched.delete(name));
    }
    return p;
  }

  /** Whether this area is drawn. */
  get visible(): boolean { return this.group.visible; }
  set visible(v: boolean) { this.group.visible = v; }

  /** Whether (x, z) is on this map's grid. */
  contains(x: number, z: number): boolean {
    const { x0, z0 } = this.info;
    return x >= x0 && z >= z0 && x <= x0 + this.size && z <= z0 + this.size;
  }

  /** The ground's height at (x, z) (between the grid's samples, as the physics has it). */
  heightAt(x: number, z: number): number {
    const h = this.sample(this.height, x, z, this.info.sea - 20);
    if (!this.wild) return h;
    let top = h;
    for (const s of KuwaitMap.isles) top = Math.max(top, isleHeight(s, x, z, this.info.sea));
    return top;
  }

  /** How far (x, z) is from the coast, m: + on land, − at sea. */
  coastAt(x: number, z: number): number {
    const c = this.sample(this.coast, x, z, -5000);
    if (!this.wild) return c;
    let best = c;
    for (const s of KuwaitMap.isles) best = Math.max(best, isleCoast(s, x, z));
    return best;
  }

  /** Over a land border (land the physics walls off), not Kuwait. */
  abroadAt(x: number, z: number): boolean {
    const { n, x0, z0, cell } = this.info;
    const i = Math.round((x - x0) / cell), j = Math.round((z - z0) / cell);
    if (i < 0 || j < 0 || i >= n || j >= n) return true;
    const k = j * n + i;
    return !!this.solidAbove[k] && this.coast[k]! > 0;
  }

  /** The ground's slope at (x, z), as an upward normal. */
  normalAt(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    const e = this.info.cell;
    return out.set(this.heightAt(x - e, z) - this.heightAt(x + e, z), 2 * e, this.heightAt(x, z - e) - this.heightAt(x, z + e)).normalize();
  }

  /** a grid's value at (x, z), across the two triangles each cell of ground is drawn as */
  private sample(a: Float32Array, x: number, z: number, outside: number): number {
    const { n, x0, z0, cell } = this.info;
    const fx = (x - x0) / cell, fz = (z - z0) / cell;
    if (fx < 0 || fz < 0 || fx > n - 1 || fz > n - 1) return outside;
    const i = Math.min(n - 2, Math.floor(fx)), j = Math.min(n - 2, Math.floor(fz)), u = fx - i, v = fz - j;
    const k = j * n + i, p = a[k]!, q = a[k + 1]!, r = a[k + n]!, t = a[k + n + 1]!;
    // (each cell's two triangles meet along its diagonal from (i, j) to (i + 1, j + 1), as the physics' height field has them)
    return u >= v ? p + (q - p) * u + (t - q) * v : p + (r - p) * v + (t - r) * u;
  }

  /**
   * Each frame: advance the sea's waves, and give each chunk of ground the detail its distance from
   * the camera needs (the renderer itself skips the chunks outside the camera's view).
   */
  update(t: number, camera?: THREE.Camera): void {
    (this.water.material as THREE.ShaderMaterial).uniforms.time!.value = t;
    this.groundTime.value = t;
    if (!camera) return;
    const p = camera.position;
    const frustum = KuwaitMap.frustum.setFromProjectionMatrix(KuwaitMap.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let seen = 0, tris = 0;
    for (const c of this.chunks) {
      const d = c.box.distanceToPoint(p);
      // (a little give either way, so a chunk on the edge doesn't flip back and forth)
      let lod = 0;
      while (lod < this.reach.length && d > this.reach[lod]! + (lod < c.lod ? -40 : 40)) lod++;
      if (lod !== c.lod) {
        c.lod = lod;
        c.mesh.geometry = c.geos[lod] ??= this.chunkGeometry(c.i, c.j, 1 << lod);
      }
      if (frustum.intersectsBox(c.box)) { seen++; tris += c.mesh.geometry.index!.count / 3; }
    }
    this.stats.chunks = seen; this.stats.of = this.chunks.length; this.stats.triangles = tris;
  }
  private static readonly frustum = new THREE.Frustum();
  private static readonly m = new THREE.Matrix4();

  /** The ground: desert sand everywhere (a real sand photo's colour and relief, varied over the
   * dunes so it doesn't repeat), paler on the beaches and wet at the water's edge. */
  private makeTerrain(renderer: THREE.WebGLRenderer): void {
    const base = `${import.meta.env.BASE_URL}assets/textures/sand/`;
    const loader = new THREE.TextureLoader();
    const aniso = renderer.capabilities.getMaxAnisotropy();
    const sand = loader.load(`${base}sand-color.jpg`);
    sand.colorSpace = THREE.SRGBColorSpace;
    const relief = loader.load(`${base}sand-normal.jpg`);
    for (const t of [sand, relief]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.channel = 1; }
    this.colours = this.desertColours();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, normalMap: relief, normalScale: new THREE.Vector2(2.5, 2.5), roughness: 0.95, metalness: 0 });
    const sea = this.info.sea;
    mat.onBeforeCompile = shader => {
      shader.uniforms.sand = { value: sand };
      // the sand scan's average colour (linear, Megascans "Bright Desert Sand"): the colours below
      // give the tone far off, the scan its grain and, close up, its own colour
      shader.uniforms.sandMean = { value: new THREE.Vector3(0.4822, 0.3789, 0.2362) };
      shader.uniforms.seaLevel = { value: sea };
      shader.uniforms.causticsTex = { value: caustics() };
      shader.uniforms.time = this.groundTime;
      shader.uniforms.hole = { value: this.hole };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec2 aBiome;\nvarying float vY;\nvarying vec2 vXZ;\nvarying vec2 vBiome;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n{ vec4 wp = modelMatrix * vec4(transformed, 1.0); vY = wp.y; vXZ = wp.xz; vBiome = aBiome; }");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D sand, causticsTex;\nuniform vec3 sandMean;\nuniform vec4 hole;\nuniform float seaLevel, time;\nvarying float vY;\nvarying vec2 vXZ;\nvarying vec2 vBiome;")
        .replace("#include <map_fragment>", /* glsl */ `
          #include <map_fragment>
          // (the city's own ground lies in this square)
          if (vXZ.x > hole.x && vXZ.x < hole.z && vXZ.y > hole.y && vXZ.y < hole.w) discard;
          {
            float far = length(vViewPosition);
            // the photo's grain, at two sizes so it doesn't show a repeat, fading out with distance
            vec3 photo = texture2D(sand, vNormalMapUv).rgb;
            vec3 g1 = photo / sandMean;
            vec3 g2 = texture2D(sand, vNormalMapUv * 0.173 + 0.37).rgb / sandMean;
            vec3 grain = mix(g1, g2, 0.35);
            float near = 1.0 - smoothstep(60.0, 900.0, far);
            vec3 tone = diffuseColor.rgb;
            diffuseColor.rgb *= mix(vec3(1.0), clamp(grain, 0.6, 1.5), 0.35 + 0.6 * near);
            // close up, the scan's own colour (as bright as the tone here, so wet sand stays dark)
            const vec3 lum = vec3(0.2126, 0.7152, 0.0722);
            vec3 own = photo * (dot(tone, lum) / dot(sandMean, lum));
            diffuseColor.rgb = mix(diffuseColor.rgb, own, 0.55 * (1.0 - smoothstep(15.0, 160.0, far)));
            // the gravel plain: pebbles close up, and here and there the wandering ruts of 4x4s
            if (vBiome.x > 0.05) {
              float peb = fract(sin(dot(floor(vXZ * 3.0), vec2(12.9898, 78.233))) * 43758.5453);
              diffuseColor.rgb *= 1.0 - 0.2 * vBiome.x * step(0.7, peb) * (1.0 - smoothstep(8.0, 70.0, far));
              // (only a few of the lanes have a track at all, each wanders its own way and fades in and
              // out along its length, so they never line up into a grid)
              vec2 w = vXZ + 22.0 * vec2(sin(vXZ.y * 0.0091 + 1.3 * sin(vXZ.x * 0.0023)), sin(vXZ.x * 0.0077 + 1.1 * sin(vXZ.y * 0.0031)));
              float u1 = w.x / 230.0, u2 = (w.x * 0.55 + w.y * 0.83) / 310.0;
              float k1 = floor(u1), k2 = floor(u2);
              float h1 = fract(sin(k1 * 91.7 + 3.1) * 43758.5453), h2 = fract(sin(k2 * 57.3 + 8.7) * 24634.6345);
              float d1 = (fract(u1) - 0.5) * 230.0 + (h1 - 0.5) * 120.0, d2 = (fract(u2) - 0.5) * 310.0 + (h2 - 0.5) * 160.0;
              float a1 = step(0.72, h1) * smoothstep(0.1, 0.7, sin(w.y * (0.004 + 0.004 * h1) + h1 * 40.0));
              float a2 = step(0.78, h2) * smoothstep(0.1, 0.7, sin((w.x * 0.83 - w.y * 0.55) * (0.004 + 0.003 * h2) + h2 * 30.0));
              float rut = max(a1 * smoothstep(0.26, 0.06, abs(abs(d1) - 0.85)), a2 * smoothstep(0.26, 0.06, abs(abs(d2) - 0.85)));
              diffuseColor.rgb *= 1.0 - 0.13 * rut * vBiome.x * (1.0 - smoothstep(60.0, 260.0, far));
            }
            // salt flat: the crust cracked into plates
            if (vBiome.y > 0.05) {
              vec2 q = vXZ * 0.8;
              vec2 cc = fract(q + 0.35 * sin(q.yx * 1.7)) - 0.5;
              float crack = smoothstep(0.45, 0.5, max(abs(cc.x), abs(cc.y)));
              // (patchy: the crust is cracked in places, smooth in others)
              float crust = smoothstep(0.2, 0.8, 0.5 + 0.5 * sin(vXZ.x * 0.031 + 2.0 * sin(vXZ.y * 0.017)) * sin(vXZ.y * 0.027 + 1.7 * sin(vXZ.x * 0.013)));
              diffuseColor.rgb *= 1.0 - 0.1 * crack * crust * smoothstep(0.45, 0.95, vBiome.y) * (1.0 - smoothstep(10.0, 45.0, far));
            }
            // under the sea: caustics, the light the waves focus on the seabed (two scrolling samples,
            // the darker of the two, fading with depth), as ShoreLine draws them
            float depth = seaLevel - vY;
            if (depth > 0.0) {
              vec2 cuv = vXZ * 0.5;
              float t = time * 0.05;
              float a = texture2D(causticsTex, cuv + t * vec2(1.0, 0.4)).r;
              float b = texture2D(causticsTex, cuv * 0.8 - t * vec2(0.5, 1.0)).r;
              float fade = (1.0 - clamp(depth / 6.0, 0.0, 1.0)) * smoothstep(0.0, 0.25, depth) * (1.0 - smoothstep(80.0, 400.0, far));
              diffuseColor.rgb *= 1.0 + min(a, b) * 1.4 * fade;
            }
          }`);
    };
    // the clouds' shadows cross it
    lit(mat);
    const { n } = this.info;
    const per = Math.ceil((n - 1) / CHUNK);
    for (let j = 0; j < per; j++) for (let i = 0; i < per; i++) {
      const geo = this.chunkGeometry(i, j, 1);
      geo.computeBoundingBox();
      const box = geo.boundingBox!.clone();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      mesh.name = `terrain ${i},${j}`;
      this.group.add(mesh);
      this.chunks.push({ mesh, i, j, box, lod: 0, geos: [geo] });
    }
  }

  /** The desert's colours: sand varied over the dunes (paler crests, darker gravel flats), paler
   * on the beaches, wet and dark just above the water, sandy under it. */
  private desertColours(): Float32Array {
    const { n, x0, z0, cell, sea } = this.info;
    const out = new Float32Array(n * n * 3);
    const dry = new THREE.Color("#d9bb8b"), pale = new THREE.Color("#e6d2a8"), flat = new THREE.Color("#c7a777"),
      beach = new THREE.Color("#ecdcb8"), wet = new THREE.Color("#a38a66"), under = new THREE.Color("#c4ab80");
    const gravel = new THREE.Color("#b29a78"), gravelDark = new THREE.Color("#9d8769"), dune = new THREE.Color("#ecd6a6"), rock = new THREE.Color("#9a7d5d"),
      rockDark = new THREE.Color("#7d654c"), crust = new THREE.Color("#e8e2d4"), mud = new THREE.Color("#a58d6c");
    const c = new THREE.Color(), sm = THREE.MathUtils.smoothstep, wild = this.desert;
    // (the tones are laid in the survey's own metres, so they keep their size against the grid)
    const sv = this.tone, S = sv.scale, R = sv.rise;
    void x0; void z0; void cell;
    this.biome = new Float32Array(n * n * 2);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = sv.x0 + i * sv.cell, z = sv.z0 + j * sv.cell;
      const d = this.coast[k]! / S, h = this.height[k]!;
      // big soft patches of tone, and the dunes' crests a little paler than their hollows
      const big = fbm(x / 420, z / 360), small = fbm(x / 90 + 7, z / 70 + 3);
      c.copy(dry).lerp(flat, THREE.MathUtils.smoothstep(big, 0.45, 0.75) * 0.7);
      c.lerp(pale, THREE.MathUtils.smoothstep(small, 0.5, 0.8) * 0.45);
      const above = h - sea;
      if (wild && d > 0) {
        const dn = this.dunes?.[k] ?? 0, steep = 1 - this.normals[k * 3 + 1]!;
        // the gravel plain (dibdibba): hard, darker, pebbled; soft pale sand where the dunes are
        const g = sm(fbm(x / 880 + 11.3, z / 880 + 5.1), 0.4, 0.58) * (1 - dn) * sm(d, 60, 200);
        c.lerp(this.c2.copy(gravel).lerp(gravelDark, sm(small, 0.35, 0.7)), g * 0.85);
        c.lerp(dune, dn * (0.55 + 0.3 * sm(small, 0.3, 0.8)));
        // bare rock on the escarpment's face, in bands
        const face = sm(steep, 0.012, 0.07) * (S > 1 ? sm(above, 4, 9) : 1);
        c.lerp(this.c2.copy(rock).lerp(rockDark, 0.5 + 0.5 * Math.sin(h * 1.9 + small * 4)), face * 0.9);
        // salt flats (sabkha) on low ground by the sea: a white crust, brown where it's damp
        const flatLow = sm(above / R, 3.4, 1.4) * sm(d, 25, 70) * (1 - sm(d, 380, 620)) * (1 - face) * sm(fbm(x / 260 + 31, z / 260 + 17), 0.38, 0.55);
        c.lerp(this.c2.copy(crust).lerp(mud, sm(fbm(x / 60 + 2, z / 60 + 8), 0.45, 0.7)), flatLow * 0.9);
        this.biome[k * 2] = g * (1 - face) * (1 - flatLow);
        this.biome[k * 2 + 1] = flatLow;
      }
      const strand = S > 1 ? 14 : 45;
      if (d > 0 && d < strand) c.lerp(beach, 0.75 * (1 - d / strand));
      if (above < 0.5) c.lerp(wet, THREE.MathUtils.clamp(1 - above / 0.5, 0, 1) * 0.85);
      if (above < 0) c.copy(under).lerp(wet, THREE.MathUtils.clamp(-above / 5, 0, 0.7));
      out[k * 3] = c.r; out[k * 3 + 1] = c.g; out[k * 3 + 2] = c.b;
    }
    return out;
  }

  /**
   * (the city's ground) Near its edge, its colours (and its gravel's and salt's) fade into the
   * country's, as the country draws them there: the country's are coarser (a colour every 71 m,
   * blended between), and the shore's tones change quickly, so even toned alike the two would
   * differ at the edge. The chunks it touches are made again.
   */
  private toneLike(country: KuwaitMap): void {
    const { n, x0, z0, cell } = this.info, sq: Square = [x0, z0, x0 + this.size, z0 + this.size];
    const ci = country.info, C = ci.cell, N = ci.n, sm = THREE.MathUtils.smoothstep;
    const at = (a: Float32Array, stride: number, q: number, x: number, z: number): number => {
      const fx = (x - ci.x0) / C, fz = (z - ci.z0) / C, i = Math.min(N - 2, Math.floor(fx)), j = Math.min(N - 2, Math.floor(fz)), u = fx - i, v = fz - j, k = j * N + i;
      const p = a[k * stride + q]!, r = a[(k + N) * stride + q]!, qq = a[(k + 1) * stride + q]!, t = a[(k + N + 1) * stride + q]!;
      return u >= v ? p + (qq - p) * u + (t - qq) * v : p + (r - p) * v + (t - r) * u;
    };
    const touched = new Set<number>(), per = Math.ceil((n - 1) / CHUNK);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = x0 + i * cell, z = z0 + j * cell, u = inside(sq, x, z);
      if (u >= EDGE_FADE + C) continue;
      const k = j * n + i, e = 1 - sm(u, 2 * C, EDGE_FADE + C);
      for (let q = 0; q < 3; q++) this.colours[k * 3 + q] = this.colours[k * 3 + q]! + (at(country.colours, 3, q, x, z) - this.colours[k * 3 + q]!) * e;
      for (let q = 0; q < 2; q++) this.biome[k * 2 + q] = this.biome[k * 2 + q]! + (at(country.biome, 2, q, x, z) - this.biome[k * 2 + q]!) * e;
      touched.add(Math.min(per - 1, Math.floor(j / CHUNK)) * per + Math.min(per - 1, Math.floor(i / CHUNK)));
      // (a point on a chunk's edge is in the chunk before it too)
      if (i % CHUNK === 0 && i > 0) touched.add(Math.min(per - 1, Math.floor(j / CHUNK)) * per + i / CHUNK - 1);
      if (j % CHUNK === 0 && j > 0) touched.add((j / CHUNK - 1) * per + Math.min(per - 1, Math.floor(i / CHUNK)));
      if (i % CHUNK === 0 && i > 0 && j % CHUNK === 0 && j > 0) touched.add((j / CHUNK - 1) * per + i / CHUNK - 1);
    }
    for (const c of this.chunks) {
      if (!touched.has(c.j * per + c.i)) continue;
      for (const g of c.geos) g?.dispose();
      c.geos = [];
      c.mesh.geometry = c.geos[c.lod] = this.chunkGeometry(c.i, c.j, 1 << c.lod);
    }
  }

  /** One chunk of ground at one level of detail (every `step`th vertex), with skirts round its edge
   * so the gaps where it meets a chunk at a different level don't show. */
  private chunkGeometry(ci: number, cj: number, step: number): THREE.BufferGeometry {
    const { n, x0, z0, cell } = this.info;
    const i0 = ci * CHUNK, j0 = cj * CHUNK;
    const i1 = Math.min(n - 1, i0 + CHUNK), j1 = Math.min(n - 1, j0 + CHUNK);
    const cols: number[] = [], rows: number[] = [];
    for (let i = i0; i < i1; i += step) cols.push(i);
    cols.push(i1);
    for (let j = j0; j < j1; j += step) rows.push(j);
    rows.push(j1);
    const W = cols.length, H = rows.length;
    const ring = 2 * (W + H) - 4;
    const count = W * H + ring;
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3), uv1 = new Float32Array(count * 2), bio = new Float32Array(count * 2);
    const cl = this.colours;
    const put = (v: number, i: number, j: number, drop: number) => {
      const k = j * n + i, x = x0 + i * cell, z = z0 + j * cell;
      pos[v * 3] = x; pos[v * 3 + 1] = this.drawn[k]! - drop; pos[v * 3 + 2] = z;
      nor[v * 3] = this.normals[k * 3]!; nor[v * 3 + 1] = this.normals[k * 3 + 1]!; nor[v * 3 + 2] = this.normals[k * 3 + 2]!;
      col[v * 3] = cl[k * 3]!; col[v * 3 + 1] = cl[k * 3 + 1]!; col[v * 3 + 2] = cl[k * 3 + 2]!;
      // the sand scan covers 2 × 2 m
      uv1[v * 2] = x / 2; uv1[v * 2 + 1] = z / 2;
      bio[v * 2] = this.biome[k * 2]!; bio[v * 2 + 1] = this.biome[k * 2 + 1]!;
    };
    for (let b = 0; b < H; b++) for (let a = 0; a < W; a++) put(b * W + a, cols[a]!, rows[b]!, 0);
    const idx: number[] = [];
    for (let b = 0; b < H - 1; b++) for (let a = 0; a < W - 1; a++) {
      // (split along the diagonal the physics' height field splits it along, so the ground you see is the ground you stand on)
      const p = b * W + a, q = p + 1, r = p + W, s = r + 1;
      idx.push(p, r, s, p, s, q);
    }
    // the skirt: the edge's vertices again, dropped a few metres, joined to the edge
    const edge: number[] = [];
    for (let a = 0; a < W; a++) edge.push(a);
    for (let b = 1; b < H; b++) edge.push(b * W + W - 1);
    for (let a = W - 2; a >= 0; a--) edge.push((H - 1) * W + a);
    for (let b = H - 2; b > 0; b--) edge.push(b * W);
    edge.forEach((e, k) => {
      const a = e % W, b = Math.floor(e / W);
      put(W * H + k, cols[a]!, rows[b]!, 3 * step * this.survey.scale);
    });
    for (let k = 0; k < ring; k++) {
      const e0 = edge[k]!, e1 = edge[(k + 1) % ring]!, s0 = W * H + k, s1 = W * H + ((k + 1) % ring);
      // both ways round, lit like the ground (seen through a gap from either side, it matches)
      idx.push(e0, s0, e1, e1, s0, s1, e0, e1, s0, e1, s1, s0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setAttribute("uv1", new THREE.BufferAttribute(uv1, 2));
    g.setAttribute("aBiome", new THREE.BufferAttribute(bio, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  }
}

/**
 * Real-size Kuwait's trees, shrubs and small things, planted tile by tile from what's known of the
 * place: the streets (OpenStreetMap, as the street builder lays them out: streets/layout.ts), the
 * buildings and their lots (blocks/), the mapped areas, and the land cover (cover.ts: ESA WorldCover
 * and OpenStreetMap). Pure and repeatable (the same tile plants the same things every time, wherever
 * it's planted: a worker in the game, the tests here); no three.js.
 *
 * What goes where:
 * - date palms down the kerbed medians of the dual carriageways (two rows on a wide one, flowering
 *   shrubs between), round the roundabouts' islands (a Canary or fan palm in the middle), and along the
 *   verges of the main streets in town beyond the pavement (palms, or a clipped conocarpus-like hedge),
 *   in stretches, as the city plants them; rows of palms and bushes along the highways near town;
 * - palms and garden trees in the villas' yards (those the buildings mark as having a tree), palms in
 *   the mosques' courtyards, rows round schools, hospitals and parks, trees and benches in the parks;
 * - the farms (their lots, the mapped farmland, the cover's crops and groves) in rows of date palms on a
 *   grid, a tamarisk windbreak round the edge, a dead palm here and there;
 * - the cover's trees and green where it has them (Gulf Road's parks, the green belts): trees and bushes;
 * - the Jahra Pools' reed beds (wildLand.ts), thick to the water's edge, and the salt bushes and tamarisks
 *   of the flats round them;
 * - the open desert, by its kind: dry arfaj scrub and grass tufts, thicker in some stretches than others,
 *   rocks where it's gravelly; scrub in the cover's scrubland, a tamarisk now and then;
 * - bus shelters at the mapped bus stops; on the town's pavements the bins, benches, planters, trees in their
 *   pits, advert panels, bollards, shelters, cabinets, water coolers and dumpsters of life/streetside.ts;
 *   hoardings on the verges of the main roads, builders' skips on the empty plots, a board across a street
 *   that ends at the edge of town; plastic chairs outside
 *   the diwaniyas and some shop fronts, tyres and gas cylinders outside the workshops, cones and jersey
 *   barriers round building sites and road works, beach umbrellas on the beaches, fishing boats moored
 *   off the shore by town.
 *
 * Nothing goes on a carriageway, kerb or pavement (but the medians' and islands' own planting), in a
 * building, on a car park, in a cemetery, on a landmark's ground or in the sea (but the boats).
 */
import { TILE } from "../geo";
import { baseOut } from "../military/base/ground";
import type { RealTile, TileRoad } from "../types";
import { FLAG, type BuildingTile, type RealBuilding } from "../blocks/decode";
import { COVER_APRON, COVER_CELL, COVER_CLASSES, COVER_N, WILD_CLASSES, type CoverTile } from "../cover";
import { bareGround, onFailaka, openWater, POOL_RINGS } from "../wildLand";
import { at, layout, type Rd } from "../streets/layout";
import { Grid } from "../streets/grid";
import { KERB_W, styleOf } from "../streets/style";
import { H } from "../streets/style";
import { lengthOf, streetside } from "../life/streetside";
import { lampPhase } from "../life/lampPlan";
import { centroidOf, inset, inside, minRect, rectAt, rectYaw, ringArea, type P2 } from "../blocks/mesh";
import { setBack } from "../blocks/parking";
import { F, FLORA, MODEL_H, STRIDE, TILE_MAX, type FloraName } from "./catalog";

/** what the planting needs of the ground */
export interface PlanGround {
  /** its height (as drawn) */
  height(x: number, z: number): number;
  /** how far beyond the nearest road's flat ground (0 on a road, its pavement, or within 2 m of it; large where not known) */
  road(x: number, z: number): number;
  /** how far from the coast (+ on land, − at sea) */
  coast(x: number, z: number): number;
}

export interface PlanInput {
  i: number;
  j: number;
  tile: RealTile | null;
  buildings: BuildingTile | null;
  cover: CoverTile | null;
  ground: PlanGround;
  mobile: boolean;
  /** the landmarks' ground (sites.ts suppression, unpacked): nothing's planted on it */
  clear?: P2[][] | null;
  /** note how each instance was placed (FloraPlan.on: the tests) */
  trace?: boolean;
  /** the outskirts' infrastructure's ground (infra/data.ts): its greenhouses, yards, pads and pivots' fields (world rings), and its walls (ax, az, bx, bz each), which nothing's planted on */
  keep?: { rings: [number, number][][]; segs: Float32Array } | null;
}

/** a tile's planting */
export interface FloraPlan {
  i: number;
  j: number;
  /** per model (catalog.ts FLORA), its instances: STRIDE numbers each (x, y, z, yaw, scale across, scale up) */
  inst: Float32Array[];
  /** the solid trunks and bodies for the physics: 7 numbers each (centre x, y, z, half sizes x, y, z, yaw), as the buildings' */
  boxes: Float32Array;
  /** instances in all */
  count: number;
  /** (traced) per model, each instance's placing: its index in ON */
  on?: Uint8Array[];
  /** the palms wrapped in fairy lights: LIT_STRIDE numbers each (x, y, z of the foot, the trunk's height to the crown, its radius) */
  lit: Float32Array;
}

export const LIT_STRIDE = 5;
/** the main avenues whose median palms are lit at night (in town) */
const LIT_ROADS = new Set(["motorway", "trunk", "primary", "secondary"]);

/** the placings, by number (FloraPlan.on) */
export const ON = ["", "median", "kerb", "road", "sea", "lot"] as const;

/** a repeatable 0 … 1 from integers */
export function hashOf(a: number, b = 0, c = 0): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** a small repeatable random source from a seed */
function rnd(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** a smooth value noise over the world, 0 … 1, at `cell` metres */
function vnoise(x: number, z: number, cell: number, salt: number): number {
  const fx = x / cell, fz = z / cell, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const a = hashOf(i, j, salt), b = hashOf(i + 1, j, salt), c = hashOf(i, j + 1, salt), d = hashOf(i + 1, j + 1, salt);
  return (a * (1 - su) + b * su) * (1 - sv) + (c * (1 - su) + d * su) * sv;
}

const hyp = Math.hypot;
const TAU = Math.PI * 2;
/** the cover's class numbers */
const CV = Object.fromEntries([...COVER_CLASSES, ...WILD_CLASSES].map((c, k) => [c, k])) as Record<(typeof COVER_CLASSES)[number] | (typeof WILD_CLASSES)[number], number>;

/** where nothing grows (mapped areas) */
const BARE = new Set(["parking", "cemetery", "pitch", "water", "stadium", "fuel", "military", "landfill", "quarry"]);

interface Seg { ax: number; az: number; bx: number; bz: number; half: number; clear: number; /** a service lane, a bridge: not what the houses look onto */ lane: boolean }
interface Placing {
  yaw?: number;
  s?: number;
  sy?: number;
  y?: number;
  /** how much room it needs round it (m) */
  r?: number;
  /**
   * "median": on a median or island (only the carriageways kept clear of); "kerb": on a pavement (the
   * carriageways kept clear of, and the buildings); "road": anywhere (cones in a lane); "sea": afloat;
   * "lot": inside a lot is fine
   */
  on?: "median" | "kerb" | "road" | "sea" | "lot";
  /** (a palm) wrapped in fairy lights, lit at night: the corniche, the main avenues, the roundabouts, the malls */
  lit?: boolean;
  /** it stands in what's just been put there (a tree in its pit): no room of its own asked for */
  within?: boolean;
}

/** the planting of one tile */
class Planter {
  readonly ox: number;
  readonly oz: number;
  readonly inst: number[][] = FLORA.map(() => []);
  readonly boxes: number[] = [];
  readonly on: number[][] = FLORA.map(() => []);
  readonly lit: number[] = [];
  count = 0;
  readonly max: number;
  /** a phone plants fewer of the small things */
  readonly thin: number;
  private readonly segs: Seg[] = [];
  private readonly segGrid = new Grid(24);
  private readonly bld: { b: RealBuilding; ring: P2[]; lot: P2[] | null }[] = [];
  private readonly bldGrid = new Grid(32);
  private readonly lotGrid = new Grid(32);
  private readonly junctions: { x: number; z: number; r: number }[] = [];
  /** where each road's own kerbs run from and to, beyond the round corners of its junctions, m along it */
  readonly straight = new Map<Rd, [number, number]>();
  private readonly areas: { kind: string; ring: P2[]; box: [number, number, number, number] }[] = [];
  private readonly taken = new Map<number, number[]>();
  private readonly buf: number[] = [];
  readonly rds: Rd[] = [];
  readonly town: boolean;
  /** the infrastructure's ground (local rings) and walls (local), and grids over them */
  private readonly keepRings: P2[][] = [];
  private readonly keepGrid = new Grid(32);
  private readonly keepSegs: number[] = [];
  private readonly keepSegGrid = new Grid(32);

  constructor(readonly p: PlanInput) {
    this.ox = p.i * TILE;
    this.oz = p.j * TILE;
    this.max = p.mobile ? TILE_MAX.phone : TILE_MAX.desktop;
    this.thin = p.mobile ? 0.45 : 1;
    const t = p.tile;
    if (t && t.roads.length) {
      const lay = layout(t);
      this.rds.push(...lay.rds);
      for (const rd of lay.rds) {
        const st = rd.st, svc = rd.r.cls === "service";
        // (the carriageway's half, and how far from the centre line its kerbs, pavements or shoulders reach)
        const side = rd.r.roundabout ? 1.5 : st.side;
        const clear = svc ? rd.h + 0.6 : rd.urban ? rd.h + KERB_W + side : rd.h + side;
        for (let k = 0; k + 1 < rd.pts.length; k++) {
          const [ax, az] = rd.pts[k]!, [bx, bz] = rd.pts[k + 1]!;
          const id = this.segs.length;
          this.segs.push({ ax, az, bx, bz, half: rd.h, clear, lane: svc || rd.r.bridge || rd.r.tunnel || rd.r.layer !== 0 });
          const m = clear + 2;
          this.segGrid.add(id, { x0: Math.min(ax, bx) - m, z0: Math.min(az, bz) - m, x1: Math.max(ax, bx) + m, z1: Math.max(az, bz) + m });
        }
      }
      for (const rd of lay.rds) this.straight.set(rd, [rd.ends[0].kind === "junction" ? rd.ends[0].t : 0, rd.L - (rd.ends[1].kind === "junction" ? rd.ends[1].t : 0)]);
      for (const jn of lay.junctions) this.junctions.push({ x: jn.x, z: jn.z, r: Math.max(8, ...jn.reach) + 4 });
      for (const a of t.areas) {
        if (a.ring.length < 3) continue;
        const ring = a.ring.map(([x, z]) => [x - this.ox, z - this.oz] as P2);
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        for (const [x, z] of ring) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
        this.areas.push({ kind: a.kind, ring, box: [x0, z0, x1, z1] });
      }
    }
    for (const b of p.buildings?.buildings ?? []) {
      const ring = b.ring.map(([x, z]) => [x - this.ox, z - this.oz] as P2), lot = b.lot ? b.lot.map(([x, z]) => [x - this.ox, z - this.oz] as P2) : null;
      const id = this.bld.length;
      this.bld.push({ b, ring, lot });
      if (ring.length >= 3) this.bldGrid.add(id, boxOf(ring, 1));
      if (lot && lot.length >= 3) this.lotGrid.add(id, boxOf(lot, 0.5));
    }
    this.town = this.bld.length > 40;
    if (p.keep) {
      for (const r of p.keep.rings) {
        const ring = r.map(([x, z]) => [x - this.ox, z - this.oz] as P2);
        this.keepGrid.add(this.keepRings.length, boxOf(ring, 0.5));
        this.keepRings.push(ring);
      }
      const sg = p.keep.segs;
      for (let k = 0; k + 3 < sg.length; k += 4) {
        const ax = sg[k]! - this.ox, az = sg[k + 1]! - this.oz, bx = sg[k + 2]! - this.ox, bz = sg[k + 3]! - this.oz, id = this.keepSegs.length / 4;
        this.keepSegs.push(ax, az, bx, bz);
        this.keepSegGrid.add(id, { x0: Math.min(ax, bx) - 2, z0: Math.min(az, bz) - 2, x1: Math.max(ax, bx) + 2, z1: Math.max(az, bz) + 2 });
      }
    }
  }

  /** on the infrastructure's ground, or within `r` (and a little) of one of its walls? */
  kept(x: number, z: number, r: number): boolean {
    if (this.keepRings.length) for (const id of this.keepGrid.query({ x0: x, z0: z, x1: x, z1: z }, this.buf)) if (inside(x, z, this.keepRings[id]!)) return true;
    if (this.keepSegs.length) {
      const s = this.keepSegs, m = Math.min(r, 1) * 0.5 + 0.45;
      for (const id of this.keepSegGrid.query({ x0: x - 1, z0: z - 1, x1: x + 1, z1: z + 1 }, this.buf)) if (segDist(x, z, s[id * 4]!, s[id * 4 + 1]!, s[id * 4 + 2]!, s[id * 4 + 3]!) < m) return true;
    }
    return false;
  }

  // ---- what's where ---------------------------------------------------------------------------

  /** the cover's class at a local point (-1: no cover) */
  coverAt(x: number, z: number): number {
    const c = this.p.cover;
    if (!c) return -1;
    const a = Math.floor(x / COVER_CELL) + COVER_APRON, b = Math.floor(z / COVER_CELL) + COVER_APRON;
    if (a < 0 || b < 0 || a >= COVER_N || b >= COVER_N) return -1;
    return c.cls[b * COVER_N + a]!;
  }

  /** is (x, z) clear of every road by `margin` (beyond its pavement or shoulder; `carriage`: beyond its carriageway only) */
  clearOfRoads(x: number, z: number, margin: number, carriage = false): boolean {
    const ids = this.segGrid.query({ x0: x - 1, z0: z - 1, x1: x + 1, z1: z + 1 }, this.buf);
    for (const id of ids) {
      const s = this.segs[id]!, lim = (carriage ? s.half : s.clear) + margin;
      if (segDist(x, z, s.ax, s.az, s.bx, s.bz) < lim) return false;
    }
    return true;
  }

  /** how far the nearest street's asphalt is (the service lanes left out, as the buildings have them), m */
  kerbGap(x: number, z: number): number {
    let best = Infinity;
    for (const id of this.segGrid.query({ x0: x - 14, z0: z - 14, x1: x + 14, z1: z + 14 }, this.buf)) { const s = this.segs[id]!; if (!s.lane) best = Math.min(best, segDist(x, z, s.ax, s.az, s.bx, s.bz) - s.half); }
    return best;
  }

  /** where a drive or a car park's lane comes out on the street, its flared corners too? */
  atDrive(x: number, z: number, r: number): boolean {
    for (const id of this.segGrid.query({ x0: x - r, z0: z - r, x1: x + r, z1: z + r }, this.buf)) { const s = this.segs[id]!; if (s.lane && segDist(x, z, s.ax, s.az, s.bx, s.bz) < s.half + r) return true; }
    return false;
  }

  /** the nearest road's distance to (x, z), its direction there and which side the point is on (null: none within `reach`) */
  nearestRoad(x: number, z: number, reach: number, pick?: (rd: Rd) => boolean): { rd: Rd; d: number; s: number; dx: number; dz: number; side: 1 | -1 } | null {
    let best: { rd: Rd; d: number; s: number; dx: number; dz: number; side: 1 | -1 } | null = null;
    for (const rd of this.rds) {
      if (pick && !pick(rd)) continue;
      for (let k = 0; k + 1 < rd.pts.length; k++) {
        const [ax, az] = rd.pts[k]!, [bx, bz] = rd.pts[k + 1]!;
        if (Math.min(ax, bx) - x > reach || x - Math.max(ax, bx) > reach || Math.min(az, bz) - z > reach || z - Math.max(az, bz) > reach) continue;
        const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
        const d = hyp(ax + dx * t - x, az + dz * t - z);
        if (d < reach && (!best || d < best.d)) {
          const L = Math.sqrt(L2);
          // (to the right of the way it runs: (-dz, dx))
          const side = (x - ax) * -dz + (z - az) * dx >= 0 ? 1 : -1;
          best = { rd, d, s: rd.len[k]! + t * L, dx: dx / L, dz: dz / L, side };
        }
      }
    }
    return best;
  }

  nearJunction(x: number, z: number, extra = 0): boolean {
    for (const j of this.junctions) if (hyp(j.x - x, j.z - z) < j.r + extra) return true;
    return false;
  }

  /** the building whose outline (grown by `m`) holds (x, z) */
  inBuilding(x: number, z: number, m: number): boolean {
    for (const id of this.bldGrid.query({ x0: x - m, z0: z - m, x1: x + m, z1: z + m }, this.buf)) {
      const { ring } = this.bld[id]!;
      if (ring.length < 3) continue;
      if (inside(x, z, ring) || (m > 0 && ringDist(x, z, ring) < m)) return true;
    }
    return false;
  }

  /** a lot that holds (x, z) (null: none) */
  lotAt(x: number, z: number): RealBuilding | null {
    for (const id of this.lotGrid.query({ x0: x, z0: z, x1: x, z1: z }, this.buf)) { const e = this.bld[id]!; if (e.lot && inside(x, z, e.lot)) return e.b; }
    return null;
  }

  /** before the gates of a lot (somewhere along its street wall but by its ends)? */
  byGate(x: number, z: number): boolean {
    for (const id of this.lotGrid.query({ x0: x - 5, z0: z - 5, x1: x + 5, z1: z + 5 }, this.buf)) {
      const { b, lot } = this.bld[id]!;
      if (!lot || b.gate < 0 || lot.length < 3) continue;
      const a = lot[b.gate]!, c = lot[(b.gate + 1) % lot.length]!, dx = c[0] - a[0], dz = c[1] - a[1], L = hyp(dx, dz) || 1, u = ((x - a[0]) * dx + (z - a[1]) * dz) / L;
      if (u > 1.6 && u < L - 1.6 && Math.abs((x - a[0]) * dz - (z - a[1]) * dx) / L < 5) return true;
    }
    return false;
  }

  /** is there a building within `r` of (x, z)? */
  builtNear(x: number, z: number, r: number): boolean {
    return this.bldGrid.query({ x0: x - r, z0: z - r, x1: x + r, z1: z + r }, this.buf).length > 0;
  }

  /** a mapped area of one of `kinds` holding (x, z) */
  areaAt(x: number, z: number, kinds: Set<string>): boolean {
    for (const a of this.areas) if (kinds.has(a.kind) && x >= a.box[0] && x <= a.box[2] && z >= a.box[1] && z <= a.box[3] && inside(x, z, a.ring)) return true;
    return false;
  }

  private free(x: number, z: number, r: number): boolean {
    const c = 3, i0 = Math.floor((x - r - 2) / c), i1 = Math.floor((x + r + 2) / c), j0 = Math.floor((z - r - 2) / c), j1 = Math.floor((z + r + 2) / c);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const l = this.taken.get(j * 4096 + i);
      if (!l) continue;
      for (let k = 0; k < l.length; k += 3) if (hyp(l[k]! - x, l[k + 1]! - z) < r + l[k + 2]!) return false;
    }
    return true;
  }
  private take(x: number, z: number, r: number): void {
    const key = Math.floor(z / 3) * 4096 + Math.floor(x / 3);
    const l = this.taken.get(key);
    if (l) l.push(x, z, r); else this.taken.set(key, [x, z, r]);
  }

  /**
   * Plant one (local x, z): if it's on the tile, on land, clear of the roads, the buildings, the bare
   * areas, the landmarks and what's planted already. True if it went in.
   */
  put(name: FloraName, x: number, z: number, o: Placing = {}): boolean {
    if (this.count >= this.max) return false;
    if (!(x >= 0 && x < TILE && z >= 0 && z < TILE)) return false;
    const r = o.r ?? 0.6, wx = x + this.ox, wz = z + this.oz, g = this.p.ground;
    if (o.on === "sea" ? g.coast(wx, wz) > -6 : g.coast(wx, wz) < 2) return false;
    if (!o.within && !this.free(x, z, r)) return false;
    if (o.on === "median") { if (!this.clearOfRoads(x, z, r + 0.5, true)) return false; }
    else if (o.on === "kerb") { if (!this.clearOfRoads(x, z, 0.25, true) || this.inBuilding(x, z, 0.3)) return false; }
    else if (o.on !== "sea" && o.on !== "road") {
      if (!this.clearOfRoads(x, z, r + 0.3)) return false;
      // (the neighbours' roads: the ground knows them)
      if ((x < 20 || z < 20 || x > TILE - 20 || z > TILE - 20) && g.road(wx, wz) < 0.5) return false;
      if (this.inBuilding(x, z, r * 0.8 + 0.4)) return false;
      if (o.on !== "lot" && this.lotAt(x, z)) return false;
      if (this.areaAt(x, z, BARE)) return false;
      const cv = this.coverAt(x, z);
      if (cv === CV.asphalt) return false;
    }
    if (this.p.clear) for (const c of this.p.clear) if (inside(wx, wz, c)) return false;
    if (o.on !== "sea" && this.kept(x, z, r)) return false;
    const m = F[name], s = o.s ?? 1, sy = o.sy ?? s, y = o.y ?? g.height(wx, wz);
    this.inst[m]!.push(wx, y, wz, o.yaw ?? 0, s, sy);
    if (this.p.trace) this.on[m]!.push(ON.indexOf(o.on ?? ""));
    this.take(x, z, r);
    this.count++;
    const sol = FLORA[m]!.solid, crown = FLORA[m]!.crown;
    // (none on Failaka: nobody strings up lights on an island left empty)
    if (o.lit && crown && name !== "date-palm-dead" && !onFailaka(wx, wz)) this.lit.push(wx, y, wz, crown * sy, ((sol?.[0] ?? 0.18) * 1.05 + 0.02) * s);
    if (sol) {
      const h = MODEL_H[name] * sy * sol[1];
      this.boxes.push(wx, y + h / 2, wz, sol[0] * s, h / 2, sol[0] * s, o.yaw ?? 0);
    }
    return true;
  }

  /** a date palm (mostly a grown one: its trunk 4–8 m, some much taller, a few young) */
  palm(x: number, z: number, r: () => number, o: Placing = {}): boolean {
    const q = r(), yaw = r() * TAU, v = 0.92 + r() * 0.16;
    if (q < 0.1) { const sy = 0.9 + r() * 0.6; return this.put("date-palm-juvenile", x, z, { yaw, s: (1 + (sy - 1) * 0.35) * v, sy, r: 1, ...o }); }
    if (q < 0.72) { const sy = 0.8 + r() * 0.65; return this.put("date-palm-adult", x, z, { yaw, s: (1 + (sy - 1) * 0.35) * v, sy, r: 1.6, ...o }); }
    const sy = 0.5 + r() * 0.35;
    return this.put("date-palm-old", x, z, { yaw, s: (1 + (sy - 1) * 0.35) * v, sy, r: 1.6, ...o });
  }

  /** a fan palm (Washingtonia: the corniche, the boulevards, the hotels) */
  fan(x: number, z: number, r: () => number, o: Placing = {}): boolean {
    const yaw = r() * TAU, sy = 0.8 + r() * 0.5;
    return this.put(r() < 0.5 ? "fan-palm-adult" : "fan-palm-old", x, z, { yaw, s: 1 + (sy - 1) * 0.3, sy, r: 1.4, ...o });
  }

  /** a tree of a kind (scaled a little either way) */
  tree(name: FloraName, x: number, z: number, r: () => number, o: Placing = {}, size = 1): boolean {
    const k = (0.85 + r() * 0.3) * size;
    const room = name === "tamarisk-old" || name === "bauhinia" || name === "fig" || name === "canary-palm" ? 2.2 : name === "duranta" || name === "hibiscus" || name === "bottlebrush" ? 0.7 : 1.2;
    return this.put(name, x, z, { yaw: r() * TAU, s: k, sy: k, r: room * Math.min(1.5, size), ...o });
  }

  /** a garden or park tree, any of the kinds that grow in Kuwait's gardens */
  garden(x: number, z: number, r: () => number, o: Placing = {}): boolean {
    const q = r();
    if (q < 0.4) return this.palm(x, z, r, o);
    if (q < 0.48) return this.fan(x, z, r, o);
    if (q < 0.6) return this.tree("tamarisk-old", x, z, r, o);
    if (q < 0.72) return this.tree("willow-hedge", x, z, r, o, 1.6 + r() * 0.6);
    if (q < 0.8) return this.tree("bauhinia", x, z, r, o);
    if (q < 0.88) return this.tree("fig", x, z, r, o);
    if (q < 0.94) return this.tree("frangipani", x, z, r, o);
    return this.tree("canary-palm", x, z, r, o, 0.8 + r() * 0.3);
  }

  /** a flowering or clipped shrub */
  shrub(x: number, z: number, r: () => number, o: Placing = {}): boolean {
    const q = r();
    return this.tree(q < 0.45 ? "duranta" : q < 0.8 ? "hibiscus" : q < 0.92 ? "willow-hedge" : "bottlebrush", x, z, r, o, q < 0.8 ? 0.9 : 1.2);
  }

  plan(): FloraPlan {
    return {
      i: this.p.i, j: this.p.j, count: this.count, boxes: new Float32Array(this.boxes),
      inst: this.inst.map(a => new Float32Array(a)), lit: new Float32Array(this.lit),
      ...(this.p.trace ? { on: this.on.map(a => new Uint8Array(a)) } : {}),
    };
  }
}

function boxOf(r: P2[], m: number) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of r) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
  return { x0: x0 - m, z0: z0 - m, x1: x1 + m, z1: z1 + m };
}

export function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
  const t = L2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)) : 0;
  return hyp(ax + dx * t - x, az + dz * t - z);
}

function ringDist(x: number, z: number, r: P2[]): number {
  let best = Infinity;
  for (let k = 0, n = r.length; k < n; k++) { const a = r[k]!, b = r[(k + 1) % n]!; best = Math.min(best, segDist(x, z, a[0], a[1], b[0], b[1])); }
  return best;
}

/** points every `step` m along a closed ring (local), with the direction there */
function along(ring: P2[], step: number, phase = 0): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  let carry = phase;
  for (let k = 0, n = ring.length; k < n; k++) {
    const a = ring[k]!, b = ring[(k + 1) % n]!, L = hyp(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-6) continue;
    const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
    let s = carry;
    for (; s < L; s += step) out.push([a[0] + dx * s, a[1] + dz * s, dx, dz]);
    carry = s - L;
  }
  return out;
}

/** a three.js turn that brings a model's front (+z) to face the way (dx, dz) */
const facing = (dx: number, dz: number): number => Math.atan2(dx, dz);

// ---- the rules ------------------------------------------------------------------------------------

/** the medians between the carriageways, and the roundabouts' islands */
function medians(P: Planter): void {
  const t = P.p.tile;
  if (!t || !t.roads.length) return;
  const lay = layout(t);
  for (const m of lay.medians) {
    const rd = m.owner, n = m.s.length, s0 = m.s[0]!, s1 = m.s[n - 1]!;
    if (s1 - s0 < 24) continue;
    const r = rnd(rd.r.way * 7 + m.side), step = m.raised ? 9.5 + r() * 2 : 13;
    const coastal = P.p.ground.coast(rd.pts[0]![0] + P.ox, rd.pts[0]![1] + P.oz) < 250;
    // (lit at night: most of the town's main avenues, and the corniche, a whole stretch at a time)
    const lit = rd.urban && (LIT_ROADS.has(rd.r.cls) || coastal) && hashOf(rd.r.way, m.side + 2, 11) < (coastal ? 0.85 : 0.6);
    let q = 1;
    for (let s = s0 + 10 + r() * step; s < s1 - 10; s += step) {
      while (q < n - 1 && m.s[q]! < s) q++;
      const u = Math.max(0, Math.min(1, (s - m.s[q - 1]!) / Math.max(1e-6, m.s[q]! - m.s[q - 1]!)));
      const o0 = m.o0[q - 1]! + (m.o0[q]! - m.o0[q - 1]!) * u, o1 = m.o1[q - 1]! + (m.o1[q]! - m.o1[q - 1]!) * u;
      const y = Math.max(m.y0[q - 1]! + (m.y0[q]! - m.y0[q - 1]!) * u, m.y1[q - 1]! + (m.y1[q]! - m.y1[q - 1]!) * u);
      const w = o1 - o0;
      // (a motorway's sand median with its barrier down the middle: nothing)
      if (w < 2.4 || (!m.raised && (m.barrier || w < 12))) continue;
      const [x, z, dx, dz] = at(rd.pts, rd.len, s);
      const nx = -dz * m.side, nz = dx * m.side, mid = (o0 + o1) / 2;
      if (P.nearJunction(x + nx * mid, z + nz * mid, -2)) continue;
      const g = (ox: number, oz: number) => Math.max(P.p.ground.height(ox + P.ox, oz + P.oz), y + 0.1) - 0.04;
      const rows = w >= 10 ? [mid - w / 4, mid + w / 4] : [mid];
      for (const off of rows) {
        const px = x + nx * off, pz = z + nz * off;
        if (coastal && r() < 0.35) P.fan(px, pz, r, { on: "median", y: g(px, pz), r: 1, lit });
        else P.palm(px, pz, r, { on: "median", y: g(px, pz), r: 1, lit });
      }
      // flowering shrubs between the palms on a wider one
      if (m.raised && w >= 4 && r() < 0.6 * P.thin) {
        const [x2, z2] = at(rd.pts, rd.len, s + step / 2), px = x2 + nx * mid, pz = z2 + nz * mid;
        P.shrub(px, pz, r, { on: "median", y: g(px, pz), r: 0.6 });
      }
    }
  }
  for (const is of lay.islands) {
    if (is.r < 2.5) continue;
    const r = rnd(Math.round(is.cx * 16) * 31 + Math.round(is.cz * 16)), y = is.y + 0.08;
    // (the town's roundabouts: most of them lit at night)
    const lit = P.town && hashOf(Math.round(is.cx), Math.round(is.cz), 12) < 0.65;
    if (is.r < 6) { P.palm(is.cx, is.cz, r, { on: "median", y, r: 0.5, lit }); continue; }
    if (is.r >= 8) P.tree("canary-palm", is.cx, is.cz, r, { on: "median", y, r: 1, lit }, 0.9 + r() * 0.2);
    else P.fan(is.cx, is.cz, r, { on: "median", y, r: 1, lit });
    const R = is.r * 0.66, k = Math.max(4, Math.round(TAU * R / 9)), a0 = r() * TAU;
    for (let q = 0; q < k; q++) { const a = a0 + q * TAU / k; P.palm(is.cx + Math.cos(a) * R, is.cz + Math.sin(a) * R, r, { on: "median", y, r: 0.5, lit }); }
    if (is.r >= 10) {
      const R2 = is.r * 0.38, k2 = Math.max(4, Math.round(TAU * R2 / 4));
      for (let q = 0; q < k2; q++) { const a = a0 + (q + 0.5) * TAU / k2; P.shrub(is.cx + Math.cos(a) * R2, is.cz + Math.sin(a) * R2, r, { on: "median", y, r: 0.4 }); }
    }
  }
}

const MAIN = new Set(["trunk", "primary", "secondary", "tertiary"]);

/** the verges of the main streets in town, and of the highways near town; road works on the highways */
function verges(P: Planter): void {
  for (const rd of P.rds) {
    const cls = rd.r.cls;
    if (rd.L < 30 || cls === "service" || rd.r.bridge || rd.r.tunnel || rd.r.layer !== 0) continue;
    const urban = rd.urban, fast = rd.st.fast;
    const sides: (1 | -1)[] = rd.r.oneWay ? [1] : [1, -1];
    if (urban && MAIN.has(cls)) {
      const off = rd.h + KERB_W + rd.st.side + 1.5, step = cls === "tertiary" ? 13 : 11;
      for (const side of sides) {
        const r = rnd(rd.r.way * 13 + (side > 0 ? 1 : 2));
        for (let s = 6 + r() * step; s < rd.L - 6; s += step) {
          // (in stretches, as the city plants them)
          const stretch = hashOf(rd.r.way, Math.floor((s + rd.anchor) / 140), side);
          if (stretch > (cls === "tertiary" ? 0.4 : 0.68)) continue;
          const [x, z, dx, dz] = at(rd.pts, rd.len, s), px = x - dz * side * off, pz = z + dx * side * off;
          if (P.nearJunction(px, pz)) continue;
          if (stretch < 0.14) {
            // a clipped hedge, tight
            for (let h = 0; h < step; h += 2.6) { const [hx, hz] = at(rd.pts, rd.len, s + h); P.tree("willow-hedge", hx - dz * side * off, hz + dx * side * off, r, { r: 0.4 }, 1.25 + r() * 0.3); }
          } else if (cls === "trunk" || cls === "primary") {
            // (the corniche's: lit at night)
            const sea = P.p.ground.coast(px + P.ox, pz + P.oz) < 300, lit = sea && stretch < 0.6;
            if (sea && r() < 0.5) P.fan(px, pz, r, { lit }); else P.palm(px, pz, r, { lit });
          } else if (r() < 0.7) P.palm(px, pz, r);
          else P.tree("willow-hedge", px, pz, r, {}, 1.8 + r() * 0.6);
        }
      }
    } else if (fast && P.town && rd.L > 60) {
      // the highways' planted verges near town: a row of palms with conocarpus between, in stretches
      for (const side of sides) {
        const r = rnd(rd.r.way * 17 + (side > 0 ? 3 : 4)), off = rd.h + rd.st.side + 6 + r() * 3;
        for (let s = 8 + r() * 12; s < rd.L - 8; s += 12) {
          if (hashOf(rd.r.way, Math.floor((s + rd.anchor) / 320), side + 7) > 0.45) continue;
          const [x, z, dx, dz] = at(rd.pts, rd.len, s), px = x - dz * side * off, pz = z + dx * side * off;
          if (P.nearJunction(px, pz, 6)) continue;
          P.palm(px, pz, r);
          if (r() < 0.8) { const [x2, z2] = at(rd.pts, rd.len, s + 6); P.tree("willow-hedge", x2 - dz * side * off, z2 + dx * side * off, r, {}, 1.4 + r() * 0.5); }
        }
      }
    }
    if (fast && rd.L > 120) {
      // road works: a run of jersey barriers on the shoulder, cones leading in
      for (const side of sides) {
        for (let s0 = 0; s0 < rd.L - 100; s0 += 500) {
          if (hashOf(rd.r.way, Math.floor((s0 + rd.anchor) / 500), side + 11) > 0.05) continue;
          const r = rnd(rd.r.way + s0), off = rd.h + 1.1, len = 50 + r() * 60;
          for (let s = s0 + 20; s < Math.min(rd.L - 10, s0 + 20 + len); s += 3.1) {
            const [x, z, dx, dz] = at(rd.pts, rd.len, s);
            P.put("jersey", x - dz * side * off, z + dx * side * off, { on: "median", yaw: Math.atan2(-dz, dx), r: 0.3 });
          }
          for (let s = s0 + 2; s < s0 + 18; s += 4) {
            const [x, z, dx, dz] = at(rd.pts, rd.len, s), o = off - (s0 + 20 - s) * 0.05;
            P.put("traffic-cone", x - dz * side * o, z + dx * side * o, { on: "road", yaw: r() * TAU, r: 0.2 });
          }
        }
      }
    }
  }
}

/** the buildings' yards, courtyards, parks, farms and fronts */
function lots(P: Planter): void {
  for (const b of P.p.buildings?.buildings ?? []) {
    const ring = b.ring.map(([x, z]) => [x - P.ox, z - P.oz] as P2), lot0 = b.lot ? b.lot.map(([x, z]) => [x - P.ox, z - P.oz] as P2) : null;
    // (its street wall where it's drawn: further in, for the cars before it)
    const lot = setBack(b, ring, lot0, (x, z) => P.kerbGap(x, z)) ?? lot0;
    const r = rnd(b.seed * 3 + 1);
    switch (b.kind) {
      case "villa": if (lot) yard(P, b, ring, lot, r); break;
      case "apartment": if (lot && r() < 0.3) { const p = yardSpot(ring, lot, r, 1.5); if (p) P.palm(p[0], p[1], r, { on: "lot" }); } break;
      case "mosque": if (lot) courtyard(P, ring, lot, r); break;
      case "school": case "hospital": case "civic": if (lot && r() < 0.65) edgeRow(P, ring, lot, r, b.kind === "school" ? "willow-hedge" : "palm"); break;
      case "park": if (lot) park(P, lot, r, ring); break;
      // the malls' and the towers' forecourts: a row of palms, lit at night
      case "mall": case "tower": if (lot && r() < 0.8) edgeRow(P, ring, lot, r, "palm", true); break;
      case "farm": if (lot) farm(P, lot, r, b.seed); break;
      case "diwaniya": if (!(b.flags & FLAG.EMPTY)) chairs(P, ring, r, 4 + Math.floor(r() * 3)); break;
      case "commercial": case "baqala": if ((b.flags & FLAG.SHOPS) && r() < 0.15) chairs(P, ring, r, 2 + Math.floor(r() * 3)); break;
      case "workshop": case "warehouse": if (r() < (b.kind === "workshop" ? 0.6 : 0.25)) yardJunk(P, ring, r); break;
      default: break;
    }
    if (b.flags & FLAG.SITE) works(P, lot ?? ring, r);
  }
}

/** a point in a lot's yard: in the lot, clear of the house by `m` and of the walls by 1.2 m */
function yardSpot(ring: P2[], lot: P2[], r: () => number, m: number): P2 | null {
  const q = minRect(lot);
  for (let k = 0; k < 14; k++) {
    const p = rectAt(q, r() * 2 - 1, r() * 2 - 1);
    if (inside(p[0], p[1], lot) && !inside(p[0], p[1], ring) && ringDist(p[0], p[1], ring) > m && ringDist(p[0], p[1], lot) > 1.2) return p;
  }
  return null;
}

function yard(P: Planter, b: RealBuilding, ring: P2[], lot: P2[], r: () => number): void {
  if (b.flags & FLAG.TREE) {
    const n = r() < 0.45 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const p = yardSpot(ring, lot, r, 1.8);
      if (!p) break;
      const q = r();
      if (q < 0.58) P.palm(p[0], p[1], r, { on: "lot", r: 1.2 });
      else if (q < 0.64) P.fan(p[0], p[1], r, { on: "lot", r: 1.2 });
      else if (q < 0.74) P.tree("frangipani", p[0], p[1], r, { on: "lot" });
      else if (q < 0.84) P.tree("fig", p[0], p[1], r, { on: "lot", r: 1.4 });
      else if (q < 0.92) P.tree("bauhinia", p[0], p[1], r, { on: "lot", r: 1.4 });
      else P.tree("willow-hedge", p[0], p[1], r, { on: "lot" }, 1.8 + r() * 0.5);
    }
  }
  // a shrub or two by the wall
  if (r() < 0.3 * P.thin) {
    const p = yardSpot(ring, lot, r, 1);
    if (p) P.shrub(p[0], p[1], r, { on: "lot", r: 0.5 });
  }
}

function courtyard(P: Planter, ring: P2[], lot: P2[], r: () => number): void {
  const inner = inset(lot, 2.2);
  let n = 0;
  for (const [x, z] of along(inner, 8 + r() * 3, r() * 5)) {
    if (n >= 8) break;
    if (inside(x, z, ring) || ringDist(x, z, ring) < 2.2) continue;
    if (P.palm(x, z, r, { on: "lot", r: 1.2 })) n++;
  }
}

function edgeRow(P: Planter, ring: P2[], lot: P2[], r: () => number, what: "willow-hedge" | "palm", lit = false): void {
  const inner = inset(lot, 1.8);
  let n = 0;
  for (const [x, z] of along(inner, what === "palm" ? 10 : 6, r() * 4)) {
    if (n >= 30) break;
    if (inside(x, z, ring) || ringDist(x, z, ring) < 2) continue;
    if (what === "palm" ? P.palm(x, z, r, { on: "lot", r: 1.2, lit }) : P.tree("willow-hedge", x, z, r, { on: "lot" }, 1.9 + r() * 0.5)) n++;
  }
}

/** a park: palms round its edge, trees and shrubs inside, benches facing in */
function park(P: Planter, lot: P2[], r: () => number, ring: P2[] = []): void {
  if (lot.length < 3 || ringArea(lot) < 150) return;
  const [cx, cz] = centroidOf(lot), edge = inset(lot, 2.6);
  // (the seafront's parks: their edge palms lit at night)
  const lit = P.p.ground.coast(cx + P.ox, cz + P.oz) < 400;
  for (const [x, z] of along(edge, 9 + r() * 2, r() * 4)) P.palm(x, z, r, { on: "lot", r: 1.2, lit });
  const benches = inset(lot, 4.5);
  for (const [x, z] of along(benches, 28, r() * 10)) P.put("bench", x, z, { on: "lot", yaw: facing(cx - x, cz - z), r: 1.1 });
  // inside: a loose grid of trees and shrubs, the middle kept for its shade
  const q = minRect(lot), step = 12;
  for (let u = -q.a + step / 2; u < q.a; u += step) for (let v = -q.b + step / 2; v < q.b; v += step) {
    const p = rectAt(q, (u + (r() - 0.5) * 5) / q.a, (v + (r() - 0.5) * 5) / q.b);
    if (!inside(p[0], p[1], lot) || ringDist(p[0], p[1], lot) < 5 || hyp(p[0] - cx, p[1] - cz) < 5 || (ring.length >= 3 && inside(p[0], p[1], ring))) continue;
    const t = r();
    if (t < 0.55) P.garden(p[0], p[1], r, { on: "lot" });
    else if (t < 0.8 * P.thin + 0.55 * (1 - P.thin)) P.shrub(p[0], p[1], r, { on: "lot" });
  }
}

/** a farm: date palms in rows (keeping off its sheds and greenhouses), a tamarisk windbreak round its edge */
function farm(P: Planter, lot: P2[], r: () => number, seed: number): void {
  if (lot.length < 3 || ringArea(lot) < 300) return;
  const q = minRect(lot), step = 8;
  for (let u = -q.a + 4; u < q.a - 2; u += step) for (let v = -q.b + 4; v < q.b - 2; v += step) {
    const p = rectAt(q, u / q.a, v / q.b);
    if (!inside(p[0], p[1], lot) || ringDist(p[0], p[1], lot) < 3) continue;
    const rr = rnd(seed + Math.round(u) * 131 + Math.round(v));
    // (a gap here and there, a dead palm now and then)
    if (rr() < 0.08) continue;
    if (rr() < 0.04) P.put("date-palm-dead", p[0], p[1], { on: "lot", yaw: rr() * TAU, s: 0.9 + rr() * 0.2, r: 1.5 });
    else P.palm(p[0], p[1], rr, { on: "lot", yaw: rectYaw(q) + rr() * 0.6, r: 1.5 });
  }
  for (const [x, z] of along(inset(lot, 1.3), 3.6, r() * 3)) P.tree(r() < 0.6 ? "tamarisk-old" : "tamarisk-adult", x, z, r, { on: "lot", r: 0.8 });
}

/** a few plastic chairs outside a building's edge nearest the street, facing out */
function chairs(P: Planter, ring: P2[], r: () => number, n: number): void {
  if (ring.length < 3) return;
  const e = edgeToStreet(P, ring);
  if (!e) return;
  const { a, b, nx, nz } = e, L = hyp(b[0] - a[0], b[1] - a[1]);
  if (L < 2) return;
  const t0 = 0.5 - Math.min(0.45, n * 0.35 / L);
  for (let k = 0; k < n; k++) {
    const t = t0 + (k / Math.max(1, n - 1)) * (1 - 2 * t0), x = a[0] + (b[0] - a[0]) * t + nx * 1.3, z = a[1] + (b[1] - a[1]) * t + nz * 1.3;
    P.put("plastic-chair", x, z, { yaw: facing(nx, nz) + (r() - 0.5) * 0.8, r: 0.35, on: "lot" });
  }
}

/** a building's edge that faces its nearest street (its ends, outward normal), null if none near */
function edgeToStreet(P: Planter, ring: P2[]): { a: P2; b: P2; nx: number; nz: number } | null {
  let best: { a: P2; b: P2; nx: number; nz: number } | null = null, bd = 40;
  for (let k = 0, n = ring.length; k < n; k++) {
    const a = ring[k]!, b = ring[(k + 1) % n]!, L = hyp(b[0] - a[0], b[1] - a[1]);
    if (L < 2) continue;
    // (the edge's normal, turned outward)
    let nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L;
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    if (inside(mx + nx * 0.3, mz + nz * 0.3, ring)) { nx = -nx; nz = -nz; }
    const road = P.nearestRoad(mx + nx * 4, mz + nz * 4, 40, rd => rd.r.cls !== "service");
    if (road && road.d < bd) { bd = road.d; best = { a, b, nx, nz }; }
  }
  return best;
}

/** a workshop's front: tyres stacked, gas cylinders */
function yardJunk(P: Planter, ring: P2[], r: () => number): void {
  const e = edgeToStreet(P, ring);
  if (!e) return;
  const { a, b, nx, nz } = e;
  const n = 1 + Math.floor(r() * 3);
  for (let k = 0; k < n; k++) {
    const t = 0.1 + r() * 0.8, o = 1.2 + r() * 1.5;
    P.put("tyres", a[0] + (b[0] - a[0]) * t + nx * o, a[1] + (b[1] - a[1]) * t + nz * o, { yaw: r() * TAU, r: 0.5, on: "lot", s: 1, sy: 1 + Math.floor(r() * 4) });
  }
  const g = Math.floor(r() * 3);
  for (let k = 0; k < g; k++) {
    const t = 0.1 + r() * 0.8;
    P.put("gas-cylinder", a[0] + (b[0] - a[0]) * t + nx * 0.7, a[1] + (b[1] - a[1]) * t + nz * 0.7, { yaw: r() * TAU, r: 0.25, on: "lot" });
  }
}

/** a building site: cones along its street side, a few jersey barriers */
function works(P: Planter, ring: P2[], r: () => number): void {
  const e = edgeToStreet(P, ring);
  if (!e) return;
  const { a, b, nx, nz } = e, L = hyp(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
  for (let s = 1; s < L - 1; s += 3) P.put("traffic-cone", a[0] + dx * s + nx * 0.8, a[1] + dz * s + nz * 0.8, { yaw: r() * TAU, r: 0.2, on: "lot" });
  const nj = 2 + Math.floor(r() * 3);
  for (let k = 0; k < nj; k++) { const s = L * (0.2 + 0.6 * r()); P.put("jersey", a[0] + dx * s + nx * 2, a[1] + dz * s + nz * 2, { yaw: Math.atan2(-dz, dx), r: 0.3, on: "lot" }); }
}

/** the mapped areas: parks and gardens, farmland, woods, grass; building sites */
function areas(P: Planter): void {
  const t = P.p.tile;
  if (!t) return;
  for (const a of t.areas) {
    if (a.ring.length < 3) continue;
    const ring = a.ring.map(([x, z]) => [x - P.ox, z - P.oz] as P2), seed = Math.round(a.ring[0]![0] * 16) * 7 + Math.round(a.ring[0]![1] * 16), r = rnd(seed);
    if (ringArea(ring) > 600000) continue;
    if (a.kind === "park" || a.kind === "garden") park(P, ring, r);
    else if (a.kind === "farmland") farm(P, ring, r, seed);
    else if (a.kind === "forest") grove(P, ring, r);
    else if (a.kind === "construction") works(P, ring, r);
  }
}

/** a planted wood (the green belts): tamarisks, conocarpus and palms, close */
function grove(P: Planter, ring: P2[], r: () => number): void {
  const q = minRect(ring), step = 7;
  for (let u = -q.a; u < q.a; u += step) for (let v = -q.b; v < q.b; v += step) {
    const p = rectAt(q, (u + r() * 3) / q.a, (v + r() * 3) / q.b);
    if (!inside(p[0], p[1], ring)) continue;
    const t = r();
    if (t < 0.4) P.tree("tamarisk-old", p[0], p[1], r);
    else if (t < 0.7) P.tree("willow-hedge", p[0], p[1], r, {}, 1.8 + r() * 0.8);
    else if (t < 0.85) P.palm(p[0], p[1], r);
    else P.tree("tamarisk-adult", p[0], p[1], r);
  }
}

/** the land cover, cell by cell: its trees, crops, green and scrub; the bare desert's scrub, grass and rocks */
function cover(P: Planter): void {
  const c = P.p.cover, g = P.p.ground;
  for (let b = 0; b < 128; b++) for (let a = 0; a < 128; a++) {
    const cls = c ? c.cls[(b + COVER_APRON) * COVER_N + a + COVER_APRON]! : CV.sand;
    const x0 = a * COVER_CELL, z0 = b * COVER_CELL, cx = x0 + COVER_CELL / 2, cz = z0 + COVER_CELL / 2;
    const r = rnd(hashOf(P.p.i * 128 + a, P.p.j * 128 + b, 5) * 4294967296);
    const wx = cx + P.ox, wz = cz + P.oz;
    switch (cls) {
      case CV.trees: case CV.crop: {
        if (P.lotAt(cx, cz)) break;
        const built = P.builtNear(cx, cz, 50);
        if (!built) {
          // a grove or a farm's crop: date palms on the grid (the crops: every other cell)
          if (cls === CV.crop && ((a + b) & 1)) break;
          if (r() < 0.04) P.put("date-palm-dead", cx + (r() - 0.5), cz + (r() - 0.5), { yaw: r() * TAU, r: 1.5 });
          else P.palm(cx + (r() - 0.5) * 1.2, cz + (r() - 0.5) * 1.2, r, { r: 1.5, yaw: r() * TAU });
        } else if (cls === CV.trees) {
          const px = x0 + 1.5 + r() * (COVER_CELL - 3), pz = z0 + 1.5 + r() * (COVER_CELL - 3);
          if (g.coast(wx, wz) < 120 && r() < 0.4) P.fan(px, pz, r); else P.garden(px, pz, r);
        }
        break;
      }
      case CV.grass: {
        if (P.lotAt(cx, cz)) break;
        const t = r(), px = x0 + r() * COVER_CELL, pz = z0 + r() * COVER_CELL;
        if (P.builtNear(cx, cz, 50)) { if (t < 0.12) P.garden(px, pz, r); else if (t < 0.12 + 0.25 * P.thin) P.shrub(px, pz, r); }
        else if (t < 0.5 * P.thin) P.put("grass-dry", px, pz, { yaw: r() * TAU, s: 0.8 + r() * 0.6, r: 0.3 });
        break;
      }
      case CV.scrub: {
        const n = (r() < 0.5 ? 1 : 2) * (r() < P.thin ? 1 : 0);
        for (let k = 0; k < n; k++) P.put("scrub-dry", x0 + r() * COVER_CELL, z0 + r() * COVER_CELL, { yaw: r() * TAU, s: 0.7 + r() * 0.7, r: 0.6 });
        if (r() < 0.05) P.tree("tamarisk-adult", x0 + r() * COVER_CELL, z0 + r() * COVER_CELL, r);
        break;
      }
      case CV.lot: case CV.wet: {
        const t = r();
        if (t < 0.03 * P.thin) P.put(cls === CV.wet ? "grass-dry" : "scrub-dry", x0 + r() * COVER_CELL, z0 + r() * COVER_CELL, { yaw: r() * TAU, s: 0.6 + r() * 0.5, r: 0.5 });
        else if (cls === CV.lot && t > 0.997) P.put("tyres", x0 + r() * COVER_CELL, z0 + r() * COVER_CELL, { yaw: r() * TAU, r: 0.5 });
        break;
      }
      case CV.marsh: {
        // (a phone: every other cell, the stands bigger)
        if (P.p.mobile && ((a + b) & 1)) break;
        if (g.road(wx, wz) < 5) {
          // (by a track: small ones, up to its edge)
          for (let k = 0; k < (P.p.mobile ? 3 : 5); k++) reed(P, x0 + r() * COVER_CELL, z0 + r() * COVER_CELL, r, 0.42 + r() * 0.16, 1.3);
          break;
        }
        // (anywhere in the cell, or a little over its edge, big and small, some cells with two: one in the middle
        // of each showed from the air as rows; the beds stand taller and lower in drifts)
        for (let k = P.p.mobile || r() > 0.4 ? 1 : 2; k > 0; k--) {
          const tall = vnoise(wx, wz, 46, 9), size = (P.p.mobile ? 1.05 : 0.66) + 0.4 * tall + r() * 0.42;
          reed(P, cx + (r() - 0.5) * 10, cz + (r() - 0.5) * 10, r, size, P.p.mobile ? 2.4 : 1.7);
        }
        break;
      }
      case CV.bush: case CV.thicket: {
        // (thicker on Kubbar than on the flats)
        const isle = P.ox > 45000, n = cls === CV.thicket ? 5 + Math.floor(r() * 4) : isle ? 2 + Math.floor(r() * 4) : 1 + Math.floor(r() * 3);
        for (let k = 0; k < n; k++) {
          const px = x0 + r() * COVER_CELL, pz = z0 + r() * COVER_CELL, q = r();
          if (r() > P.thin || bareGround(px + P.ox, pz + P.oz, 0.8)) continue;
          // (salt bushes, green and dry; on the mainland's flats a tamarisk among them)
          if (q < 0.1 && P.ox < 0) P.tree(r() < 0.7 ? "tamarisk-adult" : "tamarisk-old", px, pz, r, {}, 0.8 + r() * 0.3);
          else if (q < (isle ? 0.72 : 0.55)) P.put("willow-hedge", px, pz, { yaw: r() * TAU, s: 0.5 + r() * 0.55, sy: 0.35 + r() * 0.3, r: isle ? 0.6 : 0.8 });
          else P.put("scrub-dry", px, pz, { yaw: r() * TAU, s: 0.8 + r() * 0.8, r: 0.7 });
        }
        break;
      }
      case CV.sand: desert(P, x0, z0, r); break;
      default: break;
    }
  }
}

/** a stand of reeds, `k` of its full size, `room` m to itself: out of the open water but for its toes, off the hides' ground */
function reed(P: Planter, x: number, z: number, r: () => number, k: number, room: number): boolean {
  const wx = x + P.ox, wz = z + P.oz;
  if (openWater(wx, wz) > -1.2 * k || bareGround(wx, wz, 2.5 + 2 * k)) return false;
  // (a small stand's nearly as tall as a wide one)
  return P.put("reeds", x, z, { yaw: r() * TAU, s: k, sy: (0.55 + 0.4 * Math.min(1, k)) * (0.8 + r() * 0.35), r: room });
}

/** the reeds along the pools' edges, stand by stand, so that the water ends in them and not in a line of cells */
function reedRims(P: Planter): void {
  for (const ring of POOL_RINGS) {
    if (ring.x1 < P.ox || ring.x0 > P.ox + TILE || ring.z1 < P.oz || ring.z0 > P.oz + TILE) continue;
    let left = 0;
    ring.p.forEach((a, i) => {
      const b = ring.p[(i + 1) % ring.p.length]!, L = hyp(b[0] - a[0], b[1] - a[1]);
      if (L < 1e-3) return;
      const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
      for (; left < L; left += P.p.mobile ? 6.5 : 4.2) {
        const r = rnd(hashOf(Math.round((a[0] + dx * left) * 4), Math.round((a[1] + dz * left) * 4), 31) * 4294967296);
        // (a gap here and there: bare mud, where the birds come down)
        if (r() < 0.12) continue;
        const k = 0.6 + r() * 0.3, x = a[0] + dx * left - P.ox, z = a[1] + dz * left - P.oz, o = 1.6 + r() * 1.4;
        // (whichever side of the line is out of the water)
        const s = openWater(x + P.ox - dz * 1.5, z + P.oz + dx * 1.5) < 0 ? 1 : -1;
        reed(P, x - dz * o * s, z + dx * o * s, r, k, 1.9);
      }
      left -= L;
    });
  }
}

/** a cell of open desert: scrub and grass, thicker in some stretches; rocks where it's gravelly */
function desert(P: Planter, x0: number, z0: number, r: () => number): void {
  const g = P.p.ground, wx = x0 + P.ox + COVER_CELL / 2, wz = z0 + P.oz + COVER_CELL / 2;
  const coast = g.coast(wx, wz);
  if (coast < 30) return;
  if (g.road(wx, wz) < 8) return;
  if (P.builtNear(x0 + COVER_CELL / 2, z0 + COVER_CELL / 2, 40)) return;
  // (inside the air base's fence it's kept: no rocks, little scrub)
  const kept = baseOut(wx, wz) < 12;
  const n1 = vnoise(wx, wz, 260, 1) * (kept ? 0.45 : 1), n2 = vnoise(wx, wz, 90, 2), n3 = kept ? 0 : vnoise(wx, wz, 420, 3);
  const scrub = (0.09 + 0.55 * n1 * n1 * (0.6 + 0.8 * n2)) * P.thin, grass = (0.05 + 0.15 * n2) * P.thin, rock = n3 > 0.62 ? 0.22 * (n3 - 0.62) / 0.38 * P.thin : 0;
  if (r() < scrub) P.put("scrub-dry", x0 + r() * COVER_CELL, z0 + r() * COVER_CELL, { yaw: r() * TAU, s: 0.6 + r() * 0.9, r: 0.8 });
  if (r() < grass) P.put("grass-dry", x0 + r() * COVER_CELL, z0 + r() * COVER_CELL, { yaw: r() * TAU, s: 0.7 + r() * 0.6, r: 0.3 });
  if (r() < rock) {
    const q = r(), k = 0.6 + r() * 1.4;
    P.put(q < 0.45 ? "rock-tan" : q < 0.75 ? "rock-pale" : "rock-red", x0 + r() * COVER_CELL, z0 + r() * COVER_CELL, { yaw: r() * TAU, s: k, sy: k * (0.7 + r() * 0.5), r: 0.5 * k });
  }
  if (r() < 0.004 * P.thin && !kept) P.tree("tamarisk-adult", x0 + r() * COVER_CELL, z0 + r() * COVER_CELL, r);
}

/** the street furniture: bus shelters at the bus stops, dumpsters on the kerbs by the junctions */
function furniture(P: Planter): void {
  const t = P.p.tile;
  if (!t) return;
  for (const pt of t.points) {
    if (pt.kind !== "bus_stop") continue;
    const x = pt.x - P.ox, z = pt.z - P.oz;
    const road = P.nearestRoad(x, z, 25, rd => rd.urban && rd.r.cls !== "service");
    if (!road) continue;
    const off = road.rd.h + KERB_W + Math.min(road.rd.st.side, 2.5) * 0.5 + 0.7, side = road.side;
    const [rx, rz, dx, dz] = at(road.rd.pts, road.rd.len, road.s);
    const px = rx - dz * side * off, pz = rz + dx * side * off;
    // (its front, +z, to the road)
    P.put("bus-shelter", px, pz, { yaw: facing(dz * side, -dx * side), r: 1.5, on: "kerb" });
  }
  // the pavements' (a shelter only where none's mapped near)
  const mapped = t.points.filter(q => q.kind === "bus_stop");
  const degree = new Map(t.nodes.map(n => [n.id, n.kind === "edge" ? 0 : n.degree] as const));
  for (const rd of P.rds) {
    const q = rd.r;
    if (!rd.urban || q.bridge || q.tunnel || q.layer !== 0) continue;
    const things = streetside({ cls: q.cls, oneWay: q.oneWay, roundabout: q.roundabout, width: q.width, urban: true, ja: (degree.get(q.a) ?? 0) >= 3, jb: (degree.get(q.b) ?? 0) >= 3 }, lengthOf(q.pts), lampPhase(q.way), P.p.mobile);
    if (!things.length) continue;
    const pts = q.pts.map(([x, z]) => [x - P.ox, z - P.oz] as P2), len = [0];
    for (let k = 1; k < pts.length; k++) len.push(len[k - 1]! + hyp(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1]));
    const [from, to0] = P.straight.get(rd)!;
    for (const g of things) {
      if (g.s < from + g.half + 0.3 || g.s > to0 - g.half - 0.3) continue;
      const [rx, rz, dx, dz, k, u] = along1(pts, len, g.s), off = q.width / 2 + g.off, x = rx - dz * g.side * off, z = rz + dx * g.side * off;
      if (g.what === "shelter" && mapped.some(m => hyp(m.x - x - P.ox, m.z - z - P.oz) < 300)) continue;
      // (never before a gate, nor at the back of a pavement where there's a shop's door)
      if (P.byGate(x, z) || P.atDrive(x, z, g.half + 1.6) || ((g.what === "bench" || g.what === "power-box" || g.what === "water-cooler") && P.inBuilding(x, z, g.what === "bench" ? 2.2 : 0.7))) continue;
      const y = q.ys[k]! + (q.ys[k + 1]! - q.ys[k]!) * u + H.road + H.raised - 0.01, to = facing(dz * g.side, -dx * g.side), r = rnd(hashOf(q.way, g.n, g.side) * 4294967296), o: Placing = { on: "kerb", y, r: g.half + 0.1 };
      switch (g.what) {
        // (their fronts, +z, to the road; a bench's too, its back to the wall; a panel's across the way, for who drives by)
        case "shelter": P.put("bus-shelter", x, z, { ...o, yaw: to, r: 1.5 }); break;
        case "mupi": P.put(r() < 0.5 ? "mupi-a" : "mupi-b", x, z, { ...o, yaw: to + Math.PI / 2 + (r() < 0.5 ? Math.PI : 0), r: 0.7 }); break;
        case "planter": if (P.put("planter", x, z, { ...o, yaw: to })) for (const e of [-0.33, 0.3]) { const hedge = r() < 0.75, k = hedge ? 0.4 : 0.6; P.put(hedge ? "willow-hedge" : "bottlebrush", x + dx * e, z + dz * e, { on: "kerb", y: y + 0.42, within: true, r: 0.1, yaw: r() * TAU, s: k + r() * 0.06, sy: k + r() * 0.14 }); } break;
        case "tree": {
          if (P.inBuilding(x, z, 1.7) || !P.put("tree-pit", x, z, { ...o, yaw: to, y: y + 0.01 })) break;
          // (a street has one kind of tree, a stretch at a time)
          const kind = hashOf(q.way, 41), p2: Placing = { on: "kerb", y: y - 0.03, within: true, r: 0.6 };
          if (kind < 0.45) P.palm(x, z, r, p2); else if (kind < 0.7) P.tree("bauhinia", x, z, r, p2, 0.85); else if (kind < 0.85) P.tree("fig", x, z, r, p2); else P.tree("willow-hedge", x, z, r, p2, 1.7);
          break;
        }
        default: P.put(g.what, x, z, { ...o, yaw: to + (g.what === "litter-bin" || g.what === "bollard" ? (r() - 0.5) * 0.2 : 0) });
      }
    }
  }
}

/** a point `s` along a line: where, which way, on which piece and how far along that (0 … 1) */
function along1(pts: P2[], len: number[], s: number): [number, number, number, number, number, number] {
  let k = 0;
  while (k < pts.length - 2 && len[k + 1]! < s) k++;
  const a = pts[k]!, b = pts[k + 1]!, l = len[k + 1]! - len[k]! || 1, u = Math.max(0, Math.min(1, (s - len[k]!) / l));
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, (b[0] - a[0]) / l, (b[1] - a[1]) / l, k, u];
}

const BOARDS = new Set(["motorway", "trunk", "primary", "secondary"]);

/** hoardings beside the main roads; a builder's skip on an empty plot; the board where a street stops at the sand */
function wayside(P: Planter): void {
  const t = P.p.tile;
  if (!t || onFailaka(P.ox + 500, P.oz + 500)) return;
  for (const rd of P.rds) {
    const q = rd.r;
    if (q.bridge || q.tunnel || q.layer !== 0) continue;
    if (P.town && BOARDS.has(q.cls) && rd.L > 90) {
      const off = rd.h + (rd.urban ? KERB_W + rd.st.side + 5 : rd.st.side + 9);
      for (const side of q.oneWay ? [1] : [1, -1]) for (let s = 40 + hashOf(q.way, side, 51) * 220; s < rd.L - 40; s += 330 + hashOf(q.way, Math.round(s), 52) * 260) {
        const n = hashOf(q.way, Math.round(s), side + 53);
        if (n > 0.62) continue;
        // (clear ground a little further along, if there's none just here)
        for (let k = 0; k < 5; k++) {
          const [x, z, dx, dz] = at(rd.pts, rd.len, s + k * 14), px = x - dz * side * off, pz = z + dx * side * off;
          // (turned to who's coming, a little to the road)
          if (P.inBuilding(px, pz, 6) || P.nearJunction(px, pz, 8)) continue;
          if (P.put(n < 0.31 ? "billboard-a" : "billboard-b", px, pz, { yaw: facing(-dx, -dz) - side * 0.25, r: 2.4 })) break;
        }
      }
    }
    if (rd.L > 60 && q.cls === "residential" && P.town) {
      // a skip on a plot nobody's built on
      const n = hashOf(q.way, 61);
      if (n < 0.1) {
        const side = n < 0.05 ? 1 : -1, off = rd.h + (rd.urban ? KERB_W + rd.st.side : 1) + 2.6, [x, z, dx, dz] = at(rd.pts, rd.len, rd.L * (0.25 + 5 * n)), px = x - dz * side * off, pz = z + dx * side * off;
        if (!P.nearJunction(px, pz)) P.put("skip", px, pz, { yaw: Math.atan2(-dz, dx) + (n * 60 % 1 - 0.5) * 0.3, r: 2 });
      }
    }
  }
  // the streets' real ends (the way's last node, nothing else there, nothing built within reach)
  const by = new Map(t.nodes.map(n => [n.id, n] as const));
  for (const rd of P.rds) {
    const q = rd.r;
    if (q.cls !== "residential" && q.cls !== "unclassified" && q.cls !== "tertiary" && q.cls !== "secondary" || rd.L < 30 || q.bridge || q.tunnel) continue;
    for (const end of [0, 1] as const) {
      const nd = by.get(end ? q.b : q.a);
      if (!nd || nd.kind === "edge" || nd.degree !== 1) continue;
      if (t.points.some(p => p.kind === "turning_circle" && hyp(p.x - nd.x, p.z - nd.z) < 12)) continue;
      const [x, z, dx, dz] = at(rd.pts, rd.len, end ? rd.L : 0), s = end ? 1 : -1, px = x + dx * s * 1.1, pz = z + dz * s * 1.1;
      if (P.inBuilding(px, pz, 0.8)) continue;
      const n = Math.max(1, Math.floor((2 * rd.h) / 3.1));
      for (let k = 0; k < n; k++) { const o = (k - (n - 1) / 2) * 3.1; P.put("end-board", px - dz * o, pz + dx * o, { on: "road", yaw: facing(-dx * s, -dz * s), r: 0.5 }); }
    }
  }
}

/** the beaches by town: umbrellas in twos and threes with chairs; fishing boats moored off the shore */
function shore(P: Planter): void {
  const t = P.p.tile, g = P.p.ground;
  if (!t || t.ground !== 2 || !P.town) return;
  for (let z = 10; z < TILE; z += 22) for (let x = 10; x < TILE; x += 22) {
    const wx = x + P.ox, wz = z + P.oz, c = g.coast(wx, wz);
    if (c > 8 && c < 40) {
      if (hashOf(Math.floor(wx / 22), Math.floor(wz / 22), 21) > 0.1) continue;
      const cv = P.coverAt(x, z);
      if ((cv !== CV.sand && cv !== -1) || g.road(wx, wz) < 5 || g.height(wx, wz) > 4) continue;
      const r = rnd(hashOf(Math.floor(wx), Math.floor(wz), 22) * 4294967296), n = 2 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) {
        const ux = x + (r() - 0.5) * 14, uz = z + (r() - 0.5) * 14;
        if (!P.put("beach-umbrella", ux, uz, { yaw: r() * TAU, r: 1.4 })) continue;
        const a = r() * TAU;
        P.put("plastic-chair", ux + Math.cos(a) * 1.4, uz + Math.sin(a) * 1.4, { yaw: r() * TAU, r: 0.3 });
      }
    } else if (c < -18 && c > -90) {
      if (hashOf(Math.floor(wx / 22), Math.floor(wz / 22), 23) > 0.012) continue;
      const r = rnd(hashOf(Math.floor(wx), Math.floor(wz), 24) * 4294967296);
      if (g.height(wx, wz) > -2.5) continue;
      P.put("fishing-boat", x, z, { yaw: r() * TAU, on: "sea", y: -1.7, r: 9, s: 0.75 + r() * 0.3 });
    }
  }
}

/** Plant a tile. */
export function planFlora(p: PlanInput): FloraPlan {
  const P = new Planter(p);
  // (the most telling first: a tile that's full keeps them, not the desert's scrub)
  medians(P);
  furniture(P);
  wayside(P);
  verges(P);
  lots(P);
  areas(P);
  shore(P);
  reedRims(P);
  cover(P);
  return P.plan();
}

/** a plan's instances of one model, as objects (the tests, the debugging) */
export function instancesOf(plan: FloraPlan, name: FloraName): { x: number; y: number; z: number; yaw: number; s: number; sy: number }[] {
  const a = plan.inst[F[name]]!, out = [];
  for (let k = 0; k < a.length; k += STRIDE) out.push({ x: a[k]!, y: a[k + 1]!, z: a[k + 2]!, yaw: a[k + 3]!, s: a[k + 4]!, sy: a[k + 5]! });
  return out;
}

/** how far from a road's centre line its kerbs and pavements (or shoulders) reach: what's planted off the medians keeps beyond it */
export function roadClear(r: TileRoad, urban: boolean): number {
  const st = styleOf(r.cls), side = r.roundabout ? 1.5 : st.side;
  return r.cls === "service" ? Math.max(1.2, r.width / 2) + 0.6 : urban ? Math.max(1.2, r.width / 2) + KERB_W + side : Math.max(1.2, r.width / 2) + side;
}

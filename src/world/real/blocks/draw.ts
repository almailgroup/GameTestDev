/**
 * Real-size Kuwait's buildings, drawn: a tile's buildings joined into one mesh (the facade material),
 * the small things that repeat by the thousand (rooftop water tanks, AC units, dishes, palms) instanced,
 * the physics as boxes (and triangles where no box fits), and the spots for the layers that come later.
 *
 * The look is the building kit's (kit/lib/homes.ts and friends): cream, sand, terracotta and white
 * limestone villas behind high privacy walls with ornate gates and lamps on the pillars, a mazalla over
 * the cars, a diwaniya on the corner, tanks and dishes on the roofs; Hawalli's apartment blocks over a row
 * of lit shop signs; warehouses with roll-up shutters; the neighbourhood mosque's dome and minaret; the
 * co-op and the corner baqala; walled farms with their palms and greenhouses. Here it's done in far fewer
 * triangles (a few hundred a villa), the windows drawn by the shader.
 */
import type { PropKind } from "../../env/propSpots";
import type { TreeKind } from "../../env/treeSpots";
import type { SoundKind } from "../../env/soundSpots";
import { TILE } from "../geo";
import type { RealTile } from "../types";
import type { Hangout } from "../../kuwait/metro/hangouts";
import type { PackedRoad } from "../blocksBuilder";
import { FLAG, KINDS, type BlockEnv, type BuildingTile, type RealBuilding } from "./decode";
import { ruin } from "./ruin";
import { keeperOf } from "../diwaniyas/keepers";
import { keepsOf } from "./keeps";
import { gateDoor, hangoutsAt, kerbCars, lotCars, park as parkCar, prunePeople, Stood, type CarPlace } from "./life";
import { centroidOf, Geo, type Facade, type GeoArrays, inset, inside, minRect, rectAt, rectYaw, rgb, ringArea, rng, shoelace, triangulate, type P2, type Paint, type Rect } from "./mesh";
import { balconies, edgeLength, edgeNormal, floorY, frameYaw, fromFrame, fullLevels, gatesOf, outerDoors, planOf, POST, POST_OUT, yardAt, type OuterDoor, type Plan } from "./plan";
import { Edge, M, Portal, type Finish } from "./look";
import { castTile } from "./styles";
import { front, Kerbs, setBack, sit } from "./parking";
import { fileParts, type Span } from "./parts";
import { bayAt, DOOR_NAMES, hasBalcony, NO_DOOR, openingsOf, SPEC, SPECS, type WallBays } from "./specs";
import { BADGE_CELL, boardFor, NAME_CELL, NAMES, SHOP_TYPES, TRADE_CELL, TRADES } from "./signs";
import { Layer } from "./textures";

/** where later layers furnish a tile (all world coordinates) */
export interface BlockSpots {
  trees: { kind: TreeKind; x: number; y: number; z: number; h: number; yaw: number; seed: number }[];
  props: { kind: PropKind; x: number; y: number; z: number; yaw: number; w: number; h: number; d: number; seed: number }[];
  /** lamps: gate pillars, shop fronts, minarets (x, y, z of the light): the same ones at every level of detail */
  lamps: [number, number, number][];
  flags: { x: number; y: number; z: number; len: number }[];
  sounds: { kind: SoundKind; x: number; y: number; z: number }[];
  /** parked cars (blocks/life.ts), and where people gather */
  cars: CarPlace[];
  people: Hangout[];
  /** the balconies' open rails (for the season's lights: season/SeasonStreets.ts), seven numbers each: x, z of its one end and of its other (the street's on the right going from the first to the second), its top, and a number of the building's own and of its own */
  rails: number[];
}

// ---- the palettes (the rest: look.ts) ------------------------------------------------------------------

const SHADES = ["#e8e0cc", "#b7c4c9", "#c9b190", "#6d8576", "#a9b7c4"] as const;
const FUEL = [
  { fascia: "#c8102e", trim: "#f1f1ee" },   // KNPC
  { fascia: "#00843d", trim: "#f1f1ee" },   // Oula
  { fascia: "#f29100", trim: "#2b2b2b" },   // Soor
] as const;
/** the shops that put out an awning, and its colours */
const SHADY = new Set<string>(["baqala", "bakery", "cafe", "restaurant", "perfume", "clothes"]);
const AWNINGS = ["#a8322a", "#1f6a4a", "#24508a", "#b5762a", "#5b2e3e", "#3a3f45"] as const;
const LAMP = "#ffe2a8";

const hyp = (a: number, b: number): number => Math.sqrt(a * a + b * b);
const pick = <T>(r: () => number, l: readonly T[]): T => l[Math.floor(r() * l.length) % l.length]!;

/** a building's height to its roof, m (its own, else from its storeys and kind) */
export function buildingHeight(b: Pick<RealBuilding, "kind" | "levels" | "height" | "seed">): number {
  if (b.height > 0) return b.height;
  const L = Math.max(1, b.levels);
  switch (b.kind) {
    case "villa": return Math.min(L, 2) * 3.4;
    case "apartment": return L * 3.2;
    case "mosque": return 7.5;
    case "warehouse": return 8 + (b.seed % 3);
    case "workshop": return 5.5;
    case "hangar": return 12;
    case "shed": return 3.6;
    case "greenhouse": return 3;
    case "canopy": return 4.6;
    case "tank": return 10 + (b.seed % 5);
    case "fuel": return 5.6;
    case "mall": return Math.max(L, 3) * 5;
    case "coop": return 8;
    case "baqala": return 4.4;
    case "park": case "yard": return 0;
    case "farm": return 4;
    case "diwaniya": return 4;
    case "stadium": return 16;
    case "school": return L * 3.8;
    default: return L * 3.6;
  }
}

// ---- instanced small things ------------------------------------------------------------------------------

/** the small things drawn instanced (finish.ts has their shapes) */
export type InstKind = "tank" | "ac" | "dish" | "palm" | "tree";
export const INST_KINDS: InstKind[] = ["tank", "ac", "dish", "palm", "tree"];

/** a tile's buildings as plain arrays (what a worker sends back) */
export interface BlockArrays {
  i: number;
  j: number;
  lod: 0 | 1 | 2;
  /** the joined mesh's vertices and triangles, relative to the tile's corner (null: nothing drawn) */
  mesh: GeoArrays | null;
  /** its triangles */
  triangles: number;
  /** each small thing's instances, 6 numbers each: x, y, z (local), yaw, scale, scale up */
  inst: Partial<Record<InstKind, Float32Array>>;
  /** the physics (world): boxes (7 each, see BlockSolids) and triangles (lod 0 only) */
  boxes: Float32Array;
  tris: Float32Array;
  /** the houses' parking strips and ramps (lod 0): ground, to walk and drive on (world, 9 numbers a triangle) */
  pads: Float32Array;
  /** whose each box and triangle is: 1 + the building's place in the tile, 0 nobody's (what's left in when a building's opened) */
  boxOf: Uint16Array;
  triOf: Uint16Array;
  /** the buildings you can go into, and their doors (lod 0): see HOME and DOOR */
  homes: Float32Array;
  doors: Float32Array;
  spots: BlockSpots;
  /** the buildings as what they hide (engine/core/sight.ts), end to end: whose (as `boxOf`), corners, top, then the corners (world x, z) */
  covers: Float32Array;
}

/**
 * A building you can go into, in `BlockArrays.homes`: its place in the tile, its kind (KINDS), its middle
 * (world x, z) and how far its corners are, its ground floor's level, its storeys, and the piece of the
 * joined mesh's index that's its own walls and roof, and its gates' (first, count): what's hidden while
 * the opened building stands there instead.
 */
export const HOME = { index: 0, kind: 1, x: 2, z: 3, r: 4, y: 5, levels: 6, first: 7, count: 8, gateFirst: 9, gateCount: 10, keeps: 11, SIZE: 12 } as const;
/** a door in `BlockArrays.doors`: whose (its row in `homes`), what it opens on (DOOR_NAMES; −1 a lot's gate for people, −2 for vehicles), its middle at the sill (world), which way is out, its width and height, its shop's kind (SHOP_TYPES; −1 none), its bay of the front, a gate's colour (0xrrggbb; −1 a door) */
export const DOOR = { home: 0, kind: 1, x: 2, y: 3, z: 4, nx: 5, nz: 6, w: 7, h: 8, shop: 9, bay: 10, tint: 11, SIZE: 12 } as const;

/** a diwaniya's way in through its lot's wall is this wide, m */
const GUEST = 2.1;
/** a gate wider than this has two leaves, m */
export const GATE_PAIR = 1.4;

// ---- the tile ---------------------------------------------------------------------------------------------

/** the kinds people gather at (blocks/life.ts) */
const LIFE_KINDS = new Set<string>(["commercial", "baqala", "mall", "apartment", "coop", "mosque", "park", "civic", "tower", "hospital", "school", "villa", "diwaniya"]);

let scratch: Geo | null = null;

class Ctx {
  readonly g: Geo;
  readonly inst: Record<InstKind, number[]> = { tank: [], ac: [], dish: [], palm: [], tree: [] };
  readonly boxes: number[] = [];
  readonly tris: number[] = [];
  readonly boxOf: number[] = [];
  readonly triOf: number[] = [];
  readonly homes: number[] = [];
  readonly doors: number[] = [];
  readonly covers: number[] = [];
  /** the building being drawn (its place in the tile), and whose the next solids are (1 + its place; 0: nobody's) */
  at = 0;
  owner = 0;
  /** what else stands in houses' yards (diwaniyas) */
  inYards: P2[][] = [];
  /** the round stair on the front of the building being drawn (relief), which its yard keeps clear of */
  drum: { x: number; z: number; R: number } | null = null;
  /** what stands about, and where nobody parks: before those ways in, on the houses' ramps */
  readonly stood = new Stood();
  /** the houses' parking strips and ramps, as what wheels and feet stand on (world, 9 numbers a triangle) */
  readonly pads: number[] = [];
  readonly guests: { x: number; z: number; nx: number; nz: number; lot: P2[] }[] = [];
  readonly spots: BlockSpots = { trees: [], props: [], lamps: [], flags: [], sounds: [], cars: [], people: [], rails: [] };
  /** road points by 32 m cell (for which way a shop faces) */
  private roadCells: Map<number, number[]> | null = null;

  constructor(readonly ox: number, readonly oz: number, readonly env: BlockEnv, readonly lod: 0 | 1 | 2, readonly tile: Partial<RealTile>) {
    // (one set of arrays, reused tile after tile: the meshes copy out of them)
    this.g = (scratch ??= new Geo(1 << 17)).reset();
  }

  /** one instance of a small thing (local x, z; y absolute), scaled s (and sy up) */
  put(kind: InstKind, x: number, y: number, z: number, yaw: number, s: number, sy = s): void {
    // (a phone does without the AC units and dishes: a third of a tile's small things, hardly seen)
    if (this.env.mobile && (kind === "ac" || kind === "dish")) return;
    this.inst[kind].push(x, y, z, yaw, s, sy);
    const wx = x + this.ox, wz = z + this.oz;
    if (kind === "palm" || kind === "tree") this.spots.trees.push({ kind: kind === "palm" ? "date" : "garden", x: wx, y, z: wz, h: sy, yaw, seed: (wx * 73856093) ^ (wz * 19349663) });
    else this.spots.props.push({ kind: kind as PropKind, x: wx, y, z: wz, yaw, w: 0, h: 0, d: 0, seed: (wx * 73856093) ^ (wz * 19349663) });
  }

  box(cx: number, y0: number, cz: number, hx: number, hz: number, y1: number, yaw: number): void {
    if (this.lod !== 0) return;
    this.boxes.push(cx + this.ox, (y0 + y1) / 2, cz + this.oz, hx, (y1 - y0) / 2, hz, yaw);
    this.boxOf.push(this.owner);
  }

  /** what an outline hides, up to `top`: its walls stand all round it, from under the ground */
  cover(r: P2[], top: number): void {
    const back = shoelace(r) < 0, n = r.length;
    if (n < 3) return;
    this.covers.push(this.at + 1, n, top);
    for (let k = 0; k < n; k++) { const p = r[back ? n - 1 - k : k]!; this.covers.push(p[0] + this.ox, p[1] + this.oz); }
  }

  /** a building you can go into: written down with its doors, and what's hidden when it's opened */
  open(p: Plan, first: number, count: number): void {
    const [cx, cz] = centroidOf(p.ring), row = this.homes.length / HOME.SIZE;
    let r = 0;
    for (const [x, z] of p.ring) r = Math.max(r, hyp(x - cx, z - cz));
    this.homes.push(this.at, KINDS.indexOf(p.kind), cx + this.ox, cz + this.oz, r, p.f0, p.levels, first, count, 0, 0, keepsOf(p));
    for (const d of outerDoors(p)) this.doors.push(row, DOOR_NAMES.indexOf(d.kind), d.x + this.ox, d.y, d.z + this.oz, d.nx, d.nz, d.w, d.h, d.shop >= 0 ? SHOP_TYPES.indexOf(p.shops[d.shop]!.type) : -1, d.bay, -1);
  }

  private roadSegs: Map<number, number[]> | null = null;
  /** how far (x, z) is from the nearest road's edge, m (its middle line less half its width; Infinity: none near) */
  roadGap(x: number, z: number): number {
    if (!this.tile.roads) return Infinity;
    if (!this.roadSegs) {
      this.roadSegs = new Map();
      for (const r of this.tile.roads) if (!r.bridge && !r.tunnel && (r as { flat?: boolean }).flat !== false) for (let k = 0; k + 1 < r.pts.length; k++) {
        const [x0, z0] = r.pts[k]!, [x1, z1] = r.pts[k + 1]!, n = Math.max(1, Math.ceil(hyp(x1 - x0, z1 - z0) / 16)), seen = new Set<number>();
        for (let q = 0; q <= n; q++) {
          const key = Math.floor((x0 + (x1 - x0) * q / n) / 32) * 100003 + Math.floor((z0 + (z1 - z0) * q / n) / 32);
          if (seen.has(key)) continue;
          seen.add(key);
          (this.roadSegs.get(key) ?? this.roadSegs.set(key, []).get(key)!).push(x0, z0, x1, z1, r.width / 2);
        }
      }
    }
    let best = Infinity;
    const cx = Math.floor(x / 32), cz = Math.floor(z / 32);
    for (let a = cx - 1; a <= cx + 1; a++) for (let b = cz - 1; b <= cz + 1; b++) {
      const c = this.roadSegs.get(a * 100003 + b);
      if (c) for (let k = 0; k < c.length; k += 5) {
        const dx = c[k + 2]! - c[k]!, dz = c[k + 3]! - c[k + 1]!, t = Math.max(0, Math.min(1, ((x - c[k]!) * dx + (z - c[k + 1]!) * dz) / (dx * dx + dz * dz || 1)));
        best = Math.min(best, hyp(c[k]! + dx * t - x, c[k + 1]! + dz * t - z) - c[k + 4]!);
      }
    }
    return best;
  }

  /** the nearest road point's direction from a point (world), within 45 m (null: none) */
  roadDir(x: number, z: number): P2 | null {
    if (!this.tile.roads) return null;
    if (!this.roadCells) {
      this.roadCells = new Map();
      for (const r of this.tile.roads) {
        for (let k = 0; k + 1 < r.pts.length; k++) {
          const [x0, z0] = r.pts[k]!, [x1, z1] = r.pts[k + 1]!, L = hyp(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 8));
          for (let q = 0; q <= n; q++) {
            const px = x0 + (x1 - x0) * q / n, pz = z0 + (z1 - z0) * q / n, key = Math.floor(px / 32) * 100003 + Math.floor(pz / 32);
            let c = this.roadCells.get(key);
            if (!c) this.roadCells.set(key, c = []);
            c.push(px, pz);
          }
        }
      }
    }
    let best = 45 * 45, bx = 0, bz = 0;
    const cx = Math.floor(x / 32), cz = Math.floor(z / 32);
    for (let a = cx - 2; a <= cx + 2; a++) for (let b = cz - 2; b <= cz + 2; b++) {
      const c = this.roadCells.get(a * 100003 + b);
      if (!c) continue;
      for (let k = 0; k < c.length; k += 2) { const d = (c[k]! - x) ** 2 + (c[k + 1]! - z) ** 2; if (d < best) { best = d; bx = c[k]!; bz = c[k + 1]!; } }
    }
    if (best >= 45 * 45) return null;
    const L = hyp(bx - x, bz - z) || 1;
    return [(bx - x) / L, (bz - z) / L];
  }
}

const PAINTS = new Map<string, Paint>();
/** a paint (cached: the same few hundred are asked for again and again) */
function paint(c: string, o?: Omit<Paint, "col">): Paint {
  const key = o ? `${c}|${o.glow ?? 0}|${o.gloss ?? 0}|${o.layer ?? 0}|${o.seed ?? 0}` : c;
  let p = PAINTS.get(key);
  if (!p) {
    p = { col: rgb(c), ...o };
    if (PAINTS.size > 20000) PAINTS.clear();
    PAINTS.set(key, p);
  }
  return p;
}

/** walls round a ring from y0 to y1 (every edge), a flat roof at `roof` if given */
function extrude(g: Geo, r: P2[], y0: number, y1: number, p: Paint, roof: Paint | null, roofY = y1): void {
  for (let k = 0, n = r.length; k < n; k++) {
    const a = r[k]!, b = r[(k + 1) % n]!;
    g.wall(a[0], a[1], b[0], b[1], y0, y0, y1, y1, p);
  }
  if (roof) g.flat(r, triangulate(r), roofY, roof, 0, 0);
}

/** a parapet's coping: the band between the ring and its inset, at y */
function coping(g: Geo, r: P2[], y: number, p: Paint, w = 0.3): void {
  const q = inset(r, w);
  for (let k = 0, n = r.length; k < n; k++) {
    const a = r[k]!, b = r[(k + 1) % n]!, c = q[(k + 1) % n]!, d = q[k]!;
    g.quad([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [d[0], y, d[1]], [0, 1, 0], p);
  }
}

/** the solids of an outline: a box if one fits it well, else its walls and roof as triangles */
function solidOf(c: Ctx, r: P2[], y0: number, y1: number, rect?: Rect): void {
  if (c.lod !== 0 || r.length < 3) return;
  const q = rect ?? minRect(r);
  if (ringArea(r) > 0.88 * 4 * q.a * q.b) { c.box(q.x, y0, q.z, q.a, q.b, y1, rectYaw(q)); return; }
  const ox = c.ox, oz = c.oz, t = c.tris, first = t.length;
  for (let k = 0, n = r.length; k < n; k++) {
    const a = r[k]!, b = r[(k + 1) % n]!;
    t.push(a[0] + ox, y0, a[1] + oz, b[0] + ox, y0, b[1] + oz, b[0] + ox, y1, b[1] + oz);
    t.push(a[0] + ox, y0, a[1] + oz, b[0] + ox, y1, b[1] + oz, a[0] + ox, y1, a[1] + oz);
  }
  const tr = triangulate(r);
  for (let k = 0; k < tr.length; k += 3) for (const v of [tr[k]!, tr[k + 1]!, tr[k + 2]!]) t.push(r[v]![0] + ox, y1, r[v]![1] + oz);
  for (let k = first; k < t.length; k += 9) c.triOf.push(c.owner);
}

/** the lowest ground under a ring (local points), less a little (so nothing floats on a slope) */
function baseOf(c: Ctx, r: P2[]): number {
  return lowestUnder(c, r) - (c.env.sink ?? 0.15);
}

/** the lowest ground along a ring (local points): at its corners and every few metres along its edges (a dip mid-edge shows too) */
function lowestUnder(c: Ctx, r: P2[]): number {
  let lo = Infinity;
  const ox = c.ox, oz = c.oz, gr = c.env.ground;
  for (let k = 0, n = r.length; k < n; k++) {
    const a = r[k]!, b = r[(k + 1) % n]!;
    lo = Math.min(lo, gr(a[0] + ox, a[1] + oz));
    const m = Math.floor(hyp(b[0] - a[0], b[1] - a[1]) / EDGE_STEP);
    for (let q = 1; q <= m; q++) { const t = q / (m + 1); lo = Math.min(lo, gr(a[0] + (b[0] - a[0]) * t + ox, a[1] + (b[1] - a[1]) * t + oz)); }
  }
  return Number.isFinite(lo) ? lo : 0;
}
/** how far apart the ground is looked at along an edge, m (the fine ground's cell is 1.95 m) */
const EDGE_STEP = 4;

function distToRing(x: number, z: number, r: P2[]): number {
  let best = Infinity;
  for (let k = 0, n = r.length; k < n; k++) {
    const a = r[k]!, b = r[(k + 1) % n]!, dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2));
    best = Math.min(best, hyp(a[0] + dx * t - x, a[1] + dz * t - z));
  }
  return best;
}

// ---- walls and gates ------------------------------------------------------------------------------------

/** a lot wall's longest piece, m: a longer one's cut where the ground's looked at along it */
const WALL_STEP = 8;

/** `way`: its pattern (0 … 4, material.ts), `rails`: solid to 1.15 m and rails over that */
interface WallLook { h: number; col: string; layer: Layer; trim: string; gate: string | null; pillars: boolean; way?: number; rails?: boolean }

/**
 * A lot's walls (following the ground), its gates on the gate edge; edges that run along the building are left out.
 * The lamps on the gates' pillars and over a diwaniya's way in are lit however plainly the tile's drawn, the same
 * ones in the same places: `draw` false (a tile further off, its walls not drawn) leaves the lamps alone.
 */
function lotWalls(c: Ctx, p: { lot: P2[] | null; ring: P2[]; gate: number; plan?: Plan } | Plan, look: WallLook, draw = true): void {
  const lot = p.lot!, ring = p.ring, plan = "look" in p ? p : null, G = plan && look.gate ? gatesOf(plan) : null;
  // (how it's dressed goes by the building's number)
  const n0 = plan?.b.seed ?? Math.round(Math.abs(lot[0]![0] * 7 + lot[0]![1] * 13)), own = look.way === undefined ? n0 % 35 : (n0 % 7) * 5 + look.way;
  const g = c.g, n = lot.length, wp = paint(look.col, { layer: look.layer, seed: own }), tp = paint(look.trim, { layer: Layer.Render }), ox = c.ox, oz = c.oz;
  const leaves: { a: [number, number, number]; b: [number, number, number]; hh: number }[] = [];
  // (not drawn: only the edges that have lamps are gone through)
  const guests = c.guests.some(d => d.lot === lot);
  if (!draw && !guests && !(G && look.pillars)) return;
  const gy = lot.map(([x, z]) => c.env.ground(x + ox, z + oz));
  for (let k = 0; k < n; k++) {
    if (!draw && !guests && k !== G!.edge) continue;
    const a = lot[k]!, bb = lot[(k + 1) % n]!, ya = gy[k]!, yb = gy[(k + 1) % n]!;
    const L = hyp(bb[0] - a[0], bb[1] - a[1]);
    if (L < 0.5) continue;
    // (where it would run along the building's own wall there's none)
    const beside: boolean[] = [], bn = Math.max(1, Math.round(L / 1.2));
    for (let q = 0; q < bn; q++) { const t = (q + 0.5) / bn; beside.push(ring.length > 0 && distToRing(a[0] + (bb[0] - a[0]) * t, a[1] + (bb[1] - a[1]) * t, ring) < 0.55); }
    if (beside.every(v => v)) continue;
    // the pieces of the edge: (from, to, kind) with 0 wall, 1 the car gate, 2 the door, 3 a diwaniya's way in
    // (`full`: as it's drawn in full; the lamps are where those gates are, whatever's drawn)
    const cut = (full: boolean): [number, number, number][] => {
      let parts: [number, number, number][] = [[0, 1, 0]];
      if (G && k === G.edge) {
        // (the vehicles' gate, the people's; further off the people's is wall)
        const cuts = [...(G.car ? [[G.car[0], G.car[1], 1]] : []), ...(G.door && full ? [[G.door[0], G.door[1], 2]] : [])].sort((u, v) => u[0]! - v[0]!) as [number, number, number][];
        parts = [];
        let t = 0;
        for (const q of cuts) { if (q[0] > t + 1e-4) parts.push([t, q[0], 0]); parts.push(q); t = q[1]; }
        if (t < 1 - 1e-4) parts.push([t, 1, 0]);
      } else if (!G && k === (p.gate >= 0 ? p.gate : longest(lot)) && (!look.gate || (p.gate < 0 && plan?.kind === "mosque")) && L > 7) {
        // (no gate: a gap to walk and drive in by)
        const gw = Math.min(6, L * 0.4) / L;
        parts = [[0, 0.5 - gw / 2, 0], [0.5 + gw / 2, 1, 0]];
      }
      // a diwaniya's way in from the street: a gap in the wall before its door, under a lintel, always open
      for (const d of c.guests) {
        if (d.lot !== lot) continue;
        const ex = bb[0] - a[0], ez = bb[1] - a[1], den = d.nx * ez - d.nz * ex;
        if (Math.abs(den) < L * 0.5) continue;
        const out = ((a[0] - d.x) * ez - (a[1] - d.z) * ex) / den, t = ((a[0] - d.x) * d.nz - (a[1] - d.z) * d.nx) / den, w = GUEST / 2 / L, by = (0.45 + POST_OUT) / L;
        if (out < -0.4 || out > 9 || t < w || t > 1 - w || parts.some(q => q[2] !== 0 && q[0] < t && q[1] > t)) continue;
        // (clear of a gate's pillar beside it)
        let t0 = t - w, t1 = t + w;
        for (const q of parts) if (q[2] !== 0) { if (q[1] <= t) t0 = Math.max(t0, q[1] + by); else t1 = Math.min(t1, q[0] - by); }
        if (t - t0 < 0.6 / L || t1 - t < 0.6 / L) continue;
        parts = parts.flatMap(q => (q[2] !== 0 || q[0] >= t1 || q[1] <= t0 ? [q] : ([[q[0], t0, 0], [t0, t1, 3], [t1, q[1], 0]] as [number, number, number][]).filter(e => e[1] - e[0] > 1e-4)));
      }
      if (beside.some(v => v)) {
        const kept: [number, number, number][] = [];
        for (const [t0, t1, kind] of parts) {
          if (kind !== 0) { if (!beside[Math.min(bn - 1, Math.floor((t0 + t1) / 2 * bn))]) kept.push([t0, t1, kind]); continue; }
          let from = -1;
          for (let q = Math.floor(t0 * bn); q <= Math.min(bn - 1, Math.floor(t1 * bn - 1e-9)); q++) {
            const s0 = Math.max(t0, q / bn), s1 = Math.min(t1, (q + 1) / bn);
            if (beside[q]) { if (from >= 0) kept.push([from, s0, 0]); from = -1; } else if (from < 0) from = s0;
            if (q === Math.min(bn - 1, Math.floor(t1 * bn - 1e-9)) && from >= 0) kept.push([from, s1, 0]);
          }
        }
        parts = kept;
      }
      return parts;
    };
    const lit = cut(true), parts = !draw ? [] : c.lod === 0 ? lit : cut(false);
    // (the ground along the edge every few metres, so a long wall follows a bump or a dip)
    // (only where it's off the straight line between the corners by more than the wall's footing hides)
    let m = Math.max(1, Math.ceil(L / WALL_STEP)), ys: number[] = [ya];
    for (let q = 1; q < m; q++) ys.push(c.env.ground(a[0] + (bb[0] - a[0]) * q / m + ox, a[1] + (bb[1] - a[1]) * q / m + oz));
    ys.push(yb);
    if (ys.every((y, q) => Math.abs(y - (ya + (yb - ya) * q / m)) < 0.12)) { m = 1; ys = [ya, yb]; }
    const yAt = (t: number): number => { const f = Math.min(m - 1e-9, Math.max(0, t * m)), q = Math.floor(f); return ys[q]! + (ys[q + 1]! - ys[q]!) * (f - q); };
    const at = (t: number): [number, number, number] => [a[0] + (bb[0] - a[0]) * t, yAt(t), a[1] + (bb[1] - a[1]) * t];
    // the lamps: one on each of a gate's pillars, one under the lintel of a diwaniya's way in
    for (const [t0, t1, kind] of lit) {
      if (kind === 0 || (kind !== 3 && !look.pillars)) continue;
      const o = kind === 3 ? 0 : POST_OUT / L, p0 = at(t0 - o), p1 = at(t1 + o);
      if (kind === 3) c.spots.lamps.push([(p0[0] + p1[0]) / 2 + ox, Math.max(p0[1], p1[1]) + 2.6, (p0[2] + p1[2]) / 2 + oz]);
      else for (const q of [p0, p1]) c.spots.lamps.push([q[0] + ox, q[1] + look.h + 0.6, q[2] + oz]);
    }
    if (!draw) continue;
    // (a wall piece cut where the ground's looked at: the breaks inside it)
    const pieces: [number, number, number][] = [];
    for (const [t0, t1, kind] of parts) {
      if (kind !== 0) { pieces.push([t0, t1, kind]); continue; }
      let s0 = t0;
      for (let q = Math.floor(t0 * m) + 1; q / m < t1 - 1e-6; q++) { pieces.push([s0, q / m, 0]); s0 = q / m; }
      pieces.push([s0, t1, 0]);
    }
    // the physics: a box a stretch of wall (from its lowest ground to its highest top)
    if (c.lod === 0) for (const [t0, t1, kind] of parts) {
      if (kind !== 0) continue;
      const p0 = at(t0), p1 = at(t1);
      let lo = Math.min(p0[1], p1[1]), hi = Math.max(p0[1], p1[1]);
      for (let q = Math.floor(t0 * m) + 1; q / m < t1 - 1e-6; q++) { lo = Math.min(lo, ys[q]!); hi = Math.max(hi, ys[q]!); }
      const Lp = hyp(p1[0] - p0[0], p1[2] - p0[2]), yaw = Math.atan2(-(p1[2] - p0[2]), p1[0] - p0[0]);
      c.box((p0[0] + p1[0]) / 2, lo - 0.3, (p0[2] + p1[2]) / 2, Lp / 2, 0.13, hi + look.h, yaw);
    }
    for (const [t0, t1, kind] of pieces) {
      const p0 = at(t0), p1 = at(t1);
      if (kind === 0) {
        const railed = look.rails && k === p.gate && Math.abs(p0[1] - p1[1]) < 0.12, H = railed ? 1.15 : look.h;
        g.lotWall(p0[0], p0[2], p1[0], p1[2], p0[1] - 0.3, p1[1] - 0.3, p0[1] + H, p1[1] + H, wp);
        if (railed && c.lod === 0) g.panel(p0[0], p0[2], p1[0], p1[2], Math.min(p0[1], p1[1]) + H, Math.max(p0[1], p1[1]) + look.h, SPEC.railBars, tp);
        if (c.lod === 0 && k === p.gate) {
          // the coping along its top (the street wall's)
          const ux = (p1[0] - p0[0]), uz = (p1[2] - p0[2]), Lp = hyp(ux, uz) || 1, nx = -uz / Lp * 0.16, nz = ux / Lp * 0.16;
          const y0 = p0[1] + H + 0.02, y1 = p1[1] + H + 0.02;
          g.quad([p0[0] - nx, y0, p0[2] - nz], [p0[0] + nx, y0, p0[2] + nz], [p1[0] + nx, y1, p1[2] + nz], [p1[0] - nx, y1, p1[2] - nz], [0, 1, 0], tp);
        }
      } else if (kind === 3) {
        const yaw = Math.atan2(-(p1[2] - p0[2]), p1[0] - p0[0]), y = Math.max(p0[1], p1[1]) + 2.75, X = (p0[0] + p1[0]) / 2, Z = (p0[2] + p1[2]) / 2;
        for (const q of [p0, p1]) { g.box(q[0], q[1] - 0.3, q[2], 0.34, y - q[1] + 0.3, 0.34, yaw, tp); c.box(q[0], q[1] - 0.3, q[2], 0.17, 0.17, y, yaw); }
        g.box(X, y, Z, hyp(p1[0] - p0[0], p1[2] - p0[2]) + 0.6, 0.3, 0.6, yaw, tp, true);
        if (!c.env.mobile) g.box(X, y - 0.1, Z, 0.24, 0.1, 0.24, yaw, paint(LAMP, { glow: 0.5 }), true);
        c.stood.keep(X, Z, GUEST / 2, 1.2, yaw);
      } else {
        // a gate: its leaves set back a little, pillars each side with a lamp on top
        const [nx, nz] = edgeNormal(lot, k), inx = -nx * 0.12, inz = -nz * 0.12, hh = look.h - (kind === 1 ? 0.15 : 0.35);
        if (c.lod === 0 && plan && kind === (parts.some(q => q[2] === 2) ? 2 : 1)) gateDoor(c, plan.b, (p0[0] + p1[0]) / 2, (p0[2] + p1[2]) / 2, (p0[1] + p1[1]) / 2, [nx, nz]);
        // (a mosque's stand open)
        if (plan?.kind !== "mosque") {
          leaves.push({ a: [p0[0] + inx, p0[1], p0[2] + inz], b: [p1[0] + inx, p1[1], p1[2] + inz], hh });
          if (c.lod === 0 && plan?.enter) {
            const mx = (p0[0] + p1[0]) / 2 + inx, mz = (p0[2] + p1[2]) / 2 + inz;
            c.doors.push(c.homes.length / HOME.SIZE - 1, kind === 2 ? -1 : -2, mx + ox, Math.min(p0[1], p1[1]) + 0.04, mz + oz, nx, nz, hyp(p1[0] - p0[0], p1[2] - p0[2]), hh, -1, -1, parseInt((look.gate || look.col).slice(1), 16));
          }
        }
        if (look.pillars && c.lod === 0) {
          // (outside the opening: what's between them is the gate's whole width)
          for (const p of [at(t0 - POST_OUT / L), at(t1 + POST_OUT / L)]) {
            const yaw = Math.atan2(-(p1[2] - p0[2]), p1[0] - p0[0]);
            g.box(p[0], p[1] - 0.3, p[2], POST, look.h + 0.75, POST, yaw, tp);
            if (kind === 2 || !c.env.mobile) g.box(p[0], p[1] + look.h + 0.45, p[2], 0.26, 0.28, 0.26, yaw, paint(LAMP, { glow: 0.5 }), !c.env.mobile);
          }
        }
      }
    }
  }
  if (!draw) return;
  // the gates' leaves, all together (they're hidden when the building's opened: real ones stand there then)
  const first = g.ni, gp = look.gate ? paint(look.gate, { layer: Layer.Gate, gloss: 0.25 }) : wp;
  for (const l of leaves) g.gate(l.a[0], l.a[2], l.b[0], l.b[2], l.a[1] + 0.03, l.b[1] + 0.03, l.a[1] + l.hh, l.b[1] + l.hh, hyp(l.b[0] - l.a[0], l.b[2] - l.a[2]) > GATE_PAIR, gp);
  if (c.lod === 0 && plan?.enter && leaves.length) { const at = c.homes.length - HOME.SIZE; c.homes[at + HOME.gateFirst] = first; c.homes[at + HOME.gateCount] = g.ni - first; }
}

/** a lot's longest edge */
function longest(lot: P2[]): number {
  let at = 0, best = 0;
  for (let k = 0, n = lot.length; k < n; k++) { const a = lot[k]!, b = lot[(k + 1) % n]!, l = hyp(b[0] - a[0], b[1] - a[1]); if (l > best) { best = l; at = k; } }
  return at;
}

/** the frame of a lot's front (its gate edge): origin at the edge's start, u along it, v into the lot */
function frontFrame(lot: P2[], e: number): { o: P2; u: P2; v: P2; len: number } {
  const a = lot[e]!, b = lot[(e + 1) % lot.length]!, L = hyp(b[0] - a[0], b[1] - a[1]) || 1;
  const u: P2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], [nx, nz] = edgeNormal(lot, e);
  return { o: a, u, v: [-nx, -nz], len: L };
}

// ---- the kinds ----------------------------------------------------------------------------------------------

// ---- a building's own walls -----------------------------------------------------------------------------

/** a wall's finish as a paint */
const finish = (f: Finish, seed: number, gloss = 0): Paint => paint(f.col, { layer: f.layer, seed, gloss });

/** a piece of a building's outside: a wall of one of its outlines, from y0 to y1, with its facade and its finish */
export interface WallFace { ring: P2[]; edge: number; y0: number; y1: number; F: Facade | null; paint: Paint; storey0: number; storey1: number }

/** what a wall's bays say to the shader */
function facadeOf(w: WallBays, y0: number, y1: number, sh: number, up: number, balcony = w.balcony): Facade {
  return { spec: w.spec, y0, y1, sh, n: w.n, door: w.door, doorKind: DOOR_NAMES.indexOf(w.doorKind), balcony, up, high: !!w.doorAt };
}

/** a building's outside walls (the insides cut their holes in the same ones): the main outline's, then the set-back storey's */
export function wallFaces(p: Plan): WallFace[] {
  const out: WallFace[] = [], full = fullLevels(p), P = p.look, gloss = SPECS[p.high[p.front]!.spec]!.fill === 2 ? 0.3 : 0;
  const lo = finish(P.low, p.seed, gloss), hi = finish(P.high, p.seed, gloss), sheds = p.low[p.front]!.spec === SPEC.shutters;
  for (let k = 0; k < p.ring.length; k++) {
    const a = p.low[k]!, b = p.high[k]!, y1 = p.f0 + p.gh;
    if (full === 1) { out.push({ ring: p.ring, edge: k, y0: p.foot, y1: p.top + p.para, F: facadeOf(a, p.f0, p.top, p.gh, 0), paint: sheds ? hi : lo, storey0: 0, storey1: 1 }); continue; }
    if (a.spec === b.spec && Math.abs(p.gh - p.sh) < 0.01 && P.low.col === P.high.col && P.low.layer === P.high.layer) {
      out.push({ ring: p.ring, edge: k, y0: p.foot, y1: p.top + p.para, F: facadeOf(a, p.f0, p.top, p.gh, 0, b.balcony), paint: hi, storey0: 0, storey1: full });
      continue;
    }
    out.push({ ring: p.ring, edge: k, y0: p.foot, y1, F: facadeOf(a, p.f0, y1, p.gh, 0), paint: lo, storey0: 0, storey1: 1 });
    out.push({ ring: p.ring, edge: k, y0: y1, y1: p.top + p.para, F: facadeOf(b, y1, p.top, p.sh, 1), paint: hi, storey0: 1, storey1: full });
  }
  if (p.ann) for (let k = 0; k < p.ann.ring.length; k++) {
    out.push({ ring: p.ann.ring, edge: k, y0: p.top - 2 * ROOF_DROP, y1: p.ann.top + p.para, F: facadeOf(p.ann.walls[k]!, p.top, p.ann.top, p.sh, full), paint: hi, storey0: full, storey1: full + 1 });
  }
  return out;
}

/** how high the stairs' head stands over the roof it comes out on, m */
export const TOWER_H = 2.75;
/** the roofs lie a little under the floors they're level with */
export const ROOF_DROP = 0.04;
/** the roof the stairs come out on */
export const roofOf = (p: Plan): number => (p.ann ? p.ann.top : p.top);

/** a building's own walls and roofs, and their solids: what's hidden when it's opened */
function body(c: Ctx, p: Plan): void {
  const g = c.g, roof = paint(p.look.roof, { layer: Layer.Concrete });
  c.owner = c.lod === 0 && p.enter ? c.at + 1 : 0;
  const first = g.ni;
  for (const w of wallFaces(p)) {
    const a = w.ring[w.edge]!, b = w.ring[(w.edge + 1) % w.ring.length]!;
    g.facade(a, b, 0, hyp(b[0] - a[0], b[1] - a[1]), w.y0, w.y1, w.F, w.paint);
  }
  c.cover(p.ring, p.top - ROOF_DROP);
  if (p.ann) c.cover(p.ann.ring, p.ann.top - ROOF_DROP);
  g.flat(p.ring, triangulate(p.ring), p.top - ROOF_DROP, roof);
  if (p.ann) g.flat(p.ann.ring, triangulate(p.ann.ring), p.ann.top - ROOF_DROP, roof);
  if (p.tower && c.lod === 0) {
    const y = roofOf(p), t = p.tower;
    for (let k = 0; k < 4; k++) g.facade(t[k]!, t[(k + 1) % 4]!, 0, edgeLength(t, k), y, y + TOWER_H, null, finish(p.look.high, p.seed));
    g.flat(t, [0, 1, 2, 0, 2, 3], y + TOWER_H, roof);
    solidOf(c, t, p.foot, y + TOWER_H);
  }
  solidOf(c, p.ring, p.foot, p.top + p.para);
  if (p.ann) solidOf(c, p.ann.ring, p.foot, p.ann.top + p.para);
  c.owner = 0;
  if (c.lod === 0 && p.enter) c.open(p, first, g.ni - first);
}

/** an outline moved out, each edge by its own distance (an eave over the yard, flush along the neighbour's wall) */
export function outline(r: P2[], out: number[]): P2[] {
  const n = r.length;
  return r.map((c, k) => {
    const i = (k + n - 1) % n, a = edgeNormal(r, i), b = edgeNormal(r, k), oa = out[i]!, ob = out[k]!, det = a[0] * b[1] - a[1] * b[0];
    // (almost in line: straight out; else where the two moved edges meet)
    if (Math.abs(det) < 0.2) { const o = Math.min(oa, ob); return [c[0] + a[0] * o, c[1] + a[1] * o]; }
    const x = (oa * b[1] - ob * a[1]) / det, z = (a[0] * ob - b[0] * oa) / det, l = hyp(x, z), most = Math.max(oa, ob) * 1.6 + 0.02;
    return l > most ? [c[0] + x / l * most, c[1] + z / l * most] : [c[0] + x, c[1] + z];
  });
}

/** the top of a parapet and what leans out from it, in two faces a wall: from `lo` (its outer line, at y0) out to `hi` (at y1), then in over the wall (`top`: left out where nobody looks down on it) */
function brow(g: Geo, r: P2[], lo: P2[], hi: P2[], y0: number, y1: number, p: Paint, under = false, top = true, deep = 0.28): void {
  const q = inset(r, deep);
  for (let k = 0, n = r.length; k < n; k++) {
    const m = (k + 1) % n, a = lo[k]!, b = lo[m]!, c = hi[m]!, d = hi[k]!, e = q[m]!, f = q[k]!, [nx, nz] = edgeNormal(r, k), t = (hyp(d[0] - r[k]![0], d[1] - r[k]![1]) - hyp(a[0] - r[k]![0], a[1] - r[k]![1])) / Math.max(0.05, y1 - y0), l = hyp(1, t);
    g.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [c[0], y1, c[1]], [d[0], y1, d[1]], [nx / l, -t / l, nz / l], p);
    if (top) g.quad([d[0], y1, d[1]], [c[0], y1, c[1]], [e[0], y1, e[1]], [f[0], y1, f[1]], [0, 1, 0], p);
    if (under) { const u = r[k]!, v = r[m]!; g.quad([u[0], y0, u[1]], [v[0], y0, v[1]], [b[0], y0, b[1]], [a[0], y0, a[1]], [0, -1, 0], p); }
  }
}

/** a wall's own frame for what stands out from it: (u along it, o out from it) in the tile's coordinates */
function onWall(r: P2[], k: number): { at: (u: number, o: number) => P2; yaw: number; L: number } {
  const a = r[k]!, b = r[(k + 1) % r.length]!, L = hyp(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
  return { at: (u, o) => [a[0] + ux * u - uz * o, a[1] + uz * u + ux * o], yaw: Math.atan2(-uz, ux), L };
}

/** a box on a wall: from u0 to u1 along it, o0 to o1 out from it, y0 to y1 */
function wallBox(g: Geo, w: ReturnType<typeof onWall>, u0: number, u1: number, o0: number, o1: number, y0: number, y1: number, p: Paint, under = true): void {
  const A = w.at(u0, o1), B = w.at(u1, o1), C = w.at(u1, o0), D = w.at(u0, o0);
  g.wall(A[0], A[1], B[0], B[1], y0, y0, y1, y1, p);
  g.wall(B[0], B[1], C[0], C[1], y0, y0, y1, y1, p);
  g.wall(D[0], D[1], A[0], A[1], y0, y0, y1, y1, p);
  g.quad([A[0], y1, A[1]], [B[0], y1, B[1]], [C[0], y1, C[1]], [D[0], y1, D[1]], [0, 1, 0], p);
  if (under) g.quad([D[0], y0, D[1]], [C[0], y0, C[1]], [B[0], y0, B[1]], [A[0], y0, A[1]], [0, -1, 0], p);
}

/** the balconies: a slab and its parapet (solid, glass, bars or pierced blocks: material.ts draws which on one flat piece); some flats' glazed in, as people do */
function drawBalconies(c: Ctx, p: Plan): void {
  const g = c.g, slab = paint(p.look.trim, { layer: Layer.Render }), solid = finish(p.look.high, p.seed), home = p.kind === "villa", phone = c.env.mobile;
  const front = [0, SPEC.railGlass, SPEC.railBars, SPEC.railBlocks][p.look.balcony]!, guard = paint(front && front !== SPEC.railBlocks ? p.look.trim : p.look.high.col, { layer: p.look.high.layer, seed: p.seed });
  const glazed = home || phone ? 0 : p.seed % 3 === 0 ? 0.34 : 0.07, top = fullLevels(p) - 1;
  const as = home || (!phone && p.look.balconyAs === 1) ? p.look.balconyAs : 0, all = balconies(p);
  let last = -1, w = onWall(p.ring, 0);
  // (a house without one: a rail and a sill for pots at the window over its door, on some)
  if (home && !all.length && p.look.balconyAs > 2 && fullLevels(p) > 1 && !(p.look.mass & M.grid)) {
    const f = onWall(p.ring, p.front), d = outerDoors(p)[0], wb = p.high[p.front]!, u = d && d.edge === p.front ? bayAt(p.low[d.edge]!.L, p.low[d.edge]!.n, p.low[d.edge]!.spec, d.bay).c : f.L / 2;
    const o = openingsOf(wb, 1, p.sh).filter(q => !q.door).sort((a, b) => Math.abs((a.u0 + a.u1) / 2 - u) - Math.abs((b.u0 + b.u1) / 2 - u))[0];
    if (o) { const y = floorY(p, 1) + o.y0 - 0.06, P = f.at(o.u0 - 0.15, 0.3), Q = f.at(o.u1 + 0.15, 0.3); if (!phone) wallBox(g, f, o.u0 - 0.2, o.u1 + 0.2, 0, 0.34, y - 0.12, y, slab); g.panel(P[0], P[1], Q[0], Q[1], y, y + 0.72, front || SPEC.railBars, front ? guard : slab, 0.2); }
  }
  for (const b of all) {
    if (b.edge !== last) { w = onWall(p.ring, b.edge); last = b.edge; }
    const D = b.depth, y = b.y, h = y + 1.02, A = w.at(b.u0, 0), B = w.at(b.u0, D), C = w.at(b.u1, D), E = w.at(b.u1, 0);
    const shut = !!glazed && ((p.seed + 1) * 0.6180339 + b.storey * 0.7548776 + b.bay * 0.5698402) % 1 < glazed;
    // (going from one end to the other, out over the street is to the right: (−dz, dx))
    if (c.lod === 0 && as !== 3 && as !== 1 && !shut) { const right = -(C[1] - B[1]) * (B[0] - A[0]) + (C[0] - B[0]) * (B[1] - A[1]) > 0, [P, Q] = right ? [B, C] : [C, B]; c.spots.rails.push(P[0] + c.ox, P[1] + c.oz, Q[0] + c.ox, Q[1] + c.oz, h, p.seed % 9973, (b.storey * 31 + b.bay * 7) % 997); }
    // (the parapet and the slab's edge are one face; its floor's drawn where you could see it from the street or a house across it)
    // (a phone's: no ends to them high up)
    const y0 = y - 0.2, ends = !phone || y - p.f0 < 13, side = (P: P2, Q: P2, lo: number, hi: number, spec: number, pt: Paint): void => { if (spec) g.panel(P[0], P[1], Q[0], Q[1], lo, hi, spec, pt, 0.2); else g.wall(P[0], P[1], Q[0], Q[1], lo, lo, hi, hi, pt); };
    const cut = as === 1 ? Math.min(0.5, D * 0.4, (b.u1 - b.u0) * 0.25) : 0;
    if (as === 3) {
      // (a box of turned wood out from the wall, as the old houses' upper windows had: boards to the waist, a screen over them, a roof of its own)
      const t = Math.min(y + 2.5, p.top + p.para), wood = paint(p.look.accent, { layer: Layer.Planks }), lattice = paint("#a98560", { layer: Layer.Screen });
      for (const [P, Q] of [[A, B], [B, C], [C, E]] as const) { g.wall(P[0], P[1], Q[0], Q[1], y0, y0, h, h, wood); g.wall(P[0], P[1], Q[0], Q[1], h, h, t, t, lattice); }
      wallBox(g, w, b.u0 - 0.08, b.u1 + 0.08, 0, D + 0.08, t, t + 0.12, slab);
    } else if (cut) {
      // (its corners cut off)
      const B1 = w.at(b.u0, D - cut), B2 = w.at(b.u0 + cut, D), C2 = w.at(b.u1 - cut, D), C1 = w.at(b.u1, D - cut);
      if (ends) { side(A, B1, y0, h, front, guard); side(C1, E, y0, h, front, guard); }
      side(B1, B2, y0, h, front, guard); side(B2, C2, y0, h, front, guard); side(C2, C1, y0, h, front, guard);
      g.quad([A[0], y0, A[1]], [E[0], y0, E[1]], [C1[0], y0, C1[1]], [B1[0], y0, B1[1]], [0, -1, 0], slab); g.quad([B1[0], y0, B1[1]], [C1[0], y0, C1[1]], [C2[0], y0, C2[1]], [B2[0], y0, B2[1]], [0, -1, 0], slab);
      if (y - p.f0 < (phone ? 4.5 : 8)) { g.quad([A[0], y, A[1]], [B1[0], y, B1[1]], [C1[0], y, C1[1]], [E[0], y, E[1]], [0, 1, 0], slab); g.quad([B1[0], y, B1[1]], [B2[0], y, B2[1]], [C2[0], y, C2[1]], [C1[0], y, C1[1]], [0, 1, 0], slab); }
      if (b.storey === 1) overhead(c, w, b.u0, b.u1, D, y0);
      continue;
    } else {
      if (ends) { side(A, B, y0, h, front, guard); side(C, E, y0, h, front, guard); }
      side(B, C, y0, h, front, guard);
    }
    g.quad([A[0], y0, A[1]], [E[0], y0, E[1]], [C[0], y0, C[1]], [B[0], y0, B[1]], [0, -1, 0], slab);
    if (as === 2) {
      // (a roof over it on two posts)
      const t = Math.min(y + 2.62, p.top + p.para - 0.1);
      wallBox(g, w, b.u0 - 0.12, b.u1 + 0.12, 0, D + 0.12, t, t + 0.16, slab);
      // (a phone's posts: the face that's seen)
      if (t > h + 0.5) for (const u of [b.u0 + 0.09, b.u1 - 0.09]) if (phone) { const P = w.at(u - 0.07, D - 0.04), Q = w.at(u + 0.07, D - 0.04); g.wall(P[0], P[1], Q[0], Q[1], h, h, t, t, slab); } else wallBox(g, w, u - 0.07, u + 0.07, D - 0.18, D - 0.04, h, t, slab, false);
    }
    // (the lowest ones: over the pavement, and the door)
    if (b.storey === 1) overhead(c, w, b.u0, b.u1, D, y0);
    if (as === 3) continue;
    if (shut) {
      const t = y + p.sh - 0.2;
      side(A, B, h, t, SPEC.glazed, solid); side(C, E, h, t, SPEC.glazed, solid); side(B, C, h, t, SPEC.glazed, solid);
      if (b.storey === top) g.quad([A[0], t, A[1]], [B[0], t, B[1]], [C[0], t, C[1]], [E[0], t, E[1]], [0, 1, 0], slab);
    } else if (y - p.f0 < (phone ? 4.5 : 8) || (!phone && y - p.f0 < 17 && front && front !== SPEC.railBlocks)) g.quad([A[0], y, A[1]], [B[0], y, B[1]], [C[0], y, C[1]], [E[0], y, E[1]], [0, 1, 0], slab);
  }
}

/** the bottom of something standing out from a building: a little into the lowest ground round a point */
function footing(c: Ctx, x: number, z: number, r: number): number {
  let lo = Infinity;
  for (const [a, b] of [[0, 0], [-r, -r], [r, -r], [r, r], [-r, r]] as const) lo = Math.min(lo, c.env.ground(x + a + c.ox, z + b + c.oz));
  return lo - 0.35;
}

/** the steps up to a door (or along a shop's front), and what's solid of them */
function steps(c: Ctx, p: Plan, d: OuterDoor, width: number): void {
  const gy = c.env.ground(d.x + d.nx * 0.7 + c.ox, d.z + d.nz * 0.7 + c.oz), rise = p.f0 - gy;
  if (rise < 0.05) return;
  let n = Math.max(1, Math.ceil(rise / 0.19)), first = d.kind === "villa" || d.kind === "mosque" ? 1.1 : 0.45, tread = 0.3;
  // (in a shallow yard they stop short of its gate: a smaller landing, fewer and steeper steps)
  const yard = p.lot ? yardAt(p, d) : 20, room = yard < 0.6 ? 20 : yard - 0.18;
  if (first + (n - 1) * tread > room) {
    if (0.5 + (n - 1) * 0.26 > room) n = Math.max(1, Math.ceil(rise / 0.33));
    first = Math.min(first, Math.max(0.4, room - (n - 1) * tread));
    if (n > 1) tread = Math.max(0.2, Math.min(tread, (room - first) / (n - 1)));
  }
  const pale = p.look.portal || p.kind === "villa" ? p.look.trim : "#d8d0c1";
  const pn = paint(pale, { layer: Layer.Marble });
  const Y = Math.atan2(d.nx, d.nz);
  for (let k = 0; k < n; k++) {
    // (the top one a landing before the door; each lower one a tread further out)
    const top = p.f0 - 0.02 - k * (rise / n), out = first + k * tread;
    const x = d.x + d.nx * out / 2, z = d.z + d.nz * out / 2, w = width + k * 0.3;
    const foot = footing(c, x, z, Math.max(w, out) / 2);
    c.g.box(x, foot, z, w, top - foot, out, Y, pn);
    c.box(x, foot, z, w / 2, out / 2, top, Y);
  }
}

/** the underside of something over your head on a wall (a canopy, a porch's roof, a balcony), solid: the walking camera, swung up over you with your back to the door, stays under it */
function overhead(c: Ctx, w: ReturnType<typeof onWall>, u0: number, u1: number, out: number, y: number): void {
  if (c.lod !== 0) return;
  const A = w.at(u0, 0), B = w.at(u1, 0), C = w.at(u1, out), D = w.at(u0, out);
  for (const t of [[A, B, C], [A, C, D]]) { for (const [x, z] of t as P2[]) c.tris.push(x + c.ox, y, z + c.oz); c.triOf.push(0); }
}

/** the porch over a house's door: how wide, how far out (0: none, there's no yard for one: a balcony hangs on its own) */
export function porchOf(p: Plan, d: OuterDoor): { wide: number; deep: number } {
  const wb = p.low[d.edge]!, yard = yardAt(p, d), bal = balconies(p).length > 0, deep = Math.min(1.7, yard - 1.2);
  return { wide: Math.min(4.2, bayAt(wb.L, wb.n, wb.spec, d.bay).w + 0.6), deep: bal ? (yard < 1.6 ? 0 : Math.max(1.45, deep)) : deep };
}

/** a slope of roof tiles, their ribs down it: a to b along its top, d to c along its foot */
function tiles(g: Geo, a: V3, b: V3, c: V3, d: V3, n: V3, p: Paint): void { g.floor(a, b, c, d, [0, 0], [hyp(b[0] - a[0], b[2] - a[2]), hyp(hyp(d[0] - a[0], d[2] - a[2]), d[1] - a[1])], n, p, 0, 0); }
type V3 = [number, number, number];

/** which of an outline's edges are seen from the street: its front, and what looks the same way or to a side of it */
const seen = (p: Plan, r: P2[], k: number): boolean => { if (k === p.front) return true; if (!p.fwd) return false; const n = edgeNormal(r, k); return n[0] * p.fwd[0] + n[1] * p.fwd[1] > -0.35; };

/** the frame of beams over a roof terrace: where it stands, in from the front wall (null: no room for one) */
function pergolaOf(p: Plan): { u0: number; u1: number; v0: number; v1: number; ring: P2[] } | null {
  const w = onWall(p.ring, p.front), len = Math.min(8, w.L * 0.62), d = outerDoors(p)[0], u = d ? bayAt(p.low[d.edge]!.L, p.low[d.edge]!.n, p.low[d.edge]!.spec, d.bay).c : w.L / 2;
  if (len < 3.4) return null;
  const u0 = u < w.L / 2 ? w.L - len - 0.5 : 0.5, u1 = u0 + len, v0 = 0.35, v1 = 3.4, ring = [w.at(u0, -v0), w.at(u1, -v0), w.at(u1, -v1), w.at(u0, -v1)];
  if (!ring.every(([x, z]) => inside(x, z, p.ring) && distToRing(x, z, p.ring) > 0.3)) return null;
  for (const o of [p.ann?.ring, p.tower]) if (o && (ring.some(([x, z]) => inside(x, z, o) || distToRing(x, z, o) < 0.3) || o.some(([x, z]) => inside(x, z, ring)))) return null;
  return { u0, u1, v0, v1, ring };
}

/** a roof's edge along an outline: its coping, and what its style has there; y: its parapet's top */
function crown(c: Ctx, p: Plan, r: P2[], y: number, main = true): void {
  const g = c.g, P = p.look, phone = c.env.mobile, trim = paint(P.trim, { layer: Layer.Render }), n = r.length, E = P.edge;
  /** how far out it may stand over each edge: not into the building next door */
  const out = (d: number): P2[] => (main ? outline(r, r.map((_, k) => (p.clear[k] ? d : 0.03))) : inset(r, -d));
  // (its upper face only where somebody could look down on it: a house's, from its own terrace; on a phone, and five storeys up, the face that's seen from the street does)
  const top = p.kind === "villa" || p.kind === "diwaniya" || p.kind === "farm" || (!phone && p.levels < 5);
  switch (E) {
    case Edge.Line: brow(g, r, out(0.03), out(0.13), y - 0.34, y + 0.02, trim, false, top); break;
    case Edge.Eaves: { const q = out(main ? 0.55 : 0.35); brow(g, r, q, q, y, y + 0.16, trim, true, top); break; }
    case Edge.Cornice: case Edge.Gable: brow(g, r, out(0.04), out(0.3), y - 0.4, y + 0.05, trim, false, top); break;
    case Edge.Tiles: {
      // a skirt of tiles, its ribs down the slope
      const q = out(main ? 0.6 : 0.4), tile = paint(["#a5542f", "#b5633a", "#8c4a34", "#9c5a44"][p.b.seed % 4]!, { layer: Layer.Metal }), hi = inset(r, 0.1);
      for (let k = 0; k < n; k++) {
        const a = hi[k]!, b = hi[(k + 1) % n]!, d = q[k]!, e = q[(k + 1) % n]!, L = hyp(b[0] - a[0], b[1] - a[1]), nn = edgeNormal(r, k);
        tiles(g, [a[0], y + 0.34, a[1]], [b[0], y + 0.34, b[1]], [e[0], y - 0.12, e[1]], [d[0], y - 0.12, d[1]], [nn[0] * 0.6, 0.8, nn[1] * 0.6], tile);
        if (!phone && L > 1) g.quad([a[0], y - 0.12, a[1]], [b[0], y - 0.12, b[1]], [e[0], y - 0.12, e[1]], [d[0], y - 0.12, d[1]], [0, -1, 0], trim);
      }
      break;
    }
    case Edge.Rail: if (top) coping(g, r, y, trim, main ? 0.28 : 0.22); for (let k = 0; k < n; k++) { const a = r[k]!, b = r[(k + 1) % n]!; g.panel(a[0], a[1], b[0], b[1], y, y + 0.55, SPEC.railBars, trim); } break;
    case Edge.Merlons: case Edge.Beams: {
      if (top) coping(g, r, y, trim, main ? 0.28 : 0.22);
      const body = finish(P.high, p.seed), wood = paint("#5b3d26", { layer: Layer.Wood });
      for (let k = 0; k < n; k++) {
        if (!seen(p, r, k) || (phone && k !== p.front) || (main && !p.clear[k])) continue;
        const w = onWall(r, k), here = k === p.front, m = Math.floor((w.L - 0.3) / (E === Edge.Merlons ? (p.levels > 3 ? 2.1 : 1.5) : here ? 1.3 : 1.9)), nn = edgeNormal(r, k), yb = y - p.para - 0.3;
        // (merlons over the parapet, those round the corner flat; a roof's beams poking out through the wall under it)
        for (let i = 0; i < m; i++) {
          const u = w.L * (i + 0.5) / m, hw = E === Edge.Merlons ? 0.38 : 0.075, o = E === Edge.Merlons ? 0 : 0.36, A = w.at(u - hw, o), B = w.at(u + hw, o);
          if (E === Edge.Merlons) {
            g.wall(A[0], A[1], B[0], B[1], y, y, y + 0.52, y + 0.52, body);
            if (here && p.levels < 4 && !phone) { const C = w.at(u + hw, -0.24), D = w.at(u - hw, -0.24); g.wall(B[0], B[1], C[0], C[1], y, y, y + 0.52, y + 0.52, body); g.wall(D[0], D[1], A[0], A[1], y, y, y + 0.52, y + 0.52, body); }
          } else {
            const C = w.at(u + hw, 0), D = w.at(u - hw, 0), t = w.at(u, o), q = w.at(u, 0);
            g.quad([A[0], yb, A[1]], [t[0], yb - 0.14, t[1]], [q[0], yb - 0.14, q[1]], [D[0], yb, D[1]], [-nn[1] * -0.7, -0.7, nn[0] * -0.7], wood); g.quad([B[0], yb, B[1]], [t[0], yb - 0.14, t[1]], [q[0], yb - 0.14, q[1]], [C[0], yb, C[1]], [-nn[1] * 0.7, -0.7, nn[0] * 0.7], wood);
            g.quad([A[0], yb, A[1]], [B[0], yb, B[1]], [C[0], yb, C[1]], [D[0], yb, D[1]], [0, 1, 0], wood);
          }
        }
      }
      break;
    }
    case Edge.Corners: {
      brow(g, r, out(0.02), out(0.09), y - 0.22, y, trim, false, top);
      const q = inset(r, 0.38);
      // (on a phone, the two at the ends of the front)
      for (let i = 0, left = phone ? 2 : 4; i < n && left > 0; i++) { const k = (p.front + (i % 2 ? n - (i >> 1) : (i >> 1) + 1)) % n; if (phone ? i > 1 : !seen(p, r, k) && !seen(p, r, (k + n - 1) % n)) continue; const a = edgeNormal(r, (k + n - 1) % n), b = edgeNormal(r, k); if (Math.abs(a[0] * b[0] + a[1] * b[1]) < 0.5 && inside(q[k]![0], q[k]![1], r)) { g.box(q[k]![0], y, q[k]![1], 0.8, 0.6, 0.8, Math.atan2(b[0], b[1]), trim, top); left--; } }
      break;
    }
    default: if (!phone || p.kind === "villa") coping(g, r, y, trim, main ? 0.28 : 0.22);
  }
  if (!main) return;
  if (E === Edge.Gable) {
    // the wall's middle raised over the way in: a pediment, or a stepped top
    const w = onWall(r, p.front), d = outerDoors(p)[0], hw = Math.min(2.8, w.L * 0.24), u = Math.max(hw, Math.min(w.L - hw, d && d.edge === p.front ? bayAt(p.low[d.edge]!.L, p.low[d.edge]!.n, p.low[d.edge]!.spec, d.bay).c : w.L / 2)), body = finish(P.high, p.seed);
    if (p.b.seed % 2) { wallBox(g, w, u - hw, u + hw, -0.25, 0.1, y + 0.05, y + 0.6, body, false); wallBox(g, w, u - hw * 0.5, u + hw * 0.5, -0.25, 0.1, y + 0.6, y + 1.0, body, false); }
    else {
      const A = w.at(u - hw, 0.12), B = w.at(u + hw, 0.12), T = w.at(u, 0.12), a = w.at(u - hw, -0.3), b = w.at(u + hw, -0.3), q = w.at(u, -0.3), f = edgeNormal(r, p.front), h = y + 0.05 + hw * 0.42;
      g.quad([A[0], y + 0.05, A[1]], [B[0], y + 0.05, B[1]], [T[0], h, T[1]], [T[0], h, T[1]], [f[0], 0, f[1]], body);
      g.quad([A[0], y + 0.05, A[1]], [T[0], h, T[1]], [q[0], h, q[1]], [a[0], y + 0.05, a[1]], [0, 1, 0], trim); g.quad([B[0], y + 0.05, B[1]], [T[0], h, T[1]], [q[0], h, q[1]], [b[0], y + 0.05, b[1]], [0, 1, 0], trim);
    }
  }
  if (E === Edge.Frame && !phone) {
    const q = pergolaOf(p), w = onWall(r, p.front), m = paint(P.edge === Edge.Frame && p.b.seed % 3 ? P.accent : P.trim, { layer: Layer.Planks }), y0 = p.top - ROOF_DROP, y1 = p.top + 2.45;
    if (q) {
      for (const u of [q.u0, q.u1]) for (const v of [q.v0, q.v1]) wallBox(g, w, u - 0.09, u + 0.09, -v - 0.09, -v + 0.09, y0, y1, m, false);
      for (const v of [q.v0, q.v1]) wallBox(g, w, q.u0 - 0.3, q.u1 + 0.3, -v - 0.08, -v + 0.08, y1, y1 + 0.2, m);
      const nb = Math.round((q.u1 - q.u0) / (p.levels > 4 ? 2 : 1.1));
      for (let i = 0; i <= nb; i++) { const u = q.u0 + (q.u1 - q.u0) * i / nb; // (a lath: its side, its top)
        const A = w.at(u, -q.v0 + 0.25), B = w.at(u, -q.v1 - 0.25), C = w.at(u + 0.1, -q.v1 - 0.25), D = w.at(u + 0.1, -q.v0 + 0.25); g.wall(A[0], A[1], B[0], B[1], y1 + 0.2, y1 + 0.2, y1 + 0.34, y1 + 0.34, m); g.quad([A[0], y1 + 0.34, A[1]], [B[0], y1 + 0.34, B[1]], [C[0], y1 + 0.34, C[1]], [D[0], y1 + 0.34, D[1]], [0, 1, 0], m); }
    }
  }
}

/** what's over a door: a slab, columns, a frame, piers, an arch, glass, a tiled hood (Portal); u: its middle along the wall, `room`: how far out it may come, `bal`: a balcony's over it already */
function portal(c: Ctx, p: Plan, d: OuterDoor, wide: number, deep: number, bal: boolean, plain = false): void {
  const g = c.g, P = p.look, w = onWall(p.ring, d.edge), wb = p.low[d.edge]!, u = bayAt(wb.L, wb.n, wb.spec, d.bay).c, floor = p.f0, phone = c.env.mobile, trim = paint(P.trim, { layer: Layer.Render });
  let kind = plain ? Portal.Slab : P.portal;
  const tall = fullLevels(p) > 1 && !bal && deep > 1.1 && p.top - floor > 5.5;
  if (kind === Portal.Giant && !tall) kind = Portal.Columns;
  if ((kind === Portal.Columns || kind === Portal.Piers) && deep <= 0.9) kind = deep > 0.5 ? Portal.Frame : Portal.Slab;
  if (kind === Portal.Piers && bal) kind = Portal.Columns;
  // (over a tall door there's no room for one of a house's)
  const roomy = d.h < 2.7, post = (X: number, o: number, a: number, top: number, m: Paint): void => { const q = w.at(X, o), foot = footing(c, q[0], q[1], a / 2 + 0.05); g.box(q[0], foot, q[1], a, top - foot, a, w.yaw, m, false); c.box(q[0], foot, q[1], a / 2, a / 2, Math.min(top, floor + 3), w.yaw); };
  if (kind === Portal.Columns || kind === Portal.Giant) {
    // columns carrying an entablature
    const giant = kind === Portal.Giant, hw = wide / 2 - 0.25, top = giant ? p.top - 0.35 : floor + (bal ? p.gh - 0.24 : Math.max(3.0, d.h + 0.4)), stone = paint(P.trim, { layer: Layer.Stucco }), R = giant ? 0.24 : 0.17;
    for (const s of [-1, 1]) {
      const q = w.at(u + s * hw, deep - 0.28), foot = footing(c, q[0], q[1], 0.25);
      g.cyl(q[0], floor + 0.3, q[1], R, R * 0.85, top - floor - 0.62, phone ? 6 : 8, stone, false);
      g.box(q[0], foot, q[1], R * 2.7, floor + 0.32 - foot, R * 2.7, w.yaw, stone, !phone);
      if (!phone) g.box(q[0], top - 0.34, q[1], R * 2.6, 0.16, R * 2.6, w.yaw, stone, false);
      c.box(q[0], foot, q[1], 0.2, 0.2, Math.min(top, floor + 3.2), w.yaw);
    }
    if (!bal) { wallBox(g, w, u - wide / 2, u + wide / 2, 0, deep, top - 0.2, top + 0.28, stone); if (!phone) wallBox(g, w, u - wide / 2 - 0.1, u + wide / 2 + 0.1, 0, deep + 0.1, top + 0.28, top + 0.4, stone); overhead(c, w, u - wide / 2, u + wide / 2, deep, top - 0.2); }
  } else if (kind === Portal.Frame && deep > 0.5) {
    // a tall frame standing out round the door and what's over it
    const o = Math.min(deep, 0.9), hw = wide / 2, top = bal ? floor + Math.min(p.gh - 0.54, 3.1) : p.levels < 2 || p.levels > 3 || p.shops.length ? floor + Math.min(p.gh - 0.24, 3.4) : p.top - 0.3, m = paint(P.accent, { layer: p.b.seed % 2 ? Layer.Planks : Layer.Panels });
    for (const s of [-1, 1]) { const q = w.at(u + s * hw, o / 2), foot = footing(c, q[0], q[1], 0.5); wallBox(g, w, u + s * hw - 0.14, u + s * hw + 0.14, 0, o, foot, top, m); c.box(q[0], foot, q[1], 0.14, o / 2, Math.min(top, floor + 3), w.yaw); }
    wallBox(g, w, u - hw - 0.14, u + hw + 0.14, 0, o, top, top + 0.28, m);
    overhead(c, w, u - hw - 0.14, u + hw + 0.14, o, top);
  } else if (kind === Portal.Piers) {
    // a porch on square piers
    const hw = wide / 2 - 0.2, top = floor + Math.max(2.95, d.h + 0.4), m = finish(P.low, p.seed);
    for (const s of [-1, 1]) post(u + s * hw, deep - 0.2, 0.4, top, m);
    wallBox(g, w, u - wide / 2, u + wide / 2, 0, deep, top, top + 0.45, m);
    overhead(c, w, u - wide / 2, u + wide / 2, deep, top);
  } else if (kind === Portal.Arch && deep > 0.35 && roomy) {
    // an arch in a block of its own, standing a little out from the wall
    const o = Math.min(deep, 0.42), R = d.w / 2 + 0.2, W = R + 0.42, y0 = floor + d.h + 0.05 - Math.sqrt(R * R - d.w * d.w / 4), top = Math.min(floor + p.gh - (bal ? 0.24 : 0.1), y0 + R + 0.42), m = paint(P.edge === Edge.Beams ? P.high.col : P.trim, { layer: P.high.layer, seed: p.seed }), n = phone ? 5 : 7, nn = edgeNormal(p.ring, d.edge);
    if (y0 + R < top - 0.06) {
      for (const s of [-1, 1]) { const a = u + (s < 0 ? -W : R), q = w.at(a + (W - R) / 2, o / 2), foot = footing(c, q[0], q[1], 0.3); wallBox(g, w, a, a + W - R, 0, o, foot, top, m, false); c.box(q[0], foot, q[1], (W - R) / 2, o / 2, floor + 2.6, w.yaw); }
      const T0 = w.at(u - R, 0), T1 = w.at(u + R, 0), T2 = w.at(u + R, o), T3 = w.at(u - R, o);
      g.quad([T0[0], top, T0[1]], [T1[0], top, T1[1]], [T2[0], top, T2[1]], [T3[0], top, T3[1]], [0, 1, 0], m);
      for (let k = 0; k < n; k++) {
        const a0 = Math.PI * k / n, a1 = Math.PI * (k + 1) / n, x0 = u - R * Math.cos(a0), x1 = u - R * Math.cos(a1), h0 = y0 + R * Math.sin(a0), h1 = y0 + R * Math.sin(a1), A = w.at(x0, o), B = w.at(x1, o), a = w.at(x0, 0), b = w.at(x1, 0);
        g.wall(A[0], A[1], B[0], B[1], h0, h1, top, top, m);
        g.quad([A[0], h0, A[1]], [B[0], h1, B[1]], [b[0], h1, b[1]], [a[0], h0, a[1]], [nn[0] * 0.2, -0.98, nn[1] * 0.2], m);
      }
    }
  } else if (kind === Portal.Glass && !bal) {
    // a sheet of glass on two steel arms
    const o = Math.min(1.5, Math.max(0.6, deep)), y = floor + d.h + 0.32, steel = paint("#3b3f43"), hw = wide / 2;
    wallBox(g, w, u - hw, u + hw, 0, o, y, y + 0.05, paint("#9fbdb8", { gloss: 0.7 }));
    if (!phone) for (const s of [-1, 1]) wallBox(g, w, u + s * (hw - 0.35) - 0.03, u + s * (hw - 0.35) + 0.03, 0, o - 0.05, y - 0.12, y, steel);
    overhead(c, w, u - hw, u + hw, o, y - 0.12);
  } else if (kind === Portal.Hood && !bal) {
    // a little roof of tiles on brackets
    const o = Math.min(1.25, Math.max(0.6, deep)), y = floor + d.h + 0.22, hw = wide / 2 - 0.2, nn = edgeNormal(p.ring, d.edge), A = w.at(u - hw, 0), B = w.at(u + hw, 0), C = w.at(u + hw, o), D = w.at(u - hw, o), wood = paint("#5b3d26", { layer: Layer.Wood });
    tiles(g, [A[0], y + 0.55, A[1]], [B[0], y + 0.55, B[1]], [C[0], y + 0.06, C[1]], [D[0], y + 0.06, D[1]], [nn[0] * 0.4, 0.92, nn[1] * 0.4], paint("#a5542f", { layer: Layer.Metal }));
    wallBox(g, w, u - hw, u + hw, 0, o - 0.02, y - 0.04, y + 0.05, trim);
    for (const s of [-1, 1]) { const X = u + s * (hw - 0.12), a = w.at(X, 0), b = w.at(X, o - 0.03), sx = edgeNormal(p.ring, d.edge); g.quad([a[0], y, a[1]], [b[0], y, b[1]], [b[0], y + 0.05, b[1]], [a[0], y + 0.53, a[1]], [-sx[1] * s, 0, sx[0] * s], trim); wallBox(g, w, X - 0.05, X + 0.05, 0, o * 0.6, y - 0.16, y - 0.04, wood); }
    overhead(c, w, u - hw, u + hw, o, y - 0.16);
  } else if (!bal) {
    const o = p.kind === "villa" || p.kind === "diwaniya" || p.kind === "farm" ? Math.min(1.1, Math.max(0.5, deep)) : Math.min(1.3, Math.max(0.5, deep)), hw = Math.min(wide / 2, d.w / 2 + 0.5), y = floor + d.h + 0.3;
    wallBox(g, w, u - hw, u + hw, 0, o, y, y + 0.16, trim); overhead(c, w, u - hw, u + hw, o, y);
  }
}

/** a house's front: its roof's edge and plinth, its way in, a frame round the middle windows upstairs */
function houseFront(c: Ctx, p: Plan, r: () => number): void {
  const g = c.g, P = p.look;
  crown(c, p, p.ring, p.top + p.para);
  const d = outerDoors(p)[0];
  if (!d) return;
  const w = onWall(p.ring, d.edge), wb = p.low[d.edge]!, yard = yardAt(p, d), bal = balconies(p).length > 0, { wide, deep } = porchOf(p, d);
  portal(c, p, d, wide, deep, bal);
  steps(c, p, d, p.host ? GUEST - 0.36 : Math.min(wide + 0.5, 3.2));
  // a frame round the middle bays upstairs
  if ((P.mass & M.frame) && fullLevels(p) > 1 && wb.n >= 2) {
    const m = Math.min(wb.n, wb.n > 3 ? 3 : 2), i0 = Math.max(0, Math.min(wb.n - m, d.bay - Math.floor(m / 2))), a = bayAt(wb.L, wb.n, wb.spec, i0), b = bayAt(wb.L, wb.n, wb.spec, i0 + m - 1);
    const u0 = a.c - a.w / 2 + 0.1, u1 = b.c + b.w / 2 - 0.1, y0 = floorY(p, 1) - 0.35, y1 = p.top + 0.1, o = 0.75, pt = paint(P.trim, { layer: Layer.Render });
    if (yard > 1.6) {
      if (!bal) wallBox(g, w, u0, u1, 0, o, y0, y0 + 0.22, pt);
      wallBox(g, w, u0, u1, 0, o, y1 - 0.22, y1, pt); wallBox(g, w, u0, u0 + 0.22, 0, o, bal ? floorY(p, 1) : y0, y1, pt); wallBox(g, w, u1 - 0.22, u1, 0, o, bal ? floorY(p, 1) : y0, y1, pt);
    }
  }
  if (P.plinth && !c.env.mobile) plinth(g, p, P.plinth, paint(P.shade, { layer: Layer.Split }));
  // split units on the side walls
  if (!c.env.mobile) for (let k = 0; k < p.ring.length; k++) {
    if (k === p.front || edgeLength(p.ring, k) < 7 || r() < 0.4) continue;
    const wl = onWall(p.ring, k), wk = p.high[k]!, n = edgeNormal(p.ring, k);
    for (let i = 0; i + 1 < wk.n && i < 3; i++) if (r() < 0.36) {
      const q = wl.at(bayAt(wk.L, wk.n, wk.spec, i).c + bayAt(wk.L, wk.n, wk.spec, i).w / 2, 0.24), fl = Math.floor(r() * fullLevels(p));
      c.put("ac", q[0], floorY(p, fl) + 2.2, q[1], Math.atan2(n[0], n[1]), 1);
    }
  }
}

/** the stretches of a wall with no opening in them from the ground to the parapet (along it, m) */
function piers(p: Plan, k: number): [number, number][] {
  const L = p.low[k]!.L, holes = [...openingsOf(p.low[k]!, 0, p.gh), ...(fullLevels(p) > 1 ? openingsOf(p.high[k]!, 1, p.sh) : [])].map(o => [o.u0, o.u1] as [number, number]).sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let u = 0;
  for (const [a, b] of holes) { if (a - u > 0.05) out.push([u, a]); u = Math.max(u, b); }
  if (L - u > 0.05) out.push([u, L]);
  return out;
}

/** what makes a building more than a box, on its front: a slab of stone past the parapet, fins, an eyebrow, a string course, pilasters, hoods, a grid against the sun, a round stair, its floors' edges, a tower (styles.ts M) */
function relief(c: Ctx, p: Plan): void {
  const g = c.g, P = p.look, is = (m: number): boolean => (P.mass & m) !== 0, k = p.front, w = onWall(p.ring, k), up = p.high[k]!, high = p.top + p.para, full = fullLevels(p), two = full > 1, phone = c.env.mobile;
  const d = outerDoors(p)[0], du = d && d.edge === k ? bayAt(p.low[k]!.L, p.low[k]!.n, p.low[k]!.spec, d.bay).c : -99, free = piers(p, k), yard = d ? yardAt(p, d) : 3, shops = p.shops.length > 0, y1 = floorY(p, 1);
  if (yard < 0.7) return;
  const trim = paint(P.trim, { layer: Layer.Stucco }), side = finish(P.high, p.seed);
  /** an open-backed piece on the wall: its front, its sides or its underside (and its top where you'd see it) */
  const post = (u: number, hw: number, o: number, y0: number, top: number, m: Paint): void => { const A = w.at(u - hw, o), B = w.at(u + hw, o), C = w.at(u + hw, 0), D = w.at(u - hw, 0); g.wall(A[0], A[1], B[0], B[1], y0, y0, top, top, m); g.wall(B[0], B[1], C[0], C[1], y0, y0, top, top, m); g.wall(D[0], D[1], A[0], A[1], y0, y0, top, top, m); };
  const shelf = (o: number, y0: number, top: number): void => { const A = w.at(0.02, o), B = w.at(w.L - 0.02, o), C = w.at(w.L - 0.02, 0), D = w.at(0.02, 0); g.wall(A[0], A[1], B[0], B[1], y0, y0, top, top, trim); g.quad([D[0], y0, D[1]], [C[0], y0, C[1]], [B[0], y0, B[1]], [A[0], y0, A[1]], [0, -1, 0], trim); if (top - p.f0 < 8) g.quad([D[0], top, D[1]], [C[0], top, C[1]], [B[0], top, B[1]], [A[0], top, A[1]], [0, 1, 0], trim); };
  /** a box on the wall down to the ground (over shops: to their signs' top) */
  const grounded = (u0: number, u1: number, o: number, top: number, m: Paint): void => {
    if (shops) { wallBox(g, w, u0, u1, 0, o, y1, top, m); return; }
    const q = w.at((u0 + u1) / 2, o / 2), foot = footing(c, q[0], q[1], Math.max(u1 - u0, o) / 2);
    wallBox(g, w, u0, u1, 0, o, foot, top, m, false); c.box(q[0], foot, q[1], (u1 - u0) / 2, o / 2, Math.min(top, p.f0 + 3), w.yaw);
  };
  const clear = free.filter(([a, b]) => b - a > 0.6 && (b < du - 1.4 || a > du + 1.4)).sort((a, b) => Math.abs((a[0] + a[1]) / 2 - du) - Math.abs((b[0] + b[1]) / 2 - du));
  let a: [number, number] | undefined = clear[0];
  if (a && is(M.drum)) {
    // a round stair, half in the wall
    const b = clear.reduce((q, v) => (v[1] - v[0] > q[1] - q[0] ? v : q)), m = b[0] < 0.05 ? Math.max(b[0] + 1.0, b[1] - 1.1) : b[1] > w.L - 0.05 ? Math.min(b[1] - 1.0, b[0] + 1.1) : (b[0] + b[1]) / 2, q = w.at(m, 0), lot = p.lot ?? p.host;
    // (room for it where it stands, which may be less than there is before the door: it stays inside the lot's wall)
    const room = !lot ? yard : inside(q[0], q[1], lot) ? distToRing(q[0], q[1], lot) : 0, R = Math.min(1.25, yard - 0.6, room - 0.6, m - b[0] - 0.08, b[1] - m - 0.08);
    if (R > 0.45) { c.drum = { x: q[0], z: q[1], R }; const foot = footing(c, q[0], q[1], R); g.cyl(q[0], foot, q[1], R, R, high + 0.9 - foot, phone ? 8 : 14, side); g.cyl(q[0], high + 0.9, q[1], R + 0.12, R + 0.12, 0.18, phone ? 8 : 14, trim); c.box(q[0], foot, q[1], R * 0.8, R * 0.8, p.f0 + 3, w.yaw); if (b === a) a = clear[1]; }
  }
  if (a && (is(M.slab) || is(M.tower))) {
    // a slab of another stone, past the parapet, by the way in; a flats' stair tower, wider and higher
    const t = is(M.tower), m = (a[0] + a[1]) / 2, hw = Math.min(t ? 1.3 : 0.75, (a[1] - a[0]) / 2 - 0.1), stone = paint(t || p.b.seed % 2 ? P.accent : P.shade, { layer: [Layer.Split, Layer.Panels, Layer.Planks, Layer.SmallTile][(p.b.seed >>> 3) % 4]! });
    if (hw > 0.2) grounded(m - hw, m + hw, 0.34, high + (t ? 1.5 : 0.55), stone);
  }
  if (is(M.eyebrow) && (two || shops)) wallBox(g, w, 0, w.L, 0, Math.min(0.55, yard - 0.3), y1 - 0.3, y1 - 0.08, trim);
  if (is(M.fins) && two && !phone) {
    // upright fins between two windows
    const m = paint(P.accent, { layer: Layer.Planks }), y0 = y1 + 0.1, top = p.top - 0.15;
    let left = full > 3 ? 10 : 8;
    for (const q of clear) {
      if (q === a || q[1] - q[0] < 0.62 || left <= 0) continue;
      const n = Math.min(5, left, Math.floor((q[1] - q[0] - 0.2) / 0.24)), mid = (q[0] + q[1]) / 2;
      for (let i = 0; i < n; i++) post(mid + (i - (n - 1) / 2) * 0.24, 0.035, 0.17, y0, top, m);
      left -= n;
    }
  }
  if (is(M.shelves) || is(M.grid)) {
    // each floor's edge standing out (into the balconies' own slabs); between the bays, upright pieces with it
    const o = is(M.grid) ? 0.42 : 0.24, from = shops ? 2 : 1;
    if (yard > o + 0.5) {
      for (let s = from; s <= full && s < 14; s++) { const y = s < full ? floorY(p, s) : p.top; shelf(o, y - 0.18, y - 0.04); }
      if (is(M.grid) && two && up.n) for (let i = 0; i <= up.n; i++) { const b = bayAt(up.L, up.n, up.spec, Math.min(i, up.n - 1)), u = Math.max(0.08, Math.min(w.L - 0.08, i < up.n ? b.c - b.w / 2 : b.c + b.w / 2)); post(u, 0.06, o, y1 - 0.18, p.top - 0.04, trim); }
    }
  }
  if (is(M.course) && two) {
    // (one leaning face a wall)
    const q = outline(p.ring, p.ring.map((_, e) => (p.clear[e] ? 0.1 : 0.02)));
    for (let e = 0, n = q.length; e < n; e++) { const A = q[e]!, B = q[(e + 1) % n]!, C = p.ring[(e + 1) % n]!, D = p.ring[e]!, nn = edgeNormal(p.ring, e); g.quad([A[0], y1 - 0.36, A[1]], [B[0], y1 - 0.36, B[1]], [C[0], y1 - 0.08, C[1]], [D[0], y1 - 0.08, D[1]], [nn[0] * 0.94, 0.34, nn[1] * 0.94], trim); }
  }
  if (phone) return;
  if (is(M.pilasters)) {
    // pilasters at the ends and between the windows, up to the roof's edge
    for (const [q0, q1] of free) {
      if (q1 - q0 < 0.5 || (q1 > du - 1.0 && q0 < du + 1.0)) continue;
      const u = q0 < 0.05 ? 0.2 : q1 > w.L - 0.05 ? w.L - 0.2 : (q0 + q1) / 2, hw = 0.2;
      const q = w.at(u, 0.06), foot = shops ? y1 : footing(c, q[0], q[1], 0.2);
      // (nothing solid of its own: twelve centimetres, and your shoulder's stopped by the wall before that)
      post(u, hw, 0.12, foot, high - 0.38, trim);
      if (!shops && full < 4) post(u, hw + 0.06, 0.18, high - 0.6, high - 0.38, trim);
    }
  }
  if (is(M.hoods) && two && !SPECS[up.spec]!.arch) {
    // a hood over each window upstairs, a sill under it
    for (const o of openingsOf(up, 1, p.sh)) {
      wallBox(g, w, o.u0 - 0.2, o.u1 + 0.2, 0, 0.2, y1 + o.y1 + 0.13, y1 + o.y1 + 0.25, trim);
      if (!o.balcony) wallBox(g, w, o.u0 - 0.14, o.u1 + 0.14, 0, 0.14, y1 + o.y0 - 0.2, y1 + o.y0 - 0.1, trim, false);
    }
  }
}

/** a plinth along the walls, broken at the doors (its windows start over it): its front, its top */
function plinth(g: Geo, p: Plan, h: number, pt: Paint): void {
  const q = inset(p.ring, -0.06);
  for (let k = 0; k < p.ring.length; k++) {
    const w = onWall(p.ring, k), wb = p.low[k]!, H = Math.min(h, SPECS[wb.spec]!.sill - 0.08), y = p.f0 + H, a = p.ring[k]!, b = p.ring[(k + 1) % p.ring.length]!, A = q[k]!, B = q[(k + 1) % q.length]!;
    if (H < 0.15) continue;
    const run = (O: P2, P: P2, i0: P2, i1: P2): void => { g.wall(O[0], O[1], P[0], P[1], p.foot, p.foot, y, y, pt); g.quad([O[0], y, O[1]], [P[0], y, P[1]], [i1[0], y, i1[1]], [i0[0], y, i0[1]], [0, 1, 0], pt); };
    if (wb.door === NO_DOOR) { run(A, B, a, b); continue; }
    const c = bayAt(wb.L, wb.n, wb.spec, wb.door).c;
    if (c > 1.25) run(A, w.at(c - 1.15, 0.06), a, w.at(c - 1.15, 0));
    if (w.L - c > 1.25) run(w.at(c + 1.15, 0.06), B, w.at(c + 1.15, 0), b);
  }
}

/** on a flat roof, clear of its edges and of what stands on it */
function onRoof(p: Plan, n: number, r: () => number, ring = p.ring, clear: P2[][] = []): P2[] {
  const out: P2[] = [], rect = minRect(ring);
  const off = [...clear, ...(p.tower ? [p.tower] : []), ...(ring === p.ring && p.ann ? [p.ann.ring] : [])];
  for (let k = 0; k < n * 5 && out.length < n; k++) {
    const q = rectAt(rect, (r() * 2 - 1) * 0.86, (r() * 2 - 1) * 0.86);
    if (!inside(q[0], q[1], ring) || distToRing(q[0], q[1], ring) < 0.9) continue;
    if (off.some(o => inside(q[0], q[1], o) || distToRing(q[0], q[1], o) < 1.3)) continue;
    if (out.some(o => hyp(o[0] - q[0], o[1] - q[1]) < 1.5)) continue;
    out.push(q);
  }
  return out;
}

function villa(c: Ctx, p: Plan): void {
  // (further off its lot's walls aren't drawn; the lamps on its gates are lit all the same)
  if (c.lod !== 0 && p.lot) lotWalls(c, p, villaWalls(p), false);
  if (c.lod === 2) return;
  const r = rng(p.b.seed * 2654435761 + 7);
  c.drum = null;
  body(c, p);
  if (c.lod === 1) return;
  if (p.ann) crown(c, p, p.ann.ring, p.ann.top + p.para, false);
  houseFront(c, p, r);
  relief(c, p);
  drawBalconies(c, p);
  // tanks, dishes and condensers on the roof (the lower one, clear of the top storey)
  const yaw = rectYaw(minRect(p.ring)), y = p.top;
  const shade = p.look.edge === Edge.Frame && !c.env.mobile ? pergolaOf(p) : null, spots = onRoof(p, 5, r, p.ring, shade ? [shade.ring] : []);
  const nt = 1 + (r() < 0.5 ? 1 : 0);
  spots.forEach((q, k) => { if (k < nt) c.put("tank", q[0], y, q[1], 0, 1); else if (k < nt + 2) c.put("ac", q[0], y, q[1], yaw, 1); else c.put("dish", q[0], y, q[1], yaw + r() * 2 - 1, 1); });
  if (p.ann) for (const q of onRoof(p, 1, r, p.ann.ring)) c.put("tank", q[0], p.ann.top, q[1], 0, 1);
  // the lot: walls, gates, the mazalla, a tree
  if (p.lot) villaLot(c, p, r);
}

/** would a car stand at q, along v, clear of the house (and of the round stair on it) and in the lot? */
function carFits(c: Ctx, q: P2, v: P2, ring: P2[], lot: P2[]): boolean {
  const o = c.drum;
  if (o) { const x = o.x - q[0], z = o.z - q[1]; if (hyp(Math.max(0, Math.abs(x * v[0] + z * v[1]) - 2.75), Math.max(0, Math.abs(z * v[0] - x * v[1]) - 1.15)) < o.R + 0.3) return false; }
  for (const a of [-2.75, 0, 2.75]) for (const b of [-1.15, 0, 1.15]) { const x = q[0] + v[0] * a - v[1] * b, z = q[1] + v[1] * a + v[0] * b; if (!inside(x, z, lot) || inside(x, z, ring) || distToRing(x, z, lot) < 0.2 || distToRing(x, z, ring) < 0.2) return false; if (c.inYards.some(o => o !== ring && (inside(x, z, o) || distToRing(x, z, o) < 0.3))) return false; }
  return true;
}

/** a villa's lot walls: how high is its own, known however plainly the villa's drawn (the lamps on its gates stand that high) */
const villaWalls = (p: Plan): WallLook => ({ h: 2.6 + rng(Math.imul(p.b.seed, 374761393) + 5)() * 0.6, col: p.look.wall, layer: p.look.wallLayer, trim: p.look.trim, gate: p.look.gate, pillars: true, way: p.look.yard, rails: p.look.rails });

function villaLot(c: Ctx, p: Plan, r: () => number): void {
  const lot = p.lot!, ring = p.ring, b = p.b, base = p.f0 - 0.12;
  // (one number drawn and left: the walls' height was it once, and what's drawn after keeps its own)
  r();
  lotWalls(c, p, villaWalls(p));
  if (c.lod !== 0 || p.gate < 0) return;
  const f = frontFrame(lot, p.gate), G = gatesOf(p);
  // how deep the front yard is (the house's nearest point to the front)
  let set = Infinity;
  for (const [x, z] of ring) set = Math.min(set, (x - f.o[0]) * f.v[0] + (z - f.o[1]) * f.v[1]);
  const W = (u: number, v: number): P2 => [f.o[0] + f.u[0] * u + f.v[0] * v, f.o[1] + f.u[1] * u + f.v[1] * v];
  const yaw = Math.atan2(-f.u[1], f.u[0]), cu = G?.car ? (G.car[0] + G.car[1]) / 2 * f.len : 0;
  // (the yard paved, a little over the ground)
  if (set > 2 && set < 30) {
    const a = W(0.15, 0.15), bb = W(f.len - 0.15, 0.15), cc = W(f.len - 0.15, set), d = W(0.15, set), y = (q: P2) => c.env.ground(q[0] + c.ox, q[1] + c.oz) + 0.05;
    if ([a, bb, cc, d].every(q => inside(q[0], q[1], lot) || distToRing(q[0], q[1], lot) < 0.3)) c.g.quad([d[0], y(d), d[1]], [cc[0], y(cc), cc[1]], [bb[0], y(bb), bb[1]], [a[0], y(a), a[1]], [0, 1, 0], finish(p.look.paving, 0));
  }
  // (a shade over the cars stops short of the porch, if that's beside it)
  const cw = 5.2, d0 = outerDoors(p)[0], porch = d0 ? porchOf(p, d0) : null;
  let v1 = Math.min(set - 0.4, 7);
  if (d0 && porch && porch.deep > 0) { const du = (d0.x - f.o[0]) * f.u[0] + (d0.z - f.o[1]) * f.u[1], dv = (d0.x - f.o[0]) * f.v[0] + (d0.z - f.o[1]) * f.v[1]; if (Math.abs(du - cu) < (cw + porch.wide) / 2 + 0.4) v1 = Math.min(v1, dv - porch.deep - 0.25); }
  // (and short of a round stair)
  if (c.drum) { const x = c.drum.x - f.o[0], z = c.drum.z - f.o[1]; if (Math.abs(x * f.u[0] + z * f.u[1] - cu) < cw / 2 + c.drum.R + 0.3) v1 = Math.min(v1, x * f.v[0] + z * f.v[1] - c.drum.R - 0.3); }
  // (and short of the diwaniya built in the yard: its posts and cloth would stand in the room)
  for (let v = 0.6; v < v1; v += 0.4) if ([-0.5, -0.25, 0, 0.25, 0.5].some(k => { const [x, z] = W(cu + k * cw, v + 0.4); return c.inYards.some(o => o !== ring && (inside(x, z, o) || distToRing(x, z, o) < 0.25)); })) { v1 = v; break; }
  /** a car in the yard, before the car gate */
  const inYard = (v: number): void => {
    const k = sit(r, 0.6), q = W(cu + k.along, v), yaw = Math.atan2(f.v[0], f.v[1]) + (k.back ? Math.PI : 0) + k.yaw;
    if (carFits(c, q, f.v, ring, lot)) parkCar(c, q[0], c.env.ground(q[0] + c.ox, q[1] + c.oz) + 0.05, q[1], yaw, "home", { stay: r() * 0.9, steer: k.steer, long: 5.2 });
  };
  if ((b.flags & 8) && set > 4.2 && G?.car && v1 > 3.2) {
    // the mazalla: a shade on white posts over the car gate's side of the yard
    const v0 = 0.6, y = base + 2.7;
    const cloth = paint(pick(r, SHADES), { layer: Layer.Weave }), post = paint("#e9e9e4");
    for (const du of [-cw / 2, cw / 2]) {
      const q = W(cu + du, v0 + 0.2);
      c.g.box(q[0], base - 0.4, q[1], 0.12, 3.0, 0.12, yaw, post, false);
    }
    // (sagging a little between its edges)
    const row = (v: number): P2[] => [W(cu - cw / 2, v), W(cu, v), W(cu + cw / 2, v)];
    const A = row(v1), M = row((v0 + v1) / 2), B = row(v0), ys = [y + 0.25, y + 0.02, y - 0.05];
    for (const [p0, p1, y0, y1] of [[A, M, ys[0]!, ys[1]!], [M, B, ys[1]!, ys[2]!]] as const) for (let k = 0; k < 2; k++) {
      const e0 = k ? 0 : 0.12, e1 = k ? 0.12 : 0;
      c.g.quad([p0[k]![0], y0 + e0, p0[k]![1]], [p0[k + 1]![0], y0 + e1, p0[k + 1]![1]], [p1[k + 1]![0], y1 + e1, p1[k + 1]![1]], [p1[k]![0], y1 + e0, p1[k]![1]], [0, 1, 0], cloth);
    }
    // (the family's car under it, mostly: nose in, or backed in)
    if (v1 - v0 >= 5.3 && r() < 0.8) inYard((v0 + v1) / 2);
  } else if (G?.car && set > 6.2 && f.len > 9 && r() < 0.35) inYard(Math.min(set - 0.6, 6.5) / 2 + 0.3);
  if (b.flags & 64) {
    // (a tree clear of both gates' ways in)
    for (let t = 0; t < 6; t++) {
      const u = f.len * (0.08 + r() * 0.84), q = W(u, Math.max(1.3, Math.min(set * 0.5, 4)));
      if (G?.car && Math.abs(u - cu) < 3.4 || G?.door && Math.abs(u - (G.door[0] + G.door[1]) / 2 * f.len) < 1.7) continue;
      if (!inside(q[0], q[1], lot) || inside(q[0], q[1], ring) || distToRing(q[0], q[1], ring) < 1.2) continue;
      if (c.inYards.some(o => o !== ring && (inside(q[0], q[1], o) || distToRing(q[0], q[1], o) < 1.2))) continue;
      if (c.drum && hyp(q[0] - c.drum.x, q[1] - c.drum.z) < c.drum.R + 0.8) continue;
      if (c.env.trees !== false) {
        if (r() < 0.55) c.put("palm", q[0], c.env.ground(q[0] + c.ox, q[1] + c.oz), q[1], r() * 6, 7 + r() * 3);
        else c.put("tree", q[0], c.env.ground(q[0] + c.ox, q[1] + c.oz), q[1], r() * 6, 5 + r() * 1.5);
      }
      break;
    }
  }
}

/** which way the street is from a building (its lot's gate, else the nearest road) */
function streetSide(c: Ctx, b: RealBuilding, ring: P2[], lot: P2[] | null): P2 | null {
  if (lot && b.gate >= 0) return edgeNormal(lot, b.gate);
  const [cx, cz] = centroidOf(ring);
  return c.roadDir(cx + c.ox, cz + c.oz);
}

/**
 * A building's shops from outside: a sign over each, lit at night, a step along the front; and its own name over the way up.
 * `draw` false (the building's too far off to be drawn, or only its plain shape is): just the signs' light, the same as near.
 */
function shopFronts(c: Ctx, p: Plan, draw = true): void {
  const g = c.g, dark = paint("#3a3d42"), done = new Set<number>();
  const y0 = p.f0 + 3.02, y1 = Math.min(p.f0 + (p.levels > 1 ? p.gh : p.top + p.para - p.f0) - 0.08, y0 + 1.02);
  const one = (edge: number, bay: number, cell: number, glow: number, board: ReturnType<typeof boardFor>): void => {
    const w = onWall(p.ring, edge), wb = p.low[edge]!, whole = p.kind === "baqala" || p.kind === "coop";
    const b = whole ? { c: wb.L / 2, w: Math.min(wb.L - 0.4, p.kind === "coop" ? 16 : 8) } : bayAt(wb.L, wb.n, wb.spec, bay), hw = Math.min(b.w - 0.16, (y1 - y0) * 6.2) / 2, o = 0.16;
    const A = w.at(b.c - hw, o + 0.012), B = w.at(b.c + hw, o + 0.012), l = w.at(b.c, 1);
    c.spots.lamps.push([l[0] + c.ox, y0, l[1] + c.oz]);
    if (!draw) return;
    if (c.lod === 0) wallBox(g, w, b.c - hw, b.c + hw, 0, o, y0, y1, dark);
    g.signFace(A[0], A[1], B[0], B[1], y0 + 0.03, y1 - 0.03, cell, glow, board);
  };
  /** what stands out over the pavement by a shop: its striped awning, or its trade's badge on the pier beside it */
  const out = (s: Plan["shops"][number]): void => {
    const w = onWall(p.ring, s.edge), wb = p.low[s.edge]!, b = bayAt(wb.L, wb.n, wb.spec, s.bay), k = s.seed % 100;
    if (SHADY.has(s.type) && k < 62) {
      const hw = b.w / 2 - 0.14, u0 = b.c - hw, u1 = b.c + hw, D = 1.15, yt = y0 - 0.04, yb = yt - 0.5, pt = paint(AWNINGS[(s.seed >>> 8) % AWNINGS.length]!), n = Math.hypot(0.5, D);
      const at = (u: number, o: number, y: number): [number, number, number] => { const q = w.at(u, o); return [q[0], y, q[1]]; }, e = edgeNormal(p.ring, s.edge), F = w.at(u0, D), G = w.at(u1, D);
      g.slope(at(u0, 0.17, yt), at(u1, 0.17, yt), at(u1, D, yb), at(u0, D, yb), [e[0] * 0.5 / n, D / n, e[1] * 0.5 / n], SPEC.awning, pt);
      g.panel(F[0], F[1], G[0], G[1], yb - 0.2, yb, SPEC.awning, pt);
      overhead(c, w, u0, u1, D, yb - 0.2);
    } else if (k % 5 < 3 && y1 - y0 > 0.9) {
      const q0 = w.at(b.c + b.w / 2 - 0.02, 0.24), q1 = w.at(b.c + b.w / 2 - 0.02, 1.04), cell = BADGE_CELL + SHOP_TYPES.indexOf(s.type), lo = y0 + 0.08, hi = y0 + 0.88, board = boardFor(s.type, s.board);
      g.signFace(q0[0], q0[1], q1[0], q1[1], lo, hi, cell, 0.4, board); g.signFace(q1[0], q1[1], q0[0], q0[1], lo, hi, cell, 0.4, board);
    }
  };
  for (const s of p.shops) { one(s.edge, s.bay, s.sign, 0.42, boardFor(s.type, s.board)); done.add(s.edge); if (draw && c.lod === 0 && p.kind !== "baqala" && p.kind !== "coop") out(s); }
  const fd = p.low[p.front]!.door;
  if (done.size && fd !== NO_DOOR && p.kind !== "baqala" && p.kind !== "coop") one(p.front, fd, NAME_CELL + (p.nth * 7 + p.b.seed % 3) % NAMES.length, 0.2, boardFor("name", p.nth));
  if (c.lod !== 0 || !draw) return;
  // the step along the front, down to the pavement
  for (const k of done) {
    const w = onWall(p.ring, k);
    let lo = Infinity;
    for (let t = 0, m = Math.ceil(w.L / 3); t <= m; t++) for (const o of [0, 0.8]) { const q = w.at(w.L * t / m, o); lo = Math.min(lo, c.env.ground(q[0] + c.ox, q[1] + c.oz)); }
    const rise = p.f0 - lo, st = Math.max(1, Math.ceil(rise / 0.3)), pt = paint("#c9c0b0", { layer: Layer.Marble });
    if (rise < 0.06) continue;
    for (let q = 0; q < st; q++) {
      const top = p.f0 - 0.02 - q * (rise / st), out = 0.55 + q * 0.32, mid = w.at(w.L / 2, out / 2);
      wallBox(g, w, 0, w.L, 0, out, lo - 0.35, top, pt, false);
      c.box(mid[0], lo - 0.35, mid[1], w.L / 2, out / 2, top, w.yaw);
    }
  }
}

/** every other way in: what's over it, and its steps */
function entrances(c: Ctx, p: Plan, canopy = true): void {
  const doors = outerDoors(p).filter(d => d.kind !== "shop");
  for (const d of doors) {
    // (its best over the first of them, a plain slab over the others)
    if (canopy && !p.shops.length) {
      // (posts only where there's ground of its own before the door, not on a pavement)
      const free = p.lot ? yardAt(p, d) - 1.2 : c.roadGap(d.x + d.nx * 1.5 + c.ox, d.z + d.nz * 1.5 + c.oz) - 2.6, side = d !== doors[0], k = side ? Portal.Slab : p.look.portal, posts = k === Portal.Columns || k === Portal.Piers || k === Portal.Giant;
      portal(c, p, d, d.w + (posts ? 1.7 : 1.1), posts ? Math.min(k === Portal.Giant ? 2.4 : 1.9, free) : Math.min(1.3, Math.max(0.5, free)), p.look.portal !== Portal.Arch && balconies(p).some(b => b.edge === d.edge && b.storey === 1 && Math.abs((b.u0 + b.u1) / 2 - bayAt(p.low[d.edge]!.L, p.low[d.edge]!.n, p.low[d.edge]!.spec, d.bay).c) < d.w), side);
    }
    if (!p.shops.some(s => s.edge === d.edge)) steps(c, p, d, d.w + 0.8);
  }
}

/** the room on a block's roof over its stairs and its lift, inside its walls (null: there's no space for one) */
export function liftRoom(p: Plan): { x: number; z: number; w: number; d: number; yaw: number } | null {
  const s = p.core?.stair, l = p.core?.lift, m = minRect(p.ring), put = (X: number, Z: number): P2 => fromFrame(p.frame, X, Z);
  let q: { at: (a: number, b: number) => P2; w: number; d: number; yaw: number };
  if (s) { const x0 = s.x0, x1 = l ? l.x1 : s.x1, X = (x0 + x1) / 2, Z = (s.z0 + s.z1) / 2; q = { at: (a, b) => put(X + a, Z + b), w: x1 - x0, d: s.z1 - s.z0, yaw: frameYaw(p.frame) }; }
  else { const c = rectAt(m, 0.2, 0); q = { at: (a, b) => [c[0] + m.ux * a - m.uz * b, c[1] + m.uz * a + m.ux * b], w: Math.min(5, m.a), d: Math.min(4, m.b), yaw: rectYaw(m) }; }
  // (drawn in till it's clear of the parapet all round)
  for (let k = 0; k < 14; k++, q.w -= 0.2, q.d -= 0.2) {
    if (q.w < 1.8 || q.d < 1.8) return null;
    let ok = true;
    for (const a of [-0.5, 0, 0.5]) for (const b of [-0.5, 0, 0.5]) { const [x, z] = q.at(a * q.w, b * q.d); ok &&= inside(x, z, p.ring) && distToRing(x, z, p.ring) > 0.06; }
    if (ok) { const [x, z] = q.at(0, 0); return { x, z, w: q.w, d: q.d, yaw: q.yaw }; }
  }
  return null;
}

const at2 = (r: Rect, u: number, v: number): { x: number; z: number } => { const q = rectAt(r, u, v); return { x: q[0], z: q[1] }; };

function flats(c: Ctx, p: Plan): void {
  const r = rng(p.b.seed * 2246822519 + 3), g = c.g, lod = c.lod, h = p.top - p.f0;
  // (the skyline has no shops drawn, but their signs' light is on the street)
  if (lod === 2 && p.shops.length) shopFronts(c, p, false);
  if (lod === 2 && h < 15) return;
  body(c, p);
  if (lod === 2) return;
  if (p.shops.length) shopFronts(c, p);
  if (lod === 1) return;
  crown(c, p, p.ring, p.top + p.para);
  relief(c, p);
  drawBalconies(c, p);
  entrances(c, p);
  const rect = minRect(p.ring), yaw = rectYaw(rect), hi = finish(p.look.high, p.seed);
  // the lift and stair room, the tanks in a row, the dishes
  const sp = liftRoom(p);
  if (sp) g.box(sp.x, p.top, sp.z, sp.w, 3, sp.d, sp.yaw, hi);
  const nt = Math.min(8, Math.max(2, Math.floor(rect.a / 2.2))), way = p.b.seed % 4, shade = p.look.edge === Edge.Frame && !c.env.mobile ? pergolaOf(p)?.ring : null, on = (q: P2, m: number): boolean => inside(q[0], q[1], p.ring) && distToRing(q[0], q[1], p.ring) > m && !(shade && (inside(q[0], q[1], shade) || distToRing(q[0], q[1], shade) < 0.7)) && !(sp && Math.abs((q[0] - sp.x) * Math.cos(sp.yaw) - (q[1] - sp.z) * Math.sin(sp.yaw)) < sp.w / 2 + 0.7 && Math.abs((q[0] - sp.x) * Math.sin(sp.yaw) + (q[1] - sp.z) * Math.cos(sp.yaw)) < sp.d / 2 + 0.7);
  // (in a row along the back, in two short ones at a corner, down one side, or over the stairs' roof)
  for (let k = 0; k < nt; k++) {
    const t = nt > 1 ? k / (nt - 1) : 0, h2 = Math.ceil(nt / 2), q: P2 = way === 0 ? rectAt(rect, -0.85 + t * 1.7, -0.72) : way === 1 ? rectAt({ ...rect, ...at2(rect, 0.62, -0.55), a: 1, b: 1 }, -(k % h2) * 1.7, k < h2 ? 0 : 1.7) : way === 2 ? rectAt(rect, -0.8, 0.8 - t * 1.6) : rectAt(rect, 0.85 - t * 1.7, 0.66);
    if (on(q, 0.7)) c.put("tank", q[0], p.top, q[1], 0, 1);
  }
  for (let k = 0, n = 1 + p.b.seed % 4; k < n; k++) {
    const q = rectAt(rect, r() * 1.6 - 0.8, way === 3 ? -0.5 - r() * 0.3 : 0.4 + r() * 0.2);
    if (on(q, 0.5)) c.put("dish", q[0], p.top, q[1], yaw + r() - 0.5, 1);
  }
  // split units' condensers on the walls, between the windows (under them, where something stands out there), street side first
  let left = p.b.seed % 4 ? 10 : 5;
  const taken = (p.look.mass & (M.grid | M.pilasters | M.fins | M.tower)) !== 0;
  for (let e = 0; e < p.ring.length && left > 0; e++) {
    const k = (p.front + e) % p.ring.length, wb = p.high[k]!, n = edgeNormal(p.ring, k), w = onWall(p.ring, k);
    if (wb.n < 2) continue;
    const under = taken && k === p.front;
    if (under && (SPECS[wb.spec]!.sill < 0.75 || (p.look.mass & M.grid))) continue;
    for (let s = 1; s < p.levels && left > 0; s++) for (let i = 0; i + 1 < wb.n && left > 0; i++) {
      if (r() > 0.3 || (under && wb.balcony && hasBalcony(wb.spec, i, wb.n, wb.door))) continue;
      // (clear of the balconies beside it)
      const b = bayAt(wb.L, wb.n, wb.spec, i), on = (k: number): number => (wb.balcony && hasBalcony(wb.spec, k, wb.n, wb.door) ? 0.36 : 0), q = w.at(under ? b.c : b.c + b.w / 2 + on(i) - on(i + 1), 0.22);
      c.put("ac", q[0], floorY(p, s) + (under ? 0.02 : 0.25), q[1], Math.atan2(n[0], n[1]), 1);
      left--;
    }
  }
}

/**
 * What a wide flat roof has on it, in rows as the fitters leave it: packaged air conditioners on their
 * stands with the duct between them, and over a shed's or a hall's floor strips of skylight. Small roofs
 * are left to the condensers and the tanks; past `most` units a roof has enough to look like one, and an acre of
 * roof has more rows of them, with a stair's head and a pair of tanks at the end. Says how many it put.
 */
function roofPlant(c: Ctx, p: Plan, rect: Rect, r: () => number): number {
  const g = c.g, A = rect.a, B = rect.b, yaw = rectYaw(rect), y = p.top - ROOF_DROP, shed = p.kind === "warehouse" || p.kind === "workshop" || p.kind === "hangar";
  const lantern = shed && p.look.edge === Edge.Lantern, off = [...(p.tower ? [p.tower] : []), ...(p.ann ? [p.ann.ring] : [])], free = (u: number, v: number, m: number): P2 | null => {
    const q = rectAt(rect, u, v);
    return inside(q[0], q[1], p.ring) && distToRing(q[0], q[1], p.ring) > m && !off.some(o => inside(q[0], q[1], o) || distToRing(q[0], q[1], o) < m) ? q : null;
  };
  if (A * B < 60 || p.levels > 14) return 0;
  const wide = A * B > 700, most = c.env.mobile ? (wide ? 9 : 6) : wide ? 20 : 10, cols = Math.max(2, Math.min(wide ? 10 : 7, Math.floor(A / 5.5))), rows = B > 9 ? wide && B > 17 ? 3 : 2 : 1, unit = paint("#cdcec8", { layer: Layer.Render }), dark = paint("#6d7072"), duct = paint("#b4b7b5");
  // (in rows across it, along one side, or gathered at one end)
  const way = p.b.seed % 3, end = p.b.seed & 8 ? 1 : -1;
  const fan = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  let put = 0;
  for (let j = 0; j < rows && put < most; j++) {
    const v = rows === 1 ? -0.2 * end : way === 1 && rows === 2 ? end * (j ? 0.16 : 0.62) : rows === 3 ? (1 - j) * -0.58 : j ? 0.42 : -0.42;
    let last: P2 | null = null;
    for (let i = 0; i < cols && put < most; i++) {
      const u = (-0.76 + (way === 2 && !shed && cols > 3 ? 1.0 : 1.52) * i / (cols - 1)) * (way === 2 ? end : 1), q = free(u, v, 2.6), big = r();
      if (!q || big < 0.18) { last = null; continue; }
      // (a strip of skylight, a hand high: its top's all that's seen of it)
      if (shed && (i % 2 || lantern)) { if (lantern) continue; g.box(q[0], y, q[1], 1.6, 0.16, Math.min(B * (wide ? 0.42 : 0.7), wide ? 15 : 9), yaw, paint("#d9e6e6", { gloss: 0.5, glow: 0.12 }), true, false); put++; last = null; continue; }
      const w = 2 + big, h = 1.1 + big * 0.5;
      g.box(q[0], y, q[1], w, h + 0.25, 1.7, yaw, unit); g.flat(fan.map(([s, t]): P2 => [q[0] + rect.ux * s * w * 0.31 - rect.uz * t * 0.58, q[1] + rect.uz * s * w * 0.31 + rect.ux * t * 0.58]), [0, 1, 2, 0, 2, 3], y + h + 0.27, dark);
      // (the duct between two: not on a phone, nor behind the parapet of a roof five floors up)
      if (last && !c.env.mobile && p.levels < 5) { const L = hyp(q[0] - last[0], q[1] - last[1]); g.box((q[0] + last[0]) / 2, y + 0.45, (q[1] + last[1]) / 2, L - w, 0.42, 0.55, yaw, duct); }
      put++; last = q;
    }
  }
  if (wide && !shed && !p.ann) {
    const q = free(-0.55, 0.29, 3), t = free(0.6, 0.29, 3);
    if (q) { g.box(q[0], y, q[1], 4.6, 2.7, 3.2, yaw, paint(p.look.wall, { layer: Layer.Render })); g.box(q[0], y + 2.7, q[1], 4.9, 0.18, 3.5, yaw, paint(p.look.trim, { layer: Layer.Render })); }
    if (t) for (const o of [-1.5, 1.5]) g.box(t[0] + Math.cos(yaw) * o, y, t[1] - Math.sin(yaw) * o, 2.3, 2.1, 2.3, yaw, paint("#e4e3dc"));
  }
  return put;
}

/** does a shed's outline fill its rectangle, so that one roof goes over it all? */
const square = (p: Plan, q: Rect): boolean => { let a = 0; p.ring.forEach(([x, z], k) => { const [u, v] = p.ring[(k + 1) % p.ring.length]!; a += x * v - u * z; }); return Math.abs(a) / 2 > q.a * q.b * 4 * 0.94 && q.b > 3; };
/** a shed's roof that isn't flat: pitched from side to side; with a lantern along its middle; in teeth, their glass one way. True: it's the whole of its roof */
function shedRoof(c: Ctx, p: Plan, q: Rect): boolean {
  const E = p.look.edge, g = c.g;
  if ((E !== Edge.Ridge && E !== Edge.Lantern && E !== Edge.Teeth) || !square(p, q)) return false;
  // (further off, only the pitched ones: the others hardly change how a shed stands against the sky)
  if (c.lod !== 0 && E !== Edge.Ridge) return false;
  const y = p.top + p.para, sheet = paint(p.look.accent, { layer: Layer.Metal }), body = finish(p.look.high, p.seed), glass = paint("#c9d8da", { gloss: 0.5, glow: 0.1 }), at = (s: number, t: number, h: number): [number, number, number] => { const [x, z] = rectAt(q, s, t); return [x, h, z]; };
  // (which way the long side's right hand is, and the far end's: the rectangle's axes)
  const n: P2 = [-q.uz, q.ux], f: P2 = [q.ux, q.uz];
  if (E === Edge.Ridge) {
    const h = Math.min(q.b * 0.26, 2.8), l = 1 / Math.hypot(1, h / q.b), o = 0.02;
    for (const s of [-1, 1] as const) {
      g.quad(at(-s, s, y - o), at(s, s, y - o), at(s, 0, y + h), at(-s, 0, y + h), [n[0] * s * h / q.b * l, l, n[1] * s * h / q.b * l], sheet);
      g.quad(at(s, s, y - o), at(s, -s, y - o), at(s, 0, y + h), at(s, 0, y + h), [f[0] * s, 0, f[1] * s], body);
    }
    return true;
  }
  if (E === Edge.Teeth) {
    const k = Math.max(2, Math.min(6, Math.round(q.a * 2 / 7))), h = Math.min(2, q.a * 2 / k * 0.32), w = 2 / k, L = q.a * w, l = 1 / Math.hypot(1, h / L);
    for (let i = 0; i < k; i++) {
      const s0 = -1 + i * w, s1 = s0 + w;
      g.quad(at(s0, 1, y), at(s1, 1, y + h), at(s1, -1, y + h), at(s0, -1, y), [-f[0] * h / L * l, l, -f[1] * h / L * l], sheet);
      g.quad(at(s1, 1, y), at(s1, -1, y), at(s1, -1, y + h), at(s1, 1, y + h), [f[0], 0, f[1]], glass);
      for (const t of [-1, 1] as const) g.quad(at(s0, t, y), at(s1, t, y), at(s1, t, y + h), at(s1, t, y + h), [n[0] * t, 0, n[1] * t], body);
    }
    return true;
  }
  const hw = Math.min(1.8, q.b * 0.3), yaw = rectYaw(q), L = q.a * 1.5;
  g.box(q.x, p.top - ROOF_DROP, q.z, L, p.para + 1.35, hw * 2, yaw, glass, false); g.box(q.x, y + 1.3, q.z, L + 0.7, 0.16, hw * 2 + 0.8, yaw, sheet);
  return false;
}
/** what an industrial lot's wall is built of, by its building's own number: its height, its finish, its pattern, its colour (null: the lot's), rails along the top of it */
const LOTS: readonly { h: number; layer: Layer; way: number; col: string | null; rails?: boolean }[] = [
  { h: 2.4, layer: Layer.Render, way: 4, col: null }, { h: 2.0, layer: Layer.Blocks, way: 0, col: "#b9b4a8" }, { h: 2.6, layer: Layer.Metal, way: 0, col: "#a9b6bd" }, { h: 2.3, layer: Layer.Concrete, way: 1, col: "#b8b3a8" },
  { h: 2.2, layer: Layer.Render, way: 2, col: "#e0ddd2" }, { h: 2.1, layer: Layer.Blocks, way: 1, col: "#cdb890", rails: true }, { h: 2.6, layer: Layer.Metal, way: 0, col: "#8fa39a" }, { h: 2.4, layer: Layer.Split, way: 0, col: "#c4b08e" },
  { h: 2.3, layer: Layer.Render, way: 3, col: "#c9a47e" }, { h: 2.2, layer: Layer.Concrete, way: 2, col: "#a5a39c", rails: true }, { h: 2.5, layer: Layer.Metal, way: 0, col: "#d0c6ac" },
];

/** offices, towers, public buildings, schools, malls, the co-op, the corner baqala, sheds: their walls, and what's on them */
function block(c: Ctx, p: Plan): void {
  const r = rng(p.b.seed * 3266489917 + 11), g = c.g, lod = c.lod, b = p.b, h = p.top - p.f0, kind = p.kind;
  const low = kind === "coop" || kind === "baqala" || kind === "warehouse" || kind === "workshop" || kind === "hangar" || kind === "shed";
  const yard = LOTS[p.nth % LOTS.length]!;
  const walls = (): WallLook | null => !p.lot || !(b.flags & 32 || kind === "coop") ? null
    : low && kind !== "coop" && kind !== "baqala" ? { h: yard.h, col: yard.col ?? p.look.wall, layer: yard.layer, trim: p.look.trim, gate: p.look.gate, pillars: false, way: yard.way, rails: yard.rails }
    : kind === "coop" ? { h: 0.9, col: p.look.wall, layer: Layer.Render, trim: p.look.trim, gate: null, pillars: false } : { h: low ? 2.4 : 2.2, col: p.look.wall, layer: Layer.Render, trim: p.look.trim, gate: p.look.gate, pillars: false };
  // (the skyline has neither its shops nor its walls, but their lamps are lit)
  if (lod === 2) { if (p.shops.length) shopFronts(c, p, false); const w = walls(); if (w) lotWalls(c, p, w, false); }
  if (lod === 2 && (h < 15 || low)) return;
  body(c, p);
  if (lod === 2) return;
  const rect = minRect(p.ring);
  if (kind === "coop") {
    // the co-op's long band over the entrance side
    for (let k = 0; k < p.ring.length; k++) if (p.low[k]!.spec === SPEC.shopWindow) { const w = onWall(p.ring, k); wallBox(g, w, 0, w.L, 0, 0.2, p.f0 + 4.3, p.f0 + 5.3, paint(p.look.accent, { glow: 0.4 })); }
  }
  if (p.shops.length) shopFronts(c, p);
  if (kind === "workshop" && p.low[p.front]!.n) {
    const w = onWall(p.ring, p.front), wb = p.low[p.front]!;
    const from = Math.floor(r() * TRADES.length), by = 1 + 2 * Math.floor(r() * 4);
    for (let i = 0; i < wb.n; i++) {
      const q = bayAt(wb.L, wb.n, wb.spec, i), y = p.f0 + 4.45, hw = Math.min(q.w - 0.4, 5) / 2, A = w.at(q.c - hw, 0.152), B = w.at(q.c + hw, 0.152);
      if (lod === 0) wallBox(g, w, q.c - hw, q.c + hw, 0, 0.14, y, y + 0.88, paint("#3a3d42"));
      g.signFace(A[0], A[1], B[0], B[1], y + 0.03, y + 0.85, TRADE_CELL + (from + i * by) % TRADES.length, 0.35, boardFor("trade", from * 3 + i * 5));
    }
  }
  const w = walls();
  if (w) lotWalls(c, p, w);
  const roofed = shedRoof(c, p, rect);
  if (lod !== 0) return;
  if (!roofed) crown(c, p, p.ring, p.top + p.para);
  if (p.look.mass & M.band) {
    // (a deep band of colour along the top of its sheeting, clear of the signs over a workshop's doors)
    const y1 = p.top + p.para - 0.02, y0 = kind === "workshop" ? p.top - 0.1 : Math.max(p.f0 + 4.2, p.top - 1), o = inset(p.ring, -0.03), m = paint(p.look.accent, { layer: Layer.Metal });
    for (let k = 0, n = o.length; k < n; k++) if (p.clear[k]) { const a = o[k]!, e = o[(k + 1) % n]!; g.wall(a[0], a[1], e[0], e[1], y0, y0, y1, y1, m); }
  }
  if (kind !== "coop") relief(c, p);
  if (p.look.plinth && !c.env.mobile) plinth(g, p, p.look.plinth, paint(p.look.shade, { layer: Layer.Split }));
  entrances(c, p, kind !== "warehouse" && kind !== "workshop" && kind !== "hangar");
  const [cx, cz] = centroidOf(p.ring);
  if (kind === "school") c.spots.flags.push({ x: cx + c.ox, y: p.top + p.para, z: cz + c.oz, len: 6 });
  if (kind === "coop") {
    c.spots.flags.push({ x: cx + c.ox, y: p.top + 1.2, z: cz + c.oz, len: 7 });
    if (p.lot) lotCars(c, p.ring, p.lot, c.env.mobile ? 14 : 28, 0.72, b.seed + 77);
  }
  if (kind === "coop" || kind === "baqala") c.spots.sounds.push({ kind: "chatter", x: cx + c.ox, y: p.f0 + 1.5, z: cz + c.oz });
  if (kind === "baqala") { const q = rectAt(rect, 0.4, 0.3); c.put("ac", q[0], p.top, q[1], rectYaw(rect), 1); }
  if (roofed) return;
  if (kind === "warehouse") for (let k = 0; k < 2; k++) { const q = rectAt(rect, r() * 1.4 - 0.7, r() * 1.4 - 0.7); if (inside(q[0], q[1], p.ring)) c.put("ac", q[0], p.top, q[1], rectYaw(rect), 1.6); }
  if (h >= 11 && !low && rect.a > 5 && rect.b > 4) {
    const q = rectAt(rect, 0.3, 0.1);
    g.box(q[0], p.top, q[1], Math.min(6, rect.a), 3, Math.min(5, rect.b), rectYaw(rect), finish(p.look.high, p.seed));
    if (roofPlant(c, p, rect, rng(b.seed * 1103515245 + 5)) < 3) for (const s of onRoof(p, 4, r, p.ring)) c.put("ac", s[0], p.top, s[1], rectYaw(rect), 1.5);
  } else if (kind !== "baqala") roofPlant(c, p, rect, rng(b.seed * 1103515245 + 5));
}

function mosque(c: Ctx, p: Plan): void {
  const ring = p.ring, lot = p.lot, b = p.b;
  const r = rng(b.seed * 2654435761 + 1), C = { body: p.look.high.col, trim: p.look.trim, dome: p.look.accent }, g = c.g, lod = c.lod, way = b.seed % 5;
  const base = p.foot, top = p.top, stone = finish(p.look.high, p.seed);
  const mp = minaretOf(p), mh = mp?.h ?? 0, mx = mp?.x ?? 0, mz = mp?.z ?? 0;
  const walls: WallLook = { h: 1.4, col: C.body, layer: Layer.Render, trim: C.trim, gate: "#2f3a33", pillars: true, way: p.look.yard };
  // the minaret's lamp, at its gallery (measured from the ground, not from the foundations' foot: that's deeper the plainer the tile's drawn)
  if (mp) c.spots.lamps.push([mx + c.ox, base + (c.env.sink ?? 0.15) + mh * 0.75, mz + c.oz]);
  if (lod === 2) {
    // (the skyline: its minaret alone, and the lamps on its gates lit as they are near)
    if (mp) g.cyl(mx, base, mz, 1.1, 0.9, mh, 5, stone);
    if (lot) lotWalls(c, p, walls, false);
    return;
  }
  body(c, p);
  const trim = paint(C.trim, { layer: Layer.Render });
  if (lod === 0) { crown(c, p, ring, top + p.para); if (p.look.plinth) plinth(g, p, p.look.plinth, trim); }
  // the dome on its drum: a half ball, one drawn up to a point, one with a ring of little ones about it; the newest have a lantern of glass, square, the bowl inside it
  const { x: cx, z: cz, R } = domeOf(p), seg = lod === 0 ? 24 : 8, modern = p.look.edge === Edge.Eaves, fine = lod === 0, dome = paint(C.dome, { glow: 0.22, gloss: 0.4 });
  if (modern) {
    const yaw = rectYaw(minRect(ring)), W = R * 2.16;
    g.box(cx, top, cz, W, 1.5, W, yaw, paint(C.body, { layer: Layer.Concrete }), false); g.box(cx, top + 1.5, cz, W - 0.06, R * 0.95, W - 0.06, yaw, paint(C.trim, { layer: Layer.Screen, glow: 0.2 }), false);
    g.box(cx, top + 1.5 + R * 0.95, cz, W + 0.8, 0.35, W + 0.8, yaw, paint(C.body, { layer: Layer.Render }), true);
  } else {
    g.cyl(cx, top, cz, R * 1.04, R * 1.04, 1.4, seg, paint(C.body, { layer: Layer.Render }), false);
    if (fine) g.cyl(cx, top + 1.22, cz, R * 1.1, R * 1.1, 0.2, seg, trim);
    const tall = way === 1 || way === 3 ? 1.18 : 0.92;
    g.dome(cx, top + 1.4, cz, R, tall, seg, fine ? 7 : 3, dome);
    if (fine && tall > 1) g.cyl(cx, top + 1.3 + R * tall, cz, R * 0.16, 0.05, R * 0.3, 8, dome, false);
    if (fine) g.cyl(cx, top + 1.4 + R * tall, cz, 0.06, 0.06, 1.4 + (tall > 1 ? R * 0.2 : 0), 4, paint("#d4af37", { gloss: 0.6 }), false);
    if (fine && way > 2) for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const rc = minRect(ring), q = rectAt(rc, s * Math.max(0, 1 - 2.4 / rc.a), t * Math.max(0, 1 - 2.4 / rc.b));
      if (!inside(q[0], q[1], ring) || distToRing(q[0], q[1], ring) < 1.4 || hyp(q[0] - cx, q[1] - cz) < R * 1.1 + 1.5 || (mp && hyp(q[0] - mx, q[1] - mz) < 3.2)) continue;
      g.cyl(q[0], top, q[1], 1.15, 1.15, 0.6, 10, paint(C.body, { layer: Layer.Render }), false); g.dome(q[0], top + 0.6, q[1], 1.1, tall, 10, 4, dome);
    }
  }
  if (mp) {
    // (it stands on the roof: the hall's under it)
    // (round, square or eight-sided, one gallery or two, a pointed cap, a little dome or a lantern open to the sky)
    const kind = Math.floor(r() * 5), sq = kind === 1 || kind === 4 || modern, seg = sq ? 4 : kind === 2 ? 8 : 12, y = top, H = base + mh * 0.74 - top, wide = sq ? 1.6 : kind === 2 ? 1.35 : 1.2, top2 = base + mh * 0.74;
    g.cyl(mx, y, mz, wide, sq ? wide : wide * 0.88, H, seg, stone, false);
    if (kind === 3 && fine && H > 8) { g.cyl(mx, y + H * 0.55, mz, 1.65, 1.65, 0.5, seg, trim, true); }
    g.cyl(mx, top2, mz, sq ? 1.9 : 1.7, sq ? 1.9 : 1.7, 0.7, sq && kind === 4 ? 4 : sq ? 8 : 12, trim, true);
    if (fine) g.cyl(mx, top2 + 0.7, mz, 1.72, 1.72, 0.18, 12, paint("#3fd07a", { glow: 0.5 }), false);
    if (kind === 4 || modern) { g.cyl(mx, top2 + 0.7, mz, 1.25, 1.25, mh * 0.2, 4, stone, true); if (fine) g.cyl(mx, base + mh * 0.94 + 0.7, mz, 0.08, 0.04, 2.6, 4, paint("#d4af37", { gloss: 0.6 }), false); }
    else {
      g.cyl(mx, top2 + 0.7, mz, 0.95, 0.85, mh * 0.2, 8, stone, false);
      if (kind === 2) { g.cyl(mx, base + mh * 0.94 + 0.7, mz, 1.0, 1.0, 0.3, 8, trim, true); g.dome(mx, base + mh * 0.94 + 1.0, mz, 0.95, 1.2, 8, 3, dome); }
      else g.cyl(mx, base + mh * 0.94 + 0.7, mz, 1.05, 0, kind === 0 ? 3.2 : 2.2, 8, paint(C.dome, { gloss: 0.4 }), false);
    }
    // (solid from the ground, as the hall is; the opened hall's is only what's over its roof)
    if (c.lod === 0) { c.owner = p.enter ? c.at + 1 : 0; c.box(mx, base, mz, 1.3, 1.3, base + mh, 0); c.owner = 0; }
  }
  if (lot) lotWalls(c, p, walls);
  if (lot && lod === 0) lotCars(c, ring, lot, c.env.mobile ? 6 : 12, 0.5, b.seed + 91);
  if (lod === 0) entrances(c, p);
  if (lod === 0 && c.env.trees !== false && lot) {
    const lr = minRect(lot);
    for (let k = 0; k < 3; k++) {
      const q = rectAt(lr, r() * 1.6 - 0.8, r() * 1.6 - 0.8);
      if (inside(q[0], q[1], lot) && !inside(q[0], q[1], ring) && distToRing(q[0], q[1], ring) > 1.5 && distToRing(q[0], q[1], lot) > 1.2) c.put("palm", q[0], c.env.ground(q[0] + c.ox, q[1] + c.oz), q[1], r() * 6, 6 + r() * 3);
    }
  }
}

/** a mosque's minaret: at a corner of its hall, over its roof, how high from the ground (null: no corner has room) */
export function minaretOf(p: Plan): { x: number; z: number; h: number } | null {
  const r = rng(p.b.seed * 2654435761 + 1), rect = minRect(p.ring), corners: [number, number][] = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
  const off = (q: number, s: number) => Math.max(0, 1 - s / Math.max(q, 0.1)), first = Math.floor(r() * 4), h = (rect.a * rect.b > 900 ? 30 : 20) + r() * 8;
  for (let k = 0; k < 4; k++) {
    const [s, t] = corners[(k + first) % 4]!, q = rectAt(rect, s * off(rect.a, 2.2), t * off(rect.b, 2.2));
    if (inside(q[0], q[1], p.ring) && distToRing(q[0], q[1], p.ring) > 1.3) return { x: q[0], z: q[1], h };
  }
  return null;
}

/** a mosque's dome: over the middle of its hall, and how wide */
export function domeOf(p: Plan): { x: number; z: number; R: number } {
  const rect = minRect(p.ring), [x, z] = inside(rect.x, rect.z, p.ring) ? [rect.x, rect.z] : centroidOf(p.ring);
  let room = Infinity;
  for (let k = 0; k < p.ring.length; k++) { const a = p.ring[k]!, n = edgeNormal(p.ring, k); room = Math.min(room, Math.abs((a[0] - x) * n[0] + (a[1] - z) * n[1])); }
  return { x, z, R: Math.max(1.8, Math.min(rect.b * 0.62, rect.a * 0.45, 11, room - 0.6)) };
}

function fuel(c: Ctx, b: RealBuilding, ring: P2[]): void {
  const r = rng(b.seed * 2654435761 + 9), F = pick(r, FUEL), g = c.g, lod = c.lod;
  if (lod === 2) return;
  const base = baseOf(c, ring), rect = minRect(ring), yaw = rectYaw(rect);
  // the canopy over the pumps, and the shop at the back
  const ca = Math.max(2, rect.a * 0.62), cb = Math.max(2, rect.b * 0.55), cp = rectAt(rect, 0, 0.25);
  g.box(cp[0], base + 5.2, cp[1], ca * 2, 0.9, cb * 2, yaw, paint(F.fascia, { glow: 0.3 }));
  if (lod === 0) {
    g.box(cp[0], base + 5.15, cp[1], ca * 2 - 0.2, 0.05, cb * 2 - 0.2, yaw, paint("#fff4d8", { glow: 0.5 }), true, false);
    for (const [s, t] of [[-0.6, 0], [0, 0], [0.6, 0]] as const) {
      const p = rectAt({ ...rect, x: cp[0], z: cp[1], a: ca, b: cb }, s, t);
      g.box(p[0], base, p[1], 0.5, 5.2, 0.5, yaw, paint(F.trim));
      c.box(p[0], base, p[1], 0.25, 0.25, base + 5.2, yaw);
      // (a pump either side of the column on its raised island, a screen on each face)
      g.box(p[0], base - 0.2, p[1], 1.5, 0.36, Math.min(6, cb * 1.6), yaw, paint("#b9b5ab"));
      for (const e of [-1, 1]) {
        const q = rectAt({ ...rect, x: p[0], z: p[1], a: 1, b: 1 }, 0, e * Math.min(1.5, cb * 0.6));
        g.box(q[0], base + 0.16, q[1], 0.6, 1.75, 0.95, yaw, paint(F.trim)); g.box(q[0], base + 1.91, q[1], 0.66, 0.22, 1.0, yaw, paint(F.fascia, { glow: 0.3 })); g.box(q[0], base + 1.2, q[1], 0.64, 0.42, 0.6, yaw, paint("#20262b", { glow: 0.25 }));
      }
    }
  }
  const kp = rectAt(rect, 0, -0.72), kw = Math.min(rect.a * 1.4, 14), kd = Math.min(rect.b * 0.5, 7);
  g.box(kp[0], base, kp[1], kw, 4.2, kd, yaw, paint("#ece8de", { layer: Layer.Panels }));
  if (lod === 0) { const f = rectAt({ ...rect, x: kp[0], z: kp[1], a: 1, b: 1 }, 0, kd / 2); g.box(f[0], base + 0.3, f[1], kw * 0.82, 2.7, 0.12, yaw, paint("#3f5661", { glow: 0.5 })); for (let i = 0; i <= 5; i++) { const q = rectAt({ ...rect, x: f[0], z: f[1], a: 1, b: 1 }, (i / 5 - 0.5) * kw * 0.82, 0); g.box(q[0], base, q[1], 0.12, 3.05, 0.2, yaw, paint("#d9dcdc")); } }
  c.box(kp[0], base, kp[1], kw / 2, kd / 2, base + 4.2, yaw);
  g.box(kp[0], base + 3.4, kp[1], kw + 0.1, 0.8, kd + 0.1, yaw, paint(F.fascia, { glow: 0.35 }), false);
}

function canopy(c: Ctx, b: RealBuilding, ring: P2[]): void {
  if (c.lod === 2) return;
  const r = rng(b.seed + 77), g = c.g, base = baseOf(c, ring), h = 3.6 + r() * 1.4, col = paint(pick(r, ["#e9e9e4", "#c9cdd0", "#b7c4c9", "#e8e0cc"]));
  extrude(g, ring, base + h, base + h + 0.35, col, col, base + h + 0.35);
  if (c.lod === 0) {
    // (frames of posts and a beam every 6 m or so along it, a third row of posts under a wide one)
    const rect = minRect(ring), yaw = rectYaw(rect), n = Math.min(12, Math.max(1, Math.round(rect.a * 1.8 / 6))), rows = rect.b > 7 ? [-0.85, 0, 0.85] : [-0.85, 0.85], steel = paint("#d9d9d4");
    for (let i = 0; i <= n; i++) {
      const s = -0.9 + 1.8 * i / n, at = rows.map(t => rectAt(rect, s, t));
      if (at.every(p => inside(p[0], p[1], ring))) { const m = rectAt(rect, s, 0); g.box(m[0], base + h - 0.28, m[1], 0.14, 0.28, rect.b * 1.9, yaw, steel, true, false); }
      for (const p of at) {
        if (!inside(p[0], p[1], ring)) continue;
        g.box(p[0], base - 0.2, p[1], 0.18, h + 0.2, 0.18, yaw, steel, false);
        c.box(p[0], base, p[1], 0.11, 0.11, base + h, yaw);
      }
    }
  }
}

function tank(c: Ctx, b: RealBuilding, ring: P2[]): void {
  const g = c.g, base = baseOf(c, ring), h = buildingHeight(b), [cx, cz] = centroidOf(ring), R = Math.sqrt(ringArea(ring) / Math.PI);
  if (c.lod === 2 && h < 15) return;
  const col = paint(b.seed % 2 ? "#e9e9e4" : "#cfd3d6", { gloss: 0.3 });
  g.cyl(cx, base, cz, R, R, h, c.lod === 0 ? 16 : 8, col, true);
  if (c.lod === 0) c.box(cx, base, cz, R * 0.85, R * 0.85, base + h, 0);
}

function greenhouse(c: Ctx, ring: P2[]): void {
  if (c.lod === 2) return;
  const rect = minRect(ring), base = baseOf(c, ring);
  c.g.tunnel(rect.x, base, rect.z, rect.a * 2, Math.min(rect.b, 4), rectYaw(rect), c.lod === 0 ? 6 : 3, paint("#e6ebe4", { gloss: 0.35 }));
  if (c.lod === 0) c.box(rect.x, base, rect.z, rect.a, rect.b, base + Math.min(rect.b, 4), rectYaw(rect));
}

function park(c: Ctx, b: RealBuilding, lot: P2[]): void {
  const r = rng(b.seed + 21), g = c.g, lod = c.lod;
  const walls: WallLook = { h: 0.9, col: "#e9e3d3", layer: Layer.Render, trim: "#3f8a63", gate: null, pillars: false };
  if (lod === 2) { lotWalls(c, { lot, ring: [], gate: b.gate }, walls, false); return; }
  const gy = lot.map(([x, z]) => c.env.ground(x + c.ox, z + c.oz)), base = Math.max(...gy) + 0.06;
  const grass = inset(lot, 0.4);
  g.flat(grass, triangulate(grass), base, paint("#7d8f55"));
  // (on a slope, its kerb down to the ground all round: a raised bed, not a lawn hanging in the air)
  const lo = lowestUnder(c, grass);
  if (base - lo > 0.12) extrude(g, grass, lo - 0.3, base, paint("#cfc6b2"), null);
  lotWalls(c, { lot, ring: [], gate: b.gate }, walls);
  if (lod === 0) {
    const rect = minRect(lot), yaw = rectYaw(rect);
    // a shade over a bench in the middle, palms round it
    g.box(rect.x, base + 2.6, rect.z, 4, 0.15, 3, yaw, paint("#d8c8a8"));
    for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { const p = rectAt({ ...rect, a: 1.8, b: 1.3 }, s, t); g.box(p[0], base, p[1], 0.14, 2.6, 0.14, yaw, paint("#8a6f4d"), false); }
    if (c.env.trees !== false) for (let k = 0; k < 6; k++) {
      const p = rectAt(rect, (k % 3 - 1) * 0.66 + (r() - 0.5) * 0.1, (k < 3 ? -0.62 : 0.62));
      if (inside(p[0], p[1], lot)) c.put("palm", p[0], base, p[1], r() * 6, 5 + r() * 3);
    }
  }
}

function farm(c: Ctx, b: RealBuilding, p: Plan | null, lot0: P2[] | null, others: P2[][]): void {
  const r = rng(b.seed + 31), lod = c.lod, ring = p?.ring ?? [], lot = p?.lot ?? lot0;
  const walls: WallLook = { h: 2.2, col: p?.look.wall ?? "#cfc2a6", layer: Layer.Render, trim: "#bfb294", gate: "#3c4045", pillars: false };
  if (lod === 2) { if (lot) lotWalls(c, p ?? { lot, ring, gate: b.gate }, walls, false); return; }
  if (p) {
    body(c, p);
    if (lod === 0) { houseFront(c, p, r); for (const q of onRoof(p, 1, r)) c.put("tank", q[0], p.top, q[1], 0, 1.3); }
  }
  if (!lot) return;
  lotWalls(c, p ?? { lot, ring, gate: b.gate }, walls);
  // the palms in rows
  if (lod === 0 && (b.flags & 64) && c.env.trees !== false) {
    const lr = minRect(lot), step = 8.5;
    // (only the greenhouses in this lot)
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of lot) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    others = others.filter(o => o.some(([x, z]) => x >= x0 && x <= x1 && z >= z0 && z <= z1));
    const nu = Math.floor((lr.a * 2 - 6) / step), nv = Math.floor((lr.b * 2 - 6) / step);
    let n = 0;
    for (let i = 0; i <= nu && n < 140; i++) for (let j = 0; j <= nv && n < 140; j++) {
      const p = rectAt(lr, nu ? -1 + (3 + i * step) / lr.a : 0, nv ? -1 + (3 + j * step) / lr.b : 0);
      if (!inside(p[0], p[1], lot) || distToRing(p[0], p[1], lot) < 2) continue;
      if (ring.length && (inside(p[0], p[1], ring) || distToRing(p[0], p[1], ring) < 3)) continue;
      if (others.some(o => inside(p[0], p[1], o) || distToRing(p[0], p[1], o) < 2.5)) continue;
      c.put("palm", p[0], c.env.ground(p[0] + c.ox, p[1] + c.oz), p[1], r() * 6, 4.5 + r() * 4);
      n++;
    }
  }
}

// ---- the tile ------------------------------------------------------------------------------------------------

/**
 * A tile's buildings drawn into plain arrays (no three.js objects: a worker can run this, and the
 * meshes are made from them where they're drawn: finish.ts). The street tile (or just its i, j) says
 * where; its roads, which way the shops face.
 */
export function drawArrays(tile: Pick<RealTile, "i" | "j"> & Partial<RealTile>, bt: BuildingTile, env: BlockEnv, lod: 0 | 1 | 2, roads?: PackedRoad[]): BlockArrays {
  const ox = tile.i * TILE, oz = tile.j * TILE, c = new Ctx(ox, oz, env, lod, tile);
  const all = planTile(tile, bt, env, Object.assign((x: number, z: number) => c.roadDir(x, z), { gap: (x: number, z: number) => c.roadGap(x, z) }));
  // (the farms' greenhouses: the palms keep clear of them)
  const greenhouses = all.filter(l => l.b.kind === "greenhouse").map(l => l.ring), local: { b: RealBuilding; ring: P2[]; lot: P2[] | null }[] = all;
  c.inYards = all.filter(l => l.b.kind === "diwaniya").map(l => l.ring);
  // (the diwaniyas' own ways in from the street, through the walls of the houses they belong to)
  for (const { plan: p } of all) if (p?.host && p.enter) { const d = outerDoors(p)[0]; if (d && yardAt(p, d) < 9) c.guests.push({ x: d.x, z: d.z, nx: d.nx, nz: d.nz, lot: p.host }); }
  const spans: Span[] = [], spanOf: number[] = [];
  for (let k = 0; k < all.length; k++) {
    const { b, ring, lot, plan: p } = all[k]!;
    if (ring.length < 3 && b.kind !== "park") continue;
    c.at = k;
    const at = ring.length >= 3 ? ring : lot, [x, z] = at ? centroidOf(at) : [0, 0], span: Span = { i0: c.g.ni, i1: 0, v0: c.g.nv, v1: 0, x, z };
    switch (b.kind) {
      case "villa": case "diwaniya": if (b.flags & FLAG.EMPTY) ruin(c, p!, paint, (r, y0, y1) => solidOf(c, r, y0, y1), ROOF_DROP); else villa(c, p!); break;
      case "apartment": flats(c, p!); break;
      case "mosque": mosque(c, p!); break;
      case "fuel": fuel(c, b, ring); break;
      case "canopy": canopy(c, b, ring); break;
      case "tank": tank(c, b, ring); break;
      case "greenhouse": greenhouse(c, ring); break;
      case "park": if (lot) park(c, b, lot); break;
      case "farm": farm(c, b, p, lot, greenhouses); break;
      case "yard": break;
      default: block(c, p!); break;
    }
    span.i1 = c.g.ni; span.v1 = c.g.nv;
    spanOf[k] = spans.length;
    spans.push(span);
    // (who's about: at the shops, the co-op, the mosque, the park)
    if (lod === 0 && LIFE_KINDS.has(b.kind) && !(b.flags & FLAG.EMPTY)) {
      const base = p ? p.f0 - 0.1 : lot ? env.ground(centroidOf(lot)[0] + ox, centroidOf(lot)[1] + oz) + 0.06 : 0;
      hangoutsAt(c, b, ring, lot, ring.length >= 3 ? p?.fwd ?? streetSide(c, b, ring, lot) : null, base, p?.enter ? outerDoors(p).map(d => ({ x: d.x, z: d.z, nx: d.nx, nz: d.nz, kind: d.kind, sells: d.shop >= 0 ? p.shops[d.shop]!.type : null })) : [], !p || (p.kind !== "villa" && p.kind !== "diwaniya") || !!gatesOf(p));
    }
  }
  // (the cars before the houses' walls, on what's laid there for them)
  if (lod === 0 && roads) {
    const kerbs = new Kerbs(roads, ox, oz, env.mobile);
    for (const [x, z] of kerbs.lamps) c.stood.add(x, z, 0.15, 0.15, 0);
    for (const [x, z] of kerbs.signs) c.stood.add(x, z, 0.2, 0.2, 0);
    // (what's solid already: walls, steps, shades' posts; not what's over a car's roof)
    for (let q = 0; q < c.boxes.length; q += 7) { const B = c.boxes; if (B[q + 1]! - B[q + 4]! < env.ground(B[q]!, B[q + 2]!) + 1.9) c.stood.add(B[q]! - ox, B[q + 2]! - oz, B[q + 3]!, B[q + 5]!, B[q + 6]!); }
    for (const { b, plan: p } of all) {
      if (b.kind !== "villa" || !p) continue;
      const i0 = c.g.ni, w0 = c.g.nv, [x, z] = centroidOf(p.ring);
      front(c, p, kerbs);
      if (c.g.ni > i0) spans.push({ i0, i1: c.g.ni, v0: w0, v1: c.g.nv, x, z });
    }
  }
  // (and the cars along the kerbs, last: clear of everything else)
  // (nobody parks in a street of empty houses)
  const homes = all.filter(l => l.b.kind === "villa"), left = homes.filter(l => l.b.flags & FLAG.EMPTY).length;
  if (lod === 0 && roads && left * 2 <= homes.length) {
    // (the way out of every door and gate)
    for (let q = 0; q < c.doors.length; q += DOOR.SIZE) {
      const D = c.doors, kind = D[q + DOOR.kind]!, deep = kind >= 0 ? 0.75 : 0.45, nx = D[q + DOOR.nx]!, nz = D[q + DOOR.nz]!;
      if (kind > -2) c.stood.keep(D[q + DOOR.x]! + nx * deep - ox, D[q + DOOR.z]! + nz * deep - oz, D[q + DOOR.w]! / 2 + 0.2, deep, Math.atan2(nx, nz));
    }
    // (whose guests they are, before a house that keeps a diwaniya, or has the room for it in its yard)
    const nights = new Map<unknown, number>();
    for (const { b, plan: p } of all) { const k = p && keeperOf(keepsOf(p)); if (k) { nights.set(b, k.nights); const h = p.host && all.find(l => l.lot === p.host); if (h) nights.set(h.b, k.nights); } }
    kerbCars(c, local, roads, tile.i * 7919 + tile.j * 104729, b => nights.get(b) ?? 0);
  }
  if (lod === 0) prunePeople(c, local);
  const mesh = c.g.arrays();
  if (mesh) {
    // (filed by where they stand, and what's hidden when a building's opened looked for where it is now)
    const { parts, starts } = fileParts(mesh.idx, mesh.pos, spans);
    mesh.parts = parts;
    for (let h = 0; h < c.homes.length; h += HOME.SIZE) {
      const k = spanOf[c.homes[h + HOME.index]!]!, by = starts[k]! - spans[k]!.i0;
      c.homes[h + HOME.first]! += by;
      if (c.homes[h + HOME.gateCount]) c.homes[h + HOME.gateFirst]! += by;
    }
  }
  return {
    i: tile.i, j: tile.j, lod, mesh, triangles: c.g.triangles,
    inst: Object.fromEntries(INST_KINDS.filter(k => lod === 0 && c.inst[k].length).map(k => [k, new Float32Array(c.inst[k])])) as Partial<Record<InstKind, Float32Array>>,
    boxes: new Float32Array(c.boxes), tris: new Float32Array(c.tris), pads: new Float32Array(c.pads), boxOf: new Uint16Array(c.boxOf), triOf: new Uint16Array(c.triOf),
    homes: new Float32Array(c.homes), doors: new Float32Array(c.doors), spots: c.spots, covers: new Float32Array(c.covers),
  };
}

/** a tile's building, in the tile's own coordinates, and its plan (null: a park, a tank, a canopy…) */
export interface Local { b: RealBuilding; ring: P2[]; lot: P2[] | null; plan: Plan | null }

const PLANLESS = new Set<string>(["park", "yard", "greenhouse", "canopy", "tank", "fuel"]);

/** the way to the nearest road from a point (world), or null; and how far its edge is, m */
export type RoadFinder = ((x: number, z: number) => P2 | null) & { gap(x: number, z: number): number };

/** every building of a tile with its plan (`only`: that one's alone, the rest without) */
export function planTile(tile: Pick<RealTile, "i" | "j">, bt: BuildingTile, env: BlockEnv, road: RoadFinder, only = -1): Local[] {
  const ox = tile.i * TILE, oz = tile.j * TILE;
  const out: Local[] = bt.buildings.map(b0 => {
    let b = b0;
    const ring = b.ring.map(([x, z]) => [x - ox, z - oz] as P2), lot = b.lot ? b.lot.map(([x, z]) => [x - ox, z - oz] as P2) : null;
    if (ring.length >= 3 && shoelace(ring) > 0) ring.reverse();
    if (lot && shoelace(lot) > 0) {
      // (the files' rings are all anticlockwise; a lot that isn't is turned, its gate with it)
      lot.reverse();
      if (b.gate >= 0) b = { ...b, gate: (lot.length - 1 - b.gate + lot.length) % lot.length };
    }
    return { b, ring, lot, plan: null };
  });
  // (the street walls moved in for the cars before them)
  const yards = out.filter(l => l.b.kind === "diwaniya" && l.ring.length >= 3).map(l => l.ring);
  for (const l of out) l.lot = setBack(l.b, l.ring, l.lot, (x, z) => road.gap(x + ox, z + oz), yards) ?? l.lot;
  // whose ground a point is on (which side of a building is open to walk up to)
  const CELL = 24, cells = new Map<number, P2[][]>();
  for (const l of out) {
    if (l.ring.length < 3 || l.b.kind === "canopy" || l.b.kind === "yard") continue;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of l.ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let a = Math.floor(x0 / CELL); a <= Math.floor(x1 / CELL); a++) for (let b = Math.floor(z0 / CELL); b <= Math.floor(z1 / CELL); b++) {
      const k = a * 100003 + b;
      (cells.get(k) ?? cells.set(k, []).get(k)!).push(l.ring);
    }
  }
  const penv = {
    ground: (x: number, z: number) => env.ground(x + ox, z + oz), sink: env.sink ?? 0.15, mobile: env.mobile, road: (x: number, z: number) => road(x + ox, z + oz), gap: (x: number, z: number) => road.gap(x + ox, z + oz),
    taken: (x: number, z: number, own: P2[]) => (cells.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL)) ?? []).some(r => r !== own && inside(x, z, r)),
  };
  // (a diwaniya in a house's yard: whose)
  const hostOf = (l: Local): P2[] | null => { if (l.lot || l.b.kind !== "diwaniya") return null; const [x, z] = centroidOf(l.ring); return out.find(o => o !== l && o.lot && inside(x, z, o.lot))?.lot ?? null; };
  const cast = castTile(bt.buildings);
  out.forEach((l, k) => { if (l.ring.length >= 3 && !PLANLESS.has(l.b.kind) && (only < 0 || only === k)) l.plan = planOf(l.b, l.ring, l.lot, penv, hostOf(l), cast[k]); });
  for (const { plan: p } of out) {
    if (!p?.host) continue;
    const house = out.find(o => o.lot === p.host)?.plan, d = p.enter ? outerDoors(p)[0] : null;
    if (house && house.gate >= 0) {
      const a = p.host[house.gate]!, b = p.host[(house.gate + 1) % p.host.length]!, L = hyp(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L] as const, w = edgeNormal(p.host, house.gate);
      for (let k = 0; k < p.ring.length; k++) for (const m of [0, 0.5]) {
        const q = p.ring[k]!, r = p.ring[(k + 1) % p.ring.length]!, x = q[0] + (r[0] - q[0]) * m - a[0], z = q[1] + (r[1] - q[1]) * m - a[1], t = (x * u[0] + z * u[1]) / L;
        if (Math.abs(x * w[0] + z * w[1]) < 3.4 && t > 0 && t < 1) house.built = house.built ? [Math.min(house.built[0], t), Math.max(house.built[1], t)] : [t, t];
      }
    }
    if (!house || house.gate < 0 || !d) continue;
    const a = p.host[house.gate]!, b = p.host[(house.gate + 1) % p.host.length]!, ex = b[0] - a[0], ez = b[1] - a[1], den = d.nx * ez - d.nz * ex, t = ((a[0] - d.x) * d.nz - (a[1] - d.z) * d.nx) / (den || 1);
    if (Math.abs(den) > hyp(ex, ez) * 0.5 && ((a[0] - d.x) * ez - (a[1] - d.z) * ex) / den > -0.4 && t > 0 && t < 1) house.guest = t;
  }
  return out;
}

/** which way the nearest road is, for a tile's buildings (`road` of planTile), from its roads */
export function roadFinder(tile: Pick<RealTile, "i" | "j"> & Partial<RealTile>): RoadFinder {
  const c = new Ctx(0, 0, { ground: () => 0, mobile: false }, 1, tile);
  return Object.assign((x: number, z: number) => c.roadDir(x, z), { gap: (x: number, z: number) => c.roadGap(x, z) });
}

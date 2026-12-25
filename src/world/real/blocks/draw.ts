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
import { gateDoor, hangoutsAt, kerbCars, lotCars, park as parkCar, prunePeople, Stood, type CarPlace } from "./life";
import { centroidOf, Geo, type Facade, type GeoArrays, inset, inside, minRect, rectAt, rectYaw, rgb, ringArea, rng, shoelace, triangulate, type P2, type Paint, type Rect } from "./mesh";
import { balconies, edgeLength, edgeNormal, floorY, frameYaw, fromFrame, fullLevels, gatesOf, outerDoors, planOf, POST, POST_OUT, yardAt, type OuterDoor, type Plan } from "./plan";
import { type Finish, MOSQUES } from "./look";
import { front, Kerbs, setBack, sit } from "./parking";
import { fileParts, type Span } from "./parts";
import { bayAt, DOOR_NAMES, hasBalcony, NO_DOOR, openingsOf, SPEC, SPECS, type WallBays } from "./specs";
import { BADGE_CELL, NAME_CELL, NAMES, SHOP_TYPES, TRADE_CELL, TRADES } from "./signs";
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
}

/**
 * A building you can go into, in `BlockArrays.homes`: its place in the tile, its kind (KINDS), its middle
 * (world x, z) and how far its corners are, its ground floor's level, its storeys, and the piece of the
 * joined mesh's index that's its own walls and roof, and its gates' (first, count): what's hidden while
 * the opened building stands there instead.
 */
export const HOME = { index: 0, kind: 1, x: 2, z: 3, r: 4, y: 5, levels: 6, first: 7, count: 8, gateFirst: 9, gateCount: 10, SIZE: 11 } as const;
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
  /** the building being drawn (its place in the tile), and whose the next solids are (1 + its place; 0: nobody's) */
  at = 0;
  owner = 0;
  /** what else stands in houses' yards (diwaniyas) */
  inYards: P2[][] = [];
  /** the diwaniyas' doors that look at the wall of the lot they're in */
  /** what stands about, and where nobody parks: before those ways in, on the houses' ramps */
  readonly stood = new Stood();
  /** the houses' parking strips and ramps, as what wheels and feet stand on (world, 9 numbers a triangle) */
  readonly pads: number[] = [];
  readonly guests: { x: number; z: number; nx: number; nz: number; lot: P2[] }[] = [];
  readonly spots: BlockSpots = { trees: [], props: [], lamps: [], flags: [], sounds: [], cars: [], people: [] };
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

  /** a building you can go into: written down with its doors, and what's hidden when it's opened */
  open(p: Plan, first: number, count: number): void {
    const [cx, cz] = centroidOf(p.ring), row = this.homes.length / HOME.SIZE;
    let r = 0;
    for (const [x, z] of p.ring) r = Math.max(r, hyp(x - cx, z - cz));
    this.homes.push(this.at, KINDS.indexOf(p.kind), cx + this.ox, cz + this.oz, r, p.f0, p.levels, first, count, 0, 0);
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

interface WallLook { h: number; col: string; layer: Layer; trim: string; gate: string | null; pillars: boolean }

/**
 * A lot's walls (following the ground), its gates on the gate edge; edges that run along the building are left out.
 * The lamps on the gates' pillars and over a diwaniya's way in are lit however plainly the tile's drawn, the same
 * ones in the same places: `draw` false (a tile further off, its walls not drawn) leaves the lamps alone.
 */
function lotWalls(c: Ctx, p: { lot: P2[] | null; ring: P2[]; gate: number; plan?: Plan } | Plan, look: WallLook, draw = true): void {
  const lot = p.lot!, ring = p.ring, plan = "look" in p ? p : null, G = plan && look.gate ? gatesOf(plan) : null;
  // (how it's dressed goes by the building's number)
  const own = (plan?.b.seed ?? Math.round(Math.abs(lot[0]![0] * 7 + lot[0]![1] * 13))) % 35;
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
        g.lotWall(p0[0], p0[2], p1[0], p1[2], p0[1] - 0.3, p1[1] - 0.3, p0[1] + look.h, p1[1] + look.h, wp);
        if (c.lod === 0 && k === p.gate) {
          // the coping along its top (the street wall's)
          const ux = (p1[0] - p0[0]), uz = (p1[2] - p0[2]), Lp = hyp(ux, uz) || 1, nx = -uz / Lp * 0.16, nz = ux / Lp * 0.16;
          const y0 = p0[1] + look.h + 0.02, y1 = p1[1] + look.h + 0.02;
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

/** a band standing out from a wall all along an outline: its front, top and underside (a cornice, a plinth) */
function band(g: Geo, r: P2[], y0: number, y1: number, out: number, p: Paint, under = true): void {
  const q = inset(r, -out);
  for (let k = 0, n = r.length; k < n; k++) {
    const a = r[k]!, b = r[(k + 1) % n]!, c = q[(k + 1) % n]!, d = q[k]!;
    g.wall(d[0], d[1], c[0], c[1], y0, y0, y1, y1, p);
    g.quad([d[0], y1, d[1]], [c[0], y1, c[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], [0, 1, 0], p);
    if (under) g.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [c[0], y0, c[1]], [d[0], y0, d[1]], [0, -1, 0], p);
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
  const front = p.look.balcony === 1 ? SPEC.railGlass : p.look.balcony === 2 ? SPEC.railBars : !home && p.seed % 5 < 2 ? SPEC.railBlocks : 0, guard = paint(front && front !== SPEC.railBlocks ? p.look.trim : p.look.high.col, { layer: p.look.high.layer, seed: p.seed });
  const glazed = home || phone ? 0 : p.seed % 3 === 0 ? 0.34 : 0.07, top = fullLevels(p) - 1;
  let last = -1, w = onWall(p.ring, 0);
  for (const b of balconies(p)) {
    if (b.edge !== last) { w = onWall(p.ring, b.edge); last = b.edge; }
    const D = b.depth, y = b.y, h = y + 1.02, A = w.at(b.u0, 0), B = w.at(b.u0, D), C = w.at(b.u1, D), E = w.at(b.u1, 0);
    // (the parapet and the slab's edge are one face; its floor's drawn where you could see it from the street or a house across it)
    // (a phone's: no ends to them high up)
    const y0 = y - 0.2, ends = !phone || y - p.f0 < 13, side = (P: P2, Q: P2, lo: number, hi: number, spec: number, pt: Paint): void => { if (spec) g.panel(P[0], P[1], Q[0], Q[1], lo, hi, spec, pt, 0.2); else g.wall(P[0], P[1], Q[0], Q[1], lo, lo, hi, hi, pt); };
    if (ends) { side(A, B, y0, h, front, guard); side(C, E, y0, h, front, guard); }
    side(B, C, y0, h, front, guard);
    g.quad([A[0], y0, A[1]], [E[0], y0, E[1]], [C[0], y0, C[1]], [B[0], y0, B[1]], [0, -1, 0], slab);
    // (the lowest ones: over the pavement, and the door)
    if (b.storey === 1) overhead(c, w, b.u0, b.u1, D, y0);
    if (glazed && ((p.seed + 1) * 0.6180339 + b.storey * 0.7548776 + b.bay * 0.5698402) % 1 < glazed) {
      const t = y + p.sh - 0.2;
      side(A, B, h, t, SPEC.glazed, solid); side(C, E, h, t, SPEC.glazed, solid); side(B, C, h, t, SPEC.glazed, solid);
      if (b.storey === top) g.quad([A[0], t, A[1]], [B[0], t, B[1]], [C[0], t, C[1]], [E[0], t, E[1]], [0, 1, 0], slab);
    } else if (y - p.f0 < (phone ? 4.5 : 9) || (!phone && front && front !== SPEC.railBlocks)) g.quad([A[0], y, A[1]], [B[0], y, B[1]], [C[0], y, C[1]], [E[0], y, E[1]], [0, 1, 0], slab);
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

/** a house's front: its cornice and plinth, its way in, a frame round the middle windows upstairs */
function houseFront(c: Ctx, p: Plan, r: () => number): void {
  const g = c.g, P = p.look, trim = paint(P.trim, { layer: Layer.Render });
  if (P.cornice && c.env.mobile) band(g, p.ring, p.top + p.para - 0.34, p.top + p.para + 0.05, P.cornice, trim);
  else if (P.cornice) { band(g, p.ring, p.top + p.para - 0.34, p.top + p.para - 0.06, P.cornice, trim); band(g, p.ring, p.top + p.para - 0.06, p.top + p.para + 0.05, P.cornice + 0.07, trim); }
  const d = outerDoors(p)[0];
  if (!d) return;
  const w = onWall(p.ring, d.edge), wb = p.low[d.edge]!, u = bayAt(wb.L, wb.n, wb.spec, d.bay).c, yard = yardAt(p, d), bal = balconies(p).length > 0, floor = p.f0;
  const { wide, deep } = porchOf(p, d);
  if (P.portal === 1 && deep > 0.9) {
    // columns carrying an entablature
    const hw = wide / 2 - 0.25, top = floor + (bal ? p.gh - 0.24 : 3.0), stone = paint(P.trim, { layer: Layer.Stucco });
    for (const s of [-1, 1]) {
      const q = w.at(u + s * hw, deep - 0.28);
      g.cyl(q[0], floor + 0.3, q[1], 0.17, 0.145, top - floor - 0.62, c.env.mobile ? 6 : 10, stone, false);
      const foot = footing(c, q[0], q[1], 0.25);
      g.box(q[0], foot, q[1], 0.46, floor + 0.32 - foot, 0.46, w.yaw, stone);
      g.box(q[0], top - 0.34, q[1], 0.44, 0.16, 0.44, w.yaw, stone, true);
      c.box(q[0], foot, q[1], 0.2, 0.2, top, w.yaw);
    }
    if (!bal) { wallBox(g, w, u - wide / 2, u + wide / 2, 0, deep, top - 0.2, top + 0.28, stone); wallBox(g, w, u - wide / 2 - 0.1, u + wide / 2 + 0.1, 0, deep + 0.1, top + 0.28, top + 0.4, stone); overhead(c, w, u - wide / 2, u + wide / 2, deep, top - 0.2); }
  } else if (P.portal === 2 && deep > 0.5) {
    // a tall frame standing out round the door and what's over it
    const o = Math.min(deep, 0.9), hw = wide / 2, top = bal ? floor + Math.min(p.gh - 0.54, 3.1) : p.levels < 2 ? floor + Math.min(p.gh - 0.24, 3.1) : p.top - 0.3, m = paint(P.accent, { layer: r() < 0.5 ? Layer.Planks : Layer.Panels });
    for (const s of [-1, 1]) { const q = w.at(u + s * hw, o / 2), foot = footing(c, q[0], q[1], 0.5); wallBox(g, w, u + s * hw - 0.14, u + s * hw + 0.14, 0, o, foot, top, m); c.box(q[0], foot, q[1], 0.14, o / 2, Math.min(top, floor + 3), w.yaw); }
    wallBox(g, w, u - hw - 0.14, u + hw + 0.14, 0, o, top, top + 0.28, m);
    overhead(c, w, u - hw - 0.14, u + hw + 0.14, o, top);
  } else if (P.portal === 3 && deep > 0.9 && !bal) {
    // a porch on square piers
    const hw = wide / 2 - 0.2, top = floor + 2.95, m = finish(P.low, p.seed);
    for (const s of [-1, 1]) { const q = w.at(u + s * hw, deep - 0.2), foot = footing(c, q[0], q[1], 0.25); g.box(q[0], foot, q[1], 0.4, top - foot, 0.4, w.yaw, m, false); c.box(q[0], foot, q[1], 0.2, 0.2, top, w.yaw); }
    wallBox(g, w, u - wide / 2, u + wide / 2, 0, deep, top, top + 0.45, m);
    overhead(c, w, u - wide / 2, u + wide / 2, deep, top);
  } else if (!bal) { const out = Math.min(1.1, Math.max(0.5, deep)); wallBox(g, w, u - 1.15, u + 1.15, 0, out, floor + 2.75, floor + 2.9, paint(P.trim, { layer: Layer.Render })); overhead(c, w, u - 1.15, u + 1.15, out, floor + 2.75); }
  steps(c, p, d, p.host ? GUEST - 0.36 : Math.min(wide + 0.5, 3.2));
  // a frame round the middle bays upstairs
  if (P.frame && fullLevels(p) > 1 && wb.n >= 2) {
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

/** what makes a house more than a box: a slab of stone past the parapet, an eyebrow over the ground floor, fins; pilasters, a string course, hoods over the windows */
function massing(c: Ctx, p: Plan, r: () => number): void {
  const g = c.g, P = p.look, modern = !P.cornice, k = p.front, w = onWall(p.ring, k), up = p.high[k]!, high = p.top + p.para, two = fullLevels(p) > 1;
  const d = outerDoors(p)[0], du = d ? bayAt(p.low[k]!.L, p.low[k]!.n, p.low[k]!.spec, d.bay).c : -99, free = piers(p, k), yard = d ? yardAt(p, d) : 3;
  if (yard < 0.7) return;
  const grounded = (u0: number, u1: number, o: number, top: number, m: Paint): void => { const q = w.at((u0 + u1) / 2, o / 2), foot = footing(c, q[0], q[1], Math.max(u1 - u0, o) / 2); wallBox(g, w, u0, u1, 0, o, foot, top, m, false); c.box(q[0], foot, q[1], (u1 - u0) / 2, o / 2, Math.min(top, p.f0 + 3), w.yaw); };
  if (modern) {
    const clear = free.filter(([a, b]) => b - a > 0.7 && (b < du - 1.4 || a > du + 1.4)).sort((a, b) => Math.abs((a[0] + a[1]) / 2 - du) - Math.abs((b[0] + b[1]) / 2 - du));
    const stone = paint(r() < 0.5 ? P.accent : P.shade, { layer: pick(r, [Layer.Split, Layer.Panels, Layer.Planks]) }), a = clear[0];
    if (a && r() < 0.7) {
      // a slab of another stone, past the parapet, by the way in
      const m = (a[0] + a[1]) / 2, hw = Math.min(0.75, (a[1] - a[0]) / 2 - 0.12);
      grounded(m - hw, m + hw, 0.34, high + 0.55, stone);
    }
    if (two && !P.frame && r() < 0.6) wallBox(g, w, 0, w.L, 0, Math.min(0.55, yard - 0.3), floorY(p, 1) - 0.3, floorY(p, 1) - 0.08, paint(P.trim, { layer: Layer.Render }));
    const b = clear.find(q => q !== a && q[1] - q[0] > 1.0);
    if (b && two && !c.env.mobile && r() < 0.6) {
      // upright fins between two windows
      const n = Math.min(6, Math.floor((b[1] - b[0] - 0.2) / 0.24)), m = (b[0] + b[1]) / 2, fin = paint(P.accent, { layer: Layer.Planks }), y0 = floorY(p, 1) + 0.1, y1 = p.top - 0.15;
      for (let i = 0; i < n; i++) wallBox(g, w, m + (i - (n - 1) / 2) * 0.24 - 0.035, m + (i - (n - 1) / 2) * 0.24 + 0.035, 0, 0.17, y0, y1, fin, false);
    }
    return;
  }
  const trim = paint(P.trim, { layer: Layer.Stucco }), kind = r();
  if (two && kind > 0.2) band(g, p.ring, floorY(p, 1) - 0.34, floorY(p, 1) - 0.12, 0.09, trim, false);
  if (c.env.mobile) return;
  if (kind < 0.45) {
    // pilasters at the ends and between the windows, up to the cornice
    for (const [a, b] of free) {
      if (b - a < 0.5 || (b > du - 1.0 && a < du + 1.0)) continue;
      const u = a < 0.05 ? 0.2 : b > w.L - 0.05 ? w.L - 0.2 : (a + b) / 2, hw = 0.2;
      grounded(u - hw, u + hw, 0.12, high - 0.34, trim);
      wallBox(g, w, u - hw - 0.06, u + hw + 0.06, 0, 0.18, high - 0.56, high - 0.36, trim);
    }
  }
  if (kind > 0.45 && two && !SPECS[up.spec]!.arch) {
    // a hood over each window upstairs, a sill under it
    for (const o of openingsOf(up, 1, p.sh)) {
      const y = floorY(p, 1);
      wallBox(g, w, o.u0 - 0.2, o.u1 + 0.2, 0, 0.2, y + o.y1 + 0.13, y + o.y1 + 0.25, trim);
      if (!o.balcony) wallBox(g, w, o.u0 - 0.14, o.u1 + 0.14, 0, 0.14, y + o.y0 - 0.2, y + o.y0 - 0.1, trim, false);
    }
  }
}

/** a plinth along the walls, broken at the doors (its windows start over it) */
function plinth(g: Geo, p: Plan, h: number, pt: Paint): void {
  for (let k = 0; k < p.ring.length; k++) {
    const w = onWall(p.ring, k), wb = p.low[k]!, cut: [number, number][] = [];
    const H = Math.min(h, SPECS[wb.spec]!.sill - 0.08);
    if (H < 0.15) continue;
    if (wb.door !== NO_DOOR) { const b = bayAt(wb.L, wb.n, wb.spec, wb.door); cut.push([b.c - 1.15, b.c + 1.15]); }
    let u = 0;
    for (const [a, b] of [...cut, [w.L, w.L] as [number, number]]) { if (a - u > 0.1) wallBox(g, w, u, a, 0, 0.06, p.foot, p.f0 + H, pt, false); u = b; }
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
  const r = rng(p.b.seed * 2654435761 + 7), P = p.look, g = c.g, trim = paint(P.trim, { layer: Layer.Render });
  body(c, p);
  if (c.lod === 1) return;
  coping(g, p.ring, p.top + p.para + (P.cornice ? 0.05 : 0), trim, 0.26);
  if (p.ann) coping(g, p.ann.ring, p.ann.top + p.para, trim, 0.22);
  houseFront(c, p, r);
  massing(c, p, rng(p.b.seed * 1540483477 + 13));
  drawBalconies(c, p);
  // tanks, dishes and condensers on the roof (the lower one, clear of the top storey)
  const yaw = rectYaw(minRect(p.ring)), y = p.top;
  const spots = onRoof(p, 5, r);
  const nt = 1 + (r() < 0.5 ? 1 : 0);
  spots.forEach((q, k) => { if (k < nt) c.put("tank", q[0], y, q[1], 0, 1); else if (k < nt + 2) c.put("ac", q[0], y, q[1], yaw, 1); else c.put("dish", q[0], y, q[1], yaw + r() * 2 - 1, 1); });
  if (p.ann) for (const q of onRoof(p, 1, r, p.ann.ring)) c.put("tank", q[0], p.ann.top, q[1], 0, 1);
  // the lot: walls, gates, the mazalla, a tree
  if (p.lot) villaLot(c, p, r);
}

/** would a car stand at q, along v, clear of the house and in the lot? */
function carFits(c: Ctx, q: P2, v: P2, ring: P2[], lot: P2[]): boolean {
  for (const a of [-2.75, 0, 2.75]) for (const b of [-1.15, 0, 1.15]) { const x = q[0] + v[0] * a - v[1] * b, z = q[1] + v[1] * a + v[0] * b; if (!inside(x, z, lot) || inside(x, z, ring) || distToRing(x, z, lot) < 0.2 || distToRing(x, z, ring) < 0.2) return false; if (c.inYards.some(o => o !== ring && (inside(x, z, o) || distToRing(x, z, o) < 0.3))) return false; }
  return true;
}

/** a villa's lot walls: how high is its own, known however plainly the villa's drawn (the lamps on its gates stand that high) */
const villaWalls = (p: Plan): WallLook => ({ h: 2.6 + rng(Math.imul(p.b.seed, 374761393) + 5)() * 0.6, col: p.look.wall, layer: p.look.wallLayer, trim: p.look.trim, gate: p.look.gate, pillars: true });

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
    if ([a, bb, cc, d].every(q => inside(q[0], q[1], lot) || distToRing(q[0], q[1], lot) < 0.3)) c.g.quad([d[0], y(d), d[1]], [cc[0], y(cc), cc[1]], [bb[0], y(bb), bb[1]], [a[0], y(a), a[1]], [0, 1, 0], paint("#c9bfae", { layer: Layer.Paving }));
  }
  // (a shade over the cars stops short of the porch, if that's beside it)
  const cw = 5.2, d0 = outerDoors(p)[0], porch = d0 ? porchOf(p, d0) : null;
  let v1 = Math.min(set - 0.4, 7);
  if (d0 && porch && porch.deep > 0) { const du = (d0.x - f.o[0]) * f.u[0] + (d0.z - f.o[1]) * f.u[1], dv = (d0.x - f.o[0]) * f.v[0] + (d0.z - f.o[1]) * f.v[1]; if (Math.abs(du - cu) < (cw + porch.wide) / 2 + 0.4) v1 = Math.min(v1, dv - porch.deep - 0.25); }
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
  const one = (edge: number, bay: number, cell: number, glow: number): void => {
    const w = onWall(p.ring, edge), wb = p.low[edge]!, whole = p.kind === "baqala" || p.kind === "coop";
    const b = whole ? { c: wb.L / 2, w: Math.min(wb.L - 0.4, p.kind === "coop" ? 16 : 8) } : bayAt(wb.L, wb.n, wb.spec, bay), hw = Math.min(b.w - 0.16, (y1 - y0) * 6.2) / 2, o = 0.16;
    const A = w.at(b.c - hw, o + 0.012), B = w.at(b.c + hw, o + 0.012), l = w.at(b.c, 1);
    c.spots.lamps.push([l[0] + c.ox, y0, l[1] + c.oz]);
    if (!draw) return;
    if (c.lod === 0) wallBox(g, w, b.c - hw, b.c + hw, 0, o, y0, y1, dark);
    g.signFace(A[0], A[1], B[0], B[1], y0 + 0.03, y1 - 0.03, cell, glow);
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
      const q0 = w.at(b.c + b.w / 2 - 0.02, 0.24), q1 = w.at(b.c + b.w / 2 - 0.02, 1.04), cell = BADGE_CELL + SHOP_TYPES.indexOf(s.type), lo = y0 + 0.08, hi = y0 + 0.88;
      g.signFace(q0[0], q0[1], q1[0], q1[1], lo, hi, cell, 0.4); g.signFace(q1[0], q1[1], q0[0], q0[1], lo, hi, cell, 0.4);
    }
  };
  for (const s of p.shops) { one(s.edge, s.bay, s.sign, 0.42); done.add(s.edge); if (draw && c.lod === 0 && p.kind !== "baqala" && p.kind !== "coop") out(s); }
  const fd = p.low[p.front]!.door;
  if (done.size && fd !== NO_DOOR && p.kind !== "baqala" && p.kind !== "coop") one(p.front, fd, NAME_CELL + p.seed % NAMES.length, 0.2);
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

/** every other way in: a canopy over it and its steps */
function entrances(c: Ctx, p: Plan, canopy = true): void {
  for (const d of outerDoors(p)) {
    if (d.kind === "shop") continue;
    const w = onWall(p.ring, d.edge), wb = p.low[d.edge]!, u = bayAt(wb.L, wb.n, wb.spec, d.bay).c;
    if (canopy && !p.shops.length) overhead(c, w, u - d.w / 2 - 0.5, u + d.w / 2 + 0.5, 1.3, p.f0 + d.h + 0.35);
    if (canopy && !p.shops.length) wallBox(c.g, w, u - d.w / 2 - 0.5, u + d.w / 2 + 0.5, 0, 1.3, p.f0 + d.h + 0.35, p.f0 + d.h + 0.52, paint(p.kind === "school" || p.kind === "mosque" ? "#e6dfd0" : p.look.trim, { layer: Layer.Render }));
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

function flats(c: Ctx, p: Plan): void {
  const r = rng(p.b.seed * 2246822519 + 3), g = c.g, lod = c.lod, h = p.top - p.f0;
  // (the skyline has no shops drawn, but their signs' light is on the street)
  if (lod === 2 && p.shops.length) shopFronts(c, p, false);
  if (lod === 2 && h < 15) return;
  body(c, p);
  if (lod === 2) return;
  if (p.shops.length) shopFronts(c, p);
  if (lod === 1) return;
  if (!c.env.mobile) coping(g, p.ring, p.top + p.para, paint(p.look.trim, { layer: Layer.Render }));
  if (p.look.cornice) band(g, p.ring, p.top + p.para - 0.3, p.top + p.para, p.look.cornice, paint(p.look.trim, { layer: Layer.Render }));
  drawBalconies(c, p);
  entrances(c, p);
  const rect = minRect(p.ring), yaw = rectYaw(rect), hi = finish(p.look.high, p.seed);
  // the lift and stair room, the tanks in a row, the dishes
  const sp = liftRoom(p);
  if (sp) g.box(sp.x, p.top, sp.z, sp.w, 3, sp.d, sp.yaw, hi);
  const nt = Math.min(8, Math.max(2, Math.floor(rect.a / 2.2)));
  for (let k = 0; k < nt; k++) {
    const q = rectAt(rect, -0.85 + (k / Math.max(1, nt - 1)) * 1.7, -0.72);
    if (inside(q[0], q[1], p.ring) && distToRing(q[0], q[1], p.ring) > 0.7) c.put("tank", q[0], p.top, q[1], 0, 1);
  }
  for (let k = 0; k < 3; k++) {
    const q = rectAt(rect, r() * 1.6 - 0.8, 0.5 + r() * 0.3);
    if (inside(q[0], q[1], p.ring)) c.put("dish", q[0], p.top, q[1], yaw + r() - 0.5, 1);
  }
  // split units' condensers on the walls, between the windows, street side first
  let left = p.seed % 4 ? 11 : 6;
  for (let e = 0; e < p.ring.length && left > 0; e++) {
    const k = (p.front + e) % p.ring.length, wb = p.high[k]!, n = edgeNormal(p.ring, k), w = onWall(p.ring, k);
    if (wb.n < 2) continue;
    for (let s = 1; s < p.levels && left > 0; s++) for (let i = 0; i + 1 < wb.n && left > 0; i++) {
      if (r() > 0.3) continue;
      // (clear of the balconies beside it)
      const b = bayAt(wb.L, wb.n, wb.spec, i), on = (k: number): number => (wb.balcony && hasBalcony(wb.spec, k, wb.n, wb.door) ? 0.36 : 0), q = w.at(b.c + b.w / 2 + on(i) - on(i + 1), 0.22);
      c.put("ac", q[0], floorY(p, s) + 0.25, q[1], Math.atan2(n[0], n[1]), 1);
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
  const off = [...(p.tower ? [p.tower] : []), ...(p.ann ? [p.ann.ring] : [])], free = (u: number, v: number, m: number): P2 | null => {
    const q = rectAt(rect, u, v);
    return inside(q[0], q[1], p.ring) && distToRing(q[0], q[1], p.ring) > m && !off.some(o => inside(q[0], q[1], o) || distToRing(q[0], q[1], o) < m) ? q : null;
  };
  if (A * B < 60 || p.levels > 14) return 0;
  const wide = A * B > 700, most = c.env.mobile ? (wide ? 9 : 6) : wide ? 28 : 14, cols = Math.max(2, Math.min(wide ? 10 : 7, Math.floor(A / 5.5))), rows = B > 9 ? wide && B > 17 ? 3 : 2 : 1, unit = paint("#cdcec8", { layer: Layer.Render }), dark = paint("#6d7072"), duct = paint("#b4b7b5");
  let put = 0;
  for (let j = 0; j < rows && put < most; j++) {
    const v = rows === 1 ? -0.2 : rows === 3 ? (1 - j) * -0.58 : j ? 0.42 : -0.42;
    let last: P2 | null = null;
    for (let i = 0; i < cols && put < most; i++) {
      const u = -0.76 + 1.52 * i / (cols - 1), q = free(u, v, 2.6), big = r();
      if (!q || big < 0.18) { last = null; continue; }
      if (shed && i % 2) { g.box(q[0], y, q[1], 1.6, 0.16, Math.min(B * (wide ? 0.42 : 0.7), wide ? 15 : 9), yaw, paint("#d9e6e6", { gloss: 0.5, glow: 0.12 })); put++; last = null; continue; }
      const w = 2 + big, h = 1.1 + big * 0.5;
      g.box(q[0], y, q[1], w, h + 0.25, 1.7, yaw, unit); g.box(q[0], y + h + 0.25, q[1], w * 0.62, 0.12, 1.15, yaw, dark);
      if (last) { const L = hyp(q[0] - last[0], q[1] - last[1]); g.box((q[0] + last[0]) / 2, y + 0.45, (q[1] + last[1]) / 2, L - w, 0.42, 0.55, yaw, duct); }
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

/** offices, towers, public buildings, schools, malls, the co-op, the corner baqala, sheds: their walls, and what's on them */
function block(c: Ctx, p: Plan): void {
  const r = rng(p.b.seed * 3266489917 + 11), g = c.g, lod = c.lod, b = p.b, h = p.top - p.f0, kind = p.kind;
  const low = kind === "coop" || kind === "baqala" || kind === "warehouse" || kind === "workshop" || kind === "hangar" || kind === "shed";
  const walls = (): WallLook | null => !p.lot || !(b.flags & 32 || kind === "coop") ? null
    : kind === "coop" ? { h: 0.9, col: p.look.wall, layer: Layer.Render, trim: p.look.trim, gate: null, pillars: false } : { h: low ? 2.4 : 2.2, col: p.look.wall, layer: Layer.Render, trim: p.look.trim, gate: p.look.gate, pillars: false };
  // (the skyline has neither its shops nor its walls, but their lamps are lit)
  if (lod === 2) { if (p.shops.length) shopFronts(c, p, false); const w = walls(); if (w) lotWalls(c, p, w, false); }
  if (lod === 2 && (h < 15 || low)) return;
  body(c, p);
  if (lod === 2) return;
  const rect = minRect(p.ring);
  if (kind === "coop") {
    // the co-op's long green band over the entrance side
    for (let k = 0; k < p.ring.length; k++) if (p.low[k]!.spec === SPEC.shopWindow) { const w = onWall(p.ring, k); wallBox(g, w, 0, w.L, 0, 0.2, p.f0 + 4.3, p.f0 + 5.3, paint("#1f7a3e", { glow: 0.4 })); }
  }
  if (p.shops.length) shopFronts(c, p);
  if (kind === "workshop" && p.low[p.front]!.n) {
    const w = onWall(p.ring, p.front), wb = p.low[p.front]!;
    const from = Math.floor(r() * TRADES.length), by = 1 + 2 * Math.floor(r() * 4);
    for (let i = 0; i < wb.n; i++) {
      const q = bayAt(wb.L, wb.n, wb.spec, i), y = p.f0 + 4.45, hw = Math.min(q.w - 0.4, 5) / 2, A = w.at(q.c - hw, 0.152), B = w.at(q.c + hw, 0.152);
      if (lod === 0) wallBox(g, w, q.c - hw, q.c + hw, 0, 0.14, y, y + 0.88, paint("#3a3d42"));
      g.signFace(A[0], A[1], B[0], B[1], y + 0.03, y + 0.85, TRADE_CELL + (from + i * by) % TRADES.length, 0.35);
    }
  }
  const w = walls();
  if (w) lotWalls(c, p, w);
  if (lod !== 0) return;
  if (!c.env.mobile) coping(g, p.ring, p.top + p.para, paint(p.look.trim, { layer: Layer.Render }));
  if (p.look.cornice) band(g, p.ring, p.top + p.para - 0.3, p.top + p.para, p.look.cornice, paint(p.look.trim, { layer: Layer.Render }));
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
  if (kind === "warehouse") for (let k = 0; k < 2; k++) { const q = rectAt(rect, r() * 1.4 - 0.7, r() * 1.4 - 0.7); if (inside(q[0], q[1], p.ring)) c.put("ac", q[0], p.top, q[1], rectYaw(rect), 1.6); }
  if (h >= 11 && !low && rect.a > 5 && rect.b > 4) {
    const q = rectAt(rect, 0.3, 0.1);
    g.box(q[0], p.top, q[1], Math.min(6, rect.a), 3, Math.min(5, rect.b), rectYaw(rect), finish(p.look.high, p.seed));
    if (roofPlant(c, p, rect, rng(b.seed * 1103515245 + 5)) < 3) for (const s of onRoof(p, 4, r, p.ring)) c.put("ac", s[0], p.top, s[1], rectYaw(rect), 1.5);
  } else if (kind !== "baqala") roofPlant(c, p, rect, rng(b.seed * 1103515245 + 5));
}

function mosque(c: Ctx, p: Plan): void {
  const ring = p.ring, lot = p.lot, b = p.b;
  const r = rng(b.seed * 2654435761 + 1), M = MOSQUES.find(m => m.dome === p.look.accent) ?? MOSQUES[0], g = c.g, lod = c.lod;
  const base = p.foot, top = p.top, stone = finish(p.look.high, p.seed);
  const mp = minaretOf(p), mh = mp?.h ?? 0, mx = mp?.x ?? 0, mz = mp?.z ?? 0;
  const walls: WallLook = { h: 1.4, col: M.body, layer: Layer.Render, trim: M.trim, gate: "#2f3a33", pillars: true };
  // the minaret's lamp, at its gallery (measured from the ground, not from the foundations' foot: that's deeper the plainer the tile's drawn)
  if (mp) c.spots.lamps.push([mx + c.ox, base + (c.env.sink ?? 0.15) + mh * 0.75, mz + c.oz]);
  if (lod === 2) {
    // (the skyline: its minaret alone, and the lamps on its gates lit as they are near)
    if (mp) g.cyl(mx, base, mz, 1.1, 0.9, mh, 5, stone);
    if (lot) lotWalls(c, p, walls, false);
    return;
  }
  body(c, p);
  const trim = paint(M.trim, { layer: Layer.Render });
  if (lod === 0) { coping(g, ring, top + p.para, paint(M.body, { layer: Layer.Render })); band(g, ring, top + p.para - 0.42, top + p.para - 0.1, p.look.cornice, trim); plinth(g, p, p.look.plinth, trim); }
  // the dome on its drum
  const { x: cx, z: cz, R } = domeOf(p), seg = lod === 0 ? 24 : 8;
  g.cyl(cx, top, cz, R * 1.04, R * 1.04, 1.4, seg, paint(M.body, { layer: Layer.Render }), false);
  if (lod === 0) g.cyl(cx, top + 1.22, cz, R * 1.1, R * 1.1, 0.2, seg, trim);
  g.dome(cx, top + 1.4, cz, R, 0.92, seg, lod === 0 ? 7 : 3, paint(M.dome, { glow: 0.22, gloss: 0.4 }));
  if (lod === 0) { g.cyl(cx, top + 1.4 + R * 0.92, cz, 0.06, 0.06, 1.4, 4, paint("#d4af37", { gloss: 0.6 }), false); }
  if (mp) {
    // (it stands on the roof: the hall's under it)
    const sq = r() < 0.4, y = top, H = base + mh * 0.74 - top;
    g.cyl(mx, y, mz, sq ? 1.6 : 1.25, sq ? 1.6 : 1.1, H, sq ? 4 : 12, stone, false);
    g.cyl(mx, base + mh * 0.74, mz, 1.7, 1.7, 0.7, sq ? 8 : 12, trim, true);
    if (lod === 0) g.cyl(mx, base + mh * 0.74 + 0.7, mz, 1.72, 1.72, 0.18, 12, paint("#3fd07a", { glow: 0.5 }), false);
    g.cyl(mx, base + mh * 0.74 + 0.7, mz, 0.95, 0.85, mh * 0.2, 8, stone, false);
    g.cyl(mx, base + mh * 0.94 + 0.7, mz, 1.05, 0, 3.2, 8, paint(M.dome, { gloss: 0.4 }), false);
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
  const walls: WallLook = { h: 2.2, col: "#cfc2a6", layer: Layer.Render, trim: "#bfb294", gate: "#3c4045", pillars: false };
  if (lod === 2) { if (lot) lotWalls(c, p ?? { lot, ring, gate: b.gate }, walls, false); return; }
  if (p) {
    body(c, p);
    if (lod === 0) { coping(c.g, ring, p.top + p.para, paint(p.look.trim, { layer: Layer.Render }), 0.25); houseFront(c, p, r); for (const q of onRoof(p, 1, r)) c.put("tank", q[0], p.top, q[1], 0, 1.3); }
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
    kerbCars(c, local, roads, tile.i * 7919 + tile.j * 104729);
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
    homes: new Float32Array(c.homes), doors: new Float32Array(c.doors), spots: c.spots,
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
  out.forEach((l, k) => { if (l.ring.length >= 3 && !PLANLESS.has(l.b.kind) && (only < 0 || only === k)) l.plan = planOf(l.b, l.ring, l.lot, penv, hostOf(l)); });
  for (const { plan: p } of out) {
    if (!p?.host || !p.enter) continue;
    const house = out.find(o => o.lot === p.host)?.plan, d = outerDoors(p)[0];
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

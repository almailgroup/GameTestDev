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
import * as THREE from "three";
import { Kit } from "../../kit/Kit";
import type { PropKind } from "../../env/propSpots";
import type { TreeKind } from "../../env/treeSpots";
import type { SoundKind } from "../../env/soundSpots";
import { TILE } from "../geo";
import type { RealTile } from "../types";
import type { BlockBuild, BlockEnv, BuildingTile, RealBuilding } from "../blocks";
import { facadeMaterial, propMaterial } from "./material";
import { centroidOf, Geo, inset, inside, minRect, rectAt, rectYaw, rgb, ringArea, rng, shoelace, triangulate, Win, type P2, type Paint, type Rect } from "./mesh";

/** where later layers furnish a tile (all world coordinates) */
export interface BlockSpots {
  trees: { kind: TreeKind; x: number; y: number; z: number; h: number; yaw: number; seed: number }[];
  props: { kind: PropKind; x: number; y: number; z: number; yaw: number; w: number; h: number; d: number; seed: number }[];
  /** lamps: gate pillars, shop fronts (x, y, z of the light) */
  lamps: [number, number, number][];
  flags: { x: number; y: number; z: number; len: number }[];
  sounds: { kind: SoundKind; x: number; y: number; z: number }[];
}

// ---- the palettes (the Kit's) --------------------------------------------------------------------------

const VILLA_PAL = [
  { body: "#efe6d2", trim: "#d9cdb2", accent: "#b89a6e", wall: "#e9dfc8" },
  { body: "#dcc9a3", trim: "#c4ae84", accent: "#8f6f4c", wall: "#d8c8a8" },
  { body: "#c98a63", trim: "#efe6d2", accent: "#a2644a", wall: "#dcc0a2" },
  { body: "#f1ece0", trim: "#d8d0bf", accent: "#9c958a", wall: "#ece6d8" },
  { body: "#d8c8a8", trim: "#f1ece0", accent: "#7d5a44", wall: "#d2c2a0" },
  { body: "#e6d3b8", trim: "#b9744f", accent: "#b9744f", wall: "#e2d2b6" },
] as const;
const GATES = ["#1d1d1f", "#5a3b26", "#ece6d6", "#24382c"] as const;
const SHADES = ["#e8e0cc", "#b7c4c9", "#c9b190", "#6d8576", "#a9b7c4"] as const;
const FLATS = ["#e6d6b8", "#d9c3a0", "#efe3cf", "#cfc6b8", "#c9a98a", "#e8d9c9", "#bfae95", "#d7cbb5", "#e3cdb5", "#b9a58c"] as const;
const OFFICE = ["#e9e4da", "#d8d2c4", "#c9c4bb", "#e2d6c0", "#b8b4ad"] as const;
const GLASS = ["#4f7fa6", "#4b8a80", "#6f93ad", "#31506e", "#5c6f7d"] as const;
const SHEDS = ["#c8ccce", "#a9b9c4", "#d6c7a8", "#e3dccb", "#b4b8b2", "#9fb0a6"] as const;
const SIGNS = ["#e3b61f", "#d2372f", "#2f6fb5", "#3f9a52", "#e57b24", "#f1ece0", "#8a3f96", "#1f8f8a"] as const;
const MOSQUES = [
  { body: "#f1ece0", trim: "#3f8a63", dome: "#3f8a63" },
  { body: "#e3d2ae", trim: "#3aa6a0", dome: "#3aa6a0" },
  { body: "#efe6d2", trim: "#cdbb96", dome: "#f4efe2" },
  { body: "#e9e1cf", trim: "#2f6f8f", dome: "#c9a54a" },
] as const;
const FUEL = [
  { fascia: "#c8102e", trim: "#f1f1ee" },   // KNPC
  { fascia: "#00843d", trim: "#f1f1ee" },   // Oula
  { fascia: "#f29100", trim: "#2b2b2b" },   // Soor
] as const;
const ROOF = "#cbc2ae", LAMP = "#ffe2a8", STEEL = "#5a6066";

const hyp = (a: number, b: number): number => Math.sqrt(a * a + b * b);
const pick = <T>(r: () => number, l: readonly T[]): T => l[Math.floor(r() * l.length) % l.length]!;
const SH = 3.4;

/** a building's height to its roof, m (its own, else from its storeys and kind) */
export function buildingHeight(b: Pick<RealBuilding, "kind" | "levels" | "height" | "seed">): number {
  if (b.height > 0) return b.height;
  const L = Math.max(1, b.levels);
  switch (b.kind) {
    case "villa": return Math.min(L, 2) * SH;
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

type InstKind = "tank" | "ac" | "dish" | "palm" | "tree";
const INST_KINDS: InstKind[] = ["tank", "ac", "dish", "palm", "tree"];
let instGeo: Record<InstKind, THREE.BufferGeometry> | null = null;
let instTris: Record<InstKind, number> | null = null;

function instGeometries(): Record<InstKind, THREE.BufferGeometry> {
  if (instGeo) return instGeo;
  const TANK = "#f3f1e8", PALM = "#5f7d45", PALM2 = "#6f8a4e", TRUNK = "#8a6f4d";
  instGeo = {
    // a white fibreglass water tank (unit: 1.2 m across, 1.5 m high)
    tank: Kit.geometry(k => { k.cyl(0, 0, 0, 0.6, 1.35, TANK, { seg: 6, caps: false, smooth: true }); k.cyl(0, 1.35, 0, 0.6, 0.16, "#e2e0d6", { seg: 6, top: 0.25, caps: false }); }),
    // a split-unit AC condenser
    ac: Kit.geometry(k => { k.box(0, 0, 0, 0.85, 0.6, 0.34, "#e3e1d8"); k.quad([-0.35, 0.08, 0.171], [0.11, 0.08, 0.171], [0.11, 0.54, 0.171], [-0.35, 0.54, 0.171], "#4b5055"); }),
    // a satellite dish on a stub
    dish: Kit.geometry(k => {
      k.quad([-0.04, 0, 0], [0.04, 0, 0], [0.04, 0.7, 0], [-0.04, 0.7, 0], STEEL, { both: true });
      const c = Math.cos(0.7), s = Math.sin(0.7), r = 0.55;
      const p = (i: number): [number, number, number] => { const a = i * Math.PI / 3, u = Math.cos(a) * r, v = Math.sin(a) * r; return [u, 0.75 + v * c, 0.1 - v * s]; };
      for (let i = 1; i < 5; i++) k.tri(p(0), p(i), p(i + 1), "#dcdcd6", { both: true });
    }),
    // a date palm (unit: 1 m to the crown; scaled per instance)
    palm: Kit.geometry(k => {
      k.cyl(0, 0, 0, 0.032, 1, TRUNK, { seg: 4, top: 0.021, caps: false });
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3 + 0.3, c = Math.cos(a), s = Math.sin(a), up = i % 2 ? 0.1 : 0.04, len = 0.36;
        k.quad([0, 0.99, 0], [c * len * 0.5 + s * 0.06, 1 + up, s * len * 0.5 - c * 0.06], [c * len, 0.9 + up * 0.5, s * len],
          [c * len * 0.5 - s * 0.06, 1 + up, s * len * 0.5 + c * 0.06], i % 2 ? PALM : PALM2, { both: true });
      }
    }),
    // a garden tree showing over a wall (unit: 1 m high)
    tree: Kit.geometry(k => { k.cyl(0, 0, 0, 0.05, 0.45, TRUNK, { seg: 4, caps: false }); k.ball(0, 0.62, 0, 0.42, "#6f8a4e", { seg: 6, squash: 0.8 }); }),
  };
  instTris = {} as Record<InstKind, number>;
  for (const kd of INST_KINDS) { const g = instGeo[kd]; instTris[kd] = (g.index ? g.index.count : g.getAttribute("position").count) / 3; }
  return instGeo;
}

// ---- the tile ---------------------------------------------------------------------------------------------

let scratch: Geo | null = null;

class Ctx {
  readonly g: Geo;
  readonly inst: Record<InstKind, number[]> = { tank: [], ac: [], dish: [], palm: [], tree: [] };
  readonly boxes: number[] = [];
  readonly tris: number[] = [];
  readonly spots: BlockSpots = { trees: [], props: [], lamps: [], flags: [], sounds: [] };
  /** road points by 32 m cell (for which way a shop faces) */
  private roadCells: Map<number, number[]> | null = null;

  constructor(readonly ox: number, readonly oz: number, readonly env: BlockEnv, readonly lod: 0 | 1 | 2, readonly tile: Partial<RealTile>) {
    // (one set of arrays, reused tile after tile: the meshes copy out of them)
    this.g = (scratch ??= new Geo(1 << 17)).reset();
  }

  /** one instance of a small thing (local x, z; y absolute), scaled s (and sy up) */
  put(kind: InstKind, x: number, y: number, z: number, yaw: number, s: number, sy = s): void {
    this.inst[kind].push(x, y, z, yaw, s, sy);
    const wx = x + this.ox, wz = z + this.oz;
    if (kind === "palm" || kind === "tree") this.spots.trees.push({ kind: kind === "palm" ? "date" : "garden", x: wx, y, z: wz, h: sy, yaw, seed: (wx * 73856093) ^ (wz * 19349663) });
    else this.spots.props.push({ kind: kind as PropKind, x: wx, y, z: wz, yaw, w: 0, h: 0, d: 0, seed: (wx * 73856093) ^ (wz * 19349663) });
  }

  box(cx: number, y0: number, cz: number, hx: number, hz: number, y1: number, yaw: number): void {
    if (this.lod !== 0) return;
    this.boxes.push(cx + this.ox, (y0 + y1) / 2, cz + this.oz, hx, (y1 - y0) / 2, hz, yaw);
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
  if (o && (o.base !== undefined || o.top !== undefined)) return { col: rgb(c), ...o };
  const key = o ? `${c}|${o.glow ?? 0}|${o.gloss ?? 0}|${o.win ?? 0}` : c;
  let p = PAINTS.get(key);
  if (!p) {
    p = { col: rgb(c), ...o };
    if (PAINTS.size > 20000) PAINTS.clear();
    PAINTS.set(key, p);
  }
  return p;
}

/** the outward normal of edge k of an anticlockwise ring */
function edgeNormal(r: P2[], k: number): P2 {
  const a = r[k]!, b = r[(k + 1) % r.length]!, dx = b[0] - a[0], dz = b[1] - a[1], L = hyp(dx, dz) || 1;
  return [-dz / L, dx / L];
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
  const ox = c.ox, oz = c.oz, t = c.tris;
  for (let k = 0, n = r.length; k < n; k++) {
    const a = r[k]!, b = r[(k + 1) % n]!;
    t.push(a[0] + ox, y0, a[1] + oz, b[0] + ox, y0, b[1] + oz, b[0] + ox, y1, b[1] + oz);
    t.push(a[0] + ox, y0, a[1] + oz, b[0] + ox, y1, b[1] + oz, a[0] + ox, y1, a[1] + oz);
  }
  const tr = triangulate(r);
  for (let k = 0; k < tr.length; k += 3) for (const v of [tr[k]!, tr[k + 1]!, tr[k + 2]!]) t.push(r[v]![0] + ox, y1, r[v]![1] + oz);
}

/** the lowest ground under a ring (local points), less a little (so nothing floats on a slope) */
function baseOf(c: Ctx, r: P2[]): number {
  let lo = Infinity;
  for (const [x, z] of r) lo = Math.min(lo, c.env.ground(x + c.ox, z + c.oz));
  return (Number.isFinite(lo) ? lo : 0) - 0.15;
}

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

interface WallLook { h: number; col: string; trim: string; gate: string | null; pillars: boolean }

/** a lot's walls (following the ground), its gates on the gate edge; edges that run along the building are left out */
function lotWalls(c: Ctx, b: RealBuilding, lot: P2[], ring: P2[], look: WallLook, r: () => number): void {
  const g = c.g, n = lot.length, wp = paint(look.col), tp = paint(look.trim), ox = c.ox, oz = c.oz;
  const gy = lot.map(([x, z]) => c.env.ground(x + ox, z + oz));
  for (let k = 0; k < n; k++) {
    const a = lot[k]!, bb = lot[(k + 1) % n]!, ya = gy[k]!, yb = gy[(k + 1) % n]!;
    const L = hyp(bb[0] - a[0], bb[1] - a[1]);
    if (L < 0.5) continue;
    const mx = (a[0] + bb[0]) / 2, mz = (a[1] + bb[1]) / 2;
    if (ring.length && distToRing(mx, mz, ring) < 0.6 && distToRing(a[0], a[1], ring) < 0.8 && distToRing(bb[0], bb[1], ring) < 0.8) continue;
    // the pieces of the edge: (from, to, kind) with 0 wall, 1 the car gate, 2 the door
    let parts: [number, number, number][] = [[0, 1, 0]];
    if (k === b.gate && look.gate && L > 7 && c.lod === 0) {
      const gw = Math.min(4.4, L * 0.3) / L, dw = 1.2 / L, g0 = 0.12 + r() * 0.1, d0 = Math.min(0.92 - dw, g0 + gw + 0.12 + r() * 0.2);
      parts = [[0, g0, 0], [g0, g0 + gw, 1], [g0 + gw, d0, 0], [d0, d0 + dw, 2], [d0 + dw, 1, 0]];
    } else if (k === b.gate && look.gate && L > 5) {
      const gw = Math.min(4.4, L * 0.35) / L, g0 = 0.2;
      parts = [[0, g0, 0], [g0, g0 + gw, 1], [g0 + gw, 1, 0]];
    }
    const at = (t: number): [number, number, number] => [a[0] + (bb[0] - a[0]) * t, ya + (yb - ya) * t, a[1] + (bb[1] - a[1]) * t];
    for (const [t0, t1, kind] of parts) {
      const p0 = at(t0), p1 = at(t1);
      if (kind === 0) {
        g.wall(p0[0], p0[2], p1[0], p1[2], p0[1] - 0.3, p1[1] - 0.3, p0[1] + look.h, p1[1] + look.h, wp);
        if (c.lod === 0 && k === b.gate) {
          // the coping along its top (the street wall's)
          const ux = (p1[0] - p0[0]), uz = (p1[2] - p0[2]), Lp = hyp(ux, uz) || 1, nx = -uz / Lp * 0.16, nz = ux / Lp * 0.16;
          const y0 = p0[1] + look.h + 0.02, y1 = p1[1] + look.h + 0.02;
          g.quad([p0[0] - nx, y0, p0[2] - nz], [p0[0] + nx, y0, p0[2] + nz], [p1[0] + nx, y1, p1[2] + nz], [p1[0] - nx, y1, p1[2] - nz], [0, 1, 0], tp);
        }
        if (c.lod === 0) {
          const Lp = hyp(p1[0] - p0[0], p1[2] - p0[2]), yaw = Math.atan2(-(p1[2] - p0[2]), p1[0] - p0[0]);
          c.box((p0[0] + p1[0]) / 2, Math.min(p0[1], p1[1]) - 0.3, (p0[2] + p1[2]) / 2, Lp / 2, 0.13, Math.max(p0[1], p1[1]) + look.h, yaw);
        }
      } else {
        // a gate: its leaves set back a little, pillars each side with a lamp on top
        const [nx, nz] = edgeNormal(lot, k), inx = -nx * 0.12, inz = -nz * 0.12, hh = look.h - (kind === 1 ? 0.15 : 0.35);
        g.wall(p0[0] + inx, p0[2] + inz, p1[0] + inx, p1[2] + inz, p0[1] - 0.2, p1[1] - 0.2, p0[1] + hh, p1[1] + hh, paint(look.gate!, { gloss: 0.3 }));
        if (look.pillars && c.lod === 0) {
          for (const p of [p0, p1]) {
            const yaw = Math.atan2(-(p1[2] - p0[2]), p1[0] - p0[0]);
            g.box(p[0], p[1] - 0.3, p[2], 0.55, look.h + 0.75, 0.55, yaw, tp);
            g.box(p[0], p[1] + look.h + 0.45, p[2], 0.26, 0.28, 0.26, yaw, paint(LAMP, { glow: 0.5 }), true);
            c.spots.lamps.push([p[0] + ox, p[1] + look.h + 0.6, p[2] + oz]);
          }
        }
      }
    }
  }
}

/** the frame of a lot's front (its gate edge): origin at the edge's start, u along it, v into the lot */
function frontFrame(lot: P2[], e: number): { o: P2; u: P2; v: P2; len: number } {
  const a = lot[e]!, b = lot[(e + 1) % lot.length]!, L = hyp(b[0] - a[0], b[1] - a[1]) || 1;
  const u: P2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], [nx, nz] = edgeNormal(lot, e);
  return { o: a, u, v: [-nx, -nz], len: L };
}

// ---- the kinds ----------------------------------------------------------------------------------------------

function villa(c: Ctx, b: RealBuilding, ring: P2[], lot: P2[] | null): void {
  const r = rng(b.seed * 2654435761 + 7), P = pick(r, VILLA_PAL), g = c.g, lod = c.lod;
  const base = baseOf(c, ring), L = Math.max(1, b.levels), full = Math.min(L, 2), top = base + full * SH, para = 0.9;
  const body = (c.g.fac(base, top + para), paint(P.body, { win: Win.Villa })), roof = paint(ROOF), trim = paint(P.trim);
  if (lod === 2) return;
  const rect = minRect(ring);
  extrude(g, ring, base, top + para, body, roof, top);
  solidOf(c, ring, base, top + para, rect);
  // which way the street is: the lot's gate, else the nearest road
  let fwd: P2 | null = null;
  if (lot && b.gate >= 0) { const n = edgeNormal(lot, b.gate); fwd = n; }
  else { const [cx, cz] = centroidOf(ring); fwd = c.roadDir(cx + c.ox, cz + c.oz); }
  const [cx, cz] = centroidOf(ring);
  // the top storey: a smaller block set back from the street
  let ann: P2[] | null = null;
  if (L >= 3 && rect.a > 4 && rect.b > 3.5) {
    const s = 0.55 + r() * 0.12, bx = fwd ? -fwd[0] : 0, bz = fwd ? -fwd[1] : 0, sh = Math.min(rect.b, rect.a) * (1 - s) * 0.6;
    ann = ring.map(([x, z]) => [cx + (x - cx) * s + bx * sh, cz + (z - cz) * s + bz * sh] as P2);
    if (!ann.every(([x, z]) => inside(x, z, ring) || distToRing(x, z, ring) < 0.05)) ann = ring.map(([x, z]) => [cx + (x - cx) * s, cz + (z - cz) * s] as P2);
    const t2 = top + SH;
    extrude(g, ann, top, t2 + para, (c.g.fac(base, t2 + para), paint(P.body, { win: Win.Villa })), roof, t2);
    if (lod === 0) coping(g, ann, t2 + para, trim, 0.25);
  }
  if (lod === 1) return;
  coping(g, ring, top + para, trim);
  // the stair tower and its rooftop room
  const deck = ann ?? ring, dr = ann ? minRect(ann) : rect, dy = ann ? top + SH : top;
  const sp = rectAt(dr, 0.55, 0.45);
  if (dr.a > 3 && dr.b > 2.5 && inside(sp[0], sp[1], deck)) g.box(sp[0], dy, sp[1], 3.2, 2.7, 3.8, rectYaw(dr), (c.g.fac(dy, dy + 2.7), paint(P.body, { win: Win.Villa })));
  // tanks, dishes and condensers on the roof (the lower roof, clear of the top storey)
  const spotsOn = (n: number): P2[] => {
    const out: P2[] = [];
    for (let k = 0; k < n * 4 && out.length < n; k++) {
      const p = rectAt(rect, (r() * 2 - 1) * 0.8, (r() * 2 - 1) * 0.8);
      if (inside(p[0], p[1], ring) && distToRing(p[0], p[1], ring) > 0.9 && !(ann && (inside(p[0], p[1], ann) || distToRing(p[0], p[1], ann) < 0.9))) out.push(p);
    }
    return out;
  };
  const yaw = rectYaw(rect);
  for (const p of spotsOn(1 + (r() < 0.5 ? 1 : 0))) c.put("tank", p[0], top, p[1], 0, 1);
  for (const p of spotsOn(1 + (r() < 0.4 ? 1 : 0))) c.put("ac", p[0], top, p[1], yaw, 1);
  for (const p of spotsOn(1)) c.put("dish", p[0], top, p[1], yaw + r() * 2 - 1, 1);
  if (ann) { const p = rectAt(minRect(ann), -0.4, -0.3); if (inside(p[0], p[1], ann)) c.put("tank", p[0], top + SH, p[1], 0, 1); }
  // the lot: walls, gates, the mazalla, a tree
  if (lot) villaLot(c, b, ring, lot, P, r, base);
}

function villaLot(c: Ctx, b: RealBuilding, ring: P2[], lot: P2[], P: (typeof VILLA_PAL)[number], r: () => number, base: number): void {
  const H = 2.6 + r() * 0.6;
  lotWalls(c, b, lot, ring, { h: H, col: P.wall, trim: P.trim, gate: pick(r, GATES), pillars: true }, r);
  if (c.lod !== 0 || b.gate < 0) return;
  const f = frontFrame(lot, b.gate);
  // how deep the front yard is (the house's nearest point to the front)
  let set = Infinity;
  for (const [x, z] of ring) set = Math.min(set, (x - f.o[0]) * f.v[0] + (z - f.o[1]) * f.v[1]);
  const W = (u: number, v: number): P2 => [f.o[0] + f.u[0] * u + f.v[0] * v, f.o[1] + f.u[1] * u + f.v[1] * v];
  const yaw = Math.atan2(-f.u[1], f.u[0]);
  if ((b.flags & 8) && set > 4.2) {
    // the mazalla: a shade on white posts over the car gate's side of the yard
    const cu = Math.min(f.len - 3.2, Math.max(3.2, f.len * 0.25)), v0 = 0.6, v1 = Math.min(set - 0.4, 7), cw = 5.4, y = base + 2.7;
    const cloth = paint(pick(r, SHADES)), post = paint("#e9e9e4");
    for (const du of [-cw / 2, cw / 2]) {
      const q = W(cu + du, v0 + 0.2);
      c.g.box(q[0], base, q[1], 0.14, 2.6, 0.14, yaw, post, false);
    }
    const a = W(cu - cw / 2, v1), bb = W(cu + cw / 2, v1), cc = W(cu + cw / 2, v0), d = W(cu - cw / 2, v0);
    c.g.quad([a[0], y + 0.25, a[1]], [bb[0], y + 0.25, bb[1]], [cc[0], y - 0.05, cc[1]], [d[0], y - 0.05, d[1]], [0, 1, 0], cloth);
  }
  if (b.flags & 64) {
    const u = f.len * (0.7 + r() * 0.15), p = W(u, Math.max(1.5, Math.min(set * 0.5, 4)));
    if (inside(p[0], p[1], lot) && !inside(p[0], p[1], ring) && distToRing(p[0], p[1], ring) > 1.2) {
      if (c.env.trees !== false) {
        if (r() < 0.55) c.put("palm", p[0], c.env.ground(p[0] + c.ox, p[1] + c.oz), p[1], r() * 6, 7 + r() * 3);
        else c.put("tree", p[0], c.env.ground(p[0] + c.ox, p[1] + c.oz), p[1], r() * 6, 5 + r() * 1.5);
      }
    }
  }
}

function flats(c: Ctx, b: RealBuilding, ring: P2[], lot: P2[] | null): void {
  const r = rng(b.seed * 2246822519 + 3), g = c.g, lod = c.lod;
  const base = baseOf(c, ring), h = buildingHeight(b), top = base + h, shops = (b.flags & 16) !== 0;
  if (lod === 2 && h < 15) return;
  const col = pick(r, FLATS), body = (c.g.fac(base, top + 1), paint(col, { win: shops ? Win.FlatsShops : Win.Flats }));
  extrude(g, ring, base, top + 1, body, paint(ROOF), top);
  solidOf(c, ring, base, top + 1);
  if (lod === 2) return;
  if (shops) shopSigns(c, b, ring, lot, base, r);
  if (lod === 1) return;
  coping(g, ring, top + 1, paint(r() < 0.5 ? "#efe9dc" : col));
  const rect = minRect(ring), yaw = rectYaw(rect);
  // the lift and stair room, the tanks in a row, the dishes
  const sp = rectAt(rect, 0.2, 0);
  if (rect.a > 4 && rect.b > 3) g.box(sp[0], top, sp[1], Math.min(5, rect.a), 3, Math.min(4, rect.b), yaw, (c.g.fac(top, top + 3), paint(col, { win: Win.Flats })));
  const nt = Math.min(8, Math.max(2, Math.floor(rect.a / 2.2)));
  for (let k = 0; k < nt; k++) {
    const p = rectAt(rect, -0.85 + (k / Math.max(1, nt - 1)) * 1.7, -0.72);
    if (inside(p[0], p[1], ring)) c.put("tank", p[0], top, p[1], 0, 1);
  }
  for (let k = 0; k < 3; k++) {
    const p = rectAt(rect, r() * 1.6 - 0.8, 0.5 + r() * 0.3);
    if (inside(p[0], p[1], ring)) c.put("dish", p[0], top, p[1], yaw + r() - 0.5, 1);
  }
  // AC condensers on the walls (the street side)
  const fwd = streetSide(c, b, ring, lot);
  for (let k = 0, n = ring.length; k < n; k++) {
    const nn = edgeNormal(ring, k);
    if (fwd && nn[0] * fwd[0] + nn[1] * fwd[1] < 0.5) continue;
    const a = ring[k]!, bb = ring[(k + 1) % n]!, Le = hyp(bb[0] - a[0], bb[1] - a[1]);
    if (Le < 6) continue;
    const m = Math.min(6, Math.floor(Le / 5));
    for (let q = 0; q < m; q++) {
      const t = (q + 0.5) / m, fl = 1 + Math.floor(r() * Math.max(1, b.levels - 1));
      const x = a[0] + (bb[0] - a[0]) * t + nn[0] * 0.2, z = a[1] + (bb[1] - a[1]) * t + nn[1] * 0.2;
      c.put("ac", x, base + fl * 3.2 + 0.3, z, Math.atan2(nn[0], nn[1]), 1);
    }
    break;
  }
}

/** which way the street is from a building (its lot's gate, else the nearest road) */
function streetSide(c: Ctx, b: RealBuilding, ring: P2[], lot: P2[] | null): P2 | null {
  if (lot && b.gate >= 0) return edgeNormal(lot, b.gate);
  const [cx, cz] = centroidOf(ring);
  return c.roadDir(cx + c.ox, cz + c.oz);
}

/** shop signs along the street side, lit at night */
function shopSigns(c: Ctx, b: RealBuilding, ring: P2[], lot: P2[] | null, base: number, r: () => number, y0 = 3.3, hgt = 0.85): void {
  const fwd = streetSide(c, b, ring, lot);
  for (let k = 0, n = ring.length; k < n; k++) {
    const nn = edgeNormal(ring, k);
    if (fwd ? nn[0] * fwd[0] + nn[1] * fwd[1] < 0.45 : k > 0) continue;
    const a = ring[k]!, bb = ring[(k + 1) % n]!, Le = hyp(bb[0] - a[0], bb[1] - a[1]);
    if (Le < 4) continue;
    const m = Math.max(1, Math.round(Le / (5 + r() * 3)));
    for (let q = 0; q < m; q++) {
      const t0 = (q + 0.06) / m, t1 = (q + 0.94) / m, o = 0.18;
      const x0 = a[0] + (bb[0] - a[0]) * t0 + nn[0] * o, z0 = a[1] + (bb[1] - a[1]) * t0 + nn[1] * o;
      const x1 = a[0] + (bb[0] - a[0]) * t1 + nn[0] * o, z1 = a[1] + (bb[1] - a[1]) * t1 + nn[1] * o;
      c.g.wall(x0, z0, x1, z1, base + y0, base + y0, base + y0 + hgt, base + y0 + hgt, paint(pick(r, SIGNS), { glow: 0.42 }));
    }
    if (c.lod === 0) { const m2 = [(a[0] + bb[0]) / 2 + nn[0], (a[1] + bb[1]) / 2 + nn[1]]; c.spots.lamps.push([m2[0]! + c.ox, base + y0, m2[1]! + c.oz]); }
  }
}

function plainBlock(c: Ctx, b: RealBuilding, ring: P2[], lot: P2[] | null, win: Win, cols: readonly string[], para = 1): void {
  const r = rng(b.seed * 3266489917 + 11), g = c.g, lod = c.lod;
  const base = baseOf(c, ring), h = buildingHeight(b), top = base + h;
  if (lod === 2 && h < 15) return;
  const col = pick(r, cols);
  extrude(g, ring, base, top + para, (c.g.fac(base, top + para), paint(col, { win, gloss: win === Win.Glass ? 0.6 : 0 })), paint(ROOF), top);
  solidOf(c, ring, base, top + para);
  if (lod === 2) return;
  if (b.flags & 16) shopSigns(c, b, ring, lot, base, r);
  if (lod === 0) coping(g, ring, top + para, paint(win === Win.Glass ? "#c9ced3" : "#efe9dc"));
  if (lot && (b.flags & 32)) lotWalls(c, b, lot, ring, { h: 2.2, col: "#d2c8b4", trim: "#e9e3d6", gate: "#3c4045", pillars: false }, r);
  if (lod === 0 && b.kind === "school") c.spots.flags.push({ x: centroidOf(ring)[0] + c.ox, y: top + para, z: centroidOf(ring)[1] + c.oz, len: 6 });
  if (lod === 0 && h >= 15) {
    const rect = minRect(ring);
    if (rect.a > 5 && rect.b > 4) { const p = rectAt(rect, 0.3, 0.1); g.box(p[0], top, p[1], Math.min(6, rect.a), 3, Math.min(5, rect.b), rectYaw(rect), (c.g.fac(top, top + 3), paint(col, { win: win }))); }
  }
}

function shed(c: Ctx, b: RealBuilding, ring: P2[], lot: P2[] | null): void {
  const r = rng(b.seed * 3266489917 + 5), g = c.g, lod = c.lod;
  if (lod === 2) return;
  const base = baseOf(c, ring), h = buildingHeight(b), top = base + h, col = pick(r, SHEDS);
  extrude(g, ring, base, top + 0.6, (c.g.fac(base, top + 0.6), paint(col, { win: Win.Shed })), paint(r() < 0.5 ? "#b7bcbf" : "#c9c3b5"), top);
  solidOf(c, ring, base, top + 0.6);
  if (b.kind === "workshop") {
    // a sign over the shutters on the street side
    shopSigns(c, b, ring, lot, base, r, 4.4, 1.0);
  }
  if (lot && (b.flags & 32)) lotWalls(c, b, lot, ring, { h: 2.4, col: r() < 0.5 ? "#c9c0ad" : "#b8b4aa", trim: "#9a958c", gate: r() < 0.5 ? "#2f5d8a" : "#4a4e52", pillars: false }, r);
  if (lod === 0 && b.kind === "warehouse") for (let k = 0; k < 2; k++) {
    const rect = minRect(ring), p = rectAt(rect, r() * 1.4 - 0.7, r() * 1.4 - 0.7);
    if (inside(p[0], p[1], ring)) c.put("ac", p[0], top, p[1], rectYaw(rect), 1.6);
  }
}

function mosque(c: Ctx, b: RealBuilding, ring: P2[], lot: P2[] | null): void {
  const r = rng(b.seed * 2654435761 + 1), M = pick(r, MOSQUES), g = c.g, lod = c.lod;
  const base = baseOf(c, ring), rect = minRect(ring), big = rect.a * rect.b > 900;
  const h = b.height > 0 ? Math.min(b.height, 14) : big ? 9 : 7.2, top = base + h;
  const body = (c.g.fac(base, top + 1), paint(M.body, { win: Win.Mosque }));
  // the minaret: at a corner of the hall (inside it)
  const corners: [number, number][] = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
  let mp: P2 | null = null;
  const off = (q: number, s: number) => Math.max(0, 1 - s / Math.max(q, 0.1));
  for (let k = 0; k < 4 && !mp; k++) {
    const [s, t] = corners[(k + Math.floor(r() * 4)) % 4]!;
    const p = rectAt(rect, s * off(rect.a, 2.2), t * off(rect.b, 2.2));
    if (inside(p[0], p[1], ring) && distToRing(p[0], p[1], ring) > 1.3) mp = p;
  }
  const mh = (big ? 30 : 20) + r() * 8;
  if (lod === 2) {
    if (mp) g.cyl(mp[0], base, mp[1], 1.1, 0.9, mh, 5, body);
    return;
  }
  extrude(g, ring, base, top + 1, body, paint("#e8e2d4"), top);
  solidOf(c, ring, base, top + 1, rect);
  if (lod === 0) coping(g, ring, top + 1, paint(M.trim));
  // the dome on its drum
  const [cx, cz] = inside(rect.x, rect.z, ring) ? [rect.x, rect.z] : centroidOf(ring);
  const R = Math.max(2.2, Math.min(rect.b * 0.62, rect.a * 0.45, 11));
  const seg = lod === 0 ? 16 : 8;
  g.cyl(cx, top, cz, R * 1.04, R * 1.04, 1.4, seg, paint(M.body), false);
  g.dome(cx, top + 1.4, cz, R, 0.92, seg, lod === 0 ? 5 : 3, paint(M.dome, { glow: 0.22, gloss: 0.4 }));
  if (lod === 0) { g.cyl(cx, top + 1.4 + R * 0.92, cz, 0.06, 0.06, 1.4, 4, paint("#d4af37", { gloss: 0.6 }), false); }
  if (mp) {
    const sq = r() < 0.4;
    g.cyl(mp[0], base, mp[1], sq ? 1.6 : 1.25, sq ? 1.6 : 1.1, mh * 0.74, sq ? 4 : 8, paint(M.body, { win: Win.None }), false);
    g.cyl(mp[0], base + mh * 0.74, mp[1], 1.7, 1.7, 0.7, 8, paint(M.trim), true);
    if (lod === 0) g.cyl(mp[0], base + mh * 0.74 + 0.7, mp[1], 1.72, 1.72, 0.18, 8, paint("#3fd07a", { glow: 0.5 }), false);
    g.cyl(mp[0], base + mh * 0.74 + 0.7, mp[1], 0.95, 0.85, mh * 0.2, 8, paint(M.body), false);
    g.cyl(mp[0], base + mh * 0.94 + 0.7, mp[1], 1.05, 0, 3.2, 8, paint(M.dome, { gloss: 0.4 }), false);
    if (c.lod === 0) c.box(mp[0], base, mp[1], 1.3, 1.3, base + mh, 0);
    c.spots.lamps.push([mp[0] + c.ox, base + mh * 0.75, mp[1] + c.oz]);
  }
  if (lot && lod <= 1) lotWalls(c, b, lot, ring, { h: 1.4, col: M.body, trim: M.trim, gate: "#2f3a33", pillars: lod === 0 }, r);
  if (lod === 0 && c.env.trees !== false && lot) {
    const lr = minRect(lot);
    for (let k = 0; k < 3; k++) {
      const p = rectAt(lr, r() * 1.6 - 0.8, r() * 1.6 - 0.8);
      if (inside(p[0], p[1], lot) && !inside(p[0], p[1], ring) && distToRing(p[0], p[1], ring) > 1.5 && distToRing(p[0], p[1], lot) > 1.2) c.put("palm", p[0], c.env.ground(p[0] + c.ox, p[1] + c.oz), p[1], r() * 6, 6 + r() * 3);
    }
  }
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
      g.box(p[0], base, p[1] + 1.4, 0.7, 1.7, 1.1, yaw, paint(F.trim, { glow: 0.2 }));
    }
  }
  const kp = rectAt(rect, 0, -0.72), kw = Math.min(rect.a * 1.4, 14), kd = Math.min(rect.b * 0.5, 7);
  g.box(kp[0], base, kp[1], kw, 4.2, kd, yaw, (c.g.fac(base, base + 4.2), paint("#ece8de", { win: Win.Shop })));
  c.box(kp[0], base, kp[1], kw / 2, kd / 2, base + 4.2, yaw);
  g.box(kp[0], base + 3.4, kp[1], kw + 0.1, 0.8, kd + 0.1, yaw, paint(F.fascia, { glow: 0.35 }), false);
}

function canopy(c: Ctx, b: RealBuilding, ring: P2[]): void {
  if (c.lod === 2) return;
  const r = rng(b.seed + 77), g = c.g, base = baseOf(c, ring), h = 3.6 + r() * 1.4, col = paint(pick(r, ["#e9e9e4", "#c9cdd0", "#b7c4c9", "#e8e0cc"]));
  extrude(g, ring, base + h, base + h + 0.35, col, col, base + h + 0.35);
  if (c.lod === 0) {
    const rect = minRect(ring);
    for (const [s, t] of [[-0.9, -0.85], [0.9, -0.85], [0.9, 0.85], [-0.9, 0.85]] as const) {
      const p = rectAt(rect, s, t);
      if (!inside(p[0], p[1], ring)) continue;
      g.box(p[0], base, p[1], 0.22, h, 0.22, rectYaw(rect), paint("#d9d9d4"), false);
      c.box(p[0], base, p[1], 0.11, 0.11, base + h, rectYaw(rect));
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

function coop(c: Ctx, b: RealBuilding, ring: P2[], lot: P2[] | null): void {
  const r = rng(b.seed + 5), g = c.g, lod = c.lod, base = baseOf(c, ring), h = 8, top = base + h;
  if (lod === 2) return;
  extrude(g, ring, base, top + 1.2, (c.g.fac(base, top + 1.2), paint("#ece6d8", { win: Win.Shop })), paint(ROOF), top);
  solidOf(c, ring, base, top + 1.2);
  // the co-op's long green sign band over the entrance side, and shops along it
  const fwd = streetSide(c, b, ring, lot);
  for (let k = 0, n = ring.length; k < n; k++) {
    const nn = edgeNormal(ring, k);
    if (fwd && nn[0] * fwd[0] + nn[1] * fwd[1] < 0.45) continue;
    const a = ring[k]!, bb = ring[(k + 1) % n]!;
    g.wall(a[0] + nn[0] * 0.2, a[1] + nn[1] * 0.2, bb[0] + nn[0] * 0.2, bb[1] + nn[1] * 0.2, top - 2.4, top - 2.4, top - 0.6, top - 0.6, paint("#1f7a3e", { glow: 0.45 }));
    if (lod === 0) g.wall(a[0] + nn[0] * 0.25, a[1] + nn[1] * 0.25, bb[0] + nn[0] * 0.25, bb[1] + nn[1] * 0.25, top - 1.9, top - 1.9, top - 1.1, top - 1.1, paint("#f4f1e6", { glow: 0.45 }));
    if (!fwd) break;
  }
  if (lod === 0) {
    coping(g, ring, top + 1.2, paint("#2f8f52"));
    const [cx, cz] = centroidOf(ring);
    c.spots.flags.push({ x: cx + c.ox, y: top + 1.2, z: cz + c.oz, len: 7 });
    c.spots.sounds.push({ kind: "chatter", x: cx + c.ox, y: base + 1.5, z: cz + c.oz });
  }
  if (lot && lod <= 1) {
    // the forecourt: low walls round the car park in front
    lotWalls(c, b, lot, ring, { h: 0.9, col: "#d8d0bf", trim: "#2f8f52", gate: null, pillars: false }, r);
  }
}

function baqala(c: Ctx, b: RealBuilding, ring: P2[], lot: P2[] | null): void {
  const r = rng(b.seed + 13), g = c.g, lod = c.lod, base = baseOf(c, ring), top = base + 4.4;
  if (lod === 2) return;
  extrude(g, ring, base, top + 0.6, (c.g.fac(base, top + 0.6), paint(pick(r, ["#ece6d8", "#e2d6c0", "#f1ece0"]), { win: Win.Shop })), paint(ROOF), top);
  solidOf(c, ring, base, top + 0.6);
  shopSigns(c, b, ring, lot, base, r, 3.3, 1.0);
  if (lod === 0) {
    const [cx, cz] = centroidOf(ring);
    c.spots.sounds.push({ kind: "chatter", x: cx + c.ox, y: base + 1.5, z: cz + c.oz });
    const rect = minRect(ring);
    c.put("ac", rectAt(rect, 0.4, 0.3)[0], top, rectAt(rect, 0.4, 0.3)[1], rectYaw(rect), 1);
  }
}

function park(c: Ctx, b: RealBuilding, lot: P2[]): void {
  const r = rng(b.seed + 21), g = c.g, lod = c.lod;
  if (lod === 2) return;
  const gy = lot.map(([x, z]) => c.env.ground(x + c.ox, z + c.oz)), base = Math.max(...gy) + 0.06;
  const grass = inset(lot, 0.4);
  g.flat(grass, triangulate(grass), base, paint("#7d8f55"));
  lotWalls(c, b, lot, [], { h: 0.9, col: "#e9e3d3", trim: "#3f8a63", gate: null, pillars: false }, r);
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

function farm(c: Ctx, b: RealBuilding, ring: P2[], lot: P2[] | null, others: P2[][]): void {
  const r = rng(b.seed + 31), g = c.g, lod = c.lod;
  if (lod === 2) return;
  if (ring.length >= 3) {
    const base = baseOf(c, ring), top = base + 3.8, P = pick(r, VILLA_PAL);
    extrude(g, ring, base, top + 0.6, (c.g.fac(base, top + 0.6), paint(P.body, { win: Win.Villa })), paint(ROOF), top);
    solidOf(c, ring, base, top + 0.6);
    if (lod === 0) { const rect = minRect(ring); c.put("tank", rectAt(rect, 0.5, 0.4)[0], top, rectAt(rect, 0.5, 0.4)[1], 0, 1.3); }
  }
  if (!lot) return;
  lotWalls(c, b, lot, ring, { h: 2.2, col: "#cfc2a6", trim: "#bfb294", gate: "#3c4045", pillars: false }, r);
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

export function drawTile(tile: Pick<RealTile, "i" | "j"> & Partial<RealTile>, bt: BuildingTile, env: BlockEnv, lod: 0 | 1 | 2): BlockBuild {
  const ox = tile.i * TILE, oz = tile.j * TILE, c = new Ctx(ox, oz, env, lod, tile);
  // (the farms' greenhouses: the palms keep clear of them)
  const greenhouses: P2[][] = [];
  const local = bt.buildings.map(b0 => {
    let b = b0;
    const ring = b.ring.map(([x, z]) => [x - ox, z - oz] as P2), lot = b.lot ? b.lot.map(([x, z]) => [x - ox, z - oz] as P2) : null;
    if (ring.length >= 3 && shoelace(ring) > 0) ring.reverse();
    if (lot && shoelace(lot) > 0) {
      // (the files' rings are all anticlockwise; a lot that isn't is turned, its gate with it)
      lot.reverse();
      if (b.gate >= 0) b = { ...b, gate: (lot.length - 1 - b.gate + lot.length) % lot.length };
    }
    if (b.kind === "greenhouse") greenhouses.push(ring);
    return { b, ring, lot };
  });
  for (const { b, ring, lot } of local) {
    if (ring.length < 3 && b.kind !== "park") continue;
    switch (b.kind) {
      case "villa": case "diwaniya": villa(c, b, ring, lot); break;
      case "apartment": flats(c, b, ring, lot); break;
      case "commercial": plainBlock(c, b, ring, lot, b.levels >= 3 ? Win.Office : Win.Shop, OFFICE); break;
      case "tower": plainBlock(c, b, ring, lot, Win.Glass, GLASS, 1.5); break;
      case "civic": case "hospital": plainBlock(c, b, ring, lot, Win.Office, b.kind === "hospital" ? ["#f1f0ea", "#e9e7df"] : OFFICE); break;
      case "school": plainBlock(c, b, ring, lot, Win.School, ["#e2d6b8", "#d9c9a6", "#e8dcc4"]); break;
      case "mall": plainBlock(c, b, ring, lot, Win.Office, ["#e4dccb", "#d6cdb9", "#ece8de"], 1.5); break;
      case "stadium": plainBlock(c, b, ring, lot, Win.None, ["#d8d2c4", "#c9c4bb"]); break;
      case "mosque": mosque(c, b, ring, lot); break;
      case "warehouse": case "workshop": case "hangar": case "shed": shed(c, b, ring, lot); break;
      case "fuel": fuel(c, b, ring); break;
      case "canopy": canopy(c, b, ring); break;
      case "tank": tank(c, b, ring); break;
      case "greenhouse": greenhouse(c, ring); break;
      case "coop": coop(c, b, ring, lot); break;
      case "baqala": baqala(c, b, ring, lot); break;
      case "park": if (lot) park(c, b, lot); break;
      case "farm": farm(c, b, ring, lot, greenhouses); break;
      case "yard": break;
    }
  }
  // the meshes
  const group = new THREE.Group();
  group.name = `blocks ${tile.i}_${tile.j} lod${lod}`;
  group.position.set(ox, 0, oz);
  const geos: THREE.BufferGeometry[] = [];
  let triangles = 0;
  const main = c.g.geometry();
  if (main) {
    const m = new THREE.Mesh(main, facadeMaterial());
    m.castShadow = lod < 2;
    m.receiveShadow = true;
    m.name = "buildings";
    group.add(m);
    geos.push(main);
    triangles += c.g.triangles;
  }
  if (lod === 0) {
    const ig = instGeometries(), mat = propMaterial(), o = new THREE.Object3D();
    for (const kd of INST_KINDS) {
      const a = c.inst[kd], n = a.length / 6;
      if (!n) continue;
      const im = new THREE.InstancedMesh(ig[kd], mat, n);
      for (let k = 0; k < n; k++) {
        o.position.set(a[k * 6]!, a[k * 6 + 1]!, a[k * 6 + 2]!);
        o.rotation.set(0, a[k * 6 + 3]!, 0);
        o.scale.set(a[k * 6 + 4]!, a[k * 6 + 5]!, a[k * 6 + 4]!);
        o.updateMatrix();
        im.setMatrixAt(k, o.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = kd === "palm" || kd === "tree";
      im.receiveShadow = true;
      im.name = kd;
      group.add(im);
      triangles += n * instTris![kd];
    }
  }
  const solids = { boxes: new Float32Array(c.boxes), tris: new Float32Array(c.tris) };
  return {
    group, solids, spots: c.spots, triangles,
    dispose(): void {
      for (const g of geos) g.dispose();
      for (const ch of group.children) if (ch instanceof THREE.InstancedMesh) ch.dispose();
      group.removeFromParent();
    },
  };
}

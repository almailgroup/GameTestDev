/**
 * Real-size Kuwait: where the houses park. A villa fills its plot behind its wall, and the family's
 * cars stand outside it: side by side on a paved strip between the wall and the street, often under a
 * shade the household put up (a mazalla); a house with no room for that has a ramp up to its car gate.
 *
 * - `setBack`: a house with yard to spare builds its street wall a little further in, so a car fits
 *   before it (drawn that way at every level of detail, and by whoever else asks for the lot)
 * - `fronts`: the strips and ramps themselves, laid over the pavement and the kerb (the streets' own
 *   mesh stays as it is), down to the asphalt on one side and to the gate on the other
 * - `sit`: how a car's been left: nearly straight, a few of them crooked, not all as deep
 * - `occupancy`: how many of the places are taken at an hour of the day
 *
 * All in the tile's own coordinates; heights absolute. The same tile always comes out the same.
 */
import type { PackedRoad } from "../blocksBuilder";
import { lampStations } from "../life/lampPlan";
import { H, KERB_W, styleOf } from "../streets/style";
import type { RoadClass } from "../types";
import { FLAG, type RealBuilding } from "./decode";
import { park, type LifeCtx, Stood } from "./life";
import { type Geo, inside, type P2, type Paint, rgb, rng } from "./mesh";
import { edgeNormal, gatesOf, PEOPLE_GATE, POST_OUT, type Plan } from "./plan";
import { Layer } from "./textures";

const DEG = Math.PI / 180;
/** a car's length and a bit: what a strip needs between the wall and the asphalt, m */
export const STRIP = 5.45;
/** the roads a house has cars standing on the side of */
const QUIET = new Set<RoadClass>(["residential", "living_street", "unclassified", "tertiary"]);

// ---- how a car's left ---------------------------------------------------------------------------------

/** how a car stands in its place: turned off the straight, off the middle, this much deeper or shallower (all m, radians), its front wheels turned, tail in first */
export interface Sit { yaw: number; along: number; deep: number; steer: number; back: boolean }

/** `loose`: 1 a street's, less a marked lot's */
export function sit(r: () => number, loose = 1): Sit {
  const q = r(), sign = r() < 0.5 ? -1 : 1;
  // (nearly all within 3° of straight, one in ten 5–10° off, now and then one that's plainly badly parked)
  const near = Math.max(-3, Math.min(3, (r() + r() + r() - 1.5) * 3));
  const yaw = q < 0.03 * loose ? sign * (9 + r() * 4) : q < 0.13 * loose ? sign * (5 + r() * 5) : near * (0.4 + 0.6 * loose);
  return {
    yaw: yaw * DEG, along: (r() + r() - 1) * 0.24 * loose + (q < 0.03 * loose ? sign * 0.25 : 0), deep: Math.pow(r(), 1.3) * 0.8 * loose,
    steer: r() < 0.3 ? (r() < 0.5 ? -1 : 1) * (8 + r() * 20) * DEG : 0, back: r() < 0.34,
  };
}

/** what share of a kind of place is taken, by the hour (hour, share, …) */
const TAKEN = {
  // (out at work and at school till the afternoon, in for the night)
  home: [0, 1, 6, 0.97, 8, 0.66, 10, 0.55, 13, 0.6, 15.5, 0.76, 18, 0.74, 20, 0.86, 22.5, 1, 24, 1],
  // (the shops: slow till ten, a lull at lunch, busiest in the evening)
  shop: [0, 0.3, 6, 0.2, 9, 0.5, 12, 0.72, 15, 0.55, 18, 0.85, 20.5, 1, 22.5, 0.8, 24, 0.3],
  // (before a diwaniya: from after sunset till past midnight)
  guests: [0, 0.6, 1.5, 0.1, 16.5, 0.12, 19.5, 0.75, 21, 1, 23, 0.9, 24, 0.6],
  // (the workshops': by day)
  work: [0, 0.35, 6, 0.35, 9, 0.9, 13, 0.8, 18, 1, 21, 0.5, 24, 0.35],
  // (the mosque's and the co-op's own lots, empty at night)
  lot: [0, 0.08, 4.5, 0.2, 9, 0.5, 12, 0.85, 15, 0.6, 18.5, 1, 21, 0.85, 24, 0.08],
} as const;
export type Taking = keyof typeof TAKEN;
/** how much of a kind of place is taken at an hour (0 … 24) */
export function occupancy(kind: string, hour: number): number {
  const t = TAKEN[kind in TAKEN ? kind as Taking : "home"], h = ((hour % 24) + 24) % 24;
  for (let k = 2; k < t.length; k += 2) if (h <= t[k]!) return t[k - 1]! + (t[k + 1]! - t[k - 1]!) * ((h - t[k - 2]!) / (t[k]! - t[k - 2]!));
  return 1;
}

// ---- the kerbs ---------------------------------------------------------------------------------------------

/** the nearest street to a point: how far its asphalt's edge is (less than 0: on it), its level and its way there, how far along it the nearest junction is */
export interface NearKerb { gap: number; y: number; tx: number; tz: number; end: number; road: PackedRoad }

const CELL = 24, cellOf = (x: number, z: number): number => Math.floor(x / CELL) * 100003 + Math.floor(z / CELL);
/** a road's edge is looked for this far off, m */
const REACH = 24;

/** a tile's roads by square, for how far their kerbs are and where their lamps stand */
export class Kerbs {
  private readonly segs = new Map<number, number[]>();
  private readonly S: { r: PackedRoad; ax: number; az: number; bx: number; bz: number; ya: number; yb: number; s: number; l: number; len: number }[] = [];
  readonly lamps: P2[] = [];
  /** where a speed limit's sign may stand */
  readonly signs: P2[] = [];

  constructor(roads: readonly PackedRoad[], ox: number, oz: number, mobile: boolean) {
    for (const r of roads) {
      if (!r.flat) continue;
      let len = 0;
      for (let k = 1; k < r.pts.length; k++) len += Math.hypot(r.pts[k]![0] - r.pts[k - 1]![0], r.pts[k]![1] - r.pts[k - 1]![1]);
      const lamps = r.urban ? lampStations(r, len, r.phase, mobile) : [];
      let s = 0;
      for (let k = 1; k < r.pts.length; k++) {
        const ax = r.pts[k - 1]![0] - ox, az = r.pts[k - 1]![1] - oz, bx = r.pts[k]![0] - ox, bz = r.pts[k]![1] - oz, l = Math.hypot(bx - ax, bz - az), m = r.width / 2 + REACH;
        if (l < 1e-6) continue;
        const id = this.S.length;
        this.S.push({ r, ax, az, bx, bz, ya: r.ys[k - 1]!, yb: r.ys[k]!, s, l, len });
        for (let a = Math.floor((Math.min(ax, bx) - m) / CELL); a <= Math.floor((Math.max(ax, bx) + m) / CELL); a++) for (let b = Math.floor((Math.min(az, bz) - m) / CELL); b <= Math.floor((Math.max(az, bz) + m) / CELL); b++) {
          const key = a * 100003 + b;
          (this.segs.get(key) ?? this.segs.set(key, []).get(key)!).push(id);
        }
        // (life/roads.ts lampPosts)
        const by = (list: P2[], q: number, off: number): void => { if (q >= s && q < s + l) { const t = (q - s) / l; list.push([ax + (bx - ax) * t - ((bz - az) / l) * off, az + (bz - az) * t + ((bx - ax) / l) * off]); } };
        for (const q of lamps) by(this.lamps, q.s, (r.width / 2 + KERB_W + 0.12) * q.side);
        // (roadside/plan.ts: 40 m in from a junction, on the right)
        if (len >= 70 && r.ja) by(this.signs, 40, r.width / 2 + KERB_W + 0.6);
        if (len >= 70 && r.jb && !r.oneWay) by(this.signs, len - 40, -(r.width / 2 + KERB_W + 0.6));
        s += l;
      }
    }
  }

  near(x: number, z: number): NearKerb | null {
    let best = REACH, at = -1, bt = 0, round = false;
    for (const id of this.segs.get(cellOf(x, z)) ?? []) {
      const q = this.S[id]!, dx = q.bx - q.ax, dz = q.bz - q.az, t = Math.max(0, Math.min(1, ((x - q.ax) * dx + (z - q.az) * dz) / (q.l * q.l)));
      const d = Math.hypot(q.ax + dx * t - x, q.az + dz * t - z) - q.r.width / 2;
      if (d < best) { best = d; at = id; bt = t; round = false; }
      // (a dead end's turning circle, wider than its street)
      for (const [r, k] of [[q.r.ca, 0], [q.r.cb, 1]] as const) if (r && (k ? q.s + q.l > q.len - 0.01 : q.s < 0.01)) {
        const c = Math.hypot((k ? q.bx : q.ax) - x, (k ? q.bz : q.az) - z) - r;
        if (c < best) { best = c; at = id; bt = k; round = true; }
      }
    }
    if (at < 0) return null;
    const q = this.S[at]!, s = q.s + q.l * bt;
    return { gap: best, y: q.ya + (q.yb - q.ya) * bt, tx: (q.bx - q.ax) / q.l, tz: (q.bz - q.az) / q.l, end: round ? 0 : Math.min(q.r.ja ? s : Infinity, q.r.jb ? q.len - s : Infinity), road: q.r };
  }
}

// ---- the walls, moved in -----------------------------------------------------------------------------------

/**
 * A house's lot with its street wall a metre or two further in, so that a car stands clear of the
 * road before it (null: it stays as it is: there's room already, too little yard, or the household
 * wanted the yard). `gap`: how far a point is from the nearest road's edge; `yards`: what else stands
 * in the lot (a diwaniya). Local or world coordinates, all the same ones.
 */
export function setBack(b: Pick<RealBuilding, "kind" | "flags" | "gate" | "seed">, ring: P2[], lot: P2[] | null, gap: (x: number, z: number) => number, yards: readonly P2[][] = []): P2[] | null {
  if (b.kind !== "villa" || !lot || b.gate < 0 || lot.length < 3 || ring.length < 3 || b.flags & FLAG.EMPTY) return null;
  const n = lot.length, e = b.gate, A = lot[e]!, B = lot[(e + 1) % n]!, L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  if (L < 8) return null;
  const r = rng(Math.imul(b.seed, 2246822519) + 101), keen = r(), want = 5.75 + r() * 0.75;
  if (keen > (b.flags & FLAG.CARPORT ? 0.62 : 0.86)) return null;
  const [nx, nz] = edgeNormal(lot, e), ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L;
  let g0 = Infinity, g1 = -Infinity;
  for (const t of [0.12, 0.5, 0.88]) { const g = gap(A[0] + ux * L * t, A[1] + uz * L * t); g0 = Math.min(g0, g); g1 = Math.max(g1, g); }
  if (g0 >= 5.6 || g0 < 2.4 || g1 - g0 > 1.4) return null;
  /** how far in from the wall's line a point is */
  const deep = (p: P2): number => -((p[0] - A[0]) * nx + (p[1] - A[1]) * nz);
  let yard = Infinity;
  for (const p of ring) yard = Math.min(yard, deep(p));
  // (the house keeps 1.5 m before its door)
  const s = Math.min(want - g0, yard - 1.5);
  if (g0 + s < STRIP + 0.1 || s > 3.4 || s < 0.2) return null;
  for (const y of yards) if (y !== ring && y.some(p => inside(p[0], p[1], lot) && deep(p) < s + 0.35)) return null;
  // the side walls, shorter by as much: along their own lines
  const P = lot[(e + n - 1) % n]!, Q = lot[(e + 2) % n]!, dp = deep(P), dq = deep(Q);
  if (dp < s + 3 || dq < s + 3) return null;
  const a: P2 = [A[0] + (P[0] - A[0]) * (s / dp), A[1] + (P[1] - A[1]) * (s / dp)], bb: P2 = [B[0] + (Q[0] - B[0]) * (s / dq), B[1] + (Q[1] - B[1]) * (s / dq)];
  if (Math.hypot(bb[0] - a[0], bb[1] - a[1]) < 7 || (bb[0] - a[0]) * ux + (bb[1] - a[1]) * uz < 7) return null;
  const out = lot.slice();
  out[e] = a; out[(e + 1) % n] = bb;
  // (a lot with a bend in it: the wall mustn't cut through the house)
  return ring.every(p => inside(p[0], p[1], out)) ? out : null;
}

// ---- the strips --------------------------------------------------------------------------------------------

/** what the drawing gives (draw.ts Ctx) */
export interface ParkCtx extends LifeCtx {
  g: Geo;
  /** where a diwaniya's guests come through a lot's wall */
  readonly guests: { x: number; z: number; nx: number; nz: number; lot: P2[] }[];
  /** the strips' ground (world, 9 numbers a triangle): what wheels and feet stand on */
  readonly pads: number[];
  stood: Stood;
}

/** a surface a household laid before its wall */
const FLOORS: readonly { col: string; layer: Layer; p: number }[] = [
  { col: "#b9b6ae", layer: Layer.Paving, p: 0.26 }, { col: "#b3715a", layer: Layer.Paving, p: 0.15 }, { col: "#8d8b88", layer: Layer.Paving, p: 0.1 }, { col: "#d3c3a2", layer: Layer.Paving, p: 0.14 },
  { col: "#cfc3ae", layer: Layer.FloorTile, p: 0.1 }, { col: "#c98f74", layer: Layer.SmallTile, p: 0.06 }, { col: "#b5b1a7", layer: Layer.Concrete, p: 0.12 }, { col: "#bdb2a0", layer: Layer.Concrete, p: 0.07 },
];
const CONCRETE = "#aca79c";
const CLOTHS = ["#e8e0cc", "#6d8576", "#c9b190", "#a9b7c4", "#d9d3c4", "#7f98ab", "#b9a88a"] as const;
const PAINTS = new Map<string, Paint>();
const paint = (col: string, layer: Layer = Layer.Plain, seed = 0, gloss = 0): Paint => {
  const key = `${col}|${layer}|${seed}|${gloss}`;
  let p = PAINTS.get(key);
  if (!p) { if (PAINTS.size > 4000) PAINTS.clear(); PAINTS.set(key, p = { col: rgb(col), layer, seed, gloss }); }
  return p;
};

/** how far a ramp reaches out over the asphalt from its edge, m */
const TOE = 0.6;
/** a strip's thickness where it's over the ground, over the pavement, m */
const OVER = 0.05, ON = 0.033;
/** a pavement's width at the most: past a bigger street's corner a little one's is as wide as that one's, m */
const WIDEST = 3;
/** never nearer a junction than this, m */
const CORNER = 12.5;

/** a line across a strip, from the wall out: how far along the wall it is, how far the asphalt is, the street's level there, its pavement's outer edge from the asphalt, and how long the slope from there to the ground is */
interface Col { s: number; D: number; y: number; edge: number; fall: number }

/** a house's front: a strip along (part of) its wall, or a ramp up to its gate */
export interface Front { kind: "strip" | "deep" | "ramp"; s0: number; s1: number; depth: number }

/**
 * The strip before a house's wall, its cars and its shade; or the ramp to its car gate. Returns what
 * it laid (null: nothing: a busy road, a corner, no room).
 */
export function front(c: ParkCtx, p: Plan, kerbs: Kerbs): Front | null {
  const lot = p.lot;
  if (!lot || p.gate < 0 || p.b.flags & FLAG.EMPTY) return null;
  const a = lot[p.gate]!, b = lot[(p.gate + 1) % lot.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 5) return null;
  const u: P2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], w = edgeNormal(lot, p.gate), G = gatesOf(p), r = rng(Math.imul(p.b.seed, 3266489917) + 211), mobile = !!c.env.mobile;
  const W = (s: number, m: number): P2 => [a[0] + u[0] * s + w[0] * m, a[1] + u[1] * s + w[1] * m];
  const ground = (q: P2): number => c.env.ground(q[0] + c.ox, q[1] + c.oz);
  let road: PackedRoad | null = null;
  const colAt = (s: number): Col | null => {
    let m = 0, k: NearKerb | null = null;
    for (let i = 0; i < 9; i++) {
      const q = W(s, m);
      k = kerbs.near(q[0], q[1]);
      if (!k || m > 15) return null;
      // (hard by a lane)
      if (!QUIET.has(k.road.cls) && k.gap < styleOf(k.road.cls).side + KERB_W + 0.4) return null;
      if (k.gap < 0.02) break;
      m += k.gap;
    }
    if (!k || k.gap > 0.05 || !k.road.urban || k.road.roundabout || !QUIET.has(k.road.cls) || k.end < CORNER || Math.abs(k.tx * w[0] + k.tz * w[1]) > 0.3) return null;
    if (road && k.road !== road && k.road.cls !== road.cls) return null;
    road ??= k.road;
    const edge = Math.max(WIDEST, styleOf(k.road.cls).side) + KERB_W + 0.03, room = m - edge - 0.05, h = k.y + H.road + H.raised + ON - OVER, step = Math.max(Math.abs(h - ground(W(s, 0))), Math.abs(h - ground(W(s, Math.max(0, room)))));
    const fall = Math.max(0.35, Math.min(room, Math.max(1.3, step * 5)));
    // (a plot well above the street, or below it)
    return step > fall * 0.32 + 0.06 ? null : { s, D: m, y: k.y, edge, fall };
  };
  // the longest run of the wall with a quiet street before it
  const n = Math.max(2, Math.ceil(L / 2.5)), all = Array.from({ length: n + 1 }, (_, i) => colAt((L * i) / n));
  let i0 = -1, i1 = -1;
  for (let i = 0, from = 0; i <= n + 1; i++) if (i > n || !all[i] || (i > from && Math.abs(all[i]!.D - all[i - 1]!.D) > 1.2)) { if (i - 1 - from > i1 - i0 && i > from) { i0 = from; i1 = i - 1; } from = i <= n && all[i] ? i : i + 1; }
  if (i0 < 0 || i1 <= i0) return null;
  const run = all.slice(i0, i1 + 1) as Col[], s0 = run[0]!.s, s1 = run[run.length - 1]!.s;
  let D0 = Infinity, D1 = 0;
  for (const q of run) { D0 = Math.min(D0, q.D); D1 = Math.max(D1, q.D); }
  if (D0 < 2.2 || D1 > 14) return null;
  const car: [number, number] | null = G?.car ? [G.car[0] * L, G.car[1] * L] : null, door = G?.door ? (G.door[0] + G.door[1]) / 2 * L : null;
  const kind: Front["kind"] | null = D0 >= STRIP && s1 - s0 >= 5.5 ? (D1 > 9.6 ? "deep" : "strip") : car && car[0] - 0.3 >= s0 && car[1] + 0.3 <= s1 ? "ramp" : null;
  if (!kind) return null;

  /** the surface's height `m` out from the wall */
  const yAt = (k: Col, m: number): number => {
    const q = k.D - m, low = ground(W(k.s, m)) + OVER, top = k.y + H.road + H.kerb + 0.026, over = k.y + H.road + H.raised + ON;
    if (q <= -TOE) return k.y + H.road - 0.012;
    if (q < 0) return top + (k.y + H.road - 0.012 - top) * (-q / TOE);
    if (q < KERB_W + 0.05) return top;
    if (q <= k.edge + 0.05) return over;
    const t = (q - k.edge - 0.05) / k.fall;
    return Math.max(low, t >= 1 ? low : over + (low - over) * t);
  };
  const lerpCol = (s: number): Col => {
    let i = 1;
    while (i < run.length - 1 && run[i]!.s < s) i++;
    const A = run[i - 1]!, B = run[i]!, t = Math.max(0, Math.min(1, (s - A.s) / (B.s - A.s || 1)));
    return { s, D: A.D + (B.D - A.D) * t, y: A.y + (B.y - A.y) * t, edge: A.edge, fall: A.fall + (B.fall - A.fall) * t };
  };

  // ---- the surface
  let at = r(), floor = FLOORS[0]!;
  for (const q of FLOORS) { if ((at -= q.p) < 0) { floor = q; break; } }
  const seed = p.b.seed & 255, top = paint(floor.col, floor.layer, seed), edgeP = paint(CONCRETE, Layer.Concrete, seed), grate = paint("#3b3f41", Layer.Metal, 0, 0.2), side = paint(CONCRETE, Layer.Concrete);
  const deep = kind === "deep" ? 6.1 + r() * 0.5 : Infinity;
  // (the way across to the road: the whole front's, or the car gate's width; a deep front with no gate for cars has it somewhere along)
  const mid = car ? (car[0] + car[1]) / 2 : s0 + 2.2 + r() * Math.max(0, s1 - s0 - 4.4), half = car ? (car[1] - car[0]) / 2 + 0.3 : 1.9;
  const way: [number, number] = kind === "strip" ? [s0, s1] : [Math.max(s0, mid - half), Math.min(s1, mid + half)];
  const from = kind === "ramp" ? way[0] : s0, to = kind === "ramp" ? way[1] : s1;
  // the bays along it: evenly pitched, and slid along till as many as can be are clear of the gates
  const pitch = 2.8 + r() * 0.3, keep: [number, number][] = [];
  if (car) keep.push([car[0] - 0.15, car[1] + 0.15]);
  if (door !== null) keep.push([door - PEOPLE_GATE / 2 - 0.2, door + PEOPLE_GATE / 2 + 0.2]);
  for (const d of c.guests) if (d.lot === lot) { const t = (d.x - a[0]) * u[0] + (d.z - a[1]) * u[1]; keep.push([t - 1.3, t + 1.3]); }
  if (kind === "deep") keep.push([way[0] - 0.1, way[1] + 0.1]);
  const clear = (s: number): boolean => s - 1.12 >= from + 0.05 && s + 1.12 <= to - 0.05 && !keep.some(q => s + 1.12 > q[0] && s - 1.12 < q[1]);
  let bays: number[] = [], off = 0;
  if (kind !== "ramp") for (let q = 0, o0 = r() * pitch; q < 10; q++) {
    const o = from + ((o0 + (q * pitch) / 10) % pitch) - pitch, l: number[] = [];
    for (let s = o + pitch / 2; s < to; s += pitch) if (clear(s)) l.push(s);
    if (l.length > bays.length) { bays = l; off = o; }
  }

  // the lines across it: at its ends and its gates' edges, and between them wherever it bends
  const drain = !!car && r() < 0.6;
  const cuts = [from, to, ...(kind === "deep" ? way : []), ...(drain ? car! : [])].filter(s => s >= from - 1e-6 && s <= to + 1e-6).sort((x, y) => x - y).filter((s, k, l) => !k || s - l[k - 1]! > 0.02);
  const long = Math.min(D1, deep) - run[0]!.fall - run[0]!.edge > 2.4;
  /** how far out each line's corners are */
  const stops = (k: Col, out: boolean): number[] => {
    const end = Math.min(k.D - k.edge - 0.05, deep), B = Math.max(0.5, end - k.fall), l = drain ? [0, 0.16, 0.38] : [0];
    if (kind === "deep") { l.push(deep * 0.5, deep); if (!out) return l; }
    else if (long) l.push(B * 0.5 + 0.2);
    const b0 = Math.max(l[l.length - 1]! + 0.1, k.D - k.edge - 0.05 - k.fall), b1 = Math.max(b0 + 0.05, k.D - k.edge - 0.05);
    l.push(b0, b1, Math.max(b1 + 0.05, k.D - KERB_W - 0.05), Math.max(b1 + 0.1, k.D), k.D + TOE);
    return l;
  };
  const lines: Col[] = [];
  const split = (x: Col, y: Col, n: number): void => {
    if (n > 0 && y.s - x.s > 2.6) {
      const m = lerpCol((x.s + y.s) / 2), sx = stops(x, true), sy = stops(y, true), sm = stops(m, true);
      if (sm.some((q, k) => Math.abs(yAt(m, q) - (yAt(x, sx[k]!) + yAt(y, sy[k]!)) / 2) > 0.015 || Math.abs(q - (sx[k]! + sy[k]!) / 2) > 0.05)) { split(x, m, n - 1); lines.push(m); split(m, y, n - 1); }
    }
  };
  cuts.forEach((s, k) => { const q = lerpCol(s); if (k) split(lines[lines.length - 1]!, q, 3); lines.push(q); });
  type V = [number, number, number];
  const at3 = (k: Col, m: number): V => { const q = W(k.s, m); return [q[0], yAt(k, m), q[1]]; };
  const lay = (A: V, B: V, C: V, D: V, sa: number, sb: number, m0: number, m1: number, P: Paint): void => {
    // (its slope, across: the kerb's ramp catches the light)
    const run2 = m1 - m0 || 1, dy = ((D[1] + C[1]) - (A[1] + B[1])) / 2, l = Math.hypot(run2, dy), nn: V = [(-dy / l) * w[0], run2 / l, (-dy / l) * w[1]];
    c.g.floor(A, B, C, D, [sa, m0], [sb, m1], nn, P, bays.length ? off - from + 40 : 0, bays.length ? pitch : 0);
    for (const t of [[A, D, C], [A, C, B]]) for (const v of t) c.pads.push(v[0] + c.ox, v[1], v[2] + c.oz);
  };
  /** its edge, down to what's under it */
  const skirt = (x: V, y: V): void => c.g.wall(x[0], x[2], y[0], y[2], x[1] - 0.34, y[1] - 0.34, x[1], y[1], side);
  for (let k = 0; k + 1 < lines.length; k++) {
    const A = lines[k]!, B = lines[k + 1]!, ms = (A.s + B.s) / 2, out = ms > way[0] && ms < way[1], sa = stops(A, out), sb = stops(B, out), inGate = drain && ms > car![0] && ms < car![1];
    for (let q = 0; q + 1 < sa.length; q++) {
      const ramp = q >= sa.length - 3 && out, P = inGate && q === 1 ? grate : ramp || (kind === "ramp" && floor.layer !== Layer.Paving) ? edgeP : top;
      lay(at3(A, sa[q]!), at3(B, sb[q]!), at3(B, sb[q + 1]!), at3(A, sa[q + 1]!), A.s - from + 40, B.s - from + 40, (sa[q]! + sb[q]!) / 2, (sa[q + 1]! + sb[q + 1]!) / 2, P);
    }
    if (!out) skirt(at3(B, deep), at3(A, deep));
  }
  // (into the gateways, to meet the yard's paving)
  for (const g of [car, G?.door ? [G.door[0] * L, G.door[1] * L] as [number, number] : null]) if (g && g[0] >= from - 0.05 && g[1] <= to + 0.05) {
    const A = lerpCol(g[0]), B = lerpCol(g[1]), on = (k: Col): V => { const q = W(k.s, 0.01), v = at3(k, 0.01); return [q[0], v[1] + 0.002, q[1]]; };
    // (no steeper than a car takes, however much higher the pavement is)
    const deepIn = Math.min(1.3, Math.max(0.3, 5 * Math.max(on(A)[1] - ground(W(A.s, -0.3)) - OVER, on(B)[1] - ground(W(B.s, -0.3)) - OVER))), low = (k: Col): V => { const q = W(k.s, -deepIn); return [q[0], ground(q) + OVER + 0.004, q[1]]; };
    lay(low(A), low(B), on(B), on(A), g[0] - from + 40, g[1] - from + 40, -deepIn, 0, kind === "ramp" ? edgeP : top);
    if (deepIn > 0.4) { skirt(on(A), low(A)); skirt(low(B), on(B)); }
  }
  // (its ends)
  for (const [k, turn, out] of [[lines[0]!, 1, kind !== "deep" || way[0] - from < 0.03], [lines[lines.length - 1]!, -1, kind !== "deep" || to - way[1] < 0.03], ...(kind === "deep" ? [[lerpCol(way[0]), 1, true], [lerpCol(way[1]), -1, true]] as const : [])] as [Col, number, boolean][]) {
    const l = stops(k, out);
    for (let q = 0; q + 1 < l.length; q++) { const x = at3(k, l[q]!), y = at3(k, l[q + 1]!); if (turn > 0) skirt(y, x); else skirt(x, y); }
  }
  const mid2 = lerpCol((from + to) / 2);
  const got: Front = { kind, s0: from, s1: to, depth: kind === "deep" ? deep : D0 };
  // (nobody leaves a car along the kerb across it)
  { const d = kind === "deep" ? mid2.D : D1, q = W((way[0] + way[1]) / 2, d / 2); c.stood.keep(q[0], q[1], (way[1] - way[0]) / 2, d / 2 + 0.3, Math.atan2(w[0], w[1])); }
  if (kind === "deep") { const q = W((from + to) / 2, deep / 2); c.stood.keep(q[0], q[1], (to - from) / 2, deep / 2, Math.atan2(w[0], w[1])); }
  if (!bays.length) return got;

  // ---- a shade over some of it
  const yaw = Math.atan2(w[0], w[1]), y0 = (s: number, m: number): number => yAt(lerpCol(s), m), D = kind === "deep" ? deep : D0;
  const runs: number[][] = [];
  for (const s of bays) { const l = runs[runs.length - 1]; if (l && s - l[l.length - 1]! < pitch * 1.01) l.push(s); else runs.push([s]); }
  runs.sort((x, y) => y.length - x.length);
  const under = runs[0]!, shaded = r() < 0.42 && under.length >= 1;
  if (shaded) {
    const k = Math.min(under.length, 2 + Math.floor(r() * 3)), i = Math.floor(r() * (under.length - k + 1)), a0 = under[i]! - pitch / 2, a1 = under[i + k - 1]! + pitch / 2;
    mazalla(c, { W, w, u, yaw, y: y0, ground, s0: Math.max(from + 0.1, a0), s1: Math.min(to - 0.1, a1), bays: k, depth: Math.min(5.1, D - 0.55), kind: Math.floor(r() * 3), cloth: CLOTHS[Math.floor(r() * CLOTHS.length)]! });
  }

  // ---- the cars: a household's two to five, the ones by the door first
  const most = Math.min(bays.length, 1 + Math.floor(r() * 2.6) + (L > 17 ? 1 : 0) + (p.b.flags & FLAG.DIWANIYA ? 1 : 0)), to0 = door ?? (from + to) / 2;
  const order = bays.map(s => ({ s, k: Math.abs(s - to0) + r() * 7 })).sort((x, y) => x.k - y.k);
  let stood = 0, cover = r() < 0.018;
  for (const { s } of order) {
    if (stood >= most) break;
    // (a tight one stands a little over the ramp; the shorter cars fit where the longer don't: `long`)
    const room = D + 0.12 - 0.32 - 5.1;
    for (let t = 0; t < 4; t++) {
      const q = sit(r, 1 - t * 0.3), m = 0.32 + 2.55 + Math.max(0, Math.min(room, q.deep)), P = W(s + q.along, m), y = (y0(s, m - 1.4) + y0(s, m + 1.4)) / 2, turn = yaw + (q.back ? 0 : Math.PI) + q.yaw, long = 2 * Math.min(m - 0.24, D + 0.16 - m);
      if (long < 4.6 || !c.stood.free(P[0], P[1], 1.02, Math.min(2.7, long / 2), turn, 0.1)) continue;
      if (cover) { sheet(c, P, y, turn); cover = false; c.stood.add(P[0], P[1], 1.02, 2.6, turn); }
      else park(c, P[0], y, P[1], turn, "home", { steer: q.steer, stay: r(), long });
      stood++;
      break;
    }
  }
  if (!mobile) trimmings(c, { W, yaw, y: y0, from, to, door, D, r, bays, pitch });
  return got;
}

// ---- what stands on them -----------------------------------------------------------------------------------

interface Shade { W: (s: number, m: number) => P2; w: P2; u: P2; yaw: number; y: (s: number, m: number) => number; ground: (q: P2) => number; s0: number; s1: number; bays: number; depth: number; kind: number; cloth: string }

/** a straight bar from a to b, `t` thick */
function bar(g: Geo, a: [number, number, number], b: [number, number, number], t: number, p: Paint): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1e-6, h = t / 2, sx = (-dz / l) * h, sz = (dx / l) * h;
  void dy;
  const c = (q: [number, number, number], s: number, v: number): [number, number, number] => [q[0] + sx * s, q[1] + v * h, q[2] + sz * s];
  const n1: [number, number, number] = [sx / h, 0, sz / h], n2: [number, number, number] = [-sx / h, 0, -sz / h];
  g.quad(c(a, 1, -1), c(b, 1, -1), c(b, 1, 1), c(a, 1, 1), n1, p);
  g.quad(c(b, -1, -1), c(a, -1, -1), c(a, -1, 1), c(b, -1, 1), n2, p);
  g.quad(c(a, 1, 1), c(b, 1, 1), c(b, -1, 1), c(a, -1, 1), [0, 1, 0], p);
  g.quad(c(a, -1, -1), c(b, -1, -1), c(b, 1, -1), c(a, 1, -1), [0, -1, 0], p);
}

/**
 * A mazalla over a strip's bays, of three sorts: cloth hung from arms that reach out from posts at the
 * wall; corrugated sheet laid on posts at both ends; cloth in shallow vaults over a frame. Its posts
 * are solid, and stand between the bays.
 */
function mazalla(c: ParkCtx, o: Shade): void {
  const { W, s0, s1, depth, yaw } = o, g = c.g, n = o.bays, mobile = !!c.env.mobile;
  let hi = -Infinity;
  for (const s of [s0, (s0 + s1) / 2, s1]) for (const m of [0.2, depth]) hi = Math.max(hi, o.y(s, m));
  const post = paint(o.kind === 1 ? "#8f9496" : "#e6e4dc", Layer.Plain, 0, 0.15), cloth = paint(o.cloth, Layer.Weave), roof = hi + 2.55;
  const P3 = (s: number, m: number, y: number): [number, number, number] => { const q = W(s, m); return [q[0], y, q[1]]; };
  const stand = (s: number, m: number, top: number, t = 0.11): void => {
    const q = W(s, m), foot = o.ground(q) - 0.3;
    g.box(q[0], foot, q[1], t, top - foot, t, yaw, post, true);
    c.box(q[0], foot, q[1], t / 2 + 0.01, t / 2 + 0.01, top, yaw);
    c.stood.add(q[0], q[1], t / 2 + 0.02, t / 2 + 0.02, yaw);
    if (!mobile) g.box(q[0], o.y(s, m) - 0.02, q[1], 0.26, 0.045, 0.26, yaw, post);
  };
  const S = Array.from({ length: n + 1 }, (_, k) => s0 + ((s1 - s0) * k) / n);
  if (o.kind === 0) {
    // cloth on arms: higher at the street, sagging between them
    for (const s of S) {
      stand(s, 0.2, roof + 0.55);
      bar(g, P3(s, 0.2, roof - 0.05), P3(s, depth, roof + 0.3), 0.08, post);
      if (!mobile) bar(g, P3(s, 0.2, roof + 0.5), P3(s, depth * 0.62, roof + 0.2), 0.035, post);
    }
    for (let k = 0; k < n; k++) {
      const a = S[k]!, b = S[k + 1]!, m = (a + b) / 2, M = [0.12, depth * 0.5, depth + 0.1], Y = [roof - 0.02, roof + 0.18, roof + 0.36], sag = 0.2;
      for (let q = 0; q < 2; q++) {
        g.quad(P3(m, M[q]!, Y[q]! - sag), P3(a, M[q]!, Y[q]!), P3(a, M[q + 1]!, Y[q + 1]!), P3(m, M[q + 1]!, Y[q + 1]! - sag), [0, 1, 0], cloth);
        g.quad(P3(b, M[q]!, Y[q]!), P3(m, M[q]!, Y[q]! - sag), P3(m, M[q + 1]!, Y[q + 1]! - sag), P3(b, M[q + 1]!, Y[q + 1]!), [0, 1, 0], cloth);
      }
    }
  } else if (o.kind === 1) {
    // corrugated sheet, falling to the street
    const lay = (m: number): number => roof + 0.32 - (m / depth) * 0.22, sheet = paint(o.bays % 2 ? "#c3c8c9" : "#d8d2c2", Layer.Metal, 0, 0.2);
    const every = n > 2 ? 2 : 1;
    for (let k = 0; k <= n; k++) if (k % every === 0 || k === n) for (const m of [0.2, depth - 0.15]) stand(S[k]!, m, lay(m) - 0.1, 0.1);
    for (const m of [0.2, depth - 0.15]) bar(g, P3(s0 - 0.1, m, lay(m) - 0.135), P3(s1 + 0.1, m, lay(m) - 0.135), 0.1, post);
    const A = P3(s0 - 0.2, 0.05, lay(0.05)), B = P3(s1 + 0.2, 0.05, lay(0.05)), C = P3(s1 + 0.2, depth + 0.1, lay(depth + 0.1)), E = P3(s0 - 0.2, depth + 0.1, lay(depth + 0.1));
    g.quad(E, C, B, A, [0, 1, 0], sheet);
    g.quad([A[0], A[1] - 0.05, A[2]], [B[0], B[1] - 0.05, B[2]], [C[0], C[1] - 0.05, C[2]], [E[0], E[1] - 0.05, E[2]], [0, -1, 0], sheet);
    g.wall(E[0], E[2], C[0], C[2], E[1] - 0.14, C[1] - 0.14, E[1] + 0.02, C[1] + 0.02, post);
  } else {
    // vaults of cloth over a frame
    for (const s of [s0, ...(n > 2 ? [S[Math.round(n / 2)]!] : []), s1]) for (const m of [0.2, depth - 0.2]) stand(s, m, roof, 0.1);
    for (const m of [0.2, depth - 0.2]) bar(g, P3(s0, m, roof), P3(s1, m, roof), 0.08, post);
    for (const s of S) bar(g, P3(s, 0.2, roof), P3(s, depth - 0.2, roof), 0.07, post);
    const q = mobile ? 2 : 4;
    for (let k = 0; k < n; k++) for (let i = 0; i < q; i++) {
      const t0 = i / q, t1 = (i + 1) / q, a = S[k]! + (S[k + 1]! - S[k]!) * t0, b = S[k]! + (S[k + 1]! - S[k]!) * t1, ya = roof + 0.05 + Math.sin(t0 * Math.PI) * 0.42, yb = roof + 0.05 + Math.sin(t1 * Math.PI) * 0.42;
      const sl = (yb - ya) / (b - a), l = Math.hypot(1, sl);
      g.quad(P3(b, 0.05, yb), P3(a, 0.05, ya), P3(a, depth, ya), P3(b, depth, yb), [(-sl / l) * o.u[0], 1 / l, (-sl / l) * o.u[1]], cloth);
    }
  }
}

/** what people put out by the street: pots by the door, posts that keep their own place free */
function trimmings(c: ParkCtx, o: { W: (s: number, m: number) => P2; yaw: number; y: (s: number, m: number) => number; from: number; to: number; door: number | null; D: number; r: () => number; bays: number[]; pitch: number }): void {
  const { W, r, y, yaw } = o, g = c.g, under = (q: P2): number => c.env.ground(q[0] + c.ox, q[1] + c.oz) - 0.3;
  if (o.door !== null && r() < 0.3) {
    const pot = paint(["#b9714d", "#d9d3c4", "#6b6f72", "#c9b48b"][Math.floor(r() * 4)]!, Layer.Concrete), leaf = paint("#5f7440");
    for (const s of [o.door - PEOPLE_GATE / 2 - POST_OUT, o.door + PEOPLE_GATE / 2 + POST_OUT]) {
      const q = W(s, 0.42), b = y(s, 0.42) - 0.02;
      if (s < o.from + 0.3 || s > o.to - 0.3 || !c.stood.free(q[0], q[1], 0.2, 0.2, yaw, 0.03)) continue;
      g.box(q[0], b, q[1], 0.38, 0.42, 0.38, yaw, pot);
      for (const t of [0, 1.05, 2.1]) g.box(q[0], b + 0.42, q[1], 0.42, 0.34 + 0.1 * Math.sin(t * 3), 0.05, yaw + t, leaf, false);
      c.box(q[0], under(q), q[1], 0.19, 0.19, b + 0.6, yaw);
      c.stood.add(q[0], q[1], 0.2, 0.2, yaw);
    }
  } else if (o.door !== null && r() < 0.24) {
    // (a pair of posts and a chain at the street's end of the door's way in: nobody parks across it)
    const steel = paint("#d8b22c", Layer.Plain, 0, 0.2), chain = paint("#6d7072", Layer.Plain, 0, 0.3), m = o.D - 0.62, P: [number, number, number][] = [];
    for (const s of [o.door - PEOPLE_GATE / 2, o.door + PEOPLE_GATE / 2]) {
      const q = W(s, m), b = y(s, m) - 0.03;
      if (s < o.from + 0.2 || s > o.to - 0.2 || !c.stood.free(q[0], q[1], 0.08, 0.08, yaw, 0.04)) return;
      P.push([q[0], b, q[1]]);
    }
    for (const q of P) { g.cyl(q[0], q[1], q[2], 0.05, 0.05, 0.75, 6, steel); c.box(q[0], under([q[0], q[2]]), q[2], 0.05, 0.05, q[1] + 0.75, yaw); c.stood.add(q[0], q[2], 0.07, 0.07, yaw); }
    const A = P[0]!, B = P[1]!, M: [number, number, number] = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2 + 0.5, (A[2] + B[2]) / 2];
    bar(g, [A[0], A[1] + 0.68, A[2]], M, 0.025, chain);
    bar(g, M, [B[0], B[1] + 0.68, B[2]], 0.025, chain);
  }
}

/** a car under its cloth: along it (m from the middle), how wide (half), how high */
const COVER: readonly [number, number, number][] = [[-2.42, 0.7, 0.72], [-2.3, 0.86, 1.02], [-1.55, 0.92, 1.42], [-0.6, 0.93, 1.5], [0.35, 0.93, 1.44], [1.05, 0.93, 1.1], [2.1, 0.88, 0.94], [2.4, 0.72, 0.62]];
function sheet(c: ParkCtx, at: P2, y: number, yaw: number): void {
  const g = c.g, p = paint("#b9bcbd", Layer.Curtain), sn = Math.sin(yaw), cs = Math.cos(yaw);
  const V = (x: number, h: number, l: number): [number, number, number] => [at[0] + x * cs + l * sn, y + h, at[1] - x * sn + l * cs];
  // (half a section: its hem on the ground, its side, its shoulder, its top)
  const half = ([l, w, h]: readonly [number, number, number]): [number, number, number][] => [V(w + 0.05, 0.02, l), V(w + 0.02, h * 0.55, l), V(w * 0.8, h * 0.92, l), V(0, h, l), V(-w * 0.8, h * 0.92, l), V(-w - 0.02, h * 0.55, l), V(-w - 0.05, 0.02, l)];
  const L = COVER.map(half), nrm = (a: number[], b: number[], d: number[]): [number, number, number] => { const e = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!], f = [d[0]! - a[0]!, d[1]! - a[1]!, d[2]! - a[2]!], n = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!], l = Math.hypot(n[0]!, n[1]!, n[2]!) || 1; return [n[0]! / l, n[1]! / l, n[2]! / l]; };
  for (let k = 0; k + 1 < L.length; k++) for (let q = 0; q < 6; q++) { const a = L[k]![q]!, b = L[k]![q + 1]!, d = L[k + 1]![q + 1]!, e = L[k + 1]![q]!; g.quad(e, d, b, a, nrm(e, d, a), p); }
  for (const [e, s] of [[0, 1], [L.length - 1, -1]] as const) { const l = L[e]!; for (let q = 0; q < 3; q++) { const A = l[q]!, B = l[q + 1]!, C = l[5 - q]!, D = l[6 - q]!; if (s > 0) g.quad(D, C, B, A, [-sn, 0, -cs], p); else g.quad(A, B, C, D, [sn, 0, cs], p); } }
  c.box(at[0], Math.min(y, ...[-1.8, 0, 1.8].map(l => c.env.ground(at[0] + l * sn + c.ox, at[1] + l * cs + c.oz))) - 0.45, at[1], 0.95, 2.4, y + 1.35, yaw);
}

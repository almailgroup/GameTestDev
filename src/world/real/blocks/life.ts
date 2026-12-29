/**
 * Real-size Kuwait: where a tile's buildings (drawn in full, lod 0) have cars parked and people about.
 *
 * - cars: before a villa's wall (parking.ts), under its mazalla and in its front yard, in rows on a
 *   co-op's or a mosque's forecourt, on the empty sandy plots, and up on the pavement along the town's
 *   streets in front of the houses, the flats and the shops (as every Kuwaiti street has them), never in
 *   a junction, on another road or in a wall. Every place is written down with how readily it's taken
 *   (`stay`); who stands there now, and what's solid of it, is life/RealLife.ts's
 * - people: browsing at the shop fronts, queueing at a co-op's doors, waiting and talking outside a
 *   mosque, strolling and talking in a park; and the ways in: shops', cafés', offices', mosques' and
 *   flats' doors, villas' gates (the crowd's `Hangout`s)
 *
 * Drawn in the buildings' worker with them (draw.ts), all in the tile's own coordinates until written
 * down in the world's.
 */
import type { Hangout, What } from "../../kuwait/metro/hangouts";
import type { PackedRoad } from "../blocksBuilder";
import { FLAG, type RealBuilding } from "./decode";
import { lampStations } from "../life/lampPlan";
import { streetside } from "../life/streetside";
import { styleOf } from "../streets/style";
import { sit } from "./parking";
import { centroidOf, inside, minRect, rectAt, rng, type P2 } from "./mesh";

/** what kind of place a car's parked at: a house's, a diwaniya's guests', a block of flats', a shop's or a public building's, a lot of its own, an empty plot, a workshop's or a warehouse's */
export type ParkedAt = "home" | "guests" | "flat" | "shop" | "lot" | "sand" | "work";
/**
 * A parked car's place: the middle of its footprint (wheels on the ground), its yaw (nose +z), where.
 * `stay`: 0 … 1, somebody's there while less than that share of such places is taken (parking.ts
 * `occupancy`); `steer`: its front wheels left turned, radians; `long`: the longest car that fits, m
 */
export interface CarPlace { x: number; y: number; z: number; yaw: number; where: ParkedAt; stay: number; steer: number; long: number; /** (`guests`) the evenings of the week they come, bit 0 Sunday … (none: every one) */ nights?: number }

/** what life.ts needs of draw.ts's context */
export interface LifeCtx {
  ox: number;
  oz: number;
  env: { ground: (x: number, z: number) => number; mobile?: boolean; clear?: (x: number, z: number) => boolean };
  /** what stands on the ground already that a car mustn't touch */
  stood: Stood;
  spots: { cars: CarPlace[]; people: Hangout[] };
  box(cx: number, y0: number, cz: number, hx: number, hz: number, y1: number, yaw: number): void;
}

/** a car's half width and half length, m (a big SUV's: the smaller ones fit too) */
export const CAR_HALF = { w: 1.0, l: 2.55 } as const;

export function distToRing(x: number, z: number, r: P2[]): number {
  let best = Infinity;
  for (let k = 0, n = r.length; k < n; k++) {
    const a = r[k]!, b = r[(k + 1) % n]!, dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2));
    best = Math.min(best, Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z));
  }
  return best;
}

/** do two turned rectangles overlap (middles, half sizes along their x and z, three.js turns)? */
export function rectsMeet(ax: number, az: number, aw: number, ad: number, ay: number, bx: number, bz: number, bw: number, bd: number, by: number): boolean {
  const dx = bx - ax, dz = bz - az, ca = Math.cos(ay), sa = Math.sin(ay), cb = Math.cos(by), sb = Math.sin(by);
  for (const [nx, nz] of [[ca, -sa], [sa, ca], [cb, -sb], [sb, cb]] as const) {
    if (Math.abs(dx * nx + dz * nz) > aw * Math.abs(ca * nx - sa * nz) + ad * Math.abs(sa * nx + ca * nz) + bw * Math.abs(cb * nx - sb * nz) + bd * Math.abs(sb * nx + cb * nz)) return false;
  }
  return true;
}

/** What stands about a tile, as turned rectangles by square of ground: the parked cars, posts, pots; and the ground kept free of cars along the kerbs (`keep`: a driveway). */
export class Stood {
  private readonly cells = new Map<number, number[]>();
  private readonly R: number[] = [];
  private static readonly CELL = 8;

  private file(x: number, z: number, hw: number, hl: number, yaw: number, kept: number): void {
    const C = Stood.CELL, r = Math.hypot(hw, hl), id = this.R.length;
    this.R.push(x, z, hw, hl, yaw, kept);
    for (let a = Math.floor((x - r) / C); a <= Math.floor((x + r) / C); a++) for (let b = Math.floor((z - r) / C); b <= Math.floor((z + r) / C); b++) { const k = a * 100003 + b; (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(id); }
  }
  /** half sizes along its own x and z, turned `yaw` */
  add(x: number, z: number, hw: number, hl: number, yaw: number): void { this.file(x, z, hw, hl, yaw, 0); }
  keep(x: number, z: number, hw: number, hl: number, yaw: number): void { this.file(x, z, hw, hl, yaw, 1); }

  /** is there room here, with `gap` to spare (`kerb`: and none of the ground kept free)? */
  free(x: number, z: number, hw: number, hl: number, yaw: number, gap: number, kerb = false): boolean {
    const C = Stood.CELL, r = Math.hypot(hw, hl) + gap, R = this.R;
    for (let a = Math.floor((x - r) / C); a <= Math.floor((x + r) / C); a++) for (let b = Math.floor((z - r) / C); b <= Math.floor((z + r) / C); b++) {
      for (const q of this.cells.get(a * 100003 + b) ?? []) if ((kerb || !R[q + 5]) && rectsMeet(x, z, hw + gap, hl + gap, yaw, R[q]!, R[q + 1]!, R[q + 2]!, R[q + 3]!, R[q + 4]!)) return false;
    }
    return true;
  }
}

/** a car's half width as the places reckon it (its mirrors folded), m */
export const HALF_W = 1.02;

/** Write a car's place down (local x, z; y absolute). */
export function park(c: LifeCtx, x: number, y: number, z: number, yaw: number, where: ParkedAt, o: { stay: number; steer?: number; long?: number; nights?: number }): void {
  const long = o.long ?? CAR_HALF.l * 2 + 0.3;
  c.spots.cars.push({ x: x + c.ox, y, z: z + c.oz, yaw, where, stay: o.stay, steer: o.steer ?? 0, long, ...(o.nights ? { nights: o.nights } : {}) });
  c.stood.add(x, z, HALF_W, Math.min(2.75, long / 2), yaw);
}

/** the corners and the middle of a car's footprint at (x, z), turned yaw (nose +z) */
function footprint(x: number, z: number, yaw: number, pad = 0): P2[] {
  const s = Math.sin(yaw), c = Math.cos(yaw), w = CAR_HALF.w + pad, l = CAR_HALF.l + pad;
  // (local (lx, lz) → world (x + lx c + lz s, z − lx s + lz c))
  const P = (lx: number, lz: number): P2 => [x + lx * c + lz * s, z - lx * s + lz * c];
  return [P(-w, -l), P(w, -l), P(w, l), P(-w, l), P(0, 0), P(-w, 0), P(w, 0)];
}

/** Rows of cars on a forecourt: the part of a lot clear of its building, nose in towards it (some tail in), none quite like the next. */
export function lotCars(c: LifeCtx, ring: P2[], lot: P2[], most: number, fill: number, seed: number): void {
  const r = rng(seed), q = minRect(lot);
  const pitch = 2.75, deep = 5.7;
  let n = 0;
  const nu = Math.floor((q.a * 2 - 2) / pitch), nv = Math.floor((q.b * 2 - 2) / deep);
  const [bx, bz] = centroidOf(ring);
  for (let iv = 0; iv < nv && n < most; iv++) for (let iu = 0; iu < nu && n < most; iu++) {
    if (r() > fill) continue;
    const k = sit(r, 0.65), s = -1 + (1 + iu * pitch + pitch / 2 + k.along) / q.a, t = -1 + (1 + iv * deep + deep / 2) / q.b;
    let [x, z] = rectAt(q, s, t);
    // (nose towards the building: across the rows, the rect's short axis)
    const ax = -q.uz, az = q.ux, toward = (bx - x) * ax + (bz - z) * az > 0 ? 1 : -1, yaw = Math.atan2(ax * toward, az * toward) + (k.back ? Math.PI : 0) + k.yaw;
    x -= ax * toward * (k.deep - 0.25); z -= az * toward * (k.deep - 0.25);
    const pts = footprint(x, z, yaw, 0.15), stay = r();
    if (!pts.every(([px, pz]) => inside(px, pz, lot) && distToRing(px, pz, lot) > 0.5)) continue;
    if (ring.length && pts.some(([px, pz]) => inside(px, pz, ring) || distToRing(px, pz, ring) < 1.2)) continue;
    if (!c.stood.free(x, z, HALF_W, CAR_HALF.l + 0.1, yaw, 0.12)) continue;
    park(c, x, c.env.ground(x + c.ox, z + c.oz), z, yaw, "lot", { stay, steer: k.steer, long: 5.35 });
    n++;
  }
}

/** what a building is to the street in front of it (who parks there, how likely) */
function frontage(b: RealBuilding, nights: number): { where: CarPlace["where"]; p: number; nights?: number } | null {
  switch (b.kind) {
    // (one that keeps a diwaniya: its guests, on its evenings)
    case "villa": case "diwaniya": return nights ? { where: "guests", p: 0.8, nights } : b.kind === "diwaniya" || b.flags & FLAG.DIWANIYA ? { where: "guests", p: 0.62 } : { where: "home", p: 0.42 };
    case "apartment": return { where: (b.flags & 16) ? "shop" : "flat", p: (b.flags & 16) ? 0.72 : 0.6 };
    case "commercial": case "baqala": case "coop": case "mall": return { where: "shop", p: 0.72 };
    case "mosque": return { where: "shop", p: 0.6 };
    case "civic": case "hospital": case "school": case "tower": return { where: "shop", p: 0.5 };
    // (the workshops' and the warehouses': vans, pickups, what's waiting to be mended)
    case "workshop": case "warehouse": return { where: "work", p: 0.62 };
    default: return null;
  }
}

interface Local { b: RealBuilding; ring: P2[]; lot: P2[] | null }

/** the buildings and lots by 24 m square (local): those near a point */
function nearby(local: readonly Local[]): (x: number, z: number, r: number) => Local[] {
  const CELL = 24, cells = new Map<number, Local[]>();
  for (const l of local) {
    const shape = l.lot ?? l.ring;
    if (shape.length < 3) continue;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of shape) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let a = Math.floor(x0 / CELL); a <= Math.floor(x1 / CELL); a++) for (let b = Math.floor(z0 / CELL); b <= Math.floor(z1 / CELL); b++) {
      const k = a * 100003 + b;
      (cells.get(k) ?? cells.set(k, []).get(k)!).push(l);
    }
  }
  const mark = new Map<Local, number>(), out: Local[] = [];
  let stamp = 0;
  return (x, z, r) => {
    out.length = 0;
    stamp++;
    for (let a = Math.floor((x - r) / CELL); a <= Math.floor((x + r) / CELL); a++) for (let b = Math.floor((z - r) / CELL); b <= Math.floor((z + r) / CELL); b++) {
      for (const l of cells.get(a * 100003 + b) ?? []) if (mark.get(l) !== stamp) { mark.set(l, stamp); out.push(l); }
    }
    return out;
  };
}

/** a road, its points local, how far along each is, and what a point `s` along it is */
function wayAlong(road: PackedRoad, ox: number, oz: number): { L: number; at(s: number): { x: number; z: number; tx: number; tz: number; y: number } } {
  const pts = road.pts.map(([x, z]) => [x - ox, z - oz] as P2), cum = [0];
  for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1]! + Math.hypot(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1]));
  return {
    L: cum[cum.length - 1]!,
    at: s => {
      let k = 1;
      while (k < pts.length - 1 && cum[k]! < s) k++;
      const a = pts[k - 1]!, b = pts[k]!, l = cum[k]! - cum[k - 1]! || 1, u = (s - cum[k - 1]!) / l;
      return { x: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u, tx: (b[0] - a[0]) / l, tz: (b[1] - a[1]) / l, y: road.ys[k - 1]! + (road.ys[k]! - road.ys[k - 1]!) * u };
    },
  };
}

/** a street people live on (or shop on): town, on the ground, nothing fast */
const parkable = (road: PackedRoad): boolean => road.flat && road.urban && !road.roundabout && !road.cls.endsWith("_link") && road.cls !== "motorway" && road.cls !== "trunk";

/**
 * The cars along the kerbs: up on the pavement beside the town's streets, or with two wheels on it
 * where the street's wide enough, a few metres apart, most facing the way the traffic goes, one every 6–8 m where
 * there's a house, a block of flats or a shop in front (more by the shops), never within 14 m of a
 * junction, nor where the footprint touches a wall, a building, another road, another car, or what
 * `c.stood` has: the buildings' steps, their porches' columns, the ways out of their doors, the houses' own
 * strips and ramps.
 */
export function kerbCars(c: LifeCtx, local: Local[], roads: PackedRoad[], seed: number, nights: (b: RealBuilding) => number = () => 0): void {
  const ox = c.ox, oz = c.oz, near = nearby(local), CELL = 24;
  const key = (x: number, z: number) => Math.floor(x / CELL) * 100003 + Math.floor(z / CELL);
  // every road's centre line (local) by 24 m cell, to keep off them
  const segs = new Map<number, { r: PackedRoad; ax: number; az: number; bx: number; bz: number }[]>();
  for (const r of roads) for (let k = 1; k < r.pts.length; k++) {
    const ax = r.pts[k - 1]![0] - ox, az = r.pts[k - 1]![1] - oz, bx = r.pts[k]![0] - ox, bz = r.pts[k]![1] - oz, m = r.width / 2 + 4;
    for (let a = Math.floor((Math.min(ax, bx) - m) / CELL); a <= Math.floor((Math.max(ax, bx) + m) / CELL); a++) {
      for (let b = Math.floor((Math.min(az, bz) - m) / CELL); b <= Math.floor((Math.max(az, bz) + m) / CELL); b++) {
        const kk = a * 100003 + b;
        (segs.get(kk) ?? segs.set(kk, []).get(kk)!).push({ r, ax, az, bx, bz });
      }
    }
  }
  /** within `m` of a road's edge (`own`: not this one's) */
  const onRoad = (x: number, z: number, m: number, own: PackedRoad | null) => {
    for (const s of segs.get(key(x, z)) ?? []) {
      if (!s.r.flat || s.r === own) continue;
      if (segDist(x, z, s.ax, s.az, s.bx, s.bz) < s.r.width / 2 + m) return true;
    }
    return false;
  };
  const r = rng(seed);
  for (const road of roads) {
    if (!parkable(road)) continue;
    const way = wayAlong(road, ox, oz), L = way.L, h = road.width / 2;
    const s0 = road.ja ? 14 : 4, s1 = L - (road.jb ? 14 : 4);
    if (s1 - s0 < 6) continue;
    const sides = road.oneWay ? [1] : [1, -1];
    // (clear of the street lamps along the kerb: life/roads.ts puts them up just there)
    const lamps = lampStations(road, L, road.phase, c.env.mobile ?? false), things = streetside(road, L, road.phase, c.env.mobile ?? false);
    for (const side of sides) {
      // (a run of cars, bumper to bumper with a gap, broken where nobody parks)
      for (let s = s0 + 3 + r() * 3; s < s1 - 2.5; s += 5.95 + r() * r() * 2.6) {
        const { x: cx, z: cz, tx, tz, y } = way.at(s), k = sit(r, 0.7), half = road.width >= 7.8 && road.cls !== "primary" && road.cls !== "secondary" && r() < 0.34, roll = r(), against = r() < 0.2;
        // (on the pavement: its right, seen along the points, is (-tz, tx))
        const off = h + (half ? 0.62 : 0.6 + CAR_HALF.w) + k.along * 0.6, x = cx - tz * off * side, z = cz + tx * off * side;
        if (lamps.some(l => l.side === side && Math.abs(l.s - s) < CAR_HALF.l + 0.6)) continue;
        // (and of what stands on it: life/streetside.ts)
        if (things.some(t => t.side === side && Math.abs(t.s - s) < CAR_HALF.l + 0.35 + t.half)) continue;
        const yaw = (side > 0 ? Math.atan2(tx, tz) : Math.atan2(-tx, -tz)) + (against ? Math.PI : 0) + k.yaw * 0.6;
        const foot = footprint(x, z, yaw, 0.12);
        if (foot.some(([px, pz]) => onRoad(px, pz, 0.35, half ? road : null))) continue;
        // who's in front
        let best: { where: ParkedAt; p: number; nights?: number } | null = null, bd = 16;
        for (const l2 of near(x, z, 16)) {
          const f = frontage(l2.b, nights(l2.b));
          if (!f) continue;
          const d = distToRing(x, z, l2.lot ?? l2.ring);
          if (d < bd) { bd = d; best = f; }
        }
        if (!best || roll > best.p) continue;
        let blocked = false;
        for (const l2 of near(x, z, 6)) {
          for (const shape of [l2.ring, l2.lot]) {
            if (!shape || shape.length < 3) continue;
            if (foot.some(([px, pz]) => inside(px, pz, shape) || distToRing(px, pz, shape) < 0.25)) { blocked = true; break; }
          }
          if (blocked) break;
        }
        if (blocked || !c.stood.free(x, z, HALF_W, CAR_HALF.l + 0.15, yaw, 0.14, true)) continue;
        // (on the pavement's top, or halfway between it and the road)
        park(c, x, y + 0.05 + (half ? 0.08 : 0.13), z, yaw, best.where, { stay: r(), steer: k.steer, long: 5.5, nights: best.nights });
      }
    }
  }
  sandPlots(c, near, roads, r, (x, z) => onRoad(x, z, 3.6, null));
}

/** an empty plot between the houses: this far along the street and in from it, m */
const PLOT = { along: 8, in: 6.5 } as const;

/** The cars on the empty plots by the streets, where the pavement ends in sand: a few to a plot, however they were left. */
function sandPlots(c: LifeCtx, near: (x: number, z: number, r: number) => Local[], roads: PackedRoad[], r: () => number, road: (x: number, z: number) => boolean): void {
  let left = c.env.mobile ? 3 : 7;
  for (const q of roads) {
    if (!parkable(q) || styleOf(q.cls).rank < 4 || left <= 0) continue;
    const way = wayAlong(q, c.ox, c.oz);
    for (let s = 24; s < way.L - 24 && left > 0; s += 24) for (const side of [1, -1]) {
      const { x: cx, z: cz, tx, tz } = way.at(s), off = q.width / 2 + 3.9 + PLOT.in, nx = -tz * side, nz = tx * side, x = cx + nx * off, z = cz + nz * off;
      // (somebody lives by it, and nothing's on it)
      let homes = 0, yards = 0, next = false, busy = false;
      for (const l of near(x, z, 34)) {
        const shape = l.lot ?? l.ring;
        if (l.b.kind === "villa" || l.b.kind === "apartment" || l.b.kind === "mosque") { homes++; next ||= distToRing(x, z, shape) < 16; }
        else if (l.b.kind === "workshop" || l.b.kind === "warehouse") { yards++; next ||= distToRing(x, z, shape) < 16; }
        for (const [a, b] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1], [0, 1], [0, -1], [1, 0], [-1, 0]] as const) { const px = x + tx * PLOT.along * a + nx * PLOT.in * b, pz = z + tz * PLOT.along * a + nz * PLOT.in * b; if (inside(px, pz, shape) || distToRing(px, pz, shape) < 1.2) { busy = true; break; } }
        if (busy) break;
      }
      const roll = r();
      if (busy || !next || (homes < 3 && yards < 1) || roll > 0.6 || c.env.clear?.(x + c.ox, z + c.oz)) continue;
      if ([[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0], [0, 1]].some(([a, b]) => road(x + tx * PLOT.along * a! + nx * PLOT.in * b!, z + tz * PLOT.along * a! + nz * PLOT.in * b!))) continue;
      // (between the houses: not a verge with another road behind it)
      if ([12, 18, 24].some(d => [-10, 0, 10].some(a => road(x + tx * a + nx * d, z + tz * a + nz * d)))) continue;
      left--;
      const face = Math.atan2(nx, nz) + (r() - 0.5) * 0.5, most = 3 + Math.floor(r() * 4);
      for (let k = 0, n = 0; k < 16 && n < most; k++) {
        const a = (r() * 2 - 1) * (PLOT.along - 2.4), b = (r() * 2 - 1) * (PLOT.in - 2.6), px = x + tx * a + nx * b, pz = z + tz * a + nz * b, yaw = face + (r() < 0.25 ? Math.PI / 2 : 0) + (r() < 0.4 ? Math.PI : 0) + (r() - 0.5) * 0.45;
        if (!c.stood.free(px, pz, HALF_W, CAR_HALF.l + 0.2, yaw, 0.55, true)) continue;
        park(c, px, c.env.ground(px + c.ox, pz + c.oz), pz, yaw, yards > homes ? "work" : "sand", { stay: r(), steer: r() < 0.4 ? (r() - 0.5) * 0.9 : 0, long: 5.6 });
        n++;
      }
    }
  }
}

/** a building's real door on the street: its middle (local), the way out, what it opens on, and what the shop behind it sells */
export interface WayIn { x: number; z: number; nx: number; nz: number; kind: string; sells: string | null }

/** what somebody goes to a shop of each kind for */
const FOR: Record<string, What> = { baqala: "baqala", coop: "coop", restaurant: "eat", cafe: "cafe" };

/** The places people gather at a tile's buildings (local rings; written in the world's coordinates); `ways`: its real doors, where it has an inside (blocks/plan.ts); `gated`: its lot has a gate before them (a house right on the street has none: its own door's the way in). */
export function hangoutsAt(c: LifeCtx, b: RealBuilding, ring: P2[], lot: P2[] | null, fwd: P2 | null, base: number, ways: readonly WayIn[] = [], gated = true): void {
  const add = (kind: Hangout["kind"], x: number, z: number, heading: number, r: number, room: number, what?: What) =>
    c.spots.people.push({ kind, x: x + c.ox, y: base, z: z + c.oz, heading, r, room, ...(what ? { what } : {}) });
  // the street side's edges: the longest facing the street
  const [cx, cz] = ring.length >= 3 ? centroidOf(ring) : [0, 0];
  const front = (): { m: P2; n: P2; len: number } | null => {
    let best: { m: P2; n: P2; len: number } | null = null;
    for (let k = 0, n = ring.length; k < n; k++) {
      const a = ring[k]!, bb = ring[(k + 1) % n]!, dx = bb[0] - a[0], dz = bb[1] - a[1], L = Math.hypot(dx, dz) || 1;
      const mx = (a[0] + bb[0]) / 2, mz = (a[1] + bb[1]) / 2;
      // (out: away from the middle of the building)
      let nn: P2 = [-dz / L, dx / L];
      if ((mx - cx) * nn[0] + (mz - cz) * nn[1] < 0) nn = [-nn[0], -nn[1]];
      if (fwd && nn[0] * fwd[0] + nn[1] * fwd[1] < 0.45) continue;
      if (!best || L > best.len) best = { m: [mx, mz], n: nn, len: L };
    }
    return best;
  };
  const f = ring.length >= 3 ? front() : null;
  // (facing the building: the way back in along its outward normal)
  const facing = (n: P2) => Math.atan2(-n[0], -n[1]);
  /** a way in on the street side, `t` (−0.5 … 0.5) of the front along: its step, just off the wall */
  const door = (t: number, what: What, room: number) => f && add("enter", f.m[0] - f.n[1] * t * f.len + f.n[0] * STEP, f.m[1] + f.n[0] * t * f.len + f.n[1] * STEP, facing(f.n), 1, room, what);
  // (a walled lot's way in is its gate: see gateDoor)
  const walled = !!lot && gated && (b.flags & 32) !== 0 && b.kind !== "mosque" && b.kind !== "coop";
  if (ways.length && !walled) {
    // (a long parade: a few of its shops, spread along it; the way up always)
    const shops = ways.filter(w => w.sells), rest = ways.filter(w => !w.sells), most = b.kind === "commercial" ? 6 : 5, by = Math.max(1, shops.length / most);
    const some = shops.length <= most ? shops : Array.from({ length: most }, (_, k) => shops[Math.floor(k * by)]!);
    for (const w of [...rest, ...some]) {
      const what: What | null = w.sells ? FOR[w.sells] ?? "shop" : b.kind === "apartment" || b.kind === "villa" || b.kind === "diwaniya" || b.kind === "farm" ? "home" : b.kind === "mosque" ? "mosque" : b.kind === "school" ? "school" : b.kind === "hospital" ? "clinic" : b.kind === "commercial" || b.kind === "civic" || b.kind === "tower" || b.kind === "warehouse" || b.kind === "workshop" ? "work" : null;
      // (a house's door in a lot's behind its gate)
      if (!what || ((b.kind === "villa" || b.kind === "diwaniya") && lot && gated)) continue;
      const room = what === "mosque" ? 30 : what === "coop" ? 14 : what === "work" ? 10 : 5;
      // (a mosque's and the co-op's are wide and busy: two abreast)
      for (const u of what === "mosque" || what === "coop" ? [-0.4, 0.4] : [0]) add("enter", w.x + w.nx * STEP - w.nz * u, w.z + w.nz * STEP + w.nx * u, facing([w.nx, w.nz]), 1, room, what);
    }
  } else if (f && f.len >= 3.5 && !walled) switch (b.kind) {
    case "commercial": {
      const n = f.len < 9 ? 1 : f.len < 22 ? 2 : 3;
      for (let q = 0; q < n; q++) { const k = (b.seed * 7 + q * 13) % 10; door((q + 0.5) / n - 0.5 + 0.12 / n, q === 0 && b.levels >= 3 ? "work" : k < 3 ? "cafe" : k < 5 ? "eat" : "shop", 5); }
      break;
    }
    case "baqala": door(0.12, "baqala", 4); break;
    case "mall": door(-0.2, "mall", 14); door(0.2, "mall", 14); break;
    case "coop": door(-0.12, "coop", 12); door(0.12, "coop", 12); break;
    case "apartment": door(0, "home", 5); if (b.flags & 16 && f.len >= 9) { door(-0.33, b.seed % 3 ? "shop" : "cafe", 4); door(0.33, b.seed % 5 < 2 ? "eat" : "shop", 4); } break;
    case "mosque": door(0, "mosque", 30); if (f.len > 16) door(0.3, "mosque", 20); break;
    case "civic": case "tower": door(0, "work", 10); break;
    case "hospital": door(0, "clinic", 10); break;
    case "school": door(0, "school", 8); break;
    case "villa": case "diwaniya": if (!lot) door(0, "home", 4); break;
  }
  switch (b.kind) {
    case "commercial": case "baqala": case "mall": {
      if (!f || f.len < 5) return;
      const m = Math.min(3, Math.max(1, Math.round(f.len / 12)));
      const ux = -f.n[1], uz = f.n[0];
      for (let q = 0; q < m; q++) {
        const t = (q + 0.5) / m - 0.5, x = f.m[0] + ux * t * f.len * 0.8 + f.n[0] * 1.5, z = f.m[1] + uz * t * f.len * 0.8 + f.n[1] * 1.5;
        add("browse", x, z, facing(f.n), 1.2, 2);
      }
      if (b.kind !== "commercial") add("chat", f.m[0] + f.n[0] * 3, f.m[1] + f.n[1] * 3, facing(f.n), 1, 3);
      return;
    }
    case "apartment": {
      if (!(b.flags & 16) || !f || f.len < 6) return;
      const ux = -f.n[1], uz = f.n[0];
      for (const t of [-0.25, 0.25]) add("browse", f.m[0] + ux * t * f.len + f.n[0] * 1.5, f.m[1] + uz * t * f.len + f.n[1] * 1.5, facing(f.n), 1.2, 2);
      return;
    }
    case "coop": {
      if (!f) return;
      add("queue", f.m[0] + f.n[0] * 1.8, f.m[1] + f.n[1] * 1.8, facing(f.n), 1, 4);
      const ux = -f.n[1], uz = f.n[0];
      for (const t of [-0.3, 0.3]) add("browse", f.m[0] + ux * t * f.len + f.n[0] * 1.6, f.m[1] + uz * t * f.len + f.n[1] * 1.6, facing(f.n), 1.2, 2);
      add("chat", f.m[0] + f.n[0] * 5, f.m[1] + f.n[1] * 5, facing(f.n), 1.1, 3);
      return;
    }
    case "mosque": {
      if (!f) return;
      add("wait", f.m[0] + f.n[0] * 2.2 - f.n[1] * 2.4, f.m[1] + f.n[1] * 2.2 + f.n[0] * 2.4, facing(f.n), 1.8, 3, "mosque");
      add("chat", f.m[0] + f.n[0] * 4.5 - f.n[1] * 3, f.m[1] + f.n[1] * 4.5 + f.n[0] * 3, facing(f.n), 1.1, 3);
      return;
    }
    case "park": {
      if (!lot || lot.length < 3) return;
      const q = minRect(lot), r = Math.min(q.a, q.b) - 2;
      if (r < 3) return;
      add("stroll", q.x, q.z, 0, Math.min(r, 25), Math.min(6, Math.max(2, Math.round(q.a * q.b / 300))));
      const p = rectAt(q, 0.35, 0.25);
      if (inside(p[0], p[1], lot)) add("chat", p[0], p[1], 0, 1.1, 3);
      return;
    }
  }
}

/** a door's step: this far out from the wall it's in, m */
const STEP = 0.3;

/** A walled lot's way in: its gate, at (x, z), `n` the way out of the lot (a villa's people go in and out by it). */
export function gateDoor(c: LifeCtx, b: RealBuilding, x: number, z: number, y: number, n: P2): void {
  const what: What | null = b.kind === "villa" || b.kind === "diwaniya" || b.kind === "apartment" ? "home" : b.kind === "school" ? "school" : b.kind === "hospital" ? "clinic"
    : b.kind === "commercial" || b.kind === "civic" || b.kind === "tower" || b.kind === "warehouse" || b.kind === "workshop" ? "work" : null;
  if (what) c.spots.people.push({ kind: "enter", what, x: x + n[0] * STEP + c.ox, y, z: z + n[1] * STEP + c.oz, heading: Math.atan2(-n[0], -n[1]), r: 1, room: 4 });
}

/** Let go of the places that came out inside a building (a shop front against its neighbour's wall). */
export function prunePeople(c: LifeCtx, local: Local[]): void {
  const CELL = 24, cells = new Map<number, P2[][]>();
  for (const l of local) {
    if (l.ring.length < 3 || l.b.kind === "yard" || l.b.kind === "park") continue;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of l.ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let a = Math.floor(x0 / CELL); a <= Math.floor(x1 / CELL); a++) for (let b = Math.floor(z0 / CELL); b <= Math.floor(z1 / CELL); b++) {
      const k = a * 100003 + b;
      (cells.get(k) ?? cells.set(k, []).get(k)!).push(l.ring);
    }
  }
  c.spots.people = c.spots.people.filter(h => {
    // (a way in: the step in front of it)
    const out = h.kind === "enter" ? 0.8 : 0, x = h.x - c.ox - Math.sin(h.heading) * out, z = h.z - c.oz - Math.cos(h.heading) * out;
    return !(cells.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL)) ?? []).some(r => inside(x, z, r) || distToRing(x, z, r) < 0.6);
  });
}

function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(ax + dx * t - x, az + dz * t - z);
}

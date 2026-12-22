import type { Road } from "../../world/traffic/roads";
import { streetsOut } from "../../world/life/rhythm";

/**
 * Where people walk, worked out from the roads traffic drives: beside each road, a line along its
 * sidewalk (or along the edge of a street that has none), on each side; where those lines meet, at
 * corners and across side streets, someone walking carries on from one to the next. Also the sums for
 * where someone may appear, how a queue lines up and how many people are out at an hour.
 *
 * Nothing here knows about three.js or the scene: what's solid is asked of a `Terrain`.
 */

export type P2 = [number, number];

/** What the ground is like, as far as walking goes. */
export interface Terrain {
  /** can someone stand here (no wall, car or water) */
  clear(x: number, z: number): boolean;
  /** can someone walk straight from a to b (nothing solid between) */
  way(ax: number, az: number, bx: number, bz: number): boolean;
  /** is this raised paving (a town with kerbed sidewalks: they walk on those) */
  paved?(x: number, z: number): boolean;
  /** what's solid is known here (a streamed town: its buildings and parked cars are in); yes, if not given */
  known?(x: number, z: number): boolean;
  /** a way round what's solid from a to b, `cost` what a metre at a point counts for (Infinity: never); null: none */
  path?(ax: number, az: number, bx: number, bz: number, cost: (x: number, z: number) => number): P2[] | null;
}

/**
 * Somewhere a road is crossed on foot: a zebra (by the lights, or on its own), at (x, z) on the
 * road's middle, the road running (hx, hz) there. `lit`: the traffic lights hold the cars for it.
 */
export interface Crossing { x: number; z: number; hx: number; hz: number; lit: boolean }

/** a road crossed: from kerb to kerb (by way of a median, if there's one) */
export interface Over {
  /** the kerbs, and the median's edges between: x, z, and whether the stretch up to it is on a carriageway */
  via: [number, number, 0 | 1][];
  how: "lit" | "zebra" | "street" | "main" | "open";
}

/** a point every this far along a walk, m; roads are walked in pieces no longer than `PIECE` */
const STEP = 3, PIECE = 210;
/** the ground is kept in squares of this size to find the roads near a point, m */
const CELL = 64;
/** walks this near each other join, m; a walk's end looks this far for somewhere to go on to */
const JOIN = 2.4, REACH = 22;
/** the widest road (its median too) crossed in one go, m; a crossing's kerb is this near a walk; streets are crossed anywhere, every so many points along */
const REACH_OVER = 34, BY = 5, EVERY = 7;
const RANK: Record<Road["kind"], number> = { track: 0, street: 1, main: 2, highway: 3 };

/** A line people walk along one side of a stretch of road. */
export interface Walk {
  road: Road;
  /** 1: on the right of the road, seen along its points; −1: on the left */
  side: 1 | -1;
  pts: P2[];
  /** how far along each point is, m */
  cum: number[];
  /** the point is on another road's carriageway (the mouth of a side street, a road being crossed) */
  cross: boolean[];
  len: number;
  /** where it meets other walks (found when first wanted) */
  links: Link[] | null;
  /** no longer there (what's solid by it changed, or its road went): it's worked out again */
  gone?: boolean;
  /** which walks it can be reached from (its first's number, as of `WalkNet.joined`) */
  isle?: number;
  isleAt?: number;
  /** (a route's search: which search, and by point the cost so far, and how it was come by) */
  stamp?: number;
  g?: Float64Array;
  by?: ({ walk: Walk; i: number; link: Link } | null)[];
  x0: number; z0: number; x1: number; z1: number;
}

/** From point `i` of a walk onto point `j` of another; `cross`: over a carriageway to get there (`over`: at a crossing, kerb to kerb). */
export interface Link { i: number; to: Walk; j: number; cross: boolean; over?: Over }

/** Somewhere on a walk, and which way along it someone's going. */
export interface Spot { walk: Walk; i: number; dir: 1 | -1 }

/** The next stretch of someone's walk: the points to pass, where it leaves them, and whether it ended at a dead end. */
export interface Leg { pts: P2[]; cross: boolean[]; end: Spot; dead: boolean }

interface Piece { road: Road; pts: P2[]; walks: Walk[] | null; /** what's solid there isn't known yet: asked again after this many tries */ wait: number; x0: number; z0: number; x1: number; z1: number }
interface Seg { road: Road; ax: number; az: number; bx: number; bz: number }

const cellKey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);

/** the squares a box round a → b reaches into, `m` out from it */
function squares(ax: number, az: number, bx: number, bz: number, m: number, out: Set<number>): void {
  const x1 = Math.floor((Math.max(ax, bx) + m) / CELL), z1 = Math.floor((Math.max(az, bz) + m) / CELL);
  for (let cx = Math.floor((Math.min(ax, bx) - m) / CELL); cx <= x1; cx++) for (let cz = Math.floor((Math.min(az, bz) - m) / CELL); cz <= z1; cz++) out.add(cellKey(cx, cz));
}

/** How far (x, z) is from the segment a → b. */
export function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(ax + dx * t - x, az + dz * t - z);
}

/** How far (x, z) is from a line of points. */
export function lineDist(pts: P2[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) best = Math.min(best, segDist(x, z, pts[i]![0], pts[i]![1], pts[i + 1]![0], pts[i + 1]![1]));
  return best;
}

/** Points every `step` metres along a line (its last point too), each with the way the line runs there. */
export function resample(pts: P2[], step: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  let carry = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i]!, [bx, bz] = pts[i + 1]!, l = Math.hypot(bx - ax, bz - az);
    if (l < 1e-6) continue;
    const tx = (bx - ax) / l, tz = (bz - az) / l;
    let s = carry;
    for (; s < l; s += step) out.push([ax + tx * s, az + tz * s, tx, tz]);
    carry = s - l;
    if (i === pts.length - 2 && carry < step - 0.5) out.push([bx, bz, tx, tz]);
  }
  return out;
}

/**
 * How far out from a road's centre line people walk, the likeliest first: the middle of its sidewalk
 * (a highway's is 3.2 m wide, a collector's 2.6 m), with the next best either side of that for getting
 * round a sign post or a parked car; along the asphalt's edge on a street with no sidewalk; wherever
 * the raised paving is in a town with kerbs; beside a lane or in it. Nobody walks tracks, bridges or the arcs of a roundabout.
 */
export function walkOffsets(road: Road, kerbed = false): number[] {
  const h = road.width / 2;
  if (road.lane) return [h + 0.45, h + 1.1, h + 1.9, h - 0.4, h - 1.1];
  if (road.kind === "track" || road.ys) return [];
  if (kerbed) return [h + 1.3, h + 2, h + 0.7, h + 2.8, h + 3.6];
  if (road.kind === "highway") return [h + 1.6, h + 2.5, h + 0.8, h + 3.6, h + 4.6];
  if (road.kind === "main") return road.oneWay && road.width < 8 ? [] : [h + 1.3, h + 0.6, h + 2.1, h + 3];
  return [h - 0.35, h - 1.1, h - 1.9, h - 2.6];
}

/** A line the given distance to the right of another (to its left, if negative). */
export function offsetLine(pts: P2[], off: number, step = STEP): P2[] {
  return resample(pts, step).map(([x, z, tx, tz]) => [x - tz * off, z + tx * off] as P2);
}

export class WalkNet {
  private readonly pieces: Piece[] = [];
  private readonly segs = new Map<number, Seg[]>();
  private readonly cells = new Map<number, Piece[]>();
  private readonly crossings = new Map<number, Crossing[]>();
  /** goes up whenever a walk goes or is worked out again; and whenever where one joins others is */
  version = 0;
  joined = 0;

  constructor(private readonly terrain: Terrain) {}

  /** Take in where roads are crossed (`remove` lets go of them again). */
  addCrossings(list: Crossing[]): void {
    for (const c of list) { const k = cellKey(Math.floor(c.x / CELL), Math.floor(c.z / CELL)), l = this.crossings.get(k); if (l) l.push(c); else this.crossings.set(k, [c]); }
  }
  removeCrossings(list: readonly Crossing[]): void {
    const gone = new Set(list);
    for (const c of list) { const k = cellKey(Math.floor(c.x / CELL), Math.floor(c.z / CELL)), l = this.crossings.get(k)?.filter(o => !gone.has(o)); if (l?.length) this.crossings.set(k, l); else this.crossings.delete(k); }
  }
  /** the crossings within `r` of a point */
  crossingsNear(x: number, z: number, r: number): Crossing[] {
    const out: Crossing[] = [];
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
      for (const c of this.crossings.get(cellKey(cx, cz)) ?? []) if ((c.x - x) ** 2 + (c.z - z) ** 2 < r * r) out.push(c);
    }
    return out;
  }

  /** What's solid in (x0, z0) … (x1, z1) changed: the walks there are worked out again when next wanted. */
  invalidate(x0: number, z0: number, x1: number, z1: number): void {
    let any = false;
    for (const p of this.around(x0, z0, x1, z1)) {
      p.wait = 0;
      if (!p.walks) continue;
      for (const w of p.walks) w.gone = true;
      p.walks = null;
      any = true;
    }
    if (!any) return;
    this.version++;
    this.joined++;
    const m = REACH_OVER + 4;
    for (const p of this.around(x0 - m, z0 - m, x1 + m, z1 + m)) for (const w of p.walks ?? []) w.links = null;
  }

  /** Take in some roads (their walks are worked out when someone first comes near). */
  add(roads: Road[]): void {
    for (const road of roads) {
      if (road.pts.length < 2 || !(road.width > 0)) continue;
      const m = road.width / 2 + 1;
      for (let i = 0; i + 1 < road.pts.length; i++) {
        const [ax, az] = road.pts[i]!, [bx, bz] = road.pts[i + 1]!;
        const s: Seg = { road, ax, az, bx, bz };
        for (let cx = Math.floor((Math.min(ax, bx) - m) / CELL); cx <= Math.floor((Math.max(ax, bx) + m) / CELL); cx++) {
          for (let cz = Math.floor((Math.min(az, bz) - m) / CELL); cz <= Math.floor((Math.max(az, bz) + m) / CELL); cz++) {
            const key = cellKey(cx, cz), list = this.segs.get(key);
            if (list) list.push(s); else this.segs.set(key, [s]);
          }
        }
      }
      if (!walkOffsets(road).length) continue;
      // in pieces: a ring road is kilometres long, and only what's near anyone need be worked out
      let part: P2[] = [road.pts[0]!], len = 0;
      const done = () => {
        if (part.length < 2) return;
        const p: Piece = { road, pts: part, walks: null, wait: 0, x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
        for (const [x, z] of part) { p.x0 = Math.min(p.x0, x); p.x1 = Math.max(p.x1, x); p.z0 = Math.min(p.z0, z); p.z1 = Math.max(p.z1, z); }
        const pad = road.width / 2 + 6;
        p.x0 -= pad; p.z0 -= pad; p.x1 += pad; p.z1 += pad;
        this.pieces.push(p);
        for (let cx = Math.floor(p.x0 / CELL); cx <= Math.floor(p.x1 / CELL); cx++) for (let cz = Math.floor(p.z0 / CELL); cz <= Math.floor(p.z1 / CELL); cz++) {
          const key = cellKey(cx, cz), list = this.cells.get(key);
          if (list) list.push(p); else this.cells.set(key, [p]);
        }
      };
      for (let i = 1; i < road.pts.length; i++) {
        let [ax, az] = road.pts[i - 1]!;
        const [bx, bz] = road.pts[i]!;
        let l = Math.hypot(bx - ax, bz - az);
        // (a long straight is cut too)
        while (len + l > PIECE) {
          const t = (PIECE - len) / l, mx = ax + (bx - ax) * t, mz = az + (bz - az) * t;
          part.push([mx, mz]);
          done();
          part = [[mx, mz]];
          ax = mx; az = mz; l = Math.hypot(bx - ax, bz - az); len = 0;
        }
        part.push([bx, bz]);
        len += l;
      }
      done();
    }
  }

  /** Let go of some roads taken in with `add` (and their walks; the walks that met them find their links again). */
  remove(roads: ReadonlySet<Road>): void {
    if (!roads.size) return;
    // (only the squares they're filed in: the town's others are looked at by nobody)
    const at = new Set<number>();
    for (const road of roads) {
      if (road.pts.length < 2 || !(road.width > 0)) continue;
      const m = road.width / 2 + 1;
      for (let i = 0; i + 1 < road.pts.length; i++) squares(road.pts[i]![0], road.pts[i]![1], road.pts[i + 1]![0], road.pts[i + 1]![1], m, at);
    }
    for (const k of at) {
      const list = this.segs.get(k);
      if (!list) continue;
      const keep = list.filter(s => !roads.has(s.road));
      if (!keep.length) this.segs.delete(k); else if (keep.length !== list.length) this.segs.set(k, keep);
    }
    const gone = new Set<Walk>();
    at.clear();
    let n = 0;
    for (const p of this.pieces) {
      if (!roads.has(p.road)) { this.pieces[n++] = p; continue; }
      for (const w of p.walks ?? []) { gone.add(w); w.gone = true; }
      squares(p.x0, p.z0, p.x1, p.z1, 0, at);
    }
    this.pieces.length = n;
    this.version++;
    for (const k of at) {
      const list = this.cells.get(k);
      if (!list) continue;
      const keep = list.filter(p => !roads.has(p.road));
      if (!keep.length) this.cells.delete(k); else if (keep.length !== list.length) this.cells.set(k, keep);
    }
    if (gone.size) for (const p of this.pieces) for (const w of p.walks ?? []) if (w.links?.some(l => gone.has(l.to))) w.links = null;
  }

  /** how many pieces of road it holds */
  get size(): number {
    return this.pieces.length;
  }

  /** The road whose carriageway (x, z) is on (the biggest, if several), give or take `margin`; not `except`. */
  onRoad(x: number, z: number, margin = 0, except?: Road): Road | null {
    let best: Road | null = null;
    for (const s of this.segs.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const r = s.road;
      if (r === except || (best && RANK[r.kind] <= RANK[best.kind])) continue;
      if (segDist(x, z, s.ax, s.az, s.bx, s.bz) < r.width / 2 + margin) best = r;
    }
    return best;
  }

  /** Is (x, z) on a road that somebody going the way (dx, dz) (a unit vector) is crossing, rather than one they're going along? */
  crossing(x: number, z: number, dx: number, dz: number): boolean {
    for (const s of this.segs.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const ax = s.bx - s.ax, az = s.bz - s.az;
      if (Math.abs(ax * dx + az * dz) < 0.75 * Math.hypot(ax, az) && segDist(x, z, s.ax, s.az, s.bx, s.bz) < s.road.width / 2) return true;
    }
    return false;
  }

  /** Does the straight line a → b go over a road nobody crosses on foot (a highway, a roundabout)? Sets `crossed` if it goes over any road. */
  barred(ax: number, az: number, bx: number, bz: number): boolean {
    const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(l / 1.5));
    this.crossed = false;
    for (let k = 0; k <= n; k++) {
      const r = this.onRoad(ax + (bx - ax) * k / n, az + (bz - az) * k / n);
      if (!r) continue;
      this.crossed = true;
      if (unwalkable(r)) return true;
    }
    return false;
  }
  crossed = false;

  private around(x0: number, z0: number, x1: number, z1: number): Piece[] {
    const out: Piece[] = [];
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
      for (const p of this.cells.get(cellKey(cx, cz)) ?? []) if (p.x1 >= x0 && p.x0 <= x1 && p.z1 >= z0 && p.z0 <= z1 && !out.includes(p)) out.push(p);
    }
    return out;
  }

  /**
   * Work out a little more of what's within `r` of a point: one piece of road's walks, or one walk's
   * links (call each frame: it spreads the work). Returns false when there's nothing left to do there.
   */
  warm(x: number, z: number, r: number): boolean {
    const near = this.around(x - r, z - r, x + r, z + r);
    let left = false;
    for (const p of near) {
      if (p.walks) continue;
      // (what's solid there isn't in yet: looked at again a little later)
      if (p.wait > 0) { p.wait--; left = true; continue; }
      if (!this.knows(p)) { p.wait = 20; left = true; continue; }
      this.build(p);
      return true;
    }
    for (const p of near) for (const w of p.walks ?? []) if (!w.links && !left) { this.linksOf(w); return true; }
    return false;
  }

  /** is what's solid all along a piece of road known? */
  private knows(p: Piece): boolean {
    const known = this.terrain.known;
    if (!known) return true;
    const a = p.pts[0]!, m = p.pts[p.pts.length >> 1]!, b = p.pts[p.pts.length - 1]!;
    return known.call(this.terrain, a[0], a[1]) && known.call(this.terrain, m[0], m[1]) && known.call(this.terrain, b[0], b[1]);
  }

  /** The walks within `r` of a point (worked out now if they weren't, unless `ready`: then only those that are). */
  near(x: number, z: number, r: number, ready = false): Walk[] {
    const out: Walk[] = [];
    for (const p of this.around(x - r, z - r, x + r, z + r)) {
      if (!p.walks && (ready || !this.knows(p))) continue;
      for (const w of p.walks ?? this.build(p)) out.push(w);
    }
    return out;
  }

  /** Which lot of walks this one's among: those that can be walked to from one another, one way or another (as far as is known). */
  isleOf(w: Walk): number {
    if (w.isleAt === this.joined && w.isle !== undefined) return w.isle;
    const id = ++this.isles, at = this.joined, todo = [w];
    w.isle = id; w.isleAt = at;
    for (let q: Walk | undefined; (q = todo.pop());) for (const l of q.links ?? []) if (!l.to.gone && l.to.isleAt !== at) { l.to.isle = id; l.to.isleAt = at; todo.push(l.to); }
    return id;
  }
  private isles = 0;

  /** The nearest point of each walk within `r` of (x, z), nearest first. */
  nearest(x: number, z: number, r: number): { walk: Walk; i: number; d: number }[] {
    const out: { walk: Walk; i: number; d: number }[] = [];
    for (const w of this.near(x, z, r)) {
      if (w.x0 > x + r || w.x1 < x - r || w.z0 > z + r || w.z1 < z - r) continue;
      let best = r * r, at = -1;
      for (let i = 0; i < w.pts.length; i++) {
        const d = (w.pts[i]![0] - x) ** 2 + (w.pts[i]![1] - z) ** 2;
        if (d < best) { best = d; at = i; }
      }
      if (at >= 0) out.push({ walk: w, i: at, d: Math.sqrt(best) });
    }
    return out.sort((a, b) => a.d - b.d);
  }

  // ---- a road's walks ------------------------------------------------------------------------------

  private build(p: Piece): Walk[] {
    const road = p.road, t = this.terrain, S = resample(p.pts, STEP);
    const walks: Walk[] = p.walks = [];
    if (S.length < 2) return walks;
    // a town with kerbs: is there raised paving beside this road?
    let kerbed = false;
    if (t.paved) {
      const h = road.width / 2;
      for (const k of [0.25, 0.5, 0.75]) {
        const [x, z, tx, tz] = S[Math.floor(S.length * k)]!;
        for (const off of [h + 1.3, h + 2.5, -h - 1.3, -h - 2.5]) if (t.paved(x - tz * off, z + tx * off)) kerbed = true;
      }
    }
    // (where a parked car or a planter has the whole pavement of a street: along the gutter past it, as people do)
    const offs = walkOffsets(road, kerbed), gutter = kerbed && t.path && road.kind === "street" ? road.width / 2 - 0.3 : NaN;
    // (a one-way road is one side of a bigger one: its left is the middle of that; a one-way street on its own has two pavements)
    const sides: (1 | -1)[] = road.oneWay && (kerbed || road.kind !== "street") && !(kerbed && road.kind !== "highway" && this.alone(road, S)) ? [1] : [1, -1];
    /** what a metre costs getting round something: the pavement, else the gutter, never out in the road */
    const cost = (x: number, z: number) => (this.onRoad(x, z, 0, road) ? Infinity : !this.isOn(road, x, z, 0) ? 1 : road.kind === "street" && !this.isOn(road, x, z, -0.8) ? 2.2 : Infinity);
    for (const side of sides) {
      let pts: P2[] = [], cross: boolean[] = [], missed = 0, tried = 0;
      const end = () => {
        this.finish(road, side, pts, cross, walks);
        pts = []; cross = []; missed = tried = 0;
      };
      for (const [sx, sz, tx, tz] of S) {
        const nx = -tz * side, nz = tx * side, prev = pts[pts.length - 1], was = cross[cross.length - 1];
        let got: P2 | null = null, over = false, back = false, apart: P2 | null = null;
        for (const needPaved of kerbed ? [true, false] : [false]) {
          for (let k = 0; k < offs.length + (needPaved || !(gutter > 0) ? 0 : 1); k++) {
            const off = k < offs.length ? offs[k]! : gutter, x = sx + nx * off, z = sz + nz * off;
            const other = this.onRoad(x, z, 0.15, road);
            if (other) {
              // over another road: straight across the mouth of a street or a collector, never a highway
              if (off !== offs[0] || unwalkable(other)) continue;
            } else if (!t.clear(x, z) || (needPaved && !t.paved!(x, z))) continue;
            if (prev) {
              // (the inside of a bend: the points bunch up and double back)
              if ((x - prev[0]) * tx + (z - prev[1]) * tz < 0.6) { back = true; break; }
              if (missed ? !!other : !other && !was) if (missed || !t.way(prev[0], prev[1], x, z)) { apart ??= other ? null : [x, z]; continue; }
              if (missed && !t.way(prev[0], prev[1], x, z)) { apart ??= [x, z]; continue; }
            }
            got = [x, z]; over = !!other;
            break;
          }
          if (got || back) break;
        }
        if (back) continue;
        if (!got && prev && t.path) {
          // something's in the way: round it, if there's a way that's not much longer
          if (apart && !was) {
            const l = Math.hypot(apart[0] - prev[0], apart[1] - prev[1]), round = tried++ < 5 ? t.path(prev[0], prev[1], apart[0], apart[1], cost) : null;
            let far = 0, a = prev;
            for (const q of round ?? []) { far += Math.hypot(q[0] - a[0], q[1] - a[1]); a = q; }
            if (round && far < l * 1.7 + 5) {
              for (const q of resample([prev, ...round], STEP).slice(1)) { pts.push([q[0], q[1]]); cross.push(false); }
              missed = tried = 0;
              continue;
            }
          }
          if (++missed * STEP <= 45 && tried < 5) continue;
        }
        if (!got) { end(); continue; }
        missed = tried = 0;
        pts.push(got);
        cross.push(over);
      }
      end();
    }
    return walks;
  }

  /** Is (x, z) on this road's carriageway, give or take `margin`? */
  private isOn(road: Road, x: number, z: number, margin: number): boolean {
    for (const s of this.segs.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) if (s.road === road && segDist(x, z, s.ax, s.az, s.bx, s.bz) < road.width / 2 + margin) return true;
    return false;
  }

  /** Is there no other carriageway beside this one on its left (so it's not half of a divided road)? */
  private alone(road: Road, S: [number, number, number, number][]): boolean {
    const [x, z, tx, tz] = S[S.length >> 1]!, h = road.width / 2;
    for (let d = 1; d <= 14; d += 1.5) if (this.onRoad(x + tz * (h + d), z - tx * (h + d), 0, road)) return false;
    return true;
  }

  /** Keep a run of points as a walk (or several): not its ends out on a carriageway, nor a long stretch along one. */
  private finish(road: Road, side: 1 | -1, pts: P2[], cross: boolean[], out: Walk[]): void {
    let a = 0;
    const cut = (b: number) => {
      // (b: one past the last)
      let i0 = a, i1 = b;
      while (i0 < i1 && cross[i0]) i0++;
      while (i1 > i0 && cross[i1 - 1]) i1--;
      if (i1 - i0 < 2) return;
      const w: Walk = { road, side, pts: pts.slice(i0, i1), cross: cross.slice(i0, i1), cum: [0], len: 0, links: null, x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
      for (let i = 0; i < w.pts.length; i++) {
        const [x, z] = w.pts[i]!;
        if (i) w.cum.push(w.cum[i - 1]! + Math.hypot(x - w.pts[i - 1]![0], z - w.pts[i - 1]![1]));
        w.x0 = Math.min(w.x0, x); w.x1 = Math.max(w.x1, x); w.z0 = Math.min(w.z0, z); w.z1 = Math.max(w.z1, z);
      }
      w.len = w.cum[w.cum.length - 1]!;
      if (w.len >= 8) out.push(w);
    };
    let run = 0;
    for (let i = 0; i < pts.length; i++) {
      run = cross[i] ? run + 1 : 0;
      if (run * STEP > 26) {
        // along a carriageway, not across it: the walk stops before it and starts again after
        cut(i - run + 1);
        while (i + 1 < pts.length && cross[i + 1]) i++;
        a = i + 1;
        run = 0;
      }
    }
    cut(pts.length);
  }

  // ---- where walks meet ----------------------------------------------------------------------------

  /** Where a walk meets others: where they touch, and from its ends across to whatever's nearest ahead. */
  linksOf(w: Walk): Link[] {
    if (w.links) return w.links;
    const links: Link[] = w.links = [], n = w.pts.length;
    this.joined++;
    const others = this.near((w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2, Math.max(w.x1 - w.x0, w.z1 - w.z0) / 2 + REACH).filter(o => o !== w);
    for (const o of others) {
      if (o.x0 > w.x1 + JOIN || o.x1 < w.x0 - JOIN || o.z0 > w.z1 + JOIN || o.z1 < w.z0 - JOIN) continue;
      // each place they come together: the nearest pair of points there
      // (side by side for a way, they join every dozen metres)
      let best: Link | null = null, bd = Infinity, from = 0;
      for (let i = 0; i < n; i++) {
        const [x, z] = w.pts[i]!;
        let d = JOIN * JOIN, at = -1;
        for (let j = 0; j < o.pts.length; j++) {
          const q = (o.pts[j]![0] - x) ** 2 + (o.pts[j]![1] - z) ** 2;
          if (q < d) { d = q; at = j; }
        }
        if (at >= 0) {
          if (!best) from = w.cum[i]!;
          if (d < bd) { best = { i, to: o, j: at, cross: false }; bd = d; }
        }
        if (best && (at < 0 || w.cum[i]! - from > 12 || i === n - 1)) { links.push(best); best = null; bd = Infinity; }
      }
    }
    // from each end: straight on to the nearest walks ahead that it doesn't touch (over a street or a collector, round a corner)
    for (const e of [0, n - 1]) {
      const touching = links.filter(l => Math.abs(w.cum[l.i]! - w.cum[e]!) < 5).map(l => l.to);
      const [x, z] = w.pts[e]!, [qx, qz] = w.pts[e ? n - 2 : 1]!;
      const ol = Math.hypot(x - qx, z - qz) || 1, ox = (x - qx) / ol, oz = (z - qz) / ol;
      const found: { o: Walk; j: number; d: number }[] = [];
      for (const o of others) {
        if (touching.includes(o) || o.x0 > x + REACH || o.x1 < x - REACH || o.z0 > z + REACH || o.z1 < z - REACH) continue;
        let d = REACH, at = -1;
        for (let j = 0; j < o.pts.length; j++) {
          const dx = o.pts[j]![0] - x, dz = o.pts[j]![1] - z, q = Math.hypot(dx, dz);
          if (q < d && dx * ox + dz * oz > 0.25 * q) { d = q; at = j; }
        }
        if (at >= 0) found.push({ o, j: at, d });
      }
      found.sort((a, b) => a.d - b.d);
      let made = 0;
      for (const f of found) {
        const [bx, bz] = f.o.pts[f.j]!;
        if (this.barred(x, z, bx, bz) || !this.terrain.way(x, z, bx, bz)) continue;
        links.push({ i: e, to: f.o, j: f.j, cross: this.crossed });
        if (++made >= 2) break;
      }
    }
    if (this.terrain.path) { this.acrossFrom(w, links); this.openFrom(w, links); }
    return links;
  }

  /** The ways over the road from a walk: at the crossings beside it, and (a street) wherever there's room both sides. */
  private acrossFrom(w: Walk, links: Link[]): void {
    const mx = (w.x0 + w.x1) / 2, mz = (w.z0 + w.z1) / 2, R = Math.hypot(w.x1 - w.x0, w.z1 - w.z0) / 2 + REACH_OVER;
    const over = (x: number, z: number, hx: number, hz: number, how: Over["how"]): boolean => {
      const v = this.kerbs(x, z, hx, hz);
      if (!v) return false;
      const a = v[0]!, b = v[v.length - 1]!, i = nearestPoint(w, a[0], a[1], BY), k = nearestPoint(w, b[0], b[1], BY);
      if (i < 0 && k < 0) return false;
      const near = i >= 0 ? a : b, far = i >= 0 ? b : a, at = i >= 0 ? i : k;
      if (!this.terrain.way(w.pts[at]![0], w.pts[at]![1], near[0], near[1])) return false;
      let best: Walk | null = null, bj = -1, bd = BY;
      for (const o of this.near(far[0], far[1], BY + 2)) {
        if (o === w) continue;
        const j = nearestPoint(o, far[0], far[1], bd);
        if (j < 0 || !this.terrain.way(far[0], far[1], o.pts[j]![0], o.pts[j]![1])) continue;
        best = o; bj = j; bd = Math.hypot(o.pts[j]![0] - far[0], o.pts[j]![1] - far[1]);
      }
      if (!best || bd >= BY) return false;
      // (from this side: the stretches are over the road from the second kerb on)
      const via = i >= 0 ? v : v.slice().reverse().map((q, n, l) => [q[0], q[1], n ? l[n - 1]![2] : 0] as [number, number, 0 | 1]);
      links.push({ i: at, to: best, j: bj, cross: true, over: { via, how } });
      return true;
    };
    for (const c of this.crossingsNear(mx, mz, R)) over(c.x, c.z, c.hx, c.hz, c.lit ? "lit" : "zebra");
    const kind = w.road.kind;
    if (kind !== "street" && kind !== "main") return;
    const h = w.road.width / 2, every = kind === "street" ? EVERY : EVERY * 4;
    for (let i = Math.min(3, w.pts.length >> 1); i < w.pts.length; i += every) {
      if (w.cross[i]) continue;
      const [x, z] = w.pts[i]!, [hx, hz] = heading(w, i, 1), l = Math.hypot(hx, hz) || 1, d = lineDist(w.road.pts, x, z) || h;
      // (from the walk back to the road's middle: the road's on its left, going along its right-hand side)
      over(x + hz / l * d * w.side, z - hx / l * d * w.side, hx / l, hz / l, kind);
    }
  }

  /** From an end that leads nowhere, over open ground to the nearest walks there's a way to (a car park, a plot, between two buildings). */
  private openFrom(w: Walk, links: Link[]): void {
    const cost = (x: number, z: number) => (this.onRoad(x, z, 0) ? Infinity : 1);
    for (const e of [0, w.pts.length - 1]) {
      if (links.some(l => Math.abs(w.cum[l.i]! - w.cum[e]!) < 12)) continue;
      const [x, z] = w.pts[e]!;
      let tried = 0;
      for (const c of this.nearest(x, z, 40)) {
        if (c.walk === w || c.walk.cross[c.i] || tried++ >= 3) continue;
        const [bx, bz] = c.walk.pts[c.i]!, p = this.terrain.path!(x, z, bx, bz, cost);
        if (!p) continue;
        let l = 0, ax = x, az = z;
        for (const q of p) { l += Math.hypot(q[0] - ax, q[1] - az); ax = q[0]; az = q[1]; }
        if (l > c.d * 2 + 15) continue;
        const via = p.slice(0, -1).map(q => [q[0], q[1], 0] as [number, number, 0 | 1]);
        links.push({ i: e, to: c.walk, j: c.i, cross: false, over: { via, how: "open" } });
        // (and back again)
        if (c.walk.links) c.walk.links.push({ i: c.i, to: w, j: e, cross: false, over: { via: via.slice().reverse(), how: "open" } });
        break;
      }
    }
  }

  /**
   * Straight over the road at (x, z), which runs (hx, hz) there: from the kerb on one side to the
   * kerb on the other (over a divided road's median and both its carriageways), or null where there's
   * no footing by it, it's too wide, or it's a road nobody crosses.
   */
  private kerbs(x: number, z: number, hx: number, hz: number): [number, number, 0 | 1][] | null {
    const sides: [number, number, 0 | 1][][] = [];
    if (!this.onRoad(x, z, 0.35)) return null;
    for (const s of [1, -1]) {
      const nx = -hz * s, nz = hx * s, out: [number, number, 0 | 1][] = [];
      let d = 0;
      for (; ;) {
        // off this carriageway …
        let r: Road | null;
        while ((r = this.onRoad(x + nx * d, z + nz * d, 0.35))) { if (unwalkable(r) || (d += 0.4) > REACH_OVER / 2 + 4) return null; }
        // … and is there another beyond, alongside it?
        let e = d + 0.8, on: Road | null = null;
        for (; e < d + 12; e += 0.6) if ((on = this.onRoad(x + nx * e, z + nz * e, 0))) break;
        if (!on || !this.runs(on, x + nx * e, z + nz * e, hx, hz)) break;
        if (unwalkable(on)) return null;
        out.push([x + nx * d, z + nz * d, 1], [x + nx * (e - 0.35), z + nz * (e - 0.35), 0]);
        d = e + 0.2;
      }
      // (a step on, clear of the kerb: a parked car there, a little further on)
      let ok = false;
      for (const more of [0.35, 0.8, 1.4]) if (this.terrain.clear(x + nx * (d + more), z + nz * (d + more)) && !this.onRoad(x + nx * (d + more), z + nz * (d + more), 0.1)) { d += more; ok = true; break; }
      if (!ok) return null;
      out.push([x + nx * d, z + nz * d, 1]);
      sides.push(out);
    }
    const [r, l] = sides as [[number, number, 0 | 1][], [number, number, 0 | 1][]];
    // (from the left kerb over to the right: each point says whether what leads to it is road)
    const back = l.slice().reverse(), via: [number, number, 0 | 1][] = back.map((q, n) => [q[0], q[1], n ? back[n - 1]![2] : 0]);
    for (const q of r) via.push(q);
    // (the first on the right is reached over the carriageway in the middle)
    for (let n = 1; n < via.length; n++) if (!this.terrain.way(via[n - 1]![0], via[n - 1]![1], via[n]![0], via[n]![1])) return null;
    return Math.hypot(via[0]![0] - via[via.length - 1]![0], via[0]![1] - via[via.length - 1]![1]) <= REACH_OVER ? via : null;
  }

  /** does a road run along (hx, hz) near (x, z)? */
  private runs(road: Road, x: number, z: number, hx: number, hz: number): boolean {
    for (const s of this.segs.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      if (s.road !== road || segDist(x, z, s.ax, s.az, s.bx, s.bz) > road.width / 2 + 0.5) continue;
      const l = Math.hypot(s.bx - s.ax, s.bz - s.az) || 1;
      if (Math.abs(((s.bx - s.ax) * hx + (s.bz - s.az) * hz) / l) > 0.85) return true;
    }
    return false;
  }

  /**
   * The next stretch of a walk from `from`, about `want` metres: on along the line, now and then
   * turning onto one that meets it; at the line's end onto whatever it leads to, or (a dead end)
   * back the way they came.
   */
  leg(from: Spot, rnd: () => number, want = 30, turn = 0.3): Leg {
    const w = from.walk, dir = from.dir, n = w.pts.length, links = this.linksOf(w);
    const pts: P2[] = [], cross: boolean[] = [];
    const last = dir > 0 ? n - 1 : 0;
    let went = 0;
    const onto = (l: Link, hx: number, hz: number): Leg => {
      const o = l.to, m = o.pts.length;
      pts.push(o.pts[l.j]!);
      cross.push(l.cross || o.cross[l.j]!);
      // carry on the way they were heading, if the new line goes that way; not into its end
      const a = o.pts[Math.max(0, l.j - 1)]!, b = o.pts[Math.min(m - 1, l.j + 1)]!;
      const dot = (b[0] - a[0]) * hx + (b[1] - a[1]) * hz;
      let d: 1 | -1 = Math.abs(dot) > 0.35 * Math.hypot(b[0] - a[0], b[1] - a[1]) ? (dot > 0 ? 1 : -1) : rnd() < 0.5 ? 1 : -1;
      const room = (q: number) => (q > 0 ? o.len - o.cum[l.j]! : o.cum[l.j]!);
      if (room(d) < 6 && room(-d) > room(d)) d = -d as 1 | -1;
      return { pts, cross, end: { walk: o, i: l.j, dir: d }, dead: false };
    };
    for (let i = from.i; ; i += dir) {
      if (i !== from.i) {
        pts.push(w.pts[i]!);
        cross.push(w.cross[i]!);
        went += Math.abs(w.cum[i]! - w.cum[i - dir]!);
      }
      const [hx, hz] = i === from.i ? heading(w, i, dir) : [w.pts[i]![0] - w.pts[i - dir]![0], w.pts[i]![1] - w.pts[i - dir]![1]];
      const here = links.filter(l => (i === last ? Math.abs(l.i - i) <= 1 : l.i === i));
      if (i === last) {
        // the end of the line: on to what it leads to (not straight back onto the road's other side, if there's a choice)
        const on = here.filter(l => l.to.road !== w.road || l.to.side === w.side);
        const pick = on.length ? on : here;
        if (pick.length) return onto(pick[Math.floor(rnd() * pick.length)]!, hx, hz);
        return { pts, cross, end: { walk: w, i, dir: -dir as 1 | -1 }, dead: true };
      }
      if (i !== from.i && here.length && rnd() < turn) return onto(here[Math.floor(rnd() * here.length)]!, hx, hz);
      if (went >= want) return { pts, cross, end: { walk: w, i, dir }, dead: false };
    }
  }
}

/** a walk's point nearest (x, z), if it's within `r`, or −1 */
function nearestPoint(w: Walk, x: number, z: number, r: number): number {
  if (x < w.x0 - r || x > w.x1 + r || z < w.z0 - r || z > w.z1 + r) return -1;
  let best = r * r, at = -1;
  for (let i = 0; i < w.pts.length; i++) {
    const d = (w.pts[i]![0] - x) ** 2 + (w.pts[i]![1] - z) ** 2;
    if (d < best && !w.cross[i]) { best = d; at = i; }
  }
  return at;
}

function heading(w: Walk, i: number, dir: number): [number, number] {
  const a = w.pts[Math.max(0, Math.min(w.pts.length - 1, i - dir))]!, b = w.pts[Math.max(0, Math.min(w.pts.length - 1, i + dir))]!;
  return [b[0] - a[0], b[1] - a[1]];
}

/** a road nobody crosses on foot: a highway, or the ring of a roundabout */
export function unwalkable(r: Road): boolean {
  return r.kind === "highway" || (r.kind === "main" && r.oneWay && r.width < 8);
}

// ---- where someone may appear ----------------------------------------------------------------------

/** What the camera sees of the ground: where it is, the way it faces (a unit vector), and the cosine of half its view. */
export interface View { x: number; z: number; fx: number; fz: number; cos: number }

/** Is (x, z) inside the camera's view (as far as its angle goes: walls aren't asked)? */
export function seen(v: View, x: number, z: number): boolean {
  const dx = x - v.x, dz = z - v.z, d = Math.hypot(dx, dz);
  return d < 1e-3 || (dx * v.fx + dz * v.fz) / d > v.cos;
}

/**
 * How far from the player someone may appear: no nearer than `near`, no further than `far`, and
 * where the camera is looking no nearer than `shown` (unless something hides the place).
 */
export interface Band { near: number; far: number; shown: number }
export const BAND: Band = { near: 35, far: 120, shown: 88 };

/** May someone appear at (x, z), the player being at (px, pz)? `hidden`: something stands between the camera and there. */
export function spawnable(px: number, pz: number, v: View, x: number, z: number, hidden = false, band: Band = BAND): boolean {
  const d = Math.hypot(x - px, z - pz);
  if (d < band.near || d > band.far) return false;
  return hidden || d >= band.shown || !seen(v, x, z);
}

/**
 * Choose where someone appears, from places with weights: only where they may (see `spawnable`),
 * sooner where the camera isn't looking and nearer the player. `hidden` is asked (it may cost a ray)
 * only of a place in view and too near to appear at otherwise.
 */
export function pickSpawn<T extends { x: number; z: number; w: number }>(list: T[], px: number, pz: number, v: View, rnd: () => number, band: Band = BAND, hidden?: (c: T) => boolean): T | null {
  const ws: number[] = [];
  let total = 0;
  for (const c of list) {
    const d = Math.hypot(c.x - px, c.z - pz);
    const w = d < band.near || d > band.far || !(c.w > 0) ? 0 : c.w * (seen(v, c.x, c.z) ? 1 : 3) * (1.15 - d / band.far) ** 2;
    ws.push(w);
    total += w;
  }
  for (let tries = 0; tries < 8 && total > 1e-9; tries++) {
    let at = rnd() * total, k = 0;
    for (; k < list.length - 1; k++) { at -= ws[k]!; if (at < 0) break; }
    while (k > 0 && !(ws[k]! > 0)) k--;
    const c = list[k]!;
    if (!(ws[k]! > 0)) return null;
    if (spawnable(px, pz, v, c.x, c.z, false, band) || (hidden?.(c) ?? false)) return c;
    total -= ws[k]!;
    ws[k] = 0;
  }
  return null;
}

// ---- standing about --------------------------------------------------------------------------------

/** Where the `k`th in a queue stands: the first at the point, the rest in a line behind it. */
export function queueSlot(h: { x: number; z: number; heading: number }, k: number, gap = 0.85): P2 {
  return [h.x - Math.sin(h.heading) * gap * k, h.z - Math.cos(h.heading) * gap * k];
}

/** Where the `k`th of `n` talking stands, round the point, and the way they face (inwards). */
export function ringSlot(h: { x: number; z: number; heading: number; r: number }, k: number, n: number): { at: P2; face: number } {
  const a = h.heading + (k / Math.max(2, n)) * Math.PI * 2, r = Math.max(0.55, Math.min(h.r, 1.1));
  return { at: [h.x + Math.sin(a) * r, h.z + Math.cos(a) * r], face: a + Math.PI };
}

/** The share of people out at an hour (0 … 24): few in the small hours, most in the evening, fewer in the midday heat. */
export function peopleOut(hour: number, heat = 1): number {
  return streetsOut(hour, heat);
}

/** The share of those out who are walking somewhere (the rest stand about): fewer in the midday heat. */
export function walkShare(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  return h > 11.5 && h < 15.5 ? 0.28 : h < 5 || h > 23 ? 0.45 : 0.38;
}

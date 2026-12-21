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
}

/** a point every this far along a walk, m; roads are walked in pieces no longer than `PIECE` */
const STEP = 3, PIECE = 210;
/** the ground is kept in squares of this size to find the roads near a point, m */
const CELL = 64;
/** walks this near each other join, m; a walk's end looks this far for somewhere to go on to */
const JOIN = 2.4, REACH = 22;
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
  x0: number; z0: number; x1: number; z1: number;
}

/** From point `i` of a walk onto point `j` of another; `cross`: over a carriageway to get there. */
export interface Link { i: number; to: Walk; j: number; cross: boolean }

/** Somewhere on a walk, and which way along it someone's going. */
export interface Spot { walk: Walk; i: number; dir: 1 | -1 }

/** The next stretch of someone's walk: the points to pass, where it leaves them, and whether it ended at a dead end. */
export interface Leg { pts: P2[]; cross: boolean[]; end: Spot; dead: boolean }

interface Piece { road: Road; pts: P2[]; walks: Walk[] | null; x0: number; z0: number; x1: number; z1: number }
interface Seg { road: Road; ax: number; az: number; bx: number; bz: number }

const cellKey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);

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
 * the raised paving is in a town with kerbs. Nobody walks tracks, bridges or the arcs of a roundabout.
 */
export function walkOffsets(road: Road, kerbed = false): number[] {
  const h = road.width / 2;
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

  constructor(private readonly terrain: Terrain) {}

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
        const p: Piece = { road, pts: part, walks: null, x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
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
    for (const [k, list] of this.segs) {
      const keep = list.filter(s => !roads.has(s.road));
      if (!keep.length) this.segs.delete(k); else if (keep.length !== list.length) this.segs.set(k, keep);
    }
    const gone = new Set<Walk>();
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const p = this.pieces[i]!;
      if (!roads.has(p.road)) continue;
      for (const w of p.walks ?? []) gone.add(w);
      this.pieces.splice(i, 1);
    }
    for (const [k, list] of this.cells) {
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
    for (const p of near) if (!p.walks) { this.build(p); return true; }
    for (const p of near) for (const w of p.walks!) if (!w.links) { this.linksOf(w); return true; }
    return false;
  }

  /** The walks within `r` of a point (worked out now if they weren't, unless `ready`: then only those that are). */
  near(x: number, z: number, r: number, ready = false): Walk[] {
    const out: Walk[] = [];
    for (const p of this.around(x - r, z - r, x + r, z + r)) {
      if (!p.walks && ready) continue;
      for (const w of p.walks ?? this.build(p)) out.push(w);
    }
    return out;
  }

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
    const offs = walkOffsets(road, kerbed);
    // (a one-way road is one side of a bigger one: its left is the middle of that)
    const sides: (1 | -1)[] = road.oneWay && (kerbed || road.kind !== "street") ? [1] : [1, -1];
    for (const side of sides) {
      let pts: P2[] = [], cross: boolean[] = [];
      const end = () => {
        this.finish(road, side, pts, cross, walks);
        pts = []; cross = [];
      };
      for (const [sx, sz, tx, tz] of S) {
        const nx = -tz * side, nz = tx * side, prev = pts[pts.length - 1], was = cross[cross.length - 1];
        let got: P2 | null = null, over = false, back = false;
        for (const needPaved of kerbed ? [true, false] : [false]) {
          for (const off of offs) {
            const x = sx + nx * off, z = sz + nz * off;
            const other = this.onRoad(x, z, 0.15, road);
            if (other) {
              // over another road: straight across the mouth of a street or a collector, never a highway
              if (off !== offs[0] || unwalkable(other)) continue;
            } else if (!t.clear(x, z) || (needPaved && !t.paved!(x, z))) continue;
            if (prev) {
              // (the inside of a bend: the points bunch up and double back)
              if ((x - prev[0]) * tx + (z - prev[1]) * tz < 0.6) { back = true; break; }
              if (!other && !was && !t.way(prev[0], prev[1], x, z)) continue;
            }
            got = [x, z]; over = !!other;
            break;
          }
          if (got || back) break;
        }
        if (back) continue;
        if (!got) { end(); continue; }
        pts.push(got);
        cross.push(over);
      }
      end();
    }
    return walks;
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
    return links;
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

function heading(w: Walk, i: number, dir: number): [number, number] {
  const a = w.pts[Math.max(0, Math.min(w.pts.length - 1, i - dir))]!, b = w.pts[Math.max(0, Math.min(w.pts.length - 1, i + dir))]!;
  return [b[0] - a[0], b[1] - a[1]];
}

/** a road nobody crosses on foot: a highway, or the ring of a roundabout */
function unwalkable(r: Road): boolean {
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

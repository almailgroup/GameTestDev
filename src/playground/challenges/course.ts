import type { Road } from "../../world/traffic/roads";

/**
 * Laying a driving challenge's course from the game's own map: along the roads (the way traffic
 * drives them, one-way streets the right way round, preferring the big roads), or over open ground
 * (the easiest way over the terrain, never up anything steeper than a 4×4 climbs), and its gates
 * spaced out along the way. Pure: no drawing, so the tests lay the same courses the game does.
 */

export type P2 = [number, number];

/** a point of a course's line: where, the ground's (or the road's) height, the road's width there */
export interface PathPoint { x: number; z: number; y: number; w: number }

/** a gate to drive through */
export interface Gate {
  x: number; y: number; z: number;
  /** which way the course goes through it (0 along +z, as headings are) */
  heading: number;
  /** how wide it stands, m (driving within half of it, or a little more, of its middle counts) */
  width: number;
  /** how far along the course, m */
  at: number;
}

export interface Course {
  id: string;
  name: string;
  /** a line under the name, for the menu */
  blurb: string;
  kind: "road" | "offroad";
  /** back to the start (a lap) or from one end to the other */
  loop: boolean;
  /** where you line up, and facing which way */
  start: { x: number; y: number; z: number; heading: number };
  /** the gates in order: the last one is the finish */
  gates: Gate[];
  /** the whole line, start to finish */
  path: PathPoint[];
  length: number;
  /** what to drive (brought to the start when it's begun from the menu) */
  /** what's brought for it: a category of the catalog's, or "desert" (a 4×4 or a pickup) */
  vehicle: "sedan" | "suv" | "pickup" | "desert";
  /** a good time, s (for the medals: gold at par, silver within a quarter more, bronze within half more) */
  par: number;
}

/** What a course is laid from: the roads (split at their junctions) and the ground. */
export interface WorldData {
  roads: Road[];
  /** the bare ground's height */
  height: (x: number, z: number) => number;
  /** dry land you can drive on (not the sea, not over a border) */
  dry: (x: number, z: number) => boolean;
}

const dist = (ax: number, az: number, bx: number, bz: number) => Math.hypot(bx - ax, bz - az);

// ---- along the roads --------------------------------------------------------------------------------

interface OnRoad { road: number; s: number; d: number; x: number; z: number }

/** How much more a kind of road costs to drive along than its length: the course keeps to the big roads. */
const KIND_COST: Record<Road["kind"], number> = { highway: 1, main: 1.15, street: 2.2, track: 4 };
/** two roads' ends closer than this, m, are a gap you can drive over (where one map's roads meet another's) */
const HOP = 9;

/**
 * The way along the roads from one point to another, as traffic may drive it (a one-way road only
 * the way its points run). Each road's ends are its junctions (the roads are split at them).
 */
export class RoadRouter {
  private readonly ends: [number, number][] = [];
  /** each node's ways on: along a road (forward: the way its points run), or a hop (road −1) over a gap between two roads' ends */
  private readonly out: { road: number; from: number; to: number; forward: boolean; len: number }[][] = [];
  private readonly at: P2[] = [];
  private readonly lengths: number[] = [];
  private readonly along: number[][] = [];
  private readonly cells = new Map<string, number[]>();
  private nodes = 0;
  private static readonly CELL = 100;

  constructor(readonly roads: Road[], snap = 3) {
    const keys = new Map<string, number>();
    const node = (p: P2): number => {
      const fx = p[0] / snap, fz = p[1] / snap;
      for (const ox of [0, -0.5]) for (const oz of [0, -0.5]) {
        const hit = keys.get(`${Math.round(fx + ox)},${Math.round(fz + oz)},${ox},${oz}`);
        if (hit !== undefined) return hit;
      }
      const id = this.nodes++;
      this.out.push([]);
      this.at.push(p);
      for (const ox of [0, -0.5]) for (const oz of [0, -0.5]) keys.set(`${Math.round(fx + ox)},${Math.round(fz + oz)},${ox},${oz}`, id);
      return id;
    };
    roads.forEach((r, i) => {
      const a = node(r.pts[0]!), b = node(r.pts[r.pts.length - 1]!);
      this.ends.push([a, b]);
      const al = [0];
      for (let k = 1; k < r.pts.length; k++) al.push(al[k - 1]! + dist(r.pts[k - 1]![0], r.pts[k - 1]![1], r.pts[k]![0], r.pts[k]![1]));
      this.along.push(al);
      const len = al[al.length - 1]!;
      this.lengths.push(len);
      this.out[a]!.push({ road: i, from: a, to: b, forward: true, len: len * KIND_COST[r.kind] });
      if (!r.oneWay && b !== a) this.out[b]!.push({ road: i, from: b, to: a, forward: false, len: len * KIND_COST[r.kind] });
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const [x, z] of r.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      const C = RoadRouter.CELL;
      for (let cx = Math.floor(x0 / C); cx <= Math.floor(x1 / C); cx++) for (let cz = Math.floor(z0 / C); cz <= Math.floor(z1 / C); cz++) {
        const k = `${cx},${cz}`;
        (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(i);
      }
    });
    // (where one map's roads meet another's, their ends can be a few metres apart: a hop over the gap,
    // dearer than driving, so it's only taken where there's no other way)
    const grid = new Map<string, number[]>(), G = 10;
    this.at.forEach(([x, z], i) => { const k = `${Math.floor(x / G)},${Math.floor(z / G)}`; (grid.get(k) ?? grid.set(k, []).get(k)!).push(i); });
    this.at.forEach(([x, z], i) => {
      for (let cx = Math.floor(x / G) - 1; cx <= Math.floor(x / G) + 1; cx++) for (let cz = Math.floor(z / G) - 1; cz <= Math.floor(z / G) + 1; cz++) for (const j of grid.get(`${cx},${cz}`) ?? []) {
        const d = dist(x, z, this.at[j]![0], this.at[j]![1]);
        if (j !== i && d < HOP) this.out[i]!.push({ road: -1, from: i, to: j, forward: true, len: 40 + d * 4 });
      }
    });
  }

  /** the nearest point of the nearest road (that `ok` allows) to (x, z), within `reach` m */
  nearest(x: number, z: number, reach = 300, ok: (r: Road) => boolean = () => true): OnRoad | null {
    const C = RoadRouter.CELL, n = Math.ceil(reach / C);
    let best: OnRoad | null = null;
    const cx = Math.floor(x / C), cz = Math.floor(z / C);
    for (let i = cx - n; i <= cx + n; i++) for (let j = cz - n; j <= cz + n; j++) for (const r of this.cells.get(`${i},${j}`) ?? []) {
      if (!ok(this.roads[r]!)) continue;
      const o = this.project(r, x, z);
      if (o.d <= reach && (!best || o.d < best.d)) best = o;
    }
    return best;
  }

  private project(r: number, x: number, z: number): OnRoad {
    const pts = this.roads[r]!.pts, al = this.along[r]!;
    let best: OnRoad = { road: r, s: 0, d: Infinity, x: pts[0]![0], z: pts[0]![1] };
    for (let k = 1; k < pts.length; k++) {
      const [ax, az] = pts[k - 1]!, [bx, bz] = pts[k]!, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
      const px = ax + dx * t, pz = az + dz * t, d = dist(x, z, px, pz);
      if (d < best.d) best = { road: r, s: al[k - 1]! + (al[k]! - al[k - 1]!) * t, d, x: px, z: pz };
    }
    return best;
  }

  /** a road's surface height `s` m along it */
  heightOn(r: number, s: number): number {
    const road = this.roads[r]!, al = this.along[r]!;
    if (!road.ys) return road.y ?? 0;
    let k = 1;
    while (k < al.length - 1 && al[k]! < s) k++;
    const l = al[k]! - al[k - 1]!, t = l > 0 ? Math.max(0, Math.min(1, (s - al[k - 1]!) / l)) : 0;
    return road.ys[k - 1]! + (road.ys[k]! - road.ys[k - 1]!) * t;
  }

  /** a road's points from `s0` to `s1` along it (either way), with heights and its width */
  piece(r: number, s0: number, s1: number): PathPoint[] {
    const road = this.roads[r]!, pts = road.pts, al = this.along[r]!, w = road.width;
    const at = (s: number): PathPoint => {
      let k = 1;
      while (k < al.length - 1 && al[k]! < s) k++;
      const l = al[k]! - al[k - 1]!, t = l > 0 ? Math.max(0, Math.min(1, (s - al[k - 1]!) / l)) : 0;
      return { x: pts[k - 1]![0] + (pts[k]![0] - pts[k - 1]![0]) * t, z: pts[k - 1]![1] + (pts[k]![1] - pts[k - 1]![1]) * t, y: this.heightOn(r, s), w };
    };
    const out: PathPoint[] = [at(s0)];
    const v = (k: number): PathPoint => ({ x: pts[k]![0], z: pts[k]![1], y: road.ys?.[k] ?? road.y ?? 0, w });
    if (s1 >= s0) { for (let k = 0; k < al.length; k++) if (al[k]! > s0 && al[k]! < s1) out.push(v(k)); }
    else for (let k = al.length - 1; k >= 0; k--) if (al[k]! < s0 && al[k]! > s1) out.push(v(k));
    out.push(at(s1));
    return out;
  }

  /** the cost of driving `len` m of a road */
  private cost(r: number, len: number): number {
    return len * KIND_COST[this.roads[r]!.kind];
  }

  /**
   * The way from a point on one road to a point on another, as traffic may drive it, keeping to the
   * big roads where it can; null if there's none. `heading` (optional): the way you're facing at the
   * start (on a two-way road, the way is only taken forward from there).
   */
  route(a: OnRoad, b: OnRoad, heading?: number): PathPoint[] | null {
    const ra = this.roads[a.road]!, rb = this.roads[b.road]!;
    const la = this.lengths[a.road]!, lb = this.lengths[b.road]!;
    // which way along the first road you may set off: forward (to its end), back (to its start)
    const dirAt = (r: number, s: number): number => {
      const p = this.piece(r, Math.max(0, s - 2), Math.min(this.lengths[r]!, s + 2));
      return Math.atan2(p[p.length - 1]!.x - p[0]!.x, p[p.length - 1]!.z - p[0]!.z);
    };
    const facing = (forward: boolean) => {
      if (heading === undefined) return true;
      const d = dirAt(a.road, a.s) + (forward ? 0 : Math.PI);
      return Math.cos(d - heading) > -0.2;
    };
    const fwdOk = facing(true), backOk = !ra.oneWay && facing(false);
    // on the same road, and it goes that way
    if (a.road === b.road && ((b.s >= a.s && fwdOk) || (b.s < a.s && backOk))) return this.piece(a.road, a.s, b.s);
    const n = this.nodes, cost = new Float64Array(n).fill(Infinity);
    const via: ({ road: number; from: number; forward: boolean } | null)[] = new Array(n).fill(null);
    const heap = new Heap();
    const [a0, a1] = this.ends[a.road]!;
    if (fwdOk) { cost[a1] = this.cost(a.road, la - a.s); heap.push(cost[a1]!, a1); }
    if (backOk && this.cost(a.road, a.s) < cost[a0]!) { cost[a0] = this.cost(a.road, a.s); heap.push(cost[a0]!, a0); }
    const [b0, b1] = this.ends[b.road]!;
    // arriving at the last road's start (then forward along it) or its end (then back, if it's two-way)
    const finish = () => Math.min(cost[b0]! + this.cost(b.road, b.s), rb.oneWay ? Infinity : cost[b1]! + this.cost(b.road, lb - b.s));
    while (heap.size) {
      const [c, u] = heap.pop();
      if (c > cost[u]!) continue;
      if (c > finish()) break;
      for (const e of this.out[u]!) {
        if (e.road === a.road || e.road === b.road) continue;
        const nc = c + e.len;
        if (nc < cost[e.to]!) { cost[e.to] = nc; via[e.to] = e; heap.push(nc, e.to); }
      }
    }
    const t0 = cost[b0]! + this.cost(b.road, b.s), t1 = rb.oneWay ? Infinity : cost[b1]! + this.cost(b.road, lb - b.s);
    if (!Number.isFinite(Math.min(t0, t1))) return null;
    const endNode = t0 <= t1 ? b0 : b1;
    const chain: { road: number; from: number; forward: boolean; to: number }[] = [];
    let u = endNode;
    for (let e = via[u]; e; e = via[u]) { chain.push({ ...e, to: u }); u = e.from; if (chain.length > n) return null; }
    chain.reverse();
    const out: PathPoint[] = this.piece(a.road, a.s, u === a1 ? la : 0);
    for (const e of chain) {
      if (e.road < 0) { const [x, z] = this.at[e.to]!; out.push({ x, z, y: out[out.length - 1]!.y, w: out[out.length - 1]!.w }); continue; }
      out.push(...this.piece(e.road, e.forward ? 0 : this.lengths[e.road]!, e.forward ? this.lengths[e.road]! : 0).slice(1));
    }
    out.push(...this.piece(b.road, endNode === b0 ? 0 : lb, b.s).slice(1));
    return out;
  }
}

/** a little binary heap of (cost, node) */
class Heap {
  private readonly c: number[] = [];
  private readonly n: number[] = [];
  get size(): number { return this.c.length; }
  push(cost: number, node: number): void {
    const c = this.c, n = this.n;
    let i = c.length;
    c.push(cost); n.push(node);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (c[p]! <= cost) break;
      c[i] = c[p]!; n[i] = n[p]!; i = p;
    }
    c[i] = cost; n[i] = node;
  }
  pop(): [number, number] {
    const c = this.c, n = this.n, top: [number, number] = [c[0]!, n[0]!];
    const lc = c.pop()!, ln = n.pop()!;
    if (c.length) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i, mc = lc;
        if (l < c.length && c[l]! < mc) { m = l; mc = c[l]!; }
        if (r < c.length && c[r]! < mc) { m = r; mc = c[r]!; }
        if (m === i) break;
        c[i] = c[m]!; n[i] = n[m]!; i = m;
      }
      c[i] = lc; n[i] = ln;
    }
    return top;
  }
}

// ---- over open ground -------------------------------------------------------------------------------

/** the steepest climb (rise over run) a trail takes: about 15° */
export const TRAIL_GRADE = 0.27;

/** How steep the ground is from a to b, sampled every `step` m: the steepest rise over run. */
export function steepest(height: (x: number, z: number) => number, ax: number, az: number, bx: number, bz: number, step = 5): number {
  const L = dist(ax, az, bx, bz), n = Math.max(1, Math.ceil(L / step));
  let worst = 0, py = height(ax, az);
  for (let i = 1; i <= n; i++) {
    const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n, y = height(x, z);
    worst = Math.max(worst, Math.abs(y - py) / (L / n));
    py = y;
  }
  return worst;
}

/**
 * The easiest way over open ground from a to b, through each point of `via` in turn: the least
 * climbing (and never anything steeper than `TRAIL_GRADE`, nor across water), on a grid of `cell`
 * m, then pulled straight wherever the ground between allows it. Null if there's no way.
 */
export function trail(world: WorldData, pts: P2[], cell = 16): PathPoint[] | null {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const M = 500;
  x0 -= M; z0 -= M; x1 += M; z1 += M;
  const nx = Math.ceil((x1 - x0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1;
  const h = new Float32Array(nx * nz), wet = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * cell, z = z0 + j * cell;
    h[j * nx + i] = world.height(x, z);
    wet[j * nx + i] = world.dry(x, z) ? 0 : 1;
  }
  const idx = (x: number, z: number) => Math.round((z - z0) / cell) * nx + Math.round((x - x0) / cell);
  const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [1, 2], [-2, 1], [-1, 2], [2, -1], [1, -2], [-2, -1], [-1, -2]] as const;
  const leg = (from: P2, to: P2): P2[] | null => {
    const s = idx(from[0], from[1]), g = idx(to[0], to[1]);
    const cost = new Float64Array(nx * nz).fill(Infinity), via = new Int32Array(nx * nz).fill(-1);
    const heap = new Heap();
    const gi = g % nx, gj = Math.floor(g / nx);
    const est = (k: number) => Math.hypot(k % nx - gi, Math.floor(k / nx) - gj) * cell;
    cost[s] = 0;
    heap.push(est(s), s);
    while (heap.size) {
      const [f, u] = heap.pop();
      if (u === g) break;
      if (f - est(u) > cost[u]! + 1e-6) continue;
      const ui = u % nx, uj = Math.floor(u / nx);
      for (const [di, dj] of N8) {
        const vi = ui + di, vj = uj + dj;
        if (vi < 0 || vj < 0 || vi >= nx || vj >= nz) continue;
        const v = vj * nx + vi;
        if (wet[v]) continue;
        const run = Math.hypot(di, dj) * cell;
        // (the steepest of the step itself and halfway along it)
        const mid = h[Math.round(uj + dj / 2) * nx + Math.round(ui + di / 2)]!;
        const grade = Math.max(Math.abs(h[v]! - h[u]!) / run, Math.abs(mid - h[u]!) / (run / 2), Math.abs(h[v]! - mid) / (run / 2));
        if (grade > TRAIL_GRADE * 0.9) continue;
        const nc = cost[u]! + run * (1 + 6 * grade * grade + 2 * grade);
        if (nc < cost[v]!) { cost[v] = nc; via[v] = u; heap.push(nc + est(v), v); }
      }
    }
    if (!Number.isFinite(cost[g]!)) return null;
    const out: P2[] = [];
    for (let k = g; k >= 0; k = via[k]!) out.push([x0 + (k % nx) * cell, z0 + Math.floor(k / nx) * cell]);
    out.reverse();
    out[0] = [from[0], from[1]];
    out[out.length - 1] = [to[0], to[1]];
    return out;
  };
  const line: P2[] = [];
  for (let i = 1; i < pts.length; i++) {
    const l = leg(pts[i - 1]!, pts[i]!);
    if (!l) return null;
    line.push(...(i > 1 ? l.slice(1) : l));
  }
  // pulled straight: from each point, on to the furthest one the ground between allows
  const ok = (a: P2, b: P2) => steepest(world.height, a[0], a[1], b[0], b[1], 4) <= TRAIL_GRADE && dry(world, a, b);
  const keep: P2[] = [line[0]!];
  const vias = new Set(pts.slice(1, -1).map(p => `${p[0]},${p[1]}`));
  for (let i = 0; i < line.length - 1;) {
    let j = i + 1;
    // (never past one of the points it was to go through, nor more than 300 m on)
    while (j + 1 < line.length && !vias.has(`${line[j]![0]},${line[j]![1]}`) && dist(line[i]![0], line[i]![1], line[j + 1]![0], line[j + 1]![1]) < 300 && ok(line[i]!, line[j + 1]!)) j++;
    keep.push(line[j]!);
    i = j;
  }
  // and filled in every 10 m, for the heights
  const out: PathPoint[] = [];
  for (let i = 0; i < keep.length; i++) {
    const [x, z] = keep[i]!;
    if (i > 0) {
      const [px, pz] = keep[i - 1]!, n = Math.floor(dist(px, pz, x, z) / 10);
      for (let k = 1; k < n; k++) { const qx = px + (x - px) * k / n, qz = pz + (z - pz) * k / n; out.push({ x: qx, z: qz, y: world.height(qx, qz), w: 22 }); }
    }
    out.push({ x, z, y: world.height(x, z), w: 22 });
  }
  return out;
}

function dry(world: WorldData, a: P2, b: P2): boolean {
  const n = Math.max(1, Math.ceil(dist(a[0], a[1], b[0], b[1]) / 8));
  for (let i = 0; i <= n; i++) if (!world.dry(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)) return false;
  return true;
}

// ---- the gates --------------------------------------------------------------------------------------

/** a line's length to each of its points */
export function pathLengths(path: PathPoint[]): number[] {
  const out = [0];
  for (let i = 1; i < path.length; i++) out.push(out[i - 1]! + dist(path[i - 1]!.x, path[i - 1]!.z, path[i]!.x, path[i]!.z));
  return out;
}

/** where a line is `s` m along it, and which way it's going there */
export function pointAt(path: PathPoint[], len: number[], s: number): PathPoint & { heading: number } {
  let k = 1;
  while (k < len.length - 1 && len[k]! < s) k++;
  const a = path[k - 1]!, b = path[k]!, l = len[k]! - len[k - 1]!, t = l > 0 ? Math.max(0, Math.min(1, (s - len[k - 1]!) / l)) : 0;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: a.y + (b.y - a.y) * t, w: Math.min(a.w, b.w), heading: Math.atan2(b.x - a.x, b.z - a.z) };
}

/**
 * Gates along a line, about every `spacing` m (none closer than half that to the finish), and one
 * at the finish. A gate stands as wide as the road (no narrower than 12 m, no wider than 26 m).
 * Gates never stand in the first `spacing` / 2 m (the start line is where you line up).
 */
export function placeGates(path: PathPoint[], spacing: number): Gate[] {
  const len = pathLengths(path), total = len[len.length - 1]!;
  const n = Math.max(1, Math.round(total / spacing));
  const out: Gate[] = [];
  for (let i = 1; i <= n; i++) {
    // (the last one a few metres short of the very end, so it faces the way you arrive)
    const s = i === n ? Math.max(0, total - 1) : (total * i) / n;
    const p = pointAt(path, len, s);
    out.push({ x: p.x, y: p.y, z: p.z, heading: p.heading, width: Math.max(12, Math.min(26, p.w + 2)), at: s });
  }
  return out;
}

/** heading → a unit (x, z) */
export const dirOf = (h: number): P2 => [Math.sin(h), Math.cos(h)];

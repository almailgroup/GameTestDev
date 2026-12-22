import type { Road } from "../../world/traffic/roads";

/**
 * The way somewhere along the roads: a network of the places they meet (where one's end is at
 * another's end or at a point along it, or two share a point part-way), and the shortest way through
 * it from one point to another, starting and ending at the nearest points of the nearest roads.
 */

type P = [number, number];

/** where a point falls on a road: how far along it, and how far off it */
interface OnRoad { road: number; s: number; d: number; x: number; z: number }

const CELL = 120;
/** how far off the roads a way may start or end (a farm, a camp out in the desert), m */
const AFIELD = 8000;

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

/** a cell's number (its place within ±32768 cells either way) */
const cellKey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);

/**
 * Everything's in flat arrays, and a road is filed only under the cells it runs through: the whole
 * country's roads are a few megabytes. (Filed under every cell of the box round it, a motorway from
 * one end of Kuwait to the other alone was a quarter of a million of them.)
 */
export class RouteFinder {
  /** the stops along each road (its ends, and where it meets another): road after road from `stops[r]`, each a node and which of the road's points it is */
  private readonly stops: Uint32Array;
  private readonly stopNode: Uint32Array;
  private readonly stopK: Uint32Array;
  /** each stop's road */
  private readonly stopRoad: Uint32Array;
  /** each node's stops: `linkOf[linkAt[n] … linkAt[n + 1])` */
  private readonly linkAt: Uint32Array;
  private readonly linkOf: Uint32Array;
  private readonly nodes: number;
  /** which joined-up network each road is part of (one of its roads' numbers), and the biggest one */
  private readonly net: Uint32Array;
  private readonly most: number = 0;
  /** each road's length to each of its points, road after road from `from[r]` */
  private readonly along: Float64Array;
  private readonly from: Uint32Array;
  /** by cell: its first stretch in `inCell` (a road and the point its stretch ends at, two numbers each), and past its last */
  private readonly cells = new Map<number, number>();
  private readonly cellAt: Uint32Array;
  private readonly inCell: Uint32Array;

  /** `snap`: ends closer than this are one junction, m */
  constructor(readonly roads: Road[], snap = 3) {
    const n = roads.length;
    // ---- where they meet: the ends (within `snap` of each other), then any point at one of those,
    // and any point two roads share
    const keys = new Map<number, number>(), corner: [number, number][] = [[0, 0], [0, 0.5], [0.5, 0], [0.5, 0.5]];
    let nodes = 0;
    // (the four grids of cells half a cell apart, so two ends either side of a cell's edge still meet)
    const key = (p: P, q: number) => ((Math.round(p[0] / snap - corner[q]![0]) + 1048576) * 2097152 + Math.round(p[1] / snap - corner[q]![1]) + 1048576) * 4 + q;
    const known = (p: P): number => {
      for (let q = 0; q < 4; q++) { const hit = keys.get(key(p, q)); if (hit !== undefined) return hit; }
      return -1;
    };
    const node = (p: P): number => {
      const hit = known(p);
      if (hit >= 0) return hit;
      for (let q = 0; q < 4; q++) keys.set(key(p, q), nodes);
      return nodes++;
    };
    for (const r of roads) { node(r.pts[0]!); node(r.pts[r.pts.length - 1]!); }
    // (part-way points: to a decimetre, whose road it was; −1: two roads')
    const mid = new Map<number, number>(), dm = (p: P) => (Math.round(p[0] * 10) + 16777216) * 33554432 + Math.round(p[1] * 10) + 16777216;
    roads.forEach((r, i) => {
      for (let k = 1; k < r.pts.length - 1; k++) { const d = dm(r.pts[k]!), had = mid.get(d); mid.set(d, had === undefined || had === i ? i : -1); }
    });
    const stops: number[] = [0], stopNode: number[] = [], stopK: number[] = [], stopRoad: number[] = [];
    roads.forEach((r, i) => {
      const last = r.pts.length - 1;
      r.pts.forEach((p, k) => {
        const at = k === 0 || k === last || mid.get(dm(p)) === -1 ? node(p) : known(p);
        // (two of its points at one junction: the one stop, unless they're its ends)
        if (at < 0 || (k > 0 && k < last && stopNode.length > stops[i]! && stopNode[stopNode.length - 1] === at)) return;
        stopNode.push(at); stopK.push(k); stopRoad.push(i);
      });
      stops.push(stopNode.length);
    });
    keys.clear();
    mid.clear();
    this.nodes = nodes;
    this.stops = Uint32Array.from(stops);
    this.stopNode = Uint32Array.from(stopNode);
    this.stopK = Uint32Array.from(stopK);
    this.stopRoad = Uint32Array.from(stopRoad);
    const linkAt = (this.linkAt = new Uint32Array(nodes + 1));
    for (const a of stopNode) linkAt[a + 1]!++;
    for (let a = 0; a < nodes; a++) linkAt[a + 1]! += linkAt[a]!;
    const linkOf = (this.linkOf = new Uint32Array(stopNode.length)), nextLink = linkAt.slice();
    stopNode.forEach((a, t) => { linkOf[nextLink[a]!++] = t; });
    // ---- how far along each point is
    const from = (this.from = new Uint32Array(n + 1));
    for (let i = 0; i < n; i++) from[i + 1] = from[i]! + roads[i]!.pts.length;
    const along = (this.along = new Float64Array(from[n]!));
    for (let i = 0; i < n; i++) {
      const { pts } = roads[i]!, o = from[i]!;
      for (let k = 1; k < pts.length; k++) along[o + k] = along[o + k - 1]! + Math.hypot(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1]);
    }
    // ---- which roads join up at all
    const net = (this.net = new Uint32Array(n).map((_, i) => i)), top = (i: number): number => { while (net[i] !== i) i = net[i] = net[net[i]!]!; return i; };
    for (let a = 0; a < nodes; a++) for (let q = linkAt[a]! + 1; q < linkAt[a + 1]!; q++) net[top(this.stopRoad[linkOf[q]!]!)] = top(this.stopRoad[linkOf[linkAt[a]!]!]!);
    const size = new Float64Array(n);
    for (let i = 0; i < n; i++) { const t = (net[i] = top(i)); size[t]! += along[from[i + 1]! - 1]!; if (size[t]! > size[this.most]!) this.most = t; }
    // ---- the cells each stretch runs through
    const eachCell = (f: (key: number, road: number, k: number) => void) => {
      for (let i = 0; i < n; i++) {
        const { pts } = roads[i]!;
        if (pts.length === 1) f(cellKey(Math.floor(pts[0]![0] / CELL), Math.floor(pts[0]![1] / CELL)), i, 0);
        for (let k = 1; k < pts.length; k++) {
          const [ax, az] = pts[k - 1]!, [bx, bz] = pts[k]!, x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), c1 = Math.floor(x1 / CELL);
          for (let cx = Math.floor(x0 / CELL); cx <= c1; cx++) {
            // (the part of it over this column of cells)
            let za = az, zb = bz;
            if (x1 > x0) {
              const t0 = (Math.max(x0, cx * CELL) - ax) / (bx - ax), t1 = (Math.min(x1, (cx + 1) * CELL) - ax) / (bx - ax);
              za = az + (bz - az) * t0; zb = az + (bz - az) * t1;
            }
            const d1 = Math.floor(Math.max(za, zb) / CELL);
            for (let cz = Math.floor(Math.min(za, zb) / CELL); cz <= d1; cz++) f(cellKey(cx, cz), i, k);
          }
        }
      }
    };
    const count: number[] = [];
    eachCell(key => { const c = this.cells.get(key); if (c === undefined) { this.cells.set(key, count.length); count.push(1); } else count[c]!++; });
    const cellAt = (this.cellAt = new Uint32Array(count.length + 1));
    for (let c = 0; c < count.length; c++) cellAt[c + 1] = cellAt[c]! + count[c]!;
    const inCell = (this.inCell = new Uint32Array(cellAt[count.length]! * 2)), nextIn = cellAt.slice();
    eachCell((key, road, k) => { const o = nextIn[this.cells.get(key)!]!++ * 2; inCell[o] = road; inCell[o + 1] = k; });
  }

  /** how far along its road a stop is */
  private stopS(t: number): number { return this.along[this.from[this.stopRoad[t]!]! + this.stopK[t]!]!; }

  /** the stops either side of `s` along road `r` */
  private round(r: number, s: number): [number, number] {
    let b = this.stops[r]! + 1;
    const last = this.stops[r + 1]! - 1;
    while (b < last && this.stopS(b) < s) b++;
    return [Math.min(b - 1, last), Math.min(b, last)];
  }

  /** the nearest point of the nearest road to (x, z), looking out to `reach` m (`net`: only of that network's roads) */
  nearest(x: number, z: number, reach = 2000, net = -1): OnRoad | null {
    let best = null as OnRoad | null;
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let ring = 0; ring * CELL <= reach + CELL; ring++) {
      for (let i = cx - ring; i <= cx + ring; i++) for (let j = cz - ring; j <= cz + ring; j += Math.abs(i - cx) === ring || ring === 0 ? 1 : 2 * ring) {
        const c = this.cells.get(cellKey(i, j));
        if (c === undefined) continue;
        for (let q = this.cellAt[c]!, e = this.cellAt[c + 1]!; q < e; q++) {
          if (net >= 0 && this.net[this.inCell[q * 2]!] !== net) continue;
          const o = this.project(this.inCell[q * 2]!, this.inCell[q * 2 + 1]!, x, z);
          if (!best || o.d < best.d) best = o;
        }
      }
      // (found one nearer than the next ring could hold)
      if (best && best.d < ring * CELL) break;
    }
    return best && best.d <= reach ? best : null;
  }

  /** the nearest point to (x, z) of road `r`'s stretch up to its point `k` */
  private project(r: number, k: number, x: number, z: number): OnRoad {
    const pts = this.roads[r]!.pts, [bx, bz] = pts[k]!;
    if (!k) return { road: r, s: 0, d: Math.hypot(x - bx, z - bz), x: bx, z: bz };
    const [ax, az] = pts[k - 1]!, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, o = this.from[r]! + k;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0, px = ax + dx * t, pz = az + dz * t;
    return { road: r, s: this.along[o - 1]! + (this.along[o]! - this.along[o - 1]!) * t, d: Math.hypot(x - px, z - pz), x: px, z: pz };
  }

  /** a road's points from `s0` to `s1` along it (either way) */
  private piece(r: number, s0: number, s1: number): P[] {
    const pts = this.roads[r]!.pts, al = this.along.subarray(this.from[r]!, this.from[r + 1]!), at = (s: number): P => {
      let k = 1;
      while (k < al.length - 1 && al[k]! < s) k++;
      const l = al[k]! - al[k - 1]!, t = l > 0 ? (s - al[k - 1]!) / l : 0;
      return [pts[k - 1]![0] + (pts[k]![0] - pts[k - 1]![0]) * t, pts[k - 1]![1] + (pts[k]![1] - pts[k - 1]![1]) * t];
    };
    const out: P[] = [at(s0)];
    if (s1 >= s0) { for (let k = 0; k < al.length; k++) if (al[k]! > s0 && al[k]! < s1) out.push(pts[k]!); }
    else for (let k = al.length - 1; k >= 0; k--) if (al[k]! < s0 && al[k]! > s1) out.push(pts[k]!);
    out.push(at(s1));
    return out;
  }

  /**
   * The way from (x0, z0) to (x1, z1) along the roads: its points (from the start, by way of the
   * nearest road, to the end) and its length; null if there are no roads near either, or none join.
   */
  find(x0: number, z0: number, x1: number, z1: number): { pts: P[]; length: number; startRoad: number } | null {
    let a = this.nearest(x0, z0, AFIELD), b = this.nearest(x1, z1, AFIELD);
    if (!a || !b) return null;
    // (roads that don't join, one of them a scrap that side streets reach: from and to the nearest of the network's)
    if (this.net[a.road] !== this.net[b.road]) {
      a = this.nearest(x0, z0, AFIELD, this.most);
      b = this.nearest(x1, z1, AFIELD, this.most);
      if (!a || !b) return null;
    }
    const lead = (pts: P[]): P[] => [[x0, z0], ...pts, [x1, z1]];
    // (on the same road: along it)
    if (a.road === b.road) {
      const pts = this.piece(a.road, a.s, b.s);
      return { pts: lead(pts), length: a.d + Math.abs(b.s - a.s) + b.d, startRoad: a.road };
    }
    const n = this.nodes, cost = new Float64Array(n).fill(Infinity), heap = new Heap();
    // (how each node was come to: from which stop to which of the same road; −1: from the start)
    const viaFrom = new Int32Array(n).fill(-1), viaTo = new Int32Array(n).fill(-1);
    const reach = (t: number, c: number, from: number) => {
      const v = this.stopNode[t]!;
      if (c < cost[v]!) { cost[v] = c; viaFrom[v] = from; viaTo[v] = t; heap.push(c, v); }
    };
    for (const t of this.round(a.road, a.s)) reach(t, Math.abs(this.stopS(t) - a.s), -1);
    const [e0, e1] = this.round(b.road, b.s), n0 = this.stopNode[e0]!, n1 = this.stopNode[e1]!, d0 = Math.abs(b.s - this.stopS(e0)), d1 = Math.abs(this.stopS(e1) - b.s);
    while (heap.size) {
      const [c, u] = heap.pop();
      if (c > cost[u]!) continue;
      // (once both stops round the end are settled no shorter way is left)
      if (c > Math.min(cost[n0]! + d0, cost[n1]! + d1)) break;
      for (let q = this.linkAt[u]!, e = this.linkAt[u + 1]!; q < e; q++) {
        const t = this.linkOf[q]!, r = this.stopRoad[t]!, s = this.stopS(t);
        if (t > this.stops[r]!) reach(t - 1, c + s - this.stopS(t - 1), t);
        if (t + 1 < this.stops[r + 1]!) reach(t + 1, c + this.stopS(t + 1) - s, t);
      }
    }
    const t0 = cost[n0]! + d0, t1 = cost[n1]! + d1;
    if (!Number.isFinite(Math.min(t0, t1))) return null;
    const end = t0 <= t1 ? e0 : e1;
    // back from the end's stop to the start's, stretches of one road run together
    const legs: { r: number; s0: number; s1: number }[] = [{ r: b.road, s0: this.stopS(end), s1: b.s }];
    let u = this.stopNode[end]!;
    for (; viaFrom[u]! >= 0; u = this.stopNode[viaFrom[u]!]!) {
      const f = viaFrom[u]!, t = viaTo[u]!, r = this.stopRoad[t]!, s0 = this.stopS(f), s1 = this.stopS(t), top = legs[legs.length - 1]!;
      if (top.r === r && Math.abs(top.s0 - s1) < 1e-6 && (top.s1 - top.s0) * (s1 - s0) >= 0) top.s0 = s0;
      else legs.push({ r, s0, s1 });
    }
    legs.push({ r: a.road, s0: a.s, s1: this.stopS(viaTo[u]!) });
    legs.reverse();
    const pts: P[] = [];
    for (const { r, s0, s1 } of legs) pts.push(...this.piece(r, s0, s1).slice(pts.length ? 1 : 0));
    return { pts: lead(pts), length: a.d + Math.min(t0, t1) + b.d, startRoad: a.road };
  }

  /** the roads near (x, z), out to `r` m (for drawing) */
  roadsNear(x: number, z: number, r: number, out: Set<number>): Set<number> {
    out.clear();
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
      const c = this.cells.get(cellKey(cx, cz));
      if (c !== undefined) for (let q = this.cellAt[c]!, e = this.cellAt[c + 1]!; q < e; q++) out.add(this.inCell[q * 2]!);
    }
    return out;
  }
}

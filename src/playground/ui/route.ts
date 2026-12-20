import type { Road } from "../../world/traffic/roads";

/**
 * The way somewhere along the roads: the roads (split at their junctions, as traffic drives them)
 * as a network of their ends, and the shortest way through it from one point to another, starting
 * and ending at the nearest points of the nearest roads.
 */

type P = [number, number];

/** where a point falls on a road: how far along it, and how far off it */
interface OnRoad { road: number; s: number; d: number; x: number; z: number }

const CELL = 120;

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

export class RouteFinder {
  /** each road's two ends' nodes */
  private readonly ends: [number, number][] = [];
  /** each node's roads */
  private readonly links: number[][] = [];
  private readonly lengths: number[] = [];
  /** each road's length to each of its points */
  private readonly along: number[][] = [];
  private readonly cells = new Map<string, number[]>();
  private readonly nodeAt: P[] = [];

  /** `snap`: ends closer than this are one junction, m */
  constructor(readonly roads: Road[], snap = 3) {
    const keys = new Map<string, number>();
    const node = (p: P): number => {
      // (the four cells round it, so two ends either side of a cell's edge still meet)
      const fx = p[0] / snap, fz = p[1] / snap;
      for (const ox of [0, -0.5]) for (const oz of [0, -0.5]) {
        const k = `${Math.round(fx + ox)},${Math.round(fz + oz)},${ox},${oz}`;
        const hit = keys.get(k);
        if (hit !== undefined) return hit;
      }
      const id = this.nodeAt.length;
      this.nodeAt.push(p);
      this.links.push([]);
      for (const ox of [0, -0.5]) for (const oz of [0, -0.5]) keys.set(`${Math.round(fx + ox)},${Math.round(fz + oz)},${ox},${oz}`, id);
      return id;
    };
    roads.forEach((r, i) => {
      const a = node(r.pts[0]!), b = node(r.pts[r.pts.length - 1]!);
      this.ends.push([a, b]);
      this.links[a]!.push(i);
      if (b !== a) this.links[b]!.push(i);
      const al = [0];
      for (let k = 1; k < r.pts.length; k++) al.push(al[k - 1]! + Math.hypot(r.pts[k]![0] - r.pts[k - 1]![0], r.pts[k]![1] - r.pts[k - 1]![1]));
      this.along.push(al);
      this.lengths.push(al[al.length - 1]!);
      // (indexed by the cells its points' bounding box covers)
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const [x, z] of r.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
        const k = `${cx},${cz}`;
        (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(i);
      }
    });
  }

  /** the nearest point of the nearest road to (x, z), looking out to `reach` m */
  nearest(x: number, z: number, reach = 2000): OnRoad | null {
    let best = null as OnRoad | null;
    for (let ring = 0; ring * CELL <= reach + CELL; ring++) {
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
      for (let i = cx - ring; i <= cx + ring; i++) for (let j = cz - ring; j <= cz + ring; j++) {
        if (Math.max(Math.abs(i - cx), Math.abs(j - cz)) !== ring) continue;
        for (const r of this.cells.get(`${i},${j}`) ?? []) {
          const o = this.project(r, x, z);
          if (!best || o.d < best.d) best = o;
        }
      }
      // (found one nearer than the next ring could hold)
      if (best && best.d < ring * CELL) break;
    }
    return best && best.d <= reach ? best : null;
  }

  private project(r: number, x: number, z: number): OnRoad {
    const pts = this.roads[r]!.pts, al = this.along[r]!;
    let best: OnRoad = { road: r, s: 0, d: Infinity, x: pts[0]![0], z: pts[0]![1] };
    for (let k = 1; k < pts.length; k++) {
      const [ax, az] = pts[k - 1]!, [bx, bz] = pts[k]!, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
      const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
      if (d < best.d) best = { road: r, s: al[k - 1]! + (al[k]! - al[k - 1]!) * t, d, x: px, z: pz };
    }
    return best;
  }

  /** a road's points from `s0` to `s1` along it (either way) */
  private piece(r: number, s0: number, s1: number): P[] {
    const pts = this.roads[r]!.pts, al = this.along[r]!, at = (s: number): P => {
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
    const a = this.nearest(x0, z0), b = this.nearest(x1, z1);
    if (!a || !b) return null;
    const lead = (pts: P[]): P[] => [[x0, z0], ...pts, [x1, z1]];
    // (on the same road: along it)
    if (a.road === b.road) {
      const pts = this.piece(a.road, a.s, b.s);
      return { pts: lead(pts), length: a.d + Math.abs(b.s - a.s) + b.d, startRoad: a.road };
    }
    const n = this.nodeAt.length, cost = new Float64Array(n).fill(Infinity), via = new Int32Array(n).fill(-1);
    const heap = new Heap();
    const [a0, a1] = this.ends[a.road]!, la = this.lengths[a.road]!;
    cost[a0] = a.s; heap.push(a.s, a0);
    if (la - a.s < cost[a1]!) { cost[a1] = la - a.s; heap.push(la - a.s, a1); }
    const [b0, b1] = this.ends[b.road]!, lb = this.lengths[b.road]!;
    while (heap.size) {
      const [c, u] = heap.pop();
      if (c > cost[u]!) continue;
      // (once both of the end road's ends are settled no shorter way is left)
      if (c > Math.min(cost[b0]! + b.s, cost[b1]! + lb - b.s)) break;
      for (const r of this.links[u]!) {
        if (r === a.road) continue;
        const [e0, e1] = this.ends[r]!, v = e0 === u ? e1 : e0, nc = c + this.lengths[r]!;
        if (nc < cost[v]!) { cost[v] = nc; via[v] = r; heap.push(nc, v); }
      }
    }
    const t0 = cost[b0]! + b.s, t1 = cost[b1]! + lb - b.s;
    if (!Number.isFinite(Math.min(t0, t1))) return null;
    const endNode = t0 <= t1 ? b0 : b1;
    // back from the end road's end to the start road's
    const chain: { r: number; to: number }[] = [];
    for (let u = endNode; via[u]! >= 0;) {
      const r = via[u]!, [e0, e1] = this.ends[r]!;
      chain.push({ r, to: u });
      u = e0 === u ? e1 : e0;
    }
    chain.reverse();
    const startNode = chain.length ? (this.ends[chain[0]!.r]![0] === chain[0]!.to ? this.ends[chain[0]!.r]![1] : this.ends[chain[0]!.r]![0]) : endNode;
    const pts: P[] = [...this.piece(a.road, a.s, startNode === a0 ? 0 : la)];
    for (const { r, to } of chain) {
      const fromStart = this.ends[r]![1] === to;
      pts.push(...this.piece(r, fromStart ? 0 : this.lengths[r]!, fromStart ? this.lengths[r]! : 0).slice(1));
    }
    pts.push(...this.piece(b.road, endNode === b0 ? 0 : lb, b.s).slice(1));
    return { pts: lead(pts), length: a.d + Math.min(t0, t1) + b.d, startRoad: a.road };
  }

  /** the roads near (x, z), out to `r` m (for drawing) */
  roadsNear(x: number, z: number, r: number, out: Set<number>): Set<number> {
    out.clear();
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) for (const i of this.cells.get(`${cx},${cz}`) ?? []) out.add(i);
    return out;
  }
}

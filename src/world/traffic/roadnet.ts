import type { Road } from "./roads";

/**
 * Questions about a set of roads as a network: what road is a point on, where does a line first
 * meet one, where do they join. Used to lay the streets (so pavements stop at a road's mouth and a
 * side street runs right into the road it meets), to cut the roads into junction-to-junction
 * lengths for traffic, and to check the layout.
 */
type P2 = [number, number];

export class RoadGrid {
  private readonly ax: number[] = [];
  private readonly az: number[] = [];
  private readonly bx: number[] = [];
  private readonly bz: number[] = [];
  private readonly of: number[] = [];
  private readonly cells = new Map<number, number[]>();

  constructor(readonly roads: Road[], private readonly cell = 40) {
    roads.forEach((r, k) => {
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1]!, b = r.pts[i]!, n = this.ax.length;
        this.ax.push(a[0]); this.az.push(a[1]); this.bx.push(b[0]); this.bz.push(b[1]); this.of.push(k);
        const m = r.width / 2 + 2;
        for (let cx = Math.floor((Math.min(a[0], b[0]) - m) / cell); cx <= Math.floor((Math.max(a[0], b[0]) + m) / cell); cx++) {
          for (let cz = Math.floor((Math.min(a[1], b[1]) - m) / cell); cz <= Math.floor((Math.max(a[1], b[1]) + m) / cell); cz++) {
            const key = cx * 100003 + cz;
            (this.cells.get(key) ?? this.cells.set(key, []).get(key)!).push(n);
          }
        }
      }
    });
  }

  private gap(n: number, x: number, z: number): number {
    const ax = this.ax[n]!, az = this.az[n]!, dx = this.bx[n]! - ax, dz = this.bz[n]! - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - ax - dx * t, z - az - dz * t);
  }

  /**
   * The road whose carriageway (x, z) is on (or within `margin` of; no more than 2 m), leaving out
   * road `except` and any the `skip` test rejects: its index, or -1.
   */
  on(x: number, z: number, margin = 0, except = -1, skip?: (road: number) => boolean): number {
    const list = this.cells.get(Math.floor(x / this.cell) * 100003 + Math.floor(z / this.cell));
    if (!list) return -1;
    for (const n of list) {
      const k = this.of[n]!;
      if (k === except || skip?.(k)) continue;
      if (this.gap(n, x, z) < this.roads[k]!.width / 2 + margin) return k;
    }
    return -1;
  }

  /** The nearest road's centre line within `reach` of (x, z): which road, and how far. */
  nearest(x: number, z: number, reach: number, except = -1): { road: number; d: number } | null {
    let best = reach, road = -1;
    const c = this.cell, k = Math.ceil(reach / c);
    const cx = Math.floor(x / c), cz = Math.floor(z / c);
    for (let i = cx - k; i <= cx + k; i++) for (let j = cz - k; j <= cz + k; j++) {
      const list = this.cells.get(i * 100003 + j);
      if (!list) continue;
      for (const n of list) {
        if (this.of[n] === except) continue;
        const d = this.gap(n, x, z);
        if (d < best) { best = d; road = this.of[n]!; }
      }
    }
    return road < 0 ? null : { road, d: best };
  }

  /**
   * Going from (x, z) along (ux, uz), the first road's centre line met between `near` and `far`
   * metres on (of the roads `accept` allows): how far, which road, and the sine of the angle
   * they meet at.
   */
  cast(x: number, z: number, ux: number, uz: number, near: number, far: number, accept: (road: number) => boolean): { t: number; road: number; sin: number } | null {
    let best: { t: number; road: number; sin: number } | null = null;
    for (let n = 0; n < this.ax.length; n++) {
      const k = this.of[n]!;
      if (!accept(k)) continue;
      const ax = this.ax[n]!, az = this.az[n]!, dx = this.bx[n]! - ax, dz = this.bz[n]! - az;
      const den = ux * dz - uz * dx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((ax - x) * dz - (az - z) * dx) / den, u = ((ax - x) * uz - (az - z) * ux) / den;
      if (u < 0 || u > 1 || t < near || t > far) continue;
      if (!best || t < best.t) best = { t, road: k, sin: Math.abs(den) / (Math.hypot(dx, dz) || 1) };
    }
    return best;
  }
}

const lengthsOf = (pts: P2[]): number[] => {
  const out = [0];
  for (let i = 1; i < pts.length; i++) out.push(out[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  return out;
};

/** how far along a line the point nearest (x, z) is, and how far off the line (x, z) is */
function project(pts: P2[], len: number[], x: number, z: number): { s: number; d: number } {
  let best = Infinity, s = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]!, dx = pts[i]![0] - ax, dz = pts[i]![1] - az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) { best = d; s = len[i - 1]! + t * Math.sqrt(l2); }
  }
  return { s, d: best };
}

/**
 * The same roads cut into junction-to-junction lengths: each road is cut wherever another crosses
 * it and wherever another's end comes into it, so that every junction is a place where road ends
 * meet (which is what traffic needs to turn there).
 */
export function splitAtJunctions(roads: Road[]): Road[] {
  const lens = roads.map(r => lengthsOf(r.pts));
  const box = roads.map(r => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of r.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const m = r.width / 2 + 3;
    return [x0 - m, x1 + m, z0 - m, z1 + m] as const;
  });
  const out: Road[] = [];
  roads.forEach((r, i) => {
    const len = lens[i]!, total = len[len.length - 1]!, cuts: number[] = [];
    const bi = box[i]!;
    roads.forEach((o, j) => {
      if (j === i) return;
      const bj = box[j]!;
      if (bj[0] > bi[1] || bj[1] < bi[0] || bj[2] > bi[3] || bj[3] < bi[2]) return;
      // (bridges and what passes under them don't join)
      if ((r.ys || o.ys) && Math.abs((r.ys?.[0] ?? r.y ?? 0) - (o.ys?.[0] ?? o.y ?? 0)) > 2) return;
      // where they cross
      for (let a = 1; a < r.pts.length; a++) for (let b = 1; b < o.pts.length; b++) {
        const [x1, z1] = r.pts[a - 1]!, [x2, z2] = r.pts[a]!, [x3, z3] = o.pts[b - 1]!, [x4, z4] = o.pts[b]!;
        const d = (x2 - x1) * (z4 - z3) - (z2 - z1) * (x4 - x3);
        if (Math.abs(d) < 1e-9) continue;
        const t = ((x3 - x1) * (z4 - z3) - (z3 - z1) * (x4 - x3)) / d, u = ((x3 - x1) * (z2 - z1) - (z3 - z1) * (x2 - x1)) / d;
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) cuts.push(len[a - 1]! + t * (len[a]! - len[a - 1]!));
      }
      // where the other's ends come into this one
      for (const e of [o.pts[0]!, o.pts[o.pts.length - 1]!]) {
        const p = project(r.pts, len, e[0], e[1]);
        if (p.d < r.width / 2 + 2) cuts.push(p.s);
      }
    });
    cuts.sort((a, b) => a - b);
    const at: number[] = [];
    for (const s of cuts) if (s > 6 && s < total - 6 && (!at.length || s - at[at.length - 1]! > 6)) at.push(s);
    if (!at.length) { out.push(r); return; }
    const stops = [0, ...at, total];
    for (let k = 1; k < stops.length; k++) {
      const s0 = stops[k - 1]!, s1 = stops[k]!, pts: P2[] = [], ys: number[] = [];
      const add = (s: number) => {
        let n = 1;
        while (n < r.pts.length - 1 && len[n]! < s) n++;
        const a = r.pts[n - 1]!, b = r.pts[n]!, t = (s - len[n - 1]!) / (len[n]! - len[n - 1]! || 1);
        pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        if (r.ys) ys.push(r.ys[n - 1]! + (r.ys[n]! - r.ys[n - 1]!) * t);
      };
      add(s0);
      for (let n = 1; n < r.pts.length - 1; n++) if (len[n]! > s0 + 0.5 && len[n]! < s1 - 0.5) { pts.push(r.pts[n]!); if (r.ys) ys.push(r.ys[n]!); }
      add(s1);
      out.push({ ...r, pts, ...(r.ys ? { ys } : {}) });
    }
  });
  return out;
}

/** A road's end that meets no other road: where, and on which road. */
export interface LooseEnd { road: number; x: number; z: number; name?: string; kind: Road["kind"] }

/** The ends of roads that come within reach of no other road (a road that just stops). */
export function looseEnds(roads: Road[], slack = 2): LooseEnd[] {
  const grid = new RoadGrid(roads), out: LooseEnd[] = [];
  roads.forEach((r, i) => {
    for (const e of [r.pts[0]!, r.pts[r.pts.length - 1]!]) {
      if (grid.on(e[0], e[1], slack, i) < 0) out.push({ road: i, x: e[0], z: e[1], name: r.name, kind: r.kind });
    }
  });
  return out;
}

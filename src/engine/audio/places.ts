import type { Source } from "./mix";

/**
 * Where the sounds come from, found quickly from the game's own data: the nearest point on any of a
 * set of lines (the highways, the main roads), how busy a place is (cafés, shops), how built-up, and
 * the nearest few spots of a kind. Pure (no Web Audio), for the tests.
 */

/** The nearest point on a set of polylines, through a grid of their segments. */
export class SegmentIndex {
  private readonly cells = new Map<number, number[]>();
  /** segments: ax, az, bx, bz, one after another */
  private readonly seg: number[] = [];
  constructor(lines: readonly { pts: readonly (readonly [number, number])[] }[], private readonly cell = 250) {
    for (const l of lines) for (let i = 1; i < l.pts.length; i++) {
      const [ax, az] = l.pts[i - 1]!, [bx, bz] = l.pts[i]!, k = this.seg.length / 4;
      this.seg.push(ax, az, bx, bz);
      const i0 = Math.floor(Math.min(ax, bx) / cell), i1 = Math.floor(Math.max(ax, bx) / cell);
      const j0 = Math.floor(Math.min(az, bz) / cell), j1 = Math.floor(Math.max(az, bz) / cell);
      for (let j = j0; j <= j1; j++) for (let ii = i0; ii <= i1; ii++) {
        const key = SegmentIndex.key(ii, j);
        (this.cells.get(key) ?? this.cells.set(key, []).get(key)!).push(k);
      }
    }
  }
  get size(): number { return this.seg.length / 4; }
  private static key(i: number, j: number): number { return (i + 32768) * 65536 + (j + 32768); }

  /** The nearest point within `maxR` of (x, z), into `out` (d is Infinity if there's none). */
  nearest(x: number, z: number, maxR: number, out: Source): Source {
    out.d = Infinity;
    const c = this.cell, ci = Math.floor(x / c), cj = Math.floor(z / c), rings = Math.ceil(maxR / c) + 1;
    let best = maxR * maxR, bx = 0, bz = 0, found = false;
    for (let r = 0; r <= rings; r++) {
      // (every cell r rings out is at least (r − 1) cells away: nothing nearer can be found there)
      if (found && (r - 1) * c * (r - 1) * c > best) break;
      for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
        if (r > 0 && i !== ci - r && i !== ci + r && j !== cj - r && j !== cj + r) continue;
        const list = this.cells.get(SegmentIndex.key(i, j));
        if (!list) continue;
        for (const k of list) {
          const s = this.seg, ax = s[k * 4]!, az = s[k * 4 + 1]!, dx = s[k * 4 + 2]! - ax, dz = s[k * 4 + 3]! - az;
          const l2 = dx * dx + dz * dz, t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
          const px = ax + dx * t, pz = az + dz * t, d2 = (x - px) ** 2 + (z - pz) ** 2;
          if (d2 < best) { best = d2; bx = px; bz = pz; found = true; }
        }
      }
    }
    if (found) { out.d = Math.sqrt(best); out.x = bx; out.z = bz; }
    return out;
  }
}

/** How much of something is round a point: weighted points in a grid, summed within a radius (falling off toward its edge). */
export class Density {
  private readonly cells = new Map<number, number[]>();
  constructor(points: readonly { x: number; z: number; w: number }[], private readonly cell = 60) {
    for (const p of points) {
      const key = Density.key(Math.floor(p.x / cell), Math.floor(p.z / cell));
      (this.cells.get(key) ?? this.cells.set(key, []).get(key)!).push(p.x, p.z, p.w);
    }
  }
  private static key(i: number, j: number): number { return (i + 32768) * 65536 + (j + 32768); }

  at(x: number, z: number, r: number): number {
    const c = this.cell, n = Math.ceil(r / c), ci = Math.floor(x / c), cj = Math.floor(z / c);
    let sum = 0;
    for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
      const list = this.cells.get(Density.key(i, j));
      if (!list) continue;
      for (let k = 0; k < list.length; k += 3) {
        const d = Math.hypot(list[k]! - x, list[k + 1]! - z);
        if (d < r) sum += list[k + 2]! * (1 - d / r);
      }
    }
    return sum;
  }
}

/**
 * How built-up it is, 0 … 1: all of Kuwait City's own square, fading out over `fade` m past its
 * edge (as the haze does), and each town within its radius, fading over 400 m past it.
 */
export function urbanity(city: { x0: number; z0: number; size: number } | null, towns: readonly { x: number; z: number; r: number }[], fade = 1500): (x: number, z: number) => number {
  return (x, z) => {
    let u = 0;
    if (city) {
      const out = Math.max(0, city.x0 - x, x - city.x0 - city.size, city.z0 - z, z - city.z0 - city.size);
      u = 1 - Math.min(1, out / fade);
      u = u * u * (3 - 2 * u);
    }
    for (const t of towns) {
      if (u >= 1) break;
      const d = Math.hypot(x - t.x, z - t.z) - t.r;
      if (d < 400) u = Math.max(u, 0.8 * (d <= 0 ? 1 : 1 - d / 400));
    }
    return u;
  };
}

/** The `outs.length` nearest of `pts` (x, z, …) to (x, z), nearest first; any not found get d = Infinity. Returns the nearest's index (−1 if none). */
export function nearestOf(pts: readonly { x: number; z: number }[], x: number, z: number, outs: Source[]): number {
  for (const o of outs) o.d = Infinity;
  let first = -1;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!, d = Math.hypot(p.x - x, p.z - z);
    for (let k = 0; k < outs.length; k++) {
      if (d >= outs[k]!.d) continue;
      // (push the rest down one)
      for (let m = outs.length - 1; m > k; m--) { const a = outs[m]!, b = outs[m - 1]!; a.d = b.d; a.x = b.x; a.z = b.z; }
      const o = outs[k]!;
      o.d = d; o.x = p.x; o.z = p.z;
      if (k === 0) first = i;
      break;
    }
  }
  return first;
}

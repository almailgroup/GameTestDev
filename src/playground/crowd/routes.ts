import type { FootMap } from "./footmap";
import type { Way } from "./steer";
import type { Link, P2, Walk, WalkNet } from "./walks";

/**
 * How someone gets from here to there on foot: onto the nearest pavement, along the pavements and
 * over the roads at the crossings (or, a quiet street, wherever it suits), and off again to the door
 * they're going to. A search over the walks (walks.ts), nearest first; the short ends, and anything
 * with no road between, are found on the map of what's solid (footmap.ts).
 */

/** Where a place joins the pavements: the walk, the point of it, and the way from there to the place (its last point the place itself). */
export interface Access { walk: Walk; i: number; path: P2[]; len: number }

/** what going over a road counts for besides its length, m: at the lights, a zebra, a street, a main road away from any */
const OVER = { lit: 6, zebra: 5, street: 7, main: 70, open: 1 } as const;
/** the most points looked at in one search */
const MOST = 2600;

const isRoad = (net: WalkNet) => (x: number, z: number) => (net.onRoad(x, z, 0.1) ? Infinity : 1);

export class Router {
  private stamp = 0;
  private readonly hf: number[] = [];
  private readonly hw: Walk[] = [];
  private readonly hi: number[] = [];
  /** the last search's points looked at (for the readout and the tests) */
  looked = 0;

  constructor(private readonly net: WalkNet, private readonly foot: FootMap | null, private readonly way: (ax: number, az: number, bx: number, bz: number) => boolean) {}

  /**
   * Where (x, z) joins the pavements within `r`: up to `most` ways, the nearest first, each clear to
   * walk and over no road (round parked cars and walls where there's a map of them).
   */
  access(x: number, z: number, r = 45, most = 2): Access[] {
    const out: Access[] = [], near = this.net.nearest(x, z, r);
    let tried = 0;
    for (const c of near) {
      if (out.length >= most || tried >= 6) break;
      if (out.some(o => o.walk === c.walk)) continue;
      const [px, pz] = c.walk.pts[c.i]!;
      if (c.walk.cross[c.i]) continue;
      if (c.d < 1.2) { out.push({ walk: c.walk, i: c.i, path: [[x, z]], len: c.d }); continue; }
      tried++;
      if (this.overRoad(px, pz, x, z)) continue;
      if (this.way(px, pz, x, z)) { out.push({ walk: c.walk, i: c.i, path: [[x, z]], len: c.d }); continue; }
      const p = this.foot?.path(px, pz, x, z, { reach: 9, most: 3500, cost: isRoad(this.net) });
      if (!p) continue;
      const len = lengthOf(px, pz, p);
      if (len < c.d * 3 + 12) out.push({ walk: c.walk, i: c.i, path: p, len });
    }
    return out;
  }

  /** does the straight line go over any road? */
  private overRoad(ax: number, az: number, bx: number, bz: number): boolean {
    this.net.barred(ax, az, bx, bz);
    return this.net.crossed;
  }

  /** Straight there, or round what's between, with no road to cross: null if there isn't a way (or it's far). */
  direct(ax: number, az: number, bx: number, bz: number, most = 45): P2[] | null {
    const d = Math.hypot(bx - ax, bz - az);
    if (d > most || this.overRoad(ax, az, bx, bz)) return null;
    if (this.way(ax, az, bx, bz)) return [[bx, bz]];
    const p = this.foot?.path(ax, az, bx, bz, { reach: 10, most: 4500, cost: isRoad(this.net) }) ?? null;
    return p && lengthOf(ax, az, p) < d * 2 + 14 ? p : null;
  }

  /**
   * The way from (x, z) to one of `to`'s ends, by the pavements: written into `out` (false: there's no
   * way). `side`: how far to their right someone keeps from the middle of the pavement, m.
   */
  find(x: number, z: number, from: readonly Access[], to: readonly Access[], out: Way, side = 0): boolean {
    if (!from.length || !to.length) return false;
    const stamp = ++this.stamp, hf = this.hf, hw = this.hw, hi = this.hi;
    hf.length = hw.length = hi.length = 0;
    let gx = 0, gz = 0;
    for (const t of to) { gx += t.walk.pts[t.i]![0]; gz += t.walk.pts[t.i]![1]; }
    gx /= to.length; gz /= to.length;
    let slack = 0;
    for (const t of to) slack = Math.max(slack, Math.hypot(t.walk.pts[t.i]![0] - gx, t.walk.pts[t.i]![1] - gz));
    const est = (w: Walk, i: number) => Math.max(0, Math.hypot(w.pts[i]![0] - gx, w.pts[i]![1] - gz) - slack);
    const reach = (w: Walk, i: number, g: number, by: { walk: Walk; i: number; link: Link } | null) => {
      if (w.stamp !== stamp) { w.stamp = stamp; (w.g ??= new Float64Array(w.pts.length)).fill(Infinity); (w.by ??= new Array(w.pts.length)).fill(null); }
      if (g >= w.g![i]!) return;
      w.g![i] = g; w.by![i] = by;
      push(hf, hw, hi, g + est(w, i), w, i);
    };
    for (const a of from) if (!a.walk.gone) reach(a.walk, a.i, a.len, null);
    // (where walks join is worked out ahead of time near you: only a few more here, or it'd be a long while)
    let best = Infinity, end: { walk: Walk; i: number; to: Access } | null = null, looked = 0, more = 6;
    while (hf.length && looked < MOST) {
      const f = hf[0]!, w = hw[0]!, i = hi[0]!;
      pop(hf, hw, hi);
      if (f >= best) break;
      const g = w.g![i]!;
      if (g + est(w, i) < f - 1e-6) continue;
      looked++;
      for (const t of to) if (t.walk === w) { const c = g + Math.abs(w.cum[t.i]! - w.cum[i]!) + t.len; if (c < best) { best = c; end = { walk: w, i, to: t }; } }
      const links = w.links ?? (more-- > 0 ? this.net.linksOf(w) : null);
      if (links) for (const l of links) {
        if (l.to.gone) continue;
        const a = w.pts[l.i]!, b = l.to.pts[l.j]!, o = l.over;
        let c = Math.abs(w.cum[l.i]! - w.cum[i]!);
        if (o) { c += OVER[o.how]; let px = a[0], pz = a[1]; for (const q of o.via) { c += Math.hypot(q[0] - px, q[1] - pz); px = q[0]; pz = q[1]; } c += Math.hypot(b[0] - px, b[1] - pz); }
        else c += Math.hypot(b[0] - a[0], b[1] - a[1]) + (l.cross ? OVER.street : 0);
        reach(l.to, l.j, g + c, { walk: w, i, link: l });
      }
    }
    this.looked = looked;
    if (!end) return false;
    // back from the end to the start …
    const hops: { walk: Walk; i: number; link: Link }[] = [];
    let w = end.walk, i = end.i, start: Access | null = null;
    for (let n = 0; n < 200; n++) {
      const by: { walk: Walk; i: number; link: Link } | null = w.by![i]!;
      if (!by) { start = from.find(a => a.walk === w && a.i === i) ?? null; break; }
      hops.push(by);
      w = by.walk; i = by.i;
    }
    if (!start) return false;
    // … and the points from there on
    out.clear(x, z);
    for (let k = start.path.length - 2; k >= 0; k--) out.add(start.path[k]![0], start.path[k]![1]);
    this.along(out, start.walk, start.i, start.i, side);
    for (let h = hops.length - 1; h >= 0; h--) {
      const { walk, i: at, link } = hops[h]!;
      this.along(out, walk, at, link.i, side);
      if (link.over) for (const q of link.over.via) out.add(q[0], q[1], q[2]);
      const p = link.to.pts[link.j]!;
      out.add(p[0], p[1], link.cross && !link.over ? 1 : 0);
    }
    this.along(out, end.walk, end.i, end.to.i, side);
    for (const p of end.to.path) out.add(p[0], p[1]);
    this.tidy(out);
    return true;
  }

  /** a walk's points from i to j (both), kept `side` m to the right of its middle where there's room */
  private along(out: Way, w: Walk, i: number, j: number, side: number): void {
    const d = i <= j ? 1 : -1;
    for (let k = i; ; k += d) {
      const p = w.pts[k]!;
      let x = p[0], z = p[1];
      if (side && !w.cross[k]) {
        const a = w.pts[Math.max(0, k - 1)]!, b = w.pts[Math.min(w.pts.length - 1, k + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        // (their right, going this way)
        const nx = -(b[1] - a[1]) / l * d, nz = (b[0] - a[0]) / l * d;
        for (const s of [side, side / 2]) {
          const qx = p[0] + nx * s, qz = p[1] + nz * s;
          if ((this.foot && this.foot.gap(qx, qz) < 0.38) || this.net.onRoad(qx, qz, 0.25)) continue;
          x = qx; z = qz;
          break;
        }
      }
      // (a side street's mouth: over a road)
      out.add(x, z, w.cross[k] ? 1 : k !== i && w.cross[k - d] ? 1 : 0);
      if (k === j) break;
    }
  }

  /** Drop the points that only make it wander: a zigzag at a corner, a step back at the start. */
  private tidy(w: Way): void {
    for (let pass = 0; pass < 2; pass++) {
      let n = 0, px = w.ox, pz = w.oz;
      for (let k = 0; k < w.n; k++) {
        const x = w.x[k]!, z = w.z[k]!;
        if (k < w.n - 1 && !w.road[k] && !w.road[k + 1]) {
          const nx = w.x[k + 1]!, nz = w.z[k + 1]!, d = Math.hypot(nx - px, nz - pz);
          if (Math.hypot(x - px, z - pz) < 0.4 || (d < 8 && this.way(px, pz, nx, nz) && !this.overRoad(px, pz, nx, nz))) continue;
        }
        w.x[n] = x; w.z[n] = z; w.road[n] = w.road[k]!;
        n++; px = x; pz = z;
      }
      w.n = n;
    }
    w.k = 0;
  }
}

export function lengthOf(ax: number, az: number, p: readonly P2[]): number {
  let l = 0, x = ax, z = az;
  for (const q of p) { l += Math.hypot(q[0] - x, q[1] - z); x = q[0]; z = q[1]; }
  return l;
}

function push(f: number[], w: Walk[], ix: number[], v: number, walk: Walk, at: number): void {
  let i = f.length;
  f.push(v); w.push(walk); ix.push(at);
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (f[p]! <= v) break;
    f[i] = f[p]!; w[i] = w[p]!; ix[i] = ix[p]!;
    i = p;
  }
  f[i] = v; w[i] = walk; ix[i] = at;
}

function pop(f: number[], w: Walk[], ix: number[]): void {
  const v = f.pop()!, walk = w.pop()!, at = ix.pop()!, n = f.length;
  if (!n) return;
  let i = 0;
  for (; ;) {
    const l = 2 * i + 1, q = l + 1 < n && f[l + 1]! < f[l]! ? l + 1 : l;
    if (q >= n || f[q]! >= v) break;
    f[i] = f[q]!; w[i] = w[q]!; ix[i] = ix[q]!;
    i = q;
  }
  f[i] = v; w[i] = walk; ix[i] = at;
}

import { roadBias, roadClass, trafficLevel, type RoadClass } from "../../world/life/rhythm";
import type { Road } from "../../world/traffic/roads";
import type { DriveGraph, DriveWay } from "./driveGraph";
import type { Spot } from "./world";

/**
 * The street network as the services know it: the way between any two places in the country as it may
 * be driven, how far it is and how long it takes in this hour's traffic (the traffic's own busy
 * hours: life/rhythm.ts). Until the streets are in (`load`), it's reckoned from the straight line.
 */
export type Way = DriveWay;

/** how much of a road's own speed is made over a trip (lights, others), and how much of that the busiest hour takes */
const MADE = 0.68, JAM = 0.45;
/** ways found lately, that needn't be looked for again */
const KEPT = 12;

/** How busy a kind of road is at an hour: 0 empty … 1 at its worst. */
export function busy(cls: RoadClass, hour: number): number {
  // (the rush on the big roads is the most there is: level 1 × bias 2.6)
  return Math.min(1, Math.max(0, (trafficLevel(hour) * roadBias(hour, cls) - 0.25) / 2.35));
}
export const busyRoad = (r: { name?: string; kind: Road["kind"] }, hour: number): number => busy(roadClass(r), hour);

export class Roads {
  private graph: DriveGraph | null = null;
  private asked: Promise<boolean> | null = null;
  private readonly kept: { key: string; way: Way | null }[] = [];

  constructor(private readonly fetch: () => Promise<DriveGraph | null>) {}

  get ready(): boolean { return this.graph !== null; }

  /** The streets themselves, for a map to draw; null while they're not in. */
  get streets(): Pick<DriveGraph, "within"> | null { return this.graph; }

  /** Have the streets fetched (once): by whatever first needs a way. */
  load(): Promise<boolean> {
    return (this.asked ??= this.fetch().then(g => { this.graph = g; return !!g; }, () => { this.asked = null; return false; }));
  }

  /** `facing`: from a car going that way. */
  way(a: Spot, b: Spot, hour: number, facing?: { hx: number; hz: number }): Way | null {
    const g = this.graph;
    if (!g) { void this.load(); return null; }
    const key = facing ? "" : [a.x, a.z, b.x, b.z, hour * 2].map(v => Math.round(v / 1)).join();
    const had = key ? this.kept.find(k => k.key === key) : undefined;
    if (had) return had.way;
    const jam = new Map<string, number>();
    const pace = (e: number) => {
      const { cls, speed } = g.kind(e);
      let j = jam.get(cls);
      if (j === undefined) jam.set(cls, j = MADE * (1 - JAM * busy(cls, hour)));
      return Math.max(3, speed * j);
    };
    const way = g.way(a, b, pace, 34 * MADE, facing);
    if (key) { this.kept.unshift({ key, way }); this.kept.length = Math.min(this.kept.length, KEPT); }
    return way;
  }

  /** How far and how long between two places: by the streets, or a fair guess while they're not in. */
  far(a: Spot, b: Spot, hour: number): { metres: number; secs: number } {
    const w = this.way(a, b, hour);
    if (w) return w;
    const metres = Math.hypot(a.x - b.x, a.z - b.z) * 1.35;
    return { metres, secs: metres / 11 };
  }

  /** The nearest street: how far off, where, and how busy it is. Null: none within 3 km, or not in yet. */
  street(at: Spot, hour: number): { x: number; z: number; off: number; busy: number; kind: Road["kind"] } | null {
    const o = this.graph?.near(at.x, at.z)[0];
    if (!o) return null;
    const k = this.graph!.kind(o.e);
    return { x: o.x, z: o.z, off: o.off, busy: busy(k.cls, hour), kind: k.kind };
  }
}

/** The point `m` metres along a way, and which way it runs there (a unit vector). */
export function pointAlong(w: Pick<Way, "pts" | "cum">, m: number, out: { x: number; z: number; hx: number; hz: number }): typeof out {
  const { pts, cum } = w;
  let lo = 1, hi = cum.length - 1;
  while (lo < hi) { const k = (lo + hi) >> 1; if (cum[k]! < m) lo = k + 1; else hi = k; }
  const [ax, az] = pts[lo - 1]!, [bx, bz] = pts[lo]!, l = cum[lo]! - cum[lo - 1]! || 1, t = Math.max(0, Math.min(1, (m - cum[lo - 1]!) / l));
  out.x = ax + (bx - ax) * t; out.z = az + (bz - az) * t;
  out.hx = (bx - ax) / l; out.hz = (bz - az) / l;
  return out;
}

/** How far along a way the point nearest (x, z) is, looking on from `from` for `span` metres; and how far off it. */
export function alongAt(w: Pick<Way, "pts" | "cum">, x: number, z: number, from = 0, span = Infinity): { m: number; off: number } {
  let best = Infinity, m = from;
  for (let k = 1; k < w.cum.length; k++) {
    if (w.cum[k]! < from) continue;
    if (w.cum[k - 1]! > from + span) break;
    const [ax, az] = w.pts[k - 1]!, [bx, bz] = w.pts[k]!, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0, d = Math.hypot(ax + dx * t - x, az + dz * t - z);
    if (d < best) { best = d; m = w.cum[k - 1]! + Math.sqrt(l2) * t; }
  }
  return { m, off: best };
}

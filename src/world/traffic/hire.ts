/**
 * Vehicles for hire: one of the traffic's own cars with somewhere to go (a taxi, a rider with an
 * order, a recovery truck). It drives as all the others do; an errand only tells it which way to turn at each
 * junction (the quickest way there by the streets loaded, one-way streets and the turns there really
 * are) and where to pull up at the side, its hazard lights on.
 *
 * Where it's to go may be past the streets that are loaded: it's then given somewhere along the way
 * (`Aim.stop` false), and somewhere further on before it gets there.
 */
import type { Road } from "./roads";

/** a road as the traffic has it (Traffic.ts `Path`), as much as is wanted here */
export interface Way {
  readonly road: Road;
  readonly n: number;
  readonly x: Float64Array;
  readonly z: Float64Array;
  readonly cum: Float64Array;
  readonly len: number;
  readonly lanes: number;
  readonly twoWay: boolean;
  readonly gone: boolean;
}
/** a turn from the end of one road into another */
export interface Turn<W> { path: W; dir: number; straight: number; /** which side it turns to, 1 right, −1 left; and, straight on, which side it parts from the rest to (0: it doesn't) */ side: number; fork: number; round?: boolean }

export interface Aim {
  x: number; z: number;
  /** the way it should be going there (a unit vector), if that matters: which side of a divided road */
  hx?: number; hz?: number;
  /** the junctions of its way still to come (`Road.a`, `b`), in order: it makes for the last of them that's loaded, by the streets between */
  via?: readonly number[];
  /** pull up there; otherwise it's only on the way to somewhere further */
  stop: boolean;
}

/** what's wanted of a new one */
export interface Hire {
  /** the vehicle's model (vehicles.ts), and which of its paints */
  kind: string;
  variant: number;
  /** put it on the street near here … */
  x: number; z: number;
  /** … at most this far off, m */
  within: number;
  aim: Aim;
  /** even where the camera sees it (the player's just called for it to be there: a dark screen covers it) */
  seen?: boolean;
}

/** a place on a road to go to: how far along, and what it costs to be there rather than nearer, s */
interface Goal<W> { path: W; dir: number; s: number; cost: number; off: number }

/** how far from the point the street may be, past the nearest one, m; and for a point on the way, the widest a divided road is */
const ROUND = 18, ASIDE = 45, AFIELD = 400;
/** a stop's no nearer its road's end than this, m */
const CLEAR = 14;
/** what a second of walking's worth in the cost, m, and what a turn at a junction takes, s */
const TURN = 5, JOINT = 1.5, MAIN = 25;
/** the fastest anybody goes, m/s */
const FAST = 30;
/** a junction of its way short of the furthest that's in costs this, s: it makes for the furthest */
const SKIP = 40;

/** The places on the roads that would do for `aim`. */
export function goalsFor<W extends Way>(paths: readonly W[], aim: Aim): Goal<W>[] {
  const all: Goal<W>[] = [];
  if (aim.via && !aim.stop) {
    const at = new Map(aim.via.map((n, k) => [n, k])), most = aim.via.length;
    for (const p of paths) if (!p.gone && p.road.a !== undefined) for (const dir of p.twoWay ? [1, -1] : [1]) {
      const k = at.get(dir > 0 ? p.road.b! : p.road.a!);
      if (k !== undefined) all.push({ path: p, dir, s: dir > 0 ? p.len : 0, off: 0, cost: (most - 1 - k) * SKIP });
    }
    if (all.length) return all;
  }
  const reach = aim.stop ? ROUND : ASIDE;
  let near = AFIELD;
  for (const p of paths) {
    // (nowhere to pull up on a scrap of road, or a roundabout)
    if (p.gone || (aim.stop && (p.len < 8 || p.road.ring))) continue;
    let best = Infinity, s = 0, tx = 0, tz = 1;
    for (let i = 0; i < p.n - 1; i++) {
      const ax = p.x[i]!, az = p.z[i]!, dx = p.x[i + 1]! - ax, dz = p.z[i + 1]! - az, l2 = dx * dx + dz * dz;
      let t = l2 > 0 ? ((aim.x - ax) * dx + (aim.z - az) * dz) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = (ax + dx * t - aim.x) ** 2 + (az + dz * t - aim.z) ** 2;
      if (d < best) { const l = Math.sqrt(l2) || 1; best = d; s = p.cum[i]! + l * t; tx = dx / l; tz = dz / l; }
    }
    const off = Math.sqrt(best);
    if (off > near + reach) continue;
    if (off < near) near = off;
    if (aim.stop) s = p.len < CLEAR * 2 ? p.len / 2 : Math.min(p.len - CLEAR, Math.max(CLEAR, s));
    for (const dir of p.twoWay ? [1, -1] : [1]) {
      const along = aim.hx === undefined ? 1 : (tx * aim.hx + tz * aim.hz!) * dir;
      // (a fast road's no place to stand waiting: a side street a little further off is better; and the kerb should be on the near side)
      all.push({ path: p, dir, s, off, cost: (along < 0.2 ? 60 : 0) + (aim.stop ? off * 0.8 + (p.road.kind === "highway" ? MAIN : 0) : off * 0.15) });
    }
  }
  return all.filter(g => g.off <= near + reach);
}

/** somewhere to start from: on a road, going one way along it; and what it costs to start there rather than elsewhere, s */
export interface Start<W> { path: W; dir: number; s: number; cost?: number }

/**
 * The quickest way by the turns there are from a road being driven (at `s`, going `dir`; or from the
 * best of several) to one of the goals; or, if none can be got to, towards the nearest point to it that can.
 */
export function wayTo<W extends Way, L extends Turn<W>>(from: Start<W>[], aim: Aim, paths: readonly W[], turns: (p: W, e: number) => L[]): { way: { path: W; dir: number }[]; goal: Goal<W> | null; from: Start<W>; time: number } {
  const goals = goalsFor(paths, aim), at = new Map<W, Goal<W>[]>();
  for (const g of goals) { const l = at.get(g.path); if (l) l.push(g); else at.set(g.path, [g]); }
  interface Node { path: W; dir: number; t: number; from: Node | null; start: Start<W> | null; done: boolean }
  const seen = new Map<W, [Node | null, Node | null]>(), heap: Node[] = [], cost: number[] = [];
  const push = (n: Node, t: number) => {
    let i = heap.length;
    heap.push(n); cost.push(t);
    while (i > 0) { const p = (i - 1) >> 1; if (cost[p]! <= t) break; heap[i] = heap[p]!; cost[i] = cost[p]!; i = p; }
    heap[i] = n; cost[i] = t;
  };
  const pop = (): Node => {
    const top = heap[0]!, n = heap.pop()!, t = cost.pop()!, len = heap.length;
    if (len) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= len) break; if (c + 1 < len && cost[c + 1]! < cost[c]!) c++; if (cost[c]! >= t) break; heap[i] = heap[c]!; cost[i] = cost[c]!; i = c; }
      heap[i] = n; cost[i] = t;
    }
    return top;
  };
  const pace = (p: W) => Math.max(4, p.road.speed * 0.85);
  let best: Goal<W> | null = null, bestT = Infinity, end: Node | null = null;
  // (no quicker than straight there at the fastest anybody goes: looked for towards it first)
  const togo = (p: W, dir: number) => { if (aim.via) return 0; const k = dir > 0 ? p.n - 1 : 0; return Math.max(0, Math.hypot(p.x[k]! - aim.x, p.z[k]! - aim.z) - ASIDE) / FAST; };
  let near: Node | null = null, nearD = Infinity;
  // (`t`: when it comes onto the road; one it starts on, it's part-way along)
  for (const f of from) { const n: Node = { path: f.path, dir: f.dir, t: f.cost ?? 0, from: null, start: f, done: false }; near ??= n; push(n, n.t); }
  while (heap.length) {
    const n = pop();
    if (n.done) continue;
    n.done = true;
    if (n.t + (aim.via ? 0 : togo(n.path, n.dir) - n.path.len / FAST) >= bestT) break;
    const p = n.path, s0 = n.start ? n.start.s : n.dir > 0 ? 0 : p.len;
    for (const g of at.get(p) ?? []) {
      const ahead = (g.s - s0) * n.dir;
      if (g.dir !== n.dir || ahead < (n.start ? 12 : 0)) continue;
      const t = n.t + ahead / pace(p) + g.cost;
      if (t < bestT) { bestT = t; best = g; end = n; }
    }
    const e = n.dir > 0 ? 1 : 0, k = e ? p.n - 1 : 0, d = Math.hypot(p.x[k]! - aim.x, p.z[k]! - aim.z);
    if (d < nearD) { nearD = d; near = n; }
    const t1 = n.t + (n.dir > 0 ? p.len - s0 : s0) / pace(p) + JOINT;
    for (const l of turns(p, e)) {
      const i = l.dir > 0 ? 1 : 0;
      let q = seen.get(l.path);
      if (!q) seen.set(l.path, q = [null, null]);
      const t = t1 + (l.round ? 15 : l.straight > 0.75 ? 0 : TURN);
      const was = q[i];
      if (was && was.t <= t) continue;
      const m: Node = { path: l.path, dir: l.dir, t, from: n, start: null, done: false };
      if (was) was.done = true;
      q[i] = m;
      push(m, t + togo(l.path, l.dir));
    }
  }
  const way: { path: W; dir: number }[] = [];
  let first = from[0]!;
  for (let n: Node | null = end ?? near; n; n = n.from) { way.push({ path: n.path, dir: n.dir }); if (n.start) first = n.start; }
  way.reverse();
  return { way, goal: best, from: first, time: bestT };
}

export type ErrandState = "going" | "stopping" | "there";

/** One vehicle's errand. The traffic asks it at each junction; whoever hired it watches `state` and gives it a new `aim`. */
export class Errand<W extends Way = Way> {
  state: ErrandState = "going";
  /** the streets loaded have no way there: it's gone as near as it could */
  lost = false;
  goal: Goal<W> | null = null;
  /** how hard to brake to stand where it's to stop, m/s² (while stopping) */
  brake = -1.5;
  private way: { path: W; dir: number }[] = [];
  private i = 0;
  private asked = false;
  /** the road it was on when it was last asked */
  private on: W | null = null;
  private ahead = 1;

  constructor(readonly uid: number, public aim: Aim) {}

  /** Somewhere else now. */
  send(aim: Aim): void { this.aim = aim; this.asked = false; this.state = "going"; }

  /** Where it is on its way (it's just come onto `path`), working the way out if it's off it or has none. */
  private place(path: W, dir: number, s: number, paths: readonly W[], turns: (p: W, e: number) => Turn<W>[]): void {
    if (this.asked && this.on === path && this.ahead === dir) return;
    this.on = path; this.ahead = dir;
    if (this.asked) for (let k = this.i; k < Math.min(this.way.length, this.i + 4); k++) if (this.way[k]!.path === path && this.way[k]!.dir === dir) { this.i = k; if (!this.way.some(w => w.path.gone)) return; break; }
    const r = wayTo([{ path, dir, s }], this.aim, paths, turns);
    this.way = r.way; this.goal = r.goal; this.lost = !r.goal; this.i = 0; this.asked = true;
  }

  /** Metres still to go along this road to where it's to stop (Infinity: that isn't on this one). */
  toStop(path: W, dir: number, s: number, paths: readonly W[], turns: (p: W, e: number) => Turn<W>[]): number {
    this.place(path, dir, s, paths, turns);
    const g = this.goal;
    if (!g || !this.aim.stop || g.path !== path || g.dir !== dir || this.i !== this.way.length - 1) return Infinity;
    const d = (g.s - s) * dir;
    // (gone by it: round again)
    if (d < -4) { this.asked = false; return Infinity; }
    return d;
  }

  /** Which of the ways on from the end of `path` to take (null: any). */
  pick<L extends Turn<W>>(path: W, dir: number, s: number, links: readonly L[], paths: readonly W[], turns: (p: W, e: number) => Turn<W>[]): L | null {
    this.place(path, dir, s, paths, turns);
    const l = this.at(this.i + 1, links);
    if (l || this.i + 1 >= this.way.length) return l;
    // (the street it was to take has gone: another way)
    this.asked = false;
    this.place(path, dir, s, paths, turns);
    return this.at(this.i + 1, links);
  }

  /** And from the end of the one after. */
  after<L extends Turn<W>>(path: W, dir: number, links: readonly L[]): L | null {
    for (let k = this.i; k < Math.min(this.way.length, this.i + 4); k++) if (this.way[k]!.path === path && this.way[k]!.dir === dir) return this.at(k + 1, links);
    return null;
  }

  private at<L extends Turn<W>>(k: number, links: readonly L[]): L | null {
    const w = this.way[k];
    return w ? links.find(l => l.path === w.path && l.dir === w.dir) ?? null : null;
  }

  /** The side of the next real turn on its way, if that's within `far` metres (1 right, −1 left, 0 none). */
  sideSoon(path: W, dir: number, s: number, far: number, turns: (p: W, e: number) => Turn<W>[]): number {
    let d = dir > 0 ? path.len - s : s;
    for (let k = this.i; k + 1 < this.way.length && d < far; k++) {
      const w = this.way[k]!, n = this.way[k + 1]!;
      if (k === this.i && (w.path !== path || w.dir !== dir)) return 0;
      const l = turns(w.path, w.dir > 0 ? 1 : 0).find(l => l.path === n.path && l.dir === n.dir);
      if (!l) return 0;
      if (l.fork !== 0) return l.fork;
      if (l.straight <= 0.75) return l.side;
      d += n.path.len;
    }
    return 0;
  }

  /** How far it is to where it's going by the streets, m (as far as it knows). */
  left(path: W, dir: number, s: number): number {
    let d = 0;
    for (let k = this.i; k < this.way.length; k++) {
      const w = this.way[k]!, s0 = k === this.i && w.path === path && w.dir === dir ? s : w.dir > 0 ? 0 : w.path.len;
      const end = k === this.way.length - 1 && this.goal ? this.goal.s : w.dir > 0 ? w.path.len : 0;
      d += Math.max(0, (end - s0) * w.dir);
    }
    return d;
  }
}

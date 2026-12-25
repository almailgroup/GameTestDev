/**
 * Every street of the country as a driver may use it: which way each runs, how fast, and where the
 * turns are. The map's own network (overview.bin) is the main roads only and knows nothing of
 * one-way streets, so nobody could be driven by it; the streets' tiles know everything, but only
 * those round the player are loaded. This is the tiles' roads boiled down to their junctions
 * (tools/build-drive-graph.mjs makes assets/real/drive.bin), loaded the first time a service needs it.
 *
 * The junctions keep the tiles' own node ids, so a way found here can be followed by the traffic's
 * cars through whatever streets are in just then.
 */
import { roadClass, type RoadClass } from "../../world/life/rhythm";
import type { Road } from "../../world/traffic/roads";
import type { Spot } from "./world";

const MAGIC = 0x31474452, VERSION = 1;
export const CLASSES: RoadClass[] = ["artery", "gulf", "strip", "street"];
const KINDS: Road["kind"][] = ["highway", "main", "street", "track"];
/** how much of a stretch's bends may be lost, m */
const SMOOTH = 9;
const CELL = 250;

export interface GraphData {
  /** each junction's id in the tiles, and where it is */
  id: Uint32Array; x: Float32Array; z: Float32Array;
  /** each stretch between two junctions: from, to, metres, m/s, kind and class */
  a: Uint32Array; b: Uint32Array; len: Float32Array; speed: Uint8Array; kind: Uint8Array; cls: Uint8Array; oneWay: Uint8Array;
  /** which way it sets off from its start, and comes in to its end (256ths of a turn; 0 is +z) */
  h0: Uint8Array; h1: Uint8Array;
  /** its bends between: `mid[midAt[e] … midAt[e + 1])`, x and z in turn */
  midAt: Uint32Array; mid: Float32Array;
}

// ---- making it (the tool) ---------------------------------------------------------------------------

interface Edge { a: number; b: number; pts: [number, number][]; len: number; speed: number; kind: number; cls: number; oneWay: boolean }

/** All the tiles' roads (life/roads.ts `trafficRoads`), joined up where a tile's edge or a mere bend parted them. */
export function makeGraph(roads: Iterable<Road>): GraphData {
  const edges: Edge[] = [], at = new Map<number, Set<Edge>>();
  const put = (e: Edge) => { for (const n of [e.a, e.b]) { let s = at.get(n); if (!s) at.set(n, s = new Set()); s.add(e); } };
  for (const r of roads) {
    if (r.a === undefined || r.b === undefined || r.lane) continue;
    let len = 0;
    for (let k = 1; k < r.pts.length; k++) len += Math.hypot(r.pts[k]![0] - r.pts[k - 1]![0], r.pts[k]![1] - r.pts[k - 1]![1]);
    const e: Edge = { a: r.a, b: r.b, pts: r.pts, len, speed: Math.round(r.ring ? Math.min(r.speed, 8) : r.speed), kind: KINDS.indexOf(r.kind), cls: CLASSES.indexOf(roadClass(r)), oneWay: r.oneWay };
    edges.push(e); put(e);
  }
  const dead = new Set<Edge>();
  for (const [n, s] of at) {
    if (s.size !== 2) continue;
    const [p, q] = [...s] as [Edge, Edge];
    if (p.a === p.b || q.a === q.b || p.oneWay !== q.oneWay || p.kind !== q.kind || p.cls !== q.cls || Math.abs(p.speed - q.speed) > 2) continue;
    // (one running on into the other: the first turned to end here, the second to begin)
    let f = p, g = q;
    if (p.oneWay) { if (p.b !== n) [f, g] = [q, p]; if (f.b !== n || g.a !== n) continue; }
    const fp = f.b === n ? f.pts : [...f.pts].reverse(), gp = g.a === n ? g.pts : [...g.pts].reverse(), a = f.b === n ? f.a : f.b, b = g.a === n ? g.b : g.a;
    // (a street that comes back to where it began needs its middle)
    if (a === b) continue;
    const e: Edge = { a, b, pts: [...fp, ...gp.slice(1)], len: f.len + g.len, speed: Math.round((f.speed * f.len + g.speed * g.len) / (f.len + g.len || 1)), kind: f.kind, cls: f.cls, oneWay: f.oneWay };
    for (const o of [f, g]) { dead.add(o); at.get(o.a)?.delete(o); at.get(o.b)?.delete(o); }
    edges.push(e); put(e);
  }
  const live = edges.filter(e => !dead.has(e));
  // the junctions, near ones next to each other (so what's written of each is small)
  const where = new Map<number, [number, number]>();
  for (const e of live) { where.set(e.a, e.pts[0]!); where.set(e.b, e.pts[e.pts.length - 1]!); }
  const key = ([x, z]: [number, number]) => Math.floor(x / 500) * 100000 + Math.floor(z / 500);
  const ids = [...where.keys()].sort((p, q) => key(where.get(p)!) - key(where.get(q)!) || p - q), index = new Map(ids.map((id, i) => [id, i]));
  live.sort((p, q) => index.get(p.a)! - index.get(q.a)! || index.get(p.b)! - index.get(q.b)!);
  const n = live.length, mids: number[] = [], midAt = new Uint32Array(n + 1);
  const g: GraphData = {
    id: Uint32Array.from(ids), x: Float32Array.from(ids, i => Math.round(where.get(i)![0])), z: Float32Array.from(ids, i => Math.round(where.get(i)![1])),
    a: new Uint32Array(n), b: new Uint32Array(n), len: new Float32Array(n), speed: new Uint8Array(n), kind: new Uint8Array(n), cls: new Uint8Array(n), oneWay: new Uint8Array(n), h0: new Uint8Array(n), h1: new Uint8Array(n), midAt, mid: new Float32Array(0),
  };
  const way = (p: [number, number], q: [number, number]) => Math.round(Math.atan2(q[0] - p[0], q[1] - p[1]) / (Math.PI * 2) * 256) & 255;
  live.forEach((e, i) => {
    const p = e.pts, l = p.length - 1;
    g.a[i] = index.get(e.a)!; g.b[i] = index.get(e.b)!; g.len[i] = Math.max(1, Math.round(e.len)); g.speed[i] = e.speed; g.kind[i] = e.kind; g.cls[i] = e.cls; g.oneWay[i] = e.oneWay ? 1 : 0;
    g.h0[i] = way(p[0]!, p.find((q, k) => k > 0 && Math.hypot(q[0] - p[0]![0], q[1] - p[0]![1]) > 4) ?? p[l]!);
    g.h1[i] = way([...p].reverse().find((q, k) => k > 0 && Math.hypot(q[0] - p[l]![0], q[1] - p[l]![1]) > 4) ?? p[0]!, p[l]!);
    for (const q of thin(p, SMOOTH).slice(1, -1)) mids.push(Math.round(q[0]), Math.round(q[1]));
    midAt[i + 1] = mids.length;
  });
  g.mid = Float32Array.from(mids);
  return g;
}

/** A line with the points it hardly needs left out. */
function thin(p: [number, number][], tol: number): [number, number][] {
  if (p.length < 3) return p;
  const a = p[0]!, b = p[p.length - 1]!, dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
  let far = 0, at = 0;
  for (let k = 1; k < p.length - 1; k++) { const q = p[k]!, d = l > 1 ? Math.abs((q[0] - a[0]) * dz - (q[1] - a[1]) * dx) / l : Math.hypot(q[0] - a[0], q[1] - a[1]); if (d > far) { far = d; at = k; } }
  return far <= tol ? [a, b] : [...thin(p.slice(0, at + 1), tol).slice(0, -1), ...thin(p.slice(at), tol)];
}

/** As bytes: small whole numbers, each less the one before. */
export function packGraph(g: GraphData): Uint8Array {
  const out: number[] = [];
  const u = (v: number) => { while (v > 127) { out.push((v % 128) | 128); v = Math.floor(v / 128); } out.push(v); };
  const s = (v: number) => u(v < 0 ? -v * 2 - 1 : v * 2);
  for (const v of [MAGIC, VERSION, g.id.length, g.a.length]) u(v);
  for (let i = 0; i < g.id.length; i++) { s(g.id[i]! - (g.id[i - 1] ?? 0)); s(g.x[i]! - (g.x[i - 1] ?? 0)); s(g.z[i]! - (g.z[i - 1] ?? 0)); }
  for (let e = 0; e < g.a.length; e++) {
    u(g.a[e]! - (g.a[e - 1] ?? 0)); s(g.b[e]! - g.a[e]!); u(g.len[e]!); out.push(g.speed[e]!, g.kind[e]! | g.cls[e]! << 2 | g.oneWay[e]! << 4, g.h0[e]!, g.h1[e]!);
    const m0 = g.midAt[e]!, m1 = g.midAt[e + 1]!;
    u((m1 - m0) / 2);
    for (let k = m0, x = g.x[g.a[e]!]!, z = g.z[g.a[e]!]!; k < m1; k += 2) { s(g.mid[k]! - x); s(g.mid[k + 1]! - z); x = g.mid[k]!; z = g.mid[k + 1]!; }
  }
  return Uint8Array.from(out);
}

export function unpackGraph(b: Uint8Array): GraphData {
  let at = 0;
  const u = () => { let v = 0, k = 1; for (;;) { const c = b[at++]!; v += (c & 127) * k; if (c < 128) return v; k *= 128; } };
  const s = () => { const v = u(); return v % 2 ? -(v + 1) / 2 : v / 2; };
  if (u() !== MAGIC || u() !== VERSION) throw new Error("not a drive graph");
  const n = u(), m = u(), mids: number[] = [];
  const g: GraphData = { id: new Uint32Array(n), x: new Float32Array(n), z: new Float32Array(n), a: new Uint32Array(m), b: new Uint32Array(m), len: new Float32Array(m), speed: new Uint8Array(m), kind: new Uint8Array(m), cls: new Uint8Array(m), oneWay: new Uint8Array(m), h0: new Uint8Array(m), h1: new Uint8Array(m), midAt: new Uint32Array(m + 1), mid: new Float32Array(0) };
  for (let i = 0, id = 0, x = 0, z = 0; i < n; i++) { g.id[i] = id += s(); g.x[i] = x += s(); g.z[i] = z += s(); }
  for (let e = 0, a = 0; e < m; e++) {
    g.a[e] = a += u(); g.b[e] = a + s(); g.len[e] = u(); g.speed[e] = b[at++]!;
    const f = b[at++]!;
    g.kind[e] = f & 3; g.cls[e] = f >> 2 & 3; g.oneWay[e] = f >> 4 & 1; g.h0[e] = b[at++]!; g.h1[e] = b[at++]!;
    let x = g.x[a]!, z = g.z[a]!;
    for (let k = u(); k > 0; k--) { x += s(); z += s(); mids.push(x, z); }
    g.midAt[e + 1] = mids.length;
  }
  g.mid = Float32Array.from(mids);
  return g;
}

// ---- using it -----------------------------------------------------------------------------------------

export interface DriveWay {
  pts: [number, number][];
  /** metres along it to each point */
  cum: Float64Array;
  metres: number;
  /** real seconds a driver takes over it */
  secs: number;
  /** the junctions it goes through (the tiles' ids), and how far along each is */
  nodes: number[];
  nodeAt: number[];
}

/** where a point falls on a stretch: which, how far along, how far off it, and which way it runs there */
export interface OnStreet { e: number; s: number; off: number; x: number; z: number; hx: number; hz: number }

/** no turn sharper than this (its cosine) is made at a junction, as in the traffic; what a turn takes, s; and turning round at a dead end */
const SHARP = -0.5, TURN = 4, AHEAD = 0.75, ROUND = 14;

export class DriveGraph {
  /** each junction's stretches: `linkOf[linkAt[n] … linkAt[n + 1])`, each stretch's number twice, and one more if it's come to by its end */
  private readonly linkAt: Uint32Array;
  private readonly linkOf: Uint32Array;
  private readonly cells = new Map<number, number[]>();

  constructor(readonly g: GraphData) {
    const n = g.id.length, m = g.a.length, at = (this.linkAt = new Uint32Array(n + 1));
    for (let e = 0; e < m; e++) { at[g.a[e]! + 1]!++; at[g.b[e]! + 1]!++; }
    for (let i = 0; i < n; i++) at[i + 1]! += at[i]!;
    const of = (this.linkOf = new Uint32Array(m * 2)), next = at.slice();
    for (let e = 0; e < m; e++) { of[next[g.a[e]!]!++] = e * 2; of[next[g.b[e]!]!++] = e * 2 + 1; }
    for (let e = 0; e < m; e++) {
      let had = NaN;
      this.each(e, (ax, az, bx, bz) => {
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (CELL / 2)));
        for (let k = 0; k <= steps; k++) {
          const key = cell(ax + (bx - ax) * k / steps, az + (bz - az) * k / steps);
          if (key === had) continue;
          had = key;
          const c = this.cells.get(key);
          if (!c) this.cells.set(key, [e]); else if (c[c.length - 1] !== e) c.push(e);
        }
      });
    }
  }

  /** each straight piece of a stretch, from its start */
  private each(e: number, f: (ax: number, az: number, bx: number, bz: number) => void): void {
    const { g } = this;
    let x = g.x[g.a[e]!]!, z = g.z[g.a[e]!]!;
    for (let k = g.midAt[e]!; k < g.midAt[e + 1]!; k += 2) { f(x, z, g.mid[k]!, g.mid[k + 1]!); x = g.mid[k]!; z = g.mid[k + 1]!; }
    f(x, z, g.x[g.b[e]!]!, g.z[g.b[e]!]!);
  }

  /** The streets nearest a point: the nearest, and any within `more` metres of being as near. */
  near(x: number, z: number, reach = 3000, more = 0): OnStreet[] {
    const found = new Map<number, OnStreet>(), cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best = Infinity;
    for (let ring = 0; ring * CELL <= reach + CELL; ring++) {
      for (let i = cx - ring; i <= cx + ring; i++) for (let j = cz - ring; j <= cz + ring; j += Math.abs(i - cx) === ring || ring === 0 ? 1 : 2 * ring) {
        for (const e of this.cells.get(i * 65536 + j) ?? []) {
          if (found.has(e)) continue;
          const o = this.project(e, x, z);
          found.set(e, o);
          if (o.off < best) best = o.off;
        }
      }
      if (best + more < ring * CELL) break;
    }
    return best > reach ? [] : [...found.values()].filter(o => o.off <= best + more).sort((p, q) => p.off - q.off);
  }

  private project(e: number, x: number, z: number): OnStreet {
    const out: OnStreet = { e, s: 0, off: Infinity, x: 0, z: 0, hx: 0, hz: 1 };
    let s = 0;
    this.each(e, (ax, az, bx, bz) => {
      const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1e-6, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (l * l)));
      const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
      if (d < out.off) { out.off = d; out.s = s + l * t; out.x = ax + dx * t; out.z = az + dz * t; out.hx = dx / l; out.hz = dz / l; }
      s += l;
    });
    out.s = Math.min(this.g.len[e]!, out.s);
    return out;
  }

  /** Every street that comes through a box, as a line (x and z in turn; the same array each time): for a map. */
  within(x0: number, z0: number, x1: number, z1: number, f: (line: readonly number[], small: boolean) => void): void {
    const had = new Set<number>(), line: number[] = [];
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) for (const e of this.cells.get(i * 65536 + j) ?? []) {
      if (had.has(e)) continue;
      had.add(e); line.length = 0;
      this.each(e, (ax, az, bx, bz) => { if (!line.length) line.push(ax, az); line.push(bx, bz); });
      f(line, KINDS[this.g.kind[e]!] === "street" || KINDS[this.g.kind[e]!] === "track");
    }
  }

  kind(e: number): { kind: Road["kind"]; cls: RoadClass; speed: number } { return { kind: KINDS[this.g.kind[e]!]!, cls: CLASSES[this.g.cls[e]!]!, speed: this.g.speed[e]! }; }

  /**
   * The quickest way from one place to another by the streets as they may be driven; `pace` is how
   * fast a stretch goes just now, m/s (never over `fastest`). `facing`: the start's a car going that
   * way (a unit vector), not somebody on foot. Null: there isn't one.
   */
  way(from: Spot, to: Spot, pace: (e: number) => number, fastest: number, facing?: { hx: number; hz: number }): DriveWay | null {
    const { g } = this, m = g.a.length;
    let starts = this.near(from.x, from.z, 8000, facing ? 3 : 25);
    const ends = this.near(to.x, to.z, 8000, 25);
    if (!starts.length || !ends.length) return null;
    if (facing) { const along = starts.filter(o => Math.abs(o.hx * facing.hx + o.hz * facing.hz) > 0.6); if (along.length) starts = along; }
    // (a state is a stretch and which way along it: `e * 2`, one more against its points; its time is when its far end's come to)
    const time = new Float64Array(m * 2).fill(Infinity), back = new Int32Array(m * 2).fill(-1), done = new Uint8Array(m * 2);
    const heap: number[] = [], cost: number[] = [];
    const push = (n: number, c: number) => {
      let i = heap.length;
      heap.push(n); cost.push(c);
      while (i > 0) { const p = (i - 1) >> 1; if (cost[p]! <= c) break; heap[i] = heap[p]!; cost[i] = cost[p]!; i = p; }
      heap[i] = n; cost[i] = c;
    };
    const pop = () => {
      const n0 = heap[0]!, c0 = cost[0]!, n = heap.pop()!, c = cost.pop()!, len = heap.length;
      if (len) {
        let i = 0;
        for (;;) { let k = 2 * i + 1; if (k >= len) break; if (k + 1 < len && cost[k + 1]! < cost[k]!) k++; if (cost[k]! >= c) break; heap[i] = heap[k]!; cost[i] = cost[k]!; i = k; }
        heap[i] = n; cost[i] = c;
      }
      popped = c0;
      return n0;
    };
    let popped = 0;
    const end = (st: number) => (st & 1 ? g.a[st >> 1]! : g.b[st >> 1]!);
    const togo = (n: number) => Math.hypot(g.x[n]! - to.x, g.z[n]! - to.z) / fastest;
    // (the last stretch is kept by itself: it may be the one started on, come round to again)
    let best = Infinity, last = -1, lastFrom = -1, lastEnd: OnStreet = ends[0]!;
    const endAt = new Map<number, OnStreet>(ends.map(o => [o.e, o]));
    const from0 = new Map<number, OnStreet>();
    for (const o of starts) for (const d of g.oneWay[o.e] ? [0] : [0, 1]) {
      if (facing && (o.hx * facing.hx + o.hz * facing.hz) * (d ? -1 : 1) < 0 && !(g.oneWay[o.e])) continue;
      const st = o.e * 2 + d, v = pace(o.e), t0 = (o.off - starts[0]!.off) / 4, t = t0 + (d ? o.s : g.len[o.e]! - o.s) / v;
      from0.set(st, o);
      // (there already, on this very street)
      const f = endAt.get(o.e);
      if (f && (f.s - o.s) * (d ? -1 : 1) >= 0) { const c = t0 + Math.abs(f.s - o.s) / v + (f.off - ends[0]!.off) / 4; if (c < best) { best = c; last = st; lastFrom = -1; lastEnd = f; } }
      if (t < time[st]!) { time[st] = t; push(st, t + togo(end(st))); }
    }
    while (heap.length) {
      const st = pop();
      if (done[st]) continue;
      if (popped >= best) break;
      done[st] = 1;
      const n = end(st), t = time[st]!, e = st >> 1, h = (st & 1 ? g.h0[e]! + 128 : g.h1[e]!) & 255;
      let on = 0;
      for (let q = this.linkAt[n]!; q <= this.linkAt[n + 1]!; q++) {
        // (nowhere on from here: round, and back)
        if (q === this.linkAt[n + 1]!) { if (on || g.oneWay[e]) break; } else if (this.linkOf[q]! >> 1 === e && g.a[e] !== g.b[e]) continue;
        const l = q === this.linkAt[n + 1]! ? st ^ 1 : this.linkOf[q]!, f = l >> 1, against = l & 1;
        if (against && g.oneWay[f]) continue;
        let extra = ROUND;
        if (q < this.linkAt[n + 1]!) {
          const h2 = (against ? g.h1[f]! + 128 : g.h0[f]!) & 255, c = Math.cos((h2 - h) / 128 * Math.PI);
          // (a scrap of road's direction says little)
          if (c < SHARP && g.len[e]! > 8 && g.len[f]! > 8) continue;
          extra = c > AHEAD ? 0.5 : TURN;
        }
        on++;
        const v = pace(f), t1 = t + extra, t2 = t1 + g.len[f]! / v;
        const o = endAt.get(f);
        if (o) { const c = t1 + (against ? g.len[f]! - o.s : o.s) / v + (o.off - ends[0]!.off) / 4; if (c < best) { best = c; last = l; lastFrom = st; lastEnd = o; } }
        if (t2 < time[l]!) { time[l] = t2; back[l] = st; push(l, t2 + togo(end(l))); }
      }
    }
    if (last < 0) return null;
    const states: number[] = [last];
    for (let st = lastFrom; st >= 0; st = back[st]!) states.push(st);
    states.reverse();
    const first = from0.get(states[0]!)!, pts: [number, number][] = [[from.x, from.z], [first.x, first.z]], cum = [0, first.off], nodes: number[] = [], nodeAt: number[] = [];
    const add = (x: number, z: number) => { const p = pts[pts.length - 1]!, d = Math.hypot(x - p[0], z - p[1]); if (d < 0.5) return; pts.push([x, z]); cum.push(cum[cum.length - 1]! + d); };
    states.forEach((st, i) => {
      const e = st >> 1, d = st & 1, s0 = i ? (d ? g.len[e]! : 0) : first.s, s1 = i === states.length - 1 ? lastEnd.s : d ? 0 : g.len[e]!;
      // (its bends between the two, in the order they're come to)
      const line: { x: number; z: number; s: number }[] = [];
      let s = 0;
      this.each(e, (ax, az, bx, bz) => { if (!line.length) line.push({ x: ax, z: az, s: 0 }); s += Math.hypot(bx - ax, bz - az); line.push({ x: bx, z: bz, s }); });
      const k = g.len[e]! / (s || 1);
      if (d) line.reverse();
      for (const p of line) { const ps = p.s * k; if ((ps - s0) * (d ? -1 : 1) > 0.5 && (s1 - ps) * (d ? -1 : 1) >= -0.5) add(p.x, p.z); }
      if (i < states.length - 1) { nodes.push(g.id[end(st)]!); nodeAt.push(cum[cum.length - 1]!); }
    });
    add(lastEnd.x, lastEnd.z);
    add(to.x, to.z);
    if (pts.length < 2) { pts.push([to.x, to.z]); cum.push(cum[cum.length - 1]!); }
    return { pts, cum: Float64Array.from(cum), metres: cum[cum.length - 1]!, secs: best + (first.off + lastEnd.off) / 7, nodes, nodeAt };
  }
}

const cell = (x: number, z: number) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);

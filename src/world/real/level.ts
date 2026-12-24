/**
 * Real-size Kuwait's roads made level where they share their asphalt. The map gives each road its own
 * heights: a slip road that has begun to climb while it still lies along the motorway it leaves, two
 * ramps side by side, a road that runs on beside another's embankment. Laid like that there'd be a step
 * down the middle of the tarmac. Here, as a tile is read (tiles.ts, after its bends are rounded), such
 * roads are brought to one height for as long as their asphalt overlaps, the lesser one mostly, and
 * eased back to their own over the next few dozen metres. As with the bends: whatever goes by the tile's
 * roads goes by the same heights.
 *
 * What stays: every height at the tile's edge (the next tile knows nothing of this), and the room under a
 * bridge. Two that are more than FAR apart are one over the other, not one surface: they stay too (the
 * upper one gets a wall: streets/sides.ts).
 */
import { TILE } from "./geo";
import type { RealTile, RoadClass, TileRoad } from "./types";

/** roads this much apart in height are left so, m; from NEAR on they're drawn together less and less */
const FAR = 2.2, NEAR = 1;
/** and from here on one's a bridge over the other: neither gives up its room, m */
const CROSS = 4, FORK = 5;
/** how far apart a road's heights are looked at, m */
const STEP = 6;
/** asphalt this near is one surface, m */
const TOUCH = 0.4;
/** and two that part at a junction are level till they're this far apart, m: the tip between them is one surface too */
const TIP = 3;
/** how readily a road gives way: the lesser the more */
const STIFF: Partial<Record<RoadClass, number>> = { motorway: 8, trunk: 6, primary: 4, secondary: 3, tertiary: 2.5, unclassified: 2, residential: 2, living_street: 2 };
/** how strongly two are drawn together, and how strongly each is held to its own height, next to its own evenness (1): it's back at it after about 1/√HOLD steps */
const DRAW = 12, HOLD = 0.006;
/** how steeply what's been moved comes back to what stays (a height at the tile's edge) */
const BACK = 0.045;
/** a difference less than this is let be, m */
const LEVEL = 0.02;

interface Line { r: TileRoad; h: number; /** how far along each of its points is */ len: number[]; L: number; /** its heights every step or so, the first of them `at` in the list of all */ n: number; at: number; k: number }

/** every road of a tile, level with what it shares its asphalt with (in place; the same tile back) */
export function levelRoads(tile: RealTile): RealTile {
  const lines: Line[] = [];
  let N = 0;
  for (const r of tile.roads) {
    const len = [0];
    for (let k = 1; k < r.pts.length; k++) len.push(len[k - 1]! + Math.hypot(r.pts[k]![0] - r.pts[k - 1]![0], r.pts[k]![1] - r.pts[k - 1]![1]));
    const L = len[len.length - 1]!, n = L > 0.1 ? Math.max(1, Math.ceil(L / STEP)) + 1 : 0;
    lines.push({ r, h: Math.max(1.2, r.width / 2), len, L, n, at: N, k: STIFF[r.cls] ?? 1 });
    N += n;
  }
  if (!N) return tile;
  // each road's own heights, and where it is, every step
  const X = new Float64Array(N), Z = new Float64Array(N), Y = new Float64Array(N);
  for (const l of lines) for (let q = 0, k = 1; q < l.n; q++) {
    const s = l.L * q / (l.n - 1), p = l.r.pts, y = l.r.ys;
    while (k < p.length - 1 && l.len[k]! < s) k++;
    const f = Math.min(1, (s - l.len[k - 1]!) / (l.len[k]! - l.len[k - 1]! || 1)), a = p[k - 1]!, b = p[k]!;
    X[l.at + q] = a[0] + (b[0] - a[0]) * f; Z[l.at + q] = a[1] + (b[1] - a[1]) * f; Y[l.at + q] = y[k - 1]! + (y[k]! - y[k - 1]!) * f;
  }
  // where they share it: squares of the tile that more than one road runs through, at more than one height
  const CELL = 16, SIDE = Math.ceil(TILE / CELL) + 8, ox = tile.i * TILE, oz = tile.j * TILE, cellOf = (v: number) => Math.max(0, Math.min(SIDE - 1, Math.floor(v / CELL) + 4));
  const low = new Float32Array(SIDE * SIDE).fill(Infinity), high = new Float32Array(SIDE * SIDE).fill(-Infinity), who = new Int16Array(SIDE * SIDE).fill(-1), head = new Int32Array(SIDE * SIDE).fill(-1);
  const each = (l: Line, q: number, f: (c: number) => void) => {
    const o = l.at + q, g = l.h + TIP, x0 = cellOf(Math.min(X[o]!, X[o + 1]!) - ox - g), x1 = cellOf(Math.max(X[o]!, X[o + 1]!) - ox + g), z0 = cellOf(Math.min(Z[o]!, Z[o + 1]!) - oz - g), z1 = cellOf(Math.max(Z[o]!, Z[o + 1]!) - oz + g);
    for (let a = x0; a <= x1; a++) for (let b = z0; b <= z1; b++) f(a * SIDE + b);
  };
  lines.forEach((l, i) => { for (let q = 0; q + 1 < l.n; q++) {
    const y0 = Math.min(Y[l.at + q]!, Y[l.at + q + 1]!), y1 = Math.max(Y[l.at + q]!, Y[l.at + q + 1]!);
    each(l, q, c => { if (who[c] === -1) who[c] = i; else if (who[c] !== i) who[c] = -2; if (y0 < low[c]!) low[c] = y0; if (y1 > high[c]!) high[c] = y1; });
  } });
  const shared = (c: number) => who[c] === -2 && high[c]! - low[c]! >= LEVEL;
  // (each such square's stretches, one linked to the next, road by road)
  const next: number[] = [], of: number[] = [], from: number[] = [];
  lines.forEach((l, i) => { for (let q = 0; q + 1 < l.n; q++) each(l, q, c => { if (shared(c)) { next.push(head[c]!); of.push(i); from.push(l.at + q); head[c] = next.length - 1; } }); });
  /** whether two that share a node lie side by side all the way from it to the one's sample `q` */
  const together = (l: Line, q: number, m: Line): boolean => {
    const d = l.r.a === m.r.a || l.r.a === m.r.b ? -1 : 1, most = (l.h + m.h + TIP) ** 2;
    for (let k = q + d; k >= 0 && k < l.n; k += d) {
      let near = Infinity;
      for (let e = 0; e < m.n; e++) near = Math.min(near, (X[l.at + k]! - X[m.at + e]!) ** 2 + (Z[l.at + k]! - Z[m.at + e]!) ** 2);
      if (near > most) return false;
    }
    return true;
  };
  /** pairs: this sample and the other road's stretch beside it (its first sample, how far along), how far over it, how strongly */
  const A: number[] = [], B: number[] = [], F: number[] = [], D: number[] = [], W: number[] = [], over = new Uint8Array(N), touched = new Uint8Array(lines.length);
  let any = false;
  lines.forEach((l, i) => { for (let q = 0; q < l.n; q++) {
    const o = l.at + q, x = X[o]!, z = Z[o]!, c = cellOf(x - ox) * SIDE + cellOf(z - oz);
    if (head[c]! < 0) continue;
    let last = -1, best = Infinity, bo = 0, bf = 0;
    const put = () => {
      if (last < 0) return;
      const m = lines[last]!, a = l.r, b = m.r;
      const kin = a.a === b.a || a.a === b.b || a.b === b.a || a.b === b.b;
      if (best > (l.h + m.h + (kin ? TIP : TOUCH)) ** 2) return;
      // (past the end of it: that's further along, not beside it)
      if ((bo === m.at && bf <= 0) || (bo === m.at + m.n - 2 && bf >= 1)) return;
      const d = Y[o]! - Y[bo]! - (Y[bo + 1]! - Y[bo]!) * bf, far = Math.abs(d);
      // (two that part at a junction are one surface however fast the one climbs, till they have parted.
      // Else it's a bridge, where it's right over the other)
      const one = kin && (far <= FORK || together(l, q, m));
      if (far > FAR && !one) { if (far > CROSS && best < Math.max(l.h, m.h) ** 2) over[o] = 1; return; }
      A.push(o); B.push(bo); F.push(bf); D.push(d); W.push(DRAW * (one ? 1 : Math.min(1, (FAR - far) / (FAR - NEAR))));
      if (far > LEVEL) { any = true; touched[i] = touched[last] = 1; }
    };
    for (let e = head[c]!; e >= 0; e = next[e]!) {
      if (of[e] === i) continue;
      if (of[e] !== last) { put(); last = of[e]!; best = Infinity; }
      const p = from[e]!, dx = X[p + 1]! - X[p]!, dz = Z[p + 1]! - Z[p]!, f = Math.max(0, Math.min(1, ((x - X[p]!) * dx + (z - Z[p]!) * dz) / (dx * dx + dz * dz || 1))), dd = (x - X[p]! - dx * f) ** 2 + (z - Z[p]! - dz * f) ** 2;
      if (dd < best) { best = dd; bo = p; bf = f; }
    }
    put();
  } });
  if (!any) return tile;
  // what may have to move: those, and what they run on into
  const edge = new Set<number>(), ends = new Map<number, number[]>();
  for (const n of tile.nodes) if (n.kind === "edge") edge.add(n.id);
  lines.forEach((l, i) => { if (l.n) for (const id of [l.r.a, l.r.b]) (ends.get(id) ?? ends.set(id, []).get(id)!).push(i); });
  for (let pass = 0; pass < 2; pass++) { const more: number[] = []; for (const l of ends.values()) if (l.some(i => touched[i])) more.push(...l); for (const i of more) touched[i] = 1; }
  // (where one that's left as it is ends, so does what the others do)
  lines.forEach((l, i) => { if (!l.n || !touched[i]) { edge.add(l.r.a); edge.add(l.r.b); } });
  // (roads' ends at one node are one height)
  const own = new Int32Array(N).fill(-1), node = new Map<number, number>();
  let M = 0;
  const fixed: number[] = [], hold: number[] = [];
  lines.forEach((l, i) => { if (!touched[i]) return; for (let q = 0; q < l.n; q++) {
    const id = q === 0 ? l.r.a : q === l.n - 1 ? l.r.b : null, o = l.at + q;
    let v = id === null ? undefined : node.get(id);
    if (v === undefined) { v = M++; fixed.push(0); hold.push(0); if (id !== null) node.set(id, v); }
    if (id !== null && edge.has(id)) fixed[v] = 1;
    hold[v] = Math.max(hold[v]!, HOLD * l.k * (over[o] ? 20 : 1));
    own[o] = v;
  } });
  // how far each moves: the least of all it's asked, by conjugate gradients (each step's cost shared out by how stiffly a sample's held)
  let E = 0, C = 0;
  lines.forEach((l, i) => { if (touched[i]) E += l.n - 1; });
  const EA = new Int32Array(E), EB = new Int32Array(E), EK = new Float64Array(E), CA = new Int32Array(A.length), CB = new Int32Array(A.length), CD = new Int32Array(A.length), CF = new Float64Array(A.length), CW = new Float64Array(A.length);
  const u = new Float64Array(M), r = new Float64Array(M), p = new Float64Array(M), q = new Float64Array(M), ease = new Float64Array(M);
  for (let i = 0; i < M; i++) ease[i] = hold[i]!;
  E = 0;
  lines.forEach((l, i) => { if (touched[i]) for (let s = 0; s + 1 < l.n; s++) { const a = EA[E] = own[l.at + s]!, b = EB[E] = own[l.at + s + 1]!; EK[E++] = l.k; ease[a]! += l.k; ease[b]! += l.k; } });
  for (let c = 0; c < A.length; c++) {
    const a = own[A[c]!]!, b = own[B[c]!]!, d = own[B[c]! + 1]!, f = F[c]!, w = W[c]!, g = -w * D[c]!;
    if (a < 0 || b < 0) continue;
    CA[C] = a; CB[C] = b; CD[C] = d; CF[C] = f; CW[C++] = w;
    ease[a]! += w; ease[b]! += w * (1 - f) * (1 - f); ease[d]! += w * f * f;
    r[a]! += g; r[b]! -= g * (1 - f); r[d]! -= g * f;
  }
  for (let i = 0; i < M; i++) ease[i] = fixed[i] ? 0 : 1 / ease[i]!;
  let rz = 0;
  for (let i = 0; i < M; i++) { p[i] = r[i]! * ease[i]!; rz += r[i]! * p[i]!; }
  const done = Math.max(1e-7, rz * 1e-6);
  for (let it = 0; it < 80 && rz > done; it++) solve();
  function solve(): void {
    for (let i = 0; i < M; i++) q[i] = hold[i]! * p[i]!;
    for (let e = 0; e < E; e++) { const a = EA[e]!, b = EB[e]!, g = EK[e]! * (p[a]! - p[b]!); q[a]! += g; q[b]! -= g; }
    for (let c = 0; c < C; c++) { const a = CA[c]!, b = CB[c]!, d = CD[c]!, f = CF[c]!, g = CW[c]! * (p[a]! - p[b]! * (1 - f) - p[d]! * f); q[a]! += g; q[b]! -= g * (1 - f); q[d]! -= g * f; }
    let pq = 0, r2 = 0;
    for (let i = 0; i < M; i++) pq += p[i]! * q[i]!;
    const a = rz / pq;
    // (a fixed one never moves: its share is nothing)
    for (let i = 0; i < M; i++) { u[i]! += a * p[i]!; r[i]! -= a * q[i]!; r2 += r[i]! * r[i]! * ease[i]!; }
    const b = r2 / rz;
    for (let i = 0; i < M; i++) p[i] = r[i]! * ease[i]! + b * p[i]!;
    rz = r2;
  }
  // (what's near a height that stays moves no more than it can come back from by there: all of it in the last few metres would be a cliff across the road)
  const reach = new Float64Array(M).fill(Infinity), far: number[] = [], EL = new Float64Array(E), run: number[][] = Array.from({ length: M }, () => []);
  let e = 0;
  lines.forEach((l, i) => { if (touched[i]) for (let s = 0; s + 1 < l.n; s++) { EL[e] = l.L / (l.n - 1); run[EA[e]!]!.push(e); run[EB[e]!]!.push(e++); } });
  for (let i = 0; i < M; i++) if (fixed[i]) { reach[i] = 0; far.push(i); }
  const LONG = 2 * FORK / BACK;
  for (let k = 0; k < far.length; k++) { const i = far[k]!; for (const g of run[i]!) { const j = EA[g] === i ? EB[g]! : EA[g]!, d = reach[i]! + EL[g]!; if (d < reach[j]! - 1e-6 && d < LONG) { reach[j] = d; far.push(j); } } }
  for (let i = 0; i < M; i++) if (u[i] && reach[i]! < LONG) { const v = Math.abs(u[i]!) / (reach[i]! * BACK + 1e-6); u[i]! /= (1 + v * v * v * v) ** 0.25; }
  // and the roads' heights with it, a point more wherever theirs can't follow it
  lines.forEach((l, i) => {
    if (!touched[i]) return;
    const at = (q: number) => u[own[l.at + q]!]!, move = (s: number) => { const v = Math.min(l.n - 1, s / l.L * (l.n - 1)), q = Math.min(l.n - 2, Math.floor(v)); return at(q) + (at(q + 1) - at(q)) * (v - q); };
    let most = 0;
    for (let q = 0; q < l.n; q++) most = Math.max(most, Math.abs(at(q)));
    if (!most) return;
    const pts: [number, number][] = [], ys: number[] = [], was = l.r.pts, y = l.r.ys;
    const cut = (k: number, s0: number, s1: number) => {
      // (the sample furthest off the straight between these two)
      const u0 = move(s0), u1 = move(s1);
      let worst = 0.012, w = 0;
      for (let q = Math.ceil(s0 / l.L * (l.n - 1)); q < l.n - 1 && q * l.L / (l.n - 1) < s1; q++) { const s = q * l.L / (l.n - 1); if (s - s0 < 0.6 || s1 - s < 0.6) continue; const e = Math.abs(at(q) - u0 - (u1 - u0) * (s - s0) / (s1 - s0)); if (e > worst) { worst = e; w = s; } }
      if (!w) return;
      cut(k, s0, w);
      const f = (w - l.len[k - 1]!) / (l.len[k]! - l.len[k - 1]!), a = was[k - 1]!, b = was[k]!;
      pts.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); ys.push(y[k - 1]! + (y[k]! - y[k - 1]!) * f + move(w));
      cut(k, w, s1);
    };
    pts.push(was[0]!); ys.push(y[0]! + at(0));
    for (let k = 1; k < was.length; k++) { cut(k, l.len[k - 1]!, l.len[k]!); pts.push(was[k]!); ys.push(y[k]! + move(l.len[k]!)); }
    ys[ys.length - 1] = y[y.length - 1]! + at(l.n - 1);
    l.r.pts = pts; l.r.ys = ys;
  });
  for (const n of tile.nodes) { const v = node.get(n.id); if (v !== undefined) n.y += u[v]!; }
  return tile;
}

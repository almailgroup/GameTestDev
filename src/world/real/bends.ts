/**
 * Real-size Kuwait's roads with their bends rounded. OpenStreetMap draws a road as straight pieces from
 * point to point; laid like that, its asphalt, kerbs, pavements and paint all have a corner at every
 * point. Here, as a tile is read (tiles.ts), each road's centre line is made a curve: so whatever goes by
 * the tile's roads (the streets, the ground under them, the traffic, the lamps, the parked cars, the
 * buildings' worker, the crowd's walks) goes by the same one.
 *
 * What stays: every road's two ends (its nodes), and at a tile's edge the way it runs over it too, so
 * the tile on the other side, which knows nothing of this one's bends, carries straight on. What's
 * promised: a road stays within STRAY of the line that was mapped (a sharp turn's corner is cut further
 * in, as a road's is, but the asphalt's inner edge never by more than CUT_IN), its inner kerb never folds,
 * and where one road runs on into another at a node they share one direction there.
 *
 * A curve is drawn by the straight pieces that touch it, as few as keep within SAG of it at the kerb: a
 * bend too slight to see stays one point, and nothing turns more than STEP at once.
 */
import { TILE } from "./geo";
import type { RealTile, TileRoad } from "./types";

type P2 = [number, number];

/** how far a road may run from the line it was mapped along, m */
export const STRAY = 1;
/** how much further in than mapped the asphalt's inner edge may come at a sharp turn, m */
export const CUT_IN = 1;
/** how far a drawn kerb may be from its curve, m (a service road has no kerb) */
const SAG = 0.04, SAG_SERVICE = 0.12;
/** the most, and the least, a curve turns at one of its points (less can't be seen) */
const STEP = 10 * Math.PI / 180, STEP_SERVICE = 20 * Math.PI / 180, SLIGHT = 5 * Math.PI / 180;
/** the mapping's own wobble, taken out before the curves are made, m */
const WOBBLE = 0.2;
/**
 * How far a bend's curve may be inside its corner, and how far a road may swing out to take a node square
 * on, m; and a service road's (the buildings were set half a metre back from the pavements, and from the
 * lanes, of the roads as mapped).
 */
const ROOM = { inside: 0.45, swing: 0.35 }, ROOM_SERVICE = { inside: 0.3, swing: 0.25 };
/** two roads that turn less than this from one into the other are one road, going on */
const THROUGH = 42 * Math.PI / 180;

const len = (x: number, z: number) => Math.sqrt(x * x + z * z), dist = (a: P2, b: P2) => len(b[0] - a[0], b[1] - a[1]);
const unit = (a: P2, b: P2): P2 => { const l = dist(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
/** the turn from one direction to another (−π … π) */
const turn = (u: P2, v: P2) => Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
const rotate = (u: P2, a: number): P2 => { const c = Math.cos(a), s = Math.sin(a); return [u[0] * c - u[1] * s, u[0] * s + u[1] * c]; };

/** the nearest point of a line to p: how far along the line it is, and how far off p is */
function nearest(pts: P2[], p: P2, from = 0): { s: number; d: number; k: number } {
  let s0 = 0, best = { s: 0, d: Infinity, k: 0 };
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k]!, b = pts[k + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz, l = Math.sqrt(l2);
    if (s0 + l >= from) {
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
      const d = len(a[0] + dx * t - p[0], a[1] + dz * t - p[1]);
      if (d < best.d - 1e-9) best = { s: s0 + l * t, d, k };
    }
    s0 += l;
  }
  return best;
}

/** the points a line needs to stay within `tol` of itself (`keep`: ones it can't do without) */
function thin(pts: P2[], tol: number, keep: (k: number) => boolean = () => false): P2[] {
  const n = pts.length;
  if (n < 3) return pts.slice();
  const on = new Uint8Array(n), stack = [0, n - 1];
  on[0] = on[n - 1] = 1;
  for (let k = 1; k < n - 1; k++) if (keep(k)) on[k] = 1;
  while (stack.length) {
    const b = stack.pop()!, a = stack.pop()!;
    let worst = tol, at = -1;
    const [ax, az] = pts[a]!, dx = pts[b]![0] - ax, dz = pts[b]![1] - az, l2 = dx * dx + dz * dz || 1e-12;
    for (let k = a + 1; k < b; k++) {
      if (on[k]) { at = k; break; }
      const [x, z] = pts[k]!, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = len(ax + dx * t - x, az + dz * t - z);
      if (d > worst) { worst = d; at = k; }
    }
    if (at >= 0) { on[at] = 1; stack.push(a, at, at, b); }
  }
  return pts.filter((_, k) => on[k]);
}

interface End { r: number; end: 0 | 1; /** the way out along the road from its node, and how long it runs that way */ u: P2; l: number }

/**
 * Where each road's ends have a set direction (unit, out from the node along the road): where it runs
 * over the tile's edge, and where it carries on as another road, both turning their share there.
 */
function directions(tile: RealTile, lines: P2[][]): (P2 | null)[][] {
  const out = lines.map((): (P2 | null)[] => [null, null]), at = new Map<number, End[]>(), edge = new Set<number>();
  for (const n of tile.nodes) if (n.kind === "edge") edge.add(n.id);
  tile.roads.forEach((r, i) => {
    const q = lines[i]!, n = q.length;
    if (n < 2) return;
    for (const end of [0, 1] as const) {
      const o = end ? q[n - 1]! : q[0]!, id = end ? r.b : r.a;
      // (the first stretch of it long enough to have a direction)
      let k = 1;
      while (k < n - 1 && !edge.has(id) && dist(o, end ? q[n - 1 - k]! : q[k]!) < 0.6) k++;
      const p = end ? q[n - 1 - k]! : q[k]!, u = unit(o, p);
      if (edge.has(id)) { out[i]![end] = u; continue; }
      let l = at.get(id);
      if (!l) at.set(id, l = []);
      l.push({ r: i, end, u, l: dist(o, p) });
    }
  });
  for (const all of at.values()) {
    if (all.length < 2) continue;
    // (a service road that comes into a street's node only abuts it, as the streets are laid: streets/layout.ts)
    const cls = (e: End) => tile.roads[e.r]!, streets = all.filter(e => cls(e).cls !== "service"), list = streets.length >= 2 ? streets : all;
    const pairs: { a: End; b: End; d: number; ring: boolean }[] = [];
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i]!, b = list[j]!, d = turn([-a.u[0], -a.u[1]], b.u), ra = cls(a).roundabout, rb = cls(b).roundabout;
      if (Math.abs(d) < THROUGH && ra === rb) pairs.push({ a, b, d, ring: ra });
    }
    pairs.sort((p, q) => +q.ring - +p.ring || Math.abs(p.d) - Math.abs(q.d));
    const used = new Set<End>();
    for (const p of pairs) {
      if (used.has(p.a) || used.has(p.b)) continue;
      // (a road that splits evenly in two carries on as neither: it keeps its own direction)
      const fork = !p.ring && Math.abs(p.d) > 0.05 && pairs.some(q => {
        if (q === p || q.ring) return false;
        const e = q.a === p.a || q.b === p.a ? p.a : q.a === p.b || q.b === p.b ? p.b : null;
        if (!e || cls(e === p.a ? p.b : p.a).cls !== cls(e === q.a ? q.b : q.a).cls) return false;
        const x = e === p.a ? p.d : -p.d, y = e === q.a ? q.d : -q.d;
        return x * y < 0 && Math.abs(x + y) < 0.15;
      });
      used.add(p.a); used.add(p.b);
      if (fork) continue;
      // (as a circle through the points either side of the node runs: the shorter stretch turns less;
      // but neither swung past another road that leaves the node beside it)
      const la = Math.min(p.a.l, 15), lb = Math.min(p.b.l, 15), sg = Math.sign(p.d) || 1;
      const room = (e: End, way: number) => { let m = Math.PI; for (const o of all) if (o !== e) { const t = turn(e.u, o.u) * way; if (t > -1e-3 && t < m) m = Math.max(0, t); } return m / 2; };
      const ra = room(p.a, sg), rb = room(p.b, -sg), full = Math.abs(p.d);
      if (ra + rb < full) continue;
      const d = rotate([-p.a.u[0], -p.a.u[1]], sg * Math.min(ra, Math.max(full - rb, full * la / (la + lb))));
      out[p.a.r]![p.a.end] = [-d[0], -d[1]];
      out[p.b.r]![p.b.end] = d;
    }
  }
  return out;
}

/** where the lines from a along u and from b along v meet, if both get there going forwards: how far along each */
function meet(a: P2, u: P2, b: P2, v: P2): [number, number] | null {
  const den = u[0] * v[1] - u[1] * v[0];
  if (Math.abs(den) < 1e-4) return null;
  const ex = b[0] - a[0], ez = b[1] - a[1], p = (ex * v[1] - ez * v[0]) / den, q = (ex * u[1] - ez * u[0]) / den;
  return p > 0 && q > 0 ? [p, q] : null;
}

/**
 * A line that leaves its first point the way `d` says: a corner put on that way, as far out as keeps it
 * near the line, in place of the points passed on the way to it.
 */
function leave(q: P2[], d: P2, most: number, swing: number): P2[] {
  const o = q[0]!, first = q[1]!;
  if (Math.abs(turn(d, unit(o, first))) < 5e-4) return q;
  for (const c of [16, 12, 9, 7, 5.5, 4.2, 3.2, 2.4, 1.8, 1.3, 0.9]) {
    if (c > most) continue;
    const C: P2 = [o[0] + d[0] * c, o[1] + d[1] * c], n = nearest(q, C);
    if (n.d > swing) continue;
    const rest = q.slice(n.k + 1);
    // (a point just past the corner is as good as at it)
    while (rest.length > 1 && dist(C, rest[0]!) < c * 0.6 && nearest([C, rest[1]!], rest[0]!).d < swing) rest.shift();
    return [o, C, ...rest];
  }
  return q;
}

/** the corners a road's curve is made inside of: its thinned line, its ends' directions kept */
function corners(q: P2[], d0: P2 | null, d1: P2 | null, swing: number): P2[] {
  let L = 0;
  for (let k = 1; k < q.length; k++) L += dist(q[k - 1]!, q[k]!);
  const a = q[0]!, b = q[q.length - 1]!;
  if (d0 && d1) {
    // (short, and turning one way from end to end: one corner, where its ends' directions meet)
    const m = meet(a, d0, b, d1);
    if (m && m[0] < L * 0.8 && m[1] < L * 0.8 && m[0] + m[1] < 30) {
      const C: P2 = [a[0] + d0[0] * m[0], a[1] + d0[1] * m[0]];
      if (q.every(p => nearest([a, C, b], p).d < swing) && nearest(q, C).d < STRAY) return [a, C, b];
    }
  }
  const most = L * (d0 && d1 ? 0.3 : 0.45);
  if (d0) q = leave(q, d0, most, swing);
  if (d1) q = leave(q.slice().reverse(), d1, most, swing).reverse();
  // (a short piece: the second end's corner may have turned the first)
  return d0 && d1 ? leave(q, d0, most, swing) : q;
}

/** a roundabout's corners: its line is a circle through its points, so each stretch turns about where the circle's directions at its two ends meet */
function ringCorners(q: P2[], d0: P2 | null, d1: P2 | null, keep: (p: P2) => boolean): P2[] {
  const n = q.length, dir: P2[] = [];
  for (let k = 0; k < n; k++) {
    if (k === 0) { dir.push(d0 ?? unit(q[0]!, q[1]!)); continue; }
    if (k === n - 1) { dir.push(d1 ? [-d1[0], -d1[1]] : unit(q[n - 2]!, q[n - 1]!)); continue; }
    const u = unit(q[k - 1]!, q[k]!), v = unit(q[k]!, q[k + 1]!), la = dist(q[k - 1]!, q[k]!), lb = dist(q[k]!, q[k + 1]!);
    dir.push(rotate(u, turn(u, v) * la / (la + lb)));
  }
  const out: P2[] = [q[0]!];
  for (let k = 0; k + 1 < n; k++) {
    const a = q[k]!, b = q[k + 1]!, l = dist(a, b), m = meet(a, dir[k]!, b, [-dir[k + 1]![0], -dir[k + 1]![1]]);
    if (m && m[0] < l && m[1] < l) out.push([a[0] + dir[k]![0] * m[0], a[1] + dir[k]![1] * m[0]]);
    else if (k > 0 && !keep(a)) out.push(a);
    if (k + 2 < n && keep(b)) out.push(b);
  }
  out.push(q[n - 1]!);
  return out;
}

/** the radius a bend wants, turning `a` with asphalt `h` either side: as wide as `inside` allows, and in a sharp one enough that its inner kerb still curves */
function radius(a: number, h: number, inside: number): number {
  const over = 1 / Math.cos(Math.min(a, 2.8) / 2) - 1;
  return Math.min(600, Math.max(inside / over, h + Math.min(3, CUT_IN / over)));
}

/** how far a road with asphalt `h` either side runs from the point where it's on the tile's edge until all its width is over it, m */
function crossing(o: P2, to: P2, h: number): number {
  const on = (v: number) => Math.abs(v / TILE - Math.round(v / TILE)) < 1e-9, dx = Math.abs(to[0] - o[0]), dz = Math.abs(to[1] - o[1]);
  return Math.min(8, h * Math.min(on(o[0]) ? dz / dx : Infinity, on(o[1]) ? dx / dz : Infinity));
}

/** the curve inside a line of corners, as the straight pieces that touch it (`edge`: whether it runs over the tile's edge at its first point, and at its last: straight on till it's all over it) */
function curve(c: P2[], h: number, inside: number, sag: number, step: number, edge: [boolean, boolean]): P2[] {
  c = c.filter((p, k) => k === 0 || dist(p, c[k - 1]!) > 0.02 || k === c.length - 1);
  const fit = () => {
    const n = c.length, a = new Float64Array(n), want = new Float64Array(n), T = new Float64Array(n);
    for (let k = 1; k < n - 1; k++) { a[k] = turn(unit(c[k - 1]!, c[k]!), unit(c[k]!, c[k + 1]!)); want[k] = Math.abs(a[k]!) < 1e-3 ? 0 : radius(Math.abs(a[k]!), h, inside) * Math.tan(Math.min(2.8, Math.abs(a[k]!)) / 2); }
    // (two bends share the stretch between them as they want it)
    for (let k = 1; k < n - 1; k++) {
      let f = 1;
      for (const j of [k - 1, k + 1]) {
        let l = dist(c[j]!, c[k]!);
        const w = want[j]! + want[k]!;
        if ((j === 0 && edge[0]) || (j === n - 1 && edge[1])) l = Math.max(l * 0.1, l - crossing(c[j]!, c[k]!, h));
        if (w > l) f = Math.min(f, l / w);
      }
      T[k] = want[k]! * f;
    }
    return { a, T };
  };
  let { a, T } = fit();
  // a turn made of two corners too near each other for either to curve: one corner, where the roads either side meet
  for (let pass = 0; pass < 8; pass++) {
    let done = true;
    for (let k = 1; k + 2 < c.length && done; k++) {
      const A = Math.abs(a[k]!), B = Math.abs(a[k + 1]!);
      if (a[k]! * a[k + 1]! <= 0 || Math.min(A, B) < 0.01 || A + B > 2.4) continue;
      const tight = (t: number, x: number) => x > 0.12 && t / Math.tan(x / 2) < h + 1.5;
      if (!tight(T[k]!, A) && !tight(T[k + 1]!, B)) continue;
      const p = c[k - 1]!, q = c[k + 2]!, u = unit(p, c[k]!), v = unit(q, c[k + 1]!), m = meet(p, u, q, v);
      if (!m) continue;
      const X: P2 = [p[0] + u[0] * m[0], p[1] + u[1] * m[0]];
      if (nearest(c.slice(k, k + 2), X).d > STRAY) continue;
      c.splice(k, 2, X);
      ({ a, T } = fit());
      done = false;
    }
    if (done) break;
  }
  const out: P2[] = [c[0]!];
  for (let k = 1; k + 1 < c.length; k++) {
    const x = Math.abs(a[k]!), t = T[k]!, R = x > 1e-3 ? t / Math.tan(x / 2) : Infinity;
    if (x < 1e-3) { out.push(c[k]!); continue; }
    const n = Math.max(1, Math.ceil(x / Math.max(SLIGHT, Math.min(step, Math.sqrt(8 * sag / (R + h)))) - 0.2));
    if (n === 1) { out.push(c[k]!); continue; }
    // (the pieces' corners: each on the curve's touching line from the last, a step further round)
    const g = x / n * Math.sign(a[k]!), leg = R * Math.tan(x / n / 2);
    let u = unit(c[k - 1]!, c[k]!), p: P2 = [c[k]![0] - u[0] * t, c[k]![1] - u[1] * t];
    for (let q = 0; q < n; q++) {
      p = [p[0] + u[0] * leg * (q ? 2 : 1), p[1] + u[1] * leg * (q ? 2 : 1)];
      out.push(p);
      u = rotate(u, g);
    }
  }
  out.push(c[c.length - 1]!);
  return out;
}

/** a rounded line's heights: the mapped line's beside each point, and points more wherever it would leave them by over 4 cm */
function heights(pts: P2[], was: P2[], ys: number[]): { pts: P2[]; ys: number[] } {
  const wl = [0];
  for (let k = 1; k < was.length; k++) wl.push(wl[k - 1]! + dist(was[k - 1]!, was[k]!));
  const yOf = (s: number) => { let k = 1; while (k < was.length - 1 && wl[k]! < s) k++; const l = wl[k]! - wl[k - 1]! || 1; return ys[k - 1]! + (ys[k]! - ys[k - 1]!) * Math.max(0, Math.min(1, (s - wl[k - 1]!) / l)); };
  // (how far along the new line each of the mapped points is, and along the mapped one each of the new)
  const n = pts.length, y = pts.map(() => 0);
  y[0] = ys[0]!; y[n - 1] = ys[ys.length - 1]!;
  let s = 0;
  for (let k = 1; k < n - 1; k++) { s = nearest(was, pts[k]!, s).s; y[k] = yOf(s); }
  if (was.length < 3) return { pts, ys: y };
  for (let guard = 0; guard < was.length; guard++) {
    const nl = [0];
    for (let k = 1; k < pts.length; k++) nl.push(nl[k - 1]! + dist(pts[k - 1]!, pts[k]!));
    let worst = 0.04, at: { s: number; k: number } | null = null, y1 = 0, from = 0;
    for (let k = 1; k < was.length - 1; k++) {
      const q = nearest(pts, was[k]!, from);
      from = q.s;
      const f = (q.s - nl[q.k]!) / (nl[q.k + 1]! - nl[q.k]! || 1), e = Math.abs(y[q.k]! + (y[q.k + 1]! - y[q.k]!) * f - ys[k]!);
      if (e > worst && q.s - nl[q.k]! > 0.3 && nl[q.k + 1]! - q.s > 0.3) { worst = e; at = q; y1 = ys[k]!; }
    }
    if (!at) break;
    const a = pts[at.k]!, b = pts[at.k + 1]!, f = (at.s - nl[at.k]!) / (nl[at.k + 1]! - nl[at.k]!);
    pts.splice(at.k + 1, 0, [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    y.splice(at.k + 1, 0, y1);
  }
  return { pts, ys: y };
}

/** every road of a tile, its bends rounded (in place; the same tile back) */
export function roundBends(tile: RealTile): RealTile {
  const edge = new Set(tile.nodes.filter(n => n.kind === "edge").map(n => n.id));
  // (where a service road ends part-way along a street: the street still goes through there)
  const at = new Map(tile.nodes.map(n => [n.id, n])), key = (x: number, z: number) => `${x},${z}`, pins = new Set<string>();
  for (const r of tile.roads) if (r.cls === "service") for (const id of [r.a, r.b]) { const n = at.get(id); if (n) pins.add(key(n.x, n.z)); }
  const pinned = (r: TileRoad, p: P2) => r.cls !== "service" && pins.has(key(p[0], p[1]));
  const lines = tile.roads.map(r => {
    const p = r.pts.filter((q, k) => k === 0 || k === r.pts.length - 1 || dist(q, r.pts[k - 1]!) > 0.05), n = p.length;
    // (the stretch that runs over the tile's edge as it is: the next tile has the other part of it)
    return thin(p, r.roundabout ? 0.05 : WOBBLE, k => (k === 1 && edge.has(r.a)) || (k === n - 2 && edge.has(r.b)) || pinned(r, p[k]!));
  });
  const dirs = directions(tile, lines);
  tile.roads.forEach((r, i) => {
    const q = lines[i]!, [d0, d1] = dirs[i]! as [P2 | null, P2 | null];
    if (q.length < 2 || (q.length === 2 && !d0 && !d1)) { if (q.length === 2 && r.pts.length > 2) set(r, q); return; }
    const service = r.cls === "service", room = service ? ROOM_SERVICE : ROOM;
    let c: P2[];
    if (r.roundabout) c = ringCorners(q, d0, d1, p => pinned(r, p));
    else {
      // (from one of those to the next, through each the way a circle through it and the points beside it goes)
      c = [q[0]!];
      let from = 0, d = d0;
      for (let k = 1; k < q.length; k++) {
        if (k < q.length - 1 && !pinned(r, q[k]!)) continue;
        let on: P2 | null = null;
        if (k < q.length - 1) { const u = unit(q[k - 1]!, q[k]!), v = unit(q[k]!, q[k + 1]!), la = Math.min(15, dist(q[k - 1]!, q[k]!)), lb = Math.min(15, dist(q[k]!, q[k + 1]!)); on = rotate(u, turn(u, v) * la / (la + lb)); }
        c.push(...corners(q.slice(from, k + 1), d, on ? [-on[0], -on[1]] : d1, room.swing).slice(1));
        from = k; d = on;
      }
    }
    set(r, curve(c, Math.max(1.2, r.width / 2), room.inside, service ? SAG_SERVICE : SAG, service ? STEP_SERVICE : STEP, [edge.has(r.a), edge.has(r.b)]));
  });
  return tile;
}

/** points are kept to the millimetre: then what's worked out from them (where two roads meet) comes out exact, as from the map's own */
const mm = (v: number) => Math.round(v * 1024) / 1024;

function set(r: TileRoad, pts: P2[]): void {
  const h = heights(pts, r.pts, r.ys), n = h.pts.length;
  r.pts = h.pts.map((p, k): P2 => k === 0 || k === n - 1 ? p : [mm(p[0]), mm(p[1])]); r.ys = h.ys;
}

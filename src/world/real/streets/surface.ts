/**
 * The asphalt of a tile: each piece's ribbon (quad by quad, mitred at its bends, its ends cut back to
 * its junctions), the junctions' own surfaces (each arm's stub from the node out to where its ribbon
 * starts, and the kerb-radius corners between the arms), dead ends' turning circles. Every one is a
 * convex polygon; they're laid most important first, and each is cut against everything laid before it
 * at its height, so no two overlap anywhere (a junction's pieces, a slip road merging, a sloppy map).
 */
import * as THREE from "three";
import { TILE } from "../geo";
import { Grid } from "./grid";
import { type Junction, type Layout, type Rd, Seg, yAt } from "./layout";
import { boxOf, type Box, clipHalf, convexParts, overlaps, type Poly, poly, S, subtract, Tag, yRange } from "./poly";
import { H } from "./style";
import { sandTrack } from "../wildLand";

/** a piece's cross-sections, from its start (or past it) to its end: where its quads' corners lie */
export interface Stations {
  s: number[];
  x: number[];
  z: number[];
  /** the cross direction (unit, to the piece's right) and how far along it a metre across is */
  cx: number[];
  cz: number[];
  q: number[];
  y: number[];
  /** each quad (station i to i + 1): the item it became, or -1 */
  item: number[];
}

export interface Item {
  poly: Poly;
  /** laid in this order (lower first) */
  prio: number;
  rd: Rd | null;
  junction: Junction | null;
  /** what it stands on (Seg) */
  seg: number;
  /** the band's width (the shader's lanes), 0 for none */
  w: number;
  colour: string;
}

export interface Frag { p: Poly; item: number; box: Box; y0: number; y1: number; whole: boolean }

export class FragSet {
  readonly frags: Frag[] = [];
  readonly grid = new Grid(16);
  add(f: Frag): void { this.grid.add(this.frags.length, f.box); this.frags.push(f); }
  near(b: Box, out: number[] = []): number[] { return this.grid.query(b, out); }
}

export interface Surface {
  items: Item[];
  /** each item's fragments, by item */
  byItem: number[][];
  set: FragSet;
  stations: Stations[];
}

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

export function stations(rd: Rd): Stations {
  const { pts, len, L } = rd, n = pts.length;
  const st: Stations = { s: [], x: [], z: [], cx: [], cz: [], q: [], y: [], item: [] };
  const segN = (k: number): [number, number] => {
    const a = pts[k]!, b = pts[k + 1]!, l = len[k + 1]! - len[k]! || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  };
  const push = (s: number, x: number, z: number, cx: number, cz: number, nk: [number, number]) => {
    const q = Math.max(0.5, cx * nk[0] + cz * nk[1]);
    st.s.push(s); st.x.push(x); st.z.push(z); st.cx.push(cx); st.cz.push(cz); st.q.push(q); st.y.push(yAt(rd, s));
  };
  const [e0, e1] = rd.ends;
  const brk: number[] = [];
  if (e0.kind === "junction" && e0.t > 0.05 && e0.t < L - 0.05) brk.push(e0.t);
  if (e1.kind === "junction" && e1.t > 0.05 && e1.t < L - 0.05) brk.push(L - e1.t);
  brk.sort((a, b) => a - b);
  // the start
  {
    const nk = segN(0), d: [number, number] = [nk[1], -nk[0]];
    if (e0.ext > 0) push(-e0.ext, pts[0]![0] - d[0] * e0.ext, pts[0]![1] - d[1] * e0.ext, nk[0], nk[1], nk);
    else if (e0.cut) push(0, pts[0]![0], pts[0]![1], e0.cut[0], e0.cut[1], nk);
    else push(0, pts[0]![0], pts[0]![1], nk[0], nk[1], nk);
    if (e0.ext > 0) push(0, pts[0]![0], pts[0]![1], nk[0], nk[1], nk);
  }
  let b = 0;
  for (let k = 1; k <= n - 1; k++) {
    // (breaks within the segment before this point)
    while (b < brk.length && brk[b]! < len[k]! - 0.05) {
      const s = brk[b++]!;
      if (s > st.s[st.s.length - 1]! + 0.05) { const nk = segN(k - 1), [x, z] = atS(rd, s); push(s, x, z, nk[0], nk[1], nk); }
    }
    while (b < brk.length && brk[b]! <= len[k]! + 0.05) b++;
    if (k < n - 1) {
      const n1 = segN(k - 1), n2 = segN(k);
      let cx = n1[0] + n2[0], cz = n1[1] + n2[1];
      const cl = Math.hypot(cx, cz);
      if (cl < 1e-6) { cx = n2[0]; cz = n2[1]; } else { cx /= cl; cz /= cl; }
      push(len[k]!, pts[k]![0], pts[k]![1], cx, cz, n1);
    }
  }
  // the end
  {
    const nk = segN(n - 2), d: [number, number] = [nk[1], -nk[0]], p = pts[n - 1]!;
    if (e1.ext > 0) { push(L, p[0], p[1], nk[0], nk[1], nk); push(L + e1.ext, p[0] + d[0] * e1.ext, p[1] + d[1] * e1.ext, nk[0], nk[1], nk); }
    else if (e1.cut) push(L, p[0], p[1], e1.cut[0], e1.cut[1], nk);
    else push(L, p[0], p[1], nk[0], nk[1], nk);
  }
  st.item = new Array(Math.max(0, st.s.length - 1)).fill(-1);
  return st;
}

function atS(rd: Rd, s: number): [number, number] {
  const { pts, len } = rd, n = pts.length;
  let i = 1;
  while (i < n - 1 && len[i]! < s) i++;
  const a = pts[i - 1]!, b = pts[i]!, f = (s - len[i - 1]!) / (len[i]! - len[i - 1]! || 1);
  return [lerp(a[0], b[0], f), lerp(a[1], b[1], f)];
}

/** the point at s (within quad i of the stations) and o metres to the right: x, z, y */
export function bandPoint(st: Stations, i: number, s: number, o: number): [number, number, number] {
  const s0 = st.s[i]!, s1 = st.s[i + 1]!, f = s1 > s0 ? Math.max(0, Math.min(1, (s - s0) / (s1 - s0))) : 0;
  const ax = st.x[i]! + st.cx[i]! * o / st.q[i]!, az = st.z[i]! + st.cz[i]! * o / st.q[i]!;
  const bx = st.x[i + 1]! + st.cx[i + 1]! * o / st.q[i + 1]!, bz = st.z[i + 1]! + st.cz[i + 1]! * o / st.q[i + 1]!;
  return [lerp(ax, bx, f), lerp(az, bz, f), lerp(st.y[i]!, st.y[i + 1]!, f)];
}

/** the quad of stations that holds s */
export function quadAt(st: Stations, s: number): number {
  const n = st.s.length;
  if (s <= st.s[0]!) return 0;
  if (s >= st.s[n - 1]!) return n - 2;
  let lo = 0, hi = n - 2;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (st.s[m]! <= s) lo = m; else hi = m - 1; }
  return lo;
}

/** a band's quad: from s0 to s1 along (within one station quad), o0 to o1 across; its corners get the band's own u */
export function bandQuad(st: Stations, i: number, s0: number, s1: number, o0: number, o1: number, sOff: number, lift: number, tags: number[] = [Tag.L, Tag.X, Tag.R, Tag.X]): Poly | null {
  const a = bandPoint(st, i, s0, o0), b = bandPoint(st, i, s1, o0), c = bandPoint(st, i, s1, o1), d = bandPoint(st, i, s0, o1);
  const w = o1 - o0;
  return poly([
    [a[0], a[1], a[2] + lift, a[2], s0 + sOff, 0],
    [b[0], b[1], b[2] + lift, b[2], s1 + sOff, 0],
    [c[0], c[1], c[2] + lift, c[2], s1 + sOff, w],
    [d[0], d[1], d[2] + lift, d[2], s0 + sOff, w],
  ], tags);
}

/** cut to the tile (and a hair past it, so nothing between two tiles is missed) */
export function clipTile(p: Poly | null): Poly | null {
  if (!p) return null;
  let q: Poly | null = p;
  q = clipHalf(q, 1, 0, 0, Tag.E); if (!q) return null;
  q = clipHalf(q, -1, 0, TILE, Tag.E); if (!q) return null;
  q = clipHalf(q, 0, 1, 0, Tag.E); if (!q) return null;
  return clipHalf(q, 0, -1, TILE, Tag.E);
}

/** lay the items in order, each cut against what's there (its own set's, and `against`'s) within `tol` of its height */
export function resolve(items: Item[], set: FragSet, against: FragSet[], tol: number): number[][] {
  const order = items.map((_, i) => i).sort((a, b) => items[a]!.prio - items[b]!.prio || a - b);
  const byItem: number[][] = items.map(() => []);
  const buf: number[] = [];
  for (const id of order) {
    const it = items[id]!;
    let pieces: Poly[] = convexParts(it.poly);
    let whole = pieces.length === 1;
    const box = boxOf(it.poly), [y0, y1] = yRange(it.poly);
    for (const s of [set, ...against]) {
      for (const f of s.near(box, buf)) {
        const g = s.frags[f]!;
        if (g.box.x0 >= box.x1 || g.box.x1 <= box.x0 || g.box.z0 >= box.z1 || g.box.z1 <= box.z0) continue;
        if (g.y0 > y1 + tol || g.y1 < y0 - tol) continue;
        let hit = -1;
        for (let k = 0; k < pieces.length; k++) if (overlaps(pieces[k]!, g.p)) { hit = k; break; }
        if (hit < 0) continue;
        whole = false;
        const next: Poly[] = pieces.slice(0, hit);
        for (let k = hit; k < pieces.length; k++) {
          const p = pieces[k]!;
          if (k === hit || overlaps(p, g.p)) { const r = subtract(p, g.p); for (const q of r) next.push(q); } else next.push(p);
        }
        pieces = next;
        if (!pieces.length) break;
      }
      if (!pieces.length) break;
    }
    for (const p of pieces) {
      const [a, b] = whole ? [y0, y1] : yRange(p);
      byItem[id]!.push(set.frags.length);
      set.add({ p, item: id, box: whole ? box : boxOf(p), y0: a, y1: b, whole });
    }
  }
  return byItem;
}

/** lay the items as they are, nothing cut */
export function place(items: Item[], set: FragSet): number[][] {
  return items.map((it, id) => convexParts(it.poly).map(p => {
    const [y0, y1] = yRange(p);
    set.add({ p, item: id, box: boxOf(p), y0, y1, whole: true });
    return set.frags.length - 1;
  }));
}

export interface SurfaceOpts { arc: number; lod: 0 | 1 }

/** every road surface of the tile, laid */
export function buildSurface(lay: Layout, lod: 0 | 1 = 0): Surface {
  const items: Item[] = [];
  const all: Stations[] = lay.rds.map(stations);
  // (a wild place's service roads are packed sand: the Jahra reserve's round)
  const sandy = (rd: Rd) => { const p = rd.pts[rd.pts.length >> 1]!; return svc(rd) && sandTrack(p[0] + lay.ox, p[1] + lay.oz); };
  const asph = (rd: Rd) => svc(rd) ? sandy(rd) ? "#a5977b" : "#4d4c4b" : rd.r.cls.endsWith("_link") || rd.r.cls === "living_street" ? "#4a4a4c" : "#47474a";
  // (the service roads, drives and car parks' aisles, are laid last of all, junctions and all: cut
  // away wherever a street is, so one comes in at a street's edge, its end under the street)
  const svc = (rd: Rd) => rd.r.cls === "service";
  const jCol = (j: Junction) => j.arms.length && j.arms.every(a => sandy(a.rd)) ? "#a5977b" : "#47474a";
  const jPrio = (j: Junction) => j.arms.every(a => svc(a.rd)) && j.inner.every(svc) ? 190 : j.rank;
  // the junctions: each one outline (its arms' cross-sections, the kerbs' curves between), cut into
  // triangles; where that outline isn't a simple one (a tangle of short pieces), each arm's stub and
  // each corner laid on its own, overlaps cut away
  const outlined = new Set<Junction>();
  const junctionOf = new Map<Rd, [Junction | null, Junction | null]>();
  for (const j of lay.junctions) {
    for (const a of j.arms) { const v = junctionOf.get(a.rd) ?? [null, null]; v[a.end] = j; junctionOf.set(a.rd, v); }
    for (const rd of j.inner) junctionOf.set(rd, [j, j]);
  }
  for (const j of lay.junctions) {
    const tris = outline(j, all);
    if (!tris) continue;
    outlined.add(j);
    const seg = j.deck ? Seg.Deck : Seg.Ground;
    for (const p0 of tris) { const p = clipTile(p0); if (p) items.push({ poly: p, prio: jPrio(j), rd: null, junction: j, seg, w: 0, colour: jCol(j) }); }
  }
  for (const rd of lay.rds) {
    const st = all[rd.idx]!;
    const [e0, e1] = rd.ends, h = rd.h;
    const [j0, j1] = junctionOf.get(rd) ?? [null, null];
    const n = st.s.length;
    for (let i = 0; i + 1 < n; i++) {
      const sa = st.s[i]!, sb = st.s[i + 1]!, mid = (sa + sb) / 2;
      const stub0 = j0 && mid < e0.t, stub1 = j1 && mid > rd.L - e1.t;
      if ((stub0 && outlined.has(j0)) || (stub1 && outlined.has(j1!))) continue;
      const seg = rd.seg[Math.max(0, Math.min(rd.seg.length - 1, segAt(rd, mid)))]!;
      const tagA = i === 0 ? (e0.kind === "dead" || (stub0 && sa < 0.05) ? Tag.K : Tag.X) : Tag.X;
      const tagB = i + 2 === n ? (e1.kind === "dead" || (stub1 && sb > rd.L - 0.05) ? Tag.K : Tag.X) : Tag.X;
      const p = clipTile(bandQuad(st, i, sa, sb, -h, h, rd.anchor, H.road, [Tag.L, tagB, Tag.R, tagA]));
      if (!p) continue;
      const junction = stub0 ? j0 : stub1 ? j1 : null;
      st.item[i] = items.length;
      items.push({ poly: p, prio: junction ? jPrio(junction) : (svc(rd) ? 200 : 100) + rd.st.rank, rd, junction, seg, w: junction ? 0 : rd.r.width, colour: asph(rd) });
    }
    // a dead end's turning circle
    for (const end of [0, 1] as const) {
      const e = rd.ends[end];
      if (e.kind !== "dead" || !e.circle) continue;
      const c = end ? rd.pts[rd.pts.length - 1]! : rd.pts[0]!, y = end ? rd.ys[rd.ys.length - 1]! : rd.ys[0]!, k = 20, corners: number[][] = [], tags: number[] = [];
      for (let q = 0; q < k; q++) { const a = q / k * Math.PI * 2; corners.push([c[0] + Math.cos(a) * e.circle, c[1] + Math.sin(a) * e.circle, y + H.road, y + H.road, 0, 0]); tags.push(Tag.K); }
      const p = clipTile(poly(corners, tags));
      if (p) items.push({ poly: p, prio: (svc(rd) ? 200 : 0) + rd.st.rank, rd, junction: null, seg: Seg.Ground, w: 0, colour: asph(rd) });
    }
  }
  // (the corners of the junctions laid piece by piece: a fan from the node)
  for (const j of lay.junctions) {
    if (outlined.has(j)) continue;
    const seg = j.deck ? Seg.Deck : Seg.Ground;
    for (const c of j.corners) for (let q = 0; q + 1 < c.pts.length; q++) {
      const a = c.pts[q]!, b = c.pts[q + 1]!;
      const p = clipTile(poly([[j.x, j.z, j.y + H.road, j.y + H.road, 0, 0], [a[0], a[1], a[2] + H.road, a[2] + H.road, 0, 0], [b[0], b[1], b[2] + H.road, b[2] + H.road, 0, 0]], [Tag.X, Tag.K, Tag.X]));
      if (p) items.push({ poly: p, prio: jPrio(j) + 0.01, rd: null, junction: j, seg, w: 0, colour: jCol(j) });
    }
  }
  const set = new FragSet();
  // (far off, as they are: where two overlap it's asphalt on asphalt, too far to see)
  const byItem = lod ? place(items, set) : resolve(items, set, [], 1.5);
  return { items, byItem, set, stations: all };
}

/** which segment of a piece s falls in */
export function segAt(rd: Rd, s: number): number {
  const { len } = rd, n = len.length;
  if (s <= 0) return 0;
  if (s >= len[n - 1]!) return n - 2;
  let lo = 0, hi = n - 2;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (len[m]! <= s) lo = m; else hi = m - 1; }
  return lo;
}


export { S };

/** the convex hull of some points (x, z, y), anticlockwise */
export function convexHull(pts: [number, number, number][]): [number, number, number][] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: number[], a: number[], b: number[]) => (a[0]! - o[0]!) * (b[1]! - o[1]!) - (a[1]! - o[1]!) * (b[0]! - o[0]!);
  const lo: [number, number, number][] = [], hi: [number, number, number][] = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2]!, lo[lo.length - 1]!, q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]!; while (hi.length >= 2 && cross(hi[hi.length - 2]!, hi[hi.length - 1]!, q) <= 0) hi.pop(); hi.push(q); }
  lo.pop(); hi.pop();
  return lo.concat(hi);
}

const _v2 = THREE.Vector2;
/**
 * A junction's outline, round the node anticlockwise: each arm's cross-section where its ribbon
 * starts, then the corner to the next arm (a kerb's curve, the rounded outside of a bend, or straight
 * across), cut into triangles. Null if it isn't a simple polygon.
 */
function outline(j: Junction, all: Stations[]): Poly[] | null {
  const pts: number[][] = [], tags: number[] = [];
  // (a point where the last one is: one point, the edge out of it the new one's)
  const push = (q: number[], tag: number) => {
    const l = pts[pts.length - 1];
    if (l && Math.abs(l[0]! - q[0]!) < 0.01 && Math.abs(l[1]! - q[1]!) < 0.01) { tags[tags.length - 1] = tag; return; }
    pts.push(q); tags.push(tag);
  };
  const n = j.arms.length;
  // (each arm's edge on either side, out from its node: as its ribbon has it, so the outline meets the ribbon exactly)
  const sideOf = (i: number, toNext: boolean) => { const a = j.arms[i]!; return (a.end ? -1 : 1) * (toNext ? 1 : -1) * a.rd.h; };
  const edge = (i: number, d: number, toNext: boolean): number[] => {
    const a = j.arms[i]!, rd = a.rd, st = all[rd.idx]!, s = a.end ? rd.L - d : d;
    const [x, z, y] = bandPoint(st, quadAt(st, s), s, sideOf(i, toNext));
    return [x, z, y + H.road];
  };
  /** the ribbon's own edge points between d0 and d1 out from the node (not at either), in that order */
  const along = (i: number, d0: number, d1: number, toNext: boolean) => {
    const a = j.arms[i]!, rd = a.rd, st = all[rd.idx]!, o = sideOf(i, toNext), ds: number[] = [];
    for (let q = 0; q < st.s.length; q++) { const d = a.end ? rd.L - st.s[q]! : st.s[q]!; if (d > Math.min(d0, d1) + 0.05 && d < Math.max(d0, d1) - 0.05) ds.push(d); }
    ds.sort((u, v) => d0 < d1 ? u - v : v - u);
    for (const d of ds) { const s = a.end ? rd.L - d : d, k = quadAt(st, s), [x, z, y] = bandPoint(st, k, s, o); push([x, z, y + H.road], Tag.K); }
  };
  for (let i = 0; i < n; i++) {
    const a = j.arms[i]!, rd = a.rd, st = all[rd.idx]!;
    const s = a.end ? rd.L - a.t : a.t;
    // (the station at the cut: there is one, the ribbon starts there)
    let k = -1;
    for (let q = 0; q < st.s.length; q++) if (Math.abs(st.s[q]! - s) < 0.06) { k = q; break; }
    if (k < 0) return null;
    const P = (o: number) => [st.x[k]! + st.cx[k]! * o / st.q[k]!, st.z[k]! + st.cz[k]! * o / st.q[k]!, st.y[k]! + H.road];
    // (the side towards the arm before, then towards the next: for an arm running out from the node that's left then right)
    const [m, p] = a.end ? [P(rd.h), P(-rd.h)] : [P(-rd.h), P(rd.h)];
    // (from the corner before along this arm's edge out to its cut)
    const prev = j.corners.find(c => c.i === (i + n - 1) % n);
    if (prev && n > 1) along(i, prev.sb, a.t, false);
    push(m, Tag.X);
    push(p, Tag.K);
    const c = j.corners.find(c => c.i === i);
    if (c && n > 1) {
      along(i, a.t, c.sa, true);
      // (the curve moved to start and end on the ribbons' edges as they are, not the straight lines it was worked out on)
      const b = (i + 1) % n, A = edge(i, c.sa, true), B = edge(b, c.sb, false), N = c.pts.length;
      const f0 = c.pts[0]!, f1 = c.pts[N - 1]!;
      c.pts.forEach((q, u) => {
        const f = N > 1 ? u / (N - 1) : 0;
        push([q[0] + (A[0]! - f0[0]) * (1 - f) + (B[0]! - f1[0]) * f, q[1] + (A[1]! - f0[1]) * (1 - f) + (B[1]! - f1[1]) * f, q[2] + H.road], Tag.K);
      });
    }
  }
  while (pts.length > 1 && Math.abs(pts[0]![0]! - pts[pts.length - 1]![0]!) < 0.01 && Math.abs(pts[0]![1]! - pts[pts.length - 1]![1]!) < 0.01) { pts.pop(); tags.pop(); }
  // (anticlockwise, and simple)
  const N = pts.length;
  if (N < 3) return null;
  let ar = 0;
  for (let i = 0, k = N - 1; i < N; k = i++) ar += pts[k]![0]! * pts[i]![1]! - pts[i]![0]! * pts[k]![1]!;
  if (ar <= 0.5) return null;
  for (let i = 0; i < N; i++) {
    const a = pts[i]!, b = pts[(i + 1) % N]!;
    for (let k = i + 2; k < N; k++) {
      if (i === 0 && k === N - 1) continue;
      const c = pts[k]!, d = pts[(k + 1) % N]!;
      if (crosses(a, b, c, d)) return null;
    }
  }
  // (a cluster's short pieces between its nodes must be within it)
  for (const rd of j.inner) for (const q of rd.pts) if (!inPoly(pts, q[0], q[1])) return null;
  const tri = THREE.ShapeUtils.triangulateShape(pts.map(p => new _v2(p[0], p[1])), []);
  const out: Poly[] = [];
  for (const [a, b, c] of tri) {
    const corner = (q: number) => { const p = pts[q]!; return [p[0]!, p[1]!, p[2]!, p[2]!, 0, 0]; };
    const tag = (u: number, v: number) => (v === (u + 1) % N ? tags[u]! : u === (v + 1) % N ? tags[v]! : Tag.X);
    const p = poly([corner(a!), corner(b!), corner(c!)], [tag(a!, b!), tag(b!, c!), tag(c!, a!)]);
    if (p) out.push(p);
  }
  return out;
}

function inPoly(pts: number[][], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, k = pts.length - 1; i < pts.length; k = i++) {
    const a = pts[i]!, b = pts[k]!;
    if ((a[1]! > z) !== (b[1]! > z) && x < (b[0]! - a[0]!) * (z - a[1]!) / (b[1]! - a[1]!) + a[0]!) c = !c;
  }
  return c;
}

function crosses(a: number[], b: number[], c: number[], d: number[]): boolean {
  const o = (p: number[], q: number[], r: number[]) => (q[0]! - p[0]!) * (r[1]! - p[1]!) - (q[1]! - p[1]!) * (r[0]! - p[0]!);
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
}

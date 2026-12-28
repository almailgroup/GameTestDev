/**
 * The asphalt of a tile: each piece's ribbon (quad by quad, mitred at its bends, its ends cut back to
 * its junctions), the junctions' own surfaces (each arm's stub from the node out to where its ribbon
 * starts, and the kerb-radius corners between the arms), dead ends' turning circles. Every one is a
 * convex polygon; they're laid most important first, and each is cut against everything laid before it
 * at its height, so no two overlap anywhere (a junction's pieces, a slip road merging, a sloppy map).
 */
import { TILE } from "../geo";
import { PAD } from "./beside";
import { Grid } from "./grid";
import { junctionShape } from "./junctions";
import { bendBy, halfAt, type Junction, type Layout, type Rd, Seg, yAt } from "./layout";
import { area, boxOf, type Box, clipHalf, convexParts, intersect, overlaps, type Poly, poly, S, sampleAt, subtract, Tag, yRange } from "./poly";
import type { Finish } from "./meshes";
import { ageOf, H, streetHash } from "./style";
import { weld } from "./weld";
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
  /** how it looks (meshes.ts Finish) */
  finish?: Finish;
}

export interface Frag { p: Poly; item: number; box: Box; y0: number; y1: number; whole: boolean; /** what's cut against it is tagged so (C if nothing's said) */ cut?: number }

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

const service = (rd: Rd) => rd.r.cls === "service";
/** how far before a junction cars brake, m */
const BRAKES = 24;

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

export function stations(rd: Rd, brakes = false): Stations {
  const { pts, len, L } = rd, n = pts.length;
  const st: Stations = { s: [], x: [], z: [], cx: [], cz: [], q: [], y: [], item: [] };
  const segN = (k: number): [number, number] => {
    const a = pts[k]!, b = pts[k + 1]!, l = len[k + 1]! - len[k]! || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  };
  const push = (s: number, x: number, z: number, cx: number, cz: number, nk: [number, number]) => {
    const q = Math.max(0.5, cx * nk[0] + cz * nk[1]) * rd.h / halfAt(rd, s);
    st.s.push(s); st.x.push(x); st.z.push(z); st.cx.push(cx); st.cz.push(cz); st.q.push(q); st.y.push(yAt(rd, s));
  };
  const [e0, e1] = rd.ends;
  const brk: number[] = [];
  if (e0.kind === "junction" && e0.t > 0.05 && e0.t < L - 0.05) brk.push(e0.t);
  if (e1.kind === "junction" && e1.t > 0.05 && e1.t < L - 0.05) brk.push(L - e1.t);
  // (and where it's drawn in to a narrower piece's width, so its edges run in along a curve)
  for (const [e, sg] of [[e0, 1], [e1, -1]] as const) if (e.taper) for (const f of rd.h - e.half > 0.5 ? [0.25, 0.5, 0.75, 1] : [1]) {
    const s = sg > 0 ? e.taper * f : L - e.taper * f;
    if (bendBy(rd, s) === null && Math.abs(s - e0.t) > 0.3 && Math.abs(s - L + e1.t) > 0.3) brk.push(s);
  }
  // (and where cars begin to brake for a junction: the asphalt's more worn from there on)
  if (brakes && !service(rd)) for (const [e, sg] of [[e0, 1], [e1, -1]] as const) if (e.kind === "junction" && L > e0.t + e1.t + BRAKES * 1.5) {
    const s = sg > 0 ? e.t + BRAKES : L - e.t - BRAKES;
    if (bendBy(rd, s) === null && brk.every(b => Math.abs(b - s) > 0.3)) brk.push(s);
  }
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

/** how far off, at most, a road's edges seen from afar may be from where they are close by, m (and its height) */
const AFAR = 0.2, AFAR_Y = 0.05;
/** a piece's cross-sections as seen from afar: those its shape needs (all of them by the tile's edge, where the next tile's meet them, in junctions, whose outline is the same near by, on bridges and in underpasses) */
function fewer(st: Stations, rd: Rd): Stations {
  const n = st.s.length, on: number[] = [0], P = (i: number, o: number): [number, number] => [st.x[i]! + st.cx[i]! * o / st.q[i]!, st.z[i]! + st.cz[i]! * o / st.q[i]!];
  const must = (i: number) => i === n - 1 || st.x[i]! < 15 || st.z[i]! < 15 || st.x[i]! > TILE - 15 || st.z[i]! > TILE - 15 || st.s[i]! < rd.ends[0].t + 0.06 || st.s[i]! > rd.L - rd.ends[1].t - 0.06
    || rd.seg[segAt(rd, st.s[i]! - 0.02)] !== Seg.Ground || rd.seg[segAt(rd, st.s[i]! + 0.02)] !== Seg.Ground;
  /** can what's between two of them be left out? */
  const straight = (a: number, b: number) => [-rd.h, rd.h].every(o => {
    const A = P(a, o), B = P(b, o), dx = B[0] - A[0], dz = B[1] - A[1], l = Math.hypot(dx, dz) || 1;
    for (let k = a + 1; k < b; k++) { const C = P(k, o); if (Math.abs((C[0] - A[0]) * dz - (C[1] - A[1]) * dx) > AFAR * l || Math.abs(st.y[a]! + (st.y[b]! - st.y[a]!) * (st.s[k]! - st.s[a]!) / (st.s[b]! - st.s[a]! || 1) - st.y[k]!) > AFAR_Y) return false; }
    return true;
  });
  for (let i = 1; i < n; i++) if (must(i) || !straight(on[on.length - 1]!, i + 1)) on.push(i);
  if (on.length === n) return st;
  const pick = (v: number[]) => on.map(i => v[i]!);
  return { s: pick(st.s), x: pick(st.x), z: pick(st.z), cx: pick(st.cx), cz: pick(st.cz), q: pick(st.q), y: pick(st.y), item: on.slice(1).map(() => -1) };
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

/** a street's last quad where it just ends, at s0 (its other end s1): its two corners there rounded */
function roundEnd(st: Stations, i: number, s0: number, s1: number, h: number, sOff: number, tags: [number, number, number]): Poly | null {
  const r = Math.min(h * 0.7, Math.abs(s1 - s0) * 0.9, 3), d = Math.sign(s1 - s0), k = 6, pts: [number, number][] = [[s1, -h], [s1, h]], tag: number[] = [tags[1], tags[2]];
  for (const side of [1, -1]) for (let q = 0; q <= k; q++) {
    const a = (side > 0 ? q : k - q) / k * Math.PI / 2;
    pts.push([s0 + d * r * (1 - Math.sin(a)), side * (h - r * (1 - Math.cos(a)))]);
    tag.push(side < 0 && q === k ? tags[0] : Tag.K);
  }
  return poly(pts.map(([s, o]) => { const [x, z, y] = bandPoint(st, i, s, o); return [x, z, y + H.road, y, s + sOff, o + h]; }), tag);
}

/** cut to the tile, and `pad` round it: what's worked out near its edges needs to know what's just past them (`trimmed` cuts that off at the end) */
export function clipTile(p: Poly | null, pad = PAD): Poly | null {
  if (!p) return null;
  let q: Poly | null = p;
  q = clipHalf(q, 1, 0, pad, Tag.E); if (!q) return null;
  q = clipHalf(q, -1, 0, TILE + pad, Tag.E); if (!q) return null;
  q = clipHalf(q, 0, 1, pad, Tag.E); if (!q) return null;
  return clipHalf(q, 0, -1, TILE + pad, Tag.E);
}

/** what's laid, cut to the tile itself */
export function trimmed(set: FragSet): FragSet {
  const out = new FragSet();
  for (const f of set.frags) {
    const b = f.box;
    if (b.x0 >= 0 && b.z0 >= 0 && b.x1 <= TILE && b.z1 <= TILE) { out.add(f); continue; }
    const p = clipTile(f.p, 0);
    if (p) { const [y0, y1] = yRange(p); out.add({ ...f, p, box: boxOf(p), y0, y1, whole: false }); }
  }
  return out;
}

/** two roads less than this apart in height can't both have the ground they share, m: nothing drives under the upper one */
export const HEADROOM = 4.1;

/** do two pieces come within `tol` of each other's height anywhere they overlap (their own heights only say how near they might)? */
function meets(p: Poly, q: Poly, tol: number): boolean {
  const o = intersect(p, q);
  if (!o) return false;
  let sign = 0;
  for (let i = 0; i < o.v.length; i += S) {
    const d = sampleAt(p, o.v[i]!, o.v[i + 1]!, 2) - sampleAt(q, o.v[i]!, o.v[i + 1]!, 2);
    if (Math.abs(d) < tol || d * sign < 0) return true;
    sign = d;
  }
  return false;
}

/** lay the items in order, each cut against what's there (its own set's, and `against`'s) within `tol` of its height */
export function resolve(items: Item[], set: FragSet, against: FragSet[], tol: number, unseen?: (p: Poly, box: Box) => boolean): number[][] {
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
        // (a long ramp's far end may be as high as what its near end is well clear of)
        if (Math.max(y1 - g.y0, g.y1 - y0) > tol && !pieces.some(p => meets(p, g.p, tol))) continue;
        whole = false;
        const next: Poly[] = pieces.slice(0, hit);
        for (let k = hit; k < pieces.length; k++) {
          const p = pieces[k]!;
          if (k === hit || overlaps(p, g.p)) { const r = subtract(p, g.p, g.cut); for (const q of r) next.push(q); } else next.push(p);
        }
        pieces = next;
        if (!pieces.length) break;
      }
      if (!pieces.length) break;
    }
    for (const p of pieces) {
      const [a, b] = whole ? [y0, y1] : yRange(p), at = whole ? box : boxOf(p);
      // (a cut's hair, a millimetre or two wide: nobody would see it, or miss it)
      if (!whole && (area(p) < 0.001 * Math.max(at.x1 - at.x0, at.z1 - at.z0) || unseen?.(p, at))) continue;
      byItem[id]!.push(set.frags.length);
      set.add({ p, item: id, box: at, y0: a, y1: b, whole });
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
export function buildSurface(lay: Layout, lod: 0 | 1 = 0, mobile = false): Surface {
  const items: Item[] = [];
  const within = new Set(lay.junctions.flatMap(j => j.inner)), all: Stations[] = lay.rds.map(rd => lod && !within.has(rd) ? fewer(stations(rd), rd) : stations(rd, !lod));
  // (a wild place's service roads are packed sand: the Jahra reserve's round)
  const sandy = (rd: Rd) => { const p = rd.pts[rd.pts.length >> 1]!; return svc(rd) && sandTrack(p[0] + lay.ox, p[1] + lay.oz); };
  const asph = (rd: Rd) => svc(rd) ? sandy(rd) ? "#a5977b" : "#4d4c4b" : rd.r.cls.endsWith("_link") || rd.r.cls === "living_street" ? "#4a4a4c" : "#47474a";
  // (the service roads, drives and car parks' aisles, are laid last of all, junctions and all: cut
  // away wherever a street is, so one comes in at a street's edge, its end under the street)
  const svc = (rd: Rd) => rd.r.cls === "service";
  const jCol = (j: Junction) => j.arms.length && j.arms.every(a => sandy(a.rd)) ? "#a5977b" : "#47474a";
  const jPrio = (j: Junction) => j.arms.every(a => svc(a.rd)) && j.inner.every(svc) ? 190 : j.rank;
  // how each road's asphalt looks: its age, its own patches, how worn it is where cars wait to come out
  const looks = new Map<Rd, Finish>();
  const look = (rd: Rd): Finish => {
    let f = looks.get(rd);
    if (f) return f;
    const ends = junctionOf.get(rd), worn = ([0, 1] as const).map(e => {
      const j = ends?.[e];
      if (!j || (rd.r.oneWay && e === 0)) return 0;
      return j.node.signals ? 1 : j.arms.some(a => a.rd !== rd && a.rd.st.rank < rd.st.rank - 0.4) ? 0.7 : 0.2;
    });
    const { L, anchor } = rd, t0 = rd.ends[0].t, t1 = L - rd.ends[1].t;
    f = { look: ageOf(rd.r, rd.inTown), along: Math.floor(streetHash(rd.r) * 400) * 10, ...(worn[0]! + worn[1]! > 0 ? { wear: (s: number) => Math.max(worn[0]! * (1 - Math.abs(s - anchor - t0) / BRAKES), worn[1]! * (1 - Math.abs(t1 - s + anchor) / BRAKES), 0) } : {}) };
    looks.set(rd, f);
    return f;
  };
  const jLook = (j: Junction): Finish => ({ look: ageOf(...(a => [a.rd.r, a.rd.inTown] as const)(j.arms.reduce((m, a) => a.rd.st.rank < m.rd.st.rank ? a : m, j.arms[0]!))) });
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
    const tris = junctionShape(j, all, lod ? 1 : mobile ? 2 : 0);
    if (!tris) continue;
    outlined.add(j);
    const seg = j.deck ? Seg.Deck : Seg.Ground, f = jLook(j);
    for (const p0 of tris) { const p = clipTile(p0); if (p) items.push({ poly: p, prio: jPrio(j), rd: null, junction: j, seg, w: 0, colour: jCol(j), finish: f }); }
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
      const blunt = (e: typeof e0) => e.kind === "dead" && !e.circle && (rd.urban || svc(rd)) && sb - sa > 0.5;
      const p = clipTile(i === 0 && blunt(e0) ? roundEnd(st, i, sa, sb, h, rd.anchor, [Tag.L, tagB, Tag.R]) : i + 2 === n && blunt(e1) ? roundEnd(st, i, sb, sa, h, rd.anchor, [Tag.L, tagA, Tag.R]) : bandQuad(st, i, sa, sb, -h, h, rd.anchor, H.road, [Tag.L, tagB, Tag.R, tagA]));
      if (!p) continue;
      const junction = stub0 ? j0 : stub1 ? j1 : null;
      st.item[i] = items.length;
      items.push({ poly: p, prio: junction ? jPrio(junction) : (svc(rd) ? 200 : 100) + rd.st.rank, rd, junction, seg, w: junction ? 0 : rd.r.width, colour: asph(rd), finish: junction ? jLook(junction) : look(rd) });
    }
    // a dead end's turning circle
    for (const end of [0, 1] as const) {
      const e = rd.ends[end];
      if (e.kind !== "dead" || !e.circle) continue;
      const c = end ? rd.pts[rd.pts.length - 1]! : rd.pts[0]!, y = end ? rd.ys[rd.ys.length - 1]! : rd.ys[0]!, k = lod ? 20 : Math.max(20, Math.ceil(Math.PI * 2 / Math.sqrt(8 * (mobile ? 0.07 : 0.04) / e.circle))), corners: number[][] = [], tags: number[] = [];
      for (let q = 0; q < k; q++) { const a = q / k * Math.PI * 2; corners.push([c[0] + Math.cos(a) * e.circle, c[1] + Math.sin(a) * e.circle, y + H.road, y + H.road, 0, 0]); tags.push(Tag.K); }
      const p = clipTile(poly(corners, tags));
      if (p) items.push({ poly: p, prio: (svc(rd) ? 200 : 0) + rd.st.rank, rd, junction: null, seg: Seg.Ground, w: 0, colour: asph(rd), finish: { look: ageOf(rd.r, rd.inTown) } });
    }
  }
  // (the corners of the junctions laid piece by piece: a fan from the node)
  for (const j of lay.junctions) {
    if (outlined.has(j)) continue;
    const seg = j.deck ? Seg.Deck : Seg.Ground;
    for (const c of j.corners) for (let q = 0; q + 1 < c.pts.length; q++) {
      const a = c.pts[q]!, b = c.pts[q + 1]!;
      const p = clipTile(poly([[j.x, j.z, j.y + H.road, j.y + H.road, 0, 0], [a[0], a[1], a[2] + H.road, a[2] + H.road, 0, 0], [b[0], b[1], b[2] + H.road, b[2] + H.road, 0, 0]], [Tag.X, Tag.K, Tag.X]));
      if (p) items.push({ poly: p, prio: jPrio(j) + 0.01, rd: null, junction: j, seg, w: 0, colour: jCol(j), finish: jLook(j) });
    }
  }
  if (!lod) mouths(lay, items, mobile, asph);
  const set = new FragSet();
  // (far off, as they are: where two overlap it's asphalt on asphalt, too far to see)
  const byItem = lod ? place(items, set) : resolve(items, set, [], HEADROOM);
  const surf = { items, byItem, set, stations: all };
  if (!lod) weld(surf);
  return surf;
}

/** how wide the curve is where a drive comes out into a street, m; and how far in under the street its asphalt goes */
const FLARE = 3, IN = 0.35;
/** the corners of the drives' and car parks' ways out into the streets, rounded: a street isn't cut into at a service road (layout.ts), whose straight end only goes in under its edge */
function mouths(lay: Layout, items: Item[], mobile: boolean, colour: (rd: Rd) => string): void {
  const grid = new Grid(16), segs: { rd: Rd; k: number }[] = [], buf: number[] = [];
  for (const rd of lay.rds) if (!service(rd) && !rd.st.fast) for (let k = 0; k + 1 < rd.pts.length; k++) {
    const [ax, az] = rd.pts[k]!, [bx, bz] = rd.pts[k + 1]!;
    grid.add(segs.length, { x0: Math.min(ax, bx), z0: Math.min(az, bz), x1: Math.max(ax, bx), z1: Math.max(az, bz) });
    segs.push({ rd, k });
  }
  if (!segs.length) return;
  const corners: { rd: Rd; x: number; z: number; y: number }[] = [];
  for (const rd of lay.rds) if (service(rd)) for (const end of [0, 1] as const) {
    const n = rd.pts.length, P = rd.pts[end ? n - 1 : 0]!, Q = rd.pts[end ? n - 2 : 1]!, l = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
    if (rd.seg[end ? n - 2 : 0] !== Seg.Ground || l < 0.5) continue;
    let on: { rd: Rd; k: number } | null = null, near = 0.4;
    for (const id of grid.query({ x0: P[0] - 1, z0: P[1] - 1, x1: P[0] + 1, z1: P[1] + 1 }, buf)) {
      const g = segs[id]!, [ax, az] = g.rd.pts[g.k]!, [bx, bz] = g.rd.pts[g.k + 1]!, dx = bx - ax, dz = bz - az, f = Math.max(0, Math.min(1, ((P[0] - ax) * dx + (P[1] - az) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(ax + dx * f - P[0], az + dz * f - P[1]);
      if (d < near) { near = d; on = g; }
    }
    if (!on || on.rd.seg[on.k] !== Seg.Ground) continue;
    const A = on.rd.pts[on.k]!, B = on.rd.pts[on.k + 1]!, sl = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, H0 = halfAt(on.rd, on.rd.len[on.k]!);
    const dx = (Q[0] - P[0]) / l, dz = (Q[1] - P[1]) / l;
    // (along the street, and square to it on the drive's side)
    const tx = (B[0] - A[0]) / sl, tz = (B[1] - A[1]) / sl, into = dx * -tz + dz * tx, nx = into > 0 ? -tz : tz, nz = into > 0 ? tx : -tx;
    const sin = Math.abs(into);
    if (sin < 0.35) continue;
    // (how the street falls along there)
    const slope = (on.rd.ys[on.k + 1]! - on.rd.ys[on.k]!) / sl;
    for (const way of [1, -1]) {
      // the drive's edge on this side: from the node, its own half width over towards `way` along the street
      const ux = tx * way, uz = tz * way, cos = ux * dx + uz * dz, edge = rd.h / sin;
      // (where the two edges cross; how far the curve starts from there along each, drawn in where they meet sharply or the drive's short)
      const along = H0 / sin, C: [number, number] = [P[0] + ux * edge + dx * along, P[1] + uz * edge + dz * along], phi = Math.acos(Math.max(-1, Math.min(1, cos)));
      const t = Math.min(FLARE / Math.tan(phi / 2), 5, l - along - 0.3), r = t * Math.tan(phi / 2);
      if (t < 0.6) continue;
      // the curve's middle: off both edges by r
      const m = Math.hypot(ux + dx, uz + dz), far = Math.hypot(t, r), ox = C[0] + (ux + dx) / m * far, oz = C[1] + (uz + dz) / m * far;
      const a0 = Math.atan2(C[1] + uz * t - oz, C[0] + ux * t - ox), a1 = Math.atan2(C[1] + dz * t - oz, C[0] + dx * t - ox);
      let da = a1 - a0;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      const k = mobile ? 3 : 5, s0 = along + edge * cos;
      // (as high as the street along its edge, and as the drive again by the curve's end)
      const high = (x: number, z: number): number => {
        const vx = x - C[0], vz = z - C[1], b = Math.max(0, (vx * nx + vz * nz) / sin), street = on!.rd.ys[on!.k]! + ((x - dx * b - A[0]) * tx + (z - dz * b - A[1]) * tz) * slope, d0 = Math.max(0, s0), s = d0 + b;
        return yAt(rd, end ? rd.L - s : s) + (street - yAt(rd, end ? rd.L - d0 : d0)) * Math.max(0, 1 - b / t) + H.road;
      };
      // (another drive's corner over this one, and not as high: a step)
      const y0 = high(C[0], C[1]);
      if (corners.some(o => o.rd !== rd && Math.hypot(o.x - C[0], o.z - C[1]) < 6 && Math.abs(o.y - y0) > 0.035)) continue;
      corners.push({ rd, x: C[0], z: C[1], y: y0 });
      const pt = (x: number, z: number): number[] => { const y = high(x, z); return [x, z, y, y, 0, 0]; };
      const arc = Array.from({ length: k + 1 }, (_, q) => { const a = a0 + da * q / k; return [ox + Math.cos(a) * r, oz + Math.sin(a) * r] as const; });
      const put = (pts: number[][], tags: number[]) => { const p = clipTile(poly(pts, tags)); if (p) items.push({ poly: p, prio: 198, rd, junction: null, seg: Seg.Ground, w: 0, colour: colour(rd), finish: { look: ageOf(rd.r, rd.inTown) } }); };
      for (let q = 0; q < k; q++) put([pt(C[0], C[1]), pt(arc[q]![0], arc[q]![1]), pt(arc[q + 1]![0], arc[q + 1]![1])], [Tag.X, Tag.K, Tag.X]);
      const e = arc[0]!;
      put([pt(C[0], C[1]), pt(C[0] - nx * IN, C[1] - nz * IN), pt(e[0] - nx * IN, e[1] - nz * IN), pt(e[0], e[1])], [Tag.X, Tag.X, Tag.X, Tag.X]);
    }
  }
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

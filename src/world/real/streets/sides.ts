/**
 * What lies along the asphalt's edges, worked out from the asphalt as it was finally laid: wherever an
 * edge of it has no road on its other side, that's a kerb (in town: raised, painted yellow and black,
 * a paved pavement behind it), a shoulder of sand or gravel (out of town and on motorways), a bridge's
 * parapet, or an underpass's wall. The edges are joined into lines (a junction's corner runs on into
 * the next road's edge), so a pavement follows the kerb round the corner and stops where a side street
 * comes in. Then the medians between carriageways, and the roundabouts' islands.
 */
import * as THREE from "three";
import { TILE } from "../geo";
import { onFailaka } from "../wildLand";
import { type Fine, len2, mitres, roundOff, thinned, type V } from "./curves";
import { kerbLine } from "./kerbline";
import type { Junction, Layout, Rd } from "./layout";
import { Seg } from "./layout";
import { area, type Box, boxOf, inside, lines, type Poly, poly, S, segmentInside, Tag, yRange } from "./poly";
import { C, H, hash, KERB_W } from "./style";
import { clipTile, type FragSet, type Item, resolve, type Surface } from "./surface";

export type EdgeKind = "kerb" | "verge" | "parapet" | "wall";

export interface Chain {
  kind: EdgeKind;
  /** points x, z, y (the road surface's own height, ys) */
  pts: [number, number, number][];
  /** each point's outward direction (mitred: a metre out along the edge's normal), and whether it closes on itself */
  nrm: [number, number][];
  closed: boolean;
  /** how high its kerb and its pavement stand at each point, of their height: 1, but down to 0 where they simply stop */
  lift: number[];
  /** what it's the edge of: its side's width, whether its kerb is painted, the road */
  side: number;
  paved: boolean;
  paintedKerb: boolean;
  rd: Rd | null;
}

/** how near the asphalt's edge a kerb's line keeps (and on a phone), and its pavement's (whose inner edge is under the kerb), m */
const THIN = [0.02, 0.045] as const, THIN_PAVING = 0.12;
/** how far a pavement's inner edge goes in under its kerb (2 cm higher), m */
const UNDER = 0.1;

/** a kerbed street's pavement is paved up to this rank (every town street, residential and living streets too: the ground behind is paved, cover.ts); a service road has none */
const PAVED_RANK = 7.5;

/** (Failaka's streets: nobody has painted a kerb there since 1990) */
const fresh = (rd: Rd): boolean => { const p = rd.r.pts[0]; return !p || !onFailaka(p[0], p[1]); };
/** how wide a gap in a kerb's line is still closed, m */
const GAP = 1.1;

interface Src { kind: EdgeKind; side: number; paved: boolean; paintedKerb: boolean; rd: Rd | null }

function srcOf(it: Item): Src {
  if (it.rd && !it.junction) {
    const rd = it.rd;
    const kind: EdgeKind = it.seg === Seg.Deck ? "parapet" : it.seg === Seg.Cut ? "wall" : rd.urban ? "kerb" : "verge";
    return { kind, side: rd.r.roundabout ? 1.5 : rd.st.side, paved: rd.st.rank <= PAVED_RANK, paintedKerb: (rd.st.rank <= 4.5 || hash(rd.r.way) < 0.3) && fresh(rd), rd };
  }
  const j = it.junction!;
  const urban = j.arms.some(a => a.rd.urban), fast = j.arms.every(a => a.rd.st.fast);
  const cut = j.arms.some(a => a.rd.seg[a.end ? a.rd.seg.length - 1 : 0] === Seg.Cut);
  const kind: EdgeKind = j.deck ? "parapet" : cut ? "wall" : urban && !fast ? "kerb" : "verge";
  const best = j.arms.reduce((m, a) => (a.rd.urban ? a.rd.st.rank : 99) < (m.rd.urban ? m.rd.st.rank : 99) ? a : m, j.arms[0]!);
  return { kind, side: best.rd.st.side, paved: best.rd.st.rank <= PAVED_RANK, paintedKerb: (j.rank <= 4.5 || hash(best.rd.r.way) < 0.3) && fresh(best.rd), rd: best.rd };
}

/** the asphalt's open edges, joined into lines */
export function chains(surf: Surface, structuresOnly = false, mobile = false): Chain[] {
  const set = surf.set, buf: number[] = [];
  interface E { ax: number; az: number; ay: number; bx: number; bz: number; by: number; nx: number; nz: number; src: Src; used: boolean }
  const edges: E[] = [], fills: { p: Poly; rd: Rd | null }[] = [], spot: number[] = [];
  /** is there asphalt at a place, about as high? */
  const taken = (x: number, z: number, y: number) => set.near({ x0: x, x1: x, z0: z, z1: z }, spot).some(j => { const g = set.frags[j]!; return Math.abs(g.y0 - H.road - y) < 1.5 && inside(g.p, x, z); });
  for (const f of set.frags) {
    const it = surf.items[f.item]!;
    // (far off, only the edges that have something built on them: parapets, walls)
    if (structuresOnly && it.seg !== Seg.Deck && it.seg !== Seg.Cut && !(it.junction?.deck)) continue;
    const src = srcOf(it), v = f.p.v, n = v.length / S;
    for (let i = 0; i < n; i++) {
      const tag = f.p.t[i]!;
      if (tag !== Tag.L && tag !== Tag.R && tag !== Tag.K) continue;
      const j = (i + 1) % n, ax = v[i * S]!, az = v[i * S + 1]!, bx = v[j * S]!, bz = v[j * S + 1]!;
      const dx = bx - ax, dz = bz - az, l = len2(dx, dz);
      if (l < 0.01) continue;
      const nx = dz / l, nz = -dx / l, ay = v[i * S + 2]! - H.road, by = v[j * S + 2]! - H.road;
      // (on the tile's very edge: the next tile's)
      if ((Math.abs(ax) < 1e-6 && Math.abs(bx) < 1e-6) || (Math.abs(ax - TILE) < 1e-6 && Math.abs(bx - TILE) < 1e-6) || (Math.abs(az) < 1e-6 && Math.abs(bz) < 1e-6) || (Math.abs(az - TILE) < 1e-6 && Math.abs(bz - TILE) < 1e-6)) continue;
      // what's just outside it: where it's road, there's no edge
      const px = ax + nx * 0.06, pz = az + nz * 0.06, qx = bx + nx * 0.06, qz = bz + nz * 0.06;
      let keep: [number, number][] = [[0, 1]];
      const box = { x0: Math.min(px, qx) - 0.01, z0: Math.min(pz, qz) - 0.01, x1: Math.max(px, qx) + 0.01, z1: Math.max(pz, qz) + 0.01 };
      const ylo = Math.min(ay, by), yhi = Math.max(ay, by);
      for (const g of set.near(box, buf)) {
        const o = set.frags[g]!;
        if (o.box.x0 > box.x1 || o.box.x1 < box.x0 || o.box.z0 > box.z1 || o.box.z1 < box.z0) continue;
        if (o.y0 - H.road > yhi + 1.2 || o.y1 - H.road < ylo - 1.2) continue;
        const r = segmentInside(o.p, px, pz, qx, qz, 0.004);
        if (!r) continue;
        const next: [number, number][] = [];
        for (const [a, b] of keep) {
          if (r[1] <= a || r[0] >= b) { next.push([a, b]); continue; }
          if (r[0] > a) next.push([a, r[0]]);
          if (r[1] < b) next.push([r[1], b]);
        }
        keep = next;
        if (!keep.length) break;
      }
      // (a slit between two roads, too narrow for an edge of its own: closed)
      if (!structuresOnly && src.kind === "kerb") slits(keep, (a, b) => {
        const at = (t: number, o: number): [number, number, number] => [ax + dx * t + nx * o, az + dz * t + nz * o, ay + (by - ay) * t];
        if ((b - a) * l > 0.05 && [0.1, 0.5, 0.9].some(f => { const [x, z, y] = at(a + (b - a) * f, 0.006); return !taken(x, z, y); })) { const p = poly([at(a, -LAP), at(b, -LAP), at(b, 0.05 + LAP), at(a, 0.05 + LAP)].map(([x, z, y]) => [x, z, y + H.road, y + H.road, 0, 0]), [Tag.X, Tag.X, Tag.X, Tag.X]); if (p) fills.push({ p, rd: src.rd }); }
      });
      for (const [a, b] of keep) {
        if ((b - a) * l < 0.05) continue;
        edges.push({ ax: ax + dx * a, az: az + dz * a, ay: ay + (by - ay) * a, bx: ax + dx * b, bz: az + dz * b, by: ay + (by - ay) * b, nx, nz, src, used: false });
      }
    }
  }
  // join them end to start: the nearest start to an end, within the hand's breadth that a stretch too short to keep leaves
  const CELL = 0.4, key = (i: number, k: number) => (i + 10000) * 40000 + k + 10000;
  const starts = new Map<number, number[]>();
  edges.forEach((e, i) => { const k = key(Math.floor(e.ax / CELL), Math.floor(e.az / CELL)); (starts.get(k) ?? starts.set(k, []).get(k)!).push(i); });
  const nextOf = (e: E, first = -1): number => {
    const i0 = Math.floor(e.bx / CELL - 0.5), k0 = Math.floor(e.bz / CELL - 0.5);
    let best = -1, d = CELL / 2;
    for (let q = 0; q < 4; q++) for (const i of starts.get(key(i0 + (q & 1), k0 + (q >> 1))) ?? []) {
      const f = edges[i]!, l = len2(f.ax - e.bx, f.az - e.bz);
      if (l < d && f !== e && (!f.used || i === first) && f.src.kind === e.src.kind) { d = l; best = i; }
    }
    return best;
  };
  const hasPrev = new Uint8Array(edges.length);
  const loose: E[] = [], first = new Int32Array(edges.length);
  edges.forEach((e, i) => { const n = first[i] = nextOf(e); if (n >= 0) hasPrev[n] = 1; else if (e.src.kind === "kerb") loose.push(e); });
  // (an outline a wider gap breaks, where two pieces of asphalt cross: joined over it too, but to no stray scrap)
  const over = new Map<E, number>();
  if (!structuresOnly) for (const e of loose) {
    if (e.bx < 0.3 || e.bz < 0.3 || e.bx > TILE - 0.3 || e.bz > TILE - 0.3) continue;
    const i0 = Math.floor(e.bx / CELL), k0 = Math.floor(e.bz / CELL);
    let best = -1, d = GAP;
    for (let q = -3; q <= 3; q++) for (let r = -3; r <= 3; r++) for (const i of starts.get(key(i0 + q, k0 + r)) ?? []) {
      const f = edges[i]!, l = len2(f.ax - e.bx, f.az - e.bz);
      if (l < d && f !== e && !hasPrev[i] && (first[i]! >= 0 || len2(f.bx - f.ax, f.bz - f.az) > 1) && f.src.kind === "kerb" && Math.abs(f.ay - e.by) < 0.3) { d = l; best = i; }
    }
    if (best >= 0) { over.set(e, best); hasPrev[best] = 1; }
  }
  const out: Chain[] = [];
  const walk = (i0: number) => {
    const e0 = edges[i0]!;
    const pts: [number, number, number][] = [[e0.ax, e0.az, e0.ay]];
    let i = i0, closed = false;
    while (i >= 0) {
      const e = edges[i]!;
      e.used = true;
      pts.push([e.bx, e.bz, e.by]);
      // (the one found before, unless another line's had it since)
      const f = first[i]!;
      i = f < 0 || f === i0 || !edges[f]!.used ? f : nextOf(e, i0);
      if (i < 0) { const o = over.get(e); if (o !== undefined && (o === i0 || !edges[o]!.used)) i = o; }
      if (i === i0) { closed = true; break; }
      // (over a gap: straight across it)
      if (i >= 0 && len2(edges[i]!.ax - e.bx, edges[i]!.az - e.bz) > 0.03) pts.push([edges[i]!.ax, edges[i]!.az, edges[i]!.ay]);
    }
    if (closed) pts.pop();
    const s = e0.src;
    // (what's left of an edge where two pieces of asphalt meet at a slant: no kerb)
    if (!closed && pts.length < 6) { let l = 0; for (let k = 1; k < pts.length; k++) l += len2(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1]); if (l < 0.4) return; }
    // (points on a straight run, and on an even slope, aren't needed: fewer, longer strips, up to 60 m)
    const thin = () => { const on = thinned(pts, closed, THIN[mobile ? 1 : 0]); if (on.length < pts.length) { const p = on.map(k => pts[k]!); pts.length = 0; pts.push(...p); } };
    thin();
    // the tip where two roads part, a corner the asphalt goes round: the kerb curves round it, the asphalt filled out to meet it
    if (s.kind === "kerb" && !structuresOnly) {
      const more: [number, number, number][][] = [], round = new Set<[number, number, number]>(), here = (p: number[]) => p[0]! > 0.2 && p[1]! > 0.2 && p[0]! < TILE - 0.2 && p[1]! < TILE - 0.2;
      const l = kerbLine(pts, closed, mobile ? 2 : 0, more, taken, here(pts[0]!) && here(pts[pts.length - 1]!), round);
      for (const o of more) fill(o, s.rd, fills);
      if (!l) return;
      pts.length = 0; pts.push(...l); thin();
      const r = roundTips(pts, closed, s.rd, fills, mobile ? 2 : 0, round);
      if (r) { pts.length = 0; pts.push(...r); thin(); }
    }
    const nrm = mitres(pts, closed);
    out.push({ kind: s.kind, pts, nrm, closed, lift: pts.map(() => 1), side: s.side, paved: s.paved, paintedKerb: s.paintedKerb, rd: s.rd });
  };
  edges.forEach((e, i) => { if (!e.used && !hasPrev[i]) walk(i); });
  edges.forEach((e, i) => { if (!e.used) walk(i); });
  if (fills.length) lay(surf, fills);
  if (!structuresOnly) for (const [c, end] of stops(out)) slope(c, end);
  return out;
}

/** what's left between some stretches of 0 … 1 (in any order) */
function slits(keep: [number, number][], each: (a: number, b: number) => void): void {
  let at = 0;
  for (const [a, b] of keep.length > 1 ? keep.slice().sort((p, q) => p[0] - q[0]) : keep) { if (a > at) each(at, a); at = b; }
  if (at < 1) each(at, 1);
}

/** over how far a kerb that stops comes down to the ground, m */
const SLOPE = 0.6;

/** the ends where a kerb simply stops (a side road's mouth, the end of town): not at the tile's edge, where the next has the rest, or where another begins */
function stops(cs: Chain[]): [Chain, 0 | 1][] {
  const open = cs.filter(c => !c.closed && c.kind !== "verge"), ends = open.flatMap(c => [c.pts[0]!, c.pts[c.pts.length - 1]!]);
  const cell = (v: number) => Math.floor(v), key = (i: number, k: number) => (i + 5000) * 20000 + k + 5000, at = new Map<number, number[]>();
  ends.forEach((p, i) => { const k = key(cell(p[0]), cell(p[1])); (at.get(k) ?? at.set(k, []).get(k)!).push(i); });
  const free = (i: number): boolean => {
    const [x, z] = ends[i]!;
    if (x < 0.2 || z < 0.2 || x > TILE - 0.2 || z > TILE - 0.2) return false;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of at.get(key(cell(x) + a, cell(z) + b)) ?? []) if (j !== i && len2(ends[j]![0] - x, ends[j]![1] - z) < 0.9) return false;
    return true;
  };
  const out: [Chain, 0 | 1][] = [];
  open.forEach((c, i) => { if (c.kind === "kerb") for (const e of [0, 1] as const) if (free(i * 2 + e)) out.push([c, e]); });
  return out;
}

/** a kerb's line brought down to the ground at one end */
function slope(c: Chain, end: 0 | 1): void {
  const { pts, nrm, lift } = c, n = pts.length, at = (k: number) => end ? n - 1 - k : k;
  let L = 0;
  for (let k = 1; k < n; k++) L += len2(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1]);
  if (L < SLOPE * 2.5) return;
  lift[at(0)] = 0;
  let d = 0;
  for (let k = 1; k < n; k++) {
    const a = pts[at(k - 1)]!, b = pts[at(k)]!, l = len2(b[0] - a[0], b[1] - a[1]);
    if (d + l > SLOPE + 0.1) {
      const f = (SLOPE - d) / l, u = nrm[at(k - 1)]!, v = nrm[at(k)]!, i = end ? at(k) + 1 : k;
      if (f < 0.02) { lift[at(k - 1)] = 1; return; }
      pts.splice(i, 0, [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
      nrm.splice(i, 0, [u[0] + (v[0] - u[0]) * f, u[1] + (v[1] - u[1]) * f]);
      lift.splice(i, 0, 1);
      return;
    }
    d += l;
    lift[at(k)] = Math.min(1, d / SLOPE);
  }
}

/** a tip's kerb: how tight its curve is, m (wider where the line only bends), and the longest it may be cut back */
const TIP = 0.75, TIP_BACK = 6;
/** what turns less at one point is a curve already */
const BEND = 24 * Math.PI / 180;
/** … unless it's more than this with a straight run either side, m: that's a slight corner, eased round by a wide curve */
const SLIGHT = 11.5 * Math.PI / 180, RUN = 1.9, WIDE = 10;

/** an edge's line with every corner the asphalt goes round curved, the asphalt that fills it out put in `fills` (`round`: points of a curve already); null where there's none */
function roundTips(pts: [number, number, number][], closed: boolean, rd: Rd | null, fills: { p: Poly; rd: Rd | null }[], fine: Fine, round: Set<[number, number, number]>): [number, number, number][] | null {
  // (the asphalt is on the left going along: a turn to the right is round open ground)
  const turn = (k: number): number => {
    const n = pts.length;
    if (!closed && (k <= 0 || k >= n - 1)) return 0;
    const a = pts[(k + n - 1) % n]!, b = pts[k % n]!, c = pts[(k + 1) % n]!, ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1];
    return Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz);
  };
  const slight = (k: number, t: number): boolean => t < -SLIGHT && t >= -BEND && [k + pts.length - 1, k + 1].every(j => { const a = pts[k]!, b = pts[j % pts.length]!; return len2(b[0] - a[0], b[1] - a[1]) > RUN; });
  let any = false;
  for (let k = 0; k < pts.length; k++) if ((Math.abs(turn(k)) > BEND || slight(k, turn(k))) && !round.has(pts[k]!)) { any = true; break; }
  if (!any) return null;
  // (a corner in two halves a hand's breadth apart, a snag where two edges were joined: one corner)
  pts = pts.slice();
  for (let k = 0; k < (closed ? pts.length : pts.length - 1) && pts.length > 3;) {
    const j = (k + 1) % pts.length, a = pts[k]!, b = pts[j]!;
    if (round.has(a) || round.has(b) || len2(b[0] - a[0], b[1] - a[1]) > 0.25 || Math.max(Math.abs(turn(k)), Math.abs(turn(j))) < BEND) { k++; continue; }
    const end = !closed && k === 0 ? a : !closed && j === pts.length - 1 ? b : null;
    const m: [number, number, number] = end ?? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], before = pts[(k + pts.length - 1) % pts.length]!, after = pts[(j + 1) % pts.length]!;
    // (the line moves with it: no gap to the asphalt left beside it)
    if (!end) for (const t of [[before, a, m], [a, b, m], [b, after, m]]) fill(t, rd, fills);
    pts[k] = m;
    pts.splice(j, 1);
    k = Math.max(0, k - 2);
  }
  const n = pts.length;
  const off: V[][] = [], v = pts.map(([x, z, y], k): V => ({ x, z, y, across: !closed && k === n - 1, rd }));
  const r = roundOff(v, fine, (_a, _b, t, k) => round.has(pts[k]!) ? 0 : Math.abs(t) < BEND ? (slight(k, t) ? WIDE : -1) : t > 0 ? 0 : Math.min(-t < 0.7 ? 4 : -t < 1.5 ? 2.5 : TIP, TIP_BACK / Math.tan(Math.min(3, -t) / 2)), off);
  for (const o of off) fill(o.map(q => [q.x, q.z, q.y]), rd, fills);
  // (an open line begins where it began)
  const at = closed ? 0 : r.findIndex(p => p.across) + 1;
  return r.map((_, k) => { const p = r[(k + at) % r.length]!; return [p.x, p.z, p.y]; });
}

/** how far more asphalt goes in under what it meets, m (the kerbs' line is up to four centimetres off the asphalt's: nothing's left open between) */
const LAP = 0.05;
/** the ground inside an outline, as pieces of asphalt */
function fill(o: [number, number, number][], rd: Rd | null, fills: { p: Poly; rd: Rd | null }[]): void {
  let a = 0;
  for (let i = 0, k = o.length - 1; i < o.length; k = i++) a += o[k]![0] * o[i]![1] - o[i]![0] * o[k]![1];
  const m = mitres(o, true), w = a > 0 ? LAP : -LAP;
  o = o.map(([x, z, y], k) => [x + m[k]![0] * w, z + m[k]![1] * w, y]);
  for (const t of o.length === 3 ? [[0, 1, 2]] : THREE.ShapeUtils.triangulateShape(o.map(q => new THREE.Vector2(q[0], q[1])), [])) {
    const p = poly(t.map(k => o[k]!).map(([x, z, y]) => [x, z, y + H.road, y + H.road, 0, 0]), t.map((k, q) => { const d = Math.abs(t[(q + 1) % 3]! - k); return d === 1 || d === o.length - 1 ? Tag.K : Tag.X; }));
    if (p) fills.push({ p, rd });
  }
}

/** more asphalt, laid where there's none yet */
function lay(surf: Surface, fills: { p: Poly; rd: Rd | null }[]): void {
  const items = fills.map(({ p, rd }): Item => ({ poly: p, prio: 300, rd, junction: null, seg: Seg.Ground, w: 0, colour: "#47474a" })), set = new (surf.set.constructor as new () => FragSet)(), base = surf.items.length;
  for (const it of items) { const q = clipTile(it.poly); if (q) it.poly = q; }
  const by = resolve(items, set, [surf.set], 1.5), from = surf.set.frags.length;
  for (const f of set.frags) surf.set.add({ ...f, item: f.item + base });
  surf.items.push(...items);
  surf.byItem.push(...by.map(l => l.map(i => i + from)));
}

/** whether a kerb runs along a piece of asphalt's own edges */
function kerbed(): (it: Item) => boolean {
  const is = new Map<Item, boolean>();
  return it => { let k = is.get(it); if (k === undefined) is.set(it, k = srcOf(it).kind === "kerb"); return k; };
}

/** how far back from a kerb's face the paving behind it stays, m (it goes under the kerb's top, a little higher) */
const BACK = 0.2;
/** the asphalt as what's beside it is cut to it: with a kerb along it, so much wider, and the cut's side never seen */
function widened(surf: Surface, has: (it: Item) => boolean): FragSet {
  const frags = surf.set.frags.map(f => {
    const t = f.p.t;
    let e: number[] | null = null;
    for (let i = 0; i < t.length; i++) if (t[i] === Tag.L || t[i] === Tag.R || t[i] === Tag.K) {
      if (!e) { if (!has(surf.items[f.item]!)) return f; e = lines(f.p).slice(); }
      e[i * 3 + 2]! += BACK;
    }
    return e ? { p: { v: f.p.v, t, e }, item: f.item, box: f.box, y0: f.y0, y1: f.y1, whole: f.whole, cut: Tag.X } : f;
  });
  return Object.create(surf.set, { frags: { value: frags } }) as FragSet;
}

/** whether a piece of what's beside the asphalt is all under its kerb: never seen, it needn't be there */
function underKerb(surf: Surface, has: (it: Item) => boolean): (p: Poly, box: Box) => boolean {
  const M = KERB_W - 0.03, buf: number[] = [];
  return (p, box) => {
    const w = box.x1 - box.x0, d = box.z1 - box.z0, v = p.v;
    if (area(p) > M * (w + d)) return false;
    const near = surf.set.near({ x0: box.x0 - M, z0: box.z0 - M, x1: box.x1 + M, z1: box.z1 + M }, buf);
    for (let i = 0; i < v.length; i += S) if (!near.some(g => { const f = surf.set.frags[g]!; return inside(f.p, v[i]!, v[i + 1]!, -M) && has(surf.items[f.item]!); })) return false;
    return true;
  };
}

export interface SideItem extends Item { raised: boolean }

/** the pavements, verges, medians and islands, laid round the asphalt (none of them over it, or over each other) */
export function sideItems(lay: Layout, surf: Surface, cs: Chain[], lod: 0 | 1): { items: SideItem[]; set: FragSet; byItem: number[][] } {
  const items: SideItem[] = [];
  const band = (c: Chain, o0: number, o1: number, top0: number, top1: number, colour: string, raised: boolean, prio: number, tags: [number, number, number, number]) => {
    const n = c.pts.length, m = c.closed ? n : n - 1;
    const off = (o: number) => c.pts.map((p, k) => [p[0] + c.nrm[k]![0] * o, p[1] + c.nrm[k]![1] * o]);
    const I = off(o0), O = off(o1), y = c.pts.map(p => p[2]), up = (top: number, k: number) => 0.02 + (top - 0.02) * c.lift[k]!;
    // (round the inside of a tight bend the far edge would fold back on itself: draw it in to a point, at one height)
    let drawn = false;
    for (let pass = 0; pass < 6; pass++) {
      let bad = false;
      for (let k = 0; k < m; k++) {
        const j = (k + 1) % n, a = c.pts[k]!, b = c.pts[j]!, oa = O[k]!, ob = O[j]!;
        const dx = b[0] - a[0], dz = b[1] - a[1];
        if ((ob[0] - oa[0]) * dx + (ob[1] - oa[1]) * dz >= 0.05 * (dx * dx + dz * dz)) continue;
        const mx = (oa[0] + ob[0]) / 2, mz = (oa[1] + ob[1]) / 2;
        oa[0] = ob[0] = mx; oa[1] = ob[1] = mz; y[k] = y[j] = (y[k]! + y[j]!) / 2;
        bad = drawn = true;
      }
      if (!bad) break;
    }
    // (those all but in one place by now: in one)
    if (drawn) for (let k = 0, j = 1; k < n; k = j++) {
      while (j < n && len2(O[j]![0]! - O[j - 1]![0]!, O[j]![1]! - O[j - 1]![1]!) < 0.15) j++;
      if (j - k < 2) continue;
      let x = 0, z = 0, h = 0;
      for (let q = k; q < j; q++) { x += O[q]![0]!; z += O[q]![1]!; h += y[q]!; }
      for (let q = k; q < j; q++) { O[q]![0] = x / (j - k); O[q]![1] = z / (j - k); y[q] = h / (j - k); }
    }
    for (let k = 0; k < m; k++) {
      const j = (k + 1) % n, a = c.pts[k]!, b = c.pts[j]!;
      const p = clipTile(poly([
        [I[k]![0], I[k]![1], a[2] + up(top0, k), a[2] - 0.05, 0, 0],
        [I[j]![0], I[j]![1], b[2] + up(top0, j), b[2] - 0.05, 0, 0],
        [O[j]![0], O[j]![1], y[j]! + up(top1, j), y[j]! - 0.05, 0, 0],
        [O[k]![0], O[k]![1], y[k]! + up(top1, k), y[k]! - 0.05, 0, 0],
      ], tags));
      if (p) items.push({ poly: p, prio, rd: c.rd, junction: null, seg: Seg.Ground, w: 0, colour, raised });
    }
  };
  /** a small traffic island is paved all over in one piece (the strips from its two sides would meet in the middle, not quite as high) */
  const island = (c: Chain): boolean => {
    if (!c.closed) return false;
    const n = c.pts.length;
    let a = 0, L = 0, h = 0;
    for (let i = 0, k = n - 1; i < n; k = i++) { const p = c.pts[k]!, q = c.pts[i]!; a += (p[0] * q[1] - q[0] * p[1]) / 2; L += len2(q[0] - p[0], q[1] - p[1]); h += q[2] / n; }
    if (a >= 0 || -a > L * 2 || c.pts.some(p => Math.abs(p[2] - h) > 0.3)) return false;
    const o = KERB_W - UNDER, ring = c.pts.map((p, k) => [p[0] + c.nrm[k]![0] * o, p[1] + c.nrm[k]![1] * o, p[2]] as const);
    for (const t of THREE.ShapeUtils.triangulateShape(ring.map(q => new THREE.Vector2(q[0], q[1])), [])) {
      const p = clipTile(poly(t.map(k => ring[k]!).map(([x, z, y]) => [x, z, y + H.road + H.raised, y - 0.05, 0, 0]), [Tag.X, Tag.X, Tag.X]));
      if (p) items.push({ poly: p, prio: 0, rd: c.rd, junction: null, seg: Seg.Ground, w: 0, colour: C.paving, raised: true });
    }
    return true;
  };
  if (lod === 0) for (const c0 of cs) {
    // (a line of its own, of fewer points than the kerb's)
    const on = thinned(c0.pts, c0.closed, THIN_PAVING, k => c0.lift[k]! < 1 || (c0.lift[k - 1] ?? 1) < 1 || (c0.lift[k + 1] ?? 1) < 1), pts = on.map(k => c0.pts[k]!);
    const c: Chain = on.length < c0.pts.length ? { ...c0, pts, nrm: mitres(pts, c0.closed), lift: on.map(k => c0.lift[k]!) } : c0;
    if (c.kind === "kerb") {
      if (c.paved && island(c)) continue;
      if (c.paved) band(c, KERB_W - UNDER, KERB_W + c.side, H.road + H.raised, H.road + H.raised, C.paving, true, 0, [Tag.X, Tag.X, Tag.O, Tag.X]);
      else band(c, KERB_W - UNDER, KERB_W + c.side, H.road + H.raised, 0.02, C.sand, false, 0.5, [Tag.X, Tag.X, Tag.X, Tag.X]);
    } else if (c.kind === "verge" && c.side > 0) {
      band(c, 0, c.side, H.road - 0.012, 0.015, c.rd?.st.fast ? C.gravel : C.sand, false, 3, [Tag.X, Tag.X, Tag.X, Tag.X]);
    }
  }
  // the medians
  for (const m of lay.medians) {
    const rd = m.owner;
    for (let q = 0; q + 1 < m.s.length; q++) {
      const P = (k: number, o: number): [number, number] => {
        const s = m.s[k]!, len = rd.len, pts = rd.pts;
        let i = 1;
        while (i < pts.length - 1 && len[i]! < s) i++;
        const a = pts[i - 1]!, b = pts[i]!, l = len[i]! - len[i - 1]! || 1, f = (s - len[i - 1]!) / l, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
        return [a[0] + (b[0] - a[0]) * f - dz * o * m.side, a[1] + (b[1] - a[1]) * f + dx * o * m.side];
      };
      const top = m.raised ? H.road + H.raised : 0.03;
      const wide = (m.o1[q]! - m.o0[q]!);
      const colour = m.raised ? (wide < 4 ? C.pavingGrey : C.sand) : C.gravel;
      const a0 = P(q, m.o0[q]!), b0 = P(q + 1, m.o0[q + 1]!), b1 = P(q + 1, m.o1[q + 1]!), a1 = P(q, m.o1[q]!);
      const p = clipTile(poly([
        [a0[0], a0[1], m.y0[q]! + top, m.y0[q]! - 0.05, 0, 0],
        [b0[0], b0[1], m.y0[q + 1]! + top, m.y0[q + 1]! - 0.05, 0, 0],
        [b1[0], b1[1], m.y1[q + 1]! + top, m.y1[q + 1]! - 0.05, 0, 0],
        [a1[0], a1[1], m.y1[q]! + top, m.y1[q]! - 0.05, 0, 0],
      ], [Tag.X, Tag.X, Tag.X, Tag.X]));
      if (p) items.push({ poly: p, prio: 1, rd, junction: null, seg: Seg.Ground, w: 0, colour, raised: m.raised });
    }
  }
  // the islands
  for (const is of lay.islands) {
    const grass = hash(Math.round(is.cx * 7 + is.cz * 13)) < 0.45;
    const corners = is.ring.map(([x, z]) => [x, z, is.y + H.road + H.raised + 0.04, is.y - 0.05, 0, 0]);
    const p = clipTile(poly(corners, corners.map(() => Tag.O)));
    if (p) items.push({ poly: p, prio: 2, rd: null, junction: null, seg: Seg.Ground, w: 0, colour: grass ? C.grass : C.sand, raised: true });
  }
  const set = new (surf.set.constructor as new () => FragSet)();
  const has = kerbed(), byItem = resolve(items, set, [lod ? surf.set : widened(surf, has)], 1.5, underKerb(surf, has));
  return { items, set, byItem };
}

export { yRange, boxOf };
export type { Poly, Junction };

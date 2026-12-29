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
import { PAD } from "./beside";
import { type Fine, len2, mitres, roundOff, thinned, type V } from "./curves";
import { kerbLine } from "./kerbline";
import { groundLimit } from "../ground";
import { clearOf, type Junction, type Layout, type Rd, Seg } from "./layout";
import { area, type Box, boxOf, inside, lines, type Poly, poly, S, sampleAt, segmentInside, Tag, yRange } from "./poly";
import { Surface as Kind } from "../../kuwait/roadLook";
import type { Finish } from "./meshes";
import { bedOf, C, H, hash, KERB_W, pavingOf, streetHash } from "./style";
import { clipTile, type Frag, type FragSet, HEADROOM, type Item, resolve, type Surface } from "./surface";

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
  /** a retaining wall's: how far down from the road at each point it goes to what's beside it, and how far out from the edge it stands (less than nothing: on the road's own edge, a lower one's right beside it) */
  drop?: number[];
  back?: number[];
  /** a lower road near by has some of the ground beside it */
  low?: boolean;
  /** what it's the edge of: its side's width, whether its kerb is painted, the road */
  side: number;
  paved: boolean;
  paintedKerb: boolean;
  /** a service road's in town: it has a concrete edging */
  edging: boolean;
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
const edged = (rd: Rd): boolean => rd.r.cls === "service" && rd.inTown && fresh(rd);
/** a road this much higher than the ground right beside it has a retaining wall there, m: any less, and its side slopes down to it */
const HELD = 0.3;
/** and less than this, nothing need lean: the ground's as good as level with it, m */
const LEANS = 0.12;
const NONE: number[] = [];
/** how far into the ground a pavement's side goes, m */
const FOOT = 0.18;
/** how far round an edge a lower road may take the ground from under it, m */
const ROUND = 9;
/** two edges of asphalt nearer than this have nothing between them but more asphalt: there's no room for a kerb to each and something between, m */
const CRACK = KERB_W * 3 + 0.02;

/** the place on a convex polygon nearest a point: how far off (0 inside), its height, x, z (in one array, used again by the next) */
const NEAREST: [number, number, number, number] = [0, 0, 0, 0];
function nearest(p: Poly, x: number, z: number): typeof NEAREST {
  const v = p.v, n = v.length / S, o = NEAREST;
  if (inside(p, x, z)) { o[0] = 0; o[1] = sampleAt(p, x, z, 2); o[2] = x; o[3] = z; return o; }
  o[0] = Infinity;
  for (let i = 0; i < n; i++) {
    const a = i * S, b = (i + 1) % n * S, dx = v[b]! - v[a]!, dz = v[b + 1]! - v[a + 1]!, t = Math.max(0, Math.min(1, ((x - v[a]!) * dx + (z - v[a + 1]!) * dz) / (dx * dx + dz * dz || 1))), X = v[a]! + dx * t, Z = v[a + 1]! + dz * t, d = (x - X) ** 2 + (z - Z) ** 2;
    if (d < o[0]) { o[0] = d; o[1] = v[a + 2]! + (v[b + 2]! - v[a + 2]!) * t; o[2] = X; o[3] = Z; }
  }
  o[0] = Math.sqrt(o[0]);
  return o;
}

/**
 * How far below a road's edge (at x, y, z, looking out along nx, nz) the ground beside it is, for there's a
 * lower road out there whose ground it is (ground.ts groundLimit: each road's own ground comes no higher than itself).
 */
function dropAt(surf: Surface, own: Rd | null, near: readonly number[], x: number, z: number, y: number, nx: number, nz: number): number {
  let low = 0;
  for (const k of near) {
    const f = surf.set.frags[k]!, it = surf.items[f.item]!;
    if (f.y0 - H.road > y - 0.05 || it.seg === Seg.Deck || it.seg === Seg.Cut || (own && it.rd === own)) continue;
    const b = f.box, d0 = Math.max(b.x0 - x, x - b.x1, b.z0 - z, z - b.z1), rd = it.rd ?? it.junction!.arms[0]!.rd, side = clearOf(rd) - rd.h;
    if (d0 > ROUND || y - (f.y0 - H.road) - groundLimit(d0, side) <= low) continue;
    const [d, h, X, Z] = nearest(f.p, x, z), dy = y - (h - H.road);
    // (only what's out beside it: not the same road's own slope a little further on. And one well under it is under a bridge: not the ground here)
    if (d < ROUND && dy < HEADROOM + 2 && (X - x) * nx + (Z - z) * nz >= d * 0.5) low = Math.max(low, dy - groundLimit(d, side));
  }
  return low;
}

/** is a point on the tile's edge (a line keeps its point there, whatever else is thinned out: the next tile's half has it too)? */
const onEdge = (p: readonly number[]): boolean => Math.abs(p[0]!) < 1e-6 || Math.abs(p[1]!) < 1e-6 || Math.abs(p[0]! - TILE) < 1e-6 || Math.abs(p[1]! - TILE) < 1e-6;
/** is it well inside what's worked out (PAD round the tile), not where that's cut off? */
const within = (x: number, z: number, m: number): boolean => x > m - PAD && z > m - PAD && x < TILE + PAD - m && z < TILE + PAD - m;

/** how wide a gap in a kerb's line is still closed, m */
const GAP = 1.1;

interface Src { kind: EdgeKind; side: number; paved: boolean; paintedKerb: boolean; edging: boolean; rd: Rd | null }

function srcOf(it: Item): Src {
  if (it.rd && !it.junction) {
    const rd = it.rd;
    const kind: EdgeKind = it.seg === Seg.Deck ? "parapet" : it.seg === Seg.Cut ? "wall" : rd.urban ? "kerb" : "verge";
    return { kind, side: rd.r.roundabout ? 1.5 : rd.st.side, paved: rd.st.rank <= PAVED_RANK, paintedKerb: (rd.st.rank <= 4.5 || hash(rd.r.way) < 0.3) && fresh(rd), edging: edged(rd), rd };
  }
  const j = it.junction!;
  const urban = j.arms.some(a => a.rd.urban), fast = j.arms.every(a => a.rd.st.fast);
  const cut = j.arms.some(a => a.rd.seg[a.end ? a.rd.seg.length - 1 : 0] === Seg.Cut);
  const kind: EdgeKind = j.deck ? "parapet" : cut ? "wall" : urban && !fast ? "kerb" : "verge";
  const best = j.arms.reduce((m, a) => (a.rd.urban ? a.rd.st.rank : 99) < (m.rd.urban ? m.rd.st.rank : 99) ? a : m, j.arms[0]!);
  return { kind, side: best.rd.st.side, paved: best.rd.st.rank <= PAVED_RANK, paintedKerb: (j.rank <= 4.5 || hash(best.rd.r.way) < 0.3) && fresh(best.rd), edging: j.arms.some(a => edged(a.rd)), rd: best.rd };
}

/** the asphalt's open edges, joined into lines */
export function chains(surf: Surface, structuresOnly = false, mobile = false): Chain[] {
  const set = surf.set, buf: number[] = [];
  interface E { ax: number; az: number; ay: number; bx: number; bz: number; by: number; nx: number; nz: number; src: Src; used: boolean; /** how far below it the ground beside it is, at each end; and whether it has a wall for it */ da: number; db: number; held: boolean }
  const edges: E[] = [], fills: { p: Poly; rd: Rd | null }[] = [], spot: number[] = [];
  /** is there asphalt at a place, about as high? */
  const taken = (x: number, z: number, y: number) => set.near({ x0: x, x1: x, z0: z, z1: z }, spot).some(j => { const g = set.frags[j]!; return Math.abs(g.y0 - H.road - y) < 1.5 && inside(g.p, x, z); });
  for (const f of set.frags) {
    const it = surf.items[f.item]!;
    // (far off, only the edges that have something built on them: parapets, walls)
    if (structuresOnly && it.seg !== Seg.Deck && it.seg !== Seg.Cut && !(it.junction?.deck)) continue;
    const src = srcOf(it), v = f.p.v, n = v.length / S;
    // (what's by it at all, and what's lower than it round about: looked up once for all its edges)
    let about: Frag[] | null = null, under: number[] | null = null;
    const over = f.box.x0 < 0 || f.box.z0 < 0 || f.box.x1 > TILE || f.box.z1 > TILE, round = (m: number) => set.near({ x0: f.box.x0 - m, z0: f.box.z0 - m, x1: f.box.x1 + m, z1: f.box.z1 + m }, buf);
    for (let i = 0; i < n; i++) {
      const tag = f.p.t[i]!, cut = tag === Tag.C;
      if (cut && structuresOnly) continue;
      if (tag !== Tag.L && tag !== Tag.R && tag !== Tag.K && !cut) continue;
      const j = (i + 1) % n, ax = v[i * S]!, az = v[i * S + 1]!, bx = v[j * S]!, bz = v[j * S + 1]!;
      const dx = bx - ax, dz = bz - az, l = len2(dx, dz);
      if (l < 0.01) continue;
      const nx = dz / l, nz = -dx / l, ay = v[i * S + 2]! - H.road, by = v[j * S + 2]! - H.road;
      const ylo = Math.min(ay, by), yhi = Math.max(ay, by);
      if (!about) {
        about = [];
        const m = CRACK + 0.02, B = f.box;
        for (const g of round(m)) { const o = set.frags[g]!, q = o.box; if (o !== f && q.x0 < B.x1 + m && q.x1 > B.x0 - m && q.z0 < B.z1 + m && q.z1 > B.z0 - m && o.y0 < f.y1 + HEADROOM && o.y1 > f.y0 - HEADROOM) about.push(o); }
      }
      // what's just outside it, `out` m off: where it's road, there's no edge (but where that road's lower, it's this one's still)
      const less = (from: [number, number][], out: number): [number, number][] => {
        const px = ax + nx * out, pz = az + nz * out, qx = bx + nx * out, qz = bz + nz * out;
        const x0 = Math.min(px, qx), z0 = Math.min(pz, qz), x1 = Math.max(px, qx), z1 = Math.max(pz, qz);
        let keep = from;
        for (const o of about!) {
          if (o.box.x0 > x1 || o.box.x1 < x0 || o.box.z0 > z1 || o.box.z1 < z0) continue;
          if (o.y0 - H.road > yhi + HEADROOM || o.y1 - H.road < ylo - HELD) continue;
          const r = segmentInside(o.p, px, pz, qx, qz, 0.004);
          if (!r) continue;
          const m = (r[0] + r[1]) / 2, h = sampleAt(o.p, px + dx * m, pz + dz * m, 2) - H.road - (ay + (by - ay) * m);
          if (h < -HELD || h > (out > 0.1 ? HELD : HEADROOM)) continue;
          const next: [number, number][] = [];
          for (const [a, b] of keep) {
            if (r[1] <= a || r[0] >= b) { next.push([a, b]); continue; }
            if (r[0] > a) next.push([a, r[0]]);
            if (r[1] < b) next.push([r[1], b]);
          }
          keep = next;
          if (!keep.length) break;
        }
        return keep;
      };
      let keep: [number, number][] = [[0, 1]];
      if (cut) {
        // (cut to a lower road: a wall down to it. Any other cut has asphalt as high on its other side, or none to see)
        keep = [];
        const px = ax + nx * 0.06, pz = az + nz * 0.06, qx = bx + nx * 0.06, qz = bz + nz * 0.06;
        for (const o of about) {
          if (o.y0 - H.road > yhi - HELD || o.y1 - H.road < ylo - HEADROOM) continue;
          const r = segmentInside(o.p, px, pz, qx, qz, 0.004);
          if (!r) continue;
          // (from where it's low enough, if it isn't all along)
          const h = (t: number) => sampleAt(o.p, px + dx * t, pz + dz * t, 2) - H.road - (ay + (by - ay) * t) + HELD, h0 = h(r[0]), h1 = h(r[1]);
          if (h0 > 0 && h1 > 0) continue;
          const z = h0 / (h0 - h1);
          keep.push(h0 <= 0 && h1 <= 0 ? r : h0 > 0 ? [r[0] + (r[1] - r[0]) * z, r[1]] : [r[0], r[0] + (r[1] - r[0]) * z]);
        }
        keep = less(keep, 0.06);
      } else keep = less(keep, 0.06);
      {
        const at = (t: number, o: number): [number, number, number] => [ax + dx * t + nx * o, az + dz * t + nz * o, ay + (by - ay) * t];
        /** how wide the slit is at `t` along the edge, and how high its other side: just past this edge's own height if there's none */
        const across = (t: number, to: number): [number, number] => {
          const [x, z, y] = at(t, 0);
          let w = to, h = y;
          for (const o of about!) {
            const r = o.y0 - H.road > y + HELD || o.y1 - H.road < y - HELD ? null : segmentInside(o.p, x, z, x + nx * to, z + nz * to);
            if (!r || r[0] * to >= w) continue;
            const q = sampleAt(o.p, x + nx * to * r[0], z + nz * to * r[0], 2) - H.road;
            if (Math.abs(q - y) <= HELD) { w = r[0] * to; h = q; }
          }
          return [w, h];
        };
        // (a slit between two roads, too narrow for an edge of its own: closed, from the one's height to the other's)
        const close = (to: number) => (a: number, b: number) => {
          if ((b - a) * l <= 0.05 || ![0.1, 0.5, 0.9].some(f => { const [x, z, y] = at(a + (b - a) * f, 0.006); return !taken(x, z, y); })) return;
          for (let k = 0, m = Math.ceil((b - a) * l / 10); k < m; k++) {
            const t0 = a + (b - a) * k / m, t1 = a + (b - a) * (k + 1) / m, [w0, h0] = across(t0, to), [w1, h1] = across(t1, to);
            const p = poly([at(t0, -LAP), at(t1, -LAP), at(t1, 0), [...at(t1, w1 + LAP).slice(0, 2), h1], [...at(t0, w0 + LAP).slice(0, 2), h0], at(t0, 0)].map(q => [q[0]!, q[1]!, q[2]! + H.road, q[2]! + H.road, 0, 0]), [Tag.X, Tag.X, Tag.X, Tag.X, Tag.X, Tag.X]);
            if (p) fills.push({ p, rd: src.rd });
          }
        };
        const flat = !structuresOnly && src.kind !== "wall";
        let bare = cut && flat ? less([[0, 1]], 0.06) : keep;
        if (flat) slits(bare, close(0.05));
        const bx0 = Math.min(ax, bx) - CRACK, bx1 = Math.max(ax, bx) + CRACK, bz0 = Math.min(az, bz) - CRACK, bz1 = Math.max(az, bz) + CRACK;
        if (flat && bare.length && about.some(o => { const q = surf.items[o.item]!; return q !== it && (!q.rd || q.rd !== it.rd || Math.abs(o.item - f.item) > 2) && o.box.x0 < bx1 && o.box.x1 > bx0 && o.box.z0 < bz1 && o.box.z1 > bz0; })) {
          // (and one a little wider)
          const wide = less(less(less(less(bare, 0.18), 0.36), 0.64), CRACK);
          for (const [a, b] of bare) slits(wide.filter(([p, q]) => q > a && p < b).map(([p, q]): [number, number] => [(Math.max(a, p) - a) / (b - a), (Math.min(b, q) - a) / (b - a)]), (p, q) => close(CRACK)(a + (b - a) * p, a + (b - a) * q));
          bare = wide;
        }
        if (!cut) keep = bare;
      }
      if (!keep.length) continue;
      // (the roads near by that are lower than this edge, if there are any)
      under ??= structuresOnly || src.kind === "wall" ? [] : round(ROUND).filter(g => { const o = set.frags[g]!, q = surf.items[o.item]!; return o.y0 < f.y1 - LEANS && o.item !== f.item && !(q.rd && q.rd === src.rd) && q.seg !== Seg.Deck && q.seg !== Seg.Cut; });
      const low = !under.length || (src.kind === "parapet" && !cut) ? NONE : under.filter(g => {
        const o = set.frags[g]!, d = Math.max(o.box.x0 - Math.max(ax, bx), Math.min(ax, bx) - o.box.x1, o.box.z0 - Math.max(az, bz), Math.min(az, bz) - o.box.z1, 0);
        return d < ROUND && yhi - (o.y0 - H.road) - groundLimit(d, 0) > LEANS;
      });
      for (const [a, b] of keep) {
        if ((b - a) * l < 0.05) continue;
        // (a point of it where it crosses the tile's edge: the next tile's line has the same one)
        const at = [a, b];
        if (over) for (const [p, d] of [[ax, dx], [az, dz]] as const) for (const e of [0, TILE]) { const t = (e - p) / d; if (t > a && t < b && (t - a) * l > 0.01 && (b - t) * l > 0.01) at.push(t); }
        const drop = (t: number) => dropAt(surf, src.rd, low, ax + dx * t, az + dz * t, ay + (by - ay) * t, nx, nz);
        // (and, beside a lower road, one every few metres, and where a wall begins or ends)
        if (low.length) {
          const m = Math.ceil((b - a) * l / 4);
          for (let k = 1; k < m; k++) at.push(a + (b - a) * k / m);
          at.sort((p, q) => p - q);
          const h = at.map(drop);
          for (let k = 0, n = at.length; k + 1 < n; k++) { const p = at[k]!, q = at[k + 1]!, dp = h[k]! - HELD, dq = h[k + 1]! - HELD; if (dp * dq < 0) { const t = p + (q - p) * dp / (dp - dq); if ((t - p) * l > 0.05 && (q - t) * l > 0.05) at.push(t); } }
        }
        if (at.length > 2) at.sort((p, q) => p - q);
        const h = low.length ? at.map(drop) : null;
        // (all of it with as much ground beside it as it needs: no more points than it had)
        if (h && !cut && h.every(d => d <= LEANS)) { const t = at.filter(t => t === a || t === b || onEdge([ax + dx * t, az + dz * t])); at.length = 0; at.push(...t); h.fill(0); }
        for (let k = 0; k + 1 < at.length; k++) {
          const a = at[k]!, b = at[k + 1]!, da = h ? h[k]! : 0, db = h ? h[k + 1]! : 0, held = h !== null && (cut || (da > LEANS || db > LEANS) && drop((a + b) / 2) > HELD);
          if (cut && !held) continue;
          edges.push({ ax: ax + dx * a, az: az + dz * a, ay: ay + (by - ay) * a, bx: ax + dx * b, bz: az + dz * b, by: ay + (by - ay) * b, nx, nz, src: held ? { ...src, kind: "parapet" } : src, used: false, da, db, held });
        }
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
    if (!within(e.bx, e.bz, 0.3)) continue;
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
    const pts: [number, number, number][] = [[e0.ax, e0.az, e0.ay]], held = new Map<[number, number, number], E>();
    let i = i0, closed = false, low = false;
    const mark = (e: E) => { if (e.da > LEANS || e.db > LEANS) low = true; if (e.held) { held.set(pts[pts.length - 2]!, e); held.set(pts[pts.length - 1]!, e); } };
    while (i >= 0) {
      const e = edges[i]!;
      e.used = true;
      pts.push([e.bx, e.bz, e.by]);
      mark(e);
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
    const thin = () => { const on = thinned(pts, closed, THIN[mobile ? 1 : 0], k => onEdge(pts[k]!) || held.has(pts[k]!)); if (on.length < pts.length) { const p = on.map(k => pts[k]!); pts.length = 0; pts.push(...p); } };
    thin();
    // the tip where two roads part, a corner the asphalt goes round: the kerb curves round it, the asphalt filled out to meet it
    if (s.kind === "kerb" && !structuresOnly) {
      const more: [number, number, number][][] = [], round = new Set<[number, number, number]>(), here = (p: number[]) => within(p[0]!, p[1]!, 0.2);
      const l = kerbLine(pts, closed, mobile ? 2 : 0, more, taken, here(pts[0]!) && here(pts[pts.length - 1]!), round);
      for (const o of more) fill(o, s.rd, fills);
      if (!l) return;
      pts.length = 0; pts.push(...l); thin();
      const r = roundTips(pts, closed, s.rd, fills, mobile ? 2 : 0, round);
      if (r) { pts.length = 0; pts.push(...r); thin(); }
    }
    const nrm = mitres(pts, closed);
    const c: Chain = { kind: s.kind, pts, nrm, closed, lift: pts.map(() => 1), side: s.side, paved: s.paved, paintedKerb: s.paintedKerb, edging: s.edging, rd: s.rd, low };
    if (held.size) {
      // (a little into the ground; and in on its own road where the lower one's asphalt comes right up to it)
      c.drop = pts.map((p, k) => held.has(p) ? dropAt(surf, s.rd, set.near({ x0: p[0] - ROUND, z0: p[1] - ROUND, x1: p[0] + ROUND, z1: p[1] + ROUND }, buf), p[0], p[1], p[2], nrm[k]![0], nrm[k]![1]) + 0.25 : 0);
      c.back = pts.map((p, k) => {
        if (!held.has(p)) return 0;
        for (const o of [0.1, 0.3, 0.55]) { const x = p[0] + nrm[k]![0] * o, z = p[1] + nrm[k]![1] * o; if (set.near({ x0: x, z0: z, x1: x, z1: z }, buf).some(g => { const f = set.frags[g]!; return surf.items[f.item]!.rd !== s.rd && f.y0 - H.road < p[2] + HELD && f.y1 - H.road > p[2] - HEADROOM && inside(f.p, x, z); })) return o - 0.65; }
        return 0;
      });
    }
    out.push(c);
  };
  edges.forEach((e, i) => { if (!e.used && !hasPrev[i]) walk(i); });
  edges.forEach((e, i) => { if (!e.used) walk(i); });
  if (fills.length) lay(surf, fills);
  if (!structuresOnly) for (const [c, end] of stops(out)) slope(c, end);
  return out;
}

/** the lines cut to the tile itself */
export function trimmedChains(cs: Chain[]): Chain[] {
  const out: Chain[] = [], inn = (p: readonly number[]) => p[0]! >= -1e-6 && p[1]! >= -1e-6 && p[0]! <= TILE + 1e-6 && p[1]! <= TILE + 1e-6;
  for (const c of cs) {
    if (c.pts.every(inn)) { out.push(c); continue; }
    const n = c.pts.length;
    let run: Chain | null = null;
    const put = (k: number, j: number, t: number) => {
      const a = c.pts[k]!, b = c.pts[j]!, u = c.nrm[k]!, v = c.nrm[j]!;
      if (!run) out.push(run = { ...c, closed: false, pts: [], nrm: [], lift: [], ...(c.drop ? { drop: [], back: [] } : {}) });
      run.pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
      run.nrm.push([u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t]);
      run.lift.push(c.lift[k]! + (c.lift[j]! - c.lift[k]!) * t);
      if (c.drop) { run.drop!.push(c.drop[k]! + (c.drop[j]! - c.drop[k]!) * t); run.back!.push(c.back![k]! + (c.back![j]! - c.back![k]!) * t); }
    };
    for (let k = 0; k < (c.closed ? n : n - 1); k++) {
      const j = (k + 1) % n, a = c.pts[k]!, b = c.pts[j]!;
      let t0 = 0, t1 = 1;
      for (const q of [0, 1] as const) for (const [f, d] of [[a[q], b[q] - a[q]], [TILE - a[q], a[q] - b[q]]] as const) {
        if (f + d < -1e-6 && f < -1e-6) t1 = -1; else if (f < -1e-6) t0 = Math.max(t0, -f / d); else if (f + d < -1e-6) t1 = Math.min(t1, -f / d);
      }
      if (t1 - t0 < 1e-6) { run = null; continue; }
      if (t0 > 0 || !run) { run = null; put(k, j, t0); }
      put(k, j, t1);
      if (t1 < 1) run = null;
    }
  }
  return out.filter(c => c.pts.length > 1);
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
    if (!within(x, z, 0.2)) return false;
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
  // (the kerb's line crosses the asphalt's edge here and there: an outline each side of where it does)
  for (let i = 0; i < o.length; i++) for (let k = i + 2; k < o.length; k++) {
    if (i === 0 && k === o.length - 1) continue;
    const [a, b, c, d] = [o[i]!, o[i + 1]!, o[k]!, o[(k + 1) % o.length]!], ux = b[0] - a[0], uz = b[1] - a[1], vx = d[0] - c[0], vz = d[1] - c[1], den = ux * vz - uz * vx;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((c[0] - a[0]) * vz - (c[1] - a[1]) * vx) / den, s = ((c[0] - a[0]) * uz - (c[1] - a[1]) * ux) / den;
    if (t <= 1e-6 || t >= 1 - 1e-6 || s <= 1e-6 || s >= 1 - 1e-6) continue;
    const x: [number, number, number] = [a[0] + ux * t, a[1] + uz * t, a[2] + (b[2] - a[2]) * t];
    fill([x, ...o.slice(i + 1, k + 1)], rd, fills);
    fill([x, ...o.slice(k + 1), ...o.slice(0, i + 1)], rd, fills);
    return;
  }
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

/** a median at least this wide at its widest has a planted bed in its middle, m */
const BED = 3;
const widest = (m: Layout["medians"][number]): number => { let w = 0; for (let k = 0; k < m.s.length; k++) w = Math.max(w, m.o1[k]! - m.o0[k]!); return w; };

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
  const items: SideItem[] = [], buf: number[] = [];
  const band = (c: Chain, o0: number, o1: number, top0: number, top1: number, colour: string, raised: boolean, prio: number, tags: [number, number, number, number], finish?: Finish) => {
    const n = c.pts.length, m = c.closed ? n : n - 1, w = finish ? o1 - o0 : 0;
    let s = 0;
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
    // (by a lower road the ground at its far edge is lower too: a shoulder slopes down to that, a pavement's side goes down to it)
    const low = c.low ? O.map((q, k) => dropAt(surf, c.rd, surf.set.near({ x0: q[0]! - ROUND, z0: q[1]! - ROUND, x1: q[0]! + ROUND, z1: q[1]! + ROUND }, buf), q[0]!, q[1]!, y[k]!, c.nrm[k]![0], c.nrm[k]![1])) : null;
    for (let k = 0; k < m; k++) {
      const j = (k + 1) % n, a = c.pts[k]!, b = c.pts[j]!, lk = low ? low[k]! : 0, lj = low ? low[j]! : 0, sl = raised ? 0 : 1;
      const s0 = s, s1 = s += len2(b[0] - a[0], b[1] - a[1]);
      const p = clipTile(poly([
        [I[k]![0], I[k]![1], a[2] + up(top0, k), a[2] - 0.05, s0, 0],
        [I[j]![0], I[j]![1], b[2] + up(top0, j), b[2] - 0.05, s1, 0],
        [O[j]![0], O[j]![1], y[j]! + up(top1, j) - lj * sl, y[j]! - FOOT - lj, s1, w],
        [O[k]![0], O[k]![1], y[k]! + up(top1, k) - lk * sl, y[k]! - FOOT - lk, s0, w],
      ], tags));
      if (p) items.push({ poly: p, prio, rd: c.rd, junction: null, seg: Seg.Ground, w, colour, raised, ...(finish ? { finish } : {}) });
    }
  };
  /** how its blocks are laid: the same all along a street */
  const laidOut = (c: Chain): Finish => ({ look: pavingOf(c.rd ? Math.floor(streetHash(c.rd.r) * 1e6) : 1) });
  /** a small traffic island is paved all over in one piece (the strips from its two sides would meet in the middle, not quite as high) */
  const island = (c: Chain): boolean => {
    if (!c.closed) return false;
    const n = c.pts.length;
    let a = 0, L = 0, h = 0;
    for (let i = 0, k = n - 1; i < n; k = i++) { const p = c.pts[k]!, q = c.pts[i]!; a += (p[0] * q[1] - q[0] * p[1]) / 2; L += len2(q[0] - p[0], q[1] - p[1]); h += q[2] / n; }
    if (a >= 0 || -a > L * 2 || c.pts.some(p => Math.abs(p[2] - h) > 0.3)) return false;
    const o = KERB_W - UNDER, ring = c.pts.map((p, k) => [p[0] + c.nrm[k]![0] * o, p[1] + c.nrm[k]![1] * o, p[2]] as const);
    for (const t of THREE.ShapeUtils.triangulateShape(ring.map(q => new THREE.Vector2(q[0], q[1])), [])) {
      const p = clipTile(poly(t.map(k => ring[k]!).map(([x, z, y]) => [x, z, y + H.road + H.raised, y - FOOT, 0, 0]), [Tag.X, Tag.X, Tag.X]));
      if (p) items.push({ poly: p, prio: 0, rd: c.rd, junction: null, seg: Seg.Ground, w: 0, colour: C.paving, raised: true, finish: laidOut(c) });
    }
    return true;
  };
  if (lod === 0) for (const c0 of cs) {
    // (a line of its own, of fewer points than the kerb's)
    const on = thinned(c0.pts, c0.closed, THIN_PAVING, k => c0.lift[k]! < 1 || (c0.lift[k - 1] ?? 1) < 1 || (c0.lift[k + 1] ?? 1) < 1 || onEdge(c0.pts[k]!)), pts = on.map(k => c0.pts[k]!);
    const c: Chain = on.length < c0.pts.length ? { ...c0, pts, nrm: mitres(pts, c0.closed), lift: on.map(k => c0.lift[k]!) } : c0;
    if (c.kind === "kerb") {
      if (c.paved && island(c)) continue;
      if (c.paved) band(c, KERB_W - UNDER, KERB_W + c.side, H.road + H.raised, H.road + H.raised, C.paving, true, 0, [Tag.X, Tag.X, Tag.O, Tag.X], laidOut(c));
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
      const bed = m.raised && widest(m) >= BED, colour = m.raised ? C.pavingGrey : C.gravel;
      // (its paving goes in under its kerbs)
      const under = m.raised && rd.urban ? UNDER : 0, a0 = P(q, m.o0[q]! - under), b0 = P(q + 1, m.o0[q + 1]! - under), b1 = P(q + 1, m.o1[q + 1]! + under), a1 = P(q, m.o1[q]! + under);
      const s0 = m.s[q]! + rd.anchor, s1 = m.s[q + 1]! + rd.anchor, w = m.raised ? wide + under * 2 : 0, own = Math.floor(streetHash(rd.r) * 1e6);
      const p = clipTile(poly([
        [a0[0], a0[1], m.y0[q]! + top, m.y0[q]! - 0.05, s0, 0],
        [b0[0], b0[1], m.y0[q + 1]! + top, m.y0[q + 1]! - 0.05, s1, 0],
        [b1[0], b1[1], m.y1[q + 1]! + top, m.y1[q + 1]! - 0.05, s1, w],
        [a1[0], a1[1], m.y1[q]! + top, m.y1[q]! - 0.05, s0, w],
      ], [Tag.X, Tag.X, Tag.X, Tag.X]));
      // (a raised one is laid before the pavements of the roads beside it: it has its own paving round its bed)
      if (p) items.push({ poly: p, prio: m.raised ? -1 : 1, rd, junction: null, seg: Seg.Ground, w, colour, raised: m.raised, ...(m.raised ? { finish: bed ? { kind: Kind.Bed, look: bedOf(own) } : { look: pavingOf(own) & 7 || 2 } } : {}) });
    }
  }
  // the islands
  for (const is of lay.islands) {
    // (a bed with paving round it: in wedges from the middle, so how far in from its edge a place is comes of itself)
    const n = is.ring.length, high = (x: number, z: number) => is.y + (x - is.cx) * is.gx + (z - is.cz) * is.gz, r = Math.hypot(is.ring[0]![0] - is.cx, is.ring[0]![1] - is.cz), look = bedOf(Math.round(is.cx * 7 + is.cz * 13));
    const at = (x: number, z: number, s: number, u: number) => { const y = high(x, z); return [x, z, y + H.road + H.raised + 0.04, y - 0.05, s, u]; };
    for (let k = 0; k < n; k++) {
      const a = is.ring[k]!, b = is.ring[(k + 1) % n]!, l = r * Math.PI * 2 / n;
      const p = clipTile(poly([at(is.cx, is.cz, (k + 0.5) * l, Math.min(r, 30)), at(a[0], a[1], k * l, 0), at(b[0], b[1], (k + 1) * l, 0)], [Tag.X, Tag.O, Tag.X]));
      if (p) items.push({ poly: p, prio: 2, rd: null, junction: null, seg: Seg.Ground, w: Math.min(r * 2, 60), colour: look < 6 ? C.grass : C.sand, raised: true, finish: { kind: Kind.Bed, look } });
    }
  }
  const set = new (surf.set.constructor as new () => FragSet)();
  const has = kerbed(), byItem = resolve(items, set, [lod ? surf.set : widened(surf, has)], HEADROOM, underKerb(surf, has));
  return { items, set, byItem };
}

export { yRange, boxOf };
export type { Poly, Junction };

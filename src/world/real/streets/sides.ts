/**
 * What lies along the asphalt's edges, worked out from the asphalt as it was finally laid: wherever an
 * edge of it has no road on its other side, that's a kerb (in town: raised, painted yellow and black,
 * a paved pavement behind it), a shoulder of sand or gravel (out of town and on motorways), a bridge's
 * parapet, or an underpass's wall. The edges are joined into lines (a junction's corner runs on into
 * the next road's edge), so a pavement follows the kerb round the corner and stops where a side street
 * comes in. Then the medians between carriageways, and the roundabouts' islands.
 */
import { TILE } from "../geo";
import { onFailaka } from "../wildLand";
import type { Junction, Layout, Rd } from "./layout";
import { Seg } from "./layout";
import { type Poly, poly, S, segmentInside, Tag, yRange, boxOf } from "./poly";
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
  /** what it's the edge of: its side's width, whether its kerb is painted, the road */
  side: number;
  paved: boolean;
  paintedKerb: boolean;
  rd: Rd | null;
}

/** a kerbed street's pavement is paved up to this rank (every town street, residential and living streets too: the ground behind is paved, cover.ts); a service road has none */
const PAVED_RANK = 7.5;

/** (Failaka's streets: nobody has painted a kerb there since 1990) */
const fresh = (rd: Rd): boolean => { const p = rd.r.pts[0]; return !p || !onFailaka(p[0], p[1]); };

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
export function chains(surf: Surface, structuresOnly = false): Chain[] {
  const set = surf.set, buf: number[] = [];
  interface E { ax: number; az: number; ay: number; bx: number; bz: number; by: number; nx: number; nz: number; src: Src; used: boolean }
  const edges: E[] = [];
  for (const f of set.frags) {
    const it = surf.items[f.item]!;
    // (far off, only the edges that have something built on them: parapets, walls)
    if (structuresOnly && it.seg !== Seg.Deck && it.seg !== Seg.Cut && !(it.junction?.deck)) continue;
    const src = srcOf(it), v = f.p.v, n = v.length / S;
    for (let i = 0; i < n; i++) {
      const tag = f.p.t[i]!;
      if (tag !== Tag.L && tag !== Tag.R && tag !== Tag.K) continue;
      const j = (i + 1) % n, ax = v[i * S]!, az = v[i * S + 1]!, bx = v[j * S]!, bz = v[j * S + 1]!;
      const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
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
      for (const [a, b] of keep) {
        if ((b - a) * l < 0.05) continue;
        edges.push({ ax: ax + dx * a, az: az + dz * a, ay: ay + (by - ay) * a, bx: ax + dx * b, bz: az + dz * b, by: ay + (by - ay) * b, nx, nz, src, used: false });
      }
    }
  }
  // join them end to start
  const key = (x: number, z: number) => (Math.round(x * 40) + 100000) * 400000 + Math.round(z * 40) + 100000;
  const starts = new Map<number, number[]>();
  edges.forEach((e, i) => { const k = key(e.ax, e.az); (starts.get(k) ?? starts.set(k, []).get(k)!).push(i); });
  const nextOf = (e: E): number => {
    const l = starts.get(key(e.bx, e.bz));
    if (!l) return -1;
    for (const i of l) { const f = edges[i]!; if (!f.used && f.src.kind === e.src.kind && Math.hypot(f.ax - e.bx, f.az - e.bz) < 0.03) return i; }
    return -1;
  };
  const hasPrev = new Uint8Array(edges.length);
  edges.forEach(e => { const n = nextOf(e); if (n >= 0) hasPrev[n] = 1; });
  const out: Chain[] = [];
  const walk = (i0: number) => {
    const e0 = edges[i0]!;
    const pts: [number, number, number][] = [[e0.ax, e0.az, e0.ay]], segN: [number, number][] = [];
    let i = i0, closed = false;
    while (i >= 0) {
      const e = edges[i]!;
      e.used = true;
      pts.push([e.bx, e.bz, e.by]); segN.push([e.nx, e.nz]);
      i = nextOf(e);
      if (i === i0) { closed = true; break; }
    }
    if (closed) pts.pop();
    // (points on a straight run, and on an even slope, aren't needed: fewer, longer strips, up to 60 m)
    if (pts.length > 2) {
      const kept: [number, number, number][] = [pts[0]!], N = pts.length;
      for (let k = 1; k < N; k++) {
        const A = kept[kept.length - 1]!, B = pts[k]!, Cn = closed ? pts[(k + 1) % N]! : pts[k + 1];
        if (Cn) {
          const ux = B[0] - A[0], uz = B[1] - A[1], wx = Cn[0] - B[0], wz = Cn[1] - B[1], lu = Math.hypot(ux, uz), lw = Math.hypot(wx, wz);
          const straight = Math.abs(ux * wz - uz * wx) < 0.003 * lu * lw && ux * wx + uz * wz > 0;
          const even = Math.abs(B[2] - (A[2] + (Cn[2] - A[2]) * lu / (lu + lw || 1))) < 0.02;
          if (straight && even && lu + lw < 60) continue;
        }
        kept.push(B);
      }
      if (kept.length < pts.length) {
        pts.length = 0; pts.push(...kept); segN.length = 0;
        for (let k = 0; k < (closed ? kept.length : kept.length - 1); k++) {
          const P = kept[k]!, Q = kept[(k + 1) % kept.length]!, l = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1;
          segN.push([(Q[1] - P[1]) / l, -(Q[0] - P[0]) / l]);
        }
      }
    }
    const n = pts.length, nrm: [number, number][] = [];
    for (let k = 0; k < n; k++) {
      const a = closed ? segN[(k - 1 + segN.length) % segN.length]! : segN[Math.max(0, k - 1)]!, b = closed ? segN[k % segN.length]! : segN[Math.min(segN.length - 1, k)]!;
      let x = a[0] + b[0], z = a[1] + b[1];
      const l = Math.hypot(x, z);
      if (l < 1e-6) { x = b[0]; z = b[1]; } else { x /= l; z /= l; }
      const q = Math.max(0.5, x * b[0] + z * b[1]);
      nrm.push([x / q, z / q]);
    }
    const s = e0.src;
    out.push({ kind: s.kind, pts, nrm, closed, side: s.side, paved: s.paved, paintedKerb: s.paintedKerb, rd: s.rd });
  };
  edges.forEach((e, i) => { if (!e.used && !hasPrev[i]) walk(i); });
  edges.forEach((e, i) => { if (!e.used) walk(i); });
  return out;
}

export interface SideItem extends Item { raised: boolean }

/** the pavements, verges, medians and islands, laid round the asphalt (none of them over it, or over each other) */
export function sideItems(lay: Layout, surf: Surface, cs: Chain[], lod: 0 | 1): { items: SideItem[]; set: FragSet; byItem: number[][] } {
  const items: SideItem[] = [];
  const band = (c: Chain, o0: number, o1: number, top0: number, top1: number, colour: string, raised: boolean, prio: number, tags: [number, number, number, number]) => {
    const n = c.pts.length, m = c.closed ? n : n - 1;
    const off = (o: number) => c.pts.map((p, k) => [p[0] + c.nrm[k]![0] * o, p[1] + c.nrm[k]![1] * o]);
    const I = off(o0), O = off(o1);
    // (round the inside of a tight bend the far edge would fold back on itself: draw it in to a point)
    for (let pass = 0; pass < 6; pass++) {
      let bad = false;
      for (let k = 0; k < m; k++) {
        const j = (k + 1) % n, a = c.pts[k]!, b = c.pts[j]!, oa = O[k]!, ob = O[j]!;
        const dx = b[0] - a[0], dz = b[1] - a[1];
        if ((ob[0] - oa[0]) * dx + (ob[1] - oa[1]) * dz >= 0.05 * (dx * dx + dz * dz)) continue;
        const mx = (oa[0] + ob[0]) / 2, mz = (oa[1] + ob[1]) / 2;
        oa[0] = ob[0] = mx; oa[1] = ob[1] = mz;
        bad = true;
      }
      if (!bad) break;
    }
    for (let k = 0; k < m; k++) {
      const j = (k + 1) % n, a = c.pts[k]!, b = c.pts[j]!;
      const p = clipTile(poly([
        [I[k]![0], I[k]![1], a[2] + top0, a[2] - 0.05, 0, 0],
        [I[j]![0], I[j]![1], b[2] + top0, b[2] - 0.05, 0, 0],
        [O[j]![0], O[j]![1], b[2] + top1, b[2] - 0.05, 0, 0],
        [O[k]![0], O[k]![1], a[2] + top1, a[2] - 0.05, 0, 0],
      ], tags));
      if (p) items.push({ poly: p, prio, rd: c.rd, junction: null, seg: Seg.Ground, w: 0, colour, raised });
    }
  };
  if (lod === 0) for (const c of cs) {
    if (c.kind === "kerb") {
      if (c.paved) band(c, KERB_W, KERB_W + c.side, H.road + H.raised, H.road + H.raised, C.paving, true, 0, [Tag.X, Tag.X, Tag.O, Tag.X]);
      else band(c, KERB_W, KERB_W + c.side, H.road + H.raised, 0.02, C.sand, false, 0.5, [Tag.X, Tag.X, Tag.X, Tag.X]);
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
  const byItem = resolve(items, set, [surf.set], 1.5);
  return { items, set, byItem };
}

export { yRange, boxOf };
export type { Poly, Junction };

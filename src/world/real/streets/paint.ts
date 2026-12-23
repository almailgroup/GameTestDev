/**
 * The paint on the asphalt, as Kuwait paints it: on motorways and divided roads white dashed lane
 * lines, a solid yellow line along the median (left) edge and a white one along the right; on
 * undivided main roads a yellow centre line; on lesser streets a dashed white one, or none; stop lines
 * and zebra crossings at traffic lights, zebras where the map has a crossing. Every dash is cut to its
 * own road's asphalt as it was finally laid, so none spills into a junction or onto another road.
 */
import type { TilePoint } from "../types";
import type { Layout, Rd } from "./layout";
import { area, intersect, type Poly, S, sampleAt } from "./poly";
import { bandQuad, clipTile, quadAt, type Surface } from "./surface";
import { C, H, painted } from "./style";

export interface Mark { p: Poly; colour: string; w: number }

interface Line { o: number; w: number; colour: string; dash: number; gap: number }

/** the lines along a piece (offsets to its right, m) */
function lines(rd: Rd, lod: 0 | 1): Line[] {
  const r = rd.r, st = rd.st, h = rd.h, out: Line[] = [];
  const major = st.paint === "full" || st.fast;
  if (lod === 1 && !(major || st.paint === "lanes")) return out;
  if (!painted(r)) return out;
  const n = Math.max(1, r.lanes), dash = st.fast ? 4 : 3, gap = st.fast ? 8 : 6;
  if (r.oneWay) {
    let lw = (r.width - 0.6) / n, right = h - 0.3;
    // (wider than its lanes: a hard shoulder on the right)
    if (lw > 4.4) { lw = 3.65; right = -h + 0.3 + n * lw; }
    if (major || rd.r.cls.endsWith("_link")) out.push({ o: -h + 0.3, w: 0.18, colour: C.yellow, dash: 0, gap: 0 });
    if (major && !rd.urban) out.push({ o: right, w: 0.18, colour: C.white, dash: 0, gap: 0 });
    for (let k = 1; k < n; k++) out.push({ o: -h + 0.3 + k * lw, w: 0.15, colour: C.white, dash, gap });
    return out;
  }
  // two ways
  if (st.paint === "centre" || (n < 2 && st.paint !== "full")) { if (r.width >= 5.5) out.push({ o: 0, w: 0.14, colour: C.white, dash: 3, gap: 5 }); return out; }
  out.push(major ? { o: 0, w: 0.18, colour: C.yellow, dash: 0, gap: 0 } : { o: 0, w: 0.15, colour: C.white, dash: 3, gap: 5 });
  const m = Math.floor(n / 2);
  if (m >= 2) {
    const lw = (h - 0.3) / m;
    for (let k = 1; k < m; k++) for (const sd of [-1, 1]) out.push({ o: sd * k * lw, w: 0.15, colour: C.white, dash, gap });
  }
  if (major && !rd.urban) for (const sd of [-1, 1]) out.push({ o: sd * (h - 0.3), w: 0.15, colour: C.white, dash: 0, gap: 0 });
  return out;
}

/** a bit of paint on the asphalt it's on, as that's drawn: at its height, and folded where it is */
function folded(q: Poly, on: Poly, put: (p: Poly) => void): void {
  const v = q.v, n = v.length / S, h = Array.from({ length: n }, (_, i) => sampleAt(on, v[i * S]!, v[i * S + 1]!, 2) + H.paint);
  let off = 0, bend = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    off = Math.max(off, Math.abs(h[i]! - v[i * S + 2]!));
    bend = Math.max(bend, Math.abs(sampleAt(on, (v[i * S]! + v[j * S]!) / 2, (v[i * S + 1]! + v[j * S + 1]!) / 2, 2) + H.paint - (h[i]! + h[j]!) / 2));
  }
  const at = (p: Poly, y: (k: number) => number): Poly => { const w = p.v.slice(); for (let i = 0; i < w.length; i += S) { const d = y(i) - w[i + 2]!; w[i + 2] = y(i); w[i + 3]! += d; } return { v: w, t: p.t }; };
  if (bend < 0.004) { put(off < 0.002 ? q : at(q, i => h[i / S]!)); return; }
  for (let k = 1; k + 1 < on.v.length / S; k++) {
    const tri: Poly = { v: [...on.v.slice(0, S), ...on.v.slice(k * S, (k + 2) * S)], t: [0, 0, 0] };
    if (area(tri) < 1e-4) continue;
    const r = intersect(q, tri);
    if (r) put(at(r, i => sampleAt(tri, r.v[i]!, r.v[i + 1]!, 2) + H.paint));
  }
}

export function buildPaint(lay: Layout, surf: Surface, lod: 0 | 1): Mark[] {
  const out: Mark[] = [];
  const lift = H.road + H.paint;
  /** a band of paint on piece rd from s0 to s1 (it may cross stations), o0 to o1 across, cut to the road as laid */
  const band = (rd: Rd, s0: number, s1: number, o0: number, o1: number, colour: string) => {
    const st = surf.stations[rd.idx]!;
    let i = quadAt(st, s0);
    while (i + 1 < st.s.length && st.s[i]! < s1) {
      const a = Math.max(s0, st.s[i]!), b = Math.min(s1, st.s[i + 1]!);
      if (b - a > 0.02) {
        const item = st.item[i]!;
        if (item >= 0 && !surf.items[item]!.junction) {
          const p = clipTile(bandQuad(st, i, a, b, o0, o1, rd.anchor, lift), 0);
          if (p) {
            const fr = surf.byItem[item]!;
            if (fr.length === 1 && surf.set.frags[fr[0]!]!.whole) folded(p, surf.set.frags[fr[0]!]!.p, q => out.push({ p: q, colour, w: o1 - o0 }));
            else for (const f of fr) { const a = surf.set.frags[f]!.p, q = intersect(p, a); if (q) folded(q, a, r => out.push({ p: r, colour, w: o1 - o0 })); }
          }
        }
      }
      i++;
    }
  };
  const range = (rd: Rd): [number, number] => {
    const [e0, e1] = rd.ends;
    return [e0.kind === "junction" ? e0.t : -e0.ext, e1.kind === "junction" ? rd.L - e1.t : rd.L + e1.ext];
  };
  // where the lines stop: at stop lines and zebras (worked out first, painted after the lines' gaps)
  const blocks = new Map<Rd, [number, number][]>();
  const block = (rd: Rd, p: number, q: number) => { const l = blocks.get(rd) ?? blocks.set(rd, []).get(rd)!; l.push([Math.min(p, q), Math.max(p, q)]); };
  const blocked = (rd: Rd, p: number, q: number) => (blocks.get(rd) ?? []).some(([u, v]) => u < q && v > p);
  const open = (rd: Rd, p: number, q: number): [number, number][] => {
    let out: [number, number][] = [[p, q]];
    for (const [u, v] of blocks.get(rd) ?? []) {
      const next: [number, number][] = [];
      for (const [a, b] of out) { if (v <= a || u >= b) { next.push([a, b]); continue; } if (u > a) next.push([a, u]); if (v < b) next.push([v, b]); }
      out = next;
    }
    return out;
  };

  // at junctions: stop lines (and in town a zebra) on the ways in, where there are lights or a stop sign
  const stops = lod ? [] : lay.tile.points.filter(p => p.kind === "stop" || p.kind === "give_way");
  for (const j of lod ? [] : lay.junctions) {
    const sig = j.node.signals;
    for (const arm of j.arms) {
      const rd = arm.rd, [a, b] = range(rd), h = rd.h;
      if (b - a < 10) continue;
      const sign = nearest(stops, j.x + lay.ox, j.z + lay.oz, 25);
      if (!sig && !sign) continue;
      // (which half comes in: traffic keeps right)
      let o0: number, o1: number;
      if (rd.r.oneWay) { if (arm.end === 0) continue; o0 = -h + 0.4; o1 = h - 0.4; }
      else if (arm.end === 1) { o0 = 0.15; o1 = h - 0.4; } else { o0 = -h + 0.4; o1 = -0.15; }
      const zebra = sig && (rd.urban || !rd.st.fast);
      const at = (d: number) => arm.end === 0 ? a + d : b - d;
      const ss = zebra ? 5.0 : 0.6;
      const [p, q] = [at(ss), at(ss + 0.45)].sort((x, y) => x - y) as [number, number];
      // (the lines stop at it)
      block(rd, Math.min(at(0), q), Math.max(at(0), p));
      block(rd, p - 0.25, q + 0.25);
      if (!sig && sign?.kind === "give_way") {
        // (a give-way line: dashes)
        for (let o = o0; o < o1 - 0.3; o += 1.2) band(rd, p, q, o, Math.min(o1, o + 0.6), C.white);
      } else band(rd, p, q, o0, o1, C.white);
      if (zebra) zebraAt(band, rd, at(2.4), -h + 0.4, h - 0.4);
    }
  }
  // zebras where the map has a crossing (along a piece, clear of its junctions)
  const crossings = lod ? [] : lay.tile.points.filter(p => p.kind === "crossing");
  for (const c of crossings) {
    const x = c.x - lay.ox, z = c.z - lay.oz;
    let best: { rd: Rd; s: number; d: number } | null = null;
    for (const rd of lay.rds) {
      if (rd.st.fast) continue;
      const b = boxOfRd(rd);
      if (x < b[0] - rd.h - 1 || x > b[2] + rd.h + 1 || z < b[1] - rd.h - 1 || z > b[3] + rd.h + 1) continue;
      for (let k = 0; k + 1 < rd.pts.length; k++) {
        const [ax, az] = rd.pts[k]!, [bx, bz] = rd.pts[k + 1]!, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = Math.hypot(ax + dx * t - x, az + dz * t - z);
        if (d < rd.h + 1 && (!best || d < best.d)) best = { rd, s: rd.len[k]! + t * Math.sqrt(l2), d };
      }
    }
    if (!best) continue;
    const [a, b] = range(best.rd);
    if (b - a < 6) continue;
    const zs = Math.max(a + 2, Math.min(b - 2, best.s));
    if (blocked(best.rd, zs - 2, zs + 2)) continue;
    zebraAt(band, best.rd, zs, -best.rd.h + 0.4, best.rd.h - 0.4);
    block(best.rd, zs - 1.85, zs + 1.85);
  }
  for (const rd of lay.rds) {
    const [a, b] = range(rd);
    if (b - a < 0.5) continue;
    for (const ln of lines(rd, lod)) {
      const o0 = ln.o - ln.w / 2, o1 = ln.o + ln.w / 2;
      if (!ln.dash) { for (const [p, q] of open(rd, a, b)) band(rd, p, q, o0, o1, ln.colour); continue; }
      // (in step with the band's own s, which runs on from tile to tile)
      const P = ln.dash + ln.gap, sa = a + rd.anchor, sb = b + rd.anchor;
      for (let s = Math.ceil(sa / P) * P; s < sb; s += P) {
        const d0 = Math.max(sa, s), d1 = Math.min(sb, s + ln.dash);
        if (d1 - d0 > 0.3) for (const [p, q] of open(rd, d0 - rd.anchor, d1 - rd.anchor)) if (q - p > 0.3) band(rd, p, q, o0, o1, ln.colour);
      }
    }
  }
  return out;
}

function zebraAt(band: (rd: Rd, s0: number, s1: number, o0: number, o1: number, colour: string) => void, rd: Rd, s: number, o0: number, o1: number): void {
  for (let o = o0; o + 0.5 <= o1 + 0.01; o += 1.0) band(rd, s - 1.6, s + 1.6, o, o + 0.5, C.white);
}

const rdBoxes = new WeakMap<Rd, [number, number, number, number]>();
function boxOfRd(rd: Rd): [number, number, number, number] {
  let b = rdBoxes.get(rd);
  if (!b) {
    b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, z] of rd.pts) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z); }
    rdBoxes.set(rd, b);
  }
  return b;
}

function nearest(pts: TilePoint[], x: number, z: number, r: number): TilePoint | null {
  let best: TilePoint | null = null, bd = r;
  for (const p of pts) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } }
  return best;
}

/**
 * The paint on the asphalt, as Kuwait paints it: on motorways and divided roads white dashed lane
 * lines, a solid yellow line along the median (left) edge and a white one along the right; on
 * undivided main roads a yellow centre line; on lesser streets a dashed white one, or none; across each
 * way into a junction a stop or a give-way line, and a zebra at traffic lights and at some side streets
 * (waysIn.ts), zebras where the map has a crossing; a solid centre line and an arrow in each lane on the
 * way up to a big junction, a yellow box in the middle of some; cat's eyes between a main road's lane
 * dashes; and speed humps in long residential streets, painted or not. Every bit is cut to its own road's
 * asphalt as it was finally laid, so none spills into a junction or onto another road.
 */
import type { TilePoint } from "../types";
import { Grid } from "./grid";
import type { Arm, Junction, Layout, Rd } from "./layout";
import { Seg } from "./layout";
import type { Finish } from "./meshes";
import { area, boxOf, intersect, type Poly, poly, S, sampleAt, Tag } from "./poly";
import { bandPoint, bandQuad, clipTile, quadAt, type Surface } from "./surface";
import { ageOf, C, H, hash, painted } from "./style";
import { STOP_BACK, STOP_BACK_ZEBRA, wayIn, ZEBRA_BACK } from "./waysIn";

/** `layer`: 1, a speed hump's own asphalt (else paint) */
export interface Mark { p: Poly; colour: string; w: number; finish?: Finish; layer?: number }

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

export function buildPaint(lay: Layout, surf: Surface, lod: 0 | 1, mobile = false): Mark[] {
  const out: Mark[] = [];
  /** paint's as old as its road, or fresher */
  const ages = new Map<Rd, Finish>();
  const aged = (rd: Rd): Finish => { let f = ages.get(rd); if (!f) ages.set(rd, f = { look: Math.max(1, Math.round(ageOf(rd.r, rd.inTown) * (0.45 + 0.6 * hash(rd.r.way ^ 0x2d1)))) }); return f; };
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
            if (fr.length === 1 && surf.set.frags[fr[0]!]!.whole) folded(p, surf.set.frags[fr[0]!]!.p, q => out.push({ p: q, colour, w: o1 - o0, finish: aged(rd) }));
            else for (const f of fr) { const a = surf.set.frags[f]!.p, q = intersect(p, a); if (q) folded(q, a, r => out.push({ p: r, colour, w: o1 - o0, finish: aged(rd) })); }
          }
        }
      }
      i++;
    }
  };
  /** a shape painted on a piece (convex, its corners s along and o across), cut to the road as laid */
  const shape = (rd: Rd, pts: readonly (readonly [number, number])[], colour: string) => {
    const st = surf.stations[rd.idx]!, corners = pts.map(([s, o]) => { const [x, z, y] = bandPoint(st, quadAt(st, s), s, o); return [x, z, y + lift, y, s + rd.anchor, 0]; });
    const p = clipTile(poly(corners, corners.map(() => Tag.X)), 0);
    if (!p) return;
    const s0 = Math.min(...pts.map(q => q[0])), s1 = Math.max(...pts.map(q => q[0]));
    for (let i = quadAt(st, s0); i + 1 < st.s.length && (st.s[i]! < s1 || i === quadAt(st, s0)); i++) {
      const item = st.item[i]!;
      if (item >= 0 && !surf.items[item]!.junction) for (const f of surf.byItem[item]!) { const a = surf.set.frags[f]!.p, q = intersect(p, a); if (q) folded(q, a, r => out.push({ p: r, colour, w: 0, finish: aged(rd) })); }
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
  const solid = new Map<Rd, [number, number][]>();
  // (the arrows once every line and zebra has its place)
  const later: (() => void)[] = [];
  for (const j of lod ? [] : lay.junctions) {
    const sign = nearest(stops, j.x + lay.ox, j.z + lay.oz, 25)?.kind as "stop" | "give_way" | undefined;
    for (const arm of j.arms) {
      const rd = arm.rd, [a, b] = range(rd), h = rd.h;
      if (b - a < 10) continue;
      const way = wayIn(j, arm, sign);
      if (!way.line) continue;
      // (which half comes in: traffic keeps right)
      let o0: number, o1: number;
      const into = !rd.r.oneWay || arm.end === 1;
      if (rd.r.oneWay) { o0 = -h + 0.4; o1 = h - 0.4; }
      else if (arm.end === 1) { o0 = 0.15; o1 = h - 0.4; } else { o0 = -h + 0.4; o1 = -0.15; }
      const at = (d: number) => arm.end === 0 ? a + d : b - d;
      const ss = way.zebra ? STOP_BACK_ZEBRA : STOP_BACK;
      const [p, q] = [at(ss), at(ss + 0.45)].sort((x, y) => x - y) as [number, number];
      if (into) {
        // (the lines stop at it)
        block(rd, Math.min(at(0), q), Math.max(at(0), p));
        block(rd, p - 0.25, q + 0.25);
        if (way.line === "give") {
          // (a give-way line: dashes)
          for (let o = o0; o < o1 - 0.3; o += 1.2) band(rd, p, q, o, Math.min(o1, o + 0.6), C.white);
        } else band(rd, p, q, o0, o1, C.white);
        // (nobody changes lane or overtakes on the last stretch up to it)
        const long = Math.min(way.lights ? 34 : 18, (b - a) * 0.4), from = at(ss), to = at(ss + long);
        (solid.get(rd) ?? solid.set(rd, []).get(rd)!).push([Math.min(from, to), Math.max(from, to)]);
        if (b - a > 40 && (way.lights || rd.st.rank <= 4.5)) for (const back of way.lights && b - a > 95 ? [9, 42] : [9]) later.push(() => arrows(j, arm, ss + back));
      } else if (way.zebra) block(rd, Math.min(at(0.6), at(4.2)), Math.max(at(0.6), at(4.2)));
      if (way.zebra) zebraAt(band, rd, at(ZEBRA_BACK), -h + 0.4, h - 0.4);
    }
    if (!mobile && j.node.signals && j.arms.length >= 3 && hash(j.node.id ^ 0x5b0c) < 0.5) box(j);
  }
  /** an arrow in each lane on the way in to a junction, `back` m before it: which ways there are to go from there */
  function arrows(j: Junction, arm: Arm, back: number): void {
    const rd = arm.rd, n = rd.r.oneWay ? Math.max(1, rd.r.lanes) : Math.floor(rd.r.lanes / 2);
    if (n < 2 && !(rd.r.oneWay && rd.st.rank <= 3.5)) return;
    const [a, b] = range(rd), e = arm.end, sg = e ? 1 : -1, tip = e ? b - back : a + back;
    if (blocked(rd, Math.min(tip, tip - 4.2 * sg), Math.max(tip, tip - 4.2 * sg))) return;
    const inn = rd.r.oneWay ? -rd.h + 0.3 : 0.1, lw = (rd.r.oneWay ? rd.r.width - 0.6 : rd.h - 0.4) / n;
    // (arm.d is the way out from the junction: straight on is against it. Right of the way in, for a driver: (d turned))
    let left = false, right = false, on = false;
    for (const o of j.arms) {
      if (o === arm || (o.rd.r.oneWay && o.end === 1) || o.rd === rd) continue;
      const dot = -(o.d[0] * arm.d[0] + o.d[1] * arm.d[1]), cross = -(arm.d[0] * o.d[1] - arm.d[1] * o.d[0]);
      if (dot > 0.6) on = true; else if (cross > 0) right = true; else left = true;
    }
    if (!on && !left && !right) return;
    for (let k = 0; k < n; k++) {
      // (lane 0 is by the middle of the road)
      const c = (inn + (k + 0.5) * lw) * (rd.r.oneWay ? 1 : sg);
      const turn = k === 0 && left ? -1 : k === n - 1 && right ? 1 : 0, also = on && turn !== 0 && (n === 2 || turn > 0);
      const P = (s: number, o: number) => [tip + s * sg, c + o * sg] as const, put = (...q: (readonly [number, number])[]) => shape(rd, q, C.white);
      if (turn === 0 || also) { put(P(-4, -0.09), P(-4, 0.09), P(-1.3, 0.09), P(-1.3, -0.09)); put(P(-1.3, -0.34), P(-1.3, 0.34), P(0, 0)); }
      if (turn) {
        const t = turn;
        if (!also) put(P(-4, -0.09), P(-4, 0.09), P(-2.1, 0.09), P(-2.1, -0.09));
        put(P(-2.6, 0.13 * t), P(-1.85, 0.46 * t), P(-1.62, 0.38 * t), P(-2.1, 0.1 * t));
        put(P(-2.15, 0.62 * t), P(-1.05, 0.42 * t), P(-1.35, 1.2 * t));
      }
    }
  }
  /** the wedge of asphalt between a road and the slip road that leaves it (or comes in to it), up to the kerb's nose: chevrons, their points to the traffic */
  function gores(j: Junction, out: Mark[]): void {
    const fork = j.arms.filter(a => a.rd.r.oneWay && !a.rd.r.roundabout && (a.rd.st.fast || a.rd.st.rank <= 3.5));
    if (fork.length < 3) return;
    let mine: number[] | null = null;
    for (const A of fork) for (const B of fork) {
      // (B to the right of A as seen from the node, both out of it or both in to it, hardly parting)
      if (A === B || A.end !== B.end || A.rd === B.rd) continue;
      const cross = A.d[0] * B.d[1] - A.d[1] * B.d[0], dot = A.d[0] * B.d[0] + A.d[1] * B.d[1];
      if (dot < 0.86 || cross <= 0.02) continue;
      const edge = (a: Arm, side: number, s: number): [number, number, number] | null => {
        const L = a.rd.L; if (s > L) return null;
        const st = surf.stations[a.rd.idx]!, q = a.end ? L - s : s;
        // (right of the way out of the node: a piece that ends here runs the other way)
        return bandPoint(st, quadAt(st, q), q, (a.end ? -side : side) * (a.rd.h - 0.15));
      };
      mine ??= surf.set.frags.flatMap((f, k) => surf.items[f.item]!.junction === j ? [k] : []);
      if (!mine.length) return;
      for (let s = 3; s < 60; s += 2.1) {
        const a = edge(A, 1, s), b = edge(B, -1, s), a2 = edge(A, 1, s + 0.7), b2 = edge(B, -1, s + 0.7);
        if (!a || !b || !a2 || !b2) break;
        const gx = b[0] - a[0], gz = b[1] - a[1], gap = gx * -A.d[1] + gz * A.d[0];
        if (gap < 0.5) continue;
        if (gap > 6) break;
        // (the two edges abreast of each other: else the bars would smear along the road)
        if (Math.abs(gx * A.d[0] + gz * A.d[1]) > gap * 0.4) continue;
        const up = gap * 0.35, m = (p: number[], q: number[]): number[] => [(p[0]! + q[0]!) / 2 - A.d[0] * up, (p[1]! + q[1]!) / 2 - A.d[1] * up, (p[2]! + q[2]!) / 2];
        const c = m(a, b), c2 = m(a2, b2), W = (p: number[]) => [p[0]!, p[1]!, p[2]! + lift, p[2]!, 0, 0];
        for (const quad of [[a, a2, c2, c], [c, c2, b2, b]]) {
          const p = clipTile(poly(quad.map(W), [Tag.X, Tag.X, Tag.X, Tag.X]), 0);
          if (p) for (const f of mine) { const g = surf.set.frags[f]!.p, q = intersect(p, g); if (q && area(q) > 0.02) folded(q, g, w => out.push({ p: w, colour: C.white, w: 0, finish: aged(A.rd) })); }
        }
      }
    }
  }
  /** a yellow box over the middle of a junction: nobody may stop in it */
  function box(j: Junction): void {
    const mine: number[] = [], r = Math.min(...j.arms.map(a => a.t)) + 0.5, R = Math.min(11, Math.max(5, r));
    for (const f of surf.set.near({ x0: j.x - R, z0: j.z - R, x1: j.x + R, z1: j.z + R })) if (surf.items[surf.set.frags[f]!.item]!.junction === j) mine.push(f);
    if (!mine.length || r < 4) return;
    const d = j.arms[0]!.d, line = (u0: number, v0: number, u1: number, v1: number, w: number) => {
      const l = Math.hypot(u1 - u0, v1 - v0), nu = -(v1 - v0) / l * w / 2, nv = (u1 - u0) / l * w / 2, W = (u: number, v: number) => { const x = j.x + d[0] * u - d[1] * v, z = j.z + d[1] * u + d[0] * v; return [x, z, j.y + lift, j.y, 0, 0]; };
      const p = clipTile(poly([W(u0 + nu, v0 + nv), W(u1 + nu, v1 + nv), W(u1 - nu, v1 - nv), W(u0 - nu, v0 - nv)], [Tag.X, Tag.X, Tag.X, Tag.X]), 0);
      if (p) for (const f of mine) { const a = surf.set.frags[f]!.p, q = intersect(p, a); if (q) folded(q, a, r => out.push({ p: r, colour: C.yellow, w: 0, finish: aged(j.arms[0]!.rd) })); }
    };
    for (const [a, b, c, e] of [[-R, -R, R, -R], [R, -R, R, R], [R, R, -R, R], [-R, R, -R, -R]] as const) line(a, b, c, e, 0.18);
    for (let k = -R * 2 + 2; k < R * 2 - 1; k += 2.2) { const m = R - Math.abs(k), c = k / 2; if (m < 0) { const h = (R * 2 - Math.abs(k)) / 2; line(c - h, c + h, c + h, c - h, 0.12); line(c - h, -c - h, c + h, -c + h, 0.12); } else { const h = (R * 2 - Math.abs(k)) / 2; line(c - h, c + h, c + h, c - h, 0.12); line(c - h, -c - h, c + h, -c + h, 0.12); } }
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
  for (const f of later) f();
  // (the lines stop at a hump)
  if (!lod) for (const rd of lay.rds) humps(rd, surf, range(rd), (s0, s1) => blocked(rd, s0, s1), out).forEach(([p, q]) => block(rd, p - 0.05, q + 0.05));
  for (const rd of lay.rds) {
    const [a, b] = range(rd);
    if (b - a < 0.5) continue;
    for (const ln of lines(rd, lod)) {
      const o0 = ln.o - ln.w / 2, o1 = ln.o + ln.w / 2;
      if (!ln.dash) { for (const [p, q] of open(rd, a, b)) band(rd, p, q, o0, o1, ln.colour); continue; }
      // (solid up to the junctions)
      const held = solid.get(rd) ?? [];
      for (const [p, q] of held) for (const [u, v] of open(rd, p, q)) if (v - u > 0.3) band(rd, u, v, o0, o1, ln.colour);
      // (cat's eyes between the dashes)
      const studs = !lod && !mobile && rd.st.rank <= 2.5 && ln.gap >= 5;
      // (in step with the band's own s, which runs on from tile to tile)
      const P = ln.dash + ln.gap, sa = a + rd.anchor, sb = b + rd.anchor;
      for (let s = Math.ceil(sa / P) * P; s < sb; s += P) {
        const d0 = Math.max(sa, s), d1 = Math.min(sb, s + ln.dash);
        if (d1 - d0 > 0.3) for (const [p, q] of open(rd, d0 - rd.anchor, d1 - rd.anchor)) if (q - p > 0.3 && !held.some(([u, v]) => u < q && v > p)) band(rd, p, q, o0, o1, ln.colour);
        const eye = s + ln.dash + ln.gap / 2 - rd.anchor, odd = Math.round(s / P) % 2 !== 0;
        if (studs && odd && eye > a + 1 && eye < b - 1 && !blocked(rd, eye - 1, eye + 1)) band(rd, eye - 0.06, eye + 0.06, ln.o - 0.07, ln.o + 0.07, "#ffffff");
      }
    }
  }
  // (the chevrons last, where nothing else is painted)
  if (!lod) {
    const wedges: Mark[] = [];
    for (const j of lay.junctions) gores(j, wedges);
    if (wedges.length) {
      const g = new Grid(8), laid = out.filter(m => m.layer !== 1);
      laid.forEach((m, k) => g.add(k, boxOf(m.p)));
      const hit: number[] = [];
      for (const m of wedges) if (!g.query(boxOf(m.p), hit).some(k => { const q = intersect(m.p, laid[k]!.p); return !!q && area(q) > 0.005; })) { g.add(laid.push(m) - 1, boxOf(m.p)); out.push(m); }
    }
  }
  return out;
}

/** a hump's rise and fall along the road, its flat top, how high it is, m */
const HUMP_UP = 1.0, HUMP_TOP = 0.7, HUMP_HIGH = 0.07;
/** the speed humps of a residential street that's long enough to be driven down fast */
function humps(rd: Rd, surf: Surface, [a, b]: [number, number], blocked: (s0: number, s1: number) => boolean, out: Mark[]): [number, number][] {
  const laid: [number, number][] = [];
  const own = hash(rd.r.way ^ 0x1f37), st = surf.stations[rd.idx]!, len = HUMP_UP * 2 + HUMP_TOP;
  if (rd.r.cls !== "residential" || !rd.urban || rd.r.oneWay || rd.r.bridge || own > 0.4 || b - a < 95) return laid;
  const finish: Finish = { look: 1 + Math.floor(own * 25) }, striped = hash(rd.r.way ^ 0x99) < 0.6, n = Math.max(1, Math.round((b - a) / 130));
  for (let k = 0; k < n; k++) {
    let s = a + (b - a) * (k + 0.5) / n;
    // (within one straight stretch, on the ground, all its width there)
    const i = quadAt(st, s), s0 = st.s[i]!, s1 = st.s[i + 1]!, item = st.item[i]!, fr = item >= 0 ? surf.byItem[item]! : [];
    if (s1 - s0 < len + 0.6 || fr.length !== 1 || !surf.set.frags[fr[0]!]!.whole || surf.items[item]!.seg !== Seg.Ground) continue;
    s = Math.max(s0 + 0.3, Math.min(s1 - len - 0.3, s - len / 2));
    if (blocked(s - 1, s + len + 1)) continue;
    laid.push([s, s + len]);
    const at = [s, s + HUMP_UP, s + HUMP_UP + HUMP_TOP, s + len], up = [0.004, HUMP_HIGH, HUMP_HIGH, 0.004], h = rd.h - 0.35;
    const put = (q: number, o0: number, o1: number, more: number, colour: string, layer: number, w: number) => {
      const p = bandQuad(st, i, at[q]!, at[q + 1]!, o0, o1, rd.anchor, H.road + more);
      if (!p) return;
      for (let v = 0; v < p.v.length; v += S) p.v[v + 2]! += Math.abs(p.v[v + 4]! - rd.anchor - at[q]!) < Math.abs(p.v[v + 4]! - rd.anchor - at[q + 1]!) ? up[q]! : up[q + 1]!;
      const c = clipTile(p, 0);
      if (c) out.push({ p: c, colour, w, layer, finish });
    };
    for (let q = 0; q < 3; q++) put(q, -h, h, 0, "#47474a", 1, 0);
    if (striped) for (const q of [0, 2]) for (let o = -h, c = 0; o < h - 0.2; o += 0.6, c++) if (c % 2 === (q ? 1 : 0)) put(q, o, Math.min(h, o + 0.6), H.paint, C.yellow, 2, 0.6);
  }
  return laid;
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

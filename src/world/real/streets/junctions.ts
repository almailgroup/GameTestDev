/**
 * A junction's asphalt as one piece: the ground its roads cover between them (each arm out to where its
 * own ribbon starts, the short pieces between a cluster's nodes), its corners rounded: the kerb's curve
 * from one street round into the next, a median's nose, the tip where a slip road leaves. What the roads
 * go round is left open (a triangle between a street and its slip roads: a traffic island).
 *
 * The roads' edges are taken as their ribbons have them, bends and all; each is cut where another road
 * covers it, what's left is joined end to end into outlines, and the outlines' corners are curved, inward
 * or outward, before it's all cut into triangles. So the kerb along it is one line with no corner in it.
 */
import * as THREE from "three";
import { clean, type Fine, len2, roundOff, type V } from "./curves";
import type { Junction, Rd } from "./layout";
import { boxOf, type Box, clipHalf, convexParts, inside, poly, type Poly, S, sampleAt, segmentInside, Tag } from "./poly";
import { H } from "./style";
import { bandPoint, type Stations } from "./surface";

/** a kerb turns no more than this at one point round the outside of a bend */
const STEP = 10 * Math.PI / 180;
/** a traffic island's corners' radius, m */
const ISLAND = 1.2;
/** the smallest hole worth leaving open: how wide, m (a smaller one's paved over) */
const HOLE = 3;
/** how far its surface may lie from its roads' own heights, m */
const STRAY = 0.2;
/** … and the squares it's cut into where it lies further, m */
const CELL = 5;

/** what an edge of a piece is: inside the junction, an open side, or across an arm where its ribbon starts */
const IN = Tag.X, SIDE = Tag.K, ACROSS = Tag.O;

/** the outlines are the same near by and far off, only their curves aren't: kept as long as the tile's plan is */
const kept = new WeakMap<Junction, V[][] | null>();

/** the junction's surface in convex pieces (their edges tagged K along its kerbs), or null if its outline can't be made out */
export function junctionShape(j: Junction, all: Stations[], fine: Fine): Poly[] | null {
  let loops = kept.get(j);
  if (loops === undefined) kept.set(j, loops = traced(j, all));
  if (!loops) return null;
  // (the outermost, and what's open inside it)
  const outer: { v: V[]; a: number }[] = [], holes: V[][] = [];
  for (const v of loops) {
    let a = 0, l = 0;
    for (let i = 0, k = v.length - 1; i < v.length; k = i++) { a += (v[k]!.x * v[i]!.z - v[i]!.x * v[k]!.z) / 2; l += len2(v[i]!.x - v[k]!.x, v[i]!.z - v[k]!.z); }
    if (a > 0.3 && a * 4 / l > 0.3) outer.push({ v, a });
    // (across its middle, about: a long thin one by its width; and the ground four roads leave at the middle of their crossing is driven over, turning left)
    else if (a < 0 && -a * 4 / (l || 1) > HOLE && corners(v) !== 4) holes.push(v);
  }
  if (!outer.length) return null;
  // (service roads have no kerbs to see it by)
  const few = j.arms.every(a => a.rd.r.cls === "service") ? 1 : fine;
  const tidy = (v: V[], most: number) => { const c = roundOff(v, few, (a, b) => Math.min(most, a?.st.radius ?? 5, b?.st.radius ?? 5)); return simple(c) ? c : simple(v) ? v : null; };
  const out: Poly[] = [], inner = holes.map(v => tidy(v, ISLAND)).filter((v): v is V[] => !!v);
  if (inner.length < holes.length) return null;
  for (const { v: raw } of outer) {
    const v = tidy(raw, Infinity);
    if (!v) return null;
    const mine = inner.filter(h => within(v, h[0]!.x, h[0]!.z));
    for (const h of mine) for (const p of h) if (!within(v, p.x, p.z)) return null;
    fill(v, mine, out);
  }
  return strays(out, j, all) ? shaped(out, j, all) : out;
}

/**
 * Does the piece lie well under or over the roads it joins? (Triangles go straight across from one edge to
 * another: where ramps of different heights run together over a long way they'd cut through the ground, which
 * keeps to the roads.)
 */
function strays(tris: Poly[], j: Junction, all: Stations[]): boolean {
  const boxes = tris.map(boxOf);
  const off = (rd: Rd, s0: number, s1: number) => {
    const st = all[rd.idx]!;
    for (let i = 0; i < st.s.length; i++) {
      if (st.s[i]! < s0 || st.s[i]! > s1) continue;
      const x = st.x[i]!, z = st.z[i]!, k = tris.findIndex((t, q) => x >= boxes[q]!.x0 && x <= boxes[q]!.x1 && z >= boxes[q]!.z0 && z <= boxes[q]!.z1 && inside(t, x, z, -1e-3));
      if (k >= 0 && Math.abs(sampleAt(tris[k]!, x, z, 2) - H.road - st.y[i]!) > STRAY) return true;
    }
    return false;
  };
  return j.arms.some(a => a.end ? off(a.rd, a.rd.L - a.t, a.rd.L) : off(a.rd, 0, a.t)) || j.inner.some(rd => off(rd, 0, rd.L));
}

/**
 * The same piece cut into squares, each of their corners at the height of the road it's nearest to (a little of the
 * others' too, so two roads at different heights run into each other): what the ground under it goes by. Its outline
 * keeps its own points, and their heights.
 */
function shaped(tris: Poly[], j: Junction, all: Stations[]): Poly[] {
  const roads = [...new Set([...j.arms.map(a => a.rd), ...j.inner])].map(rd => all[rd.idx]!);
  const height = (x: number, z: number): number => {
    let sum = 0, y = 0;
    for (const st of roads) {
      let best = Infinity, at = 0;
      for (let i = 0; i + 1 < st.s.length; i++) {
        const dx = st.x[i + 1]! - st.x[i]!, dz = st.z[i + 1]! - st.z[i]!, px = x - st.x[i]!, pz = z - st.z[i]!, t = Math.max(0, Math.min(1, (px * dx + pz * dz) / (dx * dx + dz * dz || 1)));
        const d = (px - dx * t) ** 2 + (pz - dz * t) ** 2;
        if (d < best) { best = d; at = st.y[i]! + (st.y[i + 1]! - st.y[i]!) * t; }
      }
      const w = (best + 1) ** -3;
      sum += w; y += at * w;
    }
    return y / sum + H.road;
  };
  const out: Poly[] = [];
  for (const p of tris) {
    const b = boxOf(p), v = p.v, n = v.length / S;
    // (a point on the outline stays on its line: it's what the kerbs, and the ribbons beside it, go by)
    const inner = (x: number, z: number) => {
      for (let i = 0; i < n; i++) {
        const k = (i + 1) % n, ax = v[i * S]!, az = v[i * S + 1]!, bx = v[k * S]!, bz = v[k * S + 1]!;
        if (len2(x - ax, z - az) < 1e-6) return false;
        if (p.t[i] !== IN && Math.abs((bx - ax) * (z - az) - (bz - az) * (x - ax)) < 1e-6 * len2(bx - ax, bz - az)) return false;
      }
      return true;
    };
    for (let i = Math.floor(b.x0 / CELL); i * CELL < b.x1; i++) {
      let q = clipHalf(p, 1, 0, -i * CELL, IN);
      q &&= clipHalf(q, -1, 0, (i + 1) * CELL, IN);
      for (let k = Math.floor(b.z0 / CELL); q && k * CELL < b.z1; k++) {
        let c = clipHalf(q, 0, 1, -k * CELL, IN);
        c &&= clipHalf(c, 0, -1, (k + 1) * CELL, IN);
        if (!c) continue;
        const corners: number[][] = [];
        for (let o = 0; o < c.v.length; o += S) { const x = c.v[o]!, z = c.v[o + 1]!, y = inner(x, z) ? height(x, z) : c.v[o + 2]!; corners.push([x, z, y, y, 0, 0]); }
        const r = poly(corners, [...c.t]);
        if (r) out.push(r);
      }
    }
  }
  return out;
}

/** how many corners an outline has (35° or more) */
const corners = (v: V[]): number => v.reduce((n, b, i) => {
  const a = v[(i + v.length - 1) % v.length]!, c = v[(i + 1) % v.length]!;
  return n + (Math.abs(Math.atan2(cross(a, b, c), (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z))) > 0.6 ? 1 : 0);
}, 0);

/** the outlines of what a junction's roads cover between them, as they come (null if they don't close) */
function traced(j: Junction, all: Stations[]): V[][] | null {
  const parts: { p: Poly; rd: Rd; box: Box }[] = [];
  const add = (p: Poly | null, rd: Rd) => { if (p) for (const q of convexParts(p)) parts.push({ p: q, rd, box: boxOf(q) }); };
  // the arms' stubs and the inner pieces, quad by quad
  const ribbon = (rd: Rd, s0: number, s1: number, tag0: number, tag1: number) => {
    const st = all[rd.idx]!, n = st.s.length;
    let any = false;
    for (let i = 0; i + 1 < n; i++) {
      const a = st.s[i]!, b = st.s[i + 1]!;
      if (a < s0 - 0.06 || b > s1 + 0.06) continue;
      const c = [bandPoint(st, i, a, -rd.h), bandPoint(st, i, b, -rd.h), bandPoint(st, i, b, rd.h), bandPoint(st, i, a, rd.h)].map(([x, z, y]) => [x, z, y, y, 0, 0]);
      add(poly(c, [SIDE, b > s1 - 0.06 ? tag1 : IN, SIDE, a < s0 + 0.06 ? tag0 : IN]), rd);
      any = true;
    }
    return any;
  };
  for (const a of j.arms) {
    const rd = a.rd, whole = a.t > rd.L - 0.06, far = whole && rd.ends[a.end ? 0 : 1].kind === "dead" ? SIDE : ACROSS;
    if (!(a.end ? ribbon(rd, rd.L - a.t, rd.L, far, SIDE) : ribbon(rd, 0, a.t, SIDE, far))) return null;
  }
  for (const rd of j.inner) ribbon(rd, 0, rd.L, SIDE, SIDE);
  // round each node, where two roads next to each other turn away from one another: the outside of a bend, filled round to its width
  for (const w of wedges(j, all)) add(w.p, w.rd);
  return outlines(parts);
}

/** an arm or an inner piece's end at a node: the way it goes out, and its two edges there: `l` a quarter turn on (the way angles grow), `r` a quarter turn back */
interface Spoke { rd: Rd; th: number; l: [number, number, number]; r: [number, number, number] }

function wedges(j: Junction, all: Stations[]): { p: Poly | null; rd: Rd }[] {
  const at: { x: number; z: number; y: number; s: Spoke[] }[] = [], out: { p: Poly | null; rd: Rd }[] = [];
  const spoke = (rd: Rd, end: 0 | 1) => {
    const st = all[rd.idx]!, n = rd.pts.length, m = st.s.length;
    const o = end ? rd.pts[n - 1]! : rd.pts[0]!, q = end ? rd.pts[n - 2]! : rd.pts[1]!, i = end ? m - 2 : 0, s = end ? rd.L : 0;
    const L = bandPoint(st, i, s, end ? -rd.h : rd.h), R = bandPoint(st, i, s, end ? rd.h : -rd.h);
    let g = at.find(a => Math.abs(a.x - o[0]) < 0.02 && Math.abs(a.z - o[1]) < 0.02);
    if (!g) at.push(g = { x: o[0], z: o[1], y: L[2], s: [] });
    g.s.push({ rd, th: Math.atan2(q[1] - o[1], q[0] - o[0]), l: L, r: R });
  };
  for (const a of j.arms) spoke(a.rd, a.end);
  for (const rd of j.inner) { spoke(rd, 0); spoke(rd, 1); }
  for (const g of at) {
    if (g.s.length < 2) continue;
    // (any two of them: a narrow one between doesn't reach out as far as they do)
    for (const A of g.s) for (const B of g.s) {
      if (A === B) continue;
      let al = B.th - A.th;
      while (al <= 0) al += Math.PI * 2;
      if (al < Math.PI + 0.02 || al > Math.PI * 1.75) continue;
      const a0 = Math.atan2(A.l[1] - g.z, A.l[0] - g.x), r0 = len2(A.l[0] - g.x, A.l[1] - g.z), r1 = len2(B.r[0] - g.x, B.r[1] - g.z);
      let span = Math.atan2(B.r[1] - g.z, B.r[0] - g.x) - a0;
      while (span < 0) span += Math.PI * 2;
      if (span < 0.02 || span > Math.PI) continue;
      const k = Math.max(1, Math.ceil(span / STEP)), P = (q: number) => { const f = q / k, r = r0 + (r1 - r0) * f; return q === 0 ? A.l : q === k ? B.r : [g.x + Math.cos(a0 + span * f) * r, g.z + Math.sin(a0 + span * f) * r, g.y]; };
      const c = [[g.x, g.z, g.y, g.y, 0, 0]], tags: number[] = [IN];
      for (let q = 0; q <= k; q++) { const [x, z, y] = P(q) as [number, number, number]; c.push([x, z, y, y, 0, 0]); tags.push(q < k ? SIDE : IN); }
      out.push({ p: poly(c, tags), rd: A.rd });
    }
  }
  return out;
}

/** an edge of the outline: from one point to another (what it encloses on its left) */
interface Edge { a: number; b: number; across: boolean; rd: Rd }
/** points nearer than this are one, and an edge passing this near a point passes through it, m */
const SNAP = 0.012;

/**
 * The outlines of what some pieces cover together (what's enclosed on the left): their sides, cut
 * wherever two meet or cross, less every stretch another piece covers, joined end to end. Null if they
 * don't close.
 */
function outlines(parts: { p: Poly; rd: Rd; box: Box }[]): V[][] | null {
  const px: number[] = [], pz: number[] = [], py: number[] = [], sh: number[] = [];
  const point = (x: number, z: number, y: number): number => {
    for (let i = 0; i < px.length; i++) if (Math.abs(px[i]! - x) < SNAP && Math.abs(pz[i]! - z) < SNAP) { py[i] = (py[i]! * sh[i]! + y) / (sh[i]! + 1); sh[i]!++; return i; }
    px.push(x); pz.push(z); py.push(y); sh.push(1);
    return px.length - 1;
  };
  /** is a line from (x0, z0) to (x1, z1) all in a piece other than `own`? */
  const covered = (own: number, x0: number, z0: number, x1: number, z1: number): boolean => {
    const lo = Math.min(x0, x1), hi = Math.max(x0, x1), l2 = Math.min(z0, z1), h2 = Math.max(z0, z1);
    for (let o = 0; o < parts.length; o++) {
      const q = parts[o]!.box;
      if (o === own || q.x0 > lo || q.x1 < hi || q.z0 > l2 || q.z1 < h2) continue;
      // (a hair over its edge is in it: two pieces side by side leave nothing between them)
      const r = segmentInside(parts[o]!.p, x0, z0, x1, z1, -5e-4);
      if (r && r[0] < 1e-6 && r[1] > 1 - 1e-6) return true;
    }
    return false;
  };
  /** (an edge is looked at a little way outside it) */
  const OUT = 0.003;
  const raw: { ax: number; az: number; ay: number; bx: number; bz: number; by: number; x0: number; x1: number; z0: number; z1: number; own: number; across: boolean }[] = [];
  parts.forEach(({ p }, own) => {
    const v = p.v, n = v.length / S;
    for (let k = 0; k < n; k++) {
      const tag = p.t[k]!;
      if (tag !== SIDE && tag !== ACROSS) continue;
      const m = (k + 1) % n, ax = v[k * S]!, az = v[k * S + 1]!, bx = v[m * S]!, bz = v[m * S + 1]!;
      const l = len2(bx - ax, bz - az), ox = (bz - az) / l * OUT, oz = -(bx - ax) / l * OUT;
      if (l < 1e-6 || covered(own, ax + ox, az + oz, bx + ox, bz + oz)) continue;
      raw.push({ ax, az, ay: v[k * S + 2]!, bx, bz, by: v[m * S + 2]!, x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz), own, across: tag === ACROSS });
    }
  });
  // (each cut where any other meets it: then every stretch is covered all along or not at all, its middle says which)
  const E: Edge[] = [];
  for (const e of raw) {
    const dx = e.bx - e.ax, dz = e.bz - e.az, l = len2(dx, dz), at: number[] = [0, 1];
    // (its own ends are there already)
    const cut = (t: number) => { if (t * l > SNAP && (1 - t) * l > SNAP) { let k = at.length; at.push(1); while (at[k - 1]! > t) { at[k] = at[k - 1]!; k--; } at[k] = t; } };
    const x0 = e.x0 - SNAP, x1 = e.x1 + SNAP, z0 = e.z0 - SNAP, z1 = e.z1 + SNAP;
    for (const f of raw) {
      if (f.x1 < x0 || f.x0 > x1 || f.z1 < z0 || f.z0 > z1 || f === e) continue;
      const da = (dx * (f.az - e.az) - dz * (f.ax - e.ax)) / l, db = (dx * (f.bz - e.az) - dz * (f.bx - e.ax)) / l;
      if (Math.abs(da) < SNAP) cut(((f.ax - e.ax) * dx + (f.az - e.az) * dz) / (l * l));
      if (Math.abs(db) < SNAP) cut(((f.bx - e.ax) * dx + (f.bz - e.az) * dz) / (l * l));
      if (da * db < 0) { const g = da / (da - db); cut(((f.ax + (f.bx - f.ax) * g - e.ax) * dx + (f.az + (f.bz - f.az) * g - e.az) * dz) / (l * l)); }
    }
    let from = -1, fx = 0, fz = 0;
    for (const t of at) {
      const x = e.ax + dx * t, z = e.az + dz * t, to = point(x, z, e.ay + (e.by - e.ay) * t);
      if (to === from) continue;
      if (from >= 0) { const mx = (fx + x) / 2 + dz / l * OUT, mz = (fz + z) / 2 - dx / l * OUT; if (!covered(e.own, mx, mz, mx, mz)) E.push({ a: from, b: to, across: e.across, rd: parts[e.own]!.rd }); }
      from = to; fx = x; fz = z;
    }
  }
  // (two along the same line: one, or none where they're back to back)
  const from = new Map<number, Edge[]>();
  for (const e of E) {
    const back = from.get(e.b)?.findIndex(f => f.b === e.a) ?? -1;
    if (back >= 0) { from.get(e.b)!.splice(back, 1); continue; }
    const l = from.get(e.a);
    if (!l) from.set(e.a, [e]);
    else { const same = l.find(f => f.b === e.b); if (same) same.across &&= e.across; else l.push(e); }
  }
  const out: V[][] = [];
  for (const l of from.values()) while (l.length) {
    const run: Edge[] = [];
    let e = l.pop()!;
    const start = e.a;
    for (;;) {
      run.push(e);
      if (e.b === start) break;
      let next = from.get(e.b);
      if (!next?.length) {
        // (a stretch too short to be sure of is missing: across to the nearest that goes on)
        let d = 0.3, to = len2(px[start]! - px[e.b]!, pz[start]! - pz[e.b]!) < d ? start : -1;
        if (to >= 0) d = len2(px[start]! - px[e.b]!, pz[start]! - pz[e.b]!);
        for (const [k, l] of from) if (l.length && len2(px[k]! - px[e.b]!, pz[k]! - pz[e.b]!) < d) { d = len2(px[k]! - px[e.b]!, pz[k]! - pz[e.b]!); to = k; }
        if (to < 0) { if (length(run) > 0.6) return null; run.length = 0; break; }
        run.push(e = { a: e.b, b: to, across: false, rd: e.rd });
        if (to === start) break;
        next = from.get(to)!;
      }
      // (where two outlines touch: the way that turns most to the right, so each stays its own)
      let best = 0;
      if (next.length > 1) {
        let most = Infinity;
        next.forEach((f, i) => { const ux = px[e.b]! - px[e.a]!, uz = pz[e.b]! - pz[e.a]!, vx = px[f.b]! - px[f.a]!, vz = pz[f.b]! - pz[f.a]!, t = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz); if (t < most) { most = t; best = i; } });
      }
      e = next.splice(best, 1)[0]!;
    }
    if (run.length > 2) out.push(run.map(f => ({ x: px[f.a]!, z: pz[f.a]!, y: py[f.a]!, across: f.across, rd: f.rd })));
  }
  function length(r: Edge[]): number { return r.reduce((s, f) => s + len2(px[f.b]! - px[f.a]!, pz[f.b]! - pz[f.a]!), 0); }
  return out.map(clean).filter(v => v.length > 2);
}

const cross = (a: V, b: V, c: V) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);

/** does an outline never cross itself? */
function simple(v: V[]): boolean {
  const n = v.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const a = v[i]!, b = v[(i + 1) % n]!, x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), z0 = Math.min(a.z, b.z), z1 = Math.max(a.z, b.z);
    for (let k = i + 2; k < n; k++) {
      if (i === 0 && k === n - 1) continue;
      const c = v[k]!, d = v[(k + 1) % n]!;
      if ((c.x < x0 && d.x < x0) || (c.x > x1 && d.x > x1) || (c.z < z0 && d.z < z0) || (c.z > z1 && d.z > z1)) continue;
      const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
      if (((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9))) return false;
    }
  }
  return true;
}

function within(v: V[], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, k = v.length - 1; i < v.length; k = i++) {
    const a = v[i]!, b = v[k]!;
    if ((a.z > z) !== (b.z > z) && x < (b.x - a.x) * (z - a.z) / (b.z - a.z) + a.x) c = !c;
  }
  return c;
}

/** an outline (and the holes in it) cut into convex pieces: triangles, those joined that make a convex piece together (fewer to lay, and to cut against each other) */
function fill(v: V[], holes: V[][], out: Poly[]): void {
  const vec = (q: V[]) => q.map(p => new THREE.Vector2(p.x, p.z)), pts = [v, ...holes].flat(), N = pts.length;
  // (each point's next, and what the edge to it is)
  const next: number[] = [];
  let at = 0;
  for (const q of [v, ...holes]) { q.forEach((_, i) => next.push(at + (i + 1) % q.length)); at += q.length; }
  // (which piece has the edge from one point to another: a table, points across)
  const pieces: (number[] | null)[] = [], own = new Int32Array(N * N).fill(-1), edges: number[] = [];
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(vec(v), holes.map(vec)) as [number, number, number][]) {
    const t = cross(pts[a]!, pts[b]!, pts[c]!) < 0 ? [a, c, b] : [a, b, c];
    for (let i = 0; i < 3; i++) { const k = t[i]! * N + t[(i + 1) % 3]!; own[k] = pieces.length; edges.push(k); }
    pieces.push(t);
  }
  for (const k of edges) {
    // (over each line between two triangles: joined, if both its ends stay corners that turn left)
    const b = k % N, a = (k - b) / N, i0 = own[k]!, q0 = own[b * N + a]!;
    if (a > b || q0 < 0 || q0 === i0) continue;
    const P = pieces[i0]!, Q = pieces[q0]!, i = P.indexOf(a), j = Q.indexOf(b), n = P.length, m = Q.length;
    if (cross(pts[P[(i + n - 1) % n]!]!, pts[a]!, pts[Q[(j + 2) % m]!]!) < 1e-4 || cross(pts[Q[(j + m - 1) % m]!]!, pts[b]!, pts[P[(i + 2) % n]!]!) < 1e-4) continue;
    const all: number[] = [];
    for (let q = 1; q <= n; q++) all.push(P[(i + q) % n]!);
    for (let q = 2; q < m; q++) all.push(Q[(j + q) % m]!);
    pieces[i0] = all; pieces[q0] = null;
    for (let q = 0; q < m; q++) own[Q[q]! * N + Q[(q + 1) % m]!] = i0;
  }
  for (const t of pieces) {
    if (!t) continue;
    const p = poly(t.map(q => { const p = pts[q]!; return [p.x, p.z, p.y + H.road, p.y + H.road, 0, 0]; }), t.map((a, i) => next[a] === t[(i + 1) % t.length] && !pts[a]!.across ? Tag.K : Tag.X));
    if (p) out.push(p);
  }
}

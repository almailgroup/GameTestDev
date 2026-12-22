/**
 * Failaka's houses as they've stood since 1990: the island was emptied in the invasion, shelled and used
 * for target practice, and its people were never moved back. Bare rooms behind holes where the windows
 * and doors were, render fallen off the blockwork, bullet holes, the roof's edge and the yards' walls
 * broken down, rubble at the foot. Nobody lives in them: no gates, cars, tanks, lamps or lit windows.
 */
import { triangulate, type Geo, type P2, type Paint } from "./mesh";
import type { Plan } from "./plan";
import { openingsOf } from "./specs";
import { Layer } from "./textures";

/** what of the tile's drawing it needs (draw.ts's Ctx) */
export interface RuinCtx {
  readonly g: Geo;
  readonly ox: number;
  readonly oz: number;
  readonly lod: 0 | 1 | 2;
  readonly env: { ground(x: number, z: number): number; mobile: boolean };
  box(cx: number, y0: number, cz: number, hx: number, hz: number, y1: number, yaw: number): void;
}

const COATS = ["#c8b692", "#bcab8c", "#cabda4", "#b39f7e", "#c2ab86", "#b9b1a0"] as const, HOLLOW = "#231f1b", BLOCK = "#a39c8e";
const rnd = (seed: number) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const darker = (c: string, k: number) => `#${[1, 3, 5].map(q => Math.round(parseInt(c.slice(q, q + 2), 16) * k).toString(16).padStart(2, "0")).join("")}`;

interface Hole { u0: number; u1: number; y0: number; y1: number; torn: boolean }

/** draws the ruin of a house; `paint` and `solid` are draw.ts's own (a cached paint; an outline's solids) */
export function ruin(c: RuinCtx, p: Plan, paint: (col: string, o?: Omit<Paint, "col">) => Paint, solid: (ring: P2[], y0: number, y1: number) => void, roofDrop: number): void {
  if (c.lod === 2) return;
  const g = c.g, r = rnd(p.b.seed * 2246822519 + 31), col = COATS[p.b.seed % COATS.length]!, coat = paint(col, { layer: Layer.Stucco }), damp = paint(darker(col, 0.74), { layer: Layer.Stucco }), hollow = paint(HOLLOW), blocks = paint(BLOCK, { layer: Layer.Blocks }), n = p.ring.length;
  const floor = (s: number) => p.f0 + (s ? p.gh + (s - 1) * p.sh : 0), storeys = p.ann ? p.levels - 1 : p.levels, full = Math.max(1, Math.min(storeys, Math.round((p.top - p.f0 - p.gh) / p.sh) + 1));
  // (how badly it was shot at)
  const hard = r() < 0.3 ? 1 : 0.35;
  const stain = paint(darker(col, 0.85), { layer: Layer.Stucco }), inner = paint(darker(col, 0.7), { layer: Layer.Stucco });
  let torn = false, way: P2 | null = null;
  let shots = c.env.mobile ? 24 : Math.round(40 + hard * 60);
  for (let k = 0; k < n; k++) {
    const a = p.ring[k]!, b = p.ring[(k + 1) % n]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.05) continue;
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, nx = -uz, nz = ux, yaw = Math.atan2(-uz, ux);
    const P = (u: number, y: number, o = 0): [number, number, number] => [a[0] + ux * u + nx * o, y, a[1] + uz * u + nz * o];
    const face = (u0: number, u1: number, y0: number, y1: number, pt: Paint, o = 0) => { if (u1 - u0 > 0.01 && y1 - y0 > 0.01) g.quad(P(u0, y0, o), P(u1, y0, o), P(u1, y1, o), P(u0, y1, o), [nx, 0, nz], pt); };
    if (c.lod === 1) face(0, L, p.foot, p.top + p.para * 0.5, coat);
    const front = k === p.front;
    for (let s = 0; s < full; s++) {
      const y0 = floor(s), y1 = s === full - 1 ? p.top : floor(s + 1), lo = s ? y0 : p.foot, holes = openingsOf((s ? p.high : p.low)[k]!, s, y1 - y0).filter(o => o.u0 > 0.1 && o.u1 < L - 0.1 && o.u1 > o.u0).sort((q, w) => q.u0 - w.u0);
      // (the way in: the front's middle opening, down to the floor)
      if (front && !s && holes.length) { const o = holes.find(q => q.door) ?? holes[Math.floor(holes.length / 2)]!; way = [a[0] + ux * (o.u0 + o.u1) / 2, a[1] + uz * (o.u0 + o.u1) / 2]; }
      if (front && !s && holes.length && !holes.some(o => o.door)) { const o = holes[Math.floor(holes.length / 2)]!, m = (o.u0 + o.u1) / 2, h = Math.min(0.6, (o.u1 - o.u0) / 2); o.u0 = m - h; o.u1 = m + h; o.y0 = 0.02; o.y1 = 2.25; }
      if (c.lod === 1) { for (const o of holes) face(o.u0, o.u1, y0 + o.y0, Math.min(y1 - 0.1, y0 + o.y1), hollow, 0.05); continue; }
      const block = (u0: number, u1: number) => { if (u1 - u0 < 0.05) return; const m = P((u0 + u1) / 2, 0, -0.17); c.box(m[0], p.foot, m[2], (u1 - u0) / 2, 0.17, p.top + p.para * 0.5, yaw); };
      let from = 0;
      const wall = (u0: number, u1: number, from: number, to: number) => { face(u0, u1, Math.max(from, y0), to, inner, -0.34); const m = p.f0 + 0.4; const a = u0 - 0.01, b = u1 + 0.01; if (from < m && to > m) { face(a, b, from, m, damp); face(a, b, m, to, coat); } else face(a, b, from, to, from < m ? damp : coat); };
      const clear: [number, number][] = [];
      let at = 0;
      // (a shell went in here: a ragged gap in the wall)
      const gaps: Hole[] = holes.map(o => ({ u0: o.u0, u1: o.u1, y0: o.y0, y1: o.y1, torn: false }));
      if (!torn && r() < 0.16) {
        for (let i = 0; i <= gaps.length; i++) { const from = i ? gaps[i - 1]!.u1 : 0, to = i < gaps.length ? gaps[i]!.u0 : L; if (to - from > 2.9) { const m = from + (to - from) * (0.42 + r() * 0.16), w = 0.75 + r() * 0.5; gaps.splice(i, 0, { u0: m - w, u1: m + w, y0: s ? 0.25 : 0.15 + r() * 0.5, y1: 2 + r() * 0.5, torn: true }); torn = true; break; } }
      }
      for (const o of gaps) {
        if (o.u0 < at) continue;
        const h0 = y0 + o.y0, h1 = Math.min(y1 - 0.1, y0 + o.y1), deep = 0.34;
        wall(at, o.u0, lo, y1); clear.push([at, o.u0]);
        wall(o.u0, o.u1, lo, h0); wall(o.u0, o.u1, h1, y1);
        // (some were bricked up since)
        const shut = !o.torn && r() < 0.1;
        g.quad(P(o.u0, h0, -deep), P(o.u0, h0), P(o.u0, h1), P(o.u0, h1, -deep), [ux, 0, uz], blocks); g.quad(P(o.u1, h0), P(o.u1, h0, -deep), P(o.u1, h1, -deep), P(o.u1, h1), [-ux, 0, -uz], blocks);
        g.quad(P(o.u0, h0), P(o.u0, h0, -deep), P(o.u1, h0, -deep), P(o.u1, h0), [0, 1, 0], damp); g.quad(P(o.u0, h1, -deep), P(o.u0, h1), P(o.u1, h1), P(o.u1, h1, -deep), [0, -1, 0], damp);
        if (shut) face(o.u0, o.u1, h0, h1, blocks, -0.14);
        if (o.torn) for (const [e, t] of [[0, 1], [1, 1], [0, 0], [1, 0]] as const) for (let i = 0; i < 3; i++) { const w = 0.16 + r() * 0.42, h = (h1 - h0) / 3, q = t ? P(e ? o.u1 - w / 2 : o.u0 + w / 2, 0, -deep / 2 + 0.01) : P(o.u0 + (o.u1 - o.u0) * (i + 0.5) / 3, 0, -deep / 2 + 0.01); if (t) g.box(q[0], h0 + h * i, q[2], w, h * (0.7 + r() * 0.3), deep - 0.06, yaw, blocks); else g.box(q[0], e ? h1 - w * 0.6 : h0, q[2], (o.u1 - o.u0) / 3.2, w * 0.6, deep - 0.06, yaw, blocks); }
        // (what you'd bump into: a sill, not a doorway)
        if (!s && o.y0 < 0.1 && !shut) { block(from, o.u0); from = o.u1; }
        at = o.u1;
      }
      wall(at, L, lo, y1); clear.push([at, L]);
      if (!s) block(from, L);
      // rain and dust down the wall from the roof's edge and the sills
      for (let i = 0; i < (front ? 5 : 2); i++) { const w = 0.12 + r() * 0.4, u = 0.2 + r() * (L - 0.6 - w), h = 0.5 + r() * (y1 - y0) * 0.45; if (!gaps.some(o => u < o.u1 + 0.05 && u + w > o.u0 - 0.05)) face(u, u + w, y1 - h, y1 - 0.02, stain, 0.018); }
      for (const o of gaps) if (!o.torn && o.y0 > 0.5 && r() < 0.6) for (const u of [o.u0, o.u1 - 0.22]) face(u, u + 0.16 + r() * 0.12, Math.max(lo + 0.1, y0 + o.y0 - 0.4 - r() * 0.7), y0 + o.y0 - 0.03, stain, 0.018);
      // render fallen off the blockwork, in patches where the wall's whole
      for (const [u0, u1] of clear) {
        const w = u1 - u0;
        if (w < 0.9 || r() > (front ? 0.55 : 0.32)) continue;
        const R = Math.min(w * 0.44, 0.45 + r() * 0.8), u = u0 + R + r() * Math.max(0, w - 2 * R), y = y0 + R * 0.7 + 0.1 + r() * Math.max(0, y1 - y0 - R * 1.6), q: [number, number, number][] = [];
        for (let i = 0; i < 8; i++) { const f = i / 8 * Math.PI * 2, e = R * (0.42 + r() * 0.56); q.push(P(u + Math.cos(f) * e, Math.max(lo + 0.02, y + Math.sin(f) * e * 0.9), 0.014)); }
        for (let i = 1; i < 7; i += 2) g.quad(q[0]!, q[i]!, q[i + 1]!, q[Math.min(7, i + 2)]!, [nx, 0, nz], blocks);
      }
      // the bullet holes: bursts of them round a window or across a wall
      const bursts = front ? 2 + Math.round(hard * 3) : 1 + Math.round(r() * 2 * hard);
      for (let e = 0; e < bursts && shots > 0; e++) {
        const cu = r() * L, cy = y0 + 0.6 + r() * (y1 - y0 - 1), len = 5 + Math.floor(r() * 9), slope = (r() - 0.5) * 0.5;
        for (let i = 0; i < len && shots > 0; i++) {
          const u = cu + (i - len / 2) * (0.16 + r() * 0.24), y = cy + (i - len / 2) * 0.2 * slope + (r() - 0.5) * 0.7, z = 0.035 + r() * r() * 0.09;
          if (u < 0.2 || u > L - 0.2 || y < p.f0 + 0.2 || y > y1 - 0.2 || holes.some(o => u > o.u0 - 0.16 && u < o.u1 + 0.16 && y > y0 + o.y0 - 0.16 && y < y0 + o.y1 + 0.16)) continue;
          shots--;
          const f = r() * 1.5, C = Math.cos(f), S = Math.sin(f), mark = (R: number, o: number, pt: Paint) => g.quad(P(u - C * R, y - S * R, o), P(u + S * R * 0.9, y - C * R * 0.9, o), P(u + C * R * 1.1, y + S * R * 1.1, o), P(u - S * R, y + C * R, o), [nx, 0, nz], pt);
          if (z > 0.06) mark(z * 1.9, 0.022, blocks);
          mark(z, 0.03, hollow);
        }
      }
    }
    if (c.lod === 1) continue;
    // the roof's edge, broken down in places
    let up = p.para;
    for (let u = 0; u < L - 0.05;) {
      const w = Math.min(L - u, 0.7 + r() * 1.7), q = P(u + w / 2, 0, -0.12);
      if (r() < 0.45) up = r() < 0.55 ? p.para : r() < 0.4 ? 0 : p.para * r();
      if (up > 0.06) g.box(q[0], p.top - roofDrop, q[2], w, up + roofDrop, 0.24, yaw, coat);
      u += w;
    }
    // what came down
    if (!c.env.mobile) for (let i = 0; i < (front ? 7 : 3); i++) { const q = P(r() * L, 0, 0.3 + r() * 1.5), z = 0.16 + r() * 0.36; g.box(q[0], c.env.ground(q[0] + c.ox, q[2] + c.oz) - 0.08, q[2], z, z * 0.7, z * 0.7, r() * 3, r() < 0.6 ? blocks : damp); }
  }
  const roof = paint("#a59a86", { layer: Layer.Concrete });
  const tris = triangulate(p.ring);
  // (a shell came through the roof of half of them: a ragged hole with the sky in it, what it brought down lying under it)
  const q = rnd(p.b.seed * 31 + 7), hole = q() < 0.55 ? shellHole(p.ring, q) : null, lid = p.top - roofDrop;
  if (!hole) g.flat(p.ring, tris, lid, roof);
  else if (c.lod === 1) { g.flat(p.ring, tris, lid, roof); g.flat(hole.ring, triangulate(hole.ring), lid + 0.05, hollow); }
  else {
    g.flat([...p.ring, ...hole.ring], triangulate(p.ring, [hole.ring]), lid, roof);
    const m = hole.ring.length;
    for (let i = 0; i < m; i++) {
      const a = hole.ring[i]!, b = hole.ring[(i + 1) % m]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = hole.x - (a[0] + b[0]) / 2, nz = hole.z - (a[1] + b[1]) / 2, l = Math.hypot(nx, nz) || 1;
      if (L < 0.05) continue;
      const y1 = lid, y0 = lid - 0.24, f = (b[0] - a[0]) * nz - (b[1] - a[1]) * nx > 0 ? [b, a] as const : [a, b] as const;
      g.quad([f[0][0], y0, f[0][1]], [f[1][0], y0, f[1][1]], [f[1][0], y1, f[1][1]], [f[0][0], y1, f[0][1]], [nx / l, 0, nz / l], blocks);
      // (a bar or two of the slab's steel left bent across it)
      if (q() < 0.5) g.box(a[0] + nx / l * 0.3, lid - 0.14, a[1] + nz / l * 0.3, 0.03, 0.03, 0.5 + q() * 0.7, Math.atan2(nx, nz) + (q() - 0.5) * 0.7, hollow);
    }
    const down = floor(full - 1);
    for (let i = 0; i < 13; i++) { const f = q() * 7, e = Math.sqrt(q()) * hole.r * 1.1, z = 0.2 + q() * 0.55; g.box(hole.x + Math.cos(f) * e, down - 0.05, hole.z + Math.sin(f) * e, z, 0.12 + q() * 0.42, z * (0.6 + q() * 0.6), q() * 3, i % 3 ? blocks : damp); }
  }
  if (c.lod === 0) {
    rooms(c, p, q, way, full, floor, lid, inner);
    // (bare rooms inside: the floor, the storey over it)
    g.flat(p.ring, tris, p.f0, damp);
    for (let s = 1; s < full; s++) g.flat(p.ring, tris, floor(s), roof);
    solid(p.ring, p.foot, p.f0); solid(p.ring, p.top - 0.2, p.top);
  }
  if (p.lot && c.lod === 0) yardWalls(c, p, r, coat, blocks);
}

/** where a shell came through a roof: a ragged ring clear of the outline's edges, its middle and size; null where there's no room */
function shellHole(ring: P2[], q: () => number): { x: number; z: number; r: number; ring: P2[] } | null {
  const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  for (let i = 0; i < 12; i++) {
    const x = x0 + (x1 - x0) * (0.2 + q() * 0.6), z = z0 + (z1 - z0) * (0.2 + q() * 0.6), r = 0.8 + q() * 1.3;
    if (!within(x, z, ring) || edgeTo(x, z, ring) < r * 1.25 + 0.5) continue;
    return { x, z, r, ring: Array.from({ length: 9 }, (_, j) => { const a = j / 9 * Math.PI * 2, e = r * (0.62 + q() * 0.6); return [x + Math.cos(a) * e, z + Math.sin(a) * e] as P2; }) };
  }
  return null;
}
const within = (x: number, z: number, r: P2[]): boolean => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i]!, b = r[j]!; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const edgeTo = (x: number, z: number, r: P2[]): number => r.reduce((m, a, i) => { const b = r[(i + 1) % r.length]!, dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.min(m, Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z)); }, Infinity);

/** the walls that parted its rooms: one across behind the front rooms, one or two back from it, each with its doorway; some broken down */
function rooms(c: RuinCtx, p: Plan, q: () => number, way: P2 | null, full: number, floor: (s: number) => number, lid: number, inner: Paint): void {
  const n = p.ring.length, a = p.ring[p.front] ?? p.ring[0]!, b = p.ring[(p.front + 1) % n] ?? p.ring[1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
  // (the front's own frame: along it, and in from it)
  const U = (v: P2) => (v[0] - a[0]) * ux + (v[1] - a[1]) * uz, V = (v: P2) => (v[0] - a[0]) * uz - (v[1] - a[1]) * ux, us = p.ring.map(U), vs = p.ring.map(V), sg = Math.abs(Math.max(...vs)) > Math.abs(Math.min(...vs)) ? 1 : -1;
  const deep = Math.max(...vs.map(v => v * sg)), u0 = Math.min(...us), u1 = Math.max(...us), mid = deep * (0.42 + q() * 0.14);
  if (deep < 6 || u1 - u0 < 6) return;
  const at = (u: number, v: number): P2 => [a[0] + ux * u + uz * v * sg, a[1] + uz * u - ux * v * sg];
  /** a wall from s0 to s1 along a line (`f`: a point of it), cut to the outline, with a doorway */
  const wall = (f: (t: number) => P2, t0: number, t1: number, yaw: number, s: number, clear: number | null) => {
    const y0 = floor(s), y1 = s === full - 1 ? lid - 0.24 : floor(s + 1) - 0.02, ins: number[] = [];
    for (let t = t0; t <= t1; t += 0.25) { const m = f(t); if (within(m[0], m[1], p.ring) && edgeTo(m[0], m[1], p.ring) > 0.36) ins.push(t); }
    if (ins.length < 8) return;
    const A = ins[0]!, B = ins[ins.length - 1]!, D = Math.max(A + 0.2, Math.min(B - 1.3, clear ?? A + 0.7 + q() * Math.max(0, B - A - 2.4)));
    const piece = (s0: number, s1: number, lo: number, hi: number) => { if (s1 - s0 < 0.12 || hi - lo < 0.05) return; const m = f((s0 + s1) / 2); c.g.box(m[0], lo, m[1], s1 - s0, hi - lo, 0.17, yaw, inner); if (!s) c.box(m[0], lo, m[1], (s1 - s0) / 2, 0.09, hi, yaw); };
    piece(A, D, y0, y1); piece(D, Math.min(B, D + 1.1), y0 + 2.1, y1);
    // (the far end of some of them down to a stump)
    if (q() < 0.4 && B - D > 2.6) { const e = B - 0.8 - q() * 0.8; piece(D + 1.1, e, y0, y1); piece(e, B, y0, y0 + 0.4 + q() * 1.2); } else piece(D + 1.1, B, y0, y1);
  };
  const along = Math.atan2(-uz, ux);
  for (let s = 0; s < full; s++) {
    // (the doorway in line with the way in, so there's a view right through)
    const door = way && !s ? U(way) - 0.55 : null;
    wall(t => at(t, mid), u0, u1, along, s, door);
    const w = u1 - u0;
    for (const k of w > 11 ? [0.3, 0.68] : [q() < 0.5 ? 0.36 : 0.64]) {
      const u = u0 + w * (k + (q() - 0.5) * 0.06);
      wall(t => at(u, t), mid + 0.09, deep, along + Math.PI / 2, s, null);
      if (way && Math.abs(U(way) - u) > 1.4 && q() < 0.7) wall(t => at(u, t), 0, mid - 0.09, along + Math.PI / 2, s, null);
    }
  }
}

/** the yard's walls as far as they still stand: whole, half down, or a line of blocks; the gate's gone */
function yardWalls(c: RuinCtx, p: Plan, r: () => number, coat: Paint, blocks: Paint): void {
  const lot = p.lot!, H = 1.9 + r() * 0.5, off = (x: number, z: number) => p.ring.some((a, k) => { const b = p.ring[(k + 1) % p.ring.length]!, dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) < 0.6; });
  let h = H;
  for (let k = 0; k < lot.length; k++) {
    const a = lot[k]!, b = lot[(k + 1) % lot.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 2.4)), yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]), gate = k === Math.max(0, p.gate) ? Math.floor(n * (0.3 + r() * 0.4)) : -9;
    if (L < 0.6) continue;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, g = c.env.ground(x + c.ox, z + c.oz);
      if (r() < 0.4) h = r() < 0.5 ? H : r() < 0.45 ? 0 : 0.3 + r() * (H - 0.5);
      if (i === gate || i === gate + 1 || off(x, z)) continue;
      if (h < 0.1) { if (r() < 0.6) c.g.box(x + (r() - 0.5) * 0.5, g - 0.1, z + (r() - 0.5) * 0.5, 0.5, 0.34, 0.4, r() * 3, blocks); continue; }
      c.g.box(x, g - 0.35, z, L / n + 0.01, h + 0.35, 0.2, yaw, h < H * 0.8 ? blocks : coat);
      c.box(x, g - 0.35, z, L / n / 2, 0.13, g + h, yaw);
    }
  }
}

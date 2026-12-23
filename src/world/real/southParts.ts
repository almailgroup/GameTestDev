/**
 * Parts shared by the southern landmarks and Seif Palace (siteSouth.ts, siteSeif.ts, siteAhmadi.ts):
 * walls built along an outline with rows of real arches in them, swallow-tailed battlements, turned
 * shapes (domes, urns), roofs, paving over an outline, and what stands about in courts (café tables,
 * urns of cycads, bollards on their chains, hedges, dancing water).
 *
 * An outline here is a ring of points in the site's own frame, anticlockwise as seen from above (down
 * its west side, along its south, up its east), so each edge's outside is on the right going along it.
 */
import * as THREE from "three";
import { rng, type Grain, type Kit, type Shape } from "../kit/Kit";
import { inRing, ringFill, ringSolids } from "../kit/lib/malls";
import type { Life } from "../kit/lib/places";
import type { P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";
import { hang, laid, upQuad, upTri } from "./siteBuildersExtra";
import { plantJet } from "../env/Jets";

export type V3 = [number, number, number];
type Opt = Shape & { both?: boolean };
export const TAU = Math.PI * 2;

// ---- walls and arches -----------------------------------------------------------------------------------

/** draw on the wall from a to b, standing at y: in `fn` x runs from 0 at a to the wall's length at b, and +z is out of it */
export function onWall(k: Kit, a: P2, b: P2, y: number, fn: (len: number) => void): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
  if (L < 0.05) return;
  k.place(a[0], y, a[1], Math.atan2(-dz, dx), () => fn(L));
}
/** `onWall` for a face too long to build in one go: `fn`'s steps are run in its frame, one for each step of the generator returned */
export function* onWallSteps(k: Kit, a: P2, b: P2, y: number, fn: (len: number) => Iterator<unknown>): Generator<void, void, unknown> {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  yield* k.steps(a[0], y, a[1], Math.atan2(-dz, dx), fn(Math.hypot(dx, dz)));
}
/** each edge of a ring in turn (its outside +z) */
export function eachEdge(k: Kit, r: readonly P2[], y: number, fn: (len: number, i: number) => void, only?: (i: number) => boolean): void {
  for (let i = 0; i < r.length; i++) if (!only || only(i)) onWall(k, r[i]!, r[(i + 1) % r.length]!, y, L => fn(L, i));
}
/** an axis-aligned rectangle as a ring */
export const box4 = (x0: number, z0: number, x1: number, z1: number): P2[] => [[x0, z0], [x0, z1], [x1, z1], [x1, z0]];

export type ArchKind = "round" | "pointed" | "segment" | "flat";
/** an arch's curve over an opening `w` wide: [x from its middle, height over its springing], left to right */
export function archCurve(kind: ArchKind, w: number, seg: number): P2[] {
  const h = w / 2, out: P2[] = [];
  if (kind === "flat") return [[-h, 0], [h, 0]];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg * 2 - 1;
    if (kind === "round") { const a = Math.PI * (1 - i / seg); out.push([Math.cos(a) * h, Math.sin(a) * h]); }
    // (a flat arc of a circle rising a fifth of its width)
    else if (kind === "segment") { const rise = w * 0.2, R = (h * h + rise * rise) / (2 * rise); out.push([t * h, Math.sqrt(R * R - t * t * h * h) - (R - rise)]); }
    // (two arcs meeting in a point: each struck from beyond the middle)
    else { const e = w * 0.16, R = h + e, x = Math.abs(t) * h; out.push([t * h, Math.sqrt(Math.max(0, R * R - (x + e) * (x + e)))]); }
  }
  return out;
}
/** how high an arch rises over its springing */
export const archRise = (kind: ArchKind, w: number): number => Math.max(...archCurve(kind, w, 8).map(p => p[1]));

export interface ArchRow {
  /** openings in the row */
  n: number;
  /** an opening's width, its sill over the row's foot (0: a doorway), and where its arch springs from */
  w: number; sill?: number; spring: number;
  kind: ArchKind;
  /** how deep it's set (what's at the back: `back`), or `open`: through a wall that thick */
  deep?: number;
  open?: boolean;
  back?: string; night?: number; gloss?: number;
  /** its surround: how wide, what of, how far it stands out */
  trim?: number; trimCol?: string; out?: number;
  /** a glazing bar down the middle and across the springing */
  bars?: string;
  seg?: number;
  /** which of the row's openings (the others are plain wall) */
  only?: (i: number) => boolean;
  /** floodlit after dark: how bright (0 … 1) */
  glow?: number;
  /** its piers aren't solid (an open row's are, unless told not) */
  soft?: boolean;
  /** what the wall's made of (kit/Kit.ts) */
  grain?: Grain;
}
/**
 * A length of wall looking +z, from (x0, y0) to (x1, y1) on z = 0, with a row of `n` arched openings cut
 * in it: the wall round them, and (nearer) their reveals and surrounds.
 */
export function archWall(k: Kit, x0: number, x1: number, y0: number, y1: number, col: string, o: ArchRow): void {
  const bw = (x1 - x0) / o.n, deep = o.deep ?? 0.5, seg = o.seg ?? 6, sill = y0 + (o.sill ?? 0), spring = y0 + o.spring, curve = archCurve(o.kind, o.w, seg), lit: Shape | undefined = o.glow || o.grain ? { night: o.glow, grain: o.grain } : undefined, cut: Shape | undefined = o.glow || o.grain ? { night: o.glow ? o.glow * 2 : undefined, grain: o.grain } : undefined, side: Shape | undefined = o.grain ? { grain: o.grain } : undefined;
  const face = (ax: number, ay: number, bx: number, by: number): void => {
    if (bx - ax < 0.01 || by - ay < 0.01) return;
    // (a hair wide of its ends, so no light shows at the joints)
    const e = 0.012, p = Math.max(x0, ax - e), q = Math.min(x1, bx + e);
    k.quad([p, ay, 0], [q, ay, 0], [q, by, 0], [p, by, 0], col, lit);
    if (o.open) k.quad([q, ay, -deep], [p, ay, -deep], [p, by, -deep], [q, by, -deep], col, lit);
  };
  k.lod(0);
  let from = x0;
  const pier = (a: number, b: number): void => { if (o.open && !o.soft && b - a > 0.05) k.solid((a + b) / 2, -deep / 2, b - a, deep, y0, y1); };
  for (let i = 0; i < o.n; i++) {
    if (o.only && !o.only(i)) continue;
    const m = x0 + (i + 0.5) * bw, l = m - o.w / 2, r = m + o.w / 2;
    face(from, y0, l, y1);
    pier(from, l);
    from = r;
    if (sill > y0 + 0.01) face(l, y0, r, sill);
    for (let j = 0; j + 1 < curve.length; j++) {
      const p = curve[j]!, q = curve[j + 1]!, a: P2 = [m + p[0], spring + p[1]], b: P2 = [m + q[0], spring + q[1]];
      k.quad([a[0], a[1], 0], [b[0], b[1], 0], [b[0], y1, 0], [a[0], y1, 0], col, lit);
      if (o.open) {
        k.quad([b[0], b[1], -deep], [a[0], a[1], -deep], [a[0], y1, -deep], [b[0], y1, -deep], col, lit);
        k.quad([b[0], b[1], 0], [a[0], a[1], 0], [a[0], a[1], -deep], [b[0], b[1], -deep], col, cut);
      }
    }
    if (o.open) {
      k.quad([l, y0, 0], [l, y0, -deep], [l, spring, -deep], [l, spring, 0], col, side);
      k.quad([r, y0, -deep], [r, y0, 0], [r, spring, 0], [r, spring, -deep], col, side);
    } else {
      // (what's at the back of it: one sheet behind the wall, as tall as the arch)
      const top = Math.min(y1 - 0.02, spring + archRise(o.kind, o.w) + 0.02);
      k.quad([l, sill, -deep], [r, sill, -deep], [r, top, -deep], [l, top, -deep], o.back ?? "#2a3036", { night: o.night ?? 0, gloss: o.gloss ?? 0.5 });
      k.lod(1);
      k.quad([l, sill, 0], [l, sill, -deep], [l, spring, -deep], [l, spring, 0], col, side);
      k.quad([r, sill, -deep], [r, sill, 0], [r, spring, 0], [r, spring, -deep], col, side);
      for (let j = 0; j + 1 < curve.length; j++) {
        const p = curve[j]!, q = curve[j + 1]!;
        k.quad([m + q[0], spring + q[1], 0], [m + p[0], spring + p[1], 0], [m + p[0], spring + p[1], -deep], [m + q[0], spring + q[1], -deep], col);
      }
      if (sill > y0 + 0.01) k.quad([l, sill, 0], [r, sill, 0], [r, sill, -deep], [l, sill, -deep], col);
      if (o.bars) {
        k.box(m, sill, -deep + 0.05, 0.09, top - sill - 0.05, 0.06, o.bars);
        k.box(m, spring - 0.05, -deep + 0.05, o.w, 0.1, 0.07, o.bars);
      }
      k.lod(0);
    }
    if (o.trim) {
      k.lod(1);
      const t = o.trim, z = o.out ?? 0.08, tc = o.trimCol ?? "#efe6d3", s = (o.w / 2 + t) / (o.w / 2);
      for (const e of [-1, 1]) k.box(m + e * (o.w / 2 + t / 2), sill, z / 2, t, spring - sill, z, tc);
      for (let j = 0; j + 1 < curve.length; j++) {
        const p = curve[j]!, q = curve[j + 1]!, P: P2 = [p[0] * s, p[1] * s + (o.kind === "segment" ? t * 0.9 : 0)], Q: P2 = [q[0] * s, q[1] * s + (o.kind === "segment" ? t * 0.9 : 0)];
        k.quad([m + p[0], spring + p[1], z], [m + q[0], spring + q[1], z], [m + Q[0], spring + Q[1], z], [m + P[0], spring + P[1], z], tc);
        k.quad([m + P[0], spring + P[1], z], [m + Q[0], spring + Q[1], z], [m + Q[0], spring + Q[1], 0], [m + P[0], spring + P[1], 0], tc);
      }
      k.lod(0);
    }
  }
  face(from, y0, x1, y1);
  pier(from, x1);
}

/** the top of a wall `L` long looking +z: merlons, swallow-tailed or (`house`) rising to a point with their edges and the gaps' floors in `edge`, `w` wide and `h` high, a gap between each */
export function merlons(k: Kit, L: number, y: number, col: string, o: { w?: number; h?: number; gap?: number; t?: number; edge?: string; grain?: Grain; house?: boolean } = {}): void {
  const g: Shape | undefined = o.grain ? { grain: o.grain } : undefined, w = o.w ?? 0.9, h = o.h ?? 1.0, t = o.t ?? 0.35, n = Math.max(1, Math.round(L / (w + (o.gap ?? 0.5)))), step = L / n;
  k.lod(0);
  k.box(L / 2, y, -t / 2, L, h * 0.3, t, col, g);
  k.lod(1);
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) * step - w / 2, b = a + w, m = a + w / 2, lo = y + h * 0.3, hi = y + h, dip = y + h * 0.72;
    if (o.house) {
      // (a gable end of brick: square to its shoulders, then up to a point; white down its sides, over its slopes and along the gap's floor)
      const sh = y + h * 0.74, e = o.edge ?? col;
      k.quad([a, lo, 0], [b, lo, 0], [b, sh, 0], [a, sh, 0], col, g); k.tri([a, sh, 0], [b, sh, 0], [m, hi, 0], col, g);
      k.quad([b, lo, -t], [a, lo, -t], [a, sh, -t], [b, sh, -t], col, g); k.tri([b, sh, -t], [a, sh, -t], [m, hi, -t], col, g);
      k.quad([a, lo, -t], [a, lo, 0], [a, sh, 0], [a, sh, -t], e); k.quad([b, lo, 0], [b, lo, -t], [b, sh, -t], [b, sh, 0], e);
      k.quad([a, sh, 0], [m, hi, 0], [m, hi, -t], [a, sh, -t], e); k.quad([m, hi, 0], [b, sh, 0], [b, sh, -t], [m, hi, -t], e);
      if (o.edge) {
        k.lod(2);
        const f = 0.02, n2 = 0.07; // (the edging as it shows from the front)
        k.quad([a, lo, f], [a + n2, lo, f], [a + n2, sh, f], [a, sh, f], e); k.quad([b - n2, lo, f], [b, lo, f], [b, sh, f], [b - n2, sh, f], e);
        k.quad([a, sh - 0.02, f], [a + n2, sh - 0.05, f], [m, hi - 0.1, f], [m, hi, f], e); k.quad([m, hi, f], [m, hi - 0.1, f], [b - n2, sh - 0.05, f], [b, sh - 0.02, f], e);
        if (i + 1 < n) k.quad([b, lo - n2, f], [b + step - w, lo - n2, f], [b + step - w, lo, f], [b, lo, f], e);
        k.lod(1);
      }
      continue;
    }
    k.quad([a, lo, 0], [m, lo, 0], [m, dip, 0], [a, hi, 0], col, g);
    k.quad([m, lo, 0], [b, lo, 0], [b, hi, 0], [m, dip, 0], col, g);
    k.quad([m, lo, -t], [a, lo, -t], [a, hi, -t], [m, dip, -t], col, g);
    k.quad([b, lo, -t], [m, lo, -t], [m, dip, -t], [b, hi, -t], col, g);
    k.quad([a, lo, -t], [a, lo, 0], [a, hi, 0], [a, hi, -t], col, g);
    k.quad([b, lo, 0], [b, lo, -t], [b, hi, -t], [b, hi, 0], col, g);
    const cap = o.edge ?? col;
    k.quad([a, hi, 0], [m, dip, 0], [m, dip, -t], [a, hi, -t], cap);
    k.quad([m, dip, 0], [b, hi, 0], [b, hi, -t], [m, dip, -t], cap);
  }
}

/** a coping along a wall's top looking +z: `h` high, standing `out` proud and `back` over the roof behind */
export function coping(k: Kit, L: number, y: number, col: string, h = 0.35, out = 0.15, back = 0.5, o?: Shape): void {
  k.box(L / 2, y, (out - back) / 2, L + out * 2, h, out + back, col, o);
}

/** plain walls round a ring from y0 to y1 */
export function ringWall(k: Kit, r: readonly P2[], y0: number, y1: number, col: string, o?: Opt, only?: (i: number) => boolean): void {
  eachEdge(k, r, 0, L => k.quad([0, y0, 0], [L, y0, 0], [L, y1, 0], [0, y1, 0], col, o), only);
}
/** the skirt under a floor at y: down the outside of its ring to `lo` */
export function plinth(k: Kit, r: readonly P2[], y: number, lo: number, col: string, o?: Shape): void { ringWall(k, r, lo, y, col, o); }

/** a floor over a ring: its top at y, its edge down to `lo`, walked on */
export function deck(k: Kit, r: readonly P2[], y: number, lo: number, col: string, edge = col, grain?: Grain): void {
  k.lod(0);
  ringFill(k, r, y, col, grain ? { grain } : undefined);
  plinth(k, r, y, lo, edge, grain ? { grain: "stone" } : undefined);
  floorSolids(k, r, lo, y);
}
/**
 * A floor's outline as solids, with no hole you could sink into where two floors meet along a slant: strips
 * across it (whichever way takes fewer), each between two corners cut where its sides are straight, narrow
 * enough that a slanted side's step is under half a metre, and a hand's breadth over it.
 */
export function floorSolids(k: Kit, r: readonly P2[], y0: number, y1: number): void {
  const strips = (flip: boolean): [number, number, number, number][] => {
    const q = flip ? r.map(([x, z]): P2 => [z, x]) : r, xs = [...new Set(q.map(p => Math.round(p[0] * 100) / 100))].sort((a, b) => a - b), out: [number, number, number, number][] = [];
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i]!, b = xs[i + 1]!, m = (a + b) / 2, cut: [number, number][] = [];
      if (b - a < 0.02) continue;
      // (each side of the outline over this stretch: where it is in the middle, how far it runs across)
      for (let j = 0; j < q.length; j++) { const p = q[j]!, s = q[(j + 1) % q.length]!; if ((p[0] > m) !== (s[0] > m)) { const f = (s[1] - p[1]) / (s[0] - p[0]); cut.push([p[1] + f * (m - p[0]), f]); } }
      cut.sort((u, v) => u[0] - v[0]);
      for (let j = 0; j + 1 < cut.length; j += 2) {
        const [c0, f0] = cut[j]!, [c1, f1] = cut[j + 1]!, n = Math.max(1, Math.ceil(Math.max(Math.abs(f0), Math.abs(f1)) * (b - a) / 0.5)), w = (b - a) / n, e0 = Math.abs(f0) > 1e-3 ? 0.12 : 0, e1 = Math.abs(f1) > 1e-3 ? 0.12 : 0;
        for (let s = 0; s < n; s++) { const x = a + (s + 0.5) * w, lo = c0 + f0 * (x - m) - e0, hi = c1 + f1 * (x - m) + e1; if (hi - lo > 0.1) out.push([x, (lo + hi) / 2, w, hi - lo]); }
      }
    }
    return out;
  };
  const u = strips(false), v = strips(true);
  if (u.length <= v.length) for (const [x, z, w, d] of u) k.solid(x, z, w, d, y0, y1);
  else for (const [z, x, d, w] of v) k.solid(x, z, w, d, y0, y1);
}
/** a building's roof inside its parapet, and what you'd bump into: a ring from y0 to y1, its roof at `roof` */
export function mass(k: Kit, r: readonly P2[], y0: number, roof: number, col: string, step = 6, inset = 0): void {
  k.lod(0);
  ringFill(k, r, roof, col, { grain: "stone" });
  ringSolids(k, r, y0, roof, step, inset);
  // (those keep inside its slanted sides: a wall's thickness along each of these)
  eachEdge(k, r, 0, L => k.solid(L / 2, -0.35, L, 0.7, y0, roof), i => { const a = r[i]!, b = r[(i + 1) % r.length]!; return Math.min(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) > 0.3; });
}

/** the ground of an outline as the terrain has it: cells `cell` m across (cut to the outline's edge), `lift` over it */
export function turf(k: Kit, c: SiteCtx, r: readonly P2[], col: string, lift = 0.05, cell = 12, grain?: Grain): void {
  const o: Shape | undefined = grain ? { grain } : undefined;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const nx = Math.max(1, Math.ceil((x1 - x0) / cell)), nz = Math.max(1, Math.ceil((z1 - z0) / cell));
  k.lod(0);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = x0 + (x1 - x0) * i / nx, b = x0 + (x1 - x0) * (i + 1) / nx, p = z0 + (z1 - z0) * j / nz, q = z0 + (z1 - z0) * (j + 1) / nz;
    const cut = clip(r, a, p, b, q);
    if (cut.length < 3) continue;
    const at = (v: P2): V3 => [v[0], c.ground(v[0], v[1]) + lift, v[1]];
    // (a whole cell: its four corners, each once)
    if (cut.length === 4 && [[a, p], [b, p], [b, q], [a, q]].every(([x, z]) => cut.some(v => v[0] === x && v[1] === z))) { laid(k, c, a, p, b, q, lift, col, o); continue; }
    if (cut.length === 4) { upQuad(k, at(cut[0]!), at(cut[1]!), at(cut[2]!), at(cut[3]!), col, o); continue; }
    for (const [u, v, w] of THREE.ShapeUtils.triangulateShape(cut.map(([x, z]) => new THREE.Vector2(x, z)), [])) upTri(k, at(cut[u!]!), at(cut[v!]!), at(cut[w!]!), col, o);
  }
}
/** a ring cut to the rectangle a..b by p..q (Sutherland–Hodgman: good for a convex ring, or one bent only outside the cell) */
export function clip(r: readonly P2[], a: number, p: number, b: number, q: number): P2[] {
  let out: P2[] = r.slice();
  const sides: [(v: P2) => boolean, (u: P2, v: P2) => P2][] = [
    [v => v[0] >= a, (u, v) => { const t = (a - u[0]) / (v[0] - u[0]); return [a, u[1] + (v[1] - u[1]) * t]; }],
    [v => v[0] <= b, (u, v) => { const t = (b - u[0]) / (v[0] - u[0]); return [b, u[1] + (v[1] - u[1]) * t]; }],
    [v => v[1] >= p, (u, v) => { const t = (p - u[1]) / (v[1] - u[1]); return [u[0] + (v[0] - u[0]) * t, p]; }],
    [v => v[1] <= q, (u, v) => { const t = (q - u[1]) / (v[1] - u[1]); return [u[0] + (v[0] - u[0]) * t, q]; }],
  ];
  for (const [inside, cross] of sides) {
    const src = out; out = [];
    for (let i = 0; i < src.length; i++) {
      const u = src[i]!, v = src[(i + 1) % src.length]!, ui = inside(u), vi = inside(v);
      if (ui) out.push(u);
      if (ui !== vi) out.push(cross(u, v));
    }
    if (!out.length) break;
  }
  return out;
}

/** a flight of `n` steps down (looking) +z from y = top at z = 0, `w` wide about x = 0, `tread` deep, to y = foot */
export function steps(k: Kit, w: number, top: number, foot: number, n: number, tread: number, col: string, riser = col): void {
  const rise = (top - foot) / n, o: Shape = { grain: "stone" };
  k.lod(0);
  for (let i = 0; i < n; i++) {
    // (the first tread down from the top is a rise lower than the floor it leaves)
    const y = top - (i + 1) * rise, z0 = i * tread, z1 = z0 + tread;
    if (i < n - 1) k.quad([-w / 2, y, z1], [w / 2, y, z1], [w / 2, y, z0], [-w / 2, y, z0], col, o);
    // (the last riser goes on down into the ground, which mayn't be level along it)
    // (and the first stands a finger proud of the floor's own edge, under a nosing)
    const b = i < n - 1 ? y : y - 0.4, f = i ? z0 : 0.015; k.quad([-w / 2, b, f], [w / 2, b, f], [w / 2, y + rise, f], [-w / 2, y + rise, f], riser, o);
    if (!i) k.quad([-w / 2, top, f], [w / 2, top, f], [w / 2, top, 0], [-w / 2, top, 0], col, o);
    if (i < n - 1) k.solid(0, (z0 + z1) / 2, w, tread, foot - 1.5, y);
    if (i < n - 1) for (const s of [-1, 1]) { const e = s * (w / 2 - 0.015); k.quad([e, foot - 0.6, s > 0 ? z1 : z0], [e, foot - 0.6, s > 0 ? z0 : z1], [e, y, s > 0 ? z0 : z1], [e, y, s > 0 ? z1 : z0], riser, o); }
  }
}

// ---- turned shapes, roofs ------------------------------------------------------------------------------------

/** a shape turned about its upright axis at (x, z): a profile of [radius, height], foot to top */
export function turned(k: Kit, x: number, y: number, z: number, prof: readonly P2[], seg: number, col: string, o?: Shape, turn = 0): void {
  for (let j = 0; j + 1 < prof.length; j++) {
    const [r0, y0] = prof[j]!, [r1, y1] = prof[j + 1]!;
    for (let i = 0; i < seg; i++) {
      const a = turn + i / seg * TAU, b = turn + (i + 1) / seg * TAU;
      const p: V3 = [x + Math.sin(a) * r0, y + y0, z + Math.cos(a) * r0], q: V3 = [x + Math.sin(b) * r0, y + y0, z + Math.cos(b) * r0];
      const s: V3 = [x + Math.sin(b) * r1, y + y1, z + Math.cos(b) * r1], t: V3 = [x + Math.sin(a) * r1, y + y1, z + Math.cos(a) * r1];
      if (r1 < 1e-3) k.tri(p, q, [x, y + y1, z], col, o);
      else if (r0 < 1e-3) k.tri([x, y + y0, z], s, t, col, o);
      else k.quad(p, q, s, t, col, o);
    }
  }
}
/** a regular polygon's ring (anticlockwise from above): `n` corners at radius r round (x, z), a corner at `turn` */
export function ngon(x: number, z: number, r: number, n: number, turn = 0): P2[] {
  return Array.from({ length: n }, (_, i) => { const a = turn + i / n * TAU; return [x + Math.sin(a) * r, z + Math.cos(a) * r] as P2; });
}

/** a hipped roof over x0..x1, z0..z1 from the eaves at y, rising `h`, its eaves `eave` proud: the ridge along the longer side */
export function hip(k: Kit, x0: number, z0: number, x1: number, z1: number, y: number, h: number, col: string, o: { eave?: number; gable?: boolean; under?: string; wall?: string; shade?: string } = {}): void {
  const e = o.eave ?? 0.6, a = x0 - e, b = x1 + e, p = z0 - e, q = z1 + e, w = b - a, d = q - p, along = w >= d, half = (along ? d : w) / 2, run = o.gable ? 0 : half;
  const r0: V3 = along ? [a + run, y + h, (p + q) / 2] : [(a + b) / 2, y + h, p + run], r1: V3 = along ? [b - run, y + h, (p + q) / 2] : [(a + b) / 2, y + h, q - run];
  const nw: V3 = [a, y, p], ne: V3 = [b, y, p], se: V3 = [b, y, q], sw: V3 = [a, y, q], dark = o.shade ?? col;
  k.lod(0);
  if (along) {
    k.quad(sw, se, r1, r0, col); k.quad(ne, nw, r0, r1, col);
    if (!o.gable) { k.tri(nw, sw, r0, dark); k.tri(se, ne, r1, dark); }
    else { k.tri([x0, y, p + e * 0.2], [x0, y, q - e * 0.2], [x0, y + h * 0.96, (p + q) / 2], o.wall ?? col); k.tri([x1, y, q - e * 0.2], [x1, y, p + e * 0.2], [x1, y + h * 0.96, (p + q) / 2], o.wall ?? col); }
  } else {
    k.quad(nw, sw, r1, r0, col); k.quad(se, ne, r0, r1, col);
    if (!o.gable) { k.tri(ne, nw, r0, dark); k.tri(sw, se, r1, dark); }
    else { k.tri([b - e * 0.2, y, z0], [a + e * 0.2, y, z0], [(a + b) / 2, y + h * 0.96, z0], o.wall ?? col); k.tri([a + e * 0.2, y, z1], [b - e * 0.2, y, z1], [(a + b) / 2, y + h * 0.96, z1], o.wall ?? col); }
  }
  // (near to, the courses of its tiles)
  k.lod(2);
  const n = Math.round(Math.hypot(half, h) / 0.75);
  const course = (p0: V3, q0: V3, q1: V3, p1: V3): void => { for (let i = 1; i < n; i++) { const t = i / n, u = t + 0.09 / n, at = (a: V3, b: V3, v: number): V3 => [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v + 0.015, a[2] + (b[2] - a[2]) * v]; k.quad(at(p0, p1, t), at(q0, q1, t), at(q0, q1, u), at(p0, p1, u), dark === col ? "#7c3728" : dark); } };
  if (along) { course(sw, se, r1, r0); course(ne, nw, r0, r1); } else { course(nw, sw, r1, r0); course(se, ne, r0, r1); }
  k.lod(0);
  // (the eaves' underside and their fascia)
  const u = o.under ?? "#e9e3d6";
  k.quad(nw, ne, se, sw, u);
  k.lod(1);
  for (const [x, z, ww, dd] of [[(a + b) / 2, q, w, 0.08], [(a + b) / 2, p, w, 0.08], [a, (p + q) / 2, 0.08, d], [b, (p + q) / 2, 0.08, d]] as const) k.box(x, y - 0.12, z, ww + 0.08, 0.2, dd, u);
  // (the ridge tiles)
  k.beam(r0[0], r0[1] + 0.02, r0[2], r1[0], r1[1] + 0.02, r1[2], 0.18, dark);
  k.lod(0);
}

// ---- what stands about ---------------------------------------------------------------------------------------

/** a clipped hedge from a to b, `h` high and `w` thick (flowering, with `bloom`) */
export function hedgeRow(k: Kit, a: P2, b: P2, y: number, h = 0.9, w = 0.8, col = "#4e7034", bloom?: string, solid = true): void {
  onWall(k, a, b, y, L => {
    k.lod(0);
    k.box(L / 2, -0.3, 0, L, h + 0.3, w, col, { grain: "leaf" });
    // (inside the hedge's own shorn edges)
    if (bloom) { const i = Math.min(0.18, w * 0.24) + 0.02, z = w / 2 - i; k.quad([i, h + 0.02, z], [L - i, h + 0.02, z], [L - i, h + 0.02, -z], [i, h + 0.02, -z], bloom, { grain: "leaf" }); }
    if (solid) k.solid(L / 2, 0, L, w, -0.3, h);
  });
}
/** a square parasol over a café table and its chairs, people at them */
export function cafe(k: Kit, life: Life | null, x: number, z: number, y: number, turn: number, o: { cloth?: string; seed?: number; shade?: boolean; wood?: string } = {}): void {
  const cloth = o.cloth ?? "#f3ead2", wood = o.wood ?? "#6b4a30";
  k.place(x, y, z, turn, () => {
    if (o.shade !== false) {
      k.lod(0);
      const s = 1.55, t: V3 = [0, 3.1, 0], c: V3[] = [[-s, 2.45, s], [s, 2.45, s], [s, 2.45, -s], [-s, 2.45, -s]];
      k.prop("market", 0, 0, 0, 0, 3.12, 0, () => {
        for (let i = 0; i < 4; i++) k.tri(c[i]!, c[(i + 1) % 4]!, t, cloth, { both: true, night: 0.12 });
        k.lod(1);
        k.cyl(0, 0, 0, 0.05, 3.0, "#8a8172", { seg: 5, caps: false });
        for (let i = 0; i < 4; i++) { const a = c[i]!, b = c[(i + 1) % 4]!; k.quad([a[0], a[1] - 0.22, a[2]], [b[0], b[1] - 0.22, b[2]], b, a, cloth, { both: true }); }
      }, cloth);
    }
    k.lod(2);
    k.prop("cafetable", 0, 0, 0, 0, 0.75, 0, () => { k.cyl(0, 0.7, 0, 0.45, 0.05, wood, { seg: 8 }); k.box(0, 0, 0, 0.1, 0.7, 0.1, "#3a3a3a"); }, wood);
    k.solid(0, 0, 0.6, 0.6, 0, 0.75);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + 0.4;
      k.place(Math.sin(a) * 0.95, 0, Math.cos(a) * 0.95, a + Math.PI, () => {
        k.prop("cafechair", 0, 0, 0, 0, 0.89, i, () => {
          k.box(0, 0.42, 0, 0.44, 0.05, 0.44, wood);
          k.quad([-0.21, 0.47, -0.21], [0.21, 0.47, -0.21], [0.21, 0.89, -0.25], [-0.21, 0.89, -0.25], wood, { both: true });
          for (const u of [-0.2, 0.2]) for (const v of [-0.2, 0.2]) k.quad([u - 0.025, 0, v], [u + 0.025, 0, v], [u + 0.025, 0.42, v], [u - 0.025, 0.42, v], "#26292b", { both: true });
        }, wood);
        if (life && i % 2 === (o.seed ?? 0) % 2) hang(k, life, "sit", 0, 0, 0, 1, 0.5);
      });
    }
    k.lod(0);
  });
}
/** a big glazed urn with a cycad in it */
export function urn(k: Kit, x: number, y: number, z: number, h: number, col: string, seed: number): void {
  k.lod(1);
  turned(k, x, y, z, [[h * 0.26, 0], [h * 0.4, h * 0.55], [h * 0.43, h * 0.86], [h * 0.47, h * 0.9], [h * 0.47, h]], 8, col);
  k.cyl(x, y + h * 0.9, z, h * 0.44, 0.03, "#4b3a28", { seg: 8 });
  const r = rng(seed);
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * TAU + r() * 0.3, L = h * (0.65 + r() * 0.3), w = h * 0.09, cx = Math.sin(a), cz = Math.cos(a), m: V3 = [x + cx * L * 0.55, y + h + L * 0.55, z + cz * L * 0.55], e: V3 = [x + cx * L, y + h + L * (0.25 + r() * 0.2), z + cz * L];
    k.quad([x - cz * w * 0.3, y + h * 0.92, z + cx * w * 0.3], [x + cz * w * 0.3, y + h * 0.92, z - cx * w * 0.3], [m[0] + cz * w, m[1], m[2] - cx * w], [m[0] - cz * w, m[1], m[2] + cx * w], "#3f6b2e", { both: true });
    k.tri([m[0] - cz * w, m[1], m[2] + cx * w], [m[0] + cz * w, m[1], m[2] - cx * w], e, "#4d7d36", { both: true });
  }
  k.solid(x, z, h * 0.75, h * 0.75, y, y + h);
  k.lod(0);
}
/** black bollards with chains between them, from a to b */
export function chained(k: Kit, a: P2, b: P2, y: number, gap = 4): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / gap));
  onWall(k, a, b, y, () => {
    for (let i = 0; i <= n; i++) {
      const x = L * i / n;
      k.lod(1);
      turned(k, x, 0, 0, [[0.2, 0], [0.19, 0.6], [0.25, 0.64], [0.23, 0.74], [0, 0.77]], 7, "#1b1c1e", { gloss: 0.4 });
      k.solid(x, 0, 0.4, 0.4, 0, 0.74);
      k.lod(2);
      if (i < n) { const s = L / n, sag: P2[] = [[0.18, 0.55], [s * 0.28, 0.27], [s * 0.72, 0.27], [s - 0.18, 0.55]]; for (let j = 0; j < 3; j++) { const [p, y] = sag[j]!, [q, v] = sag[j + 1]!; k.quad([x + p, y - 0.03, 0], [x + q, v - 0.03, 0], [x + q, v + 0.03, 0], [x + p, y + 0.03, 0], "#222326", { both: true }); } }
    }
    k.lod(0);
  });
}
/** a jet of water out of a pool at (x, y, z), `h` high at its highest: drawn and moved by the jets' own layer (world/env/Jets.ts); here its nozzle, lit under the water */
export function jet(k: Kit, x: number, y: number, z: number, h: number, phase = 0, dance = 0): void {
  const p = k.toWorld(x, y, z);
  plantJet({ x: p.x, y: p.y, z: p.z, h, phase, dance, owner: k.group });
  k.lod(2);
  turned(k, x, y + 0.01, z, [[0.16, 0], [0, 0.03]], 6, "#bfdde2", { night: 1 });
  k.lod(0);
}
/** something flat standing proud of a wall looking +z: its front, sides and top only (its back's in the wall) */
export function slab(k: Kit, x: number, y: number, z: number, w: number, h: number, t: number, col: string, o?: Shape): void {
  const a = x - w / 2, b = x + w / 2, f = z + t;
  k.quad([a, y, f], [b, y, f], [b, y + h, f], [a, y + h, f], col, o);
  k.quad([a, y, z], [a, y, f], [a, y + h, f], [a, y + h, z], col, o);
  k.quad([b, y, f], [b, y, z], [b, y + h, z], [b, y + h, f], col, o);
  k.quad([a, y + h, f], [b, y + h, f], [b, y + h, z], [a, y + h, z], col, o);
}
/** joints in paving at height y over a ring: dark lines every `gap` m both ways, seen near to */
export function joints(k: Kit, r: readonly P2[], y: number, gap: number, col: string, w = 0.12): void {
  k.lod(1);
  for (const ax of [0, 1] as const) {
    const lo = Math.min(...r.map(p => p[ax])), hi = Math.max(...r.map(p => p[ax]));
    for (let u = Math.ceil(lo / gap) * gap; u < hi; u += gap) {
      const cuts: number[] = [];
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const p = r[j]!, q = r[i]!; if ((p[ax] > u) !== (q[ax] > u)) cuts.push(p[1 - ax]! + (q[1 - ax]! - p[1 - ax]!) * (u - p[ax]) / (q[ax] - p[ax])); }
      cuts.sort((p, q) => p - q);
      for (let i = 0; i + 1 < cuts.length; i += 2) if (cuts[i + 1]! - cuts[i]! > 0.4) band(k, ax ? [cuts[i]!, u] : [u, cuts[i]!], ax ? [cuts[i + 1]!, u] : [u, cuts[i + 1]!], w, y + 0.012, col);
    }
  }
  k.lod(0);
}
/** the same on paving laid to the ground's own fall (turf): lines every `gap` m over a ring, `lift` over the ground */
export function groundJoints(k: Kit, c: SiteCtx, r: readonly P2[], gap: number, col: string, lift: number, w = 0.1): void {
  k.lod(1);
  // (the paving under them bends in longer lengths than they do: a finger's width clear of it)
  lift += 0.018;
  for (const ax of [0, 1] as const) {
    const lo = Math.min(...r.map(p => p[ax])), hi = Math.max(...r.map(p => p[ax]));
    for (let u = Math.ceil(lo / gap + 0.01) * gap; u < hi; u += gap) {
      const cuts: number[] = [];
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const p = r[j]!, q = r[i]!; if ((p[ax] > u) !== (q[ax] > u)) cuts.push(p[1 - ax]! + (q[1 - ax]! - p[1 - ax]!) * (u - p[ax]) / (q[ax] - p[ax])); }
      cuts.sort((p, q) => p - q);
      for (let i = 0; i + 1 < cuts.length; i += 2) {
        const len = cuts[i + 1]! - cuts[i]!, n = Math.max(1, Math.ceil(len / 7));
        if (len < 0.4) continue;
        for (let s = 0; s < n; s++) {
          const a = cuts[i]! + len * s / n, b = cuts[i]! + len * (s + 1) / n, at = (v: number, e: number): V3 => { const x = ax ? v : u + e, z = ax ? u + e : v; return [x, c.ground(x, z) + lift, z]; };
          upQuad(k, at(a, -w / 2), at(b, -w / 2), at(b, w / 2), at(a, w / 2), col);
        }
      }
    }
  }
  k.lod(0);
}
/** a parked rank of anything: `n` points from a to b */
export function along(a: P2, b: P2, n: number): P2[] {
  return Array.from({ length: n }, (_, i) => { const t = n === 1 ? 0.5 : i / (n - 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] as P2; });
}
/** a strip facing up from a to b, `w` wide, at one height (a band let into paving) */
export function band(k: Kit, a: P2, b: P2, w: number, y: number, col: string, o?: Shape): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L * w / 2, nz = (b[0] - a[0]) / L * w / 2;
  upQuad(k, [a[0] + nx, y, a[1] + nz], [b[0] + nx, y, b[1] + nz], [b[0] - nx, y, b[1] - nz], [a[0] - nx, y, a[1] - nz], col, o);
}
/** points `gap` apart over a ring (staggered a little by `seed`), at least `edge` m in from its box */
export function scatter(r: readonly P2[], gap: number, seed: number, jitter = 0.35): P2[] {
  const rnd = rng(seed), out: P2[] = [];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  for (let x = x0 + gap / 2; x < x1; x += gap) for (let z = z0 + gap / 2; z < z1; z += gap) {
    const p: P2 = [x + (rnd() - 0.5) * gap * jitter * 2, z + (rnd() - 0.5) * gap * jitter * 2];
    if (inRing(p[0], p[1], r)) out.push(p);
  }
  return out;
}

// ---- boats ------------------------------------------------------------------------------------------------------

/** what's on a boat's deck: the seams of its teak in the cockpit, a bench across the stern, the wheel, cushions and a hatch forward, cleats */
function boatDeck(k: Kit, L: number, B: number, H: number, sail: boolean): void {
  const y = H - 0.12;
  k.lod(1);
  k.box(0, y, -L * 0.44, B * 1.4, 0.48, 0.55, sail ? "#3b5a7a" : "#d8c9a8");
  k.quad([-B * 0.3, H + 0.2, L * 0.36], [B * 0.3, H + 0.2, L * 0.36], [B * 0.42, H + 0.12, L * 0.25], [-B * 0.42, H + 0.12, L * 0.25], "#e6dcc4");
  k.lod(2);
  for (let i = -2; i <= 2; i++) k.quad([i * B * 0.3 - 0.02, y + 0.032, -L * 0.24], [i * B * 0.3 + 0.02, y + 0.032, -L * 0.24], [i * B * 0.3 + 0.02, y + 0.02, -L * 0.42], [i * B * 0.3 - 0.02, y + 0.02, -L * 0.42], "#6f5334");
  if (sail) { k.box(0, y, -L * 0.3, 0.16, 0.9, 0.16, "#d8dadb"); turned(k, 0, y + 0.9, -L * 0.3, [[0.3, 0], [0.3, 0.07]], 8, "#c9cccd"); }
  k.lod(0);
}

/** a boat at its berth, bow along +z: a motor yacht with a raked wheelhouse, its bigger sister with a flying bridge, or a sailing boat under bare poles */
export function craft(k: Kit, seed: number): void {
  const r = rng(seed), kind = r(), L = kind < 0.24 ? 12 + r() * 4 : 11 + r() * 10, B = L * (kind < 0.24 ? 0.135 : 0.15), hull = r() < 0.78 ? "#f4f4f1" : r() < 0.5 ? "#22324a" : "#7d1f25", H = kind < 0.24 ? 1.1 : 1.35 + L * 0.02, trim = ["#274d7a", "#8a2a2a", "#2c6e63", "#3a3d42"][Math.floor(r() * 4)]!;
  // the hull: five stations from the transom to the stem, flaring to the rail
  const st = [[-0.5, 0.92, 0], [-0.2, 1, 0.02], [0.12, 0.96, 0.1], [0.34, 0.6, 0.24], [0.5, 0.02, 0.42]] as const;
  k.lod(0);
  for (let i = 0; i + 1 < st.length; i++) for (const s of [-1, 1]) {
    const a = st[i]!, b = st[i + 1]!, p: V3 = [s * B * a[1] * 0.78, -0.5, a[0] * L * 0.96], q: V3 = [s * B * b[1] * 0.78, -0.5, b[0] * L * 0.96], u: V3 = [s * B * b[1], H + b[2], b[0] * L], v: V3 = [s * B * a[1], H + a[2], a[0] * L];
    if (s > 0) k.quad(q, p, v, u, hull); else k.quad(p, q, u, v, hull);
  }
  k.quad([-B * 0.72, -0.5, -L * 0.48], [-B * 0.92, H, -L / 2], [B * 0.92, H, -L / 2], [B * 0.72, -0.5, -L * 0.48], hull, { both: true });
  for (let i = 0; i + 1 < st.length; i++) { const a = st[i]!, b = st[i + 1]!; upQuad(k, [-B * a[1], H + a[2] - 0.12, a[0] * L], [B * a[1], H + a[2] - 0.12, a[0] * L], [B * b[1], H + b[2] - 0.12, b[0] * L], [-B * b[1], H + b[2] - 0.12, b[0] * L], i < 1 ? "#b98f5c" : i < 2 ? "#c9ad82" : "#ebe8e0"); }
  boatDeck(k, L, B, H, kind < 0.24);
  if (kind < 0.24) {
    // (a sailing boat: a low coachroof, the mast and boom, the sail furled along it)
    k.box(0, H - 0.1, L * 0.04, B * 1.0, 0.55, L * 0.34, "#f2f1ec");
    k.beam(0, H, L * 0.1, 0, L * 1.18, L * 0.1, 0.14, "#d5d8d9"); k.lod(1); k.beam(0, H + 1.3, L * 0.09, 0, H + 1.4, -L * 0.34, 0.26, trim);
    for (const z of [L * 0.49, -L * 0.48]) k.beam(0, L * 1.16, L * 0.1, 0, H, z, 0.03, "#b8bcbe");
    for (const s of [-1, 1]) k.beam(0, L * 1.0, L * 0.1, s * B, H, L * 0.06, 0.03, "#b8bcbe");
  } else {
    const h1 = 1.55, z0 = -L * 0.3, z1 = L * 0.2, w = B * 0.8;
    // the deckhouse: raked glass forward, a dark band of windows along its sides
    const lo: V3[] = [[-w, H - 0.1, z0], [w, H - 0.1, z0], [w * 0.8, H, z1], [-w * 0.8, H, z1]], hi: V3[] = [[-w * 0.92, H + h1, z0], [w * 0.92, H + h1, z0], [w * 0.74, H + h1, z1 - L * 0.12], [-w * 0.74, H + h1, z1 - L * 0.12]];
    k.quad(lo[1]!, lo[0]!, hi[0]!, hi[1]!, "#33434d", { gloss: 0.8 }); k.quad(lo[2]!, lo[1]!, hi[1]!, hi[2]!, "#f4f4f1"); k.quad(lo[0]!, lo[3]!, hi[3]!, hi[0]!, "#f4f4f1"); k.quad(lo[3]!, lo[2]!, hi[2]!, hi[3]!, "#24323c", { gloss: 0.9, night: 0.2 }); k.quad(hi[3]!, hi[2]!, hi[1]!, hi[0]!, "#eceae4");
    k.lod(1);
    for (const s of [-1, 1]) { const g = (t: number, y: number): V3 => { const bx = w + (w * 0.8 - w) * t, tx = w * 0.92 + (w * 0.74 - w * 0.92) * t, zz = z0 + (z1 - L * 0.12 * y - z0) * t; return [s * (bx + (tx - bx) * y + 0.05), H + h1 * y, zz]; }; const q = [g(0.08, 0.42), g(0.9, 0.42), g(0.86, 0.8), g(0.08, 0.8)] as const; if (s > 0) k.quad(q[1], q[0], q[3], q[2], "#24323c", { gloss: 0.9, night: 0.35 }); else k.quad(q[0], q[1], q[2], q[3], "#24323c", { gloss: 0.9, night: 0.35 }); }
    if (L > 15) { k.box(0, H + h1, z0 + L * 0.16, w * 1.3, 0.75, L * 0.2, "#f4f4f1"); k.quad([-w * 0.62, H + h1 + 0.75, z0 + L * 0.26], [w * 0.62, H + h1 + 0.75, z0 + L * 0.26], [w * 0.5, H + h1 + 1.3, z0 + L * 0.22], [-w * 0.5, H + h1 + 1.3, z0 + L * 0.22], "#24323c", { both: true, gloss: 0.9 }); for (const s of [-1, 1]) k.beam(s * w * 0.7, H + h1, z0 + 0.5, s * w * 0.5, H + h1 + 1.9, z0 + 1.0, 0.14, "#eceae4"); k.box(0, H + h1 + 1.9, z0 + 1.0, w * 1.2, 0.16, 0.8, "#eceae4"); }
    k.lod(2);
    for (const s of [-1, 1]) k.quad([s * (B + 0.015), H - 0.42, -L * 0.3], [s * (B + 0.015), H - 0.42, L * 0.1], [s * (B + 0.015), H - 0.28, L * 0.1], [s * (B + 0.015), H - 0.28, -L * 0.3], trim, { both: true });
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const t = 0.16 + i * 0.09, w0 = B * (t < 0.34 ? 0.96 + (0.6 - 0.96) * (t - 0.12) / 0.22 : 0.6 + (0.02 - 0.6) * (t - 0.34) / 0.16); k.box(s * w0 * 0.95, H + 0.1, t * L, 0.04, 0.6, 0.04, "#c9cccd"); }
  }
  k.lod(0);
}

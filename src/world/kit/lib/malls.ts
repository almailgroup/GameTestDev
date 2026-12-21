import * as THREE from "three";
import { Kit, rng, type Col, type Shape, type SignText } from "../Kit";
import type { Life } from "./places";
import * as props from "./props";

/**
 * Kuwait's big malls, as they stand (docs/landmarks.md has the references): The Avenues in Al Rai
 * (Gensler's long "retail city": the older avenues under rows of sawtooth skylights, the faceted
 * glass roof of the Grand Plaza, the 700 m ETFE vault of the Grand Avenue, the ribbed dome of the
 * fourth phase with its glazed streets running off it), and Marina Mall on the Salmiya waterfront
 * (a long cream-stone block with octagonal corner pavilions under hipped terracotta roofs, barrel
 * and pyramid skylights, its big glass dome, the glazed bridge over the Gulf Road to the Marina
 * Crescent's arc of restaurants round the yacht basin).
 *
 * The big ones are drawn over their real outlines (OpenStreetMap's, or traced from the satellite):
 * each builds in a frame that's the world's, unturned, its origin the site's middle; `ring` is the
 * outline in that frame, and `ground(u, v)` the ground's height there (the walls go down to it).
 */

export type P2 = [number, number];
type V3 = [number, number, number];
type Opt = Shape & { both?: boolean };
type Ground = (u: number, v: number) => number;

const STONE = "#e4d7bd", STONE2 = "#d6c6a6", CAP = "#efe6d3", ROOF = "#c9bea8", ETFE = "#eef1f0", RIB = "#c9cfd2";
const GLASS = "#41637a", GLASS_LIT = "#ffe2a8", TERRACOTTA = "#b4654a", PAVING = "#d9cfba";

// ---- outlines --------------------------------------------------------------------------------------

/** twice the signed area (+: anticlockwise in x, z) */
export function ringArea(r: readonly P2[]): number {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j]![0] * r[i]![1] - r[i]![0] * r[j]![1];
  return a / 2;
}

export function inRing(x: number, z: number, r: readonly P2[]): boolean {
  let c = false;
  for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
    const [xa, za] = r[a]!, [xb, zb] = r[b]!;
    if ((za > z) !== (zb > z) && x < ((xb - xa) * (z - za)) / (zb - za) + xa) c = !c;
  }
  return c;
}

/** how far (x, z) is from the outline (+ inside, − outside) */
export function ringDepth(x: number, z: number, r: readonly P2[]): number {
  let d = Infinity;
  for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
    const [xa, za] = r[b]!, [xb, zb] = r[a]!, ex = xb - xa, ez = zb - za, L2 = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((x - xa) * ex + (z - za) * ez) / L2));
    d = Math.min(d, Math.hypot(x - xa - ex * t, z - za - ez * t));
  }
  return inRing(x, z, r) ? d : -d;
}

/** the outline pushed out by `d` (in by −d), its corners mitred (and clipped where they'd spike) */
export function offsetRing(r: readonly P2[], d: number): P2[] {
  const s = ringArea(r) > 0 ? 1 : -1, n = r.length, out: P2[] = [];
  const nrm = (a: P2, b: P2): P2 => { const ex = b[0] - a[0], ez = b[1] - a[1], l = Math.hypot(ex, ez) || 1; return [ez / l * s, -ex / l * s]; };
  for (let i = 0; i < n; i++) {
    const p = r[i]!, n0 = nrm(r[(i + n - 1) % n]!, p), n1 = nrm(p, r[(i + 1) % n]!);
    const mx = n0[0] + n1[0], mz = n0[1] + n1[1], dot = 1 + n0[0] * n1[0] + n0[1] * n1[1];
    const k = dot > 0.3 ? 1 / dot : 1 / 0.3;
    out.push([p[0] + mx * k * d, p[1] + mz * k * d]);
  }
  return out;
}

/** a face through four corners, turned so its front looks along `out` */
function faceOut(k: Kit, a: V3, b: V3, c: V3, d: V3, out: V3, col: Col, o?: Opt): void {
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  if (nx * out[0] + ny * out[1] + nz * out[2] >= 0) k.quad(a, b, c, d, col, o); else k.quad(d, c, b, a, col, o);
}
function triOut(k: Kit, a: V3, b: V3, c: V3, out: V3, col: Col, o?: Opt): void {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  if (nx * out[0] + ny * out[1] + nz * out[2] >= 0) k.tri(a, b, c, col, o); else k.tri(a, c, b, col, o);
}

/** the outward normal of each edge i → i + 1 */
function edgeNormals(r: readonly P2[]): P2[] {
  const s = ringArea(r) > 0 ? 1 : -1;
  return r.map((p, i) => { const q = r[(i + 1) % r.length]!, ex = q[0] - p[0], ez = q[1] - p[1], l = Math.hypot(ex, ez) || 1; return [ez / l * s, -ex / l * s] as P2; });
}

/**
 * The walls round an outline, from a little under the ground (each stretch of at most `step` m
 * down to the lowest ground along it) up to y1, every face outward.
 */
export function ringWalls(k: Kit, r: readonly P2[], ground: Ground | null, y0: number, y1: number, col: Col, o?: Opt, step = 16): void {
  const nn = edgeNormals(r);
  for (let i = 0; i < r.length; i++) {
    const p = r[i]!, q = r[(i + 1) % r.length]!, L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (L < 0.05) continue;
    const n = Math.max(1, Math.ceil(L / step)), out: V3 = [nn[i]![0], 0, nn[i]![1]];
    for (let s = 0; s < n; s++) {
      const a: P2 = [p[0] + (q[0] - p[0]) * s / n, p[1] + (q[1] - p[1]) * s / n], b: P2 = [p[0] + (q[0] - p[0]) * (s + 1) / n, p[1] + (q[1] - p[1]) * (s + 1) / n];
      const lo = ground ? Math.min(ground(a[0], a[1]), ground(b[0], b[1]), ground((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) - 1.2 : y0;
      faceOut(k, [a[0], lo, a[1]], [b[0], lo, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], out, col, o);
    }
  }
}

/** a band round the outline from y0 to y1, pushed out `out` m (a cornice, a strip of glazing), with its top and bottom closed */
export function ringBand(k: Kit, r: readonly P2[], y0: number, y1: number, out: number, col: Col, o?: Opt, only?: (i: number) => boolean): void {
  const g = offsetRing(r, out), nn = edgeNormals(g);
  for (let i = 0; i < g.length; i++) {
    if (only && !only(i)) continue;
    const p = g[i]!, q = g[(i + 1) % g.length]!, p0 = r[i]!, q0 = r[(i + 1) % r.length]!;
    if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.05) continue;
    faceOut(k, [p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], [nn[i]![0], 0, nn[i]![1]], col, o);
    faceOut(k, [p0[0], y1, p0[1]], [q0[0], y1, q0[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], [0, 1, 0], col, o);
    if (y0 > 0.5) faceOut(k, [p0[0], y0, p0[1]], [q0[0], y0, q0[1]], [q[0], y0, q[1]], [p[0], y0, p[1]], [0, -1, 0], col, o);
  }
}

/** the outline filled, facing up (or down), at height y */
export function ringFill(k: Kit, r: readonly P2[], y: number, col: Col, o?: Opt & { down?: boolean }): void {
  const v = r.map(([x, z]) => new THREE.Vector2(x, z));
  const tris = THREE.ShapeUtils.triangulateShape(v, []);
  const up: V3 = [0, o?.down ? -1 : 1, 0];
  for (const [a, b, c] of tris) triOut(k, [r[a]![0], y, r[a]![1]], [r[b]![0], y, r[b]![1]], [r[c]![0], y, r[c]![1]], up, col, o);
}

/**
 * The outline as solids: strips `step` m wide across x, each the part of the outline that's inside
 * along the strip's whole width (so they keep within the walls), from y0 to y1.
 */
export function ringSolids(k: Kit, r: readonly P2[], y0: number, y1: number, step = 24, inset = 0.6): void {
  let x0 = Infinity, x1 = -Infinity;
  for (const [x] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  const cuts = (x: number): number[] => {
    const zs: number[] = [];
    for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
      const [xa, za] = r[b]!, [xb, zb] = r[a]!;
      if ((xa > x) !== (xb > x)) zs.push(za + (zb - za) * (x - xa) / (xb - xa));
    }
    return zs.sort((p, q) => p - q);
  };
  for (let x = x0 + inset; x < x1 - inset; x += step) {
    const xa = x, xb = Math.min(x + step, x1 - inset), xm = (xa + xb) / 2;
    if (xb - xa < 1) continue;
    const ca = cuts(xa + 0.01), cb = cuts(xb - 0.01), cm = cuts(xm);
    for (let i = 0; i + 1 < cm.length; i += 2) {
      // (the narrowest of the three cuts that overlaps this stretch)
      let za = cm[i]!, zb = cm[i + 1]!;
      for (const c of [ca, cb]) for (let j = 0; j + 1 < c.length; j += 2) if (c[j]! < zb && c[j + 1]! > za) { za = Math.max(za, c[j]!); zb = Math.min(zb, c[j + 1]!); }
      if (zb - za > 2 * inset + 1) k.solid(xm, (za + zb) / 2, xb - xa, zb - za - 2 * inset, y0, y1);
    }
  }
}

/** the point of the outline nearest (x, z), and the outward normal there */
export function ringNearest(r: readonly P2[], x: number, z: number): { p: P2; n: P2; i: number; len: number } {
  const nn = edgeNormals(r);
  let best = { p: r[0]!, n: nn[0]!, i: 0, len: 0 }, bd = Infinity;
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!, b = r[(i + 1) % r.length]!, ex = b[0] - a[0], ez = b[1] - a[1], L2 = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / L2)), px = a[0] + ex * t, pz = a[1] + ez * t, d = Math.hypot(x - px, z - pz);
    if (d < bd) { bd = d; best = { p: [px, pz], n: nn[i]!, i, len: Math.sqrt(L2) }; }
  }
  return best;
}

/** the frame turn that faces +z along a normal */
const faceYaw = (n: P2): number => Math.atan2(n[0], n[1]);

// ---- roofs ---------------------------------------------------------------------------------------

/**
 * A barrel vault from a to b (plan, the frame's x, z), `w` wide, springing at y and rising `rise`:
 * glazed (or ETFE) between ribs every `rib` m, its ends closed with glass; lit a little at night,
 * the light of the street under it.
 */
export function vault(k: Kit, a: P2, b: P2, w: number, y: number, rise: number, o: { rib?: number; col?: Col; ribCol?: Col; seg?: number; glow?: number; gloss?: number; ends?: boolean } = {}): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 1) return;
  const seg = o.seg ?? 8, rib = o.rib ?? 6, nr = Math.max(1, Math.round(L / rib)), col = o.col ?? ETFE, rc = o.ribCol ?? RIB;
  const sh: Opt = { night: o.glow ?? 0.25, gloss: o.gloss ?? 0.35 };
  const arc = (i: number, z: number, lift = 0): V3 => { const t = Math.PI * (1 - i / seg); return [Math.cos(t) * (w / 2 + lift), Math.sin(t) * (rise + lift), z]; };
  k.place(a[0], y, a[1], Math.atan2(b[0] - a[0], b[1] - a[1]), () => {
    for (let j = 0; j < nr; j++) {
      const z0 = L * j / nr, z1 = L * (j + 1) / nr;
      for (let i = 0; i < seg; i++) {
        const m = arc(i + 0.5, 0);
        faceOut(k, arc(i, z0), arc(i + 1, z0), arc(i + 1, z1), arc(i, z1), [m[0], m[1], 0], col, sh);
      }
    }
    // the ribs (a strip standing proud of the skin)
    k.lod(1);
    for (let j = 0; j <= nr; j++) {
      const z = L * j / nr;
      for (let i = 0; i < seg; i++) {
        const m = arc(i + 0.5, 0);
        faceOut(k, arc(i, z - 0.25, 0.25), arc(i + 1, z - 0.25, 0.25), arc(i + 1, z + 0.25, 0.25), arc(i, z + 0.25, 0.25), [m[0], m[1], 0], rc);
      }
    }
    k.lod(0);
    if (o.ends !== false) for (const [z, s] of [[0, -1], [L, 1]] as const) for (let i = 0; i < seg; i++) triOut(k, [0, 0, z], arc(i, z), arc(i + 1, z), [0, 0, s], GLASS, { gloss: 0.8, night: 0.3 });
  });
}

/**
 * A dome at (x, y, z): `r` across, rising `rise`, faceted in a lattice of two tints (`rows` rings of
 * `seg` panels), on a drum `drum` high; a lantern on top.
 */
export function latticeDome(k: Kit, x: number, y: number, z: number, r: number, rise: number, o: { seg?: number; rows?: number; drum?: number; a?: Col; b?: Col; glow?: number; lantern?: boolean } = {}): void {
  const seg = o.seg ?? 24, rows = o.rows ?? 7, drum = o.drum ?? 0, A = o.a ?? ETFE, B = o.b ?? "#d9e2e6";
  if (drum > 0) k.cyl(x, y, z, r, drum, STONE2, { seg, caps: false });
  const y0 = y + drum;
  const p = (i: number, j: number): V3 => {
    const phi = (j / rows) * Math.PI / 2, a = (i + (j % 2) * 0.5) / seg * Math.PI * 2;
    return [x + Math.cos(a) * r * Math.cos(phi), y0 + Math.sin(phi) * rise, z + Math.sin(a) * r * Math.cos(phi)];
  };
  const sh = (t: number): Opt => ({ night: o.glow ?? 0.22, gloss: 0.5 + 0.2 * t });
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
    // (diamonds: each ring's corners half a panel round from the ring under it)
    const a0 = p(i, j), a1 = p(i + 1, j), top = j + 1 < rows ? p(i + (j % 2 ? 1 : 0), j + 1) : ([x, y0 + rise, z] as V3);
    const mid: V3 = [(a0[0] + a1[0]) / 2 - x, (a0[1] + a1[1]) / 2 - y0 + 0.01, (a0[2] + a1[2]) / 2 - z];
    triOut(k, a0, a1, top, mid, (i + j) % 2 ? A : B, sh(0));
    if (j + 1 < rows) {
      const b0 = top, b1 = p(i + 1 + (j % 2 ? 1 : 0) - 1 + 1, j + 1);
      triOut(k, a1, b1, b0, mid, (i + j) % 2 ? B : A, sh(1));
    }
  }
  if (o.lantern !== false) {
    k.cyl(x, y0 + rise - 0.3, z, r * 0.08, r * 0.08, CAP, { seg: 10 });
    k.ball(x, y0 + rise + r * 0.08, z, r * 0.06, CAP, { seg: 10, to: 0.5 });
  }
}

/** a faceted glass roof over an outline: square pyramids on a grid of `cell` m, `h` high */
export function pyramidRoof(k: Kit, r: readonly P2[], y: number, cell: number, h: number, a: Col = "#e8eef0", b: Col = "#b9cbd3"): void {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const sh: Opt = { night: 0.25, gloss: 0.7 };
  for (let x = x0; x < x1; x += cell) for (let z = z0; z < z1; z += cell) {
    const cx = x + cell / 2, cz = z + cell / 2;
    if (!inRing(x, z, r) || !inRing(x + cell, z, r) || !inRing(x, z + cell, r) || !inRing(x + cell, z + cell, r)) continue;
    const t: V3 = [cx, y + h, cz], c: V3[] = [[x, y, z], [x + cell, y, z], [x + cell, y, z + cell], [x, y, z + cell]];
    for (let i = 0; i < 4; i++) {
      const p = c[i]!, q = c[(i + 1) % 4]!;
      triOut(k, p, q, t, [(p[0] + q[0]) / 2 - cx, 0.6, (p[2] + q[2]) / 2 - cz], (i % 2) ? a : b, sh);
    }
  }
}

/** a run of sawtooth skylights from a to b: lean-to prisms `w` deep, each `pitch` along, `h` high, glazed to one side */
export function sawtooth(k: Kit, a: P2, b: P2, w: number, y: number, pitch: number, h: number, col: Col = ETFE): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.floor(L / pitch));
  k.place(a[0], y, a[1], Math.atan2(b[0] - a[0], b[1] - a[1]), () => {
    for (let i = 0; i < n; i++) {
      const z0 = i * pitch + 0.4, z1 = (i + 1) * pitch - 0.4, x0 = -w / 2, x1 = w / 2;
      // (the sloped white face, and the glazed upright one)
      faceOut(k, [x0, 0, z0], [x1, 0, z0], [x1, h, z1], [x0, h, z1], [0, 1, -1], col, { night: 0.12 });
      faceOut(k, [x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1], [0, 0, 1], GLASS, { gloss: 0.8, night: 0.35 });
      for (const s of [-1, 1]) triOut(k, [s * w / 2, 0, z0], [s * w / 2, 0, z1], [s * w / 2, h, z1], [s, 0, 0], col);
    }
  });
}

/** the roof's plant: AC units, stair heads, tanks, scattered over the outline (keeping `clear` free) */
function roofPlant(k: Kit, r: readonly P2[], y: number, n: number, seed: number, clear: (x: number, z: number) => boolean): void {
  const rnd = rng(seed);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  let placed = 0;
  for (let t = 0; t < n * 6 && placed < n; t++) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), w = 3 + rnd() * 7, d = 3 + rnd() * 6;
    if (ringDepth(x, z, r) < Math.max(w, d) / 2 + 3 || !clear(x, z) || !clear(x + w / 2, z + d / 2) || !clear(x - w / 2, z - d / 2)) continue;
    const kind = rnd();
    if (kind < 0.55) k.box(x, y, z, w, 1.6 + rnd() * 1.6, d, rnd() < 0.5 ? "#d7d2c6" : "#c4bfb3");
    else if (kind < 0.8) k.box(x, y, z, w * 0.6, 3.5 + rnd() * 2, d * 0.6, STONE2);
    else k.cyl(x, y, z, 1.4 + rnd(), 2.5, "#e9e9e4", { seg: 10 });
    placed++;
  }
}

/** a big name over an entrance: the board, its frame, lit at night */
function nameBoard(k: Kit, x: number, y: number, z: number, n: P2, w: number, h: number, text: SignText, bg = "#2b3036", fg = "#f6f1e6"): void {
  k.place(x + n[0] * 0.5, y, z + n[1] * 0.5, faceYaw(n), () => {
    k.box(0, -0.3, -0.25, w + 0.8, h + 0.6, 0.5, "#3a3f45");
    k.sign(0, 0, 0.02, w, h, { ...text, style: "plate", bg, fg }, { night: 0.85 });
  });
}

/**
 * A mall's way in on an outline's edge at (x, z): a tall glazed portal standing out from the
 * wall, its canopy, its name over it; people about its door.
 */
function portal(k: Kit, life: Life | null, x: number, z: number, n: P2, w: number, h: number, name: SignText | null, ground: Ground, frame: Col = STONE2): void {
  const g = ground(x + n[0] * 3, z + n[1] * 3), lo = Math.min(0, g, ground(x, z)) - 1;
  k.place(x, g, z, faceYaw(n), () => {
    k.lod(0);
    k.box(0, lo - g, 1.5, w + 3, h + 2 - lo + g, 3, frame);
    k.solid(0, 1.5, w + 3, 3, lo - g, h + 2);
    k.lod(1);
    k.box(0, 0.4, 3.02, w, h - 1, 0.1, GLASS, { gloss: 0.85, night: 0.55 });
    for (let i = 1; i < 6; i++) k.box(-w / 2 + i * w / 6, 0.4, 3.12, 0.25, h - 1, 0.12, "#59636b");
    k.box(0, h * 0.42, 3.12, w, 0.3, 0.14, "#59636b");
    // the canopy over the doors
    k.box(0, 5.2, 5.5, w * 0.8, 0.5, 5, "#eceae4");
    k.box(0, 5.15, 5.5, w * 0.8 - 0.6, 0.06, 4.4, GLASS_LIT, { night: 0.9 });
    for (const s of [-1, 1]) k.cyl(s * (w * 0.4 - 0.6), 0, 7.6, 0.25, 5.2, "#9aa1a6", { seg: 8 });
    if (name) nameBoard(k, 0, h + 2.4, 3, [0, 1], Math.min(w + 2, 26), Math.min(5, w * 0.2), name);
    k.lod(2);
    for (let i = -2; i <= 2; i++) k.cyl(i * w / 5, 0, 9.5, 0.18, 0.9, "#8d9499", { seg: 6 });
    k.lod(0);
    if (life) { const p = k.toWorld(0, 0, 10); life.hangouts.push({ kind: "stroll", x: p.x, y: p.y, z: p.z, heading: k.yaw, r: 6, room: 8 }); }
  });
}

/**
 * The facade of a long block round its outline: stone walls to `h`, a glazed shop-front band at the
 * foot, a stone band, a row of tall recessed windows, pilasters every `bay` m, the coping.
 */
function facade(k: Kit, r: readonly P2[], ground: Ground, h: number, o: { bay?: number; stone?: Col; trim?: Col; seed?: number } = {}): void {
  const stone = o.stone ?? STONE, trim = o.trim ?? CAP, bay = o.bay ?? 9;
  k.lod(0);
  ringWalls(k, r, ground, 0, h, stone);
  ringBand(k, r, h, h + 1.3, 0.35, trim);
  k.lod(1);
  ringBand(k, r, 0.2, 5.6, 0.12, GLASS, { gloss: 0.8, night: 0.5 });
  ringBand(k, r, 5.6, 6.6, 0.3, trim);
  ringBand(k, r, h - 1.6, h - 1.1, 0.2, STONE2);
  const nn = edgeNormals(r), rnd = rng(o.seed ?? 5);
  for (let i = 0; i < r.length; i++) {
    const p = r[i]!, q = r[(i + 1) % r.length]!, L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = nn[i]!;
    if (L < bay * 0.8) continue;
    const m = Math.floor(L / bay), ex = (q[0] - p[0]) / L, ez = (q[1] - p[1]) / L, yaw = faceYaw(n), lit = rnd() < 0.6;
    for (let j = 0; j <= m; j++) {
      const t = (L - m * bay) / 2 + j * bay, x = p[0] + ex * t, z = p[1] + ez * t;
      // a pilaster, and between it and the next a tall window
      k.place(x, 0, z, yaw, () => {
        k.box(0, 0, 0.2, 1.1, h - 0.2, 0.5, trim);
        if (j < m && h > 12) k.box(bay / 2, 8, 0.06, bay - 3.2, h - 11, 0.1, GLASS, { gloss: 0.85, night: lit ? 0.3 : 0.08 });
      });
    }
  }
  k.lod(0);
}

// ---- The Avenues -----------------------------------------------------------------------------------

/**
 * The Avenues, Al Rai (the 5th Ring Road on its south, Al Ghazali Road on its east): built over its
 * real outline `ring` (the frame is the world's, its origin at world (ox, oz)). West to east: the
 * first phases' avenues (1st and 2nd Avenue, their cross streets) under long runs of sawtooth
 * skylights; the Grand Plaza's faceted glass roof; the Grand Avenue, a 600 m ETFE barrel vault, to
 * the fourth phase's ribbed dome with its glazed streets (The Forum, Prestige, Electra) running
 * off it, and the big ribbed hall at the east end.
 */
export function* avenuesSteps(k: Kit, ring: readonly P2[], ox: number, oz: number, ground: Ground, life: Life): Generator<void, void, unknown> {
  const H = 24, W = (x: number, z: number): P2 => [x - ox, z - oz];
  const name = { ar: "الأفنيوز", en: "The Avenues" };
  // the massing: the walls and their facade, the roof
  facade(k, ring, ground, H, { bay: 10, seed: 2007 });
  k.lod(0);
  ringFill(k, ring, H, ROOF);
  ringSolids(k, ring, Math.min(...ring.map(([u, v]) => ground(u, v))) - 2, H + 1);
  yield;
  // the first phases: 1st and 2nd Avenue along the middle, their skylights
  const spine0 = W(-4436, 7777), spine1 = W(-3880, 7777);
  k.lod(0);
  k.box((spine0[0] + spine1[0]) / 2, H, spine0[1], spine1[0] - spine0[0], 5, 38, STONE2);
  for (let x = spine0[0] + 4; x < spine1[0] - 12; x += 26) {
    k.box(x + 6, H + 5, spine0[1], 12, 0.6, 32, ETFE, { night: 0.2 });
    k.place(x + 19, H + 5, spine0[1], Math.PI / 2, () => k.roof(0, 0, 0, 30, 3.5, 13, GLASS, { gloss: 0.8, night: 0.3 }));
  }
  // their cross streets: short vaults over the 1st, 2nd Avenue's crossings
  for (const x of [-4342, -4181, -3918]) {
    vault(k, W(x, 7708), W(x, 7752), 30, H, 7, { rib: 5, glow: 0.2 });
    vault(k, W(x, 7802), W(x, 7852), 30, H, 7, { rib: 5, glow: 0.2 });
  }
  // the north range's sawtooth roofs
  sawtooth(k, W(-4455, 7700), W(-4250, 7666), 40, H, 9, 4);
  sawtooth(k, W(-4205, 7640), W(-4080, 7628), 32, H, 9, 4);
  sawtooth(k, W(-3990, 7606), W(-3880, 7600), 40, H, 9, 4);
  sawtooth(k, W(-4330, 7860), W(-4000, 7864), 26, H, 10, 3.5);
  yield;
  // the Grand Plaza: the faceted glass roof
  const plaza: P2[] = [W(-3880, 7680), W(-3790, 7672), W(-3752, 7700), W(-3740, 7760), W(-3770, 7815), W(-3830, 7830), W(-3880, 7805)];
  k.lod(0);
  ringWalls(k, plaza, null, H, H + 4, STONE2);
  pyramidRoof(k, plaza, H + 4, 9, 3.2);
  // the Grand Avenue: the long ETFE vault, east to the fourth phase
  vault(k, W(-3770, 7746), W(-3197, 7622), 38, H, 11, { rib: 6, seg: 10, glow: 0.3 });
  yield;
  // the fourth phase: the big ribbed dome and the glazed streets off it
  latticeDome(k, ...W3(W(-3426, 7559), H), 34, 22, { drum: 3, seg: 28, rows: 8 });
  latticeDome(k, ...W3(W(-3524, 7580), H), 17, 12, { drum: 2, seg: 18, rows: 5 });
  latticeDome(k, ...W3(W(-3296, 7536), H), 13, 9, { drum: 2, seg: 16, rows: 5 });
  for (const [a, b, w] of [
    [[-3650, 7606], [-3540, 7586], 24], [[-3508, 7576], [-3460, 7566], 22], [[-3444, 7586], [-3488, 7650], 22], [[-3416, 7592], [-3398, 7644], 20],
    [[-3400, 7578], [-3330, 7650], 20], [[-3392, 7546], [-3310, 7534], 24], [[-3282, 7532], [-3170, 7516], 24], [[-3285, 7552], [-3285, 7616], 20],
    [[-3698, 7596], [-3698, 7694], 46], [[-3628, 7622], [-3628, 7680], 40], [[-3592, 7640], [-3560, 7690], 22],
  ] as [P2, P2, number][]) vault(k, W(...a), W(...b), w, H, w * 0.3, { rib: 4.5, glow: 0.25 });
  // the east hall: one wide ribbed roof, and the fan of the south-east corner
  vault(k, W(-3182, 7497), W(-3182, 7640), 82, H, 13, { rib: 9, seg: 12, glow: 0.25 });
  vault(k, W(-3226, 7660), W(-3200, 7740), 56, H, 9, { rib: 7, glow: 0.25 });
  // the south range: its blue glazed roof and its small dome
  k.box(...W3(W(-3501, 7770), H), 192, 1.2, 34, "#3f6f9a", { gloss: 0.85, night: 0.3 });
  latticeDome(k, ...W3(W(-3488, 7767), H + 1.2), 14, 10, { seg: 12, rows: 4, a: "#e3e6e2", b: "#c9cfcf" });
  yield;
  // the roof's plant, kept off the skylights
  const busy: [number, number, number, number][] = [[-4450, 7755, -3860, 7800], [-3890, 7670, -3735, 7835]];
  const free = (u: number, v: number) => {
    const x = u + ox, z = v + oz;
    if (busy.some(([a, b, c, d]) => x > a && x < c && z > b && z < d)) return false;
    // (off the Grand Avenue's line; the fourth phase's domes and glazed streets, and the east hall, have none)
    const t = Math.max(0, Math.min(1, ((x + 3770) * 573 + (z - 7746) * -124) / (573 * 573 + 124 * 124)));
    if (Math.hypot(x - (-3770 + 573 * t), z - (7746 - 124 * t)) < 26) return false;
    if (x > -3720 && z < 7700) return false;
    return x < -3240;
  };
  k.lod(1);
  roofPlant(k, ring, H, 170, 2009, free);
  // the car parks' roof decks at the west end: their bays and the cars on them
  k.lod(1);
  for (const [x0, z0, x1, z1] of [[-4515, 7805, -4365, 7880], [-4525, 7722, -4425, 7776]] as const) {
    const [a, b] = W(x0, z0), [c, d] = W(x1, z1);
    k.quad([a, H + 0.06, d], [c, H + 0.06, d], [c, H + 0.06, b], [a, H + 0.06, b], "#8f8e8a");
    k.lod(2);
    for (let x = a + 4; x < c - 4; x += 2.6) for (const z of [b + 8, b + 22, d - 22, d - 8]) k.box(x, H + 0.08, z, 0.12, 0.02, 5, "#f1f0ea");
    k.lod(1);
  }
  yield;
  // the ways in: on the 5th Ring Road side, on Al Ghazali Road's, on the north, each with its name
  const doors: [number, number, boolean][] = [[-4300, 7890, true], [-4050, 7880, false], [-3830, 7845, true], [-3560, 7795, false], [-3330, 7770, true], [-3140, 7640, true],
    [-3125, 7540, false], [-3400, 7470, true], [-3700, 7560, false], [-3990, 7600, true], [-4250, 7650, false], [-4480, 7720, true]];
  for (const [x, z, named] of doors) {
    const e = ringNearest(ring, ...W(x, z));
    portal(k, life, e.p[0], e.p[1], e.n, 18, 15, named ? name : null, ground);
  }
  // the gardens along its south side: palms in a strip between the mall and the ring road's service road
  k.lod(1);
  const rnd = rng(1407);
  for (let x = -4300; x < -3150; x += 22) {
    const e = ringNearest(ring, ...W(x, 7905));
    if (e.n[1] < 0.5) continue;
    const px = e.p[0] + e.n[0] * (10 + rnd() * 6), pz = e.p[1] + e.n[1] * (10 + rnd() * 6);
    k.place(px, ground(px, pz), pz, 0, () => props.datePalm(k, 7 + rnd() * 3, Math.floor(rnd() * 1e6)));
  }
  k.lod(0);
}
const W3 = (p: P2, y: number): V3 => [p[0], y, p[1]];

// ---- Marina Mall -----------------------------------------------------------------------------------

/** an octagonal pavilion, `r` round, `h` to its eaves, under a hipped terracotta roof (Marina Mall's corners, the Crescent's tower) */
function pavilion(k: Kit, x: number, z: number, y0: number, r: number, h: number, roofH: number, wall: Col = STONE): void {
  k.lod(0);
  k.cyl(x, y0, z, r, h - y0, wall, { seg: 8 });
  k.cyl(x, h, z, r + 0.9, 0.8, CAP, { seg: 8 });
  k.cyl(x, h + 0.8, z, r + 1.2, roofH, TERRACOTTA, { seg: 8, top: 0.01 });
  k.lod(1);
  // tall arched windows on each face
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) / 8 * Math.PI * 2, ap = Math.cos(Math.PI / 8) * r + 0.05;
    k.place(x + Math.cos(a) * ap, 0, z + Math.sin(a) * ap, Math.PI / 2 - a, () => {
      k.box(0, h * 0.35, 0, r * 0.45, h * 0.45, 0.12, GLASS, { gloss: 0.85, night: 0.4 });
      k.cyl(0, h * 0.8, 0, r * 0.225, 0.12, GLASS, { seg: 10, axis: "z", gloss: 0.85, night: 0.4 });
    });
  }
  k.lod(0);
}


/**
 * Marina Mall, Salmiya: the long cream block (three floors of shops) on its traced outline, the
 * octagonal pavilions at its corners under their terracotta roofs, the barrel and pyramid
 * skylights down its middle and the big glass dome over the central court with its sail; the
 * glazed entrance on the Gulf Road, where the bridge to the Marina Crescent comes in.
 */
export function marinaMall(k: Kit, ring: readonly P2[], ox: number, oz: number, ground: Ground, life: Life): void {
  const H = 20, W = (x: number, z: number): P2 => [x - ox, z - oz];
  facade(k, ring, ground, H, { bay: 8, seed: 2002 });
  k.lod(0);
  ringFill(k, ring, H + 0.01, ROOF);
  ringSolids(k, ring, Math.min(...ring.map(([u, v]) => ground(u, v))) - 2, H + 1, 20);
  // the skylights down its middle: barrel vaults in pairs, pyramids between them
  for (const [x, z0, z1] of [[8700, 3566, 3600], [8736, 3562, 3600], [8697, 3634, 3656], [8734, 3624, 3646], [8726, 3742, 3770], [8762, 3732, 3752], [8734, 3806, 3828], [8768, 3786, 3820]] as const) {
    vault(k, W(x, z0), W(x, z1), 14, H, 4.5, { rib: 3, glow: 0.3 });
  }
  for (const [x, z] of [[8695, 3621], [8739, 3608], [8725, 3792], [8765, 3772], [8742, 3860]] as const) {
    const [u, v] = W(x, z);
    k.place(u, H, v, Math.PI / 4, () => { k.box(0, 0, 0, 13, 1, 13, CAP); k.cyl(0, 1, 0, 9, 4.5, "#cfdde3", { seg: 4, top: 0.01, gloss: 0.8, night: 0.3 }); });
  }
  // the central court's dome, its drum, the sail over it
  const [dx, dz] = W(8731, 3691);
  k.cyl(dx, H, dz, 17, 3, STONE2, { seg: 24 });
  latticeDome(k, dx, H + 3, dz, 16, 11, { seg: 24, rows: 6, a: "#e7eff2", b: "#a9c4d1", glow: 0.35 });
  k.place(dx, H + 3, dz, 0.5, () => {
    // (the sail: a curved white blade standing over the dome)
    for (let i = 0; i < 6; i++) {
      const t0 = i / 6, t1 = (i + 1) / 6, y = (t: number) => 4 + t * 26, x = (t: number) => -12 + t * 18, w = (t: number) => 9 * (1 - t) + 1;
      faceOut(k, [x(t0), y(t0), -w(t0) / 2], [x(t1), y(t1), -w(t1) / 2], [x(t1), y(t1), w(t1) / 2], [x(t0), y(t0), w(t0) / 2], [-1, 0.6, 0], "#f5f4ef", { both: true, night: 0.25 });
    }
    k.beam(-12, 0, 0, 6, 30, 0, 0.5, "#c8cdd0");
  });
  // the corner pavilions
  for (const [x, z] of [[8652, 3574], [8760, 3550], [8792, 3846], [8714, 3888]] as const) {
    const [u, v] = W(x, z);
    pavilion(k, u, v, Math.min(0, ground(u, v)) - 1.2, 9, H + 4, 6);
    k.solid(u, v, 13, 13, 0, H + 4);
  }
  // the roof's plant
  const busyAt = (u: number, v: number) => Math.abs(u - (8731 - ox)) > 30 || Math.abs(v - (3691 - oz)) > 30;
  k.lod(1);
  roofPlant(k, ring, H, 40, 2002, (u, v) => busyAt(u, v) && Math.abs(u - (8730 - ox)) > 26);
  // the way in from the Gulf Road (the bridge's landing), and the others
  const name = { ar: "مارينا مول", en: "Marina Mall" };
  const n = ringNearest(ring, ...W(8716, 3540));
  portal(k, life, n.p[0] - 14, n.p[1], n.n, 14, 14, name, ground);
  for (const [x, z, named] of [[8796, 3760, true], [8668, 3680, true], [8730, 3900, false]] as const) {
    const e = ringNearest(ring, ...W(x, z));
    portal(k, life, e.p[0], e.p[1], e.n, 12, 12, named ? name : null, ground);
  }
}

/**
 * The Marina Crescent: the arc of restaurants and cafés round the yacht basin (OpenStreetMap's
 * outline), two floors under terracotta roofs, a colonnade and terraces on the water side, the
 * promenade; at its south end the bridge's landing.
 */
export function marinaCrescent(k: Kit, ring: readonly P2[], ox: number, oz: number, ground: Ground, life: Life, marina: P2): void {
  const H = 10, W = (x: number, z: number): P2 => [x - ox, z - oz];
  k.lod(0);
  ringWalls(k, ring, ground, 0, H, "#efe5d0");
  ringBand(k, ring, H, H + 0.8, 0.4, CAP);
  ringFill(k, offsetRing(ring, 0.4), H + 0.8, TERRACOTTA);
  ringSolids(k, ring, Math.min(...ring.map(([u, v]) => ground(u, v))) - 2, H + 0.8, 10, 0.4);
  k.lod(1);
  ringBand(k, ring, 0.3, 4.2, 0.1, GLASS, { gloss: 0.8, night: 0.6 });
  ringBand(k, ring, 4.2, 5, 0.25, CAP);
  ringBand(k, ring, 5.6, 8.6, 0.1, GLASS, { gloss: 0.8, night: 0.45 });
  // the water side: a colonnade under a timber pergola, the café terraces
  const nn = edgeNormals(ring), rnd = rng(2004), [mx, mz] = W(...marina);
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!, q = ring[(i + 1) % ring.length]!, L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = nn[i]!;
    const cx = (p[0] + q[0]) / 2, cz = (p[1] + q[1]) / 2;
    // (only the edges that look towards the basin)
    if (L < 4 || n[0] * (mx - cx) + n[1] * (mz - cz) <= 0) continue;
    k.place(cx, 0, cz, faceYaw(n), () => {
      k.lod(1);
      k.box(0, 4.6, 2.2, L + 0.4, 0.4, 4.6, "#8a6a4a");
      for (let x = -L / 2 + 1; x <= L / 2 - 1; x += 4) k.cyl(x, 0, 4.2, 0.3, 4.6, CAP, { seg: 8 });
      k.lod(2);
      if (rnd() < 0.7) for (let x = -L / 2 + 2; x < L / 2 - 1; x += 4) k.place(x, 0, 7, rnd(), () => { props.plasticTable(k); });
      k.lod(1);
    });
    if (rnd() < 0.4) { const p2 = k.toWorld(cx + n[0] * 7, 0, cz + n[1] * 7); life.hangouts.push({ kind: "sit", x: p2.x, y: p2.y, z: p2.z, heading: faceYaw(n) + Math.PI, r: 3, room: 6 }); }
  }
  // its name, on the side that looks to the road
  const e = ringNearest(ring, ...W(8700, 3460));
  nameBoard(k, e.p[0], H + 1.2, e.p[1], e.n, 16, 2.6, { ar: "مارينا كريسنت", en: "Marina Crescent" });
  k.lod(0);
}

/**
 * The glazed bridge over the Gulf Road from Marina Mall to the Crescent: an air-conditioned glass
 * tube on a steel truss, `top` its floor's height (frame metres) on piers where `clear(u, v)` says
 * there's no road; a stair-and-lift tower at each end.
 */
export function marinaBridge(k: Kit, a: P2, b: P2, floor: number, ground: Ground, clear: (u: number, v: number) => boolean): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = Math.atan2(b[0] - a[0], b[1] - a[1]), w = 6, h = 4.2;
  k.place(a[0], 0, a[1], yaw, () => {
    k.lod(0);
    // the truss and the floor, the tube's glass and its arched roof
    k.box(0, floor - 1.6, L / 2, w + 0.6, 1.6, L, "#b9bfc3");
    k.solid(0, L / 2, w, L, floor - 1.6, floor);
    k.box(-w / 2, floor, L / 2, 0.15, h, L, "#5f8ea6", { gloss: 0.9, night: 0.45 });
    k.box(w / 2, floor, L / 2, 0.15, h, L, "#5f8ea6", { gloss: 0.9, night: 0.45 });
    k.place(0, floor + h, 0, 0, () => {
      for (let i = 0; i < 6; i++) {
        const t0 = Math.PI * i / 6, t1 = Math.PI * (i + 1) / 6, p = (t: number, z: number): V3 => [Math.cos(t) * w / 2, Math.sin(t) * 1.6, z];
        faceOut(k, p(t0, 0), p(t1, 0), p(t1, L), p(t0, L), [Math.cos((t0 + t1) / 2), Math.sin((t0 + t1) / 2), 0], "#dfe8ec", { gloss: 0.7, night: 0.3 });
      }
    });
    k.lod(1);
    for (let z = 0; z <= L; z += 3) for (const s of [-1, 1]) k.box(s * w / 2, floor, z, 0.25, h, 0.25, "#d9dcdc");
    k.box(0, floor - 1.7, L / 2, w - 1, 0.1, L, "#ffe6b8", { night: 0.6 });
    // the piers, where they stand clear of the road
    k.lod(0);
    for (let z = 10; z < L - 6; z += 2) {
      const [u, v] = [a[0] + Math.sin(yaw) * z, a[1] + Math.cos(yaw) * z];
      if (!clear(u, v)) continue;
      const g = ground(u, v);
      k.box(0, g - 1, z, 1.6, floor - 1.6 - g + 1, 1.6, "#cfd2d1");
      k.solid(0, z, 1.6, 1.6, g - 1, floor - 1.6);
      z += 14;
    }
    // the stair and lift towers at its ends
    for (const z of [-4, L + 4]) {
      const [u, v] = [a[0] + Math.sin(yaw) * z, a[1] + Math.cos(yaw) * z], g = Math.min(0, ground(u, v)) - 1;
      k.box(0, g, z, 9, floor + h + 1.5 - g, 8, STONE);
      k.box(0, floor + h + 1.5, z, 10, 0.6, 9, CAP);
      k.box(0, g + 1, z + (z < 0 ? -4.05 : 4.05), 5, 12, 0.1, GLASS, { gloss: 0.85, night: 0.5 });
      k.solid(0, z, 9, 8, g, floor + h + 1.5);
    }
  });
}

/**
 * Yachts and motor boats moored in a basin: rows of berths off pontoons, at the points `spots`
 * (frame x, z; each its heading), on the water at `sea`.
 */
export function moored(k: Kit, spots: readonly [number, number, number][], sea: number, seed: number): void {
  const rnd = rng(seed);
  k.lod(1);
  for (const [x, z, yaw] of spots) {
    const L = 10 + rnd() * 14, B = L * 0.3, hull = rnd() < 0.8 ? "#f4f4f1" : rnd() < 0.5 ? "#1f2b3a" : "#2c5f86";
    k.place(x, sea, z, yaw, () => {
      k.box(0, -0.6, 0, B, 1.8, L * 0.72, hull);
      k.roof(0, -0.6, L * 0.36 + L * 0.07, B, 1.8, L * 0.14, hull, { yaw: Math.PI / 2, lean: 0 });
      k.box(0, 1.2, -L * 0.08, B * 0.78, 1.5, L * 0.38, "#f7f7f4");
      k.box(0, 1.6, L * 0.06, B * 0.8, 0.9, 0.12, "#30414f", { gloss: 0.9 });
      if (L > 18) k.box(0, 2.7, -L * 0.1, B * 0.6, 1.2, L * 0.24, "#f7f7f4");
      k.lod(2);
      k.beam(0, 2.7, -L * 0.05, 0, 5 + rnd() * 3, -L * 0.05, 0.12, "#c9cccd");
      k.lod(1);
    });
  }
  k.lod(0);
}

export const MALL_PAVING = PAVING;

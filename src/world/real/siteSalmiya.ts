/**
 * Salmiya's two museum complexes, on their real plans (the satellite picture for where each part
 * stands, OpenStreetMap for the outlines):
 *
 * - The Scientific Center on the Gulf Road: the original centre (2000) of sand-coloured precast
 *   blocks with battered walls and rows of white sawtooth skylights, its white tensile "sails"
 *   (the tall cone by the west lawn and the chain of saddle roofs over the entrance hall), the
 *   dhow harbour behind its breakwater with the old dhows moored in it, and the expansion's long
 *   rounded hall under its floating white "cloud" roof (solar panels on top).
 *
 * The frames: u (the Kit's x) along the shore, v (z) towards the sea.
 */
import { rng, type Kit } from "../kit/Kit";
import * as props from "../kit/lib/props";
import type { P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";
import { jet, onWall } from "./southParts";
import { fin, strip } from "../kit/lib/bars";
import { fan, hang, lamp, palm, pathStrip, plaque, upQuad } from "./siteBuildersExtra";

type V3 = [number, number, number];
const SAND = "#d9c8a6", SAND_DARK = "#c7b38e", TENT = "#f6f5f0", GLASS = "#5f8ea8", PAVE = "#e3d7bf", TIMBER = "#8a6a4c", STEEL = "#b9bfc4";

/** a surface over (s, t) in [0, 1]², `nu` by `nv` quads, seen from both sides */
function sheet(k: Kit, nu: number, nv: number, at: (s: number, t: number) => V3, col: string, night = 0): void {
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    k.quad(at(i / nu, j / nv), at((i + 1) / nu, j / nv), at((i + 1) / nu, (j + 1) / nv), at(i / nu, (j + 1) / nv), col, { both: true, night });
  }
}

/**
 * A block of the precast centre from (x0, z0) to (x1, z1), `h` high on the ground at y: its walls
 * battered in by `b` at the top, a dark band of windows along the face looking +z (`band`), the
 * parapet a shade darker.
 */
function block(k: Kit, x0: number, z0: number, x1: number, z1: number, y: number, h: number, b = 1.2, band = true): void {
  k.lod(0);
  const lo: V3[] = [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]];
  const hi: V3[] = [[x0 + b, y + h, z0 + b], [x1 - b, y + h, z0 + b], [x1 - b, y + h, z1 - b], [x0 + b, y + h, z1 - b]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    k.quad(lo[j]!, lo[i]!, hi[i]!, hi[j]!, i % 2 ? SAND_DARK : SAND, { grain: "slab" });
  }
  k.box((x0 + x1) / 2, y - 0.4, (z0 + z1) / 2, x1 - x0 + 0.4, 1, z1 - z0 + 0.4, "#a8987a", { grain: "slab" });
  upQuad(k, hi[0]!, hi[1]!, hi[2]!, hi[3]!, "#d2c3a5");
  k.solid((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 - b, z1 - z0 - b, 0, h + y);
  k.lod(1);
  // (the parapet's coping, and the bands of the precast panels)
  for (const [a, c] of [[0, 1], [2, 3]] as const) k.box((hi[a]![0] + hi[c]![0]) / 2, y + h, hi[a]![2] + (a === 0 ? 0.3 : -0.3), Math.abs(hi[c]![0] - hi[a]![0]), 0.7, 0.6, "#bfae8b");
  for (const [a, s] of [[0, 1], [1, -1]] as const) k.box(hi[a]![0] + s * 0.3, y + h, (hi[0]![2] + hi[2]![2]) / 2, 0.6, 0.7, z1 - z0 - b * 2 - 1.2, "#bfae8b");
  // (the joints between the precast panels, up each wall as it leans in, a course round it at each floor)
  for (let i = 0; i < 4; i++) {
    const A = lo[i]!, B = lo[(i + 1) % 4]!, C = hi[i]!, D = hi[(i + 1) % 4]!, L = Math.hypot(B[0] - A[0], B[2] - A[2]), n = Math.max(2, Math.round(L / 6));
    for (let j = 1; j < n; j++) { const t = j / n; k.beam(A[0] + (B[0] - A[0]) * t, y + 0.5, A[2] + (B[2] - A[2]) * t, C[0] + (D[0] - C[0]) * t, y + h, C[2] + (D[2] - C[2]) * t, 0.22, "#c9b78f"); }
    for (let f = 4; f < h - 1; f += 4) { const t = f / h, p = (q: V3, u: V3, m: 0 | 2) => q[m] + (u[m] - q[m]) * t; k.beam(p(A, C, 0), y + f, p(A, C, 2), p(B, D, 0), y + f, p(B, D, 2), 0.2, "#c9b78f"); }
  }
  // the plant on the roof, clear of the skylights' middle
  if (x1 - x0 > 30 && z1 - z0 > 24) for (let i = 0, n = Math.floor((x1 - x0) / 9); i < n; i++) { const x = x0 + b + 5 + i * 9; k.box(x, y + h, z0 + b + 3.4, 3.2, 1.7, 2.2, i % 3 ? "#c9cbc8" : "#b8bbb9"); k.cyl(x, y + h + 1.7, z0 + b + 3.4, 0.8, 0.22, "#6d7378", { seg: 10 }); }
  if (band) {
    const t = 0.55, zz = z1 - b * t - 0.05;
    k.quad([x0 + b * t + 1, y + h * t - 1.2, zz], [x1 - b * t - 1, y + h * t - 1.2, zz], [x1 - b * t - 1, y + h * t + 0.6, zz - 0.1], [x0 + b * t + 1, y + h * t + 0.6, zz - 0.1], "#33414a", { gloss: 0.7, night: 0.5 });
  }
}

/** a row of white sawtooth skylights, `n` of them from (x0, z) to (x1, z) on a roof at y, their glass looking −z */
function sawtooth(k: Kit, x0: number, x1: number, z: number, y: number, n: number, d = 7, h = 3.4): void {
  k.lod(1);
  const w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w, m = a + w / 2, b = a + w;
    k.tri([a, y, z + d / 2], [b, y, z + d / 2], [m, y + h, z - d / 2], TENT, { both: true });
    k.tri([a, y, z + d / 2], [m, y + h, z - d / 2], [a, y, z - d / 2], "#e9e6de", { both: true });
    k.tri([b, y, z + d / 2], [b, y, z - d / 2], [m, y + h, z - d / 2], "#e9e6de", { both: true });
    k.tri([a, y, z - d / 2], [m, y + h, z - d / 2], [b, y, z - d / 2], "#7fa6bb", { both: true, gloss: 0.8, night: 0.4 });
  }
}

/**
 * a tensile tent: a cone of fabric from a mast top at (x, top, z) down to an edge of `n` points round an
 * ellipse (rx, rz), anchored low and high in turn (the scallops), on its mast
 */
function coneTent(k: Kit, x: number, z: number, y: number, rx: number, rz: number, top: number, lowEdge: number, highEdge: number, n = 10): void {
  k.lod(0);
  const edge = (a: number, i: number): V3 => [x + Math.sin(a) * rx, y + (i % 2 ? highEdge : lowEdge), z + Math.cos(a) * rz];
  // (the fabric steep by the mast, flattening out to its scalloped edge)
  sheet(k, n * 2, 4, (s, t) => {
    const a = s * Math.PI * 2, e = y + lowEdge + (highEdge - lowEdge) * (0.5 - 0.5 * Math.cos(a * n / 2));
    return [x + Math.sin(a) * rx * t, top + (e - top) * t ** 0.6, z + Math.cos(a) * rz * t];
  }, TENT, 0.25);
  k.beam(x, y, z, x, top + 2.5, z, 0.5, STEEL);
  k.lod(1);
  for (let i = 0; i < n; i += 2) { const p = edge(i / n * Math.PI * 2, i); k.beam(p[0], y, p[2], p[0], p[1], p[2], 0.22, STEEL); }
  k.solid(x, z, 1.2, 1.2, 0, top - y);
}

/** a saddle of fabric (a hyperbolic paraboloid) over the square `s` wide at (x, z), turned `yaw`: high at its ends along x, low at its sides */
function saddle(k: Kit, x: number, z: number, y: number, s: number, yaw: number, hi: number, lo: number): void {
  k.place(x, y, z, yaw, () => {
    k.lod(0);
    sheet(k, 6, 6, (a, b) => {
      const u = (a - 0.5) * s, v = (b - 0.5) * s, p = (2 * a - 1), q = (2 * b - 1);
      return [u, (hi + lo) / 2 + (hi - lo) / 2 * (p * p - q * q) - 0.6 * (1 - p * p) * (1 - q * q), v];
    }, TENT, 0.25);
    for (const sx of [-1, 1]) k.beam(sx * s / 2, 0, 0, sx * s / 2, hi + 1.5, 0, 0.4, STEEL);
    k.lod(1);
    for (const sz of [-1, 1]) k.beam(0, 0, sz * s / 2, 0, lo, sz * s / 2, 0.25, STEEL);
  });
}

/** the expansion's hall (its outline in the frame, from OpenStreetMap) */
const EXPANSION: P2[] = [[15, -23], [18, -28], [22, -32], [31, -37], [37, -38], [76, -37], [126, -35], [134, -33], [142, -28], [146, -24], [151, -19], [156, -11], [159, -4], [160, 5], [159, 13], [157, 19], [154, 28], [149, 33], [144, 38], [137, 43], [129, 46], [119, 47], [113, 47], [108, 46], [100, 43], [39, 12], [33, 9], [28, 7], [25, 4], [21, 2], [18, -2], [15, -6]];
/** the dhow harbour's water, and the breakwater round it to the point */
const HARBOUR: P2[] = [[-64, 35], [6, 35], [6, 63], [-64, 63]];

/** a polygon pulled in by `d` towards its middle */
function shrink(pts: readonly P2[], d: number): P2[] {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return pts.map(([x, z]) => { const L = Math.hypot(x - cx, z - cz) || 1; return [x - (x - cx) / L * d, z - (z - cz) / L * d]; });
}

export function* scientificCentre(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const rnd = rng(2000), y = c.ground(-60, -10), sea = c.sea;
  // ---- the forecourts and the promenade -------------------------------------------------------------
  k.lod(0);
  fan(k, [[-200, -40], [-5, -40], [-5, 34], [-95, 34], [-95, 55], [-200, 55]], y + 0.06, PAVE);
  fan(k, [[-5, -40], [170, -40], [170, 52], [-5, 52]], y + 0.05, "#ddd2bb");
  // (the fountain by the west lawn)
  k.cyl(-127, y, -35, 8, 0.6, SAND, { seg: 18 });
  k.cyl(-127, y + 0.5, -35, 7.4, 0.06, "#3d8fa6", { seg: 18, gloss: 0.9 });
  jet(k, -127, y + 0.56, -35, 3.6); for (let i = 0; i < 8; i++) jet(k, -127 + Math.cos(i / 8 * Math.PI * 2) * 5, y + 0.56, -35 + Math.sin(i / 8 * Math.PI * 2) * 5, 1.8, i / 8);
  hang(k, c.life, "sit", -127, -25, 0, 5, 3, y);
  yield;
  // ---- the original centre: its blocks, sawtooth skylights, the sails ---------------------------------
  block(k, -150, 0, -100, 45, y, 12);
  block(k, -136, -26, -100, 0, y, 9, 1, false);
  block(k, -80, -45, 0, 32, y, 15, 1.6);
  block(k, -100, 30, -60, 46, y, 8, 0.8);
  sawtooth(k, -142, -102, 14, y + 12, 6);
  sawtooth(k, -72, -6, -11, y + 15, 8);
  sawtooth(k, -72, -6, 8, y + 15, 8);
  k.lod(1);
  for (let i = 0; i < 6; i++) k.box(-54 + i * 7.5, y + 15, 28, 6, 0.8, 6, "#7fa6bb", { gloss: 0.9, night: 0.45 });
  // (the name over the door on the Gulf Road side)
  k.lod(1);
  k.place(-40, y, -44.2, Math.PI, () => k.sign(0, 10.5, 0, 22, 2.2, { ar: "المركز العلمي", en: "The Scientific Center", style: "plate", bg: SAND, fg: "#1f4f7a" }, { night: 0.5 }));
  yield;
  // the tall cone by the west lawn; the chain of saddles over the entrance hall; the little tent at the point
  coneTent(k, -160, 21, y, 14, 21, y + 24, 3, 8, 10);
  const chain: [number, number][] = [[-100, -24], [-92, -4], [-83, 17], [-72, 38]];
  chain.forEach(([x, z], i) => saddle(k, x, z, y, 21, Math.atan2(-(chain[Math.min(i + 1, 3)]![1] - chain[Math.max(i - 1, 0)]![1]), chain[Math.min(i + 1, 3)]![0] - chain[Math.max(i - 1, 0)]![0]) + Math.PI / 2, 20 - i * 1.5, 11));
  k.solid(-86, 7, 20, 60, 0, 19);
  coneTent(k, -80, 57, y, 5, 6, y + 9, 1.5, 3.5, 6);
  hang(k, c.life, "queue", -96, -38, Math.PI, 6, 3, y);
  hang(k, c.life, "wait", -70, -42, Math.PI, 4, 2, y);
  yield;
  // ---- the dhow harbour ---------------------------------------------------------------------------
  {
    // (the water at the sea's height, or over the ground where the terrain has the basin as land)
    let top = -Infinity;
    for (let x = -64; x <= 6; x += 7) for (let z = 35; z <= 63; z += 7) top = Math.max(top, c.ground(x, z));
    const wy = Math.max(Math.min(sea + 0.1, y - 1.2), top + 0.08), dy = Math.max(y + 0.2, wy + 0.9);
    k.lod(0);
    fan(k, HARBOUR, wy, "#2c6f80", { gloss: 0.95 });
    // the quays round it: a timber deck along the breakwater to its point, the stone quay on the east
    upQuad(k, [-98, dy, 63], [6, dy, 63], [6, dy, 70], [-92, dy, 70], TIMBER);
    upQuad(k, [-98, dy, 63], [-92, dy, 70], [-82, dy, 79], [-86, dy, 66], TIMBER);
    upQuad(k, [6, dy, 30], [13, dy, 30], [13, dy, 70], [6, dy, 70], "#cfc3aa");
    for (const [ax, az, bx, bz] of [[-64, 63, 8, 63], [6, 35, 6, 63], [-64, 35, -64, 63], [-64, 35, 6, 35]] as const) k.quad([ax, wy - 1, az], [bx, wy - 1, bz], [bx, dy, bz], [ax, dy, az], "#b4a88e", { both: true });
    k.solid(-45, 66.5, 106, 7, -2, 0.2);
    k.lod(1);
    for (let x = -96; x <= 6; x += 2.5) k.box(x, dy, 69.8, 0.08, 1.05, 0.08, STEEL);
    k.box(-45, dy + 1, 69.8, 104, 0.08, 0.1, STEEL);
    k.solid(-45, 69.8, 104, 0.3, 0.2, 1.25);
    for (let x = -90; x <= 0; x += 18) lamp(k, c.life, x, 67.5, 4.4, dy);
    // the old dhows moored in it (the centre keeps seven; the biggest three here)
    k.lod(0);
    k.place(-40, wy + 0.4, 44, 0.02, () => props.dhow(k));
    k.place(-18, wy + 0.4, 55, -0.03, () => props.dhow(k));
    k.place(-52, wy + 0.4, 56, Math.PI + 0.04, () => props.dhow(k));
    hang(k, c.life, "stroll", -45, 66.5, 0, 6, 30, dy);
  }
  // the seafront promenade on the west, palms and lamps, the sea wall
  k.lod(0);
  pathStrip(k, c, [[-200, 59], [-100, 59]], 8, PAVE, 0.12);
  k.lod(1);
  for (let x = -195; x < -100; x += 12) { palm(k, x, 54, 7 + rnd() * 2.5, Math.floor(rnd() * 1e6), c.ground(x, 54)); lamp(k, c.life, x + 6, 62.5, 4.4, c.ground(x + 6, 62)); }
  k.box(-150, c.ground(-150, 63) + 0.1, 63.4, 100, 0.9, 0.4, SAND_DARK);
  k.solid(-150, 63.4, 100, 0.4, 0, 1);
  hang(k, c.life, "stroll", -150, 59, 0, 6, 40, c.ground(-150, 59));
  yield;
  // ---- the expansion: the long rounded hall under its floating cloud roof -------------------------------
  {
    const inner = shrink(EXPANSION, 5), H = 17, R = H + 1.8;
    k.lod(0);
    for (let i = 0; i < inner.length; i++) {
      const a = inner[i]!, b = inner[(i + 1) % inner.length]!;
      // (glass on the sea side, sand panels with glass slots on the road side)
      const sea = (a[1] + b[1]) / 2 > 5;
      k.quad([b[0], y, b[1]], [a[0], y, a[1]], [a[0], y + H, a[1]], [b[0], y + H, b[1]], sea ? GLASS : SAND, sea ? { gloss: 0.8, night: 0.5, both: true } : { both: true });
    }
    fan(k, inner, y + H, "#cfc6b4");
    // the landward wall: stone piers at every bay, tall slots of glass between them, the great glazed way in under its canopy
    k.lod(1);
    for (let i = 0; i < inner.length; i++) {
      const a = inner[i]!, b = inner[(i + 1) % inner.length]!;
      if ((a[1] + b[1]) / 2 > 5) { onWall(k, a, b, y, L => { for (let j = 0, n = Math.max(1, Math.round(L / 3)); j <= n; j++) k.box(L * j / n, 0, 0.12, 0.14, H, 0.3, "#dfe3e4"); for (const v of [4.2, 8.4, 12.6]) k.box(L / 2, v, 0.1, L, 0.14, 0.24, "#dfe3e4"); }); continue; }
      onWall(k, b, a, y, L => {
        const n = Math.max(1, Math.round(L / 6.2)), w = L / n;
        k.box(L / 2, -0.3, 0.16, L + 0.2, 1.1, 0.5, "#a8987a", { grain: "slab" }); k.box(L / 2, 6.4, 0.1, L, 0.35, 0.3, "#c9b78f"); k.box(L / 2, 12.2, 0.1, L, 0.35, 0.3, "#c9b78f");
        for (let j = 0; j < n; j++) {
          const x = (j + 0.5) * w;
          k.box(j * w, 0, 0.22, 0.7, H, 0.7, "#cbb98f");
          if (w < 4) continue;
          k.box(x, 7.3, 0.06, w * 0.42, 4.3, 0.12, "#3e5663", { gloss: 0.8, night: 0.5 }); k.box(x, 1.5, 0.06, w * 0.42, 4.2, 0.12, "#3e5663", { gloss: 0.8, night: 0.35 });
          k.box(x, 7.2, 0.14, 0.1, 4.4, 0.18, "#dfe3e4"); k.box(x, 1.4, 0.14, 0.1, 4.4, 0.18, "#dfe3e4");
        }
      });
    }
    k.place(88, y, -33.1, Math.PI, () => {
      // (glass between steel posts, three pairs of doors, a flat canopy on round columns)
      k.box(0, 0, 0.3, 19, 5.6, 0.5, "#48616e", { gloss: 0.85, night: 0.7 });
      for (let j = 0; j <= 8; j++) k.box(-9.5 + j * 19 / 8, 0, 0.6, 0.14, 5.6, 0.16, "#dfe3e4"); k.box(0, 2.7, 0.6, 19, 0.16, 0.18, "#dfe3e4");
      for (const x of [-4.75, 0, 4.75]) for (const e of [-1, 1]) { k.box(x + e * 0.62, 0.05, 0.62, 1.16, 2.6, 0.08, "#6f8a96", { gloss: 0.9, night: 0.8 }); k.box(x + e * 0.12, 0.9, 0.7, 0.05, 0.8, 0.06, "#dfe3e4"); }
      k.box(0, 5.6, 2.6, 21, 0.4, 5.6, "#f4f3ef"); for (const x of [-9, -3, 3, 9]) k.cyl(x, 0, 4.7, 0.22, 5.6, "#e7e5df", { seg: 12 });
    });
    // the roof: a thick white slab over it all, its edge rounded, on slender columns
    fan(k, EXPANSION, y + R, "#f4f3ef");
    for (let i = 0; i < EXPANSION.length; i++) {
      const a = EXPANSION[i]!, b = EXPANSION[(i + 1) % EXPANSION.length]!;
      k.quad([b[0], y + R - 1.6, b[1]], [a[0], y + R - 1.6, a[1]], [a[0], y + R, a[1]], [b[0], y + R, b[1]], "#ecebe6", { both: true });
    }
    // (its soffit, seen from under it)
    {
      const cx = EXPANSION.reduce((t, p) => t + p[0], 0) / EXPANSION.length, cz = EXPANSION.reduce((t, p) => t + p[1], 0) / EXPANSION.length, yy = y + R - 1.6;
      for (let i = 0; i < EXPANSION.length; i++) {
        const a = EXPANSION[i]!, b = EXPANSION[(i + 1) % EXPANSION.length]!;
        const up = (a[1] - cz) * (b[0] - cx) - (a[0] - cx) * (b[1] - cz) > 0;
        if (up) k.tri([cx, yy, cz], [b[0], yy, b[1]], [a[0], yy, a[1]], "#dcdad3");
        else k.tri([cx, yy, cz], [a[0], yy, a[1]], [b[0], yy, b[1]], "#dcdad3");
      }
    }
    k.solid(87, 5, 120, 60, 0, R);
    k.lod(1);
    for (let i = 0; i < EXPANSION.length; i += 3) {
      const [px, pz] = EXPANSION[i]!, [ix, iz] = inner[i]!;
      const x = (px + ix) / 2, z = (pz + iz) / 2;
      k.cyl(x, y, z, 0.35, R - 1.6, "#e7e5df", { seg: 6, caps: false });
    }
    // the solar panels in rows over the roof, round its open middle
    const inside = shrink(EXPANSION, 6);
    for (let x = 30; x < 150; x += 6) for (let z = -30; z < 40; z += 3.4) {
      let ins = false;
      for (let i = 0, j = inside.length - 1; i < inside.length; j = i++) {
        const [xi, zi] = inside[i]!, [xj, zj] = inside[j]!;
        if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) ins = !ins;
      }
      if (!ins || (Math.abs(x - 90) < 14 && Math.abs(z - 5) < 12 - Math.abs(x - 90) * 0.4)) continue;
      k.place(x, y + R + 0.3, z, 0, () => k.quad([-2.6, 0, 1.3], [2.6, 0, 1.3], [2.6, 0.7, -1.3], [-2.6, 0.7, -1.3], "#2a3d5c", { gloss: 0.8 }));
    }
    k.place(88, y, -38.6, Math.PI, () => k.sign(0, 7, 0, 14, 1.5, { ar: "المركز العلمي", en: "The Scientific Center", style: "plate", bg: "#f4f3ef", fg: "#1f4f7a" }, { night: 0.5 }));
    hang(k, c.life, "queue", 60, -41, Math.PI, 6, 3, y);
    hang(k, c.life, "sit", 120, 50, 0, 6, 6, y);
  }
  // palms along the road side
  k.lod(1);
  for (let x = -190; x < -110; x += 13) palm(k, x, -42, 7 + rnd() * 2, Math.floor(rnd() * 1e6), c.ground(x, -42));
  k.place(-180, c.ground(-180, -40), -40, Math.PI, () => plaque(k, 0, 0, 4.4, { ar: "المركز العلمي", en: "The Scientific Center" }, "#1f4f7a", "#ffffff"));
}

// ---- Sheikh Abdullah Al Salem Cultural Centre ------------------------------------------------------

const CREAM = "#e8e0cf", CREAM_SHADE = "#d6ccb8", WHITE = "#f1efe9";

/** the spines' plans (x0, x1, z0, z1), their height, their terraces and which way they step down; the blocks', and their heights at either end */
const SPINES: readonly [number, number, number, number, number, number, 1 | -1][] = [
  [-51, -24, -110, 22, 24, 4, -1],
  [-75, -48, 40, 166, 24, 4, 1],
  [28, 42, -101, 20, 22, 4, -1],
  [39, 64, 32, 160, 24, 4, 1],
  [118, 136, -117, 18, 24, 4, -1],
  [136, 152, 32, 169, 24, 4, 1],
];
const BLOCKS: readonly [number, number, number, number, number, number][] = [
  [-71, -51, -50, 20, 9, 18],
  [-44, -12, -65, 20, 8, 19],
  [-89, -60, 43, 126, 18, 8],
  [-55, -19, 47, 121, 19, 8],
  [5, 28, -61, 13, 8, 18],
  [45, 80, -50, 20, 9, 19],
  [77, 100, -47, -7, 8, 13],
  [23, 39, 52, 117, 17, 8],
  [64, 82, 43, 119, 19, 8],
  [-12, 19, 92, 135, 12, 7],
  [109, 118, -63, 9, 8, 15],
  [136, 165, -72, 9, 9, 19],
  [111, 136, 29, 101, 19, 9],
  [152, 170, 34, 101, 18, 9],
];
/** is there a building against the wall at (x, z)? (No windows go where nobody could see them.) */
const against = (x: number, z: number): boolean => [...SPINES, ...BLOCKS].some(([x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 + 1 && z < z1 - 1);

/**
 * a museum block from (x0, z0) to (x1, z1): cream stone, its roof a single slope from `h0` at z0 to `h1`
 * at z1, its ends cut on the slant, tall slots of glass down its long sides
 */
function museumBlock(k: Kit, x0: number, x1: number, z0: number, z1: number, y: number, h0: number, h1: number): void {
  k.lod(0);
  const A: V3 = [x0, y, z0], B: V3 = [x1, y, z0], C: V3 = [x1, y, z1], D: V3 = [x0, y, z1];
  const At: V3 = [x0, y + h0, z0 + 3], Bt: V3 = [x1, y + h0, z0 + 3], Ct: V3 = [x1, y + h1, z1 - 2], Dt: V3 = [x0, y + h1, z1 - 2];
  const cut = { grain: "ashlar" } as const;
  k.quad(B, A, At, Bt, CREAM_SHADE, cut);
  k.quad(D, C, Ct, Dt, CREAM, cut);
  k.quad(C, B, Bt, Ct, CREAM, cut);
  k.quad(A, D, Dt, At, CREAM_SHADE, cut);
  upQuad(k, At, Bt, Ct, Dt, "#c9c1b1");
  // (its roof lies between raised edges, a coping on them)
  for (const x of [x0 + 0.22, x1 - 0.22]) k.beam(x, y + h0 + 0.12, z0 + 2.9, x, y + h1 + 0.12, z1 - 1.9, 0.5, WHITE, { tall: 0.62 });
  k.box((x0 + x1) / 2, y + h0 - 0.2, z0 + 3.1, x1 - x0 + 0.1, 0.62, 0.5, WHITE); k.box((x0 + x1) / 2, y + h1 - 0.2, z1 - 2.1, x1 - x0 + 0.1, 0.62, 0.5, WHITE);
  k.box((x0 + x1) / 2, y - 0.3, (z0 + z1) / 2, x1 - x0 + 0.3, 0.75, z1 - z0 + 0.3, "#b9ae98", { grain: "slab" });
  k.solid((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 0, y + Math.min(h0, h1));
  k.lod(1);
  // (the slots of glass down both long sides)
  const n = Math.max(2, Math.floor((z1 - z0) / 9));
  for (let i = 0; i < n; i++) {
    const z = z0 + 5 + (z1 - z0 - 10) * (i + 0.5) / n, h = h0 + (h1 - h0) * (z - z0) / (z1 - z0) - 3;
    for (const [x, s] of [[x0 - 0.05, -1], [x1 + 0.05, 1]] as const) {
      if (against(x + s, z)) continue;
      k.quad([x, y + 1, z + s * 1.2], [x, y + 1, z - s * 1.2], [x, y + h, z - s * 1.2], [x, y + h, z + s * 1.2], "#4f6f82", { gloss: 0.8, night: 0.45 });
      // (stone fins stood out either side of the glass, a hood over it, its bars)
      k.place(x, y, z, s * Math.PI / 2, () => { for (const e of [-1, 1]) fin(k, e * 1.36, 0.45, 0, 0.3, h - 0.45, 0.55, WHITE); for (let v = 3; v < h - 0.6; v += 2.2) strip(k, 0, v, 0.04, 2.42, 0.12, "#d7dadb"); });
      k.box(x + s * 0.24, y + h, z, 0.62, 0.28, 3.02, WHITE);
    }
  }
  // the roof's seams down the slope, a row of raised rooflights along the middle of it, plant behind a screen at the top
  const slope = (h1 - h0) / (z1 - z0 - 5), up = (z: number) => y + h0 + slope * (z - z0 - 3), L = z1 - z0;
  for (let x = x0 + 2.5; x < x1 - 1.5; x += 2.5) { const a = up(z0 + 3.4) + 0.04, b = up(z1 - 2.4) + 0.04; upQuad(k, [x - 0.06, a, z0 + 3.4], [x + 0.06, a, z0 + 3.4], [x + 0.06, b, z1 - 2.4], [x - 0.06, b, z1 - 2.4], "#b7af9f"); }
  const rows = Math.max(2, Math.floor(L / 11)), wide = Math.min(6, (x1 - x0) * 0.45);
  for (let i = 0; i < rows; i++) { const z = z0 + 8 + (L - 17) * i / Math.max(1, rows - 1), x = (x0 + x1) / 2, Y = up(z); k.box(x, Y - 0.7, z, wide + 0.4, 1.35, 2.2, WHITE); k.box(x, Y + 0.65, z, wide, 0.1, 1.8, "#7f9aa8", { gloss: 0.8, night: 0.35 }); }
}

/** a spine: a long white building, terraced down its length (from `h` at z0 by `steps`), its glass galleries along the top */
function spine(k: Kit, x0: number, x1: number, z0: number, z1: number, y: number, h: number, steps: number, down: 1 | -1): void {
  k.lod(0);
  for (let i = 0; i < steps; i++) {
    const a = z0 + (z1 - z0) * i / steps, b = z0 + (z1 - z0) * (i + 1) / steps, hh = h - (down > 0 ? i : steps - 1 - i) * (h / (steps + 1.5));
    const x = (x0 + x1) / 2, z = (a + b) / 2, W = x1 - x0, L = Math.abs(b - a), T = y + hh;
    k.lod(0);
    k.box(x, y, z, W, hh, L + 0.02, WHITE, { grain: "ashlar" });
    k.box(x, y + hh - 3.2, z, W + 0.3, 2.2, L - 1, "#46606f", { gloss: 0.8, night: 0.5 });
    // a parapet with its coping round each terrace, the roof sunk behind it
    k.box(x, T, z, W - 0.7, 0.05, L - 0.7, "#c9c1b1", { grain: "slab" });
    for (const e of [-1, 1]) { k.box(x + e * (W / 2 - 0.18), T, z, 0.42, 0.85, L, WHITE); k.box(x, T, z + e * (L / 2 - 0.18), W - 0.8, 0.85, 0.36, WHITE); }
    k.box(x, y - 0.3, z, W + 0.3, 0.9, L + 0.1, "#b9ae98", { grain: "slab" });
    k.solid(x, z, W, L, 0, T);
    k.lod(1);
    // the gallery's glass between white fins; under it doors and tall windows at the foot of the walls
    const n = Math.max(3, Math.round(L / 3.4));
    for (const e of [-1, 1]) k.place(x + e * W / 2, y, z, e * Math.PI / 2, () => {
      for (let j = 0; j <= n; j++) fin(k, -L / 2 + 0.5 + (L - 1) * j / n, hh - 3.3, 0.1, 0.18, 2.4, 0.36, "#f6f4ee");
      const high = Math.min(4.2, hh - 4.4);
      for (let j = 0; j < n && high >= 2; j += 2) {
        // (its stone surround, the glass in it, a sill's shade over it)
        const q = -L / 2 + 0.5 + (L - 1) * (j + 0.5) / n;
        if (against(x + e * (W / 2 + 1), z - e * q)) continue;
        strip(k, q, 0.6, 0.05, 2.3, high + 0.3, "#e2dbcb"); strip(k, q, 0.6, 0.08, 1.7, high, "#46606f", { gloss: 0.8, night: 0.4 }); strip(k, q, 0.6, 0.1, 0.1, high, "#dfe3e4");
        k.box(q, 0.6 + high, 0.2, 2.3, 0.16, 0.5, "#e2dbcb");
      }
    });
    // the plant on it, in its row, and the rooflights
    const m = Math.max(1, Math.floor((L - 6) / 8));
    for (let j = 0; j < m; j++) {
      const q = z - L / 2 + 4 + (L - 8) * (j + 0.5) / m;
      k.box(x - W / 4, T + 0.05, q, 2.6, 1.5, 2, "#c9cbc8"); k.cyl(x - W / 4, T + 1.55, q, 0.75, 0.22, "#6d7378", { seg: 8 });
      k.box(x + W / 5, T + 0.05, q, 3.4, 0.55, 2.4, WHITE); k.box(x + W / 5, T + 0.6, q, 3, 0.08, 2, "#7f9aa8", { gloss: 0.8, night: 0.35 });
    }
    k.box(x - W / 4 + 1.8, T + 0.35, z, 0.6, 0.5, L - 7, "#b2b5b4");
  }
}

/**
 * the great steel lattice: a ribbon from (ax, az) to (bx, bz) bowed `bow` to one side, `W` wide at its
 * widest, vaulting up to `H` over the buildings it crosses, its diagonal grid of tubes
 */
function lattice(k: Kit, ax: number, az: number, bx: number, bz: number, y: number, W: number, H: number, bow: number): void {
  const L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L, nx = -tz, nz = tx;
  const N = 22, M = 6;
  const at = (t: number, s: number): V3 => {
    const w = W / 2 * Math.sin(Math.PI * t) ** 0.8, b = bow * Math.sin(Math.PI * t);
    const cx = ax + (bx - ax) * t + nx * b, cz = az + (bz - az) * t + nz * b;
    return [cx + nx * s * w, y + 3 + (H - 3) * Math.sin(Math.PI * t) ** 0.6 * Math.sqrt(Math.max(0, 1 - s * s * 0.85)), cz + nz * s * w];
  };
  k.lod(0);
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const s0 = -1 + 2 * j / M, s1 = -1 + 2 * (j + 1) / M, t0 = i / N, t1 = (i + 1) / N;
    const p = at(t0, s0), q = at(t1, s1), r = at(t0, s1), u = at(t1, s0);
    k.beam(...p, ...q, 0.32, "#e9ecef", { gloss: 0.5, night: 0.25 });
    k.beam(...r, ...u, 0.32, "#e9ecef", { gloss: 0.5, night: 0.25 });
  }
  k.lod(1);
  for (const s of [-1, 0, 1]) for (let i = 0; i < N; i++) k.beam(...at(i / N, s), ...at((i + 1) / N, s), 0.5, "#dde1e4", { gloss: 0.5 });
}

/** a half dome of lattice over (x, z), radius r */
function latticeDome(k: Kit, x: number, z: number, y: number, r: number): void {
  k.lod(1);
  const P = (a: number, e: number): V3 => [x + Math.sin(a) * Math.cos(e) * r, y + Math.sin(e) * r, z + Math.cos(a) * Math.cos(e) * r];
  for (let i = 0; i < 12; i++) for (let j = 0; j < 4; j++) {
    const a0 = i / 12 * Math.PI * 2, a1 = (i + 1) / 12 * Math.PI * 2, e0 = j / 4 * Math.PI / 2, e1 = (j + 1) / 4 * Math.PI / 2;
    k.beam(...P(a0, e0), ...P(a0, e1), 0.18, "#c9ced2");
    k.beam(...P(a0, e0), ...P(a1, e0), 0.18, "#c9ced2");
  }
  k.solid(x, z, r * 1.4, r * 1.4, 0, r);
}

export function* asccCentre(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const rnd = rng(2018), y = c.ground(30, 20);
  k.lod(0);
  fan(k, [[-100, -125], [180, -125], [180, 175], [-100, 175]], y + 0.05, "#e2d9c6");
  yield;
  // the three columns of museums, each a spine between its blocks, north and south of the lattice
  // (west: Natural History; middle: Science and the Fire Station; east: Space and Islamic Science)
  for (const [x0, x1, z0, z1, h, steps, down] of SPINES) spine(k, x0, x1, z0, z1, y, h, steps, down);
  yield;
  for (const [x0, x1, z0, z1, h0, h1] of BLOCKS) museumBlock(k, x0, x1, z0, z1, y, h0, h1);
  yield;
  // the lattice over the middle: two great leaves of it, twisting past each other along the complex
  lattice(k, -84, 40, 60, 30, y, 52, 34, 14);
  yield;
  lattice(k, 30, 26, 162, 12, y, 56, 38, -14);
  yield;
  latticeDome(k, 92, -27, y + 13, 9);
  latticeDome(k, 120, -18, y + 15, 8);
  // the gardens between: lawns, trees and palms; the pool and the play area at the south end
  k.lod(0);
  for (const [x0, x1, z0, z1] of [[-10.5, 3, -95, -10], [83, 107, -110, -55], [-15, 20, 25, 85], [85, 108, 30, 120], [-95, -78, -60, 30]] as const) {
    upQuad(k, [x0, y + 0.1, z0], [x1, y + 0.1, z0], [x1, y + 0.1, z1], [x0, y + 0.1, z1], "#6a9244");
    k.lod(1);
    for (let i = 0; i < 4; i++) palm(k, x0 + 3 + rnd() * (x1 - x0 - 6), z0 + 3 + rnd() * (z1 - z0 - 6), 7 + rnd() * 3, Math.floor(rnd() * 1e6), y);
    k.lod(0);
  }
  k.cyl(-40, y, 148, 9, 0.5, "#f2f0ea", { seg: 20 });
  k.cyl(-40, y + 0.45, 148, 8.2, 0.06, "#3d96c8", { seg: 20, gloss: 0.9 });
  upQuad(k, [5, y + 0.12, 138], [28, y + 0.12, 138], [28, y + 0.12, 152], [5, y + 0.12, 152], "#b5523c");
  hang(k, c.life, "sit", -40, 160, 0, 6, 6, y);
  hang(k, c.life, "chat", 16, 145, 0, 6, 6, y);
  hang(k, c.life, "stroll", 30, 25, 0, 10, 60, y);
  hang(k, c.life, "browse", -10, -70, 0, 4, 4, y);
  hang(k, c.life, "queue", -92, 5, Math.PI / 2, 6, 3, y);
  // lamps along the walks
  for (let z = -110; z <= 160; z += 30) for (const x of [-5, 100]) lamp(k, c.life, x, z, 5, y);
  // the name at the west gate
  k.place(-96, y, 5, -Math.PI / 2, () => {
    k.lod(0);
    k.box(0, 0, 0, 20, 2, 1.4, CREAM);
    k.solid(0, 0, 20, 1.4, 0, 2);
    k.lod(1);
    k.sign(0, 0.3, 0.72, 19, 1.3, { ar: "مركز الشيخ عبدالله السالم الثقافي", en: "Sheikh Abdullah Al Salem Cultural Centre", style: "plate", bg: CREAM, fg: "#2b2e32" });
  });
}

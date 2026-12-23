import { Kit, rng, type Shape } from "../Kit";
import { sparkleBox, sparkleRing } from "./malls";
import { fin, strip } from "./bars";
import { flatRoof } from "./roofs";

/**
 * Kuwait City's skyline: the towers of Sharq, Mirqab and Qibla, each after its real shape (see
 * docs/landmarks.md for the numbers and sources). Every tower is built at 0.6 of its real size,
 * height and plan alike, as the city's other landmarks are (the Kuwait Towers, Liberation, Al
 * Hamra), so the skyline keeps its real proportions, one tower against the next.
 *
 * Each is centred on its frame's origin, ground at y = 0; +z is south (the towers are set square to
 * the compass, since their faces are: NBK opens to the north, the Central Bank's stone faces the
 * sun). After dark (18:00 to 05:30) their crowns light: LED strips along the top edges and spires
 * (`crown` glow), a halo round each lit top and blinking red aviation beacons (the sky-lights layer).
 */

type V3 = [number, number, number];
type P2 = [number, number];
type Opt = Shape & { both?: boolean };
type Paint = string | [string, Opt] | null;

const TAU = Math.PI * 2, DEG = Math.PI / 180;
/** real metres to the game's, for the towers */
export const TOWER_SCALE = 0.6;
/** lit windows: by day a pale pane among the rest, after dark a lit office (warm or cool) */
const WARM = "#c9b893", COOL = "#a9bccb", LED = "#eef6ff";

// ---- outlines ----------------------------------------------------------------------------------------

/** a w by d rectangle with its corners cut by c (8 points, anticlockwise seen from above, from the south-east) */
function chamfer(w: number, d: number, c: number): P2[] {
  const x = w / 2, z = d / 2;
  return [[x, z - c], [x, -z + c], [x - c, -z], [-x + c, -z], [-x, -z + c], [-x, z - c], [-x + c, z], [x - c, z]];
}

/** a w by d rectangle with rounded corners of radius r, `seg` facets to a corner */
function rounded(w: number, d: number, r: number, seg: number): P2[] {
  const out: P2[] = [], cs: P2[] = [[w / 2 - r, d / 2 - r], [w / 2 - r, -d / 2 + r], [-w / 2 + r, -d / 2 + r], [-w / 2 + r, d / 2 - r]];
  cs.forEach(([cx, cz], q) => {
    for (let i = 0; i <= seg; i++) {
      const a = -q * Math.PI / 2 - (i / seg) * Math.PI / 2;
      out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
  });
  return out;
}

function ellipse(rx: number, rz: number, n: number, a0 = 0): P2[] {
  return Array.from({ length: n }, (_, i) => { const a = a0 - (i / n) * TAU; return [Math.cos(a) * rx, Math.sin(a) * rz] as P2; });
}

const turn = (pts: P2[], a: number): P2[] => pts.map(([x, z]) => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)]);
const grow = (pts: P2[], sx: number, sz = sx, dx = 0, dz = 0): P2[] => pts.map(([x, z]) => [x * sx + dx, z * sz + dz]);
/** an outline at a height (or each point at its own: `y` of x, z) */
const at = (y: number | ((x: number, z: number) => number), pts: P2[]): V3[] => pts.map(([x, z]) => [x, typeof y === "number" ? y : y(x, z), z]);

// ---- faces -------------------------------------------------------------------------------------------

/** a four-sided face, turned to face along `out` */
function face(k: Kit, a: V3, b: V3, c: V3, d: V3, out: V3, col: string, o?: Opt): void {
  // (by the diagonals, which stay sound when one side has shrunk to nothing)
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
  const n = (uy * vz - uz * vy) * out[0] + (uz * vx - ux * vz) * out[1] + (ux * vy - uy * vx) * out[2];
  if (n >= 0) k.quad(a, b, c, d, col, o); else k.quad(a, d, c, b, col, o);
}

function tri(k: Kit, a: V3, b: V3, c: V3, out: V3, col: string, o?: Opt): void {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const n = (uy * vz - uz * vy) * out[0] + (uz * vx - ux * vz) * out[1] + (ux * vy - uy * vx) * out[2];
  if (n >= 0) k.tri(a, b, c, col, o); else k.tri(a, c, b, col, o);
}

const unpack = (p: Paint): [string, Opt | undefined] => typeof p === "string" ? [p, undefined] : [p![0], p![1]];
const mid = (pts: V3[]): V3 => { const n = pts.length; let x = 0, y = 0, z = 0; for (const p of pts) { x += p[0]; y += p[1]; z += p[2]; } return [x / n, y / n, z / n]; };

/**
 * Walls through rings of corners (each ring the same number of corners, in the same order): `paint`
 * gives each face (i round, j up) its colour, or null for none. `split`: as two flat triangles each
 * (for twisted and faceted walls). `cap`: a roof over the last ring.
 */
function loft(k: Kit, rings: V3[][], paint: (i: number, j: number) => Paint, o: { split?: boolean; cap?: Paint; open?: boolean } = {}): void {
  for (let j = 0; j < rings.length - 1; j++) {
    const A = rings[j]!, B = rings[j + 1]!, m = A.length, c = mid(A);
    for (let i = 0; i < (o.open ? m - 1 : m); i++) {
      const p = paint(i, j);
      if (!p) continue;
      const [col, opt] = unpack(p);
      const a = A[i]!, b = A[(i + 1) % m]!, cc = B[(i + 1) % m]!, d = B[i]!;
      const out: V3 = [(a[0] + b[0]) / 2 - c[0], 0, (a[2] + b[2]) / 2 - c[2]];
      const flat = Math.hypot(cc[0] - d[0], cc[2] - d[2]) < 1e-3;
      if (flat) tri(k, a, b, d, out, col, opt);
      else if (o.split) { tri(k, a, b, cc, out, col, opt); tri(k, a, cc, d, out, col, opt); }
      else face(k, a, b, cc, d, out, col, opt);
    }
  }
  if (o.cap) {
    const [col, opt] = unpack(o.cap), T = rings[rings.length - 1]!, c = mid(T);
    for (let i = 0; i < T.length; i++) tri(k, c, T[i]!, T[(i + 1) % T.length]!, [0, 1, 0], col, opt);
  }
}

/** a band round a ring of corners, `h` high from it, a little proud of the wall (a floor band, an LED strip) */
function band(k: Kit, ring: V3[], h: number, col: string, o?: Opt, off = 0.08): void {
  const c = mid(ring);
  const r = ring.map(([x, y, z]): V3 => { const dx = x - c[0], dz = z - c[2], l = Math.hypot(dx, dz) || 1; return [x + dx / l * off, y, z + dz / l * off]; });
  loft(k, [r, r.map(([x, y, z]): V3 => [x, y + h, z])], () => [col, o ?? {}]);
}

/** an LED line from a to b (a thin bar lit by the clock) */
function led(k: Kit, a: V3, b: V3, t = 0.35, col = LED, glow = 1): void {
  k.beam(a[0], a[1], a[2], b[0], b[1], b[2], t, col, { crown: glow });
}

/** LED lines along a ring's edges */
function ledRing(k: Kit, ring: V3[], t = 0.35, col = LED, glow = 1, off = 0.1): void {
  const c = mid(ring);
  const r = ring.map(([x, y, z]): V3 => { const dx = x - c[0], dz = z - c[2], l = Math.hypot(dx, dz) || 1; return [x + dx / l * off, y, z + dz / l * off]; });
  for (let i = 0; i < r.length; i++) led(k, r[i]!, r[(i + 1) % r.length]!, t, col, glow);
}

/** glass: two tints by floor, and a share of lit windows after dark */
function glass(rnd: () => number, tint: string, alt: string, lit = 0.22, gloss = 0.65): (i: number, j: number) => Paint {
  return (_i, j) => {
    if (rnd() < lit * 0.6) return [rnd() < 0.55 ? WARM : COOL, { night: 0.42, gloss: 0.5 }];
    return [j % 2 ? alt : tint, { gloss, night: 0.12 }];
  };
}

/** a round solid, near enough: three square blocks, each turned a twelfth from the last */
function roundSolid(k: Kit, x: number, z: number, r: number, y0: number, y1: number): void {
  for (let i = 0; i < 3; i++) k.solid(x, z, r * 1.5, r * 1.5, y0, y1, i * Math.PI / 6);
}

/** a solid under an outline: its bounding box (turned square to it) */
function boxSolid(k: Kit, pts: P2[], y0: number, y1: number, shrink = 0.92): void {
  const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  k.solid((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) * shrink, (z1 - z0) * shrink, y0, y1);
}

/** a spire: a tapering mast from y0 to y1, its foot r across, LED-lit up its lower part, a beacon on its tip */
function spire(k: Kit, x: number, z: number, y0: number, y1: number, r: number, col = "#c9ced3", ledTo = 0.5): void {
  k.cyl(x, y0, z, r, y1 - y0, col, { top: r * 0.12, seg: 8, gloss: 0.5 });
  if (ledTo > 0) for (const s of [-1, 1]) led(k, [x + s * r * 1.02, y0, z], [x + s * r * (1 - 0.88 * ledTo) * 1.05, y0 + (y1 - y0) * ledTo, z], 0.22);
  k.beacon(x, y1 + 0.4, z);
}

/** a plaza at the tower's foot */
function plaza(k: Kit, w: number, d: number, col = "#d9d0bd"): void {
  k.quad([-w / 2, 0.05, d / 2], [w / 2, 0.05, d / 2], [w / 2, 0.05, -d / 2], [-w / 2, 0.05, -d / 2], col);
}

// ---- the street's end of a tower: what's seen walking past it ---------------------------------------------

/** each wall of an outline in turn, in a frame at its middle on the ground: x along it, +z out of it. `fn`: its length, its place round, how far it looks south (1) or north (−1) */
function walls(k: Kit, pts: P2[], fn: (len: number, i: number, south: number) => void): void {
  const n = pts.length, cx = pts.reduce((a, p) => a + p[0], 0) / n, cz = pts.reduce((a, p) => a + p[1], 0) / n;
  for (let i = 0; i < n; i++) {
    const a = pts[i]!, b = pts[(i + 1) % n]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    if (L < 0.3) continue;
    let nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L;
    if (nx * (mx - cx) + nz * (mz - cz) < 0) { nx = -nx; nz = -nz; }
    k.place(mx, 0, mz, Math.atan2(nx, nz), () => fn(L, i, nz));
  }
}

/** the way in, in a wall facing +z: doors in pairs in their frame, a canopy out over them, mats and two bollard lights before it */
function entrance(k: Kit, w: number, metal = "#c9ced2", h = 5): void {
  k.lod(1);
  k.box(0, 0.02, 0.24, w, h - 0.7, 0.3, "#5b7480", { gloss: 0.85, night: 0.75 });
  k.box(0, h - 0.68, 1.7, w + 1.6, 0.3, 3.6, metal);
  for (const s of [-1, 1]) { k.cyl(s * (w / 2 + 0.3), 0, 3.1, 0.14, h - 0.68, metal, { seg: 10 }); k.box(s * w / 2, 0, 0.32, 0.16, h - 0.7, 0.32, metal); }
  k.lod(2);
  k.box(0, 2.6, 0.4, w, 0.12, 0.12, metal);
  for (let i = 0, n = Math.max(1, Math.floor(w / 2.6)); i < n; i++) { const x = (i - (n - 1) / 2) * 2.5; for (const s of [-1, 1]) { k.box(x + s * 0.55, 0.04, 0.41, 1.04, 2.5, 0.05, "#7d97a3", { gloss: 0.9, night: 0.85 }); k.box(x + s * 0.12, 0.85, 0.46, 0.04, 0.9, 0.05, "#e4e8ea"); } k.box(x, 0.03, 1.6, 2.2, 0.03, 1.5, "#4c4a48"); }
}

/** a glass tower's ground floor round its outline: a granite foot, tall glass between posts, a band over it, a way in north and south */
function groundFloor(k: Kit, pts: P2[], o: { h?: number; stone?: string; metal?: string; doors?: boolean } = {}): void {
  const h = o.h ?? 5.2, stone = o.stone ?? "#8f8a82", metal = o.metal ?? "#c9ced2";
  let best = [0, 0];
  walls(k, pts, (L, _i, s) => { const q = s > 0 ? 0 : 1; if (Math.abs(s) > 0.8) best[q] = Math.max(best[q]!, L); });
  walls(k, pts, (L, _i, s) => {
    k.lod(1);
    k.box(0, -0.4, 0.12, L + 0.24, 0.95, 0.4, stone, { sat: true });
    k.box(0, 0.5, 0.06, L, h - 0.9, 0.14, "#2c3b44", { gloss: 0.8, night: 0.55, sat: true });
    k.box(0, h - 0.5, 0.2, L + 0.4, 0.6, 0.6, metal);
    for (let i = 0, n = Math.max(1, Math.round(L / 2.4)); i <= n; i++) fin(k, -L / 2 + L * i / n, 0.5, 0.05, 0.12, h - 0.9, 0.2, metal);
    if (o.doors !== false && Math.abs(s) > 0.8 && L > 7 && L >= best[s > 0 ? 0 : 1]! - 0.01) { best[s > 0 ? 0 : 1] = Infinity; entrance(k, Math.min(10, L * 0.6), metal, h); }
  });
}

/** the posts between a straight tower's panes, all the way up from y0 to y1, about every `gap` m (`on`: which walls have them) */
function mullions(k: Kit, pts: P2[], y0: number, y1: number, gap: number, col: string, on: (i: number) => boolean = () => true): void {
  k.lod(1);
  walls(k, pts, (L, i) => { if (on(i)) for (let q = 0, n = Math.max(1, Math.round(L / gap)); q < n; q++) fin(k, -L / 2 + L * (q + 0.5) / n, y0, 0, 0.1, y1 - y0, 0.16, col); });
}

/** a podium of shops and offices, w × d × h about (x, z): piers, shop windows under a canopy, glass over them, its roof behind a parapet */
function podiumBlock(k: Kit, x: number, z: number, w: number, d: number, h: number, wall: string): void {
  k.lod(0);
  k.box(x, 0, z, w, h, d, wall, { night: 0.06, grain: "ashlar" });
  k.solid(x, z, w, d, 0, h);
  flatRoof(k, x, z, w, d, h, { wall, deck: "#c6bda9", high: 1.1, plant: 0 });
  walls(k, [[x - w / 2, z + d / 2], [x + w / 2, z + d / 2], [x + w / 2, z - d / 2], [x - w / 2, z - d / 2]], (L, _i, s) => {
    const n = Math.max(2, Math.round(L / 6)), b = L / n, door = Math.abs(s) > 0.8;
    k.lod(0);
    k.box(0, 6.1, 0.04, L - 1.2, h - 7.6, 0.1, "#45606e", { gloss: 0.75, night: 0.3 });
    k.lod(1);
    k.box(0, -0.4, 0.14, L + 0.3, 0.9, 0.32, "#8f8a82");
    for (let i = 0; i <= n; i++) k.box(-L / 2 + i * b + (i ? i === n ? -0.42 : 0 : 0.42), 0, 0.22, 0.8, h - 0.1, 0.5, wall, { sat: true });
    for (let i = 0; i < n; i++) {
      const c = -L / 2 + (i + 0.5) * b;
      if (!(door && Math.abs(c) < 5.2)) k.box(c, 0.5, 0.06, b - 1, 3.6, 0.14, i % 3 ? "#364a55" : "#6b7f86", { gloss: 0.8, night: 0.75 });
      for (const q of [-1, 1]) strip(k, c + q * (b - 0.8) / 6, 6.1, 0.12, 0.1, h - 7.6, "#c9ced2");
      strip(k, c, 6.1 + (h - 7.6) / 2, 0.13, b - 0.8, 0.12, "#c9ced2");
    }
    k.box(0, 4.35, 0.7, L - 0.4, 0.9, 0.16, "#3c444a"); k.box(0, 4.2, 0.9, L + 0.6, 0.16, 1.5, "#b8b3a8");
    k.box(0, h - 1.4, 0.32, L + 0.6, 0.35, 0.5, wall);
    if (door) entrance(k, 8, "#c9ced2", 5.2);
  });
}

// ---- NBK Tower ---------------------------------------------------------------------------------------

/**
 * The National Bank of Kuwait's headquarters (Foster + Partners, 2022), 300 m: a shell of curving
 * concrete fins round its south, east and west, narrowest at the foot and widest two-thirds up,
 * closing in to a pointed crown; to the north the shell opens on a flat wall of glass over the Gulf.
 */
export function nbkTower(k: Kit): void {
  const H = 300 * TOWER_SCALE, y0 = 0.64 * H, Rb = 13.6, Rm = 17.6, A = 142 * DEG, F = 24, rnd = rng(2022);
  const R = (y: number) => y <= y0 ? Rb + (Rm - Rb) * Math.sin((y / y0) * Math.PI / 2) : Rm * Math.pow(Math.max(0, 1 - ((y - y0) / (H - y0)) ** 2), 0.58);
  const ys: number[] = [];
  for (let y = 0; y < y0; y += 11.5) ys.push(y);
  for (let t = 0; t <= 1.0001; t += 1 / 14) ys.push(y0 + (H - y0) * Math.sin(t * Math.PI / 2));
  const M = 20;
  // (the shell's arc round the south, then three points back along the glass to the north)
  const ring = (y: number): V3[] => {
    const r = Math.max(0.05, R(y)), pts: V3[] = [];
    for (let i = 0; i <= M; i++) { const a = -A + (2 * A) * (i / M); pts.push([Math.sin(a) * r, y, Math.cos(a) * r]); }
    const zc = Math.cos(A) * r + 0.9 * Math.min(1, r / 6);
    for (let i = 1; i <= 3; i++) { const x = Math.sin(A) * r * (1 - i / 2); pts.push([x, y, zc]); }
    return pts;
  };
  const rings = ys.map(ring);
  k.lod(0);
  plaza(k, 36, 36);
  loft(k, rings, (i, j) => {
    const north = i >= M;
    if (j === 0) return [north ? WARM : "#3a4752", { night: 0.55, gloss: 0.6 }];
    if (rnd() < (north ? 0.2 : 0.08)) return [rnd() < 0.6 ? WARM : COOL, { night: 0.4, gloss: 0.5 }];
    return [north ? (j % 2 ? "#52707f" : "#5d7b8a") : "#2f3c46", { gloss: 0.7, night: 0.04 }];
  });
  // the fins: blades out from the glass, deepest where the tower is widest
  for (let f = 0; f < F; f++) {
    const a = -A + 2 * A * (f + 0.5) / F, s = Math.sin(a), c = Math.cos(a);
    for (let j = 0; j < ys.length - 1; j++) {
      const ya = ys[j]!, yb = ys[j + 1]!, ra = R(ya), rb = R(yb), da = 1.7 * ra / Rm, db = 1.7 * rb / Rm;
      k.quad([s * ra, ya, c * ra], [s * (ra + da), ya, c * (ra + da)], [s * (rb + db), yb, c * (rb + db)], [s * rb, yb, c * rb], "#d6d0c3", { both: true, night: 0.06 });
      // (at night the fins' edges glow up the crown, brightest at the top)
      if (yb > H * 0.7) k.quad([s * (ra + da + 0.02), ya, c * (ra + da + 0.02)], [s * (rb + db + 0.02), yb, c * (rb + db + 0.02)], [s * (rb + db + 0.02) + c * 0.3, yb, c * (rb + db + 0.02) - s * 0.3], [s * (ra + da + 0.02) + c * 0.3, ya, c * (ra + da + 0.02) - s * 0.3], LED, { crown: 0.55 + 0.45 * (yb - H * 0.7) / (H * 0.3), both: true });
    }
  }
  // the shell's two edges either side of the glass, lit from the foot to the crown
  for (const sx of [-1, 1]) for (let j = 0; j < ys.length - 1; j++) {
    const ya = ys[j]!, yb = ys[j + 1]!;
    led(k, [sx * Math.sin(A) * (R(ya) + 0.3), ya, Math.cos(A) * (R(ya) + 0.3)], [sx * Math.sin(A) * (R(yb) + 0.3), yb, Math.cos(A) * (R(yb) + 0.3)], 0.4, LED, 0.85);
  }
  // (the way in, under the glass on the north)
  k.place(0, 0, Math.cos(A) * Rb + 0.9, Math.PI, () => entrance(k, 10, "#d6d0c3", 5.6));
  k.lod(0);
  // (the sparkle: white strobes over the glass behind the fins, in the night's bursts)
  { const sp = rng(3002);
    for (let m = 0; m < 320; m++) { const a = -A + 2 * A * sp(), y = 4 + (H * 0.9 - 4) * sp(), r = R(y) + 0.6; k.sparkle(Math.sin(a) * r, y, Math.cos(a) * r); } }
  k.beacon(0, H + 0.3, 0);
  k.beacon(Math.sin(A) * R(H * 0.82), H * 0.82, Math.cos(A) * R(H * 0.82));
  k.beacon(-Math.sin(A) * R(H * 0.82), H * 0.82, Math.cos(A) * R(H * 0.82));
  k.halo(0, H - 14, 0, 34, "#dbe8ff", 0.5);
  roundSolid(k, 0, 0, Rb, 0, H * 0.9);
  k.lod(1);
  // floor bands across the north glass
  for (let j = 1; j < rings.length - 1; j += 1) {
    const r = rings[j]!.slice(M, M + 4).concat([rings[j]![0]!]);
    for (let i = 0; i < r.length - 1; i++) {
      const a = r[i]!, b = r[i + 1]!;
      face(k, [a[0], a[1], a[2] - 0.06], [b[0], b[1], b[2] - 0.06], [b[0], b[1] + 0.55, b[2] - 0.06], [a[0], a[1] + 0.55, a[2] - 0.06], [0, 0, -1], "#a9b4bb");
    }
  }
}

// ---- Arraya Tower ------------------------------------------------------------------------------------

/**
 * Arraya Tower (Fentress, 2009), 300 m: a slender tower of green-blue glass and white marble, its
 * faces split by marble piers that run on up into a stepped, angled glass crown, and a 45 m spire.
 */
export function arrayaTower(k: Kit): void {
  const T = TOWER_SCALE, top = 229 * T, H = 300 * T, rnd = rng(2009), marble = "#eeebe4";
  const g = glass(rnd, "#2c5262", "#335b6b", 0.2);
  const tiers: [number, number, number, number][] = [[0, 118, 27, 4.5], [118, top, 23, 4], [top, top + 8, 19, 3]];
  k.lod(0);
  plaza(k, 31, 31);
  for (const [y0, y1, w, c] of tiers) {
    const rings: V3[][] = [];
    for (let y = y0; y < y1 - 0.01; y += 7.5) rings.push(at(y, chamfer(w, w, c)));
    rings.push(at(y1, chamfer(w, w, c)));
    loft(k, rings, (i, j) => i % 2 ? [marble, { night: 0.06 }] : g(i, j), { cap: "#b8bec2" });
    boxSolid(k, chamfer(w, w, c), y0, y1);
  }
  // the marble piers up the middle of each face, the south one tallest
  for (let q = 0; q < 4; q++) k.place(0, 0, 0, q * Math.PI / 2, () => {
    const h = q === 0 ? top + 14 : top + 4;
    k.box(0, 0, 14, 3.4, 118, 1.4, marble, { night: 0.05 });
    k.box(0, 118, 12, 3, h - 118, 1.4, marble, { night: 0.05 });
    led(k, [0, 2, 14.75], [0, 118, 14.75], 0.3, LED, 0.45);
    led(k, [0, 118, 12.75], [0, h, 12.75], 0.3, LED, 0.6);
  });
  // the angled crown: a pyramid of glass, lit from within after dark, under the spire
  const cy = top + 8, cr = 9.5;
  const base = at(cy, chamfer(cr * 2, cr * 2, 3)), apex = at(cy + 14, chamfer(4, 4, 0.8));
  loft(k, [base, apex], i => [i % 2 ? marble : "#9fc6d8", i % 2 ? { gloss: 0.7, crown: 0.12 } : { crown: 0.36, shift: true }], { cap: "#c9ced3" });
  for (let i = 0; i < 8; i++) led(k, base[i]!, apex[i]!, 0.35);
  spire(k, 0, 0, cy + 14, H, 1.3);
  k.beacon(0, cy + 14.5, 2.2);
  k.halo(0, cy + 6, 0, 22, "#cfe6ff", 0.6, true);
  // (the sparkle: white strobes over its glass, in the night's bursts)
  sparkleBox(k, 0, 0, 27, 27, 4, 118, 240, 3000);
  sparkleBox(k, 0, 0, 23, 23, 118, top, 160, 3001);
  k.lod(1);
  groundFloor(k, chamfer(27, 27, 4.5), { stone: "#d9d5cb" });
  mullions(k, chamfer(27, 27, 4.5), 5.3, 118, 2.2, "#7f9299", i => i % 2 === 0); mullions(k, chamfer(23, 23, 4), 118, top, 2.4, "#7f9299", i => i % 2 === 0);
  for (let y = 7.5; y < top; y += 7.5) band(k, at(y, chamfer(y < 118 ? 27 : 23, y < 118 ? 27 : 23, y < 118 ? 4.5 : 4)), 0.5, "#a4b3b9", undefined, 0.05);
}

// ---- Assima Tower ------------------------------------------------------------------------------------

/**
 * Assima Tower, 302 m, beside Assima Mall: a glass tower stepping back in tiers as it rises, each
 * tier's top edged in light, under a crown of fins and a mast; the mall's long block beside it.
 */
export function assimaTower(k: Kit): void {
  const T = TOWER_SCALE, H = 302 * T, rnd = rng(2023), X = -16;
  const g = glass(rnd, "#55798f", "#5f8399", 0.2);
  const tiers: [number, number, number, number][] = [[0, 92, 34, 24], [92, 124, 29, 21], [124, 150, 24, 17], [150, 168, 18, 13]];
  k.lod(0);
  for (const [y0, y1, w, d] of tiers) {
    // (each tier steps back from the north-east, the tower leaning to the south-west as it climbs)
    const dx = (34 - w) * 0.3, dz = (24 - d) * 0.3, pts = grow(chamfer(w, d, 3), 1, 1, X - dx, dz);
    const rings: V3[][] = [];
    for (let y = y0; y < y1 - 0.01; y += 6.5) rings.push(at(y, pts));
    rings.push(at(y1, pts));
    loft(k, rings, g, { cap: "#9aa6ad" });
    boxSolid(k, pts, y0, y1);
    ledRing(k, at(y1 - 0.3, pts), 0.45, "#bfe4ff", 1);
    k.lod(1);
    for (let y = y0 + 6.5; y < y1 - 1; y += 6.5) band(k, at(y, pts), 0.45, "#b9c4ca", undefined, 0.05);
    if (!y0) groundFloor(k, pts, { doors: false });
    mullions(k, pts, y0 || 5.3, y1, 2.4, "#8fa3ad");
    k.lod(0);
  }
  // the crown's fins and the mast
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.box(X - 4.8 - 4.5 + i * 3, 168, 3.3 + s * 6, 0.6, 8 - i, 0.6, "#d4dde2", { gloss: 0.4 });
  spire(k, X - 4.8, 3.3, 168, H, 0.9);
  k.halo(X - 4.8, 164, 3.3, 20, "#bfe4ff", 0.55);
  for (const [x, z] of [[-9, -6.5], [9, -6.5], [-9, 6.5], [9, 6.5]] as const) k.beacon(X - 4.8 + x, 168.4, 3.3 + z, 2.6);
  // Assima Mall, alongside to the east
  k.box(16, 0, 0, 36, 17, 38, "#e4d6bf", { night: 0.06 });
  k.solid(16, 0, 36, 38, 0, 17);
  flatRoof(k, 16, 0, 36, 38, 17, { wall: "#e4d6bf", deck: "#c6bda9", high: 1.1, seed: 11, hall: true });
  k.lod(1);
  for (const [z, f] of [[19.05, 0], [-19.05, Math.PI]] as const) k.place(16, 0, z, f, () => {
    k.quad([-17, 1, 0], [17, 1, 0], [17, 5, 0], [-17, 5, 0], "#7a95a8", { gloss: 0.7, night: 0.5 });
    k.quad([-17, 8, 0], [17, 8, 0], [17, 13, 0], [-17, 13, 0], "#4a6070", { gloss: 0.7, night: 0.15 });
    k.sign(0, 13.6, 0.1, 14, 2.6, { ar: "مجمع العاصمة", en: "ASSIMA MALL", style: "shop", bg: "#1b2a3a", fg: "#f1e6cf" });
  });
}

// ---- KIPCO Tower -------------------------------------------------------------------------------------

/**
 * KIPCO Tower (KPF, 2011), 240 m: a slab of blue-green glass, its north face bowed, cut off at the
 * top by a plane rising to a sharp corner in the east; the cut's edge glows at night.
 */
export function kipcoTower(k: Kit): void {
  const T = TOWER_SCALE, H = 240 * T, rnd = rng(2011), N = 10;
  const pts: P2[] = [];
  for (let i = 0; i <= N; i++) { const u = -1 + 2 * i / N; pts.push([u * 20, 10.5 + 2 * (1 - u * u)]); }
  for (let i = 0; i <= N; i++) { const u = 1 - 2 * i / N; pts.push([u * 20, -10.5 - 5 * (1 - u * u)]); }
  const cut = (x: number) => H - 18 + 18 * (x + 20) / 40;
  const g = glass(rnd, "#3f6f86", "#477a90", 0.16);
  const rings: V3[][] = [];
  for (let y = 0; y < H - 60; y += 7) rings.push(at(y, pts));
  // (the last floors lean up into the cut, a little more each)
  for (let i = 1; i <= 5; i++) rings.push(at(x => { const y0 = H - 58; return y0 + (cut(x) - 14 - y0) * i / 5; }, pts));
  // (the floors under the cut follow it, the last a band of pale glass just under the edge)
  for (const dy of [7, 2.2, 0.01]) rings.push(at((x) => cut(x) - dy, pts));
  k.lod(0);
  plaza(k, 42, 28);
  loft(k, rings, (i, j) => j === rings.length - 2 ? ["#8fc0d6", { gloss: 0.7, crown: 0.2 }] : g(i, j), { cap: "#7e9aa8" });
  boxSolid(k, pts, 0, H - 18);
  // the cut's edge
  const rim = at((x) => cut(x) + 0.15, pts);
  for (let i = 0; i < rim.length; i++) led(k, rim[i]!, rim[(i + 1) % rim.length]!, 0.45, "#7fd0ff", 1);
  // the slender blade standing above the cut at its high corner
  k.quad([20.1, cut(20), -14], [20.1, cut(20), 10], [20.1, H + 3, 10.5], [20.1, H + 3, -12], "#c7d3da", { both: true, gloss: 0.5 });
  led(k, [20.3, cut(20), 10.6], [20.3, H + 3, 10.6], 0.35);
  // (the sparkle: white strobes over its curved glass, in the night's bursts)
  sparkleRing(k, pts, 4, H - 20, 260, 3003);
  k.beacon(20, H + 3.4, -0.5);
  k.beacon(-20, cut(-20) + 0.4, -0.5, 2.6);
  k.halo(10, H - 8, -1, 24, "#8fd8ff", 0.55);
  k.lod(1);
  for (let y = 7; y < H - 22; y += 7) band(k, at(y, pts), 0.5, "#b5c6cd", undefined, 0.05);
  groundFloor(k, pts, { doors: false });
  mullions(k, pts, 5.3, H - 24, 2.1, "#8fa9b3");
  k.place(0, 0, 12.6, 0, () => entrance(k, 10)); k.place(0, 0, -15.6, Math.PI, () => entrance(k, 10));
}

// ---- Crystal Tower -----------------------------------------------------------------------------------

/**
 * Crystal Tower (2013), 240 m: a crystal of pale glass, its eight faces broken into triangular
 * facets, each band turned an eighth of a turn from the one below, closing in to a pointed top.
 */
export function crystalTower(k: Kit): void {
  const T = TOWER_SCALE, H = 240 * T, rnd = rng(2013), tints = ["#a6c6d6", "#c0dae6", "#8cafc2", "#b3cfdc"];
  const rings: V3[][] = [];
  const band0 = 22;
  for (let j = 0; j <= 5; j++) rings.push(at(j * band0, ellipse(15 - j * 0.35, 15 - j * 0.35, 8, (j % 2) * Math.PI / 8)));
  rings.push(at(124, ellipse(11.5, 11.5, 8, Math.PI / 8)));
  rings.push(at(H - 0.5, ellipse(0.4, 0.4, 8, 0)));
  k.lod(0);
  plaza(k, 28, 28);
  loft(k, rings, (i, j) => {
    if (j >= 5) return [tints[(i + j) % 4]!, { gloss: 0.8, crown: 0.16 }];
    if (rnd() < 0.11) return [rnd() < 0.5 ? WARM : COOL, { night: 0.4, gloss: 0.6 }];
    return [tints[(i * 3 + j) % 4]!, { gloss: 0.8, night: 0.04 }];
  }, { split: true });
  roundSolid(k, 0, 0, 13.5, 0, 120);
  // the crown's edges, lit
  for (let i = 0; i < 8; i++) { led(k, rings[5]![i]!, rings[6]![i]!, 0.3); led(k, rings[6]![i]!, rings[7]![0]!, 0.3); }
  ledRing(k, rings[6]!, 0.3, LED, 1);
  k.beacon(0, H, 0);
  k.halo(0, H - 14, 0, 22, "#e2f2ff", 0.6);
  k.lod(1);
  for (let j = 0; j < 5; j++) for (let y = j * band0 + 5.5; y < (j + 1) * band0 - 1; y += 5.5) {
    // (floor lines round the facets: where that height cuts them, each facet being two triangles split along its diagonal)
    const t = (y - j * band0) / band0, A = rings[j]!, B = rings[j + 1]!, cut = (p: V3, q: V3): V3 => [p[0] + (q[0] - p[0]) * t, y, p[2] + (q[2] - p[2]) * t];
    const pts = A.flatMap((p, i) => [cut(p, B[i]!), cut(p, B[(i + 1) % 8]!)]);
    band(k, pts, 0.35, "#e4eef2", undefined, 0.1);
  }
}

// ---- Central Bank of Kuwait --------------------------------------------------------------------------

/**
 * The Central Bank of Kuwait's tower (HOK, 2016), 230.5 m: a triangular, truncated pyramid like a
 * dhow's sail, its two sun-facing walls stone with slots of deep-set windows, glass to the north
 * over the Gulf, a glass lantern on top that glows like a lighthouse, and the low banking podium
 * running through its foot.
 */
export function centralBank(k: Kit): void {
  const T = TOWER_SCALE, H = 230.5 * T, top = H - 9, rnd = rng(2016), stone = "#d7c6a3";
  const tri3 = (L: number, c: number): P2[] => {
    const h = L * Math.sqrt(3) / 2, A: P2 = [-L / 2, -h / 3], B: P2 = [L / 2, -h / 3], C: P2 = [0, 2 * h / 3];
    const cut = (p: P2, q: P2, t: number): P2 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    const t = c / L;
    // (from the north-west corner round: the north face, then the south-east, then the south-west)
    return [cut(A, B, t), cut(B, A, t), cut(B, C, t), cut(C, B, t), cut(C, A, t), cut(A, C, t)];
  };
  const rings: V3[][] = [];
  const n = 18;
  for (let j = 0; j <= n; j++) { const y = top * j / n, L = 40 - 19 * (y / top); rings.push(at(y, tri3(L, 3 + 1.5 * y / top))); }
  k.lod(0);
  plaza(k, 52, 40, "#d6ccb4");
  loft(k, rings, (i, j) => {
    // faces: 0 north (glass), 2 south-east and 4 south-west (stone), the odd ones the cut corners (glass)
    if (i === 2 || i === 4) return [stone, { night: 0.08 }];
    if (rnd() < (i === 0 ? 0.18 : 0.09)) return [rnd() < 0.6 ? WARM : COOL, { night: 0.4, gloss: 0.6 }];
    return [j % 2 ? "#3f5a6b" : "#47637a", { gloss: 0.7, night: 0.04 }];
  });
  boxSolid(k, tri3(36, 3), 0, top, 0.75);
  groundFloor(k, tri3(40, 3), { stone: "#b9a985", doors: false });
  // (the north face's glass: a frame at each floor, posts leaning in with it)
  for (let j = 1; j < n; j++) { const a = rings[j]![0]!, b = rings[j]![1]!; k.beam(a[0], a[1], a[2] - 0.05, b[0], b[1], b[2] - 0.05, 0.3, "#b9c4ca"); }
  for (let q = 1; q < 16; q++) { const u = q / 16, P = (j: number): V3 => { const a = rings[j]![0]!, b = rings[j]![1]!; return [a[0] + (b[0] - a[0]) * u, a[1], a[2] - 0.05]; }; k.beam(...P(0), ...P(n), 0.16, "#93a2aa"); }
  k.lod(0);
  // the glass lantern on the cut-off top
  const lt = rings[n]!, lt2 = at(H, tri3(20.2, 4.2));
  loft(k, [lt, lt2], () => ["#fff1d0", { crown: 0.5, gloss: 0.6 }], { cap: "#e8e0cc" });
  ledRing(k, at(H + 0.1, tri3(20.2, 4.2)), 0.45, "#fff3da", 1);
  for (const p of lt2.filter((_, i) => i % 2 === 0)) k.beacon(p[0] * 0.9, H + 0.4, p[2] * 0.9, 2.8);
  k.halo(0, H - 3, 0, 26, "#ffe6b8", 0.7);
  // the podium through the foot, and the auditorium reaching out of the east face
  k.box(0, 0, 3, 52, 15, 18, "#dfd2b6", { night: 0.06 });
  k.solid(0, 3, 52, 18, 0, 15);
  k.box(19, 7, -5, 12, 7, 10, stone);
  // (either side of the tower)
  for (const x of [-20.5, 20.5]) flatRoof(k, x, 3, 11, 18, 15, { wall: "#dfd2b6", deck: "#c6bda9", seed: 9 + x, hall: true });
  k.lod(1);
  // the stone walls' window slots
  for (const i of [2, 4]) for (let j = 1; j < n; j++) {
    const A = rings[j]!, B = rings[j + 1]!, a = A[i]!, b = A[(i + 1) % 6]!, d = B[i]!, c = B[(i + 1) % 6]!;
    const out: V3 = [(a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2];
    const P = (u: number, v: number, o: number): V3 => {
      const x = (a[0] * (1 - u) + b[0] * u) * (1 - v) + (d[0] * (1 - u) + c[0] * u) * v, y = a[1] * (1 - v) + d[1] * v, z = (a[2] * (1 - u) + b[2] * u) * (1 - v) + (d[2] * (1 - u) + c[2] * u) * v;
      const l = Math.hypot(out[0], out[2]) || 1;
      return [x + out[0] / l * o, y, z + out[2] / l * o];
    };
    const lit = rnd() < 0.25;
    face(k, P(0.08, 0.35, 0.06), P(0.92, 0.35, 0.06), P(0.92, 0.7, 0.06), P(0.08, 0.7, 0.06), out, lit ? WARM : "#4b4d4c", lit ? { night: 0.5 } : { gloss: 0.5 });
  }
  for (const [z, f] of [[12.05, 0]] as const) k.place(0, 0, z, f, () => k.quad([-25, 1, 0], [25, 1, 0], [25, 11, 0], [-25, 11, 0], "#5d7686", { gloss: 0.7, night: 0.4 }));
}

// ---- Kuwait Investment Authority ---------------------------------------------------------------------

/**
 * The Kuwait Investment Authority's headquarters (KEO, 2018), 220 m: a square tower 48 m a side,
 * its corners cut deeper and deeper as it rises, its walls a screen of small windows (a mashrabiya),
 * opened up on the east and north by the glazed atria, stacked eight floors each, and crowned by a
 * sloping glass sail.
 */
export function kiaTower(k: Kit): void {
  const T = TOWER_SCALE, H = 220 * T, w = 48 * T, rnd = rng(2018), screen = "#e3ddcf";
  const ys = [0, 18, 38, 58, 78, 98, 114];
  const ring = (j: number) => chamfer(w, w, 2 + j * 1.5);
  const rings = ys.map((y, j) => at(y, ring(j)));
  const sail = (x: number, z: number) => 114 + (H - 114) * (0.5 - z / w) - 0.0 * x;
  rings.push(at(sail, ring(6)));
  k.lod(0);
  plaza(k, 33, 33);
  loft(k, rings, (i, j) => {
    if (j === 6) return ["#a6cde0", { gloss: 0.8, crown: 0.22 }];
    // (the atria: a tall glazed bay in every other tier, on the north and east faces)
    const atrium = (i === 0 && j % 2 === 1) || (i === 2 && j % 2 === 0 && j > 0);
    if (atrium) return ["#7fa6bf", { gloss: 0.8, night: 0.45 }];
    return i % 2 ? ["#5f7f92", { gloss: 0.7, night: 0.12 }] : [screen, { night: 0.05 }];
  }, { cap: "#bfd3dc" });
  boxSolid(k, ring(0), 0, 114);
  groundFloor(k, ring(0), { stone: "#a9a08e" });
  k.lod(0);
  const rim = at((x, z) => sail(x, z) + 0.15, ring(6));
  for (let i = 0; i < rim.length; i++) led(k, rim[i]!, rim[(i + 1) % rim.length]!, 0.4, LED, 1);
  k.beacon(0, H + 0.4, w / 2 - 5);
  k.beacon(0, 114.4, -w / 2 + 3, 2.6);
  k.halo(0, H - 8, 4, 20, "#d9ecff", 0.55);
  k.lod(1);
  // the screen's small windows
  for (let j = 0; j < 6; j++) {
    const A = rings[j]!, B = rings[j + 1]!;
    for (const i of [0, 2, 4, 6]) {
      const atrium = (i === 0 && j % 2 === 1) || (i === 2 && j % 2 === 0 && j > 0);
      if (atrium) continue;
      const a = A[i]!, b = A[(i + 1) % 8]!, c = mid(A), out: V3 = [(a[0] + b[0]) / 2 - c[0], 0, (a[2] + b[2]) / 2 - c[2]], l = Math.hypot(out[0], out[2]);
      const ox = out[0] / l * 0.06, oz = out[2] / l * 0.06, y0 = A[0]![1], y1 = B[0]![1];
      const cols = i === 4 || i === 6 ? 7 : 5;
      for (let r = 0; r < Math.round((y1 - y0) / 4.2); r++) for (let q = 0; q < cols; q++) {
        const u0 = (q + 0.25) / cols, u1 = (q + 0.75) / cols, v0 = y0 + r * 4.2 + 1, v1 = v0 + (i === 4 || i === 6 ? 1.7 : 2.6);
        const L = (u: number): [number, number] => [a[0] + (b[0] - a[0]) * u + ox, a[2] + (b[2] - a[2]) * u + oz];
        const [x0, z0] = L(u0), [x1, z1] = L(u1), lit = rnd() < 0.2;
        face(k, [x0, v0, z0], [x1, v0, z1], [x1, v1, z1], [x0, v1, z0], out, lit ? WARM : "#4c5a63", lit ? { night: 0.5 } : { gloss: 0.6 });
      }
    }
  }
}

// ---- Al Tijaria Tower --------------------------------------------------------------------------------

/**
 * Al Tijaria Tower (2009), 218 m: each floor turned 2° clockwise from the one below, 80° in all up
 * its 41 floors, blue glass crossed by silver bands that wind round it as it turns; above the top
 * floor (158 m) the twist runs on into a glass crown that narrows to a spire. On a five-storey mall.
 */
export function tijariaTower(k: Kit): void {
  const T = TOWER_SCALE, H = 218 * T, top = 158 * T, rnd = rng(2009), plan = rounded(31, 22, 6, 3);
  const rings: V3[][] = [];
  const twist = (y: number) => -80 * DEG * Math.min(y, top) / top - (y > top ? 22 * DEG * (y - top) / (H - 12 - top) : 0);
  for (let y = 0; y <= top + 0.01; y += 4.2) rings.push(at(y, turn(plan, twist(y))));
  const ct = rings.length - 1;
  for (const t of [0.35, 0.7, 1]) { const y = top + (H - 12 - top) * t; rings.push(at(y, turn(grow(plan, 1 - 0.5 * t, 1 - 0.5 * t), twist(y)))); }
  k.lod(0);
  podiumBlock(k, 0, 0, 36, 36, 13, "#d9cdb4");
  k.lod(0);
  loft(k, rings, (i, j) => {
    if (j >= ct) return [i % 3 ? "#9cc7e3" : "#e6ebee", { gloss: 0.8, crown: 0.2 }];
    if ((i + Math.floor(j / 1.5)) % 8 === 0) return ["#e3e8ec", { gloss: 0.4, night: 0.05 }];
    if (rnd() < 0.11) return [rnd() < 0.5 ? WARM : COOL, { night: 0.4, gloss: 0.5 }];
    return [j % 2 ? "#4a7ea8" : "#5287b0", { gloss: 0.75, night: 0.04 }];
  }, { split: true, cap: "#cfd8de" });
  roundSolid(k, 0, 0, 12.5, 13, top);
  ledRing(k, rings[ct]!, 0.45, "#a9dcff", 1);
  ledRing(k, rings[rings.length - 1]!, 0.35, "#a9dcff", 1);
  spire(k, 0, 0, H - 12, H, 1.2);
  k.halo(0, top + 8, 0, 22, "#b4dcff", 0.55);
}

// ---- Burj Alshaya ------------------------------------------------------------------------------------

/**
 * A screen of diamond lattice on a wall facing +z of the frame, w across and h high from y0: its
 * bars as flat strips, row by row. `lit`: the top rows that glow at night.
 */
function lattice(k: Kit, w: number, y0: number, h: number, cell: number, col: string, lit = 0): void {
  const rows = Math.round(h / cell), cols = Math.round(w / cell), cw = w / cols, ch = h / rows, t = 0.32;
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
    const x0 = -w / 2 + q * cw, x1 = x0 + cw, ya = y0 + r * ch, yb = ya + ch, o: Opt = r >= rows - lit ? { crown: 0.8 } : { gloss: 0.3 };
    k.quad([x0, ya, 0.4], [x0 + t, ya, 0.4], [x1, yb, 0.4], [x1 - t, yb, 0.4], col, o);
    k.quad([x1 - t, ya, 0.4], [x1, ya, 0.4], [x0 + t, yb, 0.4], [x0, yb, 0.4], col, o);
  }
}

/**
 * Burj Alshaya (Gensler, 2018): Alshaya's 205 m West Tower and the shorter Four Seasons tower (96 m)
 * on one podium, their east and west walls behind a lattice of perforated aluminium, like a
 * mashrabiya's screen.
 */
export function burjAlshaya(k: Kit): void {
  const T = TOWER_SCALE, rnd = rng(2018), metal = "#cfc8b8";
  const tower = (x: number, w: number, d: number, h: number) => {
    const pts = grow(chamfer(w, d, 1.5), 1, 1, x, 0), rings: V3[][] = [];
    for (let y = 14; y < h - 0.01; y += 6) rings.push(at(y, pts));
    rings.push(at(h, pts));
    k.lod(0);
    loft(k, rings, glass(rnd, "#3c5867", "#41606f", 0.24), { cap: "#a8b0b4" });
    boxSolid(k, pts, 0, h);
    for (const s of [-1, 1]) k.place(x + s * w / 2, 0, 0, s * Math.PI / 2, () => k.quad([-d / 2 + 1, 14, 0.38], [d / 2 - 1, 14, 0.38], [d / 2 - 1, h, 0.38], [-d / 2 + 1, h, 0.38], "#9d9888", { gloss: 0.2 }));
    k.beacon(x - w / 2 + 1, h + 0.4, -d / 2 + 1, 2.6);
    k.beacon(x + w / 2 - 1, h + 0.4, d / 2 - 1, 2.6);
    mullions(k, pts, 14, h, 2, "#7f959f", i => i % 4 === 2);
    for (const s of [-1, 1]) k.place(x + s * w / 2, 0, 0, s * Math.PI / 2, () => lattice(k, d - 2, 14, h - 14, 3.6, metal, 2));
    ledRing(k, at(h + 0.1, pts), 0.35, "#fff0d6", 0.9);
  };
  k.lod(0);
  podiumBlock(k, 0, 0, 64, 32, 14, "#d8cfbf");
  flatRoof(k, 2, 0, 12, 27, 14, { wall: "#d8cfbf", high: 0, seed: 4, hall: true });
  tower(-15, 18, 30, 205 * T);
  tower(18, 16, 26, 96 * T);
  k.lod(0);
  k.halo(-15, 205 * T - 4, 0, 18, "#ffe8c4", 0.5);
}

// ---- Dar Al Awadi ------------------------------------------------------------------------------------

/**
 * Dar Al Awadi (2005), 171 m: a slab with round ends in Sharq, dark glass down its long faces and pale
 * glass round its ends, banded across every few floors, under an oval crown frame that glows at night.
 */
export function darAlAwadi(k: Kit): void {
  const T = TOWER_SCALE, H = 171 * T, rnd = rng(2005), body = H - 9;
  const plan: P2[] = [];
  for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + Math.PI * i / 6; plan.push([7 + Math.cos(a) * 9, -Math.sin(a) * 9]); }
  for (let i = 0; i <= 6; i++) { const a = Math.PI / 2 + Math.PI * i / 6; plan.push([-7 + Math.cos(a) * 9, -Math.sin(a) * 9]); }
  const rings: V3[][] = [];
  for (let y = 0; y < body - 0.01; y += 4.4) rings.push(at(y, plan));
  rings.push(at(body, plan));
  k.lod(0);
  plaza(k, 33, 22);
  loft(k, rings, (i, j) => {
    const end = i < 6 || (i >= 7 && i < 13);
    if (j % 4 === 3) return ["#dfe4e6", { night: 0.06 }];
    if (rnd() < 0.11) return [rnd() < 0.5 ? WARM : COOL, { night: 0.4, gloss: 0.5 }];
    return end ? ["#a9bfcb", { gloss: 0.7, night: 0.04 }] : ["#1f2c36", { gloss: 0.8, night: 0.03 }];
  }, { cap: "#9da6ab" });
  boxSolid(k, plan, 0, body);
  groundFloor(k, plan);
  mullions(k, plan, 5.3, body, 2, "#8c9aa1");
  for (let y = 8.8; y < body - 1; y += 4.4) band(k, at(y, plan), 0.22, "#8c9aa1", undefined, 0.06);
  k.lod(0);
  // the crown: an oval frame on posts over the roof
  const fr = at(body + 6, grow(plan, 0.86));
  for (let i = 0; i < fr.length; i += 2) k.beam(fr[i]![0], body, fr[i]![2], fr[i]![0], body + 6, fr[i]![2], 0.5, "#e6eaec");
  band(k, fr, 1.2, "#eef3f6", { crown: 0.8 }, 0);
  spire(k, 0, 0, body + 7, H, 0.8, "#c9ced3", 0);
  k.halo(0, body + 4, 0, 18, "#e8f2ff", 0.5);
}

// ---- Al Jon and Panasonic towers ---------------------------------------------------------------------

/** Al Jon Tower (2007), 160 m: a square tower of bronze glass, its corners notched, under a pyramid cap and mast. */
export function alJonTower(k: Kit): void {
  const T = TOWER_SCALE, H = 160 * T, rnd = rng(2007), body = H - 12, a = 11, n = 3.2;
  const plan: P2[] = [[a, a - n], [a, -a + n], [a - n, -a + n], [a - n, -a], [-a + n, -a], [-a + n, -a + n], [-a, -a + n], [-a, a - n], [-a + n, a - n], [-a + n, a], [a - n, a], [a - n, a - n]];
  const rings: V3[][] = [];
  for (let y = 0; y < body - 0.01; y += 4) rings.push(at(y, plan));
  rings.push(at(body, plan));
  k.lod(0);
  loft(k, rings, (i, j) => i % 3 === 1 ? ["#dccdb0", { night: 0.06 }] : rnd() < 0.11 ? [WARM, { night: 0.4, gloss: 0.5 }] : [j % 2 ? "#7a6748" : "#826f50", { gloss: 0.7, night: 0.03 }], { cap: "#b3a891" });
  boxSolid(k, plan, 0, body);
  groundFloor(k, plan, { stone: "#7b6c55", metal: "#b8a888" });
  mullions(k, plan, 5.3, body, 1.9, "#5e4f38", i => i % 3 !== 1);
  for (let y = 8; y < body - 1; y += 4) band(k, at(y, plan), 0.3, "#5e4f38", undefined, 0.06);
  k.lod(0);
  const cap = at(body + 8, grow(plan, 0.25));
  loft(k, [at(body, plan), cap], () => ["#c9b98f", { gloss: 0.5, crown: 0.18 }], { cap: "#c9b98f" });
  ledRing(k, at(body + 0.2, plan), 0.35, "#ffe2b0", 1);
  spire(k, 0, 0, body + 8, H, 0.6, "#c9ced3", 0);
  k.halo(0, body + 3, 0, 14, "#ffe2b0", 0.5);
}

/** Panasonic Tower (2009), 167 m, on Fahad Al-Salem Street: a square tower banded in grey and glass, with its name in lights on a frame on the roof. */
export function panasonicTower(k: Kit): void {
  const T = TOWER_SCALE, H = 167 * T, rnd = rng(1918), body = H - 10, plan = chamfer(24, 24, 2.5);
  const rings: V3[][] = [];
  for (let y = 0; y < body - 0.01; y += 3) rings.push(at(y, plan));
  rings.push(at(body, plan));
  k.lod(0);
  loft(k, rings, (i, j) => j % 2 === 0 ? ["#d3d5d2", { night: 0.04 }] : rnd() < 0.12 ? [COOL, { night: 0.4, gloss: 0.5 }] : [i % 2 ? "#33505f" : "#3b5a6a", { gloss: 0.7 }], { cap: "#a7abab" });
  boxSolid(k, plan, 0, body);
  groundFloor(k, plan);
  mullions(k, plan, 5.3, body, 2.3, "#bfc3c1");
  k.lod(0);
  // the sign frame on the roof, the name facing north and south
  for (const s of [-1, 1]) {
    k.box(0, body, s * 9, 20, 6.5, 0.6, "#8d9396");
    k.place(0, 0, s * 9.32, s > 0 ? 0 : Math.PI, () => k.sign(0, body + 0.8, 0.02, 19, 5, { en: "Panasonic", style: "shop", bg: "#f4f6f8", fg: "#1446a0" }));
  }
  spire(k, 6, 0, body + 6.5, H, 0.5, "#c9ced3", 0);
  k.beacon(-10, body + 6.9, 0, 2.6);
  k.halo(0, body + 4, 0, 14, "#dbe6ff", 0.45);
}

// ---- the Sheikh Jaber Al-Ahmad Cultural Centre -------------------------------------------------------

/**
 * The Sheikh Jaber Al-Ahmad Cultural Centre ("the Kuwait Opera House", SSH, 2016)
 * in a lot w by d (about 90 by 50): its four halls (the theatre, the music centre, the library and
 * the conference centre) as faceted jewel boxes, folded like origami, clad in titanium and screened
 * by panels cut in an Islamic star pattern that glows from within after dark, round a reflecting pool.
 */
export function jacc(k: Kit, w: number, d: number): void {
  const rnd = rng(2016), ti = "#b5babd", ti2 = "#a3a9ad", sx = w / 90, sz = d / 50;
  // each hall: centre, width, depth, height, and how its roof is folded
  const halls: [number, number, number, number, number, number][] = [
    [-20, -4, 32, 28, 26, 0.0], [14, -8, 22, 20, 19, 0.5], [34, 8, 16, 14, 13, 0.25], [8, 15, 18, 12, 11, 0.75],
  ];
  k.lod(0);
  plaza(k, w, d, "#ddd5c4");
  k.quad([-36 * sx, 0.1, 22 * sz], [-6 * sx, 0.1, 22 * sz], [-6 * sx, 0.1, 13 * sz], [-36 * sx, 0.1, 13 * sz], "#3f7f9a", { gloss: 0.9 });
  const lower: [V3[], V3[]][] = [];
  for (const [hx, hz, hw0, hd0, h, f] of halls) {
    const cx = hx * sx, cz = hz * sz, hw = hw0 * Math.min(sx, 1.2), hd = hd0 * Math.min(sz, 1.2);
    // (a six-cornered plan: a rectangle with two corners cut, the cuts on opposite sides)
    const plan = (s: number, pull: number): P2[] => [
      [-hw / 2 * s, -hd / 2 * s], [hw / 2 * s - 4 * s, -hd / 2 * s - pull], [hw / 2 * s, -hd / 2 * s + 4 * s],
      [hw / 2 * s, hd / 2 * s], [-hw / 2 * s + 4 * s, hd / 2 * s + pull], [-hw / 2 * s, hd / 2 * s - 4 * s],
    ].map(([x, z]) => [x! + cx, z! + cz] as P2);
    const r0 = at(0, plan(0.97, 0)), r1 = at(h * 0.55, plan(1, 1.6));
    const roofY = (i: number) => h * (1 - 0.16 * Math.abs(Math.sin((i + f * 6) * 1.1)));
    const r2 = plan(0.86, 0.6).map(([x, z], i): V3 => [x + (f - 0.4) * 2, roofY(i), z]);
    loft(k, [r0, r1, r2], (i, j) => [(i + j) % 2 ? ti : ti2, { gloss: 0.55, crown: j ? 0.06 : 0.1 }], { split: true, cap: [ti, { gloss: 0.4 }] });
    boxSolid(k, plan(1, 0), 0, h * 0.8, 0.86);
    lower.push([r0, r1], [r1, r2]);
    // (the folded crown: a lit seam round each hall's roof after dark)
    for (let i = 0; i < r2.length; i++) led(k, r2[i]!, r2[(i + 1) % r2.length]!, 0.3, "#ffe7c2", 0.7);
    k.halo(cx, h * 0.6, cz, Math.max(hw, hd) * 1.6, "#ffd9a0", 0.28);
  }
  k.lod(1);
  // the star-cut screens on the halls' lower walls, glowing from within after dark
  for (const [r0, r1] of lower) {
    const m = r0.length, c = mid(r0);
    for (let i = 0; i < m; i++) {
      const a = r0[i]!, b = r0[(i + 1) % m]!, cc = r1[(i + 1) % m]!, dd = r1[i]!;
      const out: V3 = [(a[0] + b[0]) / 2 - c[0], 0, (a[2] + b[2]) / 2 - c[2]], ol = Math.hypot(out[0], out[2]) || 1;
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]), hgt = Math.min(dd[1], cc[1]) - a[1];
      if (len < 5 || (i + Math.round(a[1])) % 3 === 2) continue;
      const P = (u: number, v: number): V3 => {
        const lo = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
        const hi = [dd[0] + (cc[0] - dd[0]) * u, dd[1] + (cc[1] - dd[1]) * u, dd[2] + (cc[2] - dd[2]) * u];
        // (a little proud of the wall; the wall leans, so the proud part follows it)
        return [lo[0]! + (hi[0]! - lo[0]!) * v + out[0] / ol * 0.12, lo[1]! + (hi[1]! - lo[1]!) * v, lo[2]! + (hi[2]! - lo[2]!) * v + out[2] / ol * 0.12];
      };
      const cols = Math.max(2, Math.round(len / 2.6)), rows = Math.max(2, Math.round(hgt / 2.6)), su = 0.36 / cols, sv = 0.36 / rows;
      for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
        const u = (q + 0.5) / cols, v = (r + 0.5) / rows, lit = rnd() < 0.6, col = lit ? "#e7c48c" : "#4b5458", o: Opt = lit ? { night: 0.34 } : { gloss: 0.5 };
        // (an eight-pointed star: a square and the same square turned an eighth)
        face(k, P(u - su, v - sv), P(u + su, v - sv), P(u + su, v + sv), P(u - su, v + sv), out, col, o);
        face(k, P(u, v - sv * 1.42), P(u + su * 1.42, v), P(u, v + sv * 1.42), P(u - su * 1.42, v), out, col, o);
      }
    }
  }
  // the entrance canopies and the pool's edge lights
  k.box(-20 * sx, 4.2, 11.5 * sz, 14, 0.5, 4, "#c4c8ca");
  for (let i = 0; i < 8; i++) k.box((-35 + i * 4) * sx, 0.1, 12.6 * sz, 0.5, 0.2, 0.5, "#fff1cf", { night: 1 });
}

// ---- the catalogue -----------------------------------------------------------------------------------

export const CATALOG: Record<string, (k: Kit) => void> = {
  nbkTower,
  arrayaTower,
  assimaTower,
  kipcoTower,
  crystalTower,
  centralBank,
  kiaTower,
  tijariaTower,
  burjAlshaya,
  darAlAwadi,
  alJonTower,
  panasonicTower,
  jacc: k => jacc(k, 90, 50),
};

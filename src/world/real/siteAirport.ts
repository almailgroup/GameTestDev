/**
 * Kuwait International Airport's buildings, built in the world's own metres (each site stands square to
 * the compass; its frame's 0 is the ground at its origin), over OpenStreetMap's outlines (sitesAirport.ts)
 * and after the satellite picture and what their architects say of them:
 *
 * - Terminal 1 (1979): from the air, an aeroplane: the landside hall under its stepped vaults, two white
 *   wings leaning up from the middle, the arms, and the long pier with its clipped tail; the covered car
 *   park under its tents before it.
 * - Terminal 2 (Foster + Partners; opening): three wings of 1.2 km fronts under one shell, ribbed bay by
 *   bay, 25 m high in its middle, a trail of diamond skylights down each wing to a star at the centre.
 * - Terminal 4: one long roof in three stepped waves; a glazed footbridge to its car parks.
 * - Terminals 3 and 5, the state's pavilion, the 70 m control tower, the hangars.
 *
 * No aeroplanes: the jet bridges stand drawn back, clear of the stands (AIRFIELD.stands).
 */
import * as THREE from "three";
import type { Kit } from "../kit/Kit";
import { inRing, offsetRing, ringArea, ringBand, ringFill, ringNearest, ringSolids, ringWalls, vault, type P2 } from "../kit/lib/malls";
import { datePalm, flagpole, streetLamp } from "../kit/lib/props";
import { frontGlass } from "./airport/glass";
import { AIRFIELD } from "./airfield/data";
import { airfieldDist } from "./airfield/near";
import type { SiteCtx } from "./siteBuilders";
import { HANGARS_EAST, HANGARS_NORTH, HANGARS_STEP, T1, T1_PARK, T2, T2_MID, T3, T4, T5, VIP, VIP_ROUND } from "./sitesAirport";

type V3 = [number, number, number];
type Steps = Generator<void, void, unknown>;
type Shape = { night?: number; gloss?: number; both?: boolean; crown?: number };
const WHITE = "#f1efe9", CREAM = "#ece3cf", SAND = "#d9cbaf", STONE = "#cbbb9b", GLASS = "#3f6277", FRAME = "#c4c9cc", STEEL = "#9aa1a5", DARK = "#4a5054", CONC = "#bdb7aa", LAMP = "#fff1d4";
const GLAZING: Shape = { gloss: 0.85, night: 0.5 };

const own = (c: SiteCtx, r: readonly P2[]): P2[] => r.map(([x, z]) => [x - c.site.x, z - c.site.z]);
const mix = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const dist = (a: P2, b: P2): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
const top = (c: SiteCtx, r: readonly P2[]): number => Math.max(...r.map(p => c.ground(p[0], p[1])));
const middle = (r: readonly P2[]): P2 => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];

/** a face through four corners, its front towards `out` */
function face(k: Kit, a: V3, b: V3, c: V3, d: V3, out: V3, col: string, o?: Shape): void {
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
  if ((uy * vz - uz * vy) * out[0] + (uz * vx - ux * vz) * out[1] + (ux * vy - uy * vx) * out[2] >= 0) k.quad(a, b, c, d, col, o); else k.quad(d, c, b, a, col, o);
}

/** a smooth skin over a grid of points (u, v in 0 … 1), its upper side; `under`: its underside instead */
function skin(k: Kit, nu: number, nv: number, at: (i: number, j: number) => V3, col: string, o: { night?: number; gloss?: number; under?: boolean } = {}): void {
  const P: V3[] = [], pos: number[] = [], nor: number[] = [], cols: number[] = [], fx: number[] = [], idx: number[] = [], C = new THREE.Color(col), W = nv + 1;
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) P.push(at(i, j));
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const p = P[i * W + j]!, a = P[Math.min(nu, i + 1) * W + j]!, b = P[Math.max(0, i - 1) * W + j]!, c = P[i * W + Math.min(nv, j + 1)]!, d = P[i * W + Math.max(0, j - 1)]!;
    const ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2], vx = c[0] - d[0], vy = c[1] - d[1], vz = c[2] - d[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    // (where a side's shrunk to a point: straight up)
    if (Math.hypot(nx, ny, nz) < 1e-6) { nx = nz = 0; ny = 1; }
    const l = Math.hypot(nx, ny, nz) * (ny < 0 ? -1 : 1) * (o.under ? -1 : 1);
    nx /= l; ny /= l; nz /= l;
    pos.push(...p); nor.push(nx, ny, nz); cols.push(C.r, C.g, C.b); fx.push((o.night ?? 0) * 0.5, o.gloss ?? 0);
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * W + j, b = a + W, c = b + 1, d = a + 1, A = P[a]!, B = P[b]!, D = P[c]!, E = P[d]!;
    const up = (D[2] - A[2]) * (E[0] - B[0]) - (D[0] - A[0]) * (E[2] - B[2]) > 0;
    if (up !== !!o.under) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
  }
  k.mesh(pos, nor, cols, fx, idx);
}

/** glass between fins, a floor's line every `floor` m, on a low plinth: round an outline from the ground to y */
function* curtain(k: Kit, ring: readonly P2[], c: SiteCtx, y1: number, o: { y0?: number; bay?: number; floor?: number; glass?: string; fin?: string; solid?: (x: number, z: number) => boolean } = {}): Steps {
  const g = o.y0 === undefined ? c.ground : null, F = o.y0 ?? top(c, ring), bay = o.bay ?? 6, floor = o.floor ?? 4.6;
  ringWalls(k, ring, g, F, y1, o.glass ?? GLASS, GLAZING, 20);
  if (g) { const low = offsetRing(ring, 0.15); ringWalls(k, low, g, F, F + 0.7, STONE); ringFill(k, low, F + 0.7, STONE); }
  yield;
  const s = ringArea(ring) > 0 ? 1 : -1;
  k.lod(1);
  for (let y = F + floor; y < y1 - 1.5; y += floor) ringBand(k, ring, y - 0.35, y + 0.15, 0.22, FRAME);
  yield;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!, L = dist(a, b), n = Math.max(1, Math.round(L / bay));
    if (L < 2) continue;
    const nx = (b[1] - a[1]) / L * s, nz = -(b[0] - a[0]) / L * s, yaw = Math.atan2(nx, nz);
    for (let q = 0; q < n; q++) { const p = mix(a, b, (q + 0.5) / n); k.box(p[0] + nx * 0.2, F + 0.7, p[1] + nz * 0.2, 0.16, y1 - F - 0.7, 0.5, o.fin ?? FRAME, { yaw }); }
    if (i % 12 === 11) yield;
  }
  k.lod(0);
}

/** a roof of any outline, its height by `h`: its top, its edge `thick` deep, its underside */
function plate(k: Kit, ring: readonly P2[], h: (x: number, z: number) => number, thick: number, col: string, o: { edge?: string; seg?: number } = {}): void {
  const tris = THREE.ShapeUtils.triangulateShape(ring.map(p => new THREE.Vector2(p[0], p[1])), []);
  const P = (p: P2, d = 0): V3 => [p[0], h(p[0], p[1]) - d, p[1]];
  for (const t of tris) {
    const [a, b, c] = t.map(i => ring[i]!) as [P2, P2, P2], w = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0 ? [a, b, c] : [a, c, b];
    k.tri(P(w[0]!), P(w[1]!), P(w[2]!), col, { gloss: 0.25 });
    k.tri(P(w[0]!, thick), P(w[2]!, thick), P(w[1]!, thick), CREAM);
  }
  const s = ringArea(ring) > 0 ? 1 : -1;
  for (let i = 0; i < ring.length; i++) { const a = ring[i]!, b = ring[(i + 1) % ring.length]!; face(k, P(a, thick), P(b, thick), P(b), P(a), [(b[1] - a[1]) * s, 0, -(b[0] - a[0]) * s], o.edge ?? col); }
}

/** what stands on a flat roof: cooling units in rows, ducts between them */
function plant(k: Kit, ring: readonly P2[], y: number, pitch: number, seed: number): void {
  const r = offsetRing(ring, -5), xs = r.map(p => p[0]), zs = r.map(p => p[1]);
  k.lod(1);
  let n = seed;
  for (let x = Math.min(...xs); x < Math.max(...xs); x += pitch) for (let z = Math.min(...zs); z < Math.max(...zs); z += pitch * 0.8) {
    n = (n * 1103515245 + 12345) & 0x7fffffff;
    if (!inRing(x, z, r) || n % 5 > 2) continue;
    if (n % 5 === 0) { k.box(x, y, z, 3.4, 1.9, 2.2, "#b9bfc1"); k.cyl(x - 0.8, y + 1.9, z, 0.6, 0.25, DARK, { seg: 8 }); k.cyl(x + 0.8, y + 1.9, z, 0.6, 0.25, DARK, { seg: 8 }); }
    else k.box(x, y + 0.35, z, n % 2 ? 6.5 : 0.8, 0.7, n % 2 ? 0.8 : 5.5, "#c9cdce");
  }
  k.lod(0);
}

/**
 * A jet bridge along a line from the building's wall: the fixed gangway on its piers, then, over the last
 * stretch, the telescoping tunnel coming down to the cab, on its wheeled legs. `y`: its floor's height at the wall.
 */
function jetway(k: Kit, c: SiteCtx, line: readonly P2[], y: number, o: { fixed?: boolean; w?: number } = {}): void {
  const W = o.w ?? 3.2, H = 3.1, tube = (a: P2, b: P2, ya: number, yb: number, w: number, h: number, col: string, glazed: boolean): void => {
    const L = dist(a, b), yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
    if (L < 0.5) return;
    k.place(a[0], 0, a[1], yaw, () => {
      const x = w / 2, q = (sx: number, lo: number, hi: number, cl: string, sh?: Shape): void => face(k, [sx, ya + lo, 0], [sx, yb + lo, L], [sx, yb + hi, L], [sx, ya + hi, 0], [sx, 0, 0], cl, sh);
      for (const s of [-1, 1]) {
        if (glazed) { q(s * x, -0.35, 0.9, col); q(s * x, 0.9, h - 0.75, GLASS, GLAZING); q(s * x, h - 0.75, h, col); } else q(s * x, -0.35, h, col);
      }
      face(k, [-x, ya + h, 0], [x, ya + h, 0], [x, yb + h, L], [-x, yb + h, L], [0, 1, 0], WHITE);
      face(k, [-x, ya - 0.35, 0], [x, ya - 0.35, 0], [x, yb - 0.35, L], [-x, yb - 0.35, L], [0, -1, 0], STEEL);
      face(k, [-x, yb - 0.35, L], [x, yb - 0.35, L], [x, yb + h, L], [-x, yb + h, L], [0, 0, 1], col);
      k.lod(1);
      if (glazed) for (let z = 3; z < L; z += 3) for (const s of [-1, 1]) k.box(s * (x + 0.02), ya + (yb - ya) * z / L + 0.9, z, 0.08, h - 1.65, 0.12, WHITE);
      k.lod(0);
    });
  };
  const pier = (p: P2, yaw: number, floor: number): void => { const g = c.ground(p[0], p[1]); k.box(p[0], g - 0.3, p[1], 0.9, floor - 0.35 - g + 0.3, 0.9, CONC, { yaw }); k.solid(p[0], p[1], 0.9, 0.9, g - 0.3, floor, yaw); };
  const n = line.length, last = o.fixed ? n : n - 1;
  for (let i = 0; i + 1 < last; i++) {
    const a = line[i]!, b = line[i + 1]!, L = dist(a, b), yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
    tube(a, b, y, y, W, H, WHITE, true);
    for (let s = 1, q = Math.max(1, Math.round(L / 18)); s <= q; s++) pier(mix(a, b, s === q ? 1 - Math.min(0.4, 1.2 / L) : s / q), yaw, y);
    k.cyl(b[0], y - 0.35, b[1], W * 0.72, H + 0.45, WHITE, { seg: 12 });
  }
  if (o.fixed) return;
  // the telescoping part: three tunnels, each in the one before, and the cab
  const a = line[n - 2]!, b = line[n - 1]!, L = dist(a, b), yaw = Math.atan2(b[0] - a[0], b[1] - a[1]), g = c.ground(b[0], b[1]), end = Math.min(y, g + 3.7), at = (t: number): number => y + (end - y) * t;
  if (n === 2) k.cyl(a[0], y - 0.35, a[1], W * 0.72, H + 0.45, WHITE, { seg: 12 });
  tube(a, mix(a, b, 0.5), at(0), at(0.5), W, H, WHITE, false);
  tube(mix(a, b, 0.42), mix(a, b, 0.92), at(0.42), at(0.92), W - 0.4, H - 0.35, "#dfe2e2", false);
  k.place(b[0], 0, b[1], yaw, () => {
    k.cyl(0, end - 0.35, 0, 1.95, H - 0.1, WHITE, { seg: 12 });
    k.box(0, end - 0.2, 1.7, 3.3, H - 0.35, 1.1, DARK);
    k.lod(1);
    k.box(0, end + 0.9, 1.0, 3.62, 1.1, 1.6, GLASS, { gloss: 0.85, night: 0.6 });
    k.box(1.9, end - 0.2, -2.4, 0.9, 0.14, 2.6, STEEL);
    for (let s = 0; s < 7; s++) k.box(2.6, g + s * (end - g) / 7, -1.2 - s * 0.55, 1.1, 0.12, 0.5, STEEL);
    k.lod(0);
    // (its legs, on the two wheels that drive it)
    const z = -Math.min(6, L * 0.3);
    for (const s of [-1, 1]) { k.box(s * 1.75, g + 0.9, z, 0.35, end - g + 1.4, 0.35, STEEL); k.cyl(s * 1.1 - 0.25, g + 0.55, z, 0.55, 0.5, "#23262a", { axis: "x", seg: 10 }); }
    k.box(0, g + 0.75, z, 3.9, 0.35, 0.6, "#d9a521");
    k.solid(0, z, 3.9, 1.3, g, end);
    k.solid(0, 0.3, 3.6, 4, end - 0.3, end + H);
  });
}

/** what waits by a stand: a tug and its train of baggage carts, a belt loader, steps, chocks and cones */
function service(k: Kit, c: SiteCtx, x: number, z: number, yaw: number, seed: number): void {
  k.place(x, c.ground(x, z) + 0.03, z, yaw, () => {
    k.lod(1);
    const cart = (u: number, load: number): void => {
      k.box(0, 0.42, u, 1.5, 0.12, 2.7, STEEL);
      for (const s of [-1, 1]) for (const e of [-0.9, 0.9]) k.cyl(s * 0.6 - 0.1, 0.24, u + e, 0.24, 0.2, "#23262a", { axis: "x", seg: 8 });
      for (const e of [-1.3, 1.3]) k.box(0, 0.54, u + e, 1.5, 1.5, 0.06, "#7d8a92");
      k.box(0, 2.0, u, 1.6, 0.06, 2.8, "#2f5f8f");
      const L = ["#3a3f47", "#7a3b2e", "#4d6a3f", "#2f4a75", "#b08a4a"];
      for (let q = 0; q < load; q++) k.box((q % 2 - 0.5) * 0.7, 0.54 + Math.floor(q / 4) * 0.42, u + (Math.floor(q / 2) % 2 - 0.5) * 1.1, 0.6, 0.4, 0.85, L[(q + seed) % 5]!);
    };
    // (the tug)
    k.box(0, 0.35, 0, 1.4, 0.65, 2.8, "#e0a81e"); k.box(0, 1.0, -0.5, 1.3, 0.35, 0.9, DARK); k.box(0, 1.9, -0.4, 1.3, 0.08, 1.5, "#e0a81e");
    for (const s of [-0.6, 0.6]) for (const e of [-1.05, 0.25]) k.box(s, 1.0, e, 0.07, 0.95, 0.07, DARK);
    for (const s of [-1, 1]) for (const e of [-0.9, 0.9]) k.cyl(s * 0.62 - 0.13, 0.36, e, 0.36, 0.26, "#23262a", { axis: "x", seg: 10 });
    k.solid(0, 0, 1.5, 2.9, 0, 1.6);
    for (let q = 0; q < 3; q++) cart(-3.6 - q * 3.4, (seed * 7 + q * 5) % 7);
    k.solid(0, -7, 1.6, 10, 0, 2);
    // (the steps for a plane stood off the bridges)
    if (seed % 3 === 0) k.place(4.4, 0, -3, 0, () => {
      k.box(0, 0.4, 0, 2.2, 0.5, 6.4, WHITE);
      for (let s = 0; s < 12; s++) k.box(0, 0.9 + s * 0.24, 2.6 - s * 0.42, 1.6, 0.24, 0.44, "#c9cdce");
      for (const s of [-1, 1]) { k.beam(s * 0.9, 1.9, 2.8, s * 0.9, 4.8, -2.1, 0.08, "#2f5f8f"); k.cyl(s * 0.8 - 0.15, 0.4, 2, 0.4, 0.3, "#23262a", { axis: "x", seg: 10 }); k.cyl(s * 0.8 - 0.15, 0.4, -2, 0.4, 0.3, "#23262a", { axis: "x", seg: 10 }); }
      k.box(0, 0.4, -2.6, 1.8, 3.4, 1.0, WHITE);
      k.solid(0, 0, 2.2, 6.4, 0, 3);
    });
    for (let q = 0; q < 4; q++) k.cyl(-2.4, 0, -q * 2.4, 0.18, 0.7, "#e2641c", { seg: 6, top: 0.04 });
  });
}

/** a terminal's name over its doors, Arabic over English */
function title(k: Kit, x: number, y: number, z: number, yaw: number, ar: string, en: string, w: number): void {
  k.place(x, y, z, yaw, () => { k.sign(0, 0, 0, w, w * 0.17, { ar, en, style: "neon", bg: "#1d3f5c", fg: "#ffffff" }, { night: 1, thick: 0.3 }); });
}

// ---- Terminal 1 ------------------------------------------------------------------------------------------

/** a point of the satellite picture Terminal 1 was drawn from, in the world */
const px = (...v: number[]): P2[] => Array.from({ length: v.length / 2 }, (_, i) => [-854.3 + v[i * 2]! * 0.52075, 14400.1 + v[i * 2 + 1]! * 0.51756]);

function* terminal1(k: Kit, c: SiteCtx): Steps {
  const F = top(c, own(c, T1)) + 0.05, o = (...v: number[]): P2[] => own(c, px(...v));
  // ---- the whole of it, two floors of glass under a flat white roof ----
  const all = own(c, T1);
  yield* curtain(k, all, c, F + 10.5, { bay: 6 });
  ringBand(k, all, F + 10.2, F + 11.4, 0.7, WHITE);
  ringFill(k, all, F + 10.9, "#dcd8cc");
  ringSolids(k, all, F - 1.5, F + 11.4, 12, 0.4);
  yield;
  // ---- the landside hall: higher, in stone, its roof covered in plant ----
  const hall = o(567, 347, 773, 257, 798, 345, 838, 430, 780, 545, 690, 520, 640, 440);
  ringWalls(k, hall, null, F + 10.9, F + 18.6, SAND, undefined, 30);
  ringBand(k, hall, F + 12.6, F + 16.2, 0.2, GLASS, GLAZING);
  ringBand(k, hall, F + 18, F + 19.4, 0.8, CREAM);
  ringFill(k, hall, F + 18.8, "#cfc3a6");
  plant(k, o(572, 350, 770, 264, 790, 335, 655, 425), F + 18.8, 9, 7);
  ringSolids(k, hall, F + 10, F + 19, 16, 0.6);
  yield;
  // its five vaults, one behind the other, each lower and narrower, glass in the step between
  const A = o(722, 392)[0]!, B = o(772, 528)[0]!, ax = dist(A, B), dx = (B[0] - A[0]) / ax, dz = (B[1] - A[1]) / ax;
  for (let j = 0; j < 5; j++) {
    const s0 = ax * j / 5, s1 = ax * (j + 1) / 5 + 2.5, w = 70 - j * 7.5, y = F + 22 - j * 1.1, at = (s: number): P2 => [A[0] + dx * s, A[1] + dz * s];
    vault(k, at(s0), at(s1), w, y, 6.2 - j * 0.5, { rib: 5, col: WHITE, ribCol: "#d9dcda", seg: 12, glow: 0.12, gloss: 0.25 });
    k.place(at(s0)[0], 0, at(s0)[1], Math.atan2(dx, dz), () => { k.box(0, F + 18.6, (s1 - s0) / 2, w, y - F - 18.6, s1 - s0, GLASS, GLAZING); k.box(0, y - 0.25, (s1 - s0) / 2, w + 1.4, 0.5, s1 - s0 + 0.8, WHITE); });
    yield;
  }
  // ---- the two wings: white planes leaning up and out from the line between them ----
  const mid = o(782, 556, 836, 726) as [P2, P2], m0 = mid[0], ml = dist(mid[0], mid[1]), nx = -(mid[1][1] - m0[1]) / ml, nz = (mid[1][0] - m0[0]) / ml;
  const wing = (x: number, z: number): number => F + 14.2 + Math.abs((x - m0[0]) * nx + (z - m0[1]) * nz) * 0.115;
  for (const r of [o(622, 520, 690, 522, 782, 556, 836, 726, 805, 743, 665, 662), o(782, 556, 830, 500, 862, 408, 941, 560, 931, 690, 836, 726)]) {
    plate(k, r, wing, 1.3, WHITE);
    const inner = offsetRing(r, -5);
    for (let i = 0; i < inner.length; i++) {
      const a = inner[i]!, b = inner[(i + 1) % inner.length]!, s = ringArea(inner) > 0 ? 1 : -1;
      face(k, [a[0], F + 10.8, a[1]], [b[0], F + 10.8, b[1]], [b[0], wing(b[0], b[1]) - 1.2, b[1]], [a[0], wing(a[0], a[1]) - 1.2, a[1]], [(b[1] - a[1]) * s, 0, -(b[0] - a[0]) * s], GLASS, GLAZING);
    }
    yield;
  }
  k.beam(m0[0], wing(...m0) + 0.1, m0[1], mid[1][0], wing(...mid[1]) + 0.1, mid[1][1], 2.2, STEEL, { tall: 0.5 });
  // ---- the arms, the waist and the pier, a white deck standing proud of the roof ----
  const lift = (h: number) => (): number => F + h;
  for (const [r, h] of [
    [o(655, 675, 805, 745, 780, 765, 582, 652, 588, 628), 12.6], [o(985, 440, 1118, 382, 1133, 410, 1012, 465, 995, 520, 937, 675, 902, 690, 985, 500), 12.8],
    [o(805, 743, 931, 690, 950, 780, 974, 850, 958, 868, 906, 868), 13.4], [o(906, 868, 975, 850, 1012, 925, 1060, 1022, 1128, 1160, 1134, 1210, 1090, 1240, 1066, 1230, 1030, 1130, 967, 1000), 12.9],
  ] as [P2[], number][]) plate(k, r, lift(h), 1.4, WHITE);
  // (along the pier's middle, the long skylight; at its tail, the slot over the lounge)
  const s1 = o(935, 880, 1005, 1050), s2 = o(1066, 1112, 1108, 1205);
  vault(k, s1[0]!, s1[1]!, 9, F + 12.9, 2.4, { rib: 6, col: "#a9c0c8", glow: 0.5, gloss: 0.8, seg: 6 });
  vault(k, s2[0]!, s2[1]!, 7, F + 12.9, 1.4, { rib: 5, col: GLASS, glow: 0.6, gloss: 0.85, seg: 4 });
  yield;
  // ---- the canopy before the hall's doors, a white slab on tall columns ----
  const can = o(578, 279, 717, 214, 738, 252, 597, 317);
  plate(k, can, lift(15.5), 1.6, WHITE);
  for (let q = 0; q <= 6; q++) for (const [a, b] of [[can[0]!, can[1]!], [can[3]!, can[2]!]] as const) { const p = mix(a, b, 0.04 + q / 6 * 0.92), g = c.ground(p[0], p[1]); k.cyl(p[0], g - 0.4, p[1], 0.55, F + 14.2 - g + 0.4, WHITE, { seg: 10 }); k.solid(p[0], p[1], 1, 1, g, F + 14); }
  const face0 = mix(hall[0]!, hall[1]!, 0.5), hy = Math.atan2(-(hall[1]![1] - hall[0]![1]), hall[1]![0] - hall[0]![0]) + Math.PI;
  title(k, face0[0] - Math.sin(hy) * -1, F + 19.6, face0[1] - Math.cos(hy) * -1, hy, "مطار الكويت الدولي", "Kuwait International Airport", 44);
  yield;
  // ---- the car park: three open decks under seven long tents ----
  const park = own(c, T1_PARK) as [P2, P2, P2, P2], P = Math.max(...park.map(p => c.ground(p[0], p[1])));
  for (const y of [3.2, 6.4]) { plate(k, park, () => P + y, 0.45, CONC); ringBand(k, park, P + y, P + y + 1, 0.15, SAND); }
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 7; j++) { const p = mix(mix(park[0], park[1], 0.02 + i / 8 * 0.96), mix(park[3], park[2], 0.02 + i / 8 * 0.96), 0.02 + j / 7 * 0.96); k.box(p[0], P - 1, p[1], 0.7, 11, 0.7, CONC, { yaw: 0.43 }); if ((i % 8 === 0) || (j % 7 === 0)) k.solid(p[0], p[1], 0.7, 0.7, P - 1, P + 10); }
  k.solid(...middle(park), dist(park[0], park[1]) - 1, dist(park[0], park[3]) - 1, P + 2.7, P + 9.5, Math.atan2(-(park[1][1] - park[0][1]), park[1][0] - park[0][0]));
  yield;
  for (let i = 0; i < 7; i++) {
    const a = mix(park[0], park[1], (i + 0.5) / 7), b = mix(park[3], park[2], (i + 0.5) / 7), w = dist(park[0], park[1]) / 7, L = dist(a, b), n = 13;
    k.place(a[0], P + 9.6, a[1], Math.atan2(b[0] - a[0], b[1] - a[1]), () => skin(k, n * 4, 8, (u, v): V3 => {
      const f = Math.abs(Math.sin(u / 4 * Math.PI)), s = v / 8 * 2 - 1;
      return [s * w / 2, (1 - s * s) * (2.2 + 1.5 * f) + 0.3 * f, u / (n * 4) * L];
    }, "#dfe8d6", { night: 0.16 }));
    yield;
  }
  // ---- its bridges ----
  const Y = F + 4.7;
  for (const l of [
    [-330, 14672, -301, 14679, -293, 14667], [-355, 14741, -340, 14745, -327, 14741], [-340, 14851, -325, 14841, -322, 14836], [-305, 14924, -294, 14922, -290, 14913], [-283, 14967, -276, 14964, -262, 14965],
    [-338, 14922, -384, 14941, -386, 14961], [-346, 14902, -372, 14911, -391, 14919], [-363, 14864, -383, 14870, -400, 14868], [-481, 14778, -477, 14791, -467, 14796], [-540, 14740, -547, 14760, -541, 14777],
  ]) { jetway(k, c, own(c, l.reduce<P2[]>((a, v, i) => { if (i % 2) a[a.length - 1]![1] = v; else a.push([v, 0]); return a; }, [])), Y); yield; }
  waiting(k, c, n => n >= 1 && n <= 7);
  // ---- before the doors: flags, lamps ----
  k.lod(1);
  for (let q = 0; q < 5; q++) { const p = mix(can[0]!, can[1]!, 0.1 + q * 0.2), n: P2 = [Math.sin(hy) * 5, Math.cos(hy) * 5], g = c.ground(p[0] + n[0], p[1] + n[1]); if (!c.onRoad(p[0] + n[0], p[1] + n[1], 1)) k.place(p[0] + n[0], g, p[1] + n[1], hy, () => flagpole(k, 12)); }
}

/** the ground crew's things by the stands whose names pass, ahead of where the noses stop and to their right */
function waiting(k: Kit, c: SiteCtx, which: (n: number) => boolean): void {
  for (const s of AIRFIELD.stands) {
    const n = +s.name;
    if (!which(n)) continue;
    const a = s.turn * Math.PI / 180, f: P2 = [Math.sin(a), Math.cos(a)], r: P2 = [-f[1], f[0]], x = s.x + f[0] * 5 + r[0] * 13 - c.site.x, z = s.z + f[1] * 5 + r[1] * 13 - c.site.z;
    if (airfieldDist(x + c.site.x, z + c.site.z) < 0 && !(n % 4 === 1)) service(k, c, x, z, a + Math.PI / 2 * (n % 2 ? 1 : -1), n);
  }
}

// ---- Terminal 2 ------------------------------------------------------------------------------------------

/**
 * Its shell, by sectors: each of the three curved fronts, from one wing's tip to the next's, with the ridge
 * behind it (down the middle of one wing, round the building's heart, out along the next). A point of a
 * sector's roof is `t` along the front and `s` up from it to the ridge.
 */
export class Shell {
  readonly bays = 26;
  private readonly front: P2[];
  private readonly ridge: P2[];
  constructor(front: readonly P2[], tipA: P2, tipB: P2) {
    const N = this.bays * 4;
    this.front = along(smooth(front), N);
    // (the ridge: straight in from the tips, rounded about the middle: each leg's last 320 m)
    const R = 320, a = mix([0, 0], tipA, R / Math.hypot(...tipA)), b = mix([0, 0], tipB, R / Math.hypot(...tipB));
    const bend = Array.from({ length: 41 }, (_, i): P2 => { const t = i / 40, u = 1 - t; return [u * u * a[0] + t * t * b[0], u * u * a[1] + t * t * b[1]]; });
    this.ridge = along([tipA, ...bend, tipB], N);
  }
  /** how near the heart: 0 at the tips, 1 in the middle */
  heart(t: number): number { const u = 1 - Math.abs(t - 0.5) * 2; return u * u * (3 - 2 * u); }
  eave(t: number): number { return 12 + 6 * this.heart(t); }
  crest(t: number): number { return 18 + 17 * this.heart(t); }
  plan(t: number, s: number): P2 { return mix(pick(this.front, t), pick(this.ridge, t), s); }
  /** the roof's surface; between two ribs it swells, most at the front */
  at(t: number, s: number, up = 0): V3 {
    const p = this.plan(t, s), e = this.eave(t), f = t * this.bays, swell = Math.sin((f - Math.floor(f)) * Math.PI);
    return [p[0], e + (this.crest(t) - e) * Math.sin(s * Math.PI / 2) ** 0.9 + swell * (2.6 * (1 - s) + 0.5) * (s > 0.999 ? 0.3 : 1) + up, p[1]];
  }
  /** `s` where the point's `d` m in from the front */
  inset(t: number, d: number): number { return d / Math.max(d, dist(pick(this.front, t), pick(this.ridge, t))); }
}
const pick = (l: readonly P2[], t: number): P2 => { const u = Math.max(0, Math.min(1, t)) * (l.length - 1), i = Math.min(l.length - 2, Math.floor(u)); return mix(l[i]!, l[i + 1]!, u - i); };
/** `n` + 1 points an equal way apart along a line */
function along(l: readonly P2[], n: number): P2[] {
  const at = [0]; for (let i = 1; i < l.length; i++) at.push(at[i - 1]! + dist(l[i - 1]!, l[i]!));
  const L = at[at.length - 1]!, out: P2[] = [];
  for (let i = 0, j = 0; i <= n; i++) { const s = L * i / n; while (j < l.length - 2 && at[j + 1]! < s) j++; out.push(mix(l[j]!, l[j + 1]!, Math.min(1, (s - at[j]!) / ((at[j + 1]! - at[j]!) || 1)))); }
  return out;
}
/** a line's corners rounded off, its ends as they are */
function smooth(l: readonly P2[]): P2[] {
  let p = along(l, 160);
  for (let q = 0; q < 40; q++) p = p.map((v, i): P2 => (i === 0 || i === p.length - 1 ? v : [(p[i - 1]![0] + 2 * v[0] + p[i + 1]![0]) / 4, (p[i - 1]![1] + 2 * v[1] + p[i + 1]![1]) / 4]));
  return p;
}
/** Terminal 2's glass: how far under the eaves it stands, m; its panes along a front, and where the first one starts (0 … 1 along the front) */
export const T2_GLASS = { back: 13, panes: 52, t0: 0.016 } as const;
/** which panes of each front have a hall behind them to be seen (airport/plan.ts lays it out); which of the town's have a doorway in them, and how wide and high it is over the hall's floor, which is so far under F */
export const T2_HALLS: readonly (readonly [number, number])[] = [[20, 34], [21, 33], [18, 22]], T2_DOORS = { panes: [21, 23, 25, 28, 30, 32], w: 7, h: 3.3, floor: 0.75 } as const;
/** the three sectors, about the terminal's middle */
export function shells(): Shell[] {
  const r = T2.map(([x, z]): P2 => [x - T2_MID[0], z - T2_MID[1]]), N = mix(r[0]!, r[1]!, 0.5), E = mix(r[9]!, r[10]!, 0.5), S = mix(r[19]!, r[20]!, 0.5);
  return [new Shell(r.slice(1, 10), N, E), new Shell(r.slice(10, 20), E, S), new Shell([...r.slice(20), r[0]!], S, N)];
}

function* terminal2(k: Kit, c: SiteCtx): Steps {
  const ring = own(c, T2), F = top(c, ring) + 0.05, sec = shells(), up = (p: V3, d = 0): V3 => [p[0], p[1] + F + d, p[2]], wall: P2[] = [], IN = T2_GLASS.back, T0 = T2_GLASS.t0;
  for (const [si, sh] of sec.entries()) {
    const N = sh.bays * 4, M = 9;
    // ---- the shell, bay by bay; its lip; its underside as far as the glass ----
    for (let half = 0; half < 2; half++) { skin(k, N / 2, M, (i, j) => up(sh.at((i + half * N / 2) / N, (j / M) ** 1.25)), CREAM, { gloss: 0.28, night: 0.05 }); yield; }
    skin(k, N, 3, (i, j) => up(sh.at(i / N, sh.inset(i / N, 17) * j / 3), -1.1), "#f3ead6", { under: true, night: 0.22 });
    for (let i = 0; i < N; i++) { const a = up(sh.at(i / N, 0)), b = up(sh.at((i + 1) / N, 0)), m = sh.plan((i + 0.5) / N, 0), n = sh.plan((i + 0.5) / N, 0.1); face(k, [a[0], a[1] - 1.1, a[2]], [b[0], b[1] - 1.1, b[2]], b, a, [m[0] - n[0], 0, m[1] - n[1]], WHITE); }
    yield;
    // ---- the ribs between the bays ----
    for (let b = 0; b <= sh.bays; b++) for (let j = 0; j < 7; j++) { const p = up(sh.at(b / sh.bays, j / 7), 0.12), q = up(sh.at(b / sh.bays, (j + 1) / 7), 0.12); k.beam(...p, ...q, 0.8, "#b9ad94", { tall: 0.4 }); }
    yield;
    // ---- the diamonds: a lattice of small dark lights at each bay's crest ----
    for (let b = 0; b < sh.bays; b++) {
      const t = (b + 0.5) / sh.bays, h = sh.heart(t), inWing = Math.hypot(...sh.plan(t, 1)) > 215, dt = 0.43 / sh.bays, ds = sh.inset(t, 13 + 13 * h), mid = inWing ? 1 : 1 - ds * 1.15, G = 7;
      for (let u = 0; u < G; u++) for (let v = 0; v < G; v++) {
        const a = (u + 0.5) / G * 2 - 1, d = (v + 0.5) / G * 2 - 1, x = (a + d) / 2, y = (a - d) / 2, w = 0.62 / G;
        if (inWing && y > -0.02) continue;
        const q = (e: number, f: number): V3 => up(sh.at(t + (x + e * w) * dt, Math.min(1, mid + (y + f * w) * ds)), 0.16);
        face(k, q(-1, 0), q(0, -1), q(1, 0), q(0, 1), [0, 1, 0], "#2c3a42", { gloss: 0.8, night: 0.55 });
      }
    }
    yield;
    // ---- the glass, set back under the eaves, a floor's line across it, a fin at each half bay ----
    const W = sh.bays * 2, tw = (i: number): number => T0 + (1 - 2 * T0) * i / W, P = (i: number): P2 => sh.plan(tw(i), sh.inset(tw(i), IN)), H = (i: number): number => { const t = tw(i); return sh.at(t, sh.inset(t, IN))[1] + F - 0.9; };
    for (let i = 0; i < W; i++) {
      const a = P(i), b = P(i + 1), o = sh.plan(tw(i + 0.5), 0), out: V3 = [o[0] - a[0], 0, o[1] - a[1]], lo = Math.min(c.ground(...a), c.ground(...b)) - 1.2, m = mix(a, b, 0.5), L = dist(a, b), turn = Math.atan2(b[1] - a[1], -(b[0] - a[0])), yaw = Math.sin(turn) * out[0] + Math.cos(turn) * out[2] > 0 ? turn : turn + Math.PI;
      wall.push(a); if (i === W - 1) wall.push(b);
      const seen = i >= T2_HALLS[si]![0] && i <= T2_HALLS[si]![1], door = si === 1 && (T2_DOORS.panes as readonly number[]).includes(i), g0 = T2_DOORS.w / 2 / L, over = F - T2_DOORS.floor + T2_DOORS.h;
      const strip = (t0: number, t1: number, y0: number, y1: (t: number) => number, col: string, o?: Shape): void => { const p = mix(a, b, t0), q = mix(a, b, t1); face(k, [p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1(t1), q[1]], [p[0], y1(t0), p[1]], out, col, o); };
      if (seen) k.skin(frontGlass());
      const flatTop = (): number => F + 5.2;
      if (si === 1) { if (door) { strip(0, 0.5 - g0, lo, flatTop, GLASS, GLAZING); strip(0.5 + g0, 1, lo, flatTop, GLASS, GLAZING); strip(0.5 - g0, 0.5 + g0, over, flatTop, GLASS, GLAZING); } else strip(0, 1, lo, flatTop, GLASS, GLAZING); }
      strip(0, 1, F + 5.2, t => H(i) + (H(i + 1) - H(i)) * t, GLASS, GLAZING);
      if (seen) k.skin(null);
      if (si !== 1) strip(0, 1, lo, flatTop, STONE);
      // (what stops you: the glass and the wall under it, a doorway left open; what's behind it, where there's no hall, is a block of its own, below)
      for (const [t0, t1] of door ? [[0, 0.5 - g0], [0.5 + g0, 1]] as const : [[0, 1]] as const) { const p = mix(a, b, (t0 + t1) / 2); k.solid(p[0], p[1], L * (t1 - t0), 0.3, F - 2, F + 15, yaw); }
      if (door) k.solid(m[0], m[1], T2_DOORS.w, 0.3, over, F + 15, yaw);
      k.box(m[0], F + 4.7, m[1], L + 0.3, 0.9, 1.1, CREAM, { yaw });
      k.lod(1);
      k.box(m[0], F + 9.4, m[1], L, 0.35, 0.6, FRAME, { yaw });
      for (let q = 0; q < 4; q++) { const p = mix(a, b, q / 4), y = si !== 1 ? F + 5.2 : door && q === 2 ? over + 0.5 : F - 0.8; k.box(p[0], y, p[1], 0.18, H(i) - y, 0.8, FRAME, { yaw }); }
      k.lod(0);
      if (i % 16 === 15) yield;
    }
    // ---- the columns that hold the eaves: concrete, wider at the head ----
    for (let b = 1; b < sh.bays; b++) {
      const t = b / sh.bays, s = sh.inset(t, 4.5), p = sh.at(t, s), g = c.ground(p[0], p[2]);
      k.cyl(p[0], g - 0.4, p[2], 0.75, F + p[1] - 1.9 - g + 0.4, CREAM, { seg: 10, top: 1.5, smooth: true });
      k.solid(p[0], p[2], 1.5, 1.5, g - 0.4, g + 12);
    }
    yield;
  }
  // ---- the heart: the shell carried in from the three ridges to the star ----
  for (const sh of sec) {
    const N = 60, A = 0.21, t = (i: number): number => A + (1 - 2 * A) * i / N, M = 5;
    skin(k, N, M, (i, j): V3 => { const r = sh.at(t(i), 1), q = j / M; return [r[0] * (1 - q), F + r[1] + (37.5 - r[1]) * Math.sin(q * Math.PI / 2), r[2] * (1 - q)]; }, CREAM, { gloss: 0.28, night: 0.05 });
  }
  for (let q = 0; q < 6; q++) {
    // (six petals, each a fan of small lights)
    const a = q / 6 * Math.PI * 2 + 0.05, f: P2 = [Math.sin(a), Math.cos(a)];
    for (let r = 0; r < 7; r++) { const R = 7 + r * 4.2, w = 2.2 + 8.4 * Math.sin((r + 0.8) / 7.6 * Math.PI), n = Math.max(1, Math.round(w / 2.2)); for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * 2.5, x = f[0] * R + f[1] * u, z = f[1] * R - f[0] * u, y = F + 37.72 - (R / 45) ** 2 * 1.1, e = 0.85; k.quad([x - e, y, z], [x, y, z + e], [x + e, y, z], [x, y, z - e], "#2c3a42", { gloss: 0.8, night: 0.6 }); } }
  }
  yield;
  // ---- the three tips, closed in glass ----
  for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
    const A = sec[a]!, B = sec[b]!, t1 = 1 - T0, sa = A.inset(t1, IN), sb = B.inset(T0, IN), o = Math.hypot(...A.plan(1, 1)), out: V3 = [A.plan(1, 1)[0] / o, 0, A.plan(1, 1)[1] / o];
    for (const [S, t, s0] of [[A, t1, sa], [B, T0, sb]] as const) for (let j = 0; j < 4; j++) {
      const p = S.at(t, s0 + (1 - s0) * j / 4), q = S.at(t, s0 + (1 - s0) * (j + 1) / 4), lo = Math.min(c.ground(p[0], p[2]), c.ground(q[0], q[2])) - 1.2;
      face(k, [p[0], lo, p[2]], [q[0], lo, q[2]], [q[0], F + q[1] - 0.6, q[2]], [p[0], F + p[1] - 0.6, p[2]], out, GLASS, GLAZING);
      k.solid((p[0] + q[0]) / 2, (p[2] + q[2]) / 2, Math.hypot(q[0] - p[0], q[2] - p[2]), 0.4, F - 2, F + 15, Math.atan2(-(q[2] - p[2]), q[0] - p[0]));
    }
    // (the roof's own end, over them)
    for (const [S, t] of [[A, 1], [B, 0]] as const) for (let j = 0; j < 6; j++) { const p = up(S.at(t, j / 6)), q = up(S.at(t, (j + 1) / 6)); face(k, [p[0], p[1] - 1.1, p[2]], [q[0], q[1] - 1.1, q[2]], q, p, out, WHITE); k.quad([p[0], p[1] - 1.1, p[2]], [q[0], q[1] - 1.1, q[2]], [q[0] - out[0] * 11, q[1] - 1.1, q[2] - out[2] * 11], [p[0] - out[0] * 11, p[1] - 1.1, p[2] - out[2] * 11], "#f3ead6", { both: true, night: 0.2 }); }
  }
  yield;
  // ---- its bridges: white pods from the glass, then the tunnel, clear of the plane's left side ----
  for (const s of AIRFIELD.stands) {
    const n = +s.name;
    if (!(n > 200 && n < 400) || !s.bridge) continue;
    const a = s.turn * Math.PI / 180, f: P2 = [Math.sin(a), Math.cos(a)], l: P2 = [f[1], -f[0]], nose: P2 = [s.x - c.site.x, s.z - c.site.z];
    const cab: P2 = [nose[0] + l[0] * 13 + f[0] * 1, nose[1] + l[1] * 13 + f[1] * 1], from = ringNearest(wall, nose[0] + l[0] * 17 + f[0] * 14, nose[1] + l[1] * 17 + f[1] * 14), w = from.p, q: P2 = mix(w, [nose[0] + l[0] * 17 + f[0] * 13, nose[1] + l[1] * 17 + f[1] * 13], Math.min(1, 24 / Math.max(24, dist(w, nose))));
    const yaw = Math.atan2(q[0] - w[0], q[1] - w[1]), L = dist(w, q);
    if (L > 60) continue;
    k.place(w[0], F + 4.4, w[1], yaw, () => { k.cyl(0, 2.1, -1, 2.9, L + 1.5, WHITE, { axis: "z", seg: 14, smooth: true }); k.box(0, 1.6, L / 2, 5.86, 1.1, L - 1, GLASS, GLAZING); });
    for (const t of [0.45, 0.93]) { const p = mix(w, q, t), g = c.ground(p[0], p[1]); k.box(p[0], g - 0.3, p[1], 1.4, F + 4.2 - g + 0.3, 1.4, CREAM, { yaw }); k.solid(p[0], p[1], 1.4, 1.4, g, F + 4); }
    jetway(k, c, [q, cab], F + 5.2);
    if (n % 5 === 4) yield;
  }
  waiting(k, c, n => n > 200 && n < 400 && n % 3 === 0);
  yield;
  yield* forecourt2(k, c, F, sec[1]!);
}

/** before Terminal 2's doors: its name, the lamps along its road, the palms, and the shades over the car park */
function* forecourt2(k: Kit, c: SiteCtx, F: number, sh: Shell): Steps {
  const m = sh.at(0.52, sh.inset(0.52, 12)), o = sh.plan(0.52, 0), yaw = Math.atan2(o[0] - m[0], o[1] - m[2]);
  title(k, m[0] + Math.sin(yaw) * 0.6, F + 11.5, m[2] + Math.cos(yaw) * 0.6, yaw, "مبنى الركاب 2", "Terminal 2", 30);
  const at = (deg: number, r: number): P2 => [Math.sin(deg * Math.PI / 180) * r, Math.cos(deg * Math.PI / 180) * r];
  // the shades: over every double row, long curved roofs on single posts (every other row left open)
  for (let row = 0; row < 21; row++) {
    const r = 312 + row * 17.6;
    if (r > 684) break;
    for (const [a0, a1] of [[6.4, 28], [30, 51.6]] as const) {
      const n = Math.max(2, Math.round(r * (a1 - a0) * Math.PI / 180 / 16));
      for (let i = 0; i < n; i++) {
        const A = a0 + (a1 - a0) * i / n, B = a0 + (a1 - a0) * (i + 0.94) / n, p = at((A + B) / 2, r), g = c.ground(...p), y = (d: number): number => g + 3.1 + 0.5 * Math.cos(d / 5.4 * 1.3);
        for (let j = 0; j < 3; j++) { const d0 = -5.4 + j * 3.6, d1 = d0 + 3.6, q0 = at(A, r + d0), q1 = at(B, r + d0), q2 = at(B, r + d1), q3 = at(A, r + d1); k.quad([q3[0], y(d1), q3[1]], [q2[0], y(d1), q2[1]], [q1[0], y(d0), q1[1]], [q0[0], y(d0), q0[1]], row % 3 === 1 ? "#b9cdd2" : "#e9e3d2", { both: true }); }
        k.lod(1);
        for (const e of [0.12, 0.88]) { const s = at(A + (B - A) * e, r), h = c.ground(...s); k.box(s[0], h, s[1], 0.24, 3.4 + g - h, 0.24, STEEL); k.solid(s[0], s[1], 0.24, 0.24, h, g + 3.2); }
        k.lod(0);
      }
    }
    yield;
  }
  // palms on the lawns either side of the walk, lamps along the walk and in the car park's middle lane
  const lamps = c.life.lamps;
  for (const [a, rs] of [[24.6, [232, 256, 280]], [33.4, [232, 256, 280]]] as const) for (const r of rs) { const p = at(a, r); k.place(p[0], c.ground(...p), p[1], a * Math.PI / 180, () => streetLamp(k, lamps)); }
  for (let r = 330; r < 690; r += 44) { const p = at(29, r); k.place(p[0], c.ground(...p), p[1], 29 * Math.PI / 180, () => streetLamp(k, lamps)); k.solid(p[0], p[1], 0.4, 0.4, c.ground(...p), c.ground(...p) + 7); }
  for (const [a0, a1, r0, r1] of [[8, 20, 236, 282], [38, 50, 236, 282]] as const) for (let a = a0; a <= a1; a += 4) for (let r = r0; r <= r1; r += 15) { const p = at(a + (r % 2), r); k.place(p[0], c.ground(...p), p[1], a, () => palm(k, 9 + (a * r) % 3, a * 13 + r)); }
}

const palm = (k: Kit, h: number, seed: number): void => datePalm(k, h, Math.round(seed));

// ---- Terminal 4 ------------------------------------------------------------------------------------------

function* terminal4(k: Kit, c: SiteCtx): Steps {
  const r = own(c, T4) as [P2, P2, P2, P2], F = top(c, r) + 0.05, C = middle(r), LEN = dist(r[0], r[1]), DEEP = dist(r[1], r[2]), yaw = Math.atan2(r[1][0] - r[2][0], r[1][1] - r[2][1]);
  // (its frame: +z out over the forecourt, x along its fronts)
  const inner = offsetRing(r, -6), n: P2 = [Math.sin(yaw), Math.cos(yaw)];
  yield* curtain(k, inner, c, F + 14.5, { bay: 5, fin: "#d5d8d8" });
  ringSolids(k, inner, F - 1.5, F + 15, 14, 0.4);
  // the roof: three waves, the middle one highest, a glazed step between each and the next, dark ribs across them
  const Z = DEEP / 2, bands: [number, number, number, number][] = [[Z + 15, Z - 48, 14.5, 21], [Z - 46, -Z + 50, 20.4, 23.6], [-Z + 52, -Z - 7, 19.6, 14.6]];
  k.place(C[0], F, C[1], yaw, () => {
    for (const [z0, z1, y0, y1] of bands) {
      const X = LEN / 2 + 5, h = (q: number): number => y0 + (y1 - y0) * Math.sin(q * Math.PI / 2) + (y1 > 22 ? Math.sin(q * Math.PI) * 1.6 : 0);
      skin(k, 2, 10, (i, j) => [X - i * X, h(j / 10), z0 + (z1 - z0) * j / 10], "#e6e4dc", { gloss: 0.4 });
      skin(k, 2, 10, (i, j) => [X - i * X, h(j / 10) - 0.9, z0 + (z1 - z0) * j / 10], WHITE, { under: true, night: 0.15 });
      for (const s of [-1, 1]) for (let j = 0; j < 10; j++) { const a = z0 + (z1 - z0) * j / 10, b = z0 + (z1 - z0) * (j + 1) / 10; face(k, [s * X, h(j / 10) - 0.9, a], [s * X, h((j + 1) / 10) - 0.9, b], [s * X, h((j + 1) / 10), b], [s * X, h(j / 10), a], [s, 0, 0], STEEL); face(k, [s * (X - 5), 13, a], [s * (X - 5), 13, b], [s * (X - 5), h((j + 1) / 10) - 0.8, b], [s * (X - 5), h(j / 10) - 0.8, a], [s, 0, 0], GLASS, GLAZING); }
      for (const [z, y, s] of [[z0, h(0), z0 > z1 ? 1 : -1], [z1, h(1), z0 > z1 ? -1 : 1]] as const) face(k, [-X, y - 0.9, z], [X, y - 0.9, z], [X, y, z], [-X, y, z], [0, 0, s], STEEL);
      for (let x = -LEN / 2; x <= LEN / 2 + 1; x += LEN / 25) for (let j = 0; j < 5; j++) k.beam(x, h(j / 5) + 0.1, z0 + (z1 - z0) * j / 5, x, h((j + 1) / 5) + 0.1, z0 + (z1 - z0) * (j + 1) / 5, 0.7, "#6d7478", { tall: 0.35 });
    }
    // (the glass in the steps)
    for (const [z, a, b, s] of [[Z - 47, 13, 21, 1], [-Z + 51, 13, 23.5, -1]] as const) face(k, [-LEN / 2, a, z], [LEN / 2, a, z], [LEN / 2, b, z], [-LEN / 2, b, z], [0, 0, s], GLASS, GLAZING);
    // the canopy's columns over the kerb, a leaning pair at each
    for (let x = -LEN / 2 + 6; x < LEN / 2; x += LEN / 13) for (const s of [-1, 1]) { k.beam(x, 0, Z + 9, x + s * 3.4, 14, Z + 12.5, 0.45, WHITE); }
    for (let x = -LEN / 2 + 6; x < LEN / 2; x += LEN / 13) k.solid(x, Z + 9.2, 0.9, 0.9, -1, 8);
    k.sign(0, 9, Z - 5.2, 34, 5.4, { ar: "مبنى الركاب 4", en: "Terminal 4", style: "neon", bg: "#1d3f5c", fg: "#ffffff" }, { night: 1, thick: 0.3 });
    for (const x of [-96, -48, 0, 48, 96]) { k.box(x, 0, Z - 5, 8, 3.6, 2.6, FRAME); k.box(x, 0.1, Z - 3.66, 6.4, 3, 0.1, "#8fb4c4", { gloss: 0.9, night: 0.9 }); }
  });
  yield;
  // ---- the footbridge over the road to the car parks: a glazed tube, a stair tower at its far end ----
  const a: P2 = [C[0] + n[0] * (Z - 6), C[1] + n[1] * (Z - 6)], L = 196, b: P2 = [a[0] + n[0] * L, a[1] + n[1] * L], Y = F + 6.6;
  k.place(a[0], 0, a[1], yaw, () => {
    k.box(0, Y - 0.6, L / 2, 6, 0.6, L, CONC); k.box(0, Y + 3.6, L / 2, 6.6, 0.4, L, WHITE);
    for (const s of [-1, 1]) k.box(s * 2.9, Y, L / 2, 0.12, 3.6, L, GLASS, GLAZING);
    k.lod(1);
    for (let z = 4; z < L; z += 4) for (const s of [-1, 1]) k.box(s * 3, Y, z, 0.2, 3.6, 0.25, WHITE);
  });
  for (let z = 26; z < L - 6; z += 13) { const p: P2 = [a[0] + n[0] * z, a[1] + n[1] * z]; if (c.onRoad(p[0], p[1], 2)) continue; const g = c.ground(...p); k.box(p[0], g - 0.4, p[1], 1.6, Y - 0.6 - g + 0.4, 1, CONC, { yaw }); k.solid(p[0], p[1], 1.6, 1, g - 0.4, Y - 0.6, yaw); }
  const g = c.ground(...b);
  k.place(b[0], g, b[1], yaw, () => { k.box(0, -0.4, 0, 9, Y - g + 5.6, 9, SAND); k.box(0, 0.2, 4.55, 4, 3, 0.12, GLASS, GLAZING); k.box(0, Y - g + 5.2, 0, 10, 0.5, 10, WHITE); k.solid(0, 0, 9, 9, -0.4, Y - g + 5.6); });
  yield;
  // ---- its bridges: six fixed arms off the airside, two tunnels from the end of each ----
  const W = (...v: number[]): P2[] => own(c, Array.from({ length: v.length / 2 }, (_, i): P2 => [v[i * 2]!, v[i * 2 + 1]!]));
  for (const [arm, ends] of [
    [[-1405, 13530, -1400, 13542, -1413, 13617, -1438, 13629], [[-1440, 13653], [-1431, 13650]]], [[-1424, 13528, -1444, 13550, -1469, 13562], [[-1477.5, 13571], [-1463, 13583]]], [[-1449, 13477, -1498, 13503], [[-1522, 13510], [-1481, 13520]]],
    [[-1483, 13404, -1530, 13428], [[-1553, 13434], [-1514, 13446]]], [[-1517, 13331, -1565, 13355], [[-1594, 13368], [-1550, 13374]]], [[-1542, 13277, -1590, 13301], [[-1596, 13314]]],
  ] as [number[], number[][]][]) {
    const l = W(...arm), wallAt = ringNearest(inner, ...l[0]!).p;
    jetway(k, c, [wallAt, ...l], F + 5.2, { fixed: true, w: 3.8 });
    for (const e of ends) jetway(k, c, [l[l.length - 1]!, ...W(...e)], F + 5.2);
    yield;
  }
  waiting(k, c, q => q >= 41 && q <= 46);
}

// ---- the smaller ones --------------------------------------------------------------------------------------

function* terminal5(k: Kit, c: SiteCtx): Steps {
  const r = own(c, T5), F = top(c, r) + 0.05;
  yield* curtain(k, r, c, F + 13.5, { bay: 5 });
  ringBand(k, r, F + 13.2, F + 14.8, 0.6, WHITE);
  ringFill(k, r, F + 14, "#d8d3c5");
  ringSolids(k, r, F - 1.5, F + 14.5, 10, 0.4);
  // (the white roof of its hall between the two strips of plant)
  const a = own(c, px(1112, 278, 1168, 250, 1222, 372, 1168, 398));
  ringWalls(k, a, null, F + 14, F + 17, GLASS, GLAZING); plate(k, offsetRing(a, 1.5), () => F + 18.2, 1.2, WHITE);
  plant(k, r, F + 14, 7, 3);
  const p = mix(r[1]!, r[2]!, 0.5), yaw = Math.atan2(r[1]![1] - r[2]![1], -(r[1]![0] - r[2]![0])), q = Math.abs(yaw) < Math.PI / 2 ? yaw + Math.PI : yaw;
  title(k, p[0] + Math.sin(q) * 0.7, F + 9.4, p[1] + Math.cos(q) * 0.7, q, "مبنى الركاب 5", "Terminal 5", 20);
  yield;
  // the way through to Terminal 1, and its two bridges
  const l = own(c, [[-266, 14605], [-300, 14621], [-318, 14629]]);
  jetway(k, c, l, F + 5, { fixed: true, w: 7 });
  for (const b of [[[-290, 14620], [-288, 14629], [-275, 14635]], [[-262, 14606], [-259, 14614], [-240, 14611]]] as P2[][]) jetway(k, c, own(c, b), F + 4.8);
}

function* terminal3(k: Kit, c: SiteCtx): Steps {
  const r = own(c, T3), F = top(c, r) + 0.05;
  yield* curtain(k, r, c, F + 9, { bay: 4.5 });
  ringBand(k, r, F + 8.6, F + 10, 2.2, WHITE);
  ringFill(k, r, F + 9.5, "#dad5c8");
  ringSolids(k, r, F - 1.5, F + 9.8, 8, 0.3);
  plant(k, r, F + 9.5, 9, 11);
  const m = middle(r);
  // (over its hall, a drum of glass under a shallow dome)
  k.cyl(m[0], F + 9.5, m[1], 12, 2.6, GLASS, { ...GLAZING, seg: 24, caps: false }); k.ball(m[0], F + 12, m[1], 13, WHITE, { seg: 24, to: 0.5, squash: 0.32 });
  const a = r[0]!, b = r[1]!, p = mix(a, b, 0.5), q = Math.atan2(p[0] - m[0], p[1] - m[1]);
  title(k, p[0] + Math.sin(q) * 2.6, F + 10.2, p[1] + Math.cos(q) * 2.6, q, "مبنى الركاب 3", "Terminal 3", 18);
}

function* vip(k: Kit, c: SiteCtx): Steps {
  const r = own(c, VIP), F = top(c, r) + 0.3, [cx, cz, R] = VIP_ROUND, x = cx - c.site.x, z = cz - c.site.z;
  ringWalls(k, r, c.ground, F, F + 9, CREAM); ringBand(k, r, F + 8.4, F + 10, 1.2, WHITE); ringFill(k, r, F + 9.4, "#dad5c8"); ringSolids(k, r, F - 1.5, F + 9.8, 10, 0.3);
  // (an arcade of tall pointed windows all round)
  const s = ringArea(r) > 0 ? 1 : -1;
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!, b = r[(i + 1) % r.length]!, L = dist(a, b), n = Math.round(L / 6.5), nx = (b[1] - a[1]) / L * s, nz = -(b[0] - a[0]) / L * s, yaw = Math.atan2(nx, nz);
    for (let q = 0; q < n; q++) { const p = mix(a, b, (q + 0.5) / n); if (Math.hypot(p[0] - x, p[1] - z) < R + 2) continue; k.place(p[0], F, p[1], yaw, () => { k.box(0, 0.6, 0.06, 3.2, 5, 0.12, GLASS, GLAZING); k.tri([-1.6, 5.6, 0.13], [1.6, 5.6, 0.13], [0, 7.4, 0.13], GLASS, GLAZING); k.lod(1); for (const e of [-1.9, 1.9]) k.box(e, 0, 0.35, 0.5, 8.4, 0.7, WHITE); }); }
  }
  yield;
  k.cyl(x, F - 1.5, z, R, 11.5, GLASS, { ...GLAZING, seg: 32, caps: false });
  for (let q = 0; q < 24; q++) { const a = q / 24 * Math.PI * 2; k.box(x + Math.sin(a) * (R + 0.2), F - 1, z + Math.cos(a) * (R + 0.2), 0.7, 11, 0.9, WHITE, { yaw: a }); }
  k.cyl(x, F + 10, z, R + 2.4, 1.1, WHITE, { seg: 32 }); k.ball(x, F + 11, z, R + 0.5, "#d8c48a", { seg: 32, to: 0.5, squash: 0.42, gloss: 0.5 }); k.cyl(x, F + 16.8, z, 0.3, 3, "#d8c48a", { seg: 8, top: 0.05 });
  k.solid(x, z, R * 1.7, R * 1.7, F - 1.5, F + 11);
  const land = mix(r[2]!, r[3]!, 0.5), m = middle(r), yaw = Math.atan2(land[0] - m[0], land[1] - m[1]);
  for (const e of [-12, -6, 6, 12]) { const p: P2 = [land[0] + Math.sin(yaw) * 9 + Math.cos(yaw) * e, land[1] + Math.cos(yaw) * 9 - Math.sin(yaw) * e]; k.place(p[0], c.ground(...p), p[1], yaw, () => flagpole(k, 11)); }
}

/** the control tower: 70 m, a tapering concrete shaft opening into the cab, its glass leaning out */
function* controlTower(k: Kit, c: SiteCtx): Steps {
  const F = Math.max(c.ground(0, 0), c.ground(-20, 0), c.ground(20, 0)) + 0.1, base: P2[] = [[-22, -15], [-22, 15], [22, 15], [22, -15]];
  ringFill(k, [[-34, -26], [-34, 26], [34, 26], [34, -26]], F, CONC, { grain: "slab" }); ringWalls(k, [[-34, -26], [-34, 26], [34, 26], [34, -26]], c.ground, F, F, CONC);
  yield* curtain(k, base, c, F + 10, { bay: 4 });
  ringBand(k, base, F + 9.6, F + 11, 1, WHITE); ringFill(k, base, F + 10.4, "#d8d3c5"); ringSolids(k, base, F - 1.5, F + 10.8, 11, 0.2); plant(k, base, F + 10.4, 8, 5);
  yield;
  const shaft: [number, number][] = [[0, 6.2], [14, 5.2], [30, 4.5], [44, 4.6], [51, 6], [55, 8.6]];
  for (let i = 0; i + 1 < shaft.length; i++) { const [y0, r0] = shaft[i]!, [y1, r1] = shaft[i + 1]!; k.cyl(0, F + y0, 0, r0, y1 - y0, WHITE, { seg: 28, top: r1, caps: false, smooth: true }); }
  // (four slots of glass up it)
  for (let q = 0; q < 4; q++) { const a = q * Math.PI / 2; k.beam(Math.sin(a) * 5.6, F + 11, Math.cos(a) * 5.6, Math.sin(a) * 4.5, F + 45, Math.cos(a) * 4.5, 0.9, GLASS, GLAZING); }
  k.cyl(0, F + 55, 0, 9.2, 1.2, STEEL, { seg: 28 }); k.cyl(0, F + 56.2, 0, 7.4, 3.2, CREAM, { seg: 28 });
  k.cyl(0, F + 59.4, 0, 9.4, 0.5, WHITE, { seg: 28 }); k.cyl(0, F + 59.9, 0, 6.8, 4.2, "#6d98a8", { seg: 16, top: 8.4, caps: false, gloss: 0.9, night: 0.6 });
  k.cyl(0, F + 64.1, 0, 9, 1.1, WHITE, { seg: 28 }); k.cyl(0, F + 65.2, 0, 9, 0.18, LAMP, { seg: 28, crown: 0.8 });
  k.lod(1);
  for (let q = 0; q < 16; q++) { const a = (q + 0.5) / 16 * Math.PI * 2; k.beam(Math.sin(a) * 6.85, F + 59.9, Math.cos(a) * 6.85, Math.sin(a) * 8.45, F + 64.1, Math.cos(a) * 8.45, 0.14, DARK); }
  for (let q = 0; q < 28; q++) { const a = q / 28 * Math.PI * 2; k.box(Math.sin(a) * 9.1, F + 56.2, Math.cos(a) * 9.1, 0.06, 1.1, 0.06, STEEL, { yaw: a }); }
  k.cyl(3, F + 65.4, 1, 0.9, 1.6, WHITE, { seg: 10 }); k.cyl(-2.6, F + 65.4, -2, 0.08, 3.6, STEEL, { seg: 5 }); k.cyl(-1, F + 65.4, 3, 0.06, 3, STEEL, { seg: 5 });
  k.lod(0);
  k.cyl(0, F + 65.3, 0, 0.16, 5, "#c4231d", { seg: 6 }); k.beacon(0, F + 70.4, 0, 3);
  for (let q = 0; q < 3; q++) k.beacon(Math.sin(q * 2.1) * 9.3, F + 56.4, Math.cos(q * 2.1) * 9.3, 1.8);
  k.solid(0, 0, 9, 9, F, F + 55); k.solid(0, 0, 13, 13, F + 55, F + 66);
}

/** a hangar on four corners: ribbed steel walls, a low-pitched roof with its ridge of vents, and the wide doors on the side that has the apron before it */
function hangar(k: Kit, c: SiteCtx, ring: readonly P2[], others: readonly (readonly P2[])[], seed: number): void {
  const w = ring as [P2, P2, P2, P2], r = own(c, ring) as [P2, P2, P2, P2], m = middle(w), F = top(c, r) + 0.05;
  // (the side with the most open pavement before it)
  let best = -1, side = 0;
  for (let i = 0; i < 4; i++) {
    const p = mix(w[i]!, w[(i + 1) % 4]!, 0.5), L = dist(m, p), d: P2 = [(p[0] - m[0]) / L, (p[1] - m[1]) / L];
    let open = 0;
    for (let q = 6; q <= 60; q += 6) { const x = p[0] + d[0] * q, z = p[1] + d[1] * q; if (airfieldDist(x, z) < 0 && !others.some(o => inRing(x, z, o))) open++; }
    if (open > best) { best = open; side = i; }
  }
  const a = r[side]!, b = r[(side + 1) % 4]!, C = middle(r), p = mix(a, b, 0.5), W = dist(a, b), D = dist(C, p) * 2, yaw = Math.atan2(p[0] - C[0], p[1] - C[1]);
  const H = Math.max(9, Math.min(24, Math.sqrt(W * D) * 0.17)), rise = Math.min(5, W * 0.05), low = Math.min(...r.map(q => c.ground(...q))) - 0.8, tone = ["#dfdccf", "#d3d9da", "#e2d6bd"][seed % 3]!, band = ["#2f5f8f", "#7a8b92", "#3f7a5a"][seed % 3]!;
  k.place(C[0], 0, C[1], yaw, () => {
    k.box(0, low, 0, W, F + H - low, D, tone);
    k.roof(0, F + H, 0, W + 1.2, rise, D + 1.2, "#d6d3c7", { gable: tone });
    k.box(0, F + H - 2.2, 0, W + 0.12, 1.5, D + 0.12, band);
    // the doors: leaves on rails, their windows, the tail's slot over the middle
    const dw = W * 0.86, dh = H - 3.4, n = Math.max(4, Math.round(dw / 9)), z = D / 2;
    k.box(0, F, z + 0.25, dw + 1, dh + 0.7, 0.4, DARK);
    for (let q = 0; q < n; q++) { const x = -dw / 2 + (q + 0.5) * dw / n; k.box(x, F + 0.1, z + (q % 2 ? 0.5 : 0.65), dw / n - 0.25, dh, 0.25, q % 2 ? "#c9ced0" : "#d5d9da"); k.box(x, F + dh * 0.62, z + 0.8, dw / n - 1.6, 1.3, 0.06, GLASS, GLAZING); }
    k.box(0, F + dh + 0.7, z + 0.6, dw + 2, 0.5, 0.8, STEEL);
    for (const x of [-W * 0.3, 0, W * 0.3]) k.box(x, F + H - 1.2, z + 0.9, 1.4, 0.4, 0.5, LAMP, { night: 1 });
    k.lod(1);
    for (const s of [-1, 1]) for (let q = -D / 2 + 3; q < D / 2; q += 6) k.box(s * (W / 2 + 0.12), F, q, 0.24, H, 0.35, "#b9bdbb");
    for (let q = -W / 2 + 3; q < W / 2; q += 6) k.box(q, F, -D / 2 - 0.12, 0.35, H, 0.24, "#b9bdbb");
    for (let q = -D / 2 + 5; q < D / 2 - 3; q += 7) k.box(0, F + H + rise - 0.3, q, 2.2, 1.1, 2.6, "#aeb4b5");
    k.lod(0);
    // the offices and stores built on at the back
    k.box(0, low, -D / 2 - 3.5, W * 0.8, F + 5.6 - low, 7, SAND); k.box(0, F + 5.6, -D / 2 - 3.5, W * 0.8 + 0.6, 0.4, 7.6, WHITE);
    for (let q = -W * 0.36; q < W * 0.37; q += 5) for (const y of [1.2, 3.8]) k.box(q, F + y, -D / 2 - 7.05, 2.4, 1.2, 0.1, GLASS, GLAZING);
    k.solid(0, 0, W, D, low, F + H + rise * 0.5); k.solid(0, -D / 2 - 3.5, W * 0.8, 7, low, F + 5.8);
  });
}
function hangarsOf(four: P2[][], step: P2[][]) {
  return function* (k: Kit, c: SiteCtx): Steps {
    const all = [...four, ...step];
    for (const [i, r] of four.entries()) { hangar(k, c, r, all.filter(q => q !== r), i + four.length); yield; }
    for (const s of step) {
      const r = own(c, s), F = top(c, r) + 0.05;
      ringWalls(k, r, c.ground, F, F + 8.5, "#d9d5c6"); ringBand(k, r, F + 7, F + 9, 0.3, "#7a8b92"); ringFill(k, r, F + 8.5, "#cfcabb"); ringSolids(k, r, F - 1, F + 8.6, 4, 0.2);
      const sg = ringArea(r) > 0 ? 1 : -1;
      for (let i = 0; i < r.length; i++) { const a = r[i]!, b = r[(i + 1) % r.length]!, L = dist(a, b); if (L < 12) continue; const p = mix(a, b, 0.5), yaw = Math.atan2((b[1] - a[1]) * sg, -(b[0] - a[0]) * sg); k.place(p[0], F, p[1], yaw, () => { for (let q = 0; q < 3; q++) k.box((q - 1) * L * 0.29, 0, 0.12, L * 0.28, 6, 0.24, q % 2 ? "#c2c8ca" : "#ced3d4"); }); }
      yield;
    }
  };
}

export const AIRPORT_BUILDERS: Record<string, (k: Kit, c: SiteCtx) => Steps> = {
  airport: terminal1, airport2: terminal2, airport3: terminal3, airport4: terminal4, airport5: terminal5, airportvip: vip, airporttower: controlTower,
  hangarsnorth: hangarsOf(HANGARS_NORTH, []), hangarseast: hangarsOf(HANGARS_EAST, HANGARS_STEP),
};

/**
 * Kuwait International Airport's buildings, built in the world's own metres (each site stands square to
 * the compass; its frame's 0 is the ground at its origin), over OpenStreetMap's outlines (sitesAirport.ts)
 * and after the satellite picture and what their architects say of them:
 *
 * - Terminal 1 (1979): from the air, an aeroplane: the landside hall under its five crescent shells, two white
 *   wings leaning up from the middle and folded down at their edges, the arms, the old tower on its waist, and the
 *   long pier with its raised tail; bands of pale marble round its floors; the covered car park under its tents before it.
 * - Terminal 2 (Foster + Partners; opening): three wings of 1.2 km fronts under one shell, ribbed bay by
 *   bay, 25 m high in its middle, a trail of diamond skylights down each wing to a star at the centre.
 * - Terminal 4 (2018): three long roofs in steps, the first a great dark brow leaning out over the kerb between end walls of
 *   grey panels with a pattern punched in them; a footbridge of the same panels to a gateway at its car parks.
 * - Terminal 5 (2018): a box of grey stone, tall tapering panels in three tones round its upper floors, a taller block at the
 *   corner; a glass bridge to its own car park.
 * - Terminal 3, the state's pavilion, the 70 m control tower, the hangars.
 *
 * No aeroplanes, and of the jet bridges only the gangways: what reaches out to the planes is airfield/Apron.ts's.
 */
import * as THREE from "three";
import type { Kit } from "../kit/Kit";
import { inRing, offsetRing, ringArea, ringBand, ringFill, ringNearest, ringSolids, ringWalls, vault, type P2 } from "../kit/lib/malls";
import { datePalm, flagpole, streetLamp } from "../kit/lib/props";
import { frontGlass, SHUT } from "./airport/glass";
import { AIRFIELD } from "./airfield/data";
import { ARMS4, bridges } from "./airfield/bridges";
import { airfieldDist } from "./airfield/near";
import type { SiteCtx } from "./siteBuilders";
import { HANGARS_EAST, HANGARS_NORTH, HANGARS_STEP, T1, T1_PARK, T2, T2_MID, T3, T4, T5, T5_PARK, VIP, VIP_ROUND } from "./sitesAirport";

type V3 = [number, number, number];
type Steps = Generator<void, void, unknown>;
type Shape = { night?: number; gloss?: number; both?: boolean; crown?: number; grain?: "slab" };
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

/** paving over the ground from corner to corner of a frame (`at`), `up` over what `y` says there is, walked on as it's drawn: its squares left out where a road runs, a kerb's face round it */
function paved(k: Kit, c: SiteCtx, at: (u: number, v: number) => P2, [u0, u1]: readonly [number, number], [v0, v1]: readonly [number, number], y: (u: number, v: number) => number, col: string, cell = 4): void {
  const nu = Math.max(1, Math.round((u1 - u0) / cell)), nv = Math.max(1, Math.round((v1 - v0) / cell)), P = (i: number, j: number): V3 => { const u = u0 + (u1 - u0) * i / nu, v = v0 + (v1 - v0) * j / nv, p = at(u, v); return [p[0], y(u, v), p[1]]; }, W = new THREE.Vector3();
  const has = Array.from({ length: nu * nv }, (_, n) => { const p = at(u0 + (u1 - u0) * (n % nu + 0.5) / nu, v0 + (v1 - v0) * (Math.floor(n / nu) + 0.5) / nv); return !c.onRoad(p[0], p[1], Math.max((u1 - u0) / nu, (v1 - v0) / nv) * 0.6); }), is = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < nu && j < nv && has[j * nu + i]!;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    if (!is(i, j)) continue;
    const a = P(i, j), b = P(i + 1, j), d = P(i + 1, j + 1), e = P(i, j + 1);
    face(k, a, b, d, e, [0, 1, 0], col, { grain: "slab" });
    // (its faces up, for whoever walks on it)
    const up = (b[2] - a[2]) * (e[0] - a[0]) - (b[0] - a[0]) * (e[2] - a[2]) > 0, q = up ? [a, b, d, a, d, e] : [a, d, b, a, e, d]; if (c.floor) for (const p of q) { k.toWorld(...p, W); c.floor.push(W.x, W.y, W.z); }
    const m: V3 = [(a[0] + d[0]) / 2, 0, (a[2] + d[2]) / 2];
    for (const [s, t, on] of [[a, b, is(i, j - 1)], [b, d, is(i + 1, j)], [d, e, is(i, j + 1)], [e, a, is(i - 1, j)]] as const) if (!on) {
      const x = (s[0] + t[0]) / 2 - m[0], z = (s[2] + t[2]) / 2 - m[2], l = Math.hypot(x, z) || 1, dx = x / l * 0.5, dz = z / l * 0.5;
      face(k, [s[0], s[1] - 0.6, s[2]], [t[0], t[1] - 0.6, t[2]], t, s, [x, 0, z], CONC);
      // (a foot comes up over the kerb, not in under the paving: a short slope before it, felt and not seen)
      const p: V3 = [s[0] + dx, s[1] - 0.35, s[2] + dz], q: V3 = [t[0] + dx, t[1] - 0.35, t[2] + dz], up = (t[2] - s[2]) * (p[0] - s[0]) - (t[0] - s[0]) * (p[2] - s[2]) > 0;
      if (c.floor) for (const w of up ? [s, t, q, s, q, p] : [s, q, t, s, p, q]) { k.toWorld(...w, W); c.floor.push(W.x, W.y, W.z); }
    }
  }
}

/** glass between fins, a floor's line every `floor` m, on a low plinth: round an outline from the ground to y */
function* curtain(k: Kit, ring: readonly P2[], c: SiteCtx, y1: number, o: { y0?: number; bay?: number; floor?: number; glass?: string; fin?: string; plinth?: string; solid?: (x: number, z: number) => boolean } = {}): Steps {
  const g = o.y0 === undefined ? c.ground : null, F = o.y0 ?? top(c, ring), bay = o.bay ?? 6, floor = o.floor ?? 4.6;
  ringWalls(k, ring, g, F, y1, o.glass ?? GLASS, GLAZING, 20);
  if (g) { const low = offsetRing(ring, 0.15); ringWalls(k, low, g, F, F + 0.7, o.plinth ?? STONE); ringFill(k, low, F + 0.7, o.plinth ?? STONE); }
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
 * A jet bridge's fixed gangway along a line from the building's wall, on its piers, to the drum its tunnels turn on; `y`: its floor's
 * height. (The tunnels themselves reach out to whatever plane's there: airfield/Apron.ts.)
 */
function jetway(k: Kit, c: SiteCtx, line: readonly P2[], y: number, o: { w?: number } = {}): void {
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
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!, b = line[i + 1]!, L = dist(a, b), yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
    tube(a, b, y, y, W, H, WHITE, true);
    for (let s = 1, q = Math.max(1, Math.round(L / 18)); s <= q; s++) pier(mix(a, b, s === q ? 1 - Math.min(0.4, 1.2 / L) : s / q), yaw, y);
    k.cyl(b[0], y - 0.35, b[1], W * 0.72, H + 0.45, WHITE, { seg: 12 });
  }
}

/**
 * Panels with a pattern punched in them (Terminal 4's, after the diamonds of Kuwaiti weaving): diamonds in rows on a wall from
 * u0 to u1 along and v0 up to `top`, squares and triangles of small holes in some. `at` puts a point of the wall into the frame.
 */
function mosaic(k: Kit, u0: number, u1: number, v0: number, top: (u: number) => number, size: number, seed: number, at: (u: number, v: number) => V3, out: V3, col = "#a4a8a8", edge: (v: number) => number = () => u1): void {
  const h = size / 2; let n = seed;
  // (the joints between the panels, crossing at every other diamond)
  for (const d of [1, -1]) for (let u = u0 - 40; u < u1 + 40; u += size * 2) {
    let a: P2 | null = null, b: P2 | null = null;
    for (let v = v0; v < 40; v += 0.5) { const q = u + d * (v - v0); if (q > u0 + 0.05 && q < edge(v) - 0.05 && v < top(q) - 0.2) { a ??= [q, v]; b = [q, v]; } else if (a) break; }
    if (a && b && b[1] - a[1] > 1) { const w = 0.035; face(k, at(a[0] - w, a[1]), at(a[0] + w, a[1]), at(b[0] + w, b[1]), at(b[0] - w, b[1]), out, "#8f9392"); }
  }
  for (let j = 0, v = v0 + h; v < 40; j++, v += h) for (let u = u0 + h + (j % 2) * h; u <= edge(v - h) - h; u += size) {
    n = (n * 1103515245 + 12345) & 0x7fffffff; const pick = (n >> 8) % 7;
    if (v + h > Math.min(top(u - h), top(u), top(u + h)) - 0.4 || pick > 5) continue;
    const q = h * 0.86, t = h * 0.46;
    if (pick < 2 || pick === 5) face(k, at(u - t, v - t), at(u + t, v - t), at(u + t, v + t), at(u - t, v + t), out, col);
    else { const s = pick === 2 ? 1 : -1, a = at(u - q, v), b = at(u + q, v), c = at(u, v + q * s), m = at((u - q + u) / 2, v + q * s / 2); face(k, a, b, c, m, out, pick === 4 ? "#b4b7b6" : col); }
  }
}

/** tall panels round a box's upper floors, each wider or narrower at its foot than at its head, in three tones, their heads not quite level (Terminal 5's) */
function* panels(k: Kit, a: P2, b: P2, n: P2, y0: number, y1: number, seed: number): Steps {
  const L = dist(a, b), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, N = Math.max(2, Math.round(L / 3.6)), D = 0.75, out: V3 = [n[0], 0, n[1]];
  const at = (u: number, y: number, d = D): V3 => [a[0] + dx * u + n[0] * d, y, a[1] + dz * u + n[1] * d], TONE = ["#d3d2ca", "#8d9092", "#56627c", "#d3d2ca", "#6f7a8e", "#a3a5a3"];
  let s = seed; const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647;
  const foot = Array.from({ length: N + 1 }, (_, i) => i && i < N ? L * i / N + (i % 2 ? 0.75 : -0.75) : L * i / N), head = Array.from({ length: N + 1 }, (_, i) => i && i < N ? L * i / N - (i % 2 ? 0.75 : -0.75) : L * i / N);
  let tone = Math.floor(rnd() * 6);
  for (let i = 0; i < N; i++) {
    tone = (tone + 1 + Math.floor(rnd() * 3)) % 6; const y = y1 + rnd() * 0.9, col = TONE[tone]!;
    face(k, at(foot[i]!, y0), at(foot[i + 1]!, y0), at(head[i + 1]!, y), at(head[i]!, y), out, col, { gloss: 0.2 });
    face(k, at(head[i]!, y), at(head[i + 1]!, y), at(head[i + 1]!, y, 0.1), at(head[i]!, y, 0.1), [0, 1, 0], "#c4c6c4");
    face(k, at(head[i]!, y, 0.1), at(head[i + 1]!, y, 0.1), at(head[i + 1]!, y1 - 0.4, 0.1), at(head[i]!, y1 - 0.4, 0.1), [-n[0], 0, -n[1]], "#8d9092");
    // (the joints of its sheets, and the frame at its side)
    k.lod(1);
    for (let q = 1; q < 6; q++) { const t = q / 6, w = (u: number, v: number): number => u + (v - u) * t, Y = y0 + (y - y0) * t; k.beam(...at(w(foot[i]!, head[i]!) + 0.1, Y, D + 0.02), ...at(w(foot[i + 1]!, head[i + 1]!) - 0.1, Y, D + 0.02), 0.05, "#74787a"); }
    k.lod(0);
  }
  face(k, at(0, y0), at(L, y0), at(L, y0, 0), at(0, y0, 0), [0, -1, 0], "#6d7072", { night: 0.25 });
  for (const [u, o] of [[0, -1], [L, 1]] as const) face(k, at(u, y0), at(u, y1), at(u, y1, 0), at(u, y0, 0), [dx * o, 0, dz * o], "#8d9092");
  yield;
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
  // (long bands of pale marble between the ribbons of glass, thin ribs set close across them)
  yield* curtain(k, all, c, F + 10.5, { bay: 3, fin: "#e4ddcc" });
  for (const [a, b, d] of [[0.7, 1.7, 0.3], [4.3, 6.1, 0.65], [9.1, 10.3, 0.5]] as const) ringBand(k, all, F + a, F + b, d, "#e9e1cf");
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
  // (each a shell cut like a crescent: an arch at its front, drawn back to a point at either side, the glass standing in the arch)
  const alongA = (q: number, u: number): P2 => [A[0] + dx * q - dz * u, A[1] + dz * q + dx * u];
  for (let j = 0; j < 5; j++) {
    const s0 = ax * j / 5, deep = ax / 5 + 7, w = 36 - j * 3.6, y0 = F + 18.7, H = 9.6 - j * 1.15, U = 16, arch = (u: number): number => 1 - (u / w) ** 2;
    const P = (i: number, v: number): V3 => { const u = w * (2 * i / U - 1), t = v / 4, a = arch(u), p = alongA(s0 + t * deep * (0.12 + 0.88 * a), u); return [p[0], y0 + 0.5 + H * a * (1 - 0.42 * t * t), p[1]]; };
    skin(k, U, 4, P, WHITE, { gloss: 0.3, night: 0.1 }); skin(k, U, 4, (i, v) => { const q = P(i, v); return [q[0], q[1] - 0.5, q[2]]; }, "#dedbd0", { under: true, night: 0.25 });
    for (let i = 0; i < U; i++) {
      const a = P(i, 0), b = P(i + 1, 0), e = P(i, 4), f = P(i + 1, 4), low = (q: V3, d: number): V3 => [q[0], q[1] - d, q[2]];
      face(k, low(a, 0.5), low(b, 0.5), b, a, [-dx, 0, -dz], "#d9dcda"); face(k, low(e, 0.5), low(f, 0.5), f, e, [dx, 0, dz], "#d9dcda");
      face(k, [a[0] + dx, y0, a[2] + dz], [b[0] + dx, y0, b[2] + dz], [b[0] + dx, b[1] - 0.4, b[2] + dz], [a[0] + dx, a[1] - 0.4, a[2] + dz], [-dx, 0, -dz], GLASS, GLAZING);
    }
    yield;
  }
  // ---- the two wings: white planes leaning up and out from the line between them ----
  const mid = o(782, 556, 836, 726) as [P2, P2], m0 = mid[0], ml = dist(mid[0], mid[1]), nx = -(mid[1][1] - m0[1]) / ml, nz = (mid[1][0] - m0[0]) / ml;
  const wing = (x: number, z: number): number => F + 14.2 + Math.abs((x - m0[0]) * nx + (z - m0[1]) * nz) * 0.115;
  for (const r of [o(622, 520, 690, 522, 782, 556, 836, 726, 805, 743, 665, 662), o(782, 556, 830, 500, 862, 408, 941, 560, 931, 690, 836, 726)]) {
    plate(k, r, wing, 1.3, WHITE);
    // (their outer edges folded down over the glass)
    const from = offsetRing(r, 0), down = offsetRing(r, 3.4), sg = ringArea(r) > 0 ? 1 : -1;
    for (let i = 0; i < r.length; i++) {
      const j = (i + 1) % r.length, a = from[i]!, b = from[j]!, m: P2 = mix(a, b, 0.5), off = Math.abs((m[0] - m0[0]) * nx + (m[1] - m0[1]) * nz);
      if (off < 30 || dist(a, b) < 20) continue;
      const A2 = down[i]!, B2 = down[j]!, ha = wing(...a), hb = wing(...b), o: V3 = [(b[1] - a[1]) * sg, 24, -(b[0] - a[0]) * sg];
      face(k, [a[0], ha, a[1]], [b[0], hb, b[1]], [B2[0], hb - 4.4, B2[1]], [A2[0], ha - 4.4, A2[1]], o, "#eceae3", { gloss: 0.25 }); face(k, [a[0], ha - 0.6, a[1]], [b[0], hb - 0.6, b[1]], [B2[0], hb - 4.9, B2[1]], [A2[0], ha - 4.9, A2[1]], [-o[0], -o[1], -o[2]], CREAM);
      face(k, [A2[0], ha - 4.9, A2[1]], [B2[0], hb - 4.9, B2[1]], [B2[0], hb - 4.4, B2[1]], [A2[0], ha - 4.4, A2[1]], [o[0], 0, o[2]], WHITE);
    }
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
    [o(805, 743, 931, 690, 950, 780, 974, 850, 958, 868, 906, 868), 13.4], [o(906, 868, 975, 850, 1012, 925, 1060, 1022, 1030, 1130, 967, 1000), 12.9],
  ] as [P2[], number][]) plate(k, r, lift(h), 1.4, WHITE);
  // (and its tail, the last lounge, rising from the deck with glass under its brow)
  const t0 = o(1045, 1076)[0]!, t1 = o(1112, 1225)[0]!, tl = dist(t0, t1), tail = (x: number, z: number): number => F + 13 + Math.max(0, Math.min(1, ((x - t0[0]) * (t1[0] - t0[0]) + (z - t0[1]) * (t1[1] - t0[1])) / tl / tl)) * 5.2;
  const last = o(1060, 1022, 1128, 1160, 1134, 1210, 1090, 1240, 1066, 1230, 1030, 1130); plate(k, last, tail, 1.3, WHITE);
  const brow = offsetRing(last, -2.5), bs = ringArea(brow) > 0 ? 1 : -1;
  for (let i = 0; i < brow.length; i++) { const a = brow[i]!, b = brow[(i + 1) % brow.length]!; face(k, [a[0], F + 10.8, a[1]], [b[0], F + 10.8, b[1]], [b[0], tail(...b) - 1.2, b[1]], [a[0], tail(...a) - 1.2, a[1]], [(b[1] - a[1]) * bs, 0, -(b[0] - a[0]) * bs], GLASS, GLAZING); }
  // (along the pier's middle, the long skylight; at its tail, the slot over the lounge)
  const s1 = o(935, 880, 1005, 1050), s2 = o(1066, 1112, 1108, 1205);
  vault(k, s1[0]!, s1[1]!, 9, F + 12.9, 2.4, { rib: 6, col: "#a9c0c8", glow: 0.5, gloss: 0.8, seg: 6 });
  { const [a, b] = s2 as [P2, P2], ux = (b[0] - a[0]) / dist(a, b), uz = (b[1] - a[1]) / dist(a, b), at = (p: P2, u: number, d: number): V3 => { const x = p[0] - uz * u, z = p[1] + ux * u; return [x, tail(x, z) + d, z]; };
    face(k, at(a, 0, 0.12), at(b, -4.2, 0.12), at(b, 4.2, 0.12), at(a, 0.6, 0.12), [0, 1, 0], GLASS, { gloss: 0.85, night: 0.7 }); }
  // ---- on its waist the old tower: a white shaft, the glazed cab, the radar's ball ----
  const tw = o(853, 742)[0]!, ty = Math.atan2(dx, dz);
  k.place(tw[0], F, tw[1], ty, () => {
    k.box(0, 10.8, 0, 9.5, 14.6, 9.5, WHITE); k.box(0, 25.4, 0, 12.4, 0.7, 12.4, "#e4ddcc"); k.box(0, 26.1, 0, 10.2, 3, 10.2, GLASS, { gloss: 0.9, night: 0.7 }); k.box(0, 29.1, 0, 12, 0.6, 12, WHITE);
    k.cyl(0, 29.7, 0, 2.2, 1, "#c9cdce", { seg: 12 }); k.ball(0, 32.6, 0, 2.7, "#f4f3ee", { seg: 12 });
    k.lod(1); for (let q = 0; q < 4; q++) for (const a of [0, 1, 2, 3]) k.place(0, 0, 0, a * Math.PI / 2, () => k.box(0, 12.6 + q * 3.1, 4.72, 5.6, 1, 0.1, GLASS, GLAZING));
    for (const x of [-4.9, 0, 4.9]) for (const z of [-4.9, 4.9]) k.box(x, 26.1, z, 0.25, 3, 0.25, WHITE);
    k.lod(0);
  });
  yield;
  // ---- the canopy before the hall's doors, a white slab on tall columns ----
  const can = o(578, 279, 717, 214, 738, 252, 597, 317);
  plate(k, can, lift(15.5), 1.6, WHITE);
  for (let q = 0; q <= 6; q++) for (const [a, b] of [[can[0]!, can[1]!], [can[3]!, can[2]!]] as const) { const p = mix(a, b, 0.04 + q / 6 * 0.92), g = c.ground(p[0], p[1]); k.cyl(p[0], g - 0.4, p[1], 0.55, F + 14.2 - g + 0.4, WHITE, { seg: 10 }); k.solid(p[0], p[1], 1, 1, g, F + 14); if (q % 2 === 0) k.lampLight(c.life.lamps, p[0], F + 7.5, p[1]); }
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
  for (const b of bridges()) if (b.ring === T1) { jetway(k, c, own(c, b.line), F + b.floor); yield; }
  // ---- before the doors: flags, lamps ----
  k.lod(1);
  for (let q = 0; q < 5; q++) { const p = mix(can[0]!, can[1]!, 0.1 + q * 0.2), n: P2 = [Math.sin(hy) * 5, Math.cos(hy) * 5], g = c.ground(p[0] + n[0], p[1] + n[1]); if (!c.onRoad(p[0] + n[0], p[1] + n[1], 1)) k.place(p[0] + n[0], g, p[1] + n[1], hy, () => flagpole(k, 12)); }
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
      if (si === 1) { if (door) { strip(0, 0.5 - g0, lo, flatTop, GLASS, GLAZING); strip(0.5 + g0, 1, lo, flatTop, GLASS, GLAZING); strip(0.5 - g0, 0.5 + g0, over, flatTop, GLASS, GLAZING); strip(0.5 - g0, 0.5 + g0, lo + 1.2, () => over, SHUT, GLAZING); } else strip(0, 1, lo, flatTop, GLASS, GLAZING); }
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
    const from = ringNearest(wall, nose[0] + l[0] * 17 + f[0] * 14, nose[1] + l[1] * 17 + f[1] * 14), w = from.p, piv = bridges().find(b => b.stand === s.name)!.pivot, q: P2 = [piv[0] - c.site.x, piv[1] - c.site.z];
    const yaw = Math.atan2(q[0] - w[0], q[1] - w[1]), L = dist(w, q);
    if (L > 60) continue;
    k.place(w[0], F + 4.4, w[1], yaw, () => { k.cyl(0, 2.1, -1, 2.9, L + 1.5, WHITE, { axis: "z", seg: 14, smooth: true }); k.box(0, 1.6, L / 2, 5.86, 1.1, L - 1, GLASS, GLAZING); });
    for (const t of [0.45, 0.93]) { const p = mix(w, q, t), g = c.ground(p[0], p[1]); k.box(p[0], g - 0.3, p[1], 1.4, F + 4.2 - g + 0.3, 1.4, CREAM, { yaw }); k.solid(p[0], p[1], 1.4, 1.4, g, F + 4); }
    k.cyl(q[0], F + 4.85, q[1], 2.3, 3.55, WHITE, { seg: 12 });
    if (n % 5 === 4) yield;
  }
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

/** its frame, inside and out: the middle of its ring, how far its fronts are turned, how high its ground floor lies (just over the highest ground at its corners) */
export const T4_FRAME = ((): { mid: P2; turn: number; floor: number } => { const r = T4 as [P2, P2, P2, P2]; return { mid: middle(r), turn: Math.atan2(r[1][0] - r[2][0], r[1][1] - r[2][1]), floor: 32.18 }; })();
/** how high its paving meets the kerb, by where along it (the ground there falls evenly, and 0.13 of paving) */
/** its gates with a plane at them: where along the apron's glass their door is (which side its desk stands) */
export const T4_GATES = [{ n: 41, u: 139.4, s: -1 }, { n: 42, u: 82.5, s: 1 }, { n: 43, u: 1.9, s: 1 }, { n: 44, u: -78.6, s: 1 }] as const;
/** its doorways along the kerb: where along it, how wide and high (airport/plan4.ts hangs doors in them) */
export const T4_DOORS = { at: [-108, -72, -36, 0, 36, 72, 108], w: 7, h: 3.3 } as const;
export const T4_KERB = (u: number): number => 31.87 - 0.00143 * u;

function* terminal4(k: Kit, c: SiteCtx): Steps {
  const r = own(c, T4) as [P2, P2, P2, P2], F0 = top(c, r) + 0.05, F = Math.abs(F0 - T4_FRAME.floor) < 1.5 ? T4_FRAME.floor : F0 /* (on its real ground: just as its inside is laid out) */, C = middle(r), LEN = dist(r[0], r[1]), DEEP = dist(r[1], r[2]), yaw = Math.atan2(r[1][0] - r[2][0], r[1][1] - r[2][1]);
  // (its frame: +z out over the forecourt, x along its fronts)
  const Z = DEEP / 2, X = LEN / 2, DARKER = "#34393c", PANEL = "#c9cbc9", TEAL = "#1f3a4a";
  const n: P2 = [Math.sin(yaw), Math.cos(yaw)], at = (x: number, z: number): P2 => [C[0] + x * Math.cos(yaw) + z * n[0], C[1] - x * Math.sin(yaw) + z * n[1]];
  const inner = offsetRing(r, -6), GU = X - 6, GV = Z - 6, D = T4_DOORS, low = Math.min(...r.map(p => c.ground(p[0], p[1]))) - F - 1;
  // the glass: over the kerb down to the paving, a doorway left open at each of its seven porches; over the apron from the upper floor up,
  // since there's nothing to see in under it (you see through both when the halls are there: airport/glass.ts)
  k.place(C[0], F, C[1], yaw, () => {
    const pane = (a: number, b: number, z: number, y0: number, y1: number, col = TEAL): void => face(k, [a, y0, z], [b, y0, z], [b, y1, z], [a, y1, z], [0, 0, Math.sign(z)], col, GLAZING), n = Math.round(2 * GU / 13), hole = D.w / 2;
    k.skin(frontGlass());
    let from = -GU; for (const u of [...D.at, GU + hole]) { const m = Math.max(1, Math.round((u - hole - from) / 13)); for (let i = 0; i < m; i++) pane(from + (u - hole - from) * i / m, from + (u - hole - from) * (i + 1) / m, GV, 0, 11.2); if (u < GU) { pane(u - hole, u + hole, GV, D.h, 11.2); pane(u - hole, u + hole, GV - 0.4, 0, D.h, SHUT); } from = u + hole; }
    for (let i = 0; i < n; i++) pane(-GU + 2 * GU * i / n, -GU + 2 * GU * (i + 1) / n, -GV, 4.6, 12.6);
    k.skin(null);
    pane(-GU, GU, -GV, 0, 4.6); for (const s of [-1, 1]) { k.box(0, low, s * (GV - 0.1), 2 * GU, -low, 0.5, "#5b6164"); face(k, [s * GU, low, -GV], [s * GU, low, GV], [s * GU, 12, GV], [s * GU, 12, -GV], [s, 0, 0], "#5b6164"); }
    k.box(0, 4.3, -GV - 0.1, 2 * GU, 0.9, 0.5, DARKER);
    k.lod(1); k.box(0, 5.25, GV + 0.1, 2 * GU, 0.5, 0.3, FRAME); k.box(0, 9, -GV - 0.1, 2 * GU, 0.35, 0.3, FRAME);
    for (let u = -GU + 1.6; u < GU; u += 4) { const y = D.at.some(q => Math.abs(q - u) < 5) ? 4.4 : 0; k.box(u, y, GV + 0.2, 0.16, 11.2 - y, 0.5, DARKER); k.box(u, 0.5, -GV - 0.2, 0.16, 12, 0.5, DARKER); } k.lod(0);
    // (what stops you: the glass, a doorway open in it)
    let e = -GU; for (const u of [...D.at, GU + hole]) { k.solid((e + u - hole) / 2, GV, u - hole - e, 0.3, -1.5, 15); if (u < GU) k.solid(u, GV, D.w, 0.3, D.h, 15); e = u + hole; }
    k.solid(0, -GV, 2 * GU, 0.3, -1.5, 15); for (const s of [-1, 1]) k.solid(s * (GU + 2.8), 0, 5.6, 2 * GV, -1.5, 15);
  });
  yield;
  // Three long roofs, one behind the other, a step of glass between each and the next. The one over the forecourt is a great brow:
  // its edge stands 21 m up and 19 m out before the glass, dark ribbed boards run down from there to the glass's head, and the end walls,
  // of punched panels, lean out with it. (z, height: from the front edge back.)
  const BANDS: { z0: number; z1: number; h: (z: number) => number }[] = [
    { z0: Z + 13, z1: Z - 48, h: z => 16.6 + 4.6 * ((z - Z + 48) / 61) }, { z0: Z - 46, z1: 50 - Z, h: z => 19 + 3 * Math.sin(Math.PI * Math.min(1, Math.max(0, (Z - 46 - z) / (2 * Z - 96)))) }, { z0: 52 - Z, z1: -Z - 7, h: z => 14.8 + 4.4 * ((z + Z + 7) / 59) },
  ];
  k.place(C[0], F, C[1], yaw, () => {
    BANDS.forEach(({ z0, z1, h }, q) => {
      const M = 12, zs = (j: number): number => z0 + (z1 - z0) * j / M;
      skin(k, 2, M, (i, j) => [X - i * X, h(zs(j)), zs(j)], "#d6d6d0", { gloss: 0.4 });
      for (const [z, d] of [[z0, 1], [z1, -1]] as const) face(k, [-X, h(z) - 0.8, z], [X, h(z) - 0.8, z], [X, h(z), z], [-X, h(z), z], [0, 0, d], q ? STEEL : DARKER);
      for (let i = 0; i <= 24; i++) { const x = -X + LEN * i / 24; for (let j = 0; j < 4; j++) { const a = z0 + (z1 - z0) * j / 4, b = z0 + (z1 - z0) * (j + 1) / 4; k.beam(x, h(a) + 0.06, a, x, h(b) + 0.06, b, 0.5, "#7b8286", { tall: 0.25 }); } }
      // (its underside where it hangs over)
      if (q !== 0) skin(k, 2, 4, (i, j) => { const z = q === 2 ? -Z - 7 + 14 * j / 4 : z0 + (z1 - z0) * j / 4; return [X - i * X, h(z) - 0.8, z]; }, WHITE, { under: true, night: 0.2 });
    });
    // the brow's underside
    const front = BANDS[0]!, eave = front.h(Z + 13) - 0.8;
    face(k, [0.45 - X, eave, Z + 13], [X - 0.45, eave, Z + 13], [X - 0.45, 11.2, Z - 5.9], [0.45 - X, 11.2, Z - 5.9], [0, -1, 0.4], "#2b2f32", { gloss: 0.25 });
    face(k, [0.45 - X, 11.2, Z - 6.2], [X - 0.45, 11.2, Z - 6.2], [X - 0.45, 15.8, Z - 46], [0.45 - X, 15.8, Z - 46], [0, -1, 0], CREAM, { night: 0.3 });
    for (let i = 0; i < 12; i++) k.lampLight(c.life.lamps, -X + LEN * (i + 0.5) / 12, 8.6, Z - 5.2);
    k.lod(1);
    for (let j = 1; j < 14; j++) { const t = j / 14, y = eave + (11.2 - eave) * t - 0.08, z = Z + 13 - 18.9 * t; k.box(0, y - 0.1, z, LEN - 1.2, 0.14, 0.3, "#3f4549"); }
    for (let i = 0; i < 36; i++) k.box(-X + LEN * (i + 0.5) / 36, 13.05 - 0.2, Z - 2.6, 2.6, 0.1, 0.35, LAMP, { night: 1 });
    k.lod(0);
    // the end walls: the brow's, leaning, then the others', and the slits of dark glass high in the first
    for (const s of [-1, 1]) {
      const x = s * X, out: V3 = [s, 0, 0], slant = (y: number): number => Z + 1 + 12 * Math.max(0, y) / eave;
      const poly = (p: [number, number][]): void => { for (let i = 1; i + 1 < p.length; i++) { const [a, b, q] = [p[0]!, p[i]!, p[i + 1]!]; const A: V3 = [x, a[1], a[0]], B: V3 = [x, b[1], b[0]], Q: V3 = [x, q[1], q[0]]; const up = (b[1] - a[1]) * (q[0] - a[0]) - (b[0] - a[0]) * (q[1] - a[1]); if (up * s > 0) k.tri(A, B, Q, PANEL, { gloss: 0.15 }); else k.tri(A, Q, B, PANEL, { gloss: 0.15 }); } };
      poly([[Z + 1, -1], [slant(eave + 0.8), eave + 0.8], [Z - 48, front.h(Z - 48)], [Z - 48, -1]]);
      const mid = BANDS[1]!, back = BANDS[2]!;
      poly([[Z - 47, -1], [Z - 46, mid.h(Z - 46)], [Z - 60, mid.h(Z - 60)], [Z - 75, mid.h(Z - 75)], [0, mid.h(0)], [75 - Z, mid.h(75 - Z)], [60 - Z, mid.h(60 - Z)], [50 - Z, mid.h(50 - Z)], [50 - Z, -1]]);
      poly([[52 - Z, -1], [52 - Z, back.h(52 - Z)], [-Z - 7, back.h(-Z - 7)], [-Z - 7, back.h(-Z - 7) - 0.8], [-Z + 5, 0]]);
      // (the brow's own cheek, seen from under it)
      face(k, [x - s * 0.5, -1, Z + 1], [x - s * 0.5, eave, Z + 13], [x - s * 0.5, 11.2, Z - 5.9], [x - s * 0.5, -1, Z - 5.9], [-s, 0, 0], "#5b6164"); face(k, [x, -1, Z + 1], [x, eave + 0.8, Z + 13.4], [x - s * 0.5, eave + 0.8, Z + 13.4], [x - s * 0.5, -1, Z + 1], [0, -0.5, 1], DARKER);
      const wall = (u: number, v: number): V3 => [x + s * 0.05, v, u];
      k.lod(1);
      mosaic(k, Z - 47, Z + 12, 0.6, u => front.h(u), 2.6, 11 + s, wall, out, undefined, slant); mosaic(k, 51 - Z, Z - 48, 0.6, u => mid.h(u), 2.6, 29 + s, wall, out); mosaic(k, 6 - Z, 51 - Z, 0.6, u => back.h(u), 2.6, 47 + s, wall, out);
      k.lod(0);
      for (const [z, y, h] of [[Z - 12, 9.4, 6.4], [Z - 18.5, 10.2, 5.4], [Z - 30, 6, 3], [Z - 62, 9, 7], [Z - 66.5, 9, 7], [-12, 6, 3]] as const) face(k, [x + s * 0.1, y, z - 0.9], [x + s * 0.1, y, z + 0.9], [x + s * 0.1, y + h, z + 0.9], [x + s * 0.1, y + h, z - 0.9], out, TEAL, GLAZING);
      k.box(x, 0, Z - 90, 1, 3.4, 7, DARKER); k.box(x + s * 0.3, 3.4, Z - 90, 3, 0.3, 9, STEEL);
    }
    // (the glass in the steps)
    for (const [z, a, b, s] of [[Z - 47, 13, 19.2, 1], [51 - Z, 13, 19.4, -1]] as const) face(k, [-X + 0.3, a, z], [X - 0.3, a, z], [X - 0.3, b, z], [-X + 0.3, b, z], [0, 0, s], GLASS, GLAZING);
    // the glass over the apron goes on up to the roof
    face(k, [0.4 - X, 12.6, 6 - Z], [X - 0.4, 12.6, 6 - Z], [X - 0.4, BANDS[2]!.h(6 - Z) - 0.7, 6 - Z], [0.4 - X, BANDS[2]!.h(6 - Z) - 0.7, 6 - Z], [0, 0, -1], GLASS, GLAZING);
    // its doors along the kerb, dark frames standing out of the glass, each with its number; the name by the middle ones
    T4_DOORS.at.forEach((x, i) => {
      for (const s of [-1, 1]) { k.box(x + s * 4, 0, Z - 4.6, 1, 4.4, 2.8, DARKER); k.solid(x + s * 4, Z - 4.6, 1, 2.8, 0, 4.4); }
      k.box(x, 3.3, Z - 4.6, 9, 1.1, 2.8, DARKER); k.box(x, 3.27, Z - 4.2, 5.6, 0.04, 0.3, LAMP, { night: 1 });
      const to = x > 0 ? ["المغادرون", "Departures"] : x < 0 ? ["القادمون", "Arrivals"] : ["المبنى 4", "Terminal 4"];
      k.sign(x, 3.42, Z - 3.1, 7.4, 0.9, { ar: `باب ${i + 1} · ${to[0]}`, en: `Door ${i + 1} · ${to[1]}`, style: "street", bg: "#16252e", fg: "#ffffff" }, { night: 0.9, thick: 0.1 });
    });
    k.sign(0, 8.4, Z - 5.3, 26, 3.4, { ar: "مبنى الركاب 4 · الخطوط الجوية الكويتية", en: "Terminal 4 · Kuwait Airways", style: "neon", bg: "#14242e", fg: "#ffffff" }, { night: 1, thick: 0.3 });
  });
  for (const s of [-1, 1]) { const p = at(s * (X - 0.5), Z - 2.5); k.solid(p[0], p[1], 1.4, 7.4, F - 1, F + 15, yaw); }
  yield;
  // ---- paving: a fall from the doors to the kerb, the island over the road, and along both end walls ----
  const lie = (u: number, v: number): number => { const p = at(u, v); return c.ground(p[0], p[1]); };
  paved(k, c, at, [-X - 1, X + 1], [Z - 6, Z + 10], (u, v) => { const t = Math.max(0, (v - Z) / 10); return (F - 0.02) * (1 - t) + (lie(u, v) + 0.13) * t; }, "#b9b3a6"); yield;
  paved(k, c, at, [-X + 8, X - 8], [Z + 14.5, Z + 28.5], (u, v) => lie(u, v) + 0.13, "#aea797", 3.5); yield;
  paved(k, c, at, [-X - 12, -X + 0.2], [4 - Z, Z + 9], (u, v) => lie(u, v) + 0.1, "#b3ac9e"); paved(k, c, at, [X - 0.2, X + 24], [4 - Z, Z + 9], (u, v) => lie(u, v) + 0.1, "#b3ac9e");
  yield;
  // ---- the dark pillars along the kerb, wider at the head, its name on the two at the ends ----
  for (const [x, z, tall] of [[X - 16, Z + 18, 12.5], [16 - X, Z + 18, 12.5], [X - 60, Z + 9.5, 5], [-36, Z + 9.5, 5], [60 - X, Z + 9.5, 5], [40, Z + 9.5, 5]] as const) {
    let p = at(x, z); for (let d = 0; d < 14 && c.onRoad(p[0], p[1], 2.2); d++) p = at(x + (d % 2 ? -d : d), z + (tall > 6 ? d * 0.8 : -d * 0.3)); if (c.onRoad(p[0], p[1], 1.6)) continue;
    const g = c.ground(p[0], p[1]), w = tall * 0.2;
    k.place(p[0], g, p[1], yaw + (tall > 6 ? (x > 0 ? 0.5 : -0.5) : 0), () => {
      for (const s of [-1, 1]) { face(k, [-w * 0.7, -0.3, s * 0.35], [w * 0.7, -0.3, s * 0.35], [w, tall, s * 0.5], [-w, tall, s * 0.5], [0, 0, s], "#23292d", { gloss: 0.3 }); face(k, [s * w * 0.7, -0.3, -0.35], [s * w * 0.7, -0.3, 0.35], [s * w, tall, 0.5], [s * w, tall, -0.5], [s, 0, 0], "#23292d", { gloss: 0.3 }); }
      face(k, [-w, tall, -0.5], [w, tall, -0.5], [w, tall, 0.5], [-w, tall, 0.5], [0, 1, 0], "#23292d"); k.solid(0, 0, w * 1.6, 1, -0.3, tall);
      if (tall > 6) for (const turn of [0, Math.PI]) k.place(0, 0, 0, turn, () => { k.sign(0, tall * 0.8, 0.62, w * 1.5, 1.5, { ar: "مطار الكويت الدولي", en: "Kuwait International Airport", style: "neon", bg: "#23292d", fg: "#7fc4ff" }, { night: 1, thick: 0.12 }); k.sign(0, tall * 0.52, 0.58, w * 1.35, 2.7, { en: "T4", style: "neon", bg: "#23292d", fg: "#7fc4ff" }, { night: 1, thick: 0.12 }); });
      else for (const turn of [0, Math.PI]) k.place(0, 0, 0, turn, () => k.sign(0, 3.4, 0.6, w * 1.5, 1.3, { ar: "المغادرون · القادمون", en: "Departures · Arrivals", style: "neon", bg: "#23292d", fg: "#7fc4ff" }, { night: 1, thick: 0.1 }));
    });
  }
  yield;
  // ---- the footbridge over the road to the car parks: panels with the same pattern, a row of small diamond windows, on leaning concrete legs ----
  const a: P2 = at(0, Z - 6), L = 196, b: P2 = [a[0] + n[0] * L, a[1] + n[1] * L], Y = F + 6.6;
  k.place(a[0], 0, a[1], yaw, () => {
    const L = 191.6; // (as far as the gateway's back wall)
    k.box(0, Y - 0.9, L / 2, 5, 0.9, L, "#6f6b63"); k.box(0, Y + 4, L / 2, 6.8, 0.4, L, "#d6d6d0");
    for (const s of [-1, 1]) {
      const x = s * 3.2, w = (u: number, v: number): V3 => [x + s * 0.04, v, u], out: V3 = [s, 0, 0]; k.box(s * 3.1, Y - 0.4, L / 2, 0.2, 4.4, L, PANEL);
      k.lod(1); mosaic(k, 1, L - 1, Y - 0.3, () => Y + 4.3, 2.1, 5 + s, w, out); k.lod(0);
      for (let z = 7; z < L - 4; z += 8.4) face(k, [x + s * 0.09, Y + 0.95, z], [x + s * 0.09, Y + 1.8, z + 0.85], [x + s * 0.09, Y + 2.65, z], [x + s * 0.09, Y + 1.8, z - 0.85], out, "#cfe3ee", { gloss: 0.8, night: 0.9 });
    }
  });
  for (let z = 26; z < L - 14; z += 13) {
    const p: P2 = [a[0] + n[0] * z, a[1] + n[1] * z]; if (c.onRoad(p[0], p[1], 2.4)) continue; const g = c.ground(...p);
    k.place(p[0], 0, p[1], yaw, () => { k.box(0, Y - 1.7, 0, 5.4, 0.8, 1.4, CONC); for (const s of [-1, 1]) k.beam(s * 0.9, g - 0.4, 0, s * 2.1, Y - 1.5, 0, 0.8, CONC, { tall: 1 }); }); k.solid(p[0], p[1], 3.4, 1.1, g - 0.4, Y - 0.6, yaw);
  }
  // (its far end: a gateway of grey panels leaning out at its feet, the doors deep under it)
  const g = c.ground(...b);
  k.place(b[0], g, b[1], yaw, () => {
    const T = Y - g + 4.6, W = 10.5, D = 5.5;
    k.box(0, -0.4, -D + 1.5, W * 2 - 3, T + 0.4, 3, "#8e9293");
    for (const s of [-1, 1]) {
      const q = (x0: number, x1: number, z: number): [V3, V3, V3, V3] => [[s * x0, -0.4, z], [s * (x0 + 2), -0.4, z], [s * x1, T - 3.1, z], [s * (x1 - 2), T - 3.1, z]], fr = q(W + 0.4, W - 0.2, D), bk = q(W + 0.4, W - 0.2, -D);
      face(k, ...fr, [0, 0, 1], PANEL); face(k, ...bk, [0, 0, -1], PANEL); face(k, bk[1], fr[1], fr[2], bk[2], [s, 0, 0], PANEL); face(k, bk[0], fr[0], fr[3], bk[3], [-s, 0, 0], "#8e9293");
      k.lod(1); mosaic(k, -D + 0.3, D - 0.3, 0.3, () => T - 3, 1.7, 3 + s, (u, v) => [s * (W + 2.4 + (W - 0.2 - W - 2.4) * (v + 0.4) / (T - 2.7)) + s * 0.05, v, u], [s, 0, 0]); k.lod(0);
      k.solid(s * (W + 0.9), 0, 2.6, D * 2, -0.4, T);
    }
    k.box(0, T - 3.1, 0, W * 2 + 0.4, 3.1, D * 2, PANEL); k.box(0, T - 3.16, 0.6, W * 2 - 4, 0.06, D * 2 - 3, LAMP, { night: 0.8 });
    k.box(0, 0, -D + 3.05, W * 2 - 4, T - 3.2, 0.1, TEAL, GLAZING);
    for (const s of [-1, 1]) { k.box(s * 4, 0, -D + 3.2, 5.2, 3, 0.3, DARKER); k.box(s * 4, 0.05, -D + 3.36, 4.6, 2.7, 0.06, "#8fb4c4", { gloss: 0.9, night: 0.9 }); k.sign(s * 4, 3.5, -D + 3.3, 5, 0.75, { ar: "إلى مبنى الركاب", en: "To Terminal", style: "street", bg: "#16252e", fg: "#ffffff" }, { night: 0.9, thick: 0.1 }); }
    k.sign(0, T - 1.55, D + 0.16, 15, 2, { ar: "مبنى الركاب 4 الخطوط الجوية الكويتية", en: "TERMINAL 4 KUWAIT AIRWAYS", style: "shop", bg: "#c9cbc9", fg: "#2c4260" }, { night: 0.35, thick: 0.12 });
    k.solid(0, -D + 1.5, W * 2 - 3, 3, -0.4, T);
  });
  yield;
  // ---- its bridges: six fixed arms off the airside, two tunnels from the end of each ----
  for (const a of ARMS4) {
    const l = own(c, a.arm), door = T4_GATES.find(g => `4${String(g.n - 40).padStart(2, "0")}` === a.stand), wallAt = door ? at(door.u, -GV) : ringNearest(inner, ...l[0]!).p; jetway(k, c, [wallAt, ...l], F + 5.2, { w: 3.8 });
    const b = bridges().find(q => q.stand === a.stand); if (b) jetway(k, c, own(c, b.line), F + b.floor);
    yield;
  }
}

// ---- the smaller ones --------------------------------------------------------------------------------------

function* terminal5(k: Kit, c: SiteCtx): Steps {
  const r = own(c, T5) as [P2, P2, P2, P2, P2], F = top(c, r) + 0.05, STONES = "#8d8a84", box = [r[0], r[1], r[2], r[3]] as P2[], s = ringArea(box) > 0 ? 1 : -1;
  const outOf = (a: P2, b: P2): P2 => { const L = dist(a, b); return [(b[1] - a[1]) / L * s, -(b[0] - a[0]) / L * s]; };
  // ---- a box of grey stone; its upper floors behind tall panels in three tones; a taller block of the stone at the corner by the road ----
  ringWalls(k, r, c.ground, F, F + 14, STONES, { gloss: 0.12 }, 20);
  ringFill(k, r, F + 14, "#d8d3c5"); ringBand(k, r, F + 13.6, F + 14.9, 0.12, "#7c7974"); ringSolids(k, r, F - 1.5, F + 14.5, 10, 0.4);
  yield;
  const [east, corner, west] = [r[0], r[1], r[2]], ne = outOf(east, corner), nw = outOf(corner, west);
  yield* panels(k, mix(east, corner, 0.02), mix(east, corner, 0.4), ne, F + 5.6, F + 15.2, 71); yield* panels(k, mix(east, corner, 0.6), mix(east, corner, 0.865), ne, F + 5.6, F + 15.4, 29);
  yield* panels(k, mix(corner, west, 0.17), mix(corner, west, 0.98), nw, F + 5.6, F + 15.2, 17); yield* panels(k, mix(west, r[3], 0.02), mix(west, r[3], 0.97), outOf(west, r[3]), F + 5.6, F + 15.2, 53);
  // (small lamps under their feet, washing the stone)
  for (const [a, b, n] of [[east, corner, ne], [corner, west, nw]] as const) for (let q = 1; q < 6; q++) { const p = mix(a, b, q / 6); k.lampLight(c.life.lamps, p[0] + n[0] * 1.3, F + 5.2, p[1] + n[1] * 1.3); }
  const yaw = Math.atan2(nw[0], nw[1]), yne = Math.atan2(ne[0], ne[1]), blk = 9.6, e: P2 = [(corner[0] + (east[0] - corner[0]) / dist(east, corner) * blk / 2) + (west[0] - corner[0]) / dist(west, corner) * blk / 2, (corner[1] + (east[1] - corner[1]) / dist(east, corner) * blk / 2) + (west[1] - corner[1]) / dist(west, corner) * blk / 2];
  k.place(e[0], F, e[1], yaw, () => {
    k.box(0, -1.5, 0, blk + 1.6, 20.7, blk + 1.6, "#807d77"); k.box(0, 19.2, 0, blk + 1.2, 0.5, blk + 1.2, "#6d6a65"); k.solid(0, 0, blk + 1.6, blk + 1.6, -1.5, 19);
    k.lod(1); for (let y = 1.1; y < 19; y += 1.2) for (let q = 0; q < 4; q++) k.place(0, 0, 0, q * Math.PI / 2, () => k.box(0, y, blk / 2 + 0.8, blk + 1.62, 0.04, 0.03, "#6f6c67")); k.lod(0);
  });
  const name = (p: P2, y: number, turn: number, d: number, w: number): void => { k.place(p[0] + Math.sin(turn) * d, 0, p[1] + Math.cos(turn) * d, turn, () => k.sign(0, y, 0, w, w * 0.36, { ar: "طيران الجزيرة", en: "Jazeera Airways", style: "shop", bg: "#807d77", fg: "#ffffff" }, { night: 0.42, thick: 0.15 })); };
  name(e, F + 14.4, yaw, blk / 2 + 0.95, 8.4); name(e, F + 14.4, yne, blk / 2 + 0.95, 8.4);
  // (the slot of dark glass beside it, floor to roof)
  for (const [p, turn] of [[mix(corner, east, 11.6 / dist(east, corner)), yne], [mix(corner, west, 11.6 / dist(west, corner)), yaw]] as const) k.place(p[0], F, p[1], turn, () => k.box(0, 0, 0.1, 1.8, 14.4, 0.3, "#22313b", GLAZING));
  yield;
  // ---- the doors: a deep porch in the stone on either front, its name over it ----
  for (const [p, turn, n] of [[mix(east, corner, 0.5), yne, 1], [mix(corner, west, 0.5), yaw, 2]] as const) k.place(p[0], F, p[1], turn, () => {
    k.box(0, 0, 0.12, 15, 4.6, 0.3, "#22313b", GLAZING); k.box(0, 4.6, 2, 17, 0.5, 4.4, "#55585a"); k.box(0, 4.52, 2, 15.6, 0.08, 3.6, LAMP, { night: 0.9 });
    for (const x of [-5, 5]) k.lampLight(c.life.lamps, x, 4.35, 2.4);
    for (const x of [-7.9, 7.9]) { k.box(x, -0.8, 3.7, 0.5, 5.4, 0.5, "#55585a"); k.solid(x, 3.7, 0.5, 0.5, -0.8, 4.6); }
    for (const x of [-3.6, 3.6]) { k.box(x, 0, 0.3, 4.6, 3.1, 0.2, "#3a4146"); k.box(x, 0.05, 0.42, 4, 2.8, 0.06, "#8fb4c4", { gloss: 0.9, night: 0.9 }); }
    k.sign(0, 5.05, 4.32, 9, 1.15, { ar: n === 1 ? "المغادرون · مبنى الركاب 5" : "القادمون · مبنى الركاب 5", en: n === 1 ? "Departures · Terminal 5" : "Arrivals · Terminal 5", style: "neon", bg: "#22313b", fg: "#ffffff" }, { night: 1, thick: 0.2 });
    if (n === 1) k.sign(0, 10.4, 0.3, 11, 3.6, { ar: "طيران الجزيرة", en: "Jazeera Airways", style: "shop", bg: "#8d8a84", fg: "#ffffff" }, { night: 0.42, thick: 0.15 });
  });
  // (the white roof of its hall between the two strips of plant)
  const a = own(c, px(1112, 278, 1168, 250, 1222, 372, 1168, 398));
  ringWalls(k, a, null, F + 14, F + 16.4, GLASS, GLAZING); plate(k, offsetRing(a, 1.5), () => F + 17.4, 1.1, WHITE);
  plant(k, r, F + 14, 7, 3);
  yield;
  // the way through to Terminal 1
  const l = own(c, [[-266, 14605], [-300, 14621], [-318, 14629]]);
  jetway(k, c, l, F + 5, { w: 7 });
  yield;
  // ---- the bridge over the road to its own car park: glass under the same panels ----
  const f = own(c, [[-279, 14531.4], [-287.5, 14501]]) as [P2, P2], by = Math.atan2(f[1][0] - f[0][0], f[1][1] - f[0][1]), bl = dist(...f), side: P2 = [Math.cos(by), -Math.sin(by)], Y = F + 6.4;
  k.place(f[0][0], 0, f[0][1], by, () => {
    k.box(0, Y - 0.8, bl / 2, 5.4, 0.8, bl, "#55585a"); k.box(0, Y + 3.4, bl / 2, 5.6, 0.3, bl, WHITE);
    for (const g of [-1, 1]) { k.box(g * 2.6, Y, bl / 2, 0.12, 3.4, bl, "#3b5262", GLAZING); k.lod(1); for (let z = 2; z < bl; z += 2.4) k.box(g * 2.7, Y, z, 0.12, 3.4, 0.14, "#55585a"); k.lod(0); }
  });
  for (const g of [-1, 1]) yield* panels(k, [f[0][0] + side[0] * 2.7 * g, f[0][1] + side[1] * 2.7 * g], [f[1][0] + side[0] * 2.7 * g, f[1][1] + side[1] * 2.7 * g], [side[0] * g, side[1] * g], Y + 2.1, Y + 5, 7 + g);
}

/** Terminal 5's car park over the road: five decks open at the sides, the front by the road behind the terminal's own panels, shades over the top one */
function* park5(k: Kit, c: SiteCtx): Steps {
  const r = own(c, T5_PARK) as [P2, P2, P2, P2], F = top(c, r) + 0.05, H = 3.1, N = 5, C = middle(r), LX = dist(r[0], r[1]), LZ = dist(r[1], r[2]), yaw = Math.atan2(r[2][0] - r[1][0], r[2][1] - r[1][1]);
  // (its frame: +z towards the terminal, x along that front)
  k.place(C[0], F, C[1], yaw, () => {
    const X = LX / 2, Z = LZ / 2, GREY = "#a5a39d";
    k.box(0, -1.5, 0, LX, 1.55, LZ, CONC);
    for (let q = 1; q <= N; q++) { k.box(0, q * H - 0.35, 0, LX, 0.35, LZ, CONC); for (const s of [-1, 1]) { k.box(s * (X - 0.12), q * H, 0, 0.24, 1.15, LZ, GREY); k.box(0, q * H, s * (Z - 0.12), LX, 1.15, 0.24, GREY); } }
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 7; j++) if (i % 4 === 0 || j % 7 === 0) k.box((i / 4 - 0.5) * (LX - 1.2), 0, (j / 7 - 0.5) * (LZ - 1.2), 0.9, N * H, 0.9, GREY); else { k.lod(1); k.box((i / 4 - 0.5) * (LX - 1.2), 0, (j / 7 - 0.5) * (LZ - 1.2), 0.6, N * H, 0.6, CONC); k.lod(0); }
    // the stair and lift tower at the bridge's corner, and the ramp's drum of wall behind
    k.box(X - 4, 0, Z - 3.4, 8, N * H + 4.4, 6.8, "#807d77"); k.box(X - 4, 1, Z + 0.05, 1.6, N * H + 2, 0.12, "#22313b", GLAZING);
    k.box(0, 0, -Z + 7, LX * 0.55, N * H + 0.2, 0.4, GREY);
    // (lamps under the decks, and the shades on the top one)
    k.lod(1); for (let q = 1; q <= N; q++) for (let j = 0; j < 6; j++) for (const x of [-X * 0.5, X * 0.5]) k.box(x, q * H - 0.42, (j / 5 - 0.5) * (LZ - 12), 1.6, 0.07, 0.2, LAMP, { night: 1 }); k.lod(0);
    for (const z of [-0.33, 0, 0.33]) for (const x of [-X * 0.46, X * 0.46]) { k.box(x, N * H + 2.7, z * LZ, LX * 0.42, 0.18, 7, WHITE); for (const g of [-1, 1]) k.box(x + g * LX * 0.18, N * H, z * LZ, 0.2, 2.7, 0.2, STEEL); }
    k.sign(-X * 0.1, 3.9, Z + 0.95, 9, 1.3, { ar: "مواقف مبنى الركاب 5", en: "Terminal 5 car park", style: "neon", bg: "#22313b", fg: "#ffffff" }, { night: 1, thick: 0.15 });
    // (walked under: the decks over his head, the columns, the stair)
    k.solid(0, 0, LX, LZ, -1.5, 0.05); k.solid(0, 0, LX, LZ, H - 0.35, N * H + 1); k.solid(X - 4, Z - 3.4, 8, 6.8, 0, H);
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 7; j++) k.solid((i / 4 - 0.5) * (LX - 1.2), (j / 7 - 0.5) * (LZ - 1.2), 0.8, 0.8, 0, H);
  });
  yield;
  const n: P2 = [Math.sin(yaw), Math.cos(yaw)], e: P2 = [Math.cos(yaw), -Math.sin(yaw)], s = (r[1][0] - r[0][0]) * e[0] + (r[1][1] - r[0][1]) * e[1] > 0 ? 1 : -1, a = s > 0 ? r[3] : r[2], b = s > 0 ? r[2] : r[3];
  yield* panels(k, a, mix(a, b, 0.84), n, F + 5.4, F + N * H + 1.6, 91);
  yield* panels(k, r[2], mix(r[2], r[1], 0.3), [e[0] * s, e[1] * s], F + 5.4, F + N * H + 1.6, 37);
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
  airport: terminal1, airport2: terminal2, airport3: terminal3, airport4: terminal4, airport5: terminal5, airport5park: park5, airportvip: vip, airporttower: controlTower,
  hangarsnorth: hangarsOf(HANGARS_NORTH, []), hangarseast: hangarsOf(HANGARS_EAST, HANGARS_STEP),
};

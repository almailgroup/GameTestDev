/**
 * The land Al-Bariq Air Base stands on, graded: level at `BASE.y` all over its plot, and eased back into the desert's own fall
 * over half a kilometre round it (the desert there falls nine metres along the base's length: cut a few metres at one end, filled
 * at the other). It's done to the coarse height grid itself (tiles.ts TerrainGrid), so the ground near and far, the map,
 * the roads and the planes all have the one shape. And how far a point is from the base, for the desert's ripples to stop at it.
 *
 * Pure: the ground's worker reads it.
 */
import { BASE, toUV, toWorldUV, APRONS, BATTERY, HANGARS, PLOTS, ROADS, RUN, SHELTER, SHELTERS, TAXIWAYS, type P2 } from "./layout";
import { WAY_IN } from "./road";

/** level this far past the fence (a square of the grid's diagonal: all of it inside is), and eased back over so much more, m */
const PAST = 290, EASE = 420;
const REACH = Math.hypot(BASE.hu, BASE.hv) + PAST + EASE;
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** metres from the base's outer fence: 0 inside it, `far` well away from it */
export function baseOut(x: number, z: number, far = 1e4): number {
  const dx = x - BASE.x, dz = z - BASE.z;
  if (dx > REACH || dx < -REACH || dz > REACH || dz < -REACH) return far;
  const [u, v] = toUV(x, z);
  return Math.hypot(Math.max(0, Math.abs(u) - BASE.hu), Math.max(0, Math.abs(v) - BASE.hv));
}
/** inside the outer fence (grown by `by`)? */
export const onBase = (x: number, z: number, by = 0): boolean => { const dx = x - BASE.x, dz = z - BASE.z; if (Math.abs(dx) > REACH || Math.abs(dz) > REACH) return false; const [u, v] = toUV(x, z); return Math.abs(u) < BASE.hu + by && Math.abs(v) < BASE.hv + by; };

/** the height grid graded, in place: `cell` m from one sample to the next, `n` a row, from (x0, z0) */
export function grade(g: { x0: number; z0: number; cell: number; n: number; m: number }, h: Float32Array): void {
  const i0 = Math.max(0, Math.floor((BASE.x - REACH - g.x0) / g.cell)), i1 = Math.min(g.n - 1, Math.ceil((BASE.x + REACH - g.x0) / g.cell));
  const j0 = Math.max(0, Math.floor((BASE.z - REACH - g.z0) / g.cell)), j1 = Math.min(g.m - 1, Math.ceil((BASE.z + REACH - g.z0) / g.cell));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const w = 1 - smooth(PAST, PAST + EASE, baseOut(g.x0 + i * g.cell, g.z0 + j * g.cell)), k = j * g.n + i;
    if (w > 0) h[k] = h[k]! + (BASE.y - h[k]!) * w;
  }
}

/** a turned rectangle of the plan: its middle, half its sides, its turn; `hard`: paved, all but so much round its edge */
interface Rect { u: number; v: number; a: number; b: number; c: number; s: number; hard: number }
let kept: Rect[] | null = null;
function rects(): Rect[] {
  if (kept) return kept;
  const out: Rect[] = [];
  const box = (u: number, v: number, w: number, d: number, turn: number, by: number, hard = -1): void => { out.push({ u, v, a: w / 2 + by, b: d / 2 + by, c: Math.cos(turn), s: Math.sin(turn), hard: hard < 0 ? 1e6 : hard + by }); };
  const line = (p: readonly P2[], w: number, by: number, hard = -1): void => { for (let i = 1; i < p.length; i++) { const [a, b] = p[i - 1]!, [c, d] = p[i]!, L = Math.hypot(c - a, d - b); box((a + c) / 2, (b + d) / 2, w, L + w, Math.atan2(c - a, d - b), by, hard); } };
  box(0, RUN.v, RUN.u1 - RUN.u0 + 2 * RUN.blast, RUN.width + 2 * RUN.shoulder, 0, 4, 0);
  for (const t of TAXIWAYS) line(t.pts, t.width + 16, 4, 0);
  for (const { box: [a, b, c, d] } of APRONS) box((a + c) / 2, (b + d) / 2, c - a, d - b, 0, 4, 0);
  for (const r of ROADS) line(r.pts, r.width, 3, 0);
  for (const p of PLOTS) box(p.u, p.v, p.w, p.d, p.turn, 6);
  for (const b of BATTERY) box(b.u, b.v, 48, 48, b.turn, 5);
  for (const s of SHELTERS) box(s.u, s.v, SHELTER.width, SHELTER.long * 2 + 50, s.turn, 4);
  for (const h of HANGARS) box(h.u, h.v + h.d / 2, h.w, h.d, 0, 6);
  // (the fences' lines, kept bare)
  for (const by of [0, -22]) { const a = BASE.hu + by, b = BASE.hv + by; line([[-a, -b], [a, -b], [a, b], [-a, b], [-a, -b]], 5, 2); }
  return kept = out;
}

/** further than this from anything isn't told apart, m */
const FAR = 45, BIN = 100, OUT = 170, NU = Math.ceil(2 * (BASE.hu + OUT) / BIN), NV = Math.ceil(2 * (BASE.hv + OUT) / BIN);
let bins: Rect[][] | null = null;
function binAt(u: number, v: number): readonly Rect[] {
  const i = Math.floor((u + BASE.hu + OUT) / BIN), j = Math.floor((v + BASE.hv + OUT) / BIN);
  if (i < 0 || j < 0 || i >= NU || j >= NV) return [];
  if (!bins) {
    bins = Array.from({ length: NU * NV }, () => []);
    const R = BIN * Math.SQRT1_2 + FAR;
    for (const r of rects()) for (let q = 0; q < NV; q++) for (let p = 0; p < NU; p++) {
      const du = (p + 0.5) * BIN - BASE.hu - OUT - r.u, dv = (q + 0.5) * BIN - BASE.hv - OUT - r.v;
      if (Math.hypot(Math.max(0, Math.abs(du * r.c - dv * r.s) - r.a), Math.max(0, Math.abs(du * r.s + dv * r.c) - r.b)) < R) bins[q * NU + p]!.push(r);
    }
  }
  return bins[j * NU + i]!;
}
const reach = (r: Rect, u: number, v: number, by: number): number => {
  const du = u - r.u, dv = v - r.v, x = Math.abs(du * r.c - dv * r.s) - r.a + by, z = Math.abs(du * r.s + dv * r.c) - r.b + by;
  return x > 0 && z > 0 ? Math.hypot(x, z) : Math.max(x, z);
};
/** how much of the desert's own ripples there's left at a point: none by what's paved or built, a little in the open between, all of it away from the base */
export function baseEase(x: number, z: number): number {
  const out = baseOut(x, z);
  if (out > 140) return 1;
  let d = FAR;
  const [u, v] = toUV(x, z);
  for (const r of binAt(u, v)) d = Math.min(d, reach(r, u, v, 0));
  return smooth(5, FAR, d) * (0.35 + 0.65 * smooth(20, 140, out));
}
/** is it paved there: a runway, a taxiway, an apron, a road of the base's own? */
export function basePaved(x: number, z: number): boolean {
  if (!onBase(x, z, OUT)) return false;
  const [u, v] = toUV(x, z);
  return binAt(u, v).some(r => r.hard < 1e5 && reach(r, u, v, r.hard) < 0);
}

/** what's paved or built on, and the way in, as turned rectangles in the world: nothing grows there and none of the map's own buildings stand there */
let clear: P2[][] | null = null;
function clearings(): P2[][] {
  if (clear) return clear;
  const at = (r: Rect): P2[] => ([[-r.a, r.b], [r.a, r.b], [r.a, -r.b], [-r.a, -r.b]] as P2[]).map(([x, z]) => toWorldUV(r.u + x * r.c + z * r.s, r.v - x * r.s + z * r.c));
  clear = rects().map(at);
  for (let i = 1; i < WAY_IN.length; i++) {
    const [a, b] = toUV(...WAY_IN[i - 1]!), [c, d] = toUV(...WAY_IN[i]!), t = Math.atan2(c - a, d - b);
    clear.push(at({ u: (a + c) / 2, v: (b + d) / 2, a: 8, b: Math.hypot(c - a, d - b) / 2 + 3, c: Math.cos(t), s: Math.sin(t), hard: 0 }));
  }
  return clear;
}
/** those that reach the tile (i, j) and `margin` round it (as airfield/near.ts fieldRects) */
export function baseRects(i: number, j: number, margin = 250): P2[][] {
  const x0 = i * 1000 - margin, x1 = (i + 1) * 1000 + margin, z0 = j * 1000 - margin, z1 = (j + 1) * 1000 + margin, R = REACH + 300;
  if (x1 < BASE.x - R || x0 > BASE.x + R || z1 < BASE.z - R || z0 > BASE.z + R) return [];
  return clearings().filter(p => p.some(q => q[0] > x0) && p.some(q => q[0] < x1) && p.some(q => q[1] > z0) && p.some(q => q[1] < z1));
}

/**
 * Failaka's ruins as they lie dug out (the satellite picture and the digs' plans for where each wall
 * runs, their reports for the sizes; docs/heritage.md says what's what and what's a guess):
 *
 * - Ikaros: the Hellenistic fort, its double walls and towers and the small rooms packed inside them,
 *   Temple A and B in its yard;
 * - the Bronze Age (Dilmun) palace and temples beside it;
 * - Tell Sa'ad by the harbour.
 *
 * What's left of a wall is field stone: courses of it broken off uneven, knee to waist high, stones
 * lying along its top and spilled at its foot (`ruinWall`), drawn in the rubble skin (siteEarth.ts).
 */
import { rng, type Kit } from "../kit/Kit";
import type { P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";
import { hang, lamp } from "./siteBuildersExtra";
import { EARTH, Faces, earth, earthSteps } from "./siteEarth";
import { blend, linear, sheet, track, type V3 } from "./siteShapes";

type Steps = Generator<void, void, unknown>;
const TAU = Math.PI * 2;
/** the island's stone: grey-brown beach rock, and the paler limestone the temples were dressed in */
const STONE = ["#b8a580", "#a89573", "#c3b18b", "#9c8a69", "#b09a76"] as const, DRESSED = ["#cfc0a2", "#c4b493", "#d6c9ad", "#baa988"] as const, SPILL = "#a18d6c", DARK = "#2b2826";
const ROCK = STONE.map(linear), CUT = DRESSED.map(linear), FOOT = linear(SPILL), SAND = linear("#c9b388");
const PLAIN = { gloss: EARTH.plain } as const;

/** the highest the ground gets round a rectangle in the frame */
function ground(c: SiteCtx, x: number, z: number, w: number, d: number, yaw: number): number {
  const n = Math.sin(yaw), s = Math.cos(yaw);
  let y = -Infinity;
  for (const a of [-0.5, 0, 0.5]) for (const b of [-0.5, 0, 0.5]) y = Math.max(y, c.ground(x + a * w * s + b * d * n, z - a * w * n + b * d * s));
  return y;
}

const shade = (c: V3, t: number): V3 => [c[0] * t, c[1] * t, c[2] * t];

/** a stone, `w` × `h` × `d`, lying on (x, y, z): a block with its corners knocked about by `rough` of its size */
function stone(f: Faces, q: () => number, x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, col: V3, rough = 0.22): void {
  const C = Math.cos(yaw), S = Math.sin(yaw), p: V3[] = [], at = (i: number, j: number, k: number): V3 => {
    const e = 1 - (j ? 0.16 : 0.05) * (rough / 0.22), u = (i - 0.5) * w * e + (q() - 0.5) * w * rough, v = j * h + (q() - 0.5) * h * rough * (j ? 1 : 0.4), t = (k - 0.5) * d * e + (q() - 0.5) * d * rough;
    return [x + u * C + t * S, y + v, z - u * S + t * C];
  };
  for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) p.push(at(i, j, k));
  const lo = shade(col, 0.66), K = EARTH.plain;
  const side = (a: number, b: number, c: number, e: number, ox: number, oz: number) => f.quad(p[a]!, p[b]!, p[c]!, p[e]!, lo, lo, col, col, ox * C + oz * S, 0, -ox * S + oz * C, K);
  side(4, 5, 7, 6, 0, 1); side(0, 1, 3, 2, 0, -1); side(1, 5, 7, 3, 1, 0); side(0, 4, 6, 2, -1, 0);
  f.quad(p[2]!, p[3]!, p[7]!, p[6]!, col, col, shade(col, 1.06), col, 0, 1, 0, K);
}

interface RuinLook {
  /** how thick the spill of stones at its foot is, m (0.45; 0: none) */
  foot?: number;
  /** stones to the metre lying loose on and by it (1.3) */
  loose?: number;
  /** how much of the height it keeps on the whole (0.35 … 1: 0.7) */
  keep?: number;
}

/**
 * A wall as it was dug out, along a line: `t` thick, `h` high where it stands highest, in short lengths
 * no two alike (the stones carry on across them: the pattern's the skin's), its top stepping up and down
 * where the courses broke off, sagging between its faces if it's a thick one; stones along its top, more
 * spilled along its foot. Solid.
 */
export function ruinWall(k: Kit, c: SiteCtx, line: readonly P2[], t: number, h: number, seed: number, o: RuinLook = {}): void {
  const q = rng(seed * 977 + 5), body = new Faces(), low = new Faces(), small = new Faces(), foot = o.foot ?? 0.45, loose = o.loose ?? 1.3, keep = o.keep ?? 0.7, thick = t > 1.2;
  k.skin(earth());
  let run = keep + (q() - 0.5) * 0.3;
  for (let e = 0; e + 1 < line.length; e++) {
    const a = line[e]!, b = line[e + 1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.15) continue;
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, nx = uz, nz = -ux, n = Math.max(1, Math.round(L / 0.85));
    // (each cut across it: where, how far out each face is there)
    const cuts: { s: number; l: number; r: number; y: number; out: [number, number]; up: [number, number] }[] = [];
    for (let i = 0; i <= n; i++) {
      const s = i === 0 ? 0 : i === n ? L : L * (i + (q() - 0.5) * 0.4) / n;
      cuts.push({ s, l: t / 2 + (q() - 0.5) * 0.13, r: t / 2 + (q() - 0.5) * 0.13, y: c.ground(a[0] + ux * s, a[1] + uz * s), out: [foot * (0.25 + q() * q() * 1.5), foot * (0.25 + q() * q() * 1.5)], up: [0.06 + foot * q() * 0.55, 0.06 + foot * q() * 0.55] });
    }
    const P = (s: number, w: number, y: number): V3 => [a[0] + ux * s + nx * w, y, a[1] + uz * s + nz * w];
    let wasY = 0, wasIn = 0;
    const tops: number[] = [];
    for (let i = 0; i < n; i++) {
      const A = cuts[i]!, B = cuts[i + 1]!, goal = q() < 0.16 ? 0.28 + q() * 0.25 : keep + (q() - 0.35) * 0.5;
      // (in steps of a course, 17 cm or so)
      if (q() < 0.62) run += (Math.min(1, goal) - run) * 0.75;
      const hh = Math.max(0.2, Math.round(h * run / 0.17) * 0.17 + (q() - 0.5) * 0.09), ya = A.y + hh + (q() - 0.5) * 0.06, yb = B.y + hh + (q() - 0.5) * 0.06, col = blend(ROCK[Math.floor(q() * 5)]!, ROCK[2]!, 0.45), hi = shade(col, 1.04), lo = shade(col, 0.62), in_ = 0.05 + hh * 0.05;
      tops.push(hh);
      for (const w of [1, -1]) {
        const wa = w > 0 ? A.l : A.r, wb = w > 0 ? B.l : B.r;
        body.quad(P(A.s, w * wa, A.y - 0.3), P(B.s, w * wb, B.y - 0.3), P(B.s, w * (wb - in_), yb), P(A.s, w * (wa - in_), ya), lo, lo, hi, hi, nx * w, 0, nz * w, EARTH.rubble);
        if (foot) {
          // (what's spilled down it: heaped here, hardly any there)
          const m = w > 0 ? 0 : 1, xa = P(A.s, w * (wa + A.out[m]!), 0), xb = P(B.s, w * (wb + B.out[m]!), 0);
          xa[1] = c.ground(xa[0], xa[2]) - 0.03; xb[1] = c.ground(xb[0], xb[2]) - 0.03;
          low.quad(xa, xb, P(B.s, w * (wb - 0.03), B.y + Math.min(hh * 0.7, B.up[m]!)), P(A.s, w * (wa - 0.03), A.y + Math.min(hh * 0.7, A.up[m]!)), SAND, SAND, FOOT, FOOT, nx * w, 1, nz * w, EARTH.rubble);
        }
      }
      const la = A.l - in_, lb = B.l - in_, ra = A.r - in_, rb = B.r - in_;
      if (thick) {
        // (a thick wall's two faces stand a little over the packing between them)
        const da = -0.1 - q() * 0.14, db = -0.1 - q() * 0.14, core = shade(col, 0.82);
        body.quad(P(A.s, la, ya), P(B.s, lb, yb), P(B.s, 0, yb + db), P(A.s, 0, ya + da), hi, hi, core, core, 0, 1, 0, EARTH.rubble);
        body.quad(P(A.s, -ra, ya), P(B.s, -rb, yb), P(B.s, 0, yb + db), P(A.s, 0, ya + da), hi, hi, core, core, 0, 1, 0, EARTH.rubble);
      } else body.quad(P(A.s, la, ya), P(B.s, lb, yb), P(B.s, -rb, yb), P(A.s, -ra, ya), hi, hi, hi, hi, 0, 1, 0, EARTH.rubble);
      // the broken end where the courses step up or down (its edges the higher length's own, so no light shows between)
      if (i) { const s = ya > wasY ? -1 : 1, y0 = A.y - 0.3, y1 = Math.max(ya, wasY), c2 = shade(col, 0.85), lean = ya > wasY ? in_ : wasIn; body.quad(P(A.s, A.l, y0), P(A.s, -A.r, y0), P(A.s, -(A.r - lean), y1), P(A.s, A.l - lean, y1), c2, c2, hi, hi, ux * s, 0, uz * s, EARTH.rubble); }
      wasY = yb; wasIn = in_;
      if (!i) body.quad(P(0, A.l, A.y - 0.3), P(0, -A.r, A.y - 0.3), P(0, -ra, ya), P(0, la, ya), lo, lo, hi, hi, -ux, 0, -uz, EARTH.rubble);
      if (i === n - 1) body.quad(P(L, B.l, B.y - 0.3), P(L, -B.r, B.y - 0.3), P(L, -rb, yb), P(L, lb, yb), lo, lo, hi, hi, ux, 0, uz, EARTH.rubble);
      // the loose ones
      const len = B.s - A.s;
      for (let m = loose * len + q(); m >= 1; m--) {
        const s = A.s + q() * len, z = 0.14 + q() * q() * 0.3, cs = ROCK[Math.floor(q() * 5)]!, turn = q() * 3;
        if (q() < 0.62) { const w = (q() - 0.5) * Math.max(0.05, t - 0.3), p = P(s, w, 0); stone(small, q, p[0], (ya + yb) / 2 - 0.04 - (thick ? 0.1 : 0), p[2], z * 1.5, z * 0.75, z * 1.1, turn, cs, 0.3); }
        else { const w = (q() < 0.5 ? 1 : -1) * (t / 2 + 0.1 + q() * (foot + 0.35)), p = P(s, w, 0); stone(small, q, p[0], c.ground(p[0], p[2]) - 0.03, p[2], z * 1.4, z * 0.8, z * 1.1, turn, cs, 0.3); }
      }
    }
    const m = Math.max(1, Math.round(L / 3.4)), yaw = Math.atan2(-uz, ux);
    for (let i = 0; i < m; i++) {
      const from = Math.floor(i * n / m), to = Math.max(from + 1, Math.floor((i + 1) * n / m)), top = tops.slice(from, to).reduce((s, v) => s + v, 0) / (to - from), s = L * (i + 0.5) / m, x = a[0] + ux * s, z = a[1] + uz * s, y = c.ground(x, z);
      k.solid(x, z, L / m, t, y - 0.3, y + top, yaw);
    }
  }
  body.put(k, 0); low.put(k, 1); small.put(k, 2);
  k.skin(null);
}
/** a ring of walls */
const ruinRing = (k: Kit, c: SiteCtx, r: readonly P2[], t: number, h: number, seed: number, o?: RuinLook): void => ruinWall(k, c, [...r, r[0]!], t, h, seed, o);

/** a notice for visitors: a slanted panel on two legs */
function panel(k: Kit, x: number, z: number, y: number, yaw: number, ar: string, en: string): void {
  k.place(x, y, z, yaw, () => { k.lod(1); for (const s of [-0.75, 0.75]) k.box(s, -0.2, 0, 0.09, 1.5, 0.09, "#6d665a"); k.sign(0, 0.75, 0.06, 1.9, 0.85, { ar, en, style: "plate", bg: "#5a4632", fg: "#f2e6cc" }, { night: 0.2, double: true }); k.solid(0, 0, 1.9, 0.16, 0, 1.6); });
}

/** a bank of the dug earth, long since slumped, along a line: `w` wide, `h` high */
function bank(k: Kit, c: SiteCtx, line: readonly P2[], w: number, h: number, seed: number): void {
  const q = rng(seed), f = new Faces(), col = linear("#b7a27b"), foot = linear("#ab966f");
  for (let e = 0; e + 1 < line.length; e++) {
    const a = line[e]!, b = line[e + 1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, n = Math.max(1, Math.round(L / 2.4));
    const P = (s: number, o: number, up: number): V3 => { const x = a[0] + ux * s + uz * o, z = a[1] + uz * s - ux * o; return [x, c.ground(x, z) + up, z]; };
    let was: V3[] | null = null;
    for (let i = 0; i <= n; i++) {
      const s = L * i / n, u = i === 0 || i === n ? 0.25 : 0.75 + q() * 0.4, r = [P(s, -w / 2 * (0.9 + q() * 0.3), -0.05), P(s, -w * 0.2, h * u * 0.86), P(s, w * 0.14, h * u), P(s, w / 2 * (0.9 + q() * 0.3), -0.05)];
      if (was) for (let j = 0; j < 3; j++) f.quad(was[j]!, r[j]!, r[j + 1]!, was[j + 1]!, j ? col : foot, j ? col : foot, j === 2 ? foot : col, j === 2 ? foot : col, (j - 1) * uz, 1, -(j - 1) * ux, EARTH.floor);
      was = r;
    }
    const m = Math.max(1, Math.round(L / 6));
    for (let i = 0; i < m; i++) { const s = L * (i + 0.5) / m, p = P(s, 0, 0); k.solid(p[0], p[2], L / m, w * 0.5, p[1] - 0.3, p[1] + h * 0.7, Math.atan2(-uz, ux)); k.solid(p[0], p[2], L / m, w * 0.86, p[1] - 0.3, p[1] + h * 0.3, Math.atan2(-uz, ux)); }
  }
  k.skin(earth()); f.put(k, 0); k.skin(null);
}

// ---- Ikaros -------------------------------------------------------------------------------------------

type Seg = readonly [number, number, number, number];
/** the fort's outer walls, a pair of them on the north, east and west with the filling between; the towers' walls */
const FORT_OUTER: readonly Seg[] = [
  [-31.4, -39.6, -3.2, -39.2], [2.2, -39.8, 17.2, -37.6], [17.2, -37.6, 26.8, -35.2],
  [27.6, -30.4, 33.4, -30.8], [33.4, -30.8, 32.4, -19.6], [32.4, -19.6, 32, 3], [32, 3, 33.6, 30.4], [28.2, -20.6, 28.2, 9.4], [28.2, 9.4, 28.8, 27.6],
  [-31.4, -39.6, -30.9, -4.4], [-30.9, 0.4, -31.2, 37.8], [-26.9, -35.4, -26.8, -16], [-26.8, 14, -27, 33.6],
  [-33, 38, -11.2, 37.6], [-0.6, 37.6, 38.4, 37.4],
];
const FORT_TOWERS: readonly (readonly [number, number, number, number])[] = [[-35.8, -42.8, 8, 8.4], [-37, 38.6, 7.6, 7.4], [36, -36.4, 7.6, 7.2], [39.6, 35.4, 7, 7], [-5.4, -44.4, 4.8, 8.4], [5.6, -45, 4.8, 8.4], [-36.2, 9.4, 6, 7.4]];
/** the walls of the rooms within: the gate's lane, the rooms along the north wall, the block on the east, the houses round the temples and on the south */
const FORT_ROOMS: readonly Seg[] = [
  // the lane in from the gate, a room on its west
  [-2.8, -38.4, -3.6, -26.8], [1.9, -38.6, 1.1, -26.4], [-13.6, -38.4, -12.8, -29.6], [-12.8, -29.6, -3.4, -29.8], [-22.6, -35.4, -13.8, -35], [-22.6, -35.4, -22.2, -29.4], [-26.6, -29.2, -18.4, -29.6],
  // along the north wall
  [2.2, -34.8, 26, -34.8], [6.8, -34.8, 7, -29.6], [11, -37, 11.4, -31.4], [16.2, -36.6, 16.4, -26.4], [20.8, -34.6, 20.8, -26.6], [25.2, -34.6, 24.8, -25.2], [11.4, -31.6, 16.2, -31.8], [1.4, -29.4, 11.2, -30], [1.2, -26.2, 22.4, -26.4], [5.2, -23.4, 28, -24.6], [22.6, -24.6, 22.4, -20.6],
  // the block of rooms on the east
  [13.4, -20.2, 18.2, -20.4], [0.6, -16.2, 10.2, -15.8], [10.2, -23.2, 10.4, -3.4], [17.6, -22, 17.4, -5], [22, -20.2, 22, -5.2], [26.6, -20, 26.4, -10.4], [22, -17.4, 26.4, -17.4], [24, -10.6, 26.6, -10.6], [24.2, -10.6, 24.4, -5.2], [18, -5.4, 24.4, -5.4], [14, -15.6, 17.6, -15.4], [1, -11.8, 7.4, -11.8], [7.6, -15.8, 7.4, -3.6], [10.4, -11.6, 17.4, -11.4], [7.4, -8, 17.4, -7.8], [1.2, -6.2, 7.4, -6.2], [1, -11.8, 1.2, -3.6], [1.2, -3.6, 14.2, -3.4], [4.4, -11.8, 4.4, -6.4], [13.8, -7.8, 13.8, -3.4],
  // round the temples
  [6.2, 5, 16.4, 4.8], [11.4, 0.2, 11.2, 9.2], [16.4, 0.4, 16.4, 4.8], [7.8, 11, 11, 11], [8.2, 11, 8.4, 15.6], [1.8, 15.2, 8.4, 15.6], [1.6, 15.2, 1.6, 19.8], [10.8, 11, 10.6, 22], [10.8, 16.4, 21, 16.6], [10.8, 13.8, 14.6, 14], [21, 14, 21, 16.6], [24.2, 12.6, 24, 17.4], [21, 14, 24.2, 14], [-8, 27.4, -1, 24.4], [-1, 24.4, 8.8, 22.8],
  // the south
  [11.2, 19.2, 28, 19.2], [16, 19.2, 16.2, 29.4], [20.2, 19.2, 20.2, 25.2], [24.2, 17.4, 24.2, 29.4], [11, 25, 28, 25.2], [10.6, 22, 10.8, 29.6], [10.8, 29.6, 30.6, 29.2], [2.4, 28.6, 10.6, 28.8], [2.4, 28.6, 2.2, 33.2], [2.2, 33.2, 9.6, 33.6], [6.2, 28.8, 6.2, 33.4],
  // the west, lower and more broken
  [-29.4, 9, -13.8, 8.6], [-13.8, 5.4, -14, 24.8], [-22, 9, -21.8, 24.6], [-28.8, 16.8, -14, 16.8], [-28.8, 24.8, -14, 24.8], [-25.4, 16.8, -25.4, 24.8], [-18, 8.8, -18, 16.6], [-22.4, 29.8, -11.2, 29.6], [-18, 25, -18, 29.6], [-11.2, 29.6, -11.4, 36.4], [-24.4, -26.2, -24, -17.4], [-24, -17.4, -15.6, -17.8], [-15.6, -24, -15.6, -9.8], [-15.6, -9.8, -10.8, -9.6],
];

export function* ikaros(k: Kit, c: SiteCtx): Steps {
  const g = c.ground;
  yield* earthSteps();
  for (const [i, [a, b, d, e]] of FORT_OUTER.entries()) { ruinWall(k, c, [[a, b], [d, e]], i === 7 || i === 8 || i === 11 || i === 12 ? 1.1 : 1.8, i > 12 ? 0.95 : 1.15, 11 + i, { foot: 0.75, loose: 1.1 }); if (i % 2) yield; }
  yield;
  for (const [i, [x, z, w, d]] of FORT_TOWERS.entries()) { ruinRing(k, c, [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]], 1.25, 1.2, 60 + i * 7, { foot: 0.8, loose: 1.2 }); yield; }
  for (const [i, [a, b, d, e]] of FORT_ROOMS.entries()) { const w = i > FORT_ROOMS.length - 15; ruinWall(k, c, [[a, b], [d, e]], 0.58 + (i * 5 % 3) * 0.07, (w ? 0.5 : 0.68) + (i * 7 % 5) * 0.08, 200 + i, { foot: 0.32, loose: 0.75, keep: w ? 0.55 : 0.72 }); if (i % 4 === 3) yield; }
  yield;
  temple(k, c, -5.6, 9.6, 11.6, 7.8, true); yield;
  temple(k, c, -2.4, 18.9, 7.0, 5.6, false); yield;
  // the altars before their doors; the well in the yard; the long banks of what was dug out, east and south
  const altar = (x: number, z: number, w: number, d: number, courses: number, seed: number) => {
    const y = g(x, z), f = new Faces(), q = rng(seed);
    for (let j = 0; j < courses; j++) { const e = j ? 0 : 0.34, n = Math.max(1, Math.round((d + e) / 0.8)); for (let i = 0; i < n; i++) for (const s of [-1, 1]) stone(f, q, x + s * (w + e) / 4, y - 0.12 + j * 0.27, z - (d + e) / 2 + (d + e) * (i + 0.5) / n, (w + e) / 2 - 0.02, 0.27, (d + e) / n - 0.02, 0, CUT[Math.floor(q() * 4)]!, 0.08); }
    k.skin(earth()); f.put(k, 1); k.skin(null);
    k.solid(x, z, w + 0.3, d + 0.3, y - 0.2, y + 0.27 * courses - 0.12);
  };
  altar(5.4, 9.6, 1.3, 2.6, 3, 91); altar(4.6, 18.9, 0.9, 1.5, 2, 92);
  { const y = g(-8, -12), f = new Faces(), q = rng(93); for (let j = 0; j < 2; j++) for (let i = 0; i < 9; i++) { const a = (i + j * 0.5) / 9 * TAU; stone(f, q, -8 + Math.sin(a) * 0.95, y - 0.15 + j * 0.27, -12 + Math.cos(a) * 0.95, 0.66, 0.28, 0.34, a, ROCK[Math.floor(q() * 5)]!, 0.16); } k.skin(earth()); f.put(k, 1); k.skin(null); k.lod(1); k.cyl(-8, y + 0.04, -12, 0.85, 0.03, DARK, { seg: 9 }); k.solid(-8, -12, 1.9, 1.9, y - 0.2, y + 0.4); }
  yield;
  bank(k, c, [[41, -7], [40.6, 17]], 4.6, 1.1, 71); yield; bank(k, c, [[13, 44], [27, 43], [43.6, 41.4], [44.6, 31]], 3.8, 0.9, 72);
  yield;
  // the way in from the north, between the gate's towers to the temple; the notices; stones lying about
  k.skin(earth());
  track(k, c, [[0.6, -62], [0.4, -50], [-0.6, -34], [-1.2, -26], [-4.4, -20.5], [-3.4, -8], [1.5, 0]], 2.2, "#cdb486", "#cbb184", 0.045, EARTH.floor);
  k.skin(null);
  yield;
  panel(k, -4.6, -4.2, g(-4.6, -4.2), 0.25, "معبد إيكاروس", "Temple of Ikaros");
  panel(k, 5.4, -53.6, g(5.4, -53.6), Math.PI, "حصن إيكاروس الهلنستي", "Fort of Ikaros");
  yield;
  const q = rng(77), f = new Faces();
  for (let i = 0; i < 90; i++) { const x = -38 + q() * 76, z = -44 + q() * 84, s = 0.14 + q() * 0.3; if (Math.abs(x + 5) < 9 && Math.abs(z - 10) < 7) continue; stone(f, q, x, g(x, z) - 0.05, z, s * 1.3, s * 0.7, s, q() * 3, ROCK[i % 5]!, 0.3); }
  k.skin(earth()); f.put(k, 2); k.skin(null);
  for (const [x, z] of [[-9.4, -32], [9.4, -51.4], [4.6, -1.4]] as const) lamp(k, c.life, x, z, 3.2, g(x, z), "#5a5248");
  hang(k, c.life, "browse", 3, 4.6, Math.PI * 0.8, 3, 1.5, g(3, 4.6)); hang(k, c.life, "stroll", -6, -16, 0, 3, 4, g(-6, -16));
}

/** a floor of dressed slabs, `w` × `d`, its top at y and `h` deep: each a hair over or under the next, worn, a few cracked across */
function slabs(k: Kit, w: number, d: number, y: number, h: number, size: number, seed: number): void {
  const q = rng(seed), f = new Faces(), K = EARTH.plain, rows = Math.max(1, Math.round(d / size));
  for (let j = 0; j < rows; j++) {
    const z0 = -d / 2 + d * j / rows, z1 = -d / 2 + d * (j + 1) / rows, n = Math.max(1, Math.round(w / (size * 1.45)));
    let x = -w / 2;
    for (let i = 0; i < n; i++) {
      const e = i === n - 1 ? w / 2 : -w / 2 + w * (i + 1 + (q() - 0.5) * 0.34 + (j % 2 ? 0.24 : -0.24) * (i + 1 < n ? 1 : 0)) / n, g = 0.012, col = shade(CUT[Math.floor(q() * 4)]!, 0.92 + q() * 0.12), dk = shade(col, 0.6);
      const t = [0, 0, 0, 0].map(() => y - 0.004 - q() * 0.022) as [number, number, number, number], a: V3 = [x + g, t[0], z1 - g], b: V3 = [e - g, t[1], z1 - g], c: V3 = [e - g, t[2], z0 + g], o: V3 = [x + g, t[3], z0 + g];
      f.quad(a, b, c, o, col, col, col, col, 0, 1, 0, K);
      const edge = (p: V3, r: V3, ox: number, oz: number, deep: number) => f.quad([p[0], y - deep, p[2]], [r[0], y - deep, r[2]], r, p, dk, dk, col, col, ox, 0, oz, K);
      edge(a, b, 0, 1, j === rows - 1 ? h : 0.05); edge(o, c, 0, -1, j ? 0.05 : h); edge(b, c, 1, 0, i === n - 1 ? h : 0.05); edge(a, o, -1, 0, i ? 0.05 : h);
      x = e;
    }
  }
  // (what shows down the joints)
  const dark = linear("#7d6c50");
  f.quad([-w / 2 + 0.03, y - 0.045, d / 2 - 0.03], [w / 2 - 0.03, y - 0.045, d / 2 - 0.03], [w / 2 - 0.03, y - 0.045, -d / 2 + 0.03], [-w / 2 + 0.03, y - 0.045, -d / 2 + 0.03], dark, dark, dark, dark, 0, 1, 0, K);
  f.put(k, 0);
}

/**
 * A small temple as it stands dug out, `w` long to its door (+x) and `d` across: two steps of dressed
 * stone paved in slabs, the cella's walls in a course or two of blocks to a man's knee, the threshold;
 * before it the porch between its walls' ends, with its two columns' bases and what's left of a drum on
 * one (`big`: Temple A, some of its walls a course higher); the statue's plinth at the back.
 */
function temple(k: Kit, c: SiteCtx, x: number, z: number, w: number, d: number, big: boolean): void {
  const y = ground(c, x, z, w, d, 0) - 0.12, q = rng(big ? 5 : 6);
  k.place(x, y, z, 0, () => {
    k.skin(earth());
    slabs(k, w + 1.1, d + 1.1, 0.2, 0.8, 0.72, big ? 21 : 22); k.solid(0, 0, w + 1.1, d + 1.1, -0.6, 0.2);
    slabs(k, w + 0.4, d + 0.4, 0.4, 0.22, 0.8, big ? 23 : 24); k.solid(0, 0, w + 0.4, d + 0.4, 0.2, 0.4);
    const y0 = 0.39, t = 0.6, porch = big ? 3.4 : 2.0, div = w / 2 - porch, C = 0.29, f = new Faces();
    // (the walls: blocks a course on a course, each laid over the joint of those under it, the upper ones gone here and there)
    const run = (x0: number, z0: number, x1: number, z1: number, courses: number) => {
      const L = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(-(z1 - z0), x1 - x0), top: number[] = [];
      for (let j = 0; j < courses; j++) {
        const n = Math.max(1, Math.round(L / (0.62 + (j % 2) * 0.16)));
        for (let i = 0; i < n; i++) {
          const s = Math.min(1, Math.max(0, (i + 0.5) / n)), u = Math.floor(s * 12);
          if (j && ((top[u] ?? 0) < j || q() < 0.12 + j * 0.3)) continue;
          for (let v = Math.floor(i / n * 12); v <= Math.floor((i + 1) / n * 12 - 0.01); v++) top[v] = j + 1;
          // (some are gone two abreast, some one stone thick)
          const across = q() < 0.55 ? [0] : [-0.5, 0.5];
          for (const a of across) { const m = a * t * 0.5, px = x0 + (x1 - x0) * s, pz = z0 + (z1 - z0) * s; stone(f, q, px + Math.sin(yaw) * m, y0 + j * C, pz + Math.cos(yaw) * m, L / n - 0.025, C * (0.9 + q() * 0.14), t / across.length - 0.02, yaw + (q() - 0.5) * 0.03, shade(CUT[Math.floor(q() * 4)]!, 0.9 + q() * 0.14), 0.07); }
        }
      }
      k.solid((x0 + x1) / 2, (z0 + z1) / 2, L, t, y0, y0 + C * Math.max(1, courses - 0.8), yaw);
    };
    const H = big ? 2 : 1, zz = d / 2 - t / 2;
    run(-w / 2 + t / 2, -zz, -w / 2 + t / 2, zz, H);
    for (const s of [-1, 1]) { run(-w / 2 + t, s * zz, div - t / 2, s * zz, H); run(div + t / 2, s * zz, w / 2, s * zz, 1); run(div, s * (zz - t / 2), div, s * 0.95, H); }
    f.put(k, 0);
    k.box(div, y0 - 0.02, 0, t, 0.1, 1.9, DRESSED[2], PLAIN);
    // the columns between the porch walls' ends: moulded bases, one drum still on its own
    for (const s of [-1, 1]) {
      const cz = s * d * 0.18, cx = w / 2 - 0.5, r = big ? 0.42 : 0.3;
      k.box(cx, y0 - 0.02, cz, r * 2.9, 0.16, r * 2.9, DRESSED[1], PLAIN); k.cyl(cx, y0 + 0.14, cz, r * 1.35, 0.17, DRESSED[2], { seg: 14, top: r * 1.28, ...PLAIN }); k.cyl(cx, y0 + 0.31, cz, r * 1.12, 0.1, DRESSED[1], { seg: 14, ...PLAIN }); k.cyl(cx, y0 + 0.41, cz, r * 1.24, 0.12, DRESSED[2], { seg: 14, top: r * 1.02, ...PLAIN });
      const up = big && s > 0 ? 0.62 : s > 0 ? 0.3 : 0;
      if (up) { k.cyl(cx, y0 + 0.53, cz, r, up, DRESSED[0], { seg: 14, top: r * 0.985, ...PLAIN }); k.lod(2); for (let a = 0; a < 14; a++) { const e = a / 14 * TAU; k.box(cx + Math.cos(e) * r * 0.985, y0 + 0.54, cz + Math.sin(e) * r * 0.985, 0.03, up - 0.03, 0.035, "#a39373", { yaw: -e, ...PLAIN }); } k.lod(0); }
      k.solid(cx, cz, r * 2.2, r * 2.2, y0, y0 + 0.5 + up);
    }
    k.box(-w / 2 + 1.5, y0 - 0.02, 0, 1.1, 0.42, 1.7, DRESSED[1], PLAIN); k.box(-w / 2 + 1.5, y0 + 0.4, 0, 0.96, 0.08, 1.56, DRESSED[2], PLAIN); k.solid(-w / 2 + 1.5, 0, 1.1, 1.7, y0, y0 + 0.48);
    // drums and blocks where they fell
    k.lod(1);
    if (big) for (const [a, b, r, s] of [[w / 2 + 2.2, -4.6, 0.4, 0.3], [w / 2 + 1.1, -5.8, 0.38, 1.4], [-2, d / 2 + 1.7, 0.36, 2.2]] as const) k.place(a, -0.02 + r * 0.8, b, s, () => k.cyl(-0.35, 0, 0, r, 0.7, DRESSED[0], { seg: 14, axis: "x", ...PLAIN }));
    const fell = new Faces();
    for (let i = 0; i < (big ? 14 : 7); i++) { const e = q() * TAU, l = 1 + q() * 0.8, px = Math.cos(e) * (w / 2 + l), pz = Math.sin(e) * (d / 2 + l), s = 0.3 + q() * 0.3; stone(fell, q, px, c.ground(x + px, z + pz) - y - 0.07, pz, s * 1.6, s * 0.8, s, q() * 3, shade(CUT[i % 4]!, 0.94), 0.16); }
    fell.put(k, 1);
  });
}

// ---- the Bronze Age -----------------------------------------------------------------------------------

/** the Bronze Age town's great buildings beside the fort, as they lie open: the palace, the temples north and south of it, the older dig under its roof */
export function* dilmun(k: Kit, c: SiteCtx): Steps {
  const g = c.ground;
  yield* earthSteps();
  // the "palace": a square of thick walls, its hall and store rooms, the bases of the hall's four pillars
  ruinRing(k, c, [[0.4, 1.4], [10.4, -3.4], [22.4, -1.8], [21.2, 10.4], [3, 12]], 1.5, 0.95, 400, { foot: 0.6, loose: 1.6 });
  yield;
  for (const [i, w] of ([[7, 0.4, 7.4, 10.4], [7.2, 5.6, 21, 4.4], [13.6, -1.6, 14.4, 9.8], [18, 4.8, 18, 9.8], [2.4, 7, 7.2, 6.6], [17.6, -1.6, 17.8, 4.4], [10.4, 5.4, 10.6, 10.6]] as const).entries()) ruinWall(k, c, [[w[0], w[1]], [w[2], w[3]]], 0.9, 0.74, 420 + i, { loose: 1.6 });
  yield;
  // the temple north of it: a square within a square, its two round altars, the benches
  ruinRing(k, c, [[-0.9, -20.4], [8.4, -21.5], [11.2, -7.4], [0.7, -6.2]], 1.4, 1.0, 440, { foot: 0.6, loose: 1.6 });
  ruinRing(k, c, [[1.7, -18.6], [6.3, -19.1], [7.9, -10.6], [1.8, -9.6]], 0.7, 0.8, 450, { loose: 1.6 });
  yield;
  for (const [n, [x, z]] of ([[3.6, -15.6], [5.0, -12.2]] as const).entries()) {
    const y = g(x, z), f = new Faces(), q = rng(97 + n);
    for (let j = 0; j < 2; j++) for (let i = 0; i < 10; i++) { const a = (i + j * 0.5) / 10 * TAU; stone(f, q, x + Math.sin(a) * 0.8, y - 0.1 + j * 0.27, z + Math.cos(a) * 0.8, 0.54, 0.28, 0.42, a, CUT[Math.floor(q() * 4)]!, 0.12); }
    k.skin(earth()); f.put(k, 1); k.lod(1); k.cyl(x, y - 0.1, z, 0.68, 0.5, "#a08d6c", { seg: 12, gloss: EARTH.floor }); k.skin(null);
    k.solid(x, z, 1.5, 1.5, y - 0.1, y + 0.42);
  }
  ruinRing(k, c, [[16.5, -19.4], [16.5, -5.6], [24.6, -6.2], [24.8, -18.6]], 0.8, 0.7, 460, { loose: 1.5 });
  ruinWall(k, c, [[16.5, -12], [24.7, -12.4]], 0.7, 0.6, 470, { loose: 1.5 });
  yield;
  // the houses to the south and west
  for (const [i, w] of ([[-10.4, 20.8, 0.8, 16.6], [-17.2, 24, -1.8, 23.1], [-11.2, 20, -8.8, 30.8], [-5, 18.8, -4.4, 26.6], [-14.8, 24.2, -13.6, 31], [-13.6, 31, -4.6, 29.6], [-24.2, 6.8, -14, 7.6], [-14, 7.6, -13.9, 15.6], [-13.9, 15.6, -23.4, 15.5], [-23.4, 15.5, -24.2, 6.8], [-19, 7.4, -18.8, 15.4], [-23.8, 11.4, -19, 11.6], [-1.8, 23.1, -4.6, 29.6]] as const).entries()) { ruinWall(k, c, [[w[0], w[1]], [w[2], w[3]]], 0.75, 0.62 + (i % 3) * 0.1, 480 + i, { loose: 1.5 }); if (i % 4 === 3) yield; }
  yield;
  // the shelter over the older dig: a white roof on steel posts, its low end south, the trench rope round it
  const S: P2[] = [[-22.6, -25.6], [-9.4, -23.2], [-13.9, -3.6], [-25, -4.4]], hs = [4.3, 4.3, 3.5, 3.5], mid = (i: number, t: number) => { const a = S[i]!, b = S[(i + 1) % 4]!; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] as P2; };
  const p = S.map((q, i) => [q[0], g(...q) + hs[i]!, q[1]] as V3);
  k.lod(0);
  k.quad(p[3]!, p[2]!, p[1]!, p[0]!, "#f2f1ec", { both: true });
  for (let i = 0; i < 4; i++) { const a = p[i]!, b = p[(i + 1) % 4]!; k.beam(...a, ...b, 0.18, "#c5cacc"); }
  for (let i = 0; i < 4; i++) for (const t of i % 2 ? [0, 1 / 3, 2 / 3] : [0]) { const m = mid(i, t), h = hs[i]! + (hs[(i + 1) % 4]! - hs[i]!) * t, y = g(...m); k.lod(1); k.cyl(m[0], y - 0.3, m[1], 0.09, h + 0.25, "#c5cacc", { seg: 6, caps: false }); k.solid(m[0], m[1], 0.2, 0.2, y, y + h); }
  for (const [i, w] of ([[-20.6, -21.6, -12.4, -20.2], [-20.6, -21.6, -22.4, -8], [-22.4, -8, -14.8, -7.2], [-14.8, -7.2, -12.4, -20.2], [-21.4, -15, -13.8, -13.8], [-17.4, -14.2, -18.4, -7.8]] as const).entries()) ruinWall(k, c, [[w[0], w[1]], [w[2], w[3]]], 0.7, 0.62, 500 + i, { loose: 1.5 });
  yield;
  panel(k, 8, 21.5, g(8, 21.5), -0.2, "آثار دلمون · العصر البرونزي", "Dilmun Palace & Temples");
  k.skin(earth()); track(k, c, [[2, 44], [4, 30], [3, 19], [-2.6, 6], [-5, -8], [-4, -26]], 2.2, "#cdb486", "#cbb184", 0.045, EARTH.floor); k.skin(null);
  lamp(k, c.life, 10.5, 21, 3.2, g(10.5, 21), "#5a5248"); lamp(k, c.life, -6, -14, 3.2, g(-6, -14), "#5a5248");
  hang(k, c.life, "browse", 4, 19.4, 0, 3, 1.5, g(4, 19.4));
}

/** a roof sloping up from all four walls to a ridge along x (a point, if it's square), its eaves at `y` */
function hip(k: Kit, w: number, d: number, y: number, h: number, col: string): void {
  const a = w / 2, b = d / 2, r = Math.max(0, a - b);
  k.quad([-a, y, b], [a, y, b], [r, y + h, 0], [-r, y + h, 0], col); k.quad([a, y, -b], [-a, y, -b], [-r, y + h, 0], [r, y + h, 0], col);
  k.tri([a, y, b], [a, y, -b], [r, y + h, 0], col); k.tri([-a, y, -b], [-a, y, b], [-r, y + h, 0], col);
  k.quad([-a, y - 0.02, -b], [a, y - 0.02, -b], [a, y - 0.02, b], [-a, y - 0.02, b], "#cfc2a8");
}

/** Tell Sa'ad, by the harbour: the fenced ground with the old dig's four squares, the brown-roofed rest house over the slope */
export function* tellSaad(k: Kit, c: SiteCtx): Steps {
  yield* earthSteps();
  const g = c.ground, F: P2[] = [[-10.6, -67], [72.8, 23.2], [25.5, 67], [-72.4, -8.6]];
  // the fence round it, open at the car park
  for (let i = 0; i < 4; i++) {
    const a = F[i]!, b = F[(i + 1) % 4]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(L / 6), yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    for (let j = 0; j < n; j++) {
      const s = (j + 0.5) / n, x = a[0] + (b[0] - a[0]) * s, z = a[1] + (b[1] - a[1]) * s, y = g(x, z);
      if (i === 3 && Math.abs(s - 0.607) < 0.06) continue;
      k.lod(1); k.box(x, y - 0.2, z, L / n, 0.5, 0.25, STONE[0], { yaw }); k.box(x, y + 0.3, z, L / n, 1.3, 0.03, "#8b8f8c", { yaw }); k.solid(x, z, L / n, 0.25, y - 0.2, y + 1.6, yaw);
      k.box(x - (b[0] - a[0]) / n / 2, y - 0.2, z - (b[1] - a[1]) / n / 2, 0.1, 1.95, 0.1, "#6f7270", { yaw });
    }
  }
  yield;
  sheet(k, [[-37.6, -44.6], [-39.4, -46.7], [-33.4, -52.6], [-31.4, -50], [-10, -53], [28, -14], [8, -2], [-30, -30]], [], 9, (x, z) => ({ y: g(x, z) + 0.04, col: linear("#a59a86") }));
  // the rest house: rooms under brown pitched roofs, stepped along the slope
  const yaw = -0.58;
  for (const [x, z, w, d, h] of [[-14.5, -5.4, 21, 14.5, 3.4], [4.4, 3, 13.5, 8.6, 3.1], [20, -8.4, 8.4, 6.4, 2.9], [6.2, 12.5, 6.8, 5, 2.8]] as const) k.place(x, ground(c, x, z, w, d, yaw) - 0.05, z, yaw, () => {
    k.lod(0); k.skin(earth()); k.box(0, -0.8, 0, w, h + 0.8, d, "#d9cbb0", { gloss: EARTH.plaster, night: 0.3 }); k.skin(null); k.box(0, -0.84, 0, w + 0.16, 1.09, d + 0.16, "#a8977a"); k.solid(0, 0, w, d, -0.8, h + 0.6);
    hip(k, w + 1.5, d + 1.5, h, Math.min(w, d) * 0.2, "#7a4634");
    k.lod(1); const n = Math.max(1, Math.round(w / 4.2));
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const px = -w / 2 + w * (i + 0.5) / n, door = s < 0 && i === 0; k.box(px, door ? 0.05 : 1.0, s * (d / 2 + 0.02), door ? 1.1 : 1.5, door ? 2.1 : 1.1, 0.06, door ? "#5a4030" : "#3b4a50", { gloss: door ? 0 : 0.6, night: door ? 0 : 0.35 }); if (door) { k.box(px, -0.6, s * (d / 2 + 0.55), 1.7, 0.7, 0.9, "#a8977a"); k.solid(px, s * (d / 2 + 0.55), 1.7, 0.9, -0.6, 0.1); } else { k.box(px, 0.92, s * (d / 2 + 0.07), 1.66, 0.08, 0.14, "#efe6d2"); k.box(px, 2.1, s * (d / 2 + 0.05), 1.66, 0.1, 0.1, "#efe6d2"); k.box(px, 1, s * (d / 2 + 0.055), 0.06, 1.1, 0.03, "#efe6d2"); } }
    for (const s of [-1, 1]) for (const v of d > 7 ? [-0.24, 0.24] : [0]) k.box(s * (w / 2 + 0.02), 1.0, v * d, 0.06, 1.1, 1.4, "#3b4a50", { gloss: 0.6, night: 0.35 });
  });
  yield;
  // the old dig: four squares, the walks left standing between them, the footings in each
  yield* k.steps(29, g(29, 31), 31, -0.68, (function* (): Steps {
    for (const [i, [x, z]] of ([[-7.4, -7.4], [7.4, -7.4], [7.4, 7.4], [-7.4, 7.4]] as const).entries()) {
      const at = (u: number, v: number): P2 => [x + u, z + v], flatC = { ...c, ground: (u: number, v: number) => { const p = [29 + u * Math.cos(-0.68) + v * Math.sin(-0.68), 31 - u * Math.sin(-0.68) + v * Math.cos(-0.68)] as const; return g(p[0], p[1]) - g(29, 31); } } as SiteCtx;
      ruinRing(k, flatC, [at(-6, -6), at(6, -6), at(6, 6), at(-6, 6)], 0.9, 0.55, 600 + i * 9, { foot: 0.4, loose: 1.4 });
      yield;
      ruinWall(k, flatC, [at(-5.4, i % 2 ? 1 : -1.4), at(5.4, i % 2 ? 0.6 : -1)], 0.6, 0.48, 640 + i, { loose: 1.5 }); ruinWall(k, flatC, [at(i % 2 ? 1.6 : -1.2, -5.4), at(i % 2 ? 1.2 : -1.6, 0)], 0.55, 0.44, 650 + i, { loose: 1.5 });
      yield;
      ruinWall(k, flatC, [at(i % 2 ? -2.4 : 2.6, 0.8), at(i % 2 ? -2.2 : 2.4, 5.4)], 0.55, 0.42, 660 + i, { loose: 1.5 });
      yield;
    }
  })());
  panel(k, 12, 22, g(12, 22), 0.4, "تل سعد · مستوطنة دلمونية", "Tell Sa'ad · Dilmun settlement");
  lamp(k, c.life, 10, 24, 3.2, g(10, 24), "#5a5248"); lamp(k, c.life, -2, -14, 4, g(-2, -14), "#5a5248");
  hang(k, c.life, "browse", 14, 25, 0.6, 3, 1.5, g(14, 25));
}

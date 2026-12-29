/**
 * The dunes: a field or two of real ones, close by winter camps that hire buggies out. Long crests across the shamal (which
 * blows from the north-west, all summer), each its own height along its length, sagging into passes where it's low and
 * running on ahead there, as low sand does; a long easy climb on the windward side, a rounded brink, and the slip face
 * beyond it at the steepest dry sand lies. Flat hard-blown sand between them.
 *
 * A pure function of where you are, taken into the ground's own height (ground.ts): what's drawn, what the wheels and feet
 * stand on and what every tile's edge meets are one shape. Off roads, sites and the coast.
 */
export interface DuneField {
  /** its middle (world metres) and how far it reaches from there, at most */
  x: number; z: number; r: number; seed: number;
  /** the highest its crests stand, m, and how far from one to the next */
  high: number; step: number;
}
/** where they are: tests/dunes.test.ts holds them clear of every road and site */
export const DUNE_FIELDS: readonly DuneField[] = [
  // north-west of the big hired camp under Mutla Ridge (camp13)
  { x: -29706, z: -6866, r: 256, seed: 3, high: 8.2, step: 84 },
  // inland of the one at Julaia (camp22)
  { x: 17604, z: 57672, r: 250, seed: 11, high: 6.8, step: 74 },
];

/** down the wind: from the north-west to the south-east (x east, z south) */
const WX = Math.SQRT1_2, WZ = Math.SQRT1_2;
/** the slip face's slope (30½°), and how many times its height a dune's windward side is long */
const SLIP = 0.589, LEE = 8.4;
/** its edge fades over this, m */
const EDGE = 75;

const smooth = (e0: number, e1: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
function hash(i: number, j: number): number { let h = (Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
/** a smooth wandering line, 0 … 1, its own for each `k` */
function line(x: number, k: number): number { const i = Math.floor(x), f = x - i, u = f * f * f * (f * (f * 6 - 15) + 10), a = hash(i, k), b = hash(i + 1, k); return a + (b - a) * u; }
const wander = (x: number, k: number): number => 0.8 * line(x, k) + 0.2 * line(x * 1.9 + 7.7, k + 31);

/** how much of the field there is at an offset from its middle, 0 … 1: its edge is no circle */
function share(f: DuneField, dx: number, dz: number): number {
  const d = Math.hypot(dx, dz);
  if (d >= f.r) return 0;
  const a = Math.atan2(dz, dx), edge = f.r * (0.86 + 0.07 * Math.sin(a * 2 + f.seed) + 0.07 * Math.sin(a * 3 + f.seed * 1.7));
  return 1 - smooth(edge - EDGE, edge, d);
}
/** ridge `n`'s height where it's crossed at `c` along it (before the field's edge takes from it), and how far down the wind its crest is there */
const heightOf = (f: DuneField, n: number, c: number): number => f.high * (0.42 + 0.58 * smooth(0.12, 0.8, wander(c / 92 + n * 3.7, f.seed + n * 17)));
const crestOf = (f: DuneField, n: number, c: number, h: number): number => (n + 0.34 * (line(n * 0.93 + 0.5, f.seed + 5) - 0.5)) * f.step + 42 * (wander(c / 118 + n * 5.1, f.seed + n * 13 + 3) - 0.5) + 15 * (1 - h / f.high);

/** the smaller and the greater of two, their meeting rounded over `k` m */
const smin = (a: number, b: number, k: number): number => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a: number, b: number, k: number): number => -smin(-a, -b, k);

const NONE = { h: 0, share: 0 };
const out = { h: 0, share: 0 };
/** What the dunes add to the ground at (x, z), m, and how much of a dune field there is there, 0 … 1 (the same object each time). */
export function dunesAt(x: number, z: number, fields: readonly DuneField[] = DUNE_FIELDS): Readonly<{ h: number; share: number }> {
  for (const f of fields) {
    const dx = x - f.x, dz = z - f.z;
    if (Math.abs(dx) >= f.r || Math.abs(dz) >= f.r) continue;
    const here = share(f, dx, dz);
    if (here <= 0) continue;
    // (down the wind, and across it)
    const s = dx * WX + dz * WZ, c = dz * WX - dx * WZ, reach = f.high * LEE, n0 = Math.floor((s - 62) / f.step) - 1, n1 = Math.ceil((s + reach + 40) / f.step);
    let h = 0;
    for (let n = n0; n <= n1; n++) {
      const own = heightOf(f, n, c), at = crestOf(f, n, c, own), d = s - at;
      if (d < -reach || d > 30) continue;
      // (as high as the field lets it be at its crest: lower towards the edge, not cut off)
      const H = own * share(f, at * WX - c * WZ, at * WZ + c * WX);
      if (H < 0.05) continue;
      // (a crest that bends is crossed askew: its slip face no steeper for that)
      const e = (crestOf(f, n, c + 2, heightOf(f, n, c + 2)) - crestOf(f, n, c - 2, heightOf(f, n, c - 2))) / 4, k = SLIP / Math.sqrt(1 + e * e);
      const a = Math.min(1, Math.max(0, -d / (H * LEE))), up = H * (1 - a) * (1 - a) * (1 + 2 * a), down = H * 1.02 - k * d;
      // (the brink rounded over a few metres, as the wind leaves it: a sharp one would be a saw's edge on the ground's two-metre grid)
      const y = Math.min(smin(up, down, Math.min(1.7, H * 0.35)), H);
      // (its foot run out into what it stands on; nothing where it isn't)
      if (y > 0) h = h > 0 ? smax(h, y, Math.min(1.2, y, h)) : y;
    }
    // (the hard sand between them isn't quite flat; and all of it's gone by the edge)
    // (every foot eased into the flat over its last hand's height: no crease to bump over)
    h = h < 0.7 ? (h * h) / 1.4 : h - 0.35;
    h += here * 0.28 * wander(x / 23 + 4.1, Math.floor(f.seed)) * wander(z / 27 + 1.3, Math.floor(f.seed) + 9);
    out.h = h * smooth(0, 0.12, here); out.share = here;
    return out;
  }
  return NONE;
}

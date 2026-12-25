/**
 * How a vehicle in the traffic moves so that nothing about it is sudden.
 *
 * - Its speed: the driver's foot moves gradually, so the acceleration itself changes at a
 *   comfortable rate (`easeAcc`), quicker only as the braking called for gets firmer, and at once in
 *   an emergency; the brakes are eased off as it comes to rest, so a stop ends softly.
 * - A move across the road (a lane change, a bus pulling in to the kerb): along an S whose sideways
 *   speed and acceleration both start and end at nothing (`sweep`), so its nose turns into the move
 *   and straightens out of it as a car's does.
 * - A turn from one road onto another (a junction, a U-turn, one piece of road running on into the
 *   next): along a curve that leaves the first road and joins the second with its steering straight
 *   (`bendSet`), bending most in the middle, and gone along at an even speed (`bendStep`).
 *
 * Plain numbers in and out: no three.js, and nothing is made per call.
 */

// ---- speed ---------------------------------------------------------------------------------------

/** how fast a driver's acceleration changes in ordinary driving, m/s³ */
export const JERK = 2;
/** braking firmer than this is no longer ordinary (m/s²): the foot moves faster; beyond `CRISIS` it's an emergency stop, at once */
export const FIRM = 3.2, CRISIS = 6.5;

/** a foot stamped on the brake for somebody who's stepped out: about a quarter of a second to the most the tyres have, m/s³ */
export const STAMP = 32;

/** the most the last of a stop's braking changes by, m/s³ */
const SETTLE = 5;

/**
 * The acceleration a driver has `dt` seconds on (m/s²), having had `acc` and now wanting `want`,
 * doing `v` m/s. Ordinary changes come at `JERK`; braking firmer than `FIRM` comes on faster the
 * firmer it is, and an emergency stop at once. Coming to rest, the brakes are eased off with the
 * speed, so it stops without a nod. `most`: the quickest it may change (`STAMP`, for people), m/s³.
 * `room`: the metres there are to stop in, where that's all there is (somebody stood in the way): the
 * foot stays down for as long as stopping within them takes, and comes up the quicker for it.
 */
export function easeAcc(acc: number, want: number, v: number, dt: number, most = 400, room = Infinity): number {
  // (the firmer of what it has and what it wants: coming off hard braking is as quick as going onto it)
  const hard = want < acc ? want : acc;
  let jerk = JERK;
  if (hard < -FIRM) {
    if (hard <= -CRISIS) jerk = 400;
    else { const over = (-hard - FIRM) / (CRISIS - FIRM); jerk += over * over * 28; }
    if (jerk > most) jerk = most;
  }
  let a = want > acc ? Math.min(want, acc + jerk * dt) : Math.max(want, acc - jerk * dt);
  // (the last of a stop: no more braking than brings it to rest gently from this speed)
  if (a < 0) {
    // (nor, below a walk, any quicker for having braked hard till then: that's the nod at the end)
    // (a foot stamped down comes up over the last couple of metres a second, not all at once at a walk)
    let lift = v < 1 ? SETTLE : most < 400 ? SETTLE + (v - 1) * 11 : jerk;
    // (eased off at a steady rate from here it runs on v^1.5 × √(2 / 9 rate) m: no slower than fits)
    // (none left: as quick as it went down)
    if (room < 4) { const need = room > 0.005 ? v * v * v / (4.5 * room * room) : most; if (need > lift) lift = need < most ? need : most; }
    const soft = -Math.sqrt(2 * (jerk > lift ? lift : jerk) * (v > 0 ? v : 0)) - 0.04;
    if (a < soft) a = soft;
  }
  return a;
}

// ---- across the road -----------------------------------------------------------------------------

/**
 * The S a vehicle moves across the road along. Fills `k` (six numbers) with how far it is from where
 * it's going, by how much of the move is done (`u`, 0 … 1): starting `y` away, with the sideways
 * slope `s` and bend `b` it has now (per unit of `u`), and arriving with neither.
 */
export function sweep(k: Float64Array, y: number, s: number, b: number): void {
  k[0] = y; k[1] = s; k[2] = b / 2;
  k[3] = -10 * y - 6 * s - 1.5 * b;
  k[4] = 15 * y + 8 * s + 1.5 * b;
  k[5] = -6 * y - 3 * s - 0.5 * b;
}

/** how far from where it's going, `u` of the way through a sweep */
export const sweepAt = (k: Float64Array, u: number): number => k[0]! + u * (k[1]! + u * (k[2]! + u * (k[3]! + u * (k[4]! + u * k[5]!))));
/** its slope there (per unit of `u`) */
export const sweepSlope = (k: Float64Array, u: number): number => k[1]! + u * (2 * k[2]! + u * (3 * k[3]! + u * (4 * k[4]! + u * 5 * k[5]!)));
/** and its bend (per unit of `u`, squared) */
export const sweepBend = (k: Float64Array, u: number): number => 2 * k[2]! + u * (6 * k[3]! + u * (12 * k[4]! + u * 20 * k[5]!));

/** how long a lane change is planned to take at speed `v` (m/s), in seconds at that speed: in the event about three and a half in town, five on a motorway */
export const laneTime = (v: number): number => (v < 10 ? 3 : v > 28 ? 4.2 : 3 + (v - 10) * (1.2 / 18));

/** seconds a move `wide` metres across takes at speed `v`: a whole lane's width the whole of a lane change, a small move less */
export function laneSecs(v: number, wide: number): number {
  const part = 0.35 + Math.abs(wide) / 5;
  return laneTime(v) * (part < 1 ? part : 1);
}

/**
 * Metres of road a move `wide` metres across takes at speed `v`: as long as it lasts at that speed,
 * and never shorter than a car can swing across (so the slower it goes, the less it moves sideways
 * for each metre forward: it never slides).
 */
export function laneRun(v: number, wide: number): number {
  const least = 5 + 2.2 * Math.abs(wide);
  const run = v * laneSecs(v, wide);
  return run > least ? run : least;
}

// ---- round a turn --------------------------------------------------------------------------------

/** what `bendAt` found: the point, and the way the curve runs there (not a unit vector: its length is metres per unit of `u`) */
export let BX = 0, BZ = 0, BTX = 0, BTZ = 1;
/** what `bendSet` found: the curve's length (m), the sharpest it bends (1/m), and how far along each heading it runs before it bends (shares of the way across: `bendLike` takes them) */
export let BLEN = 1, BMAX = 0, BR0 = 0.2, BR1 = 0.2;

/**
 * The curve of a turn, into `b` (twelve numbers: six points): from (x0, z0) heading (hx0, hz0) to
 * (x1, z1) heading (hx1, hz1). Its first three points lie along the first heading and its last three
 * along the second, so it leaves and arrives with the steering straight and bends most in the
 * middle; or, where the road it leaves or joins is itself bending there (`k0`, `k1`: 1/m, turning
 * to the right of the heading +), with the steering just as that road has it. How far along each
 * heading it runs before it bends is chosen to keep its sharpest bend as wide as the place allows:
 * a corner with more road on one side of it than the other, or a join with hardly any on one, is
 * still taken in one even sweep. Leaves its length in `BLEN` and its sharpest bend in `BMAX`.
 */
export function bendSet(b: Float64Array, x0: number, z0: number, hx0: number, hz0: number, x1: number, z1: number, hx1: number, hz1: number, k0 = 0, k1 = 0): void {
  const dist = Math.hypot(x1 - x0, z1 - z0), t = (1 - (hx0 * hx1 + hz0 * hz1)) / 2;
  b[0] = x0; b[1] = z0; b[10] = x1; b[11] = z1;
  let r0 = 0.2 + 0.25 * t * t, r1 = r0;
  bendEnds(b, dist * r0, dist * r1, hx0, hz0, hx1, hz1, k0, k1);
  let best = sharpest(b, 12);
  // (an all but straight one is as good as it needs to be)
  if (best > 0.004) {
    for (let step = 0.12; step > 0.02; step *= 0.5) {
      for (let way = 0; way < 6; way++) {
        const n0 = r0 + (way === 0 || way === 4 ? step : way === 1 || way === 5 ? -step : 0), n1 = r1 + (way === 2 || way === 4 ? step : way === 3 || way === 5 ? -step : 0);
        if (n0 < 0.06 || n1 < 0.06 || n0 > 0.7 || n1 > 0.7) continue;
        bendEnds(b, dist * n0, dist * n1, hx0, hz0, hx1, hz1, k0, k1);
        const k = sharpest(b, 12);
        if (k < best * 0.995) { best = k; r0 = n0; r1 = n1; way = -1; }
      }
    }
    bendEnds(b, dist * r0, dist * r1, hx0, hz0, hx1, hz1, k0, k1);
  }
  BR0 = r0; BR1 = r1;
  measure(b, k0, k1);
}

/** The same, its shape chosen already (`r0`, `r1`: what `bendSet` left in `BR0`, `BR1` for much the same turn). */
export function bendLike(b: Float64Array, x0: number, z0: number, hx0: number, hz0: number, x1: number, z1: number, hx1: number, hz1: number, k0: number, k1: number, r0: number, r1: number): void {
  const dist = Math.hypot(x1 - x0, z1 - z0);
  b[0] = x0; b[1] = z0; b[10] = x1; b[11] = z1;
  bendEnds(b, dist * r0, dist * r1, hx0, hz0, hx1, hz1, k0, k1);
  measure(b, k0, k1);
}

/** a curve's length and its sharpest bend, from points along it, into `BLEN` and `BMAX` */
function measure(b: Float64Array, k0: number, k1: number): void {
  const N = 16;
  let len = 0, px = b[0]!, pz = b[1]!;
  for (let i = 1; i <= N; i++) {
    bendAt(b, i / N);
    len += Math.hypot(BX - px, BZ - pz);
    px = BX; pz = BZ;
  }
  BLEN = len > 0.5 ? len : 0.5;
  BMAX = Math.max(sharpest(b, 24), Math.abs(k0), Math.abs(k1));
}

/** The four points of a turn's curve between its ends: `a0` and `a1` apart along each heading, the inner two off its line by what gives the curve the road's own bend there. */
function bendEnds(b: Float64Array, a0: number, a1: number, hx0: number, hz0: number, hx1: number, hz1: number, k0: number, k1: number): void {
  const x0 = b[0]!, z0 = b[1]!, x1 = b[10]!, z1 = b[11]!, most0 = a0 * 0.5, most1 = a1 * 0.5;
  let e0 = 1.25 * k0 * a0 * a0, e1 = 1.25 * k1 * a1 * a1;
  e0 = e0 > most0 ? most0 : e0 < -most0 ? -most0 : e0;
  e1 = e1 > most1 ? most1 : e1 < -most1 ? -most1 : e1;
  b[2] = x0 + hx0 * a0; b[3] = z0 + hz0 * a0;
  b[4] = x0 + hx0 * 2 * a0 - hz0 * e0; b[5] = z0 + hz0 * 2 * a0 + hx0 * e0;
  b[6] = x1 - hx1 * 2 * a1 - hz1 * e1; b[7] = z1 - hz1 * 2 * a1 + hx1 * e1;
  b[8] = x1 - hx1 * a1; b[9] = z1 - hz1 * a1;
}

/** m: a curve that takes up its bend over less road than this has to be driven as slowly as one that much sharper */
const TAKE_UP = 2.4;
/**
 * The sharpest a turn's curve bends, 1/m, looked at in `n` places along it: or, where it goes from
 * straight to bent all at once, what's as hard to drive (the wheel would have to be flung over).
 */
function sharpest(b: Float64Array, n: number): number {
  let most = 0, was = bendCurve(b, 0);
  for (let i = 1; i <= n; i++) {
    const bend = bendCurve(b, i / n), k = bend < 0 ? -bend : bend, ds = Math.sqrt(BTX * BTX + BTZ * BTZ) / n;
    const more = Math.abs(bend - was) * TAKE_UP / (ds > 0.05 ? ds : 0.05);
    was = bend;
    if (k > most) most = k;
    if (more > most) most = more;
  }
  return most;
}

/** The point `u` (0 … 1) of the way along a turn's curve, and the way it runs there: into BX, BZ, BTX, BTZ. */
export function bendAt(b: Float64Array, u: number): void {
  const w = 1 - u, w2 = w * w, u2 = u * u;
  const k0 = w2 * w2 * w, k1 = 5 * w2 * w2 * u, k2 = 10 * w2 * w * u2, k3 = 10 * w2 * u2 * u, k4 = 5 * w * u2 * u2, k5 = u2 * u2 * u;
  BX = k0 * b[0]! + k1 * b[2]! + k2 * b[4]! + k3 * b[6]! + k4 * b[8]! + k5 * b[10]!;
  BZ = k0 * b[1]! + k1 * b[3]! + k2 * b[5]! + k3 * b[7]! + k4 * b[9]! + k5 * b[11]!;
  const d0 = w2 * w2, d1 = 4 * w2 * w * u, d2 = 6 * w2 * u2, d3 = 4 * w * u2 * u, d4 = u2 * u2;
  BTX = 5 * (d0 * (b[2]! - b[0]!) + d1 * (b[4]! - b[2]!) + d2 * (b[6]! - b[4]!) + d3 * (b[8]! - b[6]!) + d4 * (b[10]! - b[8]!));
  BTZ = 5 * (d0 * (b[3]! - b[1]!) + d1 * (b[5]! - b[3]!) + d2 * (b[7]! - b[5]!) + d3 * (b[9]! - b[7]!) + d4 * (b[11]! - b[9]!));
}

/** How the curve bends at `u`, 1/m (+: to the right of the way it runs). */
export function bendCurve(b: Float64Array, u: number): number {
  bendAt(b, u);
  const w = 1 - u, c0 = w * w * w, c1 = 3 * w * w * u, c2 = 3 * w * u * u, c3 = u * u * u;
  const ddx = c0 * (b[4]! - 2 * b[2]! + b[0]!) + c1 * (b[6]! - 2 * b[4]! + b[2]!) + c2 * (b[8]! - 2 * b[6]! + b[4]!) + c3 * (b[10]! - 2 * b[8]! + b[6]!);
  const ddz = c0 * (b[5]! - 2 * b[3]! + b[1]!) + c1 * (b[7]! - 2 * b[5]! + b[3]!) + c2 * (b[9]! - 2 * b[7]! + b[5]!) + c3 * (b[11]! - 2 * b[9]! + b[7]!);
  const sp = Math.hypot(BTX, BTZ);
  return (BTX * ddz - BTZ * ddx) * 20 / Math.max(1e-6, sp * sp * sp);
}

/** metres gone along the curve for each unit of `u`, at `u` */
function bendPace(b: Float64Array, u: number): number {
  const w = 1 - u, w2 = w * w, u2 = u * u;
  const d0 = w2 * w2, d1 = 4 * w2 * w * u, d2 = 6 * w2 * u2, d3 = 4 * w * u2 * u, d4 = u2 * u2;
  const tx = d0 * (b[2]! - b[0]!) + d1 * (b[4]! - b[2]!) + d2 * (b[6]! - b[4]!) + d3 * (b[8]! - b[6]!) + d4 * (b[10]! - b[8]!);
  const tz = d0 * (b[3]! - b[1]!) + d1 * (b[5]! - b[3]!) + d2 * (b[7]! - b[5]!) + d3 * (b[9]! - b[7]!) + d4 * (b[11]! - b[9]!);
  const p = 5 * Math.hypot(tx, tz);
  return p > 1e-3 ? p : 1e-3;
}

/** How far along the curve (`u`) a vehicle is after going `move` metres on from `u`: the same metres whatever the curve's shape there. */
export function bendStep(b: Float64Array, u: number, move: number): number {
  const half = u + move / bendPace(b, u) / 2;
  return u + move / bendPace(b, half > 1 ? 1 : half);
}

/** Metres past the curve's end that `u` (over 1) stands for. */
export const bendOver = (b: Float64Array, u: number): number => (u - 1) * bendPace(b, 1);

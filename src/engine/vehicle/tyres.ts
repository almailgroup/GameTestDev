/**
 * Tyres, as numbers: how much one grips by its kind, what it's on, how hard it's pressed down, how
 * fast it's slipping and which way (docs/car-physics.md has where the figures come from). No physics
 * engine in here: Vehicle.ts asks it, each step, the most each wheel can push along and across, and
 * hands that to Jolt. Tested on its own.
 *
 * - The force builds with slip, along (slip ratio) or across (slip angle), to a peak, then falls off
 *   to what a sliding tyre has: the "magic formula" shape, sin(C · atan(B · slip / peak slip)).
 * - One tyre, one patch of rubber: what it spends along it hasn't got for across (a friction ellipse
 *   up to the peak; past it, the force points against the slide).
 * - Pressed harder, it grips less for each newton (load sensitivity).
 * - On loose ground there's less of it, it takes more slip to get, and it doesn't fall off (the
 *   tread digs in); the ground also drags at the wheel (rolling resistance), far less at a wide,
 *   soft, open-treaded all-terrain tyre than at a narrow road one that sinks.
 */

/** the kinds: a sports car's summer tyre, a fast SUV's, a limousine's quiet one, an ordinary all-season, a knobbly all-terrain, a sand car's soft wide one, its lugs scooping */
export type TyreKind = "summer" | "sport" | "comfort" | "highway" | "at" | "dune";
/** what a wheel's on */
export type Ground = "tarmac" | "paving" | "gravel" | "dirt" | "sabkha" | "sand" | "dune";
/** ("sand": loose over firm ground; "dune": loose all the way down, wheels sink in it) */
export const GROUNDS: readonly Ground[] = ["tarmac", "paving", "gravel", "dirt", "sabkha", "sand", "dune"];

export interface Tyre {
  /** where its grip peaks: slip angle, rad; slip ratio */
  peakLat: number;
  peakLong: number;
  /** the shape past the peak (the formula's C: 1.25 hardly falls off, 1.5 lets go) */
  fall: number;
  /** how much less it grips per unit of load as it's pressed harder than standing */
  load: number;
  /** its rolling resistance on tarmac, × the load */
  roll: number;
  /** its grip on each ground, × its grip on dry tarmac; and the ground's drag, × the load */
  on: Record<Ground, readonly [number, number]>;
  /** its grip on soaked tarmac, × dry */
  wet: number;
  /** its grip under power, × braking (a soft tyre warms and sticks as it's leaned on: a muscle car's launches say so) */
  bite: number;
}

const deg = Math.PI / 180;
export const TYRES: Record<TyreKind, Tyre> = {
  summer: {
    peakLat: 6.5 * deg, peakLong: 0.1, fall: 1.48, load: 0.17, roll: 0.014, wet: 0.8, bite: 1.2,
    on: { tarmac: [1, 0], paving: [0.96, 0.001], gravel: [0.55, 0.026], dirt: [0.62, 0.016], sabkha: [0.56, 0.03], sand: [0.37, 0.115], dune: [0.36, 0.13] },
  },
  sport: {
    peakLat: 7.5 * deg, peakLong: 0.11, fall: 1.42, load: 0.19, roll: 0.014, wet: 0.8, bite: 1.05,
    on: { tarmac: [1, 0], paving: [0.96, 0.001], gravel: [0.6, 0.024], dirt: [0.66, 0.015], sabkha: [0.6, 0.028], sand: [0.42, 0.105], dune: [0.41, 0.12] },
  },
  comfort: {
    peakLat: 8 * deg, peakLong: 0.12, fall: 1.36, load: 0.2, roll: 0.0125, wet: 0.79, bite: 1.02,
    on: { tarmac: [1, 0], paving: [0.96, 0.001], gravel: [0.58, 0.024], dirt: [0.64, 0.015], sabkha: [0.58, 0.028], sand: [0.4, 0.108], dune: [0.39, 0.122] },
  },
  highway: {
    peakLat: 8.5 * deg, peakLong: 0.13, fall: 1.35, load: 0.22, roll: 0.0125, wet: 0.77, bite: 1,
    on: { tarmac: [1, 0], paving: [0.96, 0.001], gravel: [0.65, 0.022], dirt: [0.71, 0.013], sabkha: [0.65, 0.025], sand: [0.47, 0.09], dune: [0.48, 0.088] },
  },
  at: {
    peakLat: 10.5 * deg, peakLong: 0.16, fall: 1.27, load: 0.23, roll: 0.017, wet: 0.72, bite: 1.02,
    on: { tarmac: [1, 0], paving: [0.96, 0.001], gravel: [0.8, 0.017], dirt: [0.84, 0.01], sabkha: [0.78, 0.018], sand: [0.63, 0.06], dune: [0.62, 0.058] },
  },
  dune: {
    peakLat: 12 * deg, peakLong: 0.2, fall: 1.22, load: 0.2, roll: 0.024, wet: 0.7, bite: 1.02,
    on: { tarmac: [1, 0], paving: [0.96, 0.001], gravel: [0.86, 0.016], dirt: [0.92, 0.008], sabkha: [0.84, 0.016], sand: [0.78, 0.03], dune: [0.74, 0.036] },
  },
};

/** how much more slip a loose ground takes to give its most, and the shape past it there (it digs in: no falling off) */
export const LOOSE: Record<Ground, readonly [number, number]> = { tarmac: [1, 0], paving: [1, 0], gravel: [1.7, 1.12], dirt: [1.4, 1.2], sabkha: [1.5, 1.18], sand: [2, 1.06], dune: [2.3, 1.05] };

/** The force's shape: 0 at no slip, 1 at the peak (`u` 1), then down towards what a sliding tyre has. */
export function shape(u: number, c: number): number {
  return Math.sin(c * Math.atan(Math.tan(Math.PI / (2 * c)) * u));
}

/** the most load sensitivity can add and take (far from standing load it's held) */
const LOAD_MOST = 1.15, LOAD_LEAST = 0.6;

/** A tyre's grip per unit of load, × what it has standing, at `ratio` × its load standing. */
export function loadShare(ratio: number, sensitivity: number): number {
  return Math.min(LOAD_MOST, Math.max(LOAD_LEAST, 1 - sensitivity * (ratio - 1)));
}

/** Below this speed, m/s, a tyre holds still rather than creeping (its slip can't be told from noise). */
export const CREEP = 2.4;

/** what `limits` hands back: the most along and across, × the load on it; how far into its grip it is (1: at its peak; more: sliding) */
export interface Limits { long: number; lat: number; slip: number }

/**
 * The most a tyre can push along and across now, × the load on it. `gx`, `gy`: its grip along and
 * across (on this ground, this wet, at this load); `kappa` its slip ratio, `alpha` its slip angle
 * (rad, both ≥ 0); `v` its speed over the ground, m/s; `usedX`, `usedY`: the share of its grip along
 * and across it was using the step before.
 */
export function limits(t: Tyre, ground: Ground, gx: number, gy: number, kappa: number, alpha: number, v: number, usedX: number, usedY: number, out: Limits): Limits {
  const [stretch, loose] = LOOSE[ground], c = loose || t.fall;
  const ux = kappa / (t.peakLong * stretch), uy = alpha / (t.peakLat * stretch), k = Math.hypot(ux, uy);
  out.slip = k;
  // holding: across, by its slip angle (still, or hardly moving: all it has, or it would creep); along,
  // nearly all at once (a rolling tyre's slip under power is a per cent or two: it doesn't show)
  const still = v < CREEP ? 1 - v / CREEP : 0;
  const fy = Math.max(uy < 1 ? shape(uy, c) : 1, still);
  const holdX = Math.sqrt(Math.max(0.06, 1 - Math.min(1, usedY) ** 2)), holdY = Math.sqrt(Math.max(0.05, 1 - Math.min(1, usedX) ** 2));
  let x = holdX * (0.92 + 0.08 * Math.min(1, ux)), y = fy * holdY;
  // sliding: all it has left, against the slide
  if (k > 0.85) {
    const g = shape(k, c), sx = Math.max(0.18, (g * ux) / k), sy = Math.max(0.12, (g * uy) / k);
    const w = Math.min(1, (k - 0.85) / 0.3);
    x += (sx - x) * w; y += (Math.max(sy, still) - y) * w;
  }
  out.long = gx * x;
  out.lat = gy * y;
  return out;
}

/** A tyre's grip and rolling resistance on a ground, `wet` 0 … 1: × its dry tarmac grip; × the load. */
export function onGround(t: Tyre, ground: Ground, wet: number): { grip: number; roll: number } {
  const [g, r] = t.on[ground], hard = ground === "tarmac" || ground === "paving";
  // (rain firms sand and turns a salt flat to grease)
  const w = hard ? 1 - (1 - t.wet) * wet : ground === "sabkha" ? 1 - 0.3 * wet : ground === "sand" || ground === "dune" ? 1 + 0.12 * wet : 1 - 0.12 * wet;
  return { grip: g * w, roll: t.roll + r * (ground === "sand" || ground === "dune" ? 1 - 0.35 * wet : 1) };
}

// ---- grip from road-test figures ------------------------------------------------------------------

/** What an axle can hold at `g` across with its load moved to its outside wheel by `shift` (N) of `load` (N, both wheels), × its grip coefficient. */
export function pairShare(load: number, shift: number, sensitivity: number): number {
  const half = load / 2, d = Math.min(half, Math.abs(shift));
  return ((half + d) * loadShare((half + d) / half, sensitivity) + (half - d) * loadShare((half - d) / half, sensitivity)) / load;
}

import { AIRLINER, airAt, type Airliner } from "./airliner";

/**
 * The air force's planes in numbers, for the same flight model as the airliners' (FlightModel.ts). What's published of each is
 * in PUBLISHED: sizes, weights, thrust with and without the afterburner, how fast it goes high up and low down, how it climbs, how
 * high and how hard it may turn. The rest is worked back from that: how much its engines give at speed is what makes it climb as
 * it's said to, and how much the air holds it back is what lets it reach its top speed at full thrust, and no more. (docs/flying.md
 * has the table with where each figure's from; tests/jets.test.ts flies them all against it.)
 *
 * Angles in radians, everything else SI.
 */
export type Curve = readonly (readonly [at: number, is: number])[];
export function along(c: Curve, x: number): number {
  if (x <= c[0]![0]) return c[0]![1]; let i = 1; while (i < c.length - 1 && x > c[i]![0]) i++;
  const a = c[i - 1]!, b = c[i]!; return x >= b[0] ? b[1] : a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
}
/** what one of these has that an airliner hasn't been given: with it the model and the law (law.ts) do as such a plane does */
export interface Jet {
  /** N at rest at sea level with the afterburner lit (0: it has none); how thrust goes with Mach, of what it is at rest, without it and with it; how it goes with the air's density (the power of it) */
  burner: number; dry: Curve; wet: Curve; thin: number;
  /** it climbs no higher, m */
  ceiling: number;
  /** drag with nothing out, by Mach; how fast what lift costs grows past the speed of sound (of itself, per Mach) */
  clean: Curve; grows: number;
  /** times its weight: no more, no less (− pushed); the wing's angle its computer lets it to; how fast it rolls at the most, rad/s */
  most: number; least: number; alpha: number; roll: number;
  /** s from idle to full, and to light up */
  spool: number; light: number;
  /** flown as a fighter is, by how many times its weight (law.ts); if not, as an airliner */
  fights: boolean;
  /** how briskly its hands' law turns it: pitch, roll, yaw (1/s) */
  quick: readonly [number, number, number];
}
export type Warplane = Airliner & { readonly jet?: Jet };
export const JET_IDS = ["f16", "f15", "f18", "a10", "b52", "e767"] as const;
export type JetId = (typeof JET_IDS)[number];

const D = Math.PI / 180, KT = 0.514444, G = 9.80665;
export interface Published {
  name: string; /** m */ size: readonly [length: number, span: number, height: number]; area: number;
  /** kg: empty, with half its fuel or so (as the player finds it), the most */
  empty: number; usual: number; takeoff: number;
  engines: number; /** N each */ dry: number; burner: number;
  /** the fastest level: Mach (at a height, m), and low down */
  high: readonly [mach: number, height: number]; low: readonly [mach: number, height: number];
  ceiling: number; /** times its weight */ most: number; /** m/s at sea level */ climb: number;
}
/** The published figures. Weights, sizes, thrust, ceilings, climbs: the makers' and the air force's own sheets as Wikipedia gives them, December 2026. */
export const PUBLISHED: Record<JetId, Published> = {
  f16: { name: "F-16C Fighting Falcon", size: [15.06, 9.96, 4.88], area: 27.87, empty: 8_570, usual: 12_020, takeoff: 19_187, engines: 1, dry: 76_300, burner: 131_000, high: [2.05, 12_200], low: [1.2, 0], ceiling: 15_240, most: 9, climb: 254 },
  f15: { name: "F-15E Strike Eagle", size: [19.43, 13.05, 5.63], area: 56.5, empty: 15_690, usual: 22_000, takeoff: 36_741, engines: 2, dry: 79_000, burner: 129_700, high: [2.5, 13_700], low: [1.2, 0], ceiling: 18_200, most: 9, climb: 254 },
  f18: { name: "F/A-18F Super Hornet", size: [18.31, 13.62, 4.88], area: 46.45, empty: 14_552, usual: 18_600, takeoff: 29_937, engines: 2, dry: 62_300, burner: 97_900, high: [1.6, 12_200], low: [1.07, 0], ceiling: 15_940, most: 7.5, climb: 228 },
  a10: { name: "A-10C Thunderbolt II", size: [16.26, 17.53, 4.47], area: 47, empty: 11_321, usual: 13_782, takeoff: 20_865, engines: 2, dry: 40_320, burner: 0, high: [0.577, 0], low: [0.577, 0], ceiling: 13_700, most: 7.3, climb: 30 },
  b52: { name: "B-52H Stratofortress", size: [48.5, 56.4, 12.4], area: 370, empty: 83_250, usual: 120_000, takeoff: 221_323, engines: 8, dry: 76_000, burner: 0, high: [0.885, 6_100], low: [0.885, 6_100], ceiling: 15_000, most: 2, climb: 31.85 },
  e767: { name: "E-767", size: [48.5, 47.6, 15.8], area: 283.3, empty: 85_595, usual: 135_000, takeoff: 174_635, engines: 2, dry: 273_600, burner: 0, high: [0.86, 11_000], low: [0.86, 11_000], ceiling: 12_200, most: 2.5, climb: 0 },
};

/** the steady drag's part that's from lifting its weight, and the clean part that leaves room for it at full thrust: level at Mach `m`, `h` metres up */
function cleanAt(p: Published, j: Pick<Jet, "burner" | "dry" | "wet" | "thin" | "grows">, induced: number, m: number, h: number): number {
  const a = airAt(h), q = 0.7 * a.pressure * 101_325 * m * m, cl = p.usual * G / (q * p.area), wet = j.burner > 0;
  const push = (wet ? j.burner * along(j.wet, m) : p.dry * p.engines * along(j.dry, m)) * (a.density / 1.225) ** j.thin;
  return push / (q * p.area) - induced * (1 + j.grows * Math.max(0, m - 1)) * cl * cl;
}
/** the best it climbs at sea level, m/s, over its speeds */
export function bestClimb(p: Published, j: Pick<Jet, "burner" | "dry" | "wet" | "clean" | "grows">, induced: number): number {
  let best = 0;
  for (let m = 0.2; m < 1; m += 0.01) { const q = 0.7 * 101_325 * m * m, w = p.usual * G, cl = w / (q * p.area), push = j.burner ? j.burner * along(j.wet, m) : p.dry * p.engines * along(j.dry, m); best = Math.max(best, (push - q * p.area * (along(j.clean, m) + induced * cl * cl)) / w * m * 340.294); }
  return best;
}
const solve = (f: (x: number) => number, want: number, lo: number, hi: number): number => { for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (f(m) < want) lo = m; else hi = m; } return (lo + hi) / 2; };

interface Own {
  /** drag well under the speed of sound; k of k·CL²; the wing's slope of lift, its lift at no angle, the angle it lets go at */
  clean: number; induced: number; slope: number; zero: number; stall: number;
  /** more or less of the climbing thrust at its top speed high up; and at Mach 1.2 */ ram: readonly [high: number, low: number];
  flaps: Airliner["flaps"]; most: number; gearMost: number;
  cg: readonly [ahead: number, up: number]; base: number; track: number; stroke: number;
  /** what else of it could touch, left, up, ahead */ body: Airliner["body"];
  gyration: readonly [number, number, number]; alpha: number; least: number; roll: number; quick: Jet["quick"]; spool: number; brake: number;
}
const FIGHTER = {
  gearTime: 4.5, flapRate: 9, reverse: 0, idle: 0.045, thrustArm: 0,
  pitch: { zero: 0, alpha: -0.18, rate: -5.5, elevator: -1.15, flap: -0.02 }, roll: { beta: -0.08, p: -0.36, r: 0.08, aileron: 0.22, rudder: 0.006 }, yaw: { beta: 0.2, p: -0.02, r: -0.36, aileron: 0.003, rudder: 0.11 }, side: { beta: -0.95, rudder: 0.16 },
  surfaces: { elevator: 25 * D, aileron: 25 * D, rudder: 30 * D, rate: 120 * D, trim: 14 * D }, tyre: { roll: 0.02, dry: 0.42, wet: 0.24, side: 0.62 }, touch: { soft: 1.2, firm: 2.8, hard: 8 },
} as const;
function fighter(id: JetId, o: Own): Warplane {
  const p = PUBLISHED[id], [length, span] = p.size, burner = p.burner * p.engines, wet = burner > 0, slow = !wet, thin = slow ? 0.74 : 0.75, grows = 1.1;
  // how much its thrust keeps at climbing speed, so that it climbs as it's said to; the drag at top speed, so that it goes that fast
  const shape = (f: number): Curve => slow ? [[0, 1], [0.32, f], [0.58, f * o.ram[1]], [0.9, f * o.ram[1] * 0.8]] : [[0, 1], [0.3, 0.6 + 0.37 * f], [0.9, f], [p.low[0], f * o.ram[1]], [p.high[0], f * o.ram[0]], [p.high[0] + 0.5, f * o.ram[0] * 0.8]];
  const dry: Curve = [[0, 1], [0.5, 0.9], [0.9, 0.92], [1.2, 0.9], [2, 0.45]];
  const built = (f: number): Jet => {
    const s = shape(f), j = { burner, dry: slow ? s : dry, wet: slow ? [] : s, thin, grows }, L = cleanAt(p, j, o.induced, p.low[0], p.low[1]);
    const clean: Curve = slow ? [[0, L], [p.low[0] + 0.02, L], [0.7, L * 1.6], [0.9, L * 4]] : ((H: number): Curve => [[0, o.clean], [0.86, o.clean], [0.95, o.clean + 0.35 * (L - o.clean)], [1.04, L * 0.97], [p.low[0], L], [p.high[0], H], [p.high[0] + 0.12, H * 1.12], [p.high[0] + 0.6, H * 1.5]])(cleanAt(p, j, o.induced, ...p.high));
    return { ...j, clean, ceiling: p.ceiling, most: p.most, least: o.least, alpha: o.alpha, roll: o.roll, spool: o.spool, light: 0.9, quick: o.quick, fights: true };
  };
  const jet = built(solve(f => bestClimb(p, built(f), o.induced), p.climb, 0.4, 1.8)), w = p.usual * G, sit = 0.45 * o.stroke, load = (share: number) => ({ k: share * w / sit, c: 0.62 * 2 * share * Math.sqrt(p.usual * w / sit), share });
  return {
    ...FIGHTER, empty: p.empty, landing: Math.round(p.empty + 0.3 * (p.takeoff - p.empty)), takeoff: p.takeoff, usual: p.usual, area: p.area, span, length, chord: p.area / span * 1.12, thrust: p.dry * p.engines, jet,
    cg: { ahead: o.cg[0], up: o.cg[1] }, gyration: o.gyration as Airliner["gyration"], lift: { zero: o.zero, slope: o.slope, plate: 1.25 }, drag: { clean: o.clean, induced: o.induced, gear: 0.022, wave: 9, spoilers: o.brake, ground: o.brake },
    flaps: o.flaps, most: o.most, mach: p.high[0] + 0.06 + (slow ? 0.1 : 0), gearMost: o.gearMost, stroke: o.stroke, body: o.body,
    legs: [
      { name: "nose", x: 0, y: 0, z: o.base, ...load(o.cg[0] / o.base), steers: true }, { name: "left", x: o.track / 2, y: 0, z: 0, ...load((1 - o.cg[0] / o.base) / 2), steers: false },
      { name: "right", x: -o.track / 2, y: 0, z: 0, ...load((1 - o.cg[0] / o.base) / 2), steers: false }, { name: "middle", x: 0, y: 0, z: 0, k: 1, c: 0, share: 0, steers: false },
    ],
  };
}
/** up, half (to take off with) and all of it, with the slats: what each lifts, drags; the angle the wing lets go at; not faster than, kt */
const flaps = (stall: number, half: [number, number, number], full: [number, number, number]): Airliner["flaps"] => [{ deg: 0, lift: 0, drag: 0, stall, most: 9999 }, { deg: 20, lift: half[0], drag: half[1], stall, most: half[2] * KT }, { deg: 35, lift: full[0], drag: full[1], stall, most: full[2] * KT }];
const both = (name: string, x: number, y: number, z: number) => [{ name, x, y, z }, { name, x: -x, y, z }];

/** A big one: the airliner's ways, for its own size, wing and speeds. */
function heavy(id: "b52" | "e767", o: { cg: readonly [number, number]; base: number; track: number; slope: number; flap: number; clean: number; induced: number; /** its thrust at climbing speed of what it is at rest (0: what makes it climb as it's said to), and at top speed of that */ keeps: readonly [number, number]; most: number; mach: number; body: Airliner["body"]; legs?: Airliner["legs"] }): Warplane {
  const p = PUBLISHED[id], A = AIRLINER, [length, span] = p.size, m = p.usual / A.usual, thrust = p.dry * p.engines, [top, height] = p.high;
  const built = (f: number): Jet => {
    const j = { burner: 0, dry: [[0, 1], [0.45, f], [top, f * o.keeps[1]], [1.1, f * o.keeps[1] * 0.8]] as Curve, wet: [] as Curve, thin: 0.8, grows: 0 }, H = cleanAt(p, j, o.induced, top, height);
    return { ...j, clean: [[0, o.clean], [top - 0.08, o.clean], [top, H], [top + 0.06, H * 2.6]], ceiling: p.ceiling, most: p.most, least: 0, alpha: 14 * D, roll: 15 * D, spool: 7, light: 1, quick: [2.1, 2.6, 1.5], fights: false };
  };
  const jet = built(o.keeps[0] || solve(f => bestClimb(p, built(f), o.induced), p.climb, 0.2, 1.2));
  return {
    ...A, jet, empty: p.empty, landing: Math.round(p.empty + 0.45 * (p.takeoff - p.empty)), takeoff: p.takeoff, usual: p.usual, area: p.area, span, length, chord: p.area / span * 1.03, thrust, thrustArm: 0, cg: { ahead: o.cg[0], up: o.cg[1] }, reverse: id === "b52" ? 0 : A.reverse,
    lift: { ...A.lift, slope: o.slope }, drag: { ...A.drag, clean: o.clean, induced: o.induced, wave: 9 }, flaps: A.flaps.map((f, i) => ({ ...f, lift: f.lift * o.flap, most: i ? f.most * 0.97 : o.most })), most: o.most, mach: o.mach, gearMost: 235 * KT,
    legs: o.legs ?? A.legs.map((l, i) => ({ ...l, k: l.k * m, c: l.c * m, x: Math.sign(l.x) * o.track / 2, y: 0, z: i ? l.z : o.base })), body: o.body,
  };
}
const make: Record<JetId, () => Warplane> = {
  f16: () => fighter("f16", {
    clean: 0.0195, induced: 0.117, slope: 3.7, zero: 0.02, stall: 29 * D, ram: [1.2, 1.13], flaps: flaps(27 * D, [0.12, 0.012, 370], [0.32, 0.035, 300]), most: 800 * KT, gearMost: 300 * KT, cg: [0.5, 1.75], base: 4, track: 2.36, stroke: 0.3,
    body: [{ name: "belly", x: 0, y: 0.95, z: 2.5 }, { name: "belly", x: 0, y: 0.95, z: -2 }, { name: "nose", x: 0, y: 1.6, z: 9 }, { name: "tail", x: 0, y: 1.25, z: -4.9 }, ...both("wing", 4.9, 1.75, -0.9), { name: "fin", x: 0, y: 4.85, z: -4.5 }, ...both("tailplane", 2.8, 1.6, -4.6)],
    gyration: [0.24, 0.38, 0.485], alpha: 25 * D, least: -3, roll: 300 * D, quick: [7, 10, 3.4], spool: 4, brake: 0.075,
  }),
  f15: () => fighter("f15", {
    clean: 0.0225, induced: 0.16, slope: 3.35, zero: 0.02, stall: 31 * D, ram: [1.62, 1.13], flaps: flaps(29 * D, [0.12, 0.012, 330], [0.22, 0.035, 250]), most: 800 * KT, gearMost: 300 * KT, cg: [0.66, 2.05], base: 5.42, track: 2.75, stroke: 0.36,
    body: [{ name: "belly", x: 0, y: 1.3, z: 3 }, { name: "belly", x: 0, y: 1.3, z: -3 }, { name: "nose", x: 0, y: 1.9, z: 11.5 }, { name: "tail", x: 0, y: 1.6, z: -6 }, ...both("wing", 6.4, 2.4, -1.6), { name: "fin", x: 0, y: 5.6, z: -6 }, ...both("tailplane", 4.2, 2, -6.4)],
    gyration: [0.26, 0.38, 0.47], alpha: 28 * D, least: -3, roll: 230 * D, quick: [6, 8.5, 3], spool: 4.5, brake: 0.07,
  }),
  f18: () => fighter("f18", {
    clean: 0.0235, induced: 0.18, slope: 3.62, zero: 0.03, stall: 27.6 * D, ram: [1.12, 1.04], flaps: flaps(27 * D, [0.25, 0.02, 250], [0.42, 0.05, 220]), most: 750 * KT, gearMost: 250 * KT, cg: [0.75, 2], base: 5.97, track: 3.11, stroke: 0.42,
    body: [{ name: "belly", x: 0, y: 1.2, z: 3 }, { name: "belly", x: 0, y: 1.2, z: -3 }, { name: "nose", x: 0, y: 1.9, z: 11 }, { name: "tail", x: 0, y: 1.5, z: -6.2 }, ...both("wing", 6.7, 2.3, -1.4), ...both("fin", 2.6, 4.85, -5), ...both("tailplane", 3.4, 1.9, -6.6)],
    gyration: [0.25, 0.38, 0.47], alpha: 26 * D, least: -3, roll: 225 * D, quick: [6.4, 8.5, 3.1], spool: 4.2, brake: 0.08,
  }),
  a10: () => fighter("a10", {
    clean: 0.032, induced: 0.055, slope: 4.7, zero: 0.2, stall: 12.6 * D, ram: [0.75, 0.75], flaps: flaps(14.5 * D, [0.34, 0.018, 200], [0.52, 0.055, 180]), most: 833 / 3.6, gearMost: 200 * KT, cg: [0.5, 1.9], base: 5.4, track: 5.25, stroke: 0.36,
    body: [{ name: "belly", x: 0, y: 0.95, z: 3 }, { name: "belly", x: 0, y: 1, z: -2.5 }, { name: "nose", x: 0, y: 1.4, z: 9.6 }, { name: "tail", x: 0, y: 1.7, z: -5.6 }, ...both("wing", 8.5, 1.9, -0.6), ...both("fin", 2.75, 4.4, -5.6), ...both("engine", 1.5, 2.2, -3)],
    gyration: [0.25, 0.37, 0.47], alpha: 12.4 * D, least: -2.5, roll: 110 * D, quick: [4.6, 6.5, 2.6], spool: 6, brake: 0.09,
  }),
  b52: () => { const s = heavy("b52", {
    cg: [0, 3.4], base: 15.3, track: 3, slope: 4.9, flap: 1.1, clean: 0.0142, induced: 0.043, keeps: [0, 0.92], most: 390 * KT, mach: 0.915,
    body: [{ name: "belly", x: 0, y: 1.2, z: 4 }, { name: "belly", x: 0, y: 1.2, z: -4 }, { name: "nose", x: 0, y: 1.6, z: 21 }, { name: "tail", x: 0, y: 2.6, z: -24 }, ...both("wing", 28, 3.4, -9), ...both("engine", 18, 1.6, 0), ...both("engine", 10.5, 1.9, 6), { name: "fin", x: 0, y: 12.3, z: -23 }, ...both("tailplane", 8, 3.4, -23)],
    // (four trucks under its body, two and two, and a small wheel out by each wingtip: the back pair and the front pair, and the tips' as the third leg to each side)
    legs: [{ name: "nose", x: 0, y: 0, z: 7.65, k: 2.4e6, c: 4.4e5, share: 0.49, steers: true }, { name: "left", x: 3.4, y: 0, z: -7.65, k: 1.2e6, c: 2.3e5, share: 0.255, steers: false }, { name: "right", x: -3.4, y: 0, z: -7.65, k: 1.2e6, c: 2.3e5, share: 0.255, steers: false }, { name: "middle", x: 0, y: 0, z: 0, k: 1, c: 0, share: 0, steers: false }],
  }); return s; },
  e767: () => heavy("e767", {
    cg: [1.75, 4.3], base: 19.69, track: 9.3, slope: 4.75, flap: 1.35, clean: 0.0185, induced: 0.05, keeps: [0.72, 0.845], most: 360 * KT, mach: 0.875,
    body: [{ name: "belly", x: 0, y: 1.9, z: 8 }, { name: "belly", x: 0, y: 1.9, z: -6 }, { name: "nose", x: 0, y: 3, z: 23.5 }, { name: "tail", x: 0, y: 3.4, z: -14.5 }, ...both("engine", 7.9, 0.95, 6.5), ...both("wing", 23.5, 4.8, -7), { name: "fin", x: 0, y: 15.7, z: -21 }, ...both("tailplane", 9, 6, -20)],
  }),
};
const got = new Map<JetId, Warplane>();
/** One of them, as the flight model takes it. */
export function jetSpec(id: JetId): Warplane { let s = got.get(id); if (!s) got.set(id, s = make[id]()); return s; }

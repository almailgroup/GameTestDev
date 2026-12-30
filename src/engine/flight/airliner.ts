/**
 * The airliner in numbers: a wide-body with three engines of the DC-10-30's size and weight. Where the maker's or the
 * certificate's figures are public they're used as they are (masses, span, wing area, thrust, speeds not to pass);
 * the rest (how lift and drag grow, how it damps) is what's usual for such a plane in the textbooks, set so that what
 * can be checked comes out right: stall and approach speeds, climb rates, the speed and thrust it cruises at
 * (docs/flying.md has the table, tests/flight.test.ts holds the model to it).
 *
 * Angles in radians, everything else SI.
 */
const D = Math.PI / 180, KT = 0.514444;

export const AIRLINER = {
  /** kg: empty and ready to fly, the most it may land at, the most it may take off at; and what one the player finds weighs */
  empty: 121_200, landing: 192_300, takeoff: 259_500, usual: 178_000,
  /** m², m, m: the wing, its span, its mean chord */
  area: 367.7, span: 50.4, chord: 7.52, length: 55.5,
  /** N at rest at sea level, all three engines together; what they give idling, as a share */
  thrust: 3 * 226_900, idle: 0.045,
  /** the share of forward thrust that comes out the other way in reverse */
  reverse: 0.42,
  /** where the centre of gravity is over the main wheels' ground point: forward, up (m) */
  cg: { ahead: 1.95, up: 4.7 },
  /** how far under or over it the engines push together (+ under: nose up), m */
  thrustArm: -0.85,
  /** radii of gyration as shares of span, length, and their mean (roll, pitch, yaw) */
  gyration: [0.25, 0.38, 0.46] as const,

  lift: { zero: 0.2, slope: 4.75, /** past the stall a wing's a plate */ plate: 1.05 },
  /** drag with nothing out; what lift costs (k·CL²); from this Mach on it climbs steeply */
  drag: { clean: 0.0158, induced: 0.0555, gear: 0.0185, wave: 0.835, spoilers: 0.035, ground: 0.085 },
  /** the flap lever's places: degrees, lift gained, drag gained, the angle it stalls at, and the speed not to pass with it (m/s, as the needle shows it) */
  flaps: [
    { deg: 0, lift: 0, drag: 0, stall: 13.2 * D, most: 375 * KT },
    { deg: 5, lift: 0.18, drag: 0.008, stall: 18 * D, most: 260 * KT },
    { deg: 15, lift: 0.35, drag: 0.02, stall: 19 * D, most: 235 * KT },
    { deg: 25, lift: 0.5, drag: 0.038, stall: 19.5 * D, most: 210 * KT },
    { deg: 35, lift: 0.68, drag: 0.072, stall: 20 * D, most: 190 * KT },
  ],
  /** degrees a second the flaps run at; seconds the gear takes; the speeds not to pass (needle's m/s, and Mach), with the gear out */
  flapRate: 2.1, gearTime: 9, most: 375 * KT, mach: 0.88, gearMost: 270 * KT,
  /** how it turns itself back and how it's damped, per radian, about pitch, roll and yaw */
  pitch: { zero: 0.02, alpha: -1.05, rate: -24, elevator: -1.35, flap: -0.09 },
  roll: { beta: -0.17, p: -0.44, r: 0.18, aileron: 0.105, rudder: 0.008 },
  yaw: { beta: 0.14, p: -0.03, r: -0.28, aileron: 0.006, rudder: 0.1 },
  side: { beta: -0.92, rudder: 0.17 },
  /** the most each surface turns, and how fast (rad, rad/s); the tailplane's trim, as elevator */
  surfaces: { elevator: 25 * D, aileron: 22 * D, rudder: 24 * D, rate: 45 * D, trim: 14 * D },
  /** each leg: left of, over and ahead of the main wheels' ground point when it stands (m); its spring, its damper; what it bears standing, N, at the usual weight is what it's set for */
  legs: [
    { name: "nose", x: 0, y: 0.527, z: 22.18, k: 0.62e6, c: 1.5e5, share: 0.088, steers: true },
    { name: "left", x: 5.33, y: 0, z: 0, k: 2.7e6, c: 5.6e5, share: 0.42, steers: false },
    { name: "right", x: -5.33, y: 0, z: 0, k: 2.7e6, c: 5.6e5, share: 0.42, steers: false },
    { name: "middle", x: 0, y: 0, z: -0.6, k: 0.5e6, c: 1.1e5, share: 0.072, steers: false },
  ],
  /** the furthest a leg goes in before it's hard metal, m; the tyres: rolling, braked on dry and on wet, sideways */
  stroke: 0.62, tyre: { roll: 0.013, dry: 0.42, wet: 0.24, side: 0.62 },
  /** what touches the ground when the wheels don't: left, up, ahead (m) */
  body: [
    { name: "belly", x: 0, y: 2.35, z: 10 }, { name: "belly", x: 0, y: 2.35, z: -6 }, { name: "nose", x: 0, y: 4.2, z: 28.6 },
    { name: "tail", x: 0, y: 4.75, z: -17.5 }, { name: "engine", x: 8.2, y: 1.6, z: 9 }, { name: "engine", x: -8.2, y: 1.6, z: 9 },
    { name: "wing", x: 24.9, y: 6.3, z: -9 }, { name: "wing", x: -24.9, y: 6.3, z: -9 }, { name: "wing", x: 14, y: 5, z: -2 }, { name: "wing", x: -14, y: 5, z: -2 },
    { name: "fin", x: 0, y: 17.2, z: -22 }, { name: "tailplane", x: 10, y: 8, z: -22 }, { name: "tailplane", x: -10, y: 8, z: -22 },
  ],
  /** wheels met the ground faster than this (m/s down): soft, firm, hard; harder than the last breaks it */
  touch: { soft: 1.0, firm: 2.2, hard: 6 },
} as const;
/** any airliner in the same numbers (src/world/real/airfield/flown.ts has the others') */
type Any<T> = T extends number ? number : T extends string ? string : T extends boolean ? boolean : T extends readonly [number, number, number] ? readonly [number, number, number] : T extends readonly (infer U)[] ? readonly Any<U>[] : { readonly [K in keyof T]: Any<T[K]> };
export type Airliner = Any<typeof AIRLINER>;

/** The air at a height (the standard day's): its density, how fast sound goes in it, its pressure against sea level's. */
export function airAt(h: number, out = { density: 0, sound: 0, pressure: 0 }): { density: number; sound: number; pressure: number } {
  const t = Math.max(216.65, 288.15 - 0.0065 * h);
  out.pressure = h < 11000 ? (t / 288.15) ** 5.2559 : 0.22336 * Math.exp(-(h - 11000) / 6341.6);
  out.density = 1.225 * out.pressure * 288.15 / t;
  out.sound = Math.sqrt(1.4 * 287.05 * t);
  return out;
}
/** how much harder the air presses into a tube pointing ahead than all round it, of that (past the speed of sound, behind its own shock); and the Mach number for that much */
const rams = (m: number): number => (m <= 1 ? (1 + 0.2 * m * m) ** 3.5 - 1 : 166.9216 * m ** 7 / (7 * m * m - 1) ** 2.5 - 1);
const machFor = (r: number): number => { if (r <= rams(1)) return Math.sqrt(5 * ((r + 1) ** (2 / 7) - 1)); let lo = 1, hi = 6; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (rams(m) < r) lo = m; else hi = m; } return (lo + hi) / 2; };
/** What the airspeed needle shows (calibrated, m/s) for a Mach number where the air presses `pressure` of sea level's; and the other way about. */
export function needle(mach: number, pressure: number): number {
  return 340.294 * machFor(pressure * rams(mach));
}
export function machOf(cas: number, pressure: number): number {
  return machFor(rams(cas / 340.294) / pressure);
}
/** What's left of the engines' thrust (all of it at rest at sea level) at a Mach number, in air of this density. */
export function thrustLeft(mach: number, density: number): number {
  return (density / 1.225) ** 0.8 * Math.max(0.3, 1 - 0.82 * mach + 0.42 * mach * mach);
}

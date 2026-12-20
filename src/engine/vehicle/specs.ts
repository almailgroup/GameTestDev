/**
 * How each driveable vehicle is put together for driving: its weight, its wheels (where the model
 * has them), its engine and gearing, how far its steering turns, where the driver sits and which
 * way they get out. Taken from the shapes in world/traffic/vehicles.ts, so the physics wheels sit
 * where the drawn ones are.
 *
 * Every vehicle's own frame is the model's: front towards +z, wheels on y = 0, +x on its left.
 * No three.js and no physics in here (tested on its own).
 */

/** The vehicles the player can drive (the names in world/traffic/vehicles.ts). */
export const DRIVEABLE = ["suv", "pickup", "sedan", "taxi", "quad", "buggy"] as const;
export type DriveableName = (typeof DRIVEABLE)[number];

export function isDriveable(name: string): name is DriveableName {
  return (DRIVEABLE as readonly string[]).includes(name);
}

export interface WheelSpec {
  /** the wheel's centre, across (+x left) and along (+z front), m */
  x: number;
  z: number;
  radius: number;
  width: number;
  front: boolean;
}

export interface DriveSpec {
  name: DriveableName;
  /** what to call it ("SUV") */
  label: string;
  /** kg, with its driver */
  mass: number;
  /** the box the body collides as: width, length, and its bottom and top above the ground, m */
  width: number;
  length: number;
  bottom: number;
  top: number;
  /** where along it the box's middle is (m from the model's origin, +z front) */
  mid: number;
  /** the centre of mass above the ground, m (low: it doesn't tip over at every corner) */
  massY: number;
  wheels: WheelSpec[];
  /** suspension travel: shortest and longest, m; its springiness (Hz) and damping (1: just no bounce) */
  suspension: { min: number; max: number; hz: number; damping: number };
  /** the anti-roll bars' stiffness, front and back, N/m (how little it leans in a corner) */
  rollBars: [number, number];
  /** radians the front wheels turn at most (at a standstill) */
  steer: number;
  /** N·m the engine gives at most, and its highest revs */
  torque: number;
  rpm: number;
  /** its revs at idle, and its torque over its revs (rpm / highest → share of the most) */
  idle: number;
  /** the engine's spinning parts' inertia, kg·m² (a big engine's flywheel; a quad's is tiny) */
  engineInertia: number;
  curve: [number, number][];
  /** the gearbox (automatic): forward ratios, reverse, the final drive, and the revs it changes up and down at */
  gears: number[];
  reverse: number;
  final: number;
  shiftUp: number;
  shiftDown: number;
  /** which wheels the engine drives */
  drive: "rear" | "all";
  /** how much the differentials hold the wheels together (1 locked … higher, freer; Jolt's limited-slip ratio) */
  lsd: number;
  /** m/s it won't be pushed past (a governor; air and the tyres slow it before that, mostly) */
  top_speed: number;
  /** N·m of brake on each wheel (on average: the front ones get more, by `brakeFront`); of handbrake on the back ones */
  brake: number;
  brakeFront: number;
  handbrake: number;
  /** grip: 1 is a road car's tyres; more for knobbly desert ones */
  grip: number;
  /** its tyres: road ones (a sharp peak of grip, then a progressive slide), or knobbly off-road ones (gentler, more forgiving) */
  tyre: "road" | "offroad";
  /** one wheel and tyre's inertia about its axle, kg·m² */
  wheelInertia: number;
  /** air drag (drag coefficient × frontal area, m²) and rolling resistance (× its weight) */
  drag: number;
  rolling: number;
  /** where the driver sits (in its own frame), m: what the world sees as "the player" while driving */
  seat: [number, number, number];
  /** open to the air (quad, buggy): the rider shows */
  open: boolean;
  /** how far behind it, and how high, the chase camera sits (m) */
  chase: { distance: number; height: number };
}

const W = (x: number, z: number, radius: number, width: number, front: boolean): WheelSpec => ({ x, z, radius, width, front });

/** four wheels: both sides of a front and a back axle */
function axles(zf: number, zb: number, radius: number, half: number, width = 0.26): WheelSpec[] {
  // (the model's tyres span the axle's half-width outwards from the middle: the wheel's centre is half a tyre in)
  const x = half - width / 2;
  return [W(x, zf, radius, width, true), W(-x, zf, radius, width, true), W(x, zb, radius, width, false), W(-x, zb, radius, width, false)];
}

/** a petrol engine's torque over its revs: strong from low down, falling off towards the red line */
const PETROL: [number, number][] = [[0, 0.62], [0.15, 0.78], [0.33, 0.95], [0.5, 1], [0.7, 0.97], [0.88, 0.86], [1, 0.72]];
/** a small engine that likes revs (the quad's, the buggy's), and a big lazy one (the 4×4s') */
const REVVY: [number, number][] = [[0, 0.5], [0.2, 0.7], [0.45, 0.92], [0.7, 1], [0.88, 0.96], [1, 0.82]];
const LAZY: [number, number][] = [[0, 0.7], [0.12, 0.85], [0.3, 1], [0.55, 1], [0.75, 0.92], [0.9, 0.8], [1, 0.68]];

/**
 * The driving spec of a kind (and its look: the two pickups and the two SUVs differ in size).
 * Throws for vehicles that can't be driven.
 */
export function driveSpec(name: string, variant = 0): DriveSpec {
  switch (name) {
    case "suv": {
      const old = variant % 2 === 1;
      return {
        name, label: "SUV", mass: 2550, width: 1.98, length: old ? 4.76 : 5.0, bottom: 0.34, top: 1.84, mid: old ? 0.04 : 0, massY: 0.7,
        wheels: old ? axles(1.5, -1.4, 0.41, 0.97) : axles(1.52, -1.45, 0.4, 1.0),
        suspension: { min: 0.08, max: 0.44, hz: 1.35, damping: 0.42 }, rollBars: [70, 40],
        steer: 0.6, torque: old ? 450 : 500, rpm: 6000, idle: 750, engineInertia: 0.25, curve: LAZY,
        gears: [4.3, 2.6, 1.7, 1.25, 1.0, 0.8], reverse: -3.6, final: 3.55, shiftUp: 5100, shiftDown: 1900,
        drive: "all", lsd: 1.3, top_speed: old ? 48 : 53, brake: 3000, brakeFront: 0.64, handbrake: 4200, grip: 1.05, tyre: "road",
        wheelInertia: 2.0, drag: old ? 1.45 : 1.25, rolling: 0.013,
        seat: [0.42, 0.95, 0.15], open: false, chase: { distance: 7.6, height: 2.6 },
      };
    }
    case "pickup": {
      const crew = [0, 2, 5].includes(variant % 6);
      return {
        name, label: crew ? "pickup" : "work pickup", mass: crew ? 2400 : 1650, width: crew ? 2.0 : 1.72, length: crew ? 5.7 : 5.06, bottom: 0.36, top: crew ? 1.86 : 1.62,
        mid: crew ? 0.02 : -0.03, massY: 0.66,
        wheels: crew ? axles(1.82, -1.62, 0.41, 1.01) : axles(1.6, -1.5, 0.35, 0.87),
        suspension: { min: 0.08, max: 0.44, hz: crew ? 1.5 : 1.6, damping: 0.45 }, rollBars: crew ? [70, 40] : [60, 30],
        steer: 0.58, torque: crew ? 470 : 245, rpm: crew ? 6000 : 5800, idle: 750, engineInertia: crew ? 0.25 : 0.17, curve: crew ? LAZY : PETROL,
        gears: crew ? [4.3, 2.6, 1.7, 1.25, 1.0, 0.8] : [3.8, 2.2, 1.45, 1.05, 0.8], reverse: -3.6, final: crew ? 3.55 : 3.9,
        shiftUp: crew ? 5100 : 5000, shiftDown: 1900,
        drive: crew ? "all" : "rear", lsd: crew ? 1.3 : 1.6, top_speed: crew ? 50 : 45, brake: crew ? 2900 : 2000, brakeFront: 0.66, handbrake: crew ? 4000 : 3000,
        grip: 1.05, tyre: "road", wheelInertia: crew ? 2.0 : 1.4, drag: crew ? 1.4 : 1.15, rolling: 0.013,
        seat: [0.42, 0.95, crew ? 0.6 : 0.55], open: false, chase: { distance: crew ? 8.0 : 7.4, height: 2.6 },
      };
    }
    case "sedan":
    case "taxi":
      return {
        name, label: name === "taxi" ? "taxi" : "saloon", mass: 1500, width: 1.84, length: 4.86, bottom: 0.26, top: 1.38, mid: 0, massY: 0.5,
        wheels: axles(1.48, -1.42, 0.33, 0.925, 0.22),
        suspension: { min: 0.06, max: 0.32, hz: 1.7, damping: 0.5 }, rollBars: [110, 70],
        steer: 0.62, torque: 275, rpm: 6800, idle: 800, engineInertia: 0.16, curve: PETROL,
        gears: [3.6, 2.15, 1.45, 1.1, 0.87, 0.7], reverse: -3.4, final: 3.9, shiftUp: 6000, shiftDown: 2000,
        drive: "rear", lsd: 1.5, top_speed: 58, brake: 1700, brakeFront: 0.66, handbrake: 2600, grip: 1.0, tyre: "road",
        wheelInertia: 1.1, drag: 0.68, rolling: 0.012,
        seat: [0.4, 0.75, -0.2], open: false, chase: { distance: 6.8, height: 2.2 },
      };
    case "quad":
      return {
        name, label: "quad bike", mass: 360, width: 1.1, length: 1.9, bottom: 0.3, top: 1.0, mid: 0, massY: 0.34,
        wheels: [W(0.44, 0.62, 0.28, 0.26, true), W(-0.44, 0.62, 0.28, 0.26, true), W(0.44, -0.58, 0.28, 0.26, false), W(-0.44, -0.58, 0.28, 0.26, false)],
        suspension: { min: 0.05, max: 0.32, hz: 2.0, damping: 0.5 }, rollBars: [40, 25],
        steer: 0.62, torque: 72, rpm: 8500, idle: 1400, engineInertia: 0.03, curve: REVVY,
        gears: [3.2, 2.1, 1.5, 1.15], reverse: -3.2, final: 6.2, shiftUp: 7600, shiftDown: 3500,
        drive: "all", lsd: 1.1, top_speed: 24, brake: 380, brakeFront: 0.6, handbrake: 700, grip: 1.1, tyre: "offroad",
        wheelInertia: 0.4, drag: 0.6, rolling: 0.022,
        seat: [0, 0.95, -0.3], open: true, chase: { distance: 5.0, height: 2.0 },
      };
    case "buggy":
      return {
        name, label: "dune buggy", mass: 820, width: 1.62, length: 3.1, bottom: 0.38, top: 1.84, mid: 0, massY: 0.44,
        wheels: [W(0.68, 1.02, 0.37, 0.27, true), W(-0.68, 1.02, 0.37, 0.27, true), W(0.68, -1.0, 0.37, 0.27, false), W(-0.68, -1.0, 0.37, 0.27, false)],
        suspension: { min: 0.06, max: 0.52, hz: 1.5, damping: 0.45 }, rollBars: [90, 70],
        steer: 0.62, torque: 180, rpm: 8000, idle: 1200, engineInertia: 0.06, curve: REVVY,
        gears: [3.0, 2.0, 1.45, 1.1], reverse: -3.0, final: 5.2, shiftUp: 7200, shiftDown: 3200,
        drive: "all", lsd: 1.2, top_speed: 35, brake: 900, brakeFront: 0.6, handbrake: 1700, grip: 1.2, tyre: "offroad",
        wheelInertia: 1.0, drag: 0.95, rolling: 0.02,
        seat: [0.28, 1.1, -0.4], open: true, chase: { distance: 6.0, height: 2.3 },
      };
    default:
      throw new Error(`${name} can't be driven`);
  }
}

/**
 * How long a wheel's suspension is with the vehicle standing on flat ground, m: Jolt's spring holds
 * up its share of the weight by squeezing in by g / (2π f)² from its longest.
 */
export function restLength(spec: DriveSpec, gravity = 9.81): number {
  const s = spec.suspension, squeeze = gravity / (2 * Math.PI * s.hz) ** 2;
  return Math.max(s.min + 0.02, s.max - squeeze);
}

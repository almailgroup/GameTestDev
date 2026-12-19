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
  /** suspension travel: shortest and longest, m; and its springiness (Hz) */
  suspension: { min: number; max: number; hz: number; damping: number };
  /** radians the front wheels turn at most (at a standstill) */
  steer: number;
  /** N·m the engine gives at most, and its highest revs */
  torque: number;
  rpm: number;
  /** which wheels the engine drives */
  drive: "rear" | "all";
  /** m/s it won't be pushed past */
  top_speed: number;
  /** N·m of brake on each wheel; of handbrake on the back ones */
  brake: number;
  handbrake: number;
  /** grip: 1 is a road car's tyres; more for knobbly desert ones */
  grip: number;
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

/**
 * The driving spec of a kind (and its look: the two pickups and the two SUVs differ in size).
 * Throws for vehicles that can't be driven.
 */
export function driveSpec(name: string, variant = 0): DriveSpec {
  switch (name) {
    case "suv": {
      const old = variant % 2 === 1;
      return {
        name, label: "SUV", mass: 2550, width: 1.98, length: old ? 4.76 : 5.0, bottom: 0.34, top: 1.84, mid: old ? 0.04 : 0, massY: 0.68,
        wheels: old ? axles(1.5, -1.4, 0.41, 0.97) : axles(1.52, -1.45, 0.4, 1.0),
        suspension: { min: 0.08, max: 0.42, hz: 1.6, damping: 0.55 },
        steer: 0.58, torque: 720, rpm: 6000, drive: "all", top_speed: 52, brake: 3800, handbrake: 4500, grip: 1.05,
        seat: [0.42, 0.95, 0.15], open: false, chase: { distance: 7.6, height: 2.6 },
      };
    }
    case "pickup": {
      const crew = [0, 2, 5].includes(variant % 6);
      return {
        name, label: crew ? "pickup" : "work pickup", mass: crew ? 2400 : 1650, width: crew ? 2.0 : 1.72, length: crew ? 5.7 : 5.06, bottom: 0.36, top: crew ? 1.86 : 1.62,
        mid: crew ? 0.02 : -0.03, massY: 0.66,
        wheels: crew ? axles(1.82, -1.62, 0.41, 1.01) : axles(1.6, -1.5, 0.35, 0.87),
        suspension: { min: 0.08, max: 0.42, hz: 1.7, damping: 0.55 },
        steer: 0.56, torque: crew ? 680 : 420, rpm: 6000, drive: crew ? "all" : "rear", top_speed: crew ? 50 : 42, brake: 3600, handbrake: 4200, grip: 1.05,
        seat: [0.42, 0.95, crew ? 0.6 : 0.55], open: false, chase: { distance: crew ? 8.0 : 7.4, height: 2.6 },
      };
    }
    case "sedan":
    case "taxi":
      return {
        name, label: name === "taxi" ? "taxi" : "saloon", mass: 1500, width: 1.84, length: 4.86, bottom: 0.26, top: 1.38, mid: 0, massY: 0.5,
        wheels: axles(1.48, -1.42, 0.33, 0.925, 0.22),
        suspension: { min: 0.06, max: 0.32, hz: 2.0, damping: 0.6 },
        steer: 0.6, torque: 420, rpm: 6800, drive: "rear", top_speed: 58, brake: 2800, handbrake: 3200, grip: 1.0,
        seat: [0.4, 0.75, -0.2], open: false, chase: { distance: 6.8, height: 2.2 },
      };
    case "quad":
      return {
        name, label: "quad bike", mass: 360, width: 1.1, length: 1.9, bottom: 0.3, top: 1.0, mid: 0, massY: 0.34,
        wheels: [W(0.44, 0.62, 0.28, 0.26, true), W(-0.44, 0.62, 0.28, 0.26, true), W(0.44, -0.58, 0.28, 0.26, false), W(-0.44, -0.58, 0.28, 0.26, false)],
        suspension: { min: 0.05, max: 0.3, hz: 2.2, damping: 0.6 },
        steer: 0.62, torque: 130, rpm: 8500, drive: "all", top_speed: 24, brake: 700, handbrake: 900, grip: 1.1,
        seat: [0, 0.95, -0.3], open: true, chase: { distance: 5.0, height: 2.0 },
      };
    case "buggy":
      return {
        name, label: "dune buggy", mass: 820, width: 1.62, length: 3.1, bottom: 0.38, top: 1.84, mid: 0, massY: 0.44,
        wheels: [W(0.68, 1.02, 0.37, 0.27, true), W(-0.68, 1.02, 0.37, 0.27, true), W(0.68, -1.0, 0.37, 0.27, false), W(-0.68, -1.0, 0.37, 0.27, false)],
        suspension: { min: 0.06, max: 0.5, hz: 1.6, damping: 0.5 },
        steer: 0.6, torque: 380, rpm: 7500, drive: "all", top_speed: 31, brake: 1600, handbrake: 2200, grip: 1.2,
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

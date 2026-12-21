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
export const DRIVEABLE = ["suv", "pickup", "sedan", "taxi", "quad", "buggy", "cybertruck", "lc300", "qx80", "lx700h"] as const;
export type DriveableName = (typeof DRIVEABLE)[number];

export function isDriveable(name: string): name is DriveableName {
  return (DRIVEABLE as readonly string[]).includes(name);
}

import { axle, rollAxisHeight, setBars, G, compressionFor, type Axle, type AxleData } from "./suspension";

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
  /**
   * The suspension (suspension.ts; the data and its sources in docs/suspension.md): each axle's
   * springs, bump stops, dampers, roll centre and tyres, worked out for this vehicle; the roll
   * gradient its springs and anti-roll bars give (deg/g, worked out); and Jolt's suspension lengths over all its
   * wheels, shortest and longest, m.
   */
  suspension: { min: number; max: number; front: Axle; rear: Axle; gradient: number };
  /** the anti-roll bars' rate at the wheel, front and back, N/m (force at each wheel per metre one is up on the other) */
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
 * a modern twin-turbo engine (the Land Cruiser 300's 3.5 L V6, the LX700h's): its whole torque from
 * about 2,000 rpm to 3,600, then falling away as the power holds near its peak (305 kW at 5,200)
 */
const TURBO: [number, number][] = [[0, 0.42], [0.13, 0.6], [0.25, 0.86], [0.33, 0.97], [0.6, 1], [0.75, 0.9], [0.87, 0.8], [1, 0.64]];
/** a big naturally aspirated V8 (the QX80's 5.6 L): its torque peak high up (560 N·m at 4,000 rpm), strong all through */
const BIG_V8: [number, number][] = [[0, 0.66], [0.15, 0.8], [0.35, 0.92], [0.6, 1], [0.75, 0.97], [0.9, 0.88], [1, 0.78]];
/** the LX700h's hybrid: the twin-turbo V6 with its electric motor's push filling in below the turbos' boost */
const HYBRID: [number, number][] = [[0, 0.72], [0.13, 0.84], [0.25, 0.96], [0.33, 1], [0.6, 1], [0.75, 0.9], [0.87, 0.8], [1, 0.64]];
/** an electric motor: all its torque from a standstill to its base speed, then its power held (the torque falling as 1 / revs) */
const ELECTRIC: [number, number][] = [[0, 1], [0.4, 1], [0.53, 0.755], [0.68, 0.588], [0.8, 0.5], [1, 0.4]];

// ---- the suspensions (real-world data and its sources: docs/suspension.md) ---------------------

/** a road car's coil-sprung corner: digressive dampers, rebound about 2.2× bump (OptimumG's 2/3 and 3/2 of the mean), a foam bump stop */
const COIL = { kind: "coil", springBase: 1, rise: 1, riseAt: 0, knee: 0.1, digress: 0.45, bypass: 1, friction: 0 } as const;

/** a full-size body-on-frame SUV (Land Cruiser 300, Tahoe): double wishbones in front, a coil-sprung 4-link live axle behind */
const SUV: Springs = {
  front: { ...COIL, hz: 1.15, unsprung: 65, droop: 0.1, bump: 0.09, stop: 0.045, stopForce: 3.5, bumpZeta: 0.3, reboundZeta: 0.62, rc: 0.12, anti: 0.2, tyre: 290e3, tyreTravel: 0.07 },
  rear: { ...COIL, springBase: 0.68, hz: 1.3, unsprung: 90, droop: 0.11, bump: 0.11, stop: 0.05, stopForce: 3.5, rise: 1.15, riseAt: 0.05, bumpZeta: 0.3, reboundZeta: 0.62, rc: 0.42, anti: 0.35, tyre: 290e3, tyreTravel: 0.07 },
  roll: 5.5,
};
/**
 * a full-size body-on-frame SUV independent at both ends (the QX80, the Patrol Y62: double
 * wishbones front and back on coils): the front as the Land Cruiser 300's, the back lighter
 * underneath than a live axle, its roll centre lower, a little less anti-squat
 */
const SUV_IRS: Springs = {
  front: SUV.front,
  rear: { ...COIL, hz: 1.3, unsprung: 70, droop: 0.1, bump: 0.1, stop: 0.05, stopForce: 3.5, rise: 1.1, riseAt: 0.05, bumpZeta: 0.3, reboundZeta: 0.62, rc: 0.15, anti: 0.3, tyre: 300e3, tyreTravel: 0.07 },
  roll: 5.5,
};
/** an old one (Land Cruiser 80, Patrol Y60): live axles on coils at both ends, softer, more travel, more roll */
const OLD_SUV: Springs = {
  front: { ...COIL, springBase: 0.66, hz: 1.1, unsprung: 95, droop: 0.12, bump: 0.1, stop: 0.05, stopForce: 3.5, rise: 1.1, riseAt: 0.05, bumpZeta: 0.27, reboundZeta: 0.56, rc: 0.36, anti: 0.2, tyre: 270e3, tyreTravel: 0.08 },
  rear: { ...COIL, springBase: 0.68, hz: 1.25, unsprung: 95, droop: 0.115, bump: 0.12, stop: 0.05, stopForce: 3.5, rise: 1.2, riseAt: 0.05, bumpZeta: 0.27, reboundZeta: 0.56, rc: 0.45, anti: 0.35, tyre: 270e3, tyreTravel: 0.08 },
  roll: 6.5,
};
/**
 * a pickup's back: a live axle on leaf springs made for a load. Empty, it rides stiff (a higher
 * frequency); its helper leaves come in as it's squashed (two-stage, about 2.3× the rate:
 * ARB's EL122RB pack for the Tacoma is 120/283 lbf/in); its leaves rub (Coulomb friction); a tall
 * bump stop.
 */
const LEAF = { kind: "leaf", springBase: 0.72, knee: 0.1, digress: 0.45, bypass: 1, bumpZeta: 0.27, reboundZeta: 0.56, stop: 0.06, stopForce: 4, rc: 0.45, anti: 0.3, tyreTravel: 0.07 } as const;
/** a crew-cab pickup (Hilux double cab, Tundra): double wishbones in front */
const CREW_PICKUP: Springs = {
  front: { ...COIL, hz: 1.2, unsprung: 60, droop: 0.1, bump: 0.09, stop: 0.045, stopForce: 3.5, bumpZeta: 0.29, reboundZeta: 0.6, rc: 0.13, anti: 0.2, tyre: 320e3, tyreTravel: 0.07 },
  rear: { ...LEAF, hz: 1.45, unsprung: 105, droop: 0.08, bump: 0.12, rise: 2.35, riseAt: 0.04, friction: 0.04, tyre: 320e3 },
  roll: 6,
};
/** a single-cab work pickup (Hilux 2WD): lighter, so its leaves (made for a tonne) ride stiffer still */
const WORK_PICKUP: Springs = {
  front: { ...COIL, hz: 1.25, unsprung: 50, droop: 0.09, bump: 0.085, stop: 0.04, stopForce: 3.5, bumpZeta: 0.29, reboundZeta: 0.6, rc: 0.12, anti: 0.2, tyre: 260e3, tyreTravel: 0.06 },
  rear: { ...LEAF, hz: 1.55, unsprung: 90, droop: 0.07, bump: 0.13, rise: 2.4, riseAt: 0.035, friction: 0.05, rc: 0.42, tyre: 260e3, tyreTravel: 0.06 },
  roll: 6.5,
};
/** a mid-size saloon (and the taxi): struts in front, multi-link behind, low roll centres */
const SALOON: Springs = {
  front: { ...COIL, hz: 1.3, unsprung: 45, droop: 0.08, bump: 0.075, stop: 0.035, stopForce: 3, bumpZeta: 0.3, reboundZeta: 0.65, rc: 0.07, anti: 0.15, tyre: 240e3, tyreTravel: 0.05 },
  rear: { ...COIL, hz: 1.45, unsprung: 45, droop: 0.085, bump: 0.085, stop: 0.035, stopForce: 3, rise: 1.1, riseAt: 0.04, bumpZeta: 0.3, reboundZeta: 0.65, rc: 0.11, anti: 0.3, tyre: 240e3, tyreTravel: 0.05 },
  roll: 4.2,
};
/**
 * a big electric pickup on air springs at all four corners (the Cybertruck: double wishbones in
 * front, multi-link behind, adaptive air with adaptive dampers). Air springs get stiffer the more
 * they're squashed (the bag's pressure rises), so a soft ride standing and a firm end to the travel;
 * no leaves to rub. A low centre of mass (the battery in the floor) for its size. Estimated from
 * its class (docs/suspension.md): Tesla publishes travel and heights, not rates.
 */
const AIR = { kind: "air", springBase: 1, knee: 0.1, digress: 0.45, bypass: 1, friction: 0, stopForce: 3.5, rise: 1.6, riseAt: 0.04, bumpZeta: 0.3, reboundZeta: 0.64, tyreTravel: 0.08 } as const;
const AIR_TRUCK: Springs = {
  front: { ...AIR, hz: 1.2, unsprung: 75, droop: 0.11, bump: 0.12, stop: 0.045, rc: 0.1, anti: 0.2, tyre: 330e3 },
  rear: { ...AIR, hz: 1.35, unsprung: 80, droop: 0.11, bump: 0.13, stop: 0.05, rc: 0.14, anti: 0.3, tyre: 330e3 },
  roll: 4.5,
};
/** a utility quad with its rider (Grizzly 700: 193 mm of travel in front, 231 mm behind): stiff-ish coilovers on soft, low-pressure tyres */
const QUAD: Springs = {
  front: { ...COIL, kind: "coilover", hz: 1.45, unsprung: 18, droop: 0.06, bump: 0.1, stop: 0.03, stopForce: 4, rise: 1.15, riseAt: 0.05, knee: 0.15, bumpZeta: 0.3, reboundZeta: 0.62, rc: 0.15, anti: 0.35, tyre: 55e3, tyreTravel: 0.07 },
  rear: { ...COIL, kind: "coilover", hz: 1.6, unsprung: 22, droop: 0.06, bump: 0.12, stop: 0.035, stopForce: 4, rise: 1.15, riseAt: 0.05, knee: 0.15, bumpZeta: 0.3, reboundZeta: 0.62, rc: 0.17, anti: 0.45, tyre: 55e3, tyreTravel: 0.07 },
  roll: 6,
};
/**
 * a long-travel side-by-side (a RZR or a Maverick X3 has 0.55–0.6 m of wheel travel; this smaller
 * one about 0.45 m): dual-rate coilovers with tender springs, bypass shocks that stiffen deep in
 * their stroke, digressive past a high knee so dunes and whoops are soaked up, not kicked back.
 */
const LONG_TRAVEL = { kind: "coilover", springBase: 1, knee: 0.18, digress: 0.35, bypass: 2.5, friction: 0, rise: 1.6, stop: 0.05, stopForce: 4.5, bumpZeta: 0.32, reboundZeta: 0.66, tyre: 140e3, tyreTravel: 0.08 } as const;
const BUGGY: Springs = {
  front: { ...LONG_TRAVEL, hz: 1.15, unsprung: 30, droop: 0.15, bump: 0.24, riseAt: 0.1, rc: 0.15, anti: 0.25 },
  rear: { ...LONG_TRAVEL, hz: 1.3, unsprung: 35, droop: 0.17, bump: 0.27, riseAt: 0.12, rc: 0.2, anti: 0.35 },
  roll: 6,
};

/**
 * The driving spec of a kind (and its look: the two pickups and the two SUVs differ in size).
 * Throws for vehicles that can't be driven.
 */
export function driveSpec(name: string, variant = 0): DriveSpec {
  return withSuspension(rawSpec(name, variant));
}

/** a spec before its suspension's worked out: the axles' data and the roll gradient wanted */
type RawSpec = Omit<DriveSpec, "suspension" | "rollBars"> & { springs: Springs };
interface Springs { front: AxleData; rear: AxleData; /** deg/g */ roll: number }

/** Work out the suspension for its weight on each axle, its tracks and its centre of mass. */
function withSuspension(r: RawSpec): DriveSpec {
  const { springs, ...rest } = r;
  const fw = r.wheels.find(w => w.front)!, bw = r.wheels.find(w => !w.front)!;
  // (the weight on each axle: by where the centre of mass is between them)
  const share = (r.mid - bw.z) / (fw.z - bw.z);
  const front = axle(springs.front, r.mass, share, 2 * Math.abs(fw.x)), rear = axle(springs.rear, r.mass, 1 - share, 2 * Math.abs(bw.x));
  // the bars, for the roll gradient wanted, a little more of the roll stiffness at the front than its share of the weight
  const gradient = setBars(front, rear, r.mass, r.massY - rollAxisHeight(front, rear), springs.roll, Math.max(0.55, share + 0.05));
  return {
    ...rest,
    suspension: { min: Math.min(front.min, rear.min), max: Math.max(front.max, rear.max), front, rear, gradient },
    rollBars: [front.bar, rear.bar],
  };
}

function rawSpec(name: string, variant: number): RawSpec {
  switch (name) {
    case "suv": {
      const old = variant % 2 === 1;
      return {
        name, label: "SUV", mass: 2550, width: 1.98, length: old ? 4.76 : 5.0, bottom: 0.34, top: 1.84, mid: old ? 0.04 : 0, massY: 0.7,
        wheels: old ? axles(1.5, -1.4, 0.41, 0.97) : axles(1.52, -1.45, 0.4, 1.0),
        springs: old ? OLD_SUV : SUV,
        steer: 0.6, torque: old ? 450 : 500, rpm: 6000, idle: 750, engineInertia: 0.25, curve: LAZY,
        gears: [4.3, 2.6, 1.7, 1.25, 1.0, 0.8], reverse: -3.6, final: 3.55, shiftUp: 5100, shiftDown: 1900,
        drive: "all", lsd: 1.3, top_speed: old ? 48 : 53, brake: 3000, brakeFront: 0.64, handbrake: 4200, grip: 0.98, tyre: "road",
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
        springs: crew ? CREW_PICKUP : WORK_PICKUP,
        steer: 0.58, torque: crew ? 470 : 245, rpm: crew ? 6000 : 5800, idle: 750, engineInertia: crew ? 0.25 : 0.17, curve: crew ? LAZY : PETROL,
        gears: crew ? [4.3, 2.6, 1.7, 1.25, 1.0, 0.8] : [3.8, 2.2, 1.45, 1.05, 0.8], reverse: -3.6, final: crew ? 3.55 : 3.9,
        shiftUp: crew ? 5100 : 5000, shiftDown: 1900,
        drive: crew ? "all" : "rear", lsd: crew ? 1.3 : 1.6, top_speed: crew ? 50 : 45, brake: crew ? 2900 : 2000, brakeFront: 0.66, handbrake: crew ? 4000 : 3000,
        grip: 0.98, tyre: "road", wheelInertia: crew ? 2.0 : 1.4, drag: crew ? 1.4 : 1.15, rolling: 0.013,
        seat: [0.42, 0.95, crew ? 0.6 : 0.55], open: false, chase: { distance: crew ? 8.0 : 7.4, height: 2.6 },
      };
    }
    case "sedan":
    case "taxi":
      return {
        name, label: name === "taxi" ? "taxi" : "saloon", mass: 1500, width: 1.84, length: 4.86, bottom: 0.26, top: 1.38, mid: 0, massY: 0.5,
        wheels: axles(1.48, -1.42, 0.33, 0.925, 0.22),
        springs: SALOON,
        steer: 0.62, torque: 275, rpm: 6800, idle: 800, engineInertia: 0.16, curve: PETROL,
        gears: [3.6, 2.15, 1.45, 1.1, 0.87, 0.7], reverse: -3.4, final: 3.9, shiftUp: 6000, shiftDown: 2000,
        drive: "rear", lsd: 1.5, top_speed: 58, brake: 1700, brakeFront: 0.66, handbrake: 2600, grip: 1.05, tyre: "road",
        wheelInertia: 1.1, drag: 0.68, rolling: 0.012,
        seat: [0.4, 0.75, -0.2], open: false, chase: { distance: 6.8, height: 2.2 },
      };
    case "quad":
      return {
        name, label: "quad bike", mass: 360, width: 1.1, length: 1.9, bottom: 0.3, top: 1.0, mid: 0, massY: 0.34,
        wheels: [W(0.44, 0.62, 0.28, 0.26, true), W(-0.44, 0.62, 0.28, 0.26, true), W(0.44, -0.58, 0.28, 0.26, false), W(-0.44, -0.58, 0.28, 0.26, false)],
        springs: QUAD,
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
        springs: BUGGY,
        steer: 0.62, torque: 180, rpm: 8000, idle: 1200, engineInertia: 0.06, curve: REVVY,
        gears: [3.0, 2.0, 1.45, 1.1], reverse: -3.0, final: 5.2, shiftUp: 7200, shiftDown: 3200,
        drive: "all", lsd: 1.2, top_speed: 35, brake: 900, brakeFront: 0.6, handbrake: 1700, grip: 1.2, tyre: "offroad",
        wheelInertia: 1.0, drag: 0.95, rolling: 0.02,
        seat: [0.28, 1.1, -0.4], open: true, chase: { distance: 6.0, height: 2.3 },
      };
    case "cybertruck":
      // (dual-motor: 0–60 mph in 4.1 s, so 0–100 km/h in about 4.3; limited to 180 km/h; one fixed
      // reduction, no gears to change. Its 900 N·m at the motor × 12 is about the real truck's push at
      // the wheels; held to 6,000 rpm, a little past the real one's base speed, as the game's traction
      // control takes some of the launch: 4.5 s to 100 here)
      return {
        name, label: "Cybertruck", mass: 3180, width: 1.97, length: 5.68, bottom: 0.4, top: 1.84, mid: 0, massY: 0.62,
        wheels: [W(0.83, 1.948, 0.479, 0.32, true), W(-0.83, 1.948, 0.479, 0.32, true), W(0.83, -1.726, 0.479, 0.32, false), W(-0.83, -1.726, 0.479, 0.32, false)],
        springs: AIR_TRUCK,
        steer: 0.62, torque: 900, rpm: 15000, idle: 300, engineInertia: 0.08, curve: ELECTRIC,
        gears: [1.0], reverse: -1.0, final: 12, shiftUp: 14000, shiftDown: 600,
        drive: "all", lsd: 1.3, top_speed: 50, brake: 3800, brakeFront: 0.62, handbrake: 4500, grip: 1.05, tyre: "road",
        wheelInertia: 2.4, drag: 1.03, rolling: 0.012,
        seat: [0.42, 0.88, 0.5], open: false, chase: { distance: 8.4, height: 2.8 },
      };
    case "lc300":
      // (the Land Cruiser 300 VX.R, GCC: 3.5 L twin-turbo V6, 305 kW and 700 N·m; ten-speed automatic
      // (4.923 … 0.598, reverse 4.0, final drive 3.31); 2,630 kg at the kerb; 0–100 km/h in about
      // 6.7 s; held to 210 km/h. Double wishbones in front, a four-link live axle on coils behind,
      // AVS adaptive dampers. 265/55 R20 tyres (0.40 m). The wheels where its model has them. 650 N·m
      // here rather than 700, as the game's gearbox shifts without the real one's torque-converter and
      // shift losses: 6.4 s to 100 and 206 km/h in the road test)
      return {
        name, label: "full-size SUV", mass: 2700, width: 1.98, length: 4.98, bottom: 0.36, top: 1.86, mid: 0.1, massY: 0.72,
        wheels: [W(0.83, 1.56, 0.4, 0.265, true), W(-0.83, 1.56, 0.4, 0.265, true), W(0.83, -1.304, 0.4, 0.265, false), W(-0.83, -1.304, 0.4, 0.265, false)],
        springs: SUV,
        steer: 0.6, torque: 650, rpm: 6000, idle: 650, engineInertia: 0.22, curve: TURBO,
        gears: [4.923, 3.153, 2.349, 1.879, 1.462, 1.193, 1.0, 0.792, 0.64, 0.598], reverse: -4.0, final: 3.31, shiftUp: 5400, shiftDown: 1500,
        drive: "all", lsd: 1.3, top_speed: 58.3, brake: 3300, brakeFront: 0.64, handbrake: 4400, grip: 0.98, tyre: "road",
        wheelInertia: 2.2, drag: 1.2, rolling: 0.013,
        seat: [0.44, 0.92, -0.04], open: false, chase: { distance: 7.8, height: 2.7 },
      };
    case "qx80":
      // (the QX80, 2021: 5.6 L V8, 298 kW (400 hp) at 5,800 rpm and 560 N·m at 4,000; seven-speed
      // automatic (4.887 … 0.775, reverse 3.858, final drive 3.357); about 2,700 kg at the kerb, 4WD;
      // 0–100 km/h in about 6.7 s; about 210 km/h. Body on frame: double wishbones at both ends on
      // coils, Hydraulic Body Motion Control. 275/50 R22 tyres (0.42 m). The wheels where its model
      // has them. Its torque here a little under the real one's, as the lc300's is: 6.6 s to 100
      // and 204 km/h in the road test)
      return {
        name, label: "luxury full-size SUV", mass: 2750, width: 2.03, length: 5.34, bottom: 0.37, top: 1.88, mid: 0.2, massY: 0.74,
        wheels: [W(0.87, 1.694, 0.416, 0.275, true), W(-0.87, 1.694, 0.416, 0.275, true), W(0.87, -1.39, 0.416, 0.275, false), W(-0.87, -1.39, 0.416, 0.275, false)],
        springs: SUV_IRS,
        steer: 0.58, torque: 550, rpm: 6400, idle: 650, engineInertia: 0.26, curve: BIG_V8,
        gears: [4.887, 3.17, 2.027, 1.412, 1.0, 0.864, 0.775], reverse: -3.858, final: 3.357, shiftUp: 6000, shiftDown: 1700,
        drive: "all", lsd: 1.3, top_speed: 58.3, brake: 3400, brakeFront: 0.64, handbrake: 4400, grip: 0.97, tyre: "road",
        wheelInertia: 2.4, drag: 1.12, rolling: 0.013,
        seat: [0.44, 0.9, 0.08], open: false, chase: { distance: 8.3, height: 2.8 },
      };
    case "lx700h":
      // (the LX700h, 2025: 3.4 L twin-turbo V6 with a motor in its ten-speed automatic, 341 kW (457
      // hp) and 790 N·m together; the gears as the Land Cruiser 300's (4.923 … 0.598, final drive
      // 3.31); about 2,800 kg at the kerb, full-time 4WD; 0–100 km/h in about 6.5 s; about 210 km/h.
      // Body on frame (as the Land Cruiser 300's): double wishbones in front, a four-link live axle on
      // coils behind, AVS adaptive dampers. 265/50 R22 tyres (0.41 m). The wheels where its model has
      // them. Its torque here under the real one's, as the lc300's is: 6.4 s to 100 and 210 km/h in
      // the road test)
      return {
        name, label: "hybrid luxury SUV", mass: 2800, width: 1.99, length: 5.1, bottom: 0.36, top: 1.82, mid: 0.12, massY: 0.72,
        wheels: [W(0.839, 1.52, 0.414, 0.265, true), W(-0.839, 1.52, 0.414, 0.265, true), W(0.839, -1.333, 0.414, 0.265, false), W(-0.839, -1.333, 0.414, 0.265, false)],
        springs: SUV,
        steer: 0.6, torque: 680, rpm: 6000, idle: 650, engineInertia: 0.22, curve: HYBRID,
        gears: [4.923, 3.153, 2.349, 1.879, 1.462, 1.193, 1.0, 0.792, 0.64, 0.598], reverse: -4.0, final: 3.31, shiftUp: 5400, shiftDown: 1500,
        drive: "all", lsd: 1.3, top_speed: 58.3, brake: 3500, brakeFront: 0.64, handbrake: 4400, grip: 0.98, tyre: "road",
        wheelInertia: 2.3, drag: 1.2, rolling: 0.013,
        seat: [0.44, 0.84, -0.14], open: false, chase: { distance: 8.0, height: 2.75 },
      };
    default:
      throw new Error(`${name} can't be driven`);
  }
}

/**
 * How long a wheel's suspension is (Jolt's length, attachment to wheel centre) with the vehicle
 * standing on flat ground, m: its springs and tyres squeezed by its share of the weight. The front
 * wheels', or the back ones' with `back`.
 */
export function restLength(spec: DriveSpec, gravity = G, back = false): number {
  const a = back ? spec.suspension.rear : spec.suspension.front;
  return a.max - compressionFor(a, a.corner * gravity);
}

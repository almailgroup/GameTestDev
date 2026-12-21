/**
 * How each driveable vehicle is put together for driving: its weight, its wheels (where its model
 * has them), its engine and gearing, how far its steering turns, where the driver sits. Worked out
 * from the catalog (world/traffic/catalog.json: each model's real vehicle's numbers, its measured
 * size and wheels), so the physics wheels sit where the drawn ones are; or, asked for a category
 * ("suv", "pickup", "sedan"), that kind's typical one (tests, and playtests that want any).
 *
 * Every vehicle's own frame is the model's: front towards +z, wheels on y = 0, +x on its left.
 * No three.js and no physics in here (tested on its own).
 */

import { MODELS, catalogModel, bodyWidth, type CatalogModel } from "../../world/traffic/catalog";

/** the categories that stand for their typical vehicle */
const TYPICAL_NAMES = ["suv", "pickup", "sedan", "taxi"] as const;

/** The vehicles the player can drive: every model in the catalog but the motorbikes (catalog ids). */
export const DRIVEABLE: readonly string[] = MODELS.filter(m => m.category !== "motorbike").map(m => m.id);
export type DriveableName = string;

/** Can this be driven (a catalog id, or one of the categories that stand for their typical vehicle)? */
export function isDriveable(name: string): boolean {
  return DRIVEABLE.includes(name) || (TYPICAL_NAMES as readonly string[]).includes(name);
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
  /** open to the air: the rider shows (none of the catalog's now) */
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
/** a big lazy one (an old 4×4's, a diesel's): its torque low down */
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
/** a supercharged V8 (the Hellcat's, the TRX's, the Raptor R's): strong from just off idle to the red line */
const SUPERCHARGED: [number, number][] = [[0, 0.62], [0.12, 0.78], [0.25, 0.9], [0.45, 1], [0.7, 0.98], [0.88, 0.9], [1, 0.8]];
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
/** a mid-size saloon (and the taxi): struts in front, multi-link behind, low roll centres */
const SALOON: Springs = {
  front: { ...COIL, hz: 1.3, unsprung: 45, droop: 0.08, bump: 0.075, stop: 0.035, stopForce: 3, bumpZeta: 0.3, reboundZeta: 0.65, rc: 0.07, anti: 0.15, tyre: 240e3, tyreTravel: 0.05 },
  rear: { ...COIL, hz: 1.45, unsprung: 45, droop: 0.085, bump: 0.085, stop: 0.035, stopForce: 3, rise: 1.1, riseAt: 0.04, bumpZeta: 0.3, reboundZeta: 0.65, rc: 0.11, anti: 0.3, tyre: 240e3, tyreTravel: 0.05 },
  roll: 4.2,
};
/** a performance saloon (the Hellcat): stiffer springs and bars, lower, less roll */
const SPORTS: Springs = {
  front: { ...SALOON.front, hz: 1.55, droop: 0.07, bump: 0.065, bumpZeta: 0.34, reboundZeta: 0.7, tyre: 280e3, tyreTravel: 0.045 },
  rear: { ...SALOON.rear, hz: 1.7, droop: 0.075, bump: 0.075, bumpZeta: 0.34, reboundZeta: 0.7, tyre: 280e3, tyreTravel: 0.045 },
  roll: 3.2,
};
/** a big saloon on air springs (the S-Class): soft standing, firm deep in its travel */
const AIR_SALOON: Springs = {
  front: { ...SALOON.front, kind: "air", hz: 1.15, rise: 1.5, riseAt: 0.035 },
  rear: { ...SALOON.rear, kind: "air", hz: 1.25, rise: 1.55, riseAt: 0.035 },
  roll: 3.8,
};
/**
 * a pickup on coils at the back (the Ram 1500's five-link, the Gladiator's, the Raptors' long-travel
 * ones): the front as a crew cab's, the back a live axle on coils, softer than leaves, more travel
 */
const PICKUP_COIL: Springs = {
  front: { ...COIL, hz: 1.15, unsprung: 65, droop: 0.12, bump: 0.11, stop: 0.05, stopForce: 3.5, bumpZeta: 0.3, reboundZeta: 0.62, rc: 0.13, anti: 0.2, tyre: 300e3, tyreTravel: 0.08 },
  rear: { ...COIL, springBase: 0.68, hz: 1.3, unsprung: 100, droop: 0.12, bump: 0.13, stop: 0.055, stopForce: 3.8, rise: 1.25, riseAt: 0.05, bumpZeta: 0.3, reboundZeta: 0.62, rc: 0.42, anti: 0.35, tyre: 300e3, tyreTravel: 0.08 },
  roll: 6,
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
/**
 * The driving spec of a catalog model (by its id), or of a category's typical vehicle ("suv",
 * "pickup", "sedan", "taxi"). Throws for what can't be driven. (`variant`, a look, changes nothing.)
 */
export function driveSpec(name: string, _variant = 0): DriveSpec {
  return withSuspension(rawSpec(name));
}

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

function rawSpec(name: string): RawSpec {
  const m = catalogModel(name);
  if (m && m.category !== "motorbike") return fromCatalog(m);
  switch (name) {
    case "suv":
      // (a typical full-size SUV)
      return {
        name, label: "SUV", mass: 2550, width: 1.98, length: 5.0, bottom: 0.34, top: 1.84, mid: 0, massY: 0.7,
        wheels: axles(1.52, -1.45, 0.4, 1.0),
        springs: SUV,
        steer: 0.6, torque: 500, rpm: 6000, idle: 750, engineInertia: 0.25, curve: LAZY,
        gears: [4.3, 2.6, 1.7, 1.25, 1.0, 0.8], reverse: -3.6, final: 3.55, shiftUp: 5100, shiftDown: 1900,
        drive: "all", lsd: 1.3, top_speed: 53, brake: 3000, brakeFront: 0.64, handbrake: 4200, grip: 0.98, tyre: "road",
        wheelInertia: 2.0, drag: 1.25, rolling: 0.013,
        seat: [0.42, 0.95, 0.15], open: false, chase: { distance: 7.6, height: 2.6 },
      };
    case "pickup":
      // (a typical crew-cab pickup)
      return {
        name, label: "pickup", mass: 2400, width: 2.0, length: 5.7, bottom: 0.36, top: 1.86, mid: 0.02, massY: 0.66,
        wheels: axles(1.82, -1.62, 0.41, 1.01),
        springs: CREW_PICKUP,
        steer: 0.58, torque: 470, rpm: 6000, idle: 750, engineInertia: 0.25, curve: LAZY,
        gears: [4.3, 2.6, 1.7, 1.25, 1.0, 0.8], reverse: -3.6, final: 3.55, shiftUp: 5100, shiftDown: 1900,
        drive: "all", lsd: 1.3, top_speed: 50, brake: 2900, brakeFront: 0.66, handbrake: 4000,
        grip: 0.98, tyre: "road", wheelInertia: 2.0, drag: 1.4, rolling: 0.013,
        seat: [0.42, 0.95, 0.6], open: false, chase: { distance: 8.0, height: 2.6 },
      };
    case "sedan":
    case "taxi":
      // (a typical mid-size saloon)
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
    default:
      throw new Error(`${name} can't be driven`);
  }
}

/** each suspension kind the catalog names */
const SPRINGS: Record<string, Springs> = { suv: SUV, suv_irs: SUV_IRS, pickup: CREW_PICKUP, pickup_coil: PICKUP_COIL, saloon: SALOON, sports: SPORTS, air_saloon: AIR_SALOON, air: AIR_TRUCK, van: CREW_PICKUP, heavy: CREW_PICKUP };
/** each engine kind's torque over its revs */
const CURVES: Record<string, [number, number][]> = { turbo: TURBO, v8: BIG_V8, sc: SUPERCHARGED, petrol: PETROL, hybrid: HYBRID, electric: ELECTRIC, diesel: LAZY };
/** drag coefficient × frontal area, by kind, m² */
const DRAG: Record<string, number> = { suv: 1.2, luxury_suv: 1.15, pickup: 1.35, sedan: 0.68, hatchback: 0.65, coupe: 0.62, van: 1.45, taxi: 0.7, bus: 5.5, truck: 6.5 };
/** how high the body's bottom is over the ground, by kind, m; and its centre of mass, as a share of its height */
const LOW: Record<string, [number, number]> = { suv: [0.36, 0.37], luxury_suv: [0.37, 0.37], pickup: [0.38, 0.35], sedan: [0.24, 0.34], hatchback: [0.22, 0.34], coupe: [0.2, 0.36], van: [0.3, 0.36], taxi: [0.24, 0.34], bus: [0.45, 0.33], truck: [0.5, 0.36] };

/**
 * A catalog model's spec: its real vehicle's engine, gearbox, mass and top speed (catalog.json's
 * `specs`: the makers' figures), its size and wheels as its model has them, its seat from its
 * steering wheel; its suspension the kind its real one is. The torque a little under the real one's
 * (the game's gearbox shifts without a torque converter's and a shift's losses), or the catalog's
 * `game.nm`.
 */
function fromCatalog(m: CatalogModel): RawSpec {
  const r = m.specs, g = r.game ?? {}, size = m.size, cat = m.category;
  const mass = g.mass ?? Math.round(r.kg + 80);
  const front = Math.max(...m.wheels.map(w => w[1]));
  const radius = m.wheel.radius, width = m.wheel.width;
  // (in one order, whatever the model's file has: front left, front right, back left, back right; the
  // differentials go by number)
  const wheels = m.wheels.map(([x, z]) => W(x, z, radius, width, z > front - 0.3)).sort((a, b) => Number(b.front) - Number(a.front) || b.x - a.x);
  const [bottom, cg] = LOW[cat] ?? [0.32, 0.36];
  const electric = r.engine === "electric";
  const at = m.steer.at;
  // (the driver's hip, from the steering wheel: as catalog.ts's model rigs have it, modelCars.ts's seatFor)
  const seat: [number, number, number] = g.seat ?? [at[0], at[1] - 0.31, at[2] - 0.52];
  return {
    name: m.id, label: g.label ?? m.label, mass, width: bodyWidth(m), length: Math.round(size.length * 0.99 * 1000) / 1000,
    bottom, top: Math.round((size.height - 0.1) * 100) / 100, mid: 0, massY: Math.round(Math.max(0.45, size.height * cg) * 100) / 100,
    wheels,
    springs: SPRINGS[r.springs] ?? SUV,
    steer: g.steer ?? (cat === "bus" || cat === "truck" ? 0.55 : cat === "pickup" ? 0.58 : cat === "sedan" || cat === "coupe" || cat === "hatchback" ? 0.62 : 0.6),
    torque: g.nm ?? Math.round(r.nm * 0.93), rpm: r.redline, idle: electric ? 300 : 650,
    engineInertia: electric ? 0.08 : Math.round((0.1 + r.nm / 6000) * 100) / 100, curve: CURVES[r.engine] ?? PETROL,
    gears: r.gears, reverse: -Math.abs(r.reverse), final: r.final,
    shiftUp: Math.round(r.redline * (electric ? 0.93 : 0.9)), shiftDown: Math.round(r.redline * (electric ? 0.04 : 0.25)),
    // (front-wheel drive is driven as all-wheel: the physics drives the back axle or all four)
    drive: r.drive === "rwd" ? "rear" : "all", lsd: r.drive === "rwd" ? 1.5 : 1.3,
    top_speed: Math.round((r.top / 3.6) * 10) / 10,
    brake: Math.round(mass * 1.22), brakeFront: 0.64, handbrake: Math.round(mass * 1.63),
    // (road tyres: an SUV's or a pickup's heavy and tall on them, a saloon's lower and stickier)
    grip: r.springs === "sports" ? 1.08 : cat === "sedan" || cat === "taxi" || cat === "hatchback" || cat === "coupe" ? 1.05 : 0.98, tyre: "road",
    wheelInertia: Math.round(radius * radius * 13.75 * 10) / 10,
    drag: DRAG[cat] ?? 1.0, rolling: 0.013,
    seat, open: false,
    chase: g.chase ?? { distance: Math.round((size.length * 1.55 + 0.1) * 10) / 10, height: Math.round((0.9 + size.height * 0.92) * 100) / 100 },
  };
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

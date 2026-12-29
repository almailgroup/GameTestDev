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

import { BUGGY as SAND_BUGGY, isSandKind } from "../../world/traffic/sandKinds";
import { MODELS, catalogModel, bodyWidth, type CatalogModel, type Handling } from "../../world/traffic/catalog";
import { pairShare, TYRES, type TyreKind } from "./tyres";

/** the categories that stand for their typical vehicle */
const TYPICAL_NAMES = ["suv", "pickup", "sedan", "taxi"] as const;

/** The vehicles the player can drive: every model in the catalog but the motorbikes (catalog ids). */
export const DRIVEABLE: readonly string[] = MODELS.filter(m => m.category !== "motorbike").map(m => m.id);
export type DriveableName = string;

/** Can this be driven (a catalog id, or one of the categories that stand for their typical vehicle)? */
export function isDriveable(name: string): boolean {
  return DRIVEABLE.includes(name) || isSandKind(name) || (TYPICAL_NAMES as readonly string[]).includes(name);
}

import { axle, rollAxisHeight, rollStiffness, setBars, G, compressionFor, type Axle, type AxleData } from "./suspension";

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
  /** the centre of mass: above the ground, and along (from the model's origin, + front), m */
  massY: number;
  massZ: number;
  /** front left, front right, back left, back right */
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
  /** radians the front wheels turn at most (at a standstill: the pair's mean, the inside one more, the outside one less) */
  steer: number;
  /** radians the back ones turn at most: against the front at town speeds, with them at speed (0: they don't) */
  rearSteer: number;
  /** the steering wheel's turns, lock to lock; radians of road-wheel angle lost round straight ahead (a vague one) */
  turns: number;
  slack: number;
  /** how much of its steering it loses per g it's cornering at, rad/g (the springs' and rubbers' give: understeer) */
  give: number;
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
  /** seconds a change of gear takes; the torque converter's multiplication at a standstill; seconds the engine takes to answer the pedal; the share of its push its electronics let through off the line (all of it by 45 km/h) */
  shift: number;
  stall: number;
  lag: number;
  launch: number;
  /** which wheels the engine drives, and the front axle's share of it */
  drive: "rear" | "all" | "front";
  split: number;
  /** how much the differentials (front, back, between the axles) hold the wheels together (1 locked … higher, freer; Jolt's limited-slip ratio) */
  lsd: { front: number; rear: number; centre: number };
  /** traction control lets the driven wheels slip this much more than the game's usual; its stability control lets the tail out this far, rad */
  slip: number;
  esc: number;
  /** m/s it won't be pushed past (a governor; air and the tyres slow it before that, mostly) */
  top_speed: number;
  /** N·m of brake on each wheel (on average: the front ones get more, by `brakeFront`); of handbrake on the back ones */
  brake: number;
  brakeFront: number;
  handbrake: number;
  /** its tyres (tyres.ts), and their grip on dry tarmac standing: along, and across (front axle, back axle) */
  tyre: TyreKind;
  gripLong: number;
  gripLat: [number, number];
  /** what it holds on a skidpad, g (what `gripLat` was worked out to give) */
  pad: number;
  /** one wheel and tyre's inertia about its axle, kg·m² */
  wheelInertia: number;
  /** air drag (drag coefficient × frontal area, m²) and rolling resistance (× its weight) */
  drag: number;
  rolling: number;
  /** where the driver sits (in its own frame), m: what the world sees as "the player" while driving */
  seat: [number, number, number];
  /** open to the air: the rider shows (the camps' buggies and quads) */
  open: boolean;
  /** how far behind it, and how high, the chase camera sits (m) */
  chase: { distance: number; height: number };
}

const W = (x: number, z: number, radius: number, width: number, front: boolean): WheelSpec => ({ x, z, radius, width, front });

/** How far behind a vehicle's middle the camera drives, m: 3.4 m or so off its back, whatever its length (the furthest it goes: ChaseCam.ts). */
export function chaseDistance(length: number): number {
  return Math.round((length / 2 + 3.37) * 100) / 100;
}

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
 * How each kind of engine's torque builds from idle (revs / the highest → share of its most); past
 * where its power peaks it falls as power over revs (`torqueCurve`). A modern turbo has all of it from
 * about 2,000 rpm; a big naturally aspirated V8 builds to 4,000 and more; a supercharged one is strong
 * from just off idle; a hybrid's motor fills in below the turbos' boost; a motor's all there at once.
 */
const BUILDS: Record<string, [number, number][]> = {
  turbo: [[0, 0.42], [0.13, 0.6], [0.25, 0.86], [0.33, 0.97], [0.42, 1], [1, 1]],
  v8: [[0, 0.62], [0.15, 0.76], [0.35, 0.9], [0.6, 1], [0.75, 1], [1, 0.94]],
  petrol: [[0, 0.55], [0.15, 0.72], [0.33, 0.9], [0.55, 1], [0.75, 1], [1, 0.92]],
  sc: [[0, 0.62], [0.12, 0.78], [0.25, 0.9], [0.45, 1], [1, 1]],
  hybrid: [[0, 0.72], [0.13, 0.84], [0.25, 0.96], [0.33, 1], [1, 1]],
  electric: [[0, 1], [1, 1]],
  diesel: [[0, 0.62], [0.2, 0.85], [0.4, 1], [0.75, 1], [1, 0.85]],
};

/** an engine's torque over its revs: how its kind builds, held to its most power (kW, for `nm` N·m at most, at up to `redline` rpm), easing off at the red line */
export function torqueCurve(kind: string, kw: number, nm: number, redline: number): [number, number][] {
  const build = BUILDS[kind] ?? BUILDS.petrol!, cap = (kw * 1000) / (nm * redline * (Math.PI / 30)), out: [number, number][] = [];
  const at = (x: number) => { let k = 1; while (k < build.length - 1 && build[k]![0] < x) k++; const [x0, y0] = build[k - 1]!, [x1, y1] = build[k]!; return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0); };
  for (let i = 0; i <= 20; i++) {
    const x = i / 20, tail = kind === "electric" ? 1 : 1 - 0.1 * Math.max(0, (x - 0.9) / 0.1);
    out.push([x, Math.min(at(x), x > 0 ? cap / x : 1) * tail]);
  }
  // (the most of it 1: a peaky engine's cap can come just before its build is done)
  const most = Math.max(...out.map(p => p[1]));
  return out.map(([x, y]) => [x, y / most]);
}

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
 * the camps' buggy: a long-travel sand car (0.42 m in front, 0.45 behind): dual-rate coilovers, bypass shocks that stiffen
 * deep in their stroke and digress past a high knee, so that a dune's foot is soaked up and not kicked back
 */
const LONG_TRAVEL = { kind: "coilover", springBase: 1, knee: 0.18, digress: 0.35, bypass: 2.5, friction: 0, rise: 1.6, stop: 0.05, stopForce: 4.5, bumpZeta: 0.33, reboundZeta: 0.68, tyre: 125e3, tyreTravel: 0.09 } as const;
const BUGGY: Springs = {
  front: { ...LONG_TRAVEL, hz: 1.2, unsprung: 32, droop: 0.15, bump: 0.2, riseAt: 0.09, rc: 0.15, anti: 0.25 },
  rear: { ...LONG_TRAVEL, hz: 1.35, unsprung: 38, droop: 0.16, bump: 0.22, riseAt: 0.1, rc: 0.2, anti: 0.35 },
  roll: 6,
};
/** and its quad, with its rider: short stiff-ish coilovers on soft low-pressure tyres that give nearly as much */
const QUAD: Springs = {
  front: { ...COIL, kind: "coilover", hz: 1.5, unsprung: 18, droop: 0.07, bump: 0.11, stop: 0.03, stopForce: 4, rise: 1.2, riseAt: 0.05, knee: 0.15, bumpZeta: 0.32, reboundZeta: 0.64, rc: 0.15, anti: 0.3, tyre: 55e3, tyreTravel: 0.07 },
  rear: { ...COIL, kind: "coilover", hz: 1.65, unsprung: 22, droop: 0.07, bump: 0.13, stop: 0.035, stopForce: 4, rise: 1.2, riseAt: 0.05, knee: 0.15, bumpZeta: 0.32, reboundZeta: 0.64, rc: 0.17, anti: 0.4, tyre: 55e3, tyreTravel: 0.07 },
  roll: 6,
};
/**
 * The camps' own two (world/traffic/sandKinds.ts): light, geared short, all four wheels driven, soft wide tyres that ride up
 * on sand. A small engine that likes revs through a belt (its four ratios close together, hardly felt changing).
 */
function sandSpec(m: CatalogModel): RawSpec {
  const r = m.specs, big = m.id === SAND_BUGGY, { radius, width } = m.wheel;
  return {
    name: m.id, label: m.label, mass: r.kg + 80, width: big ? 1.62 : 1.0, length: big ? 3.1 : 1.86, bottom: big ? 0.36 : 0.32, top: big ? 1.72 : 1.0, mid: 0, massY: big ? 0.5 : 0.43, massZ: big ? -0.06 : -0.02,
    wheels: m.wheels.map(([x, z]) => W(x, z, radius, width, z > 0)),
    springs: big ? BUGGY : QUAD, ...PLAIN, lsd: { front: 1.6, rear: 1.03, centre: 1.3 }, slip: 1.7, esc: big ? 0.5 : 0.42, shift: 0.12, stall: 1.9, lag: 0.03, launch: 1,
    turns: big ? 1.6 : 0.3, steer: big ? 0.56 : 0.6, pad: big ? 0.74 : 0.66, stop: big ? 46 : 50, under: big ? 2 : 2.4, spare: 0.04,
    torque: r.nm, rpm: r.redline, idle: 1300, engineInertia: big ? 0.06 : 0.03, curve: torqueCurve(r.engine, r.kw, r.nm, r.redline),
    gears: r.gears, reverse: -r.reverse, final: r.final, shiftUp: Math.round(r.redline * 0.9), shiftDown: Math.round(r.redline * 0.42),
    drive: "all", split: big ? 0.36 : 0.42, top_speed: r.top / 3.6, brake: big ? 1050 : 400, brakeFront: 0.6, handbrake: big ? 1700 : 640, tyre: "dune",
    wheelInertia: big ? 1.3 : 0.5, drag: big ? 1.0 : 0.62, rolling: TYRES.dune.roll,
    seat: big ? [0.35, 0.95, -0.3] : [0, 1.0, -0.28], open: true, chase: { distance: big ? 5.9 : 4.7, height: big ? 2.35 : 1.95 },
  };
}
/**
 * The driving spec of a catalog model (by its id), or of a category's typical vehicle ("suv",
 * "pickup", "sedan", "taxi"). Throws for what can't be driven. (`variant`, a look, changes nothing.)
 */
export function driveSpec(name: string, _variant = 0): DriveSpec {
  return withSuspension(rawSpec(name));
}

type RawSpec = Omit<DriveSpec, "suspension" | "rollBars" | "gripLong" | "gripLat" | "give"> & { springs: Springs; /** 100–0 km/h, m; understeer gradient, deg/g; how much more grip the back has at the limit */ stop: number; under: number; spare: number };
interface Springs { front: AxleData; rear: AxleData; /** deg/g */ roll: number }

/** Work out the suspension for its weight on each axle, its tracks and its centre of mass; and its tyres' grip, for what it holds on a skidpad and how short it stops. */
function withSuspension(r: RawSpec): DriveSpec {
  const { springs, stop, under, spare, ...rest } = r;
  const fw = r.wheels.find(w => w.front)!, bw = r.wheels.find(w => !w.front)!;
  // (the weight on each axle: by where the centre of mass is between them)
  const share = (r.massZ - bw.z) / (fw.z - bw.z);
  const front = axle(springs.front, r.mass, share, track(r.wheels, true)), rear = axle(springs.rear, r.mass, 1 - share, track(r.wheels, false));
  // the bars, for the roll gradient wanted, a little more of the roll stiffness at the front than its share of the weight
  const gradient = setBars(front, rear, r.mass, r.massY - rollAxisHeight(front, rear), springs.roll, Math.max(0.55, share + 0.05));
  return {
    ...rest, ...tyreGrip(r, front, rear, { stop, under, spare }),
    suspension: { min: Math.min(front.min, rear.min), max: Math.max(front.max, rear.max), front, rear, gradient },
    rollBars: [front.bar, rear.bar],
  };
}

/** an axle's track: twice its wheels' mean distance from the middle (a model's may be a centimetre or two out) */
export function track(wheels: readonly WheelSpec[], front: boolean): number {
  const w = wheels.filter(x => x.front === front);
  return (2 * w.reduce((a, x) => a + Math.abs(x.x), 0)) / w.length;
}

/** what a road test's numbers lose to the car's own drag, its brakes' and steering's imperfection (found by driving them: tests/carphysics.test.ts holds them to it) */
const FOUND = { stop: 1.055, pad: 1.055, under: 0.87 };

/**
 * The tyres' grip on dry tarmac, standing, that gives the car's own road-test figures: across, each
 * axle's so that with its weight moved to its outside tyres (by its roll stiffness, its roll centres,
 * how high it sits) the front holds just what it held on the skidpad and the back `spare` more;
 * along, so that it stops from 100 km/h in `stop` m. And how much its steering gives per g, for its
 * understeer gradient (what its tyres' own slip doesn't make of it).
 */
function tyreGrip(r: RawSpec, front: Axle, rear: Axle, o: { stop: number; under: number; spare: number }): Pick<DriveSpec, "gripLong" | "gripLat" | "give"> {
  const t = TYRES[r.tyre], W = r.mass * G, g = r.pad;
  const kf = rollStiffness(front), kr = rollStiffness(rear), arm = r.massY - rollAxisHeight(front, rear);
  // (the roll moment, and the little its lean adds)
  const M = W * g * arm * (1 / (1 - (W * arm) / (kf + kr)));
  const moved = (a: Axle, k: number) => ((M * k) / (kf + kr) + W * a.share * g * a.rc) / a.track;
  const f = g / pairShare(W * front.share, moved(front, kf), t.load) * FOUND.pad, b = (g / pairShare(W * rear.share, moved(rear, kr), t.load)) * (1 + o.spare) * FOUND.pad;
  // braking: the weight thrown on the front tyres costs a little (load sensitivity); the air helps a little
  const a = 27.78 ** 2 / (2 * o.stop) / G, wheelbase = r.wheels[0]!.z - r.wheels[2]!.z, thrown = (a * r.massY) / wheelbase;
  const eff = (front.share + thrown) * Math.max(0.6, 1 - (t.load * thrown) / front.share) + (rear.share - thrown) * Math.min(1.15, 1 + (t.load * thrown) / rear.share);
  const air = (0.5 * 1.18 * r.drag * 27.78 ** 2 * 0.5) / W;
  // understeer: the tyres' slip angles front and back at 0.3 g, and the rest the steering's give
  const slip = (grip: number) => t.peakLat * (0.3 / grip) / (t.fall * Math.tan(Math.PI / (2 * t.fall)));
  const own = (slip(f) - slip(b)) / 0.3;
  return { gripLong: ((a - air - t.roll) / eff) * FOUND.stop, gripLat: [f, b], give: Math.max(0, (o.under * FOUND.under * Math.PI) / 180 - own) };
}

/** what the categories' typical vehicles share */
const PLAIN = { rearSteer: 0, slack: 0, shift: 0.34, stall: 1.6, lag: 0.05, launch: 0.8, lsd: { front: 1.4, rear: 1.4, centre: 1.4 }, slip: 1, esc: 0.17 } as const;

function rawSpec(name: string): RawSpec {
  const m = catalogModel(name);
  if (m?.category === "sand") return sandSpec(m);
  if (m && m.category !== "motorbike") return fromCatalog(m);
  switch (name) {
    case "suv":
      // (a typical full-size SUV)
      return {
        name, label: "SUV", mass: 2550, width: 1.98, length: 5.0, bottom: 0.34, top: 1.84, mid: 0, massY: 0.7, massZ: 0,
        wheels: axles(1.52, -1.45, 0.4, 1.0),
        springs: SUV, ...PLAIN, turns: 3.2, pad: 0.8, stop: 41, under: 3, spare: 0.08,
        steer: 0.6, torque: 500, rpm: 6000, idle: 750, engineInertia: 0.25, curve: LAZY,
        gears: [4.3, 2.6, 1.7, 1.25, 1.0, 0.8], reverse: -3.6, final: 3.55, shiftUp: 5100, shiftDown: 1900,
        drive: "all", split: 0.42, top_speed: 53, brake: 3000, brakeFront: 0.64, handbrake: 4200, tyre: "highway",
        wheelInertia: 2.0, drag: 1.25, rolling: 0.013,
        seat: [0.42, 0.95, 0.15], open: false, chase: { distance: chaseDistance(5.0), height: 2.6 },
      };
    case "pickup":
      // (a typical crew-cab pickup)
      return {
        name, label: "pickup", mass: 2400, width: 2.0, length: 5.7, bottom: 0.36, top: 1.86, mid: 0.02, massY: 0.66, massZ: 0.02,
        wheels: axles(1.82, -1.62, 0.41, 1.01),
        springs: CREW_PICKUP, ...PLAIN, turns: 3.4, pad: 0.79, stop: 41.5, under: 3.4, spare: 0.08,
        steer: 0.58, torque: 470, rpm: 6000, idle: 750, engineInertia: 0.25, curve: LAZY,
        gears: [4.3, 2.6, 1.7, 1.25, 1.0, 0.8], reverse: -3.6, final: 3.55, shiftUp: 5100, shiftDown: 1900,
        drive: "all", split: 0.42, top_speed: 50, brake: 2900, brakeFront: 0.66, handbrake: 4000,
        tyre: "highway", wheelInertia: 2.0, drag: 1.4, rolling: 0.013,
        seat: [0.42, 0.95, 0.6], open: false, chase: { distance: chaseDistance(5.7), height: 2.6 },
      };
    case "sedan":
    case "taxi":
      // (a typical mid-size saloon)
      return {
        name, label: name === "taxi" ? "taxi" : "saloon", mass: 1500, width: 1.84, length: 4.86, bottom: 0.26, top: 1.38, mid: 0, massY: 0.5, massZ: 0,
        wheels: axles(1.48, -1.42, 0.33, 0.925, 0.22),
        springs: SALOON, ...PLAIN, turns: 2.8, pad: 0.88, stop: 39, under: 2.4, spare: 0.09,
        steer: 0.62, torque: 275, rpm: 6800, idle: 800, engineInertia: 0.16, curve: PETROL,
        gears: [3.6, 2.15, 1.45, 1.1, 0.87, 0.7], reverse: -3.4, final: 3.9, shiftUp: 6000, shiftDown: 2000,
        drive: "rear", split: 0, top_speed: 58, brake: 1700, brakeFront: 0.66, handbrake: 2600, tyre: "highway",
        wheelInertia: 1.1, drag: 0.68, rolling: 0.012,
        seat: [0.4, 0.75, -0.2], open: false, chase: { distance: chaseDistance(4.86), height: 2.2 },
      };
    default:
      throw new Error(`${name} can't be driven`);
  }
}

/** each suspension kind the catalog names */
const SPRINGS: Record<string, Springs> = { suv: SUV, suv_irs: SUV_IRS, pickup: CREW_PICKUP, pickup_coil: PICKUP_COIL, saloon: SALOON, sports: SPORTS, air_saloon: AIR_SALOON, air: AIR_TRUCK, van: CREW_PICKUP, heavy: CREW_PICKUP };
/** how high the body's bottom is over the ground, by kind, m; and its centre of mass, as a share of its height (one with no figure of its own) */
const LOW: Record<string, [number, number]> = { suv: [0.36, 0.38], luxury_suv: [0.37, 0.38], pickup: [0.38, 0.38], sedan: [0.24, 0.37], hatchback: [0.22, 0.37], coupe: [0.2, 0.37], van: [0.3, 0.39], taxi: [0.24, 0.37], bus: [0.45, 0.35], truck: [0.5, 0.37] };
/** Jolt's limited-slip ratio for each kind of differential */
const DIFF = { open: 6, lsd: 1.15, locked: 1.03 } as const;

/**
 * A catalog entry's handling (written by the catalog tool: tools/model-cars/handling.mjs, its own or
 * its kind's typical one); for one without any (an old entry, a made-up one), a plain one of its kind.
 */
export function handlingOf(m: CatalogModel): Handling {
  if (m.specs.handling) return m.specs.handling;
  const low = m.category === "sedan" || m.category === "taxi" || m.category === "hatchback" || m.category === "coupe", big = m.category === "pickup" || m.category === "van";
  const f = low ? SALOON.front : SUV.front, r = low ? SALOON.rear : SUV.rear, d = m.specs.drive;
  return {
    front: low ? 0.58 : big ? 0.56 : 0.53, cg: Math.round(m.size.height * (LOW[m.category] ?? [0, 0.38])[1] * 100) / 100, circle: Math.round((m.size.length * 1.25 + 5.6) * 10) / 10,
    turns: low ? 2.8 : 3.3, tyre: "highway", pad: low ? 0.85 : big ? 0.71 : 0.75, stop: low ? 39 : big ? 44 : 42, under: low ? 2.8 : 3.4, spare: 0.09,
    cd: low ? 0.3 : 0.38, area: Math.round(m.size.width * m.size.height * 0.78 * 100) / 100, split: d === "rwd" ? 0 : d === "fwd" ? 1 : 0.4, centre: "lsd", frontDiff: "open", rearDiff: "open",
    springs: { front: [f.hz, f.droop, f.bump, f.unsprung], rear: [r.hz, r.droop, r.bump, r.unsprung], roll: low ? 4 : 5.5, damp: 1, anti: 1 },
    shift: 0.28, stall: 1.8, lag: 0.08, slip: 1, esc: 8, nm: 0.93,
  };
}

/** its kind of suspension (`springs`: what each corner's made of), tuned as this one's is */
function springsOf(kind: string, h: Handling): Springs {
  const base = SPRINGS[kind] ?? SUV, o = h.springs, held = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const tune = (a: AxleData, [hz, droop, bump, unsprung]: readonly number[], front: boolean): AxleData => ({
    ...a, hz: hz!, droop: droop!, bump: bump!, unsprung: unsprung!,
    bumpZeta: held(a.bumpZeta * o.damp, 0.2, 0.4), reboundZeta: held(a.reboundZeta * o.damp, 0.42, 0.85), anti: held(a.anti * o.anti, 0, 0.5), bypass: o.bypass ?? a.bypass,
    // (a long-travel one's bump stops are taller)
    stop: bump! > 0.15 ? Math.max(a.stop, 0.06) : a.stop,
    // (a solid front axle: its springs inboard, its roll centre up at the track bar)
    ...(front && h.solidFront ? { springBase: 0.66, rc: 0.4 } : {}),
  });
  return { front: tune(base.front, o.front, true), rear: tune(base.rear, o.rear, false), roll: o.roll };
}

/** The mean angle the front wheels turn to for a turning circle kerb to kerb (the outside front tyre's edge), for a wheelbase and track, the back ones steering `rear` against them, rad. */
export function lockFor(circle: number, base: number, wide: number, tyre: number, rear = 0): number {
  const r = circle / 2 - tyre / 2;
  let ahead = 0, a = 0.5;
  // (the turn's middle is level with the back axle, or `ahead` of it if that steers too)
  for (let i = 0; i < 8; i++) {
    const to = base - ahead, across = Math.sqrt(Math.max(1, r * r - to * to)) - wide / 2;
    a = Math.atan(to / across);
    ahead = across * Math.tan(rear);
  }
  return Math.min(0.72, Math.max(0.35, a));
}

/**
 * A catalog model's spec: its real vehicle's engine, gearbox, mass and top speed (catalog.json's
 * `specs`: the makers' figures) and how it handles (`specs.handling`: where its weight is, its
 * steering, its tyres and what they hold in a road test, its springs, its differentials), its size
 * and wheels as its model has them, its seat from its steering wheel.
 */
function fromCatalog(m: CatalogModel): RawSpec {
  const r = m.specs, g = r.game ?? {}, size = m.size, cat = m.category, h = handlingOf(m);
  const mass = g.mass ?? Math.round(r.kg + 80);
  const zs = m.wheels.map(w => w[1]), front = Math.max(...zs), radius = m.wheel.radius, width = m.wheel.width;
  // (front left, front right, back left, back right, whichever order the model's file has them in)
  const wheels = m.wheels.map(([x, z]) => W(x, z, radius, width, z > front - 0.3)).sort((a, b) => Number(b.front) - Number(a.front) || b.x - a.x);
  const mean = (f: boolean) => { const w = wheels.filter(x => x.front === f); return w.reduce((a, x) => a + x.z, 0) / w.length; };
  const zf = mean(true), zb = mean(false), wide = track(wheels, true);
  const [bottom] = LOW[cat] ?? [0.32, 0.38];
  const electric = r.engine === "electric", rear = ((h.rear ?? 0) * Math.PI) / 180;
  const at = m.steer.at;
  // (the driver's hip, from the steering wheel: as catalog.ts's model rigs have it, modelCars.ts's seatFor)
  const seat: [number, number, number] = g.seat ?? [at[0], at[1] - 0.31, at[2] - 0.52];
  return {
    name: m.id, label: g.label ?? m.label, mass, width: bodyWidth(m), length: Math.round(size.length * 0.99 * 1000) / 1000,
    bottom, top: Math.round((size.height - 0.1) * 100) / 100, mid: 0, massY: h.cg, massZ: zb + (zf - zb) * h.front,
    wheels,
    springs: springsOf(r.springs, h),
    steer: g.steer ?? Math.round(lockFor(h.circle, zf - zb, wide, width, rear) * 1000) / 1000, rearSteer: rear, turns: h.turns, slack: ((h.slack ?? 0) * Math.PI) / 180,
    torque: Math.round((g.nm ?? r.nm) * h.nm), rpm: r.redline, idle: electric ? 300 : 650,
    engineInertia: electric ? 0.08 : Math.round((0.1 + r.nm / 6000) * 100) / 100, curve: torqueCurve(r.engine, r.kw, r.nm, r.redline),
    // (a model's wheel may be a little smaller or larger than the real one's: geared for the road speeds the real one's gears have)
    gears: r.gears, reverse: -Math.abs(r.reverse), final: h.tyreR ? Math.round(((r.final * radius) / h.tyreR) * 1000) / 1000 : r.final,
    shiftUp: Math.round(r.redline * (electric ? 0.93 : 0.92)), shiftDown: Math.round(r.redline * (electric ? 0.04 : 0.25)),
    shift: h.shift, stall: h.stall, lag: h.lag, launch: h.launch ?? 1,
    drive: h.split <= 0 ? "rear" : h.split >= 1 ? "front" : "all", split: h.split,
    lsd: { front: DIFF[h.frontDiff as keyof typeof DIFF] ?? DIFF.open, rear: DIFF[h.rearDiff as keyof typeof DIFF] ?? DIFF.open, centre: DIFF[h.centre as keyof typeof DIFF] ?? DIFF.lsd },
    slip: h.slip, esc: (h.esc * Math.PI) / 180,
    top_speed: Math.round((r.top / 3.6) * 10) / 10,
    // (brakes able to lock any tyre: how short it stops is its tyres' doing)
    brake: Math.round(mass * radius * 3.4), brakeFront: Math.min(0.74, Math.max(0.55, h.front + 0.12)), handbrake: Math.round(mass * 1.63),
    tyre: h.tyre as TyreKind, pad: h.pad, stop: h.stop, under: h.under, spare: h.spare,
    wheelInertia: Math.round(radius * radius * 13.75 * 10) / 10,
    drag: Math.round(h.cd * h.area * 100) / 100, rolling: TYRES[h.tyre as TyreKind].roll,
    seat, open: false,
    chase: g.chase ?? { distance: chaseDistance(size.length), height: Math.round((0.9 + size.height * 0.92) * 100) / 100 },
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

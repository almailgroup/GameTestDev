import * as THREE from "three";
import { SIGHT } from "../../engine/core/sight";
import type { PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import { CrashCar, HIT, headingRot, reaction, type CarBody, type Reaction } from "./crash";
import { rng } from "../kit/Kit";
import { DRIFT_MOST, Drift, Driver, NEVER_SIGNALS, SIGNALS, drawDriver, hurried, laneLiked, speedLiked, luck } from "./drivers";
import { measuresOf } from "./measures";
import { aboardFor, partyOf, UNMEASURED_SEATS } from "./occupants";
import { aboardBits, DRIVER_BIT } from "./cabins";
import { wearOf } from "./carLook";
import type { Road } from "./roads";
import { Errand, wayTo, type Aim, type Hire } from "./hire";
import { STOP_LINE, cycleFor, cycleLength, lightAt, phasesOf, type Cycle, type Light, type SignalPoint } from "./signals";
import { VEHICLES, carLods, pickVariant, pickVehicle, wheelbase, type CarLods, type VehicleKind } from "./vehicles";
import { addCarInstances, carMaterial, syncCarSky } from "./carMaterial";
import { PART, type LampSpot } from "./carMesh";
import { CarGlow, RoadPools, lampDark, lampLevel, stepLamp, type LampLevels } from "./carGlow";
import { PlateBatch, trafficPlate, type PlateNo } from "./plates";
import { rollAngle, steerFromArc, WHEEL_DETAIL, WheelBatch, type WheelSpot } from "./wheels";
import { shownTurn, spokeBlur, STANDING } from "./tyreSquash";
import { CarShadows } from "./carShadows";
import { GroundShade } from "./groundShade";
import { sendFirst } from "./upload";
import { modelsInPlay, wantModel } from "./carPool";
import { signalSpots } from "./signalSpots";
import { roadBias, roadClass, trafficLevel, type RoadClass } from "../life/rhythm";
import { BLEN, BMAX, BR0, BR1, BTX, BTZ, BX, BZ, FIRM, bendAt, bendCurve, bendLike, bendOver, bendSet, bendStep, STAMP, easeAcc, laneRun, laneSecs, sweep, sweepAt, sweepBend, sweepSlope } from "./glide";

/**
 * The traffic around the player: Kuwait's vehicles driving the road network, on the right.
 *
 * Each has a driver of its own (drivers.ts, which says where the figures are from): bold or careful,
 * wandering a little in the lane, cutting bends, holding a speed only roughly, a moment late to brake
 * and to pull away at a green (now and then on the phone, till someone hoots), sitting close behind or
 * hanging back, taking small gaps or dithering, mostly signalling. What they decide is human; how the
 * vehicle moves for it stays smooth (glide.ts).
 *
 * Vehicles only exist near the `focus` (the player): they appear on roads 160 … 420 m away, more
 * of them on highways and main roads, and are gone beyond 480 m. Each keeps to its lane, follows the
 * road round its bends, keeps its distance from the one ahead, stops for the player standing in its
 * way, and at the end of a road carries on along one that meets it there (or turns round). Scooters
 * weave and slip between the lanes; buses stop at the kerb on main roads now and then.
 *
 * At a junction with lights (`signals`) each approach waits at its stop line for green: the roads
 * that meet there take turns (see signals.ts), and `signalAt` says what any of them shows. At an
 * opening in a divided road's median (`uturns`) some of the inside lane's traffic slows, gives way
 * to what's coming and swings round onto the other carriageway.
 *
 * They're drawn as one instanced mesh for each shape of each kind at each level of detail (the
 * nearest in full: catalog.ts; less and less further off), painted and lit per instance
 * (carMaterial.ts): headlamps after dark or in a dust storm, the brake lamps easing on as the driver
 * brakes or holds it at a stop and off as they pull away, the indicators before a turn; at night a
 * halo round each lit lamp and the light thrown on the road under the nearest (carGlow.ts). Their
 * wheels apart (wheels.ts): rolling at the speed they go, the front ones turned as they steer round
 * a bend; the nearest in full, plain ones further off. With a physics world, the dozen nearest the
 * player are solid, with their real weight (crash.ts): driven along by their velocity, so whatever
 * runs into one exchanges momentum with it. One that's hit has crashed: it's a wreck from then on
 * (loose on its own wheels, sliding to a stop, its driver braking, then the hazard lights on), and
 * the traffic behind brakes and queues for it, and goes round it where there's a free lane. Wrecks
 * are cleared away after a while, or once the player's far off.
 */
export interface TrafficOptions {
  /** the most vehicles at once (90) */
  max?: number;
  /** the same seed and the same calls give the same traffic */
  seed?: number;
  /** if given, the vehicles nearest the focus are solid in it */
  world?: PhysicsWorld;
  /** the ground's height, for roads that don't say their own */
  groundY?: (x: number, z: number) => number;
  /** a vehicle's size, mass and category, for its body (by default its kind's size, the mass worked out by crash.ts) */
  bodyOf?: (kind: VehicleKind) => CarBody;
  /** the junctions with traffic lights: the centre of each (centres within 55 m of each other work as one junction) */
  signals?: SignalPoint[];
  /** the openings in a divided road's median where traffic may turn back: the middle of each */
  uturns?: SignalPoint[];
  /** what each road is to the city's rhythm (see life/rhythm.ts: by its name and kind, if not given) */
  classOf?: (road: Road) => RoadClass;
}

/** the road classes, in the order a piece of road keeps its own */
const CLASSES: RoadClass[] = ["artery", "gulf", "strip", "street"];
/** vehicles still in view are thinned out (the hour wanting fewer) only beyond this, m; out of view, beyond `THIN_NEAR` */
const THIN_FAR = 400, THIN_NEAR = 70;
/** a new vehicle in view appears no nearer than this, m (when the traffic knows the camera) */
const SHOWN = 300;

/** vehicles appear this far from the focus, and are gone beyond `GONE`, m */
const NEAR = 160, FAR = 420, GONE = 480;
/** a hired one (hire.ts) may be this far off, going round by where the roads go, m */
const HIRED = 900;
/** a road's end joins a road passing this near, m */
const JOIN = 14;
/** the ground is kept in squares of this size to find the roads near a point, m */
const CELL = 128;
/** an ordinary gap when stopped (m; each driver has their own: drivers.ts), easy and hardest braking (m/s²) */
const STILL = 2, BRAKE = 3, HARD = 9;
/** the braking that opens the gap to one that's got in close ahead, m/s² */
const EASED = 2.4;
/** out of room, a vehicle stands on its brakes (m/s²) and may use up this much of the margin it keeps (m) before it's stopped dead */
const PANIC = 14, SLACK = 0.25;
/** a knot of cars is undone by taking one away when it's this far off, m, or out of the picture and this far */
const KNOT_FAR = 140, KNOT_NEAR = 25;
/**
 * The player's car going by: how much of the room told of round it (`Obstacle.r`) is only a margin, m; and the most a
 * driver brakes while it's still beside them, and for it cutting in ahead when it's no slower than they are, m/s²
 */
const ROOM = 0.3, LET_IN = 1.4, MADE_WAY = 2.6;
/** headlamps light the road under vehicles this near the focus, m */
const POOL_IN = 130;
/** a vehicle this near the player may cast a shadow that's seen, m */
const CAST = 80;
const PART_HEAD = PART.HEAD;
/** a speed camera as the drivers know it: where it stands, which way the traffic it watches goes (unit), and the limit, km/h (roadside/cameras.ts has them) */
/** A vehicle somebody else's game drives, as it's told of (playground/online/nearby.ts): `wreck`: crashed, and how it's turned. */
export interface CarTold { uid: number; kind: VehicleKind; variant: number; x: number; y: number; z: number; yaw: number; speed: number; slope: number; braking: boolean; ind: number; flash: boolean; aboard: number; wreck: { x: number; y: number; z: number; w: number } | null }
/** Another player at the wheel: theirs is on the road for everybody. */
export interface MateCar { id: number; kind: VehicleKind; variant: number; x: number; y: number; z: number; hx: number; hz: number; slope: number; speed: number; braking: boolean; ind: number }
/** Playing online: who else is about, the session's time (s; null: not in it just now), and what the others are to be told. */
export interface Company {
  readonly me: number;
  readonly now: number | null;
  readonly others: readonly { id: number; x: number; z: number; /** heard from just now (not with their game stood still, behind another tab) */ tells: boolean }[];
  /** a phone: a model that isn't in play has one that is stand in for it */
  readonly light: boolean;
  /** how long after they're told the others' are shown, s: enough that there's nearly always a later place to go to */
  readonly behind: number;
  tell(what: { k: "mine" | "gone"; uid: number } | { k: "give"; uids: number[]; to: number } | { k: "hoot"; x: number; y: number; z: number; yaw: number; flash: boolean }): void;
}
interface Told { t: number; x: number; y: number; z: number; yaw: number; v: number; slope: number; q: CarTold["wreck"] }
/** a car not told of for so long is gone, s; one this far from you is passed on to somebody near it, m */
const UNTOLD = 1.6, PASS_ON = 200;
/** the players' own cars are numbered from here */
const MATES = 0xf0000000;

export interface KnownCamera { readonly x: number; readonly z: number; readonly dirX: number; readonly dirZ: number; readonly limit: number }
/** something on the road drivers brake for: a circle, `x`, `z` its middle, `y` the ground there. With a velocity (m/s) it's the vehicle the player's driving: two of them, its nose and then its tail */
export interface Obstacle { x: number; y: number; z: number; r: number; vx?: number; vz?: number }
/**
 * Somebody on foot who steps out: drivers have had an eye on them, and take this much of their time
 * to react; ease off this hard (m/s²) for one walking up to their way, as far ahead as this (s);
 * going slower than this (m/s) they can stop where they are, faster and out of room they hit them,
 * and then stop, and stay stopped this long (s), their hazard lights on.
 */
const WATCHING = 0.42, COVER = 2.2, FORESEE = 1.3, NUDGE = 2, SHOCK = 5;
/** coming at the road faster than this across it (m/s), somebody's running: braked for in earnest before they're in the way */
const RUNS = 2.5;
/** somebody on foot goes down if a car runs into them at this, m/s, or faster */
const FLOORS = 3;
/** the most solid vehicles, and how near the focus they're made solid and let go, m */
const BODIES = 12, SOLID_IN = 40, SOLID_OUT = 55;
/** the most wrecks at once; one is cleared away (out of view) when there'd be more */
const WRECKS = 6;
/** a wreck goes once it's this far from the focus and out of view, or this much further whatever, m */
const WRECK_FAR = 150, WRECK_GONE = 260;
/** vehicles for each metre of lane, by the kind of road */
const DENSITY: Record<Road["kind"], number> = { highway: 1 / 45, main: 1 / 55, street: 1 / 120, track: 1 / 600 };
/**
 * A junction with lights takes in the road ends this near its centre, and centres this near each
 * other are one junction, m. Drivers see its lights from `SEE` m back along their road.
 */
const ARM = 16, MERGE = 55, SEE = 130;
/** the hardest braking a driver thinks comfortable, to pull up at an amber light, m/s² */
const EASY = 3.4;
/** the longest it stays put for people beside it, s: a crowd round it doesn't hold it for ever */
const KEPT = 12;
/** seconds a vehicle is refused its turn at a junction before it takes it */
const STALE = 40;
/** turning back through a median: how much of the inside lane's traffic does (about one in five of those that can), how far before the opening's middle the turn starts (m), and how fast it's taken (m/s) */
const U_SHARE = 0.22, U_LEAD = 6.5, U_SPEED = 4;
/** drivers think about an opening from this far off, m: far enough to come down to the turn's speed gently from a main road's */
const U_SEE = 240;
/** kept waiting this long at an opening for a gap to turn in, a driver thinks better of it and drives on, s */
const U_WAIT = 22;
/** the most a driver brakes just to come down to a lower speed (a turn ahead, a slower road), and the most sideways pull taken round a turn and round a bend in the road, m/s² */
const EASE = 2.2, SIDE = 2.8, BEND = 3.5;
/** coming down to a turn's or a bend's speed a driver plans on braking half this, m/s², and to be there this far before it, m */
const SLOW = 2.4, EARLY = 3;
/** the fastest a vehicle swings round, however slowly that means taking a tight turn, rad/s */
const SPIN = 0.9;
/** seconds the indicator stays on once a vehicle's in its new lane (before it starts across, each driver has their own: drivers.ts) */
const SIGNAL_ON = 0.5;
/** something new ahead is what takes this much more braking than keeping its distance does, m/s²; and a driver who's just reacted is ready for more of it for this long, s */
const SURPRISE = 0.7, ALERT = 3;
/** drivers keep this much of the lane clear either side, wandering in it (so two side by side are never nearer than twice this), m */
const MARGIN = 0.12;
/** vehicles nearer the eye than this rock on their springs, m */
const LIVELY = 110;
/** how far back from where two roads come together one may have to wait for the other, at most, m */
const MOUTH = 110;
/** a speed camera's slowed for from this far off, if it's no further aside than this, m */
const CAM_SEE = 230, CAM_ASIDE = 26;
/** a hoot's heard by the player from this far, m; and one's enough for everybody for this long, s */
const HOOT_FAR = 140, HOOT_REST = 0.7;
/** how near (m, and seconds at its speed) a driver starts round something standing in its lane, and how far back it pulls up if it can't yet */
const ROUND_IN = 30, ROUND_SECS = 4, ROUND_BACK = 9.5;
/** a driver hooted or flashed at keeps up with the road's speed for this long, s; the hoot reaches this far ahead, m */
const HURRY = 12, HEARD = 40;
/** headlamps flashed from behind are seen from further, m, and from a little to one side; one moving over for them waits this long for its gap, s, and stays over at least this long after */
const SEEN_BEHIND = 60, YIELD_WAIT = 16, YIELD_STAY = 15;
/** a turn's made wider, where the roads have the length for it, till it's taken at this (m/s); its curve starts and ends no further from the junction than this, and one straight on into the next road no further than that, m */
const TURN_GOAL = 4.4, TURN_WIDE = 15, RUN_ON = 45;
/** no turn's worth making slower than this (m/s): another lane to come out in is looked for */
const TIGHT = 1.5;
/** a piece of road shorter than this between two junctions is only a part of them: a turn onto it carries straight on to where it leads, m */
const SCRAP = 6;
/** and shorter than this, with nothing at its near end but the road that runs on into it, there's nowhere to wait on it: the junction at its far end is waited for before it, m */
const SHORT = 15;
/** in how many pieces a turn's curve is laid out */
const LAID = 14;
/** a piece of road shorter than this is only a way across a junction or through a median: a left turn at its end is made from whichever lane, m */
const CUT = 22;
/** a turn that can't be made faster than this, however wide it's taken, isn't one a car would make (if there's any other way to go), m/s */
const CRAMPED = 1.6;
/** a driver on the way into a junction has made up their mind where stopping would take more than this, m/s² */
const SURE = 2.8;
/** who's kept waiting this long at a junction gets its turn before the bigger road's traffic, s */
const FAIR = 5;
/** which road's traffic goes first where two cross */
const RANK: Record<Road["kind"], number> = { track: 0, street: 1, main: 2, highway: 3 };
/** (a roundabout's before any of them, however long the others have waited: it'd fill up and nobody could get off it) */
const RING = 9;

/** a road as traffic sees it: its centre line measured out, and who's on it */
class Path {
  readonly n: number;
  readonly x: Float64Array;
  readonly z: Float64Array;
  /** how far along each point is, m */
  readonly cum: Float64Array;
  /** x and z (from its first point) summed along it up to each point (× metres), and those sums summed again: what a stretch of it averages to, the middle of the stretch counting most */
  readonly sx: Float64Array;
  readonly sz: Float64Array;
  readonly gx: Float64Array;
  readonly gz: Float64Array;
  /** how fast each of its bends is comfortably taken, m/s (Infinity where it runs straight on), or null if it has none */
  readonly bends: Float32Array | null;
  readonly ys: Float64Array | null;
  readonly len: number;
  readonly lanes: number;
  readonly laneW: number;
  readonly twoWay: boolean;
  /** it knows its own height (otherwise the ground's is asked for) */
  readonly own: boolean;
  /** bends are rounded over this distance either side, m */
  readonly round: number;
  readonly cars: Car[] = [];
  /** where its end (1) and its start (0) lead on to, once looked for */
  readonly links: (Link[] | null)[] = [null, null];
  /** turning round at its end and its start */
  readonly back: (Link | null)[] = [null, null];
  /** the traffic light ahead of traffic going against its points (0) and along them (1) */
  readonly stops: (Stop | null)[] = [null, null];
  /** the openings in a median that traffic going against its points (0) and along them (1) is coming to */
  readonly opens: (Approach[] | null)[] = [null, null];
  mark = 0;
  /** the nodes at its start and end (roads that come as a graph), or null */
  readonly nodes: [number, number] | null;
  /** how fast a vehicle may come onto it heading for its start (0) and its end (1), in each lane, to be down to what's ahead in good time (`pace`: worked out when first wanted) */
  readonly paces: (number[] | null)[] = [null, null];
  /** taken away (its group of roads let go) */
  gone = false;

  constructor(readonly road: Road) {
    this.nodes = road.a !== undefined && road.b !== undefined ? [road.a, road.b] : null;
    const xs: number[] = [], zs: number[] = [], ys: number[] = [];
    road.pts.forEach((p, i) => {
      const m = xs.length;
      if (m && Math.hypot(p[0] - xs[m - 1]!, p[1] - zs[m - 1]!) < 0.01) return;
      xs.push(p[0]); zs.push(p[1]); ys.push(road.ys?.[i] ?? road.y ?? 0);
    });
    this.n = xs.length;
    this.x = Float64Array.from(xs);
    this.z = Float64Array.from(zs);
    this.ys = road.ys ? Float64Array.from(ys) : null;
    this.cum = new Float64Array(Math.max(1, this.n));
    const m = Math.max(1, this.n);
    this.sx = new Float64Array(m); this.sz = new Float64Array(m); this.gx = new Float64Array(m); this.gz = new Float64Array(m);
    for (let i = 1; i < this.n; i++) {
      const l = Math.hypot(xs[i]! - xs[i - 1]!, zs[i]! - zs[i - 1]!), x = xs[i - 1]! - xs[0]!, z = zs[i - 1]! - zs[0]!;
      const x1 = xs[i]! - xs[0]!, z1 = zs[i]! - zs[0]!;
      this.cum[i] = this.cum[i - 1]! + l;
      this.sx[i] = this.sx[i - 1]! + (x1 + x) / 2 * l;
      this.sz[i] = this.sz[i - 1]! + (z1 + z) / 2 * l;
      this.gx[i] = this.gx[i - 1]! + this.sx[i - 1]! * l + (x / 2 + (x1 - x) / 6) * l * l;
      this.gz[i] = this.gz[i - 1]! + this.sz[i - 1]! * l + (z / 2 + (z1 - z) / 6) * l * l;
    }
    this.len = this.cum[this.n - 1] ?? 0;
    this.lanes = Math.max(1, Math.round(road.lanes) || 1);
    this.twoWay = !road.oneWay;
    this.laneW = road.width / (this.lanes * (this.twoWay ? 2 : 1));
    this.own = !!road.ys || road.y !== undefined;
    // (the faster the road, the longer the stretch a bend's eased over)
    this.round = Math.min(24, Math.max(6, road.width * 0.9, road.speed * 0.8));
    // its bends: each as sharp as the angle it turns through over the stretch it's rounded along (or
    // over the way to the next, where they come closer together than that), and as fast as that's comfortable
    let bends: Float32Array | null = null;
    for (let i = 1; i < this.n - 1; i++) {
      const ax = xs[i]! - xs[i - 1]!, az = zs[i]! - zs[i - 1]!, bx = xs[i + 1]! - xs[i]!, bz = zs[i + 1]! - zs[i]!;
      const turn = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));
      if (turn < 0.03) continue;
      bends ??= new Float32Array(this.n).fill(Infinity);
      bends[i] = Math.sqrt(BEND * Math.min(this.round, (Math.hypot(ax, az) + Math.hypot(bx, bz)) / 2) / turn);
    }
    this.bends = bends;
  }

  /** how far right of the centre line (seen along the points) a lane's middle is, for traffic going `dir` */
  offset(dir: number, lane: number): number {
    return this.twoWay ? dir * (lane + 0.5) * this.laneW : (lane + 0.5) * this.laneW - this.road.width / 2;
  }
}

/**
 * Where roads' ends meet. One approach's traffic crosses at a time (or two facing each other, both going
 * straight on); whoever's waited longest gets the next turn. Where there are lights the roads take
 * turns anyway, and only a left turn needs the junction to itself.
 */
interface Junction {
  x: number;
  z: number;
  lights: boolean;
  /** how many are crossing now; the road they came off, which way along it, and their heading */
  inside: number;
  from: Path | null;
  dir: number;
  hx: number;
  hz: number;
  /** all of them are going straight on (or, at lights, turning right); some came the other way */
  straight: boolean;
  mixed: boolean;
  /** who's next (and the step they last said so) */
  claim: Car | null;
  claimAt: number;
}

/** A junction with lights: its centres (one, or several close together), its cycle, and the line each phase's roads run along. */
interface Signal {
  pts: SignalPoint[];
  cycle: Cycle;
  axes: { hx: number; hz: number }[];
  /** a driver held at its line longer than this has waited a whole cycle and more: something's wrong, and it goes, s */
  patience: number;
}

/**
 * The stop line ahead on a road: `s` metres along it (past its end, if the line is on the road
 * after: then `via` is that road, and the line only counts for traffic going on that way).
 */
interface Stop { signal: Signal; phase: number; s: number; via: Path | null }

/**
 * An opening in a road's median, `s` metres along it: the way round it for traffic going against
 * the points (0) and along them (1), and who's swinging through it now (one at a time).
 */
interface Opening { path: Path; s: number; links: (Link | null)[]; user: Car | null }

/**
 * An opening as traffic on a road comes to it: `s` metres along that road (past its end if the
 * opening's on a road further on: then `via` is the next road on the way to it).
 */
interface Approach { u: Opening; s: number; via: Path | null }

/** a way on from a road's end: onto `path`, going `dir`, arriving `entry` metres along it */
interface Link {
  path: Path;
  dir: number;
  entry: number;
  /** the junction it crosses, the end of the road it leaves, and how far round that the junction reaches */
  junction: Junction | null;
  ex: number;
  ez: number;
  reach: number;
  /** which way it turns: 1 right, −1 left */
  side: number;
  /** the turn starts this far before the end of the road it leaves, and comes out this far along the new one */
  lead: number;
  adv: number;
  /** 1 straight on … 0 a square turn … −1 back the way it came */
  straight: number;
  /** where a road parts into two that both go more or less straight on: 0 the one it goes on as, 1 the one that leaves it to the right, −1 to the left (taken from the lane on that side, or those going the other way would be cut across) */
  fork: number;
  /** how likely it's taken, and how fast, m/s */
  w: number;
  vt: number;
  /** it swings round onto the same road's other side, across all the lanes on the way to its own */
  round?: boolean;
  /** the scrap of road between two junctions it goes over on the way */
  over?: Path;
  /** the lane each lane of the road it leaves leads into, going more or less straight on (null: the same one) */
  onto: number[] | null;
  /** the turns into it worked out so far: one for each lane it's made from and to */
  fits: Fit[];
}

/**
 * A turn into a link, from one lane to another: how far before the end of its road it starts, where
 * along the new one it comes out, how long it is, how fast it's comfortably taken (m/s), its curve's
 * shape (glide.ts), where it ends, and the indicator for it (0: it's as good as straight on).
 * How much further back than its start it's waited for (`mouth`), and points every couple of metres along it from there to
 * a little beyond its end (x, z, x, z …); and which others it's been found to cross, or not. The road,
 * way and lane it comes out into are kept too (`onto`, `dir`, `to`): two that come out into the same lane are in one queue.
 */
interface Fit { key: number; lead: number; entry: number; tl: number; tv: number; r0: number; r1: number; bx: number; bz: number; ind: number; cut: number; hold: number; way: Float64Array; onto: Path; dir: number; to: number; readonly known: { with: Fit; is: boolean }[] }

/**
 * A vehicle as `near` reports it: `id` is its own for as long as it's about (then another's), `uid`
 * its own for good; `speed` in m/s. Also how it's drawn: its variant, its climb (rise per metre
 * forward), its front wheels' turn (+ left) and how far round its wheels have rolled, its headlamps
 * (0 … 1, on their ramp), whether the driver's braking, its indicator (+1 left, −1 right, 0 off),
 * and whether it's being held to a stop (`hold`).
 */
export interface Seen {
  id: number; uid: number; x: number; y: number; z: number; yaw: number; speed: number; kind: VehicleKind;
  variant: number; slope: number; steer: number; spin: number; head: number; braking: boolean; ind: number; held: boolean;
  /** how its body leans on its springs (rise per metre: its left side's, its nose's), and its headlamps being flashed at somebody (0 … 1) */
  roll: number; dip: number; flash: number;
  /** crashed (a wreck): seconds since, and how it's turned (it may be spun or tipped any way); `ind` 2 is its hazard lights */
  wrecked: boolean; crashT: number; q: { x: number; y: number; z: number; w: number };
  /** a wreck's driver getting out to look (it's stopped, on its wheels, and they've a mind to) */
  leave: boolean;
  /** how many are in it, its driver counted (occupants.ts); how it's speeding up or slowing, m/s²; and seconds since its driver last sounded the horn */
  aboard: number; acc: number; hooted: number;
  /** another player's (playing online) */
  mate: boolean;
}

/** A crash in the traffic: which vehicle, where, and how hard it was hit (m/s of change in its velocity). */
export interface CrashEvent { uid: number; x: number; y: number; z: number; knock: number; kind: VehicleKind }

interface Piece { path: Path; s0: number; s1: number; w: number; cls: number }
interface Cell { pieces: Piece[]; w: number; wk: Float64Array; bw: number }
/** roads put in together and taken away together (`addRoads`): their paths, where their pieces are filed, the lights and junctions they brought */
interface Group { paths: Path[]; filed: { key: number; piece: Piece }[]; signals: Signal[]; nodes: number[] }
interface Fleet { mesh: THREE.InstancedMesh; /** its model's id */ model: string; n: number; wheels: WheelSpot[]; base: number; lamp: THREE.InstancedBufferAttribute; paint: THREE.InstancedBufferAttribute; car: THREE.InstancedBufferAttribute }
/** which of a vehicle's seats are taken (the same ones as close by: Riders.ts) */
function seatsTaken(uid: number, kind: VehicleKind, aboard: number): number {
  const seats = aboard > 1 ? measuresOf(kind.name)?.cabin.cabin.seats : null;
  return DRIVER_BIT | (seats?.length ? aboardBits(partyOf(uid, kind.category, seats, aboard, "male").riders.map(r => seats[r.seat]!)) : aboard > 1 ? 2 : 0);
}
/** a kind's look: its shapes at each level of detail, and the fleets drawing them (made when first wanted); its lamp spots, with a turn signal at every corner */
interface Look { lods: CarLods; lamps: LampSpot[]; fleets: (Fleet | null)[]; wheels: WheelSpot[]; base: number; front: number; rear: number; spread: number }
interface Solid { body: CrashCar | null; car: Car | null }
interface Spawn { path: Path; s: number; dir: number; kind: VehicleKind; variant: number; seen: boolean; /** one that's been driven elsewhere till now, taken on as it is */ was?: Car }

class Car {
  alive = false;
  /** where it is in `cars` */
  slot = 0;
  /** its own number for good (a new one each time the slot's used again) */
  uid = 0;
  /** playing online: whose game drives it (0: this one), what's been told of it, when it last was and when it last changed hands (the session's time) */
  owner = 0;
  told_: Told[] = [];
  heard = 0;
  since = 0;
  /** (a puppet) crashed; a player's own car; nobody's any more, for so long, s; when its road's next looked for */
  tip = false; mate = false; lost = 0; seek = 0;
  /** its number plate (plates.ts) */
  plate: PlateNo = { code: 1, serial: 1, public: false };
  kind: VehicleKind = VEHICLES[0]!;
  variant = 0;
  /** drawn by the traffic (false: something else draws it in its place, as a rig: `show`) */
  shown = true;
  /** being held to a stop where it is, and kept there (`hold`) */
  held = false;
  /** the matrix it's drawn with this frame (its fleet's, or the traffic's own spare one when it isn't shown), at `draw` */
  mat: ArrayLike<number> | null = null;
  fleet: Fleet | null = null;
  look: Look | null = null;
  /** the level of detail it's drawn at (0 full … 3 plainest), its distance from the eye (squared), and whether it's drawn by the traffic this frame (shown, and in view) */
  lod = 2;
  e2 = 0;
  seen = false;
  /** its lamps: headlamps and brake lamps on their ramps (carGlow.ts `stepLamp`), braking now, the indicator (+1 left, −1 right) */
  head = 0;
  brakeT = 0;
  braking = false;
  ind = 0;
  path: Path | null = null;
  /** 1 along the road's points, −1 against them */
  dir = 1;
  lane = 0;
  /** metres along the road, the piece of it that's on, and metres right of its centre line */
  s = 0;
  seg = 0;
  lat = 0;
  /** the strip of road it takes up, from and to (metres right of the centre line): its lane too, while it's moving over to it */
  lo = 0;
  hi = 0;
  /** where the middle of its tail is, metres right of the centre line */
  tail = 0;
  /** who's at the wheel (drivers.ts); and how they stray from what they mean to do: across the lane, in their speed, in how they judge a gap */
  readonly who = new Driver();
  readonly drift = new Drift();
  readonly pace = new Drift();
  readonly judge = new Drift();
  /** what they mean to be right of their lane's middle (their side of it, a bend cut, room given to someone alongside), coming to mean it (`aim`), eased towards, and that a metre; how much they wander now, the same way; and the two together, m, and how that's changing for each metre forward */
  aim = 0;
  at = 0;
  atLean = 0;
  swayAim = 0;
  sway0 = 0;
  swayLean = 0;
  way = 0;
  wayLean = 0;
  /** how the road bends where it is, as it feels it (1/m, + right), and somebody alongside it'd sooner give room to (m to its right), or something it can steer clear of in its lane */
  bend = 0;
  shy = 0;
  dodge = 0;
  /** seconds behind the one ahead it keeps now; how it's come to close up on a dawdler, s; who that was */
  gapT = 1.3;
  press = 0;
  ahead = 0;
  /** seconds a surprise ahead has been there and they've not reacted yet; how long they're ready for more once they have; and the braking they were at before it, m/s² */
  notice = 0;
  alert = 0;
  calm = 0;
  /** stood with something to wait for; seconds till they pull away now that it's gone, and how much of that is the phone; seconds stood */
  set = false;
  go = 0;
  doze = 0;
  stood = 0;
  /** the light ahead: 0 not looked at yet, 1 seen green, 2 seen changing; and how long since it did, s */
  lit = 0;
  seeing = 0;
  /** seconds till they next think about where they'd sooner be, of looking at a phone, of hazard lights on; the lane they'd like (−1: this one); seconds before they'd try a lane change again; and whether they'll think better of the one they're in */
  think = 0;
  busy = 0;
  hazard = 0;
  fancy = -1;
  cool = 0;
  waver = false;
  /** metres to the next speed camera (Infinity: none that they know of), and its limit, m/s */
  camera = Infinity;
  camLimit = 30;
  /** seconds annoyed at the one ahead, when they last hooted, when they may flash again, and seconds left of a flash */
  ire = 0;
  hooted = 0;
  flashNext = 0;
  flash = 0;
  /** seconds they've had somebody on foot in their way (or walking into it), whether they've let them know, and when they last hit them */
  saw = 0;
  told = false;
  struck = -9;
  /** pulled up at the side for a moment, its hazard lights on (a shop, a fare) */
  errand = false;
  /** hired: where it's to go (hire.ts) */
  job: Errand<Path> | null = null;
  /** how its body leans out of a turn and dips as it brakes (rise per metre across, + its left side up, and along, + its nose up), and how fast that's changing */
  roll = 0; rollV = 0; dip = 0; dipV = 0;
  /** speed, m/s, and how the driver is: keenness (× the road's speed), pull-away (m/s²) */
  v = 0;
  keen = 1;
  accel = 2;
  /** the vehicle's own usual pull, m/s² (`accel`: as this driver uses it) */
  pulls = 2;
  /** how hard it's speeding up (+) or braking now, m/s²: eased, never stepped (glide.ts); and whether that's braking in earnest (more than any ordinary stop) */
  acc = 0;
  firm = false;
  /**
   * Across its lane: metres to the driver's right of the lane's middle, and where that's heading (0:
   * the middle; a bus at its stop: in by the kerb); the S it's moving there along, how much of it is
   * done (1: it's there), how many metres of road it takes, and the most of it done in a second;
   * and how it's moving across now (metres sideways for each metre forward: what turns its nose;
   * and how much of the S for each metre forward).
   */
  off = 0;
  offTo = 0;
  readonly sw = new Float64Array(6);
  su = 1;
  run = 1;
  quick = 1;
  lean = 0;
  per = 1;
  /** how fast its driver takes a bend or a turn, × what's comfortable (drivers.ts `corner`, as a speed) */
  bendK = 1;
  /** how many are in it, the driver counted (occupants.ts) */
  aboard = 1;
  /** how long since it was washed (carLook.ts), which seats are taken (cabins.ts), and a number 0 … 1 of its own: for how it's drawn */
  wear = 0; bits = DRIVER_BIT; own = 0;
  /**
   * Changing lane: 0 not; 1 indicating, and looking for its gap; 2 moving over; 3 there, the
   * indicator on a moment more. Seconds of that; the lane it's going for (1) or came from (2);
   * which indicator; and why: 0 to get by something slow, 1 round something standing, 2 for its
   * turn, 3 hooted at.
   */
  sig = 0;
  sigT = 0;
  sigLane = 0;
  sigInd = 0;
  sigWhy = 0;
  /** the lane the turn it's chosen is made from (−1: any) */
  need = -1;
  /** seconds it's stood part-way across with no room to go on */
  jam = 0;
  /** seconds left of keeping up with the road's speed (hooted or flashed at from behind) */
  hurry = 0;
  /** nothing was in its way at its last step */
  clear = true;
  /** where it's drawn: position, heading (a unit vector), climb (rise per metre forward) */
  x = 0; y = 0; z = 0;
  hx = 0; hz = 1;
  slope = 0;
  /** metres over the ground for each metre along its road, where it is (a bend's inside lane is shorter than its middle) */
  gear = 1;
  /** its wheels: how far round they've rolled, how far the front ones are turned (+ left), and where it was drawn last (to see how it turned) */
  spin = 0;
  steer = 0;
  /** how blurred its spokes are (tyreSquash.ts) */
  blur = 0;
  px = 0; pz = 0; phx = 0; phz = 1;
  fresh = true;
  /** where its matrix is in its fleet's (this frame), and how far it is from the focus (squared) */
  draw = 0;
  d2 = 0;
  /** what it'll do at the end of the road: 0 undecided, 1 take `link`, 2 drive off and vanish */
  plan = 0;
  link: Link | null = null;
  /** how far before the end of its road it starts into that link (further, in an inside lane turning right) */
  lead = 0;
  /** the turn it's to make at the end of its road; the one it has its turn at the junction for, and the road and way it came to it by; whether it's in the junction yet; and metres to where its turn starts */
  fit: Fit | null = null;
  jf: Fit | null = null;
  jp: Path | null = null;
  jd = 1;
  within = false;
  left = 0;
  /** where the turn it's chosen comes out along the next road */
  tn = 0;
  /** the junction it has its turn at, and when it first asked for one at the junction ahead and was refused (the clock then; 0: it hasn't) */
  jn: Junction | null = null;
  asked = 0;
  /** the opening it means to turn back through (`want` till it's on that opening's own road, then `u`), the one it's swinging through now, and the last one it thought about */
  want: Opening | null = null;
  /** metres still to go to the opening it wants, while that's on a road further on */
  gap = 0;
  u: Opening | null = null;
  through: Opening | null = null;
  offered: Opening | null = null;
  /** one waiting to come over in front of it, that it's letting in, and for how much longer, s */
  lets: Car | null = null;
  /** how long it's been waiting for somebody walking round it to be clear of it, s */
  kept = 0;
  letT = 0;
  /** the lights it's going through whatever they show (too close to pull up when they changed), and seconds held at a line */
  ran: Signal | null = null;
  late = 0;
  /**
   * Turning from one road to another: along a curve (six points: x, z each; glide.ts), `tu` of the way,
   * `turnL` metres long, `tg` of them gone, to be taken no faster than `turnV` (m/s: the link's own
   * speed, or less where the curve's sharper). `tl` and `tv` are the same for the turn it's chosen
   * next (which it may have while it's still in this one, where the next piece of road is short).
   */
  turning = false;
  readonly curve = new Float64Array(12);
  /** the same laid out as points, for a look at where it'll be (`layOut`), and the length of the curve that's of */
  readonly laid = new Float64Array((LAID + 1) * 4);
  laidFor = -0.5;
  /** what it found the last time it looked along its curve: the braking it asks for, how far it may go, and whether it's held up */
  curveB = 0;
  curveRoom = Infinity;
  curveHeld = false;
  tu = 0;
  tl = 1;
  tg = 0;
  tv = Infinity;
  entry = 0;
  turnV = Infinity;
  turnL = 1;
  /**
   * Where it'll go at the end of the next piece of road, chosen already because that piece is short
   * (null: not yet), and how fast it may come onto that piece to be slow enough for the turn there, m/s
   */
  next: Link | null = null;
  cap = Infinity;
  /** whether traffic was passing through the junction ahead when it last looked */
  cross = false;
  /** still in one turn, it may have to wait before the next, a short way on */
  balk = false;
  /** the indicator its turn has on (0: it's going straight on) */
  turnInd = 0;
  y0 = 0; y1 = 0;
  /** seconds it's been held up by a vehicle across its way, how long before it pushes through, and seconds of pushing left */
  wait = 0;
  patience = 4;
  push = 0;
  /** who goes first where ways cross: the bigger road's traffic, and through traffic before turning traffic */
  pri = 0;
  /** seconds stuck behind something slow */
  stuck = 0;
  /** a scooter's weave (where in it, and how fast), and whether it's slipping past a queue */
  phase = 0;
  sway = 0.7;
  filter = false;
  /** a bus: metres to its next stop, 0 driving / 1 pulling in / 2 stopped, seconds left there */
  kerb = false;
  stopIn = 0;
  halt = 0;
  dwell = 0;
  /** which solid body it has (−1: none) */
  solid = -1;
  /**
   * Crashed: its wreck (a loose body on its own wheels), seconds since the crash, what its driver
   * does after (crash.ts `reaction`), how hard it was hit (m/s), and how it's turned now
   */
  wreck: CrashCar | null = null;
  crashT = 0;
  react: Reaction | null = null;
  knock = 0;
  qx = 0; qy = 0; qz = 0; qw = 1;
}

// what the path lookups hand back (kept here so a frame makes nothing new)
let PX = 0, PY = 0, PZ = 0;
let OX = 0, OY = 0, OZ = 0, OTX = 0, OTZ = 1, OSL = 0;
/**
 * how the path's centre line bends where `pose` last looked, 1/m (+: to the right, seen along its
 * points); and how many metres over the ground a vehicle there goes for each metre along the path
 * (less on the inside of a bend, more on the outside)
 */
let OCV = 0, OGO = 1;
/** a curve worked out only to see how long and how sharp it'll be */
const AHEAD = new Float64Array(12);
/** how far over the lines of two roads' edges a turn may take a car's side, m: about what the rounding of their corner leaves (half as much again where it would be crept round) */
const KERB_CUT = 0.75;
/**
 * How far a turn's curve takes the inner side of a car over the corner between two roads, m (less
 * than 0: it stays clear). The curve leaves a road `w0` from its middle to its edge, heading (hx0,
 * hz0), `at0` right of that middle; and joins the other likewise.
 */
function overKerb(b: Float64Array, hx0: number, hz0: number, w0: number, at0: number, hx1: number, hz1: number, w1: number, at1: number): number {
  const s = hx0 * hz1 - hz0 * hx1 > 0 ? 1 : -1, e0 = w0 - s * at0, e1 = w1 - s * at1, x0 = b[0]!, z0 = b[1]!, x1 = b[10]!, z1 = b[11]!;
  let most = -9;
  for (let i = 1; i < 12; i++) {
    bendAt(b, i / 12);
    const o0 = s * (hx0 * (BZ - z0) - hz0 * (BX - x0)) - e0, o1 = s * (hx1 * (BZ - z1) - hz1 * (BX - x1)) - e1, o = o0 < o1 ? o0 : o1;
    if (o > most) most = o;
  }
  return most + 0.9;
}
/** the bend, as a vehicle going `dir` along the path feels it, of the lane `lat` right of the centre line where `pose` last looked */
const bendOf = (lat: number, dir: number): number => { const k = 1 - OCV * lat; return dir * OCV / (k > 0.3 ? k : 0.3); };
const POS = { x: 0, y: 0, z: 0 }, ROT = { x: 0, y: 0, z: 0, w: 1 }, VEL = { x: 0, y: 0, z: 0 };

const cellKey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);
const _pv = new THREE.Matrix4(), _pt = new THREE.Vector3(), _ball = new THREE.Sphere();
/** a road's class by its name and kind alone (no strips: those are known from what lines them) */
const defaultClass = (road: Road): RoadClass => roadClass(road);

/**
 * A body on its springs, `dt` seconds on (0.05 at most): leaning out of the turn it's in (`side`, m/s²
 * towards its left) by half a degree for each m/s², its nose down as it brakes and up as it pulls
 * away by a little less; settled in about half a second.
 */
function rock(c: Car, side: number, dt: number): void {
  const a = (side > 6 ? 6 : side < -6 ? -6 : side) * 0.0085, b = (c.acc > 6 ? 6 : c.acc < -9 ? -9 : c.acc) * 0.0062;
  // (a spring of 1.3 a second, half damped: worked forwards from where it's going, so it can't run away)
  const w2 = 66, d = 8.5, k = 1 / (1 + d * dt + w2 * dt * dt);
  c.rollV = (c.rollV + w2 * (a - c.roll) * dt) * k; c.roll += c.rollV * dt;
  c.dipV = (c.dipV + w2 * (b - c.dip) * dt) * k; c.dip += c.dipV * dt;
}
/** headlamps flashed at somebody: twice, quickly, over what's left of `t` seconds (0 … 1) */
const FLASHED = 0.34, ONE = 0.13;
const flashing = (t: number): number => (t > FLASHED - ONE ? Math.max(0, Math.min(1, (FLASHED - t) * 30, (t - FLASHED + ONE) * 30)) : t > ONE ? 0 : t > 0 ? Math.min(1, t * 30, (ONE - t) * 30) : 0);

function seen(c: Car): Seen {
  return { mate: false, id: 0, uid: 0, x: 0, y: 0, z: 0, yaw: 0, speed: 0, kind: c.kind, variant: 0, slope: 0, steer: 0, spin: 0, head: 0, braking: false, ind: 0, held: false, roll: 0, dip: 0, flash: 0, wrecked: false, crashT: 0, q: { x: 0, y: 0, z: 0, w: 1 }, leave: false, aboard: 1, acc: 0, hooted: 99 };
}

function fillSeen(o: Seen, c: Car, i: number, clock: number): Seen {
  o.aboard = c.aboard; o.acc = c.acc; o.hooted = clock - c.hooted;
  o.id = i; o.uid = c.uid; o.x = c.x; o.y = c.y; o.z = c.z; o.yaw = Math.atan2(c.hx, c.hz); o.speed = c.v; o.kind = c.kind;
  o.variant = c.variant; o.slope = c.slope; o.steer = c.steer; o.spin = c.spin; o.head = c.head; o.braking = c.braking; o.ind = c.ind; o.held = c.held;
  o.roll = c.roll; o.dip = c.dip; o.flash = flashing(c.flash);
  o.wrecked = c.wreck !== null || c.tip; o.crashT = c.crashT; o.mate = c.mate;
  const out = c.react?.outAt ?? null;
  o.leave = c.wreck !== null && out !== null && c.crashT > out && c.wreck.still && 1 - 2 * (c.qx * c.qx + c.qz * c.qz) > 0.9;
  if (c.wreck || c.tip) { o.q.x = c.qx; o.q.y = c.qy; o.q.z = c.qz; o.q.w = c.qw; } else headingRot(c.hx, c.hz, c.slope, o.q);
  return o;
}

/** The point `s` metres along a path (straight on past either end), into PX, PY, PZ; returns the piece it's on. */
function along(p: Path, s: number, hint: number): number {
  const c = p.cum, last = p.n - 2;
  let i = hint < 0 ? 0 : hint > last ? last : hint;
  while (i < last && s > c[i + 1]!) i++;
  while (i > 0 && s < c[i]!) i--;
  const t = (s - c[i]!) / (c[i + 1]! - c[i]!);
  PX = p.x[i]! + (p.x[i + 1]! - p.x[i]!) * t;
  PZ = p.z[i]! + (p.z[i + 1]! - p.z[i]!) * t;
  if (p.ys) { const u = t < 0 ? 0 : t > 1 ? 1 : t; PY = p.ys[i]! + (p.ys[i + 1]! - p.ys[i]!) * u; } else PY = p.road.y ?? 0;
  return i;
}

/**
 * A vehicle's numbers that are whole to begin with and fractions later (some not till the first lane
 * change, the first crash, the first night). The engine stores the two differently, and each time
 * one changed over it would throw away its fast code for every vehicle: so each is made a fraction
 * and put back once, before anything's run.
 */
const FRACTIONS = [
  "head", "brakeT", "s", "lat", "lo", "hi", "v", "keen", "accel", "acc", "off", "offTo", "su", "run", "quick", "lean", "per",
  "sigT", "jam", "hurry", "x", "y", "z", "hx", "hz", "slope", "gear", "spin", "steer", "blur", "px", "pz", "phx", "phz",
  "lead", "asked", "gap", "late", "tu", "tl", "tg", "entry", "turnL", "wait", "patience", "push", "stuck", "phase", "stopIn",
  "dwell", "crashT", "knock", "left", "tn", "tv", "cap", "turnV", "qx", "qy", "qz", "qw",
  "aim", "at", "atLean", "swayAim", "sway0", "swayLean", "way", "wayLean", "bend", "shy", "dodge", "gapT", "press", "notice", "alert", "calm", "go", "doze", "stood", "seeing", "kept", "letT", "curveB", "curveRoom",
  "think", "busy", "hazard", "cool", "camera", "camLimit", "ire", "hooted", "flashNext", "flash", "saw", "struck", "roll", "rollV", "dip", "dipV",
] as const;
function fractions(c: Car): Car {
  for (const k of FRACTIONS) { const was = c[k]; c[k] = 0.5; c[k] = was; }
  return c;
}
/**
 * (Links the same: one of each shape, kept, with a fraction for every number that can be one. A
 * world drawn on whole metres makes its first links with whole numbers, and the first with a
 * fraction would change over every link made till then.)
 */
const LINK_SHAPES: readonly Link[] = [
  { path: null!, dir: 1, entry: 0.5, junction: null, ex: 0.5, ez: 0.5, reach: 0.5, side: 1, lead: 0.5, adv: 0.5, straight: 0.5, fork: 0, w: 0.5, vt: 0.5, onto: null, fits: [] },
  { path: null!, dir: 1, entry: 0.5, junction: null, ex: 0.5, ez: 0.5, reach: 0.5, side: 1, lead: 0.5, adv: 0.5, straight: 0.5, fork: 0, w: 0.5, vt: 0.5, round: true, onto: null, fits: [] },
];

/**
 * Where something `s` metres along a path and `lat` right of its centre line is (OX, OY, OZ), which
 * way the path runs there (OTX, OTZ) and how it climbs (OSL), with the corners rounded off.
 */
function pose(p: Path, s: number, lat: number, hint: number): number {
  const a = p.round, x0 = p.x[0]!, z0 = p.z[0]!;
  // the road from `a` behind to `a` ahead, averaged, the middle counting most: where it is, and (by
  // the same average) which way it's going. So a bend is taken as a curve that tightens and eases
  // again, the nose always pointing exactly the way it moves.
  const i = along(p, s - a, hint);
  const ax = PX - x0, ay = PY, az = PZ - z0, da = s - a - p.cum[i]!, xi = p.x[i]! - x0, zi = p.z[i]! - z0;
  const m = along(p, s, i);
  const mx = PX - x0, my = PY, mz = PZ - z0, dm = s - p.cum[m]!, xm = p.x[m]! - x0, zm = p.z[m]! - z0;
  const j = along(p, s + a, m);
  if (i === j) {
    // (no corner within reach: the road as it lies)
    const sl = p.cum[i + 1]! - p.cum[i]!, tx = (p.x[i + 1]! - p.x[i]!) / sl, tz = (p.z[i + 1]! - p.z[i]!) / sl;
    OCV = 0; OGO = 1;
    OX = x0 + mx - tz * lat; OZ = z0 + mz + tx * lat;
    OY = (ay + 2 * my + PY) / 4;
    OTX = tx; OTZ = tz;
    OSL = (PY - ay) / (2 * a);
    return i;
  }
  const bx = PX - x0, bz = PZ - z0, db = s + a - p.cum[j]!, xj = p.x[j]! - x0, zj = p.z[j]! - z0;
  let tx = p.sx[j]! + (xj + bx) / 2 * db - 2 * (p.sx[m]! + (xm + mx) / 2 * dm) + p.sx[i]! + (xi + ax) / 2 * da;
  let tz = p.sz[j]! + (zj + bz) / 2 * db - 2 * (p.sz[m]! + (zm + mz) / 2 * dm) + p.sz[i]! + (zi + az) / 2 * da;
  const l = Math.sqrt(tx * tx + tz * tz);
  if (l > 1e-6) {
    tx /= l; tz /= l;
    OCV = (tx * (bz - 2 * mz + az) - tz * (bx - 2 * mx + ax)) * a * a / (l * l);
    OGO = l / (a * a) * (1 - OCV * lat);
    if (!(OGO > 0.4)) OGO = 0.4;
  } else { const sl = p.cum[j + 1]! - p.cum[j]!; tx = (p.x[j + 1]! - p.x[j]!) / sl; tz = (p.z[j + 1]! - p.z[j]!) / sl; OCV = 0; OGO = 1; }
  const gx = p.gx[j]! + p.sx[j]! * db + (xj / 3 + bx / 6) * db * db - 2 * (p.gx[m]! + p.sx[m]! * dm + (xm / 3 + mx / 6) * dm * dm) + p.gx[i]! + p.sx[i]! * da + (xi / 3 + ax / 6) * da * da;
  const gz = p.gz[j]! + p.sz[j]! * db + (zj / 3 + bz / 6) * db * db - 2 * (p.gz[m]! + p.sz[m]! * dm + (zm / 3 + mz / 6) * dm * dm) + p.gz[i]! + p.sz[i]! * da + (zi / 3 + az / 6) * da * da;
  OX = x0 + gx / (a * a) - tz * lat;
  OZ = z0 + gz / (a * a) + tx * lat;
  OY = (ay + 2 * my + PY) / 4;
  OTX = tx; OTZ = tz;
  OSL = (PY - ay) / (2 * a);
  return i;
}

/** The rotation part of a column-major 4×4 matrix at `o`, from a quaternion. */
function rotMatrix(m: Float32Array, o: number, x: number, y: number, z: number, w: number): void {
  m[o] = 1 - 2 * (y * y + z * z); m[o + 1] = 2 * (x * y + w * z); m[o + 2] = 2 * (x * z - w * y); m[o + 3] = 0;
  m[o + 4] = 2 * (x * y - w * z); m[o + 5] = 1 - 2 * (x * x + z * z); m[o + 6] = 2 * (y * z + w * x); m[o + 7] = 0;
  m[o + 8] = 2 * (x * z + w * y); m[o + 9] = 2 * (y * z - w * x); m[o + 10] = 1 - 2 * (x * x + y * y); m[o + 11] = 0;
}

/**
 * How hard a driver doing `v` brakes for something `gap` metres ahead doing `vl` (0 or less, m/s²):
 * the Intelligent Driver Model, with their own time gap and braking.
 * Closer behind it than they like (it's pulled in ahead, say), they drop back gently: no harder than
 * `EASED`, unless it takes more to be down to its speed before they reach it.
 */
function follow(v: number, gap: number, vl: number, c: Car, still = STILL): number {
  const want = still + Math.max(0, v * c.gapT + v * (v - vl) / (2 * Math.sqrt(c.accel * c.who.brake)));
  const g = gap > 0.05 ? gap : 0.05, like = c.accel * want * want / (g * g);
  if (like <= EASED) return -like;
  // (its foot takes a moment to come down on the brake: that much of the way is gone, less if it's braking already)
  const dv = v > vl ? v - vl : 0, left = gap - 0.6 * still - 0.35 * dv * (c.acc < -3 ? 0 : c.acc < 0 ? 1 + c.acc / 3 : 1), need = 1.2 * dv * dv / (2 * (left > 0.4 ? left : 0.4)) + (dv > 0.1 && left < 6 ? c.accel * (left > 0 ? 1 - left / 6 : 1) : 0);
  // (what stands still, or nearly, is come up to as firmly as an ordinary stop)
  // (and closer than they'd stand behind it, still closing, firmer the closer)
  const near = 0.5 * still, most = EASED + (v > 0 ? dv / v : 0) * 2 + (dv > 0 && gap < near ? (near - gap) / near * 5 : 0);
  return -(like < need || like < most ? like : need > most ? need : most);
}

/**
 * How hard they brake for the one ahead, when it's asked `b` of them (`follow`): something new (it's
 * braked, or somebody's got in) takes them their time to react to, the less the more sudden it is;
 * till then they carry on as they were. Once they have, they're ready for more.
 */
function felt(c: Car, b: number, dt: number): number {
  if (c.alert > 0) { c.alert = b < -c.accel - SURPRISE ? ALERT : c.alert - dt; return (c.calm = b); }
  if (b > -c.accel - SURPRISE || c.v < 1.5) { if (c.notice > 0) c.notice -= dt; return (c.calm = b); }
  c.notice += b < -3.5 ? dt * (1 + (-3.5 - b) * 0.6) : dt;
  // (sitting close behind somebody they're watching for it)
  const slow = c.press > 1 ? 0.65 : c.busy > 0 ? 1.35 : 1;
  if (c.notice >= c.who.react * slow) { c.alert = ALERT; c.notice = 0; return b; }
  return c.calm > b ? c.calm : b;
}

/** The braking that pulls it up at a line `far` ahead: as behind something standing there, and no harder than that takes (a line isn't run into). */
function pullUp(c: Car, far: number): number {
  const b = follow(c.v, far, 0, c, 0.5), need = 1.15 * c.v * c.v / (2 * (far > 0.3 ? far : 0.3)) + 0.3 * c.accel, most = need > EASED + 1 ? need : EASED + 1;
  // (all but stood: it stops, rather than crawl the last hand's breadth)
  if (c.v > 0 && c.v < 0.25 && c.acc <= 0 && b > -c.accel - 0.4) return -c.accel - 0.4;
  return b > -most ? b : -most;
}

/** Work out the strip of road a vehicle takes up, its lane's middle being at `mid`. */
function span(c: Car, mid: number): void {
  const h = c.kind.width / 2;
  if (h < 0.5) { c.lo = c.lat - h; c.hi = c.lat + h; }
  else { c.lo = Math.min(c.lat, mid) - h; c.hi = Math.max(c.lat, mid) + h; }
  // (slanting across, its tail's still over where it came from: for whoever's behind it, not for itself)
  c.tail = c.su < 1 ? c.lat - (c.path!.twoWay ? c.dir : 1) * c.lean * c.kind.length / 2 : c.lat;
}

/**
 * Head for `to` metres right of its lane's middle, from where it is and however it's moving across
 * now, along a fresh S (glide.ts) as long as a move that wide takes at its speed (`brisk`: sooner
 * than that, to be out of somebody's way).
 */
function aim(c: Car, to: number, brisk = false): void {
  const wide = c.off - to, lean = c.su < 1 ? c.lean : 0, bow = c.su < 1 ? sweepBend(c.sw, c.su) * c.per * c.per : 0;
  // (caught part-way through one it has to swing back first, however little there is to go: the more it's slanting across, the longer that takes)
  const back = c.su < 1 ? 2.05 * Math.sqrt(Math.max(1, Math.abs(lean) / 0.12)) : 0, k = brisk ? 0.9 : 1, run = Math.max(laneRun(c.v, wide) * k, c.v * back);
  // (the most of it done in a second, however fast it's going by then)
  c.quick = 1 / (0.75 * Math.max(laneSecs(c.v, wide) * k, back));
  const x = c.v / (run * c.quick), long = run * Math.sqrt(1 + x * x);
  // (it goes on across from just how it's moving now, turned back half-way or not)
  sweep(c.sw, wide, lean * long, bow * long * long);
  c.offTo = to; c.su = 0; c.run = run; c.lean = lean; c.per = 1 / long;
}

/**
 * How fast (no faster than `v0`) a vehicle may be going where it is for the bends in its road ahead,
 * and any it's in: each taken at the speed it's comfortably taken at, come down to gently from before it.
 */
function bendSpeed(c: Car, p: Path, v0: number): number {
  const bends = p.bends!, reach = c.v * c.v / SLOW + 12, a = p.round;
  // (from the first it's still within the rounding of: `seg` is the stretch that starts in)
  let k = c.seg + 1;
  if (c.dir < 0) while (k < p.n - 2 && p.cum[k + 1]! < c.s + a) k++;
  for (; k > 0 && k < p.n - 1; k += c.dir) {
    const d = (p.cum[k]! - c.s) * c.dir, b = bends[k]! * c.bendK;
    if (d > reach) break;
    if (b < v0 && d > -a) {
      // (its own lane's line round it may be tighter than the road's: that much slower)
      const tight = 1 - BEND * Math.abs(c.lat) / (b * b), v = Math.sqrt(b * b * (tight > 0.5 ? tight : 0.5) + SLOW * Math.max(0, d - a - EARLY));
      if (v < v0) v0 = v;
    }
  }
  return v0;
}

/** How fast the curve `bendSet` just made can be taken: no faster than pulls `SIDE` sideways (× `k`: each driver's own), or swings it round at `SPIN`, where it's sharpest. */
const speedRound = (link: Link, k = 1): number => Math.min(link.vt, Math.sqrt(SIDE * k / Math.max(BMAX, 1e-5)), SPIN / Math.max(BMAX, 1e-5));

/** How likely a vehicle in `lane` of a road is to take this way on: straight on as it comes, a turn mostly from the lane on its side. */
const odds = (l: Link, lane: number, p: Path, other: number): number =>
  l.w * (l.straight > 0.75 ? (l.fork === 0 || lane === (l.fork > 0 ? p.lanes - 1 : 0) ? 1 : other) : l.side > 0 ? (lane === p.lanes - 1 ? 1 : other) : lane === 0 || p.len < CUT ? 1 : other);

/** Does its indicator show for the lane change it's on? (Some put it on only once they're moving, a few not at all.) */
const shows = (c: Car): boolean => c.who.signals === SIGNALS || c.sigWhy === 1 || c.sigWhy === 3 || (c.who.signals !== NEVER_SIGNALS && c.sig > 1);

/**
 * Is there room to move over beside another, `ds` metres on along the road (their middles; `half`: half
 * their lengths together) and doing `v`? A careful driver wants a second or so clear either side, and more the faster
 * that one's closing; a bold one `k` times that. (`tight`: only whether it's right there or about to be.)
 */
function roomBy(c: Car, ds: number, half: number, v: number, k: number, tight: boolean, wide: number): boolean {
  const gain = v - c.v;
  if (tight) return ds <= -(half + 1.5 + (gain > 0 ? gain * 1.2 : 0)) || ds >= half + 1.5 + (gain < 0 ? -gain * 1.2 : 0);
  if (ds <= 0) return ds <= -((v * 1.2 + 6) * k + half + (gain > 0 ? gain * (1.3 + 1.2 * k) : 0));
  return ds >= Math.max((c.v + 6) * k + (gain < 0 ? -gain * 2.2 : 0), v < 1.5 ? laneRun(c.v, wide) + 1 : 0) + half;
}

/** The way a road leaves its end `e` (1: its last point): a unit vector, back along the road. */
function away(p: Path, e: number): { hx: number; hz: number } {
  const i0 = e ? p.n - 1 : 0, i1 = e ? p.n - 2 : 1, l = Math.hypot(p.x[i1]! - p.x[i0]!, p.z[i1]! - p.z[i0]!) || 1;
  return { hx: (p.x[i1]! - p.x[i0]!) / l, hz: (p.z[i1]! - p.z[i0]!) / l };
}

/**
 * The lane a vehicle turning back from lane `from` comes out in: the first that leaves it room to
 * swing round (lane 0 is the inside one), or -1 if the road's too narrow for it.
 */
function roundTo(kind: VehicleKind, p: Path, from: number): number {
  const need = Math.max(7, kind.length * 1.7);
  for (let lane = 0; lane < p.lanes; lane++) if ((from + lane + 1) * p.laneW >= need) return lane;
  return -1;
}

/** The lane a vehicle takes on the road a link leads to: one with room to swing into turning round, the kerb one for a bus, else its own. */
function laneOn(c: Car, link: Link): number {
  const lanes = link.path.lanes;
  if (link.straight < -0.5) { const lane = roundTo(c.kind, link.path, c.lane); return lane < 0 ? lanes - 1 : lane; }
  return c.kerb ? lanes - 1 : landing(link, c.lane);
}

/** The lane one lane of a road leads into through a link: the one that lies nearest straight on, or the same one round a turn. */
function landing(link: Link, lane: number): number {
  const lanes = link.path.lanes, on = link.onto ? link.onto[lane] : undefined;
  return on !== undefined ? on : Math.min(lane, lanes - 1);
}

/**
 * Going straight on from one road into another with other lanes: which each leads into (the nearest
 * across the road), or null where it's lane for lane. Without it the inside lane would swerve right
 * across a wider road, at speed, to be in its inside lane.
 */
function lanesOnto(p: Path, dir: number, q: Path, d: number, straight: number, left: boolean): number[] | null {
  const out: number[] = [];
  // (turning left into the short way through a median: in its far lane, which leaves the most room to swing round into the next)
  if (straight <= 0.75 && left && q.len < CUT && q.lanes > 1) { for (let i = 0; i < p.lanes; i++) out.push(q.lanes - 1); return out; }
  if (straight <= 0.75 || (p.lanes === q.lanes && p.twoWay === q.twoWay)) return null;
  for (let i = 0; i < p.lanes; i++) {
    const at = p.offset(dir, i) * (p.twoWay ? dir : 1);
    let best = Infinity, to = 0;
    for (let k = 0; k < q.lanes; k++) {
      const off = Math.abs(q.offset(d, k) * (q.twoWay ? d : 1) - at);
      if (off < best + 0.05) { best = off; to = k; }
    }
    out.push(to);
  }
  return out;
}

/** How far a vehicle with its turn at a junction has to go till it comes out of it (its nose; `f`: the turn it's making), m. */
const toOut = (c: Car, f: Fit): number => (c.within ? c.turnL - c.tg : (c.left > -f.hold ? c.left : -f.hold) + f.hold + f.tl);

/** Do two turns come out into the same lane? */
const intoOne = (a: Fit, b: Fit): boolean => a.onto === b.onto && a.dir === b.dir && a.to === b.to;

/** Do two turns' ways cross, or run into one? (Worked out once for each two.) */
function crossing(a: Fit, b: Fit): boolean {
  for (const k of a.known) if (k.with === b) return k.is;
  const is = crosses(a, b);
  a.known.push({ with: b, is });
  b.known.push({ with: a, is });
  return is;
}
/** (Do they come within a car's width of each other anywhere?) */
/** the most it brakes for one that isn't in its way yet, but will be: two coming together from two roads, m/s² */
const BESIDE = 5.5;
/** whether what `round` found is in the way already, or only will be */
let THERE = false;
/** where the one `round` last looked for will be, at each distance it looks at: whose, at which step, and how many of them are worked out */
const OWN = new Float64Array(24 * 4);
let MINE: Car | null = null, MINE_AT = -1, MANY = 0;
/** what `onward` found: where a vehicle will be, and its heading there */
let FX = 0.5, FZ = 0.5, FHX = 0.5, FHZ = 0.5;
/**
 * Where a vehicle will be `d` metres on: round its curve, if it's turning, and straight on from there;
 * round the one it's coming to, if it has its turn at the junction, and up to the line if it hasn't.
 */
function onward(c: Car, d: number): void {
  if (!c.turning && d > c.left && c.fit !== null && c.fit.way.length > 4) {
    if (c.jn === null) { const line = c.left - c.kind.length / 2; d = line > 0 ? line : 0; }
    else {
      const w = c.fit.way, at = (d - c.left) / 2, last = w.length / 2 - 2, k = (at | 0) < last ? at | 0 : last, u = at - k, x = w[2 * k]!, z = w[2 * k + 1]!;
      let dx = w[2 * k + 2]! - x, dz = w[2 * k + 3]! - z;
      const l = Math.sqrt(dx * dx + dz * dz) || 1;
      dx /= l; dz /= l;
      FHX = dx; FHZ = dz; FX = x + dx * 2 * u - dz * c.way; FZ = z + dz * 2 * u + dx * c.way;
      return;
    }
  }
  if (!c.turning || d <= 0) { FX = c.x + c.hx * d; FZ = c.z + c.hz * d; FHX = c.hx; FHZ = c.hz; return; }
  // (from its curve as laid out once, evenly along it: this is asked of every pair in a junction, every step)
  const t = c.laid;
  if (c.laidFor !== c.turnL) layOut(c);
  const left = c.turnL - c.tg, go = d < left ? d : left, on = d - go, at = (c.tg + go) / c.turnL * LAID, k = at < LAID ? at | 0 : LAID - 1, u = at - k, i = k * 4, side = c.off + c.way;
  FHX = t[i + 2]! + (t[i + 6]! - t[i + 2]!) * u; FHZ = t[i + 3]! + (t[i + 7]! - t[i + 3]!) * u;
  FX = t[i]! + (t[i + 4]! - t[i]!) * u - FHZ * side + FHX * on; FZ = t[i + 1]! + (t[i + 5]! - t[i + 1]!) * u + FHX * side + FHZ * on;
}
/** Lay out the curve it's going round as points evenly along it: where, and the way it runs there. */
function layOut(c: Car): void {
  const t = c.laid, step = c.turnL / LAID;
  c.laidFor = c.turnL;
  for (let k = 0, u = 0; k <= LAID; k++, u = bendStep(c.curve, u, step)) {
    bendAt(c.curve, k < LAID && u < 1 ? u : 1);
    const l = Math.sqrt(BTX * BTX + BTZ * BTZ) || 1;
    t[k * 4] = BX; t[k * 4 + 1] = BZ; t[k * 4 + 2] = BTX / l; t[k * 4 + 3] = BTZ / l;
  }
}

/** Do two boxes on the ground touch: each its middle, its heading, and half its length and width? */
function boxes(ax: number, az: number, ahx: number, ahz: number, la: number, wa: number, bx: number, bz: number, bhx: number, bhz: number, lb: number, wb: number): boolean {
  const rx = bx - ax, rz = bz - az, dot = Math.abs(ahx * bhx + ahz * bhz), cr = Math.abs(ahx * bhz - ahz * bhx);
  return Math.abs(rx * ahx + rz * ahz) < la + lb * dot + wb * cr && Math.abs(rx * ahz - rz * ahx) < wa + lb * cr + wb * dot
    && Math.abs(rx * bhx + rz * bhz) < lb + la * dot + wa * cr && Math.abs(rx * bhz - rz * bhx) < wb + la * cr + wa * dot;
}

/** how far two boxes are into each other, m (the least they'd have to be moved to come apart; under 0: they're apart) */
function into(ax: number, az: number, ahx: number, ahz: number, la: number, wa: number, bx: number, bz: number, bhx: number, bhz: number, lb: number, wb: number): number {
  const dot = Math.abs(ahx * bhx + ahz * bhz), cr = Math.abs(ahx * bhz - ahz * bhx), rx = bx - ax, rz = bz - az;
  return Math.min(la + lb * dot + wb * cr - Math.abs(rx * ahx + rz * ahz), wa + lb * cr + wb * dot - Math.abs(rx * ahz - rz * ahx),
    lb + la * dot + wa * cr - Math.abs(rx * bhx + rz * bhz), wb + la * cr + wa * dot - Math.abs(rx * bhz - rz * bhx));
}

function crosses(a: Fit, b: Fit): boolean {
  const p = a.way, q = b.way;
  if (!p.length || !q.length) return true;
  for (let i = 0; i + 3 < p.length; i += 2) for (let k = 0; k + 3 < q.length; k += 2) {
    const x = p[i]!, z = p[i + 1]!, u = q[k]!, w = q[k + 1]!;
    if ((x - u) ** 2 + (z - w) ** 2 < 36 && meet(x, z, p[i + 2]!, p[i + 3]!, u, w, q[k + 2]!, q[k + 3]!)) return true;
  }
  return false;
}
const NO_WAY = new Float64Array(0);
/** do two straight lines (each from one point to another) cross, or come within a car's width? */
function meet(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): boolean {
  const ux = bx - ax, uz = bz - az, vx = dx - cx, vz = dz - cz, wx = cx - ax, wz = cz - az, n = ux * vz - uz * vx;
  if (n > 1e-6 || n < -1e-6) {
    const s = (wx * vz - wz * vx) / n, t = (wx * uz - wz * ux) / n;
    if (s >= 0 && s <= 1 && t >= 0 && t <= 1) return true;
  }
  return nearLine(ax, az, cx, cz, vx, vz) || nearLine(bx, bz, cx, cz, vx, vz) || nearLine(cx, cz, ax, az, ux, uz) || nearLine(dx, dz, ax, az, ux, uz);
}
/** is a point within a car's width of the line from (ax, az), (ux, uz) long? */
function nearLine(x: number, z: number, ax: number, az: number, ux: number, uz: number): boolean {
  let t = ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return (ax + ux * t - x) ** 2 + (az + uz * t - z) ** 2 < 2.3 * 2.3;
}

export class Traffic {
  readonly max: number;
  /** how many of them are out, of what the hour and the roads would have (fewer where the game can't keep up) */
  share = 1;
  private readonly world: PhysicsWorld | null;
  private readonly groundY: ((x: number, z: number) => number) | null;
  private readonly random: () => number;
  private readonly paths: Path[] = [];
  private readonly cells = new Map<number, Cell>();
  private readonly cars: Car[] = [];
  /** (kept by every traffic, so they last as long as any link does) */
  readonly shapes = LINK_SHAPES;
  /**
   * Where each of `cars` is (one that's not on the road: nowhere, at Infinity), side by side: a driver
   * looking for who's near reads these, and only looks at the vehicles that are.
   */
  private xs = new Float64Array(0);
  /** who might come within sight of each vehicle in the next moment: their numbers in `cars`, a row for each, how many in each row, and how long till they're looked for again, s */
  private byMe = new Uint16Array(0);
  private byMeN = new Uint16Array(0);
  private byMeT = 0;
  private zs = new Float64Array(0);
  private readonly fleets: Fleet[] = [];
  private readonly fleetOf = new Map<string, Fleet>();
  private readonly looks = new Map<number, Look>();
  /** the lamps' halos and the light they throw on the road: made the first time it's dark */
  private glow: CarGlow | null = null;
  private pools: RoadPools | null = null;
  private readonly pooled: Car[] = [];
  private readonly lampNow: LampLevels = { head: 0, brake: 0, reverse: 0, indicator: 0 };
  private readonly solids: Solid[] = [];
  /** the wrecks, oldest first */
  private readonly wrecks: Car[] = [];
  private readonly bodyOf: ((kind: VehicleKind) => CarBody) | null;
  private readonly carBodies = new Map<VehicleKind, CarBody>();
  /** told of each crash (a vehicle knocked off its way: by the player's car, a wreck, anything) */
  onCrash: ((e: CrashEvent) => void) | null = null;
  /** told when a wreck's driver sounds the horn: where, and for how long (s) */
  onHorn: ((x: number, z: number, secs: number) => void) | null = null;
  /** told when a vehicle that couldn't stop in time runs into the player on foot: its velocity, m/s. (Without this it stops dead short of them instead.) */
  onStruck: ((vx: number, vz: number) => void) | null = null;
  /** the player's on foot at the focus, to be braked for (not flying over the map, nor aboard a boat) */
  afoot = true;
  /** how they're walking, m/s */
  private walkX = 0;
  private walkZ = 0;
  private readonly junctions = new Map<number, Junction[]>();
  /** the junctions with lights, by the square of ground each of their centres is in */
  private readonly signals = new Map<number, Signal[]>();
  private ends: Map<number, { p: Path; e: number }[]> | null = null;
  private readonly seed: number;
  /** seconds of traffic so far: what the lights go by */
  private clock = 0;
  private step = 0;
  /** the squares of ground near the focus, and what they add up to in vehicles */
  private readonly around: Cell[] = [];
  private aroundN = 0;
  private aroundW = 0;
  /**
   * The hour (0 … 24: the world's time of day), or null: then the roads are as busy as they carry,
   * at any hour. Given, the fleet out follows the city's day (rush hours, the midday lull, the small
   * hours) and leans to the Ring Roads and the Gulf Road in the rush, the café strips late at night
   * (life/rhythm.ts); vehicles over the number are let go only out of sight.
   */
  hour: number | null = null;
  /** how many times as many drivers as usual pull up at the side round (x, z) just now, and stay (by a mosque, at a prayer); null: as usual everywhere */
  stopsBy: ((x: number, z: number) => number) | null = null;
  /** how many the roads round the focus want now */
  wanted = 0;
  private readonly bias = new Float64Array(CLASSES.length).fill(1);
  private readonly frustum = new THREE.Frustum();
  private viewing = false;
  /** draw those out of the camera's view too (another one's looking: the phone's) */
  allRound = false;
  /** a car's driver at a glance, by its number (cabins.ts `glance`): set by what draws the ones close by, so they're dressed the same */
  glance: ((uid: number) => number) | null = null;
  private readonly found: Seen[] = [];
  private readonly wheels: WheelBatch;
  /** the time between frames, smoothed, s (how much the wheels blur) */
  private frame = 1 / 60;
  /** the dark under each near one (groundShade.ts) */
  private readonly shade: GroundShade;
  private readonly plates: PlateBatch;
  /** where it's seen from (the camera, or the player's head if the traffic isn't told) */
  private readonly eye = new THREE.Vector3();
  /** the vehicles near enough for their wheels in full, this frame */
  private readonly closest: Car[] = [];
  /**
   * Other things on the roads that drivers brake for as for the player standing in the way (the
   * vehicle the player drives): circles, x and z their middle, r their radius, y the ground's height.
   * Whoever puts them here keeps them up to date.
   */
  readonly obstacles: Obstacle[] = [];
  /** the vehicle the player's driving, if they are (from `obstacles`: those with a velocity), as the traffic takes it: another on the road */
  /** how hard the player's car is braking, m/s² (smoothed over a tenth of a second or so), and its speed when last looked at */
  private yourStop = 0;
  private yourV = 0;
  private readonly you = { on: false, x: 0.5, y: 0.5, z: 0.5, hx: 0.5, hz: 0.5, vx: 0.5, vz: 0.5, v: 0.5, half: 0.5, wide: 0.5 };
  /** the speed cameras drivers know of (none, until told): most of those going over the limit slow down for one, and speed up again past it */
  speedCameras: { near(x: number, z: number, r: number, out: KnownCamera[]): KnownCamera[] } | null = null;
  private readonly cameras: KnownCamera[] = [];
  /** how the hour tells on everybody (drivers.ts `hurried`), and when the last hoot was */
  private haste = 0.3;
  private hooted = -9;
  private readonly foundPool: Seen[] = [];
  /** where the matrices of the vehicles drawn by something else are put (for the light their lamps throw on the road) */
  private readonly spare: Float32Array;
  private serial = 0;
  /** the lights' time, s: the traffic's own, or the session's */
  private lights = 0;
  /** playing online: the others, if there are any; whom they've taken cars from (by number, when), and the roads round here waiting for theirs */
  company: Company | null = null;
  /** been away (paused, behind another tab): whatever the others drive by now is theirs, till this time */
  yields = -1;
  private readonly taken = new Map<number, number>();
  private waited = 0; private late = false;
  private readonly draft = new Driver();
  private alive = 0;
  private stamp = 0;
  private began = false;
  private lastX = 0;
  private lastZ = 0;
  private spawnIn = 0;
  /** the groups of roads put in with `addRoads`, by key */
  private readonly groups = new Map<string, Group>();
  /** roads that come as a graph: the ends at each node (which road, which end) */
  private readonly byNode = new Map<number, { p: Path; e: number }[]>();
  /** and the junction at each node where three or more meet */
  private readonly nodeJunctions = new Map<number, Junction>();
  private readonly classOf: ((road: Road) => RoadClass) | null;

  constructor(private readonly scene: THREE.Scene, roads: Road[], opts: TrafficOptions = {}) {
    this.classOf = opts.classOf ?? null;
    this.max = Math.max(0, Math.floor(opts.max ?? 90));
    this.world = opts.world ?? null;
    this.groundY = opts.groundY ?? null;
    this.bodyOf = opts.bodyOf ?? null;
    this.seed = opts.seed ?? 965;
    this.random = rng(this.seed);
    this.wheels = new WheelBatch(scene, "traffic");
    this.shade = new GroundShade(scene, 48);
    this.plates = new PlateBatch(scene, "traffic");
    CarShadows.in(scene).sources.add(this.cast);
    for (let i = 0; i < this.max; i++) { const c = fractions(new Car()); c.slot = i; this.cars.push(c); }
    this.xs = new Float64Array(this.max); this.zs = new Float64Array(this.max);
    this.byMe = new Uint16Array(this.max * this.max); this.byMeN = new Uint16Array(this.max);
    this.spare = new Float32Array(Math.max(1, this.max) * 16);
    for (let i = 0; i < BODIES; i++) this.solids.push({ body: null, car: null });
    for (const road of roads) {
      const p = new Path(road);
      if (p.n < 2 || p.len < 2 || !(road.width > 0)) continue;
      this.paths.push(p);
      this.file(p, null);
    }
    if (opts.signals?.length) this.wire(opts.signals);
    for (const u of opts.uturns ?? []) this.open(u.x, u.z);
  }

  /** Cut a road into pieces, each filed under the square of ground its middle is in (and noted in `filed`, to be taken out again). */
  private file(p: Path, filed: { key: number; piece: Piece }[] | null): void {
    const road = p.road;
    const count = Math.max(1, Math.ceil(p.len / (CELL / 2))), each = p.len / count;
    const rate = DENSITY[road.kind] * p.lanes * (p.twoWay ? 2 : 1) * (road.share ?? 1), cls = CLASSES.indexOf(this.classOf?.(road) ?? defaultClass(road));
    for (let k = 0; k < count; k++) {
      along(p, (k + 0.5) * each, 0);
      const key = cellKey(Math.floor(PX / CELL), Math.floor(PZ / CELL));
      let cell = this.cells.get(key);
      if (!cell) this.cells.set(key, cell = { pieces: [], w: 0, wk: new Float64Array(CLASSES.length), bw: 0 });
      const piece: Piece = { path: p, s0: k * each, s1: (k + 1) * each, w: each * rate, cls };
      cell.pieces.push(piece);
      cell.w += each * rate;
      cell.wk[cls] += each * rate;
      filed?.push({ key, piece });
    }
  }

  // ---- roads that come and go ------------------------------------------------------------------

  /**
   * Put in a group of roads (a tile's, say: `key` names it), with the junctions among them that have
   * lights. Roads that come as a graph (`Road.a`, `Road.b`) join those already in at the nodes they
   * share (a tile's roads run on into the next tile's at the nodes on its edge), whichever comes first.
   */
  addRoads(key: string, roads: Road[], signals: SignalPoint[] = []): void {
    this.removeRoads(key);
    const g: Group = { paths: [], filed: [], signals: [], nodes: [] };
    for (const road of roads) {
      const p = new Path(road);
      if (p.n < 2 || p.len < 0.3 || !(road.width > 0)) continue;
      this.paths.push(p);
      g.paths.push(p);
      this.file(p, g.filed);
      if (this.ends) for (const e of [0, 1]) this.endIn(p, e);
      if (p.nodes) for (const e of [0, 1]) {
        const node = p.nodes[e]!;
        let at = this.byNode.get(node);
        if (!at) { this.byNode.set(node, at = []); g.nodes.push(node); }
        // (whatever was there turns onto this one too, from now on)
        this.rethink(at);
        at.push({ p, e });
      }
    }
    this.groups.set(key, g);
    for (const p of this.paths) p.paces[0] = p.paces[1] = null;
    if (signals.length) g.signals = this.wire(signals);
  }

  /** What meets at a node has changed: the ways on from the road ends there are looked for again (and from those that lead over a scrap of road to it). */
  private rethink(at: { p: Path; e: number }[]): void {
    for (const o of at) {
      o.p.links[o.e] = null;
      if (o.p.len < SHORT) for (const far of this.byNode.get(o.p.nodes![1 - o.e]!) ?? []) far.p.links[far.e] = null;
    }
  }

  /** Take a group of roads away again: the vehicles on them go with them, and those about to turn onto them think again. */
  removeRoads(key: string): void {
    const g = this.groups.get(key);
    if (!g) return;
    this.groups.delete(key);
    for (const p of g.paths) p.gone = true;
    for (const c of this.cars) {
      if (!c.alive) continue;
      if (c.owner) { if (c.path?.gone) c.path = null; continue; }
      if (c.path!.gone) {
        if (c.solid >= 0) this.letGo(this.solids[c.solid]!);
        this.remove(c);
        continue;
      }
      if (c.link?.path.gone) { c.link = null; c.plan = 0; if (c.jn && !c.turning) this.leave(c); }
      if (c.next?.path.gone) c.next = null;
    }
    for (const { key: k, piece } of g.filed) {
      const cell = this.cells.get(k);
      if (!cell) continue;
      const i = cell.pieces.indexOf(piece);
      if (i < 0) continue;
      cell.pieces.splice(i, 1);
      cell.w -= piece.w;
      cell.wk[piece.cls] -= piece.w;
      if (!cell.pieces.length) this.cells.delete(k);
    }
    const gone = new Set(g.paths);
    for (let i = this.paths.length - 1; i >= 0; i--) if (gone.has(this.paths[i]!)) this.paths.splice(i, 1);
    for (const p of g.paths) {
      if (this.ends) for (const e of [0, 1]) this.endOut(p, e);
      if (!p.nodes) continue;
      for (const e of [0, 1]) {
        const node = p.nodes[e]!, at = this.byNode.get(node);
        if (!at) continue;
        for (let i = at.length - 1; i >= 0; i--) if (at[i]!.p === p) at.splice(i, 1);
        this.rethink(at);
        if (!at.length) { this.byNode.delete(node); this.nodeJunctions.delete(node); }
      }
    }
    // (and whatever else was told of them: links onto them, lights that were theirs)
    const lost = new Set(g.signals);
    for (const p of this.paths) {
      p.paces[0] = p.paces[1] = null;
      for (const e of [0, 1]) {
        if (p.links[e]?.some(l => l.path.gone)) p.links[e] = null;
        const st = p.stops[e];
        if (st && (lost.has(st.signal) || st.via?.gone)) p.stops[e] = null;
      }
    }
    if (lost.size) for (const [k, list] of this.signals) {
      const keep = list.filter(s => !lost.has(s));
      if (!keep.length) this.signals.delete(k); else if (keep.length !== list.length) this.signals.set(k, keep);
    }
  }

  /** Fill the roads round the focus again at the next update, as at the start (roads have come in round it). */
  refill(): void {
    this.began = false;
  }

  /** how many roads it knows now */
  get roadCount(): number {
    return this.paths.length;
  }

  /** how many vehicles there are now */
  get count(): number {
    return this.alive;
  }

  /** seconds of traffic so far (the lights' clock) */
  get time(): number {
    return this.clock;
  }

  /**
   * The light shown at the junction nearest (x, z), within 60 m, to traffic heading `heading`
   * (radians: 0 is +z, as `near` gives a vehicle's yaw), or null where there are no lights. Traffic
   * going the opposite way sees the same.
   */
  signalAt(x: number, z: number, heading: number): Light | null {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best: Signal | null = null, d2 = 60 * 60;
    for (let gz = cz - 1; gz <= cz + 1; gz++) for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (const g of this.signals.get(cellKey(gx, gz)) ?? []) for (const p of g.pts) {
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < d2) { d2 = d; best = g; }
      }
    }
    if (!best) return null;
    const hx = Math.sin(heading), hz = Math.cos(heading);
    let phase = -1, most = 0.5;
    best.axes.forEach((a, k) => { const dot = Math.abs(a.hx * hx + a.hz * hz); if (dot > most) { most = dot; phase = k; } });
    return phase < 0 ? null : lightAt(best.cycle, phase, this.lights);
  }

  /** Move the traffic on by `dt` seconds, around `focus` (the player); `camera`, if given, is what's in view (nothing pops in or out in front of it). */
  update(dt: number, focus: THREE.Vector3, camera?: THREE.Camera): void {
    const fx = focus.x, fy = focus.y, fz = focus.z;
    this.viewing = !!camera;
    if (!camera) this.eye.set(focus.x, focus.y + 1.6, focus.z);
    if (camera) {
      camera.updateMatrixWorld();
      this.eye.setFromMatrixPosition(camera.matrixWorld);
      this.frustum.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    }
    // (the first time, and after the player's been moved a long way at once, the roads fill up closer in)
    const fresh = !this.began || (fx - this.lastX) ** 2 + (fz - this.lastZ) ** 2 > 150 * 150;
    this.began = true;
    if (dt > 0) {
      const vx = (fx - this.lastX) / dt, vz = (fz - this.lastZ) / dt, on = !fresh && vx * vx + vz * vz < 81, k = 1 - Math.exp(-dt * 12);
      this.walkX += ((on ? vx : 0) - this.walkX) * k; this.walkZ += ((on ? vz : 0) - this.walkZ) * k;
    }
    this.lastX = fx; this.lastZ = fz;
    if (dt > 0.1) dt = 0.1;
    this.clock += dt;
    // (the lights: by the session's time, playing online, so they're the same for everybody)
    this.lights = this.company?.now ?? this.clock;
    this.step++;
    this.haste = hurried(this.hour);
    this.lookForYou();
    if (dt > 0) {
      // (a car can't stop harder than its tyres: put somewhere else, that's not braking)
      const y = this.you, a = y.on ? (this.yourV - y.v) / dt : 0;
      this.yourStop += ((a > 0 && a < 14 ? a : 0) - this.yourStop) * (1 - Math.exp(-dt / 0.12));
      this.yourV = y.on ? y.v : 0;
    }
    if (this.speedCameras && this.step % 64 === 1) this.speedCameras.near(fx, fz, FAR + CAM_SEE, this.cameras);
    // (knocked off their way in the steps just gone: crashed)
    if (this.world && dt > 0) this.hits();
    if (dt > 0) {
      const cars = this.cars, xs = this.xs, zs = this.zs;
      for (let i = 0; i < cars.length; i++) { const c = cars[i]!; xs[i] = c.alive ? c.x : Infinity; zs[i] = c.z; }
      if ((this.byMeT -= dt) <= 0) { this.byMeT = 0.13; this.whoIsNear(); }
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i]!;
        if (!c.alive) continue;
        if (c.owner) this.puppet(c, dt, fx, fz); else this.drive(c, dt, fx, fy, fz);
        xs[i] = c.alive ? c.x : Infinity; zs[i] = c.z;
      }
    }
    this.spawnIn -= dt;
    if (fresh || this.spawnIn <= 0) {
      this.spawnIn = 0.2;
      this.byMeT = 0;
      // (come to where somebody is: their cars first, then what's wanting)
      const wait = this.company && this.await(fx, fz, fresh, dt);
      if (!wait) { this.populate(fx, fz, fresh || this.late); this.late = false; if (!fresh) this.thin(fx, fz); }
      if (this.company) this.passOn(fx, fz);
    }
    this.draw(dt, fx, fz);
    if (this.world && dt > 0) this.solidify(dt, fx, fz);
  }

  /** Who's near enough each vehicle to matter to it before this is next asked (`byMe`): most of the rest are never looked at. */
  private whoIsNear(): void {
    const cars = this.cars, xs = this.xs, zs = this.zs, row = this.max, near = this.byMe;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]!, x = xs[i]!, z = zs[i]!, look = 14 + c.v * c.v / 5, r = (c.path === null || c.path.nodes === null || look > 80 ? 80 : look) + 9, most = r * r;
      let n = 0;
      if (c.alive) for (let k = 0; k < cars.length; k++) { const rx = xs[k]! - x, rz = zs[k]! - z; if (rx * rx + rz * rz < most && k !== i) near[i * row + n++] = k; }
      this.byMeN[i] = n;
    }
  }

  /** Where the vehicle the player's driving is, and how it's going: from what's been put in `obstacles`. */
  private lookForYou(): void {
    const y = this.you;
    y.on = false;
    let nose: Obstacle | null = null;
    for (const o of this.obstacles) {
      if (o.vx === undefined || o.vz === undefined) continue;
      if (!nose) { nose = o; continue; }
      const dx = nose.x - o.x, dz = nose.z - o.z, l = Math.sqrt(dx * dx + dz * dz) || 1;
      y.on = true;
      y.x = (nose.x + o.x) / 2; y.y = o.y; y.z = (nose.z + o.z) / 2;
      y.hx = dx / l; y.hz = dz / l;
      y.vx = o.vx; y.vz = o.vz; y.v = Math.sqrt(o.vx * o.vx + o.vz * o.vz);
      y.half = l / 2 + o.r; y.wide = o.r;
      return;
    }
  }

  /** The vehicles within `r` of a point (the list and what's in it are used again by the next call: copy what you keep). */
  near(x: number, z: number, r: number): Seen[] {
    const out = this.found, pool = this.foundPool, cars = this.cars;
    out.length = 0;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]!;
      if (!c.alive || (c.x - x) ** 2 + (c.z - z) ** 2 > r * r) continue;
      const n = out.length, o = pool[n] ?? (pool[n] = seen(c));
      fillSeen(o, c, i, this.clock);
      out.push(o);
    }
    return out;
  }

  /** The vehicle with this `uid` (a copy), or null if it's gone. */
  find(uid: number): Seen | null {
    const i = this.indexOf(uid);
    return i < 0 ? null : fillSeen(seen(this.cars[i]!), this.cars[i]!, i, this.clock);
  }

  private indexOf(uid: number): number {
    const cars = this.cars;
    for (let i = 0; i < cars.length; i++) if (cars[i]!.alive && cars[i]!.uid === uid) return i;
    return -1;
  }

  /**
   * Draw this vehicle (`on`), or leave it to something else (a rig drawn in its place: its body,
   * wheels and lamps' halos aren't drawn here; the light its lamps throw on the road still is).
   */
  show(uid: number, on: boolean): void {
    const i = this.indexOf(uid);
    if (i >= 0) this.cars[i]!.shown = on;
  }

  /** Have this vehicle pull up where it is (braking firmly) and wait there, until let go (`on` false). */
  hold(uid: number, on: boolean): void {
    const i = this.indexOf(uid);
    if (i >= 0) this.cars[i]!.held = on;
  }

  /**
   * The player sounds the horn at (x, z), heading `yaw` (radians: 0 is +z, as `near` gives a
   * vehicle's): the driver just ahead in the same lane, going the same way, within about 40 m, if
   * they're slower than the road allows or stopped, with a clear road in front, gets going, and where
   * there's a lane further out moves over to it when it's free (indicating first, as for any lane
   * change). One at a red light, in a queue, turning, held or crashed does nothing: nobody's hurried
   * into anything silly.
   */
  heardHorn(x: number, z: number, yaw: number, y = NaN, told = false): void {
    if (!told && this.company?.others.length) this.company.tell({ k: "hoot", x, y, z, yaw, flash: false });
    this.urge(x, z, yaw, false, y);
  }

  /** The player flashes their headlamps from behind at (x, z), heading `yaw`: as the horn, on a road with more than one lane. */
  sawFlash(x: number, z: number, yaw: number, y = NaN, told = false): void {
    if (!told && this.company?.others.length) this.company.tell({ k: "hoot", x, y, z, yaw, flash: true });
    this.urge(x, z, yaw, true, y);
  }

  private urge(x: number, z: number, yaw: number, flash: boolean, y: number): void {
    if (!Number.isFinite(x + z + yaw)) return;
    const hx = Math.sin(yaw), hz = Math.cos(yaw);
    const wide = flash ? 2.3 : 1.7;
    let c: Car | null = null, best = flash ? SEEN_BEHIND : HEARD;
    for (const o of this.cars) {
      if (!o.alive) continue;
      const rx = o.x - x, rz = o.z - z, f = rx * hx + rz * hz - o.kind.length / 2;
      if (f <= 0 || f >= best || Math.abs(rz * hx - rx * hz) > wide || Math.abs(o.y - y) > 4 || o.hx * hx + o.hz * hz < 0.85) continue;
      best = f; c = o;
    }
    // (already hurrying, or already moving over: hooting on and on makes it no quicker)
    if (!c || c.owner || c.wreck || c.held || c.turning) return;
    if (flash) this.yieldTo(c);
    if (c.hurry > HURRY - 3) return;
    const p = c.path!;
    if (flash && p.lanes < 2) return;
    // (only one that's dawdling with nothing in its way)
    if (!c.clear || c.v > p.road.speed * 0.97 || this.redIn(c) < 40) return;
    c.hurry = HURRY;
    // (a bus at its stop shuts its doors)
    if (c.halt === 2) c.dwell = Math.min(c.dwell, 1.6);
    if (c.sig === 0 && c.su >= 1 && !c.kerb && c.kind.width >= 1 && c.lane + 1 < p.lanes && c.need < 0 && !c.u && !c.want) {
      c.sig = 1; c.sigT = 0; c.sigLane = c.lane + 1; c.sigWhy = 3; c.sigInd = -1;
    }
  }

  /**
   * Flashed at from behind: out of the way, whatever it's doing there and however fast. The next lane
   * out; from the outermost, the one inside it. The indicator goes on at once, whoever's driving
   * (`shows`), and it crosses once it's shown long enough and there's a gap (`lanes`).
   */
  private yieldTo(c: Car): void {
    const p = c.path!;
    // (waiting at a light or in the queue for it, there's nowhere to go)
    if (p.lanes < 2 || c.su < 1 || c.kerb || c.halt || c.u || c.want || c.kind.width < 1 || c.v < 2 || this.redIn(c) < 40) return;
    // (over already, or on its way; one only thinking of the other side of its lane goes this way instead)
    if (c.sig > 1 || (c.sig === 1 && c.sigWhy !== 0)) return;
    const out = c.lane + 1 < p.lanes, to = out ? c.lane + 1 : c.lane - 1;
    c.sig = 1; c.sigT = 0; c.sigLane = to; c.sigWhy = 3; c.sigInd = out ? -1 : 1;
    c.fancy = -1;
  }

  /**
   * Take this vehicle off the roads for good (it's someone else's now: the player has taken it): it
   * leaves its lane, its junction and its body in the physics world at once, and the traffic carries
   * on round where it was. Returns it as it was last, or null if it's gone.
   */
  release(uid: number): Seen | null {
    const i = this.indexOf(uid);
    if (i < 0) return null;
    const c = this.cars[i]!, out = fillSeen(seen(c), c, i, this.clock);
    if (c.solid >= 0) this.letGo(this.solids[c.solid]!);
    this.remove(c);
    if (this.company) { this.taken.set(uid, this.clock); this.company.tell({ k: "gone", uid }); }
    return out;
  }

  // ---- vehicles for hire (hire.ts) ----------------------------------------------------------------

  /** the ways on from a road's end (1) or start (0) */
  private readonly turnsAt = (p: Path, e: number): Link[] => p.links[e] ?? (p.links[e] = this.linksFrom(p, e));

  /**
   * Put a vehicle on the streets with an errand: near the point asked for, on whichever street there
   * and going whichever way gets it to its aim soonest; out of the camera's sight unless it's said not
   * to matter. Returns its uid, or null if there's no street there with room and a way (ask again).
   */
  hire(h: Hire): number | null {
    const kind = VEHICLES.find(k => k.name === h.kind);
    if (!kind) return null;
    const spots: { path: Path; dir: number; s: number; cost: number }[] = [];
    for (const p of this.paths) {
      if (p.gone || p.len < 62 || p.road.ring) continue;
      // (anywhere along it that's near enough, and that nobody will see it come from)
      let n = 0, s = 0, far = 0;
      for (let at = 32; at <= p.len - 32 || at === 32; at += 16) {
        along(p, at, 0);
        const d = Math.hypot(PX - h.x, PZ - h.z), d2 = (PX - this.lastX) ** 2 + (PZ - this.lastZ) ** 2;
        if (d > h.within || d2 > FAR * FAR * 0.95) continue;
        if (!h.seen && (d2 < NEAR * NEAR * 0.6 || (this.viewing && d2 < SHOWN * SHOWN && this.frustum.containsPoint(_pt.set(PX, PY + 1, PZ))))) continue;
        if (this.random() * ++n < 1) { s = at; far = d; }
      }
      if (!n) continue;
      for (const dir of p.twoWay ? [1, -1] : [1]) spots.push({ path: p, dir, s: dir > 0 ? Math.min(s, p.len - 31) : Math.max(s, 31), cost: far * 0.04 });
    }
    if (!spots.length) return null;
    // (whichever gets there soonest: from the wrong side of a divided road it's all the way round)
    const r = wayTo(spots, h.aim, this.paths, this.turnsAt), on = r.from as (typeof spots)[number];
    if (!r.goal) return null;
    // (every place taken: one far off, that nobody's looking at, makes room)
    if (this.alive >= this.max) {
      let out: Car | null = null, far = THIN_NEAR * THIN_NEAR;
      for (const c of this.cars) {
        const d2 = (c.x - this.lastX) ** 2 + (c.z - this.lastZ) ** 2;
        if (c.alive && !c.owner && c.shown && !c.held && !c.job && c.solid < 0 && !c.wreck && d2 > far && !(this.viewing && this.frustum.containsPoint(_pt.set(c.x, c.y + 1, c.z)))) { far = d2; out = c; }
      }
      if (!out) return null;
      this.remove(out);
    }
    if (!this.spawn(this.lastX, this.lastZ, h.seen ? 0 : NEAR * 0.7, { ...on, kind, variant: h.variant % kind.variants, seen: !!h.seen })) return null;
    const c = this.cars[this.indexOf(this.serial)]!;
    c.job = new Errand<Path>(c.uid, h.aim);
    // (it chose its way on as anybody: it chooses again)
    if (c.plan && !c.turning) { c.plan = 0; c.link = null; c.next = null; c.cap = Infinity; }
    return c.uid;
  }

  /** A hired vehicle's errand (null: it's gone, or was let go). */
  errand(uid: number): Errand | null { const i = this.indexOf(uid); return i < 0 ? null : this.cars[i]!.job; }

  /** How far a hired vehicle still has to go by the streets to its aim, m. */
  errandLeft(uid: number): number { const i = this.indexOf(uid), c = this.cars[i]; return c?.job ? c.job.left(c.path!, c.dir, c.s) : 0; }

  /** Send a hired vehicle on somewhere else: it pulls out again if it's stopped. */
  sendTo(uid: number, aim: Aim): void {
    const c = this.cars[this.indexOf(uid)];
    if (!c?.job) return;
    c.job.send(aim);
    this.pullOut(c);
  }

  /** Let a hired vehicle go: it's one of the traffic again. */
  dismiss(uid: number): void {
    const c = this.cars[this.indexOf(uid)];
    if (!c?.job) return;
    c.job = null;
    this.pullOut(c);
  }

  private pullOut(c: Car): void {
    if (c.halt === 2) c.dwell = 1.4; else if (c.halt === 1) { c.halt = 0; c.errand = false; }
    if (c.plan && !c.turning && !c.jn) { c.plan = 0; c.link = null; c.next = null; c.cap = Infinity; }
  }

  /** Is where it's to stop further along the road it's on (so it needn't choose a way on)? */
  private stopsOn(c: Car): boolean { return c.job!.toStop(c.path!, c.dir, c.s, this.paths, this.turnsAt) !== Infinity; }

  /** A hired vehicle's step: over to the kerb's lane, and down gently to a stop where it's to be. */
  private onErrand(c: Car): void {
    const j = c.job!, p = c.path!;
    if (c.turning) return;
    if (c.halt === 2) {
      if (j.state === "stopping") j.state = "there";
      if (j.state === "there") c.dwell = Infinity;
      return;
    }
    const d = j.toStop(p, c.dir, c.s, this.paths, this.turnsAt);
    // (its turn's from the lane on that side: over to it in good time, a road or two before)
    if (d === Infinity && c.need < 0 && c.sig === 0 && c.su >= 1 && p.lanes > 1 && ((this.step + c.uid) & 15) === 0) {
      const side = j.sideSoon(p, c.dir, c.s, 420 + c.v * 12, this.turnsAt);
      if (side && (c.link === null || (c.link.straight > 0.75 && c.link.fork === 0))) { const to = side > 0 ? p.lanes - 1 : 0; if (to !== c.lane) c.need = to; }
    }
    if (d === Infinity || (c.halt === 1 && d > 12 && c.v < 0.1)) {
      if (c.halt === 1 && c.errand) { c.halt = 0; c.errand = false; }
      j.state = "going";
      return;
    }
    if (p.lanes > 1 && !c.link) c.need = p.lanes - 1;
    if (c.halt === 0 && d < c.v * c.v / 3.2 + 1.5) { c.errand = true; c.halt = 1; c.dwell = Infinity; j.state = "stopping"; }
    if (c.halt === 1) j.brake = -Math.max(0.5, Math.min(4, c.v * c.v / (2 * Math.max(0.4, d))));
  }

  /** Is a vehicle of this model on the roads (carPool.ts: a model that's left play keeps its shapes while one is)? */
  uses(id: string): boolean {
    for (const c of this.cars) if (c.alive && c.kind.name === id) return true;
    return false;
  }

  /** Let go of everything made of a model's shapes (none of it is on the roads; the shapes are about to be given back). */
  forget(id: string): void {
    for (const [key, l] of this.looks) if (l.lods.key === id) this.looks.delete(key);
    for (let i = this.fleets.length - 1; i >= 0; i--) {
      const f = this.fleets[i]!;
      if (f.model !== id) continue;
      this.fleets.splice(i, 1);
      this.fleetOf.delete(f.mesh.name.slice(8));
      this.scene.remove(f.mesh);
      f.mesh.geometry.dispose();
      f.mesh.dispose();
    }
    // (a place in the list that had one of them last: nothing of it kept)
    for (const c of this.cars) if (!c.alive && c.kind.name === id) { c.look = null; c.fleet = null; }
  }

  dispose(): void {
    CarShadows.in(this.scene).sources.delete(this.cast);
    for (const c of this.cars) if (c.alive) this.remove(c);
    for (const s of this.solids) this.letGo(s);
    for (const f of this.fleets) {
      this.scene.remove(f.mesh);
      f.mesh.geometry.dispose();
      f.mesh.dispose();
    }
    this.fleets.length = 0;
    this.fleetOf.clear();
    this.looks.clear();
    this.glow?.dispose(); this.pools?.dispose();
    this.glow = this.pools = null;
    this.wheels.dispose();
    this.shade.dispose();
    this.plates.dispose();
  }

  // ---- lights and openings ----------------------------------------------------------------------

  /** The road ends within `r` of a point: which road, which end (1: its last point), and how far off. */
  private endsNear(x: number, z: number, r: number): { p: Path; e: number; d: number }[] {
    if (!this.ends) {
      // (every road's ends, by the square of ground they're in)
      this.ends = new Map();
      for (const p of this.paths) for (const e of [0, 1]) this.endIn(p, e);
    }
    const out: { p: Path; e: number; d: number }[] = [], k = Math.ceil(r / 32), cx = Math.floor(x / 32), cz = Math.floor(z / 32);
    for (let gz = cz - k; gz <= cz + k; gz++) for (let gx = cx - k; gx <= cx + k; gx++) for (const o of this.ends.get(cellKey(gx, gz)) ?? []) {
      const i = o.e ? o.p.n - 1 : 0, d = Math.hypot(o.p.x[i]! - x, o.p.z[i]! - z);
      if (d <= r) out.push({ p: o.p, e: o.e, d });
    }
    return out;
  }

  private endKey(p: Path, e: number): number {
    const i = e ? p.n - 1 : 0;
    return cellKey(Math.floor(p.x[i]! / 32), Math.floor(p.z[i]! / 32));
  }

  private endIn(p: Path, e: number): void {
    const key = this.endKey(p, e);
    (this.ends!.get(key) ?? this.ends!.set(key, []).get(key)!).push({ p, e });
  }

  private endOut(p: Path, e: number): void {
    const key = this.endKey(p, e), list = this.ends!.get(key);
    if (!list) return;
    const i = list.findIndex(o => o.p === p && o.e === e);
    if (i >= 0) list.splice(i, 1);
    if (!list.length) this.ends!.delete(key);
  }

  /**
   * The road that leads straight into road `q` for traffic heading for its end `e` (and which of
   * that road's ends it comes in from), if there is one; `not` rules roads out.
   */
  private before(q: Path, e: number, not?: (o: { p: Path; e: number }) => boolean): { p: Path; e: number } | null {
    const j = e ? 0 : q.n - 1, into = away(q, 1 - e);
    let prev: { p: Path; e: number } | null = null, most = 0.85;
    for (const o of this.endsNear(q.x[j]!, q.z[j]!, 3)) {
      if (o.p === q || (!o.p.twoWay && !o.e) || not?.(o)) continue;
      const h = away(o.p, o.e), dot = -(h.hx * into.hx + h.hz * into.hz);
      if (dot > most) { most = dot; prev = o; }
    }
    return prev;
  }

  /**
   * Set up the junctions with lights: find the roads that end at each, sort them into phases, and
   * mark each one's stop line (on the road itself, and on the roads leading straight into it, so
   * drivers see the lights in time).
   */
  private wire(points: SignalPoint[]): Signal[] {
    const made: Signal[] = [];
    // (a junction that comes as a node: its arms are the roads that end at it, exactly; else the road ends near its centre)
    const endsNear = (pt: SignalPoint, r: number) => pt.node !== undefined
      ? (this.byNode.get(pt.node) ?? []).map(o => ({ p: o.p, e: o.e, d: 0 }))
      : this.endsNear(pt.x, pt.z, r);
    // centres close together are one junction
    const group = points.map((_, i) => i);
    const find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i]!)));
    for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) {
      if (Math.hypot(points[i]!.x - points[j]!.x, points[i]!.z - points[j]!.z) < MERGE) group[find(j)] = find(i);
    }
    /** (`back`: how far before the road's end its stop line is) */
    interface Arm { p: Path; e: number; pt: SignalPoint; back: number; hx: number; hz: number; signal: Signal; phase: number }
    const arms: Arm[] = [], armAt = new Map<Path, (Arm | undefined)[]>();
    for (let g = 0; g < points.length; g++) {
      if (find(g) !== g) continue;
      const pts = points.filter((_, i) => find(i) === g);
      // its arms: the road ends at any of its centres (each at the centre it's nearest), but not the bits of road between two of them
      const found = new Map<Path, ({ p: Path; e: number; pt: SignalPoint; d: number } | undefined)[]>();
      for (const pt of pts) for (const o of endsNear(pt, ARM)) {
        const pair = found.get(o.p) ?? found.set(o.p, []).get(o.p)!, was = pair[o.e];
        if (!was || o.d < was.d) pair[o.e] = { ...o, pt };
      }
      const mine: Arm[] = [];
      for (const pair of found.values()) {
        if (pair[0] && pair[1]) continue;
        const o = (pair[0] ?? pair[1])!;
        mine.push({ p: o.p, e: o.e, pt: o.pt, back: 0, ...away(o.p, o.e), signal: null!, phase: 0 });
      }
      if (!mine.length) continue;
      const phase = phasesOf(mine), count = Math.max(...phase) + 1;
      const cycle = cycleFor(pts[0]!.x, pts[0]!.z, count, this.seed);
      const signal: Signal = { pts, cycle, axes: [], patience: cycleLength(cycle) + 15 };
      made.push(signal);
      for (let k = 0; k < count; k++) { const a = mine[phase.indexOf(k)]!; signal.axes.push({ hx: a.hx, hz: a.hz }); }
      for (const pt of pts) {
        const key = cellKey(Math.floor(pt.x / CELL), Math.floor(pt.z / CELL)), list = this.signals.get(key);
        if (!list) this.signals.set(key, [signal]); else if (!list.includes(signal)) list.push(signal);
      }
      mine.forEach((a, n) => {
        a.signal = signal; a.phase = phase[n]!;
        // (the line: short of the edge of the widest road it crosses at its centre)
        let wide = 0;
        mine.forEach((o, m) => { if (o.pt === a.pt && phase[m] !== a.phase) wide = Math.max(wide, o.p.road.width); });
        const i = a.e ? a.p.n - 1 : 0;
        a.back = wide / 2 + STOP_LINE - ((a.p.x[i]! - a.pt.x) * a.hx + (a.p.z[i]! - a.pt.z) * a.hz);
        // (and short of where another road runs into its lanes, at a narrow angle)
        if (a.p.nodes && a.back < a.p.len * 0.8) {
          let more = 0;
          for (let l = 0; l < a.p.lanes; l++) more = Math.max(more, this.mouth(a.p, a.e, a.p.offset(a.e ? 1 : -1, l), a.back));
          if (more > 0) a.back = Math.min(a.p.len * 0.8, a.back + more + 0.5);
        }
        (armAt.get(a.p) ?? armAt.set(a.p, []).get(a.p)!)[a.e] = a;
        arms.push(a);
      });
    }
    // each arm's stop line: on the arm itself, and (so drivers see the lights in time, and where the
    // arm's a short one) on the roads that lead straight into it, back to the junction before
    for (const a of arms) if (a.back < a.p.len - 0.5) a.p.stops[a.e] = { signal: a.signal, phase: a.phase, s: a.e ? a.p.len - a.back : a.back, via: null };
    for (const a of arms) {
      let q = a.p, e = a.e, back = a.back;
      for (let hop = 0; hop < 8 && q.len - back < SEE; hop++) {
        const prev = this.before(q, e, o => !!armAt.get(o.p)?.[o.e]);
        if (!prev) break;
        back -= q.len;
        if (!prev.p.stops[prev.e]) prev.p.stops[prev.e] = { signal: a.signal, phase: a.phase, s: prev.e ? prev.p.len - back : back, via: q };
        q = prev.p; e = prev.e;
      }
    }
    return made;
  }

  /** Mark an opening in the median of the two-way road at (x, z). */
  private open(x: number, z: number): void {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), stamp = ++this.stamp;
    let best = 4, on: Path | null = null, at = 0;
    for (let gz = cz - 1; gz <= cz + 1; gz++) for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (const piece of this.cells.get(cellKey(gx, gz))?.pieces ?? []) {
        const q = piece.path;
        if (q.mark === stamp) continue;
        q.mark = stamp;
        if (!q.twoWay) continue;
        for (let i = 0; i < q.n - 1; i++) {
          const sx = q.x[i + 1]! - q.x[i]!, sz = q.z[i + 1]! - q.z[i]!, l2 = sx * sx + sz * sz;
          let t = ((x - q.x[i]!) * sx + (z - q.z[i]!) * sz) / l2;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const d = Math.hypot(q.x[i]! + sx * t - x, q.z[i]! + sz * t - z);
          if (d < best) { best = d; on = q; at = q.cum[i]! + Math.sqrt(l2) * t; }
        }
      }
    }
    // (not at a road's very end: that's a junction's business)
    if (!on || at < 10 || at > on.len - 10) return;
    const u: Opening = { path: on, s: at, links: [null, null], user: null };
    // traffic sees it coming from `U_SEE` m off: along its own road, and along the roads that lead straight into that one
    for (const e of [0, 1]) {
      (on.opens[e] ??= []).push({ u, s: at, via: null });
      let q = on, end = e, gone = e ? at : on.len - at;
      for (let hop = 0; hop < 6 && gone < U_SEE; hop++) {
        const prev = this.before(q, end, o => o.p.stops[o.e]?.via === null);
        if (!prev) break;
        (prev.p.opens[prev.e] ??= []).push({ u, s: prev.e ? prev.p.len + gone : -gone, via: q });
        gone += prev.p.len;
        q = prev.p; end = prev.e;
      }
    }
  }

  /**
   * Coming up to an opening in the inside lane: think (once) about turning back through it. One
   * that will keeps to its lane and to the road till it's there.
   */
  private offer(c: Car, p: Path, list: Approach[]): void {
    for (const a of list) {
      const d = (a.s - c.s) * c.dir, u = a.u;
      if (c.want === u) {
        c.gap = d;
        if (a.via || d < 8 || c.lane !== 0) { if (d < 8 || c.lane !== 0) c.want = null; return; }
        // on the opening's own road: from here its road ends, for it, at the opening
        const e = c.dir > 0 ? 1 : 0;
        c.want = null;
        c.u = u;
        c.link = u.links[e] ?? (u.links[e] = { path: p, dir: -c.dir, entry: u.s - c.dir * U_LEAD, junction: null, ex: 0, ez: 0, reach: 0, side: -1, lead: U_LEAD, adv: 0, straight: -1, fork: 0, w: 1, vt: U_SPEED, round: true, onto: null, fits: [] });
        c.plan = 1;
        if (c.jn) this.leave(c);
        this.foresee(c, c.link);
        return;
      }
      if (c.want || c.offered === u || c.lane !== 0 || d < 45 || d > U_SEE) continue;
      // (too fast to come down to the turn's speed gently by then, or part-way into another lane: not yet, if at all)
      if (c.v * c.v - U_SPEED * U_SPEED > SLOW * (d - U_LEAD - 9) || c.su < 1 || c.sig) continue;
      c.offered = u;
      if (this.random() >= U_SHARE || roundTo(c.kind, u.path, 0) < 0) continue;
      // (there's a queue for it already: it isn't joined, or the lane would fill)
      if (p.cars.some(o => o.u === u && o.dir === c.dir && o.v < 2)) continue;
      c.want = u;
      c.gap = d;
      // (it may have meant to turn off before it: now it goes straight on)
      if (a.via && c.plan === 1 && c.link && c.link.path !== a.via && !c.jn) { c.plan = 0; c.link = null; }
    }
    // (the opening it wanted isn't ahead on this road: it's gone another way)
    if (c.want && !list.some(a => a.u === c.want)) c.want = null;
  }

  // ---- driving -----------------------------------------------------------------------------------

  private ground(p: Path, x: number, z: number, own: number): number {
    return p.own ? own : this.groundY ? this.groundY(x, z) : 0;
  }

  private drive(c: Car, dt: number, fx: number, fy: number, fz: number): void {
    const p = c.path!, kind = c.kind, L = kind.length, W = kind.width, slim = W < 1;
    const d2 = (c.x - fx) ** 2 + (c.z - fz) ** 2;
    if (d2 > (c.job ? HIRED * HIRED : GONE * GONE)) { this.remove(c); return; }
    if (c.wreck) { this.wrecked(c, dt, d2); return; }
    const who = c.who;
    if ((c.think -= dt) <= 0) this.ponder(c);
    const opens = c.turning || c.u || c.job ? null : p.opens[c.dir > 0 ? 1 : 0];
    if (opens) this.offer(c, p, opens); else if (c.want && !c.turning) c.want = null;
    // where its road ends for it: at the opening it's turning back through, or at the road's own end
    const end = c.u ? c.u.s : c.dir > 0 ? p.len : 0, toEnd = (end - c.s) * c.dir;
    // (it chooses its way on early enough to come down to a turn's speed gently, and to see what's on the road after)
    if (c.plan === 0 && toEnd < Math.max(50, c.v * 6, c.v * c.v / SLOW + 20) && !(c.job && !c.turning && this.stopsOn(c))) this.decide(c);
    const link = c.turning ? null : c.link;
    c.pri = p.road.ring ? RING : RANK[p.road.kind] * 2 + (c.turning || (link && toEnd < 50 && link.straight <= 0.75) ? 0 : 1);
    let toTurn = c.turning ? Infinity : toEnd - (link ? c.lead : 0);
    const hold = c.link !== null && c.fit !== null ? c.fit.hold : 0;
    c.left = toTurn - hold;

    // (how hard they pull away is their own on the open road; through a junction, or where roads run together, everybody takes it much alike)
    c.accel = c.pulls * (c.turning || (c.link !== null && toEnd < 45) ? 0.74 + who.bold * 0.5 : who.pull);

    // how fast it would go with nothing in the way (hooted at, no slower than the road allows): slower into a turn
    // (each their own on a highway and in town; held only roughly: up and down by a few km/h in a hundred, over half a minute; slower with a phone in their hand)
    c.keen = speedLiked(who, p.road.kind);
    let v0 = Math.max(1, p.road.speed * (c.hurry > 0 ? Math.max(1, kind.speed * c.keen) : kind.speed * c.keen) * (1 + who.steady * c.pace.on(dt / 11, who) - (c.busy > 0 ? 0.06 : 0)));
    if (c.hurry > 0) c.hurry -= dt;
    if (c.busy > 0) c.busy -= dt;
    // (a speed camera ahead: down to the limit by the time it can see them)
    if (c.camera !== Infinity) {
      c.camera -= c.v * dt;
      const most = c.camLimit * 0.97;
      if (c.camera < -8) c.camera = Infinity;
      else if (v0 > most) v0 = Math.min(v0, Math.sqrt(most * most + SLOW * Math.max(0, c.camera - 25)));
    }
    // (and still moving over to another lane as it goes round, slower again: the one pull comes on top of the other)
    if (c.turning) { const tv = c.su < 1 && !slim ? c.turnV * 0.8 : c.turnV; if (tv < v0) v0 = tv; }
    if (c.link) {
      const tv = c.tv < c.cap ? c.tv : c.cap;
      if (tv < v0) { const d = toEnd - c.lead - EARLY; v0 = Math.min(v0, d > 0 ? Math.sqrt(tv * tv + SLOW * d) : tv); }
    }
    if (c.link) {
      // (still in one turn with the next a short way on, where it may have to wait: slow enough to pull up there)
      const l = c.link, half = L / 2 + 0.5;
      if (c.turning && l.junction && !l.junction.lights) {
        c.left = toEnd - c.lead - c.fit!.hold;
        if (((this.step + c.uid) & 3) === 0) c.balk = !this.gap(l.junction, c);
        if (c.balk) v0 = Math.min(v0, Math.sqrt(1.6 * EASE * Math.max(0, toEnd - c.lead - c.fit!.hold - half) + 0.5));
      }
      // (and a red light just round the turn)
      const s2 = l.path.stops[l.dir > 0 ? 1 : 0];
      if (s2 && !s2.via && !l.round) {
        const d = toEnd - c.lead + c.tl + (s2.s - c.tn) * l.dir - half;
        if (d < SEE && lightAt(s2.signal.cycle, s2.phase, this.lights) !== "green") v0 = Math.min(v0, Math.sqrt(2 * EASE * Math.max(0, d) + 0.5));
      }
    }
    // (and for a bend in the road ahead: down to the speed it's comfortably taken at, by the time it's there)
    if (p.bends && !c.turning) v0 = bendSpeed(c, p, v0);
    // (and towards an opening it means to turn back through, on a road further on)
    // (nearer all the while it's crossing a joint between, too)
    if (c.want && c.turning) c.gap -= c.v * dt;
    if (c.want) v0 = Math.min(v0, Math.sqrt(U_SPEED * U_SPEED + SLOW * Math.max(0, c.gap - U_LEAD - EARLY)));
    // what's in the way: `brake` the hardest it makes the driver brake, `room` how far it may still go
    let brake = 0, room = Infinity, wall = Infinity, held = false;
    // (kept waiting too long, it stops giving way to all but what's right on top of it)
    const pushing = c.push > 0, stop = c.v * c.v / (2 * HARD);
    // (that next turn's not free: it waits short of it, for a while)
    if (c.turning && c.balk && !pushing && c.link !== null && c.link.junction !== null && !c.link.junction.lights) {
      const line = toEnd - c.lead - c.fit!.hold - L / 2 - 0.5;
      if (line > 0.2 && line > c.v * c.v / 6.8 && line < 5 + c.v * c.v / 3) { brake = pullUp(c, line); held = true; }
    }
    // (on its way into the junction it has no second thoughts: the push lasts till it's through, or stood again)
    if (pushing && (c.push > dt * 2 || !(c.v > 0.5 && (c.jn !== null || (link !== null && toTurn < 15))))) c.push -= dt;

    // the one ahead on the same road (anything it would touch, whatever lane that's in)
    let mid = p.offset(c.dir, c.lane);
    const narrows = link !== null && !c.turning && link.onto !== null && toTurn < 90;
    let leader: Car | null = null, gap = Infinity, laneGap = Infinity, laneV = 0, beside = false, over1 = 9, over2 = 9;
    for (const o of p.cars) {
      if (o === c || o.dir !== c.dir) continue;
      const ds = (o.s - c.s) * c.dir;
      if (ds > 160) continue;
      const g = ds - (L + o.kind.length) / 2, m = slim || o.kind.width < 1 ? 0.05 : 0.2;
      // (alongside: how much room there is between them, either side)
      if (g < 3 && g > -L - o.kind.length - 1) {
        const a = o.lo - c.hi, b = c.lo - o.hi;
        if (a > -0.1 && a < over1) over1 = a;
        if (b > -0.1 && b < over2) over2 = b;
      }
      // (its lane and this one run into one, at the end of the road: the one behind falls in after the one ahead, in good time)
      if (narrows && o.lane !== c.lane && ds > 0 && o.link === link && o.fit !== null && o.path === p && intoOne(o.fit, c.fit!)) {
        const b = follow(c.v, g > 1 ? g : 1, o.v, c), least = toTurn < 25 ? -6 : -2.5;
        brake = Math.min(brake, b > least ? b : least);
      }
      const inLane = slim && o.lo < mid + W / 2 + m && o.hi > mid - W / 2 - m;
      if (ds <= 0) {
        // (a scooter alongside something in its lane stays out at the edge till it's well past)
        if (inLane && -ds - (L + o.kind.length) / 2 < 2) beside = true;
        continue;
      }
      if (g < gap && ((c.lo < o.hi + m && o.lo < c.hi + m) || (o.su < 1 && Math.abs(o.tail - c.lat) < (o.kind.width + W) / 2 + 0.05))) { gap = g; leader = o; }
      if (inLane && g < laneGap) { laneGap = g; laneV = o.v; }
    }
    c.shy = ((over2 < 1 ? 1 - over2 : 0) - (over1 < 1 ? 1 - over1 : 0)) * 0.35 * (p.twoWay ? c.dir : 1);
    // (moving over to another lane, round one that's only in the lane it's leaving (a queue, a wreck):
    // it may edge up closer to it, and pulls out even from a standstill)
    const over = !slim && Math.abs(c.lat - mid) > 0.3;
    // (one standing in its lane for good: a wreck, a bus at its stop)
    const fixed = leader !== null && (leader.wreck !== null || leader.halt === 2);
    if (leader) {
      const round = over && (leader.hi < mid - W / 2 - 0.1 || leader.lo > mid + W / 2 + 0.1);
      // (behind one standing for good, where there's another lane, it pulls up far enough back to swing out round it)
      // (how far ahead and how fast it is, as they judge it: a little out, the same way for a while at a time)
      const out = c.judge.on(dt / 9, who);
      let b = follow(c.v, gap * (1 + 0.05 * out), leader.v + 0.01 * out * (gap < 60 ? gap : 60), c, round ? 0.8 : fixed && p.lanes > 1 && !slim ? ROUND_BACK : who.still);
      // (well inside the gap they'd keep and at speed, a strong car's own pull is as much as that asks of it, and
      // it would sit there, a metre or two off at motorway speed: they come off the throttle too, enough to drop back)
      if (b <= -EASED && c.v > 4 && c.accel > EASED - 0.5) {
        const r = c.v / v0, pull = c.accel * (1 - r * r * r * r) - (EASED - 0.5), k = (1 - gap / (who.still + c.v * c.gapT)) * 4;
        if (pull > 0 && k > 0) b -= pull * (k < 1 ? k : 1) * (c.v < 10 ? (c.v - 4) / 6 : 1);
      }
      // (its brake lights on, and it means it: they brake to stop where it will, not for what it's doing now)
      if (leader.acc < -1.5 && c.v > 2 && !round) { const d = gap - 1 + leader.v * leader.v / (-2 * leader.acc), need = -c.v * c.v / (2 * (d > 0.5 ? d : 0.5)); if (need < b && need < -1.8) b = need; }
      // (come in from two roads side by side, the one behind drops back: what's really in its way is seen below)
      if (gap < 1.5 && b < -BESIDE && (c.turning || leader.turning)) b = -BESIDE;
      brake = Math.min(brake, felt(c, b, dt));
      // (one that's moving makes room as it goes: only what stands still has to be stopped short of dead.
      // One still swinging in from another road isn't where the road says yet: what's really in the way is seen below.)
      if (!leader.turning && leader.v < 1) room = Math.min(room, gap - 0.4 + leader.v * dt * 0.9);
      // (the bold are held up by one going only a little slower than they would)
      if (gap < 30 + c.v * who.bold * 0.6 && leader.v < v0 * (0.7 + 0.22 * who.bold) && c.v < v0 * (0.8 + 0.17 * who.bold)) c.stuck += dt; else if (c.stuck > 0) c.stuck = Math.max(0, c.stuck - dt);
      if (leader.uid !== c.ahead) { this.joined(c, leader, gap); c.ahead = leader.uid; }
      // (the gap they keep: closer behind a dawdler in the fast lane; eased, or they'd lurch up to it)
      if (gap < 40 && !slim) this.behind(c, leader, gap, v0, dt);
    } else {
      if (c.stuck > 0) c.stuck = Math.max(0, c.stuck - dt);
      if (c.press > 0) c.press = Math.max(0, c.press - dt);
      if (c.ahead) c.ahead = 0;
      c.alert -= dt;
    }
    // (letting somebody in, it drops back as if they were in front already)
    if (c.lets) {
      const o = c.lets, g = (o.s - c.s) * c.dir - (L + o.kind.length) / 2;
      if ((c.letT -= dt) <= 0 || !o.alive || o.path !== p || o.sig !== 1 || g < 2 || c.turning || leader === o) c.lets = null;
      else { const b = follow(c.v, g, o.v, c, 4); brake = Math.min(brake, b > -2.2 ? b : -2.2); }
    }
    { const like = who.headway * (1.06 - 0.12 * this.haste) * (c.press > 1 ? 0.62 : 1); c.gapT += ((like > 0.55 ? like : 0.55) - c.gapT) * (dt < 2 ? dt * 0.5 : 1); }
    if (slim) {
      // (it doesn't pull back in while it's crossing a junction: whoever it was alongside is still alongside)
      if (laneGap < 16 && laneV < v0 * 0.75) c.filter = true; else if (laneGap > 24 && !beside && !c.turning) c.filter = false;
    } else if (p.lanes > 1 || c.sig) {
      this.lanes(c, dt, fixed ? gap : Infinity, link, toTurn);
      mid = p.offset(c.dir, c.lane);
    }

    // a traffic light ahead: at red, or at amber with room to pull up, it stops at the line. (Past the
    // line it's in the junction, and clears it.)
    let halted = false;
    const st = c.u ? null : p.stops[c.dir > 0 ? 1 : 0];
    if (st && (!st.via || c.plan === 0 || (link !== null && (link.path === st.via || link.over === st.via)))) {
      const d = (st.s - c.s) * c.dir - L / 2;
      if (d <= -1) { if (c.ran === st.signal) c.ran = null; }
      else if (d < SEE && c.ran !== st.signal) {
        const light = lightAt(st.signal.cycle, st.phase, this.lights);
        if (light === "green") { c.lit = 1; c.seeing = 0; }
        else {
          // (changing before their eyes, it takes them a moment to see that it has)
          if (c.lit === 1) { c.lit = 2; c.seeing = 0; } else if (c.lit === 0) { c.lit = 2; c.seeing = 2; }
          c.seeing += dt;
          const go = light === "amber" ? st.signal.cycle.amber - c.seeing : 0, hard = c.v * c.v / (2 * (d > 0.05 ? d + 0.3 : 0.35)), made = d < Math.min(c.v, v0) * go;
          if (c.seeing < who.react * (c.busy > 0 ? 1.1 : 0.8)) { /* (not yet) */ }
          // (too near to pull up when it changed, it goes through: the bolder, the sooner they'd sooner go on than brake
          // hard, if they'll make it before it's red; and nothing waits for ever)
          else if (c.late > st.signal.patience || (light === "amber" ? hard > (made ? Math.min(EASY, who.gamble) : 4.6) : d + 0.3 < stop)) c.ran = st.signal;
          else {
            // (the restless stop a little short, and after a while creep up to the line; and each has their own
            // place at it: the careful a good way back, a few with their nose over it)
            const shy = (who.bold > 0.55 && c.late < 5 + who.react * 6 ? 1.5 : 0) + who.line, spare = d - c.v * c.v / 5;
            brake = Math.min(brake, follow(c.v, shy > 0 ? (spare > 0 ? d - (shy < spare ? shy : spare) : d) : d - shy, 0, c, 0.6));
            room = Math.min(room, d);
            halted = true;
          }
        }
      }
    }
    // (refused all through the green, it's not forgotten how long for: or it'd be refused all through the next as well)
    if (halted) { if (c.v < 0.5) c.late += dt; if (c.jn) this.leave(c); if (c.asked) c.asked += dt; } else c.late = 0;

    const hx = c.hx, hz = c.hz;
    // the road it's about to join: fall in behind what's on it, give way to what's coming along it,
    // and wait its turn at the junction (with its nose at the line)
    const jn = c.jn ?? (link ? link.junction : null);
    if (link) {
      const B = link.path, d = link.dir, mine = c.tn - d * (c.tl + toTurn);
      // (turning back through the median it crosses every lane on the way to its own, slowly: it wants a longer gap)
      const round = link.round === true, out = B.twoWay ? d : 1;
      // (how long that takes, s: the swing round is slow, and nobody should have to brake for it)
      const since = round ? (pushing ? 4.2 : 5.5) : pushing ? 0.8 : 2, clear = pushing ? 3 : 6;
      const lat = B.offset(d, c.fit !== null ? c.fit.to : laneOn(c, link));
      // (an opening takes one at a time: two coming through from either side would meet in the middle)
      const u = c.u, user = u ? u.user : null;
      // (nearly in the junction, with its turn at it: it goes on, and falls in with what's on the road there)
      const toLine = toTurn - hold;
      const sure = !halted && c.jn !== null && c.jn === link.junction && toLine - L / 2 - 0.5 < c.v * c.v / (2 * SURE) + 0.3 * c.v;
      let wait = user !== null && user !== c && user.alive && (user.u === u || user.through === u);
      // (where roads meet at a node, all that comes onto it comes through the junction, and gap() sees to who goes first)
      const told = p.nodes !== null && !round && !u && link.junction !== null && !link.junction.lights;
      for (const o of B.cars) {
        if (o === c || o.dir !== d) continue;
        if (o.lo > lat + W / 2 + 0.2 || o.hi < lat - W / 2 - 0.2) {
          // not in the lane it's joining. Turning back, it still crosses the lanes inside that one:
          // whatever's moving along them and would be at the opening while it's across them has to pass first
          if (round && (out > 0 ? o.hi < lat : o.lo > lat) && o.v > 1) {
            const up = (c.tn - o.s) * d;
            if (up > -(L + o.kind.length) / 2 - 2 && up < o.v * since + clear) wait = true;
          }
          continue;
        }
        const ds = (o.s - mine) * d, half = (L + o.kind.length) / 2;
        if (sure) {
          if (ds > 0 && ds < 160) brake = Math.min(brake, follow(c.v, Math.max(ds - half, o.v > 1 ? 1 + c.v * 0.5 : 0), o.v, c));
          continue;
        }
        // (one that has its turn at the same junction: that's what settled who goes first)
        if (ds < half + 2 && o.turning && o.jn !== null && (o.jn === c.jn || (told && o.jn === link.junction))) continue;
        if (ds > half + 2) {
          if (ds < 160) brake = Math.min(brake, follow(c.v, ds - half, o.v, c));
          // (no room to come out the other side: don't go in)
          const past = (o.s - c.tn) * d;
          if (o.v < 1.5 && past < half + 3 && past > -(c.tl + half)) wait = true;
          // (nor onto a roundabout that's filling up: those on it have to be able to get off)
          else if (B.road.ring && !p.road.ring && !pushing && o.v < 3 && past < half + 14) wait = true;
        } else if (ds > -(o.v * since + clear + half) && (!told || o.v < 1.5)) wait = true;
      }
      // (the opening's its own from when it's about to go)
      if (u) { if (wait) { if (user === c) u.user = null; } else if (toTurn < 6 + L / 2) u.user = c; }
      // (no gap in it: it gives the turn up, or the lane behind it would fill with everyone waiting)
      if (u && wait && c.v < 0.3 && toTurn < 6 + L / 2) {
        if (!c.asked) c.asked = this.clock + 1e-6;
        else if (this.clock - c.asked > U_WAIT) { c.u = null; c.link = null; c.plan = 0; c.asked = 0; }
      }
      // (the player's coming through: they wait, the bolder only if it's close)
      if (!wait && !sure && this.you.on && this.you.v > 1.5 && link.junction !== null && toLine < 12 + L / 2 + c.v * 2 && this.youPass(c, link)) wait = true;
      // (held at a red light it's not at the junction yet)
      const j = halted ? null : link.junction;
      if (j && !sure) {
        // (only the front of the queue takes a turn: one held up behind another mustn't hold the junction)
        // (behind another: if it would have to wait there itself, it comes up to the line ready to)
        // (it asks from far enough off to pull up at the line without braking hard, if it's refused)
        const close = toLine < 8 + L / 2 + c.v * c.v / (2 * EASE) + c.v, front = !leader || leader.jn === j;
        if (close && !front && !wait && !j.lights) {
          if (((this.step + c.uid) & 3) === 0) c.balk = !this.gap(j, c);
          if (c.balk) v0 = Math.min(v0, Math.sqrt(2 * EASE * Math.max(0, toLine - L / 2 - 0.5) + 0.5));
        } else c.balk = false;
        // (still well short of it, and not refused yet, a look every few steps is enough)
        if (p.nodes === null && close && !wait && (c.asked > 0 || toLine < 8 + L / 2 + stop * 1.5 || ((this.step + c.uid) & 3) === 0)) c.cross = this.passing(c, link, pushing);
        if (close && !wait && c.cross) {
          // (with never a gap in it, in the end it edges out)
          if (!c.asked) c.asked = this.clock + 1e-6;
          if (this.clock - c.asked <= STALE) wait = true;
        }
        if (c.jn === j) { if (wait || !close || !front) this.leave(c); }
        else if (close && front) {
          // (too near to stop for it without standing on the brakes, it goes: which it only is come upon it suddenly, or it'd have slowed)
          if (!wait && (this.free(j, c, link) || (!j.lights && toLine - L / 2 - 0.5 < c.v * c.v / 11 && c.v > 3))) this.enter(j, c, link); else wait = true;
        }
      }
      const line = toLine - L / 2 - 0.5;
      // (unless it's too late to stop there)
      if (wait && line + 0.2 > stop) {
        brake = Math.min(brake, pullUp(c, line));
        room = Math.min(room, line + 0.2);
        held = true;
      } else if (wait && c.jn === null && c.v < 4 && toTurn > 0 && !pushing) { brake = Math.min(brake, -c.accel - (c.v > 1 ? EASY : 0.6)); held = true; } // (only its nose over the line, and barely moving: it stops there)
    }

    // the player standing in the way, or anything else told of: someone crossing, a car left there, the one the player drives
    // (`foot`: the braking asked for by the player on foot)
    let dodge = 0, yours = Infinity, flank = false, foot = 0, pace = 0, short = Infinity;
    {
      const you = this.you, rx = fx - c.x, rz = fz - c.z, f = rx * hx + rz * hz;
      // (creeping, with its nose about to swing or move over, it gives them more room at the side)
      const wary = c.v < 3 ? 0.3 : 0;
      // (somebody stood on the line between two lanes is gone round, not waited for: over a little in good time, and room enough is enough)
      const by = rz * hx - rx * hz, reach = W / 2 + 0.55, wide = c.turning || c.su < 1 || (link !== null && link.straight <= 0.75 && toTurn < 12) ? wary : 0;
      let sees = false;
      if (!you.on && this.afoot && f > 0 && Math.abs(fy - c.y) < 3) {
        const g = f - L / 2 - 0.4, off = Math.abs(by);
        if (g < 45 && off < reach + 0.6) dodge = (reach + 0.6 - off) * (by > 0 ? -1 : 1);
        const inWay = off < reach + wide, near = g < 9 + c.v * c.v / 10;
        // (walking up to its way: where they'll be by the time it's there)
        let coming = false;
        if (!inWay && near && c.v > 1 && off < 9) {
          const t = g / (c.v > 3 ? c.v : 3), at = by + (this.walkZ * hx - this.walkX * hz) * (t < FORESEE ? t < 0 ? 0 : t : FORESEE);
          coming = Math.abs(at) < reach || at * by < 0;
        }
        if (near && (inWay || coming)) {
          sees = true;
          if (c.saw < 2) c.saw += dt;
          const ready = c.saw > who.react * WATCHING || c.v < NUDGE;
          // (for one walking up they only cover the brake; one running at the road will be in it before that's any use)
          if (ready && coming) { const b = follow(c.v, g > 1 ? g : 1, 0, c, 1.5); foot = b > -COVER || Math.abs(this.walkZ * hx - this.walkX * hz) > RUNS ? b : -COVER; }
          else if (ready) {
            foot = follow(c.v, g, 0, c, 1.5);
            // (they let them know: the horn by day, two flashes of the lamps at night)
            if (!c.told && g < 7 + c.v * 1.8) { c.told = true; this.tellYou(c, 0.35 + luck(who) * 0.45); }
          }
          brake = Math.min(brake, foot);
          if (inWay) {
            // (out of room: only from a crawl does it stop where it is. Any faster, it's still braking as it gets to them)
            if (!this.onStruck) wall = Math.min(wall, g - 0.9); else if (c.v < NUDGE && g > 0.2) wall = Math.min(wall, g - 0.2);
            if (g < 4 && c.v < 0.3) yours = g;
            // (the room there is to stop in, short of touching them)
            if (this.onStruck) short = g - 0.35;
            // (by its front, at more than a walk: beside it, or nudged along by one all but stopped, nobody's run down)
            if (this.onStruck && c.v >= FLOORS && f - L / 2 < 0.3 && f > L / 2 - 1.2 && off < W / 2 + (f > L / 2 - 0.25 ? 0.18 : -0.05) && this.clock - c.struck > 2) { c.struck = this.clock; this.onStruck(hx * c.v, hz * c.v); }
          }
        }
      }
      // (they've hit somebody: they pull up at once, whether or not they're still in front)
      // (the last of it firm enough that the foot comes up as for any stop (glide.ts), not in a step as it slows to a walk)
      if (this.clock - c.struck < SHOCK) { foot = Math.min(foot, -c.accel - (c.v > 1 ? 7.5 : 4.5)); brake = Math.min(brake, foot); if (c.hazard < 1) c.hazard = 1; }
      if (!sees && c.saw > 0) { c.saw -= dt * 0.7; if (c.saw <= 0) { c.saw = 0; c.told = false; } }
      for (const o of this.obstacles) {
        const ox = o.x - c.x, oz = o.z - c.z, of = ox * hx + oz * hz;
        if (of <= 0) {
          // (somebody right beside it, walking round it: it doesn't pull off along them, nor swing its tail into them)
          if (o.r < 0.5 && c.v < 2.5 && c.kept < KEPT && of > -L / 2 - 0.5 && Math.abs(oz * hx - ox * hz) < W / 2 + 0.75 && Math.abs(o.y - c.y) < 3) flank = true;
          continue;
        }
        const aside = oz * hx - ox * hz, off = Math.abs(aside), mine = o.vx !== undefined, reach = W / 2 + o.r + (o.r < 0.5 ? wary : 0);
        if (off >= reach || Math.abs(o.y - c.y) >= 3) continue;
        const g = of - L / 2 - o.r, vl = mine ? Math.max(0, o.vx! * hx + o.vz! * hz) : 0;
        if (vl > 1) {
          // the player, driving along: overtaking, alongside, cutting in, or ahead. What moves is never a wall to them:
          // they brake for it as anyone does, and it's gone from there by the time they are
          const near = g < 1.2 + 0.1 * c.v, clear = off > reach - ROOM;
          if (g < 9 + c.v * c.v / 10 || g < 8 + c.v * 2.2) {
            let b = follow(c.v, g, vl, c, who.still);
            // (still beside them, or already pulling away: they lift off and let the gap open)
            if (near && clear) b = b > -LET_IN ? b : -LET_IN;
            else if (vl >= c.v - 0.5) b = b > -MADE_WAY ? b : -MADE_WAY;
            // (its brake lights hard on: they don't wait to see it close up, they brake for where it'll stop)
            if (!clear && this.yourStop > 3) {
              const left = g - 1.6 + vl * vl / (2 * this.yourStop), hard = c.v * c.v / (2 * (left > 0.5 ? left : 0.5));
              if (hard > 2) b = Math.min(b, -(hard < 9 ? hard : 9));
            }
            brake = Math.min(brake, b);
            // (right up behind it, and it's slower: down to its speed as fast as brakes go, not to nothing)
            if (!clear && g > -1.5 && g < 0.9) { wall = Math.min(wall, vl * dt); pace = vl * dt; }
            if (g < yours) yours = g;
          }
        } else if (g < 9 + c.v * c.v / 10) {
          brake = Math.min(brake, follow(c.v, g, 0, c, 1.5));
          wall = Math.min(wall, g - 0.9);
          if (mine && g < yours) yours = g;
        }
        // (only just in its way: there's room in the lane to go by, if they move over a little in good time)
        const need = reach + 0.12 - off;
        if (need < 0.8 && g > -1 && g < 45 && Math.abs(need) > Math.abs(dodge)) dodge = aside > 0 ? -need : need;
      }
      if (flank) { brake = Math.min(brake, -c.accel - 1.5); wall = Math.min(wall, 0.4); c.kept += dt; } else if (c.kept > 0) c.kept = Math.max(0, c.kept - dt);
      if (yours < 30) { this.behindYou(c, yours, v0, dt); if (c.v < v0 * 0.9 && you.v < v0 * 0.85) c.stuck += dt * 2; } else if (this.you.on && c.ire > 0 && !leader) c.ire = 0;
    }
    c.dodge = dodge;

    // anything else across its way (at junctions, mostly)
    {
      const look = 14 + c.v * c.v / 5, most = p.nodes === null || look > 80 ? 6400 : look * look, cars = this.cars, xs = this.xs, zs = this.zs, cx = c.x, cz = c.z;
      // (going round a turn it looks along its curve some twenty times a second: what it found is kept for the steps between)
      // (and coming up to one it has its turn at, from as far off as it could still pull up)
      const curving = c.turning || (c.jn !== null && c.left < look && c.fit!.way.length > 4), again = curving && (dt > 0.04 || (this.step + c.uid) % (dt < 0.02 ? 3 : 2) === 0);
      if (again || !curving) { c.curveB = 0; c.curveRoom = Infinity; c.curveHeld = false; }
      // (most are nowhere near: who might be is gone into now and then)
      const near = this.byMe, to = c.slot * this.max + this.byMeN[c.slot]!;
      for (let n = c.slot * this.max; n < to; n++) {
        const k = near[n]!, rx = xs[k]! - cx, rz = zs[k]! - cz, far = rx * rx + rz * rz;
        if (far > most) continue;
        const o = cars[k]!;
        if (!o.alive || o === c) continue;
        const same = o.path === p && o.dir === c.dir;
        if (same && !c.turning && !o.turning) continue;
        if (Math.abs(o.y - c.y) > 3) continue;
        const dot = hx * o.hx + hz * o.hz, ol = o.kind.length, ow = o.kind.width;
        if (p.nodes === null && !same && !c.turning && dot > -0.75 && dot < 0.75 && !(jn && (o.jn === jn || (o.link && o.link.junction === jn)))) {
          // (roads that come as a graph only cross at its junctions, where that's seen to) their ways cross: whoever has the bigger road goes first, or whoever gets there first
          const cr = hx * o.hz - hz * o.hx, mine = (rx * o.hz - rz * o.hx) / cr - (L + ow) / 2 - 0.3, b = (rx * hz - rz * hx) / cr, its = b - (ol + W) / 2 - 0.3;
          if (mine > stop + 1 && mine < look && b + (ol + W) / 2 > 0 && its < 15 + o.v * 5) {
            const tm = mine / Math.max(c.v, 2), to = its / Math.max(o.v, 2);
            // (and nobody goes in without room to come out the other side)
            const jam = leader !== null && leader.v < 1.5 && gap < mine + L + ow + 1.5;
            const first = o.pri > c.pri || (o.pri === c.pri && (to < tm || (to === tm && o.keen > c.keen)));
            if (o.v > 0.5 ? its < -0.5 || (pushing ? to < 1.5 : first && to < tm + 3 + (L + ow + 2) / Math.max(c.v, 3)) : jam || (its < -0.5 && !pushing)) {
              brake = Math.min(brake, follow(c.v, mine - 1.2, 0, c, 0.5));
              room = Math.min(room, mine - 1);
              held = true;
            }
          }
        }
        if (far > look * look) continue;
        // (both with their turn at the junction and coming out into the same lane, from two roads: the one with further to
        // go falls in behind the other, as if they were in one lane already)
        if (c.jf !== null && o.jf !== null && c.jn === o.jn && c.jf !== o.jf && (o.path !== p || (c.turning && o.turning)) && intoOne(c.jf, o.jf) && !(pushing && o.v < 0.3)) {
          // (one's turn may come out further along than the other's: how far each has to go to the same place)
          const mine = toOut(c, c.jf), its = toOut(o, o.jf) + (c.jf.entry - o.jf.entry) * c.jf.dir, half = (L + o.kind.length) / 2;
          if (mine > its || (mine === its && c.uid > o.uid)) {
            // (still beside it: it drops back in good time, before the two lanes are one)
            const g = mine - its - half, dv = c.v - o.v + 0.8, need = dv > 0 ? dv * dv / (2 * Math.max(0.5, g)) : 0, b = Math.min(follow(c.v, g > 0.3 ? g : 0.3, o.v, c), g < 1 ? -Math.min(EASY, 1 + need) : -need);
            brake = Math.min(brake, b > -BESIDE ? b : -BESIDE); held = true;
          } else continue;
        }
        // (going round a turn, its nose doesn't point where it's going: it looks along the curve, for where they'll both be)
        if (curving && !o.wreck) {
          if (!again) continue;
          const behind = rx * hx + rz * hz > 0 && rx * o.hx + rz * o.hz > 0 && dot > 0.6;
          if (pushing && o.v < 0.3 && !behind) continue;
          const g = this.round(c, o, stop);
          if (g === Infinity) continue;
          const vl = dot > 0.5 ? o.v * dot : 0, dv = c.v > vl ? c.v - vl : 0, need = 0.6 * dv * c.v / Math.max(0.5, g - 1.2); // (`g` is how far on they'd meet, with the other moving too)
          const b = Math.min(follow(c.v, g, vl, c, 0.4), need > 1.5 ? -need : 0);
          // (firmly, not on the brakes with both feet; but as hard as it takes, if that wouldn't stop it short)
          const least = Math.max(BESIDE, Math.min(HARD, need));
          c.curveB = Math.min(c.curveB, THERE || b > -least ? b : -least);
          if (THERE && (o.v < 1 || dot < 0.5)) c.curveRoom = Math.min(c.curveRoom, g);
          if (!behind) c.curveHeld = true;
          continue;
        }
        const f = rx * hx + rz * hz;
        if (f <= 0 || (dot < -0.35 && !o.turning && !o.wreck)) continue;
        const aside = rz * hx - rx * hz, going = o.v * (o.hz * hx - o.hx * hz);
        // (one coming the other way along this road, only just in from its turn: once it's in its own lane its tail is swinging clear)
        if (dot < -0.35 && !o.wreck && o.path === p && o.dir !== c.dir && Math.abs(aside) > (W + ow) / 2 + 0.1) continue;
        const ad = Math.abs(dot);
        const wide = (W + ad * ow + (1 - ad) * ol) / 2 + (slim || ow < 1 || dot > 0.9 ? 0.05 : 0.25);
        if (Math.abs(aside) > wide) continue;
        const g = f - (L + ad * ol + (1 - ad) * ow) / 2;
        if (g < -1.5) continue;
        // (both in the junction, on ways through it that keep clear of each other: neither's nose points where it's going)
        if (c.jf !== null && o.jf !== null && c.jn === o.jn && o.v > 0.5 && !crossing(c.jf, o.jf)) continue;
        // (on its way off to the side, and gone from in front by the time this one's there: turning off, or going by across)
        if (aside * going > 0 && Math.abs(aside) + Math.abs(going) * Math.max(0, g) / Math.max(1, c.v - o.v * dot) > wide + 0.1) continue;
        // (a jam of stopped traffic across its way, two turning nose to nose, or one in the way that's
        // waiting for this one to clear the junction: in the end it goes through)
        if (pushing && !o.wreck && o.v < 0.3 && (ad < 0.75 || dot < 0 || (c.jn !== null && o.jn !== c.jn && o.link !== null && o.link.junction === c.jn))) continue;
        brake = Math.min(brake, follow(c.v, g, dot > 0 ? o.v * dot : 0, c));
        if (dot <= 0.7 || o.v < 1) room = Math.min(room, g - 0.3);
        held = true;
      }
      if (curving) {
        brake = Math.min(brake, c.curveB); room = Math.min(room, c.curveRoom);
        if (c.curveHeld) held = true;
        c.curveRoom -= c.v * dt;
      }
    }
    if (held && c.v < 0.5) {
      c.wait += dt;
      if (c.wait > c.patience) {
        // (in a knot with others in the middle of a junction, where nobody can go without going through somebody: out of
        // sight, it's simply gone, and the rest untangle)
        if (c.turning && c.jn !== null && !c.held && !c.job && c.solid < 0 && !c.wreck && !c.kerb && (d2 > KNOT_FAR * KNOT_FAR || (this.viewing && d2 > KNOT_NEAR * KNOT_NEAR && !this.inView(c)))) { this.remove(c); return; }
        c.wait = 0; c.push = 4;
      }
    } else if (c.wait > 0) c.wait = Math.max(0, c.wait - dt * 0.5);

    if (c.job) this.onErrand(c);
    // a bus's stops
    if (c.kerb || c.errand) {
      if (c.halt === 0 && c.kerb && p.road.kind === "main" && !c.turning) {
        c.stopIn -= c.v * dt;
        if (c.stopIn <= 0 && toTurn > 60 && c.v > 6) c.halt = 1;
      } else if (c.halt === 1 && c.v <= 0) {
        c.halt = 2;
        if (c.kerb) c.dwell = 6;
      } else if (c.halt === 2) {
        c.dwell -= dt;
        if (c.dwell <= 0) { c.halt = 0; c.errand = false; c.stopIn = 180 + this.random() * 320; }
      }
    }

    // speed up or slow down, and go: the driver's foot moves gradually (glide.ts), so nothing about its speed is sudden
    const r = c.v / v0, fast = c.v - v0;
    // (faster than it should be going by now, it comes down to it promptly: a turn or a bend is met at its speed, not a little over)
    let free = c.accel * (1 - r * r * r * r);
    if (fast > 0 && free > -2.5 * fast) free = -2.5 * fast;
    // (coming down to a lower speed, for a turn or a slower road: no harder than is comfortable,
    // unless it's far too fast for what it's only now found is coming)
    const floor = r > 1.3 ? -FIRM : -EASE;
    let want = (free < floor ? floor : free) + brake;
    if (c.halt === 1) want = Math.min(want, c.job ? c.job.brake : -1.5);
    // (held: pulling up firmly where it is, and staying)
    if (c.held) want = Math.min(want, -c.accel - Math.min(6, 2.5 + c.v));
    want = want < -HARD ? -HARD : want;
    // (hardly moving, and no reason to go on: it stops, rather than creep after the one ahead for ever)
    if (c.v > 0 && c.v < 0.12 && want < 0.15 && want > -0.5 && c.acc < 0.1) want = -0.5;
    // (stood waiting, they pull away a moment after they can: a queue at a green light goes one by one)
    if (c.v < 0.05) {
      c.stood += dt;
      if (want < 0.15) { c.set = true; if (c.go > 0) c.go = 0; }
      else if (c.set) { c.set = false; this.offAgain(c, leader !== null || (st !== null && !st.via)); }
      if (c.go > 0) { c.go -= dt; if (c.go < 0.3) c.doze = 0; want = -0.5; }
    } else if (c.stood > 0) { c.stood = 0; c.go = 0; c.doze = 0; c.set = false; }
    // (made to stand on the brakes, they let whoever it was know)
    if (want < -FIRM && !c.firm && c.v > 4 && foot > -FIRM && luck(who) < 0.25 + 0.5 * who.horn) this.hoot(c, 0.3 + luck(who) * 0.6);
    // (and while it's still easing off from it)
    c.firm = want < -FIRM || (c.firm && c.acc < -FIRM);
    c.clear = brake > -0.2 && !halted && !held && gap > 20 + c.v * 2;
    // (the traffic's suddenly slowing: some put their hazard lights on, for those behind)
    if (c.hazard > 0) c.hazard -= dt;
    else if (want < -3.6 && c.v > 12 && who.hazards === 1 && leader) c.hazard = 3.5 + luck(who) * 3;
    // (for the player on foot the brakes come on as fast as a foot goes down, not all at once: its nose dips, it bites, and it eases off as it stops)
    let acc = foot < 0 && foot <= brake ? easeAcc(c.acc, want, c.v, dt, STAMP, short) : easeAcc(c.acc, want, c.v, dt);
    let v = c.halt === 2 ? 0 : Math.max(0, c.v + acc * dt), move = v * dt;
    // (out of room: it stands on the brakes, and stops dead only where even that would take it into the
    // player, or what they drive; another vehicle it may brush, which is less to see than a car stopped as by a wall)
    if (wall < room) room = wall;
    if (move > room) {
      const least = Math.max(0, c.v - Math.min(PANIC, 4 + c.v * 1.5) * dt) * dt, most = pace > 0 ? least : wall + SLACK;
      move = Math.max(0, room, least < most ? least : most);
      v = move / dt; acc = Math.max(-PANIC, (v - c.v) / dt); c.firm = true;
    }
    c.acc = v > 0 || acc > 0 ? acc : 0;
    // (the brake lamps: on when the driver brakes, or holds it still; off again when they pull away or ease off)
    c.braking = c.braking ? acc < -0.25 || (c.v < 0.3 && acc < 0.3) : acc < -0.7;
    // the indicator: before a turn till it's round (from further off for one back through a median);
    // for a lane change; and a bus's as it pulls in to its stop and out again
    {
      // (part-way across to another lane, or in to its stop or out, that move's own till it's there)
      // (those who signal late do that for a turn too: nobody turns without)
      const kerb = c.kerb || c.errand || c.offTo !== 0;
      const turn = c.turning ? c.turnInd : c.sig === 2 || c.halt || (kerb && (c.su < 1 || c.offTo !== 0)) ? 0 : link && toTurn < (link.round ? 70 : who.signals === SIGNALS ? 45 : 16) && c.fit!.ind !== 0 ? c.fit!.ind : c.want && c.gap < 80 ? 1 : 0;
      c.ind = turn !== 0 ? turn : c.sig ? (shows(c) ? c.sigInd : 0) : !kerb ? (c.hazard > 0 ? 2 : 0)
        : c.halt === 1 ? (c.errand ? 2 : -1) : c.halt === 2 ? (c.dwell < 1.5 ? 1 : c.errand ? 2 : 0) : c.su < 1 || c.offTo !== 0 ? 1 : 0;
    }
    c.v = v;

    // across its lane (a scooter weaves, or rides the lane's edge past a queue; a bus hugs the kerb at
    // a stop): by the metres it goes forward, never by the clock, so the slower it goes the less it
    // moves sideways, and standing it doesn't at all
    const y = c.y, right = p.twoWay ? c.dir : 1;
    if (slim) {
      c.phase += dt * c.sway;
      const to = c.filter ? (c.lane + 1 < p.lanes ? p.laneW / 2 : c.lane > 0 ? -p.laneW / 2 : p.laneW / 2 - 0.3) : Math.sin(c.phase) * 0.26 * p.laneW;
      // (it leans towards where it means to be: that eased too, so a change of mind isn't a twitch)
      c.offTo += (to - c.offTo) * (1 - Math.exp(-dt * 1.5));
      const k = 1 / Math.max(4, v);
      c.lean += (k * k * (c.offTo - c.off) - 2 * k * c.lean) * move;
      c.off += c.lean * move;
    } else {
      if (c.kerb || c.halt || (c.offTo !== 0 && c.sig === 0)) { const to = !c.halt ? 0 : c.offTo !== 0 ? c.offTo : Math.max(0, p.laneW / 2 - W / 2 - 0.15 - Math.max(0, c.way * 0.5 + 0.1)); if (to !== c.offTo) aim(c, to); }
      if (c.su < 1) {
        // (by the metres it goes; but the faster it's going for the move it began, the less of it for
        // each metre, so that however it speeds up on the way the move never takes much less time)
        const x = v / (c.run * c.quick);
        c.per = 1 / (c.run * Math.sqrt(1 + x * x));
        let du = move * c.per;
        // (stood part-way across with no room to go on: after a while it edges the rest of the way, slowly;
        // and leaves off as gradually when it can drive again)
        if (v < 0.2 && over) { if (c.jam < 5.5) c.jam += dt; } else if (c.jam > 0) c.jam = Math.max(0, c.jam - dt * 4);
        if (c.jam > 3) du += dt * (c.jam - 3) * 0.16 / c.run;
        c.su += du;
        if (c.su >= 1) { c.su = 1; c.off = c.offTo; c.lean = 0; }
        else { c.off = c.offTo + sweepAt(c.sw, c.su); c.lean = sweepSlope(c.sw, c.su) * c.per; }
      } else if (c.jam > 0) c.jam = 0;
    }
    // (a hair's breadth of creeping isn't enough to tell which way it leans)
    if (!slim && move > 2e-3) this.wander(c, p, move, v, link !== null && link.straight <= 0.75 && toTurn < 25);
    const lat0 = c.lat, off = c.off + c.way;
    c.lat = mid + right * off;
    span(c, mid);
    // (standing, and not edging across: it's where it was)
    let stay = move === 0 && c.lat === lat0;
    // (what of its going is forwards, moving across as it is; and which way its nose points for that)
    const tilt = c.lean + c.wayLean, lean = tilt > 0.8 ? 0.8 : tilt < -0.8 ? -0.8 : tilt, fwd = lean !== 0 ? Math.sqrt(1 - lean * lean) : 1;
    if (c.turning) {
      // (metres along the curve its lane's middle takes: out from that, it has further to go round, or less far)
      let go = move * fwd;
      if (off !== 0) { const k = 1 - bendCurve(c.curve, c.tu) * off; go /= k > 0.5 ? k : 0.5; }
      const u = bendStep(c.curve, c.tu, go);
      c.tg += go;
      if (u < 1) {
        c.tu = u;
        bendAt(c.curve, u);
        const tl = Math.sqrt(BTX * BTX + BTZ * BTZ) || 1, tx = BTX / tl, tz = BTZ / tl;
        // (to the right of the curve as of a lane's middle; its nose turned by how it's moving across)
        c.x = BX - tz * off; c.z = BZ + tx * off;
        c.hx = tx * fwd - tz * lean; c.hz = tz * fwd + tx * lean;
        c.s = c.entry - c.dir * Math.max(0, c.turnL - c.tg);
        c.y = this.ground(p, c.x, c.z, c.y0 + (c.y1 - c.y0) * u);
        if (move > 0.02) c.slope += ((c.y - y) / move - c.slope) * 0.3;
        return;
      }
      // (round: what's left of this step carries on along the road)
      c.turning = false;
      c.through = null;
      this.leave(c);
      c.s = c.entry + c.dir * bendOver(c.curve, u) / c.gear;
      move = 0;
      stay = false;
    }
    if (stay) {
      // (only the ground under it may have changed)
      if (!p.own) c.y = this.ground(p, c.x, c.z, c.y);
    } else {
      // (as far along the road as takes it that far over the ground)
      c.s += c.dir * move * fwd / c.gear;
      c.seg = pose(p, c.s, c.lat, c.seg);
      c.gear = OGO; c.bend = OCV * c.dir;
      c.x = OX; c.z = OZ;
      // (its nose: along the road, turned by how it's moving across it)
      const tx = OTX * c.dir, tz = OTZ * c.dir;
      c.hx = tx * fwd - tz * lean; c.hz = tz * fwd + tx * lean;
      c.y = this.ground(p, OX, OZ, OY);
      if (p.own) c.slope = OSL * c.dir; else if (move > 0.02) c.slope += ((c.y - y) / move - c.slope) * 0.3;
    }

    // the end of the road
    toTurn = (end - c.s) * c.dir - (c.link ? c.lead : 0);
    if (toTurn <= 0) {
      // (a road that comes as a graph may be a piece only a few metres long: come off a turn already at its
      // end, it chooses where next there and then)
      if (!c.link && c.plan === 0 && p.nodes) this.decide(c);
      if (c.link) this.turn(c, c.link); else this.remove(c);
    }
  }

  /**
   * Changing lane, as a calm driver does: the indicator first, for a second and a half or so; then
   * the mirror, and if there's a gap, across along an S (glide.ts) over three to five seconds' worth of
   * road; the indicator off a moment after it's there. If the gap closes when it's only just started
   * across it comes back, as smoothly. It moves over to get by something slow, to go round something standing
   * in its lane (`standing` metres ahead; Infinity: nothing is), to be in the lane its turn is made
   * from, or because it's been hooted at.
   */
  private lanes(c: Car, dt: number, standing: number, link: Link | null, toTurn: number): void {
    const p = c.path!;
    if (c.sig === 0) {
      if (c.su < 1 || c.turning || c.kerb || c.halt || c.u || c.want) return;
      let to = -1, why = 0;
      if (c.need >= 0 && c.lane !== c.need) {
        if (c.need >= p.lanes) c.need = -1;
        else if (toTurn > 25) { to = c.lane + (c.need > c.lane ? 1 : -1); why = 2; }
        // (it can't get over in time)
        else this.goOn(c);
      } else if (!(link !== null && (link.straight <= 0.75 || link.fork !== 0) && toTurn < 80)) {
        const round = standing < ROUND_IN + c.v * ROUND_SECS;
        if (!round && c.cool > 0) return;
        const past = c.stuck > c.who.patience * (1.15 - 0.3 * this.haste);
        if (!round && !past && c.fancy < 0) return;
        if (!round && past) c.stuck = Math.min(1, c.who.patience * 0.5);
        // (a lane that's free now, the inside one first; round something standing, failing that, the first there is: it'll wait for its gap)
        if (round || past) for (let k = -1; k <= 1; k += 2) {
          const lane = c.lane + k;
          if (lane < 0 || lane >= p.lanes) continue;
          // (only for something gained by it: MOBIL's first rule. Its second, what it costs the ones behind, is in the gap they want)
          if (this.clearLane(c, lane, false) && (round || this.paceIn(c, lane) > this.paceIn(c, c.lane) + 1)) { to = lane; break; }
          if (round && to < 0) to = lane;
        }
        // (or for nothing but that it's where they'd sooner be, if it's no slower)
        if (to < 0 && c.fancy >= 0) {
          if (c.fancy < p.lanes && c.fancy !== c.lane && this.clearLane(c, c.fancy, false) && this.paceIn(c, c.fancy) > Math.min(c.v, this.paceIn(c, c.lane)) - 0.5) to = c.fancy;
          c.fancy = -1;
        }
        why = round ? 1 : 0;
      }
      if (to < 0) return;
      // (nor for a lane that's no quicker, with a red light just ahead or hardly moving: it would only stand across both)
      if (why === 0 && (c.v < 3 || this.redIn(c) < 25 + laneRun(c.v, p.laneW))) return;
      // (nor with a turn the other way coming up before it'd be over: it'd be signalling one way and going the other)
      if (why === 0 && this.crosses(c, to > c.lane ? -1 : 1, toTurn, c.who.notice)) return;
      c.sig = 1; c.sigT = 0; c.sigLane = to; c.sigWhy = why;
      c.sigInd = to > c.lane ? -1 : 1;
      return;
    }
    c.sigT += dt;
    if (c.sig === 1) {
      const to = c.sigLane;
      // (the indicator's still showing something else, a turn: it's signalled this only from when it shows this)
      if (c.ind !== (shows(c) ? c.sigInd : 0) && c.ind !== 2 && c.sigT > dt) { if (c.sigWhy === 0 || c.sigWhy === 3) { c.sig = 0; return; } c.sigT = 0; }
      // (no longer wanted: its road has changed under it, it's turning off, or it's given its turn up)
      if (to >= p.lanes || to === c.lane || c.u || c.want || (c.sigWhy === 2 ? c.need < 0 : link !== null && (link.straight <= 0.75 || link.fork !== 0) && toTurn < 50)) { c.sig = 0; return; }
      // (it hasn't got over in time for its turn)
      if (c.sigWhy === 2 && toTurn <= 25 && !c.turning) { c.sig = 0; this.goOn(c); return; }
      if ((c.sigWhy === 0 || c.sigWhy === 3) && this.crosses(c, c.sigInd, toTurn, 0)) { c.sig = 0; return; }
      if (c.turning || c.sigT < (c.sigWhy === 3 ? Math.max(1.6, c.who.notice) : c.who.notice)) return;
      // the mirror once more: a gap in that lane, and room ahead to swing out
      if (this.clearLane(c, to, false) && standing > 0.8 + 0.62 * laneRun(c.v, p.laneW) && this.redIn(c) > laneRun(c.v, p.laneW) + 1) {
        // (a gap they could have taken: some dither, and let it go by)
        if (c.sigWhy !== 1 && c.sigWhy !== 3 && luck(c.who) < c.who.dither) { c.sigT = c.who.notice - 0.8 - luck(c.who); return; }
        const mid = p.offset(c.dir, to);
        c.sigLane = c.lane;
        c.lane = to;
        c.off = (c.lat - mid) * (p.twoWay ? c.dir : 1) - c.way;
        aim(c, 0);
        span(c, mid);
        c.sig = 2; c.sigT = 0;
        if (c.sigWhy === 3) { c.cool = Math.max(c.cool, YIELD_STAY); c.stuck = 0; }
        c.waver = c.sigWhy === 0 && luck(c.who) < c.who.dither * 0.35;
        if (link) this.foresee(c, link);
      } else if (c.sigT > (c.sigWhy === 1 ? 40 : c.sigWhy === 2 ? 15 : c.sigWhy === 3 ? YIELD_WAIT : 7)) { c.sig = 0; c.stuck = 0; }
      // (it has to get over, and there's no gap in that lane: somebody in it lets it in)
      else if (c.sigWhy === 3 && c.sigT > 5 && c.lane > 0 && c.lane + 1 < p.lanes && this.clearLane(c, 2 * c.lane - to, false)) {
        // (making way, and it's the other side that's free: the indicator over to that one, and shown as long)
        c.sigLane = 2 * c.lane - to; c.sigInd = c.sigInd > 0 ? -1 : 1; c.sigT = 0;
      } else if (c.sigWhy !== 0 && c.sigT > 2.5 && (c.v < 8 || c.sigWhy === 3) && ((this.step + c.uid) & 31) === 0) this.ask(c, to);
      return;
    }
    if (c.sig === 2) {
      if (c.su >= 1) { c.sig = 3; c.sigT = 0; }
      // (the gap's closing and it's only just started across: back to its own lane, the indicator off.
      // Further over than that, or going slowly, it carries on: whoever's behind sees it coming in.)
      // (Or they've thought better of it.)
      else if (c.su < 0.3 && c.v > 4 && !c.turning && c.sigLane < p.lanes && ((c.waver && c.su > 0.12) || !this.clearLane(c, c.lane, true))) {
        const back = c.sigLane, mid = p.offset(c.dir, back);
        c.sigLane = c.lane;
        c.lane = back;
        c.off = (c.lat - mid) * (p.twoWay ? c.dir : 1) - c.way;
        aim(c, 0, !c.waver);
        span(c, mid);
        c.sig = 0; c.stuck = 0; c.waver = false; c.cool = 3 + luck(c.who) * 5;
        if (link) this.foresee(c, link);
      }
      return;
    }
    if (c.sigT > SIGNAL_ON) c.sig = 0;
  }

  /** Moving over to that side (−1 right, 1 left) from `wait` s from now: would it still be at it when it's to turn off the other way? */
  private crosses(c: Car, side: number, toTurn: number, wait: number): boolean {
    const turn = c.link !== null && c.fit !== null ? c.fit.ind : 0;
    return turn !== 0 && turn !== side && toTurn < c.v * (wait + 1) + 1.35 * laneRun(c.v, c.path!.laneW);
  }

  /** Waiting to come over into that lane: the first in it with the room to ease off for it does, if they're the sort to. */
  private ask(c: Car, lane: number): void {
    const p = c.path!, lat = p.offset(c.dir, lane), h = c.kind.width / 2;
    let who: Car | null = null, near = 90;
    for (const o of p.cars) {
      if (o === c || o.dir !== c.dir || o.lo > lat + h || o.hi < lat - h) continue;
      if (o.lets === c) return;
      const g = (c.s - o.s) * c.dir - (c.kind.length + o.kind.length) / 2, dv = o.v - c.v;
      if (g > 4 && g < near && (dv <= 0 || dv * dv < 3.6 * (g - 3)) && !o.turning && !o.lets && !o.wreck && !o.halt && o.sig === 0 && o.kind.width >= 1) { near = g; who = o; }
    }
    if (who && luck(who.who) > 0.25 + 0.6 * who.who.bold) { who.lets = c; who.letT = 9; }
  }

  /** how far on the line of a light that isn't green is, m (Infinity: there's none ahead on this road) */
  private redIn(c: Car): number {
    const st = c.path!.stops[c.dir > 0 ? 1 : 0];
    if (!st || lightAt(st.signal.cycle, st.phase, this.lights) === "green") return Infinity;
    const d = (st.s - c.s) * c.dir - c.kind.length / 2;
    return d < -1 ? Infinity : d;
  }

  /**
   * Is there room in that lane of its road to move over into it: nobody alongside, nobody coming up
   * fast behind, nobody close in front? (`tight`: only whether someone's right there or about to
   * be, which is what makes a driver give the move up.)
   */
  private clearLane(c: Car, lane: number, tight: boolean): boolean {
    const p = c.path!, lat = p.offset(c.dir, lane), h = c.kind.width / 2 + 0.2;
    // (making way for somebody flashing at them, they take a smaller gap the longer they've waited for one)
    const k = c.who.nerve * (c.sig === 1 && c.sigWhy === 3 ? Math.max(0.5, 1 - 0.07 * c.sigT) : 1);
    for (const o of p.cars) {
      if (o === c || o.dir !== c.dir || o.lo > lat + h || o.hi < lat - h) continue;
      if (!roomBy(c, (o.s - c.s) * c.dir, (c.kind.length + o.kind.length) / 2, o.v, o.lets === c ? k * 0.4 : k, tight, p.laneW)) return false;
    }
    // (near either end of this road: nor anybody's who's on the one before or the next, as they see them from the wheel)
    if (c.s < 40 || p.len - c.s < 40) {
      const near = this.byMe, end = c.slot * this.max + this.byMeN[c.slot]!, over = (lat - c.lat) * (p.twoWay ? c.dir : 1);
      for (let n = c.slot * this.max; n < end; n++) {
        const o = this.cars[near[n]!]!;
        if (!o.alive || o.path === p || o.hx * c.hx + o.hz * c.hz < 0.7 || Math.abs(o.y - c.y) > 3) continue;
        const rx = o.x - c.x, rz = o.z - c.z;
        if (Math.abs(rz * c.hx - rx * c.hz - over) < h + o.kind.width / 2 && !roomBy(c, rx * c.hx + rz * c.hz, (c.kind.length + o.kind.length) / 2, o.v, k, tight, p.laneW)) return false;
      }
    }
    // (nor the player's: where it is as they see it from the wheel, the road running on the way they're going)
    const y = this.you;
    if (y.on && Math.abs(y.y - c.y) < 3) {
      const rx = y.x - c.x, rz = y.z - c.z, ds = rx * c.hx + rz * c.hz;
      if (ds > -90 && ds < 90 && Math.abs(rz * c.hx - rx * c.hz - (lat - c.lat) * (p.twoWay ? c.dir : 1)) < h + y.wide + 0.3) {
        const v = y.vx * c.hx + y.vz * c.hz;
        if (v > -2 && !roomBy(c, ds, c.kind.length / 2 + y.half, v > 0 ? v : 0, k > 0.8 ? k : 0.8, tight, p.laneW)) return false;
      }
    }
    return true;
  }

  /** How fast the traffic just ahead in a lane of its road goes, m/s (what it would go itself, with nobody there). */
  private paceIn(c: Car, lane: number): number {
    const p = c.path!, lat = p.offset(c.dir, lane), h = c.kind.width / 2 + 0.2, far = 25 + c.v * 2;
    let v = p.road.speed * c.kind.speed * c.keen, near = far;
    for (const o of p.cars) {
      if (o === c || o.dir !== c.dir || o.lo > lat + h || o.hi < lat - h) continue;
      const ds = (o.s - c.s) * c.dir;
      if (ds > 0 && ds < near) { near = ds; if (o.v < v) v = o.v; }
    }
    return v;
  }

  // ---- being human -------------------------------------------------------------------------------

  /** What's on a driver's mind, every half second or so: a camera ahead, their phone, which lane they'd like, a shop they mean to stop at. */
  private ponder(c: Car): void {
    const d = c.who, p = c.path!, each = 0.4 + luck(d) * 0.2, kind = p.road.kind;
    c.think = each;
    if (c.cool > 0) c.cool -= each;
    if (d.cameras === 1 && this.cameras.length > 0 && c.camera === Infinity) {
      for (const k of this.cameras) {
        const rx = k.x - c.x, rz = k.z - c.z, f = rx * c.hx + rz * c.hz;
        if (f <= 0 || f > CAM_SEE || Math.abs(rz * c.hx - rx * c.hz) > CAM_ASIDE || k.dirX * c.hx + k.dirZ * c.hz < 0.7) continue;
        if (f < c.camera) { c.camera = f; c.camLimit = k.limit / 3.6; }
      }
    }
    if (c.busy <= 0 && c.v > 5 && luck(d) < d.phone * 0.03 * each) c.busy = 3 + luck(d) * 5;
    if (c.turning || c.sig || c.su < 1 || c.kerb || c.halt || c.u || c.want || c.held || c.kind.width < 1) return;
    // the lane they'd like: thought of now and then, on a road that goes along
    if (p.lanes > 1 && c.v > 8 && c.fancy < 0 && c.need < 0 && c.cool <= 0 && luck(d) < 0.05 * each) {
      const like = laneLiked(d, p.lanes, 0.5);
      if (like !== c.lane) c.fancy = c.lane + (like > c.lane ? 1 : -1);
    }
    // a moment at the side, hazard lights on: a shop, a fare. On a straight stretch in the kerb lane, away from
    // junctions and lights; and on a road of one lane, only with nobody behind them
    let calls = 1;
    if (!c.job && kind !== "highway" && kind !== "track" && c.lane === p.lanes - 1 && c.v > 6 && p.bends === null && luck(d) < (c.kind.category === "taxi" ? 0.015 : 0.005) * each * (calls = this.stopsBy?.(c.x, c.z) ?? 1)) {
      const to = c.dir > 0 ? p.len - c.s : c.s, from = p.len - to;
      if (to < 40 + c.v * c.v / 2.4 || from < 25 || this.redIn(c) < 90 || p.stops[c.dir > 0 ? 1 : 0] !== null) return;
      if (p.lanes < 2) for (const o of p.cars) if (o !== c && o.dir === c.dir) { const b = (c.s - o.s) * c.dir; if (b > 0 && b < 80) return; }
      c.errand = true; c.halt = 1; c.dwell = calls > 1 ? 45 + luck(d) * 70 : 9 + luck(d) * 20;
    }
  }

  /** Free to pull away again: how long till they do (as long as they take to react; longer, now and then, at a light they've stopped looking at). */
  private offAgain(c: Car, queue: boolean): void {
    const d = c.who;
    c.go = queue ? d.react * (0.65 + luck(d) * 0.55) : 0.15;
    c.doze = queue && c.stood > 5 && luck(d) < d.phone ? 3.5 + luck(d) * 4 : 0;
    c.go += c.doze;
  }

  /** Somebody new in front: cut in on close, a hot-headed one lets them know. */
  private joined(c: Car, o: Car, gap: number): void {
    if (c.ahead === 0 || c.v < 6 || gap > c.v * 0.6 || o.sig !== 2 || c.turning) return;
    const d = c.who;
    if (luck(d) < (0.15 + d.horn * 0.6) * (0.5 + this.haste * 0.5)) this.hoot(c, 0.25 + luck(d) * 0.5);
    else if (luck(d) < d.bold) c.flash = FLASHED;
  }

  /**
   * Behind another: sitting close to one that dawdles in the fast lane, flashing them to move over (the
   * easier going do; past a while, they're got round on the right: `lanes`), and hooting at one that
   * doesn't go at a green light, or stands in the only lane.
   */
  private behind(c: Car, o: Car, gap: number, v0: number, dt: number): void {
    const d = c.who;
    if (c.v < 0.3) {
      // (nor for ever at one who can't make up their mind to go at a junction)
      const j = o.link && o.link.junction, timid = gap < 6 && o.asked > 0 && this.clock - o.asked > 7 && j !== null && !j.lights;
      const asleep = o.doze > 0 && gap < 9, standing = timid || o.halt === 2 && o.errand && c.path!.lanes < 2;
      if (!asleep && !standing) { if (c.ire > 0) c.ire = 0; return; }
      c.ire += dt * (0.6 + d.horn * 0.8);
      if (c.ire < (asleep ? 1.4 : 3)) return;
      c.ire = 0;
      this.hoot(c, 0.3 + luck(d) * 0.6);
      if (asleep) { o.doze = 0; o.go = Math.min(o.go, 0.45 + luck(o.who) * 0.4); }
      else if (o.halt === 2 && o.dwell > 3.5) o.dwell = 2 + luck(o.who) * 1.5;
      return;
    }
    const pressing = d.bold > 0.6 && c.path!.lanes > 1 && c.lane === 0 && !c.turning && c.v > 8 && gap < 8 + c.v * 1.3 && o.v < v0 * 0.94 && o.clear;
    if (!pressing) { if (c.press > 0) c.press -= dt; return; }
    c.press = c.press < 9 ? c.press + dt : 9;
    if (c.press < 3 - this.haste || this.clock < c.flashNext) return;
    c.flash = FLASHED;
    c.flashNext = this.clock + 3.5 + luck(d) * 4;
    // (whoever's in front moves over when there's room, unless they're of a mind not to; or, hooted at too, gets a move on)
    if (c.press > 6 && luck(d) < 0.4 * d.horn) this.hoot(c, 0.3 + luck(d) * 0.4);
    if (o.sig === 0 && o.su >= 1 && !o.kerb && !o.halt && !o.held && !o.turning && o.need < 0 && !o.u && !o.want && o.kind.width >= 1 && luck(o.who) > 0.25 + o.who.bold * 0.45) {
      o.sig = 1; o.sigT = -o.who.react; o.sigLane = o.lane + 1; o.sigWhy = 3; o.sigInd = -1;
    } else if (o.hurry <= 0 && luck(o.who) < 0.4) o.hurry = HURRY * 0.7;
  }

  /** Behind the player: the same, the player being who they are. `g`: metres to them. */
  private behindYou(c: Car, g: number, v0: number, dt: number): void {
    const d = c.who, y = this.you;
    // (someone on foot, or stood still: patient, the calmer the longer)
    const dawdling = c.v < 0.5 ? g < 6 && !this.redNear(c) : y.on && g < 6 + c.v * 1.2 && y.v < v0 * 0.85;
    if (!dawdling) { if (c.ire > 0) c.ire = Math.max(0, c.ire - dt); return; }
    c.ire += dt * (0.4 + d.horn * (0.6 + 0.5 * this.haste));
    if (c.ire < 2.5) return;
    this.tellYou(c, 0.25 + luck(d) * (c.ire > 6 ? 1 : 0.5));
    c.ire = -1.5 - luck(d) * 5 * (1.2 - d.horn);
  }

  /** A driver lets the player know they're in the way: the horn by day; at night the headlamps, flashed twice. */
  private tellYou(c: Car, secs: number): void {
    if (lampDark() <= 0.3) { this.hoot(c, secs); return; }
    if (this.clock < c.flashNext) return;
    c.flash = FLASHED;
    c.flashNext = this.clock + 2;
  }

  /** Thanked by somebody they've stopped for: a flash of the lights back, or a touch of the horn. */
  greet(uid: number): void {
    const i = this.indexOf(uid);
    if (i >= 0) this.tellYou(this.cars[i]!, 0.12);
  }

  /** a light that isn't green just ahead */
  private redNear(c: Car): boolean {
    return this.redIn(c) < 40;
  }

  /** A driver sounds the horn (heard, if the player's near enough, and nobody else has just done it). */
  private hoot(c: Car, secs: number): void {
    if (this.clock - c.hooted < 3) return;
    c.hooted = this.clock;
    if (c.d2 > HOOT_FAR * HOOT_FAR || this.clock - this.hooted < HOOT_REST) return;
    this.hooted = this.clock;
    this.onHorn?.(c.x, c.z, secs);
  }

  /** Is the player's vehicle about to pass through the junction ahead of this one (coming from another way than its own)? */
  private youPass(c: Car, link: Link): boolean {
    const y = this.you, rx = link.ex - y.x, rz = link.ez - y.z, vx = y.vx / y.v, vz = y.vz / y.v, f = rx * vx + rz * vz;
    if (f < -(y.half + link.reach) || f > y.v * (2.6 - 1.4 * c.who.bold) + link.reach || Math.abs(rz * vx - rx * vz) > link.reach + 1 || Math.abs(y.y - c.y) > 3) return false;
    // (not one ahead of them or behind them on their own way in, nor going away from it the way they're going)
    return Math.abs((y.x - c.x) * c.hz - (y.z - c.z) * c.hx) > 3 || vx * c.hx + vz * c.hz < -0.5;
  }

  /**
   * Where in the lane it is, `move` metres further on: about the side its driver likes, cutting a bend
   * a little, giving room to whoever's alongside or something at the lane's edge; and wandering either
   * side of that, as people do. Never so far as to be over the lane's edge. All by the metre, never by
   * the clock: standing, it doesn't move.
   */
  private wander(c: Car, p: Path, move: number, v: number, turning: boolean): void {
    const d = c.who, half = p.laneW / 2 - c.kind.width / 2 - MARGIN, room = half > 0 ? half : 0;
    const quiet = c.halt !== 0 || c.offTo !== 0, corner = turning || (c.turning && c.turnInd !== 0);
    let to = 0;
    if (!quiet) {
      if (corner) to = d.side * 0.1;
      else {
        const cut = c.bend * v * v * 0.1 * d.cuts, side = d.side * 0.32 + c.shy;
        to = side + (cut > 0.35 ? 0.35 : cut < -0.35 ? -0.35 : cut) + c.dodge;
      }
      to = to > room ? room : to < -room ? -room : to;
    }
    const k = 1 / (v > 8 ? v * 1.1 : 8.8);
    const soon = k * 1.4 * move, take = soon < 1 ? soon : 1;
    c.aim += (to - c.aim) * take;
    c.atLean += (k * k * (c.aim - c.at) - 2 * k * c.atLean) * move;
    c.at += c.atLean * move;
    // (how much of that wandering there's room for: none of it ever takes it over the edge)
    const free = (room - Math.abs(to)) / DRIFT_MOST;
    let sway = quiet || corner ? 0.03 : d.wander * (c.busy > 0 ? 1.5 : 1);
    if (sway > free) sway = free > 0 ? free : 0;
    c.swayAim += (sway - c.swayAim) * take;
    c.swayLean += (k * k * (c.swayAim - c.sway0) - 2 * k * c.swayLean) * move;
    c.sway0 += c.swayLean * move;
    const was = c.way;
    c.way = c.at + c.sway0 * c.drift.on(move / ((v > 6 ? v : 6) * 3.2), d);
    c.wayLean = (c.way - was) / move;
  }

  /** It can't get to the lane its turn is made from in time: it goes straight on instead, where the road does. */
  private goOn(c: Car): void {
    const p = c.path!, e = c.dir > 0 ? 1 : 0, links = p.links[e];
    c.need = -1;
    // (hired, and only getting over early for a turn further on: its way on from here's as it was)
    if (!links || c.u || (c.job && c.link && c.link.straight > 0.75 && c.link.fork === 0)) return;
    for (const l of links) {
      if (l.straight <= 0.75 || l.fork !== 0) continue;
      // (its turn at the junction was for the way it's giving up: it asks again)
      if (c.jn) this.leave(c);
      c.asked = 0; c.next = null; c.cap = Infinity; c.cross = false;
      c.link = l;
      this.foresee(c, l);
      return;
    }
  }

  /** How likely it is to take a way on, seeing how it's made: next to never one too cramped to drive round, or one it's too fast to slow down for (doing `v`, with the road's end `far` off). */
  private weigh(p: Path, dir: number, l: Link, lane: number, other: number, v: number, far: number): number {
    const w = odds(l, lane, p, other), f = this.fitting(p, dir, l, lane, landing(l, lane));
    return f.tv < CRAMPED || v * v > f.tv * f.tv + 2 * SURE * Math.max(0, far - f.lead - EARLY) ? w * 1e-4 : w;
  }

  /** Near the end of its road: choose where to go on to. */
  private decide(c: Car): void {
    const p = c.path!, e = c.dir > 0 ? 1 : 0;
    const links = p.links[e] ?? (p.links[e] = this.linksFrom(p, e));
    // (turns are made from the lane on that side: from another, with road enough left to move over and
    // a way straight on if it can't, sometimes; without, hardly ever)
    const other = (e ? p.len - c.s : c.s) > 90 && links.some(l => l.straight > 0.75 && l.fork === 0) ? 0.22 + 0.3 * c.who.bold : 0.04;
    const far = e ? p.len - c.s : c.s;
    let total = 0;
    for (const l of links) total += this.weigh(p, c.dir, l, c.lane, other, c.v, far);
    // (the way on it chose before it got here, the piece being short)
    const next = c.next;
    c.next = null; c.cap = Infinity;
    // (heading for an opening further on, it takes the road that leads there)
    const via = c.want ? p.opens[e]?.find(a => a.u === c.want)?.via : null;
    const on = via ? links.find(l => l.path === via) : undefined;
    // (hired, it knows its way)
    const own = c.job ? c.job.pick(p, c.dir, c.s, links, this.paths, this.turnsAt) : null;
    if (c.want && !on) c.want = null;
    if (total > 0) {
      let at = this.random() * total;
      if (on) c.link = on;
      else if (own) c.link = own;
      else if (next && links.includes(next)) c.link = next;
      else for (const l of links) { at -= this.weigh(p, c.dir, l, c.lane, other, c.v, far); if (at < 0 || l === links[links.length - 1]) { c.link = l; break; } }
      const l = c.link!;
      c.plan = 1;
      c.need = l.fork !== 0 && p.lanes > 1 ? (l.fork > 0 ? p.lanes - 1 : 0) : l.straight > 0.75 || p.lanes < 2 || on || (l.side < 0 && p.len < CUT) ? -1 : l.side > 0 ? p.lanes - 1 : 0;
      this.foresee(c, l);
      if (l.straight > 0.75 && !c.want) this.further(c, l);
    } else if (p.road.open?.[e]) {
      // (the road runs on into ground not in yet: it drives off, as it would out of reach)
      c.plan = 2;
    } else if (p.twoWay && p.len > 20) {
      // a dead end: turn round. (On a wide road it swings round within the road's width, as at an
      // opening in a median; on a narrow one it runs a little past the end, where a turning circle is.)
      const endS = e ? p.len : 0;
      if (p.lanes > 1) {
        // (it starts half the turn's width short of the end: each from its own lane, so each has its own way round)
        // (the curve swings out about 0.7 of its width before it comes back: glide.ts)
        const to = roundTo(c.kind, p, c.lane), lead = Math.min(14, (c.lane + (to < 0 ? p.lanes - 1 : to) + 1) * p.laneW * 0.7 + 0.5);
        c.link = { path: p, dir: -c.dir, entry: endS - c.dir * lead, junction: null, ex: 0, ez: 0, reach: 0, side: -1, lead, adv: lead, straight: -1, fork: 0, w: 1, vt: 3, round: true, onto: null, fits: [] };
      } else c.link = p.back[e] ?? (p.back[e] = { path: p, dir: -c.dir, entry: endS - c.dir * 2.5, junction: null, ex: 0, ez: 0, reach: 0, side: -1, lead: 2.5, adv: 2.5, straight: -1, fork: 0, w: 1, vt: 3, onto: null, fits: [] });
      c.plan = 1;
      this.foresee(c, c.link);
    } else c.plan = 2;
  }

  /**
   * Going straight on into the next road: how fast it may come onto it, for what's along it and at
   * its end. Into a short one, where it'll go at that one's end is chosen now, so that if it's a turn
   * (or the road stops there) it comes onto it already slow enough to be down to the turn's speed
   * gently by the time it's there; into a longer one, for the gentlest way on from it.
   */
  private further(c: Car, l: Link): void {
    const q = l.path, e = l.dir > 0 ? 1 : 0, lane = laneOn(c, l);
    c.cap = this.pace(q, e, lane, 0);
    if (q.len - l.adv - EARLY > 150) return;
    const links = q.links[e] ?? (q.links[e] = this.linksFrom(q, e));
    const p = c.path!, far = (c.dir > 0 ? p.len - c.s : c.s) + q.len;
    let total = 0;
    for (const k of links) total += this.weigh(q, l.dir, k, lane, 0.04, c.v, far);
    if (total <= 0) return;
    let at = this.random() * total;
    for (const k of links) { at -= this.weigh(q, l.dir, k, lane, 0.04, c.v, far); if (at < 0 || k === links[links.length - 1]) { c.next = k; break; } }
    if (c.job) c.next = c.job.after(q, l.dir, links) ?? c.next;
    c.cap = Math.min(c.cap, this.paceInto(q, e, lane, c.next!, 0));
  }

  /**
   * The fastest a vehicle may come onto a road (heading for its end `e`, in `lane`) to be down to
   * everything ahead gently: the bends in it, and the gentlest way on at its end, and what's after that.
   */
  private pace(q: Path, e: number, lane: number, depth: number): number {
    const known = (q.paces[e] ??= [])[lane];
    if (known !== undefined) return known;
    if (depth > 6) return Infinity;
    // (come back to it going round: nothing more to learn)
    q.paces[e]![lane] = Infinity;
    const links = q.links[e] ?? (q.links[e] = this.linksFrom(q, e));
    let v = 0;
    for (const k of links) if (k.straight > 0.75) v = Math.max(v, this.paceInto(q, e, lane, k, depth));
    if (v === 0) v = links.length ? Math.sqrt(16 + SLOW * Math.max(0, q.len - 12)) : q.road.open?.[e] || !q.twoWay ? Infinity : Math.sqrt(4 + SLOW * Math.max(0, q.len - 12));
    if (q.bends) for (let i = 1; i < q.n - 1; i++) {
      const b = q.bends[i]!;
      if (b < v) v = Math.min(v, Math.sqrt(b * b * 0.8 + SLOW * Math.max(0, (e ? q.cum[i]! : q.len - q.cum[i]!) - q.round - EARLY)));
    }
    return (q.paces[e]![lane] = v);
  }

  /** The same, for one way on from the road's end: down to that turn's speed by then, and to what's after it. */
  private paceInto(q: Path, e: number, lane: number, k: Link, depth: number): number {
    const f = this.fitting(q, e ? 1 : -1, k, lane, landing(k, lane));
    const v = k.straight > 0.75 ? Math.min(f.tv, this.pace(k.path, k.dir > 0 ? 1 : 0, landing(k, lane), depth + 1)) : f.tv;
    return Math.sqrt(v * v + SLOW * Math.max(0, q.len - f.lead - EARLY - 4));
  }

  /** Where a road's end (`e` 1) or start (0) leads: the roads that start, end or pass within reach of it. */
  private linksFrom(p: Path, e: number): Link[] {
    if (p.nodes) return this.nodeLinks(p, e);
    const out: Link[] = [], i0 = e ? p.n - 1 : 0, i1 = e ? p.n - 2 : 1;
    const ex = p.x[i0]!, ez = p.z[i0]!;
    let hx = ex - p.x[i1]!, hz = ez - p.z[i1]!;
    const hl = Math.hypot(hx, hz) || 1;
    hx /= hl; hz /= hl;
    const stamp = ++this.stamp, cx = Math.floor(ex / CELL), cz = Math.floor(ez / CELL);
    p.mark = stamp;
    const met: { q: Path; at: number; dist: number }[] = [];
    for (let gz = cz - 1; gz <= cz + 1; gz++) for (let gx = cx - 1; gx <= cx + 1; gx++) {
      const cell = this.cells.get(cellKey(gx, gz));
      if (!cell) continue;
      for (const piece of cell.pieces) {
        const q = piece.path;
        if (q.mark === stamp) continue;
        q.mark = stamp;
        // the nearest it comes
        let best = Infinity, at = 0;
        for (let i = 0; i < q.n - 1; i++) {
          const sx = q.x[i + 1]! - q.x[i]!, sz = q.z[i + 1]! - q.z[i]!, l2 = sx * sx + sz * sz;
          let t = ((ex - q.x[i]!) * sx + (ez - q.z[i]!) * sz) / l2;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const d = (q.x[i]! + sx * t - ex) ** 2 + (q.z[i]! + sz * t - ez) ** 2;
          if (d < best) { best = d; at = q.cum[i]! + Math.sqrt(l2) * t; }
        }
        if (best <= JOIN * JOIN) met.push({ q, at, dist: Math.sqrt(best) });
      }
    }
    if (!met.length) return out;
    // the junction's edge: traffic waits there, and starts its turn from there
    let lead = 0, reach = 0;
    for (const m of met) { lead = Math.max(lead, m.q.road.width / 2 - m.dist); reach = Math.max(reach, m.q.road.width / 2 + m.dist + 2); }
    lead = Math.max(0, Math.min(12, p.len * 0.4, lead));
    const junction = this.junctionAt(ex, ez);
    for (const { q, at } of met) {
      for (const d of [1, -1]) {
        if (d < 0 && !q.twoWay) continue;
        const room = d > 0 ? q.len - at : at;
        if (room < 12) continue;
        const adv = Math.min(lead + 7, room - 1);
        along(q, at, 0);
        const bx = PX, bz = PZ;
        along(q, at + d * adv, 0);
        const tl = Math.hypot(PX - bx, PZ - bz) || 1, straight = ((PX - bx) * hx + (PZ - bz) * hz) / tl;
        if (straight < -0.5) continue;
        const side = hx * (PZ - bz) - hz * (PX - bx) < 0 ? -1 : 1;
        out.push({ path: q, dir: d, entry: at + d * adv, junction, ex, ez, reach, side, lead, adv, straight, fork: 0, w: straight > 0.75 ? 5 : 1, vt: straight > 0.75 ? Infinity : 5.5, onto: lanesOnto(p, e ? 1 : -1, q, d, straight, side < 0), fits: [] });
      }
    }
    return out;
  }

  /**
   * Where a road that comes as a graph leads from its end `e` (1) or start (0): onto the others that
   * end at the same node (and no other: what passes over or under it isn't joined to it). Where three
   * or more meet it's a junction (traffic waits its turn at its edge); where two do, the road just runs on.
   */
  private nodeLinks(p: Path, e: number): Link[] {
    const out: Link[] = [], node = p.nodes![e]!, i0 = e ? p.n - 1 : 0, i1 = e ? p.n - 2 : 1;
    const ex = p.x[i0]!, ez = p.z[i0]!;
    let hx = ex - p.x[i1]!, hz = ez - p.z[i1]!;
    const hl = Math.hypot(hx, hz) || 1;
    hx /= hl; hz /= hl;
    const others: { p: Path; e: number; over?: Path }[] = (this.byNode.get(node) ?? []).filter(o => !(o.p === p && o.e === e) && !o.p.gone);
    if (!others.length) return out;
    // (running on into a piece so short there's nowhere to wait along it, with a junction at its other end: that's the junction, and it's waited for here)
    const bit = others.length === 1 && others[0]!.p.len < SHORT && (others[0]!.e === 0 || others[0]!.p.twoWay) ? others[0]! : null, far = bit ? 1 - bit.e : 0;
    let ahead: Junction | null = null;
    if (bit && !p.stops[e] && !bit.p.stops[far] && (this.byNode.get(bit.p.nodes![far]!) ?? []).filter(o => !o.p.gone).length >= 3) {
      const k = far ? bit.p.n - 1 : 0, j = this.nodeJunction(bit.p.nodes![far]!, bit.p.x[k]!, bit.p.z[k]!);
      if (!j.lights) ahead = j;
    }
    const junction = others.length >= 2 ? this.nodeJunction(node, ex, ez) : ahead, short = ahead ? SHORT : SCRAP;
    let lead = 0, reach = 0;
    if (junction) for (const o of others) { lead = Math.max(lead, o.p.road.width / 2); reach = Math.max(reach, o.p.road.width / 2 + 2); }
    lead = Math.max(0, Math.min(12, p.len * 0.4, lead));
    // (over a scrap of road, straight on to the roads at its other end: too short for a turn at each)
    for (let i = others.length - 1; i >= 0; i--) {
      const o = others[i]!;
      if (o.p.len >= short || (o.e === 1 && !o.p.twoWay)) continue;
      const far = (this.byNode.get(o.p.nodes![1 - o.e]!) ?? []).filter(f => f.p !== o.p && f.p !== p && !f.p.gone && (f.e === 0 || f.p.twoWay) && !others.some(k => k.p === f.p));
      if (far.length) others.splice(i, 1, ...far.map(f => ({ p: f.p, e: f.e, over: o.p })));
    }
    for (const o of others) {
      const q = o.p, d = o.e === 0 ? 1 : -1;
      if (d < 0 && !q.twoWay) continue;
      // (into a short piece: not past its end)
      const room = q.len, at = d > 0 ? 0 : q.len;
      let adv = junction ? Math.min(lead + 7, Math.max(room - 1, room * 0.6)) : Math.min(4, room * 0.5);
      along(q, at, 0);
      const bx = PX, bz = PZ;
      along(q, at + d * adv, 0);
      const tl = Math.hypot(PX - bx, PZ - bz) || 1, straight = ((PX - bx) * hx + (PZ - bz) * hz) / tl;
      if (straight < -0.5) continue;
      const side = hx * (PZ - bz) - hz * (PX - bx) < 0 ? -1 : 1;
      if (!junction) {
        // one road running on into the next: over a stretch either side of the join long enough to
        // take the angle between them, and any step across where their lanes don't line up, at speed
        const v = Math.min(p.road.speed, q.road.speed), turn = Math.acos(straight > 1 ? 1 : straight);
        const step = p.lanes !== q.lanes || p.twoWay !== q.twoWay || Math.abs(p.road.width - q.road.width) > 0.5;
        lead = adv = Math.min(p.len * 0.45, room * 0.45, 40, Math.max(4, v * v * turn / 4, step ? v * 1.5 : 0));
      }
      const l: Link = { path: q, dir: d, entry: at + d * adv, junction, ex, ez, reach, side, lead, adv, straight, fork: 0, w: straight > 0.75 ? 5 : 1, vt: straight > 0.75 ? Infinity : 5.5, onto: lanesOnto(p, e ? 1 : -1, q, d, straight, side < 0), fits: [] };
      if (o.over) l.over = o.over;
      out.push(l);
    }
    return this.part(out);
  }

  /** Where a road parts into two or more that all go more or less straight on: which it goes on as (the bigger, then the straighter), and to which side the others leave it. */
  private part(links: Link[]): Link[] {
    let main: Link | null = null, many = 0;
    for (const l of links) if (l.straight > 0.75 && !l.round) {
      many++;
      const a = RANK[l.path.road.kind], b = main ? RANK[main.path.road.kind] : -1;
      if (!main || a > b || (a === b && l.straight > main.straight)) main = l;
    }
    if (main && many > 1) {
      const way = (l: Link) => Math.acos(Math.min(1, l.straight)) * l.side, at = way(main);
      for (const l of links) if (l !== main && l.straight > 0.75 && !l.round) l.fork = way(l) > at ? 1 : -1;
    }
    return links;
  }

  /** The junction at a node (made the first time it's wanted): lit if a junction with lights is there. */
  private nodeJunction(node: number, x: number, z: number): Junction {
    let j = this.nodeJunctions.get(node);
    if (j) return j;
    // (one either side of a scrap of road: the same junction)
    for (const o of this.byNode.get(node) ?? []) if (o.p.len < SCRAP) {
      j = this.nodeJunctions.get(o.p.nodes![1 - o.e]!);
      if (j) { this.nodeJunctions.set(node, j); return j; }
    }
    j = { x, z, lights: false, inside: 0, from: null, dir: 1, hx: 0, hz: 1, straight: true, mixed: false, claim: null, claimAt: 0 };
    for (let gz = Math.floor((z - ARM) / CELL); gz <= Math.floor((z + ARM) / CELL) && !j.lights; gz++) for (let gx = Math.floor((x - ARM) / CELL); gx <= Math.floor((x + ARM) / CELL); gx++) {
      if (this.signals.get(cellKey(gx, gz))?.some(g => g.pts.some(p => p.node === node || (p.node === undefined && (p.x - x) ** 2 + (p.z - z) ** 2 < (ARM + 4) ** 2)))) { j.lights = true; break; }
    }
    this.nodeJunctions.set(node, j);
    return j;
  }

  /** The junction at a road's end: the one already known within 20 m, or a new one. */
  private junctionAt(x: number, z: number): Junction {
    const cx = Math.floor(x / 32), cz = Math.floor(z / 32);
    for (let gz = cz - 1; gz <= cz + 1; gz++) for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (const j of this.junctions.get(cellKey(gx, gz)) ?? []) if ((j.x - x) ** 2 + (j.z - z) ** 2 < 400) return j;
    }
    const j: Junction = { x, z, lights: false, inside: 0, from: null, dir: 1, hx: 0, hz: 1, straight: true, mixed: false, claim: null, claimAt: 0 };
    for (let gz = Math.floor((z - ARM) / CELL); gz <= Math.floor((z + ARM) / CELL) && !j.lights; gz++) for (let gx = Math.floor((x - ARM) / CELL); gx <= Math.floor((x + ARM) / CELL); gx++) {
      if (this.signals.get(cellKey(gx, gz))?.some(g => g.pts.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < (ARM + 4) ** 2))) { j.lights = true; break; }
    }
    const key = cellKey(cx, cz), list = this.junctions.get(key);
    if (list) list.push(j); else this.junctions.set(key, [j]);
    return j;
  }

  /** May this vehicle cross the junction now? If not, and nobody's waited longer for the next turn, it has it. */
  private free(j: Junction, c: Car, link: Link): boolean {
    // (where there are lights, but none for this road, it finds its gap as at any other)
    if (!j.lights || !c.path!.stops[c.dir > 0 ? 1 : 0]) {
      if (this.gap(j, c)) return true;
      if (!c.asked) c.asked = this.clock + 1e-6;
      // (refused for too long, it goes anyway: whatever's inside may itself be waiting on it)
      return this.clock - c.asked > STALE;
    }
    const claim = j.claim !== null && j.claim !== c && j.claim.alive && this.step - j.claimAt <= 2 ? j.claim : null;
    let ok = !claim;
    if (ok && j.inside > 0) {
      const own = j.from === c.path && j.dir === c.dir;
      // (at lights whoever's inside is on its own road or the one facing it, or is the last of the other road's clearing)
      const simple = link.straight > 0.75 || link.side > 0;
      ok = own ? !j.mixed || simple : j.straight && simple && Math.abs(c.hx * j.hx + c.hz * j.hz) > 0.7;
    }
    // (refused for too long, it goes anyway: whatever's inside may itself be waiting on it)
    if (!ok && c.asked > 0 && this.clock - c.asked > STALE * 0.6) ok = true;
    if (!ok) {
      if (!c.asked) c.asked = this.clock + 1e-6;
      if (!claim || c.asked < claim.asked) { j.claim = c; j.claimAt = this.step; }
    }
    return ok;
  }

  /**
   * At a junction without lights: would this vehicle's way through keep clear of everyone else's? It
   * may go where it's out of the way before another whose way it crosses gets there, or gets there
   * after that one's out; the bigger road's traffic goes before the smaller's, those going straight
   * on before those turning, and whoever's been kept waiting longest before anyone.
   */
  private gap(j: Junction, c: Car): boolean {
    const f = c.fit!, p = c.path, cars = this.cars, now = this.clock, rank = c.pri, asked = c.asked;
    const to = c.left > 0 ? c.left : 0, v = c.v, go = f.tv < 14 ? f.tv : 14;
    // (when it's there, when it comes out the other side, and when it's clear: getting up to speed on the way)
    const long = f.tl + f.hold, far = to + long + c.kind.length / 2 + 1, there = to / Math.max(v, 3);
    const clear = Math.max(far / Math.max(v, go), (Math.sqrt(v * v + 3 * far) - v) / 1.5), outAt = clear * (to + long) / far;
    for (let i = 0; i < cars.length; i++) {
      const o = cars[i]!;
      if (!o.alive || o === c) continue;
      const has = o.jn === j;
      if (!has && (o.link === null || o.link.junction !== j || (o.turning && o.left === Infinity) || o.late > 0)) continue;
      if (has ? o.jp === p && o.jd === c.dir : o.path === p && o.dir === c.dir) continue;
      const g = has ? o.jf : o.fit;
      if (g === null || !crossing(f, g)) continue;
      if (!has) {
        // (only on its way there: does it go first?)
        const longer = o.asked > 0 && (asked === 0 || o.asked < asked);
        if (o.pri > rank ? o.pri !== RING && asked > 0 && now - asked > FAIR && !longer : !(longer && (o.pri === rank || (rank !== RING && now - o.asked > FAIR)))) continue;
      }
      const ov = o.v > 1 ? o.v : 1, on = has ? toOut(o, g) : (o.left > -g.hold ? o.left : -g.hold) + g.hold + g.tl;
      // (through before it gets there; but one that's waited its share isn't slipped past again and again)
      if (!(has && o.within) && clear + 1.3 < (o.left > 0 ? o.left : 0) / ov && (has || o.asked === 0 || now - o.asked < FAIR)) continue;
      // (into the same lane, it only has to come out behind it)
      const same = intoOne(f, g), its = same ? on + (f.entry - g.entry) * f.dir : on;
      // (and has to be behind it already: one that's only a little quicker may yet be slowed, and they'd be side by side)
      if (o.v > 2 && (its + o.kind.length / 2) / ov + (same ? 1.2 : 0.7) < (same ? outAt : there) && (!same || to + long - its > (c.kind.length + o.kind.length) / 2 + 2)) continue;
      return false;
    }
    return true;
  }

  /**
   * Going round a turn: how far on, along its curve, it'd be into another vehicle, both going on as they
   * are, m (Infinity: it won't). Of two whose ways cross, the one with less of its turn to go goes first.
   */
  private round(c: Car, o: Car, stop: number): number {
    const rx = o.x - c.x, rz = o.z - c.z, least = c.v > 2.5 ? c.v : 2.5, far = Math.max(5, 4 + c.v * c.v / 5, stop + 3), la = c.kind.length / 2, wa = c.kind.width / 2 + 0.1, lb = o.kind.length / 2, wb = o.kind.width / 2 + 0.1;
    // (it has its turn, and the other's only coming up to the line, or stood there: that one waits)
    if (c.jn !== null && o.jn !== c.jn && !o.turning && o.link !== null && o.link.junction === c.jn && o.left > 0 && o.v * o.v < 6 * o.left) return Infinity;
    // (they can't meet, as far apart as they are)
    const long = la + lb + 1.4, reach = far * (1 + o.v / least) + long;
    if (rx * rx + rz * rz > reach * reach) return Infinity;
    // (one's behind the other, and follows it; or each is before the other's nose, and the nearer to being through goes first)
    const before = rx * c.hx + rz * c.hz > 0, after = rx * o.hx + rz * o.hz < 0, mine = c.turning ? c.turnL - c.tg : c.left + 30, its = o.turning ? o.turnL - o.tg : o.left + 30;
    if (!before && after) return Infinity;
    // (onto the same road, with neither clearly in front: whoever's further along it goes first)
    if (before === after && o.path === c.path && o.dir === c.dir) { const on = (o.s - c.s) * c.dir; if (on < 0 || (on === 0 && c.uid < o.uid)) return Infinity; }
    // (already touching: whichever comes away from the other by going on goes, and the other stands till it has; if going on
    // is no way out for either, or both, the one with less of its turn left)
    if (boxes(c.x, c.z, c.hx, c.hz, la, wa - 0.1, o.x, o.z, o.hx, o.hz, lb, wb - 0.1)) {
      const now = into(c.x, c.z, c.hx, c.hz, la, wa, o.x, o.z, o.hx, o.hz, lb, wb);
      onward(c, 0.8); const me = into(FX, FZ, FHX, FHZ, la, wa, o.x, o.z, o.hx, o.hz, lb, wb) < now - 0.02;
      onward(o, 0.8); const them = into(c.x, c.z, c.hx, c.hz, la, wa, FX, FZ, FHX, FHZ, lb, wb) < now - 0.02;
      if (me !== them ? me : mine < its || (mine === its && c.uid < o.uid)) return Infinity;
      THERE = true;
      return 0;
    }
    const first = (o.turning || o.jn !== null) && before === after && (mine < its || (mine === its && c.uid < o.uid)), stands = o.v * far < 0.3 * least;
    // (where it'll be itself is worked out once a step, whoever it's looked at against)
    if (MINE !== c || MINE_AT !== this.step) { MINE = c; MINE_AT = this.step; MANY = 0; }
    for (let d = 1, was = 0, k = 0; d <= far && k < 24; was = d, d += 1.4 + d * 0.1, k++) {
      const i = k * 4;
      if (k >= MANY) { onward(c, d); OWN[i] = FX; OWN[i + 1] = FZ; OWN[i + 2] = FHX; OWN[i + 3] = FHZ; MANY = k + 1; }
      const x = OWN[i]!, z = OWN[i + 1]!, hx = OWN[i + 2]!, hz = OWN[i + 3]!;
      if (stands) { FX = o.x; FZ = o.z; FHX = o.hx; FHZ = o.hz; } else onward(o, o.v * d / least);
      if ((FX - x) * (FX - x) + (FZ - z) * (FZ - z) > long * long || !boxes(x, z, hx, hz, la, wa, FX, FZ, FHX, FHZ, lb, wb)) continue;
      THERE = stands || boxes(x, z, hx, hz, la, wa, o.x, o.z, o.hx, o.hz, lb, wb);
      // (it's not there yet, and it's the one to wait)
      if (first && o.v > 0.3 && !THERE) return Infinity;
      // (a closer look at just where)
      let a = was, b = d;
      for (let n = 0; n < 3; n++) {
        const m = (a + b) / 2;
        onward(c, m);
        const x = FX, z = FZ, hx = FHX, hz = FHZ;
        if (stands) { FX = o.x; FZ = o.z; FHX = o.hx; FHZ = o.hz; } else onward(o, o.v * m / least);
        if (boxes(x, z, hx, hz, la, wa, FX, FZ, FHX, FHZ, lb, wb)) b = m; else a = m;
      }
      return a;
    }
    return Infinity;
  }

  private enter(j: Junction, c: Car, link: Link): void {
    const straight = link.straight > 0.75 || (j.lights && link.side > 0);
    if (j.inside === 0) { j.from = c.path; j.dir = c.dir; j.hx = c.hx; j.hz = c.hz; j.straight = straight; j.mixed = false; }
    else {
      if (!straight) j.straight = false;
      if (j.from !== c.path || j.dir !== c.dir) j.mixed = true;
    }
    j.inside++;
    c.jn = j;
    c.jf = c.fit; c.jp = c.path; c.jd = c.dir; c.within = false;
    if (j.claim === c) j.claim = null;
  }

  private leave(c: Car): void {
    if (c.jn) c.jn.inside--;
    c.jn = null; c.jf = null; c.jp = null; c.within = false;
  }

  /** Is traffic that doesn't stop at this junction (it's on a road running through it) about to pass? */
  private passing(c: Car, link: Link, pushing: boolean): boolean {
    const j = link.junction, p = c.path, cars = this.cars, xs = this.xs, zs = this.zs, ex = link.ex, ez = link.ez;
    for (let k = 0; k < cars.length; k++) {
      // (too far off to be there within the few seconds that matter, whatever it's doing)
      const dx = ex - xs[k]!, dz = ez - zs[k]!;
      if (dx * dx + dz * dz > 40000) continue;
      const o = cars[k]!;
      if (!o.alive || o === c || o.jn === j || (o.link && o.link.junction === j) || (o.path === p && o.dir === c.dir)) continue;
      // (what's standing isn't passing: two held up at junctions side by side would wait on each other for ever)
      if (pushing && o.v < 0.3) continue;
      const jx = link.ex - o.x, jz = link.ez - o.z, al = jx * o.hx + jz * o.hz;
      if (al < -(o.kind.length / 2 + link.reach) || al > (pushing ? 4 + o.v * 1.2 : 10 + o.v * 3) + link.reach) continue;
      if (Math.abs(jx * o.hz - jz * o.hx) < link.reach && Math.abs(o.y - c.y) < 3) return true;
    }
    return false;
  }

  /** Having chosen a link (or changed lane since): where its turn starts and comes out, how long it'll be, and how fast. */
  private foresee(c: Car, link: Link): void {
    const own = laneOn(c, link);
    let f = this.fitting(c.path!, c.dir, link, c.lane, own);
    // (round a sharp corner into a wide road the kerb lanes meet too far back to be turned between: it swings out into the next one in)
    if (f.tv < TIGHT && link.side > 0 && !link.round) for (let to = own - 1; to >= 0 && f.tv < TIGHT; to--) { const g = this.fitting(c.path!, c.dir, link, c.lane, to); if (g.tv > f.tv) f = g; }
    c.fit = f;
    c.lead = f.lead; c.tn = f.entry; c.tl = f.tl; c.tv = f.tv * c.bendK;
    // (still in the turn before, and out of it too late to start this one where it should: it'll be tighter, so slower)
    if (c.turning && !c.u) {
      const over = (c.dir > 0 ? c.path!.len - c.s : c.s) - (c.turnL - c.tg);
      if (over < f.lead) c.tv = f.tv * Math.max(0.35, over / f.lead);
    }
  }

  /**
   * The turn from one lane of a road (traffic going `dir`) through a link into one of the next road's
   * (worked out the first time it's wanted). It starts and ends as near the junction as the roads'
   * widths have it; where that makes it so tight, or so sharp a sidestep, that it would be crept
   * round, it starts sooner and comes out later, as far as the roads have the length.
   */
  private fitting(p: Path, dir: number, link: Link, lane: number, to: number): Fit {
    const key = lane * 16 + to;
    for (const f of link.fits) if (f.key === key) return f;
    const B = link.path, d = link.dir, on = link.straight > 0.75;
    const f: Fit = { key, lead: link.lead, entry: link.entry, tl: 0.5, tv: -0.5, r0: 0.5, r1: 0.5, bx: 0.5, bz: 0.5, ind: 0, cut: 99.5, hold: 0.5, way: NO_WAY, onto: B, dir: d, to, known: [] };
    // (a right turn from a lane out from the middle starts sooner: the lane's own corner is that much short of the road's)
    const out = p.offset(dir, lane) * (p.twoWay ? dir : 1);
    if (link.side > 0 && !on && out > 0) f.lead = Math.min(14, p.len * 0.4, link.lead + out * Math.min(1.5, Math.sqrt((1 - link.straight) / (1 + link.straight))));
    this.tryFit(p, dir, link, lane, to, f, f.lead, 0);
    if (!link.round && link.straight > -0.5) {
      const goal = on ? Math.min(p.road.speed, B.road.speed) : TURN_GOAL, wide = on ? RUN_ON : TURN_WIDE;
      // (never past the stop line, nor half the road)
      const e = dir > 0 ? 1 : 0, st = p.stops[e], line = st && !st.via ? Math.abs((e ? p.len : 0) - st.s) : Infinity;
      const from = link.entry - d * link.adv, room = d > 0 ? B.len - from : from;
      const most = Math.max(f.lead, Math.min(p.len * 0.45, wide, line)), far = Math.max(link.adv, Math.min(room * 0.55, wide + 5));
      const step = on ? 9 : 2.5;
      let more = 0;
      for (let k = 0; k < 5 && f.tv < goal; k++) {
        const was = f.tv, lead = Math.min(most, f.lead + step), adv = Math.min(far - link.adv, more + step);
        if (this.tryFit(p, dir, link, lane, to, f, lead, adv)) more = adv;
        else if (this.tryFit(p, dir, link, lane, to, f, f.lead, adv)) more = adv;
        else this.tryFit(p, dir, link, lane, to, f, lead, more);
        if (f.tv === was) break;
      }
    }
    // (its lane runs into another's before it's there, two roads coming together at a narrow angle: it waits
    // short of where they do, not alongside, in that one's way)
    const e1 = dir > 0 ? 1 : 0;
    f.hold = link.junction !== null && p.nodes !== null && !link.round && !(link.junction.lights && p.stops[e1]) ? this.mouth(p, e1, p.offset(dir, lane), f.lead) : 0;
    if (link.junction !== null) f.way = this.wayOf(p, dir, link, lane, to, f);
    link.fits.push(f);
    return f;
  }

  /** Where a turn takes it, from where it's waited for to 8 m past its end, a point every 2 m or so. */
  private wayOf(p: Path, dir: number, link: Link, lane: number, to: number, f: Fit): Float64Array {
    const B = link.path, d = link.dir, lat = p.offset(dir, lane), lat1 = B.offset(d, to), end = dir > 0 ? p.len : 0;
    const back = Math.ceil(f.hold / 2), round = Math.max(2, Math.ceil(f.tl / 2)), on = 4;
    const out = new Float64Array((back + round + 1 + on) * 2);
    let n = 0;
    for (let i = back; i > 0; i--) { pose(p, end - dir * (f.lead + f.hold * i / back), lat, dir > 0 ? p.n : 0); out[n++] = OX; out[n++] = OZ; }
    pose(p, end - dir * f.lead, lat, dir > 0 ? p.n : 0);
    const x = OX, z = OZ, hx = OTX * dir, hz = OTZ * dir;
    pose(B, f.entry, lat1, 0);
    bendLike(AHEAD, x, z, hx, hz, OX, OZ, OTX * d, OTZ * d, bendOf(lat, dir), bendOf(lat1, d), f.r0, f.r1);
    for (let i = 0; i <= round; i++) { bendAt(AHEAD, i / round); out[n++] = BX; out[n++] = BZ; }
    for (let i = 1; i <= on; i++) { pose(B, f.entry + d * i * 2, lat1, 0); out[n++] = OX; out[n++] = OZ; }
    return out;
  }

  /**
   * How much further back than `from` metres before a road's end `e` the lane `lat` metres right of
   * its middle is still in the way of the others that meet it there (0: it's clear of them already).
   */
  private mouth(p: Path, e: number, lat: number, from: number): number {
    const most = Math.min(p.len * 0.8, MOUTH), node = p.nodes![e]!;
    let far = from;
    for (const o of this.byNode.get(node) ?? []) {
      const q = o.p;
      if (q === p || q.gone) continue;
      for (let dir = q.twoWay ? -1 : 1; dir < 2; dir += 2) for (let k = 0; k < q.lanes; k++) {
        const lq = q.offset(dir, k);
        for (let at = far, near = far; at <= most; at += 1.5) {
          pose(p, e ? p.len - at : at, lat, e ? p.n : 0);
          const x = OX, z = OZ;
          let best = Infinity;
          for (let to = Math.max(0, near - 4), end = Math.min(q.len, near + 5); to <= end; to += 1) {
            pose(q, o.e ? q.len - to : to, lq, o.e ? q.n : 0);
            const d2 = (OX - x) ** 2 + (OZ - z) ** 2;
            if (d2 < best) { best = d2; near = to; }
          }
          if (best > 2.7 * 2.7) break;
          far = at + 1;
        }
      }
    }
    return far - from;
  }

  /** One way of making a turn: starting `lead` before its road's end, coming out `more` further on than the link has it. Kept in `f` if it's taken faster. */
  private tryFit(p: Path, dir: number, link: Link, lane: number, to: number, f: Fit, lead: number, more: number): boolean {
    const B = link.path, d = link.dir, lat = p.offset(dir, lane), end = link.round && link.adv === 0 ? link.entry + dir * link.lead : dir > 0 ? p.len : 0;
    pose(p, end - dir * lead, lat, dir > 0 ? p.n : 0);
    const ax = OX, az = OZ, hx = OTX * dir, hz = OTZ * dir, k0 = bendOf(lat, dir);
    const lat1 = B.offset(d, to), entry = link.entry + d * more;
    pose(B, entry, lat1, 0);
    const hx1 = OTX * d, hz1 = OTZ * d, x1 = OX, z1 = OZ;
    // (straight on, but out of a road that's still bending, or into one: it follows the bend, not one long curve that would
    // swing wide of the road altogether)
    if (f.tv > 0 && link.straight > 0.75) {
      pose(p, end, lat, dir > 0 ? p.n : 0);
      if (OTX * dir * hx + OTZ * dir * hz < 0.94) return false;
      pose(B, link.entry - d * link.adv, lat1, 0);
      if (OTX * d * hx1 + OTZ * d * hz1 < 0.94) return false;
    }
    OX = x1; OZ = z1;
    bendSet(AHEAD, ax, az, hx, hz, OX, OZ, hx1, hz1, k0, bendOf(lat1, d));
    const tv = speedRound(link), cut = link.round ? 0 : overKerb(AHEAD, hx, hz, p.road.width / 2, lat * dir, hx1, hz1, B.road.width / 2, lat1 * d);
    // (the way first thought of is taken as it is; a wider one, never by going over the corner's kerb for it)
    if (tv < f.tv * 1.04 || (f.tv > 0 && link.straight < 0.75 && cut > (f.tv < 3 ? KERB_CUT * 1.5 : KERB_CUT) && cut > f.cut + 0.02)) return false;
    f.cut = cut;
    f.lead = lead; f.entry = entry; f.tl = BLEN; f.tv = tv; f.r0 = BR0; f.r1 = BR1;
    f.bx = OX; f.bz = OZ;
    // (a turn's a turn by how far round it goes: a road that only runs on round a bend is none)
    f.ind = link.straight < 0.6 || (link.junction !== null && hx * hx1 + hz * hz1 < 0.8) ? (link.straight < -0.5 ? -link.side : hx * hz1 - hz * hx1 < 0 ? 1 : -1) : 0;
    return true;
  }

  /**
   * Leave this road for the next, along a curve from its lane's middle where it is to its lane's
   * middle there (glide.ts: no bend at either end). Where it is across its lane, and a lane change
   * it's part-way through, carry on along the curve as along a road.
   */
  private turn(c: Car, link: Link): void {
    const from = c.path!, B = link.path, d = link.dir;
    this.foresee(c, link);
    const f = c.fit!, end = (c.u ? c.u.s : c.dir > 0 ? from.len : 0) - c.dir * f.lead;
    if (link.junction && c.jn !== link.junction) { this.leave(c); this.enter(link.junction, c, link); }
    c.within = c.jn !== null;
    if (c.u) { c.u.user = c; c.through = c.u; }
    const lane = f.to, lat = B.offset(d, lane);
    const mid = from.offset(c.dir, c.lane);
    pose(from, c.s, mid, c.seg);
    const x = OX, z = OZ, hx = OTX * c.dir, hz = OTZ * c.dir, k0 = bendOf(mid, c.dir), late = Math.abs(c.s - end) > 1.5;
    let entry = f.entry, seg = pose(B, entry, lat, 0);
    // (from where it was to start: the curve as it was worked out. From somewhere else, the road being too short, one of its own,
    // coming out as far along the next as makes a fair curve of it.)
    if (late) {
      const room = (d > 0 ? B.len - entry : entry) * 0.6;
      let best = -1, more = 0;
      for (let k = 0; k < 5 && best < TURN_GOAL && k * 3 <= room; k++) {
        pose(B, entry + d * k * 3, lat, 0);
        bendSet(c.curve, x, z, hx, hz, OX, OZ, OTX * d, OTZ * d, k0, bendOf(lat, d));
        const tv = speedRound(link);
        if (tv > best * 1.05) { best = tv; more = k; }
      }
      entry += d * more * 3;
      seg = pose(B, entry, lat, 0);
      bendSet(c.curve, x, z, hx, hz, OX, OZ, OTX * d, OTZ * d, k0, bendOf(lat, d));
      c.tv = Math.max(0.8, speedRound(link, c.who.corner));
    }
    else bendLike(c.curve, x, z, hx, hz, OX, OZ, OTX * d, OTZ * d, k0, bendOf(lat, d), f.r0, f.r1);
    c.tl = BLEN;
    if (from !== B) {
      from.cars.splice(from.cars.indexOf(c), 1);
      B.cars.push(c);
      c.path = B;
    }
    c.dir = d; c.lane = lane; c.seg = seg;
    c.lat = lat + (B.twoWay ? d : 1) * (c.off + c.way);
    span(c, lat);
    c.entry = entry;
    c.gear = OGO;
    c.turnL = c.tl; c.laidFor = -0.5; c.turnV = c.tv < c.cap ? c.tv : c.cap;
    c.cap = Infinity;
    c.s = c.entry - d * c.turnL;
    c.tu = 0; c.tg = 0;
    c.turning = true; c.balk = false;
    c.bend = 0; c.lit = 0; c.seeing = 0; c.fancy = -1;
    c.y0 = c.y; c.y1 = OY;
    c.turnInd = f.ind;
    c.plan = 0; c.link = null; c.fit = null; c.u = null; c.asked = 0; c.need = -1; c.cross = false;
    c.halt = 0; c.errand = false;
    // (round a real turn it starts afresh; straight on, it's still stuck behind whatever it was, and still changing lane if it was)
    if (link.straight <= 0.75) { c.stuck = 0; c.filter = false; if (c.sig === 1) c.sig = 0; }
    else if (c.sig === 1 && c.sigLane >= B.lanes) c.sig = 0;
    else if (c.sig === 2 && c.sigLane >= B.lanes) c.sigLane = B.lanes - 1;
  }

  // ---- coming and going --------------------------------------------------------------------------

  private remove(c: Car): void {
    if (c.wreck) {
      c.wreck.dispose();
      c.wreck = null; c.react = null;
      this.wrecks.splice(this.wrecks.indexOf(c), 1);
    }
    this.offRoad(c);
    this.leave(c);
    c.alive = false; c.job = null; c.owner = 0; c.tip = c.mate = false; c.told_.length = 0;
    c.path = null; c.link = null; c.fit = null; c.next = null; c.want = null; c.u = null; c.through = null; c.offered = null; c.ran = null; c.lets = null;
    this.alive--;
  }

  /**
   * More vehicles about than the hour wants: one of them goes, wherever nobody will see it go (out of
   * view and not too near, or far off), never one that's being driven, held or drawn by something else.
   */
  private thin(fx: number, fz: number): void {
    if (this.alive <= this.wanted + 1) return;
    let pick: Car | null = null, best = 0;
    for (const c of this.cars) {
      if (!c.alive || c.owner || !c.shown || c.held || c.job || c.solid >= 0 || c.wreck) continue;
      if (this.company?.others.some(o => (o.x - c.x) ** 2 + (o.z - c.z) ** 2 < THIN_FAR * THIN_FAR)) continue;
      const d2 = (c.x - fx) ** 2 + (c.z - fz) ** 2;
      if (d2 < THIN_NEAR * THIN_NEAR) continue;
      if (d2 < THIN_FAR * THIN_FAR && (!this.viewing || this.frustum.containsPoint(_pt.set(c.x, c.y + 1, c.z)))) continue;
      if (d2 > best) { best = d2; pick = c; }
    }
    if (pick) this.remove(pick);
  }

  /** Keep as many vehicles about as the roads near the focus carry. */
  private populate(fx: number, fz: number, fresh: boolean): void {
    const reach = FAR + CELL * 0.75;
    let n = 0, total = 0;
    for (let cz = Math.floor((fz - reach) / CELL); cz <= Math.floor((fz + reach) / CELL); cz++) {
      for (let cx = Math.floor((fx - reach) / CELL); cx <= Math.floor((fx + reach) / CELL); cx++) {
        const cell = this.cells.get(cellKey(cx, cz));
        if (!cell || ((cx + 0.5) * CELL - fx) ** 2 + ((cz + 0.5) * CELL - fz) ** 2 > reach * reach) continue;
        this.around[n++] = cell;
        total += cell.w;
      }
    }
    // (by the hour: how much of the fleet is out, and which roads it leans to)
    const hour = this.hour, level = hour === null ? 1 : trafficLevel(hour);
    for (let k = 0; k < CLASSES.length; k++) this.bias[k] = hour === null ? 1 : roadBias(hour, CLASSES[k]!);
    let biased = 0;
    for (let i = 0; i < n; i++) {
      const c = this.around[i]!;
      let w = 0;
      for (let k = 0; k < CLASSES.length; k++) w += c.wk[k]! * this.bias[k]!;
      c.bw = w;
      biased += w;
    }
    this.aroundN = n; this.aroundW = biased;
    const want = this.wanted = Math.round(Math.min(this.max, total) * level * this.share);
    for (let tries = fresh ? this.max * 4 : 6; tries > 0 && this.alive < want; tries--) this.spawn(fx, fz, fresh ? 50 : NEAR);
  }

  /** Try to put one more vehicle on a road, no nearer the focus than `nearest`. */
  private spawn(fx: number, fz: number, nearest: number, as: Spawn | null = null): boolean {
    const rnd = this.random, was = as?.was ?? null;
    let piece: Piece | null = null;
    if (!as) {
      let at = rnd() * this.aroundW, cell = this.around[0]!;
      for (let i = 0; i < this.aroundN; i++) { cell = this.around[i]!; at -= cell.bw; if (at < 0) break; }
      at = rnd() * cell.bw;
      piece = cell.pieces[0]!;
      for (const q of cell.pieces) { piece = q; at -= q.w * this.bias[q.cls]!; if (at < 0) break; }
    }
    // (what drives on each kind of road: catalog.ts's MIX, from the models loaded so far)
    const p = as ? as.path : piece!.path, kind = as ? as.kind : pickVehicle(rnd(), p.road.kind);
    if (!kind) return false;
    const variant = as ? as.variant : pickVariant(kind, rnd()), s = as ? as.s : piece!.s0 + rnd() * (piece!.s1 - piece!.s0);
    const slow = kind.speed < 0.82 || kind.width < 1;
    // (who's driving it: the bold out in the fast lane, the careful and the slow to the right)
    const uid = was ? was.uid : this.serial + 1, who = drawDriver(this.draft, this.seed, uid, kind.category);
    const like = rnd(), lane = was ? was.lane : slow ? p.lanes - 1 : laneLiked(who, p.lanes, like);
    let dir = p.twoWay && rnd() < 0.5 ? -1 : 1;
    const keen = speedLiked(who, p.road.kind), toss = rnd(), patience = 6.5 - who.bold * 3.8, phase = rnd() * 6.28, stopIn = 60 + rnd() * 300;
    const seg = pose(p, s, 0, 0);
    // (mostly heading the player's way, so the roads near them stay busy)
    if (p.twoWay && toss < 0.5 && (OTX * (fx - OX) + OTZ * (fz - OZ)) * dir < 0) dir = -dir;
    if (as) dir = as.dir;
    // (not so near its road's end that it would be into a turn before it could set itself up for one)
    // (one taken on as it goes: enough of it left to choose its way in, slowly as it may be going up to a red light)
    if ((dir > 0 ? p.len - s : s) < (was ? Math.min(30, 4 + was.v * 2.2) : 30)) return false;
    const lat = p.offset(dir, lane);
    pose(p, s, lat, seg);
    const d2 = (OX - fx) ** 2 + (OZ - fz) ** 2;
    if (!was && (d2 < nearest * nearest || d2 > FAR * FAR)) return false;
    // (playing online: by whoever's nearest the place, and by nobody else)
    if (!as && this.company && !this.mine(OX, OZ, d2)) return false;
    // (not out of nothing in front of the camera)
    if (this.viewing && (as ? !as.seen : nearest >= NEAR) && d2 < SHOWN * SHOWN && this.frustum.containsPoint(_pt.set(OX, OY + 1, OZ))) return false;
    // room in the lane: clear ahead, and far enough in front of whoever's coming up behind
    let ahead = Infinity, aheadV = 0;
    for (const o of p.cars) {
      if (was || o.dir !== dir || o.lo > lat + kind.width / 2 + 0.2 || o.hi < lat - kind.width / 2 - 0.2) continue;
      const ds = (o.s - s) * dir, half = (kind.length + o.kind.length) / 2;
      if (ds >= 0) { if (ds - half < 6) return false; if (ds - half < ahead) { ahead = ds - half; aheadV = o.v; } }
      else if (-ds - half < 6 + o.v * 1.5) return false;
    }
    let c: Car | null = was;
    if (!was) for (const o of this.cars) {
      if (!o.alive) c ??= o;
      else if ((o.x - OX) ** 2 + (o.z - OZ) ** 2 < ((kind.length + o.kind.length) / 2 + 2) ** 2) return false;
      else if (o.link !== null && o.link.path === p && o.link.dir === dir) {
        // (nor coming up on where another's about to turn onto this road: that one has looked already, and is going)
        const up = (o.tn - s) * dir;
        if (up > -8 && up < p.road.speed * kind.speed * keen * (o.link.round ? 6 : 2.5) + 12) return false;
      }
    }
    if (!c) return false;
    const v0 = p.road.speed * kind.speed * keen;
    const shown = !was || was.shown, v1st = c.v, aboard = c.aboard, latWas = c.lat;
    if (was) { if (c.solid >= 0) this.letGo(this.solids[c.solid]!); this.offRoad(c); this.alive--; } else this.serial = uid;
    c.alive = true;
    c.uid = uid; c.owner = 0; c.tip = c.mate = false; c.told_.length = 0;
    drawDriver(c.who, this.seed, uid, kind.category);
    c.plate = trafficPlate(c.uid, kind.category);
    c.kind = kind;
    c.variant = variant;
    c.shown = shown;
    c.held = false;
    c.look = this.look(kind, variant);
    c.fleet = null;
    c.lod = 2; c.head = 0; c.brakeT = 0; c.braking = false; c.ind = 0;
    c.path = p; c.dir = dir; c.lane = lane; c.s = s; c.seg = seg; c.lat = lat;
    span(c, lat);
    c.keen = keen;
    c.pulls = kind.speed < 0.75 ? 1.1 : kind.width < 1 ? 2.6 : 2;
    c.accel = c.pulls * c.who.pull;
    c.bendK = Math.sqrt(c.who.corner);
    c.aboard = aboardFor(uid, kind.category, p.road.kind, this.hour, measuresOf(kind.name)?.cabin.cabin.seats?.length ?? (kind.model?.format === "cyber" ? UNMEASURED_SEATS.cyber : UNMEASURED_SEATS.other));
    if (was) c.aboard = aboard;
    c.wear = wearOf(uid); c.own = (uid * 0.61803) % 1; c.bits = seatsTaken(uid, kind, c.aboard) + (this.glance?.(uid) ?? 0);
    c.v = Math.min(v0 * 0.9, Math.sqrt(aheadV * aheadV + 2 * BRAKE * Math.max(0, Math.min(ahead, 1e4) - 4)));
    if (was) c.v = v1st;
    // (and not flat out at a red light)
    const st = p.stops[dir > 0 ? 1 : 0];
    if (st) {
      const d = (st.s - s) * dir - kind.length / 2;
      if (d > -1 && lightAt(st.signal.cycle, st.phase, this.lights) !== "green") c.v = Math.min(c.v, Math.sqrt(2 * BRAKE * Math.max(0, d)));
    }
    c.x = OX; c.z = OZ; c.y = this.ground(p, OX, OZ, OY);
    c.hx = OTX * dir; c.hz = OTZ * dir;
    c.slope = p.own ? OSL * dir : 0;
    c.gear = OGO;
    c.acc = 0; c.firm = false; c.off = 0; c.offTo = 0; c.su = 1; c.lean = 0; c.per = 1; c.quick = 1;
    c.sig = 0; c.need = -1; c.jam = 0; c.hurry = 0; c.clear = true; c.turnInd = 0; c.tv = Infinity; c.next = null; c.cap = Infinity; c.cross = false; c.balk = false;
    c.spin = 0; c.steer = 0; c.fresh = true;
    c.plan = 0; c.link = null; c.fit = null; c.turning = false; c.jn = null; c.jf = null; c.jp = null; c.within = false; c.left = Infinity;
    c.want = null; c.u = null; c.through = null; c.offered = null; c.ran = null; c.lets = null; c.letT = 0; c.kept = 0; c.curveB = 0; c.curveRoom = Infinity; c.curveHeld = false; c.late = 0; c.asked = 0;
    c.wait = 0; c.patience = patience; c.push = 0; c.stuck = 0;
    c.phase = phase; c.sway = 0.5 + keen * 0.35; c.filter = false;
    c.kerb = kind.category === "bus"; c.stopIn = stopIn; c.halt = 0; c.dwell = 0;
    c.solid = -1; c.job = null;
    c.wreck = null; c.react = null; c.crashT = 0; c.knock = 0;
    this.takeWheel(c, p);
    // (taken on where it is in its lane, whatever its driver would sooner)
    if (was) { const to = (latWas - c.lat) * (p.twoWay ? dir : 1); c.at += to; c.way += to; c.lat = latWas; }
    const v1 = c.v;
    p.cars.push(c);
    this.alive++;
    // (near the end of its road it knows its way on already, and isn't going flat out into a turn)
    // (it comes in no faster than the bends ahead are taken, nor than a turn at the road's end)
    if (p.bends) c.v = bendSpeed(c, p, c.v);
    const toEnd = dir > 0 ? p.len - s : s;
    if (toEnd < Math.max(50, c.v * 6, c.v * c.v / SLOW + 20)) {
      this.decide(c);
      const tv = c.tv < c.cap ? c.tv : c.cap;
      if (c.link && tv < c.v) c.v = Math.min(c.v, Math.sqrt(tv * tv + SLOW * Math.max(0, toEnd - c.lead - EARLY)));
    }
    // (across the lane it goes by the metre: the slower, the more for each)
    c.wayLean *= (v1 > 6 ? v1 : 6) / (c.v > 6 ? c.v : 6);
    pose(p, s, c.lat, seg);
    c.x = OX; c.z = OZ; c.bend = OCV * dir;
    c.hx = OTX * dir - OTZ * dir * c.wayLean; c.hz = OTZ * dir + OTX * dir * c.wayLean;
    return true;
  }

  /** The driver just drawn, settled in: nothing on their mind yet, and where they'd be in the lane. */
  private takeWheel(c: Car, p: Path): void {
    const d = c.who, half = p.laneW / 2 - c.kind.width / 2 - MARGIN;
    c.drift.start(d); c.pace.start(d); c.judge.start(d);
    c.at = c.kind.width < 1 || half <= 0 ? 0 : Math.max(-half, Math.min(half, d.side * 0.32));
    c.sway0 = c.kind.width < 1 || half <= 0 ? 0 : Math.min(d.wander, (half - Math.abs(c.at)) / DRIFT_MOST);
    c.aim = c.at; c.swayAim = c.sway0;
    const was = c.drift.value;
    c.wayLean = c.sway0 * (c.drift.on(0.001, d) - was) / ((c.v > 6 ? c.v : 6) * 0.0032);
    c.way = c.at + c.sway0 * c.drift.value;
    c.lat += c.way * (p.twoWay ? c.dir : 1);
    c.atLean = 0; c.swayLean = 0; c.bend = 0; c.shy = 0; c.dodge = 0;
    c.gapT = d.headway; c.press = 0; c.ahead = 0;
    c.notice = 0; c.alert = 0; c.calm = 0; c.set = false; c.go = 0; c.doze = 0; c.stood = 0; c.lit = 0; c.seeing = 0;
    c.think = luck(d) * 0.5; c.busy = 0; c.hazard = 0; c.fancy = -1; c.cool = luck(d) * 6; c.waver = false; c.camera = Infinity;
    c.ire = 0; c.hooted = -9; c.flashNext = 0; c.flash = 0; c.saw = 0; c.told = false; c.struck = -9; c.errand = false;
    c.roll = 0; c.rollV = 0; c.dip = 0; c.dipV = 0;
  }

  // ---- playing online -----------------------------------------------------------------------------
  // Each game drives the vehicles it put on the road, and tells the others where they are; there they're puppets, drawn,
  // solid and kept clear of like any. One's passed on to whoever's nearest it, and taken on when its game has gone.

  /** The next vehicle's number (before there are any): everybody's own, so no two are the same. */
  numberFrom(n: number): void { if (!this.alive) this.serial = n; }

  private offRoad(c: Car): void { const l = c.path?.cars, i = l ? l.indexOf(c) : -1; if (i >= 0) l!.splice(i, 1); }

  /** is (x, z), `d2` from here (squared), nearer to you than to any other player? */
  private mine(x: number, z: number, d2: number): boolean {
    const { others, me } = this.company!;
    for (const o of others) { const d = (o.x - x) ** 2 + (o.z - z) ** 2; if (d < d2 || (d === d2 && o.id < me)) return false; }
    return true;
  }

  /** Just come to where another player is: a moment, till their traffic's been told of. */
  private await(fx: number, fz: number, fresh: boolean, dt: number): boolean {
    if (fresh && this.company!.others.some(o => (o.x - fx) ** 2 + (o.z - fz) ** 2 < FAR * FAR)) { this.waited = 1.2; this.late = true; }
    if (this.waited > 0) { this.waited -= Math.max(0.2, dt); return true; }
    return false;
  }

  /** What this game drives, for the others: those within `r` of one of them, the nearest to any of them first; `each` false: enough. */
  tellOf(r: number, each: (s: Seen, far: number) => boolean): void {
    const c = this.company, list: { c: Car; d: number }[] = []; if (!c) return;
    for (const o of this.cars) {
      if (!o.alive || o.owner) continue;
      let d = Infinity; for (const m of c.others) d = Math.min(d, (m.x - o.x) ** 2 + (m.z - o.z) ** 2);
      if (d < r * r) list.push({ c: o, d });
    }
    list.sort((a, b) => a.d - b.d);
    for (const l of list) if (!each(fillSeen(seen(l.c), l.c, l.c.slot, this.clock), Math.sqrt(l.d))) return;
  }

  /** Another game's told of its vehicles as they were at `t` (the session's time, s). */
  hear(from: number, t: number, list: readonly CarTold[]): void {
    const now = this.lights;
    for (const o of list) {
      if (this.taken.has(o.uid)) continue;
      const i = this.indexOf(o.uid); let c = i < 0 ? null : this.cars[i]!;
      // (just changed hands: the old ones' last word is still on its way)
      if (c && c.owner !== from) { if (now - c.since < 1.5 || (c.owner === 0 && from > this.company!.me && now > this.yields) || c.mate) continue; this.yieldUp(c, from); }
      c ??= this.stage(from, o);
      if (!c) continue;
      const T = c.told_, last = T[T.length - 1];
      if (last && t <= last.t) continue;
      if (last && Math.hypot(o.x - last.x, o.z - last.z) > 40 + last.v) T.length = 0;
      if (o.wreck && !c.tip) { c.crashT = 0; this.onCrash?.({ uid: c.uid, x: o.x, y: o.y, z: o.z, knock: 5, kind: c.kind }); }
      T.push({ t, x: o.x, y: o.y, z: o.z, yaw: o.yaw, v: o.speed, slope: o.slope, q: o.wreck }); if (T.length > 8) T.shift();
      c.heard = now; c.lost = 0; c.braking = o.braking; c.ind = o.ind; c.aboard = o.aboard; if (o.flash && c.flash <= 0) c.flash = 0.6;
    }
  }

  /** One of this game's is another's from now on: a puppet where it is. */
  private yieldUp(c: Car, to: number): void {
    if (c.wreck) { const w = c.wreck; w.dispose(); c.wreck = null; c.react = null; c.tip = true; this.wrecks.splice(this.wrecks.indexOf(c), 1); }
    this.leave(c);
    c.link = null; c.fit = null; c.next = null; c.want = null; c.u = null; c.through = null; c.offered = null; c.ran = null; c.lets = null;
    c.turning = false; c.plan = 0; c.within = false; c.job = null; c.held = false; c.su = 1; c.sig = 0; c.halt = 0; c.doze = 0; c.asked = 0; c.jam = 0;
    c.owner = to; c.since = c.heard = this.lights; c.lost = 0; c.seek = 0; c.told_.length = 0;
    c.told_.push({ t: this.lights - this.company!.behind, x: c.x, y: c.y, z: c.z, yaw: Math.atan2(c.hx, c.hz), v: c.v, slope: c.slope, q: c.tip ? { x: c.qx, y: c.qy, z: c.qz, w: c.qw } : null });
  }

  /** A puppet for a vehicle first told of (null: too far, no room, or its model isn't here yet). */
  private stage(from: number, o: CarTold): Car | null {
    const d2 = (o.x - this.lastX) ** 2 + (o.z - this.lastZ) ** 2;
    if (d2 > GONE * GONE * 0.92) return null;
    let kind = o.kind, variant = o.variant;
    if (!carLods(kind, variant)) {
      if (!this.company!.light) { wantModel(kind.name); return null; }
      const all = modelsInPlay().filter(m => m.category === kind.category), m = all[o.uid % Math.max(1, all.length)], k = m && VEHICLES.find(v => v.name === m.id);
      if (!k || !carLods(k, 0)) return null;
      kind = k; variant = o.uid % Math.max(1, k.variants); if (!carLods(kind, variant)) variant = 0;
    }
    let c: Car | null = null, far = d2 + 1600;
    for (const q of this.cars) {
      if (!q.alive) { c = q; break; }
      // (every place taken: the furthest, that nobody would miss)
      const e = (q.x - this.lastX) ** 2 + (q.z - this.lastZ) ** 2;
      if (e > far && q.shown && !q.held && !q.job && q.solid < 0 && !q.wreck && !(this.viewing && this.frustum.containsPoint(_pt.set(q.x, q.y + 1, q.z)))) { far = e; c = q; }
    }
    if (!c) return null;
    if (c.alive) this.remove(c);
    // (two games' worth of cars come together: the one whose player's further off gives way)
    for (const q of this.cars) if (q.alive && !q.owner && !q.wreck && !q.held && !q.job && q.solid < 0 && (q.x - o.x) ** 2 + (q.z - o.z) ** 2 < ((q.kind.length + kind.length) / 2) ** 2 && Math.abs(q.y - o.y) < 3 && !this.mine(q.x, q.z, (q.x - this.lastX) ** 2 + (q.z - this.lastZ) ** 2)) this.remove(q);
    const uid = o.uid;
    c.alive = true; this.alive++; c.uid = uid; c.owner = from; c.since = -9; c.told_.length = 0; c.lost = 0; c.seek = 0; c.tip = !!o.wreck; c.mate = false;
    drawDriver(c.who, this.seed, uid, kind.category); c.drift.start(c.who); c.pace.start(c.who); c.judge.start(c.who);
    c.plate = trafficPlate(uid, kind.category); c.kind = kind; c.variant = variant; c.shown = true; c.held = false; c.look = this.look(kind, variant); c.fleet = null;
    c.lod = 2; c.head = lampDark() > 0.2 + c.who.side * 0.12 ? 1 : 0; c.brakeT = 0; c.aboard = o.aboard; c.wear = wearOf(uid); c.own = (uid * 0.61803) % 1; c.bits = seatsTaken(uid, kind, o.aboard) + (this.glance?.(uid) ?? 0);
    c.path = null; c.link = null; c.fit = null; c.next = null; c.want = null; c.u = null; c.through = null; c.offered = null; c.ran = null; c.lets = null; c.jn = null; c.jf = null; c.jp = null; c.within = false; c.turning = false; c.plan = 0; c.job = null;
    c.halt = 0; c.doze = 0; c.asked = 0; c.su = 1; c.sig = 0; c.flash = 0; c.hooted = -9; c.struck = -9; c.clear = true; c.solid = -1; c.wreck = null; c.react = null; c.crashT = 0; c.keen = 1; c.pri = 0; c.acc = 0;
    c.roll = c.dip = c.rollV = c.dipV = 0; c.spin = 0; c.steer = 0; c.fresh = true; c.x = o.x; c.y = o.y; c.z = o.z; c.hx = Math.sin(o.yaw); c.hz = Math.cos(o.yaw); c.slope = o.slope; c.v = o.speed;
    return c;
  }

  /** A puppet, each frame: where its game had it a moment ago; on its road, for those behind it. Nobody's any more: taken on here. */
  private puppet(c: Car, dt: number, fx: number, fz: number): void {
    const d2 = (c.x - fx) ** 2 + (c.z - fz) ** 2, now = this.lights;
    if (c.mate) { this.seat(c, dt); return; }
    if (d2 > GONE * GONE * 1.1) { this.remove(c); return; }
    const T = c.told_, here = this.company?.others.some(o => o.id === c.owner && o.tells), hx = c.hx, hz = c.hz, v = c.v;
    c.crashT += dt;
    if (!here || this.company?.now === null) {
      // (on as it was going, till it's on a road it can be taken on along)
      c.lost += dt; c.x += c.hx * c.v * dt; c.z += c.hz * c.v * dt; c.y += c.slope * c.v * dt;
      if (!c.tip) this.takeOn(c); else c.v = 0;
      if (c.owner && c.lost > 3) { c.v = Math.max(0, c.v - 3 * dt); c.braking = true; if (c.lost > 6 && !(this.inView(c) && d2 < SHOWN * SHOWN) && c.solid < 0) { this.remove(c); return; } }
      if (c.owner) this.seat(c, dt);
      return;
    }
    if (now - c.heard > UNTOLD && (now - c.heard > 8 || !(this.inView(c) && d2 < SHOWN * SHOWN))) { this.remove(c); return; }
    const t = now - this.company!.behind; let i = T.length - 1; if (i < 0) return;
    while (i > 0 && T[i]!.t > t) i--;
    const a = T[i]!, b = T[i + 1], sa = Math.sin(a.yaw), ca = Math.cos(a.yaw);
    if (b && t > a.t) {
      // (a curve through both, leaving and arriving at the speeds they had)
      const h = b.t - a.t, k = (t - a.t) / h, k2 = k * k, k3 = k2 * k, p0 = 2 * k3 - 3 * k2 + 1, m0 = (k3 - 2 * k2 + k) * h, p1 = 3 * k2 - 2 * k3, m1 = (k3 - k2) * h, sb = Math.sin(b.yaw), cb = Math.cos(b.yaw), plain = h > 0.6 || !!a.q;
      c.x = plain ? a.x + (b.x - a.x) * k : p0 * a.x + m0 * sa * a.v + p1 * b.x + m1 * sb * b.v; c.z = plain ? a.z + (b.z - a.z) * k : p0 * a.z + m0 * ca * a.v + p1 * b.z + m1 * cb * b.v;
      c.y = a.y + (b.y - a.y) * k; c.v = a.v + (b.v - a.v) * k; c.slope = a.slope + (b.slope - a.slope) * k;
      const x = sa + (sb - sa) * k, z = ca + (cb - ca) * k, l = Math.hypot(x, z); if (l > 0.2) { c.hx = x / l; c.hz = z / l; }
      if (a.q && b.q) { const g = a.q.x * b.q.x + a.q.y * b.q.y + a.q.z * b.q.z + a.q.w * b.q.w < 0 ? -1 : 1, qx = a.q.x + (b.q.x * g - a.q.x) * k, qy = a.q.y + (b.q.y * g - a.q.y) * k, qz = a.q.z + (b.q.z * g - a.q.z) * k, qw = a.q.w + (b.q.w * g - a.q.w) * k, n = Math.hypot(qx, qy, qz, qw) || 1; c.qx = qx / n; c.qy = qy / n; c.qz = qz / n; c.qw = qw / n; }
      else if (a.q) { c.qx = a.q.x; c.qy = a.q.y; c.qz = a.q.z; c.qw = a.q.w; }
      c.tip = !!a.q;
    } else {
      // (nothing later yet: on as it was going, for a moment; and never back to where it's been already)
      const on = Math.max(0, Math.min(0.5, t - a.t)); c.x = a.x + sa * a.v * on; c.z = a.z + ca * a.v * on; c.y = a.y + a.slope * a.v * on; c.v = t - a.t > 0.5 ? 0 : a.v; c.hx = sa; c.hz = ca; c.slope = a.slope;
      c.tip = !!a.q; if (a.q) { c.qx = a.q.x; c.qy = a.q.y; c.qz = a.q.z; c.qw = a.q.w; }
    }
    if (dt > 0) { c.acc += (Math.max(-9, Math.min(5, (c.v - v) / dt)) - c.acc) * Math.min(1, dt * 6); c.bend = (hz * c.hx - hx * c.hz) / Math.max(0.05, c.v * dt); }
    this.seat(c, dt);
  }

  /** Where a puppet stands on its road, for whoever's behind it or coming to it (none: in the middle of a junction, or off the roads). */
  private seat(c: Car, dt: number): void {
    let p = c.path;
    if (p) {
      this.along(c, p, 2);
      const over = c.s <= 0 || c.s >= p.len ? Math.abs((c.x - OX) * OTX + (c.z - OZ) * OTZ) : 0;
      if (p.gone || over > 2 || Math.abs(c.lat) > p.road.width / 2 + 1.5 || Math.abs(c.y - OY) > 4 || (!c.tip && (c.hx * OTX + c.hz * OTZ) * c.dir < 0.6)) { this.offRoad(c); c.path = p = null; c.seek = 0; }
    }
    if (!p) {
      if ((c.seek -= dt) > 0) return;
      c.seek = 0.25;
      let best = 0.9, at: Path | null = null;
      const gx = Math.floor(c.x / CELL), gz = Math.floor(c.z / CELL);
      for (let i = gx - 1; i <= gx + 1; i++) for (let k = gz - 1; k <= gz + 1; k++) for (const q of this.cells.get(cellKey(i, k))?.pieces ?? []) {
        const w = q.path.road.width / 2; c.s = (q.s0 + q.s1) / 2; c.seg = 0;
        this.along(c, q.path, 3);
        if (c.s <= 0.5 || c.s >= q.path.len - 0.5 || Math.abs(c.y - OY) > 3) continue;
        const dot = c.hx * OTX + c.hz * OTZ, off = Math.abs(c.lat) / w;
        if (off < best && (c.tip || (q.path.twoWay ? Math.abs(dot) : dot) > 0.8)) { best = off; at = q.path; }
      }
      if (!at) return;
      p = c.path = at; c.s = Math.max(0, Math.min(at.len, c.s)); c.seg = 0; this.nearestOn(c, at);
      c.dir = at.twoWay && c.hx * OTX + c.hz * OTZ < 0 ? -1 : 1;
      at.cars.push(c);
    }
    let off = Infinity; for (let l = 0; l < p.lanes; l++) { const e = Math.abs(p.offset(c.dir, l) - c.lat); if (e < off) { off = e; c.lane = l; } }
    const along = Math.abs(c.hx * OTX + c.hz * OTZ), across = Math.abs(c.hx * OTZ - c.hz * OTX), half = across * c.kind.length / 2 + along * c.kind.width / 2;
    c.lo = c.lat - half; c.hi = c.lat + half; c.tail = c.lat; c.pri = p.road.ring ? RING : RANK[p.road.kind] * 2 + 1;
  }
  /** how far along `p` it is, and how far right of its middle: from where it was thought to be, `n` steps nearer */
  private along(c: Car, p: Path, n: number): void {
    for (let k = 0; k < n; k++) { c.seg = pose(p, c.s, 0, c.seg); c.s = Math.max(0, Math.min(p.len, c.s + (c.x - OX) * OTX + (c.z - OZ) * OTZ)); }
    c.seg = pose(p, c.s, 0, c.seg); c.lat = (c.x - OX) * -OTZ + (c.z - OZ) * OTX;
  }
  private nearestOn(c: Car, p: Path): void {
    let best = Infinity, at = 0;
    for (let s = 0; s <= p.len; s += 8) { pose(p, s, 0, 0); const d = (OX - c.x) ** 2 + (OZ - c.z) ** 2; if (d < best) { best = d; at = s; } }
    c.s = at; c.seg = 0; this.along(c, p, 3);
  }

  /** A puppet nobody drives any more: driven here from now on, as it goes, if you're the nearest and it's on its way along a road. */
  private takeOn(c: Car): void {
    if (this.company && !this.mine(c.x, c.z, (c.x - this.lastX) ** 2 + (c.z - this.lastZ) ** 2)) return;
    const p = c.path; if (!p || c.tip || Math.abs(p.offset(c.dir, c.lane) - c.lat) > 1.7) return;
    const spin = c.spin, steer = c.steer, head = c.head, brakeT = c.brakeT, px = c.px, pz = c.pz, phx = c.phx, phz = c.phz;
    if (!this.spawn(this.lastX, this.lastZ, 0, { path: p, s: c.s, dir: c.dir, kind: c.kind, variant: c.variant, seen: true, was: c })) return;
    c.spin = spin; c.steer = steer; c.head = head; c.brakeT = brakeT; c.px = px; c.pz = pz; c.phx = phx; c.phz = phz; c.fresh = false; c.since = this.lights;
  }

  /** What's far from you and near another player is theirs to drive. */
  private passOn(fx: number, fz: number): void {
    const { others, tell } = this.company!;
    for (const [uid, at] of this.taken) if (this.clock - at > 20) this.taken.delete(uid);
    if (this.company!.now === null) return;
    for (const o of others) {
      const uids: number[] = [];
      for (const c of this.cars) {
        if (!c.alive || c.owner || c.turning || c.wreck || c.held || c.job || !c.shown || uids.length >= 24 || this.lights - c.since < 3) continue;
        const d2 = (c.x - fx) ** 2 + (c.z - fz) ** 2, o2 = (c.x - o.x) ** 2 + (c.z - o.z) ** 2;
        if (d2 < PASS_ON * PASS_ON || o2 > d2 * 0.36 || o2 > 300 * 300 || others.some(q => q !== o && (c.x - q.x) ** 2 + (c.z - q.z) ** 2 < o2)) continue;
        uids.push(c.uid); this.yieldUp(c, o.id);
      }
      if (uids.length) tell.call(this.company, { k: "give", uids, to: o.id });
    }
  }

  /** Somebody else has done something with a vehicle: it's theirs now, or gone, or it's for you to drive. */
  told(from: number, w: { k: "mine"; uid: number } | { k: "gone"; uid: number } | { k: "give"; uids: number[]; to: number }): void {
    if (w.k === "gone") { const i = this.indexOf(w.uid); this.taken.set(w.uid, this.clock); if (i >= 0 && !this.cars[i]!.mate) { const c = this.cars[i]!; if (c.solid >= 0) this.letGo(this.solids[c.solid]!); this.remove(c); } return; }
    if (w.k === "mine") { const i = this.indexOf(w.uid), c = this.cars[i]; if (c && !c.mate && c.owner !== from) { if (c.owner) { c.owner = from; c.since = this.lights; } else this.yieldUp(c, from); } return; }
    for (const uid of w.uids) {
      const c = this.cars[this.indexOf(uid)]; if (!c || c.mate || !c.owner) continue;
      // (nobody's: `puppet` takes it on as soon as it can be)
      if (w.to === this.company?.me) { c.owner = -1; c.lost = 0; } else { c.owner = w.to; c.heard = this.lights; }
      c.since = this.lights;
    }
  }

  /** The other players' own cars, as they are now: on the road for this game's drivers, solid; drawn by whoever draws the players. */
  mates(list: readonly MateCar[]): void {
    for (const c of this.cars) if (c.alive && c.mate && !list.some(m => MATES + m.id === c.uid && m.kind === c.kind)) { if (c.solid >= 0) this.letGo(this.solids[c.solid]!); this.remove(c); }
    for (const m of list) {
      const i = this.indexOf(MATES + m.id); let c = i < 0 ? null : this.cars[i]!;
      if (!c) { c = this.stage(m.id, { uid: MATES + m.id, kind: m.kind, variant: m.variant, x: m.x, y: m.y, z: m.z, yaw: Math.atan2(m.hx, m.hz), speed: m.speed, slope: m.slope, braking: m.braking, ind: m.ind, flash: false, aboard: 1, wreck: null }); if (!c) continue; if (c.kind !== m.kind) { this.remove(c); continue; } c.mate = true; c.shown = false; }
      c.x = m.x; c.y = m.y; c.z = m.z; c.hx = m.hx; c.hz = m.hz; c.slope = m.slope; c.v = Math.abs(m.speed); c.braking = m.braking; c.ind = m.ind; c.shown = false;
    }
  }

  // ---- drawing -----------------------------------------------------------------------------------

  /** a kind's variant's look (made the first time it's wanted, then shared) */
  private look(kind: VehicleKind, variant: number): Look {
    const key = VEHICLES.indexOf(kind) * 64 + variant;
    let l = this.looks.get(key);
    if (l) return l;
    const lods = carLods(kind, variant)!;
    // (its nose and tail, and how far apart its headlamps are, for the light they throw)
    let front = kind.length / 2, rear = -kind.length / 2, spread = kind.width * 0.7;
    const heads = lods.lamps.filter(s => s.part === PART_HEAD);
    if (heads.length) {
      front = Math.max(...heads.map(s => s.p[2]));
      spread = Math.max(0.3, Math.max(...heads.map(s => Math.abs(s.p[0]))) * 2);
    }
    const tails = lods.lamps.filter(s => s.p[2] < 0);
    if (tails.length) rear = Math.min(...tails.map(s => s.p[2]));
    l = { lods, lamps: signalSpots(lods.lamps), fleets: lods.geometries.map(() => null), wheels: lods.wheels, base: wheelbase(lods.wheels), front, rear, spread };
    this.looks.set(key, l);
    return l;
  }

  /** the instanced mesh a look's shape at one level of detail is drawn with (made the first time it's wanted) */
  private fleet(l: Look, lod: number): Fleet {
    const i = Math.min(lod, l.fleets.length - 1);
    let f = l.fleets[i];
    if (f) return f;
    const key = `${l.lods.key}#${i}`;
    f = this.fleetOf.get(key) ?? null;
    if (!f) {
      // (the shape's own buffers, shared; this fleet's own lamps and paint for each instance)
      const shape = l.lods.geometries[i]!, g = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(shape.attributes)) g.setAttribute(name, a);
      g.setIndex(shape.index);
      g.boundingSphere = shape.boundingSphere?.clone() ?? null;
      const n = Math.max(1, this.max), { lamp, paint, car } = addCarInstances(g, n, shape.userData.cabin as number);
      const mesh = new THREE.InstancedMesh(g, carMaterial(), n);
      mesh.name = `traffic ${key}`;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.count = 0;
      this.scene.add(mesh);
      this.fleetOf.set(key, f = { mesh, model: l.lods.key, n: 0, wheels: l.wheels, base: l.base, lamp, paint, car });
      this.fleets.push(f);
    }
    return (l.fleets[i] = f!);
  }

  private draw(dt: number, fx: number, fz: number): void {
    for (const f of this.fleets) f.n = 0;
    const near = WHEEL_DETAIL.near, far = WHEEL_DETAIL.far, close = this.closest, mid2 = (far * WHEEL_DETAIL.mid) ** 2;
    close.length = 0;
    // (how dark it is for lamps, and whether the halos and pools are wanted)
    const dark = lampDark(), glowing = dark > 0.04, all = this.allRound || !this.viewing, eye = this.eye;
    let signalling = false;
    const turnIn = 1 - Math.exp(-Math.max(dt, 1e-3) * 9);
    const lively = LIVELY * LIVELY, beat = dt < 0.05 ? dt : 0.05;
    if (this.scene.fog) syncCarSky((this.scene.fog as THREE.Fog).color);
    for (const c of this.cars) {
      if (!c.alive) continue;
      // the wheels: rolled on as far as it went, the front ones turned to the bend it's on
      // (too far off for them to be drawn: not worked out)
      const mx = c.x - c.px, mz = c.z - c.pz, went = Math.sqrt(mx * mx + mz * mz);
      let round = 0;
      if (c.fresh || went > 8) c.fresh = false;
      else if (c.lod === 3) c.blur = 0;
      else if (went > 1e-3) {
        const cross = c.phz * c.hx - c.phx * c.hz, turned = cross > -0.05 && cross < 0.05 && c.phx * c.hx + c.phz * c.hz > 0 ? cross : Math.atan2(cross, c.phx * c.hx + c.phz * c.hz);
        if (dt > 0) round = turned / dt;
        const want = steerFromArc(turned, went, c.look!.base, 0.6);
        c.steer += (want - c.steer) * turnIn;
        // (how far it went along its nose: a wreck sliding sideways doesn't roll its wheels; and no
        // further a frame than its spokes can be seen to turn)
        const r = c.look!.wheels[0]?.radius ?? 0.35, along = mx * c.hx + mz * c.hz;
        c.spin = rollAngle(c.spin, shownTurn(along / r) * r, r);
        c.blur = dt > 0 ? spokeBlur(along / r / dt, this.frame) : c.blur;
      } else c.blur = 0;
      c.px = c.x; c.pz = c.z; c.phx = c.hx; c.phz = c.hz;
      const d2 = (c.x - fx) ** 2 + (c.z - fz) ** 2;
      c.d2 = d2;
      // whether it's in view, and how much of it is drawn: the nearest in full (as many as have full wheels), then less and less
      _ball.center.set(c.x, c.y + 1, c.z);
      _ball.radius = c.kind.length * 0.6 + 1;
      c.seen = c.shown && (all || (this.frustum.intersectsSphere(_ball) && !SIGHT.far(_ball)));
      const e2 = c.e2 = (c.x - eye.x) ** 2 + (c.y - eye.y) ** 2 + (c.z - eye.z) ** 2;
      c.lod = e2 < mid2 ? 1 : e2 < far * far ? 2 : 3;
      if (c.seen && e2 < near * near) close.push(c);
      // its lamps: headlamps on once it's dark enough for this driver (some sooner than others), brake lamps as it brakes
      c.head = stepLamp(c.head, dark > 0.2 + c.who.side * 0.12 ? 1 : 0, dt, 0.35, 0.5);
      c.brakeT = stepLamp(c.brakeT, c.braking ? 1 : 0, dt);
      if (c.ind !== 0) signalling = true;
      if (c.flash > 0) { c.flash -= dt; signalling = true; }
      // (on its springs: it leans out of a turn, dips as it brakes, and settles. Only seen near by)
      if (e2 < lively && !c.wreck) rock(c, c.v * round, beat);
      else if (c.roll !== 0 || c.dip !== 0) c.roll = c.dip = c.rollV = c.dipV = 0;
    }
    // (the nearest in full; if there are too many that near, the furthest of those less so)
    if (close.length > WHEEL_DETAIL.nearMax) close.sort((a, b) => a.e2 - b.e2);
    for (let i = 0; i < close.length && i < WHEEL_DETAIL.nearMax; i++) close[i]!.lod = 0;
    if (dt > 0) this.frame += (Math.min(0.1, dt) - this.frame) * 0.1;
    this.wheels.begin();
    this.shade.begin();
    this.plates.begin(this.eye);
    // (by day, only for those signalling: a turn signal has to be seen in the sun)
    const glow = glowing || signalling ? (this.glow ??= new CarGlow(this.scene, 1400)) : this.glow;
    glow?.begin();
    const pooled = this.pooled;
    pooled.length = 0;
    for (let k = 0; k < this.cars.length; k++) {
      const c = this.cars[k]!;
      if (!c.alive) continue;
      // (as it stands on the road, kept apart: for its wheels, its shadow and the light its lamps throw on
      // the road, whether it's drawn here or not. Its body's the same, but leaning on its springs)
      const f = c.seen ? (c.fleet = this.fleet(c.look!, c.lod)) : null, own = this.spare, at = k * 16;
      let m: ArrayLike<number> & { [n: number]: number } = own, i = k, o = at;
      c.draw = at;
      c.mat = own;
      // its own axes: x to its left… z forward (tipped up the slope), y square to both
      if (c.wreck || c.tip) rotMatrix(m as Float32Array, o, c.qx, c.qy, c.qz, c.qw);
      else {
        const cp = 1 / Math.sqrt(1 + c.slope * c.slope), sp = c.slope * cp;
        m[o] = c.hz; m[o + 1] = 0; m[o + 2] = -c.hx; m[o + 3] = 0;
        m[o + 4] = -c.hx * sp; m[o + 5] = cp; m[o + 6] = -c.hz * sp; m[o + 7] = 0;
        m[o + 8] = c.hx * cp; m[o + 9] = sp; m[o + 10] = c.hz * cp; m[o + 11] = 0;
      }
      m[o + 12] = c.x; m[o + 13] = c.y; m[o + 14] = c.z; m[o + 15] = 1;
      if (f) {
        m = f.mesh.instanceMatrix.array; i = f.n++; o = i * 16;
        const a = c.roll, b = c.dip;
        for (let n = 0; n < 3; n++) {
          const x = own[at + n]!, y = own[at + 4 + n]!, z = own[at + 8 + n]!;
          m[o + n] = x + y * a; m[o + 4 + n] = y - x * a - z * b; m[o + 8 + n] = z + y * b; m[o + 12 + n] = own[at + 12 + n]!;
        }
        m[o + 3] = m[o + 7] = m[o + 11] = 0; m[o + 15] = 1;
      }
      // its lamps (x head, y brake, z reverse, w indicator + 1, the daytime lights always on) and paint
      const head = lampLevel(c.head), brake = lampLevel(c.brakeT), p = c.look!.lods.paint;
      if (f) {
        const la = f.lamp.array, pa = f.paint.array, ca = f.car.array;
        ca[i * 4] = c.wear; ca[i * 4 + 1] = c.wreck ? 0 : c.bits; ca[i * 4 + 2] = c.own;
        la[i * 4] = Math.max(head, flashing(c.flash)); la[i * 4 + 1] = brake; la[i * 4 + 2] = 0; la[i * 4 + 3] = c.ind + 1;
        if (p) { pa[i * 4] = p.r; pa[i * 4 + 1] = p.g; pa[i * 4 + 2] = p.b; pa[i * 4 + 3] = 0; }
        else pa[i * 4 + 3] = 1;
        this.plates.add(m, o, c.look!.lods.plates[Math.min(c.lod, c.look!.lods.plates.length - 1)]!, c.plate, head);
        if (c.lod === 0) this.addWheels(c, true);
        else if (c.lod < 3) this.addWheels(c, false);
      }
      if (c.d2 < this.shade.reach2) {
        const l = c.look!, w = l.wheels;
        if (w.length > 1) this.shade.add(own, at, c.kind.width / 2, c.kind.length / 2, Math.abs(w[0]!.x), w[0]!.z, w[w.length - 1]!.z, w[0]!.width / 2, c.wreck && c.wreck.grounded < 3 ? 0.4 : 1);
      }
      if (glow) {
        const s = this.lampNow;
        s.head = head; s.brake = glowing ? brake : 0; s.indicator = c.ind; s.flash = flashing(c.flash);
        if (f && (glowing || c.ind !== 0 || c.flash > 0)) glow.add(c.look!.lamps, m, o, s, dark);
        if (glowing && (head > 0.02 || brake > 0.02) && c.d2 < POOL_IN * POOL_IN) pooled.push(c);
      }
    }
    this.wheels.end();
    this.shade.end();
    this.plates.end();
    glow?.end();
    // (the light thrown on the road: under the nearest few only)
    if (pooled.length || this.pools) {
      const pools = (this.pools ??= new RoadPools(this.scene, 28)), most = Math.min(14, WHEEL_DETAIL.nearMax + 2);
      if (pooled.length > most) pooled.sort((a, b) => a.d2 - b.d2);
      pools.begin();
      for (let i = 0; i < pooled.length && i < most; i++) {
        const c = pooled[i]!, l = c.look!;
        pools.add(c.mat!, c.draw, l.front, l.rear, l.spread, lampLevel(c.head), lampLevel(c.brakeT), dark);
      }
      pools.end();
    }
    for (const f of this.fleets) {
      if (f.n || f.mesh.count) {
        sendFirst(f.mesh.instanceMatrix, Math.max(1, f.n));
        sendFirst(f.lamp, Math.max(1, f.n));
        sendFirst(f.paint, Math.max(1, f.n));
        sendFirst(f.car, Math.max(1, f.n));
      }
      f.mesh.count = f.n;
      f.mesh.visible = f.n > 0;
    }
  }

  private addWheels(c: Car, full: boolean): void {
    const f = c.fleet!, m = c.mat!;
    let i = 0;
    // (a wreck's wheels go up and down on their own springs)
    for (const w of f.wheels) this.wheels.add(m, c.draw, w, w.radius + (c.wreck ? c.wreck.wheelUp(i++) : 0), w.front ? c.steer : 0, c.spin, full, w.shade, false, STANDING, c.blur);
  }

  /** each vehicle near enough for its shadow to be seen (one drawn as a rig casts its own: TrafficCabs.ts) */
  private readonly cast = (s: CarShadows): void => {
    for (const c of this.cars) if (c.alive && c.shown && c.mat && c.d2 < CAST * CAST) s.add(c.look!.lods, c.mat, c.draw);
  };

  /** the wrecks near now (for their tyres' marks), and nothing else: the same list each time */
  get crashedNear(): readonly CrashCar[] {
    const out = this.wreckList;
    out.length = 0;
    for (const c of this.cars) if (c.alive && c.wreck && c.d2 < 120 * 120) out.push(c.wreck);
    return out;
  }
  private readonly wreckList: CrashCar[] = [];

  /** triangles in the traffic's bodies now (for a readout) */
  get bodyTriangles(): number {
    let n = 0;
    for (const f of this.fleets) n += f.n * (f.mesh.geometry.index ? f.mesh.geometry.index.count / 3 : 0);
    return n;
  }

  /** triangles in the traffic's wheels now (for a readout) */
  get wheelTriangles(): number {
    return this.wheels.triangles;
  }

  // ---- being solid -------------------------------------------------------------------------------

  private letGo(s: Solid): void {
    s.body?.dispose();
    if (s.car) s.car.solid = -1;
    s.body = null; s.car = null;
  }

  /** a kind's body for crashes: its size, and its mass and category if the kind has them */
  private carBody(kind: VehicleKind): CarBody {
    let b = this.carBodies.get(kind);
    if (!b) {
      const k = kind as VehicleKind & { mass?: number; category?: string };
      b = this.bodyOf?.(kind) ?? { length: kind.length, width: kind.width, height: kind.height, mass: k.mass, category: k.category, name: kind.name };
      this.carBodies.set(kind, b);
    }
    return b;
  }

  /**
   * Give the vehicles nearest the focus a body each, with their real weight: carried along where
   * they drive by their velocity (crash.ts), so whatever runs into one meets its mass.
   */
  private solidify(dt: number, fx: number, fz: number): void {
    const world = this.world!, solids = this.solids;
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i]!, c = s.car;
      if (c && (!c.alive || c.solid !== i || (c.x - fx) ** 2 + (c.z - fz) ** 2 > SOLID_OUT * SOLID_OUT)) {
        if (c.solid !== i) s.car = null;
        this.letGo(s);
      }
    }
    for (const c of this.cars) {
      if (!c.alive || c.solid >= 0 || c.wreck) continue;
      const d2 = (c.x - fx) ** 2 + (c.z - fz) ** 2;
      if (d2 > SOLID_IN * SOLID_IN) continue;
      // a free one, or the one whose vehicle is furthest off (if that's further than this)
      let pick = -1, far = d2;
      for (let i = 0; i < solids.length; i++) {
        const o = solids[i]!.car;
        if (!o) { pick = i; break; }
        const od = (o.x - fx) ** 2 + (o.z - fz) ** 2;
        if (od > far) { far = od; pick = i; }
      }
      if (pick < 0) continue;
      this.letGo(solids[pick]!);
      solids[pick]!.car = c;
      c.solid = pick;
    }
    for (const s of solids) {
      const c = s.car;
      if (!c) continue;
      // (where it'll be once the next frame's steps are done: as far on again as it goes in one)
      const ahead = c.v * dt;
      POS.x = c.x + c.hx * ahead; POS.y = c.y + c.slope * ahead; POS.z = c.z + c.hz * ahead;
      if (c.tip) { ROT.x = c.qx; ROT.y = c.qy; ROT.z = c.qz; ROT.w = c.qw; } else headingRot(c.hx, c.hz, c.slope, ROT);
      if (s.body) s.body.follow(POS, ROT, dt);
      else s.body = new CrashCar(world, this.carBody(c.kind), POS, ROT);
    }
  }

  /** The solid vehicles knocked off their way in the steps just gone: each has crashed. */
  private hits(): void {
    for (const s of this.solids) {
      const c = s.car;
      if (!c || !s.body) continue;
      const k = s.body.hit();
      if (k <= HIT) continue;
      // (another player's car: theirs to be knocked about. Another game's: this one's from now on)
      if (c.mate) continue;
      if (c.owner) { c.owner = 0; c.tip = false; c.since = this.lights; c.told_.length = 0; this.company?.tell({ k: "mine", uid: c.uid }); }
      this.crash(c, s, k);
    }
  }

  /** A vehicle's crashed: a wreck from now on (its body let loose), out of its junction, its driver reacting. */
  private crash(c: Car, s: Solid, knock: number): void {
    const cc = s.body!;
    s.body = null; s.car = null; c.solid = -1;
    cc.wreck();
    c.wreck = cc;
    c.crashT = 0;
    c.knock = knock;
    c.react = reaction(knock, this.random);
    c.held = false; c.turning = false; c.link = null; c.plan = 0; c.want = null; c.u = null; c.through = null; c.ran = null;
    c.push = 0; c.wait = 0; c.halt = 0; c.ind = 0;
    c.sig = 0; c.need = -1; c.su = 1; c.lean = 0; c.acc = 0; c.hurry = 0; c.next = null; c.cap = Infinity;
    if (c.jn) this.leave(c);
    this.wrecks.push(c);
    // (too many: the oldest out of view goes, or failing that the oldest)
    if (this.wrecks.length > WRECKS) {
      const old = this.wrecks.find(o => o !== c && !this.inView(o)) ?? this.wrecks.find(o => o !== c)!;
      this.remove(old);
    }
    this.onCrash?.({ uid: c.uid, x: c.x, y: c.y, z: c.z, knock, kind: c.kind });
  }

  private inView(c: Car): boolean {
    return this.viewing && this.frustum.containsPoint(_pt.set(c.x, c.y + 1, c.z));
  }

  /**
   * A wreck, each frame: where its body is now (drawn so, and where on its road it stands for the
   * traffic behind: the strip of the road it blocks); its driver's foot on the brake once they've
   * reacted, the hazard lights after; cleared away after a while, or when far off and out of view.
   */
  private wrecked(c: Car, dt: number, d2: number): void {
    const cc = c.wreck!, r = c.react!, p = c.path;
    c.crashT += dt;
    if (r.hornAt !== null && c.crashT >= r.hornAt && c.crashT - dt < r.hornAt) this.onHorn?.(c.x, c.z, r.hornFor);
    cc.brake = c.crashT > r.brakeAt ? 1 : 0;
    c.braking = cc.brake > 0;
    c.ind = c.crashT > r.hazardsAt ? 2 : 0;
    const seen = this.inView(c);
    if ((c.crashT > r.clearAt && !seen) || (d2 > WRECK_FAR * WRECK_FAR && !seen) || d2 > WRECK_GONE * WRECK_GONE || cc.airborne > 4) {
      this.remove(c);
      return;
    }
    cc.read(POS, ROT);
    c.x = POS.x; c.y = POS.y; c.z = POS.z;
    c.qx = ROT.x; c.qy = ROT.y; c.qz = ROT.z; c.qw = ROT.w;
    // its nose, on the ground, and its climb
    const nx = 2 * (ROT.x * ROT.z + ROT.w * ROT.y), ny = 2 * (ROT.y * ROT.z - ROT.w * ROT.x), nz = 1 - 2 * (ROT.x * ROT.x + ROT.y * ROT.y);
    const nl = Math.hypot(nx, nz);
    if (nl > 1e-3) { c.hx = nx / nl; c.hz = nz / nl; c.slope = ny / nl; }
    const v = cc.velocity(VEL);
    if (!p) { c.v = Math.hypot(v.x, v.z); return; }
    // (how fast it's going the way its lane goes, for those behind)
    c.seg = pose(p, c.s, 0, c.seg);
    for (let k = 0; k < 2; k++) {
      c.s = Math.max(0, Math.min(p.len, c.s + (c.x - OX) * OTX + (c.z - OZ) * OTZ));
      c.seg = pose(p, c.s, 0, c.seg);
    }
    c.lat = (c.x - OX) * -OTZ + (c.z - OZ) * OTX;
    c.v = Math.max(0, (v.x * OTX + v.z * OTZ) * c.dir);
    // (the strip of road it blocks: as long as it is across the road, as wide along)
    const along = Math.abs(c.hx * OTX + c.hz * OTZ), across = Math.abs(c.hx * OTZ - c.hz * OTX);
    const half = across * c.kind.length / 2 + along * c.kind.width / 2;
    c.lo = c.lat - half; c.hi = c.lat + half; c.tail = c.lat;
  }
}

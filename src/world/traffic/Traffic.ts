import * as THREE from "three";
import type { PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import { CrashCar, HIT, headingRot, reaction, type CarBody, type Reaction } from "./crash";
import { rng } from "../kit/Kit";
import type { Road } from "./roads";
import { STOP_LINE, cycleFor, cycleLength, lightAt, phasesOf, type Cycle, type Light, type SignalPoint } from "./signals";
import { VEHICLES, carLods, pickVariant, pickVehicle, wheelbase, type CarLods, type VehicleKind } from "./vehicles";
import { addCarInstances, carMaterial, syncCarSky } from "./carMaterial";
import { PART } from "./carMesh";
import { CarGlow, RoadPools, lampDark, lampLevel, stepLamp, type LampLevels } from "./carGlow";
import { PlateBatch, trafficPlate, type PlateNo } from "./plates";
import { rollAngle, steerFromArc, WHEEL_DETAIL, WheelBatch, type WheelSpot } from "./wheels";
import { shownTurn, spokeBlur, STANDING } from "./tyreSquash";
import { CarShadows } from "./carShadows";
import { GroundShade } from "./groundShade";
import { sendFirst } from "./upload";
import { roadBias, roadClass, trafficLevel, type RoadClass } from "../life/rhythm";

/**
 * The traffic around the player: Kuwait's vehicles driving the road network, on the right.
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
/** a road's end joins a road passing this near, m */
const JOIN = 14;
/** the ground is kept in squares of this size to find the roads near a point, m */
const CELL = 128;
/** how drivers follow: seconds behind the one ahead, the gap when stopped (m), easy and hardest braking (m/s²) */
const HEADWAY = 1.1, STILL = 2, BRAKE = 3, HARD = 9;
/** headlamps light the road under vehicles this near the focus, m */
const POOL_IN = 130;
/** the full shape is drawn no further than this from the eye, m */
const NEAR_SHAPE = 25;
/** a vehicle this near the player may cast a shadow that's seen, m */
const CAST = 80;
const PART_HEAD = PART.HEAD;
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
/** seconds a vehicle is refused its turn at a junction before it takes it */
const STALE = 40;
/** turning back through a median: how much of the inside lane's traffic does (about one in ten), how far before the opening's middle the turn starts (m), and how fast it's taken (m/s) */
const U_SHARE = 0.1, U_LEAD = 4.5, U_SPEED = 4;
/** drivers think about an opening from this far off, m */
const U_SEE = 95;
/** which road's traffic goes first where two cross */
const RANK: Record<Road["kind"], number> = { track: 0, street: 1, main: 2, highway: 3 };

/** a road as traffic sees it: its centre line measured out, and who's on it */
class Path {
  readonly n: number;
  readonly x: Float64Array;
  readonly z: Float64Array;
  /** how far along each point is, m */
  readonly cum: Float64Array;
  readonly ys: Float64Array | null;
  readonly len: number;
  readonly lanes: number;
  readonly laneW: number;
  readonly twoWay: boolean;
  /** it knows its own height (otherwise the ground's is asked for) */
  readonly own: boolean;
  /** corners are rounded over this distance either side, m */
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
    for (let i = 1; i < this.n; i++) this.cum[i] = this.cum[i - 1]! + Math.hypot(xs[i]! - xs[i - 1]!, zs[i]! - zs[i - 1]!);
    this.len = this.cum[this.n - 1] ?? 0;
    this.lanes = Math.max(1, Math.round(road.lanes) || 1);
    this.twoWay = !road.oneWay;
    this.laneW = road.width / (this.lanes * (this.twoWay ? 2 : 1));
    this.own = !!road.ys || road.y !== undefined;
    this.round = Math.min(12, Math.max(4, road.width * 0.6));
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
  /** how likely it's taken, and how fast, m/s */
  w: number;
  vt: number;
  /** it swings round onto the same road's other side, across all the lanes on the way to its own */
  round?: boolean;
}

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
  /** crashed (a wreck): seconds since, and how it's turned (it may be spun or tipped any way); `ind` 2 is its hazard lights */
  wrecked: boolean; crashT: number; q: { x: number; y: number; z: number; w: number };
  /** a wreck's driver getting out to look (it's stopped, on its wheels, and they've a mind to) */
  leave: boolean;
}

/** A crash in the traffic: which vehicle, where, and how hard it was hit (m/s of change in its velocity). */
export interface CrashEvent { uid: number; x: number; y: number; z: number; knock: number; kind: VehicleKind }

interface Piece { path: Path; s0: number; s1: number; w: number; cls: number }
interface Cell { pieces: Piece[]; w: number; wk: Float64Array; bw: number }
/** roads put in together and taken away together (`addRoads`): their paths, where their pieces are filed, the lights and junctions they brought */
interface Group { paths: Path[]; filed: { key: number; piece: Piece }[]; signals: Signal[]; nodes: number[] }
interface Fleet { mesh: THREE.InstancedMesh; n: number; wheels: WheelSpot[]; base: number; lamp: THREE.InstancedBufferAttribute; paint: THREE.InstancedBufferAttribute }
/** a kind's look: its shapes at each level of detail, and the fleets drawing them (made when first wanted) */
interface Look { lods: CarLods; fleets: (Fleet | null)[]; wheels: WheelSpot[]; base: number; front: number; rear: number; spread: number }
interface Solid { body: CrashCar | null; car: Car | null }

class Car {
  alive = false;
  /** its own number for good (a new one each time the slot's used again) */
  uid = 0;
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
  /** speed, m/s, and how the driver is: keenness (× the road's speed), pull-away (m/s²) */
  v = 0;
  keen = 1;
  accel = 2;
  /** where it's drawn: position, heading (a unit vector), climb (rise per metre forward) */
  x = 0; y = 0; z = 0;
  hx = 0; hz = 1;
  slope = 0;
  /** sideways speed, smoothed, m/s */
  lv = 0;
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
  /** the lights it's going through whatever they show (too close to pull up when they changed), and seconds held at a line */
  ran: Signal | null = null;
  late = 0;
  /** turning from one road to another: along a curve (four points: x, z each), `tu` of the way, `tl` metres long */
  turning = false;
  readonly curve = new Float64Array(8);
  tu = 0;
  tl = 1;
  entry = 0;
  turnV = Infinity;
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
const POS = { x: 0, y: 0, z: 0 }, ROT = { x: 0, y: 0, z: 0, w: 1 }, VEL = { x: 0, y: 0, z: 0 };

const cellKey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);
const _pv = new THREE.Matrix4(), _pt = new THREE.Vector3(), _ball = new THREE.Sphere();
/** a road's class by its name and kind alone (no strips: those are known from what lines them) */
const defaultClass = (road: Road): RoadClass => roadClass(road);

function seen(c: Car): Seen {
  return { id: 0, uid: 0, x: 0, y: 0, z: 0, yaw: 0, speed: 0, kind: c.kind, variant: 0, slope: 0, steer: 0, spin: 0, head: 0, braking: false, ind: 0, held: false, wrecked: false, crashT: 0, q: { x: 0, y: 0, z: 0, w: 1 }, leave: false };
}

function fillSeen(o: Seen, c: Car, i: number): Seen {
  o.id = i; o.uid = c.uid; o.x = c.x; o.y = c.y; o.z = c.z; o.yaw = Math.atan2(c.hx, c.hz); o.speed = c.v; o.kind = c.kind;
  o.variant = c.variant; o.slope = c.slope; o.steer = c.steer; o.spin = c.spin; o.head = c.head; o.braking = c.braking; o.ind = c.ind; o.held = c.held;
  o.wrecked = c.wreck !== null; o.crashT = c.crashT;
  const out = c.react?.outAt ?? null;
  o.leave = c.wreck !== null && out !== null && c.crashT > out && c.wreck.still && 1 - 2 * (c.qx * c.qx + c.qz * c.qz) > 0.9;
  if (c.wreck) { o.q.x = c.qx; o.q.y = c.qy; o.q.z = c.qz; o.q.w = c.qw; } else headingRot(c.hx, c.hz, c.slope, o.q);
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
 * Where something `s` metres along a path and `lat` right of its centre line is (OX, OY, OZ), which
 * way the path runs there (OTX, OTZ) and how it climbs (OSL), with the corners rounded off.
 */
function pose(p: Path, s: number, lat: number, hint: number): number {
  const a = p.round;
  const i = along(p, s - a, hint);
  const ax = PX, ay = PY, az = PZ;
  const j = along(p, s + a, i);
  let tx = PX - ax, tz = PZ - az;
  const l = Math.hypot(tx, tz);
  if (l > 1e-6) { tx /= l; tz /= l; }
  else { const sl = p.cum[j + 1]! - p.cum[j]!; tx = (p.x[j + 1]! - p.x[j]!) / sl; tz = (p.z[j + 1]! - p.z[j]!) / sl; }
  OX = (ax + PX) / 2 - tz * lat;
  OZ = (az + PZ) / 2 + tx * lat;
  OY = (ay + PY) / 2;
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

/** How hard a driver doing `v` brakes for something `gap` metres ahead doing `vl` (0 or less, m/s²). */
function follow(v: number, gap: number, vl: number, c: Car, still = STILL): number {
  const want = still + Math.max(0, v * HEADWAY + v * (v - vl) / (2 * Math.sqrt(c.accel * BRAKE)));
  const g = gap > 0.05 ? gap : 0.05;
  return -c.accel * want * want / (g * g);
}

/** Work out the strip of road a vehicle takes up, its lane's middle being at `mid`. */
function span(c: Car, mid: number): void {
  const h = c.kind.width / 2;
  if (h < 0.5) { c.lo = c.lat - h; c.hi = c.lat + h; }
  else { c.lo = Math.min(c.lat, mid) - h; c.hi = Math.max(c.lat, mid) + h; }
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
  return c.kerb ? lanes - 1 : Math.min(c.lane, lanes - 1);
}

export class Traffic {
  readonly max: number;
  private readonly world: PhysicsWorld | null;
  private readonly groundY: ((x: number, z: number) => number) | null;
  private readonly random: () => number;
  private readonly paths: Path[] = [];
  private readonly cells = new Map<number, Cell>();
  private readonly cars: Car[] = [];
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
  /** how many the roads round the focus want now */
  wanted = 0;
  private readonly bias = new Float64Array(CLASSES.length).fill(1);
  private readonly frustum = new THREE.Frustum();
  private viewing = false;
  /** draw those out of the camera's view too (another one's looking: the phone's) */
  allRound = false;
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
  readonly obstacles: { x: number; y: number; z: number; r: number }[] = [];
  private readonly foundPool: Seen[] = [];
  /** where the matrices of the vehicles drawn by something else are put (for the light their lamps throw on the road) */
  private readonly spare: Float32Array;
  private serial = 0;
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
    for (let i = 0; i < this.max; i++) this.cars.push(new Car());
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
        for (const o of at) o.p.links[o.e] = null;
        at.push({ p, e });
      }
    }
    this.groups.set(key, g);
    if (signals.length) g.signals = this.wire(signals);
  }

  /** Take a group of roads away again: the vehicles on them go with them, and those about to turn onto them think again. */
  removeRoads(key: string): void {
    const g = this.groups.get(key);
    if (!g) return;
    this.groups.delete(key);
    for (const p of g.paths) p.gone = true;
    for (const c of this.cars) {
      if (!c.alive) continue;
      if (c.path!.gone) {
        if (c.solid >= 0) this.letGo(this.solids[c.solid]!);
        this.remove(c);
        continue;
      }
      if (c.link?.path.gone && !c.turning) { c.link = null; c.plan = 0; if (c.jn) this.leave(c); }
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
        for (const o of at) o.p.links[o.e] = null;
        if (!at.length) { this.byNode.delete(node); this.nodeJunctions.delete(node); }
      }
    }
    // (and whatever else was told of them: links onto them, lights that were theirs)
    const lost = new Set(g.signals);
    for (const p of this.paths) {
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
    return phase < 0 ? null : lightAt(best.cycle, phase, this.clock);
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
    this.lastX = fx; this.lastZ = fz;
    if (dt > 0.1) dt = 0.1;
    this.clock += dt;
    this.step++;
    // (knocked off their way in the steps just gone: crashed)
    if (this.world && dt > 0) this.hits();
    if (dt > 0) for (const c of this.cars) if (c.alive) this.drive(c, dt, fx, fy, fz);
    this.spawnIn -= dt;
    if (fresh || this.spawnIn <= 0) {
      this.spawnIn = 0.2;
      this.populate(fx, fz, fresh);
      if (!fresh) this.thin(fx, fz);
    }
    this.draw(dt, fx, fz);
    if (this.world && dt > 0) this.solidify(dt, fx, fz);
  }

  /** The vehicles within `r` of a point (the list and what's in it are used again by the next call: copy what you keep). */
  near(x: number, z: number, r: number): Seen[] {
    const out = this.found, pool = this.foundPool, cars = this.cars;
    out.length = 0;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]!;
      if (!c.alive || (c.x - x) ** 2 + (c.z - z) ** 2 > r * r) continue;
      const n = out.length, o = pool[n] ?? (pool[n] = seen(c));
      fillSeen(o, c, i);
      out.push(o);
    }
    return out;
  }

  /** The vehicle with this `uid` (a copy), or null if it's gone. */
  find(uid: number): Seen | null {
    const i = this.indexOf(uid);
    return i < 0 ? null : fillSeen(seen(this.cars[i]!), this.cars[i]!, i);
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
   * Take this vehicle off the roads for good (it's someone else's now: the player has taken it): it
   * leaves its lane, its junction and its body in the physics world at once, and the traffic carries
   * on round where it was. Returns it as it was last, or null if it's gone.
   */
  release(uid: number): Seen | null {
    const i = this.indexOf(uid);
    if (i < 0) return null;
    const c = this.cars[i]!, out = fillSeen(seen(c), c, i);
    if (c.solid >= 0) this.letGo(this.solids[c.solid]!);
    this.remove(c);
    return out;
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
        c.link = u.links[e] ?? (u.links[e] = { path: p, dir: -c.dir, entry: u.s - c.dir * U_LEAD, junction: null, ex: 0, ez: 0, reach: 0, side: -1, lead: U_LEAD, adv: 0, straight: -1, w: 1, vt: U_SPEED, round: true });
        c.lead = U_LEAD;
        c.plan = 1;
        if (c.jn) this.leave(c);
        this.foresee(c, c.link, u.s);
        return;
      }
      if (c.want || c.offered === u || c.lane !== 0 || d < 45 || d > U_SEE) continue;
      c.offered = u;
      if (this.random() >= U_SHARE || roundTo(c.kind, u.path, 0) < 0) continue;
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
    if (d2 > GONE * GONE) { this.remove(c); return; }
    if (c.wreck) { this.wrecked(c, dt, d2); return; }
    const opens = c.turning || c.u ? null : p.opens[c.dir > 0 ? 1 : 0];
    if (opens) this.offer(c, p, opens); else if (c.want && !c.turning) c.want = null;
    // where its road ends for it: at the opening it's turning back through, or at the road's own end
    const end = c.u ? c.u.s : c.dir > 0 ? p.len : 0;
    if (!c.turning && c.plan === 0 && (end - c.s) * c.dir < 50) this.decide(c);
    const link = c.turning ? null : c.link;
    c.pri = RANK[p.road.kind] * 2 + (c.turning || link ? 0 : 1);
    let toTurn = c.turning ? Infinity : (end - c.s) * c.dir - (link ? c.lead : 0);

    // how fast it would go with nothing in the way: slower into a turn
    let v0 = Math.max(1, p.road.speed * kind.speed * c.keen);
    const vt = c.turning ? c.turnV : link ? link.vt : Infinity;
    if (vt < v0) v0 = Math.min(v0, c.turning ? vt : Math.sqrt(vt * vt + 3.6 * Math.max(0, toTurn)));
    // (and towards an opening it means to turn back through, on a road further on)
    if (c.want) v0 = Math.min(v0, Math.sqrt(U_SPEED * U_SPEED + 3.6 * Math.max(0, c.gap - U_LEAD)));
    // what's in the way: `brake` the hardest it makes the driver brake, `room` how far it may still go
    let brake = 0, room = Infinity, held = false;
    // (kept waiting too long, it stops giving way to all but what's right on top of it)
    const pushing = c.push > 0, stop = c.v * c.v / (2 * HARD);
    if (pushing) c.push -= dt;

    // the one ahead on the same road (anything it would touch, whatever lane that's in)
    let mid = p.offset(c.dir, c.lane);
    let leader: Car | null = null, gap = Infinity, laneGap = Infinity, laneV = 0, beside = false;
    for (const o of p.cars) {
      if (o === c || o.dir !== c.dir) continue;
      const ds = (o.s - c.s) * c.dir;
      if (ds > 160) continue;
      const g = ds - (L + o.kind.length) / 2, m = slim || o.kind.width < 1 ? 0.05 : 0.2;
      const inLane = slim && o.lo < mid + W / 2 + m && o.hi > mid - W / 2 - m;
      if (ds <= 0) {
        // (a scooter alongside something in its lane stays out at the edge till it's well past)
        if (inLane && -ds - (L + o.kind.length) / 2 < 2) beside = true;
        continue;
      }
      if (g < gap && c.lo < o.hi + m && o.lo < c.hi + m) { gap = g; leader = o; }
      if (inLane && g < laneGap) { laneGap = g; laneV = o.v; }
    }
    // (moving over to another lane, round one that's only in the lane it's leaving (a queue, a wreck):
    // it may edge up closer to it, and pulls out even from a standstill)
    const over = !slim && Math.abs(c.lat - mid) > 0.3;
    if (leader) {
      const round = over && (leader.hi < mid - W / 2 - 0.1 || leader.lo > mid + W / 2 + 0.1);
      brake = Math.min(brake, follow(c.v, gap, leader.v, c, round ? 0.8 : STILL));
      room = Math.min(room, gap - 0.4);
      if (gap < 30 && leader.v < v0 * 0.7 && c.v < v0 * 0.8) c.stuck += dt; else if (c.stuck > 0) c.stuck = Math.max(0, c.stuck - dt);
    } else if (c.stuck > 0) c.stuck = Math.max(0, c.stuck - dt);
    if (slim) {
      if (laneGap < 16 && laneV < v0 * 0.75) c.filter = true; else if (laneGap > 24 && !beside) c.filter = false;
    } else if (c.stuck > 2.5 && p.lanes > 1 && !c.turning && !c.kerb && !c.u && !c.want && toTurn > 80) {
      c.stuck = 1;
      this.overtake(c);
      mid = p.offset(c.dir, c.lane);
    }

    // a traffic light ahead: at red, or at amber with room to pull up, it stops at the line. (Past the
    // line it's in the junction, and clears it.)
    let halted = false;
    const st = c.u ? null : p.stops[c.dir > 0 ? 1 : 0];
    if (st && (!st.via || c.plan === 0 || (link !== null && link.path === st.via))) {
      const d = (st.s - c.s) * c.dir - L / 2;
      if (d <= -1) { if (c.ran === st.signal) c.ran = null; }
      else if (d < SEE && c.ran !== st.signal) {
        const light = lightAt(st.signal.cycle, st.phase, this.clock);
        if (light !== "green") {
          // (too near to pull up when it changed, it goes through; and nothing waits for ever)
          if (c.late > st.signal.patience || (light === "amber" ? d + 0.3 < c.v * c.v / (2 * EASY) : d + 0.3 < stop)) c.ran = st.signal;
          else {
            brake = Math.min(brake, follow(c.v, d, 0, c, 0.6));
            room = Math.min(room, d);
            halted = true;
          }
        }
      }
    }
    if (halted) { if (c.v < 0.5) c.late += dt; if (c.jn) this.leave(c); c.asked = 0; } else c.late = 0;

    const hx = c.hx, hz = c.hz;
    // the road it's about to join: fall in behind what's on it, give way to what's coming along it,
    // and wait its turn at the junction (with its nose at the line)
    const jn = c.jn ?? (link ? link.junction : null);
    if (link) {
      const B = link.path, d = link.dir, mine = link.entry - d * (c.tl + toTurn);
      // (turning back through the median it crosses every lane on the way to its own, slowly: it wants a longer gap)
      const round = link.round === true, out = B.twoWay ? d : 1;
      const since = round ? (pushing ? 1.5 : 3.5) : pushing ? 0.8 : 2, clear = pushing ? 3 : 6;
      const lat = B.offset(d, laneOn(c, link));
      // (an opening takes one at a time: two coming through from either side would meet in the middle)
      const u = c.u, user = u ? u.user : null;
      let wait = user !== null && user !== c && user.alive && (user.u === u || user.through === u);
      for (const o of B.cars) {
        if (o === c || o.dir !== d) continue;
        if (o.lo > lat + W / 2 + 0.2 || o.hi < lat - W / 2 - 0.2) {
          // not in the lane it's joining. Turning back, it still crosses the lanes inside that one:
          // whatever's moving along them and would be at the opening while it's across them has to pass first
          if (round && (out > 0 ? o.hi < lat : o.lo > lat) && o.v > 1) {
            const up = (link.entry - o.s) * d;
            if (up > -(L + o.kind.length) / 2 - 2 && up < o.v * since * 0.8 + clear) wait = true;
          }
          continue;
        }
        const ds = (o.s - mine) * d, half = (L + o.kind.length) / 2;
        if (ds > half + 2) {
          if (ds < 160) brake = Math.min(brake, follow(c.v, ds - half, o.v, c));
          // (no room to come out the other side: don't go in)
          const past = (o.s - link.entry) * d;
          if (o.v < 1.5 && past < half + 3 && past > -(c.tl + half)) wait = true;
        } else if (ds > -(o.v * since + clear + half)) wait = true;
      }
      // (the opening's its own from when it's about to go)
      if (u) { if (wait) { if (user === c) u.user = null; } else if (toTurn < 6 + L / 2) u.user = c; }
      // (held at a red light it's not at the junction yet)
      const j = halted ? null : link.junction;
      if (j) {
        // (only the front of the queue takes a turn: one held up behind another mustn't hold the junction)
        const close = toTurn < 8 + L / 2 + stop * 1.5, front = !leader || leader.jn === j;
        if (close && !wait && this.passing(c, link, pushing)) {
          // (with never a gap in it, in the end it edges out)
          if (!c.asked) c.asked = this.clock + 1e-6;
          if (this.clock - c.asked <= STALE) wait = true;
        }
        if (c.jn === j) { if (wait || !close || !front) this.leave(c); }
        else if (close && front) { if (wait || !this.free(j, c, link)) wait = true; else this.enter(j, c, link); }
      }
      const line = toTurn - L / 2 - 0.5;
      // (unless it's too late to stop there)
      if (wait && line + 0.2 > stop) {
        brake = Math.min(brake, follow(c.v, line, 0, c, 0.5));
        room = Math.min(room, line + 0.2);
        held = true;
      }
    }

    // the player standing in the way
    {
      const rx = fx - c.x, rz = fz - c.z, f = rx * hx + rz * hz;
      if (f > 0 && Math.abs(rz * hx - rx * hz) < W / 2 + 0.55 && Math.abs(fy - c.y) < 3) {
        const g = f - L / 2 - 0.4;
        if (g < 9 + c.v * c.v / 10) {
          brake = Math.min(brake, follow(c.v, g, 0, c, 1.5));
          room = Math.min(room, g - 0.9);
        }
      }
      // (and anything else told of: the vehicle the player drives)
      for (const o of this.obstacles) {
        const ox = o.x - c.x, oz = o.z - c.z, of = ox * hx + oz * hz;
        if (of <= 0 || Math.abs(oz * hx - ox * hz) >= W / 2 + o.r || Math.abs(o.y - c.y) >= 3) continue;
        const g = of - L / 2 - o.r;
        if (g < 9 + c.v * c.v / 10) {
          brake = Math.min(brake, follow(c.v, g, 0, c, 1.5));
          room = Math.min(room, g - 0.9);
        }
      }
    }

    // anything else across its way (at junctions, mostly)
    {
      const look = 14 + c.v * c.v / 5;
      for (const o of this.cars) {
        if (!o.alive || o === c) continue;
        const same = o.path === p && o.dir === c.dir;
        if (same && !c.turning && !o.turning) continue;
        const rx = o.x - c.x, rz = o.z - c.z, far = rx * rx + rz * rz;
        if (far > 6400 || Math.abs(o.y - c.y) > 3) continue;
        const dot = hx * o.hx + hz * o.hz, ol = o.kind.length, ow = o.kind.width;
        if (!same && !c.turning && dot > -0.75 && dot < 0.75 && !(jn && (o.jn === jn || (o.link && o.link.junction === jn)))) {
          // their ways cross: whoever has the bigger road goes first, or whoever gets there first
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
        const f = rx * hx + rz * hz;
        if (f <= 0 || (dot < -0.35 && !o.turning && !o.wreck)) continue;
        const ad = Math.abs(dot);
        if (Math.abs(rz * hx - rx * hz) > (W + ad * ow + (1 - ad) * ol) / 2 + 0.25) continue;
        const g = f - (L + ad * ol + (1 - ad) * ow) / 2;
        if (g < -1.5) continue;
        // (a jam of stopped traffic across its way, two turning nose to nose, or one in the way that's
        // waiting for this one to clear the junction: in the end it goes through)
        if (pushing && !o.wreck && o.v < 0.3 && (ad < 0.75 || dot < 0 || (c.jn !== null && o.jn !== c.jn && o.link !== null && o.link.junction === c.jn))) continue;
        brake = Math.min(brake, follow(c.v, g, dot > 0 ? o.v * dot : 0, c));
        room = Math.min(room, g - 0.3);
        held = true;
      }
    }
    if (held && c.v < 0.5) {
      c.wait += dt;
      if (c.wait > c.patience) { c.wait = 0; c.push = 4; }
    } else if (c.wait > 0) c.wait = Math.max(0, c.wait - dt * 0.5);

    // a bus's stops
    if (c.kerb) {
      if (c.halt === 0 && p.road.kind === "main" && !c.turning) {
        c.stopIn -= c.v * dt;
        if (c.stopIn <= 0 && toTurn > 60) c.halt = 1;
      } else if (c.halt === 1 && c.v < 0.2) {
        c.halt = 2;
        c.dwell = 6;
      } else if (c.halt === 2) {
        c.dwell -= dt;
        if (c.dwell <= 0) { c.halt = 0; c.stopIn = 180 + this.random() * 320; }
      }
    }

    // speed up or slow down, and go
    const r = c.v / v0;
    let acc = c.accel * (1 - r * r * r * r) + brake;
    if (c.halt === 1) acc = Math.min(acc, -1.5);
    // (held: pulling up firmly where it is, and staying)
    if (c.held) acc = Math.min(acc, -c.accel - Math.min(6, 2.5 + c.v));
    acc = acc < -HARD ? -HARD : acc;
    // (the brake lamps: on when the driver brakes, or holds it still; off again when they pull away or ease off)
    c.braking = c.braking ? acc < -0.25 || (c.v < 0.3 && acc < 0.3) : acc < -0.7;
    // (and the indicator, from 45 m before a turn till it's round)
    if (!c.turning) c.ind = link && link.straight < 0.6 && toTurn < 45 ? -link.side : 0;
    let v = c.halt === 2 ? 0 : Math.max(0, c.v + acc * dt), move = v * dt;
    if (move > room) { move = room > 0 ? room : 0; v = move / dt; }
    c.v = v;

    const y = c.y;
    if (c.turning) {
      c.tu += move / c.tl;
      if (c.tu < 1) {
        const b = c.curve, u = c.tu, w = 1 - u;
        const k0 = w * w * w, k1 = 3 * w * w * u, k2 = 3 * w * u * u, k3 = u * u * u;
        c.x = k0 * b[0]! + k1 * b[2]! + k2 * b[4]! + k3 * b[6]!;
        c.z = k0 * b[1]! + k1 * b[3]! + k2 * b[5]! + k3 * b[7]!;
        const tx = w * w * (b[2]! - b[0]!) + 2 * w * u * (b[4]! - b[2]!) + u * u * (b[6]! - b[4]!);
        const tz = w * w * (b[3]! - b[1]!) + 2 * w * u * (b[5]! - b[3]!) + u * u * (b[7]! - b[5]!);
        const tl = Math.hypot(tx, tz);
        if (tl > 1e-4) { c.hx = tx / tl; c.hz = tz / tl; }
        c.s = c.entry - c.dir * w * c.tl;
        c.y = this.ground(p, c.x, c.z, c.y0 + (c.y1 - c.y0) * u);
        if (move > 0.02) c.slope += ((c.y - y) / move - c.slope) * 0.3;
        return;
      }
      c.turning = false;
      c.through = null;
      this.leave(c);
      c.s = c.entry;
      c.lv = 0;
      move = 0;
    }
    c.s += c.dir * move;
    // across the road: to its lane (a scooter weaves, or rides the lane's edge past a queue; a bus hugs the kerb at a stop)
    const right = p.twoWay ? c.dir : 1;
    let want = mid;
    if (slim) {
      c.phase += dt * c.sway;
      if (!c.filter) want += Math.sin(c.phase) * 0.26 * p.laneW;
      else want += right * (c.lane + 1 < p.lanes ? p.laneW / 2 : c.lane > 0 ? -p.laneW / 2 : p.laneW / 2 - 0.3);
    }
    if (c.halt) want += right * Math.max(0, p.laneW / 2 - W / 2 - 0.15);
    const most = (slim ? 1.8 : 1.2) * dt * Math.min(1, Math.max(v, over ? 1.5 : 0) / 4), dl = want - c.lat;
    const step = dl > most ? most : dl < -most ? -most : dl;
    c.lat += step;
    span(c, mid);
    c.lv += (step / dt - c.lv) * Math.min(1, dt * 6);
    c.seg = pose(p, c.s, c.lat, c.seg);
    c.x = OX; c.z = OZ;
    const fwd = c.dir * Math.max(v, 2);
    const ax = OTX * fwd - OTZ * c.lv, az = OTZ * fwd + OTX * c.lv, al = Math.hypot(ax, az);
    c.hx = ax / al; c.hz = az / al;
    c.y = this.ground(p, OX, OZ, OY);
    if (p.own) c.slope = OSL * c.dir; else if (move > 0.02) c.slope += ((c.y - y) / move - c.slope) * 0.3;

    // the end of the road
    toTurn = (end - c.s) * c.dir - (c.link ? c.lead : 0);
    if (toTurn <= 0) {
      // (a road that comes as a graph may be a piece only a few metres long: come off a turn already at its
      // end, it chooses where next there and then)
      if (!c.link && c.plan === 0 && p.nodes) this.decide(c);
      if (c.link) this.turn(c, c.link); else this.remove(c);
    }
  }

  /** Move over a lane, if there's room, to get by something slow. */
  private overtake(c: Car): void {
    const p = c.path!;
    for (const lane of [c.lane - 1, c.lane + 1]) {
      if (lane < 0 || lane >= p.lanes) continue;
      const lat = p.offset(c.dir, lane), h = c.kind.width / 2 + 0.2;
      let free = true;
      for (const o of p.cars) {
        if (o === c || o.dir !== c.dir || o.lo > lat + h || o.hi < lat - h) continue;
        const ds = (o.s - c.s) * c.dir, half = (c.kind.length + o.kind.length) / 2;
        if (ds > -(o.v * 1.2 + 6 + half) && ds < c.v + 6 + half) { free = false; break; }
      }
      if (free) { c.lane = lane; span(c, lat); return; }
    }
  }

  /** Near the end of its road: choose where to go on to. */
  private decide(c: Car): void {
    const p = c.path!, e = c.dir > 0 ? 1 : 0;
    const links = p.links[e] ?? (p.links[e] = this.linksFrom(p, e));
    // (turns are made from the lane on that side, mostly)
    const right = c.lane === p.lanes - 1 ? 1 : 0.04, left = c.lane === 0 ? 1 : 0.04;
    let total = 0;
    for (const l of links) total += l.w * (l.straight > 0.75 ? 1 : l.side > 0 ? right : left);
    // (heading for an opening further on, it takes the road that leads there)
    const via = c.want ? p.opens[e]?.find(a => a.u === c.want)?.via : null;
    const on = via ? links.find(l => l.path === via) : undefined;
    if (c.want && !on) c.want = null;
    if (total > 0) {
      let at = this.random() * total;
      if (on) c.link = on;
      else for (const l of links) { at -= l.w * (l.straight > 0.75 ? 1 : l.side > 0 ? right : left); if (at < 0 || l === links[links.length - 1]) { c.link = l; break; } }
      // (a right turn from a lane out from the middle starts sooner: the lane's own corner is that much short of the road's)
      const l = c.link!, out = c.lat * (p.twoWay ? c.dir : 1);
      c.lead = l.side <= 0 || l.straight > 0.75 || out <= 0 ? l.lead : Math.min(14, p.len * 0.4, l.lead + out * Math.min(1.5, Math.sqrt((1 - l.straight) / (1 + l.straight))));
      c.plan = 1;
      this.foresee(c, l, e ? p.len : 0);
    } else if (p.road.open?.[e]) {
      // (the road runs on into ground not in yet: it drives off, as it would out of reach)
      c.plan = 2;
    } else if (p.twoWay && p.len > 20) {
      // a dead end: turn round. (On a wide road it swings round within the road's width, as at an
      // opening in a median; on a narrow one it runs a little past the end, where a turning circle is.)
      const endS = e ? p.len : 0;
      if (p.lanes > 1) {
        // (it starts half the turn's width short of the end: each from its own lane, so each has its own way round)
        const to = roundTo(c.kind, p, c.lane), lead = Math.min(12, (c.lane + (to < 0 ? p.lanes - 1 : to) + 1) * p.laneW / 2 + 0.5);
        c.link = { path: p, dir: -c.dir, entry: endS - c.dir * lead, junction: null, ex: 0, ez: 0, reach: 0, side: -1, lead, adv: lead, straight: -1, w: 1, vt: 3, round: true };
      } else c.link = p.back[e] ?? (p.back[e] = { path: p, dir: -c.dir, entry: endS - c.dir * 6, junction: null, ex: 0, ez: 0, reach: 0, side: -1, lead: 0, adv: 6, straight: -1, w: 1, vt: 3 });
      c.lead = c.link.lead;
      c.plan = 1;
      this.foresee(c, c.link, endS);
    } else c.plan = 2;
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
        out.push({ path: q, dir: d, entry: at + d * adv, junction, ex, ez, reach, side, lead, adv, straight, w: straight > 0.75 ? 5 : 1, vt: straight > 0.75 ? Infinity : 5.5 });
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
    const others = (this.byNode.get(node) ?? []).filter(o => !(o.p === p && o.e === e) && !o.p.gone);
    if (!others.length) return out;
    const junction = others.length >= 2 ? this.nodeJunction(node, ex, ez) : null;
    let lead = 0, reach = 0;
    if (junction) for (const o of others) { lead = Math.max(lead, o.p.road.width / 2); reach = Math.max(reach, o.p.road.width / 2 + 2); }
    lead = Math.max(0, Math.min(12, p.len * 0.4, lead));
    for (const o of others) {
      const q = o.p, d = o.e === 0 ? 1 : -1;
      if (d < 0 && !q.twoWay) continue;
      // (into a short piece: not past its end)
      const room = q.len, adv = junction ? Math.min(lead + 7, Math.max(room - 1, room * 0.6)) : Math.min(4, room * 0.5), at = d > 0 ? 0 : q.len;
      along(q, at, 0);
      const bx = PX, bz = PZ;
      along(q, at + d * adv, 0);
      const tl = Math.hypot(PX - bx, PZ - bz) || 1, straight = ((PX - bx) * hx + (PZ - bz) * hz) / tl;
      if (straight < -0.5) continue;
      const side = hx * (PZ - bz) - hz * (PX - bx) < 0 ? -1 : 1;
      out.push({ path: q, dir: d, entry: at + d * adv, junction, ex, ez, reach, side, lead, adv, straight, w: straight > 0.75 ? 5 : 1, vt: straight > 0.75 ? Infinity : 5.5 });
    }
    return out;
  }

  /** The junction at a node (made the first time it's wanted): lit if a junction with lights is there. */
  private nodeJunction(node: number, x: number, z: number): Junction {
    let j = this.nodeJunctions.get(node);
    if (j) return j;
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
    const claim = j.claim !== null && j.claim !== c && j.claim.alive && this.step - j.claimAt <= 2 ? j.claim : null;
    let ok = !claim;
    if (ok && j.inside > 0) {
      const own = j.from === c.path && j.dir === c.dir;
      // (at lights whoever's inside is on its own road or the one facing it, or is the last of the other road's clearing)
      if (j.lights) { const simple = link.straight > 0.75 || link.side > 0; ok = own ? !j.mixed || simple : j.straight && simple && Math.abs(c.hx * j.hx + c.hz * j.hz) > 0.7; }
      else { const straight = link.straight > 0.75; ok = own ? !j.mixed || straight : j.straight && straight && c.hx * j.hx + c.hz * j.hz < -0.7; }
    }
    // (refused for too long, it goes anyway: whatever's inside may itself be waiting on it)
    if (!ok && c.asked > 0 && this.clock - c.asked > STALE) ok = true;
    if (!ok) {
      if (!c.asked) c.asked = this.clock + 1e-6;
      if (!claim || c.asked < claim.asked) { j.claim = c; j.claimAt = this.step; }
    }
    return ok;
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
    if (j.claim === c) j.claim = null;
  }

  private leave(c: Car): void {
    if (c.jn) c.jn.inside--;
    c.jn = null;
  }

  /** Is traffic that doesn't stop at this junction (it's on a road running through it) about to pass? */
  private passing(c: Car, link: Link, pushing: boolean): boolean {
    const j = link.junction, p = c.path;
    for (const o of this.cars) {
      if (!o.alive || o === c || o.jn === j || (o.link && o.link.junction === j) || (o.path === p && o.dir === c.dir)) continue;
      // (what's standing isn't passing: two held up at junctions side by side would wait on each other for ever)
      if (pushing && o.v < 0.3) continue;
      const jx = link.ex - o.x, jz = link.ez - o.z, al = jx * o.hx + jz * o.hz;
      if (al < -(o.kind.length / 2 + link.reach) || al > (pushing ? 4 + o.v * 1.2 : 10 + o.v * 3) + link.reach) continue;
      if (Math.abs(jx * o.hz - jz * o.hx) < link.reach && Math.abs(o.y - c.y) < 3) return true;
    }
    return false;
  }

  /** Having chosen a link: work out how long the turn into it will be (to judge the traffic it'll join). */
  private foresee(c: Car, link: Link, end: number): void {
    const p = c.path!;
    pose(p, end - c.dir * c.lead, c.lat, c.seg);
    this.curve(c, link, OX, OZ, OTX * c.dir, OTZ * c.dir);
  }

  /** The curve from a place and heading on one road to a vehicle's lane on the next (leaves that lane's pose in OX …). */
  private curve(c: Car, link: Link, x: number, z: number, hx0: number, hz0: number): number {
    const B = link.path, d = link.dir, seg = pose(B, link.entry, B.offset(d, laneOn(c, link)), 0);
    const hx = OTX * d, hz = OTZ * d, dist = Math.hypot(OX - x, OZ - z);
    // (swinging round through a median: near enough a half circle)
    const k = link.round ? dist * 0.67 : link.straight < -0.5 ? Math.max(4, dist) : Math.min(12, Math.max(1, dist * 0.4));
    const b = c.curve;
    b[0] = x; b[1] = z;
    b[2] = x + hx0 * k; b[3] = z + hz0 * k;
    b[4] = OX - hx * k; b[5] = OZ - hz * k;
    b[6] = OX; b[7] = OZ;
    c.tl = Math.max(1, (dist + 2 * k + Math.hypot(b[4] - b[2], b[5] - b[3])) / 2);
    return seg;
  }

  /** Leave this road for the next, along a curve from where it is to its lane there. */
  private turn(c: Car, link: Link): void {
    const from = c.path!, B = link.path, d = link.dir;
    if (link.junction && c.jn !== link.junction) { this.leave(c); this.enter(link.junction, c, link); }
    if (c.u) { c.u.user = c; c.through = c.u; }
    const lane = laneOn(c, link), lat = B.offset(d, lane);
    const seg = this.curve(c, link, c.x, c.z, c.hx, c.hz);
    if (from !== B) {
      from.cars.splice(from.cars.indexOf(c), 1);
      B.cars.push(c);
      c.path = B;
    }
    c.dir = d; c.lane = lane; c.lat = lat; c.seg = seg;
    span(c, lat);
    c.entry = link.entry;
    c.s = link.entry - d * c.tl;
    c.tu = 0;
    c.turning = true;
    c.turnV = link.vt;
    c.y0 = c.y; c.y1 = OY;
    c.ind = link.straight < 0.6 ? -link.side : 0;
    c.plan = 0; c.link = null; c.u = null; c.asked = 0;
    c.filter = false; c.stuck = 0; c.halt = 0;
  }

  // ---- coming and going --------------------------------------------------------------------------

  private remove(c: Car): void {
    if (c.wreck) {
      c.wreck.dispose();
      c.wreck = null; c.react = null;
      this.wrecks.splice(this.wrecks.indexOf(c), 1);
    }
    const list = c.path!.cars;
    list.splice(list.indexOf(c), 1);
    this.leave(c);
    c.alive = false;
    c.path = null; c.link = null; c.want = null; c.u = null; c.through = null; c.offered = null; c.ran = null;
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
      if (!c.alive || !c.shown || c.held || c.solid >= 0 || c.wreck) continue;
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
    const want = this.wanted = Math.min(Math.round(this.max * level), Math.round(total * level));
    for (let tries = fresh ? this.max * 4 : 6; tries > 0 && this.alive < want; tries--) this.spawn(fx, fz, fresh ? 50 : NEAR);
  }

  /** Try to put one more vehicle on a road, no nearer the focus than `nearest`. */
  private spawn(fx: number, fz: number, nearest: number): boolean {
    const rnd = this.random;
    let at = rnd() * this.aroundW, cell = this.around[0]!;
    for (let i = 0; i < this.aroundN; i++) { cell = this.around[i]!; at -= cell.bw; if (at < 0) break; }
    at = rnd() * cell.bw;
    let piece = cell.pieces[0]!;
    for (const q of cell.pieces) { piece = q; at -= q.w * this.bias[q.cls]!; if (at < 0) break; }
    // (what drives on each kind of road: catalog.ts's MIX, from the models loaded so far)
    const p = piece.path, kind = pickVehicle(rnd(), p.road.kind);
    if (!kind) return false;
    const variant = pickVariant(kind, rnd()), s = piece.s0 + rnd() * (piece.s1 - piece.s0);
    const slow = kind.speed < 0.82 || kind.width < 1;
    const lane = slow ? p.lanes - 1 : Math.min(p.lanes - 1, Math.floor(rnd() * p.lanes));
    let dir = p.twoWay && rnd() < 0.5 ? -1 : 1;
    const keen = 0.8 + rnd() * 0.35, toss = rnd(), patience = 2.5 + rnd() * 4, phase = rnd() * 6.28, stopIn = 60 + rnd() * 300;
    const seg = pose(p, s, 0, 0);
    // (mostly heading the player's way, so the roads near them stay busy)
    if (p.twoWay && toss < 0.5 && (OTX * (fx - OX) + OTZ * (fz - OZ)) * dir < 0) dir = -dir;
    const lat = p.offset(dir, lane);
    pose(p, s, lat, seg);
    const d2 = (OX - fx) ** 2 + (OZ - fz) ** 2;
    if (d2 < nearest * nearest || d2 > FAR * FAR) return false;
    // (not out of nothing in front of the camera)
    if (this.viewing && nearest >= NEAR && d2 < SHOWN * SHOWN && this.frustum.containsPoint(_pt.set(OX, OY + 1, OZ))) return false;
    // room in the lane: clear ahead, and far enough in front of whoever's coming up behind
    let ahead = Infinity, aheadV = 0;
    for (const o of p.cars) {
      if (o.dir !== dir || o.lo > lat + kind.width / 2 + 0.2 || o.hi < lat - kind.width / 2 - 0.2) continue;
      const ds = (o.s - s) * dir, half = (kind.length + o.kind.length) / 2;
      if (ds >= 0) { if (ds - half < 6) return false; if (ds - half < ahead) { ahead = ds - half; aheadV = o.v; } }
      else if (-ds - half < 6 + o.v * 1.5) return false;
    }
    let c: Car | null = null;
    for (const o of this.cars) {
      if (!o.alive) c ??= o;
      else if ((o.x - OX) ** 2 + (o.z - OZ) ** 2 < ((kind.length + o.kind.length) / 2 + 2) ** 2) return false;
    }
    if (!c) return false;
    const v0 = p.road.speed * kind.speed * keen;
    c.alive = true;
    c.uid = ++this.serial;
    c.plate = trafficPlate(c.uid, kind.category);
    c.kind = kind;
    c.variant = variant;
    c.shown = true;
    c.held = false;
    c.look = this.look(kind, variant);
    c.fleet = null;
    c.lod = 2; c.head = 0; c.brakeT = 0; c.braking = false; c.ind = 0;
    c.path = p; c.dir = dir; c.lane = lane; c.s = s; c.seg = seg; c.lat = lat;
    span(c, lat);
    c.keen = keen;
    c.accel = (kind.speed < 0.75 ? 1.1 : kind.width < 1 ? 2.6 : 2) * (0.7 + keen * 0.3);
    c.v = Math.min(v0 * 0.9, Math.sqrt(aheadV * aheadV + 2 * BRAKE * Math.max(0, Math.min(ahead, 1e4) - 4)));
    // (and not flat out at a red light)
    const st = p.stops[dir > 0 ? 1 : 0];
    if (st) {
      const d = (st.s - s) * dir - kind.length / 2;
      if (d > -1 && lightAt(st.signal.cycle, st.phase, this.clock) !== "green") c.v = Math.min(c.v, Math.sqrt(2 * BRAKE * Math.max(0, d)));
    }
    c.x = OX; c.z = OZ; c.y = this.ground(p, OX, OZ, OY);
    c.hx = OTX * dir; c.hz = OTZ * dir;
    c.slope = p.own ? OSL * dir : 0;
    c.lv = 0;
    c.spin = 0; c.steer = 0; c.fresh = true;
    c.plan = 0; c.link = null; c.turning = false; c.jn = null;
    c.want = null; c.u = null; c.through = null; c.offered = null; c.ran = null; c.late = 0; c.asked = 0;
    c.wait = 0; c.patience = patience; c.push = 0; c.stuck = 0;
    c.phase = phase; c.sway = 0.5 + keen * 0.35; c.filter = false;
    c.kerb = kind.category === "bus"; c.stopIn = stopIn; c.halt = 0; c.dwell = 0;
    c.solid = -1;
    c.wreck = null; c.react = null; c.crashT = 0; c.knock = 0;
    p.cars.push(c);
    this.alive++;
    return true;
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
    l = { lods, fleets: lods.geometries.map(() => null), wheels: lods.wheels, base: wheelbase(lods.wheels), front, rear, spread };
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
      const n = Math.max(1, this.max), { lamp, paint } = addCarInstances(g, n);
      const mesh = new THREE.InstancedMesh(g, carMaterial(), n);
      mesh.name = `traffic ${key}`;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.count = 0;
      this.scene.add(mesh);
      this.fleetOf.set(key, f = { mesh, n: 0, wheels: l.wheels, base: l.base, lamp, paint });
      this.fleets.push(f);
    }
    return (l.fleets[i] = f!);
  }

  private draw(dt: number, fx: number, fz: number): void {
    for (const f of this.fleets) f.n = 0;
    // (by how big it is on the screen: the middling shape's no different to the eye from the full one past
    // 25 m, nor the plain one from it past some 65 m)
    const near = Math.min(NEAR_SHAPE, WHEEL_DETAIL.near), far = WHEEL_DETAIL.far, close = this.closest, mid2 = (far * 0.28) ** 2;
    close.length = 0;
    // (how dark it is for lamps, and whether the halos and pools are wanted)
    const dark = lampDark(), glowing = dark > 0.04, all = this.allRound || !this.viewing, eye = this.eye;
    if (this.scene.fog) syncCarSky((this.scene.fog as THREE.Fog).color);
    for (const c of this.cars) {
      if (!c.alive) continue;
      // the wheels: rolled on as far as it went, the front ones turned to the bend it's on
      const went = Math.hypot(c.x - c.px, c.z - c.pz);
      if (c.fresh || went > 8) c.fresh = false;
      else if (went > 1e-3) {
        const turned = Math.atan2(c.phz * c.hx - c.phx * c.hz, c.phx * c.hx + c.phz * c.hz);
        const want = steerFromArc(turned, went, c.look!.base, 0.6);
        c.steer += (want - c.steer) * (1 - Math.exp(-Math.max(dt, 1e-3) * 9));
        // (how far it went along its nose: a wreck sliding sideways doesn't roll its wheels; and no
        // further a frame than its spokes can be seen to turn)
        const r = c.look!.wheels[0]?.radius ?? 0.35, along = (c.x - c.px) * c.hx + (c.z - c.pz) * c.hz;
        c.spin = rollAngle(c.spin, shownTurn(along / r) * r, r);
        c.blur = dt > 0 ? spokeBlur(along / r / dt, this.frame) : c.blur;
      } else c.blur = 0;
      c.px = c.x; c.pz = c.z; c.phx = c.hx; c.phz = c.hz;
      const d2 = (c.x - fx) ** 2 + (c.z - fz) ** 2;
      c.d2 = d2;
      // whether it's in view, and how much of it is drawn: the nearest in full (as many as have full wheels), then less and less
      _ball.center.set(c.x, c.y + 1, c.z);
      _ball.radius = c.kind.length * 0.6 + 1;
      c.seen = c.shown && (all || this.frustum.intersectsSphere(_ball));
      const e2 = c.e2 = (c.x - eye.x) ** 2 + (c.y - eye.y) ** 2 + (c.z - eye.z) ** 2;
      c.lod = e2 < mid2 ? 1 : e2 < far * far ? 2 : 3;
      if (c.seen && e2 < near * near) close.push(c);
      // its lamps: headlamps on once it's dark enough for this driver (some sooner than others), brake lamps as it brakes
      c.head = stepLamp(c.head, dark > 0.08 + (c.keen - 0.8) * 0.7 ? 1 : 0, dt, 0.35, 0.5);
      c.brakeT = stepLamp(c.brakeT, c.braking ? 1 : 0, dt);
    }
    // (the nearest in full; if there are too many that near, the furthest of those less so)
    if (close.length > WHEEL_DETAIL.nearMax) close.sort((a, b) => a.e2 - b.e2);
    for (let i = 0; i < close.length && i < WHEEL_DETAIL.nearMax; i++) close[i]!.lod = 0;
    if (dt > 0) this.frame += (Math.min(0.1, dt) - this.frame) * 0.1;
    this.wheels.begin();
    this.shade.begin();
    this.plates.begin(this.eye);
    const glow = glowing ? (this.glow ??= new CarGlow(this.scene, 1400)) : this.glow;
    glow?.begin();
    const pooled = this.pooled;
    pooled.length = 0;
    for (let k = 0; k < this.cars.length; k++) {
      const c = this.cars[k]!;
      if (!c.alive) continue;
      // (one drawn by something else, or out of view: its matrix kept apart, for its shadow and the light its lamps throw on the road)
      const f = c.seen ? (c.fleet = this.fleet(c.look!, c.lod)) : null, m = f ? f.mesh.instanceMatrix.array : this.spare, i = f ? f.n++ : k, o = i * 16;
      c.draw = o;
      c.mat = m;
      // its own axes: x to its left… z forward (tipped up the slope), y square to both
      if (c.wreck) rotMatrix(m as Float32Array, o, c.qx, c.qy, c.qz, c.qw);
      else {
        const cp = 1 / Math.hypot(1, c.slope), sp = c.slope * cp;
        m[o] = c.hz; m[o + 1] = 0; m[o + 2] = -c.hx; m[o + 3] = 0;
        m[o + 4] = -c.hx * sp; m[o + 5] = cp; m[o + 6] = -c.hz * sp; m[o + 7] = 0;
        m[o + 8] = c.hx * cp; m[o + 9] = sp; m[o + 10] = c.hz * cp; m[o + 11] = 0;
      }
      m[o + 12] = c.x; m[o + 13] = c.y; m[o + 14] = c.z; m[o + 15] = 1;
      // its lamps (x head, y brake, z reverse, w indicator + 1, the daytime lights always on) and paint
      const head = lampLevel(c.head), brake = lampLevel(c.brakeT), p = c.look!.lods.paint;
      if (f) {
        const la = f.lamp.array, pa = f.paint.array;
        la[i * 4] = head; la[i * 4 + 1] = brake; la[i * 4 + 2] = 0; la[i * 4 + 3] = c.ind + 1;
        if (p) { pa[i * 4] = p.r; pa[i * 4 + 1] = p.g; pa[i * 4 + 2] = p.b; pa[i * 4 + 3] = 0; }
        else pa[i * 4 + 3] = 1;
        this.plates.add(m, o, c.look!.lods.plates[Math.min(c.lod, c.look!.lods.plates.length - 1)]!, c.plate, head);
        if (c.lod === 0) this.addWheels(c, true);
        else if (c.lod < 3) this.addWheels(c, false);
      }
      if (c.d2 < this.shade.reach2) {
        const l = c.look!, w = l.wheels;
        if (w.length > 1) this.shade.add(m, o, c.kind.width / 2, c.kind.length / 2, Math.abs(w[0]!.x), w[0]!.z, w[w.length - 1]!.z, w[0]!.width / 2, c.wreck && c.wreck.grounded < 3 ? 0.4 : 1);
      }
      if (glow) {
        const s = this.lampNow;
        s.head = head; s.brake = brake; s.indicator = c.ind;
        if (f) glow.add(c.look!.lods.lamps, m, o, s, dark);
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
      }
      f.mesh.count = f.n;
      f.mesh.visible = f.n > 0;
    }
  }

  private addWheels(c: Car, full: boolean): void {
    const f = c.fleet!, m = f.mesh.instanceMatrix.array;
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
      headingRot(c.hx, c.hz, c.slope, ROT);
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
      if (k > HIT) this.crash(c, s, k);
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
    const cc = c.wreck!, r = c.react!, p = c.path!;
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
    c.lo = c.lat - half; c.hi = c.lat + half;
  }
}

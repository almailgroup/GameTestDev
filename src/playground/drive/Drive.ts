import * as THREE from "three";
import type { Controls, Input } from "../../engine/core/Input";
import { LAYER_FOLLOW, LAYER_GHOST, type PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import type { Player } from "../../engine/player/Player";
import {
  ALIGHT_SPEED, canBoard, crowded, distanceToBox, distanceToLine, driverInput, exitSpots, heldPush, nearestVehicle, parkingCandidates, pushedAway,
  shoreStop, stranded, uprightness, waterDepth, type DriverInput, type DriverWish, type VehicleSpot,
} from "../../engine/vehicle/logic";
import { burnout, CREEP, easePedal, FOOT, hornNote, REST, settleStop, steerSmooth, type Burn, type Hands, type Roll } from "../../engine/vehicle/logic";
import type { CarHeard } from "../../engine/audio/CarSounds";
import { Stalk, type Signal } from "../../engine/vehicle/stalk";
import { StaticProbe } from "../../engine/vehicle/probe";
import { approachSpot, boardingScript, jackScript, newSample, roomNeeded, seatedScript, type BoardScript, type Person, type Start, type V3 } from "../../engine/animation/Boarding";
import { SteeringHands, wheelAngle, WheelTurn } from "../../engine/animation/Seated";
import { driveSpec, isDriveable, type DriveableName, type DriveSpec } from "../../engine/vehicle/specs";
import { newContact, Vehicle, type SuspensionState, type WheelPose } from "../../engine/vehicle/Vehicle";
import { rng } from "../../world/kit/Kit";
import type { Road } from "../../world/traffic/roads";
import type { CarSpot } from "../../world/env/carSpots";
import { carLods, kindOrNull, pickVariant, vehicleKind, type CarLods, type VehicleKind } from "../../world/traffic/vehicles";
import { catalogModel, MODELS, mixOf, pickModel, type Want } from "../../world/traffic/catalog";
import { isSandKind } from "../../world/traffic/sandKinds";
import { addCarInstances, carMaterial } from "../../world/traffic/carMaterial";
import { WHEEL_DETAIL, WheelBatch, type WheelSpot } from "../../world/traffic/wheels";
import type { LeftCar } from "../../world/real/sharedLife";
import { parkedPlate, PlatePair, plateFor, plateText, type PlateNo } from "../../world/traffic/plates";
import { buildRig, type VehicleRig } from "../../world/traffic/vehicleRig";
import { restSpin } from "../../world/traffic/ParkedCars";
import { blinkAt } from "../../world/traffic/carGlow";
import { ENV } from "../../world/env/shared";
import { loadNear, modelReady, modelsPending } from "../../world/traffic/modelCars";
import { inPlay, modelsInPlay, wantModel } from "../../world/traffic/carPool";
import { cabinOf, DriverBody, personOf, STAND_CLIP, type CabinParts, type Driving } from "./DriverBody";
import { spare } from "./spare";
import { handIcon, handKind } from "../ui/padIcons";
import { speedText, type SpeedUnit } from "../../engine/core/options";
import type { Gauged } from "../ui/Speedometer";
import type { Kept } from "../../engine/core/lens";
import { ChaseCam, drivingShare, type Boarding } from "./ChaseCam";
import { SeatCam } from "./SeatCam";
import type { View } from "../../engine/core/Handover";
import type { Jacker, Taken, TakenDriver } from "./TrafficCabs";
import type { Seen } from "../../world/traffic/Traffic";
import { CrashCar, HIT, impactKind } from "../../world/traffic/crash";
import type { Ground } from "../../engine/vehicle/tyres";
import { TyreFx, type Heard } from "./TyreFx";
import { LASTS, PadFeel, type Felt } from "./padFeel";
import { AtTheWheel } from "./AtTheWheel";
import { CarShadows } from "../../world/traffic/carShadows";
import { GroundShade } from "../../world/traffic/groundShade";
import { blurRim, settle, type StandAt } from "../../world/traffic/stance";
import { pressWheel, shownTurn, spokeBlur, STANDING } from "../../world/traffic/tyreSquash";

/**
 * Driving: vehicles parked about the map that the player can walk up to, get into, drive anywhere
 * (the city's streets, the highways, the causeway, the desert) and get out of again.
 *
 * - Where they are: a few by where the player starts, a couple by each place on the test-spot list
 *   (the city's districts, the country's towns), and 4×4s and pickups at the desert camps (all from
 *   the vehicle catalog: world/traffic/catalog.ts, by category). Each
 *   place's vehicles are parked the first time the player comes within reach of it, on clear, level,
 *   dry ground off the traffic's lanes. `summon` brings one alongside wherever the player is.
 * - Physics: a parked vehicle is a body of its real weight held where it stands while the player's
 *   near it (world/traffic/crash.ts; nothing at all further off): run into, it's shoved as its
 *   weight says, and from then on it's a Jolt vehicle, its handbrake on. The one being driven,
 *   and any just left that are still rolling, are Jolt vehicles (engine/vehicle/Vehicle.ts); once
 *   one's stopped, it's parked again where it stands. A hard knock to the one driven shakes the
 *   camera and the controller (`onImpact` is told).
 * - The sea: the shore stops a vehicle (it won't drive into water deeper than `WADE`); one that ends
 *   up in the sea anyway (off the causeway) is put back where it last stood on dry ground, as is one
 *   that falls out of the world. One on its side or roof is put back on its wheels.
 * - Wheels: drawn apart (world/traffic/wheels.ts). A live vehicle's follow Jolt's exactly (each
 *   one's roll, steering and suspension, drawn between the last two steps as the body is); a
 *   parked one's stay as they were left.
 * - Tyres: each stands on the ground as it's drawn (`standAt`), flattened by the load on it
 *   (world/traffic/tyreSquash.ts), a soft dark under it (groundShade.ts); what they do to the ground
 *   and the air (marks, tracks, dust, smoke, spray) is TyreFx.ts's, from the physics' own slip.
 * - While driving, the player's own body is put away (hidden, and its physics in a layer that meets
 *   nothing) and "where the player is" is the driver's seat, so the traffic, the crowd, the lights
 *   and the map all follow the vehicle.
 */

/** the middle of the head is this far up from its bone, m (a body as made: DriverBody.ts) */
const HEAD_UP = 0.07;

export interface DriveOptions {
  /** the view driving, kept (options.ts): from the driver's seat, or from behind; told when the player changes it */
  seatView?: { get(): boolean; set(on: boolean): void };
  scene: THREE.Scene;
  world: PhysicsWorld;
  stage: HTMLElement;
  camera: THREE.PerspectiveCamera;
  input: Input;
  player: Player;
  /** the walking camera (engine/core/FollowCamera.ts): the look walking up to a vehicle, and handed over to and back from getting in and out */
  follow: {
    snapBehind(target: THREE.Vector3, heading: number, personHeight: number): void;
    turn(dx: number, dy: number): void;
    zoomBy(steps: number): void;
    view(): View;
    takeOver(v: View): void;
    framing(personHeight: number): { height: number; shoulder: number; distance: number; fov: number };
  };
  toast: (text: string) => void;
  /** the places on the test-spot list (the first is where the player starts) */
  spots: readonly { name: string; at: THREE.Vector3; heading: number }[];
  /** the desert camps: quads and buggies are parked there */
  camps?: readonly { x: number; z: number; /** its ground's reach, m: they stand outside it */ r?: number }[];
  /** every road the traffic drives (nothing's parked on them) */
  roads: readonly Road[];
  /** the ground's height (or the sea's top) at a point */
  floorAt: (x: number, z: number, fromY?: number) => number;
  /** the sea's level at a point (-Infinity where there's none) */
  seaAt: (x: number, z: number) => number;
  /** is (x, z) in the city (rather than the country)? */
  cityAt: (x: number, z: number) => boolean;
  /** how dark it is, 0 … 1 (headlights) */
  night: () => number;
  /** the traffic: told where the driven vehicle is (it brakes for it), and asked where it is (summoning) */
  traffic?: {
    obstacles: { x: number; y: number; z: number; r: number; vx?: number; vz?: number }[];
    near(x: number, z: number, r: number): readonly Seen[];
    /** its wrecks near (their tyres mark the road) */
    readonly crashedNear?: readonly CrashCar[];
  } | null;
  /** the crowd: knocked over by a vehicle driven into them */
  crowd?: { barge(at: THREE.Vector3, vel: THREE.Vector3, mass: number, radius: number): unknown; /** the children about, and whoever's with them: no car of his is ever driven into one (spare.ts) */ cared?: readonly THREE.Vector3[] } | null;
  /** taking a car from the traffic (its driver pulled out): TrafficCabs.ts */
  jack?: Jacker | null;
  /** the world's parked cars about (x, z), and one of them handed over: gone from where it stood (real/life/parked.ts) */
  parked?: { near(x: number, z: number, r: number, into: CarSpot[]): CarSpot[]; take(s: CarSpot): boolean; /** as it's drawn in full, if it is (ParkedRigs.ts): it's that that's driven */ rig?(s: CarSpot): { rig: VehicleRig; parts: CabinParts } | null } | null;
  /** what the ground is at a point (for the tyres' grip, their marks and dust); tarmac everywhere if not given */
  ground?: (x: number, y: number, z: number) => Ground;
  /** the height of the ground as it's drawn, about `y` (null: not there yet), to stand parked cars on */
  standAt?: StandAt;
  /** 0 dry … 1 soaked, and the wind on the ground, m/s */
  weather?: () => { wet: number; windX: number; windZ: number };
  /** what the tyres of the car being driven sound like now (each frame) */
  tyres?: (dt: number, h: Heard, wet: number) => void;
  /** the horn of the car being driven, each frame: `on` while it's pressed, where the car is, and its lower note, Hz */
  horn?: (on: boolean, x: number, z: number, pitch: number, dt: number) => void;
  /** what's heard of the car the player's in, each frame: its engine, its door (null: in none) */
  heard?: (dt: number, c: CarHeard | null) => void;
  /** the speedometer: told each frame what to show (null: not driving) */
  dial?: { update(dt: number, g: Gauged | null): void };
  /** an indicator's relay, heard in the cabin: its tick as the lamps come on, its tock as they go out */
  tick?: (tock: boolean) => void;
  /** a phone: fewer marks and puffs */
  mobile?: boolean;
}

/** a vehicle in the world */
interface Car {
  id: number;
  kind: VehicleKind;
  variant: number;
  spec: DriveSpec;
  /** its body as the traffic draws its kind (the car material: paint, glass, chrome), at `lod` */
  mesh: THREE.Mesh;
  /** its kind's shapes (null: not loaded yet): the plainest casts its shadow */
  lods: CarLods | null;
  /** its number plates, on `mesh` (its rig has its own, with the same number) */
  plates: PlatePair;
  /** the level of detail its body's drawn at now (0 the full model … 3 the plainest; + 10 a model's), and whether an open one shows its rider */
  lod: number;
  rider: boolean;
  /** where it is (its origin: the ground under its middle) and how it's turned */
  pos: THREE.Vector3;
  rot: THREE.Quaternion;
  /** parked: held where it stands, with its weight, while the player's near */
  box: CrashCar | null;
  /** being driven, or rolling on after: a Jolt vehicle */
  live: Vehicle | null;
  /** the last two physics steps' poses, to draw between */
  prevPos: THREE.Vector3;
  prevRot: THREE.Quaternion;
  /** seconds it's been still (live, nobody in it) */
  still: number;
  /** brought by `summon` (only one of those at a time) */
  summoned: boolean;
  /** the player's driven it; where it stood first; its number */
  used?: boolean; home: { x: number; z: number }; plate: PlateNo;
  /** where its wheels are drawn, and how each is (the last two steps', to draw between) */
  wheels: WheelSpot[];
  /** which of the physics' wheels (`spec.wheels`, and `pose`) each drawn one is */
  wheelOf: number[];
  pose: WheelPose[];
  prevPose: WheelPose[];
  /** how far round each wheel's drawn (it turns no faster than its spokes can be seen to), and how far round the physics had it then */
  rolled: { shown: number; at: number }[];
  /** parked, waiting to be stood on the ground as it's drawn */
  unsettled: boolean;
  /**
   * Close by (and the one driven): drawn as a rig of moving parts (world/traffic/vehicleRig.ts) in
   * place of `mesh`: its door opens, its steering wheel turns, its lamps light, and the driver sits
   * in it. `parts`: where its door, seat and wheel are, for getting in; `rigWheelOf`: which of the
   * physics' wheels each of the rig's (FL, FR, RL, RR) is.
   */
  rig: VehicleRig | null;
  parts: CabinParts | null;
  rigWheelOf: number[];
  /** taken from the traffic: its driver, still in it (or being pulled out) */
  npc: TakenDriver | null;
  /** its hazard lights left on (they stay on when the driver gets out) */
  hazards?: boolean;
  /** its engine's already running as it's got into (taken from its driver) */
  running?: boolean;
  /** a service has it in hand (a recovery truck at work, a car on its hook): moved by `carry`, held by nothing */
  carried?: boolean;
  /** somebody's, for hire: not his to get into till he's paid for it (game/camp/SandHire.ts) */
  kept?: boolean;
  /** how deep its wheels stood in the sand when it was left, m; `boards`: dug clear since, boards laid under them to drive off on */
  sunk?: number[]; boards?: boolean;
}

/** A vehicle as the phone's services see one (`Drive.services`). */
export interface ServiceCar {
  id: number; x: number; y: number; z: number; yaw: number; speed: number;
  /** 1 on its wheels … 0 on its side … −1 on its roof */
  up: number;
  /** the water it's standing in, m, and whether it's digging itself in: its wheels turning in sand and it going nowhere */
  deep: number; bogged: boolean;
  /** how far down in soft sand its deepest wheel is, m */
  sunk: number;
  driven: boolean; length: number; width: number; height: number;
}

/** a place vehicles get parked round, the first time the player comes near */
interface Site {
  x: number;
  z: number;
  heading: number;
  /** what's parked there: a catalog model's id, or a category or mix (catalog.ts's `Want`) */
  kinds: (DriveableName | Want)[];
  r0: number;
  r1: number;
  seed: number;
  done: boolean;
}

/** a site's vehicles are parked when the player's this near, m */
const SITE_NEAR = 380;
/** a parked vehicle is solid this near the player, and stops being beyond `SOLID_OUT`, m */
const SOLID_IN = 70, SOLID_OUT = 90;
/** drawn this near, m */
const DRAWN = 900;
/** the most Jolt vehicles at once (the one driven and those still rolling after) */
const LIVE_MAX = 3;
/** the room people leave before and behind the vehicle you're in, m */
const ROOM = 0.4;
/** hold the right stick this long to bring a vehicle, s */
const SUMMON_HOLD = 0.8;
/** the main beam flashed: on this long, off between, and on again (s): two clear flashes for each press of its button */
const FLASH_ON = 0.09, FLASH_OFF = 0.08, FLASHES = FLASH_ON * 2 + FLASH_OFF;
/** the road grid's square, m */
const CELL = 64;
/** parked vehicles this near the player are drawn as rigs (at most `RIG_MAX`, the nearest), and go back to plain beyond `RIG_OUT`, m */
const RIG_IN = 28, RIG_OUT = 45, RIG_MAX = 3;
/** walking up to the door: give up (and get in the quick way) after this long, s */
const WALK_UP = 9;
/** and this long getting no nearer to it, s */
const STUCK = 1.6;
/** at the door, its detailed model (its door, its cabin) not in yet: wait for it this long, s, then in without */
const WAIT_FOR = 3;
/** ground a wheel can dig itself into */
const SINKS: ReadonlySet<Ground> = new Set<Ground>(["sand", "dune"]);
/** (no vehicles near) */
const NONE: Drive["debug"] = [];

/** a wheel's damper pushed in faster than this is a kerb, m/s */
const KERB = 0.9;
/** the starter turns this long before the engine catches (as it's heard: CarSounds), s; then its lamps come up over this long, and go down over this */
const CRANK = 0.75, LAMPS_UP = 1.1, LAMPS_DOWN = 0.6;

/** the traffic raises dust this near, m */
const DUSTY = 60;

const V = new THREE.Vector3(), V2 = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0), M4 = new THREE.Matrix4();

export class Drive {
  private readonly cars: Car[] = [];
  private readonly sites: Site[] = [];
  private readonly probe: StaticProbe;
  private readonly wheelBatch: WheelBatch;
  private readonly shade: GroundShade;
  readonly fx: TyreFx;
  private frameDt = 0;
  /** the time between frames, smoothed, s (how much the wheels blur) */
  private frameMean = 1 / 60;
  private readonly drawnPose: WheelPose = { steer: 0, angle: 0, spin: 0, y: 0 };
  /** the bodies, by kind, variant, rider and level of detail (one instance each: its paint, its lamps off) */
  private readonly bodies = new Map<string, THREE.BufferGeometry>();
  private readonly roadCells = new Map<string, Road[]>();
  private readonly chase: ChaseCam;
  private readonly seatCam: SeatCam;
  /** the view's from the driver's seat this frame; the head it's from (put out of its own sight), and its size */
  private inSeat = false;
  /** the car whose windows are clear for it */
  private clearOf: VehicleRig | null = null;
  private seatWanted = false;
  private hidden: { bone: THREE.Bone; size: number } | null = null;
  private readonly prompt = document.createElement("div");
  private readonly lamp: THREE.SpotLight;
  private driven: Car | null = null;
  private nearCar: Car | null = null;
  private wish: DriverWish = { throttle: 0, brake: 0, steer: 0, handbrake: true };
  private steerNow = 0;
  /** asked to get out: braking until slow enough */
  private leaving = false;
  private siteWait = 0;
  private summonHeld = 0;
  /** how many of the big ones the city's been brought (they take turns) */
  private bigTurn = 0;
  private nextId = 1;
  private readonly safe = { pos: new THREE.Vector3(), yaw: 0, set: false, wait: 0 };
  private wet = 0;
  private onSide = 0;
  private promptKey = "";
  private readonly random = rng(96501);
  /** walking up to a vehicle's door to get in: the way there (world, the last is the spot to stand) */
  private approach: { car: Car; path: THREE.Vector3[]; t: number; slow: number; held: { x: number; y: number } | null; looked: boolean; far: boolean; wait: number; rough: boolean; /** the nearest they've come to it, m, and when */ near: number; since: number } | null = null;
  /** what the walk up asks the player for (a direction on the ground, 0 … 1) */
  private readonly walkWish = new THREE.Vector2();
  /** getting in or out, animated: the timeline and how far through it */
  private board: { car: Car; script: BoardScript; t: number } | null = null;
  private readonly sample = newSample();
  /** sitting at the wheel (the timeline's seated pose, for the vehicle being driven) */
  private seated: { car: Car; script: BoardScript } | null = null;
  private driverBody: DriverBody | null = null;
  private person: Person | null = null;
  /** the steering wheel: its turn (radians, + left), the hands on it, the head's turn into corners */
  private readonly wheelShown = new WheelTurn();
  private get wheelTurn(): number { return this.wheelShown.at; }
  private readonly hands = new SteeringHands();
  /** what they do at the wheel besides steer (where they look, how they go with the car, a hand to the horn and the lever); the car's speed and heading a frame ago, and its accelerations from them, m/s² */
  private readonly mind = new AtTheWheel(1, 0.5);
  private went = { fwd: 0, yaw: 0, acc: 0, side: 0 };
  /** the handbrake's own button held */
  private levered = false;
  private readonly posed: Driving = { wheel: 0, throttle: 0, brake: 0, look: 0 };
  /** the pedals as the driver's feet have them (eased), and the last input sent to the vehicle */
  private readonly feet = { throttle: 0, brake: 0 };
  private lastIn: DriverInput = { forward: 0, right: 0, brake: 0, handBrake: 1 };
  /** seconds since asking to get out */
  private leaveT = 0;
  private rigWait = 0;
  /** a car of the traffic's in reach to take (the prompt's showing), and one being held to a stop to be taken (`t`: seconds waiting) */
  private nearTake: Seen | null = null;
  /** the world's own parked car in reach */
  private nearParked: CarSpot | null = null;
  private readonly about: CarSpot[] = [];
  private taking: { uid: number; t: number } | null = null;
  private readonly grabPoint = new THREE.Vector3();
  /** the driven vehicle's velocity the step before (to feel a knock), and the hardest knock since the last frame, m/s */
  private readonly lastVel = new THREE.Vector3();
  private lastFelt: { live: unknown; moved: number } = { live: null, moved: 0 };
  private knock = 0;
  /** seconds the vehicle driven has been in the air, and how fast it was coming down */
  private airborne = 0;
  private falling = 0;
  private readonly spring: SuspensionState = { contact: false, travel: 0, used: 0, force: 0, speed: 0, damper: 0, stop: false };
  /** told of each hard knock to the vehicle driven: its change of speed (m/s) and where */
  onImpact: ((dv: number, at: THREE.Vector3) => void) | null = null;
  /** told once as the horn of the car being driven starts: where the car is and the way it faces */
  onHorn: ((x: number, z: number, yaw: number, y: number) => void) | null = null;
  /** told once for each flash of its main beam: the same */
  onFlash: ((x: number, z: number, yaw: number, y: number) => void) | null = null;
  /** the indicator stalk and the hazard switch of the car being driven */
  private readonly stalk = new Stalk();
  private horning = false;
  /** the main beam held on; seconds since its button was pressed (`FLASHES`: both flashes done); and the lamps lit at the last look (for the relay's tick) */
  private flashing = false;
  private flashT = FLASHES;
  private blinkLit = false;
  /** the pedals under keys (how far down each is), and the triggers' own pull as `steer` last read them */
  private readonly foot = { gas: 0, brake: 0, rt: 0, lt: 0 };
  private readonly asked: DriverWish = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  /** the steering in the driver's hands (logic.ts `steerSmooth`) */
  private readonly rack: Hands = { at: 0, rate: 0 };
  /** how its last stop's going (settleStop) */
  private readonly roll: Roll = { v: 0, t: 0 };
  /** a burnout (logic.ts) */
  private readonly burn: Burn = { on: false, after: false };

  constructor(private readonly o: DriveOptions) {
    this.probe = new StaticProbe(o.world);
    this.chase = new ChaseCam(o.camera);
    this.seatCam = new SeatCam(o.camera);
    this.wheelBatch = new WheelBatch(o.scene, "driveable");
    this.shade = new GroundShade(o.scene, 24);
    CarShadows.in(o.scene).sources.add(this.cast);
    this.fx = new TyreFx(o.scene, !!o.mobile);
    o.world.onStep(() => this.afterStep());
    // the roads, by square, to keep parked vehicles off them
    for (const r of o.roads) {
      const seen = new Set<string>();
      for (const [x, z] of r.pts) for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) {
        const key = `${Math.floor(x / CELL) + dx},${Math.floor(z / CELL) + dz}`;
        if (seen.has(key)) continue;
        seen.add(key);
        (this.roadCells.get(key) ?? this.roadCells.set(key, []).get(key)!).push(r);
      }
    }
    // where vehicles are parked: by the start, by each place, at the camps
    o.spots.forEach((s, i) => {
      const city = o.cityAt(s.at.x, s.at.z);
      // (by the start, a row of the catalog's vehicles, one of each kind it has; by the other places, the city's mix or the country's)
      const kinds: (DriveableName | Want)[] = i === 0 ? showcase()
        : city ? (i % 3 === 0 ? ["taxi", "car"] : i % 3 === 1 ? ["sedan", "pickup"] : ["car", "car"])
        : (i % 2 ? ["pickup", "desert"] : ["desert", "pickup"]);
      this.sites.push({ x: s.at.x, z: s.at.z, heading: s.heading, kinds, r0: i === 0 ? 5 : 7, r1: i === 0 ? 20 : 26, seed: 31 + i * 7, done: false });
    });
    (o.camps ?? []).forEach((c, i) => this.sites.push({ x: c.x, z: c.z, heading: i, kinds: ["desert", "desert"], r0: c.r ?? 22, r1: (c.r ?? 22) + 22, seed: 501 + i * 13, done: false }));
    // the headlights' beam (always there, dark by day: turning a light on or off would rebuild every material)
    this.lamp = new THREE.SpotLight("#fff1d6", 0, 80, 0.55, 0.55, 1.4);
    o.scene.add(this.lamp, this.lamp.target);
    this.prompt.className = "drive-prompt";
    this.prompt.hidden = true;
    o.stage.append(this.prompt);
  }

  /** Is the player driving? */
  get driving(): boolean {
    return this.driven !== null;
  }

  /** Is there a vehicle the player could get into right here (the prompt's showing), or walking up to one? */
  get prompting(): boolean {
    return this.nearCar !== null || this.approach !== null || this.nearTake !== null || this.nearParked !== null || this.taking !== null;
  }

  /** Getting in or out (animated) right now: "approach" walking up to the door, "in", "out", or null. */
  private readonly hear: CarHeard = { id: 0, name: "", x: 0, z: 0, kind: "", kw: 0, nm: 0, on: false, rpm: 0, idle: 0, redline: 1, load: 0, gear: 0, speed: 0, inside: false, door: 0 };
  /** what's heard of the car the player's in (null: in none) */
  private engineHeard(): CarHeard | null {
    const c = this.driven, h = this.hear;
    if (!c) return null;
    const r = c.kind.model.specs, e = c.live?.engine;
    h.id = c.id; h.name = c.kind.name; h.x = c.pos.x; h.z = c.pos.z;
    h.kind = r.engine; h.kw = r.kw; h.nm = r.nm;
    // (it's started from the seat, and stopped as they turn to get out)
    h.on = this.engineOn(c); h.running = !!c.running;
    h.rpm = e?.rpm ?? 0; h.idle = c.spec.idle; h.redline = c.spec.rpm;
    // (the pedal, or in reverse the one that backs it up)
    h.load = e && e.gear < 0 ? Math.max(0, -this.lastIn.forward) : Math.max(0, this.lastIn.forward);
    h.gear = e?.gear ?? 0; h.speed = Math.abs(c.live?.forwardSpeed ?? 0); h.inside = this.inSeat;
    h.door = this.board ? this.sample.door : 0;
    return h;
  }

  get boarding(): "approach" | "in" | "out" | null {
    return this.approach ? "approach" : this.board ? this.board.script.way : null;
  }

  /** The vehicle being driven: what it is, how fast (m/s), its gear. */
  get status(): { name: string; speed: number; gear: number; rpm: number } | null {
    const c = this.driven;
    if (!c?.live) return null;
    return { name: c.spec.label, speed: c.live.forwardSpeed, ...c.live.engine };
  }

  /** The car the player has the wheel of as the other players online are to see it: what it is, how it stands and goes, its lamps (wire.ts `LAMP`). */
  get shown(): { name: string; variant: number; pos: THREE.Vector3; rot: THREE.Quaternion; steer: number; lamps: number } | null {
    const c = this.driven; if (!c || this.board) return null;
    const from = c.rig?.root ?? c.mesh, l = c.rig?.lights.now, s = this.stalk.lamps, full = c.rig?.steering.lockAngle ?? 8;
    return { name: c.kind.name, variant: c.variant, pos: from.position, rot: from.quaternion, steer: THREE.MathUtils.clamp(this.wheelTurn / Math.max(1, full), -1, 1), lamps: (l && l.brake > 0.5 ? 1 : 0) | (l && l.head > 0.5 ? 2 : 0) | (l && l.reverse > 0.5 ? 4 : 0) | (this.beam ? 8 : 0) | (s === 1 || s === 2 ? 16 : 0) | (s === -1 || s === 2 ? 32 : 0) | (this.horning ? 64 : 0) };
  }

  /** The car the player has the wheel of (not one they're getting in or out of), its number, and where and how it goes: for the speed cameras. */
  get atWheel(): { id: number; car: { x: number; y: number; z: number; yaw: number; speed: number; length: number; plate: string } } | null {
    const c = this.driven;
    if (!c?.live || this.board) return null;
    const w = this.wheelOf;
    if (w.id !== c.id) { w.id = c.id; w.car.length = c.spec.length; w.car.plate = plateText(c.plates.plate); }
    w.car.x = c.pos.x; w.car.y = c.pos.y; w.car.z = c.pos.z; w.car.yaw = yawOf(c.rot); w.car.speed = c.live.forwardSpeed;
    return w;
  }
  private readonly wheelOf = { id: -1, car: { x: 0, y: 0, z: 0, yaw: 0, speed: 0, length: 0, plate: "" } };
  /** the headlights' beam of a car without lamps of its own: dark otherwise, and lent then (a speed camera's flash) */
  get spareBeam(): THREE.SpotLight { return this.lamp; }

  /**
   * Once a frame, before the controls: getting in and out (E, or Y on a controller), bringing a
   * vehicle (B, or the right stick held), the prompt, and parking the vehicles of places drawing near.
   * `game`: the game has the controls (no menu, no hover mode); `busy`: the player can't get in now
   * (the phone's out, they're knocked down or getting up). `at`: they're at a door that E opens, or
   * inside a building (no vehicle's offered: not through the wall; and none's brought into a room).
   */
  update(dt: number, game: boolean, busy: boolean, at: "door" | "inside" | null = null): void {
    const { input, player } = this.o;
    const p = player.character.root.position;
    this.siteWait -= dt;
    if (this.siteWait <= 0) { this.siteWait = 0.5; this.parkSites(p); }
    this.solidify(p);
    const pressed = game && (input.tapped("KeyE") || input.padTapped("Y"));
    // (a menu or hover mode has the controls: foot off, handbrake on, until `steer` says otherwise)
    if (!game) this.wish = { throttle: 0, brake: 0, steer: 0, handbrake: true };
    this.rigWait -= dt;
    if (this.rigWait <= 0) { this.rigWait = 0.3; this.rigs(p); }
    // (a car taken from the traffic whose driver's still in it, and that isn't being got into: out they get)
    for (const c of this.cars) {
      if (!c.npc || c.carried) continue;
      if (!c.npc.inside) { c.npc = null; continue; }
      if (!c.npc.pulled && this.approach?.car !== c && !(this.driven === c && this.board)) c.npc.pull(true);
    }
    if (this.driven) {
      const live = this.driven.live;
      const speed = live ? Math.abs(live.forwardSpeed) : 0;
      if (this.board) {
        // pressed again while getting in or out: skip to the end of it (the camera eases over to there)
        if (pressed) { this.board.t = this.board.script.total; this.chase.hold(); }
      } else {
        // pressed again while still rolling slowly: out at once, the old way (jumping out)
        if (pressed && this.leaving && speed <= ALIGHT_SPEED) this.getOut();
        else if (pressed) { this.leaving = true; this.leaveT = 0; }
        if (this.leaving && this.driven) {
          this.leaveT += dt;
          // stopped: get out (animated); still rolling a long while (a slope), out anyway
          if (speed < 0.5) this.alight();
          else if (speed <= ALIGHT_SPEED && this.leaveT > 3) this.getOut();
        }
      }
      this.showPrompt(null);
    } else if (this.approach) {
      this.showPrompt(null);
      // pressed again: straight in
      if (pressed) { const c = this.approach.car; this.approach = null; this.getIn(c); }
      else this.walkUp(dt);
    } else {
      const onFeet = !player.active && player.gettingUp <= 0 && player.body.ground !== "air";
      this.nearCar = game && onFeet && !busy && !at ? this.nearest(p, player.move.heading) : null;
      // (none parked in reach: one of the traffic's, slow or stopped, to take from its driver)
      this.nearParked = !this.nearCar && game && onFeet && !busy && !at ? this.parkedBy(p, player.move.heading) : null;
      this.nearTake = !this.nearCar && !this.nearParked && game && onFeet && !busy && !at && this.o.jack ? this.o.jack.near(p, player.move.heading) : null;
      if (this.taking) this.waitToTake(dt, onFeet && !busy);
      this.showPrompt(this.taking ? null : this.nearCar, this.taking ? null : this.nearTake, this.taking ? null : this.nearParked);
      if (pressed && this.nearCar && canBoard({ onFeet, busy, vehicleSpeed: this.speedOf(this.nearCar) })) this.startApproach(this.nearCar);
      else if (pressed && this.nearParked && !this.taking && canBoard({ onFeet, busy, vehicleSpeed: 0 })) this.takeParked(this.nearParked);
      else if (pressed && this.nearTake && !this.taking) this.takeTraffic(this.nearTake.uid);
    }
    // bring a vehicle: B, or the right stick held in
    this.summonHeld = game && !this.driven && input.padHeld("RS") ? this.summonHeld + dt : 0;
    if (game && !this.driven && (input.tapped("KeyB") || (this.summonHeld >= SUMMON_HOLD && this.summonHeld - dt < SUMMON_HOLD))) { if (at === "inside") this.o.toast("Go outside to bring a vehicle"); else this.summon(); }
    this.switches(dt, game);
    this.showGauge();
  }

  /**
   * The driver's other switches, once a frame: the horn (the left stick pressed in, or B) for as
   * long as it's held; the main beam flashed twice (the right stick pressed in, or F; kept in, it
   * stays on after); the indicators (the D-pad's left and right, or Z and C: again for off) and the hazard
   * lights (its down, or X). Only at the wheel: on foot those buttons are the walker's.
   */
  private switches(dt: number, game: boolean): void {
    const { input } = this.o, c = this.driven;
    const at = game && !!c && !this.board;
    const horn = at && (input.padHeld("LS") || input.keyHeld("KeyB"));
    const flash = at && (input.padHeld("RS") || input.keyHeld("KeyF"));
    if (this.flashT < FLASHES) this.flashT += dt;
    if (c) {
      if (horn && !this.horning) this.onHorn?.(c.pos.x, c.pos.z, yawOf(c.rot), c.pos.y);
      if (flash && !this.flashing) { if (this.flashT >= FLASHES) this.flashT = 0; this.onFlash?.(c.pos.x, c.pos.z, yawOf(c.rot), c.pos.y); }
      if (horn || this.horning) this.o.horn?.(horn, c.pos.x, c.pos.z, hornNote(c.spec.mass), dt);
    } else if (this.horning) this.o.horn?.(false, 0, 0, 0, dt);
    this.horning = horn;
    this.flashing = flash;
    if (at) {
      if (input.padTapped("Left") || input.tapped("KeyZ")) this.stalk.press(1);
      if (input.padTapped("Right") || input.tapped("KeyC")) this.stalk.press(-1);
      if (input.padTapped("Down") || input.tapped("KeyX")) this.stalk.toggleHazards();
    }
    // the view: from behind the car, or from the driver's seat
    if (game && c && (input.padTapped("Touchpad") || input.padTapped("LB") || input.tapped("KeyV"))) this.seatView = !this.seatView;
    // the relay, in step with the lamps: a tick as they come on, a tock as they go out
    const on = !!c && this.stalk.lamps !== 0, lit = on && blinkAt(ENV.time.value) > 0.5;
    if (on && lit !== this.blinkLit) this.o.tick?.(!lit);
    this.blinkLit = lit;
  }

  /** the main beam's on just now: either flash of the two, or held on after them */
  private get beam(): boolean {
    const t = this.flashT;
    return t < FLASHES ? t < FLASH_ON || t >= FLASH_ON + FLASH_OFF : this.flashing;
  }

  /** The driver's switches as they are (for the screen, and tests): what the indicators show (+1 left, −1 right, 2 both), the main beam, the horn. */
  get switched(): { signal: Signal; flash: boolean; horn: boolean } {
    return { signal: this.driven ? this.stalk.lamps : 0, flash: this.beam, horn: this.horning };
  }

  /**
   * What's asked of the car this step, as feet give it: a pedal under a key goes down and comes up
   * over a foot's own time, not all at once (a trigger's pull is passed as it's given, and so is a
   * playtest's wish).
   */
  private footed(dt: number): DriverWish {
    if (this.forced) return this.forced;
    const w = this.wish, f = this.foot, a = this.asked;
    const rt = Math.min(f.rt, w.throttle), lt = Math.min(f.lt, w.brake);
    f.gas = easePedal(f.gas, w.throttle > rt + 1e-3, dt, FOOT.gasDown, FOOT.gasUp);
    f.brake = easePedal(f.brake, w.brake > lt + 1e-3, dt, FOOT.brakeDown, FOOT.brakeUp);
    a.throttle = Math.max(rt, f.gas); a.brake = Math.max(lt, f.brake); a.steer = w.steer; a.handbrake = w.handbrake;
    return a;
  }

  /**
   * The controls while driving (call instead of moving the player): W/S or RT/LT, A/D or the left
   * stick, Space or A for the handbrake; the mouse or right stick looks round. Returns false when
   * not driving (the controls are the player's).
   */
  steer(ctl: Controls, paused: boolean): boolean {
    if (this.approach) {
      const a = this.approach, { follow } = this.o;
      // walking up to the door; a push at the stick (or a key) takes the player back. One still held
      // from before the button was pressed isn't that, till it's let go or turned another way
      if (!paused) {
        a.held ??= heldPush(ctl.moveX, ctl.moveY);
        if (pushedAway(a.held, ctl.moveX, ctl.moveY)) { this.approach = null; return false; }
      }
      // (the look's the player's, as walking anywhere)
      follow.turn(ctl.lookX, ctl.lookY);
      follow.zoomBy(ctl.zoom);
      if (ctl.lookX || ctl.lookY) a.looked = true;
      const w = paused ? 0 : 1;
      this.o.player.control({ x: this.walkWish.x * w, z: this.walkWish.y * w, mode: a.far ? "sprint" : "walk", jump: false, aim: false, aimYaw: this.o.player.move.heading });
      return true;
    }
    if (!this.driven) return false;
    const input = this.o.input;
    const key = (a: string, b: string) => input.keyHeld(a) || input.keyHeld(b);
    const pull = (b: "RT" | "LT") => Math.max(0, (input.padValue(b) - REST) / (1 - REST)), rt = pull("RT"), lt = pull("LT");
    const throttle = Math.max(key("KeyW", "ArrowUp") ? 1 : 0, rt);
    const brake = Math.max(key("KeyS", "ArrowDown") ? 1 : 0, lt);
    this.foot.rt = rt; this.foot.lt = lt;
    // (going backwards it's the other pedal that stops it: this one would only take it back the faster)
    const stopping = this.leaving || paused, back = stopping && (this.driven.live?.forwardSpeed ?? 0) < -CREEP;
    this.wish = {
      throttle: stopping ? (back ? 1 : 0) : throttle,
      brake: stopping ? (back ? 0 : 1) : brake,
      steer: paused ? 0 : ctl.steer,
      handbrake: !paused && (input.keyHeld("Space") || input.padHeld("A")),
    };
    this.levered = this.wish.handbrake;
    // (getting in or out: foot off, handbrake on, wheel straight)
    if (this.board) this.wish = { throttle: 0, brake: 0, steer: 0, handbrake: true };
    // (brought to a stop for them, the menu or the map open or getting out: once it's stopped the brake
    // pedal is reverse, and it would back away by itself for as long as that lasted. The handbrake holds it)
    if (stopping && this.driven.live && Math.abs(this.driven.live.forwardSpeed) < CREEP + 0.3) { this.wish.brake = 0; this.wish.handbrake = true; this.foot.brake = this.foot.lt = 0; }
    if (!paused && !this.inSeat && !this.board && input.padTapped("RB")) this.chase.zoomNext();
    if (this.inSeat) this.seatCam.turn(ctl.lookX, ctl.lookY); else this.chase.turn(ctl.lookX, ctl.lookY, ctl.zoom);
    // (getting in or out, it's between the two cameras' framing: a zoom is both's)
    if (this.board) this.o.follow.zoomBy(ctl.zoom);
    return true;
  }

  /** Before each physics step: the driver's input, the sea's edge, and trouble. */
  fixedStep(dt: number): void {
    for (const c of this.cars) {
      const live = c.live;
      if (!live) continue;
      if (c === this.driven) {
        if (this.board) this.foot.gas = this.foot.brake = 0;
        const wish = this.board ? { throttle: 0, brake: 0, steer: 0, handbrake: true } : this.footed(dt);
        const d = driverInput(wish, live.forwardSpeed, this.steerNow, dt, c.spec.top_speed, c.spec);
        if (!burnout(d, wish, live.forwardSpeed, this.burn).burn) settleStop(d, live.forwardSpeed, dt, this.roll);
        // (the wheel in hands: no start or stop in a step; put straight by getting in or out, it's there at once)
        const h = this.rack;
        if (h.at !== this.steerNow) { h.at = this.steerNow; h.rate = 0; }
        this.steerNow = d.right = steerSmooth(h, wish.steer, live.forwardSpeed, dt, c.spec, live.slide);
        this.stalk.step(dt, c.pos.x, c.pos.z, yawOf(c.rot), live.forwardSpeed, this.steerNow);
        if (this.spared(c, live, dt)) { d.forward = 0; d.brake = 1; }
        live.input(d);
        this.lastIn = d;
      } else live.input({ forward: 0, right: 0, brake: 1, handBrake: 1 });
      if (c !== this.driven) this.spared(c, live, dt);
      this.keepDry(c, live, dt);
    }
  }

  /** A child ahead of it: slowed as it must be to stop short of them. */
  private spared(c: Car, live: NonNullable<Car["live"]>, dt: number): boolean {
    const near = this.o.crowd?.cared;
    if (!near?.length) return false;
    live.velocity(V2);
    const yaw = yawOf(c.rot), turned = yaw - yawOf(c.prevRot);
    if (V2.x * V2.x + V2.z * V2.z < 1e-6 && Math.abs(turned) < 1e-5) return false;
    const k = spare({ x: c.pos.x, z: c.pos.z, yaw, hw: c.spec.width / 2, hl: c.spec.length / 2, vx: V2.x, vz: V2.z, spin: Math.atan2(Math.sin(turned), Math.cos(turned)) / dt }, near.filter(p => Math.abs(p.y - c.pos.y) < 3));
    if (k >= 1) return false;
    live.setVelocity({ x: V2.x * k, y: V2.y, z: V2.z * k }, k < 0.5 ? { x: 0, y: 0, z: 0 } : undefined);
    return true;
  }

  /** After each physics step: the pose to draw between. */
  private afterStep(): void {
    // a knock to the vehicle driven: more change of speed in a step than its tyres could give
    const d = this.driven?.live;
    if (d) {
      d.velocity(V2);
      const dv = V2.distanceTo(this.lastVel);
      // (a step's worth of hard braking or a jump's landing is about 0.25 m/s: well under;
      // a car just got into, or put somewhere by hand, hasn't been knocked)
      const moved = d.moved;
      const same = this.lastFelt.live === d && this.lastFelt.moved === moved;
      if (dv > 1.2 && same) this.knock = Math.max(this.knock, dv);
      this.lastFelt.live = d;
      this.lastFelt.moved = moved;
      this.lastVel.copy(V2);
    }
    for (const c of this.cars) {
      if (!c.live) continue;
      c.prevPos.copy(c.pos);
      c.prevRot.copy(c.rot);
      c.live.read(c.pos, c.rot);
      for (let i = 0; i < c.pose.length; i++) {
        Object.assign(c.prevPose[i]!, c.pose[i]!);
        c.live.wheel(i, c.pose[i]!);
      }
    }
  }

  /**
   * Once a frame, after the physics: draw the vehicles (between the last two steps, by `alpha`), put
   * "the player" in the driver's seat, and let go of vehicles that have stopped.
   */
  frame(dt: number, alpha: number): void {
    const { player } = this.o;
    const p = player.character.root.position;
    this.frameDt = dt;
    if (dt > 0) this.frameMean += (Math.min(0.1, dt) - this.frameMean) * 0.1;
    this.holdParked(dt);
    this.settleParked();
    if (this.driven?.live && !this.board && dt > 0) this.onDrive?.(dt, this.driven.live, this.knock > 1.5);
    if (this.knock > 0) {
      const k = this.knock;
      this.knock = 0;
      if (this.driven) {
        this.chase.shake(k);
        this.seatCam.shake(k);
        const kind = impactKind(k);
        if (kind !== "touch") this.o.input.rumble(Math.min(1, k / 12), Math.min(1, k / 6), 120 + Math.min(500, k * 40));
        this.onImpact?.(k, this.driven.pos);
      }
    }
    for (const c of this.cars) {
      const m = c.mesh;
      if (c.live) {
        m.position.lerpVectors(c.prevPos, c.pos, alpha);
        m.quaternion.slerpQuaternions(c.prevRot, c.rot, alpha);
      } else {
        m.position.copy(c.pos);
        m.quaternion.copy(c.rot);
      }
      m.visible = (m.position.x - p.x) ** 2 + (m.position.z - p.z) ** 2 < DRAWN * DRAWN;
      if (c.rig) {
        // drawn as its rig instead
        c.rig.root.position.copy(m.position);
        c.rig.root.quaternion.copy(m.quaternion);
        c.rig.root.visible = m.visible;
        m.visible = false;
        // (one taken from the traffic, its driver still at the wheel: its engine running, the brake on)
        if (c !== this.driven) c.rig.lights.set(c.npc?.inside ? { head: THREE.MathUtils.smoothstep(this.o.night(), 0.25, 0.5), brake: 1, reverse: 0, drl: 1 } : { head: 0, brake: 0, reverse: 0, drl: 0, indicator: c.hazards ? 2 : 0 }, dt);
      }
      // stopped with nobody in it: parked again
      if (c.live && c !== this.driven) {
        const v = c.live.velocity(V);
        c.still = Math.hypot(v.x, v.y, v.z) < 0.25 ? c.still + dt : 0;
        if (c.still > 1.2 || c.live.asleep) this.park(c);
      }
    }
    this.detail();
    if (dt > 0) this.feelRoad(dt);
    this.drawWheels(alpha);
    this.tyreFx(dt);
    const c = this.driven;
    const traffic = this.o.traffic;
    if (traffic) traffic.obstacles.length = 0;
    // (the traffic brakes for any of these near: one left standing in the road, or being got into there)
    if (traffic) for (const o of this.cars) {
      if (o === c || (o.pos.x - p.x) ** 2 + (o.pos.z - p.z) ** 2 > 90 * 90) continue;
      const oy = yawOf(o.rot), ox = Math.sin(oy), oz = Math.cos(oy), r = o.spec.length / 2 - o.spec.width / 2;
      for (const s of [1, -1]) traffic.obstacles.push({ x: o.pos.x + ox * r * s, y: o.pos.y, z: o.pos.z + oz * r * s, r: o.spec.width / 2 + 0.3 });
    }
    if (!c) { this.lamp.intensity = 0; return; }
    const m = c.mesh, yaw = yawOf(m.quaternion);
    if (c.rig && c.parts) this.poseDriver(c, c.rig, c.parts, dt);
    else {
      // (no rig: the player is where the driver sits, put away)
      V.set(c.spec.seat[0], 0, c.spec.seat[2]).applyQuaternion(m.quaternion).add(m.position);
      p.copy(V);
      player.character.root.rotation.set(0, yaw, 0);
    }
    // (getting out may just have finished: they're facing the way it left them)
    if (!this.driven) return;
    player.move.heading = yaw;
    // the traffic brakes for it (its nose and its tail), and people in its way are knocked over
    const live = c.live!;
    live.velocity(V2);
    const fx = Math.sin(yaw), fz = Math.cos(yaw), reach = c.spec.length / 2 - c.spec.width / 2;
    if (traffic) for (const s of [1, -1]) traffic.obstacles.push({ x: m.position.x + fx * reach * s, y: m.position.y, z: m.position.z + fz * reach * s, r: c.spec.width / 2 + 0.3, vx: V2.x, vz: V2.z });
    const going = live.forwardSpeed;
    if (this.o.crowd && Math.abs(going) > 2) {
      const s = going > 0 ? 1 : -1;
      const at = V.set(m.position.x + fx * reach * s, m.position.y, m.position.z + fz * reach * s);
      this.o.crowd.barge(at, V2, Math.min(c.spec.mass, 200), c.spec.width / 2 + 0.15);
    }
    // the headlights' beam at night (a rigged car lights the road with its own lamps: this one's only for one without)
    const night = c.rig ? 0 : this.o.night();
    this.lamp.intensity = night > 0.05 ? 260 * night : 0;
    // (flashed: brighter, and by day too)
    if (!c.rig && this.beam) this.lamp.intensity += 800;
    if (this.lamp.intensity > 0) {
      this.lamp.position.set(m.position.x + fx * (c.spec.length / 2 - 0.2), m.position.y + 0.9, m.position.z + fz * (c.spec.length / 2 - 0.2));
      this.lamp.target.position.set(m.position.x + fx * 24, m.position.y - 0.5, m.position.z + fz * 24);
      this.lamp.target.updateMatrixWorld();
    }
  }

  /** what comes through the controller, and the gear it was in */
  private readonly pad = new PadFeel();
  private readonly felt: Felt = { speed: 0, slide: 0, loose: 0, abs: 0, bump: 0, gear: 0, burn: false };
  private readonly tread = newContact();
  private geared = 0;
  /** A landing, a wheel over a kerb, a gear going in: the camera feels it, and the hands on the controller. */
  private feelRoad(dt: number): void {
    const live = this.driven?.live;
    if (!live) { this.airborne = 0; this.geared = 0; return; }
    let down = 0, hit = 0;
    for (let i = 0; i < live.spec.wheels.length; i++) { const s = live.suspension(i, this.spring); if (s.contact) { down++; hit = Math.max(hit, s.speed); } }
    const f = this.felt, gear = live.engine.gear, h = this.fx.heard;
    // (a gear going in, as hard as it was pulling: not the first one, nor into reverse)
    f.gear = gear !== this.geared && gear > 1 && this.geared > 0 ? Math.max(0, this.lastIn.forward) : 0;
    if (f.gear > 0) this.chase.feel.shift(f.gear);
    this.geared = gear;
    f.bump = this.airborne > 0.12 && down ? this.falling : hit > KERB ? hit - KERB * 0.6 : 0;
    f.speed = live.forwardSpeed; f.slide = h.slide; f.loose = h.loose; f.burn = !!this.lastIn.burn;
    f.abs = 0;
    for (let i = 0; i < live.spec.wheels.length; i++) f.abs = Math.max(f.abs, live.contact(i, this.tread).abs);
    if (this.pad.update(dt, f)) this.o.input.hum(this.pad.strong, this.pad.weak, LASTS * 1000);
    if (!down) { this.airborne += dt; this.falling = Math.max(0, -live.velocity(V2).y); return; }
    if (this.airborne > 0.12) { if (this.falling > 0.8) this.chase.feel.land(this.falling); }
    // (a kerb pushes its damper in at a metre or two a second, a road's own bumps don't)
    else if (hit > KERB) this.chase.feel.land((hit - KERB) * Math.min(1, dt * 12));
    this.airborne = 0;
  }

  /** The vehicle being driven, for the lens: a box round it, and how far over to the driving view the camera is (0 … 1). Null on foot. */
  lensBox(out: Kept): number {
    const c = this.driven;
    if (!c?.live) return 0;
    const m = c.mesh, s = c.spec, b = this.board;
    // (from just over the ground: the road under it isn't the car; its mirrors with it)
    out.half.set(s.width / 2 + 0.2, (s.top - 0.02) / 2, s.length / 2 + 0.08);
    out.at.set(0, 0.07 + out.half.y, s.mid).applyQuaternion(m.quaternion).add(m.position);
    out.turn.copy(m.quaternion);
    return b ? drivingShare(b.script.way, b.t, b.script.total) : 1;
  }

  /** Their shadows (carShadows.ts: only those the sun's shadows reach are drawn). */
  private readonly cast = (to: CarShadows): void => {
    for (const c of this.cars) {
      const l = c.lods ??= carLods(c.kind, c.variant);
      if (!l) continue;
      if (c.rig) to.rig(l, c.rig);
      else if (c.mesh.visible) to.add(l, c.mesh.matrixWorld.elements, 0);
    }
  };

  /** Every vehicle's wheels: in full close by (and the one driven), plain further off, none far away. */
  private drawWheels(alpha: number): void {
    const eye = this.o.camera.position, near = Math.max(60, WHEEL_DETAIL.near), far = WHEEL_DETAIL.far, d = this.drawnPose;
    this.wheelBatch.begin();
    for (const c of this.cars) {
      const m = c.mesh;
      if (c.rig) { this.poseRigWheels(c, c.rig, alpha); continue; }
      if (!m.visible) continue;
      const d2 = m.position.distanceToSquared(eye);
      if (d2 > far * far && c !== this.driven) continue;
      m.updateMatrix();
      const full = c === this.driven || d2 < near * near;
      for (let i = 0; i < c.wheels.length; i++) {
        const w = c.wheels[i]!;
        this.wheelNow(c, c.wheelOf[i]!, alpha, d);
        const flat = d.flat ?? STANDING;
        this.wheelBatch.add(m.matrix.elements, 0, w, d.y + flat, d.steer, this.shownAngle(c, c.wheelOf[i]!, d), full, w.shade, false, flat, c.live ? spokeBlur(d.spin, this.frameMean) : 0);
      }
    }
    this.wheelBatch.end();
  }

  /** A wheel as drawn this frame (between the last two physics steps, by `alpha`): physics wheel `i` of `c`. */
  private wheelNow(c: Car, i: number, alpha: number, d: WheelPose): WheelPose {
    const a = c.prevPose[i]!, b = c.pose[i]!;
    if (!c.live) return Object.assign(d, b);
    // (the roll unwound by how fast it was turning, so a fast wheel doesn't seem to go backwards)
    const step = (b.spin + a.spin) / 2 / 60;
    let turn = b.angle - a.angle - step;
    turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
    d.angle = a.angle + (turn + step) * alpha;
    d.steer = a.steer + (b.steer - a.steer) * alpha;
    d.y = a.y + (b.y - a.y) * alpha;
    d.flat = (a.flat ?? STANDING) + ((b.flat ?? STANDING) - (a.flat ?? STANDING)) * alpha;
    d.spin = b.spin;
    return d;
  }

  /** How far round to draw a wheel: turned on as far as it's rolled since the last frame, but never so far its spokes would seem to stand still or go back (tyreSquash.ts `shownTurn`). */
  private shownAngle(c: Car, i: number, d: WheelPose): number {
    const r = c.rolled[i]!, want = d.spin * this.frameDt;
    let by = d.angle - r.at - want;
    by -= Math.round(by / (Math.PI * 2)) * Math.PI * 2;
    r.at = d.angle;
    // (put somewhere, or just begun: as it is)
    if (Math.abs(by) > 1.2) r.shown = d.angle; else r.shown += shownTurn(by + want);
    return r.shown;
  }

  private readonly wheelUp = new THREE.Vector3();
  private readonly wheelAt = new THREE.Vector3();
  private readonly touch = newContact();

  /** A rig's wheels from the physics': rolled, steered, and up and down on their springs. */
  private poseRigWheels(c: Car, rig: VehicleRig, alpha: number): void {
    const d = this.drawnPose, up = this.wheelUp, at = this.wheelAt, k = this.touch;
    rig.root.updateWorldMatrix(true, false);
    rig.wheels.forEach((w, j) => {
      const i = c.rigWheelOf[j]!;
      this.wheelNow(c, i, alpha, d);
      w.rotation.y = d.steer;
      w.rotation.x = this.shownAngle(c, i, d);
      w.position.y = d.y;
      // (its tyre flat on the ground there: as the ground slopes, not the car)
      const tyre = rig.tyres[j]!, e = rig.root.matrixWorld;
      up.setFromMatrixColumn(e, 1).normalize();
      if (c.live && c.live.contact(i, k).on && k.ny > 0.6) up.set(k.nx, k.ny, k.nz).lerp(this.wheelAt.setFromMatrixColumn(e, 1), 0.3).normalize();
      at.copy(w.position).applyMatrix4(e);
      const blur = c.live ? spokeBlur(d.spin, this.frameMean) : 0;
      pressWheel(tyre, at.x, at.y, at.z, up.x, up.y, up.z, c.live && !k.on ? 0 : d.flat ?? STANDING, blur);
      blurRim(this.wheelBatch.rims, rig, j, at, blur);
    });
  }

  /** The dark under each car near the eye, and what the live ones' tyres do to the ground and the air. */
  private tyreFx(dt: number): void {
    const eye = this.o.camera.position, w = this.o.weather?.(), fx = this.fx, shade = this.shade;
    if (w) { fx.wet = w.wet; fx.windX = w.windX; fx.windZ = w.windZ; }
    shade.begin();
    fx.begin(dt);
    for (const c of this.cars) {
      if (c.live) {
        c.live.wet = fx.wet;
        if (dt > 0) fx.car(c.live, dt, c === this.driven);
      }
      const root = c.rig ? c.rig.root : c.mesh;
      if (!root.visible || root.position.distanceToSquared(eye) > shade.reach2) continue;
      if (!c.rig) root.updateMatrix();
      const s = c.spec, f = s.wheels[0]!, b = s.wheels[2]!, on = c.live ? c.live.grounded / 4 : 1;
      shade.add(c.rig ? root.matrixWorld.elements : root.matrix.elements, 0, s.width / 2, s.length / 2, Math.abs(f.x), f.z, b.z, f.width / 2, on);
    }
    if (dt > 0) this.trafficDust(dt);
    if (dt > 0) for (const cc of this.o.traffic?.crashedNear ?? []) fx.wreck(cc, dt, this.o.ground ?? ON_TARMAC);
    shade.end();
    fx.end();
    this.o.tyres?.(dt, fx.heard, fx.wet);
    this.o.heard?.(dt, this.engineHeard());
  }

  /** The traffic near you, off the road: every third frame, for the three. */
  private trafficDust(dt: number): void {
    const { traffic, ground, camera } = this.o;
    this.dustDt += dt;
    if (!traffic || !ground || ++this.dustTurn % 3) return;
    const e = camera.position;
    for (const s of traffic.near(e.x, e.z, DUSTY)) {
      if (s.speed < 2 || s.wrecked) continue;
      const hx = Math.sin(s.yaw), hz = Math.cos(s.yaw), b = s.kind.length * 0.3;
      this.fx.passing(ground(s.x - hx * b, s.y, s.z - hz * b), s.x, s.y, s.z, hx, hz, b, s.kind.width * 0.42, s.speed, this.dustDt);
    }
    this.dustDt = 0;
  }
  private dustDt = 0;
  private dustTurn = 0;

  /** Parked ones stood on the ground as it's drawn (once it's there): tipped to its slope, each wheel down on it. */
  private settleParked(): void {
    const at = this.o.standAt;
    if (!at) return;
    for (const c of this.cars) {
      if (!c.unsettled || c.live || c.carried) continue;
      const st = settle(c.pos.x, c.pos.y, c.pos.z, yawOf(c.rot), c.spec.wheels, at);
      if (!st) continue;
      c.unsettled = false;
      c.pos.setY(st.matrix[13]!);
      c.rot.setFromRotationMatrix(M4.fromArray(st.matrix));
      c.prevPos.copy(c.pos); c.prevRot.copy(c.rot);
      for (let i = 0; i < c.pose.length; i++) { c.pose[i]!.y = c.spec.wheels[i]!.radius - STANDING + st.wheels[i]!; c.pose[i]!.flat = STANDING; Object.assign(c.prevPose[i]!, c.pose[i]!); }
      if (c.box) { c.box.dispose(); c.box = null; }
      return;
    }
  }

  /** The camera with a vehicle: getting in, driving, getting out (call instead of the walking camera). Returns false when on foot. */
  view(dt: number): boolean {
    const c = this.driven;
    if (!c?.live) return false;
    const m = c.mesh, cam = this.o.camera, s = c.spec;
    this.chase.loose = this.fx.heard.loose;
    this.chase.slide = c.live.slide;
    this.chase.update(dt, m.position, yawOf(m.quaternion), c.live.forwardSpeed, s.chase.distance, s.chase.height,
      (from, dir, far) => this.probe.cast(from, dir, far), this.o.floorAt, s, this.boardingShot());
    this.fromSeat(dt, c);
    // (a playtest's camera: from a point in the vehicle's own frame, looking at another)
    const shot = this.shotCam;
    if (shot) {
      const q = m.quaternion, at = m.position;
      cam.position.set(...shot.from).applyQuaternion(q).add(at);
      cam.lookAt(V.set(...shot.at).applyQuaternion(q).add(at));
      if (shot.fov && cam.fov !== shot.fov) { cam.fov = shot.fov; cam.updateProjectionMatrix(); }
    }
    return true;
  }

  /** Is the view driving from the driver's seat (else from behind the car)? As the player last had it. */
  get seatView(): boolean { return this.o.seatView?.get() ?? this.seatWanted; }
  set seatView(on: boolean) { this.seatWanted = on; this.o.seatView?.set(on); }

  /** Is this frame seen from the driver's seat? */
  get inCabin(): boolean { return this.inSeat; }

  /** Seen from the seat: the middle of the dash, by the steering wheel, in the world (false: not from the seat). */
  dashAt(out: THREE.Vector3): boolean {
    const c = this.driven, w = c?.rig?.steering.center;
    if (!this.inSeat || !c || !w) return false;
    out.set(0, w.y + 0.06, w.z + 0.22).applyQuaternion(c.mesh.quaternion).add(c.mesh.position);
    return true;
  }

  /**
   * The view from the driver's seat, if that's the one they've chosen, over the one behind (which goes
   * on under it, to be gone back to). From when they've sat down in it, till they rise to get out.
   */
  private fromSeat(dt: number, c: Car): void {
    const { player } = this.o, head = player.character.bone("Head");
    this.inSeat = this.seatView && !!c.rig && !!head && player.character.root.visible && (!this.board || this.sample.sit > 0.97) && !this.shotCam;
    if (!this.inSeat || !head) { this.leaveSeat(); return; }
    head.getWorldPosition(V);
    // (its middle: straight up from its bone, in the car's frame)
    V.addScaledVector(V2.set(0, 1, 0).applyQuaternion(c.mesh.quaternion), HEAD_UP * player.character.scale);
    (this.clearOf = c.rig!).within(true);
    this.seatCam.update(dt, c.mesh.position, c.mesh.quaternion, V, c.live!.forwardSpeed, this.chase.feel);
    // the driver's own head, out of the way of their eyes
    this.hidden ??= { bone: head, size: head.scale.x };
    head.scale.setScalar(1e-3);
  }

  /** Not from the seat (any more): the driver has their head back. */
  private leaveSeat(): void {
    this.inSeat = false;
    this.seatCam.leave();
    this.clearOf?.within(false); this.clearOf = null;
    if (this.hidden) { this.hidden.bone.scale.setScalar(this.hidden.size); this.hidden = null; }
  }

  /** for playtests: put the camera here (the vehicle's own frame) while driving or getting in or out */
  shotCam: { from: V3; at: V3; fov?: number } | null = null;

  /** Getting in or out, for the camera: round the player as they do it, over to round the vehicle as they sit down (or back). */
  private boardingShot(): Boarding | null {
    const b = this.board;
    if (!b) return null;
    const { player, follow } = this.o;
    const at = this.toWorld(b.car, this.sample.body.x, this.sample.body.y, this.sample.body.z);
    return { at, over: drivingShare(b.script.way, b.t, b.script.total), ...follow.framing(player.params.height / 100) };
  }

  /** Out of the vehicle at once, where it is (the player's about to be moved somewhere else). */
  abandon(): void {
    if (this.taking) { this.o.jack?.hold(this.taking.uid, false); this.taking = null; }
    this.approach = null;
    if (this.driven) this.getOut(true);
  }

  /**
   * Take one of the traffic's cars (`uid`, Traffic.ts) from its driver: it's held to a stop, then
   * handed over (its rig, its driver still at the wheel) to be got into as a parked one is: walk to
   * the door, open it, pull the driver out, in. (Also for playtests.)
   */
  takeTraffic(uid: number): void {
    const jack = this.o.jack;
    if (!jack || this.driven || this.approach || this.taking) return;
    jack.hold(uid, true);
    this.taking = { uid, t: 0 };
    this.nearTake = null;
  }

  /** The world's parked car the player could reach (null: none): on its wheels, as it left the works. */
  private parkedBy(p: THREE.Vector3, heading: number): CarSpot | null {
    const l = this.o.parked?.near(p.x, p.z, 7, this.about);
    if (!l?.length) return null;
    const cars = l.filter(s => !s.bare && !s.paint && isDriveableModel(s.kind) && kindOrNull(s.kind));
    const k = nearestVehicle(p.x, p.y, p.z, heading, cars.map(s => { const { length, width } = kindOrNull(s.kind)!; return { x: s.x, y: s.y, z: s.z, yaw: s.yaw, length, width, speed: 0 }; }));
    return k < 0 ? null : cars[k]!;
  }

  /** Get into one of the world's parked cars: it's one of these from now on, the same car where it stood (its number, its wheels as they were left). */
  takeParked(s: CarSpot): void {
    if (this.driven || this.approach || !this.o.parked?.take(s)) return;
    const kind = kindOrNull(s.kind)!, c = this.add(kind, s.variant, s.x, s.y, s.z, s.yaw, parkedPlate(s.x, s.z, kind.category));
    const spin = restSpin(s), given = this.o.parked.rig?.(s);
    c.spec.wheels.forEach((w, i) => { c.pose[i]!.angle = c.prevPose[i]!.angle = spin; if (s.steer && w.front) c.pose[i]!.steer = c.prevPose[i]!.steer = s.steer; });
    if (given) this.makeRig(c, given);
    this.nearParked = null;
    this.startApproach(c);
  }

  /** one that stood there's been got into for the first time */
  onFirst: ((x: number, z: number) => void) | null = null;
  /** Playing online (world/real/sharedLife.ts): the cars you've driven and left standing; one somebody else has left, set down here (null: its model's still to come). */
  readonly shared = {
    left: (): LeftCar[] => this.cars.filter(c => c.used && !c.live && !c.carried && c !== this.driven && c !== this.approach?.car).map(c => ({ id: c.id, name: c.kind.name, variant: c.variant, x: c.pos.x, y: c.pos.y, z: c.pos.z, yaw: yawOf(c.rot), plate: c.plate })),
    put: (l: LeftCar): number | null => {
      const kind = kindOrNull(l.name); if (!kind || !isDriveableModel(l.name)) return null; if (!modelReady(l.name)) { wantModel(l.name); return null; }
      return this.add(kind, l.variant, l.x, l.y - 0.01, l.z, l.yaw, l.plate).id;
    },
    take: (id: number): void => this.services.take(id),
    driven: (): number | null => this.driven?.id ?? null,
    /** the one that stood there from the start has been driven off by somebody else */
    gone: (x: number, z: number): void => { const c = this.cars.find(q => !q.used && Math.hypot(q.home.x - x, q.home.z - z) < 0.1 && Math.hypot(q.pos.x - x, q.pos.z - z) < 0.5); if (c) this.services.take(c.id); },
  };

  /** a car's being taken from whoever's driving it */
  onTake: (() => void) | null = null;
  /** each frame at the wheel: the car, and whether it's just hit something */
  onDrive: ((dt: number, v: Vehicle, hit: boolean) => void) | null = null;

  /** Waiting for the car being taken to stop (given up if it's gone, too long, or the player can't now). */
  private waitToTake(dt: number, able: boolean): void {
    const jack = this.o.jack!, k = this.taking!, speed = jack.speed(k.uid);
    k.t += dt;
    if (speed < 0 || !able || k.t > 4 + WAIT_FOR) { if (speed >= 0) jack.hold(k.uid, false); this.taking = null; return; }
    if (speed > 0.15) return;
    // (its detailed model may still be on its way: held a little longer; never coming, it's let go)
    const tk = jack.take(k.uid);
    if (!tk) return;
    this.taking = null;
    this.onTake?.();
    this.startApproach(this.fromTraffic(tk));
  }

  /** A car taken from the traffic, as one of these: where it stood, drawn as the rig it had, its driver in it, its wheels as they were. */
  private fromTraffic(tk: Taken): Car {
    const c = this.add(tk.kind, tk.variant, tk.x, tk.y - 0.01, tk.z, tk.yaw, tk.plate);
    this.makeRig(c, { rig: tk.rig, parts: tk.parts });
    c.spec.wheels.forEach((w, i) => {
      const a = c.pose[i]!;
      a.angle = tk.spin;
      a.steer = w.front ? tk.steer : 0;
      Object.assign(c.prevPose[i]!, a);
    });
    c.npc = tk.driver;
    c.running = true;
    return c;
  }

  // ---- getting in and out ----------------------------------------------------------------------

  /**
   * Getting in: walk up to the driver's door (round the vehicle if need be), then the timeline (open
   * the door, in, shut it). A vehicle whose rig isn't in by then, or the walk up taking too long, the quick way.
   */
  private startApproach(c: Car): void {
    const player = this.o.player;
    // (its detailed model asked for at once; not in yet, as on a phone the first time: on their way to
    // about where its door is meanwhile)
    void loadNear(c.kind.name);
    this.makeRig(c);
    const [sx, sy, sz] = c.spec.seat;
    const spot = approachSpot(c.parts?.cabin ?? { style: "step", side: c.spec.width / 2 - 0.1, hip: [sx, sy, sz], feet: [sx, 0.4, sz + 0.75], sill: 0.4, top: Infinity, roof: Infinity });
    // (a step further out, not knowing: they may have to stop there and wait)
    const to = this.toWorld(c, spot.at[0] + (c.parts ? 0 : 0.45), 0, spot.at[1]);
    const p = player.character.root.position;
    // the way there: round the front or the back if the player's on the far side or at an end
    const local = this.toLocal(c, p);
    const s = c.spec, hw = s.width / 2 + 0.7, hl = s.length / 2 + 0.7, mid = s.mid;
    const path: THREE.Vector3[] = [];
    const corner = (x: number, z: number) => path.push(this.toWorld(c, x, 0, z));
    if (local.x <= s.width / 2 + 0.1) {
      const front = local.z >= mid;
      if (local.x < -s.width / 2) corner(-hw, front ? mid + hl : mid - hl);
      if (local.z > mid + s.length / 2 || local.z < mid - s.length / 2 || local.x < -s.width / 2) corner(hw, front ? mid + hl : mid - hl);
    }
    path.push(to);
    this.approach = { car: c, path, t: 0, slow: 0, held: null, looked: false, far: false, wait: 0, rough: !c.parts, near: Infinity, since: 0 };
    this.nearCar = null;
    this.showPrompt(null);
  }

  /** One frame of walking up to the door (the controls are `walkWish`); there, the timeline starts. */
  private walkUp(dt: number): void {
    const a = this.approach!, player = this.o.player, p = player.character.root.position;
    a.t += dt;
    const knocked = !!player.active || player.gettingUp > 0;
    if (knocked) { this.approach = null; return; }
    // (its model's come in on the way: to where its door really is)
    if (a.rough && a.car.parts) {
      a.rough = false;
      const spot = approachSpot(a.car.parts.cabin).at;
      a.path[a.path.length - 1] = this.toWorld(a.car, spot[0], 0, spot[1]);
    }
    let next = a.path[0]!;
    let d = Math.hypot(next.x - p.x, next.z - p.z);
    while (a.path.length > 1 && d < 0.5) { a.path.shift(); next = a.path[0]!; d = Math.hypot(next.x - p.x, next.z - p.z); }
    const last = a.path.length === 1;
    const speed = Math.hypot(player.move.vx, player.move.vz);
    a.slow = last && d < 0.45 && speed < 0.35 ? a.slow + dt : 0;
    // (a pace short of it: the last steps, up to the handle and turning to it, are the timeline's)
    const there = (last && d < 0.3) || a.slow > 0.25 || a.wait > 0;
    if (there) {
      this.walkWish.set(0, 0);
      // (its door not in yet: stood by it a moment, for as long as anyone would)
      if (!a.car.rig) this.makeRig(a.car);
      if (!a.car.rig) { a.wait += dt; if (a.wait < WAIT_FOR) return; }
      this.beginIn(a.car);
      return;
    }
    // (a run round to it if it's a way off: round from the far side)
    let left = d;
    for (let i = 1; i < a.path.length; i++) left += a.path[i]!.distanceTo(a.path[i - 1]!);
    // (no nearer for a while: another car's too close beside it to get to the door. In all the same)
    if (left < a.near - 0.3) { a.near = left; a.since = a.t; }
    if (a.t > WALK_UP || a.t - a.since > STUCK) { const c = a.car; this.approach = null; this.getIn(c); return; }
    a.far = left > 2.6;
    // (slowing for the last stretch, so the walk ends with a stop, not an overshoot)
    const amount = last ? THREE.MathUtils.clamp(d / 0.9, 0.35, 1) : 1;
    this.walkWish.set(((next.x - p.x) / Math.max(d, 1e-3)) * amount, ((next.z - p.z) / Math.max(d, 1e-3)) * amount);
  }

  /** The player's body handed to the vehicle: its physics put away (the body itself stays, posed by the driver's seat). */
  private takeBody(c: Car, looked: boolean, ease: number): void {
    const { player, world, follow } = this.o;
    for (const part of player.rag.ragdoll.parts) world.setLayer(part.body, LAYER_GHOST);
    for (const part of player.rag.ragdoll.parts) world.bodies.DeactivateBody(part.body.GetID());
    // (no rig to sit in: put away, as it always was)
    player.character.root.visible = !!c.rig;
    if (!c.live) this.wake(c);
    this.driven = c;
    if (!c.used) { c.used = true; if (!c.npc) this.onFirst?.(c.home.x, c.home.z); }
    this.leaving = false;
    this.steerNow = 0;
    this.wish = { throttle: 0, brake: 0, steer: 0, handbrake: false };
    this.stalk.cancel();
    this.stalk.hazards = !!c.hazards;
    this.nearCar = null;
    this.approach = null;
    this.showPrompt(null);
    this.chase.takeOver(follow.view(), yawOf(c.rot), ease, looked);
    this.safe.pos.copy(c.pos);
    this.safe.yaw = yawOf(c.rot);
    this.safe.set = true;
    this.wet = this.onSide = 0;
    this.wheelShown.set(0);
    this.mind.reset(1, 0.5); this.went.fwd = this.went.acc = this.went.side = 0; this.went.yaw = yawOf(c.rot);
    this.hands.reset(0);
    this.power = c.running ? 1 : 0;
    this.sinceStart = 0;
  }

  /** The player's body ready to be posed in a vehicle (made the first time, or for a new body). */
  private readyBody(): void {
    const ch = this.o.player.character;
    if (this.driverBody?.c !== ch) this.driverBody = new DriverBody(ch);
    this.driverBody.calibrate();
  }

  /** Where the player stands now, in the vehicle's frame (the timeline starts from it). */
  private startOf(c: Car): Start {
    const { player } = this.o, ch = player.character, l = this.toLocal(c, ch.root.position), yaw = yawOf(c.rot);
    const toes = this.driverBody?.c === ch ? this.driverBody.footYaws() : null;
    // (a foot up on its toes, caught in a stride: from where it'd be flat, the ball where it is; Boarding.ts `Start.heel`)
    const heel = toes ? this.driverBody!.footHeels() : undefined, flats = toes ? this.driverBody!.footFlats() : null;
    const feet = (["l", "r"] as const).map((s, i) => {
      const f = ch.bone(`foot_${s}`);
      return f ? (this.toLocal(c, heel && flats && heel[i]! > 0 ? flats[i]! : f.getWorldPosition(V2)).toArray() as V3) : null;
    });
    const ground = THREE.MathUtils.clamp(l.y, -0.35, 0.35), hips = toes ? ch.bone("pelvis") : undefined;
    const v = V.set(player.move.vx, 0, player.move.vz).applyAxisAngle(UPV, -yaw);
    return {
      at: [l.x, ground, l.z], yaw: player.move.heading - yaw, vel: [v.x, v.z],
      feet: feet[0] && feet[1] ? [feet[0], feet[1]] : undefined, footYaw: toes ? [toes[0] - yaw, toes[1] - yaw] : undefined,
      heel, lift: toes ? this.driverBody!.footLifts() : undefined, hip: hips ? (this.toLocal(c, hips.getWorldPosition(V2)).toArray() as V3) : undefined,
    };
  }

  /** Is there room to get in or out by the door (nothing in the way where the body stands, ground under it)? */
  private roomAt(c: Car): boolean {
    if (!c.parts) return false;
    const yaw = yawOf(c.rot);
    for (const [x, z] of roomNeeded(c.parts.cabin)) {
      const at = this.toWorld(c, x, 0, z);
      const y = this.probe.groundY(at.x, at.y + 1.2, at.z, 2.4);
      if (y === null || Math.abs(y - at.y) > 0.45 || waterDepth(y, this.o.seaAt(at.x, at.z)) > 0.3) return false;
      if (this.probe.boxHits(V.set(at.x, y + 1.05, at.z), 0.42, 1.4, 0.42, yaw)) return false;
    }
    return true;
  }

  /** At the door: the timeline for getting in (no room for it: the quick way). */
  private beginIn(c: Car): void {
    this.makeRig(c);
    const player = this.o.player, looked = this.approach?.looked ?? false;
    this.person = personOf(player.character);
    this.readyBody();
    this.driverBody!.carry();
    const from = this.startOf(c), short = !this.roomAt(c);
    // (as it stands, before it's woken: it comes up 4 cm onto its springs and down again, and whoever's getting in
    // doesn't go up and down with it while their feet are on the ground)
    this.driverBody!.restY = c.rig ? c.rig.root.position.y : null;
    this.takeBody(c, looked, short ? 0.9 : 0.5);
    if (!c.parts) return;
    // (taking it from its driver: the door opened, they're pulled out, then in; no room, they're out at once)
    const jack = !!c.npc?.inside && !c.npc.pulled && !short;
    if (c.npc?.inside && !jack) c.npc.pull(true);
    this.board = { car: c, script: jack ? jackScript(c.parts.cabin, this.person, from) : boardingScript(c.parts.cabin, "in", this.person, from, short), t: 0 };
    this.board.script.sample(0, this.sample);
  }

  /** Straight into the seat (no walk up, no door): the quick way, and the playtests'. */
  private getIn(c: Car): void {
    if (c.npc?.inside) c.npc.pull(true);
    this.makeRig(c);
    const player = this.o.player, looked = this.approach?.looked ?? false;
    this.person = personOf(player.character);
    this.readyBody();
    const from = this.startOf(c);
    this.takeBody(c, looked, 0.9);
    if (c.parts && this.person) this.board = { car: c, script: boardingScript(c.parts.cabin, "in", this.person, from, true), t: 0 };
  }

  /** Stopped, asked to get out: the timeline for getting out (no room by the door: the old way, at once). */
  private alight(): void {
    const c = this.driven!;
    this.leaving = false;
    if (!c.rig || !c.parts || !this.roomAt(c)) { this.getOut(); return; }
    this.person ??= personOf(this.o.player.character);
    // (the ground they step out onto: a kerb, a slope)
    const spot = approachSpot(c.parts.cabin).at, at = this.toWorld(c, spot[0], 0, spot[1]);
    const ground = THREE.MathUtils.clamp((this.probe.groundY(at.x, at.y + 1.2, at.z, 2.4) ?? at.y) - at.y, -0.35, 0.35);
    this.board = { car: c, script: boardingScript(c.parts.cabin, "out", this.person, undefined, false, ground), t: 0 };
    this.board.script.sample(0, this.sample);
    this.chase.begin();
  }

  /** The end of getting out: the player has their body back, standing where the timeline left it. */
  private finishOut(): void {
    const c = this.driven!, b = this.board!;
    const { player, world, follow } = this.o;
    const o = b.script.outside, at = this.toWorld(c, o.at[0], 0, o.at[2]), yaw = yawOf(c.rot) + o.yaw;
    const g = this.probe.groundY(at.x, at.y + 1.2, at.z, 2.4);
    if (g !== null) at.y = g + 0.02;
    this.board = null;
    this.release(c);
    for (const part of player.rag.ragdoll.parts) world.setLayer(part.body, LAYER_FOLLOW);
    player.respawn(at, yaw);
    player.character.root.position.copy(at);
    player.character.root.visible = true;
    follow.takeOver(this.chase.view());
  }

  /** The vehicle let go of: nobody driving it. */
  private release(c: Car): void {
    this.leaveSeat();
    this.driven = null;
    this.leaving = false;
    this.steerNow = 0;
    c.running = false;
    // (the indicator's off with the driver gone; hazard lights left on stay on)
    c.hazards = this.stalk.hazards;
    this.stalk.cancel();
    this.stalk.hazards = false;
    this.board = null;
    this.seated = null;
    if (c.rig) {
      c.rig.door?.open(0);
      c.rig.steering.set(0);
      c.rig.lights.set({ head: 0, brake: 0, reverse: 0, drl: 0 }, 1);
    }
    if (this.o.traffic) this.o.traffic.obstacles.length = 0;
    this.lamp.intensity = 0;
  }

  /** Out at once, beside it (the old way: no room by the door, still rolling, or being moved elsewhere). */
  private getOut(now = false): void {
    const c = this.driven!;
    const { player, world, follow } = this.o;
    this.release(c);
    const yaw = yawOf(c.rot);
    const spot: VehicleSpot = { x: c.pos.x, y: c.pos.y, z: c.pos.z, yaw, length: c.spec.length, width: c.spec.width, speed: 0 };
    let at: THREE.Vector3 | null = null;
    if (!now) {
      for (const [x, z] of exitSpots(spot, c.spec.seat[2])) {
        const y = this.probe.groundY(x, c.pos.y + 2.2, z, 6);
        if (y === null || waterDepth(y, this.o.seaAt(x, z)) > 0.3) continue;
        if (this.probe.boxHits(V.set(x, y + 1.0, z), 0.6, 1.5, 0.6, yaw)) continue;
        at = new THREE.Vector3(x, y + 0.02, z);
        break;
      }
    }
    // (nowhere clear: on the ground beside it anyway)
    if (!at) { const [x, z] = exitSpots(spot, c.spec.seat[2])[0]!; at = new THREE.Vector3(x, this.o.floorAt(x, z, c.pos.y + 1) + 0.02, z); }
    for (const part of player.rag.ragdoll.parts) world.setLayer(part.body, LAYER_FOLLOW);
    player.respawn(at, yaw);
    player.character.root.position.copy(at);
    player.character.root.visible = true;
    if (now) follow.snapBehind(at, yaw, player.params.height / 100);
    else follow.takeOver(this.chase.view());
  }

  /**
   * The driver's body this frame: the getting in or out timeline, or seated at the wheel (the
   * steering wheel turning with the road wheels, the hands on it, the feet on the pedals, the head
   * into the corners); and the vehicle's lamps from what the driver's doing.
   */
  private poseDriver(c: Car, rig: VehicleRig, parts: CabinParts, dt: number): void {
    const body = this.driverBody;
    const person = (this.person ??= personOf(this.o.player.character));
    const live = c.live;
    // the steering wheel from the road wheels' own angle
    this.wheelShown.update(this.wheelWant(c, rig), dt);
    rig.steering.set(this.wheelTurn);
    this.powerUp(c, dt);
    this.lampsOf(c, rig, dt);
    const fwd = live ? live.forwardSpeed : 0, brake = this.board ? 0 : THREE.MathUtils.clamp(this.lastIn.brake, 0, 1);
    // the feet on the pedals (the right across to the brake), eased as a foot moves
    const k = 1 - Math.exp(-dt * 10);
    const pressThrottle = Math.max(0, this.lastIn.forward) * (this.board ? 0 : 1), pressBrake = brake;
    this.feet.throttle += (pressThrottle - this.feet.throttle) * k;
    this.feet.brake += (pressBrake - this.feet.brake) * k;
    if (!body) return;
    const b = this.board;
    if (b) {
      b.t += dt;
      const done = b.t >= b.script.total;
      // (sampled first: `rig.door?.open(…)` wouldn't evaluate its argument on a vehicle with no door)
      const now = b.script.sample(b.t, this.sample);
      rig.door?.open(now.door);
      // (taking it from its driver: they're pulled out once the door's open (at once, if skipped past
      // that), the right hand on them meanwhile)
      const npc = c.npc?.inside ? c.npc : null;
      const pull = b.script.pull?.at ?? 0;
      if (npc && !npc.pulled && b.t >= pull) npc.pull(b.t > pull + 0.3 || done);
      body.grabAt = npc && now.hands.rGrab > 0.001 ? npc.collar(this.grabPoint) : null;
      // (getting out: from wherever they had the wheel, back to its sides and off it)
      this.hands.bar = parts.cabin.style === "straddle";
      if (b.script.way === "out") { this.hands.home(dt); body.restY = null; } else this.hands.reset(this.wheelTurn);
      body.hands = this.hands;
      body.pose(dt, rig, parts, this.sample, null);
      if (done) {
        if (b.script.way === "out") { this.finishOut(); return; }
        this.board = null;
        this.hands.reset(this.wheelTurn);
      }
      return;
    }
    if (!this.seated || this.seated.car !== c) this.seated = { car: c, script: seatedScript(parts.cabin, person) };
    rig.door?.open(0);
    this.hands.bar = parts.cabin.style === "straddle";
    this.hands.update(this.wheelTurn, dt, fwd);
    // the head into the corners, to the mirrors, round over the shoulder backing up; the body going with the car
    // (its accelerations from how its speed and heading changed, evened over a few frames); a hand to the horn and the handbrake
    const mind = this.mind, went = this.went, yaw = yawOf(c.rot);
    if (dt > 0) {
      const e = 1 - Math.exp(-dt * 9), turned = Math.atan2(Math.sin(yaw - went.yaw), Math.cos(yaw - went.yaw));
      went.acc += (THREE.MathUtils.clamp((fwd - went.fwd) / dt, -12, 12) - went.acc) * e;
      went.side += (THREE.MathUtils.clamp(fwd * turned / dt, -9, 9) - went.side) * e;
    }
    went.fwd = fwd; went.yaw = yaw;
    const lamps = this.stalk.lamps;
    mind.update(dt, {
      steer: THREE.MathUtils.clamp(this.wheelTurn / Math.max(1, rig.steering.lockAngle), -1, 1), speed: Math.abs(fwd), reverse: fwd < -0.3 && !!live && live.engine.gear < 0,
      accel: went.acc, side: went.side, indicator: lamps === 1 ? 1 : lamps === -1 ? -1 : 0, horn: this.horning, flash: this.beam, lever: this.levered,
    });
    const drive = this.posed;
    drive.wheel = this.wheelTurn; drive.hands = this.hands; drive.throttle = this.feet.throttle; drive.brake = this.feet.brake;
    drive.look = mind.look; drive.nod = mind.nod; drive.horn = mind.horn; drive.shift = mind.shift; drive.flash = mind.flash;
    const now = this.seated.script.sample(1, this.sample);
    now.tilt.set(mind.leanX, mind.leanY);
    now.twist = mind.twist;
    body.pose(dt, rig, parts, now, drive);
    this.o.player.faceIt(dt, null);
  }

  /** A point in a vehicle's own frame, in the world (as it's drawn now). */
  private toWorld(c: Car, x: number, y: number, z: number): THREE.Vector3 {
    return new THREE.Vector3(x, y, z).applyQuaternion(c.rot).add(c.pos);
  }

  /** A point in the world, in a vehicle's own frame. */
  private toLocal(c: Car, p: THREE.Vector3): THREE.Vector3 {
    return p.clone().sub(c.pos).applyQuaternion(c.rot.clone().invert());
  }

  // ---- rigs ------------------------------------------------------------------------------------

  /** The nearest few vehicles (and the one driven, or being walked up to) drawn as rigs; others plain. */
  private rigs(p: THREE.Vector3): void {
    const near = this.cars
      .map(c => ({ c, d: Math.hypot(c.pos.x - p.x, c.pos.z - p.z) }))
      .sort((a, b) => a.d - b.d);
    let n = 0;
    for (const { c, d } of near) {
      const keep = c === this.driven || c === this.approach?.car || (c.live !== null && d < RIG_OUT);
      if (keep || (d < RIG_IN && n < RIG_MAX)) { this.makeRig(c); n++; }
      else if (c.rig && (d > RIG_OUT || n >= RIG_MAX + 1)) this.dropRig(c);
      else if (c.rig) n++;
    }
  }

  private makeRig(c: Car, given?: { rig: VehicleRig; parts: CabinParts }): void {
    if (c.rig) return;
    let rig: VehicleRig;
    if (given) rig = given.rig;
    else try { rig = buildRig(c.kind, c.variant); } catch { return; }
    rig.root.name = `drive ${c.kind.name}`;
    rig.ownShadow = true;
    rig.plate = c.plates.plate;
    rig.root.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = o.name !== "number plates"; o.receiveShadow = true; } });
    rig.root.position.copy(c.mesh.position);
    rig.root.quaternion.copy(c.mesh.quaternion);
    this.o.scene.add(rig.root);
    c.rig = rig;
    c.parts = given?.parts ?? cabinOf(rig, c.kind.category);
    // which physics wheel each of the rig's is (the nearest)
    c.rigWheelOf = rig.wheels.map(w => {
      let best = 0;
      c.spec.wheels.forEach((s, i) => { if (Math.hypot(s.x - w.position.x, s.z - w.position.z) < Math.hypot(c.spec.wheels[best]!.x - w.position.x, c.spec.wheels[best]!.z - w.position.z)) best = i; });
      return best;
    });
    c.mesh.visible = false;
    if (c === this.driven) this.intoRig(c, rig);
  }

  /**
   * The car being driven has its rig at last (got into before its detailed model was in): from now on
   * it's drawn as that, as it stands and goes this moment, and its driver, put away till now, is at
   * the wheel.
   */
  private intoRig(c: Car, rig: VehicleRig): void {
    this.seated = null;
    this.wheelShown.set(this.wheelWant(c, rig));
    this.hands.reset(this.wheelTurn);
    rig.steering.set(this.wheelTurn);
    // (its lamps as they are, not coming on)
    if (!this.board) this.power = 1;
    this.lampsOf(c, rig, 10);
    // (sat there at once: not settling into it out of whatever they were doing when they got in)
    this.readyBody();
    this.o.player.character.play(STAND_CLIP, 0);
    this.o.player.character.root.visible = true;
  }

  /** Where the steering wheel is for the road wheels as they're turned now (the physics' angle, at the car's ratio). */
  private wheelWant(c: Car, rig: VehicleRig): number {
    let road = 0;
    for (const j of [0, 1]) road += this.wheelNow(c, c.rigWheelOf[j]!, 1, this.drawnPose).steer / 2;
    return wheelAngle(road, c.spec.steer, rig.steering.lockAngle);
  }

  /** Is the driven car's engine running: from when whoever's got in starts it (their hand to the button, the door just shut) till they turn to get out. */
  private engineOn(c: Car): boolean {
    const b = this.board;
    return !!c.live && (!b || (b.script.way === "in" && (!!c.running || (b.script.start !== undefined && b.t >= b.script.start))));
  }

  /** how far its lamps have come up, 0 … 1, and seconds since its engine was started */
  private power = 0;
  private sinceStart = 0;
  /** Its lamps come up by degrees once the engine's caught, and go down as it's switched off: never with the door. */
  private powerUp(c: Car, dt: number): void {
    if (this.engineOn(c)) {
      this.sinceStart += dt;
      if (this.sinceStart > (c.kind.model.specs.engine === "electric" ? 0.2 : CRANK)) this.power = Math.min(1, this.power + dt / LAMPS_UP);
    } else { this.sinceStart = 0; this.power = Math.max(0, this.power - dt / LAMPS_DOWN); }
  }

  /** The driven car's lamps from what its driver's doing: headlights after dark, brake lamps on the brake pedal, reversing lamps going back. */
  private lampsOf(c: Car, rig: VehicleRig, dt: number): void {
    const live = c.live, fwd = live ? live.forwardSpeed : 0;
    const reverse = live && live.engine.gear < 0 && (this.lastIn.forward < -0.05 || fwd < -0.3) ? 1 : 0;
    const brake = this.board ? 0 : THREE.MathUtils.clamp(this.lastIn.brake, 0, 1);
    // (the running lamps on: the engine's running)
    rig.lights.set({ head: THREE.MathUtils.smoothstep(this.o.night(), 0.25, 0.5), brake, reverse, drl: 1, indicator: this.stalk.lamps, flash: this.beam ? 1 : 0, power: this.power }, dt);
  }

  private dropRig(c: Car): void {
    if (!c.rig || c === this.driven) return;
    c.rig.dispose();
    c.rig.root.removeFromParent();
    c.rig = null;
    c.parts = null;
  }

  /** The vehicle in reach of someone at `p` facing `heading`, if any. */
  private nearest(p: THREE.Vector3, heading: number): Car | null {
    const list: VehicleSpot[] = [], cars: Car[] = [];
    for (const c of this.cars) {
      if (c.carried || c.kept || (c.pos.x - p.x) ** 2 + (c.pos.z - p.z) ** 2 > 100) continue;
      // (a buggy or a quad gone over: back on its wheels first, game/camp/SandHire.ts)
      if (isSandKind(c.kind.name) && uprightness(c.rot) < 0.5) continue;
      list.push({ x: c.pos.x, y: c.pos.y, z: c.pos.z, yaw: yawOf(c.rot), length: c.spec.length, width: c.spec.width, speed: this.speedOf(c) });
      cars.push(c);
    }
    const i = nearestVehicle(p.x, p.y, p.z, heading, list);
    return i < 0 ? null : cars[i]!;
  }

  private speedOf(c: Car): number {
    if (!c.live) return 0;
    c.live.velocity(V2);
    return V2.length();
  }

  // ---- the vehicles' physics -------------------------------------------------------------------

  /** A parked vehicle becomes a Jolt vehicle (it's being got into, or something's to move it). */
  private wake(c: Car): void {
    const { world } = this.o;
    if (c.box) { c.box.dispose(); c.box = null; }
    // (no more than a few at once: the furthest of the others is parked where it is)
    const live = this.cars.filter(o => o.live && o !== this.driven);
    while (live.length >= LIVE_MAX) {
      live.sort((a, b) => b.pos.distanceToSquared(c.pos) - a.pos.distanceToSquared(c.pos));
      this.park(live.shift()!);
    }
    // (tipped to its slope as it stands; thrown about by a knock, upright: its wheels will find the ground)
    const yaw = yawOf(c.rot), stood = uprightness(c.rot) > 0.93;
    c.pos.y += 0.04;
    c.live = new Vehicle(world, c.spec, c.pos, yaw, stood ? c.rot : null);
    c.live.ground = this.o.ground ?? null;
    if (c.sunk) c.live.sinkTo(c.sunk);
    if (c.boards) { c.live.freed(); c.boards = false; }
    c.sunk = undefined;
    c.unsettled = false;
    if (!stood) c.rot.setFromAxisAngle(UPV, yaw);
    c.prevPos.copy(c.pos);
    c.prevRot.copy(c.rot);
    c.still = 0;
    // (its wheels as they were: Jolt's start straight and unrolled)
    for (let i = 0; i < c.pose.length; i++) { c.pose[i]!.spin = 0; Object.assign(c.prevPose[i]!, c.pose[i]!); }
  }

  /** A Jolt vehicle that's stopped becomes a parked one, where it stands. */
  private park(c: Car): void {
    if (!c.live) return;
    c.live.read(c.pos, c.rot);
    for (let i = 0; i < c.pose.length; i++) { c.live.wheel(i, c.pose[i]!); c.pose[i]!.spin = 0; Object.assign(c.prevPose[i]!, c.pose[i]!); }
    if (c.pose.some((_, i) => c.live!.sunk(i) > 0.01)) c.sunk = c.pose.map((_, i) => c.live!.sunk(i));
    c.live.dispose();
    c.live = null;
    c.prevPos.copy(c.pos);
    c.prevRot.copy(c.rot);
    this.solidify(this.o.player.character.root.position);
  }

  /** Parked vehicles near the player are solid (their real weight, held where they stand); further off they're only drawn. */
  private solidify(p: THREE.Vector3): void {
    const { world } = this.o;
    for (const c of this.cars) {
      if (c.live || c.carried) continue;
      const d2 = (c.pos.x - p.x) ** 2 + (c.pos.z - p.z) ** 2;
      if (!c.box && d2 < SOLID_IN * SOLID_IN) {
        const s = c.spec;
        c.box = new CrashCar(world, { length: s.length, width: s.width, height: s.top, mass: s.mass, name: c.kind.name }, c.pos, c.rot);
      } else if (c.box && d2 > SOLID_OUT * SOLID_OUT) {
        c.box.dispose();
        c.box = null;
      }
    }
  }

  /**
   * Each parked one held where it stands (after the physics' steps, for the next frame's): one
   * that's been run into is a Jolt vehicle from now on, going as the knock sent it, its handbrake on.
   */
  private holdParked(dt: number): void {
    for (const c of this.cars) {
      const b = c.box;
      if (!b || c.live) continue;
      if (b.hit() > HIT) {
        const v = b.velocity({ x: 0, y: 0, z: 0 }), w = this.o.world.spin(b.body, { x: 0, y: 0, z: 0 });
        // (where the knock's put it, upright: its wheels will find the ground)
        const q = { x: 0, y: 0, z: 0, w: 1 };
        b.read(c.pos, q);
        c.rot.set(q.x, q.y, q.z, q.w);
        this.wake(c);
        (c.live as Vehicle | null)?.setVelocity(v, w);
        continue;
      }
      if (dt > 0) b.follow(c.pos, c.rot, dt);
    }
  }

  /** Keep a live vehicle out of the sea and on the map; put one on its side back on its wheels. */
  private keepDry(c: Car, live: Vehicle, dt: number): void {
    const v = live.velocity(V2), sp = Math.hypot(v.x, v.z), pos = c.pos;
    // the water's depth a little ahead of where it's going: deep, and it stops as at a wall
    if (sp > 0.3) {
      const ahead = c.spec.length / 2 + 0.8 + sp * 0.12;
      const ax = pos.x + (v.x / sp) * ahead, az = pos.z + (v.z / sp) * ahead;
      const depth = this.depthAt(ax, pos.y, az);
      const kept = shoreStop(v.x, v.z, depth);
      if (kept.stopped) live.setVelocity({ x: kept.vx, y: Math.min(v.y, 0), z: kept.vz });
    }
    if (c !== this.driven) return;
    const up = uprightness(c.rot), depth = this.depthAt(pos.x, pos.y, pos.z);
    const floor = this.o.floorAt(pos.x, pos.z, pos.y + 1);
    // where it last stood safely: on its wheels, on dry ground
    this.safe.wait -= dt;
    if (this.safe.wait <= 0 && live.grounded >= 3 && up > 0.9 && depth <= 0.05) {
      this.safe.wait = 0.5;
      this.safe.pos.copy(pos);
      this.safe.yaw = yawOf(c.rot);
      this.safe.set = true;
    }
    this.wet = depth > 1.0 ? this.wet + dt : 0;
    this.onSide = stranded(up, sp) ? this.onSide + dt : 0;
    const lost = !Number.isFinite(pos.y) || pos.y < floor - 40;
    if ((this.wet > 1 || lost) && this.safe.set) {
      live.place(V.copy(this.safe.pos).setY(this.safe.pos.y + 0.6), this.safe.yaw);
      c.pos.copy(V); c.rot.setFromAxisAngle(UPV, this.safe.yaw); c.prevPos.copy(c.pos); c.prevRot.copy(c.rot);
      this.wet = 0;
      this.o.toast(lost ? "Back on solid ground" : "Pulled out of the sea");
    } else if (this.onSide > 1.5) {
      const yaw = yawOf(c.rot);
      live.place(V.copy(pos).setY(Math.max(pos.y, floor) + 1.0), yaw);
      c.pos.copy(V); c.rot.setFromAxisAngle(UPV, yaw); c.prevPos.copy(c.pos); c.prevRot.copy(c.rot);
      this.onSide = 0;
      this.o.toast("Back on its wheels");
    }
  }

  /** How deep the sea is over whatever's under (x, z) (a bridge's deck counts as dry), m. */
  private depthAt(x: number, y: number, z: number): number {
    const sea = this.o.seaAt(x, z);
    if (!Number.isFinite(sea)) return 0;
    const g = this.probe.groundY(x, Math.max(y, sea) + 3, z, 40);
    return waterDepth(g ?? -Infinity, sea);
  }

  // ---- parking ---------------------------------------------------------------------------------

  /** The vehicles of places the player's drawing near, parked (one place at a time). */
  private parkSites(p: THREE.Vector3): void {
    for (const s of this.sites) {
      if (s.done || (s.x - p.x) ** 2 + (s.z - p.z) ** 2 > SITE_NEAR * SITE_NEAR) continue;
      // (a place waits for the vehicles' models: parked once they're in, or once they've failed)
      if (modelsPending()) continue;
      s.done = true;
      const r = rng(s.seed);
      const spots = parkingCandidates(s.x, s.z, s.heading, s.r0, s.r1, s.seed, 40);
      let k = 0;
      for (const want of s.kinds) {
        const kind = this.pick(want, r());
        if (!kind) continue;
        const spec = driveSpec(kind.name);
        for (; k < spots.length; k++) {
          const c = spots[k]!;
          if (!this.fits(c.x, c.z, c.yaw, spec, false)) continue;
          this.add(kind, pickVariant(kind, r()), c.x, this.groundAt(c.x, c.z)!, c.z, c.yaw);
          k++;
          break;
        }
      }
      return;
    }
  }

  /** a driveable kind whose model is in: that model (an id; asked for, if it isn't held), or one of a category or mix from those in play, by a random number; null if there's none */
  private pick(want: DriveableName | Want, r: number): VehicleKind | null {
    const m = MODELS.find(x => x.id === want) ?? (isSandKind(want) ? catalogModel(want) : undefined);
    if (m && !modelReady(m.id)) wantModel(m.id);
    if (m) return modelReady(m.id) && isDriveableModel(m.id) ? vehicleKind(m.id) : null;
    const got = pickModel(r, mixOf(want as Want), x => modelReady(x.id) && isDriveableModel(x.id), modelsInPlay());
    return got ? vehicleKind(got.id) : null;
  }

  /**
   * Bring a vehicle alongside the player: in the city each press the next of the catalog's vehicles
   * (those in play now), on the country's roads a pickup, in the desert a 4×4 or a pickup. `only`: a
   * catalog model's id, or a category (playtests).
   */
  summon(only?: DriveableName | Want): void {
    const { player } = this.o;
    const p = player.character.root.position, h = player.move.heading;
    let kind: VehicleKind | null;
    if (only) kind = this.pick(only, this.random());
    else if (this.o.cityAt(p.x, p.z)) {
      const ready = modelsInPlay().filter(m => modelReady(m.id) && isDriveableModel(m.id));
      kind = ready.length ? vehicleKind(ready[this.bigTurn++ % ready.length]!.id) : null;
    } else kind = this.pick(this.onRoad(p.x, p.z, 25) ? "pickup" : "desert", this.random());
    if (!kind) { this.o.toast("No vehicle to bring yet: they're still loading"); return; }
    const variant = pickVariant(kind, this.random());
    void loadNear(kind.name);
    const spec = driveSpec(kind.name, variant);
    // (the one brought last goes: there's only ever the one)
    const old = this.cars.find(c => c.summoned && c !== this.driven);
    if (old) this.remove(old);
    const rx = -Math.cos(h), rz = Math.sin(h), fx = Math.sin(h), fz = Math.cos(h);
    const side = spec.width / 2 + 1.6;
    const tries: [number, number][] = [[side, 0], [-side, 0], [0, spec.length / 2 + 2], [0, -spec.length / 2 - 2], [side + 2, 0], [-side - 2, 0], [side, 4], [-side, 4], [side, -4], [-side, -4], [side + 4, 2], [-side - 4, 2]];
    const places = tries.map(([a, b]) => ({ x: p.x + rx * a + fx * b, z: p.z + rz * a + fz * b, yaw: h }));
    // (never on a camp's own ground, among its tents: outside its fence, as near him as there's room)
    const camp = this.o.camps?.find(c => Math.hypot(c.x - p.x, c.z - p.z) < (c.r ?? 22) + 3);
    if (camp) {
      const r = camp.r ?? 22;
      places.splice(0, places.length, ...parkingCandidates(camp.x, camp.z, Math.atan2(p.x - camp.x, p.z - camp.z), r + 3, r + 16, 77, 60).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)));
    }
    for (const { x, z, yaw } of places) {
      if (!this.fits(x, z, yaw, spec, true)) continue;
      const c = this.add(kind, variant, x, this.groundAt(x, z)!, z, yaw);
      c.summoned = true;
      const by = this.o.input.lastDevice;
      this.o.toast(camp ? `A ${spec.label} is outside the camp` : `A ${spec.label} is here: ${by === "touch" ? "tap Get in" : by === "controller" ? "press Y" : "press E"} beside it`);
      return;
    }
    this.o.toast("No room for a vehicle here");
  }

  /** Would a vehicle fit at (x, z) facing `yaw`: level, dry, clear of buildings, other vehicles and (unless `onRoads`) the roads? */
  private fits(x: number, z: number, yaw: number, spec: DriveSpec, onRoads: boolean): boolean {
    const g = this.groundAt(x, z);
    if (g === null) return false;
    const s = Math.sin(yaw), c = Math.cos(yaw), hl = spec.length / 2, hw = spec.width / 2;
    // level and dry under all four corners
    for (const [a, b] of [[hw, hl], [-hw, hl], [hw, -hl], [-hw, -hl]] as const) {
      const cx = x + c * a + s * b, cz = z - s * a + c * b;
      const y = this.probe.groundY(cx, g + 2, cz, 4);
      if (y === null || Math.abs(y - g) > 0.35 || waterDepth(y, this.o.seaAt(cx, cz)) > 0) return false;
    }
    if (waterDepth(g, this.o.seaAt(x, z)) > 0) return false;
    // nothing in the way (from just above the kerbs to its roof)
    const h = spec.top - 0.3;
    if (this.probe.boxHits(V.set(x + s * spec.mid, g + 0.3 + h / 2 + 0.02, z + c * spec.mid), spec.width + 0.3, h, spec.length + 0.3, yaw)) return false;
    if (crowded({ x, z, r: hl }, this.cars.map(o => ({ x: o.pos.x, z: o.pos.z, r: o.spec.length / 2 })), 0.6)) return false;
    if (!onRoads && this.onRoad(x, z, Math.max(hl, hw) + 1)) return false;
    if (this.o.traffic?.near(x, z, hl + 6).some(t => Math.hypot(t.x - x, t.z - z) < hl + t.kind.length / 2 + 1)) return false;
    return true;
  }

  /** The top of the ground (or a deck, a kerb) at (x, z), or null. */
  private groundAt(x: number, z: number): number | null {
    const top = this.o.floorAt(x, z);
    return this.probe.groundY(x, top + 2.5, z, 8);
  }

  /** Is (x, z) within `margin` m of a road's carriageway? */
  private onRoad(x: number, z: number, margin: number): boolean {
    for (const r of this.roadCells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
      if (distanceToLine(x, z, r.pts) < r.width / 2 + margin) return true;
    }
    return false;
  }

  private add(kind: VehicleKind, variant: number, x: number, y: number, z: number, yaw: number, plate: PlateNo = plateFor(this.nextId * 577 + 3, kind.category)): Car {
    const spec = driveSpec(kind.name, variant);
    const parts = { wheels: carLods(kind, variant)?.wheels ?? [] };
    const mesh = new THREE.InstancedMesh(this.body(kind, variant, 3), carMaterial(), 1);
    mesh.name = `parked ${kind.name}`;
    mesh.receiveShadow = true;
    const pos = new THREE.Vector3(x, y + 0.01, z), rot = new THREE.Quaternion().setFromAxisAngle(UPV, yaw);
    mesh.position.copy(pos);
    mesh.quaternion.copy(rot);
    this.o.scene.add(mesh);
    const plates = new PlatePair(plate, carLods(kind, variant)?.plates[2] ?? []);
    mesh.add(plates.mesh);
    // (the wheels drawn where the model has them; at rest, standing on the ground)
    const pose = spec.wheels.map(w => ({ steer: 0, angle: 0, spin: 0, y: w.radius - STANDING, flat: STANDING }));
    const wheelOf = parts.wheels.map(w => {
      let best = 0;
      spec.wheels.forEach((p, i) => { if (Math.hypot(p.x - w.x, p.z - w.z) < Math.hypot(spec.wheels[best]!.x - w.x, spec.wheels[best]!.z - w.z)) best = i; });
      return best;
    });
    const c: Car = {
      id: this.nextId++, kind, variant, spec, mesh, lods: null, plates, lod: 3, rider: false, pos, rot, box: null, live: null, prevPos: pos.clone(), prevRot: rot.clone(), still: 0, summoned: false, home: { x, z }, plate,
      wheels: parts.wheels, wheelOf, pose, prevPose: pose.map(p => ({ ...p })), rig: null, parts: null, rigWheelOf: [], npc: null,
      rolled: pose.map(() => ({ shown: 0, at: 0 })), unsettled: true,
    };
    this.cars.push(c);
    this.solidify(this.o.player.character.root.position);
    return c;
  }

  private remove(c: Car): void {
    if (c.rig) { c.rig.dispose(); c.rig.root.removeFromParent(); c.rig = null; c.parts = null; }
    if (c.live) { c.live.dispose(); c.live = null; }
    if (c.box) { c.box.dispose(); c.box = null; }
    c.plates.dispose();
    this.o.scene.remove(c.mesh);
    this.cars.splice(this.cars.indexOf(c), 1);
  }

  /** A kind's variant's body at a level of detail, as the traffic draws it (made the first time it's wanted, then shared). */
  private body(kind: VehicleKind, variant: number, lod: number): THREE.BufferGeometry {
    const lods = carLods(kind, variant);
    if (!lods) return EMPTY;
    const i = Math.min(lod, lods.geometries.length - 1);
    const key = `${lods.key}/${variant}#${i}`;
    let g = this.bodies.get(key);
    if (g) return g;
    const shape = lods.geometries[i]!;
    g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(shape.attributes)) if (name !== "iLamp" && name !== "iPaint" && name !== "iCar") g.setAttribute(name, a);
    g.setIndex(shape.index);
    g.boundingSphere = shape.boundingSphere?.clone() ?? null;
    g.boundingBox = shape.boundingBox?.clone() ?? null;
    // (its paint, its lamps off: a parked one's)
    const { paint } = addCarInstances(g, 1, shape.userData.cabin as number), p = lods.paint;
    if (p) { paint.array[0] = p.r; paint.array[1] = p.g; paint.array[2] = p.b; paint.array[3] = 0; } else paint.array[3] = 1;
    this.bodies.set(key, g);
    return g;
  }

  /** Each body at the level of detail its distance from the camera wants (as the traffic's are). */
  private detail(): void {
    const eye = this.o.camera.position, near = WHEEL_DETAIL.near, far = WHEEL_DETAIL.far;
    for (const c of this.cars) {
      if (c.rig?.root.visible) c.rig.detail(eye);
      if (!c.mesh.visible) continue;
      const d2 = c.mesh.position.distanceToSquared(eye);
      const lod = c === this.driven || d2 < near * near ? 0 : d2 < (far * 0.5) ** 2 ? 1 : d2 < far * far ? 2 : 3;
      if (lod === c.lod) continue;
      const g = this.body(c.kind, c.variant, lod);
      // (its model's shapes given back while it stood far off: asked for again now it's in sight, and it's drawn when they're in)
      if (g === EMPTY) { if (d2 < IN_SIGHT * IN_SIGHT) wantModel(c.kind.name); continue; }
      c.lod = lod;
      c.mesh.geometry = g;
      const at = carLods(c.kind, c.variant)?.plates;
      if (at) c.plates.place(at[Math.min(lod, at.length - 1)]!);
    }
  }

  /** (carPool.ts: these don't drive off by themselves) */
  readonly stays = true;

  /** Is one of its vehicles of this model being driven, got into, or in sight (carPool.ts: a model that's left play keeps its shapes while one is)? */
  uses(id: string): boolean {
    const eye = this.o.camera.position;
    for (const c of this.cars) {
      if (c.kind.name !== id) continue;
      if (c === this.driven || c === this.approach?.car || c.rig || c.live || c.mesh.position.distanceToSquared(eye) < IN_SIGHT * IN_SIGHT) return true;
    }
    return false;
  }

  /** Let go of everything made of a model's shapes (none of its vehicles is in sight; the shapes are about to be given back): those far off are drawn again when they're back. */
  forget(id: string): void {
    for (const c of this.cars) if (c.kind.name === id) { c.mesh.geometry = EMPTY; c.lod = -1; }
    for (const [key, g] of this.bodies) if (key.startsWith(`${id}/`)) { g.dispose(); this.bodies.delete(key); }
  }

  // ---- what's shown ----------------------------------------------------------------------------

  private showPrompt(c: Car | null, take: Seen | null = null, parked: CarSpot | null = null): void {
    const device = this.o.input.lastDevice === "controller" ? handKind() : this.o.input.lastDevice, pad = this.o.input.lastDevice === "controller";
    const key = c ? `${c.id}|${device}` : take ? `t${take.uid}|${device}` : parked ? `p${parked.x}|${parked.z}|${device}` : "";
    if (key === this.promptKey) return;
    this.promptKey = key;
    this.prompt.hidden = !c && !take && !parked;
    if (!c && !take && !parked) return;
    if (take) {
      // (one of the traffic's: taken from its driver)
      const what = driveSpec(take.kind.name, take.variant).label;
      this.prompt.innerHTML = pad ? `${handIcon("Y")} take the ${what}` : device === "touch" ? `Tap <b>Get in</b> to take the ${what}` : `Press <kbd>E</kbd> to take the ${what}`;
      return;
    }
    const what = c ? c.spec.label : driveSpec(parked!.kind, parked!.variant).label;
    this.prompt.innerHTML = pad ? `${handIcon("Y")} get in the ${what}` : device === "touch" ? `Tap <b>Get in</b> to drive the ${what}` : `Press <kbd>E</kbd> to get in the ${what}`;
  }

  /** the speed as the player reads it: km/h, or mph */
  speedUnit: SpeedUnit = "kmh";

  private showGauge(): void {
    const s = this.board ? null : this.status, dial = this.o.dial, g = this.gauged;
    if (!dial) return;
    if (s) {
      const v = Math.abs(s.speed), e = this.driven?.live?.engine;
      g.shown = speedText(v, this.speedUnit).n;
      g.exact = v * (this.speedUnit === "mph" ? 2.236936 : 3.6);
      g.unit = this.speedUnit;
      // (one with a single gear, the electric one: just D)
      g.gear = s.gear < 0 ? "R" : s.gear === 0 ? "N" : this.driven?.spec.gears.length === 1 ? "D" : String(s.gear);
      g.revs = e && this.driven ? e.rpm / this.driven.spec.rpm : 0;
    }
    dial.update(this.frameDt, s ? g : null);
  }
  private readonly gauged: Gauged = { shown: 0, exact: 0, unit: "kmh", gear: "", revs: 0 };

  /** for playtests: the vehicles, where they are and whether they're live */
  get debug(): { kind: string; x: number; y: number; z: number; yaw: number; length: number; width: number; live: boolean; solid: boolean; driven: boolean }[] {
    return this.cars.map(c => ({ kind: c.kind.name, x: c.pos.x, y: c.pos.y, z: c.pos.z, yaw: yawOf(c.rot), length: c.spec.length, width: c.spec.width, live: !!c.live, solid: !!c.box, driven: c === this.driven }));
  }

  /** where the vehicle you're in is (null: on foot); not to be changed */
  get at(): Readonly<THREE.Vector3> | null { return this.driven?.pos ?? null; }

  /** the vehicles that move (each's place itself, not a copy), added to `out` */
  moving(out: { x: number; z: number }[]): void {
    for (const c of this.cars) if (c.live || c === this.driven) out.push(c.pos);
  }

  /** the vehicles within r m of p (as `debug` has them), for the people indoors */
  near(p: { x: number; z: number }, r: number): Drive["debug"] {
    let any = false;
    for (const c of this.cars) if (Math.abs(c.pos.x - p.x) < r && Math.abs(c.pos.z - p.z) < r) { any = true; break; }
    return any ? this.debug.filter(c => Math.abs(c.x - p.x) < r && Math.abs(c.z - p.z) < r) : NONE;
  }

  /**
   * Those standing or creeping within `r` m, for the people about to walk round (`to`: their list of vehicles). They make
   * room for the one you're in before it touches them (it's added first; true: there is one).
   */
  standing(to: { add(x: number, z: number, yaw: number, hw: number, hl: number, v: number): void }, x: number, z: number, r: number): boolean {
    const d = this.driven, slow = !!d && this.speedOf(d) < 6.5;
    if (slow) to.add(d.pos.x, d.pos.z, yawOf(d.rot), d.spec.width / 2, d.spec.length / 2 + ROOM, this.speedOf(d));
    for (const c of this.cars) {
      if (c === d || Math.abs(c.pos.x - x) > r || Math.abs(c.pos.z - z) > r) continue;
      const v = this.speedOf(c);
      if (v < 6.5) to.add(c.pos.x, c.pos.z, yawOf(c.rot), c.spec.width / 2, c.spec.length / 2, v);
    }
    return slow;
  }

  // ---- the phone's services (src/game/services/live) ---------------------------------------------------

  private lastDriven = 0;
  private digging = 0;
  /**
   * What the services may do with the vehicles here: set one down and take it away (the player's own
   * cars), look one up by its number, and move one by hand (a recovery truck, and what's on its hook).
   */
  readonly services = {
    /** A car set down there (`exact`: whatever's in the way). Null: its model isn't in (it's asked for), or there's no room. */
    put: (id: string, variant: number, plate: PlateNo, x: number, z: number, yaw: number, exact = false): number | null => {
      const kind = kindOrNull(id);
      if (!kind || !isDriveableModel(id)) return null;
      if (!modelReady(id)) { wantModel(id); return null; }
      const y = this.groundAt(x, z);
      if (y === null || (!exact && !this.fits(x, z, yaw, driveSpec(id, variant), true))) return null;
      return this.add(kind, variant, x, y, z, yaw, plate).id;
    },
    /** Somebody's car, whichever comes, stood there (null: no room, or no model's in yet). */
    leave: (want: Want, x: number, z: number, yaw: number): number | null => {
      const got = pickModel(Math.random(), mixOf(want), m => modelReady(m.id) && isDriveableModel(m.id), modelsInPlay());
      return got ? this.services.put(got.id, Math.floor(Math.random() * 6), parkedPlate(x, z, got.category), x, z, yaw) : null;
    },
    /** Out of the world (not one being driven). */
    take: (id: number): void => { const c = this.byId(id); if (c && c !== this.driven && c !== this.approach?.car) { if (c.npc?.inside) c.npc.pull(true); this.remove(c); } },
    get: (id: number): ServiceCar | null => { const c = this.byId(id); return c ? this.serviceCar(c) : null; },
    /** the one the player's in, or was in last */
    last: (): ServiceCar | null => { if (this.driven) this.lastDriven = this.driven.id; const c = this.byId(this.lastDriven); return c ? this.serviceCar(c) : null; },
    /** Somebody's (`on`): he can't get into it; or his to drive, from now. */
    keep: (id: number, on: boolean): void => { const c = this.byId(id); if (c) c.kept = on; },
    /** Its wheels dug out of the sand and boards put under them: it'll go, if it's got going before it's off them. */
    freed: (id: number): void => { const c = this.byId(id); if (!c) return; if (c.live) c.live.freed(); else { c.sunk = undefined; c.boards = true; } if (id === this.lastDriven) this.digging = 0; },
    /** its hazard lights, left on by whoever parked it */
    hazards: (id: number, on: boolean): void => { const c = this.byId(id); if (c) c.hazards = on; },
    /** those stood about within `r` */
    near: (x: number, z: number, r: number): ServiceCar[] => this.cars.filter(c => !c.carried && c !== this.approach?.car && (c.pos.x - x) ** 2 + (c.pos.z - z) ** 2 < r * r).map(c => this.serviceCar(c)),
    /** Were it there: is there nothing against its front (`way` 1) or its back (−1)? */
    clear: (id: number, x: number, z: number, yaw: number, way: number): boolean => {
      const c = this.byId(id), g = this.groundAt(x, z);
      if (!c || g === null) return false;
      const e = c.spec.length / 2 + 0.12, sx = Math.sin(yaw), sz = Math.cos(yaw), cx = x + sx * (c.spec.mid + e * way), cz = z + sz * (c.spec.mid + e * way), h = c.spec.top - 0.45;
      if (waterDepth(g, this.o.seaAt(cx, cz)) > 0.2 || this.probe.boxHits(V.set(cx, g + 0.45 + h / 2, cz), c.spec.width * 0.94, h, 0.24, yaw)) return false;
      for (const s of [-1, 0, 1]) {
        const px = cx + sz * s * c.spec.width * 0.42, pz = cz - sx * s * c.spec.width * 0.42;
        for (const o of this.cars) if (o !== c && (o.pos.x - x) ** 2 + (o.pos.z - z) ** 2 < 144 && distanceToBox(px, pz, { x: o.pos.x, z: o.pos.z, yaw: yawOf(o.rot), length: o.spec.length, width: o.spec.width }) < 0.15) return false;
        if (this.o.traffic?.near(x, z, 9).some(t => Math.hypot(t.x - px, t.z - pz) < 1.3)) return false;
      }
      return true;
    },
    turn: (id: number): THREE.Quaternion | null => this.byId(id)?.rot.clone() ?? null,
    model: (id: number): { model: string; variant: number } | null => { const c = this.byId(id); return c ? { model: c.kind.name, variant: c.variant } : null; },
    /** One of the traffic's, its driver and all, taken in hand (null: it can't be: no rig for it here). */
    borrow: (uid: number): number | null => { const tk = this.o.jack?.take(uid); if (!tk) return null; const c = this.fromTraffic(tk); c.carried = true; return c.id; },
    /** Taken in hand (`on`), or put back on its wheels where it is. False: somebody's in it. */
    hold: (id: number, on: boolean): boolean => {
      const c = this.byId(id);
      if (!c || c === this.driven || c === this.approach?.car) return false;
      if (on) { if (c.live) this.park(c); if (c.box) { c.box.dispose(); c.box = null; } } else { c.unsettled = true; for (const q of c.pose) q.steer = 0; }
      c.carried = on;
      return true;
    },
    /** Moved by hand: there and turned so from this frame, its wheels rolled on `rolled` metres and turned by `steer`. */
    carry: (id: number, at: { x: number; y: number; z: number }, turn: THREE.Quaternion, rolled = 0, steer = 0): void => {
      const c = this.byId(id);
      if (!c?.carried) return;
      c.pos.set(at.x, at.y, at.z); c.rot.copy(turn);
      c.prevPos.copy(c.pos); c.prevRot.copy(c.rot);
      c.spec.wheels.forEach((w, i) => { const q = c.pose[i]!; q.angle += rolled / w.radius; q.steer = w.front ? steer : 0; Object.assign(c.prevPose[i]!, q); });
    },
    /** Is the driven car's engine digging it in? (looked at a few times a second) */
    dig: (dt: number): void => {
      const c = this.driven, live = c?.live;
      const stuck = !!live && !this.board && Math.abs(this.lastIn.forward) > 0.4 && Math.abs(live.forwardSpeed) < 0.8 && uprightness(c.rot) > 0.6 && SINKS.has((this.o.ground ?? ON_TARMAC)(c.pos.x, c.pos.y, c.pos.z));
      this.digging = stuck ? this.digging + dt : live && Math.abs(live.forwardSpeed) < 1.5 ? this.digging : 0;
    },
  };
  private byId(id: number): Car | undefined { return this.cars.find(c => c.id === id); }
  private serviceCar(c: Car): ServiceCar {
    const s = c.spec;
    return {
      id: c.id, x: c.pos.x, y: c.pos.y, z: c.pos.z, yaw: yawOf(c.rot), speed: this.speedOf(c), up: uprightness(c.rot), deep: this.depthAt(c.pos.x, c.pos.y, c.pos.z),
      bogged: c.id === this.lastDriven && this.digging > 4, sunk: c.live ? Math.max(...c.pose.map((_, i) => c.live!.sunk(i))) : Math.max(0, ...(c.sunk ?? [])), driven: c === this.driven, length: s.length, width: s.width, height: s.top,
    };
  }

  /** for playtests: get into the nearest vehicle within `r` m, whatever the rules say (`walk`: walking up and opening the door, as E does) */
  enterNearest(r = 30, walk = false): boolean {
    const p = this.o.player.character.root.position;
    let best: Car | null = null, d = r;
    for (const c of this.cars) { const dd = distanceToBox(p.x, p.z, { x: c.pos.x, z: c.pos.z, yaw: yawOf(c.rot), length: c.spec.length, width: c.spec.width }); if (dd < d) { d = dd; best = c; } }
    if (best && !this.driven && !this.approach) { if (walk) this.startApproach(best); else this.getIn(best); }
    return !!best;
  }

  /** for playtests: get out now (`animated`: stop and get out as E does) */
  exit(animated = false): void {
    if (!this.driven) return;
    if (animated) { this.leaving = true; this.leaveT = 0; } else this.getOut();
  }

  /** for playtests: where the getting in or out is (its phase and time), the steering wheel's turn, each hand's hold on it */
  get boardDebug(): { phase: string; t: number; total: number; wheel: number; hands: { angle: number }[]; door: number } | null {
    if (!this.driven && !this.approach) return null;
    const b = this.board;
    return {
      phase: this.approach ? "approach" : b ? b.script.sample(b.t, newSample()).phase : "seated",
      t: b?.t ?? 0, total: b?.script.total ?? 0, wheel: this.wheelTurn,
      hands: [this.hands.hand(0), this.hands.hand(1)], door: b ? b.script.sample(b.t, newSample()).door : 0,
    };
  }

  /** for playtests: what the driver's asking for (held until changed) */
  set testWish(w: DriverWish | null) {
    this.forced = w;
  }

  private forced: DriverWish | null = null;

  /** the wish to use this step (a playtest's, if one's set) */
  get currentWish(): DriverWish {
    return this.forced ?? this.wish;
  }
}

/** the heading a vehicle turned by `q` faces (0 along +z) */
function yawOf(q: THREE.Quaternion): number {
  const fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
  return Math.atan2(fx, fz);
}

const ON_TARMAC = (): Ground => "tarmac";

/** nothing to draw (a vehicle left far behind whose model's shapes have been given back: carPool.ts) */
const EMPTY = new THREE.BufferGeometry();
/** how near the camera a parked vehicle keeps its model's shapes (as far as the car parks' are drawn), m */
const IN_SIGHT = 450;

/** whether a catalog model can be driven */
function isDriveableModel(id: string): boolean {
  return isDriveable(id);
}

/** the row of vehicles by the start: one of each kind the catalog has (the first of each that's in play: carPool.ts), the most common kinds first */
function showcase(): DriveableName[] {
  const seen = new Set<string>(), out: DriveableName[] = [], ok = (id: string) => isDriveable(id) && inPlay(id);
  for (const cat of ["luxury_suv", "suv", "pickup", "sedan", "coupe", "hatchback", "van", "taxi"]) {
    for (const m of MODELS) if (m.category === cat && !seen.has(cat) && ok(m.id)) { seen.add(cat); out.push(m.id); }
  }
  // (and the Cybertruck, and a second of the commonest kinds, to make seven)
  for (const m of MODELS) if (out.length < 7 && !out.includes(m.id) && ok(m.id)) out.push(m.id);
  return out;
}


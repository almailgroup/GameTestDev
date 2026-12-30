import { standRig } from "../../world/traffic/stance";
import { SIGHT } from "../../engine/core/sight";
import { spokeBlur } from "../../world/traffic/tyreSquash";
import { RimBlur } from "../../world/traffic/rimBlur";
import * as THREE from "three";
import type { CharacterAssets } from "../../engine/character/assets";
import { Character } from "../../engine/character/Character";
import { rng, type BodyParams } from "../../engine/character/params";
import { personFor } from "../../engine/character/people/look";
import { boardingScript, pulledOutScript, seatedScript, newSample, type BoardScript, type Person } from "../../engine/animation/Boarding";
import { SteeringHands, wheelAngle } from "../../engine/animation/Seated";
import { nearestVehicle, type VehicleSpot } from "../../engine/vehicle/logic";
import { driveSpec, isDriveable } from "../../engine/vehicle/specs";
import type { Seen, Traffic } from "../../world/traffic/Traffic";
import { carLods, type CarLods, type VehicleKind } from "../../world/traffic/vehicles";
import { trafficPlate, type PlateNo } from "../../world/traffic/plates";
import { CarShadows } from "../../world/traffic/carShadows";
import { buildRig, type VehicleRig } from "../../world/traffic/vehicleRig";
import { glance, HEAD } from "../../world/traffic/cabins";
import { wearOf } from "../../world/traffic/carLook";
import { roomFor } from "../../world/traffic/rigRoom";
import { nearIn, soonNear } from "../../world/traffic/modelCars";
import { cabinOf, DriverBody, personOf, STAND_CLIP, type CabinParts, type Driving } from "./DriverBody";
import { FACE_SEEN, faceOn, type FaceLife, type FaceNow } from "../../engine/character/faceLife";
import { OLD, personaOf } from "../../engine/character/persona";
import { whoDrives } from "../../world/traffic/drivers";
import { AtTheWheel } from "./AtTheWheel";
import { Riders, type Party } from "./Riders";

/**
 * The traffic close by as the cars the player drives are: the nearest few of the traffic's cars
 * (`RIGS`) drawn as rigs (world/traffic/vehicleRig.ts: the same body, its tinted glass see-through,
 * the cabin inside) in place of the traffic's own instanced shapes, each with someone at the wheel:
 * a person made as the crowd's are, sitting in the driver's seat, hands on the steering wheel as it
 * turns with the road wheels (DriverBody.ts, as the player drives): the same person whose habits the
 * traffic drives it by (world/traffic/drivers.ts), looking into the turn and at the mirrors, leaning
 * as the car brakes and corners, a hand to the horn when it sounds (AtTheWheel.ts). With them ride
 * whoever else is in that car (Riders.ts): each car its own number; when the car's taken or wrecked
 * they stay in it, frightened, for as long as it's watched (its only door is the driver's), and the
 * moment it isn't they're out, stood by their own side of it, and off with the crowd. Same place, same paint, its
 * wheels rolling and turned as the traffic's are, its lamps as they were (headlamps, brake lamps,
 * the indicator; but no spot lights on the road: those are the driven car's). Further off they're
 * the traffic's again (whose glass is the same dark tint, but not see-through).
 *
 * Rigs and drivers are kept for use again (a rig made takes a moment; so does a person).
 *
 * And taking one (`Jacker`, for Drive.ts): the car is held to a stop, then let go by the traffic for
 * good and handed over (its rig, and its driver still in the seat), to be got into by the door; its
 * driver is pulled out as the player does (`TakenDriver.pull`: engine/animation/Boarding.ts
 * `pulledOutScript`), sent stumbling out, and handed to the crowd: their body physics, they stagger
 * or fall, get up and run off.
 *
 * A car that's crashed (a wreck: Traffic.ts) is drawn tipped and turned as its body is, its hazard
 * lights flashing; a few seconds on, its driver gets out (most do) by the door as the player does,
 * and stands by it looking it over (handed to the crowd, told to stay there a while).
 */

/**
 * How many rigs at most, and how near the camera they're made and let go, m: a desktop's, a phone's.
 * `least`: how many, and how near, on one that's short of time (RigRoom: `room` says how much there is).
 */
export const RIGS = {
  desktop: { max: 20, near: 74, out: 86, least: { max: 10, near: 56 } },
  phone: { max: 6, near: 42, out: 50, least: { max: 4, near: 34 } },
};
/**
 * How far off a car's model is asked for, m, and how many different ones at a time: its file's here,
 * and what's worked out from it done, before the car's near enough to be drawn so. (Asked for only
 * then, most had driven past by the time it came.)
 */
export const AHEAD = { desktop: { reach: 170, models: 8 }, phone: { reach: 110, models: 4 } };
/** how often it looks further off for those, s; and a rig whose file wasn't in is tried again this soon, s */
const LOOK_AHEAD = 0.4, AGAIN = 0.2;

/** the traffic's kinds that are drawn as rigs: the driveable ones whose model has a driver's door that opens */
const rigged = (k: VehicleKind) => k.model.door && isDriveable(k.name);

/** a candidate for a rig: which vehicle (`uid`), and how far from the camera, m */
export interface RigPick { uid: number; d: number }

/**
 * Which of the traffic to draw as rigs: those within `near` (and those already drawn so, within
 * `out`), at most `max`, the nearest first (one already drawn counted a few metres nearer than it
 * is, so two at about the same distance don't swap back and forth).
 */
export function pickRigs(cands: readonly RigPick[], have: ReadonlySet<number>, max: number, near: number, out: number): Set<number> {
  const keep = cands.filter(c => c.d < (have.has(c.uid) ? out : near));
  const score = (c: RigPick) => c.d - (have.has(c.uid) ? 6 : 0);
  keep.sort((a, b) => score(a) - score(b));
  return new Set(keep.slice(0, Math.max(0, max)).map(c => c.uid));
}

/**
 * Who drives a traffic vehicle (by its number): the same person each time that vehicle comes near,
 * and the one it's driven as (drivers.ts `whoDrives`): as old as that person is.
 */
export function driverOf(uid: number, winter: boolean): { seed: number; params: BodyParams } {
  const seed = whoDrives(uid);
  return { seed, params: personFor(seed, { place: "street", driving: true, winter, elder: personaOf(seed).age >= OLD }) };
}

/** the same person as they're seen from afar, through the glass (world/traffic/cabins.ts) */
export function driverAtAGlance(uid: number, winter: boolean): number {
  const { params } = driverOf(uid, winter), wear = params.look.wear, dress = wear?.dress ?? "", s = wear?.paint.slots, on = s?.over ?? s?.top;
  const head = dress === "dishdashaShemagh" ? HEAD.checked : dress === "dishdasha" ? HEAD.white : params.sex === "female" && s?.head ? HEAD.black : s?.head ? HEAD.cap : HEAD.hair;
  return glance(on?.colour ?? params.look.top.color, head);
}

/** someone at the wheel */
interface Driver {
  c: Character;
  body: DriverBody;
  person: Person;
  seed: number;
  hands: SteeringHands;
  /** where they look, how they lean, what the right hand leaves the wheel for */
  mind: AtTheWheel;
  /** their seated pose in the rig they're in */
  seated: BoardScript | null;
  faces?: FaceLife;
}

/** a traffic vehicle drawn as a rig */
interface Cab {
  uid: number;
  key: string;
  rig: VehicleRig;
  /** its plainer shapes (its shadow's one of them) */
  lods: CarLods | null;
  parts: CabinParts;
  driver: Driver | null;
  /** whoever else is in it (null: nobody), and whether it had crashed when last seen */
  party: Party | null;
  hit: boolean;
  /** seconds it's been a wreck out of the camera's view */
  unseen: number;
  /** the steering wheel's turn, and the road wheels' turn at full lock */
  wheel: number;
  lock: number;
  /** the rig's matrix last frame (between full posings the driver's carried along with it), the time since they were last posed, and whether they were drawn then */
  last: THREE.Matrix4;
  owed: number;
  posed: boolean;
  frame: number;
  speed: number;
  pedal: number;
}

/** seconds a taken or wrecked car has to be out of the camera's view before whoever's riding in it has got out */
const UNSEEN = 0.4;
/** how long a driver who's got out of their wreck stands by it, s (at least; and as much again at most) */
const LOOK_OVER = 25;

/** A driver of a car the player is taking (see `Jacker.take`). */
export interface TakenDriver {
  /** Pull them out (as the player does: they're hauled out by the door and sent stumbling off); `now`: out at once, beside the car. */
  pull(now?: boolean): void;
  /** being pulled out (or out) */
  readonly pulled: boolean;
  /** still in the car (or being pulled out of it) */
  readonly inside: boolean;
  /** where to take hold of them (their near shoulder, world), while being pulled out; null once they're out */
  collar(out: THREE.Vector3): THREE.Vector3 | null;
}

/** A traffic vehicle handed over to be driven: what it is, where, and its rig with its driver in it. */
export interface Taken {
  kind: VehicleKind;
  variant: number;
  x: number; y: number; z: number; yaw: number;
  steer: number; spin: number;
  rig: VehicleRig;
  parts: CabinParts;
  driver: TakenDriver;
  /** its number plate: it keeps it */
  plate: PlateNo;
}

/** Taking a car from the traffic (what Drive.ts asks of it). */
export interface Jacker {
  /** the traffic vehicle someone at `p` facing `heading` could take (slow or stopped, in reach, one with a driver's door), or null */
  near(p: THREE.Vector3, heading: number): Seen | null;
  /** have it pull up and wait (`on` false: let it go again) */
  hold(uid: number, on: boolean): void;
  /** how fast it's going now, m/s (−1: it's gone) */
  speed(uid: number): number;
  /** take it off the traffic for good, and hand it over (null if it's gone, or can't be: no rig for it) */
  take(uid: number): Taken | null;
}

export interface TrafficCabsOptions {
  scene: THREE.Scene;
  traffic: Traffic;
  assets: CharacterAssets;
  /** where pulled-out drivers go (they run off as people do); without one they're simply gone */
  crowd?: {
    adopt(c: Character, seed: number, shove?: { j: THREE.Vector3; at: THREE.Vector3; stun: number } | null, elder?: boolean): { walker: unknown; spare: Character | null };
    /** have someone stand a while (a driver by their wreck): facing `face`, kept near `post` */
    stay?(w: never, secs: number, face?: number, post?: [number, number], slack?: number): void;
    /** send someone hurrying off to (x, z), away from (fromX, fromZ) */
    scare?(w: never, x: number, z: number, fromX: number, fromZ: number): void;
  } | null;
  /** fewer rigs, posed less often */
  phone?: boolean;
  /** is it winter (what the drivers wear)? */
  winter?: () => boolean;
  seed?: number;
}

/** (their eyes go with the head: the way AtTheWheel has it) */
const FACE_NOW: FaceNow = { lookYaw: 0, lookPitch: 0, headYaw: 0, headPitch: 0, talking: false };
const M = new THREE.Matrix4(), MI = new THREE.Matrix4(), BX = new THREE.Vector3(), BY = new THREE.Vector3(), BZ = new THREE.Vector3(), B0 = new THREE.Vector3();
const V = new THREE.Vector3();
const SPHERE = new THREE.Sphere();

class Eviction implements TakenDriver {
  state: "seated" | "out" | "gone" = "seated";
  t = 0;
  script: BoardScript | null = null;
  /** getting out of their own accord (their car crashed), not pulled: no shove, and they stay by it */
  calm = false;
  /** their head round to the door, at whoever's come for the car: radians, and how fast it's turning */
  look = 0;
  lookV = 0;
  constructor(readonly d: Driver, readonly rig: VehicleRig, readonly parts: CabinParts, private readonly owner: TrafficCabs) {}
  get pulled(): boolean { return this.state !== "seated"; }
  get inside(): boolean { return this.state !== "gone"; }
  pull(now = false): void {
    if (this.state === "gone") return;
    if (now) { this.owner.letOut(this, true); return; }
    if (this.state === "seated") { this.state = "out"; this.t = 0; this.script = pulledOutScript(this.parts.cabin, this.d.person); }
  }
  collar(out: THREE.Vector3): THREE.Vector3 | null {
    if (this.state === "gone") return null;
    const b = this.d.c.bone("clavicle_l") ?? this.d.c.bone("spine_03");
    return b ? b.getWorldPosition(out) : null;
  }
}

/** (a car that's stopped, as its driver feels it) */
const STOPPED = { steer: 0, speed: 0, accel: 0, side: 0 };
/** how far round a driver looks at somebody come to their door, radians */
const AT_THE_DOOR = 1.15;
/** somebody of the crowd's, as much as is asked of them here */
interface Afoot { mode?: string; active?: unknown; balance?: number; fleeing?: boolean; away?: boolean; face?: number; c?: { root: THREE.Object3D } }
/** a driver pulled out of their car: what they do once they're on their feet again */
interface Robbed { w: Afoot; c: Character; rig: VehicleRig; seed: number; t: number; did: 0 | 1 | 2; until: number }

export class TrafficCabs implements Jacker {
  private readonly cabs = new Map<number, Cab>();
  /** rigs and drivers not in use, to use again */
  private readonly rigPool = new Map<string, { rig: VehicleRig; parts: CabinParts }[]>();
  private pooledRigs = 0;
  private readonly drivers: Driver[] = [];
  private readonly spares: Character[] = [];
  /** kinds that couldn't be made as rigs (the key, and when to try again) */
  private readonly failed = new Map<string, number>();
  private readonly evictions: Eviction[] = [];
  private readonly robbed: Robbed[] = [];
  /** the riders of the cars people rode in, and the riders of cars taken from the traffic with them still inside */
  readonly riders: Riders;
  private readonly orphans: { party: Party; rig: VehicleRig; half: number; unseen: number; at: THREE.Vector3 }[] = [];
  /** nobody's been made yet this frame (a rig, a person): one may be */
  private canMake = false;
  private readonly driving: Driving = { wheel: 0, throttle: 0, brake: 0, look: 0 };
  /** the wrecks whose drivers have got out (no one's put back at the wheel) */
  private readonly left = new Set<number>();
  private readonly specs = new Map<string, number>();
  private readonly random: () => number;
  private readonly frustum = new THREE.Frustum();
  private readonly sample = newSample();
  private readonly limits: { max: number; near: number; out: number };
  /** how much time there is for them (RigRoom.share; 1: for the most) */
  room = 1;
  private readonly eye = new THREE.Vector3();
  private clock = 0;
  private lookedAt = 0;
  private frame = 0;
  /** the time between frames, smoothed, s (how much the wheels blur), and the blurred ones */
  private frameMean = 1 / 60;
  private readonly rims: RimBlur;
  /** milliseconds the last update took (a readout) */
  ms = 0;

  constructor(private readonly o: TrafficCabsOptions) {
    this.random = rng(o.seed ?? 4471);
    this.rims = new RimBlur(o.scene, 24);
    this.riders = new Riders({ scene: o.scene, assets: o.assets, phone: o.phone, winter: o.winter });
    o.traffic.glance = uid => driverAtAGlance(uid, o.winter?.() ?? false);
    CarShadows.in(o.scene).sources.add(this.cast);
    { const { max, near, out } = o.phone ? RIGS.phone : RIGS.desktop; this.limits = { max, near, out }; }
  }

  /** the rigs' shadows (the sun shines in through their windows) */
  private readonly cast = (to: CarShadows): void => {
    for (const c of this.cabs.values()) if (c.lods) to.rig(c.lods, c.rig, "see-through");
  };

  /** how many traffic vehicles are drawn as rigs now, and how many have a driver in them */
  get count(): { rigs: number; drivers: number; pooled: number; riders: number; aboard: number } {
    let d = 0, aboard = 0;
    for (const c of this.cabs.values()) { if (c.driver) d++; aboard += 1 + (c.party?.riders.length ?? 0); }
    return { rigs: this.cabs.size, drivers: d, pooled: this.pooledRigs, riders: this.riders.seatedNow, aboard };
  }

  /** for playtests: the rigs' traffic vehicles (uid), and where they are */
  get debug(): { uid: number; x: number; z: number; driver: boolean }[] {
    return [...this.cabs.values()].map(c => ({ uid: c.uid, x: c.rig.root.position.x, z: c.rig.root.position.z, driver: !!c.driver }));
  }

  /** Once a frame, after the traffic's moved: which are rigs, and each rig and its driver posed as its vehicle is. */
  update(dt: number, camera: THREE.Camera): void {
    const t0 = performance.now();
    this.clock += dt;
    this.frame++;
    if (dt > 0) this.frameMean += (Math.min(0.1, dt) - this.frameMean) * 0.1;
    this.rims.begin();
    this.riders.begin();
    const traffic = this.o.traffic, eye = this.eye.copy(camera.position), L = this.limits, most = this.o.phone ? RIGS.phone : RIGS.desktop;
    L.max = Math.round(roomFor(most.least.max, most.max, this.room));
    L.near = roomFor(most.least.near, most.near, this.room);
    L.out = L.near + most.out - most.near;
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // (before the list below is asked for: `near` uses the same one again)
    this.askAhead(eye);
    // who's near enough
    const seen = traffic.near(eye.x, eye.z, L.out + 5);
    const cands: RigPick[] = [];
    const byUid = new Map<number, Seen>();
    for (const s of seen) {
      if (!rigged(s.kind) || s.mate) continue;
      const key = `${s.kind.name}/${s.variant}`, f = this.failed.get(key);
      if (f !== undefined && f > this.clock) continue;
      byUid.set(s.uid, s);
      cands.push({ uid: s.uid, d: Math.hypot(s.x - eye.x, s.y - eye.y, s.z - eye.z) });
    }
    const want = pickRigs(cands, new Set(this.cabs.keys()), L.max, L.near, L.out);
    for (const [uid, cab] of this.cabs) if (!want.has(uid) || !byUid.has(uid)) this.demote(cab);
    // (at most one new rig a frame, or one new person: each takes a moment to make. A rig is only made
    // with someone to sit in it)
    let made = 0;
    const first = this.drivers.length ? undefined : [...want].find(uid => !this.cabs.has(uid));
    if (first !== undefined) { this.drivers.push(this.makeDriver(first)); made++; }
    for (const uid of want) {
      if (made > 0 || !this.drivers.length) break;
      if (this.cabs.has(uid)) continue;
      if (this.promote(byUid.get(uid)!)) made++;
    }
    this.canMake = made === 0;
    for (const cab of this.cabs.values()) {
      const s = byUid.get(cab.uid)!;
      // (a wreck's driver gets out to look, once they've a mind to: and nobody gets back in)
      if (s.leave && !this.left.has(cab.uid)) { this.left.add(cab.uid); if (cab.driver) this.getOut(cab); }
      if (!cab.driver && !this.left.has(cab.uid)) cab.driver = this.takeDriver(cab, false);
      this.place(cab, s, dt);
    }
    if (this.left.size > 64) for (const uid of this.left) if (!this.o.traffic.find(uid)) this.left.delete(uid);
    for (const e of this.evictions.slice()) this.evict(e, dt);
    if (this.robbed.length) this.aftermath(dt);
    // those still in a car that's been taken: frightened of whoever's at its wheel now, for as long as the car's
    // watched; and out of it when it isn't
    for (let i = this.orphans.length - 1; i >= 0; i--) {
      const o = this.orphans[i]!, root = o.rig.root, far = root.parent ? root.position.distanceTo(eye) : Infinity;
      if (far > this.riders.out) { this.riders.leave(o.party); this.orphans.splice(i, 1); continue; }
      SPHERE.center.copy(root.position).setY(root.position.y + 1);
      SPHERE.radius = 3.5;
      const visible = this.frustum.intersectsSphere(SPHERE);
      // (nobody gets out of a car that's going along)
      const went = dt > 0 ? o.at.distanceTo(root.position) / dt : 0;
      o.at.copy(root.position);
      o.unseen = visible || went > 1 ? 0 : o.unseen + dt;
      if (o.unseen > UNSEEN) { this.outOf(o.party, o.rig, o.half); this.orphans.splice(i, 1); continue; }
      root.updateMatrixWorld(true);
      const at = o.party.driver;
      // (driven off with: it doesn't wear off while they're going anywhere)
      if (went > 2.5) o.party.alarm = Math.max(o.party.alarm, 0.5);
      o.party.from.set(at[0], at[1] + 0.5, at[2]).applyMatrix4(root.matrixWorld);
      if (this.riders.update(o.party, o.rig, dt, 0, 0, far, visible, this.canMake)) this.canMake = false;
    }
    this.riders.end();
    this.rims.end();
    this.ms = performance.now() - t0;
  }

  /** The models of the cars further off, on their way: the nearest's first, those in front counted nearer than those behind. */
  private askAhead(eye: THREE.Vector3): void {
    if (this.clock < this.lookedAt) return;
    this.lookedAt = this.clock + LOOK_AHEAD;
    const A = this.o.phone ? AHEAD.phone : AHEAD.desktop, by = new Map<string, number>(), e = M.elements;
    for (const s of this.o.traffic.near(eye.x, eye.z, A.reach)) {
      if (!rigged(s.kind)) continue;
      const dx = s.x - eye.x, dz = s.z - eye.z, behind = e[3]! * dx + e[11]! * dz < 0, d = Math.hypot(dx, dz) * (behind ? 1.8 : 1);
      if (d < (by.get(s.kind.name) ?? Infinity)) by.set(s.kind.name, d);
    }
    for (const [name] of [...by].sort((a, b) => a[1] - b[1]).slice(0, A.models)) soonNear(name);
  }

  /** A traffic vehicle's rig, if it's drawn as one now (for whoever's sitting in the back of it). */
  rigOf(uid: number): { rig: VehicleRig; parts: CabinParts } | null { return this.cabs.get(uid) ?? null; }

  // ---- taking one ------------------------------------------------------------------------------

  near(p: THREE.Vector3, heading: number): Seen | null {
    const list: VehicleSpot[] = [], cars: Seen[] = [];
    for (const s of this.o.traffic.near(p.x, p.z, 12)) {
      // (one that's been sent for, by whoever: not for the taking)
      if (!rigged(s.kind) || s.mate || this.o.traffic.errand(s.uid)) continue;
      list.push({ x: s.x, y: s.y, z: s.z, yaw: s.yaw, length: s.kind.length, width: s.kind.width, speed: s.speed });
      cars.push(s);
    }
    // (in reach a little further than a parked one: it may be rolling)
    const i = nearestVehicle(p.x, p.y, p.z, heading, list, 2.8);
    if (i < 0) return null;
    // (a copy: `near`'s list is used again)
    return { ...cars[i]! };
  }

  hold(uid: number, on: boolean): void {
    this.o.traffic.hold(uid, on);
  }

  speed(uid: number): number {
    return this.o.traffic.find(uid)?.speed ?? -1;
  }

  take(uid: number): Taken | null {
    const traffic = this.o.traffic, s = traffic.find(uid);
    if (!s) return null;
    let cab = this.cabs.get(uid);
    if (!cab) { if (!this.promote(s)) return null; cab = this.cabs.get(uid)!; }
    cab.driver ??= this.takeDriver(cab, true);
    this.place(cab, s, 0);
    this.cabs.delete(uid);
    traffic.release(uid);
    // (whoever's riding in it stays where they are, frightened: there's only the one door)
    if (cab.party?.riders.length) { this.riders.scare(cab.party, this.eye, true); this.orphans.push({ party: cab.party, rig: cab.rig, half: s.kind.width / 2, unseen: 0, at: cab.rig.root.position.clone() }); }
    const e = new Eviction(cab.driver!, cab.rig, cab.parts, this);
    e.look = cab.driver!.mind.look;
    this.evictions.push(e);
    return { kind: s.kind, variant: s.variant, x: s.x, y: s.y, z: s.z, yaw: s.yaw, steer: s.steer, spin: s.spin, rig: cab.rig, parts: cab.parts, driver: e, plate: trafficPlate(s.uid, s.kind.category) };
  }

  /**
   * Whoever was riding in a car that's been taken or wrecked, out of it while nobody was looking:
   * each stood by their own side of it (`half` its width), a step from where they sat, their back
   * to it, and given to the crowd, who hurry off. (No crowd: they're put by.)
   */
  private outOf(party: Party, rig: VehicleRig, half: number): void {
    const crowd = this.o.crowd;
    if (!crowd) { this.riders.leave(party); return; }
    rig.root.updateMatrixWorld(true);
    const rm = rig.root.matrixWorld, e = rm.elements, yaw = Math.atan2(e[8]!, e[10]!);
    this.riders.handOver(party, (c, seed, seat, elder) => {
      // (the middle of a row gets out on the kerb's side: the right)
      const side = seat.side !== 0 ? seat.side : -1, x = side * (half + 0.55), z = seat.hip[2] + 0.15;
      c.root.position.set(x, 0, z).applyMatrix4(rm);
      c.root.quaternion.setFromAxisAngle(BY.set(0, 1, 0), yaw + side * Math.PI / 2);
      c.body.position.set(0, 0, 0);
      c.body.quaternion.identity();
      c.play(STAND_CLIP, 0);
      c.update(1 / 60);
      const { walker, spare } = crowd.adopt(c, seed, null, elder);
      if (spare) this.spares.push(spare);
      // (off, away from the car: a few doors down)
      const far = 9 + ((seed >>> 3) % 7);
      V.set(side * (half + far), 0, z + (((seed >>> 6) % 9) - 4)).applyMatrix4(rm);
      crowd.scare?.(walker as never, V.x, V.z, e[12]!, e[14]!);
    });
    this.riders.leave(party);
  }

  /** A wreck's driver gets out by the door, of their own accord. */
  private getOut(cab: Cab): void {
    const d = cab.driver!;
    cab.driver = null;
    const e = new Eviction(d, cab.rig, cab.parts, this);
    e.state = "out";
    e.calm = true;
    e.script = boardingScript(cab.parts.cabin, "out", d.person);
    this.evictions.push(e);
  }

  /** A driver being got out of a car the player's taking: seated till pulled, then pulled out, then handed to the crowd. */
  private evict(e: Eviction, dt: number): void {
    const d = e.d, rig = e.rig;
    // (the car gone from the world, whatever happened: they're out)
    if (!rig.root.parent) { this.letOut(e, true); return; }
    d.c.root.visible = true;
    // sat as they sit (the car's stopped under them), and round to the door: somebody's at it
    const mind = d.mind;
    mind.update(dt, STOPPED);
    if (!e.calm && dt > 0) {
      const w = 6, h = Math.min(dt, 0.1), k = 1 / (1 + 2 * w * h + w * w * h * h);
      e.lookV = (e.lookV + w * w * (AT_THE_DOOR - e.look) * h) * k;
      e.look += e.lookV * h;
    }
    if (e.state === "seated") {
      d.hands.update(d.hands.wheel, dt);
      const drive: Driving = { wheel: d.hands.wheel, hands: d.hands, throttle: 0, brake: 0.5, look: e.look };
      d.seated ??= seatedScript(e.parts.cabin, d.person);
      const now = d.seated.sample(1, this.sample);
      // (and back from it, as far as the seat lets them)
      now.tilt.set(mind.leanX - 0.045 * e.look, mind.leanY);
      now.twist = mind.twist + 0.1 * e.look;
      d.body.pose(dt, rig, e.parts, now, drive);
      return;
    }
    if (e.state !== "out" || !e.script) return;
    e.t += dt;
    const now = e.script.sample(e.t, this.sample);
    // (from however they sat: out of it over the first of the way, not all at once)
    const sat = 1 - THREE.MathUtils.smoothstep(e.t, 0, 0.4);
    if (sat > 0) { now.tilt.x += (mind.leanX - 0.045 * e.look) * sat; now.tilt.y += mind.leanY * sat; now.twist += (mind.twist + 0.1 * e.look) * sat; }
    // (getting out of their own accord, they open the door themselves)
    if (e.calm) rig.door?.open(now.door);
    d.hands.home(dt);
    d.body.hands = d.hands;
    d.body.glance = e.look;
    d.body.pose(dt, rig, e.parts, now, null);
    if (e.t >= e.script.total) this.letOut(e, false);
  }

  /** Out of the car and into the crowd: given a shove (from the door, out and away), or out at once beside it (`now`). */
  letOut(e: Eviction, now: boolean): void {
    if (e.state === "gone") return;
    e.state = "gone";
    this.evictions.splice(this.evictions.indexOf(e), 1);
    const d = e.d, c = d.c, rig = e.rig;
    rig.root.updateMatrixWorld(true);
    const rm = rig.root.matrixWorld, q = rig.root.getWorldQuaternion(new THREE.Quaternion());
    const out = e.script?.outside ?? pulledOutScript(e.parts.cabin, d.person).outside;
    if (now) {
      // (standing beside the door, facing away from it)
      const at = V.set(out.at[0], 0, out.at[2]).applyMatrix4(rm);
      c.root.position.copy(at);
      c.root.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)) + out.yaw);
      c.body.position.set(0, 0, 0);
      c.body.quaternion.identity();
      c.play(STAND_CLIP, 0);
      c.update(1 / 60);
    }
    const crowd = this.o.crowd;
    if (!crowd) { this.retire(d); return; }
    if (e.calm) {
      // (out of their wreck: standing by it, looking it over, a while)
      const { walker, spare } = crowd.adopt(c, d.seed, null, personaOf(d.seed).age >= OLD);
      if (spare) this.spares.push(spare);
      rig.door?.open(0);
      const p = c.root.position, mid = V.setFromMatrixPosition(rm);
      crowd.stay?.(walker as never, LOOK_OVER * (1 + this.random()), Math.atan2(mid.x - p.x, mid.z - p.z), [p.x, p.z], 1.2);
      return;
    }
    // the shove: out from the car's side (its +x, the door's side), a little forward, from the door
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(q).setY(0).normalize();
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q).setY(0).normalize();
    const dir = side.clone().addScaledVector(fwd, -0.15).normalize();
    const j = dir.multiplyScalar(c.mass * (now ? 0.8 : 2.4)).setY(c.mass * 0.15);
    const at = V.set(e.parts.cabin.side + 0.4, 1.1, e.parts.cabin.hip[2]).applyMatrix4(rm).clone();
    const { walker, spare } = crowd.adopt(c, d.seed, { j, at, stun: now ? 0.35 : 1.05 }, personaOf(d.seed).age >= OLD);
    if (spare) this.spares.push(spare);
    if (walker && typeof walker === "object") this.robbed.push({ w: walker as Afoot, c, rig, seed: d.seed, t: 0, did: 0, until: 0 });
  }

  /**
   * What a driver does who's been pulled out of their car, once they're on their feet again: round
   * to the car and whoever has it: the bold stand and stare after it a good while, most a moment
   * and then hurry off away from it, the timid are off at once. Who they are says (persona.ts).
   */
  private aftermath(dt: number): void {
    const crowd = this.o.crowd, list = this.robbed;
    for (let i = list.length - 1; i >= 0; i--) {
      const r = list[i]!, w = r.w;
      r.t += dt;
      if (!crowd || w.away || r.t > 40 || r.did === 2) { list.splice(i, 1); continue; }
      // (still going over, down, or getting up)
      if (r.t < 1.3 || !(w.mode === "walk" || w.mode === "stand") || w.active || (w.balance ?? 0) >= 0.05 || w.fleeing) continue;
      const p = (w.c ?? r.c).root.position, car = r.rig.root.position, dx = car.x - p.x, dz = car.z - p.z, far = Math.hypot(dx, dz) || 1;
      const bold = personaOf(r.seed).bold;
      if (r.did === 0) {
        r.did = 1;
        const stare = bold < 0.3 ? 0 : bold > 0.62 ? 4 + 5 * bold : 0.8 + 2.4 * bold;
        r.until = r.t + stare;
        if (stare > 0) { crowd.stay?.(w as never, stare + 1, Math.atan2(dx, dz), [p.x, p.z], 0.8); continue; }
      }
      if (r.t < r.until) { if (w.mode === "stand") w.face = Math.atan2(dx, dz); continue; }
      // (the bold have looked their fill, and go about their day; the rest, away from it: a street's length)
      r.did = 2;
      if (bold <= 0.62) { const go = 11 + ((r.seed >>> 4) % 8), by = (((r.seed >>> 8) % 9) - 4) * 0.9; crowd.scare?.(w as never, p.x - (dx / far) * go - (dz / far) * by, p.z - (dz / far) * go + (dx / far) * by, car.x, car.z); }
    }
  }

  // ---- rigs --------------------------------------------------------------------------------------

  /** A traffic vehicle drawn as a rig from now on (false if it can't be). */
  private promote(s: Seen): boolean {
    const key = `${s.kind.name}/${s.variant}`;
    let r = this.rigPool.get(key)?.pop();
    if (r) this.pooledRigs--;
    if (!r) {
      let rig: VehicleRig;
      try { rig = buildRig(s.kind, s.variant); } catch { this.failed.set(key, this.clock + (nearIn(s.kind.name) ? 8 : AGAIN)); return false; }
      if (!rig.door) { rig.dispose(); this.failed.set(key, Infinity); return false; }
      rig.root.name = `traffic ${s.kind.name}`;
      r = { rig, parts: cabinOf(rig, s.kind.category) };
    }
    const rig = r.rig;
    rig.door?.open(0);
    rig.steering.set(0);
    rig.root.visible = true;
    rig.plate = trafficPlate(s.uid, s.kind.category);
    rig.wear = wearOf(s.uid);
    this.o.scene.add(rig.root);
    let lock = this.specs.get(key);
    if (lock === undefined) {
      try { lock = driveSpec(s.kind.name, s.variant).steer; } catch { lock = 0.6; }
      this.specs.set(key, lock);
    }
    const cab: Cab = {
      uid: s.uid, key, rig, lods: carLods(s.kind, s.variant), parts: r.parts, driver: null, party: null, hit: s.wrecked, unseen: 0, wheel: 0, lock, last: new THREE.Matrix4(), owed: 0, posed: false,
      frame: (this.frame + s.uid) % 3, speed: s.speed, pedal: 0,
    };
    this.cabs.set(s.uid, cab);
    cab.driver = this.takeDriver(cab, false);
    if (s.aboard > 1 && !s.wrecked) cab.party = this.riders.party(s.uid, s.kind.category, r.parts.cabin, s.aboard, driverOf(s.uid, this.o.winter?.() ?? false));
    this.place(cab, s, 0);
    // (its lamps as the traffic had them, at once)
    this.lamps(cab, s, 10);
    this.o.traffic.show(s.uid, false);
    return true;
  }

  /** Back to the traffic's drawing: the rig and its driver put by. */
  private demote(cab: Cab): void {
    this.cabs.delete(cab.uid);
    this.o.traffic.show(cab.uid, true);
    if (cab.driver) { this.retire(cab.driver); cab.driver = null; }
    if (cab.party) { this.riders.leave(cab.party); cab.party = null; }
    const rig = cab.rig;
    rig.lights.set({ head: 0, brake: 0, reverse: 0, drl: 0, beams: false }, 10);
    rig.root.removeFromParent();
    const list = this.rigPool.get(cab.key) ?? this.rigPool.set(cab.key, []).get(cab.key)!;
    list.push({ rig, parts: cab.parts });
    this.pooledRigs++;
    // (no more than a few put by: the oldest of the biggest pile goes)
    // (fewer on a phone: each may hold a model of its own in memory)
    while (this.pooledRigs > (this.o.phone ? 1 : 12)) {
      let most: { rig: VehicleRig; parts: CabinParts }[] | null = null;
      for (const l of this.rigPool.values()) if (!most || l.length > most.length) most = l;
      const old = most?.shift();
      if (!old) break;
      old.rig.dispose();
      this.pooledRigs--;
    }
  }

  /** The rig where its traffic vehicle is, as it is: wheels, lamps, steering wheel, and its driver at the wheel. */
  private place(cab: Cab, s: Seen, dt: number): void {
    const rig = cab.rig, root = rig.root;
    // (a wreck may be turned and tipped any way)
    if (s.wrecked) root.quaternion.set(s.q.x, s.q.y, s.q.z, s.q.w);
    else {
      const hx = Math.sin(s.yaw), hz = Math.cos(s.yaw), cp = 1 / Math.hypot(1, s.slope), sp = s.slope * cp;
      BX.set(hz, 0, -hx); BY.set(-hx * sp, cp, -hz * sp); BZ.set(hx * cp, sp, hz * cp);
      // (leaning on its springs)
      B0.copy(BY);
      BY.addScaledVector(BX, -s.roll).addScaledVector(BZ, -s.dip).normalize();
      BX.addScaledVector(B0, s.roll).normalize(); BZ.crossVectors(BX, BY);
      M.makeBasis(BX, BY, BZ);
      root.quaternion.setFromRotationMatrix(M);
    }
    root.position.set(s.x, s.y, s.z);
    rig.detail(this.eye);
    root.updateMatrixWorld(true);
    rig.wheels.forEach((w, j) => { w.rotation.x = s.spin; w.rotation.y = j < 2 ? s.steer : 0; });
    standRig(rig, spokeBlur(s.speed / Math.max(0.2, rig.tyres[0]?.hub.value.w ?? 0.35), this.frameMean), this.rims, undefined, s.wrecked ? 0 : s.roll, s.wrecked ? 0 : s.dip);
    // the steering wheel from the road wheels' turn, at the car's own ratio
    const want = wheelAngle(s.steer, cab.lock, rig.steering.lockAngle);
    cab.wheel += (want - cab.wheel) * (dt > 0 ? 1 - Math.exp(-dt * 8) : 1);
    rig.steering.set(cab.wheel);
    if (dt > 0) this.lamps(cab, s, dt);
    // the people in it: only when the car's in view (or near it)
    SPHERE.center.copy(root.position).setY(root.position.y + 1);
    SPHERE.radius = 3.5;
    const visible = this.frustum.intersectsSphere(SPHERE), far = root.position.distanceTo(this.eye), party = cab.party;
    if (party) {
      // (it's just been hit: they start, and look for what did it)
      if (s.wrecked && !cab.hit) this.riders.scare(party, this.eye);
      // (a wreck nobody's watching: they've got out of it, as its driver does)
      cab.unseen = s.wrecked && !visible ? cab.unseen + dt : 0;
      if (cab.unseen > UNSEEN) { this.outOf(party, rig, s.kind.width / 2); cab.party = null; }
      else if (this.riders.update(party, rig, dt, s.wrecked ? 0 : s.roll, s.wrecked ? 0 : s.dip, far, visible && !SIGHT.far(SPHERE), this.canMake)) this.canMake = false;
    }
    cab.hit = s.wrecked;
    const d = cab.driver;
    if (!d) return;
    // the driver: posed in full every frame close by, every other (a phone: every third) further off,
    // carried along with the car in between
    d.c.root.visible = visible;
    cab.owed += dt;
    if (!visible) { cab.posed = false; return; }
    // (their face, near enough to be seen through the glass)
    if (far < FACE_SEEN) { (d.faces = faceOn(d.faces, d.c.face, d.seed, () => personaOf(d.seed))).update(dt, FACE_NOW); } else d.faces?.rest();
    const accel = dt > 0 ? (s.speed - cab.speed) / dt : 0;
    cab.speed = s.speed;
    cab.pedal += ((s.braking ? -1 : THREE.MathUtils.clamp(accel / 2, 0, 1)) - cab.pedal) * (dt > 0 ? 1 - Math.exp(-dt * 6) : 1);
    const every = far < 18 ? 1 : this.o.phone ? 3 : 2;
    if (cab.posed && dt > 0 && (this.frame + cab.frame) % every !== 0) {
      // (carried along with the car since it was last drawn)
      MI.copy(cab.last).invert();
      M.multiplyMatrices(root.matrixWorld, MI);
      d.c.root.applyMatrix4(M);
      d.c.root.updateMatrixWorld(true);
      cab.last.copy(root.matrixWorld);
      return;
    }
    d.hands.bar = cab.parts.cabin.style === "straddle";
    d.hands.update(cab.wheel, Math.max(cab.owed, 1e-3), s.speed);
    // where they look and how they sit with the car: from what it's doing (its lean on its springs is its accelerations)
    const mind = d.mind, still = s.wrecked;
    mind.update(cab.owed, {
      steer: THREE.MathUtils.clamp(cab.wheel / Math.max(1, rig.steering.lockAngle), -1, 1), speed: s.speed, accel: still ? 0 : s.dip / 0.0062, side: still ? 0 : s.roll / 0.0085,
      indicator: s.ind > 1.5 ? 0 : Math.sign(s.ind), horn: s.hooted < 0.3, flash: s.flash > 0.4, talker: party ? party.talker : null,
    });
    const drive = this.driving;
    drive.wheel = cab.wheel; drive.hands = d.hands; drive.throttle = Math.max(0, cab.pedal); drive.brake = Math.max(0, -cab.pedal);
    drive.look = mind.look; drive.nod = mind.nod; drive.horn = mind.horn; drive.shift = mind.shift; drive.flash = mind.flash;
    d.seated ??= seatedScript(cab.parts.cabin, d.person);
    const now = d.seated.sample(1, this.sample);
    now.tilt.set(mind.leanX, mind.leanY);
    now.twist = mind.twist;
    d.body.pose(cab.owed, rig, cab.parts, now, drive);
    cab.owed = 0;
    cab.posed = true;
    cab.last.copy(root.matrixWorld);
  }

  private lamps(cab: Cab, s: Seen, dt: number): void {
    cab.rig.lights.set({ head: s.head, brake: s.braking ? 1 : 0, reverse: 0, indicator: s.ind > 1.5 ? 2 : s.ind > 0 ? 1 : s.ind < 0 ? -1 : 0, drl: 1, beams: false, flash: s.flash > 0.4 ? 1 : 0 }, dt);
  }

  // ---- drivers -------------------------------------------------------------------------------------

  /** A vehicle's driver, made (from a body handed back by the crowd, or a new one). */
  private makeDriver(uid: number): Driver {
    const { seed, params } = driverOf(uid, this.o.winter?.() ?? false), spare = this.spares.pop();
    const d = { c: spare ?? new Character(this.o.assets, params), seed, hands: new SteeringHands(), mind: new AtTheWheel(seed, personaOf(seed)), seated: null } as unknown as Driver;
    if (spare) d.c.apply(params);
    // (their clothes came late: a new body, measured again)
    d.c.whenKitCame = () => { d.c.apply(d.c.params); this.measure(d); };
    this.measure(d);
    d.c.root.visible = false;
    return d;
  }

  /** How big someone is, sitting and standing: measured at ease, as the body they have now. */
  private measure(d: Driver): void {
    const c = d.c, shown = c.root.visible, at = c.root.position.clone(), turn = c.root.quaternion.clone();
    c.root.position.set(0, -1000, 0);
    c.root.quaternion.identity();
    c.body.position.set(0, 0, 0);
    c.body.quaternion.identity();
    c.cullTo(null);
    c.play(STAND_CLIP, 0);
    c.update(1 / 60);
    d.body = new DriverBody(c);
    d.body.calibrate();
    d.person = personOf(c);
    c.root.position.copy(at);
    c.root.quaternion.copy(turn);
    c.root.visible = shown;
  }

  /** A driver for a cab (one put by, or a new one if `now` or none's waiting). */
  private takeDriver(cab: Cab, now: boolean): Driver | null {
    // (the car says who: themselves, if they're put by; or a body put by after another car, made them)
    const who = driverOf(cab.uid, this.o.winter?.() ?? false), idle = this.drivers;
    let i = idle.findIndex(o => o.seed === who.seed);
    if (i < 0) i = idle.findIndex(o => o.c.params.sex === who.params.sex);
    const d = idle.splice(i < 0 ? idle.length - 1 : i, 1)[0] ?? (now ? this.makeDriver(cab.uid) : null);
    if (!d) return null;
    // (somebody else: sat as they sit. The same driver, back from being a far car: as they were)
    if (d.seed !== who.seed) { d.c.apply(who.params); d.seed = who.seed; this.measure(d); d.mind.reset(d.seed, personaOf(d.seed)); }
    d.seated = seatedScript(cab.parts.cabin, d.person);
    d.hands.reset(cab.wheel);
    d.body.grabAt = null;
    if (d.c.root.parent !== this.o.scene) this.o.scene.add(d.c.root);
    d.c.root.visible = true;
    cab.posed = false;
    cab.owed = 1 / 60;
    return d;
  }

  /** A driver put by (out of the scene) for another car. */
  private retire(d: Driver): void {
    d.c.root.removeFromParent();
    d.faces?.rest();
    d.c.root.visible = false;
    d.seated = null;
    this.drivers.push(d);
  }

  dispose(): void {
    CarShadows.in(this.o.scene).sources.delete(this.cast);
    for (const cab of [...this.cabs.values()]) this.demote(cab);
    for (const l of this.rigPool.values()) for (const r of l) r.rig.dispose();
    this.rigPool.clear();
    for (const o of this.orphans) this.riders.leave(o.party);
    this.orphans.length = 0;
    this.riders.dispose();
    for (const d of this.drivers) d.c.dispose();
    for (const c of this.spares) c.dispose();
    this.drivers.length = 0;
    this.spares.length = 0;
    this.rims.dispose();
  }
}

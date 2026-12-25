import * as THREE from "three";
import type { CharacterAssets } from "../../engine/character/assets";
import { Character } from "../../engine/character/Character";
import type { BodyParams } from "../../engine/character/params";
import { personFor } from "../../engine/character/people/look";
import { OLD, personaLooking, personaOf } from "../../engine/character/persona";
import { BACK_AT, seatedScript, newSample, type BoardScript, type Cabin, type Person, type Seat } from "../../engine/animation/Boarding";
import { curlFingers, orientHand, reach } from "../../engine/animation/Seated";
import type { Category } from "../../world/traffic/catalog";
import { lookKey, partyOf, unalike, type PartyKind } from "../../world/traffic/occupants";
import { sendFirst } from "../../world/traffic/upload";
import type { VehicleRig } from "../../world/traffic/vehicleRig";
import { DriverBody, personOf, STAND_CLIP, type CabinParts, type Driving } from "./DriverBody";

/**
 * The people riding in the traffic's cars (world/traffic/occupants.ts says how many and who, from
 * the car's own number): each a person from the people generator, nobody twice in one car, sitting
 * in a seat the model really has (world/traffic/cabinSeats.ts), hands in the lap. They look ahead,
 * out of their window, at whoever they're talking to (who looks back; the driver, a glance), or
 * down at a phone held up in the hand; and when the car's hit, or its driver's hauled out, they
 * shrink from it (in a flinch, not a jump) and stare at whoever did it, their hands half up to
 * whoever's taking the car; and after it they stay uneasy: looking about, back at the driver's seat,
 * out of the window, no phone and no chat. A car has only its driver's door, so they can't be seen
 * getting out of it: while it's watched they stay in their seats, and once it isn't they're out
 * (`handOver`: stood by their own side of it, for the crowd to take, who run off).
 *
 * They cost what a driver does, so there are only so many (`RIDERS`), in the cars nearest the
 * camera; further off a car has its driver alone, and further still (the traffic's own shapes, dark
 * glass) nobody. Each is one body drawn once, never at the finest level of detail (they're behind
 * glass), throws no shadow of its own (the car's covers it), and is posed in full only while there's
 * something to pose: the head turning, the phone coming up, the car leaning; sitting still they're
 * carried along with the car, and posed a few times a second for their breathing. Bodies are kept for
 * use again.
 */

/** how many riders at most (the drivers aren't counted), and how near the camera a car's are seated and let go, m: a desktop's, a phone's */
export const RIDERS = {
  desktop: { max: 14, near: 34, out: 40 },
  phone: { max: 4, near: 20, out: 25 },
};

/** a body put by, or in a seat */
interface Body { c: Character; body: DriverBody; person: Person; seed: number }

type Act = "ahead" | "window" | "talk" | "phone";

/** One of a car's riders: who, in which seat, and what they're doing just now. */
export class Rider {
  body: Body | null = null;
  seated: BoardScript | null = null;
  /** too tall for the seat's roof: never seated */
  unfit = false;
  act: Act = "ahead";
  /** seconds of it left; who they're turned to talking (−1 the driver, else which rider); and nodding along */
  left = 0;
  to = -1;
  /** the head: its turn (+ left) and how far down, where they're going, and how fast; the shoulders' turn; the phone up, 0 … 1 */
  yaw = 0; yawV = 0; yawTo = 0;
  /** where the head's being led just now, on its way to `yawTo` at a head's pace */
  yawAim = 0;
  pitch = 0; pitchV = 0; pitchTo = 0;
  phone = 0;
  /** how far they've shrunk from what frightened them, 0 … 1, and how fast that's changing; which way (−1 … 1: + to the car's left); the hands half up, 0 … 1 */
  fear = 0; fearV = 0;
  away = 0;
  hands = 0;
  owed = 0;
  /** how they leant when last posed in full; and how far forward of the clip's own slouch they sit, to be against this seat's back and not in it, radians */
  leanX = 0; leanY = 0;
  sit = 0;
  settled = false;
  dice: number;
  readonly chatty: number;
  readonly phoney: number;
  readonly gazer: number;
  constructor(readonly seat: Seat, readonly seed: number, readonly params: BodyParams, readonly parts: CabinParts, manner: number, readonly elder: boolean) {
    const p = personaLooking(seed, elder);
    this.dice = seed | 1;
    this.chatty = 0.25 + 1.1 * p.sociable;
    // (the young, and those who'd sooner not talk; hardly ever the old)
    this.phoney = elder ? 0.08 : (0.25 + 0.7 * (1 - p.sociable) + 0.5 * (1 - p.age)) * (0.5 + manner);
    this.gazer = 0.5 + 0.6 * (1 - p.energy) + (p.kind === "shy" || p.kind === "tired" ? 0.5 : 0);
    this.left = 0.5 + this.luck() * 4;
  }
  luck(): number {
    let t = (this.dice = (this.dice + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}

/** The riders of one car. */
export interface Party {
  uid: number;
  kind: PartyKind;
  riders: Rider[];
  /** where the driver sits (the car's frame) */
  driver: readonly [number, number, number];
  /** frightened, 1 … 0 as it wears off; and where what frightened them is (the world) */
  alarm: number;
  from: THREE.Vector3;
  /** something's happened to this car (hit, or taken): nobody in it is at ease again; and it was taken, by somebody they put their hands up to */
  shaken: boolean;
  held: boolean;
  /** where whoever's talking to the driver sits, as the driver sees them (radians, + left), or null */
  talker: number | null;
  /** the car's place when they were last carried or posed, and whether they were drawn then */
  last: THREE.Matrix4;
  shown: boolean;
  frame: number;
}

export interface RidersOptions {
  scene: THREE.Scene;
  assets: CharacterAssets;
  phone?: boolean;
  winter?: () => boolean;
}

const V = new THREE.Vector3(), W = new THREE.Vector3(), F = new THREE.Vector3(), L = new THREE.Vector3(), U = new THREE.Vector3();
const FING = new THREE.Vector3(), PALM = new THREE.Vector3(), POLE = new THREE.Vector3(), X = new THREE.Vector3();
const M = new THREE.Matrix4(), MI = new THREE.Matrix4(), MB = new THREE.Matrix4(), MS = new THREE.Matrix4(), Q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1);

/** the seat as a cabin of its own for the seated pose: its hip point, its floor, its roof; no door, no wheel */
function seatParts(cabin: Cabin, seat: Seat): CabinParts {
  const { over: _o, door: _d, seats: _s, handle: _h, ...rest } = cabin;
  return { cabin: { ...rest, hip: seat.hip, feet: seat.feet, roof: seat.roof, top: Infinity }, handleOut: null, gripIn: null };
}

/** how far over the hips the top of a seated head comes, for somebody this tall (cm), m */
const sittingHeight = (height: number): number => 0.0044 * height + 0.025;

export class Riders {
  private readonly idle: Body[] = [];
  private readonly limits: { max: number; near: number; out: number };
  private readonly sample = newSample();
  private readonly ride: Driving = { wheel: 0, throttle: 0, brake: 0, look: 0, nod: 0, free: true };
  private readonly phones: THREE.InstancedMesh;
  private nPhones = 0;
  /** how many are in seats now */
  seatedNow = 0;
  private frame = 0;

  constructor(private readonly o: RidersOptions) {
    this.limits = { ...(o.phone ? RIDERS.phone : RIDERS.desktop) };
    // (a phone: a dark slab 7.5 by 15.5 cm, its face the grey-blue of a lit screen)
    const g = new THREE.BoxGeometry(0.075, 0.155, 0.009).toNonIndexed(), n = g.attributes.position!.count, col = new Float32Array(n * 3);
    const body = new THREE.Color("#15161a"), screen = new THREE.Color("#7f93b8"), nor = g.attributes.normal!;
    for (let i = 0; i < n; i++) (nor.getZ(i) > 0.5 ? screen : body).toArray(col, i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.phones = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0, vertexColors: true }), this.limits.max);
    this.phones.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.phones.frustumCulled = false;
    this.phones.count = 0;
    this.phones.visible = false;
    this.phones.name = "riders' phones";
    o.scene.add(this.phones);
  }

  /** how far off a car's riders are let go, m */
  get out(): number { return this.limits.out; }

  /** how many bodies are put by */
  get pooled(): number { return this.idle.length; }

  /**
   * Who rides in vehicle `uid` (nobody's made yet): `aboard` with the driver counted, in the seats
   * its cabin has, nobody looking like the driver or like each other.
   */
  party(uid: number, category: Category, cabin: Cabin, aboard: number, driver: { seed: number; params: BodyParams }): Party {
    const seats = cabin.seats ?? [], winter = this.o.winter?.() ?? false;
    const p = partyOf(uid, category, seats, aboard, driver.params.sex);
    const where = p.riders.map(r => ({ place: r.place, sex: r.sex, elder: r.elder, winter }));
    const made = new Map<number, BodyParams>();
    const who = (seed: number, i: number): BodyParams => {
      if (i === 0) return driver.params;
      let b = made.get(seed);
      // (nothing said of their years: as old as whoever has that seed is)
      if (!b) made.set(seed, b = personFor(seed, { ...where[i - 1], elder: where[i - 1]!.elder ?? personaOf(seed).age >= OLD }));
      return b;
    };
    const seeds = unalike([driver.seed, ...p.riders.map(r => r.seed)], (s, i) => lookKey(who(s, i)));
    const riders = p.riders.map((r, i) => {
      const seat = seats[r.seat]!, params = who(seeds[i + 1]!, i + 1);
      const rider = new Rider(seat, seeds[i + 1]!, params, seatParts(cabin, seat), r.manner, r.elder ?? personaOf(seeds[i + 1]!).age >= OLD);
      // (a head that wouldn't go under that roof however they sat)
      rider.unfit = sittingHeight(params.height) - (seat.roof - seat.hip[1]) > 0.19;
      return rider;
    });
    return { uid, kind: p.kind, riders, driver: cabin.hip, alarm: 0, from: new THREE.Vector3(), shaken: false, held: false, talker: null, last: new THREE.Matrix4(), shown: false, frame: uid % 3 };
  }

  /** Once a frame, before any car's riders are placed. */
  begin(): void {
    this.frame++;
    this.nPhones = 0;
  }

  /** And after the last. */
  end(): void {
    const m = this.phones;
    m.count = this.nPhones;
    m.visible = this.nPhones > 0;
    if (this.nPhones) sendFirst(m.instanceMatrix, this.nPhones);
  }

  /** Something's frightened them (their car hit; or `taken`, their driver hauled out): it's at `from` (the world). */
  scare(party: Party, from: THREE.Vector3, taken = false): void {
    party.alarm = 1;
    party.shaken = true;
    if (taken) party.held = true;
    party.from.copy(from);
    // (each stares at it for a couple of seconds or more before they dare look anywhere else)
    for (const r of party.riders) { r.act = "ahead"; r.left = 2 + r.luck() * 2.5; }
  }

  /**
   * Whoever's sat in the car, out of it: each body taken from its seat, made fit to be seen in the
   * open again (its own shadow, its robe moving, as fine as anybody) and given to `each` with who
   * they are and the seat they were in. Only when nobody's looking: there's no door for them.
   */
  handOver(party: Party, each: (c: Character, seed: number, seat: Seat, elder: boolean) => void): void {
    for (const r of party.riders) {
      const b = r.body;
      if (!b) continue;
      r.body = null; r.seated = null;
      this.seatedNow--;
      b.c.finest = null;
      b.c.robeStill = false;
      b.c.whenKitCame = null;
      b.c.root.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) o.castShadow = true; });
      each(b.c, r.seed, r.seat, r.elder);
    }
    party.shown = false;
  }

  /**
   * A car's riders this frame: seated when it's near enough and there's a body to be had (one new
   * one a frame at the most, and only if `make`), posed in their seats as the car is now (`rig`,
   * already placed), let go when it's far. `roll` and `dip`: how the car leans on its springs
   * (Traffic.ts `Seen`); `far`: metres from the camera; `visible`: in view. True if a body was made.
   */
  update(party: Party, rig: VehicleRig, dt: number, roll: number, dip: number, far: number, visible: boolean, make: boolean): boolean {
    const lim = this.limits;
    let made = false;
    if (far > lim.out) { this.leave(party); return false; }
    const root = rig.root;
    party.alarm = Math.max(0, party.alarm - dt / 9);
    // (how they'd all moved with the car since the last frame)
    const carried = party.shown && dt > 0;
    if (carried) M.multiplyMatrices(root.matrixWorld, MI.copy(party.last).invert());
    party.last.copy(root.matrixWorld);
    party.shown = visible;
    const every = (far < 10 ? 1 : far < 22 ? 2 : 3) + (this.o.phone ? 1 : 0);
    party.talker = null;
    for (let i = 0; i < party.riders.length; i++) {
      const r = party.riders[i]!;
      if (r.unfit) continue;
      if (!r.body) {
        if (far > lim.near || this.seatedNow >= lim.max) continue;
        const b = this.take(r, make && !made);
        if (!b) continue;
        if (this.tookNew) made = true;
        r.body = b;
        r.seated = seatedScript(r.parts.cabin, b.person);
        r.owed = 1 / 60;
        r.settled = false;
        this.seatedNow++;
        b.c.root.visible = visible;
        if (!visible) continue;
        this.mind(party, i, 0);
        this.pose(party, r, rig, roll, dip);
        continue;
      }
      const c = r.body.c;
      c.root.visible = visible;
      r.owed += dt;
      this.mind(party, i, dt);
      if (!visible) continue;
      // (in full while something about them is changing, at the pace their distance is worth; else a few times a second)
      const moving = Math.abs(r.fearV) > 0.02 || (r.hands > 0.02 && r.hands < 0.98) || Math.abs(r.yawV) > 0.03 || Math.abs(r.yawTo - r.yaw) > 0.015 || Math.abs(r.pitchV) > 0.03 || Math.abs(r.pitchTo - r.pitch) > 0.015
        || (r.phone > 0.02 && r.phone < 0.98) || (r.act === "talk" && far < 12) || Math.abs(roll * 1.5 + r.leanX) + Math.abs(dip * 1.9 + r.leanY) > 0.004;
      const due = moving ? (this.frame + party.frame + i) % every === 0 : r.owed > (far < 12 ? 0.25 : 0.5);
      if (carried && !due) {
        c.root.applyMatrix4(M);
        c.root.updateMatrixWorld(true);
        if (r.phone > 0.5) this.phoneIn(r, root);
        continue;
      }
      this.pose(party, r, rig, roll, dip);
    }
    return made;
  }

  /** What each is doing, `dt` on: the same whether they're drawn or not. */
  private mind(party: Party, i: number, dt: number): void {
    const r = party.riders[i]!, seat = r.seat, hip = seat.hip;
    r.left -= dt;
    const scared = party.alarm > 0.25;
    // (where what frightened them is, from their seat: into the car's own frame, whose left and forward are the first and third columns)
    const m = party.last.elements, dx = party.from.x - m[12]!, dz = party.from.z - m[14]!;
    const there = THREE.MathUtils.clamp(Math.atan2(dx * m[0]! + dz * m[2]! - hip[0], dx * m[8]! + dz * m[10]! - hip[2]), -1.25, 1.25);
    if (scared || party.shaken) {
      // (staring at it; then, not daring to for long, a look away, ahead or out of their window, and back: never a
      // head held round at it for minutes. Still frightened it's mostly the stare; after, mostly not)
      if (r.act !== "ahead" && r.act !== "window") { r.act = "ahead"; r.left = Math.min(r.left, 1); }
      if (r.left <= 0) {
        const stare = r.act === "window" || (scared ? false : r.luck() < 0.3);
        r.act = stare ? "ahead" : "window";
        r.left = stare ? (scared ? 1.6 + r.luck() * 2.6 : 1 + r.luck() * 2) : scared ? 0.5 + r.luck() * 0.9 : 1.5 + r.luck() * 4.5;
        if (!stare) {
          const side = seat.side !== 0 ? seat.side : r.luck() < 0.5 ? 1 : -1;
          r.yawTo = r.luck() < 0.5 ? (r.luck() - 0.5) * 0.3 : side * (0.6 + r.luck() * 0.5) * (seat.side !== 0 ? 1 : 0.6);
          r.pitchTo = scared ? 0.12 : 0.04;
        }
      }
      if (r.act === "ahead") { r.yawTo = there; r.pitchTo = -0.05; }
    } else if (r.left <= 0) {
      const others = party.riders.length - 1;
      // (what next: by who they are; nobody talks to nobody, and a phone's put away to talk)
      const wAhead = 1, wWindow = r.gazer, wTalk = r.chatty * (others > 0 || seat.row === 0 ? 1.5 : 0.5), wPhone = r.phoney;
      let at = r.luck() * (wAhead + wWindow + wTalk + wPhone);
      if ((at -= wAhead) < 0) { r.act = "ahead"; r.left = 2 + r.luck() * 6; r.yawTo = (r.luck() - 0.5) * 0.24; r.pitchTo = 0; }
      else if ((at -= wWindow) < 0) {
        r.act = "window"; r.left = 3 + r.luck() * 8;
        // (their own side's; from the middle, either)
        const side = seat.side !== 0 ? seat.side : r.luck() < 0.5 ? 1 : -1;
        r.yawTo = side * (0.8 + r.luck() * 0.4) * (seat.side !== 0 ? 1 : 0.6); r.pitchTo = 0.03;
      } else if ((at -= wTalk) < 0) {
        r.act = "talk"; r.left = 2.5 + r.luck() * 6;
        // (to the driver, or to one of the others: the nearer the likelier)
        r.to = others > 0 && r.luck() < 0.65 ? (i + 1 + Math.floor(r.luck() * others)) % party.riders.length : -1;
        const o = r.to >= 0 ? party.riders[r.to]! : null;
        if (o && (o.unfit || !o.body)) r.to = -1;
        this.face(party, r);
        // (who's spoken to looks round, unless they're deep in their phone)
        if (o && r.to >= 0 && o.act !== "talk" && (o.act !== "phone" || o.luck() < 0.4)) { o.act = "talk"; o.to = i; o.left = r.left * (0.6 + o.luck() * 0.4); this.face(party, o); }
      } else { r.act = "phone"; r.left = 6 + r.luck() * 20; r.yawTo = (r.luck() - 0.5) * 0.12; r.pitchTo = 0.5; }
    }
    if (r.act === "talk" && r.to < 0 && party.alarm <= 0.25) {
      // (the driver's half of it: a glance their way now and then)
      party.talker = Math.atan2(hip[0] - party.driver[0], hip[2] - party.driver[2]);
    }
    // the head goes round as a head does: no jump in it or in its speed
    // (how far they shrink from it: all the way while it's fresh, a little for as long as they're uneasy)
    const fearTo = scared ? Math.min(1, (party.alarm - 0.25) * 3) : party.shaken ? 0.2 : 0;
    if (dt > 0) {
      const w = scared ? 10 : 7, k = 1 / (1 + 2 * w * dt + w * w * dt * dt);
      // (a flinch: quick, but a movement, begun and ended at rest)
      const wf = 11, kf = 1 / (1 + 2 * wf * dt + wf * wf * dt * dt);
      r.fearV = (r.fearV + wf * wf * (fearTo - r.fear) * dt) * kf; r.fear += r.fearV * dt;
      // (away from the side it's on, and the hands half up to whoever's taken the car while it's fresh)
      if (scared || party.shaken) r.away += ((there > 0.08 ? -1 : there < -0.08 ? 1 : r.away) - r.away) * (1 - Math.exp(-dt * 5));
      r.hands += ((party.held && party.alarm > 0.62 ? 1 : 0) - r.hands) * (1 - Math.exp(-dt * (party.alarm > 0.62 ? 7 : 3)));
      // (led round at no more than a head turns: a look, 2.4 rad/s; a start, twice that)
      const lead = (scared ? 4.8 : 2.4) * dt, gap = r.yawTo - r.yawAim;
      r.yawAim += gap > lead ? lead : gap < -lead ? -lead : gap;
      r.yawV = (r.yawV + w * w * (r.yawAim - r.yaw) * dt) * k; r.yaw += r.yawV * dt;
      r.pitchV = (r.pitchV + w * w * (r.pitchTo - r.pitch) * dt) * k; r.pitch += r.pitchV * dt;
      r.phone += ((r.act === "phone" && party.alarm <= 0.25 ? 1 : 0) - r.phone) * (1 - Math.exp(-dt * 3));
    } else { r.yaw = r.yawAim = r.yawTo; r.pitch = r.pitchTo; r.phone = r.act === "phone" ? 1 : 0; r.fear = fearTo; r.fearV = 0; }
  }

  /** turned to whoever they're talking to */
  private face(party: Party, r: Rider): void {
    const hip = r.seat.hip, o = r.to >= 0 ? party.riders[r.to]!.seat.hip : party.driver, ox = o[0], oz = o[2];
    r.yawTo = THREE.MathUtils.clamp(Math.atan2(ox - hip[0], oz - hip[2] + 0.25), -1.2, 1.2) * 0.85;
    r.pitchTo = 0;
  }

  private pose(party: Party, r: Rider, rig: VehicleRig, roll: number, dip: number): void {
    if (!r.settled) this.settle(party, r, rig);
    const b = r.body!, s = r.seated!.sample(1, this.sample), seat = r.seat, f = seat.feet, ankle = b.person.ankle;
    // both feet on the floor in front of the seat, a little apart
    s.foot[0].set(f[0] + 0.1, f[1] + ankle + 0.02, f[2] - 0.03);
    s.foot[1].set(f[0] - 0.1, f[1] + ankle + 0.02, f[2]);
    // with the car as its driver is; shrinking from what frightened them, away from it and down
    const fear = r.fear;
    r.leanX = -roll * 1.5; r.leanY = -dip * 1.9;
    s.tilt.set(r.leanX + r.away * 0.1 * fear, r.sit + r.leanY + 0.1 * fear + 0.05 * r.phone);
    s.twist = r.yaw * 0.22;
    const ride = this.ride;
    ride.look = r.yaw;
    ride.nod = r.pitch + (r.act === "talk" ? 0.05 * Math.sin(r.left * 4.2) : 0);
    b.body.pose(r.owed, rig, r.parts, s, ride);
    r.owed = 0;
    if (r.phone > 0.02) this.phoneUp(r, rig.root);
    if (r.hands > 0.02) this.handsUp(r, rig.root);
  }

  /** both hands half up in front of the shoulders, open, palms to whoever it is: by as much as they're up */
  private handsUp(r: Rider, root: THREE.Object3D): void {
    const c = r.body!.c, k = r.hands * r.hands * (3 - 2 * r.hands), s = c.scale, e = root.matrixWorld.elements;
    L.set(e[0]!, e[1]!, e[2]!).normalize(); U.set(e[4]!, e[5]!, e[6]!).normalize(); F.set(e[8]!, e[9]!, e[10]!).normalize();
    for (const side of ["l", "r"] as const) {
      const up = c.bone(`upperarm_${side}`), low = c.bone(`lowerarm_${side}`), hand = c.bone(`hand_${side}`), out = side === "l" ? 1 : -1;
      if (!up || !low || !hand) continue;
      // (a forearm's length in front of the shoulder and a little over it: inside the seat in front and the window)
      up.getWorldPosition(V).addScaledVector(F, 0.24 * s).addScaledVector(U, 0.07 * s).addScaledVector(L, 0.02 * out * s);
      hand.getWorldPosition(W).lerp(V, k);
      POLE.copy(U).negate().addScaledVector(L, 0.6 * out).addScaledVector(F, -0.2);
      reach(up, low, hand, W, POLE);
      FING.copy(U).addScaledVector(F, 0.25).addScaledVector(L, 0.1 * out);
      PALM.copy(F).addScaledVector(U, -0.15);
      orientHand(hand, side, FING, PALM, k);
      curlFingers(n => c.bone(n), side, 0.12 * k);
    }
  }

  /**
   * How upright this body sits in this seat: sat as the clip has it, then leant forward a little,
   * to see how far each moves the shoulders and the head; and from those, forward by what puts both
   * clear of the seat's back and its headrest (their front, as measured on the car, and the body's
   * own depth). The small of the back goes where the hips put it: that's the seat's measure.
   */
  private settle(party: Party, r: Rider, rig: VehicleRig): void {
    const back = r.seat.back, c = r.body!.c, chest = c.bone("neck_01"), head = c.bone("Head");
    r.sit = 0;
    r.settled = true;
    if (!back || !chest || !head) return;
    const hipY = r.seat.hip[1], slope = (back[1] - back[0]) / (BACK_AT[1] - BACK_AT[0]), TRY = 0.2;
    // (how far short of clear a bone is: the seat's front at its height, and this much of the body behind the bone)
    const short = (bone: THREE.Object3D, depth: number): number => {
      bone.getWorldPosition(V).applyMatrix4(MS);
      const up = Math.max(BACK_AT[0] - 0.1, Math.min(BACK_AT[1] + 0.06, V.y - hipY));
      return back[0] + slope * (up - BACK_AT[0]) + depth * c.scale - V.z;
    };
    const was = r.owed;
    this.pose(party, r, rig, 0, 0);
    MS.copy(rig.root.matrixWorld).invert();
    const c0 = short(chest, 0.09), h0 = short(head, 0.1);
    r.sit = TRY; r.owed = 0;
    this.pose(party, r, rig, 0, 0);
    const c1 = short(chest, 0.09), h1 = short(head, 0.1);
    // (each moved forward by so much for that lean: what the worse off of the two needs)
    const need = (a: number, b: number): number => (a <= 0 ? 0 : a - b > 0.005 ? TRY * a / (a - b) : 0.5);
    r.sit = Math.min(0.5, Math.max(need(c0, c1), need(h0, h1)));
    r.owed = was;
  }

  /** the left hand up with the phone in it, by as much as it's out */
  private phoneUp(r: Rider, root: THREE.Object3D): void {
    const c = r.body!.c, k = r.phone, s = c.scale;
    const ul = c.bone("upperarm_l"), ll = c.bone("lowerarm_l"), hl = c.bone("hand_l"), chest = c.bone("spine_03");
    if (!ul || !ll || !hl || !chest) return;
    const e = root.matrixWorld.elements;
    L.set(e[0]!, e[1]!, e[2]!).normalize(); U.set(e[4]!, e[5]!, e[6]!).normalize(); F.set(e[8]!, e[9]!, e[10]!).normalize();
    // (in front of the chest, low: over the lap)
    chest.getWorldPosition(V).addScaledVector(F, 0.3 * s).addScaledVector(L, 0.05 * s).addScaledVector(U, -0.17 * s);
    hl.getWorldPosition(W).lerp(V, k);
    POLE.copy(U).negate().addScaledVector(L, 0.5).addScaledVector(F, -0.2);
    reach(ul, ll, hl, W, POLE);
    FING.copy(F).multiplyScalar(0.3).addScaledVector(L, -0.3).addScaledVector(U, 0.9);
    PALM.copy(F).multiplyScalar(-0.85).addScaledVector(U, 0.5);
    orientHand(hl, "l", FING, PALM, k);
    curlFingers(n => c.bone(n), "l", 0.25 * k);
    if (k > 0.5) this.phoneIn(r, root);
  }

  /** the phone drawn in their hand, where the hand is now */
  private phoneIn(r: Rider, root: THREE.Object3D): void {
    if (this.nPhones >= this.phones.instanceMatrix.count) return;
    const hl = r.body!.c.bone("hand_l");
    if (!hl) return;
    hl.updateWorldMatrix(true, false);
    const e = root.matrixWorld.elements;
    L.set(e[0]!, e[1]!, e[2]!).normalize(); U.set(e[4]!, e[5]!, e[6]!).normalize(); F.set(e[8]!, e[9]!, e[10]!).normalize();
    // (along the fingers, its back in the palm, its face to theirs)
    FING.copy(F).multiplyScalar(0.3).addScaledVector(L, -0.3).addScaledVector(U, 0.9).normalize();
    PALM.copy(F).multiplyScalar(-0.85).addScaledVector(U, 0.5);
    PALM.addScaledVector(FING, -PALM.dot(FING)).normalize();
    X.crossVectors(FING, PALM);
    Q.setFromRotationMatrix(MB.makeBasis(X, FING, PALM));
    V.setFromMatrixPosition(hl.matrixWorld).addScaledVector(FING, 0.085).addScaledVector(PALM, 0.022);
    this.phones.setMatrixAt(this.nPhones++, MI.compose(V, Q, ONE));
  }

  /** (the body `take` gave last was made, or made over, for them: the costly kind, one a frame) */
  private tookNew = false;

  /**
   * A body for a rider: their own if it's put by, else another's made into them, else (if `make`) a
   * new one. (Asked every frame for everyone in reach with no body yet: nothing's made in asking.)
   */
  private take(r: Rider, make: boolean): Body | null {
    const idle = this.idle;
    this.tookNew = false;
    let i = -1;
    for (let k = 0; k < idle.length; k++) if (idle[k]!.seed === r.seed) { i = k; break; }
    if (i >= 0) { const body = idle.splice(i, 1)[0]!; this.show(body); return body; }
    if (!make) return null;
    for (let k = 0; k < idle.length; k++) if (idle[k]!.c.params.sex === r.params.sex) { i = k; break; }
    if (i < 0 && idle.length > 4) i = 0;
    let body: Body;
    if (i >= 0) {
      body = idle.splice(i, 1)[0]!;
      body.c.apply(r.params);
      body.seed = r.seed;
    } else {
      const c = new Character(this.o.assets, r.params);
      // (behind glass: never the finest of them, the robe as it's sewn)
      c.finest = Math.max(1, this.o.assets.people?.finest ?? 0);
      c.robeStill = true;
      body = { c, seed: r.seed } as Body;
      c.whenKitCame = () => { c.apply(c.params); this.measure(body); };
    }
    this.measure(body);
    this.show(body);
    this.tookNew = true;
    return body;
  }

  private show(b: Body): void {
    if (b.c.root.parent !== this.o.scene) this.o.scene.add(b.c.root);
    b.c.root.visible = true;
  }

  /** How big they are, sitting and standing (as TrafficCabs measures its drivers); and no shadow of their own. */
  private measure(b: Body): void {
    const c = b.c;
    c.root.position.set(0, -1000, 0);
    c.root.quaternion.identity();
    c.body.position.set(0, 0, 0);
    c.body.quaternion.identity();
    c.cullTo(null);
    c.play(STAND_CLIP, 0);
    c.update(1 / 60);
    b.body = new DriverBody(c);
    b.body.calibrate();
    b.person = personOf(c);
    c.root.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
  }

  /** A car's riders put by (it's gone far off, or gone). */
  leave(party: Party): void {
    for (const r of party.riders) {
      if (!r.body) continue;
      const b = r.body;
      r.body = null; r.seated = null;
      b.c.root.removeFromParent();
      b.c.root.visible = false;
      this.seatedNow--;
      this.idle.push(b);
    }
    party.shown = false;
    // (no more put by than could ever be wanted again at once)
    while (this.idle.length > this.limits.max) this.idle.shift()!.c.dispose();
  }

  dispose(): void {
    for (const b of this.idle) b.c.dispose();
    this.idle.length = 0;
    this.phones.removeFromParent();
    this.phones.geometry.dispose();
    (this.phones.material as THREE.Material).dispose();
  }
}

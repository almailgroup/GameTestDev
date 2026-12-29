import * as THREE from "three";
import { ceilingAt, type BoardSample, type Cabin, type Person, type V3, ease } from "../../engine/animation/Boarding";
import { ClipLayer, ClipPose } from "../../engine/animation/ClipLayer";
import { handsOf } from "../../engine/animation/Hands";
import { follow, type Held, holdOf, KNOB, shareTwist, WheelHand } from "../../engine/animation/HandHold";
import { ANGLES, type HandAngles, type HandShape, shapesOf } from "../../engine/animation/HandShape";
import { rimFrame } from "../../engine/animation/Grasp";
import { rimOfWheel } from "../../world/traffic/rimShape";
import { type HandHold, reach, setWorldQuaternion, SteeringHands, swing, turnWorld } from "../../engine/animation/Seated";
import type { Character } from "../../engine/character/Character";
import { backEdge, meshesOf, surfacesAt } from "../../world/traffic/doorShape";
import { seatsOf } from "../../world/traffic/cabinSeats";
import type { VehicleRig } from "../../world/traffic/vehicleRig";

/**
 * The driver's body, posed in and around a vehicle: from a boarding timeline's moment (getting in or
 * out, engine/animation/Boarding.ts) or sitting at the wheel while driving.
 *
 * Built on real clips where the sample has them: the Unreal sample's standing idle underneath, and its
 * bench-sitting idle (M_interaction_bench_idle_loop) laid over it as the body sits down: the seated
 * back, shoulders and head, breathing and shifting as a seated person does. Over that, by IK: the hips
 * to the seat (the body reclined against its back, ducked under the door frame going in and out), each
 * foot to where the timeline has it (planted, stepping, over the sill, on the pedals), each hand to
 * what it holds (the door's handles, turning with the door; the steering wheel's rim, turning with
 * it; a quad's bars), its fingers closed round it, and the head looking where it would (at the
 * handle, along the road and into the corners). Nothing here fights it: the player's own foot IK,
 * ragdoll and layers aren't run while this has the body.
 */

export const SEAT_CLIP = "M_interaction_bench_idle_loop";
export const STAND_CLIP = "M_Neutral_Stand_Idle_Loop";

/** how fast a back that was bowed to reach something comes up again, radians a second */
const BOW_BACK = 1.5;
/** the last bit of a lean, for what's just out of reach: how far, radians, and how fast it comes, radians a second */
const STRETCH = 0.06, STRETCH_IN = 0.4;
/** and how fast it goes getting out of the seat (as fast as the rest of the back, it was gone in a frame: hauled out by the door with a hand off the wheel, the head 4 cm with it) */
const STRETCH_OUT = 0.5;
/** how quickly it gets up to that, getting out of the seat, radians a second a second (at once, the head was off at 1.8 m/s from one frame to the next) */
const BOW_UP = 15;
/** how far a bowed back comes up in a moment: sat at the wheel, gently over the last of it (at one speed all the way, it stopped with a jerk); getting in or out, straight up (`up`, radians a second), to be on their feet with it */
const comesUp = (bend: number, dt: number, up: number | null): number => Math.min(bend, Math.max(0, (up ?? Math.min(BOW_BACK, 0.12 + 5 * bend)) * dt));
/** how far a seated driver leans back against the seat, radians */
const RECLINE = 0.3;
/** how far the toes come up resting on the floor or a pedal, radians */
const PEDAL_PITCH = 0.55;

/** the head as a ball: its middle this far up from the head's bone, and how big, m (for a body as made) */
const HEAD = { up: 0.07, r: 0.115 };
/** how the lean goes up the back (the hips, then the spine's three), and how much of the hips' part is left sitting */
const LEAN = [0.24, 0.24, 0.3, 0.22] as const, SEATED_HIPS = 0.4;
/** where the right hand takes the steering wheel's near side getting in: round from 9 o'clock toward the top, radians */
const NEAR_SIDE = -0.75;

/** a hand at 9 or 3, holding on */
const HOME: HandHold = { angle: 0, lift: 0, grip: 1, rest: 0 }, LAP: HandHold = { angle: 0, lift: 0, grip: 0.3, rest: 1 };
const LIE = new Float32Array(3);

const V = new THREE.Vector3(), W = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const QA = new THREE.Quaternion(), QB = new THREE.Quaternion(), QC = new THREE.Quaternion();
const M = new THREE.Matrix4();

/** What the driving adds to the seated pose: the wheel's turn and the hands on it, the pedals, where the head looks. */
export interface Driving {
  wheel: number;
  hands?: SteeringHands;
  /** 0 … 1 each, as pressed */
  throttle: number;
  brake: number;
  /** the head's turn into a corner, radians (+ left) */
  look: number;
  /** the head tipped down by this, radians (reading something in the lap) */
  nod?: number;
  /** the right hand off the rim: on the wheel's middle sounding the horn, on the gear lever or the handbrake between the seats; 0 … 1 each */
  horn?: number;
  shift?: number;
  /** the left hand's fingers out to the stalk, flashing the headlamps, 0 … 1 */
  flash?: number;
  /** somebody riding, not driving: nothing to hold, the hands in the lap, the back as the seat has it */
  free?: boolean;
}

/** the parts of the vehicle the body is posed against, in its own frame, from its rig */
export interface CabinParts {
  cabin: Cabin;
  /** the door's handle and inside grip in the door pivot's own frame (they turn with it); a car's whose door doesn't open, its handle in the car's */
  handleOut: THREE.Vector3 | null;
  gripIn: THREE.Vector3 | null;
}

/** the seated driver's leg from the hip's joint to the ankle, the knee bent as it is driving, m */
const SEATED_LEG = 0.79;
/** how quickly it turns there, s */
const EASE_IN = 0.1;
/** how far round from the forearm's own way a hand turns into a door's pull, rad */
const INTO = 0.27;
/** how far a hand reaches from the shoulder to what it holds, the elbow a little bent, m */
const REACH = 0.6;

/** what's been measured, by the body's shape (every rig of a model shares it) */
const measured = new WeakMap<THREE.BufferGeometry, CabinParts>();

/** The parts of a rig that getting in and sitting need (measured beforehand, or the first time a model's rig is built). */
export function cabinOf(rig: VehicleRig, kind: string): CabinParts {
  const known = rig.known?.cabin;
  if (known) return { cabin: known.cabin, handleOut: known.handleOut && new THREE.Vector3(...known.handleOut), gripIn: known.gripIn && new THREE.Vector3(...known.gripIn) };
  const root = rig.root;
  const skip = new Set<THREE.Object3D>([...rig.wheels, rig.steering.pivot, ...(rig.door ? [rig.door.pivot] : [])]);
  const solids: THREE.Object3D[] = [];
  root.traverse(o => {
    for (let p: THREE.Object3D | null = o; p && p !== root; p = p.parent) if (skip.has(p)) return;
    if ((o as THREE.Mesh).isMesh) solids.push(o);
  });
  const shape = (solids[0] as THREE.Mesh | undefined)?.geometry;
  const had = shape && measured.get(shape);
  if (had) return had;
  const saved = { p: root.position.clone(), q: root.quaternion.clone() };
  // (measured with the rig at the origin, its door shut)
  root.position.set(0, 0, 0);
  root.quaternion.identity();
  rig.door?.open(0);
  root.updateMatrixWorld(true);
  const parts = measure(rig, kind, solids);
  root.position.copy(saved.p);
  root.quaternion.copy(saved.q);
  root.updateMatrixWorld(true);
  if (shape) measured.set(shape, parts);
  return parts;
}

function measure(rig: VehicleRig, kind: string, solids: THREE.Object3D[]): CabinParts {
  const root = rig.root, door = rig.door, handle = rig.handle ?? null;
  const hip = rig.seat.hip.toArray() as V3, feet = rig.seat.feet.toArray() as V3;
  if (rig.saddle) {
    // (a quad: its mudguards to swing a leg over, a footboard to each side)
    return { cabin: { style: "straddle", side: hip[0] + 0.52, hip, feet, sill: hip[1] + 0.08, top: Infinity, roof: Infinity, rests: 0.31 }, handleOut: null, gripIn: null };
  }
  if (kind === "motorbike") {
    return { cabin: { style: "straddle", side: hip[0] + 0.34, hip, feet, sill: hip[1] + 0.05, top: Infinity, roof: Infinity, rests: 0.27 }, handleOut: null, gripIn: null };
  }
  const side = door ? door.handleOutside.x - 0.03 : handle ? handle.x - 0.03 : hip[0] + 0.5;
  // everything over and under the driver, in one go: the floor ahead of the seat; what's over it, out to the side
  const dx = 0.04, xs: number[] = [], ahead = [0.5, 0.6, 0.7];
  for (let x = hip[0]; x <= side + 1e-6; x += dx) xs.push(x);
  const at = surfacesAt(root, solids, "y", [...ahead.map(dz => [hip[0], hip[2] + dz] as const), ...[0, 0.12].flatMap(dz => xs.map(x => [x, hip[2] + dz] as const))]);
  // the floor under the driver's feet (the models' are lower than a sports car's: the knees bent, not straight out)
  const floors = ahead.map((_, i) => at[i]!.filter(y => y < hip[1] - 0.12).pop()).filter((y): y is number => y !== undefined && y < hip[1] - 0.2).sort((a, b) => a - b);
  if (floors.length) {
    feet[1] = THREE.MathUtils.clamp(floors[floors.length >> 1]!, hip[1] - 0.46, hip[1] - 0.24);
    const down = hip[1] - 0.03 - (feet[1] + 0.12);
    feet[2] = Math.min(feet[2], hip[2] + Math.sqrt(Math.max(0.3, SEATED_LEG ** 2 - down ** 2)));
  }
  // what's over the seat and out to the opening's edge: the roof (never lower than a head needs
  // there: a partition or a sun visor isn't), its rail
  const above = (i: number, least: number) => at[ahead.length + i]!.find(y => y > hip[1] + least) ?? Infinity;
  const over = xs.map((x, i) => { const least = x < hip[0] + 0.25 ? 0.76 : 0.5; return Math.min(above(i, least), above(i + xs.length, least)); });
  while (over.length && !Number.isFinite(over[over.length - 1]!)) over.pop();
  for (let i = over.length - 2; i >= 0; i--) if (!Number.isFinite(over[i]!)) over[i] = over[i + 1]!;
  // (its steps eased off to a slope either side: a head goes under an edge by degrees, not all at once)
  for (let i = 1; i < over.length; i++) over[i] = Math.min(over[i]!, over[i - 1]! + dx * 0.6);
  for (let i = over.length - 2; i >= 0; i--) over[i] = Math.min(over[i]!, over[i + 1]! + dx * 0.6);
  const box = door ? new THREE.Box3().setFromObject(door.pivot) : null;
  const shared = {
    side, hip, feet, roof: above(0, 0.76), over: over.length ? { x0: hip[0], dx, y: over } : undefined, seats: seatsOf(root, solids, hip, feet, above(0, 0.76)),
    sill: Math.max(box ? box.min.y + 0.02 : 0, feet[1] + 0.05),
  };
  if (!door) {
    // (a car whose door doesn't open: a hand to its handle, and in)
    if (handle) return { cabin: { style: "step", ...shared, top: Infinity, handle: handle.toArray() as V3 }, handleOut: handle.clone(), gripIn: null };
    return { cabin: { style: "climb", ...shared, sill: Math.min(hip[1] + 0.05, Math.max(feet[1] + 0.25, 0.5)), top: Infinity }, handleOut: null, gripIn: null };
  }
  const pv = door.pivot, m0 = pv.matrixWorld.clone(), hinge = new THREE.Vector3().setFromMatrixPosition(m0);
  door.open(1);
  root.updateMatrixWorld(true);
  const r = pv.matrixWorld.clone().multiply(m0.clone().invert());
  const angle = Math.atan2(r.elements[8]!, r.elements[0]!);
  door.open(0);
  root.updateMatrixWorld(true);
  // where to hold the door from inside: on its inside, at an armrest's height, as far from the
  // hinge as lets it be drawn shut from the furthest open: reached from the seat, leaning out after it
  const y = hip[1] + 0.25, from: number[] = [];
  for (let a = 0.26; a <= 0.8; a += 0.03) from.push(a);
  const inside = surfacesAt(root, meshesOf(pv), "x", from.map(a => [y, hinge.z - a] as const));
  const shoulder = new THREE.Vector3(hip[0] + 0.32, hip[1] + 0.35, hip[2] + 0.1), sat = new THREE.Vector3(hip[0] + 0.2, hip[1] + 0.4, hip[2]);
  const p = new THREE.Vector3();
  let grip: V3 | null = null, reach = 0, best = -Infinity;
  from.forEach((a, i) => {
    const x = inside[i]!.find(q => q > hip[0] + 0.12) ?? hinge.x - 0.14;
    const g: V3 = [Math.max(hip[0] + 0.24, Math.min(x, hinge.x - 0.04)) - 0.015, y, hinge.z - a];
    let open = 0.3;
    for (let o = 0.32; o <= 0.8; o += 0.02) {
      p.set(g[0] - hinge.x, g[1], g[2] - hinge.z).applyAxisAngle(UP, angle * o);
      p.x += hinge.x; p.z += hinge.z;
      if (p.distanceTo(shoulder) <= REACH) open = o;
    }
    // (and still in reach, sat back, once it's shut: that before all)
    const score = open - 5 * Math.max(0, p.set(...g).distanceTo(sat) - REACH) + a * 0.05;
    if (score > best) { best = score; grip = g; reach = open; }
  });
  const inv = m0.clone().invert(), hold: V3 = grip!;
  return {
    cabin: {
      style: "door", ...shared, top: door.top ?? box!.max.y,
      door: { hinge: hinge.toArray() as V3, angle, handleOut: door.handleOutside.toArray() as V3, gripIn: hold, reach, edge: backEdge(root, meshesOf(pv), hinge, door.top ?? box!.max.y) },
    },
    handleOut: door.handleOutside.clone().applyMatrix4(inv), gripIn: new THREE.Vector3(...hold).applyMatrix4(inv),
  };
}

/**
 * A body standing at ease, whatever it's doing now: where a bone would be and how it'd be turned, in
 * its root's frame (from the standing clip's first moment; from the body as it is, without one).
 */
function atEase(c: Character): (bone: string) => { p: THREE.Vector3; q: THREE.Quaternion } | null {
  const clip = c.clip(STAND_CLIP), pose = clip ? new ClipPose(clip) : null, turns = new Map(pose?.tracks.map(t => [t.bone, t]));
  const hips = clip?.tracks.find(t => t.name.endsWith("pelvis.position"))?.values;
  return name => {
    const b = c.bone(name);
    if (!b) return null;
    const p = new THREE.Vector3(), q = new THREE.Quaternion();
    for (let o: THREE.Object3D | null = b; o && o !== c.root; o = o.parent) {
      // (the wrapper that leans the body, moving: standing, it doesn't)
      if (o === c.body) continue;
      const t = turns.get(o.name), turn = t && pose ? pose.sample(t, 0, QC) : o.quaternion;
      p.multiply(o.scale).applyQuaternion(turn);
      if (hips && o.name === "pelvis") p.add(V.fromArray(hips as unknown as number[], 0)); else p.add(o.position);
      q.premultiply(turn);
    }
    return { p, q };
  };
}

/** A person's size for the timeline, as they stand (whatever they're doing now). */
export function personOf(c: Character): Person {
  const k = c.params.height / 175, at = atEase(c);
  const pelvis = at("pelvis")?.p.y ?? 0.95 * k, fl = at("foot_l")?.p, fr = at("foot_r")?.p;
  const ankle = fl && fr ? (fl.y + fr.y) / 2 : 0.08 * k;
  const stance = fl && fr ? Math.hypot(fl.x - fr.x, fl.z - fr.z) / 2 : 0.11 * k;
  // (the leg straight, and the head's top over the hips, from the bones' own lengths)
  const far = (a: string, b: string) => { const p = at(a)?.p, q = at(b)?.p; return p && q ? p.distanceTo(q) : 0; };
  const leg = far("thigh_l", "calf_l") + far("calf_l", "foot_l"), back = far("pelvis", "spine_03") + far("spine_03", "neck_01") + far("neck_01", "Head");
  const arm = far("upperarm_l", "lowerarm_l") + far("lowerarm_l", "hand_l");
  return {
    pelvis: THREE.MathUtils.clamp(pelvis, 0.8 * k, 1.1 * k),
    ankle: THREE.MathUtils.clamp(ankle, 0.05 * k, 0.12 * k),
    stance: THREE.MathUtils.clamp(stance, 0.08 * k, 0.14 * k),
    leg: leg > 0.5 ? leg : undefined, head: back > 0.4 ? back + (HEAD.up + HEAD.r) * c.scale : undefined,
    arm: arm > 0.3 ? arm : undefined,
    // (a heavy body gets in and out more slowly: up to a sixth longer over it)
    pace: 1 + 0.17 * THREE.MathUtils.clamp(c.params.weight, 0, 1),
  };
}

interface Limb { a: THREE.Bone; b: THREE.Bone; c: THREE.Bone }

/** the bones that were posed over the clip walking up, and how long they take to come out of it, s */
const CARRIED = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "Head", "clavicle_l", "upperarm_l", "lowerarm_l", "hand_l", "clavicle_r", "upperarm_r", "lowerarm_r", "hand_r"];
const CARRY = 0.4;

export class DriverBody {
  private readonly layer = new ClipLayer();
  private pose_: ClipPose | null = null;
  private seatT = 0;
  /** the head's own forward (in its bone's frame), measured standing */
  private headFwd: THREE.Vector3 | null = null;
  private readonly tmp = { left: new THREE.Vector3(), right: new THREE.Vector3() };
  private readonly grip = [new THREE.Vector3(), new THREE.Vector3()];

  /** each hand on the wheel, the right one's hold of the near side of it getting in, and the fingers as they are now */
  private readonly wheel = [new WheelHand(true), new WheelHand(false), new WheelHand(false)] as const;
  private readonly fingers: [HandAngles, HandAngles] = [new Float32Array(ANGLES), new Float32Array(ANGLES)];
  /** whether each hand had anything, and what hands and fingers a body this near has (null: too far off for it to matter) */
  private readonly had = [false, false];
  /** which way the left hand goes into the door's pull (none: not at it) */
  private readonly into = new THREE.Vector3();
  private shapes: [HandShape, HandShape] | null = null;
  /** where each elbow ended last, in the vehicle's frame (while that hand's on the wheel) */
  private readonly elbows = [new THREE.Vector3(), new THREE.Vector3()] as const;
  private readonly bent = [false, false];

  /** how far round from the way it's bent each elbow's being turned, while a hand's on its way to or from something (null: it isn't) */
  private readonly elbow: { l: number | null; r: number | null } = { l: null, r: null };
  /** and how far it still has to come */
  private readonly behind = { l: 0, r: 0 };

  /** how far the hips have sunk for the head to clear the roof, m (for tests) */
  sunk = 0;
  /** how far the top of the head ended over where it was when the hips were sunk, the last time posed, m; and where it was then (the vehicle's frame) */
  private rise = 0;
  private topWas = NaN;

  /** the hands on the wheel getting in and out, as they were left at the wheel (null: at 9 and 3) */
  hands: SteeringHands | null = null;

  /** how far the back's bowed for each arm's reach, and about what: let go of what it reached for, it comes back no faster than a back does */
  /** how the robe lies under each hand resting on it: how high over the leg, and its slope along that and across it */
  private readonly lies = [new Float32Array(3), new Float32Array(3)] as const;
  private readonly bowed = [{ bend: 0, ax: new THREE.Vector3(1, 0, 0) }, { bend: 0, ax: new THREE.Vector3(1, 0, 0) }];
  /** and the last bit of it, for what the hand's after just out of reach */
  private readonly stretched = [{ bend: 0, ax: new THREE.Vector3(1, 0, 0) }, { bend: 0, ax: new THREE.Vector3(1, 0, 0) }];
  private bowedIn: VehicleRig | null = null;
  /** how fast the back's coming up, out of the seat, radians a second */
  private rising = 0;

  /**
   * How high the vehicle stood (its root, in the world) as they began getting in, or null: what's on the
   * ground beside it (the feet, the hips over them) stays at the ground's height while the vehicle comes
   * up and down on its springs (woken, a parked car's lifted 4 cm and settles).
   */
  restY: number | null = null;

  /** where they're looking when nobody's driving (being pulled out: at who's doing it), radians round from ahead, + left */
  glance = 0;

  /** where the right hand takes hold of someone (`hands.rGrab`: taking a car from its driver), in the world; set before `pose` */
  grabAt: THREE.Vector3 | null = null;

  constructor(readonly c: Character) {}

  /** each foot flat on the ground, standing facing its root's way (its bone's turn in the root's frame), and the way its toes point then */
  private readonly flat: [THREE.Quaternion, THREE.Quaternion] = [new THREE.Quaternion(), new THREE.Quaternion()];
  private readonly toes: [number, number] = [0, 0];
  /** how far below level the ball of each foot is from its ankle, standing flat, radians */
  private readonly drop: [number, number] = [0, 0];
  /** how high the ball of each foot is over the ground, standing, in the root's frame */
  private readonly ballUp: [number, number] = [0, 0];

  /** what the walk (its upright back, its look, its arms) had each bone turned by over the clip below, as it handed the body over, and how long since */
  private readonly over: { bone: THREE.Bone; was: THREE.Quaternion; off: THREE.Quaternion }[] = [];
  private since = Infinity;
  /** and where its hips were (someone waiting has them over one foot), in the world, and how far that is from where the clip has them */
  private readonly hipsAt = new THREE.Vector3();
  private hipsOff: THREE.Vector3 | null = null;

  /** The body's this one's to pose from here, out of whatever it's doing as it's drawn now: that's eased out of, not dropped. */
  carry(): void {
    if (!this.over.length || this.over[0]!.bone !== this.c.bone("pelvis")) {
      this.over.length = 0;
      for (const n of CARRIED) { const bone = this.c.bone(n); if (bone) this.over.push({ bone, was: new THREE.Quaternion(), off: new THREE.Quaternion() }); }
    }
    for (const o of this.over) o.was.copy(o.bone.quaternion);
    this.c.bone("pelvis")?.getWorldPosition(this.hipsAt);
    this.hipsOff = null;
    this.since = -1;
  }

  /** What's left of it, over the clip's pose this frame. */
  private easeOver(dt: number): void {
    if (this.since > CARRY) return;
    if (this.since < 0) { for (const o of this.over) o.off.copy(o.bone.quaternion).invert().multiply(o.was); this.since = 0; } else this.since += dt;
    const k = 1 - ease(this.since / CARRY);
    if (k > 0) for (const o of this.over) o.bone.quaternion.multiply(QB.identity().slerp(o.off, k));
  }

  /** Note which way the head faces, and how the feet stand flat: as it stands at ease, whatever the body's doing now. */
  calibrate(): void {
    const at = atEase(this.c), head = at("Head");
    if (head) this.headFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(head.q.invert());
    (["l", "r"] as const).forEach((s, i) => {
      const f = at(`foot_${s}`), ball = this.c.bone(`ball_${s}`);
      if (!f) return;
      this.flat[i]!.copy(f.q);
      if (ball) { V.copy(ball.position).applyQuaternion(f.q); this.toes[i] = Math.atan2(V.x, V.z); this.drop[i] = Math.atan2(-V.y, Math.hypot(V.x, V.z)); }
      this.ballUp[i] = at(`ball_${s}`)?.p.y ?? 0;
    });
  }

  /**
   * Where each ankle would be with the foot flat, pointing as it does, and the ball of it where it is
   * now, in the world: where the timeline starts a foot from that's up on its toes (`heel` > 0).
   */
  footFlats(): [THREE.Vector3, THREE.Vector3] {
    const yaws = this.footYaws();
    return (["l", "r"] as const).map((s, i) => {
      const f = this.c.bone(`foot_${s}`), b = this.c.bone(`ball_${s}`);
      if (!f) return this.c.root.position.clone();
      if (!b) return f.getWorldPosition(new THREE.Vector3());
      const flat = QA.setFromAxisAngle(UP, yaws[i]!).multiply(this.flat[i]!);
      return b.getWorldPosition(new THREE.Vector3()).sub(V.copy(b.position).multiplyScalar(f.getWorldScale(W).x).applyQuaternion(flat));
    }) as [THREE.Vector3, THREE.Vector3];
  }

  /** How far the ball of each foot is off the ground it stands on, as it is now, m (in the air, mid-stride: the timeline's `lift`). */
  footLifts(): [number, number] {
    const root = this.c.root;
    return (["l", "r"] as const).map((s, i) => {
      const b = this.c.bone(`ball_${s}`);
      return b ? b.getWorldPosition(V).y - root.position.y - this.ballUp[i]! * root.scale.y : 0;
    }) as [number, number];
  }

  /** How far each foot's heel is up as it stands now, radians (0: flat; the timeline's `heel`): one caught in a stride is up on its toes. */
  footHeels(): [number, number] {
    return (["l", "r"] as const).map((s, i) => {
      const f = this.c.bone(`foot_${s}`), b = this.c.bone(`ball_${s}`);
      if (!f || !b) return 0;
      return this.footTurn(f, b, i)[1];
    }) as [number, number];
  }

  /** The way each foot points as it stands now, in the world (as the timeline's `footYaw`: the body's way, had it been put down with it). */
  footYaws(): [number, number] {
    return (["l", "r"] as const).map((s, i) => {
      const f = this.c.bone(`foot_${s}`), b = this.c.bone(`ball_${s}`);
      if (!f || !b) return this.c.root.rotation.y;
      return this.footTurn(f, b, i)[0];
    }) as [number, number];
  }

  /**
   * How a foot stands, as the pose below would put it: [the way it points, how far its heel's up about the
   * ball], radians, from the line from its ankle to its ball: that line's bearing, and how much steeper it
   * is than standing flat.
   */
  private footTurn(f: THREE.Bone, b: THREE.Bone, i: number): [number, number] {
    f.getWorldPosition(V);
    b.getWorldPosition(W).sub(V);
    return [Math.atan2(W.x, W.z) - this.toes[i]!, Math.atan2(-W.y, Math.hypot(W.x, W.z)) - this.drop[i]!];
  }

  private limb(a: string, b: string, c: string): Limb | null {
    const x = this.c.bone(a), y = this.c.bone(b), z = this.c.bone(c);
    return x && y && z ? { a: x, b: y, c: z } : null;
  }

  /**
   * Pose the body for this moment `s` of getting in or out (or sitting: `drive` set), in the vehicle
   * drawn by `rig` (already placed in the world this frame), `dt` on from the last frame.
   */
  pose(dt: number, rig: VehicleRig, parts: CabinParts, s: BoardSample, drive: Driving | null): void {
    const c = this.c, root = c.root, cabin = parts.cabin;
    // the clips underneath: standing, with the seated one over it as the body sits
    if (c.playing !== STAND_CLIP) c.play(STAND_CLIP, 0.25);
    c.update(dt);
    this.easeOver(dt);
    this.seatT += dt;
    rig.root.updateMatrixWorld(true);
    const rm = rig.root.matrixWorld;
    const carQ = rig.root.getWorldQuaternion(new THREE.Quaternion());
    const yawCar = Math.atan2(2 * (carQ.x * carQ.z + carQ.w * carQ.y), 1 - 2 * (carQ.x * carQ.x + carQ.y * carQ.y));
    const sit = THREE.MathUtils.clamp(s.sit, 0, 1);
    /** facing `yaw` (the vehicle's frame): upright standing, with the vehicle's own tilt sitting in it */
    const facing = (yaw: number, out: THREE.Quaternion) => {
      QB.setFromAxisAngle(UP, yawCar + yaw);
      QC.setFromAxisAngle(UP, yaw).premultiply(carQ);
      return out.slerpQuaternions(QB, QC, sit);
    };
    // (how far the vehicle's up off where it stood; and how far out beside it something is, 0 in it … 1 on the ground)
    const bounce = this.restY === null ? 0 : THREE.MathUtils.clamp(rig.root.position.y - this.restY, -0.08, 0.08);
    const outside = (x: number) => bounce ? THREE.MathUtils.smoothstep(x, cabin.side - 0.05, cabin.side + 0.2) : 0;
    const hipsOut = outside(s.hip.x) * (1 - sit);
    // the root: under the body, facing the timeline's way
    V.copy(s.body).applyMatrix4(rm);
    V.y -= bounce * hipsOut;
    root.position.copy(V);
    facing(s.yaw, root.quaternion);
    c.body.position.set(0, 0, 0);
    c.body.quaternion.identity();
    root.updateMatrixWorld(true);
    const bones = c.boneMap;
    const seatClip = c.clip(SEAT_CLIP);
    if (seatClip && (!this.pose_ || this.pose_.clip !== seatClip)) this.pose_ = new ClipPose(seatClip);
    if (sit > 0.001 && this.pose_ && seatClip) {
      // (the layer's undo isn't needed: Character.update starts again from the mixer's pose)
      this.layer.apply(bones, this.pose_, this.seatT % this.pose_.duration, sit, sit);
    }
    const pelvis = c.bone("pelvis"), s1 = c.bone("spine_01"), s2 = c.bone("spine_02"), s3 = c.bone("spine_03");
    const neck = c.bone("neck_01"), head = c.bone("Head");
    if (!pelvis || !s1 || !s2 || !s3) return;
    root.updateMatrixWorld(true);
    // the hips from where the walk left them
    if (this.since <= CARRY) {
      const off = (this.hipsOff ??= this.hipsAt.clone().sub(pelvis.getWorldPosition(W)));
      pelvis.parent!.worldToLocal(pelvis.getWorldPosition(W).addScaledVector(off, 1 - ease(this.since / CARRY)));
      pelvis.position.copy(W);
      root.updateMatrixWorld(true);
    }
    // the hips to where the timeline has them (over the feet, into the seat)
    if (s.hipW > 0.001) {
      pelvis.getWorldPosition(W);
      V.copy(s.hip).applyMatrix4(rm);
      V.y -= bounce * hipsOut;
      root.position.addScaledVector(V.sub(W), Math.min(1, s.hipW));
      root.updateMatrixWorld(true);
    }
    const left = X.set(1, 0, 0).applyQuaternion(root.quaternion).clone();
    const fwd = Y.set(0, 0, 1).applyQuaternion(root.quaternion).clone();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(root.quaternion);
    // back against the seat (astride a quad: leant forward to its bars, a rider's crouch)
    if (cabin.style === "straddle") {
      turnWorld(pelvis, left, 0.14 * sit);
      turnWorld(s1, left, 0.3 * sit);
      turnWorld(s2, left, 0.18 * sit);
    } else {
      turnWorld(pelvis, left, -RECLINE * 0.35 * sit);
      turnWorld(s1, left, -RECLINE * 0.65 * sit);
    }
    // the lean: from the hips up, the way the timeline says; the shoulders turned; the chin tucked in under the roof
    const lean = s.tilt.length(), axis = new THREE.Vector3(s.tilt.y, 0, -s.tilt.x);
    if (lean > 1e-4) {
      axis.divideScalar(lean).applyQuaternion(carQ);
      [pelvis, s1, s2, s3].forEach((b, i) => turnWorld(b, axis, lean * LEAN[i]! * (i === 0 ? 1 - (1 - SEATED_HIPS) * sit : 1)));
    } else axis.copy(left);
    for (const b of [s1, s2, s3]) turnWorld(b, up, s.twist / 3);
    // (the car's timelines lean with `tilt`: `duck` is only the neck's part; a quad's and a buggy's bend by it)
    const car = cabin.style === "door" || cabin.style === "step";
    turnWorld(s2, left, s.duck * (car ? 0 : 0.42));
    turnWorld(s3, left, s.duck * (car ? 0.12 : 0.28));
    if (neck) turnWorld(neck, left, s.duck * (car ? 0.36 : 0.22));
    // the head stays under the roof and its edge: what the lean leaves over, the hips sink by (a
    // quad has none; in through the side of a car whose door doesn't open, there's no edge to go under)
    this.sunk = 0;
    if (head && neck && cabin.style !== "straddle") {
      const k = c.scale, r = HEAD.r * k;
      head.getWorldPosition(W);
      neck.getWorldPosition(V);
      V.subVectors(W, V).normalize();
      W.addScaledVector(V, HEAD.up * k).applyMatrix4(M.copy(rm).invert());
      // (and what the arms' reach and the look did to it after this last time: the head's turned level from a
      // slouch on a longer neck, a tall driver's by 2 or 3 cm, which had it in the roof's lining)
      this.topWas = W.y + r;
      const over = W.y + r + this.rise + 0.025 - Math.min(ceilingAt(cabin, W.x - r * 0.6), ceilingAt(cabin, W.x), ceilingAt(cabin, W.x + r * 0.6));
      // (eased in from just under it: no jolt as it comes to matter)
      const soft = 0.05, sink = over <= -soft ? 0 : over >= soft ? over : (over + soft) ** 2 / (4 * soft);
      this.sunk = Math.min(0.2, sink) * (cabin.style === "step" ? THREE.MathUtils.smoothstep(sit, 0.8, 1) * (1 - THREE.MathUtils.smoothstep(lean, 0, 0.2)) : 1);
      root.position.addScaledVector(up, -this.sunk);
      this.topWas -= this.sunk;
    } else this.topWas = NaN;
    root.updateMatrixWorld(true);
    // the feet: each where it's put, flat, pointing the way it was put; the heel up stepping, or when the leg's stretched
    for (const [i, side] of [[0, "l"], [1, "r"]] as const) {
      const leg = this.limb(`thigh_${side}`, `calf_${side}`, `foot_${side}`);
      if (!leg) continue;
      const out = side === "l" ? 1 : -1, rest = THREE.MathUtils.clamp(s.rest[i], 0, 1);
      const target = V.copy(s.foot[i]);
      if (drive && i === 1 && cabin.style !== "straddle") {
        // the right foot across to the brake pedal when braking, and pressing down
        target.x += 0.13 * drive.brake;
        target.z += 0.02 * Math.max(drive.throttle, drive.brake);
      }
      target.applyMatrix4(rm);
      target.y -= bounce * outside(s.foot[i].x) * (1 - rest);
      // (the way it points, and square to that: the way it pitches)
      const way = facing(s.footYaw[i], new THREE.Quaternion());
      const across = new THREE.Vector3(1, 0, 0).applyQuaternion(way), ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(way);
      const press = drive && i === 1 ? Math.max(drive.throttle, drive.brake) * 0.22 : 0;
      const heel = s.heel[i] - (PEDAL_PITCH - press) * rest, pivot = across.clone();
      let tipped = 0;
      const flat = QA.copy(way).multiply(this.flat[i]!), ball = c.bone(`ball_${side}`);
      const planted = 1 - THREE.MathUtils.smoothstep(rest, 0, 0.25);
      if (ball && planted > 0) {
        // the leg stretched as far as it goes: up on the ball of the foot
        const hipAt = leg.a.getWorldPosition(new THREE.Vector3());
        const L = 0.985 * (hipAt.distanceTo(leg.b.getWorldPosition(W)) + W.distanceTo(leg.c.getWorldPosition(new THREE.Vector3())));
        const arm = W.copy(ball.position).multiplyScalar(leg.c.getWorldScale(new THREE.Vector3()).x).applyQuaternion(flat).clone(), toe = target.clone().add(arm);
        // (about the line square to the foot's own, ankle to ball, which isn't quite the way it's said to point:
        // tipped about that, a foot turned out couldn't come as far up as one caught pushing off is)
        // (only while it's still coming down from that: a foot on the ground since tips as it always has)
        const caught = Math.min(1, s.tip[i] / 0.2);
        if (caught > 0 && Math.hypot(arm.x, arm.z) > 1e-4) pivot.lerp(X.set(arm.z, 0, -arm.x).normalize(), caught).normalize();
        let raise = 0;
        for (let q = 0; q < 6; q++) {
          target.copy(arm).applyAxisAngle(pivot, raise).negate().add(toe);
          const short = target.distanceTo(hipAt) - L;
          if (short < 5e-4 || raise >= 0.95) break;
          raise = Math.min(0.95, raise + short / 0.13);
        }
        // (or caught pushing off, as far up on it as it was)
        raise = Math.max(raise, Math.min(1.1, s.tip[i])) * planted;
        target.copy(arm).applyAxisAngle(pivot, raise).negate().add(toe);
        tipped = raise;
      }
      // the knee over the toes standing; up in front, the foot lifted high (over a sill); up, and out a little, sitting
      const high = THREE.MathUtils.smoothstep(target.y - leg.a.getWorldPosition(X).y, -0.6, -0.15);
      const pole = W.copy(fwd).add(ahead).multiplyScalar(0.5 * (1 - sit)).addScaledVector(up, 0.9 * Math.max(sit, high)).addScaledVector(fwd, 0.35 * sit)
        .addScaledVector(left, out * (0.12 + (cabin.style === "straddle" ? 0.55 : 0.2) * sit)).normalize();
      QC.copy(flat);
      const flatNow = QC.clone();
      reach(leg.a, leg.b, leg.c, target, pole);
      QB.setFromAxisAngle(across, heel);
      if (tipped) QB.premultiply(QA.setFromAxisAngle(pivot, tipped));
      setWorldQuaternion(leg.c, QB.multiply(flatNow));
    }
    // the hands
    const door = rig.door;
    const hs = s.hands;
    const holds = drive?.hands ?? this.hands, at = drive?.free ? [LAP, LAP] as const : [holds?.hand(0) ?? HOME, holds?.hand(1) ?? HOME] as const;
    for (const i of [0, 1] as const) {
      rig.steering.grips(at[i].angle, this.tmp);
      // (lifted off the rim, toward the driver, on its way from one hold to another)
      this.grip[i]!.copy(i === 0 ? this.tmp.left : this.tmp.right).addScaledVector(rig.steering.axis, at[i].lift);
    }
    // (a car whose door doesn't open: its handle's on the car itself)
    const pivot = door?.pivot ?? (parts.handleOut ? rig.root : undefined);
    const near = hs.rNear > 0.001;
    // (their own skin, as near as it's drawn: what a hold's worked out from)
    this.shapes = c.nearLevel ? shapesOf(c) ?? this.shapes : null;
    // (both arms' reach first, leaning the body for whichever needs it; then both arms to their holds,
    // so that one arm's lean doesn't carry the other off what it holds)
    const solve: { arm: Limb; side: "l" | "r"; wrist: THREE.Vector3; turn: THREE.Quaternion; w: number; free: number }[] = [];
    // (in another car, or not posed for a while: whatever it was bowed for is long over. By the game's time, not
    // the clock on the wall: a stall in the middle of a reach would have the back straight in one frame)
    const fresh = rig !== this.bowedIn || dt > 0.5;
    if (fresh) for (const b of [...this.bowed, ...this.stretched]) b.bend = 0;
    this.bowedIn = rig;
    this.rising = drive ? 0 : Math.min(BOW_BACK, this.rising + BOW_UP * Math.max(0, dt));
    const rises = drive ? null : this.rising;
    for (const [i, side] of [[0, "l"], [1, "r"]] as const) {
      const arm = this.limb(`upperarm_${side}`, `lowerarm_${side}`, `hand_${side}`);
      if (!arm) continue;
      const targets: Target[] = [], hand = this.shapes?.[i] ?? null, k = c.scale;
      const take = (held: Held, t: Aim) => targets.push(this.taken(hand, k, held, i === 0, t));
      // (the right hand's off the wheel for as much as it's on the horn or the lever)
      const shift = (rig.lever && drive?.shift) || 0, away = i === 1 && drive ? Math.min(1, (drive.horn ?? 0) + shift) : 0;
      const wOut = i === 0 ? hs.lOut : hs.rOut, wIn = i === 0 ? hs.lIn : 0, wWheel = (i === 0 ? hs.lWheel : hs.rWheel) * (1 - away);
      if (pivot && parts.handleOut && wOut > 0.001) take("pull", this.handle(parts.handleOut, pivot, rm, wOut, false));
      if (pivot && parts.gripIn && wIn > 0.001) take("pull", this.handle(parts.gripIn, pivot, rm, wIn, true, this.had[0] ? W.copy(this.elbows[0]).applyMatrix4(rm) : arm.a.getWorldPosition(W), dt)); else if (i === 0) this.into.set(0, 0, 0);
      const rest = cabin.style === "straddle" ? 0 : at[i].rest;
      // (a bar, or an edge taken hold of climbing aboard a boat: no wheel there)
      const bar = cabin.style === "straddle" || !rig.steering.pivot;
      if (wWheel * (1 - rest) > 0.001) { if (bar) take("bar", this.bar(rig, this.grip[i]!, rm, wWheel)); else targets.push(this.rim(dt, i, rig, at[i], rm, wWheel * (1 - rest), hand, arm)); }
      else this.wheel[i].forget();
      if (wWheel * rest > 0.001) { const lap = this.lap(side, up, left, wWheel * rest, dt); if (lap) take(c.robed ? "lap" : "thigh", lap); }
      if (i === 1) { if (near) targets.push(this.rim(dt, 2, rig, NEAR, rm, hs.rNear, hand, arm)); else this.wheel[2].forget(); }
      if (i === 1 && hs.rStart > 0.001) targets.push(this.taken(hand, k, "flat", false, this.starter(rig, rm, hs.rStart), POINT));
      if (away > 0.001 && drive!.horn) take("flat", this.hub(rig, rm, drive!.horn));
      if (away > 0.001 && shift) take("knob", this.lever(rig.lever!, rm, shift));
      if (i === 1 && hs.rGrab > 0.001 && this.grabAt) take("cloth", this.collar(this.grabAt, arm.a, hs.rGrab, fwd));
      const wsum = targets.reduce((a, t) => a + t.w, 0);
      // (a free arm hangs, however the body's leaning)
      if (lean > 0.02 && wsum < 1) turnWorld(arm.a, axis, -lean * 0.7 * (1 - Math.min(1, wsum)) * (1 - sit));
      const kept = this.bowed[i]!, stretch = this.stretched[i]!;
      if (wsum <= 0.001) {
        this.elbow[side] = null; this.behind[side] = 0;
        this.had[i] = this.bent[i] = false;
        // (nothing in the hand: the back comes up from what it was bowed to)
        for (const b of [kept, stretch]) {
          b.bend -= comesUp(b.bend, dt, b === stretch && !drive ? STRETCH_OUT : rises);
          if (b.bend > 0) { turnWorld(s1, b.ax, b.bend * 0.55); turnWorld(s2, b.ax, b.bend * 0.45); }
        }
        continue;
      }
      // where the wrist goes, how the hand's turned and how its fingers are: between what it's leaving and what it's for
      const wrist = new THREE.Vector3(), turn = new THREE.Quaternion(), w = Math.min(1, wsum), now = this.fingers[i];
      const want = FINGERS_NOW.fill(0);
      let so = 0, free = 0;
      for (const t of targets) {
        so += t.w; free += ((t.free ?? 0) * t.w) / wsum;
        wrist.addScaledVector(t.wrist, t.w / wsum);
        if (so === t.w) turn.copy(t.turn); else turn.slerp(t.turn, t.w / so);
        for (let j = 0; j < ANGLES; j++) want[j]! += (t.angles[j]! * t.w) / wsum;
      }
      // (a finger or two out to the stalk, flashing)
      if (i === 0 && drive?.flash) for (const j of [0, 1, 2, 3, 4, 5]) want[j]! *= 1 - (j < 3 ? 0.75 : 0.5) * drive.flash;
      if (this.had[i]) follow(now, want, dt); else now.set(want);
      this.had[i] = true;
      const hand0 = arm.c;
      // reaching further than the arm goes: lean the body toward it, and the shoulder forward
      const clav = c.bone(`clavicle_${side}`);
      arm.a.getWorldPosition(W);
      const L = arm.a.getWorldPosition(new THREE.Vector3()).distanceTo(arm.b.getWorldPosition(new THREE.Vector3()))
        + arm.b.getWorldPosition(new THREE.Vector3()).distanceTo(hand0.getWorldPosition(new THREE.Vector3()));
      // (at the wheel the back stays as it is with both hands at its sides, whichever they're doing:
      // the body doesn't rock as a hand comes and goes)
      // (and for as much as a hand's still the wheel's getting in or out, the same: pulled out of the seat with a
      // hand resting in their lap, a driver's back sprang straight in a frame, the head 19 cm with it)
      let set = wrist;
      const wheels = cabin.style === "straddle" || drive?.free ? 0 : drive ? 1 : Math.min(1, wWheel / wsum);
      if (wheels > 0.001) {
        // (back and out from it, about as far as a hand's wrist is)
        rig.steering.grips(0, this.tmp);
        set = (i === 0 ? this.tmp.left : this.tmp.right).clone();
        set.addScaledVector(V.subVectors(set, rig.steering.center).normalize(), 0.012 * c.scale).addScaledVector(rig.steering.axis, 0.083 * c.scale).applyMatrix4(rm);
        if (wheels < 1) set.lerpVectors(wrist, set, wheels);
      }
      const bow = (to: THREE.Vector3, most: number, keep: { bend: number; ax: THREE.Vector3 }, quick = Infinity) => {
        const over = arm.a.getWorldPosition(W).distanceTo(to) - 0.93 * L;
        let bend = 0;
        const ax = new THREE.Vector3();
        if (over > 0) {
          s1.getWorldPosition(V);
          ax.crossVectors(W.clone().sub(V), to.clone().sub(V));
          if (ax.lengthSq() >= 1e-8) { ax.normalize(); bend = Math.min(most, over / Math.max(0.2, W.distanceTo(V))) * w; }
        }
        // (less to reach for than a moment ago: up from it as a back comes up, not as the hand let go)
        const left = keep.bend - comesUp(keep.bend, dt, keep === stretch && !drive ? STRETCH_OUT : rises);
        if (bend < left) { if (bend > 0) ax.lerp(keep.ax, 1 - bend / left).normalize(); else ax.copy(keep.ax); bend = left; }
        else if (!fresh && quick < Infinity) bend = Math.min(bend, keep.bend + quick * Math.max(0, dt));
        keep.bend = bend;
        if (bend > 0) keep.ax.copy(ax);
        if (bend <= 0) return;
        turnWorld(s1, ax, bend * 0.55);
        turnWorld(s2, ax, bend * 0.45);
      };
      const short0 = W.distanceTo(wrist) - 0.93 * L;
      bow(set, 0.42, kept);
      const short = set === wrist ? short0 : arm.a.getWorldPosition(W).distanceTo(wrist) - 0.93 * L;
      if (set !== wrist || stretch.bend > 0) bow(wrist, set !== wrist ? STRETCH : 0, stretch, STRETCH_IN);
      if (short > 0) {
        if (clav) {
          clav.getWorldPosition(V);
          arm.a.getWorldPosition(W);
          // (a shoulder gives a little, no more: 20°)
          const now = W.clone().sub(V), then = wrist.clone().sub(V);
          swing(clav, now, then, Math.min(0.4, short * 1.8, 0.34 / Math.max(1e-3, now.angleTo(then))) * w);
        }
      }
      solve.push({ arm, side, wrist, turn, w, free });
    }
    for (const { arm, side, wrist, turn, w, free } of solve) {
      // (from where the hand is now, the body having leant for either)
      const goal = arm.c.getWorldPosition(new THREE.Vector3());
      // the elbow down and out (by degrees, from the way it's bent)
      const pole = new THREE.Vector3().copy(up).multiplyScalar(-0.85).addScaledVector(left, (side === "l" ? 1 : -1) * 0.6).addScaledVector(fwd, -0.15);
      // (a hand held down and out, along that: the elbow behind it, more the nearer the arm's to pointing that way.
      // A tall body's hand on a saloon's low handle is there, and the elbow swung round it as the door moved)
      const along = W.subVectors(wrist, arm.a.getWorldPosition(V)).normalize().dot(V.copy(pole).normalize());
      if (side === "l" && along > 0.6) pole.addScaledVector(fwd, -1.2 * THREE.MathUtils.smoothstep(along, 0.6, 0.95));
      const most = 9 * Math.max(dt, 1e-3);
      if (w < 1) {
        // (the bend it has, carried round with the arm to where the hand's going, then turned toward that)
        const from = arm.a.getWorldPosition(V), now = goal.clone().sub(from), bent = arm.b.getWorldPosition(new THREE.Vector3()).sub(from);
        // (toward as much of it as the arm reaches: let go of something out of reach, the hand hung where it was
        // till what it was after came within reach, and then went all at once)
        const far = wrist.distanceTo(from), full = 0.999 * (arm.a.getWorldPosition(X).distanceTo(arm.b.getWorldPosition(W)) + W.distanceTo(arm.c.getWorldPosition(X)));
        goal.lerp(far > full ? W.copy(wrist).sub(from).multiplyScalar(full / far).add(from) : wrist, w);
        const to = W.subVectors(goal, from).normalize(), len = now.length();
        if (len > 1e-6) {
          now.divideScalar(len);
          bent.addScaledVector(now, -bent.dot(now)).applyQuaternion(QA.setFromUnitVectors(now, to));
          const square = pole.clone().addScaledVector(to, -pole.dot(to));
          if (bent.lengthSq() > 1e-6 && square.lengthSq() > 1e-6) {
            let turn = Math.atan2(new THREE.Vector3().crossVectors(bent, square).dot(to), bent.dot(square));
            // (the same way round as a frame ago, and no faster than an elbow swings: never flipping over half way)
            const was = this.elbow[side], all = turn;
            if (was !== null) {
              turn += Math.round((was - turn) / (Math.PI * 2)) * Math.PI * 2;
              turn = was + THREE.MathUtils.clamp(turn - was, -most, most);
            }
            this.behind[side] = Math.atan2(Math.sin(all - turn), Math.cos(all - turn));
            this.elbow[side] = turn;
            pole.copy(bent).applyAxisAngle(to, turn * w);
          }
        }
      } else {
        goal.copy(wrist);
        this.elbow[side] = null;
        // (there, and the elbow still coming round to it)
        const left = this.behind[side];
        if (left) {
          pole.applyAxisAngle(W.subVectors(goal, arm.a.getWorldPosition(V)).normalize(), -left);
          this.behind[side] = Math.sign(left) * Math.max(0, Math.abs(left) - most);
        }
      }
      reach(arm.a, arm.b, arm.c, goal, pole);
      if (w < 1) turn.slerp(arm.c.getWorldQuaternion(QB), 1 - w);
      if (free > 0) {
        // (crossing over in the air, nothing holds it at a wrist's limit sideways: it goes with the forearm)
        V.copy(goal).sub(arm.b.getWorldPosition(W)).applyQuaternion(QB.copy(turn).invert());
        const aside = Math.atan2(V.z, V.y), over = Math.abs(aside) - 0.4;
        if (over > 0) turn.multiply(QB.setFromAxisAngle(V.set(1, 0, 0), Math.sign(aside) * over * 0.75 * free));
      }
      setWorldQuaternion(arm.c, turn);
      this.elbows[side === "l" ? 0 : 1].copy(arm.b.getWorldPosition(V).applyMatrix4(M.copy(rm).invert()));
      this.bent[side === "l" ? 0 : 1] = w >= 1;
      if (this.shapes) shareTwist(arm.b, arm.c, this.shapes[side === "l" ? 0 : 1].wrist, 0.55 * w);
      handsOf(c).set(side === "l" ? 0 : 1, this.fingers[side === "l" ? 0 : 1], w);
    }
    // the head: at the handle reaching for it, at whoever's being pulled out, in past the wheel getting
    // in; along the road (into the corners) seated. Each as much as it's what they're doing
    if (head && neck && this.headFwd) {
      const from = head.getWorldPosition(new THREE.Vector3()), want = new THREE.Vector3();
      let k = 0;
      const look = (at: THREE.Vector3, w: number) => { if (w > 1e-3) { want.addScaledVector(at.normalize(), w); k += w; } };
      const ahead = new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, drive?.look ?? this.glance).applyQuaternion(carQ);
      ahead.y = drive?.nod ? -Math.tan(drive.nod) : 0;
      look(ahead, 0.85 * (drive ? 1 : sit * (1 - 0.6 * hs.lIn)));
      if (this.grabAt) look(this.grabAt.clone().sub(from), 0.7 * hs.rGrab);
      if (pivot && parts.handleOut) look(this.handle(parts.handleOut, pivot, rm, 1, false).at.sub(from), 0.6 * Math.max(hs.lOut, hs.rOut) * (1 - sit));
      if (pivot && parts.gripIn) look(this.handle(parts.gripIn, pivot, rm, 1, true).at.sub(from), 0.4 * hs.lIn);
      look(rig.steering.center.clone().applyMatrix4(rm).sub(from), 0.35 * hs.rNear * (1 - sit));
      if (k > 1e-3 && want.lengthSq() > 1e-6) {
        want.normalize();
        const now = this.headFwd.clone().applyQuaternion(head.getWorldQuaternion(QA));
        const angle = now.angleTo(want);
        if (angle > 1e-3 && angle < Math.PI - 1e-3) {
          const ax = new THREE.Vector3().crossVectors(now, want).normalize();
          // (somebody riding sits up off the clip's slouch: the neck takes that up too, and the head still gets where it's looking)
          const turn = drive?.free ? Math.min(angle, 1.5) : Math.min(angle, 1.1) * Math.min(0.85, k);
          turnWorld(neck, ax, turn * 0.4);
          turnWorld(head, ax, turn * 0.6);
        }
      }
    }
    // how much higher the top of the head's ended than it was when the hips were sunk for it: allowed for, the next time
    if (head && neck && Number.isFinite(this.topWas)) {
      head.getWorldPosition(W);
      neck.getWorldPosition(V);
      V.subVectors(W, V).normalize();
      W.addScaledVector(V, HEAD.up * c.scale).applyMatrix4(M.copy(rm).invert());
      const rise = Math.max(0, W.y + HEAD.r * c.scale - this.topWas);
      // (eased toward: it's one frame behind what it corrects)
      this.rise += (Math.min(0.06, rise) - this.rise) * (dt > 0 ? 1 - Math.exp(-dt * 20) : 1);
    } else this.rise = 0;
  }

  /** a door handle (given in the door pivot's frame) as a hand target: where, and how the hand holds it */
  private handle(local: THREE.Vector3, pivot: THREE.Object3D, rm: THREE.Matrix4, w: number, inside: boolean, elbow?: THREE.Vector3, dt = 0) {
    const at = local.clone().applyMatrix4(pivot.matrixWorld);
    // the door's outward face, turned with it
    const n = new THREE.Vector3(1, 0, 0).transformDirection(pivot.matrixWorld);
    const up = new THREE.Vector3(0, 1, 0).transformDirection(rm);
    // fingers into the door's pull (from outside, toward the door; from inside, toward it as well), palm up
    const fingers = n.clone().multiplyScalar(inside ? 1 : -1).addScaledVector(up, -0.25).normalize();
    if (elbow) {
      // (as straight into it as the wrist allows: the door pulled nearly shut is beside them, and the arm comes at it from behind)
      const way = V.copy(at).sub(elbow).normalize(), off = way.angleTo(fingers);
      if (off > INTO) fingers.multiplyScalar(Math.sin(INTO)).addScaledVector(way, Math.sin(off - INTO)).normalize();
      // (it goes by the arm, and the arm by it: eased, or the two chase each other)
      if (this.into.lengthSq() > 0) fingers.lerp(this.into, Math.exp(-dt / EASE_IN)).normalize();
      this.into.copy(fingers);
    }
    const palm = up.clone().multiplyScalar(inside ? -0.2 : 1).addScaledVector(inside ? fingers : n, inside ? -0.3 : 0.25).normalize();
    return { w, at, fingers, palm };
  }

  /** a fistful of someone's clothes at `at` (world), reached for from the shoulder: the fingers on in, the palm down */
  private collar(at: THREE.Vector3, shoulder: THREE.Bone, w: number, ahead: THREE.Vector3) {
    const from = shoulder.getWorldPosition(new THREE.Vector3());
    // (the way from the shoulder to it, and a little of the way the body faces: hauled out past the shoulder they're
    // beside it for a moment, no way at all, and the hand turned right round in a frame: 16 cm of the wrist)
    const fingers = at.clone().sub(from).setY(0).addScaledVector(V.copy(ahead).setY(0), 0.25);
    if (fingers.lengthSq() < 1e-6) fingers.set(0, 0, 1);
    fingers.normalize().setY(-0.35).normalize();
    const palm = new THREE.Vector3(0, -1, 0).addScaledVector(fingers, 0.3).normalize();
    return { w, at: at.clone(), fingers, palm };
  }

  /** the right hand to the start button, as a hand target */
  private starter(rig: VehicleRig, rm: THREE.Matrix4, w: number) {
    // (the button's on the dash, a hand's breadth to the right of the wheel's rim and a little below its middle)
    const c = rig.steering.center;
    const at = new THREE.Vector3(c.x - rig.steering.radius - 0.09, c.y - 0.05, c.z + 0.06).applyMatrix4(rm);
    const fingers = new THREE.Vector3(-0.1, 0.05, 1).transformDirection(rm), palm = new THREE.Vector3(0.45, -0.9, 0.05).transformDirection(rm);
    return { w, at, fingers, palm };
  }

  /** the right hand flat on the middle of the steering wheel (the horn), as a hand target */
  private hub(rig: VehicleRig, rm: THREE.Matrix4, w: number) {
    const st = rig.steering;
    const at = st.center.clone().addScaledVector(st.axis, 0.035).applyMatrix4(rm);
    // (the heel of the hand on it, the fingers up along the wheel's face)
    const fingers = new THREE.Vector3(0.25, 1, 0).addScaledVector(st.axis, -st.axis.y).transformDirection(rm);
    const palm = st.axis.clone().negate().transformDirection(rm);
    return { w, at, fingers, palm };
  }

  /** the right hand on the lever between the seats (the gears; the handbrake's beside it), as a hand target */
  private lever(knob: THREE.Vector3, rm: THREE.Matrix4, w: number) {
    const at = knob.clone().addScaledVector(UP, -KNOB).applyMatrix4(rm);
    const fingers = new THREE.Vector3(-0.3, -0.25, 1).transformDirection(rm), palm = new THREE.Vector3(0, -1, 0.1).transformDirection(rm);
    return { w, at, fingers, palm };
  }

  /** a hand lying easy on its own thigh, as a hand target */
  private lap(side: "l" | "r", up: THREE.Vector3, left: THREE.Vector3, w: number, dt: number) {
    const hip = this.c.bone(`thigh_${side}`), knee = this.c.bone(`calf_${side}`);
    if (!hip || !knee) return null;
    const from = hip.getWorldPosition(new THREE.Vector3()), along = knee.getWorldPosition(new THREE.Vector3()).sub(from);
    const at = from.clone().addScaledVector(along, 0.56), k = this.c.scale, out = side === "l" ? 1 : -1;
    along.normalize();
    const over = up.clone().addScaledVector(along, -up.dot(along)).normalize();
    const fingers = along.clone().addScaledVector(left, -out * 0.35).normalize();
    if (this.c.robed) {
      // (a robe's drawn across from knee to knee, well over the leg and higher toward the middle: the hand lies on it as it is
      // there, not in under it. One that isn't hanging: about so)
      const aside = V.crossVectors(over, along).multiplyScalar(out), lie = this.lies[side === "l" ? 0 : 1], fresh = lie[0] === 0;
      if (this.c.robeOver(at, over, along, aside, LIE)) { LIE[0]! += 0.01 * k; LIE[2]! *= 1.35; }
      else { LIE[0] = 0.156 * k; LIE[1] = 0; LIE[2] = -0.45; }
      for (let j = 0; j < 3; j++) lie[j]! += (LIE[j]! - lie[j]!) * (fresh ? 1 : 1 - Math.exp(-dt * 5));
      at.addScaledVector(over, lie[0]!);
      fingers.addScaledVector(over, lie[1]! * fingers.dot(along) + lie[2]! * fingers.dot(aside)).normalize();
      over.addScaledVector(along, -lie[1]!).addScaledVector(aside, -lie[2]!).normalize();
    } else at.addScaledVector(over, 0.092 * k);
    return { w, at, fingers, palm: over.negate() };
  }

  /** what's aimed at (which way the fingers go and the palm faces, the middle of it at `at`), held as such a thing is */
  private taken(hand: HandShape | null, k: number, held: Held, left: boolean, t: Aim, angles?: HandAngles): Target {
    const h = holdOf(hand, k, held, left), turn = new THREE.Quaternion();
    Y.copy(t.fingers).normalize();
    X.copy(t.palm).addScaledVector(Y, -t.palm.dot(Y)).normalize();
    if (!left) X.negate();
    turn.setFromRotationMatrix(M.makeBasis(X, Y, V.crossVectors(X, Y)));
    return { w: t.w, wrist: h.at.clone().applyQuaternion(turn).add(t.at), turn: turn.multiply(h.turn), angles: angles ?? h.angles };
  }

  /** a hold on the steering wheel's rim (`which`: the left hand's, the right's, or the right's of the near side), closed as far as `h` has it: the hand laid on the rim that's drawn */
  private rim(dt: number, which: 0 | 1 | 2, rig: VehicleRig, h: HandHold, rm: THREE.Matrix4, w: number, hand: HandShape | null, arm: Limb): Target {
    const st = rig.steering, pivot = st.pivot, spin = pivot.children[0]!, rim = rimOfWheel(spin, st.radius), me = this.wheel[which];
    const angle = (which === 1 ? Math.PI : 0) + h.angle - spin.rotation.z;
    // which way the forearm would point, the hand there: from the elbow as it was, or as it'd be, down and out from the shoulder
    const k = this.c.scale, wheel = RIM_M.multiplyMatrices(rm, M.compose(pivot.position, pivot.quaternion, ONE)).multiply(M.makeRotationZ(spin.rotation.z));
    rimFrame(rim, angle, X, QA);
    V.copy(X).applyMatrix4(wheel);
    arm.a.getWorldPosition(W);
    const up = Y.set(0, 1, 0).transformDirection(rm), fwd = GO.set(0, 0, 1).transformDirection(rm);
    V.addScaledVector(fwd, -0.09 * k);
    const fore = OUT, arms = which === 0 ? 0 : 1;
    if (this.bent[arms] && which < 2) fore.copy(V).sub(W.copy(this.elbows[arms]).applyMatrix4(rm));
    else {
      const span = V.distanceTo(W), la = 0.27 * k, lb = 0.25 * k, d = Math.min(span, (la + lb) * 0.995), cos = (la * la + d * d - lb * lb) / (2 * la * d), sin = Math.sqrt(Math.max(0, 1 - cos * cos));
      const to = V.clone().sub(W).divideScalar(span || 1), pole = OUT.set(which === 0 ? 1 : -1, 0, 0).transformDirection(rm).multiplyScalar(0.6).addScaledVector(up, -0.85).addScaledVector(fwd, -0.15);
      pole.addScaledVector(to, -pole.dot(to)).normalize();
      fore.copy(to.multiplyScalar(d - la * cos).addScaledVector(pole, -la * sin));
    }
    // (in the rim's own frame there)
    fore.normalize().transformDirection(M.copy(wheel).invert()).applyQuaternion(QA.invert());
    me.update(dt, hand, k, rim, angle, fore, h.grip, h.loose);
    const wrist = new THREE.Vector3(), turn = new THREE.Quaternion();
    me.place(rim, angle, h.lift, wrist, turn);
    wrist.applyMatrix4(wheel);
    turn.premultiply(QB.setFromRotationMatrix(M.extractRotation(wheel)));
    return { w, wrist, turn, angles: me.angles, free: Math.min(1, h.lift / 0.03) };
  }

  /** a hold on a quad's bar: the grip point (vehicle frame) as a hand target, over it from above and behind */
  private bar(rig: VehicleRig, grip: THREE.Vector3, rm: THREE.Matrix4, w: number): Aim {
    const at = grip.clone().applyMatrix4(rm), radial = at.clone().sub(rig.steering.center.clone().applyMatrix4(rm)).normalize();
    const up = new THREE.Vector3(0, 1, 0).transformDirection(rm), front = new THREE.Vector3(0, 0, 1).transformDirection(rm);
    const palm = up.clone().multiplyScalar(-1).addScaledVector(front, 0.35).addScaledVector(radial, -0.2).normalize();
    const fingers = front.clone().addScaledVector(up, 0.25).addScaledVector(radial, 0.2).normalize();
    return { w, at, fingers, palm };
  }
}

/** something for a hand to go to: how much, where, which way the fingers point and which the palm faces, in the world */
interface Aim { w: number; at: THREE.Vector3; fingers: THREE.Vector3; palm: THREE.Vector3 }
/** and what that makes of the hand: where the wrist goes, how it's turned, how its fingers are */
interface Target { w: number; wrist: THREE.Vector3; turn: THREE.Quaternion; angles: HandAngles; /** 0 … 1: in the air, so the hand may go with its forearm */ free?: number }
const FINGERS_NOW: HandAngles = new Float32Array(ANGLES);
const RIM_M = new THREE.Matrix4(), GO = new THREE.Vector3(), OUT = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
const NEAR: HandHold = { angle: NEAR_SIDE, lift: 0, grip: 1, rest: 0 };
/** the first finger out to press something, the others folded out of its way */
const POINT: HandAngles = Float32Array.from([14, 16, 8, 62, 78, 40, 68, 80, 42, 70, 76, 40, 10, 24, 30, 0, 0, 0, 0, 18, 15], d => (d * Math.PI) / 180);

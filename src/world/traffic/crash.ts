import type JoltNS from "jolt-physics/wasm-compat";
import { LAYER_STOOD, LAYER_TRAFFIC, LAYER_VEHICLE, STOOD, LAYER_WHEEL, type Body, type PhysicsWorld, type Q4, type V3 } from "../../engine/physics/PhysicsWorld";
import type { TyreContact } from "../../engine/vehicle/Vehicle";

/**
 * Crashes: a road vehicle that isn't the one being driven, as a body with its real weight.
 *
 * While it drives (or stands parked) it is a dynamic body that follows where its driver takes it:
 * its velocity is set each frame to carry it to its next pose, with no gravity and nothing under it
 * (the traffic's own rules keep it on the road and apart from the rest of the traffic). Because it is
 * dynamic, with its mass and inertia, whatever runs into it (the player's car, a wreck sliding across
 * the road, a ragdoll) exchanges momentum with it as two real bodies would: a 1.5 t saloon nudged by a
 * 2.6 t SUV is shoved, a 12 t bus barely moves. Its velocity then isn't what it was told any more:
 * that is the crash (`hit`).
 *
 * From then on it is a wreck (`wreck`): gravity on, its own light vehicle model under it — four
 * wheels, each a ray down to the ground, sprung and damped; rolling along the way it's pointing with
 * a little rolling resistance; gripping sideways, but sliding past a slip angle of a few degrees
 * (the grip falling to what a sliding tyre has); the brakes on once the driver reacts (`brake`). It
 * meets the static world and every other vehicle (another driving car it slides into crashes too).
 *
 * No three.js here. Sizes come through `CarBody` (length, width, height, and if known the mass and a
 * category), so any vehicle model will do: the mass defaults by category, or by size.
 */

/** A vehicle as crashes see it: its outside size (m), and if known its mass (kg) and kind. */
export interface CarBody {
  length: number;
  width: number;
  height: number;
  mass?: number;
  /** "sedan", "suv", "pickup", "van", "bus", "truck", "scooter"… (or a name that says it) */
  category?: string;
  name?: string;
}

/** The shape classes, each with its typical make-up (the body's outline, weight, grip). */
export type Shape = "car" | "suv" | "pickup" | "van" | "bus" | "truck" | "bike";

interface ShapeData {
  /** kg per m³ of its outside box (a saloon's 1,500 kg in 4.9 × 1.85 × 1.45 m is about 115) */
  density: number;
  /** ground clearance, and the waist (where the cabin starts) as a share of its height */
  clearance: number;
  belt: number;
  /** the cabin's length (share of the whole) and its middle (share forward of the middle; − behind) */
  cabin: number;
  cabinAt: number;
  /** the centre of mass over the ground, a share of its height */
  com: number;
  /** the wheels: how far in from each end (share of the length), and the tyres' best grip */
  overhang: number;
  grip: number;
}

const SHAPES: Record<Shape, ShapeData> = {
  car: { density: 118, clearance: 0.15, belt: 0.58, cabin: 0.5, cabinAt: -0.04, com: 0.37, overhang: 0.2, grip: 1.0 },
  suv: { density: 136, clearance: 0.22, belt: 0.55, cabin: 0.66, cabinAt: -0.07, com: 0.37, overhang: 0.18, grip: 0.95 },
  pickup: { density: 120, clearance: 0.24, belt: 0.55, cabin: 0.4, cabinAt: 0.08, com: 0.35, overhang: 0.17, grip: 0.95 },
  van: { density: 140, clearance: 0.18, belt: 1, cabin: 1, cabinAt: 0, com: 0.38, overhang: 0.17, grip: 0.92 },
  bus: { density: 120, clearance: 0.28, belt: 1, cabin: 1, cabinAt: 0, com: 0.33, overhang: 0.2, grip: 0.8 },
  truck: { density: 190, clearance: 0.3, belt: 0.48, cabin: 0.3, cabinAt: 0.34, com: 0.36, overhang: 0.14, grip: 0.8 },
  bike: { density: 110, clearance: 0.2, belt: 1, cabin: 1, cabinAt: 0, com: 0.42, overhang: 0.24, grip: 1.0 },
};

/** typical masses by category, kg (with a driver) */
export const CATEGORY_MASS: Record<string, number> = {
  hatchback: 1250, compact: 1300, sedan: 1500, saloon: 1500, taxi: 1500, car: 1500, coupe: 1550, sports: 1550, muscle: 1750, wagon: 1650,
  suv: 2600, crossover: 1900, jeep: 2200, "4x4": 2400, pickup: 2200, van: 2300, minivan: 2100, minibus: 3500, ambulance: 3500, police: 1750,
  bus: 12000, coach: 13500, truck: 9000, lorry: 10000, tanker: 14000, flatbed: 7500, scooter: 250, motorbike: 260, motorcycle: 260, bike: 250, quad: 360, buggy: 820,
};

/** Which shape class a category (or name) is. */
export function shapeOf(b: CarBody): Shape {
  const k = `${b.category ?? ""} ${b.name ?? ""}`.toLowerCase();
  if (/scooter|motor|bike|moped|quad/.test(k) || b.width < 1.2) return "bike";
  if (/bus|coach/.test(k) && !/minibus/.test(k)) return "bus";
  if (/truck|lorry|tanker|flatbed|tractor|dump|semi|trailer/.test(k) && !/pickup|cyber/.test(k)) return "truck";
  if (/pickup|ute|cyber|tundra|hilux/.test(k)) return "pickup";
  if (/van|minibus|ambulance/.test(k)) return "van";
  if (/suv|jeep|4x4|crossover|land ?cruiser|lc300|qx80|lx|patrol|tahoe|g ?class|buggy/.test(k)) return "suv";
  if (/sedan|saloon|taxi|hatch|coupe|sport|car|wagon|police|muscle/.test(k)) return "car";
  // (none said: by its size)
  if (b.length > 9 && b.height > 2.6) return "bus";
  if (b.length > 6.5) return "truck";
  if (b.height > 2.1) return "van";
  return b.height > 1.65 ? "suv" : "car";
}

/** Its mass, kg: as given, or its category's, or from its size and shape. */
export function massOf(b: CarBody): number {
  if (b.mass && b.mass > 0) return b.mass;
  const k = (b.category ?? b.name ?? "").toLowerCase();
  if (CATEGORY_MASS[k]) return CATEGORY_MASS[k]!;
  return Math.round(b.length * b.width * b.height * SHAPES[shapeOf(b)].density);
}

/** The body as the physics has it: its parts, mass, centre of mass and wheels, all in its own frame (front +z, ground y = 0). */
export interface BodyPlan {
  shape: Shape;
  mass: number;
  length: number;
  width: number;
  height: number;
  /** boxes: full size and middle */
  boxes: { size: V3; at: V3 }[];
  /** the centre of mass */
  com: V3;
  /** where the wheels touch the ground (x across, z along) */
  wheels: { x: number; z: number }[];
  /** the tyres' best grip (× g) */
  grip: number;
}

export function bodyPlan(b: CarBody): BodyPlan {
  const shape = shapeOf(b), d = SHAPES[shape], L = b.length, W = b.width, H = b.height;
  const c = d.clearance, belt = Math.max(c + 0.2, d.belt * H);
  const boxes: { size: V3; at: V3 }[] = [{ size: { x: W, y: belt - c, z: L }, at: { x: 0, y: (c + belt) / 2, z: 0 } }];
  if (belt < H - 0.1) {
    const cl = L * d.cabin, cw = W * (shape === "truck" ? 1 : 0.9);
    boxes.push({ size: { x: cw, y: H - belt, z: cl }, at: { x: 0, y: (belt + H) / 2, z: L * d.cabinAt } });
    // (a truck's load behind its cab: a box most of the way up, a tank or a crate)
    if (shape === "truck") {
      const rear = L * (1 - d.cabin) - 0.3;
      boxes.push({ size: { x: W * 0.96, y: (H - belt) * 0.85, z: rear }, at: { x: 0, y: belt + (H - belt) * 0.425, z: -L / 2 + rear / 2 } });
    }
  }
  const tx = Math.max(0.2, W / 2 - (shape === "bike" ? W / 2 - 0.12 : 0.22)), oz = L / 2 - L * d.overhang;
  return {
    shape, mass: massOf(b), length: L, width: W, height: H, boxes, com: { x: 0, y: H * d.com, z: 0 },
    wheels: [{ x: tx, z: oz }, { x: -tx, z: oz }, { x: tx, z: -oz * 0.95 }, { x: -tx, z: -oz * 0.95 }],
    grip: d.grip,
  };
}

// ---- how hard a hit was, and what the driver does after ----------------------------------------------

/** A crash's strength from the change of velocity it gave (m/s): a touch, a bump, a crash, or a smash. */
export function impactKind(dv: number): "touch" | "bump" | "crash" | "smash" {
  return dv < 1.2 ? "touch" : dv < 4 ? "bump" : dv < 9 ? "crash" : "smash";
}

/** The hardest a body was shaken by a hit (its velocity this far from what it was told) without counting it a crash, m/s. */
export const HIT = 0.7;
/** the game's physics step, s */
const PHYSICS_STEP = 1 / 60;
/** turned further than this at once (cos of half of 0.6 rad), it's put there: the physics turns nothing faster than 47 rad/s */
const TURNED = Math.cos(0.3);

/**
 * What a driver does after a crash (seconds after it): takes their foot off and then brakes hard
 * once they've seen what happened; puts the hazard lights on; sounds the horn (only after a real
 * knock, and only some); gets out to look (some stay in); and the wreck's cleared away after a while.
 */
export interface Reaction {
  brakeAt: number;
  hazardsAt: number;
  /** null: no horn */
  hornAt: number | null;
  hornFor: number;
  /** null: stays in the car */
  outAt: number | null;
  clearAt: number;
}

export function reaction(dv: number, rnd: () => number): Reaction {
  const hard = dv > 4;
  const brakeAt = 0.45 + rnd() * 0.6;
  return {
    brakeAt,
    hazardsAt: brakeAt + 0.8 + rnd() * 1.5,
    hornAt: dv > 1.5 && rnd() < 0.7 ? brakeAt + 0.2 + rnd() * 0.6 : null,
    hornFor: 0.5 + rnd() * (hard ? 1.6 : 0.8),
    outAt: rnd() < (hard ? 0.85 : 0.55) ? 4 + rnd() * 4 : null,
    clearAt: 70 + rnd() * 40,
  };
}

// ---- the body -------------------------------------------------------------------------------------

/** a point of a body's own frame turned by q (into out) */
function turn(q: Q4, x: number, y: number, z: number, out: V3): V3 {
  const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
  out.x = x + q.w * tx + (q.y * tz - q.z * ty);
  out.y = y + q.w * ty + (q.z * tx - q.x * tz);
  out.z = z + q.w * tz + (q.x * ty - q.y * tx);
  return out;
}

/**
 * A road vehicle's body: driven by its velocity (`follow`), until something knocks it off what it
 * was told (`hit`); then a wreck on its own wheels (`wreck`).
 */
export class CrashCar {
  readonly body: Body;
  readonly plan: BodyPlan;
  /** "puppet": driven along; "wreck": loose, on its own wheels */
  mode: "puppet" | "wreck" = "puppet";
  /** 0 … 1: the brakes (a wreck's driver's foot) */
  brake = 0;
  /** the most it was knocked off what it was told (m/s at its ends), since last asked (`hit`) */
  private knock = 0;
  private readonly cmd = { vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 };
  private told = false;
  private readonly J;
  private readonly pos: V3 = { x: 0, y: 0, z: 0 };
  private readonly rot: Q4 = { x: 0, y: 0, z: 0, w: 1 };
  private readonly v: V3 = { x: 0, y: 0, z: 0 };
  private readonly w: V3 = { x: 0, y: 0, z: 0 };
  private readonly t: V3 = { x: 0, y: 0, z: 0 };
  private readonly comW: V3 = { x: 0, y: 0, z: 0 };
  private readonly at: JoltNS.RVec3;
  private readonly f: JoltNS.Vec3;
  private readonly ray: JoltNS.RRayCast;
  private readonly raySettings: JoltNS.RayCastSettings;
  private readonly hitC: JoltNS.CastRayClosestHitCollisionCollector;
  private readonly bp: JoltNS.DefaultBroadPhaseLayerFilter;
  private readonly obj: JoltNS.DefaultObjectLayerFilter;
  private readonly bodyFilter: JoltNS.BodyFilter;
  private readonly shapeFilter: JoltNS.ShapeFilter;
  /** each wheel's spring compression last step (m), and whether it's sliding */
  private readonly squash: number[] = [0, 0, 0, 0];
  private readonly sliding: boolean[] = [false, false, false, false];
  /** where each wheel touches (x, y, z) and how fast its tread's sliding over the ground there, m/s (−1: it's off it) */
  private readonly touch = new Float64Array(16);
  /** a wreck come to rest, or nearly: people on foot can't push it */
  private stood = false;
  private stopStep: (() => void) | null = null;
  private disposed = false;
  /** wheels on the ground (last step), and seconds with none */
  grounded = 0;
  airborne = 0;
  /** the spring: static sag (m) and the rest of the wheel model's constants */
  private readonly k: number;
  private readonly c: number;
  private readonly top = 0.5;
  private readonly sag = 0.07;

  constructor(private readonly world: PhysicsWorld, b: CarBody, pos: V3, rot: Q4, layer = LAYER_TRAFFIC) {
    const J = (this.J = world.J);
    const plan = (this.plan = bodyPlan(b));
    const settings = new J.StaticCompoundShapeSettings();
    const half = new J.Vec3(), at = new J.Vec3(), q = new J.Quat(0, 0, 0, 1);
    let vol = 0, cy = 0, cz = 0;
    for (const bx of plan.boxes) {
      half.Set(bx.size.x / 2, bx.size.y / 2, bx.size.z / 2);
      const s = new J.BoxShape(half, Math.min(0.05, bx.size.y / 4));
      at.Set(bx.at.x, bx.at.y, bx.at.z);
      settings.AddShapeShape(at, q, s, 0);
      const v = bx.size.x * bx.size.y * bx.size.z;
      vol += v; cy += bx.at.y * v; cz += bx.at.z * v;
    }
    // its weight low and in the middle, wherever the boxes put it
    const drop = new J.Vec3(0, plan.com.y - cy / vol, plan.com.z - cz / vol);
    const low = new J.OffsetCenterOfMassShapeSettings(drop, settings);
    const made = low.Create();
    if (made.HasError()) throw new Error(`crash car: ${made.GetError().c_str()}`);
    const shape = made.Get();
    shape.AddRef();
    J.destroy(made); J.destroy(low); J.destroy(drop); J.destroy(half); J.destroy(at); J.destroy(q);
    this.body = world.addShape(shape, pos, {
      motion: "dynamic", mass: plan.mass, friction: 0.4, restitution: 0.12, layer, rotation: rot, fast: true, sleep: false,
      damping: { linear: 0, angular: 0 },
    });
    shape.Release();
    world.setGravityFactor(this.body, 0);
    const kw = (plan.mass * world.gravity) / 4 / this.sag;
    this.k = kw;
    // (damped at 0.35 of critical, each corner a quarter of the weight)
    this.c = 2 * 0.35 * Math.sqrt(kw * plan.mass / 4);
    this.at = new J.RVec3(0, 0, 0);
    this.f = new J.Vec3(0, 0, 0);
    this.ray = new J.RRayCast();
    this.raySettings = new J.RayCastSettings();
    this.hitC = new J.CastRayClosestHitCollisionCollector();
    this.bp = new J.DefaultBroadPhaseLayerFilter(world.jolt.GetObjectVsBroadPhaseLayerFilter(), LAYER_WHEEL);
    this.obj = new J.DefaultObjectLayerFilter(world.jolt.GetObjectLayerPairFilter(), LAYER_WHEEL);
    this.bodyFilter = new J.BodyFilter();
    this.shapeFilter = new J.ShapeFilter();
  }

  /** Where it is (its origin: the ground under its middle) and how it's turned. */
  read(pos: V3, rot: Q4): void {
    this.world.read(this.body, pos, rot);
  }

  /** Its velocity, m/s. */
  velocity(out: V3): V3 {
    return this.world.velocity(this.body, out);
  }

  /**
   * Carry it to `pos`, turned `rot`, over the next `dt` seconds (a puppet only). Far off (more than
   * `snap` m: a jump of the traffic's own), or turned round at a stroke, it's put there at once. A
   * frame shorter than a physics step (a 120 Hz screen, or one straight after a hitch) still moves it
   * a whole step when one comes, so it's never told to go faster than gets it there in that.
   */
  follow(pos: V3, rot: Q4, dt: number, snap = 3): void {
    if (this.mode !== "puppet" || dt <= 0) return;
    dt = Math.max(dt, PHYSICS_STEP);
    this.measure();
    const p = this.pos, q = this.rot;
    this.world.read(this.body, p, q);
    const same = Math.abs(rot.x * q.x + rot.y * q.y + rot.z * q.z + rot.w * q.w);
    if ((pos.x - p.x) ** 2 + (pos.y - p.y) ** 2 + (pos.z - p.z) ** 2 > snap * snap || same < TURNED) {
      this.world.teleport(this.body, pos, rot);
      this.cmd.vx = this.cmd.vy = this.cmd.vz = this.cmd.wx = this.cmd.wy = this.cmd.wz = 0;
      this.told = false;
      return;
    }
    // the turn from now to then (rot × conj(q)), as an axis and angle over dt
    let dx = rot.w * -q.x + rot.x * q.w + rot.y * -q.z - rot.z * -q.y;
    let dy = rot.w * -q.y - rot.x * -q.z + rot.y * q.w + rot.z * -q.x;
    let dz = rot.w * -q.z + rot.x * -q.y - rot.y * -q.x + rot.z * q.w;
    let dw = rot.w * q.w - rot.x * -q.x - rot.y * -q.y - rot.z * -q.z;
    if (dw < 0) { dx = -dx; dy = -dy; dz = -dz; dw = -dw; }
    const s = Math.hypot(dx, dy, dz), angle = 2 * Math.atan2(s, dw), k = s > 1e-9 ? angle / s / dt : 2 / dt;
    const c = this.cmd;
    c.wx = dx * k; c.wy = dy * k; c.wz = dz * k;
    // (the centre of mass moves as the origin does, plus its swing about it: ω × its offset)
    const com = turn(q, this.plan.com.x, this.plan.com.y, this.plan.com.z, this.comW);
    c.vx = (pos.x - p.x) / dt + (c.wy * com.z - c.wz * com.y);
    c.vy = (pos.y - p.y) / dt + (c.wz * com.x - c.wx * com.z);
    c.vz = (pos.z - p.z) / dt + (c.wx * com.y - c.wy * com.x);
    this.world.setVelocity(this.body, { x: c.vx, y: c.vy, z: c.vz }, { x: c.wx, y: c.wy, z: c.wz });
    this.told = true;
  }

  /** (how far its velocity is from what it was told: m/s, at its ends) */
  private measure(): void {
    if (!this.told) return;
    const v = this.world.velocity(this.body, this.v), w = this.world.spin(this.body, this.w), c = this.cmd;
    const dv = Math.hypot(v.x - c.vx, v.y - c.vy, v.z - c.vz) + Math.hypot(w.x - c.wx, w.y - c.wy, w.z - c.wz) * this.plan.length / 2;
    this.knock = Math.max(this.knock, dv);
  }

  /** How hard it's been knocked off where it was going since last asked (m/s; past `HIT` it's a crash), and forget it. */
  hit(): number {
    if (this.mode === "puppet") this.measure();
    const k = this.knock;
    this.knock = 0;
    return k;
  }

  /** It's crashed: loose from now on, with gravity, on its own wheels. */
  wreck(): void {
    if (this.mode === "wreck") return;
    this.mode = "wreck";
    this.world.setGravityFactor(this.body, 1);
    this.world.setDamping(this.body, 0.02, 0.25);
    this.world.setLayer(this.body, LAYER_VEHICLE);
    this.stood = false;
    this.world.bodies.ActivateBody(this.body.GetID());
    // (where its springs are now: as if standing)
    for (let i = 0; i < 4; i++) this.squash[i] = this.sag;
    this.stopStep = this.world.onStep(dt => this.wheels(dt));
  }

  /**
   * The wheels, after each physics step, for the next: each a ray down from over where it touches,
   * its spring and damper pushing up; its tyre rolling on along the way it points (rolling
   * resistance, and the brakes), gripping sideways up to a few degrees of slip, then sliding.
   */
  private wheels(dt: number): void {
    const body = this.body;
    if (!body.IsActive()) { this.grounded = 4; return; }
    const p = this.pos, q = this.rot, plan = this.plan;
    this.world.read(body, p, q);
    const v = this.world.velocity(body, this.v), w = this.world.spin(body, this.w);
    const stood = v.x * v.x + v.y * v.y + v.z * v.z < STOOD * STOOD;
    if (stood !== this.stood) { this.stood = stood; this.world.setLayer(body, stood ? LAYER_STOOD : LAYER_VEHICLE); }
    const com = body.GetCenterOfMassPosition(), cx = com.GetX(), cy = com.GetY(), cz = com.GetZ();
    const up = turn(q, 0, 1, 0, this.t);
    const ux = up.x, uy = up.y, uz = up.z;
    // its nose along the ground, and its side
    const nose = turn(q, 0, 0, 1, this.comW);
    let fx = nose.x, fz = nose.z;
    const fl = Math.hypot(fx, fz);
    const upright = uy > 0.45 && fl > 0.2;
    if (fl > 1e-6) { fx /= fl; fz /= fl; }
    const sx = fz, sz = -fx;
    const mw = plan.mass / 4, n = plan.wheels.length;
    let on = 0;
    for (let i = 0; i < n; i++) {
      const wh = plan.wheels[i]!;
      // (from over the wheel, `top` up its own frame, straight down)
      const ox = wh.x, oz = wh.z;
      const ax = p.x + turn(q, ox, this.top, oz, this.t).x, ay = p.y + this.t.y, az = p.z + this.t.z;
      const far = this.top + this.sag + 0.12;
      this.ray.mOrigin.Set(ax, ay, az);
      this.ray.mDirection.Set(0, -far, 0);
      this.hitC.Reset();
      this.world.system.GetNarrowPhaseQuery().CastRay(this.ray, this.raySettings, this.hitC, this.bp, this.obj, this.bodyFilter, this.shapeFilter);
      if (!this.hitC.HadHit() || !upright) { this.squash[i] = 0; this.sliding[i] = false; this.touch[i * 4 + 3] = -1; continue; }
      on++;
      const d = this.hitC.mHit.mFraction * far;
      // the spring (its compression from hanging free) and damper
      const x = this.top + this.sag - d, xv = (x - this.squash[i]!) / dt;
      this.squash[i] = x;
      let fn = this.k * x + this.c * xv;
      // (and its bump stop, deep in its travel)
      if (x > this.sag + 0.12) fn += this.k * 8 * (x - this.sag - 0.12);
      if (fn < 0) fn = 0;
      // where it touches, and how fast that point of the body's moving
      const px = ax, py = ay - d, pz = az;
      const rx = px - cx, ry = py - cy, rz = pz - cz;
      const vx = v.x + (w.y * rz - w.z * ry), vz = v.z + (w.x * ry - w.y * rx);
      const along = vx * fx + vz * fz, across = vx * sx + vz * sz;
      // grip: up to its best, sliding past a few degrees of slip (a sliding tyre has about 3/4 of it), with
      // some hysteresis; a braked wheel's grip shared with its braking
      const slip = Math.atan2(Math.abs(across), Math.abs(along) + 0.6);
      const slide = this.sliding[i] ? slip > 0.1 : slip > 0.16;
      this.sliding[i] = slide;
      // (its wheels roll on, braked or not, unless they're going sideways)
      this.touch[i * 4] = px; this.touch[i * 4 + 1] = py; this.touch[i * 4 + 2] = pz; this.touch[i * 4 + 3] = slide ? Math.abs(across) : 0;
      const mu = plan.grip * (slide ? 0.72 : 1);
      // (sideways: as much as it takes to stop it sliding, up to its grip)
      let lat = -across * mw / dt * 0.5;
      // (along: rolling resistance, and the brakes, never more than stops it)
      const roll = 0.015 + this.brake * 0.85 * mu;
      let lon = -Math.sign(along) * Math.min(roll * fn, Math.abs(along) * mw / dt * 0.5);
      const most = mu * fn, total = Math.hypot(lat, lon);
      if (total > most) { lat *= most / total; lon *= most / total; }
      const Fx = ux * fn + fx * lon + sx * lat, Fy = uy * fn, Fz = uz * fn + fz * lon + sz * lat;
      this.f.Set(Fx, Fy, Fz);
      this.at.Set(px, py, pz);
      body.AddForce(this.f, this.at);
    }
    this.grounded = on;
    this.airborne = on ? 0 : this.airborne + dt;
  }

  /** A wreck's tyre on the ground (as Vehicle.contact tells a driven one's): false if it's off it. */
  contact(i: number, out: TyreContact): boolean {
    const t = this.touch, on = this.mode === "wreck" && t[i * 4 + 3]! >= 0 && this.grounded > 0;
    out.on = on;
    if (!on) return false;
    out.x = t[i * 4]!; out.y = t[i * 4 + 1]!; out.z = t[i * 4 + 2]!;
    out.nx = 0; out.ny = 1; out.nz = 0;
    out.slide = t[i * 4 + 3]!; out.use = this.sliding[i] ? 1.5 : 0.5; out.abs = this.brake; out.load = (this.plan.mass * 9.81) / 4;
    return true;
  }

  /** How far a wreck's wheel is up (+) or down on its springs from standing, m. */
  wheelUp(i: number): number {
    return this.mode === "wreck" ? Math.max(-0.07, Math.min(0.09, (this.squash[i] ?? this.sag) - this.sag)) : 0;
  }

  /** Is it settled (a wreck that's stopped)? */
  get still(): boolean {
    if (!this.body.IsActive()) return true;
    const v = this.world.velocity(this.body, this.v);
    return Math.hypot(v.x, v.y, v.z) < 0.15;
  }

  /** Its speed, m/s. */
  get speed(): number {
    const v = this.world.velocity(this.body, this.v);
    return Math.hypot(v.x, v.y, v.z);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopStep?.();
    this.world.remove(this.body);
    const J = this.J;
    for (const o of [this.at, this.f, this.ray, this.raySettings, this.hitC, this.bp, this.obj, this.bodyFilter, this.shapeFilter]) J.destroy(o);
  }
}

/** a vehicle's turn (quaternion) from its heading (hx, hz: a unit vector on the ground) and its climb (rise per metre forward) */
export function headingRot(hx: number, hz: number, slope: number, out: Q4): Q4 {
  const yaw = Math.atan2(hx, hz), pitch = -Math.atan(slope);
  const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(pitch / 2), sp = Math.sin(pitch / 2);
  // (yaw about y, then pitch about its own x)
  out.x = cy * sp; out.y = sy * cp; out.z = -sy * sp; out.w = cy * cp;
  return out;
}

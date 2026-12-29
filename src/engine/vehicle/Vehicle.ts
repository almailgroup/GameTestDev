import type JoltNS from "jolt-physics/wasm-compat";
import { LAYER_STOOD, LAYER_VEHICLE, STOOD, LAYER_WHEEL, type Body, type PhysicsWorld, type Q4, type V3 } from "../physics/PhysicsWorld";
import { gearbox, shiftGears, type DriverInput } from "./logic";
import { type DriveSpec } from "./specs";
import { compressionFor, corner, damperForce, damperSlope0, tyreSquash, TYRE_DAMPING, type Axle, type CornerState } from "./suspension";
import { limits, loadShare, onGround, TYRES, type Ground, type Limits, type Tyre } from "./tyres";

/**
 * A vehicle being driven, in the physics world: Jolt's own wheeled vehicle (a VehicleConstraint
 * with a WheeledVehicleController) on a body shaped like the vehicle. Each wheel feels for the ground
 * with a cylinder cast against the static world (the country's height field, the city's ground and
 * kerbs, the causeway's deck, buildings' boxes), sprung on its suspension, with an engine, gears and
 * differentials driving them; the body itself bumps into walls, barriers, other vehicles, loose
 * things and people.
 *
 * - The engine has a torque curve and answers the pedal as quickly as its kind does (a turbo builds,
 *   a motor's all there), through a torque converter that multiplies it off the line; the automatic
 *   gearbox real ratios (changing up near the top of the revs, down low, and not hunting: it waits
 *   between changes) and its own quickness; each differential open, limited-slip or locked, and the
 *   engine's share between the axles the real one's.
 * - Tyres (tyres.ts): by their kind, on what each wheel's standing on (`ground`), dry or wet: grip
 *   rises with slip to a peak and falls off past it, and what a tyre spends braking or driving it
 *   hasn't left for cornering (so power swings a rear-driven tail out, and a locked or spinning
 *   wheel slides sideways, as a handbrake turn needs). Rolling, they don't slip: how much each one
 *   really is sliding is there to ask (`contact`), for its marks, its smoke and its squeal.
 * - ABS holds each wheel's brake at what its tyre can take; traction control eases the throttle off
 *   a spinning wheel; stability control catches a tail that's stepped out further than the car's
 *   makers let it. Air drag, the tyres' rolling and soft ground slow it.
 * - Steering: the inside front wheel turned more than the outside one, the back ones too on a car
 *   that steers them; a vague one answers late, and every one gives a little as it corners.
 * - The suspension (suspension.ts, docs/suspension.md) is worked out here every step, wheel by
 *   wheel, from real-world data: springs tuned to ride frequencies (progressive leaves on a
 *   pickup's back), the tyre's give in series, foam bump stops, digressive dampers stiffer in
 *   rebound than in bump, anti-roll bars, and the tyres' forces reaching the body at the roll
 *   centre (which also gives it its anti-dive and anti-squat). Each wheel's force, its stiffness
 *   and its damping just there go to Jolt's spring for the step, which Jolt solves implicitly.
 *
 * Its own frame is the model's: front +z, wheels on y = 0 at rest, +x its left. No three.js here.
 */
export class Vehicle {
  readonly body: Body;
  private readonly J;
  private readonly constraint: JoltNS.VehicleConstraint;
  private readonly controller: JoltNS.WheeledVehicleController;
  private readonly diffs: JoltNS.ArrayVehicleDifferentialSettings;
  private readonly tester: JoltNS.VehicleCollisionTester;
  private readonly listener: JoltNS.VehicleConstraintStepListener;
  private readonly tyres: JoltNS.WheeledVehicleControllerCallbacksJS;
  private readonly wheelsWV: JoltNS.WheelWV[] = [];
  private readonly wheelSettings: JoltNS.WheelSettingsWV[] = [];
  /** per wheel: the share of its brake ABS lets through now */
  private readonly abs: number[] = [];
  /** the share of the throttle traction control lets through now */
  private tc = 1;
  /** the driven wheels' slip, smoothed */
  private spin = 0;
  private stood = true;
  private readonly box = gearbox();
  /** the clutch's hold, N·m for each rad/s the engine's ahead; the tyres' bite under power, × their grip (`kind.bite`) */
  private clutch = 14;
  private bite = 1;
  private readonly kind: Tyre;
  /** the engine's answer to the pedal so far (it builds: `spec.lag`) */
  private push = 0;
  /** the steering as the road wheels have it (rad: a vague one's lags), what cornering takes off it, and its wander's clock */
  private steered = 0;
  private yield = 0;
  private clock = 0;
  /** what each wheel's on (asked of `ground` in turn), and its tyre's grip there now: along, across, its rolling resistance */
  private readonly tyreState: TyreState[] = [];
  /** the steps taken (each wheel's limits are worked out once a step) */
  private steps = 0;
  private readonly lim: Limits = { long: 0, lat: 0, slip: 0 };
  /**
   * What's under a point (world x, z; `y` the height there): asked about each wheel a few times a
   * second. None: tarmac everywhere.
   */
  ground: ((x: number, y: number, z: number) => Ground) | null = null;
  /** 0 dry … 1 soaked */
  wet = 0;
  /** the hanging point of each wheel's suspension above the model's ground, m */
  private readonly hang: number[] = [];
  /** each wheel's axle, the wheel across from it, and its suspension's state (see `suspension`) */
  private readonly axleOf: Axle[] = [];
  private readonly across: number[] = [];
  private readonly corners: (CornerState & { X: number; v: number; damper: number; contact: boolean })[] = [];
  private readonly callbacks: JoltNS.VehicleConstraintCallbacksJS;
  private disposed = false;
  private readonly v = { x: 0, y: 0, z: 0 };
  private readonly q = { x: 0, y: 0, z: 0, w: 1 };
  /** what it was last told (kept, to keep the body awake while anything's pressed) */
  private last: DriverInput = { forward: 0, right: 0, brake: 0, handBrake: 1 };

  /** `rot`: turned so (standing on a slope), rather than upright facing `yaw` */
  constructor(private readonly world: PhysicsWorld, readonly spec: DriveSpec, at: V3, yaw: number, rot: Q4 | null = null) {
    const J = (this.J = world.J);
    const s = spec;
    this.at = new J.RVec3(0, 0, 0);
    this.dir = new J.Vec3(0, 0, 0);
    // the body: a box from its underside to its roof, its weight carried low
    const half = new J.Vec3(s.width / 2, (s.top - s.bottom) / 2, s.length / 2);
    const box = new J.BoxShapeSettings(half, 0.05);
    const centre = new J.Vec3(0, (s.top + s.bottom) / 2, s.mid);
    const moved = new J.RotatedTranslatedShapeSettings(centre, J.Quat.prototype.sIdentity(), box);
    const drop = new J.Vec3(0, s.massY - (s.top + s.bottom) / 2, s.massZ - s.mid);
    const low = new J.OffsetCenterOfMassShapeSettings(drop, moved);
    const made = low.Create();
    if (made.HasError()) throw new Error(`vehicle: ${made.GetError().c_str()}`);
    const shape = made.Get();
    shape.AddRef();
    J.destroy(made); J.destroy(low); J.destroy(drop); J.destroy(centre); J.destroy(half);
    this.body = world.addShape(shape, at, {
      motion: "dynamic", mass: s.mass, friction: 0.3, restitution: 0.08, layer: LAYER_STOOD, fast: true,
      // (air drag is its own force, in `input`: only a little damping, for steadiness)
      damping: { linear: 0.0005, angular: 0.12 }, rotation: rot ? { x: rot.x, y: rot.y, z: rot.z, w: rot.w } : { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
    });
    shape.Release();

    // the wheels, the engine and the gears
    const vs = new J.VehicleConstraintSettings();
    vs.mUp.Set(0, 1, 0);
    vs.mForward.Set(0, 0, 1);
    // (it can tip a long way, but not right over: on its side, it's put back on its wheels)
    vs.mMaxPitchRollAngle = Math.PI / 3;
    const cs = new J.WheeledVehicleControllerSettings();
    const e = cs.mEngine;
    e.mMaxTorque = s.torque;
    e.mMaxRPM = s.rpm;
    e.mMinRPM = s.idle;
    e.mInertia = s.engineInertia;
    e.mAngularDamping = 0.2;
    grip(e.mNormalizedTorque, s.curve);
    const t = cs.mTransmission;
    t.mGearRatios.clear();
    for (const g of s.gears) t.mGearRatios.push_back(g);
    t.mReverseGearRatios.clear();
    t.mReverseGearRatios.push_back(s.reverse);
    t.mShiftUpRPM = s.shiftUp;
    t.mShiftDownRPM = s.shiftDown;
    // (changed here, not by Jolt: see `shiftGears`)
    t.mMode = J.ETransmissionMode_Manual;
    t.mClutchStrength = 14;
    // (Jolt's clutch pushes by how far the engine's ahead of the gearbox: a big engine's wants more hold)
    t.mClutchStrength = this.clutch = Math.max(14, s.torque / 45);
    cs.mDifferentialLimitedSlipRatio = s.lsd.centre;
    vs.mController = cs;
    vs.mWheels.clear();
    this.kind = TYRES[s.tyre];
    // (each axle's wheels where its two are on average: a model's may be a centimetre or two out, and the car would pull)
    const wide = { front: mean(s, true, w => Math.abs(w.x)), back: mean(s, false, w => Math.abs(w.x)) }, along = { front: mean(s, true, w => w.z), back: mean(s, false, w => w.z) };
    for (const w of s.wheels) {
      const wx = Math.sign(w.x) * (w.front ? wide.front : wide.back), wz = w.front ? along.front : along.back;
      const ws = new J.WheelSettingsWV();
      const a = w.front ? s.suspension.front : s.suspension.rear;
      // hung so that, at rest on flat ground, the wheel's bottom is the model's y = 0
      const rest = a.max - compressionFor(a, a.corner * world.gravity);
      ws.mPosition.Set(wx, w.radius + rest, wz);
      this.hang.push(w.radius + rest);
      this.axleOf.push(a);
      // (its partner across the axle: the same z, the other side)
      this.across.push(s.wheels.findIndex(o => o !== w && o.front === w.front));
      this.corners.push({ x: a.droop, f: a.load, k: a.spring, share: 1, X: 0, v: 0, damper: 0, contact: false });
      ws.mRadius = w.radius;
      ws.mWidth = w.width;
      ws.mSuspensionMinLength = a.min;
      ws.mSuspensionMaxLength = a.max;
      // (stiffness and damping are set every step, from the suspension's state: see `suspend`)
      ws.mSuspensionSpring.mMode = J.ESpringMode_StiffnessAndDamping;
      ws.mSuspensionSpring.mStiffness = a.ride;
      ws.mSuspensionSpring.mDamping = a.critical * 0.4;
      // the tyres' forces reach the body where the suspension's geometry takes them (Jolt has the
      // one point for all of them): at the height that gives its anti-dive and anti-squat; the
      // sideways ones are moved on to the roll centre's height by a torque (see `suspend`)
      ws.mEnableSuspensionForcePoint = true;
      ws.mSuspensionForcePoint.Set(wx, a.anti * s.massY, wz);
      ws.mMaxSteerAngle = w.front ? s.steer : s.rearSteer;
      ws.mMaxBrakeTorque = brakeOf(s, w.front);
      ws.mMaxHandBrakeTorque = w.front ? 0 : s.handbrake;
      ws.mInertia = s.wheelInertia;
      ws.mAngularDamping = 0.03;
      // (the tyres' grip is worked out in `press`: Jolt's own curves only pass the slip on)
      grip(ws.mLongitudinalFriction, [[0, 1], [1, 1]]);
      grip(ws.mLateralFriction, [[0, 1], [90, 1]]);
      vs.mWheels.push_back(ws);
      this.abs.push(0);
      this.tyreState.push({
        ground: "tarmac", grip: 1, roll: this.kind.roll, gx: s.gripLong, gy: s.gripLat[w.front ? 0 : 1], rest: a.load, felt: 1, step: -1, long: 0, lat: 0, usedX: 0, usedY: 0,
        kappa: 0, alpha: 0, slip: 0, slide: 0, load: a.load, squash: tyreSquash(a, a.load), wait: this.tyreState.length * 2, sunk: 0,
      });
    }
    cs.mDifferentials.clear();
    const at4 = (front: boolean, left: boolean) => s.wheels.findIndex(w => w.front === front && w.x > 0 === left);
    const axle = (front: boolean, share: number, lsd: number) => {
      const d = new J.VehicleDifferentialSettings();
      d.mLeftWheel = at4(front, true);
      d.mRightWheel = at4(front, false);
      d.mEngineTorqueRatio = share;
      d.mDifferentialRatio = s.final;
      // (a limited-slip one is worked out after each step: see `tie`)
      d.mLimitedSlipRatio = Math.max(lsd, 6);
      cs.mDifferentials.push_back(d);
      J.destroy(d);
    };
    if (s.split > 0) axle(true, s.split, s.lsd.front);
    if (s.split < 1) axle(false, 1 - s.split, s.lsd.rear);
    // (no Jolt anti-roll bars: the bars are in each wheel's force, see `suspend`)
    vs.mAntiRollBars.clear();
    // (the constraint holds on to the settings it was made from: they're not freed here)
    this.constraint = new J.VehicleConstraint(this.body, vs);
    this.tester = new J.VehicleCollisionTesterCastCylinder(LAYER_WHEEL, 0.05);
    this.constraint.SetVehicleCollisionTester(this.tester);
    world.system.AddConstraint(this.constraint);
    this.listener = new J.VehicleConstraintStepListener(this.constraint);
    world.system.AddStepListener(J.castObject(this.listener, J.PhysicsStepListener));
    this.controller = J.castObject(this.constraint.GetController(), J.WheeledVehicleController);
    this.diffs = this.controller.GetDifferentials();
    for (let i = 0; i < s.wheels.length; i++) {
      const w = J.castObject(this.constraint.GetWheel(i), J.WheelWV);
      this.wheelsWV.push(w);
      this.wheelSettings.push(w.GetSettings());
    }
    // the tyres: the most each can push along and across, worked out once a step (`press`), × its load
    this.tyres = new J.WheeledVehicleControllerCallbacksJS();
    this.tyres.OnTireMaxImpulseCallback = (i: number, out: number, susp: number, _fLong: number, _fLat: number, sLong: number, sLat: number, dt: number) => {
      const r = J.wrapPointer(out, J.TireMaxImpulseCallbackResult), t = this.tyreState[i]!;
      if (t.step !== this.steps) this.press(i, t, susp / Math.max(1e-4, dt), sLong, sLat, dt);
      r.mLongitudinalImpulse = susp * t.long;
      r.mLateralImpulse = susp * t.lat;
    };
    this.tyres.SetWheeledVehicleController(this.controller);
    // the suspension, worked out after the wheels have found the ground and before Jolt solves the step
    this.callbacks = new J.VehicleConstraintCallbacksJS();
    // (the ground's own share is in `press`, by what it is)
    this.callbacks.GetCombinedFriction = (_w: number, _dir: number, friction: number) => friction;
    this.callbacks.OnPreStepCallback = () => {};
    this.callbacks.OnPostCollideCallback = (_v: number, context: number) => { this.steps++; this.suspend(J.wrapPointer(context, J.PhysicsStepListenerContext).mDeltaTime); };
    this.callbacks.OnPostStepCallback = () => { if (this.last.brake > 0 && !this.last.burn) this.unlock(); else if (this.last.burn) this.whirl(); else if (this.last.forward !== 0) this.tie(); };
    this.callbacks.SetVehicleConstraint(this.constraint);
    this.input(this.last);
  }

  /**
   * One tyre for this step: how much it can push along and across, from how fast it's slipping each
   * way (Jolt's slip ratio and angle), the load on it (N; its grip follows the load over a little of
   * its roll, not at once: a kerb's jolt isn't felt), and how much of it was in use the step before.
   */
  private press(i: number, t: TyreState, load: number, slipLong: number, slipLat: number, dt: number): void {
    const w = this.wheelsWV[i]!, v = Math.abs(this.speedNow);
    t.step = this.steps;
    // (its roll centre's part of the weight thrown across goes straight down the suspension's links
    // into the tyres, past the springs Jolt has: on to the outside one, off the inside one)
    // (and what its anti-dive and anti-squat take of the weight thrown along, the same way)
    const real = Math.max(0.03 * t.rest, load + this.linked(i));
    t.felt += (real / t.rest - t.felt) * 0.25;
    t.load = load > 0 ? real : 0;
    const more = load > 1 ? Math.min(3, real / load) : 1, share = loadShare(t.felt, this.kind.load) * t.grip, gx = t.gx * share * (this.last.brake > 0 ? 1 : this.bite), gy = t.gy * share;
    // (slip against a few metres a second at least: at a crawl a ratio says nothing)
    // (in a burnout, from how fast it's turning: over next to no speed a ratio's all noise)
    const s = this.spec.wheels[i]!, burn = !!this.last.burn && s.front !== this.spec.split < 1;
    const along = v * Math.cos(slipLat), rub = burn ? Math.abs(w.GetAngularVelocity() * s.radius - this.forwardSpeed) : Math.abs(slipLong) * Math.max(along, 0.05);
    t.kappa = rub / Math.max(along, 4);
    t.alpha = Math.abs(slipLat);
    const was = Math.max(1, t.load * dt);
    t.usedX = Math.abs(w.GetLongitudinalLambda()) / was / Math.max(0.05, gx);
    t.usedY = Math.abs(w.GetLateralLambda()) / was / Math.max(0.05, gy);
    limits(this.kind, t.ground, gx, gy, t.kappa, t.alpha, v, t.usedX, t.usedY, this.lim);
    t.long = this.lim.long * more; t.lat = this.lim.lat * more; t.slip = this.lim.slip;
    // (a practised hand: some of what it's lost past its best is had back)
    if (this.skill > 0 && t.slip > 1 && !burn) { const k = 1 + this.skill * Math.min(1, t.slip - 1); t.long *= k; t.lat *= k; }
    // (its rubber's melting: it runs on that, and pushes less than the held axle holds)
    // (and holds next to nothing sideways: all its grip's going into the spin)
    if (burn) { const k = Math.min(1, rub / 4); t.long *= 1 - 0.55 * k; t.lat *= 1 - 0.88 * k; }
    // (how fast its tread's really rubbing over the ground, m/s: nothing until it's past its grip)
    t.slide = t.slip > 1 ? Math.hypot(rub, v > 1 ? v * Math.sin(slipLat) : 0) : 0;
  }
  /** 0 … 0.15: how much of its lost grip the driver's skill has back (game/body/skills.ts) */
  skill = 0;
  private speedNow = 0;
  /** the weight each axle's roll centre carries across, N (front, back; + on to the left wheel), and its links along (+ on to a back wheel) */
  private readonly carried: [number, number] = [0, 0];
  private thrown = 0;
  /** what the suspension's links put on a tyre beside its spring, N */
  private linked(i: number): number {
    const w = this.spec.wheels[i]!;
    return this.carried[w.front ? 0 : 1]! * Math.sign(w.x) + (w.front ? -this.thrown : this.thrown);
  }

  /**
   * Each wheel's suspension for this step: where its wheel found the ground gives Jolt's travel `X`;
   * the springs, the tyre and the bar give the force there and its stiffness (suspension.ts), the
   * damper its damping at the speed it's moving; set on Jolt's spring as a stiffness, a damping and
   * a preload (so its force is exactly that), which Jolt then solves implicitly. A wheel in the air
   * hangs at full droop: its bar still pulls that corner of the body down by what it pushes the
   * other wheel with (as a real bar against the top-out stop).
   */
  private suspend(dt: number): void {
    const n = this.wheelsWV.length;
    for (let i = 0; i < n; i++) {
      const c = this.corners[i]!, w = this.wheelsWV[i]!;
      if (!w.HasContact()) { c.contact = false; c.X = 0; c.x = 0; c.f = 0; c.v = 0; c.damper = 0; continue; }
      const a = this.axleOf[i]!, o = this.corners[this.across[i]!]!;
      const X = a.max - w.GetSuspensionLength(), was = c.contact ? c.X : 0;
      // (the other wheel's travel as it was: a wheel in the air hangs at full droop)
      corner(a, X, o.contact ? o.x : 0, c.x, c);
      const v = (X - was) / Math.max(1e-4, dt), vs = v * c.share;
      let fd = damperForce(a, vs, c.x);
      // (a damper can't pull the tyre off the ground harder than the spring pushes it on)
      if (c.f + fd < 0) fd = -c.f;
      const damping = (Math.abs(v) > 1e-4 ? fd / v : damperSlope0(a) * c.share) + TYRE_DAMPING * a.corner;
      c.contact = true; c.X = X; c.v = vs; c.damper = fd;
      const k = Math.max(1000, c.k), sp = this.wheelSettings[i]!;
      sp.mSuspensionSpring.mStiffness = k;
      sp.mSuspensionSpring.mDamping = Math.max(0, damping);
      sp.mSuspensionPreloadLength = c.f / k - X;
      this.tyreState[i]!.squash = tyreSquash(a, Math.max(0.05 * a.load, c.f + this.linked(i)));
    }
    // the tyres' sideways forces (last step's) moved from where Jolt put them up to the roll centre:
    // the torque of the difference
    let tx = 0, ty = 0, tz = 0;
    const up = this.up(), sway = this.sway;
    sway[0] = sway[1] = 0;
    let along = 0;
    for (let i = 0; i < n; i++) {
      const w = this.wheelsWV[i]!, a = this.axleOf[i]!;
      if (!this.corners[i]!.contact) continue;
      const push = w.GetLateralLambda() / Math.max(1e-4, dt), rise = a.rc - a.anti * this.spec.massY, f = push * rise;
      // (Jolt's sideways is to the right: pushed right, the left wheel's the outside one)
      sway[this.spec.wheels[i]!.front ? 0 : 1]! += (push * a.rc) / a.track;
      along += (w.GetLongitudinalLambda() / Math.max(1e-4, dt)) * a.anti;
      if (f === 0) continue;
      const l = w.GetContactLateral(), lx = l.GetX() * f, ly = l.GetY() * f, lz = l.GetZ() * f;
      // (up × force)
      tx += up.y * lz - up.z * ly; ty += up.z * lx - up.x * lz; tz += up.x * ly - up.y * lx;
    }
    for (const k of [0, 1] as const) this.carried[k] += (sway[k] - this.carried[k]) * 0.4;
    this.thrown += ((along * this.spec.massY) / (this.spec.wheels[0]!.z - this.spec.wheels[2]!.z) / 2 - this.thrown) * 0.4;
    if (tx !== 0 || ty !== 0 || tz !== 0) { this.dir.Set(tx, ty, tz); this.body.AddTorque(this.dir); }
    // a bar with one wheel up: the hanging wheel's end pulls its corner of the body down
    for (let i = 0; i < n; i++) {
      const c = this.corners[i]!, o = this.corners[this.across[i]!]!, a = this.axleOf[i]!;
      if (c.contact || !o.contact || a.coupling === 0) continue;
      const pull = a.coupling * o.x, ws = this.spec.wheels[i]!;
      this.local(ws.x, this.hang[i]!, ws.z, this.at);
      this.dir.Set(up.x * pull, up.y * pull, up.z * pull);
      // (pull > 0 pulls it down: against its up)
      this.dir.Set(-this.dir.GetX(), -this.dir.GetY(), -this.dir.GetZ());
      this.body.AddForce(this.dir, this.at);
    }
  }

  private readonly sway: [number, number] = [0, 0];
  private readonly at: JoltNS.RVec3;
  private readonly dir: JoltNS.Vec3;

  /** a point of its own frame, in the world */
  private local(x: number, y: number, z: number, out: JoltNS.RVec3): void {
    const p = this.body.GetPosition(), r = this.body.GetRotation();
    const qx = r.GetX(), qy = r.GetY(), qz = r.GetZ(), qw = r.GetW();
    // (v + 2w(q×v) + 2q×(q×v))
    const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    out.Set(p.GetX() + x + qw * tx + (qy * tz - qz * ty), p.GetY() + y + qw * ty + (qz * tx - qx * tz), p.GetZ() + z + qw * tz + (qx * ty - qy * tx));
  }

  /** its own up, in the world */
  private up(): V3 {
    const r = this.body.GetRotation(), qx = r.GetX(), qy = r.GetY(), qz = r.GetZ(), qw = r.GetW();
    return { x: 2 * (qx * qy - qw * qz), y: 1 - 2 * (qx * qx + qz * qz), z: 2 * (qy * qz + qw * qx) };
  }

  /**
   * How a wheel's suspension is now: its compression from standing (m, + up), how much of its bump
   * travel it's using (0 standing … 1 with the bump stop squashed flat), its push on the ground (N),
   * its damper's speed (m/s, + compressing) and force (N), and whether it's on its bump stop, or in the air.
   */
  suspension(i: number, out: SuspensionState): SuspensionState {
    const c = this.corners[i]!, a = this.axleOf[i]!;
    out.contact = c.contact;
    out.travel = c.contact ? c.x - a.droop : -a.droop;
    out.used = out.travel / (a.bump + a.stop);
    out.force = c.f;
    out.speed = c.v;
    out.damper = c.damper;
    out.stop = c.contact && c.x > a.droop + a.bump;
    return out;
  }

  /**
   * The pedals and the wheel, for the next step (call before each step). ABS, traction and stability
   * control work on what's asked here, and the air's drag and the ground's are pushed on.
   */
  input(d: DriverInput): void {
    this.last = d;
    const s = this.spec, dt = STEP_GUESS, v = this.forwardSpeed, fast = Math.abs(v), W = this.world, n = this.wheelsWV.length;
    const u = W.velocity(this.body, this.v), sp = Math.hypot(u.x, u.y, u.z), turn = W.spin(this.body, this.w);
    this.speedNow = sp;
    // (stopped or creeping, people on foot can't push it)
    if (sp < STOOD !== this.stood) { this.stood = !this.stood; W.setLayer(this.body, this.stood ? LAYER_STOOD : LAYER_VEHICLE); }
    this.surfaces();
    if (!d.burn) this.whirled = 0;
    // how far its nose is from the way it's going (+ nose to its left of it), going forward at some speed
    const q = this.q, lx = 1 - 2 * (q.y * q.y + q.z * q.z), lz = 2 * (q.x * q.z - q.w * q.y), side = u.x * lx + u.z * lz;
    const drift = v > 3 ? -Math.atan2(side, v) : 0;
    this.driftV += (Math.max(-3, Math.min(3, (drift - this.driftWas) / dt)) - this.driftV) * 0.35;
    this.driftWas = drift;
    this.adrift = drift + this.driftV * LEAD * Math.min(1, Math.max(0, (Math.abs(drift) - 0.05) / 0.12));
    // brakes: each wheel's held to what its tyre can take along (its load, its grip here, less what
    // cornering's using): it stops as hard as it can without locking. The handbrake locks the back ones
    const hand = d.handBrake > 0 && fast > 0.5;
    const hold = this.hold, bite = (this.bite = d.forward > 0 ? this.kind.bite : 1);
    // (a burnout: which axle's held; the back one spins wherever it's driven)
    const burn = !!d.burn, held = s.split < 1;
    let rub = 0;
    let slips = 0, driven = 0, most = 0;
    hold[0] = hold[1] = 0;
    for (let i = 0; i < n; i++) {
      const w = this.wheelsWV[i]!, ws = s.wheels[i]!, t = this.tyreState[i]!, contact = w.HasContact();
      let torque = brakeOf(s, ws.front);
      if (burn) {
        if (ws.front === held) torque = Math.max(torque, HELD * s.mass);
        else { torque = 0; rub = Math.max(rub, Math.abs(w.GetAngularVelocity() * ws.radius)); }
        this.abs[i] = 0;
      } else if (d.brake > 0 && fast > 1 && !(hand && !ws.front)) {
        const can = (contact ? t.load : 0) * loadShare(t.felt, this.kind.load) * t.grip * t.gx * Math.sqrt(Math.max(0.1, 1 - Math.min(1, t.usedY) ** 2)) * ws.radius * 0.985;
        // (how hard ABS is working: what's asked over what the tyre has)
        this.abs[i] = contact ? Math.min(1, (torque * d.brake) / Math.max(1, can)) : 0;
        // (Jolt first spends what stops the wheel itself turning; it turns on with the road: see `unlock`)
        torque = (Math.min(torque * d.brake, Math.max(60, can)) + (Math.abs(w.GetAngularVelocity()) * s.wheelInertia) / dt) / d.brake;
      } else this.abs[i] = 0;
      this.wheelSettings[i]!.mMaxBrakeTorque = torque;
      // (how much the driven wheels are spinning: under power, faster than the ground)
      if (d.forward !== 0 && contact && (ws.front ? s.split > 0 : s.split < 1)) { slips += Math.max(0, (Math.sign(d.forward) * (w.GetAngularVelocity() * ws.radius - v)) / Math.max(4, fast)); driven++; }
      // (sand ploughed aside drags the more the faster it's done)
      most += t.roll * t.load * (contact ? (t.ground === "sand" || t.ground === "dune" ? 1 + (fast / 20) ** 2 : 1) : 0);
      if (contact || t.sunk > 0) most += this.sinkIn(i, t, contact, fast, dt) * t.load;
      // (what the axle's tyres can put down)
      if (contact) hold[ws.front ? 0 : 1]! += t.load * loadShare(t.felt, this.kind.load) * t.grip * t.gx * Math.sqrt(Math.max(0.1, 1 - Math.min(1, t.usedY) ** 2)) * ws.radius * bite;
    }
    // traction control: hold the driven wheels near the slip that grips best (more on loose ground,
    // where it digs in; not with the handbrake on: that's wanted), and stability control: off the
    // throttle, and a hand on its yaw, once the tail's out past what this car's lets it
    const loose = this.tyreState[n - 1]!.ground === "tarmac" || this.tyreState[n - 1]!.ground === "paving" ? 1 : 2;
    this.spin += (slips / Math.max(1, driven) - this.spin) * 0.4;
    const out = burn || d.handBrake > 0 ? 0 : Math.max(0, Math.abs(drift) - s.esc);
    if (!burn && d.handBrake === 0 && d.forward !== 0) { const e = TC_SLIP * s.slip * loose - this.spin; this.tc = Math.max(0.45, Math.min(1, this.tc + (e < 0 ? Math.max(-0.12, e * 0.5) : 0.05))); }
    else this.tc = 1;
    if (out > 0 && this.grounded > 1) {
      // (what braking one side's tyres would turn it by: straightening it, against its spin)
      const hold = Math.min(1, out * 5), yaw = Math.sign(-drift) * hold * 0.5 - turn.y * 0.35 * hold;
      this.dir.Set(0, Math.max(-0.5, Math.min(0.5, yaw)) * s.mass * G_YAW, 0);
      this.body.AddTorque(this.dir);
    }
    // (its swing in and out of a bend dies away, as its dampers, its bushes and its tyres' sidewalls see to:
    // held to the bend it settles into it once, and doesn't weave. Not with its driven wheels spinning: that's the tail out on the throttle)
    if (!burn && d.handBrake === 0 && this.grounded > 2 && v > 6) {
      this.dir.Set(0, Math.max(-0.8, Math.min(0.8, -this.driftV * SETTLE * Math.min(1, (v - 6) / 10) * Math.max(0, 1 - this.spin * 4))) * s.mass * G_YAW, 0);
      this.body.AddTorque(this.dir);
    }
    // the engine answers the pedal: at once letting off, in its own time building (a turbo's; a motor's at once)
    const want = d.forward * this.tc * (1 - Math.min(0.75, out * 4)) * (d.forward < 0 ? 0.5 : 1);
    if (want * this.push < 0 || Math.abs(want) <= Math.abs(this.push)) this.push = want;
    else this.push += (want - this.push) * Math.min(1, dt / Math.max(dt, s.lag));
    // (the torque converter: off the line, its engine ahead of its gearbox, the push multiplied)
    const e = this.controller.GetEngine(), rpm = Math.max(1, e.GetCurrentRPM());
    const gear = this.box.gear, ratio = Math.abs((gear > 0 ? s.gears[gear - 1]! : gear < 0 ? s.reverse : 0) * s.final);
    let wr = 0, k = 0;
    for (let i = 0; i < n; i++) if (s.wheels[i]!.front ? s.split > 0 : s.split < 1) { wr += this.wheelsWV[i]!.GetAngularVelocity(); k++; }
    const wheelRpm = ((wr / Math.max(1, k)) * 60) / (2 * Math.PI), radius = s.wheels[0]!.radius, roadRpm = ((v / radius) * 60) / (2 * Math.PI);
    let slipping = 1;
    if (s.stall > 1) {
      const ahead = Math.min(1, (Math.abs(wheelRpm) * ratio) / rpm);
      // (and its engine up towards its stall speed: loosely held, the more so the slower the road)
      const free = ((s.rpm * 0.4 - Math.abs(wheelRpm) * ratio) * Math.PI) / 30;
      e.mMaxTorque = s.torque * (1 + (s.stall - 1) * Math.max(0, 1 - ahead / 0.86)) * (s.launch + (1 - s.launch) * Math.min(1, fast / 24));
      if (free > 1 && d.forward !== 0) slipping = Math.min(1, Math.max(0.12, (Math.abs(this.push) * e.GetTorque(1)) / (this.clutch * free)));
    }
    // (and no more than its tyres can put down, a little over for one that's let spin them: the other
    // half of traction control. A centre differential that locks up sends each axle what it can take)
    let push = this.push;
    if (burn) {
      // steered, its spinning tyres hold nothing sideways: the tail walks round the wheels that are held
      if (this.grounded > 2 && rub > 4) {
        const want = -d.right * 0.85 * (held ? 1 : 0.4);
        this.dir.Set(0, Math.max(-3.2, Math.min(3.2, (want - turn.y) * 6)) * s.mass * G_YAW, 0);
        this.body.AddTorque(this.dir);
      }
    } else if (push !== 0 && d.handBrake === 0 && ratio > 0) {
      const has = e.GetTorque(1) * ratio, over = 0.96 + 0.1 * (s.slip - 0.5) * loose;
      if (s.split > 0 && s.split < 1) {
        const by = hold[0] / Math.max(1, hold[0] + hold[1]), k = s.lsd.centre < 1.1 ? 1 : s.lsd.centre < 2 ? 0.75 : 0.2, f = s.split + (by - s.split) * k;
        const ds = this.diffs;
        ds.at(0).mEngineTorqueRatio = f; ds.at(1).mEngineTorqueRatio = 1 - f;
        push = Math.sign(push) * Math.min(Math.abs(push), (hold[0] * over) / Math.max(1, has * f), (hold[1] * over) / Math.max(1, has * (1 - f)));
      } else push = Math.sign(push) * Math.min(Math.abs(push), (hold[s.split > 0 ? 0 : 1] * over) / Math.max(1, has));
    }
    this.controller.SetDriverInput(push, this.steering(d.right, v, turn.y, dt), d.brake, d.handBrake);
    // the gearbox, by the driven wheels' revs (spinning ones don't change it up early)
    shiftGears(this.box, { forward: d.forward, brake: d.brake, wheelRpm: Math.sign(wheelRpm) * Math.min(Math.abs(wheelRpm), Math.abs(roadRpm) * 1.06 + 25), gears: s.gears, final: s.final, shiftUp: s.shiftUp, shiftDown: s.shiftDown, dt, shift: s.shift });
    // (not driving and slow, or on the handbrake: the engine's let go of the wheels, as an automatic's
    // converter would, so it neither creeps nor turns the held wheels round against each other)
    // (nor in a burnout: `whirl` turns the wheels, and none of it's to reach the ones that are held)
    const off = d.forward === 0 && (d.handBrake > 0 || fast < 2);
    this.controller.GetTransmission().Set(this.box.gear, off || burn ? 0 : this.box.clutch * slipping);
    // air, the tyres' rolling and soft ground slow it
    if (sp > 0.3 && this.grounded > 0) {
      const f = (0.5 * AIR * s.drag * sp * sp + most * Math.min(1, sp)) / sp;
      W.force(this.body, { x: -u.x * f, y: -u.y * f * 0.3, z: -u.z * f });
    }
    if (this.grounded === 0) this.fly(turn);
    // (a body asleep wouldn't feel its engine)
    if (d.forward !== 0 || d.right !== 0) W.bodies.ActivateBody(this.body.GetID());
  }

  /**
   * Off the ground altogether (over a crest, off a ramp): held gently towards level and its tumbling
   * slowed, as a driver does with the throttle and the brakes (the wheels here weigh nothing, so theirs
   * can't). Not once it's most of the way over: a car that's rolled goes on rolling.
   */
  private fly(turn: V3): void {
    const q = this.q, ux = 2 * (q.x * q.y - q.w * q.z), uy = 1 - 2 * (q.x * q.x + q.z * q.z), uz = 2 * (q.y * q.z + q.w * q.x);
    if (uy < 0.35) return;
    const k = this.spec.mass * G_YAW;
    this.dir.Set(k * (-uz * 1.5 - turn.x * 1.3), 0, k * (ux * 1.5 - turn.z * 1.3));
    this.body.AddTorque(this.dir);
  }
  private readonly w = { x: 0, y: 0, z: 0 };
  /** how far its nose is off its way, rad, how fast that's changing, and what it'll be in a moment */
  private driftWas = 0;
  private driftV = 0;
  private adrift = 0;
  /** the torque each axle's tyres can put down now, N·m (front, back) */
  private readonly hold: [number, number] = [0, 0];

  /**
   * The road wheels' turn for what's asked (`right`, −1 … 1): a vague steering answers late (its
   * slack is taken up first, and it wanders a touch at speed), and every one gives a little by how
   * hard it's cornering. Each front wheel's own lock is set for its side (the inside one turns
   * more), the back ones' by speed (against the front at town speeds, with them on the open road).
   * Returns the share of lock for Jolt.
   */
  private steering(right: number, v: number, yawRate: number, dt: number): number {
    const s = this.spec, want = -right * s.steer;
    this.clock += dt;
    if (s.slack > 0) {
      const e = want - this.steered;
      if (Math.abs(e) > s.slack) this.steered += e - Math.sign(e) * s.slack;
      this.steered += (want - this.steered) * (1 - Math.exp(-dt / 0.3));
    } else this.steered = want;
    // (+ left: cornering left, a yaw rate + about up)
    const g = Math.max(-1.2, Math.min(1.2, (v * yawRate) / 9.81));
    this.yield += (g - this.yield) * Math.min(1, dt * 8);
    let a = this.steered - this.yield * s.give * (v > 0 ? 1 : 0) * Math.min(1, Math.abs(v) / 5);
    if (s.slack > 0.006 && v > 18) a += s.slack * 0.055 * Math.min(1, (v - 18) / 10) * (Math.sin(this.clock * 1.1) + 0.6 * Math.sin(this.clock * 2.7 + 1));
    a = Math.max(-s.steer, Math.min(s.steer, a));
    const share = -a / s.steer;
    if (Math.abs(a) < 1e-5) return 0;
    const fz = s.wheels[0]!.z, bz = s.wheels[2]!.z, L = fz - bz, half = Math.abs(s.wheels[0]!.x), t = Math.tan(Math.abs(a)), across = L / t;
    for (let i = 0; i < s.wheels.length; i++) {
      const w = s.wheels[i]!, set = this.wheelSettings[i]!;
      if (w.front) {
        const inner = Math.sign(w.x) === Math.sign(a), full = Math.atan(L / Math.max(0.5, across + (inner ? -half : half)));
        set.mMaxSteerAngle = (Math.abs(a) + (full - Math.abs(a)) * ACKERMANN) / Math.abs(share);
      } else if (s.rearSteer > 0) {
        // (against the front up to about 45 km/h, with them past about 75)
        const k = 1 - 1.35 * Math.max(0, Math.min(1, (Math.abs(v) - 9) / 14));
        set.mMaxSteerAngle = -s.rearSteer * (k < 0 ? k * 0.6 : k);
      }
    }
    return share;
  }

  /**
   * The limited-slip differentials, after a step: an axle's two wheels turning further apart than the
   * bend takes them are brought together (what one gains the other loses). A locker's only locked on
   * loose ground; on tarmac it holds as a limited-slip one does. (Jolt's own shoves all the engine at
   * the slower wheel, back and forth: they'd spin by turns.)
   */
  private tie(): void {
    const s = this.spec;
    for (let k = 0; k < 2; k++) {
      const r = k === 0 ? s.lsd.front : s.lsd.rear;
      if (r > 2 || (k === 0 ? s.split <= 0 : s.split >= 1)) continue;
      const l = this.wheelsWV[k * 2]!, o = this.wheelsWV[k * 2 + 1]!, wl = l.GetAngularVelocity(), wo = o.GetAngularVelocity(), t = this.tyreState[2]!.ground;
      const way = Math.abs(this.steered) < 1e-3 ? 0 : (Math.abs(s.wheels[0]!.x) * Math.tan(Math.abs(this.steered))) / (s.wheels[0]!.z - s.wheels[2]!.z);
      const locked = r < 1.1 && t !== "tarmac" && t !== "paving", free = locked ? 0 : (Math.abs(wl + wo) / 2) * way * 1.15 + 0.3, d = wl - wo;
      if (Math.abs(d) <= free) continue;
      const by = ((Math.abs(d) - free) / 2) * (locked ? 1 : 0.5) * Math.sign(d);
      l.SetAngularVelocity(wl - by); o.SetAngularVelocity(wo + by);
    }
  }

  /** What each wheel's on: one of them asked about each step or two, in turn. */
  private surfaces(): void {
    if (this.boards > 0 && Math.abs(this.forwardSpeed) > 0.5) this.boards -= 1 / 60;
    for (let i = 0; i < this.tyreState.length; i++) {
      const t = this.tyreState[i]!;
      if (--t.wait > 0) continue;
      t.wait = 8;
      const w = this.wheelsWV[i]!;
      if (this.ground && w.HasContact()) { const p = w.GetContactPosition(); t.ground = this.ground(p.GetX(), p.GetY(), p.GetZ()); }
      const g = onGround(this.kind, t.ground, this.wet);
      t.grip = g.grip; t.roll = g.roll;
      // (a dune's slip face, at the steepest sand will lie: it runs away from under a wheel, and the car goes down with it)
      if (t.ground === "dune") { const lean = this.up().y, steep = Math.min(1, Math.max(0, (0.914 - lean) / 0.05)); t.grip *= 1 - 0.38 * steep; }
      // (on the boards)
      if (this.boards > 0 && w.HasContact()) { t.grip = Math.max(t.grip, 0.62); t.roll = Math.min(t.roll, 0.05); }
    }
  }

  /**
   * How a wheel stands in deep sand (a dune's, "dune"): a little way in rolling over it, further in the harder it's pressed and
   * the narrower its tyre, and digging itself down where it spins and the car doesn't go; it comes up out of its own hole as it
   * rolls on. The wheel's nearer the ground by as much, and is dragged by the sand banked up before it (× its load, what's given back).
   */
  private sinkIn(i: number, t: TyreState, contact: boolean, fast: number, dt: number): number {
    const ws = this.spec.wheels[i]!;
    if (contact && t.ground === "dune" && this.boards <= 0) {
      const soft = this.kind === TYRES.dune, stood = Math.min(0.14, (t.load / (ws.width * ws.radius)) * SINKS) * (soft ? 0.6 : this.kind === TYRES.at ? 0.6 : this.kind === TYRES.highway ? 0.72 : 1);
      // (planing: fast enough and it rides up over it)
      const rest = stood * (1 - 0.6 * Math.min(1, fast / 12)), dig = Math.max(0, t.slide - 1.5) * Math.max(0, 1 - fast / 5) * (soft ? 0.006 : 0.014);
      t.sunk += dig * dt + (rest - t.sunk) * Math.min(1, dt * (t.sunk < rest ? 3 : 0.05 + fast * 0.9));
      t.sunk = Math.min(ws.radius * (soft ? 0.42 : 0.55), t.sunk);
    } else t.sunk = Math.max(0, t.sunk - dt * (contact ? 0.6 : 0.3));
    this.wheelSettings[i]!.mRadius = ws.radius - t.sunk;
    return contact ? (t.sunk / ws.radius) * BANKED : 0;
  }
  /** How far a wheel's sunk in the sand now, m. */
  sunk(i: number): number { return this.tyreState[i]!.sunk; }
  /** As deep as it was left standing. */
  sinkTo(d: readonly number[]): void { this.tyreState.forEach((t, i) => { t.sunk = d[i] ?? 0; }); }
  /** Dug out: its wheels up on the sand again, boards under them to drive off on (a few seconds of rolling, and they're behind it). */
  freed(): void { this.boards = 8; for (const t of this.tyreState) { t.sunk = 0; t.wait = 0; } }
  private boards = 0;

  /** how fast the treads are going round in a burnout, m/s (0: not in one) */
  private whirled = 0;
  /**
   * A burnout, after a step: the driven axle's wheels wind up together to what the accelerator asks,
   * within what the engine turns in first gear. (Left to its engine alone one with a centre
   * differential grips and slips by turns: Jolt's sends the push to whichever axle's slower.)
   */
  private whirl(): void {
    const s = this.spec, held = s.split < 1, dt = STEP_GUESS, r = s.wheels[held ? 2 : 0]!.radius;
    const most = Math.min(BURN_SPEED, ((s.rpm * 0.93 * 2 * Math.PI) / 60 / Math.abs(s.gears[0]! * s.final)) * r);
    const want = most * (0.4 + 0.6 * this.last.forward), had = this.whirled;
    this.whirled = had < want ? Math.min(want, had + dt * WIND_UP * (1 - 0.55 * (had / most))) : Math.max(want, had - dt * 14);
    for (let i = 0; i < s.wheels.length; i++) if (s.wheels[i]!.front !== held) this.wheelsWV[i]!.SetAngularVelocity(this.whirled / r);
    // (its engine at the revs that takes, for the gauge and the ear)
    const e = this.controller.GetEngine();
    e.SetCurrentRPM(Math.max(s.rpm * 0.14, (this.whirled / r) * Math.abs(s.gears[0]! * s.final) * (30 / Math.PI)));
  }

  /**
   * A braked wheel turns on with the road. (Jolt stops one dead in a step once its brake could, long
   * before its tyre's grip is spent: it would skate the last 40 km/h of every stop with its wheels
   * still. What its brake pulls with is right either way; this is how it turns.) One the handbrake's
   * holding, or slid out of its grip, is left.
   */
  private unlock(): void {
    const d = this.last, v = this.forwardSpeed;
    if (Math.abs(v) < 0.4) return;
    for (let i = 0; i < this.wheelsWV.length; i++) {
      const w = this.wheelsWV[i]!, ws = this.spec.wheels[i]!;
      if (!w.HasContact() || (d.handBrake > 0 && !ws.front)) continue;
      // (at the edge of its grip it turns a little slower than the road: up to its peak's slip)
      const t = this.tyreState[i]!, slip = Math.min(1, t.usedX) ** 6 * this.kind.peakLong * 1.12;
      w.SetAngularVelocity((v / ws.radius) * (1 - slip));
    }
  }

  private readonly patchAt = { x: 0, y: 0, z: 0 };
  private readonly patchRot = { x: 0, y: 0, z: 0, w: 1 };

  /**
   * A tyre on the ground now, for what's seen and heard of it: where it touches (world), the ground's
   * slope there, the load on it (N), how fast its tread's rubbing over the ground (m/s: 0 while it
   * grips), how near its grip's edge it is (1: at it), how hard ABS is working it, and what it's on.
   */
  contact(i: number, out: TyreContact): TyreContact {
    const w = this.wheelsWV[i]!, t = this.tyreState[i]!;
    out.on = w.HasContact();
    out.ground = t.ground;
    if (!out.on) { out.load = out.slide = out.use = out.abs = 0; return out; }
    const p = w.GetContactPosition(), m = w.GetContactNormal(), nx = m.GetX(), ny = m.GetY(), nz = m.GetZ();
    // (Jolt's own point is whichever edge of the tread is deepest, where the car was a step ago: the
    // patch is under the wheel's middle as it is now, on the plane it touched)
    const s = this.spec.wheels[i]!, at = this.patchAt, q = this.patchRot, y = this.hang[i]! - w.GetSuspensionLength();
    this.read(at, q);
    const tx = 2 * (q.y * s.z - q.z * y), ty = 2 * (q.z * s.x - q.x * s.z), tz = 2 * (q.x * y - q.y * s.x);
    const hx = at.x + s.x + q.w * tx + q.y * tz - q.z * ty, hy = at.y + y + q.w * ty + q.z * tx - q.x * tz, hz = at.z + s.z + q.w * tz + q.x * ty - q.y * tx;
    const d = (hx - p.GetX()) * nx + (hy - p.GetY()) * ny + (hz - p.GetZ()) * nz;
    out.x = hx - nx * d; out.y = hy - ny * d; out.z = hz - nz * d;
    out.nx = nx; out.ny = ny; out.nz = nz;
    out.load = t.load;
    out.slide = t.slide;
    out.use = t.slip;
    out.abs = this.abs[i]!;
    return out;
  }

  /**
   * How a wheel is now, as Jolt has it: its steering (radians, + turns its front towards +x, the
   * vehicle's left), how far round it's rolled (radians, + forward) and how fast it's turning
   * (rad/s), and its middle's height in the vehicle's own frame (the suspension's give), m.
   */
  wheel(i: number, out: WheelPose): WheelPose {
    const w = this.wheelsWV[i]!;
    out.steer = w.GetSteerAngle();
    out.angle = w.GetRotationAngle();
    out.spin = w.GetAngularVelocity();
    // (its tyre's squash is folded into Jolt's rigid wheel: its middle's really that much nearer the ground)
    const a = this.axleOf[i]!, flat = w.HasContact() ? this.tyreState[i]!.squash : 0;
    out.flat = Math.min(flat, a.tyreTravel);
    out.y = this.hang[i]! - w.GetSuspensionLength() - out.flat;
    return out;
  }

  /** Where its origin is (the middle of the ground under it, at rest) and how it's turned. */
  read(pos: V3, rot: Q4): void {
    this.world.read(this.body, pos, rot);
  }

  /** m/s. */
  velocity(out: V3): V3 {
    return this.world.velocity(this.body, out);
  }

  /** Is its brake pedal down? */
  get braking(): boolean { return this.last.brake > 0.05; }

  /** How far the way it's going is off its nose, rad (+ to its right), and where that'll be in a moment if it's sliding: a slide's caught by going with it early, and let go of early. */
  get slide(): number { return this.grounded > 2 ? this.adrift : 0; }

  /** How fast it's turning round, rad/s (+ to its left). */
  get yawRate(): number { return this.world.spin(this.body, this.w).y; }

  /** Its speed along its own nose, m/s (negative backwards). */
  get forwardSpeed(): number {
    const v = this.world.velocity(this.body, this.v), q = this.q;
    this.world.read(this.body, { x: 0, y: 0, z: 0 }, q);
    // the nose (+z) turned by q
    const fx = 2 * (q.x * q.z + q.w * q.y), fy = 2 * (q.y * q.z - q.w * q.x), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    return v.x * fx + v.y * fy + v.z * fz;
  }

  /** How many of its wheels are touching the ground. */
  get grounded(): number {
    let n = 0;
    for (let i = 0; i < this.spec.wheels.length; i++) if (this.constraint.GetWheel(i).HasContact()) n++;
    return n;
  }

  /** The gear it's in (negative: reverse) and the engine's revs. */
  get engine(): { gear: number; rpm: number } {
    return { gear: this.controller.GetTransmission().GetCurrentGear(), rpm: this.controller.GetEngine().GetCurrentRPM() };
  }

  /** Is it asleep (stopped, settled)? */
  get asleep(): boolean {
    return !this.body.IsActive();
  }

  /** How many times it's been put somewhere or set going by hand (not a knock: see Drive). */
  moved = 0;

  /** Put it somewhere, still, upright, facing `yaw`. */
  place(at: V3, yaw: number): void {
    this.moved++;
    this.world.teleport(this.body, at, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
  }

  /** Set its velocity (m/s), keeping its spin unless given. */
  setVelocity(v: V3, spin?: V3): void {
    this.moved++;
    this.world.setVelocity(this.body, v, spin);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const J = this.J;
    this.world.system.RemoveStepListener(J.castObject(this.listener, J.PhysicsStepListener));
    J.destroy(this.listener);
    // (the system held the constraint's only reference, and the constraint its tester's: taking it
    // out of the system frees both)
    this.world.system.RemoveConstraint(this.constraint);
    J.destroy(this.tyres);
    J.destroy(this.callbacks);
    J.destroy(this.at);
    J.destroy(this.dir);
    this.world.remove(this.body);
  }
}

/** A wheel's suspension, as `Vehicle.suspension` tells it. */
export interface SuspensionState { contact: boolean; travel: number; used: number; force: number; speed: number; damper: number; stop: boolean }

/** A wheel as drawn: steering, how far round it's rolled, how fast it turns, its middle's height, and how much its tyre's squashed (m; see `Vehicle.wheel`). */
export interface WheelPose { steer: number; angle: number; spin: number; y: number; flat?: number }

/** A tyre on the ground, as `Vehicle.contact` tells it. */
export interface TyreContact { on: boolean; x: number; y: number; z: number; nx: number; ny: number; nz: number; load: number; slide: number; use: number; abs: number; ground: Ground }
export const newContact = (): TyreContact => ({ on: false, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, load: 0, slide: 0, use: 0, abs: 0, ground: "tarmac" });

/** one tyre's state: its ground and grip there, its own grip, its load standing and as felt, this step's limits, how much it's using and slipping */
interface TyreState {
  ground: Ground; grip: number; roll: number; gx: number; gy: number; rest: number; felt: number; step: number;
  long: number; lat: number; usedX: number; usedY: number; kappa: number; alpha: number; slip: number; slide: number; load: number; squash: number; wait: number;
  /** how far down in the sand it is, m */
  sunk: number;
}

/** how far a wheel stands in deep sand for each N on each m² of its tyre's shadow, m; and what the sand banked before one sunk to its hub drags it by, × its load */
const SINKS = 1.3e-6, BANKED = 0.36;
/** the air's density, kg/m³ (a warm day) */
const AIR = 1.18;
/** traction control eases the throttle past this much slip */
const TC_SLIP = 0.14;
/** the step the game takes (what a wheel's last impulse is spread over, to know its load) */
const STEP_GUESS = 1 / 60;
/** how much of the way the front wheels are to true Ackermann angles (road cars about half: their tyres' slip does the rest) */
const ACKERMANN = 0.6;
/** how hard its nose's swinging about its way is damped, 1/s */
const SETTLE = 5;
/** a slide's steered into by where it'll be this much later, s */
const LEAD = 0.22;
/** in a burnout: what holds each held wheel, N·m for each kg of the car, and how fast the others' treads go round at most, m/s */
const HELD = 3.2, BURN_SPEED = 17, WIND_UP = 26;
/** stability control's hold on the yaw, N·m for each kg and rad/s² (about a car's radius of gyration, squared, and what a braked corner can give) */
const G_YAW = 2.6;

/** an axle's wheels' mean of something */
function mean(s: DriveSpec, front: boolean, of: (w: DriveSpec["wheels"][number]) => number): number {
  const l = s.wheels.filter(w => w.front === front);
  return l.reduce((a, w) => a + of(w), 0) / l.length;
}

/** how much less a tyre grips per unit of load as it's pressed harder than at rest (a road tyre's about 0.15–0.25) */
export const LOAD_SENSITIVITY = 0.22;

/**
 * A tyre's grip per unit of load, as a share of what it has at rest, at `ratio` × its load at rest
 * (linear about rest, as measured tyres are near it; held within reason far from it).
 */
export function loadGrip(ratio: number): number {
  return Math.min(1.15, Math.max(0.6, 1 - LOAD_SENSITIVITY * (ratio - 1)));
}

/** a wheel's most brake, N·m: the front ones carry more of the stopping */
function brakeOf(s: DriveSpec, front: boolean): number {
  return s.brake * 2 * (front ? s.brakeFront : 1 - s.brakeFront);
}

/** Set a tyre's friction curve (slip → grip) to these points. */
function grip(curve: JoltNS.LinearCurve, pts: [number, number][]): void {
  curve.Clear();
  for (const [x, y] of pts) curve.AddPoint(x, y);
}

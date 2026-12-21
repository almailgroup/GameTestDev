import type JoltNS from "jolt-physics/wasm-compat";
import { LAYER_VEHICLE, LAYER_WHEEL, type Body, type PhysicsWorld, type Q4, type V3 } from "../physics/PhysicsWorld";
import { gearbox, shiftGears, type DriverInput } from "./logic";
import { type DriveSpec } from "./specs";
import { compressionFor, corner, damperForce, damperSlope0, TYRE_DAMPING, type Axle, type CornerState } from "./suspension";

/**
 * A vehicle being driven, in the physics world: Jolt's own wheeled vehicle (a VehicleConstraint
 * with a WheeledVehicleController) on a body shaped like the vehicle. Each wheel feels for the ground
 * with a cylinder cast against the static world (the country's height field, the city's ground and
 * kerbs, the causeway's deck, buildings' boxes), sprung on its suspension, with an engine, gears and
 * differentials driving them; the body itself bumps into walls, barriers, other vehicles, loose
 * things and people.
 *
 * - The engine has a torque curve, the automatic gearbox real ratios (changing up near the top of
 *   the revs, down low, and not hunting: it waits between changes); limited-slip differentials.
 * - Tyres: grip rises with slip to a peak and falls off gently past it (a progressive slide, not a
 *   snap), and what a tyre spends braking or spinning it hasn't left for cornering (a friction
 *   ellipse: a locked or spinning wheel slides sideways, as a handbrake turn needs).
 * - ABS keeps the brakes off the point of locking; traction control eases the throttle off a
 *   spinning wheel; air drag and rolling resistance slow it.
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
  private readonly box = gearbox();
  /** a tyre's best grip on the game's ground (what ABS holds the brakes to) */
  private readonly peakGrip: number;
  /** a wheel's load at rest, N */
  private readonly restLoad: number;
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

  constructor(private readonly world: PhysicsWorld, readonly spec: DriveSpec, at: V3, yaw: number) {
    const J = (this.J = world.J);
    const s = spec;
    this.at = new J.RVec3(0, 0, 0);
    this.dir = new J.Vec3(0, 0, 0);
    // the body: a box from its underside to its roof, its weight carried low
    const half = new J.Vec3(s.width / 2, (s.top - s.bottom) / 2, s.length / 2);
    const box = new J.BoxShapeSettings(half, 0.05);
    const centre = new J.Vec3(0, (s.top + s.bottom) / 2, s.mid);
    const moved = new J.RotatedTranslatedShapeSettings(centre, J.Quat.prototype.sIdentity(), box);
    const drop = new J.Vec3(0, s.massY - (s.top + s.bottom) / 2, 0);
    const low = new J.OffsetCenterOfMassShapeSettings(drop, moved);
    const made = low.Create();
    if (made.HasError()) throw new Error(`vehicle: ${made.GetError().c_str()}`);
    const shape = made.Get();
    shape.AddRef();
    J.destroy(made); J.destroy(low); J.destroy(drop); J.destroy(centre); J.destroy(half);
    this.body = world.addShape(shape, at, {
      motion: "dynamic", mass: s.mass, friction: 0.3, restitution: 0.08, layer: LAYER_VEHICLE, fast: true,
      // (air drag is its own force, in `input`: only a little damping, for steadiness)
      damping: { linear: 0.005, angular: 0.12 }, rotation: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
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
    cs.mDifferentialLimitedSlipRatio = 1.4;
    vs.mController = cs;
    vs.mWheels.clear();
    const curves = TYRES[s.tyre];
    this.restLoad = (s.mass * 9.81) / s.wheels.length;
    this.peakGrip = Math.sqrt(Math.max(...curves.long.map(p => p[1])) * s.grip * GROUND);
    for (const w of s.wheels) {
      const ws = new J.WheelSettingsWV();
      const a = w.front ? s.suspension.front : s.suspension.rear;
      // hung so that, at rest on flat ground, the wheel's bottom is the model's y = 0
      const rest = a.max - compressionFor(a, a.corner * world.gravity);
      ws.mPosition.Set(w.x, w.radius + rest, w.z);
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
      ws.mSuspensionForcePoint.Set(w.x, a.anti * s.massY, w.z);
      ws.mMaxSteerAngle = w.front ? s.steer : 0;
      ws.mMaxBrakeTorque = brakeOf(s, w.front);
      ws.mMaxHandBrakeTorque = w.front ? 0 : s.handbrake;
      ws.mInertia = s.wheelInertia;
      ws.mAngularDamping = 0.25;
      grip(ws.mLongitudinalFriction, curves.long.map(([x, y]) => [x, y * s.grip]));
      grip(ws.mLateralFriction, curves.lat.map(([x, y]) => [x, y * s.grip]));
      vs.mWheels.push_back(ws);
      this.abs.push(1);
    }
    cs.mDifferentials.clear();
    const axle = (l: number, r: number, share: number) => {
      const d = new J.VehicleDifferentialSettings();
      d.mLeftWheel = l;
      d.mRightWheel = r;
      d.mEngineTorqueRatio = share;
      d.mDifferentialRatio = s.final;
      d.mLimitedSlipRatio = s.lsd;
      cs.mDifferentials.push_back(d);
      J.destroy(d);
    };
    // (four-wheel drive splits it a little rearwards, as most do)
    if (s.drive === "all") { axle(0, 1, 0.42); axle(2, 3, 0.58); } else axle(2, 3, 1);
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
    for (let i = 0; i < s.wheels.length; i++) {
      const w = J.castObject(this.constraint.GetWheel(i), J.WheelWV);
      this.wheelsWV.push(w);
      this.wheelSettings.push(w.GetSettings());
    }
    // the friction ellipse: a tyre slipping one way has less grip left for the other
    this.tyres = new J.WheeledVehicleControllerCallbacksJS();
    // and its load sensitivity: a tyre pressed harder grips less per newton of load, so what the
    // outside tyres gain in a bend (or the front ones braking) is less than the inside ones lose:
    // the higher it sits on its track, the less it can corner, and a front-heavy one runs wide first
    const peakLong = curves.peakLong, peakLat = curves.peakLat;
    // (a tyre's grip follows its load over a little of its roll, not at once: a kerb's jolt isn't felt)
    const rest = (s.mass * 9.81 / s.wheels.length) * STEP_GUESS;
    const felt = s.wheels.map(() => 1);
    this.tyres.OnTireMaxImpulseCallback = (i: number, out: number, susp: number, fLong: number, fLat: number, sLong: number, sLat: number) => {
      const r = J.wrapPointer(out, J.TireMaxImpulseCallbackResult);
      const kx = Math.abs(sLong) / peakLong, ky = Math.abs(sLat) / peakLat, k = Math.hypot(kx, ky);
      const shareX = k > 1 ? kx / k : 1, shareY = k > 1 ? ky / k : 1;
      const load = loadGrip((felt[i] = felt[i]! + (susp / rest - felt[i]!) * 0.25));
      r.mLongitudinalImpulse = susp * fLong * load * Math.max(0.35, shareX);
      r.mLateralImpulse = susp * fLat * load * Math.max(0.3, shareY);
    };
    this.tyres.SetWheeledVehicleController(this.controller);
    // the suspension, worked out after the wheels have found the ground and before Jolt solves the step
    this.callbacks = new J.VehicleConstraintCallbacksJS();
    this.callbacks.GetCombinedFriction = (_w: number, _dir: number, friction: number, body2: number) =>
      // (as Jolt's own: the tyre's and the ground's, geometric mean)
      Math.sqrt(friction * J.wrapPointer(body2, J.Body).GetFriction());
    this.callbacks.OnPreStepCallback = () => {};
    this.callbacks.OnPostCollideCallback = (_v: number, context: number) => this.suspend(J.wrapPointer(context, J.PhysicsStepListenerContext).mDeltaTime);
    this.callbacks.OnPostStepCallback = () => {};
    this.callbacks.SetVehicleConstraint(this.constraint);
    this.input(this.last);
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
    }
    // the tyres' sideways forces (last step's) moved from where Jolt put them up to the roll centre:
    // the torque of the difference
    let tx = 0, ty = 0, tz = 0;
    const up = this.up();
    for (let i = 0; i < n; i++) {
      const w = this.wheelsWV[i]!, a = this.axleOf[i]!;
      if (!this.corners[i]!.contact) continue;
      const rise = a.rc - a.anti * this.spec.massY, f = (w.GetLateralLambda() / Math.max(1e-4, dt)) * rise;
      if (f === 0) continue;
      const l = w.GetContactLateral(), lx = l.GetX() * f, ly = l.GetY() * f, lz = l.GetZ() * f;
      // (up × force)
      tx += up.y * lz - up.z * ly; ty += up.z * lx - up.x * lz; tz += up.x * ly - up.y * lx;
    }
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
   * The pedals and the wheel, for the next step (call before each step). ABS and traction control
   * work on what's asked here, and the air's drag is pushed on.
   */
  input(d: DriverInput): void {
    this.last = d;
    const v = this.forwardSpeed, fast = Math.abs(v);
    // ABS: each wheel's brake held to what its tyre can take (its load × the peak of its grip), and
    // eased further while it's slipping past that peak (a bump, a kerb): it stops hard without locking
    const braking = d.brake > 0 && fast > 1.5, dt = STEP_GUESS;
    let spin = 0;
    for (let i = 0; i < this.wheelsWV.length; i++) {
      const w = this.wheelsWV[i]!, ws = this.spec.wheels[i]!, contact = w.HasContact();
      // (its slip: how much slower than the ground its tread goes, braking; faster, under power)
      const surf = w.GetAngularVelocity() * ws.radius, front = ws.front;
      const slip = contact ? Math.abs(v - surf) / Math.max(1, fast) : 0;
      let a = this.abs[i]!;
      if (braking && slip > ABS_SLIP && Math.abs(surf) < fast) a = Math.max(0.6, a * 0.9);
      else a = Math.min(1, a + 0.05);
      this.abs[i] = a;
      let torque = brakeOf(this.spec, front);
      // (slower, a step stops a wheel dead whatever ABS does, and Jolt holds a stopped wheel by the
      // brake's grip: there, full brake, and the tyres slide the last few metres)
      if (braking && fast > ABS_MIN && !(d.handBrake > 0 && !front)) {
        const load = contact ? Math.abs(w.GetSuspensionLambda()) / dt : 0;
        torque = Math.min(torque, Math.max(150, load * loadGrip(load / this.restLoad) * this.peakGrip * ws.radius * 0.95 * a));
        // (one locked anyway is let go, to spin up again)
        if (contact && Math.abs(surf) < fast * 0.3) torque = 0;
      }
      this.wheelSettings[i]!.mMaxBrakeTorque = torque;
      // (how much the driven wheels are spinning: under power, faster than the ground)
      if (d.forward !== 0 && contact && (this.spec.drive === "all" || !front)) spin = Math.max(spin, (Math.sign(d.forward) * (surf - v)) / Math.max(3, fast));
    }
    // traction control: hold the driven wheels near the slip that grips best (not with the handbrake on: that's wanted)
    const want = this.spec.tyre === "road" ? TC_SLIP : TC_SLIP * 1.6;
    this.spin += (spin - this.spin) * 0.3;
    if (d.handBrake === 0 && d.forward !== 0) this.tc = Math.max(0.4, Math.min(1, this.tc + Math.max(-0.25, Math.min(0.25, want - this.spin)) * 0.25));
    else this.tc = 1;
    // (reverse is a low gear: gently on it, or the tyres just spin)
    this.controller.SetDriverInput(d.forward * this.tc * (d.forward < 0 ? 0.5 : 1), d.right, d.brake, d.handBrake);
    // the gearbox, by the driven wheels' revs
    let wr = 0, n = 0;
    for (let i = 0; i < this.wheelsWV.length; i++) {
      if (this.spec.drive === "rear" && this.spec.wheels[i]!.front) continue;
      wr += this.wheelsWV[i]!.GetAngularVelocity(); n++;
    }
    const s = this.spec;
    shiftGears(this.box, { forward: d.forward, brake: d.brake, wheelRpm: (wr / Math.max(1, n)) * 60 / (2 * Math.PI), gears: s.gears, final: s.final, shiftUp: s.shiftUp, shiftDown: s.shiftDown, dt: STEP_GUESS });
    // (not driving and slow, or on the handbrake: the engine's let go of the wheels, as an automatic's
    // converter would, so it neither creeps nor turns the held wheels round against each other)
    const loose = d.forward === 0 && (d.handBrake > 0 || fast < 2);
    this.controller.GetTransmission().Set(this.box.gear, loose ? 0 : this.box.clutch);
    // air and the tyres' rolling slow it
    const u = this.world.velocity(this.body, this.v), sp = Math.hypot(u.x, u.y, u.z);
    if (sp > 0.3 && this.grounded > 0) {
      const f = (0.5 * AIR * this.spec.drag * sp * sp + this.spec.rolling * this.spec.mass * this.world.gravity * Math.min(1, sp)) / sp;
      this.world.force(this.body, { x: -u.x * f, y: -u.y * f * 0.3, z: -u.z * f });
    }
    // (a body asleep wouldn't feel its engine)
    if (d.forward !== 0 || d.right !== 0) this.world.bodies.ActivateBody(this.body.GetID());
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
    out.y = this.hang[i]! - w.GetSuspensionLength();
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

/** A wheel as drawn: steering, how far round it's rolled, how fast it turns, and its middle's height (see `Vehicle.wheel`). */
export interface WheelPose { steer: number; angle: number; spin: number; y: number }

/** the air's density, kg/m³ (a warm day) */
const AIR = 1.18;
/** ABS lets off a wheel's brake past this slip; traction control the throttle past this */
const ABS_SLIP = 0.3, TC_SLIP = 0.14;
/** ABS works above this speed, m/s */
const ABS_MIN = 11;
/** the step the game takes (what a wheel's last impulse is spread over, to know its load) */
const STEP_GUESS = 1 / 60;
/** the friction of the ground the game's built of (Jolt mixes it with the tyre's) */
const GROUND = 0.8;

/**
 * Tyres' grip: longitudinal over slip ratio, lateral over slip angle (degrees), each × the tyres'
 * grip; and where each peaks (for the friction ellipse: slip ratio, and radians, as Jolt hands them over). (Jolt takes the square root of this times
 * the ground's friction: on the game's ground, 0.8, a road tyre's peak is about 1.0 g.)
 */
const TYRES: Record<"road" | "offroad", { long: [number, number][]; lat: [number, number][]; peakLong: number; peakLat: number }> = {
  road: {
    long: [[0, 0.7], [0.06, 1.05], [0.12, 1.25], [0.2, 1.18], [0.4, 1.04], [1, 0.9]],
    lat: [[0, 0.6], [2, 0.86], [4, 1.08], [7, 1.22], [11, 1.17], [20, 1.05], [45, 0.94], [90, 0.88]],
    peakLong: 0.12, peakLat: (7 * Math.PI) / 180,
  },
  offroad: {
    long: [[0, 0.65], [0.08, 0.92], [0.14, 1.08], [0.2, 1.16], [0.35, 1.12], [1, 0.98]],
    lat: [[0, 0.55], [3, 0.8], [6, 1.02], [10, 1.15], [18, 1.1], [40, 1.0], [90, 0.94]],
    peakLong: 0.2, peakLat: (10 * Math.PI) / 180,
  },
};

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

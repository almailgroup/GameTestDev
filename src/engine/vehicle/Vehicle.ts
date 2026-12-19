import type JoltNS from "jolt-physics/wasm-compat";
import { LAYER_VEHICLE, LAYER_WHEEL, type Body, type PhysicsWorld, type Q4, type V3 } from "../physics/PhysicsWorld";
import type { DriverInput } from "./logic";
import { restLength, type DriveSpec } from "./specs";

/**
 * A vehicle being driven, in the physics world: Jolt's own wheeled vehicle (a VehicleConstraint
 * with a WheeledVehicleController) on a body shaped like the vehicle. Each wheel feels for the ground
 * with a cylinder cast against the static world (the country's height field, the city's ground and
 * kerbs, the causeway's deck, buildings' boxes), sprung on its suspension, with an engine, gears and
 * differentials driving them; the body itself bumps into walls, barriers, other vehicles, loose
 * things and people.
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
  private disposed = false;
  private readonly v = { x: 0, y: 0, z: 0 };
  private readonly q = { x: 0, y: 0, z: 0, w: 1 };
  /** what it was last told (kept, to keep the body awake while anything's pressed) */
  private last: DriverInput = { forward: 0, right: 0, brake: 0, handBrake: 1 };

  constructor(private readonly world: PhysicsWorld, readonly spec: DriveSpec, at: V3, yaw: number) {
    const J = (this.J = world.J);
    const s = spec;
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
      motion: "dynamic", mass: s.mass, friction: 0.45, restitution: 0.08, layer: LAYER_VEHICLE, fast: true,
      damping: { linear: 0.02, angular: 0.25 }, rotation: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
    });
    shape.Release();

    // the wheels, the engine and the gears
    const vs = new J.VehicleConstraintSettings();
    vs.mUp.Set(0, 1, 0);
    vs.mForward.Set(0, 0, 1);
    // (it can tip a long way, but not right over: on its side, it's put back on its wheels)
    vs.mMaxPitchRollAngle = Math.PI / 3;
    const cs = new J.WheeledVehicleControllerSettings();
    cs.mEngine.mMaxTorque = s.torque;
    cs.mEngine.mMaxRPM = s.rpm;
    cs.mTransmission.mClutchStrength = 10;
    vs.mController = cs;
    vs.mWheels.clear();
    const rest = restLength(s, world.gravity);
    for (const w of s.wheels) {
      const ws = new J.WheelSettingsWV();
      // hung so that, at rest on flat ground, the wheel's bottom is the model's y = 0
      ws.mPosition.Set(w.x, w.radius + rest, w.z);
      ws.mRadius = w.radius;
      ws.mWidth = w.width;
      ws.mSuspensionMinLength = s.suspension.min;
      ws.mSuspensionMaxLength = s.suspension.max;
      ws.mSuspensionSpring.mFrequency = s.suspension.hz;
      ws.mSuspensionSpring.mDamping = s.suspension.damping;
      ws.mMaxSteerAngle = w.front ? s.steer : 0;
      ws.mMaxBrakeTorque = s.brake;
      ws.mMaxHandBrakeTorque = w.front ? 0 : s.handbrake;
      grip(ws.mLongitudinalFriction, [[0, 0], [0.06, 1.2 * s.grip], [0.2, 1.0 * s.grip]]);
      grip(ws.mLateralFriction, [[0, 0], [3, 1.2 * s.grip], [20, 1.0 * s.grip]]);
      vs.mWheels.push_back(ws);
    }
    cs.mDifferentials.clear();
    const axle = (l: number, r: number, share: number) => {
      const d = new J.VehicleDifferentialSettings();
      d.mLeftWheel = l;
      d.mRightWheel = r;
      d.mEngineTorqueRatio = share;
      cs.mDifferentials.push_back(d);
      J.destroy(d);
    };
    if (s.drive === "all") { axle(0, 1, 0.5); axle(2, 3, 0.5); } else axle(2, 3, 1);
    // anti-roll bars, front and back: it leans in a corner, it doesn't fall over
    for (const [l, r] of [[0, 1], [2, 3]] as const) {
      const bar = new J.VehicleAntiRollBar();
      bar.mLeftWheel = l;
      bar.mRightWheel = r;
      bar.mStiffness = s.mass * 1.1;
      vs.mAntiRollBars.push_back(bar);
      J.destroy(bar);
    }
    // (the constraint holds on to the settings it was made from: they're not freed here)
    this.constraint = new J.VehicleConstraint(this.body, vs);
    this.tester = new J.VehicleCollisionTesterCastCylinder(LAYER_WHEEL, 0.05);
    this.constraint.SetVehicleCollisionTester(this.tester);
    world.system.AddConstraint(this.constraint);
    this.listener = new J.VehicleConstraintStepListener(this.constraint);
    world.system.AddStepListener(J.castObject(this.listener, J.PhysicsStepListener));
    this.controller = J.castObject(this.constraint.GetController(), J.WheeledVehicleController);
    this.input(this.last);
  }

  /** The pedals and the wheel, for the next steps. */
  input(d: DriverInput): void {
    this.last = d;
    this.controller.SetDriverInput(d.forward, d.right, d.brake, d.handBrake);
    // (a body asleep wouldn't feel its engine)
    if (d.forward !== 0 || d.right !== 0) this.world.bodies.ActivateBody(this.body.GetID());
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

  /** Put it somewhere, still, upright, facing `yaw`. */
  place(at: V3, yaw: number): void {
    this.world.teleport(this.body, at, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
  }

  /** Set its velocity (m/s), keeping its spin unless given. */
  setVelocity(v: V3, spin?: V3): void {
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
    this.world.remove(this.body);
  }
}

/** Set a tyre's friction curve (slip → grip) to these points. */
function grip(curve: JoltNS.LinearCurve, pts: [number, number][]): void {
  curve.Clear();
  for (const [x, y] of pts) curve.AddPoint(x, y);
}

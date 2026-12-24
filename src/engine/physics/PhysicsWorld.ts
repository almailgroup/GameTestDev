import type JoltNS from "jolt-physics/wasm-compat";

/**
 * The physics world (Jolt): one place that creates and frees every physics object, so nothing leaks
 * (Jolt's WebAssembly build needs memory freed by hand). No three.js in here, so it runs in tests
 * without a screen.
 */

export type Jolt = typeof JoltNS;
export type Body = JoltNS.Body;

/** Things that never move (the ground, stairs, walls). */
export const LAYER_STATIC = 0;
/** Things that move: boxes, people's capsules. */
export const LAYER_MOVING = 1;
/** Ragdoll parts: hit by everything, except the player's movement capsule (which walks through them). */
export const LAYER_RAGDOLL = 2;
/** The player's movement capsule (it ignores ragdolls, its own included). */
export const LAYER_CHARACTER = 3;
/**
 * A body following its animation: it meets moving things and other bodies, but not the static world
 * (the animation already keeps it out of the floor and the walls; the parts would only drag on them).
 */
export const LAYER_FOLLOW = 4;
/**
 * The capsules that animated people walk about in (moved by code). The player's controller and loose
 * things bump into them; a body following its animation doesn't (that's the bumping's job).
 */
export const LAYER_PEOPLE = 5;
/**
 * Things thrown (balls): like moving things, but they pass the player's movement capsule and meet
 * the body inside it (its parts, following the animation), so they strike where they really land.
 */
export const LAYER_THROWN = 6;
/**
 * A vehicle someone drives (engine/vehicle): it meets the static world, loose and moving things,
 * ragdolls, people's capsules, the player's controller, thrown things and other vehicles.
 */
export const LAYER_VEHICLE = 7;
/** Only for asking: what a vehicle's wheels (and its ground probes) stand on, the static world alone. */
export const LAYER_WHEEL = 8;
/** Meets nothing at all: a body put away for a while (the player's, while they're driving). */
export const LAYER_GHOST = 9;
/**
 * A vehicle that drives itself along the road (the traffic, a parked car held where it stands):
 * moved by its velocity, not pushed by gravity or the ground (traffic/crash.ts). It meets what can
 * hit it (vehicles, loose and thrown things, ragdolls, the player's controller) but not the static
 * world, people's capsules or the others of its kind: the traffic's own rules keep those apart.
 */
export const LAYER_TRAFFIC = 10;
/**
 * The streets as they're drawn (the asphalt's few centimetres over the ground, the pavements and
 * kerbs), where the ground itself is laid flat under them: only wheels and ground probes meet them.
 */
export const LAYER_ROAD = 11;
/** Only for asking: the static world without the drawn streets (LAYER_ROAD). */
export const LAYER_FEET = 12;
/**
 * Low furniture indoors (real/interiors): it stops people, balls and vehicles as the static world does, but
 * whoever asks as a wheel does (the walking camera, a ground probe) looks past it.
 */
export const LAYER_FURNITURE = 13;
/** Clear glass (a shop's window, a glass door): the static world to everything, but not to whoever asks what's in sight (LAYER_SIGHT). */
export const LAYER_GLASS = 14;
/** Only for asking: what hides something from view, the static world without the drawn streets and the clear glass. */
export const LAYER_SIGHT = 15;
/**
 * A vehicle (LAYER_VEHICLE) stopped or creeping: people's capsules go by it. They're moved by code, so
 * nothing stops them: someone walking up against it pushed it down the road. (They walk round it, and
 * out of its way, themselves: Crowd, CityLife.)
 */
export const LAYER_STOOD = 16;
/** a vehicle going slower than this, m/s, is one of those */
export const STOOD = 2.5;
const NUM_LAYERS = 17;

export interface V3 { x: number; y: number; z: number }
export interface Q4 { x: number; y: number; z: number; w: number }

export type Motion = "static" | "kinematic" | "dynamic";

export interface BodyOptions {
  motion?: Motion;
  /** kg, for dynamic bodies (otherwise worked out from the size at 1000 kg/m³) */
  mass?: number;
  friction?: number;
  restitution?: number;
  rotation?: Q4;
  /** bodies in the same group with collision turned off between their sub-groups don't collide (a ragdoll's neighbouring parts) */
  group?: { filter: JoltNS.GroupFilter; id: number; sub: number };
  /** which layer (default: static or moving, by its motion) */
  layer?: number;
  /** linear and angular damping (dynamic bodies; default 0.1 and 0.2) */
  damping?: { linear: number; angular: number };
  /** a mesh that comes and goes as you move: made in half the time, its search tree a plainer one (`addMesh`) */
  quick?: boolean;
  /** may it fall asleep when it stops moving (default true) */
  sleep?: boolean;
  /** fast and small: sweep it along its path each step so it can't pass through things */
  fast?: boolean;
}

let loading: Promise<Jolt> | null = null;

/** Load Jolt's WebAssembly once. */
export function loadJolt(): Promise<Jolt> {
  loading ??= import("jolt-physics/wasm-compat").then(m => m.default()) as Promise<Jolt>;
  return loading;
}

export class PhysicsWorld {
  /** metres per second², pointing down */
  readonly gravity = 9.81;
  readonly jolt: JoltNS.JoltInterface;
  readonly system: JoltNS.PhysicsSystem;
  readonly bodies: JoltNS.BodyInterface;
  /** filters a moving thing uses to find what it collides with (for character controllers) */
  readonly movingFilters: {
    broadPhase: JoltNS.DefaultBroadPhaseLayerFilter;
    object: JoltNS.DefaultObjectLayerFilter;
    body: JoltNS.BodyFilter;
    shape: JoltNS.ShapeFilter;
  };
  private readonly owned = new Set<Body>();
  /** bodies we want to know the touches of, by body id: who they belong to (touches within one owner don't count) */
  private readonly watched = new Map<number, number>();
  /** watched bodies something else touched in the last step */
  private readonly touchedNow = new Set<number>();
  private readonly constraints = new Set<JoltNS.Constraint>();
  /** Jolt objects to destroy with the world */
  private readonly keep: unknown[] = [];
  private disposed = false;

  static async create(): Promise<PhysicsWorld> {
    return new PhysicsWorld(await loadJolt());
  }

  constructor(readonly J: Jolt) {
    const pairs = new J.ObjectLayerPairFilterTable(NUM_LAYERS);
    pairs.EnableCollision(LAYER_STATIC, LAYER_MOVING);
    pairs.EnableCollision(LAYER_MOVING, LAYER_MOVING);
    pairs.EnableCollision(LAYER_STATIC, LAYER_RAGDOLL);
    pairs.EnableCollision(LAYER_MOVING, LAYER_RAGDOLL);
    pairs.EnableCollision(LAYER_RAGDOLL, LAYER_RAGDOLL);
    pairs.EnableCollision(LAYER_STATIC, LAYER_CHARACTER);
    pairs.EnableCollision(LAYER_MOVING, LAYER_CHARACTER);
    pairs.EnableCollision(LAYER_MOVING, LAYER_FOLLOW);
    pairs.EnableCollision(LAYER_RAGDOLL, LAYER_FOLLOW);
    pairs.EnableCollision(LAYER_FOLLOW, LAYER_FOLLOW);
    pairs.EnableCollision(LAYER_PEOPLE, LAYER_STATIC);
    pairs.EnableCollision(LAYER_PEOPLE, LAYER_MOVING);
    pairs.EnableCollision(LAYER_PEOPLE, LAYER_RAGDOLL);
    pairs.EnableCollision(LAYER_PEOPLE, LAYER_CHARACTER);
    for (const l of [LAYER_STATIC, LAYER_MOVING, LAYER_RAGDOLL, LAYER_FOLLOW, LAYER_PEOPLE, LAYER_THROWN]) pairs.EnableCollision(LAYER_THROWN, l);
    for (const l of [LAYER_STATIC, LAYER_MOVING, LAYER_RAGDOLL, LAYER_CHARACTER, LAYER_PEOPLE, LAYER_THROWN, LAYER_VEHICLE]) pairs.EnableCollision(LAYER_VEHICLE, l);
    for (const l of [LAYER_STATIC, LAYER_MOVING, LAYER_RAGDOLL, LAYER_CHARACTER, LAYER_THROWN, LAYER_VEHICLE, LAYER_TRAFFIC, LAYER_FURNITURE, LAYER_GLASS, LAYER_STOOD]) pairs.EnableCollision(LAYER_STOOD, l);
    pairs.EnableCollision(LAYER_WHEEL, LAYER_STATIC);
    pairs.EnableCollision(LAYER_WHEEL, LAYER_ROAD);
    pairs.EnableCollision(LAYER_FEET, LAYER_STATIC);
    // (not a body following its animation: arms and legs swinging against a car standing there would
    // read as a blow, and down it went. The controller's capsule keeps it out of the car, and one
    // that's run into you says so itself: Traffic's `onStruck`)
    for (const l of [LAYER_MOVING, LAYER_RAGDOLL, LAYER_CHARACTER, LAYER_THROWN, LAYER_VEHICLE]) pairs.EnableCollision(LAYER_TRAFFIC, l);
    for (const l of [LAYER_MOVING, LAYER_RAGDOLL, LAYER_CHARACTER, LAYER_PEOPLE, LAYER_THROWN, LAYER_VEHICLE]) pairs.EnableCollision(LAYER_FURNITURE, l);
    for (const l of [LAYER_MOVING, LAYER_RAGDOLL, LAYER_CHARACTER, LAYER_PEOPLE, LAYER_THROWN, LAYER_VEHICLE, LAYER_WHEEL, LAYER_FEET]) pairs.EnableCollision(LAYER_GLASS, l);
    pairs.EnableCollision(LAYER_SIGHT, LAYER_STATIC);
    const bpStatic = new J.BroadPhaseLayer(0), bpMoving = new J.BroadPhaseLayer(1);
    const bpInterface = new J.BroadPhaseLayerInterfaceTable(NUM_LAYERS, 2);
    bpInterface.MapObjectToBroadPhaseLayer(LAYER_STATIC, bpStatic);
    bpInterface.MapObjectToBroadPhaseLayer(LAYER_MOVING, bpMoving);
    bpInterface.MapObjectToBroadPhaseLayer(LAYER_RAGDOLL, bpMoving);
    bpInterface.MapObjectToBroadPhaseLayer(LAYER_CHARACTER, bpMoving);
    bpInterface.MapObjectToBroadPhaseLayer(LAYER_FOLLOW, bpMoving);
    bpInterface.MapObjectToBroadPhaseLayer(LAYER_PEOPLE, bpMoving);
    bpInterface.MapObjectToBroadPhaseLayer(LAYER_THROWN, bpMoving);
    bpInterface.MapObjectToBroadPhaseLayer(LAYER_VEHICLE, bpMoving);
    bpInterface.MapObjectToBroadPhaseLayer(LAYER_STOOD, bpMoving);
    bpInterface.MapObjectToBroadPhaseLayer(LAYER_WHEEL, bpMoving);
    bpInterface.MapObjectToBroadPhaseLayer(LAYER_GHOST, bpMoving);
    bpInterface.MapObjectToBroadPhaseLayer(LAYER_TRAFFIC, bpMoving);
    bpInterface.MapObjectToBroadPhaseLayer(LAYER_ROAD, bpStatic);
    bpInterface.MapObjectToBroadPhaseLayer(LAYER_FEET, bpMoving);
    bpInterface.MapObjectToBroadPhaseLayer(LAYER_FURNITURE, bpStatic);
    bpInterface.MapObjectToBroadPhaseLayer(LAYER_GLASS, bpStatic);
    bpInterface.MapObjectToBroadPhaseLayer(LAYER_SIGHT, bpMoving);
    J.destroy(bpStatic);
    J.destroy(bpMoving);
    const settings = new J.JoltSettings();
    settings.mMaxBodies = 4096;
    settings.mMaxBodyPairs = 8192;
    settings.mMaxContactConstraints = 4096;
    settings.mObjectLayerPairFilter = pairs;
    settings.mBroadPhaseLayerInterface = bpInterface;
    settings.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(bpInterface, 2, pairs, NUM_LAYERS);
    this.jolt = new J.JoltInterface(settings);
    J.destroy(settings);
    this.system = this.jolt.GetPhysicsSystem();
    this.bodies = this.system.GetBodyInterface();
    this.setGravity(this.gravity);
    this.movingFilters = {
      broadPhase: new J.DefaultBroadPhaseLayerFilter(this.jolt.GetObjectVsBroadPhaseLayerFilter(), LAYER_CHARACTER),
      object: new J.DefaultObjectLayerFilter(this.jolt.GetObjectLayerPairFilter(), LAYER_CHARACTER),
      body: new J.BodyFilter(),
      shape: new J.ShapeFilter(),
    };
    this.keep.push(...Object.values(this.movingFilters));
    // contacts: which watched bodies something else touched (an active ragdoll uses this to tell a
    // knock from its own joints pulling on it)
    const listener = new J.ContactListenerJS();
    listener.OnContactValidate = () => J.ValidateResult_AcceptAllContactsForThisBodyPair;
    listener.OnContactAdded = (b1: number, b2: number) => this.touch(b1, b2);
    listener.OnContactPersisted = (b1: number, b2: number) => this.touch(b1, b2);
    listener.OnContactRemoved = () => {};
    this.system.SetContactListener(listener);
    this.keep.push(listener);
  }

  private touch(p1: number, p2: number): void {
    if (this.watched.size === 0) return;
    const J = this.J;
    const id1 = J.wrapPointer(p1, J.Body).GetID().GetIndexAndSequenceNumber();
    const id2 = J.wrapPointer(p2, J.Body).GetID().GetIndexAndSequenceNumber();
    const o1 = this.watched.get(id1), o2 = this.watched.get(id2);
    if (o1 !== undefined && o1 !== o2) this.touchedNow.add(id1);
    if (o2 !== undefined && o2 !== o1) this.touchedNow.add(id2);
  }

  /** Keep track of what touches this body (`owner`: touches between bodies of one owner don't count). */
  watch(body: Body, owner: number): void {
    this.watched.set(body.GetID().GetIndexAndSequenceNumber(), owner);
  }

  unwatch(body: Body): void {
    this.watched.delete(body.GetID().GetIndexAndSequenceNumber());
  }

  /** Did something (not of its owner's) touch this watched body in the last step? */
  touched(body: Body): boolean {
    return this.touchedNow.has(body.GetID().GetIndexAndSequenceNumber());
  }

  setGravity(g: number): void {
    const v = new this.J.Vec3(0, -g, 0);
    this.system.SetGravity(v);
    this.J.destroy(v);
    (this as { gravity: number }).gravity = g;
  }

  /** Advance the world by `dt` seconds (call with a fixed step). */
  step(dt: number): void {
    this.touchedNow.clear();
    this.jolt.Step(dt, 1);
    for (const f of this.stepped) f(dt);
  }

  private readonly stepped = new Set<(dt: number) => void>();
  /** Call `f` after every step, with the step's length (to remember where things were, for drawing between steps). Returns how to stop. */
  onStep(f: (dt: number) => void): () => void {
    this.stepped.add(f);
    return () => this.stepped.delete(f);
  }

  /** A box, `size` being its full width, height and depth, centred on `pos`. */
  addBox(size: V3, pos: V3, o: BodyOptions = {}): Body {
    const half = new this.J.Vec3(size.x / 2, size.y / 2, size.z / 2);
    const shape = new this.J.BoxShape(half, Math.min(0.05, Math.min(size.x, size.y, size.z) / 4));
    this.J.destroy(half);
    return this.add(shape, pos, o);
  }

  /**
   * Ground from a square grid of heights (`n` × `n`, row by row along +z, each row along +x), its
   * first sample at (`x0`, `z0`) and `cell` metres between samples.
   */
  addHeightField(heights: Float32Array, n: number, x0: number, z0: number, cell: number, o: BodyOptions = {}): Body {
    const J = this.J;
    const settings = new J.HeightFieldShapeSettings();
    settings.mOffset.Set(x0, 0, z0);
    settings.mScale.Set(cell, 1, cell);
    settings.mSampleCount = n;
    settings.mBlockSize = 4;
    settings.mBitsPerSample = 8;
    const samples = settings.mHeightSamples;
    samples.resize(n * n);
    J.HEAPF32.set(heights, J.getPointer(samples.data()) / 4);
    const result = settings.Create();
    if (result.HasError()) throw new Error(`height field: ${result.GetError().c_str()}`);
    const shape = result.Get();
    shape.AddRef();
    J.destroy(result);
    J.destroy(settings);
    return this.given(shape, o);
  }

  /**
   * A body of a shape made here (its reference ours): the body takes its own, ours is let go, so the
   * shape's memory comes back when the body's removed. (Jolt's heap is of a fixed size: streaming a
   * city through it without that filled it, and the game stopped.)
   */
  private given(shape: JoltNS.Shape, o: BodyOptions): Body {
    const body = this.add(shape, { x: 0, y: 0, z: 0 }, o);
    shape.Release();
    return body;
  }

  /**
   * Many boxes as one body (a street of houses, a district's walls): `boxes` gives each one's full
   * size, its centre, and its turn about the upright axis. The body count stays small however many.
   */
  addBoxes(boxes: { size: V3; pos: V3; yaw: number }[], o: BodyOptions = {}): Body {
    const J = this.J;
    const settings = new J.StaticCompoundShapeSettings();
    const half = new J.Vec3(), at = new J.Vec3(), rot = new J.Quat();
    for (const b of boxes) {
      half.Set(b.size.x / 2, b.size.y / 2, b.size.z / 2);
      const shape = new J.BoxShape(half, Math.min(0.05, Math.min(b.size.x, b.size.y, b.size.z) / 4));
      at.Set(b.pos.x, b.pos.y, b.pos.z);
      rot.Set(0, Math.sin(b.yaw / 2), 0, Math.cos(b.yaw / 2));
      settings.AddShapeShape(at, rot, shape, 0);
    }
    const result = settings.Create();
    if (result.HasError()) throw new Error(`boxes: ${result.GetError().c_str()}`);
    const shape = result.Get();
    shape.AddRef();
    J.destroy(result);
    J.destroy(settings);
    J.destroy(half); J.destroy(at); J.destroy(rot);
    return this.given(shape, o);
  }

  /** Static ground from a triangle soup (x, y, z for each corner, three corners a triangle). */
  addMesh(tris: ArrayLike<number>, o: BodyOptions = {}): Body {
    const J = this.J;
    const list = new J.TriangleList();
    const n = Math.floor(tris.length / 9);
    list.resize(n);
    // (written straight into Jolt's memory: each triangle nine floats, its material and a number of its own)
    if (n) {
      const F = J.HEAPF32, U = J.HEAPU32;
      let at = J.getPointer(list.at(0)) / 4;
      const step = n > 1 ? J.getPointer(list.at(1)) / 4 - at : 11;
      for (let i = 0, k = 0; i < n; i++, at += step) {
        for (let q = 0; q < 9; q++) F[at + q] = tris[k++]!;
        U[at + 9] = U[at + 10] = 0;
      }
    }
    const settings = new J.MeshShapeSettings(list);
    if (o.quick) settings.mBuildQuality = J.MeshShapeSettings_EBuildQuality_FavorBuildSpeed;
    settings.Sanitize();
    const result = settings.Create();
    if (result.HasError()) throw new Error(`mesh: ${result.GetError().c_str()}`);
    const shape = result.Get();
    shape.AddRef();
    J.destroy(result);
    J.destroy(settings);
    J.destroy(list);
    return this.given(shape, o);
  }

  /** A ball. */
  addSphere(radius: number, pos: V3, o: BodyOptions = {}): Body {
    return this.add(new this.J.SphereShape(radius), pos, o);
  }

  /** An upright cylinder of full height `height`, centred on `pos`. */
  addCylinder(radius: number, height: number, pos: V3, o: BodyOptions = {}): Body {
    return this.add(new this.J.CylinderShape(height / 2, radius, Math.min(0.05, radius / 4)), pos, o);
  }

  /** An upright capsule whose bottom is at `foot` (a person standing there). */
  addStandingCapsule(radius: number, height: number, foot: V3, o: BodyOptions = {}): Body {
    const shape = this.standingCapsule(radius, height);
    const body = this.add(shape, foot, o);
    shape.Release();
    return body;
  }

  /** A capsule centred on `pos`, its length along its own Y axis (`rotation` turns it). */
  addCapsule(halfHeight: number, radius: number, pos: V3, o: BodyOptions = {}): Body {
    return this.add(new this.J.CapsuleShape(Math.max(0.005, halfHeight), radius), pos, o);
  }

  /** Join two bodies with a constraint made from `settings` (which the caller frees). */
  addConstraint(settings: JoltNS.TwoBodyConstraintSettings, a: Body, b: Body): JoltNS.Constraint {
    const c = settings.Create(a, b);
    this.system.AddConstraint(c);
    this.constraints.add(c);
    return c;
  }

  /** Pin `body` to the world at the world point `at` (a foot on the floor); free it with removeConstraint. */
  pin(body: Body, at: V3): JoltNS.Constraint {
    const J = this.J, s = new J.PointConstraintSettings(), p = new J.RVec3(at.x, at.y, at.z);
    s.mSpace = J.EConstraintSpace_WorldSpace;
    s.mPoint1 = p;
    s.mPoint2 = p;
    const c = this.addConstraint(s, this.jolt.sGetFixedToWorldBody(), body);
    J.destroy(s);
    J.destroy(p);
    return c;
  }

  /** How hard a pin held last step: its sideways (along the floor) and up-down force, N. */
  pinLoad(c: JoltNS.Constraint, dt: number): { side: number; up: number } {
    const l = this.J.castObject(c, this.J.PointConstraint).GetTotalLambdaPosition();
    return { side: Math.hypot(l.GetX(), l.GetZ()) / dt, up: l.GetY() / dt };
  }

  removeConstraint(c: JoltNS.Constraint): void {
    if (!this.constraints.delete(c)) return;
    this.system.RemoveConstraint(c);
  }

  /** Give a body a velocity (m/s) and wake it. */
  setVelocity(body: Body, v: V3, angular?: V3): void {
    const J = this.J;
    const lv = new J.Vec3(v.x, v.y, v.z);
    this.bodies.SetLinearVelocity(body.GetID(), lv);
    J.destroy(lv);
    if (angular) {
      const av = new J.Vec3(angular.x, angular.y, angular.z);
      this.bodies.SetAngularVelocity(body.GetID(), av);
      J.destroy(av);
    }
    this.bodies.ActivateBody(body.GetID());
  }

  /** Push a body: an impulse (N·s, so mass × change of speed), at a point if given (which also spins it). */
  impulse(body: Body, j: V3, at?: V3): void {
    const J = this.J;
    const v = new J.Vec3(j.x, j.y, j.z);
    if (at) {
      const p = new J.RVec3(at.x, at.y, at.z);
      this.bodies.AddImpulse(body.GetID(), v, p);
      J.destroy(p);
    } else this.bodies.AddImpulse(body.GetID(), v);
    J.destroy(v);
    this.bodies.ActivateBody(body.GetID());
  }

  /** Push a body with a force (N) for the next step, at a point if given (which also turns it). */
  force(body: Body, f: V3, at?: V3): void {
    const J = this.J;
    const v = new J.Vec3(f.x, f.y, f.z);
    if (at) {
      const p = new J.RVec3(at.x, at.y, at.z);
      this.bodies.AddForce(body.GetID(), v, p, J.EActivation_Activate);
      J.destroy(p);
    } else this.bodies.AddForce(body.GetID(), v, J.EActivation_Activate);
    J.destroy(v);
  }

  /** Turn a body with a torque (N·m) for the next step. */
  torque(body: Body, t: V3): void {
    const J = this.J;
    const v = new J.Vec3(t.x, t.y, t.z);
    this.bodies.AddTorque(body.GetID(), v, J.EActivation_Activate);
    J.destroy(v);
  }

  /** A body's spin, rad/s about each axis. */
  spin(body: Body, out: V3): V3 {
    const v = body.GetAngularVelocity();
    out.x = v.GetX(); out.y = v.GetY(); out.z = v.GetZ();
    return out;
  }

  /** A body's velocity, m/s. */
  velocity(body: Body, out: V3): V3 {
    const v = body.GetLinearVelocity();
    out.x = v.GetX(); out.y = v.GetY(); out.z = v.GetZ();
    return out;
  }

  /**
   * A capsule shape whose origin is at its bottom, for people. It comes with one reference held for
   * the caller: call `Release()` on it once whatever uses it has taken its own.
   */
  standingCapsule(radius: number, height: number): JoltNS.Shape {
    const J = this.J;
    const half = Math.max(0.01, height / 2 - radius);
    const inner = new J.CapsuleShapeSettings(half, radius);
    const offset = new J.Vec3(0, height / 2, 0);
    const settings = new J.RotatedTranslatedShapeSettings(offset, J.Quat.prototype.sIdentity(), inner);
    const result = settings.Create();
    if (result.HasError()) throw new Error(`capsule: ${result.GetError().c_str()}`);
    const shape = result.Get();
    shape.AddRef();
    J.destroy(result);
    J.destroy(settings);
    J.destroy(offset);
    return shape;
  }

  /**
   * A body of any shape (a vehicle's compound). The body takes its own reference to `shape`: release
   * yours afterwards if you hold one.
   */
  addShape(shape: JoltNS.Shape, pos: V3, o: BodyOptions = {}): Body {
    return this.add(shape, pos, o);
  }

  private add(shape: JoltNS.Shape, pos: V3, o: BodyOptions): Body {
    const J = this.J;
    const motion = o.motion ?? "static";
    const p = new J.RVec3(pos.x, pos.y, pos.z);
    const r = o.rotation ? new J.Quat(o.rotation.x, o.rotation.y, o.rotation.z, o.rotation.w) : new J.Quat(0, 0, 0, 1);
    const type = motion === "static" ? J.EMotionType_Static : motion === "kinematic" ? J.EMotionType_Kinematic : J.EMotionType_Dynamic;
    const settings = new J.BodyCreationSettings(shape, p, r, type, o.layer ?? (motion === "static" ? LAYER_STATIC : LAYER_MOVING));
    settings.mFriction = o.friction ?? 0.6;
    settings.mRestitution = o.restitution ?? 0.05;
    if (motion === "dynamic" && o.mass) {
      settings.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia;
      settings.mMassPropertiesOverride.mMass = o.mass;
    }
    if (motion === "dynamic") {
      settings.mLinearDamping = o.damping?.linear ?? 0.1;
      settings.mAngularDamping = o.damping?.angular ?? 0.2;
    }
    if (o.sleep === false) settings.mAllowSleeping = false;
    if (o.fast) settings.mMotionQuality = J.EMotionQuality_LinearCast;
    if (o.group) {
      const g = new J.CollisionGroup(o.group.filter, o.group.id, o.group.sub);
      settings.mCollisionGroup = g;
      J.destroy(g);
    }
    const body = this.bodies.CreateBody(settings);
    J.destroy(settings);
    J.destroy(p);
    J.destroy(r);
    this.bodies.AddBody(body.GetID(), motion === "static" ? J.EActivation_DontActivate : J.EActivation_Activate);
    this.owned.add(body);
    return body;
  }

  /** How much of gravity pulls on a dynamic body (0: none, as for one moved by its velocity alone). */
  setGravityFactor(body: Body, k: number): void {
    this.bodies.SetGravityFactor(body.GetID(), k);
  }

  /** A dynamic body's damping (linear, angular), as `BodyOptions.damping`. */
  setDamping(body: Body, linear: number, angular: number): void {
    const m = body.GetMotionProperties();
    m.SetLinearDamping(linear);
    m.SetAngularDamping(angular);
  }

  /** Move a body to another collision layer (what it meets). */
  setLayer(body: Body, layer: number): void {
    this.bodies.SetObjectLayer(body.GetID(), layer);
  }

  /** Take a body out of the world and free it. */
  remove(body: Body): void {
    if (!this.owned.delete(body)) return;
    this.unwatch(body);
    const id = body.GetID();
    this.bodies.RemoveBody(id);
    this.bodies.DestroyBody(id);
  }

  /** Move a kinematic body so it arrives at `pos` after `dt` seconds (it pushes what's in the way). */
  moveKinematic(body: Body, pos: V3, rot: Q4, dt: number): void {
    const p = new this.J.RVec3(pos.x, pos.y, pos.z);
    const r = new this.J.Quat(rot.x, rot.y, rot.z, rot.w);
    this.bodies.MoveKinematic(body.GetID(), p, r, dt);
    this.J.destroy(p);
    this.J.destroy(r);
  }

  /** Put a body somewhere, still. */
  teleport(body: Body, pos: V3, rot: Q4 = { x: 0, y: 0, z: 0, w: 1 }): void {
    const J = this.J;
    const p = new J.RVec3(pos.x, pos.y, pos.z), r = new J.Quat(rot.x, rot.y, rot.z, rot.w), z = new J.Vec3(0, 0, 0);
    this.bodies.SetPositionAndRotation(body.GetID(), p, r, J.EActivation_Activate);
    this.bodies.SetLinearVelocity(body.GetID(), z);
    this.bodies.SetAngularVelocity(body.GetID(), z);
    J.destroy(p); J.destroy(r); J.destroy(z);
  }

  /** Read where a body is into `pos` and `rot`. */
  read(body: Body, pos: V3, rot?: Q4): void {
    const p = body.GetPosition();
    pos.x = p.GetX(); pos.y = p.GetY(); pos.z = p.GetZ();
    if (rot) {
      const r = body.GetRotation();
      rot.x = r.GetX(); rot.y = r.GetY(); rot.z = r.GetZ(); rot.w = r.GetW();
    }
  }

  /** How many bodies this world made and still holds. */
  get count(): number {
    return this.owned.size;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const c of [...this.constraints]) this.removeConstraint(c);
    for (const b of [...this.owned]) this.remove(b);
    for (const k of this.keep) this.J.destroy(k);
    this.J.destroy(this.jolt);
  }
}

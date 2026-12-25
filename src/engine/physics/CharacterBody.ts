import type JoltNS from "jolt-physics/wasm-compat";
import { type PhysicsWorld, type V3 } from "./PhysicsWorld";

/**
 * A person's body in the physics world while they're in control: an upright capsule moved by
 * Jolt's character controller (CharacterVirtual). It walks up stairs and kerbs, sticks to the floor
 * going down slopes and steps, slides off slopes too steep to stand on, is blocked by walls and
 * people, and pushes loose things with its weight.
 *
 * You give it the horizontal velocity you want each step (from locomotion.ts); it works out the rest.
 * No three.js in here, so it's tested without a screen.
 */

export interface CapsuleSize {
  /** standing height, metres */
  height: number;
  /** capsule radius, metres */
  radius: number;
  /** kg */
  mass: number;
}

export type GroundState = "ground" | "steep" | "air";

/** The steepest slope a person can stand and walk on. */
export const MAX_SLOPE = (45 * Math.PI) / 180;
/** The highest step or kerb walked up without jumping, metres. */
export const STEP_UP = 0.36;

export class CharacterBody {
  /** feet, in the world */
  readonly position: V3 = { x: 0, y: 0, z: 0 };
  /** m/s, as it actually moved in the last step */
  readonly velocity: V3 = { x: 0, y: 0, z: 0 };
  readonly groundNormal: V3 = { x: 0, y: 1, z: 0 };
  ground: GroundState = "air";
  /** how fast what it stands on is going up (a lift; down: negative), m/s */
  carried = 0;
  /** downward speed when it last landed, m/s (0 until it lands) */
  landingSpeed = 0;
  /** true for the step in which it landed */
  landed = false;
  /**
   * Walls touched in the last step: their horizontal direction (pointing out of the wall). Only
   * things too steep to stand on and higher than a step count (stair risers and kerbs don't). `loose`: it can be pushed.
   */
  readonly walls: { x: number; z: number; at: number; loose?: boolean }[] = [];
  size: CapsuleSize;

  private readonly J;
  private readonly character: JoltNS.CharacterVirtual;
  private readonly update: JoltNS.ExtendedUpdateSettings;
  private readonly gravityVec: JoltNS.Vec3;
  private readonly tmp: JoltNS.Vec3;
  private disposed = false;

  constructor(private readonly world: PhysicsWorld, size: CapsuleSize, foot: V3) {
    const J = (this.J = world.J);
    this.size = { ...size };
    const shape = world.standingCapsule(size.radius, size.height);
    const s = new J.CharacterVirtualSettings();
    s.mShape = shape;
    // no inner body: what hits the person meets their ragdoll (which follows the animation), not
    // this capsule, which is only for moving about
    s.mMass = size.mass;
    s.mMaxStrength = maxStrength(size.mass);
    s.mMaxSlopeAngle = MAX_SLOPE;
    s.mBackFaceMode = J.EBackFaceMode_CollideWithBackFaces;
    s.mCharacterPadding = 0.02;
    s.mPenetrationRecoverySpeed = 1;
    s.mPredictiveContactDistance = 0.1;
    // only contacts below the bottom of the capsule's round end count as standing on something
    const up = new J.Vec3(0, 1, 0);
    const plane = new J.Plane(up, -size.radius);
    s.mSupportingVolume = plane;
    const p = new J.RVec3(foot.x, foot.y, foot.z);
    const q = new J.Quat(0, 0, 0, 1);
    this.character = new J.CharacterVirtual(s, p, q, world.system);
    this.character.AddRef();
    J.destroy(p); J.destroy(q); J.destroy(plane); J.destroy(up); J.destroy(s);
    shape.Release();

    this.update = new J.ExtendedUpdateSettings();
    const down = new J.Vec3(0, -0.5, 0), stepUp = new J.Vec3(0, STEP_UP, 0);
    this.update.mStickToFloorStepDown = down;
    this.update.mWalkStairsStepUp = stepUp;
    J.destroy(down); J.destroy(stepUp);
    this.gravityVec = new J.Vec3(0, -world.gravity, 0);
    this.tmp = new J.Vec3(0, 0, 0);
    this.read();
  }

  /** Change shape and weight (when the person's body is edited). Returns false if it didn't fit. */
  resize(size: CapsuleSize): boolean {
    const shape = this.world.standingCapsule(size.radius, size.height);
    const f = this.world.movingFilters;
    const ok = this.character.SetShape(shape, 1.5 * 0.02, f.broadPhase, f.object, f.body, f.shape, this.world.jolt.GetTempAllocator());
    if (ok) {
      this.character.SetMass(size.mass);
      this.character.SetMaxStrength(maxStrength(size.mass));
      this.size = { ...size };
    }
    shape.Release();
    return ok;
  }

  /**
   * Move for one fixed step. `wantX`/`wantZ` is the horizontal velocity asked for; `jump` the upward
   * speed to leave the ground with (0 for none; only works when standing on something, unless
   * `fromAir`: a jump just after running off an edge). Returns true if it jumped.
   */
  step(dt: number, wantX: number, wantZ: number, jump = 0, fromAir = false): boolean {
    const J = this.J, c = this.character, f = this.world.movingFilters;
    c.UpdateGroundVelocity();
    const before = { ...this.position };
    const state = c.GetGroundState();
    const gv = c.GetGroundVelocity();
    const gx = gv.GetX(), gy = gv.GetY(), gz = gv.GetZ();
    const cur = c.GetLinearVelocity();
    let vy = cur.GetY();
    const onGround = state === J.EGroundState_OnGround;
    this.carried = onGround ? gy : 0;
    let jumped = false;
    if (onGround && vy - gy < 0.1) {
      // standing: move with whatever we stand on
      vy = gy;
      if (jump > 0) { vy += jump; jumped = true; }
    } else if (jump > 0 && fromAir && vy < jump) {
      vy = jump;
      jumped = true;
    }
    vy -= this.world.gravity * dt;
    this.gravityVec.Set(0, -this.world.gravity, 0);

    // don't push into slopes too steep to climb (so we slide down them instead of creeping up)
    let wx = wantX, wz = wantZ;
    if (state === J.EGroundState_OnSteepGround || state === J.EGroundState_NotSupported) {
      const n = c.GetGroundNormal();
      const nx = n.GetX(), nz = n.GetZ();
      const len2 = nx * nx + nz * nz;
      const dot = wx * nx + wz * nz;
      if (len2 > 1e-6 && dot < 0) { wx -= (nx * dot) / len2; wz -= (nz * dot) / len2; }
    }
    if (onGround) { wx += gx; wz += gz; }
    this.tmp.Set(wx, vy, wz);
    c.SetLinearVelocity(this.tmp);
    c.ExtendedUpdate(dt, this.gravityVec, this.update, f.broadPhase, f.object, f.body, f.shape, this.world.jolt.GetTempAllocator());

    const wasAir = this.ground === "air";
    this.read();
    this.velocity.x = (this.position.x - before.x) / dt;
    this.velocity.z = (this.position.z - before.z) / dt;
    this.velocity.y = c.GetLinearVelocity().GetY();
    this.landed = wasAir && this.ground === "ground" && !jumped;
    if (this.landed) this.landingSpeed = Math.max(0, -vy);
    this.findWalls(wantX, wantZ);
    return jumped;
  }

  /**
   * Move for one fixed step through water, at this velocity (no weight, no floor to stick to, no
   * stairs). True if there's something to stand on underfoot. It counts as off the ground.
   */
  swim(dt: number, vx: number, vy: number, vz: number): boolean {
    const c = this.character, f = this.world.movingFilters, { x, y, z } = this.position;
    this.tmp.Set(vx, vy, vz);
    c.SetLinearVelocity(this.tmp);
    this.gravityVec.Set(0, 0, 0);
    c.Update(dt, this.gravityVec, f.broadPhase, f.object, f.body, f.shape, this.world.jolt.GetTempAllocator());
    this.read();
    this.velocity.x = (this.position.x - x) / dt;
    this.velocity.y = (this.position.y - y) / dt;
    this.velocity.z = (this.position.z - z) / dt;
    this.findWalls();
    const floor = this.ground === "ground";
    this.ground = "air";
    this.landed = false;
    this.carried = 0;
    return floor;
  }

  /** how many steps running it has been stopped by something touched low down */
  private stuck = 0;
  private readonly spare: { x: number; z: number; at: number; loose?: boolean }[] = [];

  /** (`wantX`, `wantZ`: how it was asked to go, for telling a low thing that stops it from a step it goes up) */
  private findWalls(wantX = 0, wantZ = 0): void {
    for (const w of this.walls) this.spare.push(w);
    this.walls.length = 0;
    const contacts = this.character.GetActiveContacts();
    const minUp = Math.cos(MAX_SLOPE);
    let low = false;
    for (let i = 0, n = contacts.size(); i < n; i++) {
      const c = contacts.at(i);
      if (!c.mHadCollision || c.mIsSensorB) continue;
      const nrm = c.mContactNormal;
      if (nrm.GetY() >= minUp) continue;
      const len = Math.hypot(nrm.GetX(), nrm.GetZ());
      if (len < 1e-3) continue;
      const x = nrm.GetX() / len, z = nrm.GetZ() / len;
      if (c.mPosition.GetY() - this.position.y < STEP_UP + 0.02) {
        // No higher than a step: a stair or a kerb, that it goes up. Unless it's upright where the body's widest and
        // the body has been stopped by it (a bench, a planter: a hand's breadth too high to step onto)
        // (once it has, for as long as it's leaned on at all)
        const into = -(wantX * x + wantZ * z);
        if (Math.abs(nrm.GetY()) > 0.15 || into < (this.stuck >= 2 ? 0.05 : 0.3) || -(this.velocity.x * x + this.velocity.z * z) > 0.2 * into) continue;
        low = true;
        if (this.stuck < 2) continue;
      }
      const w = this.spare.pop() ?? { x: 0, z: 0, at: 0, loose: false };
      w.x = x; w.z = z; w.at = c.mPosition.GetX() * x + c.mPosition.GetZ() * z; w.loose = c.mMotionTypeB === this.J.EMotionType_Dynamic;
      this.walls.push(w);
    }
    this.stuck = low ? this.stuck + 1 : 0;
  }

  private read(): void {
    const c = this.character, J = this.J;
    const p = c.GetPosition();
    this.position.x = p.GetX(); this.position.y = p.GetY(); this.position.z = p.GetZ();
    const s = c.GetGroundState();
    this.ground = s === J.EGroundState_OnGround ? "ground" : s === J.EGroundState_OnSteepGround ? "steep" : "air";
    const n = c.GetGroundNormal();
    if (this.ground === "air") { this.groundNormal.x = 0; this.groundNormal.y = 1; this.groundNormal.z = 0; }
    else { this.groundNormal.x = n.GetX(); this.groundNormal.y = n.GetY(); this.groundNormal.z = n.GetZ(); }
  }

  /** Put the body somewhere, standing still. */
  teleport(foot: V3): void {
    const p = new this.J.RVec3(foot.x, foot.y, foot.z);
    this.character.SetPosition(p);
    this.J.destroy(p);
    this.tmp.Set(0, 0, 0);
    this.character.SetLinearVelocity(this.tmp);
    this.read();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const J = this.J;
    J.destroy(this.update);
    J.destroy(this.gravityVec);
    J.destroy(this.tmp);
    // the controller is reference counted: releasing the last reference frees it
    this.character.Release();
  }
}

/** How hard (newtons) a body can push things: enough to shove a crate, not a heavy one. */
export function maxStrength(mass: number): number {
  return mass * 7;
}

/** The capsule for a person of this height and build. */
export function capsuleFor(heightM: number, weight: number, muscle: number, mass: number): CapsuleSize {
  const radius = Math.min(0.34, Math.max(0.2, 0.24 + 0.07 * Math.max(0, weight) - 0.025 * Math.max(0, -weight) + 0.03 * muscle));
  return { height: heightM, radius, mass };
}

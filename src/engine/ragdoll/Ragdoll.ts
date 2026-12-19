import * as THREE from "three";
import type JoltNS from "jolt-physics/wasm-compat";
import { LAYER_RAGDOLL, type Body, type PhysicsWorld, type V3 } from "../physics/PhysicsWorld";

/**
 * A limp ragdoll: 16 capsules joined like a human skeleton (pelvis, lower spine, chest, head, upper
 * arms, forearms, thighs, shins, feet), built from wherever the skeleton's bones are at that moment,
 * so it starts in the pose the person was in. Each part is sized from the bones and weighs its
 * share of the body (the usual segment proportions). Knees and elbows are hinges that only bend the
 * way a real one does; the other joints are cones with twist limits.
 *
 * While it lies there, `pose()` writes the parts back onto the bones, so the body follows the physics.
 *
 * Every joint also has a muscle: a motor that pulls it towards a target pose (`drive`), as strongly
 * as its region's tone (`muscles`: 0 is limp, 1 is a person holding themselves up). Made limp, it's
 * what a knocked-out body does; with tone, ActiveRagdoll uses it to stay up, stumble and break falls.
 */

export type BoneMap = { get(name: string): THREE.Object3D | undefined };

export interface PartDef {
  name: string;
  /** the bone this part moves */
  bone: string;
  /** the capsule runs from `from` to `to` (bone names); `extend` adds that share of the body's height past `to` */
  from: string;
  to: string;
  extend?: number;
  /** the foot: start the capsule at the heel (this share of the body's height behind and below the ankle) */
  heel?: number;
  /** radius, as a share of the body's height */
  r: number;
  /** share of the body's mass */
  mass: number;
  parent?: string;
  /** where it joins its parent (a bone name; default `from`) */
  at?: string;
  joint?: Joint;
}

type Joint =
  | { kind: "cone"; swing: number; twist: number }
  /** a hinge that bends one way: `bendsTo` is the way it bends when it's straight, in the body's own frame (x left, y up, z forward) */
  | { kind: "hinge"; bendsTo: "forward" | "back"; max: number };

const PARTS: PartDef[] = [
  { name: "pelvis", bone: "pelvis", from: "thigh_l", to: "thigh_r", r: 0.06, mass: 0.142 },
  { name: "spine", bone: "spine_01", from: "spine_01", to: "spine_03", r: 0.065, mass: 0.139, parent: "pelvis", joint: { kind: "cone", swing: 0.45, twist: 0.35 } },
  // across the shoulders (as the pelvis is across the hips): wide and shallow, as a chest is
  { name: "chest", bone: "spine_03", from: "upperarm_l", to: "upperarm_r", at: "spine_03", r: 0.065, mass: 0.16, parent: "spine", joint: { kind: "cone", swing: 0.35, twist: 0.3 } },
  { name: "head", bone: "neck_01", from: "neck_01", to: "Head", extend: 0.09, r: 0.055, mass: 0.081, parent: "chest", joint: { kind: "cone", swing: 0.7, twist: 0.7 } },
];
for (const s of ["l", "r"]) {
  PARTS.push(
    { name: `upperarm_${s}`, bone: `upperarm_${s}`, from: `upperarm_${s}`, to: `lowerarm_${s}`, r: 0.028, mass: 0.028, parent: "chest", joint: { kind: "cone", swing: 1.5, twist: 1.0 } },
    { name: `forearm_${s}`, bone: `lowerarm_${s}`, from: `lowerarm_${s}`, to: `hand_${s}`, r: 0.024, mass: 0.016, parent: `upperarm_${s}`, joint: { kind: "hinge", bendsTo: "forward", max: 2.5 } },
    // the hand, wrist to fingertips (so it lies on the floor, not through it)
    { name: `hand_${s}`, bone: `hand_${s}`, from: `hand_${s}`, to: `middle_01_${s}`, extend: 0.05, r: 0.013, mass: 0.006, parent: `forearm_${s}`, joint: { kind: "cone", swing: 0.9, twist: 0.4 } },
    { name: `thigh_${s}`, bone: `thigh_${s}`, from: `thigh_${s}`, to: `calf_${s}`, r: 0.045, mass: 0.1, parent: "pelvis", joint: { kind: "cone", swing: 1.1, twist: 0.5 } },
    { name: `calf_${s}`, bone: `calf_${s}`, from: `calf_${s}`, to: `foot_${s}`, r: 0.032, mass: 0.0465, parent: `thigh_${s}`, joint: { kind: "hinge", bendsTo: "back", max: 2.5 } },
    { name: `foot_${s}`, bone: `foot_${s}`, from: `foot_${s}`, to: `ball_${s}`, extend: 0.025, heel: 0.025, r: 0.025, mass: 0.0145, parent: `calf_${s}`, joint: { kind: "cone", swing: 0.5, twist: 0.2 } },
  );
}
/** pairs of parts that touch and so mustn't collide with each other (besides parent and child) */
const NO_COLLIDE: [string, string][] = [["hand_l", "thigh_l"], ["hand_r", "thigh_r"], ["hand_l", "pelvis"], ["hand_r", "pelvis"], ["thigh_l", "thigh_r"], ["upperarm_l", "head"], ["upperarm_r", "head"], ["upperarm_l", "spine"], ["upperarm_r", "spine"], ["thigh_l", "spine"], ["thigh_r", "spine"]];

/** Muscle groups, each with its own tone. */
export type Region = "legs" | "spine" | "neck" | "arms";

/**
 * How stiff each joint's muscles are at full tone (N·m per radian, for a 75 kg, 1.75 m person; scaled
 * by mass × height), and which region it belongs to. A stiffness k pulls back k × angle; it gives out at
 * `GIVE` radians of error (the muscle's strongest pull), so a big push still bends a joint.
 */
const MUSCLE: Record<string, { region: Region; k: number }> = {
  spine: { region: "spine", k: 900 }, chest: { region: "spine", k: 700 }, head: { region: "neck", k: 160 },
  upperarm_l: { region: "arms", k: 130 }, upperarm_r: { region: "arms", k: 130 },
  forearm_l: { region: "arms", k: 60 }, forearm_r: { region: "arms", k: 60 },
  hand_l: { region: "arms", k: 20 }, hand_r: { region: "arms", k: 20 },
  thigh_l: { region: "legs", k: 1100 }, thigh_r: { region: "legs", k: 1100 },
  calf_l: { region: "legs", k: 1100 }, calf_r: { region: "legs", k: 1100 },
  foot_l: { region: "legs", k: 300 }, foot_r: { region: "legs", k: 300 },
};
/** radians of error at which a muscle pulls its hardest */
const GIVE = 0.6;
/** seconds: damping as a share of stiffness (how quickly a muscle stops a swing) */
const DAMP = 0.07;

interface Muscle {
  c: JoltNS.SwingTwistConstraint | JoltNS.HingeConstraint;
  hinge: boolean;
  region: Region;
  k: number;
  parent: Part;
  child: Part;
}

export interface Part {
  def: PartDef;
  body: Body;
  /** kg */
  mass: number;
  /** capsule radius and full length, m */
  radius: number;
  length: number;
  bone: THREE.Object3D;
  /** the bone's rotation and position in the part's own frame */
  boneQ: THREE.Quaternion;
  boneP: THREE.Vector3;
  /** the body's forward when it went limp, in the part's own frame */
  fwd: THREE.Vector3;
}

const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), M = new THREE.Vector3();
const Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), TMP = new THREE.Quaternion();
const Y = new THREE.Vector3(0, 1, 0);
let nextGroup = 1;

export interface RagdollOptions {
  /** total mass, kg */
  mass: number;
  /** the body's own frame in the world (its heading), for which way knees and elbows bend */
  facing: THREE.Quaternion;
  /** every part starts moving at this velocity (m/s) */
  velocity?: V3;
  /** keep the parts awake (an active ragdoll's muscles keep working) */
  awake?: boolean;
  /**
   * Each part's capsule radius in metres, measured from this person's own body (see
   * Character.partRadii); parts not given use a share of the height.
   */
  radii?: ReadonlyMap<string, number>;
}

/** The parts (which bone each moves, and where its capsule runs): for measuring a body. */
export const PART_SHAPES: readonly PartDef[] = PARTS;

/**
 * Where a part's capsule runs, from the bones as they are now: `from` to `to`, carried on past `to`
 * by `extend`, and for a foot started at the heel (down to the ball's height and back from the ankle).
 */
export function partSegment(def: PartDef, get: (n: string) => THREE.Object3D, H: number, a: THREE.Vector3, b: THREE.Vector3): void {
  get(def.from).getWorldPosition(a);
  get(def.to).getWorldPosition(b);
  if (def.extend) {
    const d = b.clone().sub(a);
    if (d.lengthSq() > 1e-8) b.addScaledVector(d.normalize(), def.extend * H);
  }
  if (def.heel) {
    // the ankle sits above the heel: move the start down towards the sole and back
    const d = b.clone().sub(a).setY(0);
    const drop = (a.y - b.y) * 0.75;
    a.y -= drop;
    if (d.lengthSq() > 1e-8) a.addScaledVector(d.normalize(), -def.heel * H);
  }
}

export class Ragdoll {
  readonly parts: Part[] = [];
  /** kg, all the parts */
  readonly mass: number;
  /** m, the body's height */
  readonly height: number;
  readonly muscleList: Muscle[] = [];
  private readonly constraints: JoltNS.Constraint[] = [];
  private readonly tone: Record<Region, number> = { legs: 0, spine: 0, neck: 0, arms: 0 };
  private readonly strength: number;
  private readonly filter: JoltNS.GroupFilterTable;
  /** seconds the whole body has been nearly still */
  still = 0;
  /** seconds since it went limp */
  age = 0;

  constructor(private readonly world: PhysicsWorld, bones: BoneMap, o: RagdollOptions) {
    const J = world.J;
    const get = (n: string) => {
      const b = bones.get(n);
      if (!b) throw new Error(`ragdoll: no bone ${n}`);
      return b;
    };
    get("pelvis").updateWorldMatrix(true, true);
    // the body's height: head to the lowest foot
    const head = get("Head").getWorldPosition(new THREE.Vector3());
    const feet = Math.min(get("foot_l").getWorldPosition(A).y, get("foot_r").getWorldPosition(B).y);
    const H = Math.max(0.8, head.y - feet + 0.12 * (head.y - feet));
    this.height = H;
    this.strength = (o.mass / 75) * (H / 1.75);
    this.filter = new J.GroupFilterTable(PARTS.length);
    (this.filter as unknown as { AddRef(): void }).AddRef();
    const index = new Map(PARTS.map((p, i) => [p.name, i]));
    for (const p of PARTS) if (p.parent) this.filter.DisableCollision(index.get(p.name)!, index.get(p.parent)!);
    for (const [a, b] of NO_COLLIDE) this.filter.DisableCollision(index.get(a)!, index.get(b)!);
    const group = nextGroup++;

    const byName = new Map<string, Part>();
    let total = 0;
    PARTS.forEach((def, i) => {
      partSegment(def, get, H, A, B);
      D.subVectors(B, A);
      let len = D.length();
      if (len < 1e-4) D.set(0, 1, 0), len = 0.05;
      D.divideScalar(len);
      // the measured radius, within reason of the usual one (a stray vertex can't make a barrel)
      const r = THREE.MathUtils.clamp(o.radii?.get(def.name) ?? def.r * H, def.r * H * 0.7, def.r * H * 1.8);
      M.addVectors(A, B).multiplyScalar(0.5);
      Q.setFromUnitVectors(Y, D);
      const mass = Math.max(0.5, def.mass * o.mass);
      const body = world.addCapsule(len / 2 - r * 0.5, r, M, {
        motion: "dynamic",
        mass,
        sleep: !o.awake,
        layer: LAYER_RAGDOLL,
        rotation: { x: Q.x, y: Q.y, z: Q.z, w: Q.w },
        friction: 0.8,
        restitution: 0,
        damping: { linear: 0.05, angular: 0.6 },
        group: { filter: this.filter, id: group, sub: i },
      });
      const bone = get(def.bone);
      const inv = Q.clone().invert();
      const part: Part = {
        def, body, bone, mass, radius: r, length: len,
        boneQ: inv.clone().multiply(bone.getWorldQuaternion(Q2)),
        boneP: bone.getWorldPosition(new THREE.Vector3()).sub(M).applyQuaternion(inv),
        fwd: new THREE.Vector3(0, 0, 1).applyQuaternion(o.facing).applyQuaternion(inv),
      };
      this.parts.push(part);
      byName.set(def.name, part);
      total += mass;
      if (o.velocity) world.setVelocity(body, o.velocity);
    });

    this.mass = total;
    // the joints
    const left = new THREE.Vector3(1, 0, 0).applyQuaternion(o.facing);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(o.facing);
    const vec = (v: THREE.Vector3) => new J.Vec3(v.x, v.y, v.z);
    const rvec = (v: THREE.Vector3) => new J.RVec3(v.x, v.y, v.z);
    const axisOf = (p: Part) => Y.clone().applyQuaternion(quat(p.body));
    for (const part of this.parts) {
      const def = part.def;
      if (!def.parent || !def.joint) continue;
      const parent = byName.get(def.parent)!;
      const at = get(def.at ?? def.from).getWorldPosition(new THREE.Vector3());
      const childAxis = axisOf(part);
      if (def.joint.kind === "cone") {
        const s = new J.SwingTwistConstraintSettings();
        s.mSpace = J.EConstraintSpace_WorldSpace;
        const pos = rvec(at);
        s.mPosition1 = pos;
        s.mPosition2 = pos;
        const twist = vec(childAxis);
        let plane = new THREE.Vector3().crossVectors(childAxis, fwd);
        if (plane.lengthSq() < 1e-4) plane.crossVectors(childAxis, left);
        plane.normalize();
        const pl = vec(plane);
        s.mTwistAxis1 = twist; s.mTwistAxis2 = twist;
        s.mPlaneAxis1 = pl; s.mPlaneAxis2 = pl;
        s.mNormalHalfConeAngle = def.joint.swing;
        s.mPlaneHalfConeAngle = def.joint.swing;
        s.mTwistMinAngle = -def.joint.twist;
        s.mTwistMaxAngle = def.joint.twist;
        s.mMaxFrictionTorque = 0.5;
        const c = world.addConstraint(s, parent.body, part.body);
        this.constraints.push(c);
        this.addMuscle(J.castObject(c, J.SwingTwistConstraint), false, parent, part);
        J.destroy(s); J.destroy(pos); J.destroy(twist); J.destroy(pl);
      } else {
        // a hinge: its axis is the one the joint bends around; the angle now is how bent it is
        const parentAxis = axisOf(parent);
        const want = def.joint.bendsTo === "forward" ? fwd : fwd.clone().negate();
        // bending towards `want` from the parent's line is a turn about this axis
        let axis = new THREE.Vector3().crossVectors(parentAxis, want);
        if (axis.lengthSq() < 1e-4) axis.copy(left);
        axis.normalize();
        // how far it's bent already (signed: positive the way it bends)
        const cross = new THREE.Vector3().crossVectors(parentAxis, childAxis);
        const bent = Math.atan2(cross.dot(axis), parentAxis.dot(childAxis));
        const s = new J.HingeConstraintSettings();
        s.mSpace = J.EConstraintSpace_WorldSpace;
        const pos = rvec(at);
        s.mPoint1 = pos; s.mPoint2 = pos;
        const ax = vec(axis);
        const n = vec(new THREE.Vector3().crossVectors(axis, childAxis).normalize());
        s.mHingeAxis1 = ax; s.mHingeAxis2 = ax;
        s.mNormalAxis1 = n; s.mNormalAxis2 = n;
        // from straight (a touch past) to fully bent
        s.mLimitsMin = Math.min(0, -bent - 0.05);
        s.mLimitsMax = Math.max(0, def.joint.max - bent);
        s.mMaxFrictionTorque = 0.5;
        const c = world.addConstraint(s, parent.body, part.body);
        this.constraints.push(c);
        this.addMuscle(J.castObject(c, J.HingeConstraint), true, parent, part);
        J.destroy(s); J.destroy(pos); J.destroy(ax); J.destroy(n);
      }
    }
  }

  private addMuscle(c: Muscle["c"], hinge: boolean, parent: Part, child: Part): void {
    const m = MUSCLE[child.def.name];
    if (!m) return;
    this.muscleList.push({ c, hinge, region: m.region, k: m.k * this.strength, parent, child });
  }

  /**
   * How hard each region's muscles hold (0 limp … 1 normal; more is stiffer). Regions left out keep
   * their tone.
   */
  muscles(tone: Partial<Record<Region, number>>): void {
    const J = this.world.J;
    for (const r of Object.keys(tone) as Region[]) this.tone[r] = Math.max(0, tone[r] ?? 0);
    for (const m of this.muscleList) {
      const t = this.tone[m.region];
      const k = m.k * t;
      const state = t > 1e-3 ? J.EMotorState_Position : J.EMotorState_Off;
      const set = (ms: JoltNS.MotorSettings) => {
        ms.mSpringSettings.mMode = J.ESpringMode_StiffnessAndDamping;
        ms.mSpringSettings.mStiffness = k;
        ms.mSpringSettings.mDamping = k * DAMP;
        ms.mMaxTorqueLimit = k * GIVE;
        ms.mMinTorqueLimit = -k * GIVE;
      };
      if (m.hinge) {
        const h = m.c as JoltNS.HingeConstraint;
        set(h.GetMotorSettings());
        h.SetMotorState(state);
      } else {
        const st = m.c as JoltNS.SwingTwistConstraint;
        set(st.GetSwingMotorSettings());
        set(st.GetTwistMotorSettings());
        st.SetSwingMotorState(state);
        st.SetTwistMotorState(state);
      }
    }
  }

  /** a region's tone now */
  toneOf(r: Region): number {
    return this.tone[r];
  }

  /**
   * Aim every muscle at a pose: `boneQ(name)` gives the world rotation that bone should have (any
   * whole-body turn is ignored: only how each part sits on its parent matters).
   */
  drive(boneQ: (bone: string) => THREE.Quaternion | undefined): void {
    const J = this.world.J;
    for (const m of this.muscleList) {
      const qp = boneQ(m.parent.bone.name), qc = boneQ(m.child.bone.name);
      if (!qp || !qc) continue;
      // the part's rotation is its bone's, less the bone's turn within the part
      Q.copy(qp).multiply(TMP.copy(m.parent.boneQ).invert());
      Q2.copy(qc).multiply(TMP.copy(m.child.boneQ).invert());
      Q.invert().multiply(Q2);
      const jq = new J.Quat(Q.x, Q.y, Q.z, Q.w);
      m.c.SetTargetOrientationBS(jq);
      J.destroy(jq);
    }
  }

  /** The centre of mass, and (if `vel` is given) how fast it's moving. */
  com(out: THREE.Vector3, vel?: THREE.Vector3): THREE.Vector3 {
    out.set(0, 0, 0);
    vel?.set(0, 0, 0);
    for (const p of this.parts) {
      this.world.read(p.body, A);
      out.addScaledVector(A, p.mass);
      if (vel) vel.addScaledVector(this.world.velocity(p.body, B), p.mass);
    }
    vel?.divideScalar(this.mass);
    return out.divideScalar(this.mass);
  }

  /** A part's rotation now. */
  rotation(name: string, out: THREE.Quaternion): THREE.Quaternion {
    const p = this.part(name);
    if (p) out.copy(quat(p.body));
    return out;
  }

  /** Where a part's bone is now, and its rotation (the bone, not the capsule). */
  boneAt(p: Part, pos: THREE.Vector3, rot: THREE.Quaternion): void {
    const wq = quat(p.body);
    this.world.read(p.body, A);
    pos.copy(p.boneP).applyQuaternion(wq).add(A);
    rot.copy(wq).multiply(p.boneQ);
  }

  /** Where a part's bone is drawn: between the last two physics steps (`alpha` of the way). */
  drawnBoneAt(p: Part, pos: THREE.Vector3, rot: THREE.Quaternion, alpha = this.lastAlpha): void {
    if (!this.unsubscribe) { this.record(true); this.unsubscribe = this.world.onStep(() => this.record(false)); }
    const h = this.hist[this.parts.indexOf(p)];
    if (!h) { this.boneAt(p, pos, rot); return; }
    const a = THREE.MathUtils.clamp(alpha, 0, 1);
    const wq = new THREE.Quaternion().slerpQuaternions(h.q0, h.q1, a);
    pos.copy(p.boneP).applyQuaternion(wq).add(A.lerpVectors(h.p0, h.p1, a));
    rot.copy(wq).multiply(p.boneQ);
  }

  /** The part nearest a point (where a blow landed). */
  nearest(p: V3): Part {
    let best = this.parts[0]!, d = Infinity;
    for (const part of this.parts) {
      this.world.read(part.body, A);
      const e = Math.hypot(A.x - p.x, A.y - p.y, A.z - p.z);
      if (e < d) { d = e; best = part; }
    }
    return best;
  }

  part(name: string): Part | undefined {
    return this.parts.find(p => p.def.name === name);
  }

  /** Push the part nearest `at` (an impulse, N·s). */
  hit(impulse: V3, at: V3): void {
    this.world.impulse(this.nearest(at).body, impulse, at);
  }

  /** Move on its clock and check whether it has come to rest (call once per physics step). */
  tick(dt: number): void {
    this.age += dt;
    let fastest = 0;
    for (const p of this.parts) {
      const v = this.world.velocity(p.body, A);
      const linear = Math.hypot(v.x, v.y, v.z);
      // Linear speed alone misses a limb spinning in place. Use the speed at a capsule's
      // approximate end, so recovery cannot begin while a body is still visibly rotating.
      const w = this.world.spin(p.body, B);
      const angular = Math.hypot(w.x, w.y, w.z) * (p.length * 0.5 + p.radius);
      fastest = Math.max(fastest, linear, angular);
    }
    this.still = fastest < 0.25 ? this.still + dt : 0;
  }

  /**
   * Each part where it was after the last two physics steps, so it can be drawn between them. The
   * physics steps at a fixed 60 Hz and the screen draws at its own rate: drawn at the last step, a body
   * jerks (a frame with no step stands still, one with two jumps). Drawn between steps by how far the
   * clock is into the next one, it moves smoothly.
   */
  private hist: { p0: THREE.Vector3; q0: THREE.Quaternion; p1: THREE.Vector3; q1: THREE.Quaternion }[] = [];
  private unsubscribe: (() => void) | null = null;

  /** After a step (or with `fresh`, after a teleport: no blending across it). */
  private record(fresh: boolean): void {
    if (this.hist.length !== this.parts.length) {
      this.hist = this.parts.map(() => ({ p0: new THREE.Vector3(), q0: new THREE.Quaternion(), p1: new THREE.Vector3(), q1: new THREE.Quaternion() }));
      fresh = true;
    }
    this.parts.forEach((p, i) => {
      const h = this.hist[i]!;
      if (!fresh) { h.p0.copy(h.p1); h.q0.copy(h.q1); }
      const r = p.body.GetRotation(), t = p.body.GetPosition();
      h.q1.set(r.GetX(), r.GetY(), r.GetZ(), r.GetW());
      h.p1.set(t.GetX(), t.GetY(), t.GetZ());
      if (fresh) { h.p0.copy(h.p1); h.q0.copy(h.q1); }
    });
  }

  /** Forget the last step (the parts were just put somewhere: don't draw them sliding there). */
  freshStart(): void {
    this.record(true);
  }

  /** where a part is drawn, `alpha` (0 … 1) of the way from the step before last to the last */
  drawnAt(name: string, alpha: number, out: THREE.Vector3): THREE.Vector3 {
    const i = this.parts.findIndex(p => p.def.name === name);
    const h = this.hist[i];
    if (!h) return this.where(name, out);
    return out.lerpVectors(h.p0, h.p1, alpha);
  }

  /** Put the bones where the parts are (`alpha` of the way between the last two steps). Bones between parts keep their own turn. */
  private lastAlpha = 1;

  pose(alpha = this.lastAlpha): void {
    if (!this.unsubscribe) { this.record(true); this.unsubscribe = this.world.onStep(() => this.record(false)); }
    const a = THREE.MathUtils.clamp(alpha, 0, 1);
    this.lastAlpha = a;
    // parents first (PARTS is in that order)
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i]!, h = this.hist[i]!;
      const wq = new THREE.Quaternion().slerpQuaternions(h.q0, h.q1, a);
      const wpos = new THREE.Vector3().lerpVectors(h.p0, h.p1, a);
      const boneWorldQ = wq.clone().multiply(p.boneQ);
      const parent = p.bone.parent;
      if (!parent) continue;
      parent.updateWorldMatrix(true, false);
      const parentQ = parent.getWorldQuaternion(Q2);
      p.bone.quaternion.copy(parentQ.invert().multiply(boneWorldQ));
      if (p.def.name === "pelvis") {
        // the pelvis also moves: everything hangs off it
        const at = p.boneP.clone().applyQuaternion(wq).add(wpos);
        p.bone.position.copy(parent.worldToLocal(at));
      }
      p.bone.updateMatrixWorld(true);
    }
  }

  /** Put every part on a collision layer (following an animation, or physics through and through). */
  layer(l: number): void {
    for (const p of this.parts) this.world.setLayer(p.body, l);
  }

    /** where a part is now */
  where(name: string, out: THREE.Vector3): THREE.Vector3 {
    const p = this.part(name);
    if (p) this.world.read(p.body, out);
    return out;
  }

  /** Which way the chest faces: up (on their back) or down (on their front). */
  get faceUp(): boolean {
    return this.upness > 0;
  }

  /** How far the chest faces up: 1 flat on the back, 0 on the side, −1 on the front. */
  get upness(): number {
    const chest = this.part("chest");
    if (!chest) return 1;
    return chest.fwd.clone().applyQuaternion(quat(chest.body)).y;
  }

  dispose(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    for (const c of this.constraints) this.world.removeConstraint(c);
    this.constraints.length = 0;
    for (const p of this.parts) this.world.remove(p.body);
    this.parts.length = 0;
    (this.filter as unknown as { Release(): void }).Release();
  }
}

function quat(b: Body): THREE.Quaternion {
  const r = b.GetRotation();
  return new THREE.Quaternion(r.GetX(), r.GetY(), r.GetZ(), r.GetW());
}


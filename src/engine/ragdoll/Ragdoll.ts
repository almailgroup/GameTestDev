import * as THREE from "three";
import type JoltNS from "jolt-physics/wasm-compat";
import type { Body, PhysicsWorld, V3 } from "../physics/PhysicsWorld";

/**
 * A limp ragdoll: 14 capsules joined like a human skeleton (pelvis, lower spine, chest, head, upper
 * arms, forearms, thighs, shins, feet), built from wherever the skeleton's bones are at that moment,
 * so it starts in the pose the person was in. Each part is sized from the bones and weighs its
 * share of the body (the usual segment proportions). Knees and elbows are hinges that only bend the
 * way a real one does; the other joints are cones with twist limits.
 *
 * While it lies there, `pose()` writes the parts back onto the bones, so the body follows the physics.
 *
 * No muscles yet (that's milestone 3): this is what a knocked-out body does.
 */

export type BoneMap = { get(name: string): THREE.Object3D | undefined };

interface PartDef {
  name: string;
  /** the bone this part moves */
  bone: string;
  /** the capsule runs from `from` to `to` (bone names); `extend` adds that share of the body's height past `to` */
  from: string;
  to: string;
  extend?: number;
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
  { name: "chest", bone: "spine_03", from: "spine_03", to: "neck_01", r: 0.07, mass: 0.16, parent: "spine", joint: { kind: "cone", swing: 0.35, twist: 0.3 } },
  { name: "head", bone: "neck_01", from: "neck_01", to: "Head", extend: 0.09, r: 0.055, mass: 0.081, parent: "chest", joint: { kind: "cone", swing: 0.7, twist: 0.7 } },
];
for (const s of ["l", "r"]) {
  PARTS.push(
    { name: `upperarm_${s}`, bone: `upperarm_${s}`, from: `upperarm_${s}`, to: `lowerarm_${s}`, r: 0.028, mass: 0.028, parent: "chest", joint: { kind: "cone", swing: 1.5, twist: 1.0 } },
    { name: `forearm_${s}`, bone: `lowerarm_${s}`, from: `lowerarm_${s}`, to: `hand_${s}`, extend: 0.05, r: 0.024, mass: 0.022, parent: `upperarm_${s}`, joint: { kind: "hinge", bendsTo: "forward", max: 2.5 } },
    { name: `thigh_${s}`, bone: `thigh_${s}`, from: `thigh_${s}`, to: `calf_${s}`, r: 0.045, mass: 0.1, parent: "pelvis", joint: { kind: "cone", swing: 1.1, twist: 0.5 } },
    { name: `calf_${s}`, bone: `calf_${s}`, from: `calf_${s}`, to: `foot_${s}`, r: 0.032, mass: 0.0465, parent: `thigh_${s}`, joint: { kind: "hinge", bendsTo: "back", max: 2.5 } },
    { name: `foot_${s}`, bone: `foot_${s}`, from: `foot_${s}`, to: `ball_${s}`, extend: 0.025, r: 0.025, mass: 0.0145, parent: `calf_${s}`, joint: { kind: "cone", swing: 0.5, twist: 0.2 } },
  );
}
/** pairs of parts that touch and so mustn't collide with each other (besides parent and child) */
const NO_COLLIDE: [string, string][] = [["thigh_l", "thigh_r"], ["upperarm_l", "head"], ["upperarm_r", "head"], ["upperarm_l", "spine"], ["upperarm_r", "spine"], ["thigh_l", "spine"], ["thigh_r", "spine"]];

interface Part {
  def: PartDef;
  body: Body;
  bone: THREE.Object3D;
  /** the bone's rotation and position in the part's own frame */
  boneQ: THREE.Quaternion;
  boneP: THREE.Vector3;
  /** the body's forward when it went limp, in the part's own frame */
  fwd: THREE.Vector3;
}

const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), M = new THREE.Vector3();
const Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion();
const Y = new THREE.Vector3(0, 1, 0);
let nextGroup = 1;

export interface RagdollOptions {
  /** total mass, kg */
  mass: number;
  /** the body's own frame in the world (its heading), for which way knees and elbows bend */
  facing: THREE.Quaternion;
  /** every part starts moving at this velocity (m/s) */
  velocity?: V3;
}

export class Ragdoll {
  readonly parts: Part[] = [];
  private readonly constraints: JoltNS.Constraint[] = [];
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
    this.filter = new J.GroupFilterTable(PARTS.length);
    (this.filter as unknown as { AddRef(): void }).AddRef();
    const index = new Map(PARTS.map((p, i) => [p.name, i]));
    for (const p of PARTS) if (p.parent) this.filter.DisableCollision(index.get(p.name)!, index.get(p.parent)!);
    for (const [a, b] of NO_COLLIDE) this.filter.DisableCollision(index.get(a)!, index.get(b)!);
    const group = nextGroup++;

    const byName = new Map<string, Part>();
    PARTS.forEach((def, i) => {
      get(def.from).getWorldPosition(A);
      get(def.to).getWorldPosition(B);
      D.subVectors(B, A);
      let len = D.length();
      if (len < 1e-4) D.set(0, 1, 0), len = 0.05;
      D.divideScalar(len);
      if (def.extend) { B.addScaledVector(D, def.extend * H); len += def.extend * H; }
      const r = def.r * H;
      M.addVectors(A, B).multiplyScalar(0.5);
      Q.setFromUnitVectors(Y, D);
      const body = world.addCapsule(len / 2 - r * 0.5, r, M, {
        motion: "dynamic",
        mass: Math.max(0.5, def.mass * o.mass),
        rotation: { x: Q.x, y: Q.y, z: Q.z, w: Q.w },
        friction: 0.8,
        restitution: 0,
        damping: { linear: 0.05, angular: 0.6 },
        group: { filter: this.filter, id: group, sub: i },
      });
      const bone = get(def.bone);
      const inv = Q.clone().invert();
      const part: Part = {
        def, body, bone,
        boneQ: inv.clone().multiply(bone.getWorldQuaternion(Q2)),
        boneP: bone.getWorldPosition(new THREE.Vector3()).sub(M).applyQuaternion(inv),
        fwd: new THREE.Vector3(0, 0, 1).applyQuaternion(o.facing).applyQuaternion(inv),
      };
      this.parts.push(part);
      byName.set(def.name, part);
      if (o.velocity) world.setVelocity(body, o.velocity);
    });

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
        this.constraints.push(world.addConstraint(s, parent.body, part.body));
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
        this.constraints.push(world.addConstraint(s, parent.body, part.body));
        J.destroy(s); J.destroy(pos); J.destroy(ax); J.destroy(n);
      }
    }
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
      fastest = Math.max(fastest, Math.hypot(v.x, v.y, v.z));
    }
    this.still = fastest < 0.25 ? this.still + dt : 0;
  }

  /** Put the bones where the parts are. Bones between parts keep their own turn. */
  pose(): void {
    // parents first (PARTS is in that order)
    for (const p of this.parts) {
      const wq = quat(p.body);
      const wpos = pos(p.body);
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

  /** where a part is now */
  where(name: string, out: THREE.Vector3): THREE.Vector3 {
    const p = this.part(name);
    if (p) this.world.read(p.body, out);
    return out;
  }

  /** Which way the chest faces: up (on their back) or down (on their front). */
  get faceUp(): boolean {
    const chest = this.part("chest");
    if (!chest) return true;
    return chest.fwd.clone().applyQuaternion(quat(chest.body)).y > 0;
  }

  dispose(): void {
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

function pos(b: Body): THREE.Vector3 {
  const p = b.GetPosition();
  return new THREE.Vector3(p.GetX(), p.GetY(), p.GetZ());
}

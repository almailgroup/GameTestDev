import * as THREE from "three";
import { type BoardSample, type Cabin, type Person, type V3 } from "../../engine/animation/Boarding";
import { ClipLayer, ClipPose } from "../../engine/animation/ClipLayer";
import { curlFingers, orientHand, reach, setWorldQuaternion, SteeringHands, swing, turnWorld } from "../../engine/animation/Seated";
import type { Character } from "../../engine/character/Character";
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

/** how far a seated driver leans back against the seat, radians */
const RECLINE = 0.3;
/** how far the toes come up resting on the floor or a pedal, radians */
const PEDAL_PITCH = 0.55;

const V = new THREE.Vector3(), W = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const QA = new THREE.Quaternion(), QB = new THREE.Quaternion(), QC = new THREE.Quaternion();
const M = new THREE.Matrix4();

/** What the driving adds to the seated pose: the wheel's turn and the hands on it, the pedals, where the head looks. */
export interface Driving {
  wheel: number;
  hands: SteeringHands;
  /** 0 … 1 each, as pressed */
  throttle: number;
  brake: number;
  /** the head's turn into a corner, radians (+ left) */
  look: number;
}

/** the parts of the vehicle the body is posed against, in its own frame, from its rig */
export interface CabinParts {
  cabin: Cabin;
  /** the door's handle and inside grip in the door pivot's own frame (they turn with it) */
  handleOut: THREE.Vector3 | null;
  gripIn: THREE.Vector3 | null;
}

/** The parts of a rig that getting in and sitting need (measured once a rig is built). */
export function cabinOf(rig: VehicleRig, kind: string): CabinParts {
  const root = rig.root;
  const saved = { p: root.position.clone(), q: root.quaternion.clone(), parent: root.parent };
  // (measured with the rig at the origin)
  root.position.set(0, 0, 0);
  root.quaternion.identity();
  root.updateMatrixWorld(true);
  const hip = rig.seat.hip.toArray() as V3, feet = rig.seat.feet.toArray() as V3;
  const body = new THREE.Box3();
  const skip = new Set<THREE.Object3D>([...rig.wheels, rig.steering.pivot, ...(rig.door ? [rig.door.pivot] : [])]);
  const solids: THREE.Object3D[] = [];
  root.traverse(o => {
    for (let p: THREE.Object3D | null = o; p && p !== root; p = p.parent) if (skip.has(p)) return;
    if ((o as THREE.Mesh).isMesh) { body.expandByObject(o); solids.push(o); }
  });
  // the roof over the seat
  const ray = new THREE.Raycaster(new THREE.Vector3(hip[0], hip[1] + 0.35, hip[2]), UP, 0, 2.5);
  const hits = ray.intersectObjects(solids, false);
  const roof = hits.length ? hits[0]!.point.y : Infinity;
  let cabin: Cabin;
  let handleOut: THREE.Vector3 | null = null, gripIn: THREE.Vector3 | null = null;
  const door = rig.door;
  if (door) {
    const pv = door.pivot;
    door.open(0);
    root.updateMatrixWorld(true);
    const m0 = pv.matrixWorld.clone();
    const hinge = new THREE.Vector3().setFromMatrixPosition(m0);
    door.open(1);
    root.updateMatrixWorld(true);
    const r = pv.matrixWorld.clone().multiply(m0.clone().invert());
    const angle = Math.atan2(r.elements[8]!, r.elements[0]!);
    door.open(0);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(pv);
    const hOut = door.handleOutside, hIn = door.handleInside;
    // where to hold the door from inside to shut it: along its inside at the pull's height, as near
    // as the door lets it be to where the seated driver's shoulder is with the door open
    const shoulder = new THREE.Vector3(hip[0] + 0.2, hip[1] + 0.5, hip[2] + 0.02);
    const d0 = { hinge: hinge.toArray() as V3, angle, handleOut: hOut.toArray() as V3, gripIn: hIn.toArray() as V3 };
    let best = Infinity, along = hinge.z - hIn.z;
    const c = new THREE.Vector3();
    for (let a = 0.3; a <= hinge.z - hIn.z + 1e-6; a += 0.02) {
      const p: V3 = [hIn.x, hIn.y, hinge.z - a];
      const k = THREE.MathUtils.clamp(angle, -Math.PI, Math.PI);
      const cs = Math.cos(k), sn = Math.sin(k), x = p[0] - hinge.x, z = p[2] - hinge.z;
      c.set(hinge.x + x * cs + z * sn, p[1], hinge.z - x * sn + z * cs);
      const dd = c.distanceTo(shoulder);
      if (dd < best) { best = dd; along = a; }
    }
    d0.gripIn = [hIn.x, hIn.y, hinge.z - along];
    cabin = {
      style: "door", side: hinge.x, hip, feet, sill: Math.max(box.min.y + 0.02, feet[1] + 0.05), top: box.max.y, roof, door: d0,
    };
    const inv = m0.clone().invert();
    handleOut = hOut.clone().applyMatrix4(inv);
    gripIn = new THREE.Vector3(...d0.gripIn).applyMatrix4(inv);
  } else if (kind === "motorbike") {
    cabin = { style: "straddle", side: hip[0] + 0.34, hip, feet, sill: hip[1] + 0.05, top: Infinity, roof, rests: 0.27 };
  } else {
    cabin = { style: "climb", side: Math.max(hip[0] + 0.3, body.max.x - 0.04), hip, feet, sill: Math.min(hip[1] + 0.05, Math.max(feet[1] + 0.25, 0.5)), top: Infinity, roof };
  }
  root.position.copy(saved.p);
  root.quaternion.copy(saved.q);
  root.updateMatrixWorld(true);
  return { cabin, handleOut, gripIn };
}

/** A person's size for the timeline, measured from the body standing as it is now. */
export function personOf(c: Character): Person {
  c.root.updateMatrixWorld(true);
  const y0 = c.root.position.y, k = c.params.height / 175;
  const pelvis = c.bone("pelvis")?.getWorldPosition(V).y ?? y0 + 0.95 * k;
  const fl = c.bone("foot_l")?.getWorldPosition(V).clone(), fr = c.bone("foot_r")?.getWorldPosition(W).clone();
  const ankle = fl && fr ? (fl.y + fr.y) / 2 - y0 : 0.08 * k;
  const stance = fl && fr ? Math.hypot(fl.x - fr.x, fl.z - fr.z) / 2 : 0.11 * k;
  return {
    pelvis: THREE.MathUtils.clamp(pelvis - y0, 0.8 * k, 1.1 * k),
    ankle: THREE.MathUtils.clamp(ankle, 0.05 * k, 0.12 * k),
    stance: THREE.MathUtils.clamp(stance, 0.08 * k, 0.14 * k),
  };
}

interface Limb { a: THREE.Bone; b: THREE.Bone; c: THREE.Bone }

export class DriverBody {
  private readonly layer = new ClipLayer();
  private pose_: ClipPose | null = null;
  private seatT = 0;
  /** the head's own forward (in its bone's frame), measured standing */
  private headFwd: THREE.Vector3 | null = null;
  private readonly tmp = { left: new THREE.Vector3(), right: new THREE.Vector3() };
  private readonly grip = [new THREE.Vector3(), new THREE.Vector3()];

  /** where the right hand takes hold of someone (`hands.rGrab`: taking a car from its driver), in the world; set before `pose` */
  grabAt: THREE.Vector3 | null = null;

  constructor(readonly c: Character) {}

  /** Note which way the head faces (call with the body standing, facing its root's forward). */
  calibrate(): void {
    const head = this.c.bone("Head");
    if (!head) return;
    this.c.root.updateMatrixWorld(true);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(this.c.root.quaternion);
    this.headFwd = fwd.applyQuaternion(head.getWorldQuaternion(QA).invert());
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
    this.seatT += dt;
    rig.root.updateMatrixWorld(true);
    const rm = rig.root.matrixWorld;
    const carQ = rig.root.getWorldQuaternion(new THREE.Quaternion());
    // the root: where the feet stand, facing the timeline's way (upright standing; with the vehicle's
    // own tilt as the hips go into the seat)
    V.set(s.body.x, 0, s.body.z).applyMatrix4(rm);
    root.position.copy(V);
    const yawCar = Math.atan2(2 * (carQ.x * carQ.z + carQ.w * carQ.y), 1 - 2 * (carQ.x * carQ.x + carQ.y * carQ.y));
    QB.setFromAxisAngle(UP, yawCar + s.yaw);
    QC.setFromAxisAngle(UP, s.yaw).premultiply(carQ);
    root.quaternion.slerpQuaternions(QB, QC, THREE.MathUtils.clamp(s.hipW, 0, 1));
    c.body.position.set(0, 0, 0);
    c.body.quaternion.identity();
    root.updateMatrixWorld(true);
    const bones = c.boneMap;
    const sit = THREE.MathUtils.clamp(s.sit, 0, 1);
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
    // the hips to the seat (or wherever the timeline has them)
    if (s.hipW > 0.001) {
      pelvis.getWorldPosition(W);
      V.copy(s.hip).applyMatrix4(rm);
      root.position.addScaledVector(V.sub(W), Math.min(1, s.hipW));
      root.updateMatrixWorld(true);
    }
    const left = X.set(1, 0, 0).applyQuaternion(root.quaternion).clone();
    const fwd = Y.set(0, 0, 1).applyQuaternion(root.quaternion).clone();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(root.quaternion);
    // back against the seat (astride a quad: leant forward to its bars, a rider's crouch); bent to get under the door's frame
    if (cabin.style === "straddle") {
      turnWorld(pelvis, left, 0.14 * sit);
      turnWorld(s1, left, 0.3 * sit);
      turnWorld(s2, left, 0.18 * sit);
    } else {
      turnWorld(pelvis, left, -RECLINE * 0.35 * sit);
      turnWorld(s1, left, -RECLINE * 0.65 * sit);
    }
    turnWorld(s2, left, s.duck * 0.42);
    turnWorld(s3, left, s.duck * 0.28);
    if (neck) turnWorld(neck, left, s.duck * 0.22);
    // the head stays under the roof (and the door frame on the way in or out)
    const inv = M.copy(rm).invert();
    if (head) {
      for (let i = 0; i < 3; i++) {
        head.getWorldPosition(W);
        const top = W.clone().addScaledVector(up, 0.13 * c.scale).applyMatrix4(inv);
        const inside = top.x < cabin.side + 0.05;
        const ceiling = Math.min(s.hipW > 0.5 && top.x < cabin.side - 0.1 ? cabin.roof : Infinity, inside || top.x < cabin.side + 0.25 ? cabin.top : Infinity);
        const over = top.y - (ceiling - 0.04);
        if (!(over > 0.005)) break;
        // seated: lean further back; on the way in or out: duck further
        if (s.hipW > 0.85 && s.duck < 0.2) turnWorld(s1, left, -Math.min(0.25, over / 0.6));
        else turnWorld(s2, left, Math.min(0.3, over / 0.5));
      }
    }
    root.updateMatrixWorld(true);
    // the feet
    const seatedF = THREE.MathUtils.clamp(s.seatedFeet, 0, 1);
    for (const [i, side] of [[0, "l"], [1, "r"]] as const) {
      const leg = this.limb(`thigh_${side}`, `calf_${side}`, `foot_${side}`);
      if (!leg) continue;
      const out = side === "l" ? 1 : -1;
      const target = V.copy(s.foot[i]);
      if (drive && i === 1 && cabin.style !== "straddle") {
        // the right foot across to the brake pedal when braking, and pressing down
        target.x += 0.13 * drive.brake;
        target.z += 0.02 * Math.max(drive.throttle, drive.brake);
      }
      target.applyMatrix4(rm);
      leg.c.getWorldQuaternion(QA);
      const pole = W.copy(fwd).multiplyScalar(1 - sit).addScaledVector(up, 0.9 * sit).addScaledVector(fwd, 0.35 * sit)
        .addScaledVector(left, out * (0.12 + (cabin.style === "straddle" ? 0.55 : 0.2) * sit)).normalize();
      reach(leg.a, leg.b, leg.c, target, pole);
      // the foot as the animation had it (flat), the toes coming up as it rests seated
      const press = drive && i === 1 ? Math.max(drive.throttle, drive.brake) * 0.22 : 0;
      QB.setFromAxisAngle(left, -(PEDAL_PITCH - press) * seatedF);
      setWorldQuaternion(leg.c, QB.multiply(QA));
    }
    // the hands
    const door = rig.door;
    const hs = s.hands;
    const wheelL = (hs.lWheel), wheelR = (hs.rWheel);
    if (drive) {
      const st = rig.steering;
      for (const i of [0, 1] as const) {
        const h = drive.hands.hand(i);
        st.grips(h.angle, this.tmp);
        const g = this.grip[i]!.copy(i === 0 ? this.tmp.left : this.tmp.right);
        // lifted off the rim while moving to a new hold: toward the driver, a little out
        if (h.lift > 0) {
          W.subVectors(g, st.center).normalize();
          g.addScaledVector(st.axis, 0.07 * h.lift).addScaledVector(W, 0.03 * h.lift);
        }
      }
    } else {
      const st = rig.steering;
      st.grips(0, this.tmp);
      this.grip[0]!.copy(this.tmp.left);
      this.grip[1]!.copy(this.tmp.right);
    }
    const pivot = door?.pivot;
    // (both arms' reach first, leaning the body for whichever needs it; then both arms to their holds,
    // so that one arm's lean doesn't carry the other off what it holds)
    const solve: { arm: Limb; side: "l" | "r"; goal: THREE.Vector3; fingers: THREE.Vector3; palm: THREE.Vector3; w: number }[] = [];
    for (const [i, side] of [[0, "l"], [1, "r"]] as const) {
      const arm = this.limb(`upperarm_${side}`, `lowerarm_${side}`, `hand_${side}`);
      if (!arm) continue;
      const targets: { w: number; at: THREE.Vector3; fingers: THREE.Vector3; palm: THREE.Vector3 }[] = [];
      const wOut = i === 0 ? hs.lOut : hs.rOut, wIn = i === 0 ? hs.lIn : 0, wWheel = i === 0 ? wheelL : wheelR;
      if (pivot && parts.handleOut && wOut > 0.001) targets.push(this.handle(parts.handleOut, pivot, rm, wOut, false));
      if (pivot && parts.gripIn && wIn > 0.001) targets.push(this.handle(parts.gripIn, pivot, rm, wIn, true));
      if (wWheel > 0.001) targets.push(this.rim(rig, this.grip[i]!, rm, wWheel, cabin.style === "straddle"));
      if (i === 1 && hs.rGrab > 0.001 && this.grabAt) targets.push(this.collar(this.grabAt, arm.a, hs.rGrab));
      const wsum = targets.reduce((a, t) => a + t.w, 0);
      if (wsum <= 0.001) continue;
      const at = new THREE.Vector3(), fingers = new THREE.Vector3(), palm = new THREE.Vector3();
      for (const t of targets) { at.addScaledVector(t.at, t.w / wsum); fingers.addScaledVector(t.fingers, t.w); palm.addScaledVector(t.palm, t.w); }
      fingers.normalize();
      palm.normalize();
      const w = Math.min(1, wsum);
      // the wrist sits back from what the hand holds: along the fingers, and off the palm
      const hand = arm.c, mid = c.bone(`middle_01_${side}`);
      const len = mid ? hand.getWorldPosition(V).distanceTo(mid.getWorldPosition(W)) : 0.11 * c.scale;
      const wrist = at.clone().addScaledVector(fingers, -0.82 * len).addScaledVector(palm, -0.3 * len);
      hand.getWorldPosition(V);
      const goal = V.clone().lerp(wrist, w);
      // reaching further than the arm goes: lean the body toward it, and the shoulder forward
      const clav = c.bone(`clavicle_${side}`);
      arm.a.getWorldPosition(W);
      const L = arm.a.getWorldPosition(new THREE.Vector3()).distanceTo(arm.b.getWorldPosition(new THREE.Vector3()))
        + arm.b.getWorldPosition(new THREE.Vector3()).distanceTo(hand.getWorldPosition(new THREE.Vector3()));
      const short = W.distanceTo(goal) - 0.93 * L;
      if (short > 0) {
        s1.getWorldPosition(V);
        const ax = new THREE.Vector3().crossVectors(W.clone().sub(V), goal.clone().sub(V));
        if (ax.lengthSq() > 1e-8) {
          ax.normalize();
          const lean = Math.min(0.55, short / Math.max(0.2, W.distanceTo(V))) * w;
          turnWorld(s1, ax, lean * 0.55);
          turnWorld(s2, ax, lean * 0.45);
        }
        if (clav) {
          clav.getWorldPosition(V);
          arm.a.getWorldPosition(W);
          swing(clav, W.clone().sub(V), goal.clone().sub(V), Math.min(0.35, short * 1.5) * w);
        }
      }
      solve.push({ arm, side, goal, fingers, palm, w });
    }
    for (const { arm, side, goal, fingers, palm, w } of solve) {
      // the elbow down and out
      const pole = new THREE.Vector3().copy(up).multiplyScalar(-0.85).addScaledVector(left, (side === "l" ? 1 : -1) * 0.6).addScaledVector(fwd, -0.15);
      reach(arm.a, arm.b, arm.c, goal, pole);
      orientHand(arm.c, side, fingers, palm, w);
      curlFingers(n => c.bone(n), side, 0.88 * w);
    }
    // the head: at the handle reaching for it; along the road (into the corners) seated
    if (head && neck && this.headFwd) {
      let want: THREE.Vector3 | null = null, k = 0;
      if (drive || s.hipW > 0.9) {
        want = new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, drive?.look ?? 0).applyQuaternion(carQ);
        want.y = 0;
        k = 0.85;
      } else if (this.grabAt && hs.rGrab > 0.2) {
        want = this.grabAt.clone().sub(head.getWorldPosition(V));
        k = 0.7 * hs.rGrab;
      } else if (pivot && parts.handleOut && (hs.lOut > 0.2 || hs.rOut > 0.2)) {
        want = this.handle(parts.handleOut, pivot, rm, 1, false).at.sub(head.getWorldPosition(V));
        k = 0.55 * Math.max(hs.lOut, hs.rOut);
      }
      if (want && want.lengthSq() > 1e-6) {
        want.normalize();
        const now = this.headFwd.clone().applyQuaternion(head.getWorldQuaternion(QA));
        const angle = now.angleTo(want);
        if (angle > 1e-3) {
          const ax = new THREE.Vector3().crossVectors(now, want).normalize();
          const turn = Math.min(angle, 1.1) * k;
          turnWorld(neck, ax, turn * 0.4);
          turnWorld(head, ax, turn * 0.6);
        }
      }
    }
  }

  /** a door handle (given in the door pivot's frame) as a hand target: where, and how the hand holds it */
  private handle(local: THREE.Vector3, pivot: THREE.Object3D, rm: THREE.Matrix4, w: number, inside: boolean) {
    const at = local.clone().applyMatrix4(pivot.matrixWorld);
    // the door's outward face, turned with it
    const n = new THREE.Vector3(1, 0, 0).transformDirection(pivot.matrixWorld);
    const up = new THREE.Vector3(0, 1, 0).transformDirection(rm);
    // fingers into the door's pull (from outside, toward the door; from inside, toward it as well), palm up
    const fingers = n.clone().multiplyScalar(inside ? 1 : -1).addScaledVector(up, -0.25).normalize();
    const palm = up.clone().multiplyScalar(inside ? -0.2 : 1).addScaledVector(n, inside ? -1 : 0.25).normalize();
    return { w, at, fingers, palm };
  }

  /** a fistful of someone's clothes at `at` (world), reached for from the shoulder: the fingers on in, the palm down */
  private collar(at: THREE.Vector3, shoulder: THREE.Bone, w: number) {
    const from = shoulder.getWorldPosition(new THREE.Vector3());
    const fingers = at.clone().sub(from).setY(0);
    if (fingers.lengthSq() < 1e-6) fingers.set(0, 0, 1);
    fingers.normalize().setY(-0.35).normalize();
    const palm = new THREE.Vector3(0, -1, 0).addScaledVector(fingers, 0.3).normalize();
    return { w, at: at.clone(), fingers, palm };
  }

  /** a hold on the steering wheel's rim (or a quad's bar): the grip point (vehicle frame) as a hand target */
  private rim(rig: VehicleRig, grip: THREE.Vector3, rm: THREE.Matrix4, w: number, bar: boolean) {
    const st = rig.steering;
    const at = grip.clone().applyMatrix4(rm);
    const axis = st.axis.clone().transformDirection(rm);
    const center = st.center.clone().applyMatrix4(rm);
    const radial = at.clone().sub(center).normalize();
    const fwd = axis.clone().negate();
    let fingers: THREE.Vector3, palm: THREE.Vector3;
    if (!bar) {
      // round the rim from behind and outside: the palm to the rim, the fingers over its front
      palm = radial.clone().multiplyScalar(-0.72).addScaledVector(fwd, 0.7).normalize();
      fingers = fwd.clone().multiplyScalar(0.75).addScaledVector(radial, 0.55).normalize();
    } else {
      // over the bar from above and behind
      const up = new THREE.Vector3(0, 1, 0).transformDirection(rm), front = new THREE.Vector3(0, 0, 1).transformDirection(rm);
      palm = up.clone().multiplyScalar(-1).addScaledVector(front, 0.35).addScaledVector(radial, -0.2).normalize();
      fingers = front.clone().addScaledVector(up, 0.25).addScaledVector(radial, 0.2).normalize();
    }
    return { w, at, fingers, palm };
  }
}

import * as THREE from "three";
import { put } from "../character/bones";
import type { Character } from "../character/Character";
import { KNEE_SPREAD, solveTwoBone, type GroundProbe } from "./FootIK";

/**
 * Keeps an animated body out of the ground. Clips made on another skeleton (Mixamo's) put a hand,
 * a knee or a foot a few centimetres through the floor on our bodies, and on a slope a lying-down
 * clip is under the ground on the uphill side.
 *
 * - The trunk (hips, chest, head, knees, elbows): if any is under the ground (allowing for how thick
 *   that part of the body is), the whole body is lifted by the deepest, easing back down after.
 * - Hands and feet: an arm or leg reaching through the floor is bent (two-bone IK) so it rests on it,
 *   keeping the hand's or foot's own angle.
 *
 * Call `apply` after everything else has posed the bones; call `undo` before the next update.
 * Clearances are for a 1.75 m body and scale with height.
 */
const TRUNK: [string, number][] = [["pelvis", 0.09], ["spine_03", 0.1], ["Head", 0.09], ["calf_l", 0.05], ["calf_r", 0.05], ["lowerarm_l", 0.035], ["lowerarm_r", 0.035]];
interface Limb { a: string; b: string; end: string; points: [string, number][]; /** which way the joint between bends: a knee ahead (1), an elbow behind (-1) */ way: 1 | -1 }
const LIMBS: Limb[] = [
  { a: "upperarm_l", b: "lowerarm_l", end: "hand_l", points: [["hand_l", 0.03], ["middle_02_l", 0.012], ["index_02_l", 0.012], ["thumb_02_l", 0.012]], way: -1 },
  { a: "upperarm_r", b: "lowerarm_r", end: "hand_r", points: [["hand_r", 0.03], ["middle_02_r", 0.012], ["index_02_r", 0.012], ["thumb_02_r", 0.012]], way: -1 },
  { a: "thigh_l", b: "calf_l", end: "foot_l", points: [["foot_l", 0.045], ["ball_l", 0]], way: 1 },
  { a: "thigh_r", b: "calf_r", end: "foot_r", points: [["foot_r", 0.045], ["ball_r", 0]], way: 1 },
];

/** joints, each after what it hangs from: the legs, then the trunk and the arms as far as the wrists (from the hips on) */
const JOINTS = ["thigh_l", "calf_l", "foot_l", "ball_l", "thigh_r", "calf_r", "foot_r", "ball_r", "spine_01", "spine_02", "spine_03", "neck_01", "Head",
  "clavicle_l", "upperarm_l", "lowerarm_l", "hand_l", "clavicle_r", "upperarm_r", "lowerarm_r", "hand_r"];
/** how far a finger's end is from the wrist, at the most, m (and to spare) */
const FINGERS = 0.24;

const P = new THREE.Vector3(), T = new THREE.Vector3(), L = new THREE.Vector3();
const QE = new THREE.Quaternion(), QP = new THREE.Quaternion();

export class GroundClamp {
  /** how far the body is lifted now, m (eases back down) */
  private lift = 0;
  private applied = 0;
  /** how far each limb is being lifted now: eases in (a limb doesn't jump out of the floor in one frame) */
  private limbUp = LIMBS.map(() => 0);

  constructor(private readonly c: Character) {}

  undo(): void {
    this.c.body.position.y -= this.applied;
    this.applied = 0;
  }

  /** those joints of this body, and the hips they hang from */
  private hips: THREE.Object3D | undefined;
  private joints: THREE.Object3D[] = [];

  /**
   * Where everything is that could be in the ground: the trunk, the legs and the arms down to the
   * wrists. (All of a body, fingers too, is three times as much, and only somebody with a hand near the
   * ground needs it.)
   */
  private find(): void {
    const c = this.c, hips = c.bone("pelvis");
    if (hips !== this.hips) {
      this.hips = hips;
      this.joints = JOINTS.map(n => c.bone(n)).filter(b => b !== undefined);
    }
    hips?.updateWorldMatrix(true, false);
    for (const b of this.joints) put(b);
  }

  /** Lift and bend so nothing is under the ground. `dt` eases the lift back down. */
  apply(ground: GroundProbe, dt: number): void {
    const c = this.c;
    const k = c.params.height / 175;
    // the floor under a point, looking from a little above it (not from high up, where it would
    // find the top of whatever the point is beside). Only floor near the feet's level counts: a
    // hand beside a post or over a table isn't on the ground
    const floorTop = c.root.position.y + 0.4 * k;
    /** how far a point (P) is under the ground, allowing for `clr`: 0 or less if it isn't (one well above any floor that counts isn't looked at) */
    const under = (clr: number) => {
      if (P.y - clr * k >= floorTop) return 0;
      const g = ground(P.x, P.z, P.y + 0.25 * k, 0.6 * k)?.y;
      // (begun inside a wall, the look down says nothing about the floor)
      if (g === undefined || g > P.y + 0.25 * k - 1e-3) return 0;
      return g < floorTop ? g + clr * k - P.y : 0;
    };
    this.find();
    // the trunk: how far under the ground the deepest part is
    let need = 0;
    for (const [name, clr] of TRUNK) {
      const b = c.bone(name);
      if (!b) continue;
      P.setFromMatrixPosition(b.matrixWorld);
      need = Math.max(need, under(clr));
    }
    // up at once, down slowly (so it doesn't bob)
    this.lift = need > this.lift ? need : Math.max(need, this.lift - 0.4 * dt);
    if (this.lift > 1e-4) {
      c.body.position.y += this.lift;
      this.applied += this.lift;
      this.find();
    }
    // hands and feet: bend the limb so they rest on the ground
    for (let li = 0; li < LIMBS.length; li++) {
      const limb = LIMBS[li]!;
      const a = c.bone(limb.a), b = c.bone(limb.b), end = c.bone(limb.end);
      if (!a || !b || !end) continue;
      let up = 0;
      // (nor the fingers of a hand held well above it)
      const arm = li < 2, low = !arm || end.matrixWorld.elements[13]! - FINGERS * c.scale < floorTop;
      if (arm && low) end.updateMatrixWorld(true);
      if (low) for (const [name, clr] of limb.points) {
        const bone = c.bone(name);
        if (!bone) continue;
        P.setFromMatrixPosition(bone.matrixWorld);
        up = Math.max(up, under(clr));
      }
      // ease towards it (about 50 ms): a hand that slips under the floor comes out over a few frames
      // instead of the arm snapping, and eases back once it's clear
      const was = this.limbUp[li]!;
      this.limbUp[li] = was + (up - was) * Math.min(1, dt / 0.05);
      up = this.limbUp[li]!;
      if (up <= 1e-4) continue;
      end.getWorldQuaternion(QE);
      end.getWorldPosition(T).y += up;
      // (a knee faces the way the hips do, an elbow the other way from the body)
      const other = arm ? null : c.bone(limb.a === "thigh_l" ? "thigh_r" : "thigh_l");
      if (other) L.setFromMatrixPosition(a.matrixWorld).sub(P.setFromMatrixPosition(other.matrixWorld)).multiplyScalar(limb.a === "thigh_l" ? 1 : -1).setY(0).normalize();
      else L.set(limb.way, 0, 0).applyQuaternion(c.root.getWorldQuaternion(QP));
      if (arm) solveTwoBone({ thigh: a, calf: b, foot: end }, T, L); else solveTwoBone({ thigh: a, calf: b, foot: end }, T, L, KNEE_SPREAD);
      // the hand or foot keeps its angle to the world
      end.parent!.getWorldQuaternion(QP);
      end.quaternion.copy(QP.invert().multiply(QE));
      end.updateMatrixWorld(true);
    }
  }
}

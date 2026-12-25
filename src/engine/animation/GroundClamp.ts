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
const QE = new THREE.Quaternion(), QP = new THREE.Quaternion(), QA = new THREE.Quaternion(), QB = new THREE.Quaternion(), QC = new THREE.Quaternion();
/** a limb this far into the ground (m, on a 1.75 m body) is bent all the way out of it; less far, by as much */
const SOFT = 0.015;
/** hips lower than this over where he stands (m, a 1.75 m body) are a sitting man's, not a standing or crouching one's */
const SEATED = 0.4;

export class GroundClamp {
  /** how far the body is lifted now, m (eases back down) */
  private lift = 0;
  private applied = 0;
  /** how far each limb is being lifted now: eases in (a limb doesn't jump out of the floor in one frame) */
  private limbUp = LIMBS.map(() => 0);
  /** how settled each limb is in the ground, 0 … 1: one that's in it to stay is brought all the way out, however little it's in */
  private stays = LIMBS.map(() => 0);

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

  /**
   * Lift and bend so nothing is under the ground. `dt` eases the lift back down. `near`: how far above
   * where the body stands a floor still counts as its own (m, a 1.75 m body).
   */
  apply(ground: GroundProbe, dt: number, near = 0.4): void {
    const c = this.c;
    const k = c.params.height / 175;
    // the floor under a point, looking from a little above it (not from high up, where it would
    // find the top of whatever the point is beside). Only floor near the feet's level counts: a
    // hand beside a post or over a table isn't on the ground
    const floorTop = c.root.position.y + near * k;
    /** how far a point (P) is under the ground, allowing for `clr`: 0 or less if it isn't (one well above any floor that counts isn't looked at) */
    // (a point deep under it is still looked for from above the floor: looked for from under, there was
    // no floor to find, and a foot a quarter of a metre down was let go to hang there)
    const under = (clr: number) => {
      if (P.y - clr * k >= floorTop) return 0;
      const from = Math.max(P.y + 0.25 * k, c.root.position.y + 0.3 * k);
      const g = ground(P.x, P.z, from, from - P.y + 0.35 * k)?.y;
      // (begun inside a wall, the look down says nothing about the floor)
      if (g === undefined || g > from - 1e-3) return 0;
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
    // somebody lying down or on the way up bends their legs any way at all: the knee keeps its own way
    // out. (Kept to the front, as a standing leg's is, a leg lying flat was folded knee-up into the air.)
    const head = c.bone("Head"), hips = this.hips;
    const upright = head && hips ? (head.matrixWorld.elements[13]! - hips.matrixWorld.elements[13]!) / Math.max(1e-3, P.setFromMatrixPosition(head.matrixWorld).distanceTo(T.setFromMatrixPosition(hips.matrixWorld))) : 1;
    // (nor is somebody sitting on the ground standing on his legs, upright as he sits: sliding, or getting
    // up out of it, a leg folded under him has to fold further to bring its foot up out of the ground)
    const seated = hips ? hips.matrixWorld.elements[13]! - c.root.position.y < SEATED * k : false;
    const spread = upright > 0.8 && !seated ? KNEE_SPREAD : Infinity;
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
      // (getting up, the quicker the further it's behind: a foot going down through the floor was 7 cm under before it was caught)
      // (stood there: his soles were most of a centimetre into the floor. On its way out, or slipped out of it: not)
      const stays = this.stays[li]! + (Math.abs(up - was) < 0.002 * k && up > 3e-4 * k ? dt : -dt) / 0.3;
      this.stays[li] = THREE.MathUtils.clamp(stays, 0, 1);
      this.limbUp[li] = was + (up - was) * Math.min(1, (dt / 0.05) * THREE.MathUtils.clamp((up - was) / (0.03 * k), 1, spread === Infinity ? 2 : 1));
      up = this.limbUp[li]!;
      if (up <= 1e-4) continue;
      end.getWorldQuaternion(QE);
      end.getWorldPosition(T).y += up;
      // (a knee faces the way the hips do, an elbow the other way from the body)
      const other = arm ? null : c.bone(limb.a === "thigh_l" ? "thigh_r" : "thigh_l");
      if (other) L.setFromMatrixPosition(a.matrixWorld).sub(P.setFromMatrixPosition(other.matrixWorld)).multiplyScalar(limb.a === "thigh_l" ? 1 : -1).setY(0).normalize();
      else L.set(limb.way, 0, 0).applyQuaternion(c.root.getWorldQuaternion(QP));
      QA.copy(a.quaternion); QB.copy(b.quaternion);
      if (arm) solveTwoBone({ thigh: a, calf: b, foot: end }, T, L); else solveTwoBone({ thigh: a, calf: b, foot: end }, T, L, spread);
      // the first centimetres in by degrees: the bend isn't in proportion to the lift (the knee is turned
      // to where it may point as well), so a foot a hair under the floor moved the whole leg, and moved
      // it back in one frame when it came clear
      if (up < SOFT * k) {
        const w = Math.max(up / (SOFT * k), THREE.MathUtils.smoothstep(this.stays[li]!, 0, 1));
        QC.copy(a.quaternion); a.quaternion.copy(QA).slerp(QC, w);
        QC.copy(b.quaternion); b.quaternion.copy(QB).slerp(QC, w);
        a.updateMatrixWorld(true);
      }
      // the hand or foot keeps its angle to the world
      end.parent!.getWorldQuaternion(QP);
      end.quaternion.copy(QP.invert().multiply(QE));
      end.updateMatrixWorld(true);
    }
  }
}

import * as THREE from "three";
import type { Character } from "../character/Character";
import { solveTwoBone, type GroundProbe } from "./FootIK";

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
interface Limb { a: string; b: string; end: string; points: [string, number][]; side: 1 | -1 }
const LIMBS: Limb[] = [
  { a: "upperarm_l", b: "lowerarm_l", end: "hand_l", points: [["hand_l", 0.03], ["middle_02_l", 0.012], ["index_02_l", 0.012], ["thumb_02_l", 0.012]], side: 1 },
  { a: "upperarm_r", b: "lowerarm_r", end: "hand_r", points: [["hand_r", 0.03], ["middle_02_r", 0.012], ["index_02_r", 0.012], ["thumb_02_r", 0.012]], side: -1 },
  { a: "thigh_l", b: "calf_l", end: "foot_l", points: [["foot_l", 0.045], ["ball_l", 0]], side: 1 },
  { a: "thigh_r", b: "calf_r", end: "foot_r", points: [["foot_r", 0.045], ["ball_r", 0]], side: -1 },
];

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

  /** Lift and bend so nothing is under the ground. `dt` eases the lift back down. */
  apply(ground: GroundProbe, dt: number): void {
    const c = this.c;
    const k = c.params.height / 175;
    // the floor under a point, looking from a little above it (not from high up, where it would
    // find the top of whatever the point is beside)
    // find the top of whatever the point is beside). Only floor near the feet's level counts: a
    // hand beside a post or over a table isn't on the ground
    const floorTop = c.root.position.y + 0.4 * k;
    const groundAt = (x: number, z: number, y: number) => {
      const g = ground(x, z, y + 0.25 * k, 0.6 * k)?.y;
      return g !== undefined && g < floorTop ? g : -Infinity;
    };
    c.root.updateMatrixWorld(true);
    // the trunk: how far under the ground the deepest part is
    let need = 0;
    for (const [name, clr] of TRUNK) {
      const b = c.bone(name);
      if (!b) continue;
      b.getWorldPosition(P);
      need = Math.max(need, groundAt(P.x, P.z, P.y) + clr * k - P.y);
    }
    // up at once, down slowly (so it doesn't bob)
    this.lift = need > this.lift ? need : Math.max(need, this.lift - 0.4 * dt);
    if (this.lift > 1e-4) {
      c.body.position.y += this.lift;
      this.applied += this.lift;
      c.root.updateMatrixWorld(true);
    }
    // hands and feet: bend the limb so they rest on the ground
    for (let li = 0; li < LIMBS.length; li++) {
      const limb = LIMBS[li]!;
      const a = c.bone(limb.a), b = c.bone(limb.b), end = c.bone(limb.end);
      if (!a || !b || !end) continue;
      let up = 0;
      for (const [name, clr] of limb.points) {
        const bone = c.bone(name);
        if (!bone) continue;
        bone.getWorldPosition(P);
        up = Math.max(up, groundAt(P.x, P.z, P.y) + clr * k - P.y);
      }
      // ease towards it (about 50 ms): a hand that slips under the floor comes out over a few frames
      // instead of the arm snapping, and eases back once it's clear
      const was = this.limbUp[li]!;
      up = Math.max(0, up);
      this.limbUp[li] = was + (up - was) * Math.min(1, dt / 0.05);
      up = this.limbUp[li]!;
      if (up <= 1e-4) continue;
      end.getWorldQuaternion(QE);
      end.getWorldPosition(T).y += up;
      L.set(limb.side, 0, 0).applyQuaternion(c.root.getWorldQuaternion(QP));
      solveTwoBone({ thigh: a, calf: b, foot: end }, T, L);
      // the hand or foot keeps its angle to the world
      end.parent!.getWorldQuaternion(QP);
      end.quaternion.copy(QP.invert().multiply(QE));
      end.updateMatrixWorld(true);
    }
  }
}

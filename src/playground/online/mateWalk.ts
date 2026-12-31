import { Euler } from "three";
import { FOOT_IK, FootIK, type GroundProbe, type StrideWarp } from "../../engine/animation/FootIK";
import { GroundClamp } from "../../engine/animation/GroundClamp";
import { tiltHips, uprightFor } from "../../engine/animation/Posture";
import type { Character } from "../../engine/character/Character";
import { PLAYER_GAIT } from "../../engine/character/gait";
import { GaitLayer, type GaitNow } from "../../engine/motion/GaitLayer";
import { STRIDE } from "../../engine/player/Player";

const TURN = new Euler();
/** walking, running or standing on their feet; and of that, what the player's own clips are matched from (their stride's shortened: Player's STRIDE) */
const AFOOT = /^M_(Neutral|Relaxed)_(Stand|Walk|Run|Sprint|Transition|Idle|Crouch)/, OWN = /Crouch|Idle_Break/;
/** is this clip one whose feet are on the ground, and how much of its stride does the player's body take (null: not one of those) */
export function strideFor(clip: string): number | null { return !AFOOT.test(clip) ? null : OWN.test(clip) ? 1 : /_Sprint/.test(clip) ? STRIDE.run : STRIDE.walk; }

/**
 * Another player's body, finished as one's own is (Player.ts): the line only says which clip they're in and where. Played
 * bare, their feet slid (the body goes 0.72 of the clip's stride), they stooped, and stood in kerbs and stairs.
 */
export class MateWalk {
  private readonly ik: FootIK; private readonly gait: GaitLayer; private readonly clamp: GroundClamp;
  private readonly now: GaitNow = { yaw: 0, v: 0, on: 0, arms: 1, stride: STRIDE.walk }; private readonly st: StrideWarp = { k: 1, shift: 0, dx: 0, dz: 1 };
  private readonly contact: [boolean | null, boolean | null] = [null, null]; private k = STRIDE.walk; private upright = 0; private weight = 0;
  constructor(private readonly c: Character, private readonly ground: GroundProbe) { this.ik = new FootIK(c); this.gait = new GaitLayer(c, PLAYER_GAIT); this.clamp = new GroundClamp(c); }

  /** before the clip's put on */
  before(): void { this.ik.undo(); }
  /** after it: `clip`, how fast they go (m/s, over the ground and which way), and whether anybody sees it from near */
  after(dt: number, clip: string, vx: number, vz: number, seen: boolean): void {
    const c = this.c, at = c.root.position, v = Math.hypot(vx, vz), of = strideFor(clip), yaw = TURN.setFromQuaternion(c.root.quaternion, "YXZ").y;
    if (!seen || dt <= 0) { this.ik.leave(dt); this.weight = 0; return; }
    const under = of === null ? null : this.ground(at.x, at.z, at.y + 0.6, 1.2), down = !!under && Math.abs(under.y - at.y) < 0.35, matched = down && of !== null && !OWN.test(clip);
    this.k += ((of ?? 1) - this.k) * (1 - Math.exp(-dt / 0.35));
    this.upright += ((matched ? uprightFor(v, c.scale) : 0) - this.upright) * (1 - Math.exp(-dt / 0.25)); tiltHips(c, -this.upright);
    const n = this.now; n.yaw = yaw; n.v = v; n.on = matched ? 1 : 0; n.stride = this.k; this.gait.pose(dt, n);
    this.weight += ((down ? 1 : 0) - this.weight) * (1 - Math.exp(-dt / 0.08));
    const s = this.st; s.k = this.k; s.shift = s.k < 0.999 ? Math.min(STRIDE.shift * v, STRIDE.maxShift * c.scale) : 0;
    if (v > 0.2) { s.dx = vx / v; s.dz = vz / v; } else { s.dx = Math.sin(yaw); s.dz = Math.cos(yaw); }
    if (this.weight < 0.02) { this.ik.leave(dt); return; }
    this.ik.apply(this.ground, this.weight, dt, FOOT_IK, { contact: c.footContact(this.contact), stride: s, carry: this.gait });
    if (down) this.clamp.apply(this.ground, dt);
  }
}

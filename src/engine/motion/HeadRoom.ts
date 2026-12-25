import * as THREE from "three";
import { put, turned } from "../character/bones";
import type { Character } from "../character/Character";
import type { PhysicsWorld } from "../physics/PhysicsWorld";
import { StaticProbe } from "../vehicle/probe";
import type { Face } from "./WallAhead";

/** m the head's bone is kept from a wall, for a body of ordinary size (its nose, and the front of what he wears, are 13 cm ahead of it), and it's eased into within `SOFT` of that */
const CLEAR = 0.17, SOFT = 0.05;
/** the wall's looked for again at this height, m: something lower is leant over */
const HIGH = 1.52;
/** a wall that came or went, or lies this much elsewhere, m, all in one frame: taken up over `OVER` s, not at once */
const JUMP = 0.03, OVER = 0.12;
/** how much of the straightening the head doesn't follow (his face stays to the wall, not to the sky) */
const LEVEL = 0.55;

/**
 * Stopping at a wall, the clips pitch the chest and the head forward over the feet, as anybody does who stops
 * short: recorded with nothing there, and at a wall his face went into it. Here the back straightens by just so
 * much that the head stays clear. The feet, and the hips over them, are left as they are.
 *
 * Costs nothing where there's no wall, and one ray where there is.
 */
export class HeadRoom {
  /** the wall as high as his head (null: none there), for his eyes to keep off too */
  face: Face | null = null;
  private readonly found: Face = { x: 0, z: 0, at: 0 };
  private readonly probe: StaticProbe;
  private readonly from = { x: 0, y: 0, z: 0 };
  private readonly dir = { x: 0, y: 0, z: 0 };
  private readonly spine: THREE.Object3D[];
  private readonly head: THREE.Object3D | undefined;
  /** what it came to last time, m, and what's still to be given back of a sudden change in it */
  private was = 0;
  private carry = 0;

  constructor(world: PhysicsWorld, private readonly c: Character) {
    this.probe = new StaticProbe(world, true);
    this.spine = ["spine_01", "spine_02", "spine_03", "neck_01", "Head"].map(n => c.bone(n)).filter(b => !!b);
    this.head = c.bone("Head");
  }

  /** `wall` what he's walking up to, or stands at (WallAhead's). His bones have to be where they'll be drawn but for this. */
  apply(dt: number, wall: Face | null): void {
    this.face = null;
    const c = this.c, s = c.scale, p = c.root.position, head = this.head;
    if (!head || this.spine.length < 5 || (!wall && Math.abs(this.carry) + Math.abs(this.was) < 1e-4)) { this.was = this.carry = 0; return; }
    let want = 0;
    if (wall) {
      const { from, dir, found: f } = this, off = Math.max(0.05, p.x * wall.x + p.z * wall.z - wall.at);
      from.x = p.x; from.y = p.y + HIGH * s; from.z = p.z; dir.x = -wall.x; dir.z = -wall.z;
      const d = this.probe.cast(from, dir, off + 0.4);
      f.x = wall.x; f.z = wall.z;
      if (d !== null) {
        f.at = p.x * wall.x + p.z * wall.z - d;
        this.face = f;
        head.updateWorldMatrix(true, false);
        const m = head.matrixWorld.elements, short = CLEAR * s - (m[12]! * f.x + m[14]! * f.z - f.at), soft = SOFT * s;
        want = short <= -soft ? 0 : short >= soft ? short : (short + soft) ** 2 / (4 * soft);
      }
    }
    if (Math.abs(want - this.was) > JUMP) this.carry += this.was - want;
    this.was = want;
    this.carry *= Math.exp(-dt / OVER);
    const push = THREE.MathUtils.clamp(want + this.carry, 0, 0.6 * s);
    if (push < 1e-4) return;
    // bent back at each of three joints by the same: the lower ones carry the head further. (Twice: an arc isn't a line)
    const f = this.found, a = this.spine[0]!, b = this.spine[1]!, d = this.spine[2]!;
    a.updateWorldMatrix(true, false);
    const hx = head.matrixWorld.elements[12]! * f.x + head.matrixWorld.elements[14]! * f.z;
    let round = 0;
    for (let i = 0; i < 2; i++) {
      if (i) head.updateWorldMatrix(true, false);
      const h = head.matrixWorld.elements, left = push - (h[12]! * f.x + h[14]! * f.z - hx);
      const arm = Math.max(0.3 * s, 3 * h[13]! - a.matrixWorld.elements[13]! - b.matrixWorld.elements[13]! - d.matrixWorld.elements[13]!), by = THREE.MathUtils.clamp(left / arm, -0.3, 0.3);
      round += by * 3;
      tip(a, f, by); tip(b, f, by); tip(d, f, by);
    }
    head.parent!.updateWorldMatrix(true, false);
    tip(this.spine[3]!, f, -round * LEVEL * 0.5);
    tip(head, f, -round * LEVEL * 0.5);
  }

  clear(): void { this.was = this.carry = 0; this.face = null; }
  dispose(): void { this.probe.dispose(); }
}

/** Turn a joint, whose parent is where it'll be, so that what's over it goes out along the face's way by `by` rad. */
function tip(o: THREE.Object3D, f: Face, by: number): void {
  AXIS.set(f.z, 0, -f.x).applyQuaternion(turned(o.parent!, Q).invert());
  o.quaternion.premultiply(T.setFromAxisAngle(AXIS, by));
  put(o);
}

const AXIS = new THREE.Vector3(), Q = new THREE.Quaternion(), T = new THREE.Quaternion();

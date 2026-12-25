import * as THREE from "three";
import { put, turned } from "../character/bones";
import type { Character } from "../character/Character";
import type { PhysicsWorld } from "../physics/PhysicsWorld";
import { StaticProbe } from "../vehicle/probe";
import type { Face } from "./WallAhead";

/** m the head's bone is kept from a wall, for a body of ordinary size (its nose, and the front of what he wears, are 13 cm ahead of it), and it's eased into within `SOFT` of that: a sprinter's head comes at it at three metres a second, and in a hand's breadth less his chest was kicked back */
const CLEAR = 0.185, SOFT = 0.15;
/** the wall's looked for again at this height, m: something lower is leant over */
const HIGH = 1.52;
/** a wall that's come or gone, or lies this much elsewhere (m), all in one frame: taken up over a few frames (`OVER`, 1/s), not at once; and however suddenly he stops, his back goes with it this soon (`SOON`, 1/s) */
const ELSE = 0.03, OVER = 16, SOON = 75;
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
  /** which way over the ground and how far, m, his head has to come: what it came to last time, what's still to be given back of a change of wall, and what he's shown at; and how fast the last two are going */
  private readonly was = { x: 0, z: 0 };
  private readonly carry = { x: 0, z: 0, vx: 0, vz: 0 };
  private readonly now = { x: 0, z: 0, vx: 0, vz: 0 };
  private readonly way: Face = { x: 0, z: 0, at: 0 };
  private busy = false;

  constructor(world: PhysicsWorld, private readonly c: Character) {
    this.probe = new StaticProbe(world, true);
    this.spine = ["spine_01", "spine_02", "spine_03", "neck_01", "Head"].map(n => c.bone(n)).filter(b => !!b);
    this.head = c.bone("Head");
  }

  /** `wall` what he's walking up to, or stands at (WallAhead's). His bones have to be where they'll be drawn but for this. */
  apply(dt: number, wall: Face | null): void {
    const before = this.face, bx = this.found.x, bz = this.found.z, bat = this.found.at;
    this.face = null;
    const c = this.c, s = c.scale, p = c.root.position, head = this.head;
    if (!head || this.spine.length < 5 || (!wall && !this.busy)) { this.still(); return; }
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
    const { found: f0, was, carry, now, way: f } = this, wx = want * f0.x, wz = want * f0.z;
    // (another wall than a frame ago, that is. How far his head's gone at the same one is his own doing, and even)
    if (!before !== !this.face || Math.abs(f0.at - bat) > ELSE || f0.x * bx + f0.z * bz < 0.98) { carry.x += was.x - wx; carry.z += was.z - wz; }
    was.x = wx; was.z = wz;
    follow(carry, 0, 0, OVER, dt);
    follow(now, wx + carry.x, wz + carry.z, SOON, dt);
    const far = Math.hypot(now.x, now.z), push = Math.min(far, 0.6 * s);
    this.busy = far > 1e-4 || !!this.face;
    if (push < 1e-4) return;
    f.x = now.x / far; f.z = now.z / far;
    // bent back at each of three joints by the same: the lower ones carry the head further. (Twice: an arc isn't a line)
    const a = this.spine[0]!, b = this.spine[1]!, d = this.spine[2]!;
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

  private still(): void {
    const { was, carry, now } = this;
    was.x = was.z = carry.x = carry.z = carry.vx = carry.vz = now.x = now.z = now.vx = now.vz = 0; this.busy = false;
  }

  clear(): void { this.still(); this.face = null; }
  dispose(): void { this.probe.dispose(); }
}

/** Go after (x, z), as soon as `w` (1/s) says, from however it's going now. */
function follow(p: { x: number; z: number; vx: number; vz: number }, x: number, z: number, w: number, dt: number): void {
  const jx = p.x - x, jz = p.z - z, gx = p.vx + jx * w, gz = p.vz + jz * w, k = Math.exp(-w * dt);
  p.x = x + (jx + gx * dt) * k; p.z = z + (jz + gz * dt) * k;
  p.vx = (p.vx - gx * w * dt) * k; p.vz = (p.vz - gz * w * dt) * k;
}

/** Turn a joint, whose parent is where it'll be, so that what's over it goes out along the face's way by `by` rad. */
function tip(o: THREE.Object3D, f: Face, by: number): void {
  AXIS.set(f.z, 0, -f.x).applyQuaternion(turned(o.parent!, Q).invert());
  o.quaternion.premultiply(T.setFromAxisAngle(AXIS, by));
  put(o);
}

const AXIS = new THREE.Vector3(), Q = new THREE.Quaternion(), T = new THREE.Quaternion();

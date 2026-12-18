import * as THREE from "three";
import type { Character } from "../character/Character";

/**
 * A blow rocking the upper body, on top of the animation: the spine, neck and head are tipped away
 * from the hit and spring back, a little past and back again, like a body taking a punch and
 * steadying itself. Cheap enough for everyone in a crowd (no physics bodies needed).
 *
 * The rock is an angle (radians, about a world axis) with a speed; each frame it's a damped spring
 * pulling it back to nothing. Call `undo` before the animation updates and `apply` after it.
 */
const CHAIN: [string, number][] = [["spine_01", 0.15], ["spine_02", 0.25], ["spine_03", 0.3], ["neck_01", 0.15], ["Head", 0.15]];
/** about 2 Hz, and settling within a second (damping ratio 0.45) */
const OMEGA = 2 * Math.PI * 2;
const ZETA = 0.45;
const MAX = 0.7;

const Q = new THREE.Quaternion(), PQ = new THREE.Quaternion(), AX = new THREE.Vector3();

export class HitSpring {
  /** the tilt now, as an axis × angle (world), and how fast it changes */
  private readonly angle = new THREE.Vector3();
  private readonly speed = new THREE.Vector3();
  private readonly saved = new Map<THREE.Bone, THREE.Quaternion>();

  constructor(private readonly c: Character) {}

  /**
   * A blow: `dir` the way it pushes (world), `amount` how hard (a rough angular speed, rad/s; a solid
   * punch is about 4). `high` (0 … 1): how much of it lands on the head rather than the body.
   */
  kick(dir: THREE.Vector3, amount: number, high = 0.5): void {
    // tipping away from the blow: about the axis up × push
    const push = dir.clone().setY(0);
    if (push.lengthSq() < 1e-8) return;
    AX.set(0, 1, 0).cross(push.normalize());
    AX.normalize();
    this.speed.addScaledVector(AX, amount * (0.8 + 0.4 * high));
    this.high = THREE.MathUtils.clamp(high, 0, 1);
  }
  private high = 0.5;

  get active(): boolean {
    return this.angle.lengthSq() > 1e-6 || this.speed.lengthSq() > 1e-6;
  }

  undo(): void {
    for (const [b, q] of this.saved) b.quaternion.copy(q);
    this.saved.clear();
  }

  apply(dt: number): void {
    if (!this.active) return;
    // the spring: a'' = -ω² a - 2ζω a'
    const h = Math.min(dt, 1 / 30);
    this.speed.addScaledVector(this.angle, -OMEGA * OMEGA * h).multiplyScalar(Math.max(0, 1 - 2 * ZETA * OMEGA * h));
    this.angle.addScaledVector(this.speed, h);
    if (this.angle.length() > MAX) this.angle.setLength(MAX);
    if (this.angle.lengthSq() < 1e-7 && this.speed.lengthSq() < 1e-5) { this.angle.set(0, 0, 0); this.speed.set(0, 0, 0); return; }
    const total = this.angle.length();
    AX.copy(this.angle).divideScalar(total);
    for (const [name, share] of CHAIN) {
      const b = this.c.bone(name);
      if (!b || !b.parent) continue;
      // the head and neck take more of a blow that landed high
      const k = name === "Head" || name === "neck_01" ? share * (0.5 + this.high) : share * (1.3 - 0.6 * this.high);
      if (!this.saved.has(b)) this.saved.set(b, b.quaternion.clone());
      // turn the bone by a world rotation: parent⁻¹ · R · parent · local
      b.parent.getWorldQuaternion(PQ);
      Q.setFromAxisAngle(AX, total * k);
      const local = PQ.clone().invert().multiply(Q).multiply(PQ);
      b.quaternion.premultiply(local);
    }
    this.c.root.updateMatrixWorld(true);
  }
}

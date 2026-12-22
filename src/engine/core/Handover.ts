import * as THREE from "three";

/**
 * What a camera shows: where it is, what it looks at, its field of view (degrees), and the way it
 * looks (its heading, 0 along +z, and how far down, radians); and how that's changing (a second):
 * what it looks at, where it is from there (in the frame of the way it looks), its field of view.
 */
export interface View {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
  yaw: number;
  pitch: number;
  vel: { look: THREE.Vector3; arm: THREE.Vector3; fov: number };
  /** how fast it's being turned round by itself (not by the player), rad/s */
  drift?: number;
}

/** no pace carried over is faster than this, m/s (it'd be a cut, not a movement) */
const FASTEST = 12;

/** The picture a camera shows, frame by frame (to hand over to another). */
export class Picture {
  private readonly pos = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly arm = new THREE.Vector3();
  private fov = 55;
  private yaw = 0;
  private readonly vel = { look: new THREE.Vector3(), arm: new THREE.Vector3(), fov: 0 };
  private shown = false;

  /** Note what's shown this frame, `dt` after the last. */
  note(dt: number, pos: THREE.Vector3, look: THREE.Vector3, fov: number, yaw: number): void {
    const arm = turn(P.subVectors(pos, look), -yaw);
    // (a frame that took next to no time says nothing of the pace)
    if (dt > 0.002) {
      const k = this.shown ? 1 / dt : 0;
      this.vel.look.subVectors(look, this.look).multiplyScalar(k).clampLength(0, FASTEST);
      this.vel.arm.subVectors(arm, this.arm).multiplyScalar(k).clampLength(0, FASTEST);
      this.vel.fov = (fov - this.fov) * k;
      this.shown = true;
    }
    this.pos.copy(pos);
    this.look.copy(look);
    this.arm.copy(arm);
    this.fov = fov;
    this.yaw = yaw;
  }

  /** A cut (put somewhere else): what's shown next isn't a movement. */
  cut(): void {
    this.shown = false;
    this.vel.look.set(0, 0, 0);
    this.vel.arm.set(0, 0, 0);
    this.vel.fov = 0;
  }

  view(): View {
    const d = Math.max(1e-6, this.pos.distanceTo(this.look));
    return {
      pos: this.pos.clone(), look: this.look.clone(), fov: this.fov, yaw: this.yaw,
      pitch: Math.asin(THREE.MathUtils.clamp((this.pos.y - this.look.y) / d, -1, 1)),
      vel: { look: this.vel.look.clone(), arm: this.vel.arm.clone(), fov: this.vel.fov },
    };
  }
}

/** something carried over: how far off it was at first, and how fast it was going that way */
interface Off { x: THREE.Vector3; v: THREE.Vector3 }
const off = (): Off => ({ x: new THREE.Vector3(), v: new THREE.Vector3() });

/**
 * One camera taking over from another without a jump, in place or in pace: the new one starts at the
 * picture the old one left, moving as it was, and the difference between the two dies away smoothly
 * while the new one follows and turns as it always does. (Where it is, is kept from what it looks at,
 * in the frame of the way it looks: so turning the view meanwhile turns the lot, at once.)
 */
export class Handover {
  private from: View | null = null;
  private readonly look = off();
  private readonly arm = off();
  private fov = 0;
  private fovV = 0;
  private t = 0;
  private dur = 0;
  /** the new camera's own look, arm and field of view a frame ago (its pace is known from the second frame) */
  private last: { look: THREE.Vector3; arm: THREE.Vector3; fov: number; view: View } | null = null;

  /** From the view as it was, over `dur` seconds. */
  start(from: View, dur: number): void {
    this.from = from;
    this.last = null;
    this.t = 0;
    this.dur = dur;
  }

  /** Nothing carried over (a cut). */
  clear(): void {
    this.from = this.last = null;
    this.dur = 0;
  }

  get active(): boolean {
    return this.dur > 0;
  }

  /** The new camera's own `pos` and `look` (changed in place) and `fov` (returned), looking along `yaw`, eased from what was shown. */
  apply(dt: number, pos: THREE.Vector3, look: THREE.Vector3, fov: number, yaw: number): number {
    if (!(this.dur > 0)) return fov;
    const arm = turn(P.subVectors(pos, look), -yaw).clone();
    if (this.from) {
      // (the first frame: on from what was shown, as it was going)
      const f = this.from;
      this.from = null;
      this.last = { look: look.clone(), arm: arm.clone(), fov, view: f };
      turn(Q.subVectors(f.pos, f.look), -f.yaw);
      this.arm.x.copy(Q).addScaledVector(f.vel.arm, dt).sub(arm);
      this.look.x.copy(f.look).addScaledVector(f.vel.look, dt).sub(look);
      this.fov = f.fov + f.vel.fov * dt - fov;
      this.arm.v.set(0, 0, 0);
      this.look.v.set(0, 0, 0);
      this.fovV = 0;
    } else {
      if (this.last && dt > 0.002) {
        // (the second: the difference in pace, from how the new one's going)
        const { look: l, arm: a, fov: w, view: f } = this.last;
        this.last = null;
        this.look.v.copy(f.vel.look).addScaledVector(P.subVectors(look, l), -1 / dt);
        this.arm.v.copy(f.vel.arm).addScaledVector(P.subVectors(arm, a), -1 / dt);
        this.fovV = f.vel.fov - (fov - w) / dt;
      }
      this.t += dt;
    }
    if (this.t >= this.dur) { this.dur = 0; return fov; }
    const u = this.t / this.dur, u3 = u * u * u;
    const k = 1 - u3 * (u * (u * 6 - 15) + 10), kv = this.dur * (u - 6 * u3 + 8 * u3 * u - 3 * u3 * u * u);
    look.addScaledVector(this.look.x, k).addScaledVector(this.look.v, kv);
    arm.addScaledVector(this.arm.x, k).addScaledVector(this.arm.v, kv);
    pos.copy(turn(arm, yaw)).add(look);
    return fov + this.fov * k + this.fovV * kv;
  }
}

const P = new THREE.Vector3(), Q = new THREE.Vector3();

/** a vector turned by `a` about the upright */
function turn(v: THREE.Vector3, a: number): THREE.Vector3 {
  const c = Math.cos(a), s = Math.sin(a), x = v.x;
  v.x = x * c + v.z * s;
  v.z = -x * s + v.z * c;
  return v;
}

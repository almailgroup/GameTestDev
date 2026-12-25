import * as THREE from "three";
import { COMFORT, EYE_PITCH } from "./FollowCamera";

/**
 * The view on foot from the player's own eyes: where their head is, looking where you look, their own
 * body, arms and legs below.
 *
 * The camera behind them goes on under it (it has the turning, and is what it's gone back to), and
 * this is laid over: easing in through the back of the head and out again, so changing over is one
 * short movement and not a cut. The head's own bob at each step is mostly taken out, as your eyes
 * do for you: enough is left to feel the steps.
 */

/** the picture's width, degrees, whatever its shape; and how tall it may be with that */
const ACROSS = 98, TALL = { least: 56, most: 80 };
/** the eyes from the head's bone, m (a person 1.75 m tall): up, ahead, and further ahead looking down (over the chest, not into it) */
const EYE = { up: 0.075, ahead: 0.09, over: 0.1 };
/** how closely the eyes follow the head, a second (each of two times over): up and down, and across the view */
const SOFT = { up: 6.5, across: 6 };
/**
 * The furthest that leaves them from where the eyes are, m (a person 1.75 m tall): over them, under them
 * (his collar and chest are there), to a side, behind (his neck) and ahead; up to `free` of that it's left as
 * it is (a walk's or a run's bob is within it), and what's past it is given up, `soon` of it a second.
 */
const LEFT = { over: 0.3, under: 0.1, aside: 0.15, behind: 0.1, ahead: 0.3, free: 0.6, soon: 11 };
/**
 * And never through the wall they've walked up to: this far off it, m (the picture's near edge is 8 cm ahead, and
 * its corners half as far again), eased into within `soft`; one that comes or goes all at once is taken up over `over` s.
 */
const OFF = { least: 0.14, soft: 0.03, jump: 0.03, over: 0.12 };
/** how soon the eyes go up and down with the ground he's on, 1/s */
const STEPS = 28;
/** seconds from the one view to the other */
const TIME = 0.42;

/** The view's height, degrees, for a picture `aspect` wide for its height, with the player's own setting (55 is the game's). */
export function eyeFov(aspect: number, setting: number = COMFORT.fov): number {
  const across = Math.min(118, ACROSS + (setting - 55) * 0.6), tall = (2 * Math.atan(Math.tan((across * Math.PI) / 360) / Math.max(0.3, aspect)) * 180) / Math.PI;
  return THREE.MathUtils.clamp(tall, TALL.least, TALL.most);
}

/**
 * Which way the body goes about it, seen from its own eyes, for the way it's asked to move (`x` to the
 * right, `y` ahead): facing the way you look and stepping sideways or back, or simply walking and
 * running on ahead, as it does anyway. `was` is what it's doing now (so it doesn't flicker between).
 */
export function sidestep(x: number, y: number, was: boolean): boolean {
  if (Math.hypot(x, y) < 0.05) return true;
  return Math.abs(Math.atan2(x, y)) > (was ? 0.42 : 0.62);
}

export class EyeCam {
  /** 0 behind them … 1 in their eyes */
  share = 0;
  private t = 0;
  /** the head from the feet, its bob taken out (and half way to it: smoothed twice over, the quick part of each step goes and the slow part stays) */
  private readonly head = new THREE.Vector3();
  private readonly half = new THREE.Vector3();
  private feet = 0;
  private feetV = 0;
  private placed = false;
  /** how fast they're going, eased (it widens a touch at a run) */
  private pace = 0;
  /** how far they're held back by a wall, m, and what's still to come of a sudden change in it */
  private held = 0;
  private late = 0;
  private nx = 0;
  private nz = 0;

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  /** in their eyes (or so nearly that their head would be in the way) */
  get inside(): boolean { return this.share > 0.55; }

  /** Out of it at once (moved somewhere else, another camera). */
  cut(): void { this.t = this.share = this.held = this.late = 0; this.placed = false; }

  /**
   * One frame, after the camera behind's: `on` whether they're to be seen from their eyes, `feet` where
   * they stand, `head` where the head's bone is (both in the world, as drawn), `size` their scale, `yaw`
   * and `pitch` the camera behind's, `speed` theirs, m/s, `less` 0 … 1 another shot taking over from it,
   * `wall` what they're stopped at or walking up to, as high as their head (what's in front of it has p · (x, z) over `at`).
   */
  update(dt: number, on: boolean, feet: THREE.Vector3, head: THREE.Vector3, size: number, yaw: number, pitch: number, speed: number, less = 0, wall: { x: number; z: number; at: number } | null = null): void {
    this.t = THREE.MathUtils.clamp(this.t + (on ? dt : -dt) / TIME, 0, 1);
    const t = this.t, k = t * t * t * (t * (t * 6 - 15) + 10) * (1 - less);
    this.share = k;
    if (t <= 0) { this.placed = false; this.held = this.late = 0; return; }
    // the head over the feet, and the feet's own height, each followed softly: steps, stairs, breathing
    H.subVectors(head, feet);
    if (!this.placed || H.distanceToSquared(this.head) > 0.5 || Math.abs(feet.y - this.feet) > 1.2) { this.head.copy(H); this.half.copy(H); this.feet = feet.y; this.feetV = 0; this.pace = speed; this.placed = true; }
    else if (dt > 0) {
      // up and down, and from side to side across the view, twice over: a walking head goes 11 cm up and
      // down and 7 from side to side, twice a second, and half of that was left in the picture. Along
      // the view it's followed closely: leaning into a run mustn't leave the eyes in the chest. (Twice over too: a
      // jump throws his head forward a foot in a tenth of a second, and the picture was thrown after it)
      const a = 1 - Math.exp(-dt * 16), v = 1 - Math.exp(-dt * SOFT.up), w = 1 - Math.exp(-dt * SOFT.across);
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      for (let i = 0; i < 2; i++) {
        const to = i ? this.half : H, it = i ? this.head : this.half, dx = to.x - it.x, dz = to.z - it.z;
        const along = dx * fx + dz * fz, across = dx * fz - dz * fx, ka = a;
        it.x += fx * along * ka + fz * across * w; it.z += fz * along * ka - fx * across * w; it.y += (to.y - it.y) * v;
      }
      // (his feet leave the ground, and stop dead on it: his eyes go with them from still, and slow down with his knees)
      const j = this.feet - feet.y, g = this.feetV + j * STEPS, e = Math.exp(-STEPS * dt);
      this.feet = feet.y + (j + g * dt) * e; this.feetV = (this.feetV - g * STEPS * dt) * e;
      this.pace += (speed - this.pace) * (1 - Math.exp(-dt * 3));
    }
    const p = THREE.MathUtils.clamp(pitch - EYE_PITCH.level, -1.45, 1.45), down = THREE.MathUtils.smoothstep(p, 0.15, 1.3);
    const ahead = (EYE.ahead + EYE.over * down) * size;
    // how far that's left them from the head itself: no further than the head is big. (In a vault, a climb, a
    // crouch, a run's first lean, it was up to half a metre: the eyes inside his own chest, the picture full of
    // the inside of his robe.) What's over is given up, so they close in again as soon as the head's still.
    // (The height of his feet isn't in this: a stair is still taken smoothly.)
    const ox = this.head.x - H.x, oy = this.head.y - H.y, oz = this.head.z - H.z;
    const along = -(ox * Math.sin(yaw) + oz * Math.cos(yaw)), across = ox * Math.cos(yaw) - oz * Math.sin(yaw);
    const far = Math.hypot(across / LEFT.aside, oy / (oy > 0 ? LEFT.over : LEFT.under), along / (along > 0 ? LEFT.ahead : LEFT.behind)) / size;
    if (far > LEFT.free) {
      const room = 1 - LEFT.free, give = (1 - (LEFT.free + room * Math.tanh((far - LEFT.free) / room)) / far) * (dt > 0 ? 1 - Math.exp(-dt * LEFT.soon) : 1);
      this.head.x -= ox * give; this.head.y -= oy * give; this.head.z -= oz * give;
      this.half.x -= ox * give; this.half.y -= oy * give; this.half.z -= oz * give;
    }
    P.set(feet.x + this.head.x - Math.sin(yaw) * ahead, this.feet + this.head.y + EYE.up * size, feet.z + this.head.z - Math.cos(yaw) * ahead);
    if (wall || this.late) {
      const short = wall ? OFF.least - (P.x * wall.x + P.z * wall.z - wall.at) : -1;
      const by = short <= -OFF.soft ? 0 : short >= OFF.soft ? short : (short + OFF.soft) ** 2 / (4 * OFF.soft);
      if (Math.abs(by - this.held) > OFF.jump) this.late += this.held - by;
      this.held = by;
      this.late = Math.abs(this.late) < 1e-4 ? 0 : this.late * Math.exp(-dt / OFF.over);
      if (wall) { this.nx = wall.x; this.nz = wall.z; }
      const back = Math.max(0, by + this.late);
      P.x += this.nx * back; P.z += this.nz * back;
    } else this.held = 0;
    Q.setFromEuler(EU.set(-p, yaw, 0));
    const cam = this.camera, fov = eyeFov(cam.aspect) + (COMFORT.widen ? Math.min(4, Math.max(0, this.pace - 2) * 0.8) : 0);
    cam.position.lerp(P, k);
    cam.quaternion.slerp(Q, k);
    const f = cam.fov + (fov - cam.fov) * k;
    if (Math.abs(cam.fov - f) > 1e-3) { cam.fov = f; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }
}

const H = new THREE.Vector3(), P = new THREE.Vector3();
const Q = new THREE.Quaternion(), EU = new THREE.Euler(0, 0, 0, "YXZ");

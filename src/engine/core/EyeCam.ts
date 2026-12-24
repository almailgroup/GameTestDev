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
  /** the head from the feet, its bob taken out */
  private readonly head = new THREE.Vector3();
  private feet = 0;
  private placed = false;
  /** how fast they're going, eased (it widens a touch at a run) */
  private pace = 0;

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  /** in their eyes (or so nearly that their head would be in the way) */
  get inside(): boolean { return this.share > 0.55; }

  /** Out of it at once (moved somewhere else, another camera). */
  cut(): void { this.t = this.share = 0; this.placed = false; }

  /**
   * One frame, after the camera behind's: `on` whether they're to be seen from their eyes, `feet` where
   * they stand, `head` where the head's bone is (both in the world, as drawn), `size` their scale, `yaw`
   * and `pitch` the camera behind's, `speed` theirs, m/s, `less` 0 … 1 another shot taking over from it.
   */
  update(dt: number, on: boolean, feet: THREE.Vector3, head: THREE.Vector3, size: number, yaw: number, pitch: number, speed: number, less = 0): void {
    this.t = THREE.MathUtils.clamp(this.t + (on ? dt : -dt) / TIME, 0, 1);
    const t = this.t, k = t * t * t * (t * (t * 6 - 15) + 10) * (1 - less);
    this.share = k;
    if (t <= 0) { this.placed = false; return; }
    // the head over the feet, and the feet's own height, each followed softly: steps, stairs, breathing
    H.subVectors(head, feet);
    if (!this.placed || H.distanceToSquared(this.head) > 0.5 || Math.abs(feet.y - this.feet) > 1.2) { this.head.copy(H); this.feet = feet.y; this.pace = speed; this.placed = true; }
    else if (dt > 0) {
      const a = 1 - Math.exp(-dt * 11), v = 1 - Math.exp(-dt * 7);
      this.head.x += (H.x - this.head.x) * a; this.head.z += (H.z - this.head.z) * a; this.head.y += (H.y - this.head.y) * v;
      this.feet += (feet.y - this.feet) * (1 - Math.exp(-dt * 18));
      this.pace += (speed - this.pace) * (1 - Math.exp(-dt * 3));
    }
    const p = THREE.MathUtils.clamp(pitch - EYE_PITCH.level, -1.45, 1.45), down = THREE.MathUtils.smoothstep(p, 0.15, 1.3);
    const ahead = (EYE.ahead + EYE.over * down) * size;
    P.set(feet.x + this.head.x - Math.sin(yaw) * ahead, this.feet + this.head.y + EYE.up * size, feet.z + this.head.z - Math.cos(yaw) * ahead);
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

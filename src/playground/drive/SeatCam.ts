import * as THREE from "three";
import { COMFORT } from "../../engine/core/FollowCamera";
import type { CamFeel } from "./camFeel";

/**
 * The view from the driver's seat: the driver's own eyes, in the car with everything round them (the
 * wheel in their hands, the dash, the pillars, the road over the bonnet).
 *
 * The eyes are where the driver's head is, followed softly in the car's own frame, so breathing and
 * settling into the seat don't jog the picture; looking round turns the head about its neck, so the
 * view shifts across the cabin a little as it does for anyone. The head keeps itself steadier than
 * the car: over a bump the cabin moves round the view a touch. Let go of the look on the move and it
 * comes back to the road.
 *
 * It's wide (`seatFov`): a windscreen, a dash and both mirrors at once, as you'd take in sat there.
 */

/** the whole picture's width, degrees, whatever its shape; and how tall it may be with that */
const ACROSS = 106, TALL = { least: 58, most: 82 };
/** looks this far down, left alone; and how far the head turns: round, up and down, rad */
const DOWN = 0.11, ROUND = 2.5, UP = 0.75, UNDER = 1;
/** the eyes from the middle of the head, m: up, and forward */
const EYE = { up: -0.07, ahead: 0.07 };

/** The view's height, degrees, for a picture `aspect` wide for its height, with the player's own setting (55 is the game's). */
export function seatFov(aspect: number, setting: number = COMFORT.fov): number {
  const across = Math.min(124, ACROSS + (setting - 55) * 0.6), tall = (2 * Math.atan(Math.tan((across * Math.PI) / 360) / Math.max(0.3, aspect)) * 180) / Math.PI;
  return THREE.MathUtils.clamp(tall, TALL.least, TALL.most);
}

/** the most the head's thrown, m: sideways in a bend, forward braking, back pulling away */
const THROWN = { side: 0.028, brake: 0.035, pull: 0.02 };

export class SeatCam {
  private yaw = 0;
  private pitch = 0;
  private idle = 0;
  private homing = 0;
  private placed = false;
  /** the middle of the head, in the car's frame */
  private readonly head = new THREE.Vector3();
  /** the car's own up, as the head has it: a moment late */
  private readonly up = new THREE.Vector3(0, 1, 0);
  private jolt = 0;
  private joltT = 0;
  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  /** Not looking from here any more: the next time starts afresh, straight ahead. */
  leave(): void {
    this.placed = false;
    this.yaw = this.pitch = this.jolt = 0;
  }

  /** which way the head's turned from straight ahead, rad (+ left), and how far down it looks */
  get look(): { yaw: number; pitch: number } { return { yaw: this.yaw, pitch: this.pitch }; }

  /** The mouse or right stick, radians this frame. */
  turn(dx: number, dy: number): void {
    if (dx || dy) this.idle = this.homing = 0;
    this.yaw = THREE.MathUtils.clamp(this.yaw - dx, -ROUND, ROUND);
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy, -UP, UNDER);
  }

  /** A knock of `dv` m/s: the head's thrown about for a moment. */
  shake(dv: number): void {
    if (dv >= 1.2) this.jolt = Math.max(this.jolt, Math.min(0.09, 0.008 * dv));
  }

  /**
   * One frame: `at` and `q` the car as it's drawn, `head` the middle of the driver's head in the world,
   * `speed` along its nose, `feel` the drive as it's felt (worked out by the camera behind).
   */
  update(dt: number, at: THREE.Vector3, q: THREE.Quaternion, head: THREE.Vector3, speed: number, feel: CamFeel): void {
    const cam = this.camera;
    this.idle += dt;
    if (this.idle > 1.4 && Math.abs(speed) > 3) {
      this.homing += dt;
      const k = 1 - Math.exp(-dt * 2.4 * THREE.MathUtils.smoothstep(this.homing, 0, 0.8));
      this.yaw -= this.yaw * k; this.pitch -= this.pitch * k;
    } else this.homing = 0;
    // the head, in the car's frame
    H.copy(head).sub(at).applyQuaternion(QI.copy(q).invert());
    U.set(0, 1, 0).applyQuaternion(q);
    if (!this.placed || H.distanceToSquared(this.head) > 0.25) { this.head.copy(H); this.up.copy(U); }
    else { this.head.lerp(H, 1 - Math.exp(-dt * 5)); this.up.lerp(U, 1 - Math.exp(-dt * 7)).normalize(); }
    this.placed = true;
    // the eyes, turning about the middle of the head
    E.set(0, 0, EYE.ahead).applyAxisAngle(Y, this.yaw);
    E.y += EYE.up;
    // (thrown about a little, as a head on a neck is: out of the bend, forward under the brakes, back as it pulls)
    const by = feel.thrown;
    E.x -= by.side * THROWN.side * COMFORT.shake; E.z -= by.back * (by.back < 0 ? THROWN.brake : THROWN.pull) * COMFORT.shake;
    cam.position.copy(this.head).add(E).applyQuaternion(q).add(at);
    // the way it looks: with the car, a camera's −z along the car's +z
    cam.quaternion.copy(q).multiply(L.setFromEuler(EU.set(-(DOWN + this.pitch), this.yaw + Math.PI, 0)));
    // steadier than the car: some of its tipping is left out
    T.crossVectors(U, this.up).multiplyScalar(0.4).clampLength(0, 0.05);
    const a = T.length();
    if (a > 1e-5) cam.quaternion.premultiply(L.setFromAxisAngle(T.divideScalar(a), a));
    const share = 0.5;
    cam.position.y += feel.lift * share;
    cam.rotateZ(feel.roll * share); cam.rotateX(feel.pitch * share); cam.rotateY(feel.yaw * share);
    if (this.jolt > 1e-3) {
      this.joltT += dt;
      const j = this.jolt * COMFORT.shake, t = this.joltT * 29;
      cam.rotateX(Math.sin(t) * j * 0.6); cam.rotateY(Math.sin(t * 1.31 + 1) * j * 0.5); cam.rotateZ(Math.sin(t * 0.87 + 2) * j * 0.4);
      this.jolt *= Math.exp(-dt * 5);
    }
    // (a touch wider with speed, as the view behind is)
    const fov = seatFov(cam.aspect) + (COMFORT.widen ? Math.min(5, Math.abs(speed) * 0.09) : 0);
    if (Math.abs(cam.fov - fov) > 1e-3) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }
}

const H = new THREE.Vector3(), U = new THREE.Vector3(), E = new THREE.Vector3(), T = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);
const QI = new THREE.Quaternion(), L = new THREE.Quaternion(), EU = new THREE.Euler(0, 0, 0, "YXZ");

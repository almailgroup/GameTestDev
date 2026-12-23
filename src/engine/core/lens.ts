import * as THREE from "three";
import { BOXES } from "./lensShaders";

/**
 * What the lens does this frame, as numbers (the pipeline hands them to lensShaders.ts's passes): what's out
 * of focus and how far, how the eye has moved since the last picture, what's kept sharp, the heat over the road.
 * Someone (playground/drive/driveLens.ts) sets what's wanted, then calls `frame` once for each picture.
 *
 * Sizes are in thousandths of the picture's height, so it looks the same however many pixels are drawn.
 *
 * Movement: a point's place in the last picture is worked out from its depth and from where the eye was
 * then, and it's drawn out over the part of that way it covers while the shutter's open. The shutter's open for a
 * set time, not a set share of a frame: at 30 frames a second a point has gone four times as far between pictures
 * as at 120, a quarter of it is drawn, and the streak's as long. The eye's turning counts for less than its going
 * forward: a street that swings round in a corner has to be read.
 */

/** the shutter's open this long at most, s */
export const SHUTTER = 1 / 100;
/** how much of the eye's turning is drawn */
const TURNING = 0.5;
/** further than this in one frame isn't a movement: a cut (m/s, with some to spare for a short frame, m; and radians a second, radians) */
const CUT = { pace: 160, some: 1.5, turn: 9, bit: 0.25 };

/** something kept sharp: where its middle is and how it's turned (its nose +z), half its width, height and length, m */
export interface Kept { at: THREE.Vector3; turn: THREE.Quaternion; half: THREE.Vector3 }

/** The share of a frame's movement that's drawn, for a frame `dt` s long and movement blur of this strength (0 … 1). */
export const shutterFor = (strength: number, dt: number): number => (dt > 1e-4 ? strength * SHUTTER / dt : 0);

/** Was it a cut between two pictures `dt` s apart: the eye `moved` m and turned `turned` rad? */
export const isCut = (moved: number, turned: number, dt: number): boolean => moved > CUT.some + CUT.pace * dt || turned > CUT.bit + CUT.turn * dt;

/** How far out of focus something `d` m off is, the same sum as the shaders' `focusAt`: under 0 nearer than the focus. */
export function focusAt(d: number, focus: THREE.Vector4, near: number, far: number): number {
  return far * THREE.MathUtils.smoothstep(d, focus.z, focus.w) - near * (1 - THREE.MathUtils.smoothstep(d, focus.x, focus.y));
}

export class Lens {
  /** fully soft up to x, sharp from y to z, fully soft from w, m (photo mode: x −1, and w the aperture) */
  readonly focus = new THREE.Vector4(1, 2, 1000, 5000);
  /** the blur very near and far off, and the longest a movement's drawn: thousandths of the picture's height */
  near = 0;
  far = 0;
  longest = 14;
  /** how much of the far blur the open sky gets, 0 … 1 */
  sky = 0.4;
  /** how strong the movement's blur is, 0 … 1 */
  motion = 0;
  /** the heat over the road: how far it bends what's seen through it (thousandths of the height), and the eye's height over that road, m */
  heat = 0;
  over = 3;
  /** taps for the blur, and for what's very near */
  taps: readonly [number, number] = [12, 6];

  /** for the shaders */
  readonly back = new THREE.Matrix4();
  readonly view = new THREE.Vector4();
  readonly up = new THREE.Vector3();
  readonly boxes = new Float32Array(BOXES * 16);
  count = 0;
  shutter = 0;
  time = 0;

  private readonly wasAt = new THREE.Vector3();
  private readonly wasTurned = new THREE.Quaternion();
  private readonly eye = new THREE.Quaternion();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private seen = false;

  /** The next picture isn't the last one moved on. */
  cut(): void { this.seen = false; }

  /** Is there anything for it to do? */
  get idle(): boolean { return this.near < 0.02 && this.far < 0.02 && this.motion < 0.002; }

  /** Once for each picture, the camera where it's drawn from, `dt` s after the last. (Then `keep` what's to stay sharp.) */
  frame(camera: THREE.PerspectiveCamera, dt: number): void {
    const { eye, q, v } = this, p = camera.projectionMatrix;
    eye.copy(camera.quaternion);
    // (all from where the eye is now: far out on the map a float has only centimetres left)
    v.subVectors(camera.position, this.wasAt);
    const cut = !this.seen || isCut(v.length(), eye.angleTo(this.wasTurned), dt);
    this.shutter = cut ? 0 : shutterFor(this.motion, dt);
    if (cut) this.back.copy(p);
    else {
      q.copy(eye).slerp(this.wasTurned, TURNING).invert();
      v.applyQuaternion(q);
      this.back.makeRotationFromQuaternion(q.multiply(eye)).setPosition(v).premultiply(p);
    }
    this.wasAt.copy(camera.position);
    this.wasTurned.copy(eye);
    this.seen = true;
    this.view.set(1 / p.elements[0]!, 1 / p.elements[5]!, camera.near, camera.far);
    q.copy(eye).invert();
    this.up.set(0, 1, 0).applyQuaternion(q);
    this.time = (this.time + Math.min(dt, 0.1)) % 628.3185307;
    this.count = 0;
  }

  /** Keep this sharp (after `frame`): the first is your own car, drawn out by no movement at all; the rest go their own way, `gone` m since the last picture. */
  keep(camera: THREE.Camera, k: Kept, gone: THREE.Vector3 | null = null): void {
    if (this.count >= BOXES) return;
    const b = this.boxes, i = this.count++ * 16, { v } = this, q = this.q.copy(this.eye).invert();
    v.subVectors(k.at, camera.position).applyQuaternion(q).toArray(b, i);
    b[i + 3] = k.half.z;
    v.set(0, 0, 1).applyQuaternion(k.turn).applyQuaternion(q).toArray(b, i + 4);
    b[i + 7] = k.half.x;
    v.set(0, 1, 0).applyQuaternion(k.turn).applyQuaternion(q).toArray(b, i + 8);
    b[i + 11] = k.half.y;
    if (gone) v.copy(gone).applyQuaternion(q); else v.set(0, 0, 0);
    v.toArray(b, i + 12);
  }

  /** Where a point of the world was drawn out from in this picture, in shares of it (what `movedAt` works out in the shader, but for the longest): the tests ask. */
  streak(camera: THREE.PerspectiveCamera, world: THREE.Vector3): THREE.Vector2 {
    const p = world.clone().sub(camera.position).applyQuaternion(this.eye.clone().invert());
    const now = new THREE.Vector4(p.x, p.y, p.z, 1).applyMatrix4(camera.projectionMatrix), was = new THREE.Vector4(p.x, p.y, p.z, 1).applyMatrix4(this.back);
    return new THREE.Vector2(now.x / now.w - was.x / was.w, now.y / now.w - was.y / was.w).multiplyScalar(0.5 * this.shutter);
  }
}

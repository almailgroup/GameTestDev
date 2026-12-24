import * as THREE from "three";
import type { Quality } from "../../engine/core/device";
import type { Kept } from "../../engine/core/lens";
import type { Options } from "../../engine/core/options";
import type { FramePipeline } from "../../engine/core/pipeline";
import type { Seen } from "../../world/traffic/Traffic";

/**
 * When the game's seen through the lens (engine/core/lens.ts), and set how: at the wheel, coming in as you sit
 * down and going as you get out; and in photo mode, with the blur asked for there. The rest of the time the scene's
 * drawn straight on the canvas and nothing of this runs.
 *
 * At the wheel what matters is sharp whatever the speed: the car, the road a good way ahead, the traffic, the signs. What's
 * soft is the far city and the sky behind them, and what goes by right at the camera; both more, the faster you go.
 * It's no camera's own focus, but how an eye holds on the road.
 */

/** s: how quickly it comes and goes; and how long, back on foot, all it needs is kept for the next time */
const EASE = 0.4, KEEP = 40;
/** the far softness at rest and at full speed, and the very near's: thousandths of the picture's height */
const FAR = [2.6, 4.6] as const, NEAR = [5, 9] as const;
/** full speed for all this, m/s */
const FAST = 38;
/** cars this near are kept from being drawn out with the road, m */
const CARS = 32;

/** How soft it's to be: at `v` m/s, the camera `d` m from the car's middle, the car `long` m; into `focus` (lens.ts), and [near, far]. */
export function focusFor(v: number, d: number, long: number, focus: THREE.Vector4): readonly [number, number] {
  const fast = THREE.MathUtils.smoothstep(Math.abs(v), 2, FAST), face = Math.max(0.7, d - long / 2 - 0.4);
  // (sharp from just before the car; the road ahead for ten seconds at any speed: far more than you'd read a sign from)
  const from = 230 + 150 * fast;
  focus.set(face * 0.3, face * 0.85, from, from * 5.5);
  return [NEAR[0] + (NEAR[1] - NEAR[0]) * fast, FAR[0] + (FAR[1] - FAR[0]) * fast];
}

export interface LensFrame {
  /** the real time since the last picture, s */
  dt: number;
  camera: THREE.PerspectiveCamera;
  drive: { lensBox(out: Kept): number; readonly status: { speed: number } | null; /** seen from the driver's seat */ readonly inCabin?: boolean };
  traffic: { near(x: number, z: number, r: number): Seen[] } | null;
  /** the heat of midday (0 … 1) */
  heat: number;
  /** how much it's night, 0 … 1 */
  night: number;
  /** photo mode's blur, 0 … 1 (null: not in it) */
  photo: number | null;
  /** something else has the camera (flying over the map) */
  away: boolean;
}

export class DriveLens {
  /** 0 none, 1 with fewer taps, 2 in full: what the device holds (graphics.ts) */
  level: Quality["lens"] = 0;
  /** how much of each there is now, 0 … 1 */
  private dof = 0;
  private motion = 0;
  private rest = KEEP;
  private inPhoto = false;
  private inCabin = false;
  private readonly car: Kept = { at: new THREE.Vector3(), turn: new THREE.Quaternion(), half: new THREE.Vector3() };
  private readonly other: Kept = { at: new THREE.Vector3(), turn: new THREE.Quaternion(), half: new THREE.Vector3() };
  private readonly gone = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();
  private readonly nearest: Seen[] = [];

  constructor(private readonly pipeline: FramePipeline, private readonly o: Options, private readonly phone: boolean) {
    if (o.get("graphics.dof") || o.get("graphics.motionBlur")) pipeline.warmLens();
  }

  /** Once a frame, the camera where it'll be drawn from. */
  update(f: LensFrame): void {
    const { pipeline, o } = this, { lens } = pipeline, photo = f.photo !== null, share = f.away || photo ? 0 : f.drive.lensBox(this.car);
    if (photo !== this.inPhoto) { this.inPhoto = photo; lens.cut(); if (photo) this.dof = this.motion = 0; }
    // (from the seat nothing's soft: the wheel and the dash are close by and looked at as much as the road; and changing seats is a cut)
    const cabin = !!f.drive.inCabin && share > 0;
    if (cabin !== this.inCabin) { this.inCabin = cabin; lens.cut(); this.dof = 0; }
    const dof = this.level > 0 && !cabin && o.get("graphics.dof") ? share : 0, motion = this.level > 0 && o.get("graphics.motionBlur") ? share : 0;
    const k = 1 - Math.exp(-Math.min(f.dt, 0.1) / EASE);
    this.dof = settle(this.dof, dof, k);
    this.motion = settle(this.motion, motion, k);
    // (seated, it's kept on while either's wanted, however little there is of it yet)
    const on = photo ? f.photo! > 0.01 : this.dof > 0 || this.motion > 0;
    if (on || share > 0) this.rest = 0; else this.rest += f.dt;
    const wanted = this.level > 0 && (o.get("graphics.dof") || o.get("graphics.motionBlur"));
    pipeline.setLens(on ? "on" : wanted && this.rest < KEEP ? "ready" : "off");
    if (!on) return;
    lens.taps = this.level === 2 || photo ? [12, 6] : [8, 4];
    if (photo) {
      // focused on what's in the middle of the picture, as wide open as asked
      const wide = f.photo!;
      lens.focus.set(-1, 0, 0, 26 * wide * wide * pipeline.renderHeight / 1000);
      lens.near = lens.far = 16 * wide;
      lens.motion = lens.heat = 0;
      lens.taps = [32, 8];
      lens.frame(f.camera, f.dt);
      return;
    }
    const v = f.drive.status?.speed ?? 0, { camera } = f, at = this.car.at;
    const [near, far] = focusFor(v, camera.position.distanceTo(at), this.car.half.z * 2, lens.focus);
    lens.near = near * this.dof;
    lens.far = far * this.dof;
    lens.sky = 0.4 * (1 - Math.min(1, f.night * 2));
    lens.motion = this.motion;
    lens.heat = 1.7 * f.heat * Math.max(this.dof, this.motion);
    lens.over = Math.max(0.5, camera.position.y - (at.y - this.car.half.y));
    lens.frame(camera, f.dt);
    lens.keep(camera, this.car);
    if (this.motion > 0.01 && f.traffic && Math.abs(v) > 3) this.traffic(f, this.phone ? 2 : 4);
  }

  /** The nearest cars in sight, drawn out only by their own way over the picture, not as the road under them is. */
  private traffic(f: LensFrame, most: number): void {
    const { camera } = f, list = this.nearest, { ahead, other, gone } = this, c = camera.position, me = this.car.at;
    camera.getWorldDirection(ahead);
    list.length = 0;
    const far = (s: Seen) => (s.x - c.x) ** 2 + (s.z - c.z) ** 2;
    for (const s of f.traffic!.near(me.x, me.z, CARS)) {
      if ((s.x - c.x) * ahead.x + (s.z - c.z) * ahead.z < -2 || Math.abs(s.y - me.y) > 6) continue;
      let i = list.length;
      while (i > 0 && far(list[i - 1]!) > far(s)) i--;
      if (i < most) { list.splice(i, 0, s); if (list.length > most) list.length = most; }
    }
    for (const s of list) {
      const { length, width, height } = s.kind;
      other.half.set(width / 2 + 0.15, height / 2, length / 2 + 0.05);
      other.at.set(s.x, s.y + 0.07 + height / 2, s.z);
      other.turn.set(s.q.x, s.q.y, s.q.z, s.q.w);
      gone.set(Math.sin(s.yaw), 0, Math.cos(s.yaw)).multiplyScalar(s.wrecked ? 0 : s.speed * f.dt);
      this.pipeline.lens.keep(camera, other, gone);
    }
  }
}

/** eased over to `to`, and there once it's as good as there */
function settle(v: number, to: number, k: number): number {
  v += (to - v) * k;
  return Math.abs(to - v) < 0.004 ? to : v;
}

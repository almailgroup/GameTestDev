import * as THREE from "three";

/**
 * The third-person camera: behind the player and a little over their right shoulder. You turn it
 * with the mouse or right stick; it follows the player smoothly (softer up and down, so stairs and
 * landings don't jolt it) and comes in closer instead of going through walls.
 */

export interface CameraSettings {
  /** metres behind */
  distance: number;
  /** metres to the right of the player's head (over the shoulder) */
  shoulder: number;
  /** how high it looks at, as a share of the player's height */
  height: number;
  /** field of view, degrees */
  fov: number;
  /** how quickly it catches up with the player (higher is tighter) */
  follow: number;
}

export const CAMERA: CameraSettings = { distance: 3.6, shoulder: 0.45, height: 0.9, fov: 55, follow: 10 };

const MIN_PITCH = -0.55, MAX_PITCH = 1.25;

export class FollowCamera {
  /** radians: 0 looks along -z (the camera sits on the +z side) */
  yaw = 0;
  /** radians: positive looks down from above */
  pitch = 0.22;
  /** zoom multiplier on the distance */
  zoom = 1;
  /** 0 … 1: aiming (the left trigger) brings the camera in over the shoulder */
  aim = 0;
  private aimNow = 0;
  /**
   * A shot to move to instead of following (looking at the phone in your hand): where the camera
   * goes, what it looks at and its field of view. Set it each frame (it moves with the hand); null
   * eases back to following. `focusTime` is how long the move takes.
   */
  focus: { pos: THREE.Vector3; look: THREE.Vector3; fov: number } | null = null;
  focusTime = 0.55;
  /** 0 … 1: a jolt (a punch landing), dying away; the camera shakes by its square */
  private trauma = 0;
  private shakeT = 0;
  /** 0 … 1: how far into the focus shot the camera is */
  focusK = 0;
  private readonly lastFocus = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 30 };
  private readonly pivot = new THREE.Vector3();
  private placed = false;
  private readonly ray = new THREE.Raycaster();
  private readonly tmp = new THREE.Vector3();
  private readonly want = new THREE.Vector3();

  constructor(readonly camera: THREE.PerspectiveCamera, private readonly settings: CameraSettings = CAMERA) {}

  /** Turn by mouse or stick amounts. */
  turn(dx: number, dy: number): void {
    this.yaw -= dx;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy, MIN_PITCH, MAX_PITCH);
  }

  zoomBy(steps: number): void {
    this.zoom = THREE.MathUtils.clamp(this.zoom * Math.pow(1.15, steps), 0.45, 4);
  }

  /** Jolt the camera (0 … 1): a punch landing, a hard fall. */
  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /** Forward and right on the ground, for moving relative to the camera. */
  basis(): { fx: number; fz: number; rx: number; rz: number } {
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    return { fx, fz, rx: -fz, rz: fx };
  }

  /** Put the camera right behind someone facing `heading` (no smoothing). */
  snapBehind(target: THREE.Vector3, heading: number, personHeight: number): void {
    this.yaw = heading + Math.PI;
    this.placed = false;
    this.update(0, target, personHeight, []);
  }

  /** Follow `target` (the player's feet); `solids` are what the camera mustn't go through. */
  update(dt: number, target: THREE.Vector3, personHeight: number, solids: THREE.Object3D[]): void {
    const s = this.settings;
    this.aimNow += (this.aim - this.aimNow) * (dt > 0 ? 1 - Math.exp(-dt * 9) : 1);
    const want = this.want.set(target.x, target.y + personHeight * s.height, target.z);
    if (!this.placed || dt <= 0) { this.pivot.copy(want); this.placed = true; }
    else {
      const h = 1 - Math.exp(-dt * s.follow), v = 1 - Math.exp(-dt * s.follow * 0.55);
      this.pivot.x += (want.x - this.pivot.x) * h;
      this.pivot.z += (want.z - this.pivot.z) * h;
      this.pivot.y += (want.y - this.pivot.y) * v;
      // never let it fall too far behind (a fall, a teleport)
      if (this.pivot.distanceTo(want) > 3) this.pivot.lerp(want, 0.5);
    }
    const { rx, rz } = this.basis();
    const dist = s.distance * this.zoom * (1 - 0.42 * this.aimNow);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    // the point looked at sits over the shoulder
    const shoulder = s.shoulder * (1 + 0.35 * this.aimNow);
    const look = this.tmp.set(this.pivot.x + rx * shoulder, this.pivot.y, this.pivot.z + rz * shoulder);
    const pos = new THREE.Vector3(look.x + Math.sin(this.yaw) * cp * dist, look.y + sp * dist, look.z + Math.cos(this.yaw) * cp * dist);
    // come in rather than go through a wall (or under the floor)
    if (solids.length) {
      const dir = pos.clone().sub(look);
      const len = dir.length();
      this.ray.set(look, dir.normalize());
      this.ray.far = len;
      const hit = this.ray.intersectObjects(solids, false)[0];
      if (hit) pos.copy(look).addScaledVector(dir, Math.max(0.3, hit.distance - 0.25));
    }
    pos.y = Math.max(pos.y, 0.15);
    // easing into (or out of) a focus shot: smoothstep over `focusTime`
    if (this.focus) {
      this.lastFocus.pos.copy(this.focus.pos);
      this.lastFocus.look.copy(this.focus.look);
      this.lastFocus.fov = this.focus.fov;
    }
    const into = this.focus ? 1 : 0;
    const step = dt > 0 ? dt / this.focusTime : 1;
    this.focusK = into >= this.focusK ? Math.min(1, this.focusK + step) : Math.max(0, this.focusK - step);
    const k = this.focusK * this.focusK * (3 - 2 * this.focusK);
    let fov = s.fov * (1 - 0.06 * this.aimNow);
    if (k > 0) {
      pos.lerp(this.lastFocus.pos, k);
      look.lerp(this.lastFocus.look, k);
      fov += (this.lastFocus.fov - fov) * k;
    }
    if (Math.abs(this.camera.fov - fov) > 1e-3) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    // a jolt: a quick, smooth wobble of where it looks (and a little of where it is)
    if (this.trauma > 0 && dt > 0) {
      this.shakeT += dt;
      const t = this.shakeT, a = this.trauma * this.trauma * (1 - k);
      const n = (f: number, o: number) => Math.sin(t * f + o) * 0.6 + Math.sin(t * f * 2.3 + o * 1.7) * 0.4;
      look.x += n(31, 0) * 0.045 * a; look.y += n(29, 2) * 0.045 * a; look.z += n(33, 4) * 0.045 * a;
      pos.y += n(27, 6) * 0.015 * a;
      this.trauma = Math.max(0, this.trauma - dt * 2.2);
    }
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
  }
}

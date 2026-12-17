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
    if (this.camera.fov !== s.fov) { this.camera.fov = s.fov; this.camera.updateProjectionMatrix(); }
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
    const dist = s.distance * this.zoom;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    // the point looked at sits over the shoulder
    const look = this.tmp.set(this.pivot.x + rx * s.shoulder, this.pivot.y, this.pivot.z + rz * s.shoulder);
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
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
  }
}

import * as THREE from "three";
import { chaseYaw, turnToward } from "../../engine/vehicle/logic";

/**
 * The camera while driving: behind the vehicle and above it, swinging round after it through the
 * corners (not locked to it, which makes you seasick), further back and wider the faster it goes.
 * The mouse or right stick looks round; let go and, on the move, it drifts back behind. It comes in
 * rather than go through a wall, and stays above the ground. A hard knock (`shake`) shakes it for a
 * moment, harder the harder the knock.
 */
export class ChaseCam {
  /** radians: the way it looks (0 along +z) */
  private yaw = 0;
  private lookYaw = 0;
  private lookPitch = 0;
  private idle = 0;
  private zoom = 1;
  private placed = false;
  private readonly pivot = new THREE.Vector3();
  private readonly want = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private dist = 0;
  /** the shake: how hard (m of jolt), and its clock */
  private jolt = 0;
  private joltT = 0;

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  /** Start behind a vehicle facing `yaw` (no easing in). */
  snap(yaw: number): void {
    this.yaw = yaw;
    this.lookYaw = this.lookPitch = 0;
    this.placed = false;
  }

  /** A knock of `dv` m/s (the vehicle's change of speed): shakes the view for a moment. */
  shake(dv: number): void {
    if (dv < 1.2) return;
    this.jolt = Math.max(this.jolt, Math.min(0.45, 0.025 * dv));
  }

  /** The mouse or right stick (radians this frame), and the wheel (zoom steps). */
  turn(dx: number, dy: number, zoomSteps: number): void {
    if (dx || dy) this.idle = 0;
    this.lookYaw -= dx;
    this.lookPitch = THREE.MathUtils.clamp(this.lookPitch + dy, -0.15, 0.9);
    if (zoomSteps) this.zoom = THREE.MathUtils.clamp(this.zoom * Math.pow(1.15, zoomSteps), 0.6, 2.5);
  }

  /**
   * Follow a vehicle: `at` its origin (the ground under its middle), `yaw` its heading, `speed` along
   * its nose (m/s), `distance` and `height` how it's framed. `cast` says how far a ray gets before
   * something solid (null: nothing), `floor` the ground's height.
   */
  update(dt: number, at: THREE.Vector3, yaw: number, speed: number, distance: number, height: number,
    cast: (from: THREE.Vector3, dir: THREE.Vector3, far: number) => number | null, floor: (x: number, z: number) => number): void {
    const fast = Math.abs(speed);
    this.idle += dt;
    // (left alone on the move, the look drifts back to straight behind)
    if (this.idle > 1.2 && fast > 3) {
      const k = 1 - Math.exp(-dt * 1.6);
      this.lookYaw = turnToward(this.lookYaw, 0, k);
      this.lookPitch += (0 - this.lookPitch) * k;
    }
    const target = chaseYaw(yaw, speed, 0);
    // swings round after it: faster the faster it goes
    this.yaw = this.placed ? turnToward(this.yaw, target, 1 - Math.exp(-dt * (2.2 + fast * 0.08))) : target;
    const want = this.want.set(at.x, at.y + height * 0.62, at.z);
    if (!this.placed) this.pivot.copy(want);
    else {
      this.pivot.x = want.x; this.pivot.z = want.z;
      // (softer up and down: bumps don't shake it)
      this.pivot.y += (want.y - this.pivot.y) * (1 - Math.exp(-dt * 6));
      if (Math.abs(this.pivot.y - want.y) > 2) this.pivot.y = want.y;
    }
    const d = distance * this.zoom * (1 + Math.min(0.45, fast / 90));
    this.dist = this.placed ? this.dist + (d - this.dist) * (1 - Math.exp(-dt * 2)) : d;
    const yawNow = this.yaw + this.lookYaw, pitch = 0.16 + this.lookPitch;
    const dir = this.dir.set(-Math.sin(yawNow) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yawNow) * Math.cos(pitch));
    let reach = this.dist;
    const hit = cast(this.pivot, dir, reach + 0.4);
    if (hit !== null) reach = Math.max(1.2, hit - 0.4);
    const pos = this.pos.copy(this.pivot).addScaledVector(dir, reach);
    pos.y = Math.max(pos.y, floor(pos.x, pos.z) + 0.45);
    // looks at the vehicle's middle, a little over the pivot (framing it just below the centre of the
    // picture, as looking a little ahead of it did from behind): what it circles round and what it
    // looks at are on the same upright line through the middle, so turning the view round swings it
    // evenly about the vehicle's centre, not about a point off its nose
    this.look.set(at.x, this.pivot.y + 0.2, at.z);
    // (shaken: a quick wobble of the eye and where it looks, dying away)
    if (this.jolt > 1e-3) {
      this.joltT += dt;
      const j = this.jolt, t = this.joltT * 31;
      pos.x += Math.sin(t) * j; pos.y += Math.sin(t * 1.37 + 1) * j * 0.6; pos.z += Math.sin(t * 0.83 + 2) * j;
      this.look.y += Math.sin(t * 1.13 + 3) * j * 0.4;
      this.jolt *= Math.exp(-dt * 5);
    } else this.jolt = 0;
    this.camera.position.copy(pos);
    this.camera.lookAt(this.look);
    const fov = 58 + Math.min(14, fast * 0.22);
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    this.placed = true;
  }
}

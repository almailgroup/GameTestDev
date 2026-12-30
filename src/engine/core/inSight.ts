import * as THREE from "three";
import { SHADED, SIGHT } from "./sight";

const BALL = new THREE.Sphere();

/**
 * Many of one thing standing about a tile (its street lamps, its signals), drawn as one mesh: only those the
 * player can see are in it. The mesh is given all of them, and `update` leaves in the ones in view, plus the
 * ones near enough for their shadow to be.
 */
export class InSight {
  private readonly all: Float32Array;
  /** four each: the ball round it */
  private readonly balls: Float32Array;
  /** which are in the mesh now */
  private readonly now: Uint32Array;
  readonly total: number;

  constructor(readonly mesh: THREE.InstancedMesh) {
    const n = this.total = mesh.count, g = mesh.geometry, m = new THREE.Matrix4();
    if (!g.boundingSphere) g.computeBoundingSphere();
    // (whether any of it's in view: by all of them, not by those in it now)
    mesh.computeBoundingSphere();
    this.all = new Float32Array(mesh.instanceMatrix.array.subarray(0, n * 16));
    this.balls = new Float32Array(n * 4);
    this.now = new Uint32Array(n);
    for (let k = 0; k < n; k++) {
      this.now[k] = k;
      BALL.copy(g.boundingSphere!).applyMatrix4(m.fromArray(this.all, k * 16));
      this.balls.set([BALL.center.x, BALL.center.y, BALL.center.z, BALL.radius], k * 4);
    }
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }

  /** the view is the player's, as SIGHT has it */
  update(view: THREE.Frustum, eye: { x: number; z: number }): void {
    const { mesh, balls, now } = this;
    if (!mesh.visible) return;
    let n = 0, same = true;
    for (let k = 0, q = 0; k < this.total; k++, q += 4) {
      BALL.center.set(balls[q]!, balls[q + 1]!, balls[q + 2]!);
      BALL.radius = balls[q + 3]!;
      const dx = BALL.center.x - eye.x, dz = BALL.center.z - eye.z, reach = SHADED + BALL.radius;
      if (dx * dx + dz * dz > reach * reach && (!view.intersectsSphere(BALL) || SIGHT.far(BALL))) continue;
      if (same && (n >= mesh.count || now[n] !== k)) same = false;
      now[n++] = k;
    }
    if (same && n === mesh.count) return;
    const to = mesh.instanceMatrix.array;
    for (let i = 0; i < n; i++) { const at = now[i]! * 16; for (let q = 0; q < 16; q++) to[i * 16 + q] = this.all[at + q]!; }
    mesh.count = n;
    const a = mesh.instanceMatrix;
    a.clearUpdateRanges();
    a.addUpdateRange(0, n * 16);
    a.needsUpdate = n > 0;
  }
}

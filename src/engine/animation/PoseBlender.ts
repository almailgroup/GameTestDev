import * as THREE from "three";

/** how fast the old pose's motion dies away (half-life 0.07 s) */
const LAMBDA = Math.LN2 / 0.07;

/**
 * Smooths a sudden change in what's drawn over the animation (a punch starting, a hit's flinch, a
 * layer switching off): the dead blending the Character does between clips, for layers on top.
 *
 * Call `apply` once a frame after every layer has posed the bones (and before foot IK, which must
 * land exactly). Call `start` when something is about to jump: from then, for `dur` seconds, the
 * pose as it was keeps moving the way it was moving, slowing down, and blends into the new one.
 */
export class PoseBlender {
  private readonly shown: THREE.Quaternion[];
  private readonly prev: THREE.Quaternion[];
  private lastDt = 0;
  private tr: { q: THREE.Quaternion[]; w: THREE.Vector3[]; t: number; dur: number } | null = null;
  private readonly ext = new THREE.Quaternion();
  private readonly turn = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();
  private readonly target = new THREE.Quaternion();

  constructor(private readonly bones: readonly THREE.Bone[]) {
    this.shown = bones.map(b => b.quaternion.clone());
    this.prev = bones.map(b => b.quaternion.clone());
  }

  /** Blend whatever comes next in over `dur` seconds, starting from the pose as last drawn. */
  start(dur: number): void {
    const dt = this.lastDt;
    const w = this.bones.map((_, i) => angularVelocity(this.prev[i]!, this.shown[i]!, dt));
    this.tr = { q: this.shown.map(q => q.clone()), w, t: 0, dur: Math.max(0.02, dur) };
  }

  /** Forget the motion (after a teleport, or when physics has had the body). */
  reset(): void {
    this.tr = null;
    this.lastDt = 0;
    for (let i = 0; i < this.bones.length; i++) {
      this.shown[i]!.copy(this.bones[i]!.quaternion);
      this.prev[i]!.copy(this.bones[i]!.quaternion);
    }
  }

  get active(): boolean {
    return this.tr !== null;
  }

  apply(dt: number): void {
    const tr = this.tr;
    if (tr) {
      tr.t += dt;
      const x = Math.min(1, tr.t / tr.dur);
      const e = x * x * x * (x * (x * 6 - 15) + 10);
      const tau = (1 - Math.exp(-LAMBDA * tr.t)) / LAMBDA;
      for (let i = 0; i < this.bones.length; i++) {
        const b = this.bones[i]!, w = tr.w[i]!;
        const sp = w.length();
        if (sp > 1e-6) {
          this.axis.copy(w).divideScalar(sp);
          this.turn.setFromAxisAngle(this.axis, sp * tau);
          this.ext.multiplyQuaternions(this.turn, tr.q[i]!);
        } else this.ext.copy(tr.q[i]!);
        this.target.copy(b.quaternion);
        b.quaternion.slerpQuaternions(this.ext, this.target, e);
      }
      if (x >= 1) this.tr = null;
    }
    if (dt > 0) {
      for (let i = 0; i < this.bones.length; i++) {
        this.prev[i]!.copy(this.shown[i]!);
        this.shown[i]!.copy(this.bones[i]!.quaternion);
      }
      this.lastDt = dt;
    }
  }
}

/** The rotation speed (rad/s, about an axis in the parent's space) taking `a` to `b` in `dt`. */
export function angularVelocity(a: THREE.Quaternion, b: THREE.Quaternion, dt: number, max = 25): THREE.Vector3 {
  if (dt <= 0) return new THREE.Vector3();
  const d = b.clone().multiply(a.clone().invert());
  if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
  const sinH = Math.hypot(d.x, d.y, d.z);
  if (sinH < 1e-6) return new THREE.Vector3();
  const ang = 2 * Math.atan2(sinH, d.w);
  return new THREE.Vector3(d.x, d.y, d.z).multiplyScalar(Math.min(ang / dt, max) / sinH);
}

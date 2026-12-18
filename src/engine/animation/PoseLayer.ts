import * as THREE from "three";
import type { Character } from "../character/Character";

/**
 * Laying one of the sample's still poses over whatever is playing: the pose's turn against a base
 * pose (bone by bone, from each clip's first frame) is added on top, by a weight. Used for the
 * sample's leans (Poses/M_Neutral_Run_Lean_Pose_*, M_Neutral_Sprint_Pose_Lean_*).
 */
export class PoseLayer {
  private deltas = new Map<string, Map<string, THREE.Quaternion> | null>();
  private readonly q = new THREE.Quaternion();

  constructor(private readonly c: Character) {}

  /** whether both clips have loaded */
  ready(base: string, pose: string): boolean {
    return !!this.delta(base, pose);
  }

  private delta(base: string, pose: string): Map<string, THREE.Quaternion> | null {
    const key = `${base}|${pose}`;
    if (this.deltas.get(key)) return this.deltas.get(key)!;
    const b = this.c.clip(base), p = this.c.clip(pose);
    if (!b || !p) return null;
    const first = (clip: THREE.AnimationClip) => {
      const out = new Map<string, THREE.Quaternion>();
      for (const t of clip.tracks) if (t.name.endsWith(".quaternion"))
        out.set(t.name.slice(0, -11), new THREE.Quaternion(t.values[0], t.values[1], t.values[2], t.values[3]));
      return out;
    };
    const qb = first(b), qp = first(p), d = new Map<string, THREE.Quaternion>();
    for (const [n, q] of qp) {
      const from = qb.get(n);
      if (!from) continue;
      const dq = from.clone().invert().multiply(q).normalize();
      // the legs stay as the clip plays them (a lean is the upper body and hips over the feet)
      if (dq.angleTo(new THREE.Quaternion()) > 0.01 && !/thigh|calf|foot|ball|ik_/.test(n)) d.set(n, dq);
    }
    this.deltas.set(key, d);
    return d;
  }

  /** add `pose` (against `base`) on top of the current pose, by `weight` (0 … 1) */
  lay(base: string, pose: string, weight: number): void {
    if (weight < 0.005) return;
    const d = this.delta(base, pose);
    if (!d) return;
    for (const [n, dq] of d) {
      const bone = this.c.bone(n);
      if (!bone) continue;
      this.q.identity().slerp(dq, Math.min(1, weight));
      bone.quaternion.multiply(this.q);
    }
  }
}

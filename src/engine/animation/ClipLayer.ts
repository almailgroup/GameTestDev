import * as THREE from "three";

/**
 * A clip played over whatever the body is doing (a punch over a walk, a flinch over a stance): its
 * bone turns are sampled by hand at a time we choose and blended onto the bones after the animation
 * mixer has posed them, the upper body and the hips-and-legs each with their own weight. `undo` puts
 * the mixer's pose back before the next animation update (the mixer only writes what changed).
 *
 * `analyseStrike` reads a punch clip: which hand throws it, when the fist is furthest out, when the
 * move starts (the hand leaves the stance) and when it's back in the stance.
 */

interface Track { bone: string; times: ArrayLike<number>; values: ArrayLike<number> }

/** The game skeleton's bones above the hips (the rest are the hips and the legs). */
const LOWER = /^(pelvis|thigh_|calf_|foot_|ball_)/;

export class ClipPose {
  readonly tracks: Track[] = [];
  readonly duration: number;
  constructor(readonly clip: THREE.AnimationClip) {
    this.duration = clip.duration;
    for (const t of clip.tracks) {
      const dot = t.name.lastIndexOf(".");
      if (t.name.slice(dot + 1) !== "quaternion") continue;
      this.tracks.push({ bone: t.name.slice(0, dot), times: t.times, values: t.values });
    }
  }

  /** a bone's turn at time `t` (clamped to the clip) */
  sample(tr: Track, t: number, out: THREE.Quaternion): THREE.Quaternion {
    const { times, values } = tr;
    const n = times.length;
    if (n === 0) return out;
    if (t <= times[0]!) return out.fromArray(values as number[], 0);
    if (t >= times[n - 1]!) return out.fromArray(values as number[], (n - 1) * 4);
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (times[mid]! <= t) lo = mid; else hi = mid; }
    const u = (t - times[lo]!) / Math.max(1e-6, times[hi]! - times[lo]!);
    const a = [0, 0, 0, 0];
    THREE.Quaternion.slerpFlat(a, 0, values as number[], lo * 4, values as number[], hi * 4, u);
    return out.set(a[0]!, a[1]!, a[2]!, a[3]!);
  }

  /** Pose a skeleton (its bones by name) as the clip has it at `t` (turns only). */
  poseOn(bones: ReadonlyMap<string, THREE.Object3D>, t: number): void {
    for (const tr of this.tracks) {
      const b = bones.get(tr.bone);
      if (b) this.sample(tr, t, b.quaternion);
    }
  }
}

/** Blends a ClipPose onto a skeleton's bones, and takes it off again. */
export class ClipLayer {
  private readonly saved = new Map<THREE.Object3D, THREE.Quaternion>();
  private readonly q = new THREE.Quaternion();

  /**
   * Turn the bones towards the clip's pose at `t`: the upper body by `upper` (0 … 1), the hips and
   * legs by `lower`.
   */
  apply(bones: ReadonlyMap<string, THREE.Object3D>, pose: ClipPose, t: number, upper: number, lower: number): void {
    if (upper <= 1e-3 && lower <= 1e-3) return;
    for (const tr of pose.tracks) {
      const w = LOWER.test(tr.bone) ? lower : upper;
      if (w <= 1e-3) continue;
      const b = bones.get(tr.bone);
      if (!b) continue;
      if (!this.saved.has(b)) this.saved.set(b, b.quaternion.clone());
      b.quaternion.slerp(pose.sample(tr, t, this.q), Math.min(1, w));
    }
  }

  /** Note a bone's turn before changing it some other way (so `undo` puts it back too). */
  keep(b: THREE.Object3D): void {
    if (!this.saved.has(b)) this.saved.set(b, b.quaternion.clone());
  }

  /** Put the bones back as they were before `apply` (call before the animation updates). */
  undo(): void {
    for (const [b, q] of this.saved) b.quaternion.copy(q);
    this.saved.clear();
  }
}

/** What a punch clip does, read from its poses. */
export interface StrikeInfo {
  /** the hand that throws it */
  hand: "l" | "r";
  /** seconds into the clip: the hand leaves the stance, the fist is furthest out, back in the stance */
  start: number;
  contact: number;
  end: number;
  /** how far out the fist gets in front of the chest, m (on the skeleton it was read with) */
  reach: number;
}

/**
 * Read a punch clip on a copy of `bones` (the skeleton it will play on): which hand goes furthest
 * out in front of the chest, and when.
 */
export function analyseStrike(pose: ClipPose, bones: ReadonlyMap<string, THREE.Object3D>): StrikeInfo {
  // a copy of the skeleton to pose
  let top = bones.get("pelvis")!;
  while (top.parent && bones.get(top.parent.name) === top.parent) top = top.parent;
  const copy = top.clone(true);
  const rig = new Map<string, THREE.Object3D>();
  copy.traverse(b => { if (b.name) rig.set(b.name, b); });
  const at = (n: string) => rig.get(n)!.getWorldPosition(new THREE.Vector3());
  const step = 1 / 60;
  const n = Math.max(2, Math.round(pose.duration / step) + 1);
  const ext: Record<"l" | "r", number[]> = { l: [], r: [] };
  const hands: Record<"l" | "r", THREE.Vector3[]> = { l: [], r: [] };
  let fwd: THREE.Vector3 | null = null;
  for (let i = 0; i < n; i++) {
    pose.poseOn(rig, Math.min(pose.duration, i * step));
    copy.updateMatrixWorld(true);
    if (!fwd) {
      // which way the body faces, from its first pose: its left crossed with up
      const left = at("thigh_l").sub(at("thigh_r"));
      const up = at("Head").sub(at("pelvis")).normalize();
      fwd = new THREE.Vector3().crossVectors(left, up).normalize();
    }
    const chest = at("spine_03");
    for (const s of ["l", "r"] as const) {
      const h = at(`hand_${s}`);
      hands[s].push(h);
      ext[s].push(h.clone().sub(chest).dot(fwd));
    }
  }
  // the hand that gets furthest out, and when
  let hand: "l" | "r" = "r", ci = 0, best = -Infinity;
  for (const s of ["l", "r"] as const) ext[s].forEach((e, i) => { if (e > best) { best = e; hand = s; ci = i; } });
  // the move starts when that hand leaves the stance: going back from the contact, the last moment
  // it was all but still
  const speed = (i: number) => hands[hand][Math.min(n - 1, i + 1)]!.distanceTo(hands[hand][Math.max(0, i - 1)]!) / (2 * step);
  const scale = Math.max(1e-3, at("Head").distanceTo(at("pelvis")) / 0.6);
  let si = ci;
  while (si > 0 && speed(si) > 0.25 * scale) si--;
  // and ends when the hand is back where it finishes, and slow
  const last = hands[hand][n - 1]!;
  let ei = ci;
  while (ei < n - 1 && (hands[hand][ei]!.distanceTo(last) > 0.04 * scale || speed(ei) > 0.3 * scale)) ei++;
  return { hand, start: si * step, contact: ci * step, end: ei * step, reach: best };
}

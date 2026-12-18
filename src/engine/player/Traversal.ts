import * as THREE from "three";
import type { UnrealClipData } from "../character/assets";
import type { Character } from "../character/Character";
import type { Ledge } from "./Mantle";

/**
 * Traversal moves (mantle, vault, hurdle) played from Unreal's Game Animation Sample clips, the way
 * the sample plays them: the clip's own root motion moves the body, bent ("warped") so the clip's
 * contact points land on the real ledge. Each clip carries its warp windows (from its montage):
 * during a window the root is steered, a little each frame, so that at the window's end it's
 * where the target is (the ledge's near edge, its far edge, the floor beyond), not where the clip
 * was recorded to be.
 */

export interface TraversalClip {
  name: string;
  kind: "mantle" | "vault" | "hurdle";
  /** the height it was recorded for, m */
  height: number;
  /** what it starts from */
  from: "stand" | "walk" | "run";
  data: UnrealClipData;
}

/** The traversal clips that are loaded, read from their names (M_Neutral_Traversal_Mantle_1_0_run_F_Lfoot ...). */
export function traversalClips(c: Character, names: Iterable<string>): TraversalClip[] {
  const out: TraversalClip[] = [];
  for (const name of names) {
    const m = /^M_Neutral_Traversal_(Mantle|Vault|Hurdle)_(\d+)_(\d+)_(stand|walk|run)_F/i.exec(name);
    if (!m) continue;
    const data = c.clip(name)?.userData as UnrealClipData | undefined;
    if (!data?.root?.yaw?.length) continue;
    out.push({ name, kind: m[1]!.toLowerCase() as TraversalClip["kind"], height: Number(`${m[2]}.${m[3]}`), from: m[4]!.toLowerCase() as TraversalClip["from"], data });
  }
  return out;
}

/** The best clip for a ledge, coming at it at `speed` (m/s), or null if none suits. */
export function pickTraversal(clips: TraversalClip[], ledge: Ledge, speed: number, walk: number): TraversalClip | null {
  const kind = ledge.kind === "vault" ? ["vault", "hurdle"] : ["mantle"];
  const from = speed < 0.4 * walk ? "stand" : speed < 1.4 * walk ? "walk" : "run";
  let best: TraversalClip | null = null, score = Infinity;
  for (const c of clips) {
    if (!kind.includes(c.kind)) continue;
    // nearest in height (and not wildly off: a warp can stretch it so far), then in how you come at it
    const dh = Math.abs(c.height - ledge.rise);
    if (dh > 0.65) continue;
    const s = dh * 4 + (c.from === from ? 0 : c.from === "stand" || from === "stand" ? 1.5 : 0.6) + (c.kind === "hurdle" && from !== "run" ? 1 : 0);
    if (s < score) { score = s; best = c; }
  }
  return best;
}

interface Window { start: number; end: number; offset: THREE.Vector3 }

/** One traversal move under way: where the body is, each step, until it's done. */
export class TraversalMove {
  t = 0;
  readonly duration: number;
  private readonly start: THREE.Vector3;
  private readonly heading: number;
  private readonly windows: Window[] = [];
  private readonly fps: number;
  private readonly p: number[];
  private readonly yaw: number[];

  /**
   * `foot`: where the feet are now; `heading` the way the body faces (the clip's forward), and
   * `ledge` what it's going up or over.
   */
  constructor(readonly clip: TraversalClip, foot: THREE.Vector3, heading: number, ledge: Ledge, length: number) {
    this.start = foot.clone();
    this.heading = heading;
    this.fps = clip.data.fps || 30;
    this.p = clip.data.root.p;
    this.yaw = clip.data.root.yaw;
    this.duration = length;
    // the targets, in the move's own frame (forward +z from where the feet start, up +y)
    const fwd = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
    const local = (w: THREE.Vector3) => {
      const d = w.clone().sub(foot);
      return new THREE.Vector3(0, d.y, d.x * fwd.x + d.z * fwd.z);
    };
    const front = local(ledge.edge);
    const targets: Record<string, THREE.Vector3> = {
      FrontLedge: front,
      // a vault's far side: the top's far edge, and the floor where it lands
      BackLedge: ledge.kind === "vault" ? new THREE.Vector3(0, front.y, local(ledge.land).z - 0.45) : front,
      BackFloor: local(ledge.land),
    };
    // each target's window (a target with two windows: one, from the first start to the last end)
    const byTarget = new Map<string, { start: number; end: number }>();
    for (const w of clip.data.warps ?? []) {
      const had = byTarget.get(w.target);
      byTarget.set(w.target, had ? { start: Math.min(had.start, w.start), end: Math.max(had.end, w.end) } : { start: w.start, end: w.end });
    }
    const list = [...byTarget].filter(([k]) => targets[k]).sort((a, b) => a[1].end - b[1].end);
    // no warp windows: line the clip's top up with the ledge's over its first half
    if (!list.length) list.push(["FrontLedge", { start: 0, end: this.duration * 0.45 }]);
    const sum = new THREE.Vector3();
    for (const [k, w] of list) {
      const at = this.raw(w.end);
      // only the height and the distance forward are bent (never sideways)
      const offset = targets[k]!.clone().sub(at).sub(sum);
      offset.x = 0;
      this.windows.push({ start: w.start, end: Math.max(w.start + 1e-3, w.end), offset });
      sum.add(offset);
    }
  }

  /** the clip's own root, at time t (move frame) */
  private raw(t: number): THREE.Vector3 {
    const n = this.yaw.length;
    const f = THREE.MathUtils.clamp(t * this.fps, 0, n - 1);
    const i = Math.floor(f), j = Math.min(n - 1, i + 1), k = f - i;
    const p = this.p;
    return new THREE.Vector3(p[i * 3]! + (p[j * 3]! - p[i * 3]!) * k, p[i * 3 + 1]! + (p[j * 3 + 1]! - p[i * 3 + 1]!) * k, p[i * 3 + 2]! + (p[j * 3 + 2]! - p[i * 3 + 2]!) * k);
  }

  /** where the feet are at time t (world) */
  at(t: number, out: THREE.Vector3): THREE.Vector3 {
    const r = this.raw(t);
    for (const w of this.windows) {
      const u = THREE.MathUtils.clamp((t - w.start) / (w.end - w.start), 0, 1);
      r.addScaledVector(w.offset, u * u * (3 - 2 * u));
    }
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    return out.set(this.start.x + r.x * c + r.z * s, this.start.y + r.y, this.start.z - r.x * s + r.z * c);
  }

  /** move on by dt; true while it's still going */
  step(dt: number, out: THREE.Vector3): boolean {
    this.t = Math.min(this.duration, this.t + dt);
    this.at(this.t, out);
    return this.t < this.duration;
  }

  /** how fast the feet are going at the end (world, m/s), to carry on at */
  exitVelocity(out: THREE.Vector3): THREE.Vector3 {
    const a = this.at(this.duration - 0.1, new THREE.Vector3());
    const b = this.at(this.duration, new THREE.Vector3());
    return out.subVectors(b, a).multiplyScalar(10).setY(0);
  }
}

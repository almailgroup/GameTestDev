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
    // (the sample's Climb_Start_2_5 is a mantle up a 2.5 m wall: jump, catch the top, pull up onto it)
    const m = /^M_Neutral_Traversal_(Mantle|Vault|Hurdle|Climb_Start)_(\d+)_(\d+)_(stand|walk|run)_F/i.exec(name);
    if (!m) continue;
    const data = c.clip(name)?.userData as UnrealClipData | undefined;
    if (!data?.root?.yaw?.length) continue;
    out.push({ name, kind: (/climb/i.test(m[1]!) ? "mantle" : m[1]!.toLowerCase()) as TraversalClip["kind"], height: Number(`${m[2]}.${m[3]}`), from: m[4]!.toLowerCase() as TraversalClip["from"], data });
  }
  return out;
}

/**
 * Clips that, fitted to a wall and on our bodies, trail a toe through its top (by 16 cm at a run, 4 at
 * a walk): not chosen while another will do.
 */
const DRAGS = /_Hurdle_1_0_(run|walk)_F_Rfoot$/;

/**
 * The best clip for a ledge, coming at it at `speed` (m/s), or null if none suits. Of clips as good as
 * each other (the sample has each from either foot, and two ways over a hurdle): not the one he did
 * last time (`last`), and then the one that starts off the foot he's on (`foot`: 0 left, 1 right).
 */

export function pickTraversal(clips: TraversalClip[], ledge: Ledge, speed: number, walk: number, foot?: 0 | 1, last?: string): TraversalClip | null {
  // over something thin: a hurdle lands level, a vault (the sample's) drops down the far side
  const drop = ledge.edge.y - ledge.rise - ledge.land.y;
  const kind = ledge.kind === "vault" ? (drop > 0.4 ? ["vault", "hurdle"] : ["hurdle", "vault"]) : ["mantle"];
  const from = speed < 0.4 * walk ? "stand" : speed < 1.4 * walk ? "walk" : "run";
  let best: TraversalClip | null = null, score = Infinity;
  for (const c of clips) {
    if (!kind.includes(c.kind)) continue;
    // nearest in height (and not wildly off: a warp can stretch it so far), then in how you come at it
    const dh = Math.abs(c.height - ledge.rise);
    if (dh > 0.8) continue;
    const off = foot === undefined || !/_[LR]foot$/i.test(c.name) || /_Lfoot$/i.test(c.name) === (foot === 0) ? 0 : 0.02;
    const s = dh * 4 + (c.from === from ? 0 : c.from === "stand" || from === "stand" ? 1.5 : 0.6) + kind.indexOf(c.kind) * 2 + off + (c.name === last ? 0.03 : 0) + (DRAGS.test(c.name) ? 0.05 : 0);
    if (s < score) { score = s; best = c; }
  }
  return best;
}

/** a stretch of the move that ends at a target: the clip's root between `from` and `end`, scaled to reach `to` */
interface Segment { from: number; end: number; a: THREE.Vector3; to: THREE.Vector3; rawA: THREE.Vector3; scale: THREE.Vector3; add: THREE.Vector3 }

/** how long after a standing climb's body has stopped moving the controls are his again, s */
const STOOD = 0.3;

/** how far short of the edge a hanging body's root is as its hands catch it, m */
const HANG_BACK = 0.26;

/** a body lower than this (× how high the clip's goes) as its first warp ends is still on its way up to the top */
const LOW = 0.7;

/** One traversal move under way: where the body is, each step, until it's done. */
export class TraversalMove {
  t = 0;
  /** where in the clip the move starts (s): later than 0 when the wall is nearer than the clip's run-up */
  begin = 0;
  duration: number;
  private readonly start: THREE.Vector3;
  private readonly heading: number;
  private readonly segments: Segment[] = [];
  private readonly fps: number;
  private readonly p: number[];
  private readonly yaw: number[];
  /** the furthest forward the body may go, and the lowest (in the move's own frame): the room there is */
  private maxZ = Infinity;
  private minY = -Infinity;
  /** a climb that hangs by the hands before it's up */
  hangs = false;
  /** when in the clip the hands have the edge and the body hangs, and when it's up on the top, s */
  hangAt = 0;
  topAt = 0;
  /** up over it; stopped as it hangs; or from the top, back down to that */
  way: "up" | "hang" | "down" = "up";
  /** how high the top of what's climbed is (world) */
  readonly top: number;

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
    // a move from walking or running carries on running after it's over the top: hand back to the
    // controls a moment after the last warp (from standing, the clip stands you up: all of it)
    // (and never before a mantle's body is up on the top: a high climb's warp ends as it hangs)
    let lastWarp = Math.max(0, ...(clip.data.warps ?? []).map(w => w.end));
    if (lastWarp && clip.kind === "mantle") {
      const p = clip.data.root.p, f = clip.data.fps || 30;
      let top = 0, at = 0;
      for (let i = 0; i < p.length / 3; i++) if (p[i * 3 + 1]! > top + 1e-3) { top = p[i * 3 + 1]!; at = i / f; }
      lastWarp = Math.max(lastWarp, at);
    }
    this.duration = clip.from === "stand" || !lastWarp ? length : Math.min(length, lastWarp + 0.45);
    // From standing, the clip ends with a second and more of standing there, settling: his from the
    // moment he's up and where the clip leaves him (the stand he's handed to settles him as well).
    if (clip.from === "stand") {
      const n = this.p.length / 3 - 1;
      let last = 0;
      for (let i = 0; i <= n; i++) if (Math.hypot(this.p[i * 3]! - this.p[n * 3]!, this.p[i * 3 + 1]! - this.p[n * 3 + 1]!, this.p[i * 3 + 2]! - this.p[n * 3 + 2]!) > 0.02) last = i;
      this.duration = Math.min(length, last / this.fps + STOOD);
    }
    // the targets, in the move's own frame (forward +z from where the feet start, up +y)
    const fwd = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
    const local = (w: THREE.Vector3) => {
      const d = w.clone().sub(foot);
      return new THREE.Vector3(0, d.y, d.x * fwd.x + d.z * fwd.z);
    };
    const front = local(ledge.edge);
    this.top = ledge.edge.y;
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
    // Where the clip's body ends up on top (its own ledge height) and when it gets there. A mantle's
    // FrontLedge window can end below the top: a high climb's ends as the hands catch the edge, with
    // the pull-up still to come. That point goes where it would on this ledge (as high below the top,
    // in proportion), and the pull-up is fitted to finish on the top.
    let clipTop = 0, topTime = 0;
    for (let i = 0; i < this.p.length / 3; i++) if (this.p[i * 3 + 1]! > clipTop + 1e-3) { clipTop = this.p[i * 3 + 1]!; topTime = i / this.fps; }
    const mantle = clip.kind === "mantle" && clipTop > 0.3;
    this.topAt = topTime;
    const front0 = byTarget.get("FrontLedge");
    if (mantle && front0) {
      // Hanging by its hands (its feet off the ground when the window ends), the body is as far below
      // this top as the clip's is below its own: the hands are on the edge, and the knees come up onto
      // it when the body's high enough for them to. (In proportion, on a wall lower than the clip's
      // the hands were held in the air above the top and the legs went up through the wall.)
      // And as far out from the wall as the clip's is from its own: the clips' roots are a quarter of a
      // metre short of the edge when the hands catch it (the sample's "distance from ledge", which
      // didn't come with them). Put at the edge itself, the knees and feet were inside the wall.
      const hang = this.raw(front0.end).y, hung = hang > 0.2 && clipTop - hang > 1.1;
      this.hangs = hung;
      this.hangAt = front0.end;
      targets.FrontLedge = new THREE.Vector3(0, hung ? Math.max(0, hang - (clipTop - front.y)) : hang * (front.y / clipTop), front.z - (hung ? HANG_BACK : 0));
    }
    // Over something thin the same holds: a hurdle's FrontLedge window can end with the body still on its
    // way up (the sample's second hurdle at a run, not half way: put at the top by then, its hips went
    // up a metre in five frames and stopped dead, half a metre higher than the clip has them). It's as
    // far below the top then, in proportion, and as far short of the edge as the clip's is of where it
    // gets as high as the top.
    if (!mantle && ledge.kind === "vault" && front0 && clipTop > 0.3) {
      const at = this.raw(front0.end);
      if (at.y < LOW * clipTop) targets.FrontLedge = new THREE.Vector3(0, at.y * (front.y / clipTop), front.z - Math.max(0, this.raw(topTime).z - at.z));
    }
    // no warp windows: line the clip's top up with the ledge's over its first half
    if (!list.length) list.push(["FrontLedge", { start: 0, end: this.duration * 0.45 }]);
    // Closer to the wall than the clip's run-up: start the clip that much further in, so its run-up
    // is the distance that's really left (squeezing a long run-up into a short one would leave the
    // body standing at the wall with its legs still running into it).
    const first = list[0]!, firstEnd = Math.max(1e-3, first[1].end), want0 = targets[first[0]]!.z;
    const endZ = this.raw(firstEnd).z;
    let begin = 0;
    if (endZ - this.raw(0).z > want0 + 0.05) {
      const n = Math.floor(firstEnd * this.fps * 0.8);
      for (let i = 0; i <= n; i++) {
        const t = i / this.fps;
        if (endZ - this.raw(t).z <= want0) break;
        begin = t;
      }
    }
    this.begin = begin;
    this.t = begin;
    // Each stretch, from the last target (or the start) to the next, is the clip's own motion
    // stretched or squeezed to fit, and it keeps moving the way the clip does.
    let from = begin;
    let a = new THREE.Vector3();
    for (const [k, w] of list) {
      const end = Math.max(from + 1e-3, w.end);
      const rawA = this.raw(from), rawB = this.raw(end);
      const to = targets[k]!.clone();
      to.x = 0;
      const scale = new THREE.Vector3(1, 1, 1), add = new THREE.Vector3();
      for (const axis of ["y", "z"] as const) {
        const d = rawB[axis] - rawA[axis], want = to[axis] - a[axis];
        // a scale where the clip moves enough that way (and not absurdly), else an even shift
        if (Math.abs(d) > 0.08 && want / d > 0.25 && want / d < 4) scale[axis] = want / d;
        else { scale[axis] = 1; add[axis] = want - d; }
      }
      this.segments.push({ from, end, a: a.clone(), to, rawA, scale, add });
      a = to;
      from = end;
    }
    // Never further than there's room for: a running mantle's clip carries on a couple of metres past
    // the edge, which on a narrow top is off its far side (or into the wall behind it); and a vault
    // from standing has nothing to tell it where the ground is, so its root would fall on through it.
    if (ledge.room !== undefined) this.maxZ = Math.max(local(ledge.land).z, front.z + ledge.room - 0.05);
    this.minY = Math.min(local(ledge.land).y, 0);
    if (clip.kind !== "mantle") {
      const last = this.segments[this.segments.length - 1];
      if (last) {
        // over, and down to the ground: that's the end of it
        const rawEnd = this.raw(last.end);
        for (let t = last.end; t < this.duration; t += 1 / this.fps) {
          if (last.to.y + this.raw(t).y - rawEnd.y <= this.minY + 0.02) { this.duration = Math.min(this.duration, t + 0.2); break; }
        }
      }
    }
    if (mantle && topTime > from + 0.05) {
      const rawA = this.raw(from), rawB = this.raw(topTime);
      const to = new THREE.Vector3(0, front.y, a.z + rawB.z - rawA.z);
      const d = rawB.y - rawA.y, want = to.y - a.y;
      const ok = Math.abs(d) > 0.08 && want / d > 0.25 && want / d < 4;
      this.segments.push({ from, end: topTime, a: a.clone(), to, rawA, scale: new THREE.Vector3(1, ok ? want / d : 1, 1), add: new THREE.Vector3(0, ok ? 0 : want - d, 0) });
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
    const raw = this.raw(t);
    const seg = this.segments.find(s => t <= s.end);
    let r: THREE.Vector3;
    if (seg) {
      const u = THREE.MathUtils.clamp((t - seg.from) / (seg.end - seg.from), 0, 1);
      const e = u * u * (3 - 2 * u);
      r = new THREE.Vector3(
        0,
        seg.a.y + (raw.y - seg.rawA.y) * seg.scale.y + seg.add.y * e,
        seg.a.z + (raw.z - seg.rawA.z) * seg.scale.z + seg.add.z * e,
      );
    } else {
      // past the last target: the clip as it goes, from there
      const last = this.segments[this.segments.length - 1]!;
      const rawEnd = this.raw(last.end);
      r = new THREE.Vector3(0, last.to.y + raw.y - rawEnd.y, last.to.z + raw.z - rawEnd.z);
    }
    r.y = Math.max(r.y, this.minY);
    r.z = Math.min(r.z, this.maxZ);
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    return out.set(this.start.x + r.x * c + r.z * s, this.start.y + r.y, this.start.z - r.x * s + r.z * c);
  }

  /** start it this far in (the body's been brought to where it is by then some other way) */
  from(t: number): void { this.begin = this.t = Math.min(t, this.duration - 0.1); }

  /** how much of the last step's time was left over when the move ended (s): the body goes on through it at the speed it left with */
  spare = 0;

  /** where he really was as it set off from the top, from where the clip has him: gone over the first of the way down */
  private readonly lead = new THREE.Vector3();
  /** From the top, where he's stood (`at`), back down to hang. */
  down(at: THREE.Vector3): void { this.way = "down"; this.t = this.topAt; this.lead.copy(at).sub(this.at(this.t, new THREE.Vector3())); }

  /** hanging there, by the hands */
  get hanging(): boolean { return this.way !== "up" && this.t === this.hangAt; }
  /** along the edge, sideways: all of the move goes with it */
  slide(x: number, z: number): void { this.start.x += x; this.start.z += z; }

  /** move on by dt; true while it's still going */
  step(dt: number, out: THREE.Vector3): boolean {
    if (this.way !== "up") {
      this.t = this.t > this.hangAt ? Math.max(this.hangAt, this.t - dt) : Math.min(this.hangAt, this.t + dt);
      this.at(this.t, out);
      const u = THREE.MathUtils.clamp((this.topAt - this.t) / 0.55, 0, 1);
      if (this.way === "down" && u < 1) out.addScaledVector(this.lead, 1 - u * u * (3 - 2 * u));
      return true;
    }
    this.spare = Math.max(0, this.t + dt - this.duration);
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

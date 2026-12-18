import * as THREE from "three";
import type { Character } from "../character/Character";
import { solveTwoBone } from "../animation/FootIK";
import { ClipLayer, ClipPose, analyseStrike, type StrikeInfo } from "../animation/ClipLayer";

/**
 * Punches, thrown in a combo: quick clicks go jab, cross, hook, then start again; after a pause it's
 * the jab again.
 *
 * With the Mixamo fight clips loaded (Punching_2, Cross_Punch, Hook_Punch), each punch is its clip,
 * played over whatever the body is doing: the upper body always, the hips and legs only as much as
 * the body is standing still (so you can still shuffle). The clip's slow lead-in is cut and its
 * wind-up sped up (a game punch can't take 0.8 s to land), and just around the moment the fist is
 * furthest out, the arm is bent so the fist meets the target (a face or a chest) rather than where
 * the clip happened to put it. Between punches the hands stay up in the clip's stance for a moment.
 *
 * Without the clips, the punch is made from the arm's bones: the shoulders turn into it, the arm
 * drives the fist out to the target and back to a guard in front of the chin (jab and cross only).
 *
 * `update` returns true at the moment the fist is furthest out: that's when it checks for a hit.
 */

export type Side = "l" | "r";

export interface PunchSettings {
  /** how hard a punch lands, as a share of the default (1) */
  strength: number;
}

export const PUNCH: PunchSettings = { strength: 1 };

interface Timing {
  /** seconds: pull back, drive out, hold at full stretch, back to guard */
  windup: number;
  strike: number;
  hold: number;
  back: number;
  /** how far the shoulders turn into it, radians */
  twist: number;
  /** impulse at full strength, N·s (a punch's moving mass × the fist's speed) */
  impulse: number;
}

const JAB: Timing = { windup: 0.05, strike: 0.08, hold: 0.05, back: 0.18, twist: 0.2, impulse: 35 };
const CROSS: Timing = { windup: 0.09, strike: 0.1, hold: 0.06, back: 0.24, twist: 0.45, impulse: 60 };

/** The combo, from clips: each punch's clip and how hard it lands at full strength (N·s). */
export const MOVES = [
  { name: "Jab", clip: "Punching_2", impulse: 35 },
  { name: "Cross", clip: "Cross_Punch", impulse: 60 },
  { name: "Hook", clip: "Hook_Punch", impulse: 55 },
] as const;

interface ClipMove {
  name: string;
  pose: ClipPose;
  info: StrikeInfo;
  impulse: number;
  /** how much faster than the clip the wind-up plays, and the way back */
  rateIn: number;
  rateOut: number;
}

/** after the fist is out, another click can start the next punch this soon (s of the clip) */
const CHAIN = 0.1;

const smooth = (t: number) => t * t * (3 - 2 * t);
const UP = new THREE.Vector3(0, 1, 0);
const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion();

export class Punch {
  /** which hand is punching now (or punched last) */
  side: Side = "r";
  /** seconds into the current punch, or -1 between punches */
  t = -1;
  /** how far out the fist is: 0 at the guard, 1 at full stretch (negative while pulling back) */
  ext = 0;
  /** how much the arms are up in the guard, 0 … 1 */
  guard = 0;
  /** the last moment the hit was checked (once per punch) */
  private checked = false;
  /** time since the last punch ended, for the one-two */
  private since = 9;
  /** another click came in during this punch: throw the next one straight after */
  private queued = false;
  /** counts the punches started (a change means the arms are about to move off somewhere new) */
  starts = 0;
  private readonly saved = new Map<THREE.Object3D, THREE.Quaternion>();
  /** the clip moves (null: made from the bones) */
  private moves: ClipMove[] | null = null;
  /** which one is going (or went last), and the clip time in it */
  private move = -1;
  private ct = 0;
  /** how much of the clip is showing (it fades in and out) */
  private weight = 0;
  /** the punch before this one, fading out (so one flows into the next) */
  private prev: { move: ClipMove; ct: number; weight: number } | null = null;
  private readonly layer = new ClipLayer();
  /** where the fist was last frame, and how it was moving (for which way a hit pushes) */
  private readonly lastFist = new THREE.Vector3();
  private readonly fistVel = new THREE.Vector3();
  private hasFist = false;

  get busy(): boolean {
    return this.t >= 0;
  }

  get timing(): Timing {
    return this.side === "l" ? JAB : CROSS;
  }

  /** the punch going now (or last): "Jab", "Cross" or "Hook" */
  get name(): string {
    if (this.moves && this.move >= 0) return this.moves[this.move]!.name;
    return this.side === "l" ? "Jab" : "Cross";
  }

  /**
   * Use the fight clips on this character (if it has them), or the punches made from the bones
   * (`on` false). Reads each clip's timing on the character's skeleton.
   */
  useClips(c: Character, on: boolean): void {
    this.undo();
    this.moves = null;
    this.move = -1;
    this.prev = null;
    if (!on) return;
    const moves: ClipMove[] = [];
    for (const m of MOVES) {
      const clip = c.clip(m.clip);
      if (!clip) return;
      const pose = new ClipPose(clip);
      const info = analyseStrike(pose, c.boneMap);
      // the wind-up takes half the clip's time, between about 0.16 and 0.42 s
      const lead = info.contact - info.start;
      const rateIn = Math.max(1, lead / THREE.MathUtils.clamp(lead * 0.5, 0.16, 0.42));
      moves.push({ name: m.name, pose, info, impulse: m.impulse, rateIn, rateOut: 1.4 });
    }
    this.moves = moves;
  }

  /** what each clip punch does (for the readout and tests) */
  get clipMoves(): readonly { name: string; info: StrikeInfo; rateIn: number }[] {
    return this.moves ?? [];
  }

  /** Throw a punch (or queue the next while one is still going). */
  start(): void {
    if (this.moves) {
      const cur = this.moves[this.move];
      // past the fist's furthest point, a click goes straight into the next punch
      if (this.busy && cur && this.ct < cur.info.contact + CHAIN) { this.queued = true; return; }
      const next = this.busy || this.since < 0.6 ? (this.move + 1) % this.moves.length : 0;
      if (this.busy && cur) this.prev = { move: cur, ct: this.ct, weight: this.weight };
      this.move = next;
      const m = this.moves[next]!;
      this.side = m.info.hand;
      this.ct = m.info.start;
      this.t = 0;
      this.checked = false;
      this.queued = false;
      if (!this.prev) this.weight = 0;
      this.starts++;
      return;
    }
    if (this.busy) { this.queued = true; return; }
    // a quick follow-up switches hands; after a pause it starts again with the jab
    this.side = this.since < 0.6 ? (this.side === "l" ? "r" : "l") : "l";
    this.t = 0;
    this.checked = false;
  }

  /** Stop punching at once (hit, knocked over). */
  cancel(): void {
    this.t = -1;
    this.queued = false;
    this.prev = null;
    this.weight = 0;
    this.ext = 0;
  }

  /**
   * Move on by `dt`. Returns true at the moment the fist reaches full stretch (check for a hit then).
   */
  update(dt: number): boolean {
    if (this.moves) return this.updateClip(dt);
    const g = this.busy || this.since < 0.5 ? 1 : 0;
    this.guard += (g - this.guard) * (1 - Math.exp(-dt / 0.07));
    if (!this.busy) { this.since += dt; this.ext = 0; return false; }
    this.t += dt;
    const k = this.timing;
    const t = this.t;
    if (t < k.windup) this.ext = -0.15 * smooth(t / k.windup);
    else if (t < k.windup + k.strike) {
      // out fast: most of the speed early, like a real punch
      const u = (t - k.windup) / k.strike;
      this.ext = -0.15 + 1.15 * (1 - (1 - u) ** 3);
    } else if (t < k.windup + k.strike + k.hold) this.ext = 1;
    else if (t < k.windup + k.strike + k.hold + k.back) this.ext = 1 - smooth((t - k.windup - k.strike - k.hold) / k.back);
    else {
      this.t = -1;
      this.ext = 0;
      this.since = 0;
      if (this.queued) { this.queued = false; this.start(); }
      return false;
    }
    if (!this.checked && this.ext >= 0.9) { this.checked = true; return true; }
    return false;
  }

  private updateClip(dt: number): boolean {
    const g = this.busy || this.since < 0.5 ? 1 : 0;
    this.guard += (g - this.guard) * (1 - Math.exp(-dt / 0.1));
    if (this.prev) {
      this.prev.weight -= dt / 0.12;
      this.prev.ct += dt * this.prev.move.rateOut;
      if (this.prev.weight <= 0) this.prev = null;
    }
    if (!this.busy) { this.since += dt; this.ext = 0; this.weight = Math.max(0, this.weight - dt / 0.2); return false; }
    const m = this.moves![this.move]!, k = m.info;
    this.t += dt;
    this.weight = Math.min(1, this.weight + dt / 0.08);
    const before = this.ct;
    this.ct += dt * (this.ct < k.contact ? m.rateIn : m.rateOut);
    this.ext = this.ct < k.contact
      ? THREE.MathUtils.clamp((this.ct - k.start) / Math.max(1e-3, k.contact - k.start), 0, 1)
      : THREE.MathUtils.clamp(1 - (this.ct - k.contact) / Math.max(1e-3, k.end - k.contact), 0, 1);
    // a click queued during this punch: the next one starts once the fist has gone out
    if (this.queued && this.ct >= k.contact + CHAIN) { this.queued = false; const hit = !this.checked && before < k.contact; this.start(); return hit; }
    if (this.ct >= k.end) {
      this.t = -1;
      this.ext = 0;
      this.since = 0;
      return !this.checked && before < k.contact;
    }
    if (!this.checked && this.ct >= k.contact) { this.checked = true; return true; }
    return false;
  }

  /** Put the arms back as the animation posed them (call before the animation updates). */
  undo(): void {
    for (const [bone, sq] of this.saved) bone.quaternion.copy(sq);
    this.saved.clear();
    this.layer.undo();
  }

  /**
   * Pose the arms and shoulders for this moment, after the animation (and the feet). `aim` is where
   * the punch should land (a face or a chest), or null to punch straight ahead at shoulder height.
   */
  apply(c: Character, aim: THREE.Vector3 | null, still = 1): void {
    if (this.moves) { this.applyClip(c, aim, still); return; }
    if (this.guard < 0.001 && !this.busy) return;
    const bone = (n: string) => c.bone(n);
    const spine = bone("spine_03"), spine2 = bone("spine_02");
    if (!spine || !spine2) return;
    const save = (b: THREE.Object3D) => { if (!this.saved.has(b)) this.saved.set(b, b.quaternion.clone()); };
    c.root.updateMatrixWorld(true);
    const heading = c.root.getWorldQuaternion(q2);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(heading);
    const left = new THREE.Vector3(1, 0, 0).applyQuaternion(heading);
    const k = this.timing;
    const ext = Math.max(0, this.ext);
    const s = c.scale;

    // the shoulders turn into the punch (the right hand's punch turns them to the left) and lean a little
    const turn = (this.side === "r" ? 1 : -1) * k.twist * (this.busy ? Math.max(this.ext, -0.4) : 0);
    for (const [b, share] of [[spine2, 0.4], [spine, 0.6]] as const) {
      save(b);
      rotateWorld(b, q.setFromAxisAngle(UP, turn * share));
      rotateWorld(b, q.setFromAxisAngle(left, 0.1 * ext * share));
    }

    for (const side of ["l", "r"] as Side[]) {
      const upper = bone(`upperarm_${side}`), lower = bone(`lowerarm_${side}`), hand = bone(`hand_${side}`);
      if (!upper || !lower || !hand) continue;
      upper.getWorldPosition(v);
      const armLen = upper.getWorldPosition(w).distanceTo(lower.getWorldPosition(new THREE.Vector3())) + lower.getWorldPosition(new THREE.Vector3()).distanceTo(hand.getWorldPosition(new THREE.Vector3()));
      const out = side === "l" ? 1 : -1; // towards this side
      // the guard: fist in front of the chin, a little in from the shoulder
      const guard = v.clone().addScaledVector(fwd, 0.24 * s).addScaledVector(UP, 0.02 * s).addScaledVector(left, -out * 0.11 * s);
      let target = guard;
      let weight = this.guard;
      if (this.busy && side === this.side) {
        // the punch: from the guard out to the target (or straight ahead), at most the arm's reach
        let strike: THREE.Vector3;
        if (aim) {
          strike = aim.clone();
          const d = strike.clone().sub(v);
          if (d.length() > armLen * 0.98) strike = v.clone().addScaledVector(d.normalize(), armLen * 0.98);
        } else strike = v.clone().addScaledVector(fwd, armLen * 0.97).addScaledVector(left, -out * 0.08 * s);
        target = guard.clone().lerp(strike, this.ext < 0 ? 0 : this.ext);
        if (this.ext < 0) target.addScaledVector(fwd, this.ext * 0.4 * s); // pulled back to load it
        weight = 1;
      }
      if (weight < 0.001) continue;
      for (const b of [upper, lower, hand]) save(b);
      // blend between where the animation has the hand and the target
      const from = hand.getWorldPosition(new THREE.Vector3());
      const to = from.clone().lerp(target, weight);
      // the elbow bends the animation's way (or, from a straight arm, down and back); the hand
      // stays in line with the forearm, so the fist leads with the knuckles
      solveTwoBone({ thigh: upper, calf: lower, foot: hand }, to, left.clone().multiplyScalar(-out));
    }
  }

  /**
   * The clip punch: the clip over the body (the legs as much as it's `still`, 0 … 1), and near the
   * fist's furthest point the arm bent so the fist meets `aim`.
   */
  private applyClip(c: Character, aim: THREE.Vector3 | null, still: number): void {
    const bones = c.boneMap;
    const moves = this.moves!;
    const lower = THREE.MathUtils.clamp(still, 0, 1);
    // between punches, the hands stay up for a moment (the jab's stance)
    if (!this.busy && this.weight <= 1e-3 && this.guard > 1e-3) {
      const m = moves[0]!;
      this.layer.apply(bones, m.pose, m.info.start, this.guard * 0.8, 0);
    }
    if (this.prev) this.layer.apply(bones, this.prev.move.pose, Math.min(this.prev.ct, this.prev.move.info.end), this.prev.weight, this.prev.weight * lower);
    const m = moves[this.move];
    if (m && this.weight > 1e-3) {
      // fading out: towards the stance, then the guard takes over
      const w = this.busy ? this.weight : this.weight * this.guard;
      this.layer.apply(bones, m.pose, Math.min(this.busy ? this.ct : m.info.end, m.info.end), w, w * lower);
    }
    c.root.updateMatrixWorld(true);
    // around the moment the fist is furthest out, steer it onto the target
    if (m && this.busy && aim) {
      const k = m.info;
      // (wide enough that the arm is eased onto the target, not yanked)
      const width = 0.2 * Math.max(1, m.rateIn * 0.6);
      const bell = Math.exp(-(((this.ct - k.contact) / width) ** 2)) * this.weight;
      const upper = c.bone(`upperarm_${this.side}`), lowerArm = c.bone(`lowerarm_${this.side}`), hand = c.bone(`hand_${this.side}`);
      if (upper && lowerArm && hand && bell > 0.01) {
        const shoulder = upper.getWorldPosition(new THREE.Vector3());
        const len = shoulder.distanceTo(lowerArm.getWorldPosition(v)) + v.distanceTo(hand.getWorldPosition(w));
        const goal = aim.clone();
        const d = goal.clone().sub(shoulder);
        if (d.length() > len * 0.98) goal.copy(shoulder).addScaledVector(d.normalize(), len * 0.98);
        const from = hand.getWorldPosition(new THREE.Vector3());
        for (const b of [upper, lowerArm, hand]) this.layer.keep(b);
        const left = new THREE.Vector3(1, 0, 0).applyQuaternion(c.root.getWorldQuaternion(q2));
        solveTwoBone({ thigh: upper, calf: lowerArm, foot: hand }, from.lerp(goal, bell), left.multiplyScalar(this.side === "l" ? -1 : 1));
      }
    }
    // how the fist is moving (which way a hit pushes)
    const fist = this.fist(c, v);
    if (this.hasFist) this.fistVel.subVectors(fist, this.lastFist);
    this.lastFist.copy(fist);
    this.hasFist = true;
  }

  /** Which way the fist is travelling (a unit vector; for a hook, across), or `fallback`. */
  heading(out: THREE.Vector3, fallback: THREE.Vector3): THREE.Vector3 {
    if (this.fistVel.lengthSq() < 1e-8) return out.copy(fallback);
    out.copy(this.fistVel).normalize();
    // a punch mostly drives forward, whatever the hand's last few centimetres did
    return out.lerp(fallback, 0.5).normalize();
  }

  /** the punching arm's shoulder and how far the arm reaches (as the animation has it now) */
  reach(c: Character): { shoulder: THREE.Vector3; length: number } {
    const upper = c.bone(`upperarm_${this.side}`), lower = c.bone(`lowerarm_${this.side}`), hand = c.bone(`hand_${this.side}`);
    if (!upper || !lower || !hand) return { shoulder: c.root.position.clone(), length: 0.6 };
    const a = upper.getWorldPosition(new THREE.Vector3()), b = lower.getWorldPosition(new THREE.Vector3()), h = hand.getWorldPosition(new THREE.Vector3());
    return { shoulder: a, length: (a.distanceTo(b) + b.distanceTo(h)) * 0.98 };
  }

  /** where the punching fist is now (after `apply`) */
  fist(c: Character, out: THREE.Vector3): THREE.Vector3 {
    const hand = c.bone(`hand_${this.side}`);
    return hand ? hand.getWorldPosition(out) : out.copy(c.root.position);
  }

  /** the impulse this punch lands with, N·s */
  impulse(s: PunchSettings = PUNCH): number {
    const m = this.moves?.[this.move];
    return (m ? m.impulse : this.timing.impulse) * s.strength;
  }
}

/** turn a bone by a rotation given in the world */
function rotateWorld(b: THREE.Object3D, r: THREE.Quaternion): void {
  const parent = b.parent;
  if (!parent) return;
  parent.updateWorldMatrix(true, false);
  const pq = parent.getWorldQuaternion(new THREE.Quaternion());
  const wq = pq.clone().multiply(b.quaternion);
  b.quaternion.copy(pq.invert().multiply(r.clone().multiply(wq)));
  b.updateMatrixWorld(true);
}

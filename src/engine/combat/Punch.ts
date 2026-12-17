import * as THREE from "three";
import type { Character } from "../character/Character";
import { solveTwoBone } from "../animation/FootIK";

/**
 * A punch, made from the arm's bones rather than a clip: the shoulders turn into it, the arm drives
 * the fist out to the target and back to a guard in front of the chin. Clicks alternate a quick jab
 * (left hand) and a heavier cross (right hand), like a boxer's one-two. The other hand comes up to
 * guard the face while punching.
 *
 * `hitAt` is the moment the fist reaches full stretch: that's when it checks for something to hit.
 * A Mixamo punch clip can take over the arm later; the hit timing and the physics stay the same.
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
  private readonly saved = new Map<THREE.Object3D, THREE.Quaternion>();

  get busy(): boolean {
    return this.t >= 0;
  }

  get timing(): Timing {
    return this.side === "l" ? JAB : CROSS;
  }

  /** Throw a punch (or queue the next while one is still going). */
  start(): void {
    if (this.busy) { this.queued = true; return; }
    // a quick follow-up switches hands; after a pause it starts again with the jab
    this.side = this.since < 0.6 ? (this.side === "l" ? "r" : "l") : "l";
    this.t = 0;
    this.checked = false;
  }

  /**
   * Move on by `dt`. Returns true at the moment the fist reaches full stretch (check for a hit then).
   */
  update(dt: number): boolean {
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

  /** Put the arms back as the animation posed them (call before the animation updates). */
  undo(): void {
    for (const [bone, sq] of this.saved) bone.quaternion.copy(sq);
    this.saved.clear();
  }

  /**
   * Pose the arms and shoulders for this moment, after the animation (and the feet). `aim` is where
   * the punch should land (a face or a chest), or null to punch straight ahead at shoulder height.
   */
  apply(c: Character, aim: THREE.Vector3 | null): void {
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
    return this.timing.impulse * s.strength;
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

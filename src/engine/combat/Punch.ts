import * as THREE from "three";
import type { Character } from "../character/Character";
import { solveTwoBone } from "../animation/FootIK";
import { curlFingers } from "../animation/Seated";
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
 * Without the clips (the game ships none: the Unreal sample has no punches), the punch is made from
 * the bones, as a boxer throws one. The stance first: the fists come up to the chin with the elbows
 * down by the ribs, the knees give, the lead shoulder turns a little forward. Then the punch from the
 * ground up: the hips and shoulders turn into it and the weight goes forward over the front foot
 * (the feet stay where they are: the foot placing bends the legs to suit), the fist goes out in a
 * line (a jab, a cross) or round in an arc with the elbow up (a hook), and the other hand stays at
 * the chin. Three clicks go jab, cross, hook.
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
  /** how far the shoulders turn into it, radians (the hips a third of it) */
  twist: number;
  /** how far the hips go forward with it, and down, m (a 1.75 m body) */
  shift: number;
  dip: number;
  /** impulse at full strength, N·s (a punch's moving mass × the fist's speed) */
  impulse: number;
}

/** the longest a punch waits for the step in, s */
const WAIT = 0.45;
const JAB: Timing = { windup: 0.05, strike: 0.08, hold: 0.05, back: 0.18, twist: 0.22, shift: 0.045, dip: 0.01, impulse: 35 };
const CROSS: Timing = { windup: 0.09, strike: 0.1, hold: 0.06, back: 0.24, twist: 0.62, shift: 0.085, dip: 0.03, impulse: 60 };
const HOOK: Timing = { windup: 0.1, strike: 0.11, hold: 0.05, back: 0.26, twist: 0.78, shift: 0.03, dip: 0.035, impulse: 55 };
type Kind = "Jab" | "Cross" | "Hook";
const THROWS: Record<Kind, Timing> = { Jab: JAB, Cross: CROSS, Hook: HOOK };

/** the stance: how far the hips drop (m), the chest leans and the lead shoulder turns forward (radians) */
const STANCE = { drop: 0.035, lean: 0.1, blade: 0.2, chin: 0.07 };
/** how long the hands stay up after a punch, s */
const HANDS_UP = 0.9;
/** the bones the stance and the punch move: put back as the animation had them before its next update */
/** how far to either side of straight ahead a knee may point, bent to keep its foot where it stands (radians) */
const KNEE = 0.6;
const SIDES: readonly Side[] = ["l", "r"];
const RIG = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "Head"];
const ARM = ["upperarm", "lowerarm", "hand", "thumb_01", "thumb_02", "thumb_03", "index_01", "index_02", "index_03", "middle_01", "middle_02", "middle_03", "ring_01", "ring_02", "ring_03", "pinky_01", "pinky_02", "pinky_03"];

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
const v = new THREE.Vector3(), w = new THREE.Vector3(), q2 = new THREE.Quaternion();
const FWD = new THREE.Vector3(), LEFT = new THREE.Vector3(), AT = new THREE.Vector3(), SH = new THREE.Vector3(), EL = new THREE.Vector3(), HA = new THREE.Vector3();
const GUARD = new THREE.Vector3(), GOAL = new THREE.Vector3(), POLE = new THREE.Vector3(), U = new THREE.Vector3(), D1 = new THREE.Vector3(), D2 = new THREE.Vector3(), MID = new THREE.Vector3();
const PQ = new THREE.Quaternion(), WQ = new THREE.Quaternion(), R = new THREE.Quaternion();

export class Punch {
  /** which hand is punching now (or punched last) */
  side: Side = "r";
  /** seconds into the current punch, or -1 between punches */
  t = -1;
  /** how far out the fist is: 0 at the guard, 1 at full stretch (negative while pulling back) */
  ext = 0;
  /** how much the arms are up in the guard, 0 … 1 */
  guard = 0;
  /** squared up to somebody: the hands stay up between punches */
  ready = false;
  /** seen from their own eyes: the guard lower, wider and further out, so the fists don't fill the picture */
  eyes = false;
  /** how much of that there is now, 0 … 1 */
  private near = 0;
  /** which punch is going (or went last), made from the bones */
  private kind: Kind = "Jab";
  /** this punch's own height and line, a little off the last one's (m) */
  private readonly off = new THREE.Vector2();
  /** the bones moved, as the animation had them (for the body it was made for) */
  private rig: { bone: THREE.Object3D; q: THREE.Quaternion }[] = [];
  private rigFor: THREE.Object3D | undefined;
  private hips: THREE.Object3D | undefined;
  private readonly hipsAt = new THREE.Vector3();
  private posed = false;
  private readonly legs: { thigh: THREE.Object3D; calf: THREE.Object3D; foot: THREE.Object3D; at: THREE.Vector3; way: THREE.Quaternion }[] = [];
  /** the hands' way up into the guard, 0 … 1 (`guard` is this, eased at both ends) */
  private up = 0;
  /** and how far up they were as this punch began */
  private raised = 1;
  private who: Character | null = null;
  private readonly boneOf = (n: string) => this.who?.bone(n);
  /** still stepping up to them: the fist waits, cocked, rather than landing short of them */
  short = false;
  /** how long it's waited, s */
  private waited = 0;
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
    return THROWS[this.kind];
  }

  /** the punch going now (or last): "Jab", "Cross" or "Hook" */
  get name(): string {
    if (this.moves && this.move >= 0) return this.moves[this.move]!.name;
    return this.kind;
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
  start(heavy = false): void {
    this.nextHeavy ||= heavy;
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
      this.waited = 0;
      this.t = 0;
      this.checked = false;
      this.queued = false;
      if (!this.prev) this.weight = 0;
      this.starts++;
      return;
    }
    if (this.busy) { this.queued = true; return; }
    this.raised = this.up;
    // a quick follow-up switches hands (jab, cross, then a hook with the lead hand); after a pause it starts again with the jab
    const on = this.since < 0.6;
    this.kind = this.nextHeavy ? "Cross" : !on ? "Jab" : this.kind === "Jab" ? "Cross" : this.kind === "Cross" ? "Hook" : "Cross";
    this.side = this.kind === "Cross" ? "r" : "l";
    // (no two land on quite the same spot)
    this.off.set((Math.random() - 0.5) * 0.05, (Math.random() - 0.5) * 0.06);
    this.power = this.nextHeavy ? 1.75 : 1;
    this.nextHeavy = false;
    this.t = 0;
    this.checked = false;
    this.waited = 0;
  }
  /** how much harder than most this one lands, and whether the next is to */
  private power = 1;
  private nextHeavy = false;

  /** Stop punching at once (hit, knocked over). */
  cancel(): void {
    this.t = -1;
    this.queued = this.nextHeavy = false;
    this.prev = null;
    this.weight = 0;
    this.ext = 0;
  }

  /**
   * Move on by `dt`. Returns true at the moment the fist reaches full stretch (check for a hit then).
   */
  update(dt: number): boolean {
    if (this.moves) return this.updateClip(dt);
    // the hands come up with the punch, from wherever they were: there by the time it lands, and no
    // jolt at the start; and down again at leisure when it's over
    const g = this.busy || this.ready || this.since < HANDS_UP ? 1 : 0;
    this.up = Math.min(1, Math.max(0, this.up + (g ? dt / 0.1 : -dt / 0.5)));
    this.guard = smooth(this.up);
    this.near = this.guard < 0.001 ? (this.eyes ? 1 : 0) : Math.min(1, Math.max(0, this.near + (this.eyes ? dt : -dt) / 0.25));
    if (!this.busy) { this.since += dt; this.ext = 0; return false; }
    const k = this.timing;
    // (drawn back, and there till he's near enough)
    if (this.short && this.waited < WAIT && this.t <= k.windup && this.t + dt > k.windup) { this.waited += dt; this.t = k.windup; }
    else this.t += dt;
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
    const cocked = k.start + (k.contact - k.start) * 0.55;
    let step = dt * (this.ct < k.contact ? m.rateIn : m.rateOut);
    if (this.short && this.waited < WAIT && this.ct < k.contact && this.ct + step > cocked) { step = Math.max(0, cocked - this.ct); this.waited += dt; }
    this.ct += step;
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
    if (this.posed) {
      for (const r of this.rig) r.bone.quaternion.copy(r.q);
      this.hips?.position.copy(this.hipsAt);
      this.posed = false;
    }
    this.layer.undo();
  }

  /**
   * Pose the arms and shoulders for this moment, after the animation (and the feet). `aim` is where
   * the punch should land (a face or a chest), or null to punch straight ahead at shoulder height.
   */
  apply(c: Character, aim: THREE.Vector3 | null, still = 1): void {
    if (this.moves) { this.applyClip(c, aim, still); return; }
    if (this.guard < 0.001 && !this.busy) return;
    const hips = c.bone("pelvis"), chest = c.bone("spine_03"), neck = c.bone("neck_01");
    if (!hips || !chest || !neck || !hips.parent) return;
    // the bones as the animation has them, to put back (and to blend from)
    if (this.rigFor !== hips) {
      this.rigFor = hips;
      this.hips = hips;
      this.rig = [];
      for (const n of RIG) { const b = c.bone(n); if (b) this.rig.push({ bone: b, q: new THREE.Quaternion() }); }
      for (const side of SIDES) for (const n of ARM) { const b = c.bone(`${n}_${side}`); if (b) this.rig.push({ bone: b, q: new THREE.Quaternion() }); }
      this.legs.length = 0;
      for (const side of SIDES) {
        const thigh = c.bone(`thigh_${side}`), calf = c.bone(`calf_${side}`), foot = c.bone(`foot_${side}`);
        if (!thigh || !calf || !foot) continue;
        for (const b of [thigh, calf, foot]) this.rig.push({ bone: b, q: new THREE.Quaternion() });
        this.legs.push({ thigh, calf, foot, at: new THREE.Vector3(), way: new THREE.Quaternion() });
      }
    }
    for (const r of this.rig) r.q.copy(r.bone.quaternion);
    this.hipsAt.copy(hips.position);
    this.posed = true;
    c.root.updateMatrixWorld(true);
    c.root.getWorldQuaternion(q2);
    FWD.set(0, 0, 1).applyQuaternion(q2);
    LEFT.set(1, 0, 0).applyQuaternion(q2);
    const k = this.timing, s = c.scale, g = this.guard;
    const busy = this.busy, out = busy ? Math.max(0, this.ext) : 0, pull = busy ? Math.max(0, -this.ext) / 0.15 : 0;
    const hook = this.kind === "Hook";
    // where the feet stand: they stay there, the legs bending under hips that move
    for (const l of this.legs) { l.foot.getWorldPosition(l.at); l.foot.getWorldQuaternion(l.way); }
    // a right-hand punch turns the body to the left (+), a left to the right
    const way = this.side === "r" ? 1 : -1;

    // the body: down into the stance and forward into the punch, the hips and shoulders turning with it
    // (the feet stay put: the foot placing bends the legs under hips that have moved)
    // the body's part in it is under way before the fist goes (the hips lead) and all there as it lands;
    // before that, a little the other way, loading it. By the clock, not by the fist: the fist leaves
    // faster than a body can turn
    const t = this.t, lead = k.windup * 0.4, land = k.windup + k.strike;
    const drive = !busy ? 0 : t < lead ? 0 : t < land ? smooth((t - lead) / (land - lead)) : t < land + k.hold ? 1 : out;
    const load = busy && t < k.windup ? Math.sin((Math.PI * t) / k.windup) : 0;
    const turn = (-STANCE.blade * g + way * k.twist * (drive - 0.25 * load)) * (0.5 + 0.5 * still);
    hips.getWorldPosition(AT);
    AT.addScaledVector(FWD, (k.shift * drive - 0.02 * load) * s * still * g).addScaledVector(UP, -(STANCE.drop + k.dip * drive) * s * still * g);
    hips.position.copy(hips.parent.worldToLocal(AT));
    turnWorld(hips, UP, turn * 0.3 * still);
    const waist = c.bone("spine_01"), mid = c.bone("spine_02");
    if (waist) turnWorld(waist, LEFT, (STANCE.lean * g + 0.06 * drive) * 0.5);
    if (mid) { turnWorld(mid, UP, turn * (0.3 + 0.3 * (1 - still))); turnWorld(mid, LEFT, (STANCE.lean * g + 0.06 * drive) * 0.5); }
    turnWorld(chest, UP, turn * 0.4);
    // (the head stays on what it's hitting, chin down behind the shoulder)
    const head = c.bone("Head");
    turnWorld(neck, UP, -turn * 0.45);
    if (head) { turnWorld(head, UP, -turn * 0.4); turnWorld(head, LEFT, STANCE.chin * g); }
    if (still > 0.01) {
      for (const l of this.legs) {
        solveTwoBone(l, l.at, LEFT, KNEE);
        l.foot.parent!.getWorldQuaternion(PQ);
        l.foot.quaternion.copy(PQ.invert().multiply(l.way));
      }
      // (walking, the legs are the walk's: by as much as he's standing)
      if (still < 0.999) for (const r of this.rig) if (/^(thigh|calf|foot)_/.test(r.bone.name)) { WQ.copy(r.bone.quaternion); r.bone.quaternion.copy(r.q).slerp(WQ, still); }
      hips.updateMatrixWorld(true);
    }
    neck.getWorldPosition(AT);

    this.who = c;
    for (const side of SIDES) {
      const upper = c.bone(`upperarm_${side}`), lower = c.bone(`lowerarm_${side}`), hand = c.bone(`hand_${side}`);
      if (!upper || !lower || !hand) continue;
      const o = side === "l" ? 1 : -1; // towards this side
      upper.getWorldPosition(SH);
      // the guard: the lead fist out in front of the chin, the other by the jaw; elbows down by the ribs
      // (the wrists a little under the chin: the knuckles are a hand's length above them. Seen from his
      // own eyes they're lower, wider and further out: at the foot of the picture, not across it)
      const lead = side === "l", far = this.near;
      GUARD.copy(AT).addScaledVector(FWD, ((lead ? 0.27 : 0.16) + (lead ? 0.18 : 0.3) * far) * s).addScaledVector(UP, ((lead ? -0.03 : -0.02) - (lead ? 0.06 : 0.01) * far) * s).addScaledVector(LEFT, o * ((lead ? 0.09 : 0.11) + 0.07 * far) * s);
      POLE.copy(UP).multiplyScalar(-1).addScaledVector(LEFT, o * 0.32).addScaledVector(FWD, -0.1);
      GOAL.copy(GUARD);
      if (busy && side === this.side) {
        lower.getWorldPosition(EL); hand.getWorldPosition(HA);
        const reach = (SH.distanceTo(EL) + EL.distanceTo(HA)) * 0.97;
        // where it lands: the target, or straight out at chin height (no further than the arm goes)
        if (aim) D1.copy(aim);
        else if (hook) D1.copy(AT).addScaledVector(FWD, 0.4 * s).addScaledVector(LEFT, -o * 0.07 * s).addScaledVector(UP, -0.03 * s);
        else D1.copy(SH).addScaledVector(FWD, reach).addScaledVector(LEFT, -o * 0.1 * s).addScaledVector(UP, 0.03 * s);
        // (from his own eyes, up where he can see it land)
        if (!aim) D1.addScaledVector(LEFT, this.off.x * s).addScaledVector(UP, (this.off.y + (hook ? 0.08 : 0.12) * far) * s);
        D2.subVectors(D1, SH);
        if (D2.length() > reach) D1.copy(SH).addScaledVector(D2.normalize(), reach);
        if (hook) {
          // round the outside: out to the side with the elbow up, then across
          MID.copy(SH).addScaledVector(FWD, 0.3 * s).addScaledVector(LEFT, o * 0.14 * s).addScaledVector(UP, -0.02 * s);
          const a = (1 - out) * (1 - out), b = 2 * out * (1 - out), e = out * out;
          GOAL.set(GUARD.x * a + MID.x * b + D1.x * e, GUARD.y * a + MID.y * b + D1.y * e, GUARD.z * a + MID.z * b + D1.z * e);
          // (the elbow comes up as it's drawn back, and stays up till the arm's on its way home)
          const lift = this.t < k.windup ? smooth(this.t / k.windup) : this.t < k.windup + k.strike + k.hold ? 1 : out;
          POLE.lerp(D2.copy(LEFT).multiplyScalar(o * 0.8).addScaledVector(UP, 0.3).addScaledVector(FWD, -0.5), lift);
        } else {
          GOAL.lerp(D1, out);
          // (the elbow comes up and out behind the fist as it goes)
          POLE.lerp(D2.copy(LEFT).multiplyScalar(o * 0.7).addScaledVector(UP, -0.7), out);
        }
        // pulled back to load it (from the guard: thrown with the arms hanging, the way up is that already, and drawn
        // back as well the forearm was folded so tight it had to stop dead and turn round, 27 degrees in a frame)
        GOAL.addScaledVector(FWD, -0.06 * pull * this.raised * s).addScaledVector(LEFT, o * 0.03 * pull * this.raised * s);
      } else if (busy) {
        // the other hand: tight to the jaw while this one's out
        GOAL.addScaledVector(FWD, -0.04 * out * s).addScaledVector(UP, 0.02 * out * s);
      }
      this.reachTo(upper, lower, hand, GOAL, POLE);
      // by degrees, from where the animation had the arm (a punch from the hip goes from the hip)
      if (g < 0.999) for (const r of this.rig) if (r.bone === upper || r.bone === lower) { WQ.copy(r.bone.quaternion); r.bone.quaternion.copy(r.q).slerp(WQ, g); }
      upper.updateMatrixWorld(true);
      curlFingers(this.boneOf, side, 0.95 * g);
    }
  }

  /** Bend an arm so its hand is at `goal` (as near as it reaches), the elbow out towards `pole`. */
  private reachTo(upper: THREE.Object3D, lower: THREE.Object3D, hand: THREE.Object3D, goal: THREE.Vector3, pole: THREE.Vector3): void {
    upper.getWorldPosition(SH); lower.getWorldPosition(EL); hand.getWorldPosition(HA);
    const la = SH.distanceTo(EL), lb = EL.distanceTo(HA);
    U.subVectors(goal, SH);
    const d = THREE.MathUtils.clamp(U.length(), Math.abs(la - lb) + 0.02, (la + lb) * 0.995);
    U.normalize();
    // the elbow: on the circle round the line from shoulder to fist, where `pole` points
    const along = (la * la - lb * lb + d * d) / (2 * d), off = Math.sqrt(Math.max(0, la * la - along * along));
    D2.copy(pole).addScaledVector(U, -pole.dot(U));
    if (D2.lengthSq() < 1e-6) D2.set(0, -1, 0).addScaledVector(U, U.y);
    D2.normalize();
    w.copy(SH).addScaledVector(U, along).addScaledVector(D2, off);
    aimWorld(upper, D1.subVectors(EL, SH), v.subVectors(w, SH));
    hand.getWorldPosition(HA);
    v.copy(SH).addScaledVector(U, d).sub(w);
    aimWorld(lower, D1.subVectors(HA, w), v);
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
    return (m ? m.impulse : this.timing.impulse) * s.strength * this.power;
  }
}

/** turn a bone about an axis given in the world */
function turnWorld(b: THREE.Object3D, axis: THREE.Vector3, angle: number): void {
  if (!b.parent || Math.abs(angle) < 1e-5) return;
  b.parent.getWorldQuaternion(PQ);
  WQ.multiplyQuaternions(PQ, b.quaternion);
  b.quaternion.copy(PQ.invert().multiply(R.setFromAxisAngle(axis, angle).multiply(WQ)));
  b.updateMatrixWorld(true);
}

/** turn a bone the short way so that what points along `from` (world) points along `to` */
function aimWorld(b: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3): void {
  if (!b.parent) return;
  b.parent.getWorldQuaternion(PQ);
  WQ.multiplyQuaternions(PQ, b.quaternion);
  b.quaternion.copy(PQ.invert().multiply(R.setFromUnitVectors(from.normalize(), to.normalize()).multiply(WQ)));
  b.updateMatrixWorld(true);
}

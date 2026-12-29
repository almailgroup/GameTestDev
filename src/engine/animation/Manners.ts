import * as THREE from "three";
import type { Character } from "../character/Character";
import { type Grip, gripAt, handsOf } from "./Hands";
import { orientHand, reach } from "./Seated";

/**
 * How people greet, talk and carry themselves, over whatever the body is playing: a handshake (both
 * hands meet at the same spot between the two), leaning in nose to nose or cheek to cheek, a hand on
 * the heart, a wave, pointing the way, talking with the hands, handing something over; nods and
 * laughs; a shopping bag hanging from the hand (a phone's held by Bearing, which poses a street of hands for less). The arms go by two-bone IK
 * from where the animation has them, the lean is spread up the spine, all of it eased in and out by
 * weight, so nothing snaps. Call `undo` before the animation updates and `apply` after it.
 */

/** what the right arm may be doing */
export type ArmAct = "shake" | "heart" | "wave" | "point" | "talk" | "give" | "push" | "up" | "thumb" | "wait" | "shrug" | "watch" | "knees" | "shield" | "rail" | "brush" | "carry" | "brace";
/** how two lean in */
export type LeanAct = "nose" | "cheek";

/** the seconds an act takes to come in and to let go */
const IN: Record<ArmAct, number> = { shake: 0.4, heart: 0.4, wave: 0.35, point: 0.45, talk: 0.5, give: 0.45, push: 0.16, up: 0.7, thumb: 0.35, wait: 0.35, shrug: 0.35, watch: 0.45, knees: 0.6, shield: 0.5, rail: 0.6, brush: 0.4, carry: 0.35, brace: 0.4 };
/** what the left hand does too, as the right */
const BOTH: ReadonlySet<ArmAct> = new Set(["push", "up", "shrug", "knees", "rail", "carry", "brace"]);
const OUT = 0.45;

const F = new THREE.Vector3(), R = new THREE.Vector3(), T = new THREE.Vector3(), P = new THREE.Vector3(), POLE = new THREE.Vector3(), FING = new THREE.Vector3(), PALM = new THREE.Vector3(), D = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const Q = new THREE.Quaternion(), QP = new THREE.Quaternion(), QB = new THREE.Quaternion();
const FINGERS = ["index", "middle", "ring", "pinky", "thumb"];
/** how the hand is in each, and × how closed that is; both hands alike where both do it (the rest say so themselves, as they go) */
const OPEN = ["open", 1] as const;
const HANDS: Partial<Record<ArmAct, readonly [Grip, number]>> = {
  push: ["flat", 1], brace: ["flat", 1], up: ["open", 0.6], shrug: ["open", 0.8], knees: ["open", 2], carry: ["open", 1.3],
  rail: ["strap", 0.8], watch: ["strap", 0.9], thumb: ["thumb", 1], wait: ["pinch", 1], shield: ["open", 1.2], brush: ["open", 0.9],
};
/** brushing the dust off: the right hand at the left shoulder first, then the sleeve; the head after it */
const a0 = (a: { t: number }) => a.t < 1.1;
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

interface Doing<A> { act: A; t: number; secs: number; other?: Character; yaw: number }

export class Manners {
  private arm: Doing<ArmAct> | null = null;
  /** the act before, letting go as the next comes in */
  private lean: Doing<LeanAct> | null = null;
  private nodding = 0;
  private laughing = 0;
  /** speaking, s left: the head goes with the words (with or without the hand) */
  private speaking = 0;
  /** how big and how quick their gestures are, 0.5 (hardly a hand lifted) … 1 … 1.5 (the whole arm in it) */
  lively = 1;
  private laughFor = 1;
  /** is the left hand free to talk with too (nothing in it)? Then the liveliest do, some of the time */
  leftFree = true;
  /** −1 … 1: slipping between people, that shoulder first (1 their left), the arms in; eased */
  slip = 0;
  private slipK = 0;
  /** what's carried in both hands: half as wide and as deep as it is, m; and how far down to the ground he is with it, 0 … 1 */
  pack = { w: 0.2, d: 0.15, low: 0 };
  /** 0 … 1: hunched up against the rain, the head down in the shoulders; eased */
  huddle = 0;
  private huddleK = 0;
  private both = false;
  /** in the left hand (eased in and out) */
  holds: "bag" | null = null;
  /** 0 … 1 how heavy the bag is */
  load = 0.4;
  private bagK = 0;
  private armK = 0;
  private readonly saved = new Map<THREE.Object3D, THREE.Quaternion>();
  private readonly ph: number;
  private t = 0;
  /** where the things in the left hand are this frame (world), whichever way the body faces, and how much they show */
  readonly hand = new THREE.Vector3();
  /** and which way the hand's turned */
  readonly turned = new THREE.Quaternion();
  yaw = 0;
  /** applied since what's carried was last drawn */
  live = false;

  constructor(private readonly c: Character, rnd: () => number = Math.random) {
    this.ph = rnd() * 6.28;
  }

  /** is the right arm (or the back) taken up with something? */
  get busy(): boolean { return !!this.arm || !!this.lean; }
  get doing(): ArmAct | null { return this.arm?.act ?? null; }
  get leaning(): LeanAct | null { return this.lean?.act ?? null; }
  /** 0 … 1: laughing, just now */
  get laughs(): number { return this.laughing > 0 ? ease((this.laughFor - this.laughing) / 0.25) * ease(this.laughing / 0.5) : 0; }
  get bagShown(): number { return this.bagK; }

  /** Do something with the right arm for `secs`: `other`, whoever it's with; `yaw`, the way to point. */
  start(act: ArmAct, secs: number, other?: Character, yaw = 0): void {
    // (carrying on with what it's doing: a little longer)
    if (act === "talk") this.speak(secs);
    if (this.arm?.act === act && act === "talk") { this.arm.secs = Math.max(this.arm.secs, this.arm.t + secs); return; }
    // (what they've got to say this time: with the one hand, or both)
    this.both = act === "talk" && this.lively > 1.08 && Math.sin(this.ph * 7 + this.t * 0.37) > -0.2;
    this.arm = { act, t: this.arm ? Math.min(0.15, this.armK * 0.2) : 0, secs, other, yaw };
  }
  /** Whatever the arm's at, let it down now, gently. */
  drop(): void { if (this.arm) this.arm.secs = Math.min(this.arm.secs, this.arm.t + OUT); }
  /** Keep on with it a while more. */
  keepOn(secs: number): void { if (this.arm) this.arm.secs = Math.max(this.arm.secs, this.arm.t + secs); }
  /** Lean in to `other`: nose to nose, or cheek to cheek one side then the other. */
  leanIn(act: LeanAct, secs: number, other: Character): void { this.lean = { act, t: 0, secs, other, yaw: 0 }; }
  nod(secs = 0.9): void { this.nodding = Math.max(this.nodding, secs); }
  /** Speak for `secs`: the head moves with what's said (`start("talk")` does this too, with the hand). */
  speak(secs: number): void { this.speaking = Math.max(this.speaking, secs); }
  laugh(secs = 1.6): void { this.laughing = this.laughFor = secs; }

  /** Let everything go at once (knocked about, or gone). */
  reset(): void {
    this.undo();
    this.arm = this.lean = null;
    this.nodding = this.laughing = this.speaking = 0;
    this.bagK = this.armK = this.slip = this.slipK = this.huddle = this.huddleK = 0;
    this.holds = null;
  }

  undo(): void {
    if (!this.saved.size) return;
    for (const [b, q] of this.saved) b.quaternion.copy(q);
    this.saved.clear();
  }

  /** anything to do at all? */
  get idle(): boolean {
    return !this.arm && !this.lean && this.nodding <= 0 && this.laughing <= 0 && this.speaking <= 0 && !this.holds && this.bagK < 0.01 && this.armK < 0.01 && !this.slip && Math.abs(this.slipK) < 0.01 && !this.huddle && this.huddleK < 0.01;
  }

  private keep(b: THREE.Object3D): THREE.Object3D {
    if (!this.saved.has(b)) this.saved.set(b, b.quaternion.clone());
    return b;
  }

  /** turn a bone about a world axis */
  private turn(name: string, axis: THREE.Vector3, angle: number): void {
    const b = this.c.bone(name);
    if (!b?.parent || Math.abs(angle) < 1e-4) return;
    this.keep(b);
    b.parent.getWorldQuaternion(QP);
    b.getWorldQuaternion(QB);
    QB.premultiply(Q.setFromAxisAngle(axis, angle));
    b.quaternion.copy(QP.invert().multiply(QB));
    b.updateMatrixWorld(true);
  }

  /** After the animation: `yaw`, the way the body faces; walking or standing. */
  apply(dt: number, yaw: number): void {
    this.t += dt;
    this.yaw = yaw;
    this.live = true;
    if (this.idle) return;
    const c = this.c, s = c.scale;
    F.set(Math.sin(yaw), 0, Math.cos(yaw));
    // (the body's right: a model facing +z has its right hand on −x)
    R.set(-F.z, 0, F.x);
    // ---- side on, between two people: the hips a little, the shoulders most of the way, the face where it was
    this.slipK += (this.slip - this.slipK) * (1 - Math.exp(-dt * 6));
    if (Math.abs(this.slipK) > 0.01) {
      const k = this.slipK, m = Math.abs(k);
      for (const n of ["spine_01", "spine_02", "spine_03"]) this.turn(n, UP, -0.27 * k);
      this.turn("neck_01", UP, 0.36 * k); this.turn("Head", UP, 0.36 * k);
      this.turn("upperarm_r", F, 0.1 * m); this.turn("upperarm_l", F, -0.1 * m);
    }
    // ---- the back: leaning in, laughing
    let bend = 0, tip = 0, crane = 0;
    this.huddleK += (this.huddle - this.huddleK) * (1 - Math.exp(-dt * 2.5));
    if (this.huddleK > 0.01) {
      const k = this.huddleK;
      bend = 0.16 * k; crane = -0.3 * k;
      this.turn("clavicle_l", F, 0.22 * k); this.turn("clavicle_r", F, -0.22 * k);
      this.turn("upperarm_l", F, -0.1 * k); this.turn("upperarm_r", F, 0.1 * k);
    }
    // (out of breath, down over the knees; in the dust, the head down behind the arm; at the time, a look down)
    if (this.arm && this.armK > 0.004) {
      const k = this.armK, act = this.arm.act;
      if (act === "knees") { bend += (1.06 + 0.035 * Math.sin(this.t * 6.5)) * k; crane = 0.4 * k; }
      else if (act === "rail") { bend += 0.3 * k; crane = 0.24 * k; }
      else if (act === "brace") { bend += (0.42 + 0.02 * Math.sin(this.t * 3.1)) * k; crane = 0.34 * k; }
      else if (act === "carry") { bend += (0.62 * this.pack.low - 0.05) * k; crane = -0.25 * this.pack.low * k; }
      else if (act === "shield") { bend += 0.12 * k; crane = -0.22 * k; }
      else if (act === "brush") { crane = -0.25 * k; this.turn("Head", UP, 0.45 * k * (a0(this.arm) ? 1 : -1)); }
      else if (act === "watch") { crane = -0.42 * k; this.turn("Head", UP, 0.25 * k); }
      else if (act === "shrug") { this.turn("clavicle_l", F, 0.2 * k); this.turn("clavicle_r", F, -0.2 * k); this.turn("Head", F, 0.1 * k); }
    }
    const l = this.lean;
    if (l) {
      // (as far as it takes for the two heads to meet, from how far apart they stand)
      const o = l.other!.root.position, p = c.root.position, apart = Math.hypot(o.x - p.x, o.z - p.z), lean = THREE.MathUtils.clamp((apart - (l.act === "nose" ? 0.31 : 0.2) * s) / 2 / (0.38 * s), 0, 0.72);
      l.t += dt;
      let k = ease(l.t / 0.45) * (1 - ease((l.t - l.secs + 0.5) / 0.5));
      if (l.act === "nose") {
        // (in, and in again: two light touches)
        const twice = 0.9 + 0.1 * Math.abs(Math.cos(Math.PI * Math.max(0, l.t - 0.45) / 0.6));
        bend += lean * k * twice; crane += lean * 0.45 * k;
      } else {
        // one cheek, then the other (each to their own right first)
        const u = (l.t - 0.3) / Math.max(0.1, l.secs - 0.6), side = Math.cos(Math.PI * Math.min(1, Math.max(0, u)) * 2 * 0.98) > 0 ? 1 : -1;
        this.side += (side - this.side) * (1 - Math.exp(-dt * 9));
        // (back a little between the two, so as not to go through each other)
        k *= 0.5 + 0.5 * Math.abs(this.side);
        bend += lean * k; crane += lean * 0.35 * k; tip = 0.2 * k * this.side;
      }
      if (l.t >= l.secs) this.lean = null;
    } else this.side = 0;
    let shake = 0;
    if (this.laughing > 0) {
      this.laughing -= dt;
      const k = ease((this.laughFor - this.laughing) / 0.25) * ease(this.laughing / 0.5);
      bend += -0.05 * k; crane -= 0.2 * k;
      shake = Math.sin(this.t * 27) * 0.02 * k;
    }
    if (bend || tip || shake) {
      // (about the body's right: leaning forward is a turn from up towards forward)
      D.copy(R).negate();
      for (const n of ["spine_01", "spine_02", "spine_03"]) { this.turn(n, D, bend * 0.33 + shake); if (tip) this.turn(n, F, tip * 0.33); }
      if (tip) this.turn("neck_01", UP, -tip * 0.9);
    }
    // ---- the head: a nod
    let dip = 0;
    if (this.nodding > 0) { this.nodding -= dt; dip = 0.13 * (0.5 - 0.5 * Math.cos(this.t * 9.5)) * ease(this.nodding / 0.25); }
    // (speaking: little beats of the head with the words, a turn of it from one listener to the next)
    if (this.speaking > 0) {
      this.speaking -= dt;
      const k = ease(this.speaking / 0.4) * this.lively, u = this.t * (0.8 + 0.2 * this.lively) + this.ph;
      dip += 0.045 * k * (Math.sin(u * 4.3) + 0.6 * Math.sin(u * 7.1 + 1));
      this.turn("Head", UP, 0.06 * k * Math.sin(u * 1.9 + 2));
      this.turn("Head", F, 0.035 * k * Math.sin(u * 2.7));
    }
    if (dip || crane) { D.copy(R).negate(); this.turn("neck_01", D, dip * 0.4 - crane * 0.4); this.turn("Head", D, dip * 0.6 - crane * 0.6); }
    // ---- the right arm
    const a = this.arm;
    if (a) {
      a.t += dt;
      this.armK = ease(a.t / IN[a.act]) * (1 - ease((a.t - a.secs + OUT) / OUT));
      if (a.t >= a.secs) { this.arm = null; this.armK = 0; }
      else if (this.armK > 0.004) this.reachOut(a, this.armK, s);
    }
    // ---- the left: a bag; or talking with it as well
    this.bagK += ((this.holds === "bag" ? 1 : 0) - this.bagK) * Math.min(1, dt * 4);
    const ul = c.bone("upperarm_l"), ll = c.bone("lowerarm_l"), hl = c.bone("hand_l"), hips = c.bone("spine_01");
    if (ul && ll && hl) {
      if (a && (BOTH.has(a.act) || (a.act === "watch" && this.leftFree)) && this.armK > 0.004) {
        // (both hands: the left as the right)
        for (const b of [ul, ll, hl]) this.keep(b);
        for (const f of FINGERS) for (let j = 1; j <= 3; j++) { const b = c.bone(`${f}_0${j}_l`); if (b) this.keep(b); }
        R.negate();
        this.bothHands(a.act, ul, s);
        R.negate();
        reach(ul, ll, hl, T, POLE);
        orientHand(hl, "l", FING, PALM);
        handsOf(c).unwring(0);
        const [grip, much] = HANDS[a.act] ?? OPEN;
        handsOf(c).pose(0, grip, 1, 0, much);
        this.blend(this.armK);
        ul.updateMatrixWorld(true);
      } else if (a?.act === "talk" && this.both && this.leftFree && this.holds === null && this.bagK < 0.02 && this.armK > 0.004 && hips) {
        // (the other hand's own time: they don't move as one)
        for (const b of [ul, ll, hl]) this.keep(b);
        for (const f of FINGERS) for (let j = 1; j <= 3; j++) { const b = c.bone(`${f}_0${j}_l`); if (b) this.keep(b); }
        const g = this.lively, u = this.t * (0.75 + 0.25 * g) * 0.87 + this.ph * 1.7 + 2;
        const x = (Math.sin(u * 2.3) * 0.5 + Math.sin(u * 3.9 + 1) * 0.35) * g, y = (Math.sin(u * 3.1 + 2) * 0.5 + Math.sin(u * 5.3) * 0.3) * g;
        hips.getWorldPosition(T).addScaledVector(F, (0.26 + 0.03 * g + 0.05 * Math.sin(u * 2.7)) * s).addScaledVector(R, -(0.15 + x * 0.09) * s).y += (0.06 + 0.08 * g + y * 0.075) * s;
        POLE.set(0, -1, 0).addScaledVector(R, -0.6).addScaledVector(F, -0.25);
        reach(ul, ll, hl, T, POLE);
        FING.copy(F).addScaledVector(R, 0.35 - x * 0.35).addScaledVector(UP, 0.3 + y * 0.35);
        PALM.copy(UP).multiplyScalar(0.6).addScaledVector(R, 0.8);
        orientHand(hl, "l", FING, PALM);
        handsOf(c).unwring(0);
        handsOf(c).pose(0, "open", 1, 0, 1.35 + 0.7 * x);
        this.blend(this.armK);
        ul.updateMatrixWorld(true);
      } else if (this.bagK > 0.02) {
        const k = this.bagK;
        for (const b of [ul, ll, hl]) this.keep(b);
        for (const f of FINGERS) for (let j = 1; j <= 3; j++) { const b = c.bone(`${f}_0${j}_l`); if (b) this.keep(b); }
        // (the weight of it: that shoulder down, the back over the other way; hanging, with a third of the swing it would have, less the heavier it is)
        this.turn("spine_01", F, 0.02 * this.load * k);
        this.turn("clavicle_l", F, -(0.04 + 0.13 * this.load));
        ul.getWorldPosition(P); hl.getWorldPosition(T);
        const fwd = (T.x - P.x) * F.x + (T.z - P.z) * F.z;
        T.copy(P).addScaledVector(R, -0.07 * s).addScaledVector(F, fwd * (0.4 - 0.22 * this.load)).y -= 0.55 * s;
        POLE.copy(F).negate().addScaledVector(R, -0.3);
        reach(ul, ll, hl, T, POLE);
        FING.set(0, -1, 0).addScaledVector(F, 0.1);
        PALM.copy(R);
        orientHand(hl, "l", FING, PALM);
        handsOf(c).unwring(0);
        handsOf(c).pose(0, "handle", 1);
        this.blend(k);
        ul.updateMatrixWorld(true);
      }
      hl.getWorldQuaternion(this.turned);
      gripAt(hl, true, "handle", s, this.hand);
    }
  }
  private side = 0;

  /** Where one hand goes when both do the same (R, that hand's side): pushed out flat at the chest; or up by the head, palms out. */
  private bothHands(act: ArmAct, shoulder: THREE.Object3D, s: number): void {
    shoulder.getWorldPosition(T);
    PALM.copy(F);
    if (act === "shrug") { T.addScaledVector(R, 0.2 * s).addScaledVector(F, 0.24 * s).y -= 0.27 * s; FING.copy(F).multiplyScalar(0.5).addScaledVector(R, 0.9); PALM.copy(UP).addScaledVector(F, 0.15); POLE.set(0, -1, 0).addScaledVector(F, -0.3); }
    else if (act === "watch") { T.addScaledVector(F, 0.24 * s).addScaledVector(R, -0.14 * s).y -= 0.13 * s; FING.copy(R).negate().addScaledVector(F, 0.1); PALM.copy(F).negate().addScaledVector(UP, -0.5); POLE.set(0, -1, 0).addScaledVector(R, 0.9); }
    else if (act === "carry") {
      // (a hand on each side of it, against his belly; or down where it lies)
      const { w, d, low } = this.pack;
      this.c.bone("spine_01")!.getWorldPosition(P);
      P.y += (0.1 * s) * (1 - low); P.y += (this.c.root.position.y + 0.2 - P.y) * low;
      T.copy(this.c.bone("spine_01")!.getWorldPosition(D)).setY(P.y).addScaledVector(F, 0.17 * s + d + 0.22 * low).addScaledVector(R, w + 0.015);
      FING.copy(F).addScaledVector(UP, -0.55); PALM.copy(R).negate().addScaledVector(UP, 0.25); POLE.copy(R).multiplyScalar(0.5).addScaledVector(UP, -0.7).addScaledVector(F, -0.6);
    } else if (act === "rail") {
      // (a hand on the top of it either side, the weight on them; `yaw`: how high it is over his feet)
      T.addScaledVector(R, 0.09 * s).addScaledVector(F, 0.3 * s).y = this.c.root.position.y + (this.arm?.yaw ?? 1) + 0.075 * s;
      FING.copy(F).addScaledVector(UP, -0.35).addScaledVector(R, 0.15); PALM.copy(UP).negate().addScaledVector(F, -0.3); POLE.copy(R).addScaledVector(UP, -0.4).addScaledVector(F, -0.5);
    } else if (act === "brace") {
      // (flat against it, the arms nearly straight; `yaw`: how high)
      T.addScaledVector(F, 0.47 * s).addScaledVector(R, -0.02 * s).y = this.c.root.position.y + (this.arm?.yaw ?? 1);
      FING.copy(UP).addScaledVector(F, 0.35).addScaledVector(R, -0.12); PALM.copy(F).addScaledVector(UP, -0.25); POLE.set(0, -1, 0).addScaledVector(R, 0.6);
    } else if (act === "knees") {
      // (on that knee's thigh, just above it, the elbow out)
      const knee = this.c.bone(shoulder.name.endsWith("_l") ? "calf_l" : "calf_r");
      if (knee) knee.getWorldPosition(T).addScaledVector(F, 0.05 * s).y += 0.1 * s;
      FING.copy(F).addScaledVector(UP, -0.9); PALM.copy(F).negate().addScaledVector(UP, -0.9); POLE.copy(R).addScaledVector(F, -0.5);
    } else if (act === "push") { T.addScaledVector(F, 0.46 * s).addScaledVector(R, -0.05 * s).y -= 0.1 * s; FING.copy(UP).addScaledVector(F, 0.25); POLE.set(0, -1, 0).addScaledVector(R, 0.8); }
    else { T.addScaledVector(R, 0.19 * s).addScaledVector(F, 0.1 * s).y += 0.27 * s; FING.copy(UP).addScaledVector(R, 0.12); POLE.copy(R).addScaledVector(UP, -0.7); }
  }

  /** the bones just moved, by `k` of the way from where they were kept */
  private blend(k: number, right = false): void {
    if (k > 0.999) return;
    for (const [b, q] of this.saved) if (right ? b.name.endsWith("_r") : b.name.endsWith("_l")) b.quaternion.copy(QB.copy(q).slerp(Q.copy(b.quaternion), k));
  }

  private reachOut(a: Doing<ArmAct>, k: number, s: number): void {
    const c = this.c, up = c.bone("upperarm_r"), lo = c.bone("lowerarm_r"), hand = c.bone("hand_r"), chest = c.bone("spine_03"), hips = c.bone("spine_01");
    if (!up || !lo || !hand || !chest || !hips) return;
    for (const b of [up, lo, hand]) this.keep(b);
    for (const f of FINGERS) for (let j = 1; j <= 3; j++) { const b = c.bone(`${f}_0${j}_r`); if (b) this.keep(b); }
    POLE.set(0, -1, 0).addScaledVector(R, 0.6).addScaledVector(F, -0.25);
    // (the hand open, `curl` × as closed as that; or a finger out)
    let [grip, curl] = HANDS[a.act] ?? OPEN;
    switch (a.act) {
      case "shake": {
        // the same spot for both: between the two, a little above the waist
        const o = a.other, me = c.root.position;
        if (o) {
          const ot = o.root.position;
          D.set(ot.x - me.x, 0, ot.z - me.z);
          const d = D.length() || 1;
          D.divideScalar(d);
          T.set((me.x + ot.x) / 2, (me.y + ot.y) / 2 + 0.99 * (s + o.scale) / 2, (me.z + ot.z) / 2);
          T.y += Math.sin(Math.max(0, a.t - 0.45) * 10.5) * 0.028 * ease((a.t - 0.45) / 0.2) * ease((a.secs - 0.5 - a.t) / 0.3);
          // (the wrist a hand's length short of it, the palms side by side)
          T.addScaledVector(D, -0.075 * s); T.x += -D.z * 0.022; T.z += D.x * 0.022;
          FING.copy(D).addScaledVector(UP, 0.12);
          PALM.set(D.z, 0, -D.x);
        }
        curl = 2.2;
        break;
      }
      case "heart":
        // (flat on the cloth over it, not in it: a woman's stands further off the bone)
        chest.getWorldPosition(T).addScaledVector(F, (c.params?.sex === "female" ? 0.252 : 0.228) * s).addScaledVector(R, 0.055 * s).y -= 0.01 * s;
        FING.copy(R).negate().addScaledVector(UP, 0.45);
        PALM.copy(F).negate();
        POLE.copy(R).addScaledVector(UP, -0.9);
        curl = 0.9;
        break;
      case "wave":
        up.getWorldPosition(T).addScaledVector(R, (0.2 + Math.sin(a.t * 13) * 0.055) * s).addScaledVector(F, 0.2 * s).y += 0.27 * s;
        FING.copy(UP).addScaledVector(R, 0.15 + Math.sin(a.t * 13) * 0.25);
        PALM.copy(F);
        curl = 0.5;
        break;
      case "point": {
        D.set(Math.sin(a.yaw), 0.02, Math.cos(a.yaw));
        up.getWorldPosition(T).addScaledVector(D, 0.5 * s);
        FING.copy(D);
        PALM.copy(UP).negate();
        grip = "point";
        break;
      }
      case "thumb":
        up.getWorldPosition(T).addScaledVector(F, 0.4 * s).addScaledVector(R, 0.04 * s).y -= 0.16 * s;
        FING.copy(R).negate().multiplyScalar(0.8).addScaledVector(F, 0.6);
        PALM.copy(F).negate().addScaledVector(R, -0.7);
        break;
      case "wait": {
        // the five fingertips together, pointing up out of a palm turned up, and a little shake of it: a moment
        up.getWorldPosition(T).addScaledVector(F, 0.36 * s).addScaledVector(R, 0.02 * s).y -= (0.17 + Math.sin(a.t * 9) * 0.022) * s;
        FING.copy(F).addScaledVector(R, -0.15).addScaledVector(UP, 0.5);
        PALM.copy(UP);
        break;
      }
      case "shield":
        // the forearm across, over the eyes
        c.bone("Head")!.getWorldPosition(T).addScaledVector(F, 0.2 * s).addScaledVector(R, -0.07 * s).y += 0.06 * s;
        FING.copy(R).negate().addScaledVector(UP, 0.35);
        PALM.copy(F).negate();
        POLE.copy(R).addScaledVector(UP, -0.35).addScaledVector(F, 0.3);
        break;
      case "brush": {
        // the other shoulder, three quick strokes down off it; then down that sleeve
        const l = c.bone("upperarm_l")!, k2 = ease((a.t - 0.95) / 0.3), stroke = 0.5 - 0.5 * Math.cos(a.t * 12);
        l.getWorldPosition(T).addScaledVector(F, (0.1 + 0.02 * stroke) * s).addScaledVector(R, (0.03 - 0.07 * stroke) * s).y += (0.04 - 0.05 * stroke - 0.16 * k2 - 0.06 * k2 * stroke) * s;
        FING.copy(R).negate().addScaledVector(F, 0.15).addScaledVector(UP, 0.25 - 0.4 * k2);
        PALM.copy(F).negate().multiplyScalar(0.8).addScaledVector(UP, -0.6 * (1 - k2));
        POLE.copy(R).addScaledVector(UP, -0.7).addScaledVector(F, 0.5);
        break;
      }
      case "watch": return;
      case "push": case "up": case "shrug": case "knees": case "rail": case "carry": case "brace":
        this.bothHands(a.act, up, s);
        break;
      case "give":
        hips.getWorldPosition(T).addScaledVector(F, 0.46 * s).addScaledVector(R, 0.1 * s).y += 0.13 * s;
        FING.copy(F).addScaledVector(UP, 0.1);
        PALM.copy(UP).addScaledVector(R, -0.4);
        curl = 1.6;
        break;
      case "talk": {
        // the forearm up in front, moving with what's being said
        // (as they are: the lively higher, wider and quicker; the quiet a turn of the wrist by the belt)
        const g = this.lively, u = this.t * (0.75 + 0.25 * g) + this.ph;
        const x = (Math.sin(u * 2.3) * 0.5 + Math.sin(u * 3.9 + 1) * 0.35) * g, y = (Math.sin(u * 3.1 + 2) * 0.5 + Math.sin(u * 5.3) * 0.3) * g;
        hips.getWorldPosition(T).addScaledVector(F, (0.27 + 0.03 * g + 0.05 * Math.sin(u * 2.7)) * s).addScaledVector(R, (0.14 + x * 0.09) * s).y += (0.09 + 0.08 * g + y * 0.075) * s;
        FING.copy(F).addScaledVector(R, -0.35 + x * 0.35).addScaledVector(UP, 0.3 + y * 0.35);
        PALM.copy(UP).multiplyScalar(0.6).addScaledVector(R, -0.8);
        curl = 1.35 + 0.7 * x;
        break;
      }
    }
    reach(up, lo, hand, T, POLE);
    orientHand(hand, "r", FING, PALM);
    handsOf(c).unwring(1);
    handsOf(c).pose(1, grip, 1, 0, curl);
    this.blend(k, true);
    up.updateMatrixWorld(true);
  }
}

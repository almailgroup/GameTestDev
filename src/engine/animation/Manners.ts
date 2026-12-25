import * as THREE from "three";
import type { Character } from "../character/Character";
import { gripAt, handsOf } from "./Hands";
import { curlFingers, orientHand, reach } from "./Seated";

/**
 * How people greet, talk and carry themselves, over whatever the body is playing: a handshake (both
 * hands meet at the same spot between the two), leaning in nose to nose or cheek to cheek, a hand on
 * the heart, a wave, pointing the way, talking with the hands, handing something over; nods and
 * laughs; a phone held up to read, a shopping bag hanging from the hand. The arms go by two-bone IK
 * from where the animation has them, the lean is spread up the spine, all of it eased in and out by
 * weight, so nothing snaps. Call `undo` before the animation updates and `apply` after it.
 */

/** what the right arm may be doing */
export type ArmAct = "shake" | "heart" | "wave" | "point" | "talk" | "give";
/** how two lean in */
export type LeanAct = "nose" | "cheek";

/** the seconds an act takes to come in and to let go */
const IN: Record<ArmAct, number> = { shake: 0.4, heart: 0.4, wave: 0.35, point: 0.45, talk: 0.5, give: 0.45 };
const OUT = 0.45;

const F = new THREE.Vector3(), R = new THREE.Vector3(), T = new THREE.Vector3(), P = new THREE.Vector3(), POLE = new THREE.Vector3(), FING = new THREE.Vector3(), PALM = new THREE.Vector3(), D = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
const Q = new THREE.Quaternion(), QP = new THREE.Quaternion(), QB = new THREE.Quaternion();
const FINGERS = ["index", "middle", "ring", "pinky", "thumb"];
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

interface Doing<A> { act: A; t: number; secs: number; other?: Character; yaw: number }

export class Manners {
  private arm: Doing<ArmAct> | null = null;
  /** the act before, letting go as the next comes in */
  private lean: Doing<LeanAct> | null = null;
  private nodding = 0;
  private laughing = 0;
  private laughFor = 1;
  /** in the left hand (each eased in and out) */
  holds: "phone" | "bag" | null = null;
  /** 0 … 1 how heavy the bag is */
  load = 0.4;
  private phoneK = 0;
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
  get phoneShown(): number { return this.phoneK; }
  get bagShown(): number { return this.bagK; }

  /** Do something with the right arm for `secs`: `other`, whoever it's with; `yaw`, the way to point. */
  start(act: ArmAct, secs: number, other?: Character, yaw = 0): void {
    // (carrying on with what it's doing: a little longer)
    if (this.arm?.act === act && act === "talk") { this.arm.secs = Math.max(this.arm.secs, this.arm.t + secs); return; }
    this.arm = { act, t: this.arm ? Math.min(0.15, this.armK * 0.2) : 0, secs, other, yaw };
  }
  /** Lean in to `other`: nose to nose, or cheek to cheek one side then the other. */
  leanIn(act: LeanAct, secs: number, other: Character): void { this.lean = { act, t: 0, secs, other, yaw: 0 }; }
  nod(secs = 0.9): void { this.nodding = Math.max(this.nodding, secs); }
  laugh(secs = 1.6): void { this.laughing = this.laughFor = secs; }

  /** Let everything go at once (knocked about, or gone). */
  reset(): void {
    this.undo();
    this.arm = this.lean = null;
    this.nodding = this.laughing = 0;
    this.phoneK = this.bagK = this.armK = 0;
    this.holds = null;
  }

  undo(): void {
    if (!this.saved.size) return;
    for (const [b, q] of this.saved) b.quaternion.copy(q);
    this.saved.clear();
  }

  /** anything to do at all? */
  get idle(): boolean {
    return !this.arm && !this.lean && this.nodding <= 0 && this.laughing <= 0 && !this.holds && this.phoneK < 0.01 && this.bagK < 0.01 && this.armK < 0.01;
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
    // ---- the back: leaning in, laughing
    let bend = 0, tip = 0, crane = 0;
    const l = this.lean;
    if (l) {
      // (as far as it takes for the two heads to meet, from how far apart they stand)
      const o = l.other!.root.position, p = c.root.position, apart = Math.hypot(o.x - p.x, o.z - p.z), lean = THREE.MathUtils.clamp((apart - (l.act === "nose" ? 0.31 : 0.2) * s) / 2 / (0.38 * s), 0, 0.72);
      l.t += dt;
      let k = ease(l.t / 0.45) * (1 - ease((l.t - l.secs + 0.5) / 0.5));
      if (l.act === "nose") {
        // (in, and in again: two light touches)
        const twice = 0.9 + 0.1 * Math.abs(Math.cos(Math.PI * Math.max(0, l.t - 0.45) / 0.6));
        bend = lean * k * twice; crane = lean * 0.45 * k;
      } else {
        // one cheek, then the other (each to their own right first)
        const u = (l.t - 0.3) / Math.max(0.1, l.secs - 0.6), side = Math.cos(Math.PI * Math.min(1, Math.max(0, u)) * 2 * 0.98) > 0 ? 1 : -1;
        this.side += (side - this.side) * (1 - Math.exp(-dt * 9));
        // (back a little between the two, so as not to go through each other)
        k *= 0.5 + 0.5 * Math.abs(this.side);
        bend = lean * k; crane = lean * 0.35 * k; tip = 0.2 * k * this.side;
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
    // (reading a phone: the head down to it)
    this.phoneK += ((this.holds === "phone" ? 1 : 0) - this.phoneK) * Math.min(1, dt * 3);
    dip += 0.34 * this.phoneK;
    if (dip || crane) { D.copy(R).negate(); this.turn("neck_01", D, dip * 0.4 - crane * 0.4); this.turn("Head", D, dip * 0.6 - crane * 0.6); }
    // ---- the right arm
    const a = this.arm;
    if (a) {
      a.t += dt;
      this.armK = ease(a.t / IN[a.act]) * (1 - ease((a.t - a.secs + OUT) / OUT));
      if (a.t >= a.secs) { this.arm = null; this.armK = 0; }
      else if (this.armK > 0.004) this.reachOut(a, this.armK, s);
    }
    // ---- the left: a phone, a bag
    this.bagK += ((this.holds === "bag" ? 1 : 0) - this.bagK) * Math.min(1, dt * 4);
    const ul = c.bone("upperarm_l"), ll = c.bone("lowerarm_l"), hl = c.bone("hand_l");
    if (ul && ll && hl) {
      if (this.phoneK > 0.02 || this.bagK > 0.02) {
        const k = Math.max(this.phoneK, this.bagK), chest = c.bone("spine_03")!;
        for (const b of [ul, ll, hl]) this.keep(b);
        for (const f of FINGERS) for (let j = 1; j <= 3; j++) { const b = c.bone(`${f}_0${j}_l`); if (b) this.keep(b); }
        if (this.phoneK >= this.bagK) {
          // (out before the breastbone, the elbow down by the ribs)
          chest.getWorldPosition(T).addScaledVector(F, 0.31 * s).addScaledVector(R, -0.1 * s).y -= 0.17 * s;
          POLE.set(0, -1, 0).addScaledVector(R, -0.22).addScaledVector(F, -0.3);
          reach(ul, ll, hl, T, POLE);
          FING.copy(F).multiplyScalar(0.42).addScaledVector(R, 0.75).addScaledVector(UP, 0.42);
          PALM.copy(F).multiplyScalar(-0.8).addScaledVector(UP, 0.5).addScaledVector(R, 0.12);
          orientHand(hl, "l", FING, PALM);
          // (the thumb at work on it, by fits and starts)
          handsOf(c).pose(0, "phone", 1, Math.max(0, Math.sin(this.t * 0.9 + this.ph)) * Math.sin(this.t * 9));
        } else {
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
          handsOf(c).pose(0, "handle", 1);
        }
        this.blend(k);
        ul.updateMatrixWorld(true);
      }
      hl.getWorldQuaternion(this.turned);
      gripAt(hl, true, this.phoneK >= this.bagK ? "phone" : "handle", s, this.hand);
    }
  }
  private side = 0;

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
    let curl = 0.15, index = true;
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
        curl = 0.36;
        break;
      }
      case "heart":
        chest.getWorldPosition(T).addScaledVector(F, 0.135 * s).addScaledVector(R, 0.055 * s).y -= 0.01 * s;
        FING.copy(R).negate().addScaledVector(UP, 0.45);
        PALM.copy(F).negate();
        POLE.copy(R).addScaledVector(UP, -0.9);
        curl = 0.08;
        break;
      case "wave":
        up.getWorldPosition(T).addScaledVector(R, (0.2 + Math.sin(a.t * 13) * 0.055) * s).addScaledVector(F, 0.2 * s).y += 0.27 * s;
        FING.copy(UP).addScaledVector(R, 0.15 + Math.sin(a.t * 13) * 0.25);
        PALM.copy(F);
        curl = 0.05;
        break;
      case "point": {
        D.set(Math.sin(a.yaw), 0.02, Math.cos(a.yaw));
        up.getWorldPosition(T).addScaledVector(D, 0.5 * s);
        FING.copy(D);
        PALM.copy(UP).negate();
        curl = 0.8; index = false;
        break;
      }
      case "give":
        hips.getWorldPosition(T).addScaledVector(F, 0.46 * s).addScaledVector(R, 0.1 * s).y += 0.13 * s;
        FING.copy(F).addScaledVector(UP, 0.1);
        PALM.copy(UP).addScaledVector(R, -0.4);
        curl = 0.3;
        break;
      case "talk": {
        // the forearm up in front, moving with what's being said
        const u = this.t + this.ph;
        const x = Math.sin(u * 2.3) * 0.5 + Math.sin(u * 3.9 + 1) * 0.35, y = Math.sin(u * 3.1 + 2) * 0.5 + Math.sin(u * 5.3) * 0.3;
        hips.getWorldPosition(T).addScaledVector(F, (0.29 + 0.05 * Math.sin(u * 2.7)) * s).addScaledVector(R, (0.14 + x * 0.09) * s).y += (0.17 + y * 0.075) * s;
        FING.copy(F).addScaledVector(R, -0.35 + x * 0.35).addScaledVector(UP, 0.3 + y * 0.35);
        PALM.copy(UP).multiplyScalar(0.6).addScaledVector(R, -0.8);
        curl = 0.22 + 0.1 * x;
        break;
      }
    }
    reach(up, lo, hand, T, POLE);
    orientHand(hand, "r", FING, PALM);
    if (index) curlFingers(n => c.bone(n), "r", curl);
    else for (const f of ["middle", "ring", "pinky"]) for (let j = 0; j < 3; j++) { const b = c.bone(`${f}_0${j + 1}_r`); if (b) b.quaternion.multiply(Q.setFromAxisAngle(X, [1.0, 1.25, 0.8][j]!)); }
    this.blend(k, true);
    up.updateMatrixWorld(true);
  }
}

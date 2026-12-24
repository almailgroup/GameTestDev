import * as THREE from "three";
import { put, turned } from "../character/bones";
import type { Character } from "../character/Character";
import { face } from "./FootIK";

/**
 * How one person carries themselves, over whatever clip is playing: where they look (head first, then
 * neck and chest, as a neck can), breathing, a stoop or a straight back, how far their arms hang out and
 * how much they swing, leaning into a turn; and what their hands do when there's nothing to do (behind
 * the back, clasped in front, on the hips, at the chin, putting the headdress straight, a look at the watch).
 *
 * Everyone plays the same few clips: this is most of what tells one from the next. The clip's own pose is
 * put back each frame (Character.update), so nothing here is undone; call `apply` once after that, before
 * the feet are placed. It's done for every person near you, every frame: no allocation, and only the
 * bones it turns are worked out.
 */

/** What the hands are at. */
export type Rest = "behind" | "clasp" | "hips" | "chin" | "headdress" | "watch";

export interface Habit {
  /** the back: + bent forward, − straighter, radians */
  stoop: number;
  /** the chin: + down, radians */
  chin: number;
  /** shoulders: + drooping, radians */
  drop: number;
  /** arms: + further out from the sides, radians */
  wide: number;
  /** how much of the clip's arm swing the left arm and the right arm keep (1: all) */
  swing: readonly [number, number];
  /** how much the chest tips from foot to foot, radians */
  roll: number;
  /** breaths a second, at rest */
  breath: number;
  /** what they do with their hands standing about, and walking (null: they just hang) */
  stand: readonly Rest[];
  walk: Rest | null;
}

/** is there a headdress to put straight */
export const covered = (c: Character): boolean => !!c.params.look?.wear?.figure.parts.some(p => /ghutra|shemagh/.test(p));

/** The game's player: a touch straighter than the clips, both arms easy. */
export const PLAIN: Habit = { stoop: -0.02, chin: 0, drop: 0.02, wide: 0, swing: [1, 1], roll: 0, breath: 0.24, stand: ["headdress", "watch", "clasp", "behind"], walk: null };

/** Somebody's own way, by chance `r` (each call 0 … 1): `elder` stoops and walks with their hands behind them, `brisk` swings their arms. */
export function habitOf(r: () => number, o: { elder?: boolean; woman?: boolean; brisk?: boolean; covered?: boolean } = {}): Habit {
  const about = (mid: number, by: number) => mid + (r() + r() - 1) * by, even = about(o.brisk ? 1.18 : 0.95, 0.35), odd = about(0, 0.3);
  const stand: Rest[] = o.woman ? ["clasp", "clasp", "chin", "watch"] : ["behind", "clasp", "hips", "chin", "watch"];
  if (o.covered && !o.woman) stand.push("headdress", "headdress");
  // (three each, so one's always folding her hands and another never does)
  while (stand.length > 3) stand.splice(Math.floor(r() * stand.length), 1);
  const x = r(), walk: Rest | null = o.brisk ? null : o.woman ? (x < 0.16 ? "clasp" : null) : x < (o.elder ? 0.6 : 0.09) ? "behind" : null;
  return {
    stoop: (o.elder ? 0.12 : 0) + about(0, 0.06), chin: about(o.elder ? -0.04 : 0, 0.06), drop: about(0.02, 0.06), wide: about(o.woman ? -0.03 : 0.03, 0.06),
    swing: [Math.max(0.35, even + odd), Math.max(0.35, even - odd)], roll: about(o.woman ? 0.012 : 0.02, 0.025), breath: about(0.25, 0.05), stand, walk,
  };
}

/** What `apply` is told of the moment. */
export interface Now {
  /** which way the body faces, radians */
  yaw: number;
  /** how fast they're going, m/s */
  v: number;
  /** how fast they're turning, radians/s (+ left) */
  turn: number;
  /** 0 … 1: how much of all this shows (none swimming, climbing, aiming, being hit) */
  on: number;
  /** the arms are wanted for something else */
  arms: boolean;
  /** too far off for a shoulder's rise or a finger's bend to be seen */
  far?: boolean;
}

/** a head turns this far from the way the body faces, and up and down, radians; past `BEHIND` it isn't tried */
const YAW = 1.25, UPWARD = 0.55, DOWNWARD = 0.6, BEHIND = 2.2;
/** who does how much of it: chest, neck, head */
const SHARE = [0.2, 0.3, 0.5] as const;
const IN = 0.7, LET_GO = 0.6;

const F = new THREE.Vector3(), L = new THREE.Vector3(), T = new THREE.Vector3(), P = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3(), E = new THREE.Vector3(), S = new THREE.Vector3();
const FING = new THREE.Vector3(), PALM = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), Q = new THREE.Quaternion(), QA = new THREE.Quaternion(), QB = new THREE.Quaternion(), M = new THREE.Matrix4();
const WAS = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()] as const;
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

interface Arm { clav: THREE.Object3D; upper: THREE.Object3D; lower: THREE.Object3D; hand: THREE.Object3D; fingers: THREE.Object3D[]; left: boolean }

export class Bearing {
  /** where they're looking just now, against the way they face (eased): + left, + up */
  lookYaw = 0;
  lookPitch = 0;
  private yawV = 0;
  private pitchV = 0;
  private wantYaw = 0;
  private wantPitch = 0;
  /** 0 … 1: out of breath */
  effort = 0;
  private lung: number;
  private lean = 0;
  private shows = 0;
  private armsOn = 1;
  private rest: Rest | null = null;
  private restT = 0;
  private restFor = 0;
  private restK = 0;
  /** a wrist held up to be read, a hand put to the head: looked at, or the head bowed to it */
  private bow = 0;
  /** a start: how much is left of it, and where it came from (a unit, world) */
  private jump = 0;
  private jumpT = 1;
  private readonly fromX = new THREE.Vector3();
  private from: THREE.Object3D | undefined;
  private back: THREE.Object3D[] = [];
  private arms: Arm[] = [];

  constructor(private readonly c: Character, public habit: Habit = PLAIN, phase = 0) { this.lung = phase * 6.28; }

  /** Look at a place in the world (`k` 0 … 1, how much), or (null) straight ahead. Say so every frame. */
  look(at: THREE.Vector3 | null, k: number, yaw: number): void {
    if (!at || k <= 0) { this.wantYaw = this.wantPitch = 0; return; }
    const p = this.c.root.position, y = p.y + 1.56 * this.c.scale;
    this.turnTo(Math.atan2(at.x - p.x, at.z - p.z) - yaw, Math.atan2(at.y - y, Math.max(0.3, Math.hypot(at.x - p.x, at.z - p.z))), k);
  }

  /** Look this far round (+ left) and up from straight ahead. */
  turnTo(yaw: number, pitch: number, k: number): void {
    yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    // (nobody screws their head round to what's behind them; and what has gone round there isn't swung to by the other shoulder)
    const off = Math.abs(yaw), fade = 1 - THREE.MathUtils.smoothstep(off, YAW + 0.35, BEHIND);
    this.wantYaw = THREE.MathUtils.clamp(yaw, -YAW, YAW) * k * fade;
    this.wantPitch = THREE.MathUtils.clamp(pitch, -DOWNWARD, UPWARD) * k * fade;
  }

  /** Made to jump by something at (x, z) from them (a horn, a car gone by too close): shoulders up, away from it; `k` 0 … 1, how badly. */
  startle(x: number, z: number, k: number): void {
    if (this.jumpT < 0.6) return;
    const d = Math.hypot(x, z) || 1;
    this.fromX.set(x / d, 0, z / d);
    this.jump = k; this.jumpT = 0;
    this.drop();
  }

  /** what the hands are at, if anything */
  get doing(): Rest | null { return this.rest; }
  /** Put the hands to something for `secs` (again: for longer). */
  hands(what: Rest, secs: number): void {
    if (this.rest === what) { this.restFor = Math.max(this.restFor, this.restT + secs); return; }
    if (this.rest) { this.drop(); return; }
    this.rest = what;
    this.restT = 0;
    this.restFor = Math.max(secs, IN + LET_GO + 0.2);
  }
  /** Let the hands go, from wherever they've got to. */
  drop(): void { if (this.rest && this.restFor - this.restT > LET_GO) this.restFor = this.restT + LET_GO; }
  /** Nothing of it left (knocked down, or gone). */
  reset(): void {
    this.lookYaw = this.lookPitch = this.yawV = this.pitchV = this.lean = this.shows = this.restK = this.bow = 0;
    this.rest = null;
    this.jump = 0;
  }

  private know(): boolean {
    const c = this.c, chest = c.bone("spine_03");
    if (chest && chest === this.from) return true;
    const at = ["spine_02", "spine_03", "neck_01", "Head"].map(n => c.bone(n));
    if (at.some(b => !b?.parent)) return false;
    this.back = at as THREE.Object3D[];
    this.arms = [];
    for (const s of ["l", "r"] as const) {
      const [clav, upper, lower, hand] = ["clavicle", "upperarm", "lowerarm", "hand"].map(n => c.bone(`${n}_${s}`));
      if (!clav || !upper || !lower || !hand) return false;
      const fingers: THREE.Object3D[] = [];
      for (const f of ["index", "middle", "ring", "pinky", "thumb"]) for (let j = 1; j <= 3; j++) { const b = c.bone(`${f}_0${j}_${s}`); if (b) fingers.push(b); }
      this.arms.push({ clav, upper, lower, hand, fingers, left: s === "l" });
    }
    this.from = chest;
    return true;
  }

  apply(dt: number, now: Now): void {
    if (!this.know()) return;
    const h = this.habit, s = this.c.scale, u = now.v / Math.max(0.3, s);
    // the eyes go first, and the head after them: a spring that never overshoots, the same at any frame rate
    // (made to jump: twice as fast)
    this.jumpT += dt;
    const w = this.jump > 0.05 && this.jumpT < 0.7 ? 14 : 7.5, k = Math.exp(-w * dt);
    let j = this.lookYaw - this.wantYaw, g = this.yawV + j * w;
    this.lookYaw = this.wantYaw + (j + g * dt) * k; this.yawV = (this.yawV - g * w * dt) * k;
    j = this.lookPitch - this.wantPitch; g = this.pitchV + j * w;
    this.lookPitch = this.wantPitch + (j + g * dt) * k; this.pitchV = (this.pitchV - g * w * dt) * k;
    this.shows += (now.on - this.shows) * (1 - Math.exp(-dt / 0.15));
    this.armsOn += ((now.arms ? 0 : 1) - this.armsOn) * (1 - Math.exp(-dt / 0.15));
    // out of breath a while after a run
    const hard = THREE.MathUtils.smoothstep(u, 2.6, 6);
    this.effort += (hard - this.effort) * (1 - Math.exp(-dt / (hard > this.effort ? 7 : 11)));
    this.lung += dt * 6.283 * h.breath * (1 + 1.5 * this.effort);
    // into a turn: what the speed and the turn ask for, as far as a person goes
    const want = THREE.MathUtils.clamp(now.v * now.turn / 9.8, -0.4, 0.4) * 0.55;
    this.lean += (want - this.lean) * (1 - Math.exp(-dt / 0.2));
    // up in a tenth of a second, and off it over most of one
    const shock = this.jump * ease(this.jumpT / 0.1) * Math.exp(-Math.max(0, this.jumpT - 0.12) / 0.32);
    if (this.jump && this.jumpT > 2) this.jump = 0;
    const on = this.shows;
    if (on < 0.004) return;

    const [low, chest, neck, head] = this.back as [THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D];
    F.set(Math.sin(now.yaw), 0, Math.cos(now.yaw));
    L.set(F.z, 0, -F.x);
    const walking = THREE.MathUtils.smoothstep(u, 0.25, 0.9), running = THREE.MathUtils.smoothstep(u, 2, 3.2);
    const air = Math.sin(this.lung), swell = (0.011 + 0.03 * this.effort) * air * (1 - 0.6 * running);
    // (over the foot that's down: the chest tips the way the forward arm says)
    low.updateWorldMatrix(true, false);
    put(chest);
    for (const a of this.arms) { put(a.clav); put(a.upper); put(a.lower); }
    const swayed = this.arms[0]!, other = this.arms[1]!;
    const fl = swingOf(swayed), fr = swingOf(other), step = walking * (1 - running) * h.roll * THREE.MathUtils.clamp((fl - fr) * 1.6, -1, 1);
    const up = -this.lookPitch, stoop = h.stoop * (1 - 0.7 * running) + this.effort * 0.05 * (1 - running) - shock * 0.2 * this.fromX.dot(F);
    const yawS = this.lookYaw, tip = -this.lean + shock * 0.22 * this.fromX.dot(L);
    this.twist(low, stoop * 0.5 - swell * 0.4, 0, tip * 0.5 + step * 0.5, on);
    put(chest);
    this.twist(chest, stoop * 0.5 - swell, yawS * SHARE[0], tip * 0.5 + step * 0.5, on);
    // (the head stays level over a back that leans, and turns into a bend ahead of the body)
    put(neck);
    this.twist(neck, (swell - stoop) * 0.6 + up * 0.4 + h.chin * 0.5 + this.bow * 0.4, yawS * SHARE[1] + this.lean * 0.5, -(tip + step) * 0.5, on);
    put(head);
    this.twist(head, (swell - stoop) * 0.4 + up * 0.6 + h.chin * 0.5 + this.bow * 0.6, yawS * SHARE[2] + this.lean * 0.7, -(tip + step) * 0.35, on);

    // ---- the arms
    const free = on * this.armsOn;
    if (this.rest) {
      this.restT += dt;
      if (this.restT >= this.restFor) this.rest = null;
    }
    this.restK = this.rest ? ease(this.restT / IN) * ease((this.restFor - this.restT) / LET_GO) : 0;
    const busy = this.restK * free;
    this.bow = 0;
    if (free < 0.004) return;
    for (let i = 0; i < 2; i++) {
      const a = this.arms[i]!, side = a.left ? 1 : -1, f = i ? fr : fl;
      put(a.clav);
      // (shoulders: up with a breath in, down with the years)
      if (!now.far) face(a.clav, QA.setFromAxisAngle(F, side * (swell * 1.1 - h.drop + shock * 0.3) * free).multiply(turned(a.clav, QB)));
      put(a.upper);
      if (now.far && busy < 0.004 && walking < 0.02) continue;
      const more = (h.swing[i]! - 1) * walking * (1 - 0.75 * running) * THREE.MathUtils.clamp(f, -0.7, 0.7), out = h.wide * (1 - running) + shock * 0.35;
      QA.setFromAxisAngle(L, -more * free).premultiply(Q.setFromAxisAngle(F, side * out * free));
      face(a.upper, QA.multiply(turned(a.upper, QB)));
      // hands hang half closed, not flat
      const loose = 0.16 * free * (1 - busy) * (1 - running);
      if (busy > 0.004) this.hold(a, this.rest!, busy, s);
      else if (loose > 0.01 && !now.far) curl(a.fingers, loose);
    }
  }

  /** Turn a joint: forward by `pitch`, round to the left by `yaw`, over to its right by `roll`, all in the world. */
  private twist(o: THREE.Object3D, pitch: number, yaw: number, roll: number, on: number): void {
    Q.setFromAxisAngle(L, pitch * on).multiply(QA.setFromAxisAngle(F, roll * on)).premultiply(QA.setFromAxisAngle(UP, yaw * on));
    face(o, Q.multiply(turned(o, QB)));
  }

  /** One arm at its rest, `k` of the way there from how it hangs. */
  private hold(a: Arm, what: Rest, k: number, s: number): void {
    const side = a.left ? 1 : -1, right = !a.left, chest = this.back[1]!, head = this.back[3]!, low = this.back[0]!, t = this.restT;
    let grip = 0.25;
    switch (what) {
      case "behind":
        // one hand holding the other, in the small of the back
        T.setFromMatrixPosition(low.matrixWorld).addScaledVector(F, (right ? -0.2 : -0.17) * s).addScaledVector(L, side * 0.055 * s).y -= (right ? 0.17 : 0.2) * s;
        P.copy(L).multiplyScalar(side).addScaledVector(F, -0.7).y = -0.25;
        FING.copy(L).multiplyScalar(-side).y = -0.55;
        PALM.copy(F).negate();
        grip = 0.45;
        break;
      case "clasp":
        T.setFromMatrixPosition(low.matrixWorld).addScaledVector(F, (right ? 0.255 : 0.225) * s).addScaledVector(L, side * 0.05 * s).y -= 0.12 * s;
        P.copy(L).multiplyScalar(side * 0.8).addScaledVector(F, -0.5).y = -0.8;
        FING.copy(L).multiplyScalar(-side).addScaledVector(F, 0.15).y = -0.35;
        PALM.copy(F).negate();
        grip = 0.35;
        break;
      case "hips":
        T.setFromMatrixPosition(low.matrixWorld).addScaledVector(L, side * 0.195 * s).addScaledVector(F, -0.01 * s).y -= 0.12 * s;
        P.copy(L).multiplyScalar(side).addScaledVector(F, -0.35);
        FING.copy(F).multiplyScalar(0.8).addScaledVector(L, -side * 0.35).y = -0.5;
        PALM.copy(L).multiplyScalar(-side);
        grip = 0.2;
        break;
      case "chin":
        if (right) {
          // (thinking it over: the other arm across, under this elbow)
          T.setFromMatrixPosition(head.matrixWorld).addScaledVector(F, 0.15 * s).addScaledVector(L, -0.055 * s).y -= 0.125 * s;
          P.copy(F).multiplyScalar(0.2).addScaledVector(L, -0.25).y = -1;
          FING.copy(UP).multiplyScalar(0.8).addScaledVector(L, 0.5).addScaledVector(F, -0.35);
          PALM.copy(F).negate().addScaledVector(L, 0.4);
          grip = 0.55;
        } else {
          T.setFromMatrixPosition(chest.matrixWorld).addScaledVector(F, 0.2 * s).addScaledVector(L, -0.04 * s).y -= 0.05 * s;
          P.copy(L).addScaledVector(F, -0.2).y = -0.7;
          FING.copy(L).negate().addScaledVector(F, 0.1);
          PALM.copy(F).negate();
        }
        this.bow = 0.08 * k;
        break;
      case "headdress": {
        // both hands up to the edges of the cloth beside the face, a tug at each, and it's straight
        const tug = Math.sin(Math.max(0, t - IN) * 5.2) * ease((t - IN) / 0.2);
        T.setFromMatrixPosition(head.matrixWorld).addScaledVector(L, side * 0.135 * s).addScaledVector(F, (0.085 + 0.02 * tug * side) * s).y += (0.045 - 0.03 * Math.max(0, tug)) * s;
        P.copy(L).multiplyScalar(side).addScaledVector(F, 0.45).y = -0.35;
        FING.copy(UP).addScaledVector(L, -side * 0.35).addScaledVector(F, -0.1);
        PALM.copy(L).multiplyScalar(-side).addScaledVector(F, -0.35);
        grip = 0.5;
        this.bow = 0.1 * k;
        break;
      }
      case "watch":
        if (right) return;
        // the left wrist up and turned over, and the head down to it
        T.setFromMatrixPosition(chest.matrixWorld).addScaledVector(F, 0.29 * s).addScaledVector(L, 0.03 * s).y -= 0.03 * s;
        P.copy(L).addScaledVector(F, 0.1).y = -0.6;
        FING.copy(L).negate().addScaledVector(F, 0.25);
        PALM.copy(UP).negate().addScaledVector(F, 0.45);
        this.bow = 0.38 * k;
        break;
    }
    WAS[0].copy(a.upper.quaternion); WAS[1].copy(a.lower.quaternion); WAS[2].copy(a.hand.quaternion);
    // shoulder, elbow, wrist: the elbow out along P
    A.setFromMatrixPosition(a.upper.matrixWorld);
    put(a.lower); put(a.hand);
    B.setFromMatrixPosition(a.lower.matrixWorld);
    C.setFromMatrixPosition(a.hand.matrixWorld);
    const la = A.distanceTo(B), lb = B.distanceTo(C);
    D.subVectors(T, A);
    const far = D.length(), d = THREE.MathUtils.clamp(far, Math.abs(la - lb) + 0.01, (la + lb) * 0.985);
    D.divideScalar(far || 1);
    P.addScaledVector(D, -P.dot(D)).normalize();
    const along = (la * la + d * d - lb * lb) / (2 * d);
    E.copy(A).addScaledVector(D, along).addScaledVector(P, Math.sqrt(Math.max(0, la * la - along * along)));
    this.point(a.upper, S.subVectors(B, A), E.sub(A));
    put(a.lower); put(a.hand);
    B.setFromMatrixPosition(a.lower.matrixWorld);
    C.setFromMatrixPosition(a.hand.matrixWorld);
    this.point(a.lower, S.subVectors(C, B), E.copy(A).addScaledVector(D, d).sub(B));
    // the hand: fingers (its y) that way, the palm (the left's x, the right's −x) that
    FING.normalize();
    PALM.addScaledVector(FING, -PALM.dot(FING)).normalize();
    if (right) PALM.negate();
    QA.setFromRotationMatrix(M.makeBasis(PALM, FING, S.crossVectors(PALM, FING)));
    // (some of the turn is the forearm's, rolling over: a wrist doesn't twist)
    turned(a.lower, QB);
    E.normalize();
    S.set(1, 0, 0).applyQuaternion(QB).addScaledVector(E, -S.dot(E));
    P.copy(PALM).addScaledVector(E, -PALM.dot(E));
    if (P.lengthSq() > 0.05 && S.lengthSq() > 0.05) {
      const roll = Math.atan2(D.crossVectors(S, P).dot(E), S.dot(P));
      face(a.lower, QB.premultiply(Q.setFromAxisAngle(E, THREE.MathUtils.clamp(roll, -1.5, 1.5) * 0.7)));
    }
    face(a.hand, QA);
    curl(a.fingers, grip * k);
    if (k < 0.999) {
      a.upper.quaternion.copy(WAS[0].slerp(a.upper.quaternion, k));
      a.lower.quaternion.copy(WAS[1].slerp(a.lower.quaternion, k));
      a.hand.quaternion.copy(WAS[2].slerp(a.hand.quaternion, k));
    }
  }

  /** Swing a bone so that what lay along `from` lies along `to`. */
  private point(o: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3): void {
    Q.setFromUnitVectors(from.normalize(), P0.copy(to).normalize());
    face(o, Q.multiply(turned(o, QB)));
  }
}
const P0 = new THREE.Vector3();

/** how far an arm is swung forward (+) or back of hanging straight, radians */
function swingOf(a: Arm): number {
  const u = a.upper.matrixWorld.elements, l = a.lower.matrixWorld.elements, x = l[12]! - u[12]!, y = l[13]! - u[13]!, z = l[14]! - u[14]!;
  return Math.atan2(x * F.x + z * F.z, Math.max(0.02, -y));
}

/** Close the fingers (three joints each, the thumb last) by `amount`: 0 as the clip has them … 1 a fist. */
function curl(fingers: readonly THREE.Object3D[], amount: number): void {
  for (let i = 0; i < fingers.length; i++) {
    const j = i % 3, far = (i >= 12 ? 0.35 : j === 0 ? 0.9 : j === 1 ? 1.2 : 0.75) * amount * (i < 3 ? 0.75 : 1) * 0.5;
    const q = fingers[i]!.quaternion, x = far, w = 1 - far * far / 2, { x: a, y: b, z: c, w: d } = q;
    // (q × a turn about its own x)
    q.set(a * w + d * x, b * w + c * x, c * w - b * x, d * w - a * x).normalize();
  }
}

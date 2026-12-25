import * as THREE from "three";
import { put, turned } from "../character/bones";
import type { Character } from "../character/Character";
import type { FootCarry } from "../animation/FootIK";
import { PLAIN_GAIT, type Gait } from "../character/gait";

/**
 * Somebody's own gait, laid over whatever clip is playing: the hips' bounce, sway, drop and turn, the
 * shoulders against them, the lean, the arms, and how the feet are carried.
 *
 * Where in the stride they are is read off the pose itself (which foot's ahead, which is off the ground),
 * not kept beside it, so it holds through any clip, blend, start or stop. The feet's places are taken
 * before the hips are touched and handed on to the foot placement (`FootHints.gait`), which puts them back:
 * a style never moves a foot that's down.
 *
 * Done for every person in sight, every frame: no allocation, and only the bones it turns are worked out.
 */

/** What `pose` is told of the moment. */
export interface GaitNow {
  /** which way the body faces, radians */
  yaw: number;
  /** how fast it goes, m/s */
  v: number;
  /** 0 … 1 how much of this shows */
  on: number;
  /** 0 … 1 the arms are free to swing */
  arms: number;
  /** × how much of the clip's stride the feet take (`StrideWarp.k`) */
  stride: number;
  /** × how much of their lean, chin and arms' set is there standing too, their bearing's (gait.ts `STOOD`): only the rest is put on here. None said: none */
  stood?: number;
}

const F = new THREE.Vector3(), L = new THREE.Vector3(), P = new THREE.Vector3(), D = new THREE.Vector3(), X = new THREE.Vector3();
const Q = new THREE.Quaternion();
const clamp = THREE.MathUtils.clamp, smoothstep = THREE.MathUtils.smoothstep;

/** radians further out the arms swing beside a robe, walking */
const ROBED = 0.05;

export class GaitLayer implements FootCarry {
  readonly feet: FootCarry["feet"] = [{ place: new THREE.Vector3(), turn: new THREE.Quaternion() }, { place: new THREE.Vector3(), turn: new THREE.Quaternion() }];
  up = 0;
  given = false;
  /** × how fast the stride should go just now (a limp hurries off the bad leg) */
  beat = 1;
  private from: THREE.Object3D | undefined;
  private at: THREE.Object3D[] = [];
  /** half a stride's reach, the hips' highest of late, the feet's lowest */
  private reach = 0.3;
  private top = NaN;
  private readonly rest = [Infinity, Infinity];
  private readonly restBall = [Infinity, Infinity];
  /** which foot stands (+1 left … −1 right), and which is ahead */
  private stands = 0;
  private ahead = 0;
  private fell = 9;
  private was = 0;
  private wasV = NaN;
  private push = 0;
  private arms = 1;
  private pace = 0;
  private shows = 0;

  constructor(private readonly c: Character, public gait: Gait = PLAIN_GAIT) {}

  /** Nothing kept (knocked down, set down somewhere else). */
  reset(): void {
    this.given = false;
    this.shows = this.up = this.stands = this.ahead = this.push = 0;
    this.beat = 1; this.fell = 9; this.wasV = NaN;
  }

  private know(): boolean {
    const c = this.c, pelvis = c.bone("pelvis");
    if (pelvis && pelvis === this.from) return true;
    const at = ["pelvis", "spine_01", "neck_01", "thigh_l", "calf_l", "foot_l", "ball_l", "thigh_r", "calf_r", "foot_r", "ball_r", "spine_02", "spine_03", "clavicle_l", "upperarm_l", "lowerarm_l", "clavicle_r", "upperarm_r", "lowerarm_r", "hand_l", "hand_r"].map(n => c.bone(n));
    if (at.some(b => !b?.parent)) return false;
    this.at = at as THREE.Object3D[];
    this.from = pelvis;
    this.rest[0] = this.rest[1] = this.restBall[0] = this.restBall[1] = Infinity;
    this.top = NaN;
    return true;
  }

  /** Once a frame, after the clips (and `tiltHips`), before the feet are placed. */
  pose(dt: number, now: GaitNow): void {
    this.given = false; this.up = 0; this.beat = 1;
    if (!this.know()) return;
    const s = this.c.scale, g = this.gait, u = (this.pace += (now.v / Math.max(0.3, s) - this.pace) * (1 - Math.exp(-dt / 0.08)));
    this.shows += (now.on - this.shows) * (1 - Math.exp(-dt / 0.15));
    this.arms += (now.arms - this.arms) * (1 - Math.exp(-dt / 0.15));
    // speeding up and slowing down
    if (dt > 0) {
      const a = Number.isNaN(this.wasV) ? 0 : clamp((now.v - this.wasV) / dt, -8, 8);
      this.push += (a - this.push) * (1 - Math.exp(-dt / 0.16));
      this.wasV = now.v;
    }
    const walking = smoothstep(u, 0.15, 0.75) * this.shows, running = smoothstep(u, 2, 3.2), lean = clamp(this.push * g.drive, -0.09, 0.12) * this.shows, rest = 1 - (now.stood ?? 0);
    if (walking < 0.004 && Math.abs(lean) < 0.002) return;

    const [pelvis, waist, neck] = this.at as [THREE.Object3D, THREE.Object3D, THREE.Object3D], body = this.c.body.position.y + this.c.root.position.y;
    F.set(Math.sin(now.yaw), 0, Math.cos(now.yaw));
    L.set(F.z, 0, -F.x);
    pelvis.updateWorldMatrix(true, false);
    for (let i = 3; i < 11; i++) put(this.at[i]!);

    // ---- where in the stride they are
    const l = this.at[5]!.matrixWorld.elements, r = this.at[9]!.matrixWorld.elements;
    const apart = (l[12]! - r[12]!) * F.x + (l[14]! - r[14]!) * F.z, most = 0.22 * s;
    this.reach = Math.max(most, Math.abs(apart), this.reach + (most - this.reach) * (1 - Math.exp(-dt / 1.2)));
    const soon = 1 - Math.exp(-dt / 0.03);
    this.ahead += (clamp(apart / this.reach, -1, 1) - this.ahead) * soon;
    this.stands += (clamp((r[13]! - l[13]!) / ((0.07 + 0.1 * running) * s), -1, 1) - this.stands) * soon;
    const fore = this.ahead, stands = this.stands;
    // (a foot's down when the other takes over)
    this.fell += dt;
    if (stands * this.was < 0 && Math.abs(stands) > 0.12) { this.fell = 0; this.was = stands; } else if (this.was === 0) this.was = stands;

    // ---- the feet: taken before the hips move, set wider, turned out, lifted less (or more)
    const less = ((g.lift - 1) * (1 - running) + (g.runLift - 1) * running) * walking;
    for (let i = 0; i < 2; i++) {
      const foot = this.at[i ? 9 : 5]!, ball = this.at[i ? 10 : 6]!, out = this.feet[i as 0 | 1], side = i ? -1 : 1;
      P.setFromMatrixPosition(foot.matrixWorld); D.setFromMatrixPosition(ball.matrixWorld).sub(P);
      P.y -= this.c.body.position.y;
      const by = P.y + D.y - this.c.root.position.y, y = P.y - this.c.root.position.y;
      this.rest[i] = Math.min(this.rest[i]! + 0.03 * dt, y); this.restBall[i] = Math.min(this.restBall[i]! + 0.03 * dt, by);
      // the ball's height and the foot's tilt, both that much nearer to flat on the ground (or further off it)
      if (Math.abs(less) > 0.01) {
        // (its tilt as the body goes, and about the body's side, the ball staying where it is over the ground. Not
        // by where its toes point over the ground: a foot hanging toe down points nowhere over the ground to speak
        // of, and one a little out of true was laid flat sideways, its ankle carried ten centimetres across,
        // through the other's)
        const fore = D.x * F.x + D.z * F.z, b0 = this.restBall[i]!, flat = Math.asin(clamp((b0 - this.rest[i]!) / (D.length() || 1), -1, 1)), tip = (Math.atan2(D.y, fore) - flat) * less;
        const c = Math.cos(tip), n = Math.sin(tip), k = fore - (fore * c - D.y * n);
        P.x += F.x * k; P.z += F.z * k;
        P.y += (by - b0) * less + D.y - (fore * n + D.y * c);
        X.copy(L).multiplyScalar(-tip);
      } else X.set(0, 0, 0);
      const apartBy = side * 0.5 * g.width * s * walking;
      out.place.set(P.x + L.x * apartBy, P.y, P.z + L.z * apartBy);
      X.y += side * g.toeOut * walking * (1 - 0.6 * running);
      turned(foot, out.turn).premultiply(small(X));
    }
    this.given = true;

    // ---- the hips
    const e = pelvis.matrixWorld.elements, h = e[13]! - body;
    this.top = Number.isNaN(this.top) ? h : Math.max(h, this.top + (h - this.top) * (1 - Math.exp(-dt / 1.5)));
    // how far a body comes down between one foot and the next goes by the square of the step: on two thirds of the
    // clip's stride its hips fell as far as on all of it, onto knees bent like somebody creeping. And more bounce is
    // deeper dips, never higher than the legs reach
    const far = now.stride * now.stride, keep = g.bounce * (far + (1 - far) * running), dips = (keep - 1) * (h - this.top);
    const bad = g.limp > 0 ? Math.max(0, g.limpSide ? -stands : stands) * g.limp : 0, t = this.fell / 0.055;
    const meant = bad * 0.022 * s + g.soft * s * (1 - 0.5 * running) + g.heavy * 0.016 * s * t * Math.exp(1 - t);
    const down = clamp(Math.min(0, dips) - meant, -0.07 * s, 0) * walking;
    this.up = clamp(dips, 0, 0.07 * s) * walking;
    this.beat = 1 + 0.16 * (g.limp > 0 ? (g.limpSide ? -stands : stands) * g.limp : 0) * walking * (1 - running);
    const over = g.sway * s * stands * walking * (1 - 0.7 * running), turn = -g.hipTurn * fore * walking, drop = (g.hipDrop * stands * (1 - 0.5 * running) + (g.limpSide ? -1 : 1) * bad * 0.03) * walking;
    // (in what it hangs from, whose size may not be 1)
    const m = pelvis.parent!.matrixWorld.elements, i2 = 1 / (m[0]! * m[0]! + m[1]! * m[1]! + m[2]! * m[2]!), mx = L.x * over, mz = L.z * over;
    pelvis.position.x += (m[0]! * mx + m[1]! * down + m[2]! * mz) * i2;
    pelvis.position.y += (m[4]! * mx + m[5]! * down + m[6]! * mz) * i2;
    pelvis.position.z += (m[8]! * mx + m[9]! * down + m[10]! * mz) * i2;
    this.turn(pelvis, 0, turn, drop);

    // ---- the back: the hips' turn and drop undone, the shoulders against them, and the lean
    put(waist);
    const pitch = (g.lean * rest * (1 - running) + g.runLean * running) * walking + lean;
    const round = -turn + g.shoulders * fore * walking * (1 - 0.35 * running), tip = -drop * 0.85 + (g.limpSide ? 1 : -1) * bad * 0.07 * walking;
    this.turn(waist, pitch, round, tip);
    const arms = this.arms * walking;
    // (the head stays level, and faces the way they go)
    put(this.at[11]!); put(this.at[12]!); put(neck);
    this.turn(neck, g.chin * rest * walking - pitch * 0.55, -round * 0.8, -tip * 0.7);

    // ---- the arms
    if (arms < 0.004) return;
    // (a robe swings wide of the hips: the hands go by outside it, however near the body they'd be held)
    const wide = this.c.robed ? g.wide + (Math.max(g.wide, 0) + ROBED - g.wide) * (1 - running) : g.wide;
    for (let i = 0; i < 2; i++) {
      const o = 13 + i * 3, upper = this.at[o + 1]!, fore2 = this.at[o + 2]!, side = i ? -1 : 1;
      put(this.at[o]!); put(upper); put(fore2);
      const a = upper.matrixWorld.elements, b = fore2.matrixWorld.elements, ax = b[12]! - a[12]!, az = b[14]! - a[14]!;
      // how far it's swung forward (+), and that much more of it or less
      const f = clamp(Math.atan2(ax * F.x + az * F.z, Math.max(0.05 * s, a[13]! - b[13]!)), -0.9, 0.9), swing = g.swing[i as 0 | 1] * (1 - running) + g.runSwing * running;
      this.turn(upper, (BACK * (1 - running) - (swing - 1) * f) * arms, 0, side * wide * rest * arms);
      const bend = ((g.elbow - LOOSE) * (1 - running) + g.runElbow * running) * (0.75 + 0.4 * f) * arms;
      if (Math.abs(bend) > 0.01) { put(fore2); this.fold(fore2, upper, this.at[19 + i]!, bend); }
    }
  }

  /** Turn a joint: forward by `pitch`, round to the left by `yaw`, over to its right by `roll`. */
  private turn(o: THREE.Object3D, pitch: number, yaw: number, roll: number): void {
    X.set(L.x * pitch + F.x * roll, yaw, L.z * pitch + F.z * roll);
    spin(o);
  }

  /** Bend an elbow `by` more: in the plane it's already bent in (nearly straight, forward), and never past straight. */
  private fold(lower: THREE.Object3D, upper: THREE.Object3D, hand: THREE.Object3D, by: number): void {
    put(hand);
    const a = upper.matrixWorld.elements, b = lower.matrixWorld.elements, c = hand.matrixWorld.elements;
    P.set(b[12]! - a[12]!, b[13]! - a[13]!, b[14]! - a[14]!).normalize();
    D.set(c[12]! - b[12]!, c[13]! - b[13]!, c[14]! - b[14]!).normalize();
    X.crossVectors(P, D);
    const bent = X.length();
    X.addScaledVector(L, -0.12).normalize().multiplyScalar(Math.max(by, -0.8 * bent));
    spin(lower);
  }
}
/** the sample walks with its arms held a little before it and bent, as if about to catch something: they hang back this much (radians), and this much straighter */
const BACK = 0.1, LOOSE = 0.12;

/** a small turn, `r` its axis times its angle (radians) */
function small(r: THREE.Vector3): THREE.Quaternion {
  const x = r.x / 2, y = r.y / 2, z = r.z / 2, w = 1 / Math.sqrt(1 + x * x + y * y + z * z);
  return Q.set(x * w, y * w, z * w, w);
}

/** Turn a joint in the world by X (axis times angle, small): done in what it hangs from, whose place is known, so nothing has to be read back out of a matrix. */
function spin(o: THREE.Object3D): void {
  const m = o.parent!.matrixWorld.elements, i = 0.5 / Math.sqrt(m[0]! * m[0]! + m[1]! * m[1]! + m[2]! * m[2]!);
  const x = (m[0]! * X.x + m[1]! * X.y + m[2]! * X.z) * i, y = (m[4]! * X.x + m[5]! * X.y + m[6]! * X.z) * i, z = (m[8]! * X.x + m[9]! * X.y + m[10]! * X.z) * i;
  const n = 1 / Math.sqrt(1 + x * x + y * y + z * z), q = o.quaternion, a = q.x, b = q.y, c = q.z, d = q.w;
  q.set((a + x * d + y * c - z * b) * n, (b + y * d + z * a - x * c) * n, (c + z * d + x * b - y * a) * n, (d - x * a - y * b - z * c) * n);
  put(o);
}

import * as THREE from "three";
import type { Character } from "../character/Character";

/**
 * Feet on the ground: after the animation has posed the body, each foot looks for the ground under
 * it. The hips lower to reach the lower foot, then each leg bends (two-bone IK: thigh and shin) so
 * its foot lands on the ground it's over, keeping the animation's lift during a step. Feet tilt to
 * match the slope. Works on stairs, kerbs and slopes.
 */

/** Where the ground is under a point: its height and which way it faces, or null for nothing. */
export type GroundProbe = (x: number, z: number, fromY: number, down: number) => { y: number; normal: THREE.Vector3 } | null;

export interface FootIKSettings {
  /** 0 off … 1 full */
  weight: number;
  /** how far the hips may drop to reach a lower foot, metres */
  maxDrop: number;
  /** how far a foot may be lifted onto higher ground, metres */
  maxLift: number;
  /** how much feet tilt to match the slope, 0 … 1 */
  tilt: number;
  /** foot locking: a foot that's down stays where it landed, 0 off … 1 full */
  lock: number;
  /** how far (m) the body may get from a locked foot before it lets go and steps */
  lockReach: number;
  /** a foot only locks when the animation moves it slower than this over the ground, m/s */
  lockSpeed: number;
  /** how long a catch-up step takes (standing, turning on the spot), seconds */
  stepTime: number;
}

/**
 * Stride warping (as Unreal's): each foot's path is scaled by `k` about the hips along the way the
 * body goes (`dx`, `dz`, a unit vector on the ground), then moved `shift` m along it. With the body's
 * root motion scaled by the same `k`, a planted foot still keeps pace with the ground, on a shorter
 * stride; `shift` sets where the stride sits under the hips. Shorter steps under hips still as low as
 * the long ones left them would be taken with the knees bent throughout: `rise`, if given, is how far
 * (m) the hips may come up to straighten the legs again, as far as the feet still reach.
 */
export interface StrideWarp { k: number; shift: number; dx: number; dz: number; rise?: number }

/** What the caller knows that helps the feet: which are down by the clip's own timings, and a stride warp. */
export interface FootHints {
  /** [left, right]: the clip has this foot on the ground (true) or off it (false); null: it doesn't say */
  contact?: readonly (boolean | null)[];
  stride?: StrideWarp | null;
}

export const FOOT_IK: FootIKSettings = { weight: 1, maxDrop: 0.35, maxLift: 0.45, tilt: 0.8, lock: 1, lockReach: 0.3, lockSpeed: 0.8, stepTime: 0.25 };

/** One foot's contact with the ground: down or not, and where it's locked. */
interface Plant {
  /** the lowest the animation puts this foot above the body's base (tracked), metres */
  rest: number;
  down: boolean;
  /** may lock again (after letting go because the body got too far, wait for the foot to lift) */
  armed: boolean;
  /** where it's locked (x, ground y, z), while locked or letting go */
  at: THREE.Vector3 | null;
  /** 0 … 1: how much it's held at `at` */
  hold: number;
  /** where the foot ended up last frame, for measuring slide */
  last: THREE.Vector3 | null;
  /** the lowest the animation puts the ball of this foot above the body's base (tracked), metres */
  restBall: number;
  /** which part of the foot is on the ground: the heel (ankle) or the ball (heel raised, as in a sprint) */
  on: "heel" | "ball";
  /** which part `at` holds */
  atOn: "heel" | "ball";
  /** where the animation put the ankle and the ball last frame, to know how fast they move over the ground */
  anim: THREE.Vector3 | null;
  animBall: THREE.Vector3 | null;
  /** how fast the animation moves the ankle and the ball over the ground, m/s (smoothed) */
  animSpeed: number;
  ballSpeed: number;
  /** the ankle and the ball as the animation has them this frame */
  ankleNow: THREE.Vector3;
  ballNow: THREE.Vector3;
  /** a step to catch up with the body: where from, and how far through it (0 … 1), or null */
  step: { from: THREE.Vector3; t: number } | null;
  /** seconds a held foot has been a little off where the animation wants it, standing */
  settle: number;
}

interface Leg { thigh: THREE.Bone; calf: THREE.Bone; foot: THREE.Bone; ball?: THREE.Bone }

const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), T = new THREE.Vector3();
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), axis = new THREE.Vector3();
/** how far out a knee may point when its foot is placed (see solveTwoBone) */
export const KNEE_SPREAD = 0.35;
const u = new THREE.Vector3(), pole = new THREE.Vector3(), ahead = new THREE.Vector3();
const q = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const SIDE = new THREE.Vector3();

export class FootIK {
  /** the hips' drop being applied, metres (smoothed) */
  drop = 0;
  /** and how far they've come up over a shortened stride, m (smoothed) */
  rise = 0;
  /** what the feet found last frame, for the physics view */
  readonly contacts: { foot: THREE.Vector3; ground: THREE.Vector3 | null; target: THREE.Vector3 | null }[] = [
    { foot: new THREE.Vector3(), ground: null, target: null }, { foot: new THREE.Vector3(), ground: null, target: null },
  ];

  /**
   * How fast feet that are down slide over the ground, m/s (smoothed): 0 is perfect contact. The
   * readout shows it so sliding can be measured, not guessed.
   */
  slide = 0;
  /** this frame's slide (unsmoothed), and how many times a locked foot has had to let go */
  slideNow = 0;
  /** each foot's slide this frame, m/s (0 when it's in the air) */
  readonly slideFeet = [0, 0];
  /** which part of each foot the slide was measured on last frame (a roll from heel to ball moves the point measured: start again rather than count the jump) */
  private readonly lastOn: ("heel" | "ball")[] = ["heel", "heel"];
  letGo = 0;
  private readonly plants: Plant[] = [0, 1].map((): Plant => ({
    rest: 1, restBall: 1, on: "heel", atOn: "heel", down: false, armed: true, at: null, hold: 0, last: null, settle: 0,
    anim: null, animBall: null, animSpeed: 0, ballSpeed: 0, ankleNow: new THREE.Vector3(), ballNow: new THREE.Vector3(), step: null,
  }));

  /** Forget where the feet are planted (after a teleport). */
  release(): void {
    for (const p of this.plants) { p.at = null; p.hold = 0; p.down = false; p.last = null; p.anim = null; p.animBall = null; p.animSpeed = 0; p.ballSpeed = 0; p.step = null; p.on = p.atOn = "heel"; }
    this.rootPrev = null; this.rootSpeed = 0;
  }

  /** where the body was last frame, and how fast it moves over the ground (m/s, smoothed) */
  private rootPrev: THREE.Vector3 | null = null;
  private rootSpeed = 0;
  /** how slowly a foot must move over the ground this frame to count as still, m/s */
  private still = 0.8;

  /** the leg bones' rotations as the animation left them, before this frame's IK */
  private readonly saved = new Map<THREE.Bone, THREE.Quaternion>();

  constructor(private readonly c: Character) {}

  /**
   * Put the legs back as the animation posed them. Call before updating the animation: three.js's
   * mixer only writes a bone when its animated value changes, so without this a still pose (paused,
   * or a bone the clip holds still) would keep last frame's IK and bend further every frame.
   */
  undo(): void {
    for (const [bone, q] of this.saved) bone.quaternion.copy(q);
    this.saved.clear();
  }

  private legs(): Leg[] | null {
    const get = (n: string) => this.c.bone(n);
    const out: Leg[] = [];
    for (const s of ["l", "r"]) {
      const thigh = get(`thigh_${s}`), calf = get(`calf_${s}`), foot = get(`foot_${s}`);
      if (!thigh || !calf || !foot) return null;
      out.push({ thigh, calf, foot, ball: get(`ball_${s}`) });
    }
    return out;
  }

  /**
   * Plant the feet. `weight` fades it in and out (0 in the air); `dt` smooths the hips.
   * Call after the animation and the root's position are set for this frame.
   */
  apply(ground: GroundProbe, weight: number, dt: number, s: FootIKSettings = FOOT_IK, hints?: FootHints): void {
    const legs = this.legs();
    const w = weight * s.weight;
    const root = this.c.root;
    const body = this.c.body;
    if (!legs) return;
    // the legs as the animation posed them, for `undo`
    for (const leg of legs) for (const b of [leg.thigh, leg.calf, leg.foot]) if (!this.saved.has(b)) this.saved.set(b, b.quaternion.clone());
    // find the ground under each foot as the animation placed it (with the hips not yet lowered)
    body.position.y = 0;
    root.updateMatrixWorld(true);
    // a shorter stride, under the hips: from here on that's "the animation"
    if (hints?.stride && w > 0.001) this.warp(legs, hints.stride, w);
    const told = [hints?.contact?.[0] ?? null, hints?.contact?.[1] ?? null];
    const rootY = root.position.y;
    if (this.rootPrev && dt > 0) {
      const v = Math.hypot(root.position.x - this.rootPrev.x, root.position.z - this.rootPrev.z) / dt;
      this.rootSpeed += (v - this.rootSpeed) * (1 - Math.exp(-dt / 0.1));
    }
    this.rootPrev = (this.rootPrev ?? new THREE.Vector3()).copy(root.position);
    const found = legs.map((leg, i) => {
      leg.foot.getWorldPosition(C);
      this.contacts[i]!.foot.copy(C);
      const p = this.plants[i]!;
      if (p.anim && dt > 0) {
        const v = Math.hypot(C.x - p.anim.x, C.z - p.anim.z) / dt;
        p.animSpeed += (v - p.animSpeed) * (1 - Math.exp(-dt / 0.03));
      }
      p.anim = (p.anim ?? new THREE.Vector3()).copy(C);
      p.ankleNow.copy(C);
      // the ball of the foot (where a sprint lands); without that bone, the ankle stands in
      if (leg.ball) leg.ball.getWorldPosition(p.ballNow); else p.ballNow.copy(C);
      if (p.animBall && dt > 0) {
        const v = Math.hypot(p.ballNow.x - p.animBall.x, p.ballNow.z - p.animBall.z) / dt;
        p.ballSpeed += (v - p.ballSpeed) * (1 - Math.exp(-dt / 0.03));
      }
      p.animBall = (p.animBall ?? new THREE.Vector3()).copy(p.ballNow);
      const hit = w > 0.001 ? ground(C.x, C.z, rootY + s.maxLift + 0.1, s.maxLift + s.maxDrop + 0.3) : null;
      this.contacts[i]!.ground = hit ? new THREE.Vector3(C.x, hit.y, C.z) : null;
      return hit;
    });
    // how far each foot's ground is above (+) or below (-) where the body stands
    const offs = found.map(h => (h ? THREE.MathUtils.clamp(h.y - rootY, -s.maxDrop, s.maxLift) : 0));
    // only a foot that's down pulls the hips down to reach its ground (not one swinging through)
    const lifts = this.contacts.map(k => k.foot.y - rootY);
    const lowest = Math.min(...lifts);
    const planted = lifts.map(l => THREE.MathUtils.clamp(1 - (l - lowest) / 0.12, 0, 1));
    const wantDrop = Math.min(0, ...offs.map((o, i) => o * planted[i]!)) * w;
    this.drop += (wantDrop - this.drop) * (1 - Math.exp(-dt / 0.06));
    const wantRise = hints?.stride?.rise && wantDrop > -0.02 ? this.room(legs, hints.stride.rise, planted, this.rootSpeed < 0.25) * w : 0;
    this.rise += (wantRise - this.rise) * (1 - Math.exp(-dt / (wantRise < this.rise ? 0.05 : 0.08)));
    body.position.y = this.drop + this.rise;
    // is each foot down? (near the lowest the animation puts it, with a little hysteresis)
    const k = this.c.scale;
    // how slowly a foot must move over the ground to count as down: a running clip's planted foot
    // still creeps a little, so the faster the body goes the more is allowed
    const still = Math.max(s.lockSpeed, 0.3 * this.rootSpeed);
    this.still = still;
    lifts.forEach((l, i) => {
      const p = this.plants[i]!;
      // (the lowest the animation puts the foot while it's standing on something: a jump's clips carry
      // the feet far below the root in the air, which would leave this too low for seconds after)
      const lb = p.ballNow.y - rootY;
      if (w > 0.5) {
        p.rest = Math.min(p.rest + 0.03 * dt, l);
        p.restBall = Math.min(p.restBall + 0.03 * dt, lb);
      }
      // the heel or the ball: whichever is nearer its lowest (a sprint runs on the balls of the feet,
      // a walk lands on the heel and rolls onto the ball)
      const heel = l - p.rest, ball = lb - p.restBall;
      p.on = p.on === "heel" ? (ball < heel - 0.015 * k ? "ball" : "heel") : (heel < ball - 0.015 * k ? "heel" : "ball");
      const low = Math.min(heel, ball);
      const speed = p.on === "ball" ? p.ballSpeed : p.animSpeed;
      const was = p.down;
      // down = low AND (nearly) still over the ground: a foot swinging low through a step isn't down
      // down = low AND (nearly) still over the ground: a foot swinging low through a step isn't down
      // once held, a foot stays down until the animation lifts it (or it's out of reach, below): a
      // clip changing or speeding up under a planted foot mustn't drag it, as setting off from standing
      // the clip saying which feet are down is better than guessing from how low and still they are
      // (it's how the recording was marked up): a foot it has down is down unless it's well off the ground
      const hint = told[i];
      if (hint !== null) p.down = w > 0.5 && hint && low < 0.12 * k;
      else p.down = w > 0.5 && (was ? low < 0.06 * k && (p.at !== null || speed < 2 * still) : low < 0.03 * k && speed < still);
      // ready to lock again once it's lifted, or has fully let go and the animation holds it still
      if (!p.down || (p.hold <= 0 && speed < 0.5 * s.lockSpeed)) p.armed = true;
    });
    this.slideNow = 0;
    if (w <= 0.001) { this.release(); return; }
    root.updateMatrixWorld(true);
    const left = new THREE.Vector3(1, 0, 0).applyQuaternion(root.quaternion);

    legs.forEach((leg, i) => {
      const hit = found[i];
      this.contacts[i]!.target = null;
      if (!hit) return;
      // keep the foot's height above the ground from the animation (a step's lift), over the new ground
      leg.foot.getWorldPosition(C);
      const lift = C.y - this.drop - this.rise - rootY;
      const targetY = rootY + offs[i]! + lift;
      T.set(C.x, C.y + (targetY - C.y) * w, C.z);
      // foot locking: a foot that's down stays where it touched down until the animation lifts it.
      // It only locks once the animation has the foot (nearly) still over the ground, so a fast foot
      // isn't caught mid-swing.
      const p = this.plants[i]!;
      const reach = s.lockReach * k;
      // from the part of the foot that's down to the ankle, as the animation has it (rolls with the foot)
      const toAnkle = (on: "heel" | "ball") => (on === "ball" ? v1.subVectors(p.ankleNow, p.ballNow) : v1.set(0, 0, 0));
      const contactNow = p.on === "ball" ? p.ballNow : p.ankleNow;
      const speed = p.on === "ball" ? p.ballSpeed : p.animSpeed;
      const locking = p.down && p.armed && s.lock > 0 && (p.at !== null || speed < this.still || told[i] !== null);
      if (locking && !p.at) { p.at = new THREE.Vector3(contactNow.x, hit.y, contactNow.z); p.atOn = p.on; }
      // a held foot stays where it is across the ground, but always on the ground under it now (a
      // lock taken while the body was still settling, e.g. at a spawn, must not hold the foot up)
      if (p.at) p.at.y = hit.y;
      // the foot rolled from heel to ball (or back) while held: hold the other part, where it is now
      if (p.at && p.atOn !== p.on) {
        const a = toAnkle(p.atOn);
        const ax = p.at.x + a.x, az = p.at.z + a.z;
        const b = toAnkle(p.on);
        p.at.x = ax - b.x;
        p.at.z = az - b.z;
        p.atOn = p.on;
      }
      p.hold = THREE.MathUtils.clamp(p.hold + (locking ? dt / 0.04 : -dt / 0.12), 0, 1);
      if (p.at && !p.step) {
        const far = Math.hypot(p.at.x - contactNow.x, p.at.z - contactNow.z);
        // the other foot is stepping: hold on a little longer, so only one foot is off at a time
        const other = this.plants[1 - i]!;
        // standing, a held foot a little way off where the animation (or the stance) wants it: after
        // a moment, a small step puts it there, as a person settles their feet after stopping
        p.settle = this.rootSpeed < 0.3 && far > 0.06 * k ? p.settle + dt : 0;
        const settle = p.settle > 0.25 && !other.step && (other.settle <= p.settle || other.at === null);
        if (p.armed && (far > reach * (other.step ? 1.6 : 1) || settle)) {
          p.settle = 0;
          this.letGo++;
          if (p.down && this.rootSpeed < 0.6) {
            // standing or turning on the spot: the body has moved away from this foot, so take a step
            // to catch up (lift, swing, put down again) rather than sliding it over the ground
            const a = toAnkle(p.atOn);
            p.step = { from: new THREE.Vector3(p.at.x + a.x, p.at.y, p.at.z + a.z), t: 0 };
          } else {
            // moving: let go and the next step plants it again
            p.armed = false;
            p.hold = Math.min(p.hold, 0.999);
          }
        }
      }
      if (p.step && this.rootSpeed > 0.25) {
        // setting off in the middle of a settling step: drop it, and let the foot go to the animation's
        // step (from where it is, in the air) rather than finish a little step along the ground
        const st = p.step, e0 = st.t * st.t * (3 - 2 * st.t);
        const a = toAnkle(p.on);
        p.at = new THREE.Vector3(st.from.x + (T.x - st.from.x) * e0 - a.x, hit.y, st.from.z + (T.z - st.from.z) * e0 - a.z);
        p.atOn = p.on;
        p.step = null;
        p.armed = false;
        p.down = false;
        p.hold = Math.min(p.hold, 0.999);
      }
      if (p.step) {
        // a quick step: the foot rises and swings from where it was to where the animation has it
        const st = p.step;
        st.t = Math.min(1, st.t + dt / Math.max(0.05, s.stepTime));
        const e = st.t * st.t * (3 - 2 * st.t);
        T.x = st.from.x + (T.x - st.from.x) * e;
        T.z = st.from.z + (T.z - st.from.z) * e;
        T.y = st.from.y + (hit.y - st.from.y) * e + (targetY - rootY - offs[i]!) + Math.sin(Math.PI * st.t) * 0.08 * k;
        if (st.t >= 1) {
          // put it down: locked again where it landed
          const a = toAnkle(p.on);
          p.at = new THREE.Vector3(T.x - a.x, hit.y, T.z - a.z);
          p.atOn = p.on;
          p.hold = 1;
          p.step = null;
        }
      } else if (p.at) {
        const h = p.hold * s.lock;
        const a = toAnkle(p.atOn);
        T.x += (p.at.x + a.x - T.x) * h;
        T.z += (p.at.z + a.z - T.z) * h;
        T.y += (p.at.y + (targetY - rootY - offs[i]!) - T.y) * h;
        if (p.hold <= 0) p.at = null;
      }
      this.contacts[i]!.target = T.clone();
      leg.foot.getWorldQuaternion(qb);
      solveTwoBone(leg, T, left, KNEE_SPREAD);
      // the foot keeps its animated turn, tilted to match the slope
      qa.setFromUnitVectors(UP, hit.normal);
      q.identity().slerp(qa, s.tilt * w);
      setWorldQuaternion(leg.foot, q.multiply(qb));
      // measure how fast a foot that's down moves over the ground (the part of it that's down)
      if (p.on === "ball" && leg.ball) leg.ball.getWorldPosition(C); else leg.foot.getWorldPosition(C);
      this.slideFeet[i] = 0;
      const planted = p.down && !p.step;
      if (this.lastOn[i] !== p.on) p.last = null;
      this.lastOn[i] = p.on;
      if (planted && p.last && dt > 0) {
        const v = Math.hypot(C.x - p.last.x, C.z - p.last.z) / dt;
        this.slideFeet[i] = v;
        this.slideNow = Math.max(this.slideNow, v);
      }
      p.last = planted ? (p.last ?? new THREE.Vector3()).copy(C) : null;
    });
    this.slide += (this.slideNow - this.slide) * (1 - Math.exp(-dt / 0.5));
  }

  /** How far the hips can come up (m, up to `most`) with each foot still in easy reach: the one that's down with its knee a touch bent (standing, hardly). */
  private room(legs: Leg[], most: number, planted: number[], standing: boolean): number {
    let up = most;
    legs.forEach((leg, i) => {
      leg.thigh.getWorldPosition(A);
      leg.calf.getWorldPosition(B);
      leg.foot.getWorldPosition(C);
      const full = (A.distanceTo(B) + B.distanceTo(C)) * (planted[i]! > 0.5 && !standing ? 0.99 : 0.997), flat = (A.x - C.x) ** 2 + (A.z - C.z) ** 2;
      up = Math.min(up, Math.sqrt(Math.max(0, full * full - flat)) - (A.y - C.y));
    });
    return Math.max(0, up);
  }

  /** Stride warping: each foot moved along the way the body goes (see StrideWarp), its turn kept. */
  private warp(legs: Leg[], st: StrideWarp, w: number): void {
    const k = 1 + (st.k - 1) * w, shift = st.shift * w;
    if (Math.abs(k - 1) < 1e-3 && Math.abs(shift) < 1e-4) return;
    const root = this.c.root;
    legs[0]!.thigh.getWorldPosition(A);
    legs[1]!.thigh.getWorldPosition(B);
    const hx = (A.x + B.x) / 2, hz = (A.z + B.z) / 2;
    SIDE.set(1, 0, 0).applyQuaternion(root.quaternion);
    for (const leg of legs) {
      leg.foot.getWorldPosition(C);
      const d = (k - 1) * ((C.x - hx) * st.dx + (C.z - hz) * st.dz) + shift;
      T.set(C.x + st.dx * d, C.y, C.z + st.dz * d);
      leg.foot.getWorldQuaternion(qb);
      solveTwoBone(leg, T, SIDE, KNEE_SPREAD);
      setWorldQuaternion(leg.foot, qb);
    }
  }
}

/**
 * Bend thigh and shin so the foot reaches `target` (as near as it can). `left` is the body's left in
 * the world.
 *
 * The knee keeps pointing where the animation had it (a little ahead of the hip-to-foot line, the
 * way a knee bends), and straight ahead when the animated leg is straight. Without that, a nearly
 * straight leg has no bend of its own to go by: the knee's way out came from rounding noise and
 * the shortest swing of the hip, so it splayed sideways and flicked from frame to frame.
 *
 * `spread` (radians) is how far to either side of straight ahead the knee may point: a leg's swing in
 * the clips has its knee nearly straight and turned well out, and bent further (to place the foot)
 * the knee would flare out with it. Arms leave it out: an elbow points where the animation has it.
 */
export function solveTwoBone(leg: { thigh: THREE.Object3D; calf: THREE.Object3D; foot: THREE.Object3D }, target: THREE.Vector3, left: THREE.Vector3, spread = Infinity): void {
  leg.thigh.getWorldPosition(A);
  leg.calf.getWorldPosition(B);
  leg.foot.getWorldPosition(C);
  const la = A.distanceTo(B), lb = B.distanceTo(C);
  // where the knee points: the animation's, off the hip-to-foot line; straight ahead when that's tiny
  u.subVectors(C, A).normalize();
  pole.subVectors(B, A);
  pole.addScaledVector(u, -pole.dot(u));
  ahead.crossVectors(left, u).negate();
  ahead.addScaledVector(u, -ahead.dot(u)).normalize();
  const off = pole.length() / Math.max(1e-6, la + lb);
  // (a limb clearly bent the other way, an elbow say, keeps its own bend)
  const own = pole.dot(ahead) > 0 ? THREE.MathUtils.smoothstep(off, 0.015, 0.06) : off > 0.06 ? 1 : 0;
  if (own > 0) pole.normalize().multiplyScalar(own).addScaledVector(ahead, 1 - own).normalize();
  else pole.copy(ahead);
  if (spread < Math.PI / 2) {
    // no further out (or in) than `spread` either side of ahead
    const fwd = pole.dot(ahead), most = Math.max(0, fwd) * Math.tan(spread);
    v1.copy(pole).addScaledVector(ahead, -fwd);
    const out = v1.length();
    if (fwd <= 0) pole.copy(ahead);
    else if (out > most) pole.copy(ahead).multiplyScalar(fwd).addScaledVector(v1, most / out).normalize();
  }
  const dist = THREE.MathUtils.clamp(A.distanceTo(target), Math.abs(la - lb) + 1e-3, (la + lb) * 0.999);
  // 1. the knee: change its angle so hip-to-foot is the distance needed, bending in the knee's plane
  v1.subVectors(A, B).normalize();
  v2.subVectors(C, B).normalize();
  const cur = Math.acos(THREE.MathUtils.clamp(v1.dot(v2), -1, 1));
  const want = Math.acos(THREE.MathUtils.clamp((la * la + lb * lb - dist * dist) / (2 * la * lb), -1, 1));
  // turning the shin around the knee's axis (pole × hip-to-foot: the body's left, for a knee bent
  // forward) by +d moves the foot towards the hip, closing the knee by d
  axis.crossVectors(pole, u).normalize();
  rotateWorld(leg.calf, axis, -(want - cur));
  // 2. the hip: swing the leg so the foot points at the target
  leg.foot.getWorldPosition(C);
  v1.subVectors(C, A).normalize();
  v2.subVectors(target, A).normalize();
  q.setFromUnitVectors(v1, v2);
  leg.thigh.getWorldQuaternion(qa);
  setWorldQuaternion(leg.thigh, q.multiply(qa));
  // 3. and turn it about the hip-to-foot line (the foot stays put) so the knee points as it should
  leg.calf.getWorldPosition(B);
  leg.foot.getWorldPosition(C);
  u.subVectors(C, A).normalize();
  v1.subVectors(B, A);
  v1.addScaledVector(u, -v1.dot(u));
  v2.copy(pole).addScaledVector(u, -pole.dot(u));
  if (v1.lengthSq() < 1e-10 || v2.lengthSq() < 1e-10) return;
  v1.normalize(); v2.normalize();
  const twist = Math.atan2(axis.crossVectors(v1, v2).dot(u), v1.dot(v2));
  if (Math.abs(twist) > 1e-4) rotateWorld(leg.thigh, u, twist);
}

/** Turn a bone by `angle` around a world-space axis. */
function rotateWorld(bone: THREE.Object3D, ax: THREE.Vector3, angle: number): void {
  const r = new THREE.Quaternion().setFromAxisAngle(ax, angle);
  const w = bone.getWorldQuaternion(new THREE.Quaternion());
  setWorldQuaternion(bone, r.multiply(w));
}

/** Give a bone this world-space rotation, and bring its children along. */
function setWorldQuaternion(bone: THREE.Object3D, world: THREE.Quaternion): void {
  const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(parent.invert().multiply(world));
  bone.updateMatrixWorld(true);
}

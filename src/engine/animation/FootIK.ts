import * as THREE from "three";
import { put, turned } from "../character/bones";
import type { Character } from "../character/Character";

/** (√(x² + z²): Math.hypot minds overflow, and leaves a boxed number behind it every time) */
const flat = (x: number, z: number): number => Math.sqrt(x * x + z * z);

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
  /** how somebody carries their feet (their own gait): in place of where the posed legs have them */
  carry?: FootCarry;
  /** a wall before them, that no toe goes into (see motion/WallAhead) */
  wall?: { x: number; z: number; at: number } | null;
}
export interface FootCarry {
  /** is there anything in it this frame */
  given: boolean;
  /** each foot (left, right): where its ankle goes, in the world (the body's own drop left out), and how it's turned */
  readonly feet: readonly [{ place: THREE.Vector3; turn: THREE.Quaternion }, { place: THREE.Vector3; turn: THREE.Quaternion }];
  /** how much higher (m) than the clip the hips are meant to be, as far as the legs reach */
  up: number;
}
const AS_IS: StrideWarp = { k: 1, shift: 0, dx: 0, dz: 1 };

export const FOOT_IK: FootIKSettings = { weight: 1, maxDrop: 0.35, maxLift: 0.45, tilt: 0.8, lock: 1, lockReach: 0.3, lockSpeed: 0.8, stepTime: 0.25 };

/** the end of a shoe past the ball of the foot, m */
const TIP = 0.075;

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
  /** how far off the animation holding it had it (x, z), m: let go, that's what fades */
  offX: number;
  offZ: number;
  /** letting go: the foot goes with the animation again, that much off it */
  loose: boolean;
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
  /** and just this frame */
  animNow: number;
  ballFast: number;
  /** the ankle and the ball as the animation has them this frame */
  ankleNow: THREE.Vector3;
  ballNow: THREE.Vector3;
  /** a step to catch up with the body: where from, and how far through it (0 … 1), or null */
  step: { from: THREE.Vector3; t: number } | null;
  /** seconds a held foot has been a little off where the animation wants it, standing */
  settle: number;
  /** it has been well off the ground since it was last down: the next touch is a landing */
  flown: boolean;
  /** seconds it's been held down before the clip's marks say so, or after they stop */
  extra: number;
  /** how far (m) the animation has it above the ground, and how much of that is taken away while it's down (0 … 1) */
  low: number;
  sink: number;
  /** is it on its way down to the ground (0 … 1, eased) */
  fall: number;
  /** how much (m) it's lifted to swing clear of the ground (eased) */
  clear: number;
  /** the ground that was under it, and where; and how far (m) the foot still is off a step in the ground it came over, and how fast that's going */
  groundY: number;
  overX: number;
  overZ: number;
  hop: number;
  hopV: number;
  /** how long (s) before it starts down off the edge it's coming to */
  wait: number;
  /** how fast the animation has it going over the ground, m/s (smoothed) */
  goX: number;
  goZ: number;
  /** how far (m) it's drawn back out of a wall (eased) */
  backX: number;
  backZ: number;
  /** seconds since it was last near its lowest, and the lowest it (and its ball) has been since */
  away: number;
  least: number;
  leastBall: number;
  /** which way its toes pointed over the ground when it was put down (radians, and whether that's being kept), and
   * how far round (about upright) it's turned back to point there still: `base` is what it was turned by when it
   * was put down */
  faced: number;
  headed: number;
  kept: boolean;
  base: number;
  turn: number;
}

export interface Leg { thigh: THREE.Bone; calf: THREE.Bone; foot: THREE.Bone; ball?: THREE.Bone }

const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), T = new THREE.Vector3();
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), axis = new THREE.Vector3();
/** how far out a knee may point when its foot is placed (see solveTwoBone) */
export const KNEE_SPREAD = 0.35;
/** how far a knee bends, at the most (radians) */
const KNEE_MOST = 2.5;
/** how much of its length a leg reaches before it starts to ease (see bend) */
const SOFT = 0.985;
/** how far over the ground a foot swings through, m */
const CLEAR = 0.032;
/** how far (m) off the ground a foot is kept while it's still going over it: it lands once it's (nearly) stopped */
const SKIM = 0.02;
/** how soon a foot is up on a step it came over the edge of (or down off it), 1/s */
const HOP = 45;
/** how far ahead (s) a foot that's swinging looks for the ground it'll be over */
const LEAD = 0.05;
/** how far round (radians) a foot that's down is turned back to go on facing the way it was put down */
const KEEP = 0.6;
const u = new THREE.Vector3(), pole = new THREE.Vector3(), ahead = new THREE.Vector3(), bow = new THREE.Vector3();
const q = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const SIDE = new THREE.Vector3(), LEFT = new THREE.Vector3();
/** a joint where it is now, as last worked out */
const at = (o: THREE.Object3D, out: THREE.Vector3) => out.setFromMatrixPosition(o.matrixWorld);

const ease = (t: number) => t * t * (3 - 2 * t);
/** how high a catching-up step has the foot, `t` through it: up gently and down gently (off at a metre a second at once, the knee gave 12 degrees in a frame) */
const stepUp = (t: number) => 0.08 * Math.sin(Math.PI * t) ** 2;

export class FootIK {
  /** the hips' drop being applied, metres (smoothed) */
  drop = 0;
  /** and how far they've come up over a shortened stride, m (smoothed) */
  rise = 0;
  private slow = 0;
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
    rest: 1, restBall: 1, on: "heel", atOn: "heel", down: false, armed: true, at: null, hold: 0, offX: 0, offZ: 0, loose: false, last: null, settle: 0,
    anim: null, animBall: null, animSpeed: 0, ballSpeed: 0, animNow: 9, ballFast: 9, ankleNow: new THREE.Vector3(), ballNow: new THREE.Vector3(), step: null, flown: false, extra: 0, low: 0, sink: 0, fall: 0, clear: 0, groundY: NaN, overX: 0, overZ: 0, hop: 0, hopV: 0, wait: 0, goX: 0, goZ: 0, backX: 0, backZ: 0, away: 0, least: Infinity, leastBall: Infinity, faced: 0, headed: 0, kept: false, base: 0, turn: 0,
  }));

  /** Forget where the feet are planted (after a teleport). */
  release(): void {
    for (const p of this.plants) { p.at = null; p.hold = 0; p.down = false; p.last = null; p.anim = null; p.animBall = null; p.animSpeed = 0; p.ballSpeed = 0; p.step = null; p.on = p.atOn = "heel"; p.flown = false; p.extra = p.sink = p.fall = p.clear = p.hop = p.hopV = p.wait = p.goX = p.goZ = p.backX = p.backZ = p.turn = p.base = 0; p.groundY = NaN; p.kept = false; }
    this.rootPrev = null; this.rootSpeed = 0;
  }

  /**
   * Nothing to place while they sit, or are too far off to see it: the feet let go, and what the hips were raised or
   * lowered by for them goes with it. (Left where it was, whoever sat down straight from a walk sat 5 cm over the seat.)
   */
  leave(dt: number): void {
    this.release();
    const y = this.c.body.position.y;
    this.drop = this.c.body.position.y = Math.abs(y) < 1e-4 ? 0 : y * Math.exp(-dt / 0.15);
    this.rise = this.slow = 0;
  }

  /** Is foot `i` (0 left, 1 right) standing on the ground, as of the last frame? (Not one that's stepping.) */
  standing(i: number): boolean { const p = this.plants[i]!; return p.down && !p.step; }

  /** where the body was last frame, and how fast it moves over the ground (m/s, smoothed) */
  private rootPrev: THREE.Vector3 | null = null;
  private rootSpeed = 0;
  /** how slowly a foot must move over the ground this frame to count as still, m/s */
  private still = 0.8;

  /** the leg bones' rotations as the animation left them, before this frame's IK (while `held`) */
  private readonly kept = Array.from({ length: 6 }, () => new THREE.Quaternion());
  private held = false;
  private known: Leg[] | null = null;
  /** for each foot this frame: the ground under it, how far that is off where the body stands, how high the foot is and how much it's down */
  private readonly level = { y: 0, normal: UP };
  private readonly found: ReturnType<GroundProbe>[] = [null, null];
  private readonly offs = [0, 0];
  private readonly lifts = [0, 0];
  private readonly planted = [0, 0];

  constructor(private readonly c: Character) {}

  /**
   * Put the legs back as the animation posed them. Call before updating the animation: three.js's
   * mixer only writes a bone when its animated value changes, so without this a still pose (paused,
   * or a bone the clip holds still) would keep last frame's IK and bend further every frame.
   */
  undo(): void {
    if (this.held) this.known!.forEach((leg, i) => { leg.thigh.quaternion.copy(this.kept[i * 3]!); leg.calf.quaternion.copy(this.kept[i * 3 + 1]!); leg.foot.quaternion.copy(this.kept[i * 3 + 2]!); });
    this.held = false;
  }

  private legs(): Leg[] | null {
    const get = (n: string) => this.c.bone(n);
    // (the body can be made again, for clothes that came late)
    if (this.known && this.known[0]!.thigh === get("thigh_l")) return this.known;
    this.held = false;
    this.known = null;
    const out: Leg[] = [];
    for (const s of ["l", "r"]) {
      const thigh = get(`thigh_${s}`), calf = get(`calf_${s}`), foot = get(`foot_${s}`);
      if (!thigh || !calf || !foot) return null;
      out.push({ thigh, calf, foot, ball: get(`ball_${s}`) });
    }
    return (this.known = out);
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
    if (!this.held) legs.forEach((leg, i) => { this.kept[i * 3]!.copy(leg.thigh.quaternion); this.kept[i * 3 + 1]!.copy(leg.calf.quaternion); this.kept[i * 3 + 2]!.copy(leg.foot.quaternion); });
    this.held = true;
    // find the ground under each foot as the animation placed it (with the hips not yet lowered)
    // (only the legs are worked out from here on: the rest of the body is, once, when it's drawn)
    body.position.y = 0;
    putLegs(legs);
    // a shorter stride, under the hips: from here on that's "the animation"
    const carry = hints?.carry?.given ? hints.carry : null;
    if ((hints?.stride || carry) && w > 0.001) this.warp(legs, hints?.stride ?? AS_IS, w, carry);
    const rootY = root.position.y;
    if (this.rootPrev && dt > 0) {
      const v = flat(root.position.x - this.rootPrev.x, root.position.z - this.rootPrev.z) / dt;
      this.rootSpeed += (v - this.rootSpeed) * (1 - Math.exp(-dt / 0.1));
    }
    this.rootPrev = (this.rootPrev ?? new THREE.Vector3()).copy(root.position);
    const { found, offs, lifts, planted } = this;
    let lowest = Infinity;
    for (let i = 0; i < 2; i++) {
      const leg = legs[i]!, p = this.plants[i]!, seen = this.contacts[i]!;
      at(leg.foot, C);
      seen.foot.copy(C);
      if (p.anim && dt > 0) {
        const v = flat(C.x - p.anim.x, C.z - p.anim.z) / dt, soon = (1 - Math.exp(-dt / 0.02)) / dt;
        p.animNow = v;
        p.goX += (C.x - p.anim.x - p.goX * dt) * soon; p.goZ += (C.z - p.anim.z - p.goZ * dt) * soon;
        p.animSpeed += (v - p.animSpeed) * (1 - Math.exp(-dt / 0.03));
      }
      p.anim = (p.anim ?? new THREE.Vector3()).copy(C);
      p.ankleNow.copy(C);
      // the ball of the foot (where a sprint lands); without that bone, the ankle stands in
      if (leg.ball) at(leg.ball, p.ballNow); else p.ballNow.copy(C);
      if (p.animBall && dt > 0) {
        const v = flat(p.ballNow.x - p.animBall.x, p.ballNow.z - p.animBall.z) / dt;
        p.ballFast = v;
        p.ballSpeed += (v - p.ballSpeed) * (1 - Math.exp(-dt / 0.03));
      }
      p.animBall = (p.animBall ?? new THREE.Vector3()).copy(p.ballNow);
      const from = rootY + s.maxLift + 0.1;
      // (kept back from a wall, or a bench: it's the ground this side of it that the foot's on, not the top of the bench)
      // (a foot swinging through looks where it's about to be: it's up by the time it comes to the edge of a step, not
      // through the edge)
      const fast = p.down ? 0 : Math.min(LEAD, 0.3 / Math.max(0.1, flat(p.goX, p.goZ))), aheadX = p.goX * fast, aheadZ = p.goZ * fast, x = C.x + p.backX + aheadX, z = C.z + p.backZ + aheadZ;
      let hit = w > 0.001 ? ground(x, z, from, s.maxLift + s.maxDrop + 0.3) : null;
      // (a toe in a wall: the look down began inside it, and said the ground was knee-high. Or
      // it's two steps up it was looking, too high for this foot: what it was over is as near as any)
      if (hit && hit.y > from - 1e-3) { this.level.y = fast && !Number.isNaN(p.groundY) ? p.groundY : rootY; hit = this.level; }
      found[i] = hit;
      // over the edge of a step the ground is a hand's breadth higher (or lower) from one frame to the next: the foot
      // gets there over a few. (More than the slope it's on says: up a ramp it's on the ground all the way)
      if (hit) {
        const by = hit.y - p.groundY + ((x - p.overX) * hit.normal.x + (z - p.overZ) * hit.normal.z) / Math.max(0.3, hit.normal.y);
        // (off a step, once it's past the edge it saw coming)
        if (Math.abs(by) > 0.02 && Math.abs(by) < 0.35) { p.hop = THREE.MathUtils.clamp(p.hop - by, -0.25, 0.25); p.wait = by < 0 ? fast : 0; }
        p.groundY = hit.y; p.overX = x; p.overZ = z;
      } else p.groundY = NaN;
      if (p.wait > 0) p.wait -= dt;
      else if (p.hop || p.hopV) {
        const g = p.hopV + p.hop * HOP, k = Math.exp(-HOP * dt);
        p.hop = (p.hop + g * dt) * k; p.hopV = (p.hopV - g * HOP * dt) * k;
        if (Math.abs(p.hop) < 1e-4 && Math.abs(p.hopV) < 1e-3) p.hop = p.hopV = 0;
      }
      seen.ground = hit ? (seen.ground ?? new THREE.Vector3()).set(C.x, hit.y, C.z) : null;
      // how far each foot's ground is above (+) or below (-) where the body stands
      // (as high as that ground is where the foot is now, up a slope)
      const back = hit ? (aheadX * hit.normal.x + aheadZ * hit.normal.z) / Math.max(0.3, hit.normal.y) : 0;
      offs[i] = hit ? THREE.MathUtils.clamp(hit.y + back - rootY, -s.maxDrop, s.maxLift) : 0;
      lifts[i] = seen.foot.y - rootY;
      lowest = Math.min(lowest, lifts[i]!);
    }
    // only a foot that's down pulls the hips down to reach its ground (not one swinging through)
    let wantDrop = 0;
    for (let i = 0; i < 2; i++) {
      planted[i] = THREE.MathUtils.clamp(1 - (lifts[i]! - lowest) / 0.12, 0, 1);
      wantDrop = Math.min(wantDrop, offs[i]! * planted[i]!);
    }
    wantDrop *= w;
    this.drop += (wantDrop - this.drop) * (1 - Math.exp(-dt / 0.06));
    const ask = carry?.up ?? 0, most = carry ? ask : hints?.stride?.rise ?? 0, room = most > 0 ? this.room(legs, most, planted, this.rootSpeed < 0.25) : 0;
    // (what their own gait asks for goes with the stride, at once; without one, up for the shorter step, slowly)
    const up = Math.min(ask, room), wantRise = !carry && wantDrop > -0.02 ? room * w : 0;
    this.slow += (wantRise - this.slow) * (1 - Math.exp(-dt / (wantRise < this.slow ? 0.05 : 0.08)));
    this.rise = up * w + this.slow;
    body.position.y = this.drop + this.rise;
    // is each foot down? (near the lowest the animation puts it, with a little hysteresis)
    const k = this.c.scale;
    // how slowly a foot must move over the ground to count as down: a running clip's planted foot
    // still creeps a little, so the faster the body goes the more is allowed
    const still = Math.max(s.lockSpeed, 0.3 * this.rootSpeed);
    this.still = still;
    for (let i = 0; i < 2; i++) {
      const p = this.plants[i]!, l = lifts[i]!;
      // (the lowest the animation puts the foot while it's standing on something: a jump's clips carry
      // the feet far below the root in the air, which would leave this too low for seconds after)
      const lb = p.ballNow.y - rootY;
      if (w > 0.5) {
        p.rest = Math.min(p.rest + 0.03 * dt, l);
        // (a toe pointed down through the ground, coming out of a swim, says nothing of where it stands)
        p.restBall = Math.min(p.restBall + 0.03 * dt, Math.max(lb, -0.01 * k));
        // A lowest the foot never comes back to isn't the ground: the lowest since is. (A body is made with its hips
        // at its feet, for a frame; on a slow first frame that was taken for where the feet stand, and for the next
        // half minute no foot was low enough to be held down)
        if (Math.min(l - p.rest, lb - p.restBall) < 0.05 * k) { p.away = 0; p.least = p.leastBall = Infinity; }
        else {
          p.away += dt; p.least = Math.min(p.least, l); p.leastBall = Math.min(p.leastBall, lb);
          if (p.away > 0.8) {
            // (well above it, that is: a runner's heel never comes down to where it stands)
            if (Math.min(p.least - p.rest, p.leastBall - p.restBall) > 0.15 * k) { p.rest = p.least; p.restBall = p.leastBall; }
            p.away = 0; p.least = p.leastBall = Infinity;
          }
        }
      }
      // the heel or the ball: whichever is nearer its lowest (a sprint runs on the balls of the feet,
      // a walk lands on the heel and rolls onto the ball)
      const heel = l - p.rest, ball = lb - p.restBall;
      p.on = p.on === "heel" ? (ball < heel - 0.015 * k ? "ball" : "heel") : (heel < ball - 0.015 * k ? "heel" : "ball");
      // (never far under its lowest: where that is isn't known yet, or is from before a fall, while the feet are only just
      // coming to be placed. Taken as it was, whoever stood up out of the water had a foot lifted half a metre clear of
      // the bottom it was coming down to)
      const low = Math.max(-0.01 * k, Math.min(heel, ball));
      const speed = p.on === "ball" ? p.ballSpeed : p.animSpeed;
      const was = p.down;
      // down = low AND (nearly) still over the ground: a foot swinging low through a step isn't down
      // once held, a foot stays down until the animation lifts it (or it's out of reach, below): a
      // clip changing or speeding up under a planted foot mustn't drag it, as setting off from standing
      // the clip saying which feet are down is better than guessing from how low and still they are
      // (it's how the recording was marked up): a foot it has down is down unless it's well off the ground
      const hint = hints?.contact?.[i] ?? null;
      if (hint !== null) {
        // (the marks come a few hundredths late at a run and stop as early: a foot that touches down is held from
        // there, and one that's pushing off till its toes leave the ground, or it skids in and out of every step)
        // (one that skims the ground swinging through goes far faster than the body)
        const lands = !was && p.flown && low < 0.014 * k && Math.min(p.animNow, p.ballFast) < 0.3 + 0.25 * this.rootSpeed, lingers = was && low < 0.016 * k;
        p.extra = hint || !was ? 0 : p.extra + dt;
        p.down = w > 0.5 && (hint ? low < 0.12 * k : (lands || lingers) && p.extra < 0.1);
        // (flat on it: held by whichever end is the stiller)
        if (p.down && !was && Math.abs(heel - ball) < 0.02 * k) p.on = p.ballFast < p.animNow ? "ball" : "heel";
        if (p.down) p.flown = false; else if (low > 0.04 * k) p.flown = true;
      }
      else p.down = w > 0.5 && (was ? low < 0.06 * k && (p.at !== null || speed < 2 * still) : low < 0.03 * k && speed < still);
      // while it's down it's down on the ground, also half way from one clip to another or leaning into a bend,
      // when the animation has it a few centimetres over it
      p.sink = THREE.MathUtils.clamp(p.sink + (p.down && p.armed && hint !== null ? dt / 0.05 : -dt / 0.1), 0, 1);
      // and swinging through it clears the ground: half way from one clip to another it was dragged along it.
      // (so does one let go because the body's gone too far from it: it's picked up, not dragged after)
      // (the nearer the ground the more, from well above it: lifted only once it was within that much of the ground, a
      // foot coming down to land was put up nearly two centimetres in its last frame, and a sprinter's knee gave 13 degrees
      // at every footfall)
      // (and it isn't on the ground while it's still going over it: coming in to land it's kept just off, and set
      // down once it's caught and still. The clip, played slower than it was recorded and its stride shortened, has
      // the heel down to the ground a few frames before it's stopped: it skimmed in along it, 7 cm at a walk.
      // Only on its way down: pushing off, it leaves the ground as the clip has it, and a low step stays low)
      p.fall = THREE.MathUtils.clamp(p.fall + (low < p.low ? dt : low > p.low ? -dt : 0) / 0.05, 0, 1);
      p.low = low;
      const room = CLEAR * k, going = Math.min(p.animNow, p.ballFast), skim = SKIM * k;
      const over = p.down && p.armed ? 0 : Math.max((low < 0 ? room - low : room * Math.exp(-low / room)) * THREE.MathUtils.smoothstep(going, 1.6, 3.6), (low < 0 ? skim - low : low < 2 * skim ? skim * (1 - low / (2 * skim)) ** 2 : 0) * p.fall * THREE.MathUtils.smoothstep(going, 0.3, 0.9));
      p.clear = over > p.clear ? over : p.clear + (over - p.clear) * (1 - Math.exp(-dt / 0.04));
      // ready to lock again once it's lifted, or has fully let go and the animation holds it still
      if (!p.down || (p.hold <= 0 && speed < 0.5 * s.lockSpeed)) p.armed = true;
    }
    this.slideNow = 0;
    if (w <= 0.001) { this.release(); return; }
    putLegs(legs);
    const left = across(legs, LEFT);

    for (let i = 0; i < 2; i++) {
      const leg = legs[i]!, hit = found[i], seen = this.contacts[i]!;
      if (!hit) { seen.target = null; continue; }
      // keep the foot's height above the ground from the animation (a step's lift), over the new ground
      at(leg.foot, C);
      const p = this.plants[i]!;
      const lift = C.y - this.drop - this.rise - rootY - Math.max(0, p.low) * ease(p.sink) + p.clear;
      let targetY = rootY + offs[i]! + lift;
      T.set(C.x, C.y + (targetY - C.y) * w, C.z);
      if (hints?.wall || p.backX || p.backZ) this.shy(p, hints?.wall ?? null, k, dt);
      // foot locking: a foot that's down stays where it touched down until the animation lifts it.
      // It only locks once the animation has the foot (nearly) still over the ground, so a fast foot
      // isn't caught mid-swing.
      const reach = s.lockReach * k;
      // from the part of the foot that's down to the ankle, as the animation has it (rolls with the foot)
      const toAnkle = (on: "heel" | "ball") => (on === "ball" ? spun(v1.subVectors(p.ankleNow, p.ballNow), p.turn) : v1.set(0, 0, 0));
      const contactNow = p.on === "ball" ? p.ballNow : p.ankleNow;
      const speed = p.on === "ball" ? p.ballSpeed : p.animSpeed;
      const locking = p.down && p.armed && s.lock > 0 && (p.at !== null || p.low * (1 - ease(p.sink)) < 0.03 * k) && (p.at !== null || speed < this.still || (hints?.contact?.[i] ?? null) !== null);
      // A foot that's down goes on facing the way it was put down, and the body turns over it. Turning with the
      // body it swivelled on the ground: held by its toes the heel swept round them, held by the heel the toes
      // did (20 cm/s, walking in a circle). Let go, or lifted for a step, it comes round to the animation's.
      if (locking && !p.step && leg.ball) {
        // (by where the toes point from the ankle: up on them, the heel right over, that says nothing, and it's left)
        const fx = p.ballNow.x - p.ankleNow.x, fz = p.ballNow.z - p.ankleNow.z, fy = p.ballNow.y - p.ankleNow.y;
        if (fx * fx + fz * fz > 0.2 * fy * fy) {
          const way = Math.atan2(fx, fz), head = root.rotation.y;
          if (!p.kept) { p.faced = way; p.headed = head; p.base = p.turn; p.kept = true; }
          // (only as far as the body's turned since: what the clip turns it by on its own, rolling off it or
          // pivoting on it, is the clip's to turn. Kept from all of that, a jogger's thigh was twisted at every push-off)
          const round = wrap(way - p.faced), gone = wrap(head - p.headed);
          p.turn = THREE.MathUtils.clamp(p.base - (round * gone > 0 ? Math.sign(round) * Math.min(Math.abs(round), Math.abs(gone)) : 0), -KEEP, KEEP);
        }
      } else {
        p.kept = false;
        p.turn = Math.abs(p.turn) < 1e-4 ? 0 : p.turn * Math.exp(-dt / 0.06);
      }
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
      // down again before it had quite let go: held where it has got to
      if (locking && p.loose && p.at) { p.at.x = contactNow.x + p.offX * ease(p.hold); p.at.z = contactNow.z + p.offZ * ease(p.hold); p.atOn = p.on; p.hold = 1; }
      p.loose = !locking;
      p.hold = THREE.MathUtils.clamp(p.hold + (locking ? dt / 0.04 : -dt / 0.12), 0, 1);
      if (p.at && !p.step) {
        const far = flat(p.at.x - contactNow.x, p.at.z - contactNow.z);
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
        // (what it's off the animation by, from here: not what it was off by before the step began)
        p.offX = (st.from.x - T.x) * (1 - e0); p.offZ = (st.from.z - T.z) * (1 - e0);
        p.hold = 0.999;
        // (and it comes down from as high as the step had it: put on the ground at once, the shin turned 20 degrees in a frame)
        const up = stepUp(st.t) * k;
        if (up > p.clear) { targetY += up - p.clear; T.y += (up - p.clear) * w; p.clear = up; }
      }
      if (p.step) {
        // a quick step: the foot rises and swings from where it was to where the animation has it
        const st = p.step;
        st.t = Math.min(1, st.t + dt / Math.max(0.05, s.stepTime));
        const e = st.t * st.t * (3 - 2 * st.t);
        T.x = st.from.x + (T.x - st.from.x) * e;
        T.z = st.from.z + (T.z - st.from.z) * e;
        T.y = st.from.y + (hit.y - st.from.y) * e + (targetY - rootY - offs[i]!) + stepUp(st.t) * k;
        if (st.t >= 1) {
          // put it down: locked again where it landed
          const a = toAnkle(p.on);
          p.at = new THREE.Vector3(T.x - a.x, hit.y, T.z - a.z);
          p.atOn = p.on;
          p.hold = 1;
          p.step = null;
          // (it's where the animation has it: left as it was from before the step, a foot lifted straight after
          // was thrown that far back in one frame)
          p.offX = p.offZ = 0;
        }
      } else if (p.at) {
        const h = p.hold * s.lock;
        const a = toAnkle(p.atOn);
        if (locking) {
          p.offX = (p.at.x + a.x - T.x) * h; p.offZ = (p.at.z + a.z - T.z) * h;
          T.x += p.offX; T.z += p.offZ;
        } else {
          // lifted: it goes with the animation's swing at once, what it was off by fading. (Fading from
          // the spot on the ground instead held a sprinter's foot back until the leg was dead straight,
          // then let it fly: the shin caught up 44 degrees in a frame)
          at(leg.thigh, v2);
          const was = T.distanceTo(v2), e = ease(p.hold);
          T.x += p.offX * e; T.z += p.offZ * e;
          // (behind him at first, but the leg no longer than the animation has it for long: it was held out dead
          // straight while the clip's knee was folding, and folded 45 degrees in the frame it caught up)
          const long = T.distanceTo(v2);
          if (long > was) {
            at(leg.calf, v1);
            const whole = v1.distanceTo(v2) + v1.distanceTo(at(leg.foot, C));
            T.sub(v2).multiplyScalar((was + (Math.min(long, Math.max(was, whole)) - was) * e * e) / long).add(v2);
          }
        }
        T.y += (p.at.y + (targetY - rootY - offs[i]!) - T.y) * h;
        if (p.hold <= 0) p.at = null;
      }
      T.y += p.hop * w;
      seen.target = (seen.target ?? new THREE.Vector3()).copy(T);
      turned(leg.foot, qb);
      if (p.turn) qb.premultiply(qa.set(0, Math.sin(p.turn / 2), 0, Math.cos(p.turn / 2)));
      bend(leg, T, left, KNEE_SPREAD);
      // the foot keeps its animated turn, tilted to match the slope
      qa.setFromUnitVectors(UP, hit.normal);
      q.identity().slerp(qa, s.tilt * w);
      face(leg.foot, q.multiply(qb));
      // fading out or in (leaving the ground, landing, a get-up): the animation's own leg by as much. The
      // solve is all or nothing (a knee kept from flaring, a straight leg eased): at a hundredth of its
      // weight it still turned a thigh twenty degrees, which jumped as the last of it went
      // (only the last third of the way out: till then a foot is still held off the edge it stepped from)
      if (w < 0.333) {
        const back = 1 - w * 3;
        leg.thigh.quaternion.slerp(this.kept[i * 3]!, back); leg.calf.quaternion.slerp(this.kept[i * 3 + 1]!, back); leg.foot.quaternion.slerp(this.kept[i * 3 + 2]!, back);
        put(leg.thigh); put(leg.calf); put(leg.foot);
      }
      if (leg.ball) put(leg.ball);
      // measure how fast a foot that's down moves over the ground (the part of it that's down)
      if (p.on === "ball" && leg.ball) at(leg.ball, C); else at(leg.foot, C);
      this.slideFeet[i] = 0;
      const still = p.down && !p.step;
      if (this.lastOn[i] !== p.on) p.last = null;
      this.lastOn[i] = p.on;
      if (still && p.last && dt > 0) {
        const v = flat(C.x - p.last.x, C.z - p.last.z) / dt;
        this.slideFeet[i] = v;
        this.slideNow = Math.max(this.slideNow, v);
      }
      p.last = still ? (p.last ?? new THREE.Vector3()).copy(C) : null;
    }
    this.slide += (this.slideNow - this.slide) * (1 - Math.exp(-dt / 0.5));
  }

  /** Keep a foot this side of a wall: where the clip has it going is drawn back by as much as the shoe would be in it. */
  private shy(p: Plant, wall: { x: number; z: number; at: number } | null, k: number, dt: number): void {
    let x = 0, z = 0;
    if (wall) {
      const a = p.ankleNow, b = p.ballNow, fx = b.x - a.x, fz = b.z - a.z, l = flat(fx, fz) || 1, tip = TIP * k / l;
      const toe = (b.x + fx * tip) * wall.x + (b.z + fz * tip) * wall.z, heel = a.x * wall.x + a.z * wall.z - 0.05 * k, by = Math.min(0.4 * k, wall.at - Math.min(toe, heel));
      if (by > 0) { x = wall.x * by; z = wall.z * by; }
    }
    const e = 1 - Math.exp(-dt / (x * x + z * z > p.backX * p.backX + p.backZ * p.backZ ? 0.02 : 0.08));
    p.backX += (x - p.backX) * e; p.backZ += (z - p.backZ) * e;
    if (Math.abs(p.backX) + Math.abs(p.backZ) < 1e-4) p.backX = p.backZ = 0;
    T.x += p.backX; T.z += p.backZ;
    p.ballNow.x += p.backX; p.ballNow.z += p.backZ; p.ankleNow.x += p.backX; p.ankleNow.z += p.backZ;
  }

  /** How far the hips can come up (m, up to `most`) with each foot still in easy reach: the one that's down with its knee a touch bent (standing, hardly). */
  private room(legs: Leg[], most: number, planted: number[], standing: boolean): number {
    let up = most;
    legs.forEach((leg, i) => {
      at(leg.thigh, A); at(leg.calf, B); at(leg.foot, C);
      const full = (A.distanceTo(B) + B.distanceTo(C)) * (planted[i]! > 0.5 && !standing ? 0.99 : 0.997), flat = (A.x - C.x) ** 2 + (A.z - C.z) ** 2;
      up = Math.min(up, Math.sqrt(Math.max(0, full * full - flat)) - (A.y - C.y));
    });
    return Math.max(0, up);
  }

  /** Stride warping: each foot moved along the way the body goes (see StrideWarp), its turn kept. */
  private warp(legs: Leg[], st: StrideWarp, w: number, carry: FootCarry | null): void {
    const k = 1 + (st.k - 1) * w, shift = st.shift * w;
    if (!carry && Math.abs(k - 1) < 1e-3 && Math.abs(shift) < 1e-4) return;
    at(legs[0]!.thigh, A);
    at(legs[1]!.thigh, B);
    const hx = (A.x + B.x) / 2, hz = (A.z + B.z) / 2;
    across(legs, SIDE);
    for (let i = 0; i < 2; i++) {
      const leg = legs[i]!, to = carry?.feet[i];
      at(leg.foot, C); turned(leg.foot, qb);
      if (to) { C.lerp(to.place, w); qb.slerp(to.turn, w); }
      const d = (k - 1) * ((C.x - hx) * st.dx + (C.z - hz) * st.dz) + shift;
      T.set(C.x + st.dx * d, C.y, C.z + st.dz * d);
      bend(leg, T, SIDE, KNEE_SPREAD);
      face(leg.foot, qb);
      if (leg.ball) put(leg.ball);
    }
  }
}

/** To the left of the hips, level. (Not of the body as it's going: half way round a turn, the hips and the knees are up to 90 degrees behind it.) */
function across(legs: readonly Leg[], out: THREE.Vector3): THREE.Vector3 {
  out.setFromMatrixPosition(legs[0]!.thigh.matrixWorld).sub(axis.setFromMatrixPosition(legs[1]!.thigh.matrixWorld)).y = 0;
  return out.normalize();
}

/** Where the legs are, from the pose they're in: the hips and what those hang from, then each joint down to the ball of the foot. */
export function putLegs(legs: readonly Leg[]): void {
  legs[0]!.thigh.parent!.updateWorldMatrix(true, false);
  for (const { thigh, calf, foot, ball } of legs) { put(thigh); put(calf); put(foot); if (ball) put(ball); }
}

/**
 * Bend thigh and shin so the foot reaches `target` (as near as it can). `left` is the body's left in
 * the world.
 *
 * The knee keeps pointing where the animation had it (a little ahead of the hip-to-foot line, the
 * way a knee bends), by its hinge when the animated leg is straight. Without that, a nearly
 * straight leg has no bend of its own to go by: the knee's way out came from rounding noise and
 * the shortest swing of the hip, so it splayed sideways and flicked from frame to frame. (An elbow
 * goes straight ahead then.)
 *
 * `spread` (radians) is how far to either side of straight ahead the knee may point: a leg's swing in
 * the clips has its knee nearly straight and turned well out, and bent further (to place the foot)
 * the knee would flare out with it. Arms leave it out: an elbow points where the animation has it.
 */
export function solveTwoBone(leg: Limb, target: THREE.Vector3, left: THREE.Vector3, spread = Infinity): void {
  leg.foot.updateWorldMatrix(true, false);
  bend(leg, target, left, spread);
  leg.thigh.updateMatrixWorld(true);
}

export interface Limb { thigh: THREE.Object3D; calf: THREE.Object3D; foot: THREE.Object3D }

/** The same, for a limb whose three joints (and what they hang from) are already where they should be; what hangs from the last isn't brought along. */
export function bend(leg: Limb, target: THREE.Vector3, left: THREE.Vector3, spread = Infinity): void {
  at(leg.thigh, A); at(leg.calf, B); at(leg.foot, C);
  const la = A.distanceTo(B), lb = B.distanceTo(C);
  // where the knee points: the animation's, off the hip-to-foot line; straight ahead when that's tiny
  u.subVectors(C, A).normalize();
  pole.subVectors(B, A);
  pole.addScaledVector(u, -pole.dot(u));
  ahead.crossVectors(left, u).negate();
  ahead.addScaledVector(u, -ahead.dot(u)).normalize();
  const off = pole.length() / Math.max(1e-6, la + lb), knee = spread < Math.PI / 2;
  bow.copy(pole);
  // which way a knee faces: by the hinge itself, the thigh's own x. A leg has that however straight it is; going by
  // the bend alone, or by "straight ahead", a nearly straight one was spun about itself, 40 degrees in a frame
  let round = 0;
  if (knee) {
    round = facing(leg, off);
  } else {
    // (a limb clearly bent the other way, an elbow say, keeps its own bend)
    const own = pole.dot(ahead) > 0 ? THREE.MathUtils.smoothstep(off, 0.015, 0.06) : off > 0.06 ? 1 : 0;
    if (own > 0) pole.normalize().multiplyScalar(own).addScaledVector(ahead, 1 - own).normalize();
    else pole.copy(ahead);
  }
  const full = la + lb;
  let far = A.distanceTo(target);
  // a leg eases into its full reach rather than snapping straight at it (one the animation has straighter keeps that)
  if (knee && far > full * SOFT) far = Math.max(Math.min(far, A.distanceTo(C)), full * (SOFT + (1 - SOFT) * (1 - Math.exp(-(far / full - SOFT) / (1 - SOFT)))));
  // (nor does it fold flat: a heel goes no nearer than the seat)
  const least = knee ? Math.sqrt(la * la + lb * lb - 2 * la * lb * Math.cos(Math.PI - KNEE_MOST)) : Math.abs(la - lb) + 1e-3;
  const dist = THREE.MathUtils.clamp(far, least, full * 0.999);
  // A foot wanted right by the hip (a sprinter's heel coming through under the seat, the knee folded as far as it
  // goes) can't be put just there, and which way it lies from the hip means little: a few centimetres' change swings
  // that line right round, and the thigh, aimed along it and its knee turned to the front of it, went with it (28
  // degrees in a frame, 86 changing from a run to a sprint). The nearer it's wanted, the more the thigh stays where
  // the animation has it, and only the knee opens. (That's while the foot's wanted about where the animation has it.
  // One drawn well away from there, a runner's back foot brought in from a wall, has a thigh that's no guide to
  // where it's wanted, and left to it the foot was thrown 13 centimetres up and 19 back down as the fold was met.)
  const aim = knee && far < least ? 1 - (1 - THREE.MathUtils.smoothstep(far, 0.6 * least, least)) * (1 - THREE.MathUtils.smoothstep(target.distanceTo(C), 0.1 * full, 0.2 * full)) : 1;
  const want = Math.acos(THREE.MathUtils.clamp((la * la + lb * lb - dist * dist) / (2 * la * lb), -1, 1));
  if (knee) {
    // no further out (or in) than `spread` either side of ahead, as far as it's bent enough to show
    const most = THREE.MathUtils.clamp(round, -spread, spread);
    // (nor a leg folded right up: there's no telling its front from the line to a foot that's by the hip)
    round += (most - round) * THREE.MathUtils.smoothstep(Math.PI - want, 0.15, 0.7) * (1 - THREE.MathUtils.smoothstep(Math.abs(round), 1.9, 2.7)) * THREE.MathUtils.smoothstep(far, least, 2 * least);
    pole.copy(ahead).applyAxisAngle(u, round);
  }
  // 1. the knee: change its angle so hip-to-foot is the distance needed, bending in the knee's plane
  v1.subVectors(A, B).normalize();
  v2.subVectors(C, B).normalize();
  // (a clip's leg pushed off a degree past straight counts from the other side: closed the wrong way, the
  // whole thigh was spun half round for that frame to bring the knee back to the front)
  const bent = Math.acos(THREE.MathUtils.clamp(v1.dot(v2), -1, 1)), cur = bent > 2.8 && v1.add(v2).dot(pole) > 0 ? 2 * Math.PI - bent : bent;
  // turning the shin around the knee's axis (pole × hip-to-foot: the body's left, for a knee bent
  // forward) by +d moves the foot towards the hip, closing the knee by d
  axis.crossVectors(pole, u).normalize();
  // (a knee that's bent folds and opens the way it's bent, not the way it's to point: about that, one whose bend and
  // hinge disagree had its bend swung round as it straightened, and the thigh turned a quarter round to bring it back)
  if (knee && cur === bent && off > 0.015) {
    v2.crossVectors(bow, u).normalize();
    axis.lerp(v2, THREE.MathUtils.smoothstep(off, 0.015, 0.06) * THREE.MathUtils.smoothstep(v2.dot(axis), 0, 0.5)).normalize();
  }
  face(leg.calf, qa.setFromAxisAngle(axis, -(want - cur)).multiply(turned(leg.calf, q)));
  put(leg.foot);
  // 2. the hip: swing the leg so the foot points at the target
  at(leg.foot, C);
  v1.subVectors(C, A).normalize();
  v2.subVectors(target, A).normalize();
  q.setFromUnitVectors(v1, v2);
  if (aim < 1) q.slerp(STILL, 1 - aim);
  face(leg.thigh, q.multiply(turned(leg.thigh, qa)));
  put(leg.calf); put(leg.foot);
  // 3. and turn it about the hip-to-foot line (the foot stays put) so the knee points as it should
  at(leg.calf, B); at(leg.foot, C);
  u.subVectors(C, A).normalize();
  v1.subVectors(B, A);
  v1.addScaledVector(u, -v1.dot(u));
  v2.copy(pole).addScaledVector(u, -pole.dot(u));
  if (v1.lengthSq() < 1e-10 || v2.lengthSq() < 1e-10) return;
  let twist: number;
  // (as much by the bend as it was going in: a leg straightened has less of a bend to go by, and going more by its
  // hinge coming out than going in, one whose two disagree was turned about itself by the difference, a quarter turn)
  if (knee) { pole.copy(v1); twist = wrap(round - facing(leg, off)) * aim; }
  else { v1.normalize(); v2.normalize(); twist = Math.atan2(axis.crossVectors(v1, v2).dot(u), v1.dot(v2)); }
  if (Math.abs(twist) <= 1e-4) return;
  face(leg.thigh, qa.setFromAxisAngle(u, twist).multiply(turned(leg.thigh, q)));
  put(leg.calf); put(leg.foot);
}

const STILL = new THREE.Quaternion();
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** `v` turned `by` radians about upright. */
function spun(v: THREE.Vector3, by: number): THREE.Vector3 {
  if (!by) return v;
  const c = Math.cos(by), n = Math.sin(by), x = v.x;
  v.x = x * c + v.z * n; v.z = v.z * c - x * n;
  return v;
}
/** how far round the hip-to-foot line (u) from `a` to `b`, radians */
const about = (a: THREE.Vector3, b: THREE.Vector3) => Math.atan2(axis.crossVectors(a, b).dot(u), a.dot(b) - a.dot(u) * b.dot(u));

/** Which way a knee faces, round the hip-to-foot line (u) from `ahead`: by its hinge, and the more it's bent (`off`: how far it's off that line, along `pole`) by the bend. */
function facing(leg: Limb, off: number): number {
  v2.setFromMatrixColumn(leg.thigh.matrixWorld, 0).cross(u).negate();
  const hinge = v2.lengthSq() > 1e-8 ? about(ahead, v2) : 0;
  if (off < 0.015) return hinge;
  // (unless it's past straight: then the bend says the opposite. The further round from the hinge the bend is, the
  // less it's believed: believed up to a quarter turn and not at all beyond, a knee bent just about square to its
  // hinge, leaning into a bend at a run, pointed a quarter turn one way and the other on alternate frames)
  const bends = wrap(about(ahead, pole) - hinge);
  return hinge + bends * THREE.MathUtils.smoothstep(off, 0.015, 0.06) * (1 - THREE.MathUtils.smoothstep(Math.abs(bends), 1.0, 2.2));
}

const HELD_BY = new THREE.Quaternion();
/** Turn a joint this way in the world (what it hangs from is where it should be; what hangs from it is still to be brought along). */
export function face(joint: THREE.Object3D, world: THREE.Quaternion): void {
  joint.quaternion.copy(turned(joint.parent!, HELD_BY).invert().multiply(world));
  put(joint);
}

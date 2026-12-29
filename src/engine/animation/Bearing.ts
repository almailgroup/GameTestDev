import * as THREE from "three";
import { roundOneWay } from "./roundOneWay";
import { put, turned } from "../character/bones";
import type { Character } from "../character/Character";
import { STOOD, type Gait } from "../character/gait";
import type { PersonaKind } from "../character/persona";
import { face } from "./FootIK";
import { gripAt, handsOf, type Hands } from "./Hands";
import { ROBE } from "./Stance";

/**
 * How one person carries themselves, over whatever clip is playing: where they look (head first, then
 * neck and chest, as a neck can), breathing, a stoop or a straight back, how far their arms hang out and
 * how much they swing, leaning into a turn; and what their hands do when there's nothing to do (behind
 * the back, clasped in front, on the hips, at the chin, arms folded, prayer beads run through the fingers,
 * a phone read or held to the ear; and for a moment: putting the headdress straight, a look at the watch,
 * a yawn behind the hand, the brow wiped in the heat, a rub at the back of the neck, a stretch with the
 * hands joined over the head, the back eased with both hands on it; a hand over the mouth in blowing dust,
 * an arm up over the head in rain; the forearms along the edge of the table they sit at). At a run the arms are carried as that person carries them.
 *
 * Everyone plays the same few clips: this is most of what tells one from the next. The clip's own pose is
 * put back each frame (Character.update), so nothing here is undone; call `apply` once after that, before
 * the feet are placed. It's done for every person near you, every frame: no allocation, and only the
 * bones it turns are worked out.
 */

/** What the hands are at. */
export type Rest = "behind" | "clasp" | "hips" | "chin" | "headdress" | "watch" | "fold" | "beads" | "yawn" | "brow" | "neck" | "stretch" | "arch" | "shield" | "mouth" | "phone" | "call" | "table";
/** the ones done in a moment and over, and how long each takes, s (the others are held as long as they're asked for) */
export const BRIEF: Partial<Record<Rest, number>> = { headdress: 2.5, watch: 2.5, yawn: 3, brow: 2.6, neck: 3.4, stretch: 4.2, arch: 3.6 };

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
  /** at a run: + further forward than the clip (somebody pelting along), − more upright (a trot), radians */
  runLean?: number;
  /** at a run, the arms: how much of the clip's drive they keep (1: all), how much higher (+) or lower the forearms are carried and how far out the elbows, radians, and how tight the fists, 0 … 1 */
  runSwing?: number;
  runArms?: number;
  runWide?: number;
  runFist?: number;
  /** what they're given to doing for a moment, standing (`BRIEF`); none said: only what's in `stand` */
  acts?: readonly Rest[];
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

/** how much each sort of person (persona.ts) is given to each thing, against 1: [poses held, then things done in a moment] */
const GIVEN: Partial<Record<PersonaKind, Partial<Record<Rest, number>>>> = {
  hurried: { fold: 1.6, hips: 1.5, watch: 4, behind: 0.4, yawn: 0.4 },
  easygoing: { behind: 1.5, clasp: 1.2, yawn: 1.4, stretch: 1.3, arch: 1.2 },
  lively: { hips: 1.6, stretch: 2.2, chin: 0.6, yawn: 0.4 },
  careful: { chin: 2.2, clasp: 1.5, neck: 1.5, hips: 0.5 },
  proud: { hips: 2, fold: 2.2, behind: 1.8, clasp: 0.4, neck: 0.4 },
  shy: { clasp: 2.2, fold: 1.6, hips: 0.2, stretch: 0.2, neck: 1.6 },
  tired: { hips: 1.4, yawn: 3.2, neck: 2.4, stretch: 1.2, arch: 2, watch: 1.4 },
};

/**
 * Somebody's own way from how they walk (gait.ts) and what sort they are: the back, head, shoulders and arms
 * as their gait has them standing; three of the poses their sort of person stands in, and two or three of the things
 * they'd do for a moment, drawn by chance `r` so that no two of a sort have the same.
 */
export function habitFor(g: Gait, r: () => number, o: { kind?: PersonaKind; elder?: boolean; woman?: boolean; covered?: boolean; walk?: Rest | null } = {}): Habit {
  const like = (o.kind && GIVEN[o.kind]) || {};
  const draw = (pool: [Rest, number][], n: number): Rest[] => {
    const out: Rest[] = [], left = pool.map(([w, k]) => [w, k * (like[w] ?? 1)] as [Rest, number]).filter(x => x[1] > 0);
    while (out.length < n && left.length) {
      let x = r() * left.reduce((t, e) => t + e[1], 0), i = 0;
      while (i < left.length - 1 && x > left[i]![1]) { x -= left[i]![1]; i++; }
      out.push(left.splice(i, 1)[0]![0]);
    }
    return out;
  };
  const stand = draw(o.woman ? [["clasp", 3], ["fold", 2], ["chin", 1], ["hips", 0.5], ["behind", 0.2]] : [["behind", o.elder ? 3.5 : 1], ["clasp", 1], ["hips", o.elder ? 0.4 : 1], ["chin", 1], ["fold", o.elder ? 0.5 : 1.2]], 3);
  // (the hands joined over the head: not the old, nor over a headdress; they ease their backs)
  const acts = draw([["watch", 1], ["yawn", 1], ["neck", 1], ["stretch", o.elder ? 0 : o.covered ? 0.12 : 0.45], ["arch", o.elder ? 0.9 : 0.4], ["headdress", o.covered && !o.woman ? 2.5 : 0]], 3);
  // (what of their gait they have standing still too. Walking and running, the rest of the lean, the arms' swing
  // and drive, the forearms' height and the chest's tip from foot to foot are the walking layer's, from the same
  // record: GaitLayer. Here as well, they'd be there twice)
  return {
    stoop: STOOD * g.lean, chin: STOOD * g.chin, drop: g.droop, wide: STOOD * g.wide, roll: 0, breath: g.breath, runWide: g.runWide, runFist: g.runFist,
    swing: [1, 1], stand, acts, walk: o.walk ?? null,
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
  /** 0 … 1: how much of the way they stand is said by their stance (Stance.ts): the stoop, the chin and the arms' hang are its then, not here as well */
  stood?: number;
  /** sitting: how far forward (+) or back they lean from the seat's own clip, radians, in place of how they stand */
  sit?: number;
  /** sat up to a table: how far forward their back's to be from straight up, radians, however the seat's clip has it */
  up?: number;
}

/** m from the middle of the hips to where a robe's front leaves a hand clear of it */
const FRONT = 0.3;
/** how soon somebody leans into a turn, 1/s (a lag of a fifth of a second) */
const LEANS = 10;
/** a head turns this far from the way the body faces, and up and down, radians; past `BEHIND` it isn't tried */
const YAW = 1.25, UPWARD = 0.55, DOWNWARD = 0.6, BEHIND = 2.2;
/** who does how much of it: chest, neck, head */
const SHARE = [0.2, 0.3, 0.5] as const;
const IN = 0.7, LET_GO = 0.6;

const F = new THREE.Vector3(), L = new THREE.Vector3(), T = new THREE.Vector3(), P = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3(), E = new THREE.Vector3(), S = new THREE.Vector3();
const HF = new THREE.Vector3(), HL = new THREE.Vector3(), HU = new THREE.Vector3();
const FING = new THREE.Vector3(), PALM = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), Q = new THREE.Quaternion(), QA = new THREE.Quaternion(), QB = new THREE.Quaternion(), M = new THREE.Matrix4();
const WAS = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()] as const;
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

interface Arm { clav: THREE.Object3D; upper: THREE.Object3D; lower: THREE.Object3D; hand: THREE.Object3D; left: boolean; /** which way round each of the three is going to its rest (roundOneWay) */ went: [THREE.Quaternion, THREE.Quaternion, THREE.Quaternion]; /** and its forearm, rolling over (radians), or null */ rolled: number | null }

export class Bearing {
  /** where they're looking just now, against the way they face (eased): + left, + up */
  lookYaw = 0;
  lookPitch = 0;
  private yawV = 0;
  private pitchV = 0;
  /** and where they'd look (the eyes are there first: FaceLife) */
  wantYaw = 0;
  wantPitch = 0;
  /** sat at a table: how high its top is (world y), and whether the right hand's wanted for something else just now (a glass) */
  top = 0;
  /** and how far before their feet's middle the wrists lie on it, m */
  edge = 0.4;
  lone = false;
  /** 0 … 1: how much of the right arm's on it */
  private both = 1;
  /** 0 … 1: out of breath */
  effort = 0;
  /** 0 … 1: blown, whatever they're doing now (the player's vitals): they breathe at least this hard */
  winded = 0;
  private lung: number;
  private lean = 0;
  private leanV = 0;
  private shows = 0;
  private armsOn = 1;
  private rest: Rest | null = null;
  private restT = 0;
  private step = 0;
  private restFor = 0;
  private restK = 0;
  /** a wrist held up to be read, a hand put to the head: looked at, or the head bowed to it */
  private bow = 0;
  /** the back arched (a yawn, a stretch), radians */
  private arch = 0;
  /** the shoulders drawn up (rain on the neck), and the head over to the left (a phone at that ear), radians */
  private hunch = 0;
  private cock = 0;
  /** a phone in the left hand: where the hand is (world), how much it shows and how much of that is at the ear, 0 … 1 */
  readonly phone = new THREE.Vector3();
  phoneShown = 0;
  atEar = 0;
  /** how deep in a yawn, 0 … 1: the face's to show (faceLife.ts) */
  yawning = 0;
  /** prayer beads in the right hand: where they hang from (world) and how much they show, 0 … 1 */
  readonly beads = new THREE.Vector3();
  beadsShown = 0;
  /** applied since what's in the hand was last drawn */
  live = false;
  /** a start: how much is left of it, and where it came from (a unit, world) */
  private jump = 0;
  private jumpT = 1;
  private readonly fromX = new THREE.Vector3();
  private from: THREE.Object3D | undefined;
  private back: THREE.Object3D[] = [];
  private arms: Arm[] = [];
  /** the hips and the shins, that say how wide a robe is */
  private low: THREE.Object3D | undefined;
  private calves: (THREE.Object3D | undefined)[] = [];
  /** how far each arm is held out from a robe, rad */
  private readonly held = [0, 0];

  private readonly fingers: Hands;

  constructor(private readonly c: Character, public habit: Habit = PLAIN, phase = 0) { this.lung = phase * 6.28; this.fingers = handsOf(c); }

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

  /** how much of their own hands they're seen near enough for, 0 … 1: it comes and goes, so that no finger jumps as they come up (from further off the clips' own, which are anybody's) */
  private nearK = -1;
  /** how far their hands have closed for a run, 0 … 1 */
  private closed = 0;
  /** what the hands are at, if anything */
  get doing(): Rest | null { return this.rest; }
  /** Put the hands to something for `secs` (again: for longer). */
  hands(what: Rest, secs: number): void {
    if (this.rest === what) { this.restFor = Math.max(this.restFor, this.restT + secs); return; }
    if (this.rest) { this.drop(); return; }
    this.rest = what;
    this.restT = 0;
    for (const a of this.arms) { for (const q of a.went) q.set(0, 0, 0, 0); a.rolled = null; }
    this.restFor = Math.max(secs, IN + LET_GO + 0.2);
  }
  /** Let the hands go, from wherever they've got to. */
  drop(): void { if (this.rest && this.restFor - this.restT > LET_GO) this.restFor = this.restT + LET_GO; }
  /** Nothing of it left (knocked down, or gone). */
  reset(): void {
    this.lookYaw = this.lookPitch = this.yawV = this.pitchV = this.lean = this.leanV = this.shows = this.restK = this.bow = this.arch = this.hunch = this.cock = this.beadsShown = this.phoneShown = this.atEar = this.yawning = 0;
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
      this.arms.push({ clav, upper, lower, hand, left: s === "l", went: [new THREE.Quaternion(0, 0, 0, 0), new THREE.Quaternion(0, 0, 0, 0), new THREE.Quaternion(0, 0, 0, 0)], rolled: null });
    }
    this.low = c.bone("pelvis"); this.calves = [c.bone("calf_l"), c.bone("calf_r")];
    this.from = chest;
    return true;
  }

  apply(dt: number, now: Now): void {
    if (!this.know()) return;
    this.live = true;
    this.step = dt;
    this.beadsShown = this.phoneShown = this.atEar = this.yawning = 0;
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
    const hard = Math.max(this.winded, THREE.MathUtils.smoothstep(u, 2.6, 6));
    this.effort += (hard - this.effort) * (1 - Math.exp(-dt / (hard > this.effort ? 7 : 11)));
    this.lung += dt * 6.283 * h.breath * (1 + 1.5 * this.effort);
    // into a turn: what the speed and the turn ask for, as far as a person goes
    const want = THREE.MathUtils.clamp(now.v * now.turn / 9.8, -0.4, 0.4) * 0.55;
    // (setting off from still, not at full speed: a head was going at hundreds of degrees a second from one frame to the next)
    const lj = this.lean - want, lg = this.leanV + lj * LEANS, lk = Math.exp(-LEANS * dt);
    this.lean = want + (lj + lg * dt) * lk; this.leanV = (this.leanV - lg * LEANS * dt) * lk;
    // up in a tenth of a second, and off it over most of one
    const shock = this.jump * ease(this.jumpT / 0.1) * Math.exp(-Math.max(0, this.jumpT - 0.12) / 0.32);
    if (this.jump && this.jumpT > 2) this.jump = 0;
    const on = this.shows;
    // (none of it showing: whatever the hands were at is over too. Left on, it never ran out, and nothing
    // else was begun while it was "going")
    if (on < 0.004) { this.rest = null; return; }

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
    const own = 1 - (now.stood ?? 0), chin = h.chin * own, up = -this.lookPitch, stoop = (now.sit ?? h.stoop * own * (1 - 0.7 * running) + (h.runLean ?? 0) * running) + this.effort * 0.05 * (1 - running) - shock * 0.2 * this.fromX.dot(F) - this.arch, sat = now.up === undefined ? 0 : this.straighten(low, neck, now.up), bent = stoop + sat;
    const yawS = this.lookYaw, tip = -this.lean + shock * 0.22 * this.fromX.dot(L);
    this.twist(low, stoop * 0.5 + sat - swell * 0.4, 0, tip * 0.5 + step * 0.5, on);
    put(chest);
    this.twist(chest, stoop * 0.5 - swell, yawS * SHARE[0], tip * 0.5 + step * 0.5, on);
    // (the head stays level over a back that leans, and turns into a bend ahead of the body)
    put(neck);
    this.twist(neck, (swell - bent) * 0.6 + up * 0.4 + chin * 0.5 + this.bow * 0.4, yawS * SHARE[1] + this.lean * 0.5, -(tip + step) * 0.5, on);
    put(head);
    this.twist(head, (swell - bent) * 0.4 + up * 0.6 + chin * 0.5 + this.bow * 0.6, yawS * SHARE[2] + this.lean * 0.7, -(tip + step) * 0.35 - this.cock, on);

    // ---- the arms
    if (this.c.robed && !now.far && now.sit === undefined && walking < 0.99) this.offRobe(on * (1 - walking), s, dt);
    else this.held[0] = this.held[1] = 0;
    const free = on * this.armsOn;
    if (this.rest) {
      this.restT += dt;
      if (this.restT >= this.restFor) this.rest = null;
    }
    this.restK = this.rest ? ease(this.restT / IN) * ease((this.restFor - this.restT) / LET_GO) : 0;
    const busy = this.restK * free, hunch = this.hunch;
    this.bow = this.arch = this.hunch = this.cock = 0;
    if (free < 0.004) return;
    this.closed += THREE.MathUtils.clamp(running - this.closed, -2 * dt, 2 * dt);
    this.nearK = this.nearK < 0 ? (now.far ? 0 : 1) : THREE.MathUtils.clamp(this.nearK + (now.far ? -dt : dt) * 2.5, 0, 1);
    for (let i = 0; i < 2; i++) {
      const a = this.arms[i]!, side = a.left ? 1 : -1, f = i ? fr : fl;
      put(a.clav);
      // (shoulders: up with a breath in, down with the years)
      if (!now.far) face(a.clav, QA.setFromAxisAngle(F, side * (swell * 1.1 - h.drop + shock * 0.3 + hunch) * free).multiply(turned(a.clav, QB)));
      put(a.upper);
      if (now.far && busy < 0.004 && walking < 0.02 && !this.nearK) continue;
      // (walking, their own swing; at a run, their own way of carrying them: driven hard or hardly, elbows in or out)
      const more = ((h.swing[i]! - 1) * walking * (1 - running) + ((h.runSwing ?? 1) - 1) * running) * THREE.MathUtils.clamp(f, -0.7, 0.7), out = h.wide * own * (1 - running) + (h.runWide ?? 0) * running + shock * 0.35;
      QA.setFromAxisAngle(L, -more * free).premultiply(Q.setFromAxisAngle(F, side * out * free));
      face(a.upper, QA.multiply(turned(a.upper, QB)));
      const tuck = (h.runArms ?? 0) * running * free * (1 - busy);
      if (tuck > 0.004 || tuck < -0.004) { put(a.lower); face(a.lower, QA.setFromAxisAngle(L, -tuck).multiply(turned(a.lower, QB))); }
      // hands hang a little closed, each finger more than the one before (Hands); running, as loose or as tight as theirs are
      // (nobody's said: the clip's own half fist)
      // (a hand closes over half a second, whatever the feet do; and to a loose fist at most: a clenched one is for a fight)
      const said = h.runFist !== undefined, loose = free * (1 - busy) * (1 - (said ? 1 : 0.8) * this.closed), fist = said ? this.closed * free * (1 - busy) : 0;
      if (busy > 0.004) this.hold(a, this.rest!, busy, s);
      if (loose > 0.01 && this.nearK > 0) this.fingers.pose(i as 0 | 1, "rest", loose * this.nearK, 0.25 * Math.sin(this.lung * 0.37 + i * 2.1));
      if (fist > 0.01 && this.nearK > 0) this.fingers.pose(i as 0 | 1, "fist", fist * this.nearK, 0, 0.22 + 0.7 * h.runFist!);
    }
  }

  /**
   * A robe stands well off the hips, and a clip's hands hang as they would beside trousers: in a fidget or a look round
   * they went into the cloth to the wrist. An arm that hangs is held out as far as the robe reaches there; one that's
   * up, or in front, is left. (Somebody just standing has it from their stance.)
   */
  private offRobe(on: number, s: number, dt: number): void {
    const low = this.low, w = THREE.MathUtils.clamp((this.c.params.weight ?? 0), -1, 1);
    if (!low) return;
    put(low);
    A.setFromMatrixPosition(low.matrixWorld);
    const hips = 0.2 + 0.075 * Math.max(0, w) - 0.014 * Math.max(0, -w);
    for (let i = 0; i < 2; i++) {
      const a = this.arms[i]!, out = a.left ? 1 : -1, calf = this.calves[i];
      put(a.clav); put(a.upper); put(a.lower); put(a.hand);
      // (the middle of the hand, not its wrist)
      B.setFromMatrixPosition(a.hand.matrixWorld).addScaledVector(C.setFromMatrixPosition(a.lower.matrixWorld).sub(B).negate().normalize(), 0.08 * s);
      const down = (A.y - B.y) / s, ahead = Math.abs(D.copy(B).sub(A).dot(F)) / s, wide = (D.dot(L) * out) / s;
      // (all round it, about an oval; but hands that meet in front are meant to)
      const round = Math.sqrt(Math.max(0, 1 - (ahead / FRONT) ** 2)), beside = THREE.MathUtils.smoothstep(wide, 0.05, 0.12), hangs = THREE.MathUtils.smoothstep(down, -0.03, 0.08) * beside;
      let reach = hips + ROBE.hip;
      if (calf) { put(calf.parent!); put(calf); reach = Math.max(reach, (E.setFromMatrixPosition(calf.matrixWorld).sub(A).dot(L) * out) / s + ROBE.knee); }
      // (a foot up on a step spreads it further: the cloth itself is asked, beside the palm and the fingertips)
      const palm = this.c.robeBeside(B, E.copy(L).multiplyScalar(out), F), tips = this.c.robeBeside(D.copy(B).addScaledVector(C, 0.08 * s), E, F), past = palm === null ? tips : tips === null ? palm : Math.max(palm, tips);
      const arm = Math.max(0.3, C.setFromMatrixPosition(a.upper.matrixWorld).distanceTo(B) / s);
      let want = Math.max(0, (reach + ROBE.hand + 0.01) * round - wide) * hangs;
      // (reached forward, a hand has its thumb on the inside, over the cloth)
      if (past !== null) want = Math.max(want, (past / s + ROBE.hand + 0.04 * THREE.MathUtils.smoothstep(ahead, 0.2, 0.32)) * beside * THREE.MathUtils.smoothstep(down, -0.2, -0.05));
      // (never at once: the cloth may only just have begun to hang)
      const more = this.held[i]! += THREE.MathUtils.clamp(THREE.MathUtils.clamp(want / arm, 0, 0.42) * on - this.held[i]!, -1.6 * dt, 1.6 * dt);
      if (more < 0.002) continue;
      face(a.upper, QA.setFromAxisAngle(F, out * more).multiply(turned(a.upper, QB)));
      put(a.upper);
    }
  }

  /** Turn a joint: forward by `pitch`, round to the left by `yaw`, over to its right by `roll`, all in the world. */
  /** how much further forward a back wants to go to be at `up`, by how the clip has it now */
  private straighten(low: THREE.Object3D, neck: THREE.Object3D, up: number): number {
    put(neck);
    A.setFromMatrixPosition(neck.matrixWorld).sub(B.setFromMatrixPosition(low.matrixWorld));
    return THREE.MathUtils.clamp(up - Math.atan2(A.dot(F), A.y), -0.4, 0.8);
  }
  private twist(o: THREE.Object3D, pitch: number, yaw: number, roll: number, on: number): void {
    Q.setFromAxisAngle(L, pitch * on).multiply(QA.setFromAxisAngle(F, roll * on)).premultiply(QA.setFromAxisAngle(UP, yaw * on));
    face(o, Q.multiply(turned(o, QB)));
  }

  /** One arm at its rest, `k` of the way there from how it hangs. */
  private hold(a: Arm, what: Rest, k: number, s: number): void {
    const side = a.left ? 1 : -1, right = !a.left, chest = this.back[1]!, head = this.back[3]!, low = this.back[0]!, t = this.restT;
    let grip = 0.25;
    switch (what) {
      case "table":
        // sat at a table: the wrists on its edge either side of the plate, the hands lying easy on it, elbows down beside
        if (right) { this.both = THREE.MathUtils.clamp(this.both + (this.lone ? -this.step : this.step) / 0.45, 0, 1); k *= ease(this.both); if (k < 0.004) return; }
        T.copy(this.c.root.position).addScaledVector(F, this.edge + (right ? 0 : 0.02)).addScaledVector(L, side * 0.165 * s).y = this.top + 0.045 * s;
        P.copy(L).multiplyScalar(side * 0.55).addScaledVector(F, -0.25).y = -0.8;
        FING.copy(F).multiplyScalar(0.8).addScaledVector(L, -side * (right ? 0.55 : 0.45)).y = -0.04;
        PALM.copy(UP).negate();
        grip = 0.22;
        break;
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
      case "fold":
        // arms folded: each hand to the other elbow, the right arm over the left
        T.setFromMatrixPosition(chest.matrixWorld).addScaledVector(F, (right ? 0.215 : 0.185) * s).addScaledVector(L, -side * (right ? 0.105 : 0.085) * s).y -= (right ? 0.115 : 0.15) * s;
        P.copy(L).multiplyScalar(side).addScaledVector(F, 0.15).y = -0.75;
        FING.copy(L).multiplyScalar(-side).addScaledVector(UP, right ? 0.3 : 0.1).addScaledVector(F, -0.25);
        PALM.copy(F).negate().addScaledVector(UP, -0.2);
        grip = 0.3;
        break;
      case "beads":
        if (!right) return;
        // prayer beads, run through the fingers of the right hand in front of the hip
        T.setFromMatrixPosition(low.matrixWorld).addScaledVector(F, 0.2 * s).addScaledVector(L, -0.13 * s).y -= (0.07 - 0.005 * Math.sin(t * 2.6)) * s;
        P.copy(L).multiplyScalar(-0.7).addScaledVector(F, -0.6).y = -0.5;
        FING.copy(F).addScaledVector(L, 0.4).y = -0.1;
        PALM.copy(UP).multiplyScalar(0.75).addScaledVector(L, 0.65);
        this.bow = 0.03 * k;
        break;
      case "yawn": {
        if (!right) return;
        // a yawn behind the back of the hand: the head back as it comes, the chest filling
        const deep = ease((t - IN) / 0.5) * ease((this.restFor - LET_GO - t) / 0.6);
        T.setFromMatrixPosition(head.matrixWorld).addScaledVector(F, 0.15 * s).addScaledVector(L, -0.06 * s).y -= (0.085 - 0.012 * deep) * s;
        P.copy(F).multiplyScalar(0.25).addScaledVector(L, -0.35).y = -1;
        FING.copy(UP).multiplyScalar(0.75).addScaledVector(L, 0.6).addScaledVector(F, -0.3);
        PALM.copy(F).addScaledVector(L, -0.3);
        grip = 0.12;
        this.bow = -0.2 * deep * k;
        this.arch = 0.05 * deep * k;
        this.yawning = deep * k;
        break;
      }
      case "brow": {
        if (!right) return;
        // the brow wiped with the back of the hand, across from the right
        const u = ease((t - IN * 0.7) / 1.1);
        T.setFromMatrixPosition(head.matrixWorld).addScaledVector(F, 0.14 * s).addScaledVector(L, (-0.1 + 0.15 * u) * s).y += 0.07 * s;
        P.copy(L).multiplyScalar(-1).addScaledVector(F, 0.55).y = 0.05;
        FING.copy(L).addScaledVector(UP, 0.3).addScaledVector(F, -0.1);
        PALM.copy(F).addScaledVector(UP, -0.25);
        grip = 0.2;
        this.bow = 0.14 * k;
        break;
      }
      case "shield":
        if (!right) return;
        // out in the rain: the forearm up and the hand flat over the head like a roof, clear of the hair, shoulders up and the head down under it
        T.setFromMatrixPosition(head.matrixWorld).addScaledVector(F, 0.045 * s).addScaledVector(L, -0.07 * s).y += 0.215 * s;
        P.copy(L).multiplyScalar(-1).addScaledVector(F, 0.35).y = 0.1;
        FING.copy(L).addScaledVector(F, 0.1);
        PALM.copy(UP).negate().addScaledVector(F, 0.2);
        grip = 0.06;
        this.bow = 0.2 * k;
        this.hunch = 0.13 * k;
        break;
      case "mouth":
        if (!right) return;
        // in blowing dust: the palm over the nose and mouth, the fingers across to the far cheek (set by the face, whichever way it's turned)
        this.facing(head);
        FING.copy(HL).addScaledVector(HU, 0.2).normalize();
        T.setFromMatrixPosition(head.matrixWorld).addScaledVector(HF, 0.128 * s).addScaledVector(HU, -0.052 * s).addScaledVector(FING, -0.08 * s);
        P.copy(L).multiplyScalar(-0.7).addScaledVector(F, 0.3).y = -1;
        PALM.copy(HF).negate();
        grip = 0.16;
        this.bow = 0.1 * k;
        break;
      case "phone":
        if (right) return;
        // a phone in the left hand, held up in front of the chest and read, the head down to it
        // (across the hand, which is held so that its top's up: phone.ts)
        T.setFromMatrixPosition(chest.matrixWorld).addScaledVector(F, 0.23 * s).addScaledVector(L, 0.11 * s).y -= 0.11 * s;
        P.copy(L).multiplyScalar(0.3).addScaledVector(F, -0.25).y = -1;
        FING.copy(F).multiplyScalar(0.85).addScaledVector(L, -0.45).addScaledVector(UP, 0.29);
        PALM.copy(F).multiplyScalar(-0.48).addScaledVector(UP, 0.77).addScaledVector(L, -0.42);
        this.bow = 0.34 * k;
        break;
      case "call":
        if (right) return;
        // or at the left ear, the elbow down in front, the head a little over to it
        this.facing(head);
        T.setFromMatrixPosition(head.matrixWorld).addScaledVector(HL, 0.076 * s).addScaledVector(HF, 0.08 * s).addScaledVector(HU, -0.125 * s);
        P.copy(L).multiplyScalar(0.45).addScaledVector(F, 0.35).y = -1;
        FING.copy(HU).multiplyScalar(0.83).addScaledVector(HF, -0.36).addScaledVector(HL, 0.42);
        PALM.copy(HL).multiplyScalar(-0.88).addScaledVector(HU, 0.29).addScaledVector(HF, -0.37);
        this.cock = 0.09 * k;
        break;
      case "neck":
        if (!right) return;
        // a hand to the back of the neck, rubbing it, the head down
        T.setFromMatrixPosition(head.matrixWorld).addScaledVector(F, -0.105 * s).addScaledVector(L, (-0.035 + 0.012 * Math.sin(t * 5.5)) * s).y -= (0.07 + 0.01 * Math.cos(t * 5.5)) * s;
        P.copy(L).multiplyScalar(-1).addScaledVector(F, 0.5).y = 0.35;
        FING.copy(L).multiplyScalar(0.8).addScaledVector(F, -0.25).y = -0.3;
        PALM.copy(F).addScaledVector(UP, -0.2);
        grip = 0.3;
        this.bow = 0.2 * k;
        break;
      case "stretch": {
        // the hands joined over the head and pushed up, palms to the sky, elbows out, the back arched and the head back: held a moment, and down
        const up = ease((t - IN * 0.5) / 1) * ease((this.restFor - LET_GO * 0.6 - t) / 0.9);
        T.setFromMatrixPosition(head.matrixWorld).addScaledVector(L, side * (0.11 - 0.08 * up) * s).addScaledVector(F, (0.14 - 0.15 * up) * s).y += (0.02 + 0.2 * up) * s;
        P.copy(L).multiplyScalar(side).addScaledVector(F, 0.3).y = 0.15 - 0.1 * up;
        FING.copy(L).multiplyScalar(-side).addScaledVector(UP, 0.3);
        PALM.copy(UP).multiplyScalar(0.25 + 0.75 * up).addScaledVector(F, 0.7 * (1 - up));
        grip = 0.2;
        this.bow = -0.2 * up * k;
        this.arch = 0.1 * up * k;
        break;
      }
      case "arch": {
        // both hands to the small of the back, and a lean back over them to ease it
        const up = ease((t - IN * 0.6) / 0.8) * ease((this.restFor - LET_GO - t) / 0.7);
        T.setFromMatrixPosition(low.matrixWorld).addScaledVector(F, -0.125 * s).addScaledVector(L, side * 0.075 * s).y -= 0.07 * s;
        P.copy(L).multiplyScalar(side * 0.9).addScaledVector(F, -0.8).y = 0.05;
        FING.copy(L).multiplyScalar(-side * 0.35).addScaledVector(F, -0.1).y = -1;
        PALM.copy(F);
        grip = 0.12;
        this.bow = -0.2 * up * k;
        this.arch = 0.15 * up * k;
        break;
      }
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
    // (by way of the arm held out to the side, and the forearm by way of the arm being straight. From wherever the clip
    // has it straight there, an arm the other way about can go round either side: a hair's difference, and it flew
    // round the other)
    this.point(a.upper, S.subVectors(B, A), VIA.copy(L).multiplyScalar(side).addScaledVector(F, 0.6).addScaledVector(UP, -0.5));
    this.point(a.upper, S.copy(VIA), E.sub(A)); VIA.copy(E);
    put(a.lower); put(a.hand);
    B.setFromMatrixPosition(a.lower.matrixWorld);
    C.setFromMatrixPosition(a.hand.matrixWorld);
    this.point(a.lower, S.subVectors(C, B), VIA);
    this.point(a.lower, S.copy(VIA), E.copy(A).addScaledVector(D, d).sub(B));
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
    if (this.nearK > 0) {
      let roll = Math.atan2(D.crossVectors(S, P).dot(E), S.dot(P));
      // (over the way it's been going: as much as half a turn, a hair's difference had it roll the other way. And
      // with the palm facing along the forearm there's no saying how far, so as it was; and never over in a frame)
      const sure = THREE.MathUtils.smoothstep(Math.min(P.lengthSq(), S.lengthSq()), 0.03, 0.12);
      if (a.rolled !== null) {
        const by = (roll - a.rolled + 2 * Math.PI * Math.round((a.rolled - roll) / (2 * Math.PI))) * sure, most = 4 * this.step;
        roll = a.rolled + THREE.MathUtils.clamp(by, -most, most);
      }
      a.rolled = THREE.MathUtils.clamp(roll, -4.5, 4.5);
      face(a.lower, QB.premultiply(Q.setFromAxisAngle(E, THREE.MathUtils.clamp(roll, -1.5, 1.5) * 0.7 * this.nearK)));
    }
    face(a.hand, QA);
    // (from across the street nobody sees a finger, or the forearm rolled over)
    // (a phone has its own hold: the thumb at work on it by fits and starts, reading)
    if (this.nearK > 0) {
      if (what === "phone" || what === "call") this.fingers.pose(0, "phone", k * this.nearK, what === "call" ? 0 : Math.max(0, Math.sin(this.restT * 0.9 + this.lung * 0.2)) * Math.sin(this.restT * 9));
      // (the beads: from finger to finger by the thumb, one and then the next)
      else if (what === "beads") this.fingers.pose(1, "beads", k * this.nearK, Math.sin(t * 2.6));
      else this.fingers.pose(a.left ? 0 : 1, "fist", k * this.nearK, 0, grip * 1.35);
    }
    roundOneWay(WAS[0], a.upper.quaternion, k, a.went[0]);
    roundOneWay(WAS[1], a.lower.quaternion, k, a.went[1]);
    roundOneWay(WAS[2], a.hand.quaternion, k, a.went[2]);
    if (what === "phone" || what === "call") {
      put(a.upper); put(a.lower); put(a.hand);
      this.phone.setFromMatrixPosition(a.hand.matrixWorld);
      this.phoneShown = k;
      this.atEar = what === "call" ? k : 0;
    }
    if (what === "beads") {
      // (they hang from between the thumb and the first finger)
      put(a.upper); put(a.lower); put(a.hand);
      gripAt(a.hand, false, "beads", s, this.beads);
      this.beadsShown = k;
    }
  }

  /** Which way the face looks, its left and its up (HF, HL, HU), from the head's bone: that one's own y leans 6° forward of the head's up. */
  private facing(head: THREE.Object3D): void {
    const e = head.matrixWorld.elements, n = 1 / Math.hypot(e[0]!, e[1]!, e[2]!);
    HL.set(e[0]!, e[1]!, e[2]!).multiplyScalar(n);
    HU.set(e[4]! * 0.994 - e[8]! * 0.11, e[5]! * 0.994 - e[9]! * 0.11, e[6]! * 0.994 - e[10]! * 0.11).multiplyScalar(n);
    HF.set(e[4]! * 0.11 + e[8]! * 0.994, e[5]! * 0.11 + e[9]! * 0.994, e[6]! * 0.11 + e[10]! * 0.994).multiplyScalar(n);
  }

  /** Swing a bone so that what lay along `from` lies along `to`. */
  private point(o: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3): void {
    Q.setFromUnitVectors(from.normalize(), P0.copy(to).normalize());
    face(o, Q.multiply(turned(o, QB)));
  }
}
const P0 = new THREE.Vector3(), VIA = new THREE.Vector3();

/** how far an arm is swung forward (+) or back of hanging straight, radians */
function swingOf(a: Arm): number {
  const u = a.upper.matrixWorld.elements, l = a.lower.matrixWorld.elements, x = l[12]! - u[12]!, y = l[13]! - u[13]!, z = l[14]! - u[14]!;
  return Math.atan2(x * F.x + z * F.z, Math.max(0.02, -y));
}

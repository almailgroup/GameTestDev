import * as THREE from "three";
import type { CharacterAssets } from "../../engine/character/assets";
import { Character } from "../../engine/character/Character";
import { rng } from "../../engine/character/params";
import { personFor, type Where } from "../../engine/character/people/look";
import { capsuleFor } from "../../engine/physics/CharacterBody";
import { FOOT_IK, FootIK, type GroundProbe, type StrideWarp } from "../../engine/animation/FootIK";
import { StandPose } from "../../engine/animation/StandPose";
import { tiltHips, uprightFor } from "../../engine/animation/Posture";
import { Awareness, type Threat } from "../../engine/animation/Awareness";
import { GroundClamp } from "../../engine/animation/GroundClamp";
import { HitSpring } from "../../engine/animation/HitSpring";
import { LAYER_PEOPLE, type Body, type PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import { PART_SHAPES } from "../../engine/ragdoll/Ragdoll";
import { ActiveRagdoll, REFLEXES, type ReflexSettings } from "../../engine/ragdoll/ActiveRagdoll";
import { clipRoot } from "../../engine/motion/clipRoot";
import { GET_UPS, getUpClip, getUpFrom, getUpTime, standFrom } from "../../engine/ragdoll/handBack";
import { hitClip } from "../../engine/animation/hitClips";
import { Punch } from "../../engine/combat/Punch";
import { MATCH, matchDatabase, MotionMatcher, type RootStep } from "../../engine/motion/Matcher";
import { STRIDE } from "../../engine/player/Player";
import { Sip } from "../../world/life/Sip";
import type { MotionDatabase } from "../../engine/motion/Database";

/**
 * People walking around the plain south of the course: each made from a seed, wandering between
 * random spots, now and then stopping to stand, talk or look at their phone. They steer around each
 * other and around the player.
 *
 * Each has a capsule in the physics world that moves with them (kinematic: they push, they aren't
 * pushed), so the player bumps into them.
 *
 * Punched or barged into, they become physical: an active ragdoll (engine/ragdoll/ActiveRagdoll) that
 * takes the blow, staggers and steps to catch itself. If that's enough they get their balance back and
 * run off; if not (a hard blow, or one too many) they fall, bracing with their arms, or drop limp if
 * knocked out by a blow to the head. Once down and still they get up from however they landed.
 */

/** the Unreal sample's clips in place of the built-in ones (the player's walk, run and stand) */
const UNREAL: Record<string, string> = {
  Walk_Loop: "M_Neutral_Walk_Loop_F",
  Jog_Fwd_Loop: "M_Neutral_Run_Loop_F",
  Idle_Loop: "M_Relaxed_Stand_Idle_Loop",
};
/** the sample's idle breaks (a fidget, a stretch, a look round, from standing back to standing): loiterers and onlookers */
const IDLE_BREAKS = [
  ...[1, 2, 3, 4, 5, 6].map(i => `M_Neutral_Stand_Idle_Break_v0${i}`),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(i => `M_Relaxed_Stand_Idle_Break_v${String(i).padStart(2, "0")}`),
];

/**
 * Who someone is, which shapes how they go about: how fast they walk, how often and how long they
 * stop, how far they go, how much room they keep, whether they look at people passing, and what they
 * do when a fight starts near them.
 */
export interface Persona {
  kind: "stroller" | "commuter" | "loiterer" | "jogger" | "nervous";
  /** chance of stopping a while on arriving somewhere */
  stops: number;
  /** how long a stop lasts, s */
  stand: [number, number];
  /** at least this far to the next place they head for, m */
  far: number;
  /** room they keep from others (centre to centre), m */
  space: number;
  /** 0 … 1: how much they look at someone passing close */
  look: number;
  /** a fight near them: run off, stop and watch, or carry on */
  onFight: "flee" | "watch" | "ignore";
}
const PERSONAS: [number, Omit<Persona, "space"> & { pace: [number, number]; space: [number, number] }][] = [
  [0.34, { kind: "stroller", stops: 0.55, stand: [3, 9], far: 4, look: 0.6, onFight: "watch", pace: [0.84, 0.98], space: [0.7, 0.85] }],
  [0.24, { kind: "commuter", stops: 0.08, stand: [1.5, 3], far: 14, look: 0.15, onFight: "ignore", pace: [1.04, 1.16], space: [0.6, 0.7] }],
  [0.15, { kind: "loiterer", stops: 0.85, stand: [7, 16], far: 3, look: 0.8, onFight: "watch", pace: [0.8, 0.92], space: [0.75, 0.9] }],
  [0.11, { kind: "jogger", stops: 0.12, stand: [2, 4], far: 16, look: 0.1, onFight: "ignore", pace: [0.95, 1.05], space: [0.8, 0.95] }],
  [0.16, { kind: "nervous", stops: 0.3, stand: [2, 5], far: 6, look: 0.9, onFight: "flee", pace: [0.95, 1.08], space: [0.95, 1.15] }],
];
function persona(r: () => number): { p: Persona; pace: number } {
  let x = r(), i = 0;
  while (i < PERSONAS.length - 1 && x > PERSONAS[i]![0]) { x -= PERSONAS[i]![0]; i++; }
  const d = PERSONAS[i]![1];
  const lerp = (a: [number, number]) => a[0] + r() * (a[1] - a[0]);
  return { p: { kind: d.kind, stops: d.stops, stand: d.stand, far: d.far, look: d.look, onFight: d.onFight, space: lerp(d.space) }, pace: lerp(d.pace) };
}
/** where they wander, unless told otherwise (`Crowd.zone`) */
const ZONE = { x0: -22, x1: 22, z0: 3, z1: 26 };

export interface Walker {
  c: Character;
  seed: number;
  /** moves in the sample's Relaxed style once those clips have loaded (about two in five people) */
  relaxedReady?: boolean;
  /** playing one of the sample's idle breaks until then (standing) */
  fidgetUntil?: number;
  /** who they are (see Persona) */
  persona: Persona;
  /** somewhere they're watching (a fight), and how much they're looking at it now (0 … 1) */
  watch?: THREE.Vector3;
  lookK: number;
  mode: "walk" | "stand" | "lineup" | "held" | "physical" | "getup" | "hit" | "fight";
  walk: string;
  idle: string;
  pace: number;
  target: THREE.Vector2;
  /** motion matching moves them (near the camera): the matcher, whether it has them, the search last drawn */
  mm?: MotionMatcher;
  matching?: boolean;
  /** how much of the clips' stride they take (stride warping, as the player: see STRIDE), eased */
  strideK?: number;
  stride?: StrideWarp;
  contact?: [boolean | null, boolean | null];
  /** how much straighter than the clip they walk (radians, eased) */
  upright?: number;
  /** level ground at their feet: what the feet stand on out where the real ground isn't looked up */
  flat?: GroundProbe;
  mmShown?: number;
  matchedNow?: boolean;
  heading: number;
  until: number;
  /** where to stand in the line-up */
  slot?: THREE.Vector2;
  /** their capsule in the physics world */
  body?: Body;
  /** how close to falling over they are, 0 … 1 (blows add to it; it wears off) */
  balance: number;
  /** how fast they're sliding to a stop, m/s on the ground (just after standing up) */
  knock: THREE.Vector2;
  /** while their body is physics (hit, stumbling, falling, down) */
  active?: ActiveRagdoll;
  /** seconds until they can be barged into again */
  bumped: number;
  /** stepping out of the player's way (the sample's avoidance clips), and when they last did */
  dodge?: { clip: THREE.AnimationClip; t: number; end: number; heading: number };
  dodged?: number;
  /** where the last blow came from */
  from: THREE.Vector3;
  /** running away from a fight */
  fleeing: boolean;
  /** 0 … 1: hit, they fight back if this is under the panel's "fight back" share */
  temper: number;
  /** their punches (once they've fought) */
  punch?: Punch;
  /** seconds until their next punch, and since they started fighting */
  cooldown: number;
  fightTime: number;
  /** how fast they're walking now, m/s (they speed up and slow down; the clip plays to match) */
  v: number;
  /** their feet on the ground (near the camera) */
  ik?: FootIK;
  stand?: StandPose;
  aware?: Awareness;
  clamp?: GroundClamp;
  /** a blow rocking the upper body */
  spring?: HitSpring;
  /** where they last looked */
  lookAt?: THREE.Vector3;
  /** a way they've been sent along (see `Crowd.go`): the points still to pass after `target`, in order */
  route?: THREE.Vector2[];
  /** nearing the next point of it: may they cut the corner there (nothing in the way)? (not yet asked, if undefined) */
  cut?: boolean;
  /** how near the end of that way counts as there, m, and how briskly they walk it (1: their own pace) */
  near?: number;
  ease?: number;
  /** standing: the way to face, the spot to keep to (a step back onto it if they come more than `slack` m off it), and someone or something to look at */
  face?: number;
  post?: THREE.Vector2;
  slack?: number;
  gaze?: THREE.Vector3;
  /** standing: idle breaks a second, in place of their persona's */
  fidget?: number;
  stepping?: boolean;
  /** sitting (standing's the mode): the clip they hold */
  seat?: string;
  /** a coffee or a tea in hand (their director gives them one), sipped now and then (see world/life/Sip) */
  cup?: "coffee" | "tea";
  sip?: Sip;
  /** not out just now (fewer people are about at night): not drawn, not moved, not solid */
  away?: boolean;
  /** what their director has them doing (its own notes) */
  task?: unknown;
}

/**
 * Who decides where people go and what they do there (playground/crowd/CityLife), in place of
 * wandering the square. The crowd still moves them, and still has them when they're hit or fighting.
 */
export interface Director {
  /** it has them now (not while the player's out of town: then they're the crowd's own again) */
  readonly awake: boolean;
  /** someone has nothing to do (done standing, got away, let go): true if they've been given something */
  free(w: Walker): boolean;
  /** someone reached the end of the way they were sent along */
  arrived(w: Walker): void;
  /** somewhere to run to from (x, z), about (dx, dz) away, with nothing in between; null: anywhere */
  fleeTo(w: Walker, dx: number, dz: number): THREE.Vector2 | null;
  /** can someone step from a to b: nothing solid there or in between? */
  step(ax: number, az: number, bx: number, bz: number): boolean;
  /** everyone has been replaced */
  reset(): void;
}

const LOOK = new THREE.Vector3(), LOOK2 = new THREE.Vector3(), SIDE = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const QP = new THREE.Quaternion(), QB = new THREE.Quaternion(), QY = new THREE.Quaternion(), QX = new THREE.Quaternion();

/**
 * Who the crowd fights (the player): where they are, whether they're down, and what happens when a
 * punch reaches them (true if it landed).
 */
export interface Foe {
  readonly at: THREE.Vector3;
  readonly down: boolean;
  /** their head (for aiming at) */
  head(out: THREE.Vector3): THREE.Vector3;
  hit(fist: THREE.Vector3, dir: THREE.Vector3, impulse: number, elbow: THREE.Vector3, who: Walker): boolean;
}

/** Where a punch landed. */
export interface Strike {
  who: Walker;
  part: "head" | "chest" | "belly";
  point: THREE.Vector3;
  outcome: Outcome;
}

export interface FightSettings {
  /** how much it takes to knock someone down (1 = default; 2 = twice as much) */
  toughness: number;
  /** a blow that rocks them less than this (0 … 1) is taken standing, with a hit clip; more and their body takes it with physics */
  flinch: number;
  /** the share of people who fight back when hit (0 … 1) */
  fightBack: number;
  /** how hard the crowd punches, as a share of the player's punches */
  strength: number;
}

export const FIGHT: FightSettings = { toughness: 1, flinch: 0.6, fightBack: 0.5, strength: 0.5 };


/**
 * Where a fist (and the forearm behind it, from `elbow`) meets a body: the head, chest or belly,
 * and the point it touches; null if it doesn't.
 */
export function strikeZone(c: Character, fist: THREE.Vector3, elbow?: THREE.Vector3): { part: Strike["part"]; point: THREE.Vector3; gap: number } | null {
  const line = new THREE.Line3(elbow ?? fist, fist);
  const v = new THREE.Vector3(), near = new THREE.Vector3();
  const k = c.params.height / 175;
  let best: { part: Strike["part"]; point: THREE.Vector3; gap: number } | null = null;
  for (const [part, bone, r] of [["head", "Head", 0.13], ["chest", "spine_03", 0.19], ["belly", "spine_01", 0.18]] as const) {
    const b = c.bone(bone);
    if (!b) continue;
    // the head bone sits at the neck: the head's middle is a little above it
    b.getWorldPosition(v);
    if (part === "head") v.y += 0.08 * k;
    line.closestPointToPoint(v, true, near);
    // the fist itself is about 5 cm across
    const d = v.distanceTo(near) - r * k - 0.05;
    if (d < 0.04 && (!best || d < best.gap)) best = { part, point: near.clone(), gap: d };
  }
  return best;
}

/** Where on a body something struck: the head, chest or belly, an arm or a leg. */
export type HitPart = Strike["part"] | "arm" | "leg";

const SEG = new THREE.Line3(), PA = new THREE.Vector3(), PB = new THREE.Vector3(), NEAR = new THREE.Vector3();
/** the body as capsules: part, the bones at each end (one bone: a ball), and radius for a 1.75 m person */
const ZONES: [HitPart, string, string | null, number][] = [
  ["head", "Head", null, 0.12], ["chest", "spine_03", "neck_01", 0.17], ["belly", "pelvis", "spine_02", 0.17],
  ["arm", "upperarm_l", "lowerarm_l", 0.055], ["arm", "lowerarm_l", "hand_l", 0.045],
  ["arm", "upperarm_r", "lowerarm_r", 0.055], ["arm", "lowerarm_r", "hand_r", 0.045],
  ["leg", "thigh_l", "calf_l", 0.08], ["leg", "calf_l", "foot_l", 0.055],
  ["leg", "thigh_r", "calf_r", 0.08], ["leg", "calf_r", "foot_r", 0.055],
];

/**
 * What part of a body a ball (centre `p`, radius `r`) is touching, or nearly (`slack` metres): the
 * nearest of the body's capsules, with the point on it. Null if it's clear of them all.
 */
export function bodyZone(c: Character, p: THREE.Vector3, r: number, slack = 0.08, came?: THREE.Vector3): { part: HitPart; point: THREE.Vector3; gap: number } | null {
  // given the way it came, look along its path: the part it was heading into (it may have bounced off
  // something a moment before reaching the body, so where it is now can be beside the part)
  if (came && came.lengthSq() > 1e-6) {
    const d = came.clone().normalize();
    let best: { part: HitPart; point: THREE.Vector3; gap: number } | null = null;
    for (let s = -0.35; s <= 0.45; s += 0.05) {
      const z = bodyZone(c, p.clone().addScaledVector(d, s), r, slack);
      if (z && (!best || z.gap < best.gap)) best = z;
    }
    return best;
  }
  const k = c.params.height / 175;
  let best: { part: HitPart; point: THREE.Vector3; gap: number } | null = null;
  for (const [part, a, b, rad] of ZONES) {
    const ba = c.bone(a);
    if (!ba) continue;
    ba.getWorldPosition(PA);
    if (part === "head") PA.y += 0.08 * k;
    if (b) { const bb = c.bone(b); if (!bb) continue; bb.getWorldPosition(PB); } else PB.copy(PA);
    SEG.set(PA, PB).closestPointToPoint(p, true, NEAR);
    const gap = NEAR.distanceTo(p) - rad * k - r;
    if (gap < slack && (!best || gap < best.gap)) best = { part, point: NEAR.clone(), gap };
  }
  return best;
}

/** What a blow did to them. */
export type Outcome = "stagger" | "fall" | "knockout";

export class Crowd {
  readonly people: Walker[] = [];
  private time = 0;
  private lined = false;

  /** what's flying about (set each frame): people near enough to see look at it and cover up */
  threats: Threat[] = [];
  gravity = 9.81;
  /** the player, steered around */
  readonly avoid = new THREE.Vector3(1e6, 0, 1e6);
  /** where the camera was last */
  private readonly eye = new THREE.Vector3();
  /** the floor, for bodies that are physics */
  ground?: GroundProbe;
  /** where they wander: x x0 … x1, z z0 … z1 */
  zone = { ...ZONE };
  /** how their bodies react (shared with the panel) */
  reflexes: ReflexSettings = REFLEXES;
  /** fighting (shared with the panel) */
  fight: FightSettings = FIGHT;
  /** who they fight when hit (the player), if anyone */
  foe: Foe | null = null;
  /** what happened in a fight lately, for the readout */
  lastFight = "";
  /** what kind of place a spot is, for who's about there and what they wear (nothing said: any street) */
  whereAt: ((x: number, z: number) => Where) | null = null;
  /** who sends them about the city, if anyone (without one they wander `zone`) */
  director: Director | null = null;
  private get led(): Director | null {
    return this.director?.awake ? this.director : null;
  }

  constructor(private readonly scene: THREE.Scene, private readonly assets: CharacterAssets, private readonly world?: PhysicsWorld) {
    this.db = matchDatabase("stand", this.moves(), assets.bodies.male.scene);
  }

  /** the Unreal sample's standing and moving clips, for motion matching */
  private readonly db: MotionDatabase | null;
  /**
   * The sample's clips to match from: not its lean and head-turn poses. Those are filed with the
   * walks and runs, so they'd be matched too: picked from a standstill they're held, and whoever
   * was setting off stays where they are, leaning.
   */
  private moves(): Map<string, THREE.AnimationClip> {
    const all = this.assets.clips;
    if (this.movesOf !== all.size) {
      this.movesOf = all.size;
      for (const [name, clip] of all) if (!/_Poses?_/.test(name)) this.moveClips.set(name, clip);
    }
    return this.moveClips;
  }
  private readonly moveClips = new Map<string, THREE.AnimationClip>();
  private movesOf = -1;
  private readonly step: RootStep = { dx: 0, dz: 0, dyaw: 0 };
  /** within this far of the camera people move by motion matching (everyone, however far) */
  static matchNear = Infinity;

  /** can motion matching move this person now (the clips are there, and they're near enough to see) */
  private canMatch(w: Walker, cam: THREE.Vector3): boolean {
    if (!this.db) return false;
    const d = w.c.root.position.distanceTo(cam);
    return d < (w.matching ? Crowd.matchNear + 5 : Crowd.matchNear);
  }

  /**
   * Move by motion matching, as the player does: asking for velocity (vx, vz) m/s and to face `yaw`,
   * the matcher picks the sample's frame that best gets there from the pose now (starts, stops,
   * turns on the spot, pivots, loops) and the clip's own motion moves the body.
   */
  private matchMove(w: Walker, vx: number, vz: number, yaw: number, dt: number): void {
    const c = w.c, p = c.root.position, s = c.scale;
    // about two in five people walk in the Relaxed style, once its clips have loaded in the background
    if (!w.relaxedReady && ((Math.imul(w.seed | 0, 2654435761) >>> 0) % 5) < 2) {
      const relaxed = matchDatabase("stand", this.moves(), this.assets.bodies.male.scene, "Relaxed");
      if (relaxed) { w.mm = Object.assign(new MotionMatcher(relaxed), { tuning: { ...MATCH, searchEvery: 0.15 } }); w.matching = false; w.relaxedReady = true; }
    }
    const mm = (w.mm ??= Object.assign(new MotionMatcher(this.db!), { tuning: { ...MATCH, searchEvery: 0.15 } }));
    if (!w.matching) {
      const vx0 = Math.sin(w.heading) * w.v, vz0 = Math.cos(w.heading) * w.v;
      const start = w.v < 0.5 * s ? undefined : w.v < 2.8 * s ? UNREAL.Walk_Loop : UNREAL.Jog_Fwd_Loop;
      mm.reset(p.x, p.z, w.heading, vx0, vz0, start);
      w.matching = true;
    }
    // a natural pace on a shorter stride (the feet are warped to match: see the foot placement below)
    const asked = Math.hypot(vx, vz) / s;
    const wantK = asked < 0.05 ? (w.strideK ?? STRIDE.walk) : asked < 2.8 ? STRIDE.walk : STRIDE.run;
    const K = (w.strideK = (w.strideK ?? wantK) + (wantK - (w.strideK ?? wantK)) * (1 - Math.exp(-dt / 0.35)));
    const st = mm.step(dt, { x: p.x, z: p.z, yaw: w.heading }, { vx: vx * K, vz: vz * K, yaw }, s * K, this.step);
    p.x += st.dx;
    p.z += st.dz;
    w.heading = Math.atan2(Math.sin(w.heading + st.dyaw), Math.cos(w.heading + st.dyaw));
    c.root.rotation.set(0, w.heading, 0);
    w.v = Math.hypot(st.dx, st.dz) / Math.max(1e-4, dt);
    const info = mm.db.clips[mm.clip]!;
    const jumped = mm.jumps !== w.mmShown;
    w.mmShown = mm.jumps;
    c.playAt(info.name, mm.time, MATCH.blend, jumped);
    w.matchedNow = true;
  }

  /** do they stand by motion matching (their idle is the sample's) */
  private matchesIdle(w: Walker, cam: THREE.Vector3): boolean {
    return w.idle === this.unreal("Idle_Loop") && this.canMatch(w, cam);
  }

  /**
   * Standing still and the player comes right up to them: step out of the way, with the sample's
   * avoidance clip that moves them most nearly away from the player (Avoidance/avoid_idle_move_*).
   */
  private startDodge(w: Walker): boolean {
    const p = w.c.root.position, s = w.c.scale;
    const ax = p.x - this.avoid.x, az = p.z - this.avoid.z, d = Math.hypot(ax, az);
    if (d > 0.95 * s || d < 1e-3 || this.time < (w.dodged ?? -9) + 2.5 || w.watch) return false;
    // away from the player, in their own frame (+x to their left, +z ahead)
    const h = w.heading, lx = (ax * Math.cos(h) - az * Math.sin(h)) / d, lz = (ax * Math.sin(h) + az * Math.cos(h)) / d;
    let best: THREE.AnimationClip | null = null, score = -Infinity;
    for (const [name, clip] of this.assets.clips) {
      if (!/^M_Neutral_avoid_idle_move_0_6m_/.test(name)) continue;
      const e = clipRoot(clip, clip.duration), n = Math.hypot(e.x, e.z);
      if (n < 1e-3) continue;
      const sc = (e.x * lx + e.z * lz) / n;
      if (sc > score) { score = sc; best = clip; }
    }
    if (!best) return false;
    w.dodge = { clip: best, t: 0, end: best.duration - 0.35, heading: h };
    w.dodged = this.time;
    w.c.play(best.name, 0.25);
    return true;
  }

  private dodgeStep(w: Walker, dt: number): void {
    const dg = w.dodge!, s = w.c.scale;
    const a = clipRoot(dg.clip, dg.t);
    dg.t += dt;
    const b = clipRoot(dg.clip, dg.t);
    const lx = (b.x - a.x) * s, lz = (b.z - a.z) * s, h = dg.heading;
    w.c.root.position.x += lx * Math.cos(h) + lz * Math.sin(h);
    w.c.root.position.z += -lx * Math.sin(h) + lz * Math.cos(h);
    w.v = 0;
    if (dg.t >= dg.end) {
      w.dodge = undefined;
      // back to standing by motion matching, from wherever the clip left them
      w.matching = false;
    }
  }

  /** Replace everyone with `count` new people, from seeds derived from `seed`. */
  fill(count: number, seed: number): void {
    for (const w of this.people) { w.active?.dispose(); w.c.dispose(); if (w.body) this.world?.remove(w.body); }
    this.people.length = 0;
    const r = rng(seed);
    for (let i = 0; i < count; i++) {
      const s = Math.floor(r() * 2 ** 31);
      const pr = rng(s ^ 0x5bd1e995);
      const spot = this.spot(pr);
      const c = new Character(this.assets, personFor(s, this.whereAt?.(spot.x, spot.y)));
      // (on the ground there: the square's paving is a step above the ground it's laid on)
      c.root.position.set(spot.x, this.ground?.(spot.x, spot.y, 1.5, 4)?.y ?? 0, spot.y);
      const walker = this.walkerFor(c, s, pr);
      if (walker.persona.kind === "jogger") c.apply(personFor(s, { ...this.whereAt?.(spot.x, spot.y), jogging: true }));
      c.root.rotation.set(0, walker.heading, 0);
      c.play(walker.walk, 0, this.paceOf(walker, walker.walk));
      // start each at a different point of their walk
      c.update(pr() * 2);
      this.scene.add(c.root);
      if (this.world) {
        const cap = capsuleFor(c.params.height / 100, c.params.weight, c.params.muscle, c.mass);
        walker.body = this.world.addStandingCapsule(cap.radius * 0.9, cap.height, c.root.position, { motion: "kinematic", layer: LAYER_PEOPLE });
      }
      this.people.push(walker);
    }
    this.lined = false;
    this.director?.reset();
  }

  /** Someone new: `c`, made from seed `s` (who they are drawn from `pr`). */
  private walkerFor(c: Character, s: number, pr: () => number): Walker {
    const who = persona(pr);
    return {
      c, seed: s, mode: "walk",
      persona: who.p,
      lookK: 0,
      walk: this.unreal(who.p.kind === "jogger" ? "Jog_Fwd_Loop" : "Walk_Loop"),
      // they all stand with the sample's idle (by motion matching); loiterers fidget now and then
      idle: this.unreal("Idle_Loop"),
      pace: who.pace,
      target: this.spot(pr),
      heading: pr() * Math.PI * 2,
      until: 0,
      balance: 0,
      knock: new THREE.Vector2(),
      from: new THREE.Vector3(),
      fleeing: false,
      bumped: 0,
      // nervous people never fight back
      temper: who.p.kind === "nervous" ? 1 : pr(),
      cooldown: 0,
      fightTime: 0,
      v: 0,
    };
  }

  /**
   * Take in someone who was somewhere else (a driver pulled out of their car): `c`, made from seed
   * `seed`, standing where they are now. They take the place of someone who's away (that one's
   * body is handed back, `spare`, to be someone else), or join the crowd if nobody is. `shove`: a
   * push at once, from `at` (world, N·s): they stagger, maybe go down, get up and run off away from
   * there. Someone taken in this way never fights back.
   */
  adopt(c: Character, seed: number, shove?: { j: THREE.Vector3; at: THREE.Vector3; stun: number }): { walker: Walker; spare: Character | null } {
    const fresh = this.walkerFor(c, seed, rng(seed ^ 0x5bd1e995));
    fresh.temper = 1;
    const q = c.root.quaternion;
    fresh.heading = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
    let w = this.people.find(o => o.away && o.mode !== "held" && o.mode !== "lineup");
    let spare: Character | null = null;
    if (w) {
      // (the same walker, for whoever directs them, with a new body and who they are)
      spare = w.c;
      spare.root.removeFromParent();
      w.active?.dispose();
      if (w.body) this.world?.remove(w.body);
      const keep = w as unknown as Record<string, unknown>;
      for (const k of Object.keys(keep)) if (!(k in fresh)) delete keep[k];
      Object.assign(w, fresh);
    } else this.people.push(w = fresh);
    if (c.root.parent !== this.scene) this.scene.add(c.root);
    c.root.visible = true;
    c.root.rotation.set(0, w.heading, 0);
    w.away = false;
    w.mode = "walk";
    w.target.set(c.root.position.x, c.root.position.z);
    if (this.world) {
      const cap = capsuleFor(c.params.height / 100, c.params.weight, c.params.muscle, c.mass);
      w.body = this.world.addStandingCapsule(cap.radius * 0.9, cap.height, c.root.position, { motion: "kinematic", layer: LAYER_PEOPLE });
    }
    if (shove) {
      w.from.copy(shove.at);
      w.bumped = 1.2;
      const chest = c.bone("spine_03")?.getWorldPosition(new THREE.Vector3()) ?? c.root.position.clone().setY(c.root.position.y + 1.3);
      this.blow(w, shove.j, chest, shove.stun);
      // (without physics to stagger in: off they run)
      if (!w.active) this.flee(w);
    }
    return { walker: w, spare };
  }

  // ---- for a director ------------------------------------------------------------------------------

  /** the crowd's clock, s */
  get now(): number {
    return this.time;
  }

  /** hit, fighting, down, being edited or lined up: not to be sent anywhere */
  busy(w: Walker): boolean {
    return this.fighting(w) || !!w.active || w.mode === "held" || w.mode === "lineup" || w.fleeing || !!w.watch;
  }

  /** Send someone walking along a way (points x, z in order); `near`: how close to its end counts as there. */
  go(w: Walker, way: [number, number][], near = 0.8, ease = 1): void {
    if (!way.length) return;
    w.mode = "walk";
    w.fleeing = false;
    w.watch = undefined;
    w.seat = undefined;
    w.gaze = undefined;
    w.face = undefined;
    w.post = undefined;
    w.target.set(way[0]![0], way[0]![1]);
    w.route = way.slice(1).map(p => new THREE.Vector2(p[0], p[1]));
    w.near = near;
    w.ease = ease;
    w.cut = undefined;
    if (!w.matching) w.c.play(w.walk, 0.3, this.paceOf(w, w.walk));
  }

  /** Have someone stand where they are for `secs`, facing `face` (as they are, if not given), keeping within `slack` m of `post` (x, z) if given. */
  stay(w: Walker, secs: number, face?: number, post?: [number, number], slack = 0.3): void {
    w.mode = "stand";
    w.fleeing = false;
    w.route = undefined;
    w.seat = undefined;
    w.face = face;
    w.post = post ? (w.post ?? new THREE.Vector2()).set(post[0], post[1]) : undefined;
    w.slack = slack;
    w.fidgetUntil = 0;
    w.until = this.time + secs;
    if (!w.matching) { w.v = 0; w.c.play(w.idle, 0.4); }
  }

  /** Have someone sit where they are (on a seat there) for `secs`, facing `face`, holding `clip`. */
  sit(w: Walker, secs: number, face: number, clip: string): boolean {
    if (!(w.c.clipLength(clip) > 0)) return false;
    this.stay(w, secs, face);
    w.seat = clip;
    w.matching = false;
    w.v = 0;
    w.heading = face;
    w.c.root.rotation.set(0, face, 0);
    w.c.play(clip, 0.7);
    return true;
  }

  /** Have someone standing play a clip once (a gesture), then stand as before. */
  gesture(w: Walker, clip: string): boolean {
    if (w.mode !== "stand" || w.seat || w.dodge || (w.fidgetUntil ?? 0) > this.time || !(w.c.clipLength(clip) > 0)) return false;
    w.c.play(clip, 0.4);
    w.matching = false;
    w.v = 0;
    w.fidgetUntil = this.time + Math.max(1, w.c.clipLength(clip) - 0.4);
    return true;
  }

  /** Put someone somewhere at once (their capsule with them), standing, facing `heading`; back from being away. */
  place(w: Walker, x: number, z: number, heading: number, y = this.ground?.(x, z, 1.5, 4)?.y ?? 0): void {
    const c = w.c, p = c.root.position;
    if (w.away) this.redress(w, x, z);
    p.set(x, y, z);
    w.heading = heading;
    c.root.rotation.set(0, heading, 0);
    c.root.visible = true;
    w.away = false;
    w.mode = "stand";
    w.until = this.time;
    w.v = 0;
    w.knock.set(0, 0);
    w.balance = 0;
    w.fleeing = false;
    w.watch = undefined;
    w.dodge = undefined;
    w.route = undefined;
    w.seat = undefined;
    w.face = undefined;
    w.post = undefined;
    w.gaze = undefined;
    w.lookK = 0;
    w.matching = false;
    w.ik?.release();
    c.play(w.idle, 0);
    if (!this.world) return;
    if (w.body) this.world.remove(w.body);
    const cap = capsuleFor(c.params.height / 100, c.params.weight, c.params.muscle, c.mass);
    w.body = this.world.addStandingCapsule(cap.radius * 0.9, cap.height, p, { motion: "kinematic", layer: LAYER_PEOPLE });
  }

  /** Take someone out of the world for now (`place` brings them back). */
  park(w: Walker): void {
    if (w.active) this.release(w);
    w.away = true;
    w.mode = "stand";
    w.until = Infinity;
    w.fleeing = false;
    w.watch = undefined;
    w.route = undefined;
    w.seat = undefined;
    w.c.root.visible = false;
    w.c.root.position.y = -1000;
    if (w.body) { this.world?.remove(w.body); w.body = undefined; }
  }

  /** Someone turning up at a place is someone from there: new clothes and a new face on the same body. */
  private redress(w: Walker, x: number, z: number): void {
    const p = w.c.params;
    if (!this.whereAt || p.mannequin) return;
    const n = personFor((this.fresh = Math.imul(this.fresh + 0x2f6e2b1, 0x5bd1e995) >>> 0), { ...this.whereAt(x, z), sex: p.sex, jogging: w.persona.kind === "jogger" });
    w.c.wear(n.look);
  }
  private fresh = 965;

  /** The Unreal sample's clip in place of a built-in one, where there is one (the same walk and run as the player). */
  private unreal(name: string): string {
    // the Unreal sample's (the player's too), when they're there
    return UNREAL[name] ?? name;
  }

  /**
   * Walking at `want` m/s: speeding up and slowing down like a person does (about 2 m/s² up, 3 down),
   * with the clip played at the speed that keeps the planted foot still on the ground.
   */
  private stride(w: Walker, clip: string, want: number, dt: number): void {
    const c = w.c, p = c.root.position;
    const a = want > w.v ? 2 : 3;
    w.v += THREE.MathUtils.clamp(want - w.v, -a * dt, a * dt);
    c.playPaced(clip, w.v, 0.3);
    p.x += Math.sin(w.heading) * w.v * dt;
    p.z += Math.cos(w.heading) * w.v * dt;
  }

  /** how fast someone plays their walk clip (a run, for joggers, a little slower than flat out) */
  private paceOf(w: Walker, clip: string): number {
    return clip === UNREAL.Jog_Fwd_Loop ? w.pace * 0.75 : w.pace;
  }

  /** somewhere to head for next: at least their persona's `far` away (a few tries) */
  private nextSpot(w: Walker): THREE.Vector2 {
    const p = w.c.root.position;
    let best = this.spot(), bd = 0;
    for (let i = 0; i < 6; i++) {
      const t = this.spot(), d = Math.hypot(t.x - p.x, t.y - p.z);
      if (d >= w.persona.far) return t;
      if (d > bd) { bd = d; best = t; }
    }
    return best;
  }

  /** a random place in their part of the plain */
  private spot(r: () => number = Math.random): THREE.Vector2 {
    const z = this.zone;
    return new THREE.Vector2(z.x0 + r() * (z.x1 - z.x0), z.z0 + r() * (z.z1 - z.z0));
  }

  /** Everyone stands in a row by height, facing the camera; again to let them go. */
  lineUp(on = !this.lined): void {
    this.lined = on;
    if (!on) {
      for (const w of this.people) if (w.mode === "lineup") this.wander(w);
      return;
    }
    const order = this.people.filter(w => w.mode !== "held" && !this.fighting(w)).sort((a, b) => a.c.params.height - b.c.params.height);
    const gap = 0.85;
    // the row: along the edge of their square; sent about the city (they're wherever you are), a few
    // steps past you from the camera, across its view
    let cx = (this.zone.x0 + this.zone.x1) / 2, cz = this.zone.z0 + 2, fx = 0, fz = 1;
    if (this.director) {
      const dx = this.avoid.x - this.eye.x, dz = this.avoid.z - this.eye.z, d = Math.hypot(dx, dz);
      if (d > 0.1) { fx = dx / d; fz = dz / d; }
      cx = this.avoid.x + fx * 3.5;
      cz = this.avoid.z + fz * 3.5;
    }
    order.forEach((w, i) => {
      const k = (i - (order.length - 1) / 2) * gap;
      w.slot = new THREE.Vector2(cx + fz * k, cz - fx * k);
      // (they may be streets away, or not out at all: they turn up a few steps behind their place)
      const p = w.c.root.position, back = 4 + Math.random() * 6;
      if (this.director && (w.away || Math.hypot(p.x - w.slot.x, p.z - w.slot.y) > 40)) this.place(w, w.slot.x + fx * back, w.slot.y + fz * back, Math.atan2(-fx, -fz));
      w.mode = "lineup";
      w.fleeing = false;
      w.route = undefined;
      w.seat = undefined;
      w.watch = undefined;
      w.target.copy(w.slot);
      const clip = w.walk === UNREAL.Jog_Fwd_Loop ? UNREAL.Walk_Loop : w.walk;
      w.c.play(clip, 0.3, w.pace);
    });
  }

  get linedUp(): boolean {
    return this.lined;
  }

  /** Stop someone where they are (while they're being edited), or let them go again. */
  hold(w: Walker, on: boolean): void {
    if (w.active) this.release(w);
    if (on) {
      w.mode = "held";
      w.c.play(this.unreal("Idle_Loop"), 0.3);
    } else this.wander(w);
  }

  private fighting(w: Walker): boolean {
    return w.mode === "physical" || w.mode === "getup" || w.mode === "hit" || w.mode === "fight";
  }

  private wander(w: Walker): void {
    w.mode = "walk";
    w.fleeing = false;
    w.watch = undefined;
    w.route = undefined;
    w.seat = undefined;
    w.face = undefined;
    w.post = undefined;
    w.gaze = undefined;
    w.punch?.cancel();
    // (in the city, their director has something for them)
    if (this.led?.free(w)) return;
    w.near = undefined;
    w.ease = undefined;
    w.target = this.nextSpot(w);
    w.c.play(w.walk, 0.3, this.paceOf(w, w.walk));
  }

  /** Stop walking, into standing (by motion matching if it has them: the sample's own stop). */
  private halt(w: Walker, cam: THREE.Vector3, dt: number): void {
    if (this.matchesIdle(w, cam)) this.matchMove(w, 0, 0, w.face ?? w.heading, dt);
    else {
      w.v = 0;
      w.c.play(w.idle, 0.4);
    }
  }

  /** Square up to whoever hit them. */
  private startFight(w: Walker): void {
    if (!w.punch) {
      w.punch = new Punch();
      w.punch.useClips(w.c, true);
    }
    if (w.mode !== "fight") w.fightTime = 0;
    w.mode = "fight";
    w.fleeing = false;
    w.cooldown = 0.3 + Math.random() * 0.5;
    w.c.play(this.unreal("Idle_Loop"), 0.25);
  }

  /** After a hit or getting up: fight back (if they're the sort, and there's someone to fight), or run. */
  private afterHit(w: Walker): void {
    if (this.foe && !this.foe.down && w.temper < this.fight.fightBack && this.canPunch(w)) this.startFight(w);
    else this.flee(w);
  }

  /** can they punch (the punches are made from the arm's bones: the sample has none) */
  private canPunch(_w: Walker): boolean {
    return true;
  }

  /** one of the sample's idle breaks that has loaded (they load in the background), or none yet */
  private idleBreak(w: Walker): string | null {
    const ready = IDLE_BREAKS.filter(n => w.c.clipLength(n) > 0);
    return ready.length ? ready[Math.floor(Math.random() * ready.length)]! : null;
  }

  /** Taking a light blow standing: the reaction to a blow from that side, rocked back a little. */
  private flinch(w: Walker, part: Strike["part"], j: THREE.Vector3): boolean {
    const clip = hitClip(w.c, j, w.c.root.rotation.y);
    if (!clip) return false;
    const len = clip.duration;
    w.punch?.cancel();
    w.mode = "hit";
    const rate = 1.15;
    w.c.play(clip.name, 0.12, rate, 0, true);
    w.until = this.time + len / rate;
    // rocked back: the whole body by the blow's momentum (the feet stay planted, and step if it's far),
    // and the upper body tips away from it and springs back
    const m = w.c.mass;
    w.knock.set(j.x / m, j.z / m);
    (w.spring ??= new HitSpring(w.c)).kick(j, (j.length() / m) * 6, part === "head" ? 1 : part === "chest" ? 0.45 : 0.2);
    return true;
  }

  update(dt: number, camera: THREE.Camera): void {
    this.time += dt;
    const me = new THREE.Vector2(), to = new THREE.Vector2(), push = new THREE.Vector2();
    const cam = camera.position;
    this.eye.copy(cam);
    for (const w of this.people) {
      if (w.away) continue;
      const p = w.c.root.position;
      me.set(p.x, p.z);
      // (motion matching has them only while something below hands them to it, frame by frame)
      if (!w.matchedNow) w.matching = false;
      w.matchedNow = false;
      w.balance = Math.max(0, w.balance - 0.12 * dt);
      w.bumped = Math.max(0, w.bumped - dt);
      // their punch's pose and foot placement come off before the animation moves on
      w.punch?.undo();
      w.sip?.undo();
      w.spring?.undo();
      w.ik?.undo();
      w.clamp?.undo();
      // a dodge is of someone standing about: hit, alarmed or sent off mid-step, it's over
      if (w.dodge && w.mode !== "stand") w.dodge = undefined;
      if (w.seat && w.mode !== "stand") w.seat = undefined;
      // standing on the ground under them (kerbs, the paving), not at one height throughout
      if (w.mode !== "physical" && this.ground && !w.seat) {
        const g = this.ground(p.x, p.z, p.y + 0.6, 1.5);
        if (g) p.y += (g.y - p.y) * Math.min(1, dt * 12);
      }
      if (w.mode === "physical") {
        // the physics moves the body (see physicsStep); here the bones follow it
        const a = w.active!;
        a.spot(p);
        if (a.recovered) this.standUp(w);
        else if (a.resting || a.age > 9) this.getUp(w);
        continue;
      }
      if (w.mode === "getup") {
        // getting up, or just got their balance back; a moment, then away
        const k = w.knock;
        p.x += k.x * dt;
        p.z += k.y * dt;
        const sp = k.length();
        if (sp > 0) k.multiplyScalar(Math.max(0, sp - 5 * dt) / sp);
        if (this.time > w.until) this.afterHit(w);
        w.c.update(dt);
        continue;
      }
      if (w.mode === "hit") {
        // rocked back by the blow, facing whoever threw it
        const k = w.knock;
        p.x += k.x * dt;
        p.z += k.y * dt;
        const sp = k.length();
        if (sp > 0) k.multiplyScalar(Math.max(0, sp - 3 * dt) / sp);
        this.turnTo(w, Math.atan2(w.from.x - p.x, w.from.z - p.z), dt, 6);
        if (this.time > w.until) this.afterHit(w);
        w.c.update(dt);
        continue;
      }
      if (w.mode === "fight") {
        this.fightStep(w, dt);
        continue;
      }
      if (w.mode === "held") {
        // turn to face the camera
        this.turnTo(w, Math.atan2(camera.position.x - p.x, camera.position.z - p.z), dt, 3);
      } else if (w.mode === "stand" && w.seat) {
        // sitting: they hold the seat's clip where they are
        if (w.c.playing !== w.seat) w.c.play(w.seat, 0.7);
        w.v = 0;
        if (this.time > w.until) this.wander(w);
      } else if (w.mode === "stand" && (w.dodge || this.startDodge(w))) {
        this.dodgeStep(w, dt);
      } else if (w.mode === "stand") {
        // watching something (a fight): face it (standing by motion matching: turning on the spot with
        // the sample's turns)
        const face = w.watch ? Math.atan2(w.watch.x - p.x, w.watch.z - p.z) : w.face ?? w.heading;
        // keeping to their spot (a place in a queue, a ring of people talking): a step back onto it if they've come off it
        let vx = 0, vz = 0;
        // (not from far off, and not onto you, if that's where you're standing)
        if (w.post && !w.watch && Math.hypot(w.post.x - this.avoid.x, w.post.y - this.avoid.z) > 1.2) {
          const dx = w.post.x - p.x, dz = w.post.y - p.z, d = Math.hypot(dx, dz);
          if (d < 1.5 && d > (w.stepping ? 0.08 : w.slack ?? 0.3)) { const sp = Math.min(0.8, 0.3 + d); vx = dx / d * sp; vz = dz / d * sp; }
        }
        w.stepping = vx !== 0 || vz !== 0;
        if ((w.fidgetUntil ?? 0) > this.time) {
          // in the middle of an idle break
        } else if (this.matchesIdle(w, cam)) {
          this.matchMove(w, vx, vz, face, dt);
          // now and then (loiterers often) a fidget, a stretch or a look round: the sample's idle breaks
          const often = w.fidget ?? (w.persona.kind === "loiterer" ? 1 / 6 : 1 / 20);
          const brk = !w.watch && !w.stepping && Math.random() < dt * often ? this.idleBreak(w) : null;
          if (brk) {
            w.c.play(brk, 0.4);
            w.matching = false;
            w.v = 0;
            w.fidgetUntil = this.time + Math.max(1, w.c.clipLength(brk) - 0.4);
          }
        } else {
          if (w.matching === false && w.c.playing !== w.idle) w.c.play(w.idle, 0.4);
          if (w.watch || w.face !== undefined) this.turnTo(w, face, dt, 2.2);
          p.x += vx * dt * 0.5;
          p.z += vz * dt * 0.5;
        }
        if (this.time > w.until) this.wander(w);
      } else {
        // (nervous people give you a wide berth)
        const berth = w.persona.kind === "nervous" ? 3.2 : 1.8;
        const led = this.led, sent = !!led && w.mode === "walk" && !w.fleeing;
        const now = (): Walker["mode"] => w.mode;
        // along a way they've been sent: on to its next point as each is reached (or you're standing on it)
        const pass = () => {
          while (w.route?.length) {
            const d = me.distanceTo(w.target), yours = Math.hypot(w.target.x - this.avoid.x, w.target.y - this.avoid.z) < berth;
            if (!yours && d >= 1.1) break;
            // (cutting the corner only where there's nothing on the inside of it; a point they've walked past is passed)
            const past = (w.target.x - me.x) * Math.sin(w.heading) + (w.target.y - me.y) * Math.cos(w.heading) < 0;
            if (!yours && !past && d >= 0.45) {
              w.cut ??= led!.step(me.x, me.y, w.route[0]!.x, w.route[0]!.y);
              if (!w.cut) break;
            }
            w.target.copy(w.route.shift()!);
            w.cut = undefined;
          }
        };
        if (sent) pass();
        to.copy(w.target).sub(me);
        let dist = to.length();
        // (sent somewhere, they keep their pace to the end of the way and stop in time to end up there: a third of a second's walk short)
        const arrive = w.mode === "lineup" ? 0.12 : !sent ? 0.8 : w.route?.length ? 0 : (w.near ?? 0.8) + 0.3 * w.v;
        if (sent && !w.route?.length && (dist < arrive || (dist < berth + 1.5 && Math.hypot(w.target.x - this.avoid.x, w.target.y - this.avoid.z) < berth))) {
          // at the end of it (or as near as you let them): their director says what's next
          led!.arrived(w);
          if (now() === "walk") pass();
          to.copy(w.target).sub(me);
          dist = to.length();
          if (now() === "stand" && !w.seat && !w.away) this.halt(w, cam, dt);
        }
        // going to where you're standing: they'd circle it for ever, never near enough; somewhere else
        else if (!sent && w.mode === "walk" && !w.fleeing && dist >= arrive && Math.hypot(w.target.x - this.avoid.x, w.target.y - this.avoid.z) < berth) w.target = this.nextSpot(w);
        if (now() === "stand" || (sent && dist < arrive)) {
          // (told to stop, or with nowhere to go this moment)
        } else if (dist < arrive && w.fleeing) this.wander(w);
        else if (dist < arrive) {
          if (w.mode === "lineup") {
            const face = Math.atan2(camera.position.x - p.x, camera.position.z - p.z);
            if (this.canMatch(w, cam)) this.matchMove(w, 0, 0, face, dt);
            else {
              w.v = 0;
              w.c.play(this.unreal("Idle_Loop"), 0.3);
              this.turnTo(w, face, dt, 4);
            }
          } else if (Math.random() < w.persona.stops) {
            w.mode = "stand";
            w.fidgetUntil = 0;
            const [a, b] = w.persona.stand;
            w.until = this.time + a + Math.random() * (b - a);
            this.halt(w, cam, dt);
          } else w.target = this.nextSpot(w);
        } else {
          // steer: towards the target, away from anyone close, and out of the middle
          to.normalize();
          push.set(0, 0);
          for (const o of this.people) {
            if (o === w) continue;
            const d = me.distanceTo(new THREE.Vector2(o.c.root.position.x, o.c.root.position.z));
            const room = 0.6 + w.persona.space;
            if (d < room && d > 1e-3) push.add(me.clone().sub(new THREE.Vector2(o.c.root.position.x, o.c.root.position.z)).multiplyScalar((room - d) / d));
          }
          // step around the player, and keep to their own part of the plain
          const pd = Math.hypot(me.x - this.avoid.x, me.y - this.avoid.z);
          if (pd < berth && pd > 1e-3) push.add(new THREE.Vector2(me.x - this.avoid.x, me.y - this.avoid.z).multiplyScalar((berth - pd) * 1.6 / pd));
          // (and back inside their area, unless they've the run of the city)
          if (w.mode !== "lineup" && !led) {
            const z = this.zone;
            if (me.x < z.x0 - 0.5) push.x += 1.5;
            if (me.x > z.x1 + 0.5) push.x -= 1.5;
            if (me.y < z.z0 - 0.5) push.y += 1.5;
            if (me.y > z.z1 + 0.5) push.y -= 1.5;
          }
          push.multiplyScalar(0.9);
          if (led && sent && push.lengthSq() > 1e-6) {
            // (stepping round someone would take them into a wall or a planter: round the other side, or not at all)
            const open = () => { const n = Math.hypot(to.x + push.x, to.y + push.y) || 1; return led.step(me.x, me.y, me.x + (to.x + push.x) / n * 1.1, me.y + (to.y + push.y) / n * 1.1); };
            if (!open()) {
              const along = push.x * to.x + push.y * to.y;
              push.set(2 * along * to.x - push.x, 2 * along * to.y - push.y);
              if (!open()) push.set(0, 0);
            }
          }
          to.add(push);
          // slow down for the last steps to where they're going
          // (running away from a fight, they run)
          const clip = w.mode === "lineup" ? this.unreal("Walk_Loop") : w.fleeing ? this.unreal("Jog_Fwd_Loop") : w.walk;
          const full = w.c.speedOf(clip) * this.paceOf(w, clip) * (sent ? w.ease ?? 1 : 1);
          const want = w.fleeing || sent ? full : Math.min(full, 0.35 + 1.4 * Math.max(0, dist - arrive));
          const yaw = Math.atan2(to.x, to.y);
          if (this.canMatch(w, cam)) {
            // near enough to see: the sample's starts, turns and loops by motion matching
            const n = Math.hypot(to.x, to.y) || 1;
            this.matchMove(w, (to.x / n) * want, (to.y / n) * want, yaw, dt);
          } else {
            // turning: slower the faster they go (people walk round a curve, not pivot)
            this.turnTo(w, yaw, dt, 1.2 + 1.2 / (1 + w.v));
            this.stride(w, clip, want, dt);
          }
        }
      }
      w.c.update(dt);
    }
    this.separate(dt);
    // feet on the ground, held still while they're down (for those near enough to see)
    if (this.ground) {
      const cam = camera.position;
      for (const w of this.people) {
        if (w.away) continue;
        if (w.active || w.mode === "physical") { w.ik?.release(); continue; }
        // a blow still rocking them
        w.spring?.apply(dt);
        // something flying at them: look, and cover up
        if (this.threats.length || w.aware) {
          const a = (w.aware ??= new Awareness(w.c));
          a.see(w.mode === "getup" || w.mode === "held" ? [] : this.threats, this.gravity, dt);
          a.apply(dt);
        }
        const d2 = w.c.root.position.distanceToSquared(cam);
        // further off, only someone walking needs their feet placed (on level ground at their feet:
        // cheap), so the feet keep pace with the ground on the shorter stride; further still, nothing
        const far = d2 > 30 * 30;
        if (far && (d2 > 90 * 90 || !w.matching || w.v < 0.2 || w.seat || w.mode === "getup")) { w.ik?.release(); continue; }
        if (!far) {
          // looking at what interests them: a fight they're watching, or you passing close
          this.lookAround(w, dt);
          // standing about: a relaxed stance over the idle (feet together, legs straight)
          // (not over the sample's own idle: it stands naturally already)
          const still = !w.matching && !w.seat && (w.mode === "walk" || w.mode === "stand" || w.mode === "lineup") ? 1 - THREE.MathUtils.clamp(w.v / 0.3, 0, 1) : 0;
          (w.stand ??= new StandPose(w.c)).apply(still, dt);
        }
        if (w.mode !== "getup" && !w.seat) {
          // walking a little straighter than the sample's walk (as the player)
          const up = w.matching ? uprightFor(w.v, w.c.scale) : 0;
          w.upright = (w.upright ?? 0) + (up - (w.upright ?? 0)) * (1 - Math.exp(-dt / 0.25));
          tiltHips(w.c, -w.upright);
          const st = (w.stride ??= { k: 1, shift: 0, dx: 0, dz: 1 });
          st.k = w.matching ? w.strideK ?? 1 : 1;
          st.shift = st.k < 0.999 ? Math.min(STRIDE.shift * w.v, STRIDE.maxShift * w.c.scale) : 0;
          st.dx = Math.sin(w.heading);
          st.dz = Math.cos(w.heading);
          const at = w.c.root.position;
          const ground = far ? (w.flat ??= () => ({ y: at.y, normal: UP })) : this.ground;
          (w.ik ??= new FootIK(w.c)).apply(ground, 1, dt, FOOT_IK, { contact: w.c.footContact(w.contact ??= [null, null]), stride: st });
        } else w.ik?.release();
        // and nothing through the floor
        if (!far) (w.clamp ??= new GroundClamp(w.c)).apply(this.ground, dt);
        // a cup in hand: held, and sipped now and then (standing about or sitting; not walking)
        const holding = !far && !!w.cup && w.mode === "stand" && !w.watch && !w.fleeing;
        if (holding || w.sip?.weight) (w.sip ??= new Sip(w.c)).apply(dt, holding, !!w.seat, w.heading);
      }
    }
  }

  /**
   * Fighting: face the foe, close in to punching range (walking, or running from further off), and
   * throw punches (now and then two or three in a row), with the hands up in between. They give up
   * when the foe is down or well away, or after a while.
   */
  private fightStep(w: Walker, dt: number): void {
    const foe = this.foe, c = w.c, p = c.root.position, punch = w.punch!;
    w.fightTime += dt;
    w.cooldown -= dt;
    if (!foe || foe.down || w.fightTime > 30) { this.wander(w); c.update(dt); return; }
    const dx = foe.at.x - p.x, dz = foe.at.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > 12) { this.wander(w); c.update(dt); return; }
    const k = c.params.height / 175;
    // two at a time: anyone with two others nearer the foe waits further back, hands up, for a gap
    const ahead = this.people.filter(o => o !== w && o.mode === "fight" && Math.hypot(foe.at.x - o.c.root.position.x, foe.at.z - o.c.root.position.z) < d - 0.05).length;
    const range = (ahead >= 2 ? 1.9 : 0.8) * k;
    // turning on the spot is slow (feet step round); squaring up mid-punch quicker
    this.turnTo(w, Math.atan2(dx, dz), dt, punch.busy ? 4 : w.v > 0.3 ? 5 : 3.2);
    if (!punch.busy) {
      if (d > range + 0.2) {
        // close in
        const clip = this.unreal(d > 3.5 ? "Jog_Fwd_Loop" : "Walk_Loop");
        const want = Math.min(c.speedOf(clip) * this.paceOf(w, clip), 0.3 + 1.5 * (d - range));
        this.stride(w, clip, want, dt);
      } else {
        w.v = 0;
        c.play(this.unreal("Idle_Loop"), 0.25);
        if (w.cooldown <= 0 && ahead < 2) {
          punch.start();
          // sometimes a combo: the next one queued straight away
          if (Math.random() < 0.45) punch.start();
          w.cooldown = 0.9 + Math.random() * 1.3;
        }
      }
    } else c.play(this.unreal("Idle_Loop"), 0.25);
    c.update(dt);
    // their punch over the animation, aimed at the face (or the chest if the face is out of reach)
    const head = foe.head(new THREE.Vector3());
    const reach = punch.reach(c);
    const aim = head.distanceTo(reach.shoulder) <= reach.length ? head : head.clone().setY(head.y - 0.3 * k);
    const landed = punch.update(dt);
    punch.apply(c, aim, 1);
    if (landed) {
      const fist = punch.fist(c, new THREE.Vector3());
      const fwd = new THREE.Vector3(Math.sin(w.heading), 0, Math.cos(w.heading));
      const dir = punch.heading(new THREE.Vector3(), fwd);
      const elbow = c.bone(`lowerarm_${punch.side}`)?.getWorldPosition(new THREE.Vector3()) ?? fist.clone();
      const impulse = punch.impulse() * this.fight.strength * (c.mass / 75);
      const hit = foe.hit(fist, dir, impulse, elbow, w);
      this.lastFight = `${punch.name} from someone (${c.mass} kg): ${hit ? "<b>hit you</b>" : "missed"}`;
    }
  }

  /**
   * Nobody stands inside anybody else: people (and you) closer than their bodies allow are eased
   * apart, each by their share (someone held still doesn't move; you don't either). Small and gradual,
   * so it reads as a sidestep, and the feet step to follow.
   */
  private separate(dt: number): void {
    const free = (w: Walker) => w.mode !== "physical" && !w.active && !w.away;
    const P = this.people.filter(free);
    const rad = (w: Walker) => capsuleFor(w.c.params.height / 100, w.c.params.weight, w.c.params.muscle, w.c.mass).radius * 0.9 + 0.05;
    const R = P.map(rad);
    const most = 1.2 * dt;
    for (let i = 0; i < P.length; i++) {
      const a = P[i]!, pa = a.c.root.position;
      for (let j = i + 1; j < P.length; j++) {
        const b = P[j]!, pb = b.c.root.position;
        const dx = pb.x - pa.x, dz = pb.z - pa.z;
        const want = R[i]! + R[j]!;
        const d2 = dx * dx + dz * dz;
        if (d2 >= want * want) continue;
        const d = Math.sqrt(d2) || 1e-3;
        const nx = d2 > 1e-8 ? dx / d : Math.cos(i * 2.4), nz = d2 > 1e-8 ? dz / d : Math.sin(i * 2.4);
        const over = want - d;
        const ma = a.mode === "held" || a.seat ? 0 : 1, mb = b.mode === "held" || b.seat ? 0 : 1;
        if (ma + mb === 0) continue;
        const shove = Math.min(over, most);
        const sa = (shove * ma) / (ma + mb), sb = (shove * mb) / (ma + mb);
        pa.x -= nx * sa; pa.z -= nz * sa;
        pb.x += nx * sb; pb.z += nz * sb;
      }
      // and out of your way
      const dx = pa.x - this.avoid.x, dz = pa.z - this.avoid.z;
      const want = R[i]! + 0.3, d2 = dx * dx + dz * dz;
      if (a.mode !== "held" && !a.seat && d2 < want * want && d2 > 1e-8) {
        const d = Math.sqrt(d2), sh = Math.min(want - d, most);
        pa.x += (dx / d) * sh; pa.z += (dz / d) * sh;
      }
    }
  }

  /**
   * Turn the head (and a little of the neck) towards what interests them: a fight they're watching,
   * or you, passing within a few metres in front of them, as much as their persona looks at people.
   */
  private lookAround(w: Walker, dt: number): void {
    const c = w.c, p = c.root.position;
    let at: THREE.Vector3 | null = null, want = 0;
    if (w.watch && w.mode === "stand") { at = w.watch; want = 1; }
    else if (w.mode === "walk" || w.mode === "stand" || w.mode === "lineup") {
      const dx = this.avoid.x - p.x, dz = this.avoid.z - p.z, d = Math.hypot(dx, dz);
      const ahead = (dx * Math.sin(w.heading) + dz * Math.cos(w.heading)) / Math.max(d, 1e-3);
      if (d < 5 && ahead > -0.2) { at = LOOK.set(this.avoid.x, this.avoid.y + 1.55, this.avoid.z); want = w.persona.look * (1 - d / 5) * 1.6; }
      // whoever they're talking to (unless you've caught their eye)
      if (w.gaze && w.mode === "stand" && want < 0.5) { at = w.gaze; want = 0.85; }
    }
    w.lookK += (Math.min(1, want) - w.lookK) * (1 - Math.exp(-dt * 3));
    if (w.lookK < 0.02) return;
    if (at) w.lookAt = (w.lookAt ?? new THREE.Vector3()).copy(at);
    const target = w.lookAt;
    if (!target) return;
    const head = c.bone("Head"), neck = c.bone("neck_01");
    if (!head) return;
    // how far round (from facing) and up or down the target is, within what a neck turns
    const hp = head.getWorldPosition(LOOK2);
    let yaw = Math.atan2(target.x - hp.x, target.z - hp.z) - w.heading;
    yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    yaw = THREE.MathUtils.clamp(yaw, -1.2, 1.2) * w.lookK;
    const pitch = THREE.MathUtils.clamp(-Math.atan2(target.y - hp.y, Math.hypot(target.x - hp.x, target.z - hp.z)), -0.5, 0.5) * w.lookK;
    const turn = (b: THREE.Object3D | undefined, share: number) => {
      if (!b?.parent) return;
      // a turn about the world's up, then a nod about the body's side, applied in the bone's frame
      b.parent.getWorldQuaternion(QP);
      b.getWorldQuaternion(QB);
      QY.setFromAxisAngle(UP, yaw * share);
      SIDE.set(Math.cos(w.heading + yaw), 0, -Math.sin(w.heading + yaw));
      QX.setFromAxisAngle(SIDE, pitch * share);
      QB.premultiply(QY).premultiply(QX);
      b.quaternion.copy(QP.invert().multiply(QB));
      b.updateMatrixWorld(true);
    };
    turn(neck, 0.35);
    turn(head, 0.65);
  }

  /** Move everyone's capsule to where they are now, arriving over `dt` seconds of physics. */
  /**
   * Draw the bodies that are physics where they are now: between the last two physics steps, `alpha`
   * of the way (how far the clock is into the next step), so a fall moves smoothly on screen. Call
   * after the frame's physics steps.
   */
  draw(alpha: number): void {
    for (const w of this.people) {
      if (w.mode !== "physical" || !w.active) continue;
      w.active.spot(w.c.root.position, alpha);
      w.c.root.updateMatrixWorld(true);
      w.active.pose(alpha);
    }
  }

  syncBodies(dt: number): void {
    if (!this.world || dt <= 0) return;
    const q = { x: 0, y: 0, z: 0, w: 1 };
    for (const w of this.people) if (w.body) this.world.moveKinematic(w.body, w.c.root.position, q, dt);
  }

  /** Once per physics step: the bodies that are physics think and push. */
  physicsStep(dt: number): void {
    for (const w of this.people) {
      if (!w.active) continue;
      w.active.settings = this.reflexes;
      w.active.step(dt);
    }
  }

  /**
   * The person most in front of `from` (within `range` m and `cone` radians of `fwd`), and the spot to
   * hit: the face if `reach` (a shoulder and how far the arm goes) gets there, otherwise the chest.
   */
  aim(from: THREE.Vector3, fwd: THREE.Vector3, reach?: { shoulder: THREE.Vector3; length: number }, range = 1.6, cone = 0.9): { who: Walker; point: THREE.Vector3 } | null {
    let best: Walker | null = null, bestScore = Infinity;
    for (const w of this.people) {
      if (w.away || w.mode === "getup" || w.mode === "held" || (w.active && w.active.state !== "balance")) continue;
      const p = w.c.root.position;
      const dx = p.x - from.x, dz = p.z - from.z;
      const d = Math.hypot(dx, dz);
      if (d > range || d < 1e-3) continue;
      const ang = Math.acos(Math.max(-1, Math.min(1, (dx * fwd.x + dz * fwd.z) / (d * Math.hypot(fwd.x, fwd.z)))));
      if (ang > cone) continue;
      const score = d + ang * 0.8;
      if (score < bestScore) { bestScore = score; best = w; }
    }
    if (!best) return null;
    const k = best.c.params.height / 175;
    const head = best.c.bone("Head"), chest = best.c.bone("spine_03");
    // aim for the surface that faces the puncher (the fist lands on the face or the chest, it doesn't
    // sink into it): the middle of the head or chest, out towards them by its size, less a little
    const bp = best.c.root.position;
    const toward = new THREE.Vector3(from.x - bp.x, 0, from.z - bp.z);
    if (toward.lengthSq() < 1e-6) toward.set(-fwd.x, 0, -fwd.z);
    toward.normalize();
    const face = head ? head.getWorldPosition(new THREE.Vector3()) : bp.clone().setY(bp.y + 1.5);
    if (head) face.y += 0.08 * k;
    face.addScaledVector(toward, 0.13 * k + 0.03);
    if (!reach || !chest) return { who: best, point: face };
    // can the fist get there? (the face, give or take the head's size)
    if (face.distanceTo(reach.shoulder) < reach.length + 0.08 * k) return { who: best, point: face };
    return { who: best, point: chest.getWorldPosition(new THREE.Vector3()).addScaledVector(toward, 0.19 * k + 0.03) };
  }

  /**
   * A fist at `fist`, moving along `dir`, with this much momentum (`impulse`, N·s): did it hit anyone?
   * If so they're pushed, lose balance, and maybe go down. `from` is where the punch came from.
   */
  /**
   * Something thrown (a ball at `at`, radius `r`) just struck whoever it was touching, giving them the
   * impulse `j` (N·s). A light knock rocks them where it landed and plays the hit clip (face or body)
   * by how hard it was; a heavy one, or too many, and their body takes it with physics. Returns who.
   */
  struckBy(at: THREE.Vector3, r: number, j: THREE.Vector3, s: FightSettings = FIGHT, came?: THREE.Vector3): Walker | null {
    let who: Walker | null = null, zone: ReturnType<typeof bodyZone> = null;
    for (const w of this.people) {
      if (w.away || w.mode === "getup" || w.mode === "held") continue;
      const p = w.c.root.position;
      if (Math.hypot(p.x - at.x, p.z - at.z) > 1.2) continue;
      const z = bodyZone(w.c, at, r, 0.05, came);
      if (z && (!zone || z.gap < zone.gap)) { who = w; zone = z; }
    }
    if (!who || !zone) return null;
    const w = who, m = w.c.mass;
    // already falling or down: the ragdoll took the ball itself
    if (w.active && w.active.state !== "balance") return w;
    const dv = j.length() / m;
    const stun = dv * (zone.part === "head" ? 1.5 : zone.part === "chest" || zone.part === "belly" ? 0.9 : 0.5) / Math.max(0.2, s.toughness);
    w.balance += stun;
    w.from.copy(at).addScaledVector(j, -1 / Math.max(1e-3, j.length()));
    if (w.balance < 1 && !w.active && stun < s.flinch) {
      this.react(w, zone.part, j);
      return w;
    }
    this.blow(w, j, zone.point, w.balance >= 1 ? 1 : Math.min(0.85, stun));
    if (w.balance >= 1) w.balance = 0;
    return w;
  }

  /**
   * A light knock taken standing, by where it landed and how hard: the head and body play their hit
   * clip (a small knock only a quick flinch of it), arms and legs give and spring back.
   */
  private react(w: Walker, part: HitPart, j: THREE.Vector3): void {
    const m = w.c.mass, dv = j.length() / m;
    const high = part === "head" ? 1 : part === "chest" ? 0.45 : part === "belly" ? 0.2 : part === "arm" ? 0.35 : 0;
    (w.spring ??= new HitSpring(w.c)).kick(j, Math.min(6, dv * 9 + 0.8), high);
    w.knock.set(j.x / m, j.z / m);
    // the head or body, hard enough to show: the hit clip (if they're not in the middle of a punch)
    if ((part === "head" || part === "chest" || part === "belly") && dv > 0.06 && !(w.punch?.busy)) this.flinch(w, part, j);
  }

  strike(fist: THREE.Vector3, dir: THREE.Vector3, impulse: number, from: THREE.Vector3, s: FightSettings = FIGHT, elbow?: THREE.Vector3): Strike | null {
    let hit: Strike | null = null, bestD = Infinity;
    // the fist and forearm drive through: what's touching the line from the elbow to the fist
    for (const w of this.people) {
      // (not whoever's being edited in the panel: they stand still for it)
      if (w.away || w.mode === "held" || (w.active && w.active.state !== "balance")) continue;
      const p = w.c.root.position;
      if (Math.hypot(p.x - fist.x, p.z - fist.z) > 1.2) continue;
      const z = strikeZone(w.c, fist, elbow);
      if (z && z.gap < bestD) { bestD = z.gap; hit = { who: w, part: z.part, point: z.point, outcome: "stagger" }; }
    }
    if (!hit) return null;
    const w = hit.who;
    const m = w.c.mass;
    w.from.copy(from);
    // how much it rocks them: the speed the blow would give the whole body, more to the head (and
    // heavier people take more)
    const stun = (impulse / m) * (hit.part === "head" ? 1.5 : hit.part === "chest" ? 0.9 : 1.1) / Math.max(0.2, s.toughness);
    w.balance += stun;
    hit.outcome = w.balance >= 1 ? (hit.part === "head" && stun > 1.05 ? "knockout" : "fall") : "stagger";
    // the push: the fist's momentum, a little upwards (a punch lands on the way up as much as across)
    const j = dir.clone().setY(Math.max(dir.y, 0.1)).normalize().multiplyScalar(impulse);
    // a light blow is taken standing, with a hit clip; more, and the body takes it with physics
    if (hit.outcome === "stagger" && !w.active && stun < s.flinch && this.flinch(w, hit.part, j)) return hit;
    this.blow(w, j, hit.point, hit.outcome === "stagger" ? Math.min(0.85, stun) : 1);
    if (hit.outcome === "knockout") w.active?.knockOut();
    if (hit.outcome !== "stagger") w.balance = 0;
    return hit;
  }

  /**
   * Running into people: whoever the player (at `at`, moving at `vel`, of `mass` kg and `radius` m)
   * is moving into fast enough gets barged, stumbling (or falling, at a sprint). Returns who.
   */
  barge(at: THREE.Vector3, vel: THREE.Vector3, mass: number, radius: number): Walker | null {
    const speed = Math.hypot(vel.x, vel.z);
    if (speed < 2.2) return null;
    for (const w of this.people) {
      if (w.away || w.bumped > 0 || w.mode === "getup" || w.mode === "held" || (w.active && w.active.state !== "balance")) continue;
      const p = w.c.root.position;
      const dx = p.x - at.x, dz = p.z - at.z, d = Math.hypot(dx, dz);
      const cap = capsuleFor(w.c.params.height / 100, w.c.params.weight, w.c.params.muscle, w.c.mass);
      if (d < 1e-3) continue;
      // how fast the player is closing on them; caught a moment before the capsules meet (meeting
      // stops the player, and with it the speed that does the barging)
      const closing = (vel.x * dx + vel.z * dz) / d;
      if (closing < 2 || d > radius + cap.radius * 0.9 + 0.1 + closing * 0.08) continue;
      w.bumped = 1.2;
      w.from.copy(at);
      // a shoulder into them: about half the player's momentum, at chest height
      const share = mass / (mass + w.c.mass);
      const j = new THREE.Vector3(dx / d, 0.05, dz / d).normalize().multiplyScalar(mass * closing * share * 0.55);
      const chest = w.c.bone("spine_03")?.getWorldPosition(new THREE.Vector3()) ?? p.clone().setY(p.y + 1.3);
      const stun = Math.min(1, (closing - 1.5) / 4.5) / Math.max(0.2, this.reflexes.balance);
      w.balance += stun * 0.5;
      this.blow(w, j, chest, w.balance >= 1 ? 1 : stun);
      if (w.balance >= 1) w.balance = 0;
      return w;
    }
    return null;
  }

  /** A blow lands: their body becomes physics (if it isn't), takes the push and loses balance. */
  private blow(w: Walker, j: THREE.Vector3, at: THREE.Vector3, stun: number): void {
    this.alarm(w.c.root.position, w);
    w.punch?.cancel();
    w.punch?.undo();
    if (!w.active) this.goPhysical(w);
    w.active?.hit(j, at, stun);
  }

  /** From animation to physics: an active ragdoll in the pose they're in, moving as they were. */
  private goPhysical(w: Walker): void {
    if (!this.world) return;
    const c = w.c;
    const moving = w.mode === "walk" || w.mode === "lineup";
    const sp = moving ? w.v : 0;
    const vel = { x: Math.sin(w.heading) * sp + w.knock.x, y: 0, z: Math.cos(w.heading) * sp + w.knock.y };
    if (w.body) { this.world.remove(w.body); w.body = undefined; }
    c.root.updateMatrixWorld(true);
    w.active = new ActiveRagdoll(this.world, c.boneMap, {
      mass: c.mass,
      facing: c.root.getWorldQuaternion(new THREE.Quaternion()),
      velocity: vel,
      ground: this.ground,
      pose: this.assets.clips.get("M_Neutral_Stand_Idle_Loop"),
      settings: this.reflexes,
      radii: c.partRadii(PART_SHAPES),
      clips: name => c.clip(name),
    });
    // with a clip for getting up from face down, they don't roll onto their back first
    w.active.getsUpFaceDown = c.clipLength(GET_UPS.front.name) > 0;
    w.mode = "physical";
    w.knock.set(0, 0);
  }

  /**
   * Someone's been hit at `at`: people about, depending on who they are, run off, stop to watch, or
   * carry on (a glance as they pass, from `lookAround`).
   */
  private alarm(at: THREE.Vector3, hurt: Walker): void {
    for (const o of this.people) {
      if (o === hurt || o.away || (o.mode !== "walk" && o.mode !== "stand") || o.fleeing) continue;
      const d = o.c.root.position.distanceTo(at);
      if (d > 11 || d < 0.5) continue;
      if (o.persona.onFight === "flee" || (o.persona.onFight === "watch" && d < 2.5)) {
        // (too close to just watch: back off)
        o.from.copy(at);
        this.flee(o);
      } else if (o.persona.onFight === "watch") {
        o.mode = "stand";
        o.watch = (o.watch ?? new THREE.Vector3()).copy(at);
        o.until = this.time + 4 + Math.random() * 5;
        o.v = 0;
        o.route = undefined;
        if (!o.seat) o.c.play(this.idleBreak(o) ?? this.unreal("Idle_Loop"), 0.4);
      }
    }
  }

  /** Kept their feet: back to animation from the pose the body's in, a moment's pause, then away. */
  private standUp(w: Walker): void {
    w.heading = standFrom(w.c, w.active!);
    this.release(w, false);
    w.mode = "getup";
    w.until = this.time + 0.5;
  }

  /** Done with the physics: free the ragdoll and give them their capsule back. */
  private release(w: Walker, pose = true): void {
    if (pose) w.active?.pose();
    w.active?.dispose();
    w.active = undefined;
    if (this.world && !w.body) {
      const c = w.c, cap = capsuleFor(c.params.height / 100, c.params.weight, c.params.muscle, c.mass);
      w.body = this.world.addStandingCapsule(cap.radius * 0.9, cap.height, c.root.position, { motion: "kinematic", layer: LAYER_PEOPLE });
    }
  }

  /** From lying there back to their feet: the get-up clip, starting from how the body lies. */
  private getUp(w: Walker): void {
    const c = w.c;
    const g = getUpClip(c, w.active!);
    w.heading = getUpFrom(c, w.active!, g);
    this.release(w, false);
    w.mode = "getup";
    w.until = this.time + getUpTime(g);
    w.knock.set(0, 0);
  }

  /** Run off, away from whoever hit them. */
  private flee(w: Walker): void {
    const p = w.c.root.position;
    const away = new THREE.Vector2(p.x - w.from.x, p.z - w.from.z);
    if (away.lengthSq() < 1e-4) away.set(Math.random() - 0.5, Math.random() - 0.5);
    away.normalize().multiplyScalar(9 + Math.random() * 5);
    w.mode = "walk";
    w.fleeing = true;
    w.route = undefined;
    // (in the city: wherever there's a clear run, as near that way as there is one)
    const led = this.led, to = led?.fleeTo(w, away.x, away.y);
    if (to) w.target.copy(to);
    else if (led) w.target.set(p.x + away.x, p.z + away.y);
    else w.target.set(
      // (a little way out of their square is fine: at its edge, running away isn't running nowhere)
      THREE.MathUtils.clamp(p.x + away.x, this.zone.x0 - 8, this.zone.x1 + 8),
      THREE.MathUtils.clamp(p.z + away.y, this.zone.z0 - 8, this.zone.z1 + 8),
    );
    w.punch?.cancel();
    w.c.play(this.unreal("Jog_Fwd_Loop"), 0.25);
  }

  /** the bodies that are physics now, for the physics view */
  get bodies(): ActiveRagdoll[] {
    return this.people.flatMap(w => (w.active ? [w.active] : []));
  }

  /** Everyone's capsule, for the physics view. */
  get capsules(): { pos: THREE.Vector3; radius: number; height: number }[] {
    return this.people.filter(w => w.body && !w.away).map(w => {
      const cap = capsuleFor(w.c.params.height / 100, w.c.params.weight, w.c.params.muscle, w.c.mass);
      return { pos: w.c.root.position, radius: cap.radius * 0.9, height: cap.height };
    });
  }

  /** Rebuild someone's capsule after their body was edited. */
  refit(w: Walker): void {
    if (!this.world || !w.body || w.active) return;
    this.world.remove(w.body);
    const c = w.c, cap = capsuleFor(c.params.height / 100, c.params.weight, c.params.muscle, c.mass);
    w.body = this.world.addStandingCapsule(cap.radius * 0.9, cap.height, c.root.position, { motion: "kinematic", layer: LAYER_PEOPLE });
  }

  private turnTo(w: Walker, want: number, dt: number, rate: number): void {
    let d = want - w.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    w.heading += Math.sign(d) * Math.min(Math.abs(d), rate * dt);
    w.c.root.rotation.set(0, w.heading, 0);
  }

  /** who owns this mesh (for picking with the mouse) */
  owner(obj: THREE.Object3D): Walker | undefined {
    return this.people.find(w => w.c.pickables.includes(obj));
  }
}

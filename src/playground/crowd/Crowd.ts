import { isChild } from "../../engine/character/people/child";
import * as THREE from "three";
import type { CharacterAssets } from "../../engine/character/assets";
import { HUNG } from "../../engine/character/people/cloak";
import { Character } from "../../engine/character/Character";
import { rng, type BodyParams } from "../../engine/character/params";
import { BIT } from "../online/nearby";
import { personFor, personUnlike, wearFor, womenShare, type Place, type Where, runs } from "../../engine/character/people/look";
import { capsuleFor } from "../../engine/physics/CharacterBody";
import { ChairSit } from "../../engine/animation/ChairSit";
import type { FloorSit } from "../../engine/animation/FloorSit";
import { FOOT_IK, FootIK, type GroundProbe, type StrideWarp } from "../../engine/animation/FootIK";
import { handsOf } from "../../engine/animation/Hands";
import { STANDS, stanceFor, StanceLayer } from "../../engine/animation/Stance";
import { FACE_SEEN, FaceLife, faceHabitOf, type FaceNow } from "../../engine/character/faceLife";
import { Bearing, BRIEF, covered, habitFor, type Habit, type Rest } from "../../engine/animation/Bearing";
import { GaitLayer, type GaitNow } from "../../engine/motion/GaitLayer";
import { tiltHips, uprightFor } from "../../engine/animation/Posture";
import { SEAT, SEAT_HZ, seatPath } from "../../engine/character/seat";
import { Awareness, type Threat } from "../../engine/animation/Awareness";
import { GroundClamp } from "../../engine/animation/GroundClamp";
import { HitSpring } from "../../engine/animation/HitSpring";
import { LAYER_GHOST, LAYER_PEOPLE, type Body, type PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import { PART_SHAPES } from "../../engine/ragdoll/Ragdoll";
import { ActiveRagdoll, REFLEXES, type ReflexSettings } from "../../engine/ragdoll/ActiveRagdoll";
import { clipRoot } from "../../engine/motion/clipRoot";
import { GET_UPS, getUpClip, getUpFrom, getUpTime, standFrom } from "../../engine/ragdoll/handBack";
import { hitClip } from "../../engine/animation/hitClips";
import { Punch } from "../../engine/combat/Punch";
import { databaseAhead, makeAhead, MATCH, matchDatabase, MotionMatcher, type RootStep } from "../../engine/motion/Matcher";
import { STRIDE } from "../../engine/player/Player";
import { Sip } from "../../world/life/Sip";
import { Manners } from "../../engine/animation/Manners";
import { Bodies, Boxes, steer, Way, type Footing, type Goer, type Stride } from "./steer";
import type { MotionDatabase } from "../../engine/motion/Database";
import { alike, gaitOf, OLD, STOOD, type Gait, type GaitBody } from "../../engine/character/gait";
import { personaLooking, personaOf } from "../../engine/character/persona";
import { mannerOf, roleOf, type Persona } from "./manner";
import { contactShade } from "./ContactShade";

export type { Persona } from "./manner";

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
export const IDLE_BREAKS = [
  ...[1, 2, 3, 4, 5, 6].map(i => `M_Neutral_Stand_Idle_Break_v0${i}`),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(i => `M_Relaxed_Stand_Idle_Break_v${String(i).padStart(2, "0")}`),
  // (a look up the street and down it, one foot forward; and standing easy, the head going from side to side)
  "LookAtPOI_test_patrol_idle_loop_V2", "LookAtPOI_test_relaxed_idle_loop",
];

/** where they wander, unless told otherwise (`Crowd.zone`) */
const ZONE = { x0: -22, x1: 22, z0: 3, z1: 26 };

/** all of it named, whether or not there's anything in it yet: a field added to `Walker` and left out of `walkerFor` doesn't compile */
type Whole<T> = { [K in keyof Required<T>]: T[K] };

/** how each get-up clip lies as it starts: its hips from where it stands (x, z), and which way its head is from them */
const LIES: Record<string, [number, number, number]> = { M_ragdoll_getup_stand_B: [0, -0.012, 3.133], M_ragdoll_getup_stand_F: [0.035, -0.16, 0.057], M_ragdoll_getup_stand_L: [-0.061, -0.107, 1.547], M_ragdoll_getup_stand_R: [-0.044, -0.194, -1.186] };

/** Who somebody is, so that they can be made again somewhere else: their seeds and where they were made for. */
export interface Made { seed: number; is: number; where: Where; look?: BodyParams["look"] }
/** Playing online, one of another player's people: whose, their number there, where they've been told to be, and where they're shown. */
export interface Guest { from: number; gid: number; told: GuestAt[]; heard: number; lost: number; clip: string; at: number }
export interface GuestAt { t: number; x: number; y: number; z: number; yaw: number; v: number; clip: string; at: number; stride: number; bits: number }

export interface Walker {
  c: Character;
  made?: Made;
  guest?: Guest;
  seed: number;
  /** moves in the sample's Relaxed style once those clips have loaded (about two in five people) */
  relaxedReady?: boolean;
  /** playing one of the sample's idle breaks until then (standing) */
  fidgetUntil?: number;
  /** who they are (see Persona) */
  persona: Persona;
  /** somewhere they're watching (a fight) */
  watch?: THREE.Vector3;
  /** how they carry themselves: posture, arm swing, where they look, what their hands do */
  bearing?: Bearing;
  /** which way they faced when last posed, for how fast they're turning */
  faced?: number;
  /** what's just made them look up (a horn, a car gone by too close), and till when; and the time before which they aren't startled again */
  alert?: THREE.Vector3;
  alertTill?: number;
  calmAt?: number;
  /** in somebody's way on the road and hooted at: they get a move on, till then */
  hurry?: number;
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
  /** their own way of walking and running, how it is when they run for it, and what lays it over the clips */
  gaitLate?: Gait;
  own?: GaitLayer;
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
  /**
   * A child, or whoever's out with one: nobody hits, shoves, barges or frightens them, nothing thrown or
   * driven touches them, and they aren't on a road, whatever anybody does. It's where they last stood off it.
   */
  cared?: { x: number; z: number };
  /** seconds until they can be barged into again */
  bumped: number;
  /** stepping out of the player's way (the sample's avoidance clips), and when they last did */
  dodge?: { clip: THREE.AnimationClip; t: number; end: number; heading: number };
  dodged?: number;
  /** stepping out of the way of your car, which way (a unit), till when */
  aside?: { x: number; z: number; until: number };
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
  stance?: StanceLayer;
  face2?: FaceLife;
  aware?: Awareness;
  clamp?: GroundClamp;
  /** a blow rocking the upper body */
  spring?: HitSpring;
  /** the way they've been sent along (see `Crowd.go` and steer.ts), if any */
  way?: Way;
  /** being on it: seconds till they next look where they're going; which way and how fast they've settled on */
  /** walking, but held up for this long, s */
  halted?: number;
  think?: number;
  wantYaw?: number;
  wantV?: number;
  /** held where they are a moment (at a kerb, for the traffic): facing on along their way */
  hold?: boolean;
  /** passing through a doorway: straight on, whatever's solid */
  ghost?: boolean;
  /** in a building that's open (indoors.ts), on its real floor: from the way in till they're sent off somewhere else */
  floored?: boolean;
  /** in there, somebody in their way: how long they've been held up by them, s (waiting, or stepping to one side of them and the other), and when they last were */
  gave?: number;
  gaveAt?: number;
  /** and the same for you, whether it's them you're in the way of or somebody before them */
  kept?: number;
  keptAt?: number;
  /** squeezing past you: since when (Crowd.time), since when they've touched you and how long that may nudge you, s, how far to one side of you they're making for, m (their left); and their capsule while it isn't solid for it */
  slip?: { at: number; touch?: number; nudge?: number; side?: number };
  thin?: Body;
  /** on a road's carriageway */
  onRoad?: boolean;
  /** how fast to go, in place of their own pace, m/s (keeping up with someone) */
  match?: number;
  /** whoever they're with, by number (0, or none: on their own), and who they keep in step with */
  party?: number;
  beside?: Walker;
  /** frames sat out so far (far off, or behind you: they move less often), and the time that's gone by in them */
  skipped?: number;
  owed?: number;
  /** the time their last move took them through, s */
  took?: number;
  /** their size on the ground, m */
  rad?: number;
  /** how quick their step is, against the clip's own (eased) */
  beat?: number;
  /** greeting, talking with the hands, a phone, a bag (engine/animation/Manners) */
  manners?: Manners;
  /** what they carry */
  carry?: "bag" | "phone" | null;
  /** the bag's a child's of cloth, for Gergean */
  cloth?: boolean;
  /** their own phone, out just now: read, or at the ear; till when, and when it may next come out */
  phone?: "read" | "call" | null;
  phoneTill?: number;
  phoneNext?: number;
  /** looking about them: how far round and up, till when, and when next */
  roveYaw?: number;
  rovePitch?: number;
  roveTill?: number;
  roveNext?: number;
  /** sat at a table: how high its top is (world y), and how far before them the wrists lie on it, m; they sit up to it, forearms on its edge */
  table?: { top: number; edge: number };
  /** at prayer in a mosque: hands folded, eyes down, not looking about; or with his mind on his shoes at its racks */
  quiet?: "prayer" | "shoes";
  /** how many idle breaks they've had (they go through them in their own order) */
  broke?: number;
  /** what their hands were last at, standing about (not the same thing twice running) */
  did?: Rest;
  /** out of step with whoever's near: how much quicker (+) or slower their cadence is for it, a part of it; and when that's looked at next (crowd time, s) */
  offbeat?: number;
  beatAt?: number;
  /** sitting down: when the seat's own clip takes over (crowd time, s); getting up: the clip for it, how long before they go it starts (s), and whether it has */
  seatIn?: number;
  seatOut?: string;
  seatRise?: number;
  seatUp?: boolean;
  /**
   * Walking the last step to a seat and getting up off it, by the clip's own path over the ground (so the feet
   * stay where they're put): the seat, which way it faces, the path, when it was taken up (crowd time, s) and how
   * far into the clip, how fast it's played, how far off the path they started ([to the seat's left, ahead of it,
   * turned], m and rad) and how much of that's been made up; getting up, whether there's room to step forward.
   */
  seatWay?: { x: number; z: number; face: number; path: Float32Array | null; at: number; from: number; rate: number; off: [number, number, number]; done: number; room: boolean; up?: Float32Array | null };
  /** late for something (a bus pulling in): till then (crowd time, s) they run for it */
  late?: number;
  /** somewhere to be by a time (the prayer): till then (crowd time, s) they step out, however slowly they'd stroll */
  keen?: number;
  /** kept waiting for something (a bus, their turn): as they wait (persona.waits) */
  waiting?: boolean;
  /** what colour their bag is, 0 … 1 */
  bagHue?: number;
  /** who they're close up to on purpose (greeting them) */
  near2?: Walker;
  /** a glance at somebody passing: who, till when */
  glance?: Walker;
  glanceTill?: number;
  /** how near the end of that way counts as there, m, and how briskly they walk it (1: their own pace) */
  near?: number;
  ease?: number;
  /** standing: the way to face, the spot to keep to (a step back onto it if they come more than `slack` m off it), and someone or something to look at */
  face?: number;
  post?: THREE.Vector2;
  slack?: number;
  gaze?: THREE.Vector3;
  /** somebody they've their eyes on (talking to them, being served) */
  eyes?: Walker;
  /** standing: idle breaks a second, in place of their persona's */
  fidget?: number;
  stepping?: boolean;
  /** sitting (standing's the mode): the clip they hold */
  seat?: string;
  /** the seat's a cushion on the ground (engine/animation/FloorSit): how they fold their legs; the cushion's top and the ground before it (world y) */
  low?: { sit: FloorSit; seat: number; floor: number };
  /** sat on something, however high: his back and legs (engine/animation/ChairSit) */
  chair?: ChairSit;
  /** a coffee or a tea in hand (their director gives them one), sipped now and then (see world/life/Sip) */
  cup?: "coffee" | "tea" | "water" | "gahwa" | "chai";
  /** (a little cup of coffee from a pot, or a finger glass of tea, at somebody's: Carried.ts); held out to somebody */
  offers?: boolean;
  /** (and his own hand's still empty, held out for one) */
  empty?: boolean;
  /** something else laid over the arms after all the rest: the coffee pot in the hand of whoever goes round with it (game/diwaniya/Pot.ts) */
  layer?: { undo(): void; before?(dt: number, yaw: number): void; apply(dt: number, yaw: number): void };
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
  /** about to look where they're going: whatever they're waiting for or keeping up with, put into `way`, `hold` and `match` */
  guide(w: Walker): void;
  /** what the ground's like underfoot, and the vehicles standing about */
  readonly footing: Footing;
  readonly cars: Boxes;
  /** somewhere to run to from (x, z), about (dx, dz) away, with nothing in between; null: anywhere */
  fleeTo(w: Walker, dx: number, dz: number): THREE.Vector2 | null;
  /** somebody in a building (`floored`): is there floor for them at (bx, bz), clear of its walls and furniture, and straight on to it from (ax, az)? null: there's no telling (only just in at the door) */
  indoors(w: Walker, ax: number, az: number, bx: number, bz: number): boolean | null;
  /** and is there floor for them (or open ground) at (x, z)? as they come in and go out at the door, too */
  room(w: Walker, x: number, z: number): boolean;
  /** has the building they're in been let go behind them? (then there's no floor there for them just now, and they stay up where they are) */
  letGo(w: Walker): boolean;
  /** and somebody's standing in their way there, at (x, z): send them round by another, `r` m from their middle; false if there's none */
  round(w: Walker, x: number, z: number, r: number): boolean;
  /** everyone has been replaced */
  reset(): void;
}

/** the ground speeds the sample's walks go at (m/s, a 1.75 m body): what a stride and a beat of the clip are measured by; and the pace they look most like it at */
const GAIT = { Neutral: 1.95, Relaxed: 1.61, run: 4.9 } as const, AMBLE = 1.4;
/** sat up to a table: how far forward their back is from the waist up, radians (the seat has their hips leant back) */
const AT_TABLE = 0.26;
/** indoors: how long they wait for somebody who's in their way, s (you; anybody else: twice that of stepping about them, and they go straight on by), how fast they squeeze past you then, m/s, and how long they may nudge you doing it, s (the first of them: nobody again for `AGAIN` s); and how near they come to you before they wait, m */
const WAITS = { you: 5, them: 2 }, SQUEEZE = 0.4, NUDGE = 0.35, AGAIN = 20, BY = 0.45;
/** (the steering's own, used again for each) */
const GOER: Goer = { x: 0, z: 0, yaw: 0, v: 0, pace: 0, r: 0, way: new Way(), near: 0, self: -1, party: 0, room: 0 };
const NEXT: Stride = { yaw: 0, speed: 0, there: false, blocked: false };

/** (whoever's about, the same clip playing: how far in time each is behind, s, and how quick; used again for each) */
const LEVEL = new Float64Array(48), PACED = new Float64Array(48);
/** in step: within this of each other in the stride (s); and how far ahead it's looked for */
const IN_STEP = 0.2, AHEAD = 3;

/** The body a walk is made in (gait.ts), from how somebody's built and dressed. */
function bodyOf(q: BodyParams): GaitBody {
  const parts = q.look?.wear?.figure.parts ?? [];
  return { height: q.height, weight: q.weight, woman: q.sex === "female" && !isChild(q), robe: parts.some(n => HUNG.has(n)), shoes: parts.includes("sandals_m") ? "sandals" : "flat" };
}

/** how fast somebody plays their walk where the clip isn't paced to the ground (lined up, wandering a square far off): 1 at an ordinary pace */
const paceFor = (who: Persona): number => (who.kind === "jogger" ? 1 : THREE.MathUtils.clamp(who.speed / 1.36, 0.6, 1.3));

/** (what somebody standing about might do next, and how likely each: used again for each) */
const ACTS: Rest[] = [], ODDS: number[] = [];
const ME = new THREE.Vector2(), TO = new THREE.Vector2(), PUSH = new THREE.Vector2(), FWD = new THREE.Vector3();
/** frames longer than the first are long, shorter than the second aren't, ms */
const LONG = [40, 30] as const;
/** how far off somebody's own gait can still be told, over how fast and how long they step, m */
const GAIT_SEEN = 45;
/** somebody out of sight this far from you isn't posed at all, m */
const UNSEEN = 5;
/** how often a second the path of somebody sitting down is kept; an angle brought within half a turn */
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const LOOK = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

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

/** which of somebody's feet are on the ground (one list for everybody, filled as it's asked for) */
const DOWN = [false, false];
/** (what a gait and a face are told each frame: one record of each, filled in again for everybody) */
const GAIT_NOW: GaitNow = { yaw: 0, v: 0, on: 0, arms: 0, stride: 1 };
const FACE_NOW: FaceNow = { lookYaw: 0, lookPitch: 0, headYaw: 0, headPitch: 0, talking: false, laugh: 0, yawn: 0 };

export class Crowd {
  readonly people: Walker[] = [];
  private time = 0;
  private lined = false;

  /** what's flying about (set each frame): people near enough to see look at it and cover up */
  threats: Threat[] = [];
  /** where the children are, and those out with them (Walker.cared), for whoever's driving (drive/spare.ts) */
  readonly cared: THREE.Vector3[] = [];
  /** and the children who aren't the crowd's own: those out on the airport's kerb (airport/People.ts) */
  readonly alsoCared: ((into: THREE.Vector3[]) => void)[] = [];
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
  /** how hot it is out, 0 … 1 (the director says): brows are wiped */
  heat = 0;
  /** how hard it's raining, and how thick the blowing dust is, 0 … 1: those who mind hurry through it, a hand up against it */
  rain = 0;
  dust = 0;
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
    this.db = matchDatabase("stand", this.walks(), assets.bodies.male.scene);
  }

  /** the Unreal sample's standing and walking clips, for motion matching */
  private readonly db: MotionDatabase | null;
  /** the same in the sample's Relaxed style, and its runs: each made while the game goes on, before it's wanted */
  private dbRelaxed: MotionDatabase | null = null;
  private dbRun: MotionDatabase | null = null;
  private dbAsk = 0;
  /**
   * The sample's clips to match from, for somebody going about at a walk: standing, walking, turning.
   * Not its lean and head-turn poses (filed with the walks and runs, they'd be matched too: picked from
   * a standstill they're held, and whoever was setting off stays where they are, leaning), nor what
   * nobody does in the street: getting up from a crouch, the skid out of a sprint (the nearest match
   * now and then for somebody only slowing down, and down they'd dive), spinning right round. The runs
   * are kept apart, for those running.
   */
  private walks(): Map<string, THREE.AnimationClip> { return this.kept(this.walkClips, /_Poses?_|Crouch|Sprint|_Run_|_Spin_/); }
  private runs(): Map<string, THREE.AnimationClip> { return this.kept(this.runClips, /_Poses?_|Crouch|Sprint|_Spin_/); }
  private kept(out: Map<string, THREE.AnimationClip>, not: RegExp): Map<string, THREE.AnimationClip> {
    const all = this.assets.clips;
    if (this.keptOf.get(out) !== all.size) {
      this.keptOf.set(out, all.size);
      for (const [name, clip] of all) if (!not.test(name)) out.set(name, clip);
    }
    return out;
  }
  private readonly walkClips = new Map<string, THREE.AnimationClip>();
  private readonly runClips = new Map<string, THREE.AnimationClip>();
  private readonly keptOf = new Map<object, number>();
  private readonly seatPaths = new Map<string, Float32Array | null>();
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
    // about two in five people walk in the Relaxed style (the easygoing, the tired: gait.ts), once its clips have loaded in the background
    if (!w.relaxedReady && w.persona.gait.loose && this.dbRelaxed) w.relaxedReady = true;
    const mm = (w.mm ??= Object.assign(new MotionMatcher(this.db!), { tuning: { ...MATCH, searchEvery: 0.15 } }));
    // (at a run, from the runs: from half way between a walk and one)
    const fast = Math.hypot(vx, vz) > 2.1 * s || (w.v > 2.1 * s && Math.hypot(vx, vz) > 0.3);
    const from = fast ? (this.dbRun ??= matchDatabase("stand", this.runs(), this.assets.bodies.male.scene)) : w.relaxedReady ? this.dbRelaxed : this.db;
    if (from && mm.db !== from) mm.use(from);
    if (!w.matching) {
      const vx0 = Math.sin(w.heading) * w.v, vz0 = Math.cos(w.heading) * w.v;
      const start = w.v < 0.5 * s ? undefined : w.v < 2.8 * s ? UNREAL.Walk_Loop : UNREAL.Jog_Fwd_Loop;
      // (each at a point of the stride of their own: no two who set off together march in step)
      mm.reset(p.x, p.z, w.heading, vx0, vz0, start, start ? w.persona.gait.phase * w.c.clipLength(start) : 0);
      w.matching = true;
    }
    // How fast they go is how long a step and how quick: both a little more or less than the clip's own
    // (as people do it: at 1 m/s shorter steps and slower, at 1.6 longer and quicker), so the clip's
    // asked for just the pace it was recorded at, and the feet, warped to match (see the foot placement
    // below), stay where they're put.
    const asked = Math.hypot(vx, vz) / s, running = asked > 2.1;
    // (and their own way with it: longer steps and fewer, or short quick ones)
    let wantK = w.strideK ?? STRIDE.walk, wantB = 1;
    const going = this.gaitOf(w), long = running ? going.runStep : going.step;
    if (asked >= 0.05) {
      const native = running ? GAIT.run : w.relaxedReady && !fast ? GAIT.Relaxed : GAIT.Neutral, q = running ? asked / (GAIT.run * STRIDE.run) : asked / AMBLE;
      // (and their own way of it: one takes short quick steps, another long slow ones, at the same pace)
      wantB = THREE.MathUtils.clamp(q ** 0.45, 0.8, 1.16) / long;
      const mate = w.beside;
      if (mate && !running && mate.v > 0.4 && mate.beat) {
        // (side by side: the same steps, or one's forever catching the other up; but each at their own point of
        // the stride, never foot for foot)
        wantB = mate.beat;
        const a = mate.mm, i = mm.clip >= 0 ? mm.db.clips[mm.clip] : undefined;
        if (a && i && a.clip >= 0 && a.db.clips[a.clip]?.name === i.name && i.loops) {
          const T = i.duration / 4, apart = 0.22 + 0.56 * (((w.seed ^ mate.seed) >>> 5) % 89) / 88, d = ((((a.time - mm.time - apart * T) % T) + 2.5 * T) % T) - T / 2;
          wantB *= 1 + THREE.MathUtils.clamp(d * 0.35, -0.08, 0.08);
        }
      }
      else {
        // (and nobody else's: whoever's fallen in step with somebody near them takes theirs a little quicker or
        // slower till they're out of it, the pace kept by the length of the step)
        if (this.time >= (w.beatAt ?? 0)) this.outOfStep(w, wantB, running ? 0.04 : 0.065, AHEAD);
        wantB = THREE.MathUtils.clamp(wantB * (1 + (w.offbeat ?? 0)), 0.62, 1.7);
      }
      wantK = THREE.MathUtils.clamp(asked / (wantB * native), 0.38, 1);
    } else {
      // (stood still: each sways and breathes at their own rate, and not in time with whoever's by them)
      wantB = 0.9 + 0.002 * (w.persona.is.seed % 97);
      if (this.time >= (w.beatAt ?? 0)) this.outOfStep(w, wantB, 0.065, 3 * AHEAD);
      wantB *= 1 + (w.offbeat ?? 0);
    }
    const settle = 1 - Math.exp(-dt / 0.3);
    const K = (w.strideK = (w.strideK ?? wantK) + (wantK - (w.strideK ?? wantK)) * settle);
    const beat = (w.beat = (w.beat ?? wantB) + (wantB - (w.beat ?? wantB)) * settle);
    const st = mm.step(dt * beat * (w.own?.beat ?? 1), { x: p.x, z: p.z, yaw: w.heading }, { vx: vx / beat, vz: vz / beat, yaw }, s * K, this.step);
    p.x += st.dx;
    p.z += st.dz;
    w.heading = Math.atan2(Math.sin(w.heading + st.dyaw), Math.cos(w.heading + st.dyaw));
    c.root.rotation.set(0, w.heading, 0);
    // (paused, they've still the pace they had)
    if (dt > 0) w.v = Math.hypot(st.dx, st.dz) / Math.max(1e-4, dt);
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
    // (not in a building: the clip knows nothing of the shelves; `separate` eases them out of your way where there's room; nor for somebody on the balcony over them)
    if (w.floored || w.cared || Math.abs(this.avoid.y - p.y) > 1.5) return false;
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
      // (who they are first: somebody getting on looks it, somebody out for a run is dressed for one; nobody who walks
      // just as somebody already here does, and nobody who looks like those already standing round there)
      let s = 0, pr = r, spot = null as unknown as ReturnType<Crowd["spot"]>, body = null as BodyParams | null;
      for (let k = 0; k < 8; k++) {
        s = Math.floor(r() * 2 ** 31);
        pr = rng(s ^ 0x5bd1e995);
        spot = this.spot(pr);
        const is = personaOf(s), near = this.people.filter(o => Math.hypot(o.c.root.position.x - spot.x, o.c.root.position.z - spot.y) < 14).map(o => o.c.params);
        body = personUnlike(s, { ...this.whereAt?.(spot.x, spot.y), elder: is.age >= OLD, jogging: roleOf(is) === "jogger" }, near);
        if (!this.walksLike(gaitOf(is, { ...bodyOf(body), doing: roleOf(is) === "jogger" ? "jog" : undefined }))) break;
      }
      const c = new Character(this.assets, body!);
      // (on the ground there: the square's paving is a step above the ground it's laid on)
      c.root.position.set(spot.x, this.ground?.(spot.x, spot.y, 1.5, 4)?.y ?? 0, spot.y);
      const walker = this.walkerFor(c, s, pr);
      this.madeAs(walker, body!, s, { ...this.whereAt?.(spot.x, spot.y), elder: personaOf(s).age >= OLD, jogging: roleOf(personaOf(s)) === "jogger" });
      c.whenKitCame = () => { this.late.add(c); };
      this.asTheyAre(walker);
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

  /** The sets of moves some of them will want before long (the Relaxed walks once they've loaded, the runs), made a little each frame. */
  private prepare(): void {
    if ((!this.dbRun || !this.dbRelaxed) && this.time > this.dbAsk) {
      this.dbAsk = this.time + 1;
      const from = this.assets.bodies.male.scene;
      this.dbRun ??= databaseAhead("stand", this.runs(), from);
      this.dbRelaxed ??= databaseAhead("stand", this.walks(), from, "Relaxed");
    }
    makeAhead(1);
  }

  /** While frames run long, one robe fewer hangs each second; and one more once they don't. */
  private easeRobes(): void {
    const now = performance.now(), took = now - this.lastAt;
    this.lastAt = now;
    // (a pause, or another tab)
    if (took > 400) return;
    this.took += (took - this.took) * 0.04;
    if (now < this.easeAt || (this.took > LONG[0] ? Character.robesOff >= Character.robes : this.took > LONG[1] || Character.robesOff <= 0)) return;
    Character.robesOff += this.took > LONG[0] ? 1 : -1;
    this.easeAt = now + 1000;
  }
  /** when the last frame was, how long they've been taking, smoothed, and when the next robe may change, ms */
  private lastAt = 0;
  private took = 16;
  private easeAt = 0;

  /** Someone new: `c`, made from seed `s` (who they are drawn from `pr`). */
  private walkerFor(c: Character, s: number, pr: () => number, walking = false, age?: number): Whole<Walker> {
    const who = this.who(c, s, walking, age);
    return {
      c, seed: s, mode: "walk",
      persona: who,
      walk: this.unreal(who.kind === "jogger" ? "Jog_Fwd_Loop" : "Walk_Loop"),
      // they all stand with the sample's idle (by motion matching); loiterers fidget now and then
      idle: this.unreal("Idle_Loop"),
      pace: paceFor(who),
      target: this.spot(pr),
      heading: pr() * Math.PI * 2,
      until: 0,
      balance: 0,
      knock: new THREE.Vector2(),
      from: new THREE.Vector3(),
      cared: undefined,
      cloth: undefined,
      fleeing: false,
      bumped: 0,
      // (the bold fight back; nervous people never do)
      temper: who.temper,
      cooldown: 0,
      fightTime: 0,
      v: 0,
      // Everything else a walker may come to have, named here so that they're all laid out alike from the first:
      // gained one by one as each came to need it, no two people ended up with them in the same order, and the
      // engine, finding every walker a different shape, looked each field up the slow way (the crowd cost nearly
      // twice what it does).
      relaxedReady: undefined, fidgetUntil: undefined, watch: undefined, bearing: undefined, faced: undefined, alert: undefined, alertTill: undefined,
      calmAt: undefined, hurry: undefined, mm: undefined, matching: undefined, strideK: undefined, stride: undefined, contact: undefined, gaitLate: undefined, own: undefined, upright:
      undefined, flat: undefined, mmShown: undefined, matchedNow: undefined, slot: undefined, body: undefined, active: undefined, dodge: undefined,
      dodged: undefined, aside: undefined, punch: undefined, ik: undefined, stance: undefined, face2: undefined, aware: undefined, clamp: undefined, spring: undefined,
      way: undefined, halted: undefined, think: undefined, wantYaw: undefined, wantV: undefined, hold: undefined, ghost: undefined, floored:
      undefined, gave: undefined, gaveAt: undefined, kept: undefined, keptAt: undefined, slip: undefined, thin: undefined, onRoad: undefined, match:
      undefined, party: undefined, beside: undefined, skipped: undefined, owed: undefined, took: undefined, rad: undefined, beat: undefined, manners:
      undefined, carry: undefined, phone: undefined, phoneTill: undefined, phoneNext: undefined, roveYaw: undefined, rovePitch: undefined, roveTill:
      undefined, roveNext: undefined, broke: undefined, did: undefined, offbeat: undefined, beatAt: undefined, seatIn: undefined, seatOut: undefined,
      seatRise: undefined, seatUp: undefined, seatWay: undefined, late: undefined, keen: undefined, waiting: undefined, bagHue: undefined, near2:
      undefined, glance: undefined, glanceTill: undefined, near: undefined, low: undefined, ease: undefined, face: undefined, post: undefined, slack: undefined, gaze:
      undefined, quiet: undefined, table: undefined, eyes: undefined, fidget: undefined, stepping: undefined, seat: undefined, offers: undefined, empty: undefined, layer: undefined, chair: undefined, cup: undefined, sip: undefined, away: undefined, task:
      undefined, made: undefined, guest: undefined,
    };
  }

  /** Who the person with seed `s` is, in the body `c`: how they go about, walk and run (manner.ts). */
  private who(c: Character, s: number, walking = false, age?: number): Persona {
    const q = c.params;
    const b = bodyOf(q);
    return mannerOf(s, { woman: b.woman, build: b.weight, height: b.height, robe: b.robe, shoes: b.shoes, robed: covered(c), beads: q.look.wear?.about?.beads, walking, age });
  }

  /** Is anybody out (but `but`) whose walk would be taken for this one? */
  private walksLike(g: Gait, but?: Walker): boolean {
    for (const o of this.people) if (o !== but && !o.away && alike(o.persona.gait, g)) return true;
    return false;
  }

  /**
   * Take in someone who was somewhere else (a driver pulled out of their car): `c`, made from seed
   * `seed`, standing where they are now. They take the place of someone who's away (that one's
   * body is handed back, `spare`, to be someone else), or join the crowd if nobody is. `shove`: a
   * push at once, from `at` (world, N·s): they stagger, maybe go down, get up and run off away from
   * there. `elder`: whether their body was made an old one. Someone taken in this way never fights back.
   */
  adopt(c: Character, seed: number, shove?: { j: THREE.Vector3; at: THREE.Vector3; stun: number } | null, elder?: boolean): { walker: Walker; spare: Character | null } {
    // (not somebody out for a run: they're dressed for the drive; and as old as whoever made their body made them
    // look, `elder`. Not said, by how they'd have been dressed for the road: grey at the wheel, an old man's walk out of it)
    const old = elder ?? (c.params.look.wear ? wearFor(seed, { place: "street", driving: true }).age >= 58 : undefined), age = personaLooking(seed, old).age;
    const fresh = this.walkerFor(c, seed, rng(seed ^ 0x5bd1e995), true, age);
    fresh.temper = 1;
    c.whenKitCame = () => { this.late.add(c); };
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
    return !!w.guest || this.fighting(w) || !!w.active || w.mode === "held" || w.mode === "lineup" || w.fleeing || !!w.watch;
  }

  /** Send someone walking along a way (points x, z in order); `near`: how close to its end counts as there; `ease`: how briskly (1: their own pace). */
  go(w: Walker, way: readonly (readonly [number, number])[], near = 0.8, ease = 1): void {
    if (!way.length) return;
    const p = w.c.root.position, to = (w.way ??= new Way()).clear(p.x, p.z);
    for (const q of way) to.add(q[0], q[1]);
    this.walk(w, near, ease);
  }

  /** Send someone along the way already written in their `way`. */
  walk(w: Walker, near = 0.8, ease = 1): void {
    if (!w.way?.n) return;
    w.mode = "walk";
    w.floored = false;
    w.fleeing = false;
    w.watch = undefined;
    w.seat = w.seatWay = undefined;
    w.gaze = undefined;
    w.face = undefined;
    w.post = undefined;
    w.hold = false;
    w.ghost = false;
    w.target.set(w.way.endX, w.way.endZ);
    w.near = near;
    w.ease = ease;
    w.think = 0;
    w.wantYaw = undefined;
    if (!w.matching) w.c.play(w.walk, 0.3, this.paceOf(w, w.walk));
  }

  /** Straight on through a doorway to (x, z), whatever's solid there; `floored`: there's a real floor under them all the way. */
  through(w: Walker, x: number, z: number, floored = false): void {
    this.go(w, [[x, z]], 0.12, 0.8);
    w.ghost = true;
    w.floored = floored;
  }

  /** Have someone stand where they are for `secs`, facing `face` (as they are, if not given), keeping within `slack` m of `post` (x, z) if given. */
  stay(w: Walker, secs: number, face?: number, post?: readonly [number, number], slack = 0.3): void {
    w.mode = "stand";
    w.fleeing = false;
    w.hold = w.ghost = false;
    w.seat = w.seatWay = undefined;
    w.face = face;
    w.post = post ? (w.post ?? new THREE.Vector2()).set(post[0], post[1]) : undefined;
    w.slack = slack;
    w.fidgetUntil = 0;
    w.until = this.time + secs;
    if (!w.matching) { w.v = 0; w.c.play(w.idle, 0.4); }
  }

  /** How much faster than their own pace the weather has them walking: through rain, the less they like it the faster; not the old, and nobody under a roof. */
  private hasteOf(w: Walker): number {
    return this.rain > 0.35 && !w.persona.elder && !w.floored ? 1 + 0.22 * this.rain * (1.2 - w.persona.is.bold) : 1;
  }

  /**
   * In step with somebody within ten metres (the same clip, the same moment of the stride to a fifth of a second), or
   * soon to be? Of a cadence a little slower, their own (`beat`) or a little quicker, the one that has them in step
   * with the fewest, the least long, over the next few seconds (`ahead`; the steps between them `by`): `offbeat`, a
   * part of their cadence, till looked at again in half a second. (Not simply away from whoever's nearest in time: with two such on either side that was
   * neither way, and two who both slowed for a third stayed together for as long as nine seconds.)
   */
  private outOfStep(w: Walker, beat: number, by: number, ahead: number): void {
    const mm = w.mm, i = mm && mm.clip >= 0 ? mm.db.clips[mm.clip] : undefined, p = w.c.root.position, was = w.offbeat ?? 0;
    w.beatAt = this.time + 0.35 + 0.003 * (w.persona.is.seed % 97);
    w.offbeat = 0;
    if (!mm || !i?.loops) return;
    // (a walk's loop is two strides long: the same moment of either is in step)
    const T = w.mode === "walk" ? i.duration / 2 : i.duration;
    let n = 0;
    for (const o of this.people) {
      const a = o.mm;
      if (o === w || o.away || o.mode !== w.mode || !a || a.clip !== mm.clip || a.db !== mm.db || o.beside === w) continue;
      const q = o.c.root.position, dx = q.x - p.x, dz = q.z - p.z;
      if (dx * dx + dz * dz > 100 || n >= LEVEL.length) continue;
      // (dead level: one of the two goes ahead, the same one whoever asks)
      const d = ((((mm.time - a.time) % T) + 1.5 * T) % T) - T / 2;
      LEVEL[n] = Math.abs(d) < 0.02 ? (w.persona.is.seed > o.persona.is.seed ? 0.02 : -0.02) : d;
      PACED[n++] = o.beat ?? 1;
    }
    if (!n) return;
    let least = Infinity;
    for (let c = -2; c <= 2; c++) {
      const off = c * by, mine = beat * (1 + off);
      let cost = 0.12 * Math.abs(c) + (Math.abs(off - was) > by / 2 ? 0.15 : 0);
      for (let k = 0; k < n; k++) {
        // how long, of the next few seconds, the two are within a fifth of a second of each other (squared: one long spell's worse than two short ones)
        const v = mine - PACED[k]!;
        let secs = 0;
        for (let turn = -1; turn <= 1; turn++) {
          const d = LEVEL[k]! + turn * T;
          if (Math.abs(v) < 1e-3) { if (Math.abs(d) < IN_STEP) secs += ahead; continue; }
          const a = (-IN_STEP - d) / v, b = (IN_STEP - d) / v;
          secs += Math.max(0, Math.min(ahead, Math.max(a, b)) - Math.max(0, Math.min(a, b)));
        }
        cost += secs * secs;
      }
      if (cost < least) { least = cost; w.offbeat = off; }
    }
  }

  /**
   * Have someone sit where they are (on a seat there) for `secs`, facing `face`, holding `clip`. With `into` (a
   * clip of sitting down that ends as `clip` begins, taken up `from` seconds in) they lower themselves onto it,
   * and with `out` (one of getting up, that begins as `clip` does, on their feet `rise` seconds in) they get up
   * off it before they go: the old slower at both. With `onto` (where the seat is) and several `into` to choose
   * from, they take the one that comes up to a seat as they've come up to this one, from where in it they are
   * now, and walk its last step, turn and sit by its own path over the ground; with `room` in front of the seat
   * they step forward off it as they get up (at a table they stand where they sat).
   */
  sit(w: Walker, secs: number, face: number, clip: string, into?: string | readonly (readonly [string, number])[], from = 0, out?: string, rise = 1.9, onto?: readonly [number, number], room = false): boolean {
    if (!(w.c.clipLength(clip) > 0)) return false;
    const slow = w.persona.elder ? 0.78 : 1, p = w.c.root.position;
    let name = typeof into === "string" ? into : undefined, way: Walker["seatWay"];
    if (onto) way = { x: onto[0], z: onto[1], face, path: null, at: this.time, from: 0, rate: slow, off: [0, 0, 0], done: 0, room };
    // (already sat there: they stay as they are)
    if (way && w.seat === clip && w.seatIn === undefined && !w.seatUp && Math.hypot(p.x - way.x, p.z - way.z) < 0.25) into = undefined;
    if (way && into && typeof into !== "string") {
      // where they are, and which way they face, as the seat sees it
      const dx = p.x - way.x, dz = p.z - way.z, c = Math.cos(face), sn = Math.sin(face), k = w.c.scale;
      const lx = (dx * c - dz * sn) / k, lz = (dx * sn + dz * c) / k, ly = wrap(w.heading - face);
      let best = 0.9, n = 0;
      for (const [one, lowers] of into) {
        const path = this.seatPath(w, one);
        if (!path) continue;
        // (a taste of their own between two that'd do as well: the left foot first, or the right)
        const own = 0.06 * (((Math.abs(Math.floor(w.persona.is.seed)) + n++ * 7) % 10) / 10);
        // (from the last stride up to it till they're about to lower themselves)
        for (let i = Math.max(0, Math.round((lowers - 1.9) * SEAT_HZ)), end = Math.min(path.length / 3 - 1, Math.round((lowers - 0.35) * SEAT_HZ)); i <= end; i++) {
          const cost = Math.hypot(lx - path[i * 3]!, lz - path[i * 3 + 1]!) + 0.22 * Math.abs(wrap(ly - path[i * 3 + 2]!)) + own;
          if (cost < best) { best = cost; name = one; way.path = path; way.from = i / SEAT_HZ; way.off = [lx - path[i * 3]!, lz - path[i * 3 + 1]!, wrap(ly - path[i * 3 + 2]!)]; }
        }
      }
      // (none of them comes up to it from here: the nearest to the end of the first, and eased onto the seat)
      if (!name && into.length) { const [one, lowers] = into[Math.abs(Math.floor(w.persona.is.seed)) % into.length]!; name = one; way.from = lowers - 0.75; way.off = [lx, lz, ly]; }
      from = way.from;
    }
    const down = name ? (w.c.clipLength(name) - from) / slow : 0;
    this.stay(w, secs + Math.max(0, down), face);
    w.seat = clip;
    w.matching = false;
    w.v = 0;
    w.seatIn = w.seatUp = undefined;
    w.seatOut = out && w.c.clipLength(out) > 0 ? out : undefined;
    w.seatRise = rise / slow;
    w.seatWay = way;
    if (down > 0.5) {
      w.c.play(name!, 0.35, slow, from);
      w.seatIn = this.time + down - 0.45;
      if (way) { this.seatStep(w, way); return true; }
    } else w.c.play(clip, 0.7);
    if (way) { p.x = way.x; p.z = way.z; way.done = 1; }
    w.heading = face;
    w.c.root.rotation.set(0, face, 0);
    return true;
  }

  /** a sitting-down (or getting-up) clip's own path over the ground (seat.ts) */
  private seatPath(w: Walker, name: string, up = false): Float32Array | null {
    let path = this.seatPaths.get(name);
    if (path === undefined) this.seatPaths.set(name, path = seatPath(w.c, name, up));
    return path;
  }

  /** Where the clip of sitting down (or getting up) has them now: there, and turned as it turns them. */
  private seatStep(w: Walker, way: NonNullable<Walker["seatWay"]>): void {
    const path = w.seatUp ? way.up : way.path, p = w.c.root.position;
    let x = 0, z = 0, turn = 0;
    if (path) {
      const f = Math.min(path.length / 3 - 1.001, Math.max(0, (way.from + (this.time - way.at) * way.rate) * SEAT_HZ)), i = Math.floor(f), k = f - i, a = i * 3;
      x = path[a]! + (path[a + 3]! - path[a]!) * k; z = path[a + 1]! + (path[a + 4]! - path[a + 1]!) * k; turn = path[a + 2]! + (path[a + 5]! - path[a + 2]!) * k;
    }
    if (!w.seatUp) {
      // what they were off its path by is made up as it brings them in: all of it by the time it has them at the seat
      // (with no path: over the half second it takes to bend)
      const o = way.off, far = path ? Math.hypot(path[Math.round(way.from * SEAT_HZ) * 3]!, path[Math.round(way.from * SEAT_HZ) * 3 + 1]!) + 0.3 * Math.abs(path[Math.round(way.from * SEAT_HZ) * 3 + 2]!) : 0;
      const got = far > 0.05 ? 1 - (Math.hypot(x, z) + 0.3 * Math.abs(turn)) / far : (this.time - way.at) / 0.7;
      way.done = Math.max(way.done, Math.min(1, Math.max(got, (this.time - way.at) * way.rate / 2.2)));
      const left = 1 - way.done * way.done * (3 - 2 * way.done);
      x += o[0] * left; z += o[1] * left; turn += o[2] * left;
    }
    const k = w.c.scale, c = Math.cos(way.face), sn = Math.sin(way.face);
    p.x = way.x + (x * c + z * sn) * k;
    p.z = way.z + (z * c - x * sn) * k;
    w.heading = wrap(way.face + turn);
    w.c.root.rotation.set(0, w.heading, 0);
  }

  /** Have someone standing play a clip once (a gesture), then stand as before. */
  gesture(w: Walker, clip: string): boolean {
    if (w.mode !== "stand" || w.seat || w.dodge || (w.stance?.stepping ?? -1) >= 0 || (w.fidgetUntil ?? 0) > this.time || !(w.c.clipLength(clip) > 0)) return false;
    w.c.play(clip, 0.4);
    w.matching = false;
    w.v = 0;
    w.fidgetUntil = this.time + Math.max(1, w.c.clipLength(clip) - 0.4);
    return true;
  }

  /**
   * Put someone somewhere at once (their capsule with them), standing, facing `heading`; back from
   * being away, as somebody new from there (`as`: dressed for that kind of place, whatever the map
   * says; "same": who they were, back out from wherever they'd gone in).
   */
  place(w: Walker, x: number, z: number, heading: number, y = this.ground?.(x, z, 1.5, 4)?.y ?? 0, as?: Place | "same"): void {
    const c = w.c, p = c.root.position;
    if (w.away && as !== "same") this.redress(w, x, z, as);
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
    w.hold = w.ghost = w.onRoad = w.floored = false;
    w.gave = 0;
    w.low?.sit.undo(); w.chair?.undo();
    w.seat = w.seatWay = w.low = w.chair = undefined;
    w.offers = w.empty = false;
    w.layer?.undo(); w.layer = undefined;
    w.face = undefined;
    w.post = undefined;
    w.gaze = undefined;
    w.glance = undefined;
    w.match = undefined;
    w.skipped = w.owed = 0;
    w.manners?.reset();
    w.bearing?.reset();
    w.own?.reset();
    w.stance?.reset();
    w.phone = null;
    w.phoneNext = w.roveNext = w.did = undefined;
    w.waiting = false;
    w.keen = w.late = undefined;
    w.faced = w.alertTill = undefined;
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
    w.guest = undefined;
    w.mode = "stand";
    w.until = Infinity;
    w.fleeing = false;
    w.watch = undefined;
    w.hold = w.ghost = w.onRoad = w.floored = false;
    w.low?.sit.undo(); w.chair?.undo();
    w.seat = w.seatWay = w.low = w.chair = undefined;
    w.table = w.cared = w.cloth = undefined;
    w.manners?.reset();
    w.c.root.visible = false;
    w.c.root.position.y = -1000;
    w.quiet = undefined;
    if (w.c.barefoot) w.c.feet(false, true, true);
    if (w.body) { this.world?.remove(w.body); w.body = undefined; }
  }

  /**
   * Someone turning up at a place is someone from there, and somebody else: new clothes and a new face on the same
   * body, and their own way of going about (the same sort of person, so that what they were sent there for holds:
   * a jogger's still out for a run, an elder still one).
   */
  private redress(w: Walker, x: number, z: number, as?: Place): void {
    const p = w.c.params;
    if (!this.whereAt || p.mannequin) return;
    const at = this.whereAt(x, z), was = w.persona;
    // (somebody new of the same sort, so whatever they were sent out to do still suits them; and who walks like nobody here, if there's such a one)
    // (nobody like those they'll be seen beside; and the whole of them, their height and build with their face: they're out of sight)
    const near = this.people.filter(o => o !== w && !o.away && Math.hypot(o.c.root.position.x - x, o.c.root.position.z - z) < 14).map(o => o.c.params), doing = was.kind === "jogger" ? "jog" as const : undefined;
    let seed = 0, is = was.is, n = p, body = bodyOf(p);
    // (their walk goes by their own height and build as well, which aren't known till they're drawn up: another, if that makes it somebody's here)
    for (let go = 0; go < 5; go++) {
      let ok = 0;
      for (let k = 0; k < 48; k++) {
        const s = (this.fresh = Math.imul(this.fresh + 0x2f6e2b1, 0x5bd1e995) >>> 0), q = personaOf(s);
        if (!ok) { seed = s; is = q; }
        if (q.age >= OLD !== was.elder || roleOf(q) !== was.kind) continue;
        seed = ok = s; is = q;
        if (!this.walksLike(gaitOf(q, { ...body, doing }), w)) break;
      }
      n = personUnlike(seed, { ...at, place: as ?? at.place, sex: p.sex, elder: was.elder, jogging: !as && was.kind === "jogger" }, near);
      if (!ok || !this.walksLike(gaitOf(is, { ...bodyOf(n), doing }), w)) break;
      body = bodyOf(n);
    }
    w.c.apply(n);
    this.madeAs(w, n, seed, { ...at, place: as ?? at.place, sex: p.sex, elder: was.elder, jogging: !as && was.kind === "jogger" });
    this.refit(w);
    if (is.age >= OLD !== was.elder || roleOf(is) !== was.kind) return;
    w.seed = seed;
    w.persona = this.who(w.c, seed);
    this.asTheyAre(w);
    w.gaitLate = undefined;
    w.pace = paceFor(w.persona);
    w.temper = w.persona.temper;
    if (w.manners) w.manners.lively = w.persona.lively;
    // (the same bearing, with the new person's habits)
    if (w.bearing) { w.bearing.habit = this.habitOf(w, rng(w.seed ^ 0x5bd1)); w.bearing.reset(); }
    w.relaxedReady = false;
  }

  // ---- playing online: another player's people --------------------------------------------------------

  /** the session's time, s, and how far behind it the others' people are shown (null: solo) */
  shared: { now: number; behind: number } | null = null;
  /** one of another player's was hit or run into here: they're this game's from now on */
  onClaim: ((from: number, gid: number, w: Walker) => void) | null = null;

  private madeAs(w: Walker, p: BodyParams, is: number, where: Where): void {
    w.made = { seed: p.seed ?? is, is, where: p.look.wear?.cast ? where : { ...where, cast: undefined }, look: w.c.params.look };
  }
  /** Who they are, for somebody else's game (null: made some other way: a child, somebody dressed for an occasion). */
  madeOf(w: Walker): Made | null { return w.made && w.made.look === w.c.params.look && !w.cared ? w.made : null; }

  /** Somebody of this game's own who isn't out, made into one of another player's. */
  host(who: Made, from: number, gid: number, at: GuestAt): Walker | null {
    const p = personFor(who.seed, who.where); let w: Walker | undefined;
    for (const o of this.people) if (o.away && !o.task && o.mode !== "held" && o.mode !== "lineup" && !o.c.params.mannequin && (!w || (w.c.params.sex !== p.sex && o.c.params.sex === p.sex))) w = o;
    if (!w) return null;
    w.c.apply(p); this.madeAs(w, p, who.is, who.where); this.refit(w);
    w.seed = who.is; w.persona = this.who(w.c, who.is); this.asTheyAre(w); w.gaitLate = undefined; w.pace = paceFor(w.persona); w.temper = w.persona.temper;
    if (w.manners) w.manners.lively = w.persona.lively;
    if (w.bearing) { w.bearing.habit = this.habitOf(w, rng(w.seed ^ 0x5bd1)); w.bearing.reset(); }
    w.relaxedReady = false; this.place(w, at.x, at.z, at.yaw, at.y, "same");
    w.guest = { from, gid, told: [at], heard: at.t, lost: 0, clip: "", at: at.at }; w.until = Infinity;
    return w;
  }

  /** As they were a moment ago where they're from: where they stood and walked, and how. */
  private guestStep(w: Walker, dt: number): void {
    const g = w.guest!, T = g.told, c = w.c, p = c.root.position, t = (this.shared?.now ?? 0) - (this.shared?.behind ?? 0);
    let i = T.length - 1; while (i > 0 && T[i]!.t > t) i--;
    const a = T[i]!, b = T[i + 1], h = b ? b.t - a.t : 1, k = b ? THREE.MathUtils.clamp((t - a.t) / h, 0, 1) : 0, on = b ? 0 : THREE.MathUtils.clamp(t - a.t, 0, 0.4);
    if (b) { p.set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k); w.v = a.v + (b.v - a.v) * k; }
    else { p.set(a.x + Math.sin(a.yaw) * a.v * on, a.y, a.z + Math.cos(a.yaw) * a.v * on); w.v = t - a.t > 0.5 ? 0 : a.v; }
    w.heading = a.yaw + (b ? Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)) * k : 0);
    c.root.rotation.set(0, w.heading, 0);
    const s = b && k > 0.5 ? b : a, seat = !!(s.bits & BIT.seat);
    w.mode = w.v > 0.15 && !seat ? "walk" : "stand"; w.matching = w.matchedNow = !!(s.bits & BIT.matched); w.strideK = s.stride; w.ghost = !!(s.bits & BIT.ghost); w.until = Infinity; w.way = undefined;
    w.carry = s.bits & BIT.bag ? "bag" : null; w.cup = s.bits & BIT.cup ? w.cup ?? "coffee" : undefined;
    w.phone = s.bits & BIT.read ? "read" : s.bits & BIT.call ? "call" : null; w.phoneTill = Infinity; w.phoneNext = Infinity;
    // (on by its own time, and gently to where it's said to be: a jump only where theirs jumped)
    const len = c.clipLength(s.clip) || 1, want = s.at + Math.max(0, t - s.t); g.at += dt; let off = want - g.at; off -= Math.round(off / len) * len;
    const jump = g.clip !== s.clip || Math.abs(off) > 0.3; g.at = jump ? want : g.at + off * Math.min(1, dt * 5);
    c.playAt(s.clip, ((g.at % len) + len) % len, g.clip ? 0.2 : 0, jump); g.clip = s.clip;
    w.seat = seat ? s.clip : undefined;
    c.update(dt);
  }

  /** Somebody down on the ground, as the get-up clip lies that's nearest to how they lie: where it'd stand, which way, and which. */
  lying(w: Walker): { x: number; y: number; z: number; yaw: number; clip: string } | null {
    const c = w.c, a = c.bone("pelvis"), b = c.bone("Head"); if (!w.active || !a || !b) return null;
    const g = getUpClip(c, w.active), p = a.getWorldPosition(new THREE.Vector3()), h = b.getWorldPosition(new THREE.Vector3()), l = LIES[g.name]; if (!l) return null;
    const yaw = Math.atan2(h.x - p.x, h.z - p.z) - l[2], s = Math.sin(yaw), k = Math.cos(yaw);
    return { x: p.x - (l[0] * k + l[1] * s), y: w.active.spot(new THREE.Vector3()).y, z: p.z - (l[1] * k - l[0] * s), yaw, clip: g.name };
  }
  /** (another player's to knock about from now on) whatever this game had begun with them is over */
  calm(w: Walker): void { if (w.active) this.release(w, false); w.punch?.cancel(); w.dodge = undefined; w.fleeing = false; w.knock.set(0, 0); w.mode = "stand"; w.until = Infinity; }

  /** Whoever was another player's is this game's own now, as they are. */
  own(w: Walker): void {
    w.guest = undefined; w.seat = undefined; w.phone = null; w.phoneTill = w.phoneNext = undefined; w.matching = false; w.ghost = false; w.cup = undefined;
    if (w.mode === "stand" || w.mode === "walk") { w.mode = "stand"; w.until = this.time; }
  }
  private claimed(w: Walker): void { const g = w.guest!; w.guest = undefined; w.seat = undefined; this.onClaim?.(g.from, g.gid, w); }

  /** One of the people with names walks as their own years have them, whoever's legs they were given, and runs only if they're out for a run. */
  private asTheyAre(w: Walker): void {
    const p = w.c.params, elder = (p.years ?? 30) >= 58, sits = w.persona.kind === "jogger" && !runs(p);
    if (p.look.wear?.cast && (elder !== w.persona.elder || sits)) w.persona = this.who(w.c, w.seed, sits, personaLooking(w.seed, elder).age);
  }

  /** How many of those about at a place would be women, 0 … 1 (null: nobody's said what the place is). */
  womenAt(x: number, z: number): number | null {
    return this.whereAt ? womenShare(this.whereAt(x, z)) : null;
  }

  /** Those whose clothes came late (the people's files): each changes once they're on their feet, not half-way through a fall. */
  private readonly late = new Set<Character>();
  private changeLate(): void {
    for (const c of this.late) {
      const w = this.people.find(o => o.c === c);
      if (w && !w.away && (w.active || (w.mode !== "walk" && w.mode !== "stand" && w.mode !== "held" && w.mode !== "lineup"))) continue;
      this.late.delete(c);
      if (w) this.remade(w, () => c.apply(c.params));
      else c.apply(c.params);
    }
  }

  /** Give someone another body (`make`), with everything that poses it starting afresh on its new bones, in the pose they're in. */
  private remade(w: Walker, make: () => void): void {
    w.layer?.undo();
    w.sip?.undo();
    w.manners?.undo();
    w.spring?.undo();
    w.ik?.undo();
    w.clamp?.undo();
    w.low?.sit.undo(); w.chair?.undo();
    make();
    w.face2?.rest();
    w.ik = undefined; w.stance = undefined; w.face2 = undefined; w.clamp = undefined; w.spring = undefined; w.sip = undefined; w.manners = undefined; w.bearing = undefined; w.own = undefined; w.gaitLate = undefined;
    if (w.punch) { w.punch.undo(); w.punch.useClips(w.c, true); }
    w.matching = false;
    w.c.update(0);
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
      w.hold = w.ghost = false;
      w.seat = w.seatWay = undefined;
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
    w.hold = w.ghost = false;
    w.seat = w.seatWay = undefined;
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

  /** how somebody greets, talks and carries things (made the first time it's wanted) */
  mannersOf(w: Walker): Manners {
    if (w.manners) return w.manners;
    const m = (w.manners = new Manners(w.c));
    m.lively = w.persona.lively;
    return m;
  }

  /** can they punch (the punches are made from the arm's bones: the sample has none) */
  private canPunch(_w: Walker): boolean {
    return true;
  }

  /**
   * One of the sample's idle breaks that has loaded (they load in the background), or none yet: each person goes
   * through them in an order of their own, and never starts on one that somebody near is in the middle of.
   */
  private idleBreak(w: Walker): string | null {
    const n = IDLE_BREAKS.length, p = w.c.root.position, from = (w.seed >>> 5) + (w.broke = (w.broke ?? 0) + 1 + Math.floor(Math.random() * 3)) * 7;
    pick: for (let k = 0; k < n; k++) {
      const name = IDLE_BREAKS[(from + k * 7) % n]!;
      if (!(w.c.clipLength(name) > 0)) continue;
      for (const o of this.people) {
        if (o === w || o.away || o.c.playing !== name) continue;
        const q = o.c.root.position;
        if (Math.abs(q.x - p.x) < 9 && Math.abs(q.z - p.z) < 9) continue pick;
      }
      return name;
    }
    return null;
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

  /** everyone about, for the steering: you too, and how fast each is going */
  private readonly about = new Bodies();
  private frame = 0;
  private readonly meWas = new THREE.Vector3(NaN, 0, 0);

  /** Who's where, for the steering: people by their place in `people` (someone away: far off), then you. */
  private gather(dt: number): void {
    const b = this.about;
    b.n = 0;
    for (const w of this.people) {
      if (w.away) { b.add(1e7, 1e7, 0, 0, 0); continue; }
      const p = w.c.root.position, v = w.mode === "walk" ? w.v : 0;
      b.add(p.x, p.z, Math.sin(w.heading) * v, Math.cos(w.heading) * v, this.radius(w), w.party ?? 0);
    }
    const a = this.avoid, was = this.meWas, near = Math.hypot(a.x - was.x, a.z - was.z) < 3;
    b.add(a.x, a.z, near && dt > 0 ? (a.x - was.x) / dt : 0, near && dt > 0 ? (a.z - was.z) / dt : 0, 0.34);
    was.copy(a);
  }

  /** how much room their body takes, m */
  private radius(w: Walker): number {
    if (w.rad === undefined) { const q = w.c.params; w.rad = capsuleFor(q.height / 100, q.weight, q.muscle, w.c.mass).radius * 0.9; }
    return w.rad;
  }

  /** going about their business: not hit, fighting, watching or being looked at by the panel */
  private restful(w: Walker): boolean {
    return (w.mode === "walk" || w.mode === "stand") && !w.fleeing && !w.watch && !w.dodge && !w.active && w.balance < 0.05;
  }

  /** how many frames someone at `p` may go between one move and the next */
  private beats(w: Walker, cam: THREE.Vector3): number {
    const p = w.c.root.position, dx = p.x - cam.x, dy = p.y + 1 - cam.y, dz = p.z - cam.z, d = Math.hypot(dx, dy, dz);
    // (behind the camera or to one side, but near enough to hear: a frame in two)
    if (d > 6 && (!w.c.inView || dx * FWD.x + dy * FWD.y + dz * FWD.z < d * 0.25)) return d > 30 ? 4 : 2;
    return d > 90 ? 3 : d > 42 ? 2 : 1;
  }

  /**
   * On along a way: now and then a look at where they're going and who's about (steer.ts: more often
   * the nearer you are), and in between on as they'd settled; their director told when they're there.
   */
  private walkOn(w: Walker, led: Director, at: number, dt: number, cam: THREE.Vector3): void {
    const p = w.c.root.position, way = w.way!, dash = this.time < (w.late ?? 0), running = w.fleeing || dash || w.persona.kind === "jogger";
    w.think = (w.think ?? 0) - dt;
    // (how long they've been held up, forgotten again as they get on)
    w.halted = w.v < 0.2 && !w.hold ? Math.min(3, (w.halted ?? 0) + dt) : Math.max(0, (w.halted ?? 0) - dt * 0.7);
    if (w.think <= 0 || w.wantYaw === undefined) {
      const d = p.distanceTo(cam);
      w.think = (d < 25 ? 0.1 : d < 60 ? 0.18 : 0.3) * (0.85 + 0.3 * Math.random());
      led.guide(w);
      if (w.mode !== "walk") { this.halt(w, cam, dt); return; }
      // (nobody dawdles over a road, however slowly they stroll along beside it; nor with somewhere to be by a time)
      const own = w.persona.speed * Math.sqrt(w.c.scale) * ((w.hurry ?? 0) > this.time ? 1.4 : w.phone === "read" ? 0.82 : 1) * this.hasteOf(w);
      // (late: they run for it, each as they run: a trot, a jog, flat out)
      const full = w.fleeing ? Math.max(3.2, w.persona.gait.run) : dash ? Math.max(2.3, w.persona.gait.run * 0.85) : w.onRoad || this.time < (w.keen ?? 0) ? Math.max(own, w.persona.elder ? 1.05 : 1.3) : own, end = Math.hypot(way.endX - p.x, way.endZ - p.z);
      if (w.ghost) {
        NEXT.yaw = Math.atan2(way.endX - p.x, way.endZ - p.z);
        NEXT.speed = Math.min(1, full);
        // (there, or past it)
        NEXT.there = end < 0.12 || (way.endX - way.ox) * (way.endX - p.x) + (way.endZ - way.oz) * (way.endZ - p.z) <= 0;
        if (w.floored && !NEXT.there) this.giveWay(w, led, at, end);
      } else {
        const g = GOER;
        g.x = p.x; g.z = p.z; g.yaw = w.heading; g.v = w.v; g.pace = w.match ?? full * (w.ease ?? 1); g.r = this.radius(w); g.way = way; g.near = w.near ?? 0.8;
        g.self = at; g.party = w.party ?? 0; g.room = w.fleeing ? 0 : (w.persona.space - 0.6) * 0.35; g.squeeze = (w.halted ?? 0) > 1.3;
        steer(g, led.footing, this.about, led.cars, NEXT);
        // (you're standing where they're going: as near as that will do)
        if (end < 2.4 && Math.hypot(way.endX - this.avoid.x, way.endZ - this.avoid.z) < 1.2) NEXT.there = true;
        w.onRoad = led.footing.road(p.x, p.z);
      }
      if (NEXT.there) {
        w.ghost = false;
        if (w.fleeing) this.wander(w); else led.arrived(w);
        if (w.mode !== "walk") { if (!w.seat && !w.away) this.halt(w, cam, dt); return; }
        // (sent on somewhere else: looked at next frame)
        w.wantYaw = w.heading; w.wantV = Math.min(w.v, full); w.think = 0;
      } else { w.wantYaw = NEXT.yaw; w.wantV = w.hold ? 0 : NEXT.speed; }
    }
    const fromX = p.x, fromZ = p.z;
    const v = w.wantV ?? 0, yaw = w.wantYaw ?? w.heading, off = w.floored && !w.slip && this.time - (w.keptAt ?? -99) < 0.2 ? Math.hypot(p.x - this.avoid.x, p.z - this.avoid.z) : 0;
    if (this.canMatch(w, cam)) this.matchMove(w, Math.sin(yaw) * v, Math.cos(yaw) * v, yaw, dt);
    else {
      // (in a building there's no room for a wide turn: round first, then on)
      const on = w.floored ? v * Math.max(0, Math.cos(yaw - w.heading)) : v;
      this.turnTo(w, yaw, dt, 1.2 + 1.2 / (1 + w.v));
      if (on > 0.05 || w.v > 0.05) this.stride(w, this.unreal(running && v > 1.9 ? "Jog_Fwd_Loop" : "Walk_Loop"), on, dt);
      else { w.v = 0; w.c.play(w.idle, 0.4); }
    }
    // (waiting for you: a stride takes most of a metre to end, and it doesn't end in you)
    if (off) {
      const dx = p.x - this.avoid.x, dz = p.z - this.avoid.z, d = Math.hypot(dx, dz), least = Math.min(off, this.radius(w) + 0.3);
      if (d < least && d > 1e-3) { p.x += dx * (least / d - 1); p.z += dz * (least / d - 1); }
    }
    // and never into anything solid: eased out along the way it's clearest. (Far off a step is a long one, and at a run it
    // can end well inside a car's corner: eased out again, and where that isn't enough the step isn't taken)
    if (!w.ghost && this.keepOut(w, led, dt)) {
      for (let k = 0; k < 2 && led.footing.gap(p.x, p.z) < 0.1; k++) this.keepOut(w, led, dt);
      if (led.footing.gap(p.x, p.z) < Math.min(0.1, led.footing.gap(fromX, fromZ))) { p.x = fromX; p.z = fromZ; }
    }
  }

  /**
   * In a building their way's laid out between the furniture, and nothing steers them on it. Somebody
   * before them: they go after them if they're off the same way, round them if there's floor beside
   * them, and else they wait, as at a kerb; a few seconds, and then on, past you slowly and to one
   * side, so that nobody holds a doorway for good (nor are you pushed along before them: a nudge, and
   * they're through: `squeeze`). However many come: whoever's behind somebody you hold up has been
   * waiting for you as long, and it's one nudge between them.
   */
  private giveWay(w: Walker, led: Director, at: number, end: number): void {
    const p = w.c.root.position, b = this.about, me = this.people.length, yaw = NEXT.yaw, sx = Math.sin(yaw), sz = Math.cos(yaw), r = this.radius(w), ex = w.way!.endX, ez = w.way!.endZ, past = this.squeeze(w, led, sx, sz);
    let who = -1, d = Infinity, side = 0, gap = 0;
    for (let i = 0; i < b.n; i++) {
      const dx = b.x[i]! - p.x, dz = b.z[i]! - p.z;
      if (i === at || (i === me && past) || Math.abs(dx) > 2.8 || Math.abs(dz) > 2.8 || Math.abs((i < me ? this.people[i]!.c.root.position.y : this.avoid.y) - p.y) > 1.2) continue;
      // (how far along their way, and how far to their left of it: not beside or behind them, nor out of touch of where they're going; the sooner, the faster they're closing)
      const a = dx * sx + dz * sz, s = dx * sz - dz * sx, reach = r + b.r[i]!, l = Math.hypot(dx, dz);
      // (the nearest; but you, once they're up to you, whoever else is nearer: one of their own on past you, whom they'd follow, and push you along before them)
      if (a < 0.08 || a > reach + 0.5 + Math.max(0, w.v - b.vx[i]! * sx - b.vz[i]! * sz) * 0.7 || (l >= d && !(i === me && a - reach <= BY)) || Math.abs(s) > reach || (a - b.r[i]! > end && Math.hypot(b.x[i]! - ex, b.z[i]! - ez) > reach)) continue;
      who = i; d = l; side = s; gap = a - reach;
    }
    if (who < 0) return;
    const reach = r + b.r[who]!, ox = b.x[who]!, oz = b.z[who]!, along = b.vx[who]! * sx + b.vz[who]! * sz, o = who === me ? null : this.people[who]!;
    // (you in the way, or they're behind somebody you're in the way of: held up by you all this while, shuffle about as they may, and in the end it's enough)
    const held = o ? !!o.slip || this.time - (o.keptAt ?? -99) < 0.5 : gap <= BY;
    if (held) {
      const since = this.time - (w.keptAt ?? -99);
      w.kept = since > 8 ? 0 : (w.kept ?? 0) + Math.min(since, 0.5);
      w.keptAt = this.time;
    }
    // (up against you, it may be them you're moving for: that's not going the same way)
    if (along > 0.25 && !(who === me && d < reach + 0.1)) { NEXT.speed = Math.min(NEXT.speed, d < reach + 0.15 ? along * 0.8 : along); return; }
    // (there's somebody where they're going: as near as that will do)
    if (end < reach + 0.4 && Math.hypot(ox - ex, oz - ez) < reach && led.indoors(w, p.x, p.z, p.x, p.z)) { NEXT.there = true; return; }
    // close by them on the side they're less on, or aren't stepping to (face to face: both to their right), if there's floor there (up against them: a little away from them, too)
    if (!o && gap <= BY && w.kept! > WAITS.you) { w.slip = { at: this.time }; this.squeeze(w, led, sx, sz); return; }
    // (somebody who stands beside their way, not held up by you: a step to one side of them, then the other, and on like that for as long as they stand there; after a while of it, straight on by them)
    if (o && !held && this.heldUp(w) > 2 * WAITS.them) return;
    const R = reach + 0.05, to = Math.atan2(ox - p.x, oz - p.z), off = d < R ? Math.PI / 2 + Math.min(0.7, (R - d) * 10) : Math.asin(R / d), far = Math.max(0.4, Math.sqrt(Math.max(0, d * d - R * R)) + 0.15), drift = b.vx[who]! * sz - b.vz[who]! * sx, first = Math.abs(drift) > 0.15 ? -Math.sign(drift) : side < -0.1 ? 1 : -1;
    for (const s of [first, -first]) {
      // (not the way they're stepping themselves: they've no other, so they're let by)
      if (s * drift > 0.15) continue;
      const y = to + s * off, qx = p.x + Math.sin(y) * far, qz = p.z + Math.cos(y) * far;
      if (!led.indoors(w, p.x, p.z, qx, qz) || !led.indoors(w, qx, qz, qx + sx * 0.3, qz + sz * 0.3) || this.taken(at, who, p.y, qx, qz, r)) continue;
      NEXT.yaw = y;
      NEXT.speed = Math.min(NEXT.speed, 0.8);
      return;
    }
    // (none: up to them, and wait)
    if (gap > Math.max(BY, o ? 0 : w.v * 0.7)) { NEXT.speed = Math.min(NEXT.speed, 0.7); return; }
    // (behind somebody you hold up: in line there till it's enough, not on into them)
    const line = !o || (held && w.kept! < WAITS.you);
    if (o) { this.heldUp(w); if (line) w.gave = 0; }
    // (no room right beside them: another way round, if there is one)
    if ((line ? w.kept! : w.gave!) > 0.5 && led.round(w, ox, oz, R)) { if (o) w.gave = 0; NEXT.speed = 0; return; }
    if (line || w.gave! < WAITS.them) NEXT.speed = 0;
  }
  /** How long somebody else has held them up by now, s: counted on from the last time, or from nothing once they've been clear of anybody a moment. */
  private heldUp(w: Walker): number {
    const since = this.time - (w.gaveAt ?? -99);
    w.gaveAt = this.time;
    return (w.gave = since > 1.2 ? 0 : (w.gave ?? 0) + since);
  }
  /** Is somebody in the middle of squeezing past you? (till they're clear of you, or you of them) */
  private slipping(w: Walker): boolean {
    if (w.slip === undefined) return false;
    const p = w.c.root.position, a = this.avoid;
    if (!w.floored || Math.abs(p.y - a.y) > 1.2 || Math.hypot(p.x - a.x, p.z - a.z) > this.radius(w) + 1.2 || this.time > w.slip.at + 9) { w.slip = undefined; w.kept = 0; return false; }
    return true;
  }
  /** and they've nudged you as long as they may: straight on past you now */
  private nudged(w: Walker): boolean { const s = w.slip; return s?.touch !== undefined && this.time > s.touch + s.nudge!; }
  /** when somebody last began to nudge you out of their way */
  private nudgeAt = -99;
  /**
   * Past you, once that's begun: on, to one side as far as there's floor for it, till they're by you; no more
   * stopping, nor back to waiting. True while they're at it (which way and how fast: `NEXT`).
   */
  private squeeze(w: Walker, led: Director, sx: number, sz: number): boolean {
    if (!this.slipping(w)) return false;
    const slip = w.slip!, p = w.c.root.position, a = this.avoid, dx = a.x - p.x, dz = a.z - p.z, d = Math.hypot(dx, dz), on = dx * sx + dz * sz, reach = this.radius(w) + 0.34, now = this.time;
    if (on < 0 && d > reach) { w.slip = undefined; w.kept = 0; return false; }
    if (d < reach && slip.touch === undefined) { slip.touch = now; slip.nudge = now - this.nudgeAt > AGAIN ? NUDGE : 0; this.nudgeAt = now; }
    NEXT.speed = Math.min(NEXT.speed, this.nudged(w) ? SQUEEZE * 2 : SQUEEZE);
    if (on < 0.1) {
      // (level with you: and where you're standing is where they were going)
      if (Math.hypot(a.x - w.way!.endX, a.z - w.way!.endZ) < reach) NEXT.there = true;
      return true;
    }
    if (slip.side === undefined) {
      // (which side: where there's more floor; as much on both, the one they're on)
      const [l, r] = [1, -1].map(s => { let m = 0; for (let e = 0.1; e < reach + 0.1; e += 0.08) if (led.room(w, a.x + sz * s * e, a.z - sx * s * e)) m = e; else if (m) break; return m; }) as [number, number];
      slip.side = Math.abs(l - r) < 0.12 ? (dx * sz - dz * sx > 0 ? -1 : 1) * Math.max(l, 0.25) : l > r ? l : -r;
    }
    NEXT.yaw = Math.atan2(dx + sz * slip.side + sx * 0.25, dz - sx * slip.side + sz * 0.25);
    return true;
  }
  /** is there anybody else (you count; `but` doesn't) where a body of radius `r` would be at (x, z)? */
  private taken(at: number, but: number, y: number, x: number, z: number, r: number): boolean {
    const b = this.about, me = this.people.length;
    for (let i = 0; i < b.n; i++) if (i !== at && i !== but && Math.hypot(b.x[i]! - x, b.z[i]! - z) < (r + b.r[i]!) * 0.95 && Math.abs((i < me ? this.people[i]!.c.root.position.y : this.avoid.y) - y) < 1.2) return true;
    return false;
  }

  /** Out of a wall, a parked car: a little at a time, towards the open. Were they in, or at, something solid? */
  private keepOut(w: Walker, led: Director, dt: number): boolean {
    const p = w.c.root.position, f = led.footing, R = 0.2, most = Math.max(1.8, w.v + 0.7) * dt;
    const g = f.gap(p.x, p.z);
    if (g < R) {
      const e = 0.3, dx = f.gap(p.x + e, p.z) - f.gap(p.x - e, p.z), dz = f.gap(p.x, p.z + e) - f.gap(p.x, p.z - e), l = Math.hypot(dx, dz);
      if (l > 1e-4) { const k = Math.min(most, R - g) / l; p.x += dx * k; p.z += dz * k; }
    }
    if (!led.cars.n) return g < R;
    const h = led.cars.gap(p.x, p.z, 0.5);
    if (h >= 0.22) return g < R;
    const e = 0.25, dx = led.cars.gap(p.x + e, p.z, 0.8) - led.cars.gap(p.x - e, p.z, 0.8), dz = led.cars.gap(p.x, p.z + e, 0.8) - led.cars.gap(p.x, p.z - e, 0.8), l = Math.hypot(dx, dz);
    if (l > 1e-4) { const k = Math.min(most, 0.22 - h) / l; p.x += dx * k; p.z += dz * k; }
    return g < R;
  }

  update(dt: number, camera: THREE.Camera): void {
    this.time += dt;
    this.frame++;
    const me = ME, to = TO, push = PUSH;
    const cam = camera.position, whole = dt;
    this.eye.copy(cam);
    camera.getWorldDirection(FWD);
    this.gather(whole);
    if (this.late.size) this.changeLate();
    this.prepare();
    this.easeRobes();
    let at = -1;
    for (const w of this.people) {
      at++;
      if (w.away) { w.c.resting = true; continue; }
      const p = w.c.root.position;
      // Far off, or behind you: they move on every second, third or fourth frame only, by all the time
      // gone by since (nobody can tell, and it's most of what a crowd costs).
      dt = whole;
      const calm = this.restful(w), every = calm ? this.beats(w, cam) : 1;
      w.owed = (w.owed ?? 0) + whole;
      if (every > 1 && (this.frame + at) % every !== 0 && w.owed < 0.25) { w.skipped = 1; continue; }
      w.skipped = 0;
      dt = w.took = w.owed;
      w.owed = 0;
      // (nobody sees them, nor could touch them: they go about, but aren't posed)
      w.c.resting = calm && !w.low && !w.c.inView && Math.hypot(p.x - this.avoid.x, p.z - this.avoid.z) > UNSEEN;
      me.set(p.x, p.z);
      // (motion matching has them only while something below hands them to it, frame by frame)
      if (!w.matchedNow) w.matching = false;
      w.matchedNow = false;
      w.balance = Math.max(0, w.balance - 0.12 * dt);
      w.bumped = Math.max(0, w.bumped - dt);
      // their punch's pose and foot placement come off before the animation moves on
      w.punch?.undo();
      w.layer?.undo();
      w.sip?.undo();
      w.manners?.undo();
      w.spring?.undo();
      w.ik?.undo();
      w.clamp?.undo();
      w.low?.sit.undo(); w.chair?.undo();
      // a dodge is of someone standing about: hit, alarmed or sent off mid-step, it's over
      if (w.guest) { if (w.mode === "stand" || w.mode === "walk") { this.guestStep(w, dt); continue; } this.claimed(w); }
      if (w.dodge && w.mode !== "stand") w.dodge = undefined;
      if (w.seat && w.mode !== "stand") w.seat = w.seatWay = undefined;
      w.c.indoors = !!w.floored;
      // standing on the ground under them (kerbs, the paving), not at one height throughout
      if (w.mode !== "physical" && this.ground && !w.seat && (!w.ghost || w.floored)) {
        // (in a building: up a step, never up onto a shelf they've brushed against; and not down to the street's level when it's let go behind them, to stand knee-deep in the floor when it's opened again. The floor's looked for a storey down: let go with them on the stairs, they've kept their height, and opened again they may have walked on off the flight, to be brought down to what's under them now)
        const inn = !!w.floored, g = this.ground(p.x, p.z, p.y + (inn ? 0.3 : 0.6), inn ? 4 : 1.5);
        if (g && (!inn || Math.abs(g.y - p.y) < 0.28 || (g.y < p.y && !this.director?.letGo(w)))) p.y += (g.y - p.y) * Math.min(1, dt * 12);
      }
      if (w.mode === "physical") {
        // the physics moves the body (see physicsStep); here the bones follow it
        const a = w.active!;
        a.spot(p);
        // (their robe falls with them: it stayed standing where they'd stood)
        w.c.elapse(dt);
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
        // sitting: down onto it, then they hold the seat's clip where they are, and up off it before they go
        const left = w.until - this.time;
        const way = w.seatWay;
        if (w.seatUp) {
          // (kept longer after all: back down, from wherever getting up had brought them)
          if (left > w.seatRise! + 1) {
            w.seatUp = false;
            if (way) { const c = Math.cos(way.face), sn = Math.sin(way.face), dx = (p.x - way.x) / w.c.scale, dz = (p.z - way.z) / w.c.scale; way.path = null; way.at = this.time; way.done = 0; way.off = [dx * c - dz * sn, dx * sn + dz * c, wrap(w.heading - way.face)]; }
          }
        }
        else if (w.seatOut && left < w.seatRise! && left > 0.4 && w.seatIn === undefined) {
          w.seatUp = true;
          w.c.play(w.seatOut, 0.3, w.persona.elder ? 0.78 : 1);
          if (way) { way.up = way.room ? this.seatPath(w, w.seatOut, true) : null; way.at = this.time; way.from = 0; }
        }
        else if (w.seatIn !== undefined) { if (this.time >= w.seatIn) { w.seatIn = undefined; w.c.play(w.seat, 0.45); } }
        else if (w.c.playing !== w.seat) w.c.play(w.seat, 0.7);
        if (way && (w.seatUp ? way.up : (way.path && w.seatIn !== undefined) || way.done < 1)) this.seatStep(w, way);
        w.v = 0;
        if (left < 0) this.wander(w);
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
          if (d < 1.5 && d > (w.stepping ? 0.05 : w.slack ?? 0.3)) {
            // (a pace or two off: walked; less, shuffled over, still facing as they are, the feet stepping after)
            if (d > 0.55) { const sp = Math.min(0.8, 0.3 + d); vx = dx / d * sp; vz = dz / d * sp; }
            else { const go = Math.min(d, 0.34 * dt); p.x += dx / d * go; p.z += dz / d * go; w.stepping = true; }
          } else w.stepping = false;
        }
        if (vx || vz) w.stepping = true;
        if ((w.fidgetUntil ?? 0) > this.time) {
          // in the middle of an idle break
        } else if (this.matchesIdle(w, cam)) {
          this.matchMove(w, vx, vz, face, dt);
          // now and then (loiterers often) a fidget, a stretch or a look round: the sample's idle breaks
          const often = w.fidget ?? w.persona.fidget;
          const brk = !w.watch && !w.stepping && !w.eyes && (w.stance?.stepping ?? -1) < 0 && Math.random() < dt * often ? this.idleBreak(w) : null;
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
        const led = this.led;
        if (led && w.mode === "walk" && w.way) { this.walkOn(w, led, at, dt, cam); w.c.update(dt); continue; }
        to.copy(w.target).sub(me);
        const dist = to.length();
        // (nervous people give you a wide berth)
        const berth = w.persona.kind === "nervous" ? 3.2 : 1.8;
        const arrive = w.mode === "lineup" ? 0.12 : 0.8;
        // going to where you're standing: they'd circle it for ever, never near enough; somewhere else
        if (w.mode === "walk" && !w.fleeing && dist >= arrive && Math.hypot(w.target.x - this.avoid.x, w.target.y - this.avoid.z) < berth) w.target = this.nextSpot(w);
        if (dist < arrive && w.fleeing) this.wander(w);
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
          const all = this.people, room = 0.6 + w.persona.space;
          for (let i = 0; i < all.length; i++) {
            const o = all[i]!;
            if (o === w || o.away) continue;
            // (most of a crowd's nowhere near)
            const q = o.c.root.position, dx = me.x - q.x, dz = me.y - q.z, d2 = dx * dx + dz * dz;
            if (d2 >= room * room) continue;
            const d = Math.sqrt(d2);
            if (d > 1e-3) { push.x += dx * (room - d) / d; push.y += dz * (room - d) / d; }
          }
          // step around the player, and keep to their own part of the plain
          const pd = Math.hypot(me.x - this.avoid.x, me.y - this.avoid.z);
          if (pd < berth && pd > 1e-3) { const k = (berth - pd) * 1.6 / pd; push.x += (me.x - this.avoid.x) * k; push.y += (me.y - this.avoid.z) * k; }
          if (w.mode !== "lineup") {
            const z = this.zone;
            if (me.x < z.x0 - 0.5) push.x += 1.5;
            if (me.x > z.x1 + 0.5) push.x -= 1.5;
            if (me.y < z.z0 - 0.5) push.y += 1.5;
            if (me.y > z.z1 + 0.5) push.y -= 1.5;
          }
          push.multiplyScalar(0.9);
          to.add(push);
          // slow down for the last steps to where they're going
          // (running away from a fight, they run)
          const clip = w.mode === "lineup" ? this.unreal("Walk_Loop") : w.fleeing ? this.unreal("Jog_Fwd_Loop") : w.walk;
          const full = w.c.speedOf(clip) * this.paceOf(w, clip) * (clip === UNREAL.Jog_Fwd_Loop ? STRIDE.run : STRIDE.walk * this.hasteOf(w));
          const want = w.fleeing ? full : Math.min(full, 0.3 + 1.2 * Math.max(0, dist - arrive));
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
    dt = whole;
    this.separate(dt);
    // (whatever moved them: not onto a road)
    this.cared.length = 0;
    if (this.led) for (const w of this.people) if (w.cared && !w.away) { const p = w.c.root.position; this.cared.push(p); if (this.led.footing.road(p.x, p.z)) { p.x = w.cared.x; p.z = w.cared.z; } else { w.cared.x = p.x; w.cared.z = p.z; } }
    for (const f of this.alsoCared) f(this.cared);
    // feet on the ground, held still while they're down (for those near enough to see)
    if (this.ground) {
      for (const w of this.people) {
        if (w.away || w.skipped) continue;
        if (w.active || w.mode === "physical") { w.ik?.release(); w.manners?.reset(); w.bearing?.reset(); this.phoneGone(w); w.face2?.rest(); continue; }
        dt = w.took ?? whole;
        // a blow still rocking them
        w.spring?.apply(dt);
        // something flying at them: look, and cover up
        if (this.threats.length || w.aware) {
          const a = (w.aware ??= new Awareness(w.c));
          a.see(w.mode === "getup" || w.mode === "held" ? [] : this.threats, this.gravity, dt);
          a.apply(dt);
        }
        // (unseen: only what they're in the middle of doing with somebody goes on)
        if (w.c.resting) { w.ik?.leave(dt); if (w.manners?.busy) w.manners.apply(dt, w.heading); continue; }
        const d2 = w.c.root.position.distanceToSquared(cam), seen = d2 < FACE_SEEN * FACE_SEEN;
        if (!seen) w.face2?.rest();
        // further off, only someone walking needs their feet placed (on level ground at their feet:
        // cheap), so the feet keep pace with the ground on the shorter stride; further still, nothing
        const far = d2 > 30 * 30;
        // (on a cushion on the ground, however far off: they'd hang in the air as high as a bench)
        // (on a chair or a sofa: a lap and knees, and nobody doubled over on the way down and up)
        if (w.seat === SEAT || w.chair) {
          if (d2 < 45 * 45 || w.low) (w.chair ??= new ChairSit(w.c, w.persona.is.seed)).apply(dt, !!w.seat, !!w.seat && !w.seatUp && !w.low, w.c.root.position.y, w.heading, !!w.low);
          if (!w.seat && w.chair?.over) w.chair = undefined;
        }
        if (w.low) { const l = w.low; l.sit.apply(dt, !!w.seat && !w.seatUp, l.seat, l.floor, w.heading); if (!w.seat && l.sit.weight <= 0) w.low = undefined; }
        if (far && (d2 > 90 * 90 || !w.matching || w.v < 0.2 || w.seat || w.mode === "getup")) { w.ik?.leave(dt); continue; }
        if (!far) {
          // looking at what interests them: a fight they're watching, or you passing close
          this.lookAround(w);
          // standing about: in their own way over the idle, whose stance is a runner's (not over anything they're doing with their whole body)
          const still = w.v < 0.3 && !w.seat && !w.fleeing && !w.dodge && (w.mode === "walk" || w.mode === "stand" || w.mode === "lineup") && STANDS.test(w.c.playing) ? 1 - THREE.MathUtils.clamp(w.v / 0.3, 0, 1) : 0;
          if (still || w.stance?.showing) {
            // (a foot that's down stays turned as it stood till it's lifted)
            DOWN[0] = !!w.ik?.standing(0); DOWN[1] = !!w.ik?.standing(1);
            this.stanceOf(w).apply(dt, still, w.aware?.covering || w.balance > 0.05 ? 0 : 1, w.heading, DOWN);
          }
          // a fight just over: the fists come down from the guard by degrees (they dropped in one frame)
          // (not while it's on: fightStep has moved the punch on and posed it this frame already, and done
          // again here every punch went at twice its speed and most were never checked for a hit)
          if (w.punch && w.punch.guard > 0 && w.mode !== "getup" && w.mode !== "fight") { w.punch.ready = false; w.punch.update(dt); w.punch.apply(w.c, null, w.v < 0.3 && !w.seat ? 1 - THREE.MathUtils.clamp(w.v / 0.3, 0, 1) : 0); }
        }
        if (w.mode !== "getup" && !w.seat) {
          // walking a little straighter than the sample's walk (as the player)
          const up = w.matching ? uprightFor(w.v, w.c.scale) : 0;
          w.upright = (w.upright ?? 0) + (up - (w.upright ?? 0)) * (1 - Math.exp(-dt / 0.25));
          tiltHips(w.c, -w.upright);
          const own = (w.own ??= new GaitLayer(w.c)), hands = w.fleeing || (!w.cup && !w.carry && !w.manners?.busy && !w.bearing?.doing);
          own.gait = this.gaitOf(w);
          // (their own way of carrying themselves isn't made out from further off: their pace and the length of their step is)
          GAIT_NOW.yaw = w.heading; GAIT_NOW.v = w.v; GAIT_NOW.on = w.matching && w.mode === "walk" && d2 < GAIT_SEEN * GAIT_SEEN ? 1 : 0; GAIT_NOW.arms = hands ? 1 : 0; GAIT_NOW.stride = w.strideK ?? 1; GAIT_NOW.stood = STOOD;
          own.pose(dt, GAIT_NOW);
          const st = (w.stride ??= { k: 1, shift: 0, dx: 0, dz: 1 });
          // (standing, the feet are where they're put: no stride to shorten)
          st.k = w.matching ? 1 + ((w.strideK ?? 1) - 1) * (1 - (w.stance?.rooted ?? 0)) : 1;
          st.shift = st.k < 0.999 ? Math.min(STRIDE.shift * w.v, STRIDE.maxShift * w.c.scale) : 0;
          // (and the knees no more bent for the shorter step; nor standing about, where the sample's idle has them ready to spring)
          st.rise = !w.stance?.rooted && (w.v > 0.25 ? st.k < 0.999 && w.v < 2.2 * w.c.scale : !far && (w.mode === "stand" || w.mode === "walk")) ? 0.15 * w.c.scale : 0;
          st.dx = Math.sin(w.heading);
          st.dz = Math.cos(w.heading);
          const at = w.c.root.position;
          const ground = far || w.ghost ? (w.flat ??= () => ({ y: at.y, normal: UP })) : this.ground;
          const contact = w.c.footContact(w.contact ??= [null, null]), step = w.stance?.stepping ?? -1;
          if (step >= 0) contact[step as 0 | 1] = false;
          (w.ik ??= new FootIK(w.c)).apply(ground, 1, dt, FOOT_IK, { contact, stride: st, carry: own });
        } else w.ik?.leave(dt);
        if (!far) this.carry(w, dt, d2);
        if (seen) this.faceOf(w, dt);
        // and nothing through the floor
        if (!far && !w.ghost) (w.clamp ??= new GroundClamp(w.c)).apply(this.ground, dt);
        // a cup in hand: held, and sipped now and then (standing about or sitting; not walking)
        // (how they greet and talk; what they carry)
        const calm = !far && w.mode !== "getup" && w.mode !== "hit" && w.mode !== "fight";
        if (calm) this.phoning(w, dt);
        // (somebody with their hands full has them full from when they come near, whether or not they've ever greeted anybody)
        // (a phone's held by their bearing, above: only a bag hangs from this hand)
        const m = calm && w.carry === "bag" ? this.mannersOf(w) : w.manners;
        if (m && calm) {
          m.load = ((w.bagHue ?? 0.3) * 31) % 1;
          m.holds = w.fleeing || w.watch || w.carry !== "bag" ? null : "bag";
          m.leftFree = !w.carry && !w.cup && !w.phone && !w.bearing?.doing;
          m.apply(dt, w.heading);
        } else m?.reset();
        const holding = !far && !!w.cup && (w.mode === "stand" || w.mode === "walk") && !w.watch && !w.fleeing && !m?.busy;
        if (w.sip) { w.sip.offer = !!w.offers; if (w.cup) w.sip.small = w.cup === "gahwa" || w.cup === "chai"; }
        if (!far) w.layer?.before?.(dt, w.heading);
        if (holding || w.sip?.weight) (w.sip ??= new Sip(w.c)).apply(dt, holding, !!w.seat, w.heading);
        if (!far) w.layer?.apply(dt, w.heading);
      }
    }
    // (the shade under everybody's feet)
    contactShade(this.scene).update(this.people, cam);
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
    // (squared up: the fists stay up between punches, as long as the fight's on)
    punch.ready = true;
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
   * apart, each by their share (someone held still doesn't move, nor one in a row at prayer, shoulder to shoulder; you don't either). Small and gradual,
   * so it reads as a sidestep, and the feet step to follow.
   */
  private separate(dt: number): void {
    const people = this.people, most = 1.2 * dt, a0 = this.avoid;
    for (let i = 0; i < people.length; i++) {
      const a = people[i]!;
      if (a.away || a.active || a.mode === "physical" || a.ghost) continue;
      const pa = a.c.root.position, ra = this.radius(a) + 0.05, ma = a.mode === "held" || a.seat || a.quiet === "prayer" ? 0 : 1, mine = a.cared ? 0 : ma;
      for (let j = i + 1; j < people.length; j++) {
        const b = people[j]!;
        if (b.away || b.active || b.mode === "physical" || b.ghost) continue;
        const pb = b.c.root.position, dx = pb.x - pa.x, dz = pb.z - pa.z, d2 = dx * dx + dz * dz;
        if (d2 > 9) continue;
        // (greeting: as near as that takes)
        let want = ra + this.radius(b) + 0.05;
        if (a.near2 === b || b.near2 === a) want *= 0.8;
        // (nor for somebody on the floor above)
        if (d2 >= want * want || Math.abs(pa.y - pb.y) > 1.2) continue;
        const d = Math.sqrt(d2) || 1e-3;
        const nx = d2 > 1e-8 ? dx / d : Math.cos(i * 2.4), nz = d2 > 1e-8 ? dz / d : Math.sin(i * 2.4);
        // (children, and whoever's with them, are nobody's to push but one another's)
        const mb = b.cared && !a.cared ? 0 : b.mode === "held" || b.seat || b.quiet === "prayer" ? 0 : 1;
        const m = a.cared && !b.cared ? 0 : ma;
        if (m + mb === 0) continue;
        const shove = Math.min(want - d, most), sa = (shove * m) / (m + mb), sb = (shove * mb) / (m + mb);
        // (not into a wall, or a parked car)
        this.ease(a, -nx * sa, -nz * sa, dt);
        this.ease(b, nx * sb, nz * sb, dt);
      }
      // and out of your way
      const dx = pa.x - a0.x, dz = pa.z - a0.z, want = ra + 0.3, d2 = dx * dx + dz * dz;
      if (mine && d2 < want * want && d2 > 1e-8 && Math.abs(pa.y - a0.y) < 1.5) {
        const d = Math.sqrt(d2), sh = Math.min(want - d, most);
        this.ease(a, (dx / d) * sh, (dz / d) * sh, dt);
      }
      if (mine && a.aside) { if (a.aside.until > this.time) this.ease(a, a.aside.x * 1.4 * dt, a.aside.z * 1.4 * dt, dt); else a.aside = undefined; }
    }
  }
  /** Your car's creeping up to them: they step out of its way, (x, z) being which (a unit); told again while they're in it. */
  stepAside(w: Walker, x: number, z: number): void {
    (w.aside ??= { x, z, until: 0 }).until = this.time + 0.25;
    w.aside.x = x; w.aside.z = z;
  }

  /** A little to one side; in a building only onto clear floor. */
  private ease(w: Walker, dx: number, dz: number, dt: number): void {
    const p = w.c.root.position, led = this.led;
    if (!dx && !dz) return;
    const ok = w.floored ? led?.indoors(w, p.x, p.z, p.x + dx, p.z + dz) ?? null : null;
    if (ok === false) return;
    p.x += dx; p.z += dz;
    if (led && ok === null) this.keepOut(w, led, dt);
  }

  /**
   * Turn the head (and a little of the neck) towards what interests them: a fight they're watching,
   * or you, passing within a few metres in front of them, as much as their persona looks at people.
   */
  private lookAround(w: Walker): void {
    const p = w.c.root.position;
    let at: THREE.Vector3 | null = null, want = 0;
    if (w.quiet && w.mode === "stand") { this.bearingOf(w).turnTo(0, w.quiet === "prayer" ? -0.36 : -0.55, 1); return; }
    if (w.alert && this.time < (w.alertTill ?? 0)) { at = w.alert; want = 1; }
    else if (w.watch && w.mode === "stand") { at = w.watch; want = 1; }
    else if (w.mode === "walk" || w.mode === "stand" || w.mode === "lineup") {
      const dx = this.avoid.x - p.x, dz = this.avoid.z - p.z, d = Math.hypot(dx, dz);
      const ahead = (dx * Math.sin(w.heading) + dz * Math.cos(w.heading)) / Math.max(d, 1e-3);
      if (d < 5 && ahead > -0.2) { at = LOOK.set(this.avoid.x, this.avoid.y + 1.55, this.avoid.z); want = w.persona.look * (1 - d / 5) * 1.6; }
      // whoever they're talking to, or whatever they're looking out for (unless you've caught their eye)
      if (w.eyes && !w.eyes.away && want < 0.5) { const q = w.eyes.c.root.position; at = LOOK.set(q.x, q.y + 1.52 * w.eyes.c.scale, q.z); want = 0.9; }
      else if (w.gaze && want < 0.5) { at = w.gaze; want = 0.85; }
      // or a glance at somebody going by
      else if (want < 0.3) {
        const o = this.passing(w);
        if (o) { const q = o.c.root.position; at = LOOK.set(q.x, q.y + 1.52 * o.c.scale, q.z); want = 0.7; }
      }
      // nothing and nobody: they look about them, as much as they're given to (a shop front, the other side of the street, the sky)
      if (want < 0.3 && !w.phone && !(w.seat && (w.seatIn !== undefined || w.seatUp))) {
        const now = this.time, gap = 60 / w.persona.glances;
        if (w.roveNext === undefined) w.roveNext = now + gap * Math.random();
        else if (now > w.roveNext) {
          w.roveNext = now + gap * (0.45 + 1.1 * Math.random());
          w.roveTill = now + 0.8 + 1.7 * Math.random();
          w.roveYaw = (Math.random() < 0.5 ? -1 : 1) * (0.4 + 0.7 * Math.random());
          w.rovePitch = Math.random() < 0.18 ? 0.12 + 0.2 * Math.random() : -0.16 * Math.random();
        }
        if (now < (w.roveTill ?? 0)) { this.bearingOf(w).turnTo(w.roveYaw!, w.rovePitch!, 0.85); return; }
      }
    }
    this.bearingOf(w).look(at, Math.min(1, want), w.heading);
  }

  /** How they stand about, and how their hands hang. */
  private stanceOf(w: Walker): StanceLayer {
    if (w.stance) return w.stance;
    const q = w.c.params as BodyParams & { belly?: number }, f = q.look?.wear?.figure as { parts: readonly string[]; belly?: number } | undefined;
    const s = stanceFor(w.persona.is, { weight: q.weight, muscle: q.muscle, woman: q.sex === "female" && !isChild(q), belly: q.belly ?? f?.belly, robe: !!f?.parts.some(n => HUNG.has(n)) });
    handsOf(w.c).belongTo(s.curl, w.seed);
    return (w.stance = new StanceLayer(w.c, s, w.seed));
  }

  /** Their face, near enough to be seen: blinking, the eyes going to a thing before the head does, talking. */
  private faceOf(w: Walker, dt: number): void {
    const b = w.bearing, m = w.manners;
    if (!b) return;
    const now = FACE_NOW;
    now.lookYaw = b.wantYaw; now.lookPitch = b.wantPitch; now.headYaw = b.lookYaw; now.headPitch = b.lookPitch; now.talking = m?.doing === "talk"; now.laugh = m?.laughs ?? 0; now.yawn = b.yawning;
    (w.face2 ??= new FaceLife(faceHabitOf(w.persona.is), w.seed, w.c.face)).update(dt, now);
  }

  /**
   * Their own way of going: the one record made of who they are in the body they have (manner.ts), that their pace,
   * their bearing and their walk are all read from. Running for it (from a fight, for a bus), the same person in a hurry.
   */
  private gaitOf(w: Walker): Gait {
    if (!w.fleeing && this.time >= (w.late ?? 0)) return w.persona.gait;
    return (w.gaitLate ??= gaitOf(w.persona.is, { ...bodyOf(w.c.params), doing: "late" }));
  }

  /** How they carry themselves: made up from their seed when they're first seen near. */
  private bearingOf(w: Walker): Bearing {
    if (w.bearing) return w.bearing;
    const r = rng(w.seed ^ 0x5bd1);
    return (w.bearing = new Bearing(w.c, this.habitOf(w, r), r()));
  }
  private habitOf(w: Walker, r: () => number): Habit {
    const who = w.persona;
    return habitFor(who.gait, r, { kind: who.is.kind, elder: who.elder, woman: w.c.params.sex === "female" && !isChild(w.c.params), covered: covered(w.c), walk: who.walks });
  }

  /** Their bearing over the clip, near enough to see; standing about, now and then something for the hands to do. */
  private carry(w: Walker, dt: number, d2: number): void {
    const bear = this.bearingOf(w), m = w.manners, turn = w.faced === undefined || dt <= 0 ? 0 : Math.atan2(Math.sin(w.heading - w.faced), Math.cos(w.heading - w.faced)) / dt;
    w.faced = w.heading;
    const seated = !!w.seat && w.mode === "stand" && w.seatIn === undefined && !w.seatUp, upright = !w.seat && (w.mode === "walk" || w.mode === "stand" || w.mode === "lineup"), who = w.persona;
    // (a phone: their own, out just now; or one they've been given to wait with, standing or sat)
    if (w.mode === "hit" || w.mode === "getup" || w.mode === "fight") this.phoneGone(w);
    const phone = w.phone ?? (w.carry === "phone" && w.mode === "stand" && !w.gaze ? "read" : null);
    const held: Rest | null = phone && (upright || seated) && !w.fleeing && !w.dodge && !w.watch ? (phone === "call" ? "call" : "phone") : null;
    const free = upright && !held && !w.fleeing && !w.dodge && !w.cup && !w.carry && !w.watch && !m?.busy && (w.fidgetUntil ?? 0) <= this.time;
    if (w.quiet === "prayer" && upright && w.v < 0.15) { if (!bear.doing || bear.doing === "clasp") bear.hands("clasp", 1.2); else bear.drop(); }
    else if (seated && w.table !== undefined && !held) { bear.top = w.table.top; bear.edge = w.table.edge; bear.lone = !!w.cup || !!m?.busy; if (!bear.doing || bear.doing === "table") bear.hands("table", 1.2); else bear.drop(); }
    else if (held) { if (!bear.doing || bear.doing === held) bear.hands(held, 1.2); else bear.drop(); }
    else if (bear.doing && !free) bear.drop();
    else if (free && !w.floored && this.dust > 0.5 && who.is.bold < 0.72) {
      // (a dust storm: a hand over the nose and mouth, all but the hardiest)
      if (!bear.doing || bear.doing === "mouth") bear.hands("mouth", 1.2); else bear.drop();
    } else if (free && !w.floored && this.rain > 0.35 && w.v > 0.4 && (who.is.careful > 0.55 || who.is.bold < 0.4)) {
      // (rain: a hand up over the head, those who mind getting wet)
      if (!bear.doing || bear.doing === "shield") bear.hands("shield", 1.2); else bear.drop();
    } else if (free && w.v > 0.4) {
      // walking: their beads through their fingers, or their hands as they like them (not at a brisk pace)
      const what = who.own === "beads" ? "beads" : w.v < 1.5 * w.c.scale ? bear.habit.walk : null;
      if (what && (!bear.doing || bear.doing === what)) bear.hands(what, 1.2);
      else bear.drop();
    } else if (free && !bear.doing && w.mode === "stand" && w.v < 0.15 && Math.random() < dt * who.busy) this.fiddle(w, bear);
    // (sat down: the back as they sit, at their ease or on the edge of the seat; the head still looks about)
    bear.apply(dt, { yaw: w.heading, v: w.v, turn, on: upright || seated ? 1 : 0, arms: !free && !bear.doing, far: d2 > 13 * 13, sit: seated ? (w.table ? 0 : who.sits) : undefined, up: seated && w.table ? AT_TABLE + 0.4 * who.sits : undefined, stood: w.stance?.weight ?? 0 });
  }

  /**
   * Something for the hands of somebody standing about: one of the poses they stand in, one of the things they're
   * given to doing for a moment, their beads if they've any, a look at the time if they're kept waiting, the brow
   * wiped if it's hot; never what they did last, and never what somebody near them is doing just now.
   */
  private fiddle(w: Walker, bear: Bearing): void {
    const who = w.persona, h = bear.habit, p = w.c.root.position;
    let n = 0;
    const add = (what: Rest, k: number) => { if (what !== w.did && k > 0) { ACTS[n] = what; ODDS[n++] = k; } };
    for (const what of h.stand) add(what, 1);
    if (h.acts) for (const what of h.acts) add(what, 0.8);
    if (who.own === "beads") add("beads", 3);
    if (w.waiting && who.waits === "clock") add("watch", 3);
    if (this.heat > 0.3 && !w.floored) add("brow", 2.4 * this.heat);
    for (const o of this.people) {
      const what = o.bearing?.doing;
      if (!what || o === w || o.away) continue;
      const q = o.c.root.position;
      if (Math.abs(q.x - p.x) < 9 && Math.abs(q.z - p.z) < 9) for (let i = 0; i < n; i++) if (ACTS[i] === what) ODDS[i] = 0;
    }
    let all = 0;
    for (let i = 0; i < n; i++) all += ODDS[i]!;
    if (all <= 0) return;
    let x = Math.random() * all, i = 0;
    while (i < n - 1 && x > ODDS[i]!) { x -= ODDS[i]!; i++; }
    const what = (w.did = ACTS[i]!);
    bear.hands(what, BRIEF[what] ?? 5 + Math.random() * 12);
  }

  /**
   * Somebody with a phone of their own has it out now and then: read as they stand (and as they walk, some of
   * them, slower for it), or at the ear, a hand talking with them; not while they've company, a cup or a bag in that hand.
   */
  private phoning(w: Walker, dt: number): void {
    const who = w.persona;
    if (who.own !== "phone") return;
    const now = this.time, can = !w.quiet && w.table === undefined && (w.mode === "walk" || w.mode === "stand") && !w.fleeing && now >= (w.late ?? 0) && !w.watch && !w.eyes && !w.near2 && !(w.seat && (w.seatIn !== undefined || w.seatUp)) && !w.carry && !w.cup;
    if (w.phone) {
      // (put away to cross a road, if it's being read; and when somebody they know turns up)
      if (!can || now > (w.phoneTill ?? 0) || (w.phone === "read" && (w.onRoad || (w.mode === "walk" && !who.reads)))) { w.phone = null; w.phoneNext = now + 15 + 70 * Math.random(); }
      else if (w.phone === "call" && !w.manners?.busy && Math.random() < dt * 0.12) this.mannersOf(w).start("talk", 1.5 + 2.5 * Math.random());
      return;
    }
    if (w.phoneNext === undefined) w.phoneNext = now + 60 * Math.random();
    if (!can || w.hold || w.onRoad || w.manners?.busy || now < w.phoneNext || Math.random() > dt * 2) return;
    let call = who.calls && Math.random() < 0.6;
    // (not as whoever's by them has theirs: one reading, another on a call; a third waits)
    if (this.phoneBy(w, call ? "call" : "read")) { call = !call; if ((call && !who.calls) || this.phoneBy(w, call ? "call" : "read")) { w.phoneNext = now + 4 + 6 * Math.random(); return; } }
    if (!call && w.mode === "walk" && !who.reads) { w.phoneNext = now + 5; return; }
    w.phone = call ? "call" : "read";
    w.phoneTill = now + (call ? 12 + 30 * Math.random() : 6 + 16 * Math.random());
  }

  /** Knocked about: their phone's gone, and not back in their hand the moment they're up. */
  private phoneGone(w: Walker): void {
    if (w.carry === "phone") w.carry = null;
    if (!w.phone) return;
    w.phone = null;
    w.phoneNext = this.time + 15 + 70 * Math.random();
  }

  /** Has anybody within nine metres of `w` a phone out that way (theirs, or one they wait with)? */
  phoneBy(w: Walker, how: "read" | "call"): boolean {
    const p = w.c.root.position;
    for (const o of this.people) {
      // (or is only now putting it away)
      if (o === w || o.away || ((o.phone ?? (o.carry === "phone" ? "read" : null)) !== how && o.bearing?.doing !== (how === "call" ? "call" : "phone"))) continue;
      const q = o.c.root.position;
      if (Math.abs(q.x - p.x) < 9 && Math.abs(q.z - p.z) < 9) return true;
    }
    return false;
  }

  /**
   * A car's horn at (x, z), facing `yaw`: whoever's near looks round at it, those close to jump, the
   * nervous from further off; whoever's in the road before it gets a move on, a hand up to the driver.
   */
  horn(x: number, z: number, yaw: number): void {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (const w of this.people) {
      if (w.away || w.fleeing || this.busy(w)) continue;
      const p = w.c.root.position, dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz), on = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
      if (d > 26 || Math.random() > 1.25 - d / 30) continue;
      this.alertTo(w, x, z, 0.9 + Math.random() * 1.4, d < 9 ? 0.75 : w.persona.kind === "nervous" && d < 16 ? 0.7 : 0.25);
      if (w.onRoad && on > 0 && on < 18 && side < 2.6) {
        w.hurry = this.time + 3.5;
        w.think = 0;
        if (!w.carry && Math.random() < 0.6) this.mannersOf(w).start("wave", 1.1);
      }
    }
  }

  /**
   * Whose face you'd glance at, going by or standing near at `at`, facing `yaw`: somebody a few steps off in
   * front of you, for a second or two, and then not again for a while (they'd wonder what you want). The
   * place is this crowd's own: read it, don't keep it.
   */
  met(at: THREE.Vector3, yaw: number): THREE.Vector3 | null {
    const m = this.meeting, fx = Math.sin(yaw), fz = Math.cos(yaw), ahead = (w: Walker, far: number) => { const p = w.c.root.position, dx = p.x - at.x, dz = p.z - at.z, d = Math.hypot(dx, dz); return !w.away && w.mode !== "physical" && d < far && dx * fx + dz * fz > d * 0.45 && Math.abs(p.y - at.y) < 1.2 ? d : Infinity; };
    if (m.who && (this.time > m.till || ahead(m.who, 5) === Infinity)) { m.last = m.who; m.who = null; m.next = this.time + 2 + Math.random() * 4; }
    if (!m.who && this.time > m.next) {
      m.next = this.time + 0.3;
      let best = 3.8;
      for (const w of this.people) { const d = ahead(w, best); if (d < best && (w !== m.last || this.time > m.till + 15)) { best = d; m.who = w; } }
      if (m.who) m.till = this.time + 1.2 + Math.random() * 1.6;
    }
    if (!m.who) return null;
    const p = m.who.c.root.position;
    return m.at.set(p.x, p.y + 1.55 * m.who.c.scale, p.z);
  }
  private readonly meeting = { who: null as Walker | null, last: null as Walker | null, till: 0, next: 0, at: new THREE.Vector3() };

  /**
   * A crash at (x, z), a knock of `dv` m/s: everybody near starts and looks round at it; of those on the
   * pavement with nowhere they must be, some stop and stand looking a while, the longer the worse it was; the
   * nervous close by get away from it. (A touch is nothing to look at.)
   */
  crash(x: number, z: number, dv: number): void {
    if (dv < 1.5) return;
    const k = THREE.MathUtils.clamp((dv - 1.5) / 7, 0, 1), reach = 16 + 22 * k;
    for (const w of this.people) {
      if (w.away || w.cared || w.fleeing || w.floored || (w.mode !== "walk" && w.mode !== "stand")) continue;
      const p = w.c.root.position, d = Math.hypot(p.x - x, p.z - z), who = w.persona;
      if (d > reach) continue;
      this.alertTo(w, x, z, 1.6 + 3 * k + 2.5 * Math.random(), d < 10 ? 0.55 + 0.45 * k : 0.3);
      if (w.seat || w.party || w.onRoad || this.busy(w) || this.time < (w.late ?? 0) || this.time < (w.keen ?? 0) || d > 6 + 12 * k) continue;
      if (who.kind === "nervous" && d < 6) { w.from.set(x, p.y, z); this.flee(w); continue; }
      // (the hurried look and go on; the rest as they're made: one in two or so stops)
      if (who.onFight !== "watch" || Math.random() > 0.35 + 0.4 * k) continue;
      w.mode = "stand";
      w.watch = (w.watch ?? new THREE.Vector3()).set(x, p.y, z);
      w.until = this.time + 2.5 + (3 + 5 * k) * Math.random();
      w.v = 0;
      w.hold = w.ghost = false;
      w.c.play(this.idleBreak(w) ?? this.unreal("Idle_Loop"), 0.4);
    }
  }

  /** Something at (x, z) they can't help looking at for `secs`; `k`, how much it makes them jump. */
  alertTo(w: Walker, x: number, z: number, secs: number, k: number): void {
    if (w.cared || this.time < (w.calmAt ?? 0)) return;
    w.calmAt = this.time + 2.5;
    const p = w.c.root.position;
    (w.alert ??= new THREE.Vector3()).set(x, p.y + 1.1, z);
    w.alertTill = this.time + secs;
    if (k > 0.05) w.bearing?.startle(x - p.x, z - p.z, k);
  }

  /** Who they're glancing at as they pass: now and then somebody coming the other way, or standing by, for a second or so. */
  private passing(w: Walker): Walker | null {
    if (w.glance) {
      if (this.time < (w.glanceTill ?? 0) && !w.glance.away) {
        const q = w.glance.c.root.position, p = w.c.root.position, dx = q.x - p.x, dz = q.z - p.z;
        if (dx * Math.sin(w.heading) + dz * Math.cos(w.heading) > -0.3) return w.glance;
      }
      w.glance = undefined;
      w.glanceTill = this.time + 1 + 4 * (1 - w.persona.look);
      return null;
    }
    if (this.time < (w.glanceTill ?? 0) || (w.mode !== "walk" && w.mode !== "stand")) return null;
    // (looked for a few times a second)
    w.glanceTill = this.time + 0.25;
    const p = w.c.root.position, fx = Math.sin(w.heading), fz = Math.cos(w.heading);
    let best: Walker | null = null, bd = 4.2;
    for (const o of this.people) {
      if (o === w || o.away || (w.party && o.party === w.party)) continue;
      const q = o.c.root.position, dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
      if (d < bd && dx * fx + dz * fz > d * 0.35) { bd = d; best = o; }
    }
    if (!best || Math.random() > w.persona.look) { if (best) w.glanceTill = this.time + 1.5; return null; }
    w.glance = best;
    w.glanceTill = this.time + 0.6 + Math.random() * 0.9;
    return best;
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
    for (const w of this.people) {
      if (!w.body) continue;
      const p = w.c.root.position;
      // (squeezing past you: solid for the first moment they touch you, a nudge, and not again till they're clear of you)
      const by = this.slipping(w) && this.nudged(w), thin = by || (w.thin === w.body && Math.hypot(p.x - this.avoid.x, p.z - this.avoid.z) < this.radius(w) + 0.32);
      if (thin !== (w.thin === w.body)) { this.world.setLayer(w.body, thin ? LAYER_GHOST : LAYER_PEOPLE); w.thin = thin ? w.body : undefined; }
      this.world.moveKinematic(w.body, p, q, dt);
    }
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
      if (w.away || w.cared || w.mode === "getup" || w.mode === "held") continue;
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
      if (w.away || w.cared || w.mode === "held" || (w.active && w.active.state !== "balance")) continue;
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
      if (w.away || w.cared || w.bumped > 0 || w.mode === "getup" || w.mode === "held" || (w.active && w.active.state !== "balance")) continue;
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
  /** Pushed away from `from`, both hands on the chest, with `n` N·s: back a step or two, seldom down. */
  shove(w: Walker, from: THREE.Vector3, n: number): void {
    if (w.away || w.cared || w.mode === "getup" || w.mode === "held" || (w.active && w.active.state !== "balance")) return;
    const p = w.c.root.position, d = Math.hypot(p.x - from.x, p.z - from.z) || 1;
    w.bumped = 1.2;
    w.from.copy(from);
    w.balance += 0.2;
    const chest = w.c.bone("spine_03")?.getWorldPosition(new THREE.Vector3()) ?? p.clone().setY(p.y + 1.3);
    this.blow(w, new THREE.Vector3((p.x - from.x) / d, 0.06, (p.z - from.z) / d).multiplyScalar(n), chest, w.balance >= 1 ? 1 : 0.45);
    if (w.balance >= 1) w.balance = 0;
  }

  /** Done for: driven back the way of `dir` at `v` m/s into what's behind them, and down it they go. */
  finish(w: Walker, dir: THREE.Vector3, v: number): void {
    if (w.away || w.cared || w.mode === "held") return;
    const chest = w.c.bone("spine_03")?.getWorldPosition(new THREE.Vector3()) ?? w.c.root.position.clone().setY(w.c.root.position.y + 1.3);
    w.balance = 0;
    this.blow(w, new THREE.Vector3(dir.x, 0, dir.z).normalize().multiplyScalar(w.c.mass * v), chest, 1);
  }

  private blow(w: Walker, j: THREE.Vector3, at: THREE.Vector3, stun: number): void {
    if (w.cared) return;
    this.alarm(w.c.root.position, w);
    w.punch?.cancel();
    w.punch?.undo();
    if (!w.active) this.goPhysical(w);
    w.active?.hit(j, at, stun);
  }

  /** From animation to physics: an active ragdoll in the pose they're in, moving as they were. */
  private goPhysical(w: Walker): void {
    if (!this.world || w.cared) return;
    const c = w.c;
    c.wake();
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

  /** Out of the way of something coming: a quick few steps to (x, z), away from (fromX, fromZ). */
  scare(w: Walker, x: number, z: number, fromX: number, fromZ: number): void {
    const led = this.led, p = w.c.root.position;
    if (!led || w.cared || w.fleeing || !this.restful(w)) return;
    w.from.set(fromX, p.y, fromZ);
    const to = led.fleeTo(w, x - p.x, z - p.z);
    if (!to) return;
    w.mode = "walk";
    w.fleeing = true;
    w.hold = w.ghost = false;
    w.match = undefined;
    w.seat = w.seatWay = undefined;
    w.target.copy(to);
    (w.way ??= new Way()).clear(p.x, p.z).add(to.x, to.y);
    w.think = 0;
    w.near = 0.5;
  }

  /**
   * Someone's been hit at `at`: people about, depending on who they are, run off, stop to watch, or
   * carry on (a glance as they pass, from `lookAround`).
   */
  private alarm(at: THREE.Vector3, hurt: Walker): void {
    for (const o of this.people) {
      if (o === hurt || o.away || o.cared || (o.mode !== "walk" && o.mode !== "stand") || o.fleeing) continue;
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
        o.hold = o.ghost = false;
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
    if (w.cared) return;
    const p = w.c.root.position;
    const away = new THREE.Vector2(p.x - w.from.x, p.z - w.from.z);
    if (away.lengthSq() < 1e-4) away.set(Math.random() - 0.5, Math.random() - 0.5);
    away.normalize().multiplyScalar(9 + Math.random() * 5);
    w.mode = "walk";
    w.fleeing = true;
    w.hold = w.ghost = false;
    w.match = undefined;
    // (in the city: wherever there's a clear run, as near that way as there is one)
    const led = this.led, to = led?.fleeTo(w, away.x, away.y);
    if (to) w.target.copy(to);
    else if (led) w.target.set(p.x + away.x, p.z + away.y);
    else w.target.set(
      // (a little way out of their square is fine: at its edge, running away isn't running nowhere)
      THREE.MathUtils.clamp(p.x + away.x, this.zone.x0 - 8, this.zone.x1 + 8),
      THREE.MathUtils.clamp(p.z + away.y, this.zone.z0 - 8, this.zone.z1 + 8),
    );
    if (led) { const q = w.c.root.position; (w.way ??= new Way()).clear(q.x, q.z).add(w.target.x, w.target.y); w.think = 0; w.near = 0.8; }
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
    if (!w.active) this.remade(w, () => {});
    w.rad = undefined;
    if (!this.world || !w.body || w.active) return;
    this.world.remove(w.body);
    const c = w.c, cap = capsuleFor(c.params.height / 100, c.params.weight, c.params.muscle, c.mass);
    w.body = this.world.addStandingCapsule(cap.radius * 0.9, cap.height, c.root.position, { motion: "kinematic", layer: LAYER_PEOPLE });
  }

  private turnTo(w: Walker, want: number, dt: number, rate: number): void {
    let d = want - w.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    // (kept within one turn: added up over a long walk, whoever steers by it takes every way for a sharp turn, circles, and stops for good)
    w.heading = wrap(w.heading + Math.sign(d) * Math.min(Math.abs(d), rate * dt));
    w.c.root.rotation.set(0, w.heading, 0);
  }

  /** who owns this mesh (for picking with the mouse) */
  owner(obj: THREE.Object3D): Walker | undefined {
    return this.people.find(w => w.c.pickables.includes(obj));
  }
}

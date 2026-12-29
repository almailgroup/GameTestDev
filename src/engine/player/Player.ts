import * as THREE from "three";
import { SEAT, SeatMove, type SeatAt } from "../character/seat";
import { faceOn, type FaceLife, type FaceNow } from "../character/faceLife";
import { gaitOf, PLAYER_GAIT } from "../character/gait";
import { GaitLayer, type GaitNow } from "../motion/GaitLayer";
import { Against } from "../motion/Against";
import { HeadRoom } from "../motion/HeadRoom";
import { WallAhead, type Face } from "../motion/WallAhead";
import { hitClip } from "../animation/hitClips";
import { PUNCH, Punch, type PunchSettings } from "../combat/Punch";
import { ClipLayer, ClipPose } from "../animation/ClipLayer";
import { Bearing, covered } from "../animation/Bearing";
import { handsOf } from "../animation/Hands";
import { Manners } from "../animation/Manners";
import { Sip } from "../../world/life/Sip";
import { IN_HAND, phoneIn, phoneShape, phoneStuff } from "../animation/phone";
import { tiltHips, uprightFor } from "../animation/Posture";
import { ChairSit } from "../animation/ChairSit";
import { FloorSit } from "../animation/FloorSit";
import { LapHands } from "../animation/LapHands";
import { FOOT_IK, FootIK, type FootIKSettings, type GroundProbe, type StrideWarp } from "../animation/FootIK";
import { forPlayer, type CharacterAssets } from "../character/assets";
import { Character } from "../character/Character";
import type { BodyParams } from "../character/params";
import { personaOf, type Persona } from "../character/persona";
import { CharacterBody, capsuleFor } from "../physics/CharacterBody";
import type { PhysicsWorld } from "../physics/PhysicsWorld";
import { StandPose } from "../animation/StandPose";
import { PLAYER_STANCE, STANDS, StanceLayer } from "../animation/Stance";
import { HitSpring } from "../animation/HitSpring";
import { Awareness, type Threat } from "../animation/Awareness";
import { PoseBlender } from "../animation/PoseBlender";
import { PART_SHAPES } from "../ragdoll/Ragdoll";
import { GroundClamp } from "../animation/GroundClamp";
import { CrouchPose } from "../animation/CrouchPose";
import { Idles } from "./idles";
import { findLedge, MANTLE, type Ledge, type MantleSettings, type RayProbe } from "./Mantle";
import { Hang, hangClip, type Drop } from "./Hang";
import { pickTraversal, traversalClips, TraversalMove, type TraversalClip } from "./Traversal";
import { Swimming, type Sea } from "./Swim";
import { ActiveRagdoll, REFLEXES, type Reflex, type ReflexSettings } from "../ragdoll/ActiveRagdoll";
import { AimOffset } from "../animation/AimOffset";
import { PoseLayer } from "../animation/PoseLayer";
import { clipRoot } from "../motion/clipRoot";
import { GET_UPS, getUpClip, getUpFrom, getUpTime, standFrom } from "../ragdoll/handBack";
import { MATCH, crouchDatabase, databaseAhead, locomotionDatabase, matchDatabase, MotionMatcher, type MoveStyle, type RootStep } from "../motion/Matcher";
import { rootAt, type MotionDatabase } from "../motion/Database";
import { jumpSet, landing as landingClip, takeOff, type JumpSet, type JumpWay } from "../motion/Jumps";
import {
  TUNING, gaitFor, gaitSpeeds, jumpSpeed, leanStep, moveStep, newMoveState, playRate, wantedSpeed,
  type Gait, type GaitSpeeds, type MoveState, type Tuning,
} from "./locomotion";

/**
 * The person you play: a Character (body, clothes, animations) on a CharacterBody (the physics
 * capsule), moved with weight (locomotion.ts), with feet placed on the ground (FootIK).
 *
 * Physics runs in fixed steps (`fixedStep`); drawing (`frame`) smooths between them.
 *
 * Falling fast from a height, or tripping (`trip`), the body becomes physics (an ActiveRagdoll): it
 * flails, braces, lands and lies there, then gets up and you have it back. Caught on its feet, it
 * stumbles and you have it back as soon as it's steady.
 */

export interface MoveIntent {
  /** world direction on the ground, length 0 … 1 (how far the stick is pushed) */
  x: number;
  z: number;
  mode: "walk" | "run" | "sprint" | "dash";
  jump: boolean;
  /** aiming: face `aimYaw` (the camera's way) and move any way, strafing */
  aim?: boolean;
  aimYaw?: number;
  /** face `aimYaw` and move any way like that, but not aiming (seen from their own eyes) */
  face?: boolean;
}

/** What the player is doing, for the readout and the animations. */
export type Action = Gait | "jump" | "fall" | "land" | "slide" | "physical" | "getup" | "mantle" | "crouch" | "swim" | "sit";

const UP = new THREE.Vector3(0, 1, 0);

/** the clip for each gait (the Unreal sample's) */
const CLIPS: Record<Gait, string> = { idle: "M_Neutral_Stand_Idle_Loop", walk: "M_Neutral_Walk_Loop_F", jog: "M_Neutral_Run_Loop_F", sprint: "M_Neutral_Run_Loop_F" };
/**
 * Clips from Unreal's Game Animation Sample (tools/import-ue.mjs), used in place of the others when
 * they're loaded: standing, walking and running, and crouching.
 */
export const UE_CLIPS: Partial<Record<Gait, string>> = { idle: "M_Neutral_Stand_Idle_Loop", walk: "M_Neutral_Walk_Loop_F", sprint: "M_Neutral_Run_Loop_F" };
export const UE_CROUCH = { idle: "M_Neutral_Crouch_Idle_Loop", walk: "M_Neutral_Crouch_Loop_F" };
/** landing faster than this (m/s) takes the sample's heavy landing */
const HEAVY_LANDING = 5.5;
/** landing faster than this (m/s) while moving: the sample's roll (running) or stumble (walking) */
const ROLL_LANDING = 6.6;
const FOOT_A = new THREE.Vector3(), FOOT_B = new THREE.Vector3();
/**
 * The sample's slides: going into each (from either foot) and getting up into each gait. Going into one
 * is six seconds long and holds the slide itself from a second in. (The sample's loops aren't played: on
 * our bodies their knees sink a hand's breadth into the ground over the first second, and the whole man
 * was lifted off the ground by as much to clear them, in the middle of every long slide.)
 *
 * There are two, and he takes them turn about: sat back with both knees up, and laid back on one hand
 * with a leg out ahead. `from`: where its getting-up clips start (s: the second's lie a quarter of a
 * second longer first). `up…`: how long getting up takes before he stands, and before his legs are a
 * run's or a walk's again (s; each from where the hand-over snapped least, hips already up).
 */
const slideSet = (kind: string, from: number, upStill: number, upRun: number, upWalk: number) => ({
  intoL: `M_Neutral_Slide_${kind}_Into_Lfoot`,
  intoR: `M_Neutral_Slide_${kind}_Into_Rfoot`,
  outStand: `M_Neutral_Slide_${kind}_Out_Idle_Stand`,
  outWalk: `M_Neutral_Slide_${kind}_Out_Moving_Walk`,
  outRun: `M_Neutral_Slide_${kind}_Out_Moving_Run`,
  outCrouch: `M_Neutral_Slide_${kind}_Out_Moving_Crouch`,
  from, upStill, upRun, upWalk,
});
const SLIDES = [slideSet("KneesOut", 0, 0.9, 0.55, 0.65), slideSet("FootOut", 0.25, 0.9, 0.65, 0.65)];
/**
 * Where going into a slide starts (s into the clip), and the blend into it (s). The clip opens with a
 * whole stride of running, 0.6 s, before he goes down: played from near its start, the button was half a
 * second ahead of the slide. From here he's on his way down at once, off the foot the clip pushes off
 * with at this point (the other one from its name).
 */
const SLIDE_FROM = 0.66, SLIDE_BLEND = 0.2;
/** how hard the ground drags at a slide (× gravity: jeans on concrete) */
const SLIDE_FRICTION = 0.35;
/** the sample's flat-out sprint (its pace is the sprint's speed) */
const SPRINT_LOOP = "M_Neutral_Sprint_Loop_F";
const DROP_FROM = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);
/** the sample's clips for going down into a crouch and standing back up */
const CROUCH_DOWN = "M_Neutral_Transition_Stand_to_Crouch";
const CROUCH_UP = "M_Neutral_Transition_Crouch_to_Stand";
/** crouched, the capsule's this much of your height */
const CROUCH_HEIGHT = 0.68;
/** seconds you can still jump after running off an edge, and a jump pressed early is remembered */
const COYOTE = 0.12;
const BUFFER = 0.12;
/** landing harder than this (m/s) plays the landing and slows you for a moment */
const HARD_LANDING = 5;
/** into water, no faster than this (m/s) and the body goes in feet first; faster, it's tumbling */
const FEET_FIRST = 15;
/** how quickly a shove from a blow is soaked up, m/s² */
const SHOVE_STOP = 3;
/** how long the body takes to turn square to what it climbs, s */
const SQUARING = 0.25;

/** how a walk or run starts from standing (tunable while testing) */

/**
 * Stride warping. The sample's walk is a brisk 2 m/s stride whose front foot is already at full
 * reach, so the body has to lean out over trailing legs. Walking, the clips' root motion is scaled
 * down to `walk` of itself (a natural pace) and each foot's path with it, about the hips, so the feet
 * still keep pace with the ground; `shift` (s, times the speed, at most `maxShift` m) then moves the
 * stride forward under the body, where a person's legs are. Running a little of the same; flat out
 * (and crouched, or aiming) the clips as they are.
 */
export const STRIDE = { walk: 0.72, run: 0.9, shift: 0.06, maxShift: 0.12 };

export const START = { phase: 0.3, floor: 0.4 };

/** how they stand once they've stopped a while: which clip, and after how long (s) */
const AT_EASE = { clip: "M_Relaxed_Stand_Idle_Loop", after: 1.3 };

/**
 * How long before he lands the landing starts, s. (It was 0.16, and only once he was falling at 2 m/s: a hop
 * on the spot is all but down by then, and his legs came out of their tuck, half a metre, in a tenth of a second.)
 */
const PRE_LAND = 0.22;

export class Player {
  readonly character: Character;
  readonly body: CharacterBody;
  readonly move: MoveState;
  readonly ik: FootIK;
  tuning: Tuning = { ...TUNING };
  feet: FootIKSettings = { ...FOOT_IK };
  /** how fast each gait's animation moves at normal speed (measured from this body) */
  natural: GaitSpeeds = { walk: 1, jog: 5, sprint: 8 };
  /** the game speeds of the gaits (natural × the pace in the tuning) */
  gaits: GaitSpeeds = { walk: 1.2, jog: 3.6, sprint: 6.5 };
  /** false to stop the feet looking for the ground */
  footIK = true;
  /** false: two gaits, walk and run (the sprint clip); true adds a jog between them */
  jog = false;
  /** the clip each gait plays */
  clips: Record<Gait, string> = { ...CLIPS };
  /** an animation the playground asked for, played while standing still ("" = none) */
  override = "";
  action: Action = "idle";
  gait: Gait = "idle";
  /** seconds since leaving the ground (0 on it) */
  airTime = 0;
  /** what the last landing was, m/s down */
  lastLanding = 0;
  /** punching (click) */
  readonly punch = new Punch();
  punchSettings: PunchSettings = { ...PUNCH };
  /** finds what to punch: the spot to aim for in front of `from` along `fwd`, or null */
  aim: ((from: THREE.Vector3, fwd: THREE.Vector3, reach: { shoulder: THREE.Vector3; length: number }) => THREE.Vector3 | null) | null = null;
  /** told when a punch reaches full stretch: where the fist and elbow are, which way it's going, how hard (N·s) */
  onPunch: ((fist: THREE.Vector3, dir: THREE.Vector3, impulse: number, elbow: THREE.Vector3) => void) | null = null;
  /** how far (m, on the ground) from what it's aimed at a punch lands best: the arm's reach, less a little */
  get punchRange(): number {
    return this.punch.reach(this.character).length * 0.85;
  }
  /** what the last punch did, for the readout */
  lastStrike = "";
  /** the last ball thrown (shown apart from punches) */
  lastThrow = "";
  /** where the current punch is aimed (null: straight ahead) */
  aimPoint: THREE.Vector3 | null = null;
  /** how far into running the walk/run blend is, 0 … 1 (smoothed) */
  runBlend = 0;
  /** where in the step cycle walking/running is, 0 … 1 */
  stepPhase = 0;
  /** the speed the controls asked for in the last step, m/s */
  wantSpeed = 0;

  private intent: MoveIntent = { x: 0, z: 0, mode: "run", jump: false };
  /** running, punching and jumping spend it; winded, you can only walk */
  /** how steeply the ground has been rising where we're going (rise over run, smoothed) */
  climb = 0;
  private jumpBuffer = 0;
  /** till the next look ahead for something low to run over */
  private autoLook = 0;
  private sinceGround = 0;
  private landTimer = 0;
  /** how long the ground's been too steep to stand on */
  private steepTime = 0;
  /**
   * The body: always there, following the animation while you're in control (so it pushes things
   * and gets knocked), and in charge itself after a big knock, a trip or a long fall.
   */
  rag: ActiveRagdoll;
  /** how close to being knocked off your feet by blows, 0 … 1 (it wears off) */
  balance = 0;
  /** a hit taken standing: its clip over the body, how far in, and how fast it plays */
  private react: { pose: ClipPose; t: number; rate: number; weight: number } | null = null;
  /** what's flying about (set each frame): you look at it and cover up from it */
  threats: Threat[] = [];
  private awareness?: Awareness;
  get aware(): Awareness {
    return (this.awareness ??= new Awareness(this.character));
  }
  /** the upper body rocked by a knock, springing back */
  private spring?: HitSpring;
  private readonly reactLayer = new ClipLayer();
  /** smooths sudden changes in the layers over the animation (punches, flinches) */
  private blender: PoseBlender | null = null;
  private blenderFor: THREE.Bone | undefined;
  private punchStarts = 0;
  /** a blow's push on the whole body, m/s on the ground (x, z) */
  private readonly shove = new THREE.Vector2();
  private clampFor: Character | null = null;
  private clamper: GroundClamp | null = null;
  private get clamp(): GroundClamp {
    if (!this.clamper || this.clampFor !== this.character) { this.clamper = new GroundClamp(this.character); this.clampFor = this.character; }
    return this.clamper;
  }
  private standPose?: StandPose;
  private stance?: StanceLayer;
  /** which feet were on the ground last frame (for the stance: one that's down isn't turned under them) */
  private readonly grounded: boolean[] = [false, false];
  /** the relaxed standing posture over the idle */
  get stand(): StandPose {
    return (this.standPose ??= new StandPose(this.character));
  }

  private get smooth(): PoseBlender {
    const c = this.character, pelvis = c.bone("pelvis");
    if (!this.blender || this.blenderFor !== pelvis) {
      this.blender = new PoseBlender([...c.boneMap.values()]);
      this.blenderFor = pelvis;
    }
    return this.blender;
  }
  /** the legs as last drawn, feet placed: off the ground they go on from there into the jump, not from the clip under the placing */
  private legBlend: PoseBlender | null = null;
  private legBlendFor: THREE.Bone | undefined;
  private get legs(): PoseBlender {
    const c = this.character, thigh = c.bone("thigh_l");
    if (!this.legBlend || this.legBlendFor !== thigh) {
      this.legBlend = new PoseBlender(["thigh_l", "calf_l", "foot_l", "thigh_r", "calf_r", "foot_r"].map(n => c.bone(n)).filter((b): b is THREE.Bone => !!b));
      this.legBlendFor = thigh;
    }
    return this.legBlend;
  }
  /** while the body is physics (a big fall, a trip, a big knock) */
  get active(): ActiveRagdoll | null {
    return this.rag.state === "animated" ? null : this.rag;
  }
  /** how the body reacts when it's physics (shared with the panel) */
  reflexes: ReflexSettings = REFLEXES;
  /** seconds of getting up left (no control until it's done) */
  gettingUp = 0;
  /** aiming up (+) or down, radians (set from the camera) */
  aimPitch = 0;
  /** how fast the matched clips turn the body, radians a second */
  private turnRate = 0;
  /** leaning into a turn at a run or sprint: -1 (right) … 1 (left), eased */
  private lean = 0;
  private leanV = 0;
  /** 0 … 1 how much of that is laid on as a sprinter does (the rest as a runner) */
  private sprintLean = 0;
  private poseLayer: PoseLayer | null = null;
  /** where they look, how they breathe, what their hands do standing about */
  private bearing: Bearing | null = null;
  /** what he does with somebody he meets, made the first time (Manners.ts, as everybody's) */
  private greets: Manners | null = null;
  get manners(): Manners { if (this.greets && this.greetsFor === this.character) return this.greets; this.greetsFor = this.character; return (this.greets = new Manners(this.character)); }
  private greetsFor: Character | null = null;
  /** has he a Manners yet? (made only once he needs one) */
  get greeted(): boolean { return !!this.greets; }
  /** what he's drinking or eating out of his hand, and for how long yet */
  private sip: Sip | null = null;
  private sipFor = 0;
  /** where it is, while it's to be seen (world), and how far it's tipped; null: nothing in his hand */
  get cup(): Sip | null { return this.sip?.shown ? this.sip : null; }
  /** Bring the hand up to the mouth, once. False if his hands are full. */
  drink(): boolean {
    if (this.active || this.phoneOut || this.inWater || this.traverse || this.punch.busy || this.sipFor > 0 || this.greets?.busy) return false;
    if (this.cupLeft > 0) { this.sip?.now(); return true; }
    this.sip = this.sip && this.sipOf === this.character ? this.sip : new Sip(this.character);
    this.sipOf = this.character;
    this.sip.small = false;
    this.sip.now();
    this.sipFor = 3.6;
    return true;
  }
  private sipOf: Character | null = null;
  /** a cup to carry about: sips left in it (he takes one of himself now and then, and one when he's asked) */
  cupLeft = 0;
  private sipping = false;
  /** Take a cup of something, `sips` in it. */
  takeCup(sips = 4): boolean {
    if (!this.drink()) return false;
    this.sipFor = 0; this.cupLeft = sips;
    return true;
  }
  /** A hand held out for a cup somebody's handing him (`hasCup`: it's in it now), to be held till it's taken back (`dropCup`). */
  reachCup(sips: number): boolean {
    if (this.active || this.phoneOut || this.inWater || this.traverse || this.punch.busy || this.sipFor > 0) return false;
    this.sip = this.sip && this.sipOf === this.character ? this.sip : new Sip(this.character);
    this.sipOf = this.character;
    this.sip.still = this.sip.offer = this.sip.small = true;
    this.cupLeft = sips;
    return true;
  }
  hasCup(): void { if (this.sip) this.sip.still = this.sip.offer = false; }
  dropCup(): void { this.cupLeft = 0; if (this.sip) this.sip.still = this.sip.offer = false; }
  /** a sip had from the cup */
  onSip: (() => void) | null = null;
  /** 0 … 1: out of breath (vitals.ts) */
  winded = 0;
  /** seen from their own eyes: the head goes with the view, not after it, and the hands stay down */
  fromEyes = false;
  /** who they are (engine/character/persona): how restless standing about, how often on their phone */
  set persona(p: Persona | null) {
    this.idles.persona = p;
    // (and their walk: the one made for the player, with what else is theirs, from the same person)
    const q = this.character.params;
    this.own.gait = p ? gaitOf(p, { hero: true, height: q.height, weight: q.weight, woman: q.sex === "female" }) : PLAYER_GAIT;
    if (this.bearing) this.bearing.habit = { ...this.bearing.habit, breath: this.own.gait.breath };
  }
  get persona(): Persona | null { return this.idles.persona; }
  /** the phone that's used is in their hand (the game's own: phone/Phone.ts), or on its way there or back: nothing else is done with the hands, nor any fidget */
  phoneOut = false;
  /** shows their own phone in this hand of theirs, on a body so many times the ordinary size: asked each frame they've it out to read (null: a light one's shown) */
  showsPhone: ((hand: THREE.Object3D, s: number) => void) | null = null;
  /** their phone's out, to read */
  get onPhone(): boolean { return this.phoneFor > 0; }
  /** someone or something close by worth a look, while the view's straight ahead (world), or nothing */
  notice: THREE.Vector3 | null = null;
  private aimLayer: AimOffset | null = null;
  /** a get-up that ends on the move: its clip's root motion carries the body */
  private getupMove: { clip: THREE.AnimationClip; t: number; rate: number; heading: number } | null = null;
  /** the turn still to be drawn as a climb sets off square to its wall (rad), and how long it's been at it (s) */
  private squaring = 0;
  private squared = 0;
  /** finds what's in front (for climbing); set by the world */
  sense: RayProbe | null = null;
  /** what he doesn't climb onto, nor come down on over a wall: is there one under (x, z), its top about `y`? Set by the world (a parked car's solid as a box, and on top of the box is in the air) */
  unclimbed: ((x: number, z: number, y: number) => boolean) | null = null;
  mantle: MantleSettings = { ...MANTLE };
  /** a mantle, vault or hurdle under way */
  traverse: TraversalMove | null = null;
  /** sat on something, or on his way down onto it or up off it */
  perch: SeatMove | null = null;
  private floorSit: FloorSit | null = null;
  private lap: LapHands | null = null;
  private chair: ChairSit | null = null;
  private floorAt = 0;
  private lowBy = 0;
  private legsBy = 0;
  private perchClip = "";
  /** leaning back on a wall, or over a rail (its top this `high` over his feet, m) */
  propped: { kind: "wall" | "rail"; high: number } | null = null;
  /**
   * Held to a spot (x, z), or `d` m along (nx, nz) from the origin with only what's across that his own, and none
   * of it the way `stop` says (+ (−nz, nx), −, 0 neither): his legs start and stop by half a metre, and by a wall
   * that's through it or away from it.
   */
  kept: { x: number; z: number; /** and going along with it, m/s */ vx?: number; vz?: number } | { nx: number; nz: number; d: number; stop: number } | null = null;
  private propK = 0;
  private propRail = false;
  /** 0 … 1: down on a seat (the camera comes down with him) */
  /** 0 … 1: how far down on a cushion on the ground */
  get low(): number { return this.floorSit?.weight ?? 0; }
  get seated(): number { return this.perch ? this.sat : this.sat *= 0.94; }
  private sat = 0;
  /** the sea, where there's one to swim in (null: none, and nothing of it costs anything) */
  sea: Sea | null = null;
  /** swimming, wading, and getting out again (Swim.ts) */
  readonly swim = new Swimming(this);
  /** told when the body goes through the water's surface: where, and how hard, 0 … 1 */
  onSplash: ((x: number, z: number, strength: number) => void) | null = null;
  /** told as each hand goes into the water, swimming: where */
  onStroke: ((x: number, z: number) => void) | null = null;
  /** in the water, out of their depth */
  get swimming(): boolean { return this.swim.on; }
  /** how much water's over the feet, m (0: none) */
  get waterDepth(): number { return this.swim.depth; }
  private travClips: TraversalClip[] | null = null;
  private travStarted = false;
  /** the clip of the last climb or vault: the next one like it takes the sample's other way over, where it has one */
  private lastTraversal = "";
  /** the climb under way began in the water */
  private hauled = false;
  private wasHung = false;
  /** how high the hips were a step ago, while the body's physics (NaN: it wasn't) */
  private hipsWere = NaN;
  crouched = false;
  /** how far down into the crouch the body is (0 … 1) */
  private crouchK = 0;
  private readonly crouchPose = new CrouchPose();
  private probe: GroundProbe | undefined;
  private jumpTimer = 0;
  private prev = new THREE.Vector3();
  private cur = new THREE.Vector3();
  private smoothY = 0;
  /** was the body on the ground when last drawn */
  private drawnGround = true;
  private drawnAir = false;
  /** how far their hands are opened: in the air, on the way over something */
  private handsOpen = 0;
  private ikWeight = 1;
  private readonly start: THREE.Vector3;
  /**
   * Motion matching (as Unreal's Game Animation Sample): standing, walking, running, their starts,
   * stops, turns and pivots, picked from every clip by where the controls are taking you. Off, the
   * older blend of a walk and a run plays instead.
   */
  motionMatching = true;
  readonly matcher: MotionMatcher | null;
  /** the matcher has the body this step (on the ground, nothing else going on) */
  private matching = false;
  private matchShown = -1;
  private readonly rootStep: RootStep = { dx: 0, dz: 0, dyaw: 0 };
  /** how much of the clips' stride the body takes (see STRIDE), eased */
  private strideK = STRIDE.walk;
  private readonly own: GaitLayer;
  /** (what it's told each frame: the one record, filled in again) */
  private readonly gaitNow: GaitNow = { yaw: 0, v: 0, on: 0, arms: 0, stride: 1 };
  /** walls in the way, and how much of its own way the body makes against them (0..1) */
  private readonly against = new Against();
  /** and one they're about to walk up to, for the feet */
  private readonly wall: WallAhead;
  /** and what keeps his face out of it */
  private readonly headRoom: HeadRoom;
  private held = 1;
  /** 0 … 1 how much of the shortened stride is on (the matcher's clips have it) */
  private warped = 0;
  /** the way the stride goes (a unit vector on the ground) */
  private wayX = 0;
  private wayZ = 1;
  /** how much straighter than the clip the body walks (radians, eased: see uprightFor) */
  private upright = 0;
  private readonly stride: StrideWarp = { k: 1, shift: 0, dx: 0, dz: 1 };
  private readonly contact: [boolean | null, boolean | null] = [null, null];
  private prevHeading = 0;
  private alpha = 1;

  constructor(assets: CharacterAssets, private readonly world: PhysicsWorld, params: BodyParams, start: THREE.Vector3, heading = 0) {
    this.character = new Character(forPlayer(assets), params);
    // (dressed as a person: always close to the camera, and its bones held by the physics body)
    this.character.finest = 0;
    this.character.whenKitCame = () => this.apply(this.character.params);
    this.start = start.clone();
    const c = this.character;
    this.body = new CharacterBody(world, capsuleFor(c.params.height / 100, c.params.weight, c.params.muscle, c.mass), start);
    this.move = newMoveState(heading);
    this.ik = new FootIK(c);
    this.wall = new WallAhead(world);
    this.headRoom = new HeadRoom(world, c);
    this.own = new GaitLayer(c, PLAYER_GAIT);
    this.useClips();
    c.play(this.clips.idle, 0);
    this.prev.copy(start);
    this.cur.copy(start);
    this.smoothY = start.y;
    c.root.position.copy(start);
    c.root.rotation.set(0, heading, 0);
    this.rag = this.makeBody();
    const db = locomotionDatabase(assets.clips, assets.bodies.male.scene);
    this.matcher = db ? new MotionMatcher(db) : null;
    this.standDb = db;
    this.crouchDb = crouchDatabase(assets.clips, assets.bodies.male.scene);
    // (going sideways, for when you first aim: made while the game goes on)
    for (const kind of ["stand", "crouch"] as const) databaseAhead(kind, assets.clips, assets.bodies.male.scene, "Neutral", "strafe");
    this.clipSet = assets.clips;
    this.skeleton = assets.bodies.male.scene;
    this.jumps = jumpSet(assets.clips, assets.bodies.male.scene);
    this.prevHeading = heading;
  }

  /** the physics body for this character, following the animation */
  private makeBody(): ActiveRagdoll {
    const c = this.character;
    c.root.updateMatrixWorld(true);
    const rag = new ActiveRagdoll(this.world, c.boneMap, {
      mass: c.mass,
      facing: new THREE.Quaternion().setFromAxisAngle(UP, this.move.heading),
      ground: this.probe,
      // the sample's standing idle as the stance; its ragdoll clips for falls
      pose: c.clip("M_Neutral_Stand_Idle_Loop"),
      settings: this.reflexes,
      start: "animated",
      radii: c.partRadii(PART_SHAPES),
      clips: name => c.clip(name),
    });
    rag.getsUpFaceDown = this.getsUpFaceDown;
    return rag;
  }

  /** there's a clip for getting up from face down (so no rolling onto the back first) */
  private get getsUpFaceDown(): boolean {
    return this.character.clipLength(GET_UPS.front.name) > 0;
  }

  get params(): BodyParams {
    return this.character.params;
  }

  /** Become someone else (from the panel): new body, new capsule, new stride. */
  apply(p: BodyParams): void {
    const c = this.character;
    const wasActive = !!this.active;
    this.rag.undoOverlay();
    c.apply(p);
    c.update(0);
    this.body.resize(capsuleFor(p.height / 100, p.weight, p.muscle, c.mass));
    this.measureGaits();
    // a new body: new parts, sized and weighed for it (and on its feet, if it was down)
    if (wasActive) this.respawn(c.root.position.clone(), this.move.heading);
    this.rag.dispose();
    this.rag = this.makeBody();
    this.punch.useClips(c, true);
  }

  /** Play the Unreal sample's clips for standing and moving (the built-in ones until they've loaded). */
  useClips(): void {
    this.clips = { ...CLIPS };
    for (const g of Object.keys(UE_CLIPS) as Gait[]) if (this.character.clipLength(UE_CLIPS[g]!) > 0) this.clips[g] = UE_CLIPS[g]!;
    this.measureGaits();
    // the punches from the fight clips (the sample has none)
    this.punch.useClips(this.character, true);
    if (this.rag) this.rag.getsUpFaceDown = this.getsUpFaceDown;
  }

  /** told as each foot's put down: where, and how hard (0.2 creeping … 1 a heavy landing) */
  onStep: ((x: number, z: number, loud: number, /** which: 0 the left; none: both at once */ foot?: 0 | 1) => void) | null = null;
  private readonly wasDown: [boolean, boolean] = [true, true];
  private readonly sinceStep: [number, number] = [9, 9];
  /** the feet put down since the last frame (`landing`: how fast it came down, m/s, if it's just landed; `v` its pace) */
  private footfalls(dt: number, landing: number, v: number, grounded: boolean): void {
    const p = this.character.root.position;
    if (landing) { this.onStep?.(p.x, p.z, Math.min(1, 0.5 + landing * 0.07)); this.sinceStep[0] = this.sinceStep[1] = 0; }
    for (const i of [0, 1] as const) {
      const down = this.contact[i], since = (this.sinceStep[i] += dt);
      if (down === null) continue;
      if (down && !this.wasDown[i] && since > 0.2 && grounded && v > 0.35) { this.sinceStep[i] = 0; this.onStep?.(p.x, p.z, Math.min(0.9, 0.24 + v * 0.1), i); }
      this.wasDown[i] = down;
    }
  }

  /** playing the Unreal sample's clips for standing and moving */
  get usingUnreal(): boolean {
    return this.clips.walk === UE_CLIPS.walk;
  }

  /** Crouch, or stand back up (if there's room). */
  toggleCrouch(): void {
    if (this.active || this.traverse || this.perch || this.gettingUp > 0 || this.slide) return;
    // in the water: down under it, and up again
    if (this.swim.on) { this.swim.diving = !this.swim.diving && !this.swim.out; return; }
    // crouching at a run: a slide (the sample's), if its clips are here
    const m = this.move, c = this.character;
    if (!this.crouched && this.body.ground === "ground" && Math.hypot(m.vx, m.vz) > 0.85 * this.gaits.sprint && c.clipLength(SLIDES[0]!.intoL) > 0) {
      if (!this.setCrouch(true)) return;
      // (the other slide from last time's, if its clips are here)
      const next = SLIDES[(this.slides + 1) % SLIDES.length]!, set = c.clipLength(next.intoL) > 0 ? next : SLIDES[0]!;
      this.slides = SLIDES.indexOf(set);
      this.slide = { t: 0, v: Math.hypot(m.vx, m.vz), out: null, set, into: this.lowerFoot() ? set.intoL : set.intoR };
      this.action = "slide";
      c.play(this.slide.into, SLIDE_BLEND, 1, SLIDE_FROM);
      return;
    }
    this.setCrouch(!this.crouched);
  }

  /**
   * One step of a slide: the body keeps going the way it faces, slowed by the ground's friction (the
   * stick steers it a little); then it gets up, into a run if you're still pushing on, standing if
   * not, or stays down crouched where there's no room to stand.
   */
  private slideStep(dt: number): void {
    const sl = this.slide!, m = this.move, c = this.character, b = this.body;
    sl.t += dt;
    const dir = Math.hypot(this.intent.x, this.intent.z);
    if (!sl.out) {
      // friction (a little less while still carrying the run's push) and a gentle steer
      sl.v = Math.max(0, sl.v - (sl.t < 0.25 ? 2 : SLIDE_FRICTION * this.world.gravity) * dt);
      if (dir > 0.3) {
        const want = Math.atan2(this.intent.x, this.intent.z);
        m.heading += THREE.MathUtils.clamp(Math.atan2(Math.sin(want - m.heading), Math.cos(want - m.heading)), -1, 1) * 0.9 * dt;
      }
      // slow enough (or long enough): get up
      if (sl.v < 2.4 * c.scale || sl.t > 1.6) {
        const running = dir > 0.5 && this.intent.mode !== "walk";
        const room = this.setCrouch(false);
        sl.out = !room ? sl.set.outCrouch : running ? sl.set.outRun : dir > 0.3 ? sl.set.outWalk : sl.set.outStand;
        sl.outAt = sl.t;
        c.play(sl.out, 0.25, 1, sl.set.from);
      }
    } else {
      // getting up: from the slide's speed to the clip's (still, a walk, a run or a crouch-walk)
      const to = sl.out === sl.set.outStand ? 0 : c.speedOf(sl.out) || 2;
      sl.v += (to - sl.v) * (1 - Math.exp(-dt / 0.25));
      if (sl.t - (sl.outAt ?? sl.t) > (sl.out === sl.set.outStand ? sl.set.upStill : sl.out === sl.set.outWalk ? sl.set.upWalk : sl.set.upRun)) {
        this.slide = null;
        this.action = this.crouched ? "crouch" : "idle";
      }
    }
    m.vx = Math.sin(m.heading) * sl.v;
    m.vz = Math.cos(m.heading) * sl.v;
    void b;
  }

  private setCrouch(on: boolean): boolean {
    if (on === this.crouched) return true;
    const p = this.character.params;
    const size = capsuleFor((p.height / 100) * (on ? CROUCH_HEIGHT : 1), p.weight, p.muscle, this.character.mass);
    // standing up under something: stay down
    if (!this.body.resize(size)) return false;
    this.crouched = on;
    return true;
  }

  /** How fast this body's walk, jog and sprint cover ground (taller people stride further). */
  measureGaits(): void {
    const c = this.character;
    const k = this.clips;
    this.natural = { walk: c.speedOf(k.walk) || 1, jog: c.speedOf(k.jog) || 5, sprint: c.speedOf(k.sprint) || 8 };
    this.gaits = gaitSpeeds(this.natural, this.tuning);
  }

  /** What the controls ask for this frame (kept until the next fixed step uses it). */
  control(intent: MoveIntent): void {
    const jump = this.intent.jump || intent.jump;
    this.intent = { ...intent, jump };
    if (intent.jump) this.jumpBuffer = BUFFER;
  }

  /** Throw a punch (on the ground only). */
  attack(heavy = false): void {
    if (this.body.ground !== "ground" || this.landTimer > 0 || this.active || this.gettingUp > 0) return;
    // (a climb or a slide has the whole body: the capsule still reads as on the ground through them)
    if (this.traverse || this.slide || this.perch) return;
    // rocked by a blow, you can't throw one straight back
    if (this.reeling || this.blocking) return;
    this.punch.start(heavy);
    // pick the target now, so the body can square up and step in from the start
    const c = this.character, m = this.move;
    if (this.aim) this.aimPoint = this.aim(c.root.position, new THREE.Vector3(Math.sin(m.heading), 0, Math.cos(m.heading)), this.punch.reach(c));
  }

  /** his guard's up: the fists by the chin, and he goes slower */
  blocking = false;
  /** A quick step aside, the way (x, z) the controls point. */
  dodge(x: number, z: number): void {
    if (this.active || this.gettingUp > 0 || this.traverse || this.slide || this.perch || this.body.ground !== "ground") return;
    const d = Math.hypot(x, z) || 1;
    this.punch.cancel();
    this.shove.x += (x / d) * 4.2;
    this.shove.y += (z / d) * 4.2;
    const h = this.move.heading, side = (x * Math.cos(h) - z * Math.sin(h)) / d;
    (this.spring ??= new HitSpring(this.character)).kick(new THREE.Vector3(x / d, 0, z / d).multiplyScalar(20), 1.6, side > 0 ? 0.6 : 0.6);
  }

  /**
   * Trip: the feet are caught and the body carries on, so it stumbles (walking), or goes down
   * (running). Standing still, it's a shove from behind.
   */
  trip(): void {
    if (this.active || this.gettingUp > 0) return;
    const m = this.move;
    const speed = Math.hypot(m.vx, m.vz);
    const a = this.goPhysical("balance");
    if (!a) return;
    const fwd = speed > 0.3 ? new THREE.Vector3(m.vx / speed, 0, m.vz / speed) : new THREE.Vector3(Math.sin(m.heading), 0, Math.cos(m.heading));
    const r = a.ragdoll;
    if (speed > 0.3) {
      // the feet stop: a backward push at each foot
      for (const s of ["l", "r"]) {
        const at = r.where(`foot_${s}`, new THREE.Vector3());
        a.hit({ x: -fwd.x * speed * 3, y: 0, z: -fwd.z * speed * 3 }, at, 0);
      }
      a.hit({ x: 0, y: 0, z: 0 }, r.where("chest", new THREE.Vector3()), Math.min(1, 0.35 + speed * 0.15));
    } else {
      // standing: a foot caught and a shove from behind (the feet go back, the body forward), enough
      // that it has to stumble a couple of steps to catch itself, or go down trying
      for (const s of ["l", "r"]) a.hit({ x: -fwd.x * 5, y: 0, z: -fwd.z * 5 }, r.where(`foot_${s}`, new THREE.Vector3()), 0);
      a.hit(fwd.multiplyScalar(60), r.where("chest", new THREE.Vector3()), 0.8);
    }
  }

  /**
   * A car that couldn't stop has run into you, going (vx, vz) m/s: it takes your legs from under you
   * and your body with it, and you go down (its own bodywork does the rest: that's physics).
   */
  runDown(vx: number, vz: number): void {
    const v = Math.hypot(vx, vz);
    if (this.active || v < 0.5) return;
    this.balance = 0;
    this.gettingUp = 0;
    this.punch.cancel();
    this.punch.undo();
    const a = this.goPhysical("balance");
    if (!a) return;
    const m = this.character.mass, k = Math.min(v, 9) * m, x = vx / v, z = vz / v, at = new THREE.Vector3();
    for (const s of ["l", "r"]) a.hit({ x: x * k * 0.09, y: m * 0.12, z: z * k * 0.09 }, a.ragdoll.where(`foot_${s}`, at), 0);
    a.hit({ x: x * k * 0.38, y: m * 0.5, z: z * k * 0.38 }, a.ragdoll.where("pelvis", at), 1);
  }

  /**
   * A punch reaches you: `j` (N·s) at `at`, on your head, chest or belly. A light one is taken
   * standing (the hit clip, rocked back a step); a harder one, or one too many, and your body
   * takes it with physics (a stagger, or down you go).
   */
  takeHit(j: THREE.Vector3, at: THREE.Vector3, part: "head" | "chest" | "belly", flinch = 0.45): "stagger" | "fall" | "knockout" | "flinch" {
    const c = this.character, m = this.move;
    const stun = (j.length() / c.mass) * (part === "head" ? 1.5 : part === "chest" ? 0.9 : 1.1);
    if (this.active) { this.rag.hit(j, at, Math.min(1, stun)); return "stagger"; }
    this.balance += stun;
    this.punch.cancel();
    this.punch.undo();
    if (this.balance >= 1) {
      // only a really heavy blow to the head knocks you out; otherwise you go down trying to save it
      const out = part === "head" && stun > 1.6 ? "knockout" : "fall";
      this.balance = 0;
      this.goPhysical("balance");
      this.rag.hit(j, at, 1);
      if (out === "knockout") this.rag.knockOut();
      return out;
    }
    const clip = hitClip(c, j, this.move.heading);
    if (stun >= flinch || !clip) {
      this.goPhysical("balance");
      this.rag.hit(j, at, Math.min(0.85, stun));
      return "stagger";
    }
    // taken standing: the clip; the part hit gives to the blow (the body under the animation is
    // physics, and is pushed there), and the whole body is shoved back with the blow's momentum,
    // the feet staying where they are (and stepping if it's far enough to need it)
    this.react = { pose: new ClipPose(clip), t: 0, rate: 1.15, weight: 0.85 };
    this.smooth.start(0.15);
    // the upper body tips away from the blow and springs back
    (this.spring ??= new HitSpring(c)).kick(j, Math.min(6, (j.length() / c.mass) * 6), part === "head" ? 1 : part === "chest" ? 0.45 : 0.2);
    this.rag.nudge({ x: j.x * 0.5, y: j.y * 0.5, z: j.z * 0.5 }, at, THREE.MathUtils.clamp(0.35 + stun, 0, 0.9));
    this.shove.x += j.x / c.mass;
    this.shove.y += j.z / c.mass;
    void m;
    return "flinch";
  }

  /**
   * Something thrown hit you (a ball), on `part`, giving you the impulse `j` (N·s) at `at`. The body
   * under the animation has already been pushed by it (that's physics); this is the reaction you'd
   * see: a hit to the head or body plays its hit clip, as strongly as the knock was hard (a football
   * a quick flinch, a heavy ball the full recoil), and the upper body rocks away from it and springs
   * back. Arms and legs give and come back. Enough of them, or one big enough, and you go down.
   */
  struckBy(j: THREE.Vector3, at: THREE.Vector3, part: "head" | "chest" | "belly" | "arm" | "leg"): void {
    const c = this.character;
    if (this.active || this.action === "getup") return;
    const dv = j.length() / c.mass;
    if (dv < 0.02) return;
    this.balance += dv * (part === "head" ? 1.5 : part === "arm" || part === "leg" ? 0.4 : 0.8);
    if (this.balance >= 1) {
      this.balance = 0;
      this.punch.cancel();
      this.punch.undo();
      this.goPhysical("balance");
      this.rag.hit(j, at, 1);
      return;
    }
    const high = part === "head" ? 1 : part === "chest" ? 0.45 : part === "belly" ? 0.2 : part === "arm" ? 0.35 : 0;
    (this.spring ??= new HitSpring(c)).kick(j, Math.min(6, dv * 9 + 0.8), high);
    // the hit clip, unless you're mid-punch (the punch carries on; the spring still rocks you)
    if ((part === "head" || part === "chest" || part === "belly") && !this.punch.busy) {
      const clip = hitClip(c, j, this.move.heading);
      if (!clip) return;
      // how much of the clip: a light knock is a quick flinch, a hard one the whole recoil
      const weight = THREE.MathUtils.clamp(0.3 + dv * 2, 0.3, 1);
      if (this.react && this.react.t < 0.3 && this.react.weight >= weight) return;
      this.react = { pose: new ClipPose(clip), t: 0, rate: 1.4 - 0.3 * weight, weight };
      this.smooth.start(0.1);
    }
  }

  /** reeling from a blow (no control for a moment) */
  get reeling(): boolean {
    return !!this.react && this.react.weight > 0.7 && this.react.t < 0.35;
  }

  /** The body becomes physics, starting as `start`. */
  private goPhysical(start: Exclude<Reflex, "animated">): ActiveRagdoll | null {
    if (this.active) return this.active;
    this.rag.takeOver(start);
    this.tookOver();
    return this.rag;
  }

  /** The body's reflexes have it now: the capsule goes out of the way (it isn't stepped meanwhile). */
  private tookOver(): void {
    const b = this.body;
    b.teleport({ x: b.position.x, y: b.position.y - 500, z: b.position.z });
    this.rag.undoOverlay();
    this.reactLayer.undo();
    this.react = null;
    this.punch.cancel();
    this.punch.undo();
    this.blender?.reset();
    this.legBlend?.reset();
    this.aimPoint = null;
    // whatever move was under way is over: it mustn't carry on when the body gets back up
    this.perch = null;
    this.traverse = this.climbing = this.hang = null;
    this.wasHung = false;
    this.slide = null;
    this.idleBreak = null;
    this.landing = 0;
    this.landName = null;
    this.preLand = null;
    this.matching = false;
    this.jumpBuffer = 0;
    this.shove.set(0, 0);
    this.swim.leave();
    // (and nothing of what he was at with his hands: his phone isn't left out, hung in the air where his hand was)
    this.putAway();
    this.bearing?.reset();
    this.greets?.reset();
    this.sip?.reset(); this.sipFor = this.cupLeft = 0;
    this.action = "physical";
  }

  /** One step of the body following the animation; a big enough knock and its reflexes take over. */
  private stepBody(dt: number): void {
    this.rag.step(dt);
    if (this.rag.state !== "animated") this.tookOver();
  }

  /** From physics back to you: on its feet straight away, or the get-up clip from lying down. */
  private handBack(lying: boolean): void {
    const a = this.active!, c = this.character, m = this.move;
    // pushing the stick already: get up into a run (or a crouch, if crouched), as the sample can
    const pushing = Math.hypot(this.intent.x, this.intent.z) > 0.5;
    const g = getUpClip(c, a, !pushing ? "stand" : this.crouched ? "crouch" : this.intent.mode === "walk" ? "stand" : "run");
    const upTime = getUpTime(g);
    m.heading = lying ? getUpFrom(c, a, g) : standFrom(c, a, this.clips.idle);
    // (drawn between the last two steps: both are this facing now)
    this.prevHeading = m.heading;
    this.getupMove = lying && g.moves ? { clip: c.clip(g.name)!, t: g.from, rate: g.rate, heading: m.heading } : null;
    // back to following the animation (knocks don't count while it gets up off the floor)
    a.follow(lying ? upTime + 0.4 : 0.4);
    const at = c.root.position.clone();
    this.body.teleport(at);
    m.vx = m.vz = 0;
    m.leanFwd = m.leanSide = 0;
    this.prev.copy(at);
    this.cur.copy(at);
    this.smoothY = at.y;
    this.airTime = 0;
    this.moved();
    this.ikWeight = 0;
    this.gettingUp = lying ? upTime : 0.2;
    this.action = lying ? "getup" : "idle";
  }

  /** Fallen in: the water has the body, and it comes up swimming. */
  private floatUp(vy: number): void {
    const a = this.active!, c = this.character, m = this.move, hips = a.ragdoll.where("pelvis", FOOT_A);
    m.heading = standFrom(c, a, this.clips.idle, hips.y - a.standHeight);
    this.prevHeading = m.heading;
    a.follow(0.6);
    const at = c.root.position;
    if (this.crouched) this.setCrouch(false);
    this.body.teleport(at);
    m.vx = m.vz = 0;
    m.leanFwd = m.leanSide = 0;
    this.prev.copy(at);
    this.cur.copy(at);
    this.smoothY = at.y;
    this.airTime = 0;
    this.moved();
    this.ikWeight = 0;
    this.gettingUp = 0;
    this.balance = 0;
    this.action = "swim";
    this.swim.enter(this.sea!, vy);
  }

  /** the clips there are for climbing */
  climbs(): readonly TraversalClip[] {
    if (!this.travClips?.length) this.travClips = traversalClips(this.character, this.character.clipNames);
    return this.travClips;
  }

  /** the wall he's up to, as high as his eyes; null: none */
  get facing(): Face | null { return this.headRoom.face; }

  /** hanging by his hands, or on his way there (Hang.ts) */
  hang: Hang | null = null;
  private hangK = 0;
  /** what's being climbed */
  private climbing: Ledge | null = null;

  /** On his way up a high wall: stop there, hanging by the hands. False: it isn't that kind of climb, or he's past it. */
  hangOn(): boolean {
    const t = this.traverse;
    if (!t?.hangs || this.hang || !this.sense || !this.climbing || t.t > t.hangAt + 0.12) return false;
    t.way = "hang";
    this.hang = new Hang(this.character, t, this.climbing, this.sense);
    return true;
  }
  /** Stood at the edge with his back to the drop (`drop.stand`, `drop.yaw`): down over it, to hang by his hands. */
  hangDown(drop: Drop): boolean {
    const c = this.character;
    if (this.active || this.gettingUp > 0 || this.traverse || this.slide || this.perch || !this.sense || this.body.ground !== "ground") return false;
    const clip = hangClip(this.climbs());
    if (!clip || (this.crouched && !this.setCrouch(false))) return false;
    const { ledge } = drop, foot = ledge.edge.clone().addScaledVector(ledge.normal, ledge.dist);
    foot.y -= clip.height;
    ledge.rise = clip.height;
    const move = new TraversalMove(clip, foot, drop.yaw, ledge, c.clipLength(clip.name));
    if (!move.hangs) return false;
    this.move.heading = this.prevHeading = drop.yaw;
    this.climbBy(move);
    this.hauled = false;
    this.travStarted = true;
    move.down(this.cur);
    this.climbing = ledge;
    this.hang = new Hang(c, move, ledge, this.sense);
    this.matching = false;
    this.landing = 0;
    this.punch.cancel();
    return true;
  }
  /** Pull up, where there's room to stand. */
  hangUp(): boolean {
    if (!this.hang?.move.hanging || !this.hang.canClimb(this.character.params.height / 100, this.body.size.radius)) return false;
    this.hang.move.way = "up";
    this.hang.undo();
    this.hang = null;
    return true;
  }
  /** Let go: down it is. */
  hangOff(): void {
    if (!this.hang) return;
    const n = this.hang.ledge.normal, b = this.body;
    this.hang.undo();
    this.hang = this.traverse = this.climbing = null;
    this.cur.set(b.position.x + n.x * 0.1, b.position.y, b.position.z + n.z * 0.1);
    b.teleport(this.cur);
    this.move.vx = n.x * 0.4;
    this.move.vz = n.z * 0.4;
    this.wasHung = false;
    this.action = "fall";
    this.letGo(0.3);
  }

  /** up out of the water by its hands: the climb has the body from here */
  climbBy(move: TraversalMove): void {
    this.traverse = move;
    this.hauled = true;
    this.travStarted = false;
    this.action = "mantle";
    this.wall.clear();
    this.against.clear();
  }

  /** Put down somewhere else (or handed back by the physics): nothing's kept of where the feet were, what was walked into, or how they stood. */
  private moved(): void {
    this.ik.release();
    this.wall.clear();
    this.headRoom.clear();
    this.against.clear();
    this.own.reset();
    this.stance?.reset();
    this.held = 1;
    this.squaring = 0;
  }

  /** Sit down there (if he's free to). */
  sitDown(at: SeatAt): boolean {
    const b = this.body;
    if (this.perch || this.active || this.gettingUp > 0 || this.traverse || this.slide || this.swim.on || b.ground !== "ground" || !(this.character.clipLength(SEAT) > 0)) return false;
    this.setCrouch(false);
    this.punch.cancel();
    this.idleBreak = null; this.landing = this.landTimer = 0; this.landName = this.preLand = null;
    this.perch = new SeatMove(this.character, at, { x: b.position.x, y: b.position.y, z: b.position.z, heading: this.move.heading });
    this.perchClip = "";
    this.matching = false;
    return true;
  }
  /** Up off it, and straight off if he's `going`. */
  standUp(going = false): void { this.perch?.rise(going); }

  /** Back to where it started, standing still. */
  respawn(at: THREE.Vector3 = this.start, heading?: number): void {
    if (this.active) this.rag.follow(0);
    this.rag.undoOverlay();
    this.rag.resync();
    this.gettingUp = 0;
    this.getupMove = null;
    this.traverse = this.climbing = this.hang = null;
    this.wasHung = false;
    this.perch = null;
    this.propped = this.kept = null;
    this.slide = null;
    this.idleBreak = null;
    this.landing = this.landTimer = this.jumpTimer = 0;
    this.landName = null;
    this.preLand = null;
    this.jumpBuffer = 0;
    this.intent = { ...this.intent, x: 0, z: 0, jump: false };
    this.shove.set(0, 0);
    this.balance = 0;
    this.climb = 0;
    this.sinceGround = 0;
    this.reactLayer.undo();
    this.react = null;
    this.punch.cancel();
    this.punch.undo();
    this.aimPoint = null;
    this.swim.leave();
    this.action = "idle";
    this.body.teleport(at);
    // (stood up where you arrive: there's room there, whatever was overhead where you were)
    this.setCrouch(false);
    this.move.vx = this.move.vz = 0;
    this.move.leanFwd = this.move.leanSide = 0;
    if (heading !== undefined) this.move.heading = heading;
    this.prevHeading = this.move.heading;
    this.matching = false;
    this.prev.copy(at);
    this.cur.copy(at);
    this.smoothY = at.y;
    this.airTime = 0;
    this.moved();
    // arrive standing at ease (not shuffling the feet in from the idle's wide stance)
    this.stand.weight = 1;
  }

  /** One fixed physics step. */
  fixedStep(dt: number): void {
    const b = this.body, m = this.move, c = this.character;
    this.prevHeading = m.heading;
    this.rag.settings = this.reflexes;
    if (this.active) {
      // (the sample's get-ups may have loaded since the body went down)
      this.rag.getsUpFaceDown = this.getsUpFaceDown;
      this.rag.step(dt);
      this.intent.jump = false;
      if (this.sea) this.fallenIn(this.sea, dt);
      return;
    }
    this.hipsWere = NaN;
    this.gettingUp = Math.max(0, this.gettingUp - dt);
    let rootVel: { x: number; z: number } | null = null;
    if (this.getupMove) {
      const gm = this.getupMove;
      if (this.gettingUp <= 0 || this.action !== "getup") {
        this.getupMove = null;
      } else {
        const a0 = clipRoot(gm.clip, gm.t);
        gm.t += dt * gm.rate;
        const a1 = clipRoot(gm.clip, gm.t);
        const lx = (a1.x - a0.x) / dt, lz = (a1.z - a0.z) / dt, h = gm.heading;
        rootVel = { x: lx * Math.cos(h) + lz * Math.sin(h), z: -lx * Math.sin(h) + lz * Math.cos(h) };
      }
    }
    // a mantle, vault or hurdle: its clip moves the body (bent onto the ledge), not the controls
    if (this.traverse) {
      const at = new THREE.Vector3();
      this.prev.set(b.position.x, b.position.y, b.position.z);
      if (this.hang) { const { side, go } = this.hang.goAlong(dt, this.intent.x, this.intent.z); this.traverse.slide(side.x * go, side.z * go); }
      const going = this.traverse.step(dt, at);
      // carry on at the speed it finished at (a run over a wall keeps running), and through what's left
      // of this step: the move ends part of the way into one, and a runner all but stood still for it
      const v = going ? null : this.traverse.exitVelocity(new THREE.Vector3());
      if (v) at.addScaledVector(v, this.traverse.spare);
      b.teleport(at);
      this.cur.copy(at);
      if (v) {
        m.vx = v.x;
        m.vz = v.z;
        this.traverse = this.climbing = null;
        this.action = "idle";
      } else {
        m.vx = m.vz = 0;
      }
      this.intent.jump = false;
      this.jumpBuffer = 0;
      this.stepBody(dt);
      return;
    }
    // sat down: the seat has him
    if (this.perch) {
      const p = this.perch, going = p.step(dt);
      this.prev.set(b.position.x, b.position.y, b.position.z);
      this.cur.set(p.x, p.y, p.z);
      b.teleport(this.cur);
      m.heading = p.heading;
      m.vx = m.vz = 0;
      this.intent.jump = false;
      this.jumpBuffer = this.airTime = this.sinceGround = 0;
      if (!going) { this.perch = null; this.action = "idle"; }
      this.stepBody(dt);
      return;
    }
    // out of their depth: the water has the body, or it's on its way out (Swim.ts)
    if (this.sea) {
      this.prev.set(b.position.x, b.position.y, b.position.z);
      const wasIn = this.swim.on;
      if (this.crouched && this.swim.depth > 0.4 * c.params.height / 100) this.setCrouch(false);
      if (this.swim.step(dt, this.sea, this.intent, this.jumpBuffer > 0)) {
        this.cur.set(b.position.x, b.position.y, b.position.z);
        if (!wasIn) { this.slide = null; this.idleBreak = null; this.landing = this.landTimer = 0; this.landName = this.preLand = null; this.punch.cancel(); this.ik.release(); }
        this.matching = false;
        this.airTime = this.sinceGround = 0;
        this.gettingUp = 0;
        this.intent.jump = false;
        this.jumpBuffer = 0;
        this.stepBody(dt);
        return;
      }
    }
    this.gaits = gaitSpeeds(this.natural, this.tuning);
    // sliding: the slide moves the body (off an edge, it falls as anything would)
    if (this.slide && b.ground !== "ground") { this.slide = null; this.setCrouch(false); }
    if (this.slide) {
      this.slideStep(dt);
      this.prev.set(b.position.x, b.position.y, b.position.z);
      b.step(dt, m.vx, m.vz, 0, false);
      this.cur.set(b.position.x, b.position.y, b.position.z);
      for (const w of b.walls) {
        const into = m.vx * w.x + m.vz * w.z;
        if (into < 0 && this.slide) this.slide.v = Math.max(0, this.slide.v + into);
      }
      this.matching = false;
      this.intent.jump = false;
      this.jumpBuffer = 0;
      this.stepBody(dt);
      return;
    }
    const grounded = b.ground === "ground";
    this.sinceGround = grounded ? 0 : this.sinceGround + dt;
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    this.landTimer = Math.max(0, this.landTimer - dt);
    this.landing = Math.max(0, this.landing - dt);
    this.jumpTimer = Math.max(0, this.jumpTimer - dt);

    // what speed is asked for: going up (slopes, stairs) is slower, down a little quicker
    this.balance = Math.max(0, this.balance - 0.15 * dt);
    const amount = this.gettingUp > 0 || this.reeling ? 0 : Math.min(1, Math.hypot(this.intent.x, this.intent.z));
    const mode = this.intent.mode;
    {
      // (only while the feet are placed: without that the shorter stride would slide them)
      const plain = !this.footIK || this.crouched || !!this.intent.aim || mode === "dash";
      const want = plain ? 1 : mode === "sprint" ? STRIDE.run : STRIDE.walk;
      this.strideK += (want - this.strideK) * (1 - Math.exp(-dt / 0.35));
    }
    // running stands you up from a crouch (if there's room)
    if (this.crouched && mode === "sprint" && amount > 0.1) this.setCrouch(false);
    let speed = wantedSpeed(amount, mode, this.gaits, { mass: c.mass, weight: c.params.weight });
    // flat out: the sample's sprint, at its own pace (only by motion matching, which has its clips)
    if (mode === "dash" && amount > 0.1 && !this.crouched && this.motionMatching && this.matcher) {
      const v = c.speedOf(SPRINT_LOOP);
      if (v > 0) speed = Math.max(speed, v * amount * (1 - 0.1 * Math.max(0, c.params.weight)));
    }
    if (this.crouched) speed = Math.min(speed, amount * this.crouchSpeed);
    if (grounded) speed *= this.climb > 0 ? 1 / (1 + 0.6 * this.climb) : 1 + Math.min(0.1, -this.climb * 0.2);
    if (this.landTimer > 0) speed *= 0.35;
    // wading: no running once it's over the knees, and the legs dragged (the matcher's clips by `matchScale`)
    const wade = this.sea ? this.swim.wade : 1;
    if (wade < 0.99) {
      speed = Math.min(speed, THREE.MathUtils.lerp(speed, this.gaits.walk * amount, THREE.MathUtils.smoothstep(1 - wade, 0.01, 0.14)));
      if (!this.matching) speed *= wade * wade;
    }
    // punching, you can only shuffle (both feet stay under you)
    if (this.punch.busy) speed = Math.min(speed, 0.6 * this.gaits.walk);
    this.wantSpeed = speed;
    let wx = amount > 0 ? (this.intent.x / amount) * speed : 0;
    let wz = amount > 0 ? (this.intent.z / amount) * speed : 0;
    // a wall in the way: stop at it, or go along it, rather than walk on the spot against it
    const at = this.against;
    if (grounded) { at.steer(wx, wz); wx = at.x; wz = at.z; } else at.clear();

    // on the ground with nothing else going on, the matcher moves the body (by its clips' own motion)
    const mm = this.matcher;
    // aiming: the strafing set (facing the aim, moving any way); in the style chosen
    const aiming = (!!this.intent.aim || !!this.intent.face) && this.intent.aimYaw !== undefined;
    const stanceDb = this.dbFor(this.crouched, aiming);
    // just landed: the landing clip plays through first (its own motion carrying the body on)
    const landDb = this.landing > 0 && this.jumps && this.landName ? this.jumps.db : null;
    // standing still a while: now and then one of the sample's idle fidgets (weight shifts, a look
    // round, a stretch), till the controls move you again
    const standing = grounded && !aiming && !landDb && Math.hypot(wx, wz) < 0.05 && Math.hypot(m.vx, m.vz) < 0.15 * c.scale && this.gettingUp <= 0;
    const quiet = standing && !this.punch.busy;
    this.stillTime = quiet ? this.stillTime + dt : 0;
    if (this.idleBreak) {
      this.idleBreak.t += dt;
      // (a punch thrown standing at ease is thrown from there: the feet don't glide apart into the runner's stand under it)
      if ((!quiet && !(standing && this.idleBreak.end === Infinity)) || (this.crouched && this.idleBreak.end === Infinity) || this.idleBreak.t > this.idleBreak.end) this.idleBreak = null;
    }
    // stopped for a moment: the weight comes off the front foot and they stand at ease, feet side by side
    // (the sample's Neutral stand is a runner's, one foot forward and the arms held off, as if still mid-stride)
    if (this.phoneOut && this.idleBreak && this.idleBreak.end !== Infinity) this.idleBreak = null;
    if (!this.idleBreak && quiet && !this.crouched && this.stillTime > AT_EASE.after && (this.matching || this.eased) && c.clipLength(AT_EASE.clip) > 0) this.idleBreak = { name: AT_EASE.clip, t: 0, end: Infinity };
    this.eased = this.idleBreak !== null;
    const still = quiet && (this.idleBreak ? this.idleBreak.end === Infinity : this.matching);
    // (not with a foot in the air: it's put down first)
    if (still && this.stillTime > this.nextBreak && !this.bearing?.doing && this.phoneFor <= 0 && !this.phoneOut && (this.stance?.stepping ?? -1) < 0) {
      // (a fidget, something with the hands, their phone: which and how soon is who they are)
      const act = this.idles.next({ has: n => c.clipLength(n) > 0, easy: !!this.idleBreak, crouched: this.crouched, hands: !!this.bearing && !this.fromEyes && !this.inWater, phone: !this.fromEyes && !this.inWater });
      if (act?.kind === "hands" && this.bearing) {
        // (the headdress put straight, a look at the watch, hands behind the back a while)
        const straight = covered(c), all = this.bearing.habit.stand.filter(w => w !== "headdress" || straight), what = all[Math.floor(Math.random() * all.length)]!;
        this.bearing.hands(what, what === "headdress" ? 2.6 : what === "watch" ? 2.4 : 6 + Math.random() * 8);
      } else if (act?.kind === "phone") this.phoneFor = act.secs;
      else if (act?.kind === "clip") this.idleBreak = { name: act.name, t: 0, end: c.clipLength(act.name) - 0.45 };
      this.nextBreak = this.idles.wait() + (act?.kind === "phone" ? act.secs : 0);
      this.stillTime = AT_EASE.after;
    }
    const matching = !!mm && !!stanceDb && this.motionMatching && grounded && !this.punch.busy && !this.idleBreak
      && this.landTimer <= 0 && this.gettingUp <= 0 && this.jumpBuffer <= 0 && this.action !== "jump";
    if (matching && mm && stanceDb) {
      if (landDb && mm.db !== landDb) {
        mm.db = landDb;
        mm.reset(b.position.x, b.position.z, m.heading, m.vx, m.vz, this.landName!, this.jumps!.touchdown.get(this.landName!) ?? 0);
        mm.keep(this.landing + 0.1);
      } else if (!this.matching) {
        mm.db = stanceDb;
        mm.reset(b.position.x, b.position.z, m.heading, m.vx, m.vz, this.matchStart());
      } else if (!landDb && mm.db !== stanceDb) {
        // still: go down into the crouch, or stand up from it, as the sample does (after a landing,
        // on from wherever the landing got to)
        const swap = this.dbCrouched !== this.crouched;
        const still = Math.hypot(m.vx, m.vz) < 0.4 * this.matchScale && Math.hypot(wx, wz) < 0.3;
        mm.use(stanceDb, swap && still ? (this.crouched ? CROUCH_DOWN : CROUCH_UP) : undefined, 0.9);
        this.landName = null;
      }
      this.dbCrouched = this.crouched;
      const asked = Math.hypot(wx, wz);
      // (letting go: keep facing the way you are, and let a turn under way settle, not swing back;
      // aiming, always face the aim)
      const yaw = aiming ? this.intent.aimYaw! : asked > 0.05 ? Math.atan2(wx, wz) : m.heading;
      // the clips' own paces for a walk and a run (so a full walk or run is exactly the loop's speed)
      const k = asked > 1e-4 ? this.matchSpeed(asked) / asked : 0;
      mm.step(dt * wade, { x: b.position.x, z: b.position.z, yaw: m.heading }, { vx: wx * k, vz: wz * k, yaw }, this.matchScale, this.rootStep);
      // (running in, the water stops the run before the clips have)
      const most = wade < 0.99 ? 0.5 + 6 * ((wade - 0.58) / 0.42) ** 2 : Infinity, k2 = Math.min(1, most / Math.max(1e-3, Math.hypot(this.rootStep.dx, this.rootStep.dz) / dt));
      m.vx = (this.rootStep.dx / dt) * k2;
      m.vz = (this.rootStep.dz / dt) * k2;
      m.heading = Math.atan2(Math.sin(m.heading + this.rootStep.dyaw), Math.cos(m.heading + this.rootStep.dyaw));
      // the clips lean as a body does: no extra lean on top (except the sample's lean poses into
      // turns, laid over the run and sprint loops: see animate)
      this.turnRate = this.rootStep.dyaw / dt;
      m.leanFwd *= Math.exp(-dt / 0.1);
      m.leanSide *= Math.exp(-dt / 0.1);
    }
    if (!matching) { this.landing = 0; this.landName = null; }
    this.matching = matching;
    if (rootVel) {
      // getting up on the move: the clip's own feet carry the body (and it hands over at that speed)
      m.vx = rootVel.x * c.scale;
      m.vz = rootVel.z * c.scale;
    }
    const acc = matching || rootVel ? { ax: 0, az: 0 } : moveStep(m, wx, wz, dt, { mass: c.mass, weight: c.params.weight }, this.gaits, grounded || this.sinceGround < COYOTE, this.tuning);
    // punching someone: square up to them, and step in if they're just out of reach
    if (this.punch.busy && this.aimPoint) {
      const want = Math.atan2(this.aimPoint.x - b.position.x, this.aimPoint.z - b.position.z);
      const d = Math.atan2(Math.sin(want - m.heading), Math.cos(want - m.heading));
      m.heading += Math.sign(d) * Math.min(Math.abs(d), 12 * dt);
      const gap = Math.hypot(this.aimPoint.x - b.position.x, this.aimPoint.z - b.position.z) - this.punchRange;
      if (gap > 0 && this.punch.ext < 0.9) {
        // a step in: up to 3 m/s, just enough to close the gap
        const v = Math.min(3, gap / 0.12);
        m.vx = Math.sin(want) * v;
        m.vz = Math.cos(want) * v;
      }
    }
    if (!matching) leanStep(m, acc.ax, acc.az, dt, this.gaits, this.world.gravity, this.tuning);

    // jumping at something you can climb: climb it instead; running into something low you can get
    // over (waist high or so): over it without a jump
    // (looked for a few times a second while running, so the run-up is the clip's own)
    this.autoLook -= dt;
    const auto = this.mantle.auto && !this.crouched && this.autoLook <= 0 && Math.hypot(this.intent.x, this.intent.z) > 0.5 && Math.hypot(m.vx, m.vz) > 2 * c.scale;
    if (auto) this.autoLook = 0.07;
    if (grounded && this.gettingUp <= 0 && (this.jumpBuffer > 0 || auto) && this.tryTraverse(this.jumpBuffer > 0 ? Infinity : 1.3 * c.scale)) {
      // the climb starts from here, and with this step: left standing for it, a man running at a wall
      // stopped dead for a frame and went on (his hips checked and thrown on again, 5 m/s each way)
      this.prev.set(b.position.x, b.position.y, b.position.z);
      this.traverse!.step(dt, this.cur);
      b.teleport(this.cur);
      m.vx = m.vz = 0;
      this.intent.jump = false;
      this.stepBody(dt);
      return;
    }
    // jumping from a crouch: stand up first
    if (this.jumpBuffer > 0 && this.crouched && !this.setCrouch(false)) this.jumpBuffer = 0;
    const canJump = this.jumpBuffer > 0 && this.sinceGround < COYOTE && this.jumpTimer <= 0 && this.landTimer < 0.1 && this.gettingUp <= 0;
    const jump = canJump ? jumpSpeed(c.mass, this.world.gravity, this.tuning) : 0;
    this.prev.set(b.position.x, b.position.y, b.position.z);
    // coyote time: a jump just after running off an edge still counts
    // a blow's shove carries the body on top of where you're going, dying away (the legs absorb it)
    if (this.kept && grounded) {
      const k = this.kept, q = b.position;
      if ("x" in k) { const dx = k.x - q.x, dz = k.z - q.z, d = Math.hypot(dx, dz), v = d < 1e-3 ? 0 : Math.min(0.7, d / 0.2) / d; m.vx = dx * v + (k.vx ?? 0); m.vz = dz * v + (k.vz ?? 0); }
      else {
        const out = THREE.MathUtils.clamp((k.d - (q.x * k.nx + q.z * k.nz)) / 0.15, -0.8, 0.8);
        let go = m.vz * k.nx - m.vx * k.nz;
        if (go * k.stop > 0) go = 0;
        m.vx = k.nx * out - k.nz * go; m.vz = k.nz * out + k.nx * go;
      }
    }
    const askX = m.vx + this.shove.x + at.feelX, askZ = m.vz + this.shove.y + at.feelZ;
    const jumped = b.step(dt, askX, askZ, jump, this.sinceGround > 0);
    at.touched(b.walls, askX, askZ, dt);
    // (what stops the body stops where the controls would have taken it: see Matcher.blocked)
    if (matching && mm) for (let i = 0; i < b.walls.length; i++) { const w = b.walls[i]!; if (!w.loose) mm.blocked(b.position.x, b.position.z, w.x, w.z); }
    const sv = this.shove.length();
    if (sv > 0) this.shove.multiplyScalar(Math.max(0, sv - SHOVE_STOP * dt) / sv);
    if (jumped) { this.jumpBuffer = 0; this.jumpTimer = 0.25; this.sinceGround = COYOTE; }
    this.cur.set(b.position.x, b.position.y, b.position.z);

    // running into a wall or a person takes away the speed going into them (you slide along)
    const going = Math.hypot(m.vx, m.vz);
    // (which way the stride goes: the way they'd be going, wall or no wall. Read off what's left of the pace once a
    // wall has stopped them, it was the wall's own direction, and the legs, no longer shortened along their stride,
    // were thrown back out to the clip's full reach)
    if (going > 0.05) { this.wayX = m.vx / going; this.wayZ = m.vz / going; }
    for (const w of b.walls) {
      const into = m.vx * w.x + m.vz * w.z;
      if (into < 0) { m.vx -= into * w.x; m.vz -= into * w.z; }
    }
    // (and the steps are only as long as the way made, not the clip's: feet that stride against a wall skid)
    const made = going > 0.3 ? Math.min(1, Math.hypot(m.vx, m.vz) / going) : 1;
    this.held += (made - this.held) * (1 - Math.exp(-dt / (made < this.held ? 0.09 : 0.15)));
    // how steeply we're climbing (rise over run, smoothed): stairs and slopes alike
    const run = Math.hypot(this.cur.x - this.prev.x, this.cur.z - this.prev.z);
    if (b.ground === "ground" && run > 1e-3) {
      const grade = THREE.MathUtils.clamp((this.cur.y - this.prev.y) / run, -1.5, 1.5);
      this.climb += (grade - this.climb) * (1 - Math.exp(-dt / 0.3));
    } else if (b.ground === "ground") this.climb *= Math.exp(-dt / 0.3);
    if (b.landed) {
      this.lastLanding = b.landingSpeed;
      const v = b.landingSpeed;
      if (this.jumps && v > 1.5 && (this.airTime > 0.15 || this.action === "jump" || this.action === "fall")) {
        // the sample's landing for this pace, light or heavy, from the foot that's lower
        const heavy = v > HEAVY_LANDING;
        this.landName = this.preLand ?? landingClip(this.jumps, Math.hypot(m.vx, m.vz) / Math.max(0.1, c.scale), heavy, this.lowerFoot(), this.jumpWay, v > ROLL_LANDING);
        this.preLand = null;
        this.landing = /_Land_(Roll|Stumble)_/.test(this.landName) ? 1.5 : heavy ? 0.9 : 0.45;
        this.landTimer = 0;
        this.action = "land";
      } else if (v > HARD_LANDING) {
        this.landTimer = Math.min(0.6, 0.12 + (v - HARD_LANDING) * 0.08);
      }
    }
    this.airTime = b.ground === "air" ? this.airTime + dt : 0;
    this.intent.jump = false;
    if (jumped) this.jumpStarted();
    // falling too fast to land on your feet: the body takes over
    // (unless there's deep water under it, and it isn't from so high that nobody could: then it's feet first)
    if (b.ground === "air" && b.velocity.y < -this.reflexes.fallSpeed && !(b.velocity.y > -FEET_FIRST && this.overWater())) { this.goPhysical("air"); return; }
    // the body follows the animation; a big enough knock and its reflexes take over
    this.stepBody(dt);
  }

  /** is there water deep enough to drop into below? */
  private overWater(): boolean {
    const p = this.body.position;
    return !!this.sea && this.swim.overDeep(this.sea, p);
  }

  /** The body's gone limp, or it's falling: into the water? */
  private fallenIn(sea: Sea, dt: number): void {
    const a = this.active;
    if (!a) return;
    const hips = a.ragdoll.where("pelvis", FOOT_A), level = sea.level(hips.x, hips.z), was = this.hipsWere, vy = was === was ? (hips.y - was) / dt : 0;
    this.hipsWere = hips.y;
    if (was > level && hips.y <= level && vy < -1.5) this.onSplash?.(hips.x, hips.z, THREE.MathUtils.clamp(-vy / 9, 0.2, 1));
    if (this.swim.floats(sea, hips)) this.floatUp(THREE.MathUtils.clamp(vy, -9, 2));
  }

  /** how far the ground is below the feet (m; far when nothing's there) */
  private dropBelow(): number {
    if (!this.sense) return 0;
    const p = this.body.position;
    const from = DROP_FROM.set(p.x, p.y + 0.1, p.z);
    const hit = this.sense(from, DOWN, 30);
    return hit ? hit.distance - 0.1 : 30;
  }

  /** how fast this body crouch-walks (its clip's pace, or about half a walk) */
  get crouchSpeed(): number {
    const c = this.character;
    return c.clipLength(UE_CROUCH.walk) > 0 ? c.speedOf(UE_CROUCH.walk) || 1 : 0.55 * this.gaits.walk;
  }

  /** Something to climb in front? Then start climbing it (true). */
  private tryTraverse(maxRise = Infinity): boolean {
    if (!this.sense) return false;
    const c = this.character, b = this.body, m = this.move;
    this.travClips ??= traversalClips(c, c.clipNames);
    if (!this.travClips.length) return false;
    const fwd = new THREE.Vector3(Math.sin(m.heading), 0, Math.cos(m.heading));
    const foot = new THREE.Vector3(b.position.x, b.position.y, b.position.z);
    const H = c.params.height / 100;
    // the faster you're going, the further ahead a wall can be (the clip runs up to it)
    const speed = Math.hypot(m.vx, m.vz);
    let ledge = findLedge(this.sense, foot, fwd, H, b.size.radius, this.mantle, 0.5, 0.6 + Math.min(1.8, speed * 0.6));
    // (asked for, stopped at something or going along it: he's turned the way he can go, not the way he's being sent,
    // so what he's pushed at is what's meant. Looked for only where he faced, the button did nothing but a hop)
    const at = this.against.face, want = Math.hypot(this.intent.x, this.intent.z);
    if (!ledge && maxRise === Infinity && at && want > 0.3 && -(at.x * this.intent.x + at.z * this.intent.z) > 0.35 * want && -(at.x * fwd.x + at.z * fwd.z) < 0.985)
      ledge = findLedge(this.sense, foot, fwd.set(-at.x, 0, -at.z), H, b.size.radius, this.mantle, 0.5, 0.6);
    if (!ledge || ledge.rise > maxRise || this.offLimits(ledge)) return false;
    // The climb goes square on to the wall, not the way you came at it: coming at an angle, look
    // again that way, so what's climbed is what was checked (not the corner beside it).
    if (ledge.normal.x * fwd.x + ledge.normal.z * fwd.z > -0.985) {
      const square = new THREE.Vector3(-ledge.normal.x, 0, -ledge.normal.z);
      ledge = findLedge(this.sense, foot, square, H, b.size.radius, this.mantle, 0.5, ledge.dist + 0.3);
      if (!ledge || ledge.rise > maxRise || this.offLimits(ledge)) return false;
    }
    const clip = pickTraversal(this.travClips, ledge, speed, this.gaits.walk, this.lowerFoot(), this.lastTraversal);
    if (!clip) return false;
    if (this.crouched && !this.setCrouch(false)) return false;
    // face the wall square on (the body drawn turning to it as the move sets off: come at along the wall, it was a
    // quarter turn between one frame and the next)
    const was = m.heading;
    m.heading = Math.atan2(-ledge.normal.x, -ledge.normal.z);
    this.squaring += Math.atan2(Math.sin(was - m.heading), Math.cos(was - m.heading));
    this.squared = 0;
    this.prevHeading = m.heading;
    this.hauled = false;
    this.climbing = ledge;
    this.traverse = new TraversalMove(clip, foot, m.heading, ledge, c.clipLength(clip.name));
    this.lastTraversal = clip.name;
    this.travStarted = false;
    this.action = "mantle";
    this.jumpBuffer = 0;
    // (the matcher starts afresh when the move is over; a landing under way is cut short)
    this.matching = false;
    this.landing = 0;
    this.landName = null;
    this.idleBreak = null;
    this.punch.cancel();
    // (over it, or on top of it, it isn't in his way: remembered, he stood at it again for eight frames where he landed)
    this.wall.clear();
    this.against.clear();
    return true;
  }

  /** Is that top, or where it'd set him down, something he doesn't climb? */
  private offLimits(l: Ledge): boolean {
    const no = this.unclimbed;
    return !!no && (no(l.edge.x - l.normal.x * 0.12, l.edge.z - l.normal.z * 0.12, l.edge.y) || no(l.land.x, l.land.z, l.land.y));
  }

  private jumpStarted(): void {
    this.action = "jump";
    this.sinceJump = 0;
    const c = this.character;
    if (this.jumps) {
      // the sample's take-off for this pace, pushing off from the foot that's down
      // (aiming, the way you're moving: the sample's jumps backwards and to each side)
      const m = this.move, v = Math.hypot(m.vx, m.vz);
      this.jumpWay = "F";
      if ((this.intent.aim || this.intent.face) && v > 0.6 * c.scale) {
        const a = Math.atan2(m.vx, m.vz) - m.heading, fwd = Math.cos(a), left = Math.sin(a);
        this.jumpWay = fwd > 0.7 ? "F" : fwd < -0.7 ? "B" : left > 0 ? "LL" : "RL";
      }
      const t = takeOff(this.jumps, v / Math.max(0.1, c.scale), this.lowerFoot(), this.jumpWay);
      c.play(t.name, 0.12, 1, t.from);
      this.airStart = t.name;
    }
  }

  /**
   * The feet let go of the ground at once: held to it as the body left (or dropped for the first one
   * past an edge), the legs were pulled out straight after it and a thigh spun half round in a frame.
   * They go on from how they were drawn, into the clip, over `secs`.
   */
  private letGo(secs: number): void {
    this.legs.start(secs);
    this.ik.release();
    this.ikWeight = 0;
  }

  /** the foot that's lower now (0 left, 1 right) */
  private lowerFoot(): 0 | 1 {
    const l = this.character.bone("foot_l"), r = this.character.bone("foot_r");
    if (!l || !r) return 0;
    return l.getWorldPosition(FOOT_A).y <= r.getWorldPosition(FOOT_B).y ? 0 : 1;
  }

  /**
   * Draw this frame: `alpha` is how far between the last two physics steps we are (0 … 1), `dt` the
   * frame's time, `ground` finds the floor under a point (for the feet).
   */
  frame(dt: number, alpha: number, ground: GroundProbe): void {
    const c = this.character, b = this.body, m = this.move;
    this.probe = ground;
    this.rag.ground = ground;
    if (this.active) {
      // the physics has the body: the bones follow it, the camera follows the hips
      const a = this.active;
      // the root (which the camera follows) where the feet would be under the hips: the floor when
      // lying there, under the body while it's in the air. First, so the bones are posed from it.
      // Both are drawn between the last two physics steps, so the fall moves smoothly on screen.
      this.faces?.rest();
      const pelvisY = a.ragdoll.drawnAt("pelvis", alpha, new THREE.Vector3()).y;
      a.spot(c.root.position, alpha);
      c.root.position.y = Math.max(c.root.position.y, pelvisY - a.standHeight);
      c.root.updateMatrixWorld(true);
      a.pose(alpha);
      // (his robe falls with him)
      c.elapse(dt);
      this.action = "physical";
      if (a.recovered) this.handBack(false);
      else if (a.resting || a.age > 12) this.handBack(true);
      return;
    }
    const x = this.prev.x + (this.cur.x - this.prev.x) * alpha;
    const z = this.prev.z + (this.cur.z - this.prev.z) * alpha;
    const y = this.prev.y + (this.cur.y - this.prev.y) * alpha;
    // steps up and down are sudden for the capsule: ease the body over them (but not on touching down
    // from the air, where easing would leave the feet hanging above the ground for a moment)
    const stepping = b.ground === "ground" && this.drawnGround && !this.traverse && Math.abs(y - this.smoothY) < 0.5;
    // (a lift's floor carries you with it: only steps are eased)
    if (stepping) this.smoothY += b.carried * dt;
    if (stepping) this.smoothY += (y - this.smoothY) * (1 - Math.exp(-dt / (y < this.smoothY ? 0.045 : 0.07)));
    else this.smoothY = y;
    // off the ground (a jump, a step off an edge): the feet let go of it at once
    if (!this.drawnAir && b.ground === "air") this.letGo(this.action === "jump" ? 0.16 : 0.22);
    this.drawnAir = b.ground === "air";
    this.drawnGround = b.ground === "ground";
    c.root.position.set(x, this.smoothY, z);
    const turn = Math.atan2(Math.sin(m.heading - this.prevHeading), Math.cos(m.heading - this.prevHeading));
    let square = 0;
    if (this.squaring !== 0) {
      const t = (this.squared += dt) / SQUARING;
      if (t >= 1) this.squaring = 0; else square = this.squaring * (1 - t * t * (3 - 2 * t));
    }
    c.root.rotation.set(0, this.prevHeading + turn * alpha + square, 0);
    this.alpha = alpha;
    // leaning into a turn tips the whole body over the feet; leaning into speeding up or slowing
    // down bends at the hips (below, after the animation), so the feet stay where they are
    if (this.propped) this.propRail = this.propped.kind === "rail";
    this.propK += ((this.propped ? 1 : 0) - this.propK) * (1 - Math.exp(-dt / 0.22));
    if (this.perch) this.sat += ((this.perch.state === "up" ? 0 : this.perch.sat ? 1 : 0) - this.sat) * (1 - Math.exp(-dt / 0.35));
    c.body.rotation.set(this.propK > 0.002 ? (this.propRail ? 0.07 : -0.1) * this.propK : 0, 0, -m.leanSide);

    this.hang?.undo();
    this.animate(dt);
    this.rag.undoOverlay();
    this.reactLayer.undo();
    this.sip?.undo();
    this.greets?.undo();
    this.spring?.undo();
    this.ik.undo();
    this.clamp.undo();
    this.punch.undo();
    this.lap?.undo(); this.floorSit?.undo(); this.chair?.undo();
    c.update(dt);
    // walking, a little straighter than the sample's walk (it stoops): eased, so a stop or a run
    // brings it back gently
    const straight = this.matching && !this.crouched && !this.intent.aim && b.ground === "ground" ? uprightFor(Math.hypot(m.vx, m.vz), c.scale) : 0;
    this.upright += (straight - this.upright) * (1 - Math.exp(-dt / 0.25));
    this.leanHips(m.leanFwd - this.upright);
    // crouched with no crouch clips: the standing ones, bent down at the knees and hips
    const crouchClip = c.clipLength(UE_CROUCH.idle) > 0;
    this.crouchK += ((this.crouched && !crouchClip ? 1 : 0) - this.crouchK) * (1 - Math.exp(-dt / 0.12));
    if (this.crouchK > 0.01) this.crouchPose.apply(c, this.crouchK);
    // standing still: a relaxed stance over the idle clip (not while squaring up to fight; the
    // Unreal sample's idle already stands like a person)
    const standing = this.action === "idle" && !this.usingUnreal && b.ground === "ground" && !this.punch.busy && this.punch.guard <= 0 && !this.react
      ? 1 - THREE.MathUtils.clamp(Math.hypot(m.vx, m.vz) / 0.3, 0, 1) : 0;
    this.stand.apply(standing, dt);
    // (and over the sample's, his own way of standing: on one leg, the arms hanging)
    const atRest = this.stillTime > 0.2 && !this.crouched && !this.react && STANDS.test(c.playing) ? 1 : 0;
    if (atRest || this.stance?.showing) {
      this.grounded[0] = this.ik.standing(0); this.grounded[1] = this.ik.standing(1);
      (this.stance ??= new StanceLayer(c, PLAYER_STANCE)).apply(dt, atRest, this.override || this.spring?.active ? 0 : 1, c.root.rotation.y, this.grounded);
    }

    // the hands, under whatever else has them (a fist, a phone, their bearing's own): easy, open in the air and
    // climbing, flat to swim with; never the clips' own, a stiff half fist
    {
      const dry = this.sea ? 1 - this.swim.shown : 1, out = b.ground === "air" || this.traverse || this.slide ? 1 : 0;
      this.handsOpen += (out - this.handsOpen) * (1 - Math.exp(-dt / 0.12));
      const hands = handsOf(c);
      for (const i of [0, 1] as const) { hands.pose(i, "rest", 1); hands.pose(i, "open", this.handsOpen, 0, 1.6); hands.pose(i, "paddle", 1 - dry); }
    }

    // the punch: arms over the animation; at full stretch, see what the fist hit
    const fwd = new THREE.Vector3(Math.sin(m.heading), 0, Math.cos(m.heading));
    if (this.punch.busy || this.punch.guard > 0) {
      this.aimPoint = this.punch.busy && this.aim ? this.aim(c.root.position, fwd, this.punch.reach(c)) : null;
    }
    this.punch.eyes = this.fromEyes;
    this.punch.ready = this.blocking;
    this.punch.short = !!this.aimPoint && Math.hypot(this.aimPoint.x - b.position.x, this.aimPoint.z - b.position.z) - this.punchRange > 0.06;
    const landed = this.punch.update(dt);
    // a punch starting (or the next in a combo) blends in from wherever the arms are going
    if (this.punch.starts !== this.punchStarts) { this.punchStarts = this.punch.starts; this.smooth.start(0.16); }
    // standing still, the whole body throws it; moving, only the upper body
    const still = 1 - THREE.MathUtils.clamp(Math.hypot(m.vx, m.vz) / Math.max(0.3, 0.6 * this.gaits.walk), 0, 1);
    this.punch.apply(c, this.aimPoint, still);
    // a blow taken standing: its clip over everything (the legs half: the feet stay planted)
    const r = this.react;
    if (r) {
      r.t += dt * r.rate;
      const len = r.pose.duration;
      const w = r.weight * Math.min(1, r.t / 0.06) * THREE.MathUtils.clamp((len * 0.85 - r.t) / 0.25, 0, 1);
      this.reactLayer.apply(c.boneMap, r.pose, r.t, w, w * 0.5);
      if (r.t >= len * 0.85) this.react = null;
    }
    // a knock still rocking the upper body
    this.spring?.apply(dt);
    // turning at a run or sprint: the sample's lean poses, by how hard the body is turning
    {
      const v = Math.hypot(this.move.vx, this.move.vz);
      const moving = this.matching && !this.intent.aim && b.ground === "ground" && v > 0.6 * this.gaits.sprint;
      // sideways pull of the turn (speed × turn rate), as a share of what tips a runner fully over
      const want = moving ? THREE.MathUtils.clamp((v * this.turnRate) / (0.55 * this.world.gravity), -1, 1) : 0;
      // (from still, as a body goes over: at full speed from the first frame, his head was kicked into every turn)
      const w = 13, j = this.lean - want, g = this.leanV + j * w, k = Math.exp(-w * dt);
      this.lean = want + (j + g * dt) * k; this.leanV = (this.leanV - g * w * dt) * k;
      const pl = (this.poseLayer ??= new PoseLayer(c));
      // (the run's poses, or the sprint's, are quite unlike: from the one to the other over a moment. Changed over
      // with the clip, that goes back and forth in a turn, head and hands went 20 cm between one frame and the next)
      const to = /Sprint/.test(this.matcher?.clipName ?? "") ? 1 : 0;
      this.sprintLean = Math.abs(this.lean) < 0.01 ? to : this.sprintLean + (to - this.sprintLean) * (1 - Math.exp(-dt / 0.12));
      const flat = this.sprintLean, left = this.lean > 0, much = Math.abs(this.lean);
      if (flat < 0.995) pl.lay("M_Neutral_Run_Lean_Pose_Base", left ? "M_Neutral_Run_Lean_Pose_Left" : "M_Neutral_Run_Lean_Pose_Right", much * (1 - flat));
      if (flat > 0.005) pl.lay("M_Neutral_Sprint_Pose_Lean_base", left ? "M_Neutral_Sprint_Pose_Lean_L_hold" : "M_Neutral_Sprint_Pose_Lean_R_hold", much * flat);
    }
    // and their own bearing over all that: looking where you look
    {
      const v = Math.hypot(m.vx, m.vz), bear = (this.bearing ??= new Bearing(c));
      const free = !this.intent.aim && !this.punch.busy && this.punch.guard <= 0 && !this.react && !this.inWater && !this.traverse && !this.slide && this.action !== "getup" && b.ground !== "air";
      const round = this.fromEyes || this.intent.aimYaw === undefined ? 0 : Math.atan2(Math.sin(this.intent.aimYaw - c.root.rotation.y), Math.cos(this.intent.aimYaw - c.root.rotation.y));
      // (less the faster they go: a runner watches where they're running)
      const much = this.fromEyes ? 0 : 1 - 0.75 * THREE.MathUtils.smoothstep(v / c.scale, 1, 5.5);
      bear.winded = this.winded;
      // (his own way of walking and running, first)
      const now = this.gaitNow;
      now.yaw = c.root.rotation.y; now.v = v; now.on = free && this.matching && !this.crouched ? 1 : 0; now.arms = this.override || bear.doing ? 0 : 1; now.stride = this.strideK;
      this.own.pose(dt, now);
      if (this.notice && !this.fromEyes && !this.phoneOut && Math.abs(round) < 0.35) bear.look(this.notice, much * 0.8, c.root.rotation.y);
      else bear.turnTo(round, this.aimPitch * 0.7, much * 0.9);
      // their phone out to read, standing about: put away the moment they move or anything happens
      // (held as everybody's is: the hand's the bearing's)
      if (this.phoneFor > 0 && (v > 0.3 || !free || this.phoneOut || this.crouched || this.fromEyes || this.active || (this.phoneFor -= dt) <= 0)) this.phoneFor = 0;
      if (this.propped && !this.propRail && !this.fromEyes) { if (!bear.doing || bear.doing === "fold") bear.hands("fold", 0.8); else bear.drop(); }
      else if (this.phoneFor > 0) { if (!bear.doing || bear.doing === "phone") bear.hands("phone", 0.8); else bear.drop(); }
      else if (bear.doing === "phone") bear.drop();
      if (bear.doing && (v > 0.3 || !free || this.phoneOut || this.crouched || this.fromEyes)) bear.drop();
      bear.apply(dt, { yaw: c.root.rotation.y, v, turn: this.matching ? this.turnRate : 0, on: free ? 1 : 0, arms: !free || !!this.override, stood: this.stance?.weight ?? 0 });
      if (this.propped && this.propRail) { const g = this.manners; if (g.doing === "rail") g.keepOn(1); else if (!g.busy) g.start("rail", 1.5, undefined, this.propped.high); } else if (this.greets?.doing === "rail") this.greets.drop();
      // (on a cushion on the ground: his legs folded)
      const low = this.perch?.seat.low;
      if (this.perch && !this.chair) this.chair = new ChairSit(c, 1);
      if (this.chair) { this.chair.apply(dt, !!this.perch, !!this.perch && low === undefined && this.perch.state !== "up", c.root.position.y, c.root.rotation.y, low !== undefined); if (!this.perch && this.chair.over) this.chair = null; }
      if (low !== undefined && !this.floorSit) this.floorSit = new FloorSit(c, "crossed");
      if (this.floorSit) {
        if (this.perch && low !== undefined) { this.floorAt = this.perch.seat.y; this.lowBy = low; this.legsBy = this.perch.seat.legs ?? 0; }
        this.floorSit.apply(dt, low !== undefined && this.perch!.state !== "up" && this.sat > 0.25, this.floorAt + this.lowBy, this.floorAt + this.legsBy + 0.02, c.root.rotation.y);
        if (this.floorSit.weight <= 0 && !this.perch) this.floorSit = null;
      }
      // (on a bench: his hands down on his thighs)
      if (this.perch && low === undefined && !this.lap) this.lap = new LapHands(c);
      if (this.lap) {
        this.lap.apply(dt, !!this.perch && low === undefined && this.perch.state !== "up" && this.sat > 0.6 && !bear.doing && !this.phoneOut, c.root.rotation.y);
        if (this.lap.weight <= 0 && !this.perch) this.lap = null;
      }
      // (with somebody: a hand on the heart, a hand shaken)
      // (sat down as well as stood: the seat has him then, not the ground)
      const calm = free || !!this.perch?.sat && !this.intent.aim && !this.punch.busy && !this.react;
      if (this.greets) { if (calm && !this.phoneOut) { this.greets.leftFree = !bear.doing; this.greets.apply(dt, c.root.rotation.y); } else this.greets.reset(); }
      if (this.sip && (this.sipFor > 0 || this.sip.weight > 0 || this.cupLeft > 0)) {
        // (hitting out, or in the water: whatever he was holding's gone; running, or on the phone, it waits)
        if (this.punch.busy || this.inWater || this.traverse) this.cupLeft = 0;
        if (!calm || this.phoneOut || this.greets?.busy) { this.sipFor = 0; this.sip.reset(); this.sipping = false; }
        else this.sip.apply(dt, (this.sipFor -= dt) > 0 || (this.cupLeft > 0 && v < 3.2), !!this.perch, c.root.rotation.y);
        const lips = this.sip.lift > 0.95;
        if (lips && !this.sipping && this.cupLeft > 0) { this.onSip?.(); if (--this.cupLeft === 0) this.sipFor = 2.4; }
        this.sipping = lips;
      }
      this.showPhone(bear);
    }
    // aiming: the sample's aim offsets turn the chest, head and arms to where you aim
    {
      const aimOn = !!this.intent.aim && this.intent.aimYaw !== undefined && !this.active && this.action !== "getup" && !this.traverse && !this.slide;
      let dy = aimOn ? this.intent.aimYaw! - this.move.heading : 0;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      (this.aimLayer ??= new AimOffset(c)).apply(aimOn, dy, this.aimPitch, this.crouched, dt);
    }
    // something flying at you: look at it, and cover up if it's about to hit (not mid-punch)
    this.aware.see(this.punch.busy || this.action === "getup" ? [] : this.threats, this.world.gravity, dt);
    this.aware.apply(dt);
    this.faceIt(dt, this.bearing, b.ground !== "air");
    this.hangK = this.hang ? THREE.MathUtils.clamp(this.hangK + (this.hang.move.hanging ? dt : -dt) / 0.2, 0, 1) : 0;
    if (this.hang) this.hang.pose(dt, this.hangK);
    // in the water: the strokes, over all of it
    if (this.sea) this.swim.draw(dt);
    // sudden changes in the layers above, smoothed; then the feet put on the ground (exactly)
    this.smooth.apply(dt);
    // (not sliding: he isn't on his feet, and a leg laid out ahead of him along the ground was stood up on
    // its foot, knee in the air)
    const wantIK = this.footIK && b.ground !== "air" && this.action !== "getup" && !this.traverse && !this.slide && !this.perch ? 1 : 0;
    this.ikWeight += (wantIK - this.ikWeight) * (1 - Math.exp(-dt / 0.08));
    // the clip's own foot contacts, and the stride warp the shorter root motion needs (see STRIDE)
    const st = this.stride, v = Math.hypot(m.vx, m.vz);
    // (out of the matcher's hands, the clip it was in fades out over a moment, and its stride comes back as slowly:
    // all of it at once threw a foot a hand's breadth forward in a frame, stopping at a wall)
    this.warped = this.matching ? 1 : this.warped * Math.exp(-dt / 0.12);
    st.k = 1 + (this.strideK * this.swim.wade * this.held - 1) * (1 - (this.stance?.rooted ?? 0)) * this.warped;
    // (eased: stopped dead by a wall, the pace is gone between one frame and the next, and the feet mustn't go with it)
    const shift = this.matching && st.k < 0.999 ? Math.min(STRIDE.shift * v, STRIDE.maxShift * c.scale) : 0;
    st.shift += (shift - st.shift) * (1 - Math.exp(-dt / 0.06));
    st.dx = this.wayX; st.dz = this.wayZ;
    const contact = c.footContact(this.contact), off = this.stance?.stepping ?? -1;
    if (off >= 0) contact[off as 0 | 1] = false;
    if (wantIK) {
      this.wall.look(c.root.position.x, c.root.position.y, c.root.position.z, m.vx, m.vz, c.scale);
      // (a post, that the looks ahead went either side of: known by the touch)
      const met = this.wall.face ? null : this.against.face;
      if (met) this.wall.touch(c.root.position.x, c.root.position.z, met);
    } else this.wall.clear();
    // (the feet aren't put on the bottom while the body's still lying in the water: finding its feet, the
    // shins were turned 50 degrees in one frame to reach it)
    const afloat = this.sea ? this.swim.shown : 0;
    this.ik.apply(ground, this.ikWeight * (1 - afloat) * (1 - afloat), dt, this.feet, { contact, stride: st, carry: this.own, wall: this.wall.face });
    this.footfalls(dt, b.landed && b.landingSpeed > 1.5 ? b.landingSpeed : 0, v, b.ground !== "air");
    // nothing through the floor (a get-up's hands and knees, a foot on a slope)
    // (hauled up out of the water: the wall's own top isn't a floor to lift it onto, its knees hang under it)
    // (nor is the top of a wall a floor to a body still hanging under it by its hands: it was lifted a
    // third of a metre in one frame, and its legs folded up onto the top, as it came within reach)
    const hanging = !!this.traverse?.hangs && c.root.position.y < this.traverse.top - 0.1 * c.scale;
    if (!this.swim.out && !(this.traverse && this.hauled)) this.clamp.apply(ground, dt, hanging ? 0.08 : 0.4);
    this.legs.apply(dt);
    // (nor his face through the wall he's stopping at)
    this.headRoom.apply(dt, this.wall.face);
    if (landed && this.onPunch) {
      const fist = this.punch.fist(c, new THREE.Vector3());
      const toward = this.aimPoint ? this.aimPoint.clone().sub(c.root.position).setY(0).normalize() : fwd;
      const dir = this.punch.heading(new THREE.Vector3(), toward);
      const elbow = c.bone(`lowerarm_${this.punch.side}`)?.getWorldPosition(new THREE.Vector3()) ?? fist.clone();
      this.onPunch(fist, dir, this.punch.impulse(this.punchSettings), elbow);
    }
    // the body chases this pose; where something has knocked it, draw that
    this.rag.track(dt);
    this.rag.overlay(alpha);
  }

  /** Lean forward (or back) from the hips, for speeding up or slowing down (see tiltHips). */
  private leanHips(angle: number): void {
    tiltHips(this.character, angle);
  }


  private animate(dt: number): void {
    const c = this.character, b = this.body, m = this.move;
    // in the water: standing still, under the strokes (Swim.ts draws those); scrambling out, a crouched walk
    if (this.swim.on) {
      this.action = this.swim.out ? "mantle" : "swim";
      if (this.swim.scrambling && c.clipLength(UE_CROUCH.walk) > 0) c.playPaced(UE_CROUCH.walk, 1, 0.25);
      else c.play(this.clips.idle, 0.3);
      return;
    }
    if (this.traverse) {
      // (stopped, or going back down: shown where it is in the clip; and on from there as he pulls up)
      if (this.hang) { c.playAt(this.traverse.clip.name, this.traverse.t, 0.25); this.wasHung = true; return; }
      if (this.wasHung) { this.wasHung = false; c.play(this.traverse.clip.name, 0.12, 1, this.traverse.t, true); this.travStarted = true; }
      if (!this.travStarted) { c.play(this.traverse.clip.name, 0.15, 1, this.traverse.begin); this.travStarted = true; }
      return;
    }
    if (this.perch) {
      const { name, from, fade } = this.perch.playing;
      if (name !== this.perchClip) { this.perchClip = name; c.play(name, fade, 1, from); }
      this.action = "sit";
      return;
    }
    // sliding: its clips are played as it goes (see slideStep)
    if (this.slide) return;
    // getting up: the clip plays out
    if (this.action === "getup") {
      if (this.gettingUp > 0) return;
      this.action = "idle";
    }
    const speed = Math.hypot(m.vx, m.vz);
    if (b.ground === "air" && this.jumps) {
      // the take-off plays on while the body rises; then (or walking off an edge) the fall loop
      this.sinceJump += dt;
      // (unless he's all but down again: a hop on the spot is over before it's falling that fast)
      const vDown = -b.velocity.y, g = this.world.gravity, below = vDown > 0.8 ? this.dropBelow() : Infinity;
      const tHit = vDown > 0.8 ? (-vDown + Math.sqrt(vDown * vDown + 2 * g * below)) / g : Infinity;
      if (this.action === "jump" && this.airStart && c.playing === this.airStart && b.velocity.y > -2 && this.sinceJump < 0.8 && tHit >= PRE_LAND) return;
      // walking or running off an edge: into the fall as soon as the ground is clearly gone, so the
      // legs don't go on striding through the air
      if (this.action === "jump" || (this.airTime > 0.22 && b.velocity.y < -1) || (this.airTime > 0.05 && (below < Infinity ? below : this.dropBelow()) > 0.45 * c.scale)) {
        if (this.action !== "jump") this.jumpWay = "F";
        this.action = this.action === "jump" ? "jump" : "fall";
        // (once the landing has started early, below, it plays on: not swapped back to the fall)
        if (!this.preLand) c.play(this.jumps.fall, 0.35);
      }
      // about to touch down: the landing starts early, timed so its feet meet the ground as the body does
      // (the legs reach down for it, instead of hanging tucked up until the moment of impact)
      if ((this.action === "fall" || this.action === "jump") && vDown > 0.8) {
        if (tHit < PRE_LAND) {
          const vHit = vDown + g * tHit;
          const name = (this.preLand ??= landingClip(this.jumps, speed / Math.max(0.1, c.scale), vHit > HEAVY_LANDING, this.lowerFoot(), this.jumpWay, vHit > ROLL_LANDING));
          c.playAt(name, Math.max(0, (this.jumps.touchdown.get(name) ?? 0) - tHit), Math.max(0.1, tHit * 0.8));
        }
      }
      return;
    }
    this.preLand = null;
    if (b.ground === "air") return;
    // (the lip of a ledge reads as steep for a moment as you step off: only a real slope slides)
    this.steepTime = b.ground === "steep" ? this.steepTime + dt : 0;
    if (b.ground === "steep" && this.steepTime > 0.12) {
      this.action = "slide";
      if (this.jumps) c.play(this.jumps.fall, 0.25);
      return;
    }
    if (this.landTimer > 0) {
      if (this.action !== "land") {
        this.action = "land";
        if (this.jumps) c.play(landingClip(this.jumps, speed / Math.max(0.1, c.scale), false, this.lowerFoot()), 0.08);
      }
      return;
    }
    this.gait = gaitFor(speed, this.gaits, this.gait, this.jog);
    if (this.idleBreak) {
      this.action = this.crouched ? "crouch" : "idle";
      if (c.playing !== this.idleBreak.name) c.play(this.idleBreak.name, 0.45, 1, 0);
      return;
    }
    // a clip chosen in the panel, while standing still
    if (this.override && this.gait === "idle" && !this.crouched) {
      this.action = "idle";
      c.play(this.override, 0.25);
      return;
    }
    const mm = this.matcher;
    if (this.matching && mm && mm.clip >= 0) {
      this.action = this.crouched ? "crouch" : this.gait;
      // between the last two physics steps, as the body is drawn (unless the search just jumped)
      const info = mm.db.clips[mm.clip]!;
      let t = mm.time;
      if (!mm.jumped) {
        let d = mm.time - mm.prevTime;
        if (info.loops && d < 0) d += info.duration;
        t = mm.prevTime + d * this.alpha;
        if (info.loops) t %= info.duration;
      }
      const jumped = mm.jumps !== this.matchShown;
      this.matchShown = mm.jumps;
      c.playAt(info.name, t, MATCH.blend, jumped);
      return;
    }
    // touched down this step (the matcher has it from the next): the landing goes on, with no moment of walking between
    if (this.landName && this.landing > 0 && this.jumps) {
      this.action = "land";
      c.playAt(this.landName, this.jumps.touchdown.get(this.landName) ?? 0, 0.1);
      return;
    }
    const wasStepping = this.action === "walk" || this.action === "sprint";
    // crouched: the crouch's own clips (sneaking along at the speed its steps cover the ground)
    if (this.crouched && c.clipLength(UE_CROUCH.idle) > 0) {
      this.action = "crouch";
      if (speed < 0.15) c.play(UE_CROUCH.idle, 0.3);
      else c.playPaced(UE_CROUCH.walk, speed, 0.25);
      return;
    }
    this.action = this.gait;
    if (this.gait === "idle" || this.jog) {
      const fade = this.gait === "idle" ? 0.3 : 0.22;
      c.play(this.clips[this.gait], fade, playRate(speed, this.gait, this.natural));
      return;
    }
    // Walking and running: one blend of the two clips, by speed, with their steps kept together.
    // How far into running (0 walk … 1 run) follows the speed, so speeding up or slowing down
    // turns one into the other gradually instead of swapping clips.
    const g = this.gaits;
    const want = THREE.MathUtils.clamp((speed - g.walk) / Math.max(0.1, g.sprint - g.walk), 0, 1);
    this.runBlend += (want - this.runBlend) * (1 - Math.exp(-dt / 0.12));
    const w = this.runBlend * this.runBlend * (3 - 2 * this.runBlend);
    // the step goes on at the rate that keeps the feet with the ground: speed over the stride the
    // blend takes (each clip's distance per cycle, mixed the same way)
    const strideW = c.strideOf(this.clips.walk) || this.natural.walk * c.clipLength(this.clips.walk);
    const strideR = c.strideOf(this.clips.sprint) || this.natural.sprint * c.clipLength(this.clips.sprint);
    const stride = Math.max(0.2, strideW + (strideR - strideW) * w);
    // below a walk, don't let the steps get absurdly slow (as playRate's floor)
    const cycles = Math.max(speed, START.floor * g.walk) / stride;
    // setting off from standing: start the step cycle with the left foot under the body and the right
    // just lifting off behind, so the first step is the right foot swinging through while the left
    // stays planted, as a person sets off (not both feet sliding into a stride)
    if (!wasStepping) this.stepPhase = START.phase;
    this.stepPhase = (this.stepPhase + cycles * dt) % 1;
    c.blend(this.clips.walk, this.clips.sprint, w, this.stepPhase, 0.12);
  }

  /** whether motion matching has the body right now */
  get isMatching(): boolean {
    return this.matching;
  }

  /** a speed asked for (by the gaits), as the matcher's clips go: a walk is the walk loop's pace, a run the run loop's */
  private matchSpeed(v: number): number {
    const s = this.matchScale, g = this.gaits;
    // crouched: a full crouch-walk is the crouch loop's own pace
    if (this.crouched) {
      this.crouchPace ??= this.crouchDb ? paceIn(this.crouchDb, UE_CROUCH.walk) : 0;
      return this.crouchPace > 0 ? v * ((this.crouchPace * s) / Math.max(0.1, this.crouchSpeed)) : v;
    }
    const walk = this.matchPaces!.walk * s, run = this.matchPaces!.run * s, sprint = this.matchPaces!.sprint * s;
    if (v <= g.walk) return v * (walk / Math.max(0.1, g.walk));
    if (v <= g.sprint || !(sprint > run)) return walk + (run - walk) * Math.min(1, (v - g.walk) / Math.max(0.1, g.sprint - g.walk));
    // faster than a run: on up to the sample's sprint (its loop's own pace when flat out)
    const flatOut = Math.max(g.sprint + 0.1, this.character.speedOf(SPRINT_LOOP));
    return run + (sprint - run) * Math.min(1, (v - g.sprint) / (flatOut - g.sprint));
  }
  private matchPaces: { walk: number; run: number; sprint: number } | null = null;
  private crouchPace: number | null = null;
  private readonly standDb: MotionDatabase | null;
  private readonly crouchDb: MotionDatabase | null;
  private readonly clipSet: Map<string, THREE.AnimationClip>;
  private readonly skeleton: THREE.Object3D;
  /** the matcher's set was a crouched one (so a change of stance plays the sample's transition) */
  private dbCrouched = false;
  /** the sample's style to move in: Neutral, or Relaxed (loaded while the game runs) */
  style: MoveStyle = "Neutral";

  /** The set to match from: standing or crouched, facing where you go or strafing, in the style chosen (Neutral while the other loads). */
  private dbFor(crouched: boolean, strafe: boolean): MotionDatabase | null {
    const kind = crouched ? "crouch" : "stand", mode = strafe ? "strafe" : "orient";
    return matchDatabase(kind, this.clipSet, this.skeleton, this.style, mode)
      ?? matchDatabase(kind, this.clipSet, this.skeleton, "Neutral", mode)
      ?? (crouched ? this.crouchDb : this.standDb);
  }
  /** the Unreal sample's take-offs, fall and landings (null without them) */
  private readonly jumps: JumpSet | null;
  /** seconds of landing clip still to play through, and which */
  private landing = 0;
  private landName: string | null = null;
  /** a slide under way: how long, at what speed, the clip it went in with and the one it gets up with */
  private slide: { t: number; v: number; set: typeof SLIDES[number]; into: string; out: string | null; outAt?: number } | null = null;
  /** which of the slides the last one was (he takes them turn about) */
  private slides = SLIDES.length - 1;
  /** one of the sample's idle fidgets playing (standing still a while), and when the next may come */
  private idleBreak: { name: string; t: number; end: number } | null = null;
  private stillTime = 0;
  /** standing at ease, or fidgeting (last frame) */
  private eased = false;
  private nextBreak = 12;
  /** what they do left standing about, by who they are (`persona`, given by the game) */
  private readonly idles = new Idles();
  /** seconds more with their phone out; the arm and the head for it; and the phone */
  private phoneFor = 0;
  private phone: THREE.Mesh | null = null;
  /** the way the last jump went (aiming, it can be backwards or to a side); stepping off an edge, forward */
  private jumpWay: JumpWay = "F";
  /** the landing already started in the air, just before touching down */
  private preLand: string | null = null;
  /** the take-off playing, and how long since the jump */
  private airStart: string | null = null;
  private sinceJump = 0;

  /**
   * How much further this body goes than the clips' root says: its size against the skeleton the
   * database was measured on (measured on the PC, a body's own height fits its feet better at a run
   * than its measured walking pace, and as well at a walk).
   */
  private get matchScale(): number {
    const mm = this.matcher!;
    void mm;
    const db = this.standDb!;
    this.matchPaces ??= { walk: paceIn(db, UE_CLIPS.walk!), run: paceIn(db, UE_CLIPS.sprint!), sprint: paceIn(db, SPRINT_LOOP) };
    return this.character.scale * this.strideK * this.swim.wade;
  }

  /** the clip the matcher starts from when it takes over: standing, or the loop at about this speed */
  private matchStart(): string | undefined {
    const v = Math.hypot(this.move.vx, this.move.vz) / Math.max(0.1, this.character.scale);
    if (this.crouched) return v < 0.4 ? UE_CROUCH.idle : UE_CROUCH.walk;
    if (v < 0.5) return undefined;
    return v < 3 ? "M_Neutral_Walk_Loop_F" : "M_Neutral_Run_Loop_F";
  }

  /**
   * In the water: swimming, on the way out of it, or wading with it over the feet. (A sea somewhere in
   * the world isn't that: the real country has one everywhere, and standing in a street he had none of
   * his bearing, and no phone or habits, for it.)
   */
  private get inWater(): boolean {
    return !!this.sea && (this.swim.on || !!this.swim.out || this.swim.depth > 0 || this.swim.shown > 0.004);
  }

  /**
   * The phone in their hand as they read it: their own (`showsPhone`), or a light one as everybody's is
   * (engine/animation/phone), its screen lit. That's hung on the hand itself: it goes where that goes, is hidden with the body (the camera close) and gone with it.
   */
  private showPhone(mn: Bearing): void {
    if (mn.phoneShown <= 0.5) { if (this.phone) this.phone.visible = false; return; }
    const hand = this.character.bone("hand_l");
    if (!hand) return;
    if (this.showsPhone) { this.showsPhone(hand, this.character.scale); return; }
    const ph = (this.phone ??= new THREE.Mesh(phoneShape(), phoneStuff()));
    ph.castShadow = ph.visible = true;
    if (ph.parent !== hand) hand.add(ph);
    // (its own size and place in the world, whatever size the bone's drawn at)
    phoneIn(hand, this.character.scale, ph.position, ph.quaternion);
    hand.worldToLocal(ph.position);
    ph.quaternion.copy(IN_HAND);
    ph.scale.setScalar(1 / (hand.matrixWorld.getMaxScaleOnAxis() || 1));
  }

  private readonly faceNow: FaceNow = { lookYaw: 0, lookPitch: 0, headYaw: 0, headPitch: 0, talking: false, laugh: 0, yawn: 0 };
  private faces: FaceLife | null = null;
  /** His face, once a frame (faceLife.ts): the eyes where he looks, ahead of the head (`at`, his bearing; or at the wheel, where the head's turned). */
  faceIt(dt: number, at: { wantYaw: number; wantPitch: number; lookYaw: number; lookPitch: number; yawning: number } | null, own = true): void {
    const now = this.faceNow, on = own && at;
    now.lookYaw = on ? at.wantYaw : 0; now.lookPitch = on ? at.wantPitch : 0; now.headYaw = on ? at.lookYaw : 0; now.headPitch = on ? at.lookPitch : 0; now.yawn = on ? at.yawning : 0;
    (this.faces = faceOn(this.faces, this.character.face, this.persona?.seed ?? 1, () => this.persona ?? personaOf(1))).update(dt, now);
  }

  /** The phone away at once, and the arm that held it let go (knocked down: it isn't put away, it's gone). */
  private putAway(): void {
    this.phoneFor = 0;
    this.bearing?.reset();
    if (this.phone) this.phone.visible = false;
  }

  dispose(): void {
    if (this.phone) {
      this.phone.removeFromParent();
      this.phone.geometry.dispose();
      (this.phone.material as THREE.Material).dispose();
    }
    this.rag.dispose();
    this.wall.dispose();
    this.headRoom.dispose();
    this.body.dispose();
    this.character.dispose();
  }
}

/** how fast (m/s, skeleton units) a clip in a database goes on average */
function paceIn(db: MotionDatabase, name: string): number {
  const i = db.byName.get(name);
  if (i === undefined) return 0;
  const c = db.clips[i]!;
  const a = rootAt(c, 0), b = rootAt(c, c.n - 1);
  return Math.hypot(b.x - a.x, b.z - a.z) / Math.max(1e-3, (c.n - 1) / c.fps);
}


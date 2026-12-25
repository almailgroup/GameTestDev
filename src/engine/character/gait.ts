import { rng } from "./params";
import type { Persona } from "./persona";

/**
 * How somebody walks and runs, as a few plain numbers from who they are (persona.ts): an elder's short careful
 * steps, a confident stride, a tired shuffle, a brisk commuter, a relaxed stroller; out jogging, running for a
 * bus. One record, read by whatever moves a body: today the crowd (how fast, how long and quick a step, which
 * of the sample's two styles, `runStride`, `jogPace`, `runPace`) and Bearing (the back, the head, the shoulders,
 * the arms' swing and how they're carried at a run); the walk and run cycles themselves read the one thing
 * nothing applies yet, `bounce`, as they come to be made per person (docs/people-gait.md).
 *
 * Every number is for a body 1.75 m tall on level ground; speeds scale with √(height / 1.75).
 */
export interface Gait {
  /** the one word for the walk (what you'd call it from across the street) */
  style: GaitStyle;
  /** usual walking speed, m/s: 0.7 an elder taking care … 1.3 most people … 1.8 late for something */
  pace: number;
  /** a step's length against the usual for the speed they're going: 0.76 short steps … 1 … 1.18 long ones */
  stride: number;
  /** steps a second against the usual at that speed (always 1 / stride): 1.3 quick little steps … 0.85 slow long ones */
  cadence: number;
  /** how much the body rises and falls with each step, against the clip's own: 0.65 flat, gliding … 1 … 1.35 springy */
  bounce: number;
  /** how far the chest tips over the foot that's down, radians each way: 0.005 … 0.055 */
  sway: number;
  /** the back: + bent forward of the clip's, − straighter (chest out), radians: −0.1 … 0.24 */
  lean: number;
  /** the head: + chin down, − chin up, radians: −0.11 … 0.2 */
  head: number;
  /** the shoulders: + drooping, − squared, radians: −0.05 … 0.12 */
  shoulders: number;
  /** how much of the clip's arm swing they keep: 0.45 arms nearly still … 1 … 1.45 swinging */
  armSwing: number;
  /** left arm against right: + the left swings more, − the right: −0.28 … 0.28 */
  uneven: number;
  /** the arms: + held out from the sides, − close in, radians: −0.05 … 0.12 */
  armsOut: number;
  /** breaths a second at rest: 0.2 … 0.31 */
  breath: number;
  /** walks in the sample's loose (Relaxed) style, not its Neutral one */
  loose: boolean;
  /** how they run when they must, and how fast, m/s: a trot 2.1 … 2.8, a jog 2.5 … 3.3, a dash 3.5 … 4.6 */
  run: RunStyle;
  runPace: number;
  /** running: a stride's length against the usual at that speed (0.85 … 1.12), and how far forward of upright they lean, radians (0.02 … 0.14) */
  runStride: number;
  runLean: number;
  /** out for a run, the pace they keep up, m/s: 2.3 an easy jog … 3.6 */
  jogPace: number;
  /** running, how much of the clip's arm drive they keep: 0.55 arms hardly pumping … 1 … 1.45 driven hard */
  runSwing: number;
  /** running, the forearms: + carried higher (elbows tight, fists by the chest), − lower and looser, radians: −0.32 … 0.38 */
  runArms: number;
  /** running, the elbows: + out from the sides, − tucked in, radians: −0.05 … 0.16 */
  runWide: number;
  /** running, the hands: 0.08 open and loose … 0.62 fists */
  runFist: number;
}

export const GAIT_STYLES = ["careful", "brisk", "stroll", "springy", "measured", "stride", "quiet", "shuffle", "steady"] as const;
export type GaitStyle = (typeof GAIT_STYLES)[number];
export const RUN_STYLES = ["trot", "jog", "dash"] as const;
export type RunStyle = (typeof RUN_STYLES)[number];

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
/** kept between a and b without piling up at either: the further out, the less it gains (so no two are alike for having hit the end) */
const soft = (x: number, a: number, b: number): number => { const m = (a + b) / 2, h = (b - a) / 2, u = (x - m) / h, v = Math.abs(u); return v <= 0.5 ? x : m + Math.sign(u) * h * (0.5 + 0.5 * Math.tanh((v - 0.5) / 0.5)); };
const step = (x: number, a: number, b: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const STYLE: Record<Persona["kind"], GaitStyle> = { hurried: "brisk", easygoing: "stroll", lively: "springy", careful: "measured", proud: "stride", shy: "quiet", tired: "shuffle", steady: "steady" };

/** past this (persona `age`) somebody walks as the old do */
export const OLD = 0.72;

/**
 * The walk and run of the person `p`. `build`: how heavy their body is (−1 thin … 1 heavy, BodyParams.weight),
 * `woman`: arms a little closer in; both only where they're known.
 */
export function gaitOf(p: Persona, o: { build?: number; woman?: boolean } = {}): Gait {
  const r = rng((Math.imul(p.seed | 0, 0x85ebca6b) ^ 0x6a17) >>> 0), own = () => r() + r() - 1;
  const old = step(p.age, 0.5, 0.82), fat = clamp(o.build ?? 0, -1, 1);
  const E = p.energy - 0.5, H = p.hurry - 0.5, B = p.bold - 0.5, W = p.heavy - 0.5, C = p.careful - 0.5;
  const pace = soft((1.34 + 0.68 * H + 0.32 * E - 0.18 * W - 0.08 * C + 0.05 * own() - 0.07 * Math.max(0, fat)) * (1 - 0.24 * old), 0.7, 1.82);
  const stride = soft(1 + 0.24 * B + 0.1 * E - 0.17 * W - 0.08 * C - 0.11 * old + 0.05 * own(), 0.76, 1.18);
  const trot = old > 0.5 || p.heavy > 0.82 || fat > 0.75, dash = !trot && (p.hurry > 0.52 || p.energy > 0.62);
  const run: RunStyle = trot ? "trot" : dash ? "dash" : "jog", quick = clamp(0.5 + E + 0.6 * H, 0, 1), i = trot ? 0 : dash ? 2 : 1;
  return {
    style: p.age >= OLD ? "careful" : STYLE[p.kind],
    pace, stride, cadence: 1 / stride,
    bounce: soft(1 + 0.6 * E - 0.32 * W - 0.2 * old + 0.06 * own(), 0.65, 1.35),
    sway: soft(0.022 - 0.028 * H + 0.018 * B + 0.014 * old + 0.012 * fat + 0.006 * own(), 0.005, 0.055),
    lean: soft(0.14 * old + 0.18 * W + 0.08 * H - 0.18 * B + 0.04 * own(), -0.1, 0.24),
    head: soft(0.19 * W - 0.21 * B + 0.03 * old + 0.045 * own(), -0.11, 0.2),
    shoulders: soft(0.02 + 0.12 * W - 0.09 * B + 0.02 * old + 0.02 * own(), -0.05, 0.12),
    armSwing: soft(1 + 0.6 * E + 0.32 * H + 0.22 * B - 0.38 * W - 0.2 * old + 0.08 * own(), 0.45, 1.45),
    uneven: 0.28 * own(),
    armsOut: soft(0.025 + 0.11 * B + 0.05 * fat - (o.woman ? 0.05 : 0) + 0.02 * own(), -0.05, 0.12),
    breath: clamp(0.25 + 0.03 * W + 0.03 * own(), 0.2, 0.31),
    loose: p.hurry < 0.5 && (p.kind === "easygoing" || p.kind === "tired" || p.energy + 0.25 * own() < 0.46),
    run,
    runPace: run === "trot" ? 2.1 + 0.7 * quick : run === "jog" ? 2.5 + 0.8 * quick : 3.5 + 1.1 * quick,
    runStride: clamp(1 + 0.14 * B + 0.1 * E - 0.14 * old - 0.06 * fat, 0.85, 1.12),
    runLean: clamp(0.07 + 0.08 * H - 0.05 * B + 0.03 * old, 0.02, 0.14),
    jogPace: clamp(2.48 + 1.8 * E + 0.55 * H + 0.22 * own(), 2.3, 3.6),
    // (a trot: arms low and loose, elbows out; a jog; a dash: driven hard, tight and high, fists)
    runSwing: soft([0.72, 1, 1.26][i]! + 0.16 * (quick - 0.5) + 0.09 * own(), 0.55, 1.45),
    runArms: soft([-0.2, 0.02, 0.22][i]! + 0.18 * B + 0.07 * own(), -0.32, 0.38),
    runWide: soft([0.09, 0.03, -0.01][i]! + 0.05 * fat - (o.woman ? 0.02 : 0) + 0.03 * own(), -0.05, 0.16),
    runFist: clamp([0.16, 0.32, 0.5][i]! + 0.1 * own(), 0.08, 0.62),
  };
}

/**
 * Would two walks be taken for the same from across a street? Each of pace, step, back, head and arm swing within
 * what the eye tells apart there. (Whoever puts people out side by side sees to it that no two of them are: Crowd.)
 */
export function alike(a: Gait, b: Gait): boolean {
  return a.loose === b.loose && Math.abs(a.pace - b.pace) < 0.09 && Math.abs(a.stride - b.stride) < 0.045 && Math.abs(a.lean - b.lean) < 0.032
    && Math.abs(a.head - b.head) < 0.032 && Math.abs(a.armSwing - b.armSwing) < 0.14;
}

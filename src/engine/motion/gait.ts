import { rng } from "../character/params";
import type { Persona } from "../character/persona";

/**
 * How one person walks and runs, as plain numbers over the clips everybody shares. This is all the mechanics
 * read (`GaitLayer`, and the crowd's pace and beat): who somebody is becomes these numbers in `gaitFor`, and
 * any other way of making them does as well. A style changes the cycle, never where a foot stands.
 *
 * Lengths are for a body of ordinary size (they're scaled with it), angles in radians, and "×" is a share of
 * what the clip itself does.
 */
export interface Gait {
  style: GaitStyle;
  /** the pace they like, walking and running, m/s */
  walk: number;
  run: number;
  /** × how long their steps are for the pace, walking and running (and so many fewer of them: the cadence is one over this) */
  step: number;
  runStep: number;
  /** × how much the body goes up and down with each step */
  bounce: number;
  /** m, how much lower they ride: knees that never quite straighten */
  soft: number;
  /** m, how far the hips shift over the foot that stands, on top of the clip's */
  sway: number;
  /** how far the hips drop to the side of the foot that's off the ground */
  hipDrop: number;
  /** how far the hips turn with the leg going forward, and the shoulders against it, on top of the clip's */
  hipTurn: number;
  shoulders: number;
  /** forward (+) or back from the waist, walking and running; and with speeding up and slowing down, radians for each m/s² */
  lean: number;
  runLean: number;
  drive: number;
  /** × how far the arms swing: the left and the right walking, and both running */
  swing: readonly [number, number];
  runSwing: number;
  /** how much more the elbows bend, walking and running */
  elbow: number;
  runElbow: number;
  /** arms further out from the sides */
  wide: number;
  /** the head: + chin down */
  chin: number;
  /** toes turned out (− in) */
  toeOut: number;
  /** m, feet further apart */
  width: number;
  /** × how high the feet are lifted, walking (under 1 they shuffle) and running (the heels' kick up behind) */
  lift: number;
  runLift: number;
  /** 0 … 1 favouring one leg, and which (0 left, 1 right) */
  limp: number;
  limpSide: 0 | 1;
  /** 0 … 1 how heavily each foot comes down */
  heavy: number;
  /** 0 … 1 where in the stride they are when somebody else is at its start */
  phase: number;
}

export const GAIT_STYLES = ["plain", "confident", "shuffle", "brisk", "stroll", "springy", "shy", "elder", "jogger", "late", "player"] as const;
export type GaitStyle = (typeof GAIT_STYLES)[number];

/** Just as the clips have it. */
export const PLAIN_GAIT: Gait = {
  style: "plain", walk: 1.35, run: 3.8, step: 1, runStep: 1, bounce: 1, soft: 0, sway: 0, hipDrop: 0, hipTurn: 0, shoulders: 0,
  lean: 0, runLean: 0, drive: 0.008, swing: [1, 1], runSwing: 1, elbow: 0, runElbow: 0, wide: 0, chin: 0,
  toeOut: 0, width: 0, lift: 1, runLift: 1, limp: 0, limpSide: 0, heavy: 0, phase: 0,
};

/** The game's player: sure of himself, easy in the shoulders, puts his weight into setting off and stopping. */
export const PLAYER_GAIT: Gait = {
  ...PLAIN_GAIT, style: "player", sway: 0.006, hipDrop: 0.012, hipTurn: 0.03, shoulders: 0.05, drive: 0.011, swing: [1.12, 1.04], runSwing: 1.12, elbow: 0.05, runElbow: 0.1, chin: -0.02, toeOut: 0.05,
};

/** What each named way of going changes, all the way: somebody has it more or less so (`gaitFor`). */
export const STYLES: Record<Exclude<GaitStyle, "plain" | "player">, Partial<Gait>> = {
  /** long easy steps, chest up, arms free, taking their room */
  confident: { walk: 1.45, step: 1.13, bounce: 1.35, sway: 0.008, hipTurn: 0.05, shoulders: 0.11, lean: -0.05, swing: [1.25, 1.25], wide: 0.09, chin: -0.07, toeOut: 0.1, runStep: 1.08, runSwing: 1.15 },
  /** the end of a long day: feet hardly off the ground, head down, arms hanging */
  shuffle: { walk: 1, step: 0.94, bounce: 0.45, soft: 0.02, lean: 0.13, swing: [0.45, 0.45], wide: -0.02, chin: 0.16, lift: 0.4, heavy: 0.5, runStep: 0.92, runLean: 0.06, runSwing: 0.75, runLift: 0.7 },
  /** off to work: quick steps, leaning into it, elbows bent */
  brisk: { walk: 1.75, step: 0.92, bounce: 0.85, hipTurn: 0.03, shoulders: 0.05, lean: 0.06, swing: [1.25, 1.25], elbow: 0.4, chin: 0.02, runStep: 0.96, runLean: 0.03 },
  /** nowhere to be: slow, loose, toes out, weight rolling from foot to foot */
  stroll: { walk: 1.05, step: 1.04, bounce: 1.15, sway: 0.022, hipDrop: 0.035, hipTurn: 0.02, shoulders: 0.09, lean: -0.05, swing: [0.85, 0.85], toeOut: 0.2, width: 0.02, lift: 0.85, runStep: 0.95 },
  /** up on their toes */
  springy: { walk: 1.5, step: 1.03, bounce: 1.55, hipTurn: 0.03, shoulders: 0.08, swing: [1.3, 1.3], elbow: 0.15, chin: -0.04, lift: 1.12, runStep: 1.04, runSwing: 1.2 },
  /** small and close, eyes down */
  shy: { walk: 1.2, step: 0.88, bounce: 0.75, lean: 0.035, swing: [0.5, 0.5], elbow: 0.25, wide: -0.06, chin: 0.13, toeOut: -0.05, width: -0.012, lift: 0.85, runStep: 0.92, runSwing: 0.85 },
  /** short careful steps, feet apart, bent a little, arms hardly swinging */
  elder: { walk: 0.85, step: 0.78, bounce: 0.6, soft: 0.018, sway: 0.014, shoulders: -0.02, lean: 0.1, swing: [0.4, 0.4], elbow: 0.3, wide: 0.05, chin: -0.03, toeOut: 0.2, width: 0.05, lift: 0.6, runLift: 0.6, run: 2.7, runStep: 0.85, runSwing: 0.6 },
  /** at it every evening: upright, short quick steps, elbows in at a right angle */
  jogger: { run: 3.1, runStep: 0.9, bounce: 1.2, runLean: -0.05, runSwing: 0.85, runElbow: 0.35, runLift: 0.82, chin: -0.02 },
  /** the bus is pulling out: all arms, chest first */
  late: { run: 4.6, runStep: 1.1, bounce: 1.25, runLean: 0.1, runSwing: 1.45, runElbow: -0.25, runLift: 1.08, wide: 0.12, chin: -0.06, toeOut: 0.12, heavy: 0.45 },
};

/** The body that has to do the walking. */
export interface GaitBody {
  /** cm */
  height?: number;
  /** −1 thin … 1 heavy */
  weight?: number;
  woman?: boolean;
  /** a long robe: it only lets a leg go so far */
  robe?: boolean;
  shoes?: "flat" | "sandals" | "heels";
  /** out for a run, or running to catch something */
  doing?: "jog" | "late";
}

const KIND_STYLE = { hurried: "brisk", easygoing: "stroll", lively: "springy", careful: "plain", proud: "confident", shy: "shy", tired: "shuffle", steady: "plain" } as const;
/** from this age (0 … 1) on, the years say more than the temper does */
const OLD = 0.72;
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** the numbers that are a share of the clip's: these are varied by a share too */
const FIELDS = ["walk", "run", "step", "runStep", "bounce", "soft", "sway", "hipDrop", "hipTurn", "shoulders", "lean", "runLean", "drive", "runSwing", "elbow", "runElbow", "wide", "chin", "toeOut", "width", "lift", "runLift", "heavy"] as const;
/** how much each differs between two people of one style (half the spread) */
const SPREAD: Record<(typeof FIELDS)[number], number> = {
  walk: 0.12, run: 0.5, step: 0.05, runStep: 0.05, bounce: 0.25, soft: 0.006, sway: 0.008, hipDrop: 0.015, hipTurn: 0.02, shoulders: 0.035, lean: 0.035, runLean: 0.04, drive: 0.004,
  runSwing: 0.2, elbow: 0.12, runElbow: 0.15, wide: 0.05, chin: 0.05, toeOut: 0.09, width: 0.015, lift: 0.12, runLift: 0.12, heavy: 0.2,
};

/** The way of going that's most this person's. */
export const styleOf = (p: Persona, doing?: GaitBody["doing"]): GaitStyle => (doing === "jog" ? "jogger" : doing === "late" ? "late" : p.age >= OLD ? "elder" : KIND_STYLE[p.kind]);

/** How this person goes, in this body: the same every time it's asked. */
export function gaitFor(p: Persona, body: GaitBody = {}): Gait {
  const r = rng((Math.imul(p.seed | 0, 0x2c1b3c6d) ^ 0x6a17) >>> 0), about = (by: number) => (r() + r() - 1) * by;
  const style = styleOf(p, body.doing), g: Gait = { ...PLAIN_GAIT, style, swing: [1, 1] };
  // their temper's own way first; out for a run, that shows through less than the run does
  const layers: [Partial<Gait> | undefined, number][] = [];
  const own = p.age >= OLD ? "elder" : KIND_STYLE[p.kind], much = 0.75 + 0.4 * r();
  if (own !== "plain") layers.push([STYLES[own], style === own ? much : 0.4]);
  if (style === "jogger" || style === "late") layers.push([STYLES[style], much]);
  // (and the years a little before they're old)
  if (own !== "elder" && p.age > 0.4) layers.push([STYLES.elder, 0.6 * (p.age - 0.4)]);
  let swing = 1;
  for (const [l, k] of layers) if (l) {
    for (const f of FIELDS) if (l[f] !== undefined) g[f] = mix(g[f], l[f], k);
    if (l.swing) swing = mix(swing, l.swing[0], k);
  }
  for (const f of FIELDS) g[f] += about(SPREAD[f]);
  // what they are, whatever they're most of
  g.walk *= 1 + 0.16 * (p.hurry - 0.5) + 0.08 * (p.energy - 0.5);
  g.run *= 1 + 0.2 * (p.energy - 0.5);
  g.chin += 0.08 * (p.heavy - 0.5) - 0.06 * (p.bold - 0.5);
  g.shoulders += 0.05 * (p.bold - 0.5);
  swing *= 1 + 0.3 * (p.energy - 0.5) + 0.2 * (p.bold - 0.5);
  // the body
  const w = body.weight ?? 0, tall = ((body.height ?? 172) - 172) / 172;
  g.step *= 1 + 0.35 * tall; g.runStep *= 1 + 0.35 * tall;
  if (w > 0) { g.width += 0.03 * w; g.sway += 0.012 * w; g.toeOut += 0.1 * w; g.wide += 0.07 * w; g.heavy += 0.35 * w; g.step *= 1 - 0.05 * w; g.walk *= 1 - 0.06 * w; }
  if (body.woman) { g.hipDrop += 0.018; g.hipTurn += 0.02; g.width -= 0.012; g.wide -= 0.02; g.step *= 0.97; }
  if (body.robe) { g.step *= 0.95; g.runStep *= 0.93; g.toeOut += 0.03; g.runSwing *= 0.93; g.runLift *= 0.62; }
  if (body.shoes === "sandals") { g.lift *= 0.93; g.toeOut += 0.03; }
  else if (body.shoes === "heels") { g.step *= 0.87; g.runStep *= 0.85; g.hipDrop += 0.015; g.bounce *= 0.85; g.lift *= 0.95; g.width -= 0.01; g.walk *= 0.93; }
  // no two arms swing alike; and a stiff knee or a bad hip, here and there among the old
  const odd = about(0.3);
  g.swing = [clamp(swing + odd, 0.2, 1.8), clamp(swing - odd, 0.2, 1.8)];
  const bad = r(), side = r();
  if (bad < 0.04 + 0.45 * clamp((p.age - 0.6) / 0.4, 0, 1)) { g.limp = 0.3 + 0.6 * r(); g.limpSide = side < 0.5 ? 0 : 1; }
  g.phase = r();
  // nothing further than a person goes
  g.walk = clamp(g.walk, 0.65, 2); g.run = clamp(g.run, 2.3, 5.2);
  g.step = clamp(g.step, 0.7, 1.2); g.runStep = clamp(g.runStep, 0.75, 1.15);
  g.bounce = clamp(g.bounce, 0.3, 2); g.soft = clamp(g.soft, 0, 0.035); g.sway = clamp(g.sway, 0, 0.035);
  g.hipDrop = clamp(g.hipDrop, 0, 0.07); g.hipTurn = clamp(g.hipTurn, 0, 0.08); g.shoulders = clamp(g.shoulders, -0.03, 0.16);
  g.lean = clamp(g.lean, -0.08, 0.2); g.runLean = clamp(g.runLean, -0.08, 0.14); g.drive = clamp(g.drive, 0.002, 0.016);
  g.runSwing = clamp(g.runSwing, 0.5, 1.6); g.elbow = clamp(g.elbow, -0.05, 0.6); g.runElbow = clamp(g.runElbow, -0.35, 0.5);
  g.wide = clamp(g.wide, -0.08, 0.2); g.chin = clamp(g.chin, -0.14, 0.24); g.toeOut = clamp(g.toeOut, -0.08, 0.34);
  // (no closer than that: the plain walk's ankles pass 6.5 cm apart, and 3 cm closer one went through the other)
  g.width = clamp(g.width, -0.014, 0.07); g.lift = clamp(g.lift, 0.35, 1.2); g.runLift = clamp(g.runLift, 0.4, 1.12); g.heavy = clamp(g.heavy, 0, 1);
  return g;
}

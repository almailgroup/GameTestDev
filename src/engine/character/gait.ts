import { rng } from "./params";
import type { Persona } from "./persona";

/**
 * How one person walks and runs, as plain numbers over the clips everybody shares: an elder's short careful
 * steps, a confident stride, a tired shuffle, a brisk commuter, a relaxed stroller; out jogging, running for a
 * bus. One record, made one way (`gaitOf`: who they are, persona.ts, in the body they have), and all that
 * anything moving a body reads of the person: the walking layer (`GaitLayer`: the hips, the back, the arms,
 * the feet), the crowd (how fast, how long and quick a step, which of the sample's two styles), their bearing
 * (`Bearing`: how they stand, breathe and carry their hands) and the player. A style changes the cycle, never
 * where a foot stands. (docs/people-gait.md)
 *
 * Lengths and speeds are for a body of ordinary size (they're scaled with it), angles in radians, and "×" is a
 * share of what the clip itself does.
 */
export interface Gait {
  /** the one word for the walk (what you'd call it from across the street) */
  style: GaitStyle;
  /** usual walking speed, m/s: 0.7 an elder taking care … 1.3 most people … 1.8 late for something */
  walk: number;
  /** how they run when they must, and how fast, m/s: a trot 2.1 … 2.8, a jog 2.5 … 3.3, a dash 3.5 … 4.6 */
  runs: RunStyle;
  run: number;
  /** out for a run, the pace they keep up, m/s: 2.3 an easy jog … 3.6 */
  jog: number;
  /** walks in the sample's loose (Relaxed) style, not its Neutral one */
  loose: boolean;
  /** × how long their steps are for the pace, walking and running (and so many fewer of them: the cadence is one over this) */
  step: number;
  runStep: number;
  /** × how much the body goes up and down with each step: 0.45 flat, gliding … 1 … 1.55 springy */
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
  /** how much more the elbows bend, walking and running (at a run: + forearms high, fists by the chest, − low and loose) */
  elbow: number;
  runElbow: number;
  /** arms further out from the sides, walking; and the elbows at a run */
  wide: number;
  runWide: number;
  /** running, the hands: 0.08 open and loose … 0.62 fists */
  runFist: number;
  /** the head: + chin down */
  chin: number;
  /** the shoulders: + drooping, − squared */
  droop: number;
  /** breaths a second at rest: 0.2 … 0.31 */
  breath: number;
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

export const GAIT_STYLES = ["plain", "confident", "shuffle", "brisk", "stroll", "springy", "shy", "elder", "measured", "steady", "jogger", "late", "player"] as const;
export type GaitStyle = (typeof GAIT_STYLES)[number];
/** the ones somebody out walking has (the others: nobody's in particular, the player's, and two ways of running) */
export const WALK_STYLES = ["elder", "brisk", "stroll", "springy", "measured", "confident", "shy", "shuffle", "steady"] as const satisfies readonly GaitStyle[];
export const RUN_STYLES = ["trot", "jog", "dash"] as const;
export type RunStyle = (typeof RUN_STYLES)[number];

/** Just as the clips have it. */
export const PLAIN_GAIT: Gait = {
  style: "plain", walk: 1.35, runs: "jog", run: 3.8, jog: 2.9, loose: false, step: 1, runStep: 1, bounce: 1, soft: 0, sway: 0, hipDrop: 0, hipTurn: 0, shoulders: 0,
  lean: 0, runLean: 0, drive: 0.008, swing: [1, 1], runSwing: 1, elbow: 0, runElbow: 0, wide: 0, runWide: 0, runFist: 0.3, chin: 0, droop: 0.02, breath: 0.24,
  toeOut: 0, width: 0, lift: 1, runLift: 1, limp: 0, limpSide: 0, heavy: 0, phase: 0,
};

/** The game's player: sure of himself, easy in the shoulders, puts his weight into setting off and stopping. */
export const PLAYER_GAIT: Gait = {
  ...PLAIN_GAIT, style: "player", sway: 0.006, hipDrop: 0.012, hipTurn: 0.03, shoulders: 0.05, drive: 0.011, swing: [1.12, 1.04], runSwing: 1.12, elbow: 0.05, runElbow: 0.1, chin: -0.02, toeOut: 0.05,
};

/** What each named way of going changes, all the way: somebody has it more or less so (`gaitOf`). (`steady`: as the clips have it.) */
export const STYLES: Record<Exclude<GaitStyle, "plain" | "player" | "steady">, Partial<Gait>> = {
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
  /** neat and even, nothing wasted: steps a little short, arms quiet and close, eyes on the pavement ahead */
  measured: { walk: 1.25, step: 0.95, bounce: 0.85, shoulders: 0.02, swing: [0.8, 0.8], wide: -0.02, chin: 0.04, toeOut: -0.02, lift: 0.94, runStep: 0.96, runSwing: 0.9 },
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
  /** the game's player: who they are in everything but the cycle itself, which is the one made for him (`PLAYER_GAIT`) */
  hero?: boolean;
}

const KIND_STYLE = { hurried: "brisk", easygoing: "stroll", lively: "springy", careful: "measured", proud: "confident", shy: "shy", tired: "shuffle", steady: "steady" } as const;
/** from this age (persona `age`, 0 … 1) on, the years say more than the temper does: somebody walks as the old do */
export const OLD = 0.72;
/**
 * × how much of their lean, their chin and the set of their arms somebody has standing still too. That much is
 * their bearing's, there all the time (`habitFor`); the rest comes on as they walk (`GaitLayer`, told so by
 * `GaitNow.stood`), so that walking it's what the record says and no more.
 */
export const STOOD = 0.5;
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** kept between a and b without piling up at either: the further out, the less it gains (so no two are alike for having hit the end) */
const within = (x: number, a: number, b: number): number => { const m = (a + b) / 2, h = (b - a) / 2, u = (x - m) / h, v = Math.abs(u); return v <= 0.5 ? x : m + Math.sign(u) * h * (0.5 + 0.5 * Math.tanh((v - 0.5) / 0.5)); };
const ramp = (x: number, a: number, b: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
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
export function gaitOf(p: Persona, body: GaitBody = {}): Gait {
  const r = rng((Math.imul(p.seed | 0, 0x2c1b3c6d) ^ 0x6a17) >>> 0), about = (by: number) => (r() + r() - 1) * by;
  const r2 = rng((Math.imul(p.seed | 0, 0x85ebca6b) ^ 0x6a17) >>> 0), own = () => r2() + r2() - 1;
  const old = ramp(p.age, 0.5, 0.82), fat = clamp(body.weight ?? 0, -1, 1);
  const E = p.energy - 0.5, H = p.hurry - 0.5, B = p.bold - 0.5, W = p.heavy - 0.5, C = p.careful - 0.5;
  // how they run when they must: a trot (the old, the heavy), a jog, a dash (arms low and loose … driven hard, tight and high)
  const trot = old > 0.5 || p.heavy > 0.82 || fat > 0.75, dash = !trot && (p.hurry > 0.52 || p.energy > 0.62);
  const runs: RunStyle = trot ? "trot" : dash ? "dash" : "jog", quick = clamp(0.5 + E + 0.6 * H, 0, 1), i = trot ? 0 : dash ? 2 : 1;
  const style = styleOf(p, body.doing);
  const g: Gait = { ...PLAIN_GAIT, style, runs, swing: [1, 1], runSwing: [0.72, 1, 1.26][i]! + 0.16 * (quick - 0.5), runElbow: [-0.2, 0.02, 0.22][i]! + 0.18 * B };
  // their temper's own way first; out for a run, that shows through less than the run does
  const layers: [Partial<Gait> | undefined, number][] = [];
  const mine = p.age >= OLD ? "elder" : KIND_STYLE[p.kind], much = 0.75 + 0.4 * r();
  if (mine !== "steady") layers.push([STYLES[mine], style === mine ? much : 0.4]);
  if (style === "jogger" || style === "late") layers.push([STYLES[style], much]);
  // (and the years a little before they're old)
  if (mine !== "elder" && p.age > 0.4) layers.push([STYLES.elder, 0.6 * (p.age - 0.4)]);
  let swing = 1;
  for (const [l, k] of layers) if (l) {
    for (const f of FIELDS) if (l[f] !== undefined) g[f] = mix(g[f], l[f], k);
    if (l.swing) swing = mix(swing, l.swing[0], k);
  }
  for (const f of FIELDS) g[f] += about(SPREAD[f]);
  // what they are, whatever they're most of
  g.chin += 0.08 * (p.heavy - 0.5) - 0.06 * (p.bold - 0.5);
  g.lean += 0.05 * (p.heavy - 0.5) - 0.05 * (p.bold - 0.5);
  g.shoulders += 0.05 * (p.bold - 0.5);
  swing *= 1 + 0.3 * (p.energy - 0.5) + 0.2 * (p.bold - 0.5);
  // the body
  const w = body.weight ?? 0, tall = ((body.height ?? 172) - 172) / 172;
  g.step *= 1 + 0.35 * tall; g.runStep *= 1 + 0.35 * tall;
  if (w > 0) { g.width += 0.03 * w; g.sway += 0.012 * w; g.toeOut += 0.1 * w; g.wide += 0.07 * w; g.heavy += 0.35 * w; g.step *= 1 - 0.05 * w; }
  if (body.woman) { g.hipDrop += 0.018; g.hipTurn += 0.02; g.width -= 0.012; g.wide -= 0.02; g.step *= 0.97; }
  if (body.robe) { g.step *= 0.95; g.runStep *= 0.93; g.toeOut += 0.03; g.runSwing *= 0.93; g.runLift *= 0.62; }
  if (body.shoes === "sandals") { g.lift *= 0.93; g.toeOut += 0.03; }
  else if (body.shoes === "heels") { g.step *= 0.87; g.runStep *= 0.85; g.hipDrop += 0.015; g.bounce *= 0.85; g.lift *= 0.95; g.width -= 0.01; }
  // no two arms swing alike; and a stiff knee or a bad hip, here and there among the old
  const odd = about(0.3);
  g.swing = [clamp(swing + odd, 0.2, 1.8), clamp(swing - odd, 0.2, 1.8)];
  const bad = r(), side = r();
  if (bad < 0.04 + 0.45 * clamp((p.age - 0.6) / 0.4, 0, 1)) { g.limp = 0.3 + 0.6 * r(); g.limpSide = side < 0.5 ? 0 : 1; }
  g.phase = r();
  // how fast: by their hurry and their energy, slower with the years and the weight; twice as fast from one end of a street to the other
  g.walk = within((1.34 + 0.68 * H + 0.32 * E - 0.18 * W - 0.08 * C + 0.05 * own() - 0.07 * Math.max(0, fat)) * (1 - 0.24 * old), 0.7, 1.82) * (body.shoes === "heels" ? 0.93 : 1);
  g.run = runs === "trot" ? 2.1 + 0.7 * quick : runs === "jog" ? 2.5 + 0.8 * quick : 3.5 + 1.1 * quick;
  g.jog = clamp(2.48 + 1.8 * E + 0.55 * H + 0.22 * own(), 2.3, 3.6);
  g.loose = p.hurry < 0.5 && (p.kind === "easygoing" || p.kind === "tired" || p.energy + 0.25 * own() < 0.46);
  g.breath = clamp(0.25 + 0.03 * W + 0.03 * own(), 0.2, 0.31);
  g.droop = within(0.02 + 0.12 * W - 0.09 * B + 0.02 * old + 0.02 * own(), -0.05, 0.12);
  g.runWide = within([0.09, 0.03, -0.01][i]! + 0.05 * fat - (body.woman ? 0.02 : 0) + 0.03 * own(), -0.05, 0.16);
  g.runFist = clamp([0.16, 0.32, 0.5][i]! + 0.1 * own(), 0.08, 0.62);
  // nothing further than a person goes
  g.step = clamp(g.step, 0.7, 1.2); g.runStep = clamp(g.runStep, 0.75, 1.15);
  g.bounce = clamp(g.bounce, 0.3, 2); g.soft = clamp(g.soft, 0, 0.035); g.sway = clamp(g.sway, 0, 0.035);
  g.hipDrop = clamp(g.hipDrop, 0, 0.07); g.hipTurn = clamp(g.hipTurn, 0, 0.08); g.shoulders = clamp(g.shoulders, -0.03, 0.16);
  g.lean = clamp(g.lean, -0.08, 0.2); g.runLean = clamp(g.runLean, -0.08, 0.14); g.drive = clamp(g.drive, 0.002, 0.016);
  g.runSwing = clamp(g.runSwing, 0.5, 1.6); g.elbow = clamp(g.elbow, -0.05, 0.6); g.runElbow = clamp(g.runElbow, -0.35, 0.5);
  g.wide = clamp(g.wide, -0.08, 0.2); g.chin = clamp(g.chin, -0.14, 0.24); g.toeOut = clamp(g.toeOut, -0.08, 0.34);
  // (no closer than that: the plain walk's ankles pass 6.5 cm apart, and 3 cm closer one went through the other)
  g.width = clamp(g.width, -0.014, 0.07); g.lift = clamp(g.lift, 0.35, 1.2); g.runLift = clamp(g.runLift, 0.4, 1.12); g.heavy = clamp(g.heavy, 0, 1);
  if (body.hero) return { ...PLAYER_GAIT, walk: g.walk, runs, run: g.run, jog: g.jog, loose: g.loose, breath: g.breath, droop: g.droop, runWide: g.runWide, runFist: g.runFist, phase: g.phase };
  return g;
}

/** how far the two arms swing, between them */
const arms = (g: Gait): number => (g.swing[0] + g.swing[1]) / 2;

/**
 * Would two walks be taken for the same from across a street? Each of pace, step, back, head and arm swing within
 * what the eye tells apart there. (Whoever puts people out side by side sees to it that no two of them are: Crowd.)
 */
export function alike(a: Gait, b: Gait): boolean {
  return a.loose === b.loose && Math.abs(a.walk - b.walk) < 0.09 && Math.abs(a.step - b.step) < 0.045 && Math.abs(a.lean - b.lean) < 0.032
    && Math.abs(a.chin - b.chin) < 0.032 && Math.abs(arms(a) - arms(b)) < 0.14;
}

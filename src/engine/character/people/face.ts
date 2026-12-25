import type { Sex } from "../params";
import type { Persona } from "../persona";

/**
 * Whose face it is. A face is a number for each way faces differ (the kit's `ways`, tools/people/faces.py),
 * and what makes one person's face theirs is not many small differences but one or two big ones: the nose,
 * the jaw, the eyes set wide. So each person gets:
 *
 *   the bones of where their family is from: one of a few mean faces for each origin (KIN), which overlap,
 *     so that nobody is their origin's cartoon and plenty of people could be from somewhere else;
 *   one or two features of their own, pushed far (FEATURES);
 *   a little of everything else;
 *   their age, and their build (a heavy body has a full face);
 *   a face that isn't the same on both sides;
 *   and how it rests: a squint in the sun, the corners of the mouth up or pressed, a brow drawn down,
 *     by who they are (persona.ts).
 */

/** the ways a face differs, in the kit's order (kit.header.ways; a test holds the two together) */
export const WAYS = [
  "old", "african", "asian", "nose", "noseWide", "jaw", "round", "long", "cheeks", "eyes", "lips", "chin", "apart", "hooded", "wideEyes", "bags", "brow",
  "browLow", "noseTip", "noseUp", "mouthWide", "mouthLow", "ears", "full", "forehead", "pointed",
  "askewBrow", "askewEye", "askewNose", "askewMouth", "askewJaw",
  "squint", "smile", "press", "frown",
] as const;
export type Way = (typeof WAYS)[number];
export type Face = Record<Way, number>;
const INDEX = Object.fromEntries(WAYS.map((w, i) => [w, i])) as Record<Way, number>;

/** MakeHuman's own whole faces: a share of them, never a feature */
const WHOLE: readonly Way[] = ["old", "african", "asian"];
const ASKEW: readonly Way[] = ["askewBrow", "askewEye", "askewNose", "askewMouth", "askewJaw"];
const RESTS: readonly Way[] = ["squint", "smile", "press", "frown"];

export type Kin = "gulf" | "arab" | "southAsian" | "seAsian" | "african" | "western";

/** a mean face: how often, and how far it lies from the kit's average, way by way */
type Mean = readonly [share: number, face: Partial<Face>];

/**
 * The mean faces of each origin: bone structure, not a costume. Several for each, because none of these is one
 * people (the Gulf has its desert, sea, Persian and East African families; "Arab" runs from Morocco to Iraq;
 * South Asia from Kerala to Nepal), and people are drawn round one of them with a spread wider than the
 * distance between neighbours.
 */
export const KIN: Record<Kin, readonly Mean[]> = {
  gulf: [
    [4, { brow: 0.5, hooded: 0.4, nose: 0.6, jaw: 0.3, long: 0.1 }],
    [3, { long: 0.35, nose: 0.45, cheeks: 0.3, brow: 0.3, chin: 0.15, eyes: 0.1 }],
    [2, { nose: 0.5, noseTip: 0.25, brow: 0.35, round: 0.2, hooded: 0.3, lips: 0.15 }],
    [1.5, { african: 0.28, noseWide: 0.25, lips: 0.3, round: 0.2, brow: 0.25, jaw: 0.2 }],
  ],
  arab: [
    // (the Levant, Egypt, Iraq, the Maghreb)
    [3, { nose: 0.3, long: 0.2, eyes: 0.2, brow: 0.2, cheeks: 0.1 }],
    [3, { noseWide: 0.3, lips: 0.3, round: 0.25, brow: 0.3, african: 0.15, jaw: 0.15 }],
    [2, { nose: 0.45, brow: 0.45, jaw: 0.3, hooded: 0.25, forehead: 0.15 }],
    [1.5, { long: 0.25, cheeks: 0.3, pointed: 0.2, nose: 0.2, lips: 0.1 }],
  ],
  southAsian: [
    [3, { jaw: -0.2, chin: -0.2, wideEyes: 0.25, noseTip: 0.4, lips: 0.3, noseWide: 0.15, african: 0.12 }],
    [3, { nose: 0.3, long: 0.25, wideEyes: 0.2, jaw: -0.1, brow: 0.2, eyes: 0.1 }],
    [2, { round: 0.2, noseTip: 0.35, lips: 0.25, wideEyes: 0.15, cheeks: 0.15, african: 0.18, mouthWide: 0.15 }],
    [1.2, { asian: 0.3, noseTip: 0.25, cheeks: 0.3, long: 0.1 }],
  ],
  seAsian: [
    // (the Philippines, Indonesia, Thailand, Nepal's hills: the kit's East Asian face is a share of theirs, never
    // the whole of it, and their eyes are as open as anybody's)
    [4, { asian: 0.5, noseWide: 0.3, noseUp: 0.2, lips: 0.2, cheeks: 0.25, wideEyes: 0.15, jaw: 0.1 }],
    [3, { asian: 0.42, cheeks: 0.4, jaw: 0.2, noseTip: 0.3, mouthWide: 0.2, wideEyes: 0.1 }],
    [2, { asian: 0.66, long: 0.2, lips: -0.1, noseUp: 0.1, apart: 0.15, wideEyes: 0.2 }],
  ],
  african: [
    // (the Horn and the Nile; West and Central Africa)
    [3, { african: 0.62, long: 0.35, cheeks: 0.35, nose: 0.2, forehead: 0.25, pointed: 0.15 }],
    [3, { african: 0.95, noseWide: 0.3, lips: 0.3, jaw: 0.25, round: 0.15 }],
    [2, { african: 0.8, round: 0.3, noseTip: 0.25, wideEyes: 0.2, mouthWide: 0.2 }],
  ],
  western: [
    [3, { long: 0.2, noseUp: 0.25, lips: -0.25, pointed: 0.15, forehead: 0.15 }],
    [3, { nose: 0.3, brow: 0.25, jaw: 0.2, lips: -0.1 }],
    [2, { round: 0.25, noseTip: 0.2, cheeks: 0.15, apart: 0.1, lips: -0.15 }],
  ],
};

/**
 * What makes the kit's woman's head a grown woman's: as it comes its skull is wider than the man's with the ears
 * standing out from it, over a small jaw, which with her hair drawn back reads as a child's head or a doll's. So
 * every woman starts with the ears laid back, the skull and forehead taken in, the face a little longer and the jaw
 * a little stronger (seen side by side in the preview: `who.html?cast=nurse,nanny&ways=ears:0,round:0,...`).
 */
const GROWN: Partial<Face> = { ears: -0.6, round: -0.3, forehead: -0.3, long: 0.2, jaw: 0.15 };

/**
 * How a woman's face differs from the head the kit's ways are measured from. Little: hers is a woman's head
 * already, and a smaller jaw, bigger eyes and a rounder skull laid on top of it is a doll's face, not a
 * woman's. (A man's is the other way, by as little.)
 */
const HERS: Partial<Face> = { brow: -0.12, browLow: -0.1, lips: 0.1, cheeks: 0.08, ...GROWN };
const HIS: Partial<Face> = { jaw: 0.1, brow: 0.1, browLow: 0.08 };

/**
 * The features a face can be known by: the way, which end of it, how often, and for whom less or more. Each is
 * what you'd say of somebody: a big nose, a square jaw, eyes set wide.
 */
const FEATURES: readonly (readonly [Way, 1 | -1, number, Partial<Record<Kin | "her" | "him", number>>?])[] = [
  ["nose", 1, 3, { gulf: 1.6, arab: 1.4, seAsian: 0.2, her: 0.5 }], ["nose", -1, 1.2, { seAsian: 2, gulf: 0.4 }],
  ["noseWide", 1, 2, { african: 1.6, seAsian: 1.4 }], ["noseWide", -1, 1.2, { western: 1.5 }],
  ["noseTip", 1, 1.6, { southAsian: 1.5 }], ["noseUp", 1, 1.6, { western: 1.6, seAsian: 1.3, gulf: 0.5 }], ["noseUp", -1, 1, { gulf: 1.4, arab: 1.3 }],
  ["jaw", 1, 2.4, { her: 0.5 }], ["jaw", -1, 1.6, { him: 0.6, her: 0.6 }],
  ["round", 1, 2.2, { her: 0.5 }], ["long", 1, 2.2], ["long", -1, 1],
  ["cheeks", 1, 2, { seAsian: 1.4, african: 1.3 }], ["cheeks", -1, 0.8],
  ["eyes", 1, 1.8], ["eyes", -1, 1.6],
  ["lips", 1, 2, { african: 1.4, southAsian: 1.2 }], ["lips", -1, 1.8, { western: 1.5, african: 0.3 }],
  ["chin", 1, 2, { her: 0.8 }], ["chin", -1, 1.6, { her: 0.6 }],
  ["apart", 1, 1.6], ["apart", -1, 1.6],
  ["hooded", 1, 1.8, { gulf: 1.4, seAsian: 0.4 }], ["wideEyes", 1, 1.8, { southAsian: 1.3, her: 0.6 }], ["wideEyes", -1, 1, { seAsian: 0.3 }],
  ["bags", 1, 1.4], ["brow", 1, 2, { her: 0.25, gulf: 1.3 }], ["brow", -1, 0.8],
  ["browLow", 1, 1.8, { her: 0.5 }], ["browLow", -1, 1.6],
  ["mouthWide", 1, 1.8], ["mouthWide", -1, 1.4], ["mouthLow", 1, 1.2], ["mouthLow", -1, 0.9],
  ["ears", 1, 1.6, { her: 0 }], ["forehead", 1, 1.6, { her: 0 }], ["forehead", -1, 1], ["pointed", 1, 1.6, { her: 1.2 }],
];
export const FEATURE_COUNT = FEATURES.length;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** roughly bell-shaped round 0, about a third of 1 wide, within -1 … 1 */
const bell = (r: () => number) => (r() + r() + r() - 1.5) / 1.5;
const choose = <T>(r: () => number, list: readonly (readonly [number, T])[]): T => {
  let sum = 0;
  for (const [w] of list) sum += w;
  let x = r() * sum;
  for (const [w, t] of list) { x -= w; if (x <= 0) return t; }
  return list[list.length - 1]![1];
};

export interface FaceOf {
  kin: Kin;
  sex: Sex;
  years: number;
  /** their build: how heavy, how thin (0 … 1 each) */
  heavy?: number;
  thin?: number;
  who?: Persona;
  /** out in the sun: eyes narrowed against it (0 … 1) */
  glare?: number;
  /** without features of their own pushed far (they're given by hand) */
  plain?: boolean;
}

/** what a face is known by: which of FEATURES, the strongest first (none: an even face) */
export interface Drawn {
  ways: number[];
  /** indices into FEATURES: what you'd know them by */
  known: number[];
}

/** how old a face looks, 0 … 1, by years */
export const oldAt = (years: number): number => clamp((years - 32) / 40, 0, 1);

/** how far out a feature is that somebody is known by, at least */
export const FAR = 0.45;

/** Somebody's face: one number a way, in the kit's order. */
export function faceFor(r: () => number, o: FaceOf): Drawn {
  const f = Object.fromEntries(WAYS.map(w => [w, 0])) as Face, her = o.sex === "female";
  // ---- the bones of where they're from, and their own spread round them
  const mean = choose(r, KIN[o.kin].map(([k, m]) => [k, m] as const));
  for (const w of WAYS) {
    if (ASKEW.includes(w) || RESTS.includes(w) || w === "old") continue;
    const m = mean[w] ?? 0;
    // (a share of the kit's whole faces: the East Asian one never all of it, which narrows the eyes to a line)
    if (WHOLE.includes(w)) { f[w] = clamp(m ? m + bell(r) * 0.3 : Math.max(0, bell(r) * 0.16 - 0.02), 0, w === "asian" ? 0.8 : 1); continue; }
    // (a woman's nose and brow lie nearer the middle than her brother's)
    f[w] = (her && (w === "nose" || w === "brow" || w === "jaw") && m > 0 ? m * 0.5 : m) + ((her ? HERS : HIS)[w] ?? 0) + bell(r) * 0.45;
    f[w] = clamp(f[w], -0.6, 0.6);
  }
  // ---- what they're known by: one feature or two, far out
  const count = r() < 0.12 ? 0 : r() < 0.62 ? 1 : 2, n = o.plain ? 0 : count, known: number[] = [];
  for (let k = 0; k < n; k++) {
    // (not the same way twice)
    const list = FEATURES.map((ft, i) => [known.some(j => FEATURES[j]![0] === ft[0]) ? 0 : ft[2] * (ft[3]?.[o.kin] ?? 1) * (ft[3]?.[her ? "her" : "him"] ?? 1), i] as const);
    const i = choose(r, list), [way, sign] = FEATURES[i]!;
    known.push(i);
    // (the second is less than the first; a woman's are a little less far out)
    // (to the end of what the kit's shapes were made for, never past it: past it is a caricature)
    f[way] = sign * (0.8 + 0.2 * r()) * (k ? 0.85 : 1) * (her ? 0.92 : 1);
  }
  // ---- age and build
  const old = oldAt(o.years);
  f.old = Math.round(old * (0.75 + 0.25 * r()) * 100) / 100;
  f.bags = clamp(f.bags + old * 0.45, -1, 1);
  f.hooded = clamp(f.hooded + old * 0.2, -1, 1);
  f.ears = clamp(f.ears + old * 0.15, -1, 1);
  const heavy = o.heavy ?? 0, thin = o.thin ?? 0;
  f.full = clamp(heavy * 0.65 - thin * 0.5 + bell(r) * 0.2, -0.8, 0.8);
  f.round = clamp(f.round + heavy * 0.2 - thin * 0.15, -1, 1);
  f.cheeks = clamp(f.cheeks + thin * 0.3, -1, 1);
  // ---- no face is the same on both sides: a little everywhere, and mostly one thing more
  for (const w of ASKEW) f[w] = bell(r) * 0.36;
  if (r() < 0.75) f[ASKEW[Math.floor(r() * ASKEW.length) % ASKEW.length]!] = (r() < 0.5 ? -1 : 1) * (0.3 + 0.3 * r());
  // ---- how it rests
  const p = o.who, glare = o.glare ?? 0.5;
  const rest: Record<string, number> = {
    squint: clamp(0.04 + 0.22 * glare + 0.08 * old + bell(r) * 0.2, 0, 0.4),
    smile: clamp(0.12 + (p ? 0.7 * (p.sociable - 0.5) + 0.5 * (0.45 - p.heavy) : 0) + bell(r) * 0.4, 0, 0.5),
    press: clamp(0.08 + (p ? 0.6 * (p.careful - 0.5) + 0.5 * (p.hurry - 0.45) : 0) + bell(r) * 0.4, 0, 0.5),
    frown: clamp(0.06 + (p ? 0.7 * (p.heavy - 0.5) + 0.4 * (p.bold - 0.55) : 0) + bell(r) * 0.4, 0, 0.5),
  };
  // (one of the mouth's and brow's at a time shows; the others only colour it)
  const main = (["smile", "press", "frown"] as const).reduce((a, b) => (rest[b]! > rest[a]! ? b : a));
  for (const w of ["smile", "press", "frown"] as const) f[w] = rest[w]! * (w === main ? 1 : 0.35);
  f.squint = rest.squint!;
  aged(f, o.sex, o.years);
  const ways = settled(WAYS.map(w => Math.round(f[w] * 100) / 100), o.sex);
  // (known by what's still far out once the face is settled: a feature the limits took back is no longer one)
  return { ways, known: known.filter(i => (ways[INDEX[FEATURES[i]![0]]] ?? 0) * FEATURES[i]![1] >= FAR) };
}

/**
 * What years do to a woman's face beyond the kit's `old`. A man's photographed skin is an old man's from his
 * mid-fifties, lines and all; hers stays a woman of forty's, so her age has to be in the shape or it's nowhere:
 * all of `old` there is, the lips thinned and drawn in, pouches under the eyes, the lids and the tip of the
 * nose come down, the upper lip longer, the cheeks fallen in under the bone and gone to the jaw.
 */
export function aged(f: Face, sex: Sex, years: number): void {
  const far = clamp((years - 52) / 18, 0, 1);
  if (sex !== "female" || !far) return;
  const to = (w: Way, v: number, by = far) => { f[w] = clamp(f[w] + (v - f[w]) * by, -1, 1); };
  f.old = Math.round(Math.max(f.old, 0.7 + 0.3 * far) * 100) / 100;
  to("bags", 1, 0.8 * far);
  to("lips", -0.8, 0.8 * far);
  to("mouthLow", 0.6, 0.6 * far);
  to("hooded", 0.6, 0.7 * far);
  to("noseTip", 0.6, 0.5 * far);
  to("cheeks", -0.5, 0.5 * far);
  to("full", 0.35, 0.4 * far);
  to("wideEyes", -0.2, 0.6 * far);
  to("eyes", -0.3, 0.6 * far);
  to("browLow", 0.3, 0.4 * far);
  f.smile *= 1 - 0.5 * far;
}

/**
 * A face kept believable (its ways in place): each within what the kit's shapes were made for; no wider than
 * a face gets (a strong jaw, a round face and a heavy one don't add up); eyes that stay open under a heavy
 * lid, a squint and a smile. (What's worn on the head is bound to the skin under it and moves with the face:
 * a headscarf, a cap or a hairline sets no limit of its own.)
 */
export function settled(ways: number[], sex?: Sex): number[] {
  const get = (w: Way) => ways[INDEX[w]] ?? 0, set = (w: Way, v: number) => { ways[INDEX[w]] = Math.round(v * 100) / 100; };
  for (let i = 0; i < ways.length; i++) ways[i] = clamp(ways[i] ?? 0, -1, 1);
  // (a face at rest: half a smile at most, never a grin held all day)
  for (const w of ["smile", "press", "frown"] as const) set(w, clamp(get(w), 0, 0.5));
  // (grown, not a child or a doll: big eyes, a round skull, a high forehead, a small jaw, chin and nose are each
  // somebody's own, but together they're an infant's proportions; so they share one allowance, a woman's less
  // than a man's because her head starts nearer them)
  const her = sex === "female";
  if (her) for (const [w, most] of [["round", 0.5], ["wideEyes", 0.6], ["forehead", 0.4], ["ears", 0.1]] as const) set(w, Math.min(get(w), most));
  const young = () => CHILDLIKE.reduce((a, [w, by]) => a + Math.max(0, get(w) * Math.sign(by)) * Math.abs(by), 0), room = her ? 0.95 : 1.25, is = young();
  if (is > room) for (const [w, by] of CHILDLIKE) if (get(w) * by > 0) set(w, (get(w) * room) / is);
  const wide = Math.max(0, get("jaw")) + Math.max(0, get("round")) + Math.max(0, get("full"));
  if (wide > 1.2) for (const w of ["jaw", "round", "full"] as const) if (get(w) > 0) set(w, (get(w) * 1.2) / wide);
  // (a heavy lid, a squint and a smile each close the eye a little: together no more than half way, the squint
  // going first, then the smile; and the kit's heaviest lid nearly shuts the eye by itself, so no lid is heavier than 0.6)
  set("hooded", Math.min(get("hooded"), 0.6));
  const shut = () => Math.max(0, get("hooded")) * 0.8 + get("squint") + Math.max(0, get("smile")) * 0.3;
  if (shut() > 0.5) set("squint", Math.max(0, get("squint") - (shut() - 0.5)));
  if (shut() > 0.5) set("smile", Math.max(0, get("smile") - (shut() - 0.5) / 0.3));
  if (shut() > 0.5) set("hooded", Math.max(0, get("hooded") - (shut() - 0.5) / 0.8));
  // (and narrow eyes are still open eyes: what narrows them gives way, the passing things first, until seven
  // tenths of the plain face's opening is left)
  for (const w of ["squint", "smile", "eyes", "wideEyes"] as const) {
    const short = NARROWEST - eyeOpen(ways), by = OPENS[w]!;
    if (short > 0 && get(w) * by < 0) set(w, Math.abs(get(w) * by) > short ? get(w) + short / by : 0);
  }
  // (nor do they stare: what widens them gives way past a quarter more than the plain opening)
  for (const w of ["wideEyes", "eyes"] as const) {
    const over = eyeOpen(ways) - WIDEST, by = OPENS[w]!;
    if (over > 0 && get(w) > 0) set(w, Math.max(0, get(w) - over / by));
  }
  return ways;
}

/** how narrow and how wide eyes get, as shares of the plain face's opening */
export const NARROWEST = 0.7, WIDEST = 1.25;
/** what makes a face a child's when there's too much of it together: the way (its sign) and how much it counts */
const CHILDLIKE: readonly (readonly [Way, number])[] = [["wideEyes", 0.8], ["eyes", 0.5], ["round", 0.7], ["forehead", 0.6], ["jaw", -0.7], ["chin", -0.5], ["nose", -0.3]];

/**
 * How far each way at 1 opens the eye, as a share of the plain face's opening: measured on the kit's lids
 * (the women's and the men's heads agree within 0.06), and held to them by a test.
 */
export const OPENS: Partial<Record<Way, number>> = { wideEyes: 0.62, squint: -0.56, eyes: 0.23, long: 0.12, smile: -0.12, asian: -0.11, hooded: -0.1, old: -0.065 };

/** how open a face's eyes are: 1 on the plain face, 0 shut */
export function eyeOpen(ways: readonly number[]): number {
  let open = 1;
  for (const [w, by] of Object.entries(OPENS) as [Way, number][]) open += (ways[INDEX[w]] ?? 0) * by;
  return open;
}

/** the features a face described by hand is known by: those pushed furthest (0.8 or more), as FEATURES has them */
export function featuresOf(named: Partial<Face>): number[] {
  return (Object.entries(named) as [Way, number][]).filter(([w, v]) => Math.abs(v) >= 0.8 && !WHOLE.includes(w)).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .map(([w, v]) => FEATURES.findIndex(f => f[0] === w && f[1] === Math.sign(v))).filter(i => i >= 0).slice(0, 2);
}

/** what a face is known by, in words: "nose+", "jaw-" (for counting who looks like whom) */
export const knownAs = (d: Drawn): string => d.known.map(i => FEATURES[i]![0] + (FEATURES[i]![1] > 0 ? "+" : "-")).sort().join(" ") || "even";

/** one way of a face, by name */
export const wayOf = (ways: readonly number[], w: Way): number => ways[INDEX[w]] ?? 0;
/** a face from the ways named (the rest 0): for people described by hand */
export function faceOf(named: Partial<Face>): number[] {
  return WAYS.map(w => named[w] ?? 0);
}

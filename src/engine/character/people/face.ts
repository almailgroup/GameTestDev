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
  "squint", "smile", "press", "frown", "tilt", "size", "own",
  // (a child's head, in place of "own": childFace.ts)
  "child", "little",
] as const;
export type Way = (typeof WAYS)[number];
export type Face = Record<Way, number>;
const INDEX = Object.fromEntries(WAYS.map((w, i) => [w, i])) as Record<Way, number>;

/**
 * How far each way may go on a man and on a woman ([in, out] each): as far as it's still somebody you might meet, found by
 * looking at both ends of every one on both heads. A woman's jaw, chin and brow go less far than a man's, or she's her
 * brother; the features go further than the skull's outlines, or everybody is a box or an egg with one face on it.
 */
const REACH: Partial<Record<Way, readonly [man: readonly [number, number], woman: readonly [number, number]]>> = {
  african: [[0, 0.8], [0, 0.8]], asian: [[0, 0.8], [0, 0.8]],
  nose: [[-0.6, 0.95], [-0.6, 0.7]], noseWide: [[-0.5, 0.95], [-0.45, 0.75]], noseTip: [[-0.4, 0.95], [-0.35, 0.75]], noseUp: [[-0.7, 0.9], [-0.6, 0.9]],
  jaw: [[-0.6, 0.85], [-0.45, 0.2]], chin: [[-0.4, 0.8], [-0.35, 0.5]], pointed: [[-0.6, 0.8], [-0.4, 0.6]], cheeks: [[-0.7, 0.9], [-0.6, 0.75]],
  round: [[-0.5, 0.8], [-0.45, 0.35]], long: [[-0.5, 0.8], [-0.5, 0.7]], full: [[-0.6, 0.9], [-0.45, 0.5]], forehead: [[-0.6, 0.8], [-0.6, 0.4]],
  eyes: [[-0.8, 0.9], [-0.6, 0.9]], apart: [[-0.7, 0.8], [-0.6, 0.7]], hooded: [[-0.6, 0.6], [-0.5, 0.6]], wideEyes: [[-0.6, 0.6], [-0.45, 0.5]], bags: [[-0.6, 1], [-0.6, 0.8]], tilt: [[-0.7, 0.8], [-0.6, 0.9]],
  brow: [[-0.6, 0.9], [-0.5, 0.35]], browLow: [[-0.7, 0.8], [-0.7, 0.35]],
  lips: [[-0.6, 0.8], [-0.7, 0.4]], mouthWide: [[-0.7, 0.9], [-0.6, 0.8]], mouthLow: [[-0.6, 0.8], [-0.6, 0.6]],
  ears: [[-0.7, 0.8], [-0.7, 0.1]], size: [[-0.4, 1], [-0.3, 0.6]],
  askewBrow: [[-0.6, 0.6], [-0.6, 0.6]], askewEye: [[-0.6, 0.6], [-0.6, 0.6]], askewNose: [[-0.6, 0.6], [-0.6, 0.6]], askewMouth: [[-0.6, 0.6], [-0.6, 0.6]], askewJaw: [[-0.6, 0.6], [-0.6, 0.6]],
  // (a face at rest: half a smile at most, never a grin held all day; and hardly a frown: a street of them is a stern one)
  smile: [[0, 0.5], [0, 0.5]], press: [[0, 0.4], [0, 0.35]], frown: [[0, 0.4], [0, 0.3]], squint: [[0, 0.4], [0, 0.4]],
};
/** how far a way goes on them, towards one end of it */
export const reach = (w: Way, her: boolean, sign: number): number => { const [lo, hi] = REACH[w]?.[her ? 1 : 0] ?? [-1, 1]; return sign < 0 ? -lo : hi; };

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
    [3, { african: 0.55, long: 0.35, cheeks: 0.35, nose: 0.2, forehead: 0.2, pointed: 0.15 }],
    [3, { african: 0.72, noseWide: 0.25, lips: 0.15, jaw: 0.2, round: 0.15 }],
    [2, { african: 0.65, round: 0.25, noseTip: 0.25, wideEyes: 0.15, mouthWide: 0.2 }],
  ],
  western: [
    [3, { long: 0.2, noseUp: 0.25, lips: -0.25, pointed: 0.15, forehead: 0.15 }],
    [3, { nose: 0.3, brow: 0.25, jaw: 0.2, lips: -0.1 }],
    [2, { round: 0.25, noseTip: 0.2, cheeks: 0.15, apart: 0.1, lips: -0.15 }],
  ],
};

/** How a woman's face and a man's differ from their plain ones (`own`: the kit's average man and woman): hardly at all. */
// (the kit's average woman has a small, very full mouth: most women's is wider and thinner)
const HERS: Partial<Face> = { brow: -0.1, browLow: 0.05, forehead: -0.3, lips: -0.42, mouthWide: 0.42, eyes: 0.15, bags: -0.2, jaw: -0.1, tilt: 0.1 };
const HIS: Partial<Face> = { jaw: 0.08, brow: 0.08 };

/**
 * The features a face can be known by: the way, which end of it, how often, and for whom less or more. Each is
 * what you'd say of somebody: a big nose, a square jaw, eyes set wide.
 */
const FEATURES: readonly (readonly [Way, 1 | -1, number, Partial<Record<Kin | "her" | "him", number>>?])[] = [
  ["nose", 1, 3, { gulf: 1.6, arab: 1.4, seAsian: 0.2, her: 0.5 }], ["nose", -1, 1.2, { seAsian: 2, gulf: 0.4 }],
  ["noseWide", 1, 2, { african: 1.6, seAsian: 1.4 }], ["noseWide", -1, 1, { western: 1.5, her: 0 }],
  ["noseTip", 1, 1.6, { southAsian: 1.5 }], ["noseUp", 1, 1.6, { western: 1.6, seAsian: 1.3, gulf: 0.5 }], ["noseUp", -1, 1, { gulf: 1.4, arab: 1.3 }],
  ["jaw", 1, 1.6, { her: 0 }], ["jaw", -1, 1.4, { him: 0.8, her: 0 }],
  ["round", 1, 1.6, { her: 0 }], ["long", 1, 1.6], ["long", -1, 1],
  ["cheeks", 1, 2, { seAsian: 1.4, african: 1.3 }], ["cheeks", -1, 0.8],
  ["eyes", 1, 1.8], ["eyes", -1, 1.6],
  ["lips", 1, 2, { african: 1.4, southAsian: 1.2, her: 0.5 }], ["lips", -1, 1.8, { western: 1.5, african: 0.3 }],
  ["chin", 1, 1.6, { her: 0.6 }],
  ["apart", 1, 1.6], ["apart", -1, 1.6],
  ["hooded", 1, 1.8, { gulf: 1.4, seAsian: 0.4 }], ["wideEyes", 1, 1.8, { southAsian: 1.3, her: 0.6 }], ["wideEyes", -1, 1, { seAsian: 0.3 }],
  ["bags", 1, 1.4], ["brow", 1, 2, { her: 0, gulf: 1.3 }], ["brow", -1, 0.8],
  ["browLow", 1, 1.4, { her: 0 }], ["browLow", -1, 1.6],
  ["mouthWide", 1, 1.8], ["mouthWide", -1, 1.4, { her: 0.4 }], ["mouthLow", 1, 1.2], ["mouthLow", -1, 0.9],
  ["ears", 1, 1.6, { her: 0 }], ["forehead", 1, 1.2, { her: 0 }], ["forehead", -1, 1], ["pointed", 1, 1.6, { her: 1.2 }],
  ["tilt", 1, 1.6, { her: 1.3, seAsian: 1.2 }], ["tilt", -1, 1.6],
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
  /** how broad across the shoulders (0: as anybody) */
  frame?: number;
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
/** heads look small on a tall, broad man: how much larger his is (a share of the kit's `size`), by his build */
const headFor = (heavy: number, frame: number): number => 0.35 * heavy + 0.45 * frame;

/** Somebody's face: one number a way, in the kit's order. */
export function faceFor(r: () => number, o: FaceOf): Drawn {
  const f = Object.fromEntries(WAYS.map(w => [w, 0])) as Face, her = o.sex === "female";
  // ---- the bones of where they're from, and their own spread round them
  const mean = choose(r, KIN[o.kin].map(([k, m]) => [k, m] as const));
  for (const w of WAYS) {
    if (ASKEW.includes(w) || RESTS.includes(w) || w === "old" || w === "size" || w === "own" || w === "child" || w === "little") continue;
    const m = mean[w] ?? 0;
    // (a share of the kit's whole faces: the East Asian one never all of it, which narrows the eyes to a line)
    if (WHOLE.includes(w)) { f[w] = clamp(m ? m + bell(r) * 0.3 : Math.max(0, bell(r) * 0.16 - 0.02), 0, reach(w, her, 1)); continue; }
    // (a woman's nose and brow lie nearer the middle than her brother's)
    f[w] = (her && (w === "nose" || w === "brow" || w === "jaw") && m > 0 ? m * 0.5 : m) + ((her ? HERS : HIS)[w] ?? 0) + bell(r) * (OUTLINE.includes(w) ? 0.42 : 0.7) * (her ? 1.25 : 1);
    // (three fifths of the way out at most: what's further is what they're known by)
    // (a woman's a little further: her limits are nearer)
    const most = her ? 0.75 : 0.62;
    f[w] = clamp(f[w], -most * reach(w, her, -1), most * reach(w, her, 1));
  }
  // ---- what they're known by: one feature or two, far out
  const count = r() < 0.1 ? 0 : r() < 0.62 ? 1 : 2, n = o.plain ? 0 : count, known: number[] = [];
  for (let k = 0; k < n; k++) {
    // (not the same way twice)
    const list = FEATURES.map((ft, i) => [known.some(j => FEATURES[j]![0] === ft[0]) ? 0 : ft[2] * (ft[3]?.[o.kin] ?? 1) * (ft[3]?.[her ? "her" : "him"] ?? 1), i] as const);
    const i = choose(r, list), [way, sign] = FEATURES[i]!;
    known.push(i);
    // (the second is less than the first)
    // (to the end of what's still a believable face, never past it: past it is a caricature)
    f[way] = sign * (0.8 + 0.2 * r()) * (k ? 0.85 : 1) * reach(way, her, sign);
  }
  // ---- age and build
  const old = oldAt(o.years);
  f.old = Math.round(old * (0.75 + 0.25 * r()) * 100) / 100;
  f.bags = clamp(f.bags + old * 0.45, -1, 1);
  f.hooded = clamp(f.hooded + old * 0.2, -1, 1);
  f.ears = clamp(f.ears + old * 0.15, -1, 1);
  const heavy = o.heavy ?? 0, thin = o.thin ?? 0;
  f.full = clamp(heavy * (her ? 0.4 : 0.7) - thin * 0.45 + bell(r) * 0.25, -0.6, 0.8);
  f.size = clamp(headFor(heavy, o.frame ?? 0) + bell(r) * 0.2, -0.4, 1);
  // (how much of the plain woman's own face she has: with all of it, every one had the same high arched brows over the same narrow jaw)
  f.own = her ? 0.6 + 0.4 * r() : 1;
  f.round = clamp(f.round + heavy * (her ? 0.1 : 0.2) - thin * 0.15, -1, 1);
  f.cheeks = clamp(f.cheeks + thin * 0.3, -1, 1);
  // ---- no face is the same on both sides: a little everywhere, and mostly one thing more
  for (const w of ASKEW) f[w] = bell(r) * 0.36;
  if (r() < 0.75) f[ASKEW[Math.floor(r() * ASKEW.length) % ASKEW.length]!] = (r() < 0.5 ? -1 : 1) * (0.3 + 0.3 * r());
  // ---- how it rests
  const p = o.who, glare = o.glare ?? 0.5;
  const rest: Record<string, number> = {
    squint: clamp(0.02 + 0.2 * glare + 0.06 * old + bell(r) * 0.2, 0, 0.35),
    smile: clamp(0.17 + (p ? 0.7 * (p.sociable - 0.5) + 0.5 * (0.45 - p.heavy) : 0) + bell(r) * 0.4, 0, 0.5),
    press: clamp(0.06 + (p ? 0.6 * (p.careful - 0.5) + 0.5 * (p.hurry - 0.45) : 0) + bell(r) * 0.4, 0, 0.35),
    frown: clamp(0.05 + (p ? 0.7 * (p.heavy - 0.5) + 0.4 * (p.bold - 0.55) : 0) + bell(r) * 0.4, 0, 0.32),
  };
  // (one of the mouth's and brow's at a time shows; the others only colour it)
  const main = (["smile", "press", "frown"] as const).reduce((a, b) => (rest[b]! > rest[a]! ? b : a));
  for (const w of ["smile", "press", "frown"] as const) f[w] = rest[w]! * (w === main ? 1 : 0.35);
  f.squint = rest.squint!;
  aged(f, o.sex, o.years);
  const ways = settled(WAYS.map(w => Math.round(f[w] * 100) / 100), o.sex);
  // (known by what's still far out once the face is settled: a feature the limits took back is no longer one)
  return { ways, known: known.filter(i => { const [w, sign] = FEATURES[i]!; return (ways[INDEX[w]] ?? 0) * sign >= FAR; }) };
}

/**
 * What years do to a woman's face beyond the kit's `old` and the lines and spots of an old skin (look.ts gives her
 * one from her late fifties): the lips thinned and drawn in, the lids and the tip of the nose come down a little,
 * the upper lip longer, the cheeks fallen in under the bone. Her brow stays where it was: brought down as well,
 * on this skin, it's her husband's face.
 */
export function aged(f: Face, sex: Sex, years: number): void {
  const far = clamp((years - 52) / 18, 0, 1);
  if (sex !== "female" || !far) return;
  const to = (w: Way, v: number, by = far) => { f[w] = clamp(f[w] + (v - f[w]) * by, -1, 1); };
  f.old = Math.round(Math.max(f.old, 0.7 + 0.3 * far) * 100) / 100;
  to("brow", -0.2, 0.8 * far);
  to("browLow", -0.1, 0.8 * far);
  to("jaw", 0, 0.5 * far);
  to("bags", 0.5, 0.6 * far);
  to("lips", -0.5, 0.6 * far);
  to("mouthLow", 0.45, 0.5 * far);
  to("hooded", 0.3, 0.5 * far);
  to("noseTip", 0.5, 0.4 * far);
  to("cheeks", -0.2, 0.4 * far);
  f.smile *= 1 - 0.5 * far;
}

/**
 * A face kept believable (its ways in place): each within what the kit's shapes were made for; no wider than
 * a face gets (a strong jaw, a round face and a heavy one don't add up); eyes that stay open under a heavy
 * lid, a squint and a smile. (What's worn on the head is bound to the skin under it and moves with the face:
 * a headscarf, a cap or a hairline sets no limit of its own.)
 */
export function settled(ways: number[], sex?: Sex): number[] {
  const get = (w: Way) => ways[INDEX[w]] ?? 0, set = (w: Way, v: number) => { ways[INDEX[w]] = Math.round(v * 100) / 100; }, her = sex === "female";
  for (const [i, w] of WAYS.entries()) ways[i] = clamp(ways[i] ?? 0, -reach(w, her, -1), reach(w, her, 1));
  // (grown, not a child or a doll: big eyes, a round skull, a high forehead, a small jaw, chin and nose are each
  // somebody's own, but together they're an infant's proportions; so they share one allowance, a woman's less
  // than a man's because her head starts nearer them)
  const young = () => CHILDLIKE.reduce((a, [w, by]) => a + Math.max(0, get(w) * Math.sign(by)) * Math.abs(by), 0), room = her ? 0.8 : 1.1, is = young();
  if (is > room) for (const [w, by] of CHILDLIKE) if (get(w) * by > 0) set(w, (get(w) * room) / is);
  // (the skull's outlines pull against each other or pile up into a box, an egg or a wedge: the strongest is theirs, and
  // the others share what's left; so do the nose's ways, and a full face with a strong jaw)
  for (const [group, most] of [[OUTLINE, her ? 1 : 1.25], [NOSE, her ? 1.05 : 1.45]] as const) {
    const top = group.reduce((a, b) => (Math.abs(get(b)) > Math.abs(get(a)) ? b : a)), first = Math.abs(get(top)), rest = group.reduce((a, w) => a + Math.abs(get(w)), 0) - first;
    if (first + rest > most) for (const w of group) if (w !== top) set(w, (get(w) * Math.max(0, most - first)) / rest);
  }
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
  // (nor do they stare: what widens them gives way past a sixteenth more than the average man's or woman's)
  for (const w of ["wideEyes", "eyes"] as const) {
    const over = eyeOpen(ways) - WIDEST, by = OPENS[w]!;
    if (over > 0 && get(w) > 0) set(w, Math.max(0, get(w) - over / by));
  }
  // (and where it's the skull that opens them, the lids rest a little lower)
  const wide = eyeOpen(ways) - WIDEST;
  if (wide > 0) set("squint", get("squint") - wide / OPENS.squint!);
  return ways;
}

/** the ways that are the head's outline, and the nose's */
const OUTLINE: readonly Way[] = ["jaw", "round", "long", "full", "forehead", "pointed", "chin"], NOSE: readonly Way[] = ["nose", "noseWide", "noseTip"];
/** how narrow and how wide eyes get, as shares of the kit's head's opening (the average man's and woman's, `own`, is 1.17) */
export const NARROWEST = 0.8, WIDEST = 1.24;
/** what makes a face a child's when there's too much of it together: the way (its sign) and how much it counts */
const CHILDLIKE: readonly (readonly [Way, number])[] = [["wideEyes", 0.8], ["eyes", 0.5], ["round", 0.7], ["forehead", 0.6], ["jaw", -0.7], ["chin", -0.5], ["nose", -0.3]];

/**
 * How far each way at 1 opens the eye, as a share of the plain face's opening: measured on the kit's lids
 * (the women's and the men's heads agree within 0.1), and held to them by a test.
 */
export const OPENS: Partial<Record<Way, number>> = { wideEyes: 0.48, squint: -0.55, eyes: 0.18, own: 0.17, long: 0.1, size: 0.1, smile: -0.12, asian: -0.1, hooded: -0.08, old: -0.06 };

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
  return WAYS.map(w => named[w] ?? (w === "own" ? 1 : 0));
}

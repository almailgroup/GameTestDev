import { rng } from "../params";
import { eyeOpen, KIN, NARROWEST, WAYS, WIDEST, type Face, type Kin, type Way } from "./face";

/**
 * A child's face. The head under it is a real child's (the kit's `child` and `little`: about eleven and about four, those between
 * some of each), not a grown-up's made small; over that each is somebody: one of the faces below, with a good deal of another in it,
 * the bones of where their family is from, one thing of their own, and nothing a grown-up's has (no hollow cheeks, no heavy
 * brow, no bags, no lines).
 */
export type Look = Partial<Face>;

/** the faces girls and boys are drawn from: what you'd know each by */
export const GIRLS_FACES: Record<string, Look> = {
  button: { round: 0.75, full: 0.55, nose: -0.5, noseUp: 0.6, noseWide: -0.1, eyes: 0.2, mouthWide: -0.45, lips: 0.25, chin: -0.3, forehead: -0.2 },
  oval: { long: 0.6, round: -0.35, full: -0.25, nose: 0.2, noseUp: -0.1, noseWide: -0.3, eyes: 0.1, mouthWide: 0.2, lips: -0.2, chin: 0.3, browLow: -0.3 },
  heart: { pointed: 0.85, cheeks: 0.35, long: -0.1, eyes: 0.55, noseTip: -0.35, noseWide: -0.35, lips: 0.35, mouthWide: -0.35, apart: 0.2, tilt: 0.45 },
  broad: { jaw: 0.35, round: 0.2, long: -0.35, noseWide: 0.6, noseTip: 0.3, apart: 0.55, eyes: -0.2, mouthWide: 0.65, lips: 0.4, mouthLow: 0.15 },
  sleepy: { hooded: 0.6, eyes: -0.25, wideEyes: -0.2, full: 0.55, noseTip: 0.55, noseUp: 0.15, tilt: -0.55, lips: 0.45, mouthWide: -0.1, mouthLow: -0.2, forehead: 0.15 },
  fine: { noseWide: -0.45, noseTip: -0.4, nose: -0.15, lips: -0.6, mouthWide: -0.1, apart: -0.55, eyes: 0.3, chin: 0.1, long: 0.1, full: -0.1, pointed: 0.35, noseUp: 0.5 },
  bright: { eyes: 0.85, wideEyes: 0.3, browLow: -0.55, tilt: 0.1, noseTip: 0.2, mouthWide: 0.5, lips: 0.1, long: -0.35, chin: -0.35, cheeks: 0.15 },
  proud: { nose: 0.75, noseTip: 0.3, noseUp: -0.45, long: 0.3, browLow: 0.25, tilt: 0.3, lips: 0.25, mouthLow: 0.3, apart: -0.2, cheeks: 0.25, jaw: 0.15 },
};
export const BOYS_FACES: Record<string, Look> = {
  round: { round: 0.7, full: 0.65, nose: -0.4, noseUp: 0.45, noseTip: 0.3, eyes: 0, mouthWide: -0.3, lips: 0.2, ears: 0.1, chin: -0.25 },
  ears: { ears: 0.95, long: 0.3, full: -0.4, round: -0.3, nose: -0.35, noseUp: 0.6, noseWide: -0.2, eyes: 0.45, mouthWide: 0.75, lips: -0.35, apart: 0.3, chin: -0.3 },
  square: { jaw: 0.75, long: -0.3, noseWide: 0.4, nose: 0.1, eyes: -0.35, browLow: 0.35, mouthWide: 0.4, lips: -0.2, chin: 0.3, apart: 0.25, ears: 0 },
  long: { long: 0.8, nose: 0.55, noseUp: -0.3, noseTip: 0.2, round: -0.4, full: -0.3, apart: -0.45, eyes: 0.05, mouthLow: 0.3, lips: 0.1, chin: 0.35, ears: 0.35 },
  wide: { cheeks: 0.4, noseWide: 0.75, noseTip: 0.45, lips: 0.65, mouthWide: 0.3, apart: 0.5, eyes: 0.25, round: 0.2, long: -0.2, ears: -0.3 },
  doe: { eyes: 0.85, wideEyes: 0.25, browLow: -0.45, pointed: 0.7, noseWide: -0.35, noseTip: -0.3, mouthWide: -0.35, lips: 0.35, tilt: 0.25, ears: 0.2 },
  drowsy: { hooded: 0.6, tilt: -0.6, eyes: -0.2, full: 0.4, noseTip: 0.6, noseUp: -0.2, lips: 0.4, mouthLow: -0.25, forehead: 0.25, ears: -0.2, round: 0.15 },
  pixie: { noseUp: 0.9, nose: -0.5, noseTip: -0.4, tilt: 0.65, long: -0.45, pointed: 0.5, lips: -0.5, mouthWide: 0.25, eyes: 0.1, ears: 0.6, full: -0.2, chin: 0.1 },
};
/** what tells one from another of the same face, and how far it may go on a child ([in, out]) */
const REACH: Partial<Record<Way, readonly [number, number]>> = {
  nose: [-0.7, 0.8], noseWide: [-0.4, 0.95], noseTip: [-0.5, 0.75], noseUp: [-0.5, 0.6], jaw: [-0.5, 0.8], round: [-0.5, 0.9], long: [-0.6, 0.9], cheeks: [-0.4, 0.5], full: [-0.5, 0.8],
  eyes: [-0.45, 0.95], lips: [-0.5, 0.35], chin: [-0.5, 0.5], pointed: [-0.5, 0.95], apart: [-0.7, 0.75], hooded: [-0.5, 0.6], wideEyes: [-0.4, 0.45], browLow: [-0.7, 0.45], mouthWide: [-0.6, 0.8],
  mouthLow: [-0.4, 0.25], ears: [-0.5, 1], forehead: [-0.6, 0.3], tilt: [-0.7, 0.8], african: [0, 0.75], asian: [0, 0.75], size: [-0.25, 0.25],
  askewBrow: [-0.4, 0.4], askewEye: [-0.35, 0.35], askewNose: [-0.4, 0.4], askewMouth: [-0.4, 0.4], askewJaw: [-0.35, 0.35], smile: [0, 0.5], squint: [0, 0.2],
};
/** (what of a grown face's bones a child's has already: less of the nose and the brow than of the rest) */
const SOONER: Partial<Record<Way, number>> = { african: 1, asian: 1, nose: 0.4, brow: 0, jaw: 0.3, hooded: 0.5, long: 0.5, cheeks: 0.4 };
const bell = (r: () => number) => (r() + r() + r() - 1.5) / 1.5;

export interface ChildFace { ways: number[]; /** which of the faces above it's drawn from: most of it, and the rest */ known: readonly [string, string] }

/**
 * The face of a girl or a boy of so many years (5 … 12) whose family is from there. Which of the faces above goes by turns with the
 * seed: those of a family, a camp or a playground have seeds an odd step apart, and so no two of up to eight the same.
 */
export function childFace(seed: number, girl: boolean, years: number, from: Kin): ChildFace {
  // (boys' differ less on the kit's boy than the same amounts do on its girl)
  const strong = girl ? 1 : 1.2, r = rng(Math.imul(seed ^ 0x51c3a7, 0x9e3779b1) >>> 0), faces = girl ? GIRLS_FACES : BOYS_FACES, names = Object.keys(faces);
  const f = Object.fromEntries(WAYS.map(w => [w, 0])) as Face, a = Math.abs(Math.trunc(seed)) % names.length, b = (a + 1 + Math.floor(r() * (names.length - 1))) % names.length;
  const some = 0.15 + 0.5 * r(), mean = KIN[from][Math.floor(r() * KIN[from].length)]![1];
  for (const [w, [lo, hi]] of Object.entries(REACH) as [Way, readonly [number, number]][]) {
    const kin = (mean[w] ?? 0) * (SOONER[w] ?? 0.6);
    f[w] = strong * ((faces[names[a]!]![w] ?? 0) * (1 - some * 0.35) + (faces[names[b]!]![w] ?? 0) * some * 0.85) + kin + (hi - lo) * (w === "african" || w === "asian" ? 0.05 : 0.38) * bell(r);
    f[w] = Math.min(hi, Math.max(lo, f[w]));
  }
  // (never pinched, tired or stern)
  f.bags = -0.6; f.brow = -0.35; f.squint = 0.05 * r(); f.smile = 0.1 + 0.3 * r();
  // how old: a younger child's is rounder, its nose and chin less; from eleven on a little of the grown one shows
  const small = Math.min(1, Math.max(0, (13 - years) / 9)), grown = Math.min(0.2, Math.max(0, (years - 11.5) * 0.12));
  f.little = small; f.child = 1 - small - grown; f.own = grown;
  f.nose -= 0.1 * small;
  // (the little head is wide and round as it is, with hardly a nose, and a girl's lips are full already; thinner than this the lower one went in behind the teeth)
  for (const w of ["full", "round", "jaw", "cheeks", "noseUp"] as const) f[w] *= f[w] > 0 ? 1 - 0.55 * small : 1;
  if (girl) f.lips = Math.max(-0.35, Math.min(0.1, f.lips - 0.25));
  // (a child's mouth is narrow on the kit's heads as it is: narrower still, it was pursed)
  f.mouthWide = Math.min(0.8, Math.max(girl ? 0.05 : -0.1, f.mouthWide * 0.75 + (girl ? 0.35 : 0.15)));
  // (a face a little long is a child's; much longer, with a long nose or hollow cheeks, it was a grown-up's)
  const less = girl ? 0.45 : 0.6; for (const w of ["long", "nose", "mouthLow", "chin"] as const) f[w] *= f[w] > 0 ? less : 1;
  f.nose = Math.min(girl ? 0.1 : 0.25, f.nose); f.noseUp = Math.max(girl ? 0 : -0.15, f.noseUp); f.full = Math.max(-0.1, f.full + 0.15 * (1 - small)); f.round = Math.max(-0.2, f.round);
  if (girl) f.smile += 0.1;
  // (open eyes, never a stare)
  const ways = WAYS.map(w => Math.round(f[w] * 100) / 100), eye = WAYS.indexOf("wideEyes");
  for (let k = 0; k < 6 && eyeOpen(ways) > WIDEST; k++) ways[eye]! -= 0.1;
  for (let k = 0; k < 6 && eyeOpen(ways) < NARROWEST + 0.08; k++) ways[eye]! += 0.1;
  return { ways, known: [names[a]!, names[b]!] };
}
/** how old a child so tall looks, cm: five at 109, twelve at 150 */
export const yearsAt = (tall: number): number => Math.min(12, Math.max(5, 5 + (tall - 109) / 41 * 7));

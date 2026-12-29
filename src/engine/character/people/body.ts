import { HEIGHT, type Sex } from "../params";
import type { Persona } from "../persona";
import type { Kin } from "./face";

/**
 * What body somebody has: how tall, and their build as the kit's six shapes (heavy, thin, belly, frame,
 * aged, muscle; tools/people/figure.py). Builds are told apart from across a street, so they're drawn
 * wide: not a bell round "average" but the kinds of body there are: slight, lean, solid, a paunch on thin
 * legs, heavy all over; how many of each goes by where people are from, their sex, their age and their work.
 *
 * How heavy is ONE number, shared with who they are (persona.ts `heavy`): the one who treads heavily and
 * tires is the one with the weight to carry.
 */

export interface Build {
  /** cm */
  height: number;
  heavy: number;
  thin: number;
  belly: number;
  frame: number;
  aged: number;
  muscle: number;
  /** -1 thin … 1 heavy: the one number the rest of the game reads */
  weight: number;
  shoulders: number;
  legs: number;
  arms: number;
  head: number;
  /** the kind of body, in a word (for counting them) */
  kind: BuildKind;
}
export type BuildKind = "slight" | "lean" | "average" | "solid" | "paunch" | "heavy";

/** how tall men and women are where they're from, cm: the mean, and how far one in three is from it */
const TALL: Record<Kin, Record<Sex, readonly [number, number]>> = {
  gulf: { male: [173, 6.8], female: [159.5, 6.2] },
  arab: { male: [172.5, 6.8], female: [159.5, 6.2] },
  southAsian: { male: [167.5, 6.6], female: [154.5, 6] },
  seAsian: { male: [164.5, 6.2], female: [152.5, 5.6] },
  african: { male: [172.5, 7.2], female: [160.5, 6.6] },
  western: { male: [178.5, 7], female: [165, 6.6] },
};

/**
 * How many are slight, and how many big (a paunch or heavy, 0.6 or more of it), among grown men of 30 to 60;
 * the rest lie between. Women, the young, and people whose work is on their feet all day shift it (below).
 */
const BUILDS: Record<Kin, { slight: number; big: number }> = {
  gulf: { slight: 0.08, big: 0.42 },
  arab: { slight: 0.1, big: 0.4 },
  southAsian: { slight: 0.24, big: 0.16 },
  seAsian: { slight: 0.26, big: 0.1 },
  african: { slight: 0.2, big: 0.18 },
  western: { slight: 0.12, big: 0.3 },
};

export interface BuildOf {
  kin: Kin;
  sex: Sex;
  years: number;
  /** who they are: their weight is read from it (none: drawn here) */
  who?: Persona;
  /** work done on their feet or with their arms (a labourer, a rider), out running: slimmer */
  labour?: boolean;
  jogging?: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** two dice: -1 … 1, the middle likeliest, the ends there */
const tri = (r: () => number) => r() + r() - 1;
/** a bell (mean 0, one in three further than 1 from it), never further out than 2.6 */
const gauss = (r: () => number) => clamp(Math.sqrt(-2 * Math.log(1 - r() * 0.9999)) * Math.cos(2 * Math.PI * r()), -2.6, 2.6);

/**
 * Where somebody stands among everybody by weight, 0 (the lightest) … 1: from their persona's `heavy`, with
 * what age and energy put into it taken out again (persona.ts: two dice, then those), so that it's even.
 */
export function weightRank(p: Persona): number {
  const b = clamp((p.heavy + 0.15 - 0.25 * p.age + 0.3 * (p.energy - 0.5)) / 1.1, 0, 1);
  return b < 0.5 ? 2 * b * b : 1 - 2 * (1 - b) * (1 - b);
}

/** Somebody's body. */
export function buildFor(r: () => number, o: BuildOf): Build {
  const her = o.sex === "female", [mean, sd] = TALL[o.kin][o.sex];
  const height = Math.round(clamp(mean + gauss(r) * sd, HEIGHT.min, HEIGHT.max));
  // ---- how many are slight and how many big, for someone like them
  const b = BUILDS[o.kin];
  // (people fill out from their twenties to their fifties, and the very old grow thin again)
  const by = o.years < 30 ? 0.45 + 0.055 * (o.years - 20) : o.years < 62 ? 1 + 0.012 * (o.years - 30) : Math.max(0.7, 1.38 - 0.03 * (o.years - 62));
  const work = o.jogging ? 0.2 : o.labour ? 0.3 : 1;
  const big = clamp(b.big * by * work * (her ? 0.9 : 1), 0.02, 0.6);
  const slight = clamp(b.slight * (o.years < 30 ? 1.35 : o.years > 68 ? 1.5 : 1) * (o.jogging || o.labour ? 1.5 : 1) * (her ? 1.15 : 1), 0.04, 0.6);
  // ---- where they stand by weight, and what kind of body that makes
  const u = o.who ? weightRank(o.who) : r(), own = r(), other = r();
  let heavy = 0, thin = 0, belly = 0, kind: BuildKind;
  const lean = slight + (1 - slight - big) * 0.38, average = slight + (1 - slight - big) * 0.7;
  if (u < slight) { kind = "slight"; thin = 0.45 + 0.55 * (1 - u / slight); }
  else if (u < lean) { kind = "lean"; thin = 0.4 * (1 - (u - slight) / (lean - slight)); }
  else if (u < average) { kind = "average"; heavy = 0.24 * ((u - lean) / (average - lean)); belly = other * 0.2; }
  else if (u < 1 - big) { kind = "solid"; const k = (u - average) / (1 - big - average); heavy = 0.25 + 0.3 * k; belly = other * 0.3; }
  else {
    // big: a paunch on ordinary limbs (men past thirty most of all), or heavy all over, or both
    const k = (u - (1 - big)) / big, paunchy = own < (her ? 0.25 : o.years > 32 ? 0.5 : 0.3);
    if (paunchy) { kind = "paunch"; belly = 0.6 + 0.4 * k; heavy = other * 0.3; }
    else { kind = "heavy"; heavy = 0.6 + 0.4 * k; belly = clamp(other * 0.5 - 0.1, 0, 1.3 - heavy); }
  }
  heavy = Math.round(heavy * 100) / 100; thin = Math.round(thin * 100) / 100; belly = Math.round(Math.min(belly, 1.3 - heavy) * 100) / 100;
  // ---- frame: narrow to broad, from all across the range; the heavy are broader, the slight narrower
  const frame = Math.round(clamp(tri(r) * 0.95 + (her ? -0.05 : 0.1) + 0.3 * heavy - 0.3 * thin + (o.kin === "seAsian" ? -0.12 : o.kin === "western" || o.kin === "african" ? 0.08 : 0), -1, 1) * 100) / 100;
  // ---- muscle: the young, the men, and those whose work it is; all the way up for some
  const fit = r(), gym = r() < (her ? 0.08 : o.years < 40 ? 0.22 : 0.08);
  const muscle = Math.round(clamp((gym ? 0.6 + 0.4 * fit : fit * 0.6) * (her ? 0.6 : 1) * (o.years > 60 ? 0.5 : 1) + (o.labour ? 0.25 : 0) + (o.jogging ? 0.2 : 0) - 0.3 * heavy, 0, 1) * 100) / 100;
  // ---- an old body: from the fifties, some sooner than others
  const aged = Math.round(clamp((o.years - 50 + gauss(r) * 5) / 26, 0, 1) * 100) / 100;
  return {
    height, heavy, thin, belly, frame, aged, muscle, kind,
    weight: Math.round((heavy > 0 || belly > 0.3 ? clamp(heavy + 0.55 * Math.max(0, belly - 0.2), 0, 1) : -thin) * 100) / 100,
    // (the bones go with the frame; the rest is theirs)
    shoulders: Math.round(clamp(0.55 * frame + tri(r) * 0.55, -1, 1) * 100) / 100,
    legs: Math.round(tri(r) * 100) / 100,
    arms: Math.round(clamp(tri(r) * 0.9, -1, 1) * 100) / 100,
    head: Math.round(clamp(tri(r) * 0.85 - 0.2 * (height - mean) / sd * 0.3, -1, 1) * 100) / 100,
  };
}

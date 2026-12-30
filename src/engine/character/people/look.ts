import { fromSeed, rng, type BodyParams, type Look, type Sex } from "../params";
import { personaOf, type Persona, type PersonaKind } from "../persona";
import { buildFor, type Build, type BuildKind } from "./body";
import { HER_OLD, type Figure } from "./build";
import { castPerson } from "./cast";
import { DRESSES, type Dress, type DressName, type Slot, type Trade } from "./dresses";
import { MORE_MIX, SEASONS } from "./dressesMore";
import { faceFor, featuresOf, knownAs, settled, WAYS, type Face, type Kin, type Way } from "./face";
import type { FabricName } from "./fabric";
import { gulfDress, type Country, type GulfDress, type Headway } from "./gulf";
import type { Laid } from "./laid";
import { PATTERN, SLOT, type PatternName, type SlotName } from "./material";
import { bloodHex, FOLK, lipsHex, palmHex, retone, skinHex, toneFor, type EyeName } from "./tone";

export { DRESSES, type DressName } from "./dresses";
export { FOLK };
export { WAYS };

/**
 * Who is out in Kuwait and what they wear: all of it data, to be tuned here and in the files beside this
 * one (dresses.ts: the clothes and their colours; face.ts, tone.ts, body.ts: faces, colouring, builds;
 * cast.ts: the people with names, who are always at their places).
 *
 * Kuwait is about a third Kuwaiti, a quarter from other Arab countries and two fifths from South and
 * South-East Asia; on foot in the street it is fewer Kuwaitis than that (they drive) and more of the men
 * who came to work. Kuwaiti men mostly wear the dishdasha (white, and grey, navy, brown or camel in
 * the winter) with a ghutra or shemagh held by an agal, a gahfiya, or nothing on the head; many
 * Kuwaiti women a black abaya and a hijab, some a niqab, some neither. Everyone else, and plenty of
 * Kuwaitis, wear what people wear anywhere, and what their work gives them.
 *
 * A person is drawn in this order, each from the one before: where they're from and whether a man or a
 * woman (POP, by the kind of place, the district and the hour); how old (AGES); who they are (persona.ts,
 * from the same seed and that age); what they wear (MIX, by what suits them); their body (body.ts: its
 * weight is the persona's); their colouring (tone.ts); their face (face.ts); and the colours of their clothes
 * (dresses.ts). The shares are from general knowledge of the country, not from a census.
 */

export type Place = "street" | "souq" | "corniche" | "mall" | "homes" | "offices" | "works" | "mosque" | "patrol";
export type Group = Kin;
/** what a neighbourhood is like: where Kuwaiti families live, where Arab or Asian families and bachelors rent, where labour is housed, the towers */
export type District = "kuwaiti" | "arab" | "asian" | "labour" | "city" | "mixed";
type Weighted<T> = readonly (readonly [number, T])[];

export const GROUPS = ["gulf", "arab", "southAsian", "seAsian", "african", "western"] as const satisfies readonly Group[];
const SEXES = ["male", "female"] as const satisfies readonly Sex[];

/** a slot's colour, as it's put on a person */
export interface SlotPaint {
  colour: string;
  /** where the picture's mask, or the pattern, says */
  second?: string;
  pattern?: PatternName;
  /** how big the pattern repeats, m */
  size?: number;
  rough?: number;
  /** what cloth it is (none said: what is usual there, material.ts) */
  cloth?: FabricName;
  /** how much of a metal it is, 0 … 1 (a watch, a buckle, a gold frame) */
  metal?: number;
}

/** everything the material needs */
export interface Paint {
  /** (the slots material.ts doesn't know yet are carried, and wait for it) */
  slots: Partial<Record<SlotName | Slot, SlotPaint>>;
  /** the head's hair, as it's seen from a few steps off (with the grey in it) */
  hair: string;
  /** how strongly each shows on the face, 0 … 1 */
  brows: number;
  /** the second of the two shapes of eyebrow there are */
  otherBrows?: boolean;
  /** and how fine they are, 0 (as they grew) … 1 */
  fineBrows?: number;
  scalp: number;
  /** what covers it, if it isn't hair: the band under a hijab */
  scalpColour?: string;
  beard: number;
  tache: number;
  /** the lips' colour and how much of it is laid over the photograph's (their own, or painted) */
  lips?: string;
  lipsBy?: number;
  /** skin: how much melanin (0 very fair … 1 very dark) and the undertone (-1 pink … 1 golden, olive) */
  melanin?: number;
  undertone?: number;
  /** where the blood shows (the skin picture's redness), and how much of it does, 0 … 1 */
  blood?: string;
  flush?: number;
  /** palms and soles */
  palm?: string;
  /** the iris, the ring round the pupil, how dark the rim (0 … 1), the whites */
  iris?: string;
  iris2?: string;
  limbal?: number;
  sclera?: string;
  /** eyebrows, the beard and the grey hairs among both; how many of the head's and the beard's hairs are grey, 0 … 1 */
  brow?: string;
  beardHair?: string;
  greyHair?: string;
  grey?: number;
  beardGrey?: number;
  /** freckles 0 … 1; how many moles (0 … 3) and a number to place them by */
  freckles?: number;
  /** a child's skin (material.ts) */
  smooth?: number;
  moles?: number;
  marks?: number;
  /** how dusty their clothes are from the ground up, 0 … 1 */
  dust?: number;
}

/** what's known of somebody besides their looks: for whoever counts, tells them apart or gives them a life */
export interface About {
  /** years old */
  years: number;
  build: BuildKind;
  /** what their face is known by ("nose+ jaw-"; "even": nothing much) */
  known: string;
  eye: EyeName;
  beard: BeardKind;
  /** which of their dress's sets of colours (and whether winter's) */
  way: number;
  trade: Trade;
  /** the one word for who they are (persona.ts) */
  is: PersonaKind;
  /** (a robed man) where in the Gulf he's from, and how he wears what's on his head (gulf.ts) */
  country?: Country;
  headway?: Headway;
  /** he has prayer beads on him: held as he tells them (animation/Bearing.ts), never lying on a hand that hangs */
  beads?: true;
}

/** What someone wears and the face they have: plain data, from a seed. */
export interface Wear {
  dress: DressName;
  group: Group;
  /** (the pieces by name, as the kit has them: what it hasn't yet was left out or stood in for when they were drawn) */
  figure: Omit<Figure, "sex" | "heavy" | "thin" | "muscle" | "belly" | "frame" | "aged">;
  paint: Paint;
  about?: About;
  /** one of the people with names (cast.ts), by theirs */
  cast?: string;
  /** made before the kit was here: what they were made from (`afresh`) */
  early?: { seed: number; where: Where; fix?: Fixed };
}

// ---- who is about ----------------------------------------------------------------------------------

/**
 * Out of a hundred people on foot at each kind of place, how many are men and how many women from each
 * part of the world (they need not add up to 100). On the pavement most are men who came to work; in a mall
 * or a souq in the evening, families. At the works hardly a woman.
 */
export const POP: Record<Place, Record<Group, readonly [men: number, women: number]>> = {
  street: { gulf: [21, 12.5], arab: [16, 8], southAsian: [25, 6], seAsian: [3, 6], african: [1.6, 1], western: [0.8, 0.5] },
  homes: { gulf: [20, 14], arab: [10, 6], southAsian: [22, 7], seAsian: [2, 9], african: [1, 2.5], western: [0.6, 0.4] },
  souq: { gulf: [26, 16], arab: [14, 9], southAsian: [18, 5], seAsian: [2, 4], african: [1, 1], western: [1.2, 1] },
  mosque: { gulf: [44, 5], arab: [22, 2.5], southAsian: [20, 1], seAsian: [1.5, 0.5], african: [2, 0.3], western: [0.2, 0] },
  mall: { gulf: [20, 22], arab: [12, 13], southAsian: [9, 5], seAsian: [3, 9], african: [0.8, 1], western: [1.5, 1.5] },
  corniche: { gulf: [14, 10], arab: [16, 10], southAsian: [17, 5], seAsian: [4, 8], african: [1.5, 1], western: [2.5, 2] },
  offices: { gulf: [24, 13], arab: [22, 10], southAsian: [16, 4], seAsian: [2, 3.5], african: [0.6, 0.4], western: [2.2, 1] },
  works: { gulf: [3, 0.1], arab: [14, 0.4], southAsian: [70, 0.3], seAsian: [5, 0.3], african: [4, 0.05], western: [0.5, 0] },
  // (a patrol's officers)
  patrol: { gulf: [75, 0], arab: [25, 0], southAsian: [0, 0], seAsian: [0, 0], african: [0, 0], western: [0, 0] },
};

/** what a district does to that: times as many of each */
const DISTRICT: Record<District, Partial<Record<Group, number>>> = {
  kuwaiti: { gulf: 1.6, arab: 0.8, southAsian: 0.75, western: 0.8 },
  arab: { gulf: 0.45, arab: 1.7, southAsian: 1.1 },
  asian: { gulf: 0.3, arab: 0.8, southAsian: 1.9, seAsian: 1.3, african: 1.3 },
  labour: { gulf: 0.15, arab: 0.6, southAsian: 2.2, seAsian: 0.8, african: 1.4, western: 0.2 },
  city: { western: 1.5, arab: 1.1 },
  mixed: {},
};

/** the ages people are counted in: the young (18 to 29), the grown (30 to 44), the middle-aged (45 to 59), the old (60 on) */
export const BANDS = [[18, 29], [30, 44], [45, 59], [60, 80]] as const;
/** out of a hundred of each, how many are of each age (those who came to work are of working age) */
export const AGES: Record<Group, Record<Sex, readonly [number, number, number, number]>> = {
  gulf: { male: [30, 30, 24, 16], female: [32, 32, 24, 12] },
  arab: { male: [26, 40, 26, 8], female: [30, 40, 24, 6] },
  southAsian: { male: [32, 46, 20, 2], female: [30, 45, 22, 3] },
  seAsian: { male: [34, 46, 18, 2], female: [36, 46, 17, 1] },
  african: { male: [38, 44, 16, 2], female: [38, 44, 16, 2] },
  western: { male: [14, 42, 36, 8], female: [16, 44, 33, 7] },
};
/** and what the kind of place does to that */
const PLACE_AGES: Record<Place, readonly [number, number, number, number]> = {
  street: [1, 1, 1, 1], homes: [1, 1, 1, 1.3], souq: [0.8, 1, 1.2, 1.5], mosque: [0.7, 1, 1.3, 1.8],
  mall: [1.4, 1, 0.8, 0.6], corniche: [1.3, 1, 0.9, 0.8], offices: [0.9, 1.2, 1, 0.3], works: [1.1, 1, 0.8, 0.15], patrol: [1, 1.2, 0.5, 0],
};

/** the parts of a day: who's out changes with them */
export type Hours = "dawn" | "morning" | "noon" | "afternoon" | "evening" | "night";
export const hoursAt = (hour: number): Hours => {
  const h = ((hour % 24) + 24) % 24;
  return h < 4.5 ? "night" : h < 7 ? "dawn" : h < 11 ? "morning" : h < 15.5 ? "noon" : h < 18.5 ? "afternoon" : h < 23 ? "evening" : "night";
};
interface ByHour { group?: Partial<Record<Group, number>>; women?: number; ages?: readonly [number, number, number, number]; trade?: Partial<Record<Trade, number>> }
/**
 * At dawn the men off to the sites, those back from the first prayer and the runners; in office hours the offices;
 * at noon the heat keeps people in; in the evening families come out; at night the young, the riders and the guards.
 */
const HOURS: Record<Hours, ByHour> = {
  dawn: { group: { gulf: 0.7 }, women: 0.5, ages: [0.8, 1, 1.2, 1.5], trade: { labour: 2, sport: 2.5, office: 0.6 } },
  morning: { ages: [0.9, 1, 1, 1.1], trade: { office: 1.5, labour: 1.3, service: 1.2 } },
  noon: { group: { gulf: 0.8 }, women: 0.85, trade: { office: 1.2, labour: 0.8, sport: 0.3 } },
  afternoon: { ages: [1.1, 1, 1, 1] },
  evening: { group: { gulf: 1.25 }, women: 1.3, ages: [1.3, 1, 0.9, 0.8], trade: { office: 0.4, labour: 0.4, sport: 1.6 } },
  night: { women: 0.5, ages: [1.6, 1, 0.6, 0.4], trade: { office: 0.2, labour: 0.3, rider: 1.8, guard: 1.6, sport: 0.6 } },
};

/**
 * What's worn at each kind of place, before who's wearing it is counted (times how well it suits them,
 * dresses.ts `groups` and `ages`): relative weights.
 */
export const MIX: Record<Place, Partial<Record<DressName, number>>> = {
  patrol: { officer: 1 },
  street: {
    dishdasha: 9, dishdashaShemagh: 5, dishdashaCap: 1.5, dishdashaBare: 3, galabeya: 2,
    teeJeans: 10, polo: 9, shirt: 9, office: 4, suit: 1, sweater: 2, sport: 1, kameez: 4, coverall: 2, hiVis: 2, rider: 2, capTee: 4,
    guard: 1.5, attendant: 1, cleaner: 2, retail: 1.5, scrubsM: 0.4, kitchen: 1,
    abaya: 7, niqab: 2, abayaColour: 4, abayaOpen: 4, dressHijab: 3, tunicHijab: 4, dress: 2, teeJeansF: 4, blouse: 3, blouseHijab: 2, salwar: 2, saree: 1,
    uniformF: 3, uniformHijab: 1.5, scrubsF: 0.6, daraa: 0.6, sportHijab: 0.5,
  },
  homes: {
    dishdasha: 10, dishdashaShemagh: 6, dishdashaCap: 3, dishdashaBare: 5, galabeya: 3,
    teeJeans: 7, polo: 6, shirt: 6, office: 1, sweater: 2, sport: 3, kameez: 4, coverall: 1.5, hiVis: 1, rider: 3, capTee: 3,
    guard: 1, attendant: 0.5, cleaner: 2, kitchen: 0.5,
    abaya: 8, niqab: 2.5, abayaColour: 5, abayaOpen: 3, dressHijab: 3, tunicHijab: 3, dress: 2, teeJeansF: 5, blouse: 1, blouseHijab: 1, salwar: 3, saree: 1.5, sportF: 1,
    uniformF: 6, uniformHijab: 3, scrubsF: 0.3, daraa: 2.5, sportHijab: 1,
  },
  souq: {
    dishdasha: 18, dishdashaShemagh: 13, dishdashaCap: 4, dishdashaBare: 4, galabeya: 3,
    teeJeans: 6, polo: 5, shirt: 7, office: 1, sweater: 1.5, kameez: 7, coverall: 1, capTee: 2,
    guard: 0.5, cleaner: 1.5, retail: 3, kitchen: 2,
    abaya: 13, niqab: 5, abayaColour: 6, abayaOpen: 3, dressHijab: 4, tunicHijab: 3, dress: 1, teeJeansF: 2, salwar: 3, saree: 2,
    uniformF: 2, uniformHijab: 1, daraa: 2.5,
  },
  mosque: {
    dishdasha: 24, dishdashaShemagh: 16, dishdashaCap: 9, dishdashaBare: 6, galabeya: 5,
    teeJeans: 4, polo: 4, shirt: 8, kameez: 12, sweater: 1, abaya: 5, niqab: 2, dressHijab: 1.5, abayaColour: 1.5, uniformHijab: 0.3, daraa: 0.5,
  },
  mall: {
    dishdasha: 13, dishdashaShemagh: 5, dishdashaBare: 5,
    teeJeans: 11, polo: 8, shirt: 7, office: 3, suit: 1.5, sweater: 3, capTee: 3,
    guard: 2.5, retail: 5, cleaner: 1.5, kitchen: 1,
    abaya: 10, niqab: 2.5, abayaColour: 8, abayaOpen: 6, dressHijab: 4, tunicHijab: 5, dress: 5, teeJeansF: 8, blouse: 5, blouseHijab: 3, salwar: 1.5, saree: 1,
    uniformF: 3, uniformHijab: 1.2, daraa: 0.3, sportHijab: 0.5,
  },
  corniche: {
    dishdasha: 7, dishdashaShemagh: 3, dishdashaBare: 4, galabeya: 0.5,
    teeJeans: 10, polo: 6, shirt: 5, sweater: 2, sport: 11, capTee: 5, kameez: 2,
    guard: 0.5, attendant: 0.5, cleaner: 1.5,
    abaya: 6, niqab: 1, abayaColour: 5, abayaOpen: 3, dressHijab: 2, tunicHijab: 4, dress: 3, teeJeansF: 6, salwar: 2, saree: 1, sportF: 7,
    uniformF: 2.5, uniformHijab: 1, sportHijab: 5,
  },
  offices: {
    dishdasha: 17, dishdashaShemagh: 6, dishdashaBare: 2,
    teeJeans: 3, polo: 5, shirt: 8, office: 16, suit: 6, sweater: 1, coverall: 1, hiVis: 1, rider: 2,
    guard: 3, cleaner: 1.5, retail: 1, scrubsM: 2.5, kitchen: 0.5,
    abaya: 5, niqab: 0.7, abayaColour: 5, abayaOpen: 3, dressHijab: 3, tunicHijab: 3, blouse: 8, blouseHijab: 6, dress: 1, teeJeansF: 1,
    uniformF: 1, uniformHijab: 0.5, scrubsF: 5,
  },
  works: {
    coverall: 26, hiVis: 26, teeJeans: 8, polo: 7, shirt: 9, capTee: 9, kameez: 5, rider: 2, office: 1.5, dishdasha: 2,
    guard: 2, cleaner: 3, attendant: 3, kitchen: 1.5, galabeya: 0.5,
    // (few, and from the offices there)
    blouseHijab: 0.3, tunicHijab: 0.3, abaya: 0.3, blouse: 0.25, teeJeansF: 0.2, scrubsF: 0.2, uniformF: 0.2,
  },
};
for (const p of Object.keys(MIX) as Place[]) Object.assign(MIX[p], MORE_MIX[p]);

/** at the wheel: more Kuwaitis, more men, no motorcycle riders or joggers (times the street's own mix) */
const DRIVERS: Partial<Record<DressName, number>> = {
  rider: 0, sport: 0, sportF: 0, sportHijab: 0, hiVis: 0.2, coverall: 0.3, cleaner: 0.1, attendant: 0.3, kitchen: 0.5, uniformF: 0.2, uniformHijab: 0.2, galabeya: 0.5, guard: 0.6,
  dishdasha: 2, dishdashaShemagh: 2, dishdashaBare: 1.6, salwar: 0.2, saree: 0.1,
};
const DRIVING: Record<Sex, Partial<Record<Group, number>>> = { male: { gulf: 1.9, southAsian: 0.8 }, female: { gulf: 1.6, southAsian: 0.25, seAsian: 0.4, african: 0.3 } };

/** who a person's errand makes them: a jogger is dressed for it */
const JOGGERS: Partial<Record<DressName, number>> = { sport: 6, sportF: 3, sportHijab: 2 };

const NAMES = Object.keys(DRESSES) as DressName[];

// ---- a person from a seed ------------------------------------------------------------------------

const choose = <T>(r: () => number, list: Weighted<T>): T => {
  let sum = 0;
  for (const [w] of list) sum += w;
  let x = r() * sum;
  for (const [w, t] of list) { x -= w; if (x <= 0 && w > 0) return t; }
  for (let i = list.length - 1; i >= 0; i--) if (list[i]![0] > 0) return list[i]![1];
  return list[list.length - 1]![1];
};
const pickOf = <T>(r: () => number, list: readonly T[]): T => list[Math.floor(r() * list.length) % list.length]!;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

export interface Where {
  place?: Place;
  /** the cooler months: darker, heavier dishdashas, sweaters */
  winter?: boolean;
  jogging?: boolean;
  /** at the wheel of a car */
  driving?: boolean;
  /** getting on in years, or not (if it matters) */
  elder?: boolean;
  /** only a man or a woman */
  sex?: Sex;
  /** (the place isn't known for certain yet: it will be in a moment) */
  unsure?: boolean;
  /** in this, whatever people wear there */
  dress?: DressName;
  /** from there, whoever is about */
  group?: Group;
  /** this old */
  years?: number;
  /** the hour of the day, 0 … 24 (none: any) */
  hour?: number;
  /** what the neighbourhood is like (none: like the country) */
  district?: District;
  /** one of the people with names, who is here now (cast.ts) */
  cast?: string;
  /** dust in the air or a hard wind: more men wrap their headcloths round them */
  dusty?: boolean;
  /** an airport, a hotel: more of them are from elsewhere in the Gulf */
  travellers?: boolean;
}

/** a number for a seed's throws of one kind, so that changing how one thing is drawn doesn't change the rest */
const sub = (seed: number, k: number) => rng((Math.imul(seed ^ k, 0x2c1b3c6d) ^ (seed >>> 11)) >>> 0);

/** how many of each origin and sex are about there, as it is (all the reasons multiplied in) */
function whoAt(w: Where, dress?: Dress): Weighted<readonly [Group, Sex]> {
  const pop = POP[w.place ?? "street"], by = w.district ? DISTRICT[w.district] : {}, hrs = w.hour === undefined ? null : HOURS[hoursAt(w.hour)];
  const jog = w.jogging ? NAMES.filter(n => JOGGERS[n]) : null;
  const out: [number, readonly [Group, Sex]][] = [];
  for (const strict of [true, false]) {
    out.length = 0;
    let sum = 0;
    for (const g of GROUPS) for (const s of SEXES) {
      let k = strict ? pop[g][s === "male" ? 0 : 1] * (by[g] ?? 1) * (hrs?.group?.[g] ?? 1) * (s === "female" ? (hrs?.women ?? 1) : 1) * (w.driving ? (DRIVING[s][g] ?? 1) : 1) : 1;
      if ((w.sex && s !== w.sex) || (w.group && g !== w.group)) k = 0;
      if (dress) k *= dress.sex !== s ? 0 : w.group ? 1 : (dress.groups[g] ?? 0);
      else if (jog && !jog.some(n => DRESSES[n].sex === s && (DRESSES[n] as Dress).groups[g])) k = 0;
      out.push([k, [g, s]]);
      sum += k;
    }
    // (nobody like that there: then anybody like that)
    if (sum > 0) break;
  }
  return out;
}

/** how many of each age, for someone like them there */
function agesAt(w: Where, g: Group, s: Sex, dress?: Dress): number[] {
  const place = PLACE_AGES[w.place ?? "street"], hrs = w.hour === undefined ? null : HOURS[hoursAt(w.hour)];
  return AGES[g][s].map((k, i) => (w.elder === true ? (i === 3 ? 1 : 0) : k * place[i]! * (hrs?.ages?.[i] ?? 1) * (dress?.ages?.[i] ?? 1) * (w.elder === false && i === 3 ? 0 : 1)));
}

/** what someone of that origin, sex and age wears there, weighed */
function dressesAt(w: Where, g: Group, s: Sex, band: number): [number, DressName][] {
  const place = w.place ?? "street", m = w.jogging ? JOGGERS : MIX[place], hrs = w.hour === undefined ? null : HOURS[hoursAt(w.hour)];
  const of = (n: DressName, k: number): number => {
    const d: Dress = DRESSES[n];
    if (d.sex !== s) return 0;
    const season = n === "sweater" ? (w.winter ? 2.2 : 0) : n === "dishdashaShemagh" ? (w.winter ? 1.5 : 0.12) : n === "dishdasha" ? (w.winter ? 0.75 : 1.25) : n in SEASONS ? SEASONS[n as keyof typeof SEASONS]![w.winter ? 0 : 1] : 1;
    return k * season * (d.groups[g] ?? 0) * (d.ages?.[band] ?? 1) * (w.driving ? (DRIVERS[n] ?? 1) : 1) * (hrs?.trade?.[d.trade ?? "none"] ?? 1);
  };
  let out = (Object.entries(m) as [DressName, number][]).map(([n, k]) => [of(n, k), n] as [number, DressName]);
  // (nothing there for them: whatever they'd wear anywhere; at a mosque, what's worn to one)
  if (!out.some(([k]) => k > 0)) out = NAMES.map(n => [place === "mosque" && !MIX.mosque[n] ? 0 : of(n, 1), n] as [number, DressName]);
  // (and nothing of their own even so: what anybody would)
  if (!out.some(([k]) => k > 0)) out = NAMES.map(n => [DRESSES[n].sex === s && (place !== "mosque" || MIX.mosque[n]) ? 1 : 0, n] as [number, DressName]);
  return out;
}

const key = (w: Where) => [w.place ?? "street", +!!w.winter, +!!w.jogging, +!!w.driving, w.elder === undefined ? 2 : +w.elder, w.sex ?? "", w.group ?? "", w.district ?? "", w.hour === undefined ? "" : hoursAt(w.hour)].join();
const mixes = new Map<string, Weighted<DressName>>();

/** What's worn at a place: every dress, with the share of the people there who wear it (worked out, not counted). */
export function mixAt(w: Where): Weighted<DressName> {
  const k = key(w);
  let out = mixes.get(k);
  if (out) return out;
  const share = new Map<DressName, number>(), who = whoAt(w), all = who.reduce((a, [x]) => a + x, 0);
  for (const [n, [g, s]] of who) {
    if (!n) continue;
    const ages = agesAt(w, g, s), old = ages.reduce((a, b) => a + b, 0);
    ages.forEach((a, band) => {
      if (!a) return;
      const ds = dressesAt(w, g, s, band), sum = ds.reduce((x, [y]) => x + y, 0);
      if (sum > 0) for (const [x, d] of ds) if (x > 0) share.set(d, (share.get(d) ?? 0) + (n / all) * (a / old) * (x / sum));
    });
  }
  out = NAMES.filter(d => share.has(d)).map(d => [share.get(d)!, d] as const);
  mixes.set(k, out);
  return out;
}

/** How many of the people at a place are women, 0 … 1. */
export function womenShare(w: Where): number {
  let women = 0, all = 0;
  for (const [k, [, s]] of whoAt({ ...w, sex: undefined })) { all += k; if (s === "female") women += k; }
  return all ? women / all : 0;
}
/** How many of them are from each part of the world, 0 … 1 each. */
export function groupShares(w: Where): Record<Group, number> {
  const out = Object.fromEntries(GROUPS.map(g => [g, 0])) as Record<Group, number>, who = whoAt(w), all = who.reduce((a, [x]) => a + x, 0);
  for (const [k, [g]] of who) out[g] += k / all;
  return out;
}

// ---- the kit's pieces: which there are yet ---------------------------------------------------------

let has: ((name: string) => boolean) | null = null;
/** Tells the generator which pieces the kit has (once it's here), so that newer ones are worn where they exist. */
export function kitHas(test: ((name: string) => boolean) | null): void { has = test; made.clear(); mixes.clear(); }

/** Has the kit a piece by this name? (Not told what it has: no.) */
export const kitKnows = (name: string): boolean => !!has?.(name);

/** The pieces as they'll be worn: "new|old" the first the kit has (not known: the last), "piece?other" only with `other`; none twice. */
export function partsOf(parts: readonly string[]): string[] {
  const out: string[] = [];
  for (const part of parts) {
    const [chain, need] = part.split("?");
    if (need !== undefined && !has?.(need)) continue;
    const names = chain!.split("|"), n = names.find(x => has?.(x)) ?? names[names.length - 1]!;
    if (n && !(has && !has(n)) && !out.includes(n)) out.push(n);
  }
  return out;
}

/** no shorts, no helmet, no hi-vis vest: what men don't go to pray in */
const NOT_TO_PRAY = new Set(["shorts_m", "helmet_m", "hardhat_m", "vest_m"]);
/** Is someone dressed for a mosque: a woman's hair covered, a man in ordinary modest clothes? (Someone without the kit's clothes is.) */
export function modest(p: BodyParams): boolean {
  const w = p.look.wear;
  if (!w) return true;
  return DRESSES[w.dress].sex === "female" ? DRESSES[w.dress].hair === "covered" : !w.figure.parts.some(n => n.split("|").some(x => NOT_TO_PRAY.has(x)));
}

// ---- hair, beards, glasses, what's carried ---------------------------------------------------------

export type BeardKind = "trimmed" | "full" | "tache" | "goatee" | "strap" | "stubble" | "none";
/** how a beard is made: how strongly the painted beard and moustache show, how far they stand off the skin (m), and its piece */
const BEARDS: Record<BeardKind, { beard: number; tache: number; thick: number; lip: number; piece?: string }> = {
  // (the paint is the mass under every piece: at full strength wherever the piece lies)
  trimmed: { beard: 1, tache: 1, thick: 0.004, lip: 0.0035, piece: "beard_short" },
  full: { beard: 1, tache: 1, thick: 0.013, lip: 0.0035, piece: "beard_full" },
  tache: { beard: 0.1, tache: 1, thick: 0, lip: 0.0035, piece: "beard_tache" },
  // (cheeks all but bare: the painted beard is all of the jaw, the goatee only the chin)
  goatee: { beard: 0.14, tache: 1, thick: 0, lip: 0.0035, piece: "beard_goatee" },
  strap: { beard: 1, tache: 0.08, thick: 0.003, lip: 0, piece: "beard_strap" },
  stubble: { beard: 0.36, tache: 0.34, thick: 0, lip: 0 },
  none: { beard: 0.06, tache: 0.06, thick: 0, lip: 0 },
};

/** men's haircuts: the piece, and how far the painted hair under it stands off the scalp, m */
type Cut = readonly [piece: string, thick: number];
const CROP: Cut = ["hair_crop", 0.004], TIGHT: Cut = ["hair_tight", 0.005], FADE: Cut = ["hair_fade", 0.004], PART: Cut = ["hair_b", 0.008], BUZZ: Cut = ["hair_buzz", 0.003];
const QUIFF: Cut = ["hair_quiff", 0.008], FRINGE: Cut = ["hair_fringe", 0.008], CURLS: Cut = ["hair_curls", 0.008], CURLY: Cut = ["hair_curls_long", 0.012], WAVY: Cut = ["hair_wavy", 0.008];
const SLICK: Cut = ["hair_slick", 0.006], MOP: Cut = ["hair_mop", 0.01], AFRO: Cut = ["hair_afro", 0.012], TOP: Cut = ["hair_top", 0.008], THIN: Cut = ["hair_thin", 0.005], LONG: Cut = ["hair_long_m", 0.012], MIDDLE: Cut = ["hair_middle", 0.012];
const CUTS: Record<"tight" | "young" | "older" | "straight", Weighted<Cut>> = {
  tight: [[5, TIGHT], [1.6, BUZZ], [1.6, CURLS], [1.5, FADE], [1.3, AFRO], [1.8, TOP], [0.5, CURLY]],
  young: [[2.5, FADE], [2, CROP], [2, PART], [2, QUIFF], [1.4, FRINGE], [1.1, SLICK], [1.6, WAVY], [1, CURLS], [0.8, MOP], [0.8, BUZZ], [0.4, CURLY], [0.35, LONG], [0.45, MIDDLE]],
  older: [[3.2, CROP], [3.2, PART], [2, SLICK], [2.4, THIN], [0.9, WAVY], [0.8, BUZZ], [0.5, FRINGE], [0.5, QUIFF], [0.4, CURLS]],
  // (South-East Asian hair: straight, a fringe or a parting more than a quiff)
  straight: [[3, FRINGE], [2.5, PART], [2, CROP], [1.5, FADE], [1.2, MOP], [1, QUIFF], [0.9, MIDDLE], [0.6, BUZZ]],
};
/** which of a woman's hairstyles suit whom less or more */
const HERS: Partial<Record<Group | "old", Partial<Record<string, number>>>> = {
  old: { hair_bun: 2.5, hair_bob: 1.8, hair_pixie: 1.6, hair_long: 0.4, hair_wave: 0.6, hair_pony: 0.7, hair_cloud: 0.6, hair_ringlets: 0.5 },
  african: { hair_braid: 3, hair_bun: 2, hair_cloud: 9, hair_ringlets: 5, hair_long: 0.2, hair_wave: 0.3, hair_bob: 0.6, hair_pixie: 1.5 },
  seAsian: { hair_long: 1.6, hair_pony: 1.4, hair_wave: 0.6, hair_cloud: 0, hair_ringlets: 0.1 },
  southAsian: { hair_braid: 2, hair_bun: 1.4, hair_bob: 0.5, hair_pixie: 0.3, hair_cloud: 0.3, hair_ringlets: 0.6 },
  western: { hair_bob: 1.6, hair_pixie: 1.6, hair_braid: 0.5 },
  gulf: { hair_pixie: 0.5 },
};
/** how a ghutra's laid on and where the agal sits, by age: the peak and the tilt are young men's (times this under 35, and from 35) */
const SECONDS: Record<string, string> = { coverall_m_tape: "#cdd1d2", guard_m: "#26324a", chef_m: "#2a2a2e", scrubs_m: "#e2e2de", scrubs_f: "#e2e2de", kurta_m: "#d8cdb4", station_m: "#e8e8e4" };
const BY_AGE: Record<string, readonly [number, number]> = { ghutra_peak: [2.1, 0.2], ghutra_back: [1.2, 0.85], ghutra: [0.75, 1.2], agal_askew: [1.6, 0.5], agal_back: [1.2, 0.85] };

/** glasses: the frames there are (newer ones first, where the kit has them), by whose they are */
const FRAMES: Record<Sex, Weighted<string>> = {
  // (thick square acetate; 2 a thin metal rectangle; 3 thin round metal; 4 a heavy brow, thin under; 5 large and soft)
  male: [[3, "glasses_m"], [2.4, "glasses_m2|glasses_m"], [1.4, "glasses_m3|glasses_m"], [1.2, "glasses_m4|glasses_m"], [1, "glasses_m5|glasses_m"]],
  female: [[2.4, "glasses_f"], [2, "glasses_f2|glasses_f"], [1.6, "glasses_f3|glasses_f"], [0.8, "glasses_f4|glasses_f"], [2, "glasses_f5|glasses_f"]],
};
const SHADES: Record<Sex, Weighted<string>> = {
  // (thick; 2 the thin metal teardrop with a double bridge; 3 oversized)
  male: [[3, "shades_m"], [2.4, "shades_m2|shades_m"], [0.6, "shades_m3|shades_m"]],
  female: [[2.4, "shades_f"], [1.4, "shades_f2|shades_f"], [2.4, "shades_f3|shades_f"]],
};
/** frames of acetate: black, tortoise, navy, burgundy, clear; and of metal: gold, silver, gunmetal */
const ACETATES: Weighted<SlotPaint> = [
  [5, { colour: "#101013", rough: 0.3 }], [2.4, { colour: "#4a3222", rough: 0.35 }], [0.9, { colour: "#1c2438", rough: 0.3 }], [0.6, { colour: "#4a1c22", rough: 0.3 }], [0.6, { colour: "#b9b4a8", rough: 0.3 }],
];
const WIRES: Weighted<SlotPaint> = [[2, { colour: "#8a6f3a", rough: 0.25, metal: 0.9 }], [2, { colour: "#9a9da2", rough: 0.25, metal: 0.9 }], [1.6, { colour: "#3a3b3e", rough: 0.3, metal: 0.8 }]];
/** (the frames made of wire) */
const wired = (piece: string): boolean => /^(glasses_[mf][23]|shades_[mf]2)\b/.test(piece);
const LENS_TINTS = ["#1a1b1e", "#3a2a1e", "#27332a", "#2a3038", "#4a4a52"] as const;
const LEATHERS = ["#15120f", "#2a1b12", "#4a2f1c", "#6b4a2e", "#5b1f24", "#1c2438", "#c9bda6", "#8a6a4a"] as const;
const METALS: readonly SlotPaint[] = [{ colour: "#b8bcc2", rough: 0.3, metal: 1 }, { colour: "#c9a24a", rough: 0.3, metal: 1 }, { colour: "#2a2b2e", rough: 0.45, metal: 0.6 }, { colour: "#c88a6a", rough: 0.3, metal: 1 }];

interface Sort { sex: Sex; group: Group; years: number; dress: DressName; d: Dress; day: boolean; place: Place; over: boolean; cuff: boolean; robed: boolean }
/**
 * What people have on them besides their clothes (tools/people/carry.py): each a piece, and how many of whom
 * have it. They're asked for whether or not the kit has them yet (partsOf leaves out what it hasn't).
 */
const EXTRAS: readonly (readonly [string, (o: Sort) => number])[] = [
  // (a watch shows at the wrist below a dishdasha's, a kameez's or an abaya's cuff and on bare arms; a shirt's, a jacket's or a sweater's cuff comes down over it)
  ["watch", o => (o.cuff ? 0 : o.sex === "female" ? (o.d.trade === "care" ? 0.15 : 0.3) : o.d.trade === "labour" ? 0.12 : o.group === "gulf" || o.d.trade === "office" ? 0.55 : 0.38)],
  ["ring", o => (o.years > 26 ? 0.24 : 0.06)],
  // (in the breast pocket of a dishdasha: the kit's pen is fitted there and nowhere else)
  ["pen", o => (o.sex === "male" && /^dishdasha/.test(o.dress) ? 0.34 : 0)],
  // (nothing's worn in a hand: his beads, a phone or a bag there are the animation's to give; `About.beads` says who has some)
  ["misbaha", o => (o.sex === "male" && (o.group === "gulf" || o.group === "arab") && o.years > 32 ? (o.years > 58 ? 0.3 : o.years > 40 ? 0.14 : 0.05) * (o.place === "mosque" || o.place === "souq" ? 1.6 : 1) : 0)],
  // (her bag hangs on her shoulder: one is fitted over a blouse, a tunic or a T-shirt, the other over an abaya)
  ["shoulderbag", o => (o.sex !== "female" || !(o.over || o.robed) || o.d.trade === "sport" || o.d.trade === "care" ? 0 : o.years > 24 ? 0.36 : 0.2)],
  ["lanyard", o => (o.d.trade === "office" ? 0.3 : 0)],
  // (fitted over a shirt, a tunic or a sweater only: never on a robe, a suit or a kameez)
  // (no rucksacks: the kit's hangs off the back of anyone thinner than it was made on, its straps in the air)
  ["crossbag", o => (!o.over ? 0 : o.dress === "rider" ? 0.5 : o.d.trade === "sport" || o.d.trade === "labour" ? 0 : o.sex === "female" ? 0.18 : 0.07)],
  // (round a coverall; a hi-vis vest hangs over a belt and hides it)
  ["toolbelt", o => (o.dress === "coverall" ? 0.3 : 0)],
  ["shades_up", o => (o.day && o.d.hair === "shown" && o.years < 45 ? 0.05 : 0)],
];
/** what hangs on the shoulders; the pieces that come as a man's and a woman's; other names they've gone by */
const HUNG = /^(backpack|crossbag|shoulderbag)_/, STRAPPED = /^(backpack|crossbag|lanyard|toolbelt|shoulderbag)_/;
const SEXED = new Set(["watch", "ring", "lanyard", "backpack", "crossbag"]);
const ALSO: Record<string, string> = { handbag: "shoulderbag_f", handbag_f: "shoulderbag_f", shoulderbag: "shoulderbag_f", toolbelt: "toolbelt_m", pen: "pen_m" };
const EARS = WAYS.indexOf("ears");
/** sleeves whose cuffs come down over a watch */
const CUFFED = /^(shirt_m$|suit_m|coverall_m|sweater_m|blouse_f|tunic_f|dress_f)/;
/** what can have a bag fitted over it */
const UNDER_BAG = /^(tshirt_[mf]|polo_m|shirt_m|sweater_m|tunic_f|blouse_f)/, NOT_UNDER_BAG = /^(abaya|saree|dupatta|kameez|suit|vest|dishdasha|coverall|jacket|track|cardigan|shirt_m_open|hood)/;
/** a tie with no jacket over it */
const TIES = ["#5b1f24", "#1f2a44", "#3a3f47", "#2c4a3e", "#6a4a2a", "#4a3a5a"] as const;
/** a lanyard's ribbon */
const RIBBONS = ["#1c2438", "#8a1c22", "#1f4a36", "#15120f", "#2a4a7a"] as const;

// ---- the colours of their clothes ------------------------------------------------------------------

/** how big each pattern repeats, m: from, to */
const SIZES: Record<string, readonly [number, number]> = {
  hoops: [0.05, 0.12], stripes: [0.012, 0.03], plaid: [0.05, 0.1], check: [0.02, 0.04], print: [0.04, 0.09], dots: [0.018, 0.035], shemagh: [0.015, 0.018],
  shemaghBold: [0.027, 0.03], shemaghBorder: [0.014, 0.016], shemaghWorked: [0.021, 0.024], selfCheck: [0.014, 0.018], selfStripe: [0.02, 0.026],
  pinstripe: [0.008, 0.014], microcheck: [0.006, 0.01], melange: [0.01, 0.02],
};
/** how rough each slot's cloth is, where a dress doesn't say */
const ROUGH: Partial<Record<Slot, number>> = { top: 0.88, low: 0.88, shoe: 0.6, head: 0.85, over: 0.85, trim: 0.6, gear: 0.3 };

/** a set of colours, read: each slot's colour, second colour and pattern, and the pieces that go with it */
function readWay(text: string): { slots: Partial<Record<Slot, { colour: string; second?: string; pattern?: string }>>; parts: string[] } {
  const slots: Partial<Record<Slot, { colour: string; second?: string; pattern?: string }>> = {}, parts: string[] = [];
  for (const entry of text.split(";")) {
    const [slot, spec, ...pieces] = entry.trim().split(/\s+/);
    if (!slot || !spec) continue;
    const [colours, pattern] = spec.split(":"), [colour, second] = colours!.split("/");
    slots[slot as Slot] = { colour: colour!, ...(second ? { second } : {}), ...(pattern ? { pattern } : {}) };
    parts.push(...pieces);
  }
  return { slots, parts };
}

/** a colour a hair lighter or darker, warmer or cooler: no two shirts are quite one dye (white stays under its ceiling, black over its floor) */
function dyed(hex: string, r: () => number): string {
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255], light = (c[0]! * 0.3 + c[1]! * 0.59 + c[2]! * 0.11) / 255;
  const by = 1 + (r() - 0.5) * 0.24 * (light > 0.78 ? 0.125 : light < 0.2 ? 0.4 : 1), warm = (r() - 0.5) * 0.1 * (light > 0.78 ? 0.15 : 1);
  const out = [c[0]! * by * (1 + warm), c[1]! * by, c[2]! * by * (1 - warm)].map(v => Math.round(clamp(v, light < 0.2 ? 20 : 0, light > 0.82 ? 236 : 255)));
  return `#${out.map(v => v.toString(16).padStart(2, "0")).join("")}`;
}

/** everything about someone, as it was drawn */
interface Drawn {
  sex: Sex;
  group: Group;
  years: number;
  who: Persona;
  wear: Wear;
  body: Build;
  melanin: number;
}

/**
 * What's said of somebody by hand, over what their seed would have given (cast.ts, the player): anything not
 * said stays as drawn, so a description can be as short as "a big nose and a grey moustache".
 */
export interface Fixed {
  /** cm */
  height?: number;
  build?: Partial<Pick<Build, "heavy" | "thin" | "belly" | "frame" | "muscle" | "aged">>;
  /** the features their face is known by, by name (face.ts WAYS), -1 … 1 (held to what a face can be: face.ts `settled`) */
  face?: Partial<Face>;
  /** which photographed skin */
  tile?: number;
  /** melanin 0 … 1, undertone -1 … 1 */
  skin?: readonly [number, number];
  eyes?: EyeName;
  /** the hair as it grew, and how much of it has gone grey (0 … 1) */
  hairColour?: string;
  grey?: number;
  /** a hair piece (a man's only where his dress shows his hair), or bald, or shaved */
  hair?: string;
  beard?: BeardKind;
  /** the colours and the pieces that go with them (dresses.ts), in place of one of the dress's own; and in the cooler months */
  way?: string;
  winterWay?: string;
  /** more pieces, and pieces left off (each a name, or the start of one) */
  wears?: readonly string[];
  not?: readonly string[];
  /** on the nose, or not */
  glasses?: "glasses" | "shades" | "none";
  /** painted lips, or not */
  madeUp?: boolean;
  /** a robed man's country, and his way with his headcloth (gulf.ts); or just how it's laid, as it's written here */
  country?: Country;
  headway?: Headway;
  laid?: Laid;
}

const made = new Map<string, Drawn>();

function draw(seed: number, where: Where, fix?: Fixed): Drawn {
  const cacheKey = fix ? "" : `${seed}|${key(where)}|${where.dress ?? ""}|${where.years ?? ""}|${+!!where.dusty}${+!!where.travellers}|${where.hour === undefined ? "" : where.hour >= 7 && where.hour < 17.5}`;
  const was = fix ? undefined : made.get(cacheKey);
  if (was) return was;
  const place = where.place ?? "street", asked: Dress | undefined = where.dress ? DRESSES[where.dress] : undefined;
  // ---- who: where from, a man or a woman, how old
  const r = sub(seed, 0x3a51c7);
  const [group, sex] = choose(r, whoAt(where, asked)), man = sex === "male";
  const band = choose(r, agesAt(where, group, sex, asked).map((k, i) => [k, i] as const)), [from, to] = BANDS[band]!;
  // (the old are mostly not very old; `elder` is from 58)
  const t = r();
  let years = where.years ?? Math.floor(band === 3 ? (where.elder ? 58 : from) + t * t * (to - (where.elder ? 58 : from) + 1) : from + t * (to - from + 1));
  if (where.elder === false && where.years === undefined) years = Math.min(years, 57);
  const who = personaOf(seed, { age: ageOf(years) });
  // ---- what they wear
  const name = where.dress ?? choose(r, dressesAt(where, group, sex, band)), d: Dress = DRESSES[name];
  const trade = d.trade ?? "none";
  // ---- their body, their colouring, their face
  const body = rebuilt(buildFor(sub(seed, 0x51ed27), { kin: group, sex, years, who, labour: trade === "labour" || trade === "rider", jogging: where.jogging || trade === "sport" }), fix);
  const tone = retone(toneFor(sub(seed, 0x7f4a7c), { kin: group, sex, years, shown: d.hair === "shown" }), fix ?? {}, sex);
  const day = where.hour === undefined ? true : where.hour >= 7 && where.hour < 17.5;
  const face = faceFor(sub(seed, 0x2545f4), { kin: group, sex, years, heavy: clamp(body.heavy + 0.5 * body.belly), thin: body.thin, frame: body.frame, who, glare: where.hour === undefined ? 0.5 : day && place !== "mall" ? 0.85 : 0.1, plain: !!fix?.face });
  if (fix?.face) {
    for (const [w, v] of Object.entries(fix.face) as [Way, number][]) face.ways[WAYS.indexOf(w)] = v;
    settled(face.ways, sex);
    face.known = featuresOf(fix.face);
  }
  // which photographed skin: young, middle-aged, old, and a second young one (men's fourth and women's third are East Asian faces, women's old one the fifth)
  const q = sub(seed, 0x68e31d), east = q() < (group === "seAsian" ? 0.85 : group === "southAsian" ? 0.2 : 0.1);
  const tile = fix?.tile ?? (man ? (years > 54 ? 2 : years > 36 ? 1 : east ? 3 : 0) : years > 56 ? HER_OLD : years > 42 ? 1 : east ? 2 : q() < 0.5 ? 0 : 3);
  // ---- clothes: the set of colours, and the pieces that go with it
  const c = sub(seed, 0x1b873f);
  const wintry = !!where.winter && !!d.winter && c() < (d.winterShare ?? 0.5), ways = wintry ? d.winter! : d.ways;
  const wayAt = Math.floor(c() * ways.length) % ways.length, own = (where.winter && fix?.winterWay) || fix?.way, way = readWay(own ?? ways[wayAt]!);
  const parts: string[] = [...d.parts];
  for (const list of d.oneOf ?? []) {
    // (a woman's hair by her age and where she's from)
    const hers = !man && list.some(([, p]) => p[0]?.startsWith("hair_"));
    const first = (p: readonly string[]) => (p[0] ?? "").split("|")[0]!;
    parts.push(...choose(c, hers ? list.map(([k, p]) => [k * (HERS[group]?.[first(p)] ?? 1) * (years > 52 ? (HERS.old![first(p)] ?? 1) : 1), p] as const)
      : list.map(([k, p]) => [k * (BY_AGE[first(p)]?.[years < 35 ? 0 : 1] ?? 1), p] as const)));
  }
  parts.push(...way.parts);
  // a man of the Gulf in his robe: his country's way with it, and his own (someone described by hand keeps the colours he's described in, and the player how he has it on)
  const headed = parts.some(n => /^ghutra/.test(n)), robed = man && /^(dishdasha(Shemagh|Cap)?|bisht)$/.test(name) && (group === "gulf" || group === "arab") && !fix?.not?.includes("agal");
  const gulf: GulfDress | null = robed ? gulfDress(sub(seed, 0x3d4d51cb), {
    years, place, winter: !!where.winter, wintry, dusty: where.dusty, travellers: where.travellers, shemagh: name === "dishdashaShemagh", cap: name === "dishdashaCap",
    ...(name === "bisht" ? { country: "kuwait", headway: "back" } : { country: fix ? fix.country ?? "kuwait" : undefined, headway: fix?.headway ?? (fix?.wears?.some(n => n.startsWith("ghutra")) ? "back" : undefined) }),
  }) : null;
  if (gulf) {
    for (let i = parts.length - 1; i >= 0; i--) if (/^(ghutra|agal|gahfiya(?!_rim))/.test(parts[i]!) || (parts[i]!.startsWith("gahfiya_rim") && !/ghutra/.test(gulf.parts[0]!))) parts.splice(i, 1);
    parts.push(...gulf.parts);
    if (!own && name !== "bisht") {
      const [colours, pattern] = gulf.head.split(":"), [colour, second] = colours!.split("/"), [cord, gold] = gulf.gear.split("/");
      way.slots.head = { colour: colour!, ...(second ? { second } : {}), ...(pattern ? { pattern } : {}) };
      if (headed) way.slots.gear = { colour: cord!, ...(gold ? { second: gold } : {}) };
      if (gulf.robe) way.slots.top = { colour: gulf.robe };
    }
    if (gulf.trim) way.slots.trim = { colour: gulf.trim };
  }
  // ---- hair
  const h = sub(seed, 0x5f3759), drop = (start: string) => { for (let i = parts.length - 1; i >= 0; i--) if (parts[i]!.startsWith(start)) parts.splice(i, 1); };
  let scalp = 1, cap = 0;
  let bald = man && h() < clamp((years - 28) / 100, 0, 0.4) * (group === "seAsian" ? 0.5 : 1), shaved = man && !bald && h() < (group === "african" ? 0.1 : 0.04);
  const cut = choose(h, group === "african" || h() < (group === "southAsian" ? 0.15 : group === "arab" || group === "gulf" ? 0.08 : 0) ? CUTS.tight : group === "seAsian" && years < 45 ? CUTS.straight : years < 40 ? CUTS.young : CUTS.older);
  if (fix?.hair) { bald = fix.hair === "bald"; shaved = fix.hair === "shaved"; }
  if (man && bald) { scalp = Math.round((0.3 + h() * 0.22) * 100) / 100; if (d.hair === "shown") parts.push("hair_bald"); }
  // (shaved: grown as a cut too, all shadow; under a hat just painted)
  else if (man && shaved) { scalp = Math.round((0.55 + h() * 0.2) * 100) / 100; if (d.hair === "shown") { parts.push("hair_shaved"); scalp = 1; } }
  else if (man && d.hair === "shown") {
    const [piece, thick] = fix?.hair ? ([fix.hair, /crop|tight|fade/.test(fix.hair) ? 0.004 : 0.008] as const) : cut;
    parts.push(piece);
    cap = thick;
  }
  // (under a hat: what shows below its edge; a ghutra hangs over all of it, and the piece would be 1,500 triangles nobody sees)
  else if (man) { if (!parts.some(n => n.startsWith("ghutra"))) parts.push("hair_sides"); cap = 0.003; }
  else {
    cap = d.hair === "shown" ? 0.004 : 0;
    if (fix?.hair && d.hair === "shown") { drop("hair_"); parts.push(fix.hair); }
  }
  // ---- beard
  const b = FOLK[group].beards, aged = years > 50 ? 1 : 0, young = years < 28 ? 1 : 0;
  const grown: BeardKind = !man ? "none" : choose(h, [
    [b.trimmed * (young ? 0.8 : 1), "trimmed"], [b.full * (aged ? 1.8 : young ? 0.4 : 1), "full"], [b.tache * (aged ? 1.5 : young ? 0.5 : 1), "tache"],
    [b.goatee * (aged ? 0.6 : 1.1), "goatee"], [b.trimmed * 0.12 * (young ? 1.6 : 0.6), "strap"], [b.stubble * (aged ? 0.6 : 1.2), "stubble"],
    [Math.max(0.06, 1 - b.trimmed - b.full - b.tache - b.goatee - b.stubble), "none"],
  ] as const);
  const kind = man ? (fix?.beard ?? grown) : "none", bd = BEARDS[kind];
  // (some old men let it grow)
  if (bd.piece) parts.push(kind === "full" && years > 55 && sub(seed, 0x3b1c)() < 0.35 ? "beard_long" : bd.piece);
  // ---- a second cut of the same garment: short sleeves in the heat, a close-fitting T-shirt on the young and lean
  const cutOf = (piece: string, cut: string, share: number) => { const i = parts.indexOf(piece); if (i >= 0 && h() < share) parts[i] = `${cut}|${piece}`; };
  if (man) {
    cutOf("shirt_m", "shirt_m_short", parts.includes("suit_m") || trade === "office" ? 0 : where.winter ? 0.06 : 0.38);
    // (jeans cut loose, and pressed trousers in place of chinos)
    // (a belt goes over a waistband that comes up to it: the slim ones sit lower)
    cutOf("jeans_m", "jeans_m_loose", parts.some(n => n.includes("_tucked")) ? 1 : years < 30 ? 0.5 : 0.35);
    cutOf("chinos_m", "trousers_m", years > 45 ? 0.55 : 0.3);
    // (their shoes too; someone described by hand wears those said)
    if (!fix) {
      cutOf("shoes_m", "oxford_m", trade === "office" ? 0.55 : 0.25); cutOf("shoes_m", "loafers_m", 0.3); cutOf("shoes_m", "monk_m", 0.12);
      cutOf("sneakers_m", "sneakers_m_slip", trade === "sport" ? 0 : 0.3);
    }
    cutOf("tshirt_m", "tshirt_m_fit", years < 38 && body.weight < 0.25 ? (body.muscle > 0.45 ? 0.6 : 0.3) : 0.05);
  }
  else if (!fix) { cutOf("flats_f", "loafers_f", 0.24); cutOf("flats_f", "flats_f_strap", 0.3); cutOf("flats_f", "sandals_f", where.winter ? 0.05 : 0.3); }
  // ---- glasses, and what's carried
  const x = sub(seed, 0x45d9f3), sort: Sort = { sex, group, years, dress: name, d, day, place, over: parts.some(n => UNDER_BAG.test(n)) && !parts.some(n => NOT_UNDER_BAG.test(n)), cuff: parts.some(n => CUFFED.test(n)), robed: parts.some(n => /^abaya/.test(n.split("|")[0]!)) };
  const sexed = (n: string) => ALSO[n] ?? (SEXED.has(n) ? `${n}_${man ? "m" : "f"}` : n);
  let frame: SlotPaint | null = null, lens: string | null = null;
  const sees = x() < (years > 45 ? 0.3 : trade === "office" ? 0.18 : 0.11), sun = x() < (where.hour === undefined ? 0.11 : place === "mall" ? 0.04 : 0.15);
  const glasses = choose(x, FRAMES[sex]), shades = choose(x, SHADES[sex]), acetate = choose(x, ACETATES), wire = choose(x, WIRES), dark = pickOf(x, LENS_TINTS);
  // (none with a niqab: its cloth lies where their arms go, and came through them)
  const on = name === "niqab" ? "none" : fix?.glasses ?? (name === "rider" ? "none" : sees ? "glasses" : day && sun ? "shades" : "none");
  if (on === "glasses") { parts.push(glasses); frame = wired(partsOf([glasses])[0] ?? glasses) ? wire : acetate; }
  else if (on === "shades") { parts.push(shades); frame = wired(partsOf([shades])[0] ?? shades) ? wire : acetate; lens = dark; }
  // (someone described by hand carries what the description says: by chance, no more than a watch or a ring)
  for (const [piece, share] of EXTRAS) if (x() < share(sort) && (!fix || piece === "watch" || piece === "ring")) parts.push(sexed(piece));
  for (const n of fix?.not ?? []) drop(n);
  if (fix?.wears) parts.push(...fix.wears.map(sexed));
  // (a bag over an abaya is the one fitted to it; over anything else that takes a bag, the other; over nothing else at all)
  for (let i = parts.length - 1; i >= 0; i--) {
    if (/^shoulderbag_/.test(parts[i]!) && (sort.robed || sort.over)) parts[i] = sort.robed ? "shoulderbag_f2" : "shoulderbag_f";
    else if (HUNG.test(parts[i]!) && !sort.over) parts.splice(i, 1);
  }
  // (a pen is fitted to the dishdasha's pocket, a tool belt to a coverall; a watch isn't seen under a long cuff)
  // (and under a ghutra that hangs in front, one side of it lies on the pocket: all that showed of the pen was a speck)
  // (one end of his cloth in front: on his right it leaves the pocket free)
  const over = gulf?.laid.flip ? /^(ghutra(_(over|up|wrap))?(\||$)|neck_)/ : /^(ghutra(_(side|over|wrap))?(\||$)|neck_)/;
  if (!parts.includes("dishdasha") || parts.some(n => over.test(n))) drop("pen_");
  // (a kandura's wide sleeve comes down over the wrist)
  if (parts.some(n => n.startsWith("neck_"))) drop("watch_");
  if (!parts.includes("coverall_m")) drop("toolbelt_");
  if (sort.cuff) drop("watch_");
  // (one bag on the shoulders: the last said)
  for (let i = parts.length - 1, seen = false; i >= 0; i--) if (HUNG.test(parts[i]!)) { if (seen) parts.splice(i, 1); seen = true; }
  // (the ghutra goes back over the bisht's shoulders, off its worked edges)
  if (parts.includes("bisht") && has?.("ghutra_back")) for (let i = 0; i < parts.length; i++) if (/^ghutra(_over|_peak)?$/.test(parts[i]!)) parts[i] = "ghutra_back";
  // (both hands are inside it)
  if (parts.some(n => /^(abaya_ras|bisht)/.test(n))) for (const held of ["handbag_", "phone_", "misbaha", "crossbag_", "backpack_", "watch_", "ring_", "shoulderbag_"]) drop(held);
  const beads = parts.includes("misbaha");
  drop("misbaha");
  // (a strap across the chest: no ribbon under it)
  if (parts.some(n => /^crossbag_/.test(n))) drop("lanyard_");
  // ---- colours
  const slots: Paint["slots"] = {};
  for (const [slot, s] of Object.entries(way.slots) as [Slot, { colour: string; second?: string; pattern?: string }][]) {
    const cl = d.cloth?.[slot], cloth = (wintry && cl?.winterCloth) || cl?.cloth, wish = s.pattern && s.pattern in PATTERN ? (s.pattern as PatternName) : undefined;
    const size = wish ? SIZES[wish] : undefined;
    const paint: SlotPaint = {
      colour: dyed(s.colour, c), rough: cl?.rough ?? ROUGH[slot] ?? 0.85, ...(cloth ? { cloth } : {}),
      ...(s.second ? { second: dyed(s.second, c) } : {}),
      ...(wish ? { pattern: wish, size: Math.round((size ? size[0] + c() * (size[1] - size[0]) : 0.05) * 1000) / 1000 } : {}),
    };
    if (slot === "head" && gulf?.size && !own && wish) paint.size = gulf.size;
    // (a shoe's second colour is its sole, once that has a slot of its own)
    if (slot === "shoe" && s.second && "sole" in SLOT) slots.sole = { colour: paint.second!, rough: 0.8 };
    slots[slot] = paint;
  }
  // (two pieces' pictures lie on their side: what goes round everybody else's shirt went up and down on these)
  if (slots.top?.pattern && partsOf(parts).some(n => n === "tshirt_f" || n.startsWith("polo_m"))) slots.top.pattern = slots.top.pattern === "hoops" ? "stripes" : slots.top.pattern === "stripes" ? "hoops" : slots.top.pattern;
  // overalls are one cloth, top and bottom
  if (parts.some(n => n.startsWith("coverall_m")) && !slots.low) slots.low = { ...slots.top! };
  // what the piece itself has a second colour for (tape, a badge, a vest at the neck), where the colours name none
  const sewn = partsOf(parts), over2 = sewn.find(n => n in SECONDS);
  if (over2 && slots.top && !slots.top.second) slots.top.second = SECONDS[over2]!;
  if (sewn.includes("station_m") && slots.top) { delete slots.top.pattern; delete slots.top.size; }
  if (sewn.includes("bisht")) slots.over ??= { colour: "#1c1a19", rough: 0.8, cloth: "wool", second: "#b8943c" };
  slots.skin = { colour: tone.skin, rough: tone.rough };
  slots.hair = { colour: tone.hair, rough: 0.8 };
  // glasses' frames and lenses, where the dress has nothing of its own there
  // (a watch and a ring with nothing else there: steel, gold or black)
  // (till the kit had a slot for metal, a watch or a ring with nothing else there made the gear steel, gold or black)
  const metal = pickOf(x, METALS);
  slots.gear ??= frame ?? (!("detail" in SLOT) && parts.some(n => /^(watch|ring)_/.test(n)) ? { ...metal } : { colour: "#101013", rough: 0.3 });
  // a lanyard's ribbon takes the trim's colour, where the clothes have none of their own there: or goes without.
  // (So did bags and a tool belt, till the kit had a slot for what's carried: leather, canvas.)
  const slotted = "carry" in SLOT, trimmed = slotted ? /^lanyard_/ : STRAPPED;
  const strapped = parts.some(n => trimmed.test(n) && kitKnows(n.split("?")[0]!)), leather = pickOf(x, LEATHERS), ribbon = pickOf(x, RIBBONS);
  x();
  if (strapped && slots.trim) for (let i = parts.length - 1; i >= 0; i--) { if (trimmed.test(parts[i]!)) parts.splice(i, 1); }
  else if (strapped) slots.trim = { colour: parts.some(n => /^(backpack|crossbag|toolbelt|shoulderbag)_/.test(n)) ? leather : ribbon, rough: 0.6 };
  if (parts.some(n => n.startsWith("tie_m"))) slots.trim ??= { colour: pickOf(x, TIES), rough: 0.55 };
  if ("lens" in SLOT && lens) slots.lens = { colour: lens, rough: 0.04 };
  if (slotted) slots.carry = { colour: leather, rough: 0.55 };
  if ("detail" in SLOT) slots.detail = { ...metal };
  const wrapped = !man && parts.includes("hijab_b");
  const madeUp = fix?.madeUp ?? (!man && x() < (years > 66 ? 0.06 : years > 60 ? 0.14 : group === "southAsian" || trade === "care" ? 0.14 : 0.26));
  const dust = d.dust ? Math.round((d.dust[0] + x() * (d.dust[1] - d.dust[0])) * 100) / 100 : 0;
  // (cloth that hangs over the ears holds them to the head: one that stood out came through it)
  if (parts.some(n => /^(ghutra|hijab|niqab)/.test(n))) face.ways[EARS] = Math.min(face.ways[EARS]!, fix?.face?.ears === undefined ? -0.7 : 0);
  // (shaved a few days ago, white stubble is a frost on the skin; painted on as thick as black it was a white mask)
  const frost = kind === "stubble" || kind === "none" ? 1 - 0.75 * tone.beardGrey : 1;
  // (no two pairs of shoes have been worn and polished the same: each its own shade of the colour it was sold in)
  if (slots.shoe && !fix) { const r = sub(seed, 0x3c6ef372), k = 0.72 + 0.62 * r(), warm = (r() - 0.5) * 0.14, by = [k * (1 + warm), k, k * (1 - warm)]; slots.shoe = { ...slots.shoe, colour: "#" + by.map((q, i) => Math.round(Math.min(238, Math.max(14, parseInt(slots.shoe!.colour.slice(1 + i * 2, 3 + i * 2), 16) * q))).toString(16).padStart(2, "0")).join("") }; }
  const wear: Wear = {
    dress: name, group,
    figure: { parts: partsOf(parts), face: tile, ways: face.ways, hair: cap, beard: bd.thick, tache: bd.lip, ...(fix?.laid ?? gulf?.laid ? { laid: fix?.laid ?? gulf!.laid } : {}) },
    paint: {
      // (an old woman's brows have thinned)
      slots, hair: tone.hair, brows: Math.round((man ? 0.72 + x() * 0.28 : (1 + x() * 0.45) * (1 - 0.45 * clamp((years - 55) / 15))) * 100) / 100, otherBrows: x() < 0.4, ...(man ? {} : { fineBrows: Math.round(sub(seed, 0x51b7c3)() * 100) / 100 }), scalp: wrapped ? 0 : scalp, beard: man ? bd.beard * frost : 0, tache: man ? bd.tache * frost : 0,
      // (under a hijab laid over an underscarf, a band the colour of it; the wrapped one lies on the skin and leaves her
      // temples bare: no hair is painted there, or it shows inside the scarf's opening as shards of its colour)
      ...(d.hair === "covered" && !man && slots.head && !wrapped && !parts.includes("hair_under") ? { scalpColour: slots.head.colour } : {}),
      ...(madeUp && !man ? { lips: pickOf(x, ["#8c4544", "#a05850", "#7d3c42", "#a8685e", "#94504e"]), lipsBy: Math.round((0.34 + x() * 0.22) * 100) / 100 } : { lips: tone.lips, lipsBy: Math.round((man ? 0.45 + x() * 0.15 : (0.25 + x() * 0.2) * (1 - 0.6 * clamp((years - 55) / 15))) * 100) / 100 }),
      melanin: tone.melanin, undertone: tone.undertone, blood: tone.blood, flush: man ? tone.flush : Math.round(tone.flush * 70) / 100, palm: tone.palm,
      iris: tone.iris, iris2: tone.iris2, limbal: tone.limbal, sclera: tone.sclera,
      brow: tone.brow, beardHair: tone.beardHair, greyHair: tone.greyHair, grey: tone.grey, beardGrey: tone.beardGrey,
      freckles: tone.freckles, moles: tone.moles, marks: tone.marks, dust,
    },
    about: { years, build: body.kind, known: knownAs(face), eye: tone.eye, beard: kind, way: own ? -1 - hashOf(own) : wayAt + (wintry ? 100 : 0), trade, is: who.kind, ...(gulf ? { country: gulf.country, headway: gulf.way } : {}), ...(beads ? { beads: true as const } : {}) },
  };
  const out: Drawn = { sex, group, years, who, wear, body, melanin: tone.melanin };
  if (!fix) {
    if (made.size > 4000) made.clear();
    made.set(cacheKey, out);
  }
  return out;
}

const hashOf = (text: string): number => { let h = 7; for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) >>> 0; return h % 1000000; };

/** a body with what's said of it by hand put in */
function rebuilt(b: Build, fix?: Fixed): Build {
  if (!fix?.build && fix?.height === undefined) return b;
  const o = { ...b, ...fix.build, height: fix.height ?? b.height }, f = fix.build;
  // (their weight is said whole: what isn't named of it, they haven't)
  if (f && (f.heavy !== undefined || f.thin !== undefined || f.belly !== undefined)) { o.heavy = f.heavy ?? 0; o.thin = f.heavy ? 0 : (f.thin ?? 0); o.belly = f.belly ?? 0; }
  o.belly = Math.min(o.belly, 1.3 - o.heavy);
  o.weight = Math.round((o.heavy > 0 || o.belly > 0.3 ? clamp(o.heavy + 0.55 * Math.max(0, o.belly - 0.2)) : -o.thin) * 100) / 100;
  o.kind = o.thin >= 0.45 ? "slight" : o.thin > 0 ? "lean" : o.belly >= 0.6 && o.heavy < 0.5 ? "paunch" : o.heavy >= 0.6 ? "heavy" : o.heavy >= 0.25 ? "solid" : "average";
  return o;
}

/** how old someone of so many years is to who they are (persona.ts: 0 a young adult … 1 old) */
export const ageOf = (years: number): number => Math.round(clamp((years - 20) / 55) * 1000) / 1000;

/** A person's clothes and face, from a seed: the same seed and place always give the same. */
export function wearFor(seed: number, where: Where = {}): Wear & { sex: Sex; skin: number; age: number } {
  const d = draw(seed, where);
  return { ...structuredClone(d.wear), sex: d.sex, skin: d.melanin, age: d.years };
}

/** Someone out at a place in Kuwait, from a seed: their body, face and clothes. */
export function personFor(seed: number, where: Where = {}): BodyParams {
  if (where.cast) {
    // (one of the people with names: themselves, unless a woman's wanted and he's a man, or a runner's wanted
    // and they aren't out for a run: nobody of sixty in a dishdasha is sent jogging)
    const one = castPerson(where.cast, where);
    if (one && (!where.sex || one.sex === where.sex) && (!where.jogging || runs(one))) return one;
  }
  return personWith(seed, where);
}

/** Is somebody dressed to run, and young enough to (a runner's legs suit them)? */
export const runs = (p: BodyParams): boolean => !!p.look.wear && (DRESSES[p.look.wear.dress] as Dress).trade === "sport" && (p.years ?? 30) < 58;

/** Somebody from a seed with what's said of them by hand put in (`fix`). */
export function personWith(seed: number, where: Where = {}, fix?: Fixed): BodyParams {
  const d = draw(seed, where, fix), b = d.body, wear = structuredClone(d.wear);
  const p = fromSeed(seed, d.sex), s = wear.paint.slots;
  Object.assign(p, { height: b.height, weight: b.weight, muscle: b.muscle, belly: b.belly, frame: b.frame, aged: b.aged, shoulders: b.shoulders, legs: b.legs, arms: b.arms, head: b.head, years: d.years, seed });
  p.look = {
    ...p.look, skin: d.melanin, wear,
    top: { ...p.look.top, color: (s.top ?? s.over)!.colour, color2: (s.top ?? s.over)!.second ?? p.look.top.color2 },
    bottom: { ...p.look.bottom, color: s.low?.colour ?? p.look.bottom.color },
    shoes: s.shoe?.colour ?? p.look.shoes,
  };
  // (dressed before anybody could say what the kit has: how to dress them again once it's here)
  if (!has) wear.early = structuredClone({ seed, where, fix });
  return p;
}

/** Somebody who was dressed before the kit came, in what it turned out to have (anybody else: as they are). */
export function afresh(p: BodyParams): BodyParams {
  const e = p.look.wear?.early;
  if (!e || !has) return p;
  const n = personWith(e.seed, e.where, e.fix);
  if (n.sex !== p.sex) return p;
  if (p.look.wear!.cast) n.look.wear!.cast = p.look.wear!.cast;
  return n;
}

/** Who somebody is (persona.ts), by the seed and the age they were made with: the one to ask, for anybody made here. */
export function personaFor(p: BodyParams): Persona {
  return personaOf(p.seed ?? 0, p.years === undefined ? {} : { age: ageOf(p.years) });
}

/** what somebody's dress comes to at a glance: the dress, its set of colours, what's on the head */
export const dressedAs = (w: Wear): string => `${w.dress} ${w.about?.way ?? ""} ${w.about?.headway ? `${w.about.headway} ${w.paint.slots.head?.pattern ?? ""}` : ""} ${w.figure.parts.filter(n => /^(hair_|ghutra|gahfiya|cap_|hijab|niqab|shayla|hardhat|helmet|kufi)/.test(n)).join(" ")}`;
/** and their face: where they're from, what it's known by, how dark their skin (in fifths), their beard, which skin, glasses */
export const facedAs = (w: Wear): string => `${w.group} ${w.about?.known ?? ""} ${Math.floor((w.paint.melanin ?? 0) * 5)} ${w.about?.beard ?? ""} ${w.figure.face} ${spectacled(w) ? "g" : ""}`;
const spectacled = (w: Wear) => w.figure.parts.some(n => /^(glasses|shades|aviator)/.test(n));
/** two colours a glance doesn't tell apart (within `by` of 255 in red, green and blue) */
const close = (a: string | undefined, b: string | undefined, by = 14): boolean => {
  if (!a || !b) return a === b;
  const m = parseInt(a.slice(1), 16), n = parseInt(b.slice(1), 16);
  return Math.abs((m >> 16) - (n >> 16)) <= by && Math.abs(((m >> 8) & 255) - ((n >> 8) & 255)) <= by && Math.abs((m & 255) - (n & 255)) <= by;
};
/** Are two people in the same colours: what's outermost, the top, the bottoms and what's on the head, pattern and all? */
export function sameColours(x: Wear, y: Wear): boolean {
  const a = x.paint.slots, b = y.paint.slots;
  return close((a.over ?? a.top)?.colour, (b.over ?? b.top)?.colour) && close(a.top?.colour, b.top?.colour) && close(a.low?.colour, b.low?.colour) && (a.top?.pattern ?? "") === (b.top?.pattern ?? "")
    && !a.head === !b.head && close(a.head?.colour, b.head?.colour, 30) && (a.head?.pattern ?? "") === (b.head?.pattern ?? "");
}
/** the dresses that are the same on everybody by their nature: a uniform, a white dishdasha, a black abaya */
export const alike = (d: DressName): boolean => { const t = (DRESSES[d] as Dress).trade; return (t !== undefined && t !== "none" && t !== "office" && t !== "sport") || /^(dishdasha|galabeya|abaya$|abayaOpen$|niqab)/.test(d); };

/**
 * Do two people look alike at a glance? The same clothes in the same colours do, unless it's a uniform or
 * the dress of the country: then only if their faces are of a kind too, or nothing else about them differs
 * (beard, glasses, build, a hand's breadth of height). For whoever stands people side by side.
 */
export function sameLook(a: BodyParams, b: BodyParams): boolean {
  const x = a.look.wear, y = b.look.wear;
  if (!x?.about || !y?.about || a.sex !== b.sex) return false;
  // (two different garments in the same colours, top and bottom, are the same outfit from across the street)
  // (but two uniforms, or two of the country's robes, are told apart as below or not at all)
  if (dressedAs(x) !== dressedAs(y)) return !(alike(x.dress) && alike(y.dress)) && sameColours(x, y);
  if (!alike(x.dress)) return true;
  return facedAs(x) === facedAs(y) || (x.about.beard === y.about.beard && x.about.build === y.about.build && spectacled(x) === spectacled(y) && Math.abs(a.height - b.height) < 4);
}

/**
 * Someone for a place who doesn't look like any of those they'll stand among (`near`): the seed's own person
 * if they don't, else the next who doesn't. The same seed among the same people is always the same person.
 */
export function personUnlike(seed: number, where: Where, near: readonly BodyParams[]): BodyParams {
  let p = personFor(seed, where);
  for (let k = 1; k <= 6 && near.some(o => sameLook(p, o)); k++) p = personFor((seed + Math.imul(k, 0x9e3779b1)) >>> 0, { ...where, cast: undefined });
  return p;
}

/** The clothes to put on someone: theirs, or (someone made without any) some made up from what they are. */
export function wearOf(p: BodyParams): Wear {
  // (a man's clothes don't go on a woman, nor hers on him)
  if (p.look.wear && DRESSES[p.look.wear.dress].sex === p.sex) return p.look.wear;
  // (by what the panel's skin and colours don't change, or every step of them would be somebody else)
  const { top, bottom } = p.look, s = JSON.stringify([p.sex, top.sleeve, bottom.length, p.shoulders, p.legs, p.arms, p.head]);
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) >>> 0;
  const { dress, group, figure, paint, about } = wearFor(h, { sex: p.sex });
  return { dress, group, figure, paint, about };
}

/** The colours to paint them with: their clothes' own, but the skin and colours the look asks for. */
export function paintOf(look: Look, w: Wear, sex: Sex = "male"): Paint {
  const p = w.paint, under = p.undertone ?? 0;
  // (their own skin, unless the look says another: then that, with their undertone)
  const own = p.melanin !== undefined && Math.abs(p.melanin - look.skin) < 1e-6;
  const slots = { ...p.slots, skin: { colour: own ? p.slots.skin!.colour : skinHex(look.skin, under), rough: p.slots.skin?.rough ?? 0.56 } };
  if (look.wear === w) {
    const over = !slots.top;
    if (slots.top) slots.top = { ...slots.top, colour: look.top.color };
    else if (over && slots.over) slots.over = { ...slots.over, colour: look.top.color };
    if (slots.low) slots.low = { ...slots.low, colour: look.bottom.color };
    if (slots.shoe) slots.shoe = { ...slots.shoe, colour: look.shoes };
  }
  return own ? { ...p, slots } : { ...p, slots, melanin: look.skin, blood: bloodHex(look.skin, under), palm: palmHex(look.skin, under), ...(p.lipsBy !== undefined && p.lipsBy < 0.5 ? { lips: lipsHex(look.skin, under, sex) } : {}) };
}

/** The mesh of someone with this build in these clothes: the kit's shapes from their body, the pieces the kit has. */
export function figureOf(p: BodyParams, w: Wear): Figure & { belly: number; frame: number; aged: number } {
  const belly = clamp(p.belly ?? 0), heavy = clamp(p.weight - 0.55 * Math.max(0, belly - 0.2));
  return {
    ...w.figure, parts: partsOf(w.figure.parts), sex: p.sex === "female" ? "f" : "m",
    heavy, thin: clamp(-p.weight), muscle: p.muscle, belly: Math.min(belly, 1.3 - heavy), frame: clamp(p.frame ?? 0, -1, 1), aged: clamp(p.aged ?? 0),
    ...(p.sex === "female" ? {} : { brow: [w.paint.brows, !!w.paint.otherBrows] as const }),
  };
}

import type { Sex } from "../params";
import type { Kin } from "./face";

/**
 * The colours somebody is: skin, lips, eyes, hair, beard and brows.
 *
 * Skin is two numbers, not one ramp from peach to burnt orange: how much melanin (0 very fair … 1 very dark)
 * and the undertone under it (-1 pink and cool … 0 … +1 golden to olive). Dark skin isn't orange skin with
 * less light: it's less saturated and cooler, and its lips, palms and soles go their own way. Hair greys by
 * single hairs from an age of its own, the beard first and the brows last. Eyes are dark brown for most of
 * the world, and every other colour somewhere.
 */

type Rgb = [number, number, number];
type Weighted<T> = readonly (readonly [number, T])[];

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const rgb = (hex: string): Rgb => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const hex = (c: Rgb): string => `#${c.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0")).join("")}`;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const grey = (c: Rgb) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
const choose = <T>(r: () => number, list: Weighted<T>): T => {
  let sum = 0;
  for (const [w] of list) sum += w;
  let x = r() * sum;
  for (const [w, t] of list) { x -= w; if (x <= 0) return t; }
  return list[list.length - 1]![1];
};
/** a colour a little lighter or darker (`by`: -1 … 1 of about a seventh) */
const shade = (c: Rgb, by: number): Rgb => c.map(v => v * (1 + 0.14 * by)) as Rgb;

/**
 * Skin with no undertone, from very fair to very dark, as it looks in good daylight (material.ts, paintFor, finds the
 * paint that's seen so). Measured skin is duller than one thinks: its yellow (CIE b*) is 10 to 24 at every lightness,
 * more than that reads as jaundice or a tan out of a bottle. The dark end is a cool brown, not an orange.
 */
const RAMP: readonly Rgb[] = ["#f4dccd", "#e7c7ae", "#d3ac8d", "#b98e6f", "#997054", "#7a5640", "#5d4030", "#453027"].map(rgb);

/** The skin's colour: melanin 0 … 1, undertone -1 (pink) … 1 (golden, olive). */
export function skinHex(melanin: number, undertone = 0): string {
  const x = clamp(melanin) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(x));
  let c = mix(RAMP[i]!, RAMP[i + 1]!, x - i);
  // (an undertone shows most in the middle tones, less in the darkest; and in the fairest the same step is lilac one way, green the other)
  const u = clamp(undertone, -1, 1) * (1 - 0.45 * melanin) * Math.min(1, 0.4 + 2 * melanin);
  c = u > 0 ? [c[0] * (1 - 0.008 * u), c[1] * (1 + 0.014 * u), c[2] * (1 - 0.045 * u)] : [c[0] * (1 - 0.012 * u), c[1] * (1 + 0.04 * u), c[2] * (1 - 0.045 * u)];
  // olive: a strong golden undertone on middle skin greys a little
  const olive = Math.max(0, u - 0.5) * 2 * (1 - Math.abs(melanin - 0.4) * 2);
  if (olive > 0) { const g = grey(c); c = mix(c, [g, g * 1.02, g * 0.96], 0.12 * olive); }
  return hex(c);
}

/** where the blood shows (cheeks, nose, ears, knuckles): the skin's colour with the blood in it */
export function bloodHex(melanin: number, undertone = 0): string {
  const c = rgb(skinHex(melanin, undertone)), m = clamp(melanin);
  return hex([c[0] * (0.97 - 0.03 * m), c[1] * (0.79 + 0.02 * m), c[2] * (0.76 + 0.02 * m)]);
}
/** lips as they are: a woman's rose on fair skin, brown-rose on dark; a man's nearly his skin, a little darker and browner */
export function lipsHex(melanin: number, undertone = 0, sex: Sex = "male"): string {
  const m = clamp(melanin), man = sex === "male", s = rgb(skinHex(m, undertone));
  if (man) return hex([s[0] * (0.76 + 0.06 * m), s[1] * (0.63 + 0.12 * m), s[2] * (0.61 + 0.16 * m)]);
  const a = rgb("#bd776d"), b = rgb("#8f5a4e"), c = rgb("#5c3a37"), l = m < 0.5 ? mix(a, b, m * 2) : mix(b, c, m * 2 - 1);
  return hex([l[0], l[1] * (1 + 0.03 * undertone), l[2] * (1 - 0.05 * undertone)]);
}
/** palms and soles: much lighter than the back of a dark hand */
export const palmHex = (melanin: number, undertone = 0): string => skinHex(melanin * 0.45 + 0.04, undertone * 0.5 - 0.2);

export interface Folk {
  /** melanin: from, to, and where most are (0 … 1 of that span) */
  skin: readonly [number, number, number];
  /** undertone: from, to */
  under: readonly [number, number];
  hair: Weighted<string>;
  eyes: Weighted<EyeName>;
  /** how many are freckled, 0 … 1 */
  freckled: number;
  /** men: how many have a trimmed beard, a fuller one, a moustache alone, a goatee, a day or two's stubble */
  beards: { trimmed: number; full: number; tache: number; goatee: number; stubble: number };
}

// hair as it grows (single hairs are lighter than a head of them: these are heads)
// (as they're seen in good daylight, as skin is)
const BLACK = "#1f1b19", SOFT = "#29231f", DARK = "#33261d", BROWN = "#48301f", CHESTNUT = "#5d3b25", AUBURN = "#6e3a22", DARKBLOND = "#86653d", BLOND = "#ae8c58", RED = "#8e4a28";
export const GREY = "#8c8984", WHITE = "#cfccc6";
/** dyed: henna on a beard or a head, and the lighter browns and blonds out of a bottle */
const HENNA = "#7a3a1c", DYED = ["#5a3a26", "#6b4a30", "#7c5a38", "#3a2a22", "#4a2f2a"] as const;

const EYES = {
  dark: ["#2a1a11", "#2a1a11"], brown: ["#4a2c18", "#3d2414"], light: ["#6b4526", "#7a4c26"], amber: ["#86602c", "#93622a"],
  hazel: ["#6f6a42", "#84582a"], green: ["#5f7452", "#86693a"], grey: ["#7c888d", "#8a8f86"], blue: ["#5a80a8", "#8fa7bd"],
} as const;
export type EyeName = keyof typeof EYES;

/** hair goes with skin: the lighter colours come with the fairer of a people, and a dark man's hair is black or nearly (light: how light a colour is, 0 … 255) */
function suits(colour: string, melanin: number): string {
  const [r, g, b] = rgb(colour), light = 0.3 * r + 0.59 * g + 0.11 * b;
  return light <= 54 || melanin < 0.32 ? colour : melanin < 0.45 ? BROWN : DARK;
}

export const FOLK: Record<Kin, Folk> = {
  gulf: {
    skin: [0.2, 0.62, 0.42], under: [0.1, 1], hair: [[6, BLACK], [3, SOFT], [1.5, DARK], [0.3, BROWN]],
    eyes: [[50, "dark"], [36, "brown"], [8, "light"], [1.5, "amber"], [3, "hazel"], [1, "green"], [0.3, "grey"]], freckled: 0.01,
    beards: { trimmed: 0.42, full: 0.14, tache: 0.1, goatee: 0.08, stubble: 0.14 },
  },
  arab: {
    skin: [0.12, 0.6, 0.38], under: [-0.2, 1], hair: [[5, BLACK], [3, SOFT], [3, DARK], [1.4, BROWN], [0.4, CHESTNUT], [0.15, DARKBLOND]],
    eyes: [[38, "dark"], [36, "brown"], [12, "light"], [2, "amber"], [7, "hazel"], [3.5, "green"], [1, "blue"], [0.5, "grey"]], freckled: 0.03,
    beards: { trimmed: 0.22, full: 0.07, tache: 0.12, goatee: 0.06, stubble: 0.26 },
  },
  southAsian: {
    skin: [0.34, 0.86, 0.5], under: [0, 1], hair: [[8, BLACK], [2, SOFT], [0.6, DARK]],
    eyes: [[66, "dark"], [28, "brown"], [4, "light"], [1, "hazel"], [0.4, "amber"], [0.2, "green"]], freckled: 0.004,
    beards: { trimmed: 0.15, full: 0.07, tache: 0.3, goatee: 0.03, stubble: 0.2 },
  },
  seAsian: {
    skin: [0.2, 0.58, 0.4], under: [0.2, 1], hair: [[7, BLACK], [2, SOFT], [0.3, DARK]],
    eyes: [[76, "dark"], [22, "brown"], [2, "light"]], freckled: 0.01,
    beards: { trimmed: 0.03, full: 0, tache: 0.05, goatee: 0.04, stubble: 0.1 },
  },
  african: {
    skin: [0.6, 1, 0.55], under: [-0.3, 0.7], hair: [[9, BLACK], [1, SOFT]],
    eyes: [[86, "dark"], [13, "brown"], [1, "light"]], freckled: 0.004,
    beards: { trimmed: 0.2, full: 0.05, tache: 0.08, goatee: 0.1, stubble: 0.2 },
  },
  western: {
    skin: [0.05, 0.34, 0.35], under: [-0.6, 0.5], hair: [[1, SOFT], [2, DARK], [3, BROWN], [2, CHESTNUT], [2, DARKBLOND], [1.4, BLOND], [0.5, AUBURN], [0.35, RED]],
    eyes: [[4, "dark"], [22, "brown"], [9, "light"], [2, "amber"], [14, "hazel"], [11, "green"], [8, "grey"], [30, "blue"]], freckled: 0.14,
    beards: { trimmed: 0.16, full: 0.06, tache: 0.03, goatee: 0.05, stubble: 0.24 },
  },
};

export interface Tone {
  melanin: number;
  undertone: number;
  skin: string;
  blood: string;
  flush: number;
  /** how smooth the skin's shine, the material's roughness */
  rough: number;
  lips: string;
  palm: string;
  eye: EyeName;
  iris: string;
  iris2: string;
  limbal: number;
  sclera: string;
  /** the head's hair as it's seen from a few steps off: its own colour with the grey in it */
  hair: string;
  /** as it grew, before any grey */
  natural: string;
  brow: string;
  beardHair: string;
  greyHair: string;
  /** the share of single grey hairs on the head, and in the beard */
  grey: number;
  beardGrey: number;
  dyed: boolean;
  freckles: number;
  moles: number;
  marks: number;
}

export interface ToneOf {
  kin: Kin;
  sex: Sex;
  years: number;
  /** is their hair seen (a woman who dyes hers)? */
  shown?: boolean;
}

/** The colours of somebody of this origin and age. */
export function toneFor(r: () => number, o: ToneOf): Tone {
  const folk = FOLK[o.kin];
  // ---- skin: most near where most of their people are, the ends rare but there
  const [lo, hi, most] = folk.skin, t = (r() + r()) / 2, peak = lo + (hi - lo) * most;
  const melanin = Math.round((t < 0.5 ? lo + (peak - lo) * t * 2 : peak + (hi - peak) * (t * 2 - 1)) * 1000) / 1000;
  const undertone = Math.round((folk.under[0] + r() * (folk.under[1] - folk.under[0])) * 100) / 100;
  // (fair skin flushes; an outdoor life shows on it too)
  const flush = Math.round(clamp(0.9 - 0.75 * melanin + (r() - 0.5) * 0.3, 0.2, 0.95) * 100) / 100;
  // ---- eyes
  const eye = choose(r, folk.eyes), [a, b] = EYES[eye], by = r() * 2 - 1;
  const old = clamp((o.years - 40) / 40);
  const white = 0.78 - 0.06 * old - 0.03 * r();
  // ---- hair: its own colour, and the grey that comes from an age of its own
  const natural = suits(choose(r, folk.hair), melanin), tint = r() * 2 - 1;
  const onset = 30 + r() * 22, all = onset + 16 + r() * 16;
  let greyShare = clamp((o.years - onset) / (all - onset));
  const undyed = greyShare;
  let hairNow = rgb(natural), dyed = false;
  // (some never let it show: black again for men, any brown for women whose hair is seen; henna on a few older beards and heads)
  // (fewer the older they are: at seventy most have let it go white)
  const hides = r(), light = r(), still = 1 - 0.65 * clamp((o.years - 56) / 14);
  if (greyShare > 0.25 && hides < (o.sex === "female" ? (o.shown ? 0.6 : 0.2) * still : o.kin === "arab" || o.kin === "gulf" ? 0.22 : 0.1)) { greyShare *= 0.12; dyed = true; }
  if (o.sex === "female" && o.shown && light < still * (o.kin === "western" ? 0.3 : o.kin === "arab" || o.kin === "gulf" ? 0.24 : o.kin === "seAsian" ? 0.14 : 0.04)) { hairNow = rgb(suits(DYED[Math.floor(r() * DYED.length) % DYED.length]!, melanin)); dyed = true; }
  const henna = o.kin === "southAsian" && o.years > 57 && r() < 0.09 && melanin < 0.72;
  if (henna) { hairNow = mix(rgb(HENNA), rgb(natural), 0.35); greyShare *= 0.3; dyed = true; }
  hairNow = shade(hairNow, tint * 0.7);
  const greyHair = mix(rgb(GREY), rgb(WHITE), clamp(greyShare * 1.3 - 0.15));
  // (from a few steps off grey hairs are a lighter head: the darker the hair, the sooner it shows)
  const seen = (share: number): string => hex(mix(hairNow, greyHair, clamp(share * 1.15)));
  const beardGrey = henna ? greyShare : clamp(greyShare * 1.35 + (greyShare > 0 ? 0.08 : 0));
  // (brows grey last and nobody dyes them: on a woman who colours her hair they're where her years show)
  // (a man's a little to a good deal later than his head: under white hair black ones looked stuck on)
  const browGrey = o.sex === "female" ? Math.max(greyShare * 0.45, undyed * 0.55) : greyShare * (0.55 + 0.4 * light);
  // a beard is often a shade lighter or redder than the head
  const beardOwn = mix(hairNow, rgb(AUBURN), o.kin === "western" || o.kin === "arab" ? r() * 0.25 : r() * 0.08);
  return {
    melanin, undertone, skin: skinHex(melanin, undertone), blood: bloodHex(melanin, undertone), flush,
    rough: Math.round((0.46 + r() * 0.16) * 100) / 100,
    lips: lipsHex(melanin, undertone, o.sex), palm: palmHex(melanin, undertone),
    eye, iris: hex(shade(rgb(a), by)), iris2: hex(shade(rgb(b), by * 0.6)), limbal: Math.round((0.3 + r() * 0.6) * 100) / 100,
    sclera: hex([255 * white, 255 * (white - 0.012 - 0.02 * old), 255 * (white - 0.035 - 0.05 * old)]),
    hair: seen(greyShare), natural: hex(hairNow), brow: hex(mix(hairNow, greyHair, clamp(browGrey))), beardHair: hex(mix(beardOwn, greyHair, clamp(beardGrey * 1.1))), greyHair: hex(greyHair),
    grey: Math.round(greyShare * 100) / 100, beardGrey: Math.round(beardGrey * 100) / 100, dyed,
    freckles: r() < folk.freckled * (melanin < 0.25 ? 1.6 : 1) ? Math.round((0.3 + r() * 0.7) * 100) / 100 : 0,
    moles: r() < 0.3 ? 1 + Math.floor(r() * r() * 3) : 0, marks: Math.floor(r() * 65536),
  };
}

/** Somebody's colours with what's said of them by hand put in: their skin, their eyes, their hair and how grey it is. */
export function retone(t: Tone, fix: { skin?: readonly [number, number]; eyes?: EyeName; hairColour?: string; grey?: number }, sex: Sex = "male"): Tone {
  if (!fix.skin && !fix.eyes && !fix.hairColour && fix.grey === undefined) return t;
  const o = { ...t };
  if (fix.skin) {
    const [m, u] = fix.skin;
    Object.assign(o, { melanin: m, undertone: u, skin: skinHex(m, u), blood: bloodHex(m, u), lips: lipsHex(m, u, sex), palm: palmHex(m, u), flush: Math.round(clamp(0.9 - 0.75 * m, 0.2, 0.95) * 100) / 100 });
  }
  if (fix.eyes) { o.eye = fix.eyes; o.iris = EYES[fix.eyes][0]; o.iris2 = EYES[fix.eyes][1]; }
  if (fix.hairColour || fix.grey !== undefined) {
    const own = rgb(fix.hairColour ?? t.natural), g = fix.grey ?? t.grey, greyHair = mix(rgb(GREY), rgb(WHITE), clamp(g * 1.3 - 0.15)), bg = clamp(g * 1.35 + (g > 0 ? 0.08 : 0));
    Object.assign(o, { natural: hex(own), grey: g, beardGrey: Math.round(bg * 100) / 100, greyHair: hex(greyHair), hair: hex(mix(own, greyHair, clamp(g * 1.15))), brow: hex(mix(own, greyHair, clamp(g * 0.7))), beardHair: hex(mix(own, greyHair, clamp(bg * 1.1))) });
  }
  return o;
}

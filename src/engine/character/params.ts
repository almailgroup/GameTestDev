/**
 * Everything that makes one person different from another, and how a seed picks it.
 * Pure data and maths (no three.js), so it can be tested and later sent over the network.
 */

import type { Wear } from "./people/look";

export type Sex = "female" | "male";
export type TopStyle = "plain" | "stripes" | "twoTone" | "check";
export type BottomStyle = "plain" | "jeans" | "shorts" | "skirt";

export interface Look {
  /** skin tone, 0 (lightest) to 1 (darkest) */
  skin: number;
  top: { style: TopStyle; color: string; color2: string; sleeve: number };
  bottom: { style: BottomStyle; color: string; length: number };
  shoes: string;
  /**
   * What they really wear and whose face they have (people/look.ts), when the people kit is there; the
   * skin, top, bottoms and shoes above then colour it. Without it, one is made up from the rest.
   */
  wear?: Wear;
}

export interface BodyParams {
  sex: Sex;
  /** centimetres */
  height: number;
  /** -1 thin … 0 average … 1 heavy */
  weight: number;
  /** 0 soft … 1 muscular */
  muscle: number;
  /** a paunch on whatever limbs, 0 … 1 (people/look.ts: with `weight` it is their build) */
  belly?: number;
  /** -1 narrow … 1 broad across the shoulders and ribs (a woman's hips too) */
  frame?: number;
  /** how old the body is below the neck, 0 … 1 */
  aged?: number;
  /** how old they are, years (none: not said) */
  years?: number;
  /** the seed they were made from, where they were: who they are (persona.ts) goes by it */
  seed?: number;
  /** small differences, each -1 … 1 */
  shoulders: number;
  legs: number;
  arms: number;
  head: number;
  look: Look;
  /**
   * Wear Epic's orange mannequin (body-mannequin.glb) instead of a person's body and clothes.
   * Height, build and proportions still apply; the look doesn't.
   */
  mannequin?: boolean;
}

/** (a small woman from South-East Asia is 1.44 m, a tall man from anywhere 1.98 m: few are held at either end) */
export const HEIGHT = { min: 144, max: 198 } as const;

/** A tiny, fast random number generator: the same seed always gives the same numbers. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** a number around 0, more often near it than far (roughly bell-shaped), within -1 … 1 */
const around = (r: () => number) => (r() + r() + r() - 1.5) / 1.5;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const pick = <T>(r: () => number, list: readonly T[]): T => list[Math.floor(r() * list.length) % list.length]!;

/** Clothes colours people actually wear: mostly muted, a few bright. */
export const CLOTH = [
  "#1f2933", "#2d3a4a", "#3c4a5c", "#e9e5dc", "#f4f1ea", "#8a8f98", "#4b5563", "#1e3a5f", "#2c5282",
  "#7b341e", "#9c4221", "#276749", "#2f855a", "#744210", "#a0aec0", "#553c9a", "#b83280", "#c53030",
  "#d69e2e", "#2b6cb0", "#00838f", "#5d4037", "#37474f", "#bdbdbd",
] as const;
export const DENIM = ["#2a4365", "#2c5282", "#1a365d", "#4a6fa5", "#22303f"] as const;
export const SHOES = ["#111111", "#f2f2f2", "#5d4037", "#3e2723", "#1a237e", "#8d6e63", "#616161"] as const;
const TOPS: readonly TopStyle[] = ["plain", "plain", "plain", "stripes", "twoTone", "check"];

/** Everything about a person, from one number (`as`: a man or a woman, whichever the seed says). */
export function fromSeed(seed: number, as?: Sex): BodyParams {
  const r = rng(seed);
  const drawn: Sex = r() < 0.5 ? "female" : "male", sex = as ?? drawn;
  // average heights about 1.64 m and 1.77 m, spread about ±7 cm
  const mean = sex === "female" ? 164 : 177;
  const height = Math.round(clamp(mean + around(r) * 14, HEIGHT.min, HEIGHT.max));
  // more people a little heavy than very thin
  const weight = clamp(around(r) * 0.8 + 0.1, -1, 1);
  const muscle = clamp(r() * r() * (sex === "male" ? 1 : 0.7), 0, 1);
  const bottomStyle: BottomStyle = sex === "female"
    ? pick(r, ["jeans", "jeans", "plain", "skirt", "shorts"] as const)
    : pick(r, ["jeans", "jeans", "plain", "plain", "shorts"] as const);
  return {
    sex, height, weight, muscle,
    shoulders: around(r) * 0.6,
    legs: around(r) * 0.6,
    arms: around(r) * 0.5,
    head: around(r) * 0.5,
    look: {
      skin: r(),
      top: { style: pick(r, TOPS), color: pick(r, CLOTH), color2: pick(r, CLOTH), sleeve: r() < 0.45 ? 0.25 + r() * 0.15 : r() < 0.85 ? 1 : 0 },
      bottom: {
        style: bottomStyle,
        color: bottomStyle === "jeans" ? pick(r, DENIM) : pick(r, CLOTH),
        length: bottomStyle === "shorts" || bottomStyle === "skirt" ? 0.35 + r() * 0.15 : 1,
      },
      shoes: pick(r, SHOES),
    },
  };
}

/**
 * How heavy this person is, in kg: from height and build, like a body mass index from about 18
 * (thin) through 22 (average) to 33 (heavy), with muscle adding a little.
 */
export function massOf(p: Pick<BodyParams, "height" | "weight" | "muscle">): number {
  const bmi = 22 + (p.weight >= 0 ? p.weight * 11 : p.weight * 4) + p.muscle * 2.5;
  const m = p.height / 100;
  return Math.round(bmi * m * m);
}

/** Skin tones from light to dark (blended between neighbours). */
export const SKIN = ["#f6d7c3", "#eec1a2", "#d9a17d", "#c68863", "#a86b4a", "#8a5236", "#6b3b24", "#4a2717"] as const;

export function skinColor(t: number): string {
  const x = clamp(t, 0, 1) * (SKIN.length - 1);
  const i = Math.min(SKIN.length - 2, Math.floor(x));
  const f = x - i;
  const a = parseInt(SKIN[i]!.slice(1), 16), b = parseInt(SKIN[i + 1]!.slice(1), 16);
  const mix = (sh: number) => Math.round(((a >> sh) & 255) * (1 - f) + ((b >> sh) & 255) * f);
  return `#${((mix(16) << 16) | (mix(8) << 8) | mix(0)).toString(16).padStart(6, "0")}`;
}

/** A random seed for a new person. */
export const newSeed = (): number => Math.floor(Math.random() * 2 ** 31);

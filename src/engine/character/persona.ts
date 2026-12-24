import { rng } from "./params";

/**
 * Who somebody is, as a few plain numbers from their seed. Everything that shows character reads these and nothing
 * of its own, so that it adds up to one person: the one who's always late walks fast, cuts corners, drives close
 * and leans on the horn; the careful elder does none of it. The same seed is the same person every time.
 */
export interface Persona {
  seed: number;
  /** 0 a young adult … 1 old */
  age: number;
  /** 0 slow and easy … 1 quick, restless */
  energy: number;
  /** 0 in no hurry … 1 always late */
  hurry: number;
  /** 0 keeps to themselves … 1 talks to everybody */
  sociable: number;
  /** 0 careless … 1 careful */
  careful: number;
  /** 0 timid … 1 sure of themselves */
  bold: number;
  /** 0 light-hearted … 1 weighed down */
  heavy: number;
  /** the one word for them (what they're most of): for picking what they do, and for the tests */
  kind: PersonaKind;
}

export const PERSONA_KINDS = ["hurried", "easygoing", "lively", "careful", "proud", "shy", "tired", "steady"] as const;
export type PersonaKind = (typeof PERSONA_KINDS)[number];

const clamp = (x: number): number => Math.min(1, Math.max(0, x));
/** two dice: bunched round the middle, the ends rare */
const bell = (r: () => number): number => (r() + r()) / 2;

/** The person with this seed; `age` (0 … 1) where it's known from how they look. */
export function personaOf(seed: number, o: { age?: number } = {}): Persona {
  const r = rng((Math.imul(seed | 0, 0x9e3779b1) ^ 0x5bd1e995) >>> 0);
  const age = clamp(o.age ?? r() ** 1.6);
  // (the young have more go and less care; the rest is their own)
  const energy = clamp(bell(r) * 1.15 + 0.12 - 0.42 * age);
  const hurry = clamp(bell(r) * 1.3 - 0.15 + 0.2 * (energy - 0.5) - 0.2 * age);
  const sociable = clamp(r() * 0.8 + 0.2 * bell(r));
  const careful = clamp(bell(r) * 1.1 - 0.05 + 0.3 * age - 0.25 * hurry);
  const bold = clamp(bell(r) * 1.2 - 0.1 + 0.2 * (energy - 0.5));
  const heavy = clamp(bell(r) * 1.1 - 0.15 + 0.25 * age - 0.3 * (energy - 0.5));
  // what they're most of, measured from the middle
  const marks: [PersonaKind, number][] = [
    ["hurried", hurry - 0.5], ["easygoing", 0.48 - hurry + 0.3 * (0.5 - heavy)], ["lively", energy - 0.56 + 0.3 * (sociable - 0.5)],
    ["careful", careful - 0.56], ["proud", bold - 0.6], ["shy", 0.42 - bold + 0.3 * (0.4 - sociable)], ["tired", heavy - 0.56], ["steady", 0.1],
  ];
  let kind: PersonaKind = "steady", most = -Infinity;
  for (const [k, v] of marks) if (v > most) { most = v; kind = k; }
  return { seed, age, energy, hurry, sociable, careful, bold, heavy, kind };
}

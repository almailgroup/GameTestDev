import { CLIPS } from "./bank";

/**
 * How an engine sounds, in numbers (no Web Audio: tests/enginesound.test.ts): which recording it's
 * played from, how its loops are crossed for the revs, how load opens it up, and what the revs of a
 * car in the traffic, which has none, must be for how it's going.
 */
export type EngineNote = "v8" | "six" | "four" | "diesel" | "electric";

/** Which recording a car's engine is played from: by its kind (catalog.json's `engine`), power (kW) and torque (N·m). */
export function engineNote(kind: string, kw: number, nm: number): EngineNote {
  if (kind === "electric" || kind === "diesel" || kind === "v8") return kind;
  if (kind === "sc" || (kw >= 370 && nm >= 700)) return "v8";
  return kw >= 205 ? "six" : "four";
}

/** a note's loops: the revs each was recorded at, rising */
export const loopsOf = (note: EngineNote): number[] => (note === "electric" ? [] : Object.values(CLIPS[`engine-${note}`] ?? {}).map(c => c.rpm!).sort((a, b) => a - b));

/** How loud each loop (recorded at `loops` rpm, rising) is at `rpm`: the two either side of it, their powers adding up to one all the way across. */
export function blend(loops: readonly number[], rpm: number, out: number[] = []): number[] {
  const n = loops.length;
  out.length = n;
  out.fill(0);
  if (!n) return out;
  let i = 0;
  while (i < n - 1 && rpm > loops[i + 1]!) i++;
  if (i === n - 1 || rpm <= loops[0]!) { out[rpm <= loops[0]! ? 0 : n - 1] = 1; return out; }
  // (crossed over the middle of the way, by the ear's own scale: near a loop's own revs it's that one alone)
  const k = Math.log(rpm / loops[i]!) / Math.log(loops[i + 1]! / loops[i]!), u = Math.min(1, Math.max(0, (k - 0.15) / 0.7)), a = u * u * (3 - 2 * u) * Math.PI / 2;
  out[i] = Math.cos(a);
  out[i + 1] = Math.sin(a);
  return out;
}

/** How loud (0 … 1) and how bright (its filter, Hz) an engine is at `rev` (0 idle … 1 the red line) with `load` (0 off the pedal … 1 flat out). */
export function voicing(rev: number, load: number): { level: number; tone: number } {
  const r = Math.min(1.05, Math.max(0, rev)), l = Math.min(1, Math.max(0, load));
  return { level: (0.34 + 0.3 * r) * (0.62 + 0.75 * l), tone: 700 + 1500 * r + (1300 + 5200 * r) * l };
}

/** m/s for each 1000 rpm in each gear of an ordinary automatic */
const GEARS = [2.6, 4.2, 6.3, 8.8, 11.6, 14.8];
/** The revs of a car in the traffic doing `v` m/s and gaining `acc` m/s²: held longer in each gear the harder it's going. */
export function guessRpm(v: number, acc: number): number {
  const up = 1900 + 550 * Math.min(3, Math.max(0, acc));
  let rpm = 0;
  for (const g of GEARS) { rpm = (v / g) * 1000; if (rpm < up) break; }
  return Math.max(750, rpm);
}

/** How much higher (over 1) or lower a sound is for coming nearer at `closing` m/s. */
export const doppler = (closing: number): number => 343 / (343 - Math.min(80, Math.max(-80, closing)));

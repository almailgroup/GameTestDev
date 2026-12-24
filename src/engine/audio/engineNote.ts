import { CLIPS } from "./bank";

/**
 * How an engine sounds, in numbers (no Web Audio: tests/enginesound.test.ts): the recordings there
 * are, how their loops are crossed for the revs and the pedal, how load opens it up, a turbo's
 * spooling, and what the revs of a car in the traffic, which has none, must be for how it's going.
 * Which car has which, and what it changes of its own: engines.ts.
 */
export type EngineNote = "muscle" | "truck" | "jaguar" | "maserati" | "v6" | "cayenne" | "straight6" | "four" | "mini" | "twelve" | "diesel" | "electric";

/** A recording's loops the one way or the other (its throttle open, or shut), its idle the first of both: their names, the revs each turns at, and how alike each is to the one before it (`meets`). */
export interface Loops { keys: string[]; rpm: number[]; meets: number[] }
export function loopsOf(note: EngineNote, way: "on" | "off" = "on"): Loops {
  const l: Loops = { keys: [], rpm: [], meets: [] };
  if (note === "electric") return l;
  const own = Object.entries(CLIPS[`engine-${note}`] ?? {}).filter(([k, c]) => c.rpm && (k === "idle" || k.startsWith(way))).sort((a, b) => a[1].rpm! - b[1].rpm!);
  // (one with no recording of its throttle shut: the same loops, only quieter and duller)
  if (own.length < 2 && way === "off") return loopsOf(note);
  for (const [k, c] of own) { l.keys.push(k); l.rpm.push(c.rpm!); l.meets.push(way === "on" ? c.meets ?? 0 : 0); }
  return l;
}

/**
 * How loud each loop (recorded at `loops` rpm, rising) is at `rpm`: the two either side of it, as
 * loud together all the way across as either alone. They turn in step, each lying over the last as
 * well as it can (tools/audio/revs.py), so what they've in common adds up: `meets` says how much.
 */
export function blend(loops: readonly number[], rpm: number, out: number[] = [], meets?: readonly number[]): number[] {
  const n = loops.length;
  out.length = n;
  out.fill(0);
  if (!n) return out;
  let i = 0;
  while (i < n - 1 && rpm > loops[i + 1]!) i++;
  if (i === n - 1 || rpm <= loops[0]!) { out[rpm <= loops[0]! ? 0 : n - 1] = 1; return out; }
  // (crossed over the middle of the way, by the ear's own scale: near a loop's own revs it's that one alone)
  const k = Math.log(rpm / loops[i]!) / Math.log(loops[i + 1]! / loops[i]!), u = Math.min(1, Math.max(0, (k - 0.15) / 0.7)), a = u * u * (3 - 2 * u) * Math.PI / 2;
  const c = Math.cos(a), s = Math.sin(a), even = 1 / Math.sqrt(1 + 2 * Math.max(0, meets?.[i + 1] ?? 0) * c * s);
  out[i] = c * even;
  out[i + 1] = s * even;
  return out;
}

/** How far open its throttle sounds for how hard it's working (0 shut … 1): the two ways' loops are crossed by it, early on. */
export function open(load: number): number {
  const u = Math.min(1, Math.max(0, (load - 0.03) / 0.35));
  return u * u * (3 - 2 * u);
}

/** A turbo's boost a moment on (`dt` s), 0 … 1: it takes its time to come, with revs and an open throttle, and goes at once. */
export function spooling(boost: number, rev: number, load: number, dt: number): number {
  const want = Math.min(1, Math.max(0, load)) * Math.min(1, Math.max(0, (rev - 0.05) / 0.32));
  return boost + (want - boost) * (1 - Math.exp(-dt / (want > boost ? 0.45 : 0.12)));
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

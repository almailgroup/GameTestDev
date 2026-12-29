import { personaOf, type Persona, type PersonaKind } from "../../engine/character/persona";
import { rush, within } from "../life/rhythm";
import type { Category } from "./catalog";

/**
 * Who's at the wheel of each vehicle in the traffic: a person (engine/character/persona.ts: the one
 * who's seen sitting in it, `whoDrives`), and how that person drives. The one who's always late and
 * sure of themselves is fast, close behind, brakes late, cuts in, hoots, signals as they move or not
 * at all and noses over the line at a red light; the careful elder is slow off the mark, leaves room,
 * signals for a good three seconds and pulls up well short. What isn't character is drawn from the
 * traffic's seed and the vehicle's number (the same seed, the same drivers), and all of it leans the
 * way drivers of that kind of vehicle do (a sports car's hurries, a lorry's keeps right). From how
 * bold they are at the wheel comes how fast they'd go against the limit, how close they follow, how
 * late they brake, how small a gap they take, how fast they take a bend; and, each drawn apart, how
 * quick they are to react, how much they wander in their lane and which side of it they like,
 * whether they dither or look at their phone.
 *
 * The figures come from:
 * - Kesting, Treiber, Helbing, "Agents for Traffic Simulation" (arXiv 0805.0300), table 2: the
 *   Intelligent Driver Model's numbers for a timid, a normal and an aggressive driver and a lorry's
 *   (time gap 1.8 / 1.5 / 1.0 / 2.0 s, standing gap 4 / 2 / 1 / 4 m, pulling away 1.0 / 1.4 / 2.0 /
 *   0.7 m/s², braking 1 / 2 / 3 / 2 m/s²); and changing lane as MOBIL has it, for what it gains
 *   against what it costs the ones behind (politeness 0.2 … 1; nobody made to brake over 4 m/s²).
 * - Treiber, Kesting, Helbing, "Delays, inaccuracies and anticipation in microscopic traffic models"
 *   (Physica A 360, 2006): a gap is judged to within about 5 %, a closing speed to within 0.01 of
 *   the gap a second, wrong the same way for some 20 s at a time.
 * - Johansson, Rumar, "Drivers' brake reaction times" (Human Factors 13, 1971): half of drivers
 *   brake within 0.9 s of being surprised, a quarter take over 1.2 s.
 * - On-road driving tests (the sober runs gathered in Psychopharmacology 237, 2020, PMC7036056): a
 *   car's place in its lane varies with a standard deviation of 0.18 … 0.21 m, ± 0.04 between drivers.
 * - Al-Matawah, Jadaan, Freeman, "Analysis of speed related behavior of Kuwaiti drivers"
 *   (Periodica Polytechnica Transp. Eng. 48, 2020; 536 drivers in Kuwait): 37 % disregard the
 *   motorway's limit quite often or more; 43 % sit close behind a slow driver to move them on; 66 %
 *   pass one in the fast lane on its right; 12 % go through a red light as often as that, 52 % never
 *   do; sounding the horn in annoyance comes third of ten bad habits.
 *
 * Plain numbers in and out: no three.js, and nothing is made per call.
 */

/** the next of a driver's own random numbers, 0 … 1 (their luck is nobody else's: another car more or less on the roads doesn't change it) */
export function luck(d: Driver): number {
  let t = (d.dice = (d.dice + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * A number that wanders: a smooth curve (a uniform cubic B-spline: its slope and its bend never
 * jump) through random heights, about 1 in standard deviation and never over `DRIFT_MOST` from 0.
 * It goes by how far on it's moved (one knot for each 1), not by the clock or the frame.
 */
export class Drift {
  a = 0.5; b = 0.5; c = 0.5; d = 0.5; u = 0.5;
  value = 0.5;
  start(w: Driver): void {
    this.a = knot(w); this.b = knot(w); this.c = knot(w); this.d = knot(w);
    this.u = luck(w); this.value = 0;
    this.on(0, w);
  }
  on(du: number, w: Driver): number {
    let u = this.u + du;
    while (u >= 1) { u--; this.a = this.b; this.b = this.c; this.c = this.d; this.d = knot(w); }
    this.u = u;
    const v = 1 - u, u2 = u * u, u3 = u2 * u;
    return (this.value = (v * v * v * this.a + (3 * u3 - 6 * u2 + 4) * this.b + (3 * (u + u2 - u3) + 1) * this.c + u3 * this.d) / 6);
  }
}
/** the furthest a `Drift` goes from 0 */
export const DRIFT_MOST = 2.5;
const knot = (w: Driver): number => (luck(w) * 2 - 1) * DRIFT_MOST;

/** how each kind of vehicle's drivers lean: the middle of how bold they are, how far either side of it they go, and the share of them who are learners or elderly */
const LEAN: Record<Category, readonly [mid: number, spread: number, slow: number]> = {
  suv: [0.5, 0.42, 0.07], luxury_suv: [0.66, 0.34, 0.03], pickup: [0.52, 0.42, 0.04], sedan: [0.46, 0.42, 0.1], hatchback: [0.36, 0.34, 0.2], coupe: [0.76, 0.24, 0.01],
  van: [0.42, 0.3, 0.02], taxi: [0.5, 0.3, 0], bus: [0.28, 0.16, 0], truck: [0.22, 0.18, 0], motorbike: [0.66, 0.3, 0], sand: [0.6, 0.3, 0],
};

/** how a driver signals: in good time; only as they start across; not at all */
export const SIGNALS = 0, SIGNALS_LATE = 1, NEVER_SIGNALS = 2;

/** The person at the wheel of the vehicle numbered `uid` (their seed: the body seen in it is made from the same). */
export const whoDrives = (uid: number): number => Math.imul(uid ^ 0x2c9277b5, 0x5bd1e995) >>> 1;

/** the last person asked for (a place on the road is tried for many times over before one's found) */
let lastSeed = -1, last: Persona | null = null;
const person = (seed: number): Persona => (seed === lastSeed && last ? last : (lastSeed = seed, last = personaOf(seed)));

/**
 * How pushy somebody is at the wheel, 0 … 1 (0.54 the middle of people, 0.21 either side): the
 * hurried and the sure of themselves most, the careful and the old least.
 */
export const pushy = (p: Persona): number => 0.4 * p.hurry + 0.34 * p.bold + 0.16 * p.energy + 0.3 * (1 - p.careful) - 0.1 * p.age;
const PUSHY_MID = 0.544, PUSHY_WIDE = 1.93;
const unit = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/** One driver. Everything about them that doesn't change on the way (`dice`: their random numbers' state). */
export class Driver {
  dice = 1;
  /** who they are: their seed (persona.ts), and the one word for them */
  person = 0;
  kind: PersonaKind = "steady";
  /** 0 the most careful … 1 the most aggressive */
  bold = 0.5;
  /** (× the road's speed, and the vehicle's own share of it) how fast they'd go with nothing in the way */
  keen = 0.95;
  /** × that on the open highway, and in town: the same person may fly along the one and dawdle in the other */
  open = 1;
  town = 1;
  /** how hard they pull away, × the vehicle's usual; and how steadily they hold a speed (how far it wanders, as a share of it) */
  pull = 1;
  steady = 0.025;
  /** seconds they take to react to something new */
  react = 0.95;
  /** seconds behind the one ahead they like to be; metres behind it, stood in a queue */
  headway = 1.3;
  still = 2.1;
  /** the braking they come up to things with, m/s² (more: later, and firmer) */
  brake = 3.1;
  /** the braking beyond which they'd sooner go through an amber than stop for it, m/s² */
  gamble = 2.9;
  /** how much of a careful driver's gap they want in a lane to move into it (× that) */
  nerve = 0.9;
  /** seconds stuck behind something slow before they look for a way round it */
  patience = 2.5;
  /** which side of the lane they like (−1 left … 1 right), and how much they wander about that, m (standard deviation) */
  side = 0.1;
  wander = 0.19;
  /** how far they cut a bend, × the usual */
  cuts = 0.9;
  /** SIGNALS, SIGNALS_LATE or NEVER_SIGNALS; and how long the indicator's on before they move, s */
  signals = SIGNALS;
  notice = 1.7;
  /** how likely they are to let a gap they could take go by, or to think better of a lane change they've begun */
  dither = 0.1;
  /** how likely to be on the phone when a light goes green; to put the hazard lights on when the traffic's suddenly slowing; to know where the speed cameras are (1 or 0) */
  phone = 0.06;
  hazards = 1;
  cameras = 1;
  /** how readily they sound the horn or flash their lamps at somebody, 0 … 1 */
  horn = 0.45;
  /** where they pull up at a red light, m short of where most do (under 0: up to the line, their nose over it by as much at the most) */
  line = 0;
  /** the sideways pull they take round a bend or a turn, × the most anybody does (0.62 … 1) */
  corner = 0.82;
}

/** Make `d` the driver of the vehicle numbered `uid`, in a traffic of this seed. */
export function drawDriver(d: Driver, seed: number, uid: number, category: Category): Driver {
  d.dice = Math.imul(seed ^ 0x2f6b1d35, 0x9e3779b1) ^ Math.imul(uid + 1, 0x85ebca6b);
  luck(d);
  const [mid, spread, slow] = LEAN[category] ?? LEAN.sedan;
  const p = person(whoDrives(uid));
  d.person = p.seed;
  d.kind = p.kind;
  // (who they are, about the middle of their kind of vehicle's drivers; a little of it the day they're having)
  const lean = (pushy(p) - PUSHY_MID) * PUSHY_WIDE + (luck(d) - 0.5) * 0.25;
  let b = mid + (lean < -1 ? -1 : lean > 1 ? 1 : lean) * spread;
  // (the learners and the elderly: among the old and the unsure, as many as that kind of vehicle has)
  const timid = (p.age > 0.7 || p.bold < 0.2) && luck(d) < slow / 0.29;
  if (timid) b *= 0.25;
  d.bold = b = b < 0.02 ? 0.02 : b > 0.98 ? 0.98 : b;
  const heavy = category === "bus" || category === "truck";
  // (half of all drivers over 0.95 of the limit or so, one in three over it; the boldest well over, the slowest well under)
  d.keen = 0.76 + 0.42 * b + (luck(d) - 0.5) * 0.1 + (b > 0.7 ? (b - 0.7) * 0.3 : 0) - (timid ? 0.06 : 0);
  // (half within 0.9 s, a quarter over 1.2: the logarithm's bell curve, three numbers added near enough making one;
  // the old and the slow-moving the slower of them)
  const bell = (luck(d) + luck(d) + luck(d) - 1.5) * 1.6 + (0.6 * p.age + 0.4 * (1 - p.energy) - 0.416) * 2.44;
  const r = 0.9 * Math.exp(0.43 * bell) * (timid ? 1.25 : 1);
  d.react = r < 0.6 ? 0.6 : r > 1.8 ? 1.8 : r;
  const gap = (heavy ? 1.9 : 1.75 - 0.95 * b + 0.3 * (p.careful - 0.5)) + (luck(d) - 0.5) * 0.2;
  d.headway = gap < 0.72 ? 0.72 : gap;
  d.still = (heavy ? 3 : 3.2 - 1.9 * b) + (luck(d) - 0.5) * 0.6;
  d.brake = 2.3 + 1.9 * b;
  d.gamble = 3.7 - 1.7 * b;
  d.nerve = 1.2 - 0.68 * b;
  d.patience = (5 - 3.9 * b) * (1.13 - 0.3 * p.hurry);
  d.side = luck(d) + luck(d) - 1;
  d.wander = 0.19 * (0.75 + luck(d) * 0.5) * (timid ? 1.15 : 1) * (1.1 - 0.2 * p.careful);
  d.cuts = 0.3 + b * 1.1;
  // (the careful signal, and in good time; the careless and the hurried as they move, a few of them never)
  const s = luck(d), slack = heavy ? 0 : unit(0.55 - p.careful + 0.3 * p.hurry);
  d.signals = s < 0.008 + 0.11 * slack ? NEVER_SIGNALS : s < 0.03 + 0.5 * slack ? SIGNALS_LATE : SIGNALS;
  d.notice = d.signals === SIGNALS ? Math.max(1.6, 1.75 + 1.4 * p.careful - 0.7 * b) : 0.5;
  d.dither = timid ? 0.5 : 0.3 * (1 - b) * (1 - b) + 0.4 * Math.max(0, 0.3 - p.bold);
  d.phone = heavy ? 0.01 : (0.02 + luck(d) * 0.1) * (0.5 + p.sociable) * (1.3 - 0.6 * p.careful);
  d.hazards = luck(d) < 0.2 + 0.5 * p.careful ? 1 : 0;
  d.cameras = luck(d) < 0.85 ? 1 : 0;
  // (each their own on every kind of road: the bold open up on a highway, but a good half of it is taste)
  d.open = 0.9 + 0.22 * b + (luck(d) + luck(d) - 1) * (heavy ? 0.05 : 0.13);
  d.town = 1 + (luck(d) + luck(d) - 1) * (heavy ? 0.06 : 0.17);
  // (quick off the mark, or slow: how much go they have, as much as how bold)
  d.pull = (0.62 + 0.7 * b) * (0.8 + luck(d) * 0.26 + p.energy * 0.14);
  d.brake *= 0.88 + luck(d) * 0.24;
  d.steady = 0.012 + luck(d) * luck(d) * 0.045;
  // (the horn: the hurried and the sure of themselves; the shy and the worn out hardly ever)
  const loud = 0.45 * p.hurry + 0.3 * p.bold + 0.25 * (1 - p.careful) + (luck(d) - 0.5) * 0.2;
  d.horn = heavy ? 0.25 : unit(p.kind === "shy" || p.kind === "tired" ? loud * 0.5 : loud);
  // (at a red light: the careful a good way back from the line, the restless on it or a nose over)
  const back = 0.55 + (p.careful - 0.5) * 2.4 - (b - 0.5) * 1.4 + (luck(d) - 0.5) * 0.9;
  d.line = heavy ? 0.4 + luck(d) : back < -0.6 ? -0.6 : back > 2.6 ? 2.6 : back;
  d.corner = heavy ? 0.75 : 0.62 + 0.38 * b;
  return d;
}

/** how fast they'd go on a road of this kind with nothing in the way, × what the road and the vehicle allow */
export function speedLiked(d: Driver, road: "highway" | "main" | "street" | "track"): number {
  const v = d.keen * (road === "highway" ? d.open : d.town);
  return v < 0.6 ? 0.6 : v > 1.4 ? 1.4 : v;
}

/** The lane they'd choose on a road of `lanes` (0 the inside, fast one): the bold in the fast lane, the careful and the heavy to the right. `toss`: 0 … 1. */
export function laneLiked(d: Driver, lanes: number, toss: number): number {
  const at = Math.floor((1.12 - d.bold * 1.25 + (toss - 0.5) * 0.7) * lanes);
  return at < 0 ? 0 : at >= lanes ? lanes - 1 : at;
}

/** How the hour tells on everybody (0 … 1 each): hurried in the rush, calm in the small hours; null: any time. */
export const hurried = (hour: number | null): number => (hour === null ? 0.3 : rush(hour) ? 1 : within(hour, 23, 6) ? 0 : 0.3);

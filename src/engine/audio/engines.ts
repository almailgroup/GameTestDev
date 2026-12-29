import { catalogModel } from "../../world/traffic/catalog";
import type { EngineNote } from "./engineNote";

/**
 * What's under each car's bonnet, as the real one has it, and how that's made to sound: which
 * recording it turns (engineNote.ts; public/assets/audio/CREDITS.md says what each is of, and which
 * cars are played by another's), and what's laid over it to make it that car's own.
 */
export type Induction = "na" | "turbo" | "twin-turbo" | "supercharged" | "electric";

export interface Voice {
  /** how loud it is beside an ordinary car */
  loud: number;
  /** what makes that so, once the rest of this is done to it (EVEN, below) */
  even?: number;
  /** how much rasp there is in it flat out */
  rasp: number;
  /** its exhaust's own ring: where, Hz, and how strong, dB */
  pipe: readonly [number, number];
  /** its bottom (under 130 Hz) and its edge (over 2.4 kHz), dB */
  low: number; edge: number;
  /** a beat in its firing brought out: which multiple of its cycle (rpm / 120), and by how much, dB (4 in a V8, one bank's: its burble) */
  beat?: readonly [number, number];
  /** a turbo's whistle as it spools and its sigh as the pedal's lifted, 0 … 1 */
  spool?: number;
  /** a supercharger's whine: how many times it sounds a turn of the crank, and how loud, 0 … 1 */
  whine?: readonly [number, number];
  /** pops in the exhaust as the pedal's lifted at speed: how often, 0 … 1 */
  pops?: number;
  /** its motor's (an electric's or a hybrid's): the first of its notes, times a turn, and how loud, 0 … 1 */
  motor?: readonly [number, number];
}

export interface Engine {
  /** its cylinders and how they lie ("V8", "I4"; an electric's "motors") */
  layout: string; cylinders: number; litres: number; induction: Induction; hybrid: boolean;
  /** as the real one idles and is red-lined, rpm, and its forward gears */
  idle: number; redline: number; gears: number;
  note: EngineNote; voice: Voice;
}

/** a car's doors, its indicator's relay: a pickup's or a big 4x4's, a smaller SUV's, a car's */
export type Body = "Big" | "Mid" | "Car";
export interface CarSound extends Engine { body: Body; horn: "hornUS" | "hornJP" | null }

// The kinds of voice, and what each car changes of its own.
const MUSCLE: Voice = { loud: 1.12, rasp: 1.15, pipe: [115, 3.5], low: 2.5, edge: 0, beat: [4, 3], pops: 0.25 };
const BLOWN: Voice = { ...MUSCLE, loud: 1.2, rasp: 1.35, edge: 1.5, whine: [7.1, 0.8], pops: 0.5 };
const TRUCK: Voice = { loud: 0.95, rasp: 0.6, pipe: [95, 2], low: 2, edge: -3, beat: [4, 1.5] };
const AMG: Voice = { loud: 1.12, rasp: 1.35, pipe: [150, 5], low: 3.5, edge: 0, beat: [4, 5], spool: 0.3, pops: 0.9 };
const HOWL: Voice = { loud: 1.12, rasp: 1.2, pipe: [430, 4], low: 0, edge: 2.5, pops: 0.35 };
const V6: Voice = { loud: 0.82, rasp: 0.6, pipe: [260, 2], low: 0, edge: -1 };
const TURBO6: Voice = { loud: 0.92, rasp: 0.85, pipe: [210, 3], low: 1, edge: -1.5, spool: 0.7 };
const SIX: Voice = { loud: 1.02, rasp: 1.1, pipe: [520, 4], low: 0, edge: 2, spool: 0.45, pops: 0.7 };
const FOUR: Voice = { loud: 0.7, rasp: 0.5, pipe: [380, 1.5], low: -1, edge: 0 };
const TURBO4: Voice = { loud: 0.78, rasp: 0.6, pipe: [240, 2], low: 0, edge: -2, spool: 0.45 };
const HYBRID: Voice = { loud: 0.62, rasp: 0.35, pipe: [300, 1], low: -1, edge: -4, motor: [4, 0.35] };
const HUSHED: Voice = { loud: 0.72, rasp: 0.4, pipe: [120, 1.5], low: 1, edge: -6, spool: 0.12 };

type Row = readonly [layout: string, litres: number, induction: Induction, idle: number, redline: number, gears: number, note: EngineNote, voice: Voice, own?: Partial<Voice>, hybrid?: 1];
const CARS: Record<string, Row> = {
  // American V8s: the Challenger's Hemi is the Charger's own family
  "charger-rt": ["V8", 5.7, "na", 650, 5800, 5, "muscle", MUSCLE, { loud: 1.02, pops: 0.15 }],
  "charger-hellcat": ["V8", 6.2, "supercharged", 700, 6200, 8, "muscle", BLOWN],
  "ram-trx": ["V8", 6.2, "supercharged", 700, 6200, 8, "muscle", BLOWN, { pipe: [95, 4], low: 3.5, edge: -0.5, whine: [7.1, 0.65], pops: 0.3 }],
  "raptor-r": ["V8", 5.2, "supercharged", 700, 6500, 10, "muscle", BLOWN, { pipe: [140, 4], low: 2, edge: 2.5, beat: [4, 1.5], whine: [9.2, 0.55], pops: 0.45 }],
  "mustang-96": ["V8", 4.6, "na", 750, 6000, 5, "muscle", MUSCLE, { loud: 1.15, pipe: [180, 5], low: 1, edge: 1.5, beat: [4, 2], pops: 0.4 }],
  "mustang-boss": ["V8", 5, "na", 750, 7500, 6, "maserati", HOWL, { loud: 1.18, rasp: 1.4, pipe: [210, 5], low: 2, beat: [4, 3.5], pops: 0.55 }],
  "blazer-k5": ["V8", 5.7, "na", 600, 4600, 3, "truck", TRUCK, { loud: 1.08, rasp: 1, pipe: [80, 4], low: 3, edge: -1.5, beat: [4, 4] }],
  // big trucks' V8s
  "silverado": ["V8", 5.3, "na", 600, 6000, 8, "truck", TRUCK],
  "sierra": ["V8", 6.2, "na", 600, 6000, 10, "truck", TRUCK, { loud: 1.02, rasp: 0.8, pipe: [105, 3.5], beat: [4, 2.5] }],
  "escalade": ["V8", 6.2, "na", 600, 6000, 10, "truck", TRUCK, { loud: 0.85, pipe: [120, 2.5], edge: -5 }],
  "f150": ["V8", 5.4, "na", 650, 5600, 6, "truck", TRUCK, { pipe: [150, 3], low: 1, beat: [4, 0.5] }],
  "raptor-2010": ["V8", 5.4, "na", 650, 5700, 6, "truck", TRUCK, { loud: 1.08, rasp: 0.95, pipe: [140, 4.5], edge: -1, beat: [4, 1.5] }],
  "express-van": ["V8", 5.3, "na", 600, 5600, 4, "truck", TRUCK, { loud: 0.88, pipe: [170, 2], low: 0.5, edge: -2 }],
  "qx80": ["V8", 5.6, "na", 650, 6400, 7, "jaguar", TRUCK, { loud: 0.85, pipe: [200, 2.5], low: 1, edge: -3, beat: [4, 0.5] }],
  // European and Japanese V8s
  "range-sport": ["V8", 5, "supercharged", 650, 6500, 8, "jaguar", AMG, { pipe: [190, 4.5], beat: [4, 3], edge: 1.5, spool: undefined, whine: [8.6, 0.22], pops: 1 }],
  "g63": ["V8", 4, "twin-turbo", 650, 6500, 9, "jaguar", AMG, { loud: 1.18, low: 4.5, pipe: [125, 5.5] }],
  "c63s-coupe": ["V8", 4, "twin-turbo", 700, 7000, 9, "jaguar", AMG, { pipe: [175, 5], low: 2.5, edge: 1, pops: 1 }],
  "s63-coupe": ["V8", 4, "twin-turbo", 650, 7000, 9, "jaguar", AMG, { loud: 1, pipe: [155, 4], edge: -1.5, pops: 0.6 }],
  "maybach": ["V8", 4, "twin-turbo", 600, 6500, 9, "jaguar", HUSHED],
  "panamera": ["V8", 4, "twin-turbo", 650, 6800, 8, "jaguar", AMG, { loud: 1.02, rasp: 1, pipe: [260, 4], low: 1.5, edge: 0.5, beat: [4, 1.5], pops: 0.45 }],
  "c63-507": ["V8", 6.2, "na", 700, 7200, 7, "maserati", HOWL, { loud: 1.2, rasp: 1.35, pipe: [240, 5], low: 3, edge: 1, beat: [4, 4], pops: 0.6 }],
  "is-f": ["V8", 5, "na", 700, 6800, 8, "maserati", HOWL, { loud: 1.02, pipe: [480, 4.5], low: -0.5, edge: 1.5, pops: 0.15 }],
  // twelves
  "s65-coupe": ["V12", 6, "twin-turbo", 600, 6000, 7, "twelve", HUSHED, { loud: 0.95, rasp: 0.7, pipe: [220, 3], edge: -2, spool: 0.35 }],
  "continental": ["W12", 6, "twin-turbo", 650, 6400, 6, "twelve", HUSHED, { loud: 1, rasp: 0.95, pipe: [140, 4.5], low: 3, edge: -2.5, spool: 0.3, pops: 0.35 }],
  // sixes
  "gladiator": ["V6", 3.6, "na", 650, 6400, 8, "v6", V6, { loud: 0.88 }],
  "traverse": ["V6", 3.6, "na", 650, 7000, 9, "v6", V6, { loud: 0.74, pipe: [340, 2.5], edge: -2.5 }],
  "cayenne": ["VR6", 3.6, "na", 650, 6700, 8, "cayenne", V6, { loud: 0.86, rasp: 0.8, pipe: [420, 3.5], low: 1, edge: 0 }],
  "ls500h": ["V6", 3.5, "na", 700, 6600, 10, "v6", HYBRID, { loud: 0.62, pipe: [420, 2], motor: [4, 0.3] }, 1],
  "lc300": ["V6", 3.5, "twin-turbo", 650, 6000, 10, "cayenne", TURBO6, { loud: 0.84, low: 0, edge: -3 }],
  "lc300-tt": ["V6", 3.5, "twin-turbo", 650, 6000, 10, "cayenne", TURBO6, { loud: 0.88, pipe: [180, 3], edge: -2 }],
  "lx700h": ["V6", 3.4, "twin-turbo", 700, 6000, 10, "cayenne", TURBO6, { loud: 0.74, edge: -4.5, spool: 0.45, motor: [4, 0.25] }, 1],
  "raptor": ["V6", 3.5, "twin-turbo", 650, 6000, 10, "cayenne", TURBO6, { loud: 1.05, rasp: 1.25, pipe: [130, 4.5], low: 2, edge: 0, spool: 1, pops: 0.35 }],
  "bronco": ["V6", 2.7, "twin-turbo", 700, 6250, 10, "cayenne", TURBO6, { pipe: [280, 3.5], low: 0, edge: -1, spool: 0.85 }],
  "m4": ["I6", 3, "twin-turbo", 700, 7200, 8, "straight6", SIX, { rasp: 1.3 }],
  "x5": ["I6", 3, "turbo", 650, 7000, 8, "straight6", SIX, { loud: 0.82, rasp: 0.7, pipe: [330, 3], low: 0.5, edge: -1.5, spool: 0.35, pops: 0.1 }],
  // fours: the Cooper S's is the John Cooper Works's own engine, and the 330i's
  "mini-jcw": ["I4", 2, "turbo", 750, 6500, 6, "mini", TURBO4, { loud: 0.98, rasp: 1.15, pipe: [300, 4.5], low: 1, edge: 1, spool: 0.5, pops: 1 }],
  "bmw-330i": ["I4", 2, "turbo", 700, 6500, 8, "mini", TURBO4, { loud: 0.82, rasp: 0.75, pipe: [210, 3], pops: 0.15 }],
  "q5": ["I4", 2, "turbo", 700, 6800, 7, "mini", TURBO4, { loud: 0.76, pipe: [260, 2.5], edge: -2.5 }],
  "ct5": ["I4", 2, "turbo", 700, 6500, 10, "mini", TURBO4, { loud: 0.76, pipe: [180, 2.5], edge: -3 }],
  "malibu": ["I4", 1.5, "turbo", 750, 6500, 7, "mini", TURBO4, { loud: 0.68, pipe: [360, 2], low: -1.5, edge: -3, spool: 0.3 }],
  "captiva": ["I4", 1.5, "turbo", 750, 6000, 8, "mini", TURBO4, { loud: 0.7, pipe: [420, 2.5], low: -2, edge: -1, spool: 0.35 }],
  "canyon": ["I4", 2.7, "turbo", 650, 6000, 8, "mini", TURBO4, { loud: 0.92, rasp: 0.8, pipe: [115, 4], low: 2.5, edge: -3.5, spool: 0.6 }],
  "polo": ["I4", 1.6, "na", 700, 6200, 6, "four", FOUR, { loud: 0.72, pipe: [520, 2.5], low: -2.5, edge: 1 }],
  "rav4": ["I4", 2.5, "na", 900, 6000, 6, "four", HYBRID, { loud: 0.68, pipe: [260, 1.5] }, 1],
  "nx350h": ["I4", 2.5, "na", 900, 6000, 6, "four", HYBRID, { loud: 0.6, pipe: [300, 1] }, 1],
  "camry": ["I4", 2.5, "na", 900, 6000, 6, "four", HYBRID, { loud: 0.65, pipe: [340, 2] }, 1],
  "avalon": ["I4", 2.5, "na", 900, 6000, 6, "four", HYBRID, { loud: 0.6, pipe: [300, 1.5], edge: -5 }, 1],
  "es300h": ["I4", 2.5, "na", 900, 6000, 6, "four", HYBRID, { loud: 0.55, pipe: [280, 1], edge: -6 }, 1],
  "lc250": ["I4", 2.4, "turbo", 700, 6000, 8, "mini", TURBO4, { loud: 0.84, pipe: [150, 3], low: 1.5, edge: -3, spool: 0.55, motor: [4, 0.25] }, 1],
  // the camps' own: a small four behind the seats through hardly any silencer, and the quad's twin under its rider, higher and thinner
  "dune-buggy": ["I4", 1.4, "na", 1300, 8200, 4, "four", FOUR, { loud: 0.98, rasp: 1.3, pipe: [230, 5], low: 1.5, edge: 1.5, pops: 0.6 }],
  "quad-bike": ["I2", 0.7, "na", 1300, 8600, 4, "four", FOUR, { loud: 0.8, rasp: 1.1, pipe: [170, 5.5], low: 0, edge: -1, beat: [1, 3], pops: 0.3 }],
  // motors
  "cybertruck": ["motors", 0, "electric", 0, 15000, 1, "electric", { loud: 1, rasp: 0, pipe: [900, 0], low: 0, edge: 0, motor: [4, 1] }],
  "hummer-ev": ["motors", 0, "electric", 0, 13000, 1, "electric", { loud: 1.1, rasp: 0, pipe: [260, 4], low: 3, edge: -3, motor: [3, 1] }],
};
/**
 * What each is turned up or down by to be as loud as its `loud` says, its exhaust's ring and all: measured on a
 * hard pull, as the ear weighs it (change a car's voice much, and it's to be measured again).
 */
const EVEN: Record<string, number> = { "blazer-k5": 0.84, bronco: 1.02, captiva: 1.29, lc250: 1.23, lc300: 1.07, "lc300-tt": 1.1, nx350h: 1.36, q5: 1.33, rav4: 1.35, traverse: 1.19, x5: 1.15, cayenne: 1.1, escalade: 1.13, g63: 0.64, "hummer-ev": 1.11, lx700h: 1.07, qx80: 1.04, "range-sport": 0.68, canyon: 1.18, cybertruck: 1.14, f150: 1.13, gladiator: 1.17, "ram-trx": 1.03, raptor: 1.1, "raptor-2010": 0.97, "raptor-r": 1.09, sierra: 1.05, silverado: 1.16, avalon: 1.33, "bmw-330i": 1.26, camry: 1.29, "charger-hellcat": 1.09, "charger-rt": 1, ct5: 1.3, es300h: 1.37, "is-f": 1.1, ls500h: 1.33, malibu: 1.33, maybach: 1.29, panamera: 0.87, "mini-jcw": 1.08, polo: 1.19, "c63-507": 0.7, "c63s-coupe": 0.56, continental: 1.13, m4: 1.11, "mustang-96": 0.95, "mustang-boss": 0.67, "s63-coupe": 0.63, "s65-coupe": 1.08, "express-van": 1.18 };
/** the makers whose horn is one of the two recorded for them */
const AMERICAN = /^(charger|ram|raptor|mustang|blazer|silverado|sierra|escalade|f150|express|bronco|gladiator|traverse|ct5|malibu|canyon|cybertruck|hummer)/, TOYOTA = /^(camry|rav4|avalon|lc|lx|es300|nx350|ls500|is-f)/;

/** the kinds a car not listed is played by, from what its figures say it has */
const LIKE: Record<Exclude<EngineNote, never>, Voice> = { muscle: BLOWN, truck: TRUCK, jaguar: AMG, maserati: HOWL, v6: V6, cayenne: TURBO6, straight6: SIX, four: FOUR, mini: TURBO4, twelve: HUSHED, diesel: { ...TRUCK, loud: 1, edge: -4, beat: undefined }, electric: { loud: 1, rasp: 0, pipe: [900, 0], low: 0, edge: 0, motor: [4, 1] } };

/** Which recording a car would be played from by its kind of engine (catalog.json's `engine`), its power (kW) and torque (N·m) alone. */
export function engineNote(kind: string, kw: number, nm: number): EngineNote {
  if (kind === "electric" || kind === "diesel") return kind;
  if (kind === "v8") return "truck";
  if (kind === "sc") return "muscle";
  if (kw >= 370 && nm >= 700) return "jaguar";
  if (kind === "turbo") return kw >= 205 ? "cayenne" : "mini";
  return kw >= 205 ? "v6" : "four";
}

const CYLINDERS: Record<string, number> = { V8: 8, V12: 12, W12: 12, V6: 6, VR6: 6, I6: 6, I4: 4, I2: 2 };
const known = new Map<string, CarSound>();

/** How the car of that id (catalog.json's) sounds; one that isn't listed by its figures (`or`; none: a lorry's diesel). */
export function soundOf(id: string, or?: { kind: string; kw: number; nm: number; idle?: number; redline?: number; kg?: number }): CarSound {
  let s = known.get(id);
  if (s) return s;
  const m = catalogModel(id), r = CARS[id], c = m?.specs, kg = c?.kg ?? or?.kg ?? 1800;
  const body: Body = m?.category === "pickup" || m?.category === "van" || kg >= 2350 ? "Big" : m ? (m.category === "suv" || m.category === "luxury_suv" ? "Mid" : "Car") : kg >= 1900 ? "Mid" : "Car";
  const horn = AMERICAN.test(id) ? "hornUS" : TOYOTA.test(id) ? "hornJP" : null;
  if (r) {
    const [layout, litres, induction, idle, redline, gears, note, voice, own, hybrid] = r;
    s = { layout, litres, induction, idle, redline, gears, note, cylinders: CYLINDERS[layout] ?? 0, hybrid: !!hybrid, voice: { ...voice, ...own, even: EVEN[id] ?? 1 }, body, horn };
  } else {
    const kind = c?.engine ?? or?.kind ?? "diesel", note = engineNote(kind, c?.kw ?? or?.kw ?? 200, c?.nm ?? or?.nm ?? 700);
    s = { layout: "", litres: 0, cylinders: 0, induction: kind === "electric" ? "electric" : kind === "sc" ? "supercharged" : kind === "turbo" ? "turbo" : "na", hybrid: kind === "hybrid", idle: or?.idle ?? 700, redline: c?.redline ?? or?.redline ?? 6000, gears: c?.gears.length ?? 6, note, voice: LIKE[note], body, horn };
  }
  known.set(id, s);
  return s;
}

/** the one recording a phone plays all the traffic's engines of a kind from, to fetch and to hold fewer: a V8's, a six's, a four's */
const PLAIN: Partial<Record<EngineNote, EngineNote>> = { muscle: "truck", jaguar: "truck", maserati: "truck", twelve: "v6", cayenne: "v6", straight6: "v6", mini: "four" };
const plained = new Map<CarSound, CarSound>();
export function plain(s: CarSound): CarSound {
  const note = PLAIN[s.note];
  let p = note ? plained.get(s) : s;
  if (!p) plained.set(s, p = { ...s, note: note! });
  return p;
}

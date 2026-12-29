import data from "./catalog.json";
import { SAND_KINDS } from "./sandKinds";

/**
 * The game's vehicles: every one made from a model on Sketchfab, listed in catalog.json (written by
 * tools/build-model-cars.mjs: `node tools/build-model-cars.mjs add <sketchfab link>` builds a model
 * and adds it; public/assets/vehicles/CREDITS.md credits each, and tools/model-cars/models.json has
 * what only the tools need: its page, author, licence). Each says what kind of vehicle it is
 * (its category: worked out from its page's words and its measured shape), how often it turns up
 * among its kind, whether the traffic may paint it other colours, the real vehicle's numbers (for
 * driving: engine/vehicle/specs.ts), its size and where its wheels are.
 *
 * Nothing else names a model: the traffic, the car parks, the cars parked about to be driven, the
 * one brought on asking, all pick from here by category, and the game's text calls each by its
 * `label` (its kind: "full-size pickup"), not its maker's name. A category with no model yet gives
 * its share to the others; a place that wants one parks nothing.
 */

export const CATEGORIES = ["suv", "luxury_suv", "pickup", "sedan", "hatchback", "coupe", "van", "taxi", "bus", "truck", "motorbike"] as const;
/** ("sand": the camps' own buggies and quads, sandKinds.ts: never picked for the road or a car park) */
export type Category = (typeof CATEGORIES)[number] | "sand";

/**
 * How a vehicle drives, beside its engine and size (tools/model-cars/handling.mjs, which says what
 * each is, its units, and where the real one's figures come from: docs/car-physics.md).
 */
export interface Handling {
  front: number; cg: number; circle: number; turns: number; rear?: number; slack?: number;
  tyre: string; tyreR?: number; pad: number; stop: number; under: number; spare: number; cd: number; area: number;
  split: number; centre: string; frontDiff?: string; rearDiff?: string; solidFront?: boolean;
  springs: { front: readonly number[]; rear: readonly number[]; roll: number; damp: number; anti: number; bypass?: number };
  shift: number; stall: number; lag: number; launch?: number; slip: number; esc: number; nm: number;
}

export interface CatalogModel {
  id: string;
  /** the files (in public/assets/vehicles): the near pieces (textured, for driving and close by), a phone's, and the traffic's three cheaper bodies */
  file: string;
  phone?: string;
  lods?: string;
  /** a short mark of each file's bytes (`file`'s, `phone`'s, `lods`'s), for its address: a file that's changed has another, so a browser fetches it rather than put the old one it kept with new code */
  v?: string;
  /** "model": made by build-model-cars (the generic one); "cyber": the Cybertruck's own (cybertruck.ts); "made": drawn in code, no file (sandCars.ts) */
  format: "model" | "cyber" | "made";
  category: Category;
  /** its share of its category's traffic (1: as common as any other of its kind) */
  weight: number;
  /** whether the traffic and the car parks may paint it other colours */
  recolour: boolean;
  /** the colours it comes in, if not the traffic's */
  paints?: readonly string[];
  /** ridden astride, holding its bars (a quad) */
  saddle?: boolean;
  /** what the game calls it ("full-size pickup") */
  label: string;
  /** the real vehicle's: power kW, torque N·m, kerb mass kg, wheelbase m, the gearbox, 0–100 km/h s, top speed km/h, which wheels drive, the engine's kind, its red line, its suspension's kind */
  specs: {
    kw: number; nm: number; kg: number; wheelbase: number; gears: number[]; reverse: number; final: number;
    to100: number; top: number; drive: "4wd" | "awd" | "rwd" | "fwd"; engine: string; redline: number; springs: string;
    /** the game's own where it differs (its torque: a little under the real one's, the game's gearbox having no torque converter) */
    game?: Partial<{ nm: number; steer: number; seat: [number, number, number]; chase: { distance: number; height: number }; mass: number; label: string }>;
    /** how it drives (every one the tool's written; tests' made-up ones may have none) */
    handling?: Handling;
  };
  /** its size (m, mirrors and all), its wheels' middles (x across, +x its left; z along, +z its front) and size, the steering wheel's middle */
  size: { length: number; width: number; height: number };
  wheelbase: number;
  wheel: { radius: number; width: number };
  wheels: [number, number][];
  steer: { at: [number, number, number]; own: boolean };
  /** the driver's door opens (the model's own); false: got into without one */
  door: boolean;
}

/** every model, as catalog.json lists them */
export const MODELS: readonly CatalogModel[] = (data as unknown as { models: CatalogModel[] }).models;

const BY_ID = new Map([...MODELS, ...SAND_KINDS].map(m => [m.id, m]));

/** The model of that id, or null. */
export function catalogModel(id: string): CatalogModel | null {
  return BY_ID.get(id) ?? null;
}

export function isCategory(s: string): s is Category {
  return (CATEGORIES as readonly string[]).includes(s);
}

/** the roads the traffic drives on */
export type RoadKind = "highway" | "main" | "street" | "track";
export type Mix = Partial<Record<Category, number>>;

/**
 * Kuwait's traffic, by the road: mostly SUVs (a fifth of them the big luxury ones), pickups and
 * saloons, some taxis and vans; buses and lorries on the main roads and highways only; a few
 * motorbikes (delivery riders) in town. The desert's tracks: 4×4s and pickups.
 */
export const MIX: Record<RoadKind, Mix> = {
  highway: { suv: 28, luxury_suv: 9, pickup: 20, sedan: 20, hatchback: 3, coupe: 3, van: 5, taxi: 4, bus: 2, truck: 6 },
  main: { suv: 28, luxury_suv: 9, pickup: 18, sedan: 21, hatchback: 4, coupe: 2, van: 5, taxi: 6, bus: 3, truck: 3, motorbike: 2 },
  street: { suv: 30, luxury_suv: 9, pickup: 18, sedan: 22, hatchback: 5, coupe: 2, van: 5, taxi: 6, motorbike: 3 },
  track: { suv: 40, luxury_suv: 6, pickup: 48, truck: 4, van: 2 },
};

/** what a place parks: a category, or a mix ("car": a car park's; "home": a villa's; "flat": a block of flats'; "work": a yard's; "desert": a camp's) */
export type Want = Category | "car" | "home" | "flat" | "work" | "desert";
export const PARKED: Record<Exclude<Want, Category>, Mix> = {
  car: { suv: 32, luxury_suv: 10, pickup: 18, sedan: 26, hatchback: 6, coupe: 2, van: 4, taxi: 2 },
  // (a villa's: the family's big SUVs above all; a block of flats': smaller cars, the taxi and the van somebody works with)
  home: { suv: 42, luxury_suv: 16, sedan: 21, pickup: 12, coupe: 4, hatchback: 4, van: 1 },
  flat: { sedan: 38, suv: 26, luxury_suv: 3, pickup: 11, hatchback: 11, van: 6, taxi: 5 },
  work: { pickup: 50, van: 25, truck: 25 },
  desert: { suv: 45, pickup: 50, luxury_suv: 5 },
};

export function mixOf(want: Want): Mix {
  return isCategory(want) ? { [want]: 1 } : PARKED[want] ?? {};
}

/**
 * The model a random number (0 … 1) picks from a mix: first the category, by its share among those
 * that have a model `ok` lets through (a category with none gives its share to the others), then a
 * model of it by their weights. Null if none of the mix's categories has one.
 */
export function pickModel(r: number, mix: Mix, ok: (m: CatalogModel) => boolean = () => true, models: readonly CatalogModel[] = MODELS): CatalogModel | null {
  const of = new Map<Category, CatalogModel[]>();
  for (const m of models) {
    if (!(mix[m.category]! > 0) || m.weight <= 0 || !ok(m)) continue;
    (of.get(m.category) ?? of.set(m.category, []).get(m.category)!).push(m);
  }
  let total = 0;
  for (const c of of.keys()) total += mix[c]!;
  if (total <= 0) return null;
  let at = Math.min(0.999999, Math.max(0, r)) * total;
  for (const [c, list] of of) {
    const w = mix[c]!;
    if (at >= w) { at -= w; continue; }
    // (what's left of the number, spread over the category's models by their weights)
    const sum = list.reduce((a, m) => a + m.weight, 0);
    let u = (at / w) * sum;
    for (const m of list) { u -= m.weight; if (u < 0) return m; }
    return list[list.length - 1]!;
  }
  return null;
}

/** The share of each category a mix gives, once the empty ones' shares have gone to the others (for tests and readouts). */
export function shares(mix: Mix, ok: (m: CatalogModel) => boolean = () => true, models: readonly CatalogModel[] = MODELS): Mix {
  const have = new Set(models.filter(m => m.weight > 0 && ok(m)).map(m => m.category));
  let total = 0;
  for (const c of CATEGORIES) if (have.has(c)) total += mix[c] ?? 0;
  const out: Mix = {};
  for (const c of CATEGORIES) if (have.has(c) && (mix[c] ?? 0) > 0) out[c] = mix[c]! / total;
  return out;
}

/** a deterministic number 0 … 1 from a seed (a place's) */
export function seeded(seed: number): number {
  let x = (seed | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

// ---- paint ---------------------------------------------------------------------------------------

/**
 * The colours the traffic paints the ones that may be (Kuwait's cars: white most of all, then
 * pearl, silver, grey, black, a few beige, dark blue, maroon). Variant 0 is the model's own.
 */
export const PAINTS: readonly (string | null)[] = [null, "#f1f1ef", "#ecebe6", "#e7e2d4", "#b4b8bc", "#7a7e83", "#16181b", "#c8b896", "#1f2c46", "#5a1d20"];

/** how many looks a model has: its own paint, and the others if it may be repainted */
export function variantsOf(m: CatalogModel): number {
  return m.recolour ? (m.paints ?? PAINTS).length : 1;
}

/** the paint of a model's variant (null: its own) */
export function paintOf(m: CatalogModel, variant: number): string | null {
  const p = m.paints ?? PAINTS;
  return m.recolour ? p[variant % p.length] ?? null : null;
}

/** how fast each kind goes, as a share of the road's speed */
export const CRUISE: Record<Category, number> = {
  suv: 1, luxury_suv: 1, pickup: 0.96, sedan: 0.98, hatchback: 0.95, coupe: 1.06, van: 0.86, taxi: 0.92, bus: 0.7, truck: 0.65, motorbike: 0.85, sand: 0.8,
};

/** the body's width (wheels and tyres, not its mirrors), m */
export function bodyWidth(m: CatalogModel): number {
  const x = Math.max(...m.wheels.map(w => Math.abs(w[0])));
  return Math.min(m.size.width, 2 * (x + m.wheel.width / 2) + 0.1);
}

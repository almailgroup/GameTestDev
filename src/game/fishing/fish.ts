import { luckOf } from "../services/service";
import { T, type Text } from "../services/text";

/**
 * The fish of these waters that a rod brings up: where each is found, at what hours and in which months, how big it gets, how it takes the
 * bait and how hard it goes, and what it fetches at the market. All numbers here; what they look like is fishShape.ts's.
 */
export type FishId = "hamour" | "zubaidi" | "safi" | "sheim" | "nagroor" | "shari" | "sobaity" | "nuwaibi" | "maid" | "kanad" | "chim";
/** what's under the float: a pier's or a harbour's piles, the stones along a sea wall, sand off a beach, coral, or deep water */
export type Ground = "harbour" | "rocks" | "sand" | "reef" | "deep";
/** a quarter of the day, by the sun */
export type Part = "dawn" | "day" | "dusk" | "night";

export interface Fish {
  id: FishId; name: Text;
  /** kg: the least and the most of what's caught, and what most of them are */
  kg: readonly [least: number, usual: number, most: number];
  /** kg from cm: a deep-bodied one weighs more for its length (g over cm³) */
  stout: number;
  /** fils a kilogram, on an ordinary day */
  fils: number;
  on: Partial<Record<Ground, number>>;
  hours: Record<Part, number>;
  /** how many there are in each month, January first (0: none, or not to be fished for then) */
  months: readonly number[];
  /** how hard it pulls for its weight; how many times it touches the bait before it takes it */
  fight: number; shy: number;
}
const Y = (winter: number, spring: number, summer: number, autumn: number): number[] => [winter, winter, spring, spring, spring, summer, summer, summer, autumn, autumn, autumn, winter];
export const FISH: Record<FishId, Fish> = {
  hamour: { id: "hamour", name: T("Hamour", "هامور"), kg: [0.7, 1.8, 5.5], stout: 0.0165, fils: 9_000, on: { reef: 2, deep: 0.8, rocks: 0.6, harbour: 0.35 }, hours: { dawn: 1.5, day: 0.7, dusk: 1.6, night: 0.7 }, months: Y(0.4, 1, 1.2, 1.4), fight: 1.35, shy: 1 },
  // (nobody lands zubaidi from the start of June to the middle of July: they're let breed)
  zubaidi: { id: "zubaidi", name: T("Zubaidi", "زبيدي"), kg: [0.25, 0.5, 1.1], stout: 0.032, fils: 11_000, on: { deep: 0.8, harbour: 0.05 }, hours: { dawn: 1.2, day: 1, dusk: 1, night: 0.5 }, months: [0.3, 0.4, 0.8, 1, 0.8, 0, 0, 1.4, 1.5, 1.2, 0.7, 0.4], fight: 0.7, shy: 4 },
  safi: { id: "safi", name: T("Safi", "صافي"), kg: [0.15, 0.35, 0.9], stout: 0.017, fils: 5_000, on: { rocks: 1.7, harbour: 0.9, reef: 0.8 }, hours: { dawn: 1.1, day: 1.5, dusk: 0.9, night: 0.15 }, months: Y(0.8, 1.2, 1.1, 1), fight: 1, shy: 4 },
  sheim: { id: "sheim", name: T("Sheim", "شعم"), kg: [0.25, 0.6, 1.8], stout: 0.02, fils: 4_500, on: { harbour: 1.4, rocks: 1.2, sand: 0.7 }, hours: { dawn: 1.3, day: 0.8, dusk: 1.4, night: 1 }, months: Y(1.6, 1.2, 0.6, 1), fight: 1.15, shy: 2 },
  nagroor: { id: "nagroor", name: T("Nagroor", "نقرور"), kg: [0.3, 0.9, 3.4], stout: 0.0155, fils: 5_000, on: { sand: 1.4, harbour: 0.9, deep: 0.35, rocks: 0.3 }, hours: { dawn: 1.1, day: 0.6, dusk: 1.6, night: 1.4 }, months: Y(0.7, 1.3, 0.9, 1.3), fight: 1, shy: 2 },
  shari: { id: "shari", name: T("Sha'ri", "شعري"), kg: [0.3, 0.8, 2.8], stout: 0.017, fils: 4_000, on: { reef: 2, deep: 1, rocks: 0.25 }, hours: { dawn: 1.2, day: 1.2, dusk: 1.1, night: 0.6 }, months: Y(0.9, 1.1, 1.1, 1.1), fight: 1.1, shy: 2 },
  sobaity: { id: "sobaity", name: T("Sobaity", "سبيطي"), kg: [0.8, 1.9, 6], stout: 0.018, fils: 6_500, on: { rocks: 0.7, harbour: 0.6, reef: 0.3 }, hours: { dawn: 1.6, day: 0.6, dusk: 1.3, night: 1 }, months: Y(1.6, 0.9, 0.2, 0.7), fight: 1.25, shy: 1 },
  nuwaibi: { id: "nuwaibi", name: T("Nuwaibi", "نويبي"), kg: [0.25, 0.6, 1.9], stout: 0.0105, fils: 5_500, on: { sand: 1, deep: 0.7, harbour: 0.45 }, hours: { dawn: 1, day: 0.5, dusk: 1.3, night: 1.5 }, months: Y(1.4, 1, 0.5, 1), fight: 0.8, shy: 2 },
  maid: { id: "maid", name: T("Maid", "ميد"), kg: [0.15, 0.3, 0.8], stout: 0.0115, fils: 2_000, on: { harbour: 1.3, sand: 1.4, rocks: 0.4 }, hours: { dawn: 1.2, day: 1.3, dusk: 1, night: 0.4 }, months: Y(1.2, 0.8, 0.5, 1.4), fight: 0.85, shy: 3 },
  kanad: { id: "kanad", name: T("Kan'ad", "كنعد"), kg: [1.2, 2.6, 6.5], stout: 0.0078, fils: 4_500, on: { deep: 1.1, reef: 0.8 }, hours: { dawn: 1.7, day: 0.9, dusk: 1.2, night: 0.3 }, months: Y(1.1, 1.2, 0.5, 1.3), fight: 1.3, shy: 0 },
  // (a sea catfish: nobody's favourite)
  chim: { id: "chim", name: T("Chim", "جم"), kg: [0.3, 0.7, 2.2], stout: 0.011, fils: 600, on: { harbour: 0.6, sand: 0.5, deep: 0.3 }, hours: { dawn: 0.7, day: 0.4, dusk: 1, night: 1.5 }, months: Y(0.4, 0.8, 1.2, 0.9), fight: 0.9, shy: 1 },
};
export const FISH_IDS = Object.keys(FISH) as FishId[];

/** One that's been caught. */
export interface Caught { id: FishId; kg: number }
/** how long one of that weight is, cm, nose to tail */
export const longOf = (c: Caught): number => Math.cbrt((c.kg * 1000) / FISH[c.id].stout);

/** The quarter of the day it is, by when the sun comes up and goes down. */
export function partOf(hour: number, sun: { rise: number; set: number }): Part { return Math.abs(hour - sun.rise) < 1.4 ? "dawn" : Math.abs(hour - sun.set) < 1.5 ? "dusk" : hour > sun.rise && hour < sun.set ? "day" : "night"; }

/** How likely each is there and then: no more than its share of the whole. */
export function about(on: Ground, part: Part, month: number): { id: FishId; k: number }[] {
  return FISH_IDS.map(id => { const f = FISH[id]; return { id, k: (f.on[on] ?? 0) * f.hours[part] * (f.months[((month % 12) + 12) % 12] ?? 0) }; }).filter(x => x.k > 0);
}
/** What's come to the bait: which, and how big (most are middling, a big one's rare). */
export function comes(on: Ground, part: Part, month: number, rnd: () => number): Caught {
  const all = about(on, part, month), sum = all.reduce((a, x) => a + x.k, 0); let r = rnd() * sum, id: FishId = all[all.length - 1]?.id ?? "maid"; for (const x of all) if ((r -= x.k) <= 0) { id = x.id; break; }
  const [least, usual, most] = FISH[id].kg, a = rnd(), kg = a < 0.55 ? least + (usual - least) * Math.sqrt(a / 0.55) : usual + (most - usual) * ((a - 0.55) / 0.45) ** 3.2; return { id, kg: Math.round(kg * 100) / 100 };
}
/** How long till something comes to it, s: sooner at dawn and dusk, and where there's more about. */
export function waitFor(on: Ground, part: Part, month: number, rnd: () => number): number {
  const many = about(on, part, month).reduce((a, x) => a + x.k, 0); return Math.min(25, Math.max(8, (8 + 16 * rnd()) * (1.25 - 0.09 * Math.min(6, many))));
}

// ---- the market -----------------------------------------------------------------------------------------------------------------

/** the most his box takes */
export const BOX = 10;
export const ROD_FILS = 7_500;
/** What a kilogram of it fetches on a day of the game's, fils: up and down a little, each its own way; more at the weekend. */
export function perKilo(id: FishId, day: number): number { const w = ((day % 7) + 7) % 7, k = (0.86 + 0.3 * luckOf("fish", id, day)) * (w >= 4 ? 1.08 : 1); return Math.round((FISH[id].fils * k) / 50) * 50; }
/** … and one fish, to the nearest 50. */
export const worth = (c: Caught, day: number): number => Math.max(50, Math.round((perKilo(c.id, day) * c.kg) / 50) * 50);
export const worthOf = (all: readonly Caught[], day: number): number => all.reduce((a, c) => a + worth(c, day), 0);
/** "1.85 kg", "350 g" */
export const weighs = (kg: number): Text => kg < 1 ? T(`${Math.round(kg * 100) * 10} g`, `${Math.round(kg * 100) * 10} غرام`) : T(`${kg.toFixed(2)} kg`, `${kg.toFixed(2)} كيلو`);

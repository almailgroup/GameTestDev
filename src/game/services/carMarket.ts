import { MODELS, PAINTS, variantsOf, type CatalogModel } from "../../world/traffic/catalog";
import { luckOf, pickOf } from "./service";
import { T, type Text } from "./text";

/**
 * The used cars on offer: the game's own catalog under its own plain names (never a maker's), each
 * day a few, the same few whenever they're looked at that day. What a car's worth goes by what it is,
 * how old, how far it's been and how it's been kept, as such cars go for in Kuwait.
 */
export interface UsedCar {
  model: string;
  variant: number;
  /** years old, km on the clock, how it's been kept 0 … 1 */
  age: number;
  km: number;
  condition: number;
  plate: { code: number; serial: number };
}

/** a year-old one in good order, KD; and its name in Arabic */
const CARS: Record<string, [kd: number, ar: string]> = {
  "blazer-k5": [9_500, "جيب كلاسيك"], bronco: [17_500, "جيب بابين للبر"], captiva: [6_200, "كروس أوفر ٧ ركاب"], lc250: [22_500, "جيب وسط"], lc300: [31_000, "جيب كبير"], "lc300-tt": [34_500, "جيب كبير توين تيربو"],
  nx350h: [18_500, "جيب فخم صغير"], q5: [16_500, "كروس أوفر فخم"], rav4: [10_800, "جيب صغير"], traverse: [13_500, "جيب عائلي ٣ صفوف"], x5: [27_000, "جيب فخم وسط"],
  cayenne: [36_000, "جيب رياضي فخم"], escalade: [39_000, "جيب فخم كبير"], g63: [68_000, "جيب فخم للبر"], "hummer-ev": [43_000, "جيب كهربائي"], lx700h: [52_000, "جيب فخم هايبرد"], qx80: [30_000, "جيب فخم كبير"], "range-sport": [44_000, "جيب رياضي معدل"],
  canyon: [14_000, "ونيت وسط للبر"], cybertruck: [38_000, "ونيت كهربائي"], f150: [15_500, "ونيت كبير"], gladiator: [18_000, "ونيت وسط"], "ram-trx": [33_000, "ونيت قوي"], raptor: [28_000, "ونيت للبر"], "raptor-2010": [9_800, "ونيت صحراوي"],
  "raptor-r": [41_000, "ونيت قوي للبر"], sierra: [24_000, "ونيت فخم للبر"], silverado: [16_500, "ونيت كبير"],
  avalon: [12_500, "صالون كبير هايبرد"], "bmw-330i": [15_000, "صالون رياضي"], camry: [9_200, "صالون عائلي هايبرد"], "charger-hellcat": [22_000, "صالون عضلات"], "charger-rt": [11_500, "صالون ٨ سلندر"], ct5: [14_500, "صالون رياضي تيربو"],
  es300h: [15_500, "صالون فخم هايبرد"], "is-f": [11_000, "صالون رياضي ٨ سلندر"], ls500h: [32_000, "صالون فخم كبير"], malibu: [5_600, "صالون عائلي"], maybach: [72_000, "صالون فخم جداً"], panamera: [38_000, "صالون سياحي رياضي"],
  "mini-jcw": [11_000, "هاتشباك رياضي"], polo: [4_900, "هاتشباك صغير"], "c63-507": [19_000, "كوبيه رياضي ٨ سلندر"], "c63s-coupe": [28_500, "كوبيه توين تيربو"], continental: [58_000, "كوبيه سياحي فخم"], m4: [30_000, "كوبيه للحلبات"],
  "mustang-96": [7_500, "كوبيه تسعينات معدل"], "mustang-boss": [16_000, "كوبيه عضلات"], "s63-coupe": [39_000, "كوبيه فخم"], "s65-coupe": [46_000, "كوبيه ١٢ سلندر"], "express-van": [8_200, "فان بضاعة"],
};
/** the paints' names, as `PAINTS` has them (the first is the model's own) */
const COLOURS: Text[] = [T("Its own colour", "لونها الأصلي"), T("White", "أبيض"), T("White", "أبيض"), T("Pearl", "لؤلؤي"), T("Silver", "فضي"), T("Grey", "رمادي"), T("Black", "أسود"), T("Beige", "بيج"), T("Dark blue", "كحلي"), T("Maroon", "عنابي")];

const model = (id: string): CatalogModel | undefined => MODELS.find(m => m.id === id);
export const known = (id: string): boolean => model(id) !== undefined;

const big = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** what a model's called: the game's plain name for it */
export function carName(id: string): Text { const m = model(id); return T(big(m?.label ?? "car"), CARS[id]?.[1] ?? "سيارة"); }
export function colourName(id: string, variant: number): Text { const m = model(id); return m && variantsOf(m) > 1 ? COLOURS[variant % PAINTS.length]! : COLOURS[0]!; }
export const conditionName = (c: number): Text => (c > 0.85 ? T("Like new", "شبه جديدة") : c > 0.6 ? T("Good", "نظيفة") : T("Fair", "مقبولة"));
export const plateText = (p: { code: number; serial: number }): string => `${p.code} / ${p.serial}`;

/** What a car's worth, fils: to the nearest 50 KD. */
export function worth(c: UsedCar): number {
  const base = CARS[c.model]?.[0] ?? 8_000, years = Math.max(0, c.age - 1);
  const kept = 0.72 + 0.28 * c.condition, driven = 1 - Math.min(0.3, Math.max(0, c.km - c.age * 18_000) / 500_000);
  // (it loses a lot at first and little when it's old: never less than a twelfth of what it was)
  return Math.max(300, Math.round(base * Math.max(0.085, 0.87 ** years) * kept * driven / 50) * 50) * 1000;
}
/** a day's hire, fils */
export const dayRate = (id: string): number => Math.round(Math.max(8, 5 + (CARS[id]?.[0] ?? 8_000) * 0.0016)) * 1000;

const makePlate = (...of: (string | number)[]) => ({ code: 1 + Math.floor(luckOf("code", ...of) * 89), serial: 10_000 + Math.floor(luckOf("no", ...of) * 89_999) });

function variant(m: CatalogModel, ...of: (string | number)[]): number { return Math.floor(luckOf("paint", ...of) * variantsOf(m)); }

/** So many cars for sale on a day: something anybody could afford first, the rest a bit of everything. */
export function forSale(day: number, n = 8): (UsedCar & { id: string })[] {
  const out: (UsedCar & { id: string })[] = [], used = new Set<string>();
  for (let i = 0; i < n; i++) {
    const id = `${day}:${i}`;
    // (an old runabout first, every day, and another tidier one; the dearest sorts, one at most)
    const from = MODELS.filter(m => !used.has(m.id) && (i < 2 ? (CARS[m.id]?.[0] ?? 0) < (i ? 12_000 : 8_000) : i < 7 ? (CARS[m.id]?.[0] ?? 0) < 32_000 : true));
    const m = pickOf(from, "model", id), age = i === 0 ? 14 + Math.floor(luckOf("age", id) * 5) : i === 1 ? 8 + Math.floor(luckOf("age", id) * 5) : 1 + Math.floor(luckOf("age", id) * 8);
    used.add(m.id);
    out.push({ id, model: m.id, variant: variant(m, id), age, km: Math.round(age * (12_000 + luckOf("km", id) * 16_000) / 500) * 500, condition: 0.35 + luckOf("kept", id) * 0.65 * (age > 10 ? 0.7 : 1), plate: makePlate(id) });
  }
  return out;
}

/** What can be hired: a car for each purpose, the same models always, in new paint each day. */
export const RENTALS = ["polo", "camry", "rav4", "f150", "lc300", "raptor", "escalade", "mustang-boss"] as const;
export function forRent(day: number): (UsedCar & { id: string })[] {
  return RENTALS.filter(known).map(id => ({ id, model: id, variant: variant(model(id)!, day, id), age: 1, km: 12_000 + Math.floor(luckOf("rkm", id, day) * 20_000), condition: 0.95, plate: makePlate("rent", id, day) }));
}

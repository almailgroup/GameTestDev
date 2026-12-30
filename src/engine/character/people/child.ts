import { rng, type BodyParams } from "../params";
import { BOYISH, HER_OLD } from "./build";
import { childFace, yearsAt } from "./childFace";
import { DRESSES, personFor, personWith, type DressName, type Fixed, type Group } from "./look";

/**
 * The children: boys and girls of about five to twelve. Each is somebody the kit can draw, made small: slight, big in the head
 * for their height, round and smooth in the face, in ordinary children's clothes. Nobody's asked for one where children aren't
 * kept from harm (Crowd's `cared`, the camps, the airport).
 */

/** a girl's clothes: which of dresses.ts's they're cut as, the colours, whether her hair's under a scarf, and what's more */
interface Outfit { as: DressName; ways: readonly string[]; not?: readonly string[]; wears?: readonly string[]; /** the gold headpiece of a feast */ gold?: true; hair?: readonly string[] }

const SCARF = ["#e9e4d8", "#c9b2b0", "#b4bfc8", "#d8cdbf", "#8fa0a8", "#a88f9a"] as const;
const JEANS_AND_TOP = [
  "top #d98a9a/#efe9e2:hoops ; low #48618a ; shoe #e6e6e4/#d9a0ac", "top #e0b84e ; low #33486b ; shoe #e6e6e4/#d5d2ca", "top #5fa3a0/#e9e7e1:print ; low #5c7599 ; shoe #d9a0ac/#e6e6e4",
  "top #e9e7e1/#c84a4a:hoops ; low #2a3a58 ; shoe #b03a3a/#e6e6e4", "top #a58cc0 ; low #48618a ; shoe #e6e6e4/#a58cc0", "top #e08a5a/#efe9e2:dots ; low #33486b ; shoe #e6e6e4/#8b8f94", "top #6f9ac4/#efe9e2:print ; low #6b7686 ; shoe #3b4a63/#e6e6e4",
  "top #e9e7e1/#2e4a7a:hoops ; low #5c7599 ; shoe #e6e6e4/#2e4a7a", "top #ece8e0 ; low #7f8ea3 ; shoe #d9a0ac/#e6e6e4", "top #cfe0d2/#4a7a5a:dots ; low #22293a ; shoe #e6e6e4/#8b8f94", "top #f0d9d2/#b8505a:print ; low #6b7686 ; shoe #e6e6e4/#d5d2ca", "top #2f8f8a ; low #2a2f3a ; shoe #e6e6e4/#2f8f8a", "top #b03a4a ; low #48618a ; shoe #2a2b2e/#e6e6e4",
] as const;
// (a long loose top over leggings, joggers or jeans: what most of them run about in)
const LONG_TOPS = [
  "top #e6b7bd ; low #2f3540 trousers_f ; shoe #e6e6e4/#d9a0ac sneakers_f", "top #8fb8c9/#f2efe8:hoops ; low #3b4a63 jeans_f ; shoe #e6e6e4/#d5d2ca sneakers_f", "top #f0ece2/#d08a3a:dots ; low #6b7078 trousers_f ; shoe #d0a04a/#e6e6e4 sneakers_f",
  "top #6b8f5a ; low #2a3a58 jeans_f ; shoe #e6e6e4/#8b8f94 sneakers_f", "top #c9b6dc/#6a4a8a:print ; low #54476a trousers_f ; shoe #e6e6e4/#a58cc0 sneakers_f", "top #d9643a ; low #33486b jeans_f ; shoe #2a2b2e/#e6e6e4 sneakers_f",
  "top #3a4f7a/#e9e4d8:dots ; low #8a94a0 trousers_f ; shoe #b03a3a/#e6e6e4 sneakers_f", "top #a9adb3 ; low #22252b trousers_f ; shoe #d9a0ac/#e6e6e4 sneakers_f", "top #f0e3b8/#4a8a86:print ; low #48618a jeans_f ; shoe #e6e6e4/#d5d2ca sneakers_f",
] as const;
const CARDIGANS = [
  "over #c8707e ; top #efe9e2 ; low #48618a jeans_f ; shoe #e6e6e4/#d9a0ac sneakers_f", "over #e4dccb ; top #6f9ac4 ; low #33486b jeans_f ; shoe #e6e6e4/#d5d2ca sneakers_f", "over #3f5f86 ; top #efe9e2/#c84a4a:dots ; low #6b7078 trousers_f ; shoe #4a2f1c flats_f_strap|flats_f",
  "over #5f8a72 ; top #f0e8d4 ; low #5a4a3c trousers_f ; shoe #4a2f1c flats_f", "over #8a94a0 ; top #e0b84e ; low #22293a jeans_f ; shoe #e6e6e4/#8b8f94 sneakers_f", "over #7a4a7a ; top #ecdff0 ; low #5c7599 jeans_f ; shoe #e6e6e4/#a58cc0 sneakers_f",
] as const;
// (most of them to the calf, over leggings; the rest long)
const FROCKS = [
  "top #c85a6a/#f0e4d8:print ; low #e9e6de jeans_f ; shoe #e6e6e4/#d5d2ca sneakers_f", "top #4f7fae/#efe9e2:print ; low #33486b jeans_f ; shoe #7a3a3a flats_f_strap|flats_f", "top #e3c0a8/#a8505a:print ; shoe #4a2f1c flats_f_strap|flats_f", "top #6a9a78/#efe9e2:check ; low #54476a jeans_f ; shoe #e6e6e4/#d5d2ca sneakers_f",
  "top #8a6fae/#e9dcef:print ; low #2a3a58 jeans_f ; shoe #141416 flats_f_strap|flats_f", "top #d8a03a/#f0e8d4:print ; shoe #4a2f1c sandals_f|flats_f", "top #38506e/#d98a9a:print ; low #e9e6de jeans_f ; shoe #7a2a35 flats_f_strap|flats_f",
  "top #f0ece2/#5a7fb0:dots ; low #33486b jeans_f ; shoe #e6e6e4/#5a7fb0 sneakers_f", "top #5a7596 ; shoe #e6e6e4/#d5d2ca sneakers_f", "top #cf6f5a ; low #54476a jeans_f ; shoe #4a2f1c sandals_f|flats_f", "top #b9d0c4/#3f6f5a:check ; low #2a3a58 jeans_f ; shoe #4a2f1c flats_f_strap|flats_f", "top #e9c7cf/#b0485a:dots ; shoe #e6e6e4/#d9a0ac sneakers_f",
] as const;
const COVERED_UP = ["top #7fa0b8 ; low #33425c trousers_f ; shoe #e6e6e4/#d5d2ca sneakers_f", "top #c08a94 ; low #3b3e44 trousers_f ; shoe #e6e6e4/#d9a0ac sneakers_f", "top #8aa88c ; low #46382e skirt_f ; shoe #4a2f1c flats_f", "top #d0b27a/#efe9e2:print ; low #2b3550 skirt_f ; shoe #e6e6e4/#8b8f94 sneakers_f", "top #9a86ae ; low #28282c trousers_f ; shoe #141416 flats_f"] as const;
/** a boy's everyday clothes, brighter than his father's: what they're cut as, and the colours */
const BOYS: Partial<Record<DressName, readonly string[]>> = {
  teeJeans: [
    "top #2f6fb0 ; low #48618a jeans_m ; shoe #e6e6e4/#2f6fb0 sneakers_m", "top #c8402c/#efe9e2:hoops ; low #33486b jeans_m ; shoe #2a2b2e/#e6e6e4 sneakers_m", "top #ece8e0 ; low #6b7686 joggers_m ; shoe #e6e6e4/#8b8f94 sneakers_m", "top #e0a83a ; low #2a3a58 jeans_m_loose ; shoe #e6e6e4/#d5d2ca sneakers_m",
    "top #3f8a5a ; low #22252b joggers_m ; shoe #2a2b2e/#3f8a5a sneakers_m", "top #2b3a5c/#d9b04a:hoops ; low #7f8ea3 jeans_m ; shoe #e6e6e4/#2b3a5c sneakers_m", "top #e07a3a ; low #48618a jeans_m_loose ; shoe #d5d2ca/#8b8f94 sneakers_m", "top #7fb0c8/#2b3a5c:hoops ; low #b3a283 chinos_m ; shoe #e6e6e4/#d5d2ca sneakers_m",
    "top #22252b ; low #54575c joggers_m ; shoe #c8402c/#e6e6e4 sneakers_m", "top #8a2f3a ; low #22293a jeans_m ; shoe #e6e6e4/#8a2f3a sneakers_m", "top #a9adb3 ; low #33486b jeans_m ; shoe #2f6fb0/#e6e6e4 sneakers_m", "top #e9e7e1/#3f8a5a:hoops ; low #5c7599 jeans_m_loose ; shoe #e6e6e4/#8b8f94 sneakers_m",
  ],
  sport: ["top #2f6fb0 ; low #ece8e0 ; shoe #e6e6e4/#2f6fb0", "top #c8402c/#22252b:hoops ; low #22252b ; shoe #2a2b2e/#c8402c", "top #e0b84e ; low #2b4f9a ; shoe #e6e6e4/#2b4f9a", "top #ece8e0 ; low #3f8a5a ; shoe #e6e6e4/#8b8f94", "top #3f8a5a/#ece8e0:hoops ; low #ece8e0 ; shoe #2a2b2e/#e6e6e4", "top #6fb0d8 ; low #22252b ; shoe #e6e6e4/#6fb0d8"],
  hoodie: ["top #2f5f9a ; low #6b7686 joggers_m ; shoe #e6e6e4/#d5d2ca sneakers_m", "top #b8402f ; low #33486b jeans_m ; shoe #2a2b2e/#e6e6e4 sneakers_m", "top #9aa0a8:melange ; low #22293a joggers_m ; shoe #e6e6e4/#8b8f94 sneakers_m", "top #d9a03a ; low #48618a jeans_m_loose ; shoe #e6e6e4/#d5d2ca sneakers_m", "top #3a6a52 ; low #b3a283 chinos_m ; shoe #2a2b2e/#e6e6e4 sneakers_m", "top #22252b ; low #7d8288 joggers_m ; shoe #c8402c/#e6e6e4 sneakers_m"],
  sweater: ["top #3a5f8a ; low #b3a283 chinos_m ; shoe #6b4a2e shoes_m", "top #a83a3a ; low #33486b jeans_m ; shoe #e6e6e4/#d5d2ca sneakers_m", "top #d8c49a/#6f4a2a:hoops ; low #48618a jeans_m ; shoe #e6e6e4/#8b8f94 sneakers_m", "top #5a7a5a ; low #5d5a50 chinos_m ; shoe #e6e6e4/#d5d2ca sneakers_m", "top #2b3a5c/#ece8e0:hoops ; low #7f8ea3 jeans_m ; shoe #2a2b2e/#e6e6e4 sneakers_m", "top #c86a2a ; low #22293a jeans_m ; shoe #e6e6e4/#8b8f94 sneakers_m"],
  polo: ["top #ece8e0 ; low #2b3a5c chinos_m ; shoe #e6e6e4/#d5d2ca sneakers_m", "top #2f6fb0 ; low #b3a283 chinos_m ; shoe #6b4a2e shoes_m", "top #b8303a ; low #48618a jeans_m ; shoe #e6e6e4/#8b8f94 sneakers_m", "top #4a9a86 ; low #22293a jeans_m ; shoe #e6e6e4/#d5d2ca sneakers_m", "top #e0b84e ; low #6b7078 chinos_m ; shoe #2a2b2e/#e6e6e4 sneakers_m", "top #8fb0d0/#ece8e0:hoops ; low #33486b jeans_m ; shoe #e6e6e4/#d5d2ca sneakers_m"],
  tracksuit: ["top #2f5f9a/#ece8e0 ; low #2f5f9a/#ece8e0 ; shoe #e6e6e4/#2f5f9a", "top #b8303a/#ece8e0 ; low #22252b/#ece8e0 ; shoe #2a2b2e/#e6e6e4", "top #3a3f47/#6fb0d8 ; low #3a3f47/#6fb0d8 ; shoe #e6e6e4/#6fb0d8", "top #2f7a5a/#ece8e0 ; low #22252b/#ece8e0 ; shoe #e6e6e4/#d5d2ca", "top #8a94a0/#e07a3a ; low #54575c/#e07a3a ; shoe #2a2b2e/#e07a3a"],
};
// (a primary school's: a blue, grey or burgundy skirt to the ankle, a white blouse, and white trainers or black shoes)
const SCHOOL = ["top #e6e8ea ; low #5f7f9f skirt_f ; shoe #e6e6e4/#d5d2ca sneakers_f", "top #e6e8ea ; low #2b3550 skirt_f ; shoe #141416 flats_f_strap|flats_f", "top #e6e8ea ; low #6b7078 skirt_f ; shoe #141416 flats_f_strap|flats_f", "top #e6e8ea ; low #6e2f3a skirt_f ; shoe #e6e6e4/#d5d2ca sneakers_f"] as const;
// (for Gergean and the National Day: a bright dara'a, or the wide thobe over it, both worked with gold)
const DARAA = ["top #a8243a/#e0b84e:print", "top #1f6a4a/#e0b84e:print", "top #2f4f9a/#e0c060:print", "top #7a2f7f/#e0b84e:print", "top #d06a2a/#f0d890:print", "top #1f7a80/#e8cf80:print", "top #c2447a/#f0d890:print"].map((w, i) => `${w} ; shoe ${["#b8923c flats_f", "#4a2f1c sandals_f|flats_f", "#b8923c flats_f_strap|flats_f"][i % 3]!}`);
const THOBE = ["over #17181b/#d8b04a ; top #a8243a/#e0b84e:print", "over #1f6a4a/#e0b84e ; top #d8c080", "over #8a1f3a/#e0b84e ; top #e8d8b0/#a8243a:print", "over #54307a/#e0c060 ; top #d8a8c0", "over #1c3f7a/#e0b84e ; top #e8d8b0/#1c3f7a:print"].map((w, i) => `${w} ; shoe ${["#b8923c flats_f", "#4a2f1c sandals_f|flats_f"][i % 2]!}`);
/** (a dara'a or a thobe is a feast's: gold on her hair, which hangs loose or in two plaits) */
const FEAST_HAIR = ["hair_long", "hair_wave", "hair_plaits", "hair_long", "hair_braid"] as const;

export const GIRLS = {
  girlTee: { as: "teeJeansF", ways: JEANS_AND_TOP },
  girlFrock: { as: "dress", ways: FROCKS },
  girlShirtDress: { as: "shirtDress", ways: ["top #6f93b8/#efe9e2 ; low #33486b jeans_f ; shoe #e6e6e4/#d5d2ca sneakers_f", "top #c97a86/#5a2a34 ; shoe #7a3a3a flats_f_strap|flats_f", "top #7fa07a/#efe9e2:check ; low #54476a jeans_f ; shoe #4a2f1c flats_f_strap|flats_f", "top #d0a04a/#5a3a1a ; low #2a3a58 jeans_f ; shoe #e6e6e4/#8b8f94 sneakers_f", "top #5a7596/#d9cfc0 ; shoe #e6e6e4/#d5d2ca sneakers_f", "top #e9e2d4/#b8505a:stripes ; low #e9e6de jeans_f ; shoe #4a2f1c sandals_f|flats_f", "top #b86a8a/#efe0e6:dots ; low #33486b jeans_f ; shoe #e6e6e4/#d9a0ac sneakers_f"] },
  girlSkirt: { as: "longBlouse", ways: ["top #d98a9a/#efe9e2:print ; low #4a5f80 skirt_f ; shoe #e6e6e4/#d5d2ca sneakers_f", "top #7fb0a8 ; low #6a5a48 skirt_f ; shoe #4a2f1c flats_f_strap|flats_f", "top #e0b84e/#efe9e2:print ; low #48618a skirt_f ; shoe #e6e6e4/#8b8f94 sneakers_f", "top #a58cc0/#efe9e2:stripes ; low #54484a skirt_f ; shoe #2a1b12 flats_f", "top #efe9e2 ; low #b0505e/#efe0d8:print skirt_f ; shoe #e6e6e4/#d5d2ca sneakers_f", "top #2f6f8a ; low #d9c8a8/#6a4a2a:check skirt_f ; shoe #4a2f1c flats_f", "top #e9c7cf ; low #3b4a63/#e9dcd0:dots skirt_f ; shoe #e6e6e4/#d9a0ac sneakers_f"] },
  girlTunic: { as: "longBlouse", ways: LONG_TOPS },
  girlCardigan: { as: "cardigan", ways: CARDIGANS },
  girlSchool: { as: "longBlouse", ways: SCHOOL, hair: ["hair_pony", "hair_braid", "hair_plaits", "hair_bob", "hair_bunches"] },
  girlDaraa: { as: "dress", ways: DARAA, gold: true, hair: FEAST_HAIR },
  girlThobe: { as: "dress", ways: THOBE, wears: ["abaya_open|abaya"], gold: true, hair: FEAST_HAIR },
  // (some of the older ones)
  girlScarf: { as: "longBlouseHijab", ways: COVERED_UP.map((w, i) => `${w} ; head ${SCARF[i % SCARF.length]!}`) },
  girlSchoolScarf: { as: "longBlouseHijab", ways: SCHOOL.map(w => `${w} ; head #e9e8e4`) },
} as const satisfies Record<string, Outfit>;
export type GirlDress = keyof typeof GIRLS;
export type ChildDress = DressName | GirlDress;
export const isGirls = (d: ChildDress): d is GirlDress => d in GIRLS;
/** a girl of this height mayn't yet wear a scarf */
const YOUNG = 134;
/** What's to be put on a girl so tall: a scarf only on the older ones. */
export const girlsFor = (tall: number, of: readonly GirlDress[]): readonly GirlDress[] => { const l = tall < YOUNG ? of.filter(d => !d.endsWith("Scarf")) : of; return l.length ? l : ["girlTee"]; };

/** how girls have their hair, by where they're from (HERS in look.ts is women's) */
const HAIR: Record<Group, readonly string[]> = {
  gulf: ["hair_long", "hair_wave", "hair_pony", "hair_braid", "hair_plaits", "hair_bunches", "hair_ringlets", "hair_bob"], arab: ["hair_wave", "hair_ringlets", "hair_pony", "hair_plaits", "hair_bob", "hair_bunches", "hair_long", "hair_braid"],
  southAsian: ["hair_plaits", "hair_braid", "hair_pony", "hair_long", "hair_bunches", "hair_bob"], seAsian: ["hair_bob", "hair_long", "hair_pony", "hair_bunches", "hair_plaits"],
  african: ["hair_cloud", "hair_ringlets", "hair_plaits", "hair_cloud", "hair_bun"], western: ["hair_bob", "hair_wave", "hair_plaits", "hair_pony", "hair_bunches", "hair_long"],
};
/** where they're from, if nobody says */
const FROM: readonly Group[] = ["gulf", "arab", "gulf", "arab", "gulf", "southAsian", "gulf", "african"];

const SHOES = /^(sneakers|flats|loafers|sandals|shoes|oxford|monk)_/;
const GOLD = { colour: "#c9a045", rough: 0.32, metal: 0.95 } as const;

/** A boy or a girl of about five to twelve, by how tall they are, cm: small, slight, big in the head for their height. */
export function childOf(seed: number, dress: ChildDress, tall: number, from?: Group): BodyParams {
  const girl = isGirls(dress) ? (GIRLS[dress] as Outfit) : null, hers = girl !== null || DRESSES[dress as DressName].sex === "female", r = rng(Math.imul(seed ^ 0x6b1d, 0x2c1b3c6d) >>> 0);
  let p: BodyParams;
  if (girl) {
    const group = from ?? FROM[Math.floor(r() * FROM.length)]!, hair = girl.hair ?? HAIR[group], fix: Fixed = { way: girl.ways[Math.floor(r() * girl.ways.length)]!, hair: hair[Math.floor(r() * hair.length)]!, madeUp: false, glasses: r() < 0.08 ? "glasses" : "none", ...(girl.not ? { not: girl.not } : {}), ...(girl.wears ? { wears: girl.wears } : {}) };
    p = personWith(seed, { dress: girl.as, winter: true, sex: "female", years: 18, group }, fix);
  } else {
    // (a boy's own colours, where there are some for what he has on; a dishdasha on those whose fathers wear one)
    const ways = hers ? undefined : BOYS[dress as DressName], where = { dress: dress as DressName, winter: true, sex: hers ? "female" as const : "male" as const, years: 18, ...(from ? { group: from } : ways ? { group: FROM[Math.floor(r() * FROM.length)]! } : {}) };
    if (ways) p = personWith(seed, where, { way: ways[Math.floor(r() * ways.length)]!, glasses: "none" });
    else {
      p = personFor(seed, where);
      if (!from) for (let k = 1; k < 24 && !(p.look.wear!.group === "gulf" || p.look.wear!.group === "arab"); k++) p = personFor(seed + k * 101, where);
    }
  }
  // (the younger the bigger the head for the rest, a sixth of a five-year-old and a seventh of a twelve-year-old, the shorter the legs and the narrower the shoulders)
  const little = Math.min(1, Math.max(0, (150 - tall) / 41));
  p.height = tall; p.years = Math.round(yearsAt(tall) * 10) / 10; p.weight = -0.3; p.muscle = 0; p.belly = 0; p.frame = hers ? -0.8 : -0.6; p.aged = 0;
  p.shoulders = -0.7 - 0.3 * little; p.legs = (/^(dishdasha|girl(Frock|ShirtDress|Skirt|School|Daraa|Thobe))/.test(dress) ? 0.2 : -0.2) - 0.6 * little; p.arms = -0.3 - 0.6 * little; p.head = 1.4 + 3 * little;
  const w = p.look.wear!, f = w.figure, paint = w.paint;
  // (a beard is a piece of its own, close by, and so are a man's eyebrows; and no child's head is shaved)
  f.parts = f.parts.filter(n => !/^(glasses|shades)/.test(n) || (hers && n.startsWith("glasses"))).filter(n => !/beard|tache|^ring|^watch|bag_|^lanyard|^toolbelt/.test(n)).map(n => n.replace(/^(tshirt_m)_fit$/, "$1").replace(/^hair_(shaved|bald)$/, "hair_buzz"));
  // (one pair of shoes: those that came with the colours)
  const shoes = f.parts.filter(n => SHOES.test(n)); f.parts = f.parts.filter(n => !SHOES.test(n) || n === shoes[shoes.length - 1]);
  f.beard = 0; f.tache = 0; f.brow = undefined;
  if (hers && f.parts.includes("jeans_f") && f.parts.some(n => /^dress_f/.test(n))) f.short = 0.62 + 0.16 * r();
  if (hers) { f.small = true; if (f.face === HER_OLD) f.face = 0; } else f.face = BOYISH + (w.group === "seAsian" ? 2 : r() < 0.5 ? 0 : 1);
  f.ways = childFace(seed, hers, p.years, w.group as Group).ways;
  paint.beard = 0; paint.tache = 0; paint.brows = hers ? 0.7 : 0.85; paint.smooth = 7;
  paint.moles = 0; paint.marks = 0; paint.flush = Math.max(0.5, paint.flush ?? 0);
  if (hers) paint.lipsBy = Math.min(paint.lipsBy ?? 0, 0.25);
  if (girl?.gold) { f.gold = 1 + Math.floor(r() * 3); paint.slots.detail = { ...GOLD }; }
  return p;
}
/** Is somebody a child? */
export const isChild = (p: { years?: number }): boolean => p.years !== undefined && p.years < 14;

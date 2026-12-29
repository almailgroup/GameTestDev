import { rng, type BodyParams } from "../params";
import { BOYISH, HER_OLD } from "./build";
import { DRESSES, personFor, personWith, WAYS, type DressName, type Fixed, type Group } from "./look";
import type { Way } from "./face";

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
  "top #e9e7e1/#c84a4a:hoops ; low #2a3a58 ; shoe #b03a3a/#e6e6e4", "top #a58cc0 ; low #48618a ; shoe #e6e6e4/#a58cc0", "top #e08a5a/#efe9e2:hoops ; low #33486b ; shoe #e6e6e4/#8b8f94", "top #6f9ac4/#efe9e2:print ; low #6b7686 ; shoe #3b4a63/#e6e6e4",
] as const;
const FROCKS = [
  "top #c85a6a/#f0e4d8:print ; shoe #e6e6e4/#d5d2ca sneakers_f", "top #4f7fae/#efe9e2:print ; shoe #7a3a3a flats_f_strap|flats_f", "top #e3c0a8/#a8505a:print ; shoe #4a2f1c flats_f_strap|flats_f", "top #6a9a78/#efe9e2:check ; shoe #e6e6e4/#d5d2ca sneakers_f",
  "top #8a6fae/#e9dcef:print ; shoe #141416 flats_f_strap|flats_f", "top #d8a03a/#f0e8d4:print ; shoe #4a2f1c sandals_f|flats_f", "top #38506e/#d98a9a:print ; shoe #7a2a35 flats_f_strap|flats_f",
] as const;
const COVERED_UP = ["top #7fa0b8 ; low #33425c trousers_f ; shoe #e6e6e4/#d5d2ca sneakers_f", "top #c08a94 ; low #3b3e44 trousers_f ; shoe #e6e6e4/#d9a0ac sneakers_f", "top #8aa88c ; low #46382e skirt_f ; shoe #4a2f1c flats_f", "top #d0b27a/#efe9e2:print ; low #2b3550 skirt_f ; shoe #e6e6e4/#8b8f94 sneakers_f", "top #9a86ae ; low #28282c trousers_f ; shoe #141416 flats_f"] as const;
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
  girlShirtDress: { as: "shirtDress", ways: ["top #6f93b8/#efe9e2 ; shoe #e6e6e4/#d5d2ca sneakers_f", "top #c97a86/#5a2a34 ; shoe #7a3a3a flats_f_strap|flats_f", "top #7fa07a/#efe9e2:check ; shoe #4a2f1c flats_f_strap|flats_f", "top #d0a04a/#5a3a1a ; shoe #e6e6e4/#8b8f94 sneakers_f"] },
  girlSkirt: { as: "longBlouse", ways: ["top #d98a9a/#efe9e2:print ; low #4a5f80 skirt_f ; shoe #e6e6e4/#d5d2ca sneakers_f", "top #7fb0a8 ; low #6a5a48 skirt_f ; shoe #4a2f1c flats_f_strap|flats_f", "top #e0b84e/#efe9e2:print ; low #48618a skirt_f ; shoe #e6e6e4/#8b8f94 sneakers_f", "top #a58cc0/#efe9e2:stripes ; low #54484a skirt_f ; shoe #2a1b12 flats_f"] },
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

const FACE: Partial<Record<Way, number>> = { old: 0, nose: -0.6, noseWide: -0.2, noseUp: 0.45, noseTip: 0, jaw: -1, round: 0.6, long: -0.5, cheeks: -0.3, eyes: 0.85, chin: -0.6, mouthWide: -0.45, forehead: 0.35, bags: -0.6, brow: -0.6, browLow: -0.4, full: 0.45, size: 0.2, smile: 0.25, press: 0, frown: 0, squint: 0 };
const SHOES = /^(sneakers|flats|loafers|sandals|shoes|oxford|monk)_/;
/** a girl's: rounder and shorter below, a small mouth, big eyes under light brows */
const HER_FACE: Partial<Record<Way, number>> = { ...FACE, old: 0, african: 0, jaw: -0.3, round: 0.45, long: -0.7, cheeks: 0, chin: -0.35, lips: -0.5, mouthWide: -0.5, mouthLow: -0.3, eyes: 1.1, nose: -0.35, noseWide: -0.35, noseUp: 0.2, forehead: 0.5, full: 0.1, smile: 0.12, browLow: -0.8, brow: -0.8, bags: -1, size: 0, own: 0 };
const GOLD = { colour: "#c9a045", rough: 0.32, metal: 0.95 } as const;

/** A boy or a girl of about five to twelve, by how tall they are, cm: small, slight, big in the head for their height. */
export function childOf(seed: number, dress: ChildDress, tall: number, from?: Group): BodyParams {
  const girl = isGirls(dress) ? (GIRLS[dress] as Outfit) : null, hers = girl !== null || DRESSES[dress as DressName].sex === "female", r = rng(Math.imul(seed ^ 0x6b1d, 0x2c1b3c6d) >>> 0);
  let p: BodyParams;
  if (girl) {
    const group = from ?? FROM[Math.floor(r() * FROM.length)]!, hair = girl.hair ?? HAIR[group], fix: Fixed = { way: girl.ways[Math.floor(r() * girl.ways.length)]!, hair: hair[Math.floor(r() * hair.length)]!, madeUp: false, glasses: r() < 0.08 ? "glasses" : "none", ...(girl.not ? { not: girl.not } : {}), ...(girl.wears ? { wears: girl.wears } : {}) };
    p = personWith(seed, { dress: girl.as, winter: true, sex: "female", years: 18, group }, fix);
  } else {
    const where = { dress: dress as DressName, winter: true, sex: hers ? "female" as const : "male" as const, years: 18, ...(from ? { group: from } : {}) };
    p = personFor(seed, where);
    if (!from) for (let k = 1; k < 24 && !(p.look.wear!.group === "gulf" || p.look.wear!.group === "arab"); k++) p = personFor(seed + k * 101, where);
  }
  // (the younger the bigger the head for the rest, and the shorter the legs)
  const little = Math.min(1, Math.max(0, (146 - tall) / 40));
  p.height = tall; p.years = Math.round(5 + (1 - little) * 7); p.weight = -0.3; p.muscle = 0; p.belly = 0; p.frame = hers ? -0.8 : -0.6; p.aged = 0;
  p.shoulders = -0.9; p.legs = /^(dishdasha|girl(Frock|Skirt|School|Daraa|Thobe))/.test(dress) ? -0.1 : -0.9; p.arms = -0.7; p.head = hers ? 2.4 + 1.4 * little : 3.4;
  const w = p.look.wear!, f = w.figure, paint = w.paint;
  // (a beard is a piece of its own, close by, and so are a man's eyebrows)
  f.parts = f.parts.filter(n => !/^(glasses|shades)/.test(n) || (hers && n.startsWith("glasses"))).filter(n => !/beard|tache|^ring|^watch|bag_|^lanyard|^toolbelt/.test(n)).map(n => n.replace(/^(tshirt_m)_fit$/, "$1"));
  // (one pair of shoes: those that came with the colours)
  const shoes = f.parts.filter(n => SHOES.test(n)); f.parts = f.parts.filter(n => !SHOES.test(n) || n === shoes[shoes.length - 1]);
  f.beard = 0; f.tache = 0; f.brow = undefined;
  if (hers) { f.small = true; if (f.face === HER_OLD) f.face = 0; } else f.face = BOYISH;
  // (a soft, round face: little nose, jaw and chin, big eyes, nothing hollow under them)
  const face = hers ? HER_FACE : FACE;
  f.ways = f.ways.map((v, i) => { const w = WAYS[i]!; return w in face ? face[w]! + v * (hers ? 0.3 : 0.25) : v * 0.5; });
  paint.beard = 0; paint.tache = 0; paint.brows = hers ? 0.75 : 0.5; paint.smooth = 7;
  paint.moles = 0; paint.marks = 0; paint.flush = Math.max(0.5, paint.flush ?? 0);
  if (hers) paint.lipsBy = Math.min(paint.lipsBy ?? 0, 0.25);
  if (girl?.gold) { f.gold = 1 + Math.floor(r() * 3); paint.slots.detail = { ...GOLD }; }
  return p;
}
/** Is somebody a child? */
export const isChild = (p: { years?: number }): boolean => p.years !== undefined && p.years < 14;

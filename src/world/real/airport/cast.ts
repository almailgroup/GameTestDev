/**
 * What each of the terminal's people looks like: their clothes by what they're there for (the people kit's own
 * dresses: look.ts), families alike among themselves, the staff in the airport's colours.
 */
import { childOf, girlsFor, type GirlDress } from "../../../engine/character/people/child";
import { DRESSES, personFor, sameLook, type DressName, type Group } from "../../../engine/character/people/look";
import type { BodyParams } from "../../../engine/character/params";
import { rng, type Soul } from "./folk";

const MEN: Record<string, readonly DressName[]> = {
  local: ["dishdasha", "dishdasha", "dishdasha", "dishdashaShemagh", "dishdashaShemagh", "dishdashaCap", "bisht", "polo", "tracksuit"], resident: ["polo", "shirt", "teeJeans", "shirt", "capTee", "kameez", "kurta", "office", "shirtOpen", "jacket", "galabeya"],
  tourist: ["teeJeans", "polo", "capTee", "shirtOpen", "hoodie", "jacket", "shirt"], business: ["suit", "office", "dishdasha", "suit", "office", "jacket"], pilgrim: ["dishdashaCap", "kameez", "kurta", "dishdashaCap", "galabeya"], student: ["teeJeans", "hoodie", "capTee", "shirtOpen", "tracksuit", "polo"],
};
const WOMEN: Record<string, readonly DressName[]> = {
  local: ["abaya", "abayaColour", "abayaOpen", "abaya", "niqab", "tunicHijab", "longBlouseHijab"], resident: ["tunicHijab", "blouseHijab", "salwar", "cardiganHijab", "shirtDressHijab", "teeJeansF", "saree", "longBlouse"],
  tourist: ["teeJeansF", "dress", "shirtDress", "cardigan", "longBlouse", "tunicHijab"], business: ["blouse", "blouseHijab", "abayaOpen", "longBlouse"], pilgrim: ["abaya", "dressHijab", "abaya", "salwar", "abayaRas"], student: ["teeJeansF", "cardiganHijab", "sportF", "longBlouseHijab"],
};
const KIDS: { girls: readonly GirlDress[]; boys: readonly DressName[] } = { girls: ["girlTee", "girlTunic", "girlFrock", "girlCardigan", "girlShirtDress", "girlSkirt", "girlScarf"], boys: ["teeJeans", "sport", "hoodie", "polo", "shirt", "capTee", "tracksuit"] };
const fits = (d: DressName, g: Group): boolean => !!(DRESSES[d].groups as Partial<Record<Group, number>>)[g];
/** the airport's own cloth, by who wears it: above, below */
const LIVERY = { clerk: [["#1d6a70", "#f0ede4"], "#20303a"], gate: [["#1f3f63"], "#1b2430"], officer: [["#24384f"], "#1c2530"], cleaner: [["#5f7f74"], "#39433f"], crew: [["#1d2a44"], "#1a2338"] } as const;

/** somebody's body, face and clothes: the same person among the same people always the same. `others`: who's been dressed already, so that nobody comes out as another's double */
export function looksOf(p: Soul, others: BodyParams[] = []): BodyParams {
  const r = rng(p.seed ^ 0x51ed27), family = p.party.all.length > 1 && p.sort !== "staff" && p.sort !== "crew", sex = p.woman ? "female" as const : "male" as const;
  const pick = <T>(l: readonly T[]): T => l[Math.floor(r() * l.length)]!;
  let dress: DressName, may: readonly DressName[] = [];
  // (everybody of a party is of one people, and dressed as they dress; those who wait at the rail stand side by side for long: by turns, so that no two next to each other wear the same)
  const lead = p.role === "leaves" || p.role === "lands" || p.role === "greets" ? groupOf(p) : undefined, of = (l: readonly DressName[]): DressName => { const mine = lead ? l.filter(d => fits(d, lead)) : l; const all = may = mine.length ? mine : l; return p.role === "greets" ? all[p.id % all.length]! : pick(all); };
  if (p.child) {
    // (a child: of the same people as those they're with, and like none of the others)
    const tall = 106 + r() * 40, list = p.woman ? girlsFor(tall, KIDS.girls) : KIDS.boys, one = (k: number) => childOf((p.seed + Math.imul(k, 0x9e3779b1)) >>> 0, list[(p.id + k) % list.length]!, tall, lead);
    let b = one(0);
    for (let k = 1; k < 18 && others.some(o => sameLook(b, o)); k++) b = one(k);
    b = structuredClone(b); others.push(b);
    return b;
  }
  if (p.role === "clerk" || p.role === "keeper" && r() < 0.4) dress = p.woman ? (r() < 0.6 ? "blouseHijab" : "blouse") : "office";
  else if (p.role === "keeper") dress = p.woman ? pick(["tunicHijab", "longBlouse", "blouseHijab"]) : pick(["retail", "polo", "retail", "shirt"]);
  else if (p.role === "officer") dress = p.woman ? "blouseHijab" : "office";
  else if (p.role === "cleaner") dress = p.woman ? pick(["uniformF", "uniformHijab"]) : "cleaner";
  else if (p.role === "crew") dress = p.woman ? "blouse" : p.nth === 0 ? "suit" : "office";
  // (a bisht's for being received in: its cloth would be over the hands on a case or a trolley)
  else dress = of(((p.woman ? WOMEN : MEN)[p.sort] ?? MEN.resident!).filter(d => d !== "bisht" || p.role === "greets"));
  const traveller = p.role === "leaves" || p.role === "lands" || p.role === "greets", elder = p.sort === "pilgrim" && r() < 0.5, staff = !traveller && p.role !== "keeper";
  // (indoors: few have their dark glasses on still)
  const where = { sex, dress, place: "mall" as const, hour: 12, ...(lead ? { group: lead } : {}), ...(elder ? { elder } : family && !elder ? { elder: false } : {}), travellers: traveller && p.role !== "greets" };
  let b = personFor(p.seed, where);
  // (staff look alike by what they wear, not by who they are)
  // (some clothes come in a few colours only: after a few tries, others)
  if (!staff) for (let k = 1; k < 18 && others.some(o => sameLook(b, o)); k++) b = personFor((p.seed + Math.imul(k, 0x9e3779b1)) >>> 0, k > 4 && may.length ? { ...where, dress: may[(p.id + k) % may.length]! } : where);
  b = structuredClone(b); others.push(b);
  const w = b.look.wear!;
  // (what they carry is luggage.ts's: a pack on their back would be a second one; and a bag at the hip's where the case's handle is)
  w.figure.parts = w.figure.parts.filter(n => !(staff ? /^(backpack|crossbag|shoulderbag|toolbelt)_/ : p.role === "greets" ? /^backpack_/ : /^(backpack|shoulderbag)_/).test(n));
  if (staff) {
    const l = LIVERY[p.role === "clerk" ? (p.id % 5 === 0 ? "gate" : "clerk") : p.role as "officer" | "cleaner" | "crew"];
    b.look.top.color = w.dress === "suit" ? b.look.top.color : pick(l[0]); b.look.bottom.color = w.figure.parts.includes("coverall_m") ? b.look.top.color : l[1]; b.look.shoes = "#17181b";
    for (const s of ["top", "over"] as const) { const q = w.paint.slots[s]; if (q) { q.pattern = undefined as never; if (s === "over") q.colour = l[1]; } }
    if (w.paint.slots.head && p.woman) w.paint.slots.head.colour = p.role === "crew" ? "#7c2f3a" : p.role === "officer" ? "#1c2530" : "#e9e4d8";
  }
  return b;
}
const GROUPS = new WeakMap<object, Group>();
function groupOf(p: Soul): Group {
  let g = GROUPS.get(p.party);
  if (!g) { const s = p.party.sort, x = rng(p.party.seed)(); g = s === "local" ? "gulf" : s === "pilgrim" ? (x < 0.6 ? "southAsian" : "arab") : s === "tourist" ? (x < 0.6 ? "western" : "seAsian") : x < 0.45 ? "arab" : "southAsian"; GROUPS.set(p.party, g); }
  return g;
}

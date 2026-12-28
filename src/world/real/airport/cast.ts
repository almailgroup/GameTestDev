/**
 * What each of the terminal's people looks like: their clothes by what they're there for (the people kit's own
 * dresses: look.ts), families alike among themselves, the staff in the airport's colours.
 */
import { personFor, type DressName } from "../../../engine/character/people/look";
import type { BodyParams } from "../../../engine/character/params";
import { rng, type Soul } from "./folk";

const MEN: Record<string, readonly DressName[]> = {
  local: ["dishdasha", "dishdasha", "dishdashaShemagh", "dishdashaShemagh", "dishdashaBare", "dishdashaCap", "polo"], resident: ["polo", "shirt", "teeJeans", "shirt", "capTee", "kameez", "office", "sweater"],
  tourist: ["teeJeans", "polo", "capTee", "shirt", "sweater"], business: ["suit", "office", "dishdasha", "suit", "office"], pilgrim: ["dishdashaCap", "kameez", "dishdashaCap", "dishdashaBare"], student: ["teeJeans", "sweater", "capTee", "sport", "polo"],
};
const WOMEN: Record<string, readonly DressName[]> = {
  local: ["abaya", "abayaColour", "abaya", "niqab", "tunicHijab", "abayaColour"], resident: ["tunicHijab", "blouseHijab", "salwar", "dressHijab", "teeJeansF", "saree", "blouse"],
  tourist: ["teeJeansF", "dress", "blouse", "teeJeansF", "tunicHijab"], business: ["blouse", "blouseHijab", "abayaColour", "blouse"], pilgrim: ["abaya", "dressHijab", "abaya", "salwar"], student: ["teeJeansF", "tunicHijab", "sportF", "blouseHijab"],
};
/** the airport's own cloth, by who wears it: above, below */
const LIVERY = { clerk: [["#1d6a70", "#f0ede4"], "#20303a"], gate: [["#1f3f63"], "#1b2430"], officer: [["#24384f"], "#1c2530"], cleaner: [["#5f7f74"], "#39433f"], crew: [["#1d2a44"], "#1a2338"] } as const;

/** somebody's body, face and clothes: the same person always the same */
export function looksOf(p: Soul): BodyParams {
  const r = rng(p.seed ^ 0x51ed27), family = p.party.all.length > 1 && p.sort !== "staff" && p.sort !== "crew", sex = p.woman ? "female" as const : "male" as const;
  const pick = <T>(l: readonly T[]): T => l[Math.floor(r() * l.length)]!;
  let dress: DressName;
  if (p.role === "clerk" || p.role === "keeper" && r() < 0.4) dress = p.woman ? (r() < 0.6 ? "blouseHijab" : "blouse") : "office";
  else if (p.role === "keeper") dress = p.woman ? pick(["tunicHijab", "blouse", "blouseHijab"]) : pick(["polo", "shirt", "office"]);
  else if (p.role === "officer") dress = p.woman ? "blouseHijab" : "office";
  else if (p.role === "cleaner") dress = p.woman ? "tunicHijab" : "polo";
  else if (p.role === "crew") dress = p.woman ? "blouse" : p.nth === 0 ? "suit" : "office";
  else dress = p.child ? (p.woman ? pick(["teeJeansF", "dress"] as const) : "teeJeans") : pick((p.woman ? WOMEN : MEN)[p.sort] ?? MEN.resident!);
  // (a family's of one people: tried till they are)
  const lead = family ? groupOf(p) : null;
  let b = personFor(p.seed, { sex, dress, elder: p.sort === "pilgrim" && r() < 0.5 });
  if (lead) for (let k = 1; k < 14 && b.look.wear!.group !== lead; k++) b = personFor(p.seed + k * 7717, { sex, dress });
  const w = b.look.wear!;
  if (p.role !== "leaves" && p.role !== "lands" && p.role !== "greets" && p.role !== "keeper") {
    const l = LIVERY[p.role === "clerk" ? (p.id % 5 === 0 ? "gate" : "clerk") : p.role as "officer" | "cleaner" | "crew"];
    b.look.top.color = w.dress === "suit" ? b.look.top.color : pick(l[0]); b.look.bottom.color = l[1]; b.look.shoes = "#17181b";
    for (const s of ["top", "over"] as const) { const q = w.paint.slots[s]; if (q) { q.pattern = undefined as never; if (s === "over") q.colour = l[1]; } }
    if (w.paint.slots.head && p.woman) w.paint.slots.head.colour = p.role === "crew" ? "#7c2f3a" : p.role === "officer" ? "#1c2530" : "#e9e4d8";
  }
  if (p.child) {
    w.figure = { ...w.figure, beard: 0, tache: 0 }; w.paint = { ...w.paint, beard: 0, tache: 0 }; b.weight = 0.15; b.muscle = -0.4;
    b.height = 104 + r() * 40;
  }
  return b;
}
const GROUPS = new WeakMap<object, string>();
function groupOf(p: Soul): string {
  let g = GROUPS.get(p.party);
  if (!g) { const s = p.party.sort, x = rng(p.party.seed)(); g = s === "local" ? "gulf" : s === "pilgrim" ? (x < 0.6 ? "southAsian" : "arab") : s === "tourist" ? (x < 0.6 ? "western" : "seAsian") : x < 0.45 ? "arab" : "southAsian"; GROUPS.set(p.party, g); }
  return g;
}

import { MODELS, pickModel, type CatalogModel, type Mix } from "../../../world/traffic/catalog";
import type { CarLook, Role } from "../world";

/**
 * What comes for each errand: the catalog has no taxi, no tow truck and no ambulance of its own yet, so
 * each is the kind of car that's likeliest (and the real one, should the catalog get it).
 */
const LOOKS: Record<Role | "limo", Mix> = {
  taxi: { taxi: 1000, sedan: 1 }, limo: { sedan: 1 }, rider: { hatchback: 5, van: 1 }, winch: { truck: 1000, pickup: 1 },
  valet: { sedan: 1, suv: 1 }, medic: { van: 1 }, patrol: { suv: 1 },
};
/** the big dark saloons a limousine is one of (by what the game calls them), and which paint */
const GRAND = /luxury saloon|executive saloon/, PLAIN = /family saloon|full-size saloon/, DARK = 6;

/** The model and paint that suit an errand, of those whose shapes are in (`ready`); `ask` is called for one that'd be better, to be there next time. Null: none is. */
export function lookFor(role: Role, look: CarLook, r: number, o: { ready: (id: string) => boolean; ask: (id: string) => void; models?: readonly CatalogModel[] }): CarLook | null {
  const all = o.models ?? MODELS;
  if (look.model && look.model !== "limo") { if (o.ready(look.model)) return look; o.ask(look.model); return null; }
  const limo = look.model === "limo", mix = LOOKS[limo ? "limo" : role];
  const fits = (m: CatalogModel) => (limo ? GRAND.test(m.label) : role === "taxi" ? m.category === "taxi" || PLAIN.test(m.label) : true);
  const best = pickModel(r, mix, m => fits(m) && o.ready(m.id), all) ?? (limo ? pickModel(r, { luxury_suv: 1 }, m => o.ready(m.id), all) : null);
  const got = best ?? pickModel(r, { ...mix, sedan: 1, suv: 0.5 }, m => o.ready(m.id), all);
  if (!best) { const want = pickModel(r, mix, fits, all); if (want) o.ask(want.id); }
  if (!got) return null;
  // (a taxi's white; a limousine's dark; the rest as they come)
  return { model: got.id, variant: got.recolour ? (limo ? DARK : role === "rider" ? Math.floor(r * 997) % 6 : 1) : 0 };
}

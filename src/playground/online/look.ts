import { AGALS, BEARDS, CLOTHS, CUTS, DRAPES, EYEWEAR, HEADS, inWardrobe, isDress, ROBES, SHOES, type PlayerStyle, type PlayerWears } from "../../engine/character/people/player";

/** What a player has on, as it's told to the others. */
export const lookOf = (wears: PlayerWears, style: PlayerStyle): string => JSON.stringify({ wears, style });
const LISTS: Record<string, readonly string[]> = { head: HEADS, cut: CUTS, cloth: [...CLOTHS.ghutra, ...CLOTHS.shemagh], drape: DRAPES, agal: AGALS, colour: Object.keys(ROBES), shoes: SHOES, beard: BEARDS, eyewear: EYEWEAR };
/** Somebody else's: only what the wardrobe has is taken from it, whatever was sent. */
export function readLook(s: string): { wears: PlayerWears; style: PlayerStyle } {
  const o = ((): { wears?: unknown; style?: Record<string, unknown> } | null => { try { return JSON.parse(s); } catch { return null; } })();
  const w = typeof o?.wears === "string" ? o.wears : "", from = o?.style && typeof o.style === "object" ? o.style : {}, style: Record<string, unknown> = {};
  for (const k in LISTS) if (typeof from[k] === "string" && LISTS[k]!.includes(from[k])) style[k] = from[k];
  if (typeof from.watch === "boolean") style.watch = from.watch;
  if (Number.isInteger(from.set) && (from.set as number) >= 0 && (from.set as number) < 50) style.set = from.set;
  return { wears: isDress(w) && inWardrobe(w) ? w : "dishdasha", style: style as PlayerStyle };
}

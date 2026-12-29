import type { OptionValues } from "../../engine/core/options";

/**
 * "Surprise me": a whole outfit, not a throw for every row. A robe's cloth, cord, colour and way of wearing are of one
 * country and one season, as people/gulf.ts has them for everyone out (Kuwait's ways, a Saudi's starched red
 * check, a Qatari's long cords, an Emirati's tassel, an Omani's cap or turban); everyday clothes come in one of their own sets.
 */
type Worn = Partial<Pick<OptionValues, "you.wears" | "you.head" | "you.cloth" | "you.drape" | "you.agal" | "you.cut" | "you.colour" | "you.set" | "you.shoes">>;
type Cloth = OptionValues["you.cloth"];
type Of = { head: "ghutra" | "shemagh" | "kumma" | "massar"; cut?: "uae" | "oman"; robes: readonly OptionValues["you.colour"][]; cloths: readonly Cloth[] | "wool"; drapes: readonly OptionValues["you.drape"][]; agals: readonly OptionValues["you.agal"][] };

const KUWAITI = ["classic", "soft", "soft", "peak", "flat", "back", "back", "side", "over", "up", "cross"] as const, CORD = ["own", "own", "thin", "thick"] as const;
/** a winter robe's wool: its own colour, or one that sits well beside it */
export const WOOL: Record<OptionValues["you.colour"], readonly Cloth[]> = {
  white: ["wool_beige"], cream: ["wool_beige", "wool_brown"], grey: ["wool_grey", "wool_navy"], navy: ["wool_navy", "wool_grey"], brown: ["wool_brown", "wool_beige"], olive: ["wool_olive", "wool_beige"],
};
/** how often, and what goes together */
export const ROBED: Record<"summer" | "cream" | "red" | "winter" | "saudi" | "qatar" | "uae" | "kumma" | "massar", readonly [number, Of]> = {
  summer: [4, { head: "ghutra", robes: ["white"], cloths: ["own", "selfCheck", "selfStripe"], drapes: KUWAITI, agals: CORD }],
  cream: [1, { head: "ghutra", robes: ["cream"], cloths: ["cream", "own"], drapes: KUWAITI, agals: CORD }],
  red: [2.5, { head: "shemagh", robes: ["white", "white", "cream", "grey", "navy", "brown"], cloths: ["own", "shemaghBold", "shemaghBorder", "shemaghWorked"], drapes: KUWAITI, agals: CORD }],
  winter: [2.5, { head: "ghutra", robes: ["cream", "grey", "navy", "brown", "olive"], cloths: "wool", drapes: ["classic", "back", "side", "over", "wrap"], agals: ["own", "thick"] }],
  saudi: [1, { head: "shemagh", robes: ["white"], cloths: ["own", "shemaghBold", "shemaghWorked"], drapes: ["cobra"], agals: ["own", "thick"] }],
  qatar: [1, { head: "ghutra", robes: ["white"], cloths: ["own", "selfCheck"], drapes: ["cobra"], agals: ["cords"] }],
  uae: [1, { cut: "uae", head: "ghutra", robes: ["white", "white", "cream"], cloths: ["own", "selfCheck"], drapes: ["back", "loose", "turban", "classic"], agals: ["thin", "own"] }],
  // (one cloth, one way, no cord: a cap or a turban has none of those)
  kumma: [0.6, { cut: "oman", head: "kumma", robes: ["white", "cream"], cloths: ["own"], drapes: ["classic"], agals: ["own"] }],
  massar: [0.6, { cut: "oman", head: "massar", robes: ["white", "cream"], cloths: ["own"], drapes: ["classic"], agals: ["own"] }],
};

/** an outfit; `everyday`: what there is besides a robe */
export function surprise(everyday: readonly string[], dice: () => number = Math.random): Worn {
  const pick = <T>(of: readonly T[]): T => of[Math.min(of.length - 1, Math.floor(dice() * of.length))]!;
  const rest = { "you.shoes": "own" } as const;
  if (everyday.length && dice() < 0.4) return { "you.wears": pick(everyday) as OptionValues["you.wears"], "you.set": pick(["1", "2", "3", "4", "5", "6"] as const), ...rest };
  const robe = { "you.wears": "dishdasha", ...rest } as const;
  if (dice() < 0.1) return { ...robe, "you.head": pick(["cap", "bare"] as const), "you.cut": "kuwait", "you.colour": pick(["white", "cream", "grey"] as const) };
  const all = Object.values(ROBED);
  let t = dice() * all.reduce((a, [k]) => a + k, 0), of = all[0]![1];
  for (const [k, o] of all) { of = o; if ((t -= k) < 0) break; }
  const colour = pick(of.robes);
  return { ...robe, "you.head": of.head, "you.colour": colour, "you.cloth": pick(of.cloths === "wool" ? WOOL[colour] : of.cloths), "you.drape": pick(of.drapes), "you.agal": pick(of.agals), "you.cut": of.cut ?? "kuwait" };
}

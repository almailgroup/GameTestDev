/**
 * Real-size Kuwait's buildings: what they're finished in, by seed: the houses' cream, sand, terracotta,
 * white limestone and (the newer ones) grey and charcoal with timber; Hawalli's flats; the offices; what
 * stands out from their walls (cornices, plinths, portals, balconies, frames).
 */
import { FLAG, type RealBuilding } from "./decode";
import type { rng as Rng } from "./mesh";
import { SPEC, SPECS, type SpecName } from "./specs";
import { Layer } from "./textures";

/** a wall's finish */
export interface Finish { col: string; layer: Layer }

export interface Look {
  low: Finish;
  high: Finish;
  trim: string;
  accent: string;
  /** the walls' colour, darker: a plinth, a stone base */
  shade: string;
  /** the lot's wall */
  wall: string;
  wallLayer: Layer;
  roof: string;
  /** a cornice under the parapet, how far out, m (0: none) */
  cornice: number;
  /** a plinth's height, m (0: none) */
  plinth: number;
  /** the entrance: 0 plain, a slab over the door; 1 columns and an entablature; 2 a tall frame; 3 a porch on piers */
  portal: 0 | 1 | 2 | 3;
  /** a frame standing out round the middle bays upstairs */
  frame: boolean;
  /** balconies: 0 a solid parapet, 1 glass, 2 rails */
  balcony: 0 | 1 | 2;
  gate: string;
}

const CLASSIC = [
  { body: "#f0e8d6", trim: "#ded3ba", accent: "#b89a6e", wall: "#ebe2cd", shade: "#c9bb9c" },
  { body: "#e2d2b0", trim: "#f0e7d2", accent: "#8f6f4c", wall: "#dccdaf", shade: "#b9a67f" },
  { body: "#deb898", trim: "#f2eadb", accent: "#a2644a", wall: "#e0c9b0", shade: "#b98a6a" },
  { body: "#f3efe5", trim: "#ddd6c8", accent: "#9c958a", wall: "#eee9dd", shade: "#c6beb0" },
  { body: "#dfd1b4", trim: "#f4efe4", accent: "#7d5a44", wall: "#d9cbac", shade: "#a99775" },
  { body: "#ead9c0", trim: "#d3a98c", accent: "#b9744f", wall: "#e6d8bf", shade: "#c2a68a" },
  { body: "#e6e0d3", trim: "#f7f4ec", accent: "#6f6a60", wall: "#e0d9ca", shade: "#aaa292" },
] as const;
const MODERN = [
  { body: "#f1eee8", trim: "#4b4843", accent: "#9a7350", wall: "#e9e5dd", shade: "#8f877b" },
  { body: "#cbc5ba", trim: "#3f3d3a", accent: "#a98260", wall: "#d3cdc2", shade: "#8a8378" },
  { body: "#e2dccf", trim: "#6a645c", accent: "#87684c", wall: "#dcd5c7", shade: "#a89d8b" },
  { body: "#a39d93", trim: "#ece8df", accent: "#b89470", wall: "#bbb6ac", shade: "#7a746b" },
  { body: "#f5f3ee", trim: "#9b958b", accent: "#7a746b", wall: "#f0ede6", shade: "#b5aea2" },
] as const;
const FLATS = ["#e6d6b8", "#d9c3a0", "#efe3cf", "#cfc6b8", "#c9a98a", "#e8d9c9", "#bfae95", "#d7cbb5", "#e3cdb5", "#b9a58c", "#d9d6cf", "#c4beb4"] as const;
const OFFICE = ["#e9e4da", "#d8d2c4", "#c9c4bb", "#e2d6c0", "#b8b4ad", "#a8a49d"] as const;
const GLASS = ["#8f9aa3", "#7f8a90", "#a4adb3", "#6b757d", "#99a09f"] as const;
const SHEDS = ["#c8ccce", "#a9b9c4", "#d6c7a8", "#e3dccb", "#b4b8b2", "#9fb0a6"] as const;
export const MOSQUES = [
  { body: "#f1ece0", trim: "#3f8a63", dome: "#3f8a63" },
  { body: "#e3d2ae", trim: "#3aa6a0", dome: "#3aa6a0" },
  { body: "#efe6d2", trim: "#cdbb96", dome: "#f4efe2" },
  { body: "#e9e1cf", trim: "#2f6f8f", dome: "#c9a54a" },
] as const;
const GATES = ["#26262a", "#5a3b26", "#d8d0bf", "#24382c", "#3a3d42"] as const;
export const ROOF = "#cfc7b6";

const pick = <T>(r: () => number, l: readonly T[]): T => l[Math.floor(r() * l.length) % l.length]!;

/** a building's look, by its seed (and the windows it was given) */
export function lookOf(b: RealBuilding, spec: number, r: ReturnType<typeof Rng>): Look {
  const plain = (col: string, layer: Layer, o: Partial<Look> = {}): Look => ({
    low: { col, layer }, high: { col, layer }, trim: "#efe9dc", accent: "#8a7a62", shade: "#a99c86", wall: "#d2c8b4", wallLayer: Layer.Render, roof: ROOF, cornice: 0, plinth: 0, portal: 0, frame: false, balcony: 0, gate: "#3c4045", ...o,
  });
  const is = (...n: SpecName[]) => n.some(k => SPEC[k] === spec);
  switch (b.kind) {
    case "villa": case "diwaniya": case "farm": {
      const modern = is("villaModern", "villaSlot"), P = pick<(typeof MODERN)[number] | (typeof CLASSIC)[number]>(r, modern ? MODERN : CLASSIC), two = r() < (modern ? 0.5 : 0.35);
      const layer = modern ? pick(r, [Layer.Render, Layer.Panels, Layer.Panels, Layer.Render]) : pick(r, [Layer.Render, Layer.Blocks, Layer.Blocks, Layer.Stucco, Layer.Split]);
      return {
        high: { col: P.body, layer }, low: two ? { col: modern ? P.accent : P.shade, layer: modern ? pick(r, [Layer.Split, Layer.Planks, Layer.Planks]) : Layer.Split } : { col: P.body, layer },
        trim: P.trim, accent: P.accent, shade: P.shade, wall: P.wall, wallLayer: pick(r, [Layer.Render, Layer.Render, layer, Layer.Blocks]), roof: ROOF,
        cornice: modern ? 0 : 0.18 + r() * 0.16, plinth: modern ? 0 : 0.5, portal: b.kind !== "villa" ? 0 : modern ? (r() < 0.55 ? 2 : 0) : r() < 0.6 ? 1 : 3,
        frame: modern && r() < 0.65, balcony: modern ? (r() < 0.7 ? 1 : 0) : pick(r, [0, 2, 0]), gate: pick(r, GATES),
      };
    }
    case "apartment": {
      const col = pick(r, FLATS), layer = pick(r, [Layer.Render, Layer.Render, Layer.Stucco, Layer.SmallTile, Layer.Panels]);
      return plain(col, layer, { low: (b.flags & FLAG.SHOPS) || r() < 0.6 ? { col: pick(r, ["#8d8377", "#b9ab95", "#6f6a62", "#cfc4b0"]), layer: Layer.Panels } : { col, layer }, trim: r() < 0.5 ? "#efe9dc" : col, accent: pick(r, FLATS), cornice: 0.12, balcony: is("flatsGlass", "flatsWide") ? 1 : pick(r, [0, 0, 2]), portal: 0 });
    }
    case "tower": return plain(pick(r, GLASS), Layer.Plain, { trim: "#c9ced3" });
    case "hospital": return plain(pick(r, ["#f1f0ea", "#e9e7df"]), Layer.Panels);
    case "school": return plain(pick(r, ["#e2d6b8", "#d9c9a6", "#e8dcc4"]), Layer.Render, { cornice: 0.1, plinth: 0.6, trim: pick(r, ["#8f4a34", "#3b6b8a", "#efe9dc"]) });
    case "mosque": { const M = pick(r, MOSQUES); return plain(M.body, pick(r, [Layer.Blocks, Layer.Panels, Layer.Render]), { trim: M.trim, accent: M.dome, wall: M.body, cornice: 0.3, plinth: 0.7, gate: "#2f3a33" }); }
    case "warehouse": case "hangar": case "shed": return plain(pick(r, SHEDS), pick(r, [Layer.Metal, Layer.Metal, Layer.Concrete]), { wall: r() < 0.5 ? "#c9c0ad" : "#b8b4aa", trim: "#9a958c", gate: r() < 0.5 ? "#2f5d8a" : "#4a4e52", roof: r() < 0.5 ? "#b7bcbf" : "#c9c3b5" });
    case "workshop": return plain(pick(r, SHEDS), pick(r, [Layer.Render, Layer.Concrete]), { wall: "#c9c0ad", trim: "#9a958c", gate: "#4a4e52" });
    case "coop": return plain("#ece6d8", Layer.Panels, { trim: "#2f8f52", wall: "#d8d0bf" });
    case "baqala": return plain(pick(r, ["#ece6d8", "#e2d6c0", "#f1ece0", "#d9c3a0"]), pick(r, [Layer.Render, Layer.Panels, Layer.SmallTile]), { cornice: 0.1 });
    case "stadium": return plain(pick(r, ["#d8d2c4", "#c9c4bb"]), Layer.Concrete);
    default: { const g = SPECS[spec]?.fill === 2; return plain(pick(r, g ? GLASS : OFFICE), g ? Layer.Plain : pick(r, [Layer.Panels, Layer.Panels, Layer.Blocks, Layer.Render]), { trim: g ? "#c9ced3" : "#efe9dc" }); }
  }
}

/**
 * Real-size Kuwait's buildings: what one is finished in, from the style and the colours it was cast in
 * (styles.ts): its walls below and above, and what stands out from them (its roof's edge, its plinth, its
 * way in, its balconies, frames), its lot's wall and gate.
 */
import type { RealBuilding } from "./decode";
import type { rng as Rng } from "./mesh";
import { Edge, M, Portal, Rail, type Cast } from "./styles";
import { Layer } from "./textures";

/** a wall's finish */
export interface Finish { col: string; layer: Layer }

export interface Look {
  /** its style's name (styles.ts) */
  style: string;
  low: Finish;
  high: Finish;
  trim: string;
  accent: string;
  /** the walls' colour, darker: a plinth, a stone base */
  shade: string;
  /** the lot's wall: its colour, its layer, its pattern (0 … 4), rails along its top; how it's paved behind it */
  wall: string;
  wallLayer: Layer;
  yard: number;
  rails: boolean;
  paving: Finish;
  roof: string;
  /** its roof's edge */
  edge: Edge;
  /** a plinth's height, m (0: none) */
  plinth: number;
  /** the entrance */
  portal: Portal;
  /** what stands out from the walls (styles.ts M) */
  mass: number;
  balcony: Rail;
  /** the balconies' shape: 0 square; 1 its corners cut; a house's: 2 roofed, 3 a box of wooden screens, 4 wide */
  balconyAs: number;
  gate: string;
}

const GATES = ["#26262a", "#5a3b26", "#d8d0bf", "#24382c", "#3a3d42", "#7a5a34", "#6d2f28", "#2f4a5c", "#8d8f90"] as const;
const PAVING: readonly Finish[] = [
  { col: "#c9bfae", layer: Layer.Paving }, { col: "#b9a48c", layer: Layer.Paving }, { col: "#c9a08a", layer: Layer.Paving }, { col: "#a9a7a2", layer: Layer.Paving },
  { col: "#d8d0c0", layer: Layer.FloorTile }, { col: "#c4b295", layer: Layer.FloorTile }, { col: "#b8b1a4", layer: Layer.Concrete }, { col: "#cdbf9f", layer: Layer.Blocks },
];
const ROOFS = ["#cfc7b6", "#c4beb2", "#d6d0c4", "#c9bfa6", "#b9b6b0"] as const;

const pick = <T>(r: () => number, l: readonly T[]): T => l[Math.floor(r() * l.length) % l.length]!;
/** the way from one colour to another */
const blend = (a: string, b: string, k: number): string => "#" + [1, 3, 5].map(q => Math.round(parseInt(a.slice(q, q + 2), 16) * (1 - k) + parseInt(b.slice(q, q + 2), 16) * k).toString(16).padStart(2, "0")).join("");
/** how far a ground floor of its own keeps to the body's colour, by what it's faced with (a dark one's a small part of a street here) */
const KEEP: Partial<Record<Layer, number>> = { [Layer.Split]: 0.6, [Layer.Planks]: 0.22, [Layer.Panels]: 0.35, [Layer.Render]: 0.4, [Layer.SmallTile]: 0.25, [Layer.Blocks]: 0.35 };
const darker = (c: string, k: number): string => "#" + [1, 3, 5].map(q => Math.round(parseInt(c.slice(q, q + 2), 16) * k).toString(16).padStart(2, "0")).join("");

/** a building's look, as it was cast */
export function lookOf(b: RealBuilding, cast: Cast, r: ReturnType<typeof Rng>): Look {
  const { style: s, tone: t } = cast, body: Finish = { col: t.body, layer: s.layer }, shed = b.kind === "warehouse" || b.kind === "hangar" || b.kind === "shed" || b.kind === "workshop";
  const low: Finish = s.base ? { col: blend(t[s.base[0]], t.body, KEEP[s.base[1]] ?? 0.2), layer: s.base[1] } : body, house = b.kind === "villa";
  return {
    style: s.name, low, high: body, trim: t.trim, accent: t.accent, shade: t.shade,
    wall: shed ? pick(r, ["#c9c0ad", "#b8b4aa", "#d2c4a4", "#a9a59b"]) : house ? t.wall : darker(t.wall, 0.94), wallLayer: s.yard?.layer ?? Layer.Render, yard: s.yard?.way ?? b.seed % 5, rails: !!s.yard?.rails,
    paving: pick(r, PAVING), roof: shed && s.layer === Layer.Metal ? pick(r, ["#b7bcbf", "#a9b0b2", "#c9c3b5"]) : pick(r, ROOFS),
    edge: s.edge, plinth: s.plinth ?? 0, portal: s.portal ?? Portal.Slab, mass: s.mass ?? 0, balcony: s.rail ?? Rail.Solid, balconyAs: house ? cast.nth % 5 : cast.nth % 4 === 1 ? 1 : 0,
    gate: shed ? pick(r, ["#2f5d8a", "#4a4e52", "#6a4a30", "#2f6a4a", "#8a2f28", "#8f9aa0", "#c9a24a", "#d8d5ca", "#3f7f8a", "#5a3f5c"]) : pick(r, GATES),
  };
}
export { Edge, M, Portal, Rail };

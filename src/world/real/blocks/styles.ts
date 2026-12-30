/**
 * Real-size Kuwait's buildings: the styles they're built in, by kind and age, and who gets which. A style is
 * a building's whole manner (its windows, its stone, its roof's edge, its way in, its balconies, what stands
 * out from it), so a street has houses that were each somebody's idea, not one house in four colours.
 * `castTile` hands them out so that neighbours never have the same: each building takes, of its own shuffled
 * list, the style and the colours least seen round it. Only the buildings' records go into it, so it's the
 * same wherever and however often it's worked out. No three.js: a worker reads it too.
 */
import { FLAG, type RealBuilding } from "./decode";
import { minRect, rng, type P2 } from "./mesh";
import { signCount, type ShopType } from "./signs";
import { SHOP_MIX, shopMixAt, type SpecName } from "./specs";
import { Layer } from "./textures";

/** the way in: a slab over the door; columns and an entablature; a tall frame; a porch on piers; an arch in a block of its own; a glass canopy on rods; a tiled hood on brackets; columns two storeys high */
export const enum Portal { Slab, Columns, Frame, Piers, Arch, Glass, Hood, Giant }
/** the roof's edge: nothing but its coping; a line; a cornice; merlons; a slab's overhang; a skirt of tiles; a raised middle; beams' ends; a low wall with rails; a frame of beams over the terrace; raised corners; and a shed's own: a pitched roof, a lantern along its middle, a saw's teeth */
export const enum Edge { Plain, Line, Cornice, Merlons, Eaves, Tiles, Gable, Beams, Rail, Frame, Corners, Ridge, Lantern, Teeth }
/** a balcony's front */
export const enum Rail { Solid, Glass, Bars, Blocks }
/** what stands out from the walls, added up */
export const M = { slab: 1, fins: 2, eyebrow: 4, course: 8, pilasters: 16, hoods: 32, grid: 64, drum: 128, frame: 256, shelves: 512, tower: 1024, band: 2048 } as const;

/** a style's colours: the walls, what's trimmed, what stands out, the stone below, the lot's wall */
export interface Tone { body: string; trim: string; accent: string; shade: string; wall: string }
const t = (body: string, trim: string, accent: string, shade: string, wall = body): Tone => ({ body, trim, accent, shade, wall });

export interface Style {
  name: string;
  /** 0 the sixties … 1 new: whole quarters are of an age */
  era: number;
  /** the windows upstairs, downstairs if they're others, on the sides */
  high: SpecName;
  low?: SpecName;
  side?: SpecName;
  layer: Layer;
  /** another finish on the ground floor: in the accent's or the shade's colour */
  base?: readonly ["accent" | "shade" | "trim", Layer];
  tones: readonly Tone[];
  edge: Edge;
  /** its parapet, m (left out: its kind's) */
  para?: number;
  portal?: Portal;
  rail?: Rail;
  /** the chance of a balcony over a house's door */
  balc?: number;
  mass?: number;
  plinth?: number;
  /** how it's dressed round the windows (material.ts `way`: 0 … 6), and in which tint (`hue`: 0 … 4) */
  ways: readonly number[];
  hues?: readonly number[];
  /** the lot's wall: its pattern (material.ts: 0 plain, 1 piers, 2 panels, 3 courses, 4 a stone foot), and rails along the top of it */
  yard?: { way: number; layer?: Layer; rails?: boolean };
}

const { Render, Stucco, Blocks, Panels, Split, SmallTile, Metal, Concrete, Marble, Planks, Plain } = { Render: Layer.Render, Stucco: Layer.Stucco, Blocks: Layer.Blocks, Panels: Layer.Panels, Split: Layer.Split, SmallTile: Layer.SmallTile, Metal: Layer.Metal, Concrete: Layer.Concrete, Marble: Layer.Marble, Planks: Layer.Planks, Plain: Layer.Plain };
const QUOINS = [0, 1, 2] as const, COURSES = [3] as const, FRIEZE = [4] as const, NONE = [5, 6] as const;

const CREAMS = [t("#f0e8d6", "#ded3ba", "#b89a6e", "#c9bb9c"), t("#e2d2b0", "#f0e7d2", "#8f6f4c", "#b9a67f"), t("#f3efe5", "#d3cbba", "#9c958a", "#c6beb0"), t("#ead9c0", "#d3a98c", "#b9744f", "#c2a68a"), t("#dcc9a2", "#f4efe4", "#7d5a44", "#a99775")] as const;

const VILLAS: readonly Style[] = [
  { name: "white cube", era: 0.9, high: "villaModern", side: "villaModern", layer: Render, base: ["accent", Planks], edge: Edge.Plain, para: 1.1, portal: Portal.Frame, rail: Rail.Glass, balc: 0.7, mass: M.slab | M.frame, ways: NONE, yard: { way: 0 },
    tones: [t("#f4f2ec", "#4b4843", "#9a7350", "#8f877b"), t("#eceae4", "#2f2d2b", "#6e4d35", "#77716a"), t("#f1ece1", "#8a8378", "#b08a64", "#a89d8b"), t("#e6e8e8", "#3c4146", "#7a6a5c", "#808488")] },
  { name: "stone box", era: 0.85, high: "villaSlot", layer: Panels, base: ["shade", Split], edge: Edge.Plain, portal: Portal.Frame, rail: Rail.Glass, balc: 0.5, mass: M.fins | M.slab, ways: NONE, yard: { way: 3, layer: Panels },
    tones: [t("#ddd5c6", "#4a4640", "#a98260", "#9b9283"), t("#c9bda6", "#efeae0", "#80624a", "#8f8268"), t("#d5cdc1", "#5b554d", "#947b62", "#867d70"), t("#e7dcc6", "#6a5a48", "#a5764e", "#b09a78")] },
  { name: "charcoal", era: 1, high: "villaGlass", side: "villaModern", layer: Concrete, base: ["accent", Planks], edge: Edge.Eaves, para: 0.7, portal: Portal.Glass, rail: Rail.Glass, balc: 0.8, mass: M.eyebrow, ways: NONE, yard: { way: 0, rails: true },
    tones: [t("#8d8b87", "#dcd8cf", "#a06d42", "#5a5855", "#a5a29c"), t("#6f7072", "#c9c6bf", "#8a5a38", "#484a4d", "#85868a"), t("#a7a39b", "#3c3a37", "#b48357", "#6e6a63"), t("#9a8f80", "#f0ebe0", "#5f4431", "#6b6256")] },
  { name: "columns", era: 0.55, high: "villaTall", layer: Blocks, edge: Edge.Gable, portal: Portal.Columns, rail: Rail.Bars, balc: 0.75, mass: M.pilasters | M.course, plinth: 0.5, ways: QUOINS, yard: { way: 2 },
    tones: CREAMS },
  { name: "palazzo", era: 0.5, high: "villaArch", side: "villa", layer: Stucco, edge: Edge.Cornice, portal: Portal.Columns, rail: Rail.Solid, balc: 0.6, mass: M.hoods | M.course, plinth: 0.6, ways: QUOINS, yard: { way: 1 },
    tones: [t("#deb898", "#f2eadb", "#a2644a", "#b98a6a"), t("#e6cfa4", "#fbf5e8", "#9c7a45", "#b99f70"), t("#d8a78c", "#f0e2d0", "#7f4634", "#ab7a62"), t("#efe2c8", "#c98f6c", "#8a5236", "#c6ae88"), t("#d9c6b8", "#fbf6ee", "#8c6a5a", "#a89284")] },
  { name: "Andalusian", era: 0.6, high: "villaArchPair", side: "villaArch", layer: Render, edge: Edge.Tiles, para: 0.7, portal: Portal.Arch, rail: Rail.Bars, balc: 0.5, mass: 0, plinth: 0.4, ways: NONE, yard: { way: 4 },
    tones: [t("#f3ecdd", "#a5542f", "#7a3c22", "#c8a98a"), t("#ecc98f", "#9c4a2a", "#6d3a24", "#c39a5e"), t("#e7a982", "#a14e30", "#5e3423", "#b77a58"), t("#f6f1e6", "#8c5a34", "#2f5f6d", "#c9bda6"), t("#e9d8b4", "#b0613a", "#456043", "#bda67c")] },
  { name: "old Kuwait", era: 0.3, high: "villaSmall", layer: Stucco, edge: Edge.Beams, para: 1.2, portal: Portal.Arch, rail: Rail.Solid, balc: 0, ways: NONE, yard: { way: 0, layer: Stucco },
    tones: [t("#d9c09a", "#e9dcc0", "#6b4a2f", "#b79a70"), t("#cfae84", "#e4d2b2", "#5b3a26", "#a98a62"), t("#e6d6b8", "#c7ab82", "#7a5836", "#c0a982"), t("#c9b79c", "#ece2ce", "#4f3a2c", "#a39277")] },
  { name: "fort", era: 0.4, high: "villaSmall", low: "villaScreen", side: "villaSmall", layer: Render, edge: Edge.Merlons, para: 1.0, portal: Portal.Arch, rail: Rail.Solid, balc: 0, mass: M.course, plinth: 0.7, ways: FRIEZE, yard: { way: 1 },
    tones: [t("#e4d3ad", "#f3ead4", "#8b6a44", "#c0a878"), t("#d6b890", "#efe0c4", "#7a4b30", "#ad8c62"), t("#f0e9da", "#cbb793", "#4d6b6b", "#c9bfa8"), t("#dcc6aa", "#a87f58", "#5d3f2a", "#b39a7c")] },
  { name: "sixties", era: 0, high: "villaOld", layer: Render, edge: Edge.Eaves, para: 0.55, portal: Portal.Slab, rail: Rail.Blocks, balc: 0.85, mass: M.grid | M.eyebrow, ways: NONE, yard: { way: 2 },
    tones: [t("#cfdccf", "#f3f1e8", "#6f8a78", "#a3b3a4"), t("#cddbe0", "#f4f2ea", "#5f7f8d", "#9fb2b9"), t("#efd6bd", "#f8f3e8", "#b3795a", "#c9a98c"), t("#ece9de", "#c9705a", "#8a4a3c", "#c4bfae"), t("#f0e2b0", "#f7f3e6", "#a5843c", "#cbb981")] },
  { name: "eighties stone", era: 0.3, high: "villa", layer: Blocks, edge: Edge.Line, portal: Portal.Piers, rail: Rail.Solid, balc: 0.5, mass: M.hoods, plinth: 0.5, ways: QUOINS, yard: { way: 1, layer: Blocks },
    tones: [t("#dfd1b4", "#f4efe4", "#7d5a44", "#a99775"), t("#e6e0d3", "#f7f4ec", "#6f6a60", "#aaa292"), t("#cfbf9e", "#ece4d0", "#8b6c48", "#9d8b67"), t("#d8c4ae", "#f1e8db", "#94664c", "#a88f77")] },
  { name: "mashrabiya", era: 0.65, high: "villaScreen", side: "villa", layer: Stucco, base: ["shade", Marble], edge: Edge.Line, portal: Portal.Frame, rail: Rail.Blocks, balc: 0.4, mass: M.slab, ways: FRIEZE, yard: { way: 3 },
    tones: [t("#efe4cf", "#8a5a34", "#6b4026", "#c3a987"), t("#dccab0", "#74492c", "#59371f", "#a58d6d"), t("#f4f0e7", "#5f4431", "#8c6844", "#b9ad9a"), t("#cdb9a3", "#523525", "#7d4d30", "#97826c")] },
  { name: "striped stone", era: 0.45, high: "villaArchWide", side: "villaArch", layer: Blocks, edge: Edge.Merlons, portal: Portal.Arch, rail: Rail.Solid, balc: 0.3, plinth: 0.5, ways: COURSES, hues: [0, 3, 4], yard: { way: 3, layer: Blocks },
    tones: [t("#eee3cc", "#b3785a", "#7c4531", "#c4a68a"), t("#f1ebdd", "#8d8577", "#5a554c", "#b8b0a0"), t("#e3cfa6", "#a5764a", "#6e4a2c", "#b99b6b")] },
  { name: "red roof", era: 0.7, high: "villaPair", layer: Split, base: ["shade", Split], edge: Edge.Tiles, para: 0.6, portal: Portal.Hood, rail: Rail.Bars, balc: 0.4, plinth: 0, ways: NONE, yard: { way: 4 },
    tones: [t("#dcbfa4", "#efe6d6", "#7d3a2a", "#b39a84", "#d9c7b0"), t("#e8d5ae", "#f7f1e3", "#93402c", "#b8a07a"), t("#d3bfa8", "#f4ede0", "#7a4430", "#9c8873"), t("#e9e2d4", "#a34d38", "#6b3527", "#b3a692")] },
  { name: "two tone", era: 0.75, high: "villaPair", side: "villaPair", layer: Panels, base: ["accent", Panels], edge: Edge.Rail, para: 0.5, portal: Portal.Frame, rail: Rail.Glass, balc: 0.6, mass: M.eyebrow, ways: NONE, yard: { way: 2 },
    tones: [t("#e9ddc6", "#5e4a39", "#9a7655", "#a08a6e"), t("#f0ece3", "#3f4a50", "#6f7f86", "#939a9c"), t("#dfcdb3", "#efe7d8", "#a3614a", "#ae8f76"), t("#e4dfd2", "#4f5344", "#7f8668", "#a3a48e")] },
  { name: "plain limestone", era: 0.2, high: "villaPair", side: "villa", layer: Split, edge: Edge.Plain, portal: Portal.Piers, rail: Rail.Blocks, balc: 0.45, mass: M.course, plinth: 0.4, ways: NONE, yard: { way: 4, layer: Render },
    tones: [t("#d9d2c2", "#efe9dc", "#8f8674", "#a8a08e"), t("#cdc0a6", "#e8dfca", "#7f6f54", "#9c8f74"), t("#e3dccb", "#c3b79f", "#93866c", "#b5aa92")] },
  { name: "palace", era: 0.6, high: "villaTall", side: "villaArch", layer: Marble, base: ["shade", Blocks], edge: Edge.Corners, para: 1.2, portal: Portal.Giant, rail: Rail.Bars, balc: 0, mass: M.pilasters, plinth: 0.8, ways: QUOINS, yard: { way: 1, rails: true },
    tones: [t("#f5f1e8", "#e0d4b8", "#b8934e", "#d1c5ab"), t("#ecdfc6", "#fbf6ea", "#9d7a40", "#c4b08a"), t("#f0e6e0", "#d9c2b4", "#a5786a", "#cbb3a6")] },
  { name: "raw concrete", era: 0.8, high: "villaSlot", side: "none", layer: Concrete, edge: Edge.Frame, para: 0.95, portal: Portal.Slab, rail: Rail.Solid, balc: 0.5, mass: M.fins | M.drum, ways: NONE, yard: { way: 0, layer: Concrete },
    tones: [t("#b9b4aa", "#8f8a80", "#6f4c33", "#8b867c"), t("#c9c5bd", "#5a5752", "#93693f", "#98948b"), t("#a9a093", "#d9d3c7", "#4a4540", "#7f776b")] },
  { name: "timber", era: 0.95, high: "villaStrip", low: "villaGlass", side: "villaStrip", layer: Planks, base: ["trim", Render], edge: Edge.Eaves, para: 0.6, portal: Portal.Glass, rail: Rail.Glass, balc: 0.3, mass: M.eyebrow, ways: NONE, yard: { way: 0 },
    tones: [t("#a9764a", "#f2efe8", "#3a3733", "#8b8379", "#ece8df"), t("#7d5437", "#e6dfd2", "#2e2b29", "#8f8474", "#ddd5c7"), t("#c29a6c", "#f5f2ea", "#54483d", "#9c9284", "#efeae0"), t("#8f7f6d", "#eeebe4", "#4a4037", "#7e776c", "#e2ddd3")] },
  { name: "tiled seventies", era: 0.1, high: "villaOld", side: "villaOld", layer: SmallTile, edge: Edge.Frame, para: 0.8, portal: Portal.Piers, rail: Rail.Bars, balc: 0.7, mass: M.course, ways: NONE, yard: { way: 2 },
    tones: [t("#b7cdc8", "#f1ede2", "#4f7a76", "#8aa39e", "#e3dfd2"), t("#d9c0a0", "#f3ead8", "#8a5a38", "#b3977a"), t("#c9b7a6", "#f2ebe0", "#6d4a3c", "#a08d7c"), t("#e6e3d8", "#3f6f8f", "#2f5670", "#a9b1b3")] },
  { name: "round tower", era: 0.5, high: "villaArch", side: "villa", layer: Panels, edge: Edge.Cornice, portal: Portal.Piers, rail: Rail.Solid, balc: 0.3, mass: M.drum | M.course, plinth: 0.5, ways: FRIEZE, yard: { way: 1 },
    tones: [t("#e9ddc8", "#c5a47c", "#8b6340", "#bba98b"), t("#ded6ca", "#f5f1e8", "#6d7a80", "#a69f93"), t("#e8cdb4", "#f7eee0", "#a0593f", "#bf9d82")] },
];

/** Basra's houses: low, of buff and yellow brick or plain render and concrete, flat roofs behind a high parapet, a wall and a metal gate to the lane */
const BASRA: readonly Style[] = [
  { name: "buff brick", era: 0.35, high: "villaPair", side: "villaSmall", layer: Blocks, edge: Edge.Line, para: 1.15, portal: Portal.Slab, rail: Rail.Solid, balc: 0.45, mass: M.course, plinth: 0.3, ways: COURSES, yard: { way: 3, layer: Blocks },
    tones: [t("#d3b27c", "#ece0c4", "#8a5f38", "#a98a5a"), t("#c9a56e", "#e6d8b8", "#7a4f30", "#9f7f50"), t("#dcc08f", "#f0e6cf", "#96683e", "#b3956a"), t("#c79a68", "#e9dcc2", "#7d4a30", "#9a744c")] },
  { name: "yellow brick", era: 0.2, high: "villa", side: "villaSmall", layer: Blocks, base: ["trim", Render], edge: Edge.Plain, para: 1.25, portal: Portal.Frame, rail: Rail.Bars, balc: 0.5, mass: M.shelves, ways: NONE, yard: { way: 1, layer: Blocks },
    tones: [t("#d9bd84", "#e8dfcb", "#5f7a72", "#ad9058"), t("#d0ae78", "#ddd6c6", "#8f4f38", "#a38252"), t("#ddc697", "#efe8d8", "#4f6f86", "#b59d6c")] },
  { name: "brick and concrete", era: 0.6, high: "villaPair", side: "none", layer: Blocks, base: ["shade", Concrete], edge: Edge.Frame, para: 1.05, portal: Portal.Slab, rail: Rail.Solid, balc: 0.6, mass: M.slab, ways: NONE, yard: { way: 0, layer: Concrete },
    tones: [t("#c8a878", "#bdb8ae", "#6f6a62", "#a7a298"), t("#bf9a6c", "#c9c4ba", "#5f5a52", "#aea99e"), t("#d2b48a", "#b5b0a6", "#7a5a42", "#9d988e")] },
  { name: "rendered house", era: 0.45, high: "villaSmall", side: "villaSmall", layer: Render, edge: Edge.Eaves, para: 1.0, portal: Portal.Slab, rail: Rail.Bars, balc: 0.5, mass: M.eyebrow, plinth: 0.35, ways: NONE, yard: { way: 2 },
    tones: [t("#dccdae", "#efe6d2", "#8a6a48", "#b3a482"), t("#d5c8b4", "#ece6da", "#5f7f8d", "#aca08c"), t("#cfc09c", "#e8dfc8", "#6f8a78", "#a69770"), t("#e0cdb2", "#f1e9dc", "#a0674a", "#b8a486")] },
  { name: "carved panel front", era: 0.75, high: "villaScreen", side: "villa", layer: Panels, base: ["shade", Blocks], edge: Edge.Cornice, para: 1.1, portal: Portal.Piers, rail: Rail.Solid, balc: 0.6, mass: M.course, plinth: 0.4, ways: FRIEZE, yard: { way: 4, layer: Blocks },
    tones: [t("#dcc69c", "#f0e5cb", "#7f5a3a", "#b29868"), t("#d3bb94", "#eadfc8", "#8a4f3a", "#a98f66"), t("#e2d2b2", "#f4ecda", "#5a6f62", "#b9a57e")] },
  { name: "old brick with arches", era: 0.05, high: "villaArchPair", side: "villaSmall", layer: Blocks, edge: Edge.Beams, para: 1.2, portal: Portal.Arch, rail: Rail.Bars, balc: 0.7, ways: NONE, yard: { way: 0, layer: Blocks },
    tones: [t("#c39c6a", "#d8c49c", "#5f4028", "#987446"), t("#ccaa7c", "#dfcfae", "#4f6a5a", "#a28558"), t("#b98f62", "#d3bd96", "#6a3f2a", "#8f6a42")] },
];
/** the border by Basra, west to east (within a hundred metres; nobody builds nearer) */
const NORTH: readonly P2[] = [[-42000, -80850], [-28400, -80800], [-25793, -79640], [-13744, -74620], [-1471, -69071], [14000, -66000]];
/** is (x, z) in Basra, over the border? */
export function inBasra(x: number, z: number): boolean {
  if (z > -66000 || x < -42000 || x > 14000) return false;
  for (let k = 1; k < NORTH.length; k++) { const a = NORTH[k - 1]!, b = NORTH[k]!; if (x <= b[0]) return z < a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); }
  return false;
}

/** Al Khafji's houses: a Saudi Gulf town's, in cream and sand render and pale stone, square under tall parapets, the gates and doors tall and plain */
const KHAFJI: readonly Style[] = [
  { name: "cream render", era: 0.35, high: "villa", side: "villaSmall", layer: Render, edge: Edge.Plain, para: 1.4, portal: Portal.Frame, rail: Rail.Solid, balc: 0.3, mass: M.course, plinth: 0.4, ways: NONE, yard: { way: 2 },
    tones: [t("#e6d7b9", "#f3ead6", "#7a5a3c", "#bba983"), t("#dfcaa4", "#efe2c6", "#8a5f38", "#b39c74"), t("#ece2cc", "#f7f1e2", "#6b5a48", "#c0b498"), t("#d8bf98", "#ecdfc4", "#74503a", "#a98f68")] },
  { name: "Riyadh stone front", era: 0.65, high: "villaPair", side: "villaSmall", layer: Blocks, base: ["trim", Render], edge: Edge.Cornice, para: 1.2, portal: Portal.Piers, rail: Rail.Solid, balc: 0.35, mass: M.slab, plinth: 0.5, ways: QUOINS, yard: { way: 0, layer: Blocks },
    tones: [t("#e3d3ae", "#f1e7cf", "#7d5a3e", "#b5a27a"), t("#d9c69c", "#ece0c2", "#6b4a34", "#a8956c"), t("#eadfc6", "#f6f0e0", "#8a6a48", "#bdb091")] },
  { name: "arched render", era: 0.25, high: "villaArchPair", side: "villaSmall", layer: Stucco, edge: Edge.Merlons, para: 1.2, portal: Portal.Arch, rail: Rail.Bars, balc: 0.45, plinth: 0.4, ways: QUOINS, yard: { way: 0 },
    tones: [t("#e9d8b6", "#f6eedc", "#8a5a34", "#bea680"), t("#dcc3a0", "#f0e4ce", "#7a4a32", "#ae9572"), t("#e8cfb4", "#f5e9d8", "#94583c", "#bd9f80")] },
  { name: "white and brown", era: 0.8, high: "villaStrip", side: "villaSmall", layer: Render, base: ["accent", Split], edge: Edge.Frame, para: 1.1, portal: Portal.Slab, rail: Rail.Glass, balc: 0.4, mass: M.eyebrow, ways: NONE, yard: { way: 2 },
    tones: [t("#efeae0", "#6e4e38", "#8a5f42", "#a99d8a"), t("#e6dfd0", "#59483c", "#7d5a40", "#9f9484"), t("#d9d2c4", "#4c443c", "#6f5a48", "#8f877a")] },
];
/** is (x, z) in Al Khafji, over the border by Nuwaiseeb? (it runs all but straight there) */
export const inKhafji = (x: number, z: number): boolean => x > 34000 && x < 62000 && z > 92727 + (44128 - Math.min(x, 44128)) * 0.0124;

/** the little houses in the yards (and on the farms) */
const HUTS: readonly Style[] = [
  { name: "arched diwaniya", era: 0.4, high: "villaArch", layer: Stucco, edge: Edge.Cornice, portal: Portal.Arch, plinth: 0.5, ways: QUOINS, tones: CREAMS },
  { name: "mud diwaniya", era: 0.3, high: "villaSmall", layer: Stucco, edge: Edge.Beams, portal: Portal.Arch, ways: NONE, tones: [t("#d9c09a", "#e9dcc0", "#6b4a2f", "#b79a70"), t("#c9b08a", "#e6d8bc", "#5b3a26", "#a08a64"), t("#e6d6b8", "#c7ab82", "#7a5836", "#c0a982")] },
  { name: "glass diwaniya", era: 0.95, high: "villaGlass", layer: Panels, edge: Edge.Eaves, para: 0.5, portal: Portal.Glass, ways: NONE, tones: [t("#ddd5c6", "#4a4640", "#a98260", "#9b9283"), t("#a7a39b", "#3c3a37", "#b48357", "#6e6a63"), t("#f1eee8", "#4b4843", "#9a7350", "#8f877b")] },
  { name: "screened diwaniya", era: 0.6, high: "villaScreen", layer: Render, edge: Edge.Line, portal: Portal.Frame, plinth: 0.4, ways: FRIEZE, tones: [t("#efe4cf", "#8a5a34", "#6b4026", "#c3a987"), t("#dccab0", "#74492c", "#59371f", "#a58d6d"), t("#f4f0e7", "#5f4431", "#8c6844", "#b9ad9a")] },
  { name: "stone diwaniya", era: 0.4, high: "villa", layer: Blocks, edge: Edge.Merlons, portal: Portal.Piers, plinth: 0.5, ways: QUOINS, tones: [t("#dfd1b4", "#f4efe4", "#7d5a44", "#a99775"), t("#e6e0d3", "#f7f4ec", "#6f6a60", "#aaa292"), t("#d3b896", "#efe3cc", "#8b5c3c", "#a98d6a")] },
  { name: "tiled diwaniya", era: 0.7, high: "villaPair", layer: Render, edge: Edge.Tiles, para: 0.5, portal: Portal.Hood, ways: NONE, tones: [t("#f3ecdd", "#a5542f", "#7a3c22", "#c8a98a"), t("#ecc98f", "#9c4a2a", "#6d3a24", "#c39a5e"), t("#e9e2d4", "#8c5a34", "#6b3527", "#b3a692")] },
];

const FLATS: readonly Style[] = [
  { name: "sixties walk-up", era: 0, high: "flatsOld", layer: Render, base: ["shade", SmallTile], edge: Edge.Eaves, para: 0.7, portal: Portal.Slab, rail: Rail.Blocks, mass: M.shelves, ways: [1, 5], hues: [0, 3, 4],
    tones: [t("#e6d6b8", "#f1eadb", "#a77c50", "#b9a27a"), t("#cddbd2", "#f2f0e6", "#5f8272", "#9db0a4"), t("#e9c9b4", "#f7efe4", "#a8604a", "#c39a84"), t("#d5dbe0", "#f3f2ec", "#5c7486", "#a0abb3")] },
  { name: "seventies concrete", era: 0.1, high: "flatsSmall", layer: Concrete, base: ["shade", Render], edge: Edge.Plain, para: 1.2, portal: Portal.Slab, rail: Rail.Solid, mass: M.pilasters, ways: [2, 4], hues: [2, 4],
    tones: [t("#b9b4aa", "#9a958b", "#6d675e", "#8b867c"), t("#c9bfae", "#e6dece", "#7d6a52", "#9c907b"), t("#a9a398", "#c9c3b7", "#5d574e", "#7d776c")] },
  { name: "tiled block", era: 0.2, high: "flats", layer: SmallTile, base: ["accent", Marble], edge: Edge.Line, portal: Portal.Columns, rail: Rail.Bars, ways: [0, 6], hues: [1, 2, 4],
    tones: [t("#e8e2d2", "#f4f0e6", "#5a4334", "#b0a48e"), t("#c7d3cf", "#f0eee6", "#40605c", "#94a6a1"), t("#d2b79a", "#f1e7d8", "#6b4330", "#a78b70"), t("#c2b2a6", "#ece4da", "#4f3b38", "#93837a")] },
  { name: "stone-clad eighties", era: 0.35, high: "flatsBand", layer: Blocks, base: ["shade", Split], edge: Edge.Cornice, portal: Portal.Piers, rail: Rail.Solid, mass: M.course, ways: [3, 5], hues: [0, 3],
    tones: [t("#dfd1b4", "#f4efe4", "#7d5a44", "#a99775"), t("#e8dfce", "#f7f3ea", "#8a7a62", "#b8ad98"), t("#cfb898", "#eee3cf", "#8a5f42", "#a48d6e"), t("#d9cfc4", "#f3efe8", "#75695e", "#a59a8d")] },
  { name: "arches", era: 0.3, high: "flatsArch", side: "flatsSmall", layer: Stucco, edge: Edge.Merlons, portal: Portal.Arch, rail: Rail.Bars, mass: M.course, ways: [5, 6], tones: [t("#ecd9ba", "#f8f0e0", "#a0704a", "#c2a880"), t("#e2c3a4", "#f5e8d6", "#8f523a", "#b8957a"), t("#f0ebde", "#cdb28a", "#6f6f5c", "#c4baa4"), t("#d8c7a4", "#f1e6cc", "#7b6238", "#a8966c")] },
  { name: "nineties panels", era: 0.5, high: "flats", side: "flatsStrip", layer: Panels, base: ["accent", Panels], edge: Edge.Corners, portal: Portal.Frame, rail: Rail.Glass, ways: [4], hues: [0, 1, 2, 3, 4],
    tones: [t("#e3d9c6", "#f3eee2", "#8b6b4c", "#aa9a80"), t("#d9d6cf", "#f2f0ea", "#5c6a72", "#9c9b96"), t("#e9d3bd", "#f8f0e4", "#9c5b44", "#b99c84"), t("#cfd0c4", "#efefe6", "#66705a", "#979a8a")] },
  { name: "wide windows", era: 0.7, high: "flatsWide", side: "flatsSmall", layer: Render, base: ["accent", Split], edge: Edge.Frame, para: 0.9, portal: Portal.Frame, rail: Rail.Glass, mass: M.tower, ways: [1, 6], hues: [0, 2, 4],
    tones: [t("#f0ece2", "#4a4640", "#8a6244", "#a09684"), t("#e0d4be", "#efe8da", "#6e4f3a", "#a18f72"), t("#cfc9be", "#3e4144", "#7a8086", "#8f8a80"), t("#ead7c2", "#59483c", "#a26a4a", "#b3967c")] },
  { name: "glass and stone", era: 0.95, high: "flatsGlass", side: "flatsSlot", layer: Panels, base: ["shade", Marble], edge: Edge.Rail, para: 0.5, portal: Portal.Glass, rail: Rail.Glass, mass: M.fins | M.tower, ways: [2, 6], hues: [1, 2, 4],
    tones: [t("#dcd6ca", "#54504a", "#8f7054", "#8d877c"), t("#c1bab0", "#e9e5dc", "#5d4a3c", "#7f786e"), t("#eae7e0", "#3a4046", "#707a82", "#9a9a96"), t("#b9a78f", "#efe8da", "#4c3b2e", "#85755f")] },
  { name: "ribbons", era: 0.25, high: "flatsStrip", layer: SmallTile, base: ["trim", Render], edge: Edge.Plain, portal: Portal.Slab, rail: Rail.Solid, mass: M.shelves, ways: [5], hues: [0, 1, 2],
    tones: [t("#e9e6dc", "#c96a4a", "#8f4a34", "#b6b0a0"), t("#d6dfe2", "#f3f2ec", "#4f7488", "#9fabb0"), t("#dfd0b2", "#7f8f6a", "#5f6f4c", "#ada080")] },
  { name: "screens", era: 0.55, high: "flatsScreen", side: "flatsSmall", layer: Stucco, base: ["shade", Blocks], edge: Edge.Line, para: 1.3, portal: Portal.Arch, rail: Rail.Blocks, ways: [3, 5], hues: [0, 4],
    tones: [t("#e6d5b6", "#8a5f3c", "#6b4527", "#b79f78"), t("#efe8d9", "#6f5138", "#8f6b48", "#c0b398"), t("#d1b99a", "#e9dcc4", "#5c3c26", "#a38a69")] },
  { name: "slots", era: 0.9, high: "flatsSlot", side: "flatsSmall", layer: Panels, base: ["accent", Planks], edge: Edge.Eaves, para: 0.6, portal: Portal.Glass, rail: Rail.Glass, mass: M.tower | M.eyebrow, ways: [0, 4], hues: [0, 2, 4],
    tones: [t("#8f8a83", "#d9d5cc", "#8a5d3c", "#5f5b55"), t("#d8cfbf", "#4f4a43", "#75543b", "#958b7a"), t("#a69a8a", "#e8e1d3", "#54402f", "#776d5f"), t("#70757a", "#d5d7d6", "#9a7450", "#4d5155")] },
  { name: "sunshades", era: 0.15, high: "flatsBay", layer: Render, base: ["shade", Render], edge: Edge.Frame, para: 1, portal: Portal.Piers, rail: Rail.Solid, mass: M.grid, ways: [5], hues: [0, 1, 2, 3, 4],
    tones: [t("#ece2cb", "#c98a5a", "#9a5f38", "#bfae8c"), t("#e4e6df", "#5f8f8a", "#3f6f6a", "#a9b1a8"), t("#f0dcb4", "#f9f4e8", "#b37d34", "#c8ae78"), t("#dcd2ca", "#8a4a44", "#6a3632", "#aa9c92")] },
  { name: "brown brick", era: 0.4, high: "flatsBand", side: "flatsSmall", layer: Split, base: ["trim", Panels], edge: Edge.Line, portal: Portal.Columns, rail: Rail.Bars, ways: [2, 3], hues: [0, 3],
    tones: [t("#c39c7c", "#ead9c0", "#6b3f2a", "#a07c60"), t("#b99472", "#efe2ce", "#74492f", "#94765a"), t("#ad9079", "#e3d6c4", "#4c342a", "#8d7260"), t("#c4a684", "#f1e8d8", "#7e5636", "#9e8467")] },
  { name: "bays and hoods", era: 0.5, high: "flatsBay", side: "flatsBand", layer: Stucco, base: ["accent", Render], edge: Edge.Tiles, para: 0.7, portal: Portal.Hood, rail: Rail.Blocks, mass: M.course, ways: [1, 3], hues: [1, 3],
    tones: [t("#f0dcc0", "#a5583a", "#c79a74", "#c9ab88"), t("#f3efe4", "#9a5a3a", "#b9a88c", "#c9c0ac"), t("#e8c49c", "#8f4630", "#b98a62", "#bf9870")] },
];

const LOWS: readonly Style[] = [
  { name: "plain parade", era: 0.3, high: "civic", layer: Render, edge: Edge.Line, ways: [5], tones: [t("#e9e4da", "#f3efe6", "#8a7a62", "#a99c86"), t("#e2d6c0", "#c9835a", "#9a5f3c", "#b3a184"), t("#d5dcd8", "#f2f1ea", "#5a7a72", "#9dada6")] },
  { name: "arcade", era: 0.45, high: "civicArch", layer: Stucco, edge: Edge.Merlons, mass: M.pilasters, ways: [5], tones: [t("#e6d3ad", "#f5ecd6", "#96703f", "#bda478"), t("#e3bf9c", "#f6e9d6", "#95563a", "#b99474"), t("#f0ebdf", "#c7ad84", "#6c7a6a", "#c2b8a2")] },
  { name: "tile parade", era: 0.15, high: "villaOld", side: "none", layer: SmallTile, edge: Edge.Eaves, para: 0.7, ways: [5], tones: [t("#c9d5d2", "#efeee6", "#4c6f6b", "#93a7a3"), t("#dcc7a8", "#f3ebdc", "#8a5c3a", "#b09a78"), t("#e9e5da", "#b9503c", "#7d3428", "#b6afa0")] },
  { name: "metal and glass", era: 0.9, high: "officeFloor", side: "none", layer: Metal, edge: Edge.Plain, para: 1.4, mass: M.fins, ways: [5], hues: [0, 1, 3, 4], tones: [t("#c8ccce", "#5b6166", "#3f6f8f", "#8d9396"), t("#8a9096", "#d9dcdc", "#b0703a", "#5f656b"), t("#d9d2c4", "#6a5a48", "#8a4a34", "#a09684")] },
  { name: "stone parade", era: 0.55, high: "officeSlot", side: "civic", layer: Panels, edge: Edge.Cornice, mass: M.slab, ways: [5, 2], hues: [0, 1, 2, 3, 4], tones: [t("#ddd0b8", "#f1e9d9", "#8a6a4a", "#a89775"), t("#cfc9bf", "#efece4", "#6a6f72", "#99948a"), t("#e6d9cc", "#fbf5ec", "#a0604a", "#b9a493")] },
  { name: "old suq", era: 0.2, high: "villaSmall", layer: Stucco, edge: Edge.Beams, para: 1.1, ways: [5], tones: [t("#d9c4a0", "#efe3ca", "#6b4a2f", "#b59c74"), t("#cdb18a", "#e8d8bb", "#5b3a26", "#a88d66")] },
  { name: "white box", era: 0.95, high: "villaStrip", side: "none", layer: Panels, edge: Edge.Frame, para: 1, mass: M.eyebrow, ways: [5], tones: [t("#f1efea", "#3a3d40", "#7a7f82", "#a3a19b"), t("#e5dfd3", "#7a5238", "#4c3324", "#a1978a")] },
];

const OFFICES: readonly Style[] = [
  { name: "ribbon stone", era: 0.4, high: "office", layer: Panels, edge: Edge.Line, ways: [5, 6], hues: [0, 1, 2, 3, 4], portal: Portal.Slab, tones: [t("#e9e4da", "#f3efe6", "#8a7a62", "#a99c86"), t("#d8c9aa", "#efe6d2", "#7a5f3e", "#a3936f"), t("#c9c4bb", "#e9e6df", "#5f6468", "#928d84")] },
  { name: "ribbon metal", era: 0.6, high: "office", layer: Metal, edge: Edge.Eaves, para: 0.8, ways: [2, 5], hues: [0, 3, 4], portal: Portal.Glass, mass: M.tower, tones: [t("#b9c0c4", "#e3e6e7", "#4a5a66", "#868e93"), t("#8f979d", "#d5d9db", "#3a4a58", "#646c72"), t("#d2d0c9", "#8c3f34", "#6a2f28", "#9b9890")] },
  { name: "grid", era: 0.5, high: "officeGrid", layer: Blocks, edge: Edge.Cornice, ways: [0, 3], hues: [0, 1, 2, 4], portal: Portal.Columns, mass: M.course, tones: [t("#e2d6c0", "#f4ecdc", "#8b6b49", "#ac9c80"), t("#d9c3a4", "#f0e4ce", "#8a5a3c", "#a98f6e"), t("#eae6dc", "#cfc4ae", "#6d7470", "#b3ada0")] },
  { name: "deep squares", era: 0.05, high: "officeSquare", layer: Concrete, edge: Edge.Plain, para: 1.4, ways: [5, 6], hues: [1, 4], portal: Portal.Slab, mass: M.shelves, tones: [t("#c4bdb0", "#a39c8f", "#6c6255", "#8f887b"), t("#d8d0c1", "#b7ad9b", "#7d6a50", "#a39985"), t("#a8a49c", "#c9c5bd", "#55524c", "#7c7972")] },
  { name: "white slots", era: 0.35, high: "officeSlot", layer: Render, edge: Edge.Corners, ways: [5], hues: [1, 2, 4], portal: Portal.Arch, tones: [t("#f0ece2", "#d9d0be", "#8f8878", "#b9b3a5"), t("#e6d2ae", "#f6edda", "#94713f", "#b79f74"), t("#dfd9d2", "#f5f3ee", "#74605a", "#a8a19a")] },
  { name: "slabs and glass", era: 0.85, high: "officeFloor", side: "officeGrid", layer: Panels, edge: Edge.Rail, para: 0.6, ways: [5], hues: [0, 2, 3, 4], portal: Portal.Glass, mass: M.fins | M.shelves, tones: [t("#dcdad4", "#f1f0ec", "#5a6a74", "#9b9993"), t("#b3a896", "#ece6d9", "#6a5038", "#837a6b"), t("#e9e2d3", "#3c4348", "#8b6a4c", "#aea594")] },
  { name: "arched offices", era: 0.3, high: "officeArch", layer: Stucco, edge: Edge.Merlons, ways: [5], portal: Portal.Arch, mass: M.pilasters, tones: [t("#e9d6b2", "#f8f0de", "#966c3c", "#bda679"), t("#dfc0a0", "#f4e7d5", "#8c4f38", "#b4937a"), t("#e8e5da", "#5f8a86", "#3f6663", "#adaea2")] },
  { name: "blue glass", era: 0.75, high: "glassWide", layer: Plain, edge: Edge.Plain, para: 1.5, ways: [5], hues: [0, 3], portal: Portal.Glass, tones: [t("#7f8a96", "#c9ced3", "#5a6a7a", "#6a737c", "#c9c4bb"), t("#93a3b0", "#e3e6e8", "#456078", "#77838d", "#c9c4bb")] },
  { name: "bronze glass", era: 0.4, high: "glass", side: "officeGrid", layer: Panels, edge: Edge.Frame, para: 1.3, ways: [5], hues: [1], portal: Portal.Frame, mass: M.tower, tones: [t("#c9b79c", "#8a6a48", "#5f4630", "#97866c"), t("#b0a08a", "#6f5236", "#4a3626", "#81745f")] },
  { name: "green glass", era: 0.6, high: "glassFine", layer: Plain, edge: Edge.Eaves, para: 1, ways: [5], hues: [2, 4], portal: Portal.Glass, tones: [t("#8a9c96", "#d5dbd6", "#4f6a60", "#707f79", "#c9c4bb"), t("#9aa0a0", "#dfe1df", "#3f4a4a", "#7a8080", "#c9c4bb")] },
  { name: "sun screens", era: 0.55, high: "civicScreen", side: "officeSlot", layer: Render, base: ["shade", Marble], edge: Edge.Line, para: 1.3, ways: [5], portal: Portal.Arch, tones: [t("#e6d8bd", "#8a5f3c", "#6b4527", "#b9a47f"), t("#efece4", "#4f6f6a", "#3a5450", "#b5b3a8"), t("#d5c1aa", "#6a4028", "#8a5a3c", "#a48f78")] },
  { name: "tile and ribbons", era: 0.15, high: "flatsStrip", layer: SmallTile, edge: Edge.Eaves, para: 0.7, ways: [5], portal: Portal.Piers, mass: M.shelves, tones: [t("#d9e0de", "#f2f3ee", "#4f7480", "#a2adab"), t("#e6d3b4", "#f7efe0", "#9a6238", "#b9a480"), t("#d6cbc6", "#f1ebe7", "#74423c", "#a2968f")] },
];

const TOWERS: readonly Style[] = [
  { name: "mirror", era: 0.8, high: "glass", layer: Plain, edge: Edge.Plain, ways: [5], hues: [0, 3], portal: Portal.Glass, tones: [t("#8f9aa3", "#c9ced3", "#56636e", "#6f7a83"), t("#7f8a90", "#d9dddf", "#44515a", "#626c72")] },
  { name: "wide panes", era: 0.9, high: "glassWide", layer: Plain, edge: Edge.Frame, ways: [5], hues: [0, 2, 3, 4], portal: Portal.Frame, mass: M.fins, tones: [t("#6b757d", "#c5cbd0", "#3f4a54", "#525b62"), t("#a4adb3", "#eceeef", "#5f6f7a", "#7f888e"), t("#59636a", "#b9a98c", "#3a4248", "#444c52")] },
  { name: "fine grid", era: 0.6, high: "glassFine", layer: Panels, edge: Edge.Eaves, ways: [5], hues: [1, 2, 4], portal: Portal.Slab, tones: [t("#d0c6b4", "#efe8da", "#6f5a40", "#9a907d"), t("#99a09f", "#dfe3e1", "#4c5a56", "#747b79")] },
  { name: "stone tower", era: 0.45, high: "officeSlot", layer: Panels, edge: Edge.Corners, ways: [2, 5], hues: [1, 2, 4], portal: Portal.Columns, mass: M.tower, tones: [t("#d9cbb0", "#efe7d6", "#7a5f42", "#a2957a"), t("#c5bdb2", "#ebe7e0", "#5f5a54", "#8f887e")] },
  { name: "floors of glass", era: 0.85, high: "officeFloor", layer: Panels, edge: Edge.Rail, para: 0.8, ways: [5], hues: [0, 2, 3], portal: Portal.Glass, mass: M.shelves, tones: [t("#e6e4de", "#f5f4f0", "#5c6a74", "#a3a19b"), t("#b8b0a2", "#e3ddd0", "#5a4a3a", "#857e72")] },
  { name: "deep grid tower", era: 0.2, high: "officeSquare", layer: Concrete, edge: Edge.Plain, para: 2, ways: [5], hues: [1, 4], portal: Portal.Piers, tones: [t("#cfc7b8", "#a79f90", "#6a5f50", "#968f81"), t("#e3ddcf", "#bfb5a2", "#80705a", "#aaa292")] },
];

const CIVICS: readonly Style[] = [
  { name: "ministry", era: 0.3, high: "civicTall", layer: Panels, edge: Edge.Cornice, para: 1.3, portal: Portal.Giant, mass: M.pilasters, plinth: 0.8, ways: [5], tones: [t("#e6dcc4", "#f5efe0", "#8a6e48", "#b3a483"), t("#dcd6cb", "#f2efe8", "#6a675f", "#a39d92")] },
  { name: "ministry with arches", era: 0.45, high: "civicArch", layer: Blocks, edge: Edge.Merlons, portal: Portal.Arch, plinth: 0.7, ways: [5], tones: [t("#e3cfa6", "#f3e8cf", "#8c6638", "#b79f74"), t("#ece6d8", "#cbb48c", "#5f7a72", "#b9b19e"), t("#dcbd9c", "#f3e6d2", "#8f553a", "#b2947a")] },
  { name: "screened ministry", era: 0.6, high: "civicScreen", layer: Marble, edge: Edge.Line, para: 1.4, portal: Portal.Frame, plinth: 0.5, ways: [5], tones: [t("#e9e2d2", "#8a6a48", "#6a4a30", "#b8ae99"), t("#d6d2ca", "#566a70", "#3f5258", "#a09c94")] },
  { name: "ministry of glass", era: 0.9, high: "officeFloor", side: "civicTall", layer: Panels, edge: Edge.Eaves, portal: Portal.Glass, mass: M.fins, ways: [5], hues: [0, 2, 3], tones: [t("#e4e0d6", "#54606a", "#7a6a54", "#a5a094"), t("#cbbfa8", "#efe8d8", "#6b5238", "#96896f")] },
  { name: "plain office", era: 0.15, high: "civic", layer: Render, edge: Edge.Plain, portal: Portal.Slab, mass: M.shelves, plinth: 0.5, ways: [5], tones: [t("#e9e4da", "#efe9dc", "#8a7a62", "#a99c86"), t("#d9e0da", "#f1f2ec", "#567a66", "#a2ada4"), t("#e8d8c0", "#f7f0e2", "#a06a42", "#bba888")] },
];

const HOSPITALS: readonly Style[] = [
  { name: "white hospital", era: 0.5, high: "office", layer: Panels, edge: Edge.Line, portal: Portal.Slab, mass: M.shelves, ways: [5], hues: [0, 2], tones: [t("#f1f0ea", "#2f8f8a", "#2f6f8f", "#b9bcb8"), t("#e9e7df", "#3b7fa8", "#2f5f8a", "#b0b0aa")] },
  { name: "old clinic", era: 0.1, high: "civic", layer: Render, edge: Edge.Eaves, para: 0.7, portal: Portal.Piers, plinth: 0.6, ways: [5], tones: [t("#e6ddc8", "#4f8a6a", "#3f7058", "#b8ab8e"), t("#dfe5e2", "#f4f4ee", "#4a7f8a", "#a6b0ac")] },
  { name: "stone clinic", era: 0.7, high: "officeGrid", side: "officeSlot", layer: Panels, base: ["shade", Split], edge: Edge.Rail, para: 0.6, portal: Portal.Glass, mass: M.tower, ways: [0, 5], hues: [0, 1, 2], tones: [t("#e9dfcc", "#3f8f86", "#7a6a50", "#b0a286"), t("#dcd9d2", "#8a3f4a", "#5f6a70", "#a19e96")] },
  { name: "ward block", era: 0.35, high: "schoolSmall", layer: SmallTile, edge: Edge.Plain, para: 1.3, portal: Portal.Frame, mass: M.pilasters, ways: [2, 5], hues: [1, 2], tones: [t("#e3e6e0", "#5f8f9a", "#3f6f7a", "#a9b0ab"), t("#ead9c4", "#f6efe2", "#8f5f48", "#b9a48c")] },
];

const SCHOOLS: readonly Style[] = [
  { name: "government school", era: 0.2, high: "school", layer: Render, edge: Edge.Line, portal: Portal.Slab, mass: M.shelves, plinth: 0.6, ways: [1, 4], hues: [0, 3, 4], tones: [t("#e2d6b8", "#8f4a34", "#8f4a34", "#b3a27c"), t("#d9c9a6", "#3b6b8a", "#3b6b8a", "#a8966e"), t("#e8dcc4", "#efe9dc", "#5a7a4a", "#b8aa8c")] },
  { name: "arched school", era: 0.4, high: "schoolArch", layer: Stucco, edge: Edge.Merlons, portal: Portal.Arch, plinth: 0.7, ways: [5], tones: [t("#ecdcb8", "#3f7a62", "#3f7a62", "#c0ab80"), t("#e6c8a4", "#f6ead4", "#8f5236", "#b8977a")] },
  { name: "tall-windowed school", era: 0.1, high: "schoolSmall", layer: Render, edge: Edge.Eaves, para: 0.7, portal: Portal.Piers, mass: M.grid, plinth: 0.8, ways: [2, 5], hues: [0, 3], tones: [t("#dfe3d6", "#4f7f8a", "#4f7f8a", "#a8b09f"), t("#efe0be", "#c9743c", "#a3562a", "#c4ae80"), t("#e9e2d8", "#7a3f4a", "#7a3f4a", "#b5aa9d")] },
  { name: "new school", era: 0.85, high: "officeSlot", side: "school", layer: Panels, edge: Edge.Frame, portal: Portal.Frame, mass: M.tower, ways: [0, 5], hues: [0, 1, 2, 3], tones: [t("#ebe6da", "#d98a2c", "#c2701c", "#b0a892"), t("#dcd8d0", "#2f8f7a", "#23705f", "#a29d94"), t("#e4d6c0", "#3f5f9a", "#34508a", "#ab9a7e")] },
];

const MALLS: readonly Style[] = [
  { name: "stone mall", era: 0.6, high: "office", low: "officeFloor", layer: Panels, edge: Edge.Cornice, portal: Portal.Giant, mass: M.pilasters, ways: [5], hues: [0, 1], tones: [t("#e3d5b8", "#f3ead6", "#8a6540", "#b09c78"), t("#d9cfc2", "#f0eae0", "#6f5f50", "#a3998b")] },
  { name: "glass mall", era: 0.9, high: "glassWide", layer: Plain, edge: Edge.Eaves, portal: Portal.Glass, mass: M.fins, ways: [5], hues: [0, 2, 3], tones: [t("#8a959c", "#dfe2e3", "#4f5f6a", "#6a747a", "#c9c4bb"), t("#a5a096", "#efece4", "#6a5a48", "#7f7a70", "#c9c4bb")] },
  { name: "white mall", era: 0.75, high: "none", low: "officeFloor", layer: Metal, edge: Edge.Plain, para: 1.8, portal: Portal.Frame, mass: M.slab, ways: [5], tones: [t("#ecebe6", "#c0392b", "#8a2a20", "#b0aea6"), t("#dcd3c4", "#2f6f6a", "#24544f", "#a39a8a")] },
];

/** a mosque's colours: its walls, its trim, its dome (`accent`), its foot */
const MOSQUES: readonly Style[] = [
  { name: "green dome", era: 0.3, high: "mosque", layer: Blocks, edge: Edge.Cornice, portal: Portal.Arch, plinth: 0.7, ways: [5], tones: [t("#f1ece0", "#3f8a63", "#3f8a63", "#c9bfa8"), t("#e9dcc0", "#2f7a56", "#2f7a56", "#bda986")] },
  { name: "turquoise dome", era: 0.4, high: "mosqueSlim", layer: Panels, edge: Edge.Merlons, portal: Portal.Arch, plinth: 0.6, ways: [5], tones: [t("#e3d2ae", "#3aa6a0", "#3aa6a0", "#b59f76"), t("#efe8da", "#2f8fa0", "#2f8fa0", "#c2b89f")] },
  { name: "white dome", era: 0.5, high: "mosqueWide", layer: Render, edge: Edge.Corners, portal: Portal.Piers, plinth: 0.5, ways: [5], tones: [t("#efe6d2", "#cdbb96", "#f4efe2", "#c3b594"), t("#f4f2ea", "#c9c2b2", "#e9e4d8", "#c6c0b2")] },
  { name: "gold dome", era: 0.6, high: "mosque", side: "mosqueSlim", layer: Marble, edge: Edge.Gable, portal: Portal.Giant, plinth: 0.8, ways: [5], tones: [t("#e9e1cf", "#2f6f8f", "#c9a54a", "#b8ac92"), t("#f3eee2", "#a8854a", "#b8913c", "#c9bda2")] },
  { name: "modern mosque", era: 0.95, high: "mosqueGrid", layer: Concrete, edge: Edge.Eaves, para: 0.8, portal: Portal.Frame, plinth: 0, ways: [5], tones: [t("#dcd6cb", "#6f6a62", "#8f8a82", "#a09a8f"), t("#efece5", "#8a6a48", "#b9b4aa", "#b5b0a6")] },
  { name: "mud mosque", era: 0, high: "villaSmall", layer: Stucco, edge: Edge.Beams, para: 1.1, portal: Portal.Arch, plinth: 0, ways: [5], tones: [t("#d6bd94", "#ebdcbc", "#e6d6b4", "#b0966c"), t("#cbb08a", "#e3d0ac", "#dcc8a0", "#a48a64")] },
];

const SHEDS: readonly Style[] = [
  { name: "corrugated", era: 0.4, high: "none", layer: Metal, edge: Edge.Plain, ways: [0, 5], tones: [t("#c8ccce", "#9a958c", "#2f5d8a", "#8a8e90"), t("#a9b9c4", "#d9dcdc", "#4a4e52", "#7a8790"), t("#9fb0a6", "#e0e2dc", "#2f6a4a", "#75837a"), t("#d6c7a8", "#8f8468", "#8a4a2a", "#a3946f")] },
  { name: "pitched edge", era: 0.6, high: "none", layer: Metal, edge: Edge.Eaves, para: 0.35, ways: [1, 6], tones: [t("#dfe0da", "#2f5d8a", "#2f5d8a", "#9d9f9a"), t("#cfd0c6", "#a8322a", "#a8322a", "#93948b"), t("#8f9aa2", "#e6c34a", "#c79a2a", "#666f76")] },
  { name: "concrete frame", era: 0.1, high: "none", layer: Concrete, edge: Edge.Line, mass: M.pilasters, ways: [2, 5], tones: [t("#c4beb1", "#9a9488", "#4a4e52", "#8d877b"), t("#b3aea4", "#d5d0c5", "#5a3b26", "#7f7a70")] },
  { name: "block and render", era: 0.2, high: "none", layer: Render, edge: Edge.Corners, mass: M.pilasters, ways: [3, 6], tones: [t("#e3dccb", "#b9b19c", "#3a5a4a", "#a9a08a"), t("#dbc6a2", "#efe4cc", "#6a4a30", "#a58f68"), t("#d0d6d2", "#efefe8", "#3f5f7a", "#959e98")] },
  { name: "high parapet", era: 0.7, high: "none", layer: Panels, edge: Edge.Gable, para: 1.3, mass: M.eyebrow, ways: [5, 6], tones: [t("#d9d6cd", "#3a3d40", "#2a2c2e", "#98958c"), t("#c9b79a", "#efe5d0", "#7a4a2c", "#94835f")] },
  { name: "pitched roof", era: 0.5, high: "none", layer: Metal, edge: Edge.Ridge, para: 0.2, ways: [0, 5], tones: [t("#d9d8d0", "#8f8d86", "#8a3f34", "#98968e"), t("#b9c4c8", "#e0e2e0", "#3f6480", "#7f898d"), t("#cfc3a6", "#8f8468", "#6f7f6a", "#93886d"), t("#e2dccb", "#a9a08a", "#5b6469", "#a29a86")] },
  { name: "lantern roof", era: 0.25, high: "none", layer: Blocks, edge: Edge.Lantern, mass: M.pilasters, ways: [1, 5], tones: [t("#d3c4a3", "#efe6d0", "#7a8084", "#968a6e"), t("#c4c2ba", "#9c9a92", "#4f6f63", "#87857d"), t("#d8b896", "#f0e4d0", "#8a5a42", "#9c8266")] },
  { name: "saw teeth", era: 0.15, high: "none", layer: Render, edge: Edge.Teeth, para: 0.25, ways: [2, 6], tones: [t("#e6e2d6", "#b5b0a2", "#7f8a90", "#a5a196"), t("#d0b48c", "#efe2c6", "#94725a", "#927d5f"), t("#bcc8c2", "#e6eae4", "#5f7a70", "#838d87")] },
  { name: "banded sheeting", era: 0.8, high: "none", layer: Metal, edge: Edge.Plain, mass: M.band, ways: [0, 6], tones: [t("#e6e7e3", "#a9acac", "#2f6a8f", "#a1a3a0"), t("#dedfd8", "#8f9290", "#b5502e", "#9b9c96"), t("#aeb4b6", "#d8dad8", "#d9a53a", "#7a8082"), t("#e3ddcd", "#a39c8a", "#3f7a54", "#a09a8b")] },
  { name: "painted blockwork", era: 0.3, high: "none", layer: Blocks, edge: Edge.Cornice, para: 0.8, ways: [3, 4], tones: [t("#b9745a", "#e8d9c0", "#5a3b2c", "#80503e"), t("#8fa6a0", "#e6eae4", "#3f5a56", "#637370"), t("#d9b56a", "#f2e8d0", "#6a5230", "#977e4a")] },
  { name: "smooth panels", era: 0.95, high: "none", layer: Panels, edge: Edge.Line, para: 0.9, mass: M.band, ways: [5, 6], tones: [t("#e9e9e6", "#3a3d40", "#3a4650", "#a3a3a1"), t("#5f686d", "#c9cdce", "#c98a3a", "#42494c"), t("#d5cdbf", "#6b5f50", "#7a2f38", "#958f85")] },
];

const COOPS: readonly Style[] = [
  { name: "co-op", era: 0.4, high: "civic", side: "civic", layer: Panels, edge: Edge.Plain, ways: [5], tones: [t("#ece6d8", "#2f8f52", "#1f7a3e", "#b5ac98", "#d8d0bf"), t("#e2d3b4", "#2f8f52", "#1f6a4a", "#aa9a74", "#d8d0bf")] },
  { name: "tiled co-op", era: 0.15, high: "schoolSmall", side: "civic", layer: SmallTile, edge: Edge.Eaves, para: 0.8, mass: M.shelves, ways: [5], tones: [t("#dbe2da", "#2f7f8f", "#1f6a7a", "#a3aea2", "#d8d0bf"), t("#e6d9c2", "#b5562a", "#8f3f1c", "#b3a384", "#d8d0bf")] },
  { name: "arched co-op", era: 0.5, high: "civicArch", side: "civic", layer: Stucco, edge: Edge.Merlons, ways: [5], tones: [t("#e9d4aa", "#3f8a63", "#2f6f4f", "#bca272", "#d8d0bf"), t("#f0e9db", "#2f5f9a", "#24508a", "#beb49d", "#d8d0bf")] },
  { name: "new co-op", era: 0.9, high: "officeFloor", side: "officeSlot", layer: Metal, edge: Edge.Frame, mass: M.fins, ways: [5], tones: [t("#e3e4e0", "#4f9a3a", "#3f8a2a", "#a3a5a0", "#d8d0bf"), t("#b8b6ae", "#e2702a", "#c2561c", "#7f7d76", "#d8d0bf")] },
];

const KIOSKS: readonly Style[] = [
  { name: "plain shop", era: 0.3, high: "none", layer: Render, edge: Edge.Line, ways: [5], tones: [t("#ece6d8", "#c8322b", "#a8231c", "#b5ac98"), t("#e2d6c0", "#1f7a3e", "#17604f", "#ab9d82"), t("#cfe0dc", "#f4f4ee", "#2f7f8f", "#9aaeaa")] },
  { name: "tiled shop", era: 0.1, high: "none", layer: SmallTile, edge: Edge.Eaves, para: 0.45, ways: [5], tones: [t("#f1ece0", "#2560a8", "#1f4f8a", "#bdb6a4"), t("#d9c3a0", "#8a4a2c", "#6d3a22", "#a8906a")] },
  { name: "stone shop", era: 0.6, high: "none", layer: Panels, base: ["shade", Split], edge: Edge.Gable, ways: [5], tones: [t("#d9d0bf", "#4a4640", "#8a6244", "#988d78"), t("#c9c4bb", "#8a2f28", "#5f2018", "#8b867c")] },
  { name: "old shop", era: 0, high: "none", layer: Stucco, edge: Edge.Beams, ways: [5], tones: [t("#d6bf98", "#ebdcc0", "#5b3a26", "#af9870"), t("#cfae84", "#e6d4b4", "#6b4a2f", "#a58a60")] },
  { name: "canopied shop", era: 0.8, high: "none", layer: Metal, edge: Edge.Tiles, para: 0.4, ways: [5], tones: [t("#dfe0da", "#2f8f52", "#1f6a3a", "#a5a6a0"), t("#e6dccb", "#a5542f", "#7a3c22", "#b0a48e")] },
];

/** what's built alike: a family of kinds and the styles there are for it */
export function stylesFor(b: Pick<RealBuilding, "kind" | "levels"> & { ring?: RealBuilding["ring"] }): readonly Style[] {
  switch (b.kind) {
    case "villa": { const p = b.ring?.[0]; return !p ? VILLAS : inBasra(p[0], p[1]) ? BASRA : inKhafji(p[0], p[1]) ? KHAFJI : VILLAS; }
    case "diwaniya": case "farm": return HUTS;
    case "apartment": return FLATS;
    case "commercial": return b.levels < 3 ? LOWS : OFFICES;
    case "tower": return TOWERS;
    case "hospital": return HOSPITALS;
    case "mall": return MALLS;
    case "school": return SCHOOLS;
    case "mosque": return MOSQUES;
    case "warehouse": case "hangar": case "shed": case "workshop": return SHEDS;
    case "coop": return COOPS;
    case "baqala": return KIOSKS;
    default: return CIVICS;
  }
}
export const ALL_STYLES = { VILLAS, BASRA, KHAFJI, HUTS, FLATS, LOWS, OFFICES, TOWERS, CIVICS, HOSPITALS, SCHOOLS, MALLS, MOSQUES, SHEDS, COOPS, KIOSKS } as const;

/** what a building's been given: its style, its colours, its number for the shader (0 … 255), and one no neighbour has, for its signs */
/** `name`: for a building that's one shop (a baqala, a co-op): which of its trade's names (signFor), the one least used by its like for some streets round;
 *  `names`: the same for the shops in a row along its front, by bay (a block of flats, a commercial one; no more than SHOP_BAYS of them) */
export interface Cast { style: Style; tone: Tone; seed: number; nth: number; name: number; names?: Uint8Array }
const SHOP_BAYS = 20;

/** the shader's numbers, by how they dress a wall and in which tint (material.ts `way` and `hue`) */
const SEEDS: number[][] = Array.from({ length: 35 }, () => []);
for (let q = 0; q < 256; q++) SEEDS[(q * 5 % 7) * 5 + q % 5]!.push(q);
const ALL_HUES = [0, 1, 2, 3, 4] as const;
const seedOf = (way: number, hue: number, n: number): number => { const l = SEEDS[way * 5 + hue]!; return l[n % l.length]!; };

/** a building's cast by itself, nobody round it known */
export function castAlone(b: RealBuilding): Cast {
  const r = rng(b.seed * 48271 + 11), l = stylesFor(b), style = l[Math.floor(r() * l.length)]!, tone = style.tones[Math.floor(r() * style.tones.length)]!, H = style.hues ?? ALL_HUES;
  return { style, tone, seed: seedOf(style.ways[Math.floor(r() * style.ways.length)]!, H[Math.floor(r() * H.length)]!, Math.floor(r() * 8)), nth: b.seed % 24, name: b.seed };
}

const rgbOf = (c: string): [number, number, number] => { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
/** each wall colour's number, and how alike every two of them look: 1 the same … 0 nothing alike */
const BODY = new Map<string, number>(), STYLE = new Map<Style, number>();
for (const l of Object.values(ALL_STYLES)) for (const s of l as readonly Style[]) { if (!STYLE.has(s)) STYLE.set(s, STYLE.size); for (const o of s.tones) if (!BODY.has(o.body)) BODY.set(o.body, BODY.size); }
let ALIKE: Float32Array | null = null;
function alikes(): Float32Array {
  const c = [...BODY.keys()].map(rgbOf), n = c.length, m = new Float32Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const p = c[i]!, q = c[j]!; m[i * n + j] = i === j ? 1 : Math.max(0, 0.8 - Math.hypot((p[0] - q[0]) * 0.8, p[1] - q[1], (p[2] - q[2]) * 0.7) / 45); }
  return m;
}
/** would it have shops along its ground floor, if there's a street before it: most commercial blocks that the map doesn't say it of (it does of some: FLAG.SHOPS) */
export const mightTrade = (b: RealBuilding): boolean => b.kind === "commercial" && (b.levels < 3 || (b.seed >>> 3) % 10 < 7);

/** how far off a building still counts as one you'd see with it, m between their walls */
const SEEN = 95;
const CELL = 64;
/** a tile's side, and how near its edge a building may have neighbours it isn't told of, m */
const TILE = 1000, EDGE = 45;
/** how many kinds of household houses go round (homes.ts HOUSES) */
const HOUSEHOLDS = 11;
/** how old a quarter is, 0 … 1 (smooth, a patch every half a kilometre or so) */
function eraAt(x: number, z: number): number {
  const h = (i: number, j: number): number => { let q = Math.imul(i, 374761393) ^ Math.imul(j, 668265263); q = Math.imul(q ^ (q >>> 13), 1274126177); return ((q ^ (q >>> 16)) >>> 0) / 4294967296; };
  const u = x / 520, v = z / 520, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b);
  return (h(i, j) * (1 - s) + h(i + 1, j) * s) * (1 - q) + (h(i, j + 1) * (1 - s) + h(i + 1, j + 1) * s) * q;
}

const DONE = new WeakMap<object, Cast[]>();
/** every building's cast in a tile (their records' own coordinates: the world's) */
export function castTile(buildings: readonly RealBuilding[]): Cast[] {
  const had = DONE.get(buildings);
  if (had) return had;
  interface At { x: number; z: number; r: number; style: Style; is: number; body: number; seed: number; nth: number }
  interface Name { x: number; z: number; name: number }
  const cells = new Map<number, At[]>(), out: Cast[] = [], nS = STYLE.size, nB = BODY.size, near2 = ALIKE ??= alikes();
  // what's round a building, added up: how much of each style, wall colour and number is seen from it, and which stand right beside it
  const wS = new Float64Array(nS), wB = new Float64Array(nB), wN = new Float64Array(256), wM = new Float64Array(35), wT = new Float64Array(24), wK = new Float64Array(HOUSEHOLDS), nearS = new Float64Array(nS), nearB = new Float64Array(nB), styles: Style[] = [];
  // the shops' names so far, by trade and by squares of a hundred and fifty metres
  const named = new Map<ShopType, Map<number, Name[]>>();
  const NC = 150;
  /** the name fewest of its trade have for 450 m round (the nearer, the more it counts), its own choice (`from`) among those; `own`: the ones its own building has */
  const nameFor = (kind: ShopType, x: number, z: number, from: number, own: Set<number>): number => {
    const N = signCount(kind), used = new Float64Array(N), sq = named.get(kind) ?? named.set(kind, new Map()).get(kind)!, i0 = Math.floor(x / NC), j0 = Math.floor(z / NC);
    for (let i = i0 - 3; i <= i0 + 3; i++) for (let j = j0 - 3; j <= j0 + 3; j++) for (const o of sq.get(i * 100003 + j) ?? []) { const d = Math.sqrt((o.x - x) ** 2 + (o.z - z) ** 2); if (d < 450) used[o.name]! += 1 / (1 + (d / 90) ** 2); }
    let least = Infinity, at = 0;
    for (let k = 0; k < N; k++) { const n = (from + k) % N, v = used[n]! + (own.has(n) ? 9 : 0); if (v < least - 1e-9) { least = v; at = n; } }
    own.add(at);
    (sq.get(i0 * 100003 + j0) ?? sq.set(i0 * 100003 + j0, []).get(i0 * 100003 + j0)!).push({ x, z, name: at });
    return at;
  };
  for (const b of buildings) {
    const ring = b.ring as readonly P2[];
    if (ring.length < 3) { out.push(castAlone(b)); continue; }
    const q = minRect(ring as P2[]), R = Math.sqrt(q.a * q.b), r = rng(b.seed * 48271 + 11), l = stylesFor(b), era = eraAt(q.x, q.z);
    const i0 = Math.floor(q.x / CELL), j0 = Math.floor(q.z / CELL);
    wS.fill(0); wB.fill(0); wN.fill(0); wM.fill(0); wT.fill(0); wK.fill(0); nearS.fill(0); nearB.fill(0); styles.length = 0;
    for (let i = i0 - 2; i <= i0 + 2; i++) for (let j = j0 - 2; j <= j0 + 2; j++) for (const o of cells.get(i * 100003 + j) ?? []) {
      const d = Math.max(3, Math.sqrt((o.x - q.x) ** 2 + (o.z - q.z) ** 2) - o.r - R);
      if (d >= SEEN) continue;
      const w = 1 / (1 + (d / 14) ** 2);
      if (!wS[o.is]) styles.push(o.style);
      wS[o.is]! += w; wB[o.body]! += w; wN[o.seed]! += w; wM[o.seed % 35]! += w; wT[o.nth]! += w; wK[o.nth % HOUSEHOLDS]! += w;
      if (d < 22) { nearS[o.is]! += 1; nearB[o.body]! += 1; }
    }
    // (close to the edge of its tile, where what's across it isn't known: the odd ones of its list on one side of the edge, the even ones on the other)
    const ti = Math.floor(q.x / TILE), tj = Math.floor(q.z / TILE), ex = q.x - ti * TILE, ez = q.z - tj * TILE, side = (ti + tj) & 1, edgy = Math.max(0, 1 - Math.min(ex, ez, TILE - ex, TILE - ez) / EDGE);
    // the style least seen round it, of its own time if there's a choice
    let style = l[0]!, best = Infinity;
    for (let k = 0; k < l.length; k++) {
      const s = l[k]!, n = STYLE.get(s)!;
      let v = r() * 0.12 + Math.abs(s.era - era) * 0.22 + wS[n]! * 3 + nearS[n]! * 4 + ((k & 1) !== side ? edgy : 0);
      for (const o of styles) if (o !== s && (o.high === s.high || o.edge === s.edge)) v += wS[STYLE.get(o)!]! * 0.35;
      if (v < best) { best = v; style = s; }
    }
    let tone = style.tones[0]!;
    best = Infinity;
    for (const s of style.tones) {
      const n = BODY.get(s.body)!;
      let v = r() * 0.1 + nearB[n]! * 4 + (wB[n] ? 0.6 : 0);
      for (let k = 0; k < nB; k++) if (wB[k]) v += wB[k]! * near2[n * nB + k]! * 2;
      if (v < best) { best = v; tone = s; }
    }
    // (the way it's dressed, its shutters', shops' and curtains' number: none that's just been used beside it)
    let seed = 0;
    best = Infinity;
    const H = style.hues ?? ALL_HUES;
    for (let k = 0; k < 6; k++) { const s = seedOf(style.ways[Math.floor(r() * style.ways.length)]!, H[Math.floor(r() * H.length)]!, Math.floor(r() * 8)), v = wN[s]! * 5 + wM[s % 35]!; if (v < best) { best = v; seed = s; } }
    // (its own number: none's that's seen from it, nor one that would put the same kind of household next door: homes.ts goes round eleven of them)
    let nth = 0;
    const off = Math.floor(r() * 24);
    best = Infinity;
    for (let k = 0; k < 24; k++) { const n = (off + k) % 24, v = (wT[n] ? 1 : 0) + wT[n]! + wK[n % HOUSEHOLDS]! * 2; if (v < best - 1e-9) { best = v; nth = n; } }
    // (its shop's name, or the names along its row: as many bays as its longer side could hold)
    let name = b.seed, names: Uint8Array | undefined;
    if (b.kind === "baqala" || b.kind === "coop") name = nameFor(b.kind, q.x, q.z, b.seed, new Set());
    else if ((b.kind === "apartment" || b.kind === "commercial") && ((b.flags & FLAG.SHOPS) !== 0 || mightTrade(b))) {
      const own = new Map<ShopType, Set<number>>();
      names = Uint8Array.from({ length: Math.min(SHOP_BAYS, Math.ceil(Math.max(q.a, q.b) / 4.4) + 1) }, (_, i) => { const kind: ShopType = SHOP_MIX[shopMixAt(seed, i)]!; return nameFor(kind, q.x, q.z, b.seed + i * 7, own.get(kind) ?? own.set(kind, new Set()).get(kind)!); });
    }
    out.push({ style, tone, seed, nth, name, names });
    (cells.get(i0 * 100003 + j0) ?? cells.set(i0 * 100003 + j0, []).get(i0 * 100003 + j0)!).push({ x: q.x, z: q.z, r: R, style, is: STYLE.get(style)!, body: BODY.get(tone.body)!, seed, nth });
  }
  DONE.set(buildings, out);
  return out;
}

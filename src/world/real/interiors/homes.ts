/**
 * Who lives where in real-size Kuwait, and what that makes of their rooms: a family's old diwaniya house, a
 * gilt salon, a bare modern flat, a bachelor's, a room eight labourers share… Each has its own floors, walls,
 * ceilings, lamps, cloths and timbers to choose from, its own makes of furniture (items.ts, pieces.ts) and
 * ways of setting them out (furnish.ts). Which one a home is goes by its building and its floor, so that the
 * flats of one block, and the houses of one street, are different people's; the same every time you come.
 */
import { rng } from "../blocks/mesh";
import type { Plan } from "../blocks/plan";
import { Layer as T } from "../blocks/textures";
import { SHOWS, type Palette } from "./items";
import { mat, Pat, pic, type Mat } from "./mesher";

export type Who = "heritage" | "salon" | "modern" | "family" | "bachelor" | "labourers" | "oldflat" | "green" | "scholar" | "hotel" | "coast" | "bride" | "student" | "plain";

/** how a room's ceiling is made */
export const enum Ceil { Plain, Crown, Cove, Beams, Slats, Rose }
export type LampKind = "disc" | "panel" | "chandelier" | "bulb" | "highbay" | "spots" | "ring" | "lantern" | "globe" | "tube" | "fan" | "cluster" | "track";
/** how the best room's set out: a sofa before the television; two in a corner; two across a table; seats round three walls; cushions on the floor; chairs in a ring; a sofa out in the room */
export type Setting = "facing" | "corner" | "across" | "round" | "floor" | "chairs" | "island";

/** a home's own colours and floors, the same in every room of it */
export interface Home {
  seed: number; who: Who; pal: Palette;
  /** its walls (a room or two in the second), its best room's paper, the wall that stands out */
  wall: Mat; wall2: Mat; paper: Mat; accent: Mat;
  /** its hall's and best rooms' floor, its bedrooms', its kitchen's, the band let into them */
  floor: Mat; soft: Mat; hard: Mat; band: Mat;
  /** its bathrooms: their tiles, how high, their floor */
  tile: Mat; tiled: number; wet: Mat;
  ceil: Mat; best: Ceil; rest: Ceil;
  /** its lamps: over the best room, over the others */
  lamp: LampKind; lamp2: LampKind;
  settings: readonly Setting[];
  /** its carpets: what they're of */
  rug: Mat; rugs: Mat; round: boolean;
  /** how its hall's walls are done: one that stands out, across from the door or beside it (0, 1); painted to the waist in that colour; papered round; plain, the paper on one (4) */
  dress: number;
  /** panels on its walls; how many plants, toys, books there are about (0 … 3) */
  panelled: boolean; plants: number; toys: number; books: number;
  /** what hangs on its walls (furnish.ts) */
  hang: readonly Hang[];
}
export type Hang = "picture" | "abstract" | "gallery" | "sadu" | "plates" | "shelf" | "star" | "mirror" | "drawings" | "oud" | "swords" | "stripes" | "hangers" | "calendar" | "sun";

const P = (c: string, g = 0.1, p: Pat = Pat.None): Mat => mat(c, T.Plain, g, 0, p), wash = (c: string): Mat => mat(c, T.Stucco), woven = (c: string, p: Pat = Pat.None): Mat => mat(c, T.Weave, 0, 0, p), stone = (c: string, p: Pat = Pat.None): Mat => (p ? P(c, 0.72, p) : mat(c, T.Marble, 0.72)), planks = (c: string): Mat => mat(c, T.Planks, 0.3), parquet = (c: string): Mat => P(c, 0.35, Pat.Herringbone), carpet = (c: string): Mat => woven(c);
const GILT = P("#c9a24a", 0.85), BRASS = P("#a98a4c", 0.6), STEEL = P("#33363a", 0.4), CHROME = P("#c4c8cb", 0.9);
/** a layer drawn in its own colours, tinted */
const tinted = (c: string, l: T): Mat => mat("#" + [1, 3, 5].map(q => Math.round(parseInt(c.slice(q, q + 2), 16) * 0.863).toString(16).padStart(2, "0")).join(""), l);
const OWN_RUG = pic(T.Rug), SADU = pic(T.Sadu), dyed = (p: Pat): Mat => ({ ...OWN_RUG, pat: p }), BLUE = dyed(Pat.Blue), GREEN = dyed(Pat.Green), TEAL = dyed(Pat.Teal), SAND = dyed(Pat.Sand), rugOf = (c: string): Mat => tinted(c, T.Rug);

/** an office's, a shop's, a school's hung ceiling */
export const HUNG = mat("#efeee9", T.Plain, 0, 0, Pat.CeilingTile);

/** what each kind of household picks from */
interface Taste {
  wood: string[]; cloth: string[]; cloth2: string[]; pillow: string[]; curtain: string[]; silk: string[]; stone: string[]; trim: Mat;
  sofa: number[]; coffee: number[]; tv: number[]; bed: number[]; robe: number[]; seat: number[]; kit: number[]; face: Mat[]; splash: Mat[]; vanity: number[];
  wall: string[]; paper: Mat[]; accent: Mat[]; floor: Mat[]; soft: Mat[]; hard: Mat[]; tile: Mat[]; tiled: number[]; wet: Mat[];
  ceil?: string; best: Ceil[]; rest: Ceil[]; lamp: LampKind[]; lamp2: LampKind[]; settings: Setting[]; rug: Mat[]; rugs: Mat[]; round?: number; panelled?: number; plants: number; toys?: number; books: number; hang: Hang[];
}
const SPLASH = [mat("#e9e6de", T.WallTile, 0.6), P("#dfe6e2", 0.6, Pat.Brick), P("#d8cbb0", 0.4, Pat.Encaustic), P("#b9c9c4", 0.5, Pat.Mosaic), stone("#e6e0d4", Pat.Slab), P("#c9d6da", 0.5, Pat.Hex)];
const WET = [mat("#cfd6d4", T.FloorTile, 0.5), P("#c9c4b8", 0.5, Pat.Terrazzo), P("#b8bdbb", 0.4, Pat.Hex), P("#e2ddd2", 0.5, Pat.Checker), P("#cbbfa6", 0.4, Pat.Encaustic), P("#9aa6a4", 0.4, Pat.Mosaic)];
const BASE: Taste = {
  wood: ["#8a5a34", "#6b4026", "#b98a58", "#a3744a"], cloth: ["#8d8378", "#b9a98e", "#5d6b73", "#a58d72"], cloth2: ["#d8ccb6", "#c9b48f", "#b7a08c"], pillow: ["#b8863a", "#8e2f2a", "#2f5f6d", "#57704f"], curtain: ["#e3d9c6", "#d8c9ae", "#b7a48c"], silk: ["#7d2630", "#c9b27e", "#2f5560"], stone: ["#e8e2d6", "#d8cbb4"], trim: BRASS,
  sofa: [0, 1, 5], coffee: [0, 1, 4], tv: [0, 1], bed: [0, 1], robe: [0, 1, 3], seat: [0, 1], kit: [0, 1], face: [P("#f0eee8", 0.45), mat("#cfc4ae", T.Wood, 0.3)], splash: SPLASH, vanity: [0, 1],
  wall: ["#f0e4cc", "#efe9dc", "#e6d6b8", "#e3ddd0", "#ead0b4"], paper: [P("#d9c9a6", 0.1, Pat.Damask), P("#d6bfa8", 0.1, Pat.Stripe)], accent: [wash("#b9a88c"), wash("#8f9a8f")], floor: [stone("#dccdb2"), stone("#d6c3a4", Pat.Slab)], soft: [planks("#b98f62"), carpet("#a6a095")], hard: [P("#d9d4c8", 0.5, Pat.Terrazzo), mat("#d8d2c4", T.FloorTile, 0.45)], tile: [mat("#e9e4da", T.WallTile, 0.6), mat("#dfe5e4", T.WallTile, 0.6)], tiled: [2.1, 1.3], wet: WET,
  best: [Ceil.Cove, Ceil.Crown], rest: [Ceil.Crown], lamp: ["chandelier", "disc"], lamp2: ["disc"], settings: ["facing"], rug: [OWN_RUG, BLUE, TEAL, SAND], rugs: [OWN_RUG, GREEN, SAND], plants: 1, books: 1, hang: ["picture", "abstract"],
};
const taste = (o: Partial<Taste>): Taste => ({ ...BASE, ...o });

export const TASTES: Record<Who, Taste> = {
  // the old house's ways: cushions on the floor, Sadu, a hearth for the coffee, beams overhead
  heritage: taste({ wood: ["#6b4026", "#5a3a22", "#7d5230"], cloth: ["#7a3b34", "#6d2f28", "#5b4a3a", "#8a6a48"], cloth2: ["#c9b48f", "#b89a70", "#d8c49a"], pillow: ["#171412", "#8e2f2a", "#b8863a"], curtain: ["#c9a88a", "#b89468", "#8a5a48"], silk: ["#7d2630", "#6b4a2f"], trim: BRASS,
    sofa: [2, 0], coffee: [4, 6], tv: [2, 0], bed: [2, 0], robe: [1, 3], seat: [1, 4], face: [mat("#8a6242", T.Wood, 0.3), mat("#a97c50", T.Wood, 0.3)], kit: [1, 2], splash: [P("#d8c08a", 0.4, Pat.Encaustic), P("#b9c7b0", 0.5, Pat.Star)], vanity: [0, 2],
    wall: ["#dccaa8", "#cdb995", "#e3d3b4", "#d3b78c"], paper: [wash("#cdb995"), wash("#c9a67c"), wash("#d9c4a0")], accent: [wash("#a9774e"), wash("#8f6a48"), P("#c9b28a", 0.2, Pat.Star)], floor: [P("#c9b08a", 0.4, Pat.Star), P("#c2a37c", 0.3, Pat.Hex), P("#cbb894", 0.45, Pat.Encaustic), mat("#c9ab82", T.FloorTile, 0.3)], soft: [carpet("#a58a68"), planks("#7d5a3a")], hard: [P("#c2a37c", 0.35, Pat.Hex), P("#cdbb98", 0.45, Pat.Encaustic)], tile: [P("#9fb8a4", 0.5, Pat.Star), mat("#d9c9a6", T.WallTile, 0.5)],
    ceil: "#e9dcc0", best: [Ceil.Beams], rest: [Ceil.Beams, Ceil.Plain], lamp: ["lantern"], lamp2: ["lantern", "bulb"], settings: ["floor", "round"], rug: [SADU, SADU, { ...SADU, pat: Pat.Green }, { ...SADU, pat: Pat.Blue }], rugs: [OWN_RUG, SADU, GREEN], plants: 0, books: 0, hang: ["sadu", "swords", "oud", "shelf", "plates", "picture"] }),
  // the salon that's kept for guests: gilt, brocade, papered walls, a chandelier
  salon: taste({ wood: ["#6b4026", "#8a5a34", "#4a2f20"], cloth: ["#c9bba4", "#7a3b34", "#8d8378", "#4f6058"], cloth2: ["#e3dccd", "#d8ccb6", "#c9b27e"], pillow: ["#b8863a", "#8e2f2a", "#5a2440"], curtain: ["#c9a88a", "#8f3f3a", "#c9b27e", "#7f8f86"], silk: ["#7d2630", "#c9b27e", "#2f5560", "#6d3a52", "#4f6148"], stone: ["#e8e2d6", "#e2d2b8"], trim: GILT,
    sofa: [0, 5], coffee: [3, 0], tv: [2, 0], bed: [1, 3], robe: [3, 0], seat: [2, 0], face: [P("#efe6d2", 0.45), mat("#8a5a34", T.Wood, 0.35)], kit: [1], vanity: [0, 3], splash: [stone("#e6dcc6", Pat.Slab), P("#dccfae", 0.5, Pat.Encaustic)],
    wall: ["#efe3c9", "#e9d9b8", "#ecdcc6", "#dfe0d0", "#ecd3c4"], paper: [P("#d9c9a6", 0.1, Pat.Damask), P("#b9c2b4", 0.1, Pat.Damask), P("#d3a9a0", 0.1, Pat.Damask), P("#c7b08a", 0.12, Pat.Damask), P("#a9b8c0", 0.1, Pat.Damask)], accent: [P("#b98a72", 0.1, Pat.Damask), P("#8f9f94", 0.1, Pat.Damask)], floor: [P("#e2d8c6", 0.7, Pat.Cabochon), stone("#d6c3a4", Pat.Slab), stone("#e0cfae")], soft: [parquet("#a8794e"), carpet("#b59f86")], tile: [stone("#e6dccb"), stone("#d9c6ae", Pat.Slab)], tiled: [2.4, 2.1],
    best: [Ceil.Rose], rest: [Ceil.Rose, Ceil.Cove], lamp: ["chandelier"], lamp2: ["chandelier", "disc"], settings: ["round", "across"], rug: [OWN_RUG, BLUE, GREEN, SAND], rugs: [OWN_RUG, BLUE, TEAL], panelled: 0.9, plants: 1, books: 0, hang: ["mirror", "picture", "picture", "plates"] }),
  // white walls, one good chair, nothing out of place
  modern: taste({ wood: ["#c9a97e", "#3b3632", "#a58a6a", "#7a6a5a"], cloth: ["#a9a59d", "#6b6e70", "#d3cec4", "#4a4d50"], cloth2: ["#e3e0d8", "#b9b4aa", "#8f8a80"], pillow: ["#c9863a", "#35516b", "#d8d3c8", "#7c4a3a"], curtain: ["#e6e4de", "#cfcdc6", "#a9a8a4"], silk: ["#8f8a80", "#c9c4b8"], stone: ["#4a4845", "#efede8", "#b9b5ac"], trim: STEEL,
    sofa: [4, 1], coffee: [5, 2], tv: [1, 3], bed: [4], robe: [0, 2], seat: [3, 2], kit: [0, 2], face: [P("#f3f2ee", 0.6), P("#4a4e50", 0.35), mat("#c4a57c", T.Wood, 0.3), P("#8d9a94", 0.35)], splash: [stone("#ecebe6", Pat.Slab), P("#eceae4", 0.6, Pat.Brick), stone("#8f8f8c", Pat.Slab)], vanity: [1, 3],
    wall: ["#f1efea", "#e9e7e1", "#ecebe8", "#dcdad2", "#e0e4e4"], paper: [wash("#dedbd4"), P("#a9a59c", 0.1, Pat.Slats)], accent: [mat("#b9b4aa", T.Concrete, 0.1), wash("#8f8d88"), mat("#b0875c", T.Wood, 0.2), wash("#6f7a78")], floor: [mat("#b9b5ad", T.Concrete, 0.55), planks("#c9b090"), stone("#cfcdc8", Pat.Slab), stone("#e6e4df", Pat.Slab)], soft: [planks("#cdb594"), planks("#8f7a62"), carpet("#b9b6af")], hard: [stone("#d3d1cb", Pat.Slab), mat("#a9a69f", T.Concrete, 0.5)], tile: [stone("#d9d7d1", Pat.Slab), P("#eceae5", 0.7, Pat.Brick), mat("#a9a7a1", T.Concrete, 0.3)], tiled: [2.4, 2.4], wet: [mat("#a5a39c", T.Concrete, 0.4), stone("#c9c7c1", Pat.Slab)],
    ceil: "#f6f5f2", best: [Ceil.Plain, Ceil.Slats], rest: [Ceil.Plain], lamp: ["ring", "track"], lamp2: ["spots", "track"], settings: ["island", "corner", "facing"], rug: [woven("#cfcac0"), woven("#8f8d88", Pat.Stripe), woven("#6f7376")], rugs: [woven("#dad6cd")], plants: 1, books: 1, hang: ["abstract", "stripes"] }),
  // children: their drawings, their toys, a washable sofa
  family: taste({ wood: ["#b98a58", "#a3744a", "#c9a273"], cloth: ["#5d6b73", "#7d8a6a", "#8d8378", "#a8604a"], cloth2: ["#c9d0c0", "#e3cfa6", "#a9c0c4"], pillow: ["#e0a83a", "#cf5a45", "#3f8a9a", "#7da35a"], curtain: ["#c9dce0", "#efd9a8", "#d3e0c4", "#e6c9b8"], silk: ["#c9b27e", "#7d9a94"], trim: BRASS,
    sofa: [1, 5, 2], coffee: [1, 5, 6], tv: [0, 1], bed: [0, 2], robe: [1, 3, 0], seat: [0, 1], kit: [1, 0], face: [P("#f0eee8", 0.45), P("#a9c4c0", 0.4), P("#e8cf9a", 0.4)], vanity: [1, 0], splash: [P("#f0e6d0", 0.5, Pat.Checker), mat("#e9e6de", T.WallTile, 0.6), P("#d3e0dc", 0.6, Pat.Brick)],
    wall: ["#f1e6cc", "#e3ead9", "#f3dfc6", "#dfe8ea"], paper: [P("#e9dcb8", 0.1, Pat.Leaf), P("#cfe0d8", 0.1, Pat.Stripe)], accent: [wash("#8fb8b4"), wash("#e0b45a"), wash("#a9bf8a"), wash("#d98a6a")], floor: [stone("#d9cdb8", Pat.Slab), planks("#c9a273"), P("#d5cab6", 0.5, Pat.Terrazzo)], soft: [planks("#c9a273"), carpet("#a9b8a0"), carpet("#9fb3bd")], tile: [P("#a9d0d4", 0.5, Pat.Mosaic), mat("#e4dccb", T.WallTile, 0.6)],
    best: [Ceil.Crown], rest: [Ceil.Crown, Ceil.Plain], lamp: ["fan", "globe", "disc"], lamp2: ["disc", "globe"], settings: ["corner", "facing", "round"], rug: [woven("#d8b87a", Pat.Stripe), woven("#7fa8a4"), rugOf("#fff0c8")], rugs: [woven("#e0a86a"), woven("#8fc0b4", Pat.Stripe)], round: 0.4, plants: 1, toys: 3, books: 1, hang: ["drawings", "gallery", "calendar", "shelf"] }),
  // one man, a very big television
  bachelor: taste({ wood: ["#3a2c22", "#5a4632", "#2c2a29"], cloth: ["#2c2b2a", "#4a3226", "#39434a", "#5a2a22"], cloth2: ["#6b6e70", "#8a7a66", "#3f4a44"], pillow: ["#c23b2c", "#c9863a", "#e6e2d8"], curtain: ["#5b6066", "#7a6a58", "#3f4448"], silk: ["#4a3226", "#39434a"], stone: ["#2f2e2d", "#6b6862"], trim: STEEL,
    sofa: [3, 4], coffee: [2, 5, 3], tv: [3, 1], bed: [4, 2], robe: [2, 0], seat: [3, 4], kit: [0, 3], face: [P("#35393c", 0.4), P("#8a3a30", 0.4), mat("#6b4a32", T.Wood, 0.3)], splash: [P("#6b6f70", 0.5, Pat.Brick), P("#33373a", 0.6, Pat.Hex)], vanity: [3, 1],
    wall: ["#c9c5bb", "#a9aeae", "#b8a890", "#d3cfc4"], paper: [wash("#6b7276"), P("#a0644a", 0.05, Pat.Brick)], accent: [P("#9a5a44", 0.05, Pat.Brick), wash("#33424c"), wash("#5a3a34"), wash("#3f4a3f")], floor: [planks("#6d5a48"), mat("#9a9690", T.Concrete, 0.45), stone("#8f8a82", Pat.Slab)], soft: [planks("#5f4c3a"), carpet("#5b5f63")], hard: [P("#8d8a84", 0.5, Pat.Hex), P("#b9b5ac", 0.5, Pat.Terrazzo)], tile: [P("#4a5054", 0.6, Pat.Brick), P("#8f9a9c", 0.5, Pat.Hex)], tiled: [2.1], wet: [P("#4f5356", 0.4, Pat.Hex), P("#a9a8a4", 0.5, Pat.Terrazzo)],
    ceil: "#d9d6ce", best: [Ceil.Plain, Ceil.Slats], rest: [Ceil.Plain], lamp: ["track", "cluster"], lamp2: ["spots", "bulb"], settings: ["corner", "facing"], rug: [woven("#4a4f54"), woven("#7a6a58", Pat.Stripe)], rugs: [woven("#5b6064")], plants: 0, books: 0, hang: ["stripes", "abstract", "shelf", "calendar"] }),
  // eight men to a room: iron beds, lockers, one lamp, a mat to eat on
  labourers: taste({ wood: ["#9a7a55", "#7d8488"], cloth: ["#4f6b8a", "#7a4a3a", "#5a6b52"], cloth2: ["#b9a98e", "#8f9aa0"], pillow: ["#c9a24a", "#8e2f2a", "#3f7f8a"], curtain: ["#8fa8b0", "#b08a6a", "#9aa888"], silk: ["#8d8378"], stone: ["#c9c5bb"], trim: CHROME,
    sofa: [2], coffee: [6], tv: [2], bed: [5], robe: [2], seat: [4, 1], kit: [3], face: [P("#b9bdbf", 0.5)], splash: [mat("#e0dcd0", T.WallTile, 0.5)], vanity: [2],
    wall: ["#cfd8cf", "#d8d0b8", "#c3ccd2", "#d9c8b4"], paper: [wash("#c9d0c4")], accent: [wash("#8fa39a"), wash("#a9987c")], floor: [P("#bfb7a7", 0.35, Pat.Terrazzo), mat("#b5b0a4", T.FloorTile, 0.2), mat("#a9a59c", T.Concrete, 0.15)], soft: [P("#b9b1a2", 0.3, Pat.Terrazzo), mat("#bdb8ae", T.FloorTile, 0.2)], hard: [mat("#b8b3a8", T.FloorTile, 0.25)], tile: [mat("#d3d8d3", T.WallTile, 0.5)], tiled: [1.3, 1.6], wet: [mat("#a9ada9", T.FloorTile, 0.3)],
    ceil: "#e3e0d6", best: [Ceil.Plain], rest: [Ceil.Plain], lamp: ["tube"], lamp2: ["tube", "bulb"], settings: ["floor"], rug: [woven("#7f9a5f", Pat.Stripe), woven("#a8553f", Pat.Stripe)], rugs: [woven("#5f8a9a", Pat.Stripe)], plants: 0, books: 0, hang: ["hangers", "calendar"] }),
  // as it was done up in 1978, and never touched since
  oldflat: taste({ wood: ["#8a4f2a", "#a5642f", "#6b3f22"], cloth: ["#a5642f", "#6b6a35", "#8a4a35", "#b58a3a"], cloth2: ["#d8b87a", "#a8a070", "#c98a5a"], pillow: ["#d9822b", "#7a6a2a", "#8e3f22"], curtain: ["#c98f4a", "#a8a060", "#b8795a"], silk: ["#a5642f", "#6b6a35"], stone: ["#d8cbb4", "#c9b28a"], trim: BRASS,
    sofa: [2, 5, 0], coffee: [1, 0], tv: [2], bed: [0], robe: [1], seat: [4, 0], kit: [3, 1], face: [P("#d9cf9a", 0.4), P("#a9b89a", 0.4), mat("#a5642f", T.Wood, 0.3)], splash: [P("#d8b45a", 0.5, Pat.Checker), P("#b9a05a", 0.5, Pat.Encaustic)], vanity: [2, 0],
    wall: ["#e6d3a0", "#d9d3a9", "#e3c9a4", "#c9d0ae", "#e0b98c"], paper: [P("#d3a860", 0.1, Pat.Leaf), P("#b9b080", 0.1, Pat.Damask), P("#c98f5a", 0.1, Pat.Stripe)], accent: [mat("#a06a3c", T.Planks, 0.2), P("#c98a4a", 0.1, Pat.Leaf)], floor: [P("#cbbfa0", 0.5, Pat.Terrazzo), P("#c9b48a", 0.5, Pat.Checker), P("#b9ab8c", 0.45, Pat.Encaustic)], soft: [carpet("#a5743f"), carpet("#7d7a48"), parquet("#9a6a3c")], hard: [P("#d9c48a", 0.5, Pat.Checker), P("#cbbfa0", 0.5, Pat.Terrazzo)], tile: [mat("#d9b9b0", T.WallTile, 0.6), mat("#a9c4a4", T.WallTile, 0.6), mat("#a5c0cf", T.WallTile, 0.6), mat("#e0cf9a", T.WallTile, 0.6)], tiled: [1.6, 2.1], wet: [P("#b9a994", 0.5, Pat.Mosaic), P("#e0d2b8", 0.5, Pat.Checker)],
    ceil: "#efe6cf", best: [Ceil.Crown], rest: [Ceil.Plain], lamp: ["globe", "fan"], lamp2: ["tube", "globe"], settings: ["facing", "round"], rug: [woven("#c9743a", Pat.Stripe), rugOf("#ffcf96")], rugs: [woven("#a8a05a")], round: 0.4, plants: 1, books: 1, hang: ["plates", "gallery", "sun", "picture", "calendar"] }),
  // plants on every sill, cane and linen
  green: taste({ wood: ["#c9a273", "#b98f5c", "#a87f50"], cloth: ["#e3dccb", "#a9b394", "#c9bda4"], cloth2: ["#7f9070", "#d8ccb0", "#b9a67c"], pillow: ["#5a7a4a", "#c98a5a", "#e6dcc0"], curtain: ["#ece5d3", "#c4cfae", "#e0d6bc"], silk: ["#7f9070"], stone: ["#e8e2d6", "#c9c0a8"], trim: BRASS,
    sofa: [6, 2], coffee: [1, 6, 4], tv: [1, 0], bed: [2, 0], robe: [1, 2], seat: [1, 3], kit: [2, 1], face: [P("#8fa083", 0.35), mat("#c9a878", T.Wood, 0.3), P("#5f7560", 0.35)], splash: [P("#c4d3b8", 0.5, Pat.Brick), P("#d9d0b0", 0.4, Pat.Star)], vanity: [3, 0],
    wall: ["#eee8d8", "#dfe3cf", "#ebe0c9", "#d0dac0", "#e9d9c0"], paper: [P("#c9d3b4", 0.1, Pat.Leaf), P("#9fb090", 0.1, Pat.Leaf)], accent: [wash("#7d9070"), wash("#a9b48f"), wash("#c08a62")], floor: [P("#c98f68", 0.3, Pat.Hex), planks("#bf9a6b"), P("#dccfae", 0.45, Pat.Encaustic)], soft: [planks("#c9a878"), carpet("#b3b196")], hard: [P("#b9c4a8", 0.45, Pat.Encaustic), P("#c98f68", 0.3, Pat.Hex)], tile: [P("#a9c0a4", 0.6, Pat.Brick), P("#7fa090", 0.5, Pat.Mosaic)], tiled: [2.1, 1.3],
    best: [Ceil.Beams, Ceil.Slats], rest: [Ceil.Plain, Ceil.Crown], lamp: ["globe", "fan"], lamp2: ["globe", "disc"], settings: ["chairs", "corner", "floor"], rug: [woven("#c9b48a"), woven("#d8c9a4", Pat.Stripe)], rugs: [woven("#b9a87c")], round: 0.6, plants: 3, books: 1, hang: ["shelf", "abstract", "sun", "plates"] }),
  // books to the ceiling, a good lamp, a deep chair
  scholar: taste({ wood: ["#5a3823", "#4a2f20", "#6d4a30"], cloth: ["#4f5a48", "#6b3a30", "#5a4a3a", "#39485a"], cloth2: ["#a58d72", "#8a4a3a", "#c9b48f"], pillow: ["#b8863a", "#6b2f2a", "#3f5a4a"], curtain: ["#7d6a50", "#8f4a40", "#5f6f5f", "#b7a07a"], silk: ["#4f6148", "#6b3a30"], stone: ["#d8cbb4", "#6b5a48"], trim: BRASS,
    sofa: [3, 0], coffee: [4, 0], tv: [2, 0], bed: [0, 3], robe: [1, 3], seat: [2, 0], kit: [1], face: [mat("#6d4a30", T.Wood, 0.35), P("#4f5f52", 0.35)], vanity: [0], splash: [P("#e3dcc6", 0.5, Pat.Brick), P("#c9bfa0", 0.4, Pat.Encaustic)],
    wall: ["#ddd0b0", "#c9c4a8", "#d3bfa0", "#b9c0ae"], paper: [P("#8f9a80", 0.1, Pat.Damask), P("#a5705a", 0.1, Pat.Stripe), wash("#a9b09a")], accent: [wash("#5f6f58"), wash("#7a4238"), wash("#4a5a6a")], floor: [parquet("#8f6040"), parquet("#a8794e"), planks("#7d5a3e")], soft: [parquet("#8f6040"), carpet("#7d5a48")], tile: [mat("#d3d0be", T.WallTile, 0.6), P("#5f7a6a", 0.6, Pat.Brick)], tiled: [1.3, 1.6],
    best: [Ceil.Crown, Ceil.Beams], rest: [Ceil.Crown], lamp: ["chandelier", "disc"], lamp2: ["disc", "lantern"], settings: ["chairs", "across", "facing"], rug: [GREEN, BLUE, OWN_RUG, TEAL], rugs: [OWN_RUG, GREEN], panelled: 0.5, plants: 1, books: 3, hang: ["gallery", "picture", "stripes", "shelf"] }),
  // a decorator's: marble, bronze, lines of light
  hotel: taste({ wood: ["#4a3a2c", "#6d5842", "#2f2a26"], cloth: ["#b9ac98", "#7d7468", "#3f4448", "#d0c4b0"], cloth2: ["#8a7a62", "#d8cdb8", "#5b5f60"], pillow: ["#a9803f", "#2f4a4f", "#7a3a34"], curtain: ["#b9ab94", "#8a8074", "#d3c7b2"], silk: ["#a08a64", "#5f6f72"], stone: ["#2f2d2b", "#efe9de", "#b39a78"], trim: P("#8a6a42", 0.8),
    sofa: [4, 3, 1], coffee: [5, 3], tv: [3, 1], bed: [1, 4], robe: [0], seat: [2, 3], kit: [0], face: [P("#3a3633", 0.55), mat("#5a4535", T.Wood, 0.4), P("#cfc4b0", 0.6)], splash: [stone("#3f3c3a", Pat.Slab), stone("#e6dccb", Pat.Slab)], vanity: [3, 1],
    wall: ["#d9cfbd", "#c9beab", "#e3dccf", "#bfb8aa", "#d3c9c0"], paper: [P("#b5a68c", 0.1, Pat.Slats), P("#a99a82", 0.12, Pat.Stripe)], accent: [stone("#b8a68a", Pat.Slab), mat("#5a4535", T.Wood, 0.3, 0, Pat.Slats), stone("#4a4744", Pat.Slab)], floor: [stone("#cbbca4", Pat.Slab), stone("#4d4a47", Pat.Slab), stone("#e6ddce", Pat.Slab)], soft: [carpet("#8f8474"), planks("#6d5842")], tile: [stone("#cfc2ab", Pat.Slab), stone("#57534f", Pat.Slab)], tiled: [2.5], wet: [stone("#8f867a", Pat.Slab)],
    best: [Ceil.Cove, Ceil.Slats], rest: [Ceil.Cove, Ceil.Plain], lamp: ["ring", "cluster"], lamp2: ["spots"], settings: ["across", "island", "corner"], rug: [woven("#a99b84"), woven("#5f5c57", Pat.Stripe), SAND, TEAL], rugs: [woven("#cfc4b0")], plants: 1, books: 1, hang: ["abstract", "mirror", "star"] }),
  // by the sea: white boards, blue, rope
  coast: taste({ wood: ["#d8cbb0", "#a9b4b4", "#efeade"], cloth: ["#e6e3d8", "#4f7488", "#9fb4bd"], cloth2: ["#c9d8dc", "#e0cfa8", "#5f8a9a"], pillow: ["#2f5f8a", "#d9a05a", "#c9503f"], curtain: ["#eef0ea", "#a9c8d3", "#d3e0dc"], silk: ["#5f8a9a"], stone: ["#efede4", "#c9d3d0"], trim: CHROME,
    sofa: [5, 1, 6], coffee: [4, 2, 1], tv: [1, 0], bed: [0, 2], robe: [1, 0], seat: [1, 3], kit: [1, 2], face: [P("#f3f4f0", 0.5), P("#7fa5b5", 0.4), P("#3f6480", 0.4)], splash: [P("#8fc0cc", 0.6, Pat.Mosaic), P("#e6eeee", 0.6, Pat.Brick), P("#a9ccd8", 0.5, Pat.Star)], vanity: [1, 3],
    wall: ["#f1f3ee", "#dfeaec", "#eeeadb", "#cfe0e4", "#e6efe6"], paper: [mat("#e6ebe8", T.Planks, 0.2), P("#c3d8df", 0.1, Pat.Stripe)], accent: [wash("#5f93a8"), mat("#d3dede", T.Planks, 0.2), wash("#a3c4c9")], floor: [planks("#d8c8a8"), P("#cfdcdc", 0.5, Pat.Encaustic), stone("#e9e6dc", Pat.Slab)], soft: [planks("#d8c8a8"), carpet("#a9bdc4")], hard: [P("#a9c4cc", 0.5, Pat.Star), P("#dfe6e4", 0.5, Pat.Checker)], tile: [P("#7fb8c8", 0.6, Pat.Mosaic), P("#cfe3e6", 0.6, Pat.Brick)],
    ceil: "#f6f7f3", best: [Ceil.Slats, Ceil.Beams], rest: [Ceil.Plain, Ceil.Crown], lamp: ["fan", "globe", "cluster"], lamp2: ["disc", "globe"], settings: ["corner", "across", "facing"], rug: [woven("#5f8fae", Pat.Stripe), woven("#d8c9a4")], rugs: [woven("#a9c8d8", Pat.Stripe)], round: 0.3, plants: 2, books: 1, hang: ["sun", "picture", "shelf", "stripes", "mirror"] }),
  // just married: blush, white and gold, everything new
  bride: taste({ wood: ["#efe9df", "#d9c4a8", "#c9b9a4"], cloth: ["#d9b8b0", "#cfc4bc", "#b9a5b4", "#a9b8b0"], cloth2: ["#f0e6e0", "#e0cfc4", "#c98f8a"], pillow: ["#c98a86", "#c9a24a", "#8f7a92"], curtain: ["#eedcd4", "#e6dfe4", "#e9e0d0"], silk: ["#c98f8a", "#a98fa8", "#c9b27e"], stone: ["#f3efe9", "#e0ccc0"], trim: GILT,
    sofa: [0, 4, 5], coffee: [2, 3], tv: [1, 3], bed: [1, 3], robe: [3, 0], seat: [2, 3], kit: [1, 0], face: [P("#f6f3ee", 0.6), P("#d9b8b0", 0.45), P("#a9b8b0", 0.45)], splash: [P("#f0e6e2", 0.6, Pat.Hex), stone("#f0ece4", Pat.Slab)], vanity: [3, 1],
    wall: ["#f3e6df", "#ece4e6", "#f1eadc", "#efd8d0", "#e2e6dc"], paper: [P("#e6cfc8", 0.1, Pat.Leaf), P("#d9d0dc", 0.1, Pat.Damask), P("#e3c9b8", 0.1, Pat.Star)], accent: [wash("#cf9f98"), P("#d3b0b0", 0.1, Pat.Leaf), wash("#a9b09f")], floor: [stone("#efe8de", Pat.Slab), planks("#d9c4a4"), P("#eae2d6", 0.7, Pat.Cabochon)], soft: [carpet("#d3bfb6"), planks("#d9c4a4")], tile: [P("#e9cfc8", 0.6, Pat.Hex), stone("#f0ebe3", Pat.Slab)], tiled: [2.1, 2.4],
    best: [Ceil.Cove, Ceil.Rose], rest: [Ceil.Crown, Ceil.Cove], lamp: ["ring", "chandelier", "cluster"], lamp2: ["globe", "disc"], settings: ["across", "corner"], rug: [woven("#e6d3c9"), SAND], rugs: [woven("#ecdcd6")], round: 0.6, panelled: 0.4, plants: 2, books: 0, hang: ["mirror", "abstract", "gallery"] }),
  // two students, a desk each, posters
  student: taste({ wood: ["#d3b083", "#e6dcc8", "#8f8a80"], cloth: ["#5a7a6a", "#c9a03f", "#6b5a8a", "#a8503f"], cloth2: ["#b9c4c0", "#d8cda8", "#8f9ab0"], pillow: ["#e0b03a", "#3f7f9a", "#c9553f"], curtain: ["#a9b8c4", "#d3b98a", "#8fa08f"], silk: ["#5a7a6a"], stone: ["#efede8"], trim: STEEL,
    sofa: [1, 2, 4], coffee: [2, 6, 1], tv: [0, 2], bed: [2, 4], robe: [2, 1], seat: [4, 3], kit: [3, 0, 2], face: [P("#eceae2", 0.4), P("#d9a83a", 0.4), P("#5f7f8f", 0.4)], vanity: [2, 1], splash: [P("#e6e2d6", 0.5, Pat.Brick), P("#c9d8cf", 0.5, Pat.Checker)],
    wall: ["#ece8dc", "#dcd9e3", "#e3dcc0", "#cfdde0", "#e6cfc0"], paper: [P("#c9c4d8", 0.1, Pat.Stripe), wash("#c4d0c0")], accent: [wash("#d9a83a"), wash("#5f7f8f"), wash("#a8604f"), wash("#6f8a6a")], floor: [mat("#c4bfb3", T.FloorTile, 0.35), planks("#c9b08a"), P("#c9c5ba", 0.45, Pat.Terrazzo)], soft: [carpet("#8f969c"), planks("#c9b08a")], hard: [mat("#cfcabf", T.FloorTile, 0.4), P("#d9d6cc", 0.5, Pat.Hex)], tile: [mat("#dfe5e4", T.WallTile, 0.6), P("#d9cf9a", 0.5, Pat.Mosaic)], tiled: [1.3, 1.6],
    best: [Ceil.Plain], rest: [Ceil.Plain], lamp: ["globe", "track", "cluster"], lamp2: ["bulb", "globe"], settings: ["corner", "floor", "chairs"], rug: [woven("#7f8fae", Pat.Stripe), woven("#c98a5a")], rugs: [woven("#d3b05a", Pat.Stripe)], round: 0.4, plants: 1, books: 2, hang: ["stripes", "drawings", "shelf", "calendar", "sun"] }),
  plain: BASE,
};

/** who might live in a house, in a flat: neighbours take the next in the list */
const HOUSES: readonly Who[] = ["heritage", "modern", "salon", "family", "green", "hotel", "scholar", "coast", "bride", "oldflat", "plain"];
const FLATS: readonly Who[] = ["family", "labourers", "modern", "oldflat", "bachelor", "scholar", "bride", "student", "heritage", "coast", "salon", "green", "hotel"];

/** what one home's walls may borrow from another kind's */
const POOL: readonly Hang[] = ["picture", "gallery", "abstract", "mirror", "shelf", "plates", "sun", "stripes", "star"];

/** `turn`: 0, 1 …: two of a kind that stand near one another have others (their walls that stand out are other colours) */
export function homeOf(seed: number, who: Who = "plain", turn = 0): Home {
  const r = rng(seed * 48271 + 11), t = TASTES[who], one = <Q>(l: readonly Q[]): Q => l[Math.floor(r() * l.length) % l.length]!;
  const wood = one(t.wood), stoneC = one(t.stone), sofa = one(t.sofa), cloth = one(t.cloth), wall = one(t.wall);
  const pal: Palette = {
    wood: mat(wood, T.Wood, 0.25), dark: mat(who === "coast" || who === "bride" ? "#b9ab94" : "#3a2a20", T.Wood, 0.3), cloth: sofa === 3 ? P(cloth, 0.38) : woven(cloth), cloth2: woven(one(t.cloth2)), pillow: woven(one(t.pillow)), metal: P("#b9bcbf", 0.7), white: P("#efeeea", 0.35), stone: mat(stoneC, T.Marble, 0.7),
    show: seed % SHOWS, curtain: mat(one(t.curtain), T.Curtain), rug: null, silk: mat(one(t.silk), T.Weave, 0.3, 0, Pat.Damask), rolled: sofa === 0 || sofa === 3, trim: t.trim,
    sofa, coffee: one(t.coffee), tv: one(t.tv), bed: one(t.bed), robe: one(t.robe), seat: one(t.seat), kit: one(t.kit), face: one(t.face), splash: one(t.splash), vanity: one(t.vanity),
  };
  // (two homes of a kind aren't one home: three of what its kind hangs up, its own first, two things from somebody else's; its seats set another way first, its feature wall a shade of its own)
  const own = t.hang.map((_, k) => t.hang[(seed + k) % t.hang.length]!), n0 = who === "labourers" ? own.length : Math.min(3, own.length), hang = own.slice(0, n0);
  if (who !== "labourers") for (let k = 0, at = seed >>> 3; k < POOL.length && hang.length < n0 + 2; k++) { const q = POOL[(at + k * 4) % POOL.length]!; if (!hang.includes(q)) hang.splice(1 + (hang.length - n0) * 2, 0, q); }
  const s0 = (seed >>> 5) % t.settings.length, settings = [...t.settings.slice(s0), ...t.settings.slice(0, s0)];
  const shade = (m: Mat): Mat => { const q = (n: number): number => 0.9 + ((seed >>> n) % 9) * 0.025; return { ...m, c: [Math.min(255, Math.round(m.c[0]! * q(1))), Math.min(255, Math.round(m.c[1]! * q(4))), Math.min(255, Math.round(m.c[2]! * q(7)))] as typeof m.c }; };
  return {
    seed, who, pal, wall: wash(wall), wall2: wash(one(t.wall)), paper: one(t.paper), accent: shade(t.accent[(one([0, 2, 4]) + turn) % t.accent.length]!), floor: one(t.floor), soft: one(t.soft), hard: one(t.hard), band: mat(one(["#5a3a2a", "#3c3a38", "#8a6a45", "#54604f"]), T.Marble, 0.7),
    tile: one(t.tile), tiled: one(t.tiled), wet: one(t.wet), ceil: mat(t.ceil ?? "#f3f1ea", T.Stucco), best: one(t.best), rest: one(t.rest), lamp: one(t.lamp), lamp2: one(t.lamp2), settings,
    rug: shade(one(t.rug)), rugs: shade(one([...t.rugs, ...t.rug])), round: r() < (t.round ?? 0), dress: (seed >>> 2) % 5, panelled: r() < (t.panelled ?? 0), plants: t.plants, toys: t.toys ?? 0, books: t.books, hang,
  };
}

/** the home behind a door: a house's is the same on every floor; each flat's its own, no two in a block alike till the list runs out, nor two houses side by side */
export function homeFor(p: Plan, unit: number, s: number): Home {
  if (p.kind === "apartment" && unit > 0 && unit < 10) { const k = Math.max(0, s) * 2 + unit; return homeOf(p.b.seed + k * 7717 + p.nth * 131, FLATS[(p.nth * 5 + k * 3) % FLATS.length]!); }
  if (p.kind === "villa" || p.kind === "farm" || p.kind === "diwaniya") return homeOf(p.b.seed + unit * 7717, HOUSES[(p.nth + (p.kind === "diwaniya" ? 4 : 0)) % HOUSES.length]!, Math.floor(p.nth / HOUSES.length));
  return homeOf(p.b.seed + unit * 7717 + p.nth * 131, "plain");
}

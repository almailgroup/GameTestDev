/**
 * The map's little pictures: Kuwait's landmarks and the kinds of place, each drawn by hand as a
 * few flat shapes in a box 100 across and 100 tall (y down, the ground at 90). They're original
 * drawings of the buildings' shapes, no signs or emblems. mapIcons.ts turns one into a bitmap: a
 * pale halo and a thin dark outline round the whole of it, so it reads on sand and on sea, then
 * the shapes' own colours.
 *
 * A shape's path is a list of letters and numbers: M x y, L x y, Q cx cy x y, C ax ay bx by x y,
 * E cx cy rx ry (an ellipse), Z (closed). Pure data: the tests draw every one.
 */
export type Cmd = string | number;

export interface Part {
  d: Cmd[];
  /** its colour inside ("" for a line alone) */
  fill: string;
  /** a line along it, and how wide (box units) */
  line?: string;
  width?: number;
  /** a detail on top of other shapes: no outline of its own */
  flat?: boolean;
  /** a line's ends and corners left square (default: round) */
  square?: boolean;
}

export interface Art {
  parts: Part[];
  /** the shadow on the ground under it: its middle and half its width (null: none) */
  shadow: [x: number, half: number] | null;
}

// ---- the colours they share ----
const INK = "#2c2a35";
const WHITE = "#ffffff", CREAM = "#f4ecd9", STONE = "#e2cfa4", STONE_D = "#c7ab78", CLAY = "#bd6a4c", CLAY_D = "#9a4f37";
const BLUE = "#2f80d3", BLUE_L = "#79bdf0", BLUE_D = "#1d5aa6", SEA = "#58b7dc", SEA_L = "#a8e0f1", GLASS = "#8fc3e2", GLASS_D = "#5c9cc7";
const GREEN = "#43a35c", GREEN_D = "#2d7d45", GREEN_L = "#86cb7c", SAND = "#ecd9a8", SAND_D = "#d6ba7c";
const RED = "#d9463e", GOLD = "#ecb53a", GOLD_D = "#c48c1d", ORANGE = "#f28a2e", WOOD = "#8c5b36", WOOD_D = "#6b4326";
const STEEL = "#c9d1d8", STEEL_D = "#8d98a4", DARK = "#4a5160", PINK = "#f08fa5";

/** the shapes of one drawing, laid down in order */
class Pen {
  readonly parts: Part[] = [];
  shadow: [number, number] | null = [50, 30];
  path(d: Cmd[], fill: string, o: Partial<Part> = {}): this { this.parts.push({ d, fill, ...o }); return this; }
  /** a closed shape through points (x, y, x, y, …) */
  poly(p: number[], fill: string, o: Partial<Part> = {}): this {
    const d: Cmd[] = [];
    for (let k = 0; k < p.length; k += 2) d.push(k ? "L" : "M", p[k]!, p[k + 1]!);
    d.push("Z");
    return this.path(d, fill, o);
  }
  rect(x: number, y: number, w: number, h: number, fill: string, o: Partial<Part> = {}): this { return this.poly([x, y, x + w, y, x + w, y + h, x, y + h], fill, o); }
  oval(cx: number, cy: number, rx: number, ry: number, fill: string, o: Partial<Part> = {}): this { return this.path(["E", cx, cy, rx, ry], fill, o); }
  /** a line through points, `width` wide */
  line(p: number[], colour: string, width: number, o: Partial<Part> = {}): this {
    const d: Cmd[] = [];
    for (let k = 0; k < p.length; k += 2) d.push(k ? "L" : "M", p[k]!, p[k + 1]!);
    return this.path(d, "", { line: colour, width, ...o });
  }
  /** a curved line (a path's letters), `width` wide */
  curve(d: Cmd[], colour: string, width: number, o: Partial<Part> = {}): this { return this.path(d, "", { line: colour, width, ...o }); }
  /** a round arch (an opening): flat, over what's there */
  arch(x: number, y: number, w: number, h: number, fill: string, pointed = false): this {
    const r = w / 2, top = y - h;
    return this.path(pointed ? ["M", x, y, "L", x, top + r, "Q", x, top + r * 0.2, x + r, top, "Q", x + w, top + r * 0.2, x + w, top + r, "L", x + w, y, "Z"]
      : ["M", x, y, "L", x, top + r, "C", x, top + r * 0.45, x + r * 0.45, top, x + r, top, "C", x + w - r * 0.45, top, x + w, top + r * 0.45, x + w, top + r, "L", x + w, y, "Z"], fill, { flat: true });
  }
  /** a date palm standing at (x, ground), `h` tall */
  palm(x: number, ground: number, h: number, lean = 0): this {
    const tx = x + lean, ty = ground - h;
    this.curve(["M", x, ground, "Q", x + lean * 0.2, ground - h * 0.5, tx, ty], WOOD, 4.2);
    for (const [dx, dy, s] of [[-15, 2, 1], [15, 2, 1], [-12, -9, 1], [12, -9, 1], [0, -14, 0.9], [-9, 10, 0.8], [9, 10, 0.8]] as const) {
      this.path(["M", tx, ty, "Q", tx + dx * 0.5, ty + dy - 6 * s, tx + dx, ty + dy + 2, "Q", tx + dx * 0.45, ty + dy * 0.5 + 1, tx, ty, "Z"], GREEN, { line: GREEN_D, width: 1.4 });
    }
    return this;
  }
  /** a round-headed tree */
  tree(x: number, ground: number, r: number, colour = GREEN): this {
    this.line([x, ground, x, ground - r * 1.2], WOOD, 3.6);
    return this.oval(x, ground - r * 1.9, r, r * 1.05, colour).oval(x - r * 0.3, ground - r * 2.15, r * 0.42, r * 0.36, GREEN_L, { flat: true });
  }
  /** a strip of water along the bottom, with two pale wave lines */
  water(y = 82, x0 = 8, x1 = 92): this {
    this.path(["M", x0, y, "Q", (x0 + x1) / 2, y - 5, x1, y, "L", x1 - 3, 92, "L", x0 + 3, 92, "Z"], SEA);
    this.curve(["M", x0 + 10, y + 4.5, "Q", x0 + 17, y + 1.5, x0 + 24, y + 4.5, "Q", x0 + 31, y + 7.5, x0 + 38, y + 4.5], SEA_L, 1.8, { flat: true });
    return this.curve(["M", x1 - 36, y + 5, "Q", x1 - 29, y + 2, x1 - 22, y + 5, "Q", x1 - 15, y + 8, x1 - 8, y + 5], SEA_L, 1.8, { flat: true });
  }
  /** a flag of four colours on a pole whose top is (x, y): green, white and red bands, a dark wedge at the pole */
  flag(x: number, y: number, w = 20, h = 13): this {
    this.rect(x, y, w, h, WHITE);
    this.rect(x, y, w, h / 3, GREEN, { flat: true }).rect(x, y + h * 2 / 3, w, h / 3, RED, { flat: true });
    return this.poly([x, y, x + w * 0.3, y + h / 3, x + w * 0.3, y + h * 2 / 3, x, y + h], INK, { flat: true });
  }
  art(): Art { return { parts: this.parts, shadow: this.shadow }; }
}

const pen = () => new Pen();
type Draw = () => Art;

// ---- the landmarks: each its own drawing --------------------------------------------------------

const towers: Draw = () => {
  const p = pen();
  p.shadow = [48, 36];
  // the needle, the water tower with its one ball, the main tower with two
  p.poly([19.5, 90, 25.5, 90, 23.3, 40, 22.5, 24, 21.7, 40], CREAM);
  p.poly([37, 90, 47, 90, 44, 34, 42, 20, 40, 34], CREAM);
  p.oval(42, 55, 12, 11, BLUE).oval(38, 51, 4.6, 3.4, BLUE_L, { flat: true });
  p.poly([62, 90, 76, 90, 71.5, 22, 69, 6, 66.5, 22], CREAM);
  p.oval(69, 61, 16.5, 14, BLUE).oval(63.5, 55.5, 6.2, 4.4, BLUE_L, { flat: true });
  p.oval(69, 35, 9.5, 8, BLUE).oval(66, 32, 3.4, 2.5, BLUE_L, { flat: true });
  p.line([53.5, 64, 84.5, 64], BLUE_D, 1.6, { flat: true });
  return p.art();
};

const liberation: Draw = () => {
  const p = pen();
  p.shadow = [50, 22];
  p.poly([39, 90, 61, 90, 56, 76, 44, 76], STONE);
  p.poly([44.5, 78, 55.5, 78, 53.6, 40, 46.4, 40], CREAM);
  // the round decks under the mast, widest at the top
  p.poly([38, 41, 62, 41, 67, 31, 33, 31], GLASS).poly([33, 31, 67, 31, 64, 26, 36, 26], CREAM);
  p.line([35, 36, 65, 36], BLUE_D, 2, { flat: true });
  p.poly([44, 26, 56, 26, 53.5, 17, 46.5, 17], STONE);
  p.rect(48.2, 4, 3.6, 13, WHITE).rect(48.2, 7.5, 3.6, 3, RED, { flat: true }).rect(48.2, 13.5, 3.6, 3, RED, { flat: true });
  return p.art();
};

const hamra: Draw = () => {
  const p = pen();
  p.shadow = [50, 24];
  // the stone shell, cut away where the glass turns round it, rising to a point on one side
  p.poly([34, 90, 66, 90, 65, 26, 58, 6, 39, 18, 36, 44], STONE);
  p.path(["M", 44, 90, "C", 46, 62, 61, 48, 62, 20, "L", 58, 6, "L", 51, 10.5, "C", 52, 40, 40, 56, 36, 90, "Z"], GLASS, { flat: true });
  p.curve(["M", 50, 14, "C", 51, 42, 39, 58, 35.5, 88], GLASS_D, 1.6, { flat: true });
  for (const y of [34, 48, 62, 76]) p.line([57.5, y, 64, y], STONE_D, 1.5, { flat: true });
  return p.art();
};

const mosque: Draw = () => {
  const p = pen();
  p.shadow = [52, 38];
  // the minaret at the corner, the prayer hall and its dome
  p.poly([14, 90, 24, 90, 23, 30, 15, 30], CREAM);
  p.rect(12, 36, 14, 4.5, STONE).poly([15.5, 30, 22.5, 30, 22, 21, 16, 21], CREAM);
  p.path(["M", 15, 21, "Q", 15, 13, 19, 9, "Q", 23, 13, 23, 21, "Z"], GOLD).line([19, 9, 19, 3.5], GOLD_D, 1.8);
  p.rect(28, 60, 62, 30, STONE).rect(26, 56, 66, 6, CREAM);
  p.path(["M", 40, 56, "C", 40, 30, 78, 30, 78, 56, "Z"], BLUE_L).line([59, 36, 59, 28], GOLD_D, 1.8).oval(59, 27, 2.4, 2.4, GOLD);
  p.curve(["M", 46, 54, "C", 47, 40, 55, 37, 59, 36.5], WHITE, 2, { flat: true });
  for (const x of [34, 48, 62, 76]) p.arch(x, 90, 9, 20, DARK, true);
  return p.art();
};

const seif: Draw = () => {
  const p = pen();
  p.shadow = [50, 36];
  // the long arcades either side, the clock tower with its tiled top under the gold roof
  p.rect(12, 68, 76, 22, STONE);
  for (const x of [16, 27, 64, 75]) p.arch(x, 90, 8, 15, DARK, true);
  for (let x = 12; x < 86; x += 8) p.rect(x, 64, 4.5, 4, STONE);
  p.rect(40, 40, 20, 50, CREAM).arch(46, 90, 8, 16, WOOD, true);
  p.rect(37.5, 24, 25, 17, BLUE).oval(50, 32.5, 5.6, 5.6, WHITE, { flat: true });
  p.line([50, 32.5, 50, 29], INK, 1.3, { flat: true }).line([50, 32.5, 52.6, 33.6], INK, 1.3, { flat: true });
  p.path(["M", 35, 24, "Q", 43, 21, 50, 6, "Q", 57, 21, 65, 24, "Z"], GOLD).line([50, 6, 50, 1.5], GOLD_D, 1.8);
  return p.art();
};

const assembly: Draw = () => {
  const p = pen();
  p.shadow = [50, 40];
  // the hall behind, and the great hanging roof that sweeps up over the front on its columns
  p.rect(30, 58, 60, 32, CREAM);
  for (const x of [38, 48, 58, 68, 78]) p.line([x, 62, x, 88], STONE_D, 1.6, { flat: true });
  for (const x of [10, 19, 28]) p.line([x, 90, x, 44], WHITE, 3.4);
  p.path(["M", 4, 26, "Q", 22, 52, 50, 50, "Q", 78, 48, 96, 30, "L", 96, 38, "Q", 78, 57, 50, 59, "Q", 22, 61, 4, 35, "Z"], WHITE);
  p.curve(["M", 8, 35, "Q", 26, 56, 50, 54.5, "Q", 76, 53, 93, 36], STEEL_D, 1.5, { flat: true });
  for (const [x, y] of [[22, 44.5], [36, 51], [50, 52], [64, 50.5], [78, 45]] as const) p.line([x, y - 4, x, y + 5], STEEL, 1.4, { flat: true });
  return p.art();
};

const jacc: Draw = () => {
  const p = pen();
  p.shadow = [50, 42];
  // the folded metal shells, cut like stones
  p.poly([6, 90, 9, 70, 20, 62, 31, 72, 30, 90], STEEL).poly([9, 70, 20, 62, 21, 90], WHITE, { flat: true });
  p.poly([62, 90, 60, 64, 74, 52, 92, 62, 94, 90], STEEL).poly([74, 52, 92, 62, 80, 90], WHITE, { flat: true }).poly([60, 64, 74, 52, 70, 90, 62, 90], STEEL_D, { flat: true });
  p.poly([24, 90, 18, 60, 34, 38, 60, 34, 76, 56, 72, 90], STEEL);
  p.poly([34, 38, 60, 34, 48, 62], WHITE, { flat: true }).poly([18, 60, 34, 38, 48, 62, 30, 90, 24, 90], STEEL_D, { flat: true }).poly([48, 62, 76, 56, 72, 90, 52, 90], GLASS, { flat: true });
  p.line([34, 38, 48, 62, 60, 34], DARK, 1.2, { flat: true }).line([48, 62, 76, 56], DARK, 1.2, { flat: true }).line([48, 62, 52, 90], DARK, 1.2, { flat: true }).line([48, 62, 30, 90], DARK, 1.2, { flat: true });
  return p.art();
};

const ascc: Draw = () => {
  const p = pen();
  p.shadow = [50, 42];
  // the museums of science and space: long halls of glass, a planetarium's dome over them, a ringed planet
  p.path(["M", 26, 60, "C", 26, 26, 72, 26, 72, 60, "Z"], BLUE_D).path(["M", 32, 60, "C", 32, 36, 50, 34, 50, 34, "C", 42, 42, 42, 52, 42, 60, "Z"], BLUE, { flat: true });
  for (const [x, y] of [[50, 42], [60, 49], [47, 53]] as const) p.oval(x, y, 1.7, 1.7, WHITE, { flat: true });
  p.rect(8, 62, 84, 28, CREAM).rect(4, 56, 92, 7, WHITE);
  for (const x of [13, 29, 57, 73]) p.rect(x, 68, 13, 15, GLASS, { flat: true });
  p.rect(44.5, 68, 11, 22, DARK, { flat: true });
  p.oval(78, 24, 10.5, 10.5, GOLD).curve(["M", 63, 31, "Q", 80, 32, 93, 16], WHITE, 3.4);
  return p.art();
};

const souq: Draw = () => {
  const p = pen();
  p.shadow = [50, 42];
  // an arcade of pointed arches under a timber roof, a lantern hung in each, a striped awning over them
  p.rect(12, 40, 76, 50, STONE).rect(8, 30, 84, 10, WOOD);
  for (const x of [15, 31, 47, 63, 79]) p.line([x, 30.5, x, 39.5], WOOD_D, 2.2, { flat: true });
  p.path(["M", 10, 40, "L", 90, 40, "L", 90, 46, "Q", 85, 51, 80, 46, "Q", 75, 51, 70, 46, "Q", 65, 51, 60, 46, "Q", 55, 51, 50, 46, "Q", 45, 51, 40, 46, "Q", 35, 51, 30, 46, "Q", 25, 51, 20, 46, "Q", 15, 51, 10, 46, "Z"], RED);
  for (const x of [20, 40, 60, 80]) p.poly([x, 40, x + 10, 40, x + 10, 46, x + 5, 49, x, 46], WHITE, { flat: true });
  for (const x of [17, 41, 65]) {
    p.arch(x, 90, 18, 33, DARK, true);
    p.line([x + 9, 58, x + 9, 65], GOLD_D, 1.2, { flat: true }).poly([x + 6, 65, x + 12, 65, x + 11, 73, x + 7, 73], GOLD, { flat: true });
  }
  return p.art();
};

const dhow: Draw = () => {
  const p = pen();
  p.shadow = null;
  p.water(80);
  // the mast raked forward, the long yard and its great sail, the hull high at the stern
  p.line([46, 74, 52, 16], WOOD_D, 2.6);
  p.path(["M", 22, 60, "Q", 44, 30, 78, 10, "Q", 70, 44, 60, 62, "Z"], CREAM).curve(["M", 20, 62, "Q", 46, 30, 80, 8], WOOD, 2.2);
  p.path(["M", 12, 66, "L", 88, 62, "Q", 86, 76, 74, 82, "L", 28, 82, "Q", 16, 78, 12, 66, "Z"], WOOD);
  p.line([16, 70.5, 86, 67], GOLD, 1.8, { flat: true }).poly([78, 62.5, 88, 62, 90, 54, 80, 56], WOOD_D);
  return p.art();
};

const science: Draw = () => {
  const p = pen();
  p.shadow = [50, 42];
  // the low hall, the white sails that rise from its roof, and a fish for the aquarium
  p.rect(10, 62, 56, 28, STONE).rect(16, 72, 44, 18, GLASS, { flat: true });
  p.path(["M", 14, 62, "Q", 26, 40, 30, 12, "Q", 40, 40, 44, 62, "Z"], WHITE);
  p.path(["M", 36, 62, "Q", 48, 46, 52, 24, "Q", 60, 46, 66, 62, "Z"], CREAM).line([30, 12, 30, 62], STEEL_D, 1.4, { flat: true }).line([52, 24, 52, 62], STEEL_D, 1.4, { flat: true });
  p.path(["M", 52, 74, "Q", 66, 60, 82, 72, "L", 92, 64, "L", 92, 86, "L", 82, 78, "Q", 66, 90, 52, 74, "Z"], ORANGE);
  p.oval(60.5, 73, 2.1, 2.1, WHITE, { flat: true }).oval(60.8, 73.2, 1, 1, INK, { flat: true }).curve(["M", 69, 67.5, "Q", 72, 74, 69, 81.5], WHITE, 1.8, { flat: true });
  return p.art();
};

const shaheed: Draw = () => {
  const p = pen();
  p.shadow = [50, 42];
  // lawns, a pond, the white memorial and the palms
  p.path(["M", 6, 90, "Q", 12, 66, 50, 64, "Q", 88, 66, 94, 90, "Z"], GREEN).path(["M", 20, 82, "Q", 50, 68, 80, 82, "Q", 50, 78, 20, 82, "Z"], GREEN_L, { flat: true });
  p.oval(34, 82, 13, 4.4, SEA, { flat: true });
  p.poly([54, 78, 60, 78, 59, 30, 57, 22, 55, 30], WHITE).poly([62, 78, 67, 78, 66.2, 42, 64.5, 36, 62.8, 42], WHITE);
  p.palm(24, 78, 38, -2).palm(82, 80, 30, 2);
  return p.art();
};

const greenIsland: Draw = () => {
  const p = pen();
  p.shadow = null;
  // the round island in its ring of water: sand, lawns, a palm and the look-out tower
  p.oval(50, 76, 44, 15, SEA).oval(50, 73, 35, 11, SAND).oval(50, 71, 27, 7.5, GREEN);
  p.curve(["M", 16, 82, "Q", 22, 86, 30, 86.5], SEA_L, 1.8, { flat: true }).curve(["M", 70, 86.5, "Q", 78, 86, 84, 82], SEA_L, 1.8, { flat: true });
  p.poly([60, 70, 66, 70, 65, 36, 61, 36], CREAM).poly([57, 36, 69, 36, 67, 28, 59, 28], RED).line([63, 28, 63, 21], DARK, 1.6);
  p.palm(36, 70, 36, -2).tree(50, 71, 6.5, GREEN_D);
  return p.art();
};

const avenues: Draw = () => {
  const p = pen();
  p.shadow = [50, 44];
  // the long glass vault over the avenue, the shop fronts under it and palms at the door
  p.rect(8, 60, 84, 30, CREAM);
  p.path(["M", 16, 60, "C", 16, 16, 84, 16, 84, 60, "Z"], GLASS);
  p.curve(["M", 30, 60, "C", 31, 30, 69, 30, 70, 60], WHITE, 1.8, { flat: true }).curve(["M", 23, 60, "C", 24, 23, 76, 23, 77, 60], WHITE, 1.5, { flat: true });
  for (const x of [38, 50, 62]) p.line([x, 27.5, x, 60], WHITE, 1.4, { flat: true });
  p.rect(8, 58, 84, 5, STONE_D, { flat: true }).arch(40, 90, 20, 22, DARK);
  for (const x of [14, 26, 64, 76]) p.rect(x, 70, 9, 12, GOLD, { flat: true });
  return p.art();
};

const waterTowers: Draw = () => {
  const p = pen();
  p.shadow = [50, 40];
  // the striped mushrooms: a slim stem flaring into a wide flat cap
  const one = (x: number, top: number, w: number) => {
    p.path(["M", x - 4, 90, "L", x + 4, 90, "L", x + 2.4, top + 22, "Q", x + 6, top + 10, x + w, top + 5, "L", x + w, top, "L", x - w, top, "L", x - w, top + 5, "Q", x - 6, top + 10, x - 2.4, top + 22, "Z"], WHITE);
    for (const k of [-0.72, -0.24, 0.24, 0.72]) p.poly([x + k * w - w * 0.12, top, x + k * w + w * 0.12, top, x + k * w * 0.42 + 1.4, top + 15, x + k * w * 0.42 - 1.4, top + 15], BLUE, { flat: true });
    p.line([x - w, top + 2.5, x + w, top + 2.5], BLUE_D, 1.6, { flat: true });
  };
  one(24, 40, 15); one(76, 46, 14); one(50, 22, 19);
  return p.art();
};

const stadium: Draw = () => {
  const p = pen();
  p.shadow = [50, 44];
  // the bowl of stands round the pitch, and the floodlights
  for (const x of [14, 86]) { p.line([x, 62, x, 22], DARK, 2.4); p.rect(x - 6, 15, 12, 8, WHITE).line([x - 4, 19, x + 4, 19], GOLD, 2.4, { flat: true }); }
  p.oval(50, 66, 42, 23, STEEL).oval(50, 68, 34, 16.5, WHITE, { flat: true }).oval(50, 70, 24, 10.5, GREEN, { flat: true });
  p.line([50, 59.5, 50, 80.5], WHITE, 1.3, { flat: true }).oval(50, 70, 4.5, 2.4, "", { line: WHITE, width: 1.3, flat: true });
  p.path(["M", 8, 66, "C", 8, 36, 92, 36, 92, 66, "C", 84, 46, 16, 46, 8, 66, "Z"], RED, { flat: true });
  return p.art();
};

const redFort: Draw = () => {
  const p = pen();
  p.shadow = [50, 42];
  // mud walls with their notched top, a round tower at each corner, the gate
  p.rect(20, 52, 60, 38, CLAY);
  for (let x = 22; x < 78; x += 9) p.rect(x, 46, 5, 6, CLAY);
  for (const x of [8, 72]) { p.rect(x, 38, 20, 52, CLAY); for (const k of [0, 7.5, 15]) p.rect(x + k, 32, 5, 6, CLAY); p.rect(x + 7.5, 50, 5, 9, CLAY_D, { flat: true }); }
  p.arch(41, 90, 18, 26, WOOD_D, true).line([50, 66, 50, 90], WOOD, 1.4, { flat: true });
  p.line([20, 60, 80, 60], CLAY_D, 1.5, { flat: true });
  return p.art();
};

const failaka: Draw = () => {
  const p = pen();
  p.shadow = null;
  // the island's old stones, and the ferry coming in
  p.oval(50, 80, 44, 12, SEA).path(["M", 10, 78, "Q", 34, 58, 66, 76, "Q", 40, 86, 10, 78, "Z"], SAND);
  p.rect(18, 46, 7, 28, CREAM).rect(16, 42, 11, 5, STONE).rect(31, 54, 7, 21, CREAM).poly([29.5, 54, 39.5, 54, 38, 49, 33, 51], STONE).rect(44, 64, 12, 6, STONE).rect(14, 73, 28, 4.5, STONE);
  p.poly([58, 78, 94, 78, 90, 88, 62, 88], WHITE).rect(66, 68, 20, 10, CREAM).rect(69, 71, 4, 4, BLUE, { flat: true }).rect(76, 71, 4, 4, BLUE, { flat: true }).rect(76, 60, 6, 8, RED);
  p.line([60, 83, 92, 83], BLUE, 1.8, { flat: true });
  return p.art();
};

const kubbar: Draw = () => {
  const p = pen();
  p.shadow = null;
  // a ring of white sand in clear water, scrub in the middle, the light tower
  p.oval(50, 74, 44, 17, SEA).oval(50, 73, 36, 12.5, SEA_L, { flat: true }).oval(50, 72, 28, 9, SAND).oval(46, 71, 17, 4.6, GREEN_L, { flat: true });
  p.poly([55, 72, 65, 72, 62.6, 22, 57.4, 22], WHITE);
  for (const y of [32, 46, 60]) p.poly([56.9 - (y - 22) * 0.048, y, 63.1 + (y - 22) * 0.048, y, 63.4 + (y - 22) * 0.048, y + 6, 56.6 - (y - 22) * 0.048, y + 6], RED, { flat: true });
  p.rect(55, 14, 10, 8, GOLD).poly([54, 14, 66, 14, 60, 7], DARK);
  return p.art();
};

const causeway: Draw = () => {
  const p = pen();
  p.shadow = null;
  p.water(78, 4, 96);
  // the long deck over the bay on its piers, and the tall mast with its fan of cables
  for (const x of [14, 30, 70, 86]) p.rect(x - 2, 62, 4, 20, STEEL);
  p.poly([46, 82, 54, 82, 52, 8, 48, 8], WHITE);
  for (const dx of [12, 23, 34]) { p.line([50, 12 + dx * 0.3, 50 - dx, 57], STEEL_D, 1.3, { flat: true }); p.line([50, 12 + dx * 0.3, 50 + dx, 57], STEEL_D, 1.3, { flat: true }); }
  p.path(["M", 2, 64, "Q", 50, 50, 98, 64, "L", 98, 69, "Q", 50, 55, 2, 69, "Z"], CREAM).curve(["M", 4, 65.5, "Q", 50, 51.5, 96, 65.5], RED, 1.6, { flat: true });
  return p.art();
};

const ridge: Draw = () => {
  const p = pen();
  p.shadow = [50, 44];
  // the long scarp over the bay: a steep face in bands of rock, the plain running back from its top
  p.path(["M", 6, 90, "L", 20, 50, "L", 40, 44, "L", 54, 30, "L", 78, 28, "L", 94, 60, "L", 94, 90, "Z"], SAND_D);
  p.path(["M", 20, 50, "L", 40, 44, "L", 54, 30, "L", 78, 28, "L", 70, 40, "L", 52, 44, "L", 40, 56, "L", 24, 60, "Z"], SAND, { flat: true });
  p.line([14, 70, 34, 66, 50, 58, 72, 52, 90, 56], CLAY, 1.8, { flat: true }).line([10, 80, 36, 77, 54, 70, 76, 66, 92, 70], CLAY_D, 1.8, { flat: true });
  p.oval(82, 16, 8, 8, GOLD);
  return p.art();
};

const airport: Draw = () => {
  const p = pen();
  p.shadow = [50, 26];
  // an airliner climbing
  const rot = (pts: number[]): number[] => { const o: number[] = [], c = Math.cos(-0.72), s = Math.sin(-0.72); for (let k = 0; k < pts.length; k += 2) { const x = pts[k]! - 50, y = pts[k + 1]! - 50; o.push(50 + x * c - y * s, 48 + x * s + y * c); } return o; };
  p.poly(rot([38, 52, 62, 52, 88, 66, 88, 73, 56, 64, 44, 64, 12, 73, 12, 66]), STEEL);
  p.poly(rot([42, 84, 58, 84, 66, 90, 66, 94, 50, 91, 34, 94, 34, 90]), STEEL);
  p.path(["M", ...rot([44, 90]), "L", ...rot([44, 22]), "Q", ...rot([44, 8]), ...rot([50, 6]), "Q", ...rot([56, 8]), ...rot([56, 22]), "L", ...rot([56, 90]), "Q", ...rot([50, 95]), ...rot([44, 90]), "Z"], WHITE);
  p.poly(rot([46, 14, 54, 14, 55, 19, 45, 19]), BLUE_D, { flat: true }).poly(rot([47, 74, 53, 74, 53, 92, 47, 92]), BLUE, { flat: true });
  return p.art();
};

const airbase: Draw = () => {
  const p = pen();
  p.shadow = [50, 24];
  // a fighter climbing, its burner lit
  const rot = (pts: number[]): number[] => { const o: number[] = [], c = Math.cos(0.62), s = Math.sin(0.62); for (let k = 0; k < pts.length; k += 2) { const x = pts[k]! - 50, y = pts[k + 1]! - 47; o.push(50 + x * c - y * s, 48 + x * s + y * c); } return o; };
  p.poly(rot([46, 82, 54, 82, 50, 99]), ORANGE).poly(rot([48, 82, 52, 82, 50, 91]), GOLD, { flat: true });
  p.poly(rot([50, 34, 57, 42, 88, 66, 88, 72, 57, 70, 43, 70, 12, 72, 12, 66, 43, 42]), STEEL);
  p.poly(rot([45, 72, 55, 72, 71, 84, 71, 88, 54, 84, 46, 84, 29, 88, 29, 84]), STEEL);
  p.path(["M", ...rot([44, 82]), "L", ...rot([44, 30]), "Q", ...rot([46, 12]), ...rot([50, 3]), "Q", ...rot([54, 12]), ...rot([56, 30]), "L", ...rot([56, 82]), "Z"], STEEL_D);
  p.path(["M", ...rot([47.5, 34]), "Q", ...rot([47, 24]), ...rot([50, 17]), "Q", ...rot([53, 24]), ...rot([52.5, 34]), "Z"], GOLD, { flat: true });
  p.poly(rot([48.8, 56, 51.2, 56, 51.2, 82, 48.8, 82]), DARK, { flat: true });
  return p.art();
};

const range: Draw = () => {
  const p = pen();
  p.shadow = [50, 34];
  // a round target on two legs, a red flag by it
  p.poly([30, 60, 36, 60, 30, 96, 24, 96], WOOD).poly([64, 60, 70, 60, 76, 96, 70, 96], WOOD);
  p.oval(50, 48, 35, 35, CREAM).oval(50, 48, 25.5, 25.5, RED, { flat: true }).oval(50, 48, 16.5, 16.5, CREAM, { flat: true }).oval(50, 48, 8, 8, RED, { flat: true });
  p.oval(61, 38, 2.4, 2.4, DARK, { flat: true }).oval(43, 57, 2.4, 2.4, DARK, { flat: true });
  p.line([88, 96, 88, 14], STEEL_D, 4).poly([88, 14, 66, 21, 88, 30], ORANGE);
  return p.art();
};

const oil: Draw = () => {
  const p = pen();
  p.shadow = [50, 40];
  // a flare burning at the top of its stack, a tank, and a pump nodding beside it
  p.rect(60, 62, 30, 28, STEEL).line([60, 70, 90, 70], STEEL_D, 1.5, { flat: true }).line([60, 79, 90, 79], STEEL_D, 1.5, { flat: true });
  p.poly([27, 90, 35, 90, 33, 36, 29, 36], DARK);
  p.path(["M", 31, 38, "C", 18, 30, 24, 18, 30, 6, "C", 32, 16, 44, 20, 39, 32, "C", 38, 36, 34, 38, 31, 38, "Z"], ORANGE);
  p.path(["M", 31, 36, "C", 25, 31, 28, 24, 31, 18, "C", 32, 24, 37, 27, 35, 32, "C", 34, 35, 33, 36, 31, 36, "Z"], GOLD, { flat: true });
  p.line([44, 90, 50, 64, 56, 90], DARK, 2.4).line([40, 70, 58, 60], DARK, 3).poly([55, 56, 61, 58, 60, 66, 56, 64], DARK);
  return p.art();
};

const camp: Draw = () => {
  const p = pen();
  p.shadow = [50, 42];
  // a long desert tent on its poles, a woven band along it, the flap open
  p.line([10, 90, 22, 52], WOOD_D, 1.6).line([90, 90, 78, 52], WOOD_D, 1.6);
  p.poly([12, 88, 22, 54, 50, 40, 78, 54, 88, 88], CREAM);
  p.poly([22, 54, 50, 40, 78, 54, 76.5, 60, 50, 46.5, 23.5, 60], RED, { flat: true }).line([24, 62, 50, 49, 76, 62], INK, 1.3, { flat: true });
  p.poly([40, 88, 50, 58, 60, 88], DARK, { flat: true }).line([50, 40, 50, 30], WOOD_D, 1.8).poly([50, 29, 62, 32.5, 50, 36], RED);
  return p.art();
};

const camel: Draw = () => {
  const p = pen();
  p.shadow = [48, 34];
  const C = "#cf9f5e", CD = "#a97a40";
  // a camel by the pen's rail
  for (const x of [8, 92]) p.line([x, 90, x, 66], WOOD, 3);
  p.line([8, 72, 92, 72], WOOD, 2.6).line([8, 82, 92, 82], WOOD, 2.6);
  for (const x of [30, 38, 58, 65]) p.poly([x, 60, x + 5, 60, x + 4.2, 90, x + 0.8, 90], x === 38 || x === 58 ? CD : C);
  p.path(["M", 66, 54, "Q", 74, 44, 76, 24, "L", 83, 25, "Q", 82, 50, 72, 64, "Z"], C);
  p.oval(48, 55, 23, 12.5, C).oval(46, 42, 11, 10, C).path(["M", 74, 26, "Q", 76, 17, 86, 19, "Q", 93, 21, 92, 27, "Q", 84, 31, 75, 30, "Z"], C);
  p.oval(85.5, 23, 1.4, 1.4, INK, { flat: true }).curve(["M", 26, 52, "Q", 20, 60, 22, 70], CD, 2.2);
  return p.art();
};

const farm: Draw = () => {
  const p = pen();
  p.shadow = [50, 44];
  // rows of green under the sun, a plastic tunnel, a palm at the edge
  p.poly([4, 90, 30, 58, 96, 58, 96, 90], GREEN);
  for (const k of [0, 1, 2, 3]) p.poly([10 + k * 23, 90, 33 + k * 17, 58, 40 + k * 17, 58, 20 + k * 23, 90], GREEN_L, { flat: true });
  p.path(["M", 46, 62, "C", 46, 38, 90, 38, 90, 62, "Z"], WHITE);
  for (const x of [57, 68, 79]) p.curve(["M", x, 62, "C", x, 46, x + 0.01, 46, x, 44.5], STEEL_D, 1.4, { flat: true });
  p.palm(22, 62, 38, -2);
  return p.art();
};

const border: Draw = () => {
  const p = pen();
  p.shadow = [50, 42];
  // the guard's box, the striped bar across the road, the flag
  p.rect(12, 54, 26, 36, CREAM).rect(8, 46, 34, 9, GREEN_D).rect(17, 62, 10, 11, GLASS, { flat: true });
  p.line([64, 90, 64, 12], DARK, 2.6).flag(65.5, 12, 24, 15);
  p.rect(40, 66, 54, 7, WHITE);
  for (const x of [46, 62, 78]) p.poly([x, 66, x + 8, 66, x + 5, 73, x - 3, 73], RED, { flat: true });
  p.rect(36, 62, 7, 28, DARK);
  return p.art();
};

const port: Draw = () => {
  const p = pen();
  p.shadow = null;
  p.water(80);
  // a quay crane over a ship's boxes
  p.line([24, 80, 24, 26], BLUE_D, 3.6).line([44, 80, 44, 26], BLUE_D, 3.6).line([24, 62, 44, 44], BLUE_D, 2).line([24, 44, 44, 62], BLUE_D, 2);
  p.rect(14, 22, 76, 6, BLUE).line([34, 22, 34, 8], BLUE_D, 3).line([34, 9, 16, 22], DARK, 1.4).line([34, 9, 84, 22], DARK, 1.4);
  p.line([70, 28, 70, 42], DARK, 1.4).rect(64, 42, 12, 8, ORANGE);
  p.poly([50, 70, 96, 70, 92, 84, 54, 84], DARK);
  p.rect(56, 60, 11, 10, RED).rect(68, 60, 11, 10, GREEN).rect(80, 60, 11, 10, GOLD);
  return p.art();
};

const kout: Draw = () => {
  const p = pen();
  p.shadow = null;
  p.water(78);
  // the arcades by the water under their pointed roofs, and the fountain playing in the basin
  p.rect(8, 52, 54, 28, STONE);
  for (const x of [8, 26, 44]) p.poly([x, 52, x + 9, 34, x + 18, 52], CLAY);
  for (const x of [12, 30, 48]) p.arch(x, 80, 10, 18, DARK);
  for (const [x, h] of [[72, 40], [82, 54], [92, 40]] as const) p.curve(["M", x, 80, "Q", x - 6, 80 - h, x - 10, 80 - h * 0.5], WHITE, 2.6).curve(["M", x, 80, "Q", x + 5, 80 - h * 0.9, x + 9, 80 - h * 0.45], SEA_L, 2.2);
  return p.art();
};

const canals: Draw = () => {
  const p = pen();
  p.shadow = [50, 44];
  // sand cut by winding water, a house on each bank
  p.oval(50, 70, 44, 22, SAND);
  p.path(["M", 22, 54, "C", 50, 56, 34, 76, 60, 76, "C", 76, 76, 74, 62, 92, 64, "L", 93, 72, "C", 80, 70, 82, 86, 60, 86, "C", 24, 86, 44, 64, 14, 64, "Z"], SEA, { flat: true });
  p.rect(56, 50, 18, 13, WHITE).poly([53, 50, 65, 40, 77, 50], RED).rect(62, 55, 5, 8, WOOD, { flat: true });
  p.rect(22, 70, 15, 11, WHITE).poly([19.5, 70, 29.5, 62, 39.5, 70], RED);
  p.palm(84, 58, 30, 2);
  return p.art();
};

const giraffe: Draw = () => {
  const p = pen();
  p.shadow = [46, 30];
  const Y = "#f2c14e", B = "#b8762a";
  // a giraffe over the trees
  p.tree(80, 90, 12, GREEN_D);
  for (const x of [26, 34, 50, 57]) p.poly([x, 60, x + 4.6, 60, x + 4, 90, x + 0.6, 90], Y);
  p.path(["M", 22, 56, "Q", 22, 46, 34, 46, "L", 54, 46, "Q", 64, 48, 62, 62, "L", 24, 64, "Z"], Y);
  p.poly([50, 50, 62, 54, 74, 22, 66, 18], Y);
  p.path(["M", 64, 20, "Q", 68, 10, 78, 12, "L", 90, 17, "Q", 92, 22, 86, 24, "L", 72, 25, "Z"], Y).line([70, 12, 69, 5], B, 2).line([75, 12, 76, 5], B, 2);
  for (const [x, y] of [[30, 53], [40, 57], [48, 51], [56, 58], [60, 44], [65, 34], [69, 26]] as const) p.oval(x, y, 3, 2.6, B, { flat: true });
  p.oval(80, 17, 1.3, 1.3, INK, { flat: true }).curve(["M", 22, 54, "Q", 16, 62, 18, 72], B, 2);
  return p.art();
};

const fountain: Draw = () => {
  const p = pen();
  p.shadow = [50, 44];
  // jets leaping from a round basin
  for (const [x, h, w] of [[50, 66, 0], [36, 46, -16], [64, 46, 16], [26, 28, -22], [74, 28, 22]] as const) p.curve(["M", x, 78, "Q", x + w * 0.1, 78 - h, x + w, 78 - h * 0.35], x === 50 ? WHITE : SEA_L, x === 50 ? 4 : 3);
  p.path(["M", 44, 20, "Q", 50, 6, 56, 20, "Q", 50, 26, 44, 20, "Z"], WHITE);
  p.oval(50, 80, 40, 9.5, STONE).oval(50, 79, 34, 6.5, SEA, { flat: true });
  return p.art();
};

const slide: Draw = () => {
  const p = pen();
  p.shadow = [50, 44];
  // a water slide winding down from its tower into the pool
  p.rect(12, 22, 18, 68, STEEL).poly([8, 22, 21, 10, 34, 22], RED);
  for (const y of [36, 50, 64, 78]) p.line([12, y, 30, y], STEEL_D, 1.6, { flat: true });
  p.curve(["M", 30, 30, "C", 66, 28, 70, 46, 48, 52, "C", 30, 58, 44, 74, 72, 76], GOLD, 7).curve(["M", 30, 30, "C", 66, 28, 70, 46, 48, 52, "C", 30, 58, 44, 74, 72, 76], ORANGE, 2.2, { flat: true });
  p.oval(70, 84, 24, 7, SEA).curve(["M", 60, 84, "Q", 66, 80, 72, 84, "Q", 78, 88, 84, 84], SEA_L, 1.8, { flat: true });
  return p.art();
};

const golf: Draw = () => {
  const p = pen();
  p.shadow = [50, 44];
  // a green, the pin and its flag, a ball
  p.path(["M", 4, 90, "Q", 20, 60, 56, 62, "Q", 86, 62, 96, 90, "Z"], GREEN).oval(50, 80, 24, 6, GREEN_L, { flat: true }).oval(56, 80, 4, 1.8, DARK, { flat: true });
  p.line([56, 80, 56, 16], WHITE, 2.6).poly([57, 16, 82, 24, 57, 33], RED).oval(32, 78, 4, 4, WHITE);
  return p.art();
};

const reserve: Draw = () => {
  const p = pen();
  p.shadow = null;
  // a flamingo wading among the reeds
  p.oval(50, 82, 44, 10, SEA).curve(["M", 56, 84, "Q", 62, 81, 68, 84], SEA_L, 1.8, { flat: true });
  for (const [x, h, l] of [[12, 40, -3], [19, 52, 1], [26, 34, 3], [84, 38, 3], [90, 28, -2]] as const) p.curve(["M", x, 86, "Q", x + l, 86 - h * 0.5, x + l * 2, 86 - h], GREEN_D, 3);
  p.oval(19.8, 32, 2.6, 6, WOOD).oval(88.5, 46, 2.4, 5, WOOD);
  p.line([50, 82, 50, 60], PINK, 2).line([58, 82, 56, 60], PINK, 2);
  p.oval(52, 52, 15, 10, PINK).path(["M", 62, 50, "C", 76, 46, 58, 30, 66, 20, "C", 70, 14, 78, 16, 78, 22, "L", 73, 22, "C", 72, 20, 70, 21, 70, 24, "C", 66, 34, 84, 46, 64, 58, "Z"], PINK);
  p.poly([77, 19, 86, 23, 78, 25.5], INK).oval(73.5, 19.6, 1.1, 1.1, INK, { flat: true }).path(["M", 40, 50, "Q", 50, 44, 60, 52, "Q", 50, 56, 40, 50, "Z"], WHITE, { flat: true });
  return p.art();
};

const sail: Draw = () => {
  const p = pen();
  p.shadow = null;
  p.water(80);
  // a sailing boat
  p.line([48, 76, 48, 8], DARK, 2.4);
  p.path(["M", 51, 12, "Q", 80, 40, 84, 66, "L", 51, 66, "Z"], WHITE).path(["M", 45, 20, "Q", 24, 44, 18, 66, "L", 45, 66, "Z"], BLUE_L);
  p.path(["M", 12, 70, "L", 90, 70, "Q", 84, 84, 70, 84, "L", 26, 84, "Q", 16, 80, 12, 70, "Z"], BLUE_D).line([15, 73.5, 88, 73.5], WHITE, 1.8, { flat: true });
  return p.art();
};

const ferry: Draw = () => {
  const p = pen();
  p.shadow = null;
  p.water(80);
  // the island ferry: a white hull, two decks of windows, a red funnel
  p.rect(54, 24, 10, 18, RED).rect(54, 24, 10, 5, DARK, { flat: true });
  p.rect(28, 40, 46, 14, WHITE).rect(20, 54, 62, 12, CREAM);
  for (const x of [33, 43, 53, 63]) p.rect(x, 44, 6, 6, BLUE, { flat: true });
  for (const x of [25, 35, 45, 55, 65, 73]) p.rect(x, 57, 5, 5, BLUE, { flat: true });
  p.path(["M", 8, 64, "L", 94, 64, "Q", 90, 80, 78, 84, "L", 22, 84, "Q", 12, 78, 8, 64, "Z"], WHITE).line([11, 70, 92, 70], BLUE, 2.4, { flat: true });
  return p.art();
};

const fish: Draw = () => {
  const p = pen();
  p.shadow = [50, 40];
  // the day's catch under the market's awning
  p.line([14, 90, 14, 20], WOOD, 3).line([86, 90, 86, 20], WOOD, 3);
  p.path(["M", 8, 12, "L", 92, 12, "L", 92, 24, "Q", 85, 31, 78, 24, "Q", 71, 31, 64, 24, "Q", 57, 31, 50, 24, "Q", 43, 31, 36, 24, "Q", 29, 31, 22, 24, "Q", 15, 31, 8, 24, "Z"], BLUE);
  for (const x of [22, 50, 78]) p.poly([x, 12, x + 14, 12, x + 14, 24, x + 7, 28, x, 24], WHITE, { flat: true });
  p.rect(10, 74, 80, 16, STONE);
  p.path(["M", 22, 56, "Q", 42, 36, 66, 54, "L", 80, 42, "L", 80, 70, "L", 66, 58, "Q", 42, 76, 22, 56, "Z"], STEEL);
  p.path(["M", 26, 56, "Q", 42, 42, 60, 54, "Q", 42, 50, 26, 56, "Z"], BLUE_L, { flat: true }).oval(32, 54.5, 2, 2, INK, { flat: true }).curve(["M", 40, 49, "Q", 43, 56, 40, 64], STEEL_D, 1.6, { flat: true });
  return p.art();
};

const beach: Draw = () => {
  const p = pen();
  p.shadow = null;
  // a sunshade on the sand at the water's edge
  p.oval(50, 82, 44, 10, SEA).path(["M", 8, 84, "Q", 30, 66, 74, 76, "Q", 50, 92, 8, 84, "Z"], SAND);
  p.line([44, 80, 52, 30], WOOD_D, 2.4);
  p.path(["M", 18, 44, "Q", 24, 14, 56, 14, "Q", 84, 18, 88, 46, "Q", 52, 30, 18, 44, "Z"], RED);
  p.path(["M", 36, 36, "Q", 40, 18, 56, 14, "Q", 60, 22, 60, 33, "Q", 48, 32, 36, 36, "Z"], WHITE, { flat: true });
  p.oval(74, 26, 7, 7, GOLD);
  return p.art();
};

// ---- the kinds: one drawing for every place of a kind ---------------------------------------------

const tower = (seed: number): Draw => () => {
  const p = pen();
  p.shadow = [50, 28];
  // a tower of glass among its neighbours
  const v = seed % 3;
  p.rect(18, 50, 20, 40, STEEL).rect(66, 42, 18, 48, STEEL);
  for (const y of [56, 64, 72, 80]) p.line([21, y, 35, y], GLASS_D, 2, { flat: true });
  for (const y of [48, 56, 64, 72, 80]) p.line([69, y, 81, y], GLASS_D, 2, { flat: true });
  p.poly(v === 0 ? [36, 90, 66, 90, 66, 12, 36, 22] : v === 1 ? [36, 90, 66, 90, 66, 24, 58, 24, 58, 10, 44, 10, 44, 24, 36, 24] : [36, 90, 66, 90, 62, 14, 51, 6, 40, 14], GLASS);
  p.poly(v === 0 ? [51, 90, 66, 90, 66, 12, 51, 17] : v === 1 ? [51, 90, 66, 90, 66, 24, 58, 24, 58, 10, 51, 10] : [51, 90, 66, 90, 62, 14, 51, 6], GLASS_D, { flat: true });
  for (const y of [32, 44, 56, 68, 80]) p.line([38, y, 64, y], WHITE, 1.4, { flat: true });
  return p.art();
};

const nbk: Draw = () => {
  const p = pen();
  p.shadow = [50, 24];
  // a tall shell of ribs, open down its glass side
  p.path(["M", 34, 90, "C", 28, 58, 36, 22, 62, 6, "C", 68, 34, 70, 64, 66, 90, "Z"], CREAM);
  p.path(["M", 50, 90, "C", 48, 60, 52, 28, 62, 6, "C", 68, 34, 70, 64, 66, 90, "Z"], GLASS_D, { flat: true });
  for (const [y, x0, x1] of [[26, 42.5, 53.5], [38, 37.5, 51], [50, 34.5, 49.8], [62, 33.2, 49.4], [74, 33, 49.6]] as const) p.line([x0, y, x1, y - 5], STONE_D, 2.4, { flat: true });
  for (const y of [36, 50, 64, 78]) p.line([54, y, 66, y], WHITE, 1.4, { flat: true });
  return p.art();
};

const cbk: Draw = () => {
  const p = pen();
  p.shadow = [50, 34];
  // a pyramid drawn up tall: one side of stone, one a net of glass
  p.poly([16, 90, 50, 6, 84, 90], STONE).poly([42, 90, 50, 6, 84, 90], GLASS, { flat: true });
  for (const [x0, y0, x1, y1] of [[47.5, 32, 60.5, 32], [45.6, 52, 68.6, 52], [43.8, 71, 76.3, 71], [47.5, 32, 68.6, 52], [60.5, 32, 45.6, 52], [45.6, 52, 76.3, 71], [68.6, 52, 43.8, 71], [43.8, 71, 60, 90], [76.3, 71, 60, 90]] as const) p.line([x0, y0, x1, y1], WHITE, 1.7, { flat: true });
  return p.art();
};

const arraya: Draw = () => {
  const p = pen();
  p.shadow = [50, 24];
  // straight and slim, a crown of steps and a mast
  p.line([50, 22, 50, 5], STEEL_D, 3).rect(33, 34, 34, 56, STONE).poly([38, 34, 38, 27, 44, 27, 44, 20, 56, 20, 56, 27, 62, 27, 62, 34], CREAM);
  for (const x of [38, 47.5, 57]) p.rect(x, 40, 5, 44, GLASS_D, { flat: true });
  return p.art();
};

const tijaria: Draw = () => {
  const p = pen();
  p.shadow = [50, 24];
  // a glass tower with gardens winding up it
  p.rect(32, 12, 36, 78, GLASS);
  for (const y of [76, 57, 38, 19]) p.poly([32, y, 68, y - 8, 68, y - 1, 32, y + 7], GREEN, { flat: true });
  p.rect(32, 12, 36, 4, WHITE, { flat: true }).line([50, 18, 50, 88], GLASS_D, 1.6, { flat: true });
  return p.art();
};

const boursa: Draw = () => {
  const p = pen();
  p.shadow = [50, 42];
  // the stock exchange: a big stone hall, the day's prices climbing across its board
  p.rect(10, 26, 14, 64, STONE).rect(76, 26, 14, 64, STONE).rect(18, 34, 64, 56, CREAM);
  p.rect(23, 38, 54, 32, INK, { flat: true });
  p.line([28, 63, 38, 55, 47, 59, 58, 48, 68, 44], GREEN_L, 3.6, { flat: true }).poly([64, 40.5, 73.5, 41, 69, 49.5], GREEN_L, { flat: true });
  for (const x of [27, 45, 63]) p.rect(x, 76, 10, 14, GLASS_D, { flat: true });
  return p.art();
};

const civic: Draw = () => {
  const p = pen();
  p.shadow = [50, 40];
  // a hall with a dome and a flag: a place of note
  p.rect(14, 54, 72, 36, CREAM).rect(10, 48, 80, 7, STONE);
  p.path(["M", 34, 48, "C", 34, 26, 66, 26, 66, 48, "Z"], GOLD).line([50, 31.5, 50, 8], DARK, 2).poly([51, 8, 68, 12.5, 51, 17], RED);
  for (const x of [20, 34, 60, 74]) p.rect(x, 58, 6, 32, WHITE, { flat: true });
  p.arch(44, 90, 12, 24, DARK);
  return p.art();
};

const museum: Draw = () => {
  const p = pen();
  p.shadow = [50, 42];
  // steps, a row of columns, a gable over them
  p.rect(8, 82, 84, 8, STONE).rect(14, 46, 72, 36, CREAM).poly([8, 46, 50, 16, 92, 46], STONE);
  p.poly([24, 42, 50, 24, 76, 42], CREAM, { flat: true }).oval(50, 35.5, 4.2, 4.2, GOLD, { flat: true });
  for (const x of [18, 32, 46, 60, 74]) p.rect(x, 50, 8, 32, WHITE, { flat: true }).line([x, 50, x + 8, 50], STONE_D, 1.6, { flat: true });
  p.rect(10, 44, 80, 5, STONE_D, { flat: true });
  return p.art();
};

const heritage: Draw = () => {
  const p = pen();
  p.shadow = [50, 42];
  // an old house of coral stone: a wind tower, wooden spouts along the roof, a carved door
  p.rect(60, 26, 18, 34, STONE).rect(58, 22, 22, 6, STONE_D);
  for (const x of [63.5, 69, 74.5]) p.line([x, 32, x, 48], DARK, 2.2, { flat: true });
  p.rect(12, 50, 76, 40, STONE).rect(10, 46, 80, 6, CREAM);
  for (const x of [22, 44]) p.line([x, 56, x, 62], WOOD, 2.6, { flat: true });
  p.arch(28, 90, 16, 28, WOOD, true).line([36, 64, 36, 90], WOOD_D, 1.4, { flat: true }).oval(33.4, 78, 1.2, 1.2, GOLD, { flat: true });
  p.rect(58, 62, 18, 14, WOOD_D, { flat: true }).line([67, 62, 67, 76], WOOD, 1.4, { flat: true }).line([58, 69, 76, 69], WOOD, 1.4, { flat: true });
  return p.art();
};

const ruins: Draw = () => {
  const p = pen();
  p.shadow = [50, 42];
  // broken columns and fallen stones
  p.path(["M", 6, 90, "Q", 50, 74, 94, 90, "Z"], SAND);
  p.rect(18, 36, 10, 46, CREAM).rect(15, 30, 16, 7, STONE).rect(40, 50, 10, 34, CREAM).poly([38, 50, 52, 50, 50, 43, 44, 46, 40, 42], STONE);
  p.rect(60, 30, 10, 54, CREAM).rect(57, 24, 16, 7, STONE).rect(15, 26, 58, 5, STONE_D);
  p.poly([76, 84, 90, 84, 88, 74, 79, 73], STONE).rect(28, 80, 14, 6, STONE);
  for (const x of [23, 45, 65]) p.line([x, 54, x, 78], STONE_D, 1.5, { flat: true });
  return p.art();
};

const park: Draw = () => {
  const p = pen();
  p.shadow = [50, 42];
  // a lawn with a palm and a shade tree
  p.path(["M", 6, 90, "Q", 14, 70, 50, 70, "Q", 86, 70, 94, 90, "Z"], GREEN_L);
  p.tree(68, 82, 13).palm(32, 82, 46, -2);
  return p.art();
};

const island: Draw = () => {
  const p = pen();
  p.shadow = null;
  // a low island of sand with its palms
  p.oval(50, 78, 44, 14, SEA).path(["M", 14, 78, "Q", 50, 56, 86, 78, "Q", 50, 88, 14, 78, "Z"], SAND);
  p.curve(["M", 14, 86, "Q", 20, 89, 28, 89], SEA_L, 1.8, { flat: true }).curve(["M", 72, 89, "Q", 80, 89, 86, 86], SEA_L, 1.8, { flat: true });
  p.palm(42, 72, 44, -4).palm(60, 74, 30, 4);
  return p.art();
};

const mall: Draw = () => {
  const p = pen();
  p.shadow = [50, 44];
  // a big shop: a glass front under a canopy, bags in the window
  p.rect(8, 40, 84, 50, CREAM).rect(8, 34, 84, 8, STONE_D);
  p.rect(14, 50, 72, 40, GLASS, { flat: true }).poly([32, 50, 68, 50, 74, 60, 26, 60], RED).arch(41, 90, 18, 24, DARK);
  for (const [x, c] of [[18, GOLD], [66, ORANGE]] as const) { p.rect(x, 72, 14, 14, c, { flat: true }); p.curve(["M", x + 3.5, 72, "Q", x + 7, 63, x + 10.5, 72], INK, 1.5, { flat: true }); }
  p.poly([42, 34, 50, 22, 58, 34], GOLD);
  return p.art();
};

const market: Draw = () => {
  const p = pen();
  p.shadow = [50, 42];
  // a stall: a striped awning on its posts, baskets of fruit on the counter
  p.line([14, 90, 14, 34], WOOD, 3).line([86, 90, 86, 34], WOOD, 3);
  p.path(["M", 6, 22, "L", 94, 22, "L", 94, 38, "Q", 86.5, 46, 79, 38, "Q", 71.5, 46, 64, 38, "Q", 57, 46, 50, 38, "Q", 43, 46, 36, 38, "Q", 28.5, 46, 21, 38, "Q", 13.5, 46, 6, 38, "Z"], RED);
  for (const x of [21, 50, 79]) p.poly([x, 22, x + 15, 22, x + 15, 38, x + 7.5, 42, x, 38], WHITE, { flat: true });
  p.rect(10, 68, 80, 22, WOOD);
  for (const [x, c] of [[24, ORANGE], [50, GREEN], [76, GOLD]] as const) { p.path(["M", x - 10, 68, "Q", x, 52, x + 10, 68, "Z"], c); p.oval(x - 3, 62, 2, 1.6, WHITE, { flat: true }); }
  return p.art();
};

const fuel: Draw = () => {
  const p = pen();
  p.shadow = [50, 40];
  // a pump under the station's roof
  p.rect(6, 14, 88, 9, RED).line([16, 23, 16, 90], STEEL_D, 3.4).line([84, 23, 84, 90], STEEL_D, 3.4);
  p.rect(34, 40, 26, 50, WHITE).rect(34, 40, 26, 8, RED, { flat: true }).rect(38.5, 53, 17, 11, DARK, { flat: true }).line([41, 58.5, 53, 58.5], GREEN_L, 1.8, { flat: true });
  p.curve(["M", 60, 56, "C", 76, 56, 74, 86, 66, 84, "C", 61, 82, 64, 70, 62, 66], DARK, 2.6).rect(59, 60, 5, 8, DARK);
  return p.art();
};

const town: Draw = () => {
  const p = pen();
  p.shadow = [50, 40];
  // a few flat-roofed houses and a palm
  p.rect(10, 58, 28, 32, CREAM).rect(8, 54, 32, 5, STONE_D).rect(36, 44, 28, 46, STONE).rect(34, 40, 32, 5, STONE_D).rect(62, 62, 26, 28, CREAM).rect(60, 58, 30, 5, STONE_D);
  for (const [x, y] of [[16, 66], [26, 66], [42, 52], [54, 52], [42, 66], [54, 66], [68, 70], [78, 70]] as const) p.rect(x, y, 5, 7, GLASS_D, { flat: true });
  p.arch(46, 90, 8, 14, WOOD, true).palm(82, 60, 30, 2);
  return p.art();
};

const city: Draw = () => {
  const p = pen();
  p.shadow = [50, 42];
  // the skyline: towers of glass and stone, shoulder to shoulder
  p.rect(8, 56, 16, 34, STEEL).rect(76, 50, 16, 40, STEEL).rect(22, 38, 18, 52, STONE).poly([58, 90, 78, 90, 78, 30, 68, 20, 58, 30], GLASS).poly([38, 90, 60, 90, 60, 18, 49, 6, 38, 18], GLASS_D);
  for (const y of [28, 40, 52, 64, 76]) p.line([41, y, 57, y], WHITE, 1.4, { flat: true });
  for (const y of [40, 52, 64, 76]) p.line([61, y, 75, y], WHITE, 1.4, { flat: true });
  for (const y of [46, 56, 66, 76]) p.line([25, y, 37, y], STONE_D, 1.8, { flat: true });
  return p.art();
};

const bus: Draw = () => {
  const p = pen();
  p.shadow = [50, 42];
  // a city bus, side on: a row of windows over a blue band
  p.path(["M", 9, 42, "Q", 9, 32, 19, 32, "L", 78, 32, "Q", 91, 34, 92, 52, "L", 92, 80, "L", 9, 80, "Z"], WHITE);
  p.rect(9, 62, 83, 9, BLUE, { flat: true });
  for (const x of [15, 30, 45, 60]) p.rect(x, 39, 11.5, 14, GLASS, { flat: true });
  p.poly([76, 39, 87, 41, 90, 54, 76, 54], GLASS, { flat: true }).rect(87.5, 66, 4.5, 4, GOLD, { flat: true });
  for (const x of [29, 72]) p.oval(x, 81, 8.5, 8.5, DARK).oval(x, 81, 3.4, 3.4, STEEL, { flat: true });
  return p.art();
};

/** the drawings by name: a landmark's own (its id), or a kind's */
const DRAWINGS: Record<string, Draw> = {
  towers, liberation, hamra, mosque, seif, assembly, jacc, ascc, souq, dhow, science, shaheed, green: greenIsland, avenues, watertowers: waterTowers,
  stadium, redfort: redFort, failaka, kubbar, causeway, ridge, airport, airbase, range, oil, camp, camel, farm, border, port, kout, canals, zoo: giraffe, fountain,
  waterpark: slide, golf, reserve, sail, ferry, fish, beach, tower: tower(0), tower1: tower(1), tower2: tower(2), nbk, cbk, arraya, tijaria, boursa, civic, museum, heritage, ruins, park, island,
  mall, market, fuel, bus, town, city,
};

/** every drawing's name */
export const ART_NAMES: readonly string[] = Object.keys(DRAWINGS);

/** the landmarks with a drawing of their own, by their id */
const OWN: Record<string, string> = {
  towers: "towers", liberation: "liberation", hamra: "hamra", mosque: "mosque", seif: "seif", assembly: "assembly", jacc: "jacc", ascc: "ascc",
  souq: "souq", sharq: "dhow", science: "science", shaheed: "shaheed", shaheed1: "shaheed", shaheed2: "shaheed", green: "green", avenues: "avenues",
  watertowers: "watertowers", redfort: "redfort", "failaka-village": "failaka", kubbar: "kubbar", causeway: "causeway", mutla: "ridge", airport: "airport", airbase: "airbase", range: "range",
  kout: "kout", khiran: "canals", seacity: "canals", zoo: "zoo", fountain: "fountain", messila: "waterpark", golf: "golf", reserve: "reserve", "sabah-reserve": "reserve",
  maritime: "dhow", fishmarket: "fish", "fahaheel-fish": "fish", "kout-marina": "sail", yacht: "sail", ikaros: "ruins", dilmun: "ruins", "tell-saad": "ruins",
  museum: "museum", moma: "museum", tareq: "museum", qurain: "museum", quraintank: "museum", exhibition: "museum",
  "marina-mall": "mall", "marina-crescent": "mall", mall360: "mall", mall360x: "mall", "assima-mall": "mall", fanar: "mall", cube: "mall", magic: "mall", boulevardmall: "mall", "kout-mall": "mall",
  "souq-kuwait": "market", "souq-maseel": "market", "souq-watiya": "market", boursa: "boursa", nbk: "nbk", cbk: "cbk", arraya: "arraya", tijaria: "tijaria", "bus-hub": "bus",
};
/** ... and the families of them, by how their id begins */
const FAMILY: [RegExp, string][] = [[/^camp/, "camp"], [/^pens/, "camel"], [/^field-/, "oil"], [/^border-/, "border"], [/^ferry-/, "ferry"], [/^farm/, "farm"], [/^port/, "port"], [/^boulevard(quarter|crescent|south)/, "mall"]];
/** the kinds of place whose drawing has another name */
const BY_KIND: Record<string, string> = { landmark: "civic", sport: "stadium", coast: "sail", club: "sail", marina: "sail", desert: "camp", roadside: "fuel" };

/**
 * Which drawing a place gets: its own if it has one (by its id), else its kind's (a site's kind,
 * or a drawing's own name: "mosque", "mall", "museum", "town"…). Null: none.
 */
export function artFor(id: string, kind: string): string | null {
  const own = OWN[id] ?? FAMILY.find(f => f[0].test(id))?.[1];
  if (own) return own;
  // (the skyline's towers aren't all one shape)
  if (kind === "tower") { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return ["tower", "tower1", "tower2"][h % 3]!; }
  const name = BY_KIND[kind] ?? kind;
  return DRAWINGS[name] ? name : null;
}

const made = new Map<string, Art>();
/** a drawing by its name (null: there's none) */
export function art(name: string): Art | null {
  let a = made.get(name);
  if (!a) { const d = DRAWINGS[name]; if (!d) return null; made.set(name, a = d()); }
  return a;
}

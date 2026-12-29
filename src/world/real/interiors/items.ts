/**
 * What the insides are furnished with, each thing put together from a few plain shapes: its size, how it's
 * drawn, what's solid of it, and where somebody could stand or sit at it (`spots`). A thing's own frame: X
 * across it, +Z its front, its origin on the floor in the middle of its back edge (z runs 0 … d).
 */
import { PIC, PIC_ROWS, Layer } from "../blocks/textures";
import { mat, Pat, pic, type Mat, type Mesher } from "./mesher";
import { basinOf, bedOf, chairOf, coffeeOf, kitchenOf, robeOf, seatOf, sofaOf, tvOf } from "./pieces";

export type SpotKind = "counter" | "till" | "table" | "seat" | "prayer" | "browse" | "desk" | "bed" | "work" | "tap" | "shoes";
/** `high`: a cupboard up on a wall, that the camera mustn't go into */
export interface Solid { x: number; z: number; w: number; d: number; y0?: number; h: number; high?: boolean }
export interface Item {
  w: number;
  d: number;
  h: number;
  draw(m: Mesher): void;
  /** what stops you (left out: its whole size; none: nothing) */
  solid?: Solid[] | null;
  /** x, z, which way they face (yaw: 0 its +z) */
  spots?: { kind: SpotKind; x: number; z: number; yaw: number; /** a seat's: how high it is (a shoe rack's: its shelf with room for a pair); on the floor (a cushion), legs crossed; what it's for ("cards", "game") */ up?: number; low?: boolean; tag?: string }[];
  /** the ground it needs before it, m */
  clear?: number;
  /** a lamp of its own: x, y, z, how bright */
  lamp?: [number, number, number, number];
}
type R = () => number;
const one = <T>(r: R, l: readonly T[]): T => l[Math.floor(r() * l.length) % l.length]!;

/** a number out of a colour: what goes with it, without a throw of the dice (every room after it would change) */
const hue = (c: string): number => { let h = 7; for (const q of c) h = (h * 31 + q.charCodeAt(0)) >>> 0; return h >>> 3; };
/** a home's (or a shop's) colours */
export interface Palette { wood: Mat; dark: Mat; cloth: Mat; cloth2: Mat; pillow: Mat; metal: Mat; white: Mat; stone: Mat; curtain: Mat; rug: Mat | null; /** its best room's cloth, a brocade */ silk: Mat; /** how its sofas are made: with rolled arms, or square and low */ rolled: boolean; /** its metal: gilt, brass, steel */ trim: Mat;
  /** which make of each it has: here (0 … ) or in pieces.ts */
  sofa: number; coffee: number; tv: number; bed: number; robe: number; seat: number; kit: number; vanity: number;
  /** its kitchen's doors; the wall over the worktop */
  face: Mat; splash: Mat;
  /** a shop's own colour */
  accent?: Mat;
  /** what's on its television */
  show: number }
export function palette(r: R): Palette {
  const wood = one(r, ["#8a5a34", "#6b4026", "#b98a58", "#4a2f20", "#a3744a"]), cloth = one(r, ["#8d8378", "#b9a98e", "#5d6b73", "#7a3b34", "#3f5148", "#a58d72", "#c9bba4", "#6f6358"]);
  return {
    rolled: hue(cloth) % 2 === 0, silk: mat(["#7d2630", "#c9b27e", "#2f5560", "#4f6148", "#d8c8a6", "#6d3a52"][hue(cloth + wood) % 6]!, Layer.Weave, 0.3, 0, Pat.Damask),
    wood: mat(wood, Layer.Wood, 0.25), dark: mat("#3a2a20", Layer.Wood, 0.3), cloth: mat(cloth, Layer.Weave), cloth2: mat(one(r, ["#d8ccb6", "#c9b48f", "#9fae9f", "#b7a08c", "#e3dccd"]), Layer.Weave),
    pillow: mat(one(r, ["#b8863a", "#8e2f2a", "#2f5f6d", "#e8dfcc", "#57704f"]), Layer.Weave), metal: mat("#b9bcbf", Layer.Plain, 0.7), white: mat("#efeeea", Layer.Plain, 0.35), stone: mat(one(r, ["#e8e2d6", "#4a4845", "#d8cbb4"]), Layer.Marble, 0.7),
    curtain: mat(one(r, ["#e3d9c6", "#e9e2d3", "#d8c9ae", "#d3d5cf", "#c9a88a", "#b7a48c", "#a9b0ac"]), Layer.Curtain), rug: null, trim: GOLD,
    sofa: hue(cloth) % 2, coffee: 0, tv: 0, bed: 0, robe: 0, seat: 0, kit: 1, vanity: 0, show: hue(cloth + wood) % SHOWS, face: WHITE, splash: mat("#e9e6de", Layer.WallTile, 0.6),
  };
}
const GLASSY = mat("#a9c4cc", Layer.Plain, 0.9), CHROME = mat("#cfd3d6", Layer.Plain, 0.95), BLACK = mat("#17181b", Layer.Plain, 0.5), WHITE = mat("#f1f0ec", Layer.Plain, 0.3), CERAMIC = mat("#fbfaf6", Layer.Plain, 0.85), GOLD = mat("#c9a24a", Layer.Plain, 0.85), STEEL = mat("#9ea3a7", Layer.Plain, 0.6), GREEN = mat("#4f7a3a", Layer.Weave), POT = mat("#a4623f", Layer.Plain, 0.2);
export const LIT = mat("#fff3da", Layer.Plain, 0, 1);
const SHADE = mat("#f6e6c4", Layer.Weave, 0, 0.99), PAPER = mat("#f4f2ec", Layer.Plain, 0.1);

/** a picture's cell: its corners on the pictures' layer */
export function cellUV(k: number): number[] { const x = (k % 4) / 4, h = 1 / PIC_ROWS, y = 1 - (Math.floor(k / 4) + 1) * h, e = 0.004; return [x + e, y + e, x + 0.25 - e, y + e, x + 0.25 - e, y + h - e, x + e, y + h - e]; }
/** a picture on an upright face looking +z: its middle at the foot, w × h */
export function picture(m: Mesher, k: number, x: number, y: number, z: number, w: number, h: number, glow = 0, gloss = 0.2, dye: Pat = Pat.None): void {
  m.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], dye ? { ...pic(Layer.Pictures, gloss, glow), pat: dye } : pic(Layer.Pictures, gloss, glow), cellUV(k));
}
/** what's on a television, of `SHOWS` (a home's `show`): the match, the news, the weather, a cartoon for the children, somewhere far off; nothing */
const NEWS = -1, OFF = -2, SHOW: readonly number[] = [PIC.tv, PIC.desert, NEWS, PIC.sea, PIC.tv, PIC.tower, OFF, PIC.weather, PIC.cartoon, PIC.peaks, PIC.dhow, PIC.falcon, PIC.palms];
export const SHOWS = SHOW.length;
export function programme(m: Mesher, k: number, x: number, y: number, z: number, w: number, h: number): void {
  const at = (x0: number, y0: number, x1: number, y1: number, c: string, d = 0.002): void => m.quad([x + (x0 - 0.5) * w, y + y0 * h, z + d], [x + (x1 - 0.5) * w, y + y0 * h, z + d], [x + (x1 - 0.5) * w, y + y1 * h, z + d], [x + (x0 - 0.5) * w, y + y1 * h, z + d], mat(c, Layer.Plain, 0.4, 0.4));
  const n = k % SHOWS, cell = SHOW[n]!;
  if (cell === OFF) { m.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], mat("#0c0d10", Layer.Plain, 0.9)); return; }
  if (cell === NEWS) { at(0, 0, 1, 1, "#1c3f78", 0); at(0.08, 0.3, 0.42, 0.86, "#5f93c4"); at(0.6, 0.22, 0.84, 0.56, "#e9e6df"); at(0.66, 0.54, 0.78, 0.8, "#c08e6a"); at(0.645, 0.74, 0.795, 0.86, "#f2f0ea", 0.003); at(0.7, 0.22, 0.74, 0.5, "#8a1f2b", 0.003); at(0, 0, 1, 0.2, "#c22b2b"); at(0.04, 0.05, 0.86, 0.13, "#f4f1ea", 0.004); return; }
  m.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], { ...pic(Layer.Pictures, 0.4, 0.42), pat: n === 4 ? Pat.Green : Pat.None }, cellUV(cell));
  // (a line of words under what's being shown, but on the match, the weather and the cartoon)
  if (cell !== PIC.tv && cell !== PIC.weather && cell !== PIC.cartoon) at(0.04, 0.06, 0.4 + (k % 3) * 0.12, 0.13, "#f4f1ea");
}
/** a layer once over a w × h piece of itself (a shelf's goods), on an upright face looking +z */
const goods = (m: Mesher, l: Layer, x: number, y: number, z: number, w: number, h: number, o = 0, v = 0, gloss = 0.15): void => m.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], pic(l, gloss), [o, v, o + w, v, o + w, v + h, o, v + h]);

function legs(m: Mesher, w: number, d: number, h: number, t: number, z0: number, a: Mat): void {
  for (const x of [-w / 2 + t, w / 2 - t]) for (const z of [z0 + t, z0 + d - t]) m.box(x, 0, z, t, h, t, a, { skip: "t" });
}

// ---- sitting ------------------------------------------------------------------------------------------------

/**
 * A sofa: seats, arms, a back, cushions. Square and low on short legs, or with rolled arms and a curved back;
 * `best`: the salon's, in brocade, its frame carved and gilt.
 */
export function sofa(p: Palette, seats: number, r: R, best = false): Item {
  const w = seats * 0.72 + 0.4, d = 0.92, low = r() < 0.4, own = best ? null : sofaOf(p, seats);
  return own ?? {
    w, d, h: 0.82, clear: 0.55, solid: [{ x: 0, z: d / 2, w, d, h: 0.62 }],
    spots: Array.from({ length: seats }, (_, k) => ({ kind: "seat" as const, x: (k - (seats - 1) / 2) * 0.72, z: 0.52, yaw: 0 })),
    draw: m => {
      const c = best ? p.silk : p.cloth, rolled = best || p.rolled, frame = best ? GOLD : p.dark;
      for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) for (const z of [0.1, d - 0.1]) m.cyl(x, 0, z, rolled ? 0.022 : 0.03, 0.04, 0.1, 6, frame, false);
      m.box(0, 0.1, d / 2 + 0.01, w - 0.1, 0.18, d - 0.08, c, { skip: "t" });
      if (best) m.box(0, 0.1, d - 0.035, w - 0.1, 0.05, 0.03, GOLD);
      for (const s of [-1, 1]) {
        if (rolled) { const x = s * (w / 2 - 0.11); m.box(x, 0.1, d / 2 + 0.02, 0.17, 0.42, d - 0.1, c, { skip: "t" }); m.roll(x, 0.53, 0.08, d - 0.02, 0.11, c, m.lite ? 7 : 10); if (best) m.roll(x, 0.53, d - 0.02, d - 0.012, 0.05, GOLD, 8); }
        else m.puff(s * (w / 2 - 0.1), 0.1, d / 2, 0.2, low ? 0.42 : 0.5, d - 0.02, c, 0.16);
      }
      for (let k = 0; k < seats; k++) { const x = (k - (seats - 1) / 2) * 0.72; m.puff(x, 0.26, 0.56, 0.715, 0.2, 0.72, c, 0.22); if (!best) m.puff(x, 0.42, 0.21, 0.7, 0.42, 0.24, c, 0.3); }
      if (rolled) {
        // (its back higher in the middle, a rail along the top)
        const n = m.lite ? 4 : 8, top = (u: number): number => 0.74 + 0.12 * Math.cos(u * Math.PI / 2) ** 2, W = w - 0.24, q = { ...c, pat: best ? Pat.Damask : seats > 1 ? Pat.Quilt : Pat.None };
        for (let k = 0; k < n; k++) { const u0 = k / n * 2 - 1, u1 = (k + 1) / n * 2 - 1, x0 = u0 * W / 2, x1 = u1 * W / 2, y0 = top(u0), y1 = top(u1); m.quad([x0, 0.2, 0.2], [x1, 0.2, 0.2], [x1, y1, 0.13], [x0, y0, 0.13], q, [x0, 0.2, x1, 0.2, x1, y1, x0, y0]); m.quad([x0, y0, 0.13], [x1, y1, 0.13], [x1, y1, 0.03], [x0, y0, 0.03], c); m.quad([x1, 0.1, 0.03], [x0, 0.1, 0.03], [x0, y0, 0.03], [x1, y1, 0.03], c); if (best) m.bar([x0, y0 + 0.01, 0.1], [x1, y1 + 0.01, 0.1], 0.045, GOLD); }
        if (best) { m.ball(0, 0.89, 0.1, 0.055, GOLD, 8); for (const s of [-1, 1]) m.ball(s * W / 2, 0.76, 0.1, 0.035, GOLD, 6); }
      } else m.box(0, 0.1, 0.09, w - 0.36, 0.66, 0.16, c);
      const pl = best ? { ...p.pillow, pat: Pat.Damask } : p.pillow;
      m.at(-w / 2 + 0.33, 0.46, 0.38, 0.95, () => m.puff(0, 0, 0, 0.44, 0.4, 0.16, pl, 0.62));
      if (seats > 1) m.at(w / 2 - 0.33, 0.46, 0.38, -0.95, () => m.puff(0, 0, 0, 0.44, 0.4, 0.16, pl, 0.62));
      if (seats > 2 && !m.lite) m.at(w / 2 - 0.62, 0.45, 0.46, -0.1, () => m.puff(0, 0, 0, 0.36, 0.32, 0.13, p.cloth2, 0.62));
    },
  };
}
/** floor seating along a wall (a diwaniya's): a long low cushion, backrests, armrests between; Sadu or plain */
export function jalsa(p: Palette, w: number, sadu: boolean): Item {
  const d = 0.82, n = Math.max(1, Math.round(w / 0.9)), c = sadu ? pic(Layer.Sadu) : p.cloth;
  return {
    w, d, h: 0.62, solid: [{ x: 0, z: d / 2, w, d, h: 0.3 }], clear: 0.4,
    spots: Array.from({ length: n }, (_, k) => ({ kind: "seat" as const, x: (k - (n - 1) / 2) * w / n, z: 0.5, yaw: 0, up: 0.27, low: true })),
    draw: m => {
      m.box(0, 0, d / 2, w, 0.1, d, p.dark);
      m.soft(0, 0.1, d / 2 + 0.02, w - 0.02, 0.17, d - 0.06, c, 0.04);
      const s = w / n;
      for (let k = 0; k < n; k++) m.puff((k - (n - 1) / 2) * s, 0.27, 0.13, s - 0.03, 0.4, 0.22, c, 0.3);
      // (a braid along the seat's foot, cushions set against the back)
      m.box(0, 0.1, d - 0.012, w - 0.04, 0.035, 0.012, sadu ? mat("#171412", Layer.Weave) : GOLD);
      for (let k = 1; k < n; k += 3) m.at((k - (n - 1) / 2) * s, 0.28, 0.33, 0.12, () => m.puff(0, 0, 0, 0.4, 0.36, 0.14, sadu ? mat("#e0d3b6", Layer.Weave) : p.pillow, 0.62));
      for (let k = 0; k < n; k += 2) m.puff((k - (n - 1) / 2) * s + s / 2 - 0.02, 0.27, 0.52, 0.22, 0.18, 0.46, sadu ? mat("#2a1715", Layer.Weave) : p.cloth2, 0.25);
    },
  };
}
export function armchair(p: Palette, best = false): Item {
  const c = best ? p.silk : p.cloth2;
  return (best ? null : chairOf(p)) ?? { w: 0.86, d: 0.86, h: 0.9, clear: 0.4, solid: [{ x: 0, z: 0.43, w: 0.86, d: 0.86, h: 0.6 }], spots: [{ kind: "seat", x: 0, z: 0.47, yaw: 0 }], draw: m => {
    for (const x of [-0.34, 0.34]) for (const z of [0.1, 0.76]) m.cyl(x, 0, z, 0.02, 0.035, 0.14, 6, best ? GOLD : p.dark, false);
    m.box(0, 0.14, 0.43, 0.76, 0.16, 0.76, c, { skip: "t" }); m.box(0, 0.3, 0.05, 0.74, 0.36, 0.04, c);
    for (const s of [-1, 1]) if (best || p.rolled) { m.box(s * 0.35, 0.14, 0.44, 0.13, 0.4, 0.74, c, { skip: "t" }); m.roll(s * 0.35, 0.54, 0.08, 0.83, 0.075, c, 8); if (best) m.roll(s * 0.35, 0.54, 0.83, 0.838, 0.035, GOLD, 8); } else m.puff(s * 0.35, 0.12, 0.43, 0.15, 0.46, 0.84, c, 0.18);
    m.puff(0, 0.28, 0.5, 0.56, 0.18, 0.66, c, 0.22); m.puff(0, 0.3, 0.14, 0.62, 0.6, 0.22, c, 0.25);
    if (best) m.bar([-0.26, 0.9, 0.12], [0.26, 0.9, 0.12], 0.035, GOLD); else m.at(0, 0.44, 0.32, 0, () => m.puff(0, 0, 0, 0.4, 0.34, 0.14, p.pillow, 0.62));
  } };
}
/** a stool to put your feet on */
export const pouffe = (p: Palette): Item => ({ w: 0.56, d: 0.56, h: 0.42, clear: 0.2, draw: m => { m.puff(0, 0.02, 0.28, 0.54, 0.4, 0.54, p.pillow, 0.4); m.cyl(0, 0.19, 0.28, 0.272, 0.272, 0.025, 14, p.dark, false); } });
/** a lamp on a stand, its shade lit with the room's lamps */
export const floorLamp = (): Item => ({ w: 0.42, d: 0.42, h: 1.62, lamp: [0, 1.5, 0.21, 0.7], solid: [{ x: 0, z: 0.21, w: 0.28, d: 0.28, h: 1.5 }], draw: m => { m.cyl(0, 0, 0.21, 0.14, 0.13, 0.025, 12, GOLD); m.cyl(0, 0.02, 0.21, 0.012, 0.012, 1.3, 6, GOLD, false); m.cyl(0, 1.3, 0.21, 0.2, 0.14, 0.3, 14, SHADE, false); } });
/** a chair, drawn facing +z round its own middle */
export function chairAt(m: Mesher, x: number, z: number, yaw: number, seat: Mat, frame: Mat, padded = true, make = 0): void {
  m.at(x, 0, z, yaw, () => {
    if (seatOf(m, make, seat, frame)) return;
    for (const a of [-0.19, 0.19]) { m.box(a, 0, 0.18, 0.035, 0.44, 0.035, frame, { skip: "tu" }); m.box(a, 0, -0.19, 0.035, 0.9, 0.035, frame, { skip: "u" }); }
    if (padded) { m.soft(0, 0.42, 0, 0.43, 0.07, 0.42, seat, 0.03); m.box(0, 0.62, -0.19, 0.36, 0.26, 0.03, seat); }
    else { m.box(0, 0.43, 0, 0.42, 0.035, 0.42, seat, { under: true }); m.box(0, 0.62, -0.19, 0.36, 0.22, 0.02, seat); }
  });
}
export function table(p: Palette, w: number, d: number, seats: number, top: Mat = p.wood): Item {
  // (against nothing: its chairs round it; the item's as big as the lot)
  const cw = w + (seats > 4 ? 1.3 : 0.2), cd = d + 1.3, zc = cd / 2, spots: Item["spots"] = [], chairs: [number, number, number][] = [];
  const side = Math.max(1, seats > 4 ? Math.floor((seats - 2) / 2) : Math.ceil(seats / 2));
  for (let k = 0; k < side; k++) { const x = (k - (side - 1) / 2) * (w / side); chairs.push([x, zc + d / 2 + 0.24, Math.PI], [x, zc - d / 2 - 0.24, 0]); }
  if (seats > 4) chairs.push([-w / 2 - 0.26, zc, Math.PI / 2], [w / 2 + 0.26, zc, -Math.PI / 2]);
  for (const [x, z, yaw] of chairs) spots.push({ kind: "table", x, z, yaw });
  return {
    w: cw, d: cd, h: 0.76, spots, solid: [{ x: 0, z: zc, w, d, h: 0.76 }, ...chairs.map(([x, z]) => ({ x, z, w: 0.38, d: 0.38, h: 0.5 }))],
    draw: m => {
      m.box(0, 0.71, zc, w, 0.045, d, top, { under: true });
      m.box(0, 0.63, zc, w - 0.16, 0.08, d - 0.16, p.dark);
      m.at(0, 0, zc - d / 2, 0, () => legs(m, w - 0.06, d - 0.06, 0.66, 0.07, 0.03, p.dark));
      for (const [x, z, yaw] of chairs) chairAt(m, x, z, yaw, p.cloth2, p.seat === 3 ? p.wood : p.dark, true, p.seat);
      m.cyl(0, 0.755, zc, 0.09, 0.14, 0.07, 12, GOLD, false); for (const [x, z, c] of [[-0.05, 0.02, "#c23b2c"], [0.05, -0.03, "#d99a2b"], [0.02, 0.06, "#d99a2b"], [0, 0, "#7d9a3f"]] as const) m.ball(x, 0.83 + (x === 0 ? 0.03 : 0), zc + z, 0.042, mat(c, Layer.Plain, 0.4), 5);
      // (a place laid at each chair of a big one)
      if (seats > 4 && !m.lite) for (const [x, z] of chairs) { const X = Math.max(-w / 2 + 0.2, Math.min(w / 2 - 0.2, x)), Z = Math.max(zc - d / 2 + 0.18, Math.min(zc + d / 2 - 0.18, z)); m.cyl(X, 0.755, Z, 0.1, 0.13, 0.014, 7, CERAMIC); }
    },
  };
}
export function coffeeTable(p: Palette, w = 1.1, d = 0.6): Item {
  return coffeeOf(p, w, d) ?? { w, d, h: 0.42, draw: m => {
    const y = 0.39;
    m.box(0, 0.34, d / 2, w, 0.05, d, p.stone, { under: true }); m.at(0, 0, 0, 0, () => legs(m, w - 0.08, d - 0.08, 0.34, 0.032, 0.04, GOLD)); m.box(0, 0.12, d / 2, w - 0.2, 0.025, d - 0.18, p.wood);
    // a tray with the pot and its little cups; dates; the tissues that are on every table
    m.cyl(-w * 0.2, y, d / 2, 0.19, 0.2, 0.018, 12, GOLD); dallah(m, -w * 0.2 - 0.05, y + 0.018, d / 2); for (const [a, b] of [[0.05, 0.08], [0.1, 0], [0.05, -0.08]] as const) m.cyl(-w * 0.2 + a, y + 0.018, d / 2 + b, 0.02, 0.03, 0.042, 7, CERAMIC);
    tissues(m, w * 0.32, y, d / 2 - 0.12, 0.2, p.pillow); m.cyl(w * 0.16, y, d / 2 + 0.1, 0.05, 0.1, 0.05, 8, CERAMIC, false); m.ball(w * 0.16, y + 0.02, d / 2 + 0.1, 0.075, DATE, 7, 0.7, 0);
    if (!m.lite) { books(m, 0.08, 0.145, d / 2, 3, p); }
  } };
}
const DATE = mat("#4a2716", Layer.Plain, 0.4);
/** a box of tissues in its cover, one pulled up out of it */
export function tissues(m: Mesher, x: number, y: number, z: number, a: number, c: Mat): void {
  m.at(x, y, z, a, () => { m.box(0, 0, 0, 0.24, 0.085, 0.125, c); m.box(0, 0.085, 0, 0.2, 0.006, 0.09, GOLD); for (const s of [-1, 1]) m.quad([-0.045, 0.088, s * 0.012], [0.045, 0.088, s * 0.012], [0.06, 0.15, -s * 0.03], [-0.03, 0.165, s * 0.02], PAPER); });
}
/** a few books, one on another */
export function books(m: Mesher, x: number, y: number, z: number, n: number, p: Palette): void {
  const c = [p.pillow, PAPER, p.dark, p.cloth2, GREEN];
  for (let k = 0; k < n; k++) m.at(x, y + k * 0.032, z, (k * 37 % 10 - 5) * 0.05, () => { m.box(0, 0, 0, 0.25 - k * 0.015, 0.03, 0.18, c[(k * 3 + n) % 5]!); m.box(0.004, 0.005, 0.004, 0.247 - k * 0.015, 0.02, 0.182, PAPER, { skip: "blt" }); });
}
/** a vase, flowers in it if they've any */
export function vase(m: Mesher, x: number, y: number, z: number, h: number, c: Mat, flowers = true): void {
  m.cyl(x, y, z, h * 0.16, h * 0.3, h * 0.5, 8, c, false); m.cyl(x, y + h * 0.5, z, h * 0.3, h * 0.13, h * 0.5, 8, c, false);
  if (flowers) for (let k = 0; k < (m.lite ? 0 : 5); k++) { const a = k * 2.4, q = h * (0.18 + (k % 3) * 0.13), X = x + Math.cos(a) * q, Y = y + h * (1.35 + (k % 4) * 0.13), Z = z + Math.sin(a) * q; m.bar([x, y + h * 0.95, z], [X, Y, Z], 0.007, GREEN); m.ball(X, Y, Z, h * 0.11, k % 3 ? PAPER : mat("#d79aa0"), 4, 0.75); }
}
/** a burner for incense: its foot, its cup, the coal */
export function mabkhara(m: Mesher, x: number, y: number, z: number): void {
  m.box(x, y, z, 0.1, 0.02, 0.1, GOLD); m.cyl(x, y + 0.02, z, 0.045, 0.022, 0.06, 4, p0, false); m.cyl(x, y + 0.08, z, 0.025, 0.06, 0.08, 4, GOLD, false); m.box(x, y + 0.13, z, 0.05, 0.012, 0.05, mat("#d8542a", Layer.Plain, 0, 0.5));
}
const p0 = mat("#5a3420", Layer.Wood, 0.3);
/** a little table by the seats: water, tissues, a cup */
export const teaTable = (p: Palette): Item => ({ w: 0.42, d: 0.42, h: 0.46, clear: 0.1, draw: m => { m.box(0, 0.42, 0.21, 0.42, 0.03, 0.42, p.stone, { under: true }); for (const s of [-1, 1]) for (const z of [0.05, 0.37]) m.box(s * 0.18, 0, z, 0.025, 0.42, 0.025, GOLD, { skip: "t" }); tissues(m, -0.04, 0.45, 0.13, 0.05, p.pillow); m.cyl(0.13, 0.45, 0.3, 0.028, 0.028, 0.15, 7, GLASSY); m.cyl(0.13, 0.6, 0.3, 0.013, 0.013, 0.025, 6, mat("#2f7fc4")); m.cyl(-0.06, 0.45, 0.32, 0.02, 0.03, 0.042, 7, CERAMIC); } });
/** the coffee pot */
export function dallah(m: Mesher, x: number, y: number, z: number): void {
  m.cyl(x, y, z, 0.05, 0.028, 0.12, 8, GOLD, false); m.cyl(x, y + 0.12, z, 0.036, 0.004, 0.07, 8, GOLD, false); m.bar([x - 0.03, y + 0.09, z], [x - 0.11, y + 0.15, z], 0.014, GOLD); m.bar([x + 0.035, y + 0.03, z], [x + 0.075, y + 0.075, z], 0.012, GOLD); m.bar([x + 0.075, y + 0.075, z], [x + 0.035, y + 0.115, z], 0.012, GOLD);
}
export function sideTable(p: Palette, lamp = true): Item {
  const it: Item = { w: 0.48, d: 0.48, h: 0.55, draw: m => {
    m.box(0, 0.08, 0.24, 0.44, 0.42, 0.44, p.wood); m.box(0, 0.5, 0.24, 0.48, 0.025, 0.47, p.stone, { under: true }); m.at(0, 0, 0, 0, () => legs(m, 0.42, 0.42, 0.08, 0.04, 0.03, p.dark));
    for (const y of [0.11, 0.31]) { m.box(0, y, 0.462, 0.38, 0.17, 0.012, p.wood); m.box(0, y + 0.08, 0.474, 0.1, 0.012, 0.014, GOLD); }
    if (lamp) { m.cyl(0, 0.525, 0.22, 0.07, 0.06, 0.02, 10, GOLD); m.cyl(0, 0.545, 0.22, 0.05, 0.085, 0.09, 10, p.stone, false); m.cyl(0, 0.635, 0.22, 0.085, 0.02, 0.1, 10, p.stone, false); m.cyl(0, 0.73, 0.22, 0.01, 0.01, 0.08, 6, GOLD, false); m.cyl(0, 0.78, 0.22, 0.16, 0.11, 0.2, 14, SHADE, false); }
    if (m.lite) return;
    if (lamp) { m.box(0.13, 0.527, 0.38, 0.075, 0.009, 0.15, BLACK); m.cyl(-0.15, 0.525, 0.37, 0.03, 0.034, 0.1, 8, GLASSY); } else { books(m, 0, 0.525, 0.22, 3, p); m.box(-0.05, 0.622, 0.24, 0.13, 0.012, 0.04, BLACK); }
  } };
  if (lamp) it.lamp = [0, 0.95, 0.24, 0.45];
  return it;
}
/** the television, on the wall over its long low cupboard; `panel`: the wall behind it lined with slats of timber, a line of light either side */
export function tv(p: Palette, w = 1.9, panel = false): Item {
  return tvOf(p, w) ?? { w, d: 0.42, h: 1.55, clear: 0.5, solid: [{ x: 0, z: 0.21, w, d: 0.42, h: 0.5 }], draw: m => {
    m.box(0, 0.14, 0.21, w, 0.34, 0.4, p.wood, { under: true }); m.box(0, 0, 0.18, w - 0.2, 0.14, 0.26, BLACK, { skip: "t" });
    const n = Math.max(2, Math.round(w / 0.65)); for (let k = 0; k < n; k++) m.box((k - (n - 1) / 2) * w / n, 0.16, 0.415, w / n - 0.012, 0.3, 0.012, p.wood);
    const s = Math.min(1.5, w * 0.8), h = s * 0.57;
    if (panel) { m.quad([-w / 2, 0.48, 0.012], [w / 2, 0.48, 0.012], [w / 2, 2.35, 0.012], [-w / 2, 2.35, 0.012], { ...p.wood, pat: Pat.Slats }); for (const q of [-1, 1]) m.box(q * (w / 2 + 0.008), 0.48, 0.012, 0.016, 1.87, 0.02, LIT); }
    m.box(0, 0.68, 0.06, s, h, 0.04, BLACK); programme(m, p.show, 0, 0.69, 0.082, s - 0.03, h - 0.03);
    m.box(0, 0.48, 0.26, 0.8, 0.055, 0.09, BLACK); vase(m, -w / 2 + 0.16, 0.48, 0.2, 0.24, p.pillow, false); if (!m.lite) { books(m, w / 2 - 0.2, 0.48, 0.2, 2, p); m.box(w / 2 - 0.45, 0.48, 0.24, 0.17, 0.04, 0.17, BLACK); }
  } };
}
/** a carpet on the floor: a patterned one; a plain or a striped one, bound at its edge */
export function rugAt(m: Mesher, x: number, z: number, w: number, d: number, yaw: number, of: Layer | Mat = Layer.Rug, disc = false, edge: Mat = p0): void {
  const c = typeof of === "number" ? pic(of) : of, flat = c.layer !== Layer.Rug && c.layer !== Layer.Sadu, e = flat ? 0.09 : 0;
  m.at(x, 0.012, z, yaw, () => {
    if (disc) { const n = m.lite ? 16 : 28; for (const [r, y, t] of flat ? [[w / 2, 0, edge], [w / 2 - e, 0.003, c]] as const : [[w / 2, 0, c]] as const) for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, b = (k + 1) / n * Math.PI * 2; m.quad([0, y, 0], [Math.cos(b) * r, y, Math.sin(b) * r], [Math.cos(a) * r, y, Math.sin(a) * r], [0, y, 0], t, t.layer === Layer.Rug ? [0.5, 0.5, 0.5 + Math.cos(b) * 0.5, 0.5 + Math.sin(b) * 0.5, 0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5, 0.5, 0.5] : null); } return; }
    const q = (W: number, D: number, y: number, t: Mat): void => m.quad([-W / 2, y, D / 2], [W / 2, y, D / 2], [W / 2, y, -D / 2], [-W / 2, y, -D / 2], t, t.layer === Layer.Rug ? [0, 0, 1, 0, 1, 1, 0, 1] : null);
    if (flat && w > 1) { q(w, d, 0, edge); q(w - 2 * e, d - 2 * e, 0.003, c); } else q(w, d, 0, c);
  });
}
/** a plant in a pot: a palm's long leaves arching over */
export function plant(r: R, h = 1.2): Item {
  const a0 = r() * 6;
  return { w: 0.5, d: 0.5, h, solid: [{ x: 0, z: 0.25, w: 0.34, d: 0.34, h: 0.5 }], draw: m => {
    const pot = hue(`${a0}`) % 3 ? CERAMIC : POT;
    m.cyl(0, 0, 0.25, 0.13, 0.19, 0.36, 12, pot, false); m.cyl(0, 0.33, 0.25, 0.175, 0.175, 0.005, 10, EARTH);
    const n = m.lite ? 7 : 11;
    for (let k = 0; k < n; k++) {
      // each leaf: up from the pot, out, and over at its tip; two strips folded along the middle
      const a = a0 + k * 2.4, c = Math.cos(a), s = Math.sin(a), up = 0.45 + 0.55 * ((k * 7) % n) / n, L = 0.13 + 0.12 * (1 - up) + (k % 3) * 0.02, H = (h - 0.45) * up, P: [number, number, number][] = [[0.02, 0.34, 0], [L * 0.4, 0.34 + H * 0.62, 0.035], [L * 0.85, 0.34 + H * 0.98, 0.05], [L * 1.2, 0.34 + H * 0.9, 0.004]];
      for (let q = 0; q < 3; q++) for (const e of [-1, 1]) {
        const [r0, y0, w0] = P[q]!, [r1, y1, w1] = P[q + 1]!, A = [c * r0, y0, 0.25 + s * r0], B = [c * r1, y1, 0.25 + s * r1], C = [c * r1 - s * w1 * e, y1 + w1 * 0.4, 0.25 + s * r1 + c * w1 * e], D = [c * r0 - s * w0 * e, y0 + w0 * 0.4, 0.25 + s * r0 + c * w0 * e];
        if (e > 0) m.quad(A, D, C, B, k % 3 ? GREEN : GREEN2); else m.quad(A, B, C, D, k % 3 ? GREEN : GREEN2);
      }
    }
  } };
}
const GREEN2 = mat("#6a8f45", Layer.Weave, 0.1), EARTH = mat("#3a2c20", Layer.Weave);
/** a table against a wall, a mirror over it (round, or framed in gilt), what's kept there */
export function console_(p: Palette): Item {
  return { w: 1.2, d: 0.38, h: 2, solid: [{ x: 0, z: 0.19, w: 1.2, d: 0.38, h: 0.85 }], draw: m => {
    const glass = mat("#b9c6cb", Layer.Plain, 1);
    m.box(0, 0.8, 0.19, 1.2, 0.04, 0.38, p.stone, { under: true }); m.box(0, 0.68, 0.18, 1.08, 0.12, 0.32, p.wood, { under: true }); m.at(0, 0, 0, 0, () => legs(m, 1.12, 0.32, 0.68, 0.04, 0.02, p.rolled ? GOLD : p.dark)); m.box(0, 0.16, 0.18, 1.06, 0.02, 0.28, p.wood);
    if (p.rolled) { m.box(0, 1.05, 0.02, 0.8, 0.95, 0.03, GOLD); m.quad([-0.35, 1.1, 0.037], [0.35, 1.1, 0.037], [0.35, 1.95, 0.037], [-0.35, 1.95, 0.037], glass); }
    else { const n = 20, y = 1.5; for (let k = 0; k < n; k++) { const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2, P = (a: number, q: number, z: number) => [Math.cos(a) * q, y + Math.sin(a) * q, z]; m.quad([0, y, 0.025], P(a0, 0.42, 0.025), P(a1, 0.42, 0.025), [0, y, 0.025], glass); m.quad(P(a0, 0.41, 0.03), P(a0, 0.45, 0.03), P(a1, 0.45, 0.03), P(a1, 0.41, 0.03), GOLD); } }
    vase(m, -0.4, 0.84, 0.19, 0.26, p.pillow); dallah(m, 0.38, 0.84, 0.19); mabkhara(m, 0.16, 0.84, 0.2); if (!m.lite) books(m, -0.1, 0.18, 0.18, 4, p);
  } };
}
/** the shoe racks' boards: how far apart, and how tall a pair fits between two, m (the tallest there are stand 25 cm) */
const BOARD = 0.3;
export const RACK = { room: BOARD - 0.02 } as const;
/** where a rack's nth place across is, m from its middle, and its empty shelf's height: one in three has nothing on it */
const across = (w: number, k: number): number => -w / 2 + 0.15 + k * 0.26, gap = (k: number): number => 0.06 + (k % 3) * BOARD;
/** one shoe of a pair put away, its toe out: a sole, a low rounded toe, the back of it higher, open at the top */
function pair(m: Mesher, x: number, y: number, z: number, c: Mat): void {
  m.box(x, y, z, 0.078, 0.014, 0.25, BLACK); m.soft(x, y + 0.012, z + 0.055, 0.08, 0.048, 0.145, c, 0.022); m.soft(x, y + 0.012, z - 0.065, 0.074, 0.07, 0.12, c, 0.02); m.box(x, y + 0.081, z - 0.06, 0.046, 0.003, 0.082, BLACK);
}
export function shoeRack(p: Palette, w = 1.2): Item {
  return { w, d: 0.34, h: 0.95, clear: 0.7, spots: Array.from({ length: Math.floor(w / 0.26) }, (_, k) => ({ kind: "shoes" as const, x: across(w, k), z: 0.72, yaw: Math.PI, up: gap(k) })), draw: m => { m.box(0, 0, 0.17, w, 0.95, 0.34, p.wood, { skip: "f" }); for (let j = 0; j < 3; j++) { m.box(0, 0.04 + j * BOARD, 0.17, w - 0.04, 0.02, 0.32, p.wood); const n = Math.floor(w / 0.26); for (let k = 0; k < n; k++) if (j !== k % 3) { const x = across(w, k), c = [BLACK, mat("#3b2a1f"), mat("#cfc8b8"), mat("#7a4a2a")][(k + j) % 4]!; if (m.lite) for (const s of [-0.047, 0.047]) m.box(x + s, 0.06 + j * BOARD, 0.19, 0.08, 0.07, 0.25, c, { skip: "b" }); else for (const s of [-0.047, 0.047]) pair(m, x + s, 0.06 + j * BOARD, 0.19, c); } } } };
}

// ---- kitchens, bathrooms, bedrooms ----------------------------------------------------------------------

/** a run of kitchen units: cupboards, a worktop, a sink, a hob and its hood, cupboards over */
export function kitchen(p: Palette, w: number, r: R): Item {
  const own = kitchenOf(p, w);
  if (own) return own;
  const face = r() < 0.3 ? p.wood : p.face, hob = w > 2.4 ? w * 0.22 : 9, sink = -w * 0.2;
  return {
    w, d: 0.62, h: 2.2, clear: 0.7, solid: [{ x: 0, z: 0.31, w, d: 0.62, h: 0.92 }, { x: 0, z: 0.17, w, d: 0.34, y0: 1.48, h: 0.72, high: true }], spots: [{ kind: "work", x: sink, z: 1.0, yaw: Math.PI }],
    draw: m => {
      m.box(0, 0, 0.29, w, 0.1, 0.52, BLACK); m.box(0, 0.1, 0.3, w, 0.76, 0.58, face); m.box(0, 0.86, 0.31, w + 0.01, 0.04, 0.63, p.stone);
      const n = Math.max(2, Math.round(w / 0.6));
      for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * w / n; m.quad([x - w / n / 2 + 0.008, 0.11, 0.5925], [x - w / n / 2 + 0.016, 0.11, 0.5925], [x - w / n / 2 + 0.016, 0.85, 0.5925], [x - w / n / 2 + 0.008, 0.85, 0.5925], BLACK); m.box(x, 0.74, 0.6, 0.16, 0.018, 0.02, CHROME); }
      m.quad([-w / 2, 0.9, 0.005], [w / 2, 0.9, 0.005], [w / 2, 1.45, 0.005], [-w / 2, 1.45, 0.005], p.splash);
      m.box(sink, 0.885, 0.32, 0.6, 0.02, 0.42, CHROME); m.quad([sink - 0.26, 0.9065, 0.49], [sink + 0.26, 0.9065, 0.49], [sink + 0.26, 0.9065, 0.15], [sink - 0.26, 0.9065, 0.15], mat("#5d6265", Layer.Plain, 0.8));
      m.bar([sink, 0.9, 0.08], [sink, 1.18, 0.08], 0.025, CHROME); m.bar([sink, 1.18, 0.08], [sink, 1.16, 0.26], 0.022, CHROME);
      if (hob < 5) { m.box(hob, 0.9, 0.31, 0.6, 0.012, 0.5, BLACK); for (const a of [-0.15, 0.15]) for (const b of [0.2, 0.43]) m.cyl(hob + a, 0.912, b, 0.075, 0.075, 0.012, 8, STEEL); m.box(hob, 0.16, 0.6, 0.58, 0.56, 0.012, BLACK); m.box(hob, 1.55, 0.22, 0.6, 0.08, 0.44, CHROME); m.box(hob, 1.63, 0.12, 0.24, 0.6, 0.22, CHROME); m.cyl(hob - 0.15, 0.925, 0.2, 0.1, 0.1, 0.13, 10, CHROME); }
      for (const [a, b] of hob < 5 ? [[-w / 2, hob - 0.34], [hob + 0.34, w / 2]] : [[-w / 2, w / 2]]) if (b! - a! > 0.35) { const c = (a! + b!) / 2, q = b! - a!, k = Math.max(1, Math.round(q / 0.55)); m.box(c, 1.48, 0.17, q, 0.72, 0.34, face, { under: true }); for (let i = 1; i < k; i++) m.quad([a! + q * i / k - 0.004, 1.49, 0.3425], [a! + q * i / k + 0.004, 1.49, 0.3425], [a! + q * i / k + 0.004, 2.19, 0.3425], [a! + q * i / k - 0.004, 2.19, 0.3425], BLACK); }
      // a kettle, jars, boards against the tiles, the lamp under the cupboards
      const e = w / 2 - 0.2, a = -w / 2 + 0.16;
      m.cyl(e, 0.9, 0.24, 0.085, 0.06, 0.18, 10, STEEL); m.bar([e - 0.07, 1.05, 0.24], [e - 0.14, 1.09, 0.24], 0.03, STEEL); m.bar([e + 0.07, 0.95, 0.24], [e + 0.11, 1.08, 0.24], 0.018, BLACK);
      for (let k = 0; k < 3; k++) { m.cyl(a + k * 0.12, 0.9, 0.14, 0.045, 0.045, 0.13 + k * 0.03, 9, k === 1 ? p.pillow : CERAMIC); m.cyl(a + k * 0.12, 1.03 + k * 0.03, 0.14, 0.047, 0.047, 0.02, 9, p.wood); }
      if (w > 1.9) { const x = sink + 0.52; m.box(x, 0.9, 0.05, 0.24, 0.32, 0.02, p.wood); m.box(x + 0.08, 0.9, 0.08, 0.2, 0.25, 0.02, mat("#c9a878", Layer.Wood, 0.2)); m.box(x + 0.1, 0.9, 0.24, 0.11, 0.2, 0.09, BLACK); }
      if (hob < 5) m.quad([-w / 2 + 0.05, 1.474, 0.32], [-w / 2 + 0.05, 1.474, 0.29], [hob - 0.4, 1.474, 0.29], [hob - 0.4, 1.474, 0.32], LIT);
      m.box(sink + 0.1, 0.5, 0.61, 0.26, 0.24, 0.012, p.cloth2);
    },
  };
}
export const fridge = (steel: boolean): Item => ({ w: 0.8, d: 0.72, h: 1.85, clear: 0.6, draw: m => { const a = steel ? mat("#b4b8bb", Layer.Plain, 0.75) : mat("#eceae4", Layer.Plain, 0.5); m.box(0, 0, 0.35, 0.8, 1.85, 0.68, a); m.quad([-0.4, 1.2, 0.6925], [0.4, 1.2, 0.6925], [0.4, 1.215, 0.6925], [-0.4, 1.215, 0.6925], BLACK); for (const [y, h] of [[0.75, 0.4], [1.27, 0.3]] as const) m.box(-0.33, y, 0.715, 0.025, h, 0.03, CHROME); } });
export const washer = (): Item => ({ w: 0.62, d: 0.6, h: 0.86, clear: 0.6, draw: m => { m.box(0, 0, 0.3, 0.6, 0.86, 0.58, WHITE); picture(m, PIC.washer, 0, 0.0, 0.5925, 0.58, 0.86, 0, 0.4); } });
export const toilet = (): Item => ({ w: 0.42, d: 0.7, h: 0.82, clear: 0.5, draw: m => { m.box(0, 0.38, 0.1, 0.38, 0.42, 0.18, CERAMIC); m.cyl(0, 0, 0.4, 0.13, 0.19, 0.38, 10, CERAMIC, false); m.cyl(0, 0.38, 0.42, 0.2, 0.2, 0.05, 12, CERAMIC); m.disc(0, 0.436, 0.42, 0, 3, CERAMIC); m.box(0, 0.79, 0.1, 0.4, 0.03, 0.2, CERAMIC); m.bar([0.3, 0.55, 0.03], [0.3, 0.75, 0.05], 0.03, CHROME); m.box(0, 0.822, 0.1, 0.1, 0.008, 0.05, CHROME); m.roll(-0.3, 0.68, 0.01, 0.11, 0.05, PAPER, 8); } });
export function basin(p: Palette, w = 0.9): Item {
  return basinOf(p, w) ?? { w, d: 0.5, h: 2, clear: 0.6, solid: [{ x: 0, z: 0.25, w, d: 0.5, h: 0.86 }], spots: [{ kind: "tap", x: 0, z: 0.85, yaw: Math.PI }], draw: m => { m.box(0, 0.25, 0.24, w, 0.52, 0.46, p.wood); m.box(0, 0.77, 0.25, w + 0.02, 0.06, 0.5, p.stone); m.cyl(0, 0.83, 0.26, 0.13, 0.2, 0.1, 12, CERAMIC, false); m.disc(0, 0.85, 0.26, 0, 3, CERAMIC); m.quad([-0.17, 0.89, 0.4], [0.17, 0.89, 0.4], [0.17, 0.89, 0.12], [-0.17, 0.89, 0.12], mat("#dfe6e8", Layer.Plain, 0.9)); m.bar([0, 0.83, 0.05], [0, 1.0, 0.05], 0.025, CHROME); m.bar([0, 1.0, 0.05], [0, 0.98, 0.18], 0.02, CHROME); m.box(0, 1.1, 0.012, w * 0.86, 0.86, 0.02, CHROME); m.quad([-w * 0.41, 1.12, 0.024], [w * 0.41, 1.12, 0.024], [w * 0.41, 1.94, 0.024], [-w * 0.41, 1.94, 0.024], mat("#b9c8ce", Layer.Plain, 1)); m.box(0, 1.98, 0.05, w * 0.6, 0.05, 0.07, LIT); for (const [x, h, c] of [[-w * 0.42, 0.14, p.pillow], [-w * 0.42 + 0.07, 0.1, GLASSY], [w * 0.4, 0.09, CERAMIC]] as const) m.cyl(x, 0.83, 0.12, 0.026, 0.024, h, 8, c); m.box(0, 0.32, 0.476, w * 0.6, 0.02, 0.012, CHROME); m.box(w * 0.1, 0.34, 0.484, 0.3, 0.32, 0.014, p.cloth2); } };
}
export const shower = (): Item => ({ w: 0.95, d: 0.95, h: 2.1, solid: [{ x: 0.46, z: 0.47, w: 0.03, d: 0.9, h: 2 }], draw: m => { m.box(0, 0, 0.47, 0.94, 0.07, 0.94, CERAMIC); m.quad([-0.47, 0.07, 0.006], [0.47, 0.07, 0.006], [0.47, 2.1, 0.006], [-0.47, 2.1, 0.006], mat("#9fb4b6", Layer.SmallTile, 0.5)); m.bar([0, 1.0, 0.05], [0, 2.02, 0.05], 0.025, CHROME); m.bar([0, 2.02, 0.05], [0, 2.02, 0.32], 0.022, CHROME); m.cyl(0, 1.98, 0.32, 0.09, 0.03, 0.04, 10, CHROME); m.box(0.465, 0.07, 0.47, 0.012, 1.9, 0.92, GLASSY); m.box(0.465, 1.96, 0.47, 0.03, 0.03, 0.94, CHROME); m.box(-0.3, 1.1, 0.06, 0.26, 0.015, 0.1, CHROME, { under: true }); for (const [x, c] of [[-0.37, "#2f6f8f"], [-0.3, "#e6dccb"], [-0.23, "#8e4a5a"]] as const) m.cyl(x, 1.115, 0.06, 0.028, 0.026, 0.17, 7, mat(c, Layer.Plain, 0.5)); m.cyl(0, 0.071, 0.47, 0.05, 0.05, 0.002, 10, CHROME); } });
export const bath = (): Item => ({ w: 1.65, d: 0.76, h: 0.58, clear: 0.6, draw: m => { m.box(0, 0, 0.38, 1.65, 0.56, 0.76, CERAMIC, { skip: "t" }); m.quad([-0.82, 0.56, 0.76], [0.82, 0.56, 0.76], [0.72, 0.56, 0.66], [-0.72, 0.56, 0.66], CERAMIC); m.quad([0.82, 0.56, 0], [-0.82, 0.56, 0], [-0.72, 0.56, 0.1], [0.72, 0.56, 0.1], CERAMIC); m.quad([0.82, 0.56, 0.76], [0.82, 0.56, 0], [0.72, 0.56, 0.1], [0.72, 0.56, 0.66], CERAMIC); m.quad([-0.82, 0.56, 0], [-0.82, 0.56, 0.76], [-0.72, 0.56, 0.66], [-0.72, 0.56, 0.1], CERAMIC); m.quad([-0.72, 0.42, 0.66], [0.72, 0.42, 0.66], [0.72, 0.42, 0.1], [-0.72, 0.42, 0.1], mat("#cfe3e8", Layer.Plain, 0.95)); m.bar([0.74, 0.56, 0.38], [0.74, 0.78, 0.38], 0.03, CHROME); m.bar([0.74, 0.78, 0.38], [0.56, 0.74, 0.38], 0.025, CHROME); } });

export function bed(p: Palette, w: number, r: R): Item {
  const own = bedOf(p, w, r);
  if (own) return own;
  const d = 2.12, cover = one(r, [p.cloth2, p.pillow, mat("#e9e4da", Layer.Weave), mat("#8c9aa0", Layer.Weave)]);
  return {
    w, d, h: 1.32, clear: 0.5, solid: [{ x: 0, z: d / 2, w, d, h: 0.55 }], spots: [{ kind: "bed", x: 0, z: 1.1, yaw: 0 }],
    draw: m => {
      // (its head stuffed and buttoned, in a frame of timber)
      m.box(0, 0.02, 0.04, w + 0.06, 1.3, 0.07, p.wood); m.quad([-w / 2 - 0.01, 0.4, 0.082], [w / 2 + 0.01, 0.4, 0.082], [w / 2 + 0.01, 1.29, 0.082], [-w / 2 - 0.01, 1.29, 0.082], { ...p.cloth, pat: Pat.Quilt });
      m.box(0, 0.05, d / 2 + 0.05, w, 0.24, d - 0.12, p.wood); m.soft(0, 0.29, d / 2 + 0.05, w - 0.04, 0.24, d - 0.16, WHITE, 0.07);
      m.puff(0, 0.34, d / 2 + 0.4, w + 0.1, 0.27, d - 0.8, cover, 0.2); m.soft(0, 0.58, 0.93, w + 0.03, 0.045, 0.26, WHITE, 0.02); m.soft(0, 0.59, d - 0.45, w + 0.13, 0.04, 0.5, { ...p.pillow, pat: Pat.Damask }, 0.02);
      for (const x of w > 1.3 ? [-w / 4, w / 4] : [0]) { m.puff(x, 0.5, 0.45, Math.min(0.7, w - 0.2), 0.18, 0.46, WHITE, 0.5); m.puff(x, 0.55, 0.25, Math.min(0.64, w - 0.2), 0.42, 0.18, cover === p.cloth2 ? p.pillow : p.cloth2, 0.55); m.puff(x, 0.56, 0.4, 0.4, 0.32, 0.14, p.pillow, 0.6); }
      if (!m.lite && w > 1.3) { m.box(0, 0.02, d - 0.02, w + 0.02, 0.32, 0.05, p.wood); }
    },
  };
}
export function wardrobe(p: Palette, w: number, r: R): Item {
  const a = one(r, [p.wood, WHITE, p.wood]), n = Math.max(2, Math.round(w / 0.55)), mirror = r() < 0.5;
  return robeOf(p, w) ?? { w, d: 0.6, h: 2.25, clear: 0.6, draw: m => { m.box(0, 0, 0.29, w, 2.25, 0.58, a); for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * w / n; if (mirror && k === Math.floor(n / 2)) m.quad([x - w / n / 2 + 0.03, 0.12, 0.584], [x + w / n / 2 - 0.03, 0.12, 0.584], [x + w / n / 2 - 0.03, 2.18, 0.584], [x - w / n / 2 + 0.03, 2.18, 0.584], mat("#b9c8ce", Layer.Plain, 1)); m.quad([x - w / n / 2 + 0.002, 0.08, 0.583], [x - w / n / 2 + 0.01, 0.08, 0.583], [x - w / n / 2 + 0.01, 2.22, 0.583], [x - w / n / 2 + 0.002, 2.22, 0.583], BLACK); m.box(x + (k % 2 ? -1 : 1) * (w / n / 2 - 0.05), 1.0, 0.59, 0.018, 0.22, 0.02, CHROME); } } };
}
export function desk(p: Palette, w = 1.3): Item {
  return { w, d: 1.25, h: 1.2, solid: [{ x: 0, z: 0.32, w, d: 0.62, h: 0.75 }, { x: 0, z: 0.85, w: 0.45, d: 0.45, h: 0.9 }], spots: [{ kind: "desk", x: 0, z: 0.85, yaw: Math.PI }], draw: m => { m.box(0, 0.71, 0.31, w, 0.035, 0.62, p.wood, { under: true }); m.box(-w / 2 + 0.2, 0, 0.31, 0.38, 0.71, 0.56, p.wood); m.box(w / 2 - 0.02, 0, 0.31, 0.03, 0.71, 0.56, p.wood); m.box(0.12, 0.745, 0.2, 0.2, 0.02, 0.16, BLACK); m.box(0.12, 0.76, 0.17, 0.04, 0.12, 0.03, BLACK); m.box(0.12, 0.85, 0.16, 0.56, 0.34, 0.03, BLACK); picture(m, PIC.screen, 0.12, 0.865, 0.178, 0.53, 0.31, 0.32, 0.3); m.box(0.12, 0.745, 0.46, 0.42, 0.015, 0.14, BLACK); m.cyl(-w / 2 + 0.16, 0.745, 0.18, 0.07, 0.07, 0.015, 10, BLACK); m.bar([-w / 2 + 0.16, 0.75, 0.18], [-w / 2 + 0.22, 1.1, 0.14], 0.015, STEEL); m.bar([-w / 2 + 0.22, 1.1, 0.14], [-w / 2 + 0.36, 1.12, 0.3], 0.03, STEEL); if (!m.lite) { m.at(-w / 2 + 0.3, 0.745, 0.42, 0.2, () => m.box(0, 0, 0, 0.21, 0.012, 0.29, PAPER)); m.cyl(w / 2 - 0.1, 0.745, 0.2, 0.035, 0.035, 0.09, 8, p.pillow); books(m, w / 2 - 0.16, 0.745, 0.42, 3, p); } officeChair(m, 0, 0.85, Math.PI); } };
}
export function officeChair(m: Mesher, x: number, z: number, yaw: number): void {
  m.at(x, 0, z, yaw, () => { for (let k = 0; k < 5; k++) { const a = k * 1.257; m.quad([0, 0.09, 0], [Math.cos(a - 0.12) * 0.27, 0.05, Math.sin(a - 0.12) * 0.27], [Math.cos(a) * 0.29, 0.035, Math.sin(a) * 0.29], [Math.cos(a + 0.12) * 0.27, 0.05, Math.sin(a + 0.12) * 0.27], BLACK); } m.cyl(0, 0.07, 0, 0.025, 0.025, 0.36, 6, STEEL, false); m.soft(0, 0.42, 0.01, 0.48, 0.08, 0.46, BLACK, 0.03); m.soft(0, 0.55, -0.22, 0.44, 0.55, 0.06, BLACK, 0.03); m.box(0, 0.42, -0.24, 0.06, 0.2, 0.03, BLACK); });
}
export function bookcase(p: Palette, w = 1.2, h = 2.0, l: Layer = Layer.Books, kept = true): Item {
  return { w, d: 0.34, h, clear: 0.5, draw: m => { m.box(0, 0, 0.17, w, h, 0.34, p.wood, { skip: "f" }); m.quad([-w / 2, 0, 0.34], [w / 2, 0, 0.34], [w / 2, 0.08, 0.34], [-w / 2, 0.08, 0.34], p.wood); m.quad([-w / 2, h - 0.04, 0.34], [w / 2, h - 0.04, 0.34], [w / 2, h, 0.34], [-w / 2, h, 0.34], p.wood); for (const s of [-1, 1]) m.box(s * (w / 2 - 0.015), 0, 0.3, 0.03, h, 0.08, p.wood); goods(m, l, 0, 0.08, 0.27, w - 0.06, h - 0.12, w * 3.1); if (kept && l === Layer.Books && !m.lite) { m.box(0, h, 0.17, w + 0.04, 0.03, 0.37, p.wood); if (h < 1.7) { vase(m, -w / 4, h + 0.03, 0.17, 0.26, p.pillow); books(m, w / 4, h + 0.03, 0.17, 4, p); } } } };
}
export function cabinet(p: Palette, w = 1.6, h = 0.9): Item { return { w, d: 0.45, h, clear: 0.4, draw: m => { m.box(0, 0, 0.22, w, h - 0.04, 0.43, p.wood, { skip: "tb" }); m.box(0, h - 0.04, 0.22, w + 0.03, 0.04, 0.46, p.stone, { skip: "b" }); const n = Math.round(w / 0.5); for (let k = 0; k < n; k++) m.box((k - (n - 1) / 2) * w / n, 0.12, 0.44, w / n - 0.04, h - 0.2, 0.012, p.dark, { skip: "b" }); if (h < 1.3) { m.cyl(w / 2 - 0.35, h, 0.22, 0.17, 0.18, 0.015, 10, GOLD); dallah(m, w / 2 - 0.38, h + 0.015, 0.22); for (const z of [0.15, 0.28]) m.cyl(w / 2 - 0.27, h + 0.015, z, 0.02, 0.03, 0.042, 7, CERAMIC); vase(m, -w / 2 + 0.28, h, 0.22, 0.3, p.pillow); mabkhara(m, 0, h, 0.24); } for (let k = 0; k < n; k++) m.box((k - (n - 1) / 2) * w / n + (k % 2 ? -1 : 1) * (w / n / 2 - 0.06), h * 0.45, 0.452, 0.016, 0.14, 0.014, GOLD, { skip: "b" }); } }; }
export function boxes(r: R, w = 1.4): Item { const l: [number, number, number, number, number, number][] = []; for (let k = 0; k < 6; k++) { const s = 0.3 + r() * 0.22; l.push([(r() - 0.5) * (w - s), k > 3 ? 0.4 : 0, 0.05 + s / 2 + r() * 0.1, s, 0.3 + r() * 0.16, (r() - 0.5) * 0.3]); } return { w, d: 0.7, h: 0.8, draw: m => { for (const [x, y, z, s, h, a] of l) m.at(x, y, z, a, () => m.box(0, 0, 0, s, h, s, mat("#b98f5e", Layer.Plain))); } }; }

// ---- shops -----------------------------------------------------------------------------------------------

/** shelves against a wall, full of goods */
export function wallShelf(l: Layer, w: number, h = 2.1, r: R = () => 0.3, frame: Mat = mat("#d5d8d9", Layer.Plain, 0.4)): Item {
  const o = r() * 3;
  return { w, d: 0.42, h, clear: 0.75, spots: [{ kind: "browse", x: 0, z: 0.95, yaw: Math.PI }], draw: m => { m.box(0, 0, 0.21, w, h, 0.42, frame, { skip: "f" }); m.box(0, 0, 0.4, w, 0.14, 0.03, frame); goods(m, l, 0, 0.14, 0.33, w - 0.04, h - 0.2, o); m.box(0, h - 0.06, 0.3, w, 0.06, 0.26, frame, { under: true }); for (const s of [-1, 1]) m.box(s * (w / 2 - 0.01), 0, 0.37, 0.02, h, 0.12, frame); } };
}
const TAG = mat("#f3d64a", Layer.Plain, 0.2);
/** a gondola: shelves both sides, ends */
export function gondola(l: Layer, l2: Layer, w: number, r: R, h = 1.5): Item {
  const o = r() * 3, f = mat("#d5d8d9", Layer.Plain, 0.4), hdr = mat(["#2f8f52", "#c8322b", "#2f6fb5", "#e0862a"][Math.floor(o * 7) % 4]!, Layer.Plain, 0.3);
  return { w, d: 0.9, h, spots: [{ kind: "browse", x: 0, z: 1.45, yaw: Math.PI }], draw: m => { m.box(0, 0, 0.45, w, 0.14, 0.9, f); m.box(0, h, 0.45, w, 0.14, 0.06, hdr); m.box(0, h, 0.45, w, 0.03, 0.5, f); if (!m.lite) for (const [z, a] of [[0.765, 0], [0.135, Math.PI]] as const) m.at(0, 0, z, a, () => { for (let k = 0; k <= 3; k++) m.quad([-w / 2, 0.118 + k * (h - 0.14) / 4, 0.052], [w / 2, 0.118 + k * (h - 0.14) / 4, 0.052], [w / 2, 0.15 + k * (h - 0.14) / 4, 0.052], [-w / 2, 0.15 + k * (h - 0.14) / 4, 0.052], k % 2 ? PAPER : TAG); }); goods(m, l, 0, 0.14, 0.74, w, h - 0.14, o); m.at(0, 0, 0.45, Math.PI, () => goods(m, l2, 0, 0.14, 0.29, w, h - 0.14, o + 0.7)); for (const s of [-1, 1]) { m.at(s * w / 2, 0, 0.45, s * Math.PI / 2, () => goods(m, l2, 0, 0.14, 0.005, 0.58, h - 0.14, o + 1.3)); } for (const z of [0.76, 0.14]) for (let k = 0; k <= 3; k++) m.box(0, 0.14 + k * (h - 0.14) / 4 - 0.012, z, w, 0.02, 0.1, f, { under: true }); } };
}
/** upright fridges with glass doors, lit */
export function coolers(w: number, r: R): Item {
  const n = Math.max(1, Math.round(w / 0.75)), o = r() * 2, f = mat("#c9cfd2", Layer.Plain, 0.5);
  return { w, d: 0.72, h: 2.1, clear: 0.7, spots: [{ kind: "browse", x: 0, z: 1.2, yaw: Math.PI }], lamp: [0, 1.7, 0.9, 0.35], draw: m => { m.box(0, 0, 0.35, w, 2.1, 0.68, f); m.quad([-w / 2 + 0.03, 0.16, 0.695], [w / 2 - 0.03, 0.16, 0.695], [w / 2 - 0.03, 1.84, 0.695], [-w / 2 + 0.03, 1.84, 0.695], pic(Layer.Drinks, 0.8, 0.22), [o, 0, o + w, 0, o + w, 1.68, o, 1.68]); m.quad([-w / 2 + 0.02, 1.88, 0.697], [w / 2 - 0.02, 1.88, 0.697], [w / 2 - 0.02, 2.07, 0.697], [-w / 2 + 0.02, 2.07, 0.697], mat("#e8f4fa", Layer.Plain, 0, 0.7)); for (let k = 0; k <= n; k++) m.box(-w / 2 + k * w / n + (k === 0 ? 0.015 : k === n ? -0.015 : 0), 0.14, 0.705, 0.035, 1.72, 0.02, f); for (let k = 0; k < n; k++) m.box(-w / 2 + (k + 0.86) * w / n, 0.8, 0.73, 0.02, 0.4, 0.02, CHROME); } };
}
/** the till: a counter with sweets in front, the cash register, what hangs behind */
export function till(p: Palette, w = 1.9, col: Mat = p.wood): Item {
  return { w, d: 1.7, h: 1.25, solid: [{ x: 0, z: 1.35, w, d: 0.6, h: 1.0 }], spots: [{ kind: "till", x: -0.2, z: 0.6, yaw: 0 }, { kind: "counter", x: 0, z: 2.15, yaw: Math.PI }], clear: 0.7, draw: m => { m.box(0, 0, 1.35, w, 0.96, 0.56, col); m.box(0, 0.96, 1.35, w + 0.06, 0.045, 0.64, p.stone, { under: true }); goods(m, Layer.Groceries, 0, 0.12, 1.635, w - 0.16, 0.72, w); m.box(-0.35, 1.0, 1.25, 0.34, 0.1, 0.36, BLACK); m.at(-0.35, 1.1, 1.22, Math.PI, () => { m.box(0, 0, 0, 0.36, 0.28, 0.03, BLACK); picture(m, PIC.till, 0, 0.01, 0.017, 0.34, 0.26, 0.4); }); for (const x of [0.25, 0.45, 0.65]) if (x < w / 2) { m.box(x, 1.005, 1.42, 0.16, 0.2, 0.2, pic(Layer.Groceries)); } } };
}
/** a counter you're served over: timber or stone, a glass case on it if asked */
export function counter(p: Palette, w: number, o: { glass?: Layer; stone?: Mat; machine?: boolean; stools?: number } = {}): Item {
  const f = o.stone ?? p.wood;
  return {
    w, d: 1.65, h: 1.35, solid: [{ x: 0, z: 1.3, w, d: 0.66, h: o.glass ? 1.32 : 1.05 }], clear: 0.7, spots: [{ kind: "till", x: -w * 0.2, z: 0.5, yaw: 0 }, { kind: "counter", x: 0, z: 2.1, yaw: Math.PI }],
    draw: m => {
      m.box(0, 0, 1.3, w, 1.0, 0.6, f); m.box(0, 1.0, 1.3, w + 0.08, 0.05, 0.72, p.stone, { under: true });
      for (let k = 1; k < Math.round(w / 0.6); k++) m.box(-w / 2 + k * w / Math.round(w / 0.6), 0.08, 1.605, 0.025, 0.86, 0.012, p.dark);
      if (o.glass) { const g = w * 0.55, x = w / 2 - g / 2 - 0.05; m.box(x, 1.05, 1.3, g, 0.05, 0.5, CHROME); goods(m, o.glass, x, 1.1, 1.38, g - 0.04, 0.24, 0.4, 0.2); m.box(x, 1.36, 1.3, g, 0.025, 0.52, CHROME, { under: true }); m.box(x, 1.1, 1.545, g, 0.26, 0.012, GLASSY); }
      if (o.machine) { m.box(-w * 0.28, 1.05, 1.25, 0.72, 0.44, 0.48, STEEL); m.box(-w * 0.28, 1.49, 1.25, 0.74, 0.04, 0.5, CHROME); for (const x of [-0.18, 0.18]) { m.cyl(-w * 0.28 + x, 1.22, 1.0, 0.035, 0.035, 0.07, 8, CHROME); m.bar([-w * 0.28 + x, 1.25, 1.0], [-w * 0.28 + x, 1.22, 0.84], 0.025, BLACK); } for (let k = 0; k < 6; k++) m.cyl(-w * 0.28 - 0.25 + k * 0.1, 1.53, 1.25, 0.035, 0.045, 0.07, 7, CERAMIC); }
      else { m.at(-w * 0.3, 1.05, 1.15, Math.PI, () => { m.box(0, 0, 0, 0.36, 0.3, 0.03, BLACK); picture(m, PIC.till, 0, 0.01, 0.017, 0.34, 0.28, 0.4); }); }
      for (let k = 0; k < (o.stools ?? 0); k++) stool(m, (k - ((o.stools ?? 1) - 1) / 2) * 0.62, 1.95, p);
    },
  };
}
export function stool(m: Mesher, x: number, z: number, p: Palette): void { m.cyl(x, 0, z, 0.2, 0.19, 0.03, 10, BLACK); m.cyl(x, 0.03, z, 0.025, 0.025, 0.64, 6, CHROME, false); m.cyl(x, 0.67, z, 0.17, 0.18, 0.07, 10, p.cloth); }
/** a round café table with chairs */
export function cafeTable(p: Palette, seats: number, r: R): Item {
  const a0 = r() * 0.6, ch: [number, number, number][] = [];
  for (let k = 0; k < seats; k++) { const a = a0 + k * Math.PI * 2 / seats; ch.push([Math.cos(a) * 0.62, 0.85 + Math.sin(a) * 0.62, Math.atan2(-Math.cos(a), -Math.sin(a))]); }
  return { w: 1.7, d: 1.7, h: 0.76, solid: [{ x: 0, z: 0.85, w: 0.56, d: 0.56, h: 0.76 }, ...ch.map(([x, z]) => ({ x, z, w: 0.36, d: 0.36, h: 0.5 }))], spots: ch.map(([x, z, yaw]) => ({ kind: "table" as const, x, z, yaw })), draw: m => { m.cyl(0, 0, 0.85, 0.22, 0.2, 0.03, 12, BLACK); m.cyl(0, 0.03, 0.85, 0.03, 0.03, 0.68, 7, BLACK, false); m.cyl(0, 0.71, 0.85, 0.36, 0.36, 0.035, 16, p.stone); m.disc(0, 0.71, 0.85, 0.36, 16, p.stone); for (const [x, z, yaw] of ch) chairAt(m, x, z, yaw, p.cloth, p.seat % 2 ? p.wood : p.dark, false, p.seat); m.cyl(0.1, 0.745, 0.9, 0.03, 0.04, 0.07, 8, CERAMIC); m.cyl(0, 0.745, 0.8, 0.03, 0.03, 0.1, 6, p.pillow); } };
}
export const clothesRail = (r: R, w = 1.6): Item => { const o = r() * 4; return { w, d: 0.7, h: 1.6, spots: [{ kind: "browse", x: 0, z: 1.15, yaw: Math.PI }], draw: m => { for (const s of [-1, 1]) { m.bar([s * w / 2, 0.02, 0.1], [s * w / 2, 0.02, 0.6], 0.04, CHROME); m.bar([s * w / 2, 0, 0.35], [s * w / 2, 1.52, 0.35], 0.03, CHROME); } m.bar([-w / 2, 1.52, 0.35], [w / 2, 1.52, 0.35], 0.03, CHROME); for (const [z, a] of [[0.5, 0], [0.2, Math.PI]] as const) m.at(0, 0, z, a, () => goods(m, Layer.Clothes, 0, 0.22, 0, w - 0.1, 1.32, o, 0.25)); for (const s of [-1, 1]) m.at(s * (w / 2 - 0.06), 0, 0.35, s * Math.PI / 2, () => goods(m, Layer.Clothes, 0, 0.22, 0, 0.3, 1.32, o + 0.3, 0.25)); } }; };
export const clothesWall = (r: R, w: number): Item => { const o = r() * 4; return { w, d: 0.5, h: 2.2, clear: 0.7, spots: [{ kind: "browse", x: 0, z: 1.0, yaw: Math.PI }], draw: m => { m.box(0, 0, 0.25, w, 2.2, 0.5, mat("#cbbfae", Layer.Wood, 0.2), { skip: "f" }); goods(m, Layer.Clothes, 0, 0.35, 0.3, w - 0.06, 1.55, o, 0.05); m.box(0, 0.02, 0.25, w - 0.04, 0.3, 0.48, mat("#b8a58c", Layer.Wood, 0.2)); m.box(0, 1.92, 0.25, w - 0.04, 0.03, 0.48, mat("#b8a58c", Layer.Wood), { under: true }); for (let k = 0; k < Math.floor(w / 0.4); k++) m.soft(-w / 2 + 0.25 + k * 0.4, 1.95, 0.25, 0.32, 0.14, 0.3, [WHITE, BLACK, mat("#8c9aa6", Layer.Weave), mat("#b9a27c", Layer.Weave)][(k + Math.floor(o * 3)) % 4]!, 0.03); } }; };
/** a dressed figure in the window */
export const mannequin = (r: R): Item => { const c = one(r, [mat("#f1efe9", Layer.Weave), mat("#1d1e22", Layer.Weave), mat("#7a2f3b", Layer.Weave), mat("#2f4a63", Layer.Weave)]), s = mat("#d9cfc2", Layer.Plain, 0.4); return { w: 0.6, d: 0.6, h: 1.85, draw: m => { m.cyl(0, 0, 0.3, 0.22, 0.22, 0.04, 12, BLACK); m.cyl(0, 0.12, 0.3, 0.24, 0.13, 0.95, 10, c, false); m.cyl(0, 1.07, 0.3, 0.13, 0.2, 0.36, 10, c, false); m.ball(0, 1.4, 0.3, 0.2, c, 8, 0.4); m.cyl(0, 1.46, 0.3, 0.05, 0.045, 0.09, 6, s, false); m.ball(0, 1.64, 0.3, 0.1, s, 8, 1.25); for (const q of [-1, 1]) m.bar([q * 0.2, 1.4, 0.3], [q * 0.27, 0.88, 0.34], 0.07, c); } }; };
export const displayTable = (r: R, l: Layer, w = 1.5): Item => { const o = r() * 3; return { w, d: 0.75, h: 1.1, spots: [{ kind: "browse", x: 0, z: 1.2, yaw: Math.PI }], draw: m => { m.box(0, 0, 0.375, w - 0.12, 0.84, 0.63, WHITE); m.box(0, 0.84, 0.375, w, 0.05, 0.75, WHITE, { under: true }); if (l === Layer.Gadgets) for (let k = 0; k < Math.floor(w / 0.26); k++) for (const z of [0.2, 0.55]) m.at(-w / 2 + 0.2 + k * 0.26, 0.89, z, 0, () => { m.box(0, 0, 0, 0.09, 0.03, 0.06, BLACK); m.quad([-0.04, 0.03, 0.05], [0.04, 0.03, 0.05], [0.04, 0.17, -0.04], [-0.04, 0.17, -0.04], mat(["#2b6fd0", "#8a3fd0", "#1f9f8f", "#e0662f"][(k + Math.floor(o * 5)) % 4]!, Layer.Plain, 0.6, 0.5)); m.quad([0.04, 0.03, 0.045], [-0.04, 0.03, 0.045], [-0.04, 0.17, -0.045], [0.04, 0.17, -0.045], BLACK); }); else for (let k = 0; k < Math.floor(w / 0.36); k++) for (const z of [0.2, 0.55]) m.soft(-w / 2 + 0.24 + k * 0.36, 0.89, z, 0.28, 0.06 + ((k * 3 + Math.floor(o * 7)) % 3) * 0.04, 0.26, [WHITE, BLACK, mat("#8c9aa6", Layer.Weave), mat("#b9a27c", Layer.Weave), mat("#7a2f3b", Layer.Weave)][(k + Math.floor(o * 4)) % 5]!, 0.02); } }; };
export const crates = (r: R, w = 1.8): Item => { const o = Math.floor(r() * 4) / 4; return { w, d: 0.95, h: 1.05, clear: 0.6, spots: [{ kind: "browse", x: 0, z: 1.4, yaw: Math.PI }], draw: m => { m.box(0, 0, 0.45, w, 0.5, 0.8, mat("#7a5a3a", Layer.Wood)); m.quad([-w / 2, 0.5, 0.95], [w / 2, 0.5, 0.95], [w / 2, 1.0, 0.08], [-w / 2, 1.0, 0.08], pic(Layer.Produce), [o, 0, o + w / 1.0, 0, o + w, 1.0, o, 1.0]); m.quad([-w / 2, 0.34, 0.95], [w / 2, 0.34, 0.95], [w / 2, 0.5, 0.95], [-w / 2, 0.5, 0.95], mat("#8a6a45", Layer.Wood)); for (const s of [-1, 1]) { const x = s * w / 2; m.quad(s > 0 ? [x, 0.34, 0.95] : [x, 0.34, 0.05], s > 0 ? [x, 0.34, 0.05] : [x, 0.34, 0.95], s > 0 ? [x, 1.0, 0.05] : [x, 0.5, 0.95], s > 0 ? [x, 0.5, 0.95] : [x, 1.0, 0.05], mat("#8a6a45", Layer.Wood)); } } }; };
export const freezer = (w = 1.7): Item => ({ w, d: 0.8, h: 0.95, clear: 0.6, spots: [{ kind: "browse", x: 0, z: 1.25, yaw: Math.PI }], draw: m => { m.box(0, 0.04, 0.4, w, 0.84, 0.78, WHITE); m.box(0, 0.3, 0.795, w - 0.1, 0.4, 0.01, mat("#2f7fc4", Layer.Plain, 0.4)); m.quad([-w / 2 + 0.06, 0.89, 0.74], [w / 2 - 0.06, 0.89, 0.74], [w / 2 - 0.06, 0.89, 0.06], [-w / 2 + 0.06, 0.89, 0.06], pic(Layer.Groceries, 0.9, 0.06), [0, 0, w, 0, w, 0.68, 0, 0.68]); m.box(0, 0.88, 0.4, 0.04, 0.03, 0.76, STEEL); } });
export const waterPacks = (r: R): Item => ({ w: 1.2, d: 0.7, h: 0.95, draw: m => { const c = mat("#bcd9e6", Layer.Cans, 0.5); for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) if (j < 2 || k !== Math.floor(r() * 3)) m.box(-0.4 + k * 0.4, j * 0.3, 0.35, 0.38, 0.29, 0.6, c); } });
export const barberChair = (p: Palette): Item => ({ w: 1.3, d: 1.9, h: 2.05, solid: [{ x: 0, z: 0.18, w: 1.3, d: 0.36, h: 0.85 }, { x: 0, z: 1.15, w: 0.66, d: 0.8, h: 0.9 }], spots: [{ kind: "seat", x: 0, z: 1.15, yaw: Math.PI }, { kind: "work", x: 0.1, z: 1.95, yaw: Math.PI }], lamp: [0, 2.0, 0.4, 0.3], draw: m => { m.box(0, 0.78, 0.17, 1.24, 0.06, 0.34, p.stone, { under: true }); m.box(0, 0.35, 0.15, 1.1, 0.43, 0.28, p.wood); m.box(0, 0.98, 0.02, 1.0, 1.02, 0.03, CHROME); m.quad([-0.47, 1.01, 0.037], [0.47, 1.01, 0.037], [0.47, 1.97, 0.037], [-0.47, 1.97, 0.037], mat("#b9c8ce", Layer.Plain, 1)); for (const s of [-1, 1]) m.box(s * 0.56, 1.1, 0.03, 0.05, 0.8, 0.05, LIT); for (let k = 0; k < 6; k++) m.cyl(-0.42 + k * 0.12, 0.84, 0.12, 0.022, 0.02, 0.13 + (k % 3) * 0.03, 6, [p.pillow, WHITE, BLACK][k % 3]!); m.cyl(0, 0, 1.15, 0.28, 0.28, 0.05, 14, CHROME); m.cyl(0, 0.05, 1.15, 0.06, 0.06, 0.42, 8, CHROME, false); m.soft(0, 0.47, 1.12, 0.56, 0.14, 0.56, BLACK); m.soft(0, 0.6, 1.42, 0.54, 0.62, 0.13, BLACK, 0.05); m.soft(0, 1.22, 1.42, 0.28, 0.16, 0.1, BLACK, 0.04); for (const s of [-1, 1]) { m.soft(s * 0.31, 0.68, 1.15, 0.08, 0.07, 0.5, BLACK, 0.02); m.box(s * 0.31, 0.48, 1.15, 0.04, 0.2, 0.3, CHROME); } m.box(0, 0.16, 0.76, 0.42, 0.04, 0.26, CHROME); } });
export const washers = (n: number): Item => ({ w: n * 0.72, d: 0.75, h: 1.75, clear: 0.8, spots: [{ kind: "work", x: 0, z: 1.2, yaw: Math.PI }], draw: m => { for (let j = 0; j < 2; j++) for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * 0.72; m.box(x, j * 0.88, 0.36, 0.7, 0.86, 0.72, mat("#d8dcde", Layer.Plain, 0.5)); picture(m, PIC.washer, x, j * 0.88, 0.723, 0.68, 0.86, 0, 0.4); } } });
export const hangingClothes = (r: R, w: number): Item => { const o = r() * 5; return { w, d: 0.6, h: 2.3, solid: null, draw: m => { m.bar([-w / 2, 2.25, 0.3], [w / 2, 2.25, 0.3], 0.035, CHROME); for (const s of [-1, 1]) m.bar([s * (w / 2 - 0.05), 2.25, 0.3], [s * (w / 2 - 0.05), 2.25, 0.0], 0.03, CHROME); for (const [z, a] of [[0.42, 0], [0.18, Math.PI]] as const) m.at(0, 0, z, a, () => goods(m, Layer.Clothes, 0, 0.95, 0, w - 0.1, 1.3, o, 0.28)); } }; };
export const ironing = (p: Palette): Item => ({ w: 1.5, d: 0.6, h: 1.05, clear: 0.6, spots: [{ kind: "work", x: 0, z: 1.0, yaw: Math.PI }], draw: m => { m.soft(0, 0.86, 0.3, 1.45, 0.06, 0.5, p.cloth2, 0.02); for (const s of [-1, 1]) m.bar([s * 0.55, 0, 0.12], [-s * 0.45, 0.86, 0.42], 0.03, STEEL); m.at(0.35, 0.92, 0.3, 0.3, () => { m.box(0, 0, 0, 0.24, 0.05, 0.11, STEEL); m.box(0, 0.09, 0, 0.18, 0.03, 0.035, BLACK); m.box(-0.07, 0.05, 0, 0.03, 0.04, 0.03, BLACK); }); m.soft(-0.4, 0.92, 0.3, 0.34, 0.12, 0.3, WHITE, 0.02); } });
/** a baker's oven (the tannour's mouth in a tiled hood) and the racks of bread */
export const oven = (): Item => ({ w: 1.9, d: 1.2, h: 2.3, clear: 0.9, solid: [{ x: 0, z: 0.6, w: 1.9, d: 1.2, h: 2.2 }], spots: [{ kind: "work", x: 0, z: 1.7, yaw: Math.PI }], lamp: [0, 1.15, 1.5, 0.5], draw: m => { m.box(0, 0, 0.6, 1.9, 1.0, 1.2, mat("#b5623f", Layer.SmallTile, 0.3)); m.box(0, 1.0, 0.45, 1.9, 1.25, 0.9, mat("#c9764f", Layer.SmallTile, 0.3)); m.box(0, 1.08, 0.905, 0.9, 0.46, 0.012, BLACK); m.quad([-0.38, 1.12, 0.92], [0.38, 1.12, 0.92], [0.3, 1.36, 0.92], [-0.3, 1.36, 0.92], mat("#ff8a2a", Layer.Plain, 0, 0.95)); m.box(0, 1.0, 1.05, 1.9, 0.05, 0.3, STEEL); for (let k = 0; k < 4; k++) m.cyl(-0.6 + k * 0.4, 1.05, 1.06, 0.15, 0.13, 0.025, 12, mat("#d9a35c")); } });
export const breadRack = (r: R, w = 1.4): Item => { const o = Math.floor(r() * 4) * 0.4; return { w, d: 0.5, h: 1.9, clear: 0.6, spots: [{ kind: "browse", x: 0, z: 1.05, yaw: Math.PI }], draw: m => { const f = mat("#8a6a45", Layer.Wood); m.box(0, 0, 0.25, w, 1.9, 0.5, f, { skip: "f" }); for (let j = 0; j < 4; j++) { m.box(0, 0.25 + j * 0.42, 0.26, w - 0.04, 0.03, 0.46, f); for (let k = 0; k < Math.floor(w / 0.2); k++) { const x = -w / 2 + 0.14 + k * 0.2; if ((j + Math.floor(o * 5)) % 2) m.cyl(x, 0.28 + j * 0.42, 0.3, 0.09, 0.075, 0.05 + (k % 3) * 0.03, 9, mat(k % 2 ? "#d9a35c" : "#c98a45")); else m.soft(x, 0.28 + j * 0.42, 0.28, 0.13, 0.11, 0.34, mat(k % 2 ? "#c07f3c" : "#d49a55"), 0.05); } } } }; };
export const perfumeCase = (p: Palette, w = 1.3): Item => ({ w, d: 0.5, h: 2.0, clear: 0.6, spots: [{ kind: "browse", x: 0, z: 1.05, yaw: Math.PI }], lamp: [0, 1.9, 0.7, 0.3], draw: m => { m.box(0, 0, 0.25, w, 2, 0.5, p.dark, { skip: "f" }); m.box(0, 0, 0.26, w, 0.5, 0.48, p.dark); for (let j = 0; j < 4; j++) { m.box(0, 0.5 + j * 0.36, 0.26, w - 0.04, 0.02, 0.44, GLASSY); for (let k = 0; k < Math.floor(w / 0.13); k++) { const x = -w / 2 + 0.1 + k * 0.13, h = 0.1 + ((k * 5 + j * 3) % 4) * 0.03; m.box(x, 0.52 + j * 0.36, 0.3, 0.065, h, 0.05, [GOLD, mat("#7a2f3b", Layer.Plain, 0.9), mat("#2f5f6d", Layer.Plain, 0.9), mat("#e0b860", Layer.Plain, 0.9), CHROME][(k + j) % 5]!, { skip: "b" }); m.cyl(x, 0.52 + j * 0.36 + h, 0.3, 0.014, 0.014, 0.035, 4, GOLD, false); } } m.box(0, 1.94, 0.44, w - 0.08, 0.03, 0.04, LIT); } });

// ---- offices, schools, halls, sheds ----------------------------------------------------------------------

/** four desks back to back */
export function deskGroup(p: Palette, rows = 2): Item {
  const w = rows * 1.5, d = 3.3, zc = d / 2, spots: NonNullable<Item["spots"]> = [], solid: Solid[] = [{ x: 0, z: zc, w, d: 1.5, h: 0.75 }];
  for (let k = 0; k < rows; k++) for (const s of [1, -1]) { const x = (k - (rows - 1) / 2) * 1.5; spots.push({ kind: "desk", x, z: zc + s * 1.05, yaw: s > 0 ? Math.PI : 0 }); solid.push({ x, z: zc + s * 1.05, w: 0.45, d: 0.45, h: 0.9 }); }
  return { w, d, h: 1.25, solid, spots, draw: m => { const top = mat("#d9cdb8", Layer.Wood, 0.3), scr = mat("#7f8c93", Layer.Weave); m.box(0, 0.75, zc, w, 0.42, 0.03, scr); for (let k = 0; k < rows; k++) for (const s of [0, Math.PI]) m.at((k - (rows - 1) / 2) * 1.5, 0, zc, s, () => { m.box(0, 0.71, 0.38, 1.48, 0.03, 0.72, top, { under: true }); for (const q of [-1, 1]) m.box(q * 0.71, 0, 0.38, 0.04, 0.71, 0.66, STEEL, { skip: "tb" }); m.box(0.55, 0.05, 0.4, 0.38, 0.6, 0.5, WHITE, { skip: "tbr" }); m.box(0, 0.74, 0.2, 0.2, 0.02, 0.15, BLACK, { skip: "b" }); m.box(0, 0.76, 0.17, 0.04, 0.12, 0.03, BLACK, { skip: "tb" }); m.box(0, 0.84, 0.16, 0.54, 0.32, 0.03, BLACK); picture(m, PIC.screen, 0, 0.855, 0.178, 0.5, 0.29, 0.32, 0.3); m.box(0, 0.74, 0.46, 0.42, 0.015, 0.14, BLACK); m.box(-0.5, 0.74, 0.5, 0.21, 0.02, 0.29, WHITE); if (!m.lite) { m.cyl(0.42, 0.74, 0.5, 0.035, 0.038, 0.09, 7, s ? p.pillow : CERAMIC); m.box(-0.45, 0.74, 0.16, 0.22, 0.2, 0.2, s ? p.cloth2 : BLACK, { skip: "b" }); } officeChair(m, 0, 1.05, Math.PI); }); void p; } };
}
export function meetingTable(p: Palette, w: number): Item { const t = table(p, w, 1.2, Math.max(6, Math.round(w / 0.75) * 2 + 2)); return t; }
export const waterCooler = (): Item => ({ w: 0.4, d: 0.4, h: 1.35, draw: m => { m.box(0, 0, 0.2, 0.34, 0.95, 0.34, WHITE); m.cyl(0, 0.95, 0.2, 0.13, 0.13, 0.34, 10, mat("#9cc4d9", Layer.Plain, 0.9)); m.box(0, 0.62, 0.375, 0.2, 0.18, 0.02, STEEL); } });
export function reception(p: Palette, w = 2.8): Item { return { w, d: 1.7, h: 1.15, solid: [{ x: 0, z: 1.3, w, d: 0.7, h: 1.1 }], clear: 0.9, spots: [{ kind: "till", x: 0, z: 0.55, yaw: 0 }, { kind: "counter", x: 0, z: 2.15, yaw: Math.PI }], draw: m => { m.box(0, 0, 1.5, w, 1.08, 0.16, p.wood); m.box(0, 1.08, 1.45, w + 0.06, 0.05, 0.36, p.stone, { under: true }); m.box(0, 0.7, 1.2, w - 0.06, 0.04, 0.6, p.wood); for (const s of [-1, 1]) m.box(s * (w / 2 - 0.03), 0, 1.25, 0.06, 1.08, 0.6, p.wood); m.box(0, 0.12, 1.587, w * 0.72, 0.03, 0.012, GOLD); m.box(0, 0.95, 1.587, w * 0.72, 0.03, 0.012, GOLD); m.at(-0.45, 0.74, 1.15, Math.PI, () => { m.box(0, 0, 0, 0.5, 0.36, 0.03, BLACK); picture(m, PIC.screen, 0, 0.02, 0.017, 0.46, 0.32, 0.32); }); officeChair(m, 0, 0.55, 0); } }; }
export const mailboxes = (): Item => ({ w: 1.5, d: 0.3, h: 1.75, solid: [{ x: 0, z: 0.13, w: 1.5, d: 0.26, h: 1.75 }], clear: 0.6, draw: m => { m.box(0, 0.65, 0.12, 1.5, 1.1, 0.24, STEEL, { under: true }); picture(m, PIC.mailbox, 0, 0.66, 0.243, 1.48, 1.08, 0, 0.5); } });
export function classroom(cols: number, rowsN: number, p: Palette): Item {
  const w = cols * 1.35, d = rowsN * 1.35, spots: NonNullable<Item["spots"]> = [], solid: Solid[] = [];
  for (let j = 0; j < rowsN; j++) for (let k = 0; k < cols; k++) { const x = (k - (cols - 1) / 2) * 1.35, z = 0.5 + j * 1.35; spots.push({ kind: "desk", x, z: z - 0.1, yaw: 0 }); solid.push({ x, z: z + 0.3, w: 0.66, d: 0.45, h: 0.72 }, { x, z: z - 0.12, w: 0.36, d: 0.36, h: 0.45 }); }
  return { w, d, h: 0.85, spots, solid, draw: m => { const top = mat("#c9a878", Layer.Wood, 0.3), blue = mat("#3f6f9c", Layer.Plain, 0.3); for (let j = 0; j < rowsN; j++) for (let k = 0; k < cols; k++) { const x = (k - (cols - 1) / 2) * 1.35, z = 0.5 + j * 1.35; m.box(x, 0.69, z + 0.3, 0.68, 0.03, 0.47, top, { under: true }); m.box(x, 0.56, z + 0.28, 0.6, 0.02, 0.36, STEEL); for (const s of [-1, 1]) { m.box(x + s * 0.3, 0, z + 0.3, 0.03, 0.69, 0.03, STEEL, { skip: "t" }); m.box(x + s * 0.3, 0, z + 0.3, 0.03, 0.03, 0.42, STEEL, { skip: "fb" }); } m.at(x, 0, z - 0.12, 0, () => { for (const a of [-0.16, 0.16]) { m.box(a, 0, 0.14, 0.025, 0.43, 0.025, STEEL, { skip: "t" }); m.box(a, 0, -0.16, 0.025, 0.78, 0.025, STEEL); } m.box(0, 0.42, 0, 0.36, 0.03, 0.36, blue, { under: true }); m.box(0, 0.58, -0.17, 0.35, 0.2, 0.025, blue); }); if ((k * 3 + j) % 3 === 0) m.box(x + 0.1, 0.72, z + 0.32, 0.2, 0.03, 0.27, [WHITE, p.pillow, blue][(k + j) % 3]!); } } };
}
export const board = (w: number): Item => ({ w, d: 0.12, h: 2.2, solid: null, draw: m => { m.box(0, 0.85, 0.03, w, 1.25, 0.05, STEEL); const n = w > 2.6 ? 2 : 1; for (let k = 0; k < n; k++) picture(m, PIC.whiteboard, (k - (n - 1) / 2) * w / n, 0.89, 0.058, w / n - 0.05, 1.17, 0, 0.5); m.box(0, 0.83, 0.07, w * 0.6, 0.03, 0.06, STEEL); } });
export const lockers = (w: number): Item => ({ w, d: 0.45, h: 1.8, draw: m => { m.box(0, 0, 0.22, w, 1.8, 0.44, mat("#5f86a8", Layer.Plain, 0.4)); const n = Math.round(w / 0.38); for (let k = 0; k <= n; k++) m.quad([-w / 2 + k * w / n - 0.006, 0.05, 0.443], [-w / 2 + k * w / n + 0.006, 0.05, 0.443], [-w / 2 + k * w / n + 0.006, 1.78, 0.443], [-w / 2 + k * w / n - 0.006, 1.78, 0.443], BLACK); for (let k = 0; k < n; k++) for (const y of [0.55, 0.58, 1.4, 1.43]) { const x = -w / 2 + (k + 0.5) * w / n; m.quad([x - 0.07, y, 0.443], [x + 0.07, y, 0.443], [x + 0.07, y + 0.012, 0.443], [x - 0.07, y + 0.012, 0.443], BLACK); } m.quad([-w / 2, 0.92, 0.443], [w / 2, 0.92, 0.443], [w / 2, 0.93, 0.443], [-w / 2, 0.93, 0.443], BLACK); } });
/** chairs in a row on one beam, for waiting on */
export const waitingSeats = (n: number, c: Mat): Item => ({ w: n * 0.56 + 0.06, d: 0.62, h: 0.84, clear: 0.6, solid: [{ x: 0, z: 0.31, w: n * 0.56, d: 0.6, h: 0.62 }], spots: Array.from({ length: n }, (_, k) => ({ kind: "seat" as const, x: (k - (n - 1) / 2) * 0.56, z: 0.36, yaw: 0 })), draw: m => {
  m.box(0, 0.3, 0.3, n * 0.56, 0.05, 0.06, STEEL, { under: true });
  for (const s of [-1, 1]) { const x = s * (n * 0.28 - 0.2); m.box(x, 0, 0.3, 0.05, 0.3, 0.05, STEEL); m.box(x, 0, 0.32, 0.05, 0.03, 0.56, STEEL); }
  for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * 0.56; m.soft(x, 0.36, 0.34, 0.5, 0.07, 0.48, c, 0.025); m.soft(x, 0.44, 0.08, 0.5, 0.4, 0.06, c, 0.025); }
  for (let k = 0; k <= n; k++) m.box((k - n / 2) * 0.56, 0.36, 0.33, 0.035, 0.22, 0.36, STEEL);
} });
/** a doctor's couch behind its curtain rail, a sheet of paper down it */
export const couch = (): Item => ({ w: 0.72, d: 1.95, h: 0.95, clear: 0.6, solid: [{ x: 0, z: 0.97, w: 0.7, d: 1.9, h: 0.72 }], draw: m => { const c = mat("#3f7f86", Layer.Plain, 0.35); m.box(0, 0.08, 0.98, 0.58, 0.5, 1.7, WHITE); m.soft(0, 0.6, 1.2, 0.68, 0.11, 1.45, c, 0.03); m.at(0, 0.62, 0.52, 0, () => { m.quad([-0.34, 0.09, 0], [0.34, 0.09, 0], [0.34, 0.36, -0.46], [-0.34, 0.36, -0.46], c); m.quad([0.34, 0, 0], [-0.34, 0, 0], [-0.34, 0.27, -0.46], [0.34, 0.27, -0.46], c); m.quad([-0.34, 0.27, -0.47], [-0.34, 0, 0], [-0.34, 0.09, 0], [-0.34, 0.36, -0.46], c); m.quad([0.34, 0, 0], [0.34, 0.27, -0.47], [0.34, 0.36, -0.46], [0.34, 0.09, 0], c); }); m.quad([-0.22, 0.714, 1.9], [0.22, 0.714, 1.9], [0.22, 0.714, 0.55], [-0.22, 0.714, 0.55], PAPER); m.box(0, 0.57, 1.0, 0.6, 0.04, 1.75, STEEL); } });
/** a place to be seen in: a couch, a curtain on its rail either side, a trolley */
export const bay = (w = 2.4): Item => { const c = couch(), cloth = mat("#8fb4b8", Layer.Curtain); return { w, d: 2.1, h: 2.15, clear: 0.7, solid: [{ x: 0, z: 0.97, w: 0.7, d: 1.9, h: 0.72 }, { x: w / 2 - 0.03, z: 0.75, w: 0.06, d: 1.4, h: 2 }, { x: -0.75, z: 0.25, w: 0.44, d: 0.4, h: 0.8 }], spots: [{ kind: "work", x: 0.65, z: 1.2, yaw: -Math.PI / 2 }], draw: m => {
  c.draw(m); m.box(-0.75, 0.1, 0.25, 0.42, 0.66, 0.38, WHITE); for (const y of [0.25, 0.45, 0.65]) m.box(-0.75, y, 0.445, 0.14, 0.015, 0.012, CHROME); m.cyl(-0.82, 0.76, 0.22, 0.035, 0.035, 0.14, 7, GLASSY); m.box(-0.66, 0.76, 0.24, 0.12, 0.07, 0.16, mat("#4f9fb0", Layer.Plain, 0.3));
  const x = w / 2 - 0.03, n = 14, a = 0.05, b = 1.5; m.bar([x, 2.1, 0], [x, 2.1, 2.05], 0.03, CHROME);
  for (let k = 0; k < n; k++) { const z0 = a + (b - a) * k / n, z1 = a + (b - a) * (k + 1) / n, e = (k % 2 ? 1 : -1) * 0.03; m.quad([x - e, 0.3, z1], [x + e, 0.3, z0], [x + e, 2.08, z0], [x - e, 2.08, z1], cloth, [z1, 0.3, z0, 0.3, z0, 2.08, z1, 2.08]); }
} }; };
/** a heap of what's on offer, its price over it */
export const offer = (r: R, k: number): Item => { const l = [Layer.Groceries, Layer.Cans, Layer.Drinks][k % 3]!, o = r() * 3, c = pic(l, 0.15); return { w: 1.3, d: 1.1, h: 1.75, solid: [{ x: 0, z: 0.55, w: 1.3, d: 1.1, h: 1.0 }], spots: [{ kind: "browse", x: 0, z: 1.55, yaw: Math.PI }], draw: m => {
  m.box(0, 0, 0.55, 1.25, 0.14, 1.05, mat("#a07d50", Layer.Wood));
  for (const [y, w, d] of [[0.14, 1.15, 0.95], [0.54, 0.85, 0.7]] as const) { for (const a of [0, 1, 2, 3]) { const W = a % 2 ? d : w, D = a % 2 ? w : d; m.at(0, 0, 0.55, a * Math.PI / 2, () => goods(m, l, 0, y, D / 2, W, 0.4, o + a)); } m.quad([-w / 2, y + 0.4, 0.55 + d / 2], [w / 2, y + 0.4, 0.55 + d / 2], [w / 2, y + 0.4, 0.55 - d / 2], [-w / 2, y + 0.4, 0.55 - d / 2], c); }
  m.bar([0, 0.94, 0.55], [0, 1.4, 0.55], 0.025, STEEL); m.box(0, 1.35, 0.55, 0.5, 0.36, 0.03, TAG); m.box(0, 1.42, 0.55, 0.36, 0.08, 0.034, mat("#c8322b", Layer.Plain, 0.2)); m.box(-0.06, 1.55, 0.55, 0.22, 0.07, 0.034, BLACK);
} }; };
/** an office's copier; its row of steel drawers */
export const copier = (): Item => ({ w: 0.7, d: 0.68, h: 1.12, clear: 0.6, spots: [{ kind: "work", x: 0, z: 1.1, yaw: Math.PI }], draw: m => { const g = mat("#cfd3d5", Layer.Plain, 0.3); m.box(0, 0.04, 0.34, 0.62, 0.86, 0.62, g); for (let k = 0; k < 3; k++) { m.box(0, 0.1 + k * 0.2, 0.655, 0.58, 0.18, 0.012, WHITE); m.box(0, 0.22 + k * 0.2, 0.664, 0.18, 0.02, 0.014, BLACK); } m.box(0, 0.9, 0.34, 0.66, 0.05, 0.64, BLACK); m.box(-0.03, 0.95, 0.32, 0.58, 0.13, 0.54, g); m.at(0.2, 0.96, 0.64, 0, () => m.quad([-0.12, 0, 0.03], [0.12, 0, 0.03], [0.12, 0.09, -0.03], [-0.12, 0.09, -0.03], mat("#5fa9d8", Layer.Plain, 0.4, 0.4))); m.box(0.36, 0.55, 0.34, 0.06, 0.02, 0.42, PAPER, { under: true }); } });
export const files = (w = 1.4): Item => ({ w, d: 0.48, h: 1.32, clear: 0.6, draw: m => { const g = mat("#a9afb2", Layer.Plain, 0.35), n = Math.max(1, Math.round(w / 0.46)); m.box(0, 0, 0.23, w, 1.32, 0.45, g); for (let k = 0; k < n; k++) for (let j = 0; j < 4; j++) { const x = (k - (n - 1) / 2) * w / n; m.quad([x - w / n / 2 + 0.008, 0.02 + j * 0.32, 0.457], [x + w / n / 2 - 0.008, 0.02 + j * 0.32, 0.457], [x + w / n / 2 - 0.008, 0.032 + j * 0.32, 0.457], [x - w / n / 2 + 0.008, 0.032 + j * 0.32, 0.457], BLACK); if (m.lite) continue; m.box(x, 0.24 + j * 0.32, 0.465, 0.13, 0.02, 0.02, CHROME, { skip: "b" }); m.quad([x - 0.04, 0.17 + j * 0.32, 0.458], [x + 0.04, 0.17 + j * 0.32, 0.458], [x + 0.04, 0.21 + j * 0.32, 0.458], [x - 0.04, 0.21 + j * 0.32, 0.458], PAPER); } } });
/** a long bench along a wall */
export const bench = (p: Palette, w = 1.8): Item => ({ w, d: 0.45, h: 0.46, clear: 0.5, spots: [{ kind: "seat", x: -w / 4, z: 0.28, yaw: 0 }, { kind: "seat", x: w / 4, z: 0.28, yaw: 0 }], draw: m => { for (let k = 0; k < 3; k++) m.box(0, 0.42, 0.09 + k * 0.14, w, 0.04, 0.12, p.wood, { under: true }); for (const s of [-1, 1]) m.box(s * (w / 2 - 0.2), 0, 0.23, 0.05, 0.42, 0.4, STEEL, { skip: "t" }); } });
/** a stack of shopping baskets */
export const baskets = (): Item => ({ w: 0.5, d: 0.4, h: 0.75, draw: m => { const c = mat("#c8322b", Layer.Plain, 0.3); for (let k = 0; k < 7; k++) m.box(0, 0.02 + k * 0.075, 0.2, 0.44, 0.05, 0.3, c, { under: true }); m.box(0, 0.545, 0.2, 0.44, 0.17, 0.3, c, { skip: "t" }); m.quad([-0.2, 0.56, 0.33], [0.2, 0.56, 0.33], [0.2, 0.56, 0.07], [-0.2, 0.56, 0.07], BLACK); m.bar([-0.21, 0.72, 0.2], [0.21, 0.72, 0.2], 0.02, BLACK); } });
/** a round pillar that holds a wide floor up, dressed in stone to a height */
export const pillar = (h: number): Item => ({ w: 0.62, d: 0.62, h, draw: m => { m.cyl(0, 0, 0.31, 0.3, 0.3, h, 16, mat("#e9e5dc", Layer.Stucco), false); m.cyl(0, 0, 0.31, 0.31, 0.31, 1.2, 16, mat("#cfc4b0", Layer.Marble, 0.6), false); m.cyl(0, 1.2, 0.31, 0.315, 0.315, 0.03, 16, STEEL, false); } });
/** a warehouse's rack: uprights, beams, pallets of boxes */
export function rack(r: R, w: number, h: number): Item {
  const levels = Math.max(1, Math.floor(h / 1.7)), n = Math.max(1, Math.round(w / 1.3)), fill = Array.from({ length: levels * n * 4 }, () => r());
  return { w, d: 1.1, h, clear: 1.2, spots: [{ kind: "work", x: 0, z: 1.8, yaw: Math.PI }], draw: m => { const up = mat("#2f5f9c", Layer.Plain, 0.3), beam = mat("#e07a24", Layer.Plain, 0.3), pal = mat("#a07d50", Layer.Wood); for (let k = 0; k <= Math.ceil(w / 2.6); k++) { const x = -w / 2 + k * w / Math.ceil(w / 2.6); for (const z of [0.06, 1.04]) m.box(x, 0, z, 0.08, h, 0.08, up); for (let y = 0.3; y < h - 0.5; y += 1.2) m.bar([x, y, 0.06], [x, y + 0.9, 1.04], 0.03, up); } for (let j = 0; j < levels; j++) { const y = j * 1.7; if (j) for (const z of [0.06, 1.04]) m.box(0, y - 0.1, z, w, 0.1, 0.05, beam, { under: true }); for (let k = 0; k < n; k++) { const f = fill[(j * n + k) * 4]!, x = -w / 2 + (k + 0.5) * w / n; if (f < 0.16) continue; m.box(x, y, 0.55, 1.1, 0.13, 0.98, pal); const c = f < 0.5 ? mat("#b98f5e", Layer.Plain) : f < 0.7 ? mat("#c9a878", Layer.Groceries) : f < 0.85 ? mat("#dfe3e4", Layer.Weave, 0.4) : mat("#9c7a4c", Layer.Plain), hh = 0.6 + fill[(j * n + k) * 4 + 1]! * 0.75; if (f < 0.5) for (let a = 0; a < 2; a++) for (let b = 0; b * 0.42 < hh; b++) m.box(x - 0.26 + a * 0.52, y + 0.13 + b * 0.42, 0.55, 0.5, 0.41, 0.92, c); else m.box(x, y + 0.13, 0.55, 1.04, hh, 0.94, c); } } } };
}
export const pallet = (r: R): Item => { const h = 0.5 + r() * 0.9, a = r(); return { w: 1.2, d: 1.1, h: h + 0.14, draw: m => { m.box(0, 0, 0.55, 1.15, 0.14, 1.0, mat("#a07d50", Layer.Wood)); if (a < 0.6) for (let k = 0; k < 2; k++) for (let j = 0; j * 0.4 < h; j++) m.box(-0.28 + k * 0.56, 0.14 + j * 0.4, 0.55, 0.54, 0.39, 0.94, mat("#b98f5e")); else for (let k = 0; k < 4; k++) m.cyl(-0.28 + (k % 2) * 0.56, 0.14, 0.3 + Math.floor(k / 2) * 0.5, 0.25, 0.25, 0.8, 12, mat(["#2f6fb5", "#c8322b", "#3f9447", "#454a4e"][k]!, Layer.Plain, 0.4)); } }; };
export const drums = (): Item => ({ w: 1.3, d: 0.7, h: 0.88, draw: m => { for (let k = 0; k < 2; k++) { m.cyl(-0.32 + k * 0.64, 0, 0.35, 0.29, 0.29, 0.87, 14, mat(k ? "#b8322b" : "#2f5f9c", Layer.Plain, 0.4)); for (const y of [0.28, 0.58]) m.cyl(-0.32 + k * 0.64, y, 0.35, 0.3, 0.3, 0.03, 14, STEEL, false); } } });
export const tyres = (r: R): Item => ({ w: 1.5, d: 0.75, h: 1.3, draw: m => { for (let s = 0; s < 2; s++) { const n = 3 + Math.floor(r() * 3); for (let k = 0; k < n; k++) m.cyl(-0.37 + s * 0.74, k * 0.21, 0.37, 0.33, 0.33, 0.2, 14, mat("#1d1e20", Layer.Plain, 0.15)); m.cyl(-0.37 + s * 0.74, n * 0.21 - 0.005, 0.37, 0.19, 0.19, 0.01, 12, mat("#0c0c0d")); } } });
export const workbench = (p: Palette, w = 2.2): Item => ({ w, d: 0.7, h: 1.9, solid: [{ x: 0, z: 0.35, w, d: 0.7, h: 0.92 }], clear: 0.8, spots: [{ kind: "work", x: 0, z: 1.15, yaw: Math.PI }], draw: m => { m.box(0, 0.84, 0.35, w, 0.08, 0.7, p.wood, { under: true }); m.at(0, 0, 0, 0, () => legs(m, w - 0.1, 0.6, 0.84, 0.08, 0.05, STEEL)); m.box(-w * 0.25, 0.3, 0.35, w * 0.42, 0.5, 0.55, mat("#b8322b", Layer.Plain, 0.4)); for (let k = 0; k < 3; k++) m.box(-w * 0.25, 0.36 + k * 0.15, 0.63, w * 0.36, 0.015, 0.012, CHROME); m.box(0, 1.1, 0.02, w - 0.1, 0.8, 0.025, mat("#5d6468", Layer.Plain, 0.2)); for (let k = 0; k < 9; k++) { const x = -w / 2 + 0.2 + k * (w - 0.4) / 8; m.box(x, 1.25 + (k % 3) * 0.08, 0.045, 0.035, 0.3, 0.02, k % 2 ? CHROME : mat("#c8322b", Layer.Plain, 0.3)); } m.box(w * 0.3, 0.92, 0.3, 0.16, 0.18, 0.22, STEEL); } });
/** a two-post lift with a car's body on it (plain: a workshop's job) */
export const carLift = (r: R): Item => {
  const col = one(r, ["#d9dcde", "#8a1f26", "#23405f", "#2b2d31", "#c9b48f"]), y = r() < 0.5 ? 1.55 : 0.55;
  // a saloon from the side: (along it, low edge, high edge) at its stations, and how wide it is there; then its cabin
  const hull: [number, number, number, number][] = [[0.42, 0.3, 0.62, 0.72], [0.6, 0.18, 0.74, 0.84], [1.6, 0.14, 0.8, 0.89], [3.0, 0.14, 0.78, 0.89], [4.2, 0.18, 0.66, 0.84], [4.75, 0.26, 0.54, 0.7]];
  const cabin: [number, number, number][] = [[0.95, 0.76, 0.8], [1.65, 1.3, 0.62], [2.75, 1.32, 0.62], [3.65, 0.76, 0.8]];
  return {
    w: 3.4, d: 5.2, h: 3.2, solid: [{ x: -1.5, z: 2.4, w: 0.35, d: 0.5, h: 3 }, { x: 1.5, z: 2.4, w: 0.35, d: 0.5, h: 3 }, { x: 0, z: 2.6, w: 1.9, d: 4.4, y0: y, h: 1.3 }], spots: [{ kind: "work", x: 0, z: 0.3, yaw: 0 }],
    draw: m => {
      const post = mat("#2f5f9c", Layer.Plain, 0.4), c = mat(col, Layer.Plain, 0.75), under = mat("#26282b", Layer.Plain, 0.1);
      for (const s of [-1, 1]) { m.box(s * 1.5, 0, 2.4, 0.3, 3.1, 0.4, post); m.box(s * 1.5, 0, 2.4, 0.5, 0.05, 0.9, post); m.box(s * 1.05, y - 0.02, 1.9, 0.75, 0.1, 0.12, post, { under: true }); m.box(s * 1.05, y - 0.02, 3.0, 0.75, 0.1, 0.12, post, { under: true }); }
      m.box(0, 3.0, 2.4, 3.0, 0.14, 0.3, post, { under: true });
      for (let k = 0; k + 1 < hull.length; k++) {
        const [z0, a0, b0, w0] = hull[k]!, [z1, a1, b1, w1] = hull[k + 1]!;
        m.quad([-w0, y + b0, z0], [-w1, y + b1, z1], [w1, y + b1, z1], [w0, y + b0, z0], c); m.quad([w0, y + a0, z0], [w1, y + a1, z1], [-w1, y + a1, z1], [-w0, y + a0, z0], under);
        m.quad([w1, y + a1, z1], [w0, y + a0, z0], [w0, y + b0, z0], [w1, y + b1, z1], c); m.quad([-w0, y + a0, z0], [-w1, y + a1, z1], [-w1, y + b1, z1], [-w0, y + b0, z0], c);
      }
      const [f, e] = [hull[hull.length - 1]!, hull[0]!];
      m.quad([-f[3], y + f[1], f[0]], [f[3], y + f[1], f[0]], [f[3], y + f[2], f[0]], [-f[3], y + f[2], f[0]], c); m.quad([e[3], y + e[1], e[0]], [-e[3], y + e[1], e[0]], [-e[3], y + e[2], e[0]], [e[3], y + e[2], e[0]], c);
      for (let k = 0; k + 1 < cabin.length; k++) { const [z0, h0, w0] = cabin[k]!, [z1, h1, w1] = cabin[k + 1]!, g = k === 1 ? c : GLASSY; m.quad([-w0, y + h0, z0], [-w1, y + h1, z1], [w1, y + h1, z1], [w0, y + h0, z0], g); }
      for (const s of [-1, 1]) { const p = cabin.map(([z, h, w]) => [s * w, y + h, z]); const [a, b, q, d] = s > 0 ? [p[3]!, p[0]!, p[1]!, p[2]!] : [p[0]!, p[3]!, p[2]!, p[1]!]; m.quad(a, b, q, d, GLASSY); }
      for (const s of [-1, 1]) for (const z of [1.2, 3.85]) { const n = 14, R = 0.32; for (let k = 0; k < n; k++) { const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2, P = (a: number, x: number, q: number) => [s * x, y + 0.2 + Math.sin(a) * q, z + Math.cos(a) * q]; const i = P(a0, 0.92, R), j = P(a1, 0.92, R), t = P(a1, 0.72, R), u = P(a0, 0.72, R), o = [s * 0.92, y + 0.2, z]; if (s > 0) { m.quad(i, u, t, j, BLACK); m.quad(o, j, i, o, k % 2 ? CHROME : STEEL); } else { m.quad(i, j, t, u, BLACK); m.quad(o, i, j, o, k % 2 ? CHROME : STEEL); } } }
      for (const s of [-1, 1]) { m.box(s * 0.52, y + 0.38, 4.752, 0.26, 0.11, 0.02, mat("#e9eef2", Layer.Plain, 0.9)); m.box(s * 0.55, y + 0.46, 0.41, 0.26, 0.1, 0.02, mat("#8a1512", Layer.Plain, 0.8)); }
    },
  };
};

// ---- mosques ---------------------------------------------------------------------------------------------

/** the mihrab: a niche in a tiled, arched surround, on the wall or on a pier of its own `pier` deep */
export const mihrab = (h: number, col: Mat, pier = 0, inner: Mat = mat("#1f5a4a", Layer.SmallTile, 0.5)): Item => { const w = 3.0, H = Math.min(3.6, h - 0.5); return { w, d: pier + 0.4, h: H, solid: [{ x: 0, z: pier / 2 + 0.1, w, d: pier + 0.2, h: H }], draw: m0 => { if (pier) m0.box(0, 0, pier / 2, w + 0.12, H + 0.16, pier, col); m0.at(0, 0, pier, 0, () => { const m = m0; const tile = mat("#e9e2d0", Layer.SmallTile, 0.5), n = 10, R = 0.75, y0 = H - 1.35; m.box(0, 0, 0.09, w, H, 0.18, col); m.box(0, H, 0.12, w + 0.2, 0.16, 0.28, GOLD, { under: true }); for (const s of [-1, 1]) { m.cyl(s * 1.02, 0, 0.27, 0.11, 0.1, y0, 10, mat("#f3efe6", Layer.Marble, 0.7), false); m.box(s * 1.02, y0, 0.27, 0.28, 0.12, 0.28, GOLD, { under: true }); } for (let k = 0; k < n; k++) { const a0 = k / n * Math.PI, a1 = (k + 1) / n * Math.PI, p = (a: number, r: number): number[] => [Math.cos(a) * r, y0 + 0.12 + Math.sin(a) * r * 1.05, 0.2]; m.quad(p(a0, R + 0.35), p(a1, R + 0.35), p(a1, R), p(a0, R), tile); m.quad([0, y0 + 0.12, 0.186], [p(a0, R)[0]!, p(a0, R)[1]!, 0.186], [p(a1, R)[0]!, p(a1, R)[1]!, 0.186], [0, y0 + 0.12, 0.186], inner); } m.quad([-R, 0, 0.186], [R, 0, 0.186], [R, y0 + 0.12, 0.186], [-R, y0 + 0.12, 0.186], inner); m.quad([-0.5, H - 0.42, 0.184], [0.5, H - 0.42, 0.184], [0.5, H - 0.1, 0.184], [-0.5, H - 0.1, 0.184], GOLD); }); } }; };
/** the minbar: steps up to a seat under a small canopy, along the qibla wall */
export const minbar = (p: Palette): Item => ({ w: 1.0, d: 2.5, h: 3.0, solid: [{ x: 0, z: 0.55, w: 1.0, d: 1.1, h: 1.35 }, { x: 0, z: 1.75, w: 1.0, d: 1.4, h: 0.75 }], draw: m => { m.box(0, 0, 0.5, 0.95, 1.25, 1.0, p.wood); for (let k = 0; k < 5; k++) m.box(0, 0, 1.135 + k * 0.27, 0.86, 1.05 - k * 0.21, 0.27, p.wood, { top: mat("#8e2f2a", Layer.Weave) }); for (const s of [-1, 1]) { m.bar([s * 0.45, 2.1, 1.0], [s * 0.45, 0.95, 2.4], 0.06, p.dark); m.box(s * 0.45, 0, 2.43, 0.08, 1.1, 0.08, p.dark); for (const z of [0.08, 0.95]) m.box(s * 0.43, 1.25, z, 0.07, 1.35, 0.07, p.dark); m.quad(s > 0 ? [0.45, 0.2, 2.36] : [-0.45, 1.25, 1.0], s > 0 ? [0.45, 1.25, 1.0] : [-0.45, 0.2, 2.36], s > 0 ? [0.45, 2.05, 1.0] : [-0.45, 0.92, 2.36], s > 0 ? [0.45, 0.92, 2.36] : [-0.45, 2.05, 1.0], mat("#8a6a45", Layer.Screen)); } m.box(0, 2.6, 0.51, 1.0, 0.1, 1.0, p.dark, { under: true }); m.cyl(0, 2.7, 0.51, 0.42, 0.02, 0.6, 8, p.wood); m.soft(0, 1.25, 0.3, 0.7, 0.12, 0.45, mat("#2f5f4a", Layer.Weave)); } });
/** ablution: a run of taps over a trough, a stone seat before each */
export const taps = (n: number): Item => ({ w: n * 0.8, d: 1.15, h: 1.2, solid: [{ x: 0, z: 0.16, w: n * 0.8, d: 0.32, h: 1.1 }, ...Array.from({ length: n }, (_, k) => ({ x: (k - (n - 1) / 2) * 0.8, z: 0.92, w: 0.36, d: 0.34, h: 0.42 }))], clear: 0.5, spots: Array.from({ length: n }, (_, k) => ({ kind: "tap" as const, x: (k - (n - 1) / 2) * 0.8, z: 0.95, yaw: Math.PI })), draw: m => { const s = mat("#d8d2c4", Layer.Marble, 0.6), t = mat("#8fb3a9", Layer.SmallTile, 0.6); m.box(0, 0, 0.12, n * 0.8, 1.1, 0.24, t); m.box(0, 1.1, 0.14, n * 0.8, 0.05, 0.3, s); m.box(0, 0, 0.55, n * 0.8, 0.06, 0.06, s); for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * 0.8; m.bar([x, 0.78, 0.24], [x, 0.78, 0.36], 0.035, CHROME); m.bar([x, 0.79, 0.35], [x, 0.7, 0.36], 0.03, CHROME); m.cyl(x, 0.8, 0.28, 0.03, 0.03, 0.05, 6, CHROME); m.cyl(x, 0, 0.92, 0.17, 0.18, 0.42, 12, s); } } });
export const quranShelf = (p: Palette, w = 1.6): Item => bookcase(p, w, 1.35, Layer.Books, false);

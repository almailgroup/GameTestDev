/**
 * Real-size Kuwait's facades, as numbers: how each kind of wall is laid out in bays, where its windows
 * and doors are and how they look. One table for everybody: the buildings' shader draws the windows from
 * it (material.ts, as a small texture), and the inside of an opened building (../interiors) cuts its real
 * holes by it, so the two always agree. No three.js here: a worker reads it too.
 *
 * A wall of length L has n bays (`bayCount`), each (L − 2·margin)/n wide; the window sits in the middle of
 * its bay, `sill` to `head` over its storey's floor. A wall says which spec it has, how many bays, which bay
 * of its lowest storey is the door (`NO_DOOR`: none) and which bays have a balcony's door over the ground.
 */

/** what fills a wall's openings */
export const enum Fill {
  /** a window: a frame, mullions, glass, curtains behind */
  Window = 0,
  /** one long window between the wall's ends (piers only every so often) */
  Ribbon = 1,
  /** glass from floor to ceiling, thin mullions */
  Curtain = 2,
  /** a shop's front: glass and its own door in every bay */
  ShopRow = 3,
  /** a shop's window, the door only in the door bay */
  ShopWindow = 4,
  /** roll-up shutters */
  Shutter = 5,
}

export interface WallSpec {
  /** a bay's usual width, and the wall left at each end, m */
  bay: number;
  margin: number;
  /** an opening's width (at most its bay less `pier`), and every other bay's as a share of it */
  w: number;
  alt: number;
  pier: number;
  /** over the storey's floor, m */
  sill: number;
  head: number;
  /** its head's a half circle */
  arch: boolean;
  /** how deep the glass sits in the wall, m */
  recess: number;
  /** the band round it, m (0: none), and how much lighter or darker than the wall */
  trim: number;
  trimTone: number;
  /** upright bars, level bars */
  mull: number;
  bars: number;
  fill: Fill;
  /** the share of rooms lit after dark */
  lit: number;
  /** balconies on the street side: every so many bays (0: none; −1: over the door alone), starting at */
  balc: number;
  balcAt: number;
  /** the room behind, m deep */
  deep: number;
  /** the frames' colour */
  frame: [number, number, number];
  /** a line at each floor (0 … 1: how strong) */
  band: number;
  /** a pierced screen over some of the windows (the share of them) */
  screen: number;
  /** curtains: how much of the glass they hide, at most */
  curtain: number;
  /** roll-down shutters outside: the share of the windows with one let down, some or all of the way */
  shut: number;
  /** how the weather's told on it: rain's streaks, dust (0 … 1) */
  worn: number;
  /** how its wall is dressed round the windows (the shader picks which, by the building's seed) */
  dress: Dress;
}

/** a wall's dressing: none; flats' panels, piers and bands; a house's sills; an office's piers and tinted glass; a shed's painted foot */
export const enum Dress { None = 0, Flats = 1, House = 2, Office = 3, Shed = 4 }

const base: WallSpec = {
  bay: 3.6, margin: 0.5, w: 1.4, alt: 1, pier: 0.7, sill: 0.9, head: 2.45, arch: false, recess: 0.2, trim: 0.12, trimTone: 1.12, mull: 1, bars: 0,
  fill: Fill.Window, lit: 0.34, balc: 0, balcAt: 0, deep: 4.5, frame: [0.8, 0.79, 0.75], band: 0.5, screen: 0, curtain: 0.75,
  shut: 0, worn: 0.4, dress: Dress.None,
};
const HOUSE = { ...base, balc: -1, shut: 0.16, worn: 0.45, dress: Dress.House }, FLAT = { ...base, lit: 0.42, shut: 0.22, worn: 1, dress: Dress.Flats };
const DARK: [number, number, number] = [0.05, 0.05, 0.055], BRONZE: [number, number, number] = [0.13, 0.085, 0.05], WHITE: [number, number, number] = [0.82, 0.82, 0.79], STEEL: [number, number, number] = [0.42, 0.44, 0.46], GREEN: [number, number, number] = [0.07, 0.15, 0.1];

/** the specs, by name (their place in the list is the number a wall carries) */
const LIST = {
  none: { ...base, bay: 1e6, w: 0, band: 0 },
  // ---- houses
  /** the plain Kuwaiti villa: squarish windows in a pale surround */
  villa: { ...HOUSE },
  /** arched windows, narrow, in pairs of leaves */
  villaArch: { ...HOUSE, bay: 3.3, w: 1.25, sill: 0.75, head: 2.65, arch: true, trim: 0.16, trimTone: 1.16, frame: BRONZE, shut: 0 },
  /** the modern box: wide low windows, black frames, no surround */
  villaModern: { ...HOUSE, bay: 5.2, w: 3.1, sill: 0.45, head: 2.65, trim: 0, mull: 2, frame: DARK, band: 0, recess: 0.24, curtain: 0.6 },
  /** tall windows behind pierced screens */
  villaScreen: { ...HOUSE, bay: 3.4, w: 1.3, sill: 0.35, head: 2.75, trim: 0.1, trimTone: 0.8, frame: BRONZE, screen: 0.55, mull: 1, bars: 1, shut: 0 },
  /** tall slots */
  villaSlot: { ...HOUSE, bay: 2.5, w: 0.75, sill: 0.3, head: 2.8, trim: 0, mull: 0, frame: DARK, band: 0.25, recess: 0.26, shut: 0 },
  /** a big window, a small one beside it */
  villaPair: { ...HOUSE, bay: 2.9, w: 1.9, alt: 0.42, sill: 0.8, head: 2.5, trim: 0.09, mull: 1, frame: WHITE },
  /** wide and tall: the living room's glass, next to slim ones */
  villaGlass: { ...HOUSE, bay: 4.7, w: 3.7, alt: 0.3, pier: 0.8, sill: 0.12, head: 2.75, trim: 0, mull: 3, frame: DARK, band: 0, recess: 0.3, curtain: 0.7, shut: 0 },
  /** one strip of glass round the house, a pier here and there */
  villaStrip: { ...HOUSE, bay: 4.4, w: 9, pier: 0.7, sill: 1.05, head: 2.35, trim: 0, mull: 4, fill: Fill.Ribbon, frame: STEEL, band: 0, recess: 0.22, curtain: 0.7, shut: 0 },
  /** French windows, tall, small panes, in heavy surrounds */
  villaTall: { ...HOUSE, bay: 3.2, w: 1.3, sill: 0.28, head: 2.7, trim: 0.2, trimTone: 1.18, mull: 1, bars: 3, frame: WHITE, shut: 0, curtain: 0.85 },
  /** pairs of slim arches */
  villaArchPair: { ...HOUSE, bay: 1.95, margin: 0.8, w: 0.92, sill: 0.8, head: 2.45, arch: true, trim: 0.12, trimTone: 0.82, mull: 0, bars: 2, frame: GREEN, shut: 0 },
  /** broad arches, as wide as a door is high */
  villaArchWide: { ...HOUSE, bay: 4.3, w: 2.2, sill: 0.35, head: 2.78, arch: true, trim: 0.22, trimTone: 1.2, mull: 3, bars: 1, frame: DARK, shut: 0, recess: 0.3 },
  /** the old house's: small and high, deep in thick walls, barred */
  villaSmall: { ...HOUSE, bay: 2.7, w: 0.78, sill: 1.2, head: 2.35, trim: 0.07, trimTone: 0.72, mull: 1, bars: 3, frame: BRONZE, recess: 0.34, screen: 0.3, shut: 0, worn: 0.8 },
  /** the sixties': steel windows with a light over them, half their shutters down */
  villaOld: { ...HOUSE, bay: 3.9, w: 2.2, sill: 0.85, head: 2.4, trim: 0.06, trimTone: 0.86, mull: 2, bars: 1, frame: STEEL, shut: 0.45, worn: 0.9 },
  // ---- flats
  /** Hawalli's: a window and a balcony door, turn about */
  flats: { ...FLAT, bay: 3.2, w: 1.35, alt: 0.65, sill: 0.95, head: 2.3, trim: 0, band: 0.7, balc: 3, balcAt: 1, lit: 0.42, frame: STEEL },
  /** newer: wide windows, a balcony on every other bay */
  flatsWide: { ...FLAT, bay: 4.2, w: 2.3, sill: 0.6, head: 2.4, trim: 0, band: 0.3, balc: 2, balcAt: 0, lit: 0.42, mull: 2, frame: DARK, shut: 0.12 },
  /** in surrounds, bands at each floor */
  flatsBand: { ...FLAT, bay: 3.0, w: 1.25, sill: 0.85, head: 2.35, trim: 0.12, trimTone: 1.14, band: 1, balc: 4, balcAt: 1, lit: 0.42, frame: WHITE },
  /** glass and render, slim */
  flatsGlass: { ...FLAT, bay: 3.6, w: 2.7, sill: 0.15, head: 2.55, trim: 0, band: 0, balc: 3, balcAt: 0, lit: 0.45, mull: 2, frame: DARK, recess: 0.14, shut: 0, worn: 0.6 },
  /** the walk-ups' of the sixties: steel windows, their shutters half down */
  flatsOld: { ...FLAT, bay: 3.4, w: 1.9, sill: 0.95, head: 2.25, trim: 0.05, trimTone: 0.84, band: 0.8, balc: 3, balcAt: 1, mull: 2, bars: 1, frame: STEEL, shut: 0.5 },
  /** a room's window and its bathroom's, turn about */
  flatsSmall: { ...FLAT, bay: 2.3, w: 1.2, alt: 0.45, sill: 1.0, head: 2.2, trim: 0, band: 0.4, balc: 6, balcAt: 2, mull: 1, frame: WHITE, shut: 0.3 },
  /** arched */
  flatsArch: { ...FLAT, bay: 3.1, w: 1.35, sill: 0.7, head: 2.55, arch: true, trim: 0.14, trimTone: 1.16, band: 0.4, balc: 3, balcAt: 1, mull: 1, bars: 1, frame: BRONZE, shut: 0 },
  /** strips of window from end to end, no balconies */
  flatsStrip: { ...FLAT, bay: 4.8, w: 9, pier: 0.6, sill: 0.95, head: 2.3, trim: 0, band: 0, mull: 4, fill: Fill.Ribbon, frame: WHITE, shut: 0, worn: 0.8 },
  /** behind pierced screens */
  flatsScreen: { ...FLAT, bay: 2.8, w: 1.5, sill: 0.5, head: 2.45, trim: 0.08, trimTone: 0.8, band: 0.2, balc: 4, balcAt: 0, mull: 1, frame: BRONZE, screen: 0.5, shut: 0 },
  /** tall slots, close together */
  flatsSlot: { ...FLAT, bay: 1.9, w: 0.85, sill: 0.2, head: 2.65, trim: 0, band: 0, balc: 6, balcAt: 1, mull: 0, frame: DARK, recess: 0.3, shut: 0, worn: 0.6 },
  /** as wide as the room, small panes over big ones */
  flatsBay: { ...FLAT, bay: 3.8, w: 2.6, alt: 0.55, sill: 0.75, head: 2.5, trim: 0.1, trimTone: 1.1, band: 0.3, balc: 3, balcAt: 1, mull: 3, bars: 1, frame: WHITE, shut: 0.2 },
  // ---- shops
  shopRow: { ...base, bay: 5.0, margin: 0.25, w: 9, pier: 0.4, sill: 0.12, head: 2.95, trim: 0, mull: 3, fill: Fill.ShopRow, lit: 0.93, deep: 7, frame: [0.55, 0.56, 0.57], band: 0, recess: 0.18, curtain: 0 },
  shopWindow: { ...base, bay: 2.9, margin: 0.4, w: 9, pier: 0.35, sill: 0.45, head: 2.95, trim: 0, mull: 1, fill: Fill.ShopWindow, lit: 0.96, deep: 7, frame: [0.55, 0.56, 0.57], band: 0, recess: 0.18, curtain: 0 },
  // ---- offices and public buildings
  office: { ...base, bay: 5.4, w: 9, pier: 0.5, sill: 0.95, head: 2.75, trim: 0, mull: 3, fill: Fill.Ribbon, lit: 0.42, deep: 6, frame: STEEL, band: 0.25, curtain: 0.3, worn: 0.6, dress: Dress.Office },
  officeGrid: { ...base, bay: 2.6, w: 1.6, sill: 0.7, head: 2.75, trim: 0, mull: 1, lit: 0.42, deep: 6, frame: DARK, band: 0, recess: 0.3, curtain: 0.3, worn: 0.6, dress: Dress.Office },
  glass: { ...base, bay: 1.6, margin: 0, w: 9, pier: 0.07, sill: 0.1, head: 9, trim: 0, mull: 0, fill: Fill.Curtain, lit: 0.42, deep: 7, frame: STEEL, band: 0, recess: 0.03, curtain: 0.2, worn: 0, dress: Dress.Office },
  /** squares, deep in a grid of concrete */
  officeSquare: { ...base, bay: 3.1, w: 2.35, sill: 0.45, head: 2.95, trim: 0.12, trimTone: 0.9, mull: 1, bars: 1, lit: 0.42, deep: 6, frame: BRONZE, band: 0, recess: 0.45, curtain: 0.3, worn: 0.9, dress: Dress.Office },
  /** slots from floor to ceiling, stone between */
  officeSlot: { ...base, bay: 1.55, margin: 0.3, w: 0.95, sill: 0.15, head: 3.1, trim: 0, mull: 0, lit: 0.42, deep: 6, frame: DARK, band: 0.35, recess: 0.38, curtain: 0.2, worn: 0.5, dress: Dress.Office },
  /** each storey glass from floor to ceiling between its slabs' edges */
  officeFloor: { ...base, bay: 3.4, margin: 0.2, w: 9, pier: 0.12, sill: 0.1, head: 3.05, trim: 0, mull: 1, fill: Fill.Ribbon, lit: 0.46, deep: 7, frame: STEEL, band: 0.6, recess: 0.12, curtain: 0.25, worn: 0.4, dress: Dress.Office },
  /** arched */
  officeArch: { ...base, bay: 2.9, w: 1.7, sill: 0.5, head: 2.95, arch: true, trim: 0.14, trimTone: 1.12, mull: 1, bars: 1, lit: 0.42, deep: 6, frame: BRONZE, band: 0.4, recess: 0.35, curtain: 0.3, worn: 0.6 },
  /** curtain walls: wide panes with a solid strip at each floor; small ones all alike */
  glassWide: { ...base, bay: 3.2, margin: 0, w: 9, pier: 0.09, sill: 0.85, head: 9, trim: 0, mull: 1, fill: Fill.Curtain, lit: 0.42, deep: 7, frame: DARK, band: 0, recess: 0.04, curtain: 0.2, worn: 0, dress: Dress.Office },
  glassFine: { ...base, bay: 1.15, margin: 0, w: 9, pier: 0.12, sill: 0.45, head: 9, trim: 0, mull: 0, bars: 1, fill: Fill.Curtain, lit: 0.4, deep: 7, frame: STEEL, band: 0, recess: 0.08, curtain: 0.2, worn: 0, dress: Dress.Office },
  civic: { ...base, bay: 3.0, w: 1.5, sill: 0.85, head: 2.7, trim: 0.14, trimTone: 1.12, mull: 1, lit: 0.42, deep: 6, frame: STEEL, band: 0.5 },
  /** a ministry's: tall and narrow; arched; behind screens against the sun */
  civicTall: { ...base, bay: 2.1, w: 0.95, sill: 0.35, head: 3.0, trim: 0.1, trimTone: 0.86, mull: 0, bars: 2, lit: 0.4, deep: 6, frame: BRONZE, band: 0.2, recess: 0.4 },
  civicArch: { ...base, bay: 3.3, w: 1.6, sill: 0.6, head: 2.85, arch: true, trim: 0.18, trimTone: 1.14, mull: 1, bars: 1, lit: 0.42, deep: 6, frame: GREEN, band: 0.5, recess: 0.3 },
  civicScreen: { ...base, bay: 2.8, w: 1.9, sill: 0.4, head: 2.8, trim: 0.06, trimTone: 0.8, mull: 1, lit: 0.42, deep: 6, frame: BRONZE, band: 0.3, screen: 0.65, recess: 0.3 },
  school: { ...base, bay: 4.0, w: 3.0, sill: 1.1, head: 2.75, trim: 0, mull: 3, lit: 0.06, deep: 7, frame: WHITE, band: 0.8, curtain: 0.35, worn: 0.7, dress: Dress.Flats },
  schoolArch: { ...base, bay: 3.6, w: 2.1, sill: 0.95, head: 2.85, arch: true, trim: 0.14, trimTone: 1.14, mull: 2, bars: 1, lit: 0.06, deep: 7, frame: GREEN, band: 0.6, curtain: 0.35, worn: 0.7 },
  schoolSmall: { ...base, bay: 2.4, w: 1.4, sill: 1.05, head: 2.6, trim: 0.08, trimTone: 1.16, mull: 1, bars: 1, lit: 0.06, deep: 7, frame: STEEL, band: 0.9, curtain: 0.35, worn: 0.8, dress: Dress.Flats },
  // ---- sheds
  shed: { ...base, bay: 6, margin: 0.8, w: 0, band: 0, worn: 1, dress: Dress.Shed },
  shutters: { ...base, bay: 6.4, margin: 0.8, w: 4.3, pier: 1.2, sill: 0, head: 4.2, trim: 0.12, trimTone: 0.75, fill: Fill.Shutter, lit: 0, band: 0, recess: 0.16, frame: STEEL, curtain: 0, worn: 1, dress: Dress.Shed },
  /** a shed's strip of high windows */
  shedHigh: { ...base, bay: 6, margin: 0.8, w: 4.4, sill: 0.5, head: 1.4, trim: 0, mull: 3, fill: Fill.Window, lit: 0.25, band: 0, deep: 14, frame: STEEL, curtain: 0, worn: 1, dress: Dress.Shed },
  // ---- mosques
  mosque: { ...base, bay: 3.4, w: 1.15, sill: 1.0, head: 4.3, arch: true, trim: 0.18, trimTone: 1.14, mull: 1, bars: 2, lit: 0.9, deep: 9, frame: GREEN, band: 0, screen: 0.0, curtain: 0 },
  /** tall slim pairs; squares under a grid, the modern kind; low and broad, small panes */
  mosqueSlim: { ...base, bay: 2.1, w: 0.7, sill: 0.8, head: 4.9, arch: true, trim: 0.1, trimTone: 0.84, mull: 0, bars: 4, lit: 0.9, deep: 9, frame: BRONZE, band: 0, curtain: 0 },
  mosqueGrid: { ...base, bay: 2.6, w: 1.6, sill: 0.4, head: 5.2, trim: 0, mull: 2, bars: 6, lit: 0.9, deep: 9, frame: DARK, band: 0, screen: 0.6, recess: 0.4, curtain: 0 },
  mosqueWide: { ...base, bay: 4.6, w: 2.4, sill: 0.7, head: 4.4, arch: true, trim: 0.24, trimTone: 1.2, mull: 3, bars: 2, lit: 0.9, deep: 9, frame: WHITE, band: 0, curtain: 0 },
  // ---- not walls but what hangs on them, drawn by the same shader on one flat piece (`Geo.panel`)
  /** a balcony's front: glass between posts; upright bars; pierced blocks */
  railGlass: { ...base, bay: 1e6, w: 0 },
  railBars: { ...base, bay: 1e6, w: 0 },
  railBlocks: { ...base, bay: 1e6, w: 0 },
  /** a balcony somebody's glazed in: sliding panes in a white frame, from its parapet to the next slab */
  glazed: { ...base, bay: 1e6, w: 0 },
  /** a roll-down shutter's slats; a shop's striped awning */
  slats: { ...base, bay: 1e6, w: 0 },
  awning: { ...base, bay: 1e6, w: 0 },
} satisfies Record<string, WallSpec>;

export type SpecName = keyof typeof LIST;
export const SPEC_NAMES = Object.keys(LIST) as SpecName[];
export const SPECS: readonly WallSpec[] = SPEC_NAMES.map(k => LIST[k]);
/** a spec's number */
export const SPEC = Object.fromEntries(SPEC_NAMES.map((k, i) => [k, i])) as Record<SpecName, number>;

/** a wall's `door` when no bay's the door */
export const NO_DOOR = 63;
/** most bays a wall can say it has */
const MAX_BAYS = 250;

/** how many bays a wall of length L has */
export function bayCount(L: number, spec: number): number {
  const s = SPECS[spec]!;
  if (s.bay > 1e5 || s.w <= 0) return 0;
  const room = L - 2 * s.margin;
  if (room < Math.min(s.bay * 0.62, 2.4)) return 0;
  return Math.min(MAX_BAYS, Math.max(1, Math.floor(room / s.bay + 0.35)));
}

/** a bay: its middle and its width along the wall */
export function bayAt(L: number, n: number, spec: number, i: number): { c: number; w: number } {
  const m = SPECS[spec]!.margin, w = (L - 2 * m) / n;
  return { c: m + (i + 0.5) * w, w };
}

/** has bay i a balcony (on a wall that has them, above the ground)? */
export function hasBalcony(spec: number, i: number, n: number, door = NO_DOOR): boolean {
  const s = SPECS[spec]!;
  return s.balc < 0 ? i === door : s.balc > 0 && n >= 2 && i % s.balc === Math.min(s.balcAt, n - 1);
}

/** a door in a door bay: its look, by what it opens on */
export interface DoorLook {
  /** the opening's width and height, m */
  w: number;
  h: number;
  /** 0 a timber door, 1 glass, 2 steel */
  look: 0 | 1 | 2;
}
export const DOORS = {
  villa: { w: 1.5, h: 2.45, look: 0 },
  side: { w: 1.0, h: 2.2, look: 0 },
  lobby: { w: 1.9, h: 2.45, look: 1 },
  shop: { w: 1.7, h: 2.4, look: 1 },
  office: { w: 2.2, h: 2.6, look: 1 },
  mosque: { w: 1.9, h: 2.9, look: 0 },
  shed: { w: 1.05, h: 2.15, look: 2 },
  shutter: { w: 4.3, h: 4.2, look: 2 },
  balcony: { w: 1.4, h: 2.4, look: 1 },
} satisfies Record<string, DoorLook>;
export type DoorName = keyof typeof DOORS;
export const DOOR_NAMES = Object.keys(DOORS) as DoorName[];

/** timber doors: their stains and paints, by the building's number (the shader's and the real leaf's the same) */
export const DOOR_TINTS = ["#825c3f", "#9d785a", "#6f635b", "#6a3f2c", "#e4dfd2", "#4f6b62", "#5b6f80", "#b08a5e", "#7d3a30"] as const;
export const doorTint = (seed: number): string => DOOR_TINTS[Math.floor(((seed * 0.173) % 1) * DOOR_TINTS.length)]!;

/** an opening in a wall: along it, over its storey's floor. A door's leaf fills it, or (in a shop's front) stands in the middle of the glass */
export interface Opening { bay: number; u0: number; u1: number; y0: number; y1: number; arch: boolean; door: DoorName | null; balcony: boolean; glass: boolean }

/** what a wall is made of: enough for its openings */
export interface WallBays {
  L: number; spec: number; n: number; door: number; doorKind: DoorName; balcony: boolean;
  /** the storey its door's on (0; a set-back storey's: its own) */
  doorAt?: number;
}

/** the openings of a wall's storey `s` (0: its lowest; the door's only there), its storeys `sh` high */
export function openingsOf(w: WallBays, s: number, sh: number): Opening[] {
  const p = SPECS[w.spec]!, out: Opening[] = [], at = w.door === NO_DOOR ? -1 : w.doorAt ?? 0, low = w.doorAt ?? 0;
  for (let i = 0; i < w.n; i++) {
    const b = bayAt(w.L, w.n, w.spec, i);
    const hw = Math.min(p.w * (i % 2 ? p.alt : 1), b.w - p.pier) / 2, shop = p.fill === Fill.ShopRow || p.fill === Fill.ShopWindow;
    if (s === low && shop && ((s === at && i === w.door) || p.fill === Fill.ShopRow)) {
      // (a shop's front: the door in the glass)
      out.push({ bay: i, u0: b.c - hw, u1: b.c + hw, y0: 0, y1: p.head, arch: false, door: s === at && i === w.door ? w.doorKind : "shop", balcony: false, glass: true });
      continue;
    }
    if (s === low && p.fill === Fill.Shutter) {
      out.push({ bay: i, u0: b.c - hw, u1: b.c + hw, y0: 0, y1: p.head, arch: false, door: "shutter", balcony: false, glass: false });
      continue;
    }
    if (s === at && i === w.door) {
      const d = DOORS[w.doorKind], hd = Math.min(d.w, b.w - 0.2) / 2;
      out.push({ bay: i, u0: b.c - hd, u1: b.c + hd, y0: 0, y1: d.h, arch: false, door: w.doorKind, balcony: false, glass: false });
      continue;
    }
    if (hw < 0.15 || p.fill === Fill.Shutter) continue;
    const bal = s > 0 && w.balcony && hasBalcony(w.spec, i, w.n, w.door);
    out.push({ bay: i, u0: b.c - hw, u1: b.c + hw, y0: bal ? 0.04 : p.sill, y1: Math.min(p.head, sh - 0.12), arch: p.arch, door: null, balcony: bal, glass: false });
  }
  return out;
}

/** the table as the shader reads it: 7 texels (RGBA) a spec */
export const SPEC_TEXELS = 7;
export function specTexels(): Float32Array {
  const a = new Float32Array(SPECS.length * SPEC_TEXELS * 4);
  SPECS.forEach((s, k) => a.set([
    s.margin, s.w, s.alt, s.pier,
    s.sill, s.head, s.arch ? 1 : 0, s.recess,
    s.trim, s.trimTone, s.mull, s.bars,
    s.fill, s.lit, s.deep, s.band,
    s.frame[0], s.frame[1], s.frame[2], s.screen,
    s.curtain, s.balc, s.balcAt, 0,
    s.shut, s.worn, s.dress, 0,
  ], k * SPEC_TEXELS * 4));
  return a;
}

/**
 * What the shops of a street front sell: an entry of this list by the wall's seed (0 … 255) and the bay, the
 * same sum here and in the shader, so a chemist's window shows a chemist's shelves before it's opened.
 */
export const SHOP_MIX = ["baqala", "pharmacy", "cafe", "gold", "laundry", "clothes", "restaurant", "barber", "phones", "bakery", "tailor", "electronics", "cafe", "perfume", "restaurant", "baqala", "clothes", "laundry", "barber"] as const;
export function shopMixAt(seed: number, bay: number): number { return (seed + bay * (3 + (seed % 11))) % SHOP_MIX.length; }

/** the share of flats and houses with steel grilles over their ground-floor windows, and whether a window has one (the shader's rule) */
export const GRILLES = 0.4;
export function grilleOf(spec: number, storey: number, seed: number): boolean {
  const s = SPECS[spec]!;
  return storey === 0 && (s.dress === Dress.Flats || s.dress === Dress.House) && !s.arch && s.sill > 0.3 && (seed * 0.31) % 1 < GRILLES;
}

/** the shader's hash (material.ts bHash), in the same 32-bit steps: which rooms are lit, how far curtains are drawn, how far a shutter's let down (0: not at all) */
export function windowHash(bay: number, storey: number, seed: number, shut = 0): { lit: number; drawn: number; screen: number; down: number } {
  const f = Math.fround, fr = (v: number) => f(v - Math.floor(v));
  let x = fr(f(f(bay + 1) * f(0.1031))), y = fr(f(f(storey + 1) * f(0.1030))), z = fr(f(f(seed + 1) * f(0.0973)));
  const d = f(f(f(x * f(y + f(33.33))) + f(y * f(z + f(33.33)))) + f(z * f(x + f(33.33))));
  x = f(x + d); y = f(y + d); z = f(z + d);
  const hs = fr(f(f(x + y) * z)), hs2 = fr(f(hs * f(91.7)));
  return { lit: hs, drawn: fr(f(hs * 23)) < 0.18 ? 0 : hs2, screen: fr(f(hs * 57)), down: fr(f(hs * 41)) < shut ? 0.2 + 0.8 * fr(f(hs * 73)) : 0 };
}

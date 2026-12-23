/**
 * Where the sea's name is written: whole or not at all, on open water in the part of the picture
 * the panels and the buttons leave clear. It belongs at one spot of the sea (its home), and is
 * written there whenever that's in view; closer in, or on a small screen, it's written on the water
 * there is, turned down along the coast, on two lines or a size smaller if that's what fits. Pure arithmetic (no
 * DOM): the tests look for it in real views.
 */
import type { LabelBox } from "../real/places";
import { seaLetters } from "./mapDraw";

/** where it's written: its middle (world x, z), its letters' size (px), its turn, a word a line or not, whether the islands' icons had to give way (`first`), and the zoom it was put there at */
export interface SeaSpot { x: number; z: number; size: number; tilt: number; stacked: boolean; first: boolean; scale: number }

export interface SeaView {
  /** the view: its middle (world x, z), metres a pixel, the picture's size */
  cx: number; cz: number; scale: number; W: number; H: number;
  /** the part of the picture that's clear */
  area: LabelBox;
  /** what it keeps off inside that: the buttons, the scale bar */
  off: readonly LabelBox[];
  /** ... and, where there's water enough, the islands' icons (else they stand aside for it) */
  icons: readonly LabelBox[];
  water(x: number, z: number): boolean;
}

/** the ways it's written, the best first: [letters' size, turn, a word a line] (level with a slight climb, down along the coast, or on two lines) */
const WAYS: [size: number, tilt: number, stacked: boolean][] = [21, 17, 14, 11.5].flatMap((s): [number, number, boolean][] => [[s, -0.2, false], [s, 1.15, false], [s, -0.12, true]]);
/** how far apart the spots tried are, px, and how far off the shore it keeps, in letters: well clear if it can */
const STEP = 20, SHORE = [1.9, 0.95];

/** does the whole name stand there: every letter in the clear, over nothing, on water `shore` letters round? `west`: the furthest west it's this sea */
export function seaFits(name: string, s: SeaSpot, v: SeaView, shore = SHORE[1]!, west = -Infinity): boolean {
  const px = v.W / 2 + (s.x - v.cx) / v.scale, py = v.H / 2 + (s.z - v.cz) / v.scale, r = s.size * 0.8, a = v.area, R = s.size * shore * v.scale;
  for (const l of seaLetters(name, px, py, s.size, s.tilt, s.stacked)) {
    if (l.x - r < a.x0 || l.x + r > a.x1 || l.y - r < a.y0 || l.y + r > a.y1) return false;
    for (const list of s.first ? [v.off] : [v.off, v.icons]) for (const b of list) if (l.x + r > b.x0 && l.x - r < b.x1 && l.y + r > b.y0 && l.y - r < b.y1) return false;
    const x = v.cx + (l.x - v.W / 2) * v.scale, z = v.cz + (l.y - v.H / 2) * v.scale;
    if (x < west || !v.water(x, z) || !v.water(x + R, z) || !v.water(x - R, z) || !v.water(x, z + R) || !v.water(x, z - R)) return false;
  }
  return true;
}

/** Whether a point's on the land, by its outline (rings of world x, z; the holes among them are water): the edges by bands of z, so that a look costs a few of them. */
export function landIn(rings: readonly (readonly number[])[], band = 250): (x: number, z: number) => boolean {
  const bands = new Map<number, number[]>();
  for (const r of rings) for (let k = 0, j = r.length - 2; k < r.length; j = k, k += 2) {
    const z0 = Math.min(r[j + 1]!, r[k + 1]!), z1 = Math.max(r[j + 1]!, r[k + 1]!);
    if (z0 !== z1) for (let b = Math.floor(z0 / band); b <= Math.floor(z1 / band); b++) { let l = bands.get(b); if (!l) bands.set(b, l = []); l.push(r[j]!, r[j + 1]!, r[k]!, r[k + 1]!); }
  }
  return (x, z) => {
    const l = bands.get(Math.floor(z / band)) ?? [];
    let inside = false;
    for (let k = 0; k < l.length; k += 4) if ((l[k + 1]! > z) !== (l[k + 3]! > z) && x < l[k]! + (l[k + 2]! - l[k]!) * (z - l[k + 1]!) / (l[k + 3]! - l[k + 1]!)) inside = !inside;
    return inside;
  };
}

/** The best spot for the name in a view (null: there's no water for it): its home, else the water nearest the middle of what's clear. */
export function findSea(name: string, home: { x: number; z: number; west?: number }, v: SeaView): SeaSpot | null {
  const a = v.area, w = a.x1 - a.x0, h = a.y1 - a.y0;
  if (w < 60 || h < 60) return null;
  const nx = Math.max(2, Math.ceil(w / STEP)), ny = Math.max(2, Math.ceil(h / STEP)), spots: { x: number; z: number; d: number }[] = [];
  for (let i = 1; i < nx; i++) for (let j = 1; j < ny; j++) {
    const px = a.x0 + w * i / nx, py = a.y0 + h * j / ny;
    spots.push({ x: v.cx + (px - v.W / 2) * v.scale, z: v.cz + (py - v.H / 2) * v.scale, d: Math.hypot(px - (a.x0 + a.x1) / 2, py - (a.y0 + a.y1) / 2) });
  }
  spots.sort((p, q) => p.d - q.d);
  // (most of the land goes at the first look: its middle isn't on water)
  const wet = spots.filter(p => v.water(p.x, p.z));
  for (const first of [false, true]) for (const [size, tilt, stacked] of WAYS) for (const shore of SHORE) for (const p of [home, ...wet]) {
    const s: SeaSpot = { x: p.x, z: p.z, size, tilt, stacked, first, scale: v.scale };
    if (seaFits(name, s, v, shore, home.west)) return s;
  }
  return null;
}

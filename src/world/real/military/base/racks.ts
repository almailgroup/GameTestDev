/**
 * Where the missiles and bombs lie at Al-Bariq: on the racks of the weapons store's shed, on the trolleys before it, on the ones
 * waiting by an aircraft in its shelter; and the launchers in their earth walls. Only the places: the racks and the trolleys
 * themselves are store.ts's, the models Arms.ts's. For show: nothing here fires, and nobody loads anything.
 *
 * Pure.
 */
import type { WeaponId } from "../types";
import { BATTERY, PLOTS, SHELTERS, type P2 } from "./layout";

/** each one's size by its model, m: half its length, half its width (or height) over its fins, its body's radius */
export const SIZE: Record<WeaponId, [number, number, number]> = {
  jdam: [1.98, 0.29, 0.21], jdam2: [1.41, 0.21, 0.135], kh29: [2.0, 0.4, 0.19], kab500: [1.55, 0.24, 0.17], maverick: [1.24, 0.25, 0.15], r27b: [2.07, 0.39, 0.115], r27: [1.5, 0.2, 0.115], pl11: [1.98, 0.34, 0.1],
  pl11b: [2.01, 0.25, 0.1], sparrow: [1.86, 0.52, 0.1], r77: [1.79, 0.29, 0.1], paveway: [1.69, 0.42, 0.14], sidewinder: [1.46, 0.27, 0.065], ty90: [0.97, 0.09, 0.045], hj10: [0.9, 0.13, 0.075], hellfire: [0.82, 0.17, 0.09],
};
/** a rack or a trolley: where it stands in the plan, its turn (their noses the way it faces), what lies on it, how many abreast, on how many shelves */
export interface Bed { u: number; v: number; turn: number; what: WeaponId; across: number; shelves: number; wide: number; trolley: boolean }
const gap = 0.14;
/** how wide a bed is for so many of them */
export const bedWidth = (what: WeaponId, across: number): number => across * (SIZE[what][1] * 2 + gap) + 0.2;
/** the height of a shelf's top over the ground */
export const shelfAt = (b: Bed, s: number): number => (b.trolley ? 0.78 : 0.42 + s * Math.max(0.62, SIZE[b.what][1] * 2 + 0.3));

const shed = PLOTS.find(p => p.id === "racks")!;
/** the shed over the racks: its middle, its size */
export const SHED = { u: shed.u, v: shed.v - 10, w: 88, d: 20, h: 5.4 } as const;
export const BEDS: Bed[] = (() => {
  const out: Bed[] = [], on: [WeaponId, number, number][] = [["jdam", 3, 2], ["jdam2", 4, 2], ["paveway", 2, 2], ["kab500", 3, 2], ["kh29", 2, 2], ["maverick", 3, 2], ["sparrow", 2, 2], ["sidewinder", 3, 3], ["r77", 3, 3], ["r27", 4, 3], ["r27b", 2, 2], ["pl11", 3, 2], ["pl11b", 3, 3], ["ty90", 6, 3], ["hj10", 6, 3], ["hellfire", 5, 3]];
  const wide = on.map(([w, n]) => bedWidth(w, n)), free = (SHED.w - 5 - wide.reduce((a, b) => a + b, 0)) / on.length;
  let x = -SHED.w / 2 + 2.5;
  on.forEach(([what, across, shelves], i) => { const w = wide[i]!; out.push({ u: SHED.u + x + free / 2 + w / 2, v: SHED.v - 4.6, turn: 0, what, across, shelves, wide: w, trolley: false }); x += w + free; });
  const cart = (u: number, v: number, turn: number, what: WeaponId, across: number): void => { out.push({ u, v, turn, what, across, shelves: 1, wide: bedWidth(what, across), trolley: true }); };
  // (loaded and waiting: before the racks, and a train of them behind a tug on the hard standing)
  ([["jdam", 2], ["sidewinder", 3], ["paveway", 2], ["r77", 3], ["maverick", 3], ["sparrow", 2]] as const).forEach(([w, n], i) => cart(SHED.u - 34 + i * 13.4, SHED.v + 5.2, (i % 3 - 1) * 0.05, w, n));
  ([["jdam2", 3], ["jdam", 2], ["sidewinder", 3]] as const).forEach(([w, n], i) => cart(SHED.u - 22 - i * 5.6, SHED.v + 24, Math.PI / 2, w, n));
  // (one by the wall in each shelter whose doors are open)
  const by: [WeaponId, number][] = [["sidewinder", 2], ["jdam", 1], ["r77", 2], ["paveway", 1], ["maverick", 2], ["sparrow", 1], ["jdam2", 2]];
  SHELTERS.filter(s => s.open).forEach((s, i) => { const [w, n] = by[i % by.length]!, side = i % 2 ? 1 : -1, a = 8.4 * side, b = -14.6, c = Math.cos(s.turn), q = Math.sin(s.turn); cart(s.u + a * c + b * q, s.v - a * q + b * c, s.turn, w, n); });
  return out;
})();
export interface Lying { what: WeaponId; u: number; v: number; y: number; turn: number }
/** every one of them */
export const LYING: Lying[] = BEDS.flatMap(b => {
  const c = Math.cos(b.turn), s = Math.sin(b.turn), [, half] = SIZE[b.what], out: Lying[] = [];
  for (let f = 0; f < b.shelves; f++) for (let i = 0; i < b.across; i++) { const x = (i - (b.across - 1) / 2) * (half * 2 + gap); out.push({ what: b.what, u: b.u + x * c, v: b.v - x * s, y: shelfAt(b, f) + half + 0.05, turn: b.turn }); }
  return out;
});
/** the launchers' places */
export const LAUNCHERS: { name: string; at: P2; turn: number }[] = BATTERY.filter(b => b.what === "launcher").map(b => ({ name: b.name, at: [b.u, b.v], turn: b.turn }));

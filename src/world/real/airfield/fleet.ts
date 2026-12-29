/**
 * The airliners at Kuwait International, in numbers: each type as its makers give it, and who flies it. What's read off this: which
 * stand each fits, how it turns, where its doors are (ops.ts), what's solid of it (Planes.ts), and how one flies (flownAs).
 * Metres, kilograms, newtons, metres a second; a place on a plane is left of, over and ahead of the ground point under its main wheels.
 *
 * The models are public/assets/planes/<id>.bin and <id>-fine.bin (tools/build-fleet.mjs, tools/build-planes.mjs); tests/fleet.test.ts holds
 * them to the sizes here. Pure (no three.js).
 */
export type P3 = readonly [left: number, up: number, ahead: number];
export interface PlaneType {
  name: string;
  /** nose to tail, wing tip to wing tip, the ground to the fin's top */
  size: readonly [length: number, span: number, height: number];
  /** nose wheels to main wheels; between the outer main legs; how far the nose's tip is ahead of the main wheels */
  base: number; track: number; nose: number;
  /** its body: how wide, the height of its underside and its crown */
  body: readonly [wide: number, foot: number, crown: number];
  /** the pilots' eyes (the captain's: the left seat); a passenger's by the window behind the wing; the top of the fin */
  eye: P3; window: P3; fin: P3;
  /** the left side's doors from the front, at their sills' middles */
  doors: readonly P3[];
  /** each engine's middle at its mouth, and how big round it is outside */
  engines: readonly { at: P3; r: number }[];
  /** the wing: at the body and at the tip (its middle fore and aft), and how deep it is there */
  wing: { root: P3; tip: P3; deep: readonly [number, number] };
  tailplane: { at: P3; span: number; deep: number };
  /** kg: empty and ready to fly, the most it may take off and land at */
  empty: number; takeoff: number; landing: number;
  /** all its engines at rest at sea level, N; the wing's area, m² */
  thrust: number; area: number;
  /** its nose comes up at (at a usual weight), and it comes in at as heavy as it may land (needle's m/s); it cruises at Mach; it can climb to, m */
  rotate: number; land: number; mach: number; ceiling: number;
  /** the lowest of its tail, that touches first when the nose is held too high */
  tail: P3;
  /** not to be flown faster than: the needle's knots, and Mach */
  most: readonly [knots: number, mach: number];
  /** on its wheels, how much lower or higher its nose is held by them (rad, + up) */
  lean: number;
}
const T = (t: Omit<PlaneType, "lean"> & { lean?: number }): PlaneType => ({ lean: 0, ...t }), pair = (x: number, y: number, z: number, r: number) => [{ at: [x, y, z] as P3, r }, { at: [-x, y, z] as P3, r }];
export const TYPES = {
  dc10: T({ name: "McDonnell Douglas DC-10-30", size: [55.5, 50.4, 17.7], base: 22.18, track: 10.66, nose: 30.7, body: [6.02, 2.35, 8.6], eye: [0.28, 6.95, 27.42], window: [2.3, 7.05, -8.4], fin: [-0.25, 17.5, -21.2], doors: [[2.75, 4.8, 24.1], [2.75, 4.8, 10.5], [2.75, 4.8, -14.5]],
    engines: [...pair(8.25, 3.05, 9.9, 1.42), { at: [-0.25, 10.55, -15.8], r: 1.45 }], wing: { root: [2.9, 4.2, 3.4], tip: [25, 6.3, -11], deep: [11.5, 2.9] }, tailplane: { at: [0, 7, -19.6], span: 21.7, deep: 4.5 },
    empty: 121_200, takeoff: 259_500, landing: 192_300, thrust: 3 * 226_900, area: 367.7, rotate: 74, land: 76, mach: 0.82, tail: [0, 4.1, -14.9], most: [375, 0.88], ceiling: 12_800, lean: -0.0237 }),
  b777: T({ name: "Boeing 777-300ER", size: [73.9, 64.8, 18.5], base: 31.22, track: 10.97, nose: 36.95, body: [6.2, 2.62, 8.88], eye: [0.53, 6.62, 34.1], window: [2.62, 6.35, -14], fin: [0, 18.3, -34.4], doors: [[2.9, 5.16, 30.47], [3, 5.16, 20.1], [3, 5.16, 4.26], [3, 5.16, -9.24], [2.6, 5.16, -22.5]],
    engines: pair(9.61, 2.83, 11.55, 2.13), wing: { root: [3.1, 3.9, 3.4], tip: [31.5, 7.9, -11], deep: [13.2, 1.6] }, tailplane: { at: [0, 7.2, -31.8], span: 21.5, deep: 5 },
    empty: 167_800, takeoff: 351_500, landing: 251_300, thrust: 2 * 513_000, area: 436.8, rotate: 77, land: 76, mach: 0.84, tail: [0, 2.87, -20], most: [330, 0.89], ceiling: 13_100 }),
  a330: T({ name: "Airbus A330-300", size: [63.66, 60.3, 16.79], base: 25.38, track: 10.68, nose: 31.7, body: [5.64, 2.2, 8.4], eye: [0.53, 5.92, 28.77], window: [2.4, 6.3, -12], fin: [0, 16.6, -29.4], doors: [[2.6, 4.67, 25.94], [2.8, 4.87, 14.11], [2.8, 5.17, -3.9], [2.4, 5.42, -19.33]],
    engines: pair(9.37, 2.35, 10.61, 1.58), wing: { root: [2.8, 3.5, 3.4], tip: [29.4, 6.4, -7.4], deep: [10.6, 1.9] }, tailplane: { at: [0, 8.2, -28.2], span: 21.5, deep: 4.2 },
    empty: 129_400, takeoff: 242_000, landing: 187_000, thrust: 2 * 316_000, area: 361.6, rotate: 75, land: 70.5, mach: 0.82, tail: [0, 3.72, -18.4], most: [330, 0.86], ceiling: 12_500 }),
  a320: T({ name: "Airbus A320", size: [37.57, 35.8, 11.76], base: 12.64, track: 7.59, nose: 17.71, body: [3.95, 1.75, 5.92], eye: [0.53, 4.43, 14.93], window: [1.6, 4.5, -5.5], fin: [0, 11.6, -18], doors: [[1.75, 3.43, 12.7], [1.75, 3.43, -11.91]],
    engines: pair(5.75, 1.71, 6.33, 1.14), wing: { root: [1.98, 2.75, 1.8], tip: [17.4, 4.3, -4], deep: [6.2, 1.4] }, tailplane: { at: [0, 4.75, -16.6], span: 12.45, deep: 2.9 },
    empty: 42_600, takeoff: 78_000, landing: 66_000, thrust: 2 * 120_000, area: 122.6, rotate: 72, land: 69, mach: 0.78, tail: [0, 2.46, -11.8], most: [350, 0.82], ceiling: 12_100 }),
  b787: T({ name: "Boeing 787-8", size: [56.72, 60.12, 16.92], base: 22.78, track: 9.8, nose: 28.14, body: [5.77, 2.24, 8.16], eye: [0.53, 6.06, 24.88], window: [2.45, 6.2, -9.5], fin: [0, 16.7, -26], doors: [[2.6, 4.88, 21.68], [2.9, 4.88, 12.68], [2.9, 4.88, -4.35], [2.5, 4.88, -15.49]],
    engines: pair(9.8, 2.88, 10.4, 1.92), wing: { root: [2.9, 3.8, 3.4], tip: [29.6, 7.7, -11], deep: [11.6, 1.3] }, tailplane: { at: [0, 6.3, -24.9], span: 19.7, deep: 4 },
    empty: 119_950, takeoff: 227_900, landing: 172_400, thrust: 2 * 280_000, area: 377, rotate: 77, land: 72, mach: 0.85, tail: [0, 3.02, -16.5], most: [350, 0.9], ceiling: 13_100 }),
  a350: T({ name: "Airbus A350-900", size: [66.8, 64.75, 17.05], base: 28.66, track: 10.6, nose: 33.66, body: [5.96, 2.61, 8.63], eye: [0.53, 6.37, 30.26], window: [2.6, 6.55, -13], fin: [0, 16.9, -30.9], doors: [[2.75, 5.26, 26.86], [2.95, 5.26, 14.9], [2.95, 5.26, -4.08], [2.55, 5.26, -18.62]],
    engines: pair(10.45, 2.75, 11.79, 1.98), wing: { root: [3, 3.9, 4.6], tip: [31.8, 7.4, -10.6], deep: [13.4, 1.4] }, tailplane: { at: [0, 7.3, -30], span: 19.1, deep: 3.8 },
    empty: 142_400, takeoff: 280_000, landing: 205_000, thrust: 2 * 374_500, area: 442, rotate: 75.6, land: 72, mach: 0.85, tail: [0, 3.73, -19.1], most: [340, 0.89], ceiling: 13_100 }),
  a380: T({ name: "Airbus A380-800", size: [72.72, 79.75, 24.09], base: 31.88, track: 14.34, nose: 36.66, body: [7.14, 2.34, 10.76], eye: [0.53, 7.2, 33.3], window: [2.9, 9.3, -14], fin: [0, 23.9, -34.5], doors: [[2.95, 5.22, 30.3], [3.4, 5.22, 20.26], [3.5, 5.22, 4.06], [3.5, 5.22, -8], [3.1, 5.22, -16.87]],
    engines: [...pair(14.75, 2.88, 14.38, 1.91), ...pair(25.65, 3.36, 6.35, 1.91)], wing: { root: [3.6, 4, 8.6], tip: [39.6, 5.9, -12.8], deep: [18, 3.8] }, tailplane: { at: [0, 8.2, -29.7], span: 30.4, deep: 6.6 },
    empty: 277_000, takeoff: 575_000, landing: 394_000, thrust: 4 * 340_000, area: 845, rotate: 77, land: 71, mach: 0.85, tail: [0, 2.92, -14.3], most: [340, 0.89], ceiling: 13_100 }),
} as const satisfies Record<string, PlaneType>;
export type TypeId = keyof typeof TYPES;
export const TYPE_IDS = Object.keys(TYPES) as TypeId[];
export const typeOf = (id: TypeId): PlaneType => TYPES[id];

export const AIRLINES = ["kuwait", "jazeera", "emirates", "qatar", "etihad", "saudia", "turkish", "indigo", "fedex", "dhl"] as const;
export type Airline = (typeof AIRLINES)[number];
/** what each flies here, and how often it's that one */
export const FLIES: Record<Airline, Partial<Record<TypeId, number>>> = {
  kuwait: { b777: 0.3, a330: 0.35, a320: 0.35 }, jazeera: { a320: 1 }, emirates: { b777: 0.85, a380: 0.15 }, qatar: { a320: 0.35, b787: 0.35, a350: 0.3 }, etihad: { a320: 0.5, b787: 0.5 },
  saudia: { a320: 0.55, a330: 0.45 }, turkish: { a330: 0.5, a320: 0.5 }, indigo: { a320: 1 }, fedex: { dc10: 1 }, dhl: { a330: 1 },
};
export const PAINTS: readonly (readonly [TypeId, Airline])[] = AIRLINES.flatMap(a => (Object.keys(FLIES[a]) as TypeId[]).map(t => [t, a] as const));
export const paintIndex = (t: TypeId, a: Airline): number => PAINTS.findIndex(p => p[0] === t && p[1] === a);

/** What's solid of a type, as boxes: middle (left, up, ahead), size (across, up, along), turned about up (rad). */
export function solidOf(id: TypeId): [number, number, number, number, number, number, number][] {
  const t: PlaneType = TYPES[id], [L, , H] = t.size, [W, foot, crown] = t.body, off = id === "dc10" ? -0.25 : 0, long = L * 0.86, w = t.wing, dx = w.tip[0] - w.root[0], dz = w.tip[2] - w.root[2], a = Math.atan2(-dz, dx), along = Math.hypot(dx, dz) + 1;
  const wing = (g: number): [number, number, number, number, number, number, number] => [off + g * (w.root[0] + w.tip[0]) / 2, (w.root[1] + w.tip[1]) / 2, (w.root[2] + w.tip[2]) / 2 + (w.deep[0] - w.deep[1]) * 0.12, along, 0.7, (w.deep[0] + w.deep[1]) / 2 * 0.86, g * a];
  return [
    [off, (foot + crown) / 2 - 0.1, t.nose - 1.2 - long / 2, W * 0.88, (crown - foot) * 0.86, long, 0], wing(1), wing(-1),
    ...t.engines.filter(e => Math.abs(e.at[0]) > 1).map((e): [number, number, number, number, number, number, number] => [e.at[0], e.at[1], e.at[2] - e.r * 1.6, e.r * 1.85, e.r * 1.85, e.r * 3.3, 0]),
    [off + t.track / 2, foot / 2, 0, 1.9, foot, t.base > 25 ? 4 : 2.6, 0], [off - t.track / 2, foot / 2, 0, 1.9, foot, t.base > 25 ? 4 : 2.6, 0], [off, foot / 2, t.base, 0.9, foot, 1.3, 0],
    [off, (crown + H) / 2 - 0.6, t.fin[2] + (L > 50 ? 3.4 : 2), 0.9, H - crown, L > 50 ? 8 : 5, 0], [off, t.tailplane.at[1], t.tailplane.at[2], t.tailplane.span, 0.5, t.tailplane.deep, 0],
  ];
}

/** which terminal a stand's name says it's of (cargo: the freighters' apron) */
export type Place = "t1" | "t2" | "t4" | "t5" | "cargo";
export const placeOf = (stand: string): Place => stand.length === 1 || stand[0] === "8" ? "t1" : stand[0] === "2" ? "t2" : stand[0] === "4" ? "t4" : stand[0] === "5" ? "t5" : "cargo";

/**
 * The air force's aircraft: what each is, in public brochure figures, and where on its model things are (metres, the game's frame for a
 * plane: nose +z, left wing +x, the origin on the ground under its main wheels). The models: public/assets/military, tools/build-military.mjs.
 */
export type JetId = "f16" | "f15" | "f18" | "a10" | "b52" | "e767";
export type Three = readonly [number, number, number];

export interface JetType {
  id: JetId; name: { en: string; ar: string };
  /** span, height, length */
  size: Three;
  /**
   * Published (the makers' and the air force's own sheets, as Wikipedia gives them, December 2026): wing area m²; kg empty and at most; how many engines, kN each dry and with its burner (0: it has none); Mach number high up at most, km/h
   *  low down at most, and never past; ceiling m; most g; m/s of climb at sea level.
   * Estimated: `usual`, kg with about half its fuel and nothing hung on it, as the player finds it; and what the flight model's held to, `fast`,
   * Mach and the height it's reached at (the B-52's between its published 1,047 km/h and Mach 0.86, which can't both be at one height), and
   * `quick`, low down (the F/A-18F's isn't published). The E-767's climb isn't published: 0, and not held to.
   */
  figures: { wing: number; empty: number; most: number; engines: number; dry: number; burner: number; mach: number; low: number; never: number; ceiling: number; g: number; climb: number; usual: number; fast: readonly [mach: number, height: number]; quick: readonly [mach: number, height: number] };
  /** the pilot's eye */
  eye: Three;
  /** its engines' ends, as far back as they reach, and how wide across the middle (the radius); the left one first */
  nozzles: readonly { at: Three; r: number }[];
  /** its wheels' tread on the ground: the nose's and the left main's (the right's its mirror); the B-52's second pair further back */
  wheels: { nose: Three; main: Three; back?: Three; r: number };
  /** the lamps on its wing tips (the left, red; the right green, its mirror), its tail (white), its landing light on the nose leg */
  lamps: { tip: Three; tail: Three; land: Three; top: Three };
  /** where weapons hang under its left wing (the right's its mirror) and body: the point their back's middle is held by */
  pylons: readonly { at: Three; load: WeaponId | null }[];
}
/** the weapons in public/assets/military/weapons.glb, each a part by this name */
export type WeaponId = "jdam" | "jdam2" | "kh29" | "kab500" | "maverick" | "r27" | "r27b" | "pl11" | "pl11b" | "sparrow" | "r77" | "paveway" | "sidewinder" | "ty90" | "hj10" | "hellfire";

export const JETS: Record<JetId, JetType> = {
  f16: {
    id: "f16", name: { en: "F-16C Fighting Falcon", ar: "إف-16 فايتنغ فالكون" }, size: [9.96, 4.88, 15.06],
    figures: { wing: 27.87, empty: 8570, most: 19187, engines: 1, dry: 76.3, burner: 131, mach: 2.05, low: 1470, never: 1480, ceiling: 15240, g: 9, climb: 254, usual: 12020, fast: [2.05, 12200], quick: [1.2, 0] },
    eye: [0, 2.83, 4.62], nozzles: [{ at: [0, 1.89, -5.13], r: 0.44 }], wheels: { nose: [0, 0, 3.99], main: [1.1, 0, 0], r: 0.33 },
    lamps: { tip: [4.66, 1.95, -0.6], tail: [0, 5.05, -5.68], land: [0.1, 0.8, 4.0], top: [0, 2.9, 1.5] },
    pylons: [{ at: [4.62, 1.86, -0.7], load: "sidewinder" }, { at: [3.95, 1.64, -0.3], load: "sidewinder" }, { at: [3.0, 1.52, -0.2], load: "paveway" }],
  },
  f15: {
    id: "f15", name: { en: "F-15E Strike Eagle", ar: "إف-15 سترايك إيغل" }, size: [13.05, 5.63, 19.43],
    figures: { wing: 56.5, empty: 15690, most: 36741, engines: 2, dry: 79, burner: 129.7, mach: 2.5, low: 1450, never: 1480, ceiling: 18200, g: 9, climb: 254, usual: 22000, fast: [2.5, 13700], quick: [1.2, 0] },
    eye: [0, 3.6, 7.0], nozzles: [{ at: [0.68, 2.2, -5.97], r: 0.46 }, { at: [-0.68, 2.2, -5.97], r: 0.46 }], wheels: { nose: [0, 0, 5.4], main: [1.4, 0, 0], r: 0.43 },
    lamps: { tip: [6.5, 2.4, -1.7], tail: [1.7, 2.6, -7.0], land: [0, 1.1, 5.7], top: [0, 3.4, 2] },
    pylons: [{ at: [3.25, 1.9, 0.6], load: "sidewinder" }, { at: [2.65, 1.9, 0.6], load: "r77" }, { at: [2.0, 1.35, 1.8], load: "jdam2" }, { at: [2.0, 1.35, -1.6], load: "jdam2" }],
  },
  f18: {
    id: "f18", name: { en: "F/A-18F Super Hornet", ar: "إف/إيه-18 سوبر هورنت" }, size: [13.62, 4.88, 18.31],
    figures: { wing: 46.45, empty: 14552, most: 29937, engines: 2, dry: 62.3, burner: 97.9, mach: 1.6, low: 1330, never: 1390, ceiling: 15940, g: 7.5, climb: 228, usual: 18600, fast: [1.6, 12200], quick: [1.07, 0] },
    eye: [0, 3.4, 6.02], nozzles: [{ at: [0.49, 2.55, -6.24], r: 0.4 }, { at: [-0.49, 2.55, -6.24], r: 0.4 }], wheels: { nose: [0, 0.13, 5.55], main: [1.6, 0, 0], r: 0.39 },
    lamps: { tip: [6.45, 2.5, -0.4], tail: [1.85, 5.0, -4.9], land: [0, 1.7, 5.8], top: [0, 3.5, 1.5] },
    pylons: [{ at: [6.5, 2.5, -0.6], load: "sidewinder" }, { at: [4.45, 2.0, 0.2], load: "r77" }, { at: [3.55, 1.85, 0.4], load: "jdam2" }],
  },
  a10: {
    id: "a10", name: { en: "A-10C Thunderbolt II", ar: "إيه-10 ثندربولت" }, size: [17.53, 4.47, 16.26],
    figures: { wing: 47, empty: 11321, most: 20865, engines: 2, dry: 40.32, burner: 0, mach: 0.68, low: 706, never: 833, ceiling: 13700, g: 7.3, climb: 30, usual: 13782, fast: [0.577, 0], quick: [0.577, 0] },
    eye: [0, 3.75, 5.35], nozzles: [{ at: [1.45, 3.33, -4.72], r: 0.4 }, { at: [-1.45, 3.33, -4.72], r: 0.4 }], wheels: { nose: [0.33, 0, 5.43], main: [2.6, 0, 0], r: 0.45 },
    lamps: { tip: [8.75, 2.8, -0.35], tail: [0, 2.7, -7.75], land: [0.37, 1.5, 5.55], top: [0, 3.7, 1] },
    pylons: [{ at: [5.9, 2.1, 0.6], load: "maverick" }, { at: [4.6, 1.95, 0.5], load: "paveway" }, { at: [3.9, 1.9, 0.5], load: "jdam2" }],
  },
  b52: {
    id: "b52", name: { en: "B-52H Stratofortress", ar: "بي-52 ستراتوفورتريس" }, size: [56.4, 12.4, 48.5],
    figures: { wing: 370, empty: 83250, most: 221323, engines: 8, dry: 76, burner: 0, mach: 0.86, low: 650, never: 724, ceiling: 15000, g: 2, climb: 31.85, usual: 120000, fast: [0.885, 6100], quick: [0.885, 6100] },
    eye: [0.55, 4.95, 20.0], nozzles: [{ at: [11.4, 3.2, 3.6], r: 0.55 }, { at: [18.5, 3.4, -1.6], r: 0.55 }, { at: [-11.4, 3.2, 3.6], r: 0.55 }, { at: [-18.5, 3.4, -1.6], r: 0.55 }], wheels: { nose: [1.25, 0, 7.7], main: [1.25, 0, 7.7], back: [1.25, 0, -7.6], r: 0.7 },
    lamps: { tip: [27.9, 5.2, -11], tail: [0, 4.9, -25.7], land: [0, 1.6, 9], top: [0, 5.4, -1] },
    pylons: [{ at: [6.2, 4.0, 4.5], load: "jdam" }, { at: [6.2, 4.0, 0.4], load: "jdam" }],
  },
  e767: {
    id: "e767", name: { en: "E-767 AWACS", ar: "إي-767 أواكس" }, size: [47.6, 15.8, 48.5],
    figures: { wing: 283, empty: 85595, most: 174635, engines: 2, dry: 273.6, burner: 0, mach: 0.86, low: 667, never: 667, ceiling: 12200, g: 2.5, climb: 0, usual: 135000, fast: [0.86, 11000], quick: [0.86, 11000] },
    eye: [0.5, 5.65, 22.6], nozzles: [{ at: [7.7, 1.95, 2.4], r: 0.6 }, { at: [-7.7, 1.95, 2.4], r: 0.6 }], wheels: { nose: [0, 0, 19.7], main: [4.65, 0, 0], r: 0.58 },
    lamps: { tip: [23.6, 5.4, -8.2], tail: [0, 6.1, -23.6], land: [0, 1.75, 19.9], top: [0, 7.4, 4] },
    pylons: [],
  },
};
export const JET_IDS = Object.keys(JETS) as JetId[];

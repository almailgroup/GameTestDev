// Written by tools/build-signs.mjs from the Commons SVGs (see public/assets/signs/CREDITS.md): don't edit.

import type { RoadSignShape } from "./roadSigns";

/** the strip of road-sign pictures: its file in public/assets/signs, and its size, px */
export const ROAD_SIGN_STRIP = { file: "road-signs.webp", w: 2048, h: 256 } as const;

/**
 * Each sign: where its picture is in the strip (x, y from its top left, pw by ph, px), its shape,
 * and its real width and height (m).
 */
export const ROAD_SIGNS = {
  "stop": { x: 3, y: 3, pw: 120, ph: 120, shape: "octagon", w: 0.75, h: 0.75 },
  "give-way": { x: 126, y: 3, pw: 120, ph: 106, shape: "give-way", w: 0.9, h: 0.795 },
  "speed-45": { x: 249, y: 3, pw: 120, ph: 120, shape: "round", w: 0.75, h: 0.75 },
  "speed-60": { x: 372, y: 3, pw: 120, ph: 120, shape: "round", w: 0.75, h: 0.75 },
  "speed-80": { x: 495, y: 3, pw: 120, ph: 120, shape: "round", w: 0.75, h: 0.75 },
  "speed-100": { x: 618, y: 3, pw: 120, ph: 120, shape: "round", w: 0.75, h: 0.75 },
  "speed-120": { x: 741, y: 3, pw: 120, ph: 120, shape: "round", w: 0.75, h: 0.75 },
  "turn-right": { x: 864, y: 3, pw: 120, ph: 120, shape: "round", w: 0.75, h: 0.75 },
  "no-u-turn": { x: 987, y: 3, pw: 120, ph: 120, shape: "round", w: 0.75, h: 0.75 },
  "keep-right": { x: 1110, y: 3, pw: 120, ph: 120, shape: "round", w: 0.6, h: 0.6 },
  "roundabout": { x: 1233, y: 3, pw: 120, ph: 120, shape: "round", w: 0.75, h: 0.75 },
  "u-turn": { x: 1356, y: 3, pw: 120, ph: 120, shape: "rect", w: 0.75, h: 0.75 },
  "crossing": { x: 1479, y: 3, pw: 120, ph: 120, shape: "rect", w: 0.6, h: 0.6 },
  "no-through-road": { x: 1602, y: 3, pw: 120, ph: 120, shape: "rect", w: 0.6, h: 0.6 },
  "fuel": { x: 1725, y: 3, pw: 85, ph: 120, shape: "rect", w: 0.75, h: 1.059 },
  "motorway": { x: 1813, y: 3, pw: 120, ph: 120, shape: "rect", w: 0.9, h: 0.9 },
  "warn-crossroads": { x: 3, y: 126, pw: 120, ph: 106, shape: "triangle", w: 0.9, h: 0.795 },
  "warn-side-left": { x: 126, y: 126, pw: 120, ph: 106, shape: "triangle", w: 0.9, h: 0.795 },
  "warn-side-right": { x: 249, y: 126, pw: 120, ph: 106, shape: "triangle", w: 0.9, h: 0.795 },
  "warn-roundabout": { x: 372, y: 126, pw: 120, ph: 106, shape: "triangle", w: 0.9, h: 0.795 },
  "warn-signals": { x: 495, y: 126, pw: 120, ph: 106, shape: "triangle", w: 0.9, h: 0.795 },
  "warn-crossing": { x: 618, y: 126, pw: 120, ph: 106, shape: "triangle", w: 0.9, h: 0.795 },
  "warn-animals": { x: 741, y: 126, pw: 120, ph: 106, shape: "triangle", w: 0.9, h: 0.795 },
} as const satisfies Record<string, { x: number; y: number; pw: number; ph: number; shape: RoadSignShape; w: number; h: number }>;

export type RoadSignId = keyof typeof ROAD_SIGNS;

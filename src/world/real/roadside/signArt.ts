// Written by tools/build_sign_fields.py from the Commons SVGs (see public/assets/signs/CREDITS.md): don't edit.

import type { RoadSignShape } from "../../kit/roadSigns";

/** the picture of the signs' distance fields: its file in public/assets/signs, its size, px, and how many texels an edge's field reaches either way */
export const SIGN_FIELDS = { file: "sign-fields.webp", w: 1024, h: 1024, reach: 4 } as const;

/** each sign: where it is in the picture (x, y from its top left, pw by ph, px), its shape, its real width and height (m), and its ground's colour (null: it has none but white) */
export const SIGN_ART = {
  "stop": { x: 4, y: 4, pw: 160, ph: 160, shape: "octagon", w: 0.75, h: 0.75, ground: null },
  "give-way": { x: 172, y: 4, pw: 160, ph: 142, shape: "give-way", w: 0.9, h: 0.799, ground: "yellow" },
  "give-way-plate": { x: 340, y: 4, pw: 155, ph: 160, shape: "rect", w: 0.62, h: 0.64, ground: null },
  "speed-45": { x: 503, y: 4, pw: 160, ph: 160, shape: "round", w: 0.75, h: 0.75, ground: null },
  "speed-60": { x: 671, y: 4, pw: 160, ph: 160, shape: "round", w: 0.75, h: 0.75, ground: null },
  "speed-80": { x: 839, y: 4, pw: 160, ph: 160, shape: "round", w: 0.75, h: 0.75, ground: null },
  "speed-100": { x: 4, y: 172, pw: 160, ph: 160, shape: "round", w: 0.75, h: 0.75, ground: null },
  "speed-120": { x: 172, y: 172, pw: 160, ph: 160, shape: "round", w: 0.75, h: 0.75, ground: null },
  "no-entry": { x: 340, y: 172, pw: 160, ph: 160, shape: "round", w: 0.75, h: 0.75, ground: null },
  "no-u-turn": { x: 508, y: 172, pw: 160, ph: 160, shape: "round", w: 0.75, h: 0.75, ground: null },
  "no-overtaking": { x: 676, y: 172, pw: 160, ph: 160, shape: "round", w: 0.75, h: 0.75, ground: null },
  "no-parking": { x: 844, y: 172, pw: 160, ph: 160, shape: "round", w: 0.6, h: 0.6, ground: null },
  "roundabout": { x: 4, y: 340, pw: 160, ph: 160, shape: "round", w: 0.75, h: 0.75, ground: "blue" },
  "ahead-only": { x: 172, y: 340, pw: 107, ph: 160, shape: "rect", w: 0.5, h: 0.748, ground: "blue" },
  "crossing": { x: 287, y: 340, pw: 160, ph: 160, shape: "rect", w: 0.6, h: 0.6, ground: "blue" },
  "no-through-road": { x: 455, y: 340, pw: 160, ph: 160, shape: "rect", w: 0.6, h: 0.6, ground: "blue" },
  "motorway": { x: 623, y: 340, pw: 160, ph: 160, shape: "rect", w: 0.9, h: 0.9, ground: "green" },
  "warn-crossroads": { x: 791, y: 340, pw: 160, ph: 141, shape: "triangle", w: 0.9, h: 0.793, ground: null },
  "warn-side-left": { x: 4, y: 508, pw: 160, ph: 141, shape: "triangle", w: 0.9, h: 0.793, ground: null },
  "warn-side-right": { x: 172, y: 508, pw: 160, ph: 141, shape: "triangle", w: 0.9, h: 0.793, ground: null },
  "warn-merge": { x: 340, y: 508, pw: 160, ph: 141, shape: "triangle", w: 0.9, h: 0.793, ground: null },
  "warn-roundabout": { x: 508, y: 508, pw: 160, ph: 141, shape: "triangle", w: 0.9, h: 0.793, ground: null },
  "warn-bends": { x: 676, y: 508, pw: 160, ph: 141, shape: "triangle", w: 0.9, h: 0.793, ground: null },
  "warn-signals": { x: 844, y: 508, pw: 160, ph: 141, shape: "triangle", w: 0.9, h: 0.793, ground: "yellow" },
  "warn-crossing": { x: 4, y: 657, pw: 160, ph: 141, shape: "triangle", w: 0.9, h: 0.793, ground: null },
  "warn-animals": { x: 172, y: 657, pw: 160, ph: 141, shape: "triangle", w: 0.9, h: 0.793, ground: null },
} as const satisfies Record<string, { x: number; y: number; pw: number; ph: number; shape: RoadSignShape; w: number; h: number; ground: "blue" | "green" | "yellow" | null }>;

export type SignId = keyof typeof SIGN_ART;

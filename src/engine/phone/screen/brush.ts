import type * as THREE from "three";

/**
 * What the phone's pages are drawn with. Places and sizes are in the screen's own points (300 across);
 * colours are 0xRRGGBBAA. Nothing here makes a picture of its own: each call is one piece for the
 * graphics card (`Painter`), or a line in a list (the tests' `Notes`).
 */
export type Ink = number;

/**
 * Something drawn once with canvas and kept on the graphics card as a stencil, to be laid down in any
 * colour: a line of text, a line icon. `draw` is in points, from the mark's own top left; `w`, `h` its size.
 */
export class Mark {
  // (where it is on the graphics card: the painter's own)
  page = -1; born = -1; at = 0;
  u0 = 0; v0 = 0; u1 = 0; v1 = 0; pw = 0; ph = 0;
  constructor(readonly w: number, readonly h: number, readonly draw: (g: CanvasRenderingContext2D) => void, /** room round it for what hangs over */ readonly over = 2) {}
}

/** A picture: a photo, a wallpaper, a map's tile, the camera's view. */
export class Pic {
  texture: THREE.Texture | null = null;
  /** width over height */
  ratio = 1;
  /** the picture's ready to be drawn */
  ready = false;
  /** its alpha is already in its colours */
  premultiplied = false;
  /** shown the other way round (a selfie's viewfinder) */
  mirrored = false;
  dispose(): void { this.texture?.dispose(); this.texture = null; this.ready = false; }
}

export interface Brush {
  /** pixels a point */
  readonly scale: number;
  /** a filled box with round corners (a negative radius: an app icon's softer ones) */
  box(x: number, y: number, w: number, h: number, r: number, ink: Ink): void;
  /** the same, running from one colour to another the way (dx, dy) points */
  blend(x: number, y: number, w: number, h: number, r: number, from: Ink, to: Ink, dx: number, dy: number): void;
  /** a line `t` thick just inside a box's edge */
  edge(x: number, y: number, w: number, h: number, r: number, t: number, ink: Ink): void;
  /** a soft shadow the shape of a box, `soft` wide */
  shadow(x: number, y: number, w: number, h: number, r: number, soft: number, ink: Ink): void;
  /** what's behind (as it was at the last `soften`), blurred, with `tint` laid over it; `k` 0 … 1 how much of it */
  frost(x: number, y: number, w: number, h: number, r: number, tint: Ink, k?: number): void;
  /** part of a ring in a square `d` across, `t` thick, from `from` (radians, clockwise from the top) on by `sweep` */
  arc(x: number, y: number, d: number, t: number, from: number, sweep: number, ink: Ink): void;
  /** a straight line `t` thick with round ends */
  line(x0: number, y0: number, x1: number, y1: number, t: number, ink: Ink): void;
  /** a stencil in a colour, `k` times its size, turned `turn` radians about its middle; false: not drawn yet, next frame */
  mark(m: Mark, x: number, y: number, ink: Ink, k?: number, turn?: number): boolean;
  /** a picture filling a box (cut to fit), from `zoom` times closer; `turn` as above */
  picture(p: Pic, x: number, y: number, w: number, h: number, r?: number, alpha?: number, zoom?: number, turn?: number): void;
  /** part of a picture (its corners 0 … 1) stretched over a box */
  patch(p: Pic, x: number, y: number, w: number, h: number, u0: number, v0: number, u1: number, v1: number, alpha?: number): void;

  /** draw a stencil ahead of its being seen, if there's time this frame */
  ahead(m: Mark): boolean;

  save(): void;
  restore(): void;
  move(x: number, y: number): void;
  /** `k` times larger about (x, y) */
  zoom(k: number, x: number, y: number): void;
  /** everything after this more see-through */
  dim(a: number): void;
  /** only within this box from here on (what was clipped stays so) */
  clip(x: number, y: number, w: number, h: number, r?: number): void;
  /** would any of this box be seen? */
  seen(x: number, y: number, w: number, h: number): boolean;
}

/** A colour, "#rrggbb" or "#rrggbbaa", with `a` 0 … 1 over it. */
const known = new Map<string, Ink>();
export function hex(c: string, a = 1): Ink {
  let v = known.get(c);
  if (v === undefined) {
    const s = c.slice(1), full = s.length === 3 ? [...s].map(d => d + d).join("") : s;
    v = parseInt(full.length === 6 ? `${full}ff` : full, 16) >>> 0;
    known.set(c, v);
  }
  return a >= 1 ? v : fade(v, a);
}
export const fade = (c: Ink, a: number): Ink => ((c & 0xffffff00) | Math.round((c & 255) * Math.max(0, Math.min(1, a)))) >>> 0;
/** between two colours */
export function between(a: Ink, b: Ink, t: number): Ink {
  if (t <= 0) return a;
  if (t >= 1) return b;
  let out = 0;
  for (let s = 24; s >= 0; s -= 8) { const p = (a >>> s) & 255, q = (b >>> s) & 255; out = (out | (Math.round(p + (q - p) * t) << s)) >>> 0; }
  return out;
}

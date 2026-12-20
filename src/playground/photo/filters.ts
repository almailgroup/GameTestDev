/**
 * Photo mode's looks: each a chain of the CSS filters (brightness, contrast, saturate, sepia,
 * grayscale), shown on the view as a CSS filter and worked into a saved photo's pixels by the same
 * formulas (the Filter Effects spec's), so the photo comes out as it looked.
 */

export type Step = ["brightness" | "contrast" | "saturate" | "sepia" | "grayscale", number];

export interface Look { name: string; steps: Step[]; vignette: number }

export const LOOKS: Look[] = [
  { name: "Natural", steps: [], vignette: 0 },
  { name: "Vivid", steps: [["saturate", 1.35], ["contrast", 1.08]], vignette: 0.15 },
  { name: "Golden", steps: [["sepia", 0.28], ["saturate", 1.25], ["brightness", 1.04]], vignette: 0.25 },
  { name: "Vintage", steps: [["sepia", 0.55], ["contrast", 0.92], ["brightness", 1.06], ["saturate", 0.85]], vignette: 0.4 },
  { name: "Mono", steps: [["grayscale", 1], ["contrast", 1.15]], vignette: 0.2 },
  { name: "Noir", steps: [["grayscale", 1], ["contrast", 1.55], ["brightness", 0.9]], vignette: 0.5 },
];

/** the CSS filter for a look ("none" for none) */
export function cssFilter(l: Look): string {
  return l.steps.length ? l.steps.map(([f, v]) => `${f}(${v})`).join(" ") : "none";
}

type M = number[];

/** each step as a colour matrix (3 × 3, rows) and an offset, as the spec defines them */
function matrix([f, v]: Step): { m: M; o: number } {
  switch (f) {
    case "brightness": return { m: [v, 0, 0, 0, v, 0, 0, 0, v], o: 0 };
    case "contrast": return { m: [v, 0, 0, 0, v, 0, 0, 0, v], o: 0.5 - 0.5 * v };
    case "saturate": return { m: [
      0.213 + 0.787 * v, 0.715 - 0.715 * v, 0.072 - 0.072 * v,
      0.213 - 0.213 * v, 0.715 + 0.285 * v, 0.072 - 0.072 * v,
      0.213 - 0.213 * v, 0.715 - 0.715 * v, 0.072 + 0.928 * v], o: 0 };
    case "sepia": { const a = 1 - Math.min(1, v); return { m: [
      0.393 + 0.607 * a, 0.769 - 0.769 * a, 0.189 - 0.189 * a,
      0.349 - 0.349 * a, 0.686 + 0.314 * a, 0.168 - 0.168 * a,
      0.272 - 0.272 * a, 0.534 - 0.534 * a, 0.131 + 0.869 * a], o: 0 }; }
    case "grayscale": { const a = 1 - Math.min(1, v); return { m: [
      0.2126 + 0.7874 * a, 0.7152 - 0.7152 * a, 0.0722 - 0.0722 * a,
      0.2126 - 0.2126 * a, 0.7152 + 0.2848 * a, 0.0722 - 0.0722 * a,
      0.2126 - 0.2126 * a, 0.7152 - 0.7152 * a, 0.0722 + 0.9278 * a], o: 0 }; }
  }
}

/** One pixel (0 … 1 each) through a look's steps (each clamped, as the browser does between filters). */
export function filterPixel(l: Look, rgb: [number, number, number]): [number, number, number] {
  let [r, g, b] = rgb;
  for (const s of l.steps) {
    const { m, o } = matrix(s);
    const c = (v: number) => Math.max(0, Math.min(1, v));
    [r, g, b] = [c(m[0]! * r + m[1]! * g + m[2]! * b + o), c(m[3]! * r + m[4]! * g + m[5]! * b + o), c(m[6]! * r + m[7]! * g + m[8]! * b + o)];
  }
  return [r, g, b];
}

/** How much a look's vignette darkens a pixel at (u, v) (0 … 1 across and down the picture): 0 … 1. */
export function vignetteAt(l: Look, u: number, v: number): number {
  if (!l.vignette) return 0;
  const d = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2) / Math.SQRT2;
  const t = Math.max(0, Math.min(1, (d - 0.45) / 0.55));
  return l.vignette * t * t;
}

/** Work a look into an RGBA picture's pixels (`w` × `h`). */
export function applyLook(l: Look, data: Uint8ClampedArray, w: number, h: number): void {
  if (!l.steps.length && !l.vignette) return;
  // (a table for each channel would do for single steps; the chains mix channels, so per pixel)
  const px: [number, number, number] = [0, 0, 0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    px[0] = data[i]! / 255; px[1] = data[i + 1]! / 255; px[2] = data[i + 2]! / 255;
    const [r, g, b] = filterPixel(l, px);
    const k = 1 - vignetteAt(l, (x + 0.5) / w, (y + 0.5) / h);
    data[i] = r * k * 255; data[i + 1] = g * k * 255; data[i + 2] = b * k * 255;
  }
}

/**
 * What the device is and how much it can draw: a phone or tablet (touch first) gets a lighter
 * picture (smaller shadows, cheaper clouds, fewer people and cars, nearer detail) and
 * the on-screen controls. `?mobile=1` or `?mobile=0` in the address forces either.
 */

export interface Quality {
  /** touch first: on-screen controls and the lighter picture */
  mobile: boolean;
  antialias: boolean;
  /** the drawing buffer's pixels per CSS pixel: where it starts, and how far the scaler may move it */
  pixelRatio: number;
  minPixelRatio: number;
  maxPixelRatio: number;
  /** the sun's shadow map, a side */
  shadowSize: number;
  clouds: "low" | "medium" | "high";
  /** people about you, and cars on the roads */
  crowd: number;
  traffic: number;
  /** the real trees: drawn in full this close, in their middle detail this close */
  treesNear: number;
  treesFar: number;
  /** street lamps that cast real light at once */
  nightLights: number;
  /** the camera's far plane, and the most the haze lets you see */
  viewFar: number;
  fogFar: number;
  /** the building kit's middle and small detail are drawn this close */
  lod: [number, number];
}

/** Is this a touch-first device (a phone or tablet, no mouse)? */
export function touchFirst(search = location.search, mm: (q: string) => boolean = q => matchMedia(q).matches): boolean {
  const forced = new URLSearchParams(search).get("mobile");
  if (forced === "1" || forced === "true") return true;
  if (forced === "0" || forced === "false") return false;
  return mm("(pointer: coarse)") && !mm("(any-pointer: fine)");
}

/** The picture for a device: `dpr` its pixels per CSS pixel, `small` its shorter side under 500 CSS px. */
export function qualityFor(mobile: boolean, dpr: number, _small = false): Quality {
  if (!mobile) return {
    mobile, antialias: true, pixelRatio: Math.min(dpr, 2), minPixelRatio: Math.min(dpr, 2), maxPixelRatio: Math.min(dpr, 2),
    shadowSize: 2048, clouds: "medium", crowd: 40, traffic: 110, treesNear: 60, treesFar: 190, nightLights: 6,
    viewFar: 9000, fogFar: 4200, lod: [420, 150],
  };
  // A phone draws at its screen's own resolution, every pixel (fewer looked blocky): the savings are
  // made elsewhere. Edges are smoothed too where the screen's pixels are big enough to show steps.
  return {
    mobile, antialias: dpr < 2, pixelRatio: dpr, minPixelRatio: dpr, maxPixelRatio: dpr,
    shadowSize: 1024, clouds: "low", crowd: 16, traffic: 50, treesNear: 35, treesFar: 110, nightLights: 3,
    viewFar: 5000, fogFar: 2800, lod: [260, 95],
  };
}

/**
 * The next pixel ratio for a measured frame rate: down a step when the game runs slow, up a step when
 * it runs easily, otherwise as it is. Steps of a tenth, within `min` … `max`.
 */
export function nextPixelRatio(current: number, fps: number, min: number, max: number): number {
  const step = 0.1;
  let next = current;
  if (fps < 40) next = current - (fps < 25 ? 2 * step : step);
  else if (fps > 56) next = current + step;
  return Math.round(Math.min(max, Math.max(min, next)) * 100) / 100;
}

/** Keeps the frame rate up by drawing fewer pixels when it falls (and more when there's room). */
export class ResolutionScaler {
  private frames = 0;
  private time = 0;
  /** seconds before the first measure (loading and the first frames are slow anyway) */
  private settle = 4;

  constructor(private readonly apply: (ratio: number) => void, public ratio: number, private readonly min: number, private readonly max: number) {}

  /** call once a frame with the frame's real time */
  update(dt: number): void {
    if (this.min >= this.max) return;
    if (this.settle > 0) { this.settle -= dt; return; }
    this.frames++;
    this.time += dt;
    if (this.time < 2) return;
    const next = nextPixelRatio(this.ratio, this.frames / this.time, this.min, this.max);
    this.frames = 0;
    this.time = 0;
    if (next !== this.ratio) { this.ratio = next; this.apply(next); }
  }
}

import { devOption } from "./dev";

/**
 * What the device is and how much it can draw: a phone or tablet (touch first) gets a lighter
 * picture (smaller shadows, cheaper clouds, fewer people and cars, nearer detail) and
 * the on-screen controls. `?mobile=1` or `?mobile=0` in the address forces either.
 */

export interface Quality {
  /** touch first: on-screen controls and the lighter picture */
  mobile: boolean;
  antialias: boolean;
  /** the drawing buffer's pixels per CSS pixel: where it starts, and how far it may move (graphics.ts) */
  pixelRatio: number;
  minPixelRatio: number;
  maxPixelRatio: number;
  /** the sun's shadow map, a side */
  shadowSize: number;
  clouds: "least" | "low" | "fair" | "medium" | "high";
  /** the driving camera's lens (depth of field, movement): 0 none, 1 fewer taps, 2 in full */
  lens: 0 | 1 | 2;
  /** people about you, and cars on the roads */
  crowd: number;
  traffic: number;
  /** the real trees: drawn in full this close, in their middle detail this close */
  treesNear: number;
  treesFar: number;
  /** the camera's far plane, and the most the haze lets you see */
  viewFar: number;
  fogFar: number;
  /** the building kit's middle and small detail are drawn this close */
  lod: [number, number];
}

/** Is this a touch-first device (a phone or tablet, no mouse)? */
export function touchFirst(search = location.search, mm: (q: string) => boolean = q => matchMedia(q).matches): boolean {
  const forced = devOption("mobile", search);
  if (forced === "1" || forced === "true") return true;
  if (forced === "0" || forced === "false") return false;
  return mm("(pointer: coarse)") && !mm("(any-pointer: fine)");
}

/** The picture for a device: `dpr` its pixels per CSS pixel, `small` its shorter side under 500 CSS px. */
export function qualityFor(mobile: boolean, dpr: number, _small = false): Quality {
  // (a computer too draws fewer pixels when it can't keep up: down to one for each CSS pixel)
  if (!mobile) return {
    mobile, antialias: true, pixelRatio: Math.min(dpr, 2), minPixelRatio: Math.min(dpr, 1), maxPixelRatio: Math.min(dpr, 2),
    shadowSize: 2048, clouds: "medium", lens: 2, crowd: 40, traffic: 110, treesNear: 60, treesFar: 190,
    viewFar: 9000, fogFar: 4200, lod: [420, 150],
  };
  // A phone starts at its screen's own resolution, every pixel. If it can't keep up with the screen's
  // refresh it draws fewer, but never below two thirds of them (1.5 at least): fewer looked blocky.
  // Edges are smoothed too where the screen's pixels are big enough to show steps.
  return {
    mobile, antialias: dpr < 2, pixelRatio: dpr, minPixelRatio: Math.min(dpr, Math.round(Math.max(1.5, dpr * 2 / 3) * 10) / 10), maxPixelRatio: dpr,
    shadowSize: 1024, clouds: "low", lens: 1, crowd: 16, traffic: 50, treesNear: 35, treesFar: 110,
    viewFar: 5000, fogFar: 2800, lod: [260, 95],
  };
}

/** the refresh rates screens come in, Hz */
const RATES = [30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 240];

/** A measured frame rate as the screen refresh it most likely is (within 8 % of a common one), Hz. */
export function snapRefresh(hz: number): number {
  let best = Math.round(hz), err = Infinity;
  for (const r of RATES) { const e = Math.abs(hz - r) / r; if (e < err) { err = e; best = r; } }
  return err <= 0.08 ? best : Math.round(hz);
}

/** The screen's refresh from frame times (ms) measured while the page was doing nothing else. */
export function refreshFromFrames(ms: number[]): number {
  const d = ms.filter(t => t > 2 && t < 100).sort((a, b) => a - b);
  if (d.length < 4) return 60;
  return snapRefresh(1000 / d[Math.floor(d.length / 2)]!);
}

/**
 * How fast the screen refreshes, Hz: timed over a few blank frames (call it before anything heavy
 * starts, so the frames are the screen's and not the game's). A phone browser may hold a page
 * below its screen's rate (Safari on an iPhone does, unless told otherwise): this finds what the
 * page actually gets.
 */
export function measureRefresh(frames = 24, raf: (f: (t: number) => void) => void = f => requestAnimationFrame(f)): Promise<number> {
  return new Promise(done => {
    const ms: number[] = [];
    let last = -1;
    const tick = (t: number) => {
      if (last >= 0) ms.push(t - last);
      last = t;
      if (ms.length >= frames) done(refreshFromFrames(ms));
      else raf(tick);
    };
    raf(tick);
    // (a page in the background gets no frames: don't wait for them)
    setTimeout(() => { if (ms.length < frames) done(refreshFromFrames(ms)); }, 1500);
  });
}

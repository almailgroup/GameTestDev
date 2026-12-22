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
  // (a computer whose graphics card can't keep up with a sharp screen draws fewer pixels too, down to two
  // thirds of them each way, but never fewer than one for each of the page's own)
  const own = Math.min(dpr, 2);
  if (!mobile) return {
    mobile, antialias: true, pixelRatio: own, minPixelRatio: Math.min(own, Math.round(Math.max(1, own * 2 / 3) * 10) / 10), maxPixelRatio: own,
    shadowSize: 2048, clouds: "medium", crowd: 40, traffic: 110, treesNear: 60, treesFar: 190, nightLights: 6,
    viewFar: 9000, fogFar: 4200, lod: [420, 150],
  };
  // A phone starts at its screen's own resolution, every pixel. If it can't keep up with the screen's
  // refresh it draws fewer, but never below two thirds of them (1.5 at least): fewer looked blocky.
  // Edges are smoothed too where the screen's pixels are big enough to show steps.
  return {
    mobile, antialias: dpr < 2, pixelRatio: dpr, minPixelRatio: Math.min(dpr, Math.round(Math.max(1.5, dpr * 2 / 3) * 10) / 10), maxPixelRatio: dpr,
    shadowSize: 1024, clouds: "low", crowd: 16, traffic: 50, treesNear: 35, treesFar: 110, nightLights: 3,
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

/**
 * The next pixel ratio for a measured frame rate, aiming at `target` (the screen's refresh): down a
 * step when the game falls clearly short of it (two when far short), up a step when it keeps up with
 * the screen, otherwise as it is. Steps of a tenth, within `min` … `max`.
 */
export function nextPixelRatio(current: number, fps: number, min: number, max: number, target = 60): number {
  const step = 0.1;
  let next = current;
  if (fps < target * 0.88) next = current - (fps < target * 0.6 ? 2 * step : step);
  else if (fps > target * 0.96) next = current + step;
  return Math.round(Math.min(max, Math.max(min, next)) * 100) / 100;
}

/**
 * Keeps the frame rate at the screen's refresh by drawing fewer pixels when it falls short (and more
 * when there's room). It judges by the middle frame time of each stretch, so a one-off hitch doesn't
 * cost sharpness, and a step up that the game can't hold is not tried again for a while.
 */
export class ResolutionScaler {
  private frames: number[] = [];
  private time = 0;
  /** seconds before the first measure (loading and the first frames are slow anyway) */
  private settle = 4;
  /** seconds since the last step up, and how long a too-high ratio stays off limits */
  private sinceUp = Infinity;
  private cap = Infinity;
  private capFor = 0;
  /** the last stretch's frame rate, as measured */
  fps = 0;

  constructor(private readonly apply: (ratio: number) => void, public ratio: number, private readonly min: number, private readonly max: number, public target = 60) {}

  /** call once a frame with the frame's real time */
  update(dt: number): void {
    if (this.settle > 0) { this.settle -= dt; return; }
    this.frames.push(dt);
    this.time += dt;
    this.sinceUp += dt;
    if ((this.capFor -= dt) <= 0) this.cap = Infinity;
    if (this.time < 1.5) return;
    const sorted = this.frames.sort((a, b) => a - b);
    this.fps = 1 / Math.max(1e-4, sorted[Math.floor(sorted.length / 2)]!);
    this.frames = [];
    this.time = 0;
    // (the page gets frames faster than it was told: the screen is quicker than the first measure)
    if (this.fps > this.target * 1.08) this.target = snapRefresh(this.fps);
    if (this.min >= this.max) return;
    const next = nextPixelRatio(this.ratio, this.fps, this.min, Math.min(this.max, this.cap), this.target);
    if (next < this.ratio && this.sinceUp < 6) {
      // the last step up was too much: back down, and leave that one alone for a minute
      this.cap = Math.round((this.ratio - 0.1) * 100) / 100;
      this.capFor = 60;
    }
    if (next !== this.ratio) {
      if (next > this.ratio) this.sinceUp = 0;
      this.ratio = next;
      this.apply(next);
    }
  }
}

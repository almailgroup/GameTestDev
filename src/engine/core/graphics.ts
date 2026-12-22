import { refreshFromFrames, snapRefresh, type Quality } from "./device";

/**
 * How well the game's drawn, found by itself: the best picture this device can hold at the screen's
 * refresh rate. Everything that can give way stands on one ladder, dearest first, in the order you'd
 * miss it least; the `Governor` times the frames and moves along it. The player may choose for
 * themselves instead (the pause menu: Graphics).
 */

/** how it's drawn at one step of the ladder */
export interface Look {
  /** the drawing buffer's pixels per CSS pixel */
  ratio: number;
  /** how finely the clouds and the sun's shadows are drawn: 0 as the device's own, 1 and 2 coarser */
  fine: 0 | 1 | 2;
  /** how full the world is: 0 the device's own, 1 and 2 detail not so far, fewer cars */
  full: 0 | 1 | 2;
}

/** The device's numbers as a look has them (the pixels are the look's own `ratio`). People and lamps are counted once, as the game starts. */
export function drawnAs(q: Quality, l: Look): Quality {
  const reach = [1, 0.8, 0.62][l.full]!, many = [1, 0.75, 0.55][l.full]!;
  const clouds: readonly Quality["clouds"][] = q.clouds === "low" ? ["low", "low", "least"] : [q.clouds, "fair", "low"];
  return {
    ...q, clouds: clouds[l.fine]!, shadowSize: Math.round(q.shadowSize * (q.mobile ? [1, 1, 0.75] : [1, 0.75, 0.5])[l.fine]!),
    lod: [q.lod[0] * reach, q.lod[1] * reach], treesNear: q.treesNear * reach, treesFar: q.treesFar * reach,
    traffic: Math.round(q.traffic * many), crowd: Math.round(q.crowd * [1, 0.8, 0.65][l.full]!), nightLights: Math.ceil(q.nightLights * [1, 0.67, 0.5][l.full]!),
  };
}

/** about what a look costs to draw, against the device's best */
export function cost(l: Look, top: number): number {
  return (0.15 + 0.85 * (l.ratio / top) ** 2) * [1, 0.86, 0.78][l.fine]! * [1, 0.95, 0.9][l.full]!;
}

/** from `a` to `b` in steps of about a third fewer pixels each, evenly (without `a` itself) */
function between(a: number, b: number): number[] {
  const n = Math.round(Math.log(a / b) / Math.log(1 / 0.83));
  return Array.from({ length: n }, (_, i) => Math.round(a * (b / a) ** ((i + 1) / n) * 100) / 100);
}

/** how many CSS pixels a computer's window has when it counts as large: only there may a slow one draw fewer than one pixel for each */
const LARGE = 1_500_000;

/**
 * The ladder for a device: first some of the pixels a fine screen has more of than you'd see, then the
 * clouds and shadows, then pixels down to its least (two thirds of a phone's own, one per CSS pixel on
 * a computer), then how far the detail reaches and how many cars there are. `area`: the window's CSS pixels.
 */
export function ladder(q: Quality, area = 0): Look[] {
  const top = q.maxPixelRatio, less = between(top, q.minPixelRatio), half = Math.ceil(less.length / 2);
  const l: Look[] = [{ ratio: top, fine: 0, full: 0 }];
  for (const ratio of less.slice(0, half)) l.push({ ratio, fine: 0, full: 0 });
  l.push({ ratio: l[l.length - 1]!.ratio, fine: 1, full: 0 });
  for (const ratio of less.slice(half)) l.push({ ratio, fine: 1, full: 0 });
  let last = l[l.length - 1]!.ratio;
  l.push({ ratio: last, fine: 2, full: 1 });
  if (!q.mobile && area > LARGE) for (const ratio of between(last, last * 0.75)) l.push({ ratio: last = ratio, fine: 2, full: 1 });
  l.push({ ratio: last, fine: 2, full: 2 });
  return l;
}

export type Choice = "auto" | "high" | "medium" | "low";
export const CHOICES: Record<Choice, string> = { auto: "Auto", high: "High", medium: "Medium", low: "Low" };

/** where on the ladder a choice of the player's own stands (Auto finds its own) */
export function placeOf(choice: Exclude<Choice, "auto">, l: readonly Look[]): number {
  if (choice === "high") return 0;
  return choice === "medium" ? l.findIndex(k => k.fine === 1) : l.findIndex(k => k.fine === 2);
}

/** What was found on this device, for the next visit. */
export interface Found {
  /** which step of which ladder (its number of steps, its dearest pixel ratio) */
  at: number;
  of: number;
  top: number;
  /** the world thinned out for the script's sake, and the screen's refreshes to a frame */
  thin: number;
  every: number;
  /** with smoothed edges it couldn't hold its best: better without */
  plain?: boolean;
}

/** a screen this fine (pixels to a CSS pixel) shows little of smoothed edges */
const FINE = 1.75;

/** Does the graphics card draw in tiles (an Apple one: smoothed edges cost it next to nothing)? Asked of a drawing context made for the question. */
export function tiledGpu(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    const name = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return /Apple (M\d|GPU|A\d)/.test(name);
  } catch { return false; }
}

const KEY = "nation965.graphics.v1";
/** where it's kept (localStorage, or the tests' own) */
export interface GraphicsStore { getItem(key: string): string | null; setItem(key: string, value: string): void }
const browser = (): GraphicsStore | null => { try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; } };

/** how a visit starts */
export interface Start {
  looks: Look[];
  at: number;
  thin: 0 | 1 | 2;
  every: number;
  /** edges smoothed: settled as the drawing context's made, for the whole visit */
  smooth: boolean;
}

/**
 * The player's Graphics setting, and what Auto found: kept on this device between visits.
 * `?graphics=auto|high|medium|low` in the page's address sets it for the visit.
 */
export class GraphicsSetting {
  choice: Choice = "auto";
  found: Found | null = null;
  /** told when the player changes it */
  onChange: ((choice: Choice) => void) | null = null;
  /** the choice as kept (the address sets one for the visit only) */
  private kept: Choice = "auto";
  private began: (Start & { tiled: boolean }) | null = null;

  constructor(private readonly store: GraphicsStore | null = browser(), query = typeof location === "undefined" ? "" : location.search) {
    try {
      const s = JSON.parse(store?.getItem(KEY) ?? "null") as { choice?: unknown; found?: Partial<Found> } | null;
      if (typeof s?.choice === "string" && s.choice in CHOICES) this.kept = this.choice = s.choice as Choice;
      const f = s?.found;
      if (f && [f.at, f.of, f.top, f.thin, f.every].every(n => typeof n === "number" && Number.isFinite(n) && n >= 0)) this.found = f as Found;
    } catch { /* nothing kept, or not ours */ }
    const q = new URLSearchParams(query).get("graphics")?.toLowerCase();
    if (q && q in CHOICES) this.choice = q as Choice;
  }

  /**
   * How this visit starts, on this device in a window of `area` CSS pixels: where the player's choice stands, or where Auto was
   * left the last time. Smoothed edges (each pixel's edges sampled four times) can't change once the game runs. On
   * a fine screen they cost much and show little: there only for High, or where the graphics card does them nearly
   * for nothing (`tiled`), or where the last visit held the best picture without. A plain screen has them, unless it's so slow
   * that it was down among the last steps with them.
   */
  start(q: Quality, area: number, tiled: () => boolean = tiledGpu): Start {
    const looks = ladder(q, area), auto = this.choice === "auto";
    // (another screen, another window: what was found there says nothing here)
    if (this.found && (this.found.of !== looks.length || this.found.top !== q.maxPixelRatio)) this.found = null;
    const f = this.found, fine = q.maxPixelRatio >= FINE, inTiles = auto && fine && q.antialias && tiled();
    const smooth = q.antialias && (auto ? inTiles || (!f?.plain && (!fine || (!!f && f.at === 0 && f.every === 1))) : this.choice === "high" || (this.choice === "medium" && !fine));
    this.began = {
      looks, smooth, tiled: inTiles,
      at: auto ? Math.min(f?.at ?? 0, looks.length - 1) : placeOf(this.choice as Exclude<Choice, "auto">, looks),
      thin: auto && f ? Math.min(2, Math.round(f.thin)) as 0 | 1 | 2 : 0, every: auto && f ? Math.max(1, Math.round(f.every)) : 1,
    };
    return this.began;
  }

  /** where the choice stands on the ladder (null: Auto finds its own) */
  get place(): number | null { return this.choice === "auto" || !this.began ? null : placeOf(this.choice, this.began.looks); }

  set(choice: Choice): void {
    this.choice = this.kept = choice;
    // (Auto asked for anew looks for itself anew)
    if (choice === "auto") this.found = null;
    this.save();
    this.onChange?.(choice);
  }

  /** the next choice round (the menu's switch) */
  toggle(): void {
    const all = Object.keys(CHOICES) as Choice[];
    this.set(all[(all.indexOf(this.choice) + 1) % all.length]!);
  }

  /** What Auto has settled on: kept for the next visit. */
  settled(at: number, thin: number, every: number): void {
    const b = this.began;
    if (!b || this.choice !== "auto") return;
    const top = b.looks[0]!.ratio, plain = !!this.found?.plain || (b.smooth && !b.tiled && at >= (top >= FINE ? 1 : placeOf("low", b.looks)));
    const found: Found = { at, of: b.looks.length, top, thin, every, ...(plain ? { plain } : {}) };
    if (JSON.stringify(found) === JSON.stringify(this.found)) return;
    this.found = found;
    this.save();
  }

  private save(): void {
    try { this.store?.setItem(KEY, JSON.stringify({ choice: this.kept, found: this.found ?? undefined })); } catch { /* private mode */ }
  }
}

/** The graphics card's own time for a frame, where the browser tells it (Chrome on a computer): one frame in four is timed. */
export class GpuClock {
  /** what a frame has cost it lately, seconds; null: not known */
  time: number | null = null;
  private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private query: WebGLQuery | null = null;
  private asking = false;
  private n = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as typeof this.ext;
  }

  begin(): void {
    const { gl, ext } = this;
    if (!ext) return;
    if (this.query) {
      if (!gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) return;
      const took = gl.getParameter(ext.GPU_DISJOINT_EXT) ? 0 : (gl.getQueryParameter(this.query, gl.QUERY_RESULT) as number) / 1e9;
      if (took > 0) this.time = this.time === null ? took : this.time + (took - this.time) * 0.3;
      gl.deleteQuery(this.query);
      this.query = null;
    }
    if (this.n++ % 4) return;
    this.query = gl.createQuery();
    if (!this.query) return;
    gl.beginQuery(ext.TIME_ELAPSED_EXT, this.query);
    this.asking = true;
  }

  end(): void {
    if (!this.asking) return;
    this.asking = false;
    this.gl.endQuery(this.ext!.TIME_ELAPSED_EXT);
  }
}

/** the mean of what's left without the worst twentieth: a hitch now and then isn't what every frame costs */
export function usual(v: number[]): number {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b), n = Math.max(1, s.length - Math.ceil(s.length * 0.05));
  let sum = 0;
  for (let i = 0; i < n; i++) sum += s[i]!;
  return sum / n;
}

/** seconds: before the first measure (loading, and the first frames, are slow anyway); after a change (the buffers are made again); a stretch measured */
const FIRST = 3, SETTLE = 0.6, STRETCH = 1.2;
/** how much longer than the screen's refresh a frame usually takes when it's short, and when it's keeping up */
const SHORT = 1.05, EVEN = 1.03;
/** no steadying on a slower rate than this, Hz: below it more frames are worth more than even ones */
const PACE_LEAST = 45;

/** something tried once too often: when it may be tried again, and how long that waits the next time */
interface Wait { until: number; next: number }

/**
 * Finds and holds the best look on the ladder that keeps up with the screen.
 *
 * It times a second or so of frames at a time. Short of the screen's refresh, it goes down at once as far as
 * the shortfall says (few, large steps: each one makes the buffers again), if it's the picture that's slow: when the
 * game's own script takes the frame, fewer pixels don't help, so the world's thinned out instead;
 * where that can't be told beforehand it looks whether the step helped, and takes it back if not. With
 * time to spare for a good while it tries one step up, and one that doesn't hold isn't tried again
 * for a minute, then two, then four. When all that isn't enough for a fast screen, it draws every second
 * (or third) refresh: an even 60 looks smoother than an uneven 80.
 */
export class Governor {
  /** the last stretch's frame rate */
  fps = 0;
  /** where on the ladder it is, the world thinned out for the script's sake, and the screen's refreshes to a frame */
  at: number;
  thin: 0 | 1 | 2 = 0;
  every: number;
  /** the player's own choice holds the look where it is (the pace is still kept even) */
  private fixed = false;
  private frames: number[] = [];
  private scripts: number[] = [];
  private refreshes: number[] = [];
  private time = 0;
  private settle = FIRST;
  /** seconds since it started, since the last change, and how long it's kept up without a break */
  private clock = 0;
  private steady = 0;
  private short = 0;
  /** the way down it's on: where from, and how slow it was there */
  private descent: { from: number; mean: number; clock: number } | null = null;
  /** the last thing given back, and when: short again soon after, it was too much */
  /** (the step it was at before the last one up) */
  private came = 0;
  private gave: { what: "look" | "thin" | "pace"; clock: number } | null = null;
  private readonly waits = { look: { until: 0, next: 60 }, thin: { until: 0, next: 60 }, pace: { until: 60, next: 120 }, pixels: { until: 0, next: 60 } } satisfies Record<string, Wait>;
  /** how often fewer pixels turned out not to help */
  private useless = 0;
  /** seconds before the picture may have back what it's given up */
  private again = 8;
  /** how many frames running took so long that the page may have been away */
  private away = 0;
  private lastDrawn = -Infinity;
  private lastRefresh = -Infinity;
  private began = 0;

  constructor(readonly looks: readonly Look[], private readonly apply: (look: Look) => void, readonly o: {
    target?: number;
    /** where to start, and at what pace (as found the last time) */
    at?: number;
    thin?: 0 | 1 | 2;
    every?: number;
    gpu?: GpuClock | null;
    now?: () => number;
    /** told what it's settled on */
    settled?: (at: number, thin: number, every: number) => void;
  } = {}) {
    this.at = Math.min(looks.length - 1, Math.max(0, Math.round(o.at ?? 0)));
    this.every = Math.max(1, Math.round(o.every ?? 1));
    this.thin = o.thin ?? 0;
    this.rate = o.target ?? 60;
    // (as it was left the last time: nothing's tried while it's still loading)
    if (o.at || o.thin) this.waits.look.until = this.waits.thin.until = 20;
  }

  private rate: number;
  /** the screen's refresh, Hz */
  get target(): number { return this.rate; }
  set target(hz: number) {
    this.rate = hz;
    // (a pace found on a faster screen is no pace for this one)
    if (this.every > 1 && hz / this.every < PACE_LEAST) this.every = 1;
  }

  get look(): Look {
    const l = this.looks[this.at]!;
    return this.thin > l.full ? { ...l, full: this.thin } : l;
  }

  /** the player's own choice: held at this step (null: found by itself) */
  hold(at: number | null): void {
    this.fixed = at !== null;
    if (at !== null) { this.at = at; this.thin = 0; }
    this.every = 1;
    this.descent = this.gave = null;
    this.waits.look.until = this.waits.thin.until = this.waits.pace.until = this.waits.pixels.until = 0;
    this.changed();
  }

  /**
   * The screen's about to refresh (`t`: the animation frame's time, ms): is this one drawn? (Only every second or third, when
   * that's the pace.) Call `end()` when the frame's done.
   */
  begin(t: number): boolean {
    if (this.lastRefresh > -Infinity) this.refreshes.push(t - this.lastRefresh);
    this.lastRefresh = t;
    if (this.every > 1 && t - this.lastDrawn < (this.every - 0.4) * 1000 / this.rate) return false;
    this.lastDrawn = t;
    this.began = this.now();
    this.o.gpu?.begin();
    return true;
  }

  end(): void {
    this.o.gpu?.end();
    this.scripts.push((this.now() - this.began) / 1000);
  }

  private now(): number { return this.o.now?.() ?? performance.now(); }

  /** Once a frame, with the real time since the last. */
  update(dt: number): void {
    // (the page was away: that wasn't a frame. Again and again, it's a machine that slow)
    if (dt <= 0.7) this.away = 0;
    else if (this.away++ < 3) { this.forget(); return; }
    this.clock += dt;
    if (this.settle > 0) { this.settle -= dt; if (this.settle <= 0) this.forget(); return; }
    this.frames.push(dt);
    this.time += dt;
    if (this.time < STRETCH || (this.frames.length < 12 && this.time < 4)) return;
    const mean = usual(this.frames), script = usual(this.scripts), stretch = this.time;
    this.fps = 1 / Math.max(1e-4, mean);
    // (the page gets frames faster than it was told: the screen is quicker than the first measure)
    const hz = this.every > 1 ? refreshFromFrames(this.refreshes) : this.fps;
    this.forget();
    if (hz > this.rate * 1.08) this.rate = snapRefresh(hz);
    this.judge(mean, script, this.o.gpu?.time ?? null, stretch);
  }

  private forget(): void {
    this.frames = [];
    this.scripts = [];
    this.refreshes = [];
    this.time = 0;
  }

  private changed(): void {
    this.settle = Math.max(this.settle, SETTLE);
    this.steady = 0;
    this.short = 0;
    this.forget();
    this.apply(this.look);
  }

  private costAt(i: number): number { return cost(this.looks[i]!, this.looks[0]!.ratio); }

  /** One stretch of frames: the usual frame's time, how much of it the game's script took, and the graphics card (null: not known), seconds. */
  private judge(mean: number, script: number, gpu: number | null, stretch: number): void {
    const due = this.every / this.rate;
    if (mean <= due * SHORT) { this.short = 0; this.keepsUp(mean, script, gpu, stretch); return; }
    this.steady = 0;
    this.short++;
    // what was just given back was too much: without it again, and it isn't tried again for a while
    const gave = this.gave;
    if (gave && this.clock - gave.clock < 45) {
      this.gave = null;
      const w = this.waits[gave.what];
      w.until = this.clock + w.next;
      w.next = Math.min(900, w.next * 2);
      if (this.clock - gave.clock < 6) {
        if (gave.what === "look") this.at = this.came;
        else if (gave.what === "thin") this.thin = Math.min(2, this.thin + 1) as 1 | 2;
        else this.every = this.pace(mean) ?? this.every;
        this.changed();
        return;
      }
    }
    // (a little short once may be the street it's in: twice running, or far short, isn't)
    if (this.short < 2 && mean < due * 1.3) return;
    this.lower(mean, script, gpu, due);
  }

  /** the most even pace slower than now that these frames could hold; null: none worth it */
  private pace(mean: number): number | null {
    for (let n = this.every + 1; this.rate / n >= PACE_LEAST; n++) if (mean <= n / this.rate * 1.02) return n;
    return null;
  }

  private lower(mean: number, script: number, gpu: number | null, due: number): void {
    const last = this.looks.length - 1, w = this.waits;
    let scriptSlow = gpu !== null ? script > gpu * 1.1 && script > due * 0.6 : script > mean * 0.75;
    const d = this.descent;
    if (d && this.clock - d.clock < 20 && this.at > d.from) {
      const got = 1 - mean / d.mean, hoped = 1 - this.costAt(this.at) / this.costAt(d.from);
      // fewer pixels didn't help (and the script takes a good part of the frame, or there are none left to give, or it was the same before):
      // it isn't the picture that's slow
      if (got < Math.max(0.05, hoped * 0.25) && (script > mean * 0.45 || this.at === last || this.useless)) {
        this.at = d.from;
        this.descent = null;
        this.useless++;
        w.pixels.until = this.clock + w.pixels.next;
        w.pixels.next = Math.min(900, w.pixels.next * 2);
        this.changed();
        return;
      }
    } else this.descent = null;
    if (this.clock < w.pixels.until) scriptSlow = true;
    // (nothing left to thin out, and no better: some browsers hold the script up while the graphics card catches up, so it may be the picture after all)
    else if (scriptSlow && gpu === null && this.look.full === 2 && !this.useless) scriptSlow = false;
    if (!this.fixed && !scriptSlow && this.at < last) {
      this.descent ??= { from: this.at, mean, clock: this.clock };
      // as far as the shortfall says, at once
      const want = this.costAt(this.at) * due * (gpu !== null && gpu > due * 0.8 ? 0.85 / gpu : 0.95 / mean);
      let to = this.at + 1;
      while (to < last && this.costAt(to) > want) to++;
      this.at = to;
      // (and back up only after a while, longer each time)
      w.look.until = Math.max(w.look.until, this.clock + this.again);
      this.again = Math.min(300, this.again * 2);
      this.changed();
      return;
    }
    if (!this.fixed && scriptSlow && this.look.full < 2) {
      this.thin = (this.look.full + 1) as 1 | 2;
      this.changed();
      return;
    }
    const every = this.pace(mean);
    if (every) {
      this.every = every;
      this.descent = this.gave = null;
      // (there's twice the time for a frame now: the picture may have some of it back; the full rate not for a while)
      w.look.until = 0;
      w.pace.until = this.clock + w.pace.next;
      w.pace.next = Math.min(900, w.pace.next * 2);
      this.changed();
    }
  }

  private keepsUp(mean: number, script: number, gpu: number | null, stretch: number): void {
    const due = this.every / this.rate, w = this.waits;
    this.steady += stretch;
    if (this.steady > 5) { this.descent = null; if (!this.fixed) this.o.settled?.(this.at, this.thin, this.every); }
    if (mean > due * EVEN || this.steady < 8) return;
    const give = (what: "look" | "thin" | "pace") => { this.gave = { what, clock: this.clock }; this.changed(); };
    if (this.thin > 0 && this.clock > w.thin.until && script < due * 0.6) { this.thin = (this.thin - 1) as 0 | 1; give("thin"); return; }
    if (!this.fixed && this.at > 0 && this.clock > w.look.until && (this.looks[this.at - 1]!.full === this.looks[this.at]!.full || script < due * 0.7)) {
      // (as far up as the graphics card's own time says it can go; where that's not known, one step, to see)
      const fits = (i: number) => gpu! * this.costAt(i) / this.costAt(this.at) < due * 0.85;
      let to = this.at - 1;
      if (gpu !== null) { if (!fits(to)) return; while (to > 0 && fits(to - 1) && this.looks[to - 1]!.full === this.looks[to]!.full) to--; }
      this.came = this.at;
      this.at = to;
      give("look");
      return;
    }
    const full = 1 / this.rate;
    if (this.every > 1 && this.clock > w.pace.until && script < full * 0.6 && (gpu === null || gpu < full * 0.8)) { this.every = 1; give("pace"); }
  }
}

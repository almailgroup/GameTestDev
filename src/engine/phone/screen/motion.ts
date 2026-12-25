/**
 * How things on the phone's screen move. Everything here is worked out from the real time that's
 * passed with the exact solution of the motion, not by small steps, so a list thrown or an app
 * opened goes the same way at 30, 60, 120 or 165 frames a second.
 */

/** a spring's stiffness and damping, as designers say it: how long it takes about, s, and 1 for no overshoot (less: a little bounce) */
export interface Feel { time: number; damp: number }

export const FEEL = {
  /** a press, a highlight: at once */
  quick: { time: 0.18, damp: 1 },
  /** pages, sheets */
  slide: { time: 0.36, damp: 1 },
  /** an app out of its icon and back */
  open: { time: 0.42, damp: 0.86 },
  /** a list back from past its end */
  settle: { time: 0.42, damp: 1 },
  /** something that lands with a little life */
  lively: { time: 0.4, damp: 0.68 },
} as const satisfies Record<string, Feel>;

export class Spring {
  v = 0;
  to: number;
  private w = 0;
  private z = 1;
  /** near enough to `to` to stop, in the value's own unit */
  constructor(public x: number, feel: Feel = FEEL.slide, private readonly eps = 0.001) {
    this.to = x;
    this.feel(feel);
  }

  feel(f: Feel): this {
    this.w = (2 * Math.PI) / f.time;
    this.z = Math.min(1, f.damp);
    return this;
  }

  /** there, and still */
  get still(): boolean { return this.x === this.to && this.v === 0; }

  /** Go there now. */
  set(x: number): void { this.x = this.to = x; this.v = 0; }

  /** On by `t` seconds; true while it's still moving. */
  step(t: number): boolean {
    if (this.still) return false;
    if (t > 0) {
      const { w, z } = this, d = this.x - this.to;
      if (z >= 1) {
        const b = this.v + w * d, e = Math.exp(-w * t);
        this.x = this.to + (d + b * t) * e;
        this.v = (this.v - w * b * t) * e;
      } else {
        const wd = w * Math.sqrt(1 - z * z), b = (this.v + z * w * d) / wd, e = Math.exp(-z * w * t), c = Math.cos(wd * t), s = Math.sin(wd * t);
        this.x = this.to + e * (d * c + b * s);
        this.v = e * ((b * wd - z * w * d) * c - (d * wd + z * w * b) * s);
      }
    }
    if (Math.abs(this.x - this.to) < this.eps && Math.abs(this.v) < this.eps * 20) { this.set(this.to); return false; }
    return true;
  }
}

/** how fast a thrown list slows, per second (its speed after t is e^-kt of what it was) */
const DRAG = 2.0;
/** how far a list can be pulled past its end: the share of the view it tends to */
const GIVE = 0.55;

/** How far it shows it's gone for a finger `past` the end, in a view `size` long: less and less. */
export function rubber(past: number, size: number): number {
  const a = Math.abs(past);
  return Math.sign(past) * ((a * GIVE * size) / (size + GIVE * a));
}
/** the other way round: how far the finger's gone for what shows */
export function unrubber(shown: number, size: number): number {
  const a = Math.min(Math.abs(shown), size * 0.9);
  return Math.sign(shown) * ((a * size) / (GIVE * (size - a)));
}

/**
 * Where a scrolled thing is. A finger holds it one to one (`grab`, `drag`), throws it (`release`),
 * a wheel or the controller's highlight sends it somewhere (`glide`), the right stick drives it
 * (`drive`). Past an end it gives like rubber and comes back. With `page` it stops only at whole pages.
 */
export class Scroller {
  x = 0;
  v = 0;
  min = 0;
  max = 0;
  /** the length of what's seen (how far the rubber gives) */
  size = 1;
  /** stop only at multiples of this (0: anywhere) */
  page = 0;
  private how: "still" | "held" | "thrown" | "spring" | "driven" = "still";
  private readonly s = new Spring(0, FEEL.settle, 0.05);
  private want = 0;
  private grabbed = 0;

  get moving(): boolean { return this.how !== "still" && this.how !== "held"; }
  get held(): boolean { return this.how === "held"; }
  /** where it's going to come to rest, as far as is known */
  get goal(): number { return this.how === "spring" ? this.s.to : this.how === "thrown" ? this.fit(this.x + this.v / DRAG) : this.x; }

  fit(x: number): number { return Math.max(this.min, Math.min(this.max, x)); }

  /** Other ends (its contents changed): at rest it stays within them. */
  ends(min: number, max: number, size: number): void {
    if (min === this.min && max === this.max && size === this.size) return;
    this.min = min; this.max = Math.max(min, max); this.size = size;
    if (this.how === "still") this.x = this.fit(this.x);
    else if (this.how === "spring") this.s.to = this.fit(this.s.to);
  }

  jump(x: number): void { this.x = this.fit(x); this.v = 0; this.how = "still"; }

  /** The finger's down on it: it stops where it is. */
  grab(): void {
    const past = this.x - this.fit(this.x);
    this.grabbed = this.fit(this.x) + (past ? unrubber(past, this.size) : 0);
    this.how = "held"; this.v = 0;
  }
  /** The finger's moved `d` since the last time (the way the contents go: down the list is +). */
  drag(d: number): void {
    if (this.how !== "held") this.grab();
    this.grabbed += d;
    const f = this.fit(this.grabbed);
    this.x = f + rubber(this.grabbed - f, this.size);
  }
  /** Let go at `v` a second. */
  release(v: number): void {
    this.v = v;
    if (this.page) {
      // one page on for a flick, else the nearest
      const at = this.x / this.page, near = Math.round(at);
      const to = Math.abs(v) > 0.35 * this.page ? (v > 0 ? Math.floor(at) + 1 : Math.ceil(at) - 1) : near;
      this.spring(this.fit(to * this.page), v, FEEL.slide);
    } else if (this.x < this.min || this.x > this.max) this.spring(this.fit(this.x), v, FEEL.settle);
    else if (Math.abs(v) < 12) { this.v = 0; this.how = "still"; }
    else this.how = "thrown";
  }
  /** Go there smoothly from wherever it is, whatever it was doing. */
  glide(x: number, feel: Feel = FEEL.slide): void { this.spring(this.fit(x), this.how === "held" ? 0 : this.v, feel); }
  /** Driven at `v` a second (the right stick): it speeds up and slows down to that; 0 lets it run out. */
  drive(v: number): void {
    if (v === 0) { if (this.how === "driven") this.release(this.v); return; }
    this.want = v;
    this.how = "driven";
  }

  private spring(to: number, v: number, feel: Feel): void {
    this.s.feel(feel);
    this.s.x = this.x; this.s.v = v; this.s.to = to;
    this.v = v;
    this.how = "spring";
  }

  /** On by `t` seconds; true while it moves. */
  step(t: number): boolean {
    if (this.how === "still" || this.how === "held") return false;
    if (t <= 0) return true;
    if (this.how === "driven") {
      const k = 9, e = Math.exp(-k * t), x0 = this.x;
      this.x += this.want * t + ((this.v - this.want) * (1 - e)) / k;
      this.v = this.want + (this.v - this.want) * e;
      const f = this.fit(this.x);
      if (f !== this.x) { this.x = f; if (f === x0) this.v = 0; }
      return true;
    }
    if (this.how === "thrown") {
      const go = (s: number) => { const e = Math.exp(-DRAG * s); this.x += (this.v * (1 - e)) / DRAG; this.v *= e; };
      const end = this.v > 0 ? this.max : this.min, left = 1 - (DRAG * (end - this.x)) / this.v;
      const hit = left > 0 ? -Math.log(left) / DRAG : Infinity;
      if (hit <= t) {
        // over the end: from there on it's the end's spring
        go(hit);
        this.x = end;
        this.spring(end, this.v, FEEL.settle);
        return this.step(t - hit) || true;
      }
      go(t);
      if (Math.abs(this.v) < 6) { this.v = 0; this.how = "still"; }
      return true;
    }
    const on = this.s.step(t);
    this.x = this.s.x; this.v = this.s.v;
    if (!on) { this.v = 0; this.how = "still"; }
    return true;
  }
}

/** How fast a finger's going as it lifts: from its last few moves, by when they happened (not by frames). */
export class Pace {
  private readonly t = new Float64Array(16);
  private readonly p = new Float64Array(16);
  private n = 0;
  start(p: number, t: number): void { this.n = 0; this.add(p, t); }
  add(p: number, t: number): void { const i = this.n++ % 16; this.p[i] = p; this.t[i] = t; }
  /** units a second over the last tenth of a second, at time `now` (s); a finger that stopped first counts as still */
  at(now: number): number {
    const n = Math.min(this.n, 16);
    if (n < 2) return 0;
    const last = (this.n - 1) % 16;
    if (now - this.t[last]! > 0.09) return 0;
    let first = last;
    for (let i = 1; i < n; i++) { const j = (this.n - 1 - i) % 16; if (now - this.t[j]! > 0.1) break; first = j; }
    const dt = this.t[last]! - this.t[first]!;
    return dt > 0.004 ? (this.p[last]! - this.p[first]!) / dt : 0;
  }
}

/**
 * The map's ground (the sea, the land, the roads, the borders), kept as pictures. Painting it is the
 * one slow part of drawing the map, so it's painted a margin wider than the view and stamped from
 * then on; and while the view's moving, the next picture is painted a few milliseconds a frame,
 * ahead of where the view's going (a glide's or a zoom's end, or a little way along the stick's
 * push), and takes over once it's whole. Until then what there is is slid or stretched, over a small
 * picture of the whole map where it doesn't reach: a move never waits for the paint. The first
 * picture after the map's opened is only as big as the view, so it comes up at once; the wider one
 * and the whole map's are painted once it's up.
 */
import type { MapView } from "./MapScreen";

/** how far a picture reaches past the view on every side (CSS pixels), and the most pixels it may hold */
const MARGIN = 160, MOST = 12e6;

/** a picture of the ground, and the view it was painted for (`m`: how far past the screen it reaches; `on`: the screen's own density) */
interface Kept extends MapView { canvas: HTMLCanvasElement; m: number; on: number }

/** where the view's bound while it moves; `fixed`: it ends exactly there (a glide's end, or at rest) */
export interface Bound { cx: number; cz: number; scale: number; fixed: boolean }

export class MapGround {
  /** the newest first: two at the most (a glide leaves one and comes to the other) */
  private kept: Kept[] = [];
  private next: { pic: Kept; steps: Iterator<unknown> } | null = null;
  /** the whole map, small */
  private whole: Kept | null = null;
  private wholeSteps: Iterator<unknown> | null = null;
  /** the last draw had to make do: a picture stretched, or one that didn't reach */
  loose = false;

  /** `paint`: draws the ground of a view into a canvas, giving way between its parts; `all`: the whole map's square, as a view */
  constructor(private readonly paint: (g: CanvasRenderingContext2D, v: MapView) => Iterable<unknown>, private readonly all: MapView, private readonly sea: string) {}

  /** a picture's still being painted: it wants more frames */
  get busy(): boolean { return this.next !== null || (this.kept.length > 0 && !this.wholeDone); }
  private wholeDone = false;

  /** paint on for some `ms`; true when a picture's come ready */
  work(ms = 4): boolean {
    const n = this.next, t = Date.now();
    if (!n) {
      // (nothing nearer to paint: on with the whole map's)
      if (this.wholeDone || !this.kept.length) return false;
      if (!this.whole) {
        const canvas = document.createElement("canvas");
        canvas.width = this.all.W; canvas.height = this.all.H;
        this.whole = { ...this.all, canvas, m: 0, on: 1 };
        this.wholeSteps = this.paint(canvas.getContext("2d")!, this.whole)[Symbol.iterator]();
      }
      do if (this.wholeSteps!.next().done) { this.wholeDone = true; this.wholeSteps = null; return true; } while (Date.now() - t < ms);
      return false;
    }
    do {
      if (!n.steps.next().done) continue;
      this.next = null;
      this.kept = [n.pic, ...this.kept.slice(0, 1)];
      return true;
    } while (Date.now() - t < ms);
    return false;
  }

  /** the map's shut: its big pictures go (emptied: a phone is slow to give a canvas' memory back) */
  drop(): void {
    for (const k of this.next ? [...this.kept, this.next.pic] : this.kept) k.canvas.width = k.canvas.height = 0;
    this.kept = [];
    this.next = null;
  }

  /** The ground of a view `v` into `g`. `to`: the view's moving, and bound there; without it (at rest) it's painted sharp before this returns. */
  draw(g: CanvasRenderingContext2D, v: MapView, to: Bound | null): void {
    // (the screen turned, or the picture's box changed: those of the old size are no use)
    if (this.kept.some(k => k.W !== v.W + 2 * k.m || k.H !== v.H + 2 * k.m || k.on !== v.dpr)) this.drop();
    const fit = (k: MapView, at: { cx: number; cz: number; scale: number }) => {
      const rx = (k.W * k.scale - v.W * at.scale) / 2 + 0.5 * at.scale, ry = (k.H * k.scale - v.H * at.scale) / 2 + 0.5 * at.scale;
      return Math.abs(k.cx - at.cx) <= rx && Math.abs(k.cz - at.cz) <= ry;
    };
    const off = (k: MapView, scale: number) => Math.abs(Math.log(k.scale / scale));
    const start = (at: { cx: number; cz: number; scale: number }, m = MARGIN) => {
      const W = v.W + 2 * m, H = v.H + 2 * m;
      // (a very big screen's is kept a little coarser than the screen)
      const dpr = Math.min(v.dpr, Math.sqrt(MOST / (W * H)));
      // (the older picture's canvas is painted over; an unfinished one's is taken back)
      const canvas = this.next?.pic.canvas ?? (this.kept.length > 1 ? this.kept.pop()!.canvas : document.createElement("canvas"));
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      const pic: Kept = { canvas, cx: at.cx, cz: at.cz, scale: at.scale, W, H, dpr, m, on: v.dpr };
      this.next = { pic, steps: this.paint(canvas.getContext("2d")!, pic)[Symbol.iterator]() };
    };
    if (!to || !this.kept.length) {
      if (!this.kept.some(k => fit(k, v) && off(k, v.scale) < 1e-6)) {
        const first = !this.kept.length;
        // (one half painted that will do is finished; else one's painted, on opening only as big as the view)
        if (!this.next || !fit(this.next.pic, v) || off(this.next.pic, v.scale) >= 1e-6) start(v, first ? 0 : MARGIN);
        this.work(Infinity);
        // (the wider one next, a little a frame: the view can be moved)
        if (first && this.kept[0]!.m < MARGIN) start(v);
      }
    } else {
      // (moving on, one a little off in scale will do; where it stops it must be exact)
      if (this.next && to.fixed && (!fit(this.next.pic, to) || off(this.next.pic, to.scale) > 0.4)) start(to);
      if (!this.next && !this.kept.some(k => fit(k, to) && off(k, to.scale) < (to.fixed ? 1e-6 : 0.12))) start(to);
    }
    const stamp = (k: Kept) => {
      const r = k.scale / v.scale, x = v.W / 2 + (k.cx - v.cx) / v.scale - k.W * r / 2, y = v.H / 2 + (k.cz - v.cz) / v.scale - k.H * r / 2;
      // (at its own size it's set on the screen's pixels: slid, it stays sharp)
      if (Math.abs(r - 1) < 1e-6) g.drawImage(k.canvas, Math.round(x * v.dpr) / v.dpr, Math.round(y * v.dpr) / v.dpr, k.W, k.H);
      else g.drawImage(k.canvas, x, y, k.W * r, k.H * r);
    };
    const near = [...this.kept].sort((a, b) => off(a, v.scale) - off(b, v.scale)), over = near.find(k => fit(k, v));
    this.loose = !over || off(over, v.scale) > 1e-6;
    if (over) return stamp(over);
    g.fillStyle = this.sea;
    g.fillRect(0, 0, v.W, v.H);
    if (this.whole && this.wholeDone) stamp(this.whole);
    for (const k of near.reverse()) stamp(k);
  }
}

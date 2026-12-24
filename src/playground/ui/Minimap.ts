import type { Road } from "../../world/traffic/roads";
import { RouteFinder } from "./route";

/**
 * A small round map in the bottom left corner, see-through grey like the other controls: the roads
 * round you, you in the middle (pointing the way you face, the map turning with you), north marked
 * on the rim, and, once you've picked somewhere to go on the big map, the way there along the roads
 * and the spot itself (on the rim, with how far it is, while it's off the map).
 *
 * It moves on every frame the screen shows. What's round you is drawn north up on a sheet half as big
 * again as the map, and each frame only lays that sheet under the rim, slid and turned to where you are
 * now: one picture, a fraction of drawing the roads again. The sheet's drawn afresh when you're near its
 * edge, when the map's reach has changed, or when there's something new to put on it.
 */

export interface Destination { x: number; z: number; name: string }

const TAU = Math.PI * 2;
/** the sheet reaches this many times as far as the map does; it's drawn this much finer than it's shown; and again once the scale's this far off */
const SHEET = 1.5, FINER = 1.12, OFF = 0.14;
/** what comes in round you (buildings, streets) is looked for this often, s */
const FRESH = 1;

export class Minimap {
  readonly el: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly route: RouteFinder;
  private readonly near = new Set<number>();
  /** the roads' lines as the canvas takes them, each made the first time it's near */
  private readonly paths = new WeakMap<Road, Path2D>();
  private dest: Destination | null = null;
  private way: { pts: [number, number][]; length: number; startRoad: number } | null = null;
  private rewait = 0;
  private age = 0;
  /** what the map last showed: where, which way, how far it reached; how long since its size was asked for, and that */
  private readonly drawn = { x: NaN, z: NaN, heading: 0, reach: 0, age: 0, W: 0 };
  /** the sheet: where its middle is, its pixels a metre, how far it reaches, how old it is */
  private readonly sheet = { cv: document.createElement("canvas"), x: NaN, z: NaN, s: 0, reach: 0, age: 0 };
  /** how often the sheet's been drawn, and the map (for tests, a readout) */
  readonly count = { sheets: 0, frames: 0 };
  /** how far the map reaches from you, m (more the faster you go) */
  private reach = 180;
  /** said when you get there */
  onArrive: ((d: Destination) => void) | null = null;
  /** drawn under the roads, in world metres (the map's turned and scaled already): what's round (x, z) within `reach` */
  underlay: ((g: CanvasRenderingContext2D, x: number, z: number, reach: number) => void) | null = null;
  /** drawn over the roads and the way, the same way (`s`: pixels a metre) */
  overlay: ((g: CanvasRenderingContext2D, x: number, z: number, reach: number, s: number) => void) | null = null;

  constructor(parent: HTMLElement, roads: Road[]) {
    this.el = document.createElement("div");
    this.el.className = "minimap";
    this.canvas = document.createElement("canvas");
    this.el.appendChild(this.canvas);
    parent.appendChild(this.el);
    this.route = new RouteFinder(roads);
  }

  get destination(): Destination | null { return this.dest; }

  /** Somewhere to go (null: nowhere). */
  setDestination(d: Destination | null): void {
    this.dest = d;
    this.way = null;
    this.rewait = 0;
    this.drawn.x = this.sheet.x = NaN;
    this.el.classList.toggle("going", !!d);
  }

  /**
   * The way to where you're going from (x, z), found afresh (null: nowhere to go, or no roads
   * join): the big map draws it too, and the mini map carries on with it.
   */
  wayFrom(x: number, z: number): { pts: [number, number][]; length: number } | null {
    if (!this.dest) return null;
    this.way = this.route.find(x, z, this.dest.x, this.dest.z);
    this.age = 0;
    this.sheet.x = NaN;
    return this.way;
  }

  /** Each frame: where you are, which way you face (0 = +z, as the player's heading), how fast. */
  update(dt: number, x: number, z: number, heading: number, speed: number, shown = true): void {
    const display = shown ? "" : "none";
    if (this.el.style.display !== display) this.el.style.display = display;
    if (!shown) return;
    // (zooming out as you speed up, slowly)
    const want = 180 + Math.min(420, speed * 9);
    this.reach += (want - this.reach) * Math.min(1, dt * 1.5);
    const d = this.dest;
    if (d) {
      if (Math.hypot(d.x - x, d.z - z) < 14) {
        this.setDestination(null);
        this.onArrive?.(d);
      } else {
        // (the way: looked at once a second, found again whenever you've left the road it starts
        // on, and every eight seconds anyway)
        this.rewait -= dt;
        this.age += dt;
        if (!this.way || this.rewait <= 0) {
          this.rewait = 1;
          const on = this.route.nearest(x, z, 400);
          if (!this.way || !on || on.road !== this.way.startRoad || this.age > 8) {
            this.way = this.route.find(x, z, d.x, d.z);
            this.age = 0;
            this.sheet.x = NaN;
          }
        }
      }
    }
    const was = this.drawn, sheet = this.sheet;
    was.age += dt; sheet.age += dt;
    // (its size on the page, asked for once a second: asking has the browser lay the page out there and then)
    if (was.age >= 1 || !was.W) { was.W = this.canvas.clientWidth || 200; was.age = 0; }
    // (not at all while it would look just the same)
    const s = was.W / 2 / this.reach, turned = Math.abs(Math.atan2(Math.sin(heading - was.heading), Math.cos(heading - was.heading)));
    if (Math.hypot(x - was.x, z - was.z) * s < 0.012 && turned < 0.0002 && Math.abs(this.reach / was.reach - 1) < 0.0008 && sheet.age < FRESH && sheet.x === sheet.x) return;
    was.x = x; was.z = z; was.heading = heading; was.reach = this.reach;
    this.draw(x, z, heading);
  }

  /** The sheet, afresh: what's round (px, pz), north up, for a map of `s` pixels a metre at `dpr`. */
  private drawSheet(px: number, pz: number, s: number, dpr: number): void {
    const sh = this.sheet, cv = sh.cv, reach = this.reach * SHEET, k = s * FINER, N = Math.ceil(reach * k * dpr * 2);
    if (cv.width !== N) cv.width = cv.height = N;
    sh.x = px; sh.z = pz; sh.s = s; sh.reach = reach; sh.age = 0;
    this.count.sheets++;
    const g = cv.getContext("2d")!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, N, N);
    g.setTransform(k * dpr, 0, 0, k * dpr, N / 2 - px * k * dpr, N / 2 - pz * k * dpr);
    g.lineCap = g.lineJoin = "round";
    this.underlay?.(g, px, pz, reach);
    const roads = this.route.roads;
    this.route.roadsNear(px, pz, reach, this.near);
    // (side streets fainter and thinner than the main roads and highways)
    for (const pass of [0, 1]) {
      for (const i of this.near) {
        const r = roads[i]!, big = r.kind === "highway" || r.kind === "main";
        if ((pass === 1) !== big) continue;
        g.strokeStyle = big ? "rgba(255,255,255,0.62)" : "rgba(255,255,255,0.38)";
        g.lineWidth = Math.max(big ? 3.6 : 2.2, r.width * s * 0.8) / s;
        let p = this.paths.get(r);
        if (!p) { this.paths.set(r, p = new Path2D()); for (let k = 0; k < r.pts.length; k++) if (k) p.lineTo(r.pts[k]![0], r.pts[k]![1]); else p.moveTo(r.pts[k]![0], r.pts[k]![1]); }
        g.stroke(p);
      }
    }
    // the way to where you're going
    if (this.dest && this.way) {
      g.strokeStyle = "rgba(255,214,120,0.95)";
      g.lineWidth = 4 / s;
      g.beginPath();
      this.way.pts.forEach(([x, z], k) => (k ? g.lineTo(x, z) : g.moveTo(x, z)));
      g.stroke();
    }
    this.overlay?.(g, px, pz, reach, s);
  }

  private draw(px: number, pz: number, heading: number): void {
    const cv = this.canvas, dpr = Math.min(3, window.devicePixelRatio || 1);
    const W = this.drawn.W, sh = this.sheet;
    if (cv.width !== Math.round(W * dpr)) { cv.width = cv.height = Math.round(W * dpr); sh.x = NaN; }
    const g = cv.getContext("2d")!, R = W / 2, s = (R - 4) / this.reach;
    // (near the sheet's edge, or its scale's off, or there may be something new to see: another)
    if (!(Math.hypot(px - sh.x, pz - sh.z) < sh.reach - this.reach * 1.06) || Math.abs(s / sh.s - 1) > OFF || sh.age >= FRESH) this.drawSheet(px, pz, s, dpr);
    this.count.frames++;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath(); g.arc(R, R, R - 1, 0, TAU); g.clip();
    // the sheet, turned so the way you face is up
    const turn = heading - Math.PI;
    g.translate(R, R);
    g.rotate(turn);
    g.scale(s, s);
    g.imageSmoothingEnabled = true;
    const half = sh.cv.width / (sh.s * FINER * dpr) / 2;
    g.drawImage(sh.cv, sh.x - half - px, sh.z - half - pz, half * 2, half * 2);
    g.restore();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const d = this.dest;
    // where you're going: on the map, or on its rim pointing to it with how far
    if (d) {
      const dx = d.x - px, dz = d.z - pz, c = Math.cos(turn), sn = Math.sin(turn);
      const sx = (dx * c - dz * sn) * s, sy = (dx * sn + dz * c) * s, r = Math.hypot(sx, sy), lim = R - 11;
      const k = r > lim ? lim / r : 1;
      const mx = R + sx * k, my = R + sy * k;
      g.fillStyle = "rgba(255,214,120,1)"; g.strokeStyle = "rgba(30,30,30,0.6)"; g.lineWidth = 1.5;
      g.beginPath(); g.arc(mx, my, 5, 0, TAU); g.fill(); g.stroke();
      const far = Math.hypot(dx, dz);
      g.font = "600 12px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      const txt = far >= 1000 ? `${(far / 1000).toFixed(1)} km` : `${Math.round(far / 10) * 10} m`;
      g.lineWidth = 3; g.strokeStyle = "rgba(20,20,20,0.55)"; g.strokeText(txt, R, W - 15);
      g.fillStyle = "rgba(255,255,255,0.92)"; g.fillText(txt, R, W - 15);
    }
    // north, on the rim
    const nx = R + Math.sin(turn) * (R - 11), ny = R - Math.cos(turn) * (R - 11);
    g.font = "700 12px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.lineWidth = 3; g.strokeStyle = "rgba(20,20,20,0.5)"; g.strokeText("N", nx, ny);
    g.fillStyle = "rgba(255,255,255,0.9)"; g.fillText("N", nx, ny);
    // you
    g.translate(R, R);
    g.fillStyle = "rgba(255,255,255,0.95)"; g.strokeStyle = "rgba(30,30,30,0.6)"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -10); g.lineTo(7.5, 7.5); g.lineTo(0, 3.8); g.lineTo(-7.5, 7.5); g.closePath(); g.fill(); g.stroke();
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
}

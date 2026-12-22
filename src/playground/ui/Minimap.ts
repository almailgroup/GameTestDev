import type { Road } from "../../world/traffic/roads";
import { RouteFinder } from "./route";

/**
 * A small round map in the top-left corner, see-through grey like the other controls: the roads
 * round you, you in the middle (pointing the way you face, the map turning with you), north marked
 * on the rim, and, once you've picked somewhere to go on the big map, the way there along the roads
 * and the spot itself (on the rim, with how far it is, while it's off the map).
 */

export interface Destination { x: number; z: number; name: string }

const TAU = Math.PI * 2;

export class Minimap {
  readonly el: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly route: RouteFinder;
  private readonly near = new Set<number>();
  private dest: Destination | null = null;
  private way: { pts: [number, number][]; length: number; startRoad: number } | null = null;
  private wait = 0;
  private rewait = 0;
  private age = 0;
  /** what the map last showed: where, which way, how far it reached, and how long ago that was */
  private readonly drawn = { x: NaN, z: NaN, heading: 0, reach: 0, age: 0, W: 0 };
  /** how far the map reaches from you, m (more the faster you go) */
  private reach = 180;
  /** said when you get there */
  onArrive: ((d: Destination) => void) | null = null;
  /** drawn under the roads, in world metres (the map's turned and scaled already): what's round (x, z) within `reach` */
  underlay: ((g: CanvasRenderingContext2D, x: number, z: number, reach: number) => void) | null = null;
  /** drawn over the roads and the course, the same way (`s`: pixels a metre) */
  overlay: ((g: CanvasRenderingContext2D, x: number, z: number, reach: number, s: number) => void) | null = null;
  /** a driving challenge's course: its line, its gates and the next one to take */
  private course: { path: [number, number][]; gates: [number, number][]; next: number } | null = null;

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
    this.drawn.x = NaN;
    this.el.classList.toggle("going", !!d);
  }

  /** A driving challenge's course to show (null: none): its line, its gates, the next gate. */
  setCourse(c: { path: [number, number][]; gates: [number, number][]; next: number } | null): void {
    this.course = c;
    this.drawn.x = NaN;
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
          }
        }
      }
    }
    // (drawn some twenty times a second: it needn't be every frame)
    this.wait -= dt;
    this.drawn.age += dt;
    if (this.wait > 0) return;
    this.wait = 0.05;
    // (nor at all while it would look the same: only once a second, for what's come in round you since)
    const was = this.drawn, s = (was.W || 140) / 2 / this.reach, turned = Math.abs(Math.atan2(Math.sin(heading - was.heading), Math.cos(heading - was.heading)));
    if (Math.hypot(x - was.x, z - was.z) * s < 0.2 && turned < 0.004 && Math.abs(this.reach / was.reach - 1) < 0.003 && was.age < 1) return;
    was.x = x; was.z = z; was.heading = heading; was.reach = this.reach;
    // (its size on the page, asked for once a second too: asking has the browser lay the page out there and then)
    if (was.age >= 1 || !was.W) was.W = this.canvas.clientWidth || 140;
    if (was.age >= 1) was.age = 0;
    this.draw(x, z, heading);
  }

  private draw(px: number, pz: number, heading: number): void {
    const cv = this.canvas, dpr = Math.min(3, window.devicePixelRatio || 1);
    const W = this.drawn.W;
    if (cv.width !== Math.round(W * dpr)) { cv.width = cv.height = Math.round(W * dpr); }
    const g = cv.getContext("2d")!, R = W / 2, s = (R - 4) / this.reach;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath(); g.arc(R, R, R - 1, 0, TAU); g.clip();
    // the world, turned so the way you face is up
    const turn = heading - Math.PI;
    g.translate(R, R);
    g.rotate(turn);
    g.scale(s, s);
    g.translate(-px, -pz);
    g.lineCap = g.lineJoin = "round";
    this.underlay?.(g, px, pz, this.reach * 1.5);
    const roads = this.route.roads;
    this.route.roadsNear(px, pz, this.reach * 1.5, this.near);
    // (side streets fainter and thinner than the main roads and highways)
    for (const pass of [0, 1]) {
      for (const i of this.near) {
        const r = roads[i]!, big = r.kind === "highway" || r.kind === "main";
        if ((pass === 1) !== big) continue;
        g.strokeStyle = big ? "rgba(255,255,255,0.62)" : "rgba(255,255,255,0.38)";
        g.lineWidth = Math.max(big ? 3.2 : 2, r.width * s * 0.8) / s;
        g.beginPath();
        r.pts.forEach(([x, z], k) => (k ? g.lineTo(x, z) : g.moveTo(x, z)));
        g.stroke();
      }
    }
    // the way to where you're going
    const d = this.dest;
    if (d && this.way) {
      g.strokeStyle = "rgba(255,214,120,0.95)";
      g.lineWidth = 3.4 / s;
      g.beginPath();
      this.way.pts.forEach(([x, z], k) => (k ? g.lineTo(x, z) : g.moveTo(x, z)));
      g.stroke();
    }
    // a challenge's course, and its gates still to take
    const c = this.course;
    if (c) {
      g.strokeStyle = "rgba(63,224,255,0.75)";
      g.lineWidth = 3 / s;
      g.beginPath();
      c.path.forEach(([x, z], k) => (k ? g.lineTo(x, z) : g.moveTo(x, z)));
      g.stroke();
      for (let k = c.next; k < c.gates.length; k++) {
        const [x, z] = c.gates[k]!;
        g.fillStyle = k === c.next ? "rgba(63,224,255,1)" : "rgba(63,224,255,0.55)";
        g.beginPath(); g.arc(x, z, (k === c.next ? 5 : 3) / s, 0, TAU); g.fill();
      }
    }
    this.overlay?.(g, px, pz, this.reach * 1.5, s);
    g.restore();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // (the next gate, on the rim while it's off the map)
    const ng = c?.gates[c.next];
    if (ng) {
      const dx = ng[0] - px, dz = ng[1] - pz, cs = Math.cos(turn), sn = Math.sin(turn);
      const sx = (dx * cs - dz * sn) * s, sy = (dx * sn + dz * cs) * s, r = Math.hypot(sx, sy), lim = R - 9;
      if (r > lim) {
        g.fillStyle = "rgba(63,224,255,1)"; g.strokeStyle = "rgba(30,30,30,0.6)"; g.lineWidth = 1.5;
        g.beginPath(); g.arc(R + sx * lim / r, R + sy * lim / r, 5, 0, TAU); g.fill(); g.stroke();
      }
    }
    // where you're going: on the map, or on its rim pointing to it with how far
    if (d) {
      const dx = d.x - px, dz = d.z - pz, c = Math.cos(turn), sn = Math.sin(turn);
      const sx = (dx * c - dz * sn) * s, sy = (dx * sn + dz * c) * s, r = Math.hypot(sx, sy), lim = R - 9;
      const k = r > lim ? lim / r : 1;
      const mx = R + sx * k, my = R + sy * k;
      g.fillStyle = "rgba(255,214,120,1)"; g.strokeStyle = "rgba(30,30,30,0.6)"; g.lineWidth = 1.5;
      g.beginPath(); g.arc(mx, my, 5, 0, TAU); g.fill(); g.stroke();
      const far = Math.hypot(dx, dz);
      g.font = "600 10px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      const txt = far >= 1000 ? `${(far / 1000).toFixed(1)} km` : `${Math.round(far / 10) * 10} m`;
      g.lineWidth = 3; g.strokeStyle = "rgba(20,20,20,0.55)"; g.strokeText(txt, R, W - 13);
      g.fillStyle = "rgba(255,255,255,0.92)"; g.fillText(txt, R, W - 13);
    }
    // north, on the rim
    const nx = R + Math.sin(turn) * (R - 9), ny = R - Math.cos(turn) * (R - 9);
    g.font = "700 10px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.lineWidth = 3; g.strokeStyle = "rgba(20,20,20,0.5)"; g.strokeText("N", nx, ny);
    g.fillStyle = "rgba(255,255,255,0.9)"; g.fillText("N", nx, ny);
    // you
    g.translate(R, R);
    g.fillStyle = "rgba(255,255,255,0.95)"; g.strokeStyle = "rgba(30,30,30,0.6)"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -8); g.lineTo(6, 6); g.lineTo(0, 3); g.lineTo(-6, 6); g.closePath(); g.fill(); g.stroke();
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
}

import * as THREE from "three";
import { Kit, rng, type KitSolid } from "../../kit/Kit";
import { Clearance, limitSign, speedLimit, type RoadSignId } from "../../kit/roadSigns";
import * as props from "../../kit/lib/props";
import * as homes from "../../kit/lib/homes";
import * as shops from "../../kit/lib/commerce";
import * as industry from "../../kit/lib/industry";
import * as marks from "../../kit/lib/landmarks";
import { companyHouse, type Sink } from "../../kit/lib/heritage";
import { parked, VEHICLES } from "../../traffic/vehicles";
import type { Road } from "../../traffic/roads";
import { RoadGrid } from "../../traffic/roadnet";
import { STOP_LINE, type SignalHead, type SignalPoint } from "../../traffic/signals";
import type { PhysicsWorld } from "../../../engine/physics/PhysicsWorld";
import type { Hangout } from "../metro/hangouts";
import { Drape } from "./Drape";
import { at as along, curve, nearest, type Plan, type TownPlan, type Way } from "./plan";
import type { P2 } from "./layout";

const ASPHALT = "#47474a", ASPHALT_OLD = "#55534f", WHITE = "#e9e7df", YELLOW = "#e0b526", SHOULDER = "#c2ab80", GRAVEL = "#b9a27a",
  PAVING = "#c9c1b0", TRACK = "#bba37a", RUT = "#a28b65", MEDIAN = "#3a3a3c";
/** the drape's layers, lowest first (the higher shows where two overlap) */
const L_SAND = 0, L_TRACK = 1, L_STREET = 2, L_ROAD = 3, L_JUNCTION = 4, L_PAINT = 5, L_KERB = 6, L_PAVE = 7, L_MEDIAN = 8;
/** the sandy verge either side of a town's side street, m */
const VERGE = 2.5;
const lens = (pts: P2[]): number[] => { const o = [0]; for (let i = 1; i < pts.length; i++) o.push(o[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1])); return o; };
const toArabic = (n: number) => String(n).replace(/\d/g, d => "٠١٢٣٤٥٦٧٨٩"[Number(d)]!);

/** a rectangle of ground something stands on: centre, turn (its +z faces the road), size */
interface Lot { x: number; z: number; yaw: number; w: number; d: number }
/** a town's own street, before it's laid */
interface Street { pts: P2[]; half: number; name: string; ends: [boolean, boolean]; /** a town's back street: its row out from the main road, and the side */ tier?: number; side?: number; town?: number }

/** a place to teleport to at a site: its name, where in the site's own frame, and which way to face (from the site's heading) */
export interface SiteSpot { name: string; lx: number; lz: number; turn: number }
/**
 * Something put down where it really is, or as near as it fits, before the towns grow round it
 * (see heritage): its lot, where to try (best first; a turn of null faces the nearest road), and
 * what to build there (its frame's ground at height `y`). `force`: put down as given (an island).
 */
export interface CountrySite {
  name: string; w: number; d: number;
  at: () => Iterable<{ x: number; z: number; yaw: number | null }>;
  force?: boolean;
  /** the lowest its frame's ground may be (a quay on the shore stands above the sea, whatever's under it) */
  floor?: number;
  spot?: SiteSpot;
  build(k: Kit, out: Sink, y: number): void;
}

/** from one back street to the next: two villa plots, back to back */
const BLOCK = 80;

/**
 * Kuwait outside the city: the highways out of it to the borders, the roads between the towns,
 * the towns along them, the causeway over the bay, the border posts, and the tracks out to the
 * camps, pens and oil fields. Built from a `Plan`: its roads are laid over the ground as it rises
 * and falls, nothing stands on a road, and everything that's built stands on land.
 */
export class Country {
  readonly kit: Kit;
  readonly drape: Drape;
  /** every road, as traffic drives it (heights from the ground) */
  readonly roads: Road[] = [];
  readonly lamps: [number, number, number][] = [];
  readonly hangouts: Hangout[] = [];
  /** places worth going to (`y`: where one's built up off the ground, its height) */
  readonly spots: { name: string; x: number; z: number; heading: number; y?: number }[] = [];
  /** the junctions with lights, each light's pole, and the openings in the medians */
  readonly signals: SignalPoint[] = [];
  readonly signalHeads: SignalHead[] = [];
  readonly uturns: { x: number; z: number }[] = [];
  /** solids, if asked to keep them (for the layout checker) */
  readonly kept: KitSolid[] = [];
  /** the sloped skirts round the sites' banks and quays (see skirt): triangles, x, y, z for each corner, for the physics */
  readonly skirts: number[] = [];
  /** the sites put down (see CountrySite): each one's lot */
  readonly sites: { name: string; x: number; z: number; yaw: number; w: number; d: number; y?: number }[] = [];
  private readonly grid: RoadGrid;
  private readonly taken = new Map<string, Lot[]>();
  private readonly streets: Street[] = [];
  private readonly cars = VEHICLES.filter(v => ["suv", "pickup", "sedan", "van"].includes(v.name));
  /** the room the furniture takes beside the roads, and the road signs, put up last of all (see roadSign) */
  private readonly room = new Clearance();
  private readonly signing: (() => void)[] = [];
  /** every road-sign post: where it stands, the way its front faces, and its signs (front, then back) */
  readonly signPosts: { x: number; z: number; yaw: number; signs: RoadSignId[] }[] = [];

  constructor(scene: THREE.Scene, private readonly plan: Plan, private readonly ground: (x: number, z: number) => number,
    private readonly land: (x: number, z: number, margin: number) => boolean, world: PhysicsWorld, keep = false, sites: CountrySite[] = []) {
    const solids = new Map<string, KitSolid[]>();
    this.kit = new Kit("country", s => {
      if (keep) this.kept.push(s);
      const key = `${Math.floor(s.x / 192)},${Math.floor(s.z / 192)}`;
      (solids.get(key) ?? solids.set(key, []).get(key)!).push(s);
    });
    this.drape = new Drape("country-roads", ground, keep);
    // the roads as planned, then each town's own streets (where they fit)
    const planned: Road[] = plan.ways.map(w => this.asRoad(w.pts, w.half, w.lanes, w.kind, w.speed, w.en,
      // (a bridge's last point is where it comes down to the ground)
      w.ys?.map((y, i) => (i === w.ys!.length - 1 ? ground(w.pts[i]![0], w.pts[i]![1]) + 0.06 : y))));
    const first = new RoadGrid(planned);
    for (const t of plan.towns) this.townStreets(t, first);
    this.roads.push(...planned, ...this.streets.map(s => this.asRoad(s.pts, s.half, 1, "street", 7, s.name)));
    this.grid = new RoadGrid(this.roads);

    plan.ways.forEach((w, i) => {
      if (w.ys) this.bridge(w);
      else if (w.kind === "highway") this.highway(w, i);
      else if (w.kind === "track") this.track(w);
      else this.mainRoad(w, i);
    });
    this.streets.forEach((s, i) => this.street(s, plan.ways.length + i));
    this.junctions();
    for (const s of sites) this.site(s);
    for (const t of plan.towns) this.town(t);
    for (const b of plan.borders) this.borderPost(b);
    this.roadside();
    this.streets.forEach((s, i) => this.streetSigns(s, plan.ways.length + i));
    for (const f of this.signing) f();
    this.signing.length = 0;

    scene.add(this.kit.build());
    scene.add(this.drape.build());
    if (this.skirts.length) world.addMesh(this.skirts, { friction: 0.8 });
    for (const list of solids.values()) world.addBoxes(list.filter(b => b.w > 0.02 && b.d > 0.02 && b.y1 - b.y0 > 0.02).map(b => ({ size: { x: b.w, y: b.y1 - b.y0, z: b.d }, pos: { x: b.x, y: (b.y0 + b.y1) / 2, z: b.z }, yaw: b.yaw })), { friction: 0.8 });
  }

  update(eye: THREE.Vector3): void { this.kit.update(eye); this.drape.update(eye); }

  /**
   * Whether anything within `r` of (x, z) is on a road (or within `margin` of one), leaving out road
   * `except` (a site's own track, which runs from its gate: see trackTo).
   */
  onRoad(x: number, z: number, r = 0, margin = 1, except = -1): boolean {
    if (this.grid.on(x, z, margin, except) >= 0) return true;
    if (r <= 0) return false;
    for (const f of [0.5, 1]) for (let a = 0; a < 12; a++) {
      const t = a / 12 * Math.PI * 2;
      if (this.grid.on(x + Math.sin(t) * r * f, z + Math.cos(t) * r * f, margin, except) >= 0) return true;
    }
    return !!this.grid.nearest(x, z, r, except);
  }

  /** Whether anything within `r` of (x, z) is on a site's lot (see CountrySite). */
  onSite(x: number, z: number, r = 0): boolean {
    return this.sites.some(l => {
      const c = Math.cos(l.yaw), s = Math.sin(l.yaw), dx = x - l.x, dz = z - l.z;
      return Math.abs(dx * c - dz * s) < l.w / 2 + r + 2 && Math.abs(dx * s + dz * c) < l.d / 2 + r + 2;
    });
  }

  /** The road that is the track out to a desert site (by its name in Outskirts' SITES), or −1. */
  trackTo(site: string): number {
    return this.plan.ways.findIndex(w => w.id === `track ${site}`);
  }

  private asRoad(pts: P2[], half: number, lanes: number, kind: Road["kind"], speed: number, name: string, ys?: number[]): Road {
    return { pts, width: half * 2, lanes, oneWay: false, kind, speed, ys: ys ?? pts.map(([x, z]) => this.ground(x, z) + 0.06), name: name || undefined };
  }

  // ---- what's free to build on ---------------------------------------------------------------------

  private corners(l: Lot, grow = 0): P2[] {
    const c = Math.cos(l.yaw), s = Math.sin(l.yaw), out: P2[] = [];
    const hw = l.w / 2 + grow, hd = l.d / 2 + grow;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0], [0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
      const lx = a * hw, lz = b * hd;
      out.push([l.x + lx * c + lz * s, l.z - lx * s + lz * c]);
    }
    return out;
  }
  private inside(l: Lot, x: number, z: number): boolean {
    const c = Math.cos(l.yaw), s = Math.sin(l.yaw), dx = x - l.x, dz = z - l.z;
    return Math.abs(dx * c - dz * s) < l.w / 2 && Math.abs(dx * s + dz * c) < l.d / 2;
  }
  /** whether a lot is on land, off every road (by `margin`), and clear of everything already built */
  private free(l: Lot, margin = 1.5): boolean {
    const pts = this.corners(l, margin);
    for (const [x, z] of pts) if (!this.land(x, z, 6) || this.grid.on(x, z, Math.min(2, margin)) >= 0) return false;
    // (a big lot: look along its sides too)
    if (l.w > 30 || l.d > 30) for (const [x, z] of this.corners({ ...l, w: l.w * 0.5, d: l.d * 0.5 }, margin)) if (this.grid.on(x, z, Math.min(2, margin)) >= 0) return false;
    const cx = Math.floor(l.x / 100), cz = Math.floor(l.z / 100);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) for (const o of this.taken.get(`${i},${j}`) ?? []) {
      if (Math.hypot(o.x - l.x, o.z - l.z) > (Math.hypot(o.w, o.d) + Math.hypot(l.w, l.d)) / 2) continue;
      if (pts.some(([x, z]) => this.inside(o, x, z)) || this.corners(o).some(([x, z]) => this.inside(l, x, z))) return false;
    }
    return true;
  }
  private take(l: Lot): void {
    const key = `${Math.floor(l.x / 100)},${Math.floor(l.z / 100)}`;
    (this.taken.get(key) ?? this.taken.set(key, []).get(key)!).push(l);
  }
  /** build on a lot if it's free (and mark it taken) */
  private build(l: Lot, what: () => void, margin = 1.5): boolean {
    if (!this.free(l, margin)) return false;
    this.take(l);
    this.kit.place(l.x, this.ground(l.x, l.z), l.z, l.yaw, what);
    return true;
  }
  /** a thing at a point on the ground, facing (fx, fz) (local +z) */
  private at(x: number, z: number, fx: number, fz: number, build: () => void, y = this.ground(x, z)): void {
    this.kit.place(x, y, z, Math.atan2(fx, fz), build);
  }
  /** a point beside a road: `side` metres to its right (negative: its left), at `s` along it, and the way it's going */
  private beside(pts: P2[], len: number[], s: number, side: number): [number, number, number, number] {
    const [x, z, dx, dz] = along(pts, len, s);
    return [x - dz * side, z + dx * side, dx, dz];
  }

  /** put a site down at the first place it's tried that's free, and mark its spot */
  private site(s: CountrySite): void {
    // (first where the ground's flat enough for it, else anywhere it fits)
    for (const flat of s.force ? [Infinity] : [0.12, 0.5, Infinity]) if (this.siteOn(s, flat)) return;
  }
  private siteOn(s: CountrySite, flat: number): boolean {
    let n = 0;
    for (const t of s.at()) {
      if (++n > 6000) break;
      const yaw = t.yaw ?? this.faceRoad(t.x, t.z), lot: Lot = { x: t.x, z: t.z, yaw, w: s.w, d: s.d };
      if (!s.force && (!this.free(lot, 2) || !this.clearOver(lot) || this.relief(lot) > flat)) continue;
      this.take(lot);
      // (where the ground rises over the lot, it's built up a little on a bank of sand, so none of it
      // comes up through: the ground as it's drawn is a little off the heights between its points)
      const g = this.ground(t.x, t.z), top = s.force || s.floor !== undefined ? 0 : this.relief(lot), rise = top > 0.06 ? Math.min(1.3, top + 0.3) : 0;
      const y = Math.max(g + rise, s.floor ?? -Infinity);
      this.sites.push({ name: s.name, ...lot, y });
      this.kit.place(t.x, y, t.z, yaw, () => {
        if (rise > 0) { const drop = y - this.relief(lot, true) + 0.3; this.kit.box(0, -drop, 0, s.w, drop - 0.01, s.d, SHOULDER); this.kit.solid(0, 0, s.w, s.d, -drop, 0); }
        s.build(this.kit, this, y);
        // (and where it stands over the ground round it, the ground slopes up to it)
        if (rise > 0 || s.floor !== undefined) this.skirt(lot, y);
      });
      if (s.spot) {
        const c = Math.cos(yaw), sn = Math.sin(yaw), { lx, lz } = s.spot;
        this.spots.push({ name: s.spot.name, x: t.x + lx * c + lz * sn, z: t.z - lx * sn + lz * c, heading: yaw + s.spot.turn, y: s.floor !== undefined ? y : undefined });
      }
      return true;
    }
    return false;
  }
  /**
   * A lot standing over the ground beside it (on a bank of sand, or a quay) meets the ground with a
   * slope of sand all round, not a step: from the lot's edge, just under its top, down at one in
   * three (steeper where a road's that close) to a little under the ground. Not into the sea: a
   * quay's face there is its sea wall. Drawn in the lot's frame (the Kit's current one), and solid.
   */
  private skirt(l: Lot, y: number): void {
    const k = this.kit, c = Math.cos(l.yaw), sn = Math.sin(l.yaw), hw = l.w / 2, hd = l.d / 2;
    const world = (lx: number, lz: number): P2 => [l.x + lx * c + lz * sn, l.z - lx * sn + lz * c];
    // each side, anticlockwise seen from above: its corners, and which way is out (in the lot's frame)
    const sides: [number, number, number, number, number, number][] = [[-hw, hd, hw, hd, 0, 1], [hw, hd, hw, -hd, 1, 0], [hw, -hd, -hw, -hd, 0, -1], [-hw, -hd, -hw, hd, -1, 0]];
    /** the foot of the slope out from (lx, lz) on the lot's edge: where it meets the ground (local), or null if there's no step there */
    const foot = (lx: number, lz: number, ox: number, oz: number): [number, number, number] | null => {
      const [ex, ez] = world(lx, lz), g = this.ground(ex, ez);
      if (y - g <= 0.25 || !this.land(ex, ez, 0)) return null;
      let run = 0;
      for (let t = 0.5; t <= 3 * (y - g) + 6; t += 0.5) {
        const [fx, fz] = world(lx + ox * t, lz + oz * t);
        run = t;
        if (y - 0.01 - t / 3 <= this.ground(fx, fz)) break;
      }
      // (pulled in off a road, down to a slope of one in one)
      while (run > y - g && this.grid.on(...world(lx + ox * run, lz + oz * run), 0.2) >= 0) run -= 0.5;
      const [fx, fz] = world(lx + ox * run, lz + oz * run);
      return [lx + ox * run, this.ground(fx, fz) - 0.06 - y, lz + oz * run];
    };
    const put = (a: [number, number, number], b: [number, number, number], q: [number, number, number], d?: [number, number, number]) => {
      if (d) k.quad(a, b, q, d, SHOULDER, { both: true }); else k.tri(a, b, q, SHOULDER, { both: true });
      for (const [p, r, t] of d ? [[a, b, q], [a, q, d]] as const : [[a, b, q]] as const) for (const v of [p, r, t]) { const [wx, wz] = world(v[0], v[2]); this.skirts.push(wx, y + v[1], wz); }
    };
    k.lod(0);
    sides.forEach(([ax, az, bx, bz, ox, oz], si) => {
      const len = Math.hypot(bx - ax, bz - az), m = Math.max(2, Math.ceil(len / 3));
      let prev: { top: [number, number, number]; f: [number, number, number] | null } | null = null;
      for (let q = 0; q <= m; q++) {
        const lx = ax + (bx - ax) * q / m, lz = az + (bz - az) * q / m, top: [number, number, number] = [lx, -0.01, lz], f = foot(lx, lz, ox, oz);
        if (prev && (prev.f || f)) put(prev.top, prev.f ?? prev.top, f ?? top, top);
        prev = { top, f };
      }
      // the corner to the next side: a wedge between the two slopes' feet
      const [nx, nz] = [sides[(si + 1) % 4]![4], sides[(si + 1) % 4]![5]];
      const fa = foot(bx, bz, ox, oz), fb = foot(bx, bz, nx, nz);
      if (fa && fb) {
        const mid = foot(bx, bz, (ox + nx) * Math.SQRT1_2, (oz + nz) * Math.SQRT1_2) ?? fa;
        put([bx, -0.01, bz], fa, mid); put([bx, -0.01, bz], mid, fb);
      }
    });
  }

  /** how far the ground over a lot rises above its middle's (where a flat piece would be buried); with `low`, the lowest ground under it */
  private relief(l: Lot, low = false): number {
    const c = Math.cos(l.yaw), sn = Math.sin(l.yaw), y = this.ground(l.x, l.z);
    let top = 0, bottom = y;
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
      const lx = i / 8 * l.w, lz = j / 8 * l.d, h = this.ground(l.x + lx * c + lz * sn, l.z - lx * sn + lz * c);
      top = Math.max(top, h - y);
      bottom = Math.min(bottom, h);
    }
    return low ? bottom : top;
  }
  /** whether no road crosses anywhere over a lot (looked at every few metres: a big lot's sides are long) */
  private clearOver(l: Lot): boolean {
    const c = Math.cos(l.yaw), sn = Math.sin(l.yaw), nx = Math.ceil(l.w / 6), nz = Math.ceil(l.d / 6);
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const lx = (i / nx - 0.5) * l.w, lz = (j / nz - 0.5) * l.d;
      if (this.grid.on(l.x + lx * c + lz * sn, l.z - lx * sn + lz * c, 2) >= 0) return false;
    }
    return true;
  }
  /** the turn that faces (x, z)'s +z to its nearest road */
  private faceRoad(x: number, z: number): number {
    const near = this.grid.nearest(x, z, 900);
    if (!near) return 0;
    const p = nearest(this.roads[near.road]!.pts, x, z);
    return Math.atan2(p.x - x, p.z - z);
  }
  /**
   * A post of road signs beside a road, `u` metres to the right of it at `s` along it: its signs face
   * back along the road (`face` 1, to the traffic going along its points) or along it (−1); `rear`
   * on its back. Only on land, off every road's asphalt but the one whose median it's on (`median`),
   * clear of every lot and of the furniture; whether it went up.
   */
  private roadSign(pts: P2[], len: number[], s: number, u: number, face: 1 | -1, signs: RoadSignId[], o: { rear?: (RoadSignId | null)[]; scale?: number; clear?: number; median?: number } = {}): boolean {
    const total = len[len.length - 1]!;
    if (s < 4 || s > total - 4) return false;
    const [x, z, dx, dz] = this.beside(pts, len, s, u), r = 0.45 * (o.scale ?? 1);
    if (this.grid.on(x, z, 0.6, o.median ?? -1) >= 0 || !this.land(x, z, 1) || !this.room.clear(x, z, r)) return false;
    const cx = Math.floor(x / 100), cz = Math.floor(z / 100);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) for (const l of this.taken.get(`${i},${j}`) ?? []) if (this.inside({ ...l, w: l.w + 2 * r, d: l.d + 2 * r }, x, z)) return false;
    this.room.mark(x, z, r);
    const k = this.kit;
    this.at(x, z, -dx * face, -dz * face, () => { k.lod((o.scale ?? 1) > 1.1 ? 1 : 2); props.signPost(k, signs, o); });
    this.signPosts.push({ x, z, yaw: Math.atan2(-dx * face, -dz * face), signs: [...signs, ...(o.rear ?? []).filter((r): r is RoadSignId => !!r)] });
    return true;
  }

  // ---- people --------------------------------------------------------------------------------------

  private hang(kind: Hangout["kind"], lx: number, lz: number, turn = 0, room = 1, r = 1.2): void {
    const p = this.kit.toWorld(lx, 0, lz);
    this.hangouts.push({ kind, x: p.x, y: p.y, z: p.z, heading: this.kit.yaw + turn, r, room });
  }
  private life = {
    shelter: () => { this.hang("wait", 0, 1.7, 0, 3, 1.6); this.hang("sit", -0.6, 0.35, 0, 1); },
    mosque: (d: number) => { this.hang("chat", 2.5, d / 2 + 1.5, 0, 3, 1.1); this.hang("wait", -3, d / 2 + 1, 0, 2, 1.5); },
    park: (w: number, d: number) => { this.hang("stroll", 0, 0, 0, 4, Math.min(w, d) / 2 - 3); this.hang("chat", w / 4, d / 4, 0, 2, 0.9); },
    baqala: (d: number) => { this.hang("browse", 1.5, d / 2 - 1.2, Math.PI, 2, 1.2); },
    coffee: (d: number) => { this.hang("chat", 2.2, d / 2 - 2.2, 0, 3, 0.9); this.hang("queue", -2.5, d / 2 - 3.6, Math.PI, 2); },
    shawarma: () => { this.hang("queue", 0, 2.6, Math.PI, 4); this.hang("chat", 2.4, 4.4, 0, 2, 0.8); },
    shops: (n: number) => { for (let i = 0; i < n; i += 2) this.hang("browse", (i - (n - 1) / 2) * 6, 6.9, Math.PI, 2, 1.3); this.hang("stroll", 0, 7.6, 0, Math.ceil(n / 2), n * 3 - 2); },
    coop: (w: number, d: number) => { this.hang("stroll", 0, d / 2 - 12, 0, 6, Math.min(w / 2 - 6, 26)); this.hang("chat", -6, -d / 2 + 31, 0, 3, 1); this.hang("queue", w / 2 - 14, d / 2 - 9, Math.PI, 2); },
    corniche: (len: number) => { this.hang("stroll", 0, 0, 0, 3, len / 2 - 3); this.hang("wait", len / 4, -4.6, Math.PI, 2, 1.6); },
    fuel: (d: number) => { this.hang("browse", -8, -d / 2 + 9.6, Math.PI, 1, 1); },
  };

  private car(rnd: () => number): () => void {
    const r = rnd();
    const kind = this.cars[r < 0.48 ? 0 : r < 0.66 ? 1 : r < 0.92 ? 2 : 3] ?? this.cars[0]!;
    const variant = rnd() < 0.55 ? 0 : Math.floor(rnd() * kind.variants);
    return () => parked(this.kit, kind.name, variant);
  }

  // ---- the roads -----------------------------------------------------------------------------------

  /** where other roads come into this one: how far along, half the other's width, and whether it's a track */
  private meets(i: number): { s: number; o: number; track: boolean; end: boolean }[] {
    const w = this.plan.ways[i]!, total = lens(w.pts).pop()!, out: { s: number; o: number; track: boolean; end: boolean }[] = [];
    for (const j of this.plan.junctions) {
      const k = j.ways.indexOf(i);
      if (k < 0) continue;
      const other = this.plan.ways[j.ways[1 - k]!]!, s = j.s[k]!, sOther = j.s[1 - k]!, otherTotal = lens(other.pts).pop()!;
      const mine = s < 2 || s > total - 2, theirs = sOther < 2 || sOther > otherTotal - 2;
      // (one road carrying on as another: no junction there)
      if (mine && theirs) continue;
      out.push({ s, o: other.half, track: other.kind === "track", end: mine });
    }
    for (let n = 0; n < this.streets.length; n++) {
      const st = this.streets[n]!;
      for (const e of [0, 1] as const) {
        if (!st.ends[e]) continue;
        const p = st.pts[e === 0 ? 0 : st.pts.length - 1]!;
        if (this.grid.on(p[0], p[1], 0.5, -1, r => r !== i) !== i) continue;
        const len = lens(w.pts);
        let best = 0, bd = Infinity;
        for (let s = 0; s <= len[len.length - 1]!; s += 2) { const [x, z] = along(w.pts, len, s); const d = Math.hypot(x - p[0], z - p[1]); if (d < bd) { bd = d; best = s; } }
        if (bd < w.half + 1) out.push({ s: best, o: st.half, track: false, end: false });
      }
    }
    return out;
  }

  /** the stretches of [0, total] outside every range in `skip` */
  private open(total: number, skip: [number, number][]): [number, number][] {
    const out: [number, number][] = [];
    let was = 0;
    for (const [a, b] of [...skip].sort((p, q) => p[0] - q[0])) { if (a > was + 1) out.push([was, Math.min(a, total)]); was = Math.max(was, b); }
    if (total > was + 1) out.push([was, total]);
    return out;
  }

  /** a divided highway: three lanes each way, a median with a barrier and double lamps, sand shoulders */
  private highway(w: Way, i: number): void {
    const d = this.drape, k = this.kit, h = w.half, len = lens(w.pts), total = len[len.length - 1]!, rnd = rng(500 + i);
    const meets = this.meets(i);
    const paintSkip = meets.map(m => (m.track ? [m.s - 4, m.s + 4] : [m.s - m.o - 18, m.s + m.o + 18]) as [number, number]);
    const turns = this.plan.uturns.filter(u => u.way === i);
    const medianSkip = [...meets.filter(m => !m.track).map(m => [m.s - m.o - 6, m.s + m.o + 6] as [number, number]), ...turns.map(u => [u.s - 8, u.s + 8] as [number, number])];
    d.ribbon(w.pts, h * 2, L_ROAD, ASPHALT);
    for (const side of [-1, 1]) {
      d.ribbon(w.pts, 8.4, L_SAND, SHOULDER, side * (h + 4.2));
      for (const [s0, s1] of this.open(total, paintSkip)) {
        d.ribbon(w.pts, 0.18, L_PAINT, WHITE, side * (h - 0.5), s0, s1);
        d.dashes(w.pts, side * (h / 3 + 0.4), L_PAINT, 3, 6, 0.16, WHITE, s0, s1);
        d.dashes(w.pts, side * (2 * h / 3 + 0.2), L_PAINT, 3, 6, 0.16, WHITE, s0, s1);
      }
      for (const [s0, s1] of this.open(total, medianSkip)) {
        d.ribbon(w.pts, 0.18, L_PAINT, YELLOW, side * 1.45, s0 + 2, s1 - 2);
        d.dashes(w.pts, side * 1.15, L_KERB, 1, 1, 0.2, "#e3bb2c", s0, s1);
      }
    }
    for (const [s0, s1] of this.open(total, medianSkip)) d.ribbon(w.pts, 2.2, L_MEDIAN, MEDIAN, 0, s0, s1);
    // the U-turns: an arrow painted in the inside lane before the opening, either way, and the sign on the median's end
    for (const u of turns) {
      this.uturns.push({ x: u.x, z: u.z });
      for (const dir of [-1, 1]) {
        const s = u.s - dir * 30;
        if (s < 5 || s > total - 5) continue;
        const [x, z, dx, dz] = this.beside(w.pts, len, s, dir * -(h / 6 + 1.2));
        this.uArrow(x, z, dx * dir, dz * dir);
        const [mx, mz] = this.beside(w.pts, len, u.s - dir * 9.5, 0);
        this.at(mx, mz, -dx * dir, -dz * dir, () => props.uTurnSign(k, 1.6));
        this.room.mark(mx, mz, 0.7);
        this.signPosts.push({ x: mx, z: mz, yaw: Math.atan2(-dx * dir, -dz * dir), signs: ["u-turn", "keep-right"] });
      }
    }
    // down the median: lamps, and between them a barrier (none where the median opens)
    for (let s = 20; s < total - 20; s += 64) {
      if (medianSkip.some(([a, b]) => s > a - 6 && s < b + 6)) continue;
      const [x, z, dx, dz] = along(w.pts, len, s), y = this.ground(x, z);
      this.at(x, z, dx, dz, () => { k.lod(1); props.highwayLamp(k); });
      this.room.mark(x, z, 0.5);
      this.lamps.push([x - dz * 2.5, y + 11.4, z + dx * 2.5], [x + dz * 2.5, y + 11.4, z - dx * 2.5]);
      for (const piece of [0, 1]) {
        const a = s + 2 + piece * 30, b = a + 28;
        if (b > total - 10 || medianSkip.some(([p, q]) => b > p - 4 && a < q + 4)) continue;
        const [px, pz, pdx, pdz] = along(w.pts, len, (a + b) / 2), [ex, ez] = along(w.pts, len, b), bend = Math.abs((ex - px) * -pdz + (ez - pz) * pdx);
        if (bend > 0.12) continue;
        this.kit.place(px, this.ground(px, pz), pz, Math.atan2(-pdz, pdx), () => props.jersey(k, 28));
      }
    }
    // overhead signs: before each junction that isn't a track's, and every few kilometres the towns ahead
    const towns = this.plan.towns.filter(t => t.way === i).map(t => ({ t, s: (t.s0 + t.s1) / 2 }));
    const ahead = (s: number, dir: number) => {
      const out: { ar: string; en: string }[] = [];
      const seen = [...towns.map(o => ({ name: o.t.name, ar: o.t.ar, s: o.s }))];
      if (w.b === "border") { const b = this.plan.borders.find(p => p.way === i); if (b) seen.push({ name: b.name, ar: b.ar, s: total }); }
      if (w.a === "city") seen.push({ name: "Kuwait City", ar: "مدينة الكويت", s: 0 });
      for (const o of seen.filter(o => (o.s - s) * dir > 400).sort((p, q) => Math.abs(p.s - s) - Math.abs(q.s - s)).slice(0, 2)) {
        // (the real distance: the country's four times smaller than life)
        const km = Math.max(1, Math.round(Math.abs(o.s - s) * 4 / 1000));
        out.push({ ar: `${o.ar} ${toArabic(km)} كم`, en: `${o.name}  ${km} km` });
      }
      return out;
    };
    const gantry = (s: number, dir: number, panels: { ar: string; en: string }[]) => {
      if (!panels.length || s < 30 || s > total - 30 || meets.some(m => Math.abs(m.s - s) < m.o + 30)) return;
      const [x, z, dx, dz] = along(w.pts, len, s);
      if (this.grid.on(x - dz * (h + 2.5), z + dx * (h + 2.5), 0, i) >= 0 || this.grid.on(x + dz * (h + 2.5), z - dx * (h + 2.5), 0, i) >= 0) return;
      // (facing the traffic coming at it)
      this.at(x, z, -dx * dir, -dz * dir, () => props.gantry(k, h * 2 + 5, panels));
      for (const u of [-h - 2.5, h + 2.5]) this.room.mark(x - dz * u, z + dx * u, 1.1);
    };
    for (const m of meets) {
      if (m.track || m.end) continue;
      const j = this.plan.junctions.find(q => q.ways.includes(i) && Math.abs(q.s[q.ways.indexOf(i)]! - m.s) < 1);
      const other = j ? this.plan.ways[j.ways[1 - j.ways.indexOf(i)]!]! : null;
      if (!other) continue;
      for (const dir of [-1, 1]) gantry(m.s - dir * (m.o + 140), dir, [{ ar: other.ar, en: `${other.en}${other.no ? `  ${other.no}` : ""}` }, ...ahead(m.s, dir).slice(0, 1)]);
    }
    for (let s = 900; s < total - 600; s += 4800) for (const dir of [-1, 1]) gantry(s + dir * 60, dir, ahead(s, dir));
    // speed cameras now and then, on the right-hand shoulder
    for (let s = 2200; s < total - 400; s += 3600 + rnd() * 1200) {
      const dir = rnd() < 0.5 ? -1 : 1, [x, z, dx, dz] = this.beside(w.pts, len, s, dir * (h + 3.5));
      if (this.grid.on(x, z, 1, i) < 0) { this.at(x, z, -dx * dir, -dz * dir, () => { k.lod(1); props.speedCamera(k); }); this.room.mark(x, z, 0.7); }
    }
    this.signing.push(() => this.roadSigns(w, i, meets));
  }

  /**
   * A highway's or a two-lane road's signs (t: the way the traffic's going, 1 along the road's
   * points; its signs stand on its right shoulder, facing it). Its limit on the way out of each
   * junction and every 3 km or so (120 on a highway, 80 on a two-lane road), and through each town
   * on it, from its first houses to its last, the town's (80, 60); on the way up to a junction, what
   * it is (crossroads, a road in from the left or the right, lights); on a divided road, "keep right"
   * on the median's nose past each junction, with "no U-turn" on its back to the traffic coming up to
   * the junction (it turns back at the median's openings); camels now and then out in the desert;
   * and on a highway out of the city, "motorway".
   */
  private roadSigns(w: Way, i: number, meets: { s: number; o: number; track: boolean; end: boolean }[]): void {
    const len = lens(w.pts), total = len[len.length - 1]!, h = w.half, hw = w.kind === "highway";
    const big = hw ? 1.6 : 1.33, off = h + (hw ? 2.4 : 1.8);
    const open = speedLimit({ kind: hw ? "highway" : "country-main" });
    const towns = this.plan.towns.filter(t => t.way === i);
    const inTown = (s: number, m: number) => towns.some(t => s > t.s0 - m && s < t.s1 + m);
    const nearJunction = (s: number, m: number) => meets.some(j => !j.track && Math.abs(j.s - s) < j.o + m);
    const side = (s: number, t: 1 | -1, signs: RoadSignId[]) => this.roadSign(w.pts, len, s, t * off, t, signs, { scale: big });
    for (const m of meets) {
      if (m.track) continue;
      const j = this.plan.junctions.find(q => q.ways.includes(i) && Math.abs(q.s[q.ways.indexOf(i)]! - m.s) < 1);
      for (const t of [-1, 1] as const) {
        const out = m.s + t * (m.o + 60);
        if (!inTown(out, 60) && !meets.some(o => o !== m && !o.track && Math.abs(o.s - out) < o.o + 30)) side(out, t, [limitSign(open)]);
        // (what's ahead: only where this road carries on through the junction)
        if (!j || m.end) continue;
        const ahead = m.s - t * (m.o + (hw ? 260 : 150));
        if (inTown(ahead, 0) || meets.some(o => o !== m && !o.track && Math.abs(o.s - ahead) < o.o + 40)) continue;
        let warn: RoadSignId = "warn-crossroads";
        if (j.signal) warn = "warn-signals";
        else if (j.tee) {
          const k = j.ways.indexOf(i), other = this.plan.ways[j.ways[1 - k]!]!, ol = lens(other.pts), so = j.s[1 - k]!;
          const [px, pz] = along(other.pts, ol, so < 2 ? Math.min(30, ol[ol.length - 1]!) : so - 30);
          const [, , dx, dz] = along(w.pts, len, m.s);
          // (to the right of the traffic going t: (-dz, dx) t)
          warn = ((px - j.x) * -dz + (pz - j.z) * dx) * t > 0 ? "warn-side-right" : "warn-side-left";
        }
        side(ahead, t, [warn]);
      }
      // the median's nose past the junction, either way
      if (w.median) for (const t of [-1, 1] as const) this.roadSign(w.pts, len, m.s + t * (m.o + 6.9), 0, t, ["keep-right"], { rear: ["no-u-turn"], clear: 1.2, median: i, scale: 1.2 });
    }
    for (let s = 1500; s < total - 800; s += 3000) for (const t of [-1, 1] as const) {
      const at = s + t * 40;
      if (!inTown(at, 300) && !nearJunction(at, 200)) side(at, t, [limitSign(open)]);
    }
    // through the towns
    for (const tw of towns) {
      const inside = speedLimit({ kind: "town", highway: hw });
      for (const t of [-1, 1] as const) {
        const into = t > 0 ? tw.s0 - 30 : tw.s1 + 30, past = t > 0 ? tw.s1 + 70 : tw.s0 - 70;
        if (!nearJunction(into, 20)) side(into, t, [limitSign(inside)]);
        if (!nearJunction(past, 20)) side(past, t, [limitSign(open)]);
      }
    }
    if (hw) for (let s = 5200, n = 0; s < total - 2000; s += 6800, n++) {
      const t: 1 | -1 = n % 2 ? -1 : 1;
      if (!inTown(s, 800) && !nearJunction(s, 400)) side(s, t, ["warn-animals"]);
    }
    if (hw && w.a === "city") side(140, 1, ["motorway"]);
    if (hw && w.b === "city") side(total - 140, -1, ["motorway"]);
  }

  /**
   * A town's street's signs: where a side street comes out onto the main road, "give way" (and into
   * it, the limit, 45, and "no through road" where it ends in a turning circle); a back street,
   * "stop" at each end, where it meets a side street.
   */
  private streetSigns(st: Street, id: number): void {
    const len = lens(st.pts), total = len[len.length - 1]!, u = st.half + 1.3;
    if (st.tier === undefined) {
      if (!st.ends[0]) return;
      const p = st.pts[0]!, main = this.grid.on(p[0], p[1], 0.5, id);
      if (main < 0) return;
      const mh = this.roads[main]!.width / 2;
      this.roadSign(st.pts, len, mh + 4.5, -u, -1, ["give-way"]);
      this.roadSign(st.pts, len, mh + 9, u, 1, st.ends[1] ? ["speed-45"] : ["speed-45", "no-through-road"]);
    } else {
      this.roadSign(st.pts, len, 7, -u, -1, ["stop"]);
      this.roadSign(st.pts, len, total - 7, u, 1, ["stop"]);
    }
  }

  /** a turn-back arrow painted on the road at (x, z), for traffic going (dx, dz) */
  private uArrow(x: number, z: number, dx: number, dz: number): void {
    const rx = -dz, rz = dx, P = (a: number, b: number): P2 => [x + dx * a + rx * b, z + dz * a + rz * b];
    // (up the lane, round to the left, and a head pointing back)
    this.drape.ribbon([P(-4, 0), P(1.5, 0)], 0.3, L_PAINT, WHITE);
    const arc: P2[] = [];
    for (let q = 0; q <= 8; q++) { const a = Math.PI * q / 8; arc.push(P(1.5 + Math.sin(a) * 1.1, -1.1 + Math.cos(a) * 1.1)); }
    this.drape.ribbon(arc, 0.3, L_PAINT, WHITE);
    this.drape.ribbon([P(1.5, -2.2), P(-0.6, -2.2)], 0.3, L_PAINT, WHITE);
    this.drape.ribbon([P(-0.6, -2.9), P(-1.8, -2.2), P(-0.6, -1.5)], 0.3, L_PAINT, WHITE);
  }

  /** a two-lane road: a dashed line down the middle, edge lines, gravel shoulders */
  private mainRoad(w: Way, i: number): void {
    const d = this.drape, h = w.half, total = lens(w.pts).pop()!;
    const meets = this.meets(i);
    this.signing.push(() => this.roadSigns(w, i, meets));
    d.ribbon(w.pts, h * 2, L_ROAD, ASPHALT);
    for (const side of [-1, 1]) d.ribbon(w.pts, 5, L_SAND, GRAVEL, side * (h + 2.5));
    const skip = meets.map(m => (m.track ? [m.s - 3.5, m.s + 3.5] : [m.s - m.o - 9, m.s + m.o + 9]) as [number, number]);
    for (const [s0, s1] of this.open(total, skip)) {
      d.dashes(w.pts, 0, L_PAINT, 4, 6, 0.15, WHITE, s0, s1);
      for (const side of [-1, 1]) d.ribbon(w.pts, 0.15, L_PAINT, WHITE, side * (h - 0.35), s0, s1);
    }
    // where a road ends with nowhere to go: room to turn round
    const len = lens(w.pts);
    for (const [end, s] of [[w.a, 0], [w.b, total]] as const) if (end === "close") { const [x, z] = along(w.pts, len, s); d.disc(x, z, h + 7, L_ROAD, ASPHALT); }
  }

  /** a graded desert track: packed gravel and two ruts */
  private track(w: Way): void {
    this.drape.ribbon(w.pts, 5.2, L_TRACK, TRACK);
    for (const side of [-1, 1]) this.drape.ribbon(w.pts, 0.55, L_TRACK, RUT, side * 1.1);
  }

  /** a town's side street: tight asphalt between sandy verges */
  private street(s: Street, id: number): void {
    const d = this.drape, len = lens(s.pts), total = len[len.length - 1]!;
    d.ribbon(s.pts, s.half * 2, L_STREET, ASPHALT_OLD);
    for (const side of [-1, 1]) d.ribbon(s.pts, VERGE, L_SAND, SHOULDER, side * (s.half + VERGE / 2));
    // a dead end gets a turning circle
    for (const [e, at] of [[0, 0], [1, total]] as const) if (!s.ends[e]) {
      const [x, z] = along(s.pts, len, at);
      if (this.grid.on(x, z, 2, id) >= 0) continue;
      d.disc(x, z, s.half + 4, L_STREET, ASPHALT_OLD);
      // (Ahmadi's are green: a kerbed island of grass in the middle, flowers on it)
      if (s.town !== undefined && this.plan.towns[s.town]?.kind === "oil") {
        d.disc(x, z, 3.4, L_KERB, "#d9d4c6");
        d.disc(x, z, 3, L_MEDIAN, "#6f9448");
        this.at(x, z, 0, 1, () => { this.kit.lod(2); for (let i = 0; i < 6; i++) this.kit.ball(Math.sin(i) * 1.7, 0.05, Math.cos(i) * 1.7, 0.35, i % 2 ? "#d9496a" : "#f2c62a", { seg: 5, squash: 0.6 }); });
      }
    }
    // its name at its mouth
    const [x, z, dx, dz] = this.beside(s.pts, len, Math.min(total, 9), s.half + 1.4);
    if (this.grid.on(x, z, 0.8) < 0) { this.at(x, z, dx, dz, () => { this.kit.lod(2); props.streetSign(this.kit, { ar: s.name.split("|")[0], en: s.name.split("|")[1], style: "street" }, "blue"); }); this.room.mark(x, z, 0.9); }
  }

  /** the causeway: spans on piers over the sea, then a ramp down onto the land */
  private bridge(w: Way): void {
    const k = this.kit, b = this.plan.bridge!, H = b.height, ys = w.ys!;
    for (let i = 1; i < w.pts.length; i++) {
      const [ax, az] = w.pts[i - 1]!, [bx, bz] = w.pts[i]!, L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L, yaw = Math.atan2(-dz, dx);
      if (ys[i - 1]! >= H - 0.01 && ys[i]! >= H - 0.01) {
        k.place((ax + bx) / 2, 0, (az + bz) / 2, yaw, () => marks.causewaySpan(k, L + 0.6));
        // (one pylon, half way over)
        if (i === Math.floor(w.pts.length / 2)) k.place((ax + bx) / 2, 0, (az + bz) / 2, yaw, () => marks.causewayPylon(k));
        continue;
      }
      // the ramp: a bank of sand under a road coming down, and steps of solid ground under that
      const y0 = ys[i - 1]!, g1 = this.ground(bx, bz) + 0.06;
      for (let s = 0; s < L; s += 2.5) {
        const t = (s + 1.25) / L, top = y0 + (g1 - y0) * t;
        k.place(ax + dx * (s + 1.25), 0, az + dz * (s + 1.25), yaw, () => k.solid(0, 0, 2.5, 26, -3, top));
      }
      k.place(ax, 0, az, yaw, () => {
        k.quad([0, y0 + 0.02, 12.5], [L, g1, 12.5], [L, g1, -12.5], [0, y0 + 0.02, -12.5], ASPHALT);
        for (const side of [-1, 1]) {
          k.quad([0, y0, side * 12.5], [L, g1 - 0.1, side * 12.5], [L, g1 - 2, side * 15], [0, -2, side * 34], "#c5ad82", { both: true });
          k.quad([0, y0 + 0.9, side * 12.5], [L, g1 + 0.9, side * 12.5], [L, g1, side * 12.5], [0, y0, side * 12.5], "#b9b2a4", { both: true });
        }
        for (const side of [-1, 1]) for (let s = 2; s < L - 4; s += 9) {
          const t0 = s / L, t1 = (s + 3) / L;
          k.quad([s, y0 + (g1 - y0) * t0 + 0.04, side * 5], [s + 3, y0 + (g1 - y0) * t1 + 0.04, side * 5], [s + 3, y0 + (g1 - y0) * t1 + 0.04, side * 5.16], [s, y0 + (g1 - y0) * t0 + 0.04, side * 5.16], WHITE);
        }
      });
    }
    const [sx, sz] = w.pts[w.pts.length - 1]!, [px, pz] = w.pts[w.pts.length - 2]!;
    this.spots.push({ name: "Causeway (Subiya end)", x: sx - (sx - px) * 0.5, z: sz - (sz - pz) * 0.5, heading: Math.atan2(px - sx, pz - sz) });
  }

  /** at each junction: the asphalt where they meet; with lights, stop lines, zebras and the poles */
  private junctions(): void {
    const d = this.drape, k = this.kit;
    for (const j of this.plan.junctions) {
      const A = this.plan.ways[j.ways[0]]!, B = this.plan.ways[j.ways[1]]!;
      if (A.kind === "track" || B.kind === "track" || A.ys || B.ys) continue;
      const ta = lens(A.pts).pop()!, tb = lens(B.pts).pop()!;
      const endA = j.s[0] < 2 || j.s[0] > ta - 2, endB = j.s[1] < 2 || j.s[1] > tb - 2;
      if (endA && endB) continue;
      d.disc(j.x, j.z, Math.max(A.half, B.half) + 3, L_JUNCTION, ASPHALT);
      if (!j.signal) continue;
      this.signals.push({ x: j.x, z: j.z });
      for (const [n, w] of [[0, A], [1, B]] as const) {
        const len = lens(w.pts), total = len[len.length - 1]!, o = (n ? A : B).half, h = w.half, c = j.s[n];
        for (const dir of [-1, 1]) {
          // (no arm that way if the road ends here)
          if (c + dir * (o + 12) < 1 || c + dir * (o + 12) > total - 1) continue;
          const [zx, zz, zdx, zdz] = along(w.pts, len, c + dir * (o + 5.5));
          d.dashes([[zx - zdz * (h - 0.6), zz + zdx * (h - 0.6)], [zx + zdz * (h - 0.6), zz - zdx * (h - 0.6)]], 0, L_PAINT, 0.6, 0.6, 3, WHITE);
          const [sx, sz, sdx, sdz] = along(w.pts, len, c + dir * (o + STOP_LINE)), r = -dir;
          d.ribbon([[sx - sdz * r * (w.median ? 1.6 : 0.2), sz + sdx * r * (w.median ? 1.6 : 0.2)], [sx - sdz * r * (h - 0.6), sz + sdx * r * (h - 0.6)]], 0.45, L_PAINT, WHITE);
          // the pole: on the right-hand kerb at the stop line, facing the traffic coming in
          const [lx, lz, ldx, ldz] = along(w.pts, len, c + dir * (o + STOP_LINE + 1.2));
          const px = lx + ldz * dir * (h + 1), pz = lz - ldx * dir * (h + 1);
          if (this.grid.on(px, pz, 0.5) >= 0) continue;
          this.at(px, pz, ldx * dir, ldz * dir, () => { k.lod(1); props.trafficLight(k); });
          this.room.mark(px, pz, 0.6);
          this.signalHeads.push({ x: px, y: this.ground(px, pz), z: pz, yaw: Math.atan2(ldx * dir, ldz * dir), jx: j.x, jz: j.z });
        }
      }
    }
  }

  // ---- the towns -----------------------------------------------------------------------------------

  /** a town's grid: side streets off its main road every few lots, joined by a back street behind the shops */
  private townStreets(t: TownPlan, grid: RoadGrid): void {
    const w = this.plan.ways[t.way]!, len = lens(w.pts), h = w.half, back = h + 11.3 + 32 + 2 + VERGE + 4;
    const clear = (pts: P2[]) => pts.every(([x, z]) => this.land(x, z, 8) && grid.on(x, z, 2, t.way) < 0);
    const step = 4 * 24 + 13, rows = t.kind === "town" || t.kind === "port" || t.kind === "seafront" || t.kind === "oil" ? 3 : 2;
    const town = this.plan.towns.indexOf(t);
    for (const side of t.sides) {
      // the side streets, each as deep as the land lets it go: one, two or three rows of villas
      const cross: { s: number; pts: P2[]; tiers: number }[] = [];
      for (let s = t.s0 + 6; s <= t.s1 - 6; s += step) {
        let best: { pts: P2[]; tiers: number } | null = null;
        for (let tiers = rows; tiers >= 1 && !best; tiers--) {
          const depth = back + (tiers - 1) * BLOCK, pts: P2[] = [];
          for (let o = 0; o <= depth + 0.01; o += 8) { const [x, z] = this.beside(w.pts, len, s, side * Math.min(o, depth)); pts.push([x, z]); }
          const [x, z] = this.beside(w.pts, len, s, side * depth);
          if (Math.hypot(pts[pts.length - 1]![0] - x, pts[pts.length - 1]![1] - z) > 0.5) pts.push([x, z]);
          // (it starts on the main road's middle, so traffic can turn into it; only the part off the road needs to be clear)
          if (clear(pts.slice(2))) best = { pts, tiers };
        }
        if (best) cross.push({ s, ...best });
      }
      let n = 1;
      const backs: Street[] = [];
      for (let q = 0; q + 1 < cross.length; q++) {
        const c = cross[q]!, next = cross[q + 1]!;
        if (next.s - c.s > step + 1) continue;
        for (let tier = 0; tier < Math.min(c.tiers, next.tiers); tier++) {
          const off = back + tier * BLOCK, pts: P2[] = [];
          for (let s = c.s; s <= next.s + 0.01; s += 12) { const [x, z] = this.beside(w.pts, len, Math.min(s, next.s), side * off); pts.push([x, z]); }
          const [ex, ez] = this.beside(w.pts, len, next.s, side * off);
          if (Math.hypot(pts[pts.length - 1]![0] - ex, pts[pts.length - 1]![1] - ez) > 0.5) pts.push([ex, ez]);
          if (clear(pts)) backs.push({ pts, half: 4, name: `${t.ar} ${toArabic(tier * 10 + q + 1)}|${t.name} ${tier * 10 + q + 1}`, ends: [true, true], tier, side, town });
        }
      }
      // a side street's far end is a junction when a back street meets it there, else it ends in a turning circle
      for (const c of cross) {
        const end = c.pts[c.pts.length - 1]!;
        const met = backs.some(b => b.tier === c.tiers - 1 && [b.pts[0]!, b.pts[b.pts.length - 1]!].some(p => Math.hypot(p[0] - end[0], p[1] - end[1]) < 1));
        this.streets.push({ pts: c.pts, half: 4, name: `شارع ${toArabic(n)}|Street ${n}`, ends: [true, met], town });
        n++;
      }
      this.streets.push(...backs);
    }
  }

  private town(t: TownPlan): void {
    const k = this.kit, d = this.drape, w = this.plan.ways[t.way]!, len = lens(w.pts), h = w.half, rnd = rng(t.seed);
    const LW = 24, D1 = 32, front = h + 11.3;
    const big = t.kind === "town" || t.kind === "port" || t.kind === "seafront";
    const mouths = this.streets.filter(s => this.grid.on(s.pts[0]![0], s.pts[0]![1], 0.5, -1, r => r !== t.way) === t.way).map(s => { const p = s.pts[0]!; let best = 0, bd = Infinity; for (let q = t.s0 - 20; q <= t.s1 + 20; q += 1) { const [x, z] = along(w.pts, len, q); const dd = Math.hypot(x - p[0], z - p[1]); if (dd < bd) { bd = dd; best = q; } } return best; });
    const clearOfMouths = (s: number, half: number) => !mouths.some(m => Math.abs(m - s) < half + 7);
    let coop = 0, fuel = 0, mosque = 0, park = 0;
    const centre = (t.s0 + t.s1) / 2;
    for (const side of t.sides) {
      // the pavement and the sandy parking along the shops (broken at each side street's mouth)
      const gaps = mouths.map(m => [m - 6.5, m + 6.5] as [number, number]);
      for (const [s0, s1] of this.open(t.s1 - t.s0, gaps.map(([a, b]) => [a - t.s0, b - t.s0] as [number, number]))) {
        d.ribbon(w.pts, 3, L_PAVE, PAVING, side * (h + 1.8), t.s0 + s0, t.s0 + s1);
        d.ribbon(w.pts, 8, L_SAND, SHOULDER, side * (h + 7.3), t.s0 + s0, t.s0 + s1);
      }
      // the street lamps
      for (let s = t.s0 + 8; s < t.s1 - 4; s += 34) {
        if (!clearOfMouths(s, 1)) continue;
        const [x, z, dx, dz] = this.beside(w.pts, len, s, side * (h + 0.6));
        const fx = dz * side, fz = -dx * side;
        if (this.grid.on(x, z, 0.2, t.way) >= 0) continue;
        this.at(x, z, fx, fz, () => { k.lod(1); props.streetLamp(k); });
        this.room.mark(x, z, 0.4);
        this.lamps.push([x + fx * 1.6, this.ground(x, z) + 7.6, z + fz * 1.6]);
      }
      // a bus stop near the middle
      {
        const s = centre + side * 20, [x, z, dx, dz] = this.beside(w.pts, len, s, side * (h + 4.4));
        if (clearOfMouths(s, 3) && this.grid.on(x, z, 1, t.way) < 0) { this.at(x, z, dz * side, -dx * side, () => { k.lod(1); props.busShelter(k, t.seed % 2); this.life.shelter(); }); this.room.mark(x, z, 3.4); }
      }
      // the frontage: shops, flats, cafés, the co-op, a mosque, the fuel station
      for (let s = t.s0 + 4; s < t.s1 - LW / 2; ) {
        const r = rnd();
        let width = LW, what: (() => void) | null = null, depth = D1;
        const ls = Math.floor(rnd() * 1e6);
        if (!coop && Math.abs(s - centre) < 120 && clearOfMouths(s + 48, 48)) { width = 96; depth = 46; what = () => { shops.coopComplex(k, 94, 44, ls); this.life.coop(94, 44); }; coop = 1; }
        else if (!fuel && (s - t.s0 < 80 || t.s1 - s < 120)) { width = 46; depth = 33; what = () => { shops.gasStation(k, 46, 33, ls % 3); this.life.fuel(33); }; fuel = 1; }
        else if (mosque < 1 && r < 0.12) { width = 32; depth = 32; what = () => { homes.neighbourhoodMosque(k, 30, 30, ls); this.life.mosque(30); }; mosque++; }
        else if (t.kind === "border" && r < 0.5) { what = () => industry.warehouse(k, LW - 2, D1 - 2, ls); }
        else if (r < (big ? 0.42 : 0.2)) { what = () => homes.apartmentBlock(k, LW - 3, D1 - 6, (big ? 6 : 3) + Math.floor(rnd() * (big ? 6 : 3)), ls); }
        else if (r < 0.66) { const n = Math.max(2, Math.floor((LW - 3) / 6)); what = () => { k.place(0, 0, D1 / 2 - 4.5 - 4.5, 0, () => { shops.shopRow(k, n, ls); this.life.shops(n); }); }; }
        else if (r < 0.76) { what = () => { k.place(0, 0, 2, 0, () => { shops.coffeeShop(k, 14, 11, ls); this.life.coffee(11); }); }; }
        else if (r < 0.84) { what = () => { k.place(-5, 0, 6, 0, () => { shops.shawarmaStand(k, ls); this.life.shawarma(); }); k.place(5, 0, 0, 0, () => shops.grillSeating(k, ls)); }; }
        else if (r < 0.92) { what = () => { k.place(0, 0, 4, 0, () => { homes.baqala(k, 10, 8, ls); this.life.baqala(8); }); }; }
        else { what = () => shops.driveThru(k, LW - 2, D1 - 4, ls); }
        const mid = s + width / 2;
        if (!clearOfMouths(mid, width / 2) || mid > t.s1) { s += 13; continue; }
        const [x, z, dx, dz] = this.beside(w.pts, len, mid, side * (front + depth / 2));
        const lot: Lot = { x, z, yaw: Math.atan2(dz * side, -dx * side), w: width - 1, d: depth };
        if (this.build(lot, what!)) {
          // cars parked nose-in on the sand in front
          for (let c = -width / 2 + 3; c < width / 2 - 2; c += 3.1) if (rnd() < 0.45) {
            const [cx, cz] = this.beside(w.pts, len, mid + c, side * (h + 7.6));
            if (this.grid.on(cx, cz, 1) < 0) this.at(cx, cz, dz * side, -dx * side, () => { k.place(0, 0, 0, 0.45, this.car(rnd)); });
          }
        }
        s += width;
      }
      // behind: rows of villas along the back streets, and a park
      const town = this.plan.towns.indexOf(t);
      for (const st of this.streets) {
        if (st.town !== town || st.side !== side || st.tier === undefined) continue;
        const sl = lens(st.pts), total = sl[sl.length - 1]!;
        // (the first street's near side backs onto the shops)
        for (const o of st.tier === 0 ? [side] : [side, -side]) for (let s = 20; s < total - 19; s += 26) {
          const [vx, vz, vdx, vdz] = this.beside(st.pts, sl, s, o * (4 + VERGE + 16));
          const ls = Math.floor(rnd() * 1e6);
          const lot: Lot = { x: vx, z: vz, yaw: Math.atan2(vdz * o, -vdx * o), w: 24, d: 30 };
          if (park < 1 + st.tier && rnd() < 0.12) { if (this.build(lot, () => { homes.pocketPark(k, 22, 28, ls); this.life.park(22, 28); })) park++; continue; }
          if (mosque < 2 && st.tier > 0 && rnd() < 0.05) { if (this.build(lot, () => { homes.neighbourhoodMosque(k, 23, 29, ls); this.life.mosque(23); })) mosque++; continue; }
          // (in the oil town, the company's brick bungalows behind their hedges)
          this.build(lot, () => { if (t.kind === "oil") companyHouse(k, 23.5, 29.5, ls); else homes.villa(k, 23.5, 29.5, ls); if (rnd() < 0.5) k.place((rnd() - 0.5) * 16, 0, 16.2, Math.PI / 2, this.car(rnd)); });
        }
        // Ahmadi's streets are lined with trees
        if (t.kind === "oil") for (const o of [side, -side]) for (let s = 8; s < total - 8; s += 13) {
          const [tx, tz] = this.beside(st.pts, sl, s, o * (4 + VERGE * 0.6));
          if (this.free({ x: tx, z: tz, yaw: 0, w: 1.2, d: 1.2 }, 0.3)) { this.take({ x: tx, z: tz, yaw: 0, w: 1.6, d: 1.6 }); this.at(tx, tz, 0, 1, () => props.shadeTree(k, Math.floor(rnd() * 1e6))); }
        }
      }
    }
    // the town's own: by the sea, boats and a corniche; in the oil town, palms along the road
    if (t.kind === "port" || t.kind === "seafront" || t.kind === "resort") this.seafront(t, w, len);
    if (t.kind === "oil" || t.kind === "farm" || t.kind === "resort") for (let s = t.s0; s < t.s1; s += 18) for (const side of [-1, 1]) {
      const [x, z] = this.beside(w.pts, len, s, side * (h + 10.4));
      if (clearOfMouths(s, 2) && this.free({ x, z, yaw: 0, w: 1.5, d: 1.5 }, 0.5)) { this.take({ x, z, yaw: 0, w: 2, d: 2 }); this.at(x, z, 0, 1, () => props.datePalm(k, 7 + rnd() * 3, Math.floor(rnd() * 1e6))); }
    }
    const [x, z, dx, dz] = this.beside(w.pts, len, centre, (t.sides[0] ?? 1) * (h + 2));
    this.spots.push({ name: t.name, x, z, heading: Math.atan2(dx, dz) });
  }

  /** where a town meets the sea: a promenade along the shore, boats on the sand, dhows moored off it */
  private seafront(t: TownPlan, w: Way, len: number[]): void {
    const k = this.kit, rnd = rng(t.seed + 7);
    for (let s = t.s0; s < t.s1; s += 64) {
      const [x, z, dx, dz] = along(w.pts, len, s);
      for (const side of [-1, 1]) {
        if (t.sides.includes(side)) continue;
        // (out from the road until the shore)
        let o = w.half + 12;
        while (o < 260 && this.land(x - dz * side * o, z + dx * side * o, 14)) o += 6;
        if (o >= 260 || o < w.half + 16) continue;
        const cx = x - dz * side * (o - 7), cz = z + dx * side * (o - 7);
        const lot: Lot = { x: cx, z: cz, yaw: Math.atan2(dz * side * -1, -dx * side * -1), w: 60, d: 14 };
        if (this.build(lot, () => { marks.corniche(k, 60, t.seed + Math.round(s)); this.life.corniche(60); }, 0.5)) {
          const bx = x - dz * side * (o + 10), bz = z + dx * side * (o + 10);
          if (rnd() < 0.4 && this.land(bx, bz, 1)) this.at(bx, bz, rnd() - 0.5, rnd() - 0.5, () => { k.lod(1); props.fishingBoat(k, Math.floor(rnd() * 99)); });
          const mx = x - dz * side * (o + 60), mz = z + dx * side * (o + 60);
          if (t.kind === "port" && rnd() < 0.5 && !this.land(mx, mz, -20)) this.kit.place(mx, -1.5, mz, rnd() * 6, () => props.dhow(k));
        }
      }
    }
  }

  /** a border post where a highway leaves the country: a canopy over the lanes, booths, barriers, flags */
  private borderPost(b: Plan["borders"][number]): void {
    const k = this.kit, w = this.plan.ways[b.way]!, h = w.half, len = lens(w.pts), total = len[len.length - 1]!;
    const [x, z, dx, dz] = along(w.pts, len, total - 60);
    this.drape.disc(b.x, b.z, h + 10, L_ROAD, ASPHALT);
    this.at(x, z, dx, dz, () => {
      const W = h * 2 + 8;
      k.lod(0);
      k.box(0, 7.2, 0, W, 1.2, 24, "#e9e4d8");
      k.box(0, 8.4, 0, W, 0.5, 24, "#1f7a3c");
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.box(sx * (W / 2 - 0.6), 0, sz * 10, 1, 7.2, 1, "#d8d2c4"); k.solid(sx * (W / 2 - 0.6), sz * 10, 1, 1, 0, 7.2); }
      k.sign(0, 9.8, 12.1, 30, 2.6, { ar: `منفذ ${b.ar}`, en: `${b.name} Border Post`, style: "highway" });
      k.lod(1);
      for (const lx of [-h + 3.2, -1.8, 1.8, h - 3.2]) { k.box(lx, 0, 0, 1.6, 2.6, 3, "#d6d0c2"); k.box(lx, 2.6, 0, 2, 0.2, 3.4, "#1f7a3c"); k.solid(lx, 0, 1.6, 3, 0, 2.6); }
      k.lod(2);
      for (const lx of [-h + 3.2, 1.8]) k.box(lx + 2.2, 1, 6, 3.6, 0.12, 0.12, "#c8102e");
      for (const sx of [-1, 1]) k.place(sx * (W / 2 + 3), 0, 14, 0, () => props.flagpole(k, 12));
    });
    this.spots.push({ name: `${b.name} border`, x: x - dx * 60 + dz * (h + 4), z: z - dz * 60 - dx * (h + 4), heading: Math.atan2(dx, dz) });
  }

  /** along the highways between the towns: a fuel station now and then */
  private roadside(): void {
    const k = this.kit;
    this.plan.ways.forEach((w, i) => {
      if (w.kind !== "highway" || w.ys) return;
      const len = lens(w.pts), total = len[len.length - 1]!;
      for (let s = 3000; s < total - 1500; s += 7000) {
        if (this.plan.towns.some(t => t.way === i && s > t.s0 - 400 && s < t.s1 + 400)) continue;
        const side = 1, [x, z, dx, dz] = this.beside(w.pts, len, s, side * (w.half + 8.4 + 20));
        const lot: Lot = { x, z, yaw: Math.atan2(dz * side, -dx * side), w: 46, d: 33 };
        // (and its sign on the way up to it, for the traffic on its side)
        if (this.build(lot, () => { shops.gasStation(k, 46, 33, (i + Math.round(s)) % 3); this.life.fuel(33); })) this.roadSign(w.pts, len, s - 420, w.half + 2.4, 1, ["fuel"], { scale: 1.6 });
      }
    });
  }
}

/** The plan's ways, smoothed where a town's grid needs them. */
export { curve };

import * as THREE from "three";
import type { Body, PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import { Kit, rng } from "../kit/Kit";
import type { Road } from "./roads";
import { VEHICLES, pickVariant, pickVehicle, vehicleGeometry, type VehicleKind } from "./vehicles";

/**
 * The traffic around the player: Kuwait's vehicles driving the road network, on the right.
 *
 * Vehicles only exist near the `focus` (the player): they appear on roads 160 … 420 m away, more
 * of them on highways and main roads, and are gone beyond 480 m. Each keeps to its lane, follows the
 * road round its bends, keeps its distance from the one ahead, stops for the player standing in its
 * way, and at the end of a road carries on along one that meets it there (or turns round). Scooters
 * weave and slip between the lanes; buses stop at the kerb on main roads now and then.
 *
 * They're drawn as one instanced mesh for each look of each kind. With a physics world, the dozen
 * nearest the player are solid.
 */
export interface TrafficOptions {
  /** the most vehicles at once (90) */
  max?: number;
  /** the same seed and the same calls give the same traffic */
  seed?: number;
  /** if given, the vehicles nearest the focus are solid in it */
  world?: PhysicsWorld;
  /** the ground's height, for roads that don't say their own */
  groundY?: (x: number, z: number) => number;
}

/** vehicles appear this far from the focus, and are gone beyond `GONE`, m */
const NEAR = 160, FAR = 420, GONE = 480;
/** a road's end joins a road passing this near, m */
const JOIN = 14;
/** the ground is kept in squares of this size to find the roads near a point, m */
const CELL = 128;
/** how drivers follow: seconds behind the one ahead, the gap when stopped (m), easy and hardest braking (m/s²) */
const HEADWAY = 1.1, STILL = 2, BRAKE = 3, HARD = 9;
/** the most solid vehicles, and how near the focus they're made solid and let go, m */
const BODIES = 12, SOLID_IN = 40, SOLID_OUT = 55;
/** vehicles for each metre of lane, by the kind of road */
const DENSITY: Record<Road["kind"], number> = { highway: 1 / 45, main: 1 / 55, street: 1 / 120, track: 1 / 600 };
/** which road's traffic goes first where two cross */
const RANK: Record<Road["kind"], number> = { track: 0, street: 1, main: 2, highway: 3 };
/** what drives on each kind of road (besides city or desert): no scooters or buggies on highways, no buses in side streets */
const ALLOW: Record<Road["kind"], (k: VehicleKind) => boolean> = {
  highway: k => k.name !== "scooter",
  main: () => true,
  street: k => k.name !== "bus",
  track: k => k.name !== "bus",
};

/** a road as traffic sees it: its centre line measured out, and who's on it */
class Path {
  readonly n: number;
  readonly x: Float64Array;
  readonly z: Float64Array;
  /** how far along each point is, m */
  readonly cum: Float64Array;
  readonly ys: Float64Array | null;
  readonly len: number;
  readonly lanes: number;
  readonly laneW: number;
  readonly twoWay: boolean;
  /** it knows its own height (otherwise the ground's is asked for) */
  readonly own: boolean;
  /** corners are rounded over this distance either side, m */
  readonly round: number;
  readonly cars: Car[] = [];
  /** where its end (1) and its start (0) lead on to, once looked for */
  readonly links: (Link[] | null)[] = [null, null];
  /** turning round at its end and its start */
  readonly back: (Link | null)[] = [null, null];
  mark = 0;

  constructor(readonly road: Road) {
    const xs: number[] = [], zs: number[] = [], ys: number[] = [];
    road.pts.forEach((p, i) => {
      const m = xs.length;
      if (m && Math.hypot(p[0] - xs[m - 1]!, p[1] - zs[m - 1]!) < 0.01) return;
      xs.push(p[0]); zs.push(p[1]); ys.push(road.ys?.[i] ?? road.y ?? 0);
    });
    this.n = xs.length;
    this.x = Float64Array.from(xs);
    this.z = Float64Array.from(zs);
    this.ys = road.ys ? Float64Array.from(ys) : null;
    this.cum = new Float64Array(Math.max(1, this.n));
    for (let i = 1; i < this.n; i++) this.cum[i] = this.cum[i - 1]! + Math.hypot(xs[i]! - xs[i - 1]!, zs[i]! - zs[i - 1]!);
    this.len = this.cum[this.n - 1] ?? 0;
    this.lanes = Math.max(1, Math.round(road.lanes) || 1);
    this.twoWay = !road.oneWay;
    this.laneW = road.width / (this.lanes * (this.twoWay ? 2 : 1));
    this.own = !!road.ys || road.y !== undefined;
    this.round = Math.min(12, Math.max(4, road.width * 0.6));
  }

  /** how far right of the centre line (seen along the points) a lane's middle is, for traffic going `dir` */
  offset(dir: number, lane: number): number {
    return this.twoWay ? dir * (lane + 0.5) * this.laneW : (lane + 0.5) * this.laneW - this.road.width / 2;
  }
}

/**
 * Where roads' ends meet. One approach's traffic crosses at a time (or two facing each other, both going
 * straight on); whoever's waiting gets the next turn.
 */
interface Junction {
  x: number;
  z: number;
  /** how many are crossing now; the road they came off, which way along it, and their heading */
  inside: number;
  from: Path | null;
  dir: number;
  hx: number;
  hz: number;
  /** all of them are going straight on; some came the other way */
  straight: boolean;
  mixed: boolean;
  /** who's next (and the step they last said so) */
  claim: Car | null;
  claimAt: number;
}

/** a way on from a road's end: onto `path`, going `dir`, arriving `entry` metres along it */
interface Link {
  path: Path;
  dir: number;
  entry: number;
  /** the junction it crosses, the end of the road it leaves, and how far round that the junction reaches */
  junction: Junction | null;
  ex: number;
  ez: number;
  reach: number;
  /** which way it turns: 1 right, −1 left */
  side: number;
  /** the turn starts this far before the end of the road it leaves, and comes out this far along the new one */
  lead: number;
  adv: number;
  /** 1 straight on … 0 a square turn … −1 back the way it came */
  straight: number;
  /** how likely it's taken, and how fast, m/s */
  w: number;
  vt: number;
}

interface Piece { path: Path; s0: number; s1: number; w: number }
interface Cell { pieces: Piece[]; w: number }
interface Fleet { mesh: THREE.InstancedMesh; n: number }
interface Solid { body: Body | null; car: Car | null }

class Car {
  alive = false;
  kind: VehicleKind = VEHICLES[0]!;
  fleet: Fleet | null = null;
  path: Path | null = null;
  /** 1 along the road's points, −1 against them */
  dir = 1;
  lane = 0;
  /** metres along the road, the piece of it that's on, and metres right of its centre line */
  s = 0;
  seg = 0;
  lat = 0;
  /** the strip of road it takes up, from and to (metres right of the centre line): its lane too, while it's moving over to it */
  lo = 0;
  hi = 0;
  /** speed, m/s, and how the driver is: keenness (× the road's speed), pull-away (m/s²) */
  v = 0;
  keen = 1;
  accel = 2;
  /** where it's drawn: position, heading (a unit vector), climb (rise per metre forward) */
  x = 0; y = 0; z = 0;
  hx = 0; hz = 1;
  slope = 0;
  /** sideways speed, smoothed, m/s */
  lv = 0;
  /** what it'll do at the end of the road: 0 undecided, 1 take `link`, 2 drive off and vanish */
  plan = 0;
  link: Link | null = null;
  /** how far before the end of its road it starts into that link (further, in an inside lane turning right) */
  lead = 0;
  /** the junction it has its turn at */
  jn: Junction | null = null;
  /** turning from one road to another: along a curve (four points: x, z each), `tu` of the way, `tl` metres long */
  turning = false;
  readonly curve = new Float64Array(8);
  tu = 0;
  tl = 1;
  entry = 0;
  turnV = Infinity;
  y0 = 0; y1 = 0;
  /** seconds it's been held up by a vehicle across its way, how long before it pushes through, and seconds of pushing left */
  wait = 0;
  patience = 4;
  push = 0;
  /** who goes first where ways cross: the bigger road's traffic, and through traffic before turning traffic */
  pri = 0;
  /** seconds stuck behind something slow */
  stuck = 0;
  /** a scooter's weave (where in it, and how fast), and whether it's slipping past a queue */
  phase = 0;
  sway = 0.7;
  filter = false;
  /** a bus: metres to its next stop, 0 driving / 1 pulling in / 2 stopped, seconds left there */
  kerb = false;
  stopIn = 0;
  halt = 0;
  dwell = 0;
  /** which solid body it has (−1: none) */
  solid = -1;
}

// what the path lookups hand back (kept here so a frame makes nothing new)
let PX = 0, PY = 0, PZ = 0;
let OX = 0, OY = 0, OZ = 0, OTX = 0, OTZ = 1, OSL = 0;
const POS = { x: 0, y: 0, z: 0 }, ROT = { x: 0, y: 0, z: 0, w: 1 }, SIZE = { x: 1, y: 1, z: 1 };

const cellKey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);

/** The point `s` metres along a path (straight on past either end), into PX, PY, PZ; returns the piece it's on. */
function along(p: Path, s: number, hint: number): number {
  const c = p.cum, last = p.n - 2;
  let i = hint < 0 ? 0 : hint > last ? last : hint;
  while (i < last && s > c[i + 1]!) i++;
  while (i > 0 && s < c[i]!) i--;
  const t = (s - c[i]!) / (c[i + 1]! - c[i]!);
  PX = p.x[i]! + (p.x[i + 1]! - p.x[i]!) * t;
  PZ = p.z[i]! + (p.z[i + 1]! - p.z[i]!) * t;
  if (p.ys) { const u = t < 0 ? 0 : t > 1 ? 1 : t; PY = p.ys[i]! + (p.ys[i + 1]! - p.ys[i]!) * u; } else PY = p.road.y ?? 0;
  return i;
}

/**
 * Where something `s` metres along a path and `lat` right of its centre line is (OX, OY, OZ), which
 * way the path runs there (OTX, OTZ) and how it climbs (OSL), with the corners rounded off.
 */
function pose(p: Path, s: number, lat: number, hint: number): number {
  const a = p.round;
  const i = along(p, s - a, hint);
  const ax = PX, ay = PY, az = PZ;
  const j = along(p, s + a, i);
  let tx = PX - ax, tz = PZ - az;
  const l = Math.hypot(tx, tz);
  if (l > 1e-6) { tx /= l; tz /= l; }
  else { const sl = p.cum[j + 1]! - p.cum[j]!; tx = (p.x[j + 1]! - p.x[j]!) / sl; tz = (p.z[j + 1]! - p.z[j]!) / sl; }
  OX = (ax + PX) / 2 - tz * lat;
  OZ = (az + PZ) / 2 + tx * lat;
  OY = (ay + PY) / 2;
  OTX = tx; OTZ = tz;
  OSL = (PY - ay) / (2 * a);
  return i;
}

/** How hard a driver doing `v` brakes for something `gap` metres ahead doing `vl` (0 or less, m/s²). */
function follow(v: number, gap: number, vl: number, c: Car, still = STILL): number {
  const want = still + Math.max(0, v * HEADWAY + v * (v - vl) / (2 * Math.sqrt(c.accel * BRAKE)));
  const g = gap > 0.05 ? gap : 0.05;
  return -c.accel * want * want / (g * g);
}

/** Work out the strip of road a vehicle takes up, its lane's middle being at `mid`. */
function span(c: Car, mid: number): void {
  const h = c.kind.width / 2;
  if (h < 0.5) { c.lo = c.lat - h; c.hi = c.lat + h; }
  else { c.lo = Math.min(c.lat, mid) - h; c.hi = Math.max(c.lat, mid) + h; }
}

/** The lane a vehicle takes on the road a link leads to: the inside one turning round, the kerb one for a bus, else its own. */
function laneOn(c: Car, link: Link): number {
  const lanes = link.path.lanes;
  return link.straight < -0.5 ? 0 : c.kerb ? lanes - 1 : Math.min(c.lane, lanes - 1);
}

export class Traffic {
  private readonly max: number;
  private readonly world: PhysicsWorld | null;
  private readonly groundY: ((x: number, z: number) => number) | null;
  private readonly random: () => number;
  private readonly paths: Path[] = [];
  private readonly cells = new Map<number, Cell>();
  private readonly cars: Car[] = [];
  private readonly fleets: Fleet[] = [];
  private readonly fleetOf = new Map<number, Fleet>();
  private readonly solids: Solid[] = [];
  private readonly junctions = new Map<number, Junction[]>();
  private step = 0;
  /** the squares of ground near the focus, and what they add up to in vehicles */
  private readonly around: Cell[] = [];
  private aroundN = 0;
  private aroundW = 0;
  private readonly found: { x: number; y: number; z: number; yaw: number; kind: VehicleKind }[] = [];
  private readonly foundPool: { x: number; y: number; z: number; yaw: number; kind: VehicleKind }[] = [];
  private alive = 0;
  private stamp = 0;
  private began = false;
  private lastX = 0;
  private lastZ = 0;
  private spawnIn = 0;

  constructor(private readonly scene: THREE.Scene, roads: Road[], opts: TrafficOptions = {}) {
    this.max = Math.max(0, Math.floor(opts.max ?? 90));
    this.world = opts.world ?? null;
    this.groundY = opts.groundY ?? null;
    this.random = rng(opts.seed ?? 965);
    for (let i = 0; i < this.max; i++) this.cars.push(new Car());
    for (let i = 0; i < BODIES; i++) this.solids.push({ body: null, car: null });
    for (const road of roads) {
      const p = new Path(road);
      if (p.n < 2 || p.len < 2 || !(road.width > 0)) continue;
      this.paths.push(p);
      // cut into pieces, each filed under the square of ground its middle is in
      const count = Math.max(1, Math.ceil(p.len / (CELL / 2))), each = p.len / count;
      const rate = DENSITY[road.kind] * p.lanes * (p.twoWay ? 2 : 1);
      for (let k = 0; k < count; k++) {
        along(p, (k + 0.5) * each, 0);
        const key = cellKey(Math.floor(PX / CELL), Math.floor(PZ / CELL));
        let cell = this.cells.get(key);
        if (!cell) this.cells.set(key, cell = { pieces: [], w: 0 });
        cell.pieces.push({ path: p, s0: k * each, s1: (k + 1) * each, w: each * rate });
        cell.w += each * rate;
      }
    }
  }

  /** how many vehicles there are now */
  get count(): number {
    return this.alive;
  }

  /** Move the traffic on by `dt` seconds, around `focus` (the player). */
  update(dt: number, focus: THREE.Vector3): void {
    const fx = focus.x, fy = focus.y, fz = focus.z;
    // (the first time, and after the player's been moved a long way at once, the roads fill up closer in)
    const fresh = !this.began || (fx - this.lastX) ** 2 + (fz - this.lastZ) ** 2 > 150 * 150;
    this.began = true;
    this.lastX = fx; this.lastZ = fz;
    if (dt > 0.1) dt = 0.1;
    this.step++;
    if (dt > 0) for (const c of this.cars) if (c.alive) this.drive(c, dt, fx, fy, fz);
    this.spawnIn -= dt;
    if (fresh || this.spawnIn <= 0) {
      this.spawnIn = 0.2;
      this.populate(fx, fz, fresh);
    }
    this.draw();
    if (this.world && dt > 0) this.solidify(dt, fx, fz);
  }

  /** The vehicles within `r` of a point (the list and what's in it are used again by the next call: copy what you keep). */
  near(x: number, z: number, r: number): { x: number; y: number; z: number; yaw: number; kind: VehicleKind }[] {
    const out = this.found, pool = this.foundPool;
    out.length = 0;
    for (const c of this.cars) {
      if (!c.alive || (c.x - x) ** 2 + (c.z - z) ** 2 > r * r) continue;
      const n = out.length, o = pool[n] ?? (pool[n] = { x: 0, y: 0, z: 0, yaw: 0, kind: c.kind });
      o.x = c.x; o.y = c.y; o.z = c.z; o.yaw = Math.atan2(c.hx, c.hz); o.kind = c.kind;
      out.push(o);
    }
    return out;
  }

  dispose(): void {
    for (const c of this.cars) if (c.alive) this.remove(c);
    for (const s of this.solids) this.release(s);
    for (const f of this.fleets) {
      this.scene.remove(f.mesh);
      f.mesh.geometry.dispose();
      f.mesh.dispose();
    }
    this.fleets.length = 0;
    this.fleetOf.clear();
  }

  // ---- driving -----------------------------------------------------------------------------------

  private ground(p: Path, x: number, z: number, own: number): number {
    return p.own ? own : this.groundY ? this.groundY(x, z) : 0;
  }

  private drive(c: Car, dt: number, fx: number, fy: number, fz: number): void {
    const p = c.path!, kind = c.kind, L = kind.length, W = kind.width, slim = W < 1;
    const d2 = (c.x - fx) ** 2 + (c.z - fz) ** 2;
    if (d2 > GONE * GONE) { this.remove(c); return; }
    const end = c.dir > 0 ? p.len : 0;
    if (!c.turning && c.plan === 0 && (end - c.s) * c.dir < 50) this.decide(c, d2);
    const link = c.turning ? null : c.link;
    c.pri = RANK[p.road.kind] * 2 + (c.turning || link ? 0 : 1);
    let toTurn = c.turning ? Infinity : (end - c.s) * c.dir - (link ? c.lead : 0);

    // how fast it would go with nothing in the way: slower into a turn
    let v0 = Math.max(1, p.road.speed * kind.speed * c.keen);
    const vt = c.turning ? c.turnV : link ? link.vt : Infinity;
    if (vt < v0) v0 = Math.min(v0, c.turning ? vt : Math.sqrt(vt * vt + 3.6 * Math.max(0, toTurn)));
    // what's in the way: `brake` the hardest it makes the driver brake, `room` how far it may still go
    let brake = 0, room = Infinity, held = false;
    // (kept waiting too long, it stops giving way to all but what's right on top of it)
    const pushing = c.push > 0, stop = c.v * c.v / (2 * HARD);
    if (pushing) c.push -= dt;

    // the one ahead on the same road (anything it would touch, whatever lane that's in)
    let mid = p.offset(c.dir, c.lane);
    let leader: Car | null = null, gap = Infinity, laneGap = Infinity, laneV = 0, beside = false;
    for (const o of p.cars) {
      if (o === c || o.dir !== c.dir) continue;
      const ds = (o.s - c.s) * c.dir;
      if (ds > 160) continue;
      const g = ds - (L + o.kind.length) / 2, m = slim || o.kind.width < 1 ? 0.05 : 0.2;
      const inLane = slim && o.lo < mid + W / 2 + m && o.hi > mid - W / 2 - m;
      if (ds <= 0) {
        // (a scooter alongside something in its lane stays out at the edge till it's well past)
        if (inLane && -ds - (L + o.kind.length) / 2 < 2) beside = true;
        continue;
      }
      if (g < gap && c.lo < o.hi + m && o.lo < c.hi + m) { gap = g; leader = o; }
      if (inLane && g < laneGap) { laneGap = g; laneV = o.v; }
    }
    if (leader) {
      brake = Math.min(brake, follow(c.v, gap, leader.v, c));
      room = Math.min(room, gap - 0.4);
      if (gap < 30 && leader.v < v0 * 0.7 && c.v < v0 * 0.8) c.stuck += dt; else if (c.stuck > 0) c.stuck = Math.max(0, c.stuck - dt);
    } else if (c.stuck > 0) c.stuck = Math.max(0, c.stuck - dt);
    if (slim) {
      if (laneGap < 16 && laneV < v0 * 0.75) c.filter = true; else if (laneGap > 24 && !beside) c.filter = false;
    } else if (c.stuck > 2.5 && p.lanes > 1 && !c.turning && !c.kerb && toTurn > 80) {
      c.stuck = 1;
      this.overtake(c);
      mid = p.offset(c.dir, c.lane);
    }

    const hx = c.hx, hz = c.hz;
    // the road it's about to join: fall in behind what's on it, give way to what's coming along it,
    // and wait its turn at the junction (with its nose at the line)
    const jn = c.jn ?? (link ? link.junction : null);
    if (link) {
      const B = link.path, d = link.dir, mine = link.entry - d * (c.tl + toTurn);
      const since = pushing ? 0.8 : 2, clear = pushing ? 3 : 6;
      const lat = B.offset(d, laneOn(c, link));
      let wait = false;
      for (const o of B.cars) {
        if (o === c || o.dir !== d || o.lo > lat + W / 2 + 0.2 || o.hi < lat - W / 2 - 0.2) continue;
        const ds = (o.s - mine) * d, half = (L + o.kind.length) / 2;
        if (ds > half + 2) {
          if (ds < 160) brake = Math.min(brake, follow(c.v, ds - half, o.v, c));
          // (no room to come out the other side: don't go in)
          const past = (o.s - link.entry) * d;
          if (o.v < 1.5 && past < half + 3 && past > -(c.tl + half)) wait = true;
        } else if (ds > -(o.v * since + clear + half)) wait = true;
      }
      const j = link.junction;
      if (j) {
        // (only the front of the queue takes a turn: one held up behind another mustn't hold the junction)
        const close = toTurn < 8 + L / 2 + stop * 1.5, front = !leader || leader.jn === j;
        if (close && !wait && this.passing(c, link, pushing)) wait = true;
        if (c.jn === j) { if (wait || !close || !front) this.leave(c); }
        else if (close && front) { if (wait || !this.free(j, c, link)) wait = true; else this.enter(j, c, link); }
      }
      const line = toTurn - L / 2 - 0.5;
      // (unless it's too late to stop there)
      if (wait && line + 0.2 > stop) {
        brake = Math.min(brake, follow(c.v, line, 0, c, 0.5));
        room = Math.min(room, line + 0.2);
        held = true;
      }
    }

    // the player standing in the way
    {
      const rx = fx - c.x, rz = fz - c.z, f = rx * hx + rz * hz;
      if (f > 0 && Math.abs(rz * hx - rx * hz) < W / 2 + 0.55 && Math.abs(fy - c.y) < 3) {
        const g = f - L / 2 - 0.4;
        if (g < 9 + c.v * c.v / 10) {
          brake = Math.min(brake, follow(c.v, g, 0, c, 1.5));
          room = Math.min(room, g - 0.9);
        }
      }
    }

    // anything else across its way (at junctions, mostly)
    {
      const look = 14 + c.v * c.v / 5;
      for (const o of this.cars) {
        if (!o.alive || o === c) continue;
        const same = o.path === p && o.dir === c.dir;
        if (same && !c.turning && !o.turning) continue;
        const rx = o.x - c.x, rz = o.z - c.z, far = rx * rx + rz * rz;
        if (far > 6400 || Math.abs(o.y - c.y) > 3) continue;
        const dot = hx * o.hx + hz * o.hz, ol = o.kind.length, ow = o.kind.width;
        if (!same && !c.turning && dot > -0.75 && dot < 0.75 && !(jn && (o.jn === jn || (o.link && o.link.junction === jn)))) {
          // their ways cross: whoever has the bigger road goes first, or whoever gets there first
          const cr = hx * o.hz - hz * o.hx, mine = (rx * o.hz - rz * o.hx) / cr - (L + ow) / 2 - 0.3, b = (rx * hz - rz * hx) / cr, its = b - (ol + W) / 2 - 0.3;
          if (mine > stop + 1 && mine < look && b + (ol + W) / 2 > 0 && its < 15 + o.v * 5) {
            const tm = mine / Math.max(c.v, 2), to = its / Math.max(o.v, 2);
            // (and nobody goes in without room to come out the other side)
            const jam = leader !== null && leader.v < 1.5 && gap < mine + L + ow + 1.5;
            const first = o.pri > c.pri || (o.pri === c.pri && (to < tm || (to === tm && o.keen > c.keen)));
            if (o.v > 0.5 ? its < -0.5 || (pushing ? to < 1.5 : first && to < tm + 3 + (L + ow + 2) / Math.max(c.v, 3)) : jam || (its < -0.5 && !pushing)) {
              brake = Math.min(brake, follow(c.v, mine - 1.2, 0, c, 0.5));
              room = Math.min(room, mine - 1);
              held = true;
            }
          }
        }
        if (far > look * look) continue;
        const f = rx * hx + rz * hz;
        if (f <= 0 || (dot < -0.35 && !o.turning)) continue;
        const ad = Math.abs(dot);
        if (Math.abs(rz * hx - rx * hz) > (W + ad * ow + (1 - ad) * ol) / 2 + 0.25) continue;
        const g = f - (L + ad * ol + (1 - ad) * ow) / 2;
        if (g < -1.5) continue;
        // (a jam of stopped traffic across its way: in the end it goes through)
        if (pushing && o.v < 0.3 && ad < 0.75) continue;
        brake = Math.min(brake, follow(c.v, g, dot > 0 ? o.v * dot : 0, c));
        room = Math.min(room, g - 0.3);
        held = true;
      }
    }
    if (held && c.v < 0.5) {
      c.wait += dt;
      if (c.wait > c.patience) { c.wait = 0; c.push = 4; }
    } else if (c.wait > 0) c.wait = Math.max(0, c.wait - dt * 0.5);

    // a bus's stops
    if (c.kerb) {
      if (c.halt === 0 && p.road.kind === "main" && !c.turning) {
        c.stopIn -= c.v * dt;
        if (c.stopIn <= 0 && toTurn > 60) c.halt = 1;
      } else if (c.halt === 1 && c.v < 0.2) {
        c.halt = 2;
        c.dwell = 6;
      } else if (c.halt === 2) {
        c.dwell -= dt;
        if (c.dwell <= 0) { c.halt = 0; c.stopIn = 180 + this.random() * 320; }
      }
    }

    // speed up or slow down, and go
    const r = c.v / v0;
    let acc = c.accel * (1 - r * r * r * r) + brake;
    if (c.halt === 1) acc = Math.min(acc, -1.5);
    acc = acc < -HARD ? -HARD : acc;
    let v = c.halt === 2 ? 0 : Math.max(0, c.v + acc * dt), move = v * dt;
    if (move > room) { move = room > 0 ? room : 0; v = move / dt; }
    c.v = v;

    const y = c.y;
    if (c.turning) {
      c.tu += move / c.tl;
      if (c.tu < 1) {
        const b = c.curve, u = c.tu, w = 1 - u;
        const k0 = w * w * w, k1 = 3 * w * w * u, k2 = 3 * w * u * u, k3 = u * u * u;
        c.x = k0 * b[0]! + k1 * b[2]! + k2 * b[4]! + k3 * b[6]!;
        c.z = k0 * b[1]! + k1 * b[3]! + k2 * b[5]! + k3 * b[7]!;
        const tx = w * w * (b[2]! - b[0]!) + 2 * w * u * (b[4]! - b[2]!) + u * u * (b[6]! - b[4]!);
        const tz = w * w * (b[3]! - b[1]!) + 2 * w * u * (b[5]! - b[3]!) + u * u * (b[7]! - b[5]!);
        const tl = Math.hypot(tx, tz);
        if (tl > 1e-4) { c.hx = tx / tl; c.hz = tz / tl; }
        c.s = c.entry - c.dir * w * c.tl;
        c.y = this.ground(p, c.x, c.z, c.y0 + (c.y1 - c.y0) * u);
        if (move > 0.02) c.slope += ((c.y - y) / move - c.slope) * 0.3;
        return;
      }
      c.turning = false;
      this.leave(c);
      c.s = c.entry;
      c.lv = 0;
      move = 0;
    }
    c.s += c.dir * move;
    // across the road: to its lane (a scooter weaves, or rides the lane's edge past a queue; a bus hugs the kerb at a stop)
    const right = p.twoWay ? c.dir : 1;
    let want = mid;
    if (slim) {
      c.phase += dt * c.sway;
      if (!c.filter) want += Math.sin(c.phase) * 0.26 * p.laneW;
      else want += right * (c.lane + 1 < p.lanes ? p.laneW / 2 : c.lane > 0 ? -p.laneW / 2 : p.laneW / 2 - 0.3);
    }
    if (c.halt) want += right * Math.max(0, p.laneW / 2 - W / 2 - 0.15);
    const most = (slim ? 1.8 : 1.2) * dt * Math.min(1, v / 4), dl = want - c.lat;
    const step = dl > most ? most : dl < -most ? -most : dl;
    c.lat += step;
    span(c, mid);
    c.lv += (step / dt - c.lv) * Math.min(1, dt * 6);
    c.seg = pose(p, c.s, c.lat, c.seg);
    c.x = OX; c.z = OZ;
    const fwd = c.dir * Math.max(v, 2);
    const ax = OTX * fwd - OTZ * c.lv, az = OTZ * fwd + OTX * c.lv, al = Math.hypot(ax, az);
    c.hx = ax / al; c.hz = az / al;
    c.y = this.ground(p, OX, OZ, OY);
    if (p.own) c.slope = OSL * c.dir; else if (move > 0.02) c.slope += ((c.y - y) / move - c.slope) * 0.3;

    // the end of the road
    toTurn = (end - c.s) * c.dir - (c.link ? c.lead : 0);
    if (toTurn <= 0) {
      if (c.link) this.turn(c, c.link); else this.remove(c);
    }
  }

  /** Move over a lane, if there's room, to get by something slow. */
  private overtake(c: Car): void {
    const p = c.path!;
    for (const lane of [c.lane - 1, c.lane + 1]) {
      if (lane < 0 || lane >= p.lanes) continue;
      const lat = p.offset(c.dir, lane), h = c.kind.width / 2 + 0.2;
      let free = true;
      for (const o of p.cars) {
        if (o === c || o.dir !== c.dir || o.lo > lat + h || o.hi < lat - h) continue;
        const ds = (o.s - c.s) * c.dir, half = (c.kind.length + o.kind.length) / 2;
        if (ds > -(o.v * 1.2 + 6 + half) && ds < c.v + 6 + half) { free = false; break; }
      }
      if (free) { c.lane = lane; span(c, lat); return; }
    }
  }

  /** Near the end of its road: choose where to go on to. */
  private decide(c: Car, d2: number): void {
    const p = c.path!, e = c.dir > 0 ? 1 : 0;
    const links = p.links[e] ?? (p.links[e] = this.linksFrom(p, e));
    // (turns are made from the lane on that side, mostly)
    const right = c.lane === p.lanes - 1 ? 1 : 0.04, left = c.lane === 0 ? 1 : 0.04;
    let total = 0;
    for (const l of links) total += l.w * (l.straight > 0.75 ? 1 : l.side > 0 ? right : left);
    if (total > 0) {
      let at = this.random() * total;
      for (const l of links) { at -= l.w * (l.straight > 0.75 ? 1 : l.side > 0 ? right : left); if (at < 0 || l === links[links.length - 1]) { c.link = l; break; } }
      // (a right turn from a lane out from the middle starts sooner: the lane's own corner is that much short of the road's)
      const l = c.link!, out = c.lat * (p.twoWay ? c.dir : 1);
      c.lead = l.side <= 0 || l.straight > 0.75 || out <= 0 ? l.lead : Math.min(14, p.len * 0.4, l.lead + out * Math.min(1.5, Math.sqrt((1 - l.straight) / (1 + l.straight))));
      c.plan = 1;
      this.foresee(c, l, e);
    } else if (p.twoWay && d2 < NEAR * NEAR && p.len > 20) {
      // a dead end with the player about: turn round (out of sight, it just goes)
      const endS = e ? p.len : 0;
      c.link = p.back[e] ?? (p.back[e] = { path: p, dir: -c.dir, entry: endS - c.dir * 6, junction: null, ex: 0, ez: 0, reach: 0, side: -1, lead: 0, adv: 6, straight: -1, w: 1, vt: 3 });
      c.lead = 0;
      c.plan = 1;
      this.foresee(c, c.link, e);
    } else c.plan = 2;
  }

  /** Where a road's end (`e` 1) or start (0) leads: the roads that start, end or pass within reach of it. */
  private linksFrom(p: Path, e: number): Link[] {
    const out: Link[] = [], i0 = e ? p.n - 1 : 0, i1 = e ? p.n - 2 : 1;
    const ex = p.x[i0]!, ez = p.z[i0]!;
    let hx = ex - p.x[i1]!, hz = ez - p.z[i1]!;
    const hl = Math.hypot(hx, hz) || 1;
    hx /= hl; hz /= hl;
    const stamp = ++this.stamp, cx = Math.floor(ex / CELL), cz = Math.floor(ez / CELL);
    p.mark = stamp;
    const met: { q: Path; at: number; dist: number }[] = [];
    for (let gz = cz - 1; gz <= cz + 1; gz++) for (let gx = cx - 1; gx <= cx + 1; gx++) {
      const cell = this.cells.get(cellKey(gx, gz));
      if (!cell) continue;
      for (const piece of cell.pieces) {
        const q = piece.path;
        if (q.mark === stamp) continue;
        q.mark = stamp;
        // the nearest it comes
        let best = Infinity, at = 0;
        for (let i = 0; i < q.n - 1; i++) {
          const sx = q.x[i + 1]! - q.x[i]!, sz = q.z[i + 1]! - q.z[i]!, l2 = sx * sx + sz * sz;
          let t = ((ex - q.x[i]!) * sx + (ez - q.z[i]!) * sz) / l2;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const d = (q.x[i]! + sx * t - ex) ** 2 + (q.z[i]! + sz * t - ez) ** 2;
          if (d < best) { best = d; at = q.cum[i]! + Math.sqrt(l2) * t; }
        }
        if (best <= JOIN * JOIN) met.push({ q, at, dist: Math.sqrt(best) });
      }
    }
    if (!met.length) return out;
    // the junction's edge: traffic waits there, and starts its turn from there
    let lead = 0, reach = 0;
    for (const m of met) { lead = Math.max(lead, m.q.road.width / 2 - m.dist); reach = Math.max(reach, m.q.road.width / 2 + m.dist + 2); }
    lead = Math.max(0, Math.min(12, p.len * 0.4, lead));
    const junction = this.junctionAt(ex, ez);
    for (const { q, at } of met) {
      for (const d of [1, -1]) {
        if (d < 0 && !q.twoWay) continue;
        const room = d > 0 ? q.len - at : at;
        if (room < 12) continue;
        const adv = Math.min(lead + 7, room - 1);
        along(q, at, 0);
        const bx = PX, bz = PZ;
        along(q, at + d * adv, 0);
        const tl = Math.hypot(PX - bx, PZ - bz) || 1, straight = ((PX - bx) * hx + (PZ - bz) * hz) / tl;
        if (straight < -0.5) continue;
        const side = hx * (PZ - bz) - hz * (PX - bx) < 0 ? -1 : 1;
        out.push({ path: q, dir: d, entry: at + d * adv, junction, ex, ez, reach, side, lead, adv, straight, w: straight > 0.75 ? 5 : 1, vt: straight > 0.75 ? Infinity : 5.5 });
      }
    }
    return out;
  }

  /** The junction at a road's end: the one already known within 20 m, or a new one. */
  private junctionAt(x: number, z: number): Junction {
    const cx = Math.floor(x / 32), cz = Math.floor(z / 32);
    for (let gz = cz - 1; gz <= cz + 1; gz++) for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (const j of this.junctions.get(cellKey(gx, gz)) ?? []) if ((j.x - x) ** 2 + (j.z - z) ** 2 < 400) return j;
    }
    const j: Junction = { x, z, inside: 0, from: null, dir: 1, hx: 0, hz: 1, straight: true, mixed: false, claim: null, claimAt: 0 };
    const key = cellKey(cx, cz), list = this.junctions.get(key);
    if (list) list.push(j); else this.junctions.set(key, [j]);
    return j;
  }

  /** May this vehicle cross the junction now? If not, and nobody's ahead of it for the next turn, it is. */
  private free(j: Junction, c: Car, link: Link): boolean {
    const other = j.claim !== null && j.claim !== c && j.claim.alive && this.step - j.claimAt <= 2;
    let ok = !other;
    if (ok && j.inside > 0) {
      const straight = link.straight > 0.75;
      ok = j.from === c.path && j.dir === c.dir ? !j.mixed || straight : j.straight && straight && c.hx * j.hx + c.hz * j.hz < -0.7;
    }
    if (!ok && !other) { j.claim = c; j.claimAt = this.step; }
    return ok;
  }

  private enter(j: Junction, c: Car, link: Link): void {
    const straight = link.straight > 0.75;
    if (j.inside === 0) { j.from = c.path; j.dir = c.dir; j.hx = c.hx; j.hz = c.hz; j.straight = straight; j.mixed = false; }
    else {
      if (!straight) j.straight = false;
      if (j.from !== c.path || j.dir !== c.dir) j.mixed = true;
    }
    j.inside++;
    c.jn = j;
    if (j.claim === c) j.claim = null;
  }

  private leave(c: Car): void {
    if (c.jn) c.jn.inside--;
    c.jn = null;
  }

  /** Is traffic that doesn't stop at this junction (it's on a road running through it) about to pass? */
  private passing(c: Car, link: Link, pushing: boolean): boolean {
    const j = link.junction, p = c.path;
    for (const o of this.cars) {
      if (!o.alive || o === c || o.jn === j || (o.link && o.link.junction === j) || (o.path === p && o.dir === c.dir)) continue;
      const jx = link.ex - o.x, jz = link.ez - o.z, al = jx * o.hx + jz * o.hz;
      if (al < -(o.kind.length / 2 + link.reach) || al > (pushing ? 4 + o.v * 1.2 : 10 + o.v * 3) + link.reach) continue;
      if (Math.abs(jx * o.hz - jz * o.hx) < link.reach && Math.abs(o.y - c.y) < 3) return true;
    }
    return false;
  }

  /** Having chosen a link: work out how long the turn into it will be (to judge the traffic it'll join). */
  private foresee(c: Car, link: Link, e: number): void {
    const p = c.path!;
    pose(p, (e ? p.len : 0) - c.dir * c.lead, c.lat, c.seg);
    this.curve(c, link, OX, OZ, OTX * c.dir, OTZ * c.dir);
  }

  /** The curve from a place and heading on one road to a vehicle's lane on the next (leaves that lane's pose in OX …). */
  private curve(c: Car, link: Link, x: number, z: number, hx0: number, hz0: number): number {
    const B = link.path, d = link.dir, seg = pose(B, link.entry, B.offset(d, laneOn(c, link)), 0);
    const hx = OTX * d, hz = OTZ * d, dist = Math.hypot(OX - x, OZ - z);
    const k = link.straight < -0.5 ? Math.max(4, dist) : Math.min(12, Math.max(1, dist * 0.4));
    const b = c.curve;
    b[0] = x; b[1] = z;
    b[2] = x + hx0 * k; b[3] = z + hz0 * k;
    b[4] = OX - hx * k; b[5] = OZ - hz * k;
    b[6] = OX; b[7] = OZ;
    c.tl = Math.max(1, (dist + 2 * k + Math.hypot(b[4] - b[2], b[5] - b[3])) / 2);
    return seg;
  }

  /** Leave this road for the next, along a curve from where it is to its lane there. */
  private turn(c: Car, link: Link): void {
    const from = c.path!, B = link.path, d = link.dir;
    if (link.junction && c.jn !== link.junction) { this.leave(c); this.enter(link.junction, c, link); }
    const lane = laneOn(c, link), lat = B.offset(d, lane);
    const seg = this.curve(c, link, c.x, c.z, c.hx, c.hz);
    if (from !== B) {
      from.cars.splice(from.cars.indexOf(c), 1);
      B.cars.push(c);
      c.path = B;
    }
    c.dir = d; c.lane = lane; c.lat = lat; c.seg = seg;
    span(c, lat);
    c.entry = link.entry;
    c.s = link.entry - d * c.tl;
    c.tu = 0;
    c.turning = true;
    c.turnV = link.vt;
    c.y0 = c.y; c.y1 = OY;
    c.plan = 0; c.link = null;
    c.filter = false; c.stuck = 0; c.halt = 0;
  }

  // ---- coming and going --------------------------------------------------------------------------

  private remove(c: Car): void {
    const list = c.path!.cars;
    list.splice(list.indexOf(c), 1);
    this.leave(c);
    c.alive = false;
    c.path = null; c.link = null;
    this.alive--;
  }

  /** Keep as many vehicles about as the roads near the focus carry. */
  private populate(fx: number, fz: number, fresh: boolean): void {
    const reach = FAR + CELL * 0.75;
    let n = 0, total = 0;
    for (let cz = Math.floor((fz - reach) / CELL); cz <= Math.floor((fz + reach) / CELL); cz++) {
      for (let cx = Math.floor((fx - reach) / CELL); cx <= Math.floor((fx + reach) / CELL); cx++) {
        const cell = this.cells.get(cellKey(cx, cz));
        if (!cell || ((cx + 0.5) * CELL - fx) ** 2 + ((cz + 0.5) * CELL - fz) ** 2 > reach * reach) continue;
        this.around[n++] = cell;
        total += cell.w;
      }
    }
    this.aroundN = n; this.aroundW = total;
    const want = Math.min(this.max, Math.round(total));
    for (let tries = fresh ? this.max * 4 : 6; tries > 0 && this.alive < want; tries--) this.spawn(fx, fz, fresh ? 50 : NEAR);
  }

  /** Try to put one more vehicle on a road, no nearer the focus than `nearest`. */
  private spawn(fx: number, fz: number, nearest: number): boolean {
    const rnd = this.random;
    let at = rnd() * this.aroundW, cell = this.around[0]!;
    for (let i = 0; i < this.aroundN; i++) { cell = this.around[i]!; at -= cell.w; if (at < 0) break; }
    at = rnd() * cell.w;
    let piece = cell.pieces[0]!;
    for (const q of cell.pieces) { piece = q; at -= q.w; if (at < 0) break; }
    const p = piece.path, kind = pickVehicle(rnd(), p.road.kind === "track" ? "desert" : "city", ALLOW[p.road.kind]);
    const variant = pickVariant(kind, rnd()), s = piece.s0 + rnd() * (piece.s1 - piece.s0);
    const slow = kind.speed < 0.82 || kind.width < 1;
    const lane = slow ? p.lanes - 1 : Math.min(p.lanes - 1, Math.floor(rnd() * p.lanes));
    let dir = p.twoWay && rnd() < 0.5 ? -1 : 1;
    const keen = 0.8 + rnd() * 0.35, toss = rnd(), patience = 2.5 + rnd() * 4, phase = rnd() * 6.28, stopIn = 60 + rnd() * 300;
    const seg = pose(p, s, 0, 0);
    // (mostly heading the player's way, so the roads near them stay busy)
    if (p.twoWay && toss < 0.5 && (OTX * (fx - OX) + OTZ * (fz - OZ)) * dir < 0) dir = -dir;
    const lat = p.offset(dir, lane);
    pose(p, s, lat, seg);
    const d2 = (OX - fx) ** 2 + (OZ - fz) ** 2;
    if (d2 < nearest * nearest || d2 > FAR * FAR) return false;
    // room in the lane: clear ahead, and far enough in front of whoever's coming up behind
    let ahead = Infinity, aheadV = 0;
    for (const o of p.cars) {
      if (o.dir !== dir || o.lo > lat + kind.width / 2 + 0.2 || o.hi < lat - kind.width / 2 - 0.2) continue;
      const ds = (o.s - s) * dir, half = (kind.length + o.kind.length) / 2;
      if (ds >= 0) { if (ds - half < 6) return false; if (ds - half < ahead) { ahead = ds - half; aheadV = o.v; } }
      else if (-ds - half < 6 + o.v * 1.5) return false;
    }
    let c: Car | null = null;
    for (const o of this.cars) {
      if (!o.alive) c ??= o;
      else if ((o.x - OX) ** 2 + (o.z - OZ) ** 2 < ((kind.length + o.kind.length) / 2 + 2) ** 2) return false;
    }
    if (!c) return false;
    const v0 = p.road.speed * kind.speed * keen;
    c.alive = true;
    c.kind = kind;
    c.fleet = this.fleet(kind, variant);
    c.path = p; c.dir = dir; c.lane = lane; c.s = s; c.seg = seg; c.lat = lat;
    span(c, lat);
    c.keen = keen;
    c.accel = (kind.speed < 0.75 ? 1.1 : kind.width < 1 ? 2.6 : 2) * (0.7 + keen * 0.3);
    c.v = Math.min(v0 * 0.9, Math.sqrt(aheadV * aheadV + 2 * BRAKE * Math.max(0, Math.min(ahead, 1e4) - 4)));
    c.x = OX; c.z = OZ; c.y = this.ground(p, OX, OZ, OY);
    c.hx = OTX * dir; c.hz = OTZ * dir;
    c.slope = p.own ? OSL * dir : 0;
    c.lv = 0;
    c.plan = 0; c.link = null; c.turning = false; c.jn = null;
    c.wait = 0; c.patience = patience; c.push = 0; c.stuck = 0;
    c.phase = phase; c.sway = 0.5 + keen * 0.35; c.filter = false;
    c.kerb = kind.name === "bus"; c.stopIn = stopIn; c.halt = 0; c.dwell = 0;
    c.solid = -1;
    p.cars.push(c);
    this.alive++;
    return true;
  }

  // ---- drawing -----------------------------------------------------------------------------------

  /** the instanced mesh one look of one kind is drawn with (made the first time it's wanted) */
  private fleet(kind: VehicleKind, variant: number): Fleet {
    const key = VEHICLES.indexOf(kind) * 64 + variant;
    let f = this.fleetOf.get(key);
    if (f) return f;
    const mesh = new THREE.InstancedMesh(vehicleGeometry(kind, variant), Kit.material(), Math.max(1, this.max));
    mesh.name = `traffic ${kind.name} ${variant}`;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.count = 0;
    this.scene.add(mesh);
    this.fleetOf.set(key, f = { mesh, n: 0 });
    this.fleets.push(f);
    return f;
  }

  private draw(): void {
    for (const f of this.fleets) f.n = 0;
    for (const c of this.cars) {
      if (!c.alive) continue;
      const f = c.fleet!, m = f.mesh.instanceMatrix.array, o = f.n++ * 16;
      // its own axes: x to its left… z forward (tipped up the slope), y square to both
      const cp = 1 / Math.hypot(1, c.slope), sp = c.slope * cp;
      m[o] = c.hz; m[o + 1] = 0; m[o + 2] = -c.hx; m[o + 3] = 0;
      m[o + 4] = -c.hx * sp; m[o + 5] = cp; m[o + 6] = -c.hz * sp; m[o + 7] = 0;
      m[o + 8] = c.hx * cp; m[o + 9] = sp; m[o + 10] = c.hz * cp; m[o + 11] = 0;
      m[o + 12] = c.x; m[o + 13] = c.y; m[o + 14] = c.z; m[o + 15] = 1;
    }
    for (const f of this.fleets) {
      if (f.n || f.mesh.count) f.mesh.instanceMatrix.needsUpdate = true;
      f.mesh.count = f.n;
      f.mesh.visible = f.n > 0;
    }
  }

  // ---- being solid -------------------------------------------------------------------------------

  private release(s: Solid): void {
    if (s.body && this.world) this.world.remove(s.body);
    if (s.car) s.car.solid = -1;
    s.body = null; s.car = null;
  }

  /** Give the vehicles nearest the focus a body each (moved by us: they push, they aren't pushed). */
  private solidify(dt: number, fx: number, fz: number): void {
    const world = this.world!, solids = this.solids;
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i]!, c = s.car;
      if (c && (!c.alive || c.solid !== i || (c.x - fx) ** 2 + (c.z - fz) ** 2 > SOLID_OUT * SOLID_OUT)) {
        if (c.solid !== i) s.car = null;
        this.release(s);
      }
    }
    for (const c of this.cars) {
      if (!c.alive || c.solid >= 0) continue;
      const d2 = (c.x - fx) ** 2 + (c.z - fz) ** 2;
      if (d2 > SOLID_IN * SOLID_IN) continue;
      // a free one, or the one whose vehicle is furthest off (if that's further than this)
      let pick = -1, far = d2;
      for (let i = 0; i < solids.length; i++) {
        const o = solids[i]!.car;
        if (!o) { pick = i; break; }
        const od = (o.x - fx) ** 2 + (o.z - fz) ** 2;
        if (od > far) { far = od; pick = i; }
      }
      if (pick < 0) continue;
      this.release(solids[pick]!);
      solids[pick]!.car = c;
      c.solid = pick;
    }
    for (const s of solids) {
      const c = s.car;
      if (!c) continue;
      const kind = c.kind, half = Math.atan2(c.hx, c.hz) / 2;
      POS.x = c.x; POS.y = c.y + 0.15 + (kind.height - 0.15) / 2; POS.z = c.z;
      ROT.x = 0; ROT.y = Math.sin(half); ROT.z = 0; ROT.w = Math.cos(half);
      if (s.body) world.moveKinematic(s.body, POS, ROT, dt);
      else {
        SIZE.x = kind.width; SIZE.y = kind.height - 0.15; SIZE.z = kind.length;
        s.body = world.addBox(SIZE, POS, { motion: "kinematic", rotation: ROT, friction: 0.5 });
      }
    }
  }
}

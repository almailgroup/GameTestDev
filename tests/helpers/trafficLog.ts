import type * as THREE from "three";
import type { Traffic } from "../../src/world/traffic/Traffic";

/**
 * A recorder for how the traffic drives: step by step it reads every vehicle (where it is, which way
 * it points, how fast it goes, its front wheels, its indicator) and works out what a passenger would
 * feel and what someone watching would see: acceleration and jerk forwards, the nod as it stops, sideways speed,
 * acceleration and jerk across its lane, how fast it turns and how fast that changes, how far its
 * nose points off the way it's actually going, and any jump in where it is. Each is kept by what the
 * vehicle was doing at the time (changing lane, turning back, turning at a junction, going from one
 * piece of road to the next, pulling up, pulling away), with the worst cases listed.
 *
 * It reads the traffic's own cars (private to it: read here only to measure, never changed).
 */

/** a car as the traffic keeps it: what's read of it here */
export interface InnerCar {
  alive: boolean; uid: number; acc: number; kind: { name: string; width: number; length: number };
  x: number; y: number; z: number; hx: number; hz: number; v: number; steer: number; ind: number;
  lat: number; /** how far across from its lane it is with a move across (not its driver's wandering in it) */ off: number; lane: number; dir: number; s: number; turning: boolean; wreck: unknown; held: boolean; halt: number;
  path: { offset(dir: number, lane: number): number; lanes: number; laneW: number; len: number; road: { speed: number; kind: string } } | null;
  link: { round?: boolean; straight: number; junction: unknown } | null;
  u: unknown; through: unknown; solid: number; kerb: boolean; filter: boolean; braking: boolean;
  /** braking in earnest (an emergency, or out of room): only the eased traffic says so */
  firm?: boolean;
  /** its driver (drivers.ts): how they signal (0 in good time, 1 late, 2 not at all) */
  who: { signals: number; bold: number };
}

export const innerCars = (t: Traffic): InnerCar[] => (t as unknown as { cars: InnerCar[] }).cars;

/** what a vehicle is doing */
export type Doing = "cruise" | "lane" | "uturn" | "junction" | "handover" | "weave" | "bus" | "stop" | "held" | "after-turn" | "hard";

export const METRICS = ["fwdAcc", "fwdJerk", "nod", "latSpeed", "latAcc", "latJerk", "sideAcc", "sideJerk", "yawRate", "yawAcc", "slip", "jump", "stall", "steerRate", "latStep"] as const;
export type Metric = (typeof METRICS)[number];

export interface Worst { value: number; t: number; uid: number; kind: string; doing: Doing; v: number; x: number; z: number; note: string }

interface Track {
  uid: number; n: number; doing: Doing; since: number;
  x: number; z: number; yaw: number; v: number; steer: number; lat: number; off: number; path: unknown; dir: number; turning: boolean; lane: number;
  vx: number; vz: number; ax: number; az: number; has: number;
  acc: number; hasAcc: boolean;
  yawRate: number; hasYaw: boolean;
  latV: number; latA: number; hasLat: number;
  link: InnerCar["link"]; turnKind: Doing; turnEnd: number;
  ind: number; seen: number;
  /** seconds its indicator's been on without a break, and which */
  indOn: number; indSide: number;
  /** when it last braked in earnest */
  firmAt: number;
  turn: Turned | null;
}

/** A turn seen (back through a median or at a dead end: "uturn"; at a junction): how long the indicator was on before it, and for how much of it. */
export interface Turned { uid: number; kind: string; what: Doing; t0: number; t1: number; side: number; indBefore: number; indDuring: number; v0: number; vMin: number; vMax: number; yawMax: number }

/**
 * A lane change seen: when it started across (`t0`) and was in its lane (`t1`), which indicator it
 * should have had (`side`: +1 left, −1 right), seconds that was on before it moved, during and
 * after (`after`: still being counted; `cut`: a turn's own signal took over), and seconds the other one was on; `back`: it's the way back from one given up (`aborted`).
 */
export interface LaneMove { uid: number; kind: string; t0: number; t1: number; from: number; to: number; side: number; v: number; indBefore: number; indDuring: number; indAfter: number; after: boolean; cut: boolean; wrong: number; done: boolean; back: boolean; aborted: boolean; maxLatV: number; why: number; /** how its driver signals: 0 in good time, 1 late, 2 not at all */ signals: number }

export class TrafficLog {
  /** the largest of each measure, by what the vehicle was doing */
  readonly most = new Map<string, number>();
  /** how many steps of each doing were measured */
  readonly steps = new Map<Doing, number>();
  /** how many of those steps they were braking hard in (over 3.2 m/s²) */
  braked = 0;
  /** the worst cases of each measure */
  readonly worst = new Map<Metric, Worst[]>();
  /** steps over each measure's `limit` (if one's set), by doing */
  readonly over = new Map<string, number>();
  limits: Partial<Record<Metric, number>> = {};
  /** every lane change seen: when it started and ended, and for how long the indicator was on before, during and after */
  readonly moves: LaneMove[] = [];
  /** every U-turn and junction turn seen */
  readonly turns: Turned[] = [];
  private readonly tracks = new Map<number, Track>();
  private readonly moving = new Map<number, LaneMove>();
  private time = 0;
  private stamp = 0;
  keep = 14;
  /** leave these out (a vehicle being pulled up for the player, say) */
  skip: ((c: InnerCar) => boolean) | null = null;

  constructor(private readonly t: Traffic) {}

  /** Read the traffic after a step of `dt` seconds. */
  read(dt: number): void {
    this.time += dt;
    const stamp = ++this.stamp;
    for (const c of innerCars(this.t)) {
      if (!c.alive) continue;
      let k = this.tracks.get(c.uid);
      const yaw = Math.atan2(c.hx, c.hz);
      if (!k) {
        k = { uid: c.uid, n: 0, doing: "cruise", since: 0, x: 0, z: 0, yaw: 0, v: 0, steer: 0, lat: 0, off: 0, path: null, dir: 1, turning: false, lane: 0, vx: 0, vz: 0, ax: 0, az: 0, has: 0, acc: 0, hasAcc: false, yawRate: 0, hasYaw: false, latV: 0, latA: 0, hasLat: 0, link: null, turnKind: "handover", turnEnd: -9, ind: 0, seen: 0, indOn: 0, indSide: 0, firmAt: -9, turn: null };
        this.tracks.set(c.uid, k);
      }
      k.seen = stamp;
      // (a wreck goes where the physics takes it; one being held is pulled up hard on purpose)
      if (c.wreck || this.skip?.(c)) { k.n = 0; k.has = 0; k.hasAcc = false; k.hasYaw = false; k.hasLat = 0; this.moving.delete(c.uid); continue; }
      const slim = c.kind.width < 1;
      // what it's doing
      if (c.turning && !k.turning) {
        const l = k.link as (InnerCar["link"] & { side?: number }) | null;
        k.turnKind = l ? (l.round || l.straight < -0.5 ? "uturn" : l.straight < 0.6 ? "junction" : "handover") : "handover";
        if (l && k.turnKind !== "handover" && k.n > 0) {
          const side = -(l.side ?? 0);
          k.turn = { uid: c.uid, kind: c.kind.name, what: k.turnKind, t0: this.time, t1: 0, side, indBefore: k.indSide === side ? k.indOn : 0, indDuring: 0, v0: k.v, vMin: c.v, vMax: c.v, yawMax: 0 };
          this.turns.push(k.turn);
        } else k.turn = null;
      }
      if (!c.turning && k.turning) { k.turnEnd = this.time; if (k.turn) k.turn.t1 = this.time; k.turn = null; }
      if (c.turning && k.turn) { const q = k.turn; if (c.ind === q.side) q.indDuring += dt; q.vMin = Math.min(q.vMin, c.v); q.vMax = Math.max(q.vMax, c.v); }
      // (an emergency, and the half second after it as the brakes come off again)
      if (c.firm) k.firmAt = this.time;
      if (c.acc < -3.2 && !c.held) this.braked++;
      const doing: Doing = c.held ? "held" : this.time - k.firmAt < 0.35 ? "hard" : c.turning ? k.turnKind : this.time - k.turnEnd < 0.75 ? "after-turn" : c.halt ? "bus" : slim ? "weave"
        : Math.abs(c.off) > 0.03 || (this.moving.has(c.uid) && !this.moving.get(c.uid)!.done) ? "lane" : c.v < 0.6 ? "stop" : "cruise";
      this.steps.set(doing, (this.steps.get(doing) ?? 0) + 1);
      if (k.n > 0 && dt > 0) {
        const dx = c.x - k.x, dz = c.z - k.z, vx = dx / dt, vz = dz / dt, went = Math.hypot(dx, dz);
        const note = `${k.doing}>${doing}`;
        // a jump: further than it could have driven
        const jump = went - Math.max(c.v, k.v) * dt;
        this.note("jump", jump, c, doing, note);
        // a stall: not as far as its speed says (a step lost)
        if (c.v > 2) this.note("stall", Math.min(c.v, k.v) * dt - went, c, doing, note);
        // how far its nose is off the way it's going (radians), when it's moving
        if (went / dt > 1.5) {
          const f = (vx * c.hx + vz * c.hz), s = (vx * c.hz - vz * c.hx);
          this.note("slip", Math.abs(Math.atan2(s, f)), c, doing, note);
        }
        // forwards, by its own speed
        const acc = (c.v - k.v) / dt;
        this.note("fwdAcc", Math.abs(acc), c, doing, note);
        // (jerk while it's rolling; and at the moment it comes to rest, how hard it was still braking: the nod)
        if (k.hasAcc && c.v > 0.3) this.note("fwdJerk", Math.abs(acc - k.acc) / dt, c, doing, note);
        if (k.hasAcc && c.v === 0 && k.v > 0) this.note("nod", Math.max(-acc, -k.acc), c, doing, note);
        k.acc = acc; k.hasAcc = true;
        // across the road it's on (its lane's own frame), while it stays on that road
        if (!c.turning && !k.turning && c.path === k.path && c.dir === k.dir) {
          const latV = (c.lat - k.lat) / dt;
          this.note("latSpeed", Math.abs(latV), c, doing, note);
          if (k.hasLat >= 1) {
            const latA = (latV - k.latV) / dt;
            this.note("latStep", Math.abs(latV - k.latV), c, doing, note);
            this.note("latAcc", Math.abs(latA), c, doing, note);
            if (k.hasLat >= 2) this.note("latJerk", Math.abs(latA - k.latA) / dt, c, doing, note);
            k.latA = latA;
          }
          k.latV = latV; k.hasLat++;
        } else k.hasLat = 0;
        // sideways in the world (what throws a passenger across the seat), from where it actually went
        if (k.has >= 1) {
          const ax = (vx - k.vx) / dt, az = (vz - k.vz) / dt, side = ax * c.hz - az * c.hx;
          this.note("sideAcc", Math.abs(side), c, doing, note);
          if (k.has >= 2) {
            const jx = (ax - k.ax) / dt, jz = (az - k.az) / dt;
            this.note("sideJerk", Math.abs(jx * c.hz - jz * c.hx), c, doing, note);
          }
          k.ax = ax; k.az = az;
        }
        k.vx = vx; k.vz = vz; k.has++;
        // turning
        let dy = yaw - k.yaw;
        if (dy > Math.PI) dy -= 2 * Math.PI; else if (dy < -Math.PI) dy += 2 * Math.PI;
        const yawRate = dy / dt;
        this.note("yawRate", Math.abs(yawRate), c, doing, note);
        if (k.hasYaw) this.note("yawAcc", Math.abs(yawRate - k.yawRate) / dt, c, doing, note);
        k.yawRate = yawRate; k.hasYaw = true;
        if (k.turn && Math.abs(yawRate) > k.turn.yawMax) k.turn.yawMax = Math.abs(yawRate);
        this.note("steerRate", Math.abs(c.steer - k.steer) / dt, c, doing, note);
        this.lanes(c, k, dt, slim);
      }
      k.n++; k.x = c.x; k.z = c.z; k.yaw = yaw; k.v = c.v; k.steer = c.steer; k.lat = c.lat; k.off = c.off; k.path = c.path; k.dir = c.dir; k.turning = c.turning; k.lane = c.lane;
      k.link = c.link; k.doing = doing; k.ind = c.ind;
    }
    for (const [uid, k] of this.tracks) if (k.seen !== stamp) { this.tracks.delete(uid); this.moving.delete(uid); }
  }

  /** Follow a lane change: from when the car takes another lane to when it's in the middle of it, and its indicator the while. */
  private lanes(c: InnerCar, k: Track, dt: number, slim: boolean): void {
    let m = this.moving.get(c.uid);
    if (slim || c.kerb || !c.path) { if (m) this.moving.delete(c.uid); }
    else {
      const same = c.path === k.path && c.dir === k.dir, off = c.off, latV = same ? (off - k.off) / dt : 0;
      if (same && c.lane !== k.lane && !c.turning && !k.turning) {
        const side = c.lane > k.lane ? -1 : 1, back = !!m && !m.done;
        if (m && !m.done) m.aborted = true;
        m = { uid: c.uid, kind: c.kind.name, t0: this.time, t1: 0, from: k.lane, to: c.lane, side, v: c.v, indBefore: k.indSide === side ? k.indOn : 0, indDuring: 0, indAfter: 0, after: true, cut: false, wrong: 0, done: false, back, aborted: false, maxLatV: 0, why: (c as InnerCar & { sigWhy?: number }).sigWhy ?? 0, signals: c.who.signals };
        this.moving.set(c.uid, m);
        this.moves.push(m);
      } else if (m && !m.done) {
        m.maxLatV = Math.max(m.maxLatV, Math.abs(latV));
        if (c.ind === m.side) m.indDuring += dt; else if (c.ind === -m.side) m.wrong += dt;
        if (Math.abs(off) < 0.03 && Math.abs(latV) < 0.02) { m.done = true; m.t1 = this.time; }
      } else if (m) {
        if (m.after && c.ind === m.side) m.indAfter += dt;
        // (cut short: by then it's signalling for a turn, or into one)
        else { if (m.after && (c.ind !== 0 || c.turning || !same)) m.cut = true; m.after = false; }
        if (this.time - m.t1 > 3) this.moving.delete(c.uid);
      }
    }
    // (seconds the indicator's been on without a break, up to now)
    if (c.ind === 1 || c.ind === -1) { k.indOn = (k.indSide === c.ind ? k.indOn : 0) + dt; k.indSide = c.ind; } else { k.indOn = 0; k.indSide = 0; }
  }

  private note(m: Metric, value: number, c: InnerCar, doing: Doing, note: string): void {
    const key = `${m}|${doing}`;
    if (value > (this.most.get(key) ?? -Infinity)) this.most.set(key, value);
    const limit = this.limits[m];
    if (limit !== undefined && value > limit) this.over.set(key, (this.over.get(key) ?? 0) + 1);
    let list = this.worst.get(m);
    if (!list) this.worst.set(m, list = []);
    if (list.length >= this.keep && value <= list[list.length - 1]!.value) return;
    // (one entry for a vehicle's one event: the worst within a second)
    const same = list.findIndex(w => w.uid === c.uid && Math.abs(w.t - this.time) < 1);
    if (same >= 0) { if (list[same]!.value >= value) return; list.splice(same, 1); }
    list.push({ value, t: this.time, uid: c.uid, kind: c.kind.name, doing, v: c.v, x: c.x, z: c.z, note });
    list.sort((a, b) => b.value - a.value);
    if (list.length > this.keep) list.length = this.keep;
  }

  /** the largest of a measure over the given doings (all, if none given) */
  max(m: Metric, ...doing: Doing[]): number {
    let best = 0;
    for (const [key, v] of this.most) {
      const [mm, d] = key.split("|");
      if (mm === m && (!doing.length || doing.includes(d as Doing))) best = Math.max(best, v);
    }
    return best;
  }

  /** A table of the largest of every measure by doing, and the worst cases. */
  report(title: string, worst = 6): string {
    const doings = [...this.steps.keys()].sort();
    const lines = [`== ${title} ==`, `steps: ${doings.map(d => `${d} ${this.steps.get(d)}`).join(", ")}`];
    lines.push(["measure".padEnd(10), ...doings.map(d => d.padStart(10))].join(" "));
    for (const m of METRICS) lines.push([m.padEnd(10), ...doings.map(d => { const v = this.most.get(`${m}|${d}`); return (v === undefined ? "-" : v.toFixed(v >= 100 ? 0 : 2)).padStart(10); })].join(" "));
    for (const m of METRICS) {
      const list = this.worst.get(m) ?? [];
      lines.push(`worst ${m}: ` + list.slice(0, worst).map(w => `${w.value.toFixed(2)} (${w.note} ${w.kind} v=${w.v.toFixed(1)} t=${w.t.toFixed(1)} at ${w.x.toFixed(0)},${w.z.toFixed(0)})`).join("; "));
    }
    return lines.join("\n");
  }
}

/** Run a traffic for `seconds` at `hz` steps a second around `focus`, reading it into `log` after each step. */
export function runLogged(t: Traffic, log: TrafficLog, seconds: number, hz: number, focus: THREE.Vector3, each?: (time: number, dt: number) => void): void {
  const dt = 1 / hz, steps = Math.round(seconds * hz);
  for (let i = 0; i < steps; i++) {
    t.update(dt, focus);
    log.read(dt);
    each?.(i * dt, dt);
  }
}

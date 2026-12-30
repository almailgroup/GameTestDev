/**
 * What's round a plane at its stand: the jet bridge that reaches out to its front door, and the ground crew's vehicles, each waiting
 * ahead and to the right of where the nose stops, driving in once the plane's shut down and back out before it leaves; the tug that
 * pushes it off, and comes back by the way it went. Nobody's to be seen: they're driven from inside (nobody's on foot on the tarmac).
 *
 * Places here are seen from the mark a stand's nose wheel stops on: left of it and ahead of it, as the plane faces, m.
 * Pure (no three.js): Apron.ts draws it, tests/turnround.test.ts holds it to it.
 */
import ROOMS from "./rooms.json";
import { airfieldDist } from "./near";
import { T1, T2, T3, T4, T5, VIP } from "../sitesAirport";
import { bridges, clamp, ease, from, inRing, of, toward, type Bridge, type P2 } from "./bridges";
import { TYPES, type PlaneType, type TypeId } from "./fleet";
import { fits, standsOf, type Ops, type Plane, type Stand } from "./ops";

// ---- the vehicles --------------------------------------------------------------------------------------------
export const KINDS = ["power", "catering", "loader", "belt", "tractor", "cart", "dolly", "fuel", "steps", "tug", "lowtug"] as const;
export type Kind = (typeof KINDS)[number];
/** each kind's length and width, m */
export const SIZE: Record<Kind, readonly [long: number, wide: number]> = { power: [3.4, 1.7], catering: [8.2, 2.5], loader: [8.6, 3.2], belt: [7.6, 2.1], tractor: [3, 1.5], cart: [3, 1.55], dolly: [3.6, 2.2], fuel: [8.6, 2.5], steps: [8.4, 2.4], tug: [6.6, 2.7], lowtug: [4.4, 2.6] };
/** a way for wheels: through these points, its corners rounded; past either end straight on */
export class Track {
  private readonly s: number[] = [0];
  readonly long: number;
  constructor(private readonly p: readonly P2[]) { for (let i = 1; i < p.length; i++) this.s.push(this.s[i - 1]! + Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1])); this.long = this.s[p.length - 1]!; }
  at(s: number): P2 {
    let i = 0; while (i < this.p.length - 2 && this.s[i + 1]! < s) i++;
    const a = this.p[i]!, b = this.p[i + 1]!, k = (s - this.s[i]!) / ((this.s[i + 1]! - this.s[i]!) || 1); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  }
  /** which way it runs there, felt over `long` metres (a vehicle's wheelbase) */
  yaw(s: number, long = 2.4): number { const a = this.at(s - long / 2), b = this.at(s + long / 2); return Math.atan2(b[0] - a[0], b[1] - a[1]); }
  static round(p: readonly P2[], r: number): Track {
    const o: P2[] = [p[0]!];
    for (let i = 1; i < p.length - 1; i++) {
      const a = p[i - 1]!, b = p[i]!, c = p[i + 1]!, la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), d = Math.min(r, la * 0.49, lc * 0.49);
      const u: P2 = [b[0] + (a[0] - b[0]) / la * d, b[1] + (a[1] - b[1]) / la * d], v: P2 = [b[0] + (c[0] - b[0]) / lc * d, b[1] + (c[1] - b[1]) / lc * d];
      for (let k = 0; k <= 8; k++) { const t = k / 8, w = 1 - t; o.push([w * w * u[0] + 2 * w * t * b[0] + t * t * v[0], w * w * u[1] + 2 * w * t * b[1] + t * t * v[1]]); }
    }
    o.push(p[p.length - 1]!); return new Track(o);
  }
}
/** one vehicle's work at a type of plane, as a way from its waiting place to its working one: left, ahead of the mark; how long after the plane's stopped it sets off, and before it leaves it's away (s) */
interface Job { kind: Kind; way: P2[]; r: number; after: number; before: number }
/** how far ahead of the mark they wait (their middles): as far as the ground there lets them */
const LINES = [9, 6, 3] as const;
/** what serves a type at a stand that takes the biggest or only the small ones */
export function jobs(t: PlaneType, small: boolean, bridge: boolean, freight: boolean, LINE: number = LINES[0]): Job[] {
  const half = t.body[0] / 2, door = t.doors[0]![2] - t.base, hold = door - (t.size[0] < 40 ? 4.6 : 5.4), L = (k: Kind): number => SIZE[k][0], out: Job[] = [];
  const beside = (k: Kind, x0: number, z: number, after: number, before: number, high = 0): void => { out.push({ kind: k, way: [[x0, LINE], [x0, z], [-(half + L(k) / 2 + 0.25 + high), z]], r: 5, after, before }); };
  out.push({ kind: "power", way: [[-6, Math.max(LINE, 5)], [-6, 3.8]], r: 1, after: 5, before: 24 });
  if (!freight) beside("catering", -12.2, door, 16, 46);
  beside(small ? "belt" : "loader", -16.4, hold, 11, 40);
  // (the baggage train: beside the loader's end)
  const xt = -(half + L(small ? "belt" : "loader") + 1.9), xw = Math.min(xt - 1, -20.2);
  // (where there's little ground ahead it waits along the edge of it, across the rest)
  out.push({ kind: "tractor", way: LINE < 9 ? [[xt - 9, LINE + 6.8], [xt, LINE + 6.8], [xt, hold - 3.5]] : [[xw, LINE + 5], [xw, LINE + 1], [xt, hold + 5], [xt, hold - 3.5]], r: LINE < 9 ? 6 : 4, after: 30, before: 62 });
  // the fuel: before the wing, outside the engine (between the two, where there are four), clear of the train
  const e = [...t.engines].filter(q => q.at[0] > 1).sort((a, b) => a.at[0] - b.at[0]), x = small ? 14.6 : e.length > 1 ? (e[0]!.at[0] + e[1]!.at[0]) / 2 : e[0]!.at[0] + e[0]!.r + 2.6, k = clamp((x - t.wing.root[0]) / (t.wing.tip[0] - t.wing.root[0]), 0, 1);
  const lead = t.wing.root[2] + (t.wing.tip[2] - t.wing.root[2]) * k + (t.wing.deep[0] + (t.wing.deep[1] - t.wing.deep[0]) * k) / 2 - t.base, z = lead + 1.5, xf = small ? -23.4 : -25.2;
  if (small || hold - 7 > z + 5) out.push({ kind: "fuel", way: [[xf, LINE], [xf, z + (small ? 13 : 16)], [-x, z + (small ? 7 : 8)], [-x, z]], r: 7, after: 20, before: 34 });
  if (!bridge) out.push({ kind: "steps", way: [[12.2, LINE], [12.2, door], [half + L("steps") / 2 + 0.1, door]], r: 5, after: 8, before: 28 });
  return out;
}
/** the carts behind the tractor: how far behind it each one's middle is */
export const TRAIN = { cart: [4, 7.4, 10.8], dolly: [4.3, 8.3] } as const;
/** a tug's middle when it's on the nose wheel, m ahead of it; and while it waits */
export const TUG = 10.2, TUG_WAIT = 13.4;
/** and a low one's, that takes the wheel itself without a bar, where there's no room ahead for the other (nobody rides it: it's steered from afar) */
export const LOW = 2.5, LOW_WAIT = 6.4;

/** a vehicle as it's to be drawn: where, which way, and how far up what it lifts is (0 … 1) */
export interface Drawn { kind: Kind; x: number; z: number; yaw: number; up: number; moving: boolean }
interface Vehicle { job: Job; track: Track; s: number; v: number }
export class Turnround {
  readonly vehicles: Vehicle[] = [];
  /** how far its bridge is out, 0 … 1 */
  out = 0;
  /** its bridge, if it has one; the plane there now, or that was last */
  readonly bridge: Bridge | null;
  type: TypeId;
  plane: Plane | null = null;
  private since = 1e3;
  /** the tug: on a plane (`on`), or on its way back along where it's been, or waiting */
  private trail: P2[] = [];
  private back: Track | null = null;
  private bs = 0; private bv = 0;
  private hook = 0;
  readonly tug: Drawn;
  private readonly free: Set<Kind>;
  private readonly line: number;
  /** the tug on the wheel, and waiting: how far ahead of it */
  private readonly on: number; private readonly off: number;
  readonly small: boolean;
  private readonly s: { x: number; z: number; f: P2; l: P2 };

  constructor(readonly stand: Stand) {
    this.s = of(stand.name); this.bridge = bridges().find(b => b.stand === stand.name) ?? null; this.small = stand.len < 50;
    this.type = fits(stand)[0]!.t; const got = (ROOMS as Record<string, (string | number)[]>)[stand.name]; ({ free: this.free, line: this.line } = got ? { free: new Set(got.slice(1) as Kind[]), line: got[0] as number } : room(stand)); const low = !this.free.has("tug"); this.on = low ? LOW : TUG; this.off = low ? LOW_WAIT : TUG_WAIT;
    const p = this.at(0, this.off); this.tug = { kind: low ? "lowtug" : "tug", x: p[0], z: p[1], yaw: stand.yaw + Math.PI, up: 0, moving: false };
    this.set(this.type, stand.cargo);
  }
  private at(left: number, ahead: number): P2 { return from(this.s, left, ahead); }
  private set(type: TypeId, freight: boolean): void {
    this.type = type; this.vehicles.length = 0;
    for (const j of jobs(TYPES[type], this.small, !!this.bridge, freight, this.line)) if (this.free.has(j.kind)) { const t = Track.round(j.way.map(p => this.at(p[0], p[1])), j.r); this.vehicles.push({ job: j, track: t, s: 0, v: 0 }); }
  }
  /** On by `dt`; `there`: the plane at the stand (or just pushed off it), if there's one; `still`: it stands there for good; `atOnce`: things are where they'd be by now; `by`: who's about there (nobody's driven into) */
  step(dt: number, there: Plane | null, wait: number, still: boolean, atOnce: boolean, by: readonly { x: number; z: number }[] = []): void {
    const parked = !!there && there.stage === "parked", new_ = there && there !== this.plane;
    if (there) this.plane = there;
    if (new_) { this.since = atOnce ? 1e3 : 0; this.set(there.type, there.airline === "fedex" || there.airline === "dhl"); }
    this.since = parked && there!.thrust < 0.03 ? this.since + dt : parked ? 0 : this.since;
    const left = !parked ? 0 : still ? 1e3 : Math.max(0, wait);
    for (const q of this.vehicles) {
      const want = parked && this.since > q.job.after && left > q.job.before ? q.track.long : 0;
      if (atOnce) { q.s = want; q.v = 0; continue; }
      const d = want - q.s, top = Math.min(2.6, Math.sqrt(2 * 0.45 * Math.abs(d)) + 0.03) * Math.sign(d) * (by.length && Math.abs(d) > 0.02 && blocked(q, Math.sign(d), by) ? 0 : 1);
      q.v += clamp(top - q.v, -0.7 * dt, 0.7 * dt); q.s = clamp(q.s + q.v * dt, 0, q.track.long); if (Math.abs(d) < 0.02) { q.s = want; q.v = 0; }
    }
    const out = this.bridge && parked && this.since > 7 && left > 30 ? 1 : 0;
    this.out = atOnce ? out : clamp(this.out + clamp(out - this.out, -dt / 16, dt / 16), 0, 1);
    this.tow(dt, there, left, atOnce);
  }
  private tow(dt: number, p: Plane | null, left: number, atOnce: boolean): void {
    if (!this.free.has(this.tug.kind)) return;
    const g = this.tug;
    if (p && (p.stage === "push" || p.stage === "start")) {
      const b = TYPES[p.type].base + this.on, x = p.x + Math.sin(p.yaw) * b, z = p.z + Math.cos(p.yaw) * b;
      if (p.stage === "push") {
        if (atOnce) {
          // (come upon half way: the way back is the way it's been pushed)
          this.trail = [this.at(0, this.off)]; const w = this.stand.push, a = { x: 0, z: 0 }; let most = Infinity, to = 0;
          for (let u = 0; u <= w.length; u += 2) { w.at(u, a); const d = Math.hypot(a.x - x, a.z - z); if (d < most) { most = d; to = u; } }
          for (let u = 0; u < to - 3; u += 2) { w.at(u, a); this.trail.push([a.x, a.z]); }
        }
        const t = this.trail, e = t[t.length - 1]; if (!e || Math.hypot(e[0] - x, e[1] - z) > 1.2) t.push([x, z]);
        g.x = x; g.z = z; g.yaw = p.yaw + Math.PI; g.moving = p.speed > 0.05; this.hook = 1; this.near = 0; this.back = null; return;
      }
    }
    if (this.hook === 1 && this.trail.length > 1) {
      // let go: back the way it came
      this.hook = 0; const t = [[g.x, g.z] as P2, ...this.trail.reverse().slice(1), this.at(0, this.off)]; this.trail = [];
      // (its first metres and its last run together with where it is and where it waits)
      this.back = new Track(smooth(t)); this.bs = 0; this.bv = 0; const y = g.yaw - this.back.yaw(0, 5) - Math.PI; this.off0 = Math.atan2(Math.sin(y), Math.cos(y));
    }
    if (this.back) {
      const L = this.back.long, d = L - this.bs; this.bv += clamp(Math.min(5, Math.sqrt(2 * 0.5 * d) + 0.03) - this.bv, -0.8 * dt, 0.7 * dt); this.bs = Math.min(L, this.bs + this.bv * dt);
      const q = this.back.at(this.bs); g.x = q[0]; g.z = q[1]; g.yaw = this.back.yaw(this.bs, 5) + Math.PI + this.off0 * (1 - ease(this.bs / 9)); g.moving = d > 0.05;
      if (d < 0.05) { this.back = null; this.trail = []; }
      return;
    }
    // up to the nose wheel when it's nearly time
    const want = p && p.stage === "parked" && left < 22 && this.since > 60 ? 1 : 0; this.hook = 0;
    this.near = atOnce ? want : clamp(this.near + clamp(want - this.near, -dt / 9, dt / 9), 0, 1);
    const q = this.at(0, this.off + (this.on - this.off) * ease(this.near)); g.x = q[0]; g.z = q[1]; g.yaw = this.stand.yaw + Math.PI; g.moving = this.near > 0 && this.near < 1; if (this.trail.length) this.trail = [];
  }
  private near = 0;
  /** how far from its way back it was turned as it let go, rad: steered out over its first metres */
  private off0 = 0;
  /** is the tug still out on the taxiway? */
  get away(): boolean { return !!this.back; }

  /** every vehicle there, one after another */
  each(put: (d: Drawn) => void): void {
    if (this.free.has(this.tug.kind)) put(this.tug);
    for (const q of this.vehicles) {
      const k = q.job.kind, L = q.track.long, moving = Math.abs(q.v) > 0.05;
      if (k === "tractor") {
        const w = q.track.yaw(q.s, 2); D.kind = k; [D.x, D.z] = q.track.at(q.s); D.yaw = w; D.up = 0; D.moving = moving; put(D);
        const c = this.small ? "cart" : "dolly"; for (const b of TRAIN[c]) { D.kind = c; [D.x, D.z] = q.track.at(q.s - b); D.yaw = q.track.yaw(q.s - b, 2.8); D.moving = false; put(D); }
        continue;
      }
      // (what's lifted goes up over the last metres, once it's square on)
      D.kind = k; [D.x, D.z] = q.track.at(q.s); D.yaw = q.track.yaw(q.s); D.up = ease((q.s - L + 5) / 5); D.moving = moving; put(D);
    }
  }
}
/** is somebody just ahead of it, the way it's going? */
function blocked(q: Vehicle, way: number, by: readonly { x: number; z: number }[]): boolean {
  const L = SIZE[q.job.kind][0] / 2, p = q.track.at(q.s + way * (L + 2.5)), back = way < 0 && q.job.kind === "tractor" ? q.track.at(q.s - 14) : p;
  return by.some(b => Math.hypot(b.x - p[0], b.z - p[1]) < 3.6 || Math.hypot(b.x - back[0], b.z - back[1]) < 3.6);
}
const D: Drawn = { kind: "tug", x: 0, z: 0, yaw: 0, up: 0, moving: false };
/** a line's kinks taken out, its ends where they are */
function smooth(p: P2[]): P2[] { for (let k = 0; k < 6; k++) p = p.map((v, i): P2 => (i === 0 || i === p.length - 1 ? v : [(p[i - 1]![0] + 2 * v[0] + p[i + 1]![0]) / 4, (p[i - 1]![1] + 2 * v[1] + p[i + 1]![1]) / 4])); return p; }

/** a plane's outline from above, standing with its nose wheel on a mark: its body, wings, tailplane, as rings in the world */
export function standing(t: PlaneType, s: { x: number; z: number; yaw: number }): P2[][] {
  const f: P2 = [Math.sin(s.yaw), Math.cos(s.yaw)], at = (l: number, a: number): P2 => [s.x + f[1] * l + f[0] * (a - t.base), s.z - f[0] * l + f[1] * (a - t.base)], h = t.body[0] / 2, w = t.wing, T = t.tailplane, out: P2[][] = [[at(-h, t.nose - 1), at(h, t.nose - 1), at(h, t.nose - t.size[0] * 0.85), at(0.6, t.nose - t.size[0]), at(-0.6, t.nose - t.size[0]), at(-h, t.nose - t.size[0] * 0.85)]];
  for (const g of [1, -1]) {
    out.push([at(0, w.root[2] + w.deep[0] / 2), at(g * w.tip[0], w.tip[2] + w.deep[1] / 2), at(g * t.size[1] / 2, w.tip[2]), at(g * w.tip[0], w.tip[2] - w.deep[1] / 2), at(0, w.root[2] - w.deep[0] / 2)]);
    out.push([at(0, T.at[2] + T.deep), at(g * T.span / 2, T.at[2] - T.deep * 0.2), at(g * T.span / 2, T.at[2] - T.deep * 0.75), at(0, T.at[2] - T.deep * 0.6)]);
  }
  for (const e of t.engines) if (Math.abs(e.at[0]) > 1) out.push([at(e.at[0] - e.r, e.at[2]), at(e.at[0] + e.r, e.at[2]), at(e.at[0] + e.r, e.at[2] - e.r * 3.5), at(e.at[0] - e.r, e.at[2] - e.r * 3.5)]);
  return out;
}
/** a box from above, a metre or so between its points */
export function* spots(x: number, z: number, yaw: number, long: number, wide: number): Generator<P2> {
  const s = Math.sin(yaw), c = Math.cos(yaw), n = Math.ceil(long / 1.5), m = Math.ceil(wide / 1.5);
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const a = (i / n - 0.5) * long, l = (j / m - 0.5) * wide; yield [x + s * a + c * l, z + c * a - s * l]; }
}
const BUILT: readonly (readonly P2[])[] = [T1, T2, T3, T4, T5, VIP];
/** (worked out beforehand, for it's a lot to do while playing: rooms.json, written by `UPDATE_ROOMS=1 npx vitest run tests/turnround.test.ts`) which kinds there's a place for at a stand: where they wait and work is on the pavement, and clear of the buildings, the neighbours' biggest planes and their bridges */
export function room(s: Stand): { free: Set<Kind>; line: number } {
  const by = standsOf().filter(q => q !== s && Math.hypot(q.x - s.x, q.z - s.z) < 150), rings = by.flatMap(q => [...new Set(fits(q).map(v => v.t))].flatMap(t => standing(TYPES[t], q))), at = of(s.name); let best = { free: new Set<Kind>(), line: LINES[0] as number };
  const arms = bridges().filter(b => Math.hypot(b.pivot[0] - s.x, b.pivot[1] - s.z) < 110).flatMap(b => { const e = of(b.stand), l = [...b.line, b.pivot, from(e, 5, 0)]; return l.slice(1).map((v, i): [P2, P2] => [l[i]!, v]); });
  const built = BUILT.filter(r => r.some((v, i) => toward([s.x, s.z], v, r[(i + 1) % r.length]!).d < 60)), box = rings.map(r => [Math.min(...r.map(v => v[0])), Math.max(...r.map(v => v[0])), Math.min(...r.map(v => v[1])), Math.max(...r.map(v => v[1]))] as const);
  const ok = (p: P2, gap: number): boolean => airfieldDist(p[0], p[1]) < 0.5 && !built.some(r => inRing(p[0], p[1], r)) && !rings.some((r, i) => { const b = box[i]!; return p[0] > b[0] && p[0] < b[1] && p[1] > b[2] && p[1] < b[3] && inRing(p[0], p[1], r); }) && !arms.some(([a, b]) => toward(p, a, b).d < gap);
  const clear = (k: Kind, track: Track): boolean => { for (let u = 0; ; u = Math.min(track.long, u + 3)) { const q = track.at(u); for (const p of spots(q[0], q[1], track.yaw(u), SIZE[k][0], SIZE[k][1])) if (!ok(p, 2.4)) return false; if (u >= track.long) return true; } };
  for (const line of LINES) {
    const out = new Set<Kind>();
    for (const k of KINDS) {
      if (k === "cart" || k === "dolly") continue;
      if (k === "tug" || k === "lowtug") { if (!out.has("tug") && clear(k, new Track(k === "tug" ? [from(at, 0, TUG_WAIT), from(at, 0, TUG)] : [from(at, 0, LOW_WAIT), from(at, 0, LOW)]))) out.add(k); continue; }
      if ([...new Set(fits(s).map(v => v.t))].every(t => jobs(TYPES[t], s.len < 50, s.bridge, s.cargo, line).filter(j => j.kind === k).every(j => clear(k, Track.round(j.way.map(p => from(at, p[0], p[1])), j.r))))) out.add(k);
    }
    if (out.size > best.free.size) best = { free: out, line };
  }
  return best;
}
/** All the stands, kept up with the traffic. */
export class Turnrounds {
  readonly all: (Turnround | null)[] = standsOf().map(() => null);
  private fresh = true;
  private made = 0;
  /** one more stand worked out each time, till all are */
  get ready(): boolean { return this.made >= this.all.length; }
  step(dt: number, ops: Ops, by: readonly { x: number; z: number }[] = []): void {
    if (this.made < this.all.length) { this.all[this.made] = new Turnround(standsOf()[this.made]!); this.made++; if (this.made < this.all.length) return; }
    const at = new Map<number, Ops["planes"][number]>(); for (const p of ops.planes) if (p.stand >= 0 && (p.stage === "parked" || p.stage === "push" || p.stage === "start")) at.set(p.stand, p);
    this.all.forEach((t, i) => { const p = at.get(i) ?? null; t!.step(dt, p, p?.wait ?? 0, !t!.stand.moves, this.fresh, by.length ? by.filter(q => Math.abs(q.x - t!.stand.x) < 60 && Math.abs(q.z - t!.stand.z) < 60) : by); });
    this.fresh = false;
  }
}

/**
 * The Patriots' drill at Al-Bariq, worked out: how often, what happens when, which way it goes and how it flies. A made-up exercise: a
 * missile or two at a point of empty sky over empty desert, where they burst; nothing is ever shot at. The figures are a game's, from
 * what any encyclopaedia gives (some 5.3 m long, 0.41 m through, 900 kg, several times the speed of sound). Pure.
 */
import { BASE, BATTERY, toWorldUV } from "./base/layout";
import { SAM } from "./patriotParts";

/** how often there's a drill, and when the first is, s of the game running (EASY TO CHANGE: this one number) */
export const DRILL_EVERY = 3600;
/** when each thing happens, s after the sirens begin */
export const PLAN = { clear: 1.5, turn: 9, aimed: 24, fire: 30, second: 3.4, quiet: 42, back: 53, home: 66, reload: 84, full: 88, over: 100 } as const;
/** how high the tubes are tipped to fire, and how far round its trailer they turn either way, rad */
export const FIRES_AT = 38 * Math.PI / 180, ROUND = 110 * Math.PI / 180;

export const MISSILE = { long: 5.3, wide: 0.41, mass: 900, fuel: 500, thrust: 98000, burn: 9.5, drag: 0.25 } as const;
/** how far in from its tube's mouth its middle is before it's fired, m */
export const INSIDE = MISSILE.long / 2 + 0.12;
/** sound goes this fast, m/s; the air's density by height, kg/m³ */
export const SOUND = 343; const G = 9.81;
export const airAt = (y: number): number => 1.2 * Math.exp(-Math.max(0, y) / 8500);

type P3 = readonly [x: number, y: number, z: number];
/** empty desert west of the base, with nobody living under it: x, z, how far round, m (tests/drill.test.ts goes over the map) */
export const SKIES: readonly (readonly [x: number, z: number, r: number])[] = [[-14600, -26500, 3400], [-17500, -21000, 3200]];
/** how high they burst, m; how near to anything flying they may pass, m */
export const HIGH = [2800, 5400] as const, WIDE_OF = 1800;

export interface Launch { /** when each is fired, s after the first (else PLAN.second between them) */ due?: number[]; site: string; x: number; z: number; /** its trailer's own way round, and how far its tubes are turned from that */ yaw: number; aim: number; shots: Flight[] }
/** a missile's flight, a sample every sixtieth of a second from its tube */
export interface Flight { from: P3; to: P3; tube: number; at: Float32Array; n: number; /** how long it burns, and when it bursts, s after it's fired */ burn: number; time: number; top: number }
export const STEP = 1 / 60;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
export const LAUNCHERS = BATTERY.filter(b => b.what === "launcher").map(b => { const [x, z] = toWorldUV(b.u, b.v); return { name: b.name, x, z, yaw: BASE.yaw + b.turn }; });

/** where a point of the launcher's is once it's turned by `aim` and tipped to `up` (its own frame; then the world's) */
export function mouthAt(tube: number, aim: number, up: number): P3 {
  const [mx, my, mz] = SAM.mouths[tube]!, [py, pz] = SAM.pin, t = up - SAM.stands, c = Math.cos(t), s = Math.sin(t), dy = my - py, dz = mz - pz, y = py + dy * c + dz * s, z = pz + dz * c - dy * s, oz = z - SAM.turn;
  return [mx * Math.cos(aim) + oz * Math.sin(aim), y, SAM.turn - mx * Math.sin(aim) + oz * Math.cos(aim)];
}

/**
 * How it flies from `from`, pointed (yaw, up), to burst at `to`: thrown out of its tube by its motor, which goes on for some nine seconds
 * while it grows lighter; then it coasts. Its weight and the air's drag all the way; it comes round to its point in a smooth curve,
 * no tighter than the air on its fins lets it, and bursts as it passes it.
 */
export function flight(from: P3, yaw: number, up: number, to: P3, tube = 0): Flight {
  const at: number[] = []; let [x, y, z] = from, dx = Math.sin(yaw) * Math.cos(up), dy = Math.sin(up), dz = Math.cos(yaw) * Math.cos(up), v = 0, t = 0, top = 0, last = Infinity;
  while (t < 40) {
    at.push(x, y, z);
    const wx = to[0] - x, wy = to[1] - y, wz = to[2] - z, off = Math.hypot(wx, wy, wz); if (off > last && t > 2 || off < v * STEP) break; last = off;
    const mass = MISSILE.mass - MISSILE.fuel * Math.min(1, t / MISSILE.burn), push = t < MISSILE.burn ? MISSILE.thrust : 0, rho = airAt(y), drag = 0.5 * rho * v * v * MISSILE.drag * Math.PI * (MISSILE.wide / 2) ** 2;
    // (out of the tube it goes straight on; then round to its point)
    if (t > 0.45) {
      const ux = wx / off, uy = wy / off, uz = wz / off, c = Math.min(1, Math.max(-1, ux * dx + uy * dy + uz * dz)), turn = Math.acos(c);
      if (turn > 1e-5) { const most = Math.min(0.75, 0.0011 * rho * v), w = Math.min(1, STEP * Math.min(most * Math.min(1, (t - 0.45) / 0.8), turn * 1.8) / turn), s = Math.sin(turn), a = Math.sin((1 - w) * turn) / s, b = Math.sin(w * turn) / s; dx = dx * a + ux * b; dy = dy * a + uy * b; dz = dz * a + uz * b; }
    }
    v = Math.max(0, v + ((push - drag) / mass - G * dy) * STEP); top = Math.max(top, v);
    // (its weight bends it down a little, but for what its fins hold up)
    if (t > 0.45 && v > 30) { const k = G * STEP / v * 0.25; dy -= k; const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l; }
    x += dx * v * STEP; y += dy * v * STEP; z += dz * v * STEP; t += STEP;
  }
  const n = at.length / 3; return { from, to, tube, at: Float32Array.from(at), n, burn: Math.min(MISSILE.burn, (n - 1) * STEP), time: (n - 1) * STEP, top };
}
/** where it is `t` s after it's fired */
export function whereAt(f: Flight, t: number, out: { x: number; y: number; z: number }): typeof out {
  const q = Math.min(f.n - 1, Math.max(0, t / STEP)), i = Math.min(f.n - 2, Math.floor(q)), k = q - i, o = i * 3, a = f.at;
  out.x = a[o]! + (a[o + 3]! - a[o]!) * k; out.y = a[o + 1]! + (a[o + 4]! - a[o + 1]!) * k; out.z = a[o + 2]! + (a[o + 5]! - a[o + 2]!) * k; return out;
}

/** something flying: you, a patrol, an airliner */
export interface Flying { x: number; y: number; z: number; vx: number; vy: number; vz: number }
/** does it keep well clear of all of them, wherever they'll be by then? (`wait`: how long till it's fired, s) */
export function clearOf(f: Flight, all: Iterable<Flying>, wait: number): boolean {
  const p = { x: 0, y: 0, z: 0 };
  for (const o of all) for (let t = 0; t <= f.time + 2; t += 0.5) { whereAt(f, t, p); const q = wait + t; if (Math.hypot(p.x - o.x - o.vx * q, p.y - o.y - o.vy * q, p.z - o.z - o.vz * q) < WIDE_OF || Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z) < WIDE_OF) return false; }
  return true;
}

/**
 * One launcher's two sent up to meet something coming down: `to`, where, and `at`, when, s from now, for each. With when to fire
 * each of them, s from now; null: it can't be there in time.
 */
export function meeting(site: string, to: readonly [P3, P3], at: readonly [number, number]): { launch: Launch; fires: number } | null {
  const L = LAUNCHERS.find(l => l.name === site); if (!L) return null;
  const aim = Math.max(-ROUND, Math.min(ROUND, wrap(Math.atan2(to[0][0] - L.x, to[0][2] - L.z) - L.yaw))), c = Math.cos(L.yaw), s = Math.sin(L.yaw);
  const shots = to.map((p, i) => { const m = mouthAt(i, aim, FIRES_AT), h = Math.cos(FIRES_AT) * INSIDE, w = L.yaw + aim, from: P3 = [L.x + m[0] * c + m[2] * s - Math.sin(w) * h, BASE.y + m[1] - Math.sin(FIRES_AT) * INSIDE, L.z - m[0] * s + m[2] * c - Math.cos(w) * h]; return flight(from, w, FIRES_AT, p, i); });
  for (const f of shots) { const e = (f.n - 1) * 3; if (Math.hypot(f.at[e]! - f.to[0], f.at[e + 1]! - f.to[1], f.at[e + 2]! - f.to[2]) > 60) return null; }
  const a = at[0] - shots[0]!.time, b = at[1] - shots[1]!.time; if (a < 6) return null;
  return { launch: { site, x: L.x, z: L.z, yaw: L.yaw, aim, shots, due: [0, Math.max(0.6, b - a)] }, fires: a };
}

/** (`again`: the launcher's still up from that one, and fires the same way, at a point near its own) */
/** A drill: one launcher, one missile or two, a point of the sky for each. Null: nowhere's clear just now (there's none this time). */
export function plan(r: () => number, flying: readonly Flying[], site?: string, many?: number, again?: Launch): Launch | null {
  const may = site ? LAUNCHERS.filter(l => l.name === site) : LAUNCHERS; if (!may.length) return null;
  for (let go = 0; go < 14; go++) {
    const L = may[Math.floor(r() * may.length)]!, S = SKIES[r() < 0.6 ? 0 : 1]!, a = r() * 2 * Math.PI, d = Math.sqrt(r()) * S[2], X = again ? again.shots[0]!.to[0] + (r() - 0.5) * 900 : S[0] + Math.sin(a) * d, Z = again ? again.shots[0]!.to[2] + (r() - 0.5) * 900 : S[1] + Math.cos(a) * d, Y = HIGH[0] + r() * (HIGH[1] - HIGH[0]);
    const aim = again ? again.aim : Math.max(-ROUND, Math.min(ROUND, wrap(Math.atan2(X - L.x, Z - L.z) - L.yaw))), two = many ? many > 1 : r() < 0.5, shots: Flight[] = [];
    for (let i = 0; i < (two ? 2 : 1); i++) {
      const m = mouthAt(i, aim, FIRES_AT), c = Math.cos(L.yaw), s = Math.sin(L.yaw), to: P3 = i ? [X + (r() - 0.5) * 1400, Math.min(HIGH[1], Y + 300 + r() * 700), Z + (r() - 0.5) * 1400] : [X, Y, Z];
      // (it starts in its tube, its nose just inside the lid)
      const way = L.yaw + aim, h = INSIDE * Math.cos(FIRES_AT);
      shots.push(flight([L.x + m[0] * c + m[2] * s - Math.sin(way) * h, BASE.y + m[1] - INSIDE * Math.sin(FIRES_AT), L.z - m[0] * s + m[2] * c - Math.cos(way) * h], L.yaw + aim, FIRES_AT, to, i));
    }
    if (shots.every((f, i) => clearOf(f, flying, PLAN.fire + i * PLAN.second))) return { site: L.name, x: L.x, z: L.z, yaw: L.yaw, aim, shots };
  }
  return null;
}

const smooth = (t: number): number => { const k = Math.min(1, Math.max(0, t)); return k * k * k * (k * (k * 6 - 15) + 10); };
/** how far round its tubes are, and how high, `t` s into the drill (it's slow to start and to stop: it's heavy) */
export const roundAt = (l: Launch, t: number): number => l.aim * (t < PLAN.back ? smooth((t - PLAN.turn) / (PLAN.aimed - 1.5 - PLAN.turn)) : 1 - smooth((t - PLAN.back) / (PLAN.home - PLAN.back)));
export const upAt = (t: number): number => SAM.stands + (FIRES_AT - SAM.stands) * (t < PLAN.back ? smooth((t - PLAN.aimed + 5) / 4.5) : 1 - smooth((t - PLAN.back) / 5));
/** how the whole launcher rocks on its jacks as its weight's set going and stopped, `t` s into the drill, rad: small, and gone in a second or two */
export function rocks(t: number): number {
  let a = 0; for (const [at, k] of [[PLAN.turn + 0.6, 0.7], [PLAN.aimed - 2.2, -1], [PLAN.aimed - 4.2, 0.6], [PLAN.aimed - 0.8, -1.1], [PLAN.back + 0.8, -0.8], [PLAN.back + 4.4, 1], [PLAN.home - 0.8, 0.7]] as const) { const q = t - at; if (q > 0 && q < 5) a += k * 0.0042 * Math.exp(-q * 1.5) * Math.sin(q * 8.2); }
  return a;
}
/** … and as a missile goes, `q` s after: thrown back hard, then rocking to a stand */
export const recoil = (q: number): number => (q < 0 || q > 5 ? 0 : 0.03 * Math.exp(-q * 1.7) * Math.sin(q * 10.5));
/** how fast it's turning and raising, 0 … 1: what its motors and pumps are heard by */
export function working(l: Launch, t: number): { turn: number; lift: number } { return { turn: Math.min(1, Math.abs(roundAt(l, t + 0.05) - roundAt(l, t - 0.05)) * 10 / 0.2), lift: Math.min(1, Math.abs(upAt(t + 0.05) - upAt(t - 0.05)) * 10 / 0.05) }; }
/** how much the ground shakes `d` m from a launcher `t` s after a missile went, itself `off` m away by the time what's felt left it (Infinity: its motor's out), 0 … 1: none till it gets there */
export function shaken(d: number, t: number, off: number): number {
  const q = t - d / SOUND; if (q < 0) return 0; const k = 1 - smooth((d - 90) / 610);
  return k * Math.min(1, 1.1 * Math.exp(-q * 2.4) + 0.62 / (1 + (off / 260) ** 2) * Math.min(1, q * 8));
}

/** how much its lid's gone from the `i`th tube to be fired: 1 it's empty, 0 it's full again */
export const emptyAt = (l: Launch, i: number, t: number, fired = PLAN.fire + i * PLAN.second): number => i >= l.shots.length || t < fired ? 0 : 1 - smooth((t - PLAN.reload) / (PLAN.full - PLAN.reload));

/** The clock: seconds of the game going on, `dt` 0 while it's paused; what it is into the drill that's on (null: none is). */
export class DrillClock {
  t = 0; n = 0; private from: number | null = null;
  private own = false; private base = 0;
  constructor(public every = DRILL_EVERY) {}
  /** how often from now on (Infinity: never), counted from now */
  set(every: number): void { this.every = every; this.skip(); }
  /** begin one now, not by the clock */
  go(into = 0): void { this.from = this.t - into; this.own = true; }
  /** put it on, or back, by so much */
  shift(by: number): void { if (this.from !== null) this.from -= by; }
  private skip(): void { this.base = this.t; this.n = 0; }
  /** true: a drill's begun just now */
  tick(dt: number): boolean {
    this.t += dt; if (this.from !== null && this.t - this.from >= PLAN.over) this.drop();
    if (this.from !== null || Math.floor((this.t - this.base) / this.every) <= this.n) return false;
    this.n = Math.floor((this.t - this.base) / this.every); this.from = this.t; return true;
  }
  /** on to when the next one's due */
  next(): void { this.t = this.base + (this.n + 1) * this.every; }
  get into(): number | null { return this.from === null ? null : this.t - this.from; }
  /** (nowhere was clear: not this time) */
  drop(): void { this.from = null; if (this.own) { this.own = false; this.skip(); } }
}

// ---- what's heard, and when ------------------------------------------------------------------------------
/** when what's heard at (x, y, z) at `now` left the missile, s after it was fired (null: nothing's got here yet, or it's all gone by) */
export function leftAt(f: Flight, now: number, x: number, y: number, z: number): number | null {
  const p = { x: 0, y: 0, z: 0 }, late = (t: number): number => { whereAt(f, t, p); return t + Math.hypot(p.x - x, p.y - y, p.z - z) / SOUND; };
  if (now < late(0)) return null;
  // (faster than sound and coming at you it'd all come at once: the last of it's what counts)
  let hit: number | null = null; for (let t = f.time; t >= 0; t -= 0.1) if (late(t) <= now) { hit = t; break; }
  return hit === null || hit >= f.time - 0.05 ? null : hit;
}
/** when its crack gets to (x, y, z), and when that left it: where it comes at you faster than its own sound, what it gives off runs together and gets to you all at once; then it's past, or heading elsewhere. Null where it never does */
export function crackHeard(f: Flight, x: number, y: number, z: number): { at: number; left: number } | null {
  const p = { x: 0, y: 0, z: 0 }; let was = Infinity, falling = false; for (let t = 0; t <= f.time; t += 0.05) { whereAt(f, t, p); const q = t + Math.hypot(p.x - x, p.y - y, p.z - z) / SOUND; if (falling && q > was) return { at: was, left: t - 0.05 }; falling = t > 0 && q < was; was = q; }
  return null;
}
/** how loud a bang is `d` m off (1: beside it), and the highest of it the air lets through, Hz */
export const bangLoud = (d: number): number => (140 / Math.max(140, d)) ** 0.55 * (1 - smooth((d - 11000) / 7000));
export const bangCut = (d: number): number => Math.min(16000, Math.max(90, 1000 * (1400 / Math.max(1, d)) ** 0.8));
/** how loud the sirens are `d` m off: only at the base and about it, none in the city */
export const sirenLoud = (d: number): number => 1 / (1 + d / 260) * (1 - smooth((d - 2600) / 2400));
/** the siren's note `t` s into the drill, Hz, and how much of it there is: wound up, rising and falling, run down */
export function sirenAt(t: number, quiet: number = PLAN.quiet): { hz: number; loud: number } {
  if (t < 0 || t > quiet + 11) return { hz: 0, loud: 0 };
  const up = 1 - Math.exp(-t / 1.9), down = t > quiet ? Math.exp(-(t - quiet) / 3.4) : 1, wail = 0.5 - 0.5 * Math.cos((t - 3) * 2 * Math.PI / 7.5), hz = (330 + 190 * (t > 3 ? wail : 0)) * up * down;
  return { hz: Math.max(20, hz), loud: Math.min(1, (hz / 300) ** 1.6) };
}

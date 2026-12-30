/**
 * What comes back when the HIMARS has hit something in Iraq, worked out: a missile fired from there in a high arc down onto the air
 * base, where the Patriots go up to meet it. A game's: made-up missiles, made-up figures, and where they come down is open ground by
 * the runway. Pure.
 */
import { BASE, BATTERY, RUN, toWorldUV } from "./base/layout";
import { STEP, type Flight } from "./drill";

type P3 = readonly [number, number, number];
/** how high it goes, m; how long it's on its way, s; how many may be at once; how high over the base they're met, first and second, m */
export const RAID = { high: 20000, time: 80, most: 5, met: [5200, 3000] as const, burn: 15, long: 7.2, wide: 0.6 } as const;
/** how often the first stops it, and the second when that one hasn't */
export const STOPS = [0.7, 0.6] as const;

const GATHER = 4, done = (t: number): number => t - GATHER * (1 - Math.exp(-t / GATHER));
/** where it is `t` s after it went: from a stand, up and over, and down as steeply */
export function arcAt(from: P3, to: P3, t: number, out: { x: number; y: number; z: number }): typeof out {
  const u = Math.min(1, Math.max(0, done(Math.max(0, t)) / done(RAID.time)));
  out.x = from[0] + (to[0] - from[0]) * u; out.y = from[1] + (to[1] - from[1]) * u + 4 * RAID.high * u * (1 - u); out.z = from[2] + (to[2] - from[2]) * u; return out;
}
/** a stretch of it, as the smoke, the sound and the cameras take a flight */
export function stretch(from: P3, to: P3, t0: number, t1: number): Flight {
  const n = Math.round((t1 - t0) / STEP) + 1, at = new Float32Array(n * 3), p = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < n; i++) { arcAt(from, to, t0 + i * STEP, p); at.set([p.x, p.y, p.z], i * 3); }
  const end = (n - 1) * 3; return { from: [at[0]!, at[1]!, at[2]!], to: [at[end]!, at[end + 1]!, at[end + 2]!], tube: 0, at, n, burn: (n - 1) * STEP, time: (n - 1) * STEP, top: 0 };
}
/** when it comes down through `high` m over the base, s after it went */
export function downAt(from: P3, to: P3, high: number): number {
  let a = RAID.time / 2, b: number = RAID.time; const p = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (arcAt(from, to, m, p).y - BASE.y > high) a = m; else b = m; } return b;
}
/** somewhere on the base for one to be sent to: the runway and the open sand along it, nowhere near where anyone lives or works */
export function aimPoint(r: () => number): P3 {
  for (;;) {
    const u = (r() * 2 - 1) * 1350, v = r() < 0.4 ? RUN.v + (r() - 0.5) * 40 : -1120 + r() * 340;
    if (BATTERY.every(b => Math.hypot(b.u - u, b.v - v) > 260)) { const [x, z] = toWorldUV(u, v); return [x, BASE.y, z]; }
  }
}
/** where it's fired from: some kilometres from where the rocket hit, further into Iraq */
export function firedFrom(x: number, z: number, iraq: (x: number, z: number) => boolean, r: () => number): [number, number] {
  for (let i = 0; i < 40; i++) { const a = r() * 2 * Math.PI, d = 3500 + r() * 4500, X = x + Math.sin(a) * d, Z = z + Math.cos(a) * d; if (iraq(X, Z) && Math.hypot(X - BASE.x, Z - BASE.z) > 25000) return [X, Z]; }
  return [x, z];
}

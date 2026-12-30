/**
 * The HIMARS' rocket and its launcher's way of moving, worked out: from a tube at Al-Bariq up in a high arc and down onto a spot of empty
 * desert (desert.ts says where that may be). A game's figures, from what any encyclopaedia gives (a rocket some 3.9 m long, 0.227 m
 * through and 300 kg, several times the speed of sound). Pure.
 */
import { BASE, BATTERY, toWorldUV } from "./base/layout";
import { STEP, type Flight } from "./drill";

export type P3 = readonly [number, number, number];
export const ROCKET = { long: 3.94, wide: 0.227, mass: 300, fuel: 105, burn: 4.2 } as const;
/** the pod about its hinge, its own frame: x across, `high` off its floor, `from`/`to` along it; as it came it stood at `stands`; the hinge and the turntable's middle on the lorry (y, z) */
export const POD = { tubes: [[-0.364, 0.897], [0.364, 0.897], [0, 0.897], [-0.364, 0.53], [0.364, 0.53], [0, 0.53]] as const, from: -0.36, to: 3.74, r: 0.166, stands: 25.32 * Math.PI / 180, pin: [1.5, -3.05] as const, turn: -1.9, stowed: 0.07 } as const;
/** how fast it turns and lifts, rad/s, and how soon it's up to that */
const QUICK = { turn: 0.42, lift: 0.2, gather: 0.32 } as const;
/** between one rocket and the next, s */
export const EACH = 3.2;
/** as near and as far as it's fired, m */
export const NEAR = 5000, FAR = 140000;

export const STANDS = (() => { const b = BATTERY.find(q => q.what === "himars")!, [x, z] = toWorldUV(b.u, b.v); return { name: b.name, x, z, yaw: BASE.yaw + b.turn }; })();

/** a point `along` tube `i`, the pod turned by `aim` and lifted to `up`: in the world */
export function tubeAt(i: number, along: number, aim: number, up: number): P3 {
  const [x, h] = POD.tubes[i]!, c = Math.cos(up), s = Math.sin(up), y = POD.pin[0] + along * s + h * c, z = POD.pin[1] - POD.turn + along * c - h * s, a = Math.cos(aim), b = Math.sin(aim), X = x * a + z * b, Z = POD.turn - x * b + z * a, C = Math.cos(STANDS.yaw), S = Math.sin(STANDS.yaw);
  return [STANDS.x + X * C + Z * S, BASE.y + y, STANDS.z - X * S + Z * C];
}

/** turned or lifted a step on towards `to`: gathering way, and easing off before it's there */
export function slew(m: { at: number; v: number }, to: number, what: "turn" | "lift", dt: number): void {
  const most = QUICK[what], a = most * QUICK.gather * 2; let left = Math.min(dt, 1);
  while (left > 1e-6) { const h = Math.min(left, 1 / 60), off = to - m.at, want = Math.sign(off) * Math.min(most, Math.sqrt(2 * a * 0.8 * Math.abs(off))); m.v += Math.max(-a * h, Math.min(a * h, want - m.v)); if (Math.abs(off) < 4e-4 && Math.abs(m.v) < a * h * 1.5) { m.at = to; m.v = 0; return; } m.at += m.v * h; left -= h; }
}

const G = 9.81, THRUST = 98000, AREA = Math.PI * (ROCKET.wide / 2) ** 2, air = (y: number): number => 1.2 * Math.exp(-Math.max(0, y) / 8500);
/**
 * One flight, pointed (yaw, up) from `from`: its motor for some four seconds, then on by itself, its weight and the air on it all the way;
 * its small fins bring it round onto `to` once it's near enough over it to come down steeply. `free`: as it'd fall with no fins at all,
 * till it's as low as `to` again (how far that is, is what the lift's found from).
 */
function fly(from: P3, yaw: number, up: number, to: P3, burn: number, free: boolean): { at: number[]; n: number; miss: number; top: number } {
  const at: number[] = []; let [x, y, z] = from, dx = Math.sin(yaw) * Math.cos(up), dy = Math.sin(up), dz = Math.cos(yaw) * Math.cos(up), v = 0, t = 0, top = 0, on = false; const h = free ? 1 / 15 : STEP;
  while (t < 420) {
    if (!free) at.push(x, y, z);
    const wx = to[0] - x, wy = to[1] - y, wz = to[2] - z, flat = Math.hypot(wx, wz), off = Math.hypot(flat, wy);
    if (free ? dy < 0 && y <= to[1] : t > 2 && (off < v * h * 1.5 || y <= to[1] && dy < 0)) { if (!free) at.push(...to); return { at, n: at.length / 3, miss: free ? Math.hypot(x - from[0], z - from[2]) : off, top }; }
    const mass = ROCKET.mass - ROCKET.fuel * Math.min(1, t / ROCKET.burn), rho = air(y), drag = 0.5 * rho * v * v * 0.2 * AREA;
    v = Math.max(0, v + (((t < burn ? THRUST : 0) - drag) / mass - G * dy) * h); top = Math.max(top, v);
    if (t > 0.4 && v > 30) {
      // (its weight bends it over)
      dy -= G * h / v; let l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      if (!free) {
        const ux = wx / off, uy = wy / off, uz = wz / off; on ||= t > burn && -wy > flat * 0.75;
        // (over it: round and down onto it. Till then only its heading's kept)
        const c = Math.min(1, Math.max(-1, ux * dx + uy * dy + uz * dz)), turn = Math.acos(c);
        if (on && turn > 1e-6) { const w = Math.min(1, h * Math.min(0.62, turn * 3.2) / turn), s = Math.sin(turn), a = Math.sin((1 - w) * turn) / s, b = Math.sin(w * turn) / s; dx = dx * a + ux * b; dy = dy * a + uy * b; dz = dz * a + uz * b; }
        else if (!on && flat > 50) { const f = Math.hypot(dx, dz), k2 = Math.min(1, h * 0.8); dx += (wx / flat * f - dx) * k2; dz += (wz / flat * f - dz) * k2; }
        l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      }
    }
    x += dx * v * h; y += dy * v * h; z += dz * v * h; t += h;
  }
  return { at, n: at.length / 3, miss: Infinity, top };
}
const LOW = 0.56, HIGH = 1.0;
/** how long its motor's lit for a target so far off: near ones take less */
const burnFor = (d: number): number => Math.min(ROCKET.burn, 1.15 + d / 14000);
/** how high the pod's lifted for a target: as low as gets it there, no lower than clears the cab and the walls */
export function liftFor(to: P3): number {
  const from = tubeAt(2, 1.7, 0, LOW), d = Math.hypot(to[0] - from[0], to[2] - from[2]) * 1.012, burn = burnFor(d), far = (up: number): number => fly(from, 0, up, to, burn, true).miss;
  if (far(LOW) >= d) return LOW; let a = LOW, b = HIGH; for (let i = 0; i < 11; i++) { const m = (a + b) / 2; if (far(m) < d) a = m; else b = m; } return b;
}
/** which way the pod turns for it, from straight over the cab */
export const aimFor = (x: number, z: number): number => { const a = Math.atan2(x - STANDS.x, z - STANDS.z) - STANDS.yaw; return Math.atan2(Math.sin(a), Math.cos(a)); };
/** a rocket's flight out of tube `i` onto `to`; how far off it would have come down is `miss` */
export function rocketFlight(i: number, aim: number, up: number, to: P3): Flight & { miss: number } {
  const from = tubeAt(i, 1.7, aim, up), burn = burnFor(Math.hypot(to[0] - from[0], to[2] - from[2])), f = fly(from, STANDS.yaw + aim, up, to, burn, false);
  return { from: from as never, to: to as never, tube: i, at: Float32Array.from(f.at), n: f.n, burn, time: (f.n - 1) * STEP, top: f.top, miss: f.miss };
}

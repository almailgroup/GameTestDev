/**
 * What a warplane fires at the range, as a game has it (made up, no more than it takes to look right): shells that fly where the nose
 * points, bombs that fall, missiles that light, speed up and bend towards what they were let go at. Where each goes and where it comes
 * down, and the one rule: nothing leaves a plane unless both it and the place it'd come down are over the range. Pure (no three.js).
 */
import { inRange, TARGETS, type Target } from "./range";
import type { JetId, WeaponId } from "./types";

export type Arm = "cannon" | "missile" | "bomb";
export const ARMS: readonly Arm[] = ["cannon", "missile", "bomb"];
export const ARM_NAMES: Record<Arm, string> = { cannon: "Cannon", missile: "Missile", bomb: "Bomb" };
/** the shells it goes up with (brochure figures), how many a second leave it, and about where from, in its own frame (+x its left) */
export const CANNON: Partial<Record<JetId, { rounds: number; rate: number; at: readonly [number, number, number] }>> = {
  f16: { rounds: 510, rate: 100, at: [0.6, 2.55, 3.9] }, f15: { rounds: 940, rate: 100, at: [-1.8, 2.85, 4.2] }, f18: { rounds: 578, rate: 100, at: [0, 2.75, 7.6] }, a10: { rounds: 1174, rate: 65, at: [0, 1.75, 7.6] },
};
const BOMBS: readonly WeaponId[] = ["jdam", "jdam2", "kab500", "paveway"];
export const armOf = (w: WeaponId): Arm => (BOMBS.includes(w) ? "bomb" : "missile");

export interface P3 { x: number; y: number; z: number }
export interface Shot { arm: Arm; at: P3; v: P3; /** which way its nose points */ to: P3; age: number; aim: Target | null; /** what it struck, once it has */ hit: Target | null }
/** m/s a shell leaves with; s it's followed for; s a missile falls before it lights, burns, and flies at all; how much faster it gets, m/s²; how quickly it turns, rad/s */
export const SHELL = 1000, SHELL_LIFE = 4.2, LIGHTS = 0.35, BURNS = 2.4, FLIES = 16, PUSH = 190, TURNS = 0.95, FASTEST = 950;
const G = 9.81, clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
type Ground = (x: number, z: number) => number;
const SOLID = TARGETS.filter(t => t.kind !== "circle");

export function shot(arm: Arm, at: P3, v: P3, to: P3, aim: Target | null = null): Shot {
  const k = arm === "cannon" ? SHELL : 0; return { arm, at: { ...at }, v: { x: v.x + to.x * k, y: v.y + to.y * k, z: v.z + to.z * k }, to: { ...to }, age: 0, aim, hit: null };
}
/** the target somewhere is in, or null: what stands there is taken as its box, a little fuller */
export function struck(x: number, y: number, z: number, ground: Ground, spare = 0.6): Target | null {
  for (const t of SOLID) {
    const dx = x - t.x, dz = z - t.z, r = Math.max(t.size[0], t.size[2]); if (dx * dx + dz * dz > (r + spare) * (r + spare)) continue;
    const c = Math.cos(t.yaw), s = Math.sin(t.yaw), foot = ground(t.x, t.z) + (t.up ?? 0);
    if (Math.abs(dx * c - dz * s) < t.size[0] / 2 + spare && Math.abs(dx * s + dz * c) < t.size[2] / 2 + spare && y > foot - 1 && y < foot + t.size[1] + spare) return t;
  }
  return null;
}
/** On by dt: "fly", "down" (it's struck the ground, or `hit`; `at` is where), or "gone" (spent in the air). */
export function step(s: Shot, dt: number, ground: Ground): "fly" | "down" | "gone" {
  const { at, v, to } = s; s.age += dt;
  if (s.arm === "missile" && s.age > LIGHTS) {
    // (it turns towards what it's after, its speed coming round with it)
    let sp = Math.hypot(v.x, v.y, v.z) || 1; const burn = s.age < LIGHTS + BURNS; sp = burn ? Math.min(Math.max(sp, FASTEST), sp + PUSH * dt) : Math.max(180, sp * (1 - 0.09 * dt));
    if (s.aim) {
      const up = ground(s.aim.x, s.aim.z) + (s.aim.up ?? 0) + s.aim.size[1] * 0.5, dx = s.aim.x - at.x, dy = up - at.y, dz = s.aim.z - at.z, d = Math.hypot(dx, dy, dz) || 1, q = turned(to, { x: dx / d, y: dy / d, z: dz / d }, TURNS * dt * clamp((s.age - LIGHTS) * 2.5, 0, 1)); to.x = q.x; to.y = q.y; to.z = q.z;
    }
    v.x = to.x * sp; v.y = to.y * sp; v.z = to.z * sp;
  } else { v.y -= G * dt; if (s.arm === "bomb") { const sp = Math.hypot(v.x, v.y, v.z), k = 1 - 0.00006 * sp * dt; v.x *= k; v.y *= k; v.z *= k; const q = turned(to, { x: v.x / sp, y: v.y / sp, z: v.z / sp }, 1.1 * dt); to.x = q.x; to.y = q.y; to.z = q.z; } }
  // (near the ground looked at every few metres: a shell goes sixteen in a frame)
  const far = Math.hypot(v.x, v.y, v.z) * dt, low = at.y - ground(at.x, at.z) < 60 + Math.max(0, -v.y * dt), n = low ? Math.max(1, Math.ceil(far / 2)) : 1, h = dt / n;
  for (let i = 0; i < n; i++) {
    at.x += v.x * h; at.y += v.y * h; at.z += v.z * h; if (!low) break;
    const t = struck(at.x, at.y, at.z, ground); if (t) { s.hit = t; return "down"; }
    const g = ground(at.x, at.z); if (at.y <= g) { at.y = g; return "down"; }
  }
  if (!low) { const g = ground(at.x, at.z); if (at.y <= g) { at.y = g; return "down"; } }
  return s.age > (s.arm === "cannon" ? SHELL_LIFE : s.arm === "missile" ? FLIES : 90) ? "gone" : "fly";
}
/** a direction turned towards another by at most `most` rad */
export function turned(a: P3, b: P3, most: number): P3 {
  const dot = clamp(a.x * b.x + a.y * b.y + a.z * b.z, -1, 1), w = Math.acos(dot); if (w <= most || w < 1e-5) return w < 1e-5 ? a : b;
  // (straight behind: any way round will do)
  if (Math.PI - w < 1e-3) return turned(a, { x: a.z, y: a.y, z: -a.x }, most);
  const p = Math.sin(w - most) / Math.sin(w), q = Math.sin(most) / Math.sin(w); return { x: a.x * p + b.x * q, y: a.y * p + b.y * q, z: a.z * p + b.z * q };
}
/** Where one let go now would end, and in how long: coarser steps than the real one takes. */
export function foresee(arm: Arm, at: P3, v: P3, to: P3, ground: Ground, aim: Target | null = null): { x: number; y: number; z: number; t: number; down: boolean } {
  const s = shot(arm, at, v, to, aim), dt = arm === "cannon" ? 1 / 20 : arm === "bomb" ? 1 / 8 : 1 / 15; let r = step(s, dt, ground); while (r === "fly") r = step(s, dt, ground);
  return { ...s.at, t: s.age, down: r === "down" };
}
/** what a missile would go for: the target nearest to where the nose points, no more than a hand's breadth off it, 700 m to 9 km away */
export function aimed(at: P3, to: P3, ground: Ground): Target | null {
  let best: Target | null = null, least = 0.3; if (!inRange(at.x, at.z, 9000)) return null;
  for (const t of SOLID) { const dx = t.x - at.x, dy = ground(t.x, t.z) + t.size[1] / 2 - at.y, dz = t.z - at.z, d = Math.hypot(dx, dy, dz); if (d < 700 || d > 9000) continue; const w = Math.acos(clamp((dx * to.x + dy * to.y + dz * to.z) / d, -1, 1)); if (w < least) { least = w; best = t; } }
  return best;
}
/** the rule: the plane over the range, and where it'd end over it too, with room to spare */
export const mayFire = (from: { x: number; z: number }, end: { x: number; z: number }): boolean => inRange(from.x, from.z) && inRange(end.x, end.z, -120);

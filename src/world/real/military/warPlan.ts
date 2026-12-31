/**
 * The war, worked out: a made-up one, against made-up places. What the other side has (launch sites, a radar, stores), all of it on empty
 * ground kilometres from any house or road, nobody at any of it; what each of the base's jets does to it, and its way there and home; and
 * the waves of missiles that come back for as long as there's anything left to fire them. Pure.
 */
import { FIELD } from "./base/field";
import { G, WAYS, type Track, type Way, when, moment } from "./sortie";
import type { JetId, WeaponId } from "./types";

export interface Country { id: string; name: string }
/** who war can be declared on */
export const COUNTRIES: readonly Country[] = [{ id: "iraq", name: "Iraq" }];
export type SiteKind = "launch" | "radar" | "depot" | "fuel";
export interface WarSite { id: string; country: string; name: string; kind: SiteKind; x: number; z: number; yaw: number; /** how many hits it takes */ takes: number; /** what's gained by it */ gain: string }
export const SITES: readonly WarSite[] = [
  { id: "l1", country: "iraq", name: "Launch site 1", kind: "launch", x: -5125, z: -85375, yaw: 0.4, takes: 6, gain: "Fewer missiles in each wave" },
  { id: "l2", country: "iraq", name: "Launch site 2", kind: "launch", x: -8375, z: -99875, yaw: -0.7, takes: 6, gain: "Fewer missiles in each wave" },
  { id: "l3", country: "iraq", name: "Launch site 3", kind: "launch", x: -14875, z: -101125, yaw: 1.3, takes: 6, gain: "Fewer missiles in each wave" },
  { id: "r1", country: "iraq", name: "Radar station", kind: "radar", x: 2125, z: -91625, yaw: 0.9, takes: 4, gain: "Longer between the waves" },
  { id: "d1", country: "iraq", name: "Missile store", kind: "depot", x: -6375, z: -113625, yaw: 0.2, takes: 6, gain: "One missile fewer in each wave" },
  { id: "f1", country: "iraq", name: "Fuel store", kind: "fuel", x: -125, z: -110625, yaw: -0.3, takes: 4, gain: "Longer between the waves" },
];
export const siteOf = (id: string): WarSite | undefined => SITES.find(s => s.id === id);
/** a hit this near a site's middle counts, m */
export const REACH = 190;
export type Hurt = Readonly<Record<string, number>>;
export const whole = (): Record<string, number> => Object.fromEntries(SITES.map(s => [s.id, s.takes]));
const stands = (h: Hurt, s: WarSite): boolean => (h[s.id] ?? 0) > 0;
/** the launch sites that can still fire */
export const firing = (h: Hurt): WarSite[] => SITES.filter(s => s.kind === "launch" && stands(h, s));
/** how many missiles come at once: never fewer than five while any site can fire */
export const waveSize = (h: Hurt): number => { const n = firing(h).length; return n ? 4 + n + (SITES.some(s => s.kind === "depot" && stands(h, s)) ? 1 : 0) : 0; };
/** … and how long from one wave to the next, s */
export const waveEvery = (h: Hurt): number => 125 + (SITES.some(s => s.kind === "radar" && stands(h, s)) ? 0 : 40) + (SITES.some(s => s.kind === "fuel" && stands(h, s)) ? 0 : 30);
/** the first comes this long after the first hit, or after war's declared if nothing's been done, s; between two missiles of a wave, s */
export const ANSWERS = 12, WAITS = 180, APART = 3;

/** What each does: how fast and how high it goes in, m/s and m; how many bombs each jet lets go, how far apart, s; how many jets fly together, and how many such flights there are. */
export interface Striker { id: JetId; name: string; fast: number; high: number; bombs: number; gap: number; jets: 1 | 2; flights: number; weapon: WeaponId; wide: number }
export const STRIKERS: readonly Striker[] = [
  { id: "f16", name: "F-16 Fighting Falcon", fast: 480, high: 2400, bombs: 2, gap: 0.2, jets: 2, flights: 2, weapon: "paveway", wide: 34 },
  { id: "f18", name: "F/A-18 Super Hornet", fast: 460, high: 2400, bombs: 3, gap: 0.16, jets: 2, flights: 2, weapon: "jdam2", wide: 45 },
  { id: "f15", name: "F-15E Strike Eagle", fast: 480, high: 2700, bombs: 4, gap: 0.14, jets: 2, flights: 2, weapon: "jdam2", wide: 52 },
  { id: "a10", name: "A-10 Thunderbolt", fast: 195, high: 900, bombs: 3, gap: 0.3, jets: 2, flights: 1, weapon: "paveway", wide: 34 },
  { id: "b52", name: "B-52 Stratofortress", fast: 245, high: 4000, bombs: 16, gap: 0.09, jets: 1, flights: 1, weapon: "jdam", wide: 60 },
];
export const strikerOf = (id: unknown): Striker | undefined => STRIKERS.find(s => s.id === id);
/** how it flies when it's sent: its own ways, faster */
export const strikeWays = (s: Striker): (typeof WAYS)[JetId] => ({ ...WAYS[s.id], push: WAYS[s.id].push * 1.25, dash: s.fast, patrol: Math.max(WAYS[s.id].patrol, s.fast < 300 ? s.fast : 0) });

/** There, over it in a straight line, round, and home to the runway from its far end. */
export function route(s: Striker, x: number, z: number): Way[] {
  const R = FIELD.runway, L = R.length, dx = (R.b.x - R.a.x) / L, dz = (R.b.z - R.a.z) / L, ex = -dz, ez = dx, by = (on: number, out: number, y: number, r?: number): Way => ({ x: R.a.x + dx * on + ex * out, z: R.a.z + dz * on + ez * out, y: FIELD.top + y, ...(r ? { r } : {}) });
  // (from where it's got to once it's up and round)
  const from = by(9000, 5000, 0), d = Math.hypot(x - from.x, z - from.z), ux = (x - from.x) / d, uz = (z - from.z) / d, r = Math.max(WAYS[s.id].turn, s.fast ** 2 / (G * 4.2)), y = s.high, at = (k: number, out = 0): Way => ({ x: x + ux * k - uz * out, z: z + uz * k + ux * out, y, dash: true, r });
  return [at(-(d - (s.id === "b52" ? 13000 : 1500))), at(-9000), at(0), at(r * 1.4 + 1500), at(r * 1.4 + 1500, -r * 2.4), at(-(d - (s.id === "b52" ? 26000 : 14000)), -r * 2.4), ...(s.id === "b52" ? [by(6000, 15000, 1800), by(-9000, 15000, 1100), by(-25000, 13500, 800), by(-26000, 0, 760)] : [by(3000, 8500, 1500), by(-6000, 7600, 900), by(-16500, 6500, 700), by(-17500, 0, 640)])];
}
/** when it's right over it, s after it began to roll */
export function over(t: Track, x: number, z: number): number {
  const m = moment(); let best = 0, least = Infinity; for (let s = t.off; s < t.on; s += 0.25) { when(t, s, m); const d = (m.x - x) ** 2 + (m.z - z) ** 2; if (d < least) { least = d; best = s; } } return best;
}
export interface Bomb { /** let go, and down, s after the leader began to roll */ from: number; down: number; ax: number; ay: number; az: number; x: number; y: number; z: number; jet: number }
/** Its bombs: each goes on as fast as the jet was going while it falls, and comes down by the place. */
export function bombs(s: Striker, t: Track, x: number, y: number, z: number, r: () => number): Bomb[] {
  const mid = over(t, x, z), m = moment(), out: Bomb[] = []; when(t, mid, m); const fall = Math.sqrt(2 * Math.max(50, m.y - y) / G), v = m.speed, sx = Math.sin(m.yaw), sz = Math.cos(m.yaw);
  for (let j = 0; j < s.jets; j++) for (let i = 0; i < s.bombs; i++) {
    const late = j * 0.9 + (i - (s.bombs - 1) / 2) * s.gap, from = mid - fall + late; when(t, from, m); const along = (i - (s.bombs - 1) / 2) * s.gap * v * (s.jets > 1 ? 0.35 : 1), side = (r() - 0.5) * 2 * s.wide * 0.6 + (j ? 1 : -1) * (s.jets > 1 ? s.wide * 0.35 : 0), rx = -sz, rz = sx, off = j ? 14 : 0;
    out.push({ from, down: from + fall, ax: m.x + rx * off, ay: m.y - 1.2, az: m.z + rz * off, x: x + sx * along + rx * side, y, z: z + sz * along + rz * side, jet: j });
  }
  return out.sort((a, b) => a.down - b.down);
}
/** where one is on its way down, 0 … 1 of it */
export const bombAt = (b: Bomb, u: number, o: { x: number; y: number; z: number }): typeof o => { o.x = b.ax + (b.x - b.ax) * u; o.z = b.az + (b.z - b.az) * u; o.y = b.ay + (b.y - b.ay) * u * u; return o; };

/** on alert at the runway's end this long before it rolls, s */
export const ALERT = 14;
/** a flight's two turns on the runway, s from now */
export interface Slot { up: readonly [number, number]; down: readonly [number, number] }
/** `into`: how long it's been going (rolling at 0) */
export const slotOf = (t: Track, into: number, jets: number): Slot => ({ up: [-ALERT - into, Math.min(t.off, 14) - into], down: [t.on - 26 - into, t.time + (jets - 1) * 15 - into] });
const meets = (a: readonly [number, number], b: readonly [number, number]): boolean => a[0] < b[1] && b[0] < a[1];
/** how long it has to wait for the runway to be its own both times, s */
export function waitFor(t: Track, jets: number, others: readonly Slot[]): number {
  for (let w = 1; w < 240; w += 2) { const s = slotOf(t, -w - ALERT, jets); if (others.every(o => !meets(s.up, o.up) && !meets(s.up, o.down) && !meets(s.down, o.up) && !meets(s.down, o.down))) return w; } return 240;
}

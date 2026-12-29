import type { BoatKind } from "../../engine/boat/boats";
import type { BodyParams } from "../../engine/character/params";
import { personFor, type DressName } from "../../engine/character/people/look";
import { childOf, girlsFor, type GirlDress } from "../../engine/character/people/child";
import { FERRY } from "../../world/real/sea/ferryShape";
import type { Lane } from "../../world/real/sea/lanes";

/**
 * Who's aboard each boat that goes about by itself: a dhow's crew, two with their lines over the side, a family or friends on a day out, one on
 * a jet ski; no two boats' alike, and other people another day. Whoever they are, each has a place aboard of their own. Plain data.
 */
export type How = "helm" | "sit" | "stand" | "crouch" | "rail" | "floor";
/** a place aboard, the boat's frame: sat, the seat under the hips; else the floor under the feet (`rail`: how high it is over them) */
export interface Place { how: How; at: readonly [number, number, number]; yaw: number; rail?: number; /** only while it lies still */ still?: boolean }
export interface Mate { place: Place; seed: number; params: BodyParams; child: boolean }

const P = (how: How, x: number, y: number, z: number, yaw = 0, more: Partial<Place> = {}): Place => ({ how, at: [x, y, z], yaw, ...more }), H = Math.PI / 2;
export const HELM: Place = { how: "helm", at: [0, 0, 0], yaw: 0 };
export const PLACES: Record<BoatKind, readonly Place[]> = {
  speedboat: [P("sit", 0.52, 0.65, -0.36), P("sit", -0.62, 0.51, -2.43), P("sit", 0.62, 0.51, -2.43), P("sit", 0, 0.51, -2.43)],
  skiff: [P("sit", 0.02, 0.555, 1.02, H * 0.95), P("sit", -0.4, 0.47, -2.42, -0.5), P("stand", 0.42, 0.12, -1.2, H * 0.9, { still: true })],
  jetski: [],
  dhow: [P("crouch", 0.12, 0.78, 2.22, 0.15), P("rail", 1.52, 0.78, -0.62, H, { rail: 0.8 }), P("sit", 0.42, 1.81, -1.52, 0.2), P("stand", -0.42, 0.78, 0.35, -0.7), P("floor", 0.86, 1.64, -6.28, -H * 0.8), P("rail", -1.5, 0.78, 1.32, -H, { rail: 0.76 })],
};
/** a few numbers 0 … 1 from one, the same every time */
function dice(seed: number): () => number { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const seedOf = (id: string, day: number): number => { let h = 2166136261 ^ Math.imul(day + 7, 0x9e3779b1); for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); return (h ^ (h >>> 13)) >>> 0; };

/** A family's child: a boy in what's said, or as often a girl. */
const OUTING: readonly GirlDress[] = ["girlTee", "girlTunic", "girlShirtDress", "girlFrock", "girlSkirt", "girlScarf"];
const kidOf = (seed: number, boys: DressName, tall: number, girls: boolean): BodyParams => { const of = girlsFor(tall, OUTING); return childOf(seed, girls && (seed >>> 3) % 2 ? of[(seed >>> 5) % of.length]! : boys, tall); };

/** The ferry's passengers on its open deck: on the benches, by the rails, at the stern; families together. Fewer by night. */
export function passengers(boat: number, trip: number, hour: number, weekend: boolean, winter: boolean, few: boolean): Mate[] {
  const s0 = seedOf(`ferry-${boat}`, trip), r = dice(s0), D = FERRY.deck, out: Mate[] = [], pick = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)]!, busy = hour < 5.5 || hour > 21 ? 0.35 : weekend ? 1 : 0.75, most = Math.max(2, Math.round((few ? 4 : 12) * busy)), taken = new Set<string>();
  const put = (place: Place, dress: DressName, years: number, child = false): void => { const seed = (s0 + 7919 * (out.length + 1)) >>> 0; out.push({ place, seed, child, params: child ? kidOf(seed, dress, 108 + Math.floor(r() * 32), true) : personFor(seed, { place: "corniche", dress, years, winter, hour }) }); };
  const bench = (): [number, number] => { for (let i = 0; i < 40; i++) { const z = pick(FERRY.rows), side = r() < 0.5 ? -1 : 1, key = `${z}|${side}`; if (!taken.has(key)) { taken.add(key); return [side, z]; } } return [0, 0]; }, seat = (side: number, z: number, k: number): Place => P("sit", side * (1.15 + k * 0.78), D + FERRY.seat, z);
  const rail = (z: number, side: number): Place => P("rail", side * (FERRY.side - 0.33), D, z, side * H, { rail: FERRY.rail });
  const he = ["dishdasha", "dishdashaCap", "teeJeans", "polo", "kameez", "capTee", "dishdashaBare"] as const, she = ["abaya", "abayaColour", "sportHijab", "tunicHijab"] as const, zs = [-12.6, -10.9, -9.2, -7.5, -5.7, -3.6, -1.4, 1.2].sort(() => r() - 0.5);
  while (out.length < most) {
    const k = r(), left = most - out.length; if (k < 0.34 && left >= 3) { const [s, z] = bench(); if (!s) break; put(seat(s, z, 0), pick(he), 30 + r() * 15); put(seat(s, z, 1), pick(["teeJeans", "dishdashaBare", "sweater"] as const), 9, true); put(seat(s, z, 2), pick(she), 27 + r() * 13); }
    else if (k < 0.55 && left >= 2) { const [s, z] = bench(); if (!s) break; put(seat(s, z, 0.1), pick(he), 20 + r() * 45); put(seat(s, z, 1.15), pick(he), 20 + r() * 45); } else if (k < 0.68) { const [s, z] = bench(); if (!s) break; put(seat(s, z, 1.6 * r()), r() < 0.6 ? pick(he) : pick(she), 22 + r() * 45); }
    else { const z = zs.pop(); if (z === undefined) break; put(rail(z, r() < 0.5 ? -1 : 1), r() < 0.66 ? pick(he) : pick(she), 19 + r() * 40); }
  } return out;
}

export function crewOf(lane: Pick<Lane, "id" | "kind" | "errand">, day: number, winter: boolean): Mate[] {
  const s0 = seedOf(`${lane.id}/${lane.errand}`, day), r = dice(s0), pick = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)]!, out: Mate[] = [], put = (place: Place, dress: DressName, years: number, child = false) => { const seed = (s0 + 7919 * (out.length + 1)) >>> 0; out.push({ place, seed, child, params: child ? kidOf(seed, dress, 108 + Math.floor(r() * 32), lane.kind !== "skiff") : personFor(seed, { place: "corniche", dress, years, winter, hour: 12 }) }); }, p = PLACES[lane.kind];
  if (lane.errand === "dhow") {
    put(HELM, pick(["dishdashaCap", "dishdashaShemagh", "kameez", "capTee"] as const), 38 + r() * 24); const work = ["capTee", "kameez", "teeJeans", "capTee", "kameez"] as const; const from = Math.floor(r() * 5), n = 3 + Math.floor(r() * 2.4), order = [0, ...[1, 2, 3, 4, 5].sort(() => r() - 0.5)];
    for (let i = 0; i < n; i++) put(p[order[i]!]!, p[order[i]!]!.how === "floor" ? pick(["kameez", "dishdashaCap", "teeJeans"] as const) : work[(from + i) % 5]!, 20 + r() * 34); return out;
  }
  if (lane.kind === "jetski") { put(HELM, pick(["sport", "sport", "capTee", "teeJeans"] as const), 18 + r() * 14); return out; }
  if (lane.kind === "skiff") { put(HELM, pick(["dishdashaBare", "capTee", "teeJeans", "dishdashaCap"] as const), 30 + r() * 28); const boy = r() < 0.45; put(p[0]!, boy ? pick(["teeJeans", "dishdashaBare"] as const) : pick(["teeJeans", "capTee", "polo"] as const), 24 + r() * 30, boy); if (r() < 0.55) put(p[lane.errand === "anchor" || r() < 0.5 ? 2 : 1]!, pick(["polo", "teeJeans", "capTee"] as const), 22 + r() * 30); return out; }
  if (r() < 0.62) {
    // a family: the father at the wheel, the mother by him, the children (and an aunt, or a grandmother) on the bench
    put(HELM, pick(["dishdashaBare", "polo", "teeJeans", "sport"] as const), 32 + r() * 14); put(p[0]!, pick(["abaya", "sportHijab", "tunicHijab", "abaya"] as const), 28 + r() * 12); const kids = 1 + Math.floor(r() * 2.5), order = [1, 2, 3].sort(() => r() - 0.5);
    for (let i = 0; i < Math.min(3, kids); i++) put(p[order[i]!]!, pick(["teeJeans", "dishdashaBare", "sweater"] as const), 9, true); if (kids < 3 && r() < 0.5) put(p[order[kids]!]!, pick(["abaya", "sportHijab"] as const), r() < 0.5 ? 58 : 22);
  } else { put(HELM, pick(["sport", "teeJeans", "capTee", "polo"] as const), 20 + r() * 12); const n = 1 + Math.floor(r() * 3.4), order = [0, 1, 2, 3]; for (let i = 0; i < n; i++) put(p[order[i]!]!, pick(["teeJeans", "sport", "capTee", "dishdashaBare", "polo"] as const), 19 + r() * 13); }
  return out;
}

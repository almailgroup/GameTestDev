import type { Airliner } from "../../engine/flight/airliner";
import { edgesOf, flownAs } from "../../world/real/airfield/flown";
import { TYPES, type P3, type PlaneType, type TypeId } from "../../world/real/airfield/fleet";
import type { DeckKind } from "./Panels";
import { DC10_WING, type WingPlan } from "./Wing";

/**
 * Every kind of plane the player can fly, as the flying needs it: its numbers for the flight model, where its door is, where
 * the pilot's eyes and the other cameras are, which flight deck it has, what of it mustn't meet anything, and where it leaves
 * trails. An airliner's all come from the airport's own table (world/real/airfield/fleet.ts, from its makers' published
 * figures): nothing's told twice.
 */
export interface Ride {
  id: string; name: string; spec: Airliner;
  /** where somebody stands who's just got out: left of and ahead of the main wheels, m */
  door: { left: number; ahead: number };
  eye: P3; window: P3; fin: P3;
  /** its middle, that the cameras outside look at; and how big it is beside the DC-10, which they were set for */
  middle: P3; big: number;
  deck: DeckKind | null;
  /** its wing's moving parts, for the drawing of our own (null: the airport's drawing, which moves what it can) */
  wing: WingPlan | null;
  edges: readonly P3[];
  /** half its body's width, its nose and its tail (ahead), its wings' leading edge at root and tip, how deep; for others to keep clear of */
  shape: { wide: number; nose: number; tail: number; root: P3; tip: P3; deep: readonly [number, number]; plane: { at: P3; span: number; deep: number } };
  trails: { engines: readonly P3[]; tips: P3; flaps: P3; /** to the wheels on each side */ wheels: number; middle: number };
}
const half = (a: P3, b: P3, k: number): P3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
function airliner(id: TypeId): Ride {
  const t: PlaneType = TYPES[id], w = t.wing, dc10 = id === "dc10", mid = dc10 ? -0.25 : 0, boeing = id === "b777" || id === "b787";
  return {
    id, name: t.name, spec: flownAs(id), door: { left: t.doors[0]![0] + 4.45, ahead: t.doors[0]![2] + 0.3 }, eye: t.eye, window: t.window, fin: [mid, t.size[2] + 1.6, t.fin[2]],
    middle: [mid, (t.body[1] + t.body[2]) / 2, t.nose - t.size[0] / 2 - 0.95], big: Math.max(t.size[0], t.size[1]) / 55.5,
    // (the captain's hand can't yet hold a stick by the window: the Airbuses' decks have a yoke for now)
    deck: { stick: false, engines: dc10 || boeing || t.engines.length < 4 ? t.engines.length as 2 | 3 : 4 }, wing: dc10 ? DC10_WING : null, edges: edgesOf(id),
    shape: { wide: t.body[0] / 2 + 0.4, nose: t.nose - 1.7, tail: t.nose - t.size[0] + 3, root: w.root, tip: w.tip, deep: w.deep, plane: t.tailplane },
    trails: { engines: t.engines.map((e): P3 => [e.at[0], e.at[1], e.at[2] - e.r * (dc10 && Math.abs(e.at[0]) < 1 ? 5.6 : 10)]), tips: [w.tip[0], w.tip[1], w.tip[2] - w.deep[1] / 2], flaps: half([w.root[0], w.root[1], w.root[2] - w.deep[0] * 0.75], [w.tip[0], w.tip[1], w.tip[2] - w.deep[1] / 2], 0.65), wheels: t.track / 2, middle: mid },
  };
}
const made = new Map<string, Ride>();
export function rideOf(id: TypeId): Ride { let r = made.get(id); if (!r) made.set(id, r = airliner(id)); return r; }

/** (x left, z ahead of its main wheels): is that over its body, its wings or its tailplane? Within half a metre or so. (pure) */
export function over(s: Ride["shape"], x: number, z: number): boolean {
  const l = Math.abs(x); if (l < s.wide && z < s.nose && z > s.tail) return true;
  if (l < s.tip[0] + 0.6) { const k = Math.max(0, (l - s.root[0]) / (s.tip[0] - s.root[0])), m = s.root[2] + (s.tip[2] - s.root[2]) * k, d = (s.deep[0] + (s.deep[1] - s.deep[0]) * k) / 2 + 0.6; if (z < m + d && z > m - d) return true; }
  const p = s.plane; return l < p.span / 2 + 0.5 && Math.abs(z - p.at[2]) < p.deep / 2 + 1;
}

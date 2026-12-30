import type { Warplane } from "../../engine/flight/jet";
import { edgesOf, flownAs } from "../../world/real/airfield/flown";
import { TYPES, type P3, type PlaneType, type TypeId } from "../../world/real/airfield/fleet";
import { jetSpec } from "../../world/real/military/flown";
import { JETS, type JetId, type Three } from "../../world/real/military/types";
import type { DeckKind } from "./Panels";
import { DC10_WING, type WingPlan } from "./Wing";

/**
 * Every kind of plane the player can fly, as the flying needs it: its numbers for the flight model, where its door is, where
 * the pilot's eyes and the other cameras are, which flight deck it has, what of it mustn't meet anything, and where it leaves
 * trails. An airliner's all come from the airport's own table (world/real/airfield/fleet.ts, from its makers' published
 * figures), a warplane's from the air force's (world/real/military): nothing's told twice.
 */
export interface Ride {
  id: string; name: string; spec: Warplane; /** one of the air force's, drawn by its own model */ jet: JetId | null;
  /** flown and followed as a fighter: the camera's quicker, and goes over with it; it's seen from its own cockpit */ agile: boolean;
  /** where somebody stands who's just got out: left of and ahead of the main wheels, m */
  door: { left: number; ahead: number };
  eye: P3; window: P3; fin: P3;
  /** its middle, that the cameras outside look at; and how big it is beside the DC-10, which they were set for */
  middle: P3; big: number;
  deck: DeckKind | null;
  /** its wing's moving parts, for the drawing of our own (null: the airport's drawing, which moves what it can) */
  wing: WingPlan | null;
  edges: readonly P3[]; /** m over the wheels: what of it is lower than that touches nothing while it rolls */ low: number;
  /** half its body's width, its nose and its tail (ahead), its wings' leading edge at root and tip, how deep; for others to keep clear of */
  shape: { wide: number; nose: number; tail: number; root: P3; tip: P3; deep: readonly [number, number]; plane: { at: P3; span: number; deep: number } };
  trails: { engines: readonly P3[]; tips: P3; flaps: P3; /** to the wheels on each side */ wheels: number; middle: number; thin?: number };
}
const half = (a: P3, b: P3, k: number): P3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
function airliner(id: TypeId): Ride {
  const t: PlaneType = TYPES[id], w = t.wing, dc10 = id === "dc10", mid = dc10 ? -0.25 : 0, boeing = id === "b777" || id === "b787";
  return {
    id, name: t.name, spec: flownAs(id), jet: null, agile: false, low: 4, door: { left: t.doors[0]![0] + 4.45, ahead: t.doors[0]![2] + 0.3 }, eye: t.eye, window: t.window, fin: [mid, t.size[2] + 1.6, t.fin[2]],
    middle: [mid, (t.body[1] + t.body[2]) / 2, t.nose - t.size[0] / 2 - 0.95], big: Math.max(t.size[0], t.size[1]) / 55.5,
    // (the captain's hand can't yet hold a stick by the window: the Airbuses' decks have a yoke for now)
    deck: { stick: false, engines: dc10 || boeing || t.engines.length < 4 ? t.engines.length as 2 | 3 : 4 }, wing: dc10 ? DC10_WING : null, edges: edgesOf(id),
    shape: { wide: t.body[0] / 2 + 0.4, nose: t.nose - 1.7, tail: t.nose - t.size[0] + 3, root: w.root, tip: w.tip, deep: w.deep, plane: t.tailplane },
    trails: { engines: t.engines.map((e): P3 => [e.at[0], e.at[1], e.at[2] - e.r * (dc10 && Math.abs(e.at[0]) < 1 ? 5.6 : 10)]), tips: [w.tip[0], w.tip[1], w.tip[2] - w.deep[1] / 2], flaps: half([w.root[0], w.root[1], w.root[2] - w.deep[0] * 0.75], [w.tip[0], w.tip[1], w.tip[2] - w.deep[1] / 2], 0.65), wheels: t.track / 2, middle: mid },
  };
}
/** the middles of the jets' bodies along (the models': tools/build-military.mjs), and where the cameras on them are */
const FIXED: Record<JetId, { middle: Three; big: number; window: Three; fin: Three }> = {
  f16: { middle: [0, 2, 1.8], big: 0.4, window: [0.45, 3.75, -2.6], fin: [0, 5.7, -6.2] }, f15: { middle: [0, 2.3, 2.4], big: 0.47, window: [0.5, 4.75, -2.6], fin: [0, 6, -8.2] },
  f18: { middle: [0, 2.2, 2.4], big: 0.46, window: [0.5, 4.6, -2.6], fin: [0, 5.7, -8.2] }, a10: { middle: [0, 2.3, 0.6], big: 0.46, window: [0.3, 4.9, -0.8], fin: [0, 5.2, -9.6] },
  b52: { middle: [0, 4, -1.4], big: 0.95, window: [2.2, 7.4, -9], fin: [0, 13.8, -21.5] }, e767: { middle: [0, 5, 0.5], big: 0.92, window: [2.75, 5.7, -9.5], fin: [0, 17.2, -21] },
};
function warplane(id: JetId): Ride {
  const t = JETS[id], spec = jetSpec(id), agile = spec.jet!.fights, f = FIXED[id], [span, , length] = t.size, nose = f.middle[2] + length / 2, { tip } = t.lamps, deep = t.figures.wing / span, wide = agile ? 1.1 : 2.7;
  return {
    id, name: t.name.en, spec, jet: id, agile, low: agile ? 1.2 : 2.4, door: agile ? { left: 2.9, ahead: t.eye[2] + 0.4 } : { left: 5.2, ahead: t.eye[2] - 2 }, eye: t.eye as P3, window: f.window as P3, fin: f.fin as P3, middle: f.middle as P3, big: f.big,
    deck: agile ? null : { stick: false, engines: id === "b52" ? 4 : 2 }, wing: null, edges: spec.body.map((b): P3 => [b.x, b.y, b.z]),
    shape: { wide: wide + 0.4, nose: nose - 0.5, tail: nose - length + 0.5, root: [wide, tip[1], tip[2] + deep], tip: tip as P3, deep: [deep * 1.6, deep * 0.4], plane: { at: [0, 2, nose - length + 1.5], span: span * 0.55, deep: 2.5 } },
    trails: { engines: t.nozzles.map((n): P3 => [n.at[0], n.at[1], n.at[2] - n.r * 6]), tips: [tip[0], tip[1], tip[2] - 0.8], flaps: [tip[0] * 0.6, tip[1], tip[2] - 1.2], wheels: Math.max(t.wheels.main[0], 1), middle: 0, thin: agile ? 0.35 : 0.8 },
  };
}
const made = new Map<string, Ride>();
export function rideOf(id: TypeId | JetId): Ride { let r = made.get(id); if (!r) made.set(id, r = id in JETS ? warplane(id as JetId) : airliner(id as TypeId)); return r; }

/** (x left, z ahead of its main wheels): is that over its body, its wings or its tailplane? Within half a metre or so. (pure) */
export function over(s: Ride["shape"], x: number, z: number): boolean {
  const l = Math.abs(x); if (l < s.wide && z < s.nose && z > s.tail) return true;
  if (l < s.tip[0] + 0.6) { const k = Math.max(0, (l - s.root[0]) / (s.tip[0] - s.root[0])), m = s.root[2] + (s.tip[2] - s.root[2]) * k, d = (s.deep[0] + (s.deep[1] - s.deep[0]) * k) / 2 + 0.6; if (z < m + d && z > m - d) return true; }
  const p = s.plane; return l < p.span / 2 + 0.5 && Math.abs(z - p.at[2]) < p.deep / 2 + 1;
}

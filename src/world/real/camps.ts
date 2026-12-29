import { campPlan, SIZES, type CampKind, type CampPlan } from "../kit/lib/camp/plan";
import type { SiteDef } from "./sites";

/**
 * The winter camps (mukhayamat): which stand where. The first twelve are on the small world's survey marks (sites.ts CAMPS);
 * the rest are where Kuwait camps, a few hundred metres off the road and near one another as they are there: the plain
 * under Mutla Ridge, along the Subiya road, inland from Julaia, out along the Salmi and the Abdali roads. Real camps go up from November
 * and are taken down by the middle of March; the game has no date, so these stand all the year.
 *
 * Each has its kind and its seed, and from those its plan (kit/lib/camp/plan.ts), the same for the builder in its
 * worker and for the people who live in it. Pure: no three.js.
 */
export interface CampAt { at: readonly [lat: number, lon: number]; rot: number; kind: CampKind; seed: number; name?: string }
/** the kinds of the twelve on the survey's marks, `camp1` on */
const SURVEYED: readonly CampKind[] = ["family", "yard", "hair", "friends", "hire", "friends", "yard", "family", "hair", "friends", "friends", "hair"];
/** and the rest, `camp13` on */
const MORE: readonly CampAt[] = [
  // the plain south of Mutla Ridge, off the Jahra road
 { at: [29.432646, 47.672260], rot: 7, kind: "hire", seed: 113 },
 { at: [29.435490, 47.673831], rot: 43, kind: "friends", seed: 114 },
 { at: [29.433414, 47.674401], rot: 31, kind: "family", seed: 115 },
 { at: [29.436385, 47.674260], rot: 17, kind: "hair", seed: 116 },
  // off the Subiya road
 { at: [29.582065, 47.934024], rot: -39, kind: "friends", seed: 117 },
 { at: [29.584831, 47.932583], rot: -52, kind: "yard", seed: 118 },
 { at: [29.582562, 47.935249], rot: -65, kind: "hair", seed: 119 },
  // further up the Subiya road
 { at: [29.618553, 48.011667], rot: 118, kind: "family", seed: 120 },
 { at: [29.620903, 48.009984], rot: 154, kind: "friends", seed: 121 },
  // inland from Julaia
 { at: [28.853509, 48.159619], rot: 168, kind: "hire", seed: 122 },
 { at: [28.852204, 48.160248], rot: 170, kind: "yard", seed: 123 },
 { at: [28.851137, 48.160884], rot: 75, kind: "friends", seed: 124 },
 { at: [28.850670, 48.162315], rot: 112, kind: "family", seed: 125 },
  // off the Salmi road
 { at: [29.383764, 47.457326], rot: -136, kind: "hair", seed: 126 },
 { at: [29.384114, 47.458751], rot: -149, kind: "friends", seed: 127 },
  // far out on the Salmi road
 { at: [29.260681, 47.181866], rot: -72, kind: "yard", seed: 128 },
  // south of Kabd
 { at: [29.118716, 47.771201], rot: 69, kind: "friends", seed: 129 },
  // off the Abdali road
 { at: [29.605949, 47.760908], rot: 182, kind: "hair", seed: 130 },
 { at: [29.604569, 47.763018], rot: 170, kind: "friends", seed: 131 },
  // behind the overlook on Mutla Ridge
  { at: [29.416860, 47.687531], rot: 62, kind: "yard", seed: 132 },
];

const listed: Record<string, string> = { camp1: "Desert camp (Mutla Ridge)", camp13: "Winter camps (Mutla)", camp17: "Winter camps (Subiya road)", camp22: "Winter camps (Julaia)", camp26: "Winter camps (Salmi road)" };

/** A camp's site, from where it stands (the twelve's places are given; the rest have their own). */
function def(id: string, kind: CampKind, seed: number, rot: number, lat: number, lon: number): SiteDef {
  const { w, d, foot } = SIZES[kind], p = campPlan(kind, seed);
  return { id, name: listed[id] ?? `Desert camp ${id.slice(4)}`, lat, lon, rot, height: 6, build: "camp", scale: 1, w, d, foot: [...foot], spot: [p.gate, d / 2 + 7], seed, listed: id in listed, kind: "desert" };
}
export const surveyedCamp = (i: number, lat: number, lon: number): SiteDef => def(`camp${i + 1}`, SURVEYED[i]!, 100 + i, (i * 47) % 360, lat, lon);
export const moreCamps = (): SiteDef[] => MORE.map((c, i) => def(`camp${i + 13}`, c.kind, c.seed, c.rot, c.at[0], c.at[1]));

const plans = new Map<string, CampPlan>();
/** what stands on a camp's site (null: it's no camp) */
export function campOf(s: { id: string; build: string; seed?: number }): CampPlan | null {
  if (s.build !== "camp") return null;
  let p = plans.get(s.id);
  if (!p) { const i = Number(s.id.slice(4)) - 1; plans.set(s.id, p = campPlan(SURVEYED[i] ?? MORE[i - 12]!.kind, s.seed!)); }
  return p;
}

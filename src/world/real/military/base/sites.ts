/**
 * Al-Bariq's buildings as sites (../../sites.ts's table): each a part of the base, made in the sites' worker as you come within a
 * couple of kilometres and let go behind you. Their frame's the plan's (layout.ts), about the middle given here.
 */
import type { Kit } from "../../../kit/Kit";
import type { SiteCtx } from "../../siteBuilders";
import { M_PER_LAT, M_PER_LON, ORIGIN } from "../../geo";
import type { SiteDef } from "../../sites";
import { OUTLINE, RANGE, rangeToPlan } from "../range";
import { BASE, BATTERY, GATE, toUV, toWorldUV, type P2 } from "./layout";
import { ARRIVE } from "./road";

/** id, its middle and size in the plan, how high */
const AREAS: [id: string, u: number, v: number, w: number, d: number, h: number][] = [
  ["airbase", GATE.u - 40, GATE.v - 70, 260, 320, 26],
  ["airbase-barracks", -1240, 790, 560, 190, 26], ["airbase-homes", -540, 605, 520, 580, 40], ["airbase-works", 350, 460, 900, 200, 40],
  ["airbase-tower", 0, -200, 760, 320, 40], ["airbase-fuel", 940, -90, 230, 360, 26], ["airbase-shades", -156, -330, 306, 34, 26], ["airbase-hangars", 595, -125, 230, 100, 30],
  ["airbase-shelters-e", -830, -150, 440, 200, 26], ["airbase-shelters-w", -1200, -150, 290, 200, 26], ["airbase-rifles", 1285, 150, 116, 64, 26], ["airbase-store", 1375, 830, 520, 560, 26],
  ...BATTERY.map((b): [string, number, number, number, number, number] => [`airbase-${b.name.toLowerCase()}`, b.u, b.v, 50, 50, 28]),
];
const middle = (id: string): P2 => { const a = AREAS.find(q => q[0] === id)!; return [a[1], a[2]]; };

export const BASE_SITES: SiteDef[] = AREAS.map(([id, u, v, w, d, height]): SiteDef => {
  const [x, z] = toWorldUV(u, v), at = toUV(ARRIVE.x, ARRIVE.z);
  return { id, name: id === "airbase" ? BASE.name : `${BASE.name} (${id.slice(8)})`, lat: ORIGIN.lat - z / M_PER_LAT, lon: ORIGIN.lon + x / M_PER_LON, rot: BASE.yaw * 180 / Math.PI, height, build: id, scale: 1, foot: [w, d], kind: "landmark", overlay: true, ...(id === "airbase" ? { spot: [at[0] - u, at[1] - v] as P2 } : { listed: false }) };
});

/** the firing range out west (../range.ts): its ground on the map, its name, and where you're put down, by its tower. What stands on it's drawn by ../RangeGround.ts */
export const RANGE_SITE: SiteDef = {
  id: "range", name: RANGE.name, lat: ORIGIN.lat - RANGE.z / M_PER_LAT, lon: ORIGIN.lon + RANGE.x / M_PER_LON, rot: RANGE.yaw * 180 / Math.PI, height: 12, build: "range", scale: 1, foot: [RANGE.hu * 2, RANGE.hv * 2],
  poly: OUTLINE.map(p => { const q = rangeToPlan(p[0], p[1]); return [q[0], q[1]] as P2; }), spot: [3196, 318], kind: "landmark", overlay: true,
};

/** builds in the plan's own coordinates, each thing in a patch of its own */
const inPlan = (id: string, build: (k: Kit, c: SiteCtx, at: (u: number, v: number, turn: number, build: () => void) => void) => Generator<void, void, unknown>) => (k: Kit, c: SiteCtx): Generator<void, void, unknown> => {
  const [u0, v0] = middle(id);
  return build(k, c, (u, v, turn, make) => { k.patch(u - u0, v - v0, 90); k.place(u - u0, 0, v - v0, turn, make); });
};
type Make = Parameters<typeof inPlan>[1];
export const builders = (m: Record<string, Make>): Record<string, (k: Kit, c: SiteCtx) => Generator<void, void, unknown>> => Object.fromEntries(Object.entries(m).map(([id, b]) => [id, inPlan(id, b)]));

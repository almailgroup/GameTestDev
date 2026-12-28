import type { Services } from "../../../../game/services/index";
import type { App, Ground, MapName } from "../../kit/index";
import { groundOf, namesOf, type Country } from "./ground";

/** The country's map as every app draws it: one ground for them all, so that a map in one app is there at once in the next. */
let made: { of: Country | null; close: boolean; ground: Ground; names: MapName[] } | null = null;

export interface CountryMap { ground: Ground; names: MapName[]; cameras: NonNullable<Country["cameras"]> }
export function countryMap(app: App, s: Services): CountryMap {
  const of = app.has("map") ? app.use<Country>("map") : null, close = s.roads.ready;
  // (the streets close in come with the services' own net, fetched when a map's first looked at)
  if (!close) void s.roads.load();
  if (!made || made.of !== of || made.close !== close) made = { of, close, ground: groundOf(of ?? { land: [], roads: [], names: [] }, close ? () => { const g = s.roads.streets; return g && ((...a) => g.within(...a)); } : undefined), names: made?.of === of ? made.names : of ? namesOf(of) : [] };
  return { ground: made.ground, names: made.names, cameras: of?.cameras ?? (() => []) };
}
/** (for a page with a map on it to watch: drawn again once the streets are in) */
export const streetsIn = (s: Services): { readonly version: number } => ({ get version() { return s.roads.ready ? 1 : 0; } });

/** you, as a map shows you (its 0 is north, the world's is south) */
export const youOn = (s: Services) => (): { x: number; z: number; turn: number } => { const y = s.world.you(); return { x: y.x, z: y.z, turn: Math.PI - y.yaw }; };

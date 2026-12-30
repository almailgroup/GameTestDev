/**
 * Where a plane can stand, taxi, hold, take off and land at Kuwait International Airport: field.json,
 * written by tools/kuwait/build_airport.py from OpenStreetMap's lines. World metres, x east, z south.
 */
import FIELD from "./field.json";

export interface Runway { names: string[]; a: number[]; b: number[]; length: number; width: number; surface: string }
export interface Taxiway { ref?: string; pts: number[] }
/** where a plane's nose wheel stops, the way it faces (degrees: 0 south, 90 east), and the longest and widest that fits, m */
export interface Stand { name: string; x: number; z: number; turn: number; len: number; span: number; size: string; bridge: boolean }
export const AIRFIELD = FIELD as unknown as {
  runways: Runway[]; taxiways: Taxiway[]; stands: Stand[]; holds: [number, number, number, number, string][];
  lights: Record<string, number[]>; masts: number[]; /** where their light is pointed out over the aprons' middles */ aimed: number[]; shades: number[]; fence: number[][]; gates: number[][];
};

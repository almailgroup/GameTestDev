import { toWorld } from "../geo";
import { FIELD } from "./base/field";
import type { JetId, WeaponId } from "./types";
import type { Way } from "./sortie";

/**
 * What flies when, and where to. Pairs of fighters keep watch over Kuwait City one after another, two pairs up at a time, each on the
 * other side of the ring from the other; a pair of A-10s works low over the desert by the base; the AWACS circles high over the bay;
 * and now and then a B-52 comes along the coast.
 */
const at = (lat: number, lon: number, y: number, dash = false): Way => { const [x, z] = toWorld(lat, lon); return { x, z, y, dash }; };
/** once round the city, coming in over the bay: along the front past Kuwait Towers, down the coast to Salmiya, out over the sea, and home across the suburbs */
const RING: Way[] = [at(29.402, 47.925, 620, true), at(29.3935, 47.998, 560, true), at(29.352, 48.093, 620), at(29.322, 48.14, 760), at(29.27, 48.065, 820), at(29.283, 47.965, 780), at(29.325, 47.9, 700)];
export const ROUNDS = 5;
/** … and what one of them takes, s (they all fly it much alike) */
export const RING_TIME = 249;
/** low circles over the desert west of the base */
const f = FIELD, east = (d: number, a: number, y: number): Way => { const c = Math.cos(f.yaw), s = Math.sin(f.yaw); return { x: f.x + d * c + a * s, z: f.z - d * s + a * c, y }; };
const RANGE: Way[] = [east(2600, -7800, 330), east(-5200, -9600, 260), east(-9000, -4200, 170), east(-6800, 2400, 150), east(-1200, 5200, 220), east(3800, 900, 260), east(4300, -4600, 300)];
const HIGH: Way[] = [at(29.5, 47.75, 3600), at(29.37, 47.8, 5200), at(29.28, 47.98, 5400), at(29.35, 48.2, 5400), at(29.55, 48.15, 5400), at(29.56, 47.92, 5300)];
const COAST: Way[] = [at(29.5, 48.15, 1600), at(29.405, 48.03, 1500), at(29.33, 48.11, 1500), at(29.2, 48.17, 1650), at(29.08, 48.05, 1900), at(29.13, 47.8, 2000), at(29.35, 47.68, 2000)];
const round = (w: readonly Way[], n: number): Way[] => Array.from({ length: n }, () => w).flat();

export interface Sortie { id: JetId; stands: readonly string[]; ways: readonly Way[]; /** s: the first of the day, and how long till the next */ first: number; every: number }
/** how often a pair of fighters goes up (each stays for ROUNDS of the ring: two and a half of them are what's between two pairs) */
const EVERY = RING_TIME * ROUNDS / 2, CITY: [JetId, string, string][] = [["f18", "C1", "C2"], ["f16", "C3", "C4"], ["f15", "C5", "C6"], ["f18", "C7", "C8"], ["f16", "C9", "C10"]];
// (every one of them needs the runway to itself for a minute as it goes, and for two as it comes back. The pairs leave a gap in each
// EVERY; the others are set in those, no two of them in the same one: worked out from how long each takes)
export const SORTIES: readonly Sortie[] = [
  ...CITY.map(([id, a, b], i): Sortie => ({ id, stands: [a, b], ways: round(RING, ROUNDS), first: EVERY * i, every: EVERY * CITY.length })),
  { id: "a10", stands: ["C11", "C12"], ways: round(RANGE, 4), first: 1139, every: EVERY * 6 },
  { id: "e767", stands: ["H2"], ways: [...round(HIGH, 5), at(29.5, 47.75, 4600), at(29.3, 47.78, 3700), at(29.12, 47.95, 2700), at(29.13, 48.12, 1900), at(29.3, 48.08, 1200)], first: 284, every: EVERY * 12 },
  { id: "b52", stands: ["H1"], ways: round(COAST, 1), first: EVERY * 3 + 60, every: EVERY * 6 },
];
/** what the day's clock says when the game opens: two pairs up, a third getting ready */
export const OPENS = EVERY * CITY.length * 4 + 420;

/** the rest, standing where they always do (a shelter's shut doors hide what's in the others) */
export const STANDING: readonly { id: JetId; stand: string }[] = [
  { id: "f15", stand: "S1" }, { id: "a10", stand: "S3" }, { id: "f16", stand: "S4" }, { id: "f18", stand: "S6" }, { id: "f15", stand: "S9" }, { id: "f16", stand: "S10" }, { id: "f18", stand: "S12" }, { id: "f16", stand: "N1" }, { id: "e767", stand: "H3" },
];
/** what hangs under each when it's on watch: by its pylons, the outermost first; what's left off it stays bare */
export const LOADS: Record<JetId, readonly (WeaponId | null)[]> = { f16: ["sidewinder", "sidewinder", "paveway"], f15: ["sidewinder", "r77", "jdam2", "jdam2"], f18: ["sidewinder", "r77", "jdam2"], a10: ["maverick", "paveway", "jdam2"], b52: ["jdam", "jdam"], e767: [] };

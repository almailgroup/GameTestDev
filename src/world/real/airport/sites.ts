/**
 * The terminals you can walk through, and what's each one's own: where it lies, its halls and which of them can be
 * seen from which, its gates, how daylight falls in it, and the places its people's day takes them to (folk.ts).
 * One of them stands at a time: `stand` says which, on the page and in the worker alike, before anything's laid out.
 * Pure (no three.js, no page).
 */
import type { Hall } from "./draft";
import { fall, F0, FRAMES, G, glassOf, localOf, turnTo, U, type Line, type P2, type TerminalId } from "./frame";
import { T4_KERB } from "../siteAirport";

/** the part of the building a place is in, as people are counted */
export type Zone = "kerb" | "dep" | "arr" | "bag" | "sec" | "duty" | "souq" | "food" | "gate" | "immi" | "corr";
type Box = readonly [number, number, number, number];
type R = () => number;

export interface Site {
  id: TerminalId; /** where you are, as it's said over the mini map */ here: { en: string; ar: string };
  /** u0, u1, v0, v1: all of it, and the paving before it */
  box: Box;
  /** the hall a place is in (`y` the world's) */
  hallAt(u: number, v: number, y: number): Hall | null;
  sees: Record<Hall, readonly Hall[]>;
  /** what can be seen from outside there; and what can't after all, from there in a hall */
  outside(u: number, v: number): readonly Hall[];
  hidden(from: Hall, u: number, v: number, y: number): readonly Hall[];
  /** is that on the way in, or in (and so held still if the floor isn't there yet)? */
  within(u: number, v: number): boolean;
  zone(u: number, v: number, level: number): Zone;
  /** the ground floor's height there: before the doors the paving falls to the road */
  floor(u: number, v: number): number;
  /** past this, on the ground, the doors open for whoever comes; and they're out of doors */
  doors: number; out(u: number, v: number): boolean;
  /** how high the lamp over your own head hangs there, m */
  lampY(hall: Hall, u: number, v: number, y: number): number;
  /** both floors' oblongs on the plan (floormap.ts): u0, v0, u1, v1 */
  areas: readonly [Box, Box];
  /** daylight and lamplight there, before what faces where */
  light(hall: Hall, x: number, y: number, z: number, nx: number, nz: number): [number, number];
  /** its gates, and which of them a stand is (null: none of its) */
  gates: readonly number[]; gateOf(stand: string): number | null;
  /** a gate for a flight later on, that isn't one of these: h is 0 … 1 */
  later(h: number): number;
  /** whose flights are on its boards after the planes outside; whose check-in rows are whose */
  airlines: readonly string[]; rows: readonly string[];
  folk: Folks;
}
/** where its people go */
export interface Folks {
  /** those going about: [who, spots, a cart?, only where there's room for many] */
  rounds: readonly (readonly ["cleaner" | "officer" | "keeper", readonly (readonly [0 | 1, number, number])[], boolean, boolean])[];
  /** begun in the middle of it: past security's lanes, past the passport booths (in) */
  inSec(r: R): P2; inImmi(r: R): P2;
  /** where they go in after a goodbye at the kerb; where the others wait by the machines; the top of the stairs */
  goIn(seed: number): P2; byKiosk(row: number): P2; upThere(id: number): P2; crewUp: P2; crewIn(r: R): P2;
  /** seats in the hall for the early */
  early(u: number): boolean;
  /** where a checked bag's belt goes through the wall */
  bagOut(u: number): readonly P2[];
  /** the gates that read a card: where they come up to them, begin before them, wait; after the desks */
  egate: { begin(r: R): P2; wait: P2; past(r: R): P2 };
  dutyOut: P2; shops: readonly string[]; ends: readonly string[]; turnedAway(gate: number): string;
  /** landed: where they begin in the corridor, its moving walks, the way by foot, where it meets the hall; past the booths, the foot of the stairs, where a party meets with its bags, customs' way out, where they stand about in the hall */
  land: { begin(r: R): P2; walks: readonly (readonly number[])[]; foot: P2; at: P2; past: P2; booths(r: R): P2; below: P2; meet(r: R): P2; customs: readonly [P2, P2]; hall(r: R): P2 };
  /** the carousels: the first's middle, how far on the next is, along v how far in */
  belts: { u: number; du: number; v: number };
}

const LEAVE = ["shop:perfume", "shop:dates", "shop:gold", "shop:fashion", "shop:tech", "shop:toys", "shop:news", "shop:sadu", "shop:market", "cart:nuts2", "cart:scarves2", "cart:pearls2", "cart:scent2"] as const;
let lines: { gates: Line; west: Line; front: Line } | null = null;
const glass2 = (): { gates: Line; west: Line; front: Line } => lines ??= { gates: glassOf(0).line, west: glassOf(2).line, front: glassOf(1).line };

const T2: Site = {
  id: "t2", here: { en: "Kuwait Airport · Terminal 2", ar: "مطار الكويت · مبنى الركاب ٢" }, box: [-260, 330, -230, 212],
  hallAt(u, v, y) {
    if (y < U - 0.7) { if (v > 97.4 && u > -150.5 && u < 116.5 && v < 184) return y > G - 0.4 ? "land" : null; if (u > -150.5 && u < -19.5 && v > 37 && v <= 98) return "bag"; return u > 16 && u < 116.5 && v > 90 && v <= 98 ? "land" : null; }
    if (v > 89.9 && u > -14.5 && u < 116.5) return "land";
    if (v > 97.6 && u > -151 && u < 117 && v < 184) return "land";
    if (u > -14.5 && u < 116.5 && v > 36 && v <= 90) return u < 58 && v < 62 ? null : "sec";
    if (u > 15.5 && u < 116.5 && v > -4 && v <= 36) return "duty";
    if (u > -150.5 && u < -19.5 && v > 37.5 && v < 98) return "immi";
    if (u <= -150 && u > -260 && v > -80 && v < 75) return "corr";
    if (u > 28 && v <= -4 && v > -230) return "air";
    // (the pier's northern end, past the shops: as deep as it is behind its glass)
    if (u > 116.5 && v > -4) { const p = glass2().gates.near([u, v]); return p.a < 710 && p.d > 0 && p.d < 62 ? "air" : null; }
    return null;
  },
  sees: { land: ["land", "sec", "bag"], sec: ["sec", "land", "duty"], duty: ["duty", "sec", "air"], air: ["air", "duty"], corr: ["corr", "immi"], immi: ["immi", "corr", "bag"], bag: ["bag", "immi", "land"] },
  outside: (u, v) => { const l: Hall[] = []; if (v > 120) l.push("land"); if (u > 40 && v < 170) l.push("air"); if (u < -120 && v < 120) l.push("corr"); return l; },
  hidden: (from, u, v, y) => {
    const l: Hall[] = []; if (from === "land" && y < U) l.push("sec"); if (from === "land" && !(u < -40)) l.push("bag");
    // (from the security lanes the shop's door is round the corner of the wall between, till you're near its end)
    if (from === "sec" && u < 58 && v - (v - 36) * (58 - u) / (113 - u) < 61.5) l.push("duty"); return l;
  },
  within: (u, v) => v < 172 && u > -260 && u < 330 && v > -230,
  zone: (u, v, level) => level ? (u < -20 ? (u < -150 ? "corr" : "immi") : u > 116.5 && v > -4 ? "gate" : v <= -4 ? (u > 54 && u < 124 && v < -50 ? "food" : u > 160 || v < -50 ? "gate" : "souq") : v > 90 ? "dep" : v <= 36 && u > 15 ? "duty" : "sec") : v <= 98 ? "bag" : v > 163 && T2.out(u, v) ? "kerb" : u > -20 ? "dep" : "arr",
  floor: (u, v) => { if (v < 163) return G; const f = glass2().front, n = f.near([u, v]), q = f.p(n.a); return v > q[1] ? G + fall(n.d, u) : G; },
  doors: 168, out: (u, v) => { const f = glass2().front; return v > f.p(f.near([u, v]).a)[1] + 0.6; },
  lampY: (hall, _u, v, y) => hall === "land" && y < U - 1 && v > 98 || hall === "air" ? 5.4 : 4.1,
  areas: [[-152, 36, 118, 200], [-262, -204, 296, 100]],
  light(h, x, y, z, nx, nz) {
    const { gates, west, front } = glass2(); let day = 0.03, lamp = 0.55;
    if (h === "land") { const d = Math.max(0, front.near([x, z]).d), out1 = z > 162 && d < 0.3; day = (out1 ? 0.9 : 0.09 + 0.56 * Math.exp(-d / 20)) * (0.86 + 0.14 * nz); lamp = 0.58 + (y > U ? -0.12 : 0.05); if (y > F0 + 11) { day *= 1.1; lamp *= 0.78; } }
    else if (h === "air") { const p = gates.near([x, z]).d; day = 0.03 + 0.7 * Math.exp(-p / 19); lamp = 0.54; if (y > U + 9) lamp = 0.38; else if (p > 45) lamp = 0.58; if (nx < -0.5 && p < 45) day *= 0.7; }
    else if (h === "corr") { const p = west.near([x, z]).d; day = 0.06 + 0.8 * Math.exp(-p / 9); lamp = 0.5; }
    else if (h === "duty") lamp = 0.62;
    else if (h === "bag") lamp = 0.56;
    return [day, lamp];
  },
  gates: [29, 30, 31, 32], gateOf: s => /^2\d\d$/.test(s) ? +s - 200 : null, later: h => { const g = 1 + Math.floor(h * 38); return g > 28 && g < 33 ? g - 20 : g; },
  airlines: ["kuwait", "kuwait", "emirates", "kuwait", "qatar", "saudia", "turkish", "etihad"], rows: ["kuwait", "kuwait", "emirates", "qatar", "saudia", "etihad"],
  folk: {
    rounds: [
      ["cleaner", [[0, 20, 146], [0, 92, 158], [0, 58, 104], [0, 8, 120]], true, false], ["officer", [[0, -46, 122], [0, -104, 116], [0, -80, 138], [0, 24, 142]], false, false],
      ["cleaner", [[1, 84, -40], [1, 88, -56], [1, 150, -28], [1, 74, -70], [1, 108, -60]], true, false], ["keeper", [[1, 50, 18], [1, 72, 20], [1, 98, 22], [1, 30, 18]], false, false], ["cleaner", [[0, -76, 58], [0, -106, 84], [0, -52, 80]], true, false],
      ["officer", [[1, 96, -24], [1, 168, -60], [1, 210, 0], [1, 44, -34]], false, true], ["officer", [[1, -100, 90], [1, -73, 70], [1, -52, 56]], false, true], ["cleaner", [[1, 244, 38], [1, 226, 20], [1, 252, 56]], true, true], ["cleaner", [[1, 172, -60], [1, 158, -100], [1, 196, -10]], true, true], ["keeper", [[1, 60, 6], [1, 84, 16], [1, 40, 20]], false, true], ["keeper", [[1, 92, 28], [1, 104, 18], [1, 76, 19]], false, true],
    ],
    inSec: r => [94 + r() * 16, 44 + r() * 38], inImmi: r => [-64 + r() * 36, 44 + r() * 46],
    goIn: seed => [24 + (seed % 5) * 9, 166], byKiosk: row => [54 + (row > 3 ? 32 : 0), 153.4], upThere: id => [-8.2 + (id % 4) * 0.4, 86], crewUp: [14, 122], crewIn: r => [75 + r(), -26 - r()],
    early: u => u > -20, bagOut: u => [[u, 111.4]],
    egate: { begin: r => [80 + r() * 3, 80 + r() * 8], wait: [82, 85], past: r => [97 + r() * 3, 49.5 + r() * 7] },
    dutyOut: [67, -9], shops: LEAVE, ends: ["west", "north", "south"], turnedAway: g => g < 31 ? "south" : "north",
    land: { begin: r => [-150 + r() * 14, 44 + r() * 7], walks: [[34, 35, 36, 37, 38], [39, 40, 41, 42]], foot: [-198, 28], at: [-146, 48], past: [-60, 64], booths: r => [-63, 54 + r() * 8], below: [-26, 60], meet: r => [-100 + r() * 24, 81.5 + r() * 3.5], customs: [[-98.6, 82], [-98.6, 103.5]], hall: r => [-104 + r() * 6, 101 + r() * 9] },
    belts: { u: -62, du: -28, v: 68 },
  },
};

/** Terminal 4's halls' edges: the long hall along the kerb and the wall behind it, the middle; security's wall, the shop's, the gates' */
export const E4 = { u: 143, front: 73, back: 33, mid: -14, sec: -4, duty: 58, gates: -38, immi: -22, bag: -12, west: -92, deep: -50, shops: -42, apron: -73 } as const;
const T4: Site = {
  id: "t4", here: { en: "Kuwait Airport · Terminal 4", ar: "مطار الكويت · مبنى الركاب ٤" }, box: [-150, 150, -80, 90],
  hallAt(u, v, y) {
    const E = E4; if (Math.abs(u) > E.u + 0.6 || v < E.apron - 0.6 || v > 76.4 || y < G - 0.4) return null;
    if (v > E.back) return "land";
    if (y < U - 0.7) return u < E.immi && v > E.bag ? "bag" : v > 25.5 && u > E.mid && u < 31 ? "land" : null;
    if (u < E.immi) return v > E.bag ? "bag" : u < E.west ? (v > E.deep ? "immi" : "corr") : v > E.shops ? "immi" : "air";
    if (v > E.sec) return u < E.mid ? null : v > 24 && u < 31 ? "land" : "sec";
    return v > E.gates && u > E.duty ? "duty" : "air";
  },
  sees: { land: ["land", "sec", "bag"], sec: ["sec", "land", "duty"], duty: ["duty", "sec", "air"], air: ["air", "duty"], corr: ["corr", "immi"], immi: ["immi", "corr", "bag"], bag: ["bag", "immi", "land"] },
  outside: (u, v) => { const l: Hall[] = []; if (v > 60) l.push("land"); if (v < -60) { if (u > -130) l.push("air"); if (u < -40) l.push("corr"); } return l; },
  hidden: (from, u, v, y) => {
    const l: Hall[] = []; if (from === "land" && (y < U || u > 45)) l.push("sec"); if (from === "land" && !(u < -30 && y < U)) l.push("bag");
    if (from === "sec") { if (u < 56) l.push("duty"); if (v < 10 || u > 34) l.push("land"); }
    if (from === "duty") { if (v < -20) l.push("sec"); else l.push("air"); } if (from === "air" && !(u > 40 && u < 100)) l.push("duty");
    if (from === "bag") { if (Math.abs(u + 82) > 7.2 + (E4.back - v) * 0.9) l.push("land"); if (y < U && v < -9.5) l.push("immi"); } if (from === "immi") { if (u > -95) l.push("corr"); if (u < -75 || v < -34) l.push("bag"); }
    return l;
  },
  within: (u, v) => Math.abs(u) < 143.5 && v < 77 && v > -73,
  zone: (u, v, level) => {
    const E = E4; if (!level) return v > 74.6 ? "kerb" : v <= E.back && u < E.immi ? "bag" : u > E.mid ? "dep" : "arr";
    if (u < E.immi) return u < E.west ? (v > E.deep ? "immi" : "corr") : v > E.shops ? "immi" : "gate";
    if (v > E.sec) return v > 24 && u < 31 ? "dep" : "sec"; if (v <= E.gates) return "gate";
    return u > E.duty ? "duty" : u > 14 && v > -31 ? "food" : "souq";
  },
  floor: (u, v) => v < 79 ? G : G + (T4_KERB(u) - G) * Math.min(1, (v - 79) / 10),
  doors: 69, out: (_u, v) => v > 74.6,
  lampY: (hall, _u, _v, y) => hall === "land" && y < U - 1 || hall === "bag" || hall === "air" ? 5.4 : 4.1,
  areas: [[-144, -14, 144, 90], [-144, -74, 144, 34]],
  light(h, _x, y, z, _nx, nz) {
    const E = E4; let day = 0.03, lamp = 0.52;
    if (h === "land") { const d = Math.max(0, E.front - z); day = z > E.front + 0.2 ? 0.8 : (0.1 + 0.62 * Math.exp(-d / 17)) * (0.86 + 0.14 * nz); lamp = y > U + 3 ? 0.5 : 0.56; }
    else if (h === "air") { const d = z - E.apron; day = 0.03 + 0.74 * Math.exp(-d / 15) * (0.88 - 0.12 * nz); lamp = d > 36 ? 0.56 : 0.5; }
    else if (h === "corr") { const d = z - E.apron; day = 0.08 + 0.8 * Math.exp(-d / 10); lamp = 0.56; }
    else if (h === "bag") { day = y > U + 2 ? 0.2 : 0.12; lamp = 0.55; }
    else if (h === "immi") { day = 0.04 + 0.1 * Math.exp(-(E.bag - z) / 8); lamp = 0.55; }
    else if (h === "duty") lamp = 0.62;
    return [day, lamp];
  },
  gates: [41, 42, 43, 44], gateOf: s => /^4\d\d$/.test(s) ? +s - 360 : null, later: h => 45 + Math.floor(h * 8),
  airlines: ["kuwait"], rows: ["kuwait", "kuwait", "kuwait", "kuwait", "kuwait", "kuwait"],
  folk: {
    rounds: [
      ["cleaner", [[0, 20, 58], [0, 70, 62], [0, 118, 60], [0, 44, 50]], true, false], ["officer", [[0, -30, 58], [0, -66, 60], [0, -116, 56], [0, 6, 62]], false, false],
      ["cleaner", [[1, 40, -44], [1, 90, -54], [1, 10, -36], [1, 60, -56]], true, false], ["keeper", [[1, 100, -20], [1, 76, -16], [1, 120, -24], [1, 88, -28]], false, false], ["cleaner", [[0, -110, 26], [0, -54, 20], [0, -46, -6]], true, false],
      ["officer", [[1, 20, -46], [1, -40, -58], [1, 104, -56], [1, 60, -46]], false, true], ["officer", [[1, -60, -18], [1, -48, -30], [1, -100, -44]], false, true], ["cleaner", [[1, -60, -60], [1, -30, -66], [1, -80, -56]], true, true], ["keeper", [[1, 116, -12], [1, 126, -28], [1, 96, -12]], false, true],
    ],
    inSec: r => [106 + r() * 26, 3 + r() * 22], inImmi: r => [-70 + r() * 38, -39 + r() * 23],
    goIn: seed => [40 + (seed % 5) * 14, 68], byKiosk: row => [row > 3 ? 90 : 54, 56.4], upThere: id => [-8.2 + (id % 4) * 0.4, 20], crewUp: [2, 50], crewIn: r => [68 + r(), -43 - r()],
    early: u => u > -12, bagOut: u => { const f = 32.3 + 17 * Math.ceil((u - 32.3) / 17); return [[u, 33.72], [f, 33.72]]; },
    egate: { begin: r => [76 + r() * 5, 27.4 + r() * 3.6], wait: [83, 29.4], past: r => [98 + r() * 4, 8 + r() * 8] },
    dutyOut: [67.5, -42], shops: LEAVE.filter(k => k !== "shop:news"), ends: ["west", "north"], turnedAway: g => g > 42 ? "west" : "north",
    land: { begin: r => [-136 + r() * 11, -48 + r() * 5], walks: [[4, 5, 6]], foot: [-128, -63], at: [-131, -47], past: [-58, -28], booths: r => [-82, -34 + r() * 12], below: [-39, 5], meet: r => [-94 + r() * 20, 19.6 + r() * 2.2], customs: [[-78.6, 21.6], [-78.6, 38.6]], hall: r => [-85 + r() * 6, 38 + r() * 8] },
    belts: { u: -68, du: -28, v: 4 },
  },
};
export const SITES: Record<TerminalId, Site> = { t2: T2, t4: T4 };
/** those that are finished inside */
export const OPEN: readonly TerminalId[] = ["t2", "t4"];
/** the one that stands */
export let SITE: Site = T2;
export function stand(id: TerminalId): Site { turnTo(id); return SITE = SITES[id]; }
/** how far a place is from a terminal's walls, m (0: in it) */
export function off(id: TerminalId, x: number, z: number): number { const [u, v] = localOf(id, x, z), b = SITES[id].box; return Math.hypot(Math.max(0, b[0] - u, u - b[1]), Math.max(0, b[2] - v, v - b[3])); }
export { FRAMES };
export type { TerminalId };

/**
 * Al-Bariq Air Base (قاعدة البارق الجوية): an air base that doesn't exist, on empty desert north of Kuwait Bay by the Subiya road,
 * 25 km from the city. All of it is made up: its name, its layout, what stands in it. Nothing here is taken from a real base.
 *
 * This is the plan of it in the base's own metres: u along the runway (towards the north-west, into the shamal), v across it
 * (towards the north-east, where everything stands), from the middle of the plot. A Kit's frame turned by `BASE.yaw` has the same axes:
 * x is u, z is v. Runways, taxiways and stands in the world's metres, for the jets: field.ts.
 *
 * Pure (no three.js): the ground's worker, the streets, the map and the tests read it.
 */
export type P2 = [number, number];

export const BASE = {
  name: "Al-Bariq Air Base", nameAr: "قاعدة البارق الجوية",
  /** its middle in the world, and its turn (rad: three.js's about y) */
  x: -10850, z: -22800, yaw: 130 * Math.PI / 180,
  /** the ground there, graded level, m over the sea */
  y: 21,
  /** half its length and depth: the outer fence */
  hu: 2010, hv: 1260,
} as const;
const C = Math.cos(BASE.yaw), S = Math.sin(BASE.yaw);
/** the plan's (u, v) in the world, and back */
export const toWorldUV = (u: number, v: number): P2 => [BASE.x + u * C + v * S, BASE.z - u * S + v * C];
export const toUV = (x: number, z: number): P2 => { const dx = x - BASE.x, dz = z - BASE.z; return [dx * C - dz * S, dx * S + dz * C]; };

// ---- where aeroplanes go -------------------------------------------------------------------------------
export const RUN = { v: -700, u0: -1500, u1: 1500, width: 45, shoulder: 7.5, blast: 90 } as const;
/** the parallel taxiway's line, how wide the taxiways are, and their shoulders */
export const TAXI = { v: -500, width: 25, shoulder: 8 } as const;
/** where the runway's holding lines are, off its middle, m */
export const HOLD = 92;

/** the taxiways: names and the lines down their middles, joined where they share a point */
export const TAXIWAYS: { name: string; pts: P2[]; width: number }[] = [
  { name: "A", width: 25, pts: [[-1500, -500], [-1350, -500], [-750, -500], [-600, -500], [-330, -500], [0, -500], [30, -500], [400, -500], [490, -500], [580, -500], [670, -500], [750, -500], [780, -500], [1500, -500]] },
  { name: "A1", width: 25, pts: [[-1500, -700], [-1500, -500]] },
  { name: "A2", width: 25, pts: [[-750, -700], [-750, -500]] },
  { name: "A3", width: 25, pts: [[0, -700], [0, -500]] },
  { name: "A4", width: 25, pts: [[750, -700], [750, -500]] },
  { name: "A5", width: 25, pts: [[1500, -700], [1500, -500]] },
  // the loop round the shelters
  { name: "B", width: 20, pts: [[-600, -500], [-600, -150], [-1350, -150], [-1350, -500]] },
  // the fighters' apron: in behind the shades, out before them
  { name: "C", width: 20, pts: [[-330, -500], [-330, -385], [-330, -275], [30, -275], [30, -385], [30, -500]] },
  { name: "D", width: 20, pts: [[-330, -385], [30, -385]] },
  // the heavy apron: in behind, out before
  { name: "E", width: 25, pts: [[400, -500], [400, -232], [490, -232], [580, -232], [670, -232], [780, -232], [780, -500]] },
];

export interface StandAt {
  name: string; u: number; v: number;
  /** the way its nose points, in the plan (rad: 0 towards +v, π towards the runway) */
  turn: number; size: "fighter" | "heavy"; shelter?: true; /** a shelter's doors: open */ open?: true; /** under the sunshades */ shade?: true;
  /** straight in from behind and straight out ahead (else out ahead only: towed back in) */
  through: boolean;
}
/** where the shelters stand: the middle of the doorway's sill, the way they face, whether they're open */
export interface ShelterAt { name: string; u: number; v: number; turn: number; open: boolean }
const PI = Math.PI;
/** a shelter: inside clear width, all of it outside, its length and height, m */
export const SHELTER = { clear: 21, width: 27, long: 38, high: 9.6 } as const;
export const SHELTERS: ShelterAt[] = [
  // (along the loop's far side, facing the runway; none stands quite square, nor in line)
  ...([[-654, -92, 0.05, 1], [-770, -84, -0.07, 0], [-884, -94, 0.09, 1], [-992, -82, 0, 1], [-1102, -92, -0.1, 0], [-1206, -86, 0.06, 1], [-1300, -94, 0.05, 0]] as const).map(([u, v, a, o], i): ShelterAt => ({ name: `S${i + 1}`, u, v, turn: PI + a, open: !!o })),
  // (and on its near side, facing it)
  ...([[-706, -212, -0.06, 0], [-832, -218, 0.08, 1], [-966, -210, 0.03, 1], [-1096, -220, -0.09, 0], [-1226, -212, 0.05, 1]] as const).map(([u, v, a, o], i): ShelterAt => ({ name: `S${i + 8}`, u, v, turn: a, open: !!o })),
];
/** the sunshades: bays in a row, their pitch, their depth, how high it's clear under them */
export const SHADES = { u0: -300, n: 12, pitch: 24, v: -330, depth: 25, clear: 7.2 } as const;
/** the hangars: the middle of the front, facing the apron; width, depth, height at the eaves */
export const HANGARS = [{ name: "N1", u: 535, v: -168, w: 92, d: 74, h: 21 }, { name: "N2", u: 655, v: -168, w: 92, d: 74, h: 21 }] as const;

export const STANDS_AT: StandAt[] = [
  ...Array.from({ length: SHADES.n }, (_, i): StandAt => ({ name: `C${i + 1}`, u: SHADES.u0 + (i + 0.5) * SHADES.pitch, v: SHADES.v + 2.5, turn: PI, size: "fighter", shade: true, through: true })),
  // (the wheels 19 m in from the sill: an F-15E's nose is inside the doors, its tail clear of the back wall)
  ...SHELTERS.map((s): StandAt => ({ name: s.name, u: s.u - Math.sin(s.turn) * 20, v: s.v - Math.cos(s.turn) * 20, turn: s.turn, size: "fighter", shelter: true, ...(s.open ? { open: true as const } : null), through: false })),
  ...[490, 580, 670].map((u, i): StandAt => ({ name: `H${i + 1}`, u, v: -322, turn: PI, size: "heavy", through: true })),
  // (one in for its checks, in the first hangar)
  { name: "N1", u: 535, v: -138, turn: PI, size: "fighter", shelter: true, open: true, through: false },
];

/** the concrete, rectangles in the plan: u0, v0, u1, v1 */
export const APRONS: { name: string; box: [number, number, number, number] }[] = [
  { name: "fighters", box: [-345, -410, 45, -258] },
  { name: "heavies", box: [380, -470, 805, -170] },
  { name: "tower", box: [150, -410, 262, -300] },
  { name: "fire", box: [286, -300, 344, -250] },
];

// ---- the roads and the rest ----------------------------------------------------------------------------
/** the way in from the highway: from where the map's own side road by the Subiya road's flyover ends (`STUB`) to the turning place before the gate; then the base's own */
export const GATE = { u: -900, v: 1260 } as const;
export const ROADS: { name: string; width: number; pts: P2[]; /** laid with kerbs and lamps */ town?: true }[] = [
  { name: "avenue", width: 8, town: true, pts: [[-900, 1402], [-900, 300]] },
  { name: "main", width: 8, town: true, pts: [[-1750, 300], [1700, 300]] },
  { name: "ops", width: 7.5, town: true, pts: [[120, 300], [120, -40]] },
  { name: "flight", width: 7, pts: [[-440, -40], [1130, -40]] },
  { name: "flight west", width: 7, pts: [[-440, -40], [-440, 300]] },
  { name: "flight east", width: 7, pts: [[1130, -40], [1130, 300]] },
  { name: "tower", width: 6.5, pts: [[206, -40], [206, -300]] },
  { name: "homes a", width: 6.5, town: true, pts: [[-1560, 620], [-140, 620]] },
  { name: "homes b", width: 6.5, town: true, pts: [[-1560, 960], [-140, 960]] },
  { name: "homes c", width: 6.5, town: true, pts: [[-1560, 620], [-1560, 960]] },
  { name: "homes d", width: 6.5, town: true, pts: [[-1240, 620], [-1240, 960]] },
  { name: "homes e", width: 6.5, town: true, pts: [[-520, 300], [-520, 960]] },
  { name: "homes f", width: 6.5, town: true, pts: [[-140, 300], [-140, 960]] },
  { name: "motor pool", width: 7, pts: [[420, 300], [420, 420]] },
  { name: "store", width: 7, pts: [[1130, 300], [1130, 1130], [1620, 1130], [1620, 560], [1130, 560]] },
  { name: "round", width: 6, pts: [[-1950, -1200], [1950, -1200], [1950, 1200], [-1950, 1200], [-1950, -1200]] },
  { name: "round link w", width: 6, pts: [[-1950, 300], [-1750, 300]] },
  { name: "round link e", width: 6, pts: [[1700, 300], [1950, 300]] },
  { name: "round link n", width: 6, pts: [[1375, 1130], [1375, 1200]] },
];

/** a building or a yard: its middle, how long along its own x and deep along its z, its turn (rad: its front, +z, towards +v at 0), how high */
export interface Plot { id: string; u: number; v: number; w: number; d: number; turn: number; h: number; what: string }
const plot = (id: string, what: string, u: number, v: number, w: number, d: number, h: number, turn = 0): Plot => ({ id, what, u, v, w, d, h, turn });
export const PLOTS: Plot[] = [
  // ---- by the flight line ----
  plot("tower", "tower", 206, -345, 30, 26, 38, PI),
  plot("operations", "operations", 100, -92, 64, 26, 12, PI),
  plot("fire", "fire", 315, -222, 44, 24, 9, PI),
  plot("squadron", "squadron", -170, -120, 70, 22, 8, PI),
  plot("workshops", "workshops", -330, -150, 60, 30, 10, PI),
  plot("fuel", "fuel", 1000, -210, 150, 120, 12),
  plot("engines", "workshops", 860, 60, 70, 34, 11),
  // ---- by the gate, and the homes ----
  plot("carpark", "carpark", -1010, 1100, 150, 90, 4),
  plot("headquarters", "headquarters", -700, 520, 84, 24, 13, PI),
  plot("parade", "parade", -700, 400, 170, 110, 20),
  plot("mosque", "mosque", -330, 480, 30, 34, 26),
  plot("mess", "mess", -330, 720, 74, 34, 8, PI),
  plot("clinic", "clinic", -330, 390, 44, 24, 8, PI),
  plot("gym", "gym", -330, 830, 56, 34, 11, PI),
  plot("pitch", "pitch", -680, 790, 110, 72, 6),
  plot("watertower", "watertower", -60, 520, 24, 24, 36),
  plot("power", "power", 40, 420, 60, 44, 9),
  plot("motorpool", "motorpool", 420, 490, 180, 110, 8),
  plot("stores", "stores", 700, 440, 120, 90, 11, PI),
  ...[-1480, -1400, -1320].flatMap((u, i) => [plot(`barracks${i * 2 + 1}`, "barracks", u, 720, 58, 16, 11, 0), plot(`barracks${i * 2 + 2}`, "barracks", u, 860, 58, 16, 11, PI)]),
  ...[-1170, -1090, -1010].map((u, i) => plot(`barracks${i + 7}`, "barracks", u, 720, 58, 16, 11, 0)),
  // ---- the weapons store, away from everything ----
  ...[0, 1, 2].flatMap(i => [plot(`igloo${i + 1}`, "igloo", 1220 + i * 155, 680, 40, 34, 7, 0), plot(`igloo${i + 4}`, "igloo", 1220 + i * 155, 1000, 40, 34, 7, PI)]),
  plot("racks", "racks", 1375, 840, 110, 60, 8),
  // ---- the rifle range, out by itself under the east fence (firing.ts) ----
  plot("rifles", "rifles", 1290, 150, 96, 48, 6),
];
/** the Patriots' places: earth walls round a launcher each; the radar's has its mast by it; the rocket launcher's the same */
export const BATTERY: { name: string; u: number; v: number; turn: number; what: "launcher" | "radar" | "himars" }[] = [
  { name: "P1", u: -1760, v: 830, turn: -0.5, what: "launcher" }, { name: "P2", u: -1080, v: -1040, turn: PI + 0.35, what: "launcher" },
  { name: "P3", u: 980, v: -1040, turn: PI - 0.3, what: "launcher" }, { name: "P4", u: 1770, v: 740, turn: 0.6, what: "launcher" },
  { name: "P5", u: -260, v: 1090, turn: 0.1, what: "launcher" }, { name: "R1", u: 700, v: 980, turn: 0, what: "radar" },
  // (the HIMARS: rocket.ts)
  { name: "H1", u: 330, v: 1040, turn: 0, what: "himars" },
];
/** the watchtowers, inside the inner fence */
export const TOWERS: P2[] = [[-1975, -1225], [-650, -1225], [650, -1225], [1975, -1225], [1975, 0], [1975, 1225], [650, 1225], [-560, 1225], [-1975, 1225], [-1975, 0]];

// ---- the way in ------------------------------------------------------------------------------------------
/** where the map's own side road ends, west of the Subiya road's flyover (its OpenStreetMap way and node ids: the way in is joined on there) */
export const STUB = { way: 244605632, x: -7753, z: -22595 } as const;

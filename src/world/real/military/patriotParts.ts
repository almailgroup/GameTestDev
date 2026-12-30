/**
 * Which piece of the Patriot's launcher each triangle of its model belongs to (the model comes as six lumps, cut by size and not by what
 * moves): a line a mesh, in the file's order, runs of triangles, a letter and how many. Worked out once from which triangles hang
 * together and where they lie: F stands fast (the trailer, the lorry), T turns (the turntable, the masts on it), L is lifted (the
 * tubes and their frame), B the lifting rams' barrels, R their rods. Pure.
 */
export type SamPart = "F" | "T" | "L" | "B" | "R";
export const SAM_PARTS: readonly string[] = [
  "F3333",
  "F84",
  "F3333",
  "F1783 L1303 T14 L42 T3 L75 T1 L82 T4 L10 T7 L9",
  "L39 T3 L21 R3 T6 R3 T14 R27 F2 T6 F16 R83 T33 L10 T22 L2 F40 T30 L1 T8 L20 F8 L16 F20 L6 F10 L2 F48 L18 F7 L2 F14 L145 F2 L120 F3 L29 R2 L4 R8 F71 L3 F60 L3 F13 L2 F1346 T16 B4 T20 B4 T8 B36 T20 B28 T20 B8 R12 T4 B22 L16 B7 T6 L8 T7 L16 B32 L17 B15 L123 B8 L146 T16 B20 F82 L42 F132 L1 R21 L6 R2 L4 R8 T2 R16 T10 L11 R1 L5",
  "L5 R7 B8 L16 T3 F16 L15 F4 L24 F4 L45 F4 L53 F16 L6 R1 L2 F4",
];
/** a mesh's runs: [part, first triangle, how many] */
export const partsOf = (line: string): [part: SamPart, from: number, n: number][] => { let at = 0; return line.split(" ").map(s => { const n = +s.slice(1), r: [SamPart, number, number] = [s[0] as SamPart, at, n]; at += n; return r; }); };

/** the launcher's own frame, its cab to +z, m: what it turns about (x 0); the pin its tubes tip on; the rams' lower and upper pins; how it stands in the model */
export const SAM = {
  turn: -6.02, pin: [2.53, -7.0], low: [2.16, -5.66], high: [4.55, -3.8], stands: 30 * Math.PI / 180,
  /** its four tubes' mouths, [x, y, z], and which goes first; a mouth's half width and half height */
  mouths: [[0.475, 6.815, -2.81], [-0.475, 5.995, -2.34], [-0.475, 6.815, -2.81], [0.475, 5.995, -2.34]], mouth: [0.36, 0.36],
} as const;

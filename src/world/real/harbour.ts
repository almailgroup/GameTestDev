/**
 * Failaka's harbour, where the coast's own data stops short of it: the map has a plain sandy shore round
 * the inside of the basin, which is walled (the satellite picture), and the ground's 2 m mesh can't follow
 * a pier's or a quay's sides, so its corners stood out through them under the water in a row of teeth.
 *
 * Pure (no three.js): the shore's kinds (shore.ts `pieceKinds`), the ground (ground.ts, in its worker) and
 * the builder (siteFailaka.ts) all read it. (u, v): metres of the ferry pier's own frame, −v out along it.
 */
import { toWorld } from "./geo";

type P2 = [number, number];
/** where the pier's frame stands: its latitude, longitude and turn (sites.ts's `ferry-failaka`) */
export const HARBOUR_AT = [29.430761, 48.269636, 131.05] as const;
const [X, Z] = toWorld(HARBOUR_AT[0], HARBOUR_AT[1]), C = Math.cos(HARBOUR_AT[2] * Math.PI / 180), N = Math.sin(HARBOUR_AT[2] * Math.PI / 180);

/** the basin's walls, the water on their right hand along the line: from the quay to the pier; round the pier's root to the slipway; on past it */
export const BASIN_WALLS: readonly P2[][] = [
  [[131.9, 14.2], [54, -1], [4.3, -10.7]],
  [[-4.3, -11.1], [-16.7, -12.2], [-23.1, -9.6], [-39.2, 18.2], [-86.4, 6.8]],
  [[-95.6, 4.6], [-109.5, 1.4]],
];
/** the walls' top, m over the sea */
export const WALL_Y = 1.45;
/** the slipway: its top's middle on the shore road's end, its foot out in the water, half its width; its height at both */
export const SLIP = { a: [-93.2, 13.5] as P2, b: [-87.6, -8] as P2, half: 4.2, y0: 1.32, y1: -1.35 } as const;
/** the pier's half width and how far out it runs; the quay's face, from the shore end to its head (the water on its left) */
const DEEP = -5.5, SHOAL = -3;
const PIER = { half: 4.3, v0: -13, v1: -121.5 } as const;
export const QUAY_FACE: readonly [P2, P2] = [[132.1, 13.6], [150, -83.6]];

/** (x, z) of the world in the pier's frame */
const local = (x: number, z: number): P2 => { const a = x - X, b = z - Z; return [a * C - b * N, a * N + b * C]; };
/** how far (u, v) is along the line from a to b (0 … 1), how far to its left hand, m, and its length */
function along(a: readonly number[], b: readonly number[], u: number, v: number): [number, number, number] {
  const ex = b[0]! - a[0]!, ez = b[1]! - a[1]!, L = Math.hypot(ex, ez), px = u - a[0]!, pz = v - a[1]!;
  return [(px * ex + pz * ez) / (L * L), (px * ez - pz * ex) / L, L];
}

/**
 * The most the ground may stand at (x, z), m over the sea (Infinity: whatever it does): out of the way of the
 * piers and walls that stand in the water there, and under the paving behind them.
 */
export function harbourCap(x: number, z: number): number {
  if (Math.abs(x - X) > 260 || Math.abs(z - Z) > 260) return Infinity;
  const [u, v] = local(x, z);
  if (u < -125 || u > 190 || v < -160 || v > 50) return Infinity;
  // (dredged alongside, the bed falling to it from its own depth farther out. Deeper than a quay's own bed, shore.ts's 5 m:
  // any less, and the ground stands up out of the bed under the pier in a ridge with a zigzag edge)
  const bed = (off: number, deep: number, slope: number) => deep + Math.max(0, off) * slope;
  let cap = Infinity;
  if (v < PIER.v0) cap = bed(Math.hypot(Math.max(0, Math.abs(u) - PIER.half - 1.6), Math.max(0, PIER.v1 - v)), DEEP, 0.16);
  { const [t, o, L] = along(...QUAY_FACE, u, v); if (o > -9.5 && t * L > -2) cap = Math.min(cap, bed(Math.hypot(Math.max(0, o - 2.5), Math.max(0, (t - 1) * L - 2)), DEEP, 0.16)); }
  { const [t, o, L] = along(SLIP.a, SLIP.b, u, v); if (t > -1 / L && t < 1.15 && Math.abs(o) < SLIP.half + 2.5) return SLIP.y0 + (SLIP.y1 - SLIP.y0) * Math.max(0, t) - 0.3; }
  for (const l of BASIN_WALLS) for (let i = 0; i + 1 < l.length; i++) {
    // (past a wall's end the cut runs out into the beach over a few metres, not in a step)
    const [t, o, L] = along(l[i]!, l[i + 1]!, u, v), past = Math.max(0, -t * L, (t - 1) * L);
    if (past > 4 || o > 15 || o < -20) continue;
    cap = Math.min(cap, (o < 2.3 ? bed(-2.5 - o, SHOAL, 0.12) : 1.0) + past * 1.1);
  }
  return cap;
}

/** is the shore from (x0, z0) to (x1, z1) (world) one of the basin's walls? */
export function basinWall(x0: number, z0: number, x1: number, z1: number): boolean {
  const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
  if (Math.abs(x - X) > 200 || Math.abs(z - Z) > 200) return false;
  const [u, v] = local(x, z);
  return BASIN_WALLS.some(l => l.some((a, i) => { const b = l[i + 1]; if (!b) return false; const [t, o] = along(a, b, u, v); return t > -0.6 && t < 1.6 && Math.abs(o) < 1.2; }));
}

/** the sheltered water inside the breakwaters: its middle (world) and how far round it the sea's calm, m */
export const SHELTER = (() => { const u = 5, v = -120; return [X + u * C + v * N, Z - u * N + v * C, 178] as const; })();

/** Every harbour's sheltered water, the same way: [x, z, how far round]. Failaka's; then the yacht harbours and dhow harbours along the coast. */
export const SHELTERS: readonly (readonly [number, number, number])[] = [SHELTER,
  [615, -1705, 215], [160, -1405, 190], [8505, 3350, 190], [7480, 3325, 240], [7120, 3180, 90], [11945, 2475, 130], [12160, 2875, 55], [12075, 3205, 140], [16100, 32128, 140], [16255, 32440, 150], [40170, 82000, 400], [40200, 82900, 500]];

/** the rivers by Basra (the Shatt al-Arab, its creeks and the khors up to Az Zubayr): silty and still, all the way north of the second z, the sea's own south of the first */
export const RIVERS: readonly [number, number] = [-69600, -72600];

/** how much of the open sea's swell gets to (x, z), 0 … 1 (as the water's shader has it: shore.ts's shoreSwell) */
export function swellAt(x: number, z: number): number {
  let least = 1; for (const [cx, cz, r] of SHELTERS) { const dx = x - cx, dz = z - cz, far = r + 18; if (dx * dx + dz * dz >= far * far) continue; const k = Math.min(1, Math.max(0, (Math.hypot(dx, dz) - r + 12) / 30)); least = Math.min(least, k * k * (3 - 2 * k)); }
  if (z < RIVERS[0]) { const k = Math.min(1, (z - RIVERS[0]) / (RIVERS[1] - RIVERS[0])); least = Math.min(least, 1 - k * k * (3 - 2 * k)); }
  return 0.12 + 0.88 * least;
}

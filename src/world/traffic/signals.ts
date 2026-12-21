/**
 * Traffic lights: the cycle a signalled junction runs through, and which of its approaches share a
 * turn. The roads that meet at a junction are sorted into phases (those running the same way
 * through it go together: a crossroads has two, a T has the through road and the road that ends);
 * each phase in turn gets green, then amber, then everything's red for a moment before the next.
 */
export type Light = "red" | "amber" | "green";

export interface Cycle {
  /** how many phases take turns */
  phases: number;
  /** each phase's seconds of green, of amber, and of red all round before the next goes */
  green: number;
  amber: number;
  clear: number;
  /** seconds into its cycle at time 0 (so junctions aren't all in step) */
  offset: number;
}

/** A junction with lights: where it is (and, for roads that come as a graph, its node: its arms are the roads that end there). */
export interface SignalPoint { x: number; z: number; node?: number }

/**
 * One signal pole (a `props.trafficLight`): where it stands, which way its lamps face (radians, as
 * three.js turns: 0 faces +z), and the centre of the junction it belongs to. It shows the light for
 * the traffic that drives towards its face.
 */
export interface SignalHead { x: number; y: number; z: number; yaw: number; jx: number; jz: number }

/** the stop line is this far before the edge of the road being crossed, m (traffic stops by it, and the city paints its lines by it) */
export const STOP_LINE = 8.6;

/** how long a whole cycle is, s */
export const cycleLength = (c: Cycle): number => c.phases * (c.green + c.amber + c.clear);

/** What a phase shows at time `t` (seconds). */
export function lightAt(c: Cycle, phase: number, t: number): Light {
  const each = c.green + c.amber + c.clear, total = each * c.phases;
  let u = (t + c.offset) % total;
  if (u < 0) u += total;
  u -= phase * each;
  if (u < 0 || u >= each) return "red";
  return u < c.green ? "green" : u < c.green + c.amber ? "amber" : "red";
}

/** a number 0 … 1 from a place and a seed: the same every time */
function hash(x: number, z: number, seed: number): number {
  let h = (Math.round(x * 4) * 73856093) ^ (Math.round(z * 4) * 19349663) ^ (seed * 83492791);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/**
 * The cycle of the junction at (x, z): 20 … 26 s of green, 3 of amber, 1 … 1.5 all red, started
 * somewhere of its own. (A lone phase still takes turns with an empty one: its red is when people cross.)
 */
export function cycleFor(x: number, z: number, phases: number, seed = 0): Cycle {
  const c: Cycle = { phases: Math.max(2, phases), green: 20 + 6 * hash(x, z, seed), amber: 3, clear: 1 + 0.5 * hash(z, x, seed + 1), offset: 0 };
  c.offset = hash(x + 11, z - 7, seed + 2) * cycleLength(c);
  return c;
}

/**
 * Sort a junction's arms into phases: each arm is the way its road leaves the junction (a unit
 * vector); arms along the same line (either way) share one. Returns each arm's phase.
 */
export function phasesOf(arms: { hx: number; hz: number }[]): number[] {
  const first: number[] = [];
  return arms.map((a, i) => {
    for (let k = 0; k < first.length; k++) {
      const b = arms[first[k]!]!;
      if (Math.abs(a.hx * b.hx + a.hz * b.hz) > 0.7) return k;
    }
    first.push(i);
    return first.length - 1;
  });
}

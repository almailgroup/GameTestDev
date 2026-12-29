/**
 * Children, and whoever's out with them, are never driven into: a car on its way to one brakes in time,
 * whoever's at the wheel and whatever his foot's doing, and comes to a stand a step short of them.
 */
export interface Moving { x: number; z: number; yaw: number; /** half its width and its length, m */ hw: number; hl: number; vx: number; vz: number; /** rad/s, to its left */ spin: number }
/** as hard as it brakes for them, m/s² (a good set of brakes on a dry road), and how near it comes at the very most, m from the middle of them */
export const BRAKES = 7.5, SHORT = 0.75;

/** How much of its speed the car may keep this instant, 1 … 0, with these people about. */
export function spare(c: Moving, people: Iterable<{ x: number; z: number }>): number {
  const s = Math.sin(c.yaw), q = Math.cos(c.yaw);
  let keep = 1;
  for (const p of people) {
    const dx = p.x - c.x, dz = p.z - c.z;
    if (dx * dx + dz * dz > 6400) continue;
    // the point of it that's nearest them, and how fast that's coming their way
    const on = dx * s + dz * q, side = dx * q - dz * s, a = Math.max(-c.hl, Math.min(c.hl, on)), b = Math.max(-c.hw, Math.min(c.hw, side));
    const rx = s * a + q * b, rz = q * a - s * b, ux = dx - rx, uz = dz - rz, d = Math.hypot(ux, uz);
    // (one of them against it already: nothing of it moves but away)
    const nx = d > 1e-3 ? ux / d : dx / (Math.hypot(dx, dz) || 1), nz = d > 1e-3 ? uz / d : dz / (Math.hypot(dx, dz) || 1);
    const closing = (c.vx + c.spin * rz) * nx + (c.vz - c.spin * rx) * nz;
    if (closing <= 0) continue;
    const may = Math.sqrt(2 * BRAKES * Math.max(0, d - SHORT));
    if (closing > may) keep = Math.min(keep, may / closing);
  }
  return keep;
}

/**
 * Critically damped springs, for where the player is asking to go: the velocity eases toward the
 * stick's (and the facing toward its direction) with no overshoot, and how it will carry on can be
 * worked out exactly for any time ahead. That prediction is the "trajectory" motion matching
 * looks for in the animations. (After Daniel Holden's "Spring-It-On" and his Code vs Data-Driven
 * Displacement notes, the same model Unreal's Game Animation Sample uses for its trajectory.)
 */

/** the spring's damping for a half-life (seconds to get halfway to the goal) */
export const dampingOf = (halflife: number) => (4 * Math.LN2) / Math.max(1e-4, halflife);

export interface Mover {
  /** position (x, z), velocity, acceleration */
  x: number; z: number;
  vx: number; vz: number;
  ax: number; az: number;
}

/**
 * Where a mover is `dt` later, easing its velocity toward (gx, gz) with this half-life; written
 * into `out` (which may be `m`).
 */
export function moveSpring(m: Mover, gx: number, gz: number, halflife: number, dt: number, out: Mover = m): Mover {
  const y = dampingOf(halflife) / 2;
  const e = Math.exp(-y * dt);
  const axis = (x: number, v: number, a: number, g: number): [number, number, number] => {
    const j0 = v - g;
    const j1 = a + j0 * y;
    return [
      e * ((-j1 / (y * y)) + (-j0 - j1 * dt) / y) + j1 / (y * y) + j0 / y + g * dt + x,
      e * (j0 + j1 * dt) + g,
      e * (a - j1 * y * dt),
    ];
  };
  const [x, vx, ax] = axis(m.x, m.vx, m.ax, gx);
  const [z, vz, az] = axis(m.z, m.vz, m.az, gz);
  out.x = x; out.z = z; out.vx = vx; out.vz = vz; out.ax = ax; out.az = az;
  return out;
}

export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export interface Turner {
  /** facing (radians about up; 0 faces +z) and how fast it's turning */
  yaw: number;
  w: number;
}

/** A facing `dt` later, easing toward `goal` with this half-life (the short way round). */
export function turnSpring(t: Turner, goal: number, halflife: number, dt: number, out: Turner = t): Turner {
  const y = dampingOf(halflife) / 2;
  const e = Math.exp(-y * dt);
  const j0 = wrapAngle(t.yaw - goal);
  const j1 = t.w + j0 * y;
  out.yaw = wrapAngle(e * (j0 + j1 * dt) + goal);
  out.w = e * (t.w - j1 * y * dt);
  return out;
}

/** a step toward a target with a half-life (the share of the gap closed in `dt`) */
export const ease = (halflife: number, dt: number) => 1 - Math.exp((-Math.LN2 * dt) / Math.max(1e-4, halflife));

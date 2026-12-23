/**
 * The frame's time, made even: what the game's told has passed since the last frame, how many physics
 * steps one frame may make up for, and the even rates a screen can be held to.
 */

/** how far from a whole number of the screen's periods a frame may be and still be taken for it (a share of one period) */
const NEAR = 0.12;

/**
 * The time since the last frame as the screen kept it: within a hair of one to four of its periods, exactly that many.
 * (Safari rounds its clock to 1 ms: 120 even frames a second read as 8 or 9 ms each, and everything that moves
 * wobbles though no frame was dropped.) A frame that was truly late is left as it is.
 */
export function snapStep(dt: number, hz: number): number {
  if (!(dt > 0)) return 0;
  const n = dt * hz, whole = Math.round(n);
  return whole >= 1 && whole <= 4 && Math.abs(n - whole) <= NEAR ? whole / hz : dt;
}

/**
 * The most physics steps in one frame, when a frame usually takes `period` seconds: what that needs and one more to
 * catch up with. (Five after every hitch made the next frame late too.) Never more than the five there always were.
 */
export const maxSteps = (period: number, step = 1 / 60): number => Math.min(5, Math.ceil(period / step - 0.01) + 1);

/** The even rates a screen can show, 30 a second or more: every refresh, every second, third … (slowest first). */
export function limitsFor(hz: number): number[] {
  const l: number[] = [];
  for (let n = 1; hz / n > 29.5; n++) l.unshift(Math.round(hz / n));
  return l.length ? l : [Math.round(hz)];
}

/** The screen's refreshes to a frame that come nearest to a limit (one chosen on another screen may not divide this one evenly). */
export function everyFor(hz: number, limit: number | null): number {
  if (!limit) return 1;
  let best = 1;
  for (let n = 2; hz / n > 29.5; n++) if (Math.abs(Math.log(hz / n / limit)) < Math.abs(Math.log(hz / best / limit)) - 1e-9) best = n;
  return best;
}

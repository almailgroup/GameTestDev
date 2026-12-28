import type { Rings } from "../ring";

/**
 * How much of the world is drawn from the air, by how high the eye is and how fast it goes. Pure sums (the tests run
 * them): the streamed tiles near and far, the land's picture beyond them (FarGround.ts), how far you see.
 */
export interface Detail {
  rings: Rings;
  /** 0 … 1: the far ground there at all (0: the haze closes at the tiles' edge, as on foot) */
  far: number;
  /** 0 … 1: laid over the tiles too, before they're let go of up high */
  over: number;
  /** how far out the drawn world fades, how far you see on a clear day (m) */
  edge: number; reach: number;
}
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** from this high on the tiles are the picture's; and gone from this high on */
export const OVER = [3300, 4300] as const, GONE = 4500;

/** `up`: m over the ground; `speed`: m/s; `base`: the rings on foot; `edge`, `reach`: the world's edge and a clear day's sight on foot. */
export function detailAt(up: number, speed: number, base: Rings, edge: number, reach: number, out: Detail): Detail {
  const far = smooth(45, 260, up), fast = smooth(85, 200, speed);
  // (the streets and houses in full only as near as they'd be on foot, height and all; fewer of them the faster they'd come and go)
  const near = Math.sqrt(Math.max(0, base.near ** 2 - up ** 2)) * (1 - 0.62 * fast), none = up > base.near * 0.92;
  out.rings.near = none ? -base.hysteresis - 1 : near; out.rings.far = up > GONE ? -base.hysteresis - 1 : base.far; out.rings.hysteresis = base.hysteresis;
  out.far = far; out.over = smooth(OVER[0], OVER[1], up);
  // (the haze's far wall goes out with the height, past the tiles' own edge, to nowhere)
  out.edge = edge * Math.exp(3.6 * far); out.reach = reach * Math.exp(Math.log(Math.max(1, 62000 / reach)) * smooth(60, 1500, up));
  return out;
}

import type { Airliner } from "./airliner";

/**
 * What a warplane adds to an airliner's numbers (airliner.ts), for the same flight model: thrust and drag by Mach, an afterburner, how
 * many times its weight it may carry, and hands that fly by that. The six themselves are world/real/military/flown.ts. (pure)
 */
export type Curve = readonly (readonly [at: number, is: number])[];
export function along(c: Curve, x: number): number {
  if (x <= c[0]![0]) return c[0]![1]; let i = 1; while (i < c.length - 1 && x > c[i]![0]) i++;
  const a = c[i - 1]!, b = c[i]!; return x >= b[0] ? b[1] : a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
}
/** what one of these has that an airliner hasn't been given: with it the model and the law (law.ts) do as such a plane does */
export interface Jet {
  /** N at rest at sea level with the afterburner lit (0: it has none); how thrust goes with Mach, of what it is at rest, without it and with it; how it goes with the air's density (the power of it) */
  burner: number; dry: Curve; wet: Curve; thin: number;
  /** it climbs no higher, m */
  ceiling: number;
  /** drag with nothing out, by Mach; how fast what lift costs grows past the speed of sound (of itself, per Mach) */
  clean: Curve; grows: number;
  /** times its weight: no more, no less (− pushed); the wing's angle its computer lets it to; how fast it rolls at the most, rad/s */
  most: number; least: number; alpha: number; roll: number;
  /** s from idle to full, and to light up */
  spool: number; light: number;
  /** flown as a fighter is, by how many times its weight (law.ts); if not, as an airliner */
  fights: boolean;
  /** how briskly its hands' law turns it: pitch, roll, yaw (1/s) */
  quick: readonly [number, number, number];
}
export type Warplane = Airliner & { readonly jet?: Jet };

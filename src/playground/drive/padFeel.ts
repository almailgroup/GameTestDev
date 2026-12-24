/**
 * What of the drive comes through the controller in your hands: the road's grain, growing with speed and coarse on
 * loose ground; the tyres letting go; ABS chattering; a gear going in; a kerb; a burnout. Little of any of it, most of the time
 * nothing: what's felt is what the car's telling you, and a crash is still by far the hardest (Drive.ts sends that itself).
 */

/** The car this frame, as it's felt. */
export interface Felt {
  /** m/s; the hardest tyre's sliding, m/s; the share of its wheels on loose ground; how hard ABS is working, 0 … 1 */
  speed: number;
  slide: number;
  loose: number;
  abs: number;
  /** a kerb (or a landing), m/s of a wheel's damper; and a gear just gone in, by how hard it was pulling, 0 … 1 */
  bump: number;
  gear: number;
  /** its wheels are spinning against its brakes */
  burn: boolean;
}

/** s: told to the controller this often, each lasting a little longer than that, so it's one with the next */
export const EVERY = 0.09, LASTS = 0.16;
/** weaker than this isn't felt at all, only heard in the motors */
const LEAST = 0.02;
const ramp = (v: number, a: number, b: number): number => { const u = Math.max(0, Math.min(1, (v - a) / (b - a))); return u * u * (3 - 2 * u); };

export class PadFeel {
  /** the heavy motor and the fine one, 0 … 1 */
  strong = 0;
  weak = 0;
  private bump = 0;
  private gear = 0;
  private t = 0;

  /** Once a frame: whether it's time to tell the controller (`strong` and `weak`). */
  update(dt: number, f: Felt): boolean {
    if (!(dt > 0)) return false;
    // (a kerb and a gear are over in a blink, but not between two tellings)
    this.bump = Math.max(this.bump * Math.exp(-dt * 9), Math.min(1, f.bump / 2.2));
    this.gear = Math.max(this.gear * Math.exp(-dt * 14), f.gear);
    this.t += dt;
    if (this.t < EVERY) return false;
    this.t %= EVERY;
    const v = Math.abs(f.speed), rough = f.loose * ramp(v, 1, 14), skid = ramp(f.slide, 1.5, 9) * (1 - f.loose * 0.6), abs = f.abs >= 0.98 && v > 3 ? 1 : 0;
    this.strong = Math.min(0.7, 0.16 * rough + 0.14 * skid + 0.5 * this.bump + 0.2 * this.gear + (f.burn ? 0.22 : 0));
    this.weak = Math.min(0.7, 0.05 * ramp(v, 20, 45) + 0.2 * rough + 0.3 * skid + 0.26 * abs + 0.25 * this.bump + 0.12 * this.gear + (f.burn ? 0.2 : 0));
    if (this.strong < LEAST) this.strong = 0;
    if (this.weak < LEAST) this.weak = 0;
    return this.strong > 0 || this.weak > 0;
  }
}

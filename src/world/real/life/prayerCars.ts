import { callFor, leadFor, prayerPull, stayFor, TODAY } from "../../life/prayer";
import type { Mosques } from "../mosques";

/** a mosque's cars are left this near it, m */
export const BESIDE = 75;

/**
 * Who comes to a prayer by car: from a little before its time till it's called, more of those driving past a
 * mosque pull up at the side and stay a while (Traffic `stopsBy`), and while it's on more of the places round
 * it are taken (life/parked.ts `more`; those come and go only well out of sight, as they always do).
 */
export class PrayerCars {
  private pull = prayerPull(12, 0.35);
  private at = NaN;
  constructor(private readonly mosques: () => Mosques | null, private readonly clock: { readonly timeOfDay: number; readonly dayMinutes: number }) {}

  private now(): ReturnType<typeof prayerPull> {
    const h = this.clock.timeOfDay;
    if (Math.abs(h - this.at) > 0.01 || Number.isNaN(this.at)) { const s = (this.clock.dayMinutes || 48) * 2.5; this.at = h; this.pull = prayerPull(h, leadFor(s), TODAY.times, callFor(s), stayFor(s)); }
    return this.pull;
  }
  private beside(x: number, z: number): boolean { return !!this.mosques()?.near(x, z, BESIDE).length; }

  /** how many times as many as usual pull up at the side about (x, z) */
  stops(x: number, z: number): number { return this.now().go > 0.5 && this.beside(x, z) ? 14 : 1; }
  /** the share of the empty places about (x, z) that are taken as well */
  parked(x: number, z: number): number { const { go, pray } = this.now(); return (pray || go > 0.7) && this.beside(x, z) ? 0.4 : 0; }
}

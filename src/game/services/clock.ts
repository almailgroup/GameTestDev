/**
 * The one clock every service goes by: whole and part game minutes since the first day began. It
 * follows the sky's hour and counts the days itself as the hour comes round past midnight. When the
 * sky's clock stands still (a setting) it goes on at a day's ordinary length, so an order still
 * arrives and a rented car still falls due; the hour shown is then the sky's.
 */
export const DAY = 1440;
/** a day's length in real minutes when the sky's clock stands still */
const ORDINARY = 48;

export class ServiceClock {
  /** game minutes since day 0 began */
  now: number;

  /** `now`: where it had got to, from the save */
  constructor(now = 8 * 60) { this.now = Number.isFinite(now) && now >= 0 ? now : 8 * 60; }

  get day(): number { return Math.floor(this.now / DAY); }
  /** 0 … 24 */
  get hour(): number { return (this.now % DAY) / 60; }
  /** 0 Sunday … 6 Saturday (day 0 is a Sunday: the week's first working day) */
  get weekday(): number { return this.day % 7; }
  /** the weekend, Friday and Saturday */
  get weekend(): boolean { return this.weekday >= 5; }

  /**
   * On with `dt` real seconds; the sky says it's `hour` (0 … 24), `running` if its clock goes.
   * A sky clock set by hand (the menu's slider), or a new visit's, takes this one on to that hour;
   * never back: a little behind (up to three hours) it waits for the sky to come up, further and
   * it's the next day.
   */
  tick(dt: number, hour: number, running: boolean): void {
    if (!running) { this.now += dt / (ORDINARY * 60) * DAY; return; }
    let on = ((hour % 24) + 24) % 24 * 60 - this.now % DAY;
    if (on < -180) on += DAY;
    // (just before midnight, and the sky a little behind on the other side of it)
    else if (on > DAY - 180) on -= DAY;
    if (on > 0) this.now += on;
  }

  /** Move on by so many minutes (a trip skipped); the sky's hour is set from `hour` by who calls. */
  skip(minutes: number): void {
    if (minutes > 0) this.now += minutes;
  }

  /** The next time it's `hour` o'clock (0 … 24), at least `least` minutes on. */
  next(hour: number, least = 0): number {
    const t = this.day * DAY + hour * 60;
    let at = t;
    while (at < this.now + least) at += DAY;
    return at;
  }
}

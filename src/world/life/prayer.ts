/**
 * The five daily prayers in Kuwait, worked out from the sun as the mosques' timetables are: Fajr and
 * Isha by how far it is below the horizon (18° and 17.5°, Kuwait's own angles), Dhuhr just after it's
 * highest, Asr when a shadow is a man's length longer than at noon, Maghrib as it sets. The game's sky
 * keeps the sun near an equinox all year (env/Environment.ts), so by default that's the day this goes
 * by: the call to Maghrib comes as the sun you see goes down. Another day's can be asked for by its
 * declination.
 *
 * And how much each prayer draws people to the mosque: they set out a little before, are in there for
 * a while, and come out together after. The game's day runs fast (24 h in 48 minutes), so the while
 * before and after is at least long enough, in real time, to walk there.
 */

const RAD = Math.PI / 180;
/** Kuwait City's latitude; the sky's sun: its declination, and the hour it's highest (env/Environment.ts) */
export const KUWAIT = { lat: 29.3, tilt: 2, noon: 11.85 } as const;

export const PRAYERS = ["fajr", "dhuhr", "asr", "maghrib", "isha"] as const;
export type Prayer = (typeof PRAYERS)[number];

/** the sun's declination on a day of the year (1 … 365), degrees */
export const declination = (day: number): number => -23.44 * Math.cos((2 * Math.PI * (day + 10)) / 365.25);

/** The prayers' hours (0 … 24) for the sun's declination `tilt` (degrees), at latitude `lat`, high noon at `noon`. */
export function prayerTimes(o: { lat?: number; tilt?: number; noon?: number } = {}): Record<Prayer, number> {
  const lat = (o.lat ?? KUWAIT.lat) * RAD, dec = (o.tilt ?? KUWAIT.tilt) * RAD, noon = o.noon ?? KUWAIT.noon;
  /** hours from noon to when the sun's `alt` degrees up */
  const from = (alt: number) => {
    const c = (Math.sin(alt * RAD) - Math.sin(lat) * Math.sin(dec)) / (Math.cos(lat) * Math.cos(dec));
    return Math.acos(Math.max(-1, Math.min(1, c))) / RAD / 15;
  };
  const shadow = 1 + Math.tan(Math.abs(lat - dec));
  return {
    fajr: noon - from(-18),
    dhuhr: noon + 0.05,
    asr: noon + from(Math.atan(1 / shadow) / RAD),
    maghrib: noon + from(-0.833),
    isha: noon + from(-17.5),
  };
}

/** the sky's own day's (it's the same every day) */
const TODAY = prayerTimes();

/** hours from `a` on to `b` (0 … 24) */
const onto = (a: number, b: number) => (((b - a) % 24) + 24) % 24;

/** the call, then the prayer: how long after its hour people are still going in, and how long they're in there, h */
export const CALL = 0.12, STAY = 0.35;

/**
 * Where the hour stands to the prayers: `go` (0 … 1): how much people are setting out for the mosque
 * now; `pray`: the prayer's under way (nobody comes out yet); `next`, the one meant. `lead`: how long
 * before its hour people start out, h (at least 0.35: see `leadFor`).
 */
export function prayerPull(hour: number, lead = 0.35, times: Record<Prayer, number> = TODAY): { go: number; pray: boolean; next: Prayer } {
  let best: Prayer = "fajr", d = 24;
  for (const p of PRAYERS) { const k = onto(hour, times[p] + STAY); if (k < d) { d = k; best = p; } }
  // (how long till its hour; less than nothing: since)
  const till = d - STAY;
  const go = till > lead ? 0 : till > 0 ? 0.35 + 0.65 * (1 - till / lead) : till > -CALL ? 1 : 0;
  return { go, pray: till <= 0, next: best };
}

/** How long before a prayer people set out, h, when an hour of the game's day takes `secs` real seconds: 20 game minutes, or a minute and a half on foot, whichever's longer. */
export const leadFor = (secs: number): number => Math.max(0.35, Math.min(1.5, 90 / Math.max(1, secs)));

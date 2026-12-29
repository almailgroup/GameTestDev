/**
 * The five daily prayers in Kuwait City, worked out from the sun as the mosques' timetables are: Fajr and
 * Isha by how far it is below the horizon (18° and 17.5°, Kuwait's own angles), Dhuhr when it's
 * highest, Asr when a shadow is a man's length longer than at noon, Maghrib as it sets. `sunOf` says where
 * the sun is on a date and `dayOf` puts the two together for a day of the game's; `TODAY` is the day it is
 * now, the one the sky (env/Environment.ts), the people, the board in every mosque and the phone all go by:
 * the call to Maghrib comes as the sun you see goes down. Until the date's known it's a day near an equinox.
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
    dhuhr: noon,
    asr: noon + from(Math.atan(1 / shadow) / RAD),
    maghrib: noon + from(-0.833),
    isha: noon + from(-17.5),
  };
}

/** the middle of Kuwait City */
const CITY = { lat: 29.3759, lon: 47.9774 } as const;
/** the game's first day (services/weather.ts `dateOf`: the first of March), as a day of the year from 0 */
const FIRST = 59;

/** The sun over Kuwait City on a day of the year (0: the first of January): how far north it stands (degrees), and the hour it's highest by Kuwait's clocks (three hours on from Greenwich's). */
export function sunOf(yearDay: number): { tilt: number; noon: number } {
  // (Spencer's series: good to a few hundredths of a degree and a quarter of a minute; a leap year's quarter days don't come into it)
  const g = 2 * Math.PI * (yearDay + 0.4) / 365;
  const tilt = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const late = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  return { tilt: tilt / RAD, noon: 12 + 3 - CITY.lon / 15 - late / 60 };
}

/** A day, as the sun makes it: `rise` and `set` are hours, 0 … 24. */
export interface SunDay { tilt: number; noon: number; rise: number; set: number; times: Record<Prayer, number> }
const made = (sun: { tilt: number; noon: number }, lat: number): SunDay => { const times = prayerTimes({ lat, ...sun }); return { ...sun, times, set: times.maghrib, rise: 2 * sun.noon - times.maghrib }; };
/** A day of the game's (day 0 is the first of March). */
export function dayOf(day: number): SunDay { return made(sunOf((((day + FIRST) % 365) + 365) % 365), CITY.lat); }

/** The day it is now; `version` grows with every change. */
export const TODAY: SunDay & { day: number; version: number } = { ...made(KUWAIT, KUWAIT.lat), day: -1, version: 0 };
/** It's this day of the game's: true if it wasn't yet. */
export function setToday(day: number): boolean {
  if (day === TODAY.day || !Number.isFinite(day)) return false;
  Object.assign(TODAY, dayOf(day), { day, version: TODAY.version + 1 });
  return true;
}

export const PRAYER_NAMES: Record<Prayer, { en: string; ar: string }> = {
  fajr: { en: "Fajr", ar: "الفجر" }, dhuhr: { en: "Dhuhr", ar: "الظهر" }, asr: { en: "Asr", ar: "العصر" }, maghrib: { en: "Maghrib", ar: "المغرب" }, isha: { en: "Isha", ar: "العشاء" },
};
/** An hour as a timetable has it: "5:47" (to the nearest minute). */
export function timeText(hour: number): string {
  const m = Math.round(hour * 60) % 1440, h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")}`;
}
/** The next prayer from `hour` on, whose time hasn't come. */
export function nextPrayer(hour: number, times: Record<Prayer, number> = TODAY.times): Prayer {
  return PRAYERS.find(p => times[p] > hour) ?? "fajr";
}

/** hours from `a` on to `b` (0 … 24) */
const onto = (a: number, b: number) => (((b - a) % 24) + 24) % 24;

/** the call, then the prayer: how long after its hour people are still going in, and how long they're in there, h (at an ordinary day's pace: see `callFor`, `stayFor`) */
export const CALL = 0.12, STAY = 0.35;

/**
 * Where the hour stands to the prayers: `go` (0 … 1): how much people are setting out for the mosque
 * now; `pray`: the prayer's under way (nobody comes out yet), and `left`, how long till it's over, h;
 * `next`, the one meant. `lead`: how long before its hour people start out, h (at least 0.35: see
 * `leadFor`); `call` and `stay`: how long after it they're still coming in, and in there. Where the next
 * prayer's hour comes sooner than that (Isha, on the heels of Maghrib, when the day's quick), they stay on for it.
 */
export function prayerPull(hour: number, lead = 0.35, times: Record<Prayer, number> = TODAY.times, call = CALL, stay = STAY): { go: number; pray: boolean; next: Prayer; left: number } {
  const gap = (i: number) => onto(times[PRAYERS[i % 5]!], times[PRAYERS[(i + 1) % 5]!]);
  let best = 0, d = 25, till = 24;
  for (let i = 0; i < 5; i++) {
    const s = Math.min(stay, gap(i)), k = onto(hour, times[PRAYERS[i]!] + s);
    // (how long till its hour; less than nothing: since)
    if (k < d && k > 0) { d = k; best = i; till = k - s; }
  }
  const go = till > lead ? 0 : till > 0 ? 0.35 + 0.65 * (1 - till / lead) : till > -Math.min(call, stay) ? 1 : 0;
  return { go, pray: till <= 0, next: PRAYERS[best]!, left: till > 0 ? 0 : d + (gap(best) <= stay ? Math.min(stay, gap(best + 1)) : 0) };
}

/** How long before a prayer people set out, h, when an hour of the game's day takes `secs` real seconds: 20 game minutes, or a minute and a half on foot, whichever's longer. */
export const leadFor = (secs: number): number => Math.max(0.35, Math.min(1.5, 90 / Math.max(1, secs)));
/** And how long they go on coming in, and are in there: a call and a prayer take as many real minutes as they take, however quick the game's day (the call alone is three or four: engine/audio/CallToPrayer.ts). */
export const callFor = (secs: number): number => Math.max(CALL, Math.min(0.8, 80 / Math.max(1, secs)));
export const stayFor = (secs: number): number => Math.max(STAY, Math.min(2.2, 230 / Math.max(1, secs)));

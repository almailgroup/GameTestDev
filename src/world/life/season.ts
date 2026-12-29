import { TODAY, type SunDay } from "./prayer";

/**
 * The time of year, where it changes the city: now Ramadan, by a setting ("world.season"). Everything that
 * looks or behaves differently asks here, so another season (the February holidays, say) is one more
 * name in `SEASONS`, its own hours below if it has any, and its own decorations (game/season/).
 *
 * The setting left alone is the calendar's: Ramadan when it's really Ramadan, by the Umm al-Qura calendar
 * the browser knows. (Kuwait goes by the sighting of the moon, so the first and last day may be one out.)
 *
 * Which night of the month it is goes by the game's own date: its first day, 1 March 2026, was the 12th of
 * Ramadan 1447, and its evening the 13th night; it goes round every thirty days while the season's on.
 */
export const SEASONS = ["ramadan"] as const;
export type Season = (typeof SEASONS)[number];
/** (`gergean`: Ramadan, with the children's three nights every evening, for whoever doesn't want to wait for them) */
export type SeasonChoice = "auto" | "off" | "gergean" | Season;

/** the season there is now, for everybody; `version`: goes up as it changes; `everyNight`: Gergean every evening of it */
export const SEASON: { id: Season | null; version: number; everyNight: boolean } = { id: null, version: 0, everyNight: false };

/** Is it Ramadan on a real day? (false where the browser doesn't know the calendar) */
export function realRamadan(when: Date): boolean {
  try {
    const f = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { month: "numeric", timeZone: "Asia/Kuwait" });
    return f.resolvedOptions().calendar.startsWith("islamic") && f.formatToParts(when).find(p => p.type === "month")?.value === "9";
  } catch { return false; }
}
export function seasonOf(choice: SeasonChoice, when: Date): Season | null {
  return choice === "off" ? null : choice === "auto" ? (realRamadan(when) ? "ramadan" : null) : choice === "gergean" ? "ramadan" : choice;
}
export function setSeason(id: Season | null, everyNight = false): boolean {
  SEASON.everyNight = everyNight;
  if (id === SEASON.id) return false;
  SEASON.id = id; SEASON.version++;
  return true;
}
export const isRamadan = (): boolean => SEASON.id === "ramadan";

/** Which night of Ramadan the evening of the game's day `day` is, 1 … 30; the small hours before dawn still belong to the evening before. */
export function nightOf(day: number, hour: number): number { return ((Math.floor(day) + (hour < 6 ? -1 : 0) + 12) % 30 + 30) % 30 + 1; }

type Sun = Pick<SunDay, "times">;
type Key = [number, number];
/** a line through its keys, 0 … 24 */
function along(keys: readonly Key[], hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 1; i < keys.length; i++) { const [a, x] = keys[i - 1]!, [b, y] = keys[i]!; if (h <= b) return b > a ? x + (y - x) * (h - a) / (b - a) : y; }
  return keys[keys.length - 1]![1];
}

/** From dawn's prayer till sunset nobody eats or drinks in the street (the player does as he likes, and nobody says a word). */
export function fasting(hour: number, day: Sun = TODAY): boolean { return isRamadan() && hour >= day.times.fajr && hour < day.times.maghrib; }

/**
 * How many are out on foot in Ramadan, 0 … 1: a slow morning, the last errands of the afternoon, and then
 * everybody's at a table: hardly a soul from a quarter of an hour before sunset till a little after it. Then
 * the evening, longer and livelier than any other month's, till they go in for the meal before dawn.
 */
export function ramadanOut(hour: number, { times: { fajr, maghrib: m } }: Sun = TODAY): number {
  return along([[0, 1], [1.5, 0.85], [3, 0.5], [fajr, 0.35], [fajr + 1, 0.12], [8, 0.35], [11, 0.5], [15, 0.6], [m - 1.2, 0.8], [m - 0.6, 0.35], [m - 0.25, 0.08], [m + 0.25, 0.08], [m + 0.8, 0.45], [m + 2, 1], [24, 1]], hour);
}
/** How much a Ramadan evening's the late kind, 0 … 1, when everybody's out about the shops and the cafés: from nine or so till after one. */
export function lateOut(hour: number, { times: { maghrib: m } }: Sun = TODAY): number {
  return isRamadan() ? along([[0, 1], [1, 1], [2.3, 0], [m + 1.6, 0], [21, 1], [24, 1]], hour) : 0;
}
/** and how many cars: the rush home before sunset, and the empty road at it */
export function ramadanTraffic(hour: number, { times: { fajr, maghrib: m } }: Sun = TODAY): number {
  return along([[0, 0.88], [1.5, 0.65], [3, 0.35], [fajr, 0.25], [fajr + 1, 0.1], [7.5, 0.5], [9.5, 0.95], [11, 0.6], [13, 0.7], [15, 1], [m - 1, 1], [m - 0.5, 0.5], [m - 0.2, 0.1], [m + 0.3, 0.07], [m + 0.8, 0.35], [m + 2, 0.95], [23, 0.95], [24, 0.88]], hour);
}

/** a place's own evening in Ramadan: from how long after sunset, till when after midnight, and how much it's wanted then */
const LATE: Partial<Record<string, [number, number, number]>> = {
  cafe: [0.7, 2.6, 2.1], eat: [0.9, 2.8, 1.5], shop: [1.4, 1, 1.4], mall: [1.4, 1, 1.7], souq: [1, 1.5, 1.7], park: [1.2, 1, 1.4], promenade: [1, 1.5, 2.2], picnic: [1.2, 1, 2.2], baqala: [0.8, 3, 1.1], coop: [1.5, 0.5, 1.2],
};
/** How much a kind of place is wanted at an hour in Ramadan, from how much it is in any other month (`base`). */
export function ramadanWants(what: string | null, hour: number, base: number, day: Sun = TODAY): number {
  const { fajr, maghrib: m } = day.times, fast = hour >= fajr && hour < m;
  if (fast) {
    // (no café or kitchen by day; the shopping for the table gets done before sunset, and then home)
    if (what === "cafe" || what === "eat" || what === "picnic") return 0;
    if (what === "home") return hour > m - 1.6 ? 5 : base;
    if (what === "coop" || what === "baqala") return hour > m - 0.5 ? base * 0.3 : hour > m - 2.5 ? Math.max(base, 1.6) : base;
    return hour > m - 0.6 ? base * 0.2 : hour > 12 ? base * 0.8 : base;
  }
  const l = LATE[what ?? "promenade"];
  if (!l) return base;
  const since = hour >= m ? hour - m : hour + 24 - m, end = l[1] + 24 - m, up = Math.min(1, Math.max(0, (since - l[0] * 0.5) / (l[0] * 0.8))), down = Math.min(1, Math.max(0, (end + 0.6 - since) / 0.9));
  return since > end + 0.6 ? base * 0.3 : Math.max(base * up, l[2] * (what === null ? 0.5 : 1) * Math.min(up, down));
}

/** the evening three nights in the middle of the month are the children's (Gergean): the 13th, the 14th and the 15th */
export function isGergean(day: number, hour: number, sun: Sun = TODAY): boolean {
  const n = nightOf(day, hour);
  return isRamadan() && (SEASON.everyNight || (n >= 13 && n <= 15)) && hour > sun.times.maghrib + 0.7 && hour < 23;
}

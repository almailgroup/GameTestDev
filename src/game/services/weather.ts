import { DAY } from "./clock";
import { bool, num, obj } from "./save";
import { luckOf, Service, type Shared } from "./service";
import { clockText, join, T, type Text } from "./text";
import { dayOf, nextPrayer, PRAYER_NAMES } from "../../world/life/prayer";
import { isRamadan } from "../../world/life/season";

/**
 * The weather: a plan for every day, made from the day's number alone, so what's forecast is what
 * comes. The sky follows it when it's set to; otherwise the weather stays as the player chose it and
 * the plan's only what might have been. Changing it by hand takes the sky off the plan again.
 *
 * The year begins on the first of March: rain's still about then, and dust has begun.
 */
export type Sky = "clear" | "few" | "partly" | "cloudy" | "overcast" | "winter" | "storm" | "mist" | "haze" | "toz";
export interface Hour { at: number; hour: Text; sky: Sky; name: Text; temp: number }
export interface DayAhead { day: number; name: Text; sky: Sky; text: Text; high: number; low: number }

export const SKY_NAMES: Record<Sky, Text> = {
  clear: T("Clear", "صحو"), few: T("A few clouds", "غيوم خفيفة"), partly: T("Partly cloudy", "غائم جزئياً"), cloudy: T("Cloudy", "غائم"), overcast: T("Overcast", "مغيّمة"),
  winter: T("Rain", "مطر"), storm: T("Thunderstorm", "رعد ومطر"), mist: T("Fog", "ضباب"), haze: T("Dusty", "مغبّرة"), toz: T("Dust storm", "طوز"),
};
const isSky = (s: string): s is Sky => s in SKY_NAMES;

/** Kuwait's ordinary days, by month from January: the night's lowest and the day's highest, °C */
const TEMPS: readonly (readonly [number, number])[] = [[8, 19], [10, 21], [14, 27], [20, 33], [26, 40], [29, 45], [31, 47], [30, 46], [26, 43], [21, 36], [14, 27], [10, 21]];
const LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MONTHS: Text[] = [T("January", "يناير"), T("February", "فبراير"), T("March", "مارس"), T("April", "أبريل"), T("May", "مايو"), T("June", "يونيو"), T("July", "يوليو"), T("August", "أغسطس"), T("September", "سبتمبر"), T("October", "أكتوبر"), T("November", "نوفمبر"), T("December", "ديسمبر")];
export const WEEKDAYS: Text[] = [T("Sunday", "الأحد"), T("Monday", "الاثنين"), T("Tuesday", "الثلاثاء"), T("Wednesday", "الأربعاء"), T("Thursday", "الخميس"), T("Friday", "الجمعة"), T("Saturday", "السبت")];

/** The date of a day of the game's: month 0 … 11, and its day from 1. */
export function dateOf(day: number): { month: number; date: number; text: Text } {
  let d = ((day % 365) + 365 + 59) % 365, month = 0;
  while (d >= LENGTHS[month]!) d -= LENGTHS[month++]!;
  return { month, date: d + 1, text: join(`${d + 1} `, MONTHS[month]!) };
}

/** what a day may bring, as shares of a hundred, by month: rain, dust, fog, only cloud (the rest: fine) */
const ODDS: readonly (readonly [rain: number, dust: number, fog: number, cloud: number])[] = [
  [18, 4, 14, 26], [15, 7, 8, 26], [14, 16, 2, 26], [12, 20, 0, 24], [4, 24, 0, 12], [0, 28, 0, 2], [0, 26, 0, 2], [0, 14, 0, 4], [0, 8, 0, 6], [4, 6, 2, 16], [16, 4, 6, 26], [18, 3, 14, 26],
];
/** a day's in slots of three hours */
const SLOT = 180;
type DayPlan = readonly Sky[];
const FINE: DayPlan[] = [["clear", "clear", "clear", "clear", "clear", "clear", "clear", "clear"], ["clear", "clear", "few", "few", "few", "clear", "clear", "clear"]];
const CLOUD: DayPlan[] = [["few", "partly", "partly", "cloudy", "cloudy", "partly", "few", "clear"], ["clear", "few", "partly", "partly", "partly", "few", "few", "few"], ["partly", "cloudy", "overcast", "overcast", "cloudy", "partly", "partly", "few"]];
const RAIN: DayPlan[] = [["few", "cloudy", "overcast", "winter", "winter", "cloudy", "partly", "few"], ["cloudy", "overcast", "winter", "overcast", "partly", "partly", "few", "clear"], ["clear", "few", "partly", "cloudy", "overcast", "storm", "winter", "cloudy"], ["few", "partly", "cloudy", "overcast", "winter", "storm", "overcast", "partly"]];
const DUST: DayPlan[] = [["clear", "clear", "haze", "haze", "haze", "haze", "clear", "clear"], ["clear", "clear", "haze", "toz", "toz", "haze", "haze", "clear"], ["clear", "few", "few", "haze", "toz", "haze", "haze", "haze"]];
const FOG: DayPlan[] = [["few", "mist", "mist", "few", "few", "few", "clear", "clear"], ["mist", "mist", "mist", "partly", "partly", "few", "few", "few"]];

/** A day's weather, three hours at a time. */
export function planOf(day: number): DayPlan {
  const [rain, dust, fog, cloud] = ODDS[dateOf(day).month]!, r = luckOf("sky", day) * 100;
  const from = day <= 0 ? FINE : r < rain ? RAIN : r < rain + dust ? DUST : r < rain + dust + fog ? FOG : r < rain + dust + fog + cloud ? CLOUD : FINE;
  return from[Math.floor(luckOf("which", day) * from.length)]!;
}
/** The plan at a time (game minutes). */
export const planned = (at: number): Sky => planOf(Math.floor(at / DAY))[Math.floor((((at % DAY) + DAY) % DAY) / SLOT)]!;

/** how much cooler or hotter each sky makes the middle of the day */
const COOLER: Record<Sky, number> = { clear: 0, few: -0.5, partly: -1.5, cloudy: -3, overcast: -5, winter: -7, storm: -8, mist: -4, haze: -1, toz: -2 };
/** °C at a time, under a sky: coolest a little after dawn, hottest in the middle of the afternoon. */
export function tempAt(at: number, sky: Sky): number {
  const day = Math.floor(at / DAY), h = (((at % DAY) + DAY) % DAY) / 60, [lo, hi] = lowHigh(day);
  const t = h < 6 ? 0.18 * (1 - h / 6) + 0 : h < 15 ? 0.5 - 0.5 * Math.cos(Math.PI * (h - 6) / 9) : 1 - (0.82 * (1 - Math.cos(Math.PI * Math.min(1, (h - 15) / 9)))) / 2;
  return Math.round(lo + (hi - lo) * t + COOLER[sky] * Math.max(0.35, t));
}
/** (from the middle of one month to the middle of the next, and each day its own) */
function lowHigh(day: number): readonly [number, number] {
  const { month, date } = dateOf(day), t = (date - 0.5) / LENGTHS[month]! - 0.5, o = TEMPS[(month + (t < 0 ? 11 : 1)) % 12]!, m = TEMPS[month]!, k = Math.abs(t), own = (luckOf("temp", day) - 0.5) * 5;
  return [m[0] + (o[0] - m[0]) * k + own, m[1] + (o[1] - m[1]) * k + own];
}

/** The wind under each sky, km/h: the shamal, from the north-west, or the kaus, from the south-east, that brings the rain. */
const WIND: Record<Sky, [speed: number, from: "nw" | "se"]> = { clear: [18, "nw"], few: [16, "nw"], partly: [18, "nw"], cloudy: [20, "nw"], overcast: [15, "se"], winter: [28, "se"], storm: [48, "se"], mist: [4, "se"], haze: [32, "nw"], toz: [58, "nw"] };
const FROM = { nw: T("north-west, the shamal", "شمال غربي"), se: T("south-east, the kaus", "كوس") };


const BAD: Partial<Record<Sky, [Text, Text]>> = {
  toz: [T("Dust storm on its way", "الطوز جاي"), T("Shut the windows, and slow down on the road", "سكّر الجام وهدّي السرعة")],
  winter: [T("Rain on its way", "المطر جاي"), T("Roads will be slippery", "الشوارع بتصير زلقة")],
  storm: [T("Thunderstorm on its way", "عاصفة رعدية جاية"), T("Stay out of the wadis and off the sea", "ابتعد عن الأودية والبحر")],
};
/** it's warned of this far ahead, game minutes */
const AHEAD = 90;

export class Weather extends Service {
  private readonly saved: { auto: boolean; told: number };
  /** what this last set the sky to */
  private set = "";
  private look = 0;

  constructor(s: Shared) {
    super(s);
    this.saved = s.save.part({ name: "weather", fresh: () => ({ auto: false, told: -1 }), mend: raw => { const o = obj(raw); return { auto: bool(o.auto, false), told: num(o.told, -1) }; } });
  }

  /** Does the sky follow the forecast? */
  get auto(): boolean { return this.saved.auto; }
  set auto(on: boolean) { this.saved.auto = on; this.set = ""; this.look = 0; this.changed(); this.tick(0); }

  /** The sky as it is. */
  get now(): { sky: Sky; name: Text; temp: number; wind: number; from: Text; sunrise: Text; sunset: Text; date: Text; weekday: Text } {
    const { clock, world } = this.s, w = world.weather(), sky: Sky = isSky(w) ? w : "clear", sun = dayOf(clock.day);
    return { sky, name: SKY_NAMES[sky], temp: tempAt(clock.now, sky), wind: WIND[sky][0], from: FROM[WIND[sky][1]], sunrise: clockText(sun.rise), sunset: clockText(sun.set), date: dateOf(clock.day).text, weekday: WEEKDAYS[clock.weekday]! };
  }

  /** The next prayer and when it is, by the hour the sky has (tomorrow's Fajr, after tonight's Isha). */
  get prayer(): { name: Text; at: Text } {
    const { clock, world } = this.s, hour = world.hour(), p = nextPrayer(hour, dayOf(clock.day).times), late = p === "fajr" && hour > 12;
    // (in Ramadan sunset's is when the fast is broken too)
    if (p === "maghrib" && isRamadan()) return { name: T("Maghrib and iftar", "المغرب والإفطار"), at: clockText(dayOf(clock.day).times[p]) };
    return { name: T(PRAYER_NAMES[p].en, PRAYER_NAMES[p].ar), at: clockText(dayOf(clock.day + (late ? 1 : 0)).times[p]) };
  }

  /** The hours ahead, a few hours at a time. */
  hours(n = 8, every = 2): Hour[] {
    const { now } = this.s.clock, first = Math.ceil(now / 60) * 60;
    return Array.from({ length: n }, (_, i) => { const at = first + i * every * 60, sky = this.skyAt(at); return { at, hour: clockText((at % DAY) / 60), sky, name: SKY_NAMES[sky], temp: tempAt(at, sky) }; });
  }
  /** (off the plan, it stays as it is) */
  private skyAt(at: number): Sky { const w = this.s.world.weather(); return this.auto || !isSky(w) ? planned(at) : w; }

  days(n = 5): DayAhead[] {
    const { clock } = this.s;
    return Array.from({ length: n }, (_, i) => {
      const day = clock.day + i, plan = planOf(day), day0 = day * DAY, at = (h: number) => day0 + h * 60;
      // (what the day will be remembered for: its worst, else its middle)
      const w = this.skyAt(at(12)), sky = !this.auto ? w : (["storm", "toz", "winter", "mist", "haze"] as Sky[]).find(x => plan.includes(x)) ?? plan[4]!;
      const temps = Array.from({ length: 12 }, (_, k) => tempAt(at(k * 2), this.skyAt(at(k * 2))));
      return { day, name: i === 0 ? T("Today", "اليوم") : i === 1 ? T("Tomorrow", "غداً") : WEEKDAYS[day % 7]!, sky, text: SKY_NAMES[sky], high: Math.max(...temps), low: Math.min(...temps) };
    });
  }

  /** What to look out for, if anything's coming (or here). */
  get warning(): { title: Text; text: Text; at: number } | null {
    if (!this.auto) return null;
    const { now } = this.s.clock;
    for (let at = now; at <= now + AHEAD; at += 30) { const b = BAD[planned(at)]; if (b) return { title: b[0], text: b[1], at }; }
    return null;
  }

  override tick(dt: number): void {
    if (this.s.world.weatherShared?.()) { this.set = ""; return; }
    if (!this.saved.auto || (this.look -= dt) > 0) return;
    this.look = 2;
    const { clock, world, notices } = this.s, w = world.weather();
    // (somebody's chosen another in the menu: theirs it is)
    if (this.set && w !== this.set) { this.saved.auto = false; this.set = ""; this.changed(); return; }
    const want = planned(clock.now);
    if (w !== want) { world.setWeather(want); this.version++; }
    this.set = want;
    // told once for each: rain that goes on from one slot to the next is the same rain
    const next = Math.floor((clock.now + AHEAD) / SLOT), sky = planned(next * SLOT), b = BAD[sky];
    if (!b || next <= this.saved.told) return;
    const fresh = !BAD[planned((next - 1) * SLOT)];
    this.saved.told = next;
    this.changed();
    if (fresh) notices.post({ app: "weather", title: b[0], text: join(clockText(((next * SLOT) % DAY) / 60), " · ", b[1]) });
  }
}

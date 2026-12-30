/**
 * The boards' flights: every plane that's at the airport now, or on its way in, is a flight on them, by what
 * it's really doing out there (../airfield/ops.ts, only looked at): boarding till it's pushed back, landed as
 * its wheels touch. After those come the day's next, from the same stands, so there's always a page of them.
 * Numbers and places are given to each plane once and stay with it. Pure (no three.js, no page).
 */
import { TYPES, type TypeId } from "../airfield/fleet";
import type { Stage } from "../airfield/ops";

export interface City { ar: string; en: string }
const C = (en: string, ar: string): City => ({ en, ar });
export const CITIES: readonly City[] = [C("Dubai", "دبي"), C("Riyadh", "الرياض"), C("Jeddah", "جدة"), C("Doha", "الدوحة"), C("Bahrain", "البحرين"), C("Muscat", "مسقط"), C("Cairo", "القاهرة"), C("Beirut", "بيروت"), C("Amman", "عمّان"), C("Istanbul", "إسطنبول"), C("London", "لندن"), C("Paris", "باريس"), C("Frankfurt", "فرانكفورت"), C("Mumbai", "مومباي"), C("Delhi", "دلهي"), C("Kochi", "كوتشي"), C("Manila", "مانيلا"), C("Dhaka", "دكا"), C("Colombo", "كولومبو"), C("Kathmandu", "كاتماندو"), C("Lahore", "لاهور"), C("Bangkok", "بانكوك"), C("New York", "نيويورك"), C("Madinah", "المدينة المنورة"), C("Baku", "باكو"), C("Tbilisi", "تبليسي"), C("Malaga", "ملقة"), C("Geneva", "جنيف"), C("Salalah", "صلالة"), C("Sarajevo", "سراييفو")];
/** the letters before each airline's numbers (ours, not theirs), and its colour on the board */
const CODE: Record<string, [string, string]> = { kuwait: ["KW", "#2f86c9"], emirates: ["EM", "#c8322b"], qatar: ["QT", "#8a2050"], saudia: ["SD", "#2c8a5a"], etihad: ["ET", "#c9a552"], fedex: ["FX", "#6b4bb0"], jazeera: ["JZ", "#2aa7c9"], turkish: ["TY", "#d0413a"], indigo: ["ND", "#5a6fd0"], dhl: ["DH", "#e3a51c"] };

export type State = "scheduled" | "checkin" | "gate" | "boarding" | "final" | "closed" | "departed" | "expected" | "approach" | "landed" | "bags" | "delayed";
export const SAYS: Record<State, [string, string, string]> = {
  scheduled: ["On time", "في الموعد", "#cfd8d8"], checkin: ["Check-in open", "التسجيل مفتوح", "#8fd0ff"], gate: ["Go to gate", "توجّه إلى البوابة", "#b9e08a"], boarding: ["Boarding", "الصعود للطائرة", "#7be08f"], final: ["Final call", "النداء الأخير", "#ffb84a"], closed: ["Gate closed", "البوابة مغلقة", "#ff8468"], departed: ["Departed", "غادرت", "#93a1a5"],
  expected: ["Expected", "متوقعة", "#cfd8d8"], approach: ["Approaching", "تقترب", "#8fd0ff"], landed: ["Landed", "هبطت", "#7be08f"], bags: ["Bags on belt", "الحقائب على الحزام", "#ffb84a"], delayed: ["Delayed", "متأخرة", "#ff8468"],
};
export interface Flight { id: number; dep: boolean; code: string; colour: string; city: City; /** minutes of the day */ at: number; state: State; /** its stand's number, less 200: 31 */ gate: number; belt: number; plane: number; /** what it's flown with ("777-300ER"), for one that's here */ craft?: string }
/** what's looked at of a plane */
export interface PlaneSeen { id: number; airline: string; stage: Stage; type?: TypeId; stand: number; wait: number; d: number }

/** Terminal 2's gates that this part of the terminal has (the others' ways go off past its ends) */
export const GATES_HERE = [29, 30, 31, 32] as const;
const hash = (n: number): number => { let t = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); t ^= t >>> 13; t = Math.imul(t, 0xc2b2ae35); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };

export class Flights {
  departures: Flight[] = [];
  arrivals: Flight[] = [];
  /** goes up each time something on the boards changes */
  version = 0;
  private readonly given = new Map<number, { dep: number; arr: number; depAt: number; arrAt: number; left: number }>();
  private was = "";

  /** `gateOf`: a stand's name; `minute`: of the day; `rate`: minutes of the day that go by in a second */
  update(planes: readonly PlaneSeen[], gateOf: (stand: number) => string, minute: number, rate: number): void {
    const dep: Flight[] = [], away: Flight[] = [], arr: Flight[] = [], now = Math.floor(minute), r = Math.max(rate, 1 / 60);
    for (const p of planes) {
      const name = gateOf(p.stand);
      if (!/^2\d\d$/.test(name) || p.airline === "fedex" || p.airline === "dhl") continue;
      const soon = p.stage === "parked" ? Math.max(0, p.wait) * r : 0, h = hash(p.id);
      let g = this.given.get(p.id);
      if (!g) this.given.set(p.id, g = { dep: Math.floor(h * CITIES.length), arr: Math.floor(hash(p.id + 7777) * CITIES.length), depAt: -1, arrAt: -1, left: -1 });
      const gate = +name - 200, code = CODE[p.airline]!, num = 100 + Math.floor(hash(p.id * 31) * 790), base = { plane: p.id, gate, belt: 1 + (p.id % 3), colour: code[1], craft: p.type ? TYPES[p.type].name.replace(/^(Boeing|Airbus|McDonnell Douglas) /, "") : undefined };
      const coming = p.stage === "approach" || p.stage === "rollout" || p.stage === "in";
      if (coming || (g.arrAt >= 0 && p.stage === "parked")) {
        if (g.arrAt < 0) g.arrAt = five(minute + (p.stage === "approach" ? Math.min(12, -p.d / 1400) : 0));
        arr.push({ id: p.id * 2 + 1, dep: false, code: `${code[0]} ${num}`, city: CITIES[g.arr]!, at: g.arrAt, state: p.stage === "approach" ? "approach" : p.stage === "parked" ? "bags" : "landed", ...base });
      }
      if (!coming) {
        if (g.depAt < 0) {
          // (never more than two at a time: one that's under way already was due a while ago)
          const under = p.stage !== "parked", taken = (at: number): boolean => { let n = 0; for (const o of this.given.values()) if (o.depAt === at) n++; return n > 1; };
          let at = five(minute + (under ? -2 - h * 16 : Math.max(2, soon + 3))); for (let k = 0; k < 6 && taken(at); k++) at = (at + (under ? 1435 : 5)) % 1440; g.depAt = at;
        }
        // (still waiting for its turn when it should have gone: a new time)
        else if (p.stage === "parked" && p.wait > 45 && (minute - g.depAt + 1440) % 1440 < 720) g.depAt = five(minute + soon + 7);
        if (p.stage !== "parked" && g.left < 0) g.left = minute;
        const state: State = p.stage === "parked" ? (p.wait > 150 ? "checkin" : p.wait > 45 ? "boarding" : p.wait > 12 ? "final" : "closed") : p.stage === "push" ? "closed" : "departed";
        (p.stage === "parked" ? dep : away).push({ id: p.id * 2, dep: true, code: `${code[0]} ${num + 1}`, city: CITIES[g.dep]!, at: g.depAt, state, ...base });
      }
    }
    // (several may be ready to go at once and wait for each other: the doors of two are shut, the rest still call)
    dep.filter(f => f.state === "closed").sort((a, b) => a.at - b.at || a.id - b.id).forEach((f, k) => { if (k > 1) f.state = k < 4 ? "final" : "boarding"; });
    // (of those that have left their stands the last two: the board's for who's still to go)
    away.sort((a, b) => (this.given.get(b.plane)?.left ?? 0) - (this.given.get(a.plane)?.left ?? 0) || b.id - a.id); dep.push(...away.slice(0, 2));
    // the rest of the page: the next few hours', every ten or twenty minutes, by the clock (the same whenever you look)
    // (from gates that aren't this part's, so what they're at goes by the clock alone; a late one says so from the start)
    const goes = (left: number, h: number): State => left > 20 && h < 0.1 ? "delayed" : left > 95 ? "scheduled" : left > 58 ? "checkin" : left > 34 ? "gate" : left > 13 ? "boarding" : left > 7 ? "final" : "closed";
    const airlines = ["kuwait", "kuwait", "emirates", "kuwait", "qatar", "saudia", "turkish", "etihad"], rest = (into: Flight[], salt: number): void => {
      for (let k = Math.floor(now / 15) + (salt ? 2 : 0), n = 0; into.length < 14 || (!salt && n < 6); k++) { const h = hash(k * 13 + salt), c = CODE[airlines[Math.floor(h * 8)]!]!; if (hash(k * 5 + salt + 3) < 0.25) continue; const at = k * 15 + 5 * Math.floor(h * 3), left = at - now; if (left < 4) continue; n++; into.push({ id: 1e6 + k * 2 + salt, dep: salt === 0, code: `${c[0]} ${100 + Math.floor(hash(k * 17 + salt) * 890)}`, colour: c[1], city: CITIES[Math.floor(hash(k * 29 + salt) * CITIES.length)]!, at: at % 1440, state: salt ? (h < 0.07 ? "delayed" : "expected") : goes(left, h), gate: (g => g > 28 && g < 33 ? g - 20 : g)(1 + Math.floor(hash(k * 41 + salt) * 38)), belt: 1 + (k % 3), plane: 0 }); }
    };
    const order = (l: Flight[]): Flight[] => l.sort((a, b) => ahead(a.at, now) - ahead(b.at, now));
    rest(dep, 0); rest(arr, 1); order(dep); order(arr);
    if (this.given.size > 140) for (const k of this.given.keys()) if (!planes.some(p => p.id === k)) this.given.delete(k);
    const key = [...dep, ...arr].map(f => `${f.id}${f.state}${f.at}`).join() + Math.floor(now);
    if (key === this.was) return;
    this.was = key; this.departures = dep; this.arrivals = arr; this.version++;
  }
}
const five = (m: number): number => (Math.round(m / 5) * 5 + 1440) % 1440;
/** how long after `now` a time of day is, with up to four hours gone by counted as before it */
const ahead = (at: number, now: number): number => ((at - now + 240 + 2880) % 1440) - 240;
export const clock = (m: number): string => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(Math.floor(m) % 60).padStart(2, "0")}`;

/** Words a person reads, in both languages: every service gives these, the screen picks one. */
export interface Text { en: string; ar: string }

export type Lang = "en" | "ar";

export const T = (en: string, ar: string): Text => ({ en, ar });

/** "1.750": dinars with their three decimals; a comma every thousand. (The amount only: what stands beside it is `KD`.) */
export function dinars(fils: number): string {
  const a = Math.abs(Math.round(fils));
  return `${fils < 0 ? "-" : ""}${String(Math.floor(a / 1000)).replace(/\B(?=(\d{3})+$)/g, ",")}.${String(a % 1000).padStart(3, "0")}`;
}

/** "1.750 KD" / "1.750 د.ك" (numbers stay in Western digits in both, as on Kuwait's price tags) */
export const kd = (fils: number): Text => T(`${dinars(fils)} KD`, `${dinars(fils)} د.ك`);

/** Texts put one after another. */
export const join = (...parts: (Text | string)[]): Text => ({
  en: parts.map(p => (typeof p === "string" ? p : p.en)).join(""),
  ar: parts.map(p => (typeof p === "string" ? p : p.ar)).join(""),
});

/** "7:05 pm" / "7:05 م" from an hour 0 … 24 */
export function clockText(hour: number): Text {
  const m = Math.round((((hour % 24) + 24) % 24) * 60) % 1440, h = Math.floor(m / 60), mm = String(m % 60).padStart(2, "0"), h12 = h % 12 || 12;
  return T(`${h12}:${mm} ${h < 12 ? "am" : "pm"}`, `${h12}:${mm} ${h < 12 ? "ص" : "م"}`);
}

/** "6 min" / "6 دقايق": Arabic counts one, two, a few and many differently */
export function minutesText(min: number): Text {
  const n = Math.max(1, Math.round(min));
  return T(`${n} min`, n === 1 ? "دقيقة" : n === 2 ? "دقيقتين" : n <= 10 ? `${n} دقايق` : `${n} دقيقة`);
}

/** "1 day", "3 days" */
export function daysText(n: number): Text { return T(`${n} day${n === 1 ? "" : "s"}`, n === 1 ? "يوم واحد" : n === 2 ? "يومين" : `${n} ${n <= 10 ? "أيام" : "يوم"}`); }

/** "850 m", "12 km" */
export function distanceText(m: number): Text {
  if (m < 950) { const r = Math.max(10, Math.round(m / 10) * 10); return T(`${r} m`, `${r} متر`); }
  const k = m < 9950 ? (m / 1000).toFixed(1) : String(Math.round(m / 1000));
  return T(`${k} km`, `${k} كم`);
}

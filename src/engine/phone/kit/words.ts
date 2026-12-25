import { Mark } from "../screen/brush";

/**
 * The phone's words: every one in English and in Arabic (`{ en, ar }`; a plain string is the same in
 * both, as a name or a number is), and the lines of lettering made of them.
 */
export type Words = string | { readonly en: string; readonly ar: string };
export type Tongue = "en" | "ar";

let tongue: Tongue = "en";
/** The language everything is in from now on (the phone lays every page out again: `PhoneUI.speak`). */
export function setTongue(t: Tongue): void { tongue = t; }
export const speaking = (): Tongue => tongue;
/** laid out from right to left */
export const rtl = (): boolean => tongue === "ar";
export const say = (w: Words): string => (typeof w === "string" ? w : w[tongue]);
/** both at once */
export const both = (en: string, ar: string): Words => ({ en, ar });

/** 12,500 (the browser's own way is several milliseconds the first time it's asked) */
export const grouped = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, ",");
export const MONTHS = [both("January", "يناير"), both("February", "فبراير"), both("March", "مارس"), both("April", "أبريل"), both("May", "مايو"), both("June", "يونيو"), both("July", "يوليو"), both("August", "أغسطس"), both("September", "سبتمبر"), both("October", "أكتوبر"), both("November", "نوفمبر"), both("December", "ديسمبر")];
/** 25 Dec */
export const date = (d: Date): Words => { const m = MONTHS[d.getMonth()] as { en: string; ar: string }; return both(`${d.getDate()} ${m.en.slice(0, 3)}`, `${d.getDate()} ${m.ar}`); };
/** 1,250.500 */
export function money(fils: number): string {
  const a = Math.abs(fils), part = String(Math.round(a % 1000)).padStart(3, "0");
  return `${fils < 0 ? "−" : ""}${grouped(Math.floor(a / 1000))}.${part}`;
}
/** "KD 1,250.500", or with the Arabic for dinars after it */
export const dinars = (fils: number): string => (tongue === "ar" ? `${money(fils)} د.ك` : `KD ${money(fils)}`);

/** 3:05 pm, from an hour 0 … 24 */
export function clock(hour: number, half = true): string {
  const h = ((hour % 24) + 24) % 24, hh = Math.floor(h + 1e-6), mm = Math.floor((h + 1e-6 - hh) * 60);
  return `${hh % 12 || 12}:${String(mm).padStart(2, "0")}${half ? ` ${tongue === "ar" ? (hh < 12 ? "ص" : "م") : hh < 12 ? "am" : "pm"}` : ""}`;
}

// ---- lettering --------------------------------------------------------------------------------------

export const FAMILY = "Nation Phone";
const STACK = `"${FAMILY}", system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans Arabic", sans-serif`;
export const fontOf = (size: number, weight: number): string => `${weight} ${size}px ${STACK}`;

/** how wide a line is, points: canvas's own measure (a test gives its own) */
export type Ruler = (text: string, size: number, weight: number) => number;
let sheet: CanvasRenderingContext2D | null = null;
const canvasRuler: Ruler = (text, size, weight) => {
  if (!sheet) { const c = document.createElement("canvas"); c.width = c.height = 1; sheet = c.getContext("2d")!; }
  // (measured large: small sizes are rounded in some browsers)
  sheet.font = fontOf(100, weight);
  return (sheet.measureText(text).width * size) / 100;
};
let ruler: Ruler = canvasRuler;
export function setRuler(r: Ruler | null): void { ruler = r ?? canvasRuler; widths.clear(); lines.clear(); }

const widths = new Map<string, number>();
export function widthOf(text: string, size: number, weight: number): number {
  const k = `${weight}|${text}`;
  let w = widths.get(k);
  if (w === undefined) {
    if (widths.size > 6000) widths.clear();
    widths.set(k, (w = ruler(text, 100, weight) / 100));
  }
  return w * size;
}

/** Every weight of both alphabets asked for once, as the game loads: the first time takes a browser a few milliseconds each. */
export function tryFonts(): void { if (typeof document !== "undefined") for (let w = 400; w <= 800; w += 100) { widthOf("Aa 5", 100, w); widthOf("سلام", 100, w); } }

const ARABIC = /[\u0590-\u08ff\ufb1d-\ufefc]/;
/** how high a line stands for its lettering's size, and where in it the letters stand */
export const LEADING = 1.28, BASE = 0.95;

const lines = new Map<string, Mark>();
/** One line of lettering, as a stencil (the same one for the same words). */
export function lineOf(text: string, size: number, weight: number): Mark {
  const k = `${size}|${weight}|${text}`;
  let m = lines.get(k);
  if (!m) {
    if (lines.size > 3000) lines.clear();
    m = new Mark(widthOf(text, size, weight), size * LEADING, g => {
      g.font = fontOf(size, weight);
      g.textBaseline = "alphabetic";
      g.textAlign = "left";
      g.direction = ARABIC.test(text) ? "rtl" : "ltr";
      g.fillText(text, 0, size * BASE);
    }, Math.max(2, size * 0.12));
    lines.set(k, m);
  }
  return m;
}
/** the fonts have come: everything measured and drawn without them is done again */
export function forgetLines(): void { widths.clear(); lines.clear(); }

/** Break words into lines no wider than `w`, `most` of them at most, the last cut short with "…". */
export function breakLines(text: string, size: number, weight: number, w: number, most = Infinity): string[] {
  const out: string[] = [];
  const cut = (s: string): string => {
    if (widthOf(s, size, weight) <= w) return s;
    let lo = 0, hi = s.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (widthOf(`${s.slice(0, mid).trimEnd()}…`, size, weight) <= w) lo = mid; else hi = mid - 1; }
    return `${s.slice(0, lo).trimEnd()}…`;
  };
  for (const para of text.split("\n")) {
    let line = "";
    const words = para.split(" ");
    for (let i = 0; i < words.length; i++) {
      const next = line ? `${line} ${words[i]}` : words[i]!;
      if (!line || widthOf(next, size, weight) <= w) { line = next; continue; }
      if (out.length === most - 1) { out.push(cut([line, ...words.slice(i)].join(" "))); return out; }
      out.push(cut(line));
      line = words[i]!;
    }
    out.push(cut(line));
    if (out.length >= most) return out;
  }
  return out;
}

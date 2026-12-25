import { between, fade, hex, type Ink } from "../screen/brush";

/**
 * The phone's colours, by day and by night, by what they're for. A page names them ("ink", "card");
 * an app adds its own accent. The words on them are all easily read (tests/phoneui.test.ts holds them to 4.5 : 1).
 */
export interface Theme {
  dark: boolean;
  /** behind everything, and behind it where there are cards */
  page: Ink; card: Ink;
  /** a card on a card: a field, a soft button */
  well: Ink;
  /** the words; quieter words; the faintest there are */
  ink: Ink; soft: Ink; faint: Ink;
  line: Ink;
  accent: Ink;
  /** words on the accent */
  on: Ink;
  good: Ink; bad: Ink; warn: Ink;
  /** over blurred backgrounds */
  glass: Ink;
}

const LIGHT: Theme = {
  dark: false, page: hex("#f3f4f6"), card: hex("#ffffff"), well: hex("#e9ebef"), ink: hex("#12151a"), soft: hex("#59616e"), faint: hex("#a9afb9"), line: hex("#12151a", 0.09),
  accent: hex("#0f6fde"), on: hex("#ffffff"), good: hex("#0d7a4a"), bad: hex("#c9303a"), warn: hex("#a45c00"), glass: hex("#ffffff", 0.62),
};
const DARK: Theme = {
  dark: true, page: hex("#000000"), card: hex("#1a1c20"), well: hex("#2b2e34"), ink: hex("#f5f6f8"), soft: hex("#a3aab6"), faint: hex("#5d6470"), line: hex("#ffffff", 0.1),
  accent: hex("#5aa9ff"), on: hex("#ffffff"), good: hex("#3fd08c"), bad: hex("#ff7078"), warn: hex("#ffb454"), glass: hex("#1c1f25", 0.6),
};

export let theme: Theme = { ...LIGHT };
/** a name of one of the theme's colours, or a colour of one's own ("#0d7a4a") */
export type Tint = Exclude<keyof Theme, "dark"> | `#${string}`;
export const tint = (t: Tint, a = 1): Ink => (t.charCodeAt(0) === 35 ? hex(t, a) : a < 1 ? fade(theme[t as "ink"], a) : theme[t as "ink"]);

/** how light it looks, 0 … 1 */
export function lightness(c: Ink): number {
  const f = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(c >>> 24) + 0.7152 * f((c >>> 16) & 255) + 0.0722 * f((c >>> 8) & 255);
}
export const contrast = (a: Ink, b: Ink): number => { const p = lightness(a), q = lightness(b); return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); };
/** black or white, whichever is read more easily on this (white, as long as it can be) */
export const wordsOn = (c: Ink): Ink => (contrast(c, 0xffffffff) >= 3 ? 0xffffffff : 0x12151aff);
/** This colour, made lighter or darker till words in it can be read on `ground`. */
export function readable(c: Ink, ground: Ink, least = 4.5): Ink {
  const to = lightness(ground) > 0.4 ? 0x000000ff : 0xffffffff;
  for (let t = 0; t <= 1; t += 0.05) { const v = between(c, to, t); if (contrast(v, ground) >= least) return v; }
  return to;
}

/** The day's colours or the night's, with this app's accent (made to suit them). */
export function setTheme(dark: boolean, accent?: string): void {
  Object.assign(theme, dark ? DARK : LIGHT);
  if (accent) { theme.accent = readable(hex(accent), theme.card); theme.on = wordsOn(theme.accent); }
}

/** The lettering's sizes, points: nothing smaller is needed anywhere (17 is 14 pixels in the game's picture on a 1080-line screen). */
export const SIZE = { huge: 46, large: 34, title: 28, head: 22, body: 19, note: 17 } as const;
export type Size = keyof typeof SIZE;

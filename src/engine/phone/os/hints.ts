import { fade, Mark, type Brush, type Ink } from "../screen/brush";
import { both, rtl, say, widthOf, type Words } from "../kit/words";
import { words } from "../kit/widgets";

/** What the controller's buttons do just now, along the foot of the screen while one's in use. */
export type PadKind = "xbox" | "playstation";
type Button = "A" | "B" | "X" | "Y" | "LR" | "LRT" | "RS" | "UD" | "SIDE";
export interface Hint { button: Button; words: Words }
export type Where = "home" | "homes" | "lock" | "shade" | "cards" | "over" | "keys" | "app" | "tabs" | "map" | "set";

const h = (button: Button, en: string, ar: string): Hint => ({ button, words: both(en, ar) });
const OPEN = h("A", "Open", "فتح"), OK = h("A", "Select", "اختيار"), BACK = h("B", "Back", "رجوع"), ME = h("RS", "Me", "موقعي");
const HINTS: Record<Where, readonly Hint[]> = {
  home: [OPEN, h("B", "Close", "إغلاق")],
  homes: [OPEN, h("LR", "Page", "الصفحة"), h("B", "Close", "إغلاق")],
  lock: [h("A", "Unlock", "فتح"), h("B", "Close", "إغلاق")],
  shade: [OK, BACK],
  cards: [OPEN, h("UD", "Close", "إنهاء"), BACK],
  over: [OPEN, BACK],
  keys: [h("A", "Type", "كتابة"), h("B", "Done", "تم")],
  app: [OK, BACK],
  tabs: [OK, h("LR", "Tabs", "الأقسام"), BACK],
  map: [h("LRT", "Zoom", "تكبير"), ME, BACK],
  set: [h("SIDE", "Change", "تغيير"), BACK],
};
export const hintsFor = (w: Where): readonly Hint[] => HINTS[w];
/** and with the page's own second thing on X (`map`: there's a map on it, that the right stick's press brings back to you) */
export const withExtra = (words: Words, map = false): readonly Hint[] => [map ? ME : OK, { button: "X", words }, BACK];

const S = 23;
const sign = (d: (g: CanvasRenderingContext2D) => void, w = S): Mark => new Mark(w, S, g => { g.lineCap = g.lineJoin = "round"; g.lineWidth = 2.2; d(g); }, 1);
const round = (cut: (g: CanvasRenderingContext2D) => void) => sign(g => { g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, 7); g.fill(); g.globalCompositeOperation = "destination-out"; cut(g); });
const letter = (s: string) => round(g => { g.font = "800 15px system-ui, sans-serif"; g.textAlign = "center"; g.fillText(s, S / 2, S / 2 + 5.4); });
const pressed = (s: string) => round(g => { g.font = "800 11px system-ui, sans-serif"; g.textAlign = "center"; g.fillText(s, S / 2, S / 2 + 4); });
const line = (d: string) => round(g => g.stroke(new Path2D(d)));
const bumper = (s: string, tall = 17) => sign(g => { g.beginPath(); g.roundRect(0, (S - tall) / 2, 28, tall, tall > 18 ? [9, 9, 4, 4] : 6); g.fill(); g.globalCompositeOperation = "destination-out"; g.font = "800 13px system-ui, sans-serif"; g.textAlign = "center"; g.fillText(s, 14, S / 2 + 4.700); }, 28);
const cross = (up: boolean) => sign(g => { g.lineWidth = 5; g.globalAlpha = 0.45; g.stroke(new Path2D("M11.5 3.500v16M3.500 11.500h16")); g.globalAlpha = 1; g.stroke(new Path2D(up ? "M11.500 3.500v3" : "M3.500 11.500h3M19.500 11.500h-3")); });

const SIGNS: Record<PadKind, Record<Button, readonly Mark[]>> = {
  xbox: { A: [letter("A")], B: [letter("B")], X: [letter("X")], Y: [letter("Y")], LR: [bumper("LB"), bumper("RB")], LRT: [bumper("LT", 21), bumper("RT", 21)], RS: [pressed("RS")], UD: [cross(true)], SIDE: [cross(false)] },
  playstation: { A: [line("M7.500 7.500l8 8M15.500 7.500l-8 8")], B: [line("M11.500 6.500a5 5 0 1 1 0 10 5 5 0 0 1 0-10")], X: [line("M7.500 7.500h8v8h-8z")], Y: [line("M11.500 6 17 15.500H6z")], LR: [bumper("L1"), bumper("R1")], LRT: [bumper("L2", 21), bumper("R2", 21)], RS: [pressed("R3")], UD: [cross(true)], SIDE: [cross(false)] },
};

function wide(list: readonly Hint[], pad: PadKind, size: number, between: number): number {
  let all = -between;
  for (const q of list) { for (const m of SIGNS[pad][q.button]) all += m.w + 3; all += 3 + widthOf(say(q.words), size, 650) + between; }
  return all;
}

export function drawHints(b: Brush, list: readonly Hint[], pad: PadKind, ink: Ink, W: number, H: number): void {
  const y = H - 29;
  let size = 16, between = 16, all = wide(list, pad, size, between);
  // (long words, in Arabic mostly: closer together, then smaller, so that all of it's on the screen)
  while (all > W - 16 && size > 12) { if (between > 9) between -= 1; else size -= 0.5; all = wide(list, pad, size, between); }
  let x = (W - all) / 2;
  for (let i = 0; i < list.length; i++) {
    // (the first of them first: from the right in Arabic)
    const q = list[rtl() ? list.length - 1 - i : i]!, marks = SIGNS[pad][q.button], said = say(q.words), w = widthOf(said, size, 650);
    if (rtl()) { words(b, said, x, y + 1, size, 650, fade(ink, 0.85)); x += w + 6; }
    for (const m of marks) { b.mark(m, x, y, ink); x += m.w + 3; }
    if (!rtl()) { x += 3; words(b, said, x, y + 1, size, 650, fade(ink, 0.85)); x += w; }
    x += between;
  }
}

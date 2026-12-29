import { fade, type Brush, type Ink, type Pic } from "../screen/brush";
import { FEEL } from "../screen/motion";
import { artInk, artMark, ART, icon as iconMark, POINTS, type ArtName, type IconName } from "./icons";
import { Art, Line, Moving, Node, Picture, Rows, Scroll, Stamp, Text, type Look, type ScrollLook, type TextLook } from "./node";
import { theme, tint, type Tint, type Size } from "./theme";
import { both, lineOf, rtl, say, widthOf, type Words } from "./words";

/**
 * The parts a page is built from. Each is a node (kit/node.ts); each that can be pressed works with a
 * finger, the mouse and the controller without another word. Sizes are points: the screen is 300 across.
 */

// ---- laying out ---------------------------------------------------------------------------------------
type Kid = Node | null | false | undefined;
const real = (k: Kid[]): Node[] => k.filter(Boolean) as Node[];
/** down */
export const col = (look: Look, ...kids: Kid[]): Node => new Line(look, real(kids), true);
/** across (from the right in Arabic) */
export const row = (look: Look, ...kids: Kid[]): Node => new Line(look, real(kids), false);
/** nothing, `h` high (or with `grow`, all the room there is) */
export const gap = (h = 12): Node => new Node({ h });
export const spring = (): Node => new Node({ grow: 1 });
/** a window on something longer than it */
export const scroll = (look: ScrollLook, ...kids: Kid[]): Node => new Scroll(look, real(kids));
/** as many rows as you like, `high` points each; only those near the window are there */
export const rows = (n: number, high: number, build: (i: number) => Node, look: Look = {}): Node => new Rows(look, n, high, build);
/** the same in `across` columns */
export const grid = (n: number, across: number, high: number, build: (i: number) => Node, space = 4): Node =>
  new Rows({ gap: space }, Math.ceil(n / across), high, r => row({ gap: space, align: "fill" }, ...Array.from({ length: across }, (_, c) => { const i = r * across + c; return i < n ? col({ grow: 1 }, build(i)) : new Node({ grow: 1 }); })));

// ---- words and pictures -----------------------------------------------------------------------------------
export const text = (w: Words, look: TextLook = {}): Node => new Text(w, look);
export const title = (w: Words): Node => text(w, { size: "title", weight: 700 });
/** quieter words */
export const note = (w: Words, look: TextLook = {}): Node => text(w, { size: "note", ink: "soft", ...look });
export const icon = (n: IconName, ink: Tint | Ink = "ink", size = 24, look: Look = {}): Node => new Stamp(iconMark(n, size, rtl() && POINTS.has(n)), typeof ink === "number" ? ink : tint(ink), look);
export const picture = (p: Pic, look: Look, ...kids: Kid[]): Node => { const n = new Picture(p, look); for (const k of real(kids)) { k.parent = n; n.kids.push(k); } return n; };
/** the whole of a picture, as large as it fits */
export const wholePicture = (p: Pic, look: Look): Node => new Picture(p, look, true);
/** drawn by your own `paint` with the brush; `live`: every frame, for what moves by itself */
export const art = (look: Look, paint: (b: Brush, w: number, h: number, now: number) => void, live = false): Node => new Art(look, paint, live);

/** an app's icon, `size` across */
export function appIcon(a: ArtName, size: number, look: Look = {}): Node {
  const g = ART[a], ink = tint(artInk(a) as `#${string}`), m = artMark(a, size);
  return new Art({ w: size, h: size, r: -size * 0.24, halo: -size * 0.24, ...look }, b => { b.blend(0, 0, size, size, -size * 0.24, tint(g.ground[0]), tint(g.ground[1]), 0.25, 1); b.mark(m, 0, 0, ink); });
}
/** a round picture of someone: their first letters, in a colour of their own */
const FACES = ["#c4553a", "#2f6db0", "#2f8a5c", "#8a4fc0", "#b87514", "#1f8a8a", "#b8447c", "#5a6474"] as const;
export function face(name: Words, size = 46): Node {
  const s = say(name), letters = s.split(" ").filter(p => !/^(al|ال)$/i.test(p)).slice(0, 2).map(p => p.replace(/^(Al-|ال)/, "")[0] ?? "").join(rtl() ? " " : "");
  let n = 0;
  for (const c of typeof name === "string" ? name : name.en) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return col({ w: size, h: size, r: size / 2, bg: FACES[n % FACES.length]!, align: "center", spread: "center" }, text(letters, { size: size * 0.38, weight: 600, ink: 0xffffffff }));
}
/** a round spot with an icon in it */
export const spot = (n: IconName, ink: Tint | Ink = "accent", size = 42, bg?: Tint | Ink): Node => {
  const c = typeof ink === "number" ? ink : tint(ink);
  return col({ w: size, h: size, r: size / 2, bg: bg ?? fade(c, 0.14), align: "center", spread: "center" }, icon(n, c, size * 0.55));
};
/** a count, on a corner of something */
export const badge = (n: number, look: Look = {}): Node => col({ h: 22, r: 11, bg: 0xe5343fff, pad: [7, 0], align: "center", spread: "center", w: n > 9 ? undefined : 22, ...look, ...(n > 9 ? {} : { pad: 0 }) }, text(n > 99 ? "99+" : String(n), { size: 15, weight: 700, ink: 0xffffffff }));

// ---- to press ------------------------------------------------------------------------------------------------
export interface ButtonLook extends Look { kind?: "main" | "soft" | "plain" | "bad"; icon?: IconName; size?: Size | number }
export function button(w: Words, on: () => void, look: ButtonLook = {}): Node {
  const { kind = "main", icon: i, size = "body", ...rest } = look;
  const ink: Ink = kind === "main" ? theme.on : kind === "bad" ? theme.bad : kind === "plain" ? theme.accent : theme.ink;
  return new Line({ h: 54, r: 17, gap: 9, pad: [18, 0], align: "center", spread: "center", bg: kind === "main" ? "accent" : kind === "plain" ? undefined : "well", on, name: w, ...rest }, real([i && icon(i, ink), text(w, { size, weight: 650, ink, lines: 1 })]), false);
}
/** a round button with only an icon: it needs a name for whoever can't see it */
export const iconButton = (n: IconName, name: Words, on: () => void, look: Look & { ink?: Tint | Ink; icon?: number } = {}): Node => {
  const { ink = "ink", icon: size = 24, ...rest } = look, w = look.w ?? 44;
  return col({ w, h: w, r: w / 2, align: "center", spread: "center", on, name, ...rest }, icon(n, ink, size));
};

// ---- lists -------------------------------------------------------------------------------------------------------
export interface CellLook extends Look { /** at its start: an icon's name, or a node (a face, a picture) */ lead?: IconName | Node; note?: Words; /** at its end: words, or a node (a switch) */ end?: Words | Node; /** an arrow at its end: it leads to another page */ more?: boolean; ink?: Tint | Ink }
/** One line of a list: what it is, a quieter line under it, something at its end. */
export function cell(w: Words, look: CellLook = {}): Node {
  const { lead, note: n, end, more, ink = "ink", ...rest } = look;
  return row({ pad: [14, 10], gap: 13, h: n ? 72 : 58, feel: "shade", name: w, ...rest },
    typeof lead === "string" ? icon(lead, ink) : lead,
    col({ grow: 1, gap: 1 }, text(w, { weight: 600, lines: 1, ink }), n !== undefined && note(n, { lines: 1 })),
    end === undefined ? null : end instanceof Node ? end : text(end, { weight: 600, lines: 1, ink: "soft" }),
    more && icon("next", "faint", 20));
}
/** Lines of a list on one card, a hair between them. */
export function group(...cells: Kid[]): Node {
  const k = real(cells);
  return new Card({ bg: "card", r: 20, clip: false }, k);
}
class Card extends Line {
  constructor(look: Look, kids: Node[]) { super(look, kids, true); kids.forEach((k, i) => { if (kids.length === 1) (k.look as Look).r ??= 20; else if (i === 0 || i === kids.length - 1) (k.look as Look).r ??= 20; }); }
  protected override inside(b: Brush, host: Parameters<Node["draw"]>[1]): void {
    super.inside(b, host);
    for (let i = 1; i < this.kids.length; i++) b.box(16, this.kids[i]!.y - 0.5, this.w - 32, 1, 0, theme.line);
  }
}
/** a card of anything */
export const card = (look: Look, ...kids: Kid[]): Node => col({ bg: "card", r: 20, pad: 16, gap: 8, ...look }, ...kids);

// ---- to set ------------------------------------------------------------------------------------------------------
/** a switch: the whole line is pressed */
export function toggle(w: Words, on: boolean, set: (on: boolean) => void, look: CellLook = {}): Node {
  return cell(w, { ...look, on: () => set(!on), end: new Moving({ w: 54, h: 32 }, on ? 1 : 0, (b, ww, h, v) => {
    b.box(0, 0, ww, h, h / 2, v > 0.5 ? theme.good : theme.faint);
    b.box(0, 0, ww, h, h / 2, fade(theme.faint, 1 - Math.min(1, Math.max(0, v))));
    const x = 3 + (ww - h) * (rtl() ? 1 - v : v);
    b.shadow(x, 4, h - 6, h - 6, h / 2, 4, 0x00000040);
    b.box(x, 3, h - 6, h - 6, h / 2, 0xffffffff);
  }) });
}
/** A bar to drag, 0 … 1; left and right on the controller move it a tenth. */
export class Slider extends Moving {
  constructor(look: Look, readonly v: number, readonly set: (v: number) => void, lead?: IconName) {
    super({ h: 54, r: 17, feel: "none", ...look, nudge: d => { set(Math.max(0, Math.min(1, Math.round((v + d * (rtl() ? -0.1 : 0.1)) * 20) / 20))); return true; } }, v, (b, w, h, x) => {
      b.box(0, 0, w, h, 17, theme.well);
      b.save();
      b.clip(0, 0, w, h, 17);
      b.box(rtl() ? w * (1 - x) : 0, 0, w * x, h, 0, theme.dark ? 0xf5f6f8ff : theme.accent);
      b.restore();
      if (lead) b.mark(iconMark(lead), rtl() ? w - 40 : 16, (h - 24) / 2, x > 0.17 ? (theme.dark ? 0x1a1c20ff : theme.on) : theme.ink);
    }, FEEL.quick);
  }
  /** the finger's at `x` across it */
  at(x: number): void { this.set(Math.max(0, Math.min(1, rtl() ? 1 - x / this.w : x / this.w))); }
}
export const slider = (v: number, set: (v: number) => void, look: Look & { icon?: IconName; name?: Words } = {}): Node => { const { icon: i, ...l } = look; return new Slider(l, v, set, i); };
/** − 2 +: a number changed by steps (left and right on the controller change it too) */
export function stepper(v: number, set: (v: number) => void, o: { min?: number; max?: number; step?: number; show?: (v: number) => string } = {}): Node {
  const { min = 0, max = 99, step = 1, show = String } = o, to = (d: number) => { const n = Math.max(min, Math.min(max, v + d * step)); if (n !== v) set(n); };
  const nudge = (d: -1 | 1) => { to(rtl() ? -d : d); return true; };
  return row({ gap: 6, r: 24, bg: "well", pad: 4 },
    iconButton("minus", both("Less", "أقل"), () => to(-1), { w: 40, bg: "card", off: v <= min }),
    text(show(v), { w: Math.max(38, widthOf(show(v), 19, 700) + 10), side: "center", weight: 700 }),
    iconButton("plus", both("More", "أكثر"), () => to(1), { w: 40, bg: "card", off: v >= max, nudge: v < max ? undefined : nudge }));
}
/** One of a few, side by side (the shoulder buttons change it when it's a page's `tabs`). */
export function tabs(names: readonly Words[], at: number, go: (i: number) => void, look: Look = {}): Node {
  const n = names.length;
  return col({ h: 46, r: 15, bg: "well", ...look },
    new Moving({ at: { top: 0, bottom: 0, start: 0, end: 0 } }, at, (b, w, h, v) => { const s = (w - 8) / n, x = 4 + s * (rtl() ? n - 1 - v : v); b.shadow(x, 6, s, h - 8, 11, 5, 0x0000001c); b.box(x, 4, s, h - 8, 11, theme.dark ? 0x565b66ff : theme.card); }),
    row({ at: { top: 4, bottom: 4, start: 4, end: 4 }, align: "fill" }, ...names.map((w, i) => col({ grow: 1, r: 11, align: "center", spread: "center", on: () => go(i), chosen: i === at, feel: "none", name: w }, text(w, { size: "note", weight: i === at ? 700 : 550, ink: i === at ? "ink" : "soft", lines: 1 })))));
}
/** Ready answers, or filters: small buttons, one after another, as many lines as they need. */
export function chips(names: readonly Words[], pick: (i: number) => void, on = -1): Node {
  // (in lines by their widths, on a page's width)
  const lines: number[][] = [[]];
  let w = 0;
  names.forEach((c, i) => { const cw = widthOf(say(c), 17, 600) + 36; if (w && w + cw > 268) { lines.push([]); w = 0; } w += cw + 8; lines[lines.length - 1]!.push(i); });
  return col({ gap: 8, align: "start" }, ...lines.map(l => row({ gap: 8 }, ...l.map(i => row({ h: 42, r: 21, pad: [18, 0], spread: "center", bg: i === on ? "accent" : "well", on: () => pick(i), name: names[i]! }, text(names[i]!, { size: "note", weight: 600, ink: i === on ? theme.on : "ink" }))))));
}
/** A big number pad. */
export function numberPad(key: (k: string) => void, dot = true): Node {
  const k = (s: string, first = false) => (s ? new Line({ grow: 1, h: 54, r: 17, bg: "card", align: "center", spread: "center", on: () => key(s), name: s === "<" ? both("Delete", "حذف") : s, first, key: `pad-${s}` }, [s === "<" ? icon("rub", "ink", 26) : text(s, { size: 26, weight: 600 })], false) : new Node({ grow: 1 }));
  return new Line({ gap: 8 }, ["123", "456", "789", dot ? ".0<" : " 0<"].map(r => new Ltr({ gap: 8 }, [...r].map(c => k(c.trim(), c === "5")), false)), true);
}
/** numbers run left to right in Arabic too */
export class Ltr extends Line {
  constructor(look: Look, kids: Node[], down = false) { super(look, kids, down); }
  override fit(max: number, fill: boolean, tall?: number): void { super.fit(max, fill, tall); if (rtl()) for (const k of this.kids) k.x = this.w - k.x - k.w; }
}

// ---- how far along -------------------------------------------------------------------------------------------------
export const progress = (v: number, look: Look & { ink?: Tint | Ink } = {}): Node => new Moving({ h: 8, ...look }, Math.max(0, Math.min(1, v)), (b, w, h, x) => { b.box(0, 0, w, h, h / 2, theme.well); if (x > 0.01) b.box(rtl() ? w * (1 - x) : 0, 0, Math.max(h, w * x), h, h / 2, look.ink === undefined ? theme.accent : typeof look.ink === "number" ? look.ink : tint(look.ink)); });
/** a ring filled to `v`, with something in its middle */
export const ring = (v: number, size: number, mid?: Node, ink: Tint | Ink = "accent"): Node => col({ w: size, h: size, align: "center", spread: "center" },
  new Moving({ at: { top: 0, bottom: 0, start: 0, end: 0 } }, Math.max(0, Math.min(1, v)), (b, w, _h, x) => { b.arc(0, 0, w, 9, 0, 6.283, theme.well); b.arc(0, 0, w, 9, 0, 6.283 * x, typeof ink === "number" ? ink : tint(ink)); }), mid);
/** steps on the way: done, now, to come */
export const steps = (names: readonly Words[], at: number): Node => col({ gap: 0 }, ...names.map((w, i) => row({ gap: 12, h: 44 },
  new Art({ w: 26, h: 44 }, (b, _w, h, now) => {
    if (i) b.box(11.5, 0, 3, h / 2 - 11, 0, i <= at ? theme.good : theme.well);
    if (i < names.length - 1) b.box(11.5, h / 2 + 11, 3, h / 2 - 11, 0, i < at ? theme.good : theme.well);
    if (i === at) b.box(3 - 4, h / 2 - 14, 28, 28, 14, fade(theme.accent, 0.16 + 0.1 * Math.sin(now * 3.5)));
    b.box(4, h / 2 - 9, 18, 18, 9, i < at ? theme.good : i === at ? theme.accent : theme.well);
    if (i < at) b.mark(iconMark("check", 14), 6, h / 2 - 7, 0xffffffff);
  }, i === at), text(w, { weight: i === at ? 700 : 500, ink: i <= at ? "ink" : "soft", lines: 1 }))));
/** a pattern like the square codes on cards and tickets (nothing can be read from it) */
export function code(seed: string, size = 150): Node {
  let s = 2166136261;
  for (const c of seed) s = Math.imul(s ^ c.charCodeAt(0), 16777619) >>> 0;
  const n = 21, on: number[] = [], eye = (x: number, y: number) => x < 8 && y < 8 ? [x, y] : x > n - 9 && y < 8 ? [n - 1 - x, y] : x < 8 && y > n - 9 ? [x, n - 1 - y] : null;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const e = eye(x, y);
    s = Math.imul(s ^ (s >>> 13), 1540483477) >>> 0; s = (s ^ (s >>> 15)) >>> 0;
    if (e ? (e[0]! < 7 && e[1]! < 7 && (e[0] === 0 || e[0] === 6 || e[1] === 0 || e[1] === 6 || (e[0]! > 1 && e[0]! < 5 && e[1]! > 1 && e[1]! < 5))) : s & 1) on.push(y * n + x);
  }
  return new Art({ w: size, h: size }, b => { b.box(0, 0, size, size, 14, 0xffffffff); const c = (size - 24) / n; for (const i of on) b.box(12 + (i % n) * c, 12 + Math.floor(i / n) * c, c + 0.15, c + 0.15, 0, 0x12151aff); });
}
/** nothing here yet: an icon and a few words */
export const empty = (i: IconName, w: Words): Node => col({ pad: [30, 70], gap: 14, align: "center" }, icon(i, "faint", 52), text(w, { ink: "soft", side: "center" }));

// ---- to type ----------------------------------------------------------------------------------------------------------
export interface Typing { get: () => string; set: (s: string) => void; done?: () => void; name: Words; numbers?: boolean }
let typist: ((t: Typing) => void) | null = null;
/** (the phone's own: who brings the keyboard up) */
export const setTypist = (f: (t: Typing) => void): void => { typist = f; };
/** A line to type in: pressed, the keyboard comes up. */
export function field(name: Words, get: () => string, set: (s: string) => void, look: Look & { icon?: IconName; done?: () => void; numbers?: boolean } = {}): Node {
  const { icon: i, done, numbers, ...rest } = look, v = get();
  return row({ h: 50, r: 16, bg: "well", pad: [14, 0], gap: 10, feel: "none", name, on: () => typist?.({ get, set, done, name, numbers }), ...rest },
    i && icon(i, "soft", 22), text(v || name, { ink: v ? "ink" : "soft", grow: 1, lines: 1 }));
}
export const search = (get: () => string, set: (s: string) => void, look: Look = {}): Node => field(both("Search", "بحث"), get, set, { icon: "search", ...look });

// ---- a conversation ---------------------------------------------------------------------------------------------------
export interface Say { mine?: boolean; text?: Words; when?: string; who?: Words; /** a place sent: its name; pressed, `on` */ place?: Words; on?: () => void }
/** What's been said, as bubbles (`who`: over it, in a group), the newest at the bottom; a place that's sent is a card to press. */
export function talk(list: readonly Say[]): Node {
  return col({ gap: 8, align: "start" }, ...list.map((s, i) => {
    const bg: Tint = s.mine ? "accent" : "card", ink: Ink = s.mine ? theme.on : theme.ink, next = list[i + 1], last = !next || next.mine !== s.mine;
    const body = s.place !== undefined
      ? col({ w: 196, r: 18, bg: "card", on: s.on, name: s.place, clip: true }, new Art({ h: 84 }, (b, w, h) => {
          b.box(0, 0, w, h, 0, theme.dark ? 0x2a3a34ff : 0xdfeee2ff);
          b.box(0, h * 0.62, w, 9, 0, theme.dark ? 0x454b55ff : 0xffffffff); b.box(w * 0.3, 0, 7, h, 0, theme.dark ? 0x454b55ff : 0xffffffff);
          b.box(w / 2 - 13, h * 0.42 + 16, 26, 7, 3.5, 0x00000030);
          b.mark(iconMark("pin", 40), w / 2 - 20, 6, theme.bad);
        }), row({ pad: [12, 9], gap: 6 }, text(s.place, { grow: 1, size: "note", weight: 650, lines: 2 }), icon("next", "faint", 18)))
      : col({ bg, r: 19, pad: [14, 9] }, text(s.text ?? "", { ink, size: "body" }));
    return row({ w: 268, spread: s.mine ? "end" : "start", pad: [0, 0, last ? 6 : 0, 0] }, new Shrink(s.who !== undefined ? col({ gap: 3, align: "start" }, text(s.who, { size: 16, weight: 650, ink: "soft", pad: [8, 0] }), body) : body, 214));
  }));
}
/** as wide as it needs, `most` at most */
class Shrink extends Node {
  constructor(kid: Node, private readonly most: number) { super({}, [kid]); }
  override fit(max: number): void { const k = this.kids[0]!; k.fit(Math.min(max, this.most), false); k.x = k.y = 0; this.w = k.w; this.h = k.h; }
}

/** a word on a small coloured ground: "New", "Paid" */
export const flag = (w: Words, ink: Tint = "accent"): Node => row({ h: 28, r: 14, pad: [11, 0], bg: fade(tint(ink), 0.15) }, text(w, { size: 16, weight: 700, ink, lines: 1 }));
/** words drawn straight with the brush, for your own `art` */
export function words(b: Brush, s: string, x: number, y: number, size: number, weight: number, ink: Ink, side: "left" | "center" | "right" = "left"): boolean {
  const m = lineOf(s, size, weight);
  return b.mark(m, side === "left" ? x : side === "center" ? x - m.w / 2 : x - m.w, y, ink);
}

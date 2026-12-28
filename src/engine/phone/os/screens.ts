import type { AppCard } from "../kit/app";
import type { Node } from "../kit/node";
import { theme } from "../kit/theme";
import { appIcon, art, badge, col, gap, icon, Ltr, note, row, scroll, slider, spring, text, words } from "../kit/widgets";
import { both, clock, MONTHS, say, speaking, widthOf, type Words } from "../kit/words";
import { GROUPS } from "../apps/index";
import type { PhoneUI } from "../PhoneUI";
import type { HomeItem } from "./arrange";
import { BOTTOM, H, TOP, W } from "./shell";

/** what's been told to the player */
export interface Note { app: string; title: Words; text?: Words; on?: () => void; /** the hour it came */ at: number }
export type { HomeItem };

/** what the system's screens are made with: the phone, and what they do to it */
export interface Parts {
  ui: PhoneUI;
  readonly items: readonly HomeItem[][];
  readonly dock: readonly AppCard[];
  readonly notes: readonly Note[];
  counts: ReadonlyMap<string, number>;
  card: (id: string) => AppCard | undefined;
  all: () => AppCard[];
  openFrom: (id: string, from: Node) => void;
  folder: (it: HomeItem, from: Node) => void;
  search: (from: Node) => void;
  told: (n: Note) => void;
  forget: () => void;
  unlock: () => void;
  key: (k: string) => void;
  typed: () => string;
}

/** an app's icon on the home screen, across, and the glass things stand on */
export const ICON = 62, DOCKED = 58;
const GLASS = 0x0c1b2f47;

const DAYS = [both("Sunday", "الأحد"), both("Monday", "الاثنين"), both("Tuesday", "الثلاثاء"), both("Wednesday", "الأربعاء"), both("Thursday", "الخميس"), both("Friday", "الجمعة"), both("Saturday", "السبت")];
/** the date; `short`: "Fri 25 Dec" (in Arabic it's short as it is) */
export const today = (short = false, d = new Date()): Words => both(`${say2(DAYS[d.getDay()]!, 0).slice(0, short ? 3 : 9)} ${d.getDate()} ${say2(MONTHS[d.getMonth()]!, 0).slice(0, short ? 3 : 9)}`, `${say2(DAYS[d.getDay()]!, 1)} ${d.getDate()} ${say2(MONTHS[d.getMonth()]!, 1)}`);
const say2 = (w: Words, i: 0 | 1): string => (typeof w === "string" ? w : i ? w.ar : w.en);

/** a name on the wallpaper, a soft shade behind it: it reads over whatever's painted there */
const label = (w: Words): Node => col({ align: "fill" },
  art({ h: 21, at: { top: 0, start: 0, end: 0 } }, (b, W) => { const w_ = Math.min(W, widthOf(say(w), 16, 600)); b.shadow((W - w_) / 2 - 1, 5, w_ + 2, 12, 6, 13, 0x0a1a2cc0); }),
  text(w, { size: 16, weight: 600, lines: 1, side: "center", ink: 0xffffffff }));

function appCell(p: Parts, a: AppCard, named = true, first = false, size = ICON): Node {
  const n = p.counts.get(a.id) ?? 0;
  const me: Node = col({ key: `icon-${a.id}`, align: "center", gap: 5, on: () => p.openFrom(a.id, me), name: a.name, halo: 20, first, pad: named ? [0, 2] : 0 },
    appIcon(a.icon, size), named && label(a.name),
    n > 0 && badge(n, { at: { top: -5, end: named ? 6 : -7 } }));
  return me;
}
function folderCell(p: Parts, it: HomeItem): Node {
  const n = it.apps!.reduce((s, a) => s + (p.counts.get(a.id) ?? 0), 0), four = it.apps!.slice(0, 4);
  const mini = (i: number) => (four[i] ? appIcon(four[i]!.icon, 23) : col({ w: 23, h: 23 }));
  const me: Node = col({ key: `folder-${it.folder!}`, align: "center", gap: 5, on: () => p.folder(it, me), name: GROUPS[it.folder!], halo: 20, pad: [0, 2] },
    col({ w: ICON, h: ICON, r: -15, bg: GLASS, pad: 5.5, gap: 5 }, row({ gap: 5 }, mini(0), mini(1)), row({ gap: 5 }, mini(2), mini(3))),
    label(GROUPS[it.folder!]),
    n > 0 && badge(n, { at: { top: -5, end: 6 } }));
  return me;
}

/** the weather, in a line: how hot, and what the sky's doing */
function weather(p: Parts): Node {
  const { c, icon: i, words: w } = p.ui.weather();
  return row({ h: 74, r: 22, bg: 0x0c1b2f8c, pad: [18, 0], gap: 12 },
    icon(i, 0xffffffff, 36), col({ grow: 1 }, text(w, { weight: 650, ink: 0xffffffff, lines: 1 }), text(today(true, p.ui.day()), { size: 16, ink: 0xffffffe0, lines: 1 })), text(`${c}°`, { size: "large", weight: 600, ink: 0xffffffff }));
}

export function homeView(p: Parts): Node {
  const pages = p.items.map((items, i) => {
    const cells = items.map((it, j) => (it.app ? appCell(p, it.app, true, i === 0 && j === 0) : folderCell(p, it)));
    const lines: Node[] = [];
    for (let r = 0; r < cells.length; r += 3) lines.push(row({ align: "start" }, ...[0, 1, 2].map(c => (cells[r + c] ? col({ grow: 1, align: "fill" }, cells[r + c]) : col({ grow: 1 })))));
    return col({ key: `page-${i}`, pad: [12, 8], gap: 14 }, i === 0 && col({ pad: [4, 4, 6, 4] }, weather(p)), ...lines);
  });
  const find: Node = row({ key: "search", h: 38, r: 19, bg: 0x0c1b2f9c, pad: [16, 0], gap: 8, spread: "center", on: () => p.search(find), name: both("Search", "بحث") }, icon("search", 0xffffffff, 18), text(both("Search", "بحث"), { size: 16, weight: 600, ink: 0xffffffff }));
  return col({ h: H }, gap(TOP),
    scroll({ key: "pages", sideways: true, pages: true, grow: 1 }, ...pages),
    row({ spread: "center", gap: 14, h: 46 }, find, pages.length > 1 && p.ui.dots(pages.length)),
    row({ pad: [14, 12], h: DOCKED + 24, r: 30, bg: 0xffffff3d, spread: p.dock.length > 3 ? "between" : "center", gap: p.dock.length > 3 ? 0 : 22, at: { bottom: BOTTOM + 2, start: 8, end: 8 } }, ...p.dock.map(a => appCell(p, a, false, !p.items.length, DOCKED))),
    gap(DOCKED + 28 + BOTTOM));
}

export function folderView(p: Parts, it: HomeItem): Node {
  const cells = it.apps!.map((a, i) => appCell(p, a, true, i === 0)), lines: Node[] = [];
  for (let r = 0; r < cells.length; r += 3) lines.push(row({ align: "start" }, ...[0, 1, 2].map(c => (cells[r + c] ? col({ grow: 1, align: "fill" }, cells[r + c]) : col({ grow: 1 })))));
  return col({ h: H, spread: "center", pad: [14, 0], gap: 18 }, text(GROUPS[it.folder!], { size: "title", weight: 700, side: "center", ink: 0xffffffff }), col({ r: 34, bg: GLASS, pad: [8, 18], gap: 16 }, ...lines));
}

export function searchView(p: Parts, _again: () => void): Node {
  const q = p.ui.asked.trim().toLowerCase(), hit = (a: AppCard) => !q || (typeof a.name === "string" ? a.name : `${a.name.en} ${a.name.ar}`).toLowerCase().includes(q) || say(GROUPS[a.group]).toLowerCase().includes(q);
  const found = p.all().filter(hit).sort((a, b) => (say(a.name) < say(b.name) ? -1 : 1));
  return col({ h: H, pad: [14, 0] }, gap(TOP + 4),
    row({ h: 50, r: 17, bg: GLASS, pad: [14, 0], gap: 10, on: () => p.ui.askSearch(), key: "search-field", name: both("Search", "بحث"), feel: "none" }, icon("search", 0xffffffff, 22), text(p.ui.asked || both("Search", "بحث"), { grow: 1, lines: 1, ink: p.ui.asked ? 0xffffffff : 0xffffffb0 })),
    gap(10),
    scroll({ grow: 1, key: "found", pad: [0, 0, BOTTOM + 260, 0] }, ...found.map((a, i) => {
      const me: Node = row({ key: `found-${a.id}`, h: 64, r: 18, pad: [10, 0], gap: 14, feel: "shade", first: i === 0, name: a.name, on: () => p.openFrom(a.id, me) }, appIcon(a.icon, 44), text(a.name, { weight: 600, grow: 1, lines: 1, ink: 0xffffffff }));
      return me;
    }), !found.length && text(both("Nothing found", "لا نتائج"), { side: "center", pad: [0, 30], ink: 0xffffffd0 })));
}

const noteCard = (p: Parts, n: Note, i: number, glass: boolean): Node => {
  const a = p.card(n.app);
  return row({ key: `note-${i}`, h: n.text === undefined ? 62 : 76, r: 21, bg: glass ? 0x14181fb0 : "card", pad: [13, 0], gap: 12, on: () => p.told(n), name: n.title, feel: "sink" },
    a && appIcon(a.icon, 40),
    col({ grow: 1, gap: 1 }, text(n.title, { weight: 700, lines: 1, size: 18, ink: glass ? 0xffffffff : "ink" }), n.text !== undefined && text(n.text, { size: "note", lines: 1, ink: glass ? 0xffffffd8 : "soft" })));
};

export function lockView(p: Parts): Node {
  const { c, icon: i } = p.ui.weather(), n = p.notes.slice(0, 2);
  return col({ h: H, align: "center" }, gap(58),
    icon("lock", 0xffffffff, 22), gap(12),
    text(today(false, p.ui.day()), { size: 20, weight: 600, ink: 0xffffffff }),
    text(clock(p.ui.hour(), false), { size: 88, weight: 650, ink: 0xffffffff }),
    row({ gap: 7 }, icon(i, 0xffffffff, 24), text(`${c}°`, { size: 20, weight: 600, ink: 0xffffffff })),
    gap(18), n.length > 0 && col({ w: W - 24, gap: 9 }, ...n.map((q, k) => noteCard(p, q, k, true))),
    spring(),
    p.notes.length > 2 && text(both(`${p.notes.length - 2} more`, `${p.notes.length - 2} أخرى`), { size: "note", weight: 600, ink: 0xffffffe0 }), gap(8),
    text(p.ui.byTouch ? both("Swipe up to open", "اسحب للأعلى للفتح") : both("Press to open", "اضغط للفتح"), { size: "note", weight: 600, ink: 0xffffffe0 }), gap(BOTTOM + 10));
}

export function shadeView(p: Parts): Node {
  const s = p.ui.settings, dark = p.ui.dark;
  const tile = (key: string, i: Parameters<typeof icon>[0], name: Words, on: boolean, set: () => void, first = false): Node =>
    row({ key, grow: 1, h: 66, r: 22, pad: [14, 0], gap: 10, bg: on ? "accent" : "card", on: () => { set(); p.ui.renew(); }, name, first }, icon(i, on ? theme.on : "ink", 26), text(name, { size: "note", weight: 650, lines: 1, ink: on ? theme.on : "ink", grow: 1 }));
  const v = s.volume, b = s.get("bright") ?? p.ui.around;
  return col({ h: H }, scroll({ grow: 1, key: "shade", pad: [TOP + 8, 14, BOTTOM + 14, 14], gap: 10 },
    row({ gap: 10 }, tile("sound", s.sound ? "volume" : "mute", both("Sound", "الصوت"), s.sound, () => { s.sound = !s.sound; }, true), tile("dark", "moon", both("Dark", "داكن"), dark, () => s.set("look", dark ? "light" : "dark"))),
    row({ gap: 10 }, tile("buzz", "phone", both("Vibrate", "الاهتزاز"), s.buzz, () => { s.buzz = !s.buzz; }), tile("tongue", "globe", speaking() === "ar" ? "English" : "العربية", false, () => s.set("tongue", speaking() === "ar" ? "en" : "ar"))),
    slider(b, x => { s.set("bright", x); p.ui.shadeAgain(); }, { icon: "sun", key: "bright", name: both("Brightness", "السطوع"), h: 56 }),
    slider(v, x => { s.volume = x; p.ui.shadeAgain(); }, { icon: "volume", key: "volume", name: both("Volume", "مستوى الصوت"), h: 56 }),
    row({ pad: [6, 6, 0, 8], spread: "between" }, text(both("Notifications", "الإشعارات"), { weight: 700, size: 20 }), p.notes.length > 0 && row({ on: p.forget, key: "clear", h: 36, r: 18, pad: [14, 0], bg: "card", name: both("Clear", "مسح") }, text(both("Clear", "مسح"), { size: "note", weight: 650 }))),
    ...(p.notes.length ? p.notes.map((n, i) => noteCard(p, n, i, false)) : [note(both("Nothing new", "لا جديد"), { pad: [6, 4] })])));
}

const KEYS = {
  en: ["qwertyuiop", "asdfghjkl", "zxcvbnm"], ar: ["ضصثقفغعهخحج", "شسيبلاتنمكط", "ئءؤرىةوزظدذ"], numbers: ["1234567890", "-/:;()&@\"", ".,?!'+"],
};
/** the phone's own keyboard: for the mouse and the controller (a touch screen brings up its own) */
export function keyboardView(p: Parts): Node {
  const ink = theme.ink, k = p.ui.keyboard, set = k.numbers ? KEYS.numbers : k.ar ? KEYS.ar : KEYS.en, sp = 4, one = (W - 10 - sp * 10) / (k.ar && !k.numbers ? 11 : 10);
  // (the letter's put in the middle, not fitted in: some of the Arabic ones are a little wider than their key)
  const key = (s: string, first = false): Node => col({ key: `key-${s}`, w: one, h: 44, r: 8, bg: "card", align: "center", spread: "center", on: () => p.key(s), name: s, first }, art({ w: one, h: 44 }, (b, w, h) => words(b, k.shift && !k.ar ? s.toUpperCase() : s, w / 2, (h - 27) / 2, k.ar ? 20 : 21, 550, ink, "center")));
  const big = (id: string, w: number | undefined, inside: Node, name: Words, on = false): Node => col({ key: `key-${id}`, w, grow: w ? undefined : 1, h: 44, r: 8, bg: on ? "accent" : "well", align: "center", spread: "center", on: () => p.key(id), name }, inside);
  const said = p.typed();
  return col({ bg: "page", pad: [8, 5, BOTTOM + 5, 5], gap: 7 },
    row({ gap: 8, pad: [5, 0] }, text(said || " ", { grow: 1, lines: 1, size: 20, weight: 600 }), row({ key: "key-done", h: 38, r: 19, pad: [16, 0], bg: "accent", on: () => p.key("done"), name: both("Done", "تم") }, text(both("Done", "تم"), { size: "note", weight: 700, ink: theme.on }))),
    ...set.map((l, i) => new Ltr({ gap: sp, spread: "center" }, [
      ...(i === 2 && !k.ar && !k.numbers ? [big("shift", 40, icon("shift", k.shift ? theme.on : "ink", 22), both("Capitals", "أحرف كبيرة"), k.shift)] : []),
      ...[...l].map((c, j) => key(c, i === 1 && j === 4)),
      ...(i === 2 && !k.ar ? [big("rub", 40, icon("rub", "ink", 22), both("Delete", "حذف"))] : []),
    ], false)),
    new Ltr({ gap: sp }, [
      big("123", 48, text(k.numbers ? (k.ar ? "أبج" : "abc") : "123", { size: "note", weight: 650 }), both("Numbers", "أرقام")), big("lang", 48, icon("globe", "ink", 22), both("English / Arabic", "عربي / إنجليزي")),
      col({ key: "key-space", grow: 1, h: 44, r: 8, bg: "card", on: () => p.key(" "), name: both("Space", "مسافة") }),
      ...(k.ar && !k.numbers ? [big("rub", 56, icon("rub", "ink", 22), both("Delete", "حذف"))] : []),
    ], false));
}

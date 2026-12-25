import type { Services } from "../../../game/services/index";
import { DAY } from "../../../game/services/clock";
import { distanceText } from "../../../game/services/text";
import { WEEKDAYS } from "../../../game/services/weather";
import { both, button, clock, col, empty, gap, icon, note, row, text, type App, type AppCode, type Node, type Page, type PageDef, type Words } from "../kit/index";

/**
 * What the apps that show the services (game/services) have in common: the moment before the game has
 * them there, what's said when something can't be done, going to a place, and when a thing was.
 */
export type { Services };

/** An app of the services': its first page, or a quiet one that gives way to it by itself the moment they're there. */
export const withServices = (f: (app: App, s: Services) => PageDef): AppCode => app => {
  if (app.has("services")) return f(app, app.use<Services>("services"));
  return {
    title: app.card.name,
    build: () => empty("clock", both("One moment", "لحظة")),
    shown: p => looking(p, 0.3, () => { if (app.has("services")) app.open(app.card.id, app.given ?? null); }),
  };
};

/** Something looked at every `secs` while this page is on the screen (asked for once, however often it's come back to). */
const watched = new WeakSet<Page>();
export function looking(page: Page, secs: number, run: () => void): void { if (!watched.has(page)) { watched.add(page); page.every(secs, run); } }

/** What it was opened with, once (a chat, an order): then it's as if opened by itself. */
export function givenOnce(app: App): () => string | null {
  let g = typeof app.given === "string" && app.given ? app.given : null;
  return () => { const was = g; g = null; return was; };
}

/** It couldn't be done: what's wrong, and one button, which does what helps. */
export function sorry(page: Page, no: Words, help?: { label: Words; on: () => void }): void {
  page.sheet({ build: (_s, close) => col({ gap: 14, align: "fill" },
    row({ gap: 12, pad: [2, 4] }, icon("close", "bad", 28), text(no, { weight: 650, size: 20, grow: 1 })),
    help && button(help.label, () => { close(); help.on(); }, { first: true }), button(both("OK", "تمام"), close, { kind: help ? "soft" : "main", first: !help })) });
}
/** Do it: true, or false and it's said why not (without the money for it, the bank's a press away). */
export function did(app: App, page: Page, no: Words | null, help?: { label: Words; on: () => void }): boolean {
  if (no === null) return true;
  const short = typeof no !== "string" && no.en.startsWith("Not enough");
  sorry(page, no, help ?? (short ? { label: both("Open the bank", "افتح البنك"), on: () => app.open("money") } : undefined));
  return false;
}

/** Go there: it's marked on the map, and the way's in the maps. */
export function goThere(app: App, page: Page, name: Words, far: Words | null, mark: () => void): void {
  page.sheet({ title: name, build: (_s, close) => col({ gap: 12 }, far !== null && note(far, { size: "body", pad: [2, 0] }), gap(2),
    button(both("Go there", "روح هناك"), () => { mark(); close(); done(app, page, name); }, { first: true, icon: "pin" }), button(both("Not now", "مو الحين"), close, { kind: "soft" })) });
}
/** It's on the map now. */
export function done(app: App, page: Page, name: Words): void {
  page.sheet({ build: (_s, close) => col({ gap: 14 },
    row({ gap: 12, pad: [2, 4] }, icon("check", "good", 28), col({ grow: 1, gap: 2 }, text(both("Marked on your map", "تحدد على خريطتك"), { weight: 650, size: 20 }), note(name, { lines: 2 }))),
    button(both("OK", "تمام"), close, { first: true }), button(both("Open the map", "افتح الخريطة"), () => { close(); app.open("maps"); }, { kind: "soft" })) });
}
/** How far off a place is, by the streets. */
export const farText = (s: Services, at: { x: number; z: number }): Words => distanceText(s.roads.far(s.world.you(), at, s.clock.hour).metres);

/** When a thing was, or will be: "3:05 pm" today, else its day (`now`, `at`: the services' game minutes) */
export function when(at: number, now: number): Words {
  const d = Math.floor(at / DAY) - Math.floor(now / DAY);
  return d === 0 ? clock((at % DAY) / 60) : d === -1 ? both("Yesterday", "أمس") : d === 1 ? both("Tomorrow", "باجر") : WEEKDAYS[((Math.floor(at / DAY) % 7) + 7) % 7]!;
}
/** the same, with its hour whatever the day */
export function dayAnd(at: number, now: number): Words { const h = clock((at % DAY) / 60), d = when(at, now); return typeof d === "string" ? d : both(`${d.en} ${h}`, `${d.ar} ${h}`); }

/** a small line of a label and what it is */
export const fact = (label: Words, value: Words): Node => row({ spread: "between", gap: 14, pad: [0, 5] }, note(label), text(value, { weight: 650, lines: 2, side: "end", grow: 1 }));
/** a heading over part of a page */
export const heading = (w: Words): Node => text(w, { size: 20, weight: 700, pad: [6, 6, 0, 2] });

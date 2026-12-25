import type { Services } from "../../../../game/services/index";
import { DAY } from "../../../../game/services/clock";
import { distanceText, type Text } from "../../../../game/services/text";
import { WEEKDAYS } from "../../../../game/services/weather";
import { withServices } from "./ready";
import { wont } from "./say";
import { both, button, clock, col, gap, icon, note, row, text, type App, type AppCode, type Look, type Node, type Page, type PageDef, type Words } from "../../kit/index";

/**
 * What the apps that show the services (game/services) have in common: what's said when something
 * can't be done, going to a place, and when a thing was.
 */
export type { Services };

/** An app of the services': its code, given them once they're there (ready.ts: "one moment" till then). */
export const serviceApp = (f: (app: App, s: Services) => PageDef): AppCode => app => withServices(app, s => f(app, s));

/** Something looked at every `secs` while this page is on the screen (asked for once, however often it's come back to). */
const watched = new WeakSet<Page>();
export function looking(page: Page, secs: number, run: () => void): void { if (!watched.has(page)) { watched.add(page); page.every(secs, run); } }

/** What it was opened with, once (a chat, an order): then it's as if opened by itself. */
export function givenOnce(app: App): () => string | null {
  let g = typeof app.given === "string" && app.given ? app.given : null;
  return () => { const was = g; g = null; return was; };
}

/** Do it: true, or false and it's said why not (`help`: a button that does what would help; without the money for it, say.ts has the bank's). */
export function did(page: Page, no: Text | null, help?: { label: Words; on: () => void }): boolean {
  if (no === null) return true;
  if (!help) { wont(page, no); return false; }
  page.sheet({ title: no, build: (_s, close) => col({ gap: 12 }, gap(2), button(help.label, () => { close(); help.on(); }, { first: true }), button(both("OK", "حسناً"), close, { kind: "soft" })) });
  return false;
}

/** Go there: it's marked on the map, and the way's in the maps. */
export function goThere(app: App, page: Page, name: Words, far: Words | null, mark: () => void): void {
  page.sheet({ title: name, build: (_s, close) => col({ gap: 12 }, far !== null && note(far, { size: "body", pad: [2, 0] }), gap(2),
    button(both("Go there", "اذهب إلى هناك"), () => { mark(); close(); done(app, page, name); }, { first: true, icon: "pin" }), button(both("Not now", "ليس الآن"), close, { kind: "soft" })) });
}
/** It's on the map now. */
export function done(app: App, page: Page, name: Words): void {
  page.sheet({ build: (_s, close) => col({ gap: 14 },
    row({ gap: 12, pad: [2, 4] }, icon("check", "good", 28), col({ grow: 1, gap: 2 }, text(both("Marked on your map", "حُدّد على خريطتك"), { weight: 650, size: 20 }), note(name, { lines: 2 }))),
    button(both("OK", "حسناً"), close, { first: true }), button(both("Open the map", "افتح الخريطة"), () => { close(); app.open("maps"); }, { kind: "soft" })) });
}
/** How far off a place is, by the streets. */
export const farText = (s: Services, at: { x: number; z: number }): Words => distanceText(s.roads.far(s.world.you(), at, s.clock.hour).metres);

/** "12 km away" */
export function away(s: Services, at: { x: number; z: number }): Words { const f = farText(s, at); return typeof f === "string" ? f : both(`${f.en} away`, `يبعد ${f.ar}`); }

/** When a thing was, or will be: "3:05 pm" today, else its day (`now`, `at`: the services' game minutes) */
export function when(at: number, now: number): Words {
  const d = Math.floor(at / DAY) - Math.floor(now / DAY);
  return d === 0 ? clock((at % DAY) / 60) : d === -1 ? both("Yesterday", "أمس") : d === 1 ? both("Tomorrow", "غداً") : WEEKDAYS[((Math.floor(at / DAY) % 7) + 7) % 7]!;
}
/** the same, with its hour whatever the day */
export function dayAnd(at: number, now: number): Words { const h = clock((at % DAY) / 60), d = when(at, now); return typeof d === "string" ? d : both(`${d.en} ${h}`, `${d.ar} ${h}`); }

/** A line of a list with room for all of it: what and something small beside it; under them, along the whole line, a quieter one (`lines` of it). A long name goes on to a second line. */
export const line2 = (lead: Node, w: Words, end: Node | null, under: Words, last: Node | false, look: Look, lines = 2): Node => row({ name: w, pad: [13, 13], gap: 11, feel: "shade", ...look }, lead,
  col({ grow: 1, gap: 2 }, row({ gap: 8 }, text(w, { weight: 650, lines: 2, grow: 1 }), end), row({ gap: 8 }, note(under, { lines, grow: 1 }), last)));
/** a small line of a label and what it is */
export const fact = (label: Words, value: Words): Node => row({ spread: "between", gap: 14, pad: [0, 5] }, note(label), text(value, { weight: 650, lines: 2, side: "end", grow: 1 }));
/** a heading over part of a page */
export const heading = (w: Words): Node => text(w, { size: 20, weight: 700, pad: [6, 6, 0, 2] });

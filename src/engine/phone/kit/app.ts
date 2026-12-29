import type { ArtName } from "./icons";
import type { Node } from "./node";
import type { View } from "./view";
import type { Words } from "./words";

/**
 * What an app is. Two files in a folder of its own under `apps/`, and nothing else anywhere:
 *
 *  - `card.ts`: what the home screen needs to show it (its name, icon, colour). Loaded with the phone.
 *  - `app.ts`: its pages. Loaded when it's first opened.
 */
export type Group = "food" | "transport" | "money" | "maps" | "social" | "tools";
export interface AppCard {
  id: string;
  name: Words;
  icon: ArtName;
  group: Group;
  /** the app's one colour, "#rrggbb": its main button, its links, what's chosen */
  accent: string;
  /** its place on the first page, or in the dock at the bottom (1 is first); without one it's filed in its group's folder once there are more than fit */
  home?: number;
  dock?: number;
}
export const card = (c: AppCard): AppCard => c;

/** One screen of an app. One thing to do on each, three deep at most. */
export interface PageDef {
  /** the large words at its top */
  title?: Words | (() => Words);
  /** what's on it: asked again after `page.refresh()` */
  build: (page: Page) => Node;
  /** the one main thing to do, a button always there at the bottom. Never what undoes the thing just done (that's `also`, and asks first): A pressed twice mustn't throw it away */
  action?: (page: Page) => { label: Words; on: () => void; off?: boolean; bad?: boolean } | null;
  /** the controller's highlight starts on the main button, not on the first thing there is */
  go?: boolean;
  /** a second thing to do, a quieter button beside the main one, X on the controller: only where it's truly wanted */
  also?: (page: Page) => { label: Words; on: () => void } | null;
  /** what it shows the state of: anything whose `version` grows as it changes. The page is built again by itself when one does, while it's in front */
  watch?: (page: Page) => readonly { readonly version: number }[];
  /** tabs under the title: the shoulder buttons change them */
  tabs?: (page: Page) => { names: readonly Words[]; at: number; go: (i: number) => void };
  /** the page lays itself out to fill the screen under the title, instead of scrolling */
  fixed?: boolean;
  /** the whole screen is the page's own: no title, nothing kept clear (a camera, a map) */
  bare?: boolean;
  /** always in the night's colours */
  dark?: boolean;
  /** go back: true if the page did it itself (closed something of its own) */
  back?: (page: Page) => boolean;
  /** come to the front, gone from it */
  shown?: (page: Page) => void;
  hidden?: (page: Page) => void;
  /** what it's of, if things are told of it (a chat): news of that isn't also shown over it */
  about?: string;
  /** the triggers, − and + : (a map on the page is zoomed by itself) */
  zoom?: (by: number) => void;
}

export interface Page extends View {
  readonly app: App;
  /** another page over this one */
  push(p: PageDef): void;
  /** back to the one before (the app's first page: home) */
  pop(): void;
  /** back to the app's first page */
  first(): void;
  /** a sheet up from the bottom, over this page; returns what closes it */
  sheet(p: SheetDef): () => void;
  /** a question in a sheet: `yes` does it. `bad`: it undoes or gives up something, so the highlight starts on "No" */
  ask(q: { title: Words; note?: Words; yes: Words; on: () => void; bad?: boolean }): void;
}
export interface SheetDef { title?: Words; build: (sheet: View, close: () => void) => Node }

export interface App {
  readonly card: AppCard;
  /** something the game gives the phone, by its name (`phone.ui.give(name, it)`) */
  use<T>(name: string): T;
  has(name: string): boolean;
  /** tell the player: a banner now, a line on the lock screen, a count on the app's icon */
  notify(n: { title: Words; text?: Words; on?: () => void }): void;
  /** the count on its icon, yourself */
  badge(n: number): void;
  /** kept on this device between visits, the app's own */
  save(key: string, value: unknown): void;
  load<T>(key: string, or: T): T;
  /** open another app (a place in the maps, a call) */
  open(id: string, with_?: unknown): void;
  /** the phone's put away: back to the street, this page kept as it is */
  away(): void;
  /** what it was opened with */
  readonly given: unknown;
}
/** An app's code: called once when it's first opened, for its first page. */
export type AppCode = (app: App) => PageDef;
export const app = (f: AppCode): AppCode => f;

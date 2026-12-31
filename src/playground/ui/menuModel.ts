import { desktop } from "./desktop";
import type { Device } from "../../engine/core/Input";
import type { Viewpoint } from "../photo/viewpoints";
import { another, GROUPS, type Mirror } from "../wardrobe/mirror";
import { surprise } from "../wardrobe/surprise";
import type { Online } from "../online";
import { CONTROL_TABS, CONTROLS, type ControlGroup } from "./controls";
import { stepRow, type Page, type PickRow, type Row } from "./settingsModel";

/**
 * The game's menu as tabs, each with the entries of its left column, and what each of those has beside
 * it: rows, a page of controls, a map, a text. And where you are in it (MenuPlace). None of its
 * elements here: settingsMenu.ts draws it, the tests drive it.
 */

/** a spot shown on the menu's map: where, which way it looks, and whether that's you or a view */
export interface MapSpot { x: number; z: number; heading: number; view: boolean }

export interface MenuMap {
  /** the map screen itself */
  open: () => void;
  /** up over the map, to fly */
  fly: () => void;
  you: () => { x: number; z: number; heading: number };
  /** where you're going, and how far it is along a straight line, m */
  going: () => { name: string; far: number } | null;
  clear: () => void;
  /** draw the country round a spot into a canvas (its size set already), `dpr` its pixels to one of the page's; a world without: its keys are shown instead */
  picture?: (c: HTMLCanvasElement, at: MapSpot, dpr: number) => void;
}

export interface MenuHooks {
  viewpoints: readonly Viewpoint[];
  visit: (v: Viewpoint) => void;
  photo: () => void;
  resume: () => void;
  settings: MenuSettings;
  /** the world's map (none: no such tab) */
  map?: MenuMap | null;
  /** where the wardrobe says what's to be seen of you (none: its rows, without you beside them) */
  mirror?: Mirror | null;
  /** the air base's launches (none: no such tab) */
  launches?: readonly Entry[];
  /** your account, for playing online (none: no such tab) */
  online?: Online | null;
  /** the area you're in, by name ("" for none) */
  area?: () => string;
}

export interface MenuSettings {
  pages: readonly Page[];
  /** a page's rows, or all of them, back as the game has them */
  reset: (page?: string) => void;
  /** something chosen waits for the next start, and the way to have it now */
  waiting: () => boolean;
  restart: () => void;
  /** the hour, and the weather, for the corner of the menu */
  about: () => readonly [hour: string, weather: string];
  /** told of whatever changes a row by itself */
  onChange: (f: () => void) => void;
}

export type TabId = "map" | "online" | "wardrobe" | "viewpoints" | "launch" | "photo" | "settings" | "controls" | "credits" | "quit";

/** what an entry has beside it, when it isn't rows */
export type Show =
  | { kind: "map"; at: () => MapSpot }
  | { kind: "keys"; device: Device; groups: readonly ControlGroup[] }
  | { kind: "text"; fill: (at: HTMLElement) => void };

/** one box of the left column */
export interface Entry {
  id: string;
  title: string;
  /** what it is, or does: said while it's picked */
  about?: string | (() => string);
  /** choosing it does this (an entry without goes to the rows beside it) */
  act?: () => void;
  hidden?: () => boolean;
  rows?: readonly Row[];
  show?: Show;
}
export interface Tab { id: TabId; title: string; entries: readonly Entry[]; /** what's shown takes the description's room too */ wide?: boolean }

const PAGE_ABOUT: Record<string, string> = {
  graphics: "How fine the picture is, all at once or each part of it by itself.",
  display: "The screen: how bright, how wide a view, how it's filled.",
  sound: "What you hear, and how loud.",
  controls: "How the mouse, the sticks and your fingers steer the view and the wheel.",
  gameplay: "What the game shows you as you play.",
  world: "The hour, the length of a day, the weather.",
  access: "What makes the game easier on the eyes and the stomach.",
};

/** seconds "Reset everything" waits for its second press */
const SURE = 4;

export interface TabsNeed {
  /** shut the menu, then do something */
  leave: (then: () => void) => void;
  device: () => Device;
  /** the credits' parts, once they've come */
  credits: readonly Entry[];
}

/** The menu's tabs, from what the game has. */
export function buildTabs(h: MenuHooks, n: TabsNeed): Tab[] {
  const out: Tab[] = [], { map, settings: s } = h;
  const keys = (title: string): Show | undefined => { const device = n.device(), groups = CONTROLS[device].filter(g => g.title === title); return groups.length ? { kind: "keys", device, groups } : undefined; };
  /** (whose keys they are is asked whenever it's drawn: a controller may have been picked up since) */
  const keysNow = (e: Omit<Entry, "show">, title: string): Entry => ({ ...e, get show() { return keys(title); } });
  if (map) {
    const beside = (e: Entry, title: string): Entry => (map.picture ? { ...e, show: { kind: "map", at: () => ({ ...map.you(), view: false }) } } : keysNow(e, title));
    const going = () => { const g = map.going(); return g ? `You're on your way to ${g.name}, ${distance(g.far)} from here.` : ""; };
    out.push({ id: "map", title: "Map", entries: [
      beside({ id: "map.open", title: "Open the map", about: () => `The whole country: pick a place to find the way there, or to go at once. ${going()}`.trim(), act: () => n.leave(map.open) }, "Map"),
      beside({ id: "map.fly", title: "Fly over the map", about: "Leave the ground and fly wherever you like. Land, and that's where you stand.", act: () => n.leave(map.fly) }, "Flying"),
      beside({ id: "map.clear", title: "Clear destination", about: () => `${going()} This puts that aside.`, hidden: () => !map.going(), act: map.clear }, "Map"),
    ] });
  }
  if (h.online) out.push({ id: "online", title: "Profile", entries: h.online.entries.map(e => (e.id === "online.chat" ? { ...e, act: () => n.leave(e.act!) } : e)) });
  const wardrobe = wardrobeEntries(s);
  if (wardrobe.length) out.push({ id: "wardrobe", title: "Wardrobe", entries: wardrobe });
  if (h.viewpoints.length) out.push({ id: "viewpoints", title: "Viewpoints", entries: h.viewpoints.map((v): Entry => ({
    id: `view.${v.id}`, title: v.name, about: `${v.place}. Goes there, the camera set up for the view.`, act: () => n.leave(() => h.visit(v)),
    ...(map?.picture ? { show: { kind: "map", at: () => ({ x: v.eye[0], z: v.eye[2], heading: Math.atan2(v.look[0] - v.eye[0], v.look[2] - v.eye[2]), view: true }) } as const } : {}),
  })) });
  if (h.launches?.length) out.push({ id: "launch", title: "Military", entries: h.launches.map(e => (e.act ? { ...e, act: () => n.leave(e.act!) } : e)) });
  out.push({ id: "photo", title: "Photo mode", entries: [keysNow({ id: "photo.start", title: "Take a photo", about: "The game stands still, and the camera comes off to look for the picture: the zoom, the hour and the look of it are yours.", act: () => n.leave(h.photo) }, "Photo mode")] });
  out.push({ id: "settings", title: "Settings", entries: settingsEntries(s) });
  out.push({ id: "controls", title: "Controls", wide: true, entries: CONTROL_TABS.map(t => ({ id: `controls.${t.id}`, title: t.title, show: { kind: "keys", device: t.id, groups: CONTROLS[t.id] } })) });
  out.push({ id: "credits", title: "Credits", wide: true, entries: n.credits });
  const program = desktop(); if (program) out.push({ id: "quit", title: "Quit", entries: [{ id: "quit.game", title: "Quit game", about: "Close Nation 965. Your settings and your account are kept.", act: () => program.quit() }] });
  return out;
}

/** The wardrobe: its rows a few at a time, and an outfit picked for you. */
function wardrobeEntries(s: MenuSettings): Entry[] {
  const page = s.pages.find(p => p.id === "wardrobe");
  if (!page) return [];
  const named = new Set(GROUPS.flatMap(g => g.rows)), rows = page.rows.filter(pickable);
  const of = (ids: readonly string[], first: boolean) => [...ids.flatMap(id => rows.filter(r => r.id === id)), ...(first ? rows.filter(r => !named.has(r.id)) : [])];
  const groups = GROUPS.map((g, i) => ({ g, rows: of(g.rows, i === 0) })).filter(x => x.rows.length);
  return [
    ...groups.map(({ g, rows: has }): Entry => ({ id: `wardrobe.${g.id}`, title: g.title, about: g.about, rows: has, hidden: () => has.every(r => r.hidden?.() ?? false) })),
    { id: "wardrobe.surprise", title: "Surprise me", about: "Picks an outfit for you. Again, and it's another.", act: () => {
      const mine = groups.filter(x => x.g.id !== "face").flatMap(x => x.rows).filter(r => r.kind === "choice"), now = () => mine.map(r => (r.hidden?.() || r.id === "you.shoes" ? "" : r.get())).join("|"), was = now();
      const wears = mine.find(r => r.id === "you.wears"), others = (wears?.choices() ?? []).map(c => c.value).filter(v => v !== "dishdasha");
      // (the face stays yours. One row after the other, the headdress before what's on it: what a row offers can hang on the one before)
      for (let i = 0; i < 12 && (i === 0 || now() === was); i++) {
        const out = surprise(others) as Record<string, string | undefined>;
        for (const r of mine) {
          if (r.hidden?.()) continue;
          const of = r.choices().map(c => c.value), v = out[r.id];
          r.set(v !== undefined && of.includes(v) ? v : another(of, r.get()));
        }
      }
    } },
    { id: "wardrobe.reset", title: "As you came", about: "Puts everything you wear back as it was at first.", act: () => s.reset("wardrobe") },
  ];
}

function settingsEntries(s: MenuSettings): Entry[] {
  /** when "Reset everything" was asked for once: again soon after, and it's done */
  let asked = -Infinity;
  const sure = () => performance.now() - asked < SURE * 1000;
  return s.pages.filter(p => p.id !== "wardrobe").map((p): Entry => ({
    id: `settings.${p.id}`, title: p.title, about: PAGE_ABOUT[p.id] ?? "",
    rows: [
      ...p.rows,
      { kind: "action", id: "reset", label: `Reset ${p.title}`, about: "Puts this page back as the game has it.", act: () => s.reset(p.id) },
      { kind: "action", id: "resetAll", label: "Reset everything", about: "Puts every page back as the game has it.", side: () => (sure() ? "Sure? Once more" : ""), act: () => { if (sure()) { asked = -Infinity; s.reset(); } else asked = performance.now(); } },
      // (last, and so one step up from the first row)
      { kind: "action", id: "restart", label: "Restart now", about: "Loads the game again from its starting place, with everything as you've set it.", hidden: () => !s.waiting(), act: s.restart },
    ],
  }));
}

/** 4210 → "4.2 km" */
export const distance = (m: number): string => (m >= 9950 ? `${Math.round(m / 1000)} km` : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`);

const pickable = (r: Row): r is PickRow => r.kind !== "note";

/**
 * Where you are in the menu: the tab, the entry of its left column, and whether you've gone in to the
 * rows beside it. Each tab keeps its entry, each entry its row.
 */
export class MenuPlace {
  private at = 0;
  private readonly entryOf = new Map<TabId, number>();
  private readonly rowOf = new Map<string, number>();
  /** among the rows (or what's shown), not in the left column */
  inside = false;

  constructor(readonly tabs: readonly Tab[]) {}

  get tab(): Tab { return this.tabs[this.at]!; }
  get entryAt(): number { return this.entryOf.get(this.tab.id) ?? 0; }
  get entry(): Entry | undefined { return this.tab.entries[this.entryAt]; }
  get rows(): readonly PickRow[] { return this.entry?.rows?.filter(pickable) ?? NONE; }
  get rowAt(): number { return this.rowOf.get(this.entry?.id ?? "") ?? 0; }
  /** the row picked (none while you're in the left column) */
  get row(): PickRow | undefined { return this.inside ? this.rows[this.rowAt] : undefined; }

  goTo(tab: TabId): void { const i = this.tabs.findIndex(t => t.id === tab); if (i >= 0) { this.at = i; this.inside = false; this.settle(); } }
  /** the tab `by` further round */
  turn(by: number): void { this.goTo(this.tabs[(this.at + by + this.tabs.length) % this.tabs.length]!.id); }

  /** back at the first tab, in its left column; or where it was left */
  restart(first: boolean): void { this.inside = false; if (first) this.at = 0; this.settle(); }

  /** Pick an entry (its rows shown beside it, not gone into). */
  pickEntry(i: number, way = 1): void {
    const all = this.tab.entries;
    this.inside = false;
    if (all.length) this.entryOf.set(this.tab.id, open(all, i, way));
  }
  pickRow(i: number, way = 1): void {
    const all = this.rows;
    if (!all.length || !this.entry) return;
    this.inside = true;
    this.rowOf.set(this.entry.id, open(all, i, way));
  }

  /** Up or down one, round the ends. False: there's nothing here to pick, only something to read. */
  move(by: number): boolean {
    if (!this.inside) { this.pickEntry(this.entryAt + by, by); return true; }
    if (!this.rows.length) return false;
    this.pickRow(this.rowAt + by, by);
    return true;
  }

  /** Left, right, or (0) choose. Says whether it did anything. */
  step(by: -1 | 0 | 1): boolean {
    if (this.inside) {
      const r = this.row;
      if (by < 0 && (!r || r.kind === "action")) { this.inside = false; return true; }
      return !!r && stepRow(r, by);
    }
    const e = this.entry;
    if (!e || by < 0) return false;
    if (e.act) { if (by !== 0) return false; e.act(); return true; }
    if (!e.rows && !e.show) return false;
    this.inside = true;
    if (e.rows) this.pickRow(this.rowAt);
    return true;
  }

  /** A step back out. False: there's nowhere further back than the game. */
  back(): boolean { if (!this.inside) return false; this.inside = false; return true; }

  /** What was picked may have gone meanwhile: the next one there. */
  settle(): void {
    const { entry: e } = this, was = this.inside;
    if (e?.hidden?.()) this.pickEntry(this.entryAt + 1);
    if (was && this.row?.hidden?.()) this.pickRow(this.rowAt + 1);
  }
}
const NONE: readonly PickRow[] = [];

/** `i`, round the ends, or the next one that's there, `way` */
function open(all: readonly { hidden?: () => boolean }[], i: number, way: number): number {
  const n = all.length;
  let k = ((i % n) + n) % n;
  for (let tries = 0; all[k]!.hidden?.() && tries < n; tries++) k = (k + (way < 0 ? -1 : 1) + n) % n;
  return k;
}

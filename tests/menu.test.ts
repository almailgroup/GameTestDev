import { describe, expect, it, vi } from "vitest";
import { Options } from "../src/engine/core/options";
import type { Device } from "../src/engine/core/Input";
import type { Viewpoint } from "../src/playground/photo/viewpoints";
import { CONTROLS } from "../src/playground/ui/controls";
import type { GraphicsEngine, GraphicsValues } from "../src/playground/ui/engine";
import { buildTabs, distance, MenuPlace, type Entry, type MenuHooks } from "../src/playground/ui/menuModel";
import { buildPages, type MenuFacts, type PickRow, type Row } from "../src/playground/ui/settingsModel";
import { areaName, type PlaceName } from "../src/world/real/places";

const view = (id: string): Viewpoint => ({ id, name: `The ${id}`, place: "By the sea", stand: { x: 0, y: 0, z: 0 }, eye: [10, 5, 20], look: [10, 5, 120], fov: 50 });

function setup(o: { map?: boolean; picture?: boolean; device?: Device; more?: Row[] } = {}) {
  const v: GraphicsValues = { quality: "auto", scale: null, aa: "smaa", upscale: "off", sharpness: 0.5, limit: null };
  const engine: GraphicsEngine = { get: () => ({ ...v }), set: p => { Object.assign(v, p); }, redraw: () => {}, status: () => ({ hz: 120, limits: [30, 60, 120], render: [100, 50], display: [100, 50], passes: 1, restart: false, phone: false }) };
  let place: MenuPlace, wait = false;
  const facts: MenuFacts = { phone: false, apple: false, distance: true, pad: () => true, buzz: false, fullScreen: null, wakeLock: true, hour: { get: () => 12, set: () => {} }, controls: () => place.goTo("controls") };
  const pages = buildPages(new Options(null, { query: "", calm: false }), engine, facts).map(p => (p.id === "graphics" ? { ...p, rows: [...p.rows, ...(o.more ?? [])] } : p));
  const did: string[] = [], act = (s: string) => () => { did.push(s); };
  let going: { name: string; far: number } | null = null;
  const h: MenuHooks = {
    viewpoints: [view("towers"), view("ridge")], visit: p => { did.push(`visit ${p.id}`); }, photo: act("photo"), resume: act("resume"),
    settings: { pages, reset: p => { did.push(`reset ${p ?? "all"}`); }, waiting: () => wait, restart: act("restart"), about: () => ["12:00", "Clear"], onChange: () => {} },
    map: o.map === false ? null : { open: act("map"), fly: act("fly"), you: () => ({ x: 1, z: 2, heading: 0 }), going: () => going, clear: () => { going = null; }, ...(o.picture === false ? {} : { picture: () => {} }) },
  };
  const credits: Entry[] = [{ id: "credits.map", title: "The map", show: { kind: "text", fill: () => {} } }];
  const tabs = buildTabs(h, { leave: f => { did.push("shut"); f(); }, device: () => o.device ?? "keyboard", credits });
  place = new MenuPlace(tabs);
  return { p: place, did, pages, go: (d: typeof going) => { going = d; }, wait: (on: boolean) => { wait = on; } };
}
const name = (r: PickRow | undefined) => r?.id;

describe("the menu's tabs", () => {
  it("everything there is, each a tab", () => {
    expect(setup().p.tabs.map(t => t.title)).toEqual(["Map", "Wardrobe", "Viewpoints", "Photo mode", "Settings", "Controls", "Credits"]);
    expect(setup({ map: false }).p.tabs[0]!.id).toBe("wardrobe");
  });

  it("the settings: every page an entry, with every row of it in order, then the resets", () => {
    const own: Row = { kind: "switch", id: "graphics.new", label: "New", about: "Added by someone else.", get: () => false, set: () => {} };
    const { p, pages } = setup({ more: [own] });
    p.goTo("settings");
    expect(p.tab.entries.map(e => e.title)).toEqual(["Graphics", "Display", "Sound", "Controls", "Gameplay", "World", "Accessibility"]);
    // (the wardrobe has a tab of its own)
    const here = pages.filter(q => q.id !== "wardrobe");
    p.tab.entries.forEach((e, i) => expect(e.rows!.map(r => r.id)).toEqual([...here[i]!.rows.map(r => r.id), "reset", "resetAll", "restart"]));
    expect(p.tab.entries[0]!.rows!.map(r => r.id)).toContain("graphics.new");
    for (const t of p.tabs) if (t.id !== "controls" && t.id !== "credits") for (const e of t.entries) expect((typeof e.about === "function" ? e.about() : e.about)?.length, e.id).toBeGreaterThan(10);
  });

  it("every control, for each way to play; photo mode's own beside it, by what's in your hands", () => {
    const { p } = setup();
    p.goTo("controls");
    expect(p.tab.entries.map(e => e.show?.kind === "keys" && e.show.groups)).toEqual([CONTROLS.keyboard, CONTROLS.controller, CONTROLS.touch]);
    for (const device of ["keyboard", "controller", "touch"] as const) {
      const q = setup({ device }).p;
      q.goTo("photo");
      expect(q.entry!.show).toMatchObject({ kind: "keys", device, groups: [{ title: "Photo mode" }] });
    }
  });

  it("a world with no picture of its map shows the map's keys instead", () => {
    expect(setup().p.entry!.show!.kind).toBe("map");
    expect(setup({ picture: false }).p.entry!.show).toMatchObject({ kind: "keys", groups: [{ title: "Map" }] });
    const v = setup().p;
    v.goTo("viewpoints");
    const s = v.entry!.show;
    expect(s?.kind === "map" && s.at()).toEqual({ x: 10, z: 20, heading: 0, view: true });
  });
});

describe("getting about in it", () => {
  it("round the tabs and the entries, by their ends", () => {
    const { p } = setup();
    p.turn(-1);
    expect(p.tab.id).toBe("credits");
    p.turn(1);
    expect(p.tab.id).toBe("map");
    p.goTo("settings");
    p.move(-1);
    expect(p.entry!.title).toBe("Accessibility");
    p.move(1);
    expect(p.entry!.title).toBe("Graphics");
  });

  it("right or Enter goes in to the rows, Esc and then again out to the game", () => {
    const { p } = setup();
    p.goTo("settings");
    p.move(1);
    expect(p.row).toBeUndefined();
    expect(p.step(1)).toBe(true);
    expect(name(p.row)).toBe("display.brightness");
    p.move(1);
    expect(p.back()).toBe(true);
    expect(p.inside).toBe(false);
    expect(p.back()).toBe(false);
    // (back in: where it was left; another tab and back, the same)
    p.step(0);
    expect(name(p.row)).toBe("display.fov");
    p.turn(1); p.turn(-1);
    expect([p.inside, p.entry!.id]).toEqual([false, "settings.display"]);
  });

  it("left and right change a row; on one that only does something, left goes back out", () => {
    const { p, did } = setup();
    p.goTo("settings");
    p.pickEntry(2); p.step(1); p.move(1);
    const v = p.row!;
    if (v.kind !== "slider") throw new Error();
    const was = v.get();
    p.step(-1);
    expect(v.get()).toBeLessThan(was);
    // (past the call to prayer's own volume, when there are recordings of it)
    for (let i = 0; i < 2 && name(p.row) !== "reset"; i++) p.move(1);
    expect(name(p.row)).toBe("reset");
    expect(p.step(1)).toBe(false);
    p.step(0);
    expect(did).toEqual(["reset sound"]);
    p.step(-1);
    expect(p.inside).toBe(false);
  });

  it("what isn't there is stepped over, and what goes while it's picked is left", () => {
    const s = setup(), { p } = s;
    // (nowhere to go to: no destination to clear)
    p.move(-1);
    expect(p.entry!.id).toBe("map.fly");
    s.go({ name: "Jahra", far: 31200 });
    p.move(1);
    expect(p.entry!.id).toBe("map.clear");
    expect(typeof p.entry!.about === "function" && p.entry!.about()).toMatch(/Jahra, 31 km/);
    p.step(0);
    p.settle();
    expect(p.entry!.id).toBe("map.open");
    // (the restart: only while something waits for it)
    p.goTo("settings"); p.step(1); p.pickRow(0); p.move(-1);
    expect(name(p.row)).toBe("resetAll");
    s.wait(true);
    p.move(1);
    expect(name(p.row)).toBe("restart");
    s.wait(false);
    p.settle();
    expect(name(p.row)).toBe("graphics.quality");
  });

  it("the map, flying, a viewpoint and photo mode shut the menu first", () => {
    const { p, did } = setup();
    p.step(0); p.move(1); p.step(0);
    p.goTo("viewpoints"); p.move(1); p.step(0);
    p.goTo("photo"); p.step(0);
    expect(did).toEqual(["shut", "map", "shut", "fly", "shut", "visit ridge", "shut", "photo"]);
    // (right alone doesn't: only what's meant)
    expect(p.step(1)).toBe(false);
  });

  it("a page of keys or a text is gone in to, to read: nothing in it to pick", () => {
    const { p } = setup();
    p.goTo("controls");
    expect(p.step(1)).toBe(true);
    expect([p.inside, p.row, p.move(1)]).toEqual([true, undefined, false]);
    p.step(-1);
    expect(p.inside).toBe(false);
  });

  it("All controls, in the settings, leads to their tab", () => {
    const { p } = setup();
    p.goTo("settings");
    p.pickEntry(3); p.step(1);
    expect(name(p.row)).toBe("controls.list");
    p.step(0);
    expect(p.tab.id).toBe("controls");
  });

  it("everything's put back only when it's asked for twice, soon", () => {
    vi.useFakeTimers();
    try {
      const { p, did } = setup();
      p.goTo("settings"); p.step(1); p.pickRow(0); p.move(-1);
      const all = p.row!, side = () => (all.kind === "action" ? all.side!() : "");
      p.step(0);
      expect([did.length, side()]).toEqual([0, "Sure? Once more"]);
      vi.advanceTimersByTime(4500);
      expect(side()).toBe("");
      p.step(0);
      expect(did).toEqual([]);
      p.step(0);
      expect([did, side()]).toEqual([["reset all"], ""]);
    } finally { vi.useRealTimers(); }
  });

  it("opens where it was left; at the first tab, if it was left by going somewhere", () => {
    const { p } = setup();
    p.goTo("settings"); p.pickEntry(4); p.step(1);
    p.restart(false);
    expect([p.tab.id, p.entry!.title, p.inside]).toEqual(["settings", "Gameplay", false]);
    p.restart(true);
    expect(p.tab.id).toBe("map");
  });
});

it("a distance, short", () => { expect([distance(48), distance(4210), distance(31200)]).toEqual(["50 m", "4.2 km", "31 km"]); });

describe("the area you're in", () => {
  const n = (en: string, tier: PlaceName["tier"], x: number, z = 0): PlaceName => ({ en, ar: "", x, z, tier, kind: "", pop: 0 });
  const all = [n("Hawalli Governorate", 0, 100), n("Salmiya", 2, 0), n("Rumaithiya", 3, 4000), n("A corner", 4, 500), n("A tower", 5, 510), n("", 3, 505)];
  it("the nearest by name, for its size: no governorate, no landmark, nothing nameless", () => {
    expect(areaName(all, 520, 0)).toBe("A corner");
    expect(areaName(all, -1500, 0)).toBe("Salmiya");
    expect(areaName(all, 3600, 0)).toBe("Rumaithiya");
  });
  it("out in the desert, what it's near; far out, nothing", () => {
    expect(areaName(all, 15000, 0)).toBe("Near Rumaithiya");
    expect(areaName(all, 90000, 0)).toBe("");
  });
});

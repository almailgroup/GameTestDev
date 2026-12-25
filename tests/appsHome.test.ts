import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APPS } from "../src/engine/phone/apps/index";
import { card, type AppCard, type Group } from "../src/engine/phone/kit/app";
import { both, setTongue } from "../src/engine/phone/kit/words";
import { arrange } from "../src/engine/phone/os/arrange";
import { Pocket } from "./helpers/apps";
import { fakePage } from "./helpers/phone";

beforeEach(() => { vi.stubGlobal("document", fakePage()); vi.stubGlobal("Path2D", class {}); const m = new Map<string, string>(); vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }); });
afterEach(() => { setTongue("en"); vi.unstubAllGlobals(); });

/** every app the phone's to have: its kind, and its place on the first page or in the dock */
const ALL: Record<string, [group: Group, at?: { home?: number; dock?: number }]> = {
  money: ["money", { home: 1 }], food: ["food", { home: 2 }], taxi: ["transport", { home: 3 }], maps: ["maps", { home: 4 }], messages: ["social", { home: 5 }],
  cars: ["transport", { home: 6 }], photos: ["social", { home: 7 }], weather: ["tools", { home: 8 }], settings: ["tools", { home: 9 }],
  calls: ["social", { dock: 1 }], music: ["social", { dock: 2 }], winch: ["transport", { dock: 3 }], camera: ["tools", { dock: 4 }],
  coffee: ["food"], grocery: ["food"], fines: ["transport"], gov: ["tools"], events: ["social"], jobs: ["money"],
};

describe("the home screen", () => {
  it("with every app: nine on the first page, four in the dock, the rest filed on the next", () => {
    // (an app that isn't here yet stands in with the place it's to have)
    const here = new Map(APPS.map(a => [a.card.id, a.card])), cards: AppCard[] = Object.entries(ALL).map(([id, [group, at]]) => here.get(id) ?? card({ id, name: both(id, id), icon: "gear", group, accent: "#333333", ...at }));
    const { pages, dock } = arrange(cards);
    expect(pages[0]!.map(i => i.app?.id)).toEqual(["money", "food", "taxi", "maps", "messages", "cars", "photos", "weather", "settings"]);
    expect(dock.map(c => c.id)).toEqual(["calls", "music", "winch", "camera"]);
    expect(pages.length).toBe(2);
    expect(pages[1]!.map(i => i.app?.id ?? i.apps!.map(a => a.id).join("+"))).toEqual(["coffee+grocery", "fines", "jobs", "events", "gov"]);
  });
  it("each app here asks for the place that's agreed", () => {
    for (const { card: c } of APPS) if (ALL[c.id]) expect([c.id, c.group, c.home, c.dock]).toEqual([c.id, ALL[c.id]![0], ALL[c.id]![1]?.home, ALL[c.id]![1]?.dock]);
  });
  it("the shoulder buttons turn a whole page, there and back, in both languages", async () => {
    for (const ar of [false, true]) {
      const p = await Pocket.out(), h = p.hand;
      if (ar) h.ui.settings.set("tongue", "ar");
      const has = new Set(APPS.map(a => a.card.id));
      for (const [id, [group, at]] of Object.entries(ALL)) if (!has.has(id)) h.ui.install({ card: card({ id, name: both(id, id), icon: "gear", group, accent: "#333333", ...at }), load: async () => { throw new Error("not here"); } });
      await h.run(0.6);
      const at = (): number => (h.ui as unknown as { pages(): { x: number } }).pages().x;
      expect(at()).toBe(0);
      await h.pad({ tab: 1 }, 1.2);
      expect([at(), h.ui.page!.focused()!.key]).toEqual([300, "folder-food"]);
      await h.pad({ tab: -1 }, 1.2);
      expect([at(), h.ui.page!.focused()!.key]).toEqual([0, "icon-money"]);
    }
  });
  it("each opens from its icon with the controller, and B goes home", async () => {
    const p = await Pocket.out(), h = p.hand;
    for (const { card: c } of APPS) {
      await p.launch(c.id); await h.pad({ back: true }, 1);
      expect([c.id, h.ui.front]).toEqual([c.id, null]);
      await h.pad({ back: true }, 0.6);
    }
  });
});

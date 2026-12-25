import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakePage, Hand } from "./helpers/phone";
import { APPS } from "../src/engine/phone/apps/index";
import { contrast, setTheme, theme } from "../src/engine/phone/kit/theme";
import { FIRST, DOCK, arrange } from "../src/engine/phone/os/arrange";
import { appCard, both } from "../src/engine/phone/kit/index";
import { setTongue } from "../src/engine/phone/kit/words";

/** where pages keep things between visits */
beforeEach(() => { vi.stubGlobal("document", fakePage()); vi.stubGlobal("Path2D", class {}); const m = new Map<string, string>(); vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }); });
afterEach(() => { setTongue("en"); vi.unstubAllGlobals(); });

/** out of the pocket and unlocked with A */
const awake = async (fps?: number): Promise<Hand> => { const h = new Hand(fps); h.ui.wake(); await h.run(0.5); await h.pad({ press: true }, 1); return h; };
/** a photo as the camera gives it, with no page to draw it on */
const camera = (h: Hand) => { let n = 0; h.ui.onShutter = async () => { n++; return { width: 600, height: 800, getContext: () => null, toBlob: (f: (b: null) => void) => f(null) } as never; }; return () => n; };

describe("the phone, by a controller alone", () => {
  it("unlocks, opens the bank, sends money, and goes home", async () => {
    const h = new Hand();
    h.ui.wake(); await h.run(0.5);
    expect(h.ui.isLocked).toBe(true);
    await h.pad({ press: true }, 1);
    expect(h.ui.isLocked).toBe(false);
    expect(h.ui.front).toBe(null);
    await h.reach("icon-money");
    await h.run(0.5);
    expect(h.ui.front).toBe("money");
    const had = h.ui.bank.state.balances.current;
    await h.reach("action");
    expect(h.said()).toContain("Send to");
    await h.reach("Noura");
    await h.reach("One more"); await h.reach("One more"); await h.reach("pad-5"); // 25
    await h.reach("action");
    expect(h.said()).toContain("Sent to Noura");
    expect(h.ui.bank.state.balances.current).toBe(had - 25_000);
    await h.pad({ back: true }, 1);
    expect(h.said()).toContain("Total balance");
    expect(h.said()).toContain("Sent to Noura");
    await h.pad({ back: true }, 1);
    expect(h.ui.front).toBe(null);
  });
  it("fades a long page out behind the buttons' names, but never the page's own button", async () => {
    // (what's laid along the screen's foot, behind the names: how solid it is, frame by frame)
    const h = await awake(), foot: number[] = [];
    // (the apps' code in already, as in the game: else a busy machine's late with it, and the page comes to a window that's done opening)
    await h.ui.fetchAll();
    vi.spyOn(h.notes, "box").mockImplementation(((x: number, y: number, w: number, tall: number, _r: number, ink: number) => { if (x === 0 && w === 300 && y === 600 && tall === 40) foot.push(ink & 255); }) as never);
    await h.reach("icon-settings"); await h.pad({ dx: 1 }, 1);
    expect(foot[0]).toBeLessThan(255);
    expect(foot.at(-1)).toBe(255);
    await h.pad({ back: true }, 1); foot.length = 0;
    await h.reach("icon-money"); await h.pad({ dy: 1 }, 1);
    expect(foot).toEqual([]);
  });
  it("moves money between accounts, both ways, and says why when it can't", async () => {
    const h = await awake(), b = h.ui.bank;
    await h.reach("icon-money");
    await h.reach("My accounts");
    await h.pad({ tab: 1 });
    expect(h.said().indexOf("Savings")).toBeLessThan(h.said().indexOf("Current"));
    await h.pad({ tab: -1 });
    await h.reach("action");
    const c = b.state.balances.current, s = b.state.balances.savings;
    await h.reach("action");
    expect(h.said()).toContain("Enter an amount");
    for (const k of ["9", "9", "9", "9", "9", "."]) await h.reach(`pad-${k}`);
    await h.reach("action");
    expect(h.said()).toContain("Not enough in your current account");
    await h.reach("pad-<"); await h.reach("pad-<"); await h.reach("pad-<"); await h.reach("pad-<"); await h.reach("pad-."); await h.reach("pad-2"); // 9 … then what's left
    const said = h.said();
    expect(said).not.toContain("Not enough in your current account");
    await h.reach("action");
    expect(b.state.balances.current).toBeLessThan(c);
    expect(b.state.balances.current + b.state.balances.savings).toBe(c + s);
  });
  it("the camera sees again each time it's come back to, and nothing once it's left", async () => {
    const h = await awake();
    for (let i = 0; i < 3; i++) {
      await h.reach("icon-camera"); expect(h.ui.camera.active).toBe(true);
      h.ui.goHome(); await h.run(1); expect(h.ui.camera.active).toBe(false);
    }
  });
  it("takes pictures with every zoom and the front camera, and looks through them", async () => {
    const h = await awake(), taken = camera(h);
    await h.reach("icon-camera");
    expect(h.ui.camera.active).toBe(true);
    // (A at once: the shutter's where it starts)
    expect(h.ui.page!.focused()!.key).toBe("shutter");
    await h.pad({ press: true }); await h.pad({ press: true });
    expect(taken()).toBe(2); expect(h.ui.photos.length).toBe(2);
    await h.pad({ tab: 1 }); expect(h.ui.camera.zoom).toBe(2);
    await h.pad({ tab: 1 }); expect(h.ui.camera.zoom).toBe(5);
    await h.reach("zoom-0.5"); expect(h.ui.camera.zoom).toBe(0.5);
    for (let i = 0; i < 30; i++) await h.pad({ zoom: 1 }, 0.02);
    expect(h.ui.camera.zoom).toBeGreaterThan(0.6);
    await h.reach("flip"); expect(h.ui.camera.selfie).toBe(true);
    await h.reach("flip"); expect(h.ui.camera.selfie).toBe(false);
    await h.reach("photos");
    expect(h.ui.camera.active).toBe(false);
    await h.reach("Photo 1");
    expect(h.said()).toContain("1 / 2");
    await h.pad({ tab: 1 }); expect(h.said()).toContain("2 / 2");
    await h.reach("start"); expect(h.said()).toContain("1 / 2");
    await h.pad({ back: true }); await h.pad({ back: true });
    expect(h.ui.camera.active).toBe(true);
    await h.pad({ home: true }, 1);
    expect(h.ui.front).toBe(null);
    expect(h.ui.camera.active).toBe(false);
  });
  it("settings: every line of them", async () => {
    const h = await awake(), s = h.ui.settings;
    await h.reach("icon-settings");
    await h.reach("Dark"); expect(s.get("look")).toBe("dark"); expect(h.ui.dark).toBe(true);
    await h.reach("Auto"); expect(h.ui.dark).toBe(false);
    await h.reach("wall-1"); expect(s.get("wallpaper")).toBe(1);
    await h.reach("Brightness", false); const was = h.ui.around; await h.pad({ dx: 1 }); expect(s.get("bright")!).toBeGreaterThan(was);
    await h.reach("By itself"); expect(s.get("bright")).toBe(null);
    const v = s.volume; await h.reach("Volume", false); await h.pad({ dx: -1 }); expect(s.volume).toBeLessThan(v);
    const on = s.sound; await h.reach("Vibrate"); expect(s.sound).toBe(on);
    await h.reach("العربية"); expect(h.said()).toContain("الإعدادات");
    await h.reach("English"); expect(h.said()).toContain("Settings");
  });
  it("quick settings, search, the running apps, and what's been told", async () => {
    const h = await awake(), s = h.ui.settings;
    await h.pad({ quick: true });
    const on = s.sound;
    await h.pad({ press: true }); expect(s.sound).toBe(!on);
    await h.reach("dark"); expect(h.ui.dark).toBe(true);
    await h.reach("dark"); expect(h.ui.dark).toBe(false);
    await h.pad({ back: true });
    // search, by the list and by the phone's own keyboard
    await h.reach("search");
    await h.reach("search-field"); await h.reach("key-m"); await h.reach("key-a"); await h.reach("key-n"); await h.reach("key-done");
    expect(h.ui.asked.toLowerCase()).toBe("man");
    await h.reach("found-money");
    expect(h.ui.front).toBe("money");
    await h.pad({ home: true }, 1); await h.reach("icon-settings");
    // the cards: the last two, one ended, the other opened
    await h.pad({ recents: true }, 0.8);
    expect(h.ui.page).toBe(null);
    await h.pad({ dy: -1 }, 0.8); await h.pad({ press: true }, 0.8);
    expect(h.ui.front).toBe("money");
    await h.pad({ home: true }, 1);
    // told something while it's away: on the lock screen, reached and answered
    h.ui.sleep(); await h.run(40);
    let answered = 0;
    h.ui.notify("money", { title: "Salary", text: "In your account", on: () => { answered++; } });
    h.ui.wake(); await h.run(0.5);
    expect(h.ui.isLocked).toBe(true);
    expect(h.said()).toContain("Salary");
    await h.reach("note-0");
    expect(answered).toBe(1);
    expect(h.ui.isLocked).toBe(false);
  });
  it("B on the home screen puts it away; held directions and nothing pressed do no harm", async () => {
    const h = await awake(); let away = 0; h.ui.onClose = () => { away++; };
    for (const d of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) for (let i = 0; i < 12; i++) await h.pad({ dx: d[0], dy: d[1] }, 0.03);
    await h.pad({ home: true }, 1);
    await h.pad({ back: true });
    expect(away).toBe(1);
  });
});

describe("the phone, by touch", () => {
  it("swipes: up to open, an app from its icon, up to go home, down for quick settings", async () => {
    const h = new Hand(); h.ui.wake(); await h.run(0.5);
    await h.drag(150, 560, 150, 200); expect(h.ui.isLocked).toBe(false);
    await h.press("icon-money"); expect(h.ui.front).toBe("money");
    await h.drag(150, 634, 150, 300, 0.12, 1); expect(h.ui.front).toBe(null);
    await h.drag(250, 4, 250, 400); expect(h.said()).toContain("Notifications");
    await h.drag(150, 500, 150, 60); expect(h.said()).not.toContain("Notifications");
  });
  it("a list follows the finger one to one, and runs on when it's let go", async () => {
    const h = await awake(); await h.press("icon-settings");
    const s = () => h.ui.page!.scroller()!.kept!.scroll!;
    h.ui.down(1, 40, 400, h.t);
    for (let i = 1; i <= 20; i++) { h.t += 1 / 60; h.ui.move(1, 40, 400 - i * 8, h.t); h.ui.step(1 / 60); }
    // (it starts from where the finger was when it was plain it's a scroll, so it's never a jump)
    const at = s().x; expect(at).toBeGreaterThan(145); expect(at).toBeLessThanOrEqual(160);
    h.t += 1 / 60; h.ui.move(1, 40, 230, h.t); h.ui.step(1 / 60);
    expect(s().x - at).toBeCloseTo(10, 5);
    h.ui.up(1, 40, 230, h.t); await h.run(1.5);
    expect(s().x).toBeGreaterThan(at + 30);
    expect(h.ui.front).toBe("settings");
    // (what's scrolled stays in its window: not over the title, nor the button below)
    expect(h.ui.page!.scroller()!.look.clip).toBe(true);
  });
  it("back from the edge; a press that slides off does nothing; two fingers don't break it", async () => {
    const h = await awake(); await h.press("icon-money"); await h.press("action");
    expect(h.said()).toContain("Send to");
    await h.drag(2, 300, 230, 310, 0.15); expect(h.said()).toContain("Total balance");
    h.ui.down(1, 150, 575, h.t); h.ui.down(2, 60, 300, h.t); h.ui.move(2, 80, 200, h.t + 0.05); h.ui.up(1, 150, 575, h.t + 0.1); h.ui.up(2, 80, 200, h.t + 0.1);
    await h.run(1);
    expect(h.ui.front).toBe("money");
  });
  it("an app that's opening can be sent home, and opened again, at any moment", async () => {
    const h = await awake(); await h.press("icon-money"); await h.pad({ home: true }, 1);
    for (const wait of [0.02, 0.08, 0.2]) {
      h.ui.open("money"); await h.run(wait); h.ui.goHome(); await h.run(wait); h.ui.open("money"); await h.run(1);
      expect(h.ui.front).toBe("money");
      expect(h.still()).toBe(true);
      await h.pad({ home: true }, 1);
    }
  });
});

describe("what the phone costs", () => {
  it("draws nothing while nothing on it changes, on any of its screens", async () => {
    const h = new Hand(); h.ui.wake(); await h.run(8);
    const n = h.ui.drawn; for (let i = 0; i < 60; i++) expect(h.still()).toBe(true);
    expect(h.ui.drawn).toBe(n);
    h.ui.unlock(); await h.run(3); expect(h.still()).toBe(true);
    for (const a of ["money", "settings"]) { h.ui.open(a); await h.there(); await h.run(6); expect(h.still(), a).toBe(true); }
    await h.pad({ recents: true }, 6); expect(h.still()).toBe(true);
  });
  it("a press is seen in the very next frame", async () => {
    const h = await awake(); await h.run(6); expect(h.still()).toBe(true);
    const n = h.find("icon-money"), b = new Float64Array(4); n.place(b);
    h.ui.down(1, b[0]! + 20, b[1]! + 20, h.t);
    expect(n.kept!.press.x).toBeGreaterThan(0.2);
    expect(h.ui.step(1 / 165)).toBe(true);
    expect(h.ui.lastTouch).toMatchObject({ pressed: true });
    expect(h.ui.lastTouch.x).toBeCloseTo((b[0]! + 20) / 300, 6);
    h.ui.up(1, b[0]! + 20, b[1]! + 20, h.t); expect(h.ui.lastTouch.pressed).toBe(false);
  });
  it("lets go of its pictures when it's put away", async () => {
    const h = await awake(); await h.press("icon-money"); h.ui.sleep();
    const r = [...(h.ui as unknown as { running: Map<string, { shot: unknown }> }).running.values()];
    expect(r.length).toBe(1); expect(r[0]!.shot).toBe(null);
    h.ui.dispose(); expect(h.ui.target).toBe(null); expect(h.ui.bytes).toBe(0);
  });
});

describe("how it reads", () => {
  it("words on every ground can be read, day and night, with every app's colour", () => {
    for (const dark of [false, true]) for (const a of ["#0f6fde", ...APPS.map(e => e.card.accent)]) {
      setTheme(dark, a);
      for (const ground of [theme.page, theme.card, theme.well]) { expect(contrast(theme.ink, ground)).toBeGreaterThan(7); expect(contrast(theme.soft, ground)).toBeGreaterThan(4.4); }
      expect(contrast(theme.accent, theme.card)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme.on, theme.accent)).toBeGreaterThanOrEqual(3);
      for (const c of [theme.good, theme.bad, theme.warn]) expect(contrast(c, theme.card)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("every app's named in both languages, and files itself: a first page, a dock, then folders", () => {
    for (const e of APPS) { expect(typeof e.card.name).toBe("object"); expect((e.card.name as { ar: string }).ar).toMatch(/[\u0600-\u06ff]/); }
    const groups = ["food", "transport", "money", "maps", "social", "tools"] as const;
    const many = Array.from({ length: 40 }, (_, i) => appCard({ id: `a${i}`, name: both(`A${i}`, `أ${i}`), icon: "gear", group: groups[i % 6]!, accent: "#333333", home: i < 5 ? i + 1 : undefined, dock: i > 35 ? i - 35 : undefined }));
    const a = arrange(many);
    expect(a.dock.length).toBe(DOCK); expect(a.pages[0]!.length).toBeLessThanOrEqual(FIRST);
    const there = [...a.dock, ...a.pages.flat().flatMap(i => (i.app ? [i.app] : i.apps!))].map(c => c.id).sort();
    expect(there).toEqual(many.map(c => c.id).sort());
  });
});

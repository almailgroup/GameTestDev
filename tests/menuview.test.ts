import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Input, PAD, type PadButton } from "../src/engine/core/Input";
import type { MenuHooks } from "../src/playground/ui/menuModel";
import { GameMenu } from "../src/playground/ui/settingsMenu";
import type { Page } from "../src/playground/ui/settingsModel";
import { installDom, type El } from "./helpers/fakeDom";

/** The menu as it's drawn, driven as the game's loop drives it: a real Input with a made-up controller and keys (helpers/fakeDom.ts is its page). */

type Listener = (e: Record<string, unknown>) => void;
let page: ReturnType<typeof installDom>, input: Input, menu: GameMenu, paused: boolean, did: string[], keys: Map<string, Listener[]>;
let pad: { id: string; index: number; connected: boolean; axes: number[]; buttons: { pressed: boolean; value: number }[] };
let volume: number, loud: boolean;

const PAGES: Page[] = [
  { id: "sound", title: "Sound", rows: [
    { kind: "slider", id: "v", label: "Volume", about: "How loud.", min: 0, max: 1, step: 0.1, get: () => volume, set: v => { volume = v; }, show: v => `${Math.round(v * 100)}%` },
    { kind: "switch", id: "s", label: "Sound", about: "On or off.", get: () => loud, set: v => { loud = v; } },
  ] },
  { id: "world", title: "World", rows: [{ kind: "note", id: "n", text: () => "A note" }, { kind: "choice", id: "w", label: "Weather", about: "The weather.", choices: () => [{ value: "a", label: "Clear" }], get: () => "a", set: () => {} }] },
];

beforeEach(() => {
  page = installDom(1);
  keys = new Map(); did = []; paused = false; volume = 0.5; loud = true;
  pad = { id: "Xbox Wireless Controller (045e)", index: 0, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  vi.stubGlobal("window", { addEventListener: (t: string, f: Listener) => { keys.set(t, [...(keys.get(t) ?? []), f]); } });
  vi.stubGlobal("navigator", { getGamepads: () => [pad] });
  vi.stubGlobal("ResizeObserver", class { observe() {} });
  input = new Input(page.stage as unknown as HTMLElement);
  const h: MenuHooks = {
    viewpoints: [], visit: () => {}, photo: () => { paused = false; did.push("photo"); }, resume: () => { paused = false; },
    settings: { pages: PAGES, reset: () => {}, waiting: () => false, restart: () => {}, about: () => ["13:30", "Clear"], onChange: () => {} }, area: () => "Salmiya",
  };
  menu = new GameMenu(page.stage as unknown as HTMLElement, input, h);
});
afterEach(() => { vi.unstubAllGlobals(); page.restore(); });

/** one frame of the game's loop: whether the game had the controls */
function frame(): boolean {
  input.poll();
  menu.update(1 / 60, paused);
  const game = input.gameplay;
  if (game && (input.tapped("KeyP") || input.padTapped("Menu"))) paused = true;
  input.endFrame();
  return game;
}
const press = (b: PadButton, frames = 1) => { pad.buttons[PAD[b]] = { pressed: true, value: 1 }; for (let i = 0; i < frames; i++) frame(); pad.buttons[PAD[b]] = { pressed: false, value: 0 }; frame(); };
const key = (code: string) => { for (const f of keys.get("keydown")!) f({ code, target: null, preventDefault() {} }); frame(); for (const f of keys.get("keyup")!) f({ code }); frame(); };
/** the menu brought up, and the frame that lets go of the press */
const open = (by: "pad" | "key" = "pad") => { if (by === "pad") press("Menu"); else key("KeyP"); frame(); };
const el = (sel: string) => (menu.el as unknown as El).querySelector(sel)!, all = (sel: string) => (menu.el as unknown as El).querySelectorAll(sel);
const words = (sel: string) => all(sel).map(e => e.textContent);

describe("the menu", () => {
  it("costs nothing shut: nothing's drawn, nothing's asked", () => {
    const area = vi.fn(() => ""), about = vi.fn(() => ["", ""] as const);
    Object.assign((menu as unknown as { h: MenuHooks }).h, { area }); Object.assign((menu as unknown as { h: MenuHooks }).h.settings, { about });
    for (let i = 0; i < 120; i++) frame();
    expect([area.mock.calls.length, about.mock.calls.length, el(".gm-list").children.length]).toEqual([0, 0, 0]);
  });

  it("the tabs, the hour, the weather and the area; the tab's own boxes under them", () => {
    open();
    expect(menu.open).toBe(true);
    expect(words(".gm-tab")).toEqual(["Photo mode", "Settings", "Controls", "Credits"]);
    expect(el(".gm-info").textContent).toBe("13:30ClearSalmiya");
    press("RB");
    expect(words(".gm-entry")).toEqual(["Sound", "World"]);
    expect(el(".gm-tab.on").textContent).toBe("Settings");
    press("Down");
    expect([el(".gm-entry.on").textContent, el(".gm-note").textContent, el(".gm-choice").textContent]).toEqual(["World", "A note", "WeatherClear"]);
  });

  it("the press that opens it chooses nothing, and the one that shuts it isn't the game's", () => {
    open("key");
    key("Escape");
    expect([paused, menu.open]).toEqual([false, false]);
    open();
    pad.buttons[PAD.B] = { pressed: true, value: 1 };
    expect(frame()).toBe(false);
    expect(menu.open).toBe(false);
    expect(frame()).toBe(true);
    expect(did).toEqual([]);
  });

  it("right goes in to the rows, and held there, changes nothing till it's let go", () => {
    open(); press("RB");
    press("Right", 60);
    expect(el(".gm-row.on").textContent).toMatch(/^Volume/);
    expect(volume).toBe(0.5);
    expect(el(".gm-about").textContent).toBe("VolumeHow loud.");
    press("Right");
    expect(volume).toBeCloseTo(0.6);
    press("Left", 60);
    expect(volume).toBe(0);
    press("Down"); press("A");
    expect([loud, el(".gm-switch").attributes["aria-checked"]]).toEqual([false, "false"]);
    press("B");
    expect([menu.open, el(".gm-entry.in"), el(".gm-entry.on")?.textContent]).toEqual([true, null, "Sound"]);
  });

  it("the hints: a PlayStation's own buttons, the keys once they're used, none for a finger", () => {
    open();
    expect(el(".gm-hints").innerHTML).toMatch(/A button.*LB|left bumper/);
    pad.id = "DualSense Wireless Controller (054c)";
    press("Down");
    expect(el(".gm-hints").innerHTML).toMatch(/Resume.*Circle button/);
    key("KeyE");
    expect(el(".gm-hints").innerHTML).toMatch(/Tabs <kbd>Q<\/kbd> <kbd>E<\/kbd>/);
    input.touchTap("KeyA"); frame(); frame();
    expect(el(".gm-hints").hidden).toBe(true);
  });

  it("a click on a tab, an entry, an arrow; Resume from anywhere", () => {
    const click = (e: El) => { for (const f of e.listeners.get("click") ?? []) f({ stopPropagation() {} }); };
    open("key");
    click(all(".gm-tab")[1]!);
    click(el(".gm-switch").querySelectorAll(".gm-arrow")[0]!);
    expect(loud).toBe(false);
    click(all(".gm-entry")[1]!);
    expect(el(".gm-choice")).toBeTruthy();
    click(all(".gm-tab")[0]!);
    click(all(".gm-entry")[0]!);
    expect([did, menu.open]).toEqual([["photo"], false]);
    frame();
    open("key");
    click(el(".gm-resume"));
    expect([paused, menu.open]).toEqual([false, false]);
  });
});

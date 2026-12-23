import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Input, PAD, type PadButton } from "../src/engine/core/Input";
import { padIconFor, padKind } from "../src/playground/ui/padIcons";
import type { KuwaitMap } from "../src/world/kuwait/KuwaitMap";
import { MapScreen } from "../src/world/kuwait/MapScreen";
import { installDom, type El } from "./helpers/fakeDom";
import type { MapMark } from "../src/world/kuwait/mapMarks";
import { farText, HOLD, magnet, mapHints, PAN_SPEED, REACH, withheld } from "../src/world/kuwait/mapPad";

/**
 * The map screen with a controller in hand: a real Input reading a made-up gamepad, frame by frame
 * as the game's loop does it (poll, the map's controls, the game's own read, then the frame the map
 * asked for). The page is just enough of one for the screen to stand in (helpers/fakeDom.ts): its
 * picture is 1000 × 600, and each draw is counted.
 */

type Listener = (e: Record<string, unknown>) => void;

const PLACES = [{ name: "Kuwait Towers", x: 20000, z: 10000 }, { name: "Souq", x: 26000, z: 10000 }, { name: "Fahaheel", x: 30000, z: 80000 }];
/** a square of land 100 km a side, the sea east of x = 60 km */
const LAND = { info: { x0: 0, z0: 0, sea: 0, cell: 1000, n: 100, shrink: 1, places: PLACES, borders: [], labels: [] }, size: 100000, heightAt: () => 2, coastAt: () => 100, abroadAt: () => false } as unknown as KuwaitMap;

interface Pad { id: string; index: number; connected: boolean; buttons: { pressed: boolean; value: number }[]; axes: number[] }
const gamepad = (id: string): Pad => ({ id, index: 0, connected: true, buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] });
const XBOX = "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)", DUALSENSE = "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)";

let pad: Pad, input: Input, screen: MapScreen, frames: ((now: number) => void)[], now: number, draws: number, keys: Map<string, Listener[]>;
let page: ReturnType<typeof installDom>;
let went: [number, number, string][], going: ({ x: number; z: number; name: string } | null)[];
/** the screen's own state, for looking at */
const inside = () => screen as unknown as { hints: { innerHTML: string; hidden: boolean }; cross: boolean; canvas: El; icons: { m: number }[]; group: string; legend: El; pop: El; rows: El[]; note: El; draw(): void; grip: number; ground: { busy: boolean } };

function setUp(id = XBOX, maxScale = 50, marks?: MapMark[]): void {
  frames = []; now = 1000; draws = 0; went = []; going = []; keys = new Map();
  pad = gamepad(id);
  page?.restore();
  page = installDom(1);
  vi.stubGlobal("window", { addEventListener: (t: string, f: Listener) => { keys.set(t, [...(keys.get(t) ?? []), f]); } });
  vi.stubGlobal("navigator", { getGamepads: () => [pad] });
  vi.stubGlobal("requestAnimationFrame", (f: (now: number) => void) => frames.push(f));
  input = new Input(page.stage as unknown as HTMLElement);
  screen = new MapScreen(page.stage as unknown as HTMLElement, LAND, (x, z, name) => went.push([x, z, name]), null, { resolution: 4, maxScale, landAt: x => x < 60000, ...(marks ? { marks } : {}) });
  const cv = inside().canvas, draw = screen.draw.bind(screen);
  cv.clientWidth = 1000; cv.clientHeight = 600;
  screen.draw = () => { draws++; cv.getContext().clearRect(0, 0, 1e9, 1e9); draw(); };
  screen.onDestination = d => going.push(d);
  screen.you = { x: 40000, z: 50000, heading: 0 };
}

/** one frame of the game's loop: what the game's own controls got */
function frame(dt = 1 / 60) {
  input.poll();
  if (screen.open) screen.control(input);
  const ctl = input.read(dt);
  if (screen.open) withheld(ctl);
  input.endFrame();
  now += dt * 1000;
  for (const f of frames.splice(0)) f(now);
  return ctl;
}
const run = (seconds: number, dt = 1 / 60) => { for (let t = 0; t < seconds - 1e-9; t += dt) frame(dt); };
const press = (b: PadButton, value = 1) => { pad.buttons[PAD[b]] = { pressed: value > 0.5, value }; };
const tap = (b: PadButton) => { press(b); frame(); press(b, 0); frame(); };
const key = (code: string, down: boolean) => keys.get(down ? "keydown" : "keyup")!.forEach(f => f({ code, target: null, preventDefault() {} }));
/** the map opened with the controller in hand */
const open = () => { press("View"); frame(); press("View", 0); screen.toggle(); frame(); };

beforeEach(() => setUp());
afterEach(() => { vi.unstubAllGlobals(); page.restore(); });

describe("the map's zoom on the triggers", () => {
  it("the right trigger zooms in and the left out, about the middle, the further pulled the faster", () => {
    open();
    const from = screen.view;
    expect(from).toMatchObject({ cx: 40000, cz: 50000 });
    press("RT", 0.5); run(0.5);
    const half = screen.view;
    press("RT", 0); run(1);
    expect(half.scale).toBeLessThan(from.scale);
    // (what was in the middle still is)
    expect(screen.view).toMatchObject({ cx: 40000, cz: 50000 });
    const rested = screen.view.scale;
    press("RT", 1); run(0.5);
    const full = screen.view.scale;
    press("RT", 0); run(1);
    expect(Math.log(rested / full)).toBeGreaterThan(1.6 * Math.log(from.scale / half.scale));
    const close = screen.view.scale;
    press("LT", 1); run(0.5); press("LT", 0); run(1);
    expect(screen.view.scale).toBeGreaterThan(close);
    expect(screen.view).toMatchObject({ cx: 40000, cz: 50000 });
  });

  it("is smooth: it gathers speed and sheds it, never a jump", () => {
    open();
    press("RT", 1);
    const steps: number[] = [];
    for (let i = 0; i < 40; i++) { const s = screen.view.scale; frame(); steps.push(Math.log(s / screen.view.scale)); }
    // (the first frame's step is a small part of the steady one, and each is no smaller than the last)
    expect(steps[0]!).toBeLessThan(steps[39]! * 0.3);
    for (let i = 1; i < 40; i++) expect(steps[i]!).toBeGreaterThanOrEqual(steps[i - 1]! - 1e-9);
    press("RT", 0);
    const after: number[] = [];
    for (let i = 0; i < 40; i++) { const s = screen.view.scale; frame(); after.push(Math.log(s / screen.view.scale)); }
    expect(after[0]!).toBeGreaterThan(0);
    expect(after[39]!).toBe(0);
  });

  it("stops at the closest and the furthest it goes, and then draws no more", () => {
    open();
    press("RT", 1); run(8);
    expect(screen.view.scale).toBe(0.6);
    const drawn = draws;
    run(1);
    expect(screen.view.scale).toBe(0.6);
    expect(draws).toBe(drawn);
    press("RT", 0); press("LT", 1); run(8);
    expect(screen.view.scale).toBe(50);
    press("LT", 0); run(1);
    expect(screen.view).toMatchObject({ cx: 40000, cz: 50000, scale: 50 });
  });

  it("the right stick zooms too: up in, down out", () => {
    open();
    const s0 = screen.view.scale;
    pad.axes[3] = -1; run(0.4); pad.axes[3] = 0; run(0.6);
    const s1 = screen.view.scale;
    expect(s1).toBeLessThan(s0);
    pad.axes[3] = 1; run(0.4); pad.axes[3] = 0; run(0.6);
    expect(screen.view.scale).toBeGreaterThan(s1);
  });
});

describe("moving over the map with the left stick", () => {
  /** pixels a second across the screen with the stick held at `push` for a second, after it's up to speed, at `scale` metres a pixel */
  const speed = (scale: number, push: number) => {
    setUp(); open();
    Object.assign(screen, { scale });
    pad.axes[0] = push; run(1);
    const a = screen.view.cx;
    run(1);
    return (screen.view.cx - a) / scale;
  };

  it("moves as fast across the screen at any zoom", () => {
    const near = speed(1.5, 1), far = speed(12, 1);
    // (the picture is 1000 × 600: so many of its shorter sides a second)
    expect(near).toBeCloseTo(PAN_SPEED * 600, 1);
    expect(far).toBeCloseTo(near, 6);
    // (north is up: pushed up, the view goes north)
    setUp(); open();
    pad.axes[1] = -1; run(0.5);
    expect(screen.view.cz).toBeLessThan(50000);
    expect(screen.view.cx).toBe(40000);
  });

  it("goes faster the further the stick's pushed: a light push creeps", () => {
    const light = speed(4, 0.4), full = speed(4, 1);
    expect(light).toBeGreaterThan(10);
    expect(light).toBeLessThan(full * 0.2);
  });

  it("eases in and out", () => {
    open();
    pad.axes[0] = 1;
    const steps: number[] = [];
    for (let i = 0; i < 40; i++) { const x = screen.view.cx; frame(); steps.push(screen.view.cx - x); }
    expect(steps[0]!).toBeLessThan(steps[39]! * 0.3);
    for (let i = 1; i < 40; i++) expect(steps[i]!).toBeGreaterThanOrEqual(steps[i - 1]! - 1e-9);
    pad.axes[0] = 0;
    const after: number[] = [];
    for (let i = 0; i < 60; i++) { const x = screen.view.cx; frame(); after.push(screen.view.cx - x); }
    // (it carries on a little, slower each frame, and comes to rest)
    expect(after[0]!).toBeGreaterThan(0);
    expect(after[0]!).toBeLessThan(steps[39]!);
    for (let i = 1; i < 60; i++) expect(after[i]!).toBeLessThanOrEqual(after[i - 1]!);
    expect(after[59]!).toBe(0);
  });

  it("never runs past the map's edges, and stops dead at them", () => {
    open();
    pad.axes[0] = -1; pad.axes[1] = -1;
    for (let i = 0; i < 600; i++) { frame(); expect(screen.view.cx).toBeGreaterThanOrEqual(0); expect(screen.view.cz).toBeGreaterThanOrEqual(0); }
    expect(screen.view).toMatchObject({ cx: 0, cz: 0 });
    // (let go at the edge: nothing left to slide with)
    pad.axes[0] = pad.axes[1] = 0; frame();
    const drawn = draws;
    run(0.5);
    expect(screen.view).toMatchObject({ cx: 0, cz: 0 });
    expect(draws).toBeLessThanOrEqual(drawn + 1);
    pad.axes[0] = 1; pad.axes[1] = 1; run(60);
    expect(screen.view).toMatchObject({ cx: 100000, cz: 100000 });
  });

  it("a stick pushed or a trigger pulled as the map comes up, at the wheel, does nothing until it's let go", () => {
    pad.axes[0] = 0.8; press("RT"); frame();
    press("View"); frame(); press("View", 0); screen.toggle();
    const from = screen.view;
    run(1);
    expect(screen.view).toEqual(from);
    // the stick let go and pushed again: it's the map's (the trigger, still down, still isn't)
    pad.axes[0] = 0; frame();
    pad.axes[0] = 0.8; run(0.5);
    expect(screen.view.cx).toBeGreaterThan(from.cx);
    expect(screen.view.scale).toBe(from.scale);
    press("RT", 0); frame();
    press("RT"); run(0.5);
    expect(screen.view.scale).toBeLessThan(from.scale);
  });

  it("draws only while something's moving", () => {
    open();
    run(0.5);
    const idle = draws;
    run(2);
    expect(draws).toBe(idle);
    pad.axes[0] = 1; run(0.5);
    expect(draws).toBeGreaterThan(idle + 20);
    pad.axes[0] = 0; run(2);
    const rest = draws;
    run(2);
    expect(draws).toBe(rest);
    // (and nothing at all once it's shut)
    tap("B");
    expect(screen.open).toBe(false);
    pad.axes[0] = 1; run(1);
    expect(draws).toBe(rest);
    expect(frames.length).toBe(0);
  });
});

describe("the crosshair's pull onto a mark", () => {
  const marks = [{ x: 0, z: 0 }, { x: 100, z: 0 }, { x: 0, z: 400 }];
  it("takes the nearest mark within reach, and none beyond it", () => {
    // (at 4 m a pixel a reach of 26 pixels is 104 m)
    expect(magnet(marks, 30, 10, 4)).toBe(0);
    expect(magnet(marks, 70, 10, 4)).toBe(1);
    expect(magnet(marks, 0, 300, 4)).toBe(2);
    expect(magnet(marks, 0, 290, 4)).toBe(-1);
    expect(magnet(marks, 210, 0, 4)).toBe(-1);
    // (closer in, the same marks are further apart on the screen: out of reach)
    expect(magnet(marks, 30, 10, 1)).toBe(-1);
    expect(magnet(marks, 20, 10, 1)).toBe(0);
    expect(magnet([], 0, 0, 4)).toBe(-1);
    expect(magnet(marks, 30, 10, 4, 5)).toBe(-1);
  });
  it("holds on to the one it has until another is clearly nearer", () => {
    expect(magnet(marks, 52, 0, 4)).toBe(1);
    expect(magnet(marks, 52, 0, 4, REACH, 0)).toBe(0);
    expect(magnet(marks, 62, 0, 4, REACH, 0)).toBe(1);
    // (and a little past its reach)
    expect(magnet(marks, 0, 280, 4, REACH, 2)).toBe(2);
    expect(magnet(marks, 0, 250, 4, REACH, 2)).toBe(-1);
  });
  it("on the map: moved near a mark the crosshair's on it and its place is picked; moved on, it lets go", () => {
    open();
    expect(screen.picked).toBe(-1);
    // the D-pad's first place, then off it to the east and back
    tap("Right"); run(1.2);
    expect(screen.picked).toBe(0);
    expect(screen.cursor).toEqual({ x: 20000, z: 10000 });
    pad.axes[0] = 0.6; run(0.5); pad.axes[0] = 0; run(1);
    const { cx, scale } = screen.view;
    expect((cx - 20000) / scale).toBeGreaterThan(REACH * 1.4);
    expect((26000 - cx) / scale).toBeGreaterThan(REACH);
    expect(screen.picked).toBe(-1);
    expect(screen.cursor).toEqual({ x: cx, z: 10000 });
    pad.axes[0] = -0.45;
    for (let i = 0; i < 400 && screen.picked < 0; i++) frame();
    pad.axes[0] = 0; run(1);
    expect(screen.picked).toBe(0);
    // (the view itself isn't dragged onto the mark: the crosshair leans)
    expect(Math.abs(screen.view.cx - 20000) / screen.view.scale).toBeGreaterThan(1);
    expect(Math.abs(screen.view.cx - 20000) / screen.view.scale).toBeLessThanOrEqual(REACH / 0.75 + 1);
    expect(screen.cursor).toEqual({ x: 20000, z: 10000 });
  });
  it("zooming keeps what the crosshair's on under it", () => {
    open();
    tap("Right"); run(1.2);
    pad.axes[0] = 0.3; run(0.25); pad.axes[0] = 0; run(1);
    expect(screen.picked).toBe(0);
    const before = screen.view, px = (20000 - before.cx) / before.scale;
    expect(Math.abs(px)).toBeGreaterThan(0.5);
    press("RT", 1); run(0.3); press("RT", 0); run(1);
    const after = screen.view;
    expect(after.scale).toBeLessThan(before.scale * 0.8);
    expect((20000 - after.cx) / after.scale).toBeCloseTo(px, 6);
    expect(screen.picked).toBe(0);
  });
});

describe("the icons under the crosshair", () => {
  const look = (cx: number, cz: number, scale: number) => { Object.assign(screen, { cx, cz, scale }); screen.draw(); };
  /** the stick nudged east: the crosshair looks at what's under it */
  const nudge = () => { pad.axes[0] = 0.2; frame(); frame(); pad.axes[0] = 0; run(1); };

  it("only an icon that shows is picked: the lesser places only once you're close enough to see them", () => {
    setUp(XBOX, 200); open();
    // (the Souq shows from 75 m a pixel in, the Towers from anywhere)
    look(26000 - 200, 10000, 90); nudge();
    expect(inside().icons.map(i => PLACES[i.m]!.name)).toEqual(["Kuwait Towers"]);
    expect(screen.picked).toBe(-1);
    look(20000 - 200, 10000, 90); nudge();
    expect(screen.picked).toBe(0);
    look(26000 - 200, 10000, 50); nudge();
    expect(screen.picked).toBe(1);
  });
  it("the crosshair opens round the icon it's on, and closes off it", () => {
    open();
    expect(inside().grip).toBe(0);
    tap("Right"); run(1.2);
    expect(inside().grip).toBe(1);
    pad.axes[1] = 1; run(0.5); pad.axes[1] = 0; run(1);
    expect(screen.picked).toBe(-1);
    expect(inside().grip).toBe(0);
  });
  it("a place you're standing by is kept hold of, its icon beside your arrow, however you zoom", () => {
    screen.you = { x: 20100, z: 10000, heading: 0 };
    open();
    tap("Right"); run(1.2);
    expect(screen.picked).toBe(0);
    press("RT", 1); run(0.8); press("RT", 0); run(1);
    expect(screen.picked).toBe(0);
    press("LT", 1); run(1.6); press("LT", 0); run(1);
    expect(screen.picked).toBe(0);
    expect(screen.view.cx).toBeCloseTo(20000, 3);
  });
  it("LB and RB, or Q and E, go through the list's groups: only that group's places and icons are left, and the D-pad keeps to them", () => {
    open();
    const lines = () => inside().rows.map(b => !b.hidden);
    expect(lines()).toEqual([true, true, true]);
    tap("RB");
    expect(inside().group).toBe("landmark");
    expect(lines()).toEqual([true, false, false]);
    tap("RB");
    expect(inside().group).toBe("shop");
    expect(lines()).toEqual([false, true, false]);
    tap("Right"); run(1);
    expect(screen.picked).toBe(1);
    tap("Right"); tap("Left"); run(1);
    expect(screen.picked).toBe(1);
    look(23000, 10000, 40);
    expect(inside().icons.map(i => PLACES[i.m]!.name)).toEqual(["Souq"]);
    tap("LB"); tap("LB");
    expect(inside().group).toBe("");
    expect(lines()).toEqual([true, true, true]);
    key("KeyQ", true); frame(); key("KeyQ", false); frame();
    expect(inside().group).toBe("town");
    key("KeyE", true); frame(); key("KeyE", false); frame();
    expect(inside().group).toBe("");
  });
  it("the left stick pressed, or L, unfolds the legend and folds it away", () => {
    open();
    tap("LS");
    expect(inside().legend.classList.contains("open")).toBe(true);
    key("KeyL", true); frame(); key("KeyL", false); frame();
    expect(inside().legend.classList.contains("open")).toBe(false);
  });
  it("what's picked has its icon on its card, with its name and what it is", () => {
    open();
    tap("Right"); run(1.2);
    const card = inside().pop;
    expect(card.classList.contains("show")).toBe(true);
    const pic = card.querySelector("canvas.mapicon")!;
    expect(pic.ops.filter(o => o.kind === "image").length).toBe(1);
    expect(card.textContent).toContain("Kuwait Towers");
    expect(card.textContent).toContain("Landmark");
    // a bare spot: the pin
    tap("B"); setUp(); open(); tap("A");
    const pin = inside().pop.querySelector("canvas.mapicon");
    // (A made it where you're going: its card is up too)
    expect(pin!.ops.length).toBeGreaterThan(3);
    expect(pin!.ops.some(o => o.kind === "image")).toBe(false);
  });
});

describe("a place the map marks that isn't on the list", () => {
  it("is picked by its icon and made where you're going like the rest", () => {
    setUp(XBOX, 50, [{ id: "airport", kind: "airport", name: "Kuwait International Airport", label: "Kuwait Airport", x: 30000, z: 30000, rank: 0 }]);
    open();
    Object.assign(screen, { cx: 29900, cz: 30000, scale: 20 }); screen.draw();
    pad.axes[0] = 0.2; frame(); frame(); pad.axes[0] = 0; run(1);
    expect(screen.picked).toBe(-1);
    expect(screen.cursor).toEqual({ x: 30000, z: 30000 });
    expect(inside().pop.textContent).toContain("Kuwait International Airport");
    tap("A");
    expect(going).toEqual([{ x: 30000, z: 30000, name: "Kuwait International Airport" }]);
    // off it and back: A there clears it
    pad.axes[1] = 1; run(0.4); pad.axes[1] = 0; run(1);
    expect(inside().pop.classList.contains("show")).toBe(false);
    pad.axes[1] = -0.5;
    for (let i = 0; i < 300 && !inside().pop.classList.contains("show"); i++) frame();
    pad.axes[1] = 0; run(1);
    tap("A");
    expect(going[1]).toBeNull();
  });
});

describe("A sets where you're going, X held goes there", () => {
  it("A on open land makes the spot under the crosshair where you're going, and A again clears it; the map stays up", () => {
    const ways: number[] = [];
    screen.wayTo = () => { ways.push(1); return { pts: [[40000, 50000], [41000, 50000], [44000, 53000]], length: 5243 }; };
    open();
    pad.axes[0] = 1; run(0.4); pad.axes[0] = 0; run(1);
    const { cx, cz } = screen.view;
    tap("A");
    expect(going).toEqual([{ x: cx, z: cz, name: "The spot you picked" }]);
    expect(screen.dest).toEqual(going[0]);
    expect(screen.open).toBe(true);
    expect(ways.length).toBe(1);
    run(0.5);
    tap("A");
    expect(going.length).toBe(2);
    expect(going[1]).toBeNull();
    expect(screen.dest).toBeNull();
    expect(screen.open).toBe(true);
    expect(went).toEqual([]);
  });

  it("A on a mark makes that place where you're going; A again there clears it", () => {
    open();
    tap("Right"); tap("Right"); run(1.2);
    expect(screen.picked).toBe(1);
    tap("A");
    expect(going).toEqual([{ x: 26000, z: 10000, name: "Souq" }]);
    // (away to another place and back: it's still where you're going until A is pressed on it)
    tap("Left"); run(1.2);
    expect(screen.picked).toBe(0);
    expect(screen.dest?.name).toBe("Souq");
    tap("Right"); run(1.2);
    tap("A");
    expect(going[going.length - 1]).toBeNull();
    expect(going.length).toBe(2);
  });

  it("a spot set as where you're going is found again by the crosshair: A there clears it, A elsewhere moves it", () => {
    open();
    tap("A");
    expect(screen.dest).toMatchObject({ x: 40000, z: 50000 });
    pad.axes[1] = 1; run(0.6); pad.axes[1] = 0; run(1);
    tap("A");
    expect(going.length).toBe(2);
    expect(screen.dest!.z).toBeGreaterThan(52000);
    const z = screen.dest!.z;
    pad.axes[1] = -0.5; run(0.2); pad.axes[1] = 0; run(1);
    pad.axes[1] = 0.45;
    for (let i = 0; i < 400 && Math.abs(screen.cursor.z - z) > 1e-6; i++) frame();
    pad.axes[1] = 0; run(1);
    expect(screen.cursor.z).toBe(z);
    tap("A");
    expect(screen.dest).toBeNull();
  });

  it("A over the sea sets nothing", () => {
    open();
    pad.axes[0] = 1; run(3); pad.axes[0] = 0; run(1);
    expect(screen.view.cx).toBeGreaterThan(60000);
    tap("A");
    expect(going).toEqual([]);
    expect(screen.dest).toBeNull();
    expect(screen.open).toBe(true);
  });

  it("X goes there only once it's been held, and never from a tap", () => {
    open();
    tap("Right"); run(1.2);
    tap("X");
    press("X"); run(HOLD - 0.15); press("X", 0); run(1);
    expect(went).toEqual([]);
    expect(screen.open).toBe(true);
    // (let go and pressed again: the count starts again)
    press("X"); run(HOLD - 0.15); press("X", 0); frame(); press("X"); run(HOLD - 0.15);
    expect(went).toEqual([]);
    run(0.3);
    expect(went).toEqual([[20000, 10000, "Kuwait Towers"]]);
    expect(screen.open).toBe(false);
    expect(going).toEqual([]);
  });

  it("X still down from before the map came up doesn't count, and with nothing picked it's the spot under the crosshair", () => {
    press("X"); frame();
    press("View"); frame(); press("View", 0); screen.toggle();
    run(HOLD * 3);
    expect(went).toEqual([]);
    press("X", 0); frame();
    press("X"); run(HOLD + 0.1);
    expect(went).toEqual([[40000, 50000, "The spot you picked"]]);
  });

  it("the D-pad steps through the list, the view gliding there with no jump", () => {
    open();
    press("Right"); frame(); press("Right", 0);
    expect(screen.picked).toBe(0);
    const far = Math.hypot(20000 - 40000, 10000 - 50000);
    let last = far, biggest = 0;
    for (let i = 0; i < 90; i++) { frame(); const d = Math.hypot(20000 - screen.view.cx, 10000 - screen.view.cz); expect(d).toBeLessThanOrEqual(last + 1e-9); biggest = Math.max(biggest, last - d); last = d; }
    expect(screen.view).toMatchObject({ cx: 20000, cz: 10000 });
    expect(biggest).toBeLessThan(far * 0.12);
    tap("Left"); run(1.2);
    expect(screen.picked).toBe(2);
    tap("Down"); run(1.2);
    expect(screen.picked).toBe(0);
    // the right stick pressed: back to where you are
    tap("RS"); run(1.2);
    expect(screen.view).toMatchObject({ cx: 40000, cz: 50000 });
  });

  it("B shuts it", () => {
    open();
    tap("B");
    expect(screen.open).toBe(false);
  });
});

describe("the keys on the map", () => {
  it("WASD and the arrows move it, + and − zoom it, Enter sets where you're going, Escape shuts it", () => {
    screen.toggle(); frame();
    const s0 = screen.view.scale;
    key("KeyD", true); run(0.5); key("KeyD", false); run(1);
    expect(screen.view.cx).toBeGreaterThan(40000);
    key("ArrowUp", true); run(0.5); key("ArrowUp", false); run(1);
    expect(screen.view.cz).toBeLessThan(50000);
    key("Equal", true); run(0.4); key("Equal", false); run(1);
    expect(screen.view.scale).toBeLessThan(s0);
    key("Minus", true); run(0.8); key("Minus", false); run(1);
    expect(screen.view.scale).toBeGreaterThan(s0);
    const { cx, cz } = screen.view;
    key("Enter", true); frame(); key("Enter", false); frame();
    expect(going).toEqual([{ x: cx, z: cz, name: "The spot you picked" }]);
    key("KeyC", true); frame(); key("KeyC", false); run(1.2);
    expect(screen.view).toMatchObject({ cx: 40000, cz: 50000 });
    key("KeyG", true); run(HOLD - 0.2); key("KeyG", false); run(0.5);
    expect(went).toEqual([]);
    key("Escape", true); frame(); key("Escape", false); frame();
    expect(screen.open).toBe(false);
  });
});

describe("the game's own controls while the map's up", () => {
  const busy = () => { pad.axes = [0.9, -0.8, 0.7, 0.6]; for (const b of ["RT", "LT", "A", "X", "RB", "LS"] as const) press(b); };
  it("get nothing: no walking, no looking round, no pedals, no jump or punch", () => {
    open();
    busy();
    for (let i = 0; i < 30; i++) {
      const ctl = frame();
      for (const [k, v] of Object.entries(ctl)) if (k !== "device") expect([k, v]).toEqual([k, typeof v === "number" ? 0 : false]);
      expect(ctl.device).toBe("controller");
    }
  });
  it("get them again once it's shut and they've been let go: not what was still held for the map, nor the press that shut it", () => {
    open();
    busy();
    run(0.2);
    press("A", 0); press("X", 0); frame();
    press("B"); frame(); frame();
    expect(screen.open).toBe(false);
    // (the triggers and the sticks still held: nobody's; one let go is the game's again, the rest wait)
    for (let k = 0; k < 30; k++) expect(frame()).toMatchObject({ moveX: 0, moveY: 0, lookX: 0, sprint: false, aim: 0, jump: false });
    expect(input.padValue("RT")).toBe(0);
    press("RT", 0); frame(); press("RT", 1);
    expect(frame()).toMatchObject({ moveX: 0, sprint: true, aim: 0 });
    press("LT", 0); pad.axes = [0, 0, 0, 0]; frame();
    busy(); press("A", 0);
    const ctl = frame();
    expect(ctl.moveX).toBeGreaterThan(0.5);
    expect(ctl.moveY).toBeGreaterThan(0.5);
    expect(ctl.lookX).toBeGreaterThan(0);
    expect(ctl.sprint).toBe(true);
    expect(ctl.aim).toBeGreaterThan(0.9);
    expect(ctl.jump).toBe(false);
  });
  it("a pedal held since before the map came up is still the game's when it shuts", () => {
    press("RT"); frame();
    open();
    run(0.3);
    press("B"); frame(); press("B", 0); frame();
    expect(screen.open).toBe(false);
    expect(frame().sprint).toBe(true);
    expect(input.padValue("RT")).toBe(1);
  });
  it("the button or the key that shuts it is spent before the game is let go: it shuts a frame after the press", () => {
    for (const shut of [() => press("B"), () => key("Escape", true)]) {
      open();
      shut();
      // the frame of the press: the game reads its buttons after the map has, and must still find the map up
      input.poll();
      screen.control(input);
      expect(screen.open).toBe(true);
      expect(input.padTapped("B") || input.tapped("Escape")).toBe(true);
      input.endFrame();
      // the next: it shuts, and the press is no longer new
      input.poll();
      screen.control(input);
      expect(screen.open).toBe(false);
      expect(input.padTapped("B") || input.tapped("Escape")).toBe(false);
      input.endFrame();
      press("B", 0); key("Escape", false); frame();
    }
  });

  it("whatever is added to the controls later is held back too", () => {
    const ctl = withheld({ moveX: 1, steer: -0.4, sprint: true, horn: true, signal: -1, device: "controller" as const });
    expect(ctl).toEqual({ moveX: 0, steer: 0, sprint: false, horn: false, signal: 0, device: "controller" });
  });
});

describe("the buttons shown", () => {
  it("a PlayStation controller is known by its id, however the browser words it; an Xbox one isn't taken for one", () => {
    for (const id of [DUALSENSE, "Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)", "DUALSHOCK 4 Wireless Controller", "054c-05c4-Wireless Controller", "Wireless Controller", "Sony PLAYSTATION(R)3 Controller"]) expect([id, padKind(id)]).toEqual([id, "playstation"]);
    for (const id of [XBOX, "Xbox 360 Controller (XInput STANDARD GAMEPAD)", "045e-02ea-Microsoft X-Box One S pad", "Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)", ""]) expect([id, padKind(id)]).toEqual([id, "xbox"]);
  });

  it("PlayStation's are its shapes and L2 / R2, Xbox's its letters and LT / RT", () => {
    const names = { A: "Cross", B: "Circle", X: "Square", Y: "Triangle" };
    for (const [b, shape] of Object.entries(names)) {
      expect(padIconFor(b, "playstation")).toContain(`aria-label="${shape} button"`);
      expect(padIconFor(b, "playstation")).not.toContain("<text");
      expect(padIconFor(b, "xbox")).toContain(`>${b}</text>`);
    }
    for (const [b, ps] of [["LT", "L2"], ["RT", "R2"], ["LB", "L1"], ["RB", "R1"], ["LS", "L"], ["RS", "R"], ["R3", "R3"]]) {
      expect(padIconFor(b!, "playstation")).toContain(`>${ps}</text>`);
      expect(padIconFor(b!, "playstation")).not.toContain(`>${b === "R3" ? "RS" : b}</text>`);
    }
    expect(padIconFor("LT", "xbox")).toContain(">LT</text>");
    expect(padIconFor("R3", "xbox")).toContain(">RS</text>");
    expect(padIconFor("← →", "playstation")).toContain("D-pad");
    expect(padIconFor("View", "playstation")).toContain("Create button");
    expect(padIconFor("Menu", "playstation")).toContain("Options button");
  });

  it("the bar along the bottom is the controller's in hand, or the keys', and gone on a touch screen", () => {
    open();
    const bar = inside().hints;
    expect(bar.hidden).toBe(false);
    for (const t of [">LT</text>", ">RT</text>", ">A</text>", ">X</text>", "Set destination", "Hold: go there", "Zoom", "Move", "Close"]) expect(bar.innerHTML).toContain(t);
    expect(inside().cross).toBe(true);
    // the keys used: their hints
    key("KeyW", true); frame(); key("KeyW", false); frame();
    for (const t of ["<kbd>WASD</kbd>", "<kbd>Enter</kbd>", "<kbd>Tab</kbd>", "<kbd>Scroll</kbd>"]) expect(bar.innerHTML).toContain(t);
    expect(bar.innerHTML).not.toContain("<svg");
    // a PlayStation controller: its own
    setUp(DUALSENSE); open();
    const ps = inside().hints.innerHTML;
    for (const t of ["Cross button", "Square button", "Circle button", "Triangle button", ">L2</text>", ">R2</text>"]) expect(ps).toContain(t);
    for (const t of [">LT</text>", ">RT</text>", ">A</text>", ">X</text>"]) expect(ps).not.toContain(t);
    // on the crosshair's own destination, A is the way to clear it
    tap("A");
    expect(inside().hints.innerHTML).toContain("Clear destination");
    tap("A");
    expect(inside().hints.innerHTML).not.toContain("Clear destination");
    // a finger on the map: no bar, no crosshair
    inside().canvas.listeners.get("pointerdown")![0]!({ pointerType: "touch", pointerId: 1, offsetX: 300, offsetY: 300, clientX: 300, clientY: 300 });
    expect(inside().hints.hidden).toBe(true);
    expect(inside().cross).toBe(false);
    expect(mapHints("touch")).toEqual([]);
  });

  it("how far, in words", () => {
    expect([farText(4), farText(348), farText(994), farText(1000), farText(4230), farText(99940), farText(112400)]).toEqual(["10 m", "350 m", "990 m", "1.0 km", "4.2 km", "99.9 km", "112 km"]);
  });
});

describe("a click and a tap on the map", () => {
  const point = (type: string, x: number, y: number, pointerType = "mouse") => inside().canvas.listeners.get(type)!.forEach(f => f({ pointerType, pointerId: 1, button: 0, offsetX: x, offsetY: y, clientX: x, clientY: y }));
  const click = (x: number, y: number, pointerType = "mouse") => { point("pointerdown", x, y, pointerType); point("pointerup", x, y, pointerType); };
  /** where a point of the world is on the 1000 × 600 picture */
  const at = (x: number, z: number): [number, number] => [500 + (x - screen.view.cx) / screen.view.scale, 300 + (z - screen.view.cz) / screen.view.scale];

  it("over an icon it's a hand with the place's name, crosshair up or not, and the crosshair stays where it was", () => {
    open(); Object.assign(screen, { cx: 23000, cz: 10000, scale: 60 }); screen.draw();
    expect(inside().cross).toBe(true);
    const was = { ...screen.cursor }, [x, y] = [inside().canvas.clientWidth / 2 - 50, inside().canvas.clientHeight / 2], style = inside().canvas.style as unknown as { cursor: string };
    point("pointermove", x, y);
    expect(style.cursor).toBe("pointer");
    expect((inside().canvas as unknown as { title: string }).title).toBe("Kuwait Towers");
    expect(screen.cursor).toEqual(was);
    point("pointermove", x, y + 150);
    expect(style.cursor).toBe("");
  });
  it("a click on a mark picks it, on open land makes that where you're going, on the sea neither", () => {
    screen.toggle(); frame();
    Object.assign(screen, { scale: 60, cx: 23000, cz: 10000 });
    screen.draw();
    click(...at(20040, 10030));
    expect(screen.picked).toBe(0);
    expect(going).toEqual([]);
    key("Enter", true); frame(); key("Enter", false); frame();
    expect(going).toEqual([{ x: 20000, z: 10000, name: "Kuwait Towers" }]);
    click(...at(30000, 20000));
    expect(screen.picked).toBe(-1);
    expect(going[1]).toMatchObject({ x: 30000, z: 20000 });
    click(...at(65000, 10000));
    expect(going.length).toBe(2);
    expect(screen.open).toBe(true);
  });

  it("a tap picks a mark from a thumb's width, and on open land only picks the spot: its card has the button", () => {
    screen.toggle(); frame();
    Object.assign(screen, { scale: 60, cx: 23000, cz: 10000 });
    screen.draw();
    click(...at(21800, 10000), "touch");
    expect(screen.picked).toBe(0);
    click(...at(30000, 20000), "touch");
    expect(screen.picked).toBe(-1);
    expect(going).toEqual([]);
    expect(screen.cursor).toEqual({ x: 30000, z: 20000 });
    // a drag is not a tap
    point("pointerdown", 400, 300, "touch"); point("pointermove", 460, 300, "touch"); point("pointerup", 460, 300, "touch");
    expect(going).toEqual([]);
    expect(screen.view.cx).toBeCloseTo(23000 - 60 * 60, 6);
  });
});

describe("the mouse and the controller by turns", () => {
  const mouse = (type: string, x: number, y: number) => inside().canvas.listeners.get(type)!.forEach(f => f({ pointerType: "mouse", pointerId: 1, button: 0, offsetX: x, offsetY: y, clientX: x, clientY: y }));

  it("A pressed with the mouse last used means the crosshair's spot, not the mouse's", () => {
    key("KeyZ", true); key("KeyZ", false);
    screen.toggle(); frame();
    mouse("pointermove", 100, 500);
    expect(screen.cursor).not.toEqual({ x: 40000, z: 50000 });
    tap("A");
    expect(going).toEqual([{ x: 40000, z: 50000, name: "The spot you picked" }]);
  });
  it("X held over the sea says so, and takes its ring away again", () => {
    open();
    Object.assign(screen, { cx: 80000, cz: 50000 });
    press("X"); run(HOLD + 0.1);
    expect(inside().note.textContent).toMatch(/can't go there/);
    press("X", 0); run(0.5);
    expect(inside().pop.style["--held"]).toBe("0%");
    expect(inside().canvas.ops.some(o => (o as { colour?: string }).colour === "#ffd678")).toBe(false);
    const drawn = draws;
    run(0.5);
    expect(draws).toBe(drawn);
  });
  it("another make of controller taking over brings its own buttons; pulled out, the keys' come back and the crosshair goes", () => {
    open();
    expect(inside().hints.innerHTML).toContain("A button");
    const first = pad, second = gamepad(DUALSENSE);
    second.index = 1;
    let pads: (Pad | null)[] = [first, second];
    vi.stubGlobal("navigator", { getGamepads: () => pads });
    pad = second;
    tap("Right"); run(0.2);
    expect(inside().hints.innerHTML).toContain("Cross button");
    pads = [null, null];
    keys.get("gamepaddisconnected")!.forEach(f => f({ gamepad: second }));
    frame(); frame();
    expect(inside().cross).toBe(false);
    expect(inside().hints.innerHTML).toContain("<kbd>Enter</kbd>");
  });
});

describe("the list over the picture", () => {
  it("you, a place picked and the crosshair come to the middle of what it leaves clear", () => {
    const side = (inside() as unknown as { side: El }).side;
    inside().canvas.rect = { left: 0, top: 0, width: 1000, height: 600 };
    side.rect = { left: 0, top: 360, width: 1000, height: 240 };
    open();
    const { cz, scale } = screen.view;
    // (the clear part is 360 high: its middle at 180, not 300)
    expect((50000 - cz) / scale + 300).toBeCloseTo(180, 6);
    tap("Right"); run(1.2);
    expect(screen.picked).toBe(0);
    expect((10000 - screen.view.cz) / screen.view.scale + 300).toBeCloseTo(180, 6);
    // zoomed about it: it stays there
    press("RT"); run(0.4); press("RT", 0); run(1);
    expect((10000 - screen.view.cz) / screen.view.scale + 300).toBeCloseTo(180, 3);
    expect(screen.picked).toBe(0);
  });
  it("shut, the map keeps no big canvas", () => {
    open();
    expect(inside().canvas.width).toBe(1000);
    tap("B");
    expect(screen.open).toBe(false);
    expect(inside().canvas.width).toBe(0);
  });
});

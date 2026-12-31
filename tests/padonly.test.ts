import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Input, PAD, type PadButton } from "../src/engine/core/Input";
import { FollowCamera, nextOf } from "../src/engine/core/FollowCamera";
import { runCarScreen } from "../src/playground/drive/carScreenView";
import type { Drive } from "../src/playground/drive/Drive";
import { CarScreen, STARTERS, type TubeEvents } from "../src/playground/ui/CarScreen";
import { CONTROLS } from "../src/playground/ui/controls";
import { handIcon, handWord, holdPad } from "../src/playground/ui/padIcons";
import { DoorPrompt } from "../src/world/real/interiors/prompt";
import { Lift } from "../src/world/real/interiors/lift";
import { El, installDom } from "./helpers/fakeDom";

/** The whole game with a controller and nothing else: no key, no mouse, no touch. */
const DUALSENSE = "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)";
type Pad = { id: string; index: number; connected: boolean; mapping: string; axes: number[]; buttons: { pressed: boolean; value: number }[] };
const gamepad = (id = DUALSENSE): Pad => ({ id, index: 0, connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })) });

let page: ReturnType<typeof installDom>, pad: Pad, input: Input, heard: Map<string, ((e: unknown) => void)[]>, pads: (Pad | null)[];
const press = (b: PadButton, on = true) => { pad.buttons[PAD[b]] = { pressed: on, value: on ? 1 : 0 }; };
beforeEach(() => {
  page = installDom(1); pad = gamepad(); pads = [pad]; heard = new Map();
  const add = (t: string, f: (e: unknown) => void) => { heard.set(t, [...(heard.get(t) ?? []), f]); };
  vi.stubGlobal("window", { addEventListener: add, innerWidth: 1280, innerHeight: 720, focus: () => {} });
  vi.stubGlobal("navigator", { getGamepads: () => pads });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  const P = El.prototype as unknown as Record<string, unknown>;
  P.focus ??= () => {}; P.blur ??= () => {};
  P.click = function (this: El) { this.listeners.get("click")?.forEach(f => f({ preventDefault() {}, stopPropagation() {} })); };
  input = new Input(page.stage as unknown as HTMLElement);
});
afterEach(() => { page.restore(); vi.unstubAllGlobals(); });

describe("every control", () => {
  /** done another way with a controller: where */
  const ELSEWHERE: Record<string, [group: string, what: RegExp]> = {
    "Playing online: who's in the session, and their ping": ["Anywhere", /^Menu/],
    "Use what's to hand from your pocket; held, see what there is (1 to 4 use one at once)": ["On foot", /^Use what's to hand from your pocket/], "Your last gesture (a wave to start with); held, choose one": ["On foot", /^Your last gesture/],
    "Guard: up just as a punch comes, it's turned aside; with a way to go, a step aside; held near the police, hands up; tapped by a wall, keep close along it; carrying something, put it down; hanging from an edge, let go": ["On foot", /^Guard/],
    "Greet whoever's in front of you, or a whole diwaniya as you come in": ["On foot", /greet them/], "Ask them the way": ["On foot", /ask them the way/], "Say sorry, or goodbye": ["On foot", /say sorry, or goodbye/],
    "Playing online: write to everybody": ["Anywhere", /the chat/],
    "The command centre: declare war, choose targets, jets and the HIMARS": ["Anywhere", /command centre/],
    "Fly over the map": ["Anywhere", /flying/], "Photo mode": ["Anywhere", /photo mode/], "Sound on or off": ["Anywhere", /settings/], "A fighter's list of controls on or off": ["Anywhere", /settings/], "The launch panel: the air base's Patriots, and the HIMARS at a target you pick on the map": ["Anywhere", /HIMARS' launches/],
    "Run (hold); tap it twice and hold to sprint": ["On foot", /^Run/], "Crouch, or stand up; at a run, slide": ["On foot", /^Crouch/], "Look round; double-click for mouse look, Esc lets go": ["On foot", /^Look round/],
    "Aim (hold); the right button with mouse look on": ["On foot", /^Aim/], "Bring a vehicle": ["On foot", /bring a vehicle/], "Swim faster, a crawl (hold); tap it twice and hold, flat out": ["In the water", /^Swim faster/],
    "Both held, standing still: a burnout; steer to swing the tail round, let go of S to launch": ["At the wheel", /burnout/], "Menu: settings, viewpoints, controls": ["Anywhere", /^Menu/], "Faster": ["Flying", /^Faster/],
    "A fighter's next weapon: cannon, missile, bomb": ["Flying a plane", /wheels up: the next weapon$/],
  };
  it("on the keyboard has its way on a controller", () => {
    const none: string[] = [];
    for (const g of CONTROLS.keyboard) {
      if (g.title === "Map" || g.title === "Phone") continue;
      for (const [, what] of g.controls) {
        const [group, like] = ELSEWHERE[what] ?? [g.title, null];
        const there = CONTROLS.controller.find(c => c.title === group)!.controls;
        // (the same words; or what comes first in them)
        if (!there.some(([, w]) => (like ? like.test(w) : w === what || w.startsWith(`${what};`) || w.startsWith(`${what} (`)))) none.push(`${g.title}: ${what}`);
      }
    }
    // photo mode's are a list of their own, short words: the ones that differ
    expect(none.filter(n => n !== "Photo mode: Next look")).toEqual([]);
    expect(CONTROLS.controller.find(g => g.title === "Photo mode")!.controls.some(([, w]) => w === "Look")).toBe(true);
  });
  it("for the phone and the map: as much on one as on the other", () => {
    for (const t of ["Phone", "Map"]) expect(CONTROLS.controller.find(g => g.title === t)!.controls.length, t).toBeGreaterThanOrEqual(4);
  });
});

describe("the car's YouTube, at the wheel", () => {
  let screen: CarScreen, played: (string | null)[], on: TubeEvents;
  const drive = { driving: true, dashAt: () => null } as unknown as Drive, cam = new THREE.PerspectiveCamera();
  /** a frame, and what the car had of it (it's asked first, as in the game) */
  const frame = (going = true) => { input.poll(); const car = { left: input.padTapped("Left"), right: input.padTapped("Right"), hazards: input.padTapped("Down"), handbrake: input.padHeld("A") }; runCarScreen(screen, drive, cam, input, going, false); input.endFrame(); return car; };
  const tap = (b: PadButton) => { press(b); const car = frame(); press(b, false); frame(); return car; };
  const lit = () => { const out: string[] = [], walk = (e: El) => { if (e.classList.contains("at")) out.push(e.textContent); e.children.forEach(walk); }; walk(page.stage); return out; };
  beforeEach(() => {
    played = [];
    screen = new CarScreen(page.stage as unknown as HTMLElement, async (_m, first, e) => { on = e; played.push(first.video); return { load: p => { played.push(p.video); }, play() {}, pause() {}, step() {}, volume() {}, title: () => "Something" }; });
    frame(); press("RS"); frame(); press("RS", false); frame();
  });
  it("opens, is moved about, and plays something, with nothing pasted", async () => {
    tap("Up");
    expect(screen.open).toBe(true); expect(lit()).toEqual([STARTERS[0]!.title]);
    tap("Down"); expect(lit()).toEqual([STARTERS[1]!.title]);
    tap("Up"); tap("Up"); expect(lit()).toEqual(["Previous"]);
    tap("Right"); expect(lit()).toEqual(["Next"]);
    tap("Down"); expect(lit()).toEqual([STARTERS[0]!.title]);
    tap("A"); await new Promise(r => setTimeout(r, 0));
    expect(played).toEqual([STARTERS[0]!.video]);
    on.playing(); expect(screen.open).toBe(false); expect(lit()).toEqual([]); frame();
    // (what they've played is first, and not there twice)
    tap("Up"); expect(screen.kept).toHaveLength(1); expect(lit()).toEqual(["Something"]);
  });
  it("can be got all the way down, and closed", () => {
    tap("Up");
    for (let i = 0; i < 20; i++) tap("Down");
    expect(lit()).toEqual([STARTERS[STARTERS.length - 1]!.title]);
    tap("B"); expect(screen.open).toBe(false); expect(lit()).toEqual([]);
  });
  it("has the D-pad and A to itself while it's up, and the car has them back after, but not the press that closed it", async () => {
    expect(tap("Left")).toMatchObject({ left: true }); expect(tap("A")).toMatchObject({ handbrake: true });
    tap("Up");
    for (const b of ["Left", "Right", "Down", "A"] as const) expect(tap(b), b).toEqual({ left: false, right: false, hazards: false, handbrake: false });
    await new Promise(r => setTimeout(r, 0));
    // A still down as the video starts and the panel goes
    press("A"); frame(); on.playing(); frame();
    expect(frame().handbrake).toBe(false);
    press("A", false); frame();
    expect(tap("A")).toMatchObject({ handbrake: true }); expect(tap("Left")).toMatchObject({ left: true });
  });
  it("lets go of them when the menu comes over it", () => {
    tap("Up"); frame(false);
    press("A"); input.poll(); expect(input.padTapped("A")).toBe(true);
  });
  it("every starter is a video's id, once", () => {
    expect(STARTERS.length).toBeGreaterThan(5); expect(new Set(STARTERS.map(s => s.video)).size).toBe(STARTERS.length);
    for (const s of STARTERS) expect(s.video).toMatch(/^[\w-]{11}$/);
  });
});

describe("in a lift", () => {
  it("the D-pad goes up and down the floors, no further than there are", () => {
    const l = new Lift({ x: 0, z: 0, yaw: 0, w: 1.6, d: 1.6, nx: 0, nz: 1 }, [0, 3.2, 6.4, 9.6], { addBoxes: () => ({}), moveKinematic() {}, teleport() {}, remove() {} }, {} as never, null);
    const at = { x: 0, y: 0, z: 0 }, say = () => l.say(at, { x: 0, z: 1 });
    expect(say()).toBe("choose a floor");
    l.step(-1); expect(say()).toContain("floor G");
    for (let i = 0; i < 9; i++) l.step(1);
    expect(say()).toContain("floor 3");
    l.step(-1); expect(say()).toContain("floor 2");
  });
});

describe("the prompts", () => {
  it("draw the buttons of the controller in hand", () => {
    const el = () => page.stage.children.at(-1)!.innerHTML, p = new DoorPrompt(page.stage as unknown as HTMLElement);
    holdPad(DUALSENSE); p.show("open the door", "controller"); expect(el()).toContain("Triangle"); expect(handWord("RT")).toBe("R2");
    p.show("choose a floor", "controller"); expect(el()).toContain("D-pad up and down");
    holdPad("Xbox 360 Controller (XInput STANDARD GAMEPAD)"); p.show("choose a floor", "controller"); p.show("open the door", "controller");
    expect(el()).toContain("Y button"); expect(handWord("RT")).toBe("RT"); expect(handIcon("A")).toContain("A button");
    holdPad(""); expect(handWord("A")).toBe("A");
  });
});

describe("the camera", () => {
  it("goes round three distances, from wherever the wheel left it", () => {
    let v = 1; const seen: number[] = [];
    for (let i = 0; i < 6; i++) seen.push(v = nextOf([0.7, 1, 1.6], v));
    expect(seen).toEqual([1.6, 0.7, 1, 1.6, 0.7, 1]);
    expect(nextOf([0.7, 1, 1.6], 3.9)).toBe(0.7); expect(nextOf([0.7, 1, 1.6], 0.45)).toBe(0.7);
    const f = new FollowCamera(new THREE.PerspectiveCamera(), null as never) as unknown as { zoom: number; zoomNext(): void };
    f.zoom = 1; f.zoomNext(); expect(f.zoom).toBe(1.6);
  });
});

describe("the controller itself", () => {
  const event = (t: string, g: Pad) => heard.get(t)!.forEach(f => f({ gamepad: g }));
  it("says whether it was being played with when it goes, and nothing's left held", () => {
    const told: unknown[] = []; input.onPad = (n, on, using) => told.push([n, on, using]);
    press("RT"); input.poll(); expect(input.padHeld("RT")).toBe(true);
    pads = [null]; event("gamepaddisconnected", pad); input.poll();
    expect(told).toEqual([["PlayStation controller", false, true]]); expect(input.padHeld("RT")).toBe(false); expect(input.lastDevice).toBe("keyboard");
    pads = [pad]; press("RT", false); event("gamepadconnected", pad); input.poll(); press("A"); input.poll();
    expect(input.padTapped("A")).toBe(true); expect(input.lastDevice).toBe("controller");
  });
  it("one that's only lying there isn't", () => {
    const told: unknown[] = []; input.onPad = (_n, _on, using) => told.push(using);
    input.poll(); pads = [null]; event("gamepaddisconnected", pad); expect(told).toEqual([false]);
  });
  it("the browser not knowing its buttons is noticed", () => {
    event("gamepadconnected", { ...pad, mapping: "" }); expect(input.known).toBe(false);
    event("gamepadconnected", pad); expect(input.known).toBe(true);
  });
});

import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Phone } from "../src/engine/phone/Phone";
import type { PadNews } from "../src/engine/phone/PhoneUI";
import { fakePage } from "./helpers/phone";

/** the controller and the keys as the game's Input gives them, held by hand */
class Held {
  keys = new Set<string>(); pads = new Set<string>(); newKeys = new Set<string>(); newPads = new Set<string>();
  sticks = { R: { x: 0, y: 0, m: 0 }, L: { x: 0, y: 0, m: 0 } }; triggers: Record<string, number> = {};
  controller = true; padId = "Xbox Wireless Controller"; lastDevice = "controller";
  keyHeld(k: string) { return this.keys.has(k); } padHeld(b: string) { return this.pads.has(b); }
  tapped(k: string) { return this.newKeys.has(k); } padTapped(b: string) { return this.newPads.has(b); }
  padStick(s: "L" | "R") { return this.sticks[s]; } padValue(b: string) { return this.triggers[b] ?? 0; }
  down(b: string) { this.pads.add(b); this.newPads.add(b); } key(k: string) { this.keys.add(k); this.newKeys.add(k); }
  end() { this.newKeys.clear(); this.newPads.clear(); }
}
let phone: Phone, input: Held, said: PadNews[];
beforeEach(() => {
  vi.stubGlobal("document", fakePage()); vi.stubGlobal("Path2D", class {});
  phone = new Phone(new THREE.Scene(), { append() {} } as never);
  input = new Held(); said = [];
  phone.ui.control = n => { said.push({ ...n }); };
});
afterEach(() => vi.unstubAllGlobals());
/** `s` seconds with it up and in use */
const run = (s: number, fps = 60) => { phone.out = true; Object.defineProperty(phone, "ready", { value: true, configurable: true }); for (let i = 0; i < Math.round(s * fps); i++) { phone.control(input as never, 1 / fps); input.end(); } };
const count = (k: (n: PadNews) => boolean) => said.filter(k).length;

describe("the controller on the phone", () => {
  it("a direction goes one on, then again and again while it's held, as often at any frame rate", () => {
    for (const fps of [30, 60, 120, 165]) {
      said = []; input.down("Down"); run(0.3, fps); expect(count(n => n.dy === 1)).toBe(1);
      run(0.7, fps); expect(count(n => n.dy === 1)).toBeGreaterThanOrEqual(6); expect(count(n => n.dy === 1)).toBeLessThanOrEqual(8);
      input.pads.clear(); run(0.2, fps);
    }
  });
  it("A presses and lets go; X, LB and RB, View and Menu each do their own", () => {
    input.down("A"); run(0.1); expect(count(n => n.press)).toBe(1); expect(count(n => n.pressUp)).toBe(0);
    input.pads.clear(); run(0.1); expect(count(n => n.pressUp)).toBe(1);
    input.down("X"); input.down("RB"); input.down("View"); input.down("Menu"); run(0.1);
    expect(count(n => n.extra)).toBe(1); expect(count(n => n.tab === 1)).toBe(1); expect(count(n => n.recents)).toBe(1); expect(count(n => n.quick)).toBe(1);
  });
  it("B goes back as it's let go; held it goes home, once, and not back as well", () => {
    input.down("B"); run(0.15); expect(count(n => n.back)).toBe(0); input.pads.clear(); run(0.1); expect(count(n => n.back)).toBe(1);
    said = []; input.down("B"); run(1.2); input.pads.clear(); run(0.2);
    expect(count(n => n.home)).toBe(1); expect(count(n => n.back)).toBe(0);
  });
  it("the right stick scrolls and the triggers zoom, by how far they're pushed; the left stick's left alone", () => {
    input.sticks.R = { x: 0.2, y: -0.8, m: 0.82 }; input.triggers.RT = 0.6; input.sticks.L = { x: 1, y: 0, m: 1 }; run(0.05);
    expect(said[0]).toMatchObject({ scroll: -0.8, pan: 0.2, zoom: 0.6, dx: 0, dy: 0 });
  });
  it("shows a PlayStation's signs on its own, and none for the keyboard", () => {
    run(0.02); expect(said.at(-1)!.kind).toBe("xbox");
    input.padId = "DualSense Wireless Controller (Vendor: 054c)"; run(0.02); expect(said.at(-1)!.kind).toBe("playstation");
    input.lastDevice = "keyboard"; input.key("ArrowRight"); run(0.02); expect(said.at(-1)).toMatchObject({ kind: null, dx: 1 });
    input.keys.clear(); input.key("Escape"); run(0.02); expect(said.at(-1)!.back).toBe(true);
  });
  it("in the pocket it hears nothing, and draws nothing", () => {
    phone.out = false; input.down("A"); phone.control(input as never, 1 / 60);
    expect(said.length).toBe(0);
    const step = vi.spyOn(phone.ui, "step"), r = new Proxy({}, { get() { throw new Error("the graphics card was asked"); } });
    phone.drawScreen(r as never, new THREE.Scene());
    expect(step).not.toHaveBeenCalled();
    expect(phone.shot()).toBe(null);
  });
});

describe("where the camera stands", () => {
  const V = THREE.Vector3;
  interface Stand { standAt(eye: THREE.Vector3, fwd: THREE.Vector3, right: THREE.Vector3, s: number, dt: number): void; view: { pos: THREE.Vector3 }; probe: Phone["probe"] }
  /** its place from the eyes, right and back, after `s` seconds with the walls so */
  const at = (p: Stand, wall: Phone["probe"], s = 2): [number, number] => {
    p.probe = wall;
    for (let i = 0; i < Math.max(1, s * 60); i++) p.standAt(new V(), new V(0, 0, 1), new V(1, 0, 0), 1, 1 / 60);
    return [p.view.pos.x, -p.view.pos.z];
  };
  it("over the right shoulder; over the left with a wall at the right; before the eyes with no room for either", () => {
    const p = new Phone(new THREE.Scene(), { append() {} } as never) as unknown as Stand;
    const open = at(p, () => null);
    expect(open[0]).toBeGreaterThan(0.3); expect(open[1]).toBeGreaterThan(0.3);
    const left = at(p, (_f, d) => (d.x > 0.1 ? 0.2 : null));
    expect(left[0]).toBeLessThan(-0.3); expect(left[1]).toBeGreaterThan(0.2);
    // (never part of the way out: that'd be inside the head)
    const tight = at(p, () => 0.25, 0);
    expect(Math.abs(tight[0])).toBeLessThan(0.05); expect(tight[1]).toBeLessThan(0);
    expect(at(p, () => null)[0]).toBeGreaterThan(0.3);
  });
  it("stays where it is for a wall that's only just near enough", () => {
    const p = new Phone(new THREE.Scene(), { append() {} } as never) as unknown as Stand;
    at(p, () => null);
    const far = Math.hypot(0.41, 0.42), was = at(p, (_f, d) => (d.x > 0.1 ? 0.2 + far * 0.78 : null));
    expect(was[0]).toBeGreaterThan(0.25);
  });
});

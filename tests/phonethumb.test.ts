import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PhoneHand } from "../src/engine/phone/PhoneHand";
import { PHONE } from "../src/engine/phone/PhoneModel";
import { SCREEN } from "../src/engine/phone/PhoneUI";
import type { Node } from "../src/engine/phone/kit/node";
import { setTongue } from "../src/engine/phone/kit/words";
import { Pocket } from "./helpers/apps";
import { fakePage, type Hand, NO_PAD } from "./helpers/phone";

beforeEach(() => { vi.stubGlobal("document", fakePage()); vi.stubGlobal("Path2D", class {}); const m = new Map<string, string>(); vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }); });
afterEach(() => { setTongue("en"); vi.unstubAllGlobals(); });

/** the middle of something on the screen, as it's seen there (a sheet's things are as far down as the sheet is) */
const middle = (h: Hand, n: Node) => { const b = new Float64Array(4); n.place(b); return { x: (b[0]! + b[2]! / 2) / SCREEN.w, y: (b[1]! + b[3]! / 2 + h.ui.drop_()) / SCREEN.h }; };
const same = (h: Hand, at: { x: number; y: number }) => { const t = h.ui.lastTouch; expect(t.x).toBeCloseTo(Math.min(1, Math.max(0, at.x)), 5); expect(t.y).toBeCloseTo(Math.min(1, Math.max(0, at.y)), 5); };
/** the controller's button down and up on what's highlighted: the thumb's told of it, there, for as long as it's held */
const press = async (h: Hand) => {
  const n = h.ui.page!.focused()!, at = middle(h, n);
  h.ui.control({ ...NO_PAD, press: true }, 1 / 60);
  same(h, at);
  expect(h.ui.lastTouch.pressed).toBe(true);
  h.ui.control({ ...NO_PAD, pressUp: true }, 1 / 60);
  expect(h.ui.lastTouch.pressed).toBe(false);
  await h.run(0.7);
  return at;
};

describe("the thumb's told where, in the apps", () => {
  it("the taxi: a place, the button, the tabs by the shoulder buttons, a sheet's button, and back; by a finger too", async () => {
    const p = await Pocket.out(), h = p.hand, to = p.s.maps.landmarks(3)[1]!.place;
    await p.launch("taxi");
    await h.reach(`to-${to.id}`, false);
    await press(h);
    // (the shoulder button does what a tap on the tab does)
    const taps = h.ui.lastTouch.taps, was = { ...h.ui.lastTouch };
    await h.pad({ tab: 1 }, 0);
    expect(h.ui.lastTouch.taps).toBe(taps + 1);
    expect(h.ui.lastTouch.x).toBeGreaterThan(0.5); expect(h.ui.lastTouch.y).toBeLessThan(was.y);
    await h.pad({ tab: -1 });
    await h.reach("action", false);
    expect((await press(h)).y).toBeGreaterThan(0.8);
    await p.time(300, () => p.s.taxi.state === "here");
    await h.reach("action", false); await press(h);
    // the sheet that asks: its buttons are at the bottom of the screen, where it is
    await h.reach("Get out here");
    await h.reach("Get out", false);
    const at = middle(h, h.find("Get out"));
    expect(h.ui.drop_()).toBeGreaterThan(100);
    expect(at.y).toBeGreaterThan(0.6);
    // a finger on it: there, and gone from there
    h.ui.down(1, at.x * SCREEN.w, at.y * SCREEN.h, h.t);
    same(h, at); expect(h.ui.lastTouch.pressed).toBe(true);
    h.ui.move(1, at.x * SCREEN.w, at.y * SCREEN.h + 90, h.t + 0.1);
    h.ui.up(1, at.x * SCREEN.w, at.y * SCREEN.h + 90, h.t + 0.2);
    expect(h.ui.lastTouch.pressed).toBe(false);
    await h.run(0.7);
    if (p.s.taxi.state === "riding" && h.ui.drop_() > 100) await press(h);
  });
  it("the maps: the page's second thing with X, and back, the arrow at its top left", async () => {
    const p = await Pocket.out(), h = p.hand, there = (key: string): Node => { let n: Node | null = null; h.ui.page!.tree().walk(q => { if (q.key === key) { n = q; return true; } return false; }); expect(n, key).not.toBeNull(); return n!; };
    await p.launch("maps");
    await h.reach("action");
    const at = middle(h, there("back"));
    await h.pad({ back: true }, 0);
    same(h, at); expect(at.x).toBeLessThan(0.2); expect(at.y).toBeLessThan(0.25);
    await h.run(0.7);
    await h.reach("action");
    let to = "";
    h.ui.page!.tree().walk(q => { if (q.presses && q.key.startsWith("to-")) { to = q.key; return true; } return false; });
    await h.reach(to);
    const taps = h.ui.lastTouch.taps, also = middle(h, there("also"));
    await h.pad({ extra: true }, 0);
    expect(h.ui.lastTouch.taps).toBe(taps + 1); same(h, also); expect(also.y).toBeGreaterThan(0.8);
  });
});

describe("the thumb on the glass", () => {
  const run = (hand: PhoneHand, s: number) => { let down = 0, most = 0; const t = (hand as unknown as { at: { x: number; y: number; press: number } }).at; const low = { x: 0, y: 0 }; for (let i = 0; i < s * 60; i++) { hand.step(1 / 60); if (t.press > 0.8) down++; if (t.press > most) { most = t.press; low.x = t.x; low.y = t.y; } } return { down, most, low, t }; };
  it("a tap too quick for it to have got there: it comes down on the place all the same, and goes back", () => {
    const hand = new PhoneHand(), at = () => ({ ...(hand as unknown as { at: { x: number; y: number } }).at }), rest = at();
    hand.thumbTo(SCREEN.w * 0.4, SCREEN.h * 0.7, true); hand.step(1 / 60); hand.thumbTo(SCREEN.w * 0.4, SCREEN.h * 0.7, false);
    const r = run(hand, 0.5);
    expect(r.most).toBeGreaterThan(0.85);
    expect(r.down).toBeGreaterThan(2);
    expect(r.low.x).toBeCloseTo(-0.1 * PHONE.w, 2); expect(r.low.y).toBeLessThan(-0.15 * PHONE.h);
    run(hand, 2);
    expect(Math.hypot(at().x - rest.x, at().y - rest.y)).toBeLessThan(0.001);
    // (and a controller's button that taps something for you)
    hand.tap(SCREEN.w * 0.6, SCREEN.h * 0.3);
    expect(run(hand, 0.6).down).toBeGreaterThan(2);
  });
  it("a stick over a map: it strokes across as well as up, never off the glass", () => {
    const hand = new PhoneHand(), t = (hand as unknown as { at: { x: number; y: number } }).at;
    let least = 9, most = -9;
    for (let i = 0; i < 240; i++) { hand.scrolled(2, i < 120 ? 7 : -7); hand.step(1 / 60); if (i > 30) { least = Math.min(least, t.x); most = Math.max(most, t.x); } }
    expect(most - least).toBeGreaterThan(0.012);
    expect(Math.max(-least, most)).toBeLessThan(PHONE.w / 2);
  });
});

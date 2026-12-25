import { afterEach, describe, expect, it, vi } from "vitest";
import { Painter } from "../src/engine/phone/screen/Painter";
import { Mark } from "../src/engine/phone/screen/brush";
import { Hand } from "./helpers/phone";

/** a canvas's 2D context as far as what's kept from one drawing to the next */
class Ink {
  globalCompositeOperation = "source-over"; globalAlpha = 1; lineWidth = 1; lineCap = "butt"; fillStyle: unknown = "#000";
  private readonly kept: object[] = [];
  save(): void { const { globalCompositeOperation, globalAlpha, lineWidth, lineCap, fillStyle } = this; this.kept.push({ globalCompositeOperation, globalAlpha, lineWidth, lineCap, fillStyle }); }
  restore(): void { Object.assign(this, this.kept.pop()); }
}
const anything = (o: object): never => new Proxy(o, { get: (t, k) => (k in t ? (t as never)[k] : k === "then" || typeof k === "symbol" ? undefined : k === "measureText" ? () => ({ width: 10 }) : () => anything({})) }) as never;

function painter(sent: () => void): Painter {
  const gl = new Proxy({}, { get: (_, k) => (k === "texSubImage2D" ? sent : typeof k === "string" && k === k.toUpperCase() ? 1 : () => 0) });
  return new Painter({ properties: { get: () => ({ __webglTexture: {} }) }, state: { activeTexture() {}, bindTexture() {} }, getContext: () => gl, initTexture() {}, setRenderTarget() {}, getRenderTarget: () => null, clearColor() {}, render() {}, compile() {}, autoClear: true } as never);
}
const target = { width: 600, height: 1280, texture: { minFilter: 1008 }, dispose() {} } as never;

describe("the phone's painter", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("starts every stencil afresh, whatever the one before was drawn with", async () => {
    const ink = new Ink(), g = anything(ink), left: string[] = [];
    vi.stubGlobal("document", { createElement: () => anything({ width: 1, height: 1, getContext: () => g }) }); vi.stubGlobal("Path2D", class {});
    let sent = 0;
    const h = new Hand();
    h.ui.painter = painter(() => { sent++; if (ink.globalCompositeOperation !== "source-over" || ink.globalAlpha !== 1) left.push(`${sent}: ${ink.globalCompositeOperation} ${ink.globalAlpha}`); });
    h.ui.target = target;
    h.ui.wake(); h.ui.unlock(); await h.run(0.5);
    // (a controller in hand: its buttons' signs are cut out of a disc)
    await h.pad({ dx: 1 }); h.ui.open("money"); await h.there(); await h.pad({ press: true }); h.ui.goHome(); await h.run(0.8); h.ui.open("settings"); await h.there();
    expect(sent).toBeGreaterThan(50);
    expect(left).toEqual([]);
  });
  it("spreads new stencils over frames when they're slow, and says there's more to come", () => {
    vi.stubGlobal("document", { createElement: () => anything({ width: 1, height: 1, getContext: () => anything(new Ink()) }) });
    let clock = 0; vi.stubGlobal("performance", { now: () => (clock += 1) });
    const p = painter(() => {}), marks = Array.from({ length: 12 }, () => new Mark(20, 20, () => {}, 1));
    const frame = (): number => { p.frame(); p.begin(target, 2); const n = marks.filter((m, i) => p.mark(m, 10, i * 30, 0xffffffff)).length; p.end(); return n; };
    expect(frame()).toBe(4); expect(p.owing).toBe(true);
    expect(frame()).toBe(8); expect(p.owing).toBe(true);
    expect(frame()).toBe(12); expect(p.owing).toBe(false);
  });
});

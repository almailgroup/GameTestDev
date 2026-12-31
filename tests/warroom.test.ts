import { describe, expect, it } from "vitest";
import { WarRoom } from "../src/world/real/military/WarRoom";

/** Opening it from the menu: the game's still paused for a frame, and that mustn't shut it again (it did: no way in with a controller). */
describe("the command centre", () => {
  const make = () => { const r = Object.create(WarRoom.prototype) as { open: boolean; settled: boolean; acted: number; toggle(on?: boolean): void; frame: WarRoom["frame"] }; Object.assign(r, { open: false, settled: false, acted: 0, control() { r.acted++; } }); r.toggle = (on = !r.open) => { r.settled = false; r.open = on; }; return r; };
  const nav = { menuNav: () => ({}) } as never;
  it("stays up when it's opened from the menu", () => { const r = make(); r.toggle(true); r.frame(true, false, nav, 0.01); r.frame(true, false, nav, 0.01); expect(r.open).toBe(true); r.frame(false, false, nav, 0.01); expect(r.acted).toBe(0); r.frame(false, false, nav, 0.01); expect(r.open).toBe(true); expect(r.acted).toBe(1); });
  it("goes away for the menu, and at its own key", () => { const r = make(); for (const how of [[true, false], [false, true]] as const) { r.toggle(true); r.frame(false, false, nav, 0.01); r.frame(how[0], how[1], nav, 0.01); expect(r.open).toBe(false); } });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setTongue } from "../src/engine/phone/kit/words";
import { fresh, Live } from "./helpers/services";

beforeEach(() => fresh());
afterEach(() => { setTongue("en"); vi.unstubAllGlobals(); });

describe("messages, by a controller alone", () => {
  it("a chat's read, answered, a place in it goes on the map, and home again", async () => {
    const h = new Live();
    h.s.messages.begin("walk"); await h.pass(6);
    const id = h.s.messages.chats()[0]!.id, n = h.s.messages.unread;
    expect(n).toBeGreaterThan(0); expect(h.ui.count_("messages")).toBe(n);
    await h.open("messages");
    // (opening the app isn't reading them)
    expect(h.s.messages.unread).toBe(n);
    await h.pad({ press: true }, 0.8);
    expect(h.s.messages.unread).toBe(0); await h.pass(0.3); expect(h.ui.count_("messages")).toBe(0);
    const r = h.s.messages.chats()[0]!.replies; expect(r.length).toBeGreaterThan(1);
    await h.pad({ press: true });
    expect(h.says(r[0]!.en)).toBe(true); expect(h.says("Writing")).toBe(true);
    await h.pass(8);
    // (read as they come: nothing's counted, no banner over the chat)
    expect(h.s.messages.unread).toBe(0); expect(h.ui.count_("messages")).toBe(0);
    const pin = h.s.messages.chats().find(c => c.id === id)!.lines.find(l => l.pin);
    if (pin) { const p = h.s.messages.pin(pin.pin!)!; await h.reach(p.name.en); await h.pad({ press: true }, 0.8); expect(h.world.marking).not.toBeNull(); expect(h.says("Marked on your map")).toBe(true); await h.pad({ press: true }, 0.8); }
    await h.back(); expect(h.said()[0]).toBe("Shdawa"); await h.back(); expect(h.ui.front).toBe(null);
  });
  it("what's told opens at its chat; an empty phone says so; a loan without the money says why", async () => {
    const h = new Live();
    await h.open("messages"); expect(h.says("No messages yet")).toBe(true); await h.back();
    expect(h.s.messages.begin("lens")).toBe(true); await h.pass(8);
    const c = h.s.messages.chats()[0]!;
    h.ui.open("messages", c.id); await h.there(); await h.run(0.5);
    expect(h.said()[0]).toBe(c.name.en); expect(h.s.messages.unread).toBe(0);
    // (all of it gone to savings: he can't be lent any, and the bank's a press away)
    h.ui.bank.state.balances.current = 0;
    await h.reach(c.replies[0]!.en);
    expect(h.says("Not enough in your account")).toBe(true);
    await h.pad({ press: true }, 0.8); await h.there(); expect(h.ui.front).toBe("money");
  });
  it("in Arabic, by touch", async () => {
    const h = new Live(); h.ui.settings.set("tongue", "ar");
    h.s.messages.begin("walk"); await h.pass(6);
    await h.open("messages"); const c = h.s.messages.chats()[0]!;
    expect(h.says("شدعوة")).toBe(true); expect(h.says(c.name.ar)).toBe(true);
    await h.press(`chat-${c.id}`); await h.press(c.replies[1]!.en);
    expect(h.s.messages.chats()[0]!.lines.at(-1)!.text.en).toBe(c.replies[1]!.en);
    for (const s of h.said()) expect(s).not.toMatch(/[A-Za-z]{3}/);
  });
});

describe("the phone itself", () => {
  it("rings somebody, talks, says something and ends; hangs up with B", async () => {
    const h = new Live();
    await h.open("calls");
    await h.reach("Abu Nasser"); expect(h.says("Ringing")).toBe(true); expect(h.world.sounds).toContain("ring");
    await h.pass(4);
    if (h.s.calls.state !== "talking") return void expect(h.says("Busy")).toBe(true);
    expect(h.says(h.s.calls.says.en)).toBe(true);
    await h.pad({ press: true }, 0.4);
    expect(h.says("Call ended")).toBe(true); expect(h.says("made my day")).toBe(true);
    await h.pass(3); await h.run(1);
    expect(h.said()[0]).toBe("Phone"); expect(h.s.calls.state).toBe("idle");
    await h.reach("Reem"); await h.back(); expect(h.s.calls.state).toBe("idle"); expect(h.said()[0]).toBe("Phone");
    await h.back(); expect(h.ui.front).toBe(null);
  });
  it("112 sends an ambulance, and the page says how far it is", async () => {
    const h = new Live(); await h.open("calls");
    await h.reach("112 Emergency"); await h.pass(4); expect(h.says("what's happened")).toBe(true);
    await h.pad({ press: true }, 0.4); expect(h.says("An ambulance is on its way")).toBe(true);
    await h.pass(3); await h.run(1);
    expect(h.says("Ambulance,")).toBe(true);
    await h.pass(150); expect(h.world.cars.some(c => c.role === "medic")).toBe(true);
  });
  it("at night nobody answers; in Arabic, by touch", async () => {
    const h = new Live({ hour: 3 }); h.ui.settings.set("tongue", "ar"); await h.open("calls");
    await h.press("Umm Khalid"); await h.pass(10);
    expect(h.says("ما يرد")).toBe(true);
    for (const s of h.said()) expect(s).not.toMatch(/[A-Za-z]{3}/);
    await h.press("Hang up"); expect(h.s.calls.state).toBe("idle");
  });
});

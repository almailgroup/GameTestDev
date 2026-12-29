import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { col, row, text, type Node } from "../src/engine/phone/kit/index";
import { View } from "../src/engine/phone/kit/view";
import { fresh, Live } from "./helpers/services";
import { setRuler, setTongue } from "../src/engine/phone/kit/words";

/** Where the controller's highlight goes when what it was on is done with: on to the next thing, never to the way out by itself. */
beforeEach(() => { fresh(); setRuler((s, size) => s.length * size * 0.52); });
afterEach(() => { setTongue("en"); vi.unstubAllGlobals(); });

describe("the highlight, when what it was on goes", () => {
  let keys: (string | [string])[] = [];
  const thing = (k: string, first = false): Node => row({ key: k, h: 50, on: () => {}, first }, text(k));
  const view = (): View => new View(() => col({ h: 600 }, ...keys.map(k => (typeof k === "string" ? thing(k) : thing(k[0], true)))), 300, 600, () => {});
  const now = (v: View, l: typeof keys): string | null => { keys = l; v.refresh(); return v.focused()?.key ?? null; };
  it("the next in the same list; the one before when it was the last", () => {
    const v = view();
    expect(now(v, ["back", "a-1", "a-2", "a-3"])).toBe("a-1");
    v.setFocus(v.find("a-2")!);
    expect(now(v, ["back", "a-1", "a-3"])).toBe("a-3");
    expect(now(v, ["back", "a-1"])).toBe("a-1");
  });
  it("else where the page says to start; and with nothing yet, there as soon as it comes", () => {
    const v = view();
    now(v, ["back", "say-1"]);
    expect(now(v, ["back", "x", ["y"]])).toBe("y");
    now(v, ["back", "say-1"]);
    v.setFocus(v.find("say-1")!);
    expect(now(v, ["back"])).toBe(null);
    expect(now(v, ["back", "place", ["say-2"]])).toBe("say-2");
    now(v, ["back", "place"]);
    expect(v.focused()!.key).toBe("place");
    expect(now(v, ["back", "place", ["say-3"]])).toBe("say-3");
  });
  it("never the way back by itself; a push shows that", () => {
    const v = view();
    expect(now(v, ["back"])).toBe(null);
    v.go(0, -1);
    expect(v.focused()!.key).toBe("back");
  });
  it("where they've put it themselves it stays", () => {
    const v = view();
    now(v, ["back", "say-1", "place", "other"]);
    now(v, ["back", "place", "other"]);
    v.go(0, 1);
    const at = v.focused()!.key;
    expect(now(v, ["back", "place", "other", ["say-2"]])).toBe(at);
  });
});

describe("pressing A again, after it's done", () => {
  const at = (h: Live) => h.ui.page!.focused()?.key ?? null;
  it("a chat: A answers, waits without leaving, and answers again", async () => {
    const h = new Live();
    h.s.messages.begin("walk"); await h.pass(8);
    await h.open("messages");
    const id = h.s.messages.chats()[0]!.id;
    await h.reach(`chat-${id}`);
    expect(at(h)).toMatch(/^say-0/);
    const said = () => h.s.messages.read(id).lines.filter(l => l.who === "").length;
    await h.pad({ press: true }, 0.5);
    expect(said()).toBe(1);
    // (impatient: again and again while they're writing)
    for (let i = 0; i < 3; i++) { expect(at(h)).not.toBe("back"); if (at(h) === null) await h.pad({ press: true }, 0.4); }
    expect(h.ui.page!.tree()).toBeTruthy();
    expect(h.ui.front).toBe("messages");
    await h.pass(10);
    if (h.s.messages.read(id).replies.length) expect(at(h)).toMatch(/^say-0/);
  });
  it("fines: one paid, the next; the last paid, done, and back at the list", async () => {
    const h = new Live(), flash = (speed: number) => h.s.fines.flashed({ speed, limit: 100, kwd: 30, road: { en: "Gulf Road", ar: "شارع الخليج" }, plate: "12 / 34567" });
    flash(142); flash(130);
    const n = h.s.fines.tickets().length;
    expect(n).toBeGreaterThan(1);
    await h.open("fines");
    await h.reach(`ticket-${h.s.fines.tickets()[0]!.id}`);
    for (let i = 0; i < n; i++) {
      expect(at(h)).toBe("action");
      await h.pad({ press: true }, 0.8);
      expect(h.s.fines.tickets().filter(t => t.paid).length).toBe(i + 1);
      expect(at(h)).toBe("action");
      await h.pad({ press: true }, 0.8);
    }
    expect(h.s.fines.total).toBe(0);
    expect(at(h)).toMatch(/^ticket-/);
    expect(h.ui.front).toBe("fines");
  });
  it("a thing for the camp: bought, then done", async () => {
    const h = new Live();
    await h.open("jobs"); await h.tab(1);
    await h.reach("gear-rug"); await h.pad({ press: true }, 0.8);
    expect(h.s.camp.gear().find(g => g.id === "rug")!.owned).toBeGreaterThan(0);
    expect(at(h)).toBe("action");
    await h.pad({ press: true }, 0.8);
    expect(at(h)).toBe("gear-rug");
  });
});

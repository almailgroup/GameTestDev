import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Pocket } from "./helpers/apps";
import { fakePage } from "./helpers/phone";
import { MapView } from "../src/engine/phone/kit/map";
import { setTongue } from "../src/engine/phone/kit/words";

beforeEach(() => { vi.stubGlobal("document", fakePage()); vi.stubGlobal("Path2D", class {}); const m = new Map<string, string>(); vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) }); });
afterEach(() => { setTongue("en"); vi.unstubAllGlobals(); });

type S = Pocket["s"];
/** each thing that's sent for: its app, the way to the button that sends for it, and whether it's still coming */
const SENT: [name: string, app: string, way: (p: Pocket) => Promise<void>, on: (s: S) => boolean, cancel: string, sure: string][] = [
  ["the usual meal", "food", async p => p.hand.reach("usual", false), s => s.food.state !== "idle", "Cancel order", "Cancel order"],
  ["a coffee, from its bag", "coffee", async p => { const b = p.s.coffee.list()[0]!.shop; await p.hand.reach(`shop-${b.id}`); await p.hand.reach(`item-${b.items[0]!.id}`); await p.hand.reach("action"); await p.hand.reach("action", false); }, s => s.coffee.state !== "idle", "Cancel order", "Cancel order"],
  ["the co-op's usual", "grocery", async p => p.hand.reach("usual", false), s => s.grocery.state !== "idle", "Cancel order", "Cancel order"],
  ["a taxi", "taxi", async p => { await p.hand.reach(`to-${p.s.maps.landmarks(3)[1]!.place.id}`); await p.hand.reach("action", false); }, s => s.taxi.state !== "idle", "Cancel taxi", "Cancel taxi"],
  ["the recovery truck", "winch", async p => p.hand.reach("action", false), s => s.winch.state !== "idle", "Cancel", "Cancel it"],
  ["a car of yours", "cars", async p => { await p.hand.reach(`car-${p.s.cars.mine()[0]!.id}`); await p.hand.reach("action", false); }, s => !!s.cars.coming, "Stop it", "Stop it"],
];
async function ready(app: string): Promise<Pocket> {
  const p = await Pocket.out();
  if (app === "winch") p.world.last = { key: "k1", x: 300, z: 0, over: false, sunk: false, bogged: true, wrecked: false, driven: false, upright: true, yaw: 0, speed: 0 };
  if (app === "cars") { expect(p.s.cars.rent(p.s.cars.rentable()[0]!.id)).toBe(null); await p.time(300, () => !p.s.cars.coming); p.world.me.x += 5000; await p.time(3); }
  await p.launch(app);
  return p;
}

describe("A pressed twice", () => {
  for (const [name, app, way, on, cancel, sure] of SENT) it(`${name}: stays sent for, however often it's pressed; called off only by going to it, and saying so`, async () => {
    const p = await ready(app), h = p.hand;
    let away = 0; h.ui.onClose = () => away++;
    await way(p);
    const had = p.fils;
    await h.pad({ press: true }, 0.05); expect(on(p.s)).toBe(true);
    const paid = p.fils; expect(paid).toBeLessThan(had);
    // (at once, and again when the page has settled)
    await h.pad({ press: true }, 0.05); await h.pad({ press: true }, 0.8); await h.pad({ press: true }, 0.8);
    expect(on(p.s)).toBe(true); expect(p.fils).toBe(paid); expect(away).toBeGreaterThan(0);
    expect(h.ui.page!.focused()!.key).toBe("action");
    // the way to call it off: there with the d-pad, and it asks, with "No" under the thumb
    await h.reach(cancel);
    expect(on(p.s)).toBe(true); expect(h.ui.page!.focused()!.key).toBe("no");
    await h.pad({ press: true }, 0.8); expect(on(p.s)).toBe(true); expect(h.ui.page!.focused()!.key).not.toBe("no");
    // (X too)
    await h.pad({ extra: true }, 0.8); expect(on(p.s)).toBe(true);
    await h.reach(sure); expect(on(p.s)).toBe(false);
  }, 60_000);

  it("a meal that's come, a truck that's done: the press after doesn't pay for another", async () => {
    const p = await ready("food"), h = p.hand;
    await h.reach("usual"); await p.time(2000, () => p.s.food.state === "idle");
    let paid = p.fils; await h.pad({ press: true }, 0.8); expect(p.fils).toBe(paid); expect(p.s.food.state).toBe("idle");
    const q = await ready("winch"); await q.hand.reach("action"); await q.time(900, () => q.s.winch.state === "idle");
    paid = q.fils; await q.hand.pad({ press: true }, 0.8); expect(q.fils).toBe(paid); expect(q.s.winch.state).toBe("idle");
  }, 60_000);
  it("into the taxi: the ride goes on", async () => {
    const p = await ready("taxi"), h = p.hand;
    await SENT[3]![2](p); await h.pad({ press: true }, 0.8); await p.time(300, () => p.s.taxi.state === "here");
    await h.pad({ press: true }, 0.8); expect(p.s.taxi.state).toBe("riding");
    await h.pad({ press: true }, 0.8); await h.pad({ press: true }, 0.8); expect(p.s.taxi.state).toBe("riding");
  }, 60_000);
  it("a place saved in the maps stays saved", async () => {
    const p = await ready("maps"), h = p.hand;
    await h.reach("action"); await h.reach(`to-${p.s.maps.landmarks(3)[1]!.place.id}`); await h.reach("save");
    await h.pad({ press: true }, 0.8);
    expect(p.s.maps.saved().length).toBe(1);
  }, 60_000);
});

describe("on a map", () => {
  const view = (p: Pocket): MapView => { let m: MapView | null = null; p.hand.ui.page!.tree().walk(n => { if (n instanceof MapView) { m = n; return true; } return false; }); return m!; };
  it("back to you: by the right stick's press, and by its button; again, for all of it", async () => {
    const p = await ready("taxi"), h = p.hand;
    await SENT[3]![2](p); await h.pad({ press: true }, 1); await p.time(1);
    const off = () => Math.hypot(view(p).at.x - p.world.me.x, view(p).at.z - p.world.me.z), wide = view(p).at.across;
    await h.pad({ me: true }, 1); expect(off()).toBeLessThan(5); expect(view(p).at.across).toBeLessThan(wide);
    await h.pad({ me: true }, 1); expect(view(p).at.across).toBeGreaterThan(1000);
    await h.reach("Back to me"); expect(off()).toBeLessThan(5);
    await h.pad({ home: true }, 1); await p.launch("maps");
    for (let i = 0; i < 30; i++) await h.pad({ scroll: 1, pan: 1 }, 0.02);
    await h.run(1); expect(off()).toBeGreaterThan(100);
    await h.pad({ me: true }, 1); expect(off()).toBeLessThan(5);
  }, 60_000);
});

describe("what's told of the app that's open", () => {
  it("isn't also shown over it (a taxi, a meal); of another app, it is", async () => {
    const p = await ready("food"), h = p.hand, over = () => (h.ui as unknown as { banner: { app: string } | null }).banner?.app ?? null, seen = new Set<string | null>();
    await h.reach("usual"); await p.time(2000, () => { seen.add(over()); return p.s.food.state === "idle"; });
    expect(seen.has("food")).toBe(false);
    await h.pad({ home: true }, 1); await p.launch("taxi"); await SENT[3]![2](p); await h.pad({ press: true }, 0.8);
    seen.clear(); await p.time(300, () => { seen.add(over()); return p.s.taxi.state === "here"; }); await h.run(0.5); seen.add(over());
    expect(seen.has("taxi")).toBe(false);
    await h.pad({ home: true }, 1); await p.launch("weather"); h.ui.badge("taxi", 0);
    const n = h.ui.count_("taxi"); p.s.notices.post({ app: "taxi", title: { en: "x", ar: "x" }, text: { en: "", ar: "" } }); await h.run(0.3);
    expect(over()).toBe("taxi"); expect(h.ui.count_("taxi")).toBe(n + 1);
  }, 60_000);
});

describe("long names", () => {
  it("are whole in a title, in both languages", async () => {
    const p = await ready("maps"), h = p.hand;
    for (const t of ["en", "ar"] as const) {
      h.ui.settings.set("tongue", t); await h.run(0.3);
      for (const l of p.s.places.landmarks) {
        h.ui.open("maps", { name: l.name, x: l.x, z: l.z }); await h.there();
        expect(h.said().some(x => x === l.name[t]), l.name[t]).toBe(true);
        const lines: string[] = []; h.ui.page!.tree().walk(n => { const x = n as unknown as { said?: string; lines?: string[] }; if (x.said === l.name[t] && x.lines) lines.push(...x.lines); return false; });
        expect(lines.join(" ")).not.toContain("…");
      }
    }
  }, 60_000);
});

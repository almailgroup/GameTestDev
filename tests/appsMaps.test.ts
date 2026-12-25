import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Pocket } from "./helpers/apps";
import { fakePage } from "./helpers/phone";
import { setTongue } from "../src/engine/phone/kit/words";

beforeEach(() => { vi.stubGlobal("document", fakePage()); vi.stubGlobal("Path2D", class {}); const m = new Map<string, string>(); vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }); });
afterEach(() => { setTongue("en"); vi.unstubAllGlobals(); });

import { readFileSync } from "node:fs";
import { groundOf, namesOf, type Country } from "../src/engine/phone/apps/shared/ground";
import { buildPlaceNames } from "../src/world/real/places";
import { realGraph, REAL } from "./services/streets";

describe("the maps, by a controller alone", () => {
  it("where to, a place, go; the way's on the map; stopped; kept and forgotten", async () => {
    const p = await Pocket.out(), h = p.hand, to = p.s.maps.landmarks(3)[1]!.place;
    await p.launch("maps");
    await h.pad({ press: true }, 1);
    await h.reach(`to-${to.id}`);
    expect(h.ui.page!.focused()!.key).toBe("action");
    await h.pad({ press: true }, 1);
    expect(p.world.marking!.name).toBe(to.name.en);
    expect(p.says(`To ${to.name.en}`)).toBe(true);
    await h.reach("Stop");
    expect(p.world.marking).toBe(null);
    await h.reach("action"); await h.pad({ tab: 1 }); await h.pad({ tab: 1 });
    expect(p.says("The places you save are kept here")).toBe(true);
    await h.reach("Save where I am");
    const kept = p.s.maps.saved()[0]!.place;
    await h.reach(`to-${kept.id}`);
    await h.reach("Forget it");
    expect(p.s.maps.saved().length).toBe(0);
    await h.pad({ back: true }, 1); await h.pad({ back: true }, 1); await h.pad({ back: true }, 1);
    expect(h.ui.front).toBe(null);
  });
  it("X calls a taxi there", async () => {
    const p = await Pocket.out(), h = p.hand, to = p.s.maps.landmarks(3)[1]!.place;
    await p.launch("maps"); await h.reach("action"); await h.reach(`to-${to.id}`);
    await h.pad({ extra: true }, 1); await h.there();
    expect(h.ui.front).toBe("taxi");
    expect(p.says(to.name.en)).toBe(true);
    await h.pad({ press: true }, 1);
    expect(p.s.taxi.ride!.en).toBe(to.name.en);
  });
  it("the roads now, and the cameras' warning turned off", async () => {
    const p = await Pocket.out(), h = p.hand;
    await p.launch("maps"); await h.reach("The roads now");
    expect(p.says("Gulf Road")).toBe(true);
    await h.reach("Camera alerts");
    expect(p.s.maps.warnings).toBe(false);
  });
  it("the sticks and the triggers move the map", async () => {
    const p = await Pocket.out(), h = p.hand;
    await p.launch("maps");
    const m = () => { let v: never | null = null; h.ui.page!.tree().walk(n => { if ("look_" in n) { v = n as never; return true; } return false; }); return (v as unknown as { at: { x: number; across: number } }).at; };
    const was = { ...m() };
    for (let i = 0; i < 30; i++) await h.pad({ zoom: 1 }, 0.02);
    expect(m().across).toBeLessThan(was.across * 0.8);
    for (let i = 0; i < 20; i++) await h.pad({ pan: 1 }, 0.02);
    await h.run(1);
    expect(m().x).toBeGreaterThan(was.x + 20);
    // (as far as the country goes, and no further into the sea)
    for (let i = 0; i < 120; i++) await h.pad({ zoom: -1 }, 0.02);
    for (let i = 0; i < 300; i++) await h.pad({ pan: 1 }, 0.02);
    await h.run(1.5);
    expect(m().x).toBeLessThanOrEqual(80_000);
  });
  it("in Arabic, by touch; opened with a place", async () => {
    const p = await Pocket.out(), h = p.hand, to = p.s.maps.landmarks(3)[1]!.place;
    h.ui.settings.set("tongue", "ar"); await h.run(0.5);
    await h.press("icon-maps"); await h.press("action"); await h.press(`to-${to.id}`); await h.press("action");
    expect(p.world.marking!.name).toBe(to.name.en);
    h.ui.open("maps", { name: { en: "Camp", ar: "المخيم" }, x: 4000, z: 4000 }); await h.run(1);
    expect(p.says("المخيم")).toBe(true);
  });
  it.runIf(REAL)("the way there is by the streets, once they're in", async () => {
    const p = await Pocket.out(async () => realGraph()), h = p.hand;
    await p.s.roads.load();
    await p.launch("maps"); await h.reach("action"); await h.reach(`to-${p.s.maps.landmarks(3)[2]!.place.id}`);
    let way = 0;
    h.ui.page!.tree().walk(n => { const w = (n as unknown as { m?: { way?: unknown[] } }).m?.way; if (w) way = w.length; return false; });
    expect(way).toBeGreaterThan(2);
  });
  it("the ground: drawn in short pieces to its end, and the gulf by its name", () => {
    const map = JSON.parse(readFileSync(new URL("../public/assets/real/map.json", import.meta.url), "utf8")) as Country & { places: Parameters<typeof buildPlaceNames>[0] };
    const names = namesOf({ ...map, names: buildPlaceNames(map.places, {}) }), all = names.map(n => (typeof n.text === "string" ? n.text : `${n.text.en} ${n.text.ar}`)).join("|");
    expect(all).toContain("Persian Gulf الخليج الفارسي");
    expect(all).not.toMatch(/Arabian Gulf|الخليج العربي/);
    let fills = 0;
    const g = new Proxy({}, { get: (_, k) => (k === "fill" ? () => { fills++; } : () => {}), set: () => true }) as unknown as CanvasRenderingContext2D;
    const it = groundOf({ ...map, roads: map.roads ?? [], names: [] })(g, -32768, -32768, 32768, 32768, 512, false) as Iterator<unknown>;
    let pieces = 0;
    while (!it.next().done) pieces++;
    expect(pieces).toBeGreaterThan(4); expect(fills).toBe(4);
  });
});

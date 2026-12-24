import { describe, expect, it } from "vitest";
import { FADE, NameCall, SETTLED, STAYS } from "../src/playground/ui/AreaLabel";
import { streetAt } from "../src/world/real/onStreet";
import type { RealTile, TileRoad } from "../src/world/real/types";
import { blown } from "../src/world/env/breeze";

const A = { en: "Salmiya", ar: "السالمية" }, B = { en: "Hawalli", ar: "حولي" }, S = { en: "Street 5", ar: "شارع 5" };

describe("the area's and the street's name", () => {
  type N = typeof A | null;
  /** what the bar said over `s` seconds, and for how long each */
  const run = (c: NameCall, s: number, area: N, street: N = null) => { const said: Record<string, number> = {}; for (let i = 0; i < s * 60; i++) { c.tick(1 / 60, area, street); if (c.shown) said[c.name!.en] = (said[c.name!.en] ?? 0) + 1 / 60; } return said; };
  it("is said once you're in it, for a few seconds, and not again till you've been in another", () => {
    const c = new NameCall();
    expect(run(c, SETTLED - 0.1, A)).toEqual({});
    expect(run(c, 20, A).Salmiya).toBeCloseTo(STAYS, 1);
    // (out of any and back into the same one: nothing)
    expect({ ...run(c, 5, null), ...run(c, 10, A) }).toEqual({});
    expect(run(c, 20, B).Hawalli).toBeCloseTo(STAYS, 1);
    expect(run(c, 20, A).Salmiya).toBeCloseTo(STAYS, 1);
  });
  it("isn't said flickering along a border, nor for a street you only cross", () => {
    const c = new NameCall();
    for (let i = 0; i < 20; i++) expect(run(c, 0.5, i % 2 ? A : B, i % 2 ? S : null)).toEqual({});
  });
  it("says an area and a street come into together one after the other, the bar out of sight between them", () => {
    const c = new NameCall(), names: string[] = [];
    let gap = 0, least = Infinity;
    for (let i = 0; i < 12 * 60; i++) {
      c.tick(1 / 60, A, S);
      if (!c.shown) { gap += 1 / 60; continue; }
      if (names[names.length - 1] !== c.name!.en) { if (names.length) least = gap; names.push(c.name!.en); }
      gap = 0;
    }
    expect(names).toEqual([S.en, A.en]);
    expect(least).toBeGreaterThan(FADE - 0.05);
  });
});

describe("the street you're on", () => {
  const road = (name: string | undefined, pts: [number, number][], o: Partial<TileRoad> = {}): TileRoad => ({ way: 1, cls: "residential", name, nameAr: name && "شارع", width: 8, lanes: 2, oneWay: false, speed: 12, bridge: false, tunnel: false, layer: 0, roundabout: false, pts, ys: pts.map(() => 0), a: 0, b: 1, ...o });
  const tile = (...roads: TileRoad[]): RealTile => ({ i: 0, j: 0, ground: 1, coast: [], roads, nodes: [], points: [], areas: [] });
  const main = road("Salem Al Mubarak Street", [[100, 500], [900, 500]], { width: 14 }), side = road("Street 5", [[400, 200], [400, 800]]);
  const over = road("Fahaheel Expressway", [[600, 100], [600, 900]], { ys: [7, 7], cls: "motorway" }), ramp = road(undefined, [[200, 200], [300, 300]], { cls: "motorway_link", ref: "30" }), ring = road(undefined, [[700, 100], [700, 300]], { cls: "trunk", ref: "50" });
  const t = [tile(main, side, over, ramp, ring)];
  it("is the one under you, on its pavement too, and none off the streets", () => {
    expect(streetAt(t, 200, 0, 503)!.en).toBe("Salem Al Mubarak Street");
    expect(streetAt(t, 200, 0, 510)!.en).toBe("Salem Al Mubarak Street");
    expect(streetAt(t, 200, 0, 520)).toBe(null);
  });
  it("stays the one you're on across a crossing, and under a flyover", () => {
    for (let x = 380; x <= 420; x++) expect(streetAt(t, x, 0, 501, "Salem Al Mubarak Street")!.en).toBe("Salem Al Mubarak Street");
    for (let z = 480; z <= 520; z++) expect(streetAt(t, 400, 0, z, "Street 5")!.en).toBe("Street 5");
    expect(streetAt(t, 600, 0, 500)!.en).toBe("Salem Al Mubarak Street");
    expect(streetAt(t, 600, 7, 500)!.en).toBe("Fahaheel Expressway");
  });
  it("is a road's number where it has no name, and nothing on a ramp", () => {
    expect(streetAt(t, 700, 0, 200)).toEqual({ en: "Route 50", ar: "طريق ٥٠" });
    expect(streetAt(t, 250, 0, 250)).toBe(null);
  });
});

describe("the breeze in the trees", () => {
  it("leans a tall palm centimetres, a storm more, and leaves the foot of a trunk where it is", () => {
    const most = (h: number, out: number, storm = 0) => { let l = 0, s = 0; for (let t = 0; t < 120; t += 0.1) { const b = blown(h, out, t, 1, storm); l = Math.max(l, Math.abs(b.lean)); s = Math.max(s, Math.abs(b.stir)); } return { l, s }; };
    expect(most(0, 0)).toEqual({ l: 0, s: 0 });
    const palm = most(8, 2.5), storm = most(8, 2.5, 1);
    expect(palm.l).toBeGreaterThan(0.03); expect(palm.l).toBeLessThan(0.1);
    expect(palm.s).toBeGreaterThan(0.02); expect(palm.s).toBeLessThan(0.08);
    expect(storm.l / palm.l).toBeGreaterThan(3);
  });
});

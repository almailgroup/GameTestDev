import { describe, expect, it } from "vitest";
import { planTile, roadFinder } from "../src/world/real/blocks/draw";
import type { Plan } from "../src/world/real/blocks/plan";
import type { ShopType } from "../src/world/real/blocks/signs";
import { shapeOf } from "../src/world/real/interiors/build";
import { furnish, homeFor, type Furnished } from "../src/world/real/interiors/furnish";
import { homeOf, TASTES, type Who } from "../src/world/real/interiors/homes";
import { layoutStorey, type Room, type Storey } from "../src/world/real/interiors/layout";
import type { Mat } from "../src/world/real/interiors/mesher";
import { env, planned } from "./helpers/rooms";

/**
 * No building like the next, no room like the last: counted. Over real tiles (blocks of flats and shops, a
 * villa suburb), how many different looks there are among so many, and that what stands side by side isn't alike.
 */
const kinds = (l: readonly string[]): number => new Set(l).size;
const cent = (p: Plan): [number, number] => [p.frame.ox, p.frame.oz];
const all = (i: number, j: number): Plan[] => planned(i, j).local.flatMap(l => (l.plan ? [l.plan] : []));
/** a plan's nearest few */
const nearest = (l: readonly Plan[], p: Plan, n: number): Plan[] => { const [x, z] = cent(p); return l.filter(q => q !== p).map(q => ({ q, d: Math.hypot(q.frame.ox - x, q.frame.oz - z) })).sort((a, b) => a.d - b.d).slice(0, n).map(e => e.q); };
const m = (q: Mat | null | undefined): string => (q ? `${q.c.join(",")}/${q.layer}/${q.pat ?? 0}` : "-");
const outside = (p: Plan): string => [p.look.style, p.look.high.col, p.look.high.layer, p.look.low.col, p.look.low.layer, p.look.edge, p.look.portal, p.look.balcony, p.high[p.front]!.spec].join("|");

interface In { room: Room; f: Furnished; floor: string; walls: string; ceiling: string; set: string; colours: string }
const inside = (p: Plan, st: Storey, room: Room): In | null => {
  const sh = shapeOf(st, room, p.seed);
  if (!sh) return null;
  const h = homeFor(p, room.unit, st.s), f = furnish(p, st, room, sh, h, false);
  return { room, f, floor: m(f.floor), walls: `${m(f.wall)}|${m(f.dado?.m)}`, ceiling: `${m(f.ceil)}|${f.cove}|${f.over ?? 0}`, set: [...new Set(f.placed.map(q => `${q.item.w.toFixed(1)}:${q.item.h.toFixed(2)}:${q.item.d.toFixed(2)}`))].sort().join(" "), colours: `${m(f.home.pal.cloth)}|${m(f.home.pal.wood)}` };
};
const look = (r: In): string => [r.floor, r.walls, r.ceiling, r.set].join("§");
/** a home's rooms and which lead to which */
const layoutOf = (st: Storey, unit: number): string => st.doors.filter(d => st.rooms[d.a]!.unit === unit && (d.b < 0 || st.rooms[d.b]!.unit === unit)).map(d => [st.rooms[d.a]!.kind, d.b < 0 ? "out" : st.rooms[d.b]!.kind].sort().join("-")).sort().join(" ");

describe("the buildings of a street", () => {
  // (three districts: flats and shops, a mixed quarter, villas)
  for (const [name, i, j, styles, colours] of [["Salmiya", 9, 4, 10, 15], ["Hawalli", 5, 4, 12, 18], ["villas", 4, 3, 12, 18]] as const) it(`differ: thirty round a corner of ${name}`, () => {
    const l = all(i, j), corners = [0.25, 0.5, 0.75].map(t => l[Math.floor(l.length * t)]!);
    for (const c of corners) {
      const t = [c, ...nearest(l, c, 29)];
      expect(kinds(t.map(p => String(p.look.style)))).toBeGreaterThanOrEqual(styles);
      expect(kinds(t.map(p => p.look.high.col))).toBeGreaterThanOrEqual(colours);
      // (21 at the least varied corner; how the shader dresses the windows by seed isn't counted)
      expect(kinds(t.map(outside))).toBeGreaterThanOrEqual(20);
    }
  });

  it("are never like the one next door", () => {
    let pairs = 0, style = 0, alike = 0;
    for (const [i, j] of [[9, 4], [5, 4], [4, 3], [8, 10]] as const) {
      const l = all(i, j);
      for (const p of l) for (const q of nearest(l, p, 2)) { pairs++; if (p.look.style === q.look.style) style++; if (outside(p) === outside(q)) alike++; }
    }
    expect(pairs).toBeGreaterThan(2000);
    expect(style / pairs).toBeLessThan(0.02);
    expect(alike / pairs).toBeLessThan(0.002);
  });

  it("are the same each time they're built", () => {
    const t = planned(9, 4), l = planTile({ i: 9, j: 4 }, t.bt, env, roadFinder(t.tile));
    expect(l.flatMap(q => (q.plan ? [outside(q.plan)] : []))).toEqual(all(9, 4).map(outside));
  });
});

describe("the insides", () => {
  it("of forty homes are laid out, finished and furnished forty ways", () => {
    const homes: In[] = [], plans: string[] = [], who: string[] = [];
    for (const [i, j, kind, s] of [[4, 3, "villa", 0], [9, 4, "apartment", 1]] as const) {
      let n = 0;
      for (const p of all(i, j).filter(q => q.enter && q.kind === kind)) {
        const st = n < 20 ? layoutStorey(p, s) : null, unit = kind === "villa" ? 0 : 1, room = st?.rooms.find(q => q.unit === unit && q.kind === "living");
        const r = room && st ? inside(p, st, room) : null;
        if (!r || !st) continue;
        n++; homes.push(r); plans.push(layoutOf(st, unit)); who.push(homeFor(p, unit, s).who);
      }
    }
    expect(homes.length).toBe(40);
    expect(kinds(who)).toBeGreaterThanOrEqual(11);
    expect(kinds(plans)).toBeGreaterThanOrEqual(32);
    expect(kinds(homes.map(h => h.floor))).toBeGreaterThanOrEqual(22);
    expect(kinds(homes.map(h => h.walls))).toBeGreaterThanOrEqual(28);
    expect(kinds(homes.map(h => h.ceiling))).toBeGreaterThanOrEqual(9);
    expect(kinds(homes.map(h => h.set))).toBeGreaterThanOrEqual(38);
    expect(kinds(homes.map(look))).toBe(40);
  }, 60000);

  it("of every kind of home are painted colours, and two homes of a kind other ones", () => {
    // (light as it is, 0 to 255: a dark slate is 12)
    const rich = (m: { c: readonly number[] }): number => 0.3 * m.c[0]! + 0.59 * m.c[1]! + 0.11 * m.c[2]!;
    for (const who of Object.keys(TASTES) as Who[]) {
      const l = Array.from({ length: 12 }, (_, k) => homeOf(k * 7919 + 5, who, k));
      for (const h of l) for (const m of [h.accent, h.wall, h.wall2, h.paper, h.rug, h.rugs]) { expect(rich(m), who).toBeGreaterThan(6); for (const c of m.c) expect(c >= 0 && c <= 255 && Number.isInteger(c), who).toBe(true); }
      expect(new Set(l.map(h => h.accent.c.join())).size, who).toBeGreaterThan(6);
    }
  });

  it("of the flats of one block, and of the houses side by side, are different people's", () => {
    for (const p of all(9, 4).filter(q => q.enter && q.kind === "apartment" && q.levels >= 5).slice(0, 25)) {
      const l = [1, 2, 3, 4].flatMap(s => [1, 2].map(u => homeFor(p, u, s).who));
      expect(kinds(l)).toBe(8);
    }
    const v = all(4, 3).filter(q => q.enter && q.kind === "villa");
    let same = 0, n = 0;
    for (const p of v.slice(0, 200)) for (const q of nearest(v, p, 1)) { n++; if (homeFor(p, 0, 0).who === homeFor(q, 0, 0).who) same++; }
    expect(same / n).toBeLessThan(0.05);
    // (a house is one household's, whichever floor you're on)
    for (const p of v.slice(0, 20)) expect(homeFor(p, 0, 1)).toEqual(homeFor(p, 0, 0));
  });

  it("of ten shops of a trade are ten shops", () => {
    const by = new Map<ShopType, In[]>();
    for (const [i, j] of [[9, 4], [5, 4], [4, 5]] as const) for (const p of all(i, j).filter(q => q.enter && q.shops.length)) {
      const st = layoutStorey(p, 0, p.shops[0]!.bay);
      for (const room of st?.rooms ?? []) if (room.kind === "shop" && room.shop) { const l = by.get(room.shop.type) ?? by.set(room.shop.type, []).get(room.shop.type)!; if (l.length < 10) { const r = inside(p, st!, room); if (r) l.push(r); } }
    }
    let trades = 0;
    for (const [t, l] of by) {
      if (l.length < 10) continue;
      trades++;
      expect(kinds(l.map(r => r.floor)), `${t}: floors`).toBeGreaterThanOrEqual(3);
      expect(kinds(l.map(r => r.walls)), `${t}: walls`).toBeGreaterThanOrEqual(6);
      expect(kinds(l.map(r => r.set)), `${t}: what's in them`).toBeGreaterThanOrEqual(5);
      expect(kinds(l.map(look)), t).toBe(10);
      expect(kinds(l.map(r => r.ceiling)), `${t}: ceilings`).toBeGreaterThanOrEqual(4);
      expect(kinds(l.map(r => r.colours)), `${t}: colours`).toBeGreaterThanOrEqual(6);
      // (somebody to serve you in each, wherever they stand)
      for (const r of l) expect(r.f.placed.some(q => q.item.spots?.some(e => e.kind === "till" || e.kind === "counter")), `${t}: a till`).toBe(true);
    }
    expect(trades).toBeGreaterThanOrEqual(11);
  }, 120000);

  it("of a barber's has a barber's chair, however small the shop", () => {
    let n = 0; const none: string[] = [];
    for (const [i, j] of [[5, 4], [9, 4], [4, 5]] as const) for (const p of all(i, j).filter(q => q.enter && q.shops.some(e => e.type === "barber"))) for (const e of p.shops.filter(e => e.type === "barber")) {
      const st = layoutStorey(p, 0, e.bay);
      for (const room of st?.rooms ?? []) if (room.kind === "shop" && room.shop?.type === "barber" && room.shop.bay === e.bay) { const r = inside(p, st!, room); if (!r) continue; n++; if (!r.f.placed.some(q => q.item.d === 1.9 && q.item.h === 2.05 && q.item.spots?.some(o => o.kind === "seat"))) none.push(`${i}_${j} #${p.nth} bay ${e.bay}`); }
    }
    expect(n).toBeGreaterThan(40);
    expect(none).toEqual([]);
  }, 120000);

  it("of the same kind of room differ from one building to the next", () => {
    for (const [i, j, kind, room, s] of [[9, 4, "apartment", "lobby", 0], [9, 4, "apartment", "corridor", 1], [8, 4, "commercial", "open", 1], [-4, 4, "workshop", "garage", 0], [-4, 4, "warehouse", "warehouse", 0], [5, 4, "mosque", "prayer", 0]] as const) {
      const l = all(i, j).filter(q => q.enter && q.kind === kind), got: In[] = [];
      for (const p of l) { if (got.length >= 8) break; const st = s < p.levels ? layoutStorey(p, s) : null, q = st?.rooms.find(e => e.kind === room), r = q && st ? inside(p, st, q) : null; if (r) got.push(r); }
      if (got.length < 3) throw new Error(`${kind}: only ${got.length} with a ${room}`);
      expect(kinds(got.map(look)), `${room}s`).toBeGreaterThanOrEqual(Math.ceil(got.length * 0.75));
      expect(kinds(got.map(r => r.floor + r.walls)), `${room}s' floors and walls`).toBeGreaterThanOrEqual(Math.min(3, got.length));
    }
  }, 60000);
});

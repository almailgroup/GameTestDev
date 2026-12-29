import { describe, expect, it } from "vitest";
import { drawArrays, HOME } from "../src/world/real/blocks/draw";
import { distToRing } from "../src/world/real/blocks/life";
import { inside } from "../src/world/real/blocks/mesh";
import { keepsOf } from "../src/world/real/blocks/keeps";
import { occupancy } from "../src/world/real/blocks/parking";
import { eveningOf, fullness, keeperOf, keepsNight, type Keeper } from "../src/world/real/diwaniyas/keepers";
import { packRoads, unpackRoads } from "../src/world/real/packedRoads";
import { env, planned } from "./helpers/rooms";

/** Who keeps a diwaniya, and when (src/world/real/diwaniyas/keepers.ts), over real districts: new ones and old. */
const DISTRICTS: [string, number, number][] = [["Rumaithiya", 9, 6], ["Salwa", 5, 6], ["Sabah al-Salem's side", 2, 9], ["Mubarak al-Kabeer's side", -12, 13], ["the far south", -5, 73], ["Jahra's side", -40, -12]];
const kept = (i: number, j: number): Keeper[] => planned(i, j).local.flatMap(l => { const k = l.plan && keeperOf(keepsOf(l.plan)); return k ? [k] : []; });

describe("the houses that keep a diwaniya", () => {
  it("are some in every district of villas and never most, more of them Thursday to Saturday", () => {
    for (const [name, i, j] of DISTRICTS) {
      const all = kept(i, j), villas = planned(i, j).local.filter(l => l.plan?.kind === "villa").length, on = (d: number) => all.filter(k => fullness(k, d, 21) > 0).length;
      const week = [0, 1, 2, 3, 4, 5, 6].map(on);
      console.log(`${name}: ${all.length} of ${villas} houses; by the day ${week.join(" ")}; ${[...new Set(all.map(k => k.sort))].map(s => `${s} ${all.filter(k => k.sort === s).length}`).join(", ")}; ${all.filter(k => k.women).length} the women's`);
      expect(all.length / villas, name).toBeGreaterThan(0.015);
      expect(all.length / villas, name).toBeLessThan(0.25);
      for (const n of week) { expect(n, name).toBeGreaterThan(1); expect(n / villas, name).toBeLessThan(0.18); }
      expect((week[4]! + week[5]! + week[6]!) / 3, name).toBeGreaterThan((week[0]! + week[1]! + week[2]! + week[3]!) / 4 * 1.25);
      // (no one sort is most of a district's)
      for (const s of new Set(all.map(k => k.sort))) expect(all.filter(k => k.sort === s).length / all.length, `${name}: ${s}`).toBeLessThan(0.4);
    }
  }, 60000);

  it("open from about half past seven till half past midnight, filling and emptying by degrees", () => {
    for (const [, i, j] of DISTRICTS) for (const k of kept(i, j)) {
      expect(k.from).toBeGreaterThanOrEqual(19.5);
      expect(k.to).toBeLessThanOrEqual(24.5);
      expect(k.to - k.from).toBeGreaterThan(1.8);
      const d = [0, 1, 2, 3, 4, 5, 6].find(q => keepsNight(k.nights, q))!;
      for (const h of [3, 9, 13, 19.4]) expect(fullness(k, d, h)).toBe(0);
      let last = 0;
      for (let h = 19; h < 25; h += 0.05) { const f = fullness(k, h < 24 ? d : (d + 1) % 7, h % 24); if (last > 0.15 && f > 0) expect(Math.abs(f - last)).toBeLessThan(0.1); last = f; }
      // (after midnight it's still last night's: not the next day's)
      if (k.to > 24.1) expect(fullness(k, (d + 1) % 7, 0.05)).toBeGreaterThan(0);
    }
    expect(eveningOf(0, 0.3)).toEqual({ day: 6, hour: 24.3 });
  }, 60000);

  it("are the same ones whoever asks, and are written down with their doors", () => {
    const t = planned(-12, 13), a = drawArrays(t.tile, t.bt, env, 0, []);
    let n = 0;
    for (let q = 0; q < a.homes.length; q += HOME.SIZE) { const p = t.local[a.homes[q + HOME.index]!]!.plan!, k = a.homes[q + HOME.keeps]!; expect(k).toBe(keepsOf(p)); if (k) { n++; expect(keeperOf(k)).toEqual(keeperOf(keepsOf(p))); } }
    expect(n).toBe(kept(-12, 13).length);
    // (every house that built one a street door of its own has it in use)
    for (const l of t.local) if (l.plan?.kind === "diwaniya" && l.plan.enter) expect(keepsOf(l.plan)).toBeGreaterThan(0);
  }, 60000);

  it("have their guests' cars along the wall on their own evenings", () => {
    const t = planned(-12, 13), a = drawArrays(t.tile, t.bt, env, 0, unpackRoads(packRoads(t.tile)!)), cars = a.spots.cars.filter(c => c.nights);
    expect(cars.length).toBeGreaterThan(20);
    for (const c of cars) expect(c.where).toBe("guests");
    expect(cars.filter(c => c.stay < occupancy("guests", 21)).length / cars.length).toBeGreaterThan(0.95);
  }, 60000);

  it("nothing of the house it belongs to stands in its room: no car shade, no post, no gate, no tree", () => {
    const at = (a: number[], b: number[], c: number[], u: number, v: number): number[] => [0, 1, 2].map(k => a[k]! + (b[k]! - a[k]!) * u + (c[k]! - a[k]!) * v);
    for (const [name, i, j] of DISTRICTS) {
      const { local, tile, bt } = planned(i, j), d = drawArrays(tile, bt, env, 0), P = d.mesh!.pos, I = d.mesh!.idx, bad = new Map<number, number>();
      const rooms = local.flatMap(l => (l.plan?.kind === "diwaniya" ? [{ k: l.b.seed, ring: l.ring, y0: l.plan.f0 + 0.4, y1: l.plan.f0 + 2.9, x0: Math.min(...l.ring.map(q => q[0])), x1: Math.max(...l.ring.map(q => q[0])), z0: Math.min(...l.ring.map(q => q[1])), z1: Math.max(...l.ring.map(q => q[1])) }] : []));
      expect(rooms.length, name).toBeGreaterThan(0);
      for (const k of ["tree", "palm"] as const) { const v = d.inst[k] ?? []; for (let q = 0; q < v.length; q += 6) for (const r of rooms) if (inside(v[q]!, v[q + 2]!, r.ring)) bad.set(r.k, 1); }
      for (let t = 0; t < I.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map(q => [P[I[t + q]! * 3]!, P[I[t + q]! * 3 + 1]!, P[I[t + q]! * 3 + 2]!]) as [number[], number[], number[]];
        for (const [u, v] of [[0, 0], [1, 0], [0, 1], [0.33, 0.33], [0.5, 0], [0, 0.5], [0.5, 0.5]] as const) {
          const [x, y, z] = at(a, b, c, u, v) as [number, number, number];
          for (const r of rooms) if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1 && y > r.y0 && y < r.y1 && inside(x, z, r.ring) && distToRing(x, z, r.ring) > 0.6) bad.set(r.k, (bad.get(r.k) ?? 0) + 1);
        }
      }
      expect([...bad], name).toEqual([]);
    }
  }, 90000);
});

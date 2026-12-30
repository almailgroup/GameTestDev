import { describe, expect, it } from "vitest";
import { drawArrays, HOME } from "../src/world/real/blocks/draw";
import { distToRing } from "../src/world/real/blocks/life";
import { inside } from "../src/world/real/blocks/mesh";
import { keepsOf } from "../src/world/real/blocks/keeps";
import { occupancy } from "../src/world/real/blocks/parking";
import { eveningOf, fullness, keeperOf, keepsNight, type Keeper } from "../src/world/real/diwaniyas/keepers";
import { packRoads, unpackRoads } from "../src/world/real/packedRoads";
import { TILE } from "../src/world/real/geo";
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

  it("nothing of the yard it's built in stands in its room: no car shade or post of one, no gate, wall, paving, tree or lamp, no car", () => {
    let seen = 0;
    for (const [name, i, j] of DISTRICTS) {
      const { local, tile, bt } = planned(i, j), d = drawArrays(tile, bt, env, 0, unpackRoads(packRoads(tile)!)), P = d.mesh!.pos, I = d.mesh!.idx, bad: string[] = [];
      // (just over its floor to just under its ceiling, its own walls and what's on them left out)
      const rooms = local.flatMap((l, k) => (l.plan?.kind === "diwaniya" ? [{ k, ring: l.ring, y0: l.plan.f0 + 0.03, y1: l.plan.f0 + 2.9, x0: Math.min(...l.ring.map(q => q[0])), x1: Math.max(...l.ring.map(q => q[0])), z0: Math.min(...l.ring.map(q => q[1])), z1: Math.max(...l.ring.map(q => q[1])) }] : []));
      const look = (what: string, x: number, y: number, z: number): void => { for (const r of rooms) if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1 && y > r.y0 && y < r.y1 && inside(x, z, r.ring) && distToRing(x, z, r.ring) > 0.6 && !bad.includes(`${r.k} ${what}`)) bad.push(`${r.k} ${what}`); };
      seen += rooms.length;
      for (const [what, v] of Object.entries(d.inst)) for (let q = 0; q < v!.length; q += 6) for (const y of [0.1, 1.2, 2.4]) look(what, v![q]!, v![q + 1]! + y, v![q + 2]!);
      for (const c of d.spots.cars) for (const a of [-2, 0, 2]) for (const y of [0.4, 1]) look("car", c.x - i * TILE + Math.sin(c.yaw) * a, env.ground(c.x, c.z) + y, c.z - j * TILE + Math.cos(c.yaw) * a);
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t]! * 3, b = I[t + 1]! * 3, c = I[t + 2]! * 3, x0 = Math.min(P[a]!, P[b]!, P[c]!), x1 = Math.max(P[a]!, P[b]!, P[c]!), z0 = Math.min(P[a + 2]!, P[b + 2]!, P[c + 2]!), z1 = Math.max(P[a + 2]!, P[b + 2]!, P[c + 2]!);
        if (!rooms.some(r => x1 > r.x0 && x0 < r.x1 && z1 > r.z0 && z0 < r.z1)) continue;
        // (a point every 0.4 m or so of it: a shade's cloth is wider than the room's a corner)
        const n = Math.max(1, Math.min(24, Math.ceil(Math.max(x1 - x0, z1 - z0) / 0.4)));
        for (let u = 0; u <= n; u++) for (let v = 0; u + v <= n; v++) { const [e, f] = [u / n, v / n], at = (k: number): number => P[a + k]! + (P[b + k]! - P[a + k]!) * e + (P[c + k]! - P[a + k]!) * f; look("walls", at(0), at(1), at(2)); }
      }
      expect(bad, name).toEqual([]);
    }
    expect(seen).toBeGreaterThan(60);
  }, 90000);
});

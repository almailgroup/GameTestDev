import { describe, expect, it } from "vitest";
import { byLeaf, companyOf, eveningOfThem, goodPlace, handing, seating, thereAt, type Place } from "../src/world/real/diwaniyas/company";
import { keeperOf, keepsFrom, keepsNight, SORTS, type Keeper } from "../src/world/real/diwaniyas/keepers";
import { keepsOf } from "../src/world/real/blocks/keeps";
import { inside } from "../src/world/real/blocks/mesh";
import { TILE } from "../src/world/real/geo";
import { buildStorey } from "../src/world/real/interiors/build";
import { WalkGrid } from "../src/world/real/interiors/walk";
import { sill } from "../src/game/diwaniya/Doorsteps";
import { Room } from "../src/game/diwaniya/Gathering";
import { housesOf } from "../src/game/diwaniya/houses";
import { FootMap } from "../src/playground/crowd/footmap";
import { drawArrays, HOME } from "../src/world/real/blocks/draw";
import { env, planned } from "./helpers/rooms";

// Who comes to a diwaniya, when, and where they sit (src/world/real/diwaniyas/company.ts).
const keepers: Keeper[] = [];
for (let s = 1; s < 260; s++) { const k = keeperOf(keepsFrom(s * 7331, s, true, 40)); if (k) keepers.push(k); }

describe("who comes", () => {
  it("is the same people in the same clothes every evening, and nobody's name twice in a room", () => {
    for (const k of keepers) {
      const a = companyOf(k);
      expect(JSON.stringify(companyOf({ ...k }))).toBe(JSON.stringify(a));
      expect(a.map(p => p.role).slice(0, 3)).toEqual(["host", "pours", "eldest"]);
      expect(new Set(a.map(p => p.name.en)).size).toBe(a.length);
      expect(Math.max(...a.map(p => p.years))).toBe(a[2]!.years);
      for (const p of a) { expect(p.years).toBeGreaterThan(16); expect(p.years).toBeLessThan(85); expect(p.woman).toBe(k.women); }
    }
  });
  it("differs from house to house", () => {
    const rooms = new Set(keepers.map(k => companyOf(k).slice(0, 4).map(p => p.name.en + p.years + p.wears).join()));
    expect(rooms.size).toBeGreaterThan(keepers.length * 0.97);
    expect(new Set(keepers.map(k => k.sort)).size).toBeGreaterThanOrEqual(SORTS.length - 1);
  });
  it("comes over the evening and has all gone by the end of it; the host and whoever pours stay throughout", () => {
    for (const k of keepers) for (let week = 0; week < 3; week++) {
      const e = eveningOfThem(k, 4, week);
      expect(e.length).toBeLessThanOrEqual(k.guests);
      expect(e.length).toBeGreaterThanOrEqual(3);
      for (const s of e) { expect(s.to).toBeLessThanOrEqual(k.to); expect(s.to - s.from).toBeGreaterThan(0.3); if (s.who.role !== "host" && s.who.role !== "pours") expect(s.from).toBeGreaterThanOrEqual(k.from); }
      expect(JSON.stringify(eveningOfThem(k, 4, week))).toBe(JSON.stringify(e));
    }
    const k = keepers.find(q => keepsNight(q.nights, 4) && q.to < 24)!;
    expect(thereAt(k, 4, 15)).toEqual([]);
    expect(thereAt(k, 4, (k.from + k.to) / 2).length).toBeGreaterThan(3);
    // (not the same faces at the same minute every week)
    const weeks = new Set([0, 1, 2, 3, 4].map(w => eveningOfThem(k, 4, w).map(s => s.who.n + s.from.toFixed(2)).join()));
    expect(weeks.size).toBe(5);
  });
});

describe("where they sit", () => {
  // (a room 8 by 6, its door in the middle of the south side; places round the other three)
  const places: Place[] = [];
  for (let x = -3.3; x <= 3.3; x += 0.7) places.push({ x, z: 5.6, yaw: Math.PI });
  for (let z = 1; z <= 4.8; z += 0.7) places.push({ x: -3.6, z, yaw: Math.PI / 2 }, { x: 3.6, z, yaw: -Math.PI / 2 });
  it("the eldest at the head of the room, the host by the door, a place kept by the eldest till last", () => {
    for (let seed = 1; seed < 40; seed++) {
      const s = seating(places, { x: 0, z: 0 }, { x: 3, z: 0.5 }, seed), all = [s.eldest, s.host, s.pours, ...s.rest];
      expect(new Set(all).size).toBe(places.length);
      const d = (i: number) => Math.hypot(places[i]!.x, places[i]!.z);
      expect(places[s.eldest]!.z).toBeGreaterThan(5);
      expect(Math.abs(places[s.eldest]!.x)).toBeLessThan(1.8);
      expect(d(s.host)).toBeLessThan(4.6);
      expect(Math.hypot(places[s.pours]!.x - 3, places[s.pours]!.z - 0.5)).toBeLessThan(1.6);
      const last = places[s.rest.at(-1)!]!, e = places[s.eldest]!;
      expect(Math.hypot(last.x - e.x, last.z - e.z)).toBeLessThan(1.1);
    }
  });
});

describe("the rooms, with people in them", () => {
  it("can be gone round with a pot of coffee: no part of the floor's shut off by what stands on it, and nearly everybody can be handed a cup", () => {
    let seats = 0, served = 0;
    const few: string[] = [];
    let rooms = 0;
    for (const [i, j] of [[-12, 13], [9, 6], [5, 6]] as const) planned(i, j).local.forEach((l, n) => {
      const k = l.plan && keeperOf(keepsOf(l.plan));
      if (!k) return;
      const st = buildStorey(l.plan!, 0, i * TILE, j * TILE, false)!, g = new WalkGrid(st.walk);
      for (const r of st.rooms.filter(q => q.kind === "majlis")) {
        const ring = Array.from({ length: r.ring.length / 2 }, (_, q) => [r.ring[q * 2]!, r.ring[q * 2 + 1]!] as [number, number]), here = st.spots.filter(s => s.kind === "seat" && inside(s.x, s.z, ring)), parts = new Map<number, { n: number; x: number; z: number }>();
        if (here.length < 5) continue;
        const { x0, z0, n: w, h, c, free } = st.walk;
        for (let q = 0; q < w * h; q++) { const x = x0 + (q % w + 0.5) * c, z = z0 + (Math.floor(q / w) + 0.5) * c; if (free[q] && inside(x, z, ring)) { const p = parts.get(free[q]!); if (p) p.n++; else parts.set(free[q]!, { n: 1, x, z }); } }
        const all = [...parts.values()].sort((a, b) => b.n - a.n), ok = here.filter(s => handing(g, all[0]!, { x: s.x, z: s.z, yaw: s.yaw, low: !!s.low })).length;
        expect((all[1]?.n ?? 0) * c * c, `${i}_${j} ${n} ${k.sort}`).toBeLessThan(1);
        expect(ok / here.length, `${i}_${j} ${n} ${k.sort}`).toBeGreaterThan(0.65);
        const good = here.filter(s => goodPlace(g, all[0]!, { x: s.x, z: s.z, yaw: s.yaw, low: !!s.low })).length;
        expect(good, `${i}_${j} ${n} ${k.sort}`).toBeGreaterThanOrEqual(3);
        rooms++;
        if (good < 5) few.push(`${i}_${j} ${n} ${k.sort} ${good} of ${here.length}`);
        seats += here.length; served += ok;
      }
    });
    // (five or more of them's a gathering: only the odd smallest room has fewer)
    expect(few.length / rooms, few.join()).toBeLessThan(0.02);
    expect(served / seats).toBeGreaterThan(0.97);
  }, 90000);

  it("are gone into by their guests, not by whoever's passing the open door; and nobody sits where the door stands open", () => {
    const [i, j] = [-12, 13], t = planned(i, j), a = drawArrays(t.tile, t.bt, env, 0, []);
    let rooms = 0, moved = 0;
    for (const h of housesOf({ i, j, homes: a.homes, doors: a.doors })) {
      const st = buildStorey(t.local[a.homes[+h.key.split("_")[2]! * HOME.SIZE + HOME.index]!]!.plan!, 0, i * TILE, j * TILE, false)!, foot = new FootMap(() => 0), d = h.door;
      foot.posts(sill({ ...d, y: 0 }));
      const room = new Room(st, h, foot), [sx, sz] = room.step, [mx, mz] = room.mat;
      expect(room.clear(sx, sz, mx, mz) && room.clear(mx, mz, sx, sz), h.key).toBe(true);
      for (const o of [-0.45, -0.2, 0, 0.2, 0.45]) { const x = -d.nz * d.w * o, z = d.nx * d.w * o; expect(foot.way(sx + x, sz + z, mx + x, mz + z, 0.2), `${h.key} at ${o}`).toBe(false); }
      expect(room.seats.length, h.key).toBeGreaterThanOrEqual(3);
      const by = st.spots.filter(s => s.kind === "seat" && inside(s.x, s.z, Array.from({ length: room.ring.length / 2 }, (_, q) => [room.ring[q * 2]!, room.ring[q * 2 + 1]!] as [number, number])) && byLeaf(d, s)).length;
      if (by) moved++;
      if (by) expect(room.seats.some(s => byLeaf(d, s)), h.key).toBe(false);
      rooms++;
    }
    expect(rooms).toBeGreaterThan(5);
    expect(moved).toBeGreaterThan(0);
  }, 60000);
});

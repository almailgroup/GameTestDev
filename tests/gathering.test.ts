import { describe, expect, it } from "vitest";
import { byLeaf, companyOf, eveningOfThem, goodPlace, handing, seating, thereAt, type Place } from "../src/world/real/diwaniyas/company";
import { keeperOf, keepsFrom, keepsNight, SORTS, type Keeper } from "../src/world/real/diwaniyas/keepers";
import { inside } from "../src/world/real/blocks/mesh";
import { TILE } from "../src/world/real/geo";
import { buildStorey } from "../src/world/real/interiors/build";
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
  it("can be gone round with a pot of coffee: every place somebody's to sit in can be got to, got up from and handed a cup in, enough of them for company; the eldest's at the head of the room", () => {
    const wrong: string[] = [];
    let rooms = 0, seats = 0, kept = 0;
    for (const [i, j] of [[-12, 13], [9, 6], [5, 6], [9, 63], [10, 23]] as const) {
      const t = planned(i, j), a = drawArrays(t.tile, t.bt, env, 0, []);
      for (const h of housesOf({ i, j, homes: a.homes, doors: a.doors })) {
        const st = buildStorey(t.local[a.homes[+h.key.split("_")[2]! * HOME.SIZE + HOME.index]!]!.plan!, 0, i * TILE, j * TILE, false)!, room = new Room(st, h, new FootMap(() => 0)), door = { x: room.mat[0], z: room.mat[1] }, what = `${h.key} ${h.keeper.sort}`;
        rooms++; seats += room.seats.length + room.shut.length; kept += room.seats.length;
        if (room.seats.length < 5) wrong.push(`${what}: ${room.seats.length} places of ${room.seats.length + room.shut.length}`);
        for (const s of room.seats) if (!handing(room.grid, door, s) || !goodPlace(room.grid, door, s)) wrong.push(`${what}: one out of reach`);
        const s = seating(room.seats, door, room.coffee, h.keeper.seed), d = (q: number) => Math.hypot(room.seats[q]!.x - door.x, room.seats[q]!.z - door.z), most = Math.max(...room.seats.map((_, q) => d(q)));
        if (d(s.eldest) < 0.7 * most || d(s.eldest) < d(s.host) - 0.3) wrong.push(`${what}: the eldest ${d(s.eldest).toFixed(1)} of ${most.toFixed(1)} m from the door, the host ${d(s.host).toFixed(1)}`);
        // (and the company together, however long the hall)
        const e = room.seats[s.eldest]!, apart = [s.host, ...s.rest.slice(0, 6)].map(q => Math.hypot(room.seats[q]!.x - e.x, room.seats[q]!.z - e.z));
        if (Math.max(...apart) > 9.5) wrong.push(`${what}: company ${Math.max(...apart).toFixed(1)} m apart`);
      }
    }
    expect(wrong).toEqual([]);
    expect(rooms).toBeGreaterThan(40);
    expect(kept / seats).toBeGreaterThan(0.75);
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

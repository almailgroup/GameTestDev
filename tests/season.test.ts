import { readFileSync } from "node:fs";
import * as THREE from "three";
import { afterEach, describe, expect, it } from "vitest";
import { dayOf, TODAY } from "../src/world/life/prayer";
import { fasting, isGergean, isRamadan, nightOf, ramadanOut, ramadanTraffic, ramadanWants, realRamadan, SEASON, seasonOf, setSeason } from "../src/world/life/season";
import { streetsOut, trafficLevel } from "../src/world/life/rhythm";
import { Kit } from "../src/world/kit/Kit";
import { arch, HEADROOM, HUES, railCrescent, railLantern } from "../src/world/real/season/shapes";
import { F, FLORA } from "../src/world/real/flora/catalog";
import { archSpots, dressed } from "../src/world/real/season/arches";
import { decodeTile } from "../src/world/real/tiles";
import type { TileRoad } from "../src/world/real/types";
import { bulbs, clearSpot, SeasonStreets, wears } from "../src/world/real/season/SeasonStreets";
import { iftarTable } from "../src/game/season/iftarTable";
import { Iftar } from "../src/game/season/Iftar";
import { BACK, ROOM, seated, outOf, seatOf, setsTables, stageAt, tableAt, TABLE, type TableSpot } from "../src/game/season/iftarPlan";

afterEach(() => { setSeason(null); });

describe("Gergean every evening, for whoever chooses it", () => {
  it("is on any night of the month in its hours, and back to its three nights without", () => {
    const nights = () => Array.from({ length: 30 }, (_, d) => isGergean(d, 20)).filter(Boolean).length;
    setSeason("ramadan"); expect(nights()).toBe(3);
    setSeason("ramadan", true); expect(nights()).toBe(30); expect(isGergean(9, 12)).toBe(false); expect(isGergean(9, 23.5)).toBe(false);
    setSeason("ramadan"); expect(nights()).toBe(3);
    setSeason(null, true); expect(nights()).toBe(0);
  });
});
const boxOf = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!; };

describe("the season's switch", () => {
  it("goes by the real calendar left alone, and by what's chosen otherwise", () => {
    // (Umm al-Qura: 1447's Ramadan was 18 February to 19 March 2026; 1448's begins on 8 February 2027)
    expect(realRamadan(new Date("2026-03-01T12:00:00Z"))).toBe(true);
    expect(realRamadan(new Date("2026-02-10T12:00:00Z"))).toBe(false);
    expect(realRamadan(new Date("2026-08-01T12:00:00Z"))).toBe(false);
    expect(realRamadan(new Date("2027-02-20T12:00:00Z"))).toBe(true);
    expect(seasonOf("auto", new Date("2026-08-01T12:00:00Z"))).toBe(null);
    expect(seasonOf("auto", new Date("2026-03-01T12:00:00Z"))).toBe("ramadan");
    expect(seasonOf("off", new Date("2026-03-01T12:00:00Z"))).toBe(null);
    expect(seasonOf("ramadan", new Date("2026-08-01T12:00:00Z"))).toBe("ramadan");
    expect(seasonOf("gergean", new Date("2026-08-01T12:00:00Z"))).toBe("ramadan");
  });
  it("tells whoever asks, once a change", () => {
    const v = SEASON.version;
    expect(setSeason("ramadan")).toBe(true); expect(setSeason("ramadan")).toBe(false);
    expect(SEASON.version).toBe(v + 1); expect(isRamadan()).toBe(true);
  });
  it("counts the nights by the game's own date, the small hours to the evening before", () => {
    expect(nightOf(0, 19)).toBe(13); expect(nightOf(1, 2)).toBe(13); expect(nightOf(1, 19)).toBe(14); expect(nightOf(17, 20)).toBe(30); expect(nightOf(18, 20)).toBe(1);
  });
  it("has the children's evenings on three nights in the middle of it, and never out of season", () => {
    expect(isGergean(0, 20)).toBe(false);
    setSeason("ramadan");
    expect([0, 1, 2].every(d => isGergean(d, 20))).toBe(true);
    expect(isGergean(3, 20)).toBe(false); expect(isGergean(0, 15)).toBe(false); expect(isGergean(0, 23.5)).toBe(false); expect(isGergean(29, 20)).toBe(false);
  });
});

describe("a Ramadan day", () => {
  const m = TODAY.times.maghrib;
  it("empties the streets at sunset, and fills them till late", () => {
    const before = [streetsOut(m), trafficLevel(m), streetsOut(0.5)];
    setSeason("ramadan");
    expect(ramadanOut(m)).toBeLessThan(0.12); expect(ramadanTraffic(m)).toBeLessThan(0.12);
    expect(ramadanOut(m - 1.2)).toBeGreaterThan(0.6); expect(ramadanOut(m + 2)).toBe(1); expect(ramadanOut(1)).toBeGreaterThan(0.8);
    expect(streetsOut(m)).toBeLessThan(before[0]! * 0.4); expect(trafficLevel(m)).toBeLessThan(before[1]! * 0.4); expect(streetsOut(0.5)).toBeGreaterThan(before[2]!);
  });
  it("changes by degrees, never at a stroke", () => {
    for (const f of [ramadanOut, ramadanTraffic]) for (let h = 0; h < 24; h += 0.02) expect(Math.abs(f(h + 0.02) - f(h))).toBeLessThan(0.06);
    for (const f of [ramadanOut, ramadanTraffic]) expect(Math.abs(f(23.999) - f(0))).toBeLessThan(0.02);
  });
  it("fasts from dawn's prayer till sunset, in Ramadan alone", () => {
    expect(fasting(13)).toBe(false);
    setSeason("ramadan");
    expect(fasting(13)).toBe(true); expect(fasting(m - 0.01)).toBe(true); expect(fasting(m + 0.01)).toBe(false); expect(fasting(3)).toBe(false);
  });
  it("wants no café by day, and wants them till long after midnight", () => {
    expect(ramadanWants("cafe", 13, 1)).toBe(0); expect(ramadanWants("eat", 13, 1)).toBe(0);
    expect(ramadanWants("cafe", 22, 0.5)).toBeGreaterThan(1.5); expect(ramadanWants("cafe", 1.5, 0)).toBeGreaterThan(1.5); expect(ramadanWants("cafe", 4.2, 0)).toBe(0);
  });
});

describe("the lights", () => {
  it("has arches a lorry goes under, on feet at the two kerbs, no two looks the same", () => {
    const seen = new Set<string>();
    for (const w of [9, 13, 24, 34]) for (let look = 0; look < 60; look += 7) {
      const g = Kit.geometry(k => arch(k, w, look)), p = g.getAttribute("position"), b = boxOf(g);
      let low = Infinity;
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < w / 2 - 0.45) low = Math.min(low, p.getY(i));
      expect(low).toBeGreaterThan(HEADROOM - 0.12);
      expect(b.min.y).toBeLessThan(0); expect(b.max.x - b.min.x).toBeLessThan(w + 1.2); expect(b.max.y).toBeLessThan(14);
      expect(p.count / 3).toBeLessThan(11000);
      seen.add(`${p.count} ${b.max.y.toFixed(2)} ${low.toFixed(2)}`);
      g.dispose();
    }
    expect(seen.size).toBeGreaterThan(24);
  });
  it("has balcony things that hang on their rail, not in the air", () => {
    for (const g of [...HUES.map((_, h) => Kit.geometry(k => railLantern(k, h))), Kit.geometry(railCrescent)]) { const b = boxOf(g); expect(b.min.z).toBeLessThan(0.075); expect(b.max.y).toBeGreaterThan(-0.12); expect(b.min.y).toBeGreaterThan(-0.95); expect(g.getAttribute("position").count / 3).toBeLessThan(1100); }
  });
  it("dresses some balconies and not others, the same every night", () => {
    let on = 0; const kinds = new Set<string>();
    for (let h = 0; h < 40; h++) for (let i = 0; i < 20; i++) { const w = wears(h * 0.617, i); expect(wears(h * 0.617, i)).toEqual(w); if (w.kind) { on++; kinds.add(`${w.kind}`); } }
    expect(on / 800).toBeGreaterThan(0.35); expect(on / 800).toBeLessThan(0.7); expect(kinds.size).toBe(4);
  });
  it("strings the bulbs along the rail, under its top and just outside it", () => {
    const rail = [10, 20, 13, 20, 8, 0.4, 1];
    for (const kind of ["swag", "drops"] as const) {
      const out: number[] = [], wires: number[] = [];
      bulbs(rail, 0, { kind, hue: 0 }, 0.2, out, wires);
      expect(out.length / 4).toBeGreaterThan(12); expect(out.length / 4).toBeLessThan(90); expect(wires.length % 6).toBe(0);
      for (let i = 0; i < out.length; i += 4) { expect(out[i]).toBeGreaterThanOrEqual(10); expect(out[i]).toBeLessThanOrEqual(13); expect(out[i + 1]).toBeLessThan(8); expect(out[i + 1]).toBeGreaterThan(7); expect(out[i + 2]! - 20).toBeCloseTo(0.06, 5); }
    }
  });
  it("stands no arch in a palm: along a little, or not there at all", () => {
    const spot = (z: number) => ({ x: 0, z, yaw: 0, w: 24, ya: 0, yb: 0, look: 3 }), a = { ...spot(0), or: [spot(3), spot(-5)] }, palms = (...z: number[]) => { const p = FLORA.map(() => [] as number[]); p[F["date-palm-adult"]] = z.flatMap(q => [1, 0, q, 0, 1, 1]); return p; };
    expect(clearSpot(a, palms(9))!.z).toBe(0); expect(clearSpot(a, palms(0))!.z).toBe(-5); expect(clearSpot(a, palms(-1, 5))!.z).toBe(-5); expect(clearSpot(a, palms(-5, 0, 3))).toBe(null);
    expect(clearSpot(a, FLORA.map(() => []))!.z).toBe(0);
  });
  it("are planned over the main streets alone, apart, and well off the junctions", () => {
    // (Salmiya's own tile, with Salem Al-Mubarak Street in it, and one in the desert)
    const tile = decodeTile(readFileSync("public/assets/real/tiles/9_3.bin")), l = archSpots(tile), named = tile.roads.filter(dressed);
    expect(named.length).toBeGreaterThan(0); expect(dressed({ cls: "residential", name: "Salem Al-Mubarak Street" })).toBe(false); expect(dressed({ cls: "secondary", name: "Street 12" })).toBe(false);
    expect(l.length).toBeGreaterThan(5); expect(l.length).toBeLessThan(60);
    const off = (x: number, z: number, r: TileRoad) => { let d = Infinity; for (let i = 1; i < r.pts.length; i++) { const [ax, az] = r.pts[i - 1]!, [bx, bz] = r.pts[i]!, dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(ax + dx * t - x, az + dz * t - z)); } return d; };
    for (const [k, a] of l.entries()) {
      for (const b of l.slice(k + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(65);
      for (const s of [a, ...(a.or ?? [])]) {
        expect(s.w).toBeLessThan(41); expect(Math.hypot(s.x - a.x, s.z - a.z)).toBeLessThan(13);
        // (its feet: on no carriageway)
        for (const q of [-0.5, 0.5]) { const x = s.x + Math.cos(s.yaw) * s.w * q, z = s.z - Math.sin(s.yaw) * s.w * q; for (const r of tile.roads) if (!r.tunnel) expect(off(x, z, r)).toBeGreaterThan(r.width / 2 - 0.3); }
      }
    }
  });
  it("goes up with the season, a tile at a time, and comes down with all of it", () => {
    const scene = new THREE.Scene(), lamps = new Set<string>(), solid = new Set<unknown>();
    const rails: number[] = [];
    for (let i = 0; i < 60; i++) rails.push(i * 6, 0, i * 6 + 3, 0, 4 + (i % 4) * 3, Math.floor(i / 4) * 0.37, i % 4);
    const tile = (key: string, dist: number) => ({ key, ready: true, dist, spots: { rails }, laid: { arches: [{ x: 5, z: 8, yaw: 0.3, w: 13, ya: 2, yb: 2.1, look: 17 }] } as never });
    const two = [tile("a", 0), tile("b", 300)];
    const s = new SeasonStreets({ scene, mobile: false, world: { lifeTiles: () => two },
      lamps: { addGroup: k => { lamps.add(k); }, removeGroup: k => { lamps.delete(k); } }, solids: { addBoxes: l => { solid.add(l); return l; }, remove: b => { solid.delete(b); } } });
    const run = (n: number) => { for (let i = 0; i < n; i++) s.update({ x: 0, z: 0 }, 0.13); };
    run(5);
    expect(scene.children).toHaveLength(0);
    setSeason("ramadan");
    run(12); expect(s.stats.arches).toBeGreaterThan(0);
    run(20); expect(s.stats.arches).toBe(2); expect(s.stats.bulbs).toBeGreaterThan(100); expect(s.stats.hung).toBeGreaterThan(0);
    expect(lamps.size).toBe(2); expect(solid.size).toBe(2);
    setSeason(null); run(1);
    expect(scene.children).toHaveLength(0); expect(lamps.size).toBe(0); expect(solid.size).toBe(0); expect(s.stats).toEqual({ arches: 0, bulbs: 0, hung: 0, tiles: 0 });
  });
});

describe("iftar by the mosque", () => {
  const day = dayOf(0), m = day.times.maghrib;
  it("is laid in the afternoon, waited at, eaten at the call, and gone by night", () => {
    for (const secs of [120, 600, 3600]) {
      expect(stageAt(m - 3, secs, day)).toBe("away"); expect(stageAt(m - 1.2, secs, day)).toBe("laid"); expect(stageAt(m - 0.1, secs, day)).toBe("waiting");
      expect(stageAt(m + 0.01, secs, day)).toBe("eating"); expect(stageAt(m + 0.9, secs, day)).toBe("after"); expect(stageAt(m + 2, secs, day)).toBe("away");
    }
  });
  it("fills up one by one, all of them there before the call", () => {
    let was = 0;
    for (let h = m - 0.5; h < m; h += 0.01) { const n = seated(h, 120, 6, day); expect(n).toBeGreaterThanOrEqual(was); was = n; }
    expect(was).toBe(6); expect(seated(m - 1, 120, 6, day)).toBe(0); expect(seated(m + 0.1, 120, 6, day)).toBe(6);
  });
  it("sits them facing the table, across from each other, on the benches", () => {
    const t = { x: 4, z: -7, yaw: 0.8 };
    for (let i = 0; i < 8; i++) {
      const s = seatOf(t, i), dx = t.x - s.x, dz = t.z - s.z, ahead = dx * Math.sin(s.yaw) + dz * Math.cos(s.yaw);
      expect(ahead).toBeCloseTo(TABLE.bench, 5);
      for (let j = 0; j < i; j++) { const q = seatOf(t, j); expect(Math.hypot(q.x - s.x, q.z - s.z)).toBeGreaterThan(0.7); }
    }
  });
  it("lets them out by the bench's nearer end, whoever's by it first, and through no table", () => {
    const t = { x: 0, z: 0, yaw: 0 };
    for (let i = 0; i < 8; i++) { const s = seatOf(t, i), o = outOf(t, i); expect(Math.sign(o.x)).toBe(Math.sign(s.x)); expect(Math.sign(o.z)).toBe(Math.sign(s.z)); expect(Math.abs(o.z)).toBeGreaterThan(TABLE.deep / 2 + 0.2); expect(Math.abs(o.x)).toBeGreaterThan(TABLE.long / 2 + 0.7); expect(o.turn).toBe(Math.abs(s.x) > 0.7 ? 0 : 1); }
  });
  it("isn't climbed on, jumped over or fought at, and is open ground a few steps away", () => {
    const i = new Iftar({} as never), t = { x: 10, z: -4, yaw: 0.6 }, at = (u: number, v: number): [number, number] => [t.x + u * Math.cos(t.yaw) + v * Math.sin(t.yaw), t.z - u * Math.sin(t.yaw) + v * Math.cos(t.yaw)];
    expect(i.over(...at(0, 0))).toBe(false);
    (i as unknown as { at: unknown }).at = { door: {}, tables: [{ spot: t }] };
    for (const [u, v] of [[0, 0], [1.6, TABLE.bench], [-1.6, -TABLE.bench], [0, 1.05]] as const) expect(i.over(...at(u, v))).toBe(true);
    for (const [u, v] of [[3, 0], [0, 2.2]] as const) { expect(i.over(...at(u, v))).toBe(false); expect(i.over(...at(u, v), 1.6)).toBe(true); }
    expect(i.over(...at(5, 0), 1.6)).toBe(false);
    // (and getting up from it leaves him clear of the bench, on the ground the table was given)
    const stood = TABLE.bench - 0.2 + BACK; expect(stood).toBeGreaterThan(TABLE.bench + 0.16 + 0.32); expect(stood).toBeLessThan(ROOM.v);
  });
  it("stands on clear level ground out of the door's way, and nowhere at all if there's none", () => {
    const door = { x: 0, z: 0, heading: 0 }, flat = { gap: () => 1, height: () => 3, taken: () => false }, a = tableAt(door, flat)!, b = tableAt(door, flat, [a])!;
    // (you go in to the north, +z: they're out in front, −z, to a side)
    for (const t of [a, b]) { expect(t.z).toBeLessThan(0); expect(Math.abs(t.x)).toBeGreaterThan(3); }
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(5.3);
    expect(tableAt(door, { ...flat, taken: () => true })).toBe(null); expect(tableAt(door, { ...flat, gap: () => 0.1 })).toBe(null);
    expect(tableAt(door, { ...flat, height: (x, z) => 3 + (x + z) * 0.2 })).toBe(null);
    const right: TableSpot = tableAt(door, { ...flat, taken: x => x > 0 })!;
    expect(right.x).toBeLessThan(0);
  });
  it("is by some mosques, not all", () => { let n = 0; for (let i = 0; i < 400; i++) if (setsTables(i * 37, i * 91)) n++; expect(n).toBeGreaterThan(180); expect(n).toBeLessThan(300); });
  it("has a table that isn't heavy to draw, and none alike by another", () => {
    const g = [0, 1, 2, 3].map(i => Kit.geometry(k => iftarTable(k, i)));
    for (const q of g) { expect(q.getAttribute("position").count / 3).toBeLessThan(9000); expect(boxOf(q).min.y).toBeGreaterThan(-0.01); }
    expect(new Set(g.map(q => q.getAttribute("position").count)).size).toBeGreaterThan(1);
  });
});

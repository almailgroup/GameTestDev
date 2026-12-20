import { beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { readFileSync } from "node:fs";
import { cityGround, countryGround, fakeCanvas } from "./helpers/cityMap";
import { Metro } from "../src/world/kuwait/metro/Metro";
import { rectPoint, rectSamples, rectsOverlap, SHAHEED, type Rect } from "../src/world/kuwait/metro/places";
import { Failaka, FAILAKA } from "../src/world/kuwait/Failaka";
import { AT, FROM, RISE, SCALE } from "../src/world/kuwait/country/layout";
import { RoadGrid } from "../src/world/traffic/roadnet";
import type { Road } from "../src/world/traffic/roads";
import type { KitSolid } from "../src/world/kit/Kit";
import type { KuwaitMap } from "../src/world/kuwait/KuwaitMap";
import type { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { atBoarding, berthOf, CRUISE, landingOf, STERN_GAP, trapezoid, TURN_OFF, Voyage } from "../src/playground/world/ferry";

/**
 * The parks, cultural hubs, stadiums, Green Island and Failaka: each where it should be (on land,
 * off the roads, clear of everything else built), and the ferry between Ras Salmiya and Failaka
 * (all its way at sea, its timetable's arithmetic).
 */

/** the old town's real streets (city.json), as City lays them */
function oldTownRoads(): Road[] {
  const data = JSON.parse(readFileSync("public/assets/maps/city.json", "utf8")) as { roads: { k: string; w: number; o: number; p: number[] }[] };
  const out: Road[] = [];
  for (const rd of data.roads) {
    const pts: [number, number][] = [];
    for (let i = 0; i + 1 < rd.p.length; i += 2) pts.push([rd.p[i]!, rd.p[i + 1]!]);
    if (pts.length > 1) out.push({ pts, width: rd.w, lanes: 1, oneWay: !!rd.o, kind: "street", speed: 7, y: 0.1 } as Road);
  }
  return out;
}

const segGap = (pts: [number, number][], x: number, z: number) => {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]!, [bx, bz] = pts[i]!, dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
};

const solidRect = (s: KitSolid): Rect => ({ x: s.x, z: s.z, yaw: s.yaw, w: s.w, d: s.d });

describe("Al Shaheed Park", () => {
  it("keeps to the strip between the old town's streets (a pavement's width clear of every one)", () => {
    const roads = oldTownRoads();
    for (const [z, xa, xb] of SHAHEED) for (let x = xa; x <= xb; x += 2) {
      for (const r of roads) expect(segGap(r.pts, x, z), `(${x.toFixed(0)}, ${z}) by a ${r.width} m road`).toBeGreaterThan(r.width / 2 + 3);
    }
  });
});

describe("the city's places", () => {
  let metro: Metro, city: KuwaitMap, grid: RoadGrid;
  beforeAll(() => {
    fakeCanvas();
    city = cityGround();
    const old = oldTownRoads();
    metro = new Metro(new THREE.Scene(), city, () => {}, null, true, old);
    grid = new RoadGrid([...metro.roads, ...old]);
  }, 120000);

  const NAMES = ["Al Shaheed Park", "Green Island", "The Scientific Center", "Ferry terminal", "Sheikh Abdullah Al Salem Cultural Centre", "Jaber Al-Ahmad International Stadium"];

  it("are all built, with a spot to go to each", () => {
    for (const n of NAMES) expect(metro.placeSites[n], n).toBeDefined();
    const names = metro.spots.map(s => s.name);
    for (const n of ["Al Shaheed Park", "Green Island", "The Scientific Center", "Ferry to Failaka (Ras Salmiya)", "Sheikh Abdullah Al Salem Cultural Centre", "Jaber Al-Ahmad International Stadium", "Al-Sadaqua Walsalam Stadium"]) expect(names, n).toContain(n);
    expect(metro.ferryPier).not.toBeNull();
    expect(metro.floods.length).toBeGreaterThan(8);
  });

  it("stand on land, off the roads", () => {
    for (const n of NAMES) {
      const r = metro.placeSites[n]!;
      expect(city.coastAt(r.x, r.z), `${n}: on land`).toBeGreaterThan(0);
      if (n === "Al Shaheed Park") continue;
      // (the sites as claimed: the Scientific Center's and the ferry's reach out over the water, kept off the roads too)
      for (const [x, z] of rectSamples(r, 0, 4)) expect(grid.on(x, z, 0), `${n}: (${x.toFixed(0)}, ${z.toFixed(0)}) on a road`).toBe(-1);
    }
  });

  it("Green Island is on its island, round its middle", () => {
    const r = metro.placeSites["Green Island"]!;
    expect(Math.hypot(r.x - 16012, r.z - 332)).toBeLessThan(5);
    expect(city.coastAt(r.x, r.z)).toBeGreaterThan(20);
  });

  it("the places' spots are on land and off the roads", () => {
    const ours = new Set(["Al Shaheed Park", "Green Island", "The Scientific Center", "Ferry to Failaka (Ras Salmiya)", "Sheikh Abdullah Al Salem Cultural Centre", "Jaber Al-Ahmad International Stadium", "Al-Sadaqua Walsalam Stadium"]);
    for (const s of metro.spots) if (ours.has(s.name)) {
      expect(city.coastAt(s.x, s.z), `${s.name}: on land`).toBeGreaterThan(1);
      expect(grid.on(s.x, s.z, 1), `${s.name}: on a road`).toBe(-1);
    }
  });

  it("nothing else is built into them", () => {
    const sites = NAMES.map(n => metro.placeSites[n]!);
    const inSite = (s: KitSolid) => sites.some(r => {
      const c = Math.cos(r.yaw), sn = Math.sin(r.yaw), dx = s.x - r.x, dz = s.z - r.z;
      return Math.abs(dx * c - dz * sn) < r.w / 2 && Math.abs(dx * sn + dz * c) < r.d / 2;
    });
    const mine = new Set(metro.kept.filter(inSite).map(s => s.piece));
    const ours = metro.kept.filter(s => mine.has(s.piece) && s.w > 0.3 && s.d > 0.3);
    const cells = new Map<string, KitSolid[]>();
    for (const s of ours) { const k = `${Math.floor(s.x / 50)},${Math.floor(s.z / 50)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(s); }
    const clashes: string[] = [];
    for (const t of metro.kept) {
      if (mine.has(t.piece) || t.w < 0.3 || t.d < 0.3) continue;
      const i0 = Math.floor(t.x / 50), j0 = Math.floor(t.z / 50);
      for (let i = i0 - 2; i <= i0 + 2; i++) for (let j = j0 - 2; j <= j0 + 2; j++) for (const s of cells.get(`${i},${j}`) ?? []) {
        if (s.y1 <= t.y0 + 0.05 || t.y1 <= s.y0 + 0.05) continue;
        if (rectsOverlap(solidRect(s), solidRect({ ...t, w: t.w - 0.4, d: t.d - 0.4 }))) clashes.push(`${t.x.toFixed(1)},${t.z.toFixed(1)} ${t.w.toFixed(1)}×${t.d.toFixed(1)}`);
      }
    }
    expect(clashes.slice(0, 10)).toEqual([]);
  });

  describe("the ferry", () => {
    let country: KuwaitMap, failaka: Failaka;
    beforeAll(() => {
      country = countryGround({ scale: SCALE, rise: RISE, from: FROM, at: AT });
      failaka = new Failaka(new THREE.Scene(), country, { addBoxes: () => {} } as unknown as PhysicsWorld, true);
    }, 60000);

    const coast = (x: number, z: number) => (city.contains(x, z) ? city.coastAt(x, z) : country.coastAt(x, z));

    it("Failaka's village, temple and digs are on the island, its pier reaches the sea", () => {
      for (const [x, z] of [FAILAKA.village, FAILAKA.temple, FAILAKA.dilmun]) expect(country.coastAt(x!, z!), `(${x}, ${z})`).toBeGreaterThan(20);
      const p = failaka.pier!;
      expect(p).not.toBeNull();
      expect(country.coastAt(p.x + p.dir[0] * p.len, p.z + p.dir[1] * p.len)).toBeLessThan(-20);
      for (const s of failaka.spots) expect(country.coastAt(s.x, s.z), s.name).toBeGreaterThan(0);
      // (nothing built in the sea but the pier, the boats on the beach and the umbrellas at the water's edge)
      const pierPiece = failaka.kept[0]!.piece;
      const wet = failaka.kept.filter(s => s.piece !== pierPiece && s.w * s.d > 4 && country.coastAt(s.x, s.z) < -3);
      expect(wet.map(s => `${s.x.toFixed(0)},${s.z.toFixed(0)}`).slice(0, 10)).toEqual([]);
    });

    it("crosses at sea all the way, both ways", () => {
      const a = metro.ferryPier!, b = failaka.pier!;
      for (const [from, to, lane] of [[a, b, 1], [b, a, 1]] as const) {
        const v = new Voyage(from, to, lane);
        const dry: string[] = [];
        for (let t = 0; t <= v.duration; t += 1) {
          const p = v.at(t);
          // (the boat's 9 m across: its middle is never within 6 m of the shore)
          if (coast(p.x, p.z) > -6) dry.push(`${t}s ${v.phase(t)} (${p.x.toFixed(0)}, ${p.z.toFixed(0)}): ${coast(p.x, p.z).toFixed(0)}`);
        }
        expect(dry.slice(0, 8), `${from.name} to ${to.name}`).toEqual([]);
      }
    });

    it("leaves one berth and ends at the other, bows out to sea, in about five minutes", () => {
      const a = metro.ferryPier!, b = failaka.pier!, v = new Voyage(a, b, 1);
      const A = berthOf(a), B = berthOf(b), p0 = v.at(0), p1 = v.at(v.duration);
      expect(Math.hypot(p0.x - A.x, p0.z - A.z)).toBeLessThan(0.01);
      expect(Math.abs(Math.sin(p0.yaw - A.yaw))).toBeLessThan(0.02);
      expect(Math.hypot(p1.x - B.x, p1.z - B.z)).toBeLessThan(0.01);
      expect(Math.cos(p1.yaw - B.yaw)).toBeGreaterThan(0.999);
      expect(v.duration).toBeGreaterThan(150);
      expect(v.duration).toBeLessThan(420);
      expect(v.phase(1)).toBe("run");
      expect(v.phase(v.times.run + 1)).toBe("turn");
      expect(v.phase(v.duration - 1)).toBe("back");
      expect(v.phase(v.duration + 1)).toBe("done");
      // (never faster than it cruises, never jumping; slowing to a stop before the swing)
      let last = v.at(0), top = 0;
      for (let t = 0.5; t <= v.duration; t += 0.5) {
        const p = v.at(t), sp = Math.hypot(p.x - last.x, p.z - last.z) / 0.5;
        top = Math.max(top, sp);
        expect(sp).toBeLessThan(CRUISE + 0.5);
        last = { ...p };
      }
      expect(top).toBeGreaterThan(CRUISE * 0.9);
      const st = v.at(v.times.run - 0.25), en = v.at(v.times.run);
      expect(Math.hypot(st.x - en.x, st.z - en.z) / 0.25).toBeLessThan(0.6);
    });

    it("the two ways keep apart", () => {
      const a = metro.ferryPier!, b = failaka.pier!;
      const out = new Voyage(a, b, 1), back = new Voyage(b, a, 1);
      let closest = Infinity;
      for (let t = 0; t < out.times.run; t += 2) {
        const p = out.at(t);
        if (Math.hypot(p.x - berthOf(a).x, p.z - berthOf(a).z) < 600 || Math.hypot(p.x - berthOf(b).x, p.z - berthOf(b).z) < 600) continue;
        for (let u = 0; u < back.times.run; u += 2) { const q = back.at(u); closest = Math.min(closest, Math.hypot(p.x - q.x, p.z - q.z)); }
      }
      expect(closest).toBeGreaterThan(40);
    });

    it("is boarded at the end of the pier, and leaves you on it", () => {
      for (const p of [metro.ferryPier!, failaka.pier!]) {
        const l = landingOf(p);
        expect(atBoarding(p, l.x, l.y, l.z)).toBe(true);
        // (not from the shore end, nor off the side, nor from the water)
        expect(atBoarding(p, p.x + p.dir[0] * 4, p.top, p.z + p.dir[1] * 4)).toBe(false);
        const [ex, ez] = rectPoint({ x: p.x, z: p.z, yaw: Math.atan2(p.dir[0], p.dir[1]), w: 0, d: 0 }, 9, p.len - 4);
        expect(atBoarding(p, ex, p.top, ez)).toBe(false);
        expect(atBoarding(p, l.x, p.top - 3, l.z)).toBe(false);
        // (the boat lies off the end, clear of the pier)
        const B = berthOf(p);
        expect(Math.hypot(B.x - B.end[0], B.z - B.end[1])).toBeCloseTo(STERN_GAP, 5);
      }
    });
  });
});

describe("the ferry's arithmetic", () => {
  it("speeds up, cruises and slows to a stop", () => {
    const r = trapezoid(1000, 20, 1);
    expect(r.at(0)).toBe(0);
    expect(r.at(r.T)).toBe(1000);
    expect(r.T).toBeCloseTo(1000 / 20 + 20, 5);
    // (too short to reach full speed)
    const s = trapezoid(50, 20, 1);
    expect(s.T).toBeCloseTo(2 * Math.sqrt(50), 5);
    expect(s.at(s.T / 2)).toBeCloseTo(25, 5);
    expect(TURN_OFF).toBeGreaterThan(STERN_GAP + 20);
  });
});

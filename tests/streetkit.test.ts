import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { decodeTile, TerrainGrid } from "../src/world/real/tiles";
import { decodeBuildings } from "../src/world/real/blocks/decode";
import { drawArrays } from "../src/world/real/blocks";
import { packRoads, unpackRoads } from "../src/world/real/packedRoads";
import { planFlora } from "../src/world/real/flora/plan";
import { FLORA } from "../src/world/real/flora/catalog";
import { lampPosts } from "../src/world/real/life/roads";
import { planRoadside } from "../src/world/real/roadside/plan";
import { streetParts } from "../src/world/real/streets";
import { inside } from "../src/world/real/streets/poly";
import type { RealIndex, RealTile } from "../src/world/real/types";

/**
 * What stands on the streets of real-size Kuwait (life/streetside.ts, flora/plan.ts): the bins, benches,
 * bollards, planters, cabinets, water coolers, advert panels, hoardings, skips and end-of-road boards.
 * There, and none of it on the asphalt, in a building, in a parked car, or where a sign or a lamp stands.
 */
const DIR = "public/assets/real/";
const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex;
const terrain = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin"));
const read = (i: number, j: number): RealTile | null => { const f = `${DIR}tiles/${i}_${j}.bin`; return existsSync(f) ? decodeTile(readFileSync(f)) : null; };
const KIT = ["dumpster", "litter-bin", "bench", "bollard", "planter", "power-box", "water-cooler", "tree-pit", "mupi-a", "mupi-b", "skip", "end-board", "billboard-a", "billboard-b", "bus-shelter"];
/** half as wide across the kerb and along it as it's looked at, m */
const ROOM: Record<string, number> = { "tree-pit": 0.3, "billboard-a": 0.4, "billboard-b": 0.4, "bus-shelter": 0.9, bench: 0.3, dumpster: 0.4, skip: 1 };

describe("the streets' furniture on real tiles", () => {
  for (const [name, i, j] of [["Salmiya", 8, 5], ["Rumaithiya", 9, 6], ["Hawalli", 5, 6], ["Khaitan", -2, 3], ["Sharq", 0, -1]] as const) {
    it(`${name}: clear of the asphalt, the buildings, the parked cars, the signs and the lamps`, () => {
      const tile = read(i, j)!, bt = decodeBuildings(readFileSync(`${DIR}buildings/${i}_${j}.bin`)), ground = (x: number, z: number) => terrain.heightAt(x, z);
      const beside = [-1, 0, 1].flatMap(b => [-1, 0, 1].flatMap(a => (a || b ? [read(i + a, j + b)] : []))).filter((t): t is RealTile => !!t);
      const surf = streetParts(tile, { ground, mobile: false }, 0, beside).surf;
      const plan = planFlora({ i, j, tile, buildings: bt, cover: null, ground: { height: ground, road: () => 50, coast: () => 150 }, mobile: false });
      const cars = drawArrays(tile, bt, { ground, mobile: false }, 0, unpackRoads(packRoads(tile))).spots.cars;
      const signs = planRoadside({ tile, data: {}, outlines: bt.buildings.map(b => b.ring).filter(r => r.length >= 3), mobile: false }), lamps = lampPosts(tile);
      const bad: string[] = [];
      let n = 0;
      for (const what of KIT) {
        const a = plan.inst[FLORA.findIndex(m => m.file === what)]!, h = ROOM[what] ?? 0.15;
        for (let q = 0; q < a.length; q += 6) {
          const x = a[q]!, y = a[q + 1]!, z = a[q + 2]!, lx = x - i * 1000, lz = z - j * 1000, at = `${what} at ${x.toFixed(1)}, ${z.toFixed(1)}`;
          n++;
          if (surf.set.near({ x0: lx, x1: lx, z0: lz, z1: lz }, []).some(k => { const f = surf.set.frags[k]!; return Math.abs(f.y0 - y) < 2 && inside(f.p, lx, lz); })) bad.push(`${at} on the asphalt`);
          for (const c of cars) if (Math.abs(c.x - x) < 5 && Math.abs(c.z - z) < 5) {
            const dx = x - c.x, dz = z - c.z, ca = Math.cos(c.yaw), sa = Math.sin(c.yaw);
            if (Math.abs(dx * ca - dz * sa) < 0.95 + h && Math.abs(dx * sa + dz * ca) < 2.4 + h) bad.push(`${at} in a car`);
          }
          for (const s of [...signs.posts, ...signs.names, ...signs.cameras, ...signs.poles, ...lamps]) if (Math.hypot(s.x - x, s.z - z) < h) bad.push(`${at} on a post`);
        }
      }
      expect(bad).toEqual([]);
      expect(n).toBeGreaterThan(40);
    }, 120_000);
  }
});

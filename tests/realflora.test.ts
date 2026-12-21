import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { decodeTile, TerrainGrid } from "../src/world/real/tiles";
import { decodeBuildings, type BuildingTile } from "../src/world/real/blocks";
import { decodeCover, type CoverTile } from "../src/world/real/cover";
import { instancesOf, ON, planFlora, roadClear, type FloraPlan } from "../src/world/real/flora/plan";
import { F, FLORA, STRIDE, TILE_MAX } from "../src/world/real/flora/catalog";
import { roofInstances } from "../src/world/real/flora/RealFlora";
import { fairyPoints } from "../src/world/real/flora/fairyLights";
import { LIT_STRIDE } from "../src/world/real/flora/plan";
import { runBlocks } from "../src/world/real/blocksBuilder";
import { urbanRoads } from "../src/world/real/streets/layout";
import type { RealIndex, RealTile } from "../src/world/real/types";

/**
 * Real-size Kuwait's trees and small things (src/world/real/flora/plan.ts), planted on real tiles: the
 * same every time, within each tile's limit, none on a road's carriageway (and, but for what stands on a
 * median or a pavement, none on its kerb, pavement or shoulder), none in a building; palms where Kuwait
 * has them (the town's medians and yards, the farms), scrub in the desert.
 */
const DIR = "public/assets/real/";
const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex;
const terrain = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin"));

interface Tile { tile: RealTile | null; buildings: BuildingTile | null; cover: CoverTile | null }
const cache = new Map<string, Promise<Tile>>();
function load(i: number, j: number): Promise<Tile> {
  const k = `${i}_${j}`;
  let p = cache.get(k);
  if (!p) {
    p = (async () => {
      const f = `${DIR}tiles/${k}.bin`, b = `${DIR}buildings/${k}.bin`, c = `${DIR}cover/${k}.bin`;
      return {
        tile: existsSync(f) ? decodeTile(readFileSync(f)) : null,
        buildings: existsSync(b) ? decodeBuildings(readFileSync(b)) : null,
        cover: existsSync(c) ? await decodeCover(readFileSync(c)) : null,
      };
    })();
    cache.set(k, p);
  }
  return p;
}

/** the ground as the country's grid has it (the game's fine grid knows the roads too; here nothing's near one) */
const ground = {
  height: (x: number, z: number) => terrain.heightAt(x, z),
  road: () => 50,
  coast: (x: number, z: number) => (terrain.heightAt(x, z) > 0.2 ? 150 : -150),
};

async function plan(i: number, j: number, mobile = false): Promise<FloraPlan> {
  const t = await load(i, j);
  return planFlora({ i, j, ...t, ground, mobile, trace: true });
}

function segPt(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
  const t = L > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L)) : 0;
  return Math.hypot(px - ax - t * dx, pz - az - t * dz);
}
function inside(x: number, z: number, r: [number, number][]): boolean {
  let c = false;
  for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
    const [xa, za] = r[a]!, [xb, zb] = r[b]!;
    if ((za > z) !== (zb > z) && x < ((xb - xa) * (z - za)) / (zb - za) + xa) c = !c;
  }
  return c;
}

/** Salmiya, Rumaithiya, the Kuwait Towers' seafront, Shuwaikh's industrial area, the Fifth Ring Road, Abdali's farms */
const TILES: [string, number, number][] = [["Salmiya", 8, 4], ["Rumaithiya", 9, 6], ["the Towers", 2, -2], ["Shuwaikh", -5, 4], ["the Fifth Ring Road", 2, 6], ["Abdali", -20, -68]];

describe("real-size Kuwait's trees and small things", () => {
  it.each(TILES)("%s: the same every time, and within the tile's limit (a phone's fewer)", async (_, i, j) => {
    const a = await plan(i, j), b = await plan(i, j), m = await plan(i, j, true);
    expect(a.inst.length).toBe(FLORA.length);
    a.inst.forEach((v, k) => expect(Array.from(v)).toEqual(Array.from(b.inst[k]!)));
    expect(Array.from(a.boxes)).toEqual(Array.from(b.boxes));
    expect(a.count).toBeGreaterThan(100);
    expect(a.count).toBeLessThanOrEqual(TILE_MAX.desktop);
    expect(m.count).toBeLessThanOrEqual(TILE_MAX.phone);
    expect(m.count).toBeLessThan(a.count);
    // (every instance on its own tile, with a sane scale and height)
    for (const v of a.inst) for (let k = 0; k < v.length; k += STRIDE) {
      expect(v[k]! >= i * 1000 && v[k]! < (i + 1) * 1000 && v[k + 2]! >= j * 1000 && v[k + 2]! < (j + 1) * 1000).toBe(true);
      expect(v[k + 4]!).toBeGreaterThan(0.3);
      expect(v[k + 4]!).toBeLessThan(2.5);
      expect(Math.abs(v[k + 1]!)).toBeLessThan(200);
    }
  });

  it.each(TILES)("%s: none on a road (off the medians and pavements, none on a kerb, pavement or shoulder either), none in a building", async (_, i, j) => {
    const p = await plan(i, j), { tile, buildings } = await load(i, j);
    const urban = tile ? urbanRoads(tile) : [];
    const rings = (buildings?.buildings ?? []).filter(b => b.ring.length >= 3).map(b => b.ring);
    let bad = 0, checked = 0;
    const why: string[] = [];
    p.inst.forEach((v, m) => {
      const on = p.on![m]!;
      for (let k = 0, q = 0; k < v.length; k += STRIDE, q++) {
        const how = ON[on[q]!]!, x = v[k]!, z = v[k + 2]!;
        if (how === "road" || how === "sea") continue;
        checked++;
        for (const [ri, r] of (tile?.roads ?? []).entries()) {
          const need = how === "median" || how === "kerb" ? Math.max(1.2, r.width / 2) + 0.2 : roadClear(r, !!urban[ri]) + 0.25;
          for (let s = 0; s + 1 < r.pts.length; s++) {
            const d = segPt(x, z, r.pts[s]![0], r.pts[s]![1], r.pts[s + 1]![0], r.pts[s + 1]![1]);
            if (d < need) { bad++; if (why.length < 5) why.push(`${FLORA[m]!.file} (${how || "ground"}) at ${x.toFixed(1)}, ${z.toFixed(1)}: ${d.toFixed(2)} m from ${r.cls} (needs ${need.toFixed(2)})`); s = r.pts.length; }
          }
        }
        for (const ring of rings) if (inside(x, z, ring)) { bad++; if (why.length < 5) why.push(`${FLORA[m]!.file} (${how || "ground"}) in a building at ${x.toFixed(1)}, ${z.toFixed(1)}`); break; }
      }
    });
    expect(checked).toBeGreaterThan(50);
    expect(why).toEqual([]);
    expect(bad).toBe(0);
  });

  it("palms where Kuwait has them: the town's medians and yards, rows of them on the farms; the industrial area's tyres", async () => {
    const palms = (p: FloraPlan) => ["date-palm-juvenile", "date-palm-adult", "date-palm-old", "date-palm-dead"].reduce((n, k) => n + instancesOf(p, k as never).length, 0);
    const sal = await plan(8, 4), abd = await plan(-20, -68), shw = await plan(-5, 4);
    expect(palms(sal)).toBeGreaterThan(60);
    // (Salmiya's medians: palms traced as on one)
    const median = sal.on!.reduce((n, a) => n + a.filter(v => ON[v] === "median").length, 0);
    expect(median).toBeGreaterThan(20);
    expect(palms(abd)).toBeGreaterThan(500);
    expect(instancesOf(shw, "tyres").length + instancesOf(shw, "gas-cylinder").length).toBeGreaterThan(20);
    // (the big palms' trunks are solid; a shrub isn't)
    expect(sal.boxes.length / 7).toBeGreaterThan(30);
    expect(FLORA[F["duranta"]]!.solid).toBeUndefined();
  });

  it("fairy lights on the prestige palms (the Gulf Road's, the avenues', the roundabouts'), none on the farms", async () => {
    const towers = await plan(2, -2), abd = await plan(-20, -68), sal = await plan(8, 4);
    const lit = (p: FloraPlan) => p.lit.length / LIT_STRIDE;
    expect(lit(towers)).toBeGreaterThan(20);
    expect(lit(abd)).toBe(0);
    // (some, not every palm)
    const palms = ["date-palm-juvenile", "date-palm-adult", "date-palm-old", "fan-palm-adult", "fan-palm-old", "canary-palm"].reduce((n, k) => n + instancesOf(towers, k as never).length, 0);
    expect(lit(towers)).toBeLessThan(palms * 0.7);
    expect(lit(sal)).toBeLessThan(lit(towers) + 200);
    // each one's lights round its own trunk, up to its crown; a phone's fewer
    const d = fairyPoints(towers.lit, false), m = fairyPoints(towers.lit, true), per = d.phase.length / lit(towers);
    expect(m.phase.length).toBeLessThan(d.phase.length / 2);
    for (let k = 0; k < lit(towers); k++) {
      const x = towers.lit[k * LIT_STRIDE]!, y = towers.lit[k * LIT_STRIDE + 1]!, z = towers.lit[k * LIT_STRIDE + 2]!, h = towers.lit[k * LIT_STRIDE + 3]!;
      for (let q = k * per; q < (k + 1) * per; q++) {
        expect(Math.hypot(d.pos[q * 3]! - x, d.pos[q * 3 + 2]! - z)).toBeLessThan(1.6);
        expect(d.pos[q * 3 + 1]! - y).toBeGreaterThan(0);
        expect(d.pos[q * 3 + 1]! - y).toBeLessThan(h + 0.5);
        expect(d.phase[q]! >= 0 && d.phase[q]! < 1).toBe(true);
      }
    }
  });

  it("the rooftop tanks, AC units and dishes go to the trees' layer, the buildings draw none of them, nor their own palms", async () => {
    const { buildings } = await load(8, 4);
    const cells = 32, heights = new Float32Array((cells + 1) ** 2);
    for (let b = 0; b <= cells; b++) for (let a = 0; a <= cells; a++) heights[b * (cells + 1) + a] = terrain.heightAt(8000 + a * 1000 / cells, 4000 + b * 1000 / cells);
    const job = { i: 8, j: 4, lod: 0 as const, solidsOnly: false, mobile: false, sink: 0.3, ground: { i: 8, j: 4, cells, apron: 0, heights, low: null }, roads: null, outlines: false };
    const plain = runBlocks(job, buildings!), furnished = runBlocks({ ...job, furnish: true }, buildings!);
    expect(plain.roof ?? null).toBeNull();
    expect(Object.keys(furnished.arrays.inst)).toEqual([]);
    const n = (plain.arrays.inst.tank?.length ?? 0) + (plain.arrays.inst.ac?.length ?? 0) + (plain.arrays.inst.dish?.length ?? 0);
    expect(n).toBeGreaterThan(0);
    expect(furnished.roof!.length / 5).toBe(n / 6);
    const inst = roofInstances(furnished.roof!);
    expect(inst[F["water-tank"]]!.length / STRIDE).toBe((plain.arrays.inst.tank?.length ?? 0) / 6);
    expect(inst[F["ac-unit"]]!.length / STRIDE).toBe((plain.arrays.inst.ac?.length ?? 0) / 6);
    // (world coordinates, on the tile: a building on its edge may reach over it)
    const t = inst[F["water-tank"]]!;
    for (let k = 0; k < t.length; k += STRIDE) expect(t[k]! > 7950 && t[k]! < 9050 && t[k + 2]! > 3950 && t[k + 2]! < 5050).toBe(true);
  });
});

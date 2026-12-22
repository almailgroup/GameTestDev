// a tile's streets worked out in the worker (streetsBuilder.ts) are the ones worked out here, to the last triangle
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { Decks } from "../src/world/real/decks";
import { buildGrid, Ground, gridHeight, packTile, unpackInput } from "../src/world/real/ground";
import { crossingsOf, lampPosts, walkRoads } from "../src/world/real/life/roads";
import { packRoads } from "../src/world/real/packedRoads";
import { streetSquares } from "../src/world/real/physicsStream";
import { planRoadside } from "../src/world/real/roadside/plan";
import { buildStreets, finishStreets, streetCorridors } from "../src/world/real/streets";
import { packStreets, paintsGround, runPacks, runSigns, runStreets, streetTransferables, unpackStreets, type StreetResult } from "../src/world/real/streetsBuilder";
import { decodeTile, TerrainGrid } from "../src/world/real/tiles";
import type { RealIndex, RealTile } from "../src/world/real/types";

const DIR = "public/assets/real/";
const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex, grid = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin"));
const bare = (x: number, z: number) => grid.heightAt(x, z);
const read = (i: number, j: number): RealTile => decodeTile(readFileSync(`${DIR}tiles/${i}_${j}.bin`));
/** the City's bridges and underpasses, Sharq's coast, roundabouts, a causeway, a town far off, car parks */
const TILES: [number, number][] = [[8, 4], [0, 0], [-1, 0], [0, 7], [1, -1], [-2, 1], [-31, 3], [9, 6]];

/** what comes over from a worker: a copy, its arrays handed over */
const over = (r: StreetResult): StreetResult => { const c = structuredClone(r, { transfer: streetTransferables(r) }); if (c.decks) c.decks = Decks.from(c.decks); return c; };

/** the same array, bit for bit (toEqual takes seconds over megabytes) */
const same = (a: ArrayBufferView | null | undefined, b: ArrayBufferView | null | undefined) => {
  expect(a?.constructor).toBe(b?.constructor);
  if (a && b) expect(Buffer.compare(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), new Uint8Array(b.buffer, b.byteOffset, b.byteLength))).toBe(0);
};

describe("the streets' worker", () => {
  it("a tile sent flat comes out the same", () => {
    for (const [i, j] of TILES) { const t = read(i, j); expect(unpackStreets(structuredClone(packStreets(t)))).toEqual(t); }
  });

  it("the same corridors, streets, physics, life and signs, near and far", () => {
    let bridges = 0, dug = 0, rounds = 0, coast = 0, parks = 0;
    for (const [i, j] of TILES) {
      // (the worker's tile, and ours; the jobs in the order the game asks for them)
      const there = unpackStreets(packStreets(read(i, j))), here = read(i, j);
      const packs = runPacks(there, bare), own = packTile(streetCorridors(here, bare), here.coast);
      same(packs.corridors, own.corridors);
      same(packs.roads, packRoads(here));
      bridges += here.roads.filter(r => r.bridge).length; dug += here.roads.filter(r => r.layer < 0).length; rounds += here.roads.filter(r => r.roundabout).length;
      coast += here.coast.length; if (paintsGround(here)) parks++;
      const g = buildGrid(new Ground(unpackInput({ i, j, tiles: [own], flags: new Array(9).fill(-1), density: new Array(9).fill(0) }), bare), 1, 4, 0);
      for (const mobile of [false, true]) for (const lod of [0, 1] as const) {
        const r = over(runStreets(there, lod, bare, paintsGround(there) ? { i, j, cells: g.cells, apron: g.apron, heights: g.heights.slice() } : null, mobile));
        const a = finishStreets(r.arrays), b = buildStreets(here, lod ? { ground: bare, mobile } : { ground: bare, mobile, surface: (x, z) => gridHeight(g, x, z) }, lod);
        same(a.deckTris, b.deckTris);
        same(a.laidTris, b.laidTris);
        expect(a.group.position).toEqual(b.group.position);
        expect(a.group.children.map(m => m.name)).toEqual(b.group.children.map(m => m.name));
        a.group.children.forEach((m, k) => {
          const p = (m as THREE.Mesh).geometry, q = (b.group.children[k] as THREE.Mesh).geometry;
          expect(Object.keys(p.attributes)).toEqual(Object.keys(q.attributes));
          for (const n of Object.keys(p.attributes)) same(p.attributes[n]!.array as Float32Array, q.attributes[n]!.array as Float32Array);
          same(p.index?.array as Uint32Array, q.index?.array as Uint32Array);
          expect(p.userData).toEqual(q.userData);
          expect(p.boundingSphere).toEqual(q.boundingSphere);
        });
        if (lod) { expect(r.decks ?? r.squares ?? r.life).toBeNull(); continue; }
        const squares = b.laidTris.length ? streetSquares(i, j, b.laidTris) : [];
        expect(r.squares?.length ?? 0).toBe(squares.length);
        squares.forEach((q, k) => same(r.squares![k], q));
        const all = new Float32Array(b.deckTris.length + b.laidTris.length);
        all.set(b.deckTris); all.set(b.laidTris, b.deckTris.length);
        const d = new Decks(all);
        for (let k = 0; k < all.length; k += 9 * 97) {
          const x = (all[k]! + all[k + 3]! + all[k + 6]!) / 3, z = (all[k + 2]! + all[k + 5]! + all[k + 8]!) / 3;
          expect(r.decks!.top(x, z, all[k + 1]! + 1)).toBe(d.top(x, z, all[k + 1]! + 1));
        }
        expect(r.life!.lamps).toEqual(lampPosts(here, mobile));
        expect(r.life!.crossings).toEqual(crossingsOf(here));
        expect(walkRoads(here, true, r.life!.walks)).toEqual(walkRoads(here, true));
      }
      const outlines = Float32Array.from([4, i * 1000 + 100, j * 1000 + 100, i * 1000 + 400, j * 1000 + 100, i * 1000 + 400, j * 1000 + 400, i * 1000 + 100, j * 1000 + 400]);
      const ring: [number, number][] = [0, 1, 2, 3].map(q => [outlines[1 + q * 2]!, outlines[2 + q * 2]!]);
      expect(runSigns(there, { data: {}, mobile: false, outlines })).toEqual(planRoadside({ tile: here, data: {}, mobile: false, outlines: [ring] }));
    }
    for (const n of [bridges, dug, rounds, coast, parks]) expect(n).toBeGreaterThan(0);
  });
});

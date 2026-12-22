// a landmark built in the worker (sitesBuilder.ts) is the one built here, to the last corner; and it's asked for again if it turned out to need more ground
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import * as THREE from "three";
import { CAR_SPOTS } from "../src/world/env/carSpots";
import { FLAG_SPOTS } from "../src/world/env/flagSpots";
import { JET_SPOTS } from "../src/world/env/Jets";
import { PROP_SPOTS } from "../src/world/env/propSpots";
import { SKY_SPOTS } from "../src/world/env/skySpots";
import { SOUND_SPOTS } from "../src/world/env/soundSpots";
import { TREE_SPOTS } from "../src/world/env/treeSpots";
import { Kit } from "../src/world/kit/Kit";
import { TILE, tileKey, tileOf } from "../src/world/real/geo";
import { gridCoast, gridHeight, type GroundGrid } from "../src/world/real/ground";
import { RealSites } from "../src/world/real/RealSites";
import { onRoads, roadLines, type SiteGround } from "../src/world/real/siteGround";
import { allSites, footCentre, type Site } from "../src/world/real/sites";
import { runSite, siteTransferables, type SiteJob, type SitesBuilder } from "../src/world/real/sitesBuilder";
import { decodeOverview, decodeTile, TerrainGrid } from "../src/world/real/tiles";
import type { RealIndex, RealTile } from "../src/world/real/types";

const DIR = "public/assets/real/";
const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex, terrain = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin"));
const bare = (x: number, z: number) => terrain.heightAt(x, z);
const SITES = allSites(decodeOverview(readFileSync(DIR + "overview.bin")).roads, index.borders), flags = new Map(index.ground.map(([i, j, f]) => [`${i}_${j}`, f]));

// (a world in full detail: every tile with a ground and a coast of its own, and its roads)
const grids = new Map<string, GroundGrid>(), tiles = new Map<string, RealTile | null>();
const gridOf = (k: string): GroundGrid => {
  let g = grids.get(k);
  if (!g) {
    const [i, j] = k.split("_").map(Number) as [number, number], heights = new Float32Array(65 * 65), coast = new Float32Array(33 * 33);
    for (let b = 0; b < 65; b++) for (let a = 0; a < 65; a++) heights[b * 65 + a] = bare((i + a / 64) * TILE, (j + b / 64) * TILE) + Math.sin(a * 0.7) * 0.2;
    for (let b = 0; b < 33; b++) for (let a = 0; a < 33; a++) coast[b * 33 + a] = Math.max(-150, Math.min(150, bare((i + a / 32) * TILE, (j + b / 32) * TILE) * 20));
    grids.set(k, g = { i, j, cells: 64, apron: 0, heights, coast, shore: null, shoreN: 0 } as unknown as GroundGrid);
  }
  return g;
};
const tileAt = (k: string): RealTile | null => { if (!tiles.has(k)) { const f = `${DIR}tiles/${k}.bin`; tiles.set(k, existsSync(f) ? decodeTile(readFileSync(f)) : null); } return tiles.get(k)!; };
const world = {
  heightAt: (x: number, z: number) => gridHeight(gridOf(tileKey(...tileOf(x, z))), x, z), coastAt: (x: number, z: number) => gridCoast(gridOf(tileKey(...tileOf(x, z))), x, z), groundDetail: () => 2 as const,
  onRoad: (x: number, z: number, r: number) => {
    const [i, j] = tileOf(x, z), near = [];
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const t = tileAt(tileKey(i + a, j + b)); if (t) near.push(roadLines(t)); }
    return onRoads(near, x, z, r);
  },
  siteGround: (g: Iterable<string>, r: Iterable<string>): SiteGround => structuredClone({ grids: [...g].map(gridOf), roads: [...r].map(tileAt).filter(t => !!t).map(t => roadLines(t!)) }),
};

const LISTS = { TREE_SPOTS, PROP_SPOTS, FLAG_SPOTS, SKY_SPOTS, JET_SPOTS, CAR_SPOTS, SOUND_SPOTS } as unknown as Record<string, { list: { owner?: unknown }[]; version: number }>;
/** everything a site is, as made by one RealSites */
const made = (rs: RealSites, s: Site) => {
  const b = rs.built.get(s.id)!;
  return {
    meshes: (b.group.children as THREE.Mesh[]).map(m => ({ name: m.name, cast: m.castShadow, depth: !!m.customDepthMaterial, mat: m.material, sphere: m.geometry.boundingSphere, box: m.geometry.boundingBox, arrays: { ...Object.fromEntries(Object.entries(m.geometry.attributes).map(([k, a]) => [k, a.array])), index: m.geometry.index!.array } as Record<string, ArrayBufferView> })),
    solids: b.solids, floor: new Float32Array(b.floor), lamps: b.lamps, hangouts: b.hangouts, y: b.y, tris: b.triangles, at: b.group.position.toArray(), pier: rs.piers.get(s.id)?.top,
    spots: Object.fromEntries(Object.entries(LISTS).map(([k, l]) => [k, l.list.map(p => ({ ...p, owner: p.owner === undefined ? undefined : p.owner === b.group }))])),
  };
};
const clear = () => { for (const l of Object.values(LISTS)) l.list.length = 0; };

beforeAll(() => {
  const ctx: object = new Proxy({}, { get: (_t, k) => (k === "canvas" ? undefined : () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 })), set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) });
});
afterAll(() => { vi.unstubAllGlobals(); clear(); });

/** the worker, but here: all that goes to it and comes from it copied, as it would be */
class Worker_ implements SitesBuilder {
  free = 1;
  jobs = 0;
  async build(job: SiteJob) { this.jobs++; const r = runSite(structuredClone(job), bare, flags); return structuredClone(r, { transfer: siteTransferables(r) }); }
  dispose() {}
}

describe("the sites' worker", () => {
  // (a skin's pattern, worked out here a step of the first builder's at a time, counts as steps of it: worked out beforehand)
  beforeAll(() => { for (const k of Kit.SKINS.values()) for (const _ of k.steps?.() ?? []) { /* (all of it) */ } });
  it("builds every site as it's built here", async () => {
    const W = new Worker_();
    let trees = 0, signs = 0, again = 0, jets = 0, floors = 0, skins = 0;
    for (const s of SITES) {
      const [cx, cz] = footCentre(s), at = { x: cx, z: cz };
      clear();
      const here = new RealSites({ scene: new THREE.Scene(), world, physics: null, lamps: null }, [s]);
      here.build(s);
      const a = made(here, s);
      clear();
      const there = new RealSites({ scene: new THREE.Scene(), world, physics: null, lamps: null, builder: W }, [s]);
      const jobs = W.jobs;
      for (let k = 0; k < 400 && !there.built.has(s.id); k++) { there.update(at, [], null); await new Promise(r => setImmediate(r)); }
      if (W.jobs - jobs > 1) again++;
      const b = made(there, s);
      expect(b.meshes.map(m => m.name), s.id).toEqual(a.meshes.map(m => m.name));
      a.meshes.forEach((m, k) => {
        const q = b.meshes[k]!;
        expect([q.cast, q.depth, q.mat === m.mat], q.name).toEqual([m.cast, m.depth, true]);
        expect([q.sphere, q.box], q.name).toEqual([m.sphere, m.box]);
        expect(Object.keys(q.arrays)).toEqual(Object.keys(m.arrays));
        for (const [n, x] of Object.entries(m.arrays)) {
          const y = q.arrays[n]!;
          expect(y.constructor, `${q.name} ${n}`).toBe(x.constructor);
          expect(Buffer.compare(new Uint8Array(x.buffer, x.byteOffset, x.byteLength), new Uint8Array(y.buffer, y.byteOffset, y.byteLength)), `${q.name} ${n}`).toBe(0);
        }
        if (q.arrays.uv) signs++;
        if (/lod\dx/.test(q.name)) skins++;
      });
      const { meshes: _a, ...ra } = a, { meshes: _b, ...rb } = b;
      expect(rb, s.id).toEqual(ra);
      trees += b.spots.TREE_SPOTS!.length;
      jets += b.spots.JET_SPOTS!.length;
      if (b.floor.length) floors++;
      there.disposeAll(); here.disposeAll();
      expect(Object.values(LISTS).every(l => l.list.length === 0), s.id).toBe(true);
    }
    expect(trees).toBeGreaterThan(500);
    expect(signs).toBeGreaterThan(20);
    // (the fountains, the ground a site makes of its own, the materials that go by name)
    expect(jets).toBeGreaterThan(40);
    expect(floors).toBeGreaterThan(3);
    expect(skins).toBeGreaterThan(5);
    // (some ask about ground past what they were sent at first)
    console.log(`${SITES.length} sites, ${again} asked for again`);
  });
});

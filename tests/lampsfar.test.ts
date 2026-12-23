import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import * as THREE from "three";
import { decodeTile, TerrainGrid } from "../src/world/real/tiles";
import { decodeBuildings, type BuildingsIndex } from "../src/world/real/blocks";
import { InlineBuilder } from "../src/world/real/builder";
import { InlineBlocks } from "../src/world/real/blocksBuilder";
import { RealWorld, type LampLayer, type RealSource } from "../src/world/real/RealWorld";
import { RealLife } from "../src/world/real/life/RealLife";
import { farLamps } from "../src/world/real/life/farLamps";
import { tileDistance } from "../src/world/real/ring";
import type { PhysicsLike } from "../src/world/real/physicsStream";
import { TILE, tileKey } from "../src/world/real/geo";
import type { RealIndex } from "../src/world/real/types";
import { lampMapFor, NightLights } from "../src/world/env/NightLights";
import { LAMPS, lampPower, lampReach } from "../src/world/env/lampMap";

/**
 * The street lamps you haven't been near, in the real streaming world on the real tiles, with the game's own lamps and
 * their map: every tile that's drawn has its lamps alight in the map from where you stand, the far ones as the near ones.
 * (They used to light up only as you came to them.)
 */
const DIR = "public/assets/real/";
const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex;
const terrain = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin"));
const bidx = JSON.parse(readFileSync(DIR + "buildings/index.json", "utf8")) as BuildingsIndex;
const fileOf = (i: number, j: number) => `${DIR}tiles/${i}_${j}.bin`;

function source(): RealSource {
  return {
    index, grid: terrain, overview: null, fixture: false,
    bare: { kind: "grid", terrain: index.terrain, heights: terrain.heights },
    loadTile: async (i, j) => (existsSync(fileOf(i, j)) ? decodeTile(readFileSync(fileOf(i, j))) : null),
    buildings: new Set(bidx.tiles.map(([i, j]) => tileKey(i, j))),
    loadBuildings: async (i, j) => { const f = `${DIR}buildings/${i}_${j}.bin`; return existsSync(f) ? decodeBuildings(readFileSync(f)) : null; },
  };
}

/** a renderer that only writes down the lamps drawn into each half of each of the map's textures */
function recorder() {
  let target: THREE.WebGLRenderTarget | null = null;
  const held = new Map<THREE.WebGLRenderTarget, [string[], string[]]>();
  const half = () => (target!.viewport.x > 0 ? 1 : 0), of = (t: THREE.WebGLRenderTarget) => held.get(t) ?? held.set(t, [[], []]).get(t)!;
  const renderer = {
    autoClear: true, domElement: new EventTarget(),
    getRenderTarget: () => target, setRenderTarget: (t: THREE.WebGLRenderTarget | null) => { target = t; },
    getClearColor: (c: THREE.Color) => c, getClearAlpha: () => 1, setClearColor: () => {},
    clear: () => { of(target!)[half()] = []; },
    render: (scene: THREE.Scene) => {
      const g = (scene.children[0] as THREE.Mesh<THREE.InstancedBufferGeometry>).geometry, a = (g.getAttribute("aLamp") as THREE.InterleavedBufferAttribute).data.array;
      for (let i = 0; i < g.instanceCount; i++) of(target!)[half()].push(Array.from(a.slice(i * 5, i * 5 + 5), v => v.toFixed(2)).join(" "));
    },
  };
  /** the lamps in a half of the map that's read now */
  const shown = (h: 0 | 1): Set<string> => new Set([...held.entries()].find(([t]) => t.texture === LAMPS.uLampMap.value)?.[1][h] ?? []);
  return { renderer: renderer as unknown as THREE.WebGLRenderer, shown };
}

/** a street lamp as the map's drawn from it */
const drawn = (x: number, y: number, z: number): string => [x, z, y - 0.3, lampReach(7.6), lampPower(7.6)].map(v => Math.fround(v).toFixed(2)).join(" ");

describe("the street lamps of the tiles you haven't been near", () => {
  for (const mobile of [false, true]) it(`are alight in the lamps' map from where you stand, on ${mobile ? "a phone" : "a computer"}: every drawn tile's, the far ones' as the near ones'`, async () => {
    const scene = new THREE.Scene(), rings = { near: 600, far: 2500, hysteresis: 150 };
    const night = new NightLights(scene, { range: rings.far, map: lampMapFor(mobile, rings.far) }), rec = recorder(), groups = new Map<string, number>();
    const lamps: LampLayer = {
      addGroup: (k, flat, ground) => { groups.set(k, flat.length / 3); night.addGroup(k, flat, ground); },
      removeGroup: k => { groups.delete(k); night.removeGroup(k); },
    };
    // (a physics world that holds nothing)
    let body = 0;
    const physics: PhysicsLike = { addHeightField: () => ++body, addMesh: () => ++body, addBoxes: () => ++body, remove: (() => {}) as never };
    const rw = new RealWorld({
      scene, physics, renderer: null, mobile, source: source(), builder: new InlineBuilder((x, z) => terrain.heightAt(x, z)),
      blocks: new InlineBlocks(source().loadBuildings!), rings, blockRings: { lod0: 300, give: 100 }, budget: 1000, lamps,
    });
    const rl = new RealLife({ scene, world: rw, traffic: null, life: null, lamps, mobile, budget: 1000 });
    // Salmiya; standing there, and never anywhere else
    const x = 8.5 * TILE, z = 4.5 * TILE, eye = new THREE.PerspectiveCamera();
    eye.position.set(x, 1.7, z);
    let quiet = 0, was = -1;
    for (let k = 0; k < 4000 && quiet < 40; k++) {
      rw.update({ x, z }, null, 1 / 60);
      rl.update({ x, z }, 1 / 60);
      night.update(eye.position, 1, eye, 720, rec.renderer);
      await new Promise(r => setTimeout(r));
      const st = rw.stats, lit = groups.size;
      quiet = rw.isLoaded(x, z) && st.pending === 0 && st.blocksPending === 0 && st.fetching === 0 && lit === (quiet ? was : -1) ? quiet + 1 : rw.isLoaded(x, z) ? 1 : 0;
      was = lit;
    }
    // every tile within the far ring that has streets is drawn: near and ready, or among the far ones; none left out, none both
    const near = new Map([...rw.lifeTiles()].filter(t => t.ready).map(t => [t.key, t.tile])), far = new Map([...rw.farTiles()].map(t => [t.key, t.tile]));
    let tiles = 0;
    for (let i = 2; i <= 15; i++) for (let j = -2; j <= 11; j++) {
      if (tileDistance(x, z, i, j) > rings.far || !existsSync(fileOf(i, j))) continue;
      tiles++;
      expect(near.has(tileKey(i, j)) !== far.has(tileKey(i, j)), `tile ${i}_${j}: near ${near.has(tileKey(i, j))}, far ${far.has(tileKey(i, j))}`).toBe(true);
    }
    expect(near.size).toBeGreaterThan(0);
    expect(far.size).toBeGreaterThan(12);
    expect(tiles).toBe(near.size + [...far.keys()].filter(k => { const [i, j] = k.split("_").map(Number) as [number, number]; return tileDistance(x, z, i, j) <= rings.far; }).length);
    for (const k of far.keys()) { const [i, j] = k.split("_").map(Number) as [number, number]; expect(tileDistance(x, z, i, j), k).toBeLessThanOrEqual(rings.far + rings.hysteresis); }
    // each one's street lamps are lit: the far tiles' all of them, where the near tiles' will be
    let farLit = 0;
    for (const [k, tile] of far) { const n = farLamps(tile, mobile).length / 3; expect(groups.get(`street ${k}`) ?? 0, `tile ${k}`).toBe(n); farLit += n; }
    for (const k of near.keys()) expect(groups.get(`street ${k}`) ?? 0, `tile ${k}`).toBeGreaterThan(20);
    expect(farLit).toBeGreaterThan(2500);
    // and they're in the map that's read, by night: each far lamp in its coarse half, written as strong as any near one
    expect(night.map!.lit).toBe(true);
    expect(LAMPS.uLampNear.value.w).toBe(1);
    const coarse = rec.shown(1), fine = rec.shown(0), o = night.map!.o, mid = LAMPS.uLampFar.value;
    let inMap = 0, furthest = 0;
    for (const [k, tile] of far) {
      const f = farLamps(tile, mobile);
      for (let q = 0; q < f.length; q += 3) {
        // (the map ends where the lamps stop being drawn: a far tile's furthest corner can be past it)
        if (Math.max(Math.abs(f[q]! - mid.x), Math.abs(f[q + 2]! - mid.y)) > (o.size * o.far) / 2) continue;
        expect(coarse.has(drawn(f[q]!, f[q + 1]!, f[q + 2]!)), `a lamp of tile ${k}, ${Math.hypot(f[q]! - x, f[q + 2]! - z).toFixed(0)} m off`).toBe(true);
        inMap++;
        furthest = Math.max(furthest, Math.hypot(f[q]! - x, f[q + 2]! - z));
      }
    }
    expect(inMap).toBeGreaterThan(2000);
    expect(furthest).toBeGreaterThan(2400);
    // (the fine half has the near lamps, and those of the far tiles it reaches; the gates' and the shops' are in the coarse one too, put together)
    const small = (l: string) => +l.split(" ")[3]! < 24;
    expect(fine.size).toBeGreaterThan(100);
    for (const l of fine) if (!small(l)) expect(coarse.has(l), l).toBe(true);
    // the buildings' gate and shop lamps are lit as far off as the street lamps are, not in the near tiles alone: hundreds to a far tile
    const lampsOf = (k: string) => [...groups].reduce((n, [g, c]) => n + (g.startsWith(`${k} `) ? c : 0), 0);
    let gates = 0;
    for (const k of far.keys()) if (existsSync(`${DIR}buildings/${k}.bin`)) gates += lampsOf(k);
    expect(gates).toBeGreaterThan(3000);
    let off = 0;
    for (const l of coarse) if (small(l)) { const [lx, lz] = l.split(" ").map(Number) as [number, number]; if (Math.hypot(lx - x, lz - z) > 1500) off++; }
    expect(off).toBeGreaterThan(1000);
    // now a kilometre west: tiles that were far come near and are drawn in full. The lamps of every tile that's still drawn are
    // the ones they were: their places in the lamps' list, where they stand, how strong they are
    const held = () => new Map([...(night as unknown as { groups: Map<string, number[]> }).groups].map(([k, ids]) => [k, ids.map(i => Array.from(night.data.subarray(i * 5, i * 5 + 5)))]));
    const before = held(), x2 = x - 1000;
    quiet = 0;
    for (let k = 0; k < 4000 && quiet < 40; k++) {
      rw.update({ x: x2, z }, null, 1 / 60);
      rl.update({ x: x2, z }, 1 / 60);
      eye.position.x = Math.max(x2, eye.position.x - 4);
      night.update(eye.position, 1, eye, 720, rec.renderer);
      await new Promise(r => setTimeout(r));
      const st = rw.stats;
      quiet = rw.isLoaded(x2, z) && st.pending === 0 && st.blocksPending === 0 && st.fetching === 0 ? quiet + 1 : 0;
    }
    const now = new Set([...rw.lifeTiles()].filter(t => t.ready).map(t => t.key)), came = [...now].filter(k => !near.has(k));
    expect(came.length).toBeGreaterThan(0);
    const after = held();
    let kept = 0, moved = 0;
    for (const [k, l] of before) {
      const a = after.get(k);
      if (!a) continue;
      if (k.startsWith("street ")) expect(a, k).toEqual(l);
      // (a square of a tile where the fine ground puts a gate a hand's breadth higher than the coarse did is put again)
      if (JSON.stringify(a) === JSON.stringify(l)) kept++; else moved++;
    }
    for (const k of came) expect(after.has(`street ${k}`) && before.has(`street ${k}`), k).toBe(true);
    expect(kept).toBeGreaterThan(100);
    expect(moved).toBeLessThan(kept * 0.06);
    rl.dispose();
    rw.dispose();
    night.dispose();
    expect(groups.size).toBe(0);
  }, 240000);
});

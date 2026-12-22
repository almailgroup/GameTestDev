import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import * as THREE from "three";
import { decodeTile, TerrainGrid } from "../src/world/real/tiles";
import { decodeBuildings, drawArrays, finishBlocks, keepOneCopy, type BuildingsIndex } from "../src/world/real/blocks";
import { InlineBuilder } from "../src/world/real/builder";
import { InlineBlocks } from "../src/world/real/blocksBuilder";
import { RealWorld, type LampLayer, type RealSource } from "../src/world/real/RealWorld";
import { BLOCK_RINGS, blockLod, PATCH, tileDistance } from "../src/world/real/ring";
import { patchSolids, type PhysicsLike } from "../src/world/real/physicsStream";
import { gridHeight, type GroundGrid } from "../src/world/real/ground";
import { TILE, tileKey } from "../src/world/real/geo";
import type { RealIndex } from "../src/world/real/types";
import { NightLights } from "../src/world/env/NightLights";

/**
 * Real-size Kuwait's buildings in the streaming world (RealWorld), on the real tiles: drawn at the
 * level of detail their distance asks for, let go behind; their physics round the player only; and
 * every one standing on the ground the player sees (the streets' corridors and all), not over it.
 */
const DIR = "public/assets/real/";
const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex;
const terrain = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin"));
const bidx = JSON.parse(readFileSync(DIR + "buildings/index.json", "utf8")) as BuildingsIndex;

function source(): RealSource {
  return {
    index, grid: terrain, overview: null, fixture: false,
    bare: { kind: "grid", terrain: index.terrain, heights: terrain.heights },
    loadTile: async (i, j) => { const f = `${DIR}tiles/${i}_${j}.bin`; return existsSync(f) ? decodeTile(readFileSync(f)) : null; },
    buildings: new Set(bidx.tiles.map(([i, j]) => tileKey(i, j))),
    loadBuildings: async (i, j) => { const f = `${DIR}buildings/${i}_${j}.bin`; return existsSync(f) ? decodeBuildings(readFileSync(f)) : null; },
  };
}

/** a mock physics world: what's in, and the boxes of each compound */
function mockPhysics() {
  const bodies = new Map<number, { kind: string; boxes?: { x: number; z: number; h: number }[]; x0?: number; z0?: number }>();
  let next = 1;
  const world: PhysicsLike & { bodies: typeof bodies } = {
    bodies,
    addHeightField: (_h, _n, x0, z0) => { const id = next++; bodies.set(id, { kind: "hf", x0, z0 }); return id; },
    addMesh: () => { const id = next++; bodies.set(id, { kind: "mesh" }); return id; },
    addBoxes: b => { const id = next++; bodies.set(id, { kind: "boxes", boxes: b.map(o => ({ x: o.pos.x, z: o.pos.z, h: o.size.y })) }); return id; },
    remove: ((b: number) => { bodies.delete(b); }) as never,
  };
  return world;
}

function mockLamps() {
  const groups = new Map<string, number>();
  const layer: LampLayer & { groups: typeof groups } = { groups, addGroup: (k, flat) => { groups.set(k, flat.length / 3); }, removeGroup: k => { groups.delete(k); } };
  return layer;
}

const centre = (k: string): [number, number] => { const [i, j] = k.split("_").map(Number) as [number, number]; return [(i + 0.5) * TILE, (j + 0.5) * TILE]; };

/** stream round (x, z) until it's loaded and nothing's left in the works */
async function settle(rw: RealWorld, x: number, z: number, frames = 400): Promise<void> {
  let quiet = 0;
  for (let k = 0; k < frames && quiet < 12; k++) {
    rw.update({ x, z }, null, 1 / 60);
    await new Promise(r => setTimeout(r));
    const st = rw.stats;
    quiet = rw.isLoaded(x, z) && st.pending === 0 && st.blocksPending === 0 && st.fetching === 0 ? quiet + 1 : 0;
  }
}

describe("the buildings' levels of detail", () => {
  it("are 0 near, 1 for the rest of the near ring, 2 far, with give at the edge", () => {
    const r = BLOCK_RINGS.desktop;
    expect(blockLod(0, 0, null, r)).toBe(0);
    expect(blockLod(0, r.lod0 + 1, null, r)).toBe(1);
    expect(blockLod(0, r.lod0 + r.give - 1, 0, r)).toBe(0);
    expect(blockLod(0, r.lod0 + r.give + 1, 0, r)).toBe(1);
    expect(blockLod(1, 100, 0, r)).toBe(2);
    expect(blockLod(null, 0, 0, r)).toBeNull();
    expect(BLOCK_RINGS.phone.lod0).toBeLessThan(r.lod0);
  });
  it("split a tile's physics by the patch each piece is on", () => {
    const boxes = new Float32Array([100, 1, 100, 1, 1, 1, 0, 900, 1, 900, 1, 1, 1, 0, 130, 1, 120, 1, 1, 1, 0]);
    const tris = new Float32Array([600, 0, 100, 610, 0, 100, 600, 3, 110]);
    const p = patchSolids(0, 0, boxes, tris);
    expect(p).toHaveLength(16);
    expect(p[0]!.boxes.length).toBe(14);
    expect(p[15]!.boxes.length).toBe(7);
    expect(p[2]!.tris.length).toBe(9);
    expect(p.filter(Boolean)).toHaveLength(3);
  });
});

describe("a phone's one copy of the buildings", () => {
  const gc = (() => { setFlagsFromString("--expose-gc"); return runInNewContext("gc") as () => void; })();

  it("is all there is once they're on the graphics card: nothing here holds on to the arrays they came in", async () => {
    const bt = (await source().loadBuildings!(9, 6))!;
    const held = (() => {
      const a = drawArrays({ i: 9, j: 6 }, bt, { ground: (x, z) => terrain.heightAt(x, z), mobile: true }, 0), m = a.mesh!, refs = [m.pos, m.nor, m.col, m.win, m.wal, m.mat].map(v => new WeakRef(v)), build = finishBlocks(a);
      keepOneCopy(build);
      // (as the renderer does, once it's sent them)
      const mesh = build.group.getObjectByName("buildings") as THREE.Mesh;
      for (const v of Object.values(mesh.geometry.attributes)) (v as THREE.BufferAttribute).onUploadCallback();
      return { refs, build };
    })();
    await new Promise(r => setTimeout(r, 20));
    gc(); await new Promise(r => setTimeout(r, 20)); gc();
    expect(held.refs.filter(r => r.deref()).length, "arrays still held").toBe(0);
    // (what's needed to open a building, and to take it down, is still there)
    expect((held.build.group.getObjectByName("buildings") as THREE.Mesh).geometry.index!.array.length).toBeGreaterThan(1000);
    held.build.dispose();
  }, 60000);

  it("is drawn again where it's lost (the page away, the graphics card's memory taken): out of sight till then, and what was open still open", async () => {
    const rw = new RealWorld({
      scene: new THREE.Scene(), physics: mockPhysics(), renderer: null, mobile: true, source: source(), builder: new InlineBuilder((x, z) => terrain.heightAt(x, z)),
      blocks: new InlineBlocks(source().loadBuildings!), rings: { near: 300, far: 600, hysteresis: 100 }, blockRings: { lod0: 200, give: 100 }, budget: 1000, physicsAdd: 200, physicsKeep: 300,
    });
    const [x, z] = centre("9_6"), S = () => (rw as unknown as { slots: Map<string, { blocks: { lod: number; spots: unknown; build: { group: THREE.Group } }; opened: Map<number, unknown>; redraw: boolean }> }).slots.get("9_6")!;
    await settle(rw, x, z);
    expect(rw.setOpen(9, 6, 5, true)).toBe(true);
    const was = S().blocks, mesh = was.build.group.getObjectByName("buildings")!;
    (rw as unknown as { lostDrawing(): void }).lostDrawing();
    expect(mesh.visible).toBe(false);
    await settle(rw, x, z);
    const now = S().blocks, again = now.build.group.getObjectByName("buildings") as THREE.Mesh;
    expect(now.build).not.toBe(was.build);
    expect(S().redraw).toBe(false);
    expect(again.visible && now.build.group.visible).toBe(true);
    expect((again.geometry.getAttribute("position") as THREE.BufferAttribute).array.length).toBeGreaterThan(1000);
    // (the cars parked and the people's places as they were; the open house still cut out of it)
    expect(now.spots).toBe(was.spots);
    const o = S().opened.get(5) as { first: number; idx: ArrayLike<number> }[], a = again.geometry.index!.array;
    expect(new Set(a.slice(o[0]!.first, o[0]!.first + o[0]!.idx.length)).size, "nothing drawn of it").toBe(1);
    rw.dispose();
  }, 60000);
});

describe("the lamps of streamed tiles", () => {
  it("come and go by tile (NightLights groups), the other lamps left as they were", () => {
    const scene = new THREE.Scene(), lights = new NightLights(scene, 2, { range: 500, max: 100 });
    const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
    cam.position.set(0, 2, 0);
    lights.add([[50, 7, 0]]);
    lights.addGroup("a", [10, 3, 0, 20, 3, 0, 30, 3, 5], () => 0);
    lights.addGroup("b", [0, 3, 40], () => 0);
    lights.update(1, new THREE.Vector3(), 1, cam);
    expect(lights.stats).toEqual({ drawn: 5, lamps: 5 });
    lights.removeGroup("a");
    lights.update(1, new THREE.Vector3(), 1, cam);
    expect(lights.stats).toEqual({ drawn: 2, lamps: 2 });
    // (again under the same key: in place of the old ones; their places used again)
    lights.addGroup("b", [0, 3, 41, 0, 3, 42], () => 0);
    lights.update(1, new THREE.Vector3(), 1, cam);
    expect(lights.stats).toEqual({ drawn: 3, lamps: 3 });
    lights.removeGroup("b");
    lights.removeGroup("nothing");
    lights.update(1, new THREE.Vector3(), 1, cam);
    expect(lights.stats).toEqual({ drawn: 1, lamps: 1 });
  });
});

describe("the buildings in the streaming world", () => {
  it("draws them by distance, keeps their physics round the player, and lets them go behind", async () => {
    const physics = mockPhysics(), lamps = mockLamps(), scene = new THREE.Scene();
    const rw = new RealWorld({
      scene, physics, renderer: null, mobile: false, source: source(), builder: new InlineBuilder((x, z) => terrain.heightAt(x, z)),
      blocks: new InlineBlocks(source().loadBuildings!), rings: { near: 600, far: 1500, hysteresis: 150 }, blockRings: { lod0: 300, give: 100 },
      budget: 1000, physicsAdd: 300, physicsKeep: 420, lamps,
    });
    // Salmiya
    const [x, z] = centre("8_4");
    await settle(rw, x, z);
    expect(rw.isLoaded(x, z)).toBe(true);
    const lods = new Map<string, number>();
    for (let j = 1; j <= 7; j++) for (let i = 5; i <= 11; i++) { const b = rw.blocksOf(i, j); if (b) lods.set(tileKey(i, j), b.lod); }
    // its own tile in full; its four neighbours (500 m off) plain volumes; the rest the skyline
    expect(lods.get("8_4")).toBe(0);
    for (const k of ["7_4", "9_4", "8_3", "8_5"]) expect(lods.get(k), k).toBe(1);
    for (const [k, l] of lods) {
      const [i, j] = k.split("_").map(Number) as [number, number], d = tileDistance(x, z, i, j);
      expect(l, k).toBe(d <= 300 ? 0 : d <= 600 ? 1 : 2);
    }
    expect([...lods.values()].filter(l => l === 2).length).toBeGreaterThan(3);
    expect(rw.stats.blocks[0]).toBe(1);
    expect(rw.blocksOf(8, 4)!.triangles).toBeGreaterThan(rw.blocksOf(9, 4)!.triangles * 3);
    // the physics: the buildings on every patch within reach of the player, none beyond the give
    // (not the land border's wall: 80 m high)
    const boxBodies = () => [...physics.bodies.values()].filter(b => b.kind === "boxes" && b.boxes!.every(o => o.h < 79));
    const inReach = boxBodies();
    expect(inReach.length).toBeGreaterThan(3);
    for (const b of inReach) for (const p of b.boxes!) expect(Math.hypot(Math.max(Math.abs(p.x - x) - PATCH, 0), Math.max(Math.abs(p.z - z) - PATCH, 0))).toBeLessThan(420 + PATCH);
    expect(rw.stats.blockBodies).toBeGreaterThan(3);
    // (the solids are only drawn near: a lod-1 tile out of the physics' reach has none)
    expect(rw.solidsOf(8, 4)).not.toBeNull();
    expect(rw.solidsOf(10, 4)).toBeNull();
    // the gate and shop lamps of the tile drawn in full, lit at night
    expect(lamps.groups.get("8_4")).toBeGreaterThan(50);
    expect(lamps.groups.has("9_4")).toBe(false);
    const groupsBefore = scene.getObjectByName("real kuwait")!.children.filter(c => c.name.startsWith("blocks")).length;
    expect(groupsBefore).toBe(lods.size);
    // 4 km east (Salmiya's seafront out to the Gulf): the old tiles' buildings, their physics and lamps go
    const x2 = x + 4000;
    for (let k = 0; k <= 20; k++) { rw.update({ x: x + k * 200, z }, null, 1 / 60); await new Promise(r => setTimeout(r)); }
    await settle(rw, x2, z);
    expect(rw.blocksOf(8, 4)).toBeNull();
    expect(rw.solidsOf(8, 4)).toBeNull();
    expect(lamps.groups.has("8_4")).toBe(false);
    for (const b of boxBodies()) for (const p of b.boxes!) expect(Math.abs(p.x - x2)).toBeLessThan(420 + 2 * PATCH);
    // (only the tiles in the rings have their buildings drawn)
    const groups = scene.getObjectByName("real kuwait")!.children.filter(c => c.name.startsWith("blocks"));
    for (const g of groups) {
      const [i, j] = g.name.split(" ")[1]!.split("_").map(Number) as [number, number];
      expect(tileDistance(x2, z, i, j)).toBeLessThanOrEqual(1500 + 150);
    }
    rw.dispose();
    expect(physics.bodies.size).toBe(0);
    expect(lamps.groups.size).toBe(0);
    expect(scene.getObjectByName("real kuwait")).toBeUndefined();
  }, 120000);

  it("stands every building on the ground the player sees (no float, foundations a little into it)", async () => {
    // the old town, Hawalli, Salmiya, Rumaithiya, Jahra, Fahaheel
    for (const k of ["0_0", "4_3", "8_4", "9_6", "-30_3", "14_32"]) {
      const physics = mockPhysics();
      const rw = new RealWorld({
        scene: new THREE.Scene(), physics, renderer: null, mobile: false, source: source(), builder: new InlineBuilder((x, z) => terrain.heightAt(x, z)),
        blocks: new InlineBlocks(source().loadBuildings!), rings: { near: 300, far: 600, hysteresis: 100 }, budget: 1000, physicsAdd: 200, physicsKeep: 300,
      });
      const [x, z] = centre(k), [i, j] = k.split("_").map(Number) as [number, number];
      await settle(rw, x, z);
      expect(rw.blocksOf(i, j)?.lod, k).toBe(0);
      const solids = rw.solidsOf(i, j)!;
      expect(solids, k).not.toBeNull();
      // the ground's mesh as it's drawn at the lod-0 buildings' distances: every fine sample, every 2nd, every 4th
      const fine = (rw as unknown as { slots: Map<string, { near: { grid: GroundGrid } | null }> }).slots.get(k)!.near!.grid;
      const sub = (s: number): GroundGrid => {
        const W = fine.cells + 1 + 2 * fine.apron, m = fine.cells / s, V = m + 1, h = new Float32Array(V * V);
        for (let b = 0; b < V; b++) for (let a = 0; a < V; a++) h[b * V + a] = fine.heights[(b * s + fine.apron) * W + a * s + fine.apron]!;
        return { ...fine, cells: m, apron: 0, heights: h };
      };
      const meshes = [fine, sub(2), sub(4)];
      let n = 0;
      const float = [0, 0, 0], buried: number[] = [];
      for (const p of solids) {
        if (!p) continue;
        const B = p.boxes;
        for (let q = 0; q < B.length; q += 7) {
          const cx = B[q]!, cy = B[q + 1]!, cz = B[q + 2]!, hx = B[q + 3]!, hy = B[q + 4]!, hz = B[q + 5]!, yaw = B[q + 6]!, bottom = cy - hy;
          const c = Math.cos(yaw), s = Math.sin(yaw);
          let hi = -Infinity;
          for (const [u, v] of [[0, 0], [-0.85, -0.85], [0.85, -0.85], [0.85, 0.85], [-0.85, 0.85]] as const) {
            const px = cx + u * hx * c + v * hz * s, pz = cz - u * hx * s + v * hz * c;
            // (the world's own ground there is the fine grid's)
            if (Math.floor(px / TILE) === i && Math.floor(pz / TILE) === j) expect(Math.abs(rw.heightAt(px, pz) - gridHeight(fine, px, pz))).toBeLessThan(1e-3);
            meshes.forEach((m, mi) => { float[mi] = Math.max(float[mi]!, bottom - gridHeight(m, px, pz)); });
            hi = Math.max(hi, gridHeight(fine, px, pz) - bottom);
          }
          buried.push(hi);
          n++;
        }
      }
      buried.sort((a, b) => a - b);
      const p99 = buried[Math.floor(buried.length * 0.99)]!, max = buried[buried.length - 1]!;
      console.log(`${k}: ${n} boxes · float over the fine ground ${float[0]!.toFixed(2)} m, every 2nd ${float[1]!.toFixed(2)}, every 4th ${float[2]!.toFixed(2)} · into it median ${buried[buried.length >> 1]!.toFixed(2)}, 99% ${p99.toFixed(2)}, most ${max.toFixed(2)} m`);
      expect(n, k).toBeGreaterThan(100);
      // none floats (over any of the meshes drawn at those distances)
      expect(float[0], k).toBeLessThan(0.02);
      expect(float[2], k).toBeLessThan(0.1);
      // and none sinks in further than its footing (and what a slope adds)
      expect(buried[0]!, k).toBeGreaterThan(0.2);
      expect(p99, k).toBeLessThan(1.5);
      expect(max, k).toBeLessThan(2.5);
      rw.dispose();
    }
  }, 120000);
});

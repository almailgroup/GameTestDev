import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { TILE, tileKey, tileOf } from "../src/world/real/geo";
import { RINGS, tileDistance, wantedPatches, wantedTiles, PATCH, type Level } from "../src/world/real/ring";
import { APRON, buildGrid, CELLS, coarsen, FINE, Ground, gridHeight, joinLines, packTile, unpackInput, type GroundInput } from "../src/world/real/ground";
import { cutIntoTiles, fixtureBare, ISLE, makeFixture, SPAWN } from "../src/world/real/fixture";
import { STREET_HEIGHTS, streetCorridors } from "../src/world/real/streets";
import { PhysicsStream, type PhysicsLike } from "../src/world/real/physicsStream";
import { InlineBuilder } from "../src/world/real/builder";
import { loadRealSource, RealWorld } from "../src/world/real/RealWorld";
import { Decks } from "../src/world/real/decks";
import { gridGeometry } from "../src/world/real/terrainMesh";
import type { RealTile } from "../src/world/real/types";

/** a fixture tile's ground input (its own and its neighbours' corridors and coast) */
function inputFor(i: number, j: number): GroundInput {
  const f = makeFixture();
  const input: GroundInput = { i, j, corridors: [], coast: [], flags: [], density: [] };
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const t = f.tiles.get(tileKey(i + di, j + dj));
    if (t) { input.corridors.push(...streetCorridors(t)); input.coast.push(...t.coast); }
    input.flags.push(f.index.ground.find(g => g[0] === i + di && g[1] === j + dj)?.[2] ?? -1);
    input.density.push(t?.roads.length ?? 0);
  }
  return input;
}
const groundOf = (i: number, j: number) => new Ground(inputFor(i, j), fixtureBare);

/** a mock physics world: counts what's in */
function mockPhysics() {
  const bodies = new Map<number, { kind: string; x0?: number; z0?: number; n?: number }>();
  let next = 1;
  const world: PhysicsLike & { bodies: typeof bodies } = {
    bodies,
    addHeightField: (_h, n, x0, z0) => { const id = next++; bodies.set(id, { kind: "hf", x0, z0, n }); return id; },
    addMesh: () => { const id = next++; bodies.set(id, { kind: "mesh" }); return id; },
    addBoxes: () => { const id = next++; bodies.set(id, { kind: "boxes" }); return id; },
    remove: ((b: number) => { bodies.delete(b); }) as never,
  };
  return world;
}

describe("the tile rings", () => {
  const rings = { near: 1200, far: 3000, hysteresis: 250 };
  it("picks near and far tiles by distance, nearest first", () => {
    const w = wantedTiles(500, 500, rings, new Map());
    expect(w[0]).toMatchObject({ i: 0, j: 0, level: 0, dist: 0 });
    for (let k = 1; k < w.length; k++) expect(w[k]!.dist).toBeGreaterThanOrEqual(w[k - 1]!.dist);
    for (const t of w) {
      expect(t.dist).toBeLessThanOrEqual(rings.far);
      expect(t.level).toBe(t.dist <= rings.near ? 0 : 1);
    }
    // (tile (2, 0) is 1.5 km off: far; (1, 1) is 0.5 km: near)
    expect(w.find(t => t.i === 2 && t.j === 0)?.level).toBe(1);
    expect(w.find(t => t.i === 1 && t.j === 1)?.level).toBe(0);
  });
  it("keeps a tile's level a little past the edge (no flipping back and forth)", () => {
    // tile (2, 0) from x = 500 - 300 + ... : put the focus so it's 1300 m off (past near, inside the give)
    const x = 2000 - 1300, now = new Map<string, Level>([[tileKey(2, 0), 0], [tileKey(4, 0), 1]]);
    const w = wantedTiles(x, 500, rings, now);
    expect(tileDistance(x, 500, 2, 0)).toBeCloseTo(1300);
    expect(w.find(t => t.i === 2 && t.j === 0)?.level).toBe(0);
    // without the history it'd be far
    expect(wantedTiles(x, 500, rings, new Map()).find(t => t.i === 2 && t.j === 0)?.level).toBe(1);
    // (4, 0) 3100 m off: past far, inside the give: kept
    const x2 = 4000 - 3100;
    expect(wantedTiles(x2, 500, rings, now).find(t => t.i === 4 && t.j === 0)?.level).toBe(1);
    expect(wantedTiles(x2, 500, rings, new Map()).find(t => t.i === 4 && t.j === 0)).toBeUndefined();
    // and well past the give, let go
    expect(wantedTiles(x - 300, 500, rings, now).find(t => t.i === 2 && t.j === 0)?.level).toBe(1);
  });
  it("has phone rings smaller than the desktop's", () => {
    expect(RINGS.phone.near).toBeLessThan(RINGS.desktop.near);
    expect(RINGS.phone.far).toBeLessThan(RINGS.desktop.far);
  });
  it("wants physics patches round every point, with give", () => {
    const pts = [{ x: 100, z: 100 }, { x: 5000, z: 100 }];
    const w = wantedPatches(pts, 600, 760, new Set());
    expect(w[0]!.dist).toBe(0);
    expect(w.some(p => p.pi === Math.floor(5000 / PATCH))).toBe(true);
    for (const p of w) expect(p.dist).toBeLessThanOrEqual(600);
    // (patch 0_0 is 650 m from x = 900: past add, inside keep)
    const kept = wantedPatches([{ x: 900, z: 100 }], 600, 760, new Set(["0_0"]));
    expect(kept.some(p => p.key === "0_0")).toBe(true);
    expect(wantedPatches([{ x: 900, z: 100 }], 600, 760, new Set()).some(p => p.key === "0_0")).toBe(false);
  });
});

describe("the ground's edges", () => {
  const [si, sj] = tileOf(SPAWN[0], SPAWN[1]);
  it("matches exactly where neighbouring tiles meet (heights and normals), coast and roads and all", () => {
    let range = 0;
    for (const [di, dj] of [[1, 0], [0, 1]] as const) {
      const a = buildGrid(groundOf(si, sj), 1, APRON), b = buildGrid(groundOf(si + di, sj + dj), 1, APRON);
      const W = CELLS + 1 + 2 * APRON, V = CELLS + 1;
      let checked = 0;
      for (let k = 0; k <= CELLS; k++) {
        // a's far edge is b's near edge
        const ka = di ? (k + APRON) * W + CELLS + APRON : (CELLS + APRON) * W + k + APRON;
        const kb = di ? (k + APRON) * W + APRON : APRON * W + k + APRON;
        expect(a.heights[ka]).toBe(b.heights[kb]);
        const na = di ? k * V + CELLS : CELLS * V + k, nb = di ? k * V : k;
        for (let q = 0; q < 3; q++) expect(a.normals[na * 3 + q]).toBe(b.normals[nb * 3 + q]);
        for (let q = 0; q < 3; q++) expect(a.colors[na * 3 + q]).toBe(b.colors[nb * 3 + q]);
        checked++;
      }
      expect(checked).toBe(CELLS + 1);
      // (the edge isn't trivially flat: the coast or roads run across it)
      const edge = Array.from({ length: CELLS + 1 }, (_, k) => a.heights[di ? (k + APRON) * W + CELLS + APRON : (CELLS + APRON) * W + k + APRON]!);
      range = Math.max(range, Math.max(...edge) - Math.min(...edge));
    }
    expect(range).toBeGreaterThan(0.5);
  });
  it("gives a far tile the same points as its near self (the levels of detail meet)", () => {
    const g = groundOf(si, sj), fine = buildGrid(g, 1, APRON), far = buildGrid(g, 16, 0), sub = coarsen(fine);
    expect(far.heights).toEqual(sub.heights);
    expect(far.normals).toEqual(sub.normals);
    expect(far.colors).toEqual(sub.colors);
    expect(far.low).toEqual(sub.low);
    // and a far neighbour's edge meets this near tile's
    const nb = buildGrid(groundOf(si + 1, sj), 16, 0), W = CELLS + 1 + 2 * APRON;
    for (let k = 0; k <= 32; k++) expect(nb.heights[k * 33]).toBe(fine.heights[(k * 16 + APRON) * W + CELLS + APRON]);
  });
});

describe("the roads' corridors", () => {
  it("lay the ground to the road's heights along its middle and edges (within 2 cm)", () => {
    // a straight road climbing across bumpy ground, and a bent one on a slant
    const bare = (x: number, z: number) => 3 + 1.5 * Math.sin(x / 37) * Math.cos(z / 23) + z * 0.01;
    const roads = [
      { pts: [[100, 200], [900, 260]] as [number, number][], ys: [2, 9], half: 8, blend: 6, mode: "flatten" as const, width: 12 },
      { pts: [[200, 900], [450, 600], [800, 500]] as [number, number][], ys: [6, 4.5, 7], half: 5, blend: 6, mode: "flatten" as const, width: 8 },
    ];
    const g = new Ground({ i: 0, j: 0, corridors: roads, coast: [], flags: Array(9).fill(1), density: Array(9).fill(0) }, bare);
    const grid = buildGrid(g, 1, APRON);
    let worst = 0;
    for (const r of roads) for (let k = 0; k + 1 < r.pts.length; k++) {
      const [ax, az] = r.pts[k]!, [bx, bz] = r.pts[k + 1]!, L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L, nz = (bx - ax) / L;
      // (away from the bend, where the two pieces' heights differ across the road)
      for (let t = 0.05; t <= 0.95; t += 0.01) {
        const x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = r.ys[k]! + (r.ys[k + 1]! - r.ys[k]!) * t;
        for (const off of [0, r.width / 2, -r.width / 2]) {
          const px = x + nx * off, pz = z + nz * off;
          worst = Math.max(worst, Math.abs(g.heightAt(px, pz) - y), Math.abs(gridHeight(grid, px, pz) - y));
        }
      }
    }
    expect(worst).toBeLessThan(0.02);
  });
  it("go to the workers packed flat and come back the same", () => {
    const f = makeFixture();
    const [si, sj] = tileOf(SPAWN[0], SPAWN[1]);
    const tiles = [], corridors = [], coast = [];
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const t = f.tiles.get(tileKey(si + di, sj + dj));
      if (!t) continue;
      tiles.push(packTile(streetCorridors(t), t.coast));
      corridors.push(...streetCorridors(t)); coast.push(...t.coast);
    }
    const back = unpackInput({ i: si, j: sj, tiles, flags: [1], density: [2] });
    expect(back.corridors.length).toBeGreaterThan(0);
    expect(back.corridors).toEqual(corridors.map(c => ({ pts: c.pts, ys: c.ys, half: c.half, blend: c.blend, mode: c.mode, clear: c.clear ?? 0 })));
    expect(back.coast).toEqual(coast);
  });

  it("never have the coarser levels' ground rise over them (a road cut into a slope, an underpass)", () => {
    // a steep cross slope; a road along it, and a cut down to -4 m
    const bare = (_x: number, z: number) => 3 + z * 0.12;
    const roads = [
      { pts: [[60, 300], [940, 330]] as [number, number][], ys: [39, 42], half: 7, blend: 6, mode: "flatten" as const },
      { pts: [[100, 700], [500, 700], [900, 700]] as [number, number][], ys: [80, -4, 80], half: 6, blend: 6, mode: "cut" as const },
    ];
    const g = new Ground({ i: 0, j: 0, corridors: roads, coast: [], flags: Array(9).fill(1), density: Array(9).fill(0) }, bare);
    const grid = buildGrid(g, 1, APRON);
    for (const s of [2, 4, 8, 16]) {
      const geo = gridGeometry(grid, 0, 0, CELLS, s), pos = geo.attributes.position!.array as Float32Array, m = CELLS / s, V = m + 1;
      const heights = new Float32Array(V * V);
      for (let k = 0; k < V * V; k++) heights[k] = pos[k * 3 + 1]!;
      const coarse = { ...grid, cells: m, apron: 0, heights };
      let worst = -Infinity;
      for (const r of roads) for (let k = 0; k + 1 < r.pts.length; k++) {
        const [ax, az] = r.pts[k]!, [bx, bz] = r.pts[k + 1]!, L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L, nz = (bx - ax) / L;
        for (let t = 0.02; t <= 0.98; t += 0.004) for (const off of [0, r.half - 1, 1 - r.half]) {
          const x = ax + (bx - ax) * t + nx * off, z = az + (bz - az) * t + nz * off;
          worst = Math.max(worst, gridHeight(coarse, x, z) - g.heightAt(x, z));
        }
      }
      expect(worst, `step ${s}`).toBeLessThan(0.02);
    }
    // the far grid (every 16th sample, from the worker): its mesh by the roads as low as the samples round it
    const far = buildGrid(g, 16, 0), geo = gridGeometry(far, 0, 0, 32, 1), pos = geo.attributes.position!.array as Float32Array;
    const heights = new Float32Array(33 * 33);
    for (let k = 0; k < 33 * 33; k++) heights[k] = pos[k * 3 + 1]!;
    const coarse = { ...far, heights }, plain = { ...far };
    let worst = -Infinity, before = -Infinity;
    for (const r of roads) for (let k = 0; k + 1 < r.pts.length; k++) {
      const [ax, az] = r.pts[k]!, [bx, bz] = r.pts[k + 1]!;
      for (let t = 0.05; t <= 0.95; t += 0.004) {
        const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        worst = Math.max(worst, gridHeight(coarse, x, z) - g.heightAt(x, z));
        before = Math.max(before, gridHeight(plain, x, z) - g.heightAt(x, z));
      }
    }
    expect(before).toBeGreaterThan(1);
    expect(worst).toBeLessThan(0.3);
  });

  it("keep an underpass's floor clear of the road beside it (no ground over its asphalt)", () => {
    // a carriageway dug down 6 m, an at-grade one beside it beyond a 3 m median
    const bare = () => 2;
    const roads = [
      { pts: [[100, 500], [900, 500]] as [number, number][], ys: [-4, -4], half: 6.6, blend: 1.5, mode: "cut" as const },
      { pts: [[100, 515], [900, 515]] as [number, number][], ys: [2, 2], half: 7.5, blend: 6, mode: "flatten" as const },
    ];
    for (const order of [roads, [...roads].reverse()]) {
      const g = new Ground({ i: 0, j: 0, corridors: order, coast: [], flags: Array(9).fill(1), density: Array(9).fill(0) }, bare);
      const grid = buildGrid(g, 1, APRON);
      let worst = -Infinity;
      for (let x = 150; x < 850; x += 0.37) for (let off = -6; off <= 6; off += 0.5) worst = Math.max(worst, gridHeight(grid, x, 500 + off) + 4);
      expect(worst).toBeLessThan(0.02);
    }
  });

  it("cut only digs, raise only banks up", () => {
    const bare = () => 5;
    const mk = (mode: "cut" | "raise", y: number) => new Ground({ i: 0, j: 0, corridors: [{ pts: [[100, 500], [900, 500]], ys: [y, y], half: 6, blend: 4, mode }], coast: [], flags: Array(9).fill(1), density: Array(9).fill(0) }, bare);
    expect(mk("cut", 1).heightAt(500, 500)).toBeCloseTo(1, 5);
    expect(mk("cut", 9).heightAt(500, 500)).toBeGreaterThan(4);
    expect(mk("cut", 9).heightAt(500, 500)).toBeLessThan(6);
    expect(mk("raise", 9).heightAt(500, 500)).toBeCloseTo(9, 5);
    expect(mk("raise", 1).heightAt(500, 500)).toBeGreaterThan(4);
  });
});

describe("the coast", () => {
  const flags = Array(9).fill(2), density = Array(9).fill(0);
  it("has the land on the left of the line (going along it)", () => {
    // a coast running west (−x): the land's on its left, the south (+z)
    const g = new Ground({ i: 0, j: 0, corridors: [], coast: [[[1000, 500], [0, 500]]], flags, density }, () => 2);
    const s = { h: 0, coast: 0, road: 0, urban: 0, dune: 0 };
    expect(g.sample(500, 560, s).coast).toBeCloseTo(60, 5);
    expect(s.h).toBeGreaterThan(0);
    expect(g.sample(500, 440, s).coast).toBeCloseTo(-60, 5);
    expect(s.h).toBeLessThan(0);
    // at the water's edge, the sea's level
    expect(g.heightAt(500, 500)).toBeCloseTo(0, 5);
    // running east instead, the land's to the north
    const h = new Ground({ i: 0, j: 0, corridors: [], coast: [[[0, 500], [1000, 500]]], flags, density }, () => 2);
    expect(h.sample(500, 440, s).coast).toBeGreaterThan(0);
  });
  it("gets the side right at a corner, and round an island", () => {
    // an L-shaped coast with its corner at (500, 500): west along z = 500, then north up x = 500
    const g = new Ground({ i: 0, j: 0, corridors: [], coast: [[[900, 500], [500, 500], [500, 100]]], flags, density }, () => 2);
    const s = { h: 0, coast: 0, road: 0, urban: 0, dune: 0 };
    // (going west then north, the land is to the south and then the west: the south-west quarter)
    expect(g.sample(460, 540, s).coast).toBeGreaterThan(0);
    expect(g.sample(540, 460, s).coast).toBeLessThan(0);
    // (beyond the corner, diagonally: the nearest point is the corner itself)
    expect(g.sample(530, 530, s).coast).toBeGreaterThan(0);
    expect(g.sample(470, 470, s).coast).toBeGreaterThan(0);
    // the fixture's island: land inside, sea round it
    const [i, j] = tileOf(ISLE.x, ISLE.z), isle = groundOf(i, j);
    expect(isle.sample(ISLE.x, ISLE.z + 20, s).coast).toBeGreaterThan(0);
    expect(isle.sample(ISLE.x + ISLE.r + 40, ISLE.z, s).coast).toBeLessThan(0);
  });
  it("joins pieces cut at the tiles' edges back into one line", () => {
    const line: [number, number][] = [[2500, -900], [1500, -1100], [500, -1050], [-300, -800]];
    const pieces = cutIntoTiles(line, line.map(() => 0)).map(p => p.pts);
    expect(pieces.length).toBeGreaterThan(3);
    const joined = joinLines(pieces.reverse());
    expect(joined).toHaveLength(1);
    expect(joined[0]!.pts[0]).toEqual(line[0]);
    expect(joined[0]!.pts[joined[0]!.pts.length - 1]).toEqual(line[line.length - 1]);
  });
});

describe("the physics round the player", () => {
  it("adds height fields near the points and takes them out as they move away", () => {
    const world = mockPhysics();
    const grids = new Map<string, ReturnType<typeof buildGrid>>();
    const src = {
      fine: (i: number, j: number) => {
        const k = tileKey(i, j);
        if (!grids.has(k)) grids.set(k, buildGrid(new Ground({ i, j, corridors: [], coast: [], flags: Array(9).fill(1), density: Array(9).fill(0) }, () => 1), 1, APRON));
        return grids.get(k)!;
      },
      decks: () => null,
    };
    const ps = new PhysicsStream(world, 600, 760, [[[-2000, -5000], [-2000, 5000]]]);
    ps.update([{ x: 500, z: 500 }], src, () => true);
    const hf = () => [...world.bodies.values()].filter(b => b.kind === "hf");
    expect(hf().length).toBeGreaterThan(10);
    expect(ps.solid(500, 500)).toBe(true);
    expect(ps.solid(500 + 2000, 500)).toBe(false);
    for (const b of hf()) expect(b.n).toBe(129);
    // walk 3 km east: the old patches go, new ones come
    for (let x = 500; x <= 3500; x += 100) ps.update([{ x, z: 500 }], src, () => true);
    expect(ps.solid(500, 500)).toBe(false);
    expect(ps.solid(3500, 500)).toBe(true);
    for (const b of hf()) expect(Math.abs(b.x0! + PATCH / 2 - 3500)).toBeLessThan(760 + PATCH);
    // near the land border: its wall
    ps.update([{ x: -1800, z: 0 }], src, () => true);
    expect([...world.bodies.values()].some(b => b.kind === "boxes")).toBe(true);
    // a patch covers its 250 m exactly, 129 samples 1.95 m apart
    expect(128 * FINE).toBe(PATCH);
    ps.clear();
    expect(world.bodies.size).toBe(0);
  });
  it("keeps the ground under a car somewhere else too", () => {
    const world = mockPhysics();
    const src = { fine: (i: number, j: number) => buildGrid(new Ground({ i, j, corridors: [], coast: [], flags: Array(9).fill(1), density: Array(9).fill(0) }, () => 1), 1, APRON), decks: () => null };
    const ps = new PhysicsStream(world, 300, 400);
    ps.update([{ x: 100, z: 100 }, { x: 4100, z: 100 }], src, () => true);
    expect(ps.solid(100, 100) && ps.solid(4100, 100)).toBe(true);
  });
});

describe("the streaming world", () => {
  it("streams the made-up world round a moving focus: near tiles, the physics, ready, and lets go behind", async () => {
    const source = (await loadRealSource(true))!;
    const physics = mockPhysics();
    const scene = new THREE.Scene();
    const rw = new RealWorld({ scene, physics, renderer: null, mobile: false, source, builder: new InlineBuilder(fixtureBare), rings: { near: 600, far: 1500, hysteresis: 200 }, budget: 1000, physicsAdd: 300, physicsKeep: 400 });
    const [sx, sz] = SPAWN;
    const at = { x: sx, z: sz };
    const ready = rw.ready(sx, sz);
    let done = false;
    void ready.then(() => { done = true; });
    for (let k = 0; k < 60 && !done; k++) { rw.update(at, null, 1 / 60); await new Promise(r => setTimeout(r)); }
    expect(done).toBe(true);
    expect(rw.isLoaded(sx, sz)).toBe(true);
    // (ready means the spawn is walkable; the far ring can still be building on a slow machine)
    for (let k = 0; k < 120 && rw.stats.far === 0; k++) { rw.update(at, null, 1 / 60); await new Promise(r => setTimeout(r)); }
    expect(rw.stats.near).toBeGreaterThan(0);
    expect(rw.stats.far).toBeGreaterThan(0);
    // the ground's where the grid says, and the spawn's on land
    expect(rw.coastAt(sx, sz)).toBeGreaterThan(10);
    const h = rw.heightAt(sx, sz);
    expect(h).toBeGreaterThan(0);
    // (the spawn's on a street: its asphalt over the ground)
    expect(rw.floorAt(sx, sz)).toBeCloseTo(h + STREET_HEIGHTS.road, 2);
    const patches = () => [...physics.bodies.values()].filter(b => b.kind === "hf").length;
    expect(patches()).toBeGreaterThan(0);
    // move 4 km south: what was near goes, the physics with it
    const meshesBefore = scene.getObjectByName("real kuwait")!.children.length;
    for (let k = 0; k < 80; k++) { at.z = sz + Math.min(4000, k * 100); rw.update(at, null, 1 / 60); await new Promise(r => setTimeout(r)); }
    expect(rw.isLoaded(sx, sz)).toBe(false);
    expect(rw.physics.solid(sx, sz)).toBe(false);
    expect(rw.physics.solid(sx, sz + 4000)).toBe(true);
    expect(rw.isLoaded(sx, sz + 4000)).toBe(true);
    expect(scene.getObjectByName("real kuwait")!.children.length).toBeLessThan(meshesBefore * 3);
    rw.dispose();
    expect(physics.bodies.size).toBe(0);
  });
  it("stands you on a bridge's deck over the road under it", () => {
    // two triangles 6 m up over (0…10, 0…10)
    const d = new Decks(new Float32Array([0, 6, 0, 10, 6, 0, 0, 6, 10, 10, 6, 0, 10, 6, 10, 0, 6, 10]));
    expect(d.top(5, 5)).toBe(6);
    expect(d.top(5, 5, 2)).toBeNull();
    expect(d.top(15, 5)).toBeNull();
  });
  it("has made-up tiles whose pieces end on the tiles' edges", () => {
    const f = makeFixture();
    let edges = 0;
    for (const t of f.tiles.values() as Iterable<RealTile>) for (const r of t.roads) for (const p of [r.pts[0]!, r.pts[r.pts.length - 1]!]) {
      const onEdge = p[0] % TILE === 0 || p[1] % TILE === 0;
      if (onEdge) edges++;
      for (const [x, z] of r.pts) {
        expect(x).toBeGreaterThanOrEqual(t.i * TILE - 1e-6); expect(x).toBeLessThanOrEqual((t.i + 1) * TILE + 1e-6);
        expect(z).toBeGreaterThanOrEqual(t.j * TILE - 1e-6); expect(z).toBeLessThanOrEqual((t.j + 1) * TILE + 1e-6);
      }
    }
    expect(edges).toBeGreaterThan(4);
    expect([...f.tiles.values()].some(t => t.roads.some(r => r.bridge))).toBe(true);
    expect([...f.tiles.values()].some(t => t.roads.some(r => r.roundabout))).toBe(true);
  });
});

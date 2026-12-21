import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { decodeTile, TerrainGrid } from "../src/world/real/tiles";
import { TILE, tileKey, toWorld, tileOf } from "../src/world/real/geo";
import { APRON, buildGrid, coarsen, FINE, Ground, gridHeight, packTile, unpackInput, type GroundInput } from "../src/world/real/ground";
import { decodeShore, decodeDist, encodeDist, fieldDist, FIELD_N, kindWeights, pieceKinds, QUAY, ROCK, SAND, seaBed, shoreHeight, WALL, type ShoreData } from "../src/world/real/shore";
import { streetCorridors } from "../src/world/real/streets";
import type { RealIndex, RealTile } from "../src/world/real/types";
import { buildPiers, pierClear, pierTile } from "../src/world/real/piers";
import { Decks } from "../src/world/real/decks";
import { allSites } from "../src/world/real/sites";

/**
 * Real-size Kuwait's shore (shore.ts, shore.bin from tools/kuwait/build_coast.py): the kinds of shore
 * where they really are, the ground's profile through the water's edge, and on real tiles of the
 * coast, the ground (what's drawn up close and what the physics stands on: the same fine grid) and
 * the shore field (what the shaders draw the water's edge by at any distance) both putting the
 * shore where the coastline is, the field meeting itself exactly across tiles' edges.
 */
const DIR = "public/assets/real/";
const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex;
const terrain = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin"));
const shore: ShoreData = decodeShore(readFileSync(DIR + "shore.bin"));
const bare = (x: number, z: number) => terrain.heightAt(x, z);
const flags = new Map(index.ground.map(([i, j, g]) => [tileKey(i, j), g]));
const density = new Map(index.tiles.map(([i, j, , r]) => [tileKey(i, j), r]));
const cache = new Map<string, RealTile | null>();
function tile(i: number, j: number): RealTile | null {
  const key = tileKey(i, j);
  if (!cache.has(key)) {
    const f = `${DIR}tiles/${key}.bin`;
    cache.set(key, existsSync(f) ? decodeTile(readFileSync(f)) : null);
  }
  return cache.get(key)!;
}
/** a real tile's ground input, as RealWorld makes it (packed and unpacked, as the workers get it) */
function inputFor(i: number, j: number): GroundInput {
  const tiles = [], fl: number[] = [], dn: number[] = [];
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const k = tileKey(i + di, j + dj), t = tile(i + di, j + dj);
    if (t) tiles.push(packTile(streetCorridors(t, bare), t.coast, t.coast.map(p => pieceKinds(shore, p)), shore.byTile.get(k)?.moles));
    fl.push(flags.get(k) ?? -1);
    dn.push(density.get(k) ?? 0);
  }
  return unpackInput({ i, j, tiles, flags: fl, density: dn });
}
const grids = new Map<string, ReturnType<typeof buildGrid>>();
function fineOf(i: number, j: number) {
  const k = tileKey(i, j);
  if (!grids.has(k)) grids.set(k, buildGrid(new Ground(inputFor(i, j), bare), 1, APRON, FIELD_N.desktop));
  return grids.get(k)!;
}

/** points along a tile's own coastline, every `step` m, with the land's side (the left normal) */
function shorePoints(i: number, j: number, step: number): { x: number; z: number; nx: number; nz: number }[] {
  const out: { x: number; z: number; nx: number; nz: number }[] = [];
  for (const p of tile(i, j)!.coast) for (let k = 0; k + 1 < p.length; k++) {
    const [ax, az] = p[k]!, [bx, bz] = p[k + 1]!, L = Math.hypot(bx - ax, bz - az);
    for (let s = step / 2; s < L; s += step) out.push({ x: ax + ((bx - ax) * s) / L, z: az + ((bz - az) * s) / L, nx: (bz - az) / L, nz: -(bx - ax) / L });
  }
  return out;
}

describe("the kinds of shore", () => {
  it("reads shore.bin: the coastline's kinds, the breakwaters out at sea and the piers", () => {
    expect(shore.kinds.size).toBeGreaterThan(10000);
    expect(shore.moles.length).toBeGreaterThan(10);
    expect(shore.piers.length).toBeGreaterThan(50);
    for (const m of shore.moles) expect(m.kind).toBe(ROCK);
  });
  it("has Shuwaikh port's and Souq Sharq marina's edges as quays, the corniche's beaches as sand", () => {
    const near = (lat: number, lon: number, r: number) => {
      const [x, z] = toWorld(lat, lon), [i, j] = tileOf(x, z), count = [0, 0, 0, 0];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) for (const p of tile(i + di, j + dj)?.coast ?? []) {
        const kinds = pieceKinds(shore, p);
        p.forEach((q, k) => { if (k + 1 < p.length && Math.hypot(q[0] - x, q[1] - z) < r) count[kinds[k]!]!++; });
      }
      return count;
    };
    // Shuwaikh port's quays
    const port = near(29.3515, 47.9255, 900);
    expect(port[QUAY]).toBeGreaterThan(port[SAND]!);
    // Souq Sharq's marina basin
    const sharq = near(29.3784, 48.0066, 150);
    expect(sharq[QUAY]).toBeGreaterThan(0);
    // the beach south of the Kuwait Towers (Dasman's)
    const beach = near(29.3850, 48.0037, 200);
    expect(beach[SAND]).toBeGreaterThan(beach[QUAY]! + beach[WALL]!);
  });
});

describe("the ground through the water's edge", () => {
  const one = (k: number) => { const w = new Float64Array(4); w[k] = 1; return w; };
  it("crosses the sea's level exactly at the shore, for every kind", () => {
    for (const k of [SAND, ROCK, WALL, QUAY]) for (const b of [-4, 0.5, 3, 12]) {
      expect(shoreHeight(0, one(k), b)).toBeCloseTo(0, 9);
      expect(shoreHeight(0.6, one(k), b)).toBeGreaterThan(0.05);
      expect(shoreHeight(-0.6, one(k), b)).toBeLessThan(-0.03);
      // (and reaches the land's own height, and the sea floor, further off)
      expect(shoreHeight(200, one(k), b)).toBeCloseTo(Math.max(b, 0.4), 5);
      expect(shoreHeight(-200, one(k), b)).toBeCloseTo(Math.min(b, -1.5), 5);
    }
  });
  it("is a gentle beach on sand, a steep face at a wall, deep water at a quay", () => {
    // a beach: under a metre up 8 m inland, the water's under half a metre 5 m out
    expect(shoreHeight(8, one(SAND), 6)).toBeLessThan(4);
    expect(seaBed(5, one(SAND), -3)).toBeGreaterThan(-0.7);
    // a wall: its top within a metre of the line, a couple of metres of water at its foot
    expect(shoreHeight(1, one(WALL), 0.5)).toBeGreaterThan(1.8);
    expect(seaBed(1, one(WALL), -1.5)).toBeLessThan(-2.4);
    // a quay
    expect(seaBed(2, one(QUAY), -1.5)).toBeLessThan(-4.9);
    expect(shoreHeight(1, one(QUAY), 1)).toBeGreaterThan(2.2);
  });
  it("blends the kinds by how near each is", () => {
    const w = new Float64Array(4);
    kindWeights([3, Infinity, 3, Infinity], w);
    expect(w[SAND]).toBeCloseTo(0.5, 9);
    expect(w[WALL]).toBeCloseTo(0.5, 9);
    kindWeights([30, 2, Infinity, Infinity], w);
    expect(w[ROCK]).toBe(1);
  });
  it("encodes the field's distances in a byte: a quarter metre near the shore", () => {
    for (const d of [-140, -40, -16, -3.2, -0.25, 0, 0.25, 1.75, 15.5, 60, 142]) expect(Math.abs(decodeDist(encodeDist(d)) - d)).toBeLessThanOrEqual(Math.abs(d) <= 16 ? 0.125 : 1);
    expect(decodeDist(encodeDist(-500))).toBeLessThan(-140);
  });
  it("takes a breakwater out in the sea in as land", () => {
    const fl = Array(9).fill(2), dn = Array(9).fill(0);
    // a coast running west at z = 300 (land to the south), a breakwater line out at z = 150, 9 m wide
    const g = new Ground({ i: 0, j: 0, corridors: [], coast: [[[1000, 300], [0, 300]]], flags: fl, density: dn, moles: [{ ring: false, kind: ROCK, half: 4.5, crest: 2.4, pts: [[300, 150], [700, 150]] }] }, () => -3);
    expect(g.heightAt(500, 150)).toBeGreaterThan(1.5);
    expect(g.heightAt(500, 150 + 7)).toBeLessThan(0);
    expect(g.heightAt(500, 220)).toBeLessThan(-1);
    expect(g.heightAt(500, 310)).toBeGreaterThan(0);
    // its own outline too (land on the left: anticlockwise on the map)
    const r = new Ground({ i: 0, j: 0, corridors: [], coast: [[[1000, 300], [0, 300]]], flags: fl, density: dn, moles: [{ ring: true, kind: ROCK, half: 0, crest: 2.4, pts: [[400, 100], [400, 120], [600, 120], [600, 100], [400, 100]] }] }, () => -3);
    expect(r.heightAt(500, 110)).toBeGreaterThan(1.5);
    expect(r.heightAt(500, 135)).toBeLessThan(0);
  });
});

/** the real tiles looked at: the Kuwait Towers, Souq Sharq's marina, Ras Salmiya's marina, Shuwaikh port */
const REAL: [string, number, number][] = [
  ["the Kuwait Towers", ...tileOf(...toWorld(29.3897, 48.0029))],
  ["Souq Sharq's marina", ...tileOf(...toWorld(29.3784, 48.0066))],
  ["Ras Salmiya's marina", ...tileOf(...toWorld(29.3510, 48.0985))],
  ["Shuwaikh port", ...tileOf(...toWorld(29.3515, 47.9255))],
];

describe("the shore on real tiles", () => {
  for (const [name, i, j] of REAL) it(`puts the shore where the coastline is (${name}): the ground and the field`, () => {
    const g = fineOf(i, j);
    expect(g.shore).not.toBeNull();
    const pts = shorePoints(i, j, 7), off = 2.5;
    let n = 0, ground = 0, field = 0;
    for (const p of pts) {
      // (not where another stretch of the coast, or a breakwater, is near: a jetty's tip, a narrow inlet)
      const xl = p.x + p.nx * off, zl = p.z + p.nz * off, xs = p.x - p.nx * off, zs = p.z - p.nz * off;
      const inside = (x: number, z: number) => x > i * TILE + 2 && x < (i + 1) * TILE - 2 && z > j * TILE + 2 && z < (j + 1) * TILE - 2;
      if (!inside(xl, zl) || !inside(xs, zs)) continue;
      const fl = fieldDist(g.shore!, g.shoreN, i, j, xl, zl), fs = fieldDist(g.shore!, g.shoreN, i, j, xs, zs);
      if (Math.abs(fl - off) > 1.5 || Math.abs(fs + off) > 1.5) continue;
      n++;
      if (gridHeight(g, xl, zl) > 0 && gridHeight(g, xs, zs) < 0) ground++;
      if (fl > 0 && fs < 0) field++;
    }
    expect(n).toBeGreaterThan(40);
    // (2.5 m either side of the line: land, then sea, all but a rare corner)
    expect(ground / n).toBeGreaterThan(0.97);
    expect(field / n).toBeGreaterThan(0.99);
  });
  it("draws the field the same either side of a tile's edge (no seam), and a far grid has the near one's", () => {
    const [, i, j] = REAL[0]!;
    const a = fineOf(i, j), b = fineOf(i, j + 1), c = fineOf(i + 1, j), V = a.shoreN + 1;
    for (let k = 0; k < V; k++) {
      // (the bottom row of (i, j) is the top row of (i, j + 1); its right column the left of (i + 1, j))
      expect(a.shore![((V - 1) * V + k) * 2]).toBe(b.shore![k * 2]);
      expect(a.shore![(k * V + V - 1) * 2]).toBe(c.shore![k * V * 2]);
    }
    const far = buildGrid(new Ground(inputFor(i, j), bare), 16, 0, FIELD_N.desktop);
    expect(far.shore).toEqual(a.shore);
    expect(coarsen(a).shore).toBe(a.shore);
  });
});

describe("the piers", () => {
  it("lays Souq Sharq marina's jetties over the water, decks to stand on, each by one tile", () => {
    const [i, j] = tileOf(...toWorld(29.3784, 48.0066)), list = shore.byTile.get(tileKey(i, j))!.piers;
    const b = buildPiers(list, i, j, () => -3, false);
    expect(b.count).toBeGreaterThanOrEqual(2);
    expect(b.mesh).not.toBeNull();
    const decks = new Decks(b.tris);
    for (const p of list) {
      if (p.area || pierTile(p)[0] !== i || pierTile(p)[1] !== j) continue;
      // (halfway along its first stretch, on its line: its deck, at its height)
      const [[ax, az], [bx, bz]] = [p.pts[0]!, p.pts[1]!];
      expect(decks.top((ax + bx) / 2, (az + bz) / 2)).toBeCloseTo(p.deck, 3);
    }
    // (a neighbour's drawn by none of them twice)
    const other = buildPiers(list, i + 1, j, () => -3, false);
    expect(other.count + b.count).toBeLessThanOrEqual(list.length);
    // (over land, a deck stays on top of the ground)
    const high = new Decks(buildPiers(list, i, j, () => 3, true).tris);
    const p = list.find(q => !q.area && pierTile(q)[0] === i && pierTile(q)[1] === j)!;
    expect(high.top(p.pts[0]![0], p.pts[0]![1])).toBeGreaterThan(3);
  });
  it("leaves the map's piers out where a landmark builds its own (the ferry to Failaka)", () => {
    const clear = pierClear(allSites())!;
    expect(clear(...toWorld(29.3511, 48.0957))).toBe(true);
    expect(clear(...toWorld(29.3784, 48.0066))).toBe(false);
  });
});

void FINE;

import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { COVER_APRON, COVER_CELL, COVER_CLASSES, COVER_MIX, COVER_N, coverAt, coverWeights, decodeCover, type CoverIndex, type CoverTile } from "../src/world/real/cover";
import { decodeTile, TerrainGrid } from "../src/world/real/tiles";
import { TILE } from "../src/world/real/geo";
import type { RealIndex } from "../src/world/real/types";
import { streetParts, type StreetEnv } from "../src/world/real/streets";
import { layout } from "../src/world/real/streets/layout";
import { BAY_LIFT, bayFrame, parkingBays } from "../src/world/real/streets/bays";
import { inside } from "../src/world/real/streets/poly";
import { trafficRoads } from "../src/world/real/life/roads";

/**
 * Real-size Kuwait's land cover (public/assets/real/cover/, built by tools/kuwait/build_cover.py from
 * ESA WorldCover and OpenStreetMap) and what's laid on it: the car parks' bays, the service roads.
 */
const DIR = "public/assets/real/";
const HAVE = existsSync(DIR + "cover/index.json") && existsSync(DIR + "index.json");
const index = HAVE ? JSON.parse(readFileSync(DIR + "cover/index.json", "utf8")) as CoverIndex : null!;
const have = HAVE ? new Set(index.tiles.map(([i, j]) => `${i}_${j}`)) : new Set<string>();
const cache = new Map<string, CoverTile | null>();
async function cover(i: number, j: number): Promise<CoverTile | null> {
  const k = `${i}_${j}`;
  if (!cache.has(k)) cache.set(k, have.has(k) ? await decodeCover(readFileSync(`${DIR}cover/${k}.bin`)) : null);
  return cache.get(k)!;
}
const share = (c: CoverTile, name: (typeof COVER_CLASSES)[number]) => {
  const k = COVER_CLASSES.indexOf(name), A = COVER_APRON, N = COVER_N;
  let n = 0;
  for (let z = A; z < N - A; z++) for (let x = A; x < N - A; x++) if (c.cls[z * N + x] === k) n++;
  return n / (N - 2 * A) ** 2;
};

describe.skipIf(!HAVE)("real-size Kuwait: the land cover", () => {
  it("is listed, small, and only where the land isn't all sand", () => {
    expect(index.version).toBe(1);
    expect(index.n).toBe(COVER_N);
    expect(index.apron).toBe(COVER_APRON);
    expect(index.cell).toBe(COVER_CELL);
    expect(index.classes).toEqual([...COVER_CLASSES]);
    expect(index.tiles.length).toBeGreaterThan(3000);
    const bytes = index.tiles.reduce((s, t) => s + t[2], 0);
    expect(bytes).toBeLessThan(8e6);
    // (the open desert has none: south-west of Jahra)
    expect(have.has("-40_20")).toBe(false);
  });

  it("knows the city from the desert: Salmiya, Rumaithiya and Shuwaikh are built on, a park is green", async () => {
    const salmiya = (await cover(8, 4))!, rum = (await cover(9, 6))!, shu = (await cover(-5, 4))!;
    for (const c of [salmiya, rum]) expect(share(c, "paved") + share(c, "lot") + share(c, "asphalt")).toBeGreaterThan(0.6);
    expect(share(salmiya, "sand")).toBeLessThan(0.1);
    expect(share(shu, "yard") + share(shu, "paved")).toBeGreaterThan(0.2);
    // (a car park in Salmiya, mapped in OpenStreetMap: asphalt)
    const w = coverWeights(salmiya);
    expect(coverAt(salmiya, w, 8657, 4057)[2]).toBeGreaterThan(0.5);
  });

  it("neighbours agree over their aprons (so the ground's colour runs on across a tile's edge)", async () => {
    const A = COVER_APRON, C = COVER_N - 2 * A, N = COVER_N;
    let edges = 0;
    for (const [i, j] of [[8, 4], [9, 6], [0, 0], [-5, 4], [4, 3]] as const) {
      const c = (await cover(i, j))!;
      for (const [di, dj] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
        const e = await cover(i + di, j + dj);
        if (!e) continue;
        edges++;
        for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
          const ex = x - di * C, ez = z - dj * C;
          // (the cells both hold: this tile's that are the neighbour's own, or its apron)
          if (ex < 0 || ez < 0 || ex >= N || ez >= N) continue;
          if ((x < A || x >= N - A || z < A || z >= N - A) || (ex < A || ex >= N - A || ez < A || ez >= N - A)) expect(c.cls[z * N + x]).toBe(e.cls[ez * N + ex]);
        }
      }
    }
    expect(edges).toBeGreaterThan(10);
  });

  it("works the shares out quickly to the same numbers as cell by cell", async () => {
    const n = COVER_N, at = (v: number) => Math.min(n - 1, Math.max(0, v));
    for (const [i, j] of [[8, 4], [0, 0]] as const) {
      const c = (await cover(i, j))!, raw = new Float32Array(n * n * 4), tmp = new Float32Array(n * n * 4), out = new Uint8Array(n * n * 4);
      for (let k = 0; k < n * n; k++) raw.set(COVER_MIX[COVER_CLASSES[c.cls[k]!]!], k * 4);
      for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) for (let q = 0; q < 4; q++) tmp[(b * n + a) * 4 + q] = 0.25 * raw[(b * n + at(a - 1)) * 4 + q]! + 0.5 * raw[(b * n + a) * 4 + q]! + 0.25 * raw[(b * n + at(a + 1)) * 4 + q]!;
      for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) for (let q = 0; q < 4; q++) out[(b * n + a) * 4 + q] = Math.round(255 * (0.25 * tmp[(at(b - 1) * n + a) * 4 + q]! + 0.5 * tmp[(b * n + a) * 4 + q]! + 0.25 * tmp[(at(b + 1) * n + a) * 4 + q]!));
      expect(Buffer.compare(coverWeights(c), out)).toBe(0);
    }
  });

  it("blurs its shares smoothly, each cell's adding up to about one at most (wet ground has a little green)", async () => {
    const c = (await cover(8, 4))!, w = coverWeights(c);
    for (let k = 0; k < COVER_N * COVER_N; k++) expect(w[k * 4]! + w[k * 4 + 1]! + w[k * 4 + 2]! + w[k * 4 + 3]!).toBeLessThanOrEqual(1.08 * 255 + 2);
    // (no step between one point and the next a metre off bigger than a cell's blur allows)
    let worst = 0;
    for (let x = 8000; x < 9000; x += 1) { const a = coverAt(c, w, x, 4300), b = coverAt(c, w, x + 1, 4300); worst = Math.max(worst, ...a.map((v, q) => Math.abs(v - b[q]!))); }
    expect(worst).toBeLessThan(0.2);
  });
});

describe.skipIf(!HAVE)("real-size Kuwait: service roads and car parks", () => {
  const ri = HAVE ? JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex : null!;
  const terrain = HAVE ? TerrainGrid.fromBytes(ri.terrain, readFileSync(DIR + "terrain.bin")) : null!;
  const env: StreetEnv = { ground: (x, z) => terrain.heightAt(x, z), mobile: false };
  const tile = HAVE ? decodeTile(readFileSync(`${DIR}tiles/8_4.bin`)) : null!;

  it("the service roads abut the streets: no traffic, no kerbs, no lamps, the streets' own pieces unbroken", () => {
    const lay = layout(tile, env.ground);
    const svc = lay.rds.filter(r => r.r.cls === "service");
    expect(svc.length).toBeGreaterThan(20);
    for (const rd of svc) expect(rd.urban).toBe(false);
    // (a junction is never made by a service road coming in to a street: the street runs on through)
    for (const j of lay.junctions) if (j.arms.filter(a => a.rd.r.cls !== "service").length >= 2) expect(j.arms.every(a => a.rd.r.cls !== "service")).toBe(true);
    expect(trafficRoads(tile).roads.length).toBe(tile.roads.filter(r => r.cls !== "service").length);
  });

  it("a car park's bays run square to its aisles", () => {
    const ring: [number, number][] = [[0, 0], [60, 0], [60, 30], [0, 30]];
    expect(Math.abs(Math.sin(bayFrame(ring, []).theta))).toBeLessThan(1e-6);
    const turned = bayFrame(ring, [[[5, 5], [5, 25]]]);
    expect(Math.abs(Math.cos(turned.theta))).toBeLessThan(1e-6);
  });

  it("paints the car parks' bays on the ground, inside them and off every road and pavement", () => {
    const parts = streetParts(tile, env, 0);
    const bays = parkingBays(parts.lay, env.ground, [parts.surf.set, parts.side.set]);
    expect(bays.length).toBeGreaterThan(100);
    const lots = tile.areas.filter(a => a.kind === "parking").map(a => a.ring.map(([x, z]) => [x - tile.i * TILE, z - tile.j * TILE] as [number, number]));
    const inRing = (r: [number, number][], x: number, z: number) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i]![1] > z) !== (r[j]![1] > z) && x < (r[j]![0] - r[i]![0]) * (z - r[i]![1]) / (r[j]![1] - r[i]![1]) + r[i]![0]) c = !c; return c; };
    const buf: number[] = [];
    for (const b of bays) {
      const v = b.p.v, n = v.length / 6;
      let cx = 0, cz = 0;
      for (let k = 0; k < n; k++) { cx += v[k * 6]! / n; cz += v[k * 6 + 1]! / n; expect(v[k * 6 + 2]!).toBeCloseTo(env.ground(v[k * 6]! + tile.i * TILE, v[k * 6 + 1]! + tile.j * TILE) + BAY_LIFT, 5); }
      expect(lots.some(r => inRing(r, cx, cz))).toBe(true);
      for (const set of [parts.surf.set, parts.side.set]) for (const f of set.near({ x0: cx - 0.1, z0: cz - 0.1, x1: cx + 0.1, z1: cz + 0.1 }, buf)) expect(inside(set.frags[f]!.p, cx, cz, 0.05)).toBe(false);
    }
  });
});

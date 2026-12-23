import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { decodeOverview, decodeTile, mappedTile, TerrainGrid } from "../src/world/real/tiles";
import { TILE, toWorld, tileOf } from "../src/world/real/geo";
import type { RealIndex, RealTile, TileNode } from "../src/world/real/types";

/**
 * Real-size Kuwait's street tiles (public/assets/real/, built by tools/kuwait/build_streets.py, which
 * checks the whole country itself with --check): a few real tiles read back and checked: the old town
 * round Safat Square, interchanges on the ring roads, Jahra's streets, Arabian Gulf Street on the coast
 * and Fahaheel.
 */
const DIR = "public/assets/real/";
const CLEAR = 5.0;
const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex;
const terrain = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin"));
const cache = new Map<string, RealTile | null>();
function tile(i: number, j: number): RealTile | null {
  const key = `${i}_${j}`;
  if (!cache.has(key)) {
    const f = `${DIR}tiles/${key}.bin`;
    cache.set(key, existsSync(f) ? decodeTile(readFileSync(f)) : null);
  }
  return cache.get(key)!;
}
const at = (lat: number, lon: number): [number, number] => tileOf(...toWorld(lat, lon)).map(v => v + 0) as [number, number];

const PLACES: [string, [number, number]][] = [
  ["the old town by Safat Square", at(29.3727, 47.9758)],
  ["the old town, north of Safat", [0, -1]],
  ["an interchange on the ring roads (King Faisal Motorway, Riyadh Expressway)", [0, 7]],
  ["an interchange on the 4th Ring Road (Sheikh Zayed Road)", [2, 7]],
  ["Jahra's streets", at(29.337, 47.66)],
  ["Arabian Gulf Street on the coast", [-2, 1]],
  ["Fahaheel", at(29.083, 48.125)],
];

/** where two segments cross (ends included): the fraction along each */
function cross(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): [number, number] | null {
  const ux = bx - ax, uz = bz - az, vx = dx - cx, vz = dz - cz, den = ux * vz - uz * vx;
  if (den === 0) return null;
  const ex = cx - ax, ez = cz - az, t = (ex * vz - ez * vx) / den, s = (ex * uz - ez * ux) / den;
  return t >= 0 && t <= 1 && s >= 0 && s <= 1 ? [t, s] : null;
}

describe("real-size Kuwait: the index", () => {
  it("lists the tiles there are, their ground, the height grid and the borders", () => {
    expect(index.tile).toBe(TILE);
    expect(index.tiles.length).toBeGreaterThan(5000);
    expect(index.ground.length).toBeGreaterThanOrEqual(index.tiles.length);
    const ground = new Map(index.ground.map(([i, j, g]) => [`${i}_${j}`, g]));
    for (const [i, j] of index.tiles.slice(0, 400)) expect(ground.has(`${i}_${j}`)).toBe(true);
    expect(index.terrain.n * index.terrain.m * 2).toBe(readFileSync(DIR + "terrain.bin").byteLength);
    expect(index.borders.length).toBeGreaterThan(0);
    // the islands are land: Failaka, Bubiyan
    for (const [lat, lon] of [[29.43, 48.33], [29.8, 48.2]] as const) expect(ground.get(at(lat, lon).join("_"))).toBeGreaterThan(0);
  });

  it("the ground: a flat country rising to the south-west, the Mutla ridge, the sea", () => {
    const h = (lat: number, lon: number) => terrain.heightAt(...toWorld(lat, lon));
    expect(h(29.3727, 47.9758)).toBeGreaterThan(1);
    expect(h(29.3727, 47.9758)).toBeLessThan(20);
    expect(h(29.43, 47.69)).toBeGreaterThan(70);       // the Mutla ridge north of Jahra
    expect(h(29.05, 46.6)).toBeGreaterThan(220);        // the far south-west
    expect(h(29.45, 47.85)).toBeLessThan(0);            // Kuwait Bay
    expect(h(29.2, 48.4)).toBeLessThan(-10);            // the Gulf
  });

  it("the overview has the main roads", () => {
    const ov = decodeOverview(readFileSync(DIR + "overview.bin"));
    expect(ov.roads.length).toBeGreaterThan(1000);
    expect(ov.roads.some(r => r.cls === "motorway")).toBe(true);
    for (const r of ov.roads.slice(0, 200)) expect(r.pts.length).toBeGreaterThan(1);
  });
});

describe.each(PLACES)("real-size Kuwait: %s", (_name, [i, j]) => {
  const t = tile(i, j)!;
  const nodes = new Map<number, TileNode>(t.nodes.map(n => [n.id, n]));

  it("is there, with roads", () => {
    expect(t).not.toBeNull();
    expect(t.i).toBe(i);
    expect(t.j).toBe(j);
    expect(t.roads.length).toBeGreaterThan(5);
  });

  it("every piece runs from its node to its node, inside the tile", () => {
    for (const r of t.roads) {
      const a = nodes.get(r.a)!, b = nodes.get(r.b)!, n = r.pts.length;
      expect(a).toBeDefined();
      expect(b).toBeDefined();
      expect(r.pts[0]).toEqual([a.x, a.z]);
      expect(r.ys[0]).toBe(a.y);
      expect(r.pts[n - 1]).toEqual([b.x, b.z]);
      expect(r.ys[n - 1]).toBe(b.y);
      expect(r.ys.length).toBe(n);
      for (const [x, z] of r.pts) {
        expect(x).toBeGreaterThanOrEqual(i * TILE);
        expect(x).toBeLessThanOrEqual((i + 1) * TILE);
        expect(z).toBeGreaterThanOrEqual(j * TILE);
        expect(z).toBeLessThanOrEqual((j + 1) * TILE);
      }
      expect(r.width).toBeGreaterThan(2.5);
      expect(r.width).toBeLessThan(40);
      // (a car park's aisle may be signed for walking pace)
      expect(r.speed).toBeGreaterThan(r.cls === "service" ? 1 : 3);
    }
  });

  it("its edge nodes are the neighbours' too (the same id, x, z and y)", () => {
    let edges = 0;
    for (const n of t.nodes) {
      if (n.kind !== "edge") continue;
      edges++;
      expect(n.degree).toBe(2);
      const onX = n.x === i * TILE ? -1 : n.x === (i + 1) * TILE ? 1 : 0;
      const onZ = n.z === j * TILE ? -1 : n.z === (j + 1) * TILE ? 1 : 0;
      expect(onX !== 0 || onZ !== 0).toBe(true);
      const cands: [number, number][] = [];
      if (onX) cands.push([i + onX, j]);
      if (onZ) cands.push([i, j + onZ]);
      if (onX && onZ) cands.push([i + onX, j + onZ]);
      const other = cands.map(([a, b]) => tile(a, b)?.nodes.find(m => m.id === n.id)).find(m => m);
      expect(other, `edge node ${n.id} at ${n.x}, ${n.z}`).toBeDefined();
      expect([other!.x, other!.z, other!.y]).toEqual([n.x, n.z, n.y]);
    }
    expect(edges).toBeGreaterThan(0);
  });

  it("no piece has a junction part-way along it (a service road's end only abuts a street)", () => {
    const at = new Set(t.nodes.map(n => `${n.x},${n.z}`));
    const streets = new Set(t.roads.filter(r => r.cls !== "service").flatMap(r => [r.a, r.b]).map(id => `${nodes.get(id)!.x},${nodes.get(id)!.z}`));
    for (const r of t.roads) for (let k = 1; k + 1 < r.pts.length; k++) expect((r.cls === "service" ? at : streets).has(`${r.pts[k]![0]},${r.pts[k]![1]}`)).toBe(false);
  });

  it("where two pieces cross without meeting, one is at least 5 m over the other", () => {
    let crossings = 0;
    const R = t.roads;
    for (let p = 0; p < R.length; p++) {
      for (let q = p + 1; q < R.length; q++) {
        const A = R[p]!, B = R[q]!;
        const shared = [A.a, A.b].filter(n => n === B.a || n === B.b).map(n => nodes.get(n)!);
        for (let a = 0; a + 1 < A.pts.length; a++) {
          for (let b = 0; b + 1 < B.pts.length; b++) {
            const [p0, p1, q0, q1] = [A.pts[a]!, A.pts[a + 1]!, B.pts[b]!, B.pts[b + 1]!];
            const c = cross(p0[0], p0[1], p1[0], p1[1], q0[0], q0[1], q1[0], q1[1]);
            if (!c) continue;
            const x = p0[0] + (p1[0] - p0[0]) * c[0], z = p0[1] + (p1[1] - p0[1]) * c[0];
            if (shared.some(n => Math.hypot(n.x - x, n.z - z) < 1e-6)) continue;
            // (a service road ending on a point of a street: it meets it there)
            const abut = (S: typeof A, O: typeof A) => S.cls === "service" && [S.a, S.b].some(id => { const n = nodes.get(id)!; return Math.hypot(n.x - x, n.z - z) < 1e-6 && O.pts.some(p => p[0] === n.x && p[1] === n.z); });
            if (abut(A, B) || abut(B, A)) continue;
            const ya = A.ys[a]! + (A.ys[a + 1]! - A.ys[a]!) * c[0], yb = B.ys[b]! + (B.ys[b + 1]! - B.ys[b]!) * c[1];
            crossings++;
            expect(Math.abs(ya - yb), `${A.way} × ${B.way} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeGreaterThanOrEqual(CLEAR);
          }
        }
      }
    }
    if (t.roads.some(r => r.bridge || r.tunnel)) expect(crossings).toBeGreaterThan(0);
  });

  it("heights are sane and ramps gentle", () => {
    for (const r of t.roads) {
      for (let k = 0; k < r.pts.length; k++) {
        expect(r.ys[k]).toBeGreaterThan(-10);
        expect(r.ys[k]).toBeLessThan(330);
        if (k) {
          const L = Math.hypot(r.pts[k]![0] - r.pts[k - 1]![0], r.pts[k]![1] - r.pts[k - 1]![1]);
          // (the steepest ramp as mapped is 0.12; one brought level with the road it leaves climbs what is left a little steeper)
          if (L > 5) expect(Math.abs(r.ys[k]! - r.ys[k - 1]!) / L).toBeLessThan(0.145);
        }
      }
    }
  });

  it("roundabouts turn anticlockwise (seen from above, north up)", () => {
    for (const r of t.roads) {
      if (!r.roundabout || r.pts.length < 3) continue;
      let turn = 0;
      for (let k = 1; k + 1 < r.pts.length; k++) {
        const [a, b, c] = [r.pts[k - 1]!, r.pts[k]!, r.pts[k + 1]!];
        turn += (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      }
      // x east, z south: anticlockwise on the map turns this way (a nearly straight bit: either)
      if (Math.abs(turn) > 1) expect(turn).toBeLessThan(0);
      expect(r.oneWay).toBe(true);
    }
  });

  it("roads on the ground lie on TerrainGrid.heightAt (where they aren't on a ramp)", () => {
    // where there's no bridge or underpass in this tile or the next ones, every point; else most (the
    // rest ramp up or down to them)
    let structures = false;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) structures ||= !!tile(i + a, j + b)?.roads.some(r => r.bridge || r.tunnel);
    // (as they're mapped: side by side with another, they're made level with it after, level.ts)
    let n = 0, on = 0;
    for (const r of mappedTile(readFileSync(`${DIR}tiles/${i}_${j}.bin`)).roads) {
      if (r.bridge || r.tunnel) continue;
      for (let k = 0; k < r.pts.length; k++) {
        const g = terrain.heightAt(r.pts[k]![0], r.pts[k]![1]);
        if (g <= 1.25) continue;            // by the sea, roads keep above MIN_ROAD
        n++;
        const d = Math.abs(r.ys[k]! - g);
        if (d < 0.03) on++;
        else if (!structures) expect(d, `${r.way} point ${k}`).toBeLessThan(0.03);
      }
    }
    expect(n).toBeGreaterThan(10);
    expect(on / n).toBeGreaterThan(0.8);
  });
});

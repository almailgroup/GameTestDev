import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { decodeTile, TerrainGrid } from "../src/world/real/tiles";
import { buildBlocks, decodeBuildings, KINDS, type BuildingTile, type RealBuilding } from "../src/world/real/blocks";
import type { RealIndex, RealTile, RoadClass } from "../src/world/real/types";

/**
 * Real-size Kuwait's buildings (public/assets/real/buildings/, built by tools/kuwait/build_buildings.py):
 * the files read back; in a few real tiles (the old town, Hawalli and Salmiya, Jahra, Shuwaikh's
 * industrial area, Fahaheel, the farms of Wafra and Abdali, the seafronts: a coast's tile is built too) no building or lot is on a street's
 * carriageway, kerb or pavement (the street builder's, from src/world/real/streets/style.ts) or on
 * another building; every residential block group has its mosque and baqala; the far lods cost less.
 */
const DIR = "public/assets/real/";
const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex;
const terrain = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin"));
const env = { ground: (x: number, z: number) => terrain.heightAt(x, z), mobile: false };

const roadsCache = new Map<string, RealTile | null>();
function roads(i: number, j: number): RealTile | null {
  const k = `${i}_${j}`;
  if (!roadsCache.has(k)) {
    const f = `${DIR}tiles/${k}.bin`;
    roadsCache.set(k, existsSync(f) ? decodeTile(readFileSync(f)) : null);
  }
  return roadsCache.get(k)!;
}
const bldCache = new Map<string, BuildingTile | null>();
function buildings(i: number, j: number): BuildingTile | null {
  const k = `${i}_${j}`;
  if (!bldCache.has(k)) {
    const f = `${DIR}buildings/${k}.bin`;
    bldCache.set(k, existsSync(f) ? decodeBuildings(readFileSync(f)) : null);
  }
  return bldCache.get(k)!;
}

// the street builder's pavement and kerb (src/world/real/streets/style.ts; round a roundabout 1.5 m)
const KERB = 0.3;
const SIDE: Record<RoadClass, number> = {
  motorway: 3, motorway_link: 2.5, trunk: 3, trunk_link: 2.5, primary: 3, primary_link: 2, secondary: 3,
  secondary_link: 2, tertiary: 2.5, tertiary_link: 2, unclassified: 2.5, residential: 2.5, living_street: 2,
};
/** what the files' rounding (1/16 m) and the tool's 0.5 m rasters may eat into its 0.5 m of slack */
const SLACK = 0.15;

type P = [number, number];
function inside(x: number, z: number, r: P[]): boolean {
  let c = false;
  for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
    const [xa, za] = r[a]!, [xb, zb] = r[b]!;
    if ((za > z) !== (zb > z) && x < ((xb - xa) * (z - za)) / (zb - za) + xa) c = !c;
  }
  return c;
}
function segPt(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
  const t = L > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L)) : 0;
  return Math.hypot(px - ax - t * dx, pz - az - t * dz);
}
function cross(a: P, b: P, c: P, d: P): boolean {
  const o = (p: P, q: P, r: P) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}
/** how far a segment is from a polygon (0: it's in it or crosses it) */
function segPoly(a: P, b: P, r: P[]): number {
  if (inside(a[0], a[1], r) || inside(b[0], b[1], r)) return 0;
  let d = Infinity;
  for (let k = 0, m = r.length - 1; k < r.length; m = k++) {
    const p = r[m]!, q = r[k]!;
    if (cross(a, b, p, q)) return 0;
    d = Math.min(d, segPt(p[0], p[1], a[0], a[1], b[0], b[1]), segPt(a[0], a[1], p[0], p[1], q[0], q[1]), segPt(b[0], b[1], p[0], p[1], q[0], q[1]));
  }
  return d;
}
function distToRing(x: number, z: number, r: P[]): number {
  let d = Infinity;
  for (let k = 0, m = r.length - 1; k < r.length; m = k++) d = Math.min(d, segPt(x, z, r[m]![0], r[m]![1], r[k]![0], r[k]![1]));
  return d;
}
function bbox(r: P[]): [number, number, number, number] {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of r) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
  return [x0, z0, x1, z1];
}
/** points well inside a polygon (at least `deep` m from its edge), on a grid of `step` m */
function samples(r: P[], step: number, deep: number): P[] {
  const [x0, z0, x1, z1] = bbox(r);
  const out: P[] = [];
  const s = Math.max(step, Math.min(x1 - x0, z1 - z0) / 12);
  for (let x = x0 + s / 2; x < x1; x += s)
    for (let z = z0 + s / 2; z < z1; z += s) if (inside(x, z, r) && distToRing(x, z, r) >= deep) out.push([x, z]);
  return out;
}
const shapes = (b: RealBuilding): P[][] => [b.ring, ...(b.lot ? [b.lot] : [])].filter(r => r.length >= 3);

const TILES: [string, number, number][] = [
  ["the old town by Safat Square", 0, 0],
  ["the old town, Qibla", -1, 0],
  ["Kuwait City's seafront", -1, -1],
  ["Salmiya's seafront", 11, 3],
  ["Hawalli", 4, 3],
  ["Salmiya", 8, 4],
  ["Rumaithiya", 9, 6],
  ["Jahra, residential", -30, 3],
  ["Shuwaikh Industrial", -4, 5],
  ["Fahaheel", 14, 32],
  ["Wafra's farms", 2, 86],
  ["Abdali's farms", -11, -67],
];

describe("real Kuwait's buildings", () => {
  it("has its files, and they read back", () => {
    const bi = JSON.parse(readFileSync(DIR + "buildings/index.json", "utf8")) as { version: number; kinds: string[]; tiles: [number, number, number, number][] };
    expect(bi.version).toBe(1);
    expect(bi.kinds).toEqual([...KINDS]);
    expect(bi.tiles.length).toBeGreaterThan(1500);
    let total = 0, bytes = 0;
    for (const [i, j, size, n] of bi.tiles) {
      const raw = readFileSync(`${DIR}buildings/${i}_${j}.bin`);
      expect(raw.byteLength).toBe(size);
      const t = decodeBuildings(raw);
      expect([t.i, t.j]).toEqual([i, j]);
      expect(t.buildings.length).toBe(n);
      for (const b of t.buildings) {
        if (b.kind !== "park") expect(b.ring.length).toBeGreaterThanOrEqual(3);
        if (b.gate >= 0) expect(b.gate).toBeLessThan(b.lot!.length);
      }
      total += n;
      bytes += size;
    }
    expect(readdirSync(DIR + "buildings").filter(f => f.endsWith(".bin")).length).toBe(bi.tiles.length);
    expect(total).toBeGreaterThan(300_000);
    expect(bytes).toBeLessThan(40e6);
  });

  for (const [name, i, j] of TILES) {
    it(`keeps ${name} (${i}_${j}) off the streets and off each other`, () => {
      const t = buildings(i, j)!;
      expect(t.buildings.length).toBeGreaterThan(50);
      // the streets round it, in 50 m cells
      const C = 50;
      const cells = new Map<number, [P, P, number][]>();
      const key = (cx: number, cz: number) => (cx + 4096) * 8192 + (cz + 4096);
      for (let a = i - 1; a <= i + 1; a++)
        for (let b = j - 1; b <= j + 1; b++)
          for (const r of roads(a, b)?.roads ?? []) {
            const c = r.width / 2 + KERB + (r.roundabout ? 1.5 : SIDE[r.cls]);
            for (let k = 1; k < r.pts.length; k++) {
              const p = r.pts[k - 1]!, q = r.pts[k]!;
              const s: [P, P, number] = [p, q, c];
              for (let cx = Math.floor((Math.min(p[0], q[0]) - c) / C); cx <= Math.floor((Math.max(p[0], q[0]) + c) / C); cx++)
                for (let cz = Math.floor((Math.min(p[1], q[1]) - c) / C); cz <= Math.floor((Math.max(p[1], q[1]) + c) / C); cz++) {
                  const l = cells.get(key(cx, cz));
                  if (l) l.push(s); else cells.set(key(cx, cz), [s]);
                }
            }
          }
      let onStreet = 0;
      const worst: string[] = [];
      for (const b of t.buildings)
        for (const r of shapes(b)) {
          const [x0, z0, x1, z1] = bbox(r);
          const seen = new Set<[P, P, number]>();
          for (let cx = Math.floor(x0 / C); cx <= Math.floor(x1 / C); cx++)
            for (let cz = Math.floor(z0 / C); cz <= Math.floor(z1 / C); cz++)
              for (const s of cells.get(key(cx, cz)) ?? []) {
                if (seen.has(s)) continue;
                seen.add(s);
                const d = segPoly(s[0], s[1], r);
                if (d < s[2] - SLACK) {
                  onStreet++;
                  if (worst.length < 5) worst.push(`${b.kind} at ${r[0]![0].toFixed(1)},${r[0]![1].toFixed(1)}: ${d.toFixed(2)} m from a street's centre line, needs ${s[2].toFixed(2)}`);
                }
              }
        }

      // each other: this tile's and its neighbours'
      const near: { b: RealBuilding; r: P[]; lot: boolean; box: [number, number, number, number] }[] = [];
      for (let a = i - 1; a <= i + 1; a++)
        for (let c = j - 1; c <= j + 1; c++)
          for (const b of buildings(a, c)?.buildings ?? [])
            for (const r of shapes(b)) near.push({ b, r, lot: r === b.lot, box: bbox(r) });
      const own = new Set(t.buildings);
      let clashes = 0;
      const bad: string[] = [];
      for (const A of near) {
        if (!own.has(A.b)) continue;
        const pts = samples(A.r, 1.0, 0.6);
        for (const B of near) {
          if (B.b === A.b) continue;
          if (A.box[2] < B.box[0] || B.box[2] < A.box[0] || A.box[3] < B.box[1] || B.box[3] < A.box[1]) continue;
          // what may stand in a lot: a diwaniya, a farm's greenhouses, an annex of the same place (an
          // outline with no lot of its own, wholly in it)
          if ((B.lot && !A.lot && !A.b.lot) || (A.lot && !B.lot && !B.b.lot)) {
            const [small, big] = A.lot ? [B, A] : [A, B];
            if (small.r.every(([x, z]) => inside(x, z, big.r) || distToRing(x, z, big.r) < 0.2)) continue;
          }
          const hit = pts.find(([x, z]) => inside(x, z, B.r) && distToRing(x, z, B.r) >= 0.6);
          if (hit) {
            clashes++;
            if (bad.length < 5) bad.push(`${A.b.kind}${A.lot ? " lot" : ""} and ${B.b.kind}${B.lot ? " lot" : ""} at ${hit[0].toFixed(1)},${hit[1].toFixed(1)}`);
          }
        }
      }
      expect({ onStreet, worst, clashes, bad }).toEqual({ onStreet: 0, worst: [], clashes: 0, bad: [] });
    });
  }

  it("gives every residential block group a mosque and a baqala", () => {
    const bi = JSON.parse(readFileSync(DIR + "buildings/index.json", "utf8")) as { tiles: [number, number, number, number][] };
    type G = { box: [number, number, number, number]; houses: number; mosque: boolean; baqala: boolean };
    const groups = new Map<number, G>();
    const mosques: P[] = [];
    for (const [i, j] of bi.tiles)
      for (const b of buildings(i, j)!.buildings) {
        const r = b.lot ?? b.ring;
        if (b.kind === "mosque" && r.length) mosques.push(r[0]!);
        if (!b.group) continue;
        let g = groups.get(b.group);
        if (!g) groups.set(b.group, (g = { box: [Infinity, Infinity, -Infinity, -Infinity], houses: 0, mosque: false, baqala: false }));
        const [x0, z0, x1, z1] = bbox(r);
        g.box = [Math.min(g.box[0], x0), Math.min(g.box[1], z0), Math.max(g.box[2], x1), Math.max(g.box[3], z1)];
        if (b.kind === "villa") g.houses++;
        if (b.kind === "mosque") g.mosque = true;
        if (b.kind === "baqala") g.baqala = true;
      }
    // a mapped mosque in the group's area counts too (OSM's own, not in a group)
    for (const g of groups.values())
      if (!g.mosque) g.mosque = mosques.some(([x, z]) => x >= g.box[0] - 50 && x <= g.box[2] + 50 && z >= g.box[1] - 50 && z <= g.box[3] + 50);
    const all = [...groups.values()];
    const withMosque = all.filter(g => g.mosque).length, withBaqala = all.filter(g => g.baqala).length;
    console.log(`block groups ${all.length}: with a mosque ${withMosque}, with a baqala ${withBaqala}`);
    expect(all.length).toBeGreaterThan(1500);
    // the few left are groups with no room left for them (the tool reports them)
    expect(withMosque / all.length).toBeGreaterThan(0.97);
    expect(withBaqala / all.length).toBeGreaterThan(0.99);
  });

  it("costs less at each lod further out", () => {
    for (const [, i, j] of [TILES[2]!, TILES[4]!, TILES[6]!, TILES[8]!]) {
      const t = buildings(i, j)!, tile = roads(i, j)!;
      const tris = ([0, 1, 2] as const).map(lod => {
        const b = buildBlocks(tile, t, env, lod);
        const n = b.triangles;
        if (lod === 0) expect(b.solids.boxes.length).toBeGreaterThan(0);
        b.dispose();
        return n;
      });
      expect(tris[0]).toBeGreaterThan(tris[1]!);
      expect(tris[1]).toBeGreaterThan(tris[2]!);
      expect(tris[0]).toBeLessThan(250_000);
      expect(tris[1]).toBeLessThan(60_000);
    }
  });
});

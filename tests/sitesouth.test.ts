import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import * as THREE from "three";
import { decodeTile, TerrainGrid } from "../src/world/real/tiles";
import { tileKey, tileOf } from "../src/world/real/geo";
import { APRON, buildGrid, Ground, gridHeight, packTile, unpackInput, type GroundInput } from "../src/world/real/ground";
import { decodeShore, FIELD_N, pieceKinds, type ShoreData } from "../src/world/real/shore";
import { streetCorridors } from "../src/world/real/streets";
import { BASINS, withBasins } from "../src/world/real/basins";
import type { RealIndex, RealTile } from "../src/world/real/types";
import type { KitSolid } from "../src/world/kit/Kit";
import { allSites, edgeDist, footCentre, footprint, inPoly, sitePoint, type P2, type Site } from "../src/world/real/sites";
import { AHMADI_BLOCKS, KOUT_JETS, KOUT_MALL, KOUT_POOL, SEIF_SHORE, SOUTH_SITES } from "../src/world/real/sitesSouth";
import { builderOf } from "../src/world/real/siteBuilders";
import { RealSites } from "../src/world/real/RealSites";
import { trimServiceRoads } from "../src/world/real/siteStreets";
import { JET_SPOTS, jetRise } from "../src/world/env/Jets";
import { STEP_UP } from "../src/engine/physics/CharacterBody";
import { TREE_SPOTS } from "../src/world/env/treeSpots";

/**
 * Al Kout and Fahaheel's fish market, Seif Palace, and Al Ahmadi with the oil and gas exhibition
 * (sitesSouth.ts, siteSouth.ts, siteSeif.ts, siteAhmadi.ts), built on the ground the game has there: each
 * on its real outline and off the streets, its walls in your way and its gates, arches and doors not, the
 * place you arrive at clear; the palace's harbour under the sea; the fountains there and gone with it.
 */
type BuiltSite = NonNullable<ReturnType<RealSites["built"]["get"]>>;
const SEA = 0, DIR = "public/assets/real/";
const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex;
const terrain = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin"));
const shore: ShoreData = decodeShore(readFileSync(DIR + "shore.bin"));
const bare = (x: number, z: number) => terrain.heightAt(x, z);
const flags = new Map(index.ground.map(([i, j, g]) => [tileKey(i, j), g])), density = new Map(index.tiles.map(([i, j, , r]) => [tileKey(i, j), r]));
const SITES = allSites(), MINE = SOUTH_SITES.map(d => SITES.find(s => s.id === d.id)!), site = (id: string): Site => SITES.find(s => s.id === id)!;

const tiles = new Map<string, RealTile | null>();
/** a tile as the game has it: its service roads cut back off the sites */
function tile(i: number, j: number): RealTile | null {
  const key = tileKey(i, j);
  if (!tiles.has(key)) { const f = `${DIR}tiles/${key}.bin`; tiles.set(key, existsSync(f) ? trimServiceRoads(decodeTile(readFileSync(f)), SITES) : null); }
  return tiles.get(key)!;
}
/** the ground as RealWorld makes it, the harbour basins in it */
function inputFor(i: number, j: number): GroundInput {
  const packed = [], fl: number[] = [], dn: number[] = [];
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const k = tileKey(i + di, j + dj), t = tile(i + di, j + dj);
    if (t) { const own = withBasins(k, t.coast, t.coast.map(p => pieceKinds(shore, p))); packed.push(packTile(streetCorridors(t, bare), own.coast, own.kinds, shore.byTile.get(k)?.moles)); }
    fl.push(flags.get(k) ?? -1);
    dn.push(density.get(k) ?? 0);
  }
  return unpackInput({ i, j, tiles: packed, flags: fl, density: dn });
}
const grids = new Map<string, ReturnType<typeof buildGrid>>();
function heightAt(x: number, z: number): number {
  const [i, j] = tileOf(x, z), k = tileKey(i, j);
  if (!flags.has(k)) return bare(x, z);
  if (!grids.has(k)) grids.set(k, buildGrid(new Ground(inputFor(i, j), bare), 1, APRON, FIELD_N.desktop));
  return gridHeight(grids.get(k)!, x, z);
}

/** within `r` of a street's asphalt */
function onRoad(x: number, z: number, r: number): boolean {
  const [i, j] = tileOf(x, z);
  return !!tile(i, j)?.roads.some(q => !q.tunnel && !q.bridge && q.pts.some(([ax, az], n) => {
    const b = q.pts[n + 1];
    if (!b) return false;
    const L2 = (b[0] - ax) ** 2 + (b[1] - az) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - ax) * (b[0] - ax) + (z - az) * (b[1] - az)) / L2));
    return Math.hypot(x - ax - (b[0] - ax) * t, z - az - (b[1] - az) * t) < q.width / 2 + r;
  }));
}

let rs: RealSites;
/** a site, built on its real ground */
function built(id: string): BuiltSite {
  if (!rs.built.has(id)) rs.build(site(id));
  return rs.built.get(id)!;
}
const inBox = (o: KitSolid, x: number, z: number, r: number): boolean => {
  const dx = x - o.x, dz = z - o.z, c = Math.cos(o.yaw), s = Math.sin(o.yaw);
  return Math.abs(dx * c - dz * s) <= o.w / 2 + r && Math.abs(dx * s + dz * c) <= o.d / 2 + r;
};
/** what's solid at a point of a site's own (u, v) between two heights over the site's base, `r` round it */
const at = (b: BuiltSite, u: number, v: number, y0: number, y1: number, r = 0): KitSolid[] => { const [x, z] = sitePoint(b.site, u, v); return b.solids.filter(o => o.y1 > b.y + y0 && o.y0 < b.y + y1 && inBox(o, x, z, r)); };
/** walking from one point to the next of a site's own: the floor followed up and down as steps allow, a body 0.3 m round going nowhere through anything solid; where it's stopped (null: it gets there) */
function walk(bs: BuiltSite[], s: Site, pts: P2[]): string | null {
  const all = bs.flatMap(b => b.solids);
  const floor = (x: number, z: number, y: number): number => { let f = heightAt(x, z); for (const o of all) if (o.y1 <= y + STEP_UP && o.y1 > f && inBox(o, x, z, 0.02)) f = o.y1; return f; };
  let y = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!, n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25);
    for (let q = 0; q <= n; q++) {
      const u = a[0] + (b[0] - a[0]) * q / n, v = a[1] + (b[1] - a[1]) * q / n, [x, z] = sitePoint(s, u, v);
      if (y === Infinity) { y = heightAt(x, z); for (const o of all) if (o.y1 > y && o.y1 < y + 1.2 && inBox(o, x, z, 0)) y = o.y1; }
      y = floor(x, z, y);
      const hit = all.find(o => o.y1 > y + STEP_UP + 0.02 && o.y0 < y + 1.75 && inBox(o, x, z, 0.28));
      if (hit) return `stopped at ${u.toFixed(1)}, ${v.toFixed(1)} (${y.toFixed(1)} m up) by a ${hit.w.toFixed(1)} x ${hit.d.toFixed(1)} from ${hit.y0.toFixed(1)} to ${hit.y1.toFixed(1)}`;
    }
  }
  return null;
}

beforeAll(() => {
  const ctx: object = new Proxy({}, { get: (_t, k) => (k === "canvas" ? undefined : () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, addColorStop: () => {} })), set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) });
  const world = { heightAt, coastAt: (x: number, z: number) => (heightAt(x, z) > 0 ? 30 : -30), groundDetail: () => 2 as const, onRoad };
  rs = new RealSites({ scene: new THREE.Scene(), world, physics: null, lamps: null, near: 1e9, mid: 1e9 }, SITES);
});
afterAll(() => { rs.disposeAll(); vi.unstubAllGlobals(); });

describe("where they stand", () => {
  it("are all in the table, each once, with a builder", () => {
    expect(new Set(SOUTH_SITES.map(s => s.id)).size).toBe(SOUTH_SITES.length);
    for (const d of SOUTH_SITES) { expect(SITES.filter(s => s.id === d.id).length, d.id).toBe(1); expect(builderOf(site(d.id)), d.id).not.toBeNull(); }
    // (what stood for them before is gone: these are the only ones by their names)
    for (const id of ["kout", "fahaheel-fish", "seif", "exhibition"]) expect(MINE.some(s => s.id === id), id).toBe(true);
  });

  it("have outlines that close without crossing themselves, laid the way the builders take them", () => {
    const cross = (a: P2, b: P2, c: P2, d: P2) => { const o = (p: P2, q: P2, r: P2) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
    for (const d of SOUTH_SITES) {
      const p = d.poly;
      if (!p) continue;
      let area = 0;
      for (let i = 0; i < p.length; i++) { const a = p[i]!, b = p[(i + 1) % p.length]!; area += a[0] * b[1] - b[0] * a[1]; for (let j = i + 2; j < p.length; j++) if (i || j < p.length - 1) expect(cross(a, b, p[j]!, p[(j + 1) % p.length]!), `${d.id} sides ${i} and ${j}`).toBe(false); }
      expect(area, d.id).toBeLessThan(0);
      // (and its box is its outline's)
      const us = p.map(q => q[0]), vs = p.map(q => q[1]), [w, dd, ox = 0, oz = 0] = d.foot;
      expect(Math.abs(Math.min(...us) - (ox - w / 2)) + Math.abs(Math.max(...us) - (ox + w / 2)), d.id).toBeLessThan(6);
      expect(Math.abs(Math.min(...vs) - (oz - dd / 2)) + Math.abs(Math.max(...vs) - (oz + dd / 2)), d.id).toBeLessThan(6);
    }
  });

  it("don't stand on one another or on another's ground", () => {
    for (const s of MINE) for (const o of SITES) {
      if (o === s || o.overlay || !s.poly || o.kind === "border") continue;
      if (Math.hypot(o.x - s.x, o.z - s.z) > 1200) continue;
      const p = footprint(o), q = footprint(s);
      const deep = [...q.filter(([x, z]) => inPoly(x, z, p) && edgeDist(x, z, p) > 1.2), ...p.filter(([x, z]) => inPoly(x, z, q) && edgeDist(x, z, q) > 1.2)];
      expect(deep.length, `${s.id} on ${o.id}`).toBe(0);
    }
  });

  it("keep off every street: no kerb on their ground, no service road left on it, none cut to a stub", () => {
    for (const s of MINE) {
      const p = footprint(s), near = new Set<string>();
      for (const [x, z] of [...footprint(s, 30), footCentre(s)]) near.add(tileOf(x, z).join(","));
      for (const k of near) {
        const [i, j] = k.split(",").map(Number) as [number, number];
        for (const r of tile(i, j)?.roads ?? []) {
          if (r.tunnel || r.bridge) continue;
          for (let q = 0; q + 1 < r.pts.length; q++) {
            const [ax, az] = r.pts[q]!, [bx, bz] = r.pts[q + 1]!, n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2));
            for (let t = 0; t <= n; t++) {
              const x = ax + (bx - ax) * t / n, z = az + (bz - az) * t / n;
              if (Math.hypot(x - s.x, z - s.z) > 700) continue;
              const d = inPoly(x, z, p) ? -edgeDist(x, z, p) : edgeDist(x, z, p);
              expect(d, `${s.id}: ${r.cls} ${r.name ?? ""} ${r.way}`).toBeGreaterThan(r.width / 2 - 0.05);
            }
          }
          if (r.cls === "service") { let L = 0; for (let q = 0; q + 1 < r.pts.length; q++) L += Math.hypot(r.pts[q + 1]![0] - r.pts[q]![0], r.pts[q + 1]![1] - r.pts[q]![1]); const m = r.pts[r.pts.length >> 1]!; if (edgeDist(m[0], m[1], p) < 30 && r.a >= 0x7f000000 && r.b >= 0x7f000000) expect(L, `${s.id}: a stub of ${r.way}`).toBeGreaterThan(8); }
        }
      }
    }
  }, 120000);

  it("put whoever comes from the map on clear, dry ground, off the street, facing the place", () => {
    for (const s of MINE) {
      if (!s.spot) continue;
      const [x, z] = sitePoint(s, ...s.spot), y = heightAt(x, z), b = built(s.id);
      expect(y, s.id).toBeGreaterThan(0.4);
      const all = [...rs.built.values()].flatMap(q => q.solids);
      expect(b.solids.length, s.id).toBeGreaterThan(5);
      const hit = all.filter(o => o.y1 > y + 0.6 && o.y0 < y + 2 && inBox(o, x, z, 0.5));
      expect(hit.map(o => `${o.w.toFixed(1)}x${o.d.toFixed(1)}`), `${s.id}'s arrival`).toEqual([]);
      const [i, j] = tileOf(x, z);
      for (const r of tile(i, j)?.roads ?? []) if (!r.tunnel) for (let q = 0; q + 1 < r.pts.length; q++) {
        const [ax, az] = r.pts[q]!, [bx, bz] = r.pts[q + 1]!, L2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / L2));
        expect(Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t), `${s.id} arrives on ${r.name ?? r.cls}`).toBeGreaterThan(r.width / 2 + 0.3);
      }
    }
  }, 120000);
});

describe("how they're built", () => {
  it("comes out whole, within its share of triangles, a part a frame", () => {
    const most: Record<string, number> = { kout: 65000, seif: 60000, "seif-west": 60000, ahmadi: 60000 };
    const line: string[] = [];
    for (const s of MINE) {
      const b = built(s.id);
      b.group.traverse(o => { const g = (o as THREE.Mesh).geometry; if (g) for (const [n, a] of Object.entries(g.attributes)) expect(a.array.findIndex(v => !Number.isFinite(v)), `${s.id}'s ${n}`).toBe(-1); });
      for (const o of b.solids) expect(Number.isFinite(o.x + o.z + o.w + o.d + o.y0 + o.y1 + o.yaw) && o.y1 >= o.y0, `${s.id}: a solid`).toBe(true);
      expect(b.triangles, s.id).toBeGreaterThan(800);
      expect(b.triangles, s.id).toBeLessThan(most[s.id] ?? 28000);
      line.push(`${s.id} ${b.triangles}`);
    }
    console.info(line.join(" · "));
  }, 120000);

  it("leaves nothing out over a street", () => {
    // (up to the height of a lorry: what's solid keeps to the pavement's side of the kerb)
    for (const s of MINE) {
      const b = built(s.id);
      for (const o of b.solids) {
        const y = heightAt(o.x, o.z);
        if (o.y0 > y + 4.6 || o.y1 < y + 0.2) continue;
        const [i, j] = tileOf(o.x, o.z), R = Math.hypot(o.w, o.d) / 2;
        for (const r of tile(i, j)?.roads ?? []) {
          if (r.tunnel || r.bridge) continue;
          for (let q = 0; q + 1 < r.pts.length; q++) {
            const [ax, az] = r.pts[q]!, [bx, bz] = r.pts[q + 1]!, len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len));
            if (Math.min(Math.hypot(o.x - ax, o.z - az), Math.hypot(o.x - bx, o.z - bz)) > len + R + 10) continue;
            for (let t = 0; t <= n; t++) { const x = ax + (bx - ax) * t / n, z = az + (bz - az) * t / n; if (inBox(o, x, z, r.width / 2 - 0.4)) expect.fail(`${s.id}: a ${o.w.toFixed(1)} x ${o.d.toFixed(1)} at ${o.x.toFixed(0)}, ${o.z.toFixed(0)} over ${r.cls} ${r.way}`); }
          }
        }
      }
    }
  }, 120000);
});

describe("Al Kout", () => {
  it("is on its real place, its mall on the outline OpenStreetMap has", () => {
    // (way 167494074's middle; the court between the marinas)
    const s = site("kout-mall"), x = (48.1384 - 47.9758) * 97078.75140714366, z = (29.3727 - 29.0782) * 110600;
    expect(inPoly(x, z, KOUT_MALL.map(p => sitePoint(s, ...p)))).toBe(true);
    const b = built("kout-mall");
    // you don't walk through the mall's walls
    for (const [u, v] of [[-300, 200], [-250, 270], [-230, 330]] as const) expect(at(b, u, v, 1, 2).length, `${u}, ${v}`).toBeGreaterThan(0);
  });

  it("lets you up from the road into the court, along its galleries and round the pool to the harbour steps", () => {
    const b = [built("kout"), built("kout-wing")], s = site("kout");
    expect(walk(b, s, [s.spot! as P2, [-82, -21], [-82, -43], [-69.5, -43], [-69.5, -51], [-34, -51], [-20, -51], [60, -51], [103.5, -51], [103.5, -43], [97, -41], [94.6, -37.3], [101, -33], [105, -10]])).toBeNull();
    // through the low arches either side of the great one, down its steps and round the end of the pool
    expect(walk(b, s, [[-60, -43.2], [-23, -43.2], [-14, -42]])).toBeNull();
    // the floors have no holes in them, wherever two of them meet: every spot of the paving is walked on at its own height
    const deep = SEA + 2.4, top = (u: number, v: number) => { const [x, z] = sitePoint(s, u, v); let y = -9; for (const o of b.flatMap(q => q.solids)) if (o.y1 > y && o.y1 < SEA + 3.6 && inBox(o, x, z, 0.12)) y = o.y1; return y; }, holes: string[] = [];
    const pools: P2[][] = [KOUT_POOL, [[-70, -34], [-75, -7], [-36, -6], [-33, -28]], [[-26, -34], [-26, -6], [-19.2, -6], [-11.7, -34]], [[-33.4, -25], [-35, -13], [-26, -13], [-26, -25]]];
    for (let u = -83; u < 86; u += 1.1) for (let v = -56; v < 2.5; v += 0.9) if (!pools.some(p => inPoly(u, v, p) || edgeDist(u, v, p) < 0.6) && top(u, v) < deep) holes.push(`${u.toFixed(1)}, ${v.toFixed(1)}`);
    expect(holes).toEqual([]);
    // the great arch's piers are stone
    expect(at(b[0]!, -28, -8.8, 5, 7).length + at(b[0]!, -28, -29.4, 5, 7).length).toBeGreaterThan(0);
    // and the shops' fronts at the back of the gallery
    expect(at(b[0]!, 20, -57.2, 3.5, 5).length).toBeGreaterThan(0);
  });

  it("dances its fountains in the pool, and takes them with it when it goes", () => {
    const b = built("kout"), mine = JET_SPOTS.list.filter(j => j.owner === b.group);
    expect(mine.length).toBeGreaterThan(KOUT_JETS.length);
    const pool = KOUT_POOL.map(p => sitePoint(site("kout"), ...p));
    for (const [u, v] of KOUT_JETS) { const [x, z] = sitePoint(site("kout"), u, v); expect(inPoly(x, z, pool), `${u}, ${v}`).toBe(true); }
    // up and down, never under the water, never over their height
    let lo = 9, hi = 0;
    for (let t = 0; t < 90; t += 0.25) for (const p of [0, 0.3, 0.7]) { const h = jetRise(t, p, 1); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    expect(lo).toBeGreaterThan(0.1); expect(lo).toBeLessThan(0.5); expect(hi).toBeLessThan(1.05); expect(hi).toBeGreaterThan(0.75);
    const other = new RealSites({ scene: new THREE.Scene(), world: { heightAt, coastAt: () => 20, groundDetail: () => 2 as const }, physics: null, lamps: null, near: 1e9, mid: 1e9 }, SITES), before = JET_SPOTS.list.length;
    other.build(site("kout"));
    expect(JET_SPOTS.list.length).toBeGreaterThan(before + 40);
    other.disposeAll();
    expect(JET_SPOTS.list.length).toBe(before);
  }, 60000);

  it("has its fish market's hall open to walk in, its counters and columns in the way", () => {
    const b = [built("fahaheel-fish"), built("kout-wing")], s = site("fahaheel-fish");
    expect(walk(b, s, [s.spot! as P2, [105.6, 60], [105.6, 50.2], [116.9, 50.2], [116.9, 44.5], [100, 44.5]])).toBeNull();
    expect(at(b[0]!, 104, 21, 3.4 - b[0]!.y, 5 - b[0]!.y).length).toBeGreaterThan(0);
    expect(at(b[0]!, 97.5, 16.8, 2.9 - b[0]!.y, 3.6 - b[0]!.y).length).toBeGreaterThan(0);
  });

  it("moors its boats on the water", () => {
    for (const id of ["kout-marina", "fahaheel-fish"]) {
      const b = built(id), wet = b.solids.filter(o => heightAt(o.x, o.z) < -0.5 && o.y0 < 0.2 && o.y1 > 0.5 && o.y1 < 5);
      expect(wet.length, id).toBeGreaterThan(5);
    }
  });
});

describe("Seif Palace", () => {
  it("has the tower, the gate you go through and the court behind it", () => {
    const b = built("seif"), s = site("seif");
    expect(Math.max(...at(b, 0, 0, 0, 60).map(o => o.y1 - b.y))).toBeGreaterThan(25);
    expect(walk([b], s, [[-14, 66], [-14, 40], [-14, 30]])).toBeNull();
    // (either side of the gate, wall)
    expect(at(b, -22, 50, 1, 2, 3).length).toBeGreaterThan(0); expect(at(b, -6, 50, 1, 2, 3).length).toBeGreaterThan(0);
  });

  it("stands where offices and empty ground stood: none of the town's buildings left on it", () => {
    // (the palace's middle and its gardens' are inside the sites' outlines)
    for (const [lat, lon] of [[29.3803, 47.9726], [29.3815, 47.9722], [29.3798, 47.9704]] as const) {
      const x = (lon - 47.9758) * 97078.75140714366, z = (29.3727 - lat) * 110600;
      expect(MINE.some(q => q.poly && inPoly(x, z, footprint(q))), `${lat}, ${lon}`).toBe(true);
    }
  });

  it("has its harbour: a closed basin of sea inside its breakwater, dry land at its quays", () => {
    for (const q of BASINS) {
      expect(q.pts[0]).toEqual(q.pts[q.pts.length - 1]);
      expect(q.kinds.length).toBe(q.pts.length - 1);
      let area = 0;
      for (let i = 0; i + 1 < q.pts.length; i++) area += q.pts[i]![0] * q.pts[i + 1]![1] - q.pts[i + 1]![0] * q.pts[i]![1];
      expect(area).toBeGreaterThan(0);
    }
    // nothing changes on any other tile
    const t = tile(5, 5) ?? tile(0, 0)!, kinds = t.coast.map(l => l.slice(1).map(() => 1));
    expect(withBasins("5_5", t.coast, kinds)).toEqual({ coast: t.coast, kinds });
    const s = site("seif"), ring = BASINS[0]!.pts;
    let wet = 0, n = 0;
    for (let x = Math.min(...ring.map(p => p[0])); x < Math.max(...ring.map(p => p[0])); x += 20) for (let z = Math.min(...ring.map(p => p[1])); z < Math.max(...ring.map(p => p[1])); z += 20) if (inPoly(x, z, ring) && edgeDist(x, z, ring) > 12) { n++; if (heightAt(x, z) < -0.6) wet++; }
    expect(n).toBeGreaterThan(200);
    expect(wet / n).toBeGreaterThan(0.97);
    // (the palace's side of the quay, 12 m in from it)
    for (let i = 0; i + 1 < SEIF_SHORE.length; i++) { const a = SEIF_SHORE[i]!, c = SEIF_SHORE[i + 1]!; if (Math.hypot(c[0] - a[0], c[1] - a[1]) < 40) continue; const m: P2 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], L = Math.hypot(c[0] - a[0], c[1] - a[1]), nx = (c[1] - a[1]) / L, nz = -(c[0] - a[0]) / L; expect(heightAt(...sitePoint(s, m[0] - nx * -12, m[1] - nz * -12)) > 0.5 || heightAt(...sitePoint(s, m[0] + nx * -12, m[1] + nz * -12)) > 0.5, `${m[0]}, ${m[1]}`).toBe(true); }
  }, 60000);
});

describe("Al Ahmadi", () => {
  it("has the exhibition where the oil company's map puts it, its walk leading in at the doors", () => {
    const s = site("exhibition"), b = built("exhibition"), [cx, cz] = footCentre(s), x = (48.0759419 - 47.9758) * 97078.75140714366, z = (29.3727 - 29.0954197) * 110600;
    expect(Math.hypot(cx - x, cz - z)).toBeLessThan(40);
    expect(walk([b, built("exhibition-walk")], s, [s.spot! as P2, [9, -8], [6, -2.2], [-5, -2.2]])).toBeNull();
    // and nowhere else: the hung stone in the middle, the glass beside it, the ring's walls
    for (const [u, v, r] of [[4.6, -7.4, 0], [1.2, -20, 1], [1.2, 9, 1], [-46, 45, 3], [-46, -49, 3], [-93, -2, 4]] as const) expect(at(b, u, v, 1, 2, r).length, `${u}, ${v}`).toBeGreaterThan(0);
  });

  it("stands each company house on its real outline, a way from the street to its door", () => {
    let paths = 0, trees = 0;
    const shut: string[] = [];
    for (const [id, { poly, houses }] of Object.entries(AHMADI_BLOCKS)) {
      const b = built(id), s = site(id);
      trees += TREE_SPOTS.list.filter(t => t.owner === b.group).length;
      for (const [deg, u, v, w, d] of houses) {
        expect(at(b, u, v, 1, 2).length, `${id} ${u}, ${v}`).toBeGreaterThan(0);
        expect(inPoly(...sitePoint(s, u, v), footprint(s)), `${id} ${u}, ${v}`).toBe(true);
        // out of the front, the shorter way to the street: some way across the garden is clear, through the hedge
        const L = Math.max(w, d), W = Math.min(w, d); let yaw = (w >= d ? deg : deg + 90) * Math.PI / 180;
        const out = (a: number) => { let t = 0; while (t < 120 && inPoly(u + Math.sin(a) * t, v + Math.cos(a) * t, poly)) t += 0.5; return t; };
        if (out(yaw + Math.PI) < out(yaw)) yaw += Math.PI;
        const F = out(yaw), c = Math.cos(yaw), n = Math.sin(yaw), own = (p: number, q: number): P2 => [u + p * c + q * n, v - p * n + q * c];
        for (let p = -L / 2 + 0.5; p < L / 2; p += 0.25) if (!walk([b], s, [own(p, F + 1), own(p, W / 2 + 3.2)])) { paths++; break; } else if (p + 0.25 >= L / 2) shut.push(`${id} ${u}, ${v}: ${walk([b], s, [own(0, F + 1), own(0, W / 2 + 3.2)])}`);
      }
    }
    const n = Object.values(AHMADI_BLOCKS).reduce((a, q) => a + q.houses.length, 0);
    expect(n).toBe(23);
    expect(shut).toEqual([]);
    expect(paths).toBe(n);
    // under its trees
    expect(trees).toBeGreaterThan(200);
  }, 60000);

  it("greens its roundabouts, inside their kerbs", () => {
    for (let i = 1; i <= 5; i++) {
      const s = site(`ahmadi-circle-${i}`), [ti, tj] = tileOf(s.x, s.z);
      let near = Infinity;
      for (const r of tile(ti, tj)?.roads ?? []) for (const [x, z] of r.pts) near = Math.min(near, Math.hypot(x - s.x, z - s.z) - r.width / 2);
      // (in the middle of a real one: its street all round, a few metres off the lawn)
      expect(near, s.id).toBeGreaterThan(8.6); expect(near, s.id).toBeLessThan(16);
      expect(built(s.id).triangles).toBeGreaterThan(500);
    }
  });
});

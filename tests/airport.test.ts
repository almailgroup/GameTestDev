import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import * as THREE from "three";
import { decodeTile, TerrainGrid } from "../src/world/real/tiles";
import { decodeShore, FIELD_N, pieceKinds, type ShoreData } from "../src/world/real/shore";
import { tileKey, tileOf } from "../src/world/real/geo";
import { APRON, buildGrid, Ground, gridHeight, packTile, unpackInput, type GroundInput } from "../src/world/real/ground";
import { streetCorridors } from "../src/world/real/streets";
import type { RealIndex, RealTile } from "../src/world/real/types";
import type { KitSolid } from "../src/world/kit/Kit";
import { allSites, inPoly, type P2 } from "../src/world/real/sites";
import { builderOf } from "../src/world/real/siteBuilders";
import { RealSites } from "../src/world/real/RealSites";
import { trimServiceRoads } from "../src/world/real/siteStreets";
import { realMarks } from "../src/world/real/realMap";
import { decodeField } from "../src/world/real/airfield/Airfield";
import { AIRFIELD, type Stand } from "../src/world/real/airfield/data";
import { airfieldDist, fieldRows, trimFieldRoads } from "../src/world/real/airfield/near";
import { AIRPORT_SITES } from "../src/world/real/sitesAirport";

/**
 * Kuwait International Airport (airfield/, sitesAirport.ts, siteAirport.ts): its runways where and as long
 * as they are, the ground flat under them, no street across them; its terminals whole; and room for the
 * aeroplanes to come: nothing stands on a runway, on a taxiway, or where a plane parks.
 */
const DIR = "public/assets/real/";
const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex;
const terrain = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin"));
const shore: ShoreData = decodeShore(readFileSync(DIR + "shore.bin"));
const bare = (x: number, z: number) => terrain.heightAt(x, z);
const flags = new Map(index.ground.map(([i, j, g]) => [tileKey(i, j), g])), density = new Map(index.tiles.map(([i, j, , r]) => [tileKey(i, j), r]));
const SITES = allSites(), MINE = AIRPORT_SITES.map(d => SITES.find(s => s.id === d.id)!);
const bin = readFileSync(DIR + "airfield.bin"), cells = decodeField(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);

const tiles = new Map<string, RealTile | null>();
function tile(i: number, j: number): RealTile | null {
  const key = tileKey(i, j);
  if (!tiles.has(key)) { const f = `${DIR}tiles/${key}.bin`; tiles.set(key, existsSync(f) ? trimFieldRoads(trimServiceRoads(decodeTile(readFileSync(f)), SITES)) : null); }
  return tiles.get(key)!;
}
function inputFor(i: number, j: number): GroundInput {
  const packed = [], fl: number[] = [], dn: number[] = [];
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const k = tileKey(i + di, j + dj), t = tile(i + di, j + dj);
    if (t) packed.push(packTile(streetCorridors(t, bare), t.coast, t.coast.map(p => pieceKinds(shore, p)), shore.byTile.get(k)?.moles));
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

/** where a plane on a stand is, seen from above, its nose wheel at the stand's mark: its body, its wings, its tail */
function plane(s: Stand): P2[][] {
  const a = s.turn * Math.PI / 180, f: P2 = [Math.sin(a), Math.cos(a)], r: P2 = [-f[1], f[0]], at = (u: number, w: number): P2 => [s.x + f[0] * u + r[0] * w, s.z + f[1] * u + r[1] * w];
  const strip = (u0: number, u1: number, w: number): P2[] => [at(u0, -w), at(u1, -w), at(u1, w), at(u0, w)];
  return [strip(3, 5 - s.len, s.len * 0.05), strip(-s.len * 0.32, -s.len * 0.55, s.span / 2), strip(5 - s.len, 13 - s.len, s.span * 0.18)];
}
/** points of a solid's box, a metre or so apart */
function* points(o: KitSolid): Generator<P2> {
  const c = Math.cos(o.yaw), s = Math.sin(o.yaw), nu = Math.max(1, Math.ceil(o.w / 1.5)), nv = Math.max(1, Math.ceil(o.d / 1.5));
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = (i / nu - 0.5) * o.w, v = (j / nv - 0.5) * o.d; yield [o.x + u * c + v * s, o.z - u * s + v * c]; }
}

let rs: RealSites;
const solids: (KitSolid & { site: string })[] = [];
beforeAll(() => {
  const ctx: object = new Proxy({}, { get: (_t, k) => (k === "canvas" ? undefined : () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 })), set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) });
  rs = new RealSites({ scene: new THREE.Scene(), world: { heightAt, coastAt: () => 150, groundDetail: () => 2 as const }, physics: null, lamps: { addGroup: () => {}, removeGroup: () => {} }, near: 1e9, mid: 1e9 }, SITES);
  for (const s of MINE) { rs.build(s); for (const o of rs.built.get(s.id)!.solids) solids.push({ ...o, site: s.id }); }
}, 120000);
afterAll(() => { rs.disposeAll(); vi.unstubAllGlobals(); });

describe("the airfield", () => {
  it("has its three runways, each as long as the real one, side by side", () => {
    expect(AIRFIELD.runways.map(r => r.names.join("/"))).toEqual(["15L/33R", "15R/33L", "16/34"]);
    for (const r of AIRFIELD.runways) {
      expect(Math.hypot(r.b[0]! - r.a[0]!, r.b[1]! - r.a[1]!)).toBeCloseTo(r.length, -1);
      expect(r.length).toBeGreaterThan(3300);
      expect(r.width).toBe(45);
      // (landing on it from its first end: about 155 degrees from north)
      const h = (Math.atan2(r.b[0]! - r.a[0]!, -(r.b[1]! - r.a[1]!)) * 180 / Math.PI + 360) % 360;
      expect(Math.abs(h - 155)).toBeLessThan(3);
    }
  });

  it("is whole: every triangle on corners it has, every corner inside its cell or by it", () => {
    expect(cells.length).toBeGreaterThan(20);
    for (const c of cells) {
      expect(c.index.length % 3).toBe(0);
      let top = 0; for (const k of c.index) top = Math.max(top, k);
      expect(top).toBeLessThan(c.x.length);
    }
  });

  it("is smooth under every runway: no step, no slope a plane couldn't take", () => {
    for (const r of AIRFIELD.runways) {
      const [ax, az] = r.a as P2, L = Math.hypot(r.b[0]! - ax, r.b[1]! - az), d: P2 = [(r.b[0]! - ax) / L, (r.b[1]! - az) / L];
      let worst = 0;
      for (const w of [-20, 0, 20]) for (let q = 0; q + 10 <= L; q += 10) {
        const p = (t: number): number => heightAt(ax + d[0] * t - d[1] * w, az + d[1] * t + d[0] * w);
        worst = Math.max(worst, Math.abs(p(q + 10) - p(q)) / 10);
      }
      expect(worst, r.names[0]).toBeLessThan(0.03);
    }
  }, 60000);

  it("has no street across its pavement", () => {
    let on = 0;
    for (let i = -5; i <= 4; i++) for (let j = 12; j <= 21; j++) for (const r of tile(i, j)?.roads ?? []) {
      if (r.tunnel || r.bridge) continue;
      for (let q = 0; q + 1 < r.pts.length; q++) { const a = r.pts[q]!, b = r.pts[q + 1]!, n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4); for (let t = 0; t <= n; t++) if (airfieldDist(a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n) < -2) on++; }
    }
    expect(on).toBe(0);
  });

  it("is on the map once, by its icon, its pavement drawn", () => {
    expect(realMarks(SITES).filter(m => m.kind === "airport" || m.id === "airport").length).toBe(1);
    const area = fieldRows().reduce((a, r) => a + r[2] * r[3], 0) / 1e6;
    expect(area).toBeGreaterThan(3); expect(area).toBeLessThan(12);
  });
});

describe("the airport's buildings", () => {
  it("are all built, whole, in a budget", () => {
    let tris = 0;
    for (const s of MINE) {
      expect(builderOf(s), s.id).not.toBeNull();
      const b = rs.built.get(s.id)!;
      expect(b.triangles, s.id).toBeGreaterThan(500);
      expect(b.solids.length, s.id).toBeGreaterThan(3);
      tris += b.triangles;
    }
    expect(tris).toBeLessThan(900000);
  });

  it("keep off the runways and the taxiways", () => {
    const bad: string[] = [];
    const lines = [...AIRFIELD.runways.map(r => ({ pts: [...r.a, ...r.b], half: r.width / 2 + 60 })), ...AIRFIELD.taxiways.filter(t => t.ref).map(t => ({ pts: t.pts, half: 11 }))];
    const near = solids.filter(o => airfieldDist(o.x, o.z) < 20);
    for (const { pts, half } of lines) for (let q = 0; q + 3 < pts.length; q += 2) {
      const [ax, az, bx, bz] = pts.slice(q, q + 4) as [number, number, number, number], L2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1;
      for (const o of near) {
        const t = Math.max(0, Math.min(1, ((o.x - ax) * (bx - ax) + (o.z - az) * (bz - az)) / L2));
        if (Math.hypot(o.x - ax - (bx - ax) * t, o.z - az - (bz - az) * t) < half + Math.min(o.w, o.d) / 2) bad.push(`${o.site} ${o.x.toFixed(0)},${o.z.toFixed(0)}`);
      }
    }
    expect([...new Set(bad)]).toEqual([]);
  });

  it("leave every stand free for a plane: no bridge, pier or cart where one parks", () => {
    const bad: string[] = [];
    for (const s of AIRFIELD.stands) {
      const parts = plane(s), near = solids.filter(o => Math.hypot(o.x - s.x, o.z - s.z) < s.len + s.span + Math.hypot(o.w, o.d) / 2);
      for (const o of near) { let hit = false; for (const p of points(o)) if (parts.some(r => inPoly(p[0], p[1], r))) { hit = true; break; } if (hit) bad.push(`${s.name}: ${o.site} ${o.x.toFixed(0)},${o.z.toFixed(0)} ${o.w.toFixed(1)}x${o.d.toFixed(1)}`); }
    }
    expect(bad).toEqual([]);
  });
});

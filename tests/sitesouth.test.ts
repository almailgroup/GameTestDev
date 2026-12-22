import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import * as THREE from "three";
import { decodeTile, TerrainGrid } from "../src/world/real/tiles";
import { decodeBuildings } from "../src/world/real/blocks/decode";
import { tileKey, tileOf } from "../src/world/real/geo";
import { APRON, buildGrid, Ground, gridHeight, packTile, unpackInput, type GroundInput } from "../src/world/real/ground";
import { decodeShore, FIELD_N, pieceKinds, type ShoreData } from "../src/world/real/shore";
import { streetCorridors } from "../src/world/real/streets";
import { BASINS, withBasins } from "../src/world/real/basins";
import type { RealIndex, RealTile } from "../src/world/real/types";
import { Kit, type KitSolid } from "../src/world/kit/Kit";
import { allSites, edgeDist, footCentre, footprint, inPoly, keepClear, polysOverlap, sitePoint, suppression, unpackPolys, type P2, type Site } from "../src/world/real/sites";
import { AHMADI_BLOCKS, AHMADI_VERGE, FISH_QUAY, KOUT_JETS, KOUT_LANDING, KOUT_MALL, KOUT_POOL, KOUT_WALKS, MARINA, NORTH_QUAY, SEIF_SHORE, SOUTH_SITES, walkPoint } from "../src/world/real/sitesSouth";
import { BASTION_R, behindParapet, SEIF_BASTIONS } from "../src/world/real/siteSeif";
import { craft } from "../src/world/real/southParts";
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
      // (a street of trees is a line of beds along the pavement, broken at each side street: what it lays down is looked at below)
      if (AHMADI_VERGE[s.id]) continue;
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
    const most: Record<string, number> = { kout: 60000, "fahaheel-fish": 34000, seif: 60000, "seif-north": 45000, "seif-west": 56000, "seif-court": 36000, ahmadi: 60000, "ahmadi-court": 44000, "ahmadi-mid": 32000, "ahmadi-south": 44000, "ahmadi-lane": 33000, "ahmadi-hill": 48000 };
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

/**
 * Every face of a site you'd see from above, felt for at points on a grid set off the round metres: the
 * height there over the world's zero, its colour and its tilt. (The shared trees in it aren't looked at.)
 */
function facesUp(b: BuiltSite, see: (x: number, z: number, y: number, hue: number[], tilt: [number, number]) => void): void {
  const G = 1.37, O = 0.313, p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
  b.group.updateMatrixWorld(true);
  b.group.traverse(o => {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined, ix = g?.getIndex(), col = g?.getAttribute("color");
    if (!g || !ix || !col) return;
    const tree = g.getAttribute("aTree"), a = g.getAttribute("position");
    for (let i = 0; i < ix.count; i += 3) {
      if (tree && (tree.getW(ix.getX(i)) < 0.5 || tree.getW(ix.getX(i)) > 1.5)) continue;
      for (let j = 0; j < 3; j++) p[j]!.fromBufferAttribute(a, ix.getX(i + j)).applyMatrix4(o.matrixWorld);
      const [A, B, C] = p, d = (B.z - C.z) * (A.x - C.x) + (C.x - B.x) * (A.z - C.z);
      const nx = (B.y - A.y) * (C.z - A.z) - (B.z - A.z) * (C.y - A.y), ny = (B.z - A.z) * (C.x - A.x) - (B.x - A.x) * (C.z - A.z), nz = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
      if (ny <= 0 || ny < 0.7 * Math.hypot(nx, ny, nz) || Math.abs(d) < 1e-6) continue;
      const at = (n: number) => [0, 1, 2].map(j => col.getComponent(ix.getX(i + n), j)), [ca, cb, cc] = [at(0), at(1), at(2)] as [number[], number[], number[]];
      const [x0, x1, z0, z1] = [Math.min(A.x, B.x, C.x), Math.max(A.x, B.x, C.x), Math.min(A.z, B.z, C.z), Math.max(A.z, B.z, C.z)];
      for (let gx = Math.ceil((x0 - O) / G); gx * G + O < x1; gx++) for (let gz = Math.ceil((z0 - O) / G); gz * G + O < z1; gz++) {
        const x = gx * G + O, z = gz * G + O, u = ((B.z - C.z) * (x - C.x) + (C.x - B.x) * (z - C.z)) / d, v = ((C.z - A.z) * (x - C.x) + (A.x - C.x) * (z - C.z)) / d;
        if (u > 1e-4 && v > 1e-4 && u + v < 1 - 1e-4) see(x, z, u * A.y + v * B.y + (1 - u - v) * C.y, ca.map((q, j) => q * u + cb[j]! * v + cc[j]! * (1 - u - v)), [nx / ny, nz / ny]);
      }
    }
  });
}

describe("what's laid on the ground", () => {
  it("has no two floors in one plane (they'd flicker), and none of it lies on a street's asphalt", () => {
    // (a place at a time, its sites together: one's ground next to another's)
    for (const place of [/^(kout|fahaheel)/, /^seif/, /^(ahmadi|exhibition)/]) {
      const found = new Map<string, [number, number[], [number, number]][]>(), clash = new Map<string, string[]>(), over: string[] = [];
      for (const s of MINE.filter(q => place.test(q.id))) facesUp(built(s.id), (x, z, y, hue, tilt) => {
        const k = `${x.toFixed(2)},${z.toFixed(2)}`, l = found.get(k) ?? [], where = `${(x - s.x).toFixed(1)}, ${(z - s.z).toFixed(1)} at ${(y - heightAt(x, z)).toFixed(2)}`;
        for (const [h, q, t] of l) if (Math.abs(h - y) < 0.0025 && q.some((e, j) => Math.abs(e - hue[j]!) > 0.02) && Math.hypot(t[0] - tilt[0], t[1] - tilt[1]) < 0.06) clash.set(s.id, [...clash.get(s.id) ?? [], where]);
        const up = y - heightAt(x, z);
        if (up > -0.1 && up < 4 && onRoad(x, z, -0.15)) over.push(`${s.id} ${where}`);
        l.push([y, hue, tilt]); found.set(k, l);
      });
      for (const [id, c] of clash) expect(c.length, `${id}: ${c.slice(0, 8).join(" | ")}`).toBeLessThan(5);
      expect(over).toEqual([]);
    }
  }, 240000);

  it("stands over the ground under it wherever you walk: no sand up through a quay, a landing or the walk by the sea", () => {
    const buried: string[] = [];
    const over = (id: string, frame: string, ring: readonly P2[], floor: number, lift = 0.02): void => {
      const all = built(id).solids, s = site(frame), us = ring.map(p => p[0]), vs = ring.map(p => p[1]);
      let n = 0;
      for (let u = Math.min(...us) + 0.4; u < Math.max(...us); u += 1.3) for (let v = Math.min(...vs) + 0.4; v < Math.max(...vs); v += 1.3) {
        if (!inPoly(u, v, ring) || edgeDist(u, v, ring) < 0.5) continue;
        const [x, z] = sitePoint(s, u, v), top = Math.max(-9, ...all.filter(o => o.y1 < floor + 1.6 && inBox(o, x, z, 0.06)).map(o => o.y1));
        n++;
        if (top < heightAt(x, z) + lift) buried.push(`${id} ${u.toFixed(1)}, ${v.toFixed(1)}: ${top.toFixed(2)} under ${heightAt(x, z).toFixed(2)}`);
      }
      expect(n, id).toBeGreaterThan(10);
    };
    for (const r of NORTH_QUAY) over("kout", "kout", r, 2.75);
    over("kout", "kout", [[88.84, 26.4], [97.6, 28.5], [108.3, -37.6], [96.84, -37.6]], KOUT_LANDING);
    over("kout", "kout", [[97.6, 28.5], [103.6, 28.5], [113.6, -37.6], [108.3, -37.6]], 1.2);
    for (const r of FISH_QUAY) over("fahaheel-fish", "fahaheel-fish", r, 2.5);
    expect(buried.slice(0, 12)).toEqual([]);
  }, 60000);

  it("hangs no tower out over the street: all of the south wing keeps to its own ground", () => {
    const b = built("kout-wing"), rings = ["kout-wing", "kout", "fahaheel-fish"].map(id => footprint(site(id))), v = new THREE.Vector3(), out: string[] = [];
    b.group.updateMatrixWorld(true);
    b.group.traverse(o => {
      const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined, a = g?.getAttribute("position"), tree = g?.getAttribute("aTree");
      if (!a || !g!.getAttribute("color")) return;
      for (let i = 0; i < a.count; i++) {
        if (tree && (tree.getW(i) < 0.5 || tree.getW(i) > 1.5)) continue;
        v.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld);
        if (v.y > heightAt(v.x, v.z) + 3.4 && rings.every(r => !inPoly(v.x, v.z, r) && edgeDist(v.x, v.z, r) > 1.7)) out.push(`${(v.x - b.site.x).toFixed(1)}, ${v.y.toFixed(1)}, ${(v.z - b.site.z).toFixed(1)}`);
      }
    });
    expect(out.slice(0, 6)).toEqual([]);
  });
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
    expect(walk(b, s, [s.spot! as P2, [-82, -21], [-82, -43], [-69.5, -43], [-69.5, -51], [-34, -51], [-20, -51], [60, -51], [103.5, -51], [103.5, -43], [97, -41], [94.6, -37.3], [101, -33], [100.6, -10]])).toBeNull();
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
    expect(walk(b, s, [s.spot! as P2, [103, 64.5], [106.4, 64.5], [106.4, 58], [105.6, 50.2], [116.9, 50.2], [116.9, 44.5], [100, 44.5]])).toBeNull();
    // (and up the broad steps onto the strip by the boats, all along it)
    for (let u = 64; u < 118; u += 2) expect(walk(b, s, [[u, u > 105 ? 63 : 65.6], [u, 74]]), `${u}`).toBeNull();
    expect(at(b[0]!, 104, 21, 3.4 - b[0]!.y, 5 - b[0]!.y).length).toBeGreaterThan(0);
    expect(at(b[0]!, 97.5, 16.8, 2.9 - b[0]!.y, 3.6 - b[0]!.y).length).toBeGreaterThan(0);
  });

  it("lets you into the souk through its great arch, off the forecourt", () => {
    const b = [built("kout-wing"), built("kout")];
    expect(walk(b, site("kout-wing"), [[-91, 28], [-84, 28], [-78, 28], [-52, 28]])).toBeNull();
    // (either side of the arch, wall)
    for (const v of [19, 37]) expect(walk(b, site("kout-wing"), [[-88, v], [-74, v]]), `${v}`).not.toBeNull();
  });

  it("has a marina to walk about in: the gate's floor over the sea, the walk along the shore, each pontoon to its end", () => {
    const b = [built("kout-marina"), built("kout")], s = site("kout-marina"), { gate, gateYaw, walk: shore, pontoons } = MARINA, on = (u: number, v: number): P2 => [gate[0] + u * Math.cos(gateYaw) + v * Math.sin(gateYaw), gate[1] - u * Math.sin(gateYaw) + v * Math.cos(gateYaw)];
    // the pavilion's floor: well clear of the water, and of the bank beside it, all over
    for (let u = -12; u <= 12; u += 2) for (let v = -5; v <= 5; v += 1) { const [x, z] = sitePoint(s, ...on(u, v)), top = Math.max(...b[0]!.solids.filter(o => o.y1 < SEA + 3 && inBox(o, x, z, 0)).map(o => o.y1)); expect(top, `${u}, ${v}`).toBeGreaterThan(SEA + 2); expect(top, `${u}, ${v}`).toBeGreaterThan(heightAt(x, z)); }
    // off the bank, through it, down its steps to the walk
    const down = [on(0, -12), on(0, 0), on(0, 11)];
    expect(walk(b, s, down)).toBeNull();
    // the walk along the shore: to the marina's far end, and up the steps at this one onto Al Kout's quay
    expect(walk(b, s, [...down, shore[2]!, shore[1]!, shore[0]!])).toBeNull();
    expect(walk(b, s, [...down, shore[3]!, shore[4]!])).toBeNull();
    for (const [i, [a, e]] of pontoons.entries()) { const t = (q: number): P2 => [a[0] + (e[0] - a[0]) * q, a[1] + (e[1] - a[1]) * q]; expect(walk(b, s, [...down, ...[[shore[3]!], [shore[2]!], [shore[2]!, shore[1]!]][i]!, t(0), t(0.99)]), `pontoon ${i + 1}`).toBeNull(); expect(heightAt(...sitePoint(s, ...t(0.9)))).toBeLessThan(-0.8); }
  });

  it("builds its boats with decks: looking down into one you see planks, not the sea", () => {
    for (const seed of [60, 67, 74, 81, 88, 95, 102, 109]) {
      const k = new Kit("boat"), ray = new THREE.Raycaster(), g = (() => { craft(k, seed); return k.build(); })();
      g.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g), L = box.max.z - box.min.z;
      for (const t of [-0.4, -0.3, 0.2, 0.3, 0.4]) {
        ray.set(new THREE.Vector3(0.12, 30, t * L * 0.94), new THREE.Vector3(0, -1, 0));
        const hit = ray.intersectObject(g, true).map(h => h.point.y)[0];
        expect(hit, `boat ${seed} at ${t}`).toBeGreaterThan(0.6);
      }
    }
  });

  it("has walks along both car parks' water side, clear from end to end", () => {
    for (const [id, l] of [["kout-walk-n", KOUT_WALKS.north], ["kout-walk-s", KOUT_WALKS.south]] as const) {
      const L = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]);
      let open = 0;
      for (let q = l.from + 0.6; q < l.to; q += 0.4) if (walk([built(id)], site(id), [walkPoint(l, 1, q), walkPoint(l, L - 1, q)]) === null) open++;
      expect(open, id).toBeGreaterThan(0);
    }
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

  it("opens each round bastion to the walk along the harbour, and walls it on the water's side", () => {
    const b = ["seif", "seif-north", "seif-mid", "seif-west", "seif-court"].map(built), s = site("seif-north");
    for (const [x, z] of SEIF_BASTIONS) {
      const ways: string[] = [], out: number[] = [];
      for (let i = 0; i < 24; i++) {
        const a = i / 24 * Math.PI * 2, at = (r: number): P2 => [x + Math.sin(a) * r, z + Math.cos(a) * r];
        if (behindParapet(...at(BASTION_R + 3)) && walk(b, s, [at(BASTION_R + 3), at(3)]) === null) ways.push(`${i}`);
        // (from its middle out: over the water there's the parapet)
        if (!behindParapet(...at(BASTION_R)) && !behindParapet(...at(BASTION_R - 1.5)) && walk(b, s, [at(3), at(BASTION_R + 1)]) === null) out.push(i);
      }
      expect(ways.length, `${x}, ${z}`).toBeGreaterThan(3);
      expect(out, `${x}, ${z}`).toEqual([]);
    }
  }, 60000);

  it("leaves the way from its gate to the new palace clear, no planter on its line", () => {
    const b = ["seif", "seif-north", "seif-mid"].map(built);
    expect(walk(b, site("seif"), [[-14, 66], [-14, 34], [-14, 10], [-14, -30]])).toBeNull();
  });

  it("leaves the Grand Mosque's minaret to the mosque: the map's own outline of it is built on no more", () => {
    // (the round building the map has there: 74 m of blank wall beside the site's own minaret)
    const x = -156.2, z = -765.3, [i, j] = tileOf(x, z), held = unpackPolys(suppression(SITES, i, j)!);
    expect(held.some(p => inPoly(x, z, p) && edgeDist(x, z, p) > 3.4)).toBe(true);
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
        // (a house stood right against another faces the other way)
        const shutIn = (a: number) => houses.some(([t, x, z, hw, hd]) => { const q = t * Math.PI / 180, p = u + Math.sin(a) * (W / 2 + 2) - x, o = v + Math.cos(a) * (W / 2 + 2) - z; return (x !== u || z !== v) && Math.abs(p * Math.cos(q) - o * Math.sin(q)) < hw / 2 && Math.abs(p * Math.sin(q) + o * Math.cos(q)) < hd / 2; });
        if (shutIn(yaw) || (!shutIn(yaw + Math.PI) && out(yaw + Math.PI) < out(yaw))) yaw += Math.PI;
        const F = out(yaw), c = Math.cos(yaw), n = Math.sin(yaw), own = (p: number, q: number): P2 => [u + p * c + q * n, v - p * n + q * c];
        let way = false;
        for (let p = -L / 2 + 0.5; p < L / 2 && !way; p += 0.25) way = walk([b], s, [own(p, F + 1), own(p, W / 2 + 3.2)]) === null;
        // (one well inside the block, by its lane: straight from its door's path to the street some other way)
        const m = Math.max(1, Math.round(L / 4.2)), q = own((Math.floor(m / 2) + 0.5) * L / m - L / 2, W / 2 + 4.4);
        for (let i = 0; i < 72 && !way; i++) { const t = i / 72 * Math.PI * 2, on = (r: number): P2 => [q[0] + Math.sin(t) * r, q[1] + Math.cos(t) * r]; let r = 0; while (r < 120 && inPoly(...on(r), poly)) r += 0.5; way = walk([b], s, [on(r + 1), q]) === null; }
        if (way) paths++; else shut.push(`${id} ${u}, ${v}: ${walk([b], s, [own(0, F + 1), own(0, W / 2 + 3.2)])}`);
      }
    }
    const n = Object.values(AHMADI_BLOCKS).reduce((a, q) => a + q.houses.length, 0);
    expect(n).toBe(59);
    expect(shut).toEqual([]);
    expect(paths).toBe(n);
    // under its trees
    expect(trees).toBeGreaterThan(500);
  }, 60000);

  it("lines its streets with trees, clear of the asphalt and of each side street", () => {
    let trees = 0;
    for (const id of Object.keys(AHMADI_VERGE)) {
      const b = built(id), mine = TREE_SPOTS.list.filter(t => t.owner === b.group);
      expect(mine.length, id).toBeGreaterThan(5);
      for (const t of mine) expect(onRoad(t.x, t.z, 1), `${id}: ${t.x.toFixed(0)}, ${t.z.toFixed(0)}`).toBe(false);
      trees += mine.length;
    }
    expect(trees).toBeGreaterThan(200);
  });

  it("plants and builds nothing in the houses beside its streets and car parks, or on their lots", () => {
    const inside: string[] = [], kept = new Map<string, { ring: P2[]; lot: P2[] | null }[]>();
    const near = (k: string) => {
      if (!kept.has(k)) {
        const f = `${DIR}buildings/${k}.bin`, [i, j] = k.split("_").map(Number) as [number, number], clear = suppression(SITES, i, j), all = existsSync(f) ? decodeBuildings(readFileSync(f)).buildings : [];
        kept.set(k, (clear ? keepClear(all, unpackPolys(clear)).kept : all) as { ring: P2[]; lot: P2[] | null }[]);
      }
      return kept.get(k)!;
    };
    for (const { id } of SOUTH_SITES) {
      const s = site(id);
      if (!s.overlay) continue;
      const b = built(id), foot = footprint(s, 4), trees = TREE_SPOTS.list.filter(t => t.owner === b.group);
      for (const k of new Set(foot.map(([x, z]) => tileKey(...tileOf(x, z))))) for (const q of near(k)) for (const r of [q.ring, q.lot]) {
        if (!r || r.length < 3 || !polysOverlap(r, foot)) continue;
        for (const t of trees) if (inPoly(t.x, t.z, r)) inside.push(`${id}: a tree at ${t.x.toFixed(0)}, ${t.z.toFixed(0)}`);
        for (const o of b.solids) {
          const c = Math.cos(o.yaw), n = Math.sin(o.yaw), box = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([p, m]): P2 => [o.x + p * o.w / 2 * c + m * o.d / 2 * n, o.z - p * o.w / 2 * n + m * o.d / 2 * c]);
          if (polysOverlap(r, box)) inside.push(`${id}: a ${o.w.toFixed(1)} x ${o.d.toFixed(1)} at ${o.x.toFixed(0)}, ${o.z.toFixed(0)}`);
        }
      }
    }
    expect(inside).toEqual([]);
  });

  it("has the company's hall round a court you can walk into", () => {
    const [deg, hx, hz] = AHMADI_BLOCKS["ahmadi-court"]!.hall!, b = built("ahmadi-court"), s = site("ahmadi-court"), a = deg * Math.PI / 180, on = (u: number, v: number): P2 => [hx + u * Math.cos(a) + v * Math.sin(a), hz - u * Math.sin(a) + v * Math.cos(a)];
    const ways = [[0, 40, 0, 4], [0, -40, 0, -4], [40, 0, 4, 0], [-40, 0, -4, 0]].filter(([u, v, p, q]) => walk([b], s, [on(u!, v!), on(p!, q!)]) === null);
    expect(ways.length).toBeGreaterThan(0);
  });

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

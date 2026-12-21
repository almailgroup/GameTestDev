import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { decodeTile, TerrainGrid } from "../src/world/real/tiles";
import { decodeBuildings, type BuildingTile } from "../src/world/real/blocks/decode";
import { decodeCover } from "../src/world/real/cover";
import type { RealIndex, TileRoad } from "../src/world/real/types";
import { decodeInfra, PropKind, PylonKind, spanWires, WallKind, wireY, type InfraIndex, type InfraTile } from "../src/world/real/infra/data";
import { pylonModel, propModel } from "../src/world/real/infra/parts";
import { spotsOf } from "../src/world/real/infra/RealInfra";
import { fieldFlares, oilFieldPlan } from "../src/world/real/infra/fields";
import { NUWAISEEB_SITES } from "../src/world/real/infra/border";
import { allSites, onFoot, roadsOnFoot, type Site } from "../src/world/real/sites";
import { builderOf } from "../src/world/real/siteBuilders";
import { planFlora } from "../src/world/real/flora/plan";
import { FLORA, STRIDE } from "../src/world/real/flora/catalog";
import * as THREE from "three";
import { RealSites } from "../src/world/real/RealSites";
import { tileOf } from "../src/world/real/geo";

/**
 * Real-size Kuwait's outskirts' infrastructure (tools/kuwait/build_infra.py's tiles, infra/*.ts): the
 * pylons off the carriageways and out of the buildings, the wires high over the roads they cross, the
 * wells in the oil fields, all of it this side of the border, the farms' walls off the roads, the
 * trees kept off the greenhouses, the Nuwaiseeb post where the map has it, and the vehicles' spots
 * left empty and off the roads.
 */
const DIR = "public/assets/real/";
const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex;
const terrain = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin"));
const infraIndex = JSON.parse(readFileSync(DIR + "infra/index.json", "utf8")) as InfraIndex & { flares: [number, number, number][]; beacons: [number, number, number][] };
const TILES: InfraTile[] = readdirSync(DIR + "infra").filter(f => f.endsWith(".bin")).map(f => decodeInfra(readFileSync(DIR + "infra/" + f)));
const SITES: Site[] = allSites();

const roadCache = new Map<string, TileRoad[]>(), bldCache = new Map<string, BuildingTile | null>();
const roadsOf = (k: string) => { let r = roadCache.get(k); if (!r) { const f = `${DIR}tiles/${k}.bin`; roadCache.set(k, r = existsSync(f) ? decodeTile(readFileSync(f)).roads : []); } return r; };
const buildingsOf = (k: string) => { if (!bldCache.has(k)) { const f = `${DIR}buildings/${k}.bin`; bldCache.set(k, existsSync(f) ? decodeBuildings(readFileSync(f)) : null); } return bldCache.get(k)!; };
const around = (x: number, z: number) => { const [i, j] = tileOf(x, z), out: string[] = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) out.push(`${i + a}_${j + b}`); return out; };

function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz, t = L > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L)) : 0;
  return Math.hypot(px - ax - t * dx, pz - az - t * dz);
}
function inside(x: number, z: number, r: readonly [number, number][]): boolean {
  let c = false;
  for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
    const [xa, za] = r[a]!, [xb, zb] = r[b]!;
    if (za > z !== zb > z && x < ((xb - xa) * (z - za)) / (zb - za) + xa) c = !c;
  }
  return c;
}
/** how far (x, z) is outside the nearest carriageway (− on it), and that road; tunnels aside */
function roadGap(x: number, z: number): { gap: number; road: TileRoad | null } {
  let gap = Infinity, road: TileRoad | null = null;
  for (const k of around(x, z)) for (const r of roadsOf(k)) {
    if (r.tunnel) continue;
    for (let q = 0; q + 1 < r.pts.length; q++) {
      const d = segDist(x, z, ...r.pts[q]!, ...r.pts[q + 1]!) - r.width / 2;
      if (d < gap) { gap = d; road = r; }
    }
  }
  return { gap, road };
}
/** where segment a-b crosses c-d: t along a-b, u along c-d (null: it doesn't) */
function crossing(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): [number, number] | null {
  const rx = bx - ax, rz = bz - az, sx = dx - cx, sz = dz - cz, den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((cx - ax) * sz - (cz - az) * sx) / den, u = ((cx - ax) * rz - (cz - az) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
}
/** over the land border: the line from here to Safat crosses it an odd number of times */
function abroad(x: number, z: number): boolean {
  let n = 0;
  for (const b of index.borders) for (let k = 0; k + 1 < b.length; k++) if (crossing(x, z, 0, 0, ...b[k]!, ...b[k + 1]!)) n++;
  return n % 2 === 1;
}
const latLon = (x: number, z: number): [number, number] => [29.3727 - z / 110600, 47.9758 + x / 97078.75140714366];
const all = <K extends "pylons" | "spans" | "walls" | "props" | "pipes">(k: K) => TILES.flatMap(t => t[k] as InfraTile[K]);

// (the signs are drawn on a canvas: any will do here)
beforeAll(() => {
  const ctx: object = new Proxy({}, { get: (_t, k) => (k === "canvas" ? undefined : () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 })), set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) });
});
afterAll(() => vi.unstubAllGlobals());

describe("the infrastructure's tiles", () => {
  it("are all there, read back whole, with what the index counts", () => {
    expect(TILES.length).toBe(infraIndex.tiles.length);
    for (const t of TILES) expect(index.ground.some(([i, j]) => i === t.i && j === t.j), `${t.i}_${t.j}`).toBe(true);
    const s = infraIndex.stats;
    expect(all("pylons").length).toBe(s.pylons);
    expect(all("spans").length).toBe(s.spans);
    expect(all("props").filter(p => p.kind === PropKind.Well || p.kind === PropKind.Pump).length).toBe(s.wells);
    expect(all("props").filter(p => p.kind === PropKind.Flare).length).toBe(infraIndex.flares.length);
    // (the country's high-voltage grid, its oil fields and farms: thousands of each)
    expect(s.pylons).toBeGreaterThan(15000);
    expect(s.wells).toBeGreaterThan(1500);
    expect(s["farm plots"]).toBeGreaterThan(400);
    expect(s["props 6"]).toBeGreaterThan(100);
    expect(s["power stations"]).toBeGreaterThanOrEqual(5);
  });

  it("has a model for every kind, at every level", () => {
    for (let k = 0; k < 5; k++) for (const l of [0, 1, 2] as const) expect(pylonModel(k as PylonKind, l).getAttribute("position").count, `pylon ${k}`).toBeGreaterThan(0);
    for (let k = 0; k < PropKind.Spot; k++) for (const l of [0, 1, 2] as const) expect(propModel(k as PropKind, l), `prop ${k} lod ${l}`).not.toBeNull();
    expect(propModel(PropKind.Spot, 0)).toBeNull();
  });

  it("keeps all of it this side of the border", () => {
    for (const p of all("pylons")) expect(abroad(p.x, p.z), `pylon ${p.x},${p.z}`).toBe(false);
    for (const p of all("props")) expect(abroad(p.x, p.z), `prop ${p.kind} ${p.x},${p.z}`).toBe(false);
    for (const w of [...all("walls"), ...all("pipes")]) expect(abroad((w.ax + w.bx) / 2, (w.az + w.bz) / 2)).toBe(false);
  });
});

describe("the power lines", () => {
  it("never stand a pylon on a carriageway or in a building", () => {
    let n = 0;
    for (const p of all("pylons")) {
      // (a lattice tower's legs are 0.085 of its height out from its middle, each way)
      const legs = p.kind <= PylonKind.L132 ? 0.085 * p.h * Math.SQRT2 : 0.5;
      const { gap } = roadGap(p.x, p.z);
      expect(gap - legs, `pylon at ${p.x.toFixed(0)},${p.z.toFixed(0)}`).toBeGreaterThan(0.5);
      const bt = buildingsOf(tileOf(p.x, p.z).join("_"));
      if (bt) for (const b of bt.buildings) expect(inside(p.x, p.z, b.ring), `pylon at ${p.x.toFixed(0)},${p.z.toFixed(0)} in a building`).toBe(false);
      n++;
    }
    expect(n).toBeGreaterThan(15000);
  });

  it("hangs every wire well clear of the roads it crosses", () => {
    let crossings = 0, lowest = Infinity;
    for (const s of all("spans")) {
      const ya = terrain.heightAt(s.ax, s.az), yb = terrain.heightAt(s.bx, s.bz), wires = spanWires(s, ya, yb).filter(w => !w.earth);
      const keys = new Set([...around(s.ax, s.az), ...around(s.bx, s.bz)]);
      for (const k of keys) for (const r of roadsOf(k)) {
        if (r.tunnel || r.cls === "service" || r.cls === "track" || r.cls === "path") continue;
        for (let q = 0; q + 1 < r.pts.length; q++) {
          const c = crossing(s.ax, s.az, s.bx, s.bz, ...r.pts[q]!, ...r.pts[q + 1]!);
          if (!c) continue;
          const roadY = r.ys[q]! + (r.ys[q + 1]! - r.ys[q]!) * c[1];
          const low = Math.min(...wires.map(w => wireY(w.a[1], w.b[1], s.sag, c[0])));
          crossings++;
          lowest = Math.min(lowest, low - roadY);
          expect(low - roadY, `span ${s.ax.toFixed(0)},${s.az.toFixed(0)} over ${r.name ?? r.cls}`).toBeGreaterThan(7);
        }
      }
    }
    expect(crossings).toBeGreaterThan(500);
    console.info(`power lines: ${crossings} road crossings, the lowest wire ${lowest.toFixed(1)} m over the road`);
  });

  it("hangs every wire clear of the ground", () => {
    for (const s of all("spans")) {
      const ya = terrain.heightAt(s.ax, s.az), yb = terrain.heightAt(s.bx, s.bz);
      for (const w of spanWires(s, ya, yb)) for (const t of [0.25, 0.5, 0.75]) {
        const x = s.ax + (s.bx - s.ax) * t, z = s.az + (s.bz - s.az) * t;
        expect(wireY(w.a[1], w.b[1], s.sag, t) - terrain.heightAt(x, z)).toBeGreaterThan(4);
      }
    }
  });
});

describe("the oil fields", () => {
  /** Kuwait's oil fields (roughly: lat, lon boxes) */
  const FIELDS: [string, number, number, number, number][] = [
    ["Greater Burgan (Burgan, Magwa, Ahmadi)", 28.75, 29.25, 47.8, 48.15], ["Minagish, Abduliya, Dhabi", 28.9, 29.35, 47.4, 47.8], ["Umm Gudair", 28.7, 28.95, 47.6, 47.8],
    ["Wafra", 28.45, 28.72, 47.75, 48.1], ["Raudhatain, Sabriya, Ratqa, Abdali", 29.65, 30.15, 47.2, 48.0], ["Bahra, Mutla", 29.3, 29.65, 47.2, 47.9],
  ];
  it("puts every well in one", () => {
    const wells = all("props").filter(p => p.kind === PropKind.Well || p.kind === PropKind.Pump);
    const out = wells.filter(p => { const [la, lo] = latLon(p.x, p.z); return !FIELDS.some(([, a, b, c, d]) => la >= a && la <= b && lo >= c && lo <= d); });
    expect(out.map(p => latLon(p.x, p.z).map(v => v.toFixed(3)).join(","))).toEqual([]);
    // (none in the city: Safat's 20 km round; Magwa's wells start just past it)
    expect(wells.filter(p => Math.hypot(p.x, p.z) < 20000)).toEqual([]);
    // (and most in the big fields)
    const [, a, b, c, d] = FIELDS[0]!;
    expect(wells.filter(p => { const [la, lo] = latLon(p.x, p.z); return la >= a && la <= b && lo >= c && lo <= d; }).length).toBeGreaterThan(200);
  });

  it("keeps wells, tanks and flares off the roads", () => {
    for (const p of all("props")) {
      if (![PropKind.Well, PropKind.Pump, PropKind.Tank, PropKind.Flare, PropKind.Vessel].includes(p.kind)) continue;
      expect(roadGap(p.x, p.z).gap, `${p.kind} at ${p.x.toFixed(0)},${p.z.toFixed(0)}`).toBeGreaterThan(0.5);
    }
  });

  it("puts the oil-field sites' flares where their builder does, and only glows on them", () => {
    // (the builder's plan: as many wells as its seed; a flare by every fourth from the second)
    const plan = oilFieldPlan(9);
    expect(plan.wells.length).toBe(9);
    expect(plan.flares.length).toBe(2);
    const fields = SITES.filter(s => s.build === "oilField");
    expect(fields.length).toBe(5);
    const flares = fieldFlares(SITES);
    expect(flares.length).toBe(fields.reduce((n, s) => n + oilFieldPlan(s.seed ?? 5).flares.length, 0));
    // (no flare from the map within a stack's height of one of them: no stack drawn twice)
    for (const f of flares) for (const [x, z] of infraIndex.flares) expect(Math.hypot(f.x - x, f.z - z)).toBeGreaterThan(80);
  });

  it("lets the pipelines dip under the roads, never lie across one", () => {
    let buried = 0;
    for (const p of all("pipes")) {
      if (p.flags) buried++;
      // (a piece above ground doesn't cross a carriageway: it's cut where a road is, and goes under)
      for (const k of around((p.ax + p.bx) / 2, (p.az + p.bz) / 2)) for (const r of roadsOf(k)) {
        if (r.tunnel || r.bridge || r.cls === "track" || r.cls === "path") continue;
        for (let q = 0; q + 1 < r.pts.length; q++) {
          const c = crossing(p.ax, p.az, p.bx, p.bz, ...r.pts[q]!, ...r.pts[q + 1]!);
          expect(c, `pipe ${p.ax.toFixed(0)},${p.az.toFixed(0)} across ${r.name ?? r.cls}`).toBeNull();
        }
      }
    }
    expect(buried).toBeGreaterThan(50);
  });
});

describe("the farms", () => {
  it("walls the plots, off the carriageways", () => {
    const farm = all("walls").filter(w => w.kind === WallKind.Farm);
    expect(farm.length).toBeGreaterThan(2000);
    for (const w of farm) for (const t of [0, 0.5, 1]) {
      const x = w.ax + (w.bx - w.ax) * t, z = w.az + (w.bz - w.az) * t;
      expect(roadGap(x, z).gap, `farm wall at ${x.toFixed(0)},${z.toFixed(0)}`).toBeGreaterThan(0.3);
    }
  });

  it("has greenhouses in rows, and the trees keep off them", async () => {
    const gh = all("props").filter(p => p.kind === PropKind.Greenhouse);
    expect(gh.length).toBeGreaterThan(1000);
    // (Wafra's and Abdali's farms have the most)
    // (Abdali's mapped farmland has the most; Wafra's farms are the buildings' (build_buildings.py's
    // walled farm lots with their greenhouses), with a few of these where the map has farmland)
    const abdali = gh.filter(p => latLon(p.x, p.z)[0] > 29.85).length;
    expect(abdali).toBeGreaterThan(100);
    let wafra = 0;
    for (const t of TILES) for (const p of t.props) if (p.kind === PropKind.Greenhouse) { const [la, lo] = latLon(p.x, p.z); if (la < 28.75 && lo > 47.8) wafra++; }
    for (let i = -13; i <= 13; i++) for (let j = 72; j <= 96; j++) for (const b of buildingsOf(`${i}_${j}`)?.buildings ?? []) if (b.kind === "greenhouse") wafra++;
    expect(wafra).toBeGreaterThan(500);
    // the trees on the tile with the most greenhouses: none on a greenhouse's ground or a wall
    const t = TILES.reduce((a, b) => (b.props.filter(p => p.kind === PropKind.Greenhouse).length > a.props.filter(p => p.kind === PropKind.Greenhouse).length ? b : a));
    const k = `${t.i}_${t.j}`, cf = `${DIR}cover/${k}.bin`, tf = `${DIR}tiles/${k}.bin`;
    const plan = planFlora({
      i: t.i, j: t.j, tile: existsSync(tf) ? decodeTile(readFileSync(tf)) : null, buildings: buildingsOf(k), cover: existsSync(cf) ? await decodeCover(readFileSync(cf)) : null,
      ground: { height: (x, z) => terrain.heightAt(x, z), road: () => 50, coast: () => 150 }, mobile: false, keep: { rings: t.keep, segs: t.segs },
    });
    let trees = 0;
    plan.inst.forEach((a, m) => {
      if (FLORA[m]!.dir !== "trees" && !/palm|tree|tamarisk/i.test(FLORA[m]!.file)) return;
      for (let q = 0; q < a.length; q += STRIDE) {
        trees++;
        for (const r of t.keep) expect(inside(a[q]!, a[q + 2]!, r), `${FLORA[m]!.file} at ${a[q]!.toFixed(0)},${a[q + 2]!.toFixed(0)}`).toBe(false);
      }
    });
    expect(t.keep.length).toBeGreaterThan(3);
    console.info(`farms: tile ${k}, ${t.keep.length} kept polygons, ${trees} trees planted round them`);
  });

  it("leaves a spot for the farm's pickup, empty, off the road", () => {
    const spots = TILES.flatMap(spotsOf).filter(s => s.category === "pickup");
    expect(spots.length).toBeGreaterThan(100);
    for (const s of spots) expect(roadGap(s.x, s.z).gap).toBeGreaterThan(0.5);
  });
});

describe("the Nuwaiseeb border post", () => {
  it("is where the map has it, across Route 40", () => {
    const post = SITES.find(s => s.id === "border-nuwaiseeb")!, yard = SITES.find(s => s.id === "border-nuwaiseeb-yard")!;
    expect(post).toBeDefined();
    expect(yard).toBeDefined();
    // (OpenStreetMap's post, way 1456475679: its middle at 28.5433 N, 48.3900 E)
    expect(Math.hypot(post.x - 40214, post.z - 91727)).toBeLessThan(5);
    expect(Math.hypot(post.lat - 28.54334, post.lon - 48.39004)).toBeLessThan(0.0015);
    for (const s of [post, yard]) {
      const roads = [...new Set(around(s.x, s.z))].flatMap(roadsOf).filter(r => r.cls === "trunk");
      expect(roadsOnFoot(s, roads).length, s.id).toBeGreaterThanOrEqual(2);
      expect(builderOf(s), s.id).not.toBeNull();
    }
    // (only once, whatever the border's roads give)
    expect(SITES.filter(s => s.id === "border-nuwaiseeb").length).toBe(1);
    expect(NUWAISEEB_SITES.length).toBe(2);
  });

  it("builds its canopies, booths, offices and flags, standing on its own ground", () => {
    const list = SITES.filter(s => s.id.startsWith("border-nuwaiseeb"));
    const world = { heightAt: (x: number, z: number) => terrain.heightAt(x, z), coastAt: () => 150, groundDetail: () => 2 as const, onRoad: (x: number, z: number, r: number) => roadGap(x, z).gap < r };
    const rs = new RealSites({ scene: new THREE.Scene(), world, physics: null, lamps: null, near: 1e9, mid: 1e9 }, list);
    for (const s of list) {
      rs.build(s);
      const b = rs.built.get(s.id)!;
      expect(b.triangles, s.id).toBeGreaterThan(1000);
      expect(b.solids.length, s.id).toBeGreaterThan(10);
      // (nothing solid on a carriageway: the lanes are open)
      for (const o of b.solids) if (o.y0 < terrain.heightAt(o.x, o.z) + 2) expect(roadGap(o.x, o.z).gap, `${s.id}: solid at ${o.x.toFixed(0)},${o.z.toFixed(0)}`).toBeGreaterThan(-0.3);
      expect(b.solids.filter(o => !onFoot(s, o.x, o.z, 8)).length, s.id).toBe(0);
    }
    rs.disposeAll();
  });

  it("leaves the lorries' bays in the park by it as spots, off the roads", () => {
    const bays = TILES.flatMap(spotsOf).filter(s => s.category === "truck");
    expect(bays.length).toBeGreaterThan(100);
    for (const b of bays) {
      expect(Math.hypot(b.x - 40600, b.z - 91830)).toBeLessThan(250);
      expect(roadGap(b.x, b.z).gap).toBeGreaterThan(0.5);
    }
  });
});

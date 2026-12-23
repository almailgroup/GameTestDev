import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decodeTile } from "../src/world/real/tiles";
import { decodeBuildings } from "../src/world/real/blocks/decode";
import { toWorld } from "../src/world/real/geo";
import { footprint, inPoly, resolve, segInPoly, type Site } from "../src/world/real/sites";
import { roadsideSites, type RoadsideIndex, type RoadsideTile } from "../src/world/real/roadside/data";
import { CAPS, planRoadside, type RoadsidePlan } from "../src/world/real/roadside/plan";
import { allBays, stationBays } from "../src/world/real/roadside/stations";
import { layoutPage, PAGE } from "../src/world/real/roadside/lettering";
import { LINE } from "../src/world/real/roadside/cameras";
import { SIGN_ART } from "../src/world/real/roadside/signArt";
import type { RealTile } from "../src/world/real/types";

/**
 * Real-size Kuwait's roadside (src/world/real/roadside/): the fuel stations on their mapped places, off
 * the roads; the bus station at Mirqab; the bays left for the vehicles (no vehicle built in); and on real
 * tiles, the signs, cameras and flagpoles off every carriageway, out of the buildings, facing the traffic
 * they're for on its right, within each tile's caps.
 */
const DIR = "public/assets/real/";
const RS = DIR + "roadside/";
const index = JSON.parse(readFileSync(RS + "index.json", "utf8")) as RoadsideIndex;
const listed = new Set(index.tiles.map(([i, j]) => `${i}_${j}`));

const tiles = new Map<string, RealTile | null>();
function tile(i: number, j: number): RealTile | null {
  const k = `${i}_${j}`, f = `${DIR}tiles/${k}.bin`;
  if (!tiles.has(k)) tiles.set(k, existsSync(f) ? decodeTile(readFileSync(f)) : null);
  return tiles.get(k)!;
}
function data(i: number, j: number): RoadsideTile {
  return listed.has(`${i}_${j}`) ? JSON.parse(readFileSync(`${RS}${i}_${j}.json`, "utf8")) as RoadsideTile : {};
}
function outlines(i: number, j: number): [number, number][][] {
  const f = `${DIR}buildings/${i}_${j}.bin`;
  return existsSync(f) ? decodeBuildings(readFileSync(f)).buildings.map(b => b.ring).filter(r => r.length >= 3) : [];
}
function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
  return Math.hypot(ax + dx * t - x, az + dz * t - z);
}

const sites: Site[] = roadsideSites(index).map(resolve);
const fuel = sites.filter(s => s.build === "fuelStation");

describe("real roadside data", () => {
  it("has the mapped fuel stations, each on its OpenStreetMap place", () => {
    const osm = JSON.parse(gunzipSync(readFileSync("assets-src/maps/real/osm-landuse.json.gz")).toString()) as { elements: { tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] }[] };
    const spots = osm.elements.filter(e => e.tags?.amenity === "fuel" && e.geometry?.length).map(e => {
      const g = e.geometry!, lat = g.reduce((a, p) => a + p.lat, 0) / g.length, lon = g.reduce((a, p) => a + p.lon, 0) / g.length;
      return toWorld(lat, lon);
    });
    expect(spots.length).toBeGreaterThan(120);
    expect(fuel.length).toBeGreaterThanOrEqual(100);
    for (const s of fuel) {
      const d = Math.min(...spots.map(([x, z]) => Math.hypot(x - s.x, z - s.z)));
      expect(d, s.id).toBeLessThan(60);
      // (a real lot: room for the canopy and the shop, not a car park's worth)
      expect(s.foot[0]).toBeGreaterThanOrEqual(30);
      expect(s.foot[0]).toBeLessThanOrEqual(58);
    }
    // (no two on the same ground)
    for (let a = 0; a < fuel.length; a++) for (let b = a + 1; b < fuel.length; b++) expect(Math.hypot(fuel[a]!.x - fuel[b]!.x, fuel[a]!.z - fuel[b]!.z)).toBeGreaterThan(30);
  });

  it("keeps the fuel stations off the through roads, each with its front to one", () => {
    let fronted = 0;
    for (const s of fuel) {
      const [i, j] = [Math.floor(s.x / 1000), Math.floor(s.z / 1000)];
      const roads = [-1, 0, 1].flatMap(di => [-1, 0, 1].flatMap(dj => tile(i + di, j + dj)?.roads ?? []));
      const foot = footprint(s);
      for (const r of roads) {
        if (r.cls === "service" || r.tunnel || r.bridge) continue;
        for (let k = 1; k < r.pts.length; k++) expect(segInPoly(r.pts[k - 1]!, r.pts[k]!, foot), `${s.id} on ${r.cls} ${r.way}`).toBe(false);
      }
      // (its front's middle, a little out: by a road (often a service lane off the street), and nearer the street than its back is)
      const fx = s.x + Math.sin(s.yaw) * (s.foot[1] / 2 + 2), fz = s.z + Math.cos(s.yaw) * (s.foot[1] / 2 + 2);
      const bx = s.x - Math.sin(s.yaw) * (s.foot[1] / 2 + 2), bz = s.z - Math.cos(s.yaw) * (s.foot[1] / 2 + 2);
      let front = Infinity, back = Infinity, near = Infinity;
      for (const r of roads) {
        if (r.tunnel) continue;
        for (let k = 1; k < r.pts.length; k++) {
          const [ax, az] = r.pts[k - 1]!, [cx, cz] = r.pts[k]!, d = segDist(fx, fz, ax, az, cx, cz) - r.width / 2;
          near = Math.min(near, d);
          if (r.cls === "service") continue;
          front = Math.min(front, d);
          back = Math.min(back, segDist(bx, bz, ax, az, cx, cz) - r.width / 2);
        }
      }
      if (near < 25 && front < back) fronted++;
    }
    expect(fronted / fuel.length).toBeGreaterThan(0.9);
  });

  it("puts the bus station at Mirqab, by the Liberation Tower", () => {
    const hub = sites.find(s => s.build === "busHub")!;
    expect(hub).toBeTruthy();
    const [x, z] = toWorld(29.3696, 47.9769);
    expect(Math.hypot(hub.x - x, hub.z - z)).toBeLessThan(80);
  });

  it("leaves bays for the vehicles and builds none in", () => {
    const bays = allBays(sites);
    const hub = sites.find(s => s.build === "busHub")!;
    expect(stationBays(hub).filter(b => b.category === "bus").length).toBeGreaterThanOrEqual(6);
    for (const s of fuel) {
      const b = stationBays(s);
      expect(b.length).toBeGreaterThanOrEqual(4);
      for (const q of b) {
        expect(q.category).toBe("car");
        expect(inPoly(q.x, q.z, footprint(s, 1))).toBe(true);
        expect(Number.isFinite(q.heading)).toBe(true);
      }
    }
    expect(bays.length).toBe(sites.reduce((a, s) => a + stationBays(s).length, 0));
    const src = readFileSync("src/world/real/roadside/stations.ts", "utf8");
    expect(src).not.toMatch(/\.vehicle\(|parked\(|from "\.\.\/\.\.\/traffic\/vehicles"|carDesigns/);
  });

  it("puts no real company's name on a station", () => {
    const src = readFileSync("src/world/real/roadside/stations.ts", "utf8") + readFileSync(RS + "index.json", "utf8");
    expect(src).not.toMatch(/KNPC|Oula|Alfa|SOOR|الأولى|ألفا/i);
  });
});

// ---- the signs on real tiles ----------------------------------------------------------------------------

/** the city (Sharq, Mirqab, Dasman), the ring roads, Salmiya's Gulf Road, the motorways' exits */
const gantryTiles = index.tiles.filter(([i, j]) => (data(i, j).g?.length ?? 0) > 0).slice(0, 14);
const TILES: [number, number][] = [[0, -1], [0, 0], [1, 0], [2, 0], [-1, 0], [2, 2], [5, 1], [6, 2], [9, 2], [-3, 4], [3, 5], ...gantryTiles];
const plans = new Map<string, { t: RealTile; p: RoadsidePlan; o: [number, number][][] }>();
for (const [i, j] of TILES) {
  const t = tile(i, j);
  if (!t || plans.has(`${i}_${j}`)) continue;
  const o = outlines(i, j);
  plans.set(`${i}_${j}`, { t, o, p: planRoadside({ tile: t, data: data(i, j), outlines: o, clear: sites.map(s => footprint(s, 2)), mobile: false }) });
}

describe("real roadside signs", () => {
  it("places signs on the real tiles, within each tile's caps", () => {
    let posts = 0, names = 0, gantries = 0, poles = 0;
    for (const [k, { p }] of plans) {
      expect(p.posts.length, k).toBeLessThanOrEqual(CAPS.desktop.posts);
      expect(p.names.length, k).toBeLessThanOrEqual(CAPS.desktop.names);
      expect(p.cameras.length, k).toBeLessThanOrEqual(CAPS.desktop.cameras);
      expect(p.poles.length, k).toBeLessThanOrEqual(CAPS.desktop.poles);
      posts += p.posts.length; names += p.names.length; gantries += p.gantries.length; poles += p.poles.length;
      for (const s of p.posts) for (const id of s.signs) expect(id in SIGN_ART, id).toBe(true);
    }
    expect(posts).toBeGreaterThan(40);
    expect(names).toBeGreaterThan(20);
    expect(gantries).toBeGreaterThan(5);
    expect(poles).toBeGreaterThan(3);
  });

  it("is the same every time, and fewer on a phone", () => {
    const [k] = [...plans.keys()];
    const [i, j] = k!.split("_").map(Number) as [number, number];
    const { t, o } = plans.get(k!)!;
    const a = planRoadside({ tile: t, data: data(i, j), outlines: o, mobile: false });
    const b = planRoadside({ tile: t, data: data(i, j), outlines: o, mobile: false });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    for (const [kk, { t: tt, o: oo }] of plans) {
      const [ii, jj] = kk.split("_").map(Number) as [number, number];
      const ph = planRoadside({ tile: tt, data: data(ii, jj), outlines: oo, mobile: true });
      expect(ph.posts.length).toBeLessThanOrEqual(CAPS.phone.posts);
      expect(ph.names.length).toBeLessThanOrEqual(CAPS.phone.names);
      expect(ph.poles.length).toBeLessThanOrEqual(CAPS.phone.poles);
    }
  });

  it("keeps every post, plate, camera and flagpole off the carriageways and out of the buildings", () => {
    for (const [k, { p, o }] of plans) {
      const [i, j] = k.split("_").map(Number) as [number, number];
      const roads = [-1, 0, 1].flatMap(di => [-1, 0, 1].flatMap(dj => tile(i + di, j + dj)?.roads ?? []));
      const things = [...p.posts.map(s => ["post", s] as const), ...p.names.map(s => ["name", s] as const), ...p.cameras.map(s => ["camera", s] as const), ...p.poles.map(s => ["pole", s] as const)];
      for (const [what, s] of things) {
        // (asked of each road's nearest piece only: an `expect` for each of them takes minutes)
        for (const r of roads) {
          if (r.tunnel || r.bridge) continue;
          let d = Infinity;
          for (let q = 1; q < r.pts.length; q++) d = Math.min(d, segDist(s.x, s.z, r.pts[q - 1]![0], r.pts[q - 1]![1], r.pts[q]![0], r.pts[q]![1]));
          if (d <= r.width / 2 + 0.2) expect(d, `${what} at ${s.x.toFixed(1)}, ${s.z.toFixed(1)} on ${r.cls} ${r.way}`).toBeGreaterThan(r.width / 2 + 0.2);
        }
        expect(o.some(ring => inPoly(s.x, s.z, ring)), `${what} in a building`).toBe(false);
        for (const f of fuel) expect(inPoly(s.x, s.z, footprint(f)), `${what} on ${f.id}`).toBe(false);
      }
    }
  }, 300_000);

  it("turns each sign to the traffic it's for, on its right", () => {
    let ok = 0, all = 0;
    for (const { t, p } of plans.values()) {
      for (const s of p.posts) {
        if (s.signs[0] === "no-entry") continue;
        // (the road it stands by: the nearest whose line runs the way the sign faces)
        const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
        let best: { d: number; side: number; along: number } | null = null;
        for (const r of t.roads) for (let q = 1; q < r.pts.length; q++) {
          const [ax, az] = r.pts[q - 1]!, [bx, bz] = r.pts[q]!, L = Math.hypot(bx - ax, bz - az) || 1, dx = (bx - ax) / L, dz = (bz - az) / L;
          const d = segDist(s.x, s.z, ax, az, bx, bz);
          if (!best || d < best.d) {
            // (the traffic it faces goes against its face: (−fx, −fz); the right of that is (fz, −fx))
            best = { d, along: Math.abs(dx * fx + dz * fz), side: (s.x - ax) * fz + (s.z - az) * -fx };
          }
        }
        all++;
        if (best && best.along > 0.9 && best.side > 0) ok++;
      }
    }
    expect(all).toBeGreaterThan(30);
    expect(ok / all).toBeGreaterThan(0.85);
  });

  it("hangs the overhead signs over their carriageway, facing the oncoming traffic, the exit's panel on the right", () => {
    for (const { t, p } of plans.values()) for (const g of p.gantries) {
      let best: { d: number; dx: number; dz: number; oneWay: boolean } | null = null;
      for (const r of t.roads) {
        if (r.cls !== "motorway" && r.cls !== "trunk" && r.cls !== "primary") continue;
        for (let q = 1; q < r.pts.length; q++) {
          const [ax, az] = r.pts[q - 1]!, [bx, bz] = r.pts[q]!, L = Math.hypot(bx - ax, bz - az) || 1;
          const d = segDist(g.x, g.z, ax, az, bx, bz);
          if (!best || d < best.d) best = { d, dx: (bx - ax) / L, dz: (bz - az) / L, oneWay: r.oneWay };
        }
      }
      expect(best).toBeTruthy();
      expect(best!.d).toBeLessThan(2);
      // (its face, (sin yaw, cos yaw), against the traffic)
      if (best!.oneWay) expect(Math.sin(g.yaw) * best!.dx + Math.cos(g.yaw) * best!.dz).toBeLessThan(-0.9);
      expect(g.panels.length).toBeGreaterThanOrEqual(1);
      expect(g.panels.some(q => q[3] === 1)).toBe(true);
      for (const q of g.panels) expect(q[0] || q[1]).toBeTruthy();
    }
  });

  it("stands each speed camera on the right of the traffic it watches, facing it, its line across that road and its limit posted before it", () => {
    let all = 0, posted = 0;
    for (const { t, p } of plans.values()) for (const c of p.cameras) {
      all++;
      expect(Math.hypot(c.dirX, c.dirZ)).toBeCloseTo(1, 5);
      expect(Math.sin(c.yaw) * c.dirX + Math.cos(c.yaw) * c.dirZ).toBeCloseTo(-1, 5);
      expect([45, 60, 80, 100, 120]).toContain(c.limit);
      // (a road crosses its line within its reach, going its way, with that limit; one way: not against it)
      const lx = c.x - c.dirX * LINE, lz = c.z - c.dirZ * LINE;
      const hit = t.roads.some(r => r.pts.some((_, q) => {
        if (!q) return false;
        const [ax, az] = r.pts[q - 1]!, [bx, bz] = r.pts[q]!, a = (ax - lx) * c.dirX + (az - lz) * c.dirZ, b = (bx - lx) * c.dirX + (bz - lz) * c.dirZ;
        if (a < 0 === b < 0 || (r.oneWay && b < a)) return false;
        const k = a / (a - b), left = (ax + (bx - ax) * k - lx) * c.dirZ - (az + (bz - az) * k - lz) * c.dirX;
        return left > 0 && left < c.reach - r.width / 2 && Math.abs(r.speed * 3.6 - c.limit) <= 11;
      }));
      expect(hit, `camera at ${c.x.toFixed(0)}, ${c.z.toFixed(0)}`).toBe(true);
      if (p.posts.some(s => s.note && s.signs[0] === `speed-${c.limit}` && Math.hypot(s.x - c.x, s.z - c.z) < 175 && (c.x - s.x) * c.dirX + (c.z - s.z) * c.dirZ > 30)) posted++;
    }
    expect(all).toBeGreaterThan(4);
    expect(posted / all).toBeGreaterThan(0.6);
  });

  it("lays every tile's lettering out on one picture", () => {
    for (const { p } of plans.values()) {
      const items = [
        ...p.gantries.flatMap(g => g.panels.map(panel => ({ kind: "panel" as const, panel, aspect: 2 }))),
        ...p.names.map(n => ({ kind: "plate" as const, ar: n.ar, en: n.en, aspect: 3 })),
        { kind: "note" as const, aspect: 2.1 },
      ];
      for (const l of [layoutPage(items), layoutPage(items, PAGE.phone), layoutPage([...items, ...items, ...items, ...items])]) {
      expect(l.h).toBeLessThanOrEqual(2048);
      for (const [u0, v0, u1, v1] of l.rects) { expect(u0).toBeGreaterThanOrEqual(0); expect(u1).toBeLessThanOrEqual(1); expect(v0).toBeGreaterThanOrEqual(0); expect(v1).toBeLessThanOrEqual(1); }
      // (a clear edge round each: none shows in another's from afar)
      for (let a = 0; a < l.boxes.length; a++) for (let b = a + 1; b < l.boxes.length; b++) {
        const [ax, ay, aw, ah] = l.boxes[a]!, [bx, by, bw, bh] = l.boxes[b]!;
        expect(ax + aw + 8 <= bx || bx + bw + 8 <= ax || ay + ah + 8 <= by || by + bh + 8 <= ay).toBe(true);
      }
      }
    }
  });
});

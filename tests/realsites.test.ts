import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import * as THREE from "three";
import { decodeOverview, decodeTile, TerrainGrid } from "../src/world/real/tiles";
import { decodeBuildings, type BuildingTile } from "../src/world/real/blocks/decode";
import { runBlocks } from "../src/world/real/blocksBuilder";
import { tileOf } from "../src/world/real/geo";
import type { RealIndex, TileRoad } from "../src/world/real/types";
import type { PhysicsLike } from "../src/world/real/physicsStream";
import { allSites, footCentre, footprint, footRadius, keepClear, onFoot, pierOf, sitePoint, polysOverlap, roadsOnFoot, SHAHEED_STRIP, suppression, unpackPolys, type Site } from "../src/world/real/sites";
import { BUILDER_KEYS, builderOf } from "../src/world/real/siteBuilders";
import { RealSites, standsOn, type SiteLamps } from "../src/world/real/RealSites";
import { LAMP, lampPower } from "../src/world/env/lampMap";
import { trimServiceRoads } from "../src/world/real/siteStreets";
import { mapPlaces } from "../src/world/real/realMap";
import { TREE_SPOTS } from "../src/world/env/treeSpots";
import { Kit } from "../src/world/kit/Kit";
import { newLife, shaheedPark, shaheedParkSteps } from "../src/world/kit/lib/places";
import { fieldRects } from "../src/world/real/airfield/near";
import { HANGARS_EAST, HANGARS_NORTH, HANGARS_STEP } from "../src/world/real/sitesAirport";
import { SKY_SPOTS } from "../src/world/env/skySpots";

/**
 * Real-size Kuwait's landmarks and sites (sites.ts, siteBuilders.ts, RealSites.ts), on the real
 * tiles: each where it really is, on land and off the streets; the buildings that stood on its ground
 * left out; built near, let go far, the skyline kept; their physics near; and the map's places to go.
 */
const DIR = "public/assets/real/";
const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex;
const terrain = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin"));
const overview = decodeOverview(readFileSync(DIR + "overview.bin"));
const SITES = allSites(overview.roads, index.borders);
const flags = new Map(index.ground.map(([i, j, f]) => [`${i}_${j}`, f]));

const roadCache = new Map<string, TileRoad[]>(), bldCache = new Map<string, BuildingTile | null>();
const roadsOf = (k: string) => { let r = roadCache.get(k); if (!r) { const f = `${DIR}tiles/${k}.bin`; roadCache.set(k, r = existsSync(f) ? decodeTile(readFileSync(f)).roads : []); } return r; };
const buildingsOf = (k: string) => { if (!bldCache.has(k)) { const f = `${DIR}buildings/${k}.bin`; bldCache.set(k, existsSync(f) ? decodeBuildings(readFileSync(f)) : null); } return bldCache.get(k)!; };
/** the tiles a site's footprint (grown) is on */
const tilesOf = (s: Site, grow = 20) => { const out = new Set<string>(); for (const [x, z] of [...footprint(s, grow), footCentre(s)]) out.add(tileOf(x, z).join("_")); return [...out]; };

// (the signs are drawn on a canvas: any will do here)
beforeAll(() => {
  const ctx: object = new Proxy({}, { get: (_t, k) => (k === "canvas" ? undefined : () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 })), set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) });
});
afterAll(() => vi.unstubAllGlobals());

describe("the sites' table", () => {
  it("names every site once, with a builder, inside Kuwait, at its real height", () => {
    expect(new Set(SITES.map(s => s.id)).size).toBe(SITES.length);
    for (const s of SITES) {
      expect(builderOf(s), s.id).not.toBeNull();
      expect(BUILDER_KEYS).toContain(s.build);
      expect(s.lat, s.id).toBeGreaterThan(28.5); expect(s.lat, s.id).toBeLessThan(30.1);
      expect(s.lon, s.id).toBeGreaterThan(46.5); expect(s.lon, s.id).toBeLessThan(48.6);
      expect(flags.has(tileOf(...footCentre(s)).join("_")), s.id).toBe(true);
    }
    const h = (id: string) => SITES.find(s => s.id === id)!.height;
    // (the real heights, not the small world's six tenths)
    expect(h("hamra")).toBe(413); expect(h("liberation")).toBe(372); expect(h("towers")).toBe(187); expect(h("nbk")).toBe(300);
    expect(SITES.filter(s => s.kind === "tower" && !s.poly).every(s => s.scale > 1.6)).toBe(true);
    // the outskirts and the border posts are there too
    expect(SITES.filter(s => s.build === "camp").length).toBe(12);
    expect(SITES.filter(s => s.build === "oilField").length).toBe(5);
    expect(SITES.filter(s => s.kind === "border").length).toBeGreaterThanOrEqual(2);
  });

  it("puts every site on land and off the streets", () => {
    for (const s of SITES) {
      const [cx, cz] = footCentre(s);
      // (the islands' and the waterfront's own ground reaches the water; their middles are on land)
      // (on the shore, the coarse terrain may have the sea where the real coastline has land: land within a stone's throw, on a coast tile)
      // (the causeway's navigation span stands out in the bay, on the causeway)
      if (s.id === "causeway") continue;
      if (terrain.heightAt(cx, cz) <= 0) {
        expect(flags.get(tileOf(cx, cz).join("_")), s.id).toBe(2);
        expect([0, 1, 2, 3, 4, 5, 6, 7].some(a => terrain.heightAt(cx + Math.sin(a * Math.PI / 4) * 150, cz + Math.cos(a * Math.PI / 4) * 150) > 0), s.id).toBe(true);
      }
      if (s.kind !== "coast" && s.kind !== "island" && s.build !== "green" && s.build !== "kubbar") {
        const wet = footprint(s).filter(([x, z]) => terrain.heightAt(x, z) < 0);
        expect(wet.length, s.id).toBeLessThanOrEqual(2);
      }
      if (s.kind === "border" || s.overlay) continue;
      // (not the service roads: a site's own drives and car parks run in to it)
      const roads = tilesOf(s).flatMap(roadsOf).filter(r => r.cls !== "service");
      expect(roadsOnFoot(s, roads).map(r => r.name ?? r.cls), s.id).toEqual([]);
    }
  });

  it("cuts the service roads back off every site's ground, a dead end of their own at its walls", () => {
    let cut = 0;
    for (const k of new Set(SITES.filter(s => s.kind !== "border").flatMap(s => tilesOf(s)))) {
      const f = `${DIR}tiles/${k}.bin`;
      if (!existsSync(f)) continue;
      const raw = decodeTile(readFileSync(f)), before = raw.roads.length, streets = raw.roads.filter(r => r.cls !== "service").length;
      const t = trimServiceRoads(raw, SITES), ids = new Set(t.nodes.map(n => n.id));
      // (the streets as they were; only the service roads cut)
      expect(t.roads.filter(r => r.cls !== "service").length, k).toBe(streets);
      cut += before - t.roads.length + t.roads.filter(r => !ids.has(r.a) || !ids.has(r.b)).length;
      for (const s of SITES) {
        if (s.kind === "border" || s.overlay || !tilesOf(s).includes(k)) continue;
        const on = roadsOnFoot(s, t.roads.filter(r => r.cls === "service"), -0.5);
        expect(on.map(r => r.way), s.id).toEqual([]);
        // (a round plaza wider than the footprint: no service road on it, and no street either)
        if (s.plaza) for (const r of t.roads) for (const [x, z] of r.pts) expect(Math.hypot(x - s.x, z - s.z) + 0.5, `${s.id}: ${r.cls} ${r.way}`).toBeGreaterThan(s.plaza + (r.cls === "service" ? 0 : r.width / 2));
      }
      // (a cut end is an end of its own: no other piece of the tile has it)
      const ends = new Map<number, number>();
      for (const r of t.roads) for (const id of [r.a, r.b]) if (!ids.has(id)) ends.set(id, (ends.get(id) ?? 0) + 1);
      for (const [id, n] of ends) expect(n, `${k} node ${id}`).toBe(1);
    }
    expect(cut).toBeGreaterThan(5);
  });

  it("puts the border posts across the highways at the border", () => {
    for (const s of SITES.filter(s => s.kind === "border")) {
      const roads = tilesOf(s).flatMap(roadsOf).filter(r => r.cls === "trunk" || r.cls === "motorway");
      expect(roadsOnFoot(s, roads).length, s.id).toBeGreaterThan(0);
    }
  });

  it("gives the ferry a pier at each end, out over the water", () => {
    const piers = SITES.map(pierOf).filter(p => p !== null);
    expect(piers.map(p => p.name).sort()).toEqual(["Failaka", "Ras Salmiya"]);
    for (const p of piers) {
      // (its far end in the sea)
      expect(terrain.heightAt(p.x + p.dir[0] * p.len, p.z + p.dir[1] * p.len), p.name).toBeLessThan(-1);
    }
  });
});

describe("the buildings left out for the sites", () => {
  it("leaves no building on any site's ground, and takes out the ones that were there", () => {
    let removed = 0;
    const byTile = new Map<string, number>();
    for (const k of new Set(SITES.flatMap(s => tilesOf(s)))) {
      const bt = buildingsOf(k);
      if (!bt) continue;
      const [i, j] = k.split("_").map(Number) as [number, number], clear = suppression(SITES, i, j, fieldRects(i, j));
      if (!clear) continue;
      const { kept, removed: n } = keepClear(bt.buildings, unpackPolys(clear));
      removed += n;
      byTile.set(k, n);
      for (const s of SITES) {
        if (s.kind === "border" || !tilesOf(s).includes(k)) continue;
        // (the airport's hangars stand apart, sheds and offices of the map's own between them: each on its own ground)
        const feet = s.id === "hangarsnorth" ? HANGARS_NORTH : s.id === "hangarseast" ? [...HANGARS_EAST, ...HANGARS_STEP] : [footprint(s)];
        // (an overlay leaves the town standing on it: no building of it, but its strip along a street may brush a lot's
        // edge; what it plants and builds there is kept out of the lots by tests/sitesouth.test.ts)
        for (const b of kept) for (const r of s.overlay ? [b.ring] : [b.ring, b.lot]) if (r && r.length >= 3) for (const foot of feet) expect(polysOverlap(r, foot), `${s.id}: building ${b.name ?? b.seed}`).toBe(false);
      }
    }
    // (Al Hamra's and the Liberation Tower's own outlines, the skyline's, the souqs'…)
    expect(removed).toBeGreaterThan(60);
    console.info(`sites: ${removed} buildings left out over ${byTile.size} tiles`);
  });

  it("is honoured by the buildings' worker", () => {
    const hamra = SITES.find(s => s.id === "hamra")!, [i, j] = tileOf(hamra.x, hamra.z), bt = buildingsOf(`${i}_${j}`)!;
    const cells = 8, heights = new Float32Array((cells + 1) ** 2).fill(6);
    const job = { i, j, lod: 2 as const, solidsOnly: false, mobile: false, sink: 1, ground: { i, j, cells, apron: 0, heights, low: null }, roads: null, outlines: true };
    const all = runBlocks(job, bt), cleared = runBlocks({ ...job, clear: suppression(SITES, i, j) }, bt);
    expect(cleared.cleared).toBeGreaterThan(0);
    expect(all.cleared ?? 0).toBe(0);
    // (the outlines sent back, for the mini map, are the buildings kept)
    const rings = (o: Float32Array) => { const out: [number, number][][] = []; for (let k = 0; k < o.length;) { const n = o[k++]!, r: [number, number][] = []; for (let q = 0; q < n; q++, k += 2) r.push([o[k]!, o[k + 1]!]); out.push(r); } return out; };
    expect(rings(all.outlines!).some(r => polysOverlap(r, footprint(hamra)))).toBe(true);
    expect(rings(cleared.outlines!).some(r => polysOverlap(r, footprint(hamra)))).toBe(false);
  });
});

function mockPhysics() {
  const bodies = new Map<number, number>();
  let next = 1;
  const world: PhysicsLike & { bodies: typeof bodies } = {
    bodies, addHeightField: () => next++, addMesh: () => next++,
    addBoxes: b => { const id = next++; bodies.set(id, b.length); return id; },
    remove: ((b: number) => { bodies.delete(b); }) as never,
  };
  return world;
}

describe("the sites, streamed", () => {
  it("builds them near, keeps the skyline, puts their physics in by the player, and lets them go", () => {
    const groups = new Map<string, number>(), lamps: SiteLamps = { addGroup: (k, f) => { groups.set(k, f.length / 3); }, removeGroup: k => { groups.delete(k); } };
    const hang = new Set<object>(), people = { add: (_r: never[], h?: object[]) => h?.forEach(o => hang.add(o)), remove: (_r: never[], h?: object[]) => h?.forEach(o => hang.delete(o)) };
    const physics = mockPhysics(), scene = new THREE.Scene();
    const world = { heightAt: (x: number, z: number) => terrain.heightAt(x, z), coastAt: (x: number, z: number) => (terrain.heightAt(x, z) > 0 ? 150 : -150), groundDetail: () => 2 as const };
    const rs = new RealSites({ scene, world, physics, lamps, people, near: 900, mid: 2400, budget: 1 }, SITES);
    const run = (x: number, z: number, n: number) => { for (let k = 0; k < n; k++) rs.update({ x, z }, [{ x, z }], new THREE.Vector3(x, 2, z)); };
    // in the old town, by Souq Al-Mubarakiya
    const [x, z] = footCentre(SITES.find(s => s.id === "souq")!);
    // (Seif Palace is six sites of many parts now: up to 300 frames till all the old town's there on a slow machine)
    run(x + 80, z, 320);
    const built = () => [...rs.built.keys()];
    // the whole skyline, from anywhere; the old town's landmarks within reach; nothing far
    for (const id of ["towers", "hamra", "liberation", "nbk", "arraya", "assima", "kipco", "crystal", "cbk", "kia", "tijaria", "alshaya", "awadi", "jon", "panasonic", "souq", "sadu", "museum", "seif", "mosque", "assembly"]) expect(built(), id).toContain(id);
    for (const id of ["redfort", "kubbar", "failaka-village", "camp1", "field-burgan", "jaber", "green"]) expect(built()).not.toContain(id);
    expect(rs.stats.triangles).toBeGreaterThan(50000);
    // physics only for what's by the player (the souq), not the far towers
    expect(rs.built.get("souq")!.body).not.toBeNull();
    expect(rs.built.get("hamra")!.body).toBeNull();
    expect(rs.built.get("towers")!.body).toBeNull();
    // sky lights for the towers' beacons, lamps for the night
    expect(SKY_SPOTS.list.filter(p => p.owner === rs.built.get("hamra")!.group).length).toBeGreaterThan(0);
    expect(groups.size).toBeGreaterThan(0);
    expect(hang.size).toBeGreaterThan(0);
    // (the big ones built a part a frame; the rest at once, their meshes joined in the frames after if there's no time left)
    expect(rs.built.get("souq")!.parts).toBeGreaterThan(3);
    expect(rs.built.get("mosque")!.parts).toBeLessThanOrEqual(2);
    // (the skyline's up before the palace's many parts are begun, nearer though they are)
    const order = [...rs.built.keys()], late = (id: string) => order.indexOf(id);
    for (const id of ["towers", "hamra", "liberation", "nbk"]) expect(late(id), id).toBeLessThan(Math.min(...order.filter(q => q.startsWith("seif-")).map(late)));
    // the Red Fort, in Jahra: the old town's lesser sites go, with their physics, lamps, trees and people
    const gone = ["souq", "sadu", "museum", "mosque"].map(id => rs.built.get(id)!.group);
    const [fx, fz] = footCentre(SITES.find(s => s.id === "redfort")!);
    run(fx, fz + 200, 120);
    expect(built()).toContain("redfort");
    for (const id of ["souq", "sadu", "museum", "mosque", "seif"]) expect(built()).not.toContain(id);
    expect(built()).toContain("hamra");
    expect(TREE_SPOTS.list.some(t => gone.includes(t.owner as THREE.Group))).toBe(false);
    expect(groups.has("site souq")).toBe(false);
    expect(rs.built.get("redfort")!.body).not.toBeNull();
    expect(physics.bodies.size).toBe([...rs.built.values()].filter(b => b.body).length);
    expect(rs.stats.disposals).toBeGreaterThanOrEqual(5);
    // all gone at the end
    rs.disposeAll();
    expect(physics.bodies.size).toBe(0);
    expect(groups.size).toBe(0);
    expect(hang.size).toBe(0);
    expect(SKY_SPOTS.list.length).toBe(0);
  }, 60000);

  it("builds every site within its frame budget, its solids on its ground", () => {
    const world = { heightAt: (x: number, z: number) => terrain.heightAt(x, z), coastAt: (x: number, z: number) => (terrain.heightAt(x, z) > 0 ? 150 : -150), groundDetail: () => 2 as const };
    // (their lamps: each group's heights over what the site says they stand on, and over the ground)
    const lit = new Map<string, { x: number; z: number; h: number; over: number; mast: boolean; deck: boolean }[]>();
    const lamps: SiteLamps = {
      addGroup: (k, f, ground, kind) => { const l: { x: number; z: number; h: number; over: number; mast: boolean; deck: boolean }[] = []; for (let q = 0; q + 2 < f.length; q += 3) l.push({ x: f[q]!, z: f[q + 2]!, h: f[q + 1]! - ground!(f[q]!, f[q + 2]!, f[q + 1]!), over: f[q + 1]! - terrain.heightAt(f[q]!, f[q + 2]!), mast: kind === "mast", deck: kind === "deck" }); lit.set(k, l); },
      removeGroup: k => { lit.delete(k); },
    };
    const rs = new RealSites({ scene: new THREE.Scene(), world, physics: null, lamps, near: 1e9, mid: 1e9 }, SITES);
    const costs: string[] = [];
    for (const s of SITES) {
      rs.build(s);
      const b = rs.built.get(s.id)!;
      expect(b, s.id).toBeDefined();
      expect(b.triangles, s.id).toBeGreaterThan(50);
      // (every shape whole: one broken corner and three.js can't tell where the piece is)
      b.group.traverse(o => { const g = (o as THREE.Mesh).geometry; if (g) for (const [n, a] of Object.entries(g.attributes)) expect(a.array.findIndex(v => !Number.isFinite(v)), `${s.id}'s ${n}`).toBe(-1); });
      costs.push(`${s.id} ${Math.round(b.triangles / 1000)}k ${b.draws}d ${b.ms.toFixed(0)}ms`);
      // (its solids on or by its footprint: the camps' quads, the oil fields' wells and the piers reach further)
      // (the camps' quads, the oil fields' wells and the piers reach further; the waterfront's jetties and marinas out over the water)
      const out = s.reach ?? (s.build === "oilField" || s.build === "ezba" || s.build === "camp" || s.pier || s.build === "kubbar" ? 600 : s.kind === "coast" || s.build === "sharq" || s.build === "fishmarket" || s.build === "science" ? 160 : 60);
      const off = b.solids.filter(o => !onFoot(s, o.x, o.z, out));
      expect(off.length, `${s.id}: ${off.length} solids off its ground, e.g. ${off[0]?.x.toFixed(0)},${off[0]?.z.toFixed(0)}`).toBe(0);
    }
    console.info(costs.join(" · "));
    const tris = [...rs.built.values()].reduce((a, b) => a + b.triangles, 0);
    console.info(`sites: ${SITES.length} built, ${Math.round(tris / 1000)}k triangles in all`);
    // their lamps: each as high as it is over what it stands on (a deck, a terrace, a pier), not over the ground or the seabed
    // far under that; so none lights what's under it more than a street lamp does its road, or half as much again on a deck that has no other light
    const street = LAMP.power / 7.6 ** LAMP.decay, under = (h: number, kind: "post" | "mast" | "deck") => lampPower(Math.max(1.5, h), kind) / Math.max(1.5, h) ** LAMP.decay / street;
    const posts = [...lit].filter(([k]) => !k.endsWith(" floods")).flatMap(([k, l]) => l.map(p => ({ k, ...p }))), masts = [...lit].filter(([k]) => k.endsWith(" floods")).flatMap(([, l]) => l);
    expect(posts.length).toBeGreaterThan(1000);
    for (const p of posts) {
      expect(p.mast, p.k).toBe(false);
      expect(p.h, `${p.k} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBeLessThan(9.5);
      expect(under(p.h, p.deck ? "deck" : "post"), `${p.k} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBeLessThan(p.deck ? 1.6 : 1.05);
      // (up on a deck, whatever its height: as brightly as a street, near enough. By the law of a gate's lamp they were nearly dark.)
      if (p.deck) expect(p.over - p.h, `${p.k} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBeGreaterThan(1.2);
      if (p.deck) expect(under(p.h, "deck")).toBeGreaterThan(0.85);
    }
    // (there are such lamps: on Al Kout's terrace, its bridge, the ferry piers; the terrace's is 15 m over the ground, under 4 over its floor)
    expect(posts.filter(p => p.over - p.h > 3).length).toBeGreaterThan(20);
    const terrace = posts.filter(p => p.k === "site kout decks").sort((a, b) => b.over - a.over)[0]!;
    expect(terrace.over).toBeGreaterThan(14);
    expect(terrace.h).toBeLessThan(4);
    expect(posts.filter(p => p.deck).length).toBeGreaterThan(40);
    // the stadiums' floodlights are told apart: on masts, their light made for the ground far under them
    expect(masts.length).toBeGreaterThan(50);
    for (const p of masts) expect(p.mast).toBe(true);
    expect(masts.filter(p => p.h > 30).length).toBeGreaterThan(20);
    for (const p of masts.filter(q => q.h > 15)) { expect(under(p.h, "mast")).toBeGreaterThan(0.8); expect(under(p.h, "mast")).toBeLessThan(1.05); }
    rs.disposeAll();
    expect(lit.size).toBe(0);
  }, 120000);
});

describe("what a site's lamp stands on", () => {
  it("is the highest floor under it: not its own post or the shade it hangs from, not a roof beside it, the ground where there's none", () => {
    const solid = (x: number, z: number, w: number, d: number, y0: number, y1: number, yaw = 0) => ({ x, z, w, d, y0, y1, yaw });
    const on = standsOn([
      solid(0, 0, 40, 10, 0, 12.8),               // a terrace
      solid(0, 0, 0.3, 0.3, 12.8, 15.4),          // the lamp's post on it
      solid(0, 0, 3, 3, 15.2, 15.5),              // the shade over the bulb
      solid(100, 0, 30, 4, 2, 6, Math.PI / 4),    // a pier, turned
      solid(200, 0, 20, 20, 0, 30),               // a tower
    ], () => 1);
    expect(on(0, 0, 15.8)).toBe(12.8);
    expect(on(19, 4, 15.8)).toBe(12.8);
    expect(on(21, 0, 15.8)).toBe(1);
    // (along the pier's turned length, and off its side)
    expect(on(108, -8, 9)).toBe(6);
    expect(on(108, 8, 9)).toBe(1);
    // (a lamp on the tower's wall, half way up: the roof over it isn't its floor)
    expect(on(200, 9.9, 15)).toBe(1);
    expect(on(200, 0, 33)).toBe(30);
  });
});

describe("a site built a part a frame", () => {
  it("comes out just as it would all at once", () => {
    const drawn = (k: Kit) => { const g = k.build(), out: number[][] = []; g.traverse(o => { if (o instanceof THREE.Mesh) out.push(Array.from(o.geometry.getAttribute("position").array as Float32Array)); }); return { out, tris: k.triangles }; };
    const a = new Kit("at once");
    a.place(0, 0.12, 0, 0, () => shaheedPark(a, SHAHEED_STRIP, newLife(), 965));
    const b = new Kit("a part at a time");
    const steps = b.steps(0, 0.12, 0, 0, shaheedParkSteps(b, SHAHEED_STRIP, newLife(), 965));
    let n = 0;
    while (!steps.next().done) n++;
    expect(n).toBeGreaterThan(5);
    const da = drawn(a), db = drawn(b);
    expect(db.tris).toBe(da.tris);
    expect(db.out.length).toBe(da.out.length);
    for (let i = 0; i < da.out.length; i++) expect(db.out[i]).toEqual(da.out[i]);
  });
});

describe("the map's places to go", () => {
  it("puts each landmark's arrival on land, beside it, off its own ground", () => {
    const places = mapPlaces(SITES, (x, z) => terrain.heightAt(x, z));
    expect(places.length).toBeGreaterThan(40);
    for (const p of places) {
      // (right by the water the coarse terrain may have the sea where the real shore has land, as above: tests/sitenature.test.ts looks at the real ground there)
      if (terrain.heightAt(p.x, p.z) <= 0) {
        expect(flags.get(tileOf(p.x, p.z).join("_")), p.name).toBe(2);
        expect([0, 1, 2, 3, 4, 5, 6, 7].some(a => terrain.heightAt(p.x + Math.sin(a * Math.PI / 4) * 60, p.z + Math.cos(a * Math.PI / 4) * 60) > 0), p.name).toBe(true);
      }
      expect(flags.has(tileOf(p.x, p.z).join("_")), p.name).toBe(true);
      if (!p.site) continue;
      expect(Math.hypot(p.x - footCentre(p.site)[0], p.z - footCentre(p.site)[1]), p.name).toBeLessThan(footRadius(p.site) + 150);
    }
  });
});

describe("the further landmarks (sitesExtra.ts)", () => {
  const W = (lat: number, lon: number): [number, number] => [(lon - 47.9758) * 97078.75140714366, -(lat - 29.3727) * 110600];
  it("stand where the real ones are", () => {
    // (each OSM node or outline's middle, as sitesExtra.ts's notes give them: within a few metres of its footprint, or on it)
    const REAL: [string, number, number][] = [
      ["amricani", 29.36791, 47.96234], ["maritime", 29.38556, 47.98264], ["moma", 29.384505, 47.983423], ["dickson", 29.383729, 47.978201],
      ["mirror", 29.34713, 48.00978], ["othman", 29.34063, 48.01362], ["zoo", 29.30037, 47.96109], ["fountain", 29.36187, 47.9587],
      ["ksc", 29.342748, 47.952219], ["yacht", 29.34258, 48.05072], ["mutla", 29.41677, 47.68807], ["messila", 29.26602, 48.08958],
      ["souq", 29.374516, 47.973475], ["shaab", 29.34306, 48.04966], ["green", 29.36494, 48.02759],
    ];
    for (const [id, lat, lon] of REAL) {
      const s = SITES.find(q => q.id === id)!;
      expect(s, id).toBeDefined();
      const [x, z] = W(lat, lon);
      expect(onFoot(s, x, z, 5), id).toBe(true);
    }
    // the Sea City's canals: drawn over the ground, the town left standing round them (none of its buildings cleared)
    const sea = SITES.find(q => q.id === "seacity")!;
    expect(sea.overlay).toBe(true);
    const [si, sj] = tileOf(...footCentre(sea));
    expect(unpackPolys(suppression([sea], si, sj) ?? new Float32Array([0])).length).toBe(0);
  });

  it("stand on their ground: built on the terrain, nothing under it", () => {
    const world = { heightAt: (x: number, z: number) => terrain.heightAt(x, z), coastAt: (x: number, z: number) => (terrain.heightAt(x, z) > 0 ? 150 : -150), groundDetail: () => 2 as const };
    const IDS = ["amricani", "maritime", "moma", "dickson", "mirror", "othman", "souq-kuwait", "souq-maseel", "souq-watiya", "zoo", "fountain", "ksc", "yacht", "sabah-reserve", "mutla", "messila", "souq", "museum", "green"];
    const list = SITES.filter(s => IDS.includes(s.id));
    expect(list.length).toBe(IDS.length);
    const rs = new RealSites({ scene: new THREE.Scene(), world, physics: null, lamps: null, near: 1e9, mid: 1e9 }, list);
    for (const s of list) {
      rs.build(s);
      const b = rs.built.get(s.id)!;
      // (it stands on the ground: a good share of its solids start within a metre of it, over land; the rest are
      // decks, walkways and roofs over those)
      const dry = b.solids.filter(o => terrain.heightAt(o.x, o.z) > 0.3);
      const onGround = dry.filter(o => Math.abs(o.y0 - terrain.heightAt(o.x, o.z)) < 1.2 || (o.y0 < terrain.heightAt(o.x, o.z) && o.y1 > terrain.heightAt(o.x, o.z)));
      // (a club on the water's edge may stand where the coarse terrain here has the sea)
      if (!dry.length && s.kind === "coast") continue;
      expect(dry.length, s.id).toBeGreaterThan(0);
      expect(onGround.length / dry.length, s.id).toBeGreaterThan(0.3);
      // (and none buried: every one reaches up out of the ground; those topping out about the sea's height are
      // jetties and stages out in water the coarse terrain here has as land)
      const buried = dry.filter(o => o.y1 < terrain.heightAt(o.x, o.z) - 0.5 && o.y1 > 1.5);
      expect(buried.length, `${s.id}: ${buried.length} solids under the ground, e.g. ${buried.slice(0, 3).map(o => `${o.x.toFixed(0)},${o.z.toFixed(0)} ${o.y1.toFixed(1)}/${terrain.heightAt(o.x, o.z).toFixed(1)}`).join(" ")}`).toBe(0);
    }
    rs.disposeAll();
  }, 60000);
});

describe("the causeway's navigation span (causeway.ts)", () => {
  it("stands on the pylon, its frame along the causeway, the street deck lifted to it over the channel", async () => {
    const { deckAt, spanFrame, clearOfChannel, SPAN } = await import("../src/world/real/causeway");
    const s = SITES.find(q => q.id === "causeway")!;
    expect(s).toBeDefined();
    // (the site's u is the span's s: along the causeway from the pylon)
    for (const u of [-80, 0, 90, 177]) {
      const [x, z] = sitePoint(s, u, 0), [ss, t] = spanFrame(x, z);
      expect(Math.abs(ss - u)).toBeLessThan(0.5);
      expect(Math.abs(t)).toBeLessThan(0.5);
    }
    // the two carriageways in the street tiles: either side of the pylon, their road at deckAt (the crest 30 m over the channel)
    let n = 0, top = 0;
    for (const k of ["-2_-7", "-2_-8", "-1_-7", "-1_-8"]) for (const r of roadsOf(k)) {
      if (r.way !== 687403816 && r.way !== 687403818) continue;
      r.pts.forEach(([x, z], i) => {
        const [ss, t] = spanFrame(x, z);
        if (Math.abs(ss) > 600) return;
        expect(Math.abs(t)).toBeGreaterThan(6);
        expect(Math.abs(t)).toBeLessThan(15);
        expect(Math.abs(r.ys[i]! - deckAt(ss))).toBeLessThan(0.1);
        if (ss > -40 && ss < SPAN.main + 40) top = Math.max(top, r.ys[i]!);
        n++;
      });
    }
    expect(n).toBeGreaterThan(20);
    expect(top).toBeGreaterThan(29);
    // no street pier in the channel; they're back beyond it
    const [cx, cz] = sitePoint(s, 90, 10);
    expect(clearOfChannel(cx, cz)).toBe(false);
    expect(clearOfChannel(...sitePoint(s, -120, 10))).toBe(true);
    // it builds: a sail of a few thousand triangles, its tip near 150 m over the sea
    const solids: { y1: number }[] = [];
    const k2 = new Kit("causeway", b => solids.push(b));
    k2.place(0, 0.6, 0, 0, () => { builderOf(s)!(k2, { site: s, life: newLife(), sea: -0.6, ground: () => -0.6, coast: () => -500, onRoad: () => false }); });
    k2.build();
    const tris = k2.triangles;
    expect(tris).toBeGreaterThan(500);
    expect(tris).toBeLessThan(12000);
    expect(Math.max(...solids.map(b => b.y1))).toBeGreaterThan(40);
  });
});

describe("Al Shaheed Park (siteShaheed.ts)", () => {
  it("lays out both phases on their own ground: lawns, paths, lamps, trees, in a budget", () => {
    // (phase 1 at the museums' end by Dasman; phase 3, Al Soor Gardens, by the Shamiya Gate)
    const at = (lat: number, lon: number): [number, number] => [(lon - 47.9758) * 97078.75140714366, -(lat - 29.3727) * 110600];
    for (const [id, lat, lon, maxTris] of [["shaheed1", 29.3704, 47.9940, 65000], ["shaheed", 29.3608, 47.9805, 60000]] as const) {
      const s = SITES.find(q => q.id === id)!;
      expect(s, id).toBeDefined();
      const [cx, cz] = footCentre(s), [x, z] = at(lat, lon);
      expect(Math.hypot(cx - x, cz - z), id).toBeLessThan(200);
      const life = newLife(), k = new Kit(id, () => {});
      // (a generator: run it to the end)
      const steps = k.steps(0, 0, 0, 0, (function* () { const p = builderOf(s)!(k, { site: s, life, sea: -5, ground: () => 0, coast: () => 500, onRoad: () => false }); if (p) yield* p; })());
      let n = 0;
      while (!steps.next().done) n++;
      k.build();
      expect(n, id).toBeGreaterThan(20);
      expect(k.triangles, id).toBeGreaterThan(20000);
      expect(k.triangles, id).toBeLessThan(maxTris);
      expect(life.lamps.length, id).toBeGreaterThan(60);
      expect(life.hangouts.length, id).toBeGreaterThan(20);
    }
  });
});

describe("Salmiya's museums on their real plans (siteSalmiya.ts)", () => {
  it("builds the Scientific Center and the Abdullah Al Salem Cultural Centre whole, in a budget", () => {
    for (const [id, lat, lon] of [["science", 29.3497, 48.0896], ["ascc", 29.3436, 48.0406]] as const) {
      const s = SITES.find(q => q.id === id)!;
      const [cx, cz] = footCentre(s), x = (lon - 47.9758) * 97078.75140714366, z = -(lat - 29.3727) * 110600;
      expect(Math.hypot(cx - x, cz - z), id).toBeLessThan(120);
      const life = newLife(), solids: { y1: number }[] = [], k = new Kit(id, b => solids.push(b));
      const steps = k.steps(0, 0, 0, 0, (function* () { const p = builderOf(s)!(k, { site: s, life, sea: -2, ground: () => 0, coast: () => 500, onRoad: () => false }); if (p) yield* p; })());
      while (!steps.next().done);
      k.build();
      expect(k.triangles, id).toBeGreaterThan(4000);
      expect(k.triangles, id).toBeLessThan(45000);
      expect(Math.max(...solids.map(b => b.y1)), id).toBeGreaterThan(14);
      expect(life.hangouts.length, id).toBeGreaterThan(4);
    }
  });
});

import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { Kit, type KitSolid } from "../src/world/kit/Kit";
import * as H from "../src/world/kit/lib/heritage";
import { isleCoast, isleHeight, shoreAt } from "../src/world/kuwait/isles";
import { byShore, CITY_MARKS, KUBBAR, PLACES, real } from "../src/world/kuwait/heritage";
import { Country, type CountrySite } from "../src/world/kuwait/country/Country";
import { CAMPS, FIELDS, PENS } from "../src/world/kuwait/Outskirts";
import type { Plan } from "../src/world/kuwait/country/plan";
import { onSite, settleLandmarks } from "../src/world/kuwait/landmarkSites";
import { RoadGrid } from "../src/world/traffic/roadnet";
import type { Road } from "../src/world/traffic/roads";
import type { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";

// (the signs are drawn on a canvas: any will do here)
beforeAll(() => {
  const ctx: object = new Proxy({}, { get: (_t, k) => (k === "canvas" ? undefined : () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 })), set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) });
});
afterAll(() => vi.unstubAllGlobals());

/** the solids a piece built at the origin makes, and what it wrote down */
function built(build: (k: Kit, out: H.Sink) => void) {
  const solids: KitSolid[] = [], out: H.Sink = { hangouts: [], lamps: [] };
  const k = new Kit("test", s => solids.push(s));
  k.place(0, 0, 0, 0, () => build(k, out));
  return { solids, out };
}
/** how far a solid reaches along x and z either way from its middle */
const reach = (s: KitSolid): [number, number] => {
  const c = Math.abs(Math.cos(s.yaw)), n = Math.abs(Math.sin(s.yaw));
  return [c * s.w / 2 + n * s.d / 2, n * s.w / 2 + c * s.d / 2];
};

describe("heritage: each piece keeps to its lot", () => {
  // name, lot w × d, the piece, and how far it may reach past its lot on the sea side (+z, or −z)
  const pieces: [string, number, number, (k: Kit, o: H.Sink) => void, number, number][] = [
    ["Red Fort", 72, 92, (k, o) => H.redFort(k, o), 0, 0],
    ["Sadu House", 22, 20, (k, o) => H.saduHouse(k, 22, 20, o), 0, 0],
    ["National Museum", 72, 58, (k, o) => H.nationalMuseum(k, 72, 58, o), 0, 0],
    ["fish market", 44, 22, (k, o) => H.fishMarket(k, 44, 22, 30, -1.2, 1, o), 30 + 8, 0],
    ["karak stall", 7, 9, (k, o) => H.karakStall(k, 1, o), 0, 0],
    ["Tareq Rajab", 36, 44, (k, o) => H.tareqRajab(k, 36, 44, 1, o), 0, 0],
    ["Qurain museum", 34, 30, (k, o) => H.qurainMuseum(k, 34, 30, 1, o), 0, 0],
    ["sea club", 58, 36, (k, o) => H.seaClub(k, 58, 36, { ar: "", en: "Club" }, 1, o), 0, 6],
    ["Al Kout", 140, 72, (k, o) => H.alKout(k, 140, 72, 1, o), 0, 0],
    ["Khiran canals", 150, 120, (k, o) => H.khiranCanals(k, 150, 120, 1, o), 0, 0],
    ["company house", 24, 30, k => H.companyHouse(k, 24, 30, 1), 0, 0],
    ["oil exhibition", 84, 64, (k, o) => H.oilExhibition(k, 84, 64, o), 0, 0],
    ["Jahra reserve", 150, 110, (k, o) => H.jahraReserve(k, 150, 110, 1, o), 0, 0],
    ["Boulevard Park", 180, 130, (k, o) => H.boulevardPark(k, 180, 130, 1, o), 0, 0],
    ["Murouj", 120, 80, (k, o) => H.murouj(k, 120, 80, 1, o), 0, 0],
    ["golf", 200, 120, (k, o) => H.golf(k, 200, 120, 1, o), 0, 0],
  ];
  for (const [name, w, d, build, seaFront, seaBack] of pieces) it(name, () => {
    const { solids, out } = built(build);
    expect(solids.length, "something solid").toBeGreaterThan(0);
    for (const s of solids) {
      const [rx, rz] = reach(s);
      expect(Math.abs(s.x) + rx, `${name}: solid at ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`).toBeLessThanOrEqual(w / 2 + 0.6);
      expect(s.z + rz, `${name}: solid at ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`).toBeLessThanOrEqual(d / 2 + 0.6 + seaFront);
      expect(s.z - rz, `${name}: solid at ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`).toBeGreaterThanOrEqual(-d / 2 - 0.6 - seaBack);
    }
    for (const h of out.hangouts) {
      expect(Number.isFinite(h.x + h.y + h.z + h.heading + h.r)).toBe(true);
      expect(Math.abs(h.x), `${name}: ${h.kind}`).toBeLessThanOrEqual(w / 2 + 2.5 + seaFront);
      expect(Math.abs(h.z), `${name}: ${h.kind}`).toBeLessThanOrEqual(d / 2 + 2.5 + Math.max(seaFront, seaBack));
    }
    for (const l of out.lamps) expect(l.every(Number.isFinite)).toBe(true);
  });

  it("the places people gather are written down where they go out", () => {
    for (const [name, build] of [["Murouj", (k: Kit, o: H.Sink) => H.murouj(k, 120, 80, 1, o)], ["Boulevard Park", (k: Kit, o: H.Sink) => H.boulevardPark(k, 180, 130, 1, o)], ["karak", (k: Kit, o: H.Sink) => H.karakStall(k, 1, o)], ["Al Kout", (k: Kit, o: H.Sink) => H.alKout(k, 140, 72, 1, o)]] as const) {
      const { out } = built(build);
      expect(out.hangouts.some(h => h.kind === "sit"), `${name} has seats`).toBe(true);
    }
  });
});

describe("heritage: Kubbar", () => {
  const sea = -1;
  it("stands low over the sea, on a shallow shelf that falls away", () => {
    expect(isleHeight(KUBBAR, KUBBAR.x, KUBBAR.z, sea)).toBeCloseTo(sea + KUBBAR.top);
    const a = 0.7, r = shoreAt(KUBBAR, a);
    const at = (d: number) => isleHeight(KUBBAR, KUBBAR.x + Math.sin(a) * d, KUBBAR.z + Math.cos(a) * d, sea);
    expect(at(r * 0.5)).toBeGreaterThan(sea);
    expect(at(r + 5)).toBeLessThan(sea);
    expect(at(r + 5)).toBeGreaterThan(sea - 1);
    expect(at(KUBBAR.shelf - 1)).toBeGreaterThan(sea - KUBBAR.deep - 0.01);
    expect(at(KUBBAR.shelf + 1)).toBe(-Infinity);
    expect(isleCoast(KUBBAR, KUBBAR.x, KUBBAR.z)).toBeGreaterThan(0);
    expect(isleCoast(KUBBAR, KUBBAR.x + r + 10, KUBBAR.z)).toBeLessThan(0);
  });
  it("is about the real island's size (375 m across in life, the country 40 times smaller, laid 10 times larger)", () => {
    expect(KUBBAR.r * 2).toBeGreaterThan(375 / 4 * 0.85);
    expect(KUBBAR.r * 2).toBeLessThan(375 / 4 * 1.2);
  });
});

// ---- against the real survey ---------------------------------------------------------------------

/** the country's survey (public/assets/maps/kuwait.*): the distance to the coast, as the world has it */
function survey() {
  const info = JSON.parse(readFileSync("public/assets/maps/kuwait.json", "utf8")) as { n: number; x0: number; z0: number; cell: number };
  const raw = new Int16Array(readFileSync("public/assets/maps/kuwait.bin").buffer.slice(0));
  const N = info.n;
  return (x: number, z: number) => {
    const sx = 451.489 + (x - 15000) / 10, sz = -434.6 + z / 10;
    const i = Math.round((sx - info.x0) / info.cell), j = Math.round((sz - info.z0) / info.cell);
    if (i < 0 || j < 0 || i >= N || j >= N) return -5000;
    return raw[N * N + j * N + i]! / 2 * 10;
  };
}

describe("heritage: where the country's sites really are", () => {
  const coast = survey();
  it("puts the inland ones on land and the waterfront ones by the sea", () => {
    for (const n of ["redFort", "qurain", "murouj", "golf", "boulevard", "exhibition"] as const) expect(coast(...real(n)), n).toBeGreaterThan(100);
    for (const n of ["kout", "fishFahaheel", "rasAlArd", "reserve", "khiran"] as const) expect(Math.abs(coast(...real(n))), n).toBeLessThan(400);
    // (Kubbar: out at sea in the survey, too small for its grid)
    expect(coast(KUBBAR.x, KUBBAR.z)).toBeLessThan(-2000);
  });
  it("keeps clear of the desert camps, pens and oil fields", () => {
    for (const n of Object.keys(PLACES) as (keyof typeof PLACES)[]) {
      const [x, z] = real(n);
      for (const [cx, cz, r] of [...CAMPS, ...PENS]) expect(Math.hypot(x - cx!, z - cz!), `${n} by a camp`).toBeGreaterThan(r! + 160);
      for (const f of FIELDS) expect(Math.hypot(x - f.at[0], z - f.at[1]), `${n} in ${f.name}`).toBeGreaterThan(400);
    }
  });
  it("finds the shore along a coast, facing the sea", () => {
    // a straight coast: land to the south (−z), sea north of z = 0
    const flat = { coastAt: (_x: number, z: number) => -z };
    const lots = [...byShore(flat, 30, -200, 40, 9)].slice(0, 5);
    expect(lots.length).toBe(5);
    for (const l of lots) {
      expect(l.z).toBeCloseTo(-(9 + 20), 0);
      // (its +z towards the sea)
      expect(Math.cos(l.yaw!)).toBeCloseTo(1, 1);
    }
    const back = [...byShore(flat, 0, -200, 40, 9, true)][0]!;
    expect(Math.cos(back.yaw!)).toBeCloseTo(-1, 1);
  });
  it("names each place that's real", () => {
    for (const [, [lat, lon]] of Object.entries(PLACES)) { expect(lat).toBeGreaterThan(28.5); expect(lat).toBeLessThan(30.1); expect(lon).toBeGreaterThan(46.5); expect(lon).toBeLessThan(48.6); }
  });
});

describe("heritage: the country puts its sites down off the roads, apart, facing a road", () => {
  // a straight road along x at z = 0, land everywhere south of z = 400 (the sea north of it)
  const way = { id: "test", en: "Test Road", ar: "", kind: "main" as const, half: 6, median: false, lanes: 1, speed: 10, pts: [[-600, 0], [600, 0]] as [number, number][], a: "open" as const, b: "open" as const };
  const plan: Plan = { ways: [way], junctions: [], towns: [], uturns: [], borders: [], airport: null, bridge: null };
  const world = { addBoxes: () => null } as unknown as PhysicsWorld;
  const sites: CountrySite[] = [
    { name: "a", w: 60, d: 40, at: () => [{ x: 0, z: 0, yaw: null }, { x: 0, z: 60, yaw: null }, { x: 0, z: -60, yaw: null }], spot: { name: "A", lx: 0, lz: 28, turn: Math.PI }, build: k => k.solid(0, 0, 60, 40, 0, 3) },
    { name: "b", w: 60, d: 40, at: () => [{ x: 10, z: 60, yaw: null }, { x: 10, z: -60, yaw: null }, { x: 0, z: -120, yaw: null }], build: k => k.solid(0, 0, 60, 40, 0, 3) },
  ];
  const c = new Country(new THREE.Scene(), plan, () => 0, (_x, z, m) => z < 400 - m, world, true, sites);
  it("puts each where it's free", () => {
    expect(c.sites.map(s => s.name)).toEqual(["a", "b"]);
    const grid = new RoadGrid(c.roads);
    for (const s of c.kept) expect(grid.on(s.x, s.z, 0) < 0 && grid.on(s.x, s.z + Math.sign(s.z) * -s.d / 2, 0) < 0).toBe(true);
    const [a, b] = c.sites;
    expect(a!.z).toBeCloseTo(60);
    expect(b!.z).toBeCloseTo(-60);
  });
  it("turns each to face the road, and marks its spot between it and the road", () => {
    const [a, b] = c.sites;
    expect(Math.cos(a!.yaw)).toBeCloseTo(-1);
    expect(Math.cos(b!.yaw)).toBeCloseTo(1);
    const s = c.spots.find(q => q.name === "A")!;
    expect(s.z).toBeCloseTo(60 - 28);
    expect(Math.cos(s.heading)).toBeCloseTo(1);
    expect(c.onSite(0, 60)).toBe(true);
    expect(c.onSite(0, 200)).toBe(false);
  });
});

// ---- the old town's heritage marks -----------------------------------------------------------------

describe("heritage: the old town's museum, Sadu House and fish market", () => {
  const data = JSON.parse(readFileSync("public/assets/maps/city.json", "utf8")) as { landmarks: Record<string, [number, number]>; roads: { p: number[]; w: number; o?: number }[] };
  const info = JSON.parse(readFileSync("public/assets/maps/city-ground.json", "utf8")) as { n: number; x0: number; z0: number; cell: number };
  const raw = new Int16Array(readFileSync("public/assets/maps/city-ground.bin").buffer.slice(0)), N = info.n;
  const coastAt = (x: number, z: number) => {
    const i = Math.round((x - info.x0) / info.cell), j = Math.round((z - info.z0) / info.cell);
    return i < 0 || j < 0 || i >= N || j >= N ? -999 : raw[N * N + j * N + i]! / 2;
  };
  const roads: Road[] = data.roads.map(r => { const pts: [number, number][] = []; for (let i = 0; i + 1 < r.p.length; i += 2) pts.push([r.p[i]!, r.p[i + 1]!]); return { pts, width: r.w, lanes: 1, oneWay: !!r.o, kind: "street" as const, speed: 7 }; }).filter(r => r.pts.length > 1);
  const sites = settleLandmarks({ ...data.landmarks, ...CITY_MARKS }, roads, coastAt);
  it("settles each one near where it really is, on land, off the streets and clear of the others", () => {
    const grid = new RoadGrid(roads);
    for (const name of Object.keys(CITY_MARKS)) {
      const s = sites[name]!;
      expect(s, name).toBeTruthy();
      expect(Math.hypot(s.x - CITY_MARKS[name]![0], s.z - CITY_MARKS[name]![1]), name).toBeLessThan(80);
      const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) {
        const x = s.cx + u! * s.fw / 2 * 0.9 * c + v! * s.fd / 2 * 0.9 * n, z = s.cz - u! * s.fw / 2 * 0.9 * n + v! * s.fd / 2 * 0.9 * c;
        expect(grid.on(x, z, 0), `${name} on a street`).toBeLessThan(0);
        expect(coastAt(x, z), `${name} at sea`).toBeGreaterThan(0);
      }
      for (const [other, o] of Object.entries(sites)) if (other !== name) {
        expect(onSite(o, s.cx, s.cz, 0, 0), `${name} on ${other}`).toBe(false);
        expect(onSite(s, o.cx, o.cz, 0, 0), `${other} on ${name}`).toBe(false);
      }
    }
  });
  it("turns the fish market's front to the sea", () => {
    const s = sites.fishmarket!, fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
    expect(coastAt(s.cx + fx * (s.fd / 2 + 20), s.cz + fz * (s.fd / 2 + 20))).toBeLessThan(coastAt(s.cx - fx * (s.fd / 2 + 20), s.cz - fz * (s.fd / 2 + 20)));
  });
});

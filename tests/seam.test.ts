import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { readFileSync } from "node:fs";
import { fakeCanvas } from "./helpers/cityMap";
import { KuwaitMap, type MapInfo } from "../src/world/kuwait/KuwaitMap";
import { Metro } from "../src/world/kuwait/metro/Metro";
import { Country } from "../src/world/kuwait/country/Country";
import { cityExits, planCountry, type Plan } from "../src/world/kuwait/country/plan";
import { AT, FROM, RISE, SCALE } from "../src/world/kuwait/country/layout";
import { heritageCountry, levelHeritage } from "../src/world/kuwait/heritage";
import { levelOutskirts, SITES } from "../src/world/kuwait/Outskirts";
import { levelFailaka } from "../src/world/kuwait/Failaka";
import { inside, outside, sampleGrid, surveyOf, type Square } from "../src/world/kuwait/seam";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { StaticProbe } from "../src/engine/vehicle/probe";
import type { Road } from "../src/world/traffic/roads";

/**
 * Where Kuwait City's own ground meets the country's, built as the game builds them (the city's
 * ground, its districts and highways, then the country planned from where they leave, its ground
 * shaped round the city): no edge between them, for the eye, for the physics and on the roads.
 */

function read(name: string): [MapInfo, ArrayBuffer] {
  const info = JSON.parse(readFileSync(`public/assets/maps/${name}.json`, "utf8")) as MapInfo;
  const b = readFileSync(`public/assets/maps/${name}.bin`);
  return [info, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer];
}

/** the old town's real streets (city.json), as City lays them */
function oldTownRoads(): Road[] {
  const data = JSON.parse(readFileSync("public/assets/maps/city.json", "utf8")) as { roads: { k: string; w: number; o: number; p: number[] }[] };
  const out: Road[] = [];
  for (const rd of data.roads) {
    const pts: [number, number][] = [];
    for (let i = 0; i + 1 < rd.p.length; i += 2) pts.push([rd.p[i]!, rd.p[i + 1]!]);
    const big = /motorway|trunk/.test(rd.k), mid = /primary|secondary/.test(rd.k);
    if (pts.length > 1) out.push({ pts, width: rd.w, lanes: 1, oneWay: !!rd.o, kind: big ? "highway" : mid ? "main" : "street", speed: 7, y: 0.02 });
  }
  return out;
}

let world: PhysicsWorld, probe: StaticProbe, city: KuwaitMap, kuwait: KuwaitMap, country: Country, metro: Metro, plan: Plan, old: Road[], sq: Square;
/** the bare ground as it's drawn: the city's inside its square, the country's round it */
const sea = -1;
/** the city's own survey, as it was before it met the country */
let rawCity: (x: number, z: number) => number;
const drawn = (x: number, z: number) => (city.contains(x, z) ? city.heightAt(x, z) : kuwait.heightAt(x, z));
/** the ground the physics has there (the highest of the two grounds) */
const felt = (x: number, z: number) => probe.groundY(x, 200, z, 400) ?? -Infinity;

beforeAll(async () => {
  fakeCanvas();
  world = await PhysicsWorld.create();
  // (only the grounds go into the physics here: the buildings would get in the way of the rays)
  const grounds = { addHeightField: world.addHeightField.bind(world), addBoxes: () => null, addMesh: () => null, addBox: () => null } as unknown as PhysicsWorld;
  const renderer = { capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer;
  const scene = new THREE.Scene();
  levelOutskirts(); levelHeritage(); levelFailaka();
  KuwaitMap.layout = { scale: SCALE, rise: RISE, from: FROM, at: AT };
  const [ci, cb] = read("city-ground"), [ki, kb] = read("kuwait");
  {
    const raw = new Int16Array(cb), n = ci.n, h = new Float32Array(n * n);
    for (let k = 0; k < n * n; k++) h[k] = raw[k]! / 100;
    rawCity = (x, z) => sampleGrid(h, n, ci.x0, ci.z0, ci.cell, x, z, sea - 20);
  }
  city = KuwaitMap.make(ci, cb, scene, grounds, renderer, "city-ground", surveyOf(ki, kb, KuwaitMap.layout));
  KuwaitMap.inset = city;
  sq = [city.info.x0, city.info.z0, city.info.x0 + city.size, city.info.z0 + city.size];
  old = oldTownRoads();
  metro = new Metro(scene, city, () => {}, null, false, old);
  KuwaitMap.before = map => {
    plan = planCountry(map, cityExits(metro.roads, sq, metro.causewayEnd), SITES);
    for (const w of plan.ways) if (!w.ys && w.kind !== "track") KuwaitMap.corridors.push({ pts: w.pts, half: w.half + (w.kind === "highway" ? 8.4 : 5) });
    for (const t of plan.towns) KuwaitMap.pads.push([t.x, t.z, t.r]);
  };
  kuwait = KuwaitMap.make(ki, kb, scene, grounds, renderer, "kuwait");
  country = new Country(scene, plan, drawn, (x, z, m) => kuwait.coastAt(x, z) > m && !kuwait.abroadAt(x, z) && !city.contains(x, z), grounds, false, heritageCountry(kuwait, plan));
  probe = new StaticProbe(world);
}, 240000);

afterAll(() => world?.dispose());

/** points round the city's edge, every `step` m, `off` m out from it (negative: in), and the way out there */
function round(step: number, off: number): [number, number, number, number][] {
  const [x0, z0, x1, z1] = sq, out: [number, number, number, number][] = [];
  for (let x = x0 + 0.5; x <= x1 - 0.5; x += step) out.push([x, z0 - off, 0, -1], [x, z1 + off, 0, 1]);
  for (let z = z0 + 0.5; z <= z1 - 0.5; z += step) out.push([x0 - off, z, -1, 0], [x1 + off, z, 1, 0]);
  return out;
}

describe("Kuwait City's edge", () => {
  it("the city's ground and the country's meet at the same height all round it", () => {
    const bad: string[] = [];
    let most = 0;
    for (const [x, z, nx, nz] of round(1, 0)) {
      // (either side of the edge, 2 cm apart)
      const a = city.heightAt(x - nx * 0.01, z - nz * 0.01), b = kuwait.heightAt(x + nx * 0.01, z + nz * 0.01), d = Math.abs(a - b);
      most = Math.max(most, d);
      if (d > 0.05) bad.push(`(${x.toFixed(0)}, ${z.toFixed(0)}): city ${a.toFixed(2)}, country ${b.toFixed(2)}`);
    }
    expect(bad.slice(0, 12), `worst ${most.toFixed(3)} m`).toEqual([]);
  });

  it("the coast meets too (the beaches, the surf and the water's colour come from it)", () => {
    const bad: string[] = [];
    for (const [x, z, nx, nz] of round(2, 0)) {
      const a = city.coastAt(x - nx * 0.01, z - nz * 0.01), b = kuwait.coastAt(x + nx * 0.01, z + nz * 0.01);
      if (Math.abs(a - b) > Math.max(3, 0.05 * Math.abs(a))) bad.push(`(${x.toFixed(0)}, ${z.toFixed(0)}): city ${a.toFixed(0)}, country ${b.toFixed(0)}`);
    }
    expect(bad.slice(0, 12)).toEqual([]);
  });

  it("no step anywhere near it: the ground's slope stays gentle across it", () => {
    const bad: string[] = [];
    for (const off of [-150, -60, -20, -5, -0.5, 0.5, 5, 20, 60, 150]) for (const [x, z] of round(4, off)) {
      for (const [dx, dz] of [[1, 0], [0, 1]]) {
        const s = Math.abs(drawn(x + dx!, z + dz!) - drawn(x - dx!, z - dz!)) / 2;
        // (the seabed may fall steeply off the shore; on land and in the shallows it's gentle, unless
        // the city's own survey has it steeper there: its beaches)
        const own = city.contains(x, z) ? Math.abs(rawCity(x + dx!, z + dz!) - rawCity(x - dx!, z - dz!)) / 2 : 0;
        if (s > Math.max(0.12, own + 0.02) && drawn(x, z) > -3) bad.push(`(${x.toFixed(0)}, ${z.toFixed(0)}) ${s.toFixed(2)}`);
      }
    }
    expect(bad.slice(0, 12)).toEqual([]);
  });

  it("the ground's colour is the same either side of it (one desert, toned the same)", () => {
    const tone = (m: KuwaitMap) => {
      const c = (m as unknown as { colours: Float32Array }).colours, n = m.info.n;
      const ch = [0, 1, 2].map(q => { const a = new Float32Array(n * n); for (let k = 0; k < n * n; k++) a[k] = c[k * 3 + q]!; return a; });
      return (x: number, z: number) => ch.map(a => sampleGrid(a, n, m.info.x0, m.info.z0, m.info.cell, x, z, 0));
    };
    const a = tone(city), b = tone(kuwait), bad: string[] = [];
    let most = 0;
    for (const [x, z, nx, nz] of round(5, 0)) {
      const p = a(x - nx * 0.01, z - nz * 0.01), q = b(x + nx * 0.01, z + nz * 0.01), d = Math.max(...p.map((v, k) => Math.abs(v - q[k]!)));
      most = Math.max(most, d);
      if (d > 0.04) bad.push(`(${x.toFixed(0)}, ${z.toFixed(0)}): city ${p.map(v => v.toFixed(2))}, country ${q.map(v => v.toFixed(2))}`);
    }
    expect(bad.slice(0, 12), `worst ${most.toFixed(3)}`).toEqual([]);
  });

  it("the ground the physics has is the ground that's drawn, either side of it", () => {
    const bad: string[] = [];
    let most = 0;
    for (const off of [-300, -150, -71, -40, -20, -5, -1, 1, 5, 20, 40, 71, 150, 300]) for (const [x, z] of round(9, off)) {
      const v = drawn(x, z), p = felt(x, z);
      // (on dry ground: under the sea, it's only the swimmers' floor)
      if (v < city.info.sea + 0.05) continue;
      // (the physics holds each grid's heights to a few centimetres: see addHeightField)
      most = Math.max(most, Math.abs(p - v));
      if (Math.abs(p - v) > 0.1) bad.push(`(${x.toFixed(0)}, ${z.toFixed(0)}): drawn ${v.toFixed(2)}, physics ${p.toFixed(2)}`);
    }
    expect(bad.slice(0, 12), `worst ${most.toFixed(3)} m`).toEqual([]);
  });

  it("the sea's as deep either side of it (the water's colour is its depth)", () => {
    const bad: string[] = [];
    for (const [x, z, nx, nz] of round(10, 0)) {
      if (city.coastAt(x - nx * 0.01, z - nz * 0.01) > -500) continue;
      // (out in the open sea, the city's water is as deep as the country's beside it: no shallow shelf inside its edge)
      const a = sea - city.heightAt(x - nx * 60, z - nz * 60), b = sea - kuwait.heightAt(x + nx * 60, z + nz * 60);
      if (a < 0.8 * b - 1) bad.push(`(${x.toFixed(0)}, ${z.toFixed(0)}): ${a.toFixed(1)} m deep in the city, ${b.toFixed(1)} m out of it`);
    }
    expect(bad.slice(0, 12)).toEqual([]);
  });

  it("the city's land is left at the height it's built on, and on land", () => {
    const n = city.info.n, cell = city.info.cell, bad: string[] = [];
    const [, b] = read("city-ground"), raw = new Int16Array(b);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, h0 = raw[k]! / 100, c0 = raw[n * n + k]! / 2;
      if (h0 < -0.005 || c0 < 1) continue;
      const x = city.info.x0 + i * cell, z = city.info.z0 + j * cell;
      if (Math.abs(city.heightAt(x, z) - h0) > 0.01 || city.coastAt(x, z) <= 0) bad.push(`(${x.toFixed(0)}, ${z.toFixed(0)}) ${h0.toFixed(2)} → ${city.heightAt(x, z).toFixed(2)}, coast ${c0.toFixed(0)} → ${city.coastAt(x, z).toFixed(0)}`);
    }
    expect(bad.slice(0, 12)).toEqual([]);
  });
});

describe("the roads across Kuwait City's edge", () => {
  const ends = () => {
    const all: { set: string; r: Road }[] = [...old.map(r => ({ set: "old town", r })), ...metro.roads.map(r => ({ set: "city", r })), ...country.roads.map(r => ({ set: "country", r }))];
    const out: { set: string; r: Road; end: number; x: number; z: number; y: number }[] = [];
    for (const a of all) for (const end of [0, a.r.pts.length - 1]) {
      const [x, z] = a.r.pts[end]!;
      if (outside(sq, x, z) > 80 || inside(sq, x, z) > 80) continue;
      out.push({ ...a, end, x, z, y: a.r.ys ? a.r.ys[end]! : a.r.y ?? 0 });
    }
    return { all, out };
  };
  const gap = (pts: [number, number][], x: number, z: number) => {
    let best = Infinity;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1]!, [bx, bz] = pts[i]!, dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
    return best;
  };

  it("every road that ends near it carries on: into a road of the same width, at the same height, or at a junction", () => {
    const { all, out } = ends(), bad: string[] = [];
    expect(out.length).toBeGreaterThan(6);
    for (const e of out) {
      const meet = all.find(b => b.r !== e.r && b.r.pts.some((p, i) => (i === 0 || i === b.r.pts.length - 1) && Math.hypot(p[0] - e.x, p[1] - e.z) < 0.5));
      const name = `${e.set} ${e.r.name ?? e.r.kind} at (${e.x.toFixed(0)}, ${e.z.toFixed(0)})`;
      if (meet) {
        const mi = Math.hypot(meet.r.pts[0]![0] - e.x, meet.r.pts[0]![1] - e.z) < 0.5 ? 0 : meet.r.pts.length - 1;
        const my = meet.r.ys ? meet.r.ys[mi]! : meet.r.y ?? 0;
        if (Math.abs(meet.r.width - e.r.width) > 0.5) bad.push(`${name}: ${e.r.width} m wide, meets ${meet.set} ${meet.r.name ?? ""} ${meet.r.width} m wide`);
        if (Math.abs(my - e.y) > 0.08) bad.push(`${name}: at ${e.y.toFixed(2)} m, meets ${meet.set} ${meet.r.name ?? ""} at ${my.toFixed(2)} m`);
        continue;
      }
      // (or it runs into the side of another road: a junction)
      const side = all.find(b => b.r !== e.r && gap(b.r.pts, e.x, e.z) < b.r.width / 2 + 0.5);
      if (!side) bad.push(`${name}: ends there, joining nothing`);
    }
    expect(bad).toEqual([]);
  });

  it("the city's highways all carry on into the country's", () => {
    const { out } = ends();
    for (const en of ["Jahra Road", "Ghazali Road", "Airport Road", "Riyadh Street", "King Fahd Road", "Fahaheel Expressway", "Arabian Gulf Street"]) {
      const c = out.filter(e => e.r.name === en);
      expect(c.map(e => e.set).sort(), en).toEqual(["city", "country"]);
    }
  });

  it("no city road runs off the city's ground (the country's roads carry them on)", () => {
    const bad: string[] = [];
    for (const r of [...old, ...metro.roads]) for (const [x, z] of r.pts) if (!r.ys && !city.contains(x, z)) bad.push(`${r.name ?? r.kind} at (${x.toFixed(0)}, ${z.toFixed(0)})`);
    expect(bad.slice(0, 12)).toEqual([]);
  });

  it("every road near it lies on the ground (not over it, not under it)", () => {
    const bad: string[] = [];
    for (const r of [...metro.roads, ...country.roads]) {
      if (r.kind === "track") continue;
      for (let i = 0; i < r.pts.length; i++) {
        const [x, z] = r.pts[i]!;
        if (outside(sq, x, z) > 400 || inside(sq, x, z) > 300) continue;
        const y = r.ys ? r.ys[i]! : r.y ?? 0, g = drawn(x, z);
        // (a bridge's deck stands over the ground: the causeway)
        if (r.ys && y > g + 3) continue;
        if (y < g - 0.02 || y > g + 0.12) bad.push(`${r.name ?? r.kind} at (${x.toFixed(0)}, ${z.toFixed(0)}): road ${y.toFixed(2)}, ground ${g.toFixed(2)}`);
      }
    }
    expect(bad.slice(0, 12)).toEqual([]);
  });
});

describe("the country's sites meet the ground round them", () => {
  /** the top of the slopes round the sites' lots under (x, z), if any */
  const skirt = (x: number, z: number): number => {
    const t = country.skirts;
    let top = -Infinity;
    for (let i = 0; i + 8 < t.length; i += 9) {
      const ax = t[i]!, az = t[i + 2]!, bx = t[i + 3]!, bz = t[i + 5]!, cx = t[i + 6]!, cz = t[i + 8]!;
      if (x < Math.min(ax, bx, cx) || x > Math.max(ax, bx, cx) || z < Math.min(az, bz, cz) || z > Math.max(az, bz, cz)) continue;
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-9) continue;
      const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
      top = Math.max(top, l1 * t[i + 1]! + l2 * t[i + 4]! + l3 * t[i + 7]!);
    }
    return top;
  };

  it("no lot stands more than 0.3 m over the ground at its edge (a slope of sand runs up to it); only a quay's face into the sea is a wall", () => {
    const bad: string[] = [];
    let checked = 0;
    for (const l of country.sites) {
      if (l.y === undefined || l.name === "Kubbar") continue;
      const c = Math.cos(l.yaw), sn = Math.sin(l.yaw);
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const len = ox ? l.d : l.w;
        for (let a = -len / 2 + 1; a <= len / 2 - 1; a += 2) {
          // (a hand's breadth out from the lot's edge)
          const lx = ox ? ox * (l.w / 2 + 0.1) : a, lz = oz ? oz * (l.d / 2 + 0.1) : a;
          const x = l.x + lx * c + lz * sn, z = l.z - lx * sn + lz * c, g = drawn(x, z);
          if (g < sea + 0.05 || kuwait.coastAt(x, z) <= 0) continue;
          checked++;
          const step = l.y - Math.max(g, skirt(x, z));
          if (step > 0.3) bad.push(`${l.name}: ${step.toFixed(2)} m over the ground at (${x.toFixed(0)}, ${z.toFixed(0)})`);
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
    expect(bad.slice(0, 12)).toEqual([]);
  });
});


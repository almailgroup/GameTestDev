/**
 * The cars parked before the houses (blocks/parking.ts, blocks/life.ts, life/parked.ts): how they're left,
 * how many there are by the hour; over real tiles, that none stands in a wall, a post, a lamp, another car
 * or the traffic's way with every place taken; the strips and ramps under them; coming, going and being
 * driven off.
 */
import * as THREE from "three";
import { existsSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { CAR_SPOTS, clearCars, type CarSpot } from "../src/world/env/carSpots";
import { decodeBuildings, drawArrays } from "../src/world/real/blocks";
import { roadFinder, planTile, type BlockArrays } from "../src/world/real/blocks/draw";
import { rectsMeet, type CarPlace } from "../src/world/real/blocks/life";
import { inside, rng, type P2 } from "../src/world/real/blocks/mesh";
import { Kerbs, occupancy, setBack, sit } from "../src/world/real/blocks/parking";
import { packRoads, unpackRoads, type PackedRoad } from "../src/world/real/blocksBuilder";
import { tileOf, toWorld, TILE } from "../src/world/real/geo";
import { ParkedPlaces } from "../src/world/real/life/parked";
import { StoodCars } from "../src/world/real/life/stoodCars";
import { FootMap } from "../src/playground/crowd/footmap";
import { buildStreets } from "../src/world/real/streets";
import { decodeTile, TerrainGrid } from "../src/world/real/tiles";
import type { RealTile } from "../src/world/real/types";
import { vehicleKind } from "../src/world/traffic/vehicles";

const DEG = 180 / Math.PI;

describe("how a car's left", () => {
  const r = rng(7), all = Array.from({ length: 6000 }, () => sit(r)), share = (f: (s: (typeof all)[number]) => boolean) => all.filter(f).length / all.length;
  it("is nearly straight mostly, crooked now and then, never across", () => {
    expect(share(s => Math.abs(s.yaw) * DEG <= 3.001)).toBeGreaterThan(0.82);
    expect(share(s => Math.abs(s.yaw) * DEG > 0.3)).toBeGreaterThan(0.8);
    expect(share(s => Math.abs(s.yaw) * DEG >= 5)).toBeGreaterThan(0.08);
    expect(share(s => Math.abs(s.yaw) * DEG >= 5)).toBeLessThan(0.18);
    expect(share(s => Math.abs(s.yaw) * DEG > 13)).toBe(0);
    expect(Math.abs(all.reduce((n, s) => n + s.yaw, 0) / all.length) * DEG).toBeLessThan(0.15);
  });
  it("is as deep as it was left, off the middle, some tail in, some with their wheels turned", () => {
    expect(Math.max(...all.map(s => s.deep))).toBeGreaterThan(0.75);
    expect(Math.max(...all.map(s => s.deep))).toBeLessThanOrEqual(0.8);
    expect(share(s => Math.abs(s.along) > 0.05)).toBeGreaterThan(0.6);
    expect(share(s => s.back)).toBeGreaterThan(0.28);
    expect(share(s => s.back)).toBeLessThan(0.4);
    expect(share(s => s.steer !== 0)).toBeGreaterThan(0.24);
    expect(Math.max(...all.map(s => Math.abs(s.steer))) * DEG).toBeLessThan(30);
  });
  it("in a marked lot, less so", () => {
    const q = rng(7), lot = Array.from({ length: 6000 }, () => sit(q, 0.6)), sum = (l: typeof all) => l.reduce((n, s) => n + Math.abs(s.yaw), 0);
    expect(sum(lot)).toBeLessThan(sum(all) * 0.8);
  });
});

describe("how many are parked", () => {
  it("the houses' are out in the morning and home at night; the shops' and the lots' come in the evening", () => {
    for (let h = 0; h < 24; h += 0.25) for (const k of ["home", "flat", "sand", "shop", "lot", "guests"]) { expect(occupancy(k, h)).toBeGreaterThan(0); expect(occupancy(k, h)).toBeLessThanOrEqual(1); }
    expect(occupancy("home", 10)).toBeLessThan(0.6);
    expect(occupancy("home", 23)).toBeGreaterThan(0.95);
    expect(occupancy("home", 20)).toBeGreaterThan(occupancy("home", 15));
    expect(occupancy("shop", 20)).toBeGreaterThan(occupancy("shop", 9) * 1.5);
    expect(occupancy("lot", 3)).toBeLessThan(0.2);
    // (a diwaniya's guests come after sunset)
    expect(occupancy("guests", 21)).toBeGreaterThan(0.9);
    expect(occupancy("guests", 14)).toBeLessThan(0.2);
    // (round midnight it's all one)
    for (const k of ["home", "shop", "lot"]) expect(Math.abs(occupancy(k, 23.99) - occupancy(k, 0))).toBeLessThan(0.02);
  });
});

describe("a house's street wall", () => {
  const lot: P2[] = [[0, 0], [0, 25], [20, 25], [20, 0]], ring: P2[] = [[3, 8], [3, 22], [17, 22], [17, 8]];
  const b = (seed: number) => ({ kind: "villa" as const, flags: 0, gate: 3, seed });
  // (the street's edge 4 m before the wall)
  const gap = (_x: number, z: number) => z + 4;
  it("is moved in for a car, never into the house, and the same each time", () => {
    let moved = 0;
    for (let s = 1; s < 60; s++) {
      const l = setBack(b(s), ring, lot, gap);
      expect(setBack(b(s), ring, lot, gap)).toEqual(l);
      if (!l) continue;
      moved++;
      expect(l[0]![1]).toBeCloseTo(l[3]![1], 6);
      expect(gap(0, l[0]![1])).toBeGreaterThan(5.5);
      expect(l[0]![1]).toBeLessThan(6.6);
      expect(l[1]).toEqual(lot[1]);
      expect(ring.every(p => inside(p[0], p[1], l))).toBe(true);
    }
    expect(moved).toBeGreaterThan(40);
  });
  it("stays where there's no yard to spare, or room already", () => {
    for (let s = 1; s < 30; s++) {
      expect(setBack(b(s), ring.map(([x, z]) => [x, Math.max(2.4, z - 6)] as P2), lot, gap)).toBeNull();
      expect(setBack(b(s), ring, lot, (_x, z) => z + 6)).toBeNull();
      expect(setBack({ ...b(s), kind: "apartment" }, ring, lot, gap)).toBeNull();
    }
  });
});

const DIR = "public/assets/real/", real = existsSync(DIR + "index.json") && existsSync(DIR + "buildings");
const AT: Record<string, [number, number]> = { Jabriya: [29.3215, 48.0265], Salwa: [29.2935, 48.0755], Mishref: [29.2745, 48.0655], Khaitan: [29.285, 47.978], Salmiya: [29.3361, 48.0763], Jahra: [29.3435, 47.674], Ahmadi: [29.085, 48.07] };

/** things filed by 8 m square */
function filed<T>(list: readonly T[], at: (t: T) => [number, number, number]): (x: number, z: number, r: number) => Set<T> {
  const C = 8, cells = new Map<number, T[]>();
  for (const t of list) { const [x, z, r] = at(t); for (let a = Math.floor((x - r) / C); a <= Math.floor((x + r) / C); a++) for (let b = Math.floor((z - r) / C); b <= Math.floor((z + r) / C); b++) { const k = a * 100003 + b; (cells.get(k) ?? cells.set(k, []).get(k)!).push(t); } }
  return (x, z, r) => { const out = new Set<T>(); for (let a = Math.floor((x - r) / C); a <= Math.floor((x + r) / C); a++) for (let b = Math.floor((z - r) / C); b <= Math.floor((z + r) / C); b++) for (const t of cells.get(a * 100003 + b) ?? []) out.add(t); return out; };
}

describe.runIf(real)("the real tiles' parked cars", () => {
  const index = real ? JSON.parse(readFileSync(DIR + "index.json", "utf8")) : null, terrain = real ? TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin")) : null!;
  const ground = (x: number, z: number) => terrain.heightAt(x, z);
  const drawn = (name: string, mobile = false): { a: BlockArrays; roads: PackedRoad[]; i: number; j: number } => {
    const [i, j] = tileOf(...toWorld(...AT[name]!)), tile = decodeTile(readFileSync(`${DIR}tiles/${i}_${j}.bin`)) as RealTile, roads = unpackRoads(packRoads(tile));
    const a = drawArrays({ i, j, roads: roads.filter(r => r.cls !== "service") as never }, decodeBuildings(readFileSync(`${DIR}buildings/${i}_${j}.bin`)), { ground, mobile, trees: false }, 0, roads);
    return { a, roads, i, j };
  };
  const half = (c: CarPlace) => Math.min(2.72, c.long / 2);

  for (const name of Object.keys(AT)) it(`${name}: none in a wall, a post, a lamp, another car or the traffic's way`, () => {
    const { a, roads, i, j } = drawn(name), cars = a.spots.cars, B = a.boxes, kerbs = new Kerbs(roads, i * TILE, j * TILE, false);
    expect(cars.length).toBeGreaterThan(150);
    const boxes = filed(Array.from({ length: B.length / 7 }, (_, k) => k * 7), k => [B[k]!, B[k + 2]!, Math.hypot(B[k + 3]!, B[k + 5]!)]), near = filed(cars, c => [c.x, c.z, 3]);
    const lamps = filed(kerbs.lamps, l => [l[0] + i * TILE, l[1] + j * TILE, 0.1]);
    const bad: string[] = [];
    let half2 = 0;
    for (const c of cars) {
      const hl = half(c), at = `${c.where} ${c.x.toFixed(1)} ${c.z.toFixed(1)}`;
      for (const k of boxes(c.x, c.z, 3)) {
        // (not what's over its roof, or under the ground)
        if (B[k + 1]! - B[k + 4]! > c.y + 1.9 || B[k + 1]! + B[k + 4]! < c.y + 0.05) continue;
        if (rectsMeet(c.x, c.z, 0.98, hl, c.yaw, B[k]!, B[k + 2]!, B[k + 3]!, B[k + 5]!, B[k + 6]!)) bad.push(`${at} in a box ${[0, 2, 3, 5].map(q => B[k + q]!.toFixed(2)).join(" ")}`);
      }
      for (const o of near(c.x, c.z, 3)) if (o !== c && rectsMeet(c.x, c.z, 1.0, hl, c.yaw, o.x, o.z, 1.0, half(o), o.yaw)) bad.push(`${at} in another`);
      for (const l of lamps(c.x, c.z, 3)) if (rectsMeet(c.x, c.z, 0.98, hl, c.yaw, l[0] + i * TILE, l[1] + j * TILE, 0.08, 0.08, 0)) bad.push(`${at} in a lamp`);
      // (its corners: up to half a metre over the kerb's line, never into the lane)
      const s = Math.sin(c.yaw), q = Math.cos(c.yaw);
      let over = Infinity;
      for (const [x, z] of [[1, hl], [-1, hl], [1, -hl], [-1, -hl]] as const) { const k = kerbs.near(c.x + x * q + z * s - i * TILE, c.z - x * s + z * q - j * TILE); if (k) over = Math.min(over, k.gap); }
      if (over < -0.72) bad.push(`${at} ${(-over).toFixed(2)} m into the road`);
      if (over < 0) half2++;
    }
    expect(bad).toEqual([]);
    expect(half2).toBeLessThan(cars.length * 0.4);
  });

  it("each before a house can be driven straight out onto the street, past the shades' posts and its neighbours", () => {
    for (const name of ["Salwa", "Khaitan"]) {
      const { a, roads, i, j } = drawn(name), cars = a.spots.cars, B = a.boxes, kerbs = new Kerbs(roads, i * TILE, j * TILE, false);
      const boxes = filed(Array.from({ length: B.length / 7 }, (_, k) => k * 7), k => [B[k]!, B[k + 2]!, Math.hypot(B[k + 3]!, B[k + 5]!)]), near = filed(cars, c => [c.x, c.z, 3]);
      let out = 0, shut = 0;
      for (const c of cars) {
        const k = kerbs.near(c.x - i * TILE, c.z - j * TILE), s = Math.sin(c.yaw), q = Math.cos(c.yaw);
        if (c.where !== "home" || !k || k.gap > 4 || k.gap < 1.5 || Math.abs(s * k.tx + q * k.tz) > 0.3) continue;
        // (nose out or tail out: whichever the street's on)
        const g = kerbs.near(c.x + s - i * TILE, c.z + q - j * TILE), to = g && g.gap < k.gap ? 1 : -1;
        let clear = true;
        for (let m = 0.5; m < 5.5 && clear; m += 0.5) {
          const x = c.x + s * m * to, z = c.z + q * m * to;
          for (const b of boxes(x, z, 3)) if (B[b + 1]! - B[b + 4]! < c.y + 1.9 && B[b + 1]! + B[b + 4]! > c.y + 0.3 && rectsMeet(x, z, 0.96, half(c) - 0.1, c.yaw, B[b]!, B[b + 2]!, B[b + 3]!, B[b + 5]!, B[b + 6]!)) clear = false;
          for (const o of near(x, z, 3)) if (o !== c && rectsMeet(x, z, 0.96, half(c) - 0.1, c.yaw, o.x, o.z, 0.96, half(o), o.yaw)) clear = false;
        }
        out++;
        if (!clear) shut++;
      }
      expect(out).toBeGreaterThan(80);
      expect(shut / out, `${name}: ${shut} of ${out}`).toBeLessThan(0.03);
    }
  });

  it("the same ones each time, and fewer of them on a phone at no hour more than on a computer", () => {
    const a = drawn("Salwa").a, b = drawn("Salwa").a;
    expect(b.spots.cars).toEqual(a.spots.cars);
    expect(b.pads).toEqual(a.pads);
    const p = drawn("Salwa", true).a;
    expect(p.spots.cars.length).toBeLessThan(a.spots.cars.length * 1.05);
  });

  it("stands two to five before most houses, in every way a family leaves them", () => {
    const { a } = drawn("Salwa"), at = (h: number) => a.spots.cars.filter(c => c.stay < occupancy(c.where, h)).length;
    // (half of them out in the morning)
    expect(at(10)).toBeLessThan(at(23) * 0.65);
    expect(at(20)).toBeGreaterThan(at(10) * 1.2);
    // (no two gaps, depths or angles quite the same: the houses' cars by their turn off the nearest right angle)
    const yaws = new Set(a.spots.cars.map(c => c.yaw.toFixed(4)));
    expect(yaws.size).toBeGreaterThan(a.spots.cars.length * 0.6);
  });

  it("its strips and ramps lie over the ground, look up, meet the asphalt and rise no steeper than a car climbs", () => {
    for (const name of ["Salwa", "Ahmadi"]) {
      const { a, roads, i, j } = drawn(name), P = a.pads, kerbs = new Kerbs(roads, i * TILE, j * TILE, false);
      expect(P.length / 9).toBeGreaterThan(4000);
      let toes = 0, steep = 0;
      for (let k = 0; k < P.length; k += 9) {
        const ax = P[k + 3]! - P[k]!, ay = P[k + 4]! - P[k + 1]!, az = P[k + 5]! - P[k + 2]!, bx = P[k + 6]! - P[k]!, by = P[k + 7]! - P[k + 1]!, bz = P[k + 8]! - P[k + 2]!;
        const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = Math.hypot(nx, ny, nz);
        if (l < 1e-5) continue;
        expect(ny).toBeGreaterThan(0);
        steep = Math.max(steep, Math.acos(ny / l) * DEG);
        for (let q = 0; q < 9; q += 3) {
          const x = P[k + q]!, y = P[k + q + 1]!, z = P[k + q + 2]!, g = kerbs.near(x - i * TILE, z - j * TILE);
          // (past the kerb's line it's let down into the asphalt: 5 cm over the road's level)
          if (g && g.gap < -0.5) { expect(y - g.y).toBeLessThan(0.05); expect(y - g.y).toBeGreaterThan(0.02); toes++; }
          else if (!g || g.gap > 3.2) expect(y).toBeGreaterThan(ground(x, z) + 0.02);
          else if (g.gap > 0.01 && g.gap < 2.6 && g.road.cls !== "service") expect(y - g.y).toBeGreaterThan(0.19);
        }
      }
      expect(toes).toBeGreaterThan(500);
      expect(steep).toBeLessThan(32);
    }
  });

  it("a dead end's turning circle is street too: its edge is where the kerb is, and nobody's strip opens on to it", () => {
    const road = { pts: [[0, 0], [60, 0]], ys: [1, 1], width: 9, cls: "residential", oneWay: false, flat: true, roundabout: false, urban: true, ja: true, jb: false, ca: 0, cb: 8, phase: 0 } as never;
    const k = new Kerbs([road], 0, 0, false);
    expect(k.near(60, 10)!.gap).toBeCloseTo(2); expect(k.near(60, 10)!.end).toBe(0);
    expect(k.near(30, 10)!.gap).toBeCloseTo(5.5); expect(k.near(30, 10)!.end).toBeCloseTo(30);
    // (as wide where it begins as any street)
    expect(k.near(0, 10)!.gap).toBeCloseTo(5.5);
  });

  it("nothing of the street shows through them: no kerb, no edge of a pavement", () => {
    for (const name of ["Khaitan", "Ahmadi"]) {
      const { a, roads, i, j } = drawn(name), P = a.pads, ox = i * TILE, oz = j * TILE, kerbs = new Kerbs(roads, ox, oz, false);
      const b = buildStreets(decodeTile(readFileSync(`${DIR}tiles/${i}_${j}.bin`)) as RealTile, { ground, mobile: false } as never, 0), tris: number[][] = [], v = new THREE.Vector3();
      b.group.updateMatrixWorld(true);
      b.group.traverse(o => {
        const g = (o as THREE.Mesh).geometry, ix = g?.index;
        if (ix) for (let k = 0; k < ix.count; k += 3) tris.push([0, 1, 2].flatMap(q => { v.fromBufferAttribute(g.attributes.position as THREE.BufferAttribute, ix.getX(k + q)).applyMatrix4(o.matrixWorld); return [v.x, v.y, v.z]; }));
      });
      b.dispose();
      const at = filed(tris.filter(t => Math.max(Math.hypot(t[0]! - t[3]!, t[2]! - t[5]!), Math.hypot(t[0]! - t[6]!, t[2]! - t[8]!)) < 400), t => { const x = (t[0]! + t[3]! + t[6]!) / 3, z = (t[2]! + t[5]! + t[8]!) / 3; return [x, z, Math.max(...[0, 3, 6].map(q => Math.hypot(t[q]! - x, t[q + 2]! - z)))]; });
      const local = Math.abs(tris[0]![0]!) < 1100 && Math.abs(ox) > 1500 ? 1 : 0;
      let looked = 0, under = 0;
      for (let k = 0; k < P.length; k += 9) {
        const x = (P[k]! + P[k + 3]! + P[k + 6]!) / 3, y = (P[k + 1]! + P[k + 4]! + P[k + 7]!) / 3, z = (P[k + 2]! + P[k + 5]! + P[k + 8]!) / 3, g = kerbs.near(x - ox, z - oz), X = x - ox * local, Z = z - oz * local;
        if (g && g.gap < -0.42) continue;
        looked++;
        for (const t of at(X, Z, 0.1)) {
          const D = (t[5]! - t[8]!) * (t[0]! - t[6]!) + (t[6]! - t[3]!) * (t[2]! - t[8]!), p = ((t[5]! - t[8]!) * (X - t[6]!) + (t[6]! - t[3]!) * (Z - t[8]!)) / D, q = ((t[8]! - t[2]!) * (X - t[6]!) + (t[0]! - t[6]!) * (Z - t[8]!)) / D;
          if (Math.abs(D) > 1e-7 && p >= 0 && q >= 0 && p + q <= 1 && p * t[1]! + q * t[4]! + (1 - p - q) * t[7]! > y - 0.004) { under++; break; }
        }
      }
      expect(looked).toBeGreaterThan(3000);
      expect(under, name).toBeLessThan(5);
    }
  }, 120000);

  it("everything of a tile's faces the way its light falls on it", () => {
    const m = drawn("Salwa").a.mesh!, P = m.pos, N = m.nor;
    let wrong = 0;
    for (let k = 0; k < m.idx.length; k += 3) {
      const a = m.idx[k]! * 3, b = m.idx[k + 1]! * 3, c = m.idx[k + 2]! * 3, ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!, vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (Math.hypot(nx, ny, nz) > 1e-3 && nx * N[a]! + ny * N[a + 1]! + nz * N[a + 2]! < 0) wrong++;
    }
    expect(wrong).toBe(0);
  });

  it("the houses' walls stand where they're drawn from, whoever asks", () => {
    const [i, j] = tileOf(...toWorld(...AT.Salwa!)), tile = decodeTile(readFileSync(`${DIR}tiles/${i}_${j}.bin`)) as RealTile, bt = decodeBuildings(readFileSync(`${DIR}buildings/${i}_${j}.bin`));
    const t = { i, j, roads: unpackRoads(packRoads(tile)).filter(r => r.cls !== "service") } as never, env = { ground, mobile: false };
    const all = planTile(t, bt, env, roadFinder(t)), one = all.findIndex(l => l.plan && l.lot && l.b.kind === "villa");
    expect(planTile(t, bt, env, roadFinder(t), one)[one]!.lot).toEqual(all[one]!.lot);
    const moved = all.filter((l, k) => l.lot && bt.buildings[k]!.lot && l.lot.some((p, q) => Math.hypot(p[0] + i * TILE - bt.buildings[k]!.lot![q]![0], p[1] + j * TILE - bt.buildings[k]!.lot![q]![1]) > 0.2)).length;
    expect(moved).toBeGreaterThan(100);
  });
});

describe("who's parked now", () => {
  const places = (n: number): CarPlace[] => Array.from({ length: n }, (_, k) => ({ x: k * 6, y: 1, z: 0, yaw: 0, where: "home", stay: (k * 0.618) % 1, steer: k % 3 ? 0 : 0.3, long: 5.2 }));
  const world = () => { const live = new Set<object>(); let boxes = 0; return { live, get boxes() { return boxes; }, addBoxes: (b: unknown[]) => { const o = { n: b.length }; live.add(o); boxes += b.length; return o; }, remove: (o: object) => { expect(live.delete(o)).toBe(true); boxes -= (o as { n: number }).n; } }; };
  beforeEach(() => clearCars());

  it("goes by the hour, far from you first, and all at once when the clock jumps", () => {
    let h = 23;
    const p = new ParkedPlaces(null, () => h), all = places(200);
    while (!p.add("a", all, null)) { /* a hundred a step */ }
    const night = p.count;
    expect(CAR_SPOTS.list.length).toBe(night);
    expect(night).toBeGreaterThan(180);
    // (an hour a minute: those near stay as they are)
    const near = () => CAR_SPOTS.list.filter(s => s.x < 200).length, was = near();
    while (h < 33) { h += 0.1; p.update({ x: 0, z: 0 }, 6.1); }
    expect(near()).toBe(was);
    expect(p.count).toBeLessThan(night - 30);
    h = 10.6 + 24;
    p.update({ x: 0, z: 0 }, 0.02);
    expect(near()).toBeLessThan(was * 0.75);
    expect(p.count).toBeLessThan(night * 0.65);
    h = 23.4;
    p.update({ x: 0, z: 0 }, 0.02);
    expect(p.count).toBe(night);
    expect(new Set(CAR_SPOTS.list).size).toBe(night);
    p.drop("a");
    expect(CAR_SPOTS.list.length).toBe(0);
  });

  it("once those round you are solid they're let be, and made again only as you go on", () => {
    let made = 0;
    const w = world(), p = new ParkedPlaces({ addBoxes: (b: unknown[]) => { made++; return w.addBoxes(b); }, remove: w.remove } as never, null);
    // (all round: every square of 800 m by 800 m)
    const all = Array.from({ length: 2500 }, (_, k): CarPlace => ({ x: (k % 50) * 16 - 400, y: 1, z: Math.floor(k / 50) * 16 - 400, yaw: 0, where: "home", stay: 0, steer: 0, long: 5.2 }));
    while (!p.add("a", all, null)) { /* */ }
    for (let k = 0; k < 900; k++) p.update({ x: 0, z: 0 }, 1 / 60);
    const settled = made;
    expect(p.bodies).toBeGreaterThan(110);
    for (let k = 0; k < 600; k++) p.update({ x: 0, z: 0 }, 1 / 60);
    expect(made).toBe(settled);
    for (let k = 0; k < 600; k++) p.update({ x: k / 10, z: 0 }, 1 / 60);
    expect(made - settled).toBeGreaterThan(10);
    expect(made - settled).toBeLessThan(60);
    p.dispose();
  });

  it("each is solid near you, as big as it is; one driven off is gone for good", () => {
    const w = world(), p = new ParkedPlaces(w as never, null), all = places(120);
    while (!p.add("a", all, null)) { /* */ }
    for (let k = 0; k < 90; k++) p.update({ x: 0, z: 0 }, 1 / 60);
    expect(w.boxes).toBeGreaterThan(20);
    expect(w.boxes).toBeLessThan(60);
    const boxes = w.boxes, s = p.near(12, 0, 3, [] as CarSpot[])[0]!;
    // (nobody stands on its roof: the ground under it, and only there)
    expect(p.under(s.x, s.z, s.y + 1.4)).toBe(s.y);
    expect(p.under(s.x, s.z, s.y + 0.02)).toBeNull();
    expect(p.under(s.x + 2.4, s.z, s.y + 1.4)).toBeNull();
    expect(vehicleKind(s.kind).length).toBeLessThanOrEqual(5.45);
    expect(p.take(s)).toBe(true);
    expect(p.take(s)).toBe(false);
    expect(w.boxes).toBe(boxes - 1);
    expect(CAR_SPOTS.list).not.toContain(s);
    // (the tile gone and back: its place is still empty)
    p.drop("a");
    expect(w.live.size).toBe(0);
    while (!p.add("a", all, null)) { /* */ }
    expect(p.count).toBe(119);
    p.dispose();
    expect(CAR_SPOTS.list.length).toBe(0);
  });
});

describe("your own cars on the people's map", () => {
  it("one left on a pavement is walked round, once it's stood a moment, and the way's straight again when it's gone", () => {
    const foot = new FootMap(() => 0), car = { x: 0, y: 0, z: 0, yaw: 0.1, length: 5.8, width: 2 }, list = [car], s = new StoodCars(foot, () => list), at = { x: 5, z: 0 };
    const long = () => { const p: P2[] = [[-6, 0], ...foot.path(-6, 0, 6, 0, { reach: 6, most: 4000 }) ?? []]; let l = 0; for (let k = 1; k < p.length; k++) l += Math.hypot(p[k]![0] - p[k - 1]![0], p[k]![1] - p[k - 1]![1]); return l; };
    s.update(at, 1);
    expect(foot.way(-6, 0, 6, 0)).toBe(true);
    s.update(at, 1);
    expect(foot.way(-6, 0, 6, 0)).toBe(false);
    expect(foot.gap(0, 2)).toBe(0);
    expect(long()).toBeGreaterThan(12.5);
    // (rolling: off the map; it's kept clear of by where it is meanwhile)
    car.z = -1; s.update(at, 1);
    expect(foot.way(-6, 0, 6, 0)).toBe(true);
    s.update(at, 1);
    expect(foot.way(-6, 0, 6, 0)).toBe(false);
    list.length = 0; s.update(at, 1);
    expect(foot.way(-6, 0, 6, 0)).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { StaticProbe } from "../src/engine/vehicle/probe";
import { driveSpec } from "../src/engine/vehicle/specs";
import { Vehicle } from "../src/engine/vehicle/Vehicle";
import { Decks } from "../src/world/real/decks";
import { TILE, tileKey } from "../src/world/real/geo";
import { APRON, buildGrid, Ground, gridHeight, packTile, unpackInput } from "../src/world/real/ground";
import { PhysicsStream, streetSquares, type PhysicsLike } from "../src/world/real/physicsStream";
import { STREET_HEIGHTS, streetCorridors, streetParts, buildStreets, type StreetEnv } from "../src/world/real/streets";
import { Seg } from "../src/world/real/streets/layout";
import { inside, S, sampleAt } from "../src/world/real/streets/poly";
import { decodeTile, TerrainGrid } from "../src/world/real/tiles";
import type { RealIndex, RealTile } from "../src/world/real/types";

/**
 * What's stood and driven on in real-size Kuwait is what's drawn: the physics' ground (the bare ground,
 * and on it the asphalt, kerbs, pavements, medians and islands) and what's asked for
 * underfoot without it (RealWorld.floorAt: the ground and Decks) against the street builder's own
 * surfaces, on real tiles. And a car bumps over such a kerb, it doesn't stop dead at it.
 */
const DIR = "public/assets/real/", HAVE = existsSync(DIR + "index.json");
const index = HAVE ? JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex : null!;
const terrain = HAVE ? TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin")) : null!;
const bare = (x: number, z: number) => terrain.heightAt(x, z);
const flags = new Map((HAVE ? index.ground : []).map(([i, j, g]) => [tileKey(i, j), g]));
const density = new Map((HAVE ? index.tiles : []).map(([i, j, , r]) => [tileKey(i, j), r]));
const read = (i: number, j: number): RealTile | null => { const f = `${DIR}tiles/${tileKey(i, j)}.bin`; return existsSync(f) ? decodeTile(readFileSync(f)) : null; };

function gridOf(i: number, j: number) {
  const tiles = [], fl: number[] = [], dn: number[] = [];
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const t = read(i + di, j + dj), k = tileKey(i + di, j + dj);
    if (t) tiles.push(packTile(streetCorridors(t, bare), t.coast));
    fl.push(flags.get(k) ?? -1);
    dn.push(density.get(k) ?? 0);
  }
  return buildGrid(new Ground(unpackInput({ i, j, tiles, flags: fl, density: dn }), bare), 1, APRON);
}

/** points on a tile's drawn asphalt and raised paving (each fragment's middle), with the height drawn there */
function drawn(i: number, j: number, env: StreetEnv) {
  const parts = streetParts(read(i, j)!, env, 0), out: { x: number; z: number; y: number; what: "asphalt" | "paving" }[] = [];
  const mid = (v: ArrayLike<number>) => { const n = v.length / S; let x = 0, z = 0, y = 0; for (let k = 0; k < 3; k++) { x += v[k * S]! / 3; z += v[k * S + 1]! / 3; y += v[k * S + 2]! / 3; } return n >= 3 ? { x: x + i * TILE, z: z + j * TILE, y } : null; };
  const add = (v: ArrayLike<number>, what: "asphalt" | "paving") => { const p = mid(v); if (p && p.x > i * TILE + 1 && p.z > j * TILE + 1 && p.x < (i + 1) * TILE - 1 && p.z < (j + 1) * TILE - 1) out.push({ ...p, what }); };
  for (const f of parts.surf.set.frags) if (parts.surf.items[f.item]!.seg === Seg.Ground) add(f.p.v, "asphalt");
  for (const f of parts.side.set.frags) if (parts.side.items[f.item]!.raised) add(f.p.v, "paving");
  return out;
}

const share = (list: number[], under: number) => list.filter(d => d <= under).length / Math.max(1, list.length);

describe.skipIf(!HAVE)("real-size Kuwait: feet and wheels on what's drawn", () => {
  // (the Gulf Road by a tile's edge, where the next tile's road runs on over it; ramps that rise and fall, running together)
  for (const [i, j, mx, mz] of [[10, 3, 78, 9], [1, -1, 941, 950]] as const) it(`tile ${i},${j}: no ground through the road`, () => {
    const grid = gridOf(i, j), surf = streetParts(read(i, j)!, { ground: bare, mobile: false }, 0).surf;
    let n = 0, most = -Infinity;
    for (const f of surf.set.frags) for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) {
      const x = mx + a, z = mz + b;
      if (inside(f.p, x, z)) { n++; most = Math.max(most, gridHeight(grid, i * TILE + x, j * TILE + z) - sampleAt(f.p, x, z, 2)); }
    }
    expect(n).toBeGreaterThan(60);
    // (two roads laid side by side at slightly different heights are up to 4 cm apart here and there)
    expect(most).toBeLessThan(0.05);
  });
  // (Salmiya; Jabriya; by the Kuwait Towers)
  for (const [i, j] of [[9, 4], [5, 6], [2, -2]] as const) it(`tile ${i},${j}: the physics and the floor asked for are the drawn asphalt and pavements`, async () => {
    const grid = gridOf(i, j), env: StreetEnv = { ground: bare, mobile: false };
    const b = buildStreets(read(i, j)!, env, 0), decks = new Decks(new Float32Array([...b.deckTris, ...b.laidTris]));
    const world = await PhysicsWorld.create(), stream = new PhysicsStream(world as unknown as PhysicsLike, 2000, 2400);
    const squares = streetSquares(i, j, b.laidTris);
    const src = { fine: (a: number, c: number) => (a === i && c === j ? grid : null), decks: (a: number, c: number) => (a === i && c === j ? b.deckTris : null), streets: (a: number, c: number) => (a === i && c === j ? squares : null) };
    const over = Array.from({ length: 16 }, (_, k) => ({ x: (i + (k % 4 + 0.5) / 4) * TILE, z: (j + (Math.floor(k / 4) + 0.5) / 4) * TILE }));
    for (let k = 0; k < 3; k++) stream.update(over, src, () => true);
    world.step(1 / 60);
    expect(stream.stats.patches).toBe(16);
    expect(stream.stats.streets).toBe(squares.filter(Boolean).length);
    const probe = new StaticProbe(world), pts = drawn(i, j, env);
    for (const what of ["asphalt", "paving"] as const) {
      const list = pts.filter(p => p.what === what), phys: number[] = [], floor: number[] = [], sunk: number[] = [];
      expect(list.length).toBeGreaterThan(500);
      for (const p of list) {
        const y = probe.groundY(p.x, p.y + 0.6, p.z, 3);
        expect(y).not.toBeNull();
        phys.push(Math.abs(y! - p.y));
        sunk.push(p.y - y!);
        floor.push(Math.abs(Math.max(gridHeight(grid, p.x, p.z), decks.top(p.x, p.z, p.y + 0.3) ?? -Infinity) - p.y));
      }
      // (a kerb's top is 2 cm over the paving behind it; and a few where two roads at different heights meet)
      expect(share(phys, 0.03), `${what}: the physics within 3 cm`).toBeGreaterThan(0.97);
      expect(share(floor, 0.03), `${what}: the floor asked for within 3 cm`).toBeGreaterThan(0.97);
      expect(share(sunk, 0.021), `${what}: not sunk into it`).toBeGreaterThan(0.985);
    }
    // (only close round a body: near one corner, the far one's are out)
    stream.update([{ x: i * TILE + 50, z: j * TILE + 50 }], src, () => true);
    expect(stream.stats.streets).toBeLessThan(squares.filter(Boolean).length / 2);
    stream.clear();
    b.dispose();
  }, 120000);
});

describe("a car and a kerb", () => {
  // (square on and at a slant, at a car park's pace and a street's)
  for (const name of ["lc300", "charger-hellcat", "maybach", "f150", "cybertruck"]) it(`${name} bumps up over a 15 cm kerb`, async () => {
    const w = await PhysicsWorld.create();
    w.addBox({ x: 400, y: 2, z: 400 }, { x: 0, y: -1, z: 0 }, { friction: 0.8 });
    // (as the streets give it: the face to the road, the top)
    const h = STREET_HEIGHTS.kerb, k = 20;
    w.addMesh([-60, -0.03, k, -60, h, k, 60, h, k, -60, -0.03, k, 60, h, k, 60, -0.03, k, -60, h, k, -60, h, k + 60, 60, h, k + 60, -60, h, k, 60, h, k + 60, 60, h, k], { friction: 0.8 });
    for (const [kmh, slant] of [[20, 0], [40, 0.5]] as const) {
      const car = new Vehicle(w, driveSpec(name), { x: -5, y: 0.3, z: 0 }, slant), P = { x: 0, y: 0, z: 0 }, Q = { x: 0, y: 0, z: 0, w: 1 };
      let slowest = Infinity, tip = 1, up = false;
      for (let t = 0; t < 14; t += 1 / 60) {
        car.read(P, Q);
        const v = car.forwardSpeed * 3.6, near = P.z > k - 4;
        car.input({ forward: t > 0.5 ? (v < kmh ? 0.7 : 0) : 0, right: 0, brake: 0, handBrake: t > 0.5 ? 0 : 1 });
        w.step(1 / 60);
        if (near) { slowest = Math.min(slowest, v); tip = Math.min(tip, 1 - 2 * (Q.x * Q.x + Q.z * Q.z)); }
        if (P.z > k + 8) { up = true; break; }
      }
      expect(up, `${name} at ${kmh} km/h gets up it`).toBe(true);
      expect(slowest, `${name} at ${kmh} km/h keeps going`).toBeGreaterThan(kmh * 0.5);
      expect(tip).toBeGreaterThan(0.9);
      car.dispose();
    }
  });
});

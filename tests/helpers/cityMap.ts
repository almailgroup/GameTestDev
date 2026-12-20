import { readFileSync } from "node:fs";
import { vi } from "vitest";
import type { KuwaitMap } from "../../src/world/kuwait/KuwaitMap";

/**
 * Kuwait City's own ground, read from public/assets/maps/city-ground.* as KuwaitMap reads it
 * (heights and the distance to the coast, sampled the same way), for building the city in a test.
 */
export function cityGround(): KuwaitMap {
  return readMap("city-ground", null);
}

/**
 * The country's ground as the game lays it round the city (the survey `scale` times larger round
 * `from` → `at`, its heights `rise` times as high above the sea), without the roads' and towns'
 * levelling: for checking what's land and what's sea out there.
 */
export function countryGround(lay: { scale: number; rise: number; from: [number, number]; at: [number, number] }): KuwaitMap {
  return readMap("kuwait", lay);
}

function readMap(name: string, lay: { scale: number; rise: number; from: [number, number]; at: [number, number] } | null): KuwaitMap {
  const info = JSON.parse(readFileSync(`public/assets/maps/${name}.json`, "utf8")) as { n: number; x0: number; z0: number; cell: number; sea: number };
  const buf = readFileSync(`public/assets/maps/${name}.bin`);
  const raw = new Int16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2);
  const S = lay?.scale ?? 1, R = lay?.rise ?? 1;
  const { n, sea } = info, nn = n * n;
  const x0 = lay ? lay.at[0] + (info.x0 - lay.from[0]) * S : info.x0, z0 = lay ? lay.at[1] + (info.z0 - lay.from[1]) * S : info.z0, cell = info.cell * S;
  const height = new Float32Array(nn), coast = new Float32Array(nn);
  for (let k = 0; k < nn; k++) { height[k] = sea + (raw[k]! / 100 - sea) * R; coast[k] = raw[nn + k]! / 2 * S; }
  const size = cell * (n - 1);
  const sample = (a: Float32Array, x: number, z: number, outside: number) => {
    const fx = (x - x0) / cell, fz = (z - z0) / cell;
    if (fx < 0 || fz < 0 || fx >= n - 1 || fz >= n - 1) return outside;
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const k = j * n + i, p = a[k]!, q = a[k + 1]!, r = a[k + n]!, t = a[k + n + 1]!;
    return u + v <= 1 ? p + (q - p) * u + (r - p) * v : t + (r - t) * (1 - u) + (q - t) * (1 - v);
  };
  return {
    info: { ...info, x0, z0, cell, places: [], borders: [], labels: [], shrink: 4 / S }, size,
    contains: (x: number, z: number) => x >= x0 && z >= z0 && x <= x0 + size && z <= z0 + size,
    heightAt: (x: number, z: number) => sample(height, x, z, sea - 20),
    coastAt: (x: number, z: number) => sample(coast, x, z, -5000),
    abroadAt: () => false,
  } as unknown as KuwaitMap;
}

/** A stand-in for the page's canvas (the Kit draws its signs' lettering into one). */
export function fakeCanvas(): void {
  const ctx: object = new Proxy({}, { get: (_t, k) => (k === "canvas" ? undefined : () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 })), set: () => true });
  const el = () => ({ width: 0, height: 0, getContext: () => ctx, style: {}, addEventListener: () => {}, removeEventListener: () => {} });
  vi.stubGlobal("document", { createElement: el, createElementNS: el });
  vi.stubGlobal("location", { search: "" });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
}

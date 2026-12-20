import type { Road } from "../../world/traffic/roads";
import type { ChallengeWorld, MapMarks } from "./routes";

/**
 * A snapshot of the map's data the challenges and viewpoints are laid from (the roads round the
 * routes, the spots and places, the country's ground round Mutla Ridge), for the tests to lay the
 * same courses on (tests/fixtures/challenge-world.json; made in development with
 * `playground.challenges.fixture()` in the browser's console).
 */

export interface GridData { n: number; x0: number; z0: number; cell: number; i0: number; j0: number; w: number; h: number; height: number[]; coast: number[]; abroad: number[] }

export interface Fixture extends MapMarks {
  roads: { n?: string; k: Road["kind"]; w: number; o: boolean; y?: number; ys?: number[]; p: number[] }[];
  /** the country's ground grid round the desert routes (its own samples, as the game has them) */
  ground: GridData;
  /** the city's own square: x0, z0, size (no desert ground there) */
  city: [number, number, number];
}

/** the areas the routes lie in: x0, z0, x1, z1 */
export const AREAS: [number, number, number, number][] = [
  [14150, -700, 16800, 1500],
  [12600, -5000, 14600, 700],
];
export const DESERT: [number, number, number, number] = [5600, -4600, 10400, -600];

const r1 = (v: number) => Math.round(v * 10) / 10;

/** Make a snapshot (development: from the running game). */
export function makeFixture(roads: Road[], marks: MapMarks, country: { info: { n: number; x0: number; z0: number; cell: number }; height: Float32Array; coast: Float32Array; abroadAt(x: number, z: number): boolean }, city: [number, number, number]): Fixture {
  const inside = (r: Road) => r.pts.some(([x, z]) => AREAS.some(([x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1));
  const { n, x0, z0, cell } = country.info;
  const i0 = Math.floor((DESERT[0] - x0) / cell), j0 = Math.floor((DESERT[1] - z0) / cell);
  const w = Math.ceil((DESERT[2] - DESERT[0]) / cell) + 2, h = Math.ceil((DESERT[3] - DESERT[1]) / cell) + 2;
  const height: number[] = [], coast: number[] = [], abroad: number[] = [];
  for (let j = j0; j < j0 + h; j++) for (let i = i0; i < i0 + w; i++) {
    height.push(Math.round(country.height[j * n + i]! * 100) / 100);
    coast.push(Math.round(country.coast[j * n + i]!));
    abroad.push(country.abroadAt(x0 + i * cell, z0 + j * cell) ? 1 : 0);
  }
  return {
    roads: roads.filter(inside).map(r => ({ n: r.name, k: r.kind, w: r.width, o: r.oneWay, y: r.y, ys: r.ys?.map(r1), p: r.pts.flatMap(([x, z]) => [r1(x), r1(z)]) })),
    spots: marks.spots.map(s => ({ name: s.name, x: r1(s.x), y: r1(s.y), z: r1(s.z), heading: Math.round(s.heading * 1000) / 1000 })),
    places: marks.places.map(p => ({ name: p.name, x: r1(p.x), z: r1(p.z) })),
    marks: marks.marks,
    ground: { n, x0, z0, cell, i0, j0, w, h, height, coast, abroad },
    city,
  };
}

/** The map a snapshot holds, as the challenges see it. */
export function fixtureWorld(f: Fixture): ChallengeWorld {
  const g = f.ground;
  const sample = (a: number[], x: number, z: number, outside: number) => {
    const fx = (x - g.x0) / g.cell - g.i0, fz = (z - g.z0) / g.cell - g.j0;
    if (fx < 0 || fz < 0 || fx >= g.w - 1 || fz >= g.h - 1) return outside;
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * g.w + i;
    const p = a[k]!, q = a[k + 1]!, r = a[k + g.w]!, t = a[k + g.w + 1]!;
    return u + v <= 1 ? p + (q - p) * u + (r - p) * v : t + (r - t) * (1 - u) + (q - t) * (1 - v);
  };
  const [cx, cz, cs] = f.city;
  const inCity = (x: number, z: number) => x >= cx && z >= cz && x <= cx + cs && z <= cz + cs;
  const roads: Road[] = f.roads.map(r => {
    const pts: [number, number][] = [];
    for (let i = 0; i + 1 < r.p.length; i += 2) pts.push([r.p[i]!, r.p[i + 1]!]);
    return { pts, width: r.w, lanes: 1, oneWay: r.o, kind: r.k, speed: 10, y: r.y, ys: r.ys, name: r.n };
  });
  return {
    roads,
    height: (x, z) => (inCity(x, z) ? 0 : sample(g.height, x, z, -1)),
    dry: (x, z) => {
      if (inCity(x, z)) return true;
      const fx = Math.round((x - g.x0) / g.cell) - g.i0, fz = Math.round((z - g.z0) / g.cell) - g.j0;
      if (fx < 0 || fz < 0 || fx >= g.w || fz >= g.h) return false;
      return sample(g.coast, x, z, -1) > 2 && !g.abroad[fz * g.w + fx];
    },
    spots: f.spots, places: f.places, marks: f.marks,
  };
}

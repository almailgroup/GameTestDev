/** The HIMARS' map of empty desert (src/world/real/military/desert.ts): made from all the game's data, and as it's shipped. */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { CELL, Desert } from "../src/world/real/military/desert";
import { BASE } from "../src/world/real/military/base/layout";
import { RANGE } from "../src/world/real/military/range";
import { decodeBuildings } from "../src/world/real/blocks";
import { decodeInfra } from "../src/world/real/infra/data";
import { abroadFrom } from "../src/world/real/realMap";
import { PADS } from "../src/world/real/sitePads";
import { allSites, footCentre, footRadius } from "../src/world/real/sites";
import { decodeOverview, decodeTile } from "../src/world/real/tiles";

const DIR = "public/assets/real/", OUT = `${DIR}desert.bin`, X0 = -140000, Z0 = -88000, N = 1080, M = 915;
/** how far off each of them it stays, m */
const OFF = { road: 400, building: 900, area: 500, farm: 700, infra: 350, coast: 1000, border: 2000, site: 1200, base: 5000, place: 1500 };
type R = readonly number[];
const json = (f: string) => JSON.parse(readFileSync(DIR + f, "utf8"));
/** where there's a name of somewhere people live or go (a locality's a name in the desert) */
const towns = (): [number, number][] => (json("map.json").places as [string, string, string, string, number, number, number, number][]).filter(p => p[0] !== "locality").map(p => [p[5], p[6]]);
const inRing = (x: number, z: number, r: R): boolean => { let q = false; for (let k = 0, j = r.length - 2; k < r.length; j = k, k += 2) if ((r[k + 1]! > z) !== (r[j + 1]! > z) && x < r[k]! + (r[j]! - r[k]!) * (z - r[k + 1]!) / (r[j + 1]! - r[k + 1]!)) q = !q; return q; };

function make(): Desert {
  const c = new Uint8Array(N * M).fill(1), I = json("index.json"), map = json("map.json");
  const spot = (x: number, z: number, r: number): void => { r += CELL * 0.71; for (let j = Math.max(0, Math.floor((z - r - Z0) / CELL)); j <= Math.min(M - 1, (z + r - Z0) / CELL); j++) for (let i = Math.max(0, Math.floor((x - r - X0) / CELL)); i <= Math.min(N - 1, (x + r - X0) / CELL); i++) if (c[j * N + i] && Math.hypot(X0 + (i + 0.5) * CELL - x, Z0 + (j + 0.5) * CELL - z) <= r) c[j * N + i] = 0; };
  const line = (ax: number, az: number, bx: number, bz: number, r: number): void => { const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 150)); for (let k = 0; k <= n; k++) spot(ax + (bx - ax) * k / n, az + (bz - az) * k / n, r); };
  const fill = (r: R, off: number): void => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let k = 0; k < r.length; k += 2) { x0 = Math.min(x0, r[k]!); x1 = Math.max(x1, r[k]!); z0 = Math.min(z0, r[k + 1]!); z1 = Math.max(z1, r[k + 1]!); const q = (k + 2) % r.length; line(r[k]!, r[k + 1]!, r[q]!, r[q + 1]!, off); }
    for (let j = Math.max(0, Math.floor((z0 - Z0) / CELL)); j <= Math.min(M - 1, (z1 - Z0) / CELL); j++) for (let i = Math.max(0, Math.floor((x0 - X0) / CELL)); i <= Math.min(N - 1, (x1 - X0) / CELL); i++) if (c[j * N + i] && inRing(X0 + (i + 0.5) * CELL, Z0 + (j + 0.5) * CELL, r)) c[j * N + i] = 0;
  };
  // over the border, in the sea, on the islands
  const abroad = abroadFrom(I.borders, map.land)!, main = [...map.land as R[]].sort((a, b) => b.length - a.length)[0]!;
  const dry = new Uint8Array(N * M); for (let j = 0; j < M; j++) { const z = Z0 + (j + 0.5) * CELL, xs: number[] = []; for (let k = 0, q = main.length - 2; k < main.length; q = k, k += 2) if ((main[k + 1]! > z) !== (main[q + 1]! > z)) xs.push(main[k]! + (main[q]! - main[k]!) * (z - main[k + 1]!) / (main[q + 1]! - main[k + 1]!)); xs.sort((a, b) => a - b); for (let s = 0; s + 1 < xs.length; s += 2) for (let i = Math.max(0, Math.ceil((xs[s]! - X0) / CELL - 0.5)); i < N && X0 + (i + 0.5) * CELL < xs[s + 1]!; i++) dry[j * N + i] = 1; }
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) if (!dry[j * N + i] || abroad(X0 + (i + 0.5) * CELL, Z0 + (j + 0.5) * CELL)) c[j * N + i] = 0;
  for (const r of map.land as R[]) for (let k = 0; k < r.length; k += 2) { const q = (k + 2) % r.length; if (Math.abs(r[k]!) < 1.3e5) line(r[k]!, r[k + 1]!, r[q]!, r[q + 1]!, OFF.coast); }
  for (const l of I.borders as [number, number][][]) for (let k = 0; k + 1 < l.length; k++) line(...l[k]!, ...l[k + 1]!, OFF.border);
  for (const f of readdirSync(`${DIR}tiles`)) { const t = decodeTile(readFileSync(`${DIR}tiles/${f}`)); for (const r of t.roads) for (let k = 0; k + 1 < r.pts.length; k++) line(r.pts[k]![0], r.pts[k]![1], r.pts[k + 1]![0], r.pts[k + 1]![1], OFF.road); for (const a of t.areas) if (a.ring.length > 1) fill(a.ring.flatMap(p => [p[0], p[1]]), OFF.area); }
  for (const f of readdirSync(`${DIR}buildings`)) if (f.endsWith(".bin")) for (const b of decodeBuildings(readFileSync(`${DIR}buildings/${f}`)).buildings) for (const p of b.ring.length ? b.ring : b.lot ?? []) spot(p[0], p[1], OFF.building);
  for (const f of readdirSync(`${DIR}infra`)) if (f.endsWith(".bin")) { const t = decodeInfra(readFileSync(`${DIR}infra/${f}`)); for (const p of [...t.pylons, ...t.props]) spot(p.x, p.z, OFF.infra); for (const s of [...t.spans, ...t.walls, ...t.pipes]) line(s.ax, s.az, s.bx, s.bz, OFF.infra); }
  for (const r of [...map.farms, ...map.parks] as R[]) fill(r, OFF.farm);
  for (const [x, z] of towns()) spot(x, z, OFF.place);
  for (const s of allSites(decodeOverview(readFileSync(`${DIR}overview.bin`)).roads as never, I.borders)) if (!s.id.startsWith("range")) { const [x, z] = footCentre(s); spot(x, z, footRadius(s) + OFF.site); }
  for (const p of PADS) if (!String(p[0]).startsWith("range")) spot(p[1], p[2], Math.hypot(p[4], p[5]) + OFF.site); spot(BASE.x, BASE.z, OFF.base);
  // (pockets between things, smaller than some 10 km², aren't open desert)
  const seen = new Uint8Array(N * M); for (let q = 0; q < c.length; q++) if (c[q] && !seen[q]) { const all = [q]; seen[q] = 1; for (let k = 0; k < all.length; k++) { const o = all[k]!, i = o % N; for (const [e, ok] of [[o - 1, i > 0], [o + 1, i < N - 1], [o - N, o >= N], [o + N, o + N < c.length]] as const) if (ok && c[e] && !seen[e]) { seen[e] = 1; all.push(e); } } if (all.length < 250) for (const o of all) c[o] = 0; }
  return new Desert(X0, Z0, N, M, c);
}

it("the shipped map of empty desert is what all of the game's data makes it", () => {
  const d = make(), b = d.bytes(); if (process.env.UPDATE_DESERT) writeFileSync(OUT, b);
  expect(existsSync(OUT)).toBe(true); expect(Buffer.compare(Buffer.from(b), readFileSync(OUT))).toBe(0); expect(Desert.read(readFileSync(OUT)).cells).toEqual(d.cells);
}, 240_000);
it("no town, street, the sea nor anywhere over the border; but the range and open desert are", () => {
  const d = Desert.read(readFileSync(OUT)); expect(towns().length).toBeGreaterThan(200); for (const [x, z] of towns()) expect(d.has(x, z)).toBe(false);
  for (const [x, z] of [[0, 0], [BASE.x, BASE.z], [30000, 0], [-139000, 80000], [15000, 30000]] as const) expect(d.has(x, z)).toBe(false);
  expect(d.has(RANGE.x, RANGE.z)).toBe(true); expect(d.has(1e7, 0)).toBe(false);
});

import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decodeBuildings, type RealBuilding } from "../src/world/real/blocks";
import { toWorld } from "../src/world/real/geo";

/**
 * Real-size Kuwait's homes: villas where Kuwait has villas and blocks of flats where it has those
 * (tools/kuwait/housing.py decides it, street block by street block). The shipped tiles
 * (public/assets/real/buildings/) against the suburbs' and blocks' real outlines
 * (assets-src/maps/real/osm-blocks.json.gz), the table of which suburbs have investment land and which
 * blocks its sources name (housing.json), and the civil register's own counts of houses and of blocks of
 * flats.
 *
 * So far for the areas rebuilt with it: Jabriya, Salmiya, Hawalli, Farwaniya and the city. The checks over
 * the whole country come with the rest of the tiles.
 */
const DIR = "public/assets/real/buildings/";
const SRC = "assets-src/maps/real/";

type P = [number, number];
interface District { name: string; no: number; rings: P[][]; box: [number, number, number, number]; area: number }
interface Suburb {
  name: string; flats?: boolean | "tagged"; storeys?: [number, number]; flats_blocks?: number[]; villa_blocks?: number[];
  private_land?: boolean; use?: string; sources: string[]; note?: string;
}
interface Table {
  sources: Record<string, { title: string; url: string; says: string; read: string }>;
  register: { houses: number; flats_buildings: number; flats_buildings_by_governorate: { Hawalli: number } };
  suburbs: Suburb[];
}
interface Home { b: RealBuilding; x: number; z: number; area: number; suburb: string; block: number }

const table = JSON.parse(readFileSync(SRC + "housing.json", "utf8")) as Table;
const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as { tiles: [number, number, number, number][] };

const shoelace = (r: P[]): number => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j]![0] * r[i]![1] - r[i]![0] * r[j]![1];
  return Math.abs(a / 2);
};
const middle = (r: P[]): P => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
function inside(x: number, z: number, r: P[]): boolean {
  let c = false;
  for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
    const [xa, za] = r[a]!, [xb, zb] = r[b]!;
    if ((za > z) !== (zb > z) && x < ((xb - xa) * (z - za)) / (zb - za) + xa) c = !c;
  }
  return c;
}
/** ways joined end to end into closed rings */
function join(ways: P[][]): P[][] {
  const left = ways.map(w => [...w]), out: P[][] = [];
  const same = (a: P, b: P): boolean => a[0] === b[0] && a[1] === b[1];
  while (left.length) {
    let r = left.shift()!;
    for (let grown = true; grown && !same(r[0]!, r[r.length - 1]!);) {
      grown = false;
      for (let k = 0; k < left.length; k++) {
        const w = left[k]!, end = r[r.length - 1]!, start = r[0]!;
        if (same(w[0]!, end)) r = [...r, ...w.slice(1)];
        else if (same(w[w.length - 1]!, end)) r = [...r, ...[...w].reverse().slice(1)];
        else if (same(w[w.length - 1]!, start)) r = [...w, ...r.slice(1)];
        else if (same(w[0]!, start)) r = [...[...w].reverse(), ...r.slice(1)];
        else continue;
        left.splice(k, 1);
        grown = true;
        break;
      }
    }
    if (r.length >= 4) out.push(r);
  }
  return out;
}
function districts(): { suburbs: District[]; blocks: District[] } {
  type Way = { role: string; geometry: { lat: number; lon: number }[] };
  const d = JSON.parse(gunzipSync(readFileSync(SRC + "osm-blocks.json.gz")).toString("utf8")) as {
    elements: { tags: Record<string, string>; members: Way[] }[];
  };
  const suburbs: District[] = [], blocks: District[] = [];
  for (const e of d.elements) {
    const lvl = e.tags["admin_level"], block = lvl === "7" || e.tags["place"] === "neighbourhood";
    if (!block && lvl !== "6") continue;
    const rings = join(e.members.filter(m => m.role !== "inner" && m.geometry.length > 1).map(m => m.geometry.map(p => toWorld(p.lat, p.lon))));
    if (!rings.length) continue;
    const xs = rings.flat().map(p => p[0]), zs = rings.flat().map(p => p[1]);
    const name = e.tags["name:en"] ?? "";
    const m = /(\d+)\s*[A-Da-d]?\s*$/.exec(name);
    (block ? blocks : suburbs).push({
      name, no: m ? Number(m[1]) : 0, rings, area: rings.reduce((s, r) => s + shoelace(r), 0),
      box: [xs.reduce((a, b) => Math.min(a, b)), zs.reduce((a, b) => Math.min(a, b)), xs.reduce((a, b) => Math.max(a, b)), zs.reduce((a, b) => Math.max(a, b))],
    });
  }
  // (the smallest that holds a point says)
  suburbs.sort((a, b) => a.area - b.area);
  blocks.sort((a, b) => a.area - b.area);
  return { suburbs, blocks };
}
const holds = (d: District, x: number, z: number): boolean =>
  x >= d.box[0] && x <= d.box[2] && z >= d.box[1] && z <= d.box[3] && d.rings.some(r => inside(x, z, r));

const homes: Home[] = [];
const all: Home[] = [];
const bySuburb = new Map<string, Home[]>();

beforeAll(() => {
  const { suburbs, blocks } = districts();
  // the suburbs that reach into each tile, so a building is only tried against those
  const cell = (list: District[], i: number, j: number): District[] =>
    list.filter(d => d.box[0] < (i + 1) * 1000 && d.box[2] > i * 1000 && d.box[1] < (j + 1) * 1000 && d.box[3] > j * 1000);
  for (const [i, j] of index.tiles) {
    const s = cell(suburbs, i, j), k = cell(blocks, i, j);
    for (const b of decodeBuildings(readFileSync(`${DIR}${i}_${j}.bin`)).buildings) {
      if (!s.length || b.ring.length < 3) continue;
      const [x, z] = middle(b.ring);
      const h: Home = {
        b, x, z, area: shoelace(b.ring), suburb: s.find(d => holds(d, x, z))?.name ?? "", block: k.find(d => holds(d, x, z))?.no ?? 0,
      };
      all.push(h);
      if (!bySuburb.has(h.suburb)) bySuburb.set(h.suburb, []);
      bySuburb.get(h.suburb)!.push(h);
      if (b.kind === "villa" || b.kind === "apartment") homes.push(h);
    }
  }
}, 120_000);

const flats = (l: Home[]): number => l.filter(h => h.b.kind === "apartment").length;
const share = (l: Home[]): number => flats(l) / Math.max(1, l.length);
const homesIn = (suburb: string, blocks?: number[]): Home[] => homes.filter(h => h.suburb === suburb && (!blocks || blocks.includes(h.block)));

describe("real Kuwait's villas and flats", () => {
  it("has a source for every suburb in its table", () => {
    for (const s of table.suburbs) {
      expect(s.sources.length, s.name).toBeGreaterThan(0);
      for (const q of s.sources) expect(table.sources[q], `${s.name}: ${q}`).toBeDefined();
      expect(bySuburb.has(s.name) || ["Free Zone - Phaze 2", "South Khaitan"].includes(s.name), `${s.name} has buildings`).toBe(true);
    }
    for (const [k, s] of Object.entries(table.sources)) {
      expect(s.url, k).toMatch(/^https:\/\//);
      expect(s.read, k).toBeTruthy();
    }
  });

  it("gives Jabriya both: flats in blocks 1 and 3, villas in the others", () => {
    const inv = homesIn("Jabriya", [1, 3]), rest = homesIn("Jabriya", [5, 6, 7, 8, 9, 10, 11, 12]);
    console.log(`Jabriya: blocks 1 and 3 ${flats(inv)} flats of ${inv.length} homes; the others ${flats(rest)} of ${rest.length}`);
    expect(inv.length).toBeGreaterThan(250);
    expect(rest.length).toBeGreaterThan(2500);
    expect(share(inv)).toBeGreaterThan(0.95);
    expect(share(rest)).toBeLessThan(0.005);
    // five to nine storeys (a few more where OSM has them counted)
    const lv = inv.filter(h => h.b.kind === "apartment").map(h => h.b.levels).sort((a, b) => a - b);
    expect(lv[Math.floor(lv.length * 0.05)]).toBeGreaterThanOrEqual(5);
    expect(lv[Math.floor(lv.length * 0.95)]).toBeLessThanOrEqual(10);
  });

  it("has the towns' mix of the two as the land's prices and the heights say", () => {
    // [suburb, at least, at most]: the share of flats among the homes
    const bounds: [string, number, number][] = [
      ["Hawally", 0.75, 1], ["Salmiya", 0.75, 0.95], ["Farwaniya", 0.8, 1], ["Bnaid Al Qar", 0.8, 1], ["Jabriya", 0.05, 0.15],
    ];
    const got = bounds.map(([n]) => `${n} ${(100 * share(homesIn(n))).toFixed(0)}% of ${homesIn(n).length}`).join(", ");
    console.log(got);
    for (const [name, lo, hi] of bounds) {
      expect(share(homesIn(name)), name).toBeGreaterThanOrEqual(lo);
      expect(share(homesIn(name)), name).toBeLessThanOrEqual(hi);
    }
  });

  it("stays within the tiles' budgets", () => {
    let bytes = 0, biggest = 0;
    for (const [, , size] of index.tiles) { bytes += size; biggest = Math.max(biggest, size); }
    console.log(`tiles ${index.tiles.length}, ${(bytes / 1e6).toFixed(1)} MB, the biggest ${(biggest / 1000).toFixed(0)} kB`);
    expect(bytes).toBeLessThan(22e6);
    expect(biggest).toBeLessThan(90_000);
  });
});

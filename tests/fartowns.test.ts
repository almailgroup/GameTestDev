import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, statSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decodeTowns, encodeTowns, heightOf, openBox, packHeight, type TownBox } from "../src/world/real/far/towns";
import { REACH, shareAt, stretch } from "../src/world/real/far/FarTowns";

const FILE = "public/assets/far/far-towns.bin";
const open = () => decodeTowns(new Uint8Array(gunzipSync(readFileSync(FILE))));

describe("the towns from the air", () => {
  it("a box is the same out of its eight bytes as into them", () => {
    const boxes: TownBox[] = [{ x: 12.5, z: 999.5, a: 9, b: 6.5, turn: 0.7, h: 11, wall: 31, roof: 15 }, { x: 500, z: 0, a: 60, b: 20, turn: 3, h: 412, wall: 0, roof: 3 }, { x: 1, z: 2, a: 3, b: 4, turn: -0.2, h: 4.5, wall: 7, roof: 0 }];
    const t = decodeTowns(encodeTowns({ walls: Array.from({ length: 96 }, (_, k) => k), roofs: Array.from({ length: 48 }, (_, k) => 200 - k), tiles: [{ i: -3, j: 7, low: 1, tall: 1 }, { i: 4, j: -90, low: 1, tall: 0 }], boxes }));
    expect(t.tiles).toEqual([{ i: -3, j: 7, low: 1, tall: 1, first: 0 }, { i: 4, j: -90, low: 1, tall: 0, first: 2 }]); expect(t.walls[95]).toBe(95); expect(t.roofs[0]).toBe(200);
    boxes.forEach((b, k) => {
      const q = openBox(t.words[k * 2]!, t.words[k * 2 + 1]!); for (const p of ["x", "z", "a", "b", "wall", "roof"] as const) expect(q[p]).toBe(b[p]);
      expect(Math.abs(Math.sin(q.turn - b.turn))).toBeLessThan(0.013); expect(Math.abs(q.h - b.h)).toBeLessThanOrEqual(2);
    });
    for (let v = 1; v < 256; v++) expect(packHeight(heightOf(v))).toBe(v);
  });

  it("a file that's cut short is not taken", () => expect(() => decodeTowns(new Uint8Array(gunzipSync(readFileSync(FILE))).slice(0, -5))).toThrow());

  it("the country's in it, small enough to fetch when somebody gets into a plane", () => {
    expect(existsSync(FILE)).toBe(true); expect(statSync(FILE).size).toBeLessThan(3_500_000);
    const t = open(); expect(t.count).toBeGreaterThan(300000); expect(t.tiles.length).toBeGreaterThan(2000);
    let tallest = 0; for (const q of t.tiles) for (let k = 0; k < q.low + q.tall; k++) { const b = openBox(t.words[(q.first + k) * 2]!, t.words[(q.first + k) * 2 + 1]!); if (k < q.low !== b.h < 15 && b.h > 40 && k < q.low) throw new Error(`a tower among the low ones: ${q.i} ${q.j}`); tallest = Math.max(tallest, b.h); }
    expect(tallest).toBeGreaterThan(200);
  });

  it("stretches that meet are sent as one; the small ones thin out, never the big ones", () => {
    const l: number[] = []; let n = stretch(l, 0, 10, 5); n = stretch(l, n, 15, 5); n = stretch(l, n, 30, 0); n = stretch(l, n, 40, 2); expect(l.slice(0, n)).toEqual([10, 10, 40, 2]);
    expect(shareAt(0.3)).toBe(1); expect(shareAt(1)).toBeCloseTo(0.25); expect(REACH.phone.box).toBeLessThan(REACH.desktop.box);
  });
});

describe("the land from the air", () => {
  it("its picture and its lights go on past every street and region of the map: nothing at its edge to be drawn out in lines", () => {
    const [land] = JSON.parse(readFileSync("src/world/real/far/pictures.json", "utf8")) as { x0: number; z0: number; x1: number; z1: number }[], index = JSON.parse(readFileSync("public/assets/real/index.json", "utf8")) as { tiles: number[][]; regions: { ring: [number, number][] }[] };
    for (const [i, j, , roads] of index.tiles) if (roads! > 0 && i! * 1000 > -140000 && i! * 1000 < 84000) { expect(j! * 1000).toBeGreaterThan(land!.z0 + 5000); expect(j! * 1000).toBeLessThan(land!.z1); }
    for (const r of index.regions) for (const [x, z] of r.ring) { expect(x).toBeGreaterThan(land!.x0); expect(x).toBeLessThan(land!.x1); expect(z).toBeGreaterThan(land!.z0 + 5000); expect(z).toBeLessThan(land!.z1); }
  });
});

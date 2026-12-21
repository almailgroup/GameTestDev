import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildPlaceNames, declutter, flyAlpha, flyReach, landmarkNames, mapShows, placeNames, tierOf, type LabelBox, type MapData, type RawPlace, type Tier } from "../src/world/real/places";
import { allSites } from "../src/world/real/sites";
import { KIND_COLOUR } from "../src/world/real/realMap";
import { toWorld } from "../src/world/real/geo";

/**
 * Real-size Kuwait's place names (places.ts, map.json from tools/kuwait/build_map.py): which name
 * of OSM's shows in English and in Arabic, how important each place is, each place once, when
 * each shows (in hover mode by distance and height, on the map by zoom), and the declutter that
 * keeps names off each other; and the land's outline the map draws the coast from.
 */
const data = JSON.parse(readFileSync("public/assets/real/map.json", "utf8")) as MapData;
const names = buildPlaceNames(data.places);
const find = (en: string) => names.filter(n => n.en === en);

describe("which names", () => {
  it("takes name:en and name:ar, else name in whichever script it's in", () => {
    expect(placeNames("السالمية", "Salmiya", "السالمية")).toEqual({ en: "Salmiya", ar: "السالمية" });
    expect(placeNames("Al Khiran", "Al Khiran", "")).toEqual({ en: "Al Khiran", ar: "" });
    expect(placeNames("حي الفاروق", "", "")).toEqual({ en: "", ar: "حي الفاروق" });
    expect(placeNames("الدوحة", "Doha", "")).toEqual({ en: "Doha", ar: "الدوحة" });
    // (a name:en written in Arabic, as OSM has for Umm Al-Namil, is the Arabic name)
    expect(placeNames("Umm Al-Namil", "جزيرة أم النمل", "")).toEqual({ en: "Umm Al-Namil", ar: "جزيرة أم النمل" });
    expect(placeNames("", "NA", "")).toBeNull();
    expect(placeNames("", "", "")).toBeNull();
  });

  it("ranks the places: governorates, cities, towns and big suburbs, suburbs, areas", () => {
    expect(tierOf("state", 0, 0, true)).toBe(0);
    expect(tierOf("city", 0, 600000, true)).toBe(1);
    // (a block's outline tagged city is a suburb)
    expect(tierOf("city", 900, 0, false)).toBe(3);
    expect(tierOf("town", 0, 0, true)).toBe(2);
    expect(tierOf("suburb", 0, 309960, true)).toBe(2);
    expect(tierOf("suburb", 0, 20000, true)).toBe(3);
    expect(tierOf("island", 9000, 0, false)).toBe(2);
    expect(tierOf("neighbourhood", 0, 0, true)).toBe(4);
    expect(tierOf("country", 0, 0, true)).toBeNull();
    expect(tierOf("square", 0, 0, true)).toBeNull();
  });

  it("has Kuwait's cities, governorates, suburbs and islands from OSM, each once, with their Arabic names", () => {
    const city = find("Kuwait City");
    expect(city).toHaveLength(1);
    expect(city[0]).toMatchObject({ tier: 1, ar: "مدينة الكويت" });
    const [cx, cz] = toWorld(29.3797, 47.9734);
    expect(Math.hypot(city[0]!.x - cx, city[0]!.z - cz)).toBeLessThan(50);
    for (const g of ["Capital", "Hawalli", "Farwaniya", "Mubarak Al-Kabeer", "Ahmadi", "Jahra"]) expect(find(`${g} Governorate`)[0]?.tier).toBe(0);
    expect(find("Salmiya")[0]).toMatchObject({ tier: 2, ar: "السالمية" });
    expect(find("Hawally")[0]?.tier).toBe(2);
    for (const s of ["Jabriya", "Rumaithiya", "Kaifan", "Shuwaikh Industrial", "Mangaf", "Fahaheel"]) expect(find(s)).toHaveLength(1);
    // (Failaka and Bubiyan once each, though OSM has Bubiyan in a dozen pieces)
    expect(find("Failaka Island")).toHaveLength(1);
    expect(find("Bubyan Island")).toHaveLength(1);
    // (no numbered blocks, no units of a work camp)
    expect(names.filter(n => /^(block|unit)\b|قطعة/i.test(n.en + n.ar))).toEqual([]);
    expect(names.filter(n => n.tier === 4 && /\d/.test(n.en))).toEqual([]);
    // every name is OSM's own: an English name in Latin letters, an Arabic one in Arabic
    for (const n of names) {
      expect(n.en || n.ar).toBeTruthy();
      if (n.en) expect(n.en).not.toMatch(/[\u0600-\u06ff]/);
      if (n.ar) expect(n.ar).toMatch(/[\u0600-\u06ff]/);
    }
  });

  it("over a border, only the cities and towns", () => {
    const raw: RawPlace[] = [["city", "أم قصر", "Umm Qasr", "أم قصر", 107620, 0, -70000, 0], ["village", "حي الزهراء", "", "", 0, 10, -70010, 0], ["suburb", "الجابرية", "Jabriya", "", 0, 5000, 5000, 0]];
    const out = buildPlaceNames(raw, { abroadAt: (_x, z) => z < -60000 });
    expect(out.map(n => n.en || n.ar)).toEqual(["Umm Qasr", "Jabriya"]);
  });

  it("names the landmarks, less those a place already names", () => {
    const sites = allSites();
    const marks = landmarkNames(sites, KIND_COLOUR, names);
    expect(marks.find(m => m.en === "Kuwait Towers")).toMatchObject({ tier: 5, dot: KIND_COLOUR.landmark });
    expect(marks.find(m => m.en === "Al Hamra Tower")?.height).toBeGreaterThan(400);
    // (Kubbar's an OSM island already)
    expect(marks.find(m => m.en === "Kubbar Island")).toBeUndefined();
    expect(marks.filter(m => /^Desert camp|border$/.test(m.en))).toEqual([]);
  });
});

describe("when they show", () => {
  it("in hover mode: the cities from anywhere, the suburbs nearer, the areas lower down, the governorates high up", () => {
    expect(flyAlpha(1, 30000, 500)).toBe(1);
    expect(flyAlpha(1, 30000, 2500)).toBe(1);
    expect(flyAlpha(3, 2000, 500)).toBe(1);
    expect(flyAlpha(3, 2000, 2500)).toBe(1);
    expect(flyAlpha(3, 20000, 2500)).toBe(0);
    expect(flyAlpha(2, 20000, 2500)).toBe(1);
    expect(flyAlpha(3, 12000, 300)).toBe(0);
    expect(flyAlpha(0, 10000, 300)).toBe(0);
    expect(flyAlpha(0, 10000, 2500)).toBe(1);
    expect(flyAlpha(4, 800, 1200)).toBe(0);
    expect(flyAlpha(5, 900, 200)).toBe(1);
    // (a tower of the skyline from across the city; a two-storey museum only close)
    expect(flyAlpha(5, 4000, 500, 413)).toBe(1);
    expect(flyAlpha(5, 4000, 500, 8)).toBe(0);
    // the higher, the further the towns
    expect(flyReach(2, 2500)).toBeGreaterThan(flyReach(2, 500));
    // fading out towards the edge of the reach, never back in
    for (const tier of [1, 2, 3, 4, 5] as Tier[]) {
      let last = 1;
      for (let d = 0; d < 80000; d += 250) { const a = flyAlpha(tier, d, 400); expect(a).toBeLessThanOrEqual(last + 1e-9); last = a; }
      expect(last).toBe(0);
    }
  });

  it("on the map: zooming in brings in the smaller places", () => {
    const scales = [200, 100, 40, 20, 8, 2];
    const count = (t: Tier) => scales.filter(s => mapShows(t, s)).length;
    expect(count(1)).toBe(scales.length);
    expect(count(2)).toBeGreaterThan(count(3));
    expect(count(3)).toBeGreaterThan(count(4));
    expect(mapShows(0, 200)).toBe(true);
    expect(mapShows(0, 8)).toBe(false);
    expect(mapShows(3, 20)).toBe(true);
    expect(mapShows(3, 100)).toBe(false);
  });
});

describe("declutter", () => {
  const box = (x: number, y: number, w = 40, h = 16): LabelBox => ({ x0: x, y0: y, x1: x + w, y1: y + h });
  const overlap = (a: LabelBox, b: LabelBox, pad: number) => a.x0 - pad < b.x1 && a.x1 + pad > b.x0 && a.y0 - pad < b.y1 && a.y1 + pad > b.y0;

  it("keeps the first of two that overlap, and both of two apart", () => {
    expect(declutter([box(0, 0), box(20, 5)])).toEqual([0]);
    expect(declutter([box(0, 0), box(100, 0)])).toEqual([0, 1]);
    // (the more important's kept: they're given most important first)
    expect(declutter([box(20, 5), box(0, 0), box(200, 0)])).toEqual([0, 2]);
  });

  it("keeps them pad apart, clear of what's taken, and no more than max", () => {
    expect(declutter([box(0, 0), box(43, 0)], 4)).toEqual([0]);
    expect(declutter([box(0, 0), box(45, 0)], 4)).toEqual([0, 1]);
    expect(declutter([box(0, 0), box(100, 0)], 4, Infinity, [box(90, 4, 10, 4)])).toEqual([0]);
    expect(declutter([box(0, 0), box(100, 0), box(200, 0)], 4, 2)).toEqual([0, 1]);
  });

  it("leaves no two kept overlapping, however many (across the grid's cells)", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const boxes = Array.from({ length: 600 }, () => box(rnd() * 1800 - 300, rnd() * 1000 - 200, 20 + rnd() * 200, 12 + rnd() * 30));
    const keep = declutter(boxes, 3);
    expect(keep.length).toBeGreaterThan(30);
    for (let a = 0; a < keep.length; a++) for (let b = a + 1; b < keep.length; b++) expect(overlap(boxes[keep[a]!]!, boxes[keep[b]!]!, 3)).toBe(false);
    // and it's greedy: every one left out overlaps one kept before it
    const kept = new Set(keep);
    boxes.forEach((bx, i) => { if (!kept.has(i)) expect(keep.some(k => k < i && overlap(bx, boxes[k]!, 3))).toBe(true); });
  });
});

describe("the land's outline", () => {
  /** inside the outline: the rings' winding (nonzero, as the map's clip) */
  const inside = (x: number, z: number) => {
    let w = 0;
    for (const r of [...data.land, ...data.holes]) for (let k = 0, n = r.length / 2; k < n; k++) {
      const ax = r[2 * k]!, az = r[2 * k + 1]!, bx = r[(2 * k + 2) % r.length]!, bz = r[(2 * k + 3) % r.length]!;
      if ((az <= z) !== (bz <= z)) { const t = (z - az) / (bz - az); if (ax + t * (bx - ax) > x) w += bz > az ? 1 : -1; }
    }
    return w !== 0;
  };
  it("has the mainland and the islands, the city on land and the bay at sea", () => {
    expect(data.land.length).toBeGreaterThan(5);
    expect(inside(...toWorld(29.3727, 47.9758))).toBe(true);
    expect(inside(...toWorld(29.3361, 48.0763))).toBe(true);
    expect(inside(...toWorld(29.3375, 47.6581))).toBe(true);
    expect(inside(...toWorld(29.44, 48.33))).toBe(true);
    expect(inside(...toWorld(29.43, 47.85))).toBe(false);
    expect(inside(...toWorld(29.25, 48.3))).toBe(false);
  });
});

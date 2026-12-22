import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, statSync } from "node:fs";
import { CATEGORIES, MIX, MODELS, PARKED, pickModel, shares, mixOf, variantsOf, paintOf, type CatalogModel, type Category, type Mix } from "../src/world/traffic/catalog";
import { pickVehicle, parkedKind, VEHICLES } from "../src/world/traffic/vehicles";
import { classify, type Shape } from "../tools/model-cars/classify.mjs";
import { modelUrl } from "../src/world/traffic/modelCars";
import { licenceOf, readCatalog, thanksIn, versionOf } from "../tools/model-cars/catalog.mjs";
import { lookUp, TYPICAL } from "../tools/model-cars/specs.mjs";

/**
 * The vehicle catalog (src/world/traffic/catalog.json, written by tools/build-model-cars.mjs):
 * every model in it is there, credited and licensed to be shared; the traffic and the car parks
 * pick from it by category (a category with no model giving its share to the others); and the
 * build tool's classifier puts each model in the right category from its page and its shape.
 */

const DIR = "public/assets/vehicles";
const CREDITS = readFileSync(`${DIR}/CREDITS.md`, "utf8");
/** what only the tools know of each model: its page, its author and licence, the shape it was sorted by */
interface Known { id: string; uid: string; title: string; author: string; source: string; licence: { slug: string; name: string; nonCommercial: boolean }; credits?: string[]; meta?: object; classified?: { shape?: Shape }; categoryForced?: boolean }
const KNOWN = new Map((readCatalog("src/world/traffic/catalog.json").models as unknown as Known[]).map(m => [m.id, m]));

describe("the catalog", () => {
  it("lists at least the sixteen cars the game was given, each once", () => {
    expect(MODELS.length).toBeGreaterThanOrEqual(17);
    expect(new Set(MODELS.map(m => m.id)).size).toBe(MODELS.length);
    expect(new Set(MODELS.map(m => KNOWN.get(m.id)!.uid)).size).toBe(MODELS.length);
    for (const id of ["lc300", "qx80", "lx700h", "cybertruck", "gladiator", "ram-trx", "g63", "maybach", "express-van", "lc250", "raptor-r", "rav4", "escalade", "silverado", "raptor", "charger-hellcat", "f150"])
      expect(MODELS.some(m => m.id === id), id).toBe(true);
    for (const id of ["q5", "captiva", "x5", "avalon", "bronco", "is-f", "continental", "blazer-k5"]) expect(MODELS.some(m => m.id === id), id).toBe(true);
  });

  for (const m of MODELS) {
    it(`${m.id}: its files, its category, its real numbers, its credit`, () => {
      expect(CATEGORIES).toContain(m.category);
      expect(m.weight).toBeGreaterThan(0);
      for (const f of [m.file, m.phone, m.lods].filter(Boolean) as string[]) expect(existsSync(`${DIR}/${f}`), f).toBe(true);
      // (each file's address has the mark of what's in it now, so no browser keeps an old one past a deploy)
      for (const k of ["file", "phone", "lods"] as const) if (m[k]) expect(modelUrl(m, k), `${m[k]}: its mark in the catalog`).toContain(`${m[k]}?v=${versionOf(`${DIR}/${m[k]}`)}`);
      if (m.format === "model") {
        expect(m.lods && m.phone, "a traffic file and a phone's").toBeTruthy();
        // (the near file a few MB at most; the phone's and the traffic's smaller)
        expect(statSync(`${DIR}/${m.file}`).size).toBeLessThan(8_000_000);
        expect(statSync(`${DIR}/${m.phone!}`).size).toBeLessThanOrEqual(statSync(`${DIR}/${m.file}`).size);
        expect(statSync(`${DIR}/${m.lods!}`).size).toBeLessThan(800_000);
      }
      // real sizes and numbers
      expect(m.size.length).toBeGreaterThan(3.5);
      expect(m.size.length).toBeLessThan(6.5);
      expect(m.size.height).toBeGreaterThan(1.2);
      expect(m.wheels).toHaveLength(4);
      const zs = m.wheels.map(w => w[1]), base = Math.max(...zs) - Math.min(...zs);
      // (the model scaled to the real one's length: its wheelbase then within about 4 % of the real one's)
      expect(Math.abs(base - m.specs.wheelbase) / m.specs.wheelbase, "wheelbase as the real one's").toBeLessThan(0.04);
      // (the smallest: a small hatchback on 15-inch wheels, 77 kW and 1.1 t)
      expect(m.wheel.radius).toBeGreaterThan(0.29);
      expect(m.wheel.radius).toBeLessThan(0.5);
      expect(m.wheel.width, "as wide as a tyre").toBeGreaterThan(0.18);
      expect(m.wheel.width).toBeLessThan(0.37);
      expect(m.steer.at[0], "driven from the left").toBeGreaterThan(0.2);
      const s = m.specs;
      expect(s.kw).toBeGreaterThan(70);
      expect(s.nm).toBeGreaterThan(150);
      expect(s.kg).toBeGreaterThan(1000);
      expect(s.gears.length).toBeGreaterThanOrEqual(1);
      expect(s.top).toBeGreaterThan(120);
      expect(s.to100).toBeGreaterThan(2);
      expect(["4wd", "awd", "rwd", "fwd"]).toContain(s.drive);
      // credited, with a licence that lets a changed copy be shared; non-commercial ones said so
      const k = KNOWN.get(m.id)!;
      expect(["cc0", "by", "by-sa", "by-nc", "by-nc-sa"]).toContain(k.licence.slug);
      const row = CREDITS.split("\n").find(l => l.includes(m.file));
      expect(row, `${m.file} in CREDITS.md`).toBeTruthy();
      expect(row).toContain(k.author);
      expect(row).toContain(k.licence.name);
      expect(row).toContain(k.uid);
      if (k.licence.nonCommercial) expect(row).toMatch(/non-commercial/i);
      for (const t of k.credits ?? []) expect(row, "whom its page credits").toContain(t.replace(/https?:\/\/\S+/g, u => `<${u}>`));
      // …and in the file itself
      const b = readFileSync(`${DIR}/${m.file}`), extras = (JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as { asset: { extras?: Record<string, string> } }).asset.extras;
      expect(extras?.author, `${m.file} says who made it`).toContain(k.author);
      expect(extras?.source).toContain(k.uid);
      expect(extras?.license).toMatch(/creativecommons/);
      expect(extras?.title).toBe(k.title);
      // the game calls it by its kind, not its maker's name
      expect(m.label).not.toMatch(/toyota|lexus|infiniti|nissan|jeep|ram\b|mercedes|chevrolet|chevy|gmc|ford|cadillac|dodge|tesla|maybach|roush|mustang|bmw|porsche|hummer|sierra|malibu/i);
    });
  }
});

describe("the catalog's two halves", () => {
  it("the game's has only what the game reads: no page's words, no links", () => {
    const raw = readFileSync("src/world/traffic/catalog.json", "utf8");
    expect(raw).not.toMatch(/https?:|"meta"|"classified"|"title"|"author"|"tags"/);
    expect(raw.length).toBeLessThan(1500 * MODELS.length);
  });
  it("reads whom a page credits out of its description, and nothing else of it", () => {
    expect(thanksIn("A fine car.\n\n![](https://example.com/a.jpg)\nBased on a *Maker* 3d model\nCredits: https://example.com/a_b_c\nThe credits roll on.")).toEqual(["Based on a Maker 3d model", "Credits: https://example.com/a_b_c"]);
    expect(thanksIn(null)).toEqual([]);
  });
});

/** a few made-up models, for picking from */
const fake = (id: string, category: Category, weight = 1): CatalogModel => ({ ...MODELS.find(m => m.format === "model")!, id, category, weight });
const freq = (mix: Mix, models: readonly CatalogModel[], n = 20000) => {
  const out: Record<string, number> = {};
  for (let i = 0; i < n; i++) { const m = pickModel((i + 0.5) / n, mix, () => true, models); if (m) out[m.id] = (out[m.id] ?? 0) + 1 / n; }
  return out;
};

describe("picking by category", () => {
  it("picks the categories by their shares, then the models of each by their weights", () => {
    const models = [fake("a", "suv", 1), fake("b", "suv", 3), fake("c", "sedan"), fake("d", "pickup")];
    const f = freq({ suv: 50, sedan: 30, pickup: 20 }, models);
    expect(f.a).toBeCloseTo(0.125, 2);
    expect(f.b).toBeCloseTo(0.375, 2);
    expect(f.c).toBeCloseTo(0.3, 2);
    expect(f.d).toBeCloseTo(0.2, 2);
  });

  it("gives an empty category's share to the others (in proportion), and picks nothing from no models", () => {
    const models = [fake("a", "suv"), fake("c", "sedan")];
    const f = freq({ suv: 40, sedan: 40, bus: 20 }, models);
    expect(f.a).toBeCloseTo(0.5, 2);
    expect(f.c).toBeCloseTo(0.5, 2);
    expect(shares({ suv: 40, sedan: 40, bus: 20 }, () => true, models)).toEqual({ suv: 0.5, sedan: 0.5 });
    expect(pickModel(0.5, { bus: 1, truck: 1 }, () => true, models)).toBeNull();
    expect(pickModel(0.5, { suv: 1 }, () => false, models)).toBeNull();
    // (one not yet loaded: the rest of its category takes its turn)
    const g = freq({ suv: 1 }, [fake("a", "suv"), fake("b", "suv")].map(m => m), 1000);
    expect(Object.keys(g).sort()).toEqual(["a", "b"]);
    const h: Record<string, number> = {};
    for (let i = 0; i < 1000; i++) { const m = pickModel(i / 1000, { suv: 1 }, m => m.id !== "a", [fake("a", "suv"), fake("b", "suv")]); h[m!.id] = 1; }
    expect(Object.keys(h)).toEqual(["b"]);
  });

  it("puts buses and lorries only on the main roads and highways, Kuwait's mix on every road: mostly SUVs, pickups and saloons", () => {
    for (const road of ["street", "track"] as const) expect(MIX[road].bus ?? 0, road).toBe(0);
    expect(MIX.street.truck ?? 0).toBe(0);
    for (const road of ["highway", "main", "street"] as const) {
      const m = MIX[road], all = Object.values(m).reduce((a, b) => a + b!, 0);
      expect(((m.suv ?? 0) + (m.luxury_suv ?? 0) + (m.pickup ?? 0) + (m.sedan ?? 0)) / all, road).toBeGreaterThan(0.7);
      expect(m.taxi, road).toBeGreaterThan(0);
      expect(m.van, road).toBeGreaterThan(0);
    }
  });

  it("the traffic picks every model the catalog has, on a street, once loaded; none until then", () => {
    const seen = new Set<string>();
    for (let r = 0; r < 1; r += 0.0005) seen.add(pickVehicle(r, "street", () => true)!.name);
    for (const v of VEHICLES) expect(seen.has(v.name), v.name).toBe(true);
    expect(pickVehicle(0.3, "street", () => false)).toBeNull();
    // (only one in: every car's that one)
    for (let r = 0; r < 1; r += 0.01) expect(pickVehicle(r, "highway", id => id === "rav4")!.name).toBe("rav4");
  });

  it("parks what a place asks for: its category, or a mix; nothing where no model of it exists", () => {
    for (let s = 1; s < 200; s++) {
      expect(parkedKind("pickup", s)!.kind.category).toBe("pickup");
      expect(["suv", "luxury_suv", "pickup"]).toContain(parkedKind("desert", s)!.kind.category);
      expect(Object.keys(PARKED.car)).toContain(parkedKind("car", s)!.kind.category);
    }
    expect(parkedKind("bus", 1)).toBeNull();
    expect(mixOf("van")).toEqual({ van: 1 });
    // (the same place parks the same car every time)
    expect(parkedKind("car", 42)!.kind.name).toBe(parkedKind("car", 42)!.kind.name);
  });

  it("repaints only the ones that may be, its own paint the first look", () => {
    for (const m of MODELS) {
      expect(paintOf(m, 0)).toBeNull();
      if (!m.recolour) expect(variantsOf(m)).toBe(1);
      else expect(paintOf(m, 1)).toMatch(/^#/);
    }
  });
});

describe("the build tool's classifier", () => {
  it("puts every catalog model in its category from its page and its measured shape", () => {
    let n = 0;
    for (const m of MODELS) {
      const k = KNOWN.get(m.id)!;
      // (one whose kind was told by hand isn't the classifier's to get right)
      if (!k.meta || !k.classified?.shape || k.categoryForced) continue;
      n++;
      expect(classify(k.meta, k.classified.shape).category, m.id).toBe(m.category);
    }
    expect(n).toBeGreaterThanOrEqual(16);
  });

  it("from the shape alone: a pickup's bed, a van's flat roof, an SUV's, a saloon's", () => {
    for (const m of MODELS) {
      const shape = KNOWN.get(m.id)!.classified?.shape;
      if (!shape) continue;
      // (a full-size coupe stands as tall as a saloon: by its shape alone it is one)
      if (m.category === "coupe" && shape.height >= 1.33) { expect(classify({ name: "car" }, shape).category, m.id).toBe("sedan"); continue; }
      const want = m.category === "luxury_suv" ? "suv" : m.category;
      // (a full-size coupe stands as tall as a saloon: by its shape alone it is one)
      if (m.category === "coupe" && shape.height >= 1.33) { expect(classify({ name: "car" }, shape).category, m.id).toBe("sedan"); continue; }
      expect(classify({ name: "car" }, shape).category, m.id).toBe(want);
    }
  });

  /** made-up pages and shapes, one of each kind */
  const roof = (bed: boolean, flat: boolean) => Array.from({ length: 16 }, (_, i) => (bed && i < 5 ? 0.68 : flat ? (i < 13 ? 1 : 0.7) : i < 3 ? 0.75 : i < 10 ? 1 : 0.68));
  const CASES: [string, { name: string; tags?: string[]; description?: string }, Shape | null, string][] = [
    ["a motorbike", { name: "Kawasaki Ninja ZX-10R", tags: ["motorcycle", "bike"] }, { length: 2.1, height: 1.15, wheels: 2 }, "motorbike"],
    ["a bike by its wheels", { name: "Low poly vehicle" }, { length: 2.2, height: 1.2, wheels: 2 }, "motorbike"],
    ["a city bus", { name: "Mercedes Citaro city bus", tags: ["bus", "public-transport"] }, { length: 12, height: 3.1, wheels: 6, profile: roof(false, true) }, "bus"],
    ["a bus by its size", { name: "Vehicle 03" }, { length: 11.5, height: 3.2, wheels: 4, profile: roof(false, true) }, "bus"],
    ["a tanker", { name: "Water tanker truck", tags: ["truck", "tanker", "lorry"] }, { length: 8.5, height: 3.1, wheels: 6 }, "truck"],
    ["a cargo van", { name: "Ford Transit cargo van", tags: ["van"] }, { length: 5.5, height: 2.5, wheels: 4, profile: roof(false, true) }, "van"],
    ["a van by its shape", { name: "Delivery vehicle" }, { length: 5.3, height: 2.3, wheels: 4, profile: roof(false, true) }, "van"],
    ["a hatchback", { name: "2019 Volkswagen Golf GTI", tags: ["hatchback", "car"] }, { length: 4.26, height: 1.45, wheels: 4, profile: roof(false, false) }, "hatchback"],
    ["a sports car", { name: "Lamborghini Huracan", tags: ["supercar", "sportscar"] }, { length: 4.5, height: 1.17, wheels: 4, profile: roof(false, false) }, "coupe"],
    ["a taxi", { name: "Toyota Camry Taxi", tags: ["taxi", "sedan"] }, { length: 4.9, height: 1.45, wheels: 4, profile: roof(false, false) }, "taxi"],
    ["a saloon", { name: "2020 Toyota Camry", tags: ["sedan", "car"] }, { length: 4.88, height: 1.44, wheels: 4, profile: roof(false, false) }, "sedan"],
    ["a pickup", { name: "2016 Toyota Hilux double cab", tags: ["pickup"] }, { length: 5.3, height: 1.82, wheels: 4, profile: roof(true, false) }, "pickup"],
    ["a pickup by its bed", { name: "Car model" }, { length: 5.6, height: 1.9, wheels: 4, profile: roof(true, false) }, "pickup"],
    ["an SUV", { name: "Nissan Patrol Y62", tags: ["suv", "4x4"] }, { length: 5.17, height: 1.94, wheels: 4, profile: roof(false, false) }, "suv"],
    ["a luxury SUV", { name: "Range Rover 2023", tags: ["suv", "luxury"] }, { length: 5.05, height: 1.87, wheels: 4, profile: roof(false, false) }, "luxury_suv"],
    ["a crew cab isn't a taxi", { name: "Chevrolet Silverado crew cab", tags: ["truck"] }, { length: 5.9, height: 1.95, wheels: 4, profile: roof(true, false) }, "pickup"],
    ["the page alone", { name: "Toyota Land Cruiser Prado", tags: ["suv"] }, null, "suv"],
  ];
  for (const [what, meta, shape, want] of CASES) it(`knows ${what}`, () => expect(classify(meta, shape).category).toBe(want));
});

describe("the build tool's licences and real numbers", () => {
  it("takes only licences that let a changed copy be shared, and marks the non-commercial ones", () => {
    const of = (slug: string, label = "") => licenceOf({ license: { slug, label } });
    for (const s of ["cc0", "by", "by-sa", "by-nc", "by-nc-sa"]) expect(of(s).ok, s).toBe(true);
    for (const s of ["by-nd", "by-nc-nd", "st", "ed", ""]) expect(of(s).ok, s || "none").toBe(false);
    expect(of("by-nc-sa").nc).toBe(true);
    expect(of("by-nc-sa").sa).toBe(true);
    expect(of("by").nc).toBe(false);
    expect(licenceOf({ license: { label: "Standard" } }).ok).toBe(false);
    expect(licenceOf({ license: { label: "Editorial" } }).ok).toBe(false);
    expect(licenceOf({ license: { label: "CC Attribution-NonCommercial-ShareAlike" } }).slug).toBe("by-nc-sa");
    expect(licenceOf({ license: null }).ok).toBe(false);
  });

  it("knows the real numbers of a known make and model, and a kind's typical ones otherwise", () => {
    const g = lookUp({ name: "2025 Mercedes-Benz G-Class AMG G 63" }, "luxury_suv");
    expect(g.known).toBe(true);
    expect(g.kw).toBeGreaterThan(400);
    const r = lookUp({ name: "2024 Ford F-150 Raptor R" }, "pickup");
    expect(r.kw).toBeGreaterThan(500);
    const unknown = lookUp({ name: "Some van" }, "van");
    expect(unknown.known).toBe(false);
    expect(unknown.kw).toBe(TYPICAL.van!.kw);
    for (const c of CATEGORIES) expect(TYPICAL[c], c).toBeTruthy();
  });
});

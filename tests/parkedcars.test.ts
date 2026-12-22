import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { Kit } from "../src/world/kit/Kit";
import { CAR_SPOTS, clearCars } from "../src/world/env/carSpots";
import { VEHICLES, carLods, parked, vehicleKind } from "../src/world/traffic/vehicles";
import { MODELS } from "../src/world/traffic/catalog";
import { wheelGeometry } from "../src/world/traffic/wheels";
import { ParkedCars } from "../src/world/traffic/ParkedCars";
import { setModelSource } from "../src/world/traffic/modelCars";
import * as desert from "../src/world/kit/lib/desert";
import * as industry from "../src/world/kit/lib/industry";
import { coopComplex } from "../src/world/kit/lib/commerce";
import { readLods, useModelCars } from "./helpers/modelCars";

// (the signs are drawn on a canvas: any will do here)
beforeAll(async () => {
  // (the catalog's models, as once the game has loaded them)
  await useModelCars();
  const ctx: object = new Proxy({}, { get: (_t, k) => (k === "canvas" ? undefined : () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 })), set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) });
});
afterAll(() => vi.unstubAllGlobals());

const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute("position").count) / 3;

/** what a model's look is drawn with: its three shapes and its wheels, all its own (no box, no stand-in) */
function checkLook(kind: string, variant: number): void {
  const what = `${kind} ${variant}`;
  const l = carLods(vehicleKind(kind), variant)!, t = l.geometries.map(tris);
  expect(l, what).not.toBeNull();
  expect(t.length, `${what}: three levels of detail`).toBe(3);
  expect(t[0]!, `${what} near`).toBeGreaterThan(2000);
  for (let i = 1; i < 3; i++) expect(t[i]!, `${what} level ${i}`).toBeLessThanOrEqual(t[i - 1]!);
  for (const g of l.geometries) expect(g.getAttribute("aPart"), `${what}: its faces told apart`).toBeTruthy();
  expect(l.wheels.length, `${what} wheels`).toBe(4);
  for (const w of l.wheels) {
    expect(w.style, `${what}: on its own model's wheels`).toBe(l.key);
    expect(tris(wheelGeometry(w.style, "near")!), `${what} ${w.style} wheel near`).toBeGreaterThan(1000);
    expect(tris(wheelGeometry(w.style, "far")!), `${what} ${w.style} wheel far`).toBeLessThan(tris(wheelGeometry(w.style, "mid")!));
  }
}

describe("vehicles: every model and look", () => {
  for (const kind of VEHICLES) {
    it(`${kind.name}: every look, at every level of detail`, () => {
      for (let v = 0; v < kind.variants; v++) checkLook(kind.name, v);
    });
  }
});

describe("parked vehicles: written down for the parked-car layer, not baked into the Kit", () => {
  it("a parked car adds nothing to the Kit's own meshes, only a solid", () => {
    clearCars();
    const solids: unknown[] = [];
    const k = new Kit("test", s => solids.push(s));
    let kind: ReturnType<typeof parked> = null;
    k.place(10, 0, 5, 0.5, () => { kind = parked(k, "suv", 0); });
    const g = k.build();
    expect(g.children.length).toBe(0);
    expect(solids.length).toBe(1);
    expect(CAR_SPOTS.list.length).toBe(1);
    const s = CAR_SPOTS.list[0]!;
    expect(kind!.category).toBe("suv");
    expect([s.kind, s.x, s.z, s.yaw]).toEqual([kind!.name, 10, 5, 0.5]);
    expect(s.variant).toBeLessThan(kind!.variants);
  });

  it("asks for a category: parks nothing where the catalog has no model of it (a bus, a lorry, as yet)", () => {
    clearCars();
    const k = new Kit("test", () => {});
    for (const want of ["bus", "truck", "motorbike"] as const) {
      if (MODELS.some(m => m.category === want)) continue;
      k.place(0, 0, 0, 0, () => expect(parked(k, want, 1)).toBeNull());
    }
    k.place(0, 0, 0, 0, () => industry.dumpTruck(k, 1));
    k.place(0, 0, 0, 0, () => desert.waterTanker(k));
    expect(CAR_SPOTS.list.filter(s => !MODELS.some(m => m.id === s.kind))).toHaveLength(0);
    if (!MODELS.some(m => m.category === "truck")) expect(CAR_SPOTS.list).toHaveLength(0);
  });

  it("the builders' parked vehicles (camps, farms, garages, yards, the co-op's car park) are the catalog's, of the kinds each asks for", () => {
    clearCars();
    const k = new Kit("test", () => {});
    let x = 0;
    const at = (build: () => void) => { k.place(x, 0, 0, 0, build); x += 200; };
    for (let seed = 1; seed <= 6; seed++) {
      at(() => desert.camp(k, 60, 50, seed));
      at(() => desert.farm(k, 90, 80, seed));
      at(() => desert.ezba(k, 60, 50, seed));
      at(() => desert.chalet(k, 40, 36, seed));
      at(() => desert.gatheringCentre(k, 90, 70, seed));
      at(() => industry.garage(k, 40, 34, seed));
      at(() => industry.tireShop(k, 40, 34, seed));
      at(() => industry.vacantLot(k, 40, 34, seed));
      at(() => industry.lumberYard(k, 50, 40, seed));
      at(() => coopComplex(k, 96, 70, seed));
    }
    const cats = new Set(CAR_SPOTS.list.map(s => vehicleKind(s.kind).category));
    for (const c of ["suv", "pickup", "sedan"]) expect(cats, `some ${c} parked`).toContain(c);
    expect(CAR_SPOTS.list.length).toBeGreaterThan(40);
    // (many different ones, not the same model over and over)
    expect(new Set(CAR_SPOTS.list.map(s => s.kind)).size).toBeGreaterThan(8);
    for (const s of CAR_SPOTS.list) expect(s.variant).toBeLessThan(vehicleKind(s.kind).variants);
  });

  it("the layer draws nothing of a model until it has loaded, and then draws it", async () => {
    clearCars();
    const k = new Kit("test", () => {});
    const id = "rav4";
    k.place(0, 0, -10, 0, () => k.vehicle(id, 0, 0, 0, 0, 0));
    setModelSource(id, null);
    const scene = new THREE.Scene(), layer = new ParkedCars(scene, { range: 420, nearMax: 6 });
    const cam = new THREE.PerspectiveCamera(60, 1.6, 0.1, 2000);
    cam.position.set(4, 1.6, 6);
    cam.lookAt(0, 0.8, -60);
    cam.updateMatrixWorld();
    try {
      layer.update(cam);
      expect(layer.stats.drawn).toBe(0);
      expect(scene.children.filter(o => (o as THREE.InstancedMesh).count > 0)).toHaveLength(0);
    } finally {
      setModelSource(id, await readLods(id));
    }
    clearCars();
    k.place(0, 0, -10, 0, () => k.vehicle(id, 0, 0, 0, 0, 0));
    layer.update(cam);
    expect(layer.stats.drawn).toBe(1);
    layer.dispose();
  });

  it("the layer draws the nearest in full with full wheels, further ones plainer, none past its range", () => {
    clearCars();
    const k = new Kit("test", () => {});
    // a row of 40 down the street, 6 m apart
    for (let i = 0; i < 40; i++) k.place(0, 0, -i * 6, 0, () => parked(k, i % 3 ? "suv" : "sedan", i % 2));
    k.place(0, 0, -2000, 0, () => parked(k, "pickup", 0));
    const scene = new THREE.Scene(), layer = new ParkedCars(scene, { range: 420, nearMax: 6 });
    const cam = new THREE.PerspectiveCamera(60, 1.6, 0.1, 2000);
    cam.position.set(4, 1.6, 6);
    cam.lookAt(0, 0.8, -60);
    cam.updateMatrixWorld();
    layer.update(cam);
    expect(layer.stats.spots).toBe(41);
    expect(layer.stats.drawn).toBe(40);
    expect(layer.stats.full).toBe(6);
    const drawn = (re: RegExp) => scene.children.filter(o => re.test(o.name) && (o as THREE.InstancedMesh).count > 0).reduce((n, o) => n + (o as THREE.InstancedMesh).count, 0);
    expect(drawn(/^parked .*#0$/)).toBe(6);
    expect(drawn(/^parked .*#1$/)).toBeGreaterThan(0);
    expect(drawn(/^parked .*#[0-3]$/)).toBe(40);
    // (four wheels each of the six in full)
    expect(drawn(/^parked wheels near$/)).toBe(24);
    layer.dispose();
  });
});

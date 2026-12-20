import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { Kit } from "../src/world/kit/Kit";
import { CAR_SPOTS, clearCars } from "../src/world/env/carSpots";
import { VEHICLES, carLods, parked, vehicleKind } from "../src/world/traffic/vehicles";
import { carPlan } from "../src/world/traffic/carDesigns";
import { openShape } from "../src/world/traffic/openVehicles";
import { wheelGeometry } from "../src/world/traffic/wheels";
import { ParkedCars } from "../src/world/traffic/ParkedCars";
import * as desert from "../src/world/kit/lib/desert";
import * as industry from "../src/world/kit/lib/industry";
import { coopComplex } from "../src/world/kit/lib/commerce";
import { isModelCar } from "../src/world/traffic/modelCars";
import { useModelCars } from "./helpers/modelCars";

// (the signs are drawn on a canvas: any will do here)
beforeAll(async () => {
  // (the full-size SUVs' models, as once the game has loaded them)
  await useModelCars();
  const ctx: object = new Proxy({}, { get: (_t, k) => (k === "canvas" ? undefined : () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 })), set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) });
});
afterAll(() => vi.unstubAllGlobals());

const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute("position").count) / 3;

/** what a kind's variant is drawn with: its four shapes and its wheels, all made properly (no shape of boxes) */
function checkLook(kind: string, variant: number, empty: boolean): void {
  const what = `${kind} ${variant}${empty ? " (empty)" : ""}`;
  // (the full-size SUVs are made from real models: modelcars.test.ts)
  if (!isModelCar(kind)) expect(carPlan(kind, variant) ?? openShape(kind, variant, empty), `${what} has a design`).not.toBeNull();
  const l = carLods(vehicleKind(kind), variant, empty), t = l.geometries.map(tris);
  expect(t.length, `${what}: four levels of detail`).toBe(4);
  // (the near one in full, each further one no richer, the plainest a few hundred triangles; a
  // riderless scooter or quad is a small thing, so fewer will do for it)
  expect(t[0]!, `${what} near`).toBeGreaterThan(openShape(kind, variant, empty) ? 800 : 1000);
  for (let i = 1; i < 4; i++) expect(t[i]!, `${what} level ${i}`).toBeLessThanOrEqual(t[i - 1]!);
  expect(t[2]!, `${what} middle`).toBeLessThan(t[0]! * 0.7);
  expect(t[3]!, `${what} far`).toBeLessThan(Math.min(700, t[0]! * 0.4));
  for (const g of l.geometries) expect(g.getAttribute("aPart"), `${what}: its faces told apart`).toBeTruthy();
  // real wheels: tyre, rim (and the disc behind, where the style has one) close by
  expect(l.wheels.length, `${what} wheels`).toBeGreaterThanOrEqual(2);
  for (const w of l.wheels) {
    expect(tris(wheelGeometry(w.style, "near")!), `${what} ${w.style} wheel near`).toBeGreaterThan(1000);
    expect(tris(wheelGeometry(w.style, "far")!), `${what} ${w.style} wheel far`).toBeLessThan(tris(wheelGeometry(w.style, "mid")!));
  }
}

describe("vehicles: every kind and look is a real model", () => {
  for (const kind of VEHICLES) {
    if (kind.name === "cybertruck") continue;
    it(`${kind.name}: every variant, at every level of detail`, () => {
      for (let v = 0; v < kind.variants; v++) for (const empty of [false, true]) checkLook(kind.name, v, empty);
    });
  }
});

describe("parked vehicles: written down for the parked-car layer, not baked into the Kit", () => {
  it("a parked car adds nothing to the Kit's own meshes, only a solid", () => {
    clearCars();
    const solids: unknown[] = [];
    const k = new Kit("test", s => solids.push(s));
    k.place(10, 0, 5, 0.5, () => parked(k, "suv", 0));
    const g = k.build();
    expect(g.children.length).toBe(0);
    expect(solids.length).toBe(1);
    expect(CAR_SPOTS.list.length).toBe(1);
    const s = CAR_SPOTS.list[0]!;
    expect([s.kind, s.variant, s.x, s.z, s.yaw]).toEqual(["suv", 0, 10, 5, 0.5]);
  });

  it("the builders' parked vehicles (camps, farms, garages, yards, the co-op's car park) are all real models", () => {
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
    at(() => desert.quadBike(k, "#c8102e"));
    at(() => desert.buggy(k, "#f28c28"));
    at(() => desert.waterTanker(k));
    const kinds = new Set(CAR_SPOTS.list.map(s => s.kind));
    for (const name of ["suv", "pickup", "sedan", "flatbed", "quad", "buggy", "tanker"]) expect(kinds, `some ${name} parked`).toContain(name);
    expect(CAR_SPOTS.list.filter(s => s.kind === "sedan").length).toBeGreaterThan(20);
    for (const s of CAR_SPOTS.list) {
      const kind = vehicleKind(s.kind);
      expect(s.variant).toBeLessThan(kind.variants);
      checkLook(s.kind, s.variant, s.empty);
    }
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
    // (four wheels each of the six in full: tyres, rims and brake discs)
    expect(drawn(/^parked wheels \w+\/near$/)).toBe(24);
    layer.dispose();
  });
});

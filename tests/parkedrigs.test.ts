import * as THREE from "three";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PARKED_RIGS, ParkedRigs } from "../src/playground/drive/ParkedRigs";
import { CAR_SPOTS, clearCars, type CarSpot } from "../src/world/env/carSpots";
import { ParkedCars, restSpin } from "../src/world/traffic/ParkedCars";
import { useModelCars } from "./helpers/modelCars";

/** The parked cars close by are drawn in full (see-through windows, the cabin) before anyone gets into them. */
const IDS = ["lc250", "g63", "f150"];
let scene: THREE.Scene, cars: ParkedCars, rigs: ParkedRigs, camera: THREE.PerspectiveCamera;

beforeAll(async () => {
  await useModelCars(IDS);
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => new Proxy({}, { get: () => () => ({ width: 10 }), set: () => true }) }) });
}, 120000);

const spot = (i: number, z: number, more: Partial<CarSpot> = {}): CarSpot => ({ kind: IDS[i % IDS.length]!, variant: 0, paint: null, bare: false, x: 0, y: 0, z, yaw: 0.4, owner: null, ground: true, ...more });
const frames = (n = 1) => { for (let i = 0; i < n; i++) { camera.updateMatrixWorld(); rigs.update(1 / 60, camera); cars.update(camera); } };
const named = (s: string) => scene.children.filter(o => o.name.startsWith(s));
/** how many are drawn plain */
const plain = () => scene.children.filter(o => o.name.startsWith("parked ") && (o as THREE.InstancedMesh).isInstancedMesh && /#\d/.test(o.name)).reduce((n, o) => n + (o as THREE.InstancedMesh).count, 0);

beforeEach(() => {
  clearCars();
  scene = new THREE.Scene();
  cars = new ParkedCars(scene);
  rigs = new ParkedRigs(scene, cars);
  camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 1000);
  camera.position.set(-7, 2, 0);
  camera.lookAt(0, 1, 0);
});

describe("parked cars close by", () => {
  it("are drawn in full, once each, standing as they were, and plain again from further off", () => {
    const at = [spot(0, 0), spot(1, 60)];
    CAR_SPOTS.list.push(...at); CAR_SPOTS.version++;
    frames(3);
    expect(rigs.count).toBe(1);
    const root = named("parked lc250")[0]!;
    expect(root.position.distanceTo(new THREE.Vector3(0, 0, 0))).toBeLessThan(1e-6);
    expect(new THREE.Euler().setFromQuaternion(root.quaternion, "YXZ").y).toBeCloseTo(0.4, 5);
    // (the far one's out of view, the near one's not drawn plain too)
    expect(plain()).toBe(0);
    camera.position.set(-PARKED_RIGS.desktop.out - 5, 2, 0);
    // (however fast it got there)
    frames(200);
    expect(rigs.count).toBe(0);
    expect(plain()).toBe(1);
  });

  it("no more than so many, the nearest; none that's up on blocks, or its builder painted", () => {
    const M = PARKED_RIGS.desktop.max;
    for (let i = 0; i < M + 3; i++) CAR_SPOTS.list.push(spot(i, i * 2.7));
    CAR_SPOTS.list.push(spot(0, -3, { bare: true }), spot(1, -6, { paint: "#ff0000" }));
    CAR_SPOTS.version++;
    frames(M * 3);
    expect(rigs.count).toBe(M);
    expect([...cars.full].map(s => Math.round(s.z / 2.7)).sort((a, b) => a - b)).toEqual([...Array(M).keys()]);
    const all = [...cars.full];
    // one's driven off by somebody else: its place is empty, and the next is drawn in full
    CAR_SPOTS.list.splice(CAR_SPOTS.list.indexOf(all[0]!), 1); CAR_SPOTS.version++;
    frames(4);
    expect(cars.full.has(all[0]!)).toBe(false);
    expect(rigs.count).toBe(M);
  });

  it("each wheel down on the ground as it's drawn, its spokes where they stopped", () => {
    const s = spot(0, 0, { steer: 0.2 });
    CAR_SPOTS.list.push(s); CAR_SPOTS.version++;
    cars.standOn = () => (_x, z) => z * 0.1;
    frames(2);
    const root = named("parked lc250")[0]!, up = new THREE.Vector3(0, 1, 0).applyQuaternion(root.quaternion);
    expect(up.z).toBeCloseTo(-0.0995, 2);
    const g = rigs.give(s)!;
    expect(g.rig.wheels[0]!.rotation.x).toBeCloseTo(restSpin(s), 6);
    expect(g.rig.wheels[0]!.rotation.y).toBeCloseTo(0.2, 6);
    expect(g.rig.wheels[2]!.rotation.y).toBe(0);
  });

  it("handed over to be driven: the very same one, and let go of", () => {
    const s = spot(1, 0);
    CAR_SPOTS.list.push(s); CAR_SPOTS.version++;
    expect(rigs.give(s)).toBeNull();
    frames(2);
    const root = named("parked g63")[0]!, plate = cars.number(s), g = rigs.give(s)!;
    expect(g.rig.root).toBe(root);
    expect(g.rig.plate).toEqual(plate);
    expect(root.parent).toBe(scene);
    expect(rigs.count).toBe(0);
    expect(cars.full.size).toBe(0);
  });

  it("none is made going past at speed", () => {
    for (let i = 0; i < 40; i++) CAR_SPOTS.list.push(spot(i, i * 6));
    CAR_SPOTS.version++;
    camera.position.z = -150;
    for (let i = 0; i < 400; i++) { camera.position.z += 20 / 60; frames(); if (i > 60) expect(rigs.count).toBe(0); }
  });
});

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { useModelCars } from "./helpers/modelCars";
import { MODELS } from "../src/world/traffic/catalog";
import { modelMade } from "../src/world/traffic/modelCars";
import { fitPlate, parkedPlate, PLATE_AT, PLATE_SIZE, PlateBatch, PlatePair, plateFor, plateSpot, plateText, setPlateSalt, trafficPlate, type PlateSpot } from "../src/world/traffic/plates";
import { DIGIT, PLATE_STROKES } from "../src/world/traffic/plateArt";
import { buildRig } from "../src/world/traffic/vehicleRig";
import { carLods, vehicleKind } from "../src/world/traffic/vehicles";
import { Traffic } from "../src/world/traffic/Traffic";
import type { Road } from "../src/world/traffic/roads";

/** Kuwait's number plates: made-up numbers in the real format, one to a car, lying flat on every car front and back. */

describe("the numbers", () => {
  it("are in the real format: a private car's code 1 to 89 and a serial of three to five digits; public transport's 91 to 93, on yellow", () => {
    const codes = new Set<number>();
    let five = 0;
    for (let i = 0; i < 4000; i++) {
      const p = plateFor(i, "suv");
      expect(p.public).toBe(false);
      expect(p.code).toBeGreaterThanOrEqual(1);
      expect(p.code).toBeLessThanOrEqual(89);
      expect(p.serial).toBeGreaterThanOrEqual(100);
      expect(p.serial).toBeLessThanOrEqual(99999);
      expect(Number.isInteger(p.serial)).toBe(true);
      codes.add(p.code);
      if (p.serial > 9999) five++;
    }
    expect(codes.size).toBe(89);
    expect(five / 4000).toBeGreaterThan(0.85);
    expect([plateFor(5, "taxi"), plateFor(5, "bus"), plateFor(5, "truck")].map(p => [p.code, p.public])).toEqual([[93, true], [92, true], [91, true]]);
    expect(plateText({ code: 19, serial: 89246, public: false })).toBe("19 89246");
  });

  it("are each car's own: hardly ever two alike, the same car's always the same, and new ones next time", () => {
    const seen = new Set<string>();
    for (let i = 1; i <= 3000; i++) seen.add(plateText(trafficPlate(i, "suv")));
    for (let i = 0; i < 3000; i++) seen.add(plateText(parkedPlate((i % 60) * 2.7, Math.floor(i / 60) * 5.5, "suv")));
    expect(seen.size).toBeGreaterThan(5990);
    expect(trafficPlate(17, "suv")).toEqual(trafficPlate(17, "suv"));
    expect(parkedPlate(10.5, -3.25, "suv")).toEqual(parkedPlate(10.5, -3.25, "suv"));
    const was = [1, 2, 3, 4].map(i => plateText(trafficPlate(i, "suv")));
    setPlateSalt(123456);
    expect([1, 2, 3, 4].map(i => plateText(trafficPlate(i, "suv")))).not.toEqual(was);
  });

  it("have a stroke for every digit and the dash, inside its box", () => {
    expect(PLATE_STROKES.digits.length).toBe(11);
    expect(PLATE_STROKES.w).toBeCloseTo(DIGIT.w - DIGIT.stroke);
  });
});

describe("laying one on a body", () => {
  /** a flat wall across the nose, leaning back `lean` m a metre up, its foot at z */
  const wall = (z: number, lean: number): number[][] => {
    const at = (x: number, y: number) => [x, y, z - lean * y];
    const a = at(-1, 0), b = at(1, 0), c = at(1, 2), d = at(-1, 2);
    return [[...a, ...b, ...c], [...a, ...c, ...d]];
  };
  it("lies flat on it, however it leans, and stands off it by its own thickness", () => {
    for (const lean of [0, 0.2, -0.15]) {
      const s = fitPlate(wall(2.4, lean), { shape: "gulf", y: 0.6 }, 1, 1)!;
      expect(Math.tan(s.tilt)).toBeCloseTo(-lean, 1);
      expect(s.z).toBeGreaterThan(2.4 - lean * 0.6);
      expect(s.z).toBeLessThan(2.4 - lean * 0.6 + 0.012);
    }
  });
  it("faces out and reads the right way round at both ends", () => {
    for (const end of [1, -1] as const) {
      const s = plateSpot("long", end, 0, 0.6, end * 2.4, 0), right = new THREE.Vector3(1, 0, 0).transformDirection(s.matrix), up = new THREE.Vector3(0, 1, 0).transformDirection(s.matrix);
      expect(s.normal.z).toBeCloseTo(end);
      expect(up.y).toBeCloseTo(1);
      // (as whoever faces it sees it: its right is their right)
      expect(right.x).toBeCloseTo(end);
    }
  });
  it("there's none where there's nothing to put it on", () => {
    expect(fitPlate(wall(2.4, 0), { shape: "gulf", y: 3 }, 1, 1)).toBeNull();
    expect(fitPlate(wall(2.4, 0), { shape: "gulf", y: 0.6 }, -1, 1)).toBeNull();
  });
});

describe("on the catalog's cars", () => {
  const near = MODELS.filter(m => m.format === "model").map(m => m.id);
  beforeAll(async () => { await useModelCars(near); }, 240000);

  const check = (id: string, spots: readonly PlateSpot[], what: string) => {
    const m = MODELS.find(x => x.id === id)!;
    expect(spots.map(s => s.end), `${what}: one at each end`).toEqual([1, -1]);
    for (const s of spots) {
      const [w, h] = PLATE_SIZE[s.shape];
      expect(s.y - h / 2, `${what}: off the ground`).toBeGreaterThan(0.3);
      expect(s.y + h / 2, `${what}: under the glass`).toBeLessThan(1.25);
      expect(Math.abs(s.x) + w / 2, `${what}: on the body`).toBeLessThan(m.size.width / 2);
      // (at the very end of the car, not inside it or off in front of it)
      expect(Math.abs(s.z), `${what}: at the end`).toBeGreaterThan(m.size.length * 0.38);
      expect(Math.abs(s.z), `${what}: at the end`).toBeLessThan(m.size.length / 2 + 0.12);
      expect(Math.abs(s.tilt), `${what}: nearly upright`).toBeLessThan(0.52);
    }
  };

  it("every model has its plates placed by hand, front and back", () => {
    for (const m of MODELS) expect(PLATE_AT[m.id], m.id).toBeDefined();
  });

  it("they're on every shape the traffic draws, at every level of detail", () => {
    for (const m of MODELS) {
      const l = carLods(vehicleKind(m.id), 0)!;
      expect(l.plates.length).toBe(l.geometries.length);
      l.plates.forEach((p, i) => check(m.id, p, `${m.id} lod ${i}`));
    }
  });

  it("they lie flat on the full model: nothing of it in front of them, and what they're on close behind", () => {
    for (const id of near) {
      const made = modelMade(id)!;
      check(id, made.plates, id);
      const meshes: THREE.Mesh[] = [];
      made.body.updateMatrixWorld(true);
      made.body.traverse(o => { if ((o as THREE.Mesh).isMesh) { const me = o as THREE.Mesh; for (const mat of [me.material].flat()) mat.side = THREE.DoubleSide; meshes.push(me); } });
      const ray = new THREE.Raycaster();
      for (const s of made.plates) {
        let gap = Infinity;
        for (const u of [-0.42, -0.2, 0, 0.2, 0.42]) for (const v of [-0.38, 0, 0.38]) {
          const at = new THREE.Vector3(u, v, 0).applyMatrix4(s.matrix), out = s.normal;
          // (from a hand's breadth out, straight in: the plate's to be met before the car is)
          ray.set(at.clone().addScaledVector(out, 0.2), out.clone().negate());
          ray.far = 0.6;
          const hit = ray.intersectObjects(meshes, false)[0];
          if (!hit) continue;
          expect(hit.distance, `${id} ${s.end > 0 ? "front" : "rear"} at ${u}, ${v}: covered`).toBeGreaterThan(0.2 - 0.004);
          gap = Math.min(gap, hit.distance - 0.2);
        }
        expect(gap, `${id} ${s.end > 0 ? "front" : "rear"}: floating`).toBeLessThan(0.03);
      }
    }
  }, 240000);

  it("a rig has its two, takes the number it's given, and its back one's lamp comes on with the headlamps", () => {
    const rig = buildRig(vehicleKind("lc300"), 0), pair = rig.root.getObjectByName("number plates") as THREE.InstancedMesh;
    expect(pair.count).toBe(2);
    const no = { code: 19, serial: 89246, public: false };
    rig.plate = no;
    expect(rig.plate).toEqual(no);
    const a = pair.geometry.getAttribute("iPlate").array;
    expect([a[0], a[1], a[4], a[5]]).toEqual([19, 89246, 19, 89246]);
    expect(a[7]).toBe(0);
    rig.lights.set({ head: 1, brake: 0, reverse: 0 }, 1);
    expect(a[3]).toBe(0);
    expect(a[7]).toBeGreaterThan(0.9);
    rig.dispose();
  });

  it("a street's are one draw: those facing the eye and near enough, however many", () => {
    const scene = new THREE.Scene(), b = new PlateBatch(scene, "test", 4), spots = carLods(vehicleKind("lc300"), 0)!.plates[0]!;
    const m = new THREE.Matrix4();
    b.begin(new THREE.Vector3(0, 1.6, 30));
    for (let i = 0; i < 20; i++) b.add(m.makeTranslation(i * 3 - 30, 0, 0).elements, 0, spots, plateFor(i, "suv"), 0);
    // (looked at from in front: the front ones only)
    expect(b.count).toBe(20);
    b.add(m.makeTranslation(0, 0, -400).elements, 0, spots, plateFor(99, "suv"), 0);
    expect(b.count).toBe(20);
    b.end();
    const meshes = scene.children.filter(o => (o as THREE.InstancedMesh).isInstancedMesh) as THREE.InstancedMesh[];
    expect(meshes.length).toBe(1);
    expect(meshes[0]!.count).toBe(20);
    const no = meshes[0]!.geometry.getAttribute("iPlate");
    for (let i = 0; i < 20; i++) expect([no.getX(i), no.getY(i)]).toEqual([plateFor(i, "suv").code, plateFor(i, "suv").serial]);
    b.dispose();
    expect(scene.children.length).toBe(0);
  });

  it("the traffic's cars carry theirs: each its own number, the same from frame to frame", () => {
    const scene = new THREE.Scene(), focus = new THREE.Vector3();
    const road: Road = { pts: [[0, -700], [0, 700]], width: 14, lanes: 2, oneWay: false, kind: "main", speed: 16 };
    const traffic = new Traffic(scene, [road], { max: 40 }), eye = new THREE.PerspectiveCamera(60, 1.6, 0.1, 2000);
    eye.position.set(0, 9, 0);
    // (those behind the eye too)
    traffic.allRound = true;
    for (let k = 0; k < 600; k++) traffic.update(1 / 30, focus, eye);
    const out = scene.getObjectByName("traffic plates") as THREE.InstancedMesh, no = () => scene.getObjectByName("traffic plates") as THREE.InstancedMesh;
    expect(out).toBeDefined();
    const read = () => { const m = no(), a = m.geometry.getAttribute("iPlate"); return Array.from({ length: m.count }, (_, i) => `${a.getX(i)} ${a.getY(i)}`); };
    // (one eye sees one end of each car near enough)
    const near = traffic.near(0, 0, 119).filter(c => Math.abs(c.z) > 6), now = read(), wanted = new Set(near.map(c => plateText(trafficPlate(c.uid, c.kind.category))));
    expect(near.length).toBeGreaterThan(3);
    expect(now.length).toBeGreaterThanOrEqual(near.length);
    expect(new Set(now).size).toBe(now.length);
    for (const p of wanted) expect(now).toContain(p);
    traffic.update(1 / 30, focus, eye);
    expect(read().filter(p => now.includes(p)).length).toBeGreaterThanOrEqual(now.length - 2);
    traffic.dispose();
    expect(scene.getObjectByName("traffic plates")).toBeUndefined();
  });

  it("one that's by itself wears them too, on whichever of its shapes is drawn", () => {
    const l = carLods(vehicleKind("maybach"), 0)!, pair = new PlatePair(plateFor(3, "sedan"), l.plates[0]!);
    pair.place(l.plates[2]!);
    const m = new THREE.Matrix4();
    pair.mesh.getMatrixAt(1, m);
    expect(new THREE.Vector3().setFromMatrixPosition(m).z).toBeCloseTo(l.plates[2]![1]!.z, 3);
    pair.dispose();
  });

  afterAll(() => setPlateSalt(1));
});

import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { MODELS, type CatalogModel } from "../src/world/traffic/catalog";
import { modelLods, modelMade, modelReady, modelSource, nearSource, setModelSource, setNearSource } from "../src/world/traffic/modelCars";
import { eachTriangle, meshesOf, SideSkin, skinEdge } from "../src/world/traffic/doorShape";
import { buildRig, type VehicleRig } from "../src/world/traffic/vehicleRig";
import { carLods, pickVehicle, vehicleKind } from "../src/world/traffic/vehicles";
import { PART } from "../src/world/traffic/carMesh";
import { driveSpec } from "../src/engine/vehicle/specs";
import { cabinOf } from "../src/playground/drive/DriverBody";
import { approachSpot, boardingScript, newSample, type Person } from "../src/engine/animation/Boarding";
import { SteeringHands, wheelAngle } from "../src/engine/animation/Seated";
import { readLods, useModelCars } from "./helpers/modelCars";

/**
 * The catalog's models (world/traffic/modelCars.ts), each built by tools/build-model-cars.mjs from
 * its Sketchfab model: its traffic file and its near file read as the game reads them, their
 * budgets, no maker's name or badge left in them; and the driveable rig made from each of them: its
 * real size, its own wheels, the driver's door, the steering wheel and the hands on it, the lamps.
 */

const DIR = "public/assets/vehicles";
/** (cars whose wing couldn't be told from what's round it) */
const log: string[] = [];
const ME: Person = { pelvis: 0.95, ankle: 0.08, stance: 0.11 };
/** the makers' names, which mustn't be in any name in the files the game loads */
const BRANDS = /toyota|lexus|infiniti|nissan|jeep|chevrolet|chevy|gmc|ford|cadillac|dodge|mercedes|benz|maybach|amg|ram\b|trx|raptor|silverado|escalade|charger|hellcat|land.?cruiser|vxr|es.?300|ct5|traverse|mustang|roush|bmw|porsche|panamera|s.?65|cayenne|hummer|sierra|malibu|at4x|\bsvt\b|c.?63|boss.?302|nx.?350|audi|\bq5\b|quattro|tfsi|captiva|\bx5\b|xdrive|avalon|bronco|\bis.?f\b|blazer|cheyenne|\bk5\b|bentley|continental|supersports|breitling/i;
const MODEL = MODELS.filter(m => m.format === "model");
/** the rigs tried in full: every one of them */
const RIGS = MODEL.map(m => m.id);

beforeAll(async () => {
  await useModelCars(RIGS);
});

/** a file's JSON chunk */
function jsonOf(file: string): { nodes: { name?: string; mesh?: number }[]; meshes: { name?: string }[]; materials?: { name?: string; extras?: { role?: string; lamps?: string[] } }[]; images?: { name?: string }[]; textures?: unknown[]; scenes: { extras?: Record<string, unknown> }[] } {
  const b = readFileSync(`${DIR}/${file}`);
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString("utf8"));
}

for (const m of MODEL) {
  describe(`the ${m.id} model`, () => {
    it("its traffic file: three bodies within their budgets, each cheaper than the one before, its size and wheels as the catalog's", () => {
      const src = modelSource(m.id)!, t = src.info.triangles;
      // (each within about a sixth over its budget: 30,000, 10,000, 3,000)
      expect(t["lod.body"]!).toBeLessThanOrEqual(35000);
      // (a model with fewer than that outside to begin with keeps what it has)
      const whole = (jsonOf(m.file).scenes[0]!.extras as { triangles: Record<string, number> }).triangles["near.body"]!;
      expect(t["lod.body"]!).toBeGreaterThan(Math.min(15000, whole * 0.5));
      expect(t["mid.body"]!).toBeLessThanOrEqual(11500);
      expect(t["mid.body"]!).toBeLessThan(t["lod.body"]! * 0.6);
      expect(t["far.body"]!).toBeLessThanOrEqual(3600);
      expect(t["far.body"]!).toBeLessThan(t["mid.body"]! * 0.5);
      for (const p of ["lod.body", "mid.body", "far.body"] as const) expect(src.pieces[p].idx.length / 3, p).toBe(t[p]);
      expect(src.info.size.length).toBeCloseTo(m.size.length, 2);
      expect(src.info.wheels).toHaveLength(4);
      expect(src.info.wheel.radius).toBeCloseTo(m.wheel.radius, 2);
      // (nothing of the model's own in it: no pictures, one material)
      const j = jsonOf(m.lods!);
      expect(j.images ?? []).toHaveLength(0);
      expect(j.materials ?? []).toHaveLength(1);
    });

    it("its near file: the model's own materials and pictures, the glass see-through, the lamps told apart, within its budget; a phone's smaller", () => {
      const j = jsonOf(m.file), ex = j.scenes[0]!.extras as { triangles: Record<string, number> };
      expect(ex.triangles["near.body"]!).toBeLessThanOrEqual(230000);
      expect(ex.triangles["near.wheel"]!).toBeLessThanOrEqual(10000);
      expect(ex.triangles["near.door"] ?? 0).toBeLessThanOrEqual(18000);
      expect(ex.triangles["near.steer"] ?? 0).toBeLessThanOrEqual(5500);
      expect((j.images ?? []).length, "pictures").toBeGreaterThan(0);
      const roles = new Set((j.materials ?? []).map(x => x.extras?.role));
      expect(roles.has("glass"), "glass").toBe(true);
      const lamps = new Set((j.materials ?? []).flatMap(x => x.extras?.lamps ?? []));
      for (const l of ["head", "tail"]) expect(lamps.has(l), l).toBe(true);
      const p = jsonOf(m.phone!), px = p.scenes[0]!.extras as { triangles: Record<string, number> };
      // (a phone draws a car in a dozen calls now: it has the triangles for a cabin that holds together, about two thirds of a desktop's)
      expect(px.triangles["near.body"]!).toBeLessThanOrEqual(140000);
      expect(px.triangles["near.body"]!).toBeLessThanOrEqual(ex.triangles["near.body"]!);
    });

    it("has no maker's name left in it: not in a node, mesh, material or picture's name", () => {
      for (const f of [m.file, m.phone!, m.lods!]) {
        const j = jsonOf(f);
        for (const o of [...j.nodes, ...j.meshes, ...(j.materials ?? []), ...(j.images ?? [])]) expect(o.name ?? "", `${f}: a name`).not.toMatch(BRANDS);
      }
    });

    it("until its traffic file has loaded it isn't in the traffic and has no shapes; it comes in once loaded", async () => {
      const kept = modelSource(m.id);
      setModelSource(m.id, null);
      try {
        expect(modelReady(m.id)).toBe(false);
        expect(modelLods(m.id)).toBeNull();
        expect(carLods(vehicleKind(m.id), 0)).toBeNull();
        for (let r = 0; r < 1; r += 0.002) expect(pickVehicle(r, "street")?.name).not.toBe(m.id);
      } finally {
        setModelSource(m.id, kept ?? (await readLods(m.id)));
      }
      expect(modelReady(m.id)).toBe(true);
      expect(carLods(vehicleKind(m.id), 0)!.geometries).toHaveLength(3);
    });
  });
}

function withRig(id: string, f: (rig: VehicleRig, m: CatalogModel) => void): void {
  const rig = buildRig(vehicleKind(id), 0);
  try { f(rig, MODELS.find(x => x.id === id)!); } finally { rig.dispose(); }
}

describe("the rigs", () => {
  it("there's none until its near file is in (and asking starts it loading)", () => {
    const id = MODEL[0]!.id, kept = nearSource(id);
    setNearSource(id, null);
    try {
      expect(nearSource(id)).toBeNull();
      expect(modelMade(id)).toBeNull();
      expect(() => buildRig(vehicleKind(id), 0)).toThrow();
    } finally {
      setNearSource(id, kept);
    }
    expect(modelMade(id)).toBeTruthy();
  });

  for (const id of RIGS) {
    describe(id, () => {
      it("is its real size, on its own four wheels (FL FR RL RR) where the physics has them", () => {
        withRig(id, (rig, m) => {
          rig.root.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(rig.root), size = box.getSize(new THREE.Vector3());
          expect(Math.abs(size.z - m.size.length)).toBeLessThan(0.08);
          expect(box.min.y).toBeGreaterThan(-0.05);
          expect(box.min.y).toBeLessThan(0.03);
          const spec = driveSpec(id);
          expect(rig.wheels.map(w => w.name)).toEqual(["FL", "FR", "RL", "RR"]);
          const order = [spec.wheels.find(w => w.front && w.x > 0)!, spec.wheels.find(w => w.front && w.x < 0)!, spec.wheels.find(w => !w.front && w.x > 0)!, spec.wheels.find(w => !w.front && w.x < 0)!];
          rig.wheels.forEach((p, i) => {
            const s = order[i]!;
            expect(p.position.z).toBeCloseTo(s.z, 2);
            expect(Math.abs(p.position.x - s.x)).toBeLessThan(0.05);
            expect(p.position.y).toBeCloseTo(s.radius, 2);
            expect(p.children.length).toBe(1);
          });
          expect(Math.abs(rig.wheels[0]!.position.z - rig.wheels[2]!.position.z - m.specs.wheelbase) / m.specs.wheelbase, "wheelbase as the real one's").toBeLessThan(0.04);
          expect(Math.abs(spec.mass - m.specs.kg - 80)).toBeLessThan(300);
          expect(spec.gears).toHaveLength(m.specs.gears.length);
          expect(spec.label).not.toMatch(BRANDS);
        });
      });

      it("is drawn with the model's own materials, a body with its cabin, its glass see-through", () => {
        withRig(id, rig => {
          let glass = 0, n = 0;
          rig.root.traverse(o => {
            const mesh = o as THREE.Mesh;
            // (the car material's parts, a steering wheel drawn where the model has none of its own, aside)
            if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return;
            n++;
            for (const mat of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshStandardMaterial[]) {
              if (mat.userData.role === "glass") { glass++; expect(mat.transparent).toBe(true); expect(mat.depthWrite).toBe(false); }
              if (mat.isMeshStandardMaterial) expect(mat.envMap, "reflections").toBeTruthy();
            }
          });
          expect(glass).toBeGreaterThan(0);
          expect(n).toBeGreaterThan(4);
          expect(rig.root.getObjectByName("body")).toBeTruthy();
          expect(rig.root.getObjectByName("steering wheel")).toBeTruthy();
        });
      });

      it("seats its driver on the left behind the wheel, gets them in (by the door where it opens) and out again, hands on the rim through a turn", () => {
        withRig(id, (rig, m) => {
          const st = rig.steering, hip = rig.seat.hip, feet = rig.seat.feet;
          expect(hip.x).toBeGreaterThan(0.2);
          expect(st.center.x).toBeCloseTo(hip.x, 5);
          expect(st.center.z - hip.z).toBeGreaterThan(0.35);
          expect(st.center.z - hip.z).toBeLessThan(0.65);
          expect(st.center.y - hip.y).toBeGreaterThan(0.2);
          expect(st.center.y - hip.y).toBeLessThan(0.42);
          expect(st.axis.z).toBeLessThan(-0.7);
          expect(st.radius).toBeGreaterThan(0.15);
          expect(st.radius).toBeLessThan(0.23);
          expect(feet.z).toBeGreaterThan(hip.z + 0.6);
          expect(feet.y).toBeLessThan(hip.y - 0.15);
          const cab = cabinOf(rig, m.category).cabin;
          expect(cab.style).toBe(m.door ? "door" : "step");
          expect(!!rig.door).toBe(m.door);
          const s = approachSpot(cab);
          const into = boardingScript(cab, "in", ME, { at: [s.at[0] + 0.15, 0, s.at[1] - 0.1], yaw: s.yaw + 0.3 });
          const end = into.sample(into.total);
          expect(end.sit).toBe(1);
          expect(end.hands.lWheel).toBeCloseTo(1, 6);
          expect(end.hands.rWheel).toBeCloseTo(1, 6);
          for (let t = 0; t <= into.total; t += 1 / 60) for (const f of into.sample(t, newSample()).foot) expect(f.y).toBeGreaterThanOrEqual(ME.ankle - 1e-6);
          const out = boardingScript(cab, "out", ME), last = out.sample(out.total);
          expect(last.sit).toBe(0);
          expect(last.body.x).toBeGreaterThan(cab.side + 0.2);
          const grip = { left: new THREE.Vector3(), right: new THREE.Vector3() }, h = new SteeringHands(), spec = driveSpec(id);
          h.reset(0);
          for (let t = 0; t < 3; t += 1 / 60) {
            const w = wheelAngle(spec.steer * Math.min(1, t / 1.2) * (t < 2 ? 1 : -1), spec.steer, st.lockAngle);
            h.update(w, 1 / 60);
            st.set(w);
            for (const [i, p] of [[0, grip.left], [1, grip.right]] as const) {
              st.grips(h.hand(i).angle, grip);
              const r = p.clone().sub(st.center);
              expect(Math.abs(r.dot(st.axis))).toBeLessThan(1e-6);
              expect(r.length()).toBeCloseTo(st.radius, 4);
            }
          }
          st.set(0);
        });
      });

      it("its driver's door: on the left (+x), hinged at its front edge, swinging out", () => {
        withRig(id, (rig, m) => {
          const d = rig.door!;
          expect(d, "a door that opens").toBeTruthy();
          rig.root.updateMatrixWorld(true);
          const shut = new THREE.Box3().setFromObject(d.pivot);
          // (at the door's own front edge, not its mirror's: where the wing ahead of it ends, on the body)
          const y = rig.seat.hip.y - 0.25, hinge = d.pivot.position.z, near = nearSource(id)!;
          const wing = new SideSkin(hinge - 0.5, hinge + 0.6, y, y + 0.2);
          near.body.updateMatrixWorld(true);
          eachTriangle(near.body, meshesOf(near.body), wing.add);
          const edge = [0.1, 0.15, 0.2].map(dz => skinEdge(wing, hinge + dz, -1, y, y + 0.2)?.z ?? NaN).filter(z => z > hinge - 0.3);
          if (edge.length) expect(Math.min(...edge.map(z => Math.abs(z - hinge))), `the wing ends at ${edge.map(z => z.toFixed(2))}, the hinge is at ${hinge.toFixed(2)}`).toBeLessThan(0.08);
          else { log.push(id); expect(log.length, `told for all but ${log}`).toBeLessThan(4); }
          expect(d.pivot.position.z).toBeLessThan(shut.max.z);
          expect(shut.min.y).toBeLessThan(0.75);
          // (its window's frame up to just under the roof)
          expect(shut.max.y).toBeGreaterThan(m.size.height * 0.85);
          expect(shut.max.z - shut.min.z, "as long as a front door").toBeGreaterThan(0.95);
          expect(shut.max.z - shut.min.z, "as long as a front door").toBeLessThan(1.75);
          // (the Jeep's cab is a narrow one, within its wings)
          expect(d.pivot.position.x).toBeGreaterThan(0.62);
          expect(d.handleOutside.x).toBeGreaterThan(0.7);
          expect(d.handleOutside.z).toBeGreaterThan(shut.min.z);
          expect(d.handleOutside.z).toBeLessThan(shut.max.z);
          expect(d.standAt.x).toBeGreaterThan(d.handleOutside.x + 0.3);
          const local = d.pivot.worldToLocal(d.handleOutside.clone());
          d.open(1);
          rig.root.updateMatrixWorld(true);
          expect(d.pivot.localToWorld(local.clone()).x).toBeGreaterThan(d.handleOutside.x + 0.4);
          expect(Math.abs(d.pivot.rotation.y)).toBeGreaterThan(THREE.MathUtils.degToRad(55));
          expect(Math.abs(d.pivot.rotation.y)).toBeLessThan(THREE.MathUtils.degToRad(72));
        });
      });

      it("shows two headlamps lighting the road, tail lamps, and its brake lamps come on with the pedal", () => {
        const made = modelMade(id)!, m = MODELS.find(x => x.id === id)!;
        const heads = made.lamps.filter(l => l.part === PART.HEAD);
        expect(heads.filter(l => l.p[0] > 0.3).length).toBeGreaterThanOrEqual(1);
        expect(heads.filter(l => l.p[0] < -0.3).length).toBeGreaterThanOrEqual(1);
        for (const l of heads) {
          expect(l.p[2]).toBeGreaterThan(m.size.length / 2 - 0.7);
          expect(l.p[1]).toBeGreaterThan(0.5);
          expect(l.p[1]).toBeLessThan(1.5);
        }
        expect(made.lamps.filter(l => l.part === PART.TAIL).length).toBeGreaterThanOrEqual(2);
        const scene = new THREE.Scene(), rig = buildRig(vehicleKind(id), 0);
        scene.add(rig.root);
        rig.lights.set({ head: 1, brake: 0, reverse: 0, drl: 1 }, 1);
        const beams = scene.children.filter(o => (o as THREE.SpotLight).isSpotLight) as THREE.SpotLight[];
        expect(beams).toHaveLength(2);
        for (const l of beams) expect(l.intensity).toBeGreaterThan(0);
        const now = rig.lights.now!, seen: number[] = [];
        for (let i = 0; i < 12; i++) { rig.lights.set({ head: 0, brake: 1, reverse: 0 }, 1 / 60); seen.push(now.brake); }
        expect(seen[0]!).toBeGreaterThan(0);
        expect(seen[0]!).toBeLessThan(0.3);
        expect(seen[7]!).toBeCloseTo(1, 2);
        rig.dispose();
      });
    });
  }
});

// More makers' and models' names, for the cars added since: none left in a file's names or a car's label.
const MORE_BRANDS = /volkswagen|\bvw\b|polo|camry|\bls.?500|canyon|at4x|\bs.?63\b|mansory|range.?rover|land.?rover|\bsvr\b|\bbmw\b|330i|xdrive|\bmini\b|cooper|\bjcw\b/i;

describe("the later cars' names", () => {
  for (const m of MODEL) {
    it(`${m.id}: none of them in a node, mesh, material or picture's name, or in what the game calls it`, () => {
      for (const f of [m.file, m.phone!, m.lods!]) {
        const j = jsonOf(f);
        for (const o of [...j.nodes, ...j.meshes, ...(j.materials ?? []), ...(j.images ?? [])]) expect(o.name ?? "", `${f}: a name`).not.toMatch(MORE_BRANDS);
      }
      expect(m.label).not.toMatch(MORE_BRANDS);
    });
  }
});

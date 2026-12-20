import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { endZ, FIT, MODEL_CARS, modelCarLods, modelCarMade, modelCarSource, setModelCarSource, type ModelCarName, type ModelSource } from "../src/world/traffic/modelCars";
import { buildRig, type VehicleRig } from "../src/world/traffic/vehicleRig";
import { carLods, pickVehicle, vehicleKind, vehicleParts } from "../src/world/traffic/vehicles";
import { PART } from "../src/world/traffic/carMesh";
import { driveSpec } from "../src/engine/vehicle/specs";
import { cabinOf } from "../src/playground/drive/DriverBody";
import { approachSpot, boardingScript, newSample, type Cabin, type Person } from "../src/engine/animation/Boarding";
import { SteeringHands, wheelAngle } from "../src/engine/animation/Seated";
import { readModelCar } from "./helpers/modelCars";

/**
 * The full-size SUVs made from real models (world/traffic/modelCars.ts): each baked file
 * (tools/build-model-cars.mjs) read as the game reads it, and the driveable rig made from it: its
 * real size, its own wheels, the driver's door, the cabin and the steering wheel, the lamps; no
 * maker's badge or name left in it; credited, with its licence.
 */

const ME: Person = { pelvis: 0.95, ankle: 0.08, stance: 0.11 };
/** the real ones: length, width (without mirrors), height, wheelbase, m; kerb mass, kg; the Sketchfab model's id */
const REAL: Record<ModelCarName, { length: number; width: number; height: number; base: number; mass: [number, number]; uid: string; gears: number }> = {
  lc300: { length: 4.985, width: 1.98, height: 1.945, base: 2.85, mass: [2550, 2750], uid: "3dfcd7904cdb4e52afa3ce59fa59e1a5", gears: 10 },
  qx80: { length: 5.34, width: 2.03, height: 1.945, base: 3.075, mass: [2650, 2850], uid: "ed9cdb2c7fc04459bd51e316b7928fb5", gears: 7 },
  lx700h: { length: 5.1, width: 1.99, height: 1.89, base: 2.85, mass: [2700, 2900], uid: "1dd2df7c68e74ca3a3ea83fb6c4bd1a2", gears: 10 },
};
/** the makers' names, which mustn't be anywhere in the files the game loads (their materials and meshes are renamed by the build; the extras credit the model, by its title) */
const BRANDS = /toyota|lexus|infiniti|nissan/i;

const loaded = {} as Record<ModelCarName, ModelSource>;
beforeAll(async () => {
  for (const n of MODEL_CARS) setModelCarSource(n, loaded[n] = await readModelCar(n));
});

function withRig(name: ModelCarName, f: (rig: VehicleRig) => void): void {
  const rig = buildRig(vehicleKind(name), 0);
  try { f(rig); } finally { rig.dispose(); }
}

const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute("position").count) / 3;

for (const name of MODEL_CARS) {
  const real = REAL[name];
  describe(`the ${name} model`, () => {
    it("is baked at its real size, small enough to download, and credited with its licence", () => {
      const info = loaded[name].info;
      expect(info.size.length).toBeCloseTo(real.length, 1);
      // (the mirrors make it wider than the real one's quoted width)
      expect(info.size.width).toBeGreaterThan(real.width);
      expect(info.size.width).toBeLessThan(real.width + 0.4);
      expect(Math.abs(info.size.height - real.height)).toBeLessThan(0.1);
      expect(Math.abs(info.wheels[0]!.z - info.wheels[2]!.z - real.base)).toBeLessThan(0.05);
      expect(info.author).toBe("Ddiaz Design");
      expect(info.licence).toContain("CC BY-NC-SA 4.0");
      expect(info.source).toContain(real.uid);
      const bytes = readFileSync(`public/assets/vehicles/${name}.glb`).byteLength;
      expect(bytes).toBeLessThan(1_000_000);
      for (const f of ["public/assets/vehicles/CREDITS.md", "README.md", "ASSETS.md"]) {
        const text = readFileSync(f, "utf8");
        expect(text, f).toContain("Ddiaz Design");
        expect(text, f).toContain("CC BY-NC-SA 4.0");
        expect(text, f).toContain(real.uid);
        expect(text, f).toMatch(/non-commercial/i);
      }
    });

    it("has every piece within its budget of triangles, each level cheaper than the one before", () => {
      const t = loaded[name].info.triangles, P = loaded[name].pieces;
      for (const [piece, max] of Object.entries({ "near.body": 40000, "near.door": 5200, "near.steer": 1700, "near.wheel": 1900, "mid.body": 12500, "far.body": 4000 })) {
        expect(P[piece as keyof typeof P].idx.length / 3, piece).toBeLessThanOrEqual(max);
        expect(t[piece], piece).toBe(P[piece as keyof typeof P].idx.length / 3);
      }
      expect(t["near.body"]!).toBeGreaterThan(20000);
      expect(t["mid.body"]!).toBeLessThan(t["near.body"]! * 0.4);
      expect(t["far.body"]!).toBeGreaterThan(1500);
      expect(t["far.body"]!).toBeLessThan(t["mid.body"]! * 0.5);
      // (the traffic's and the car parks' four levels: the model's three, then the plain 4×4's plainest)
      const l = carLods(vehicleKind(name), 0), n = l.geometries.map(tris);
      expect(n).toHaveLength(4);
      for (let i = 1; i < 4; i++) expect(n[i]!).toBeLessThan(n[i - 1]!);
      expect(l.key).toContain("model");
    });

    it("has no maker's badge or name left in it", () => {
      const file = readFileSync(`public/assets/vehicles/${name}.glb`);
      // (the JSON chunk: the names of its nodes, meshes, materials, and its extras, which give the model's title only in its credit)
      const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString("utf8")) as { nodes: { name?: string }[]; meshes: { name?: string }[]; materials?: { name?: string }[]; images?: unknown[]; textures?: unknown[] };
      for (const o of [...json.nodes, ...json.meshes, ...(json.materials ?? [])]) expect(o.name ?? "", "a name").not.toMatch(BRANDS);
      // (nothing's drawn with the models' pictures, where some badges were: colours by corner only)
      expect(json.images ?? []).toHaveLength(0);
      expect(json.textures ?? []).toHaveLength(0);
      // and where the badges were (front, back, the steering wheel's middle, the wheels' middles) no chrome left standing out
      const P = loaded[name].pieces;
      const centre = (p: typeof P["near.wheel"]) => {
        let n = 0;
        for (let i = 0; i < p.pos.length / 3; i++) if (Math.hypot(p.pos[i * 3 + 1]!, p.pos[i * 3 + 2]!) < 0.035 && p.pos[i * 3]! > 0.02) n++;
        return n;
      };
      // (the wheel's hub: no little badge stood out in front of the rest)
      expect(centre(P["near.wheel"])).toBeLessThan(40);
    });

    it("until it has loaded there's no rig (the plain 4×4's drawn), no traffic of it, and it comes in as soon as it's loaded", () => {
      setModelCarSource(name, null);
      try {
        expect(modelCarMade(name)).toBeNull();
        expect(modelCarLods(name)).toBeNull();
        expect(() => buildRig(vehicleKind(name), 0)).toThrow();
        expect(vehicleParts(vehicleKind(name), 0).wheels).toHaveLength(4);
        for (let r = 0; r < 1; r += 0.002) expect(pickVehicle(r, "city").name).not.toBe(name);
      } finally {
        setModelCarSource(name, loaded[name]);
      }
      expect(modelCarSource(name)).toBe(loaded[name]);
      const seen = new Set<string>();
      for (let r = 0; r < 1; r += 0.001) seen.add(pickVehicle(r, "city").name);
      expect(seen.has(name)).toBe(true);
    });
  });

  describe(`the ${name} as a rig`, () => {
    it("is its real size, on its own four wheels (FL FR RL RR) where the physics has them", () => {
      withRig(name, rig => {
        rig.root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(rig.root), size = box.getSize(new THREE.Vector3());
        expect(Math.abs(size.z - real.length)).toBeLessThan(0.08);
        expect(box.min.y).toBeGreaterThan(-0.02);
        expect(box.min.y).toBeLessThan(0.02);
        const spec = driveSpec(name);
        expect(rig.wheels.map(w => w.name)).toEqual(["FL", "FR", "RL", "RR"]);
        const order = [spec.wheels.find(w => w.front && w.x > 0)!, spec.wheels.find(w => w.front && w.x < 0)!, spec.wheels.find(w => !w.front && w.x > 0)!, spec.wheels.find(w => !w.front && w.x < 0)!];
        rig.wheels.forEach((p, i) => {
          const s = order[i]!;
          expect(p.position.z).toBeCloseTo(s.z, 2);
          expect(Math.abs(p.position.x - s.x)).toBeLessThan(0.05);
          expect(p.position.y).toBeCloseTo(s.radius, 2);
          expect(p.children.length).toBe(1);
        });
        expect(Math.abs(rig.wheels[0]!.position.z - rig.wheels[2]!.position.z - real.base)).toBeLessThan(0.05);
        expect(spec.mass).toBeGreaterThanOrEqual(real.mass[0]);
        expect(spec.mass).toBeLessThanOrEqual(real.mass[1]);
        expect(spec.drive).toBe("all");
        expect(spec.gears).toHaveLength(real.gears);
        expect(spec.label).not.toMatch(BRANDS);
      });
    });

    it("wears its made-up number plates on the outside of its nose and tail, not sunk inside the body", () => {
      const body = loaded[name].pieces["near.body"], half = loaded[name].info.size.length / 2;
      FIT[name].plates.forEach((y, i) => {
        const end = i === 0 ? 1 : -1, z = endZ(body, y, end);
        expect(end * z).toBeGreaterThan(half - 0.3);
        expect(end * z).toBeLessThan(half + 0.01);
      });
    });

    it("its few parts: a body (its cabin and see-through glass), the door, the steering wheel, four wheels", () => {
      withRig(name, rig => {
        let meshes = 0, n = 0;
        const names = new Set<string>();
        rig.root.traverse(o => {
          names.add(o.name);
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          meshes++;
          n += tris(m.geometry);
          expect(m.castShadow, o.name).toBe(true);
        });
        for (const k of ["body", "door panel", "steering wheel"]) expect(names.has(k), k).toBe(true);
        expect(meshes).toBeLessThanOrEqual(8);
        expect(n).toBeLessThan(60000);
        const body = rig.root.getObjectByName("body") as THREE.InstancedMesh;
        expect(Array.isArray(body.material)).toBe(true);
        expect(body.geometry.groups.length).toBe(2);
        expect(body.geometry.groups[1]!.count).toBeGreaterThan(0);
        // the paint most of what's seen from the right and from above
        const ray = new THREE.Raycaster();
        let paint = 0, k = 0;
        rig.root.updateMatrixWorld(true);
        for (const [from, dir] of [[[-3, 0.9, 0], [1, 0, 0]], [[0, 4, 0], [0, -1, 0]]] as const) {
          for (let z = -real.length / 2 + 0.3; z <= real.length / 2 - 0.3; z += 0.2) {
            ray.set(new THREE.Vector3(from[0], from[1], from[2] + z), new THREE.Vector3(...dir));
            const h = ray.intersectObject(body, false)[0];
            if (!h) continue;
            k++;
            if (body.geometry.getAttribute("aPart").getX(h.face!.a) === PART.PAINT) paint++;
          }
        }
        expect(k).toBeGreaterThan(30);
        expect(paint / k).toBeGreaterThan(0.5);
      });
    });

    it("its driver's door on the left (+x), hinged at its front edge, swinging out", () => {
      withRig(name, rig => {
        const d = rig.door!;
        expect(d).not.toBeNull();
        rig.root.updateMatrixWorld(true);
        const shut = new THREE.Box3().setFromObject(d.pivot);
        expect(shut.max.z).toBeLessThan(d.pivot.position.z + 0.03);
        expect(shut.min.z).toBeGreaterThan(-0.4);
        expect(shut.min.y).toBeLessThan(0.65);
        expect(shut.max.y).toBeGreaterThan(1.6);
        expect(d.pivot.position.x).toBeGreaterThan(0.8);
        expect(d.handleOutside.x).toBeGreaterThan(0.9);
        expect(d.handleOutside.z).toBeGreaterThan(shut.min.z);
        expect(d.handleOutside.z).toBeLessThan(shut.max.z);
        expect(d.handleInside.x).toBeLessThan(d.handleOutside.x - 0.05);
        expect(d.standAt.x).toBeGreaterThan(d.handleOutside.x + 0.3);
        const local = d.pivot.worldToLocal(d.handleOutside.clone());
        d.open(1);
        rig.root.updateMatrixWorld(true);
        expect(d.pivot.localToWorld(local.clone()).x).toBeGreaterThan(d.handleOutside.x + 0.4);
        expect(Math.abs(d.pivot.rotation.y)).toBeGreaterThan(THREE.MathUtils.degToRad(55));
        expect(Math.abs(d.pivot.rotation.y)).toBeLessThan(THREE.MathUtils.degToRad(72));
      });
    });

    it("seats its driver on the left behind the wheel, and gets them in by the door and out again", () => {
      withRig(name, rig => {
        const st = rig.steering, hip = rig.seat.hip, feet = rig.seat.feet;
        expect(hip.x).toBeGreaterThan(0.3);
        expect(st.center.x).toBeCloseTo(hip.x, 5);
        expect(st.center.z - hip.z).toBeGreaterThan(0.35);
        expect(st.center.z - hip.z).toBeLessThan(0.65);
        expect(st.center.y - hip.y).toBeGreaterThan(0.2);
        expect(st.center.y - hip.y).toBeLessThan(0.42);
        expect(st.axis.z).toBeLessThan(-0.8);
        expect(st.axis.y).toBeGreaterThan(0.3);
        expect(st.radius).toBeGreaterThan(0.16);
        expect(st.radius).toBeLessThan(0.21);
        expect(feet.z).toBeGreaterThan(hip.z + 0.6);
        expect(feet.y).toBeLessThan(hip.y - 0.15);
        const cab: Cabin = cabinOf(rig, name).cabin;
        expect(cab.style).toBe("door");
        // (a seated adult's head about 0.85 m over the hip: under the roof's lining, which is low for a sunroof's frame in these)
        expect(cab.roof - (hip.y + 0.85)).toBeGreaterThan(-0.01);
        expect(cab.roof).toBeLessThan(2.1);
        const s = approachSpot(cab);
        const into = boardingScript(cab, "in", ME, { at: [s.at[0] + 0.15, 0, s.at[1] - 0.1], yaw: s.yaw + 0.3 });
        expect(into.phases.map(p => p.name)).toEqual(["reach", "open", "step", "sit", "close", "grip"]);
        const end = into.sample(into.total);
        expect(end.sit).toBe(1);
        expect(end.door).toBe(0);
        expect(end.hands.lWheel).toBeCloseTo(1, 6);
        expect(end.hands.rWheel).toBeCloseTo(1, 6);
        for (let t = 0; t <= into.total; t += 1 / 60) for (const f of into.sample(t, newSample()).foot) expect(f.y).toBeGreaterThanOrEqual(ME.ankle - 1e-6);
        const out = boardingScript(cab, "out", ME), last = out.sample(out.total);
        expect(last.sit).toBe(0);
        expect(last.body.x).toBeGreaterThan(cab.side + 0.2);
        // the hands on its round rim, straight ahead and through a turn to full lock and back
        const grip = { left: new THREE.Vector3(), right: new THREE.Vector3() }, h = new SteeringHands(), spec = driveSpec(name);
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

    it("shows two headlamps lighting the road, running lights, tail and brake lamps, reversing lamps, indicators", () => {
      const made = modelCarMade(name)!;
      const heads = made.lamps.filter(l => l.part === PART.HEAD);
      expect(heads).toHaveLength(2);
      const [a, b] = heads.sort((p, q) => q.p[0] - p.p[0]) as [typeof heads[0], typeof heads[0]];
      expect(a.p[0]).toBeGreaterThan(0.4);
      expect(b.p[0]).toBeLessThan(-0.4);
      for (const l of heads) {
        expect(l.p[2]).toBeGreaterThan(real.length / 2 - 0.5);
        expect(l.p[1]).toBeGreaterThan(0.7);
        expect(l.p[1]).toBeLessThan(1.2);
      }
      for (const part of [PART.TAIL, PART.REVERSE, PART.IND_L, PART.IND_R]) expect(made.lamps.filter(l => l.part === part).length, `lamps ${part}`).toBeGreaterThanOrEqual(1);
      expect(made.lamps.filter(l => l.part === PART.TAIL).length).toBeGreaterThanOrEqual(2);
      const part = made.body.getAttribute("aPart"), pos = made.body.getAttribute("position");
      let drl = 0, tail = 0, reverse = 0;
      for (let i = 0; i < part.count; i++) {
        const p = part.getX(i), z = pos.getZ(i);
        if (p === PART.DRL && z > 1.5) drl++;
        if (p === PART.TAIL && z < -1.5) tail++;
        if (p === PART.REVERSE && z < -1.5) reverse++;
      }
      for (const [k, c] of Object.entries({ drl, tail, reverse })) expect(c, k).toBeGreaterThan(0);
      // the game's two beams, one from each headlamp
      const scene = new THREE.Scene(), rig = buildRig(vehicleKind(name), 0);
      scene.add(rig.root);
      rig.lights.set({ head: 1, brake: 0, reverse: 0, drl: 1 }, 1);
      const beams = scene.children.filter(o => (o as THREE.SpotLight).isSpotLight) as THREE.SpotLight[];
      expect(beams).toHaveLength(2);
      const xs = beams.map(l => l.position.x).sort((p, q) => q - p);
      expect(xs[0]!).toBeCloseTo(a.p[0], 2);
      expect(xs[1]!).toBeCloseTo(b.p[0], 2);
      for (const l of beams) expect(l.intensity).toBeGreaterThan(0);
      // its brake lamps come on smoothly with the pedal
      const now = rig.lights.now!, seen: number[] = [];
      for (let i = 0; i < 12; i++) { rig.lights.set({ head: 0, brake: 1, reverse: 0 }, 1 / 60); seen.push(now.brake); }
      expect(seen[0]!).toBeGreaterThan(0);
      expect(seen[0]!).toBeLessThan(0.3);
      expect(seen[7]!).toBeCloseTo(1, 2);
      for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeGreaterThanOrEqual(seen[i - 1]!);
      rig.dispose();
    });
  });
}

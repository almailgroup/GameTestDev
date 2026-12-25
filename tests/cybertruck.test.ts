import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { cyberFromScene, cyberMade, cyberSource, HEAD_FROM, RIM, rimRadius, setCyberSource, type CyberSource } from "../src/world/traffic/cybertruck";
import { buildRig, type VehicleRig } from "../src/world/traffic/vehicleRig";
import { carLods, vehicleKind } from "../src/world/traffic/vehicles";
import { PART } from "../src/world/traffic/carMesh";
import { driveSpec } from "../src/engine/vehicle/specs";
import { cabinOf } from "../src/playground/drive/DriverBody";
import { UNMEASURED_SEATS } from "../src/world/traffic/occupants";
import { approachSpot, boardingScript, newSample, type Cabin, type Person } from "../src/engine/animation/Boarding";
import { SteeringHands, wheelAngle } from "../src/engine/animation/Seated";

/**
 * The Cybertruck (world/traffic/cybertruck.ts): the baked model (tools/build-vehicles.mjs) read as
 * the game reads it, and the driveable rig made from it: its size, its own wheels, the driver's
 * door cut out of it, the cabin, the steering wheel's squared-off rim, the lamps.
 */

const FILE = "public/assets/vehicles/cybertruck.glb";
const ME: Person = { pelvis: 0.95, ankle: 0.08, stance: 0.11 };
let loaded: CyberSource;

beforeAll(async () => {
  const buf = readFileSync(FILE);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const g = await loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, "");
  loaded = cyberFromScene(g.scene);
  setCyberSource(loaded);
});

const kind = () => vehicleKind("cybertruck");

function withRig(f: (rig: VehicleRig) => void): void {
  const rig = buildRig(kind(), 0);
  try { f(rig); } finally { rig.dispose(); }
}

describe("the Cybertruck's model", () => {
  it("is baked at its real size, and credited", () => {
    const info = loaded.info;
    // (5.68 m long, about 2 m wide without mirrors, 1.79 m tall: the model's a little taller)
    expect(info.size.length).toBeCloseTo(5.68, 1);
    expect(info.size.width).toBeGreaterThan(1.9);
    expect(info.size.width).toBeLessThan(2.03);
    expect(info.size.height).toBeGreaterThan(1.79);
    expect(info.size.height).toBeLessThan(1.95);
    expect(readFileSync(FILE).byteLength).toBeLessThan(200_000);
    for (const f of ["public/assets/vehicles/CREDITS.md", "README.md"]) {
      const text = readFileSync(f, "utf8");
      expect(text, f).toContain("Lexyc16");
      expect(text, f).toContain("CC BY 4.0");
      expect(text, f).toContain("f12e67159f75486bb21213e573520612");
    }
  });

  it("until it has loaded there's no rig and nothing drawn (no stand-in); then its own shape and wheels", () => {
    setCyberSource(null);
    try {
      expect(cyberMade()).toBeNull();
      expect(() => buildRig(kind(), 0)).toThrow();
    } finally {
      setCyberSource(loaded);
    }
    expect(cyberSource()).toBe(loaded);
    const p = carLods(kind(), 0)!;
    expect(p.wheels).toHaveLength(4);
    expect(p.wheels.filter(w => w.front)).toHaveLength(2);
  });
});

describe("the Cybertruck as a rig", () => {
  it("is its real size, on its own four wheels (FL FR RL RR) where the physics has them", () => {
    withRig(rig => {
      rig.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(rig.root), size = box.getSize(new THREE.Vector3());
      expect(size.z).toBeGreaterThan(5.62);
      expect(size.z).toBeLessThan(5.74);
      expect(size.x).toBeLessThanOrEqual(kind().width + 0.01);
      expect(size.y).toBeGreaterThan(1.79);
      expect(size.y).toBeLessThan(kind().height + 0.01);
      expect(box.min.y).toBeGreaterThan(-0.02);
      expect(box.min.y).toBeLessThan(0.02);
      const spec = driveSpec("cybertruck");
      expect(rig.wheels.map(w => w.name)).toEqual(["FL", "FR", "RL", "RR"]);
      const order = [spec.wheels.find(w => w.front && w.x > 0)!, spec.wheels.find(w => w.front && w.x < 0)!, spec.wheels.find(w => !w.front && w.x > 0)!, spec.wheels.find(w => !w.front && w.x < 0)!];
      rig.wheels.forEach((p, i) => {
        const s = order[i]!;
        expect(p.rotation.order).toBe("YXZ");
        expect(p.position.z).toBeCloseTo(s.z, 3);
        expect(Math.abs(p.position.x - s.x)).toBeLessThan(0.05);
        expect(p.position.y).toBeCloseTo(s.radius, 3);
        // (its own wheel, drawn with the car material)
        expect(p.children.length).toBe(1);
        expect((p.children[0] as THREE.InstancedMesh).isInstancedMesh).toBe(true);
      });
      // the wheelbase within 4 % of the real 3.81 m, the tyres a 35-inch one's size or a little more, the track about 1.7 m
      const base = rig.wheels[0]!.position.z - rig.wheels[2]!.position.z;
      expect(Math.abs(base / 3.81 - 1)).toBeLessThan(0.04);
      expect(spec.wheels[0]!.radius).toBeGreaterThan(0.44);
      expect(spec.wheels[0]!.radius).toBeLessThan(0.49);
      expect(rig.wheels[0]!.position.x - rig.wheels[1]!.position.x).toBeGreaterThan(1.62);
      expect(rig.wheels[0]!.position.x - rig.wheels[1]!.position.x).toBeLessThan(1.8);
      // its physics: the real truck's weight, all four wheels driven, one fixed reduction
      expect(spec.mass).toBeGreaterThan(3000);
      expect(spec.mass).toBeLessThan(3300);
      expect(spec.drive).toBe("all");
      expect(spec.gears).toHaveLength(1);
      expect(spec.suspension.front.kind).toBe("air");
      expect(spec.length).toBeLessThanOrEqual(kind().length + 0.01);
    });
  });

  it("a car's few parts: a body (with its cabin and see-through glass), the door, the wheel, four wheels", () => {
    withRig(rig => {
      let meshes = 0, tris = 0;
      const names = new Set<string>();
      rig.root.traverse(o => {
        names.add(o.name);
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        meshes++;
        tris += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute("position").count) / 3;
        // (its number plates lie flat on it: they cast none of their own)
        expect(m.castShadow, o.name).toBe(o.name !== "number plates");
      });
      for (const n of ["body", "door panel", "steering wheel", "number plates"]) expect(names.has(n), n).toBe(true);
      // (its cabin's four materials and the screen's, its door's card's three)
      for (const n of ["cabin", "door card", "screen"]) expect(names.has(n), n).toBe(true);
      expect(meshes).toBeLessThanOrEqual(17);
      expect(tris).toBeLessThan(60000);
      // (the glass in its own group, drawn with the tinted see-through material)
      const body = rig.root.getObjectByName("body") as THREE.InstancedMesh;
      expect(Array.isArray(body.material)).toBe(true);
      expect(body.geometry.groups.length).toBe(2);
      expect(body.geometry.groups[1]!.count).toBeGreaterThan(0);
      // its outside bare stainless steel: most of what's seen from outside, to the side and from above
      const ray = new THREE.Raycaster();
      let steel = 0, n = 0;
      rig.root.updateMatrixWorld(true);
      // (from the right, the side without the door, and from above)
      for (const [from, dir] of [[[-3, 1, 0], [1, 0, 0]], [[-3, 0.75, 0], [1, 0, 0]], [[0, 4, 0], [0, -1, 0]]] as const) {
        for (let z = -2.6; z <= 2.6; z += 0.2) {
          ray.set(new THREE.Vector3(from[0], from[1], from[2] + z), new THREE.Vector3(...dir));
          const h = ray.intersectObject(body, false)[0];
          if (!h) continue;
          n++;
          if (body.geometry.getAttribute("aPart").getX(h.face!.a) === PART.STEEL) steel++;
        }
      }
      expect(n).toBeGreaterThan(40);
      expect(steel / n).toBeGreaterThan(0.4);
    });
  });

  it("its driver's door on the left (+x), hinged at its front edge, swinging out about 68°", () => {
    withRig(rig => {
      const d = rig.door!;
      expect(d).not.toBeNull();
      rig.root.updateMatrixWorld(true);
      const shut = new THREE.Box3().setFromObject(d.pivot);
      // (the front door's panel: from the B pillar to the front wheel's arch, sill to roof)
      expect(shut.min.z).toBeGreaterThan(0.05);
      expect(shut.max.z).toBeLessThan(d.pivot.position.z + 0.02);
      expect(shut.max.z).toBeGreaterThan(d.pivot.position.z - 0.02);
      expect(shut.min.y).toBeLessThan(0.6);
      expect(shut.max.y).toBeGreaterThan(1.8);
      expect(shut.max.x).toBeGreaterThan(0.85);
      expect(d.pivot.position.x).toBeGreaterThan(0.8);
      // the handle outside, the pull inside inboard of it, where to stand further out
      expect(d.handleOutside.x).toBeGreaterThan(0.9);
      expect(d.handleOutside.z).toBeGreaterThan(shut.min.z);
      expect(d.handleOutside.z).toBeLessThan(shut.max.z);
      expect(d.handleInside.x).toBeLessThan(d.handleOutside.x - 0.05);
      expect(d.standAt.x).toBeGreaterThan(d.handleOutside.x + 0.3);
      expect(d.standAt.y).toBe(0);
      // opening takes its back edge out, and up to about 65–70°
      const local = d.pivot.worldToLocal(d.handleOutside.clone());
      d.open(1);
      rig.root.updateMatrixWorld(true);
      expect(d.pivot.localToWorld(local.clone()).x).toBeGreaterThan(d.handleOutside.x + 0.4);
      expect(Math.abs(d.pivot.rotation.y)).toBeGreaterThan(THREE.MathUtils.degToRad(60));
      expect(Math.abs(d.pivot.rotation.y)).toBeLessThan(THREE.MathUtils.degToRad(72));
    });
  });

  it("shut, the door is what's seen at its place; open, the opening shows the cabin, not through the car", () => {
    withRig(rig => {
      const d = rig.door!, ray = new THREE.Raycaster();
      const hit = (y: number, z: number) => {
        rig.root.updateMatrixWorld(true);
        ray.set(new THREE.Vector3(3, y, z), new THREE.Vector3(-1, 0, 0));
        return ray.intersectObject(rig.root, true)[0];
      };
      const spots: [number, number][] = [];
      for (const y of [0.65, 0.9, 1.15, 1.5]) for (const z of [0.35, 0.7, 1.05]) spots.push([y, z]);
      for (const [y, z] of spots) {
        const h = hit(y, z)!;
        expect(h, `${y} ${z}`).toBeDefined();
        let o: THREE.Object3D | null = h.object, inDoor = false;
        for (; o; o = o.parent) if (o === d.pivot) inDoor = true;
        expect(inDoor, `${y} ${z}`).toBe(true);
        expect(h.point.x).toBeGreaterThan(0.7);
      }
      d.open(1);
      for (const [y, z] of spots) {
        const h = hit(y, z);
        // (something inside: a seat, the door's lining, the far side's trim, never the open air past the car)
        expect(h, `${y} ${z}`).toBeDefined();
        expect(h!.point.x, `${y} ${z}`).toBeGreaterThan(-0.9);
      }
    });
  });

  it("has the seats the traffic counts on for it (it isn't measured beforehand): one beside the driver and three behind", () => {
    withRig(rig => {
      const seats = cabinOf(rig, kind().category).cabin.seats!;
      expect(seats.length).toBe(UNMEASURED_SEATS.cyber);
      expect(seats.map(s => s.row).sort()).toEqual([0, 1, 1, 1]);
    });
  });

  it("seats its driver: on the left behind the wheel, the head well under the roof, the feet ahead on the floor", () => {
    withRig(rig => {
      const st = rig.steering, hip = rig.seat.hip, feet = rig.seat.feet;
      expect(hip.x).toBeGreaterThan(0.3);
      expect(st.center.x).toBeCloseTo(hip.x, 5);
      expect(st.center.z - hip.z).toBeGreaterThan(0.3);
      expect(st.center.z - hip.z).toBeLessThan(0.55);
      expect(st.center.y - hip.y).toBeGreaterThan(0.3);
      expect(st.center.y - hip.y).toBeLessThan(0.42);
      expect(st.axis.z).toBeLessThan(-0.8);
      expect(st.axis.y).toBeGreaterThan(0.3);
      expect(feet.z).toBeGreaterThan(hip.z + 0.6);
      expect(feet.y).toBeLessThan(hip.y - 0.15);
      const parts = cabinOf(rig, "pickup"), cab = parts.cabin;
      expect(cab.style).toBe("door");
      // (a seated adult's head is about 0.85 m over the hip: 10 cm under the roof at least)
      expect(cab.roof - (hip.y + 0.85)).toBeGreaterThan(0.1);
      // the roof's not miles off either: it's over the seat, not missed
      expect(cab.roof).toBeLessThan(2);
      expect(cab.door!.angle).toBeLessThan(0);
      expect(cab.side).toBeGreaterThan(0.8);
    });
  });

  it("gets its driver in by the door and out again, as the other cars do", () => {
    withRig(rig => {
      const cab: Cabin = cabinOf(rig, "pickup").cabin;
      const s = approachSpot(cab);
      const into = boardingScript(cab, "in", ME, { at: [s.at[0] + 0.15, 0, s.at[1] - 0.1], yaw: s.yaw + 0.3 });
      expect(into.phases.map(p => p.name)).toEqual(["reach", "open", "step", "sit", "close", "grip"]);
      const end = into.sample(into.total);
      expect(end.sit).toBe(1);
      expect(end.door).toBe(0);
      expect(end.hands.lWheel).toBeCloseTo(1, 6);
      expect(end.hands.rWheel).toBeCloseTo(1, 6);
      // the feet over the (high) sill and never under the ground
      for (let t = 0; t <= into.total; t += 1 / 60) {
        const k = into.sample(t, newSample());
        for (const f of k.foot) {
          expect(f.y).toBeGreaterThanOrEqual(ME.ankle - 1e-6);
          if (Math.abs(f.x - cab.side) < 0.05) expect(f.y).toBeGreaterThan(cab.sill + ME.ankle);
        }
      }
      const out = boardingScript(cab, "out", ME), last = out.sample(out.total);
      expect(last.sit).toBe(0);
      expect(last.body.x).toBeGreaterThan(cab.side + 0.2);
    });
  });

  it("has a squared-off wheel (steer-by-wire, about 170° to lock), the hands on its rim straight ahead and at full lock", () => {
    withRig(rig => {
      const st = rig.steering, out = { left: new THREE.Vector3(), right: new THREE.Vector3() };
      expect(st.lockAngle).toBeGreaterThan(THREE.MathUtils.degToRad(150));
      expect(st.lockAngle).toBeLessThan(THREE.MathUtils.degToRad(190));
      // (wider than it's tall: its half width to 9 and 3, a little less up and down)
      expect(st.radius).toBeCloseTo(RIM.a, 6);
      expect(rimRadius(Math.PI / 2)).toBeCloseTo(RIM.b, 6);
      expect(rimRadius(Math.PI / 4)).toBeGreaterThan(Math.hypot(RIM.a, RIM.b) / Math.SQRT2);
      const onRim = (wheel: number, hand: [number, number]) => {
        st.set(wheel);
        for (const [i, p] of [[0, out.left], [1, out.right]] as const) {
          st.grips(hand[i]!, out);
          const r = p.clone().sub(st.center);
          // in the rim's plane, as far out as the rim is where that hand holds it
          expect(Math.abs(r.dot(st.axis))).toBeLessThan(1e-6);
          expect(r.length()).toBeCloseTo(rimRadius((i === 0 ? 0 : Math.PI) + hand[i]! - wheel), 4);
        }
      };
      onRim(0, [0, 0]);
      st.grips(0, out);
      expect(out.left.x).toBeGreaterThan(out.right.x);
      expect(out.left.distanceTo(out.right)).toBeCloseTo(RIM.a * 2, 4);
      // through a turn to full lock and back, the game's hands stay on the rim
      const h = new SteeringHands(), spec = driveSpec("cybertruck");
      h.reset(0);
      for (let t = 0; t < 3; t += 1 / 60) {
        const w = wheelAngle(spec.steer * Math.min(1, t / 1.2) * (t < 2 ? 1 : -1), spec.steer, st.lockAngle);
        h.update(w, 1 / 60);
        onRim(w, [h.hand(0).angle, h.hand(1).angle]);
      }
      st.set(0);
    });
  });

  it("shows two headlamps, at the light bar's two ends, lighting the road from either side", () => {
    const made = cyberMade()!;
    const heads = made.lamps.filter(l => l.part === PART.HEAD);
    expect(heads).toHaveLength(2);
    const [a, b] = heads.sort((p, q) => q.p[0] - p.p[0]) as [typeof heads[0], typeof heads[0]];
    expect(a.p[0]).toBeGreaterThan(HEAD_FROM);
    expect(b.p[0]).toBeLessThan(-HEAD_FROM);
    for (const l of heads) {
      expect(l.p[2]).toBeGreaterThan(2.7);
      expect(l.p[1]).toBeGreaterThan(0.95);
      expect(l.p[1]).toBeLessThan(1.2);
    }
    // the bar's middle a running light (lit while driven), its ends the headlamps; the red bar behind brake and tail; reversing lamps under it
    const part = made.body.getAttribute("aPart"), pos = made.body.getAttribute("position");
    let mid = 0, ends = 0, brake = 0, reverse = 0;
    for (let i = 0; i < part.count; i++) {
      const p = part.getX(i), x = Math.abs(pos.getX(i)), z = pos.getZ(i);
      if (p === PART.DRL && z > 2.5 && x < HEAD_FROM) mid++;
      if (p === PART.HEAD) { ends++; expect(x).toBeGreaterThan(HEAD_FROM - 0.01); }
      if (p === PART.TAIL && z < -2.5) brake++;
      if (p === PART.REVERSE && z < -2.4) reverse++;
    }
    for (const [n, c] of Object.entries({ mid, ends, brake, reverse })) expect(c, n).toBeGreaterThan(0);
    expect(made.lamps.filter(l => l.part === PART.TAIL).length).toBeGreaterThanOrEqual(2);
    expect(made.lamps.filter(l => l.part === PART.REVERSE)).toHaveLength(2);
    // the beams: the game's two, one from each end of the bar
    const scene = new THREE.Scene(), rig = buildRig(kind(), 0);
    scene.add(rig.root);
    rig.lights.set({ head: 1, brake: 0, reverse: 0, drl: 1 }, 1);
    const beams = scene.children.filter(o => (o as THREE.SpotLight).isSpotLight) as THREE.SpotLight[];
    expect(beams).toHaveLength(2);
    const xs = beams.map(l => l.position.x).sort((p, q) => q - p);
    expect(xs[0]!).toBeCloseTo(a.p[0], 2);
    expect(xs[1]!).toBeCloseTo(b.p[0], 2);
    for (const l of beams) {
      expect(l.intensity).toBeGreaterThan(0);
      expect(l.position.z).toBeGreaterThan(2.8);
    }
    // the lamps' faces lit: head, and the running lights on (driven)
    const body = rig.root.getObjectByName("body") as THREE.InstancedMesh, lamp = body.geometry.getAttribute("iLamp");
    expect(lamp.getX(0)).toBe(1);
    expect(lamp.getW(0)).toBeLessThan(4);
    rig.lights.set({ head: 0, brake: 0, reverse: 0, drl: 0 }, 1);
    expect(lamp.getW(0)).toBeGreaterThanOrEqual(4);
    rig.dispose();
  });

  it("its brake lamps (the red bar) come on and go off smoothly with the pedal; the reversing lamps with reverse", () => {
    withRig(rig => {
      const now = rig.lights.now!, seen: number[] = [];
      for (let i = 0; i < 12; i++) { rig.lights.set({ head: 0, brake: 1, reverse: 0 }, 1 / 60); seen.push(now.brake); }
      expect(seen[0]!).toBeGreaterThan(0);
      expect(seen[0]!).toBeLessThan(0.3);
      expect(seen[2]!).toBeLessThan(0.9);
      expect(seen[7]!).toBeCloseTo(1, 2);
      for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeGreaterThanOrEqual(seen[i - 1]!);
      for (let i = 0; i < 15; i++) rig.lights.set({ head: 0, brake: 0, reverse: 0 }, 1 / 60);
      expect(now.brake).toBe(0);
      rig.lights.set({ head: 0, brake: 0, reverse: 1 }, 1);
      expect(now.reverse).toBe(1);
      // (every part's faces told: the body's and the door's)
      for (const n of ["body", "door panel"]) {
        const m = rig.root.getObjectByName(n) as THREE.InstancedMesh;
        expect(m.geometry.getAttribute("iLamp").getZ(0), n).toBe(1);
      }
    });
  });
});

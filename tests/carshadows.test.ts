import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { CAR_SPOTS, clearCars } from "../src/world/env/carSpots";
import { CasterView, SHADOW_ONLY, shadowsOf } from "../src/world/env/shadowPass";
import { Kit } from "../src/world/kit/Kit";
import { CarShadows } from "../src/world/traffic/carShadows";
import { ParkedCars } from "../src/world/traffic/ParkedCars";
import { Traffic } from "../src/world/traffic/Traffic";
import { buildRig } from "../src/world/traffic/vehicleRig";
import { carLods, vehicleKind } from "../src/world/traffic/vehicles";
import { useModelCars } from "./helpers/modelCars";

/** The sun's shadow map: only what's in it and seen, the vehicles by a plain stand-in (env/shadowPass.ts, traffic/carShadows.ts). */

/** a scene with a sun as the game's is set up (Environment.ts), and what the renderer does before it draws the shadow map */
function sunny(eye = new THREE.Vector3(4, 1.7, 0), to = new THREE.Vector3(4, 1.7, 100), light = new THREE.Vector3(0.5, 0.8, 0)) {
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 2000), c = sun.shadow.camera;
  c.left = c.bottom = -45; c.right = c.top = 45; c.near = 1; c.far = 320;
  c.updateProjectionMatrix();
  sun.castShadow = true;
  sun.position.copy(light).normalize().multiplyScalar(160);
  scene.add(sun, sun.target);
  shadowsOf(scene, sun);
  camera.position.copy(eye);
  camera.lookAt(to);
  const pass = () => {
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    scene.onBeforeRender(null as never, scene, camera, null as never, null as never, null as never);
    sun.shadow.updateMatrices(sun);
  };
  return { scene, sun, camera, pass, view: sun.shadow.getFrustum() as CasterView };
}

const hulls = (scene: THREE.Scene) => scene.children.filter(o => o.name.startsWith("car shadows") && o.visible) as THREE.InstancedMesh[];
const cast = (scene: THREE.Scene) => hulls(scene).reduce((n, m) => n + m.count, 0);

beforeAll(async () => {
  await useModelCars();
});

describe("what goes into the sun's shadow map", () => {
  const ball = (x: number, y: number, z: number, r = 1) => new THREE.Sphere(new THREE.Vector3(x, y, z), r);

  it("what's in its box and in view; not what's out of the box", () => {
    const { pass, view } = sunny();
    pass();
    expect(view.intersectsSphere(ball(4, 1, 20))).toBe(true);
    expect(view.intersectsSphere(ball(4, 1, 90))).toBe(false);
  });

  it("not what's behind the eye with its shadow falling behind too, but what's out of view and throws its shadow into it", () => {
    // (the sun low behind the eye: long shadows ahead)
    const low = sunny(undefined, undefined, new THREE.Vector3(0, 0.3, -1));
    low.pass();
    expect(low.view.intersectsSphere(ball(4, 8, -12))).toBe(true);
    // (and low in front: what's behind throws its shadow further behind)
    const ahead = sunny(undefined, undefined, new THREE.Vector3(0, 0.3, 1));
    ahead.pass();
    expect(ahead.view.intersectsSphere(ball(4, 8, -12))).toBe(false);
    // (from the side: out of view to the sun's side it falls into view, to the other it doesn't)
    const side = sunny(undefined, undefined, new THREE.Vector3(1, 0.4, 0));
    side.pass();
    expect(side.view.intersectsSphere(ball(24, 6, 12))).toBe(true);
    expect(side.view.intersectsSphere(ball(-24, 6, 12))).toBe(false);
  });

  it("everything seen by whichever camera is drawing, and the stand-ins, which no camera sees", () => {
    const { sun, pass, camera } = sunny();
    camera.layers.enable(1);
    pass();
    const its = sun.shadow.camera.layers;
    for (const l of [0, 1, SHADOW_ONLY]) { const t = new THREE.Layers(); t.set(l); expect(its.test(t)).toBe(true); }
    camera.layers.set(0);
    pass();
    const phone = new THREE.Layers(), stand = new THREE.Layers();
    phone.set(1); stand.set(SHADOW_ONLY);
    expect(its.test(phone)).toBe(false);
    expect(its.test(stand)).toBe(true);
    expect(camera.layers.test(stand)).toBe(false);
  });
});

describe("the vehicles' shadows", () => {
  const straight = { pts: [[0, -700], [0, 700]] as [number, number][], width: 14, lanes: 2, oneWay: false, kind: "main" as const, speed: 16 };

  it("the traffic: each vehicle in the map casts one plain shape where it stands, the rest none", () => {
    const { scene, pass, view, camera } = sunny();
    const t = new Traffic(scene, [straight], { seed: 3 });
    for (let i = 0; i < 300; i++) t.update(1 / 30, new THREE.Vector3(4, 0, 0), camera);
    pass();
    const all = t.near(0, 0, 1e5), at = new THREE.Vector3(), m = new THREE.Matrix4(), got: string[] = [];
    for (const h of hulls(scene)) {
      expect(h.castShadow && h.frustumCulled === false && !camera.layers.test(h.layers)).toBe(true);
      // (four or five thousand triangles at most, its wheels with it)
      expect(h.geometry.drawRange.count / 3).toBeLessThan(5500);
      for (let i = 0; i < h.count; i++) { h.getMatrixAt(i, m); at.setFromMatrixPosition(m); got.push(`${at.x.toFixed(2)} ${at.z.toFixed(2)}`); }
    }
    // (all well inside it and in view are there)
    const sure = all.filter(v => view.containsPoint(at.set(v.x, 1, v.z)) && view.eye.containsPoint(at));
    expect(sure.length).toBeGreaterThan(0);
    for (const v of sure) expect(got).toContain(`${v.x.toFixed(2)} ${v.z.toFixed(2)}`);
    expect(got.length).toBeLessThan(all.length);
    // (and nothing of the traffic's own casts one)
    for (const o of scene.children) if (o.name.startsWith("traffic")) expect(o.castShadow, o.name).toBe(false);
    t.dispose();
    pass();
    expect(cast(scene)).toBe(0);
  });

  it("the parked ones: in view or not, those near; one up on blocks without wheels", () => {
    clearCars();
    const k = new Kit("test", () => {});
    k.place(4, 0, 12, 0, () => k.vehicle("rav4", 0, 0, 0, 0, 0));
    k.place(4, 0, 300, 0, () => k.vehicle("rav4", 0, 0, 0, 0, 0));
    const { scene, pass, camera } = sunny(), layer = new ParkedCars(scene, { range: 420, nearMax: 6 });
    layer.update(camera);
    pass();
    expect(cast(scene)).toBe(1);
    const whole = hulls(scene)[0]!.geometry.drawRange.count;
    CAR_SPOTS.list[0]!.bare = true;
    pass();
    expect(cast(scene)).toBe(1);
    expect(hulls(scene)[0]!.geometry.drawRange.count).toBeLessThan(whole);
    layer.dispose();
    clearCars();
  });

  it("a rig: the plain shape while its door's shut, itself while it's open", () => {
    const { scene, pass } = sunny(), kind = vehicleKind("cybertruck"), rig = buildRig(kind, 0), l = carLods(kind, 0)!;
    rig.root.position.set(4, 0, 10);
    scene.add(rig.root);
    const own = () => { let n = 0; rig.root.traverse(o => { if (o.castShadow) n++; }); return n; }, before = own();
    expect(before).toBeGreaterThan(0);
    const source = (s: CarShadows) => s.rig(l, rig);
    CarShadows.in(scene).sources.add(source);
    pass();
    expect(cast(scene)).toBe(1);
    expect(own()).toBe(0);
    rig.door!.open(0.5);
    pass();
    expect(cast(scene)).toBe(0);
    expect(own()).toBe(before);
    rig.door!.open(0);
    pass();
    expect(own()).toBe(0);
    // (handed to someone else: as it was made)
    rig.ownShadow = true;
    expect(own()).toBe(before);
    CarShadows.in(scene).sources.delete(source);
    rig.dispose();
  });

  it("grows for as many as there are", () => {
    const { scene, pass } = sunny(), l = carLods(vehicleKind("rav4"), 0)!, m = new THREE.Matrix4();
    const source = (s: CarShadows) => { for (let i = 0; i < 30; i++) s.add(l, m.makeTranslation(4, 0, 5 + i).elements, 0); };
    CarShadows.in(scene).sources.add(source);
    pass();
    expect(cast(scene)).toBe(30);
    expect(hulls(scene)).toHaveLength(1);
    hulls(scene)[0]!.getMatrixAt(3, m);
    expect(m.elements[14]).toBe(8);
  });
});

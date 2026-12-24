import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Traffic } from "../src/world/traffic/Traffic";
import type { Road } from "../src/world/traffic/roads";
import { VEHICLES, carLods, parked } from "../src/world/traffic/vehicles";
import { useModelCars } from "./helpers/modelCars";
import { Kit } from "../src/world/kit/Kit";
import { MODELS } from "../src/world/traffic/catalog";
import { madeSize, rollAngle, steerFromArc, WheelBatch, wheelGeometry, wheelMatrix, wheelTriangles, type WheelSpot } from "../src/world/traffic/wheels";
import { WHEEL_LEVELS, WHEEL_TRIANGLES } from "../src/world/traffic/wheelShapes";

const DT = 1 / 30;

/** a straight two-way road along z, through the origin, `lanes` each way of 3.5 m */
const straight = (lanes: number): Road => ({ pts: [[0, -700], [0, 700]], width: lanes * 7, lanes, oneWay: false, kind: "main", speed: 16 });

/** run the traffic for `seconds`, calling `each` after every step */
function run(t: Traffic, seconds: number, focus: THREE.Vector3, each?: (time: number) => void): void {
  for (let time = 0; time < seconds; time += DT) {
    t.update(DT, focus);
    each?.(time);
  }
}

const all = (t: Traffic) => t.near(0, 0, 1e5);

beforeAll(async () => {
  // (the catalog's models, as once the game has loaded them: until then there's no traffic)
  await useModelCars();
});

describe("the vehicles", () => {
  it("each model's three shapes stand over the ground, centred, its real size, each further one plainer; its wheels under it", () => {
    for (const kind of VEHICLES) {
      for (const v of [0, kind.variants - 1]) {
        const l = carLods(kind, v)!, name = `${kind.name} ${v}`;
        expect(l, name).not.toBeNull();
        expect(l.geometries.length, name).toBe(3);
        const n = l.geometries.map(g => (g.index ? g.index.count : g.getAttribute("position").count) / 3);
        for (let i = 1; i < n.length; i++) if (kind.model.format === "model") expect(n[i]!, name).toBeLessThan(n[i - 1]!);
        if (kind.model.format === "model") expect(n[0]!, name).toBeLessThanOrEqual(36000);
        for (const [i, g] of l.geometries.entries()) {
          g.computeBoundingBox();
          const b = g.boundingBox!;
          // (the body without its wheels: its lowest a little over the ground, under the axles)
          expect(b.min.y, name).toBeGreaterThan(-0.03);
          expect(b.min.y, name).toBeLessThan(l.wheels[0]!.radius);
          expect(Math.abs(b.min.x + b.max.x), name).toBeLessThan(i < 2 ? 0.1 : 0.25);
          // (the far one may lose a small thing off an end or a side: a spare wheel, a mirror)
          expect(Math.abs(b.max.z - b.min.z - kind.length), name).toBeLessThan(i < 2 ? 0.15 : 0.35);
          expect(Math.abs(b.min.z + b.max.z) / 2, name).toBeLessThan(0.3);
          for (const a of ["position", "normal", "color", "aPart"]) expect(g.getAttribute(a), `${name} ${a}`).toBeDefined();
        }
        expect(l.wheels.length, name).toBe(4);
        expect(l.wheels.filter(w => w.front).length, name).toBe(2);
        for (const w of l.wheels) {
          expect(Math.abs(w.x) + w.width / 2, name).toBeLessThanOrEqual(kind.width / 2 + 0.07);
          expect(Math.abs(w.z) + w.radius, name).toBeLessThan(kind.length / 2 + 0.05);
          expect(Math.sign(w.x) === w.side || w.x === 0, name).toBe(true);
        }
      }
    }
  });

  it("park as solid boxes, their real size", () => {
    const solids: { w: number; d: number; y1: number }[] = [];
    const k = new Kit("test", s => solids.push(s));
    let kind: ReturnType<typeof parked> = null;
    k.place(10, 0, 5, 0.5, () => { kind = parked(k, "suv", 1); });
    expect(solids).toHaveLength(1);
    expect(kind).not.toBeNull();
    expect(solids[0]!.w).toBeCloseTo(kind!.width);
    expect(solids[0]!.d).toBeCloseTo(kind!.length);
    expect(solids[0]!.w).toBeGreaterThan(1.8);
    expect(solids[0]!.d).toBeGreaterThan(4.4);
  });
});

describe("fewer cars, where the game can't keep up", () => {
  it("fewer are wanted at once, and the ones over go unseen, a few at a time; asked for again, they come back", async () => {
    const t = new Traffic(new THREE.Scene(), [straight(2)], { world: await PhysicsWorld.create(), max: 40 }), focus = new THREE.Vector3();
    run(t, 2, focus);
    const full = t.count, near = () => all(t).filter(c => Math.hypot(c.x, c.z) < 60).length;
    expect(full).toBeGreaterThan(10);
    t.share = 0.5;
    const beside = near();
    t.update(DT, focus);
    expect(near()).toBeGreaterThanOrEqual(beside - 1);
    run(t, 40, focus);
    expect(t.count).toBeLessThanOrEqual(Math.round(full * 0.5) + 4);
    t.share = 1;
    run(t, 20, focus);
    expect(t.count).toBeGreaterThan(full * 0.8);
  });
});

describe("the traffic", () => {
  it("keeps to the right of the centre line", () => {
    const t = new Traffic(new THREE.Scene(), [straight(2)], { seed: 1 });
    const focus = new THREE.Vector3(40, 0, 0);
    let seen = 0;
    run(t, 40, focus, () => {
      for (const v of all(t)) {
        // going +z, the right-hand side is −x
        const along = Math.cos(v.yaw), side = along > 0 ? -v.x : v.x;
        // (changing lane at a crawl it slants up to 32 degrees: laneRun's 12.7 m of road for a lane's 3.5, and a driver's own weaving)
        if (Math.abs(along) < 0.845) expect.fail(`a ${v.kind.name} is across the road`);
        if (side < v.kind.width / 2 - 0.05 || side > 7 - v.kind.width / 2 + 0.05) expect.fail(`a ${v.kind.name} going ${along > 0 ? "+z" : "-z"} is at x ${v.x.toFixed(2)}`);
        seen++;
      }
    });
    expect(seen).toBeGreaterThan(1000);
    t.dispose();
  });

  it("never has two vehicles in a lane overlapping, over 60 s", () => {
    for (const seed of [2, 3]) {
      const t = new Traffic(new THREE.Scene(), [straight(seed)], { seed });
      const focus = new THREE.Vector3(30, 0, 0);
      run(t, 60, focus, () => {
        const list = all(t);
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
          const a = list[i]!, b = list[j]!;
          if (Math.cos(a.yaw) * Math.cos(b.yaw) < 0) continue;
          if (Math.abs(a.x - b.x) > (a.kind.width + b.kind.width) / 2 - 0.02) continue;
          if (Math.abs(a.z - b.z) < (a.kind.length + b.kind.length) / 2 - 0.02) expect.fail(`${a.kind.name} and ${b.kind.name} overlap at z ${a.z.toFixed(1)} (#${a.uid} #${b.uid})`);
        }
      });
      expect(t.count).toBeGreaterThan(10);
      t.dispose();
    }
  });

  it("stops short of the player standing in its lane, and goes on when they leave", () => {
    const t = new Traffic(new THREE.Scene(), [straight(1)], { seed: 4 });
    const focus = new THREE.Vector3(-1.75, 0, 0);
    const inside = () => {
      for (const v of all(t)) {
        const hx = Math.sin(v.yaw), hz = Math.cos(v.yaw), rx = focus.x - v.x, rz = focus.z - v.z;
        if (Math.abs(rx * hx + rz * hz) < v.kind.length / 2 && Math.abs(rz * hx - rx * hz) < v.kind.width / 2) return true;
      }
      return false;
    };
    /** the vehicle coming up the player's lane that's nearest behind them: where its nose is */
    const nose = () => {
      let best = -Infinity;
      for (const v of all(t)) if (Math.cos(v.yaw) > 0 && v.z < 0 && Math.abs(v.x - focus.x) < 1.2) best = Math.max(best, v.z + v.kind.length / 2);
      return best;
    };
    run(t, 50, focus, () => expect(inside()).toBe(false));
    const stopped = nose();
    expect(stopped).toBeLessThan(-0.4);
    expect(stopped).toBeGreaterThan(-6);
    run(t, 2, focus);
    expect(Math.abs(nose() - stopped)).toBeLessThan(0.05);
    // the player steps off the road
    focus.set(30, 0, 0);
    let passed = false;
    run(t, 12, focus, () => {
      for (const v of all(t)) if (Math.cos(v.yaw) > 0 && v.z > 2 && v.z < 60 && v.x < 0) passed = true;
    });
    expect(passed).toBe(true);
    t.dispose();
  });

  it("never has more vehicles than its limit, and only near the focus", () => {
    const t = new Traffic(new THREE.Scene(), [straight(3)], { seed: 5, max: 24 });
    const focus = new THREE.Vector3(20, 0, 0);
    let most = 0;
    run(t, 40, focus, time => {
      focus.z = time * 12;
      expect(t.count).toBeLessThanOrEqual(24);
      most = Math.max(most, t.count);
      const list = all(t);
      expect(list.length).toBe(t.count);
      for (const v of list) expect(Math.hypot(v.x - focus.x, v.z - focus.z)).toBeLessThan(500);
    });
    expect(most).toBe(24);
    expect(new Traffic(new THREE.Scene(), [straight(3)], { max: 0 }).count).toBe(0);
    t.dispose();
  });

  it("is the same traffic from the same seed", () => {
    const a = new Traffic(new THREE.Scene(), [straight(2)], { seed: 6 }), b = new Traffic(new THREE.Scene(), [straight(2)], { seed: 6 });
    const focus = new THREE.Vector3(30, 0, 0);
    run(a, 20, focus);
    run(b, 20, focus);
    const la = all(a).map(v => [v.x, v.z, v.kind.name]), lb = all(b).map(v => [v.x, v.z, v.kind.name]);
    expect(la.length).toBeGreaterThan(5);
    expect(la).toEqual(lb);
  });

  it("carries on round a corner onto the next road", () => {
    const roads: Road[] = [
      { pts: [[0, -400], [0, 0]], width: 7, lanes: 1, oneWay: false, kind: "street", speed: 12 },
      { pts: [[0, 0], [400, 0]], width: 7, lanes: 1, oneWay: false, kind: "street", speed: 12 },
    ];
    const t = new Traffic(new THREE.Scene(), roads, { seed: 7 });
    const focus = new THREE.Vector3(30, 0, -30);
    let ontoB = 0, ontoA = 0, turning = 0;
    run(t, 90, focus, time => {
      for (const v of all(t)) {
        // never far off both roads
        const off = Math.min(v.z < 0 ? Math.abs(v.x) : Math.hypot(v.x, v.z), v.x > 0 ? Math.abs(v.z) : Math.hypot(v.x, v.z));
        if (off > 7) expect.fail(`a ${v.kind.name} is ${off.toFixed(1)} m off the roads`);
        if (time < 20) continue;
        const hx = Math.sin(v.yaw), hz = Math.cos(v.yaw);
        // heading away from the corner, close to it: it came round
        if (hx > 0.95 && v.x > 15 && v.x < 60 && v.z > 0) ontoB++;
        if (hz < -0.95 && v.z < -15 && v.z > -60 && v.x > 0) ontoA++;
        if (Math.abs(hx) > 0.4 && Math.abs(hz) > 0.4 && Math.hypot(v.x, v.z) < 12) turning++;
      }
    });
    expect(ontoB).toBeGreaterThan(0);
    expect(ontoA).toBeGreaterThan(0);
    expect(turning).toBeGreaterThan(0);
    t.dispose();
  });

  it("turns round at a dead end near the player", () => {
    const road: Road = { pts: [[0, -500], [0, 0]], width: 7, lanes: 1, oneWay: false, kind: "street", speed: 12 };
    const t = new Traffic(new THREE.Scene(), [road], { seed: 8 });
    const focus = new THREE.Vector3(25, 0, -20);
    let back = 0;
    run(t, 90, focus, time => {
      if (time < 20) return;
      for (const v of all(t)) {
        expect(v.z).toBeLessThan(8);
        if (Math.cos(v.yaw) < -0.95 && v.z > -45 && v.z < -10 && v.x > 0) back++;
      }
    });
    expect(back).toBeGreaterThan(0);
    t.dispose();
  });

  it("rides at the road's height, or the ground's", () => {
    const bridge: Road = { pts: [[0, -300], [0, 0], [0, 300]], ys: [0, 9, 0], width: 14, lanes: 2, oneWay: false, kind: "highway", speed: 25 };
    const a = new Traffic(new THREE.Scene(), [bridge], { seed: 9, groundY: () => 50 });
    const focus = new THREE.Vector3(40, 0, 0);
    let n = 0;
    run(a, 20, focus, () => {
      for (const v of all(a)) { expect(Math.abs(v.y - 9 * (1 - Math.abs(v.z) / 300))).toBeLessThan(0.4); n++; }
    });
    expect(n).toBeGreaterThan(100);
    const flat = { ...straight(1), y: 2.5 };
    const b = new Traffic(new THREE.Scene(), [flat], { seed: 9, groundY: () => 50 });
    run(b, 5, focus);
    for (const v of all(b)) expect(v.y).toBe(2.5);
    const c = new Traffic(new THREE.Scene(), [straight(1)], { seed: 9, groundY: (x, z) => 3 + z * 0.01 + x });
    run(c, 5, focus);
    expect(c.count).toBeGreaterThan(3);
    for (const v of all(c)) expect(v.y).toBeCloseTo(3 + v.z * 0.01 + v.x, 5);
  });

  it("draws only those in view, and the rest as soon as they are; all of them for another camera", () => {
    const scene = new THREE.Scene(), t = new Traffic(scene, [straight(2)], { seed: 10 }), focus = new THREE.Vector3(30, 0, 0);
    const eye = new THREE.PerspectiveCamera(60, 1.6, 0.1, 2000), view = new THREE.Frustum(), at = new THREE.Vector3();
    eye.position.set(30, 4, 0);
    const drawn = () => scene.children.reduce((n, o) => n + (/^traffic .*#/.test(o.name) ? (o as THREE.InstancedMesh).count : 0), 0);
    const seen = () => { view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse)); return all(t).filter(v => view.containsPoint(at.set(v.x, v.y + 1, v.z))).length; };
    for (const z of [100, -100]) {
      eye.lookAt(0, 0, z);
      for (let i = 0; i < 300; i++) t.update(DT, focus, eye);
      expect(seen()).toBeGreaterThan(2);
      expect(drawn()).toBeGreaterThanOrEqual(seen());
      // (and a few at its edges)
      expect(drawn()).toBeLessThan(seen() + 6);
      expect(drawn()).toBeLessThan(t.count);
    }
    t.allRound = true;
    t.update(DT, focus, eye);
    expect(drawn()).toBe(t.count);
    t.dispose();
  });

  it("draws each look of each kind as one instanced mesh", () => {
    const scene = new THREE.Scene();
    const t = new Traffic(scene, [straight(2)], { seed: 10 });
    run(t, 10, new THREE.Vector3(30, 0, 0));
    let drawn = 0, wheels = 0, shades = 0;
    for (const o of scene.children) {
      expect(o).toBeInstanceOf(THREE.InstancedMesh);
      const m = o as THREE.InstancedMesh;
      // (the wheels: instanced too, a few meshes for them all)
      if (m.name.includes("wheels")) { wheels += m.count; continue; }
      // (and one mesh for the dark under them all)
      if (m.name === "car rim blur") continue;
      if (m.name === "car ground shadow") { shades++; expect(m.count).toBeLessThanOrEqual(t.count); continue; }
      // (their number plates: one mesh for them all, tests/plates.test.ts)
      if (m.name === "traffic plates") continue;
      // (nor the glow of their lamps, by day of whoever's signalling)
      if (m.name === "lamp glow") continue;
      // (their shadows are a plainer shape's: tests/carshadows.test.ts)
      expect(m.castShadow).toBe(false);
      drawn += m.count;
    }
    expect(drawn).toBe(t.count);
    expect(shades).toBe(1);
    const near = all(t).filter(v => (v.x - 30) ** 2 + v.z ** 2 < 230 ** 2);
    expect(wheels).toBe(near.length * 4);
    t.dispose();
    expect(scene.children).toHaveLength(0);
  });

  it("makes the vehicles near the player solid", async () => {
    const world = await PhysicsWorld.create();
    world.addBox({ x: 400, y: 2, z: 400 }, { x: 0, y: -1, z: 0 });
    // a crate left in the lane: traffic doesn't stop for it, so it gets shoved along
    const crate = world.addBox({ x: 0.6, y: 0.6, z: 0.6 }, { x: -1.75, y: 0.3, z: 0 }, { motion: "dynamic", mass: 20 });
    const before = world.count;
    const t = new Traffic(new THREE.Scene(), [straight(1)], { seed: 11, world });
    const focus = new THREE.Vector3(14, 0, 0);
    let most = 0;
    run(t, 40, focus, () => {
      world.step(DT);
      expect(world.count - before).toBeLessThanOrEqual(12);
      most = Math.max(most, world.count - before);
    });
    expect(most).toBeGreaterThan(0);
    const at = { x: 0, y: 0, z: 0 };
    world.read(crate, at);
    expect(Math.hypot(at.x + 1.75, at.z)).toBeGreaterThan(1);
    t.dispose();
    expect(world.count).toBe(before);
    world.dispose();
  });
});

describe("wheels", () => {
  it("roll as far as the vehicle goes, and steer by how it turns", () => {
    // a whole turn for each 2πr gone, kept within a turn, backwards too
    expect(rollAngle(0, 2 * Math.PI * 0.4 * 0.25, 0.4)).toBeCloseTo(Math.PI / 2, 9);
    expect(rollAngle(6, 1, 0.5)).toBeCloseTo(8 - 2 * Math.PI, 9);
    expect(rollAngle(0.1, -0.2, 0.4)).toBeCloseTo(0.1 - 0.5 + 2 * Math.PI, 9);
    let a = 0;
    for (let i = 0; i < 600; i++) a = rollAngle(a, 20 / 60, 0.33);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(2 * Math.PI);
    expect(a).toBeCloseTo(200 / 0.33 % (2 * Math.PI), 6);
    // a bicycle on the arc: a 10 m radius turn, 2.8 m between the axles, about 0.27 rad; left +, right −
    expect(steerFromArc(0.1, 1, 2.8)).toBeCloseTo(Math.atan(0.28), 9);
    expect(steerFromArc(-0.1, 1, 2.8)).toBeCloseTo(-Math.atan(0.28), 9);
    expect(steerFromArc(0, 1, 2.8)).toBe(0);
    expect(steerFromArc(0.1, 0, 2.8)).toBe(0);
    expect(steerFromArc(5, 1, 2.8)).toBe(0.6);
  });

  it("are placed, steered and rolled the right way round", () => {
    const car = new THREE.Matrix4().makeTranslation(10, 0, 20).elements;
    const out = new Float32Array(16), m = new THREE.Matrix4(), p = new THREE.Vector3();
    const left: WheelSpot = { x: 0.8, z: 1.4, radius: 0.35, width: 0.24, front: true, style: "lc300", side: 1 };
    const right: WheelSpot = { ...left, x: -0.8, side: -1 };
    for (const w of [left, right]) {
      // in its place, its axle across the vehicle, its outer face outwards
      wheelMatrix(out, 0, car, 0, w, 0.35, 0, 0);
      m.fromArray(out);
      expect(p.set(0, 0, 0).applyMatrix4(m).toArray()).toEqual([10 + w.x, 0.35, 20 + w.z].map(v => expect.closeTo(v, 5)));
      expect(Math.sign(p.set(1, 0, 0).applyMatrix4(m).x - 10 - w.x)).toBe(w.side);
      // rolled forward a quarter turn: the top of the tyre has gone to the front
      wheelMatrix(out, 0, car, 0, w, 0.35, 0, Math.PI / 2);
      m.fromArray(out);
      p.set(0, 1, 0).applyMatrix4(m);
      expect(p.z - 20 - w.z).toBeGreaterThan(0.3);
      expect(Math.abs(p.y - 0.35)).toBeLessThan(1e-4);
      // steered left (+): its front swings towards +x (a right one's front is its own −z: it's turned round)
      wheelMatrix(out, 0, car, 0, w, 0.35, 0.3, 0);
      m.fromArray(out);
      p.set(0, 0, w.side).applyMatrix4(m);
      const dir = new THREE.Vector3(p.x - 10 - w.x, 0, p.z - 20 - w.z).normalize();
      expect(dir.x).toBeCloseTo(Math.sin(0.3), 4);
      expect(dir.z).toBeCloseTo(Math.cos(0.3), 4);
    }
  });

  it("are each model's own, detailed close up and plain further off, their outside outwards", () => {
    const shapes = new Set<string>();
    for (const { id } of MODELS) {
      const near = wheelTriangles(id, "near"), mid = wheelTriangles(id, "mid"), far = wheelTriangles(id, "far");
      expect(near, id).toBeGreaterThan(800);
      expect(near, id).toBeLessThanOrEqual(WHEEL_TRIANGLES.near);
      expect(mid, id).toBeGreaterThan(100);
      expect(mid, id).toBeLessThanOrEqual(WHEEL_TRIANGLES.mid);
      expect(far, id).toBeGreaterThan(20);
      expect(far, id).toBeLessThanOrEqual(WHEEL_TRIANGLES.far);
      for (const level of WHEEL_LEVELS) {
        const g = wheelGeometry(id, level)!, p = g.getAttribute("position"), n = g.getAttribute("normal"), ix = g.index!;
        expect(n.count, id).toBe(p.count);
        g.computeBoundingBox();
        const b = g.boundingBox!, r = madeSize(id)!.r;
        // (round, about its axle, the size its vehicle's physics has)
        expect(b.max.y / r, `${id} ${level}`).toBeGreaterThan(0.94);
        for (const v of [-b.min.y, b.max.z, -b.min.z]) expect(v / r, `${id} ${level}`).toBeGreaterThan(0.9);
        // (seen from outside, its faces look out: area towards +x at least two thirds of the wheel's circle)
        let out = 0;
        for (let t = 0; t < ix.count; t += 3) {
          const [a, c, d] = [0, 1, 2].map(k => ix.getX(t + k)) as [number, number, number];
          out += Math.max(0, ((p.getY(c) - p.getY(a)) * (p.getZ(d) - p.getZ(a)) - (p.getZ(c) - p.getZ(a)) * (p.getY(d) - p.getY(a))) / 2);
        }
        expect(out / (Math.PI * r * r), `${id} ${level} faces outwards`).toBeGreaterThan(0.66);
      }
      const p = wheelGeometry(id, "near")!.getAttribute("position");
      shapes.add(Array.from({ length: 400 }, (_, i) => p.getX(i).toFixed(3)).join());
    }
    expect(shapes.size, "no two models on the same wheel").toBe(MODELS.length);
    expect(wheelTriangles("no such model", "near")).toBe(0);
  });

  it("are drawn in one go a level, whatever the vehicles: each instance its own model's row of the picture", () => {
    const scene = new THREE.Scene(), b = new WheelBatch(scene, "test"), car = new THREE.Matrix4().elements;
    const spot = (style: string): WheelSpot => ({ x: 0.8, z: 1.4, radius: madeSize(style)!.r, width: madeSize(style)!.w, front: true, style, side: 1 });
    b.begin();
    for (const { id } of MODELS) { b.add(car, 0, spot(id), 0.4, 0, 0, true); b.add(car, 0, spot(id), 0.4, 0, 0, false); }
    b.add(car, 0, { ...spot("lc300"), style: "no such model" }, 0.4, 0, 0, true);
    b.end();
    expect(scene.children.length).toBe(2);
    for (const [k, level] of (["near", "mid"] as const).entries()) {
      const m = scene.children[k] as THREE.InstancedMesh, kind = m.geometry.getAttribute("aWheel"), corners = WHEEL_TRIANGLES[level] * 3;
      expect(m.count).toBe(MODELS.length);
      expect(m.geometry.getAttribute("position").count).toBe(corners);
      const sh = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: "", fragmentShader: "" };
      (m.material as THREE.Material).onBeforeCompile(sh as never, null as never);
      const d = (sh.uniforms.uWheels!.value as THREE.DataTexture).image.data as unknown as Float32Array;
      MODELS.forEach(({ id }, i) => {
        // (its first corner, and nothing after its last)
        const g = wheelGeometry(id, level)!, at = kind.getX(i) * corners * 8, j = g.index!.getX(0);
        for (let a = 0; a < 3; a++) expect(d[at + a], id).toBeCloseTo(g.getAttribute("position").getComponent(j, a), 5);
        if (g.index!.count < corners) expect(d.subarray(at + g.index!.count * 8, at + corners * 8).every(v => v === 0), id).toBe(true);
      });
    }
    b.dispose();
    expect(scene.children.length).toBe(0);
  });
});

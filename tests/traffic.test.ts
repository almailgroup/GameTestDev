import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Traffic } from "../src/world/traffic/Traffic";
import type { Road } from "../src/world/traffic/roads";
import { VEHICLES, parked, vehicleGeometry } from "../src/world/traffic/vehicles";
import { Kit } from "../src/world/kit/Kit";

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

describe("the vehicles", () => {
  it("are within their triangle budgets, stand on the ground and are centred", () => {
    for (const kind of VEHICLES) {
      for (let v = 0; v < kind.variants; v++) {
        const g = vehicleGeometry(kind, v), b = g.boundingBox!, name = `${kind.name} ${v}`;
        expect(g.index!.count / 3, name).toBeLessThanOrEqual(kind.name === "bus" || kind.name === "tanker" ? 400 : 260);
        expect(Math.abs(b.min.y), name).toBeLessThan(0.02);
        expect(Math.abs(b.min.x + b.max.x), name).toBeLessThan(0.1);
        expect(b.max.z - b.min.z, name).toBeLessThanOrEqual(kind.length + 0.2);
        expect(Math.abs(b.min.z + b.max.z) / 2, name).toBeLessThan(0.5);
        for (const a of ["position", "normal", "color", "aFx"]) expect(g.getAttribute(a), name).toBeDefined();
      }
    }
  });

  it("park as solid boxes", () => {
    const solids: { w: number; d: number; y1: number }[] = [];
    const k = new Kit("test", s => solids.push(s));
    k.place(10, 0, 5, 0.5, () => parked(k, "suv", 1));
    expect(solids).toHaveLength(1);
    expect(solids[0]!.w).toBeCloseTo(2);
    expect(solids[0]!.d).toBeCloseTo(5);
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
        if (Math.abs(along) < 0.9) expect.fail(`a ${v.kind.name} is across the road`);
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
          if (Math.abs(a.z - b.z) < (a.kind.length + b.kind.length) / 2 - 0.02) expect.fail(`${a.kind.name} and ${b.kind.name} overlap at z ${a.z.toFixed(1)}`);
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

  it("draws each look of each kind as one instanced mesh", () => {
    const scene = new THREE.Scene();
    const t = new Traffic(scene, [straight(2)], { seed: 10 });
    run(t, 10, new THREE.Vector3(30, 0, 0));
    let drawn = 0;
    for (const o of scene.children) {
      expect(o).toBeInstanceOf(THREE.InstancedMesh);
      const m = o as THREE.InstancedMesh;
      expect(m.castShadow).toBe(true);
      drawn += m.count;
    }
    expect(drawn).toBe(t.count);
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

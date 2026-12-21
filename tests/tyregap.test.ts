import { appendFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { driverInput } from "../src/engine/vehicle/logic";
import { StaticProbe } from "../src/engine/vehicle/probe";
import { driveSpec } from "../src/engine/vehicle/specs";
import { newContact, Vehicle } from "../src/engine/vehicle/Vehicle";
import { along, trafficRoads } from "../src/world/real/life/roads";
import { toWorld } from "../src/world/real/geo";
import { RoadSkin, tileStreets } from "../src/world/real/roadSkin";
import { catalogModel } from "../src/world/traffic/catalog";
import { settle } from "../src/world/traffic/stance";
import { STANDING } from "../src/world/traffic/tyreSquash";
import { Drawn, realGround, spread } from "./helpers/realGround";

/**
 * Tyres on the ground as it's drawn: on Kuwait's own streets, as the game streams and draws them, the
 * lowest point of each drawn tyre against the drawn road under it (+ a gap, − sunk in). Before this the
 * physics' ground was the bare ground under the road, and tyres stood 5 cm deep in asphalt and 18 in paving.
 */

const cm = (g: number[]) => { const s = spread(g); return `n ${s.n}, mean ${(s.mean * 100).toFixed(2)}, 5–95 % ${(s.p5 * 100).toFixed(2)} … ${(s.p95 * 100).toFixed(2)}, worst ${(s.min * 100).toFixed(2)} … ${(s.max * 100).toFixed(2)} cm`; };
const say = (s: string) => { if (process.env.LOG) appendFileSync(process.env.LOG, s + "\n"); };
const STEP = 1 / 60;

describe("on a real street, drawn", () => {
  it("driven along it, parked beside it and passing in its lanes, every tyre's on the road", async () => {
    const [x, z] = toWorld(29.3361, 48.0763); // Salmiya
    const { rw, physics, scene } = await realGround(x, z, false);
    const drawn = new Drawn(scene, { x, z, r: 230 }), feet = new StaticProbe(physics, true), wheels = new StaticProbe(physics);
    const skin = new RoadSkin(physics as never, tileStreets((i, j) => rw.streetsOf(i, j)));
    const round = (px: number, pz: number) => { for (let k = 0; k < 60; k++) skin.update([{ x: px, z: pz }], 2, 50); };

    // the roads within reach, on the ground, their middles and lanes
    const roads = [...rw.nearTiles()].flatMap(t => trafficRoads(t).roads).filter(r => r.ys && r.pts.length > 1);
    expect(roads.length).toBeGreaterThan(5);
    const near = (p: readonly [number, number] | number[]) => Math.hypot(p[0]! - x, p[1]! - z) < 200;

    // the traffic: put where its lanes' heights say
    const lanes: number[] = [];
    let best: { r: (typeof roads)[number]; n: number } | null = null;
    for (const r of roads) {
      let len = 0, in_ = 0;
      for (let k = 1; k < r.pts.length; k++) len += Math.hypot(r.pts[k]![0] - r.pts[k - 1]![0], r.pts[k]![1] - r.pts[k - 1]![1]);
      for (let s = 12; s < len - 12; s += 6) {
        const [px, pz, tx, tz, y] = along(r as never, s);
        if (!near([px, pz])) continue;
        in_ += 6;
        for (const side of [-r.width / 4, r.width / 4]) { const h = drawn.top(px - tz * side, pz + tx * side, y, 0.3, 0.6); if (h?.name.startsWith("streets")) lanes.push(y - h.y); }
      }
      if (!best || in_ > best.n) best = { r, n: in_ };
    }
    say(`traffic lanes: ${cm(lanes)}`);

    // the physics' surface under wheels, before and with the drawn streets, on a lattice
    const before: number[] = [], after: number[] = [];
    for (let gx = -2; gx <= 2; gx++) for (let gz = -2; gz <= 2; gz++) {
      const cx = x + gx * 40, cz = z + gz * 40;
      round(cx, cz);
      for (let a = 0; a < 40; a++) {
        const px = cx + ((a * 0.618) % 1 - 0.5) * 40, pz = cz + ((a * 0.381 + 0.13) % 1 - 0.5) * 40, h = rw.heightAt(px, pz), d = drawn.top(px, pz, h, 0.35, 0.6);
        if (!d?.name.startsWith("streets")) continue;
        before.push(feet.groundY(px, h + 2, pz, 4)! - d.y);
        after.push(wheels.groundY(px, h + 2, pz, 4)! - d.y);
      }
    }
    say(`the physics' surface, before: ${cm(before)}\nthe physics' surface, now: ${cm(after)}`);

    // parked: stood where the ground's drawn, on and off the kerbs
    const parked: number[] = [], ground = (px: number, pz: number, y: number) => { const g = rw.floorAt(px, pz, y + 0.6), t = skin.top(px, pz, y + 0.6); return t && t.y > g - 0.4 ? Math.max(t.y, g) : g; };
    const model = catalogModel("lc300")!, spots = model.wheels.map(([wx, wz]) => ({ x: wx, z: wz })), M = new THREE.Matrix4(), V = new THREE.Vector3();
    for (let k = 0; k < 60; k++) {
      const a = k * 2.4, d = 15 + k * 1.6, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      round(px, pz);
      const st = settle(px, rw.heightAt(px, pz), pz, a * 1.7, spots, ground);
      if (!st) continue;
      M.fromArray(st.matrix);
      spots.forEach((w, i) => {
        V.set(w.x, st.wheels[i]!, w.z).applyMatrix4(M);
        const h = drawn.top(V.x, V.z, V.y, 0.3, 0.6);
        if (h) parked.push(V.y - h.y);
      });
    }
    say(`parked: ${cm(parked)}`);

    // driven: along the longest road near, each wheel as it's drawn, four times a second
    const r = best!.r, spec = driveSpec("rav4");
    let s0 = 0;
    while (!near(along(r as never, s0) as never)) s0 += 4;
    s0 += 8;
    const [px, pz, tx, tz, py] = along(r as never, s0);
    round(px, pz);
    const car = new Vehicle(physics, spec, { x: px, y: py + 0.05, z: pz }, Math.atan2(tx, tz)), P = { x: 0, y: 0, z: 0 }, Q = new THREE.Quaternion(), c = newContact(), pose = { steer: 0, angle: 0, spin: 0, y: 0, flat: 0 };
    const driven: number[] = [], squash: number[] = [];
    let steer = 0, s = s0, gone = 0;
    for (let k = 0; k < 60 * 14; k++) {
      car.read(P, Q);
      skin.update([P], 2, 5);
      // (steering for a point 8 m on along the road)
      while (Math.hypot(along(r as never, s)[0] - P.x, along(r as never, s)[1] - P.z) < 8 && s < s0 + 400) s += 0.5;
      const [ax, az] = along(r as never, s), yaw = 2 * Math.atan2(Q.y, Q.w), want = Math.atan2(ax - P.x, az - P.z) - yaw, off = Math.atan2(Math.sin(want), Math.cos(want));
      if (!near([ax, az])) break;
      const d = driverInput({ throttle: k > 30 && car.forwardSpeed < 9 ? 0.4 : 0, brake: 0, steer: Math.max(-1, Math.min(1, -off * 2)), handbrake: k < 30 }, car.forwardSpeed, steer, STEP, spec.top_speed, spec);
      steer = d.right;
      car.input(d);
      physics.step(STEP);
      gone += Math.max(0, car.forwardSpeed) * STEP;
      if (k < 45 || k % 15) continue;
      car.read(P, Q);
      for (let i = 0; i < 4; i++) {
        car.wheel(i, pose); car.contact(i, c);
        if (!c.on) continue;
        // its middle as drawn, and the lowest its flattened tread reaches, square to the ground there
        const w = spec.wheels[i]!, low = w.radius - pose.flat;
        V.set(w.x, pose.y, w.z).applyQuaternion(Q).add(P as THREE.Vector3);
        const h = drawn.top(V.x - c.nx * low, V.z - c.nz * low, V.y - low, 0.3, 0.6);
        if (h) { driven.push(V.y - c.ny * low - h.y); squash.push(pose.flat); }
      }
    }
    say(`driven ${gone.toFixed(0)} m: ${cm(driven)}; tyres squashed ${cm(squash)}`);
    say(`${JSON.stringify(skin.stats)}`);
    car.dispose(); skin.dispose(); rw.dispose(); physics.dispose();

    const g = { lanes: spread(lanes), before: spread(before), after: spread(after), parked: spread(parked), driven: spread(driven) };
    expect(g.before.mean).toBeLessThan(-0.04);
    expect(Math.abs(g.after.mean)).toBeLessThan(0.002);
    expect(Math.max(-g.after.min, g.after.max)).toBeLessThan(0.012);
    expect(g.driven.n).toBeGreaterThan(60);
    expect(Math.abs(g.driven.mean)).toBeLessThan(0.004);
    expect(Math.max(-g.driven.p5, g.driven.p95)).toBeLessThan(0.012);
    expect(Math.abs(g.parked.mean)).toBeLessThan(0.006);
    expect(Math.max(-g.parked.p5, g.parked.p95)).toBeLessThan(0.02);
    expect(Math.abs(g.lanes.mean)).toBeLessThan(0.01);
    expect(Math.max(-g.lanes.p5, g.lanes.p95)).toBeLessThan(0.03);
    // a loaded tyre gives a couple of centimetres, never nothing and never flat to the rim
    expect(spread(squash).p5).toBeGreaterThan(0.006);
    expect(spread(squash).max).toBeLessThan(0.07);
  }, 240_000);
});

describe("a parked car's stance", () => {
  const W = [{ x: 0.83, z: 1.5 }, { x: -0.83, z: 1.5 }, { x: 0.83, z: -1.4 }, { x: -0.83, z: -1.4 }], M = new THREE.Matrix4(), V = new THREE.Vector3();
  it("on any slope, each wheel's on it, wherever it faces", () => {
    for (const [a, b] of [[0, 0], [0.08, 0], [0, -0.12], [0.1, 0.07]] as const) for (const yaw of [0, 1.1, 3.3]) {
      const h = (x: number, z: number) => 3 + a * x + b * z, st = settle(10, 3, -4, yaw, W, h)!;
      M.fromArray(st.matrix);
      expect(M.determinant()).toBeCloseTo(1, 4);
      W.forEach((w, i) => { V.set(w.x, st.wheels[i]!, w.z).applyMatrix4(M); expect(Math.abs(V.y - h(V.x, V.z))).toBeLessThan(0.012); });
    }
  });
  it("one corner on a kerb: the car tips a little and that wheel goes up on its spring; not there yet: it waits", () => {
    const st = settle(0, 0, 0, 0, W, (x, z) => (x > 0.5 && z > 0.5 ? 0.12 : 0))!;
    expect(st.wheels[0]!).toBeGreaterThan(0.01);
    M.fromArray(st.matrix);
    W.forEach((w, i) => { V.set(w.x, st.wheels[i]!, w.z).applyMatrix4(M); expect(Math.abs(V.y - (i === 0 ? 0.12 : 0))).toBeLessThan(0.02); });
    expect(settle(0, 0, 0, 0, W, x => (x > 0 ? null : 0))).toBeNull();
    expect(STANDING).toBeGreaterThan(0.01);
  });
});

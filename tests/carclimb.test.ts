import * as THREE from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { findLedge } from "../src/engine/player/Mantle";
import { staticSense } from "../src/engine/player/senseStatic";
import { StaticProbe } from "../src/engine/vehicle/probe";
import { clearCars } from "../src/world/env/carSpots";
import { BayCars } from "../src/world/real/bayCars";
import type { CarPlace } from "../src/world/real/blocks/life";
import { ParkedPlaces } from "../src/world/real/life/parked";
import { actAssets, Bench } from "./helpers/bench";
import { useModelCars } from "./helpers/modelCars";

/**
 * A parked car is solid as a plain box, up to 1.75 m high. He could climb it, and stood on the box: in the
 * air, half a metre over the bonnet. Nobody climbs them, asked to or at a run; what else is there he does.
 */
let b: Bench, parked: ParkedPlaces, bays: BayCars;
const CARS = [["f150", -110], ["traverse", -95], ["lc300-tt", -80]] as const, Z = 60;
beforeAll(async () => {
  await useModelCars(CARS.map(c => c[0]));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  clearCars();
  b = await Bench.make(await actAssets());
  parked = new ParkedPlaces(b.world, null);
  const at = (x: number): CarPlace => ({ x, y: 0, z: Z, yaw: 0, where: "home", stay: 0, steer: 0, long: 5.9 });
  while (!parked.add("lot", CARS.map(c => at(c[1])), null)) { /* */ }
  for (const [kind, x] of CARS) { const s = parked.near(x, Z, 0.5, [])[0]!; s.kind = kind; s.variant = 0; }
  for (let i = 0; i < 40; i++) parked.update({ x: -95, z: Z }, 1 / 60);
  bays = new BayCars([], { sites: null, spots: { spots: () => [{ x: -65, z: Z, heading: 0, category: "pickup" }] } as never, ground: { isLoaded: () => true, floorAt: () => 0 } as never, solids: b.world });
  bays.update(1, -65, Z, true);
  // (a bin the height of a bonnet, for him to go up)
  b.world.addBox({ x: 1.2, y: 1.1, z: 1.2 }, { x: -50, y: 0.55, z: Z });
  b.world.step(1 / 60);
}, 120000);
afterAll(clearCars);

describe("a parked car", () => {
  it("isn't climbed, from its ends or its sides, asked to or run at", () => {
    const probe = new StaticProbe(b.world, true), sense = staticSense((from, dir, far) => probe.cast(from, dir, far), () => 0);
    const go = (x: number, z: number, heading: number, mode: "walk" | "sprint", jump: boolean) => {
      const p = b.start(x, z, heading);
      p.sense = sense;
      p.unclimbed = (X, Y, y) => parked.under(X, Y, y) !== null || bays.under(X, Y, y);
      let up = false, high = 0;
      const to = { x: Math.sin(heading), z: Math.cos(heading), mode };
      const see = () => { up ||= p.action === "mantle"; high = Math.max(high, p.character.root.position.y); return false; };
      b.hold(1.4, to, "at it", see);
      if (jump) { b.tick({ ...to, jump: true }); b.hold(1.6, to, "asked", see); }
      return { up, high };
    };
    let offered = 0, tried = 0;
    const cars = [...CARS.map(c => c[1]), ...(bays.count ? [-65] : [])];
    expect(bays.count + parked.count).toBe(4);
    for (const x of cars) for (const [dx, dz, h] of [[0, -4.2, 0], [0, 4.2, Math.PI], [-2.4, 0.4, Math.PI / 2], [2.4, -0.8, -Math.PI / 2]] as const) {
      // (there was a ledge to climb there: that's what this is about)
      const foot = new THREE.Vector3(x + dx, 0, Z + dz), fwd = new THREE.Vector3(Math.sin(h), 0, Math.cos(h));
      if (findLedge(sense, foot, fwd, 1.8, 0.3, undefined, 0.5, 2.4)) offered++;
      for (const mode of ["walk", "sprint"] as const) {
        const what = `${x}, from ${dx}, ${dz}, ${mode}`, r = go(foot.x, foot.z, h, mode, true);
        tried++;
        expect(r.up, what).toBe(false);
        // (a hop, no more)
        expect(r.high, what).toBeLessThan(0.9);
      }
    }
    expect(tried).toBe(32);
    expect(offered).toBeGreaterThan(8);
    // the bin, he does
    expect(go(-50, Z - 2, 0, "walk", true).up).toBe(true);
  }, 120000);
});

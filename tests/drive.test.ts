import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { useModelCars } from "./helpers/modelCars";
import {
  ALIGHT_SPEED, BOARD_SPEED, CREEP, canBoard, chaseYaw, crowded, distanceToBox, distanceToLine, driverInput, exitSpots, gearbox,
  nearestVehicle, parkingCandidates, pedals, shiftGears, shoreStop, steerLimit, steerToward, stranded, turnToward, uprightness, waterDepth,
  WADE, type VehicleSpot,
} from "../src/engine/vehicle/logic";
import { DRIVEABLE, driveSpec, isDriveable, restLength } from "../src/engine/vehicle/specs";
import { Traffic } from "../src/world/traffic/Traffic";
import { VEHICLES, vehicleKind } from "../src/world/traffic/vehicles";

/** The rules of driving (engine/vehicle/logic.ts and specs.ts), without a screen or physics. */

const go = { throttle: 1, brake: 0, steer: 0, handbrake: false };
const stop = { throttle: 0, brake: 1, steer: 0, handbrake: false };

// (the catalog's models, as once the game has loaded them: until then there's no traffic)
beforeAll(async () => {
  await useModelCars();
});

describe("the pedals", () => {
  it("drives forward on the accelerator, brakes on the brake while moving forward", () => {
    expect(pedals(go, 0)).toEqual({ forward: 1, brake: 0 });
    expect(pedals(stop, 10)).toEqual({ forward: 0, brake: 1 });
  });

  it("reverses on the brake once stopped, and brakes on the accelerator while going backwards", () => {
    expect(pedals(stop, 0).forward).toBe(-1);
    expect(pedals(stop, CREEP - 0.1).forward).toBe(-1);
    expect(pedals(go, -5)).toEqual({ forward: 0, brake: 1 });
  });

  it("lets off past its top speed, and doesn't reverse fast", () => {
    expect(pedals(go, 51, 50).forward).toBe(0);
    expect(pedals(go, 49, 50).forward).toBe(1);
    expect(pedals(stop, -13, 50).forward).toBe(0);
  });

  it("clamps what's pressed to 0 … 1", () => {
    expect(pedals({ ...go, throttle: 3 }, 0).forward).toBe(1);
    expect(pedals({ ...go, throttle: -1 }, 0).forward).toBe(0);
  });
});

describe("the steering", () => {
  it("turns towards what's asked at a steady rate, and comes back faster", () => {
    let s = 0;
    s = steerToward(s, 1, 0, 0.1);
    expect(s).toBeCloseTo(0.26, 5);
    for (let i = 0; i < 10; i++) s = steerToward(s, 1, 0, 0.1);
    expect(s).toBe(1);
    const back = steerToward(1, 0, 0, 0.1);
    expect(1 - back).toBeGreaterThan(0.26);
  });

  it("turns less the faster it goes", () => {
    expect(steerLimit(0)).toBe(1);
    expect(steerLimit(4)).toBe(1);
    expect(steerLimit(30)).toBeLessThan(0.3);
    expect(steerLimit(-30)).toBe(steerLimit(30));
    let s = 0;
    for (let i = 0; i < 50; i++) s = steerToward(s, -1, 30, 0.05);
    expect(s).toBeCloseTo(-steerLimit(30), 5);
  });

  it("puts it together: pedals, wheel and handbrake", () => {
    const d = driverInput({ throttle: 1, brake: 0, steer: 1, handbrake: true }, 5, 0, 1 / 60, 40);
    expect(d.forward).toBe(1);
    expect(d.brake).toBe(0);
    expect(d.right).toBeGreaterThan(0);
    expect(d.handBrake).toBe(1);
  });
});

describe("getting in and out", () => {
  const car = (x: number, z: number, yaw = 0, speed = 0): VehicleSpot => ({ x, y: 0, z, yaw, length: 5, width: 2, speed });

  it("measures from the vehicle's outline, not its middle", () => {
    expect(distanceToBox(0, 0, car(0, 0))).toBe(0);
    expect(distanceToBox(2, 0, car(0, 0))).toBeCloseTo(1, 6);
    expect(distanceToBox(0, 3.5, car(0, 0))).toBeCloseTo(1, 6);
    // turned a quarter: its length lies along x
    expect(distanceToBox(3.5, 0, car(0, 0, Math.PI / 2))).toBeCloseTo(1, 6);
  });

  it("picks the nearest in reach, preferring one in front", () => {
    const list = [car(3, 0), car(-3, 0)];
    // both 2 m off its side; facing +x, the one at +x
    expect(nearestVehicle(0, 0, 0, Math.PI / 2, list)).toBe(0);
    expect(nearestVehicle(0, 0, 0, -Math.PI / 2, list)).toBe(1);
    expect(nearestVehicle(0, 0, 0, 0, [car(10, 0)])).toBe(-1);
  });

  it("won't pick one going too fast, or on another floor", () => {
    expect(nearestVehicle(0, 0, 0, 0, [car(2, 0, 0, BOARD_SPEED + 1)])).toBe(-1);
    expect(nearestVehicle(0, 6, 0, 0, [car(2, 0)])).toBe(-1);
  });

  it("gets in only on your feet, not busy, the vehicle slow", () => {
    expect(canBoard({ onFeet: true, busy: false, vehicleSpeed: 0 })).toBe(true);
    expect(canBoard({ onFeet: false, busy: false, vehicleSpeed: 0 })).toBe(false);
    expect(canBoard({ onFeet: true, busy: true, vehicleSpeed: 0 })).toBe(false);
    expect(canBoard({ onFeet: true, busy: false, vehicleSpeed: 5 })).toBe(false);
    expect(ALIGHT_SPEED).toBeGreaterThan(0);
  });

  it("gets out by the driver's door first (its left), then the other side, all outside it", () => {
    const v = car(10, 20, 0);
    const spots = exitSpots(v, 0.2);
    // facing +z, its left is +x
    expect(spots[0]![0]).toBeGreaterThan(11);
    expect(spots[1]![0]).toBeLessThan(9);
    for (const [x, z] of spots) expect(distanceToBox(x, z, v)).toBeGreaterThan(0.4);
  });
});

describe("trouble", () => {
  it("knows upright from on its side", () => {
    expect(uprightness({ x: 0, y: 0.3, z: 0, w: Math.sqrt(1 - 0.09) })).toBeCloseTo(1, 6);
    const side = { x: 0, y: 0, z: Math.sin(Math.PI / 4), w: Math.cos(Math.PI / 4) };
    expect(uprightness(side)).toBeCloseTo(0, 6);
    expect(stranded(uprightness(side), 0)).toBe(true);
    expect(stranded(1, 0)).toBe(false);
    expect(stranded(0, 10)).toBe(false);
  });

  it("stops at the water's edge, as at a wall, but lets it drive along or out", () => {
    expect(waterDepth(-3, -1)).toBe(2);
    expect(waterDepth(2, -1)).toBe(0);
    expect(shoreStop(10, 0, WADE - 0.1)).toEqual({ vx: 10, vz: 0, stopped: false });
    const s = shoreStop(10, 5, 2);
    expect(s.stopped).toBe(true);
    expect(s.vx).toBeLessThanOrEqual(0);
    expect(s.vz).toBeLessThanOrEqual(0);
  });
});

describe("parking", () => {
  it("offers places in a ring round the spot, the same each time", () => {
    const a = parkingCandidates(100, 50, 0.4, 6, 20, 7);
    expect(a).toEqual(parkingCandidates(100, 50, 0.4, 6, 20, 7));
    for (const c of a) {
      const r = Math.hypot(c.x - 100, c.z - 50);
      expect(r).toBeGreaterThanOrEqual(5.999);
      expect(r).toBeLessThanOrEqual(20.001);
    }
    expect(parkingCandidates(100, 50, 0.4, 6, 20, 8)).not.toEqual(a);
  });

  it("keeps vehicles apart and off the roads", () => {
    expect(crowded({ x: 0, z: 0, r: 2.5 }, [{ x: 5, z: 0, r: 2.5 }])).toBe(true);
    expect(crowded({ x: 0, z: 0, r: 2.5 }, [{ x: 7, z: 0, r: 2.5 }])).toBe(false);
    expect(distanceToLine(5, 3, [[0, 0], [10, 0]])).toBeCloseTo(3, 6);
    expect(distanceToLine(-4, 3, [[0, 0], [10, 0]])).toBeCloseTo(5, 6);
  });
});

describe("the chase camera's heading", () => {
  it("sits behind the way it's going, behind its tail reversing fast", () => {
    expect(chaseYaw(1, 10, 0)).toBe(1);
    expect(chaseYaw(1, -10, 0)).toBeCloseTo(1 + Math.PI, 6);
    expect(chaseYaw(1, -1, 0.5)).toBe(1.5);
  });

  it("turns the short way round", () => {
    // (from 3 rad to -3 rad is 0.28 rad on, not 6 rad back)
    expect(turnToward(3, -3, 1)).toBeCloseTo(3 + (2 * Math.PI - 6), 6);
    expect(turnToward(3, -3, 0.5)).toBeCloseTo(3 + (2 * Math.PI - 6) / 2, 6);
  });
});

describe("the vehicles that can be driven", () => {
  it("are all in the traffic's pool, with their wheels where the model's are", () => {
    for (const name of DRIVEABLE) {
      expect(isDriveable(name)).toBe(true);
      const kind = vehicleKind(name);
      expect(VEHICLES).toContain(kind);
      for (let v = 0; v < kind.variants; v++) {
        const s = driveSpec(name, v);
        expect(s.wheels).toHaveLength(4);
        expect(s.wheels.filter(w => w.front)).toHaveLength(2);
        // the body's box fits the model, and the wheels are under it
        expect(s.length).toBeLessThanOrEqual(kind.length + 0.01);
        expect(s.width).toBeLessThanOrEqual(kind.width + 0.01);
        for (const w of s.wheels) {
          expect(Math.abs(w.z)).toBeLessThan(s.length / 2);
          expect(Math.abs(w.x)).toBeLessThan(s.width / 2);
        }
        // the suspension at rest is within its travel
        const rest = restLength(s);
        expect(rest).toBeGreaterThan(s.suspension.min);
        expect(rest).toBeLessThan(s.suspension.max);
        expect(s.massY).toBeLessThan(s.top);
      }
    }
    expect(isDriveable("bus")).toBe(false);
    expect(() => driveSpec("bus")).toThrow();
  });
});

describe("the traffic and the player's vehicle", () => {
  it("brakes and queues behind a vehicle standing in its lane", () => {
    // a straight road along z, one lane each way: going +z keeps to x < 0
    const t = new Traffic(new THREE.Scene(), [{ pts: [[0, -700], [0, 700]], width: 7, lanes: 1, oneWay: false, kind: "main", speed: 16 }], { seed: 3 });
    const focus = new THREE.Vector3(60, 0, 0);
    // the player's vehicle, stopped in the +z lane at z = 0 (its nose and tail, as Drive gives them)
    const block = [{ x: -1.75, y: 0, z: 1.5, r: 1.3 }, { x: -1.75, y: 0, z: -1.5, r: 1.3 }];
    let queued = 0;
    for (let time = 0; time < 90; time += 1 / 30) {
      t.obstacles.length = 0;
      t.obstacles.push(...block);
      t.update(1 / 30, focus);
      for (const v of t.near(0, 0, 1e5)) {
        if (Math.cos(v.yaw) < 0.9 || v.x > 0) continue;
        const front = v.z + v.kind.length / 2;
        // (one already past it when it appeared doesn't count)
        if (v.z < -3 && front > -1.5 - 1.3 + 0.2) expect.fail(`a ${v.kind.name} ran into it (its front at z ${front.toFixed(2)})`);
        if (v.z < 0 && v.speed < 0.5 && front > -20) queued++;
      }
    }
    expect(queued).toBeGreaterThan(0);
  });
});

describe("the automatic gearbox", () => {
  const spec = driveSpec("suv");
  const box = (o: { forward?: number; brake?: number; kmh: number; dt?: number }, b = gearbox()) => shiftGears(b, {
    forward: o.forward ?? 1, brake: o.brake ?? 0, wheelRpm: (o.kmh / 3.6) / spec.wheels[0]!.radius * 60 / (2 * Math.PI),
    gears: spec.gears, final: spec.final, shiftUp: spec.shiftUp, shiftDown: spec.shiftDown, dt: o.dt ?? 1 / 60,
  });

  it("changes up as it speeds up, one gear at a time, and down again as it slows", () => {
    const b = gearbox();
    const seen: number[] = [];
    for (let kmh = 0; kmh <= 160; kmh += 0.25) { box({ kmh, forward: 0.5 }, b); if (seen.at(-1) !== b.gear) seen.push(b.gear); }
    expect(seen).toEqual([1, 2, 3, 4, 5, 6]);
    // (on full throttle it holds each gear longer)
    const full = gearbox(), half = gearbox();
    for (let kmh = 0; kmh <= 90; kmh += 0.25) { box({ kmh }, full); box({ kmh, forward: 0.5 }, half); }
    expect(full.gear).toBeLessThan(half.gear);
    for (let kmh = 180; kmh >= 5; kmh -= 0.25) box({ forward: 0, kmh }, b);
    expect(b.gear).toBeLessThanOrEqual(2);
  });

  it("doesn't hunt: held at a steady speed, it stays in its gear", () => {
    for (let kmh = 10; kmh < 170; kmh += 3) {
      const b = gearbox();
      for (let i = 0; i < 600; i++) box({ kmh, forward: 0.4 }, b);
      const gear = b.gear;
      // (wobbling about a little: at most the one change, if it was just at a change)
      let changes = 0, was = gear;
      for (let i = 0; i < 600; i++) { box({ kmh: kmh + Math.sin(i / 9) * 1.5, forward: 0.4 }, b); if (b.gear !== was) { changes++; was = b.gear; } }
      expect(changes, `${kmh} km/h`).toBeLessThanOrEqual(1);
    }
  });

  it("lets the clutch out while changing and while braking, and goes to reverse when asked", () => {
    const b = gearbox();
    for (let i = 0; i < 120; i++) box({ kmh: 60 }, b);
    expect(b.gear).toBeGreaterThan(1);
    box({ kmh: 60, forward: 0, brake: 1 }, b);
    expect(b.clutch).toBe(0);
    box({ kmh: 0, forward: -1 }, b);
    expect(b.gear).toBe(-1);
    expect(b.clutch).toBe(0);
    for (let i = 0; i < 30; i++) box({ kmh: -5, forward: -1 }, b);
    expect(b.clutch).toBe(1);
  });
});

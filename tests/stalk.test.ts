import { describe, expect, it } from "vitest";
import { Stalk } from "../src/engine/vehicle/stalk";

/**
 * The indicator stalk (engine/vehicle/stalk.ts) on a car driven along a path made here: a point
 * moved along its heading, the heading turned as its path bends. Headings as the game's: 0 faces
 * +z, turning left it grows; the lamps' sides: +1 left, −1 right, 2 both.
 */

const STEP = 1 / 60;

/** a car on a path: `bend(t)` its path's bend, 1/m (+ to the left), at `speed` m/s; returns when the signal cancelled itself (s), or null */
function drive(stalk: Stalk, speed: number, secs: number, bend: (t: number) => number, car = { x: 0, z: 0, heading: 0 }): { cancelled: number | null; car: { x: number; z: number; heading: number } } {
  let cancelled: number | null = null;
  for (let t = 0; t < secs; t += STEP) {
    const k = bend(t);
    car.heading += k * speed * STEP;
    car.x += Math.sin(car.heading) * speed * STEP;
    car.z += Math.cos(car.heading) * speed * STEP;
    // (the wheel: a share of its lock for the bend, as a car of 2.9 m between its axles and 0.6 rad of lock; + is right)
    const steer = (-k * 2.9) / 0.6;
    if (stalk.step(STEP, car.x, car.z, car.heading, speed, steer) && cancelled === null) cancelled = t;
  }
  return { cancelled, car };
}

/** a lane change's bend: `width` m to the left (− right) over `secs`, at `speed` */
const laneChange = (width: number, secs: number, speed: number, from = 0) => (t: number) => {
  const u = (t - from) / secs;
  // (across by a smooth step: its second derivative over the speed squared)
  return u < 0 || u > 1 ? 0 : (width * (2 * Math.PI) / (secs * secs)) * Math.sin(2 * Math.PI * u) / (speed * speed);
};

describe("the indicator stalk", () => {
  it("signals a side, goes off pressed again, over to the other side, and the hazard lights are a switch of their own", () => {
    const s = new Stalk();
    expect(s.lamps).toBe(0);
    s.press(1);
    expect(s.lamps).toBe(1);
    s.press(1);
    expect(s.lamps).toBe(0);
    s.press(-1);
    expect(s.lamps).toBe(-1);
    s.press(1);
    expect(s.lamps).toBe(1);
    s.toggleHazards();
    expect(s.lamps).toBe(2);
    // (the signal under them is still there when they go off)
    s.toggleHazards();
    expect(s.lamps).toBe(1);
    s.toggleHazards();
    s.cancel();
    expect(s.lamps).toBe(2);
    s.toggleHazards();
    expect(s.lamps).toBe(0);
  });

  for (const side of [1, -1] as const) {
    const name = side > 0 ? "left" : "right";
    it(`cancels after a corner to the ${name}, once the wheel's back, and not in the middle of it`, () => {
      const s = new Stalk();
      s.press(side);
      // 2 s straight, a quarter turn on a 12 m bend (easing in and out of it), then straight on
      const speed = 8, turn = (Math.PI / 2) / (speed / 12);
      const r = drive(s, speed, 12, t => side * (t < 2 || t > 2 + turn ? 0 : (1 / 12) * Math.min(1, (t - 2) / 0.4, (2 + turn - t) / 0.4)));
      expect(r.cancelled).not.toBeNull();
      expect(r.cancelled!).toBeGreaterThan(2 + turn - 0.4);
      expect(r.cancelled!).toBeLessThan(2 + turn + 0.8);
      expect(s.lamps).toBe(0);
    });

    it(`cancels after a lane change to the ${name}, and not before the car's across`, () => {
      for (const kmh of [50, 80, 120]) {
        const s = new Stalk();
        s.press(side);
        const speed = kmh / 3.6;
        const r = drive(s, speed, 9, laneChange(side * 3.5, 3, speed, 1.5));
        expect(r.cancelled, `${kmh} km/h`).not.toBeNull();
        // (over half way through at least, and soon after it's done)
        expect(r.cancelled!, `${kmh} km/h`).toBeGreaterThan(1.5 + 1.8);
        expect(r.cancelled!, `${kmh} km/h`).toBeLessThan(1.5 + 3 + 0.8);
      }
    });

    it(`stays on through a long bend to the ${name}, and going straight after it`, () => {
      const s = new Stalk();
      s.press(side);
      // a motorway's curve: 350 m round, for 12 s at 100 km/h (most of a quarter turn), then straight
      const r = drive(s, 100 / 3.6, 22, t => (t > 2 && t < 14 ? side / 350 : 0));
      expect(r.cancelled).toBeNull();
      expect(s.lamps).toBe(side);
      // (and a lane change after that still cancels it)
      const speed = 100 / 3.6;
      const after = drive(s, speed, 8, laneChange(side * 3.5, 3, speed, 1), r.car);
      expect(after.cancelled).not.toBeNull();
    });
  }

  it("cancels after a lane change on a curving road, whichever way it bends, and after a slow one at high speed", () => {
    for (const side of [1, -1] as const) for (const bends of [1, -1]) for (const [kmh, radius] of [[80, 400], [100, 700], [120, 900], [60, 250]] as const) {
      const s = new Stalk(), speed = kmh / 3.6, over = laneChange(side * 3.5, 4, speed, 6);
      // (on the curve already when the signal goes on)
      const before = drive(s, speed, 6, () => bends / radius);
      s.press(side);
      const r = drive(s, speed, 14, t => bends / radius + over(t + 4.5), before.car), what = `${kmh} km/h, ${radius} m, ${side} ${bends}`;
      expect(r.cancelled, what).not.toBeNull();
      expect(r.cancelled!, what).toBeGreaterThan(1.5 + 2.2);
      expect(r.cancelled!, what).toBeLessThan(1.5 + 4 + 1);
      // and all along that curve with nothing done, it stays on
      const on = new Stalk();
      on.press(side);
      expect(drive(on, speed, 20, t => (t < 1 ? 0 : bends / radius)).cancelled, what).toBeNull();
      // a lane change the other way doesn't cancel it
      const other = new Stalk(), away = laneChange(-side * 3.5, 4, speed, 6);
      other.press(side);
      expect(drive(other, speed, 14, t => bends / radius + away(t)).cancelled, what).toBeNull();
    }
    for (const [kmh, secs] of [[120, 7], [140, 6], [100, 6], [40, 5]] as const) {
      const s = new Stalk(), speed = kmh / 3.6;
      s.press(-1);
      expect(drive(s, speed, secs + 5, laneChange(-3.5, secs, speed, 1.5)).cancelled, `${kmh} km/h over ${secs} s`).not.toBeNull();
    }
  });

  it("cancels after a motorway's ramp, and a fork that turns well off", () => {
    for (const [kmh, radius, angle] of [[60, 100, 90], [50, 60, 30]] as const) {
      const s = new Stalk(), speed = kmh / 3.6, secs = (angle * Math.PI) / 180 / (speed / radius);
      s.press(-1);
      const r = drive(s, speed, secs + 8, t => (t < 2 || t > 2 + secs ? 0 : -1 / radius));
      expect(r.cancelled, `${radius} m`).not.toBeNull();
      expect(r.cancelled!).toBeGreaterThan(2 + secs * 0.8);
    }
  });

  it("doesn't cancel for a lane change or a corner the other way, or for wandering in the lane", () => {
    const speed = 70 / 3.6;
    const other = new Stalk();
    other.press(1);
    expect(drive(other, speed, 8, laneChange(-3.5, 3, speed, 1.5)).cancelled).toBeNull();
    const corner = new Stalk();
    corner.press(1);
    expect(drive(corner, 8, 10, t => (t > 2 && t < 4.4 ? -1 / 12 : 0)).cancelled).toBeNull();
    for (const side of [1, -1] as const) {
      const wander = new Stalk();
      wander.press(side);
      // (a metre to one side and back, slowly, again and again)
      expect(drive(wander, speed, 20, t => (0.5 * (2 * Math.PI / 5) ** 2 * Math.cos((2 * Math.PI * t) / 5)) / (speed * speed)).cancelled).toBeNull();
      expect(wander.lamps).toBe(side);
    }
  });

  it("put on early, a signal waits for its corner; the hazard lights never cancel themselves", () => {
    const s = new Stalk();
    s.press(1);
    const turn = (Math.PI / 2) / (10 / 15);
    const r = drive(s, 10, 22, t => (t < 12 || t > 12 + turn ? 0 : 1 / 15));
    expect(r.cancelled).not.toBeNull();
    expect(r.cancelled!).toBeGreaterThan(12 + turn - 0.1);
    const h = new Stalk();
    h.toggleHazards();
    expect(drive(h, 10, 12, t => (t < 2 || t > 2 + turn ? 0 : 1 / 15)).cancelled).toBeNull();
    expect(h.lamps).toBe(2);
  });
});

import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { planeMix, type PlaneHeardFrom, type PlaneMix } from "../src/engine/audio/OwnPlane";
import { AIM, cueFor, FULL, GLIDE, type Cue, type Strip } from "../src/engine/flight/pilot";
import { PLANE_VIEWS, PlaneCams, type Flown } from "../src/playground/fly/PlaneCams";
import { trailStrength } from "../src/playground/fly/Vapour";
import { detailAt, GONE, type Detail } from "../src/world/real/far/detail";
import { RINGS, wantedTiles } from "../src/world/real/ring";

const D = Math.PI / 180;
const flown = (): Flown => ({ at: new THREE.Vector3(0, 1000, 0), rot: new THREE.Quaternion(), yaw: 0, path: 0, roll: 0, speed: 150, vel: new THREE.Vector3(0, 0, 150), onGround: false, rough: 0, push: 0, g: 1, dt: 1 / 60 });
const set = (f: Flown, pitch: number, yaw: number, roll: number) => { f.yaw = yaw; f.roll = roll; f.rot.setFromEuler(new THREE.Euler(-pitch, yaw, roll, "YXZ")); f.vel.set(Math.sin(yaw) * f.speed, 0, Math.cos(yaw) * f.speed); };

describe("the flying's cameras", () => {
  it("every view looks the way it should, and none of them jumps from frame to frame through a banked turn", () => {
    for (const v of PLANE_VIEWS) {
      const c = new PlaneCams(), f = flown(); c.view = v; c.place(f); let yaw = 0, was: THREE.Quaternion | null = null, cuts = 0;
      for (let i = 0; i < 60 * 14; i++) {
        const bank = Math.min(1, Math.max(0, i / 60 - 1) / 3) * 25 * D; yaw -= 9.81 * Math.tan(bank) / f.speed / 60; set(f, 2 * D, yaw, bank); f.at.addScaledVector(f.vel, 1 / 60); c.update(1 / 60, f, () => 0);
        expect(Number.isFinite(c.pos.x + c.quat.x + c.fov)).toBe(true);
        if (was) { const turn = c.quat.angleTo(was); if (v === "flyby") { if (turn > 0.2) cuts++; } else expect(turn, `${v} at ${i}`).toBeLessThan(0.02); } was = c.quat.clone();
      }
      // (the fly-by's own cuts: one every few seconds, no more)
      expect(cuts).toBeLessThan(6);
      const look = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quat), ahead = look.x * Math.sin(yaw) + look.z * Math.cos(yaw);
      if (v === "chase" || v === "close" || v === "cockpit") expect(ahead, v).toBeGreaterThan(0.9);
      // (behind it the horizon stays all but level: a hint of the bank)
      const side = new THREE.Vector3(1, 0, 0).applyQuaternion(c.quat); if (v === "chase" || v === "close") expect(Math.abs(side.y)).toBeLessThan(4 * D); if (v === "cockpit") expect(Math.abs(side.y)).toBeGreaterThan(20 * D);
    }
  });
  it("is never under the ground, and the look comes home when it's let go of", () => {
    const c = new PlaneCams(), f = flown(); f.at.y = 0; f.onGround = true; f.speed = 0; f.vel.set(0, 0, 0); c.place(f); c.turn(2.2, 1, 0); c.update(1 / 60, f, () => 0); for (let i = 0; i < 30; i++) c.turn(0, -0.2, 0); c.update(1 / 60, f, () => 0); expect(c.pos.y).toBeGreaterThan(2); expect(c.aside).toBeGreaterThan(1);
    for (let i = 0; i < 60 * 8; i++) c.update(1 / 60, f, () => 0); expect(c.aside).toBeLessThan(0.02);
  });
});

describe("the landing cross", () => {
  // (a runway going south from the origin: further out is north of it, and its right-hand side the west)
  const r: Strip = { name: "18", x: 0, z: 0, y: 30, yaw: 0, length: 3500, width: 46 }, to: Cue = { right: 0, over: 0, out: 0, name: "" };
  const at = (out: number, right: number, over: number, track = 0, shown = false) => cueFor(r, -right, 30 + out * Math.tan(GLIDE) + over, AIM - out, track, shown, to);
  it("comes up only when it's lined up with a runway in front of it, and doesn't flicker at the edge", () => {
    expect(at(6000, 0, 0)).not.toBeNull(); expect(at(40000, 0, 0)).toBeNull(); expect(at(6000, 3000, 0)).toBeNull(); expect(at(6000, 0, 0, 1.2)).toBeNull(); expect(at(6000, 0, 0, Math.PI)).toBeNull(); expect(at(-500, 0, 0)).toBeNull(); expect(at(6000, 0, 2500)).toBeNull();
    expect(at(6000, 1200, 0)).toBeNull(); expect(at(6000, 1200, 0, 0, true)).not.toBeNull();
  });
  it("says left or right, high or low, and nothing on the way down itself", () => {
    const c = { ...at(5000, 0, 0)! }; expect(Math.abs(c.right)).toBeLessThan(1e-6); expect(Math.abs(c.over)).toBeLessThan(1e-3); expect(c.out).toBeCloseTo(5000, 3); expect(c.name).toBe("18");
    expect(at(5000, 100, 0)!.right).toBeGreaterThan(0.2 * FULL.right); expect(at(5000, -100, 0)!.right).toBeLessThan(0); expect(at(5000, 0, 60)!.over).toBeGreaterThan(0.5 * FULL.over); expect(at(5000, 0, -60)!.over).toBeLessThan(0);
  });
});

describe("the world from the air", () => {
  const out: Detail = { rings: { near: 0, far: 0, hysteresis: 0 }, far: 0, over: 0, edge: 0, reach: 0 }, at = (h: number, v: number) => detailAt(h, v, RINGS.desktop, 3600, 9000, out);
  it("on foot is as it was", () => { const d = at(0, 0); expect(d.rings).toEqual(RINGS.desktop); expect([d.far, d.over, d.edge, d.reach]).toEqual([0, 0, 3600, 9000]); });
  it("opens out smoothly with the height: no step anywhere on the way up", () => {
    let e = at(0, 0).edge, r = at(0, 0).reach, f = 0; for (let h = 1; h < 5000; h++) { const d = at(h, 140); expect(d.edge / e).toBeLessThan(1.05); expect(d.reach / r).toBeLessThan(1.02); expect(d.far - f).toBeLessThan(0.02); expect(d.edge).toBeGreaterThanOrEqual(e - 1e-6); e = d.edge; r = d.reach; f = d.far; } expect(e).toBeGreaterThan(100000); expect(r).toBeGreaterThan(50000);
  });
  it("lets go of the tiles only once the land's picture covers them, and asks for fewer near ones the faster it goes", () => {
    for (let h = 0; h < 6000; h += 50) { const d = at(h, 250); if (d.rings.far < 0) expect(d.over).toBe(1); } expect(GONE).toBeGreaterThan(4300); expect(wantedTiles(0, 0, at(9000, 250).rings, new Map()).length).toBe(0);
    const near = (v: number) => wantedTiles(0, 0, at(300, v).rings, new Map()).filter(t => t.level === 0).length; expect(near(250)).toBeLessThan(near(60) * 0.5); expect(near(250)).toBeGreaterThan(0);
  });
});

describe("the plane as it's heard and what it leaves behind it", () => {
  const h = (o: Partial<PlaneHeardFrom>): PlaneMix => planeMix({ inside: false, far: 60, side: 0, engine: 0.3, running: true, reverse: 0, air: 0, ground: 0, onGround: true, gear: 1, gearMoves: false, flaps: 0, flapsMove: false, spoilers: 0, buffet: 0, scrape: 0, soft: 0, brake: 0, ...o }, { whine: 0, roar: 0, wind: 0, rush: 0, roll: 0, motor: 0, shake: 0 });
  it("never adds up to more than the ears should have, loudest at full power, the air loudest on the flight deck once it's fast", () => {
    const sum = (m: PlaneMix) => Object.values(m).reduce((a, b) => a + b, 0); for (const inside of [true, false]) for (const engine of [0, 0.3, 1]) for (const air of [0, 80, 190]) { const s = sum(h({ inside, engine, air, onGround: false })); expect(s).toBeLessThan(1.7); expect(s).toBeGreaterThanOrEqual(0); }
    expect(h({ engine: 1 }).roar).toBeGreaterThan(h({ engine: 0.3 }).roar * 3); const deck = h({ inside: true, engine: 0.5, air: 150, onGround: false, gear: 0 }); expect(deck.wind).toBeGreaterThan(deck.roar); expect(h({ air: 100, gear: 1 }).rush).toBeGreaterThan(h({ air: 100, gear: 0 }).rush); expect(h({ engine: 0, running: false }).whine).toBe(0);
  });
  it("trails behind the engines only up in the cold, threads off the wingtips only when it's pulling or the air's damp", () => {
    expect(trailStrength(1000, 1, 1, 150, 0, 0)).toEqual({ engines: 0, tips: 0, flaps: 0 }); expect(trailStrength(9500, 0.8, 1, 250, 0, 0).engines).toBe(1); expect(trailStrength(800, 0.5, 2.2, 150, 0, 0).tips).toBeGreaterThan(0.3); expect(trailStrength(300, 0.3, 1, 75, 1, 0.9).tips).toBeGreaterThan(0.3); expect(trailStrength(9500, 1, 2.2, 20, 0, 1).tips).toBe(0);
  });
});

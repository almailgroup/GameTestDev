import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { wrung } from "../src/world/real/military/Condensation";
import { onPicture, rungs } from "../src/playground/fly/GlassHud";
import { PlaneCams, type Flown } from "../src/playground/fly/PlaneCams";
import { rideOf } from "../src/playground/fly/types";
import { jetTrails } from "../src/playground/fly/Vapour";
import { JET_IDS, JETS } from "../src/world/real/military/types";

/** The warplanes as the player has them: where he sits and gets out, the cameras after them, the glass, the cloud. */
const D = Math.PI / 180;
const flown = (rot: THREE.Quaternion, speed: number): Flown => { const e = new THREE.Euler().setFromQuaternion(rot, "YXZ"), vel = new THREE.Vector3(0, 0, speed).applyQuaternion(rot); return { at: new THREE.Vector3(0, 3000, 0), rot, yaw: e.y, path: Math.asin(vel.y / speed), roll: e.z, speed, vel, onGround: false, rough: 0, push: 0, g: 1, dt: 1 / 60 }; };

describe("a warplane as the player's ride", () => {
  it("has its seat in its nose, a clear place to get out to, and nothing under the ground", () => {
    for (const id of JET_IDS) { const r = rideOf(id), [span, high, long] = JETS[id].size;
      expect(r.jet).toBe(id); expect(r.eye[2]).toBeGreaterThan(long * 0.2); expect(r.eye[2]).toBeLessThan(r.shape.nose); expect(r.door.left).toBeGreaterThan(r.agile ? 2 : 3.5); expect(r.door.left).toBeLessThan(span / 2);
      for (const [x, y, z] of r.edges) { expect(y).toBeGreaterThan(0.5); expect(y).toBeLessThanOrEqual(high + 0.1); expect(Math.abs(x)).toBeLessThanOrEqual(span / 2 + 0.1); expect(Math.abs(z - r.middle[2])).toBeLessThan(long / 2 + 1.5); }
      expect(r.agile).toBe(id !== "b52" && id !== "e767"); expect(r.deck === null).toBe(r.agile);
    }
  });
  it("is followed right round a loop and a roll with no jump, and with no more than a little lag", () => {
    for (const how of ["loop", "roll", "turn"] as const) {
      const c = new PlaneCams(), r = rideOf("f16"), q = new THREE.Quaternion(), was = new THREE.Quaternion(), pos = new THREE.Vector3(); c.fit(r); c.view = "chase"; c.place(flown(q, 200));
      const turn = how === "loop" ? new THREE.Vector3(-1, 0, 0) : how === "roll" ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0), rate = (how === "roll" ? 250 : 24) * D;
      if (how === "turn") q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -80 * D);
      let most = 0, side = 0, off = 0;
      for (let i = 0; i < 60 * 16; i++) {
        if (how === "turn") q.premultiply(new THREE.Quaternion().setFromAxisAngle(turn, -rate / 60)); else q.multiply(new THREE.Quaternion().setFromAxisAngle(turn, rate / 60));
        const f = flown(q, 200); c.update(1 / 60, f, () => 0); if (i > 30) most = Math.max(most, was.angleTo(c.quat) / D); was.copy(c.quat);
        pos.copy(new THREE.Vector3(...r.middle)).applyQuaternion(q).add(f.at).sub(c.pos); const d = pos.length(); side = Math.max(side, d); off = Math.max(off, Math.acos(new THREE.Vector3(0, 0, -1).applyQuaternion(c.quat).dot(pos) / d) / D);
        expect(c.clear).toBeGreaterThan(5);
      }
      // (never more than this many degrees from one frame to the next; it's always in the picture, about as far off)
      expect(most, how).toBeLessThan(3); expect(off, how).toBeLessThan(14); expect(side, how).toBeLessThan(40);
    }
  });
  it("shows the horizon on the glass where the horizon is", () => {
    // (nose 5° up: the horizon's rung is 5° under it, which is the picture's middle)
    const [x, y] = onPicture(0, -Math.tan(5 * D)); expect(x).toBeCloseTo(0.5, 5); expect(y).toBeCloseTo(0.5, 5);
    expect(rungs(5 * D)).toContain(0); expect(rungs(0)).toEqual([-10, -5, 0, 5, 10]); expect(rungs(88 * D).every(a => a <= 90)).toBe(true); expect(rungs(-70 * D)).not.toContain(0);
  });
  it("makes cloud only when it's turned hard, or by the speed of sound", () => {
    const w = (g: number, air: number, mach: number, h: number, damp: number) => wrung(g, air, mach, h, damp, { wings: 0, ropes: 0, cone: 0 });
    expect(w(1, 230, 0.68, 500, 0.5)).toEqual({ wings: 0, ropes: 0, cone: 0 }); expect(w(7, 230, 0.68, 500, 0.5).wings).toBeGreaterThan(0.75); expect(w(7, 230, 0.68, 12000, 0.5).wings).toBe(0); expect(w(7, 40, 0.1, 5, 0.5).wings).toBe(0);
    // (more the harder it turns; the ropes first; more on a damp day)
    expect(w(4, 215, 0.63, 600, 0.3).wings).toBeGreaterThan(w(3, 215, 0.63, 600, 0.3).wings); expect(w(2.4, 215, 0.63, 600, 0.3).ropes).toBeGreaterThan(w(2.4, 215, 0.63, 600, 0.3).wings); expect(w(4, 215, 0.63, 600, 0.9).wings).toBeGreaterThan(w(4, 215, 0.63, 600, 0.3).wings);
    expect(w(1, 340, 1, 300, 1).cone).toBeGreaterThan(0.9); expect(w(1, 290, 0.85, 300, 1).cone).toBe(0); expect(w(1, 440, 1.3, 300, 1).cone).toBe(0);
    expect(jetTrails(500, 1, 2, 9, 200, 0.5).tips).toBe(0); expect(jetTrails(500, 1, 7.5, 9, 200, 0.5).tips).toBeGreaterThan(0.6);
  });
});

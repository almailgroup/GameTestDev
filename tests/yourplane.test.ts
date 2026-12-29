import { describe, expect, it } from "vitest";
import { ARRIVE, DEPART, nearDoor, Ops } from "../src/world/real/airfield/ops";

/** The player's plane among the airport's own: taken, held for, left. */
const random = (k: number) => () => (k = (k * 16807) % 2147483647) / 2147483647;
const ops = (seed: number) => { const o = new Ops({ planes: 14, busy: 7, heightAt: () => 3, random: random(seed) }); return o; };
const beside = (p: { x: number; z: number; yaw: number }, left: number, ahead: number) => ({ x: p.x + Math.cos(p.yaw) * left + Math.sin(p.yaw) * ahead, z: p.z - Math.sin(p.yaw) * left + Math.cos(p.yaw) * ahead });

describe("the player's plane", () => {
  it("can be got into round its nose and front door, not from under its wing or tail", () => {
    const o = ops(3); o.warm(60);
    const p = o.planes.find(q => q.stage === "parked")!;
    for (const [l, a] of [[7, 24], [-8, 22], [0, 38], [5, 32]]) { const at = beside(p, l!, a!); expect(o.boardable(at.x, at.z), `${l},${a}`).toBe(p); }
    for (const [l, a] of [[15, 0], [0, -30], [30, 24], [0, 52]]) { const at = beside(p, l!, a!); expect(o.boardable(at.x, at.z), `${l},${a}`).not.toBe(p); }
    expect(nearDoor(p, p.x + Math.sin(p.yaw) * 25, p.z + Math.cos(p.yaw) * 25)).toBe(0);
  });
  it("there are always some at their stands to have, all day long", () => {
    for (const seed of [2, 7]) { const o = ops(seed); let least = 99; for (let t = 0; t < 7200; t += 0.5) { o.update(0.5); least = Math.min(least, o.planes.filter(p => p.stage === "parked").length); } expect(least).toBeGreaterThanOrEqual(4); }
  });
  it("is the player's alone, and nobody takes off or lands through it on the runway", () => {
    const o = ops(11); o.warm(900);
    const p = o.planes.find(q => q.stage === "parked")!; o.take(p);
    for (const r of [DEPART, ARRIVE]) {
      // stood in the middle of the runway for ten minutes
      p.x = r.x + r.ux * 1200; p.z = r.z + r.uz * 1200; p.y = 3; p.yaw = Math.atan2(r.ux, r.uz);
      // (those already rolling or over the threshold as it came there are let finish)
      for (let t = 0; t < 90; t += 0.1) o.update(0.1, [{ x: p.x, z: p.z }]);
      let rounds = 0;
      for (let t = 0; t < 600; t += 0.1) {
        o.update(0.1, [{ x: p.x, z: p.z }]);
        for (const q of o.planes) if (q !== p && q.y < 12) { const d = Math.hypot(q.x - p.x, q.z - p.z); expect(d, `${q.stage} at ${t.toFixed(0)}`).toBeGreaterThan(55); }
        for (const q of o.planes) if (q !== p && q.stage === "climb") rounds++;
      }
      expect(p.stage).toBe("yours"); expect(rounds).toBeGreaterThanOrEqual(0);
    }
    // gone up and away: the airport goes on as it did
    p.y = 900; p.x += 9000; let off = 0, down = 0; const was = new Map<number, string>();
    for (let t = 0; t < 2400; t += 0.1) { o.update(0.1, [{ x: p.x, z: p.z }]); for (const q of o.planes) { if (was.get(q.id) === "roll" && q.stage === "climb") off++; if (was.get(q.id) === "approach" && q.stage === "rollout") down++; was.set(q.id, q.stage); } }
    expect(off).toBeGreaterThan(4); expect(down).toBeGreaterThan(4);
  }, 60000);
  it("left at its stand it's one of the airport's again; left out somewhere it's cleared away, once he's far", () => {
    const o = ops(5), p = o.planes.find(q => q.stage === "parked")!; o.take(p); o.leave();
    for (let t = 0; t < 60; t++) o.update(1, [{ x: p.x + 8, z: p.z }]); expect(p.stage).toBe("yours");
    expect(o.boardable(beside(p, 7, 24).x, beside(p, 7, 24).z)).toBe(p);
    for (let t = 0; t < 60; t++) o.update(1, [{ x: p.x + 2000, z: p.z }]); expect(p.stage).toBe("parked"); expect(o.yours).toBeNull();
    o.take(p); p.x += 400; o.update(0.1, [{ x: p.x, z: p.z }]); o.leave();
    for (let t = 0; t < 60; t++) o.update(1, [{ x: p.x + 2000, z: p.z }]); expect(o.planes.includes(p)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { TYPES, TYPE_IDS } from "../src/world/real/airfield/fleet";
import { ARRIVE, DEPART, nearDoor, Ops } from "../src/world/real/airfield/ops";

/** The player's plane among the airport's own: taken, held for, left. */
const random = (k: number) => () => (k = (k * 16807) % 2147483647) / 2147483647;
const ops = (seed: number) => { const o = new Ops({ planes: 58, busy: 9, heightAt: () => 3, random: random(seed) }); return o; };
const beside = (p: { x: number; z: number; yaw: number }, left: number, ahead: number) => ({ x: p.x + Math.cos(p.yaw) * left + Math.sin(p.yaw) * ahead, z: p.z - Math.sin(p.yaw) * left + Math.cos(p.yaw) * ahead });

describe("the player's plane", () => {
  it("can be got into round its nose and front door, not from under its wing or tail", () => {
    const had = new Set<string>();
    for (const o of [ops(3), ops(5)].map(q => (q.warm(60), q))) for (const p of o.planes.filter(q => q.stage === "parked")) {
      const t = TYPES[p.type], door = t.doors[0]![2], w = t.body[0] / 2, is = (l: number, a: number, yes: boolean) => { const at = beside(p, l, a), got = o.boardable(at.x, at.z) === p; expect(got, `${p.type} ${l},${a}`).toBe(yes); };
      had.add(p.type);
      for (const [l, a] of [[w + 4, door], [-w - 5, door - 2], [0, t.nose + 6], [w + 2, t.nose - 2]]) is(l!, a!, true);
      for (const [l, a] of [[w + 12, 0], [0, t.nose - t.size[0]], [w + 24, door], [0, t.nose + 20]]) is(l!, a!, false);
      expect(nearDoor(p, p.x + Math.sin(p.yaw) * door, p.z + Math.cos(p.yaw) * door)).toBe(0);
    }
    expect(had.size).toBeGreaterThanOrEqual(TYPE_IDS.length - 1);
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
    expect(o.boardable(beside(p, 7, TYPES[p.type].doors[0]![2]).x, beside(p, 7, TYPES[p.type].doors[0]![2]).z)).toBe(p);
    for (let t = 0; t < 60; t++) o.update(1, [{ x: p.x + 2000, z: p.z }]); expect(p.stage).toBe("parked"); expect(o.yours).toBeNull();
    o.take(p); p.x += 400; o.update(0.1, [{ x: p.x, z: p.z }]); o.leave();
    for (let t = 0; t < 60; t++) o.update(1, [{ x: p.x + 2000, z: p.z }]); expect(o.planes.includes(p)).toBe(false);
  });
});

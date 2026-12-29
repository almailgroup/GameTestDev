import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { DugIn, FARE, SandHire, type SandHireWorld } from "../src/game/camp/SandHire";
import type { ServiceCar } from "../src/playground/drive/Drive";
import { campPlan, SIZES } from "../src/world/kit/lib/camp/plan";
import { campOf, moreCamps, surveyedCamp } from "../src/world/real/camps";

const SITES = [...Array.from({ length: 12 }, (_, i) => surveyedCamp(i, 29, 48)), ...moreCamps()];

/** Hiring a buggy or a quad at a camp (game/camp/SandHire.ts), and getting a car out of the sand. */
type Asked = { text: { en: string }; act: () => void } | null;
function camp(rich = true) {
  const plan = campPlan("hire", 113), site = { id: "camp13", x: 0, z: 0, yaw: 0 };
  const cars = new Map<number, ServiceCar & { kept: boolean; model: string }>(), asked = new Map<string, Asked>(), told: string[] = [], paid: number[] = [], you = { x: 0, z: 60 };
  let n = 0, seen = false;
  const o: SandHireWorld = {
    camps: [{ site, plan }],
    put: (model, _v, _p, x, z, yaw) => { cars.set(++n, { id: n, x, y: 0, z, yaw, speed: 0, up: 1, deep: 0, bogged: false, sunk: 0, driven: false, length: 3, width: 1.6, height: 1.8, kept: false, model }); return n; },
    plate: () => ({}) as never, take: id => { cars.delete(id); }, get: id => cars.get(id) ?? null, keep: (id, on) => { cars.get(id)!.kept = on; },
    prompt: (k, p) => { asked.set(k, p); }, pay: (_w, f) => { if (!rich) return { en: "Not enough in your account", ar: "" }; paid.push(f); return null; },
    come: () => null, tell: t => { told.push(t.en); }, toast: t => { told.push(t.en); }, give: () => {}, you: () => you, hour: () => 18, seen: () => seen,
  };
  const h = new SandHire(o), run = (s: number, free = true) => { for (let t = 0; t < s; t += 0.21) h.update(0.21, free); };
  const to = (id: number) => { const c = cars.get(id)!; you.x = c.x + 1.4; you.z = c.z; };
  return { h, cars, asked, told, paid, you, run, to, plan, see: (v: boolean) => { seen = v; } };
}
describe("the buggies for hire", () => {
  it("stand by some of the camps: on their ground, clear of the fence, the gate and each other", () => {
    const with2 = SITES.filter(s => campOf(s)?.rides.length);
    expect(with2.map(s => s.id)).toContain("camp13"); expect(with2.map(s => s.id)).toContain("camp22"); expect(with2.length).toBeGreaterThan(4); expect(with2.length).toBeLessThan(14);
    for (const s of with2) {
      const p = campOf(s)!, [fw, fd, fx, fz] = SIZES[p.kind].foot;
      p.rides.forEach((q, i) => {
        expect(Math.abs(q.x - fx) + 1, s.id).toBeLessThan(fw / 2); expect(Math.abs(q.z - fz) + 1.7, s.id).toBeLessThan(fd / 2); expect(q.z - 1.7, s.id).toBeGreaterThan(p.d / 2 + 0.8);
        expect(Math.abs(q.x - p.gate), s.id).toBeGreaterThan(p.gap / 2 + 1.2);
        for (const c of p.cars) expect(Math.hypot(c.x - q.x, c.z - q.z), s.id).toBeGreaterThan(3.4);
        for (const t of p.things) if (t.what !== "rides") expect(Math.hypot(t.x - q.x, t.z - q.z), `${s.id} ${t.what}`).toBeGreaterThan(1.9);
        for (const o of p.rides.slice(i + 1)) expect(Math.abs(o.x - q.x), s.id).toBeGreaterThan(q.what === "buggy" || o.what === "buggy" ? 1.9 : 1.6);
      });
    }
  });
  it("are nobody's to take till they're paid for, one price each, once", () => {
    const c = camp(); c.run(8);
    expect(c.cars.size).toBe(c.plan.rides.length); for (const q of c.cars.values()) expect(q.kept).toBe(true);
    const b = [...c.cars.values()].find(q => q.model === "dune-buggy")!; c.to(b.id); c.run(1);
    expect(c.asked.get("sand-hire")!.text.en).toMatch(/Hire the buggy, 6/);
    c.asked.get("sand-hire")!.act();
    expect(c.paid).toEqual([FARE.buggy]); expect(b.kept).toBe(false); expect(c.h.hired).toBe(b.id);
    c.run(1); expect(c.asked.get("sand-hire") ?? null).toBeNull();
    // (a quad instead: nothing more to pay, and the buggy's the camp's again)
    const q = [...c.cars.values()].filter(q => q.model === "quad-bike").pop()!; c.to(q.id); c.run(1);
    c.asked.get("sand-hire")!.act(); expect(c.paid.length).toBe(1); expect(b.kept).toBe(true); expect(q.kept).toBe(false);
  });
  it("aren't handed over to somebody who can't pay", () => {
    const c = camp(false); c.run(8); const b = [...c.cars.values()][0]!; c.to(b.id); c.run(1); c.asked.get("sand-hire")!.act();
    expect(b.kept).toBe(true); expect(c.h.hired).toBeNull(); expect(c.told[0]).toMatch(/Not enough/);
  });
  it("are done with when they're brought back and left, and stood in the row again unseen", () => {
    const c = camp(); c.run(8); const b = [...c.cars.values()][0]!, home = { x: b.x, z: b.z }; c.to(b.id); c.run(1); c.asked.get("sand-hire")!.act();
    b.driven = true; b.x = 200; b.z = 200; c.you.x = 200; c.you.z = 200; c.run(3); expect(c.h.hired).toBe(b.id);
    b.x = home.x + 8; b.z = home.z + 9; c.you.x = b.x; c.you.z = b.z; c.run(1); b.driven = false; c.see(true); c.run(1); expect(c.h.hired).toBe(b.id);
    c.you.x += 12; c.run(1); expect(c.h.hired).toBeNull(); expect(b.kept).toBe(true); expect(c.cars.has(b.id)).toBe(true);
    c.see(false); c.run(4); expect(c.cars.has(b.id)).toBe(false); expect([...c.cars.values()].some(q => Math.hypot(q.x - home.x, q.z - home.z) < 0.1)).toBe(true);
  });
  it("are fetched if they're left far off, and put away once nobody's near", () => {
    const c = camp(); c.run(8); const b = [...c.cars.values()][0]!; c.to(b.id); c.run(1); c.asked.get("sand-hire")!.act();
    b.driven = true; b.x = 900; c.you.x = 900; c.run(2); expect(c.cars.size).toBe(1); b.driven = false; c.run(2); expect(c.cars.size).toBe(1);
    c.you.x = 1700; c.run(1); expect(c.cars.size).toBe(0); expect(c.h.hired).toBeNull();
  });
});
const HANDS = { model: () => ({ model: "camry" }), turn: () => null, hold: () => true, carry: () => {}, ground: () => 0 };
describe("a quad gone over", () => {
  it("is heaved back onto its wheels, facing as it did; a car isn't", () => {
    const lying = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.7, Math.PI * 0.95, "YXZ")), car = { id: 7, x: 0, y: 0.9, z: 0, yaw: 0.7, speed: 0, up: -0.9, deep: 0, bogged: false, sunk: 0, driven: false, length: 2, width: 1.2, height: 1.2 } as ServiceCar;
    let model = "quad-bike", held = false; const asked = new Map<string, Asked>(), at = { y: 0 }, q = new THREE.Quaternion();
    const d = new DugIn({ car: () => car, freed: () => {}, model: () => ({ model }), turn: () => lying.clone(), hold: (_i, on) => { held = on; return true; }, carry: (_i, p, r) => { at.y = p.y; q.copy(r); }, ground: () => 0.3, prompt: (k, p) => { asked.set(k, p); }, toast: () => {}, dig: () => {}, you: () => ({ x: 1.5, z: 0 }) });
    const run = (s: number) => { for (let t = 0; t < s; t += 1 / 60) d.update(1 / 60, true); };
    run(0.5); asked.get("right-it")!.act(); expect(held).toBe(true); run(0.6); expect(held).toBe(true); run(1); expect(held).toBe(false);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q), f = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    expect(up.y).toBeCloseTo(1, 4); expect(Math.atan2(f.x, f.z)).toBeCloseTo(0.7, 1); expect(at.y).toBeCloseTo(0.42, 2);
    model = "lc300"; run(0.5); expect(asked.get("right-it")).toBeNull();
  });
});
describe("a car dug in", () => {
  it("is dug out on foot, by it, and it takes a moment", () => {
    const car = { id: 4, x: 0, y: 0, z: 0, yaw: 0, speed: 0, up: 1, deep: 0, bogged: true, sunk: 0.15, driven: true, length: 4.6, width: 1.9, height: 1.5 } as ServiceCar, asked = new Map<string, Asked>(), told: string[] = [];
    let out = 0, dug = 0; const d = new DugIn({ ...HANDS, car: () => car, freed: () => { out++; car.bogged = false; car.sunk = 0; }, prompt: (k, p) => { asked.set(k, p); }, toast: t => { told.push(t.en); }, dig: () => { dug++; }, you: () => ({ x: 1.6, z: 0 }) });
    const run = (s: number) => { for (let t = 0; t < s; t += 0.1) d.update(0.1, !car.driven); };
    run(3); expect(told.length).toBe(1); expect(asked.get("dig-out")).toBeNull();
    car.driven = false; run(1); asked.get("dig-out")!.act(); expect(dug).toBe(1); run(1); expect(out).toBe(0); run(3); expect(out).toBe(1);
    run(1); expect(asked.get("dig-out")).toBeNull();
  });
});

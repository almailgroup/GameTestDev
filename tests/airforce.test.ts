import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { FIELD } from "../src/world/real/military/base/field";
import { fly, moment, WAYS, when } from "../src/world/real/military/sortie";
import { SORTIES, STANDING } from "../src/world/real/military/program";
import { JETS } from "../src/world/real/military/types";
vi.mock("../src/world/real/military/jetModel", async on => ({ ...await on<object>(), loadJet: () => new Promise(() => {}), loadWeapons: () => new Promise(() => {}) }));
const { AirForce } = await import("../src/world/real/military/AirForce");

const make = () => new AirForce({ scene: new THREE.Scene(), physics: null, mobile: false, heightAt: () => 0 }), cam = new THREE.PerspectiveCamera(60, 1.6, 0.1, 40000);

describe("the air force's sorties", () => {
  it("are flown as each of them can fly, off its runway and back onto it", () => {
    for (const s of SORTIES) {
      const k = fly(s.id, s.ways), W = WAYS[s.id], m = moment(), was = moment(); let most = 0, bank = 0, jerk = 0;
      for (let t = 0; t <= k.time; t += 0.25) { when(k, t, m); most = Math.max(most, m.g); bank = Math.max(bank, Math.abs(m.roll)); if (t) jerk = Math.max(jerk, Math.hypot(m.x - was.x, m.y - was.y, m.z - was.z) - Math.max(m.speed, was.speed) * 0.25); Object.assign(was, m); if (t > k.off + 60 && t < k.on - 90) expect(m.y, s.id).toBeGreaterThan(90); }
      expect(most, s.id).toBeLessThan(4.5); expect(bank * 57.3, s.id).toBeLessThan(84); expect(jerk, s.id).toBeLessThan(1.5); expect(W.patrol).toBeLessThan(JETS[s.id].figures.low * 1.35);
      when(k, k.off - 0.5, m); expect(m.y).toBeCloseTo(FIELD.top, 0); when(k, k.time, m); expect(m.y).toBeCloseTo(FIELD.top, 1); expect(m.speed).toBeLessThan(18);
    }
  });
  it("have nobody at two places at once, and every stand its own", () => {
    const all = [...SORTIES.flatMap(s => s.stands), ...STANDING.map(s => s.stand)]; expect(new Set(all).size).toBe(all.length);
  });
  it("run for an hour and a half without a jump, a crash or a wait, with fighters over the city most of the time", () => {
    const A = make(), was = new Map<number, [number, number, number, string, number]>(), dt = 0.25; cam.position.set(0, 50, 0); let over = 0, steps = 0, burn = 0; const jumps: string[] = [], close = new Map<string, [number, string]>();
    for (let t = 0; t < 5400; t += dt, steps++) {
      A.update(dt, cam, 900, []); let city = 0;
      for (const c of A.crafts) {
        const p = was.get(c.n), a = c.at; if (p && t > 5) { const d = Math.hypot(a.x - p[0], a.y - p[1], a.z - p[2]) - Math.max(a.speed, p[4], 1) * dt * 1.35 - 0.3; if (d > 0) jumps.push(`${c.id} ${c.stand.name} ${p[3]}>${c.stage} at ${t.toFixed(1)}: ${d.toFixed(2)}`); }
        was.set(c.n, [a.x, a.y, a.z, c.stage, a.speed]); if (c.stage === "air") { if (a.burner > 0.5) burn++; if (["f16", "f18", "f15"].includes(c.id) && Math.hypot(a.x - 15000, a.z) < 13000) city++; }
      }
      if (city > 1) over++;
      if (steps % 2 === 0) for (const c of A.crafts) if (c.stage !== "stand" && c.stage !== "away") for (const e of A.crafts) if (e.stage !== "away") if (e.n > c.n || e.stage === "stand") { if (e === c || Math.abs(c.at.x - e.at.x) > 60) continue; const d = Math.hypot(c.at.x - e.at.x, c.at.y - e.at.y, c.at.z - e.at.z) - (Math.min(JETS[c.id].size[0], JETS[c.id].size[2]) + Math.min(JETS[e.id].size[0], JETS[e.id].size[2])) / 2; if (d < 1) { const k = [c.stand.name, c.stage, e.stand.name, e.stage].join(" "), q = close.get(k); if (!q || d < q[0]) close.set(k, [d, t.toFixed(0)]); } }
    }
    const told = `jumps ${jumps.length}: ${jumps.slice(0, 12).join("; ")} | close ${[...close].slice(0, 14).map(([k, v]) => `${k} ${v[0].toFixed(1)} at ${v[1]}`).join("; ")} | city ${(over / steps).toFixed(2)} burners ${(burn * dt).toFixed(0)} s`;
    if (process.env.TELL) console.log(told);
    expect(jumps.length, told).toBe(0); expect(close.size, told).toBe(0); expect(over / steps, told).toBeGreaterThan(0.6); expect(burn, told).toBeGreaterThan(0);
  });
  it("wait on the ground for someone in their way", () => {
    const A = make(); cam.position.set(0, 50, 0); let c = A.crafts.find(q => q.stage === "out"); for (let t = 0; t < 1200 && !c; t += 0.25) { A.update(0.25, cam, 900, []); c = A.crafts.find(q => q.stage === "out" && q.at.speed > 4); }
    expect(c).toBeTruthy(); const s = Math.sin(c!.at.yaw), k = Math.cos(c!.at.yaw), who = { x: c!.at.x + s * 22, z: c!.at.z + k * 22 }; for (let t = 0; t < 12; t += 0.05) A.update(0.05, cam, 900, [who]);
    const x = c!.at.x, z = c!.at.z; expect(Math.hypot(who.x - x, who.z - z)).toBeGreaterThan(6); A.update(0.05, cam, 900, [who]); expect(Math.hypot(c!.at.x - x, c!.at.z - z)).toBeLessThan(0.02);
    for (let t = 0; t < 6; t += 0.05) A.update(0.05, cam, 900, []); expect(Math.hypot(c!.at.x - x, c!.at.z - z)).toBeGreaterThan(5);
  });
});

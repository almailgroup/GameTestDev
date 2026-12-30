import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { Character } from "../src/engine/character/Character";
import { Touching } from "../src/engine/animation/Grasp";
import { LEAST, MOST, shapesOf } from "../src/engine/animation/HandShape";
import { personFor } from "../src/engine/character/people/look";
import { APRONS, GATE, PLOTS, ROADS, RUN, SHELTERS, STANDS_AT, TAXIWAYS, type P2 } from "../src/world/real/military/base/layout";
import { planIn, planOut } from "../src/world/real/military/base/field";
import { onDuty, POSTS, squadAt } from "../src/world/real/military/base/posts";
import { Bearer, FORMS, heldOf, Lumps, type RifleId } from "../src/world/real/military/base/Rifle";
import { SORTIES } from "../src/world/real/military/program";
import { JETS } from "../src/world/real/military/types";
import { kitAssets } from "./helpers/kitPerson";

vi.setConfig({ testTimeout: 60000 });
const off = (u: number, v: number, a: P2, b: P2): number => { const du = b[0] - a[0], dv = b[1] - a[1], t = Math.max(0, Math.min(1, ((u - a[0]) * du + (v - a[1]) * dv) / (du * du + dv * dv || 1))); return Math.hypot(u - a[0] - du * t, v - a[1] - dv * t); };
const line = (u: number, v: number, p: readonly P2[]): number => Math.min(...p.slice(1).map((q, i) => off(u, v, p[i]!, q)));
/** everywhere anybody at a post stands or walks */
const PLACES = POSTS.flatMap(p => p.way ? Array.from({ length: 21 }, (_, i) => { const [a, b] = p.way as [P2, P2], t = i / 20; return { id: p.id, u: a[0] + (b[0] - a[0]) * t, v: a[1] + (b[1] - a[1]) * t }; }) : p.does === "drill" ? Array.from({ length: 60 }, (_, i) => { const [u, v] = squadAt(p.n!, i * 4); return { id: p.id, u, v }; }) : [{ id: p.id, u: p.u, v: p.v }]);

describe("the people of the air base", () => {
  it("keep off the runway, the taxiways and the ways the sorties take, by more than a wing", () => {
    const ways = SORTIES.flatMap(s => s.stands.flatMap(n => { const st = STANDS_AT.find(q => q.name === n)!; return [planOut(st), planIn(st)].map(p => ({ n, p, half: JETS[s.id].size[0] / 2 })); }));
    for (const q of PLACES) {
      expect(Math.abs(q.v - RUN.v) > 60 || Math.abs(q.u) > 1650, q.id).toBe(true);
      for (const w of ways) expect(line(q.u, q.v, w.p) - w.half, `${q.id} by the way from ${w.n}`).toBeGreaterThan(1);
      for (const t of TAXIWAYS) expect(line(q.u, q.v, t.pts), `${q.id} by taxiway ${t.name}`).toBeGreaterThan(t.width / 2 + 5);
    }
  });
  it("aren't inside a building, nor in the road (but where they've to cross it)", () => {
    for (const q of PLACES) {
      for (const p of PLOTS) if (/^(operations|fire|squadron|headquarters|barracks\d|mess|clinic|gym|engines|workshops)$/.test(p.id)) { const c = Math.cos(p.turn), s = Math.sin(p.turn), du = q.u - p.u, dv = q.v - p.v; expect(Math.abs(du * c - dv * s) < p.w / 2 && Math.abs(du * s + dv * c) < p.d / 2, `${q.id} in ${p.id}`).toBe(false); }
      for (const r of ROADS) expect(line(q.u, q.v, r.pts), `${q.id} on ${r.name}`).toBeGreaterThan(r.width / 2 + 0.4);
    }
    expect(APRONS.length).toBeGreaterThan(2); expect(SHELTERS.filter(s => s.open).length).toBeGreaterThan(4);
  });
  it("one kind of rifle to a pair: M4s at the gate, AKs on the towers; none for ground crew or pilots", () => {
    const by = new Map(POSTS.map(p => [p.id, p])); expect(by.size).toBe(POSTS.length);
    for (const p of POSTS) {
      if (p.with) { const m = by.get(p.with)!; expect(m, p.id).toBeTruthy(); expect(m.rifle).toBe(p.rifle); }
      if (p.rifle) expect(p.dress).toBe("soldier");
      if (/^gate|^patrol/.test(p.id)) expect(p.rifle).toBe("m4a1"); if (/^tower\d|^fence/.test(p.id)) expect(p.rifle).toBe("ak47");
    }
    expect(POSTS.filter(p => /^gate\d/.test(p.id) && Math.hypot(p.u - GATE.u, p.v - GATE.v) < 20).length).toBeGreaterThan(3);
  });
  it("are on duty when they should be: guards round the clock, the drill early and late", () => {
    const at = (h: number) => POSTS.filter(p => p.does !== "pray" && onDuty(p, h));
    expect(at(3).some(p => p.id === "gate1")).toBe(true); expect(at(3).some(p => p.does === "drill")).toBe(false); expect(at(7).filter(p => p.does === "drill").length).toBe(8); expect(at(12).some(p => p.does === "drill")).toBe(false);
    expect(at(1).some(p => p.id === "gate4")).toBe(true); expect(at(12).length).toBeGreaterThan(at(3).length);
  });
  it("the squad keeps its files and ranks all the way round", () => {
    for (let s = 0; s < 300; s += 3) { const p = Array.from({ length: 8 }, (_, n) => squadAt(n, s)); for (let a = 0; a < 8; a++) for (let b = 0; b < a; b++) expect(Math.hypot(p[a]![0] - p[b]![0], p[a]![1] - p[b]![1])).toBeGreaterThan(0.6); }
  });
});

describe("a rifle in the hands", () => {
  let kit: Awaited<ReturnType<typeof kitAssets>>;
  beforeAll(async () => { kit = await kitAssets(); }, 60000);
  it.each([["m4a1", 3], ["ak47", 3], ["m4a1", 12], ["ak47", 12], ["m4a1", 77], ["ak47", 77]] as [RifleId, number][])("%s, soldier %i: every finger's on it, none in it, the first along the frame and off the trigger, both hands reach", (id, seed) => {
    const c = new Character(kit, personFor(seed, { dress: "soldier" })), t0 = performance.now(); c.showDetail(0); void t0;
    let h = heldOf(c, id), steps = 0; while (!h) { h = heldOf(c, id); steps++; } expect(steps).toBeGreaterThan(4);
    const b = new Bearer(c, id, seed); b.apply(1 / 60); expect(b.exact).toBe(true);
    for (const s of b.short) expect(s).toBeLessThan(0.004);
    for (const s of [0, 1] as const) {
      const t = new Touching(shapesOf(c)![s], c.scale, new Lumps(s ? FORMS[id].grip : FORMS[id].fore)), hand = shapesOf(c)![s]; hand.pose(h[s].angles); t.at.copy(h[s].at); t.turn.copy(h[s].turn);
      h[s].angles.forEach((a, i) => { expect(a).toBeGreaterThanOrEqual(LEAST[i]! - 1e-3); expect(a).toBeLessThanOrEqual(MOST[i]! + 1e-3); });
      for (let f = 0; f < 5; f++) { const d = 1000 * Math.min(...[0, 1, 2].map(j => t.least(hand.all[f * 3 + j]!))); expect(d, `${s ? "right" : "left"} finger ${f}`).toBeGreaterThan(-3); expect(d, `${s ? "right" : "left"} finger ${f}`).toBeLessThan(3); }
      expect(Math.abs(1000 * t.least(hand.palm))).toBeLessThan(4);
      // (the first finger's end is outside the guard, on the rifle's right side: −x)
      if (s) { const tip = new THREE.Vector3().setFromMatrixPosition(hand.posed[2]!).multiplyScalar(c.scale).applyQuaternion(h[1].turn).add(h[1].at); expect(tip.x).toBeLessThan(-0.009); expect(tip.z).toBeGreaterThan(0.03); expect(h[1].angles[1]).toBeLessThan(0.2); }
    }
    // muzzle down, and to his left; never level
    const m = new THREE.Vector3(0, 0, 1).applyQuaternion(b.turn); expect(m.y).toBeLessThan(-0.35); expect(m.x).toBeGreaterThan(0.3);
    const q = c.bone("upperarm_l")!.quaternion.clone(); b.undo(); expect(c.bone("upperarm_l")!.quaternion.angleTo(q)).toBeGreaterThan(0.05);
  });
});

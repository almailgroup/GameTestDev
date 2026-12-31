/** The war (src/world/real/military/warPlan.ts, War.ts): its made-up places on empty ground, the strikes there and home, and the waves that come back. */
import { Battery } from "../src/world/real/military/launchPanel";
import { PatriotDrill } from "../src/world/real/military/PatriotDrill";
import { Retaliation } from "../src/world/real/military/Retaliation";
import { flights, War } from "../src/world/real/military/War";
import * as THREE from "three";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { rng } from "../src/world/kit/Kit";
import { BASE } from "../src/world/real/military/base/layout";
import { FIELD } from "../src/world/real/military/base/field";
import { fly, moment, when } from "../src/world/real/military/sortie";
import { bombs, firing, over, REACH, route, SITES, slotOf, strikerOf, STRIKERS, strikeWays, waitFor, waveEvery, waveSize, whole } from "../src/world/real/military/warPlan";
import { inRegions } from "../src/world/real/realMap";

const index = JSON.parse(readFileSync("public/assets/real/index.json", "utf8")) as { regions: Parameters<typeof inRegions>[0] };
const iraq = inRegions(index.regions!.filter(r => r.id === "basra"));

describe("a strike", () => {
  for (const s of STRIKERS) it(`${s.name}: up, over every target, its bombs on it, and home`, () => {
    const m = moment(), told: string[] = [];
    for (const p of [SITES[0]!, SITES[4]!, SITES[2]!, SITES[3]!]) {
      const t = fly(s.id, route(s, p.x, p.z), strikeWays(s)), at = over(t, p.x, p.z); when(t, at, m); expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeLessThan(60); expect(Math.abs(m.roll)).toBeLessThan(0.12); expect(m.y).toBeGreaterThan(s.high * 0.85);
      let g = 0, low = 1e9, fast = 0; for (let q = t.off + 60; q < t.on - 60; q += 0.5) { when(t, q, m); g = Math.max(g, m.g); low = Math.min(low, m.y); fast = Math.max(fast, m.speed); } expect(g).toBeLessThan(s.id === "b52" ? 2.2 : 7.6); expect(low).toBeGreaterThan(200);
      const all = bombs(s, t, p.x, 5, p.z, rng(7)), hits = all.filter(b => Math.hypot(b.x - p.x, b.z - p.z) < REACH).length; expect(all.length).toBe(s.bombs * s.jets); expect(hits).toBeGreaterThanOrEqual(all.length * 0.7);
      for (const b of all) expect(b.from).toBeGreaterThan(t.off + 20);
      when(t, t.time, m); expect(Math.hypot(m.x - FIELD.runway.b.x, m.z - FIELD.runway.b.z)).toBeLessThan(FIELD.runway.length); told.push(`${p.name} ${at.toFixed(0)}s/${t.time.toFixed(0)}s g${g.toFixed(1)} ${fast.toFixed(0)}m/s hits ${hits}/${all.length}`);
    }
    console.log(s.id, told.join("; "));
  });
  it("two never have the runway at once", () => {
    const t = STRIKERS.map(s => fly(s.id, route(s, SITES[0]!.x, SITES[0]!.z), strikeWays(s))), had: ReturnType<typeof slotOf>[] = [], waits: number[] = [];
    for (const [i, s] of STRIKERS.entries()) { const w = waitFor(t[i]!, s.jets, had); waits.push(w); expect(w).toBeLessThan(200); had.push(slotOf(t[i]!, -w - 14, s.jets)); } console.log("waits", waits.join(" "));
  });
});
describe("what it's fought over", () => {
  it("made-up places in Iraq, well apart", () => { for (const s of SITES) { expect(iraq(s.x, s.z)).toBe(true); for (const o of SITES) if (o !== s) expect(Math.hypot(s.x - o.x, s.z - o.z)).toBeGreaterThan(3000); } });
  it("five missiles or more at a time, fewer as its sites go, none once they're all gone", () => {
    const h = whole(); expect(waveSize(h)).toBe(8); expect(waveEvery(h)).toBe(125); h.d1 = 0; expect(waveSize(h)).toBe(7); h.l1 = 0; h.l2 = 0; expect(waveSize(h)).toBe(5); expect(firing(h).map(s => s.id)).toEqual(["l3"]); h.l3 = 0; expect(waveSize(h)).toBe(0); h.r1 = h.f1 = 0; expect(waveEvery(h)).toBeGreaterThan(180);
  });
});

describe("a whole war", () => {
  const iraq = (_x: number, z: number) => z < BASE.z - 30000;
  const make = (air: ConstructorParameters<typeof War>[0]["air"] = null) => {
    const scene = new THREE.Group(), cam = new THREE.PerspectiveCamera(60, 1, 0.1, 40000), you = { x: BASE.x, y: BASE.y, z: BASE.z }; cam.position.set(you.x, you.y + 2, you.z); const said: string[] = []; let blasts = 0;
    const world = { scene, mobile: false, arms: { launcher: () => null } as never, flying: () => [], wind: () => ({ windX: 1, windZ: 1 }), push: () => {}, shake: () => {}, flash: () => {}, heightAt: () => BASE.y, blast: () => { blasts++; } }, say = (t: string) => { said.push(t); };
    const bat = new Battery(Array.from({ length: 12 }, () => new PatriotDrill(world, Infinity))), answer = new Retaliation({ ...world, iraq, meet: (p, t, r) => bat.meet(p, t, r), say }), war = new War({ ...world, iraq, answer, say, air, physics: null, fly: flights() }); bat.alarm = () => answer.alarm;
    const run = (s: number, dt = 1 / 6) => { for (let t = 0; t < s; t += dt) { bat.tick(); for (const d of bat.all) d.update(dt, cam, you); answer.update(dt, cam, you); war.update(dt, cam, you); } };
    return { war, answer, bat, said, run, cam, blasts: () => blasts };
  };
  it("they fire back in waves of more than four, and the Patriots stop most of them", () => {
    const { war, answer, run, said } = make(); expect(war.hit(SITES[0]!.x, SITES[0]!.z)).toBe(false); expect(war.declare("iraq")).toBe(true); expect(war.declare("iraq")).toBe(false); run(5); expect(war.waves).toBe(0); expect(war.hit(SITES[0]!.x, SITES[0]!.z)).toBe(true); run(15); expect(war.waves).toBe(1); expect(answer.flying).toBe(8); run(125 + 5);
    console.log(JSON.stringify(war.stats), JSON.stringify(answer.stats)); expect(war.waves).toBe(2); expect(war.stats.missiles).toBe(16); expect(answer.stats.sent).toBe(16); run(95); expect(answer.stats.stopped / (answer.stats.stopped + answer.stats.through)).toBeGreaterThan(0.5); expect(said.some(s => /^Wave 2: 8 missiles/.test(s))).toBe(true); war.peace(); expect(answer.flying).toBe(0); run(40); expect(war.waves).toBe(2);
  }, 90000);
  it("is won when the last launch site's gone; declared again, they stand again", () => {
    const { war, run, said } = make(); war.declare("iraq"); for (const s of SITES.filter(q => q.kind === "launch")) { expect(waveSize(war.hurt)).toBeGreaterThan(4); for (let i = 0; i < s.takes; i++) war.hit(s.x + 40, s.z); } expect(waveSize(war.hurt)).toBe(0); run(6); expect(war.on).toBe(null); expect(war.ended).toBe("won"); expect(said.at(-1)).toMatch(/won/); expect(war.waves).toBe(0); war.declare("iraq"); expect(war.harm(SITES[0]!)).toBe(0);
  });
  it("a strike flies, bombs what it's sent to, and the same goes on for the others; whoever comes late has it too", async () => {
    const a = make(), b = make(), c = make(), post: Record<string, unknown>[] = []; a.war.tell = w => { post.push(JSON.parse(JSON.stringify(w))); }; const s = SITES[0]!; expect(a.war.send("f15", s.x, s.z)).toBe(false); a.war.declare("iraq"); expect(a.war.send("f15", 0, 0)).toBe(false); expect(a.war.send("f15", s.x, s.z)).toBe(true); expect(a.war.free(strikerOf("f15")!)).toBe(1); await expect.poll(() => post.length).toBe(2); for (const w of post) expect(b.war.heardOf(w, "ahmad")).toBe(true); await expect.poll(() => b.war.strikes[0]?.ready).toBe(true); a.run(60); b.run(60);
    expect(JSON.stringify(a.war.now).length).toBeLessThan(1100); c.war.heardOf(JSON.parse(JSON.stringify(a.war.now)), "ahmad"); await expect.poll(() => c.war.strikes[0]?.ready).toBe(true); for (const w of [a, b, c]) { w.run(260); expect(w.war.stats.bombs).toBe(8); expect(w.war.hurt[s.id]).toBe(-0 || 0); expect(w.war.waves).toBeGreaterThan(0); } expect(b.war.waves).toBe(a.war.waves); expect(c.war.waves).toBe(a.war.waves); expect(c.war.id).toBe(a.war.id);
    // (and nonsense from somebody else's is left)
    for (const w of [{ k: "strike", jet: "x", x: 1, z: 1, seed: 1, wait: 0, flight: 0 }, { k: "strike", jet: "f15", x: 0, z: 0, seed: 1, wait: 0, flight: 0 }, { k: "warnow" }, { k: "war", c: "kuwait", id: 5 }]) expect(b.war.heardOf(w, "x")).toBe(true); expect(b.war.strikes.length).toBeLessThanOrEqual(1);
  }, 60000);
});

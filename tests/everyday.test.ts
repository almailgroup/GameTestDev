import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Player } from "../src/engine/player/Player";
import { Everyday } from "../src/game/body/Everyday";
import { Skills } from "../src/game/body/skills";
import { Vitals } from "../src/game/body/vitals";
import { ServiceSave } from "../src/game/services/save";
import { actAssets, Bench, STEP } from "./helpers/bench";
import { seeded } from "./helpers/puppets";

describe("getting better at driving", () => {
  it("comes with clean kilometres, on the road and on sand apart; not at a crawl, sliding about, or just after a crash", () => {
    const s = new Skills(), go = (km: number, speed: number, sand = false, slide = 0, hit = false) => { for (let t = 0; t < km * 1000 / speed; t += 0.5) s.drive(0.5, speed, sand, slide, hit); };
    expect([s.road, s.sand, s.hold(false)]).toEqual([1, 1, 0]);
    go(9, 25); expect([s.road, s.sand]).toEqual([2, 1]);
    go(20, 3); expect(s.road).toBe(2);
    go(20, 25, false, 9); expect(s.road).toBe(2);
    go(20, 25, false, 0, true); expect(s.road).toBe(2);
    go(3, 15, true, 9); expect(s.sand).toBe(2);
    go(300, 30); expect(s.road).toBe(5); expect(s.hold(false)).toBeCloseTo(0.15, 5);
  });
});

describe("the small things of a day", () => {
  let b: Bench;
  beforeAll(async () => { vi.spyOn(Math, "random").mockImplementation(seeded(6)); b = await Bench.make(await actAssets()); }, 120000);
  const at = (p: Player, n: string) => p.character.bone(n)!.getWorldPosition(new THREE.Vector3());
  function day(p: Player, o: { hatch?: boolean; short?: boolean; doors?: { kind: string; x: number; z: number; nx: number; nz: number }[] } = {}) {
    const prompts = new Map<string, { act: () => void; text: { en: string } }>(), paid: number[] = [], v = new Vitals(), said: string[] = [];
    v.s.water = 40;
    const d = new Everyday({
      player: p, vitals: v, life: { hatch: () => (o.hatch ? { x: 0, z: 1 } : null) } as never, save: new ServiceSave(null), toast: t => said.push(t), say: t => t.en, cup: () => {},
      pay: (_w, f) => { if (o.short) return { en: "Not enough", ar: "" }; paid.push(f); return null; }, prompt: (k, q) => { if (q) prompts.set(k, q as never); else prompts.delete(k); }, doors: () => o.doors ?? [],
    });
    const run = (secs: number, move = {}) => { for (let t = 0; t < secs; t += STEP) { d.update(STEP, { free: true, building: null, till: null }); d.step(STEP); b.tick(move); } };
    return { d, v, prompts, paid, said, run };
  }
  it("a karak from the hatch: paid for, carried as he walks, four sips and it's gone; each one does him good", () => {
    const p = b.start(0, 0), o = day(p, { hatch: true });
    o.run(0.5);
    expect(o.prompts.get("cup")?.text.en).toBe("Karak, 0.250 KD");
    o.prompts.get("cup")!.act(); o.run(2.6);
    expect(o.paid).toEqual([250]); expect(p.cupLeft).toBeGreaterThan(2); expect(p.cup).not.toBe(null);
    expect(o.prompts.has("cup")).toBe(false);
    o.run(1.5, { z: 0.6 });
    expect(p.cup, "walking with it").not.toBe(null);
    const hand = at(p, "hand_r"), hips = at(p, "spine_01"); expect(hand.y).toBeGreaterThan(hips.y - 0.1);
    for (let i = 0; i < 80 && p.cupLeft > 0; i++) o.run(1);
    expect(p.cupLeft).toBe(0); expect(o.v.s.water).toBeCloseTo(88, 0);
    o.run(4); expect(p.cup).toBe(null);
  }, 60000);
  it("without the money there's no cup; and a punch and it's gone", () => {
    const p = b.start(0, 0), o = day(p, { hatch: true, short: true });
    o.run(0.5); o.prompts.get("cup")!.act(); o.run(2);
    expect(p.cupLeft).toBe(0); expect(o.said).toEqual(["Not enough"]);
    p.takeCup(); b.hold(1); expect(p.cupLeft).toBeGreaterThan(0); p.attack(); b.hold(0.3); expect(p.cupLeft).toBe(0);
  });
  it("in a mosque's courtyard he walks and nobody's hit; past the doors, as ever", () => {
    const p = b.start(0, 0), ctl = () => ({ moveX: 0, moveY: 1, sprint: true, dash: true, punch: true, aim: 1 }) as never as Parameters<Everyday["hold"]>[0];
    const o = day(p, { doors: [{ kind: "mosque", x: 0, z: -4, nx: 0, nz: 1 }] }); o.run(0.5);
    const c = ctl(); o.d.hold(c); expect(o.d.mosque).toBe(true); expect([c.sprint, c.dash, c.punch, c.aim]).toEqual([false, false, false, 0]); expect(c.moveY).toBeCloseTo(0.7, 3);
    const q = day(p, { doors: [{ kind: "mosque", x: 0, z: -4, nx: 0, nz: -1 }] }); q.run(0.5); const e = ctl(); q.d.hold(e); expect(e.sprint).toBe(true);
  });
  it("in the rain he hunches, his head down; the dust's brushed off his left shoulder with the right hand", () => {
    const p = b.start(0, 0); b.hold(1); const tall = at(p, "Head").y;
    p.manners.huddle = 1; b.hold(2);
    expect(at(p, "Head").y).toBeLessThan(tall - 0.02); expect(at(p, "Head").z).toBeGreaterThan(at(p, "pelvis").z + 0.06);
    p.manners.huddle = 0; b.hold(3); expect(at(p, "Head").y).toBeCloseTo(tall, 1);
    p.manners.start("brush", 2.1); b.hold(0.8);
    expect(at(p, "hand_r").distanceTo(at(p, "upperarm_l"))).toBeLessThan(0.24);
  });
});

import * as THREE from "three";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Player } from "../src/engine/player/Player";
import { besideDoor, KIND_LIST, THINGS, Things, type ThingKind, type ThingsNow } from "../src/game/body/Things";
import { ServiceSave } from "../src/game/services/save";
import { actAssets, Bench, STEP } from "./helpers/bench";
import { seeded } from "./helpers/puppets";

describe("what a shop has by its door", () => {
  it("is always the same for a door, and goes with the shop; a house has nothing", () => {
    const kinds = new Set<string>();
    for (let i = 0; i < 200; i++) { const a = besideDoor(`3_4_${i}`, "commercial", "baqala"); expect(besideDoor(`3_4_${i}`, "commercial", "baqala")).toBe(a); kinds.add(String(a)); expect(besideDoor(`3_4_${i}`, "villa", null)).toBe(null); expect(["tyre", null]).toContain(besideDoor(`3_4_${i}`, "workshop", null)); }
    expect([...kinds].sort()).toEqual(["crate", "null", "water"]);
  });
});

describe("carrying", () => {
  let b: Bench;
  const made: Things[] = [];
  // (one world for them all: nothing's left lying about for the next)
  afterEach(() => { for (const t of made.splice(0)) t.clear(); });
  beforeAll(async () => { vi.spyOn(Math, "random").mockImplementation(seeded(6)); b = await Bench.make(await actAssets()); }, 120000);
  const at = (p: Player, n: string) => p.character.bone(n)!.getWorldPosition(new THREE.Vector3());
  function by(p: Player, o: { car?: boolean; doors?: boolean } = {}) {
    let shelf: { x: number; z: number; shop: string } | null = null;
    const prompts = new Map<string, { act: () => void; text: { en: string } }>(), log: string[] = [], paid: number[] = [], now: ThingsNow = { free: true, building: null, till: null };
    const t = new Things({
      scene: new THREE.Scene(), world: b.world, player: p, save: new ServiceSave(null), toast: s => log.push(s), say: s => s.en, prompt: (k, q) => { if (q) prompts.set(k, q as never); else prompts.delete(k); },
      doors: () => [], shelf: () => shelf, bite: () => log.push("bite"), pay: (_w, f) => { paid.push(f); return null; }, theft: () => log.push("theft"), fill: () => false,
      car: () => (o.car ? { id: 1, x: 0, y: 0, z: 6, yaw: 0, speed: 0, length: 4.6, driven: false } : null),
    });
    made.push(t);
    const ctl = () => ({ moveX: 0, moveY: 0, sprint: false, dash: false, jump: false, punch: false, crouch: false, aim: 0 }) as never as Parameters<Things["hold"]>[0];
    const run = (secs: number, move: { x?: number; z?: number } = {}, back = false, punch = false) => {
      for (let s = 0; s < secs; s += STEP) { const c = ctl(); c.moveX = move.x ?? 0; c.moveY = move.z ?? 0; c.punch = punch && s === 0; t.hold(c, back && s === 0); b.tick({ x: c.moveX, z: c.moveY }); t.draw(); t.update(STEP, STEP, now); }
    };
    return { t, prompts, log, paid, now, run, by: (at: typeof shelf) => { shelf = at; } };
  }
  it("each of them: down to it, up with it between his two hands, walked along with, and put down on the ground again", () => {
    for (const kind of KIND_LIST.filter(k => k !== "basket")) {
      const p = b.start(0, 0), o = by(p), th = o.t.put(kind, 0, 0.2, 0.55, 0);
      o.run(1);
      expect(o.prompts.get("thing")?.text.en, kind).toContain("Pick up");
      o.prompts.get("thing")!.act();
      const was = th.mesh.position.clone(); let leap = 0;
      for (let i = 0; i < 90; i++) { o.run(STEP); leap = Math.max(leap, th.mesh.position.distanceTo(was)); was.copy(th.mesh.position); }
      expect(leap, `${kind}: the furthest it's gone in a frame`).toBeLessThan(0.28);
      expect(o.t.carrying).toBe(kind);
      o.run(1.2);
      const l = at(p, "hand_l"), r = at(p, "hand_r"), k = THINGS[kind];
      expect(l.distanceTo(r), kind).toBeGreaterThan(k.w * 0.85); expect(l.distanceTo(r), kind).toBeLessThan(k.w + 0.2);
      expect(th.mesh.position.y, kind).toBeGreaterThan(0.85); expect(th.mesh.position.y, kind).toBeLessThan(1.3);
      expect(th.mesh.position.z - at(p, "spine_01").z, kind).toBeGreaterThan(k.d / 2);
      const z = p.character.root.position.z; o.run(2, { z: 0.7 });
      expect(p.character.root.position.z).toBeGreaterThan(z + 0.6); expect(p.crouched).toBe(false);
      o.run(0.1, {}, true); o.run(2);
      expect(o.t.carrying).toBe(null); expect(th.mesh.position.y, kind).toBeCloseTo(k.h / 2, 1); expect(p.manners.doing).not.toBe("carry"); o.t.clear();
    }
  }, 60000);
  it("a light one's thrown further than a heavy one", () => {
    const far = (kind: ThingKind) => { made.at(-1)?.clear(); const p = b.start(0, 0), o = by(p), th = o.t.put(kind, 0, 0.2, 0.55, 0); o.run(0.8); o.prompts.get("thing")!.act(); o.run(1.6); o.run(0.05, {}, false, true); expect(o.t.carrying).toBe(null); o.run(2.5); return th.mesh.position.z - p.character.root.position.z; };
    const box = far("box"), tyre = far("tyre");
    expect(box).toBeGreaterThan(tyre + 0.4); expect(tyre).toBeGreaterThan(0.6);
  }, 60000);
  it("the shop's water's paid for at the till, or he's seen off with it", () => {
    for (const pay of [true, false]) {
      made.at(-1)?.clear();
      const p = b.start(0, 0), o = by(p); o.t.put("water", 0, 0.2, 0.55, 0); o.run(0.8); expect(o.prompts.get("thing")!.text.en).toBe("Pick up the water, 0.900 KD"); o.prompts.get("thing")!.act(); o.run(1.6);
      if (pay) { o.now.till = { x: 0, z: 0, shop: "baqala" }; o.run(0.5); o.prompts.get("pay")!.act(); expect(o.paid).toEqual([900]); o.now.till = null; }
      p.respawn(new THREE.Vector3(0, 0.02, 14), 0); p.manners.start("carry", 2); o.run(0.8);
      expect(o.log).toEqual(pay ? ["Paid"] : ["Hey! That isn't paid for!", "theft"]);
    }
  }, 60000);
  it("into the back of his car, and out again; knocked down, it's dropped", () => {
    const p = b.start(0, 0), o = by(p, { car: true }); o.t.put("box", 0, 0.2, 0.55, 0); o.run(0.8); o.prompts.get("thing")!.act(); o.run(1.6);
    p.respawn(new THREE.Vector3(0, 0.02, 3), 0); o.run(0.8);
    o.prompts.get("boot")!.act(); expect(o.t.inBoot).toBe(1); expect(o.t.carrying).toBe(null); expect(o.t.all.length).toBe(0);
    o.run(0.8); expect(o.prompts.get("boot")!.text.en).toBe("Take out the box"); o.prompts.get("boot")!.act(); o.run(0.8);
    expect(o.t.carrying).toBe("box"); expect(o.t.inBoot).toBe(0);
    o.now.free = false; o.run(0.2); expect(o.t.carrying).toBe(null);
  }, 60000);
  it("round the co-op with a basket: off the shelves, paid at the till, and out with the bags; an empty one stays in the shop", () => {
    const p = b.start(0, 0), o = by(p); o.now.building = "coop"; o.by({ x: 0.4, z: 0.6, shop: "coop" }); o.run(0.8);
    expect(o.prompts.get("thing")!.text.en).toBe("Take a basket"); o.prompts.get("thing")!.act(); o.run(0.8);
    expect(o.t.carrying).toBe("basket"); expect(o.prompts.get("thing")!.text.en).toMatch(/^Add [a-z]+, \d\.\d{3} KD$/); expect(o.t.owing).toBe(false);
    for (let i = 0; i < 12 && o.prompts.get("thing")!.text.en.startsWith("Add"); i++) { o.prompts.get("thing")!.act(); o.run(0.4); }
    expect(o.t.all[0]!.goods).toBe(8); expect(o.t.owing).toBe(true);
    o.by(null); o.now.till = { x: 0, z: 0, shop: "coop" }; o.run(0.5); o.prompts.get("pay")!.act(); o.run(0.8);
    expect(o.paid[0]).toBeGreaterThan(1900); expect(o.t.carrying).toBe("bags"); expect(o.t.owing).toBe(false); expect(o.log).toEqual(["Paid", "bite"]);
    o.now.building = null; o.now.till = null; o.run(0.6); expect(o.t.carrying).toBe("bags"); o.t.clear();
    p.manners.drop(); const q = by(p); q.now.building = "coop"; q.by({ x: 0.4, z: 0.6, shop: "coop" }); q.run(1.2); q.prompts.get("thing")!.act(); q.run(0.6); q.now.building = null; q.run(0.6); expect(q.t.carrying).toBe(null); expect(q.log).toEqual([]);
  }, 60000);
});

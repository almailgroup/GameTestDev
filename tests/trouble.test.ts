import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { Trouble } from "../src/game/body/Trouble";
import { Vitals } from "../src/game/body/vitals";
import type { Extra } from "../src/game/services/live/extras";
import { Crowd, type Walker } from "../src/playground/crowd/Crowd";
import { FootMap } from "../src/playground/crowd/footmap";
import { actAssets, Bench, STEP } from "./helpers/bench";
import { playerAssets } from "./helpers/character";
import { seeded } from "./helpers/puppets";

/** The player among people, with real bodies and real blows: what lands, who rings, who comes, and how it ends. */
const el = (): unknown => {
  const e = { style: { setProperty: () => {} }, classList: { toggle: () => {}, add: () => {}, remove: () => {} }, append: () => {}, remove: () => {}, hidden: false, innerHTML: "", className: "", clientWidth: 1200, clientHeight: 700 };
  return e;
};
let b: Bench;
beforeAll(async () => {
  vi.spyOn(Math, "random").mockImplementation(seeded(5));
  vi.stubGlobal("document", { createElement: el });
  b = await Bench.make(await actAssets());
}, 120000);

/** the last street's people: their bodies would stand in the next one's way */
let last: Crowd | null = null;
async function street(n: number) {
  for (const w of last?.people ?? []) { const q = w as unknown as { body?: Parameters<Bench["world"]["remove"]>[0] | null }; if (q.body) b.world.remove(q.body); }
  const player = b.start(0, 0), up = new THREE.Vector3(0, 1, 0), camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500);
  const crowd = new Crowd(new THREE.Scene(), await playerAssets(), b.world);
  crowd.ground = () => ({ y: 0, normal: up }) as never;
  crowd.zone = { x0: -100, x1: 100, z0: -100, z1: 100 };
  crowd.fill(n, 3); last = crowd;
  crowd.people.forEach((w, i) => {
    crowd.place(w, i ? 5 + i * 1.5 : 0, i ? 4 : 0.85, Math.PI);
    w.until = 1e9; w.party = undefined; w.temper = 0.9;
    w.persona = { ...w.persona, onFight: "watch" };
  });
  const keys = new Set<string>(), taps = new Set<string>();
  const input = { keyHeld: (k: string) => keys.has(k), tapped: (k: string) => taps.has(k), padHeld: () => false, padTapped: () => false, punchHeld: false, rumble: () => {}, lastDevice: "keyboard", pushes: false };
  const said: string[] = [], fines: number[] = [], sent: { x: number; z: number; state: string }[] = [], officers: { x: number; z: number; gone: boolean }[] = [];
  const vitals = new Vitals();
  let wall = false, gap = 0, car: { x: number; z: number; speed: number } | null = null;
  const t = new Trouble({
    stage: el() as HTMLElement, input: input as never, player, crowd, camera, follow: { shake: () => {} } as never, vitals, foot: null as unknown as FootMap,
    say: x => x.en, toast: x => said.push(x), speak: x => said.push(x.en),
    cast: () => (wall ? 0.5 : null),
    patrol: () => { const r = { x: 12, z: 0, state: "there", car: null, tick: () => {}, end: () => { r.state = "over"; } }; sent.push(r); return r as never; },
    officer: at => {
      const o = { x: at.x, z: at.z, gone: false }, w = { c: { root: { position: new THREE.Vector3(at.x, 0, at.z) } }, keen: 0 };
      officers.push(o);
      // (he comes at a run: 4 m/s)
      const e = { w, get x() { return o.x; }, get z() { return o.z; }, get here() { return !o.gone; }, busy: false, stand: () => {}, give: () => {}, leave: () => { o.gone = true; }, walk: (to: { x: number; z: number }) => { if (Math.hypot(o.x - player.character.root.position.x, o.z - player.character.root.position.z) < gap) return false; const d = Math.hypot(to.x - o.x, to.z - o.z) || 1, k = Math.min(1, 2.4 / d); o.x += (to.x - o.x) * k; o.z += (to.z - o.z) * k; w.c.root.position.set(o.x, 0, o.z); return true; } };
      return e as unknown as Extra;
    },
    composure: () => 1, fine: f => fines.push(f), later: (x, then) => { said.push(x.en); then(); }, indoors: () => false, car: () => car,
  });
  const step = (secs: number, each?: () => void) => {
    for (let s = 0; s < secs; s += STEP) {
      each?.();
      t.controls(STEP, !player.active && player.gettingUp <= 0, true, { x: 0, z: 0 }, false);
      taps.clear();
      b.tick();
      camera.position.set(0, 1.7, -4); camera.lookAt(0, 1.2, 3); camera.updateMatrixWorld(true);
      crowd.update(STEP, camera);
      t.update(STEP, STEP);
    }
  };
  step(0.6);
  return { player, crowd, t, step, keys, taps, vitals, said, fines, sent, officers, hide: (v: boolean) => { wall = v; }, drive: (c: typeof car) => { car = c; }, block: (m: number) => { gap = m; }, first: crowd.people[0]! as Walker };
}

describe("trouble in the street", () => {
  it("a punch lands on whoever's in front, and they feel it", async () => {
    const s = await street(1);
    s.player.attack();
    s.step(0.8);
    expect(s.first.balance > 0 || !!s.first.active || s.first.fleeing || s.first.mode === "fight").toBe(true);
    // (nobody else about: nobody rings)
    expect(s.t.law.calls.size).toBe(0);
  }, 60000);

  it("lands from as far as he steps in, however few frames there are (a tenth of a second each)", async () => {
    let hit = 0;
    for (const gap of [0.55, 0.95, 1.5]) {
      const s = await street(1), p = s.player;
      s.crowd.place(s.first, 0, gap, Math.PI); s.first.until = 1e9; s.first.temper = 0.9;
      p.attack();
      for (let f = 0; f < 12; f++) {
        p.control({ x: 0, z: 0, mode: "walk", jump: false });
        for (let i = 0; i < 6; i++) { p.fixedStep(STEP); b.world.step(STEP); }
        p.frame(0.1, 1, b.ground);
        s.crowd.update(0.1, new THREE.PerspectiveCamera());
        if (s.first.balance > 0 || s.first.active || s.first.fleeing || s.first.mode === "fight") { hit++; break; }
      }
    }
    expect(hit).toBe(3);
  }, 60000);

  it("a heavy one, on somebody who's had about enough: down against the wall behind them; in the open, no", async () => {
    for (const wall of [true, false]) {
      const s = await street(1);
      s.hide(wall); s.first.balance = 0.5;
      const was = s.first.c.root.position.z, fist = s.first.c.bone("spine_03")!.getWorldPosition(new THREE.Vector3()); fist.z -= 0.12;
      s.player.onPunch!(fist, new THREE.Vector3(0, 0, 1), 95, fist.clone().setZ(fist.z - 0.25));
      expect(s.first.active !== null && s.first.active !== undefined || !wall).toBe(true);
      let low = 9;
      s.step(2.6, () => { const r = s.first.active?.ragdoll; if (r) low = Math.min(low, r.where("chest", new THREE.Vector3()).y); });
      if (wall) { expect(s.said).toContain("Up against it"); expect(s.first.c.root.position.z - was).toBeGreaterThan(0.5); expect(low).toBeLessThan(0.6); }
      else expect(s.said).not.toContain("Up against it");
    }
  }, 60000);

  it("a push sends them back a step or two", async () => {
    const s = await street(1), z = s.first.c.root.position.z;
    s.taps.add("KeyL");
    s.step(1.6);
    expect(s.first.c.root.position.z - z).toBeGreaterThan(0.25);
  }, 60000);

  it("somebody who saw it rings, a patrol comes, and hands up ends it with a fine", async () => {
    const s = await street(3);
    s.t.did("punch"); s.t.did("down");
    expect(s.t.law.calls.size).toBeGreaterThan(0);
    s.step(7.4);
    expect(s.sent.length).toBe(1);
    expect(s.t.law.canYield).toBe(true);
    for (let i = 0; i < 20 && !s.t.surrenders; i++) s.step(0.2);
    expect(s.t.surrenders).toBe(true);
    s.keys.add("KeyZ");
    s.step(1.2);
    expect(s.t.yielded).toBe(true);
    s.keys.clear();
    // (both hands up by the head)
    s.step(0.9);
    const H = new THREE.Vector3(), hands = ["l", "r"].map(k => s.player.character.bone(`hand_${k}`)!.getWorldPosition(H).y);
    if (s.t.yielded) for (const y of hands) expect(y).toBeGreaterThan(1.4);
    s.step(6);
    expect(s.fines).toEqual([expect.any(Number)]);
    expect(s.fines[0]).toBeLessThanOrEqual(50_000);
    expect(s.t.law.stars).toBe(0);
    expect(s.t.yielded).toBe(false);
  }, 60000);

  it("an officer who can't get by a car in the way deals with raised hands from where they are; somebody who hasn't raised them isn't fined from there", async () => {
    for (const up of [true, false]) {
      const s = await street(3); s.block(6);
      s.t.did("punch"); s.t.did("down"); s.step(7.4);
      for (let i = 0; i < 20 && !s.t.surrenders; i++) s.step(0.2);
      if (up) s.keys.add("KeyZ");
      s.step(1.2); s.keys.clear(); s.step(9);
      expect(s.officers[0]!.x).toBeGreaterThan(2);
      expect(s.fines.length).toBe(up ? 1 : 0); expect(s.t.yielded).toBe(false);
    }
  }, 90000);

  it("out of the caller's sight in time, nobody comes", async () => {
    const s = await street(3);
    // (whoever's an arm's length off sees him whatever's about: that one's the one he did it to)
    s.t.did("theft", s.first);
    s.step(2);
    s.hide(true);
    s.step(3);
    expect(s.t.law.calls.size).toBe(0);
    s.step(6);
    expect(s.sent.length).toBe(0);
  }, 60000);

  it("beaten down to nothing, he comes round, charged for the ambulance; he never dies", async () => {
    const s = await street(1);
    s.vitals.hurt(200);
    s.step(0.1);
    expect(s.vitals.s.health).toBeGreaterThan(40);
    expect(s.fines).toEqual([5000]);
  }, 60000);
});

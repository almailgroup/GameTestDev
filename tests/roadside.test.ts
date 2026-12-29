import { describe, expect, it } from "vitest";
import { AID, Roadside, type Woe } from "../src/game/body/Roadside";
import type { Extra } from "../src/game/services/live/extras";

/** `r`: what the dice say each time */
function road(dice: number[]) {
  const log: string[] = [], prompts = new Map<string, { act: () => void; text: { en: string } }>(), cars = new Map<number, { x: number; z: number; yaw: number; length: number; width: number; driven: boolean }>();
  let i = 0, water = 1, id = 5, crouched = false, mine: { x: number; z: number; driven: boolean } | null = null, busy = false;
  const earned: number[] = [], lit = new Map<number, boolean>(), man = { x: 0, z: 0, gone: false };
  const r = new Roadside({
    player: { get crouched() { return crouched; }, toggleCrouch: () => { crouched = !crouched; }, manners: { get busy() { return busy; }, start: () => {} } } as never,
    toast: t => log.push(t), speak: t => log.push(t.en), prompt: (k, p) => { if (p) prompts.set(k, p as never); else prompts.delete(k); },
    street: at => ({ x: at.x, z: at.z, yaw: 0, off: 0 }), put: at => { cars.set(++id, { ...at, length: 4.8, width: 1.9, driven: false }); return id; }, car: k => cars.get(k) ?? null,
    hazards: (k, on) => lit.set(k, on), take: k => cars.delete(k),
    person: at => { Object.assign(man, at, { gone: false }); return { get x() { return man.x; }, get z() { return man.z; }, get here() { return !man.gone; }, busy: false, stand: () => {}, give: () => {}, leave: () => { man.gone = true; } } as unknown as Extra; },
    walk: (_e, to) => Object.assign(man, to), mine: () => mine, water: () => water-- > 0, earn: f => earned.push(f), thanks: () => log.push("thanks"), random: () => dice[i++ % dice.length]!,
  });
  const run = (secs: number, x: number, z: number, o: { free?: boolean; hot?: boolean } = {}) => { for (let t = 0; t < secs; t += 0.1) r.update(0.1, { x, z, free: o.free ?? true, hot: o.hot ?? true, quiet: true }); };
  return { r, run, log, prompts, cars, earned, lit, man, near: (m: typeof mine) => { mine = m; }, dry: () => { water = 0; }, down: () => crouched };
}
/** dice that bring this trouble: when, which way, how far, which */
const FOR: Record<Woe, number[]> = { thirst: [0, 0, 0, 0.1, 0.5], battery: [0, 0, 0, 0.5, 0.5], tyre: [0, 0, 0, 0.7, 0.5], push: [0, 0, 0, 0.9, 0.5] };

describe("somebody stopped at the side of the road", () => {
  it("comes well off, hazard lights on, asks as you walk up, and thanks you for the help: each kind of it", () => {
    for (const woe of ["thirst", "battery", "tyre"] as const) {
      const s = road(FOR[woe]);
      s.run(70, 0, 0);
      const n = s.r.now!; expect(n.woe).toBe(woe); expect(Math.hypot(n.at.x, n.at.z)).toBeGreaterThan(85); expect(s.lit.get(n.id)).toBe(true);
      expect(s.prompts.has("help")).toBe(false);
      s.run(1, s.man.x + 1.4, s.man.z);
      expect(s.log).toEqual([AID[woe].ask.en]); expect(s.prompts.get("help")!.text.en).toBe(AID[woe].act.en);
      if (woe === "battery") { s.prompts.get("help")!.act(); expect(s.r.helping).toBe(false); expect(s.log.at(-1)).toContain("close"); s.near({ x: n.at.x + 3, z: n.at.z + 5, driven: false }); }
      s.prompts.get("help")!.act(); expect(s.r.helping).toBe(true);
      s.run(1, s.man.x + 1, s.man.z); expect(s.down()).toBe(woe === "tyre");
      s.run(AID[woe].secs, s.man.x + 1, s.man.z);
      expect(n.state).toBe("done"); expect(s.down()).toBe(false);
      expect(s.earned.length).toBe(1); expect(s.earned[0]).toBeGreaterThanOrEqual(AID[woe].fils[0]); expect(s.earned[0]).toBeLessThanOrEqual(AID[woe].fils[1]);
      expect(s.log).toContain(AID[woe].bye.en); expect(s.log).toContain("thanks");
      s.run(1, 0, 900); expect(s.r.now).toBe(null); expect(s.cars.size).toBe(0); expect(s.man.gone).toBe(true);
    }
  });
  it("a car that won't start: pushed along a bit, and they're grateful", () => {
    const s = road(FOR.push); s.run(70, 0, 0); const n = s.r.now!; expect(n.woe).toBe("push");
    s.run(1, s.man.x + 1.4, s.man.z); s.prompts.get("help")!.act(); expect(s.r.helping).toBe(false); expect(s.log.at(-1)).toContain("push");
    s.r.pushed(n.id + 1, 50); s.r.pushed(n.id, 5); expect(n.state).toBe("waiting"); s.r.pushed(n.id, 5); expect(n.state).toBe("done"); expect(s.earned.length).toBe(1); expect(s.log).toContain("thanks"); expect(s.lit.get(n.id)).toBe(false);
  });
  it("with no water there's none to give; walking off in the middle, they're still waiting", () => {
    const s = road(FOR.thirst); s.dry(); s.run(70, 0, 0); s.run(1, s.man.x + 1, s.man.z); s.prompts.get("help")!.act(); expect(s.r.helping).toBe(false); expect(s.log.at(-1)).toBe("You've no water on you");
    const t = road(FOR.tyre); t.run(70, 0, 0); t.run(1, t.man.x + 1, t.man.z); t.prompts.get("help")!.act(); t.run(2, t.man.x + 1, t.man.z); t.run(0.2, t.man.x + 12, t.man.z); expect(t.r.now!.state).toBe("waiting"); expect(t.down()).toBe(false); expect(t.earned).toEqual([]);
  });
  it("whoever it was is wanted elsewhere: before you've met there's somebody by the car all the same", () => {
    const s = road(FOR.battery); s.run(70, 0, 0); const n = s.r.now!; s.run(1, n.at.x + 25, n.at.z);
    s.man.gone = true; s.run(1, n.at.x + 25, n.at.z); expect(s.man.gone).toBe(false); expect(n.e!.here).toBe(true);
  });
  it("nobody's thirsty in the cold", () => { const s = road(FOR.thirst); s.run(70, 0, 0, { hot: false }); expect(s.r.now!.woe).not.toBe("thirst"); });
});

import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { fromSeed } from "../src/engine/character/params";
import { personaOf } from "../src/engine/character/persona";
import { GAIT_STYLES, gaitOf, PLAIN_GAIT, STYLES, styleOf, type Gait } from "../src/engine/character/gait";
import { playerAssets } from "./helpers/character";
import { abreast, measure } from "./helpers/gaits";
import { seeded } from "./helpers/puppets";

/** Everybody's own way of walking and running: the numbers differ, they show in the bones, and no style moves a foot that's down. */
beforeEach(() => { vi.spyOn(Math, "random").mockImplementation(seeded(9)); });
afterEach(() => { vi.restoreAllMocks(); });

const crowd = Array.from({ length: 300 }, (_, i) => { const s = Math.imul(i + 1, 0x9e3779b1) >>> 0, b = fromSeed(s); return gaitOf(personaOf(s), { height: b.height, weight: b.weight, woman: b.sex === "female", robe: i % 3 === 0 }); });
const distinct = (f: (g: Gait) => number, by: number) => new Set(crowd.map(g => Math.round(f(g) / by))).size;
const spread = (f: (g: Gait) => number) => { const a = crowd.map(f).sort((x, y) => x - y); return a[285]! - a[15]!; };

describe("everybody's own gait", () => {
  it("is the same person every time, and hardly ever anybody else", () => {
    const p = personaOf(4711);
    expect(gaitOf(p, { height: 170 })).toEqual(gaitOf(p, { height: 170 }));
    const key = (g: Gait) => [g.step.toFixed(2), g.bounce.toFixed(1), g.swing[0].toFixed(1), g.lean.toFixed(2), g.toeOut.toFixed(2), g.walk.toFixed(1)].join();
    expect(new Set(crowd.map(key)).size).toBeGreaterThan(290);
  });

  it("differs in step, pace, bounce, arms, lean, feet and shoulders by as much as people do", () => {
    // (steps a fifth longer or shorter for the same pace, paces from a stroll to a march)
    expect(spread(g => g.step)).toBeGreaterThan(0.25);
    expect(spread(g => g.runStep)).toBeGreaterThan(0.15);
    expect(spread(g => g.walk)).toBeGreaterThan(0.7);
    expect(spread(g => g.run)).toBeGreaterThan(1.2);
    expect(spread(g => g.bounce)).toBeGreaterThan(0.8);
    expect(spread(g => g.swing[0])).toBeGreaterThan(0.8);
    expect(spread(g => g.lean)).toBeGreaterThan(0.12);
    expect(spread(g => g.toeOut)).toBeGreaterThan(0.2);
    expect(spread(g => g.shoulders)).toBeGreaterThan(0.08);
    expect(distinct(g => g.step, 0.02)).toBeGreaterThan(15);
    expect(distinct(g => g.phase, 0.05)).toBeGreaterThan(18);
    // and every way of walking is about; a limp now and then, no more
    expect(new Set(crowd.map(g => g.style)).size).toBeGreaterThanOrEqual(8);
    const limps = crowd.filter(g => g.limp > 0).length;
    expect(limps).toBeGreaterThan(5);
    expect(limps).toBeLessThan(50);
  });

  it("goes by who they are and what they're in", () => {
    const p = personaOf(12), old = { ...p, age: 0.95 }, young = { ...p, age: 0.1, kind: "proud" as const };
    expect(styleOf(old)).toBe("elder");
    const a = gaitOf(old), b = gaitOf(young);
    expect(a.step).toBeLessThan(b.step - 0.15);
    // (the years take a quarter off anybody's pace, whatever their temper: 0.3 m/s off somebody of no great hurry
    // either way; less off this one, who's slow at any age, and nobody's slower than 0.7)
    expect(a.walk).toBeLessThan(b.walk - 0.12);
    const mid = { ...p, hurry: 0.5, energy: 0.5, heavy: 0.5, careful: 0.5 };
    expect(gaitOf({ ...mid, age: 0.95 }).walk).toBeLessThan(gaitOf({ ...mid, age: 0.1, kind: "proud" }).walk - 0.3);
    expect(gaitOf(young, { robe: true }).step).toBeLessThan(b.step);
    expect(gaitOf(young, { shoes: "heels" }).step).toBeLessThan(b.step - 0.08);
    // (running for it, faster than out for a run: the one flat out, the other the pace they keep up)
    expect(gaitOf(young, { doing: "late" }).run).toBeGreaterThan(gaitOf(young, { doing: "jog" }).jog);
    expect(gaitOf(young, { doing: "late" }).runSwing).toBeGreaterThan(gaitOf(young, { doing: "jog" }).runSwing);
  });

  it("shows in the bones, and the feet stay where they're put", async () => {
    const assets = await playerAssets(), names = GAIT_STYLES.filter(n => n in STYLES) as (keyof typeof STYLES)[];
    const full = (n: keyof typeof STYLES): Gait => ({ ...PLAIN_GAIT, ...STYLES[n], style: n }), limp: Gait = { ...PLAIN_GAIT, limp: 0.9, limpSide: 1 };
    const walks = names.filter(n => n !== "jogger" && n !== "late"), who = [...walks.map(full), PLAIN_GAIT, limp];
    const seen = measure(assets, who.map(gait => ({ gait, v: gait.walk })), 4), of = (n: string) => seen[walks.indexOf(n as never)]!;
    seen.forEach((s, i) => {
      // at the pace asked, planted (cm/s over the ground, on average, the foot that stands)
      expect(Math.abs(s.v - who[i]!.walk), who[i]!.style).toBeLessThan(0.06);
      expect(s.slide * 100, who[i]!.style).toBeLessThan(4);
    });
    // (no foot swung through the other's ankle: the plain walk's pass 6.6 cm apart. Stepping low, a foot hanging toe
    // down was laid flat sideways: the shuffler's passed at nothing, the old man's at 7 where he's set 5 wider)
    seen.forEach((s, i) => expect(s.pass * 100, who[i]!.style).toBeGreaterThan(4.3));
    expect(of("shuffle").pass * 100).toBeGreaterThan(6);
    expect(of("elder").pass * 100).toBeGreaterThan(10);
    expect(of("elder").stride).toBeLessThan(of("confident").stride * 0.6);
    expect(of("brisk").cadence).toBeGreaterThan(of("stroll").cadence * 1.3);
    expect(of("shuffle").lift).toBeLessThan(of("confident").lift * 0.65);
    expect(of("shuffle").swing).toBeLessThan(of("confident").swing * 0.45);
    expect(of("springy").bounce).toBeGreaterThan(of("shuffle").bounce * 2);
    expect(of("stroll").toe - of("shy").toe).toBeGreaterThan(0.17);
    expect(of("shuffle").lean - of("confident").lean).toBeGreaterThan(0.12);
    const runs = (["jogger", "late", "elder"] as const).map(full), r = measure(assets, runs.map(gait => ({ gait, v: gait.run })), 3);
    r.forEach((s, i) => expect(s.slide * 100, runs[i]!.style).toBeLessThan(40));
    expect(r[1]!.stride).toBeGreaterThan(r[0]!.stride * 1.3);
    expect(r[1]!.swing).toBeGreaterThan(r[0]!.swing * 1.2);
    expect(r[0]!.elbow).toBeGreaterThan(r[1]!.elbow + 0.15);
  }, 120000);

  it("never has two people side by side in step", async () => {
    const assets = await playerAssets(), { crowd: c, step } = abreast(assets, Array.from({ length: 8 }, () => ({ gait: PLAIN_GAIT, v: 1.3 })));
    for (let i = 1; i < 8; i += 2) c.people[i]!.beside = c.people[i - 1];
    for (let i = 0; i < 60 * 10; i++) step(1 / 60);
    // (where in the stride each is: from which foot's ahead, over a few seconds)
    const fore = c.people.map(() => [] as number[]);
    for (let i = 0; i < 60 * 4; i++) step(1 / 60, () => c.people.forEach((w, k) => fore[k]!.push(w.c.bone("foot_l")!.matrixWorld.elements[14]! - w.c.bone("foot_r")!.matrixWorld.elements[14]!)));
    for (let i = 1; i < 8; i += 2) {
      const a = fore[i - 1]!, b = fore[i]!, n = Math.sqrt(a.reduce((s, x) => s + x * x, 0) * b.reduce((s, x) => s + x * x, 0));
      expect(a.reduce((s, x, k) => s + x * b[k]!, 0) / n, `pair ${i}`).toBeLessThan(0.8);
    }
  }, 120000);
});

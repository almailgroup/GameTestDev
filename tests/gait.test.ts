import { describe, expect, it } from "vitest";
import { habitFor } from "../src/engine/animation/Bearing";
import { alike, GAIT_STYLES, gaitOf, OLD, RUN_STYLES, type Gait } from "../src/engine/character/gait";
import { rng } from "../src/engine/character/params";
import { personaOf } from "../src/engine/character/persona";
import { mannerOf, ROLES, WAITS } from "../src/playground/crowd/manner";

/** How people walk, run and go about, from who they are: everyone their own, and each of them all of a piece. */
const N = 4000, who = Array.from({ length: N }, (_, i) => personaOf(i * 7919 + 13)), gaits = who.map(p => gaitOf(p));
const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / Math.max(1, v.length);
const at = (v: number[], k: number) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(k * v.length))]!;
const share = <T,>(v: T[], f: (x: T) => boolean) => v.filter(f).length / v.length;

describe("how somebody walks and runs", () => {
  it("is the same from the same person, and keeps every number where it's said to be", () => {
    expect(gaitOf(personaOf(99))).toEqual(gaitOf(personaOf(99)));
    const within: [keyof Gait, number, number][] = [
      ["pace", 0.7, 1.82], ["stride", 0.76, 1.18], ["bounce", 0.65, 1.35], ["sway", 0.005, 0.055], ["lean", -0.1, 0.24], ["head", -0.11, 0.2], ["shoulders", -0.05, 0.12],
      ["armSwing", 0.45, 1.45], ["uneven", -0.28, 0.28], ["armsOut", -0.05, 0.12], ["breath", 0.2, 0.31], ["runPace", 2.1, 4.6], ["runStride", 0.85, 1.12], ["runLean", 0.02, 0.14],
      ["jogPace", 2.3, 3.6], ["runSwing", 0.55, 1.45], ["runArms", -0.32, 0.38], ["runWide", -0.05, 0.16], ["runFist", 0.08, 0.62],
    ];
    for (const g of gaits) {
      for (const [k, a, b] of within) { expect(g[k] as number, k).toBeGreaterThanOrEqual(a - 1e-9); expect(g[k] as number, k).toBeLessThanOrEqual(b + 1e-9); }
      expect(g.cadence * g.stride).toBeCloseTo(1, 9);
    }
  });

  it("spreads the pace for real: elders slow, the hurried fast, twice as fast from one end of a street to the other", () => {
    const pace = gaits.map(g => g.pace);
    expect(at(pace, 0.05)).toBeLessThan(0.85);
    expect(at(pace, 0.95)).toBeGreaterThan(1.6);
    expect(at(pace, 0.95) / at(pace, 0.05)).toBeGreaterThan(1.95);
    const old = gaits.filter((_, i) => who[i]!.age >= OLD), late = gaits.filter((_, i) => who[i]!.kind === "hurried");
    expect(mean(old.map(g => g.pace))).toBeLessThan(1);
    expect(Math.max(...old.map(g => g.pace))).toBeLessThan(1.45);
    expect(mean(late.map(g => g.pace))).toBeGreaterThan(1.5);
    expect(old.every(g => g.style === "careful" && g.run === "trot")).toBe(true);
  });

  it("adds up: the old take short steps bent forward, the proud long ones chest out, the tired barely swing their arms", () => {
    const of = (f: (i: number) => boolean) => gaits.filter((_, i) => f(i));
    const old = of(i => who[i]!.age >= OLD), young = of(i => who[i]!.age < 0.3), proud = of(i => who[i]!.kind === "proud"), shy = of(i => who[i]!.kind === "shy");
    const tired = of(i => who[i]!.kind === "tired"), lively = of(i => who[i]!.kind === "lively");
    expect(mean(old.map(g => g.stride))).toBeLessThan(mean(young.map(g => g.stride)) - 0.08);
    expect(mean(old.map(g => g.lean))).toBeGreaterThan(mean(young.map(g => g.lean)) + 0.08);
    expect(mean(proud.map(g => g.stride))).toBeGreaterThan(mean(shy.map(g => g.stride)) + 0.1);
    expect(mean(proud.map(g => g.lean))).toBeLessThan(-0.02);
    expect(mean(shy.map(g => g.head))).toBeGreaterThan(mean(proud.map(g => g.head)) + 0.06);
    expect(mean(tired.map(g => g.armSwing))).toBeLessThan(mean(lively.map(g => g.armSwing)) - 0.3);
    expect(mean(tired.map(g => g.bounce))).toBeLessThan(mean(lively.map(g => g.bounce)) - 0.2);
    // (a heavy body goes slower and wider; a woman's arms hang closer in)
    const p = personaOf(4242);
    expect(gaitOf(p, { build: 1 }).pace).toBeLessThan(gaitOf(p, { build: 0 }).pace);
    expect(gaitOf(p, { woman: true }).armsOut).toBeLessThan(gaitOf(p).armsOut);
  });

  it("has every walk and every run, none of them most of the street", () => {
    for (const s of GAIT_STYLES) { const n = share(gaits, g => g.style === s); expect(n, s).toBeGreaterThan(0.03); expect(n, s).toBeLessThan(0.3); }
    for (const s of RUN_STYLES) { const n = share(gaits, g => g.run === s); expect(n, s).toBeGreaterThan(0.12); expect(n, s).toBeLessThan(0.55); }
    expect(share(gaits, g => g.loose)).toBeGreaterThan(0.25);
    expect(share(gaits, g => g.loose)).toBeLessThan(0.6);
  });

  it("makes hardly any two alike, and hundreds of walks you could tell apart", () => {
    let twins = 0;
    for (let i = 0; i < 400; i++) for (let j = i + 1; j < 400; j++) if (alike(gaits[i]!, gaits[j]!)) twins++;
    // (about one pair in a hundred, by what the eye tells apart across a street: and the crowd never has two of them out together, see social.test.ts)
    expect(twins / (400 * 399 / 2)).toBeLessThan(0.014);
    // (alike means near in everything: one thing well apart is enough to tell two by)
    const a = gaits[0]!;
    for (const [k, d] of [["pace", 0.1], ["stride", 0.05], ["lean", 0.035], ["head", 0.035], ["armSwing", 0.15]] as const) expect(alike(a, { ...a, [k]: a[k] + d }), k).toBe(false);
    expect(alike(a, { ...a, pace: a.pace + 0.05, stride: a.stride + 0.02, lean: a.lean + 0.015, head: a.head - 0.015, armSwing: a.armSwing + 0.07 })).toBe(true);
    expect(alike(gaits[0]!, gaits[0]!)).toBe(true);
    // (told apart from across the street: a tenth of a metre a second, a step a twentieth longer, two degrees of the back, a fifth of the swing)
    const seen = new Set(gaits.slice(0, 400).map(g => [Math.round(g.pace / 0.1), Math.round(g.stride / 0.05), Math.round(g.lean / 0.035), Math.round(g.armSwing / 0.2), g.loose].join()));
    expect(seen.size).toBeGreaterThan(200);
  });

  it("runs each their own way: a trot with the arms low and loose, a dash driven hard with tight fists; and no two joggers at one pace", () => {
    const of = (r: string) => gaits.filter(g => g.run === r);
    const trot = of("trot"), jog = of("jog"), dash = of("dash");
    for (const k of ["runSwing", "runArms", "runFist", "runPace"] as const) {
      expect(mean(trot.map(g => g[k])), k).toBeLessThan(mean(jog.map(g => g[k])) - 0.1);
      expect(mean(jog.map(g => g[k])), k).toBeLessThan(mean(dash.map(g => g[k])) - 0.1);
    }
    expect(mean(trot.map(g => g.runWide))).toBeGreaterThan(mean(dash.map(g => g.runWide)) + 0.06);
    // (and within a style they still differ: the forearms a good ten degrees from one to the next)
    for (const set of [trot, jog, dash]) expect(at(set.map(g => g.runArms), 0.9) - at(set.map(g => g.runArms), 0.1)).toBeGreaterThan(0.12);
    // those out for a run: from an easy jog to a fast one, spread all the way, none of them piled up at one speed
    const out = Array.from({ length: 3000 }, (_, i) => mannerOf(i * 7919 + 13)).filter(m => m.kind === "jogger").map(m => m.speed);
    expect(out.length).toBeGreaterThan(200);
    expect(at(out, 0.1)).toBeLessThan(2.75);
    expect(at(out, 0.9)).toBeGreaterThan(3.25);
    expect(Math.max(...out)).toBeLessThanOrEqual(3.6);
    const tenths = new Map<number, number>();
    for (const v of out) tenths.set(Math.round(v * 10), (tenths.get(Math.round(v * 10)) ?? 0) + 1);
    expect(Math.max(...tenths.values()) / out.length).toBeLessThan(0.2);
    expect(tenths.size).toBeGreaterThanOrEqual(10);
  });
});

describe("how somebody goes about", () => {
  const all = who.map((p, i) => mannerOf(p.seed, { woman: i % 5 < 2, robed: i % 5 > 2, build: ((i * 37) % 200) / 100 - 1 }));

  it("is who they are: the same from the same seed, with their own walk", () => {
    expect(mannerOf(77)).toEqual(mannerOf(77));
    for (let i = 0; i < 200; i++) { expect(all[i]!.is).toEqual(who[i]); expect(all[i]!.speed).toBeCloseTo(all[i]!.kind === "jogger" ? all[i]!.gait.jogPace : all[i]!.gait.pace, 9); }
  });

  it("has every sort of person, every way of waiting, things of their own to hold", () => {
    for (const k of ROLES) { const n = share(all, m => m.kind === k); expect(n, k).toBeGreaterThan(0.07); expect(n, k).toBeLessThan(0.4); }
    for (const k of WAITS) { const n = share(all, m => m.waits === k); expect(n, k).toBeGreaterThan(0.12); expect(n, k).toBeLessThan(0.45); }
    for (const k of ["flee", "watch", "ignore"] as const) expect(share(all, m => m.onFight === k), k).toBeGreaterThan(0.15);
    expect(share(all, m => m.own === "phone")).toBeGreaterThan(0.15);
    expect(share(all, m => m.own === "phone")).toBeLessThan(0.4);
    const robed = all.filter((_, i) => i % 5 > 2);
    expect(share(robed, m => m.own === "beads")).toBeGreaterThan(0.12);
    expect(share(robed, m => m.own === "beads")).toBeLessThan(0.4);
    // (beads are a man's: in a dishdasha mostly, in anything else only the older and far fewer of them; nobody out for a run has anything in their hands)
    expect(all.some((m, i) => m.own === "beads" && i % 5 < 2)).toBe(false);
    const plain = all.filter((_, i) => i % 5 === 2);
    expect(plain.some(m => m.own === "beads")).toBe(true);
    expect(plain.every(m => m.own !== "beads" || m.is.age > 0.45)).toBe(true);
    expect(share(plain, m => m.own === "beads")).toBeLessThan(share(robed, m => m.own === "beads") / 3);
    expect(all.some(m => m.kind === "jogger" && (m.own || m.walks || m.elder))).toBe(false);
    expect(all.some(m => m.walks === "behind")).toBe(true);
    expect(all.some(m => m.walks === "clasp")).toBe(true);
  });

  it("adds up: the hurried don't stop to talk and pace when kept waiting, the sociable look at everybody, the shy keep their distance", () => {
    const late = all.filter(m => m.is.hurry > 0.7), calm = all.filter(m => m.is.hurry < 0.3), warm = all.filter(m => m.is.sociable > 0.75), cold = all.filter(m => m.is.sociable < 0.25);
    expect(mean(late.map(m => m.stops))).toBeLessThan(mean(calm.map(m => m.stops)) - 0.3);
    expect(mean(late.map(m => m.social))).toBeLessThan(mean(calm.map(m => m.social)) - 0.05);
    expect(share(late.filter(m => !m.elder && m.is.heavy <= 0.66), m => m.waits === "paces" || m.waits === "clock")).toBe(1);
    expect(late.every(m => m.walks === null)).toBe(true);
    expect(mean(warm.map(m => m.look))).toBeGreaterThan(mean(cold.map(m => m.look)) + 0.3);
    expect(mean(warm.map(m => m.glances))).toBeGreaterThan(mean(cold.map(m => m.glances)) + 3);
    expect(mean(all.filter(m => m.is.bold < 0.25).map(m => m.space))).toBeGreaterThan(mean(all.filter(m => m.is.bold > 0.75).map(m => m.space)) + 0.12);
    // (the bold fight back, the nervous never)
    expect(mean(all.filter(m => m.is.bold > 0.75 && m.kind !== "nervous").map(m => m.temper))).toBeLessThan(0.3);
    expect(all.filter(m => m.kind === "nervous").every(m => m.temper === 1 && m.onFight === "flee")).toBe(true);
    // (and somebody pulled out of a car isn't out for a run)
    expect(who.slice(0, 500).some(p => mannerOf(p.seed).kind === "jogger" && mannerOf(p.seed, { walking: true }).kind !== "jogger")).toBe(true);
    expect(who.slice(0, 500).every(p => mannerOf(p.seed, { walking: true }).kind !== "jogger")).toBe(true);
  });

  it("gives each their own hands: three poses and a few passing things each, hundreds of different sets in a street", () => {
    const sets = new Set<string>(), seen = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const m = all[i]!, h = habitFor(m.gait, rng(m.is.seed ^ 0x5bd1), { kind: m.is.kind, elder: m.elder, woman: i % 5 < 2, covered: i % 5 > 2, walk: m.walks });
      expect(new Set(h.stand).size).toBe(3);
      expect(new Set(h.acts).size).toBe(h.acts!.length);
      expect(h.acts!.length).toBeGreaterThanOrEqual(2);
      expect(h.stoop).toBe(m.gait.lean);
      expect(h.walk).toBe(m.walks);
      for (const x of [...h.stand, ...h.acts!]) seen.add(x);
      sets.add([...h.stand].sort().join() + "|" + [...h.acts!].sort().join() + "|" + m.own + "|" + m.walks + "|" + m.waits);
    }
    expect(sets.size).toBeGreaterThan(150);
    expect([...seen].sort()).toEqual(["arch", "behind", "chin", "clasp", "fold", "headdress", "hips", "neck", "stretch", "watch", "yawn"]);
  });
});

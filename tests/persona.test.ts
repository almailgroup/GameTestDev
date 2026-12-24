import { describe, expect, it } from "vitest";
import { PERSONA_KINDS, personaOf } from "../src/engine/character/persona";

describe("who somebody is", () => {
  const all = Array.from({ length: 4000 }, (_, i) => personaOf(i * 7919 + 13));
  const traits = ["age", "energy", "hurry", "sociable", "careful", "bold", "heavy"] as const;

  it("is the same person from the same seed, and another from the next", () => {
    expect(personaOf(1234)).toEqual(personaOf(1234));
    expect(personaOf(1234)).not.toEqual(personaOf(1235));
    expect(personaOf(77, { age: 0.9 }).age).toBe(0.9);
  });

  it("spreads every trait over its whole range, with nobody off the ends", () => {
    for (const t of traits) {
      const v = all.map(p => p[t]).sort((a, b) => a - b);
      expect(v[0], t).toBeGreaterThanOrEqual(0);
      expect(v[v.length - 1], t).toBeLessThanOrEqual(1);
      // (a tenth of people under a quarter, a tenth over three quarters at the least: not everyone's average)
      expect(v[Math.floor(v.length * 0.1)]!, `${t} low`).toBeLessThan(0.3);
      expect(v[Math.floor(v.length * 0.9)]!, `${t} high`).toBeGreaterThan(0.62);
    }
  });

  it("has every kind of person, none of them most of the street", () => {
    for (const k of PERSONA_KINDS) {
      const n = all.filter(p => p.kind === k).length / all.length;
      expect(n, k).toBeGreaterThan(0.04);
      expect(n, k).toBeLessThan(0.35);
    }
  });

  it("adds up to one person: the old have less go and more care, the hurried less care", () => {
    const mean = (f: (p: (typeof all)[number]) => number, of = all) => of.reduce((s, p) => s + f(p), 0) / of.length;
    const old = all.filter(p => p.age > 0.7), young = all.filter(p => p.age < 0.2);
    expect(mean(p => p.energy, old)).toBeLessThan(mean(p => p.energy, young) - 0.15);
    expect(mean(p => p.careful, old)).toBeGreaterThan(mean(p => p.careful, young) + 0.1);
    const late = all.filter(p => p.hurry > 0.7), calm = all.filter(p => p.hurry < 0.3);
    expect(mean(p => p.careful, late)).toBeLessThan(mean(p => p.careful, calm) - 0.05);
  });

  it("makes no two alike in a crowd", () => {
    const near = (a: (typeof all)[number], b: (typeof all)[number]) => traits.every(t => Math.abs(a[t] - b[t]) < 0.04);
    let twins = 0;
    for (let i = 0; i < 400; i++) for (let j = i + 1; j < 400; j++) if (near(all[i]!, all[j]!)) twins++;
    expect(twins).toBe(0);
  });
});

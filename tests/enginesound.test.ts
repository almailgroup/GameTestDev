import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { blend, doppler, engineNote, guessRpm, loopsOf, voicing, type EngineNote } from "../src/engine/audio/engineNote";
import { CLIPS } from "../src/engine/audio/bank";
import { MODELS } from "../src/world/traffic/catalog";

const NOTES: EngineNote[] = ["v8", "six", "four", "diesel"];

describe("engines", () => {
  it("gives every car in the game an engine it could have", () => {
    const of = (id: string) => { const m = MODELS.find(x => x.id === id)!.specs; return engineNote(m.engine, m.kw, m.nm); };
    for (const m of MODELS) expect(["v8", "six", "four", "diesel", "electric"], m.id).toContain(engineNote(m.specs.engine, m.specs.kw, m.specs.nm));
    expect(of("charger-hellcat")).toBe("v8");
    expect(of("g63")).toBe("v8");
    expect(of("lc300")).toBe("six");
    expect(of("camry")).toBe("four");
    expect(of("polo")).toBe("four");
    expect(of("cybertruck")).toBe("electric");
  });

  it("crosses its loops with no dip or jump in loudness, all the way up the revs", () => {
    for (const n of NOTES) {
      const loops = loopsOf(n);
      expect(loops.length, n).toBeGreaterThan(0);
      let was = blend(loops, 500);
      for (let rpm = 510; rpm < 8000; rpm += 10) {
        const now = blend(loops, rpm);
        expect(now.reduce((a, g) => a + g * g, 0), `${n} ${rpm}`).toBeCloseTo(1, 5);
        for (let i = 0; i < now.length; i++) expect(Math.abs(now[i]! - was[i]!), `${n} ${rpm}`).toBeLessThan(0.12);
        was = now;
      }
      // (at a loop's own revs it's that one alone)
      loops.forEach((r, i) => expect(blend(loops, r)[i]).toBeCloseTo(1, 5));
    }
  });

  it("is louder and brighter the harder it works", () => {
    expect(voicing(0.5, 1).level).toBeGreaterThan(voicing(0.5, 0).level * 1.5);
    expect(voicing(0.8, 1).tone).toBeGreaterThan(voicing(0.8, 0).tone * 2);
    expect(voicing(1, 1).level).toBeLessThanOrEqual(1);
  });

  it("guesses a passing car's revs: idling at a stand, never past the red line at a road's speed, higher when it's pulling away", () => {
    expect(guessRpm(0, 0)).toBe(750);
    for (let v = 0; v < 40; v += 0.5) { expect(guessRpm(v, 0)).toBeLessThan(3000); expect(guessRpm(v, 3)).toBeGreaterThanOrEqual(guessRpm(v, 0)); }
  });

  it("raises what comes nearer and lowers what goes away", () => {
    expect(doppler(20)).toBeGreaterThan(1.05);
    expect(doppler(-20)).toBeLessThan(0.96);
    expect(doppler(0)).toBe(1);
  });
});

describe("the recordings", () => {
  it("has every file it lists, for Safari too, with room round each loop for an encoder's padding", () => {
    for (const [file, list] of Object.entries(CLIPS)) {
      for (const ext of ["ogg", "m4a"]) expect(existsSync(`public/assets/audio/${file}.${ext}`), `${file}.${ext}`).toBe(true);
      for (const [key, c] of Object.entries(list)) { expect(c.at, `${file} ${key}`).toBeGreaterThanOrEqual(0.14); expect(c.secs).toBeGreaterThan(0.1); }
    }
  });
});

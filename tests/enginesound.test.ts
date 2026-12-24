import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { blend, doppler, guessRpm, loopsOf, open, spooling, voicing, type EngineNote } from "../src/engine/audio/engineNote";
import { engineNote, plain, soundOf } from "../src/engine/audio/engines";
import { CLIPS, heal } from "../src/engine/audio/bank";
import { EngineVoice, OwnCar, type CarHeard } from "../src/engine/audio/CarSounds";
import type { Bank } from "../src/engine/audio/bank";
import { MODELS } from "../src/world/traffic/catalog";

const NOTES: EngineNote[] = ["muscle", "truck", "jaguar", "maserati", "v6", "cayenne", "straight6", "four", "mini", "twelve", "diesel"];

describe("engines", () => {
  it("gives every car in the game the engine the real one has, and a recording there is", () => {
    for (const m of MODELS) {
      const e = soundOf(m.id), kind = m.specs.engine;
      expect(e.layout, `${m.id} isn't in engines.ts`).not.toBe("");
      expect(e.redline, m.id).toBe(m.specs.redline);
      expect(e.induction === "electric", m.id).toBe(kind === "electric");
      expect(e.hybrid, m.id).toBe(kind === "hybrid");
      expect(e.induction === "supercharged", m.id).toBe(kind === "sc");
      expect(!!e.voice.whine, m.id).toBe(kind === "sc");
      if (kind === "turbo") expect(e.induction, m.id).toMatch(/turbo/);
      if (kind === "v8") { expect(e.cylinders, m.id).toBe(8); expect(e.induction, m.id).toBe("na"); }
      if (kind === "electric") { expect(e.voice.motor, m.id).toBeTruthy(); continue; }
      expect(NOTES, m.id).toContain(e.note);
      // (never one with another number of cylinders)
      const of: Partial<Record<EngineNote, number>> = { muscle: 8, truck: 8, jaguar: 8, maserati: 8, v6: 6, cayenne: 6, straight6: 6, four: 4, mini: 4, twelve: 12 };
      expect(e.cylinders, m.id).toBe(of[e.note]);
    }
  });

  it("tells the cars apart: no two of these alike", () => {
    const heard = ["charger-hellcat", "g63", "m4", "c63-507", "polo", "lc300", "raptor", "mustang-boss", "continental", "hummer-ev", "cybertruck", "camry", "mini-jcw", "silverado"].map(id => { const s = soundOf(id); return `${s.note} ${JSON.stringify(s.voice)}`; });
    expect(new Set(heard).size).toBe(heard.length);
    expect(soundOf("m4").layout).toBe("I6");
    expect(soundOf("continental").layout).toBe("W12");
    expect(soundOf("polo")).toMatchObject({ layout: "I4", induction: "na", body: "Car", horn: null });
    expect(soundOf("ram-trx")).toMatchObject({ body: "Big", horn: "hornUS" });
    expect(soundOf("camry").horn).toBe("hornJP");
  });

  it("has a phone fetch three recordings for all its traffic, each with as many cylinders (a twelve's but a six's)", () => {
    const all = MODELS.map(m => soundOf(m.id));
    expect(new Set(all.map(s => plain(s).note))).toEqual(new Set(["truck", "v6", "four", "electric"]));
    for (const s of all) { expect(plain(s)).toBe(plain(s)); expect(plain(s).voice).toBe(s.voice); }
  });

  it("plays one it doesn't know by its figures", () => {
    expect(engineNote("electric", 200, 400)).toBe("electric");
    expect(engineNote("v8", 300, 600)).toBe("truck");
    expect(engineNote("turbo", 400, 800)).toBe("jaguar");
    expect(engineNote("petrol", 80, 150)).toBe("four");
    expect(soundOf("a lorry").note).toBe("diesel");
  });

  it("crosses its loops with no dip or jump in loudness, all the way up the revs, both ways", () => {
    for (const n of NOTES) for (const way of ["on", "off"] as const) {
      const { rpm: loops, meets } = loopsOf(n, way);
      expect(loops.length, n).toBeGreaterThan(1);
      let was = blend(loops, 500);
      for (let rpm = 510; rpm < 8000; rpm += 10) {
        const now = blend(loops, rpm), even = blend(loops, rpm, [], meets);
        expect(now.reduce((a, g) => a + g * g, 0), `${n} ${rpm}`).toBeCloseTo(1, 5);
        // (what two have in common adds up as they're crossed: allowed for, the sum's as loud)
        const i = even.findIndex(g => g > 0), a = even[i]!, b = even[i + 1] ?? 0;
        expect(a * a + b * b + 2 * Math.max(0, meets[i + 1] ?? 0) * a * b, `${n} ${rpm}`).toBeCloseTo(1, 5);
        for (let i = 0; i < now.length; i++) expect(Math.abs(now[i]! - was[i]!), `${n} ${rpm}`).toBeLessThan(0.12);
        was = now;
      }
      // (at a loop's own revs it's that one alone)
      loops.forEach((r, i) => expect(blend(loops, r)[i]).toBeCloseTo(1, 5));
    }
  });

  it("has loops near enough each other to turn at an engine's revs, and up to its red line", () => {
    for (const m of MODELS) {
      const e = soundOf(m.id);
      if (e.note === "electric") continue;
      const { rpm } = loopsOf(e.note);
      expect(e.redline / rpm.at(-1)!, m.id).toBeLessThan(1.18);
      for (let i = 1; i < rpm.length; i++) expect(rpm[i]! / rpm[i - 1]!, `${e.note} ${rpm[i]}`).toBeLessThan(i < 2 ? 2.75 : 2.05);
    }
  });

  it("turns a whole number of cycles in each loop, to the sample: they stay in step", () => {
    for (const n of NOTES) for (const [key, c] of Object.entries(CLIPS[`engine-${n}`]!)) {
      if (!c.rpm) continue;
      const cycles = c.secs * c.rpm / 120, samples = c.secs * 32000;
      expect(Math.abs(cycles - Math.round(cycles)), `${n} ${key}`).toBeLessThan(1e-4);
      expect(Math.abs(samples - Math.round(samples)), `${n} ${key}`).toBeLessThan(1e-3);
      expect(Math.abs(c.at * 32000 - Math.round(c.at * 32000)), `${n} ${key}`).toBeLessThan(1e-3);
    }
  });

  it("closes a loop its encoding has left a step in", () => {
    // (a whole number of turns, its end a little out, as the codec leaves it)
    const x = Float32Array.from({ length: 4000 }, (_, i) => Math.sin(i / 1000 * 40 * Math.PI) + (i > 2900 ? 0.05 : 0)), jump = () => Math.abs(x[1000]! - x[2999]! - (x[1001]! - x[1000]!));
    expect(jump()).toBeGreaterThan(0.04);
    const before = x[2900 - 64]!;
    heal(x, 1000, { a: { at: 1, secs: 2, loop: 1 } }, 0.064);
    expect(jump()).toBeLessThan(0.01);
    expect(x[2900 - 64]).toBe(before);
  });

  it("opens its throttle's sound early in the pedal, and spools a turbo up slowly and down at once", () => {
    expect(open(0)).toBe(0);
    expect(open(0.45)).toBe(1);
    let b = 0;
    for (let i = 0; i < 30; i++) b = spooling(b, 0.6, 1, 1 / 60);
    expect(b).toBeGreaterThan(0.5); expect(b).toBeLessThan(0.8);
    for (let i = 0; i < 30; i++) b = spooling(b, 0.6, 0, 1 / 60);
    expect(b).toBeLessThan(0.02);
    expect(spooling(0, 0, 1, 1)).toBe(0);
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

/** Web Audio's nodes, keeping what's set on them */
function pretend() {
  const played: { file: string; key: string; rate: number; at?: number; stopped: boolean }[] = [];
  const param = () => { const p = { value: 0, was: [] as number[], setTargetAtTime(v: number) { p.value = v; p.was.push(v); return p; }, setValueAtTime(v: number) { p.value = v; return p; }, cancelScheduledValues() { return p; } }; return p; };
  const node = (more: object = {}) => { const n = { gain: param(), frequency: param(), Q: param(), pan: param(), playbackRate: param(), connect: (to: unknown) => to, disconnect() {}, start() {}, stop() {}, setPeriodicWave() {}, ...more }; return n; };
  const made: ReturnType<typeof node>[] = [], make = () => { const n = node(); made.push(n); return n; };
  const ctx = { currentTime: 0, sampleRate: 100, createGain: make, createBiquadFilter: make, createWaveShaper: make, createOscillator: make, createBufferSource: make, createStereoPanner: make, createPeriodicWave: () => ({}), createBuffer: (_: number, n: number) => ({ getChannelData: () => new Float32Array(n) }) } as unknown as BaseAudioContext;
  const bank = { ready: () => ({}), start: (file: string, key: string, _out: unknown, o: { rate?: number; at?: number } = {}) => { const s = { file, key, rate: o.rate ?? 1, at: o.at, stopped: false }; played.push(s); const src = node({ stop: () => { s.stopped = true; } }); src.playbackRate.value = s.rate; Object.assign(s, { src }); return src; } } as unknown as Bank;
  return { ctx, bank, played, made };
}
type Turning = { key: string; rate: number; at?: number; src: { playbackRate: { value: number } } };

describe("the car you're in", () => {
  const heard = (name: string, o: Partial<CarHeard> = {}): CarHeard => { const m = MODELS.find(x => x.id === name)!.specs; return { id: 1, name, x: 0, z: 0, kind: m.engine, kw: m.kw, nm: m.nm, on: true, rpm: 650, idle: 650, redline: m.redline, load: 0, gear: 1, speed: 0, inside: false, door: 0, ...o }; };
  const drive = (own: OwnCar, h: CarHeard, secs: number) => { for (let t = 0; t < secs; t += 1 / 60) own.update(1 / 60, h, 6, 0); };

  it("turns every loop at exactly its revs, all started in the same instant", () => {
    const { ctx, bank, played } = pretend(), car = soundOf("g63"), v = new EngineVoice(ctx, bank, car, {} as AudioNode);
    for (const rpm of [650, 3000, 6500, 900]) {
      v.set(rpm, 650, 6500, 1, 1);
      for (const p of played as unknown as Turning[]) expect(p.src.playbackRate.value * CLIPS["engine-jaguar"]![p.key]!.rpm!, p.key).toBeCloseTo(rpm, 6);
    }
    expect(played.length).toBeGreaterThan(8);
    expect(new Set(played.map(p => p.at)).size).toBe(1);
    expect(new Set((played as unknown as Turning[]).map(p => (p.rate * CLIPS["engine-jaguar"]![p.key]!.rpm!).toFixed(6)))).toEqual(new Set(["650.000000"]));
  });

  it("starts with its own starter, pops on the overrun if it's that kind of car, and sighs if it's blown", () => {
    const go = (name: string) => { const p = pretend(), own = new OwnCar(p.ctx, p.bank, {} as AudioNode); drive(own, heard(name), 2); drive(own, heard(name, { rpm: 5200, load: 1, speed: 20 }), 2); drive(own, heard(name, { rpm: 4600, load: 0, speed: 20 }), 1.5); return p.played.map(x => x.key); };
    const amg = go("c63s-coupe"), polo = go("polo"), ev = go("cybertruck"), hybrid = go("camry");
    expect(amg).toContain("start");
    expect(amg.filter(k => k.startsWith("pop")).length).toBeGreaterThan(2);
    expect(amg.filter(k => k === "blow").length).toBe(1);
    expect(polo).toContain("start");
    expect(polo.some(k => k.startsWith("pop") || k === "blow")).toBe(false);
    expect(ev).toEqual([]);
    expect(hybrid).not.toContain("start");
  });

  it("shuts a door of its own size", () => {
    for (const [name, size] of [["raptor", "Big"], ["q5", "Mid"], ["m4", "Car"]] as const) {
      const p = pretend(), own = new OwnCar(p.ctx, p.bank, {} as AudioNode);
      for (const door of [0, 0.5, 1, 0.5, 0]) own.update(1 / 60, heard(name, { on: false, door }), 2, 0);
      expect(p.played.map(x => x.key)).toEqual([`open${size}`, `shut${size}`]);
    }
  });

  it("is duller and softer from its seat than from outside", () => {
    const p = pretend(), own = new OwnCar(p.ctx, p.bank, {} as AudioNode), glass = p.made[1]!, within = p.made[2]!;
    drive(own, heard("m4"), 0.1);
    const out = [glass.frequency.value, within.gain.value];
    drive(own, heard("m4", { inside: true }), 0.1);
    expect(glass.frequency.value).toBeLessThan(out[0]! / 5);
    expect(within.gain.value).toBeLessThan(out[1]!);
  });

  it("creeps off on a hybrid's motor, its engine starting when it's wanted", () => {
    const { ctx, bank, made } = pretend(), own = new OwnCar(ctx, bank, {} as AudioNode);
    drive(own, heard("camry", { speed: 3, load: 0.2, rpm: 900 }), 1);
    const level = made[3]!; // (the engine's: the first node its voice makes)
    expect(level.gain.value).toBeLessThan(0.01);
    drive(own, heard("camry", { speed: 6, load: 1, rpm: 3000 }), 1);
    expect(level.gain.value).toBeGreaterThan(0.1);
  });
});

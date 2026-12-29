import { existsSync, readFileSync, statSync } from "node:fs";
import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type Bank, CLIPS } from "../src/engine/audio/bank";
import { airCut, JET_VOICES, jetLevels, jetLoudness, jetPitch, JetSound, spool, type JetHeard } from "../src/engine/audio/JetSound";
import { JetPath, SOUND, emptyThen } from "../src/engine/audio/jetPath";
import { emptyJetMix, jetMix, OwnJet, type JetHeardFrom } from "../src/engine/audio/OwnJet";
import { JET_IDS } from "../src/world/real/military/types";

/**
 * The air force's jets as they're heard: from where they were when the sound left them, at the pitch
 * that makes, never a step in how loud, a few voices at most, and nothing fetched till one's near.
 */
const jet = (o: Partial<JetHeard> = {}): JetHeard => ({ id: 1, type: "f16", x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, fx: 0, fy: 0, fz: 1, thrust: 0.8, burner: 0, airborne: true, ...o });
/** straight along z at `v`, `h` up and `off` to the side, abreast at t = 0 */
const pass = (v: number, h: number, off: number, t: number, o: Partial<JetHeard> = {}): JetHeard => jet({ x: off, y: h, z: v * t, vz: v, ...o });
/** when what's heard at `t` left it, worked out on paper: (v te)² + a² = c² (t − te)² */
const exact = (v: number, a: number, t: number): number[] => {
  const A = v * v - SOUND * SOUND, B = SOUND * SOUND * t, C = a * a - SOUND * SOUND * t * t, D = B * B - A * C; if (D < 0) return [];
  return [(-B + Math.sqrt(D)) / A, (-B - Math.sqrt(D)) / A].filter(te => te <= t).sort((p, q) => q - p);
};

describe("where a jet's heard from", () => {
  it("is where it was: the moment and the pitch the formula gives, all along a straight pass", () => {
    for (const v of [60, 200, 300]) {
      const p = new JetPath(), out = emptyThen(), a = Math.hypot(700, 150); let worst = 0, off = 0;
      for (let i = 0; i <= 60 * 40; i++) {
        const t = -20 + i / 60; p.add(t, pass(v, 700, 150, t));
        if (i % 7) continue;
        const h = p.hear(t, 0, 0, 0, 0, 0, 0, out), te = exact(v, a, t)[0]!, d = Math.hypot(v * te, a), closing = -v * v * te / d;
        expect(h.many).toBe(1);
        worst = Math.max(worst, Math.abs(h.t - te)); off = Math.max(off, Math.abs(h.shift / (SOUND / (SOUND - closing)) - 1), Math.abs(h.closing - closing) / SOUND);
      }
      expect(worst).toBeLessThan(1e-4); expect(off).toBeLessThan(1e-4);
    }
  });
  it("is two seconds behind it, 700 m up", () => {
    const p = new JetPath(); for (let i = 0; i <= 600; i++) p.add(i / 60 - 7.96, pass(220, 700, 0, i / 60 - 7.96));
    const h = p.hear(2.04, 0, 0, 0, 0, 0, 0, emptyThen()); expect(2.04 - h.t).toBeCloseTo(2.04, 1); expect(Math.abs(h.z)).toBeLessThan(5); expect(Math.abs(h.shift - 1)).toBeLessThan(0.02);
  });
  it("moves with the ear too, and one stood still is heard as it is", () => {
    const p = new JetPath(); for (let i = 0; i <= 300; i++) p.add(i / 60, jet({ z: 500 }));
    expect(p.hear(5, 0, 0, 0, 0, 0, 0, emptyThen()).shift).toBeCloseTo(1, 6);
    expect(p.hear(5, 0, 0, 0, 0, 0, 34.3, emptyThen()).shift).toBeCloseTo(1.1, 3); expect(p.hear(5, 0, 0, 0, 0, 0, -34.3, emptyThen()).shift).toBeCloseTo(0.9, 3);
  });
  it("is nowhere till its cone gets here, when it's faster than sound; then in three places, or two, at once", () => {
    const v = 480, a = 900, mach = v / SOUND, p = new JetPath(), due = a * Math.sqrt(mach * mach - 1) / v; let came = NaN;
    for (let i = 0; i <= 60 * 20; i++) {
      const t = -10 + i / 60; p.add(t, pass(v, a, 0, t)); const h = p.hear(t, 0, 0, 0, 0, 0, 0, emptyThen());
      if (t < due - 0.02) expect(h.many, `${t}`).toBe(0);
      else if (Number.isNaN(came) && h.many) came = t;
      if (t > due + 0.1) { expect(h.many).toBe(2); expect(h.t).toBeCloseTo(exact(v, a, t)[0]!, 3); }
    }
    expect(Math.abs(came - due)).toBeLessThan(0.04);
  });
  it("starts afresh when it's put somewhere else, and goes on sounding for as long as it takes after it's gone", () => {
    const p = new JetPath(); expect(p.add(0, jet({ z: 3000 }))).toBe(true); expect(p.add(1 / 30, jet({ z: 3000 }))).toBe(false); expect(p.add(2 / 30, jet({ z: -900 }))).toBe(true);
    const q = new JetPath(); for (let i = 0; i <= 60; i++) q.add(i / 60, jet({ z: 3430 }));
    expect(q.hear(10.9, 0, 0, 0, 0, 0, 0, emptyThen()).many).toBe(1); expect(q.hear(11.1, 0, 0, 0, 0, 0, 0, emptyThen()).many).toBe(0);
  });
});

describe("how loud", () => {
  it("whines ahead of it and tears and crackles behind, loudest some 140° off its nose", () => {
    const at = (deg: number) => jetLoudness("f16", 1, 1, 300, Math.cos(deg * Math.PI / 180), jetLevels());
    expect(at(10).whine).toBeGreaterThan(at(170).whine * 3);
    for (const k of ["roar", "burner", "crackle"] as const) { const l = Array.from({ length: 37 }, (_, i) => at(i * 5)[k]), top = l.indexOf(Math.max(...l)) * 5; expect(top, k).toBeGreaterThanOrEqual(130); expect(top, k).toBeLessThanOrEqual(150); }
    expect(at(140).burner / at(20).burner).toBeGreaterThan(2.4); expect(at(140).crackle / at(20).crackle).toBeGreaterThan(8);
  });
  it("falls off with the distance, loses its top to the air first, and is gone past the horizon", () => {
    const at = (d: number) => jetLoudness("f15", 1, 1, d, -0.77, jetLevels()); let was = Infinity;
    for (let d = 30; d < 14000; d *= 1.15) { const l = at(d), s = l.roar + l.burner; expect(s).toBeLessThanOrEqual(was); was = s; }
    expect(at(13500).burner).toBe(0); expect(airCut(100)).toBeGreaterThan(5000); expect(airCut(5000)).toBeLessThan(500);
  });
  it("has a burner only where there is one, and engines off are silent", () => {
    for (const id of JET_IDS) { const l = jetLoudness(id, 0, 0, 40, 0, jetLevels()); expect(l.whine + l.roar + l.burner).toBe(0); }
    for (const id of ["a10", "b52", "e767"] as const) expect(jetLoudness(id, 1, 1, 60, -0.77, jetLevels()).burner).toBe(0);
  });
  it("never sings past sense: exact to half as fast again, then held, and always rising", () => {
    expect(jetPitch(1.4)).toBe(1.4); expect(jetPitch(0.6)).toBe(0.6); expect(jetPitch(30)).toBeLessThan(2.61); expect(jetPitch(0.1)).toBe(0.33);
    for (let f = 0.4; f < 12; f += 0.1) expect(jetPitch(f + 0.1)).toBeGreaterThanOrEqual(jetPitch(f));
    for (let t = 0; t < 1; t += 0.01) expect(spool(t + 0.01)).toBeGreaterThan(spool(t));
  });
});

/** an audio context that keeps count: what's connected, what's playing, and every value each thing is led to */
interface Param { value: number; sets: number[]; set: number[] }
function rig(have = true) {
  const params: Param[] = [], live = new Set<object>(), asked = new Set<string>(), made: string[] = [], started: string[] = [], when = new Map<string, number>();
  const ctx = { currentTime: 0, sampleRate: 100 } as Record<string, unknown> & { currentTime: number };
  const param = (value = 1) => { const p = { value, sets: [] as number[], set: [] as number[], setTargetAtTime(v: number) { p.sets.push(v); p.value = v; }, setValueAtTime(v: number) { p.set.push(v); p.value = v; }, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} }; params.push(p); return p; };
  const node = (kind: string) => () => { made.push(kind); const n: Record<string, unknown> = { kind, connect: (to: unknown) => to, disconnect() {}, start() { live.add(n); }, stop(at: number) { n.until = at; }, onended: null, buffer: null, loop: false, type: "", getChannelData: () => new Float32Array(10) }; for (const k of ["gain", "frequency", "Q", "pan", "playbackRate", "delayTime", "threshold", "knee", "ratio", "attack", "release"]) n[k] = param(); return n; };
  for (const k of ["Gain", "BiquadFilter", "StereoPanner", "Oscillator", "BufferSource", "Delay", "DynamicsCompressor", "WaveShaper"]) ctx[`create${k}`] = node(k);
  const bank = { ready: (f: string) => { asked.add(f); return have ? {} : null; }, start(f: string, k: string, _out: unknown, o: { at?: number } = {}) { asked.add(f); if (!have) return null; started.push(`${f}.${k}`); when.set(`${f}.${k}`, o.at ?? ctx.currentTime); const s = node("BufferSource")() as { start(): void; until?: number }; s.start(); if (!CLIPS[f]![k]!.loop) s.until = ctx.currentTime + CLIPS[f]![k]!.secs; return s; } } as unknown as Bank;
  const run = (secs: number, fn: (dt: number, t: number) => void) => { for (let i = 0, n = Math.round(secs * 60); i < n; i++) { ctx.currentTime += 1 / 60; fn(1 / 60, ctx.currentTime); for (const s of [...live] as { until?: number; onended: (() => void) | null }[]) if (s.until !== undefined && s.until <= ctx.currentTime) { live.delete(s); s.onended?.(); } } };
  return { ctx: ctx as unknown as BaseAudioContext, bank, params, live, asked, made, started, when, run };
}
const side = (): number => 0;

describe("the jets' voices", () => {
  it("fetches nothing till one can be heard", () => {
    const r = rig(), s = new JetSound(r.ctx, r.bank, {} as AudioNode, 4);
    r.run(3, dt => s.update(dt, [], 0, 1.7, 0, side)); r.run(3, dt => s.update(dt, [jet({ z: 40000 })], 0, 1.7, 0, side)); r.run(3, dt => s.update(dt, [jet({ z: 15000 })], 0, 1.7, 0, side));
    expect(r.asked.size).toBe(0); expect(r.made.length).toBe(0);
    r.run(20, dt => s.update(dt, [jet({ id: 3, z: 1500 })], 0, 1.7, 0, side)); expect([...r.asked]).toEqual(["jet"]);
  });
  it("has as many voices as it's allowed, the loudest, and lets every one go again", () => {
    for (const [most, simple] of [[4, false], [2, true]] as const) {
      const r = rig(), s = new JetSound(r.ctx, r.bank, {} as AudioNode, most, simple), all = Array.from({ length: 9 }, (_, i) => jet({ id: i, type: JET_IDS[i % 6]!, z: 200 + 260 * i, burner: i % 2 }));
      r.run(12, dt => { s.update(dt, all, 0, 1.7, 0, side); expect(s.count).toBeLessThanOrEqual(most); });
      expect(s.count).toBe(most); expect(r.live.size).toBeLessThanOrEqual(most * (simple ? 3 : 5));
      r.run(20, dt => s.update(dt, [], 0, 1.7, 0, side)); expect(s.count).toBe(0); expect(r.live.size).toBe(0); expect(s.report()).toEqual([]);
      // (and nothing more is made, or done, once they've gone)
      const n = r.made.length, m = r.params.reduce((q, p) => q + p.sets.length, 0); r.run(3, dt => s.update(dt, [], 0, 1.7, 0, side)); expect(r.made.length).toBe(n); expect(r.params.reduce((q, p) => q + p.sets.length, 0)).toBe(m);
    }
  });
  it("never steps in loudness: every one of its levels is led there from nothing, and only a little at a time", () => {
    const r = rig(), s = new JetSound(r.ctx, r.bank, {} as AudioNode, 4); let was = 0, jump = 0;
    r.run(40, (dt, t) => { s.update(dt, [pass(250, 120, 60, t - 14, { burner: t > 9 ? 1 : 0 })], 0, 1.7, 0, side); const l = s.report()[0]!.loud; jump = Math.max(jump, Math.abs(l - was)); was = l; });
    expect(s.report()[0]!.loud).toBeGreaterThan(0.1); expect(jump).toBeLessThan(1.1);
    // (a voice's own levels are never set outright once it's playing)
    for (const p of r.params) expect(p.set.length).toBe(0);
    for (const p of r.params) for (const v of p.sets) expect(Number.isFinite(v)).toBe(true);
  });
  it("stands still while the game's paused", () => {
    const r = rig(), s = new JetSound(r.ctx, r.bank, {} as AudioNode, 4); r.run(4, dt => s.update(dt, [jet({ z: 300 })], 0, 1.7, 0, side));
    const n = r.made.length, m = r.params.reduce((q, p) => q + p.sets.length, 0); r.run(4, () => s.update(0, [jet({ z: 300, burner: 1 })], 0, 1.7, 0, side));
    expect(r.made.length).toBe(n); expect(r.params.reduce((q, p) => q + p.sets.length, 0)).toBe(m);
  });
  it("lights its burner with a thump, when the light of it has been seen and the sound got here", () => {
    const r = rig(), s = new JetSound(r.ctx, r.bank, {} as AudioNode, 4); let when = NaN;
    r.run(8, (dt, t) => { s.update(dt, [jet({ z: 1029, burner: t > 2 ? 1 : 0 })], 0, 0, 0, side); if (Number.isNaN(when) && r.started.includes("jet.light")) when = t; });
    expect(when).toBeGreaterThan(4.9); expect(when).toBeLessThan(5.15); expect(r.started.filter(q => q === "jet.light").length).toBe(1);
  });
  it("is silent before a jet faster than sound, then one boom, then its roar; slower ones have none", () => {
    const go = (v: number) => { const r = rig(), s = new JetSound(r.ctx, r.bank, {} as AudioNode, 4); let loud0 = 0, boom = NaN, after = 0; r.run(24, (dt, t) => { s.update(dt, [pass(v, 900, 0, t - 12, { burner: 1 })], 0, 0, 0, side); const l = s.report()[0]?.loud ?? 0; if (Number.isNaN(boom) && r.started.includes("jet.boom")) boom = r.when.get("jet.boom")! - 12; if (Number.isNaN(boom)) loud0 = Math.max(loud0, l); else after = Math.max(after, l); }); return { boom, loud0, after, booms: r.started.filter(q => q === "jet.boom").length }; };
    const f = go(480); expect(f.booms).toBe(1); expect(f.boom).toBeCloseTo(900 * Math.sqrt((480 / SOUND) ** 2 - 1) / 480, 1); expect(f.loud0).toBe(0); expect(f.after).toBeGreaterThan(0.3);
    const slow = go(320); expect(slow.booms).toBe(0); expect(slow.loud0).toBeGreaterThan(0.3);
  });
  it("does without what it can on a phone", () => {
    const r = rig(), s = new JetSound(r.ctx, r.bank, {} as AudioNode, 2, true); r.run(4, dt => s.update(dt, [jet({ z: 200, burner: 1, type: "f15" })], 0, 1.7, 0, side));
    expect(r.made).not.toContain("Delay"); expect(r.live.size).toBe(3);
  });
});

describe("the jet you're flying", () => {
  const at = (o: Partial<JetHeardFrom> = {}): JetHeardFrom => ({ type: "f16", inside: true, far: 0, side: 0, engine: 0.14, running: true, reverse: 0, air: 0, ground: 0, onGround: true, gear: 1, gearMoves: false, flaps: 0, flapsMove: false, spoilers: 0, buffet: 0, scrape: 0, soft: 0, brake: 0, burner: 0, mach: 0, g: 1, ...o });
  const mix = (o: Partial<JetHeardFrom>, b = o.burner ?? 0) => jetMix(at(o), b, emptyJetMix());
  it("winds up from nothing, is quieter from inside, and the air takes over as it goes faster", () => {
    let was = 0; for (let e = 0; e <= 1; e += 0.02) { const m = mix({ engine: e, running: e > 0.05 }); expect(m.spin).toBeGreaterThanOrEqual(was); was = m.spin; }
    const off = mix({ engine: 0, running: false }); expect(off.whine + off.roar + off.hum + off.burner).toBe(0);
    const i = mix({ engine: 1, burner: 1 }), o = mix({ engine: 1, burner: 1, inside: false, far: 26 }); expect(o.burner + o.roar + o.crackle).toBeGreaterThan(2 * (i.burner + i.roar + i.crackle));
    expect(mix({ air: 330 }).wind).toBeGreaterThan(mix({ air: 120 }).wind * 3); expect(mix({ air: 330 }).wind).toBeGreaterThan(mix({ engine: 0.6 }).roar);
  });
  it("shakes when it's pulled hard or stalling, not flying straight", () => {
    expect(mix({ air: 220, g: 1 }).shake).toBe(0); expect(mix({ air: 220, g: 8.5 }).shake).toBeGreaterThan(0.2); expect(mix({ air: 60, buffet: 1 }).shake).toBeGreaterThan(0.3);
  });
  it("comes up over half a second with a thump as its burner's lit, and lets everything go when it's left", () => {
    const r = rig(), s = new OwnJet(r.ctx, r.bank, {} as AudioNode, {} as AudioBuffer); r.run(2, () => s.update(at({ engine: 1 })));
    expect(r.started).not.toContain("jet.light"); r.run(0.25, () => s.update(at({ engine: 1, burner: 1 }))); expect(s.mix.burner).toBeGreaterThan(0.2); expect(s.mix.burner).toBeLessThan(0.6);
    r.run(0.5, () => s.update(at({ engine: 1, burner: 1 }))); expect(s.mix.burner).toBeCloseTo(0.85, 2); expect(r.started.filter(q => q === "jet.light").length).toBe(1);
    r.run(4, () => s.update(null)); expect(r.live.size).toBe(0);
  });
  it("changes engines with the aircraft", () => {
    const r = rig(), s = new OwnJet(r.ctx, r.bank, {} as AudioNode, {} as AudioBuffer); r.run(1, () => s.update(at())); r.run(1, () => s.update(at({ type: "b52" })));
    expect(r.started).toContain("bomber.whine"); expect(r.started).toContain("jet.whine");
  });
});

describe("in the game's sound", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("hears the world's jets and the one you fly, fetches nothing without them, and goes silent when it's paused", async () => {
    const r = rig(), fetched: string[] = [], ears: Record<string, () => void> = {}, gains: { gain: Param }[] = [];
    const ctx = Object.assign(r.ctx as unknown as { currentTime: number }, { sampleRate: 1000, state: "running", destination: {}, addEventListener() {}, resume: () => Promise.resolve(), suspend: () => Promise.resolve(), createBuffer: (_: number, n: number, rate: number) => ({ sampleRate: rate, length: n, numberOfChannels: 1, getChannelData: () => new Float32Array(n) }), decodeAudioData: (_: unknown, ok: (b: unknown) => void) => { ok({ sampleRate: 1000, length: 60000, numberOfChannels: 1, getChannelData: () => new Float32Array(60000) }); return Promise.resolve(); } }) as Record<string, unknown> & { currentTime: number };
    const make = ctx.createGain as () => { gain: Param }; ctx.createGain = () => { const g = make(); gains.push(g); return g; };
    const on = (e: string, f: () => void) => { ears[e] = f; };
    vi.stubGlobal("window", { addEventListener: on, AudioContext: function () { return ctx; }, matchMedia: () => ({ matches: false, addEventListener() {} }) }); vi.stubGlobal("document", { hidden: false, addEventListener: on });
    vi.stubGlobal("fetch", (u: string) => { fetched.push(u.split("/").pop()!.split(".")[0]!); return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }); });
    const { Soundscape } = await import("../src/engine/audio/Soundscape");
    const list: JetHeard[] = [], s = new Soundscape({ roads: [], coastAt: () => 5000, urbanAt: () => 0, floorAt: () => 0, jets: { heard: list } }), cam = new THREE.PerspectiveCamera(); cam.position.y = 1.7;
    const sky = { timeOfDay: 14, now: { wind: 0, windX: 1, windZ: 0, dust: 0 } }, go = async (secs: number, paused = false, own: JetHeardFrom | null = null) => { for (let i = 0; i < secs * 60; i++) { ctx.currentTime += 1 / 60; s.update(1 / 60, cam, sky, paused); s.jet(paused ? null : own); if (i % 20 === 0) await new Promise(q => setTimeout(q, 0)); } };
    ears.pointerdown!(); await go(2); const master = gains[0]!;
    for (const f of ["jet", "bomber", "cockpit"]) expect(fetched).not.toContain(f);
    list.push(jet({ z: 250 })); await go(2); expect(fetched).toContain("jet"); expect(fetched).not.toContain("bomber"); expect(fetched).not.toContain("cockpit");
    await go(1, false, { type: "f16", inside: true, far: 0, side: 0, engine: 1, running: true, reverse: 0, air: 100, ground: 0, onGround: false, gear: 0, gearMoves: false, flaps: 0, flapsMove: false, spoilers: 0, buffet: 0, scrape: 0, soft: 0, brake: 0, burner: 0, mach: 0.3, g: 1 }); expect(fetched).toContain("cockpit");
    expect(master.gain.value).toBeGreaterThan(0.5); await go(0.1, true); expect(master.gain.value).toBe(0); const n = r.made.length; await go(1, true); expect(r.made.length).toBe(n);
  });
});

describe("their recordings", () => {
  const files = ["jet", "bomber", "cockpit"], dir = "public/assets/audio/";
  it("are all there, small, whole loops, and credited", () => {
    const credits = readFileSync(`${dir}CREDITS.md`, "utf8"); let bytes = 0;
    for (const f of files) for (const ext of ["ogg", "m4a"]) { expect(existsSync(`${dir}${f}.${ext}`)).toBe(true); bytes += statSync(`${dir}${f}.${ext}`).size; }
    expect(bytes).toBeLessThan(1.5e6);
    for (const id of [322178, 104883, 187708, 78559, 413312, 668561, 437930, 437922]) expect(credits).toContain(`https://freesound.org/s/${id}/`);
    for (const f of files) expect(credits).toContain(`\`${f}\``);
    for (const v of Object.values(JET_VOICES)) { expect(CLIPS[v.whine]!.whine!.loop).toBe(1); expect(CLIPS[v.roar]!.roar!.loop).toBe(1); }
    for (const k of ["burner", "crackle"]) expect(CLIPS.jet![k]!.loop).toBe(1); for (const k of ["light", "boom"]) expect(CLIPS.jet![k]!.loop).toBeUndefined(); expect(CLIPS.cockpit!.hum!.loop).toBe(1);
  });
});

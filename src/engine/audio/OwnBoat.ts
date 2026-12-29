import type { Bank } from "./bank";
import type { BoatKind } from "../boat/boats";
import { blend, loopsOf, open, voicing, type EngineNote } from "./engineNote";

/** The boat the player's aboard, as it's heard. */
export interface BoatHeardFrom {
  kind: BoatKind;
  /** how far the ear is from its engine (m), and to which side (−1 … 1) */
  far: number; side: number;
  /** its engine: running, its revs 0 … 1, how hard it's asked 0 … 1; how much its drive's got hold of the water (out of it on a crest, it races) */
  running: boolean; revs: number; load: number; wet: number;
  /** m/s, and the most it does; up on the plane 0 … 1; how fast it's turning, rad/s */
  speed: number; top: number; planing: number; turning: number;
  /** somebody else's, going by: the water round it is heard from as far off as it is */ passing?: boolean;
}
export interface BoatMix { engine: number; pipe: number; rush: number; slosh: number; hull: number; wind: number }
/** whose engine: a big four-stroke outboard, a buzzing little one, a jet ski's, and a slow old diesel under the dhow's deck; its idle and most, rpm; how loud, how muffled by the water */
export const BOAT_ENGINES: Record<BoatKind, { note: EngineNote; idle: number; most: number; loud: number; tone: number; pipe: number }> = {
  speedboat: { note: "v6", idle: 900, most: 5700, loud: 0.5, tone: 0.55, pipe: 0.11 }, skiff: { note: "four", idle: 800, most: 5300, loud: 0.42, tone: 0.6, pipe: 0.08 },
  jetski: { note: "mini", idle: 1150, most: 6900, loud: 0.46, tone: 0.7, pipe: 0.13 }, dhow: { note: "diesel", idle: 560, most: 2050, loud: 0.6, tone: 0.42, pipe: 0.17 },
};
const clamp = (x: number): number => Math.min(1, Math.max(0, x));

/** How loud each part of it is (pure: the tests run it). */
export function boatMix(h: BoatHeardFrom, out: BoatMix): BoatMix {
  const e = BOAT_ENGINES[h.kind], near = (7 / Math.max(7, h.far)) ** 0.9, v = h.speed / h.top, w = clamp(h.wet);
  out.engine = h.running ? e.loud * voicing(h.revs, h.load).level * near : 0;
  // (the exhaust's under the water: it bubbles, most of all at rest)
  out.pipe = h.running ? e.pipe * (1 - 0.6 * h.revs) * near * w : 0;
  // (the water going by: a lapping at rest, then the bow's wash, then the long hiss of it off the plane)
  out.rush = 0.3 * clamp(h.speed / 9) ** 1.2 * (0.8 + 0.2 * h.planing) + 0.1 * clamp(h.turning * h.speed / 9);
  out.slosh = 0.11 * (1 - 0.75 * clamp(h.speed / 5));
  out.hull = 0.2 * clamp(h.speed / 6) * (1 - 0.35 * h.planing);
  out.wind = 0.16 * clamp(h.speed / 26) ** 2 * (0.5 + 0.5 * v);
  if (h.passing) { const q = near * near; out.rush *= q; out.slosh *= q; out.hull *= q; out.wind = 0; } return out;
}

/** Its engine out of the recordings the cars have, and the sea round its hull: hiss, shaped; and the thumps, knocks and creaks. */
export class OwnBoat {
  readonly mix: BoatMix = { engine: 0, pipe: 0, rush: 0, slosh: 0, hull: 0, wind: 0 };
  private on: ReturnType<OwnBoat["start"]> | null = null; private readonly part: number[] = []; private clock = 0; private was = 0;
  constructor(private readonly ctx: BaseAudioContext, private readonly bank: Bank, private readonly out: AudioNode, private readonly hiss: AudioBuffer) {}

  update(h: BoatHeardFrom | null): void {
    if (!h) { this.off(); return; }
    if (this.on && this.on.kind !== h.kind) this.off();
    const s = this.on ??= this.start(h.kind), t = this.ctx.currentTime, m = boatMix(h, this.mix), e = BOAT_ENGINES[h.kind], dt = Math.min(0.1, Math.max(0, t - this.was)); this.was = t; this.clock += dt;
    for (const k of Object.keys(m) as (keyof BoatMix)[]) s.g[k].gain.setTargetAtTime(m[k], t, k === "engine" ? 0.05 : 0.14);
    if (!s.loops.length && this.bank.ready(`engine-${e.note}`)) for (const way of ["on", "off"] as const) { const l = loopsOf(e.note, way); s.ways.push(l); s.loops.push(l.keys.map(k => { const g = this.ctx.createGain(); g.gain.value = 0; g.connect(s.g.engine); return { g, src: this.bank.start(`engine-${e.note}`, k, g) }; })); }
    // (out of the water it runs away with itself a little)
    const rpm = (e.idle + (e.most - e.idle) * clamp(h.revs)) * (1 + 0.12 * (1 - clamp(h.wet)) * h.load) * (1 + 0.012 * Math.sin(this.clock * 7.3) * (1 - h.revs)), o = open(h.load);
    s.loops.forEach((way, i) => { const l = s.ways[i]!, k = i ? 1 - o : o; blend(l.rpm, rpm, this.part, l.meets); way.forEach((x, j) => { x.g.gain.setTargetAtTime((this.part[j] ?? 0) * Math.sqrt(k), t, 0.05); x.src?.playbackRate.setTargetAtTime(rpm / l.rpm[j]!, t, 0.05); }); });
    s.tone.frequency.setTargetAtTime(voicing(h.revs, h.load).tone * e.tone * (h.wet < 0.5 ? 1.5 : 1) / (1 + h.far / 60), t, 0.08); s.pan?.pan.setTargetAtTime(h.side * 0.4, t, 0.12);
    s.bubble.frequency.setTargetAtTime(180 + 260 * h.revs, t, 0.1); s.beat.frequency.setTargetAtTime(h.kind === "dhow" ? 4.6 + 9 * h.revs : 8 + 14 * h.revs, t, 0.1); s.wash.frequency.setTargetAtTime(420 + 130 * Math.min(22, h.speed), t, 0.15); s.lap.gain.setTargetAtTime(0.5 + 0.5 * Math.sin(this.clock * 1.9) * Math.sin(this.clock * 0.83 + 1), t, 0.1);
  }
  /** down on the water (`k` 0 … 1), against a pier or another boat, a foot on the boards, the engine caught or shut off */
  struck(what: "slam" | "knock" | "step" | "start" | "stop", k: number): void {
    if (what === "step") { this.thump(0.1 + 0.08 * k, 96, 0.07); return; } if (what === "slam") { this.thump(0.2 + 0.5 * k, 58, 0.16 + 0.1 * k); this.wet(0.12 + 0.3 * k, 0.35 + 0.4 * k); return; }
    if (what === "knock") { this.thump(0.2 + 0.4 * k, 82, 0.14); this.thump(0.1 + 0.2 * k, 170, 0.06); } if (what === "start") this.thump(0.12, 60, 0.2);
  }

  private thump(loud: number, hz: number, secs: number): void { const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = this.ctx.currentTime; o.frequency.setValueAtTime(hz * 1.6, t); o.frequency.exponentialRampToValueAtTime(hz * 0.8, t + secs); g.gain.setValueAtTime(loud, t); g.gain.setTargetAtTime(0, t + 0.012, secs / 2.4); o.connect(g).connect(this.out); o.start(); o.stop(t + secs * 3); }
  /** a slap of water, thrown out and falling back */
  private wet(loud: number, secs: number): void { const b = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain(), t = this.ctx.currentTime; b.buffer = this.hiss; b.loop = true; f.type = "bandpass"; f.Q.value = 0.5; f.frequency.setValueAtTime(900, t); f.frequency.setTargetAtTime(2600, t + 0.05, secs / 2); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.02); g.gain.setTargetAtTime(0, t + 0.05, secs / 2.5); b.connect(f).connect(g).connect(this.out); b.start(t, Math.random() * 0.5); b.stop(t + secs * 3); }

  private start(kind: BoatKind) {
    const c = this.ctx, all = c.createGain(), pan = c.createStereoPanner ? c.createStereoPanner() : null, tone = c.createBiquadFilter(), t = c.currentTime; this.was = t; all.gain.setValueAtTime(0.0001, t); all.gain.setTargetAtTime(1, t, 0.35); all.connect(this.out);
    tone.type = "lowpass"; tone.Q.value = 0.4; tone.frequency.value = 1200; if (pan) tone.connect(pan).connect(all); else tone.connect(all);
    const gain = (to: AudioNode) => { const g = c.createGain(); g.gain.value = 0; g.connect(to); return g; }, g: Record<keyof BoatMix, GainNode> = { engine: gain(tone), pipe: gain(all), rush: gain(all), slosh: gain(all), hull: gain(all), wind: gain(all) }, stop: AudioScheduledSourceNode[] = [];
    const air = (type: BiquadFilterType, hz: number, q: number, to: AudioNode, rate: number) => { const b = c.createBufferSource(), f = c.createBiquadFilter(); b.buffer = this.hiss; b.loop = true; b.playbackRate.value = rate; f.type = type; f.frequency.value = hz; f.Q.value = q; b.connect(f).connect(to); b.start(t, rate * 0.4); stop.push(b); return f; };
    // (the exhaust's bubbles: hiss, low, coming in beats)
    const beats = gain(g.pipe), beat = c.createOscillator(), deep = c.createGain(); beats.gain.value = 0.55; beat.frequency.value = 8; deep.gain.value = 0.45; beat.connect(deep).connect(beats.gain); beat.start(); stop.push(beat); const bubble = air("bandpass", 200, 1.1, beats, 0.9);
    const lap = gain(g.slosh); const wash = air("lowpass", 900, 0.3, g.rush, 1); air("bandpass", 520, 0.7, lap, 0.77); air("lowpass", 130, 0.8, g.hull, 0.62); air("highpass", 1500, 0.3, g.wind, 0.95);
    return { kind, all, pan, tone, g, bubble, beat, wash, lap, stop, ways: [] as ReturnType<typeof loopsOf>[], loops: [] as { g: GainNode; src: AudioBufferSourceNode | null }[][] };
  }
  private off(): void {
    const s = this.on; if (!s) return; this.on = null; const t = this.ctx.currentTime; s.all.gain.cancelScheduledValues(t); s.all.gain.setTargetAtTime(0, t, 0.3); for (const n of [...s.stop, ...s.loops.flat().map(l => l.src)]) n?.stop(t + 1.8); setTimeout(() => s.all.disconnect(), 2200);
  }
}

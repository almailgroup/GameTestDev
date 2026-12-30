import { airCut } from "./JetSound";

/**
 * The flown jet's weapons and what they do at the firing range, all made here from noise (no recordings): the cannon's rip, a bolt letting
 * go, a missile's rush as it lights, and the crump, late by its distance and duller the further off, that rolls on over the desert.
 */
const SPEED = 343, LONG = 5;
const clamp = (x: number): number => Math.min(1, Math.max(0, x));
function make(ctx: BaseAudioContext, secs: number, seed: number, f: (t: number, white: number, low: number, deep: number) => number): AudioBuffer {
  const r = ctx.sampleRate, b = ctx.createBuffer(1, Math.round(secs * r), r), x = b.getChannelData(0), k1 = 1 - Math.exp(-2 * Math.PI * 900 / r), k2 = 1 - Math.exp(-2 * Math.PI * 70 / r); let s = seed >>> 0, low = 0, deep = 0, top = 1e-6;
  for (let i = 0; i < x.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; const w = s / 2147483648 - 1; low += (w - low) * k1; deep += (w - deep) * k2; const v = f(i / r, w, low, deep); x[i] = v; top = Math.max(top, Math.abs(v)); }
  for (let i = 0; i < x.length; i++) x[i]! /= top; return b;
}
export class RangeSound {
  private gun: { src: AudioBufferSourceNode; gain: GainNode; rate: number } | null = null; private kept: Record<string, AudioBuffer> = {};
  constructor(private readonly ctx: AudioContext, private readonly out: AudioNode) {}
  private get(k: "gun" | "crump" | "rush" | "bolt"): AudioBuffer {
    return this.kept[k] ??= k === "gun" ? make(this.ctx, 0.5, 7, (t, w, l) => { const p = (t * 100) % 1; return (l * 2.4 + w * 0.35) * Math.exp(-p * 5.5) + Math.sin(2 * Math.PI * 100 * t) * 0.22; })
      : k === "crump" ? make(this.ctx, LONG, 3, (t, w, l, d) => w * 0.5 * Math.exp(-t * 45) + l * 2.2 * Math.exp(-t * 7) + d * 13 * Math.min(1, t * 60) * Math.exp(-t * 2.1) + d * 5 * Math.min(1, t * 1.5) * Math.exp(-t * 0.95) * (0.7 + 0.3 * Math.sin(t * 9 + Math.sin(t * 4))) * clamp((LONG - t) * 2))
        : k === "rush" ? make(this.ctx, 2.4, 11, (t, w, l) => (w * 0.35 + l * 1.7) * clamp(t * 14) * Math.exp(-t * 1.9) * clamp((2.4 - t) * 4)) : make(this.ctx, 0.35, 5, (t, _w, l, d) => l * 2 * Math.exp(-t * 60) + d * 8 * Math.exp(-t * 16));
  }
  /** the cannon, from where you sit: `rate` shells a second */
  cannon(on: boolean, rate: number): void {
    const { ctx } = this, t = ctx.currentTime; if (this.gun) { const g = this.gun; g.gain.gain.setTargetAtTime(0, t, 0.03); g.src.stop(t + 0.3); this.gun = null; } if (!on) return;
    const src = ctx.createBufferSource(), gain = ctx.createGain(); src.buffer = this.get("gun"); src.loop = true; src.playbackRate.value = rate / 100; gain.gain.setValueAtTime(0, t); gain.gain.setTargetAtTime(0.42, t, 0.012); src.connect(gain).connect(this.out); src.start(); this.gun = { src, gain, rate };
  }
  private once(b: AudioBuffer, loud: number, cut: number, pan: number, late: number, rate = 1): void {
    const { ctx } = this, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); src.buffer = b; src.playbackRate.value = rate; f.type = "lowpass"; f.Q.value = 0.3; f.frequency.value = cut; g.gain.value = loud;
    src.connect(f).connect(g); if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(this.out); } else g.connect(this.out); src.start(ctx.currentTime + late);
  }
  let(rocket: boolean): void { this.once(this.get("bolt"), 0.5, 4000, 0, 0); if (rocket) this.once(this.get("rush"), 0.5, 6000, 0, 0.35); }
  /** something's gone off, `d` m away: `k` how big */
  blast(d: number, pan: number, k: number): void { if (d > 9000) return; this.once(this.get("crump"), 0.95 * (0.5 + 0.3 * Math.min(1.7, k)) * Math.min(1, (260 / Math.max(260, d)) ** 0.55) * clamp((9000 - d) / 2000), Math.min(9000, airCut(d) * 1.5), pan * 0.8, d / SPEED, (0.92 + Math.random() * 0.14) * (k < 1.3 ? 1.2 : 1)); }
}

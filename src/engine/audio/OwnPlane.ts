import type { Bank } from "./bank";

/** The plane the player's flying, as it's heard. */
export interface PlaneHeardFrom {
  /** seen from inside; how far the eye is from the engines (m), and to which side (−1 … 1) */
  inside: boolean; far: number; side: number;
  /** engines' speed and lever 0 … 1, reverse, through the air (m/s, sea-level), over the ground (m/s) */
  engine: number; running: boolean; reverse: number; air: number; ground: number; onGround: boolean;
  /** gear 0 up … 1 down and moving; flaps and spoilers 0 … 1; flaps moving; buffet, scraping, off the paving 0 … 1 */
  gear: number; gearMoves: boolean; flaps: number; flapsMove: boolean; spoilers: number; buffet: number; scrape: number; soft: number; brake: number;
}
export interface PlaneMix { whine: number; roar: number; wind: number; rush: number; roll: number; motor: number; shake: number }
export const clamp = (x: number): number => Math.min(1, Math.max(0, x)), sq = (x: number): number => x * x;

/** How loud each part of it is (pure: the tests run it). */
export function planeMix(h: PlaneHeardFrom, out: PlaneMix): PlaneMix {
  const e = h.running || h.engine > 0.02 ? clamp(h.engine) : 0, near = h.inside ? 1 : (60 / Math.max(60, h.far)) ** 0.8, q = sq(Math.min(1.25, h.air / 150));
  out.whine = (h.inside ? 0.1 : 0.42) * Math.sqrt(e) * near * (1 - 0.45 * e);
  out.roar = (h.inside ? 0.2 : 0.62) * (0.06 + e ** 1.6 + 0.5 * h.reverse * e) * (e > 0 ? 1 : 0) * near;
  // (the air going by: the loudest thing on a flight deck once it's fast; what hangs out in it adds its own rush)
  out.wind = (h.inside ? 0.34 : 0.2) * q;
  out.rush = (h.inside ? 0.2 : 0.26) * q * (0.65 * h.gear + 0.5 * h.flaps + 0.75 * h.spoilers) * near;
  out.roll = h.onGround ? (h.inside ? 0.34 : 0.26) * clamp(h.ground / 70) ** 0.8 * (1 + 0.8 * h.soft) * near + 0.3 * h.scrape * clamp(h.ground / 20) : 0;
  out.motor = (h.gearMoves ? 0.055 : 0) + (h.flapsMove ? 0.032 : 0); if (!h.inside) out.motor *= 0.35 * near;
  out.shake = 0.32 * h.buffet;
  return out;
}

/** Its engines, the air, the wheels and the motors: loops, always the same few, faded by what it's doing; and the bumps, clunks and chirps. */
export class OwnPlane {
  readonly mix: PlaneMix = { whine: 0, roar: 0, wind: 0, rush: 0, roll: 0, motor: 0, shake: 0 };
  protected on: { all: GainNode; shell: BiquadFilterNode; pan: StereoPannerNode | null; g: Record<keyof PlaneMix, GainNode>; windTone: BiquadFilterNode; motorNote: OscillatorNode; whine: AudioBufferSourceNode | null; roar: AudioBufferSourceNode | null; roll: AudioBufferSourceNode | null; stop: AudioScheduledSourceNode[] } | null = null;
  protected gearWas = -1;
  constructor(protected readonly ctx: BaseAudioContext, protected readonly bank: Bank, protected readonly out: AudioNode, protected readonly hiss: AudioBuffer) {}

  update(h: PlaneHeardFrom | null): void {
    if (!h) { this.off(); return; }
    const s = this.on ??= this.start(), t = this.ctx.currentTime, m = planeMix(h, this.mix);
    s.whine ??= this.bank.start("plane", "whine", s.g.whine, { from: 0.2 }); s.roar ??= this.bank.start("plane", "roar", s.g.roar, { from: 0.5 }); s.roll ??= this.bank.start("car", "roll", s.g.roll, { from: 0.3 });
    for (const k of Object.keys(m) as (keyof PlaneMix)[]) s.g[k].gain.setTargetAtTime(m[k], t, k === "motor" ? 0.06 : 0.14);
    s.whine?.playbackRate.setTargetAtTime(0.62 + 0.72 * h.engine, t, 0.15); s.roar?.playbackRate.setTargetAtTime(0.7 + 0.34 * h.engine, t, 0.15); s.roll?.playbackRate.setTargetAtTime(0.45 + 0.5 * clamp(h.ground / 85), t, 0.15);
    s.windTone.frequency.setTargetAtTime(260 + 5.2 * h.air, t, 0.2); s.motorNote.frequency.setTargetAtTime(h.gearMoves ? 148 : 205, t, 0.08);
    s.shell.frequency.setTargetAtTime(h.inside ? 1900 : 260 + 15000 * Math.exp(-h.far / 700), t, 0.12); s.pan?.pan.setTargetAtTime(h.inside ? 0 : h.side * 0.5, t, 0.12);
    this.clunk(h);
  }
  /** (the gear home, or locked down: a clunk under the floor) */
  protected clunk(h: PlaneHeardFrom): void { const g = h.gearMoves ? 2 : h.gear > 0.5 ? 1 : 0; if (this.gearWas === 2 && g !== 2) this.thump(0.34, 52, 0.16); this.gearWas = g; }

  /** The wheels meet the ground, `sink` m/s down: the chirp of the tyres spinning up, and the weight coming on. */
  touch(sink: number, speed: number): void {
    if (!this.on) return; const k = clamp(sink / 4), g = this.ctx.createGain(), t = this.ctx.currentTime; g.gain.setValueAtTime((0.1 + 0.2 * k) * clamp(speed / 50), t); g.gain.setTargetAtTime(0, t + 0.16, 0.07); g.connect(this.on.shell);
    this.bank.start("car", "squeal", g, { rate: 0.72 })?.stop(t + 0.6); this.thump(0.22 + 0.6 * k, 46, 0.22 + 0.2 * k); if (sink > 2.4) this.bank.start("car", "knock", this.on.shell, { rate: 0.55 });
  }
  struck(): void { if (!this.on) return; this.thump(0.9, 40, 0.7); this.bank.start("car", "smash", this.on.shell, { rate: 0.6 }); }
  /** a switch or a lever's detent */
  click(): void { if (!this.on) return; const b = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain(), t = this.ctx.currentTime; b.buffer = this.hiss; f.type = "bandpass"; f.frequency.value = 1500; f.Q.value = 1.6; g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05); b.connect(f).connect(g).connect(this.on.all); b.start(t, 0.3); b.stop(t + 0.07); }

  protected thump(loud: number, hz: number, secs: number): void { const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = this.ctx.currentTime; o.frequency.setValueAtTime(hz * 1.7, t); o.frequency.exponentialRampToValueAtTime(hz * 0.8, t + secs); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + secs + 0.1); o.connect(g).connect(this.on!.all); o.start(t); o.stop(t + secs + 0.15); }

  protected start(): NonNullable<OwnPlane["on"]> {
    const c = this.ctx, all = c.createGain(), shell = c.createBiquadFilter(), pan = c.createStereoPanner ? c.createStereoPanner() : null, t = c.currentTime; all.gain.setValueAtTime(0.0001, t); all.gain.setTargetAtTime(1, t, 0.5);
    shell.type = "lowpass"; shell.Q.value = 0.3; shell.frequency.value = 9000; if (pan) shell.connect(pan).connect(all); else shell.connect(all); all.connect(this.out);
    const gain = (to: AudioNode) => { const g = c.createGain(); g.gain.value = 0; g.connect(to); return g; }, g = { whine: gain(shell), roar: gain(shell), wind: gain(all), rush: gain(all), roll: gain(shell), motor: gain(all), shake: gain(all) }, stop: AudioScheduledSourceNode[] = [];
    // (the air: hiss through a filter that opens with the speed; what hangs out in it, a lower one; the buffet, the lowest)
    const air = (type: BiquadFilterType, hz: number, q: number, to: AudioNode, rate: number, trim: number) => { const b = c.createBufferSource(), f = c.createBiquadFilter(), v = c.createGain(); b.buffer = this.hiss; b.loop = true; b.playbackRate.value = rate; f.type = type; f.frequency.value = hz; f.Q.value = q; v.gain.value = trim; b.connect(f).connect(v).connect(to); b.start(); stop.push(b); return f; };
    const windTone = air("lowpass", 500, 0.4, g.wind, 1, 1); air("bandpass", 210, 0.5, g.rush, 0.83, 1.6); air("lowpass", 46, 1.2, g.shake, 0.6, 3.2);
    const motorNote = c.createOscillator(), soft = c.createBiquadFilter(); motorNote.type = "sawtooth"; motorNote.frequency.value = 148; soft.type = "lowpass"; soft.frequency.value = 620; motorNote.connect(soft).connect(g.motor); motorNote.start(); stop.push(motorNote);
    return { all, shell, pan, g, windTone, motorNote, whine: null, roar: null, roll: null, stop };
  }
  protected off(): void {
    const s = this.on; if (!s) return; this.on = null; this.gearWas = -1; const t = this.ctx.currentTime; s.all.gain.cancelScheduledValues(t); s.all.gain.setTargetAtTime(0, t, 0.4);
    for (const n of [...s.stop, s.whine, s.roar, s.roll]) n?.stop(t + 2.2); setTimeout(() => s.all.disconnect(), 2600);
  }
}

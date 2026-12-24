import type { Bank } from "./bank";

/** a plane with its engines running: where it is (its height too), how hard they're working (0 … 1), and whether it's in the air */
export interface PlaneNear { id: number; x: number; y: number; z: number; thrust: number; speed: number; airborne: boolean }
interface Voice { id: number; whine: AudioBufferSourceNode | null; roar: AudioBufferSourceNode | null; whineGain: GainNode; roarGain: GainNode; far: BiquadFilterNode; pan: StereoPannerNode | null; d: number; shift: number }

/** how loud a plane is, `d` metres off: its whine (heard close by, taxiing) and its roar (from miles away) */
export function planeLoudness(thrust: number, d: number): { whine: number; roar: number } {
  const far = 1 - Math.min(1, Math.max(0, (d - 5000) / 3000));
  return { whine: 0.62 * Math.min(1, thrust * 4) * (45 / Math.max(45, d)) ** 1.25 * far, roar: 1.5 * thrust ** 1.7 * (110 / Math.max(110, d)) ** 0.95 * far };
}

/**
 * The jets: the few loudest where you are, each a taxiing engine's whine and, as its power comes on, its
 * roar. The far ones are only the low rumble of it, as the air lets through.
 */
export class PlaneSound {
  private readonly voices: Voice[] = [];
  constructor(private readonly ctx: BaseAudioContext, private readonly bank: Bank, private readonly out: AudioNode, private readonly most: number) {}

  update(dt: number, planes: readonly PlaneNear[], x: number, y: number, z: number, panOf: (x: number, z: number) => number): void {
    const loud = planes.map(p => { const d = Math.hypot(p.x - x, p.y - y, p.z - z), l = planeLoudness(p.thrust, d); return { p, d, l, sum: (l.whine + l.roar) * (this.voices.some(v => v.id === p.id) ? 1.3 : 1) }; }).filter(e => e.sum > 0.004).sort((a, b) => b.sum - a.sum).slice(0, this.most);
    const t = this.ctx.currentTime;
    for (let i = this.voices.length; i--;) if (!loud.some(e => e.p.id === this.voices[i]!.id)) { this.drop(this.voices[i]!, t); this.voices.splice(i, 1); }
    for (const { p, d, l } of loud) {
      const v = this.voices.find(q => q.id === p.id) ?? this.take(p.id, d), closing = dt > 0 ? Math.max(-110, Math.min(110, (v.d - d) / dt)) : 0;
      v.d = d; v.shift += (343 / (343 - closing) - v.shift) * (1 - Math.exp(-dt * 2.5));
      v.whine ??= this.bank.start("plane", "whine", v.whineGain, { from: p.id * 0.37 % 1 }); v.roar ??= this.bank.start("plane", "roar", v.roarGain, { from: p.id * 0.61 % 1 });
      v.whineGain.gain.setTargetAtTime(l.whine, t, 0.25); v.roarGain.gain.setTargetAtTime(l.roar, t, 0.25);
      v.whine?.playbackRate.setTargetAtTime((0.82 + 0.5 * p.thrust) * v.shift, t, 0.2); v.roar?.playbackRate.setTargetAtTime((0.78 + 0.26 * p.thrust) * v.shift, t, 0.2);
      v.far.frequency.setTargetAtTime(260 + 13000 * Math.exp(-d / 420), t, 0.25);
      v.pan?.pan.setTargetAtTime(panOf(p.x, p.z), t, 0.12);
    }
  }
  get count(): number { return this.voices.length; }

  private take(id: number, d: number): Voice {
    const { ctx } = this, whineGain = ctx.createGain(), roarGain = ctx.createGain(), far = ctx.createBiquadFilter(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    whineGain.gain.value = roarGain.gain.value = 0; far.type = "lowpass"; far.Q.value = 0.2; whineGain.connect(far); roarGain.connect(far);
    if (pan) far.connect(pan).connect(this.out); else far.connect(this.out);
    const v: Voice = { id, whine: null, roar: null, whineGain, roarGain, far, pan, d, shift: 1 }; this.voices.push(v); return v;
  }
  private drop(v: Voice, t: number): void {
    for (const g of [v.whineGain, v.roarGain]) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.4); }
    v.whine?.stop(t + 2.4); v.roar?.stop(t + 2.4); setTimeout(() => (v.pan ?? v.far).disconnect(), 2800);
  }
}

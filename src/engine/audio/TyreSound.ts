import type { Bank } from "./bank";

/**
 * The tyres of the car you drive, from recordings: their roll on tarmac, rising with speed; the crunch
 * of loose ground; the squeal of a tread really sliding over dry tarmac, its pitch and strength from
 * how fast it's rubbing (Vehicle.contact), so a tyre that grips says nothing; and, from noise, the
 * rush of air at speed.
 */
export interface TyreHeard { speed: number; slide: number; loose: number; wet: number; pan: number; near: number }

/** how loud each part is and how the squeal's pitched, for what the tyres are doing (0 … 1 each, Hz). Tested on its own. */
export function tyreLevels(h: TyreHeard): { roll: number; crunch: number; squeal: number; pitch: number } {
  const v = Math.max(0, h.speed), hard = 1 - h.loose;
  const roll = Math.min(1, v / 38) ** 1.3 * (0.35 + 0.65 * hard) * (1 + 0.6 * h.wet);
  const crunch = h.loose * Math.min(1, v / 14 + h.slide * 0.05);
  // (nothing under a metre a second of rub; rain greases it)
  const s = Math.min(1, Math.max(0, h.slide - 1) / 5);
  return { roll: roll * h.near, crunch: crunch * h.near, squeal: hard * s ** 0.7 * (1 - 0.85 * h.wet) * h.near, pitch: 560 + 300 * s + Math.min(120, v * 4) };
}

/** the pitch the recorded squeal is at, Hz */
const SQUEAL = 760;

export class TyreSound {
  private readonly parts: Record<"roll" | "gravel" | "squeal", { gain: GainNode; src: AudioBufferSourceNode | null }>;
  private readonly rush: GainNode;
  private readonly rushTone: BiquadFilterNode;
  private readonly pan: StereoPannerNode | null;

  constructor(private readonly ctx: BaseAudioContext, private readonly bank: Bank, out: AudioNode, noise: AudioNode) {
    this.pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const to: AudioNode = this.pan ?? out;
    this.pan?.connect(out);
    const part = () => { const gain = ctx.createGain(); gain.gain.value = 0; gain.connect(to); return { gain, src: null }; };
    this.parts = { roll: part(), gravel: part(), squeal: part() };
    this.rush = ctx.createGain();
    this.rush.gain.value = 0;
    this.rushTone = ctx.createBiquadFilter();
    this.rushTone.type = "bandpass"; this.rushTone.frequency.value = 500; this.rushTone.Q.value = 0.4;
    noise.connect(this.rushTone).connect(this.rush).connect(to);
  }

  /** What they're doing now (a few times a second is enough). */
  set(h: TyreHeard): void {
    const l = tyreLevels(h), t = this.ctx.currentTime, v = Math.max(0, h.speed);
    const play = (key: "roll" | "gravel" | "squeal", loud: number, rate: number, tc: number) => {
      const p = this.parts[key];
      if (loud > 0.001) p.src ??= this.bank.start("car", key, p.gain);
      p.gain.gain.setTargetAtTime(loud, t, tc);
      p.src?.playbackRate.setTargetAtTime(rate, t, 0.08);
    };
    play("roll", l.roll * 0.42, 0.72 + Math.min(0.55, v / 70), 0.12);
    play("gravel", l.crunch * 0.9, 0.8 + Math.min(0.5, v / 45), 0.1);
    play("squeal", l.squeal * 0.55, l.pitch / SQUEAL, l.squeal > 0 ? 0.04 : 0.09);
    this.rush.gain.setTargetAtTime(Math.min(1, v / 50) ** 2.2 * 0.38 * h.near, t, 0.2);
    this.rushTone.frequency.setTargetAtTime(350 + 9 * v, t, 0.2);
    this.pan?.pan.setTargetAtTime(h.pan * 0.6, t, 0.1);
  }
}

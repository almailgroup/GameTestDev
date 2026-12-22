/**
 * The tyres of the car you drive, made from noise and two oscillators (no recordings): their roll on
 * tarmac, rising with speed; the rush and crunch of loose ground; and the squeal of a tread really
 * sliding over dry tarmac, its pitch and strength from how fast it's rubbing (Vehicle.contact), so a
 * tyre that grips says nothing.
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

export class TyreSound {
  private readonly roll: GainNode;
  private readonly rollTone: BiquadFilterNode;
  private readonly crunch: GainNode;
  private readonly squeal: GainNode;
  private readonly oscs: OscillatorNode[] = [];
  private readonly pan: StereoPannerNode | null;

  constructor(private readonly ctx: AudioContext, out: AudioNode, noise: AudioNode) {
    this.pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const to: AudioNode = this.pan ?? out;
    this.pan?.connect(out);
    const band = (type: BiquadFilterType, f: number, q: number): [BiquadFilterNode, GainNode] => {
      const b = ctx.createBiquadFilter(), g = ctx.createGain();
      b.type = type; b.frequency.value = f; b.Q.value = q;
      g.gain.value = 0;
      noise.connect(b).connect(g).connect(to);
      return [b, g];
    };
    [this.rollTone, this.roll] = band("bandpass", 480, 0.7);
    [, this.crunch] = band("lowpass", 900, 0.6);
    // the squeal: two rough notes close together, their pitch shaken by the noise
    this.squeal = ctx.createGain();
    this.squeal.gain.value = 0;
    const tone = ctx.createBiquadFilter(), shake = ctx.createGain();
    tone.type = "bandpass"; tone.frequency.value = 1100; tone.Q.value = 1.1;
    shake.gain.value = 90;
    noise.connect(shake);
    for (const k of [1, 1.045]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth"; o.frequency.value = 640 * k;
      shake.connect(o.frequency);
      o.connect(tone);
      o.start();
      this.oscs.push(o);
    }
    tone.connect(this.squeal).connect(to);
  }

  /** What they're doing now (a few times a second is enough). */
  set(h: TyreHeard): void {
    const l = tyreLevels(h), t = this.ctx.currentTime;
    this.roll.gain.setTargetAtTime(l.roll * 0.5, t, 0.12);
    this.rollTone.frequency.setTargetAtTime(380 + 14 * h.speed, t, 0.2);
    this.crunch.gain.setTargetAtTime(l.crunch * 0.7, t, 0.1);
    this.squeal.gain.setTargetAtTime(l.squeal * 0.1, t, l.squeal > 0 ? 0.04 : 0.09);
    this.oscs.forEach((o, i) => o.frequency.setTargetAtTime(l.pitch * (i ? 1.045 : 1), t, 0.06));
    this.pan?.pan.setTargetAtTime(h.pan * 0.6, t, 0.1);
  }
}

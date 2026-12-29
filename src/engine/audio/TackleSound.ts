/**
 * What fishing sounds like, made here from hiss and tones: the reel's soft clicks as it's wound, faster the quicker it goes; the harsher
 * rattle of its drag as a fish takes line; the line's thin hum when it's near its limit; the rod swishing over, the float dropping in, the
 * strike, a fish thrashing at the top, and the ice as one's laid on it.
 */
export interface TackleHeard { winds: number; gives: number; strain: number; tension: number }
export interface TackleMix { wind: number; drag: number; hum: number; hz: number; clicks: number; rattle: number }
const clamp = (x: number): number => Math.min(1, Math.max(0, x));
/** How loud each part of it is, and how fast it goes (pure: the tests run it). */
export function tackleMix(h: TackleHeard, near: number, out: TackleMix): TackleMix {
  out.clicks = 0.55 + 0.75 * clamp(h.winds / 1.6) + 0.5 * clamp((h.winds - 1.6) / 5); out.wind = 0.1 * clamp(h.winds / 0.35) * near; out.rattle = 0.6 + 0.9 * clamp(h.gives / 3); out.drag = 0.2 * clamp(h.gives / 0.5) * near; out.hum = 0.03 * clamp((h.strain - 0.25) / 0.6) * near; out.hz = 330 + 5 * h.tension; return out;
}
/** a loop of clicks, `every` s apart, each `long` s of dying hiss with a ring at `hz` */
function clicks(ctx: BaseAudioContext, n: number, every: number, long: number, hz: number, uneven: number): AudioBuffer {
  const r = ctx.sampleRate, b = ctx.createBuffer(1, Math.round(n * every * r), r), d = b.getChannelData(0); let s = 1234567; const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) { const at = Math.round((i + uneven * (rnd() - 0.5)) * every * r + 0.1 * every * r), loud = 0.75 + 0.25 * rnd(), f = hz * (0.94 + 0.12 * rnd()); for (let j = 0; j < long * r; j++) { const t = j / r, k = at + j; if (k >= 0 && k < d.length) d[k]! += loud * Math.exp(-t / (long * 0.2)) * (0.5 * (rnd() * 2 - 1) + 0.5 * Math.sin(2 * Math.PI * f * t)); } }
  return b;
}
export class TackleSound {
  private readonly mix: TackleMix = { wind: 0, drag: 0, hum: 0, hz: 330, clicks: 1, rattle: 1 }; private on: ReturnType<TackleSound["start"]> | null = null;
  constructor(private readonly ctx: BaseAudioContext, private readonly out: AudioNode, private readonly hiss: AudioBuffer) {}
  update(h: TackleHeard | null, near: number): void {
    const t = this.ctx.currentTime; if (!h) { const s = this.on; if (s) { this.on = null; for (const g of s.gains) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.06); } for (const n of s.going) n.stop(t + 0.5); } return; }
    const s = this.on ??= this.start(), m = tackleMix(h, near, this.mix); s.wind.gain.setTargetAtTime(m.wind, t, 0.05); s.drag.gain.setTargetAtTime(m.drag, t, 0.03); s.hum.gain.setTargetAtTime(m.hum, t, 0.12); s.clicks.playbackRate.setTargetAtTime(m.clicks, t, 0.08); s.rattle.playbackRate.setTargetAtTime(m.rattle, t, 0.05); s.tone.frequency.setTargetAtTime(m.hz, t, 0.1);
  }
  private static readonly made = new WeakMap<BaseAudioContext, { soft: AudioBuffer; hard: AudioBuffer }>();
  private start() {
    const c = this.ctx; let b = TackleSound.made.get(c); if (!b) TackleSound.made.set(c, (b = { soft: clicks(c, 24, 0.052, 0.012, 2900, 0.12), hard: clicks(c, 48, 0.0165, 0.009, 2100, 0.2) })); const gain = (): GainNode => { const g = c.createGain(); g.gain.value = 0; g.connect(this.out); return g; }, loop = (buf: AudioBuffer, g: GainNode): AudioBufferSourceNode => { const n = c.createBufferSource(); n.buffer = buf; n.loop = true; n.connect(g); n.start(); return n; };
    const wind = gain(), drag = gain(), hum = gain(), tone = c.createOscillator(); tone.type = "triangle"; tone.frequency.value = 330; tone.connect(hum); tone.start(); const l = loop(b.soft, wind), r = loop(b.hard, drag); return { wind, drag, hum, gains: [wind, drag, hum], clicks: l, rattle: r, tone, going: [l, r, tone] as AudioScheduledSourceNode[] };
  }
  /** once: `k` 0 … 1 how much of it, `near` how loud it comes across */
  did(what: string, k: number, near: number): void {
    const air = (type: BiquadFilterType, from: number, to: number, q: number, loud: number, up: number, secs: number, wait = 0): void => { const c = this.ctx, b = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + wait; b.buffer = this.hiss; b.loop = true; b.loopStart = Math.random() * 0.5; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + secs); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud * near, t + up); g.gain.exponentialRampToValueAtTime(0.0001, t + secs); b.connect(f).connect(g).connect(this.out); b.start(t, b.loopStart); b.stop(t + secs + 0.05); };
    const drop = (hz: number, to: number, loud: number, secs: number, wait = 0): void => { const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + wait; o.frequency.setValueAtTime(hz, t); o.frequency.exponentialRampToValueAtTime(to, t + secs); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud * near, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + secs); o.connect(g).connect(this.out); o.start(t); o.stop(t + secs + 0.05); };
    switch (what) {
      case "whoosh": air("bandpass", 700, 2600, 1.1, 0.34, 0.09, 0.3, 0.05); air("bandpass", 5200, 3400, 3, 0.07, 0.2, 1.3, 0.2); break;
      case "draw": for (let i = 0; i < 4; i++) { air("bandpass", 1900 + i * 260, 1500, 3, 0.12, 0.004, 0.05, i * 0.15); drop(620 + i * 90, 420, 0.05, 0.05, i * 0.15); } break;
      case "plop": drop(300, 760, 0.16, 0.1); air("bandpass", 1500, 700, 0.8, 0.09, 0.01, 0.22, 0.02); break;
      case "nibble": drop(420, 640, 0.035, 0.06); break;
      case "take": drop(260, 150, 0.17, 0.16); air("lowpass", 900, 300, 0.6, 0.16, 0.01, 0.35); break;
      case "set": air("bandpass", 900, 2400, 1.4, 0.2, 0.05, 0.16); break;
      case "broke": air("highpass", 2600, 1800, 0.7, 0.3, 0.001, 0.07); drop(880, 210, 0.12, 0.13); break;
      case "keep": for (let i = 0; i < 5; i++) air("bandpass", 3400 + 700 * Math.random(), 2500, 2.5, 0.08, 0.002, 0.06, 0.03 * i + 0.03 * Math.random()); drop(150, 80, 0.12, 0.1); break;
      default: void k;
    }
  }
}

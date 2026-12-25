/**
 * What the phone and the car's speakers play, and the phone's own small sounds. The pieces are
 * streamed as files are (nothing's fetched till one's played); out of the phone in your hand they're
 * thin and quiet, as a phone's speaker is, and full in the car. The sounds are a few made notes.
 */
export interface Loudness { on: boolean; volume: number }
/** each sound's notes: [Hz, when, s, how long, s, how loud] */
const SOUNDS: Record<"notice" | "ring" | "paid" | "message", [number, number, number, number][]> = {
  notice: [[880, 0, 0.16, 0.5], [1318.5, 0.09, 0.32, 0.45]],
  message: [[1174.7, 0, 0.1, 0.5], [1568, 0.07, 0.2, 0.4]],
  paid: [[783.99, 0, 0.14, 0.45], [1046.5, 0.08, 0.14, 0.45], [1568, 0.16, 0.42, 0.45]],
  ring: [[1046.5, 0, 0.12, 0.6], [1318.5, 0.13, 0.12, 0.6], [1046.5, 0.26, 0.12, 0.6], [1318.5, 0.39, 0.3, 0.6], [1046.5, 1.1, 0.12, 0.6], [1318.5, 1.23, 0.12, 0.6], [1046.5, 1.36, 0.12, 0.6], [1318.5, 1.49, 0.3, 0.6]],
};
/** how loud a phone's speaker is beside a car's, and the lowest and highest it plays, Hz */
const HAND = { gain: 0.32, low: 480, high: 5200 }, CAR = { gain: 0.6, low: 45, high: 14_000 };

export class Radio {
  private ctx: AudioContext | null = null;
  private el: HTMLAudioElement | null = null;
  private gain: GainNode | null = null;
  private low: BiquadFilterNode | null = null;
  private high: BiquadFilterNode | null = null;
  private want: { file: string; at: number; volume: number; through: "hand" | "car" } | null = null;
  private since = 0;
  private level = -1;

  constructor(private readonly loud: () => Loudness, private readonly base: string) {}

  private context(): AudioContext | null {
    if (!this.ctx && typeof AudioContext !== "undefined") this.ctx = new AudioContext();
    if (this.ctx?.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  get playing(): string | null { return this.want && this.el && !this.el.paused ? this.want.file : null; }

  play(o: { file: string; at: number; volume: number; through: "hand" | "car" } | null): void {
    const was = this.want;
    this.want = o;
    if (!o) { this.el?.pause(); return; }
    const ctx = this.context();
    if (!ctx) return;
    if (!this.el) {
      const el = this.el = new Audio();
      el.preload = "auto";
      this.low = new BiquadFilterNode(ctx, { type: "highpass", frequency: HAND.low });
      this.high = new BiquadFilterNode(ctx, { type: "lowpass", frequency: HAND.high });
      this.gain = new GainNode(ctx, { gain: 0 });
      ctx.createMediaElementSource(el).connect(this.low).connect(this.high).connect(this.gain).connect(ctx.destination);
      // (from where it's got to, once it's known how long it is)
      el.addEventListener("loadedmetadata", () => { const w = this.want; if (w) el.currentTime = Math.min(Math.max(0, el.duration - 0.5), w.at + (performance.now() - this.since) / 1000); });
    }
    if (was?.file !== o.file) { this.since = performance.now(); this.el.src = `${this.base}assets/audio/${o.file}.mp3`; }
    void this.el.play().catch(() => { /* (the page hasn't been touched yet: it'll start with the next change) */ });
    const t = ctx.currentTime, s = o.through === "car" ? CAR : HAND;
    this.low!.frequency.setTargetAtTime(s.low, t, 0.25);
    this.high!.frequency.setTargetAtTime(s.high, t, 0.25);
    this.level = -1;
    this.tick();
  }

  /** nearer to it, or further off */
  louder(volume: number): void { if (this.want) this.want.volume = volume; }

  private stopped = false;
  private hush = 0;
  /** The game's paused (every sound of it is quiet then): it fades, and stands where it was till they're back. */
  pause(on: boolean): void {
    if (on === this.stopped) return;
    this.stopped = on;
    clearTimeout(this.hush);
    this.tick();
    if (on) this.hush = setTimeout(() => this.el?.pause(), 600) as unknown as number;
    else if (this.want && this.el) void this.el.play().catch(() => {});
  }

  /** A few times a second: the player's own volume, and quiet when the page or the sound's off. */
  tick(): void {
    const w = this.want, { on, volume } = this.loud();
    if (!w || !this.gain || !this.ctx) return;
    const level = on && !this.stopped && !document.hidden ? volume * w.volume * (w.through === "car" ? CAR : HAND).gain : 0;
    if (Math.abs(level - this.level) > 1e-3) { this.level = level; this.gain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.12); }
  }

  sound(name: keyof typeof SOUNDS, volume = 1): void {
    const { on, volume: v } = this.loud();
    if (!on || v <= 0) return;
    const ctx = this.context();
    if (!ctx) return;
    const t0 = ctx.currentTime + 0.01;
    for (const [hz, at, secs, loud] of SOUNDS[name]) {
      const g = new GainNode(ctx, { gain: 0 }), o = new OscillatorNode(ctx, { type: "sine", frequency: hz }), o2 = new OscillatorNode(ctx, { type: "sine", frequency: hz * 2.76 }), g2 = new GainNode(ctx, { gain: 0.14 });
      g.gain.setValueAtTime(0, t0 + at);
      g.gain.linearRampToValueAtTime(loud * v * volume * 0.16, t0 + at + 0.008);
      g.gain.exponentialRampToValueAtTime(1e-4, t0 + at + secs + 0.12);
      o.connect(g); o2.connect(g2).connect(g); g.connect(ctx.destination);
      for (const x of [o, o2]) { x.start(t0 + at); x.stop(t0 + at + secs + 0.15); }
    }
  }
}

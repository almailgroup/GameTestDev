import type { Bank } from "./bank";
import { blend, doppler, engineNote, guessRpm, loopsOf, voicing, type EngineNote } from "./engineNote";

/** What's heard of the car you're in, each frame: where it is, its engine, its door (0 shut … 1 wide). */
export interface CarHeard {
  id: number; x: number; z: number; kind: string; kw: number; nm: number;
  /** its engine's running (you're at the wheel), its revs, idle and red line, how hard it's working (0 … 1) */
  on: boolean;
  /** it was running already (taken from its driver): no starter's heard */
  running?: boolean; rpm: number; idle: number; redline: number; load: number;
  door: number;
}

/** a soft, lopsided clipping (even harmonics, as an exhaust's pulses have): nothing to a quiet signal */
const RASP = new Float32Array(1025).map((_, i) => { const x = (i / 512 - 1) * 1.6; return (Math.tanh(x * 2.2 + 0.35) - Math.tanh(0.35)) / 2; });

/** An engine: its loops all turning at its revs, crossed one into the next, driven a little harder and brighter under load. */
export class EngineVoice {
  private readonly level: GainNode;
  private readonly tone: BiquadFilterNode;
  /** how hard it's driven: a little rasp under load that the recordings, made off a bench, haven't */
  private readonly drive: GainNode;
  private readonly loops: number[];
  private readonly turning: { gain: GainNode; src: AudioBufferSourceNode }[] = [];
  private whine: { osc: OscillatorNode[]; gain: GainNode } | null = null;
  private readonly mix: number[] = [];

  constructor(private readonly ctx: BaseAudioContext, private readonly bank: Bank, readonly note: EngineNote, out: AudioNode, most = Infinity) {
    this.level = ctx.createGain();
    this.level.gain.value = 0;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = "lowpass";
    this.tone.Q.value = 0.4;
    this.tone.connect(this.level).connect(out);
    this.drive = ctx.createGain();
    const rasp = ctx.createWaveShaper();
    rasp.curve = RASP;
    this.drive.connect(rasp).connect(this.tone);
    // (`most`: the revs it's never to go past: the traffic needn't have its loops for a red line it never sees)
    const all = loopsOf(note), over = all.findIndex(q => q >= most);
    this.loops = over < 0 ? all : all.slice(0, over + 1);
  }

  private build(): boolean {
    const { ctx } = this;
    if (this.note === "electric") {
      if (this.whine) return true;
      const gain = ctx.createGain(), osc = [1, 1.5, 2.01].map((_, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); g.gain.value = [0.5, 0.16, 0.1][i]!; o.connect(g).connect(gain); o.start(); return o; });
      gain.connect(this.tone);
      this.whine = { osc, gain };
      return true;
    }
    if (this.turning.length) return true;
    const file = `engine-${this.note}`;
    if (!this.bank.ready(file)) return false;
    for (const rpm of this.loops) {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this.drive);
      this.turning.push({ gain, src: this.bank.start(file, String(rpm), gain)! });
    }
    return true;
  }

  /** `loud`: how loud it is where you are (0 … 1); `shift`: how much its pitch is shifted (doppler) */
  set(rpm: number, idle: number, redline: number, load: number, loud: number, shift = 1): void {
    if (!this.build()) return;
    const t = this.ctx.currentTime, v = voicing((rpm - idle) / Math.max(1, redline - idle), load);
    if (this.whine) {
      // (a motor: hardly there at a standstill, a rising whine under way)
      const f = (rpm / 60) * 6 * shift;
      this.whine.osc.forEach((o, i) => o.frequency.setTargetAtTime(Math.max(20, f * [1, 1.5, 2.01][i]!), t, 0.05));
      this.whine.gain.gain.setTargetAtTime(0.1 * Math.min(1, rpm / 2500) * (0.35 + 0.65 * load), t, 0.08);
      this.tone.frequency.setTargetAtTime(5000, t, 0.1);
      this.level.gain.setTargetAtTime(loud, t, 0.06);
      return;
    }
    blend(this.loops, rpm, this.mix);
    this.turning.forEach((l, i) => {
      l.gain.gain.setTargetAtTime(this.mix[i]!, t, 0.03);
      l.src.playbackRate.setTargetAtTime(Math.max(0.3, Math.min(3, (rpm / this.loops[i]!) * shift)), t, 0.03);
    });
    this.drive.gain.setTargetAtTime(1 + 1.8 * load, t, 0.05);
    this.tone.frequency.setTargetAtTime(v.tone, t, 0.05);
    this.level.gain.setTargetAtTime(v.level * loud, t, 0.05);
  }

  /** let it die away, and be gone */
  stop(tc = 0.09): void {
    const t = this.ctx.currentTime;
    this.level.gain.cancelScheduledValues(t);
    this.level.gain.setTargetAtTime(0, t, tc);
    for (const l of this.turning) { l.src.playbackRate.setTargetAtTime(0.35, t, tc * 1.6); l.src.stop(t + tc * 7); }
    for (const o of this.whine?.osc ?? []) o.stop(t + tc * 7);
    setTimeout(() => this.level.disconnect(), tc * 9000);
  }
}

/** a vehicle near you in the traffic, as Traffic.near has it */
export interface Passing { uid: number; x: number; z: number; speed: number; wrecked: boolean; note: EngineNote; big: number }

interface Slot { uid: number; engine: EngineVoice; road: AudioBufferSourceNode | null; roadGain: GainNode; far: BiquadFilterNode; pan: StereoPannerNode | null; v: number; acc: number; rpm: number; d: number }

/**
 * The traffic round you, the few nearest each with a voice of its own: its engine at the revs it must
 * be doing, its tyres on the road, its pitch dropping as it goes by, duller the further off it is.
 */
export class TrafficSound {
  private readonly slots: Slot[] = [];
  constructor(private readonly ctx: BaseAudioContext, private readonly bank: Bank, private readonly out: AudioNode, readonly most: number) {}

  /** `dt` seconds since the last; `panOf`: which side a point is on */
  update(dt: number, cars: readonly Passing[], lx: number, lz: number, panOf: (x: number, z: number) => number): void {
    const near = cars.filter(c => !c.wrecked).map(c => ({ c, d: Math.hypot(c.x - lx, c.z - lz) })).filter(e => e.d < 90)
      // (one that has a voice keeps it unless another's clearly nearer: no swapping back and forth)
      .sort((a, b) => a.d * (this.has(a.c) ? 0.75 : 1) - b.d * (this.has(b.c) ? 0.75 : 1)).slice(0, this.most);
    for (let i = this.slots.length - 1; i >= 0; i--) {
      const s = this.slots[i]!;
      if (near.some(e => e.c.uid === s.uid)) continue;
      this.drop(s);
      this.slots.splice(i, 1);
    }
    const t = this.ctx.currentTime;
    for (const { c, d } of near) {
      const s = this.slots.find(o => o.uid === c.uid) ?? this.take(c, d);
      const k = 1 - Math.exp(-dt * 5), closing = dt > 0 ? (s.d - d) / dt : 0;
      s.acc += ((dt > 0 ? (c.speed - s.v) / dt : 0) - s.acc) * k;
      s.v = c.speed; s.d = d;
      s.rpm += (guessRpm(c.speed, s.acc) - s.rpm) * (1 - Math.exp(-dt * 7));
      const near1 = (6 / Math.max(6, d)) * (1 - Math.min(1, Math.max(0, (d - 60) / 30))), shift = doppler(closing);
      s.engine.set(s.rpm, 750, 6200, Math.min(1, Math.max(0.08, 0.2 + s.acc * 0.3)), 0.3 * near1 * (0.8 + 0.3 * c.big), shift);
      s.road ??= this.bank.start("car", "roll", s.roadGain, { from: (c.uid % 7) / 7 });
      s.roadGain.gain.setTargetAtTime(0.7 * near1 * Math.min(1, c.speed / 24) ** 1.4, t, 0.08);
      s.road?.playbackRate.setTargetAtTime((0.75 + Math.min(0.5, c.speed / 60)) * shift, t, 0.08);
      s.far.frequency.setTargetAtTime(900 + 11000 * Math.exp(-d / 22), t, 0.1);
      s.pan?.pan.setTargetAtTime(panOf(c.x, c.z), t, 0.06);
    }
  }

  private has(c: Passing): boolean { return this.slots.some(s => s.uid === c.uid); }

  private take(c: Passing, d: number): Slot {
    const { ctx } = this, far = ctx.createBiquadFilter(), roadGain = ctx.createGain(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    far.type = "lowpass"; far.Q.value = 0.3;
    roadGain.gain.value = 0;
    roadGain.connect(far);
    if (pan) far.connect(pan).connect(this.out); else far.connect(this.out);
    const s: Slot = { uid: c.uid, engine: new EngineVoice(ctx, this.bank, c.note, far, 2800), road: null, roadGain, far, pan, v: c.speed, acc: 0, rpm: guessRpm(c.speed, 0), d };
    this.slots.push(s);
    return s;
  }

  private drop(s: Slot): void {
    const t = this.ctx.currentTime;
    s.engine.stop(0.12);
    s.roadGain.gain.cancelScheduledValues(t);
    s.roadGain.gain.setTargetAtTime(0, t, 0.12);
    s.road?.stop(t + 0.9);
    setTimeout(() => (s.pan ?? s.far).disconnect(), 1100);
  }

  get voices(): number { return this.slots.length; }
}

/** The car you're in: its engine, started as you settle behind the wheel and stopped as you get out, and its door. */
export class OwnCar {
  private voice: EngineVoice | null = null;
  private id = -1;
  private door = 0;
  private wasShut = true;
  private rpm = 0;
  private load = 0;
  /** seconds till the starter's caught */
  private crank = 0;
  private readonly pan: StereoPannerNode | null;
  private readonly to: AudioNode;

  constructor(private readonly ctx: BaseAudioContext, private readonly bank: Bank, out: AudioNode) {
    this.pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    this.pan?.connect(out);
    this.to = this.pan ?? out;
  }

  /** once a frame (null: you're in none), `d` how far off it is and `side` its side */
  update(dt: number, h: CarHeard | null, d: number, side: number): void {
    if (!h || (this.id >= 0 && h.id !== this.id)) { this.silence(); this.id = h ? h.id : -1; this.door = 0; this.wasShut = true; if (!h) return; }
    this.id = h.id;
    const near = 1 / (1 + Math.max(0, d - 7) / 10), t = this.ctx.currentTime;
    this.pan?.pan.setTargetAtTime(side * 0.5, t, 0.1);
    // the door: its catch as it starts to open, its thud as it shuts
    if (this.wasShut && h.door > 0.04) { this.wasShut = false; this.once("open", 0.5 * near); }
    else if (!this.wasShut && h.door < 0.03 && h.door <= this.door) { this.wasShut = true; this.once("shut", 0.75 * near); }
    this.door = h.door;
    if (!h.on) { this.silence(); return; }
    if (!this.voice) {
      this.voice = new EngineVoice(this.ctx, this.bank, engineNote(h.kind, h.kw, h.nm), this.to);
      this.rpm = h.idle;
      this.crank = this.voice.note === "electric" || h.running ? -1 : 0.75;
      if (this.crank > 0) this.once("start", 0.55 * near);
    }
    if (this.crank > 0) this.crank -= dt;
    // (the revs flare as it catches, and settle)
    const flare = this.crank > 0 ? 0 : Math.max(0, 1 + this.crank / 0.9), want = Math.max(h.idle, h.rpm) + (this.crank <= 0 && flare > 0 ? 700 * flare : 0);
    if (this.crank <= 0 && this.crank > -0.9) this.crank -= dt;
    this.rpm += (want - this.rpm) * (1 - Math.exp(-dt * 16));
    this.load += (h.load - this.load) * (1 - Math.exp(-dt * (h.load > this.load ? 12 : 7)));
    this.voice.set(this.rpm, h.idle, h.redline, this.load, this.crank > 0 ? 0 : 0.5 * near);
  }

  private once(key: string, loud: number): void {
    const g = this.ctx.createGain();
    g.gain.value = loud;
    g.connect(this.to);
    this.bank.start("car", key, g);
  }

  private silence(): void {
    this.voice?.stop();
    this.voice = null;
  }
}

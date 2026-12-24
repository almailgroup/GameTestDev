import { CLIPS, type Bank } from "./bank";
import { blend, doppler, guessRpm, loopsOf, open, spooling, voicing, type Loops } from "./engineNote";
import { soundOf, type CarSound } from "./engines";

/** What's heard of the car you're in, each frame: where it is, its engine, its door (0 shut … 1 wide). */
export interface CarHeard {
  id: number; x: number; z: number; kind: string; kw: number; nm: number;
  /** which car it is (catalog.json's id) */
  name: string;
  /** its engine's running (you're at the wheel), its revs, idle and red line, how hard it's working (0 … 1) */
  on: boolean;
  /** it was running already (taken from its driver): no starter's heard */
  running?: boolean; rpm: number; idle: number; redline: number; load: number;
  /** the gear it's in, how fast it's going (m/s), and whether it's heard from inside */
  gear: number; speed: number; inside: boolean;
  door: number;
}

/** a soft, lopsided clipping (even harmonics, as an exhaust's pulses have): nothing to a quiet signal */
const RASP = new Float32Array(1025).map((_, i) => { const x = (i / 512 - 1) * 1.6; return (Math.tanh(x * 2.2 + 0.35) - Math.tanh(0.35)) / 2; });
/** a supercharger's lobes and a motor's poles: a note and its overtones */
const WHINE = [0, 1, 0.5, 0.22, 0.1], MOTOR = [0, 1, 0.12, 0.3, 0, 0.1, 0.12];
/** what's set is set this far ahead, s, so all an engine's loops take it up in the same instant and stay in step */
const AHEAD = 0.012;

const hiss = new WeakMap<BaseAudioContext, AudioBuffer>();
/** two seconds of noise, a turbo's rush made of it */
function noiseOf(ctx: BaseAudioContext): AudioBuffer {
  let b = hiss.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0, s = 965; i < d.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) | 0; d[i] = s / 2147483648; }
    hiss.set(ctx, b);
  }
  return b;
}

/**
 * An engine: its loops all turning at its revs, in step, crossed one into the next and from the
 * throttle open to shut, driven a little harder and brighter under load, through its own exhaust;
 * and whatever else that car has (a turbo, a supercharger, a motor). `far`: one in the traffic,
 * with the loops it needs (up to `most` rpm) and none of the rest.
 */
export class EngineVoice {
  private readonly level: GainNode;
  private readonly tone: BiquadFilterNode;
  /** how hard it's driven: a little rasp under load that the recordings, made off a bench, haven't */
  private readonly drive: GainNode;
  /** a beat in its firing, brought out: it moves with the revs */
  private readonly beat: BiquadFilterNode | null = null;
  private readonly on: Loops;
  private readonly off: Loops | null;
  private readonly turning: { gain: GainNode; src: AudioBufferSourceNode; rpm: number; on: number; off: number }[] = [];
  private whine: { osc: OscillatorNode; gain: GainNode } | null = null;
  private motor: { osc: OscillatorNode; gain: GainNode } | null = null;
  private rush: { src: AudioBufferSourceNode; band: BiquadFilterNode; gain: GainNode } | null = null;
  private readonly mixOn: number[] = [];
  private readonly mixOff: number[] = [];
  boost = 0;

  constructor(private readonly ctx: BaseAudioContext, private readonly bank: Bank, readonly car: CarSound, private readonly out: AudioNode, private readonly far = false, most = Infinity) {
    const { voice } = car, eq = (type: BiquadFilterType, f: number, gain: number, q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.gain.value = gain; b.Q.value = q; return b; };
    this.level = ctx.createGain();
    this.level.gain.value = 0;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = "lowpass";
    this.tone.Q.value = 0.4;
    this.drive = ctx.createGain();
    const rasp = ctx.createWaveShaper();
    rasp.curve = RASP;
    let at: AudioNode = this.drive.connect(rasp).connect(eq("peaking", voice.pipe[0], voice.pipe[1], 1.1));
    if (!far) {
      // (and the clipping's standing push on the speaker taken out)
      at = at.connect(eq("highpass", 24, 0)).connect(eq("lowshelf", 130, voice.low)).connect(eq("highshelf", 2400, voice.edge));
      if (voice.beat) at = at.connect(this.beat = eq("peaking", 40, voice.beat[1], 3));
    }
    at.connect(this.tone).connect(this.level).connect(out);
    // (`most`: the revs it's never to go past: the traffic needn't have its loops for a red line it never sees)
    const all = loopsOf(car.note), over = all.rpm.findIndex(q => q >= most), n = over < 0 ? all.rpm.length : over + 1;
    this.on = { keys: all.keys.slice(0, n), rpm: all.rpm.slice(0, n), meets: all.meets.slice(0, n) };
    const shut = far ? null : loopsOf(car.note, "off");
    this.off = shut && shut.keys[1]?.startsWith("off") ? shut : null;
  }

  private build(rate: number): boolean {
    const { ctx, car: { voice, note } } = this;
    if (voice.motor && !this.motor) {
      const gain = ctx.createGain(), osc = ctx.createOscillator();
      osc.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(MOTOR.length), new Float32Array(MOTOR)));
      gain.gain.value = 0;
      osc.connect(gain).connect(this.out);
      osc.start();
      this.motor = { osc, gain };
    }
    if (note === "electric" || this.turning.length) return true;
    const file = `engine-${note}`;
    if (!this.bank.ready(file)) return false;
    // (all in the same instant, at the right pitch from the first: they were cut to lie over each other)
    const at = ctx.currentTime + 0.03, clips = CLIPS[file]!;
    for (const key of new Set([...this.on.keys, ...(this.off?.keys ?? [])])) {
      const gain = ctx.createGain(), rpm = clips[key]!.rpm!;
      gain.gain.value = 0;
      gain.connect(this.drive);
      this.turning.push({ gain, rpm, on: this.on.keys.indexOf(key), off: this.off?.keys.indexOf(key) ?? -1, src: this.bank.start(file, key, gain, { at, rate: rate / rpm })! });
    }
    if (this.far) return true;
    if (voice.whine) {
      const gain = ctx.createGain(), osc = ctx.createOscillator();
      osc.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(WHINE.length), new Float32Array(WHINE)));
      gain.gain.value = 0;
      osc.connect(gain).connect(this.out);
      osc.start();
      this.whine = { osc, gain };
    }
    if (voice.spool) {
      const gain = ctx.createGain(), band = ctx.createBiquadFilter(), src = ctx.createBufferSource();
      src.buffer = noiseOf(ctx); src.loop = true;
      band.type = "bandpass"; band.Q.value = 5;
      gain.gain.value = 0;
      src.connect(band).connect(gain).connect(this.out);
      src.start();
      this.rush = { src, band, gain };
    }
    return true;
  }

  /** `loud`: how loud it is where you are (0 … 1); `shift`: how much its pitch is shifted (doppler); `dt` seconds since the last; `speed` m/s; `fire`: how much of its engine's heard (a hybrid's is stopped at times), 0 … 1 */
  set(rpm: number, idle: number, redline: number, load: number, loud: number, shift = 1, dt = 0, speed = 0, fire = 1): void {
    const { voice, note } = this.car, turn = rpm * shift, own = voice.loud * (this.far ? 1 : voice.even ?? 1);
    if (!this.build(turn)) return;
    const t = this.ctx.currentTime + AHEAD, rev = (rpm - idle) / Math.max(1, redline - idle);
    if (this.motor) {
      // (a motor: hardly there at a standstill, a rising whine under way; a hybrid's turns with its wheels, not its engine)
      const [order, much] = voice.motor!, spin = note === "electric" && !this.far ? turn / 60 : Math.abs(speed) * (note === "electric" ? 4 : 5) * shift;
      this.motor.osc.frequency.setTargetAtTime(Math.max(20, spin * order), t, 0.05);
      this.motor.gain.gain.setTargetAtTime((note === "electric" ? 0.14 : 0.085) * much * loud * (note === "electric" ? own : 1) * Math.min(1, spin / 30) / (1 + (spin * order / 1500) ** 2) * (0.3 + 0.7 * load), t, 0.08);
      if (note === "electric") return;
    }
    const v = voicing(rev, load), wide = this.off ? open(load) : 1, a = Math.sin(wide * Math.PI / 2), b = Math.cos(wide * Math.PI / 2);
    blend(this.on.rpm, rpm, this.mixOn, this.on.meets);
    if (this.off) blend(this.off.rpm, rpm, this.mixOff);
    for (const l of this.turning) {
      l.gain.gain.setTargetAtTime(Math.hypot(l.on < 0 ? 0 : this.mixOn[l.on]! * a, l.off < 0 ? 0 : this.mixOff[l.off]! * b), t, 0.03);
      l.src.playbackRate.setTargetAtTime(turn / l.rpm, t, 0.03);
    }
    this.drive.gain.setTargetAtTime(1 + 1.8 * voice.rasp * load, t, 0.05);
    this.beat?.frequency.setTargetAtTime(Math.min(4000, turn / 120 * voice.beat![0]), t, 0.03);
    this.tone.frequency.setTargetAtTime(v.tone, t, 0.05);
    this.level.gain.setTargetAtTime(v.level * loud * own * fire / (1 + 0.45 * (voice.rasp - 0.6) * load), t, 0.05);
    if (this.whine) {
      const [order, much] = voice.whine!;
      this.whine.osc.frequency.setTargetAtTime(turn / 60 * order, t, 0.03);
      this.whine.gain.gain.setTargetAtTime(0.055 * much * loud * Math.max(0, Math.min(1, rev * 1.3 + 0.06)) * (0.22 + 0.78 * load), t, 0.06);
    }
    if (this.rush) {
      this.boost = spooling(this.boost, rev, load, dt);
      this.rush.band.frequency.setTargetAtTime(1600 + 4600 * this.boost, t, 0.05);
      this.rush.gain.gain.setTargetAtTime(0.16 * voice.spool! * loud * this.boost ** 1.6, t, 0.05);
    }
  }

  /** let it die away, and be gone: its revs fall as it does (`tc`: how long that takes, about a quarter of it) */
  stop(tc = 0.09): void {
    const t = this.ctx.currentTime + AHEAD, end = t + tc * 7;
    this.level.gain.cancelScheduledValues(t);
    this.level.gain.setTargetAtTime(0, t + tc * 0.6, tc);
    for (const l of this.turning) { l.src.playbackRate.cancelScheduledValues(t); l.src.playbackRate.setTargetAtTime(l.src.playbackRate.value * 0.12, t, tc * 1.6); l.src.stop(end); }
    for (const w of [this.whine, this.motor]) if (w) { w.gain.gain.cancelScheduledValues(t); w.gain.gain.setTargetAtTime(0, t, tc); w.osc.frequency.setTargetAtTime(20, t, tc * 1.6); w.osc.stop(end); }
    if (this.rush) { this.rush.gain.gain.cancelScheduledValues(t); this.rush.gain.gain.setTargetAtTime(0, t, tc * 0.5); this.rush.src.stop(end); }
    setTimeout(() => { for (const n of [this.level, this.whine?.gain, this.motor?.gain, this.rush?.gain]) n?.disconnect(); }, tc * 9000);
  }
}

/** a vehicle near you in the traffic, as Traffic.near has it */
export interface Passing { uid: number; x: number; z: number; speed: number; wrecked: boolean; sound: CarSound; big: number }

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
      // (a hybrid's or an electric's: little but its tyres till it's going)
      s.engine.set(s.rpm, 750, 6200, Math.min(1, Math.max(0.08, 0.2 + s.acc * 0.3)), 0.4 * near1 * (0.8 + 0.3 * c.big), shift, dt, c.speed, c.sound.hybrid && c.speed < 9 && s.acc < 1.2 ? 0.15 : 1);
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
    const s: Slot = { uid: c.uid, engine: new EngineVoice(ctx, this.bank, c.sound, far, true, 2800), road: null, roadGain, far, pan, v: c.speed, acc: 0, rpm: guessRpm(c.speed, 0), d };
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

/** How a gear change sounds: its throttle's shut for this long, s, and comes back. */
const CHANGE = 0.13;
/** the views' ears: how much is left inside of a car's engine and its road, and up to what pitch, Hz */
const INSIDE = { level: 0.62, tone: 1150 }, OUTSIDE = { level: 1, tone: 18000 };

/** The car you're in: its engine, started as you settle behind the wheel and stopped as you get out, and its door; duller from inside. */
export class OwnCar {
  private voice: EngineVoice | null = null;
  private car: CarSound | null = null;
  private id = -1;
  private door = 0;
  private wasShut = true;
  private rpm = 0;
  private load = 0;
  /** seconds till the starter's caught */
  private crank = 0;
  private gear = 0;
  /** seconds left of a gear change; of an exhaust's popping after the pedal's lifted, and till its next pop; since a turbo last sighed */
  private change = 0;
  private popping = 0;
  private pop = 0;
  private sigh = 1;
  /** how much of a hybrid's engine is running, 0 … 1 */
  private fire = 1;
  private firing = true;
  private dice = 965;
  private readonly pan: StereoPannerNode | null;
  private readonly glass: BiquadFilterNode;
  private readonly within: GainNode;

  constructor(private readonly ctx: BaseAudioContext, private readonly bank: Bank, out: AudioNode) {
    this.pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    this.glass = ctx.createBiquadFilter();
    this.glass.type = "lowpass"; this.glass.Q.value = 0.3; this.glass.frequency.value = OUTSIDE.tone;
    this.within = ctx.createGain();
    this.glass.connect(this.within);
    if (this.pan) this.within.connect(this.pan).connect(out); else this.within.connect(out);
  }

  /** once a frame (null: you're in none), `d` how far off it is and `side` its side */
  update(dt: number, h: CarHeard | null, d: number, side: number): void {
    if (!h || (this.id >= 0 && h.id !== this.id)) { this.silence(); this.id = h ? h.id : -1; this.car = null; this.door = 0; this.wasShut = true; if (!h) return; }
    this.id = h.id;
    const car = this.car ??= soundOf(h.name, h), ear = h.inside ? INSIDE : OUTSIDE, near = h.inside ? 1 : 1 / (1 + Math.max(0, d - 7) / 10), t = this.ctx.currentTime;
    this.pan?.pan.setTargetAtTime(h.inside ? 0 : side * 0.5, t, 0.1);
    // (with the door open there's less between you and it)
    this.glass.frequency.setTargetAtTime(ear.tone + (h.inside ? 5000 * h.door : 0), t, 0.06);
    this.within.gain.setTargetAtTime(ear.level, t, 0.06);
    // (its engine's sent for as you go to it, to be here when it starts)
    if (car.note !== "electric") this.bank.ready(`engine-${car.note}`);
    // the door: its catch as it starts to open, its thud as it shuts
    if (this.wasShut && h.door > 0.04) { this.wasShut = false; this.once("parts", `open${car.body}`, 0.5 * near); }
    else if (!this.wasShut && h.door < 0.03 && h.door <= this.door) { this.wasShut = true; this.once("parts", `shut${car.body}`, 0.75 * near); }
    this.door = h.door;
    if (!h.on) { this.silence(0.17); return; }
    if (!this.voice) {
      this.voice = new EngineVoice(this.ctx, this.bank, car, this.glass);
      this.rpm = h.idle; this.gear = h.gear; this.change = this.popping = 0; this.sigh = 1;
      this.firing = !car.hybrid; this.fire = this.firing ? 1 : 0;
      // (an electric car says nothing as it's started, nor does a hybrid: its engine starts when it's wanted)
      const start = CLIPS[`engine-${car.note}`]?.start;
      this.crank = car.note === "electric" || car.hybrid || h.running ? -1 : start?.catch ?? 0.75;
      if (this.crank > 0) this.once(start ? `engine-${car.note}` : "car", "start", 0.5 * near);
    }
    if (this.crank > 0) this.crank -= dt;
    // (the revs flare as it catches, and settle)
    const flare = this.crank > 0 ? 0 : Math.max(0, 1 + this.crank / 0.9), want = Math.max(h.idle, h.rpm) + (this.crank <= 0 && flare > 0 ? 700 * flare : 0);
    if (this.crank <= 0 && this.crank > -0.9) this.crank -= dt;
    // a gear change: the pedal's let go for you, a moment (and the revs fall into the next)
    if (h.gear !== this.gear) { if (h.gear > this.gear && this.gear > 0 && this.load > 0.3) { this.change = CHANGE; if (car.voice.pops && this.load > 0.8 && this.rev(h) > 0.5) this.bang(near, 0.5 * car.voice.pops); } this.gear = h.gear; }
    this.change -= dt;
    const pedal = this.change > 0 ? h.load * 0.12 : h.load, was = this.load;
    this.rpm += (want - this.rpm) * (1 - Math.exp(-dt * 16));
    this.load += (pedal - this.load) * (1 - Math.exp(-dt * (pedal > this.load ? 12 : this.change > 0 ? 26 : 9)));
    if (car.hybrid) {
      // (creeping off, and coasting, on its motor)
      this.firing = this.firing ? h.load > 0.05 || h.speed > 17 : h.load > 0.45 || (h.speed > 9 && h.load > 0.12);
      this.fire += ((this.firing ? 1 : 0) - this.fire) * (1 - Math.exp(-dt * (this.firing ? 9 : 5)));
    }
    this.lifted(dt, h, was, near);
    this.voice.set(this.rpm, h.idle, h.redline, this.load, this.crank > 0 ? 0 : 0.5 * near, 1, dt, h.speed, this.fire);
  }

  private rev(h: CarHeard): number { return (this.rpm - h.idle) / Math.max(1, h.redline - h.idle); }
  /** a number at random, 0 … 1 (the same ones every time, for the tests) */
  private roll(): number { this.dice = (Math.imul(this.dice, 1664525) + 1013904223) | 0; return (this.dice >>> 0) / 4294967296; }
  private bang(near: number, loud: number): void { this.once("parts", `pop${Math.floor(this.roll() * 3)}`, loud * (0.35 + 0.65 * this.roll()) * near, 0.85 + 0.5 * this.roll()); }

  /** What comes of lifting off: a turbo's sigh, an exhaust's pops while the revs come down. */
  private lifted(dt: number, h: CarHeard, was: number, near: number): void {
    const { spool, pops } = this.car!.voice, v = this.voice!;
    this.sigh += dt;
    if (spool && h.load < 0.2 && this.load < was && v.boost > 0.45 && this.sigh > 0.8) { this.sigh = 0; this.once("parts", "blow", 0.3 * spool * v.boost * near, 0.95 + 0.15 * this.roll()); }
    if (!pops) return;
    if (h.load > 0.3) this.popping = this.load > 0.6 && this.rev(h) > 0.42 ? 1.5 : 0;
    else if (h.load < 0.1 && this.popping > 0) {
      this.popping -= dt;
      if (this.rev(h) < 0.2) this.popping = 0;
      else if ((this.pop -= dt) < 0) { this.pop = (0.05 + 0.35 * this.roll()) / (0.3 + pops); if (this.roll() < pops) this.bang(near, 0.42 * pops * (0.4 + 0.6 * this.popping / 1.5)); }
    }
  }

  private once(file: string, key: string, loud: number, rate = 1): void {
    const g = this.ctx.createGain();
    g.gain.value = loud;
    g.connect(this.glass);
    const s = this.bank.start(file, key, g, { rate });
    if (s) s.onended = () => g.disconnect(); else g.disconnect();
  }

  private silence(tc = 0.09): void {
    this.voice?.stop(tc);
    this.voice = null;
    this.load = 0;
  }
}

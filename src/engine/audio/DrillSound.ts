import { airCut } from "./JetSound";
import { bangCut, bangLoud, leftAt, sirenAt, sirenLoud, SOUND, whereAt, type Flight } from "../../world/real/military/drill";

/**
 * The Patriots' drill as it's heard: the base's sirens, the motor's roar, the bangs. All worked out here, no recordings. Everything's
 * heard when it gets to you and from where it was made: a burst five kilometres up is seen fifteen seconds before it's heard, and the
 * missile roars from where it was, not where it is. The time's the game's, so nothing goes on while it's paused, and if you drive or
 * fly meanwhile it reaches you when it reaches where you are then.
 *
 * A bang's three layers: the crack (a hard edge, only near: the air takes it off), the body (a deep push), and the rumble (what comes
 * back off the ground and the air for seconds after; far off it's all there is).
 */
export interface Bang { /** s into the drill */ t: number; x: number; y: number; z: number; what: "launch" | "burst" }
export interface DrillHeard { /** which drill (a number of its own), and how far into it, s */ n: number; t: number; sirens: readonly { x: number; z: number }[]; fired: readonly { t: number; f: Flight }[]; bangs: readonly Bang[] }

const RATE = 32000, TWO = Math.PI * 2;
export interface Samples { crack: Float32Array; body: Float32Array; rumble: Float32Array; roar: Float32Array }
const level = (x: Float32Array, to: number): void => { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); if (m) for (let i = 0; i < x.length; i++) x[i]! *= to / m; };
/** the sums, a little at a time (none of it's needed till the sirens have been going a while) */
export function* bangs(seed = 11): Generator<void, Samples, void> {
  let s = seed; const r = () => (s = (s * 48271) % 2147483647) / 2147483647, w = () => r() * 2 - 1, EACH = 5000;
  // ---- the crack: a jump up, a fall through nothing to as far under, back; and the air tearing after it ----
  const crack = new Float32Array(RATE * 0.5); { let a = 0; for (let i = 0; i < crack.length; i++) { const t = i / RATE, n = t < 0.0045 ? 1 - 2 * t / 0.0045 : 0, x = w(); a += (x - a) * 0.6; crack[i] = 1.4 * n + a * Math.exp(-t * 70) * 0.9 + x * Math.exp(-t * 260) * 0.7 + a * Math.exp(-t * 14) * 0.16; } } level(crack, 0.95); yield;
  // ---- the body: a push that falls from 85 to 28 Hz, noise shut in under it ----
  const body = new Float32Array(RATE * 3); { let a = 0, b = 0, ph = 0; for (let i = 0; i < body.length; i++) { const t = i / RATE, x = w(); a += (x - a) * 0.055; b += (a - b) * 0.09; ph += (28 + 57 * Math.exp(-t * 9)) / RATE;
    body[i] = Math.tanh((Math.sin(TWO * ph) * Math.exp(-t * 2.6) * 1.1 + b * 9 * Math.exp(-t * 3.4) + a * 2.2 * Math.exp(-t * 11)) * 1.6) * Math.min(1, i / 60) * Math.min(1, (body.length - i) / 4000); if (i % EACH === 0) yield; } } level(body, 0.95); yield;
  // ---- the rumble: a dozen echoes run together, each later, lower and longer, over what's left rolling about ----
  const rumble = new Float32Array(RATE * 11); { const back = Array.from({ length: 13 }, (_, i) => ({ t: 0.12 + 5.2 * (i / 12) ** 1.35 + r() * 0.25, a: (0.35 + r() * 0.65) * Math.exp(-i * 0.14), d: 2.6 - i * 0.12 + r() * 0.6 })); let a = 0, b = 0, c = 0;
    for (let i = 0; i < rumble.length; i++) { const t = i / RATE; a += (w() - a) * 0.026; b += (a - b) * 0.03; c += (b - c) * 0.012; let e = 0.5 * Math.min(1, t / 0.08) * Math.exp(-t * 0.5); for (const q of back) if (t > q.t) e += q.a * Math.min(1, (t - q.t) / 0.05) * Math.exp(-(t - q.t) * q.d);
      rumble[i] = (b * 0.7 + (b - c) * 1.6) * e * Math.min(1, (rumble.length - i) / RATE); if (i % EACH === 0) yield; } } level(rumble, 0.95); yield;
  // ---- the motor: a torrent of low noise, torn into crackles; it goes round without a join ----
  const long = RATE * 4, lap = RATE / 2, raw = new Float32Array(long + lap); { let a = 0, b = 0, tear = 0, still = 0; for (let i = 0; i < raw.length; i++) { const x = w(); a += (x - a) * 0.2; b += (a - b) * 0.03; if (r() < 0.0042) tear = 0.6 + r() * 0.9; tear *= 0.9962; const v = b * 3.2 + a * 0.5 + (tear > 0.02 ? -tear * tear * 0.6 + tear * x * 0.45 : 0); still += (v - still) * 0.004; raw[i] = v - still; if (i % EACH === 0) yield; } }
  const roar = raw.slice(0, long); for (let i = 0; i < lap; i++) { const k = i / lap; roar[i] = roar[i]! * Math.sqrt(k) + raw[long + i]! * Math.sqrt(1 - k); } level(roar, 0.9);
  return { crack, body, rumble, roar };
}

interface Siren { osc: OscillatorNode[]; band: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode | null }
interface Roar { src: AudioBufferSourceNode; cut: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode | null }
export class DrillSound {
  /** (made once, for however many of these there are) */
  private static bufs: Record<keyof Samples, AudioBuffer> | null = null; private static making: Generator<void, Samples, void> | null = null;
  private n = -1; private readonly rung = new Set<Bang>(); private sirens: Siren[] = []; private readonly roars = new Map<Flight, Roar>(); private wait = 0;
  /** for a look in the console: the last bang heard, how far off it was and how long after */
  last: { what: string; d: number; late: number; loud: number } | null = null;
  /** (everything goes through this: a launch close by is as loud as can be, not torn) */
  private readonly out: DynamicsCompressorNode; private on = false;
  constructor(private readonly ctx: AudioContext, private readonly to: AudioNode) { const c = this.out = ctx.createDynamicsCompressor(); c.threshold.value = -9; c.knee.value = 6; c.ratio.value = 14; c.attack.value = 0.002; c.release.value = 0.3; }

  /** Each frame; the ear at (x, y, z). */
  update(dt: number, h: DrillHeard | null, x: number, y: number, z: number, panOf: (x: number, z: number) => number): void {
    if (!h) { if (this.n >= 0) this.stop(); else if (this.on) { this.out.disconnect(); this.on = false; } return; }
    if (!this.on) { this.out.connect(this.to); this.on = true; }
    if (h.n !== this.n) { this.stop(); this.n = h.n; }
    if (!DrillSound.bufs) { DrillSound.making ??= bangs(); const t0 = performance.now(); let q = DrillSound.making.next(); while (!q.done && performance.now() - t0 < 1) q = DrillSound.making.next(); if (q.done) { const v = q.value, buf = (s: Float32Array) => { const b = this.ctx.createBuffer(1, s.length, RATE); b.copyToChannel(s as Float32Array<ArrayBuffer>, 0); return b; }; DrillSound.bufs = { crack: buf(v.crack), body: buf(v.body), rumble: buf(v.rumble), roar: buf(v.roar) }; } }
    if (dt <= 0) return;
    // ---- the bangs, each once, as it gets here ----
    for (const b of h.bangs) { if (this.rung.has(b)) continue; const d = Math.hypot(b.x - x, b.y - y, b.z - z), late = h.t - b.t; if (late * SOUND < d) continue; this.rung.add(b); if (late * SOUND - d < 900) this.bang(b, d, late, panOf(b.x, b.z)); }
    if ((this.wait -= dt) > 0) return; this.wait = 1 / 30;
    this.wail(h, x, z, panOf); this.roar(h, x, y, z, panOf);
  }

  private bang(b: Bang, d: number, late: number, side: number): void {
    const v = DrillSound.bufs, loud = bangLoud(d) * (b.what === "burst" ? 2.4 : 0.9); if (!v || loud < 0.004) return; const c = this.ctx, t = c.currentTime + 0.005; this.last = { what: b.what, d, late, loud };
    const layer = (buf: AudioBuffer, gain: number, cut: number, rate: number, pan: number): void => { if (gain < 0.004) return; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.playbackRate.value = rate * (0.96 + Math.random() * 0.08); f.type = "lowpass"; f.Q.value = 0.2; f.frequency.value = cut; g.gain.value = gain; s.connect(f).connect(g); if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(this.out); } else g.connect(this.out); s.start(t); s.onended = () => g.disconnect(); };
    const cut = bangCut(d);
    layer(v.crack, 1.1 * loud * Math.exp(-d / 1500), cut, 1, side); layer(v.body, 1.6 * loud * (0.35 + 0.65 * Math.exp(-d / 3500)), Math.max(150, cut), 1, side);
    // (the rumble comes from all round; from far off it's lower, slower, and more of the whole)
    layer(v.rumble, 1.7 * loud * (0.4 + 0.6 * Math.min(1, d / 2500)), Math.max(130, cut * 0.8), d > 2500 ? 0.86 : 1, side * 0.45);
  }
  private wail(h: DrillHeard, x: number, z: number, panOf: (x: number, z: number) => number): void {
    const c = this.ctx, t = c.currentTime; let any = false;
    h.sirens.forEach((s, i) => {
      const d = Math.hypot(s.x - x, s.z - z), far = sirenLoud(d), q = sirenAt(h.t - d / SOUND), loud = far * q.loud * 0.12; if (loud > 0.0008) any = true; let v = this.sirens[i];
      if (!v) { if (loud < 0.0008) return; const osc = [0, 1].map(k => { const o = c.createOscillator(); o.type = k ? "square" : "sawtooth"; o.detune.value = k ? 9 : 0; return o; }), band = c.createBiquadFilter(), gain = c.createGain(), pan = c.createStereoPanner ? c.createStereoPanner() : null; band.type = "lowpass"; band.Q.value = 1.1; gain.gain.value = 0; for (const o of osc) { o.connect(band); o.start(); } band.connect(gain); if (pan) gain.connect(pan).connect(this.out); else gain.connect(this.out); v = this.sirens[i] = { osc, band, gain, pan }; }
      // (each its own motor: a hair apart, so they beat against each other)
      for (const o of v.osc) o.frequency.setTargetAtTime(Math.max(20, q.hz * (1 + i * 0.013)), t, 0.04); v.band.frequency.setTargetAtTime(Math.min(airCut(d), 2600), t, 0.1); v.gain.gain.setTargetAtTime(loud, t, 0.05); v.pan?.pan.setTargetAtTime(panOf(s.x, s.z), t, 0.08);
    });
    if (!any && this.sirens.length && h.t > 45) this.hush();
  }
  private roar(h: DrillHeard, x: number, y: number, z: number, panOf: (x: number, z: number) => number): void {
    const c = this.ctx, now = c.currentTime, v = DrillSound.bufs; if (!v) return;
    for (const { t, f } of h.fired) {
      const q = leftAt(f, h.t - t, x, y, z); let k = this.roars.get(f);
      const on = q !== null && q < f.burn; if (!on) { if (k) { k.gain.gain.setTargetAtTime(0, now, 0.12); k.src.stop(now + 0.8); this.roars.delete(f); } continue; }
      whereAt(f, q, P); const d = Math.hypot(P.x - x, P.y - y, P.z - z), loud = 1.1 * bangLoud(d) * Math.min(1, 0.4 + q * 4); if (!k && loud < 0.006) continue;
      if (!k) { const src = c.createBufferSource(), cut = c.createBiquadFilter(), gain = c.createGain(), pan = c.createStereoPanner ? c.createStereoPanner() : null; src.buffer = v.roar; src.loop = true; cut.type = "lowpass"; cut.Q.value = 0.3; gain.gain.value = 0; src.connect(cut).connect(gain); if (pan) gain.connect(pan).connect(this.out); else gain.connect(this.out); src.start(now, Math.random() * 3); src.onended = () => gain.disconnect(); this.roars.set(f, k = { src, cut, gain, pan }); }
      // (going away from you its note falls: no lower than half)
      whereAt(f, q + 0.1, N); const away = (Math.hypot(N.x - x, N.y - y, N.z - z) - d) / 0.1; k.src.playbackRate.setTargetAtTime(Math.min(1.5, Math.max(0.5, 1 / (1 + away / SOUND * 0.55))), now, 0.06);
      k.cut.frequency.setTargetAtTime(Math.min(9000, bangCut(d) * 1.5), now, 0.08); k.gain.gain.setTargetAtTime(loud, now, 0.05); k.pan?.pan.setTargetAtTime(panOf(P.x, P.z), now, 0.06);
    }
  }
  private hush(): void { const t = this.ctx.currentTime; for (const v of this.sirens) if (v) { v.gain.gain.setTargetAtTime(0, t, 0.1); for (const o of v.osc) { o.stop(t + 0.7); } v.osc[0]!.onended = () => { v.gain.disconnect(); }; } this.sirens = []; }
  private stop(): void { this.hush(); for (const k of this.roars.values()) k.src.stop(); this.roars.clear(); this.rung.clear(); this.n = -1; }
}
const P = { x: 0, y: 0, z: 0 }, N = { x: 0, y: 0, z: 0 };

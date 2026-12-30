import { airCut } from "./JetSound";
import { bangCut, bangLoud, crackHeard, leftAt, sirenAt, sirenLoud, SOUND, whereAt, type Flight } from "../../world/real/military/drill";

/**
 * The Patriots' drill as it's heard: the base's sirens, the motor's roar, the bangs. All worked out here, no recordings. Everything's
 * heard when it gets to you and from where it was made: a burst five kilometres up is seen fifteen seconds before it's heard, and the
 * missile roars from where it was, not where it is. The time's the game's, so nothing goes on while it's paused, and if you drive or
 * fly meanwhile it reaches you when it reaches where you are then.
 *
 * A bang's layers: the crack (a hard edge, only near: the air takes it off), the body (a deep push, once more off the ground), a launch's
 * blast (the motor lighting in its tube, let out both ends), and the rumble (what comes back off the ground and the air for seconds
 * after; far off it's all there is). The motor's own noise goes along with the missile till its fuel's burnt: a deep torrent, and over it
 * the crackle of thousands of small shocks, each a hard edge and a slow way back, which is what makes a rocket sound torn. Where it comes
 * at you faster than sound the first you hear of it is its crack. The launcher's pumps and gears are heard as they work, close by.
 */
export interface Bang { /** s into the drill */ t: number; x: number; y: number; z: number; what: "launch" | "burst" }
export interface DrillHeard { /** which drill (a number of its own), and how far into it, s */ n: number; t: number; sirens: readonly { x: number; z: number }[]; fired: readonly { t: number; f: Flight }[]; bangs: readonly Bang[]; /** its motors and pumps, how hard they work, 0 … 1 */ works?: { x: number; y: number; z: number; turn: number; lift: number } }

const RATE = 32000, LOW = 16000, TWO = Math.PI * 2;
export interface Samples { crack: Float32Array; body: Float32Array; rumble: Float32Array; roar: Float32Array; blast: Float32Array; works: Float32Array }
const level = (x: Float32Array, to: number): void => { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); if (m) for (let i = 0; i < x.length; i++) x[i]! *= to / m; };
/** the sums, a little at a time (none of it's needed till the sirens have been going a while) */
export function* bangs(seed = 11): Generator<void, Samples, void> {
  let s = seed; const r = () => (s = (s * 48271) % 2147483647) / 2147483647, w = () => r() * 2 - 1, EACH = 5000;
  // ---- the crack: a jump up, a fall through nothing to as far under, back; and the air tearing after it ----
  const crack = new Float32Array(RATE * 0.5); { let a = 0; for (let i = 0; i < crack.length; i++) { const t = i / RATE, n = t < 0.0045 ? 1 - 2 * t / 0.0045 : 0, x = w(); a += (x - a) * 0.6; crack[i] = 1.4 * n + a * Math.exp(-t * 70) * 0.9 + x * Math.exp(-t * 260) * 0.7 + a * Math.exp(-t * 14) * 0.16; } } level(crack, 0.95); yield;
  // ---- the body: a push that falls from 85 to 28 Hz, noise shut in under it ----
  const body = new Float32Array(RATE * 3); { let a = 0, b = 0, ph = 0; for (let i = 0; i < body.length; i++) { const t = i / RATE, x = w(); a += (x - a) * 0.055; b += (a - b) * 0.09; ph += (28 + 57 * Math.exp(-t * 9)) / RATE;
    body[i] = Math.tanh((Math.sin(TWO * ph) * Math.exp(-t * 2.6) * 1.1 + b * 9 * Math.exp(-t * 3.4) + a * 2.2 * Math.exp(-t * 11)) * 1.6) * Math.min(1, i / 60) * Math.min(1, (body.length - i) / 4000); if (i % EACH === 0) yield; } } level(body, 0.95); yield;
  // ---- the blast: the motor's first breath: everything at once, then falling away as it leaves, torn all the way ----
  const blast = new Float32Array(RATE * 2.4); { let a = 0, b = 0, c = 0, z = 0; for (let i = 0; i < blast.length; i++) { const t = i / RATE, x = w(), k = 0.06 + 0.5 * Math.exp(-t * 5); a += (x - a) * k; b += (x - b) * 0.02; if (r() < 0.012) z = 0.5 + r() ** 3 * 2.2; z *= 0.984;
    c = (a * 0.95 * Math.exp(-t * 2.2) + b * 4.2 * Math.exp(-t * 1.5) + (z > 0.01 ? (z - 0.12) * 0.55 * Math.exp(-t * 1.9) : 0)) * (1 + 1.5 * Math.exp(-t * 30)); blast[i] = Math.tanh(c * 1.5) * Math.min(1, i / 25) * Math.min(1, (blast.length - i) / 6000); if (i % EACH === 0) yield; } } level(blast, 0.95); yield;
  // ---- the rumble: a dozen echoes run together, each later, lower and longer, over what's left rolling about ----
  const rumble = new Float32Array(LOW * 13); { const back = Array.from({ length: 15 }, (_, i) => ({ t: 0.12 + 6.4 * (i / 14) ** 1.35 + r() * 0.25, a: (0.35 + r() * 0.65) * Math.exp(-i * 0.12), d: 2.5 - i * 0.1 + r() * 0.6 })); let a = 0, b = 0, c = 0, g = 0, to = 1;
    for (let i = 0; i < rumble.length; i++) { const t = i / LOW; a += (w() - a) * 0.052; b += (a - b) * 0.06; c += (b - c) * 0.024; if (i % 1600 === 0) to = 0.5 + r() * 0.9; g += (to - g) * 0.0012; let e = 0.55 * Math.min(1, t / 0.08) * Math.exp(-t * 0.4); for (const q of back) if (t > q.t) e += q.a * Math.min(1, (t - q.t) / 0.05) * Math.exp(-(t - q.t) * q.d);
      rumble[i] = (b * 0.7 + (b - c) * 1.6) * e * (0.4 + 0.6 * g) * Math.min(1, (rumble.length - i) / LOW); if (i % EACH === 0) yield; } } level(rumble, 0.95); yield;
  // ---- the motor: a torrent of low noise with its crackle; it swells and gutters; it goes round without a join ----
  const long = RATE * 5, lap = RATE / 2, raw = new Float32Array(long + lap); { let a = 0, b = 0, d = 0, still = 0, g = 1, to = 1, s1 = 0, s2 = 0; for (let i = 0; i < raw.length; i++) {
    const x = w(); a += (x - a) * 0.24; b += (a - b) * 0.028; d += (b - d) * 0.02; if (i % 900 === 0) to = 0.55 + r() * 0.8; g += (to - g) * 0.0022;
    // (shocks: most small, now and then a great one; up in no time, back slower, and a little under)
    if (r() < 0.0065) s1 = Math.max(s1, 0.25 + 1.5 * r() ** 4); if (r() < 0.03) s2 = 0.12 + 0.3 * r(); s1 *= 0.9935; s2 *= 0.965;
    const v = (b * 3.4 + d * 3) * (0.75 + 0.25 * g) + a * 0.42 * g + (s1 * s1 * 1.9 + s2 * 0.6) * g + s1 * x * 0.16; still += (v - still) * 0.004; raw[i] = Math.tanh((v - still) * 0.62); if (i % EACH === 0) yield; } }
  const roar = raw.slice(0, long); for (let i = 0; i < lap; i++) { const k = i / lap; roar[i] = roar[i]! * Math.sqrt(k) + raw[long + i]! * Math.sqrt(1 - k); } level(roar, 0.9); yield;
  // ---- the launcher at work: a pump's hum and its gears' whine, oil rushing; whole turns of it, so it goes round too ----
  const works = new Float32Array(LOW * 2); { let a = 0, b = 0; const tail = LOW / 4, n = new Float32Array(works.length + tail); for (let i = 0; i < n.length; i++) { const x = w(); a += (x - a) * 0.5; b += (a - b) * 0.12; n[i] = a - b; } for (let i = 0; i < tail; i++) { const k = i / tail; n[i] = n[i]! * Math.sqrt(k) + n[works.length + i]! * Math.sqrt(1 - k); }
    for (let i = 0; i < works.length; i++) { const t = i / LOW, h = (f: number) => Math.sin(TWO * f * t); works[i] = Math.tanh((h(98) + 0.6 * h(196) + 0.35 * h(294.5) + 0.22 * h(490)) * 0.5 * (1 + 0.25 * h(12))) + 0.2 * h(686) * (1 + 0.5 * h(24.5)) + 0.09 * h(1372) + n[i]! * 0.42 * (1 + 0.3 * h(49)); } } level(works, 0.8);
  return { crack, body, rumble, roar, blast, works };
}

interface Siren { osc: OscillatorNode[]; band: BiquadFilterNode; horn: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode | null }
interface Roar { src: AudioBufferSourceNode; cut: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode | null }
export class DrillSound {
  /** (made once, for however many of these there are) */
  private static bufs: Record<keyof Samples, AudioBuffer> | null = null; private static making: Generator<void, Samples, void> | null = null;
  private n = -1; private readonly rung = new Set<Bang>(); private sirens: Siren[] = []; private readonly roars = new Map<Flight, Roar>(); private readonly cracked = new Set<Flight>(); private works: Roar | null = null; private worked = false; private echo: GainNode | null = null; private wait = 0;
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
    if (!DrillSound.bufs) { DrillSound.making ??= bangs(); const t0 = performance.now(); let q = DrillSound.making.next(); while (!q.done && performance.now() - t0 < 1) q = DrillSound.making.next(); if (q.done) { const v = q.value, buf = (s: Float32Array, rate = RATE) => { const b = this.ctx.createBuffer(1, s.length, rate); b.copyToChannel(s as Float32Array<ArrayBuffer>, 0); return b; }; DrillSound.bufs = { crack: buf(v.crack), body: buf(v.body), rumble: buf(v.rumble, LOW), roar: buf(v.roar), blast: buf(v.blast), works: buf(v.works, LOW) }; } }
    if (dt <= 0) return;
    // ---- the bangs, each once, as it gets here ----
    for (const b of h.bangs) { if (this.rung.has(b)) continue; const d = Math.hypot(b.x - x, b.y - y, b.z - z), late = h.t - b.t; if (late * SOUND < d) continue; this.rung.add(b); if (late * SOUND - d < 900) this.bang(b, d, late, panOf(b.x, b.z)); }
    if ((this.wait -= dt) > 0) return; this.wait = 1 / 30;
    this.wail(h, x, z, panOf); this.roar(h, x, y, z, panOf); this.work(h, x, y, z, panOf);
  }

  private bang(b: Bang, d: number, late: number, side: number): void {
    const v = DrillSound.bufs, burst = b.what === "burst", loud = bangLoud(d) * (burst ? 5 : 1.15); if (!v || loud < 0.004) return; this.last = { what: b.what, d, late, loud };
    const cut = bangCut(d) * (burst ? 1.5 : 1), near = Math.exp(-d / 1500);
    this.layer(v.crack, 1.1 * loud * near, cut, 1, side); this.layer(v.body, 1.7 * loud * (0.35 + 0.65 * Math.exp(-d / 3500)), Math.max(170, cut), burst ? 0.88 : 1, side);
    if (!burst) this.layer(v.blast, 1.5 * loud * (0.3 + 0.7 * Math.exp(-d / 1200)), Math.max(220, cut * 1.3), 1, side);
    // (a burst up in the sky comes again off the ground, and off whatever stands about, each time duller)
    else for (const [at, k, c] of [[0.09, 0.55, 0.8], [0.52, 0.36, 0.6], [1.15, 0.24, 0.45]] as const) this.layer(v.body, 1.7 * loud * k, Math.max(120, cut * c), 0.84 - at * 0.08, side * (0.6 - at), at);
    // (the rumble comes from all round; from far off it's lower, slower, and more of the whole)
    this.layer(v.rumble, (burst ? 2.2 : 1.7) * loud * (0.4 + 0.6 * Math.min(1, d / 2500)), Math.max(130, cut * 0.8), d > 2500 ? 0.86 : 1, side * 0.45);
  }
  private layer(buf: AudioBuffer, gain: number, cut: number, rate: number, pan: number, after = 0): void {
    if (gain < 0.004) return; const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.playbackRate.value = rate * (0.96 + Math.random() * 0.08); f.type = "lowpass"; f.Q.value = 0.2; f.frequency.value = Math.min(cut, 15000); g.gain.value = gain; s.connect(f).connect(g);
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(this.out); } else g.connect(this.out); s.start(c.currentTime + 0.005 + after); s.onended = () => g.disconnect();
  }
  private wail(h: DrillHeard, x: number, z: number, panOf: (x: number, z: number) => number): void {
    const c = this.ctx, t = c.currentTime; let any = false;
    h.sirens.forEach((s, i) => {
      const d = Math.hypot(s.x - x, s.z - z), far = sirenLoud(d), q = sirenAt(h.t - d / SOUND), loud = far * q.loud * 0.2; if (loud > 0.0008) any = true; let v = this.sirens[i];
      if (!v) { if (loud < 0.0008) return; const osc = [0, 1].map(() => { const o = c.createOscillator(); o.type = "sawtooth"; return o; }), band = c.createBiquadFilter(), gain = c.createGain(), pan = c.createStereoPanner ? c.createStereoPanner() : null, horn = c.createBiquadFilter(); band.type = "lowpass"; band.Q.value = 0.5; horn.type = "bandpass"; horn.frequency.value = 780; horn.Q.value = 0.55; gain.gain.value = 0; for (const o of osc) { o.connect(horn); o.start(); } horn.connect(band).connect(gain); gain.connect(this.echoes()); if (pan) gain.connect(pan).connect(this.out); else gain.connect(this.out); v = this.sirens[i] = { osc, band, horn, gain, pan }; }
      // (each its own motor, a hair apart, so they beat against each other; and on each two rings of slots, five for the other's six: a minor third)
      v.osc.forEach((o, k) => o.frequency.setTargetAtTime(Math.max(20, q.hz * (1 + i * 0.011) * (k ? 1.2 : 1)), t, 0.04)); v.band.frequency.setTargetAtTime(Math.min(airCut(d), 2600), t, 0.1); v.gain.gain.setTargetAtTime(loud, t, 0.05); v.pan?.pan.setTargetAtTime(panOf(s.x, s.z), t, 0.08);
    });
    if (!any && this.sirens.length && h.t > 45) this.hush();
  }
  /** what the sirens send back off the walls and the hangars: two late copies, duller, going round a few times */
  private echoes(): GainNode {
    if (this.echo) return this.echo; const c = this.ctx, e = this.echo = c.createGain(); e.gain.value = 0.42; for (const [at, back] of [[0.29, 0.34], [0.47, 0.26]] as const) { const d = c.createDelay(1), f = c.createBiquadFilter(), g = c.createGain(); d.delayTime.value = at; f.type = "lowpass"; f.frequency.value = 1300; g.gain.value = back; e.connect(d); d.connect(f); f.connect(g).connect(d); f.connect(this.out); } return e;
  }
  /** the launcher's own machinery, close by */
  private work(h: DrillHeard, x: number, y: number, z: number, panOf: (x: number, z: number) => number): void {
    const c = this.ctx, v = DrillSound.bufs, w = h.works, now = c.currentTime; if (!v) return; const d = w ? Math.hypot(w.x - x, w.y - y, w.z - z) : 1e9, how = w ? Math.max(w.turn, w.lift) : 0, near = d < 420 ? (1 / (1 + (d / 26) ** 1.3)) * (1 - d / 420) : 0, loud = 0.62 * near * Math.min(1, how * 3), on = how > 0.03; let k = this.works;
    // (set going, and brought up against its stops: a thud through the frame)
    if (on !== this.worked) { this.worked = on; if (near > 0.02) this.layer(v.body, 0.8 * near, 420, 1.9, panOf(w!.x, w!.z)); }
    if (!k) { if (loud < 0.004) return; k = this.works = this.loop(v.works, 0); }
    if (!on && loud <= 0) { k.gain.gain.setTargetAtTime(0, now, 0.12); k.src.stop(now + 0.8); this.works = null; return; }
    k.src.playbackRate.setTargetAtTime(0.62 + 0.42 * how + (w!.lift > w!.turn ? 0.16 : 0), now, 0.12); k.cut.frequency.setTargetAtTime(Math.min(6000, 90000 / Math.max(12, d)), now, 0.1); k.gain.gain.setTargetAtTime(loud, now, 0.08); k.pan?.pan.setTargetAtTime(panOf(w!.x, w!.z), now, 0.08);
  }
  private loop(buf: AudioBuffer, from: number): Roar {
    const c = this.ctx, src = c.createBufferSource(), cut = c.createBiquadFilter(), gain = c.createGain(), pan = c.createStereoPanner ? c.createStereoPanner() : null; src.buffer = buf; src.loop = true; cut.type = "lowpass"; cut.Q.value = 0.3; gain.gain.value = 0; src.connect(cut).connect(gain); if (pan) gain.connect(pan).connect(this.out); else gain.connect(this.out); src.start(c.currentTime, from); src.onended = () => gain.disconnect(); return { src, cut, gain, pan };
  }
  private roar(h: DrillHeard, x: number, y: number, z: number, panOf: (x: number, z: number) => number): void {
    const c = this.ctx, now = c.currentTime, v = DrillSound.bufs; if (!v) return;
    for (const { t, f } of h.fired) {
      const since = h.t - t;
      // (it came at you faster than its sound: a double crack, its nose's and its tail's, and then all the rest)
      if (!this.cracked.has(f) && since > 0) { const o = crackHeard(f, x, y, z); if (!o) this.cracked.add(f); else if (since >= o.at) { this.cracked.add(f); if (since - o.at < 0.5) { whereAt(f, o.left, P); const d = Math.hypot(P.x - x, P.y - y, P.z - z), k = 1.6 * bangLoud(d) * Math.exp(-d / 5000), side = panOf(P.x, P.z), cut = Math.max(900, bangCut(d) * 3); this.last = { what: "crack", d, late: since - o.left, loud: k }; this.layer(v.crack, k, cut, 0.9, side); this.layer(v.crack, k * 0.85, cut, 0.9, side, 0.014); this.layer(v.body, k * 0.5, 300, 1.2, side); } } }
      const q = leftAt(f, since, x, y, z); let k = this.roars.get(f);
      const on = q !== null && q < f.burn; if (!on) { if (k) { k.gain.gain.setTargetAtTime(0, now, 0.12); k.src.stop(now + 0.8); this.roars.delete(f); } continue; }
      // (its fuel burning: loudest as it leaves; far off the air between makes it come and go; it gutters out at the end)
      whereAt(f, q, P); const d = Math.hypot(P.x - x, P.y - y, P.z - z), far = Math.min(1, d / 2500), sway = 1 + far * 0.38 * (Math.sin(now * 5.3 + P.x) * 0.5 + Math.sin(now * 2.1) * 0.5), loud = 1.7 * bangLoud(d) * Math.min(1, 0.4 + q * 6) * (1 + 0.9 * Math.exp(-q * 1.3)) * sway * Math.min(1, (f.burn - q) / 0.3); if (!k && loud < 0.006) continue;
      if (!k) this.roars.set(f, k = this.loop(v.roar, Math.random() * 4));
      // (going away from you its note falls: no lower than half)
      whereAt(f, q + 0.1, N); const away = (Math.hypot(N.x - x, N.y - y, N.z - z) - d) / 0.1; k.src.playbackRate.setTargetAtTime(Math.min(1.5, Math.max(0.5, 1 / (1 + away / SOUND * 0.42))), now, 0.06);
      k.cut.frequency.setTargetAtTime(Math.min(12000, bangCut(d) * 2.6), now, 0.08); k.gain.gain.setTargetAtTime(loud, now, 0.05); k.pan?.pan.setTargetAtTime(panOf(P.x, P.z), now, 0.06);
    }
  }
  private hush(): void { const t = this.ctx.currentTime; for (const v of this.sirens) if (v) { v.gain.gain.setTargetAtTime(0, t, 0.1); for (const o of v.osc) { o.stop(t + 0.7); } v.osc[0]!.onended = () => { v.gain.disconnect(); }; } this.sirens = []; }
  private stop(): void { this.hush(); for (const k of this.roars.values()) k.src.stop(); this.roars.clear(); this.works?.src.stop(); this.works = null; this.worked = false; this.cracked.clear(); this.rung.clear(); this.echo?.disconnect(); this.echo = null; this.n = -1; }
}
const P = { x: 0, y: 0, z: 0 }, N = { x: 0, y: 0, z: 0 };

/**
 * What Terminal 2 sounds like: the murmur of a big hall, the chime and somebody calling a flight that you can
 * never quite make out, a scanner's beep, a stamp, a moving stair's hum. All of it worked out here (no
 * recordings): voices are a buzz through two ringing filters that move from vowel to vowel, and the hall is a
 * tail of echoes. `render` does the sums, in the terminal's worker.
 */
import { rng } from "./folk";

export const RATE = 24000;
export interface HallSounds { murmur: Float32Array; calls: Float32Array[]; hum: Float32Array }
/** vowels: where the mouth's two lowest rings are, Hz */
const VOWELS = [[310, 2100], [480, 1850], [680, 1250], [600, 950], [380, 850], [540, 1500], [300, 1700]] as const;

/** one voice going on for `secs`, added to `out` from `at` s: its pitch, Hz, and how loud */
function speak(out: Float32Array, at: number, secs: number, pitch: number, loud: number, r: () => number, loop: boolean): void {
  const n = Math.floor(secs * RATE), o = Math.floor(at * RATE); let k = 0, ph = 0, a1 = 0, a2 = 0, b1 = 0, b2 = 0, lp = 0; let f1 = 500, f2 = 1500, y1 = 0, y2 = 0;
  while (k < n) {
    // (a phrase of a few syllables, then a breath)
    const syll = 4 + Math.floor(r() * 8), tune = 1 + (r() - 0.5) * 0.12;
    for (let s = 0; s < syll && k < n; s++) {
      const len = Math.floor((0.11 + r() * 0.13) * RATE), v = VOWELS[Math.floor(r() * VOWELS.length)]!, hiss = r() < 0.3 ? 0.35 : 0.06, p0 = pitch * tune * (1.08 - 0.16 * s / syll) * (1 + (r() - 0.5) * 0.08), stress = 0.55 + r() * 0.45;
      for (let i = 0; i < len && k < n; i++, k++) {
        const e = Math.sin(Math.PI * Math.min(1, (i + 1) / len)) ** 0.6 * stress; f1 += (v[0] - f1) * 0.0016; f2 += (v[1] - f2) * 0.0016;
        ph += p0 / RATE; if (ph >= 1) ph -= 1; const src = (ph < 0.35 ? Math.sin(ph / 0.35 * Math.PI) : 0) - 0.22 + (r() - 0.5) * hiss * (i < len * 0.3 ? 1 : 0.2);
        // (two rings, one after the other's pitch)
        const c1 = 2 * 0.985 * Math.cos(6.2832 * f1 / RATE), c2 = 2 * 0.975 * Math.cos(6.2832 * f2 / RATE); const q1 = src * 0.05 + c1 * a1 - 0.970 * a2; a2 = a1; a1 = q1; const q2 = src * 0.05 + c2 * b1 - 0.951 * b2; b2 = b1; b1 = q2; lp += (q1 + 0.7 * q2 - lp) * 0.6;
        const x = lp * e * loud; let j = o + k; if (loop) j %= out.length; if (j < out.length) out[j]! += x;
      }
    }
    k += Math.floor((0.2 + r() * 0.75) * RATE); y1 = y2 = 0; void y1; void y2;
  }
}
/** the hall's tail of echoes over it, `secs` long; the highs go first */
function hall(x: Float32Array, secs: number, wet: number, loop: boolean): void {
  const combs = [0.0437, 0.0511, 0.0613, 0.0727, 0.0829, 0.0967].map(t => Math.floor(t * RATE)), sum = new Float32Array(x.length);
  for (const d of combs) { const g = Math.pow(0.001, d / RATE / secs), buf = new Float32Array(d); let i = 0, l = 0; for (let pass = loop ? 0 : 1; pass < 2; pass++) for (let k = 0; k < x.length; k++) { const y = buf[i]!; l += (y - l) * 0.42; buf[i] = x[k]! + l * g; if (++i === d) i = 0; if (pass) sum[k]! += y; } }
  for (const d of [Math.floor(0.0051 * RATE), Math.floor(0.0127 * RATE)]) { const b = new Float32Array(d); let i = 0; for (let k = 0; k < sum.length; k++) { const y = b[i]!, v = sum[k]! + y * 0.6; b[i] = v; sum[k] = y - v * 0.6; if (++i === d) i = 0; } }
  for (let k = 0; k < x.length; k++) x[k] = x[k]! * (1 - wet) + sum[k]! / 6 * wet * 1.6;
}
function level(x: Float32Array, to: number): void { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); if (m) for (let k = 0; k < x.length; k++) x[k]! *= to / m; }

export function* render(seed = 5): Generator<void, HallSounds, void> {
  const r = rng(seed), murmur = new Float32Array(RATE * 11);
  for (let v = 0; v < 15; v++) { speak(murmur, r() * 11, 11, v % 2 ? 105 + r() * 40 : 185 + r() * 55, 0.35 + r() * 0.65, r, true); yield; }
  hall(murmur, 2.4, 0.82, true); level(murmur, 0.8); yield;
  const calls: Float32Array[] = [];
  for (let c = 0; c < 3; c++) {
    const x = new Float32Array(RATE * 11);
    // (the chime: three notes, falling; or two, or the other way up)
    const notes = [[659.3, 523.3, 392], [523.3, 659.3, 784], [784, 587.3]][c]!; notes.forEach((f, i) => { const o = Math.floor(i * 0.42 * RATE); for (let k = 0; k < RATE * 1.6 && o + k < x.length; k++) { const t = k / RATE; x[o + k]! += (Math.sin(6.2832 * f * t) + 0.32 * Math.sin(6.2832 * f * 2.01 * t) * Math.exp(-t * 3)) * Math.exp(-t * 2.4) * Math.min(1, t * 120) * 0.16; } });
    const voice = new Float32Array(x.length); speak(voice, 1.9, 6.3, c === 1 ? 118 : 204, 1, r, false); level(voice, 0.34);
    // (through the ceiling's little loudspeakers: no lows, no highs)
    let hp = 0, lp = 0; for (let k = 0; k < x.length; k++) { hp += (voice[k]! - hp) * 0.09; lp += (voice[k]! - hp - lp) * 0.42; x[k]! += lp * 1.4; }
    hall(x, 2.8, 0.5, false); level(x, 0.8); calls.push(x); yield;
  }
  const hum = new Float32Array(RATE * 4); let a = 0, b = 0;
  for (let k = 0; k < hum.length; k++) { const t = k / RATE; a += ((r() - 0.5) - a) * 0.04; b += (a - b) * 0.2; hum[k] = b * 1.6 + 0.05 * Math.sin(6.2832 * 50 * t) + 0.03 * Math.sin(6.2832 * 100 * t) + 0.018 * Math.sin(6.2832 * 24 * t) * Math.sin(6.2832 * 3.25 * t); }
  // (its end run into its start, so it goes round without a click)
  const m = RATE / 4; for (let k = 0; k < m; k++) { const w = k / m; hum[k] = hum[k]! * w + hum[hum.length - m + k]! * (1 - w); }
  level(hum, 0.5); return { murmur, calls, hum: hum.subarray(0, hum.length - m).slice() };
}

/** it, played: into `out`, once there's something to play it with */
export class HallSound {
  private readonly bufs: { murmur: AudioBuffer; calls: AudioBuffer[]; hum: AudioBuffer };
  private readonly gain: GainNode; private readonly humGain: GainNode; private readonly src: AudioBufferSourceNode[] = [];
  private next = 14; private k = 0;
  constructor(private readonly ctx: AudioContext, private readonly out: AudioNode, s: HallSounds) {
    const buf = (x: Float32Array): AudioBuffer => { const b = ctx.createBuffer(1, x.length, RATE); b.copyToChannel(x as Float32Array<ArrayBuffer>, 0); return b; };
    this.bufs = { murmur: buf(s.murmur), calls: s.calls.map(buf), hum: buf(s.hum) };
    this.gain = ctx.createGain(); this.humGain = ctx.createGain(); this.gain.gain.value = this.humGain.gain.value = 0; this.gain.connect(out); this.humGain.connect(out);
    // (the murmur twice, out of step, one a little lower: no telling where it goes round)
    for (const [b, g, rate, from] of [[this.bufs.murmur, this.gain, 1, 0], [this.bufs.murmur, this.gain, 0.89, 5.3], [this.bufs.hum, this.humGain, 1, 0]] as const) { const n = ctx.createBufferSource(); n.buffer = b; n.loop = true; n.playbackRate.value = rate; n.connect(g); n.start(0, from); this.src.push(n); }
  }
  /** `inside` 0 … 1; how busy it is about you, 0 … 1; how near the nearest moving stair is, m */
  update(dt: number, inside: number, busy: number, stair: number): void {
    const t = this.ctx.currentTime; this.gain.gain.setTargetAtTime(inside * (0.035 + 0.17 * busy), t, 0.6); this.humGain.gain.setTargetAtTime(inside * 0.16 * Math.max(0, 1 - stair / 9) ** 2, t, 0.3);
    if (inside < 0.5) return;
    if ((this.next -= dt) > 0) return;
    this.next = 48 + (this.k * 37 % 50); const n = this.ctx.createBufferSource(), g = this.ctx.createGain(); n.buffer = this.bufs.calls[this.k++ % this.bufs.calls.length]!; g.gain.value = 0.26; n.connect(g).connect(this.out); n.start(); n.onended = () => g.disconnect();
  }
  /** something small close by: a scanner, a stamp, a till */
  small(what: "belt" | "scan" | "stamp" | "coin", d: number): void {
    const loud = 0.11 * Math.max(0, 1 - d / 12) ** 1.5; if (loud < 0.004) return;
    const c = this.ctx, t = c.currentTime, g = c.createGain(); g.connect(this.out);
    if (what === "stamp") { const n = c.createBufferSource(), f = c.createBiquadFilter(); n.buffer = this.bufs.hum; f.type = "lowpass"; f.frequency.value = 420; g.gain.setValueAtTime(loud * 9, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.09); n.connect(f).connect(g); n.start(t, 0.4, 0.12); n.onended = () => g.disconnect(); return; }
    const o = c.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(what === "scan" ? 1180 : what === "coin" ? 2100 : 640, t); if (what === "coin") o.frequency.setValueAtTime(2800, t + 0.06); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.006); g.gain.setTargetAtTime(0, t + (what === "scan" ? 0.09 : 0.12), 0.03); o.connect(g); o.start(t); o.stop(t + 0.4); o.onended = () => g.disconnect();
  }
  dispose(): void { for (const s of this.src) { try { s.stop(); } catch { /* not begun */ } } this.gain.disconnect(); this.humGain.disconnect(); }
}

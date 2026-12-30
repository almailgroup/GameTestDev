/**
 * A rifle fired at a range: worked out here, no recording. The crack (a hard edge and a breath of noise), the thump under it, and
 * the ground giving it back a moment after; from further off the crack goes first, and it all comes late.
 */
const SPEED = 343, REACH = 2200;
const shots = new WeakMap<BaseAudioContext, AudioBuffer[]>();
function make(ctx: BaseAudioContext, seed: number): AudioBuffer {
  const rate = ctx.sampleRate, n = Math.floor(rate * 1.5), b = ctx.createBuffer(1, n, rate), x = b.getChannelData(0); let s = seed * 9301 + 49297, lp = 0, lq = 0, ph = 0;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647 * 2 - 1, back = [0.061, 0.113, 0.187, 0.31].map(t => t * (1 + r() * 0.12));
  for (let i = 0; i < n; i++) {
    const t = i / rate, w = r(); lp += (w - lp) * 0.32; lq += (w - lq) * 0.045; ph += (46 + 120 * Math.exp(-t * 38)) / rate;
    let y = w * Math.exp(-t * 420) * 1.1 + lp * Math.exp(-t * 55) * 1.0 + lq * Math.exp(-t * 13) * 1.5 + Math.sin(6.2832 * ph) * Math.exp(-t * 24) * 0.75;
    // (the bank, the sheds, the hangars far behind)
    back.forEach((d, k) => { if (t > d) y += lq * Math.exp(-(t - d) * (15 - k * 2.5)) * (0.7 - k * 0.12); });
    x[i] = Math.tanh(y * 1.5) * Math.min(1, i / 12) * Math.min(1, (n - i) / 2000);
  }
  return b;
}
/** one shot, `d` m away and `pan` to the side, into `out` */
export function rifleShot(ctx: AudioContext, out: AudioNode, d: number, pan: number): void {
  if (d > REACH) return;
  let l = shots.get(ctx); if (!l) shots.set(ctx, l = [1, 2, 3].map(k => make(ctx, k)));
  const src = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(); src.buffer = l[Math.floor(Math.random() * l.length)]!; src.playbackRate.value = 0.95 + Math.random() * 0.1;
  g.gain.value = 0.85 / (1 + d / 28) * (1 - d / REACH); f.type = "lowpass"; f.Q.value = 0.3; f.frequency.value = 700 + 15000 * Math.exp(-d / 170);
  src.connect(f).connect(g); if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(out); } else g.connect(out);
  src.start(ctx.currentTime + d / SPEED);
}

import { PRAYERS, TODAY, type Prayer } from "../../world/life/prayer";
import type { Mosque, Mosques } from "../../world/real/mosques";
import { falloff } from "./mix";

/**
 * The call to prayer, from the mosques about you. At each prayer's time (world/life/prayer.ts) the nearest
 * begins, and one or two further off, over to other sides, begin after it, each a different muezzin's: faint
 * and dull from a kilometre away, clear as you come up to it. Nobody's call is heard from two places, and a
 * new one never starts over one that's still going on (the game's day is quick: Isha may come round before a
 * Maghrib that was called in full is over, and waits for it).
 *
 * The recordings are real ones (public/assets/audio/CREDITS.md), each played as it was called, whole, from
 * its first word to its last at its own pace and pitch: only how loud and how muffled it is goes by how far
 * off you are, and the menu holds it where it is. Each is fetched when it's first wanted, and let go of when
 * it's over; with its own volume at nothing, none is.
 */
export interface Recording { file: string; /** how long, s */ secs: number; /** it has the words that are only said at dawn ("prayer is better than sleep"), so it's Fajr's and no other's */ dawn?: boolean }
/**
 * The recordings there are (public/assets/audio/<file>.ogg and .m4a). This list is the one place that says so: with
 * none in it nothing's fetched or played, and the menu has no slider for it (settingsModel.ts); the times, the
 * boards, the phone's line and who goes to pray are as they are either way.
 */
export const RECORDINGS: readonly Recording[] = [];

/** heard this far, m; and in full this near */
export const CARRIES = 1500, CLOSE = 45;
/** how loud a mosque's call is `d` m away, 0 … 1 */
export const loudAt = (d: number): number => 0.62 * falloff(d, CLOSE, CARRIES) ** 0.72;
/** what the air and the houses between leave of it: nothing over this, Hz */
export const clearTo = (d: number): number => 750 + 7500 * Math.exp(-Math.max(0, d - CLOSE) / 380);

/** Someone's to call: where from, which recording, and how long after the time comes, s. */
export interface Caller { at: Mosque; of: Recording; after: number }
/**
 * Who calls a prayer about (x, z): the nearest mosque first, then others well apart from it, each with a
 * recording of its own. `day`: whose turn it is changes from prayer to prayer and day to day; `quick`: the
 * game's day is so short that the next prayer's time is only minutes off (after Maghrib: the shortest call, alone).
 */
export function callersFor(prayer: Prayer, mosques: Mosques, x: number, z: number, o: { day: number; most: number; quick: boolean; recordings?: readonly Recording[] }): Caller[] {
  const k = PRAYERS.indexOf(prayer), turn = Math.abs(o.day * 5 + k), alone = prayer === "maghrib" && o.quick;
  let of = (o.recordings ?? RECORDINGS).filter(r => !!r.dawn === (prayer === "fajr"));
  if (!of.length) return [];
  if (alone) of = [of.reduce((a, b) => (b.secs < a.secs ? b : a))]; else of = of.map((_, i) => of[(i + turn) % of.length]!);
  const out: Caller[] = [];
  for (const m of mosques.near(x, z, CARRIES * 0.8)) {
    if (out.length >= Math.min(of.length, o.most)) break;
    // (the next ones over on another side, or a good way off: a city's, not a pair of loudspeakers)
    if (out.some(c => Math.hypot(c.at.x - m.x, c.at.z - m.z) < 260)) continue;
    const i = out.length;
    out.push({ at: m, of: of[i]!, after: i ? 11 + i * 14 + ((m.id * 7 + turn * 3) % 11) : 2 + (m.id + turn) % 4 });
  }
  return out;
}

interface Voice { who: Caller; buf: AudioBuffer | null; src: AudioBufferSourceNode | null; far: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode | null; wait: number; /** how much of it's been heard, s; when it last began, by the context's clock */ heard: number; from: number; over: boolean }
/** its samples are kept at this rate, Hz: a loudspeaker's voice has no more in it, and a phone hasn't the memory to spare */
const RATE = 16000;
const onto = (a: number, b: number) => (((b - a) % 24) + 24) % 24;

export class CallToPrayer {
  private readonly out: GainNode;
  private voices: Voice[] = [];
  private was = NaN;
  private held = false;
  private next: Prayer | null = null;
  private rest = 0;
  /** the player's own volume for it, 0 … 1 */
  volume = 1;

  constructor(private readonly ctx: AudioContext, private readonly base: string, private readonly ext: "ogg" | "m4a", out: AudioNode, private readonly mosques: () => Mosques | null, private readonly most: number, private readonly recordings = RECORDINGS) {
    this.out = ctx.createGain();
    this.out.connect(out);
  }

  /** who's calling now (for the tests and the console) */
  get calling(): readonly { who: Caller; heard: number; gain: number }[] { return this.voices.map(v => ({ who: v.who, heard: this.heardOf(v), gain: v.gain.gain.value })); }

  /**
   * A few times a second, `dt` seconds since the last: the hour (`dayMinutes`: how long the game's day is), where
   * it's heard from, and `paused`: the call waits. `dull`: from inside a car, 0 … 1.
   */
  update(dt: number, o: { hour: number; dayMinutes: number; x: number; z: number; panOf: (x: number, z: number) => number; paused: boolean; dull: number }): void {
    const { ctx } = this, t = ctx.currentTime, was = this.was;
    this.out.gain.setTargetAtTime(this.volume, t, 0.15);
    if (o.paused !== this.held) { this.held = o.paused; for (const v of this.voices) if (o.paused) this.hold(v); }
    if (o.paused) return;
    this.was = o.hour;
    const went = Number.isNaN(was) ? 0 : onto(was, o.hour);
    // (its time came as the clock went on; not when it was set on, or back, by hand)
    if (went > 0 && went < 0.5) for (const p of PRAYERS) if (onto(was, TODAY.times[p]) < went) this.next = p;
    // (the prayer whose turn it was is long past)
    if (this.next && onto(TODAY.times[this.next], o.hour) > 1.6) this.next = null;
    if (this.volume <= 0) { this.next = null; this.stop(); return; }
    if (this.voices.length) this.rest = 9; else this.rest -= dt;
    if (this.next && !this.voices.length && this.rest <= 0) this.begin(this.next, o);
    for (const v of this.voices) this.tend(v, dt, o, t);
    if (this.voices.some(v => v.over)) this.voices = this.voices.filter(v => !v.over);
  }

  private begin(p: Prayer, o: { x: number; z: number; dayMinutes: number }): void {
    const list = this.mosques();
    this.next = null;
    if (!list) return;
    for (const who of callersFor(p, list, o.x, o.z, { day: Math.max(0, TODAY.day), most: this.most, quick: o.dayMinutes < 90, recordings: this.recordings })) {
      const { ctx } = this, far = ctx.createBiquadFilter(), gain = ctx.createGain(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      far.type = "lowpass"; far.Q.value = 0.2; gain.gain.value = 0;
      far.connect(gain); if (pan) gain.connect(pan).connect(this.out); else gain.connect(this.out);
      const v: Voice = { who, buf: null, src: null, far, gain, pan, wait: who.after, heard: 0, from: 0, over: false };
      this.voices.push(v);
      void this.fetch(who.of.file).then(b => { if (b) v.buf = b; else this.end(v); });
    }
  }

  private tend(v: Voice, dt: number, o: { x: number; z: number; panOf: (x: number, z: number) => number; dull: number }, t: number): void {
    if (v.over || (v.wait -= dt) > 0 || !v.buf) return;
    let d = Math.hypot(v.who.at.x - o.x, v.who.at.z - o.z);
    // (left behind out of earshot, driving: another mosque by you is as far on with its own)
    if (d > CARRIES) {
      const m = this.mosques()?.near(o.x, o.z, CARRIES * 0.7, m => this.voices.some(q => q !== v && Math.hypot(q.who.at.x - m.x, q.who.at.z - m.z) < 260)).find(m => m.d > 350);
      if (m) { v.who = { ...v.who, at: m }; d = m.d; }
    }
    if (!v.src) {
      if (v.heard >= v.buf.duration - 0.05) { this.end(v); return; }
      const s = v.src = this.ctx.createBufferSource();
      s.buffer = v.buf; s.connect(v.far); s.start(t, v.heard); v.from = t;
      s.onended = () => { if (v.src === s) this.end(v); };
      v.far.frequency.value = clearTo(d);
    }
    v.gain.gain.setTargetAtTime(loudAt(d) * (1 - 0.45 * o.dull), t, 0.6);
    v.far.frequency.setTargetAtTime(clearTo(d) * (1 - 0.8 * o.dull), t, 0.5);
    v.pan?.pan.setTargetAtTime(o.panOf(v.who.at.x, v.who.at.z) * 0.8, t, 0.3);
  }

  private heardOf(v: Voice): number { return v.heard + (v.src ? this.ctx.currentTime - v.from : 0); }
  /** (the menu's open: from where it got to, once it's shut) */
  private hold(v: Voice): void {
    const s = v.src;
    if (!s) return;
    v.heard = this.heardOf(v); v.src = null;
    v.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    s.onended = () => s.disconnect(); s.stop(this.ctx.currentTime + 0.3);
  }
  private end(v: Voice): void {
    v.over = true; v.buf = null;
    v.src?.disconnect(); v.src = null; (v.pan ?? v.gain).disconnect();
  }
  /** Nobody's heard any more (its volume's been turned right down). */
  private stop(): void { for (const v of this.voices) { this.hold(v); const w = v; setTimeout(() => this.end(w), 500); } this.voices = []; }

  private async fetch(file: string): Promise<AudioBuffer | null> {
    for (const ext of [this.ext, this.ext === "ogg" ? "m4a" : "ogg"]) {
      const ab = await fetch(`${this.base}${file}.${ext}`).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
      if (!ab) continue;
      let by: BaseAudioContext = this.ctx;
      try { by = new OfflineAudioContext(1, 1, RATE); } catch { /* (at the context's own rate, then) */ }
      const b = await new Promise<AudioBuffer | null>(res => { void by.decodeAudioData(ab, res, () => res(null))?.catch(() => res(null)); });
      if (b) return b;
    }
    return null;
  }
}

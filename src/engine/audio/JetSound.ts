import type { JetId } from "../../world/real/military/types";
import type { Bank } from "./bank";
import { JetPath, SOUND, emptyThen, type JetHeard, type Then } from "./jetPath";

export type { JetHeard } from "./jetPath";

/** Which recordings a jet's engines are played by, how high they sing, how loud each part is (the whine as if from `off` m: big fans carry), and whether there are two of them side by side. */
export const JET_VOICES: Record<JetId, { whine: "jet" | "bomber" | "plane"; roar: "jet" | "bomber" | "plane"; pitch: number; sing: number; off: number; loud: number; burn: number; twin: boolean }> = {
  f16: { whine: "jet", roar: "jet", pitch: 1, sing: 1, off: 45, loud: 1, burn: 1, twin: false },
  f15: { whine: "jet", roar: "jet", pitch: 0.93, sing: 1.1, off: 45, loud: 1.2, burn: 1.25, twin: true },
  f18: { whine: "jet", roar: "jet", pitch: 1.07, sing: 1.1, off: 45, loud: 1.12, burn: 1.12, twin: true },
  // (the A-10's are big, slow fans: an airliner's, only smaller; the E-767's are an airliner's)
  a10: { whine: "plane", roar: "plane", pitch: 1.24, sing: 1.1, off: 100, loud: 0.42, burn: 0, twin: true },
  b52: { whine: "bomber", roar: "bomber", pitch: 1, sing: 1.5, off: 210, loud: 1.3, burn: 0, twin: true },
  e767: { whine: "plane", roar: "plane", pitch: 0.92, sing: 0.9, off: 90, loud: 0.62, burn: 0, twin: true },
};

export interface JetLevels { whine: number; roar: number; burner: number; crackle: number; /** how much of its bass is heard, dB */ low: number; /** the highest the air lets through, Hz */ cut: number }
export const jetLevels = (): JetLevels => ({ whine: 0, roar: 0, burner: 0, crackle: 0, low: 0, cut: 15000 });

/** engines idling: as far as `thrust` goes with the lever shut */
const IDLE = 0.06;
const clamp = (x: number): number => Math.min(1, Math.max(0, x)), bell = (x: number): number => Math.exp(-x * x);

/** the highest note that's still there after `d` m of dry air, Hz: it takes the top off first */
export const airCut = (d: number): number => Math.min(15000, Math.max(110, 1000 * (1500 / Math.max(1, d)) ** 0.62));

/**
 * How loud each part of a jet is `d` m off, `ahead` the cosine of how far off its nose you are (1 dead ahead, −1 behind).
 * The whine comes out of the front; the roar, and the burner's crackle most of all, tears out behind,
 * loudest some 140° off the nose, which is why it breaks over you once it has gone by.
 */
export function jetLoudness(type: JetId, thrust: number, burner: number, d: number, ahead: number, out: JetLevels): JetLevels {
  const v = JET_VOICES[type], off = Math.acos(Math.min(1, Math.max(-1, ahead))) * 180 / Math.PI, t = clamp(thrust), b = clamp(burner) * v.burn;
  // (over the horizon it's gone; close by it's still growing, but not by what it truly would)
  const u = clamp((d - 9000) / 4000), far = 1 - u * u * (3 - 2 * u), w = clamp((ahead + 0.4) / 1.1);
  const k = (d > 160 ? (160 / d) ** 0.6 : (160 / Math.max(25, d)) ** 0.3) * far, back = bell((off - 140) / 38);
  out.whine = 1.35 * v.sing * clamp(t / IDLE) ** 0.7 * (1 - 0.35 * t) * (v.off / Math.max(v.off * 0.7, d)) ** 0.8 * (0.2 + 0.8 * w * w * (3 - 2 * w)) * far;
  out.roar = 3.6 * v.loud * Math.max(0, t - 0.03) ** 1.15 * k * (0.36 + 0.64 * back);
  out.burner = 3.6 * b * k * (0.36 + 0.64 * back);
  out.crackle = 2.3 * b * k * (0.06 + 0.94 * bell((off - 140) / 25));
  out.low = -6 + 9 * back; out.cut = airCut(d);
  return out;
}

/** What a sound that comes `f` times as fast is played at: just that, but past half as fast again held back more and more (coming at you near the speed of sound it'd be all squeak). */
export const jetPitch = (f: number): number => f > 1.5 ? 1.5 + 1.1 * (1 - Math.exp(-(f - 1.5) / 1.1)) : Math.max(0.33, f);

/** how fast its engine's whine turns for its power: winding up to idle, then on */
export const spool = (thrust: number): number => thrust < IDLE ? 0.3 + 0.55 * Math.max(0, thrust) / IDLE : 0.85 + 0.33 * ((thrust - IDLE) / (1 - IDLE)) ** 0.7;

/** what's about the ear: how high it is above the ground, m, and how built up it is there, 0 … 1 */
export interface Around { alt: number; urban: number }
const OPEN: Around = { alt: 1.7, urban: 0.5 };

interface Track {
  id: number; type: JetId; airborne: boolean; path: JetPath; then: Then; levels: JetLevels;
  /** its burner coming up or going out; how much of it was last heard (−1: nothing yet), and how many of its moments */
  lead: number; burn: number; heardBurn: number; many: number; boomed: number;
  loud: number; seen: number; wander: number; seed: number; voice: Voice | null;
}
interface Voice {
  g: { whine: GainNode; roar: GainNode; burner: GainNode; crackle: GainNode };
  whine: AudioBufferSourceNode | null; second: AudioBufferSourceNode | null; roar: AudioBufferSourceNode | null; burner: AudioBufferSourceNode | null; crackle: AudioBufferSourceNode | null;
  shelf: BiquadFilterNode; air: BiquadFilterNode; bounce: DelayNode | null; bounced: GainNode | null; pan: StereoPannerNode | null; tail: GainNode | null; end: AudioNode;
}

/** turned down to 0.56, and rounded off below 0.78: nothing of it goes past that */
const SOFT = Float32Array.from({ length: 1025 }, (_, i) => { const x = (i - 512) / 512 * 0.56 * 2, a = Math.abs(x); return Math.sign(x) * (a < 0.4 ? a : 0.4 + 0.38 * Math.tanh((a - 0.4) / 0.38)); });

/** how often it's worked out, s; how quickly a voice follows, s */
const TICK = 1 / 30, TC = 0.05, LEAD = TC + TICK / 2;
/** nearer than this a jet's followed, m; quieter than this it isn't played */
const REACH = 16000, LEAST = 0.012;

/**
 * The air force's jets, the few loudest where you are. Each is heard from where it was when the sound
 * left it (jetPath.ts), at the pitch that makes: whine as it comes, and as it goes the tearing roar and
 * the crackle of its burner, dulled by the air between, a little of it off the ground under you (the
 * hollow sweep of a jet going over) and a rumble left rolling about the buildings. Its burner lights
 * with a thump and comes up over half a second. One faster than sound isn't heard at all till its
 * boom gets here, and its roar behind it.
 * They have a limit of their own, so four burners don't drown out the game or break up.
 * On a phone (`simple`): no ground, no rumble, no separate crackle.
 */
export class JetSound {
  private readonly tracks = new Map<number, Track>();
  private readonly best: Track[] = [];
  private clock = 0;
  private wait = 0;
  private since = 0;
  private quiet = 0;
  private bus: { in: GainNode; trim: WaveShaperNode; echo: GainNode | null; on: boolean } | null = null;
  private lx = NaN; private ly = 0; private lz = 0; private ux = 0; private uy = 0; private uz = 0;
  /** its voices playing */
  count = 0;
  /** booms and burners lighting still sounding */
  private shots = 0;

  constructor(private readonly ctx: BaseAudioContext, private readonly bank: Bank, private readonly out: AudioNode, private readonly most: number, private readonly simple = false) {}

  /** Once a frame (it does its work thirty times a second): the jets, and the ear at (x, y, z). `dt` 0: the game's paused, and nothing moves on. */
  update(dt: number, jets: readonly JetHeard[], x: number, y: number, z: number, panOf: (x: number, z: number) => number, around: Around = OPEN): void {
    if (dt <= 0 || (!jets.length && !this.tracks.size && !this.bus?.on)) return;
    this.clock += dt; this.since += dt;
    if ((this.wait -= dt) > 0) return;
    const step = this.since, now = this.clock; this.since = 0; this.wait = Math.max(0, this.wait + TICK);
    this.ear(step, x, y, z);
    for (const j of jets) this.follow(j, step, now, x, y, z);
    const { best } = this; best.length = 0;
    for (const k of this.tracks.values()) {
      this.listen(k, step, now, x, y, z);
      // (gone, and the last of it's been heard; or too far to ever be)
      if (k.seen < now && (k.then.many === 0 || now - k.seen > 45)) { this.release(k); this.tracks.delete(k.id); continue; }
      if (k.loud < LEAST) continue;
      let i = best.length; const score = k.loud * (k.voice ? 1.3 : 1);
      while (i > 0 && best[i - 1]!.loud * (best[i - 1]!.voice ? 1.3 : 1) < score) i--;
      if (i < this.most) { best.splice(i, 0, k); if (best.length > this.most) best.length = this.most; }
    }
    for (const k of this.tracks.values()) if (k.voice && !best.includes(k)) this.release(k);
    for (const k of best) this.play(k, panOf, y, around);
    // (none for a while: nothing left running)
    this.quiet = this.count || this.shots ? 0 : this.quiet + step;
    if (this.bus?.on && this.quiet > 8) { this.bus.trim.disconnect(); this.bus.on = false; }
  }

  /** how it's going, for a look in the console and the tests */
  report(): { id: number; d: number; behind: number; shift: number; loud: number; playing: boolean }[] {
    return [...this.tracks.values()].map(k => ({ id: k.id, d: k.then.d, behind: this.clock - k.then.t, shift: k.then.shift, loud: k.loud, playing: !!k.voice }));
  }

  /** the ear's own speed: a car's, or a jet's; not a cut from one camera to another */
  private ear(step: number, x: number, y: number, z: number): void {
    const vx = (x - this.lx) / step, vy = (y - this.ly) / step, vz = (z - this.lz) / step, k = 1 - Math.exp(-step * 9);
    if (Math.hypot(vx, vy, vz) < 900) { this.ux += (vx - this.ux) * k; this.uy += (vy - this.uy) * k; this.uz += (vz - this.uz) * k; }
    else if (Number.isNaN(this.lx)) this.ux = this.uy = this.uz = 0;
    this.lx = x; this.ly = y; this.lz = z;
  }

  private follow(j: JetHeard, step: number, now: number, x: number, y: number, z: number): void {
    const d = Math.hypot(j.x - x, j.y - y, j.z - z); let k = this.tracks.get(j.id);
    if (!k) {
      if (d > REACH || (j.thrust <= 0 && j.burner <= 0)) return;
      this.tracks.set(j.id, k = { id: j.id, type: j.type, airborne: j.airborne, path: new JetPath(), then: emptyThen(), levels: jetLevels(), lead: 0, burn: j.burner, heardBurn: -1, many: -1, boomed: -99, loud: 0, seen: now, wander: 0, seed: (Math.imul(j.id + 7, 0x9e3779b1) >>> 0) || 1, voice: null });
    } else if (d > REACH * 1.15 && !k.voice) { this.tracks.delete(j.id); return; }
    k.type = j.type; k.airborne = j.airborne; k.seen = now;
    // (lit, it takes half a second to come up; cut, a little less to go)
    k.burn = j.burner > k.burn ? Math.min(j.burner, k.burn + step / 0.5) : Math.max(j.burner, k.burn - step / 0.35);
    if (k.path.add(now, j, k.burn)) { k.many = -1; k.heardBurn = -1; }
    // (its boom has to be here before it is)
    if (d < 9000 && Math.hypot(j.vx, j.vy, j.vz) > SOUND) this.bank.ready("jet");
  }

  /** What reaches the ear of it now. */
  private listen(k: Track, step: number, now: number, x: number, y: number, z: number): void {
    // (what'll be heard by the time its voice has got there: it's on its way already, unless it's right beside you)
    const soon = k.lead = Math.min(LEAD, k.then.d / 900), h = k.path.hear(now + soon, x + this.ux * soon, y + this.uy * soon, z + this.uz * soon, this.ux, this.uy, this.uz, k.then), was = k.many; k.many = h.many;
    if (!h.many) { k.loud = 0; return; }
    const d = h.d, l = jetLoudness(k.type, h.thrust, h.burner, d, d > 0.01 ? ((x - h.x) * h.fx + (y - h.y) * h.fy + (z - h.z) * h.fz) / d : 0, k.levels);
    // several of its moments at once, where there were none (or one): it's gone by faster than sound, and here's its wave
    if (was >= 0 && h.many > was && now - k.boomed > 1.2 && Math.hypot(h.vx, h.vy, h.vz) > SOUND * 0.95) { k.boomed = now; this.boom(k); }
    // (what's coming is a little louder than what's going, however loud it is; and more air than a mile or so makes it come and go)
    k.wander += -k.wander * Math.min(1, step / 1.1) + (this.random(k) - 0.5) * 3.4 * Math.sqrt(step / 1.1);
    const on = Math.min(1.8, Math.max(0.6, h.shift)) ** 0.6 * 10 ** (k.wander * Math.min(4.5, 0.5 + d / 600) / 20) * (1 + 0.1 * Math.sin(now * (3.6 + 2.2 * (k.id * 0.618 % 1)) + k.id)) * (h.shift < 0.12 ? 0 : 1) * clamp(0.2 + (now - k.boomed) / 1.1);
    l.whine *= on; l.roar *= on; l.burner *= on; l.crackle *= on;
    k.loud = l.whine + l.roar + l.burner;
    if (h.burner > 0.02 && k.heardBurn >= 0 && k.heardBurn <= 0.02) this.light(k);
    k.heardBurn = h.burner;
  }

  private play(k: Track, panOf: (x: number, z: number) => number, y: number, around: Around): void {
    const { bank } = this, c = JET_VOICES[k.type], t = this.ctx.currentTime, h = k.then, l = k.levels, fresh = !k.voice, v = k.voice ??= this.take(), from = k.id * 0.37 % 1, now = this.clock;
    const rich = !this.simple, lit = h.burner > 0 || k.burn > 0;
    // (no two engines turn quite alike: a pair's whines beat against each other, slowly)
    const own = 1 + 0.0025 * ((k.id * 0.618 + 0.1) % 1 - 0.5) + 0.0012 * Math.sin(now * 0.31 + k.id), pitch = jetPitch(h.shift) * own, spun = spool(h.thrust) * c.pitch * pitch, roars = (0.82 + 0.18 * h.thrust) * pitch;
    if (fresh) { v.shelf.gain.value = l.low; v.air.frequency.value = l.cut; if (v.pan) v.pan.pan.value = panOf(h.x, h.z); }
    v.whine ??= bank.start(c.whine, "whine", v.g.whine, { from, rate: spun }); v.roar ??= bank.start(c.roar, "roar", v.g.roar, { from: k.id * 0.61 % 1, rate: roars });
    if (c.twin && rich) v.second ??= bank.start(c.whine, "whine", v.g.whine, { from: (from + 0.43) % 1, rate: spun });
    if (lit) { v.burner ??= bank.start("jet", "burner", v.g.burner, { from, rate: pitch }); if (rich) v.crackle ??= bank.start("jet", "crackle", v.g.crackle, { from: (from + 0.29) % 1, rate: pitch }); }
    v.g.whine.gain.setTargetAtTime(l.whine * (v.second ? 0.71 : 1), t, TC); v.g.roar.gain.setTargetAtTime(l.roar, t, TC);
    v.g.burner.gain.setTargetAtTime(l.burner * (rich ? 1 : 1.2), t, TC); v.g.crackle.gain.setTargetAtTime(l.crackle, t, TC);
    v.whine?.playbackRate.setTargetAtTime(spun, t, TC); v.second?.playbackRate.setTargetAtTime(spun * 1.0017, t, TC);
    v.roar?.playbackRate.setTargetAtTime(roars, t, TC); v.burner?.playbackRate.setTargetAtTime((0.9 + 0.1 * h.burner) * pitch, t, TC); v.crackle?.playbackRate.setTargetAtTime(pitch, t, TC);
    v.shelf.gain.setTargetAtTime(l.low, t, 0.1); v.air.frequency.setTargetAtTime(l.cut, t, 0.1); v.pan?.pan.setTargetAtTime(panOf(h.x, h.z), t, 0.08);
    if (v.bounce && v.bounced) {
      // (what comes up off the ground is that much later: less and less as it gets low)
      const up = Math.max(0, h.y - y) / Math.max(1, h.d), high = Math.min(40, Math.max(1.2, around.alt));
      v.bounce.delayTime.setTargetAtTime(2 * high * up / SOUND, t, 0.08); v.bounced.gain.setTargetAtTime(0.5 * clamp(1.4 - high / 30), t, 0.2);
    }
    v.tail?.gain.setTargetAtTime((k.airborne ? 0.16 : 0.3) * (0.5 + around.urban) * clamp(1.5 - around.alt / 150), t, 0.3);
  }

  /** where they all go: held together at the top, and the rumble that's left rolling round */
  private line(): NonNullable<JetSound["bus"]> {
    const c = this.ctx; this.quiet = 0;
    if (!this.bus) {
      const all = c.createGain(), hold = c.createDynamicsCompressor(), half = c.createGain(), trim = c.createWaveShaper(); let echo: GainNode | null = null;
      hold.threshold.value = -12; hold.knee.value = 8; hold.ratio.value = 9; hold.attack.value = 0.003; hold.release.value = 0.22;
      // (a compressor turns itself up by as much as it may take off: not wanted; and it lets the first few thousandths of a second of a boom by)
      trim.curve = SOFT; half.gain.value = 0.5; all.connect(hold); hold.connect(half); half.connect(trim);
      if (!this.simple) {
        echo = c.createGain(); const dull = c.createBiquadFilter(); dull.type = "lowpass"; dull.frequency.value = 520; dull.Q.value = 0.3; echo.connect(dull);
        for (const [late, back] of [[0.23, 0.42], [0.41, 0.5], [0.67, 0.46]] as const) {
          const d = c.createDelay(1), g = c.createGain(); d.delayTime.value = late; g.gain.value = back; dull.connect(d); d.connect(g); g.connect(d); d.connect(all);
        }
      }
      this.bus = { in: all, trim, echo, on: false };
    }
    if (!this.bus.on) { this.bus.trim.connect(this.out); this.bus.on = true; }
    return this.bus;
  }

  private take(): Voice {
    const c = this.ctx, bus = this.line(), gain = (to: AudioNode) => { const g = c.createGain(); g.gain.value = 0; g.connect(to); return g; };
    const air = c.createBiquadFilter(), shelf = c.createBiquadFilter(), pan = c.createStereoPanner ? c.createStereoPanner() : null, end = pan ?? air;
    air.type = "lowpass"; air.Q.value = 0.2; air.frequency.value = 1500; shelf.type = "lowshelf"; shelf.frequency.value = 170; shelf.gain.value = -6; shelf.connect(air);
    if (pan) { air.connect(pan); pan.connect(bus.in); } else air.connect(bus.in);
    let bounce: DelayNode | null = null, bounced: GainNode | null = null, tail: GainNode | null = null;
    if (!this.simple) { bounce = c.createDelay(0.3); bounced = gain(end === air ? bus.in : end); air.connect(bounce); bounce.connect(bounced); if (bus.echo) { tail = gain(bus.echo); air.connect(tail); } }
    this.count++;
    return { g: { whine: gain(air), roar: gain(shelf), burner: gain(shelf), crackle: gain(air) }, whine: null, second: null, roar: null, burner: null, crackle: null, shelf, air, bounce, bounced, pan, tail, end };
  }

  private release(k: Track): void {
    const v = k.voice; if (!v) return; k.voice = null; this.count--;
    const t = this.ctx.currentTime; let last: AudioBufferSourceNode | null = null;
    for (const g of [v.g.whine, v.g.roar, v.g.burner, v.g.crackle]) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.25); }
    for (const s of [v.whine, v.second, v.roar, v.burner, v.crackle]) if (s) { s.stop(t + 1.8); last = s; }
    const free = () => { v.air.disconnect(); v.end.disconnect(); v.tail?.disconnect(); };
    if (last) last.onended = free; else free();
  }

  /** One of its moments, from where it was: through as much air, on its side. */
  private shot(k: Track, key: "boom" | "light", loud: number, rate: number): void {
    if (this.shots >= 3 || loud < 0.01) return;
    if (!this.bank.ready("jet")) return;
    const c = this.ctx, bus = this.line(), s = c.createGain(), f = c.createBiquadFilter(), src = this.bank.start("jet", key, f, { rate, at: c.currentTime + k.lead }); if (!src) return;
    f.type = "lowpass"; f.Q.value = 0.2; f.frequency.value = Math.max(key === "boom" ? 900 : 200, k.levels.cut); s.gain.value = loud; f.connect(s); s.connect(bus.in); if (bus.echo) s.connect(bus.echo);
    this.shots++; src.onended = () => { this.shots--; s.disconnect(); f.disconnect(); };
  }
  private boom(k: Track): void { this.shot(k, "boom", 2.6 * (700 / Math.max(300, k.then.d)) ** 0.75, 1.45); }
  private light(k: Track): void { this.shot(k, "light", 0.5 * k.levels.burner / Math.max(0.02, k.then.burner), 0.95 + 0.1 * this.random(k)); }

  private random(k: Track): number { let s = k.seed; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; k.seed = s >>> 0 || 1; return k.seed / 4294967296; }
}

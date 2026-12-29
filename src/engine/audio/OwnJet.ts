import type { JetId } from "../../world/real/military/types";
import { JET_VOICES, jetPitch } from "./JetSound";
import { SOUND } from "./jetPath";
import { clamp, OwnPlane, type PlaneHeardFrom, type PlaneMix } from "./OwnPlane";

/** The jet the player's flying, as it's heard. `air` is, as a plane's, its speed as the air at sea level would feel it, m/s. */
export interface JetHeardFrom extends PlaneHeardFrom {
  type: JetId;
  /** its afterburner 0 … 1, how many times the speed of sound, and how many g's */
  burner: number; mach: number; g: number;
  /** where the eye is off its nose, as a cosine: 1 straight ahead of it … −1 straight behind (left out: a chase view's) */
  ahead?: number;
}
export interface JetMix extends PlaneMix { hum: number; burner: number; crackle: number; /** how high its whine sings, 1 as recorded */ spin: number }
export const emptyJetMix = (): JetMix => ({ whine: 0, roar: 0, wind: 0, rush: 0, roll: 0, motor: 0, shake: 0, hum: 0, burner: 0, crackle: 0, spin: 0.3 });

const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, sq = (x: number): number => x * x;
/** how far `engine` goes with them idling (as Fly gives a plane's) */
const IDLE = 0.14;

/** How loud each part of it is (pure: the tests run it). `burner`: as far as it has come up. */
export function jetMix(h: JetHeardFrom, burner: number, out: JetMix): JetMix {
  const v = JET_VOICES[h.type], e = clamp(h.engine), near = h.inside ? 1 : (45 / Math.max(45, h.far)) ** 0.7, q = sq(Math.min(1.35, h.air / 230)), b = clamp(burner) * v.burn;
  const ahead = h.ahead ?? -0.78, back = Math.exp(-sq((Math.acos(Math.min(1, Math.max(-1, ahead))) * 180 / Math.PI - 140) / 42)), front = smooth(-0.4, 0.7, ahead);
  // (faster than sound, outside: ahead of its cone there's next to nothing of it to hear)
  const cone = h.inside || h.mach <= 1 || h.ahead === undefined ? 1 : 0.1 + 0.9 * smooth(-0.12, 0.05, -ahead - Math.sqrt(1 - 1 / sq(h.mach)));
  const wound = Math.min(1, e / IDLE), up = clamp((e - IDLE) / (1 - IDLE));
  out.spin = 0.28 + 0.57 * wound + 0.33 * up ** 0.7;
  out.whine = v.sing * Math.sqrt(wound) * (h.inside ? 0.34 - 0.16 * up : (0.26 + 0.42 * front) * (1 - 0.35 * up) * near * cone);
  out.roar = v.loud * (wound > 0.3 ? 1 : 0) * (0.04 * wound + up ** 1.4) * (h.inside ? 0.34 : 1.15 * (0.35 + 0.65 * back) * near * cone);
  out.burner = b * (h.inside ? 0.85 : 1.7 * (0.35 + 0.65 * back) * near * cone);
  out.crackle = b * (h.inside ? 0.05 : 1.05 * (0.1 + 0.9 * back) * near * cone);
  // (inside: what comes through the frame of it, whatever the lever says)
  out.hum = h.inside ? 0.16 * wound + 0.22 * up : 0;
  // (the air tearing over the canopy, and loudest of all as it's pushed to the speed of sound)
  out.wind = (h.inside ? 0.42 : 0.2) * q * (1 + 0.35 * Math.exp(-sq((h.mach - 0.99) / 0.05)));
  out.rush = (h.inside ? 0.22 : 0.26) * q * (0.75 * h.gear + 0.4 * h.flaps + 0.85 * h.spoilers) * near;
  out.roll = h.onGround ? (h.inside ? 0.3 : 0.24) * clamp(h.ground / 75) ** 0.8 * (1 + 0.8 * h.soft) * near + 0.3 * h.scrape * clamp(h.ground / 20) : 0;
  out.motor = (h.gearMoves ? 0.05 : 0) + (h.flapsMove ? 0.02 : 0); if (!h.inside) out.motor *= 0.35 * near;
  // (pulled hard, or near stalling, the air breaks away off the wings and shakes the whole of it)
  const hard = clamp((Math.abs(h.g) - 4) / 5) * clamp(h.air / 110); out.shake = (h.inside ? 0.42 : 0.2) * Math.min(1, Math.max(h.buffet, 0.75 * hard));
  return out;
}

type Part = "hum" | "burner" | "crackle";
const PARTS: readonly Part[] = ["hum", "burner", "crackle"], SHARED: readonly (keyof PlaneMix)[] = ["whine", "roar", "wind", "rush", "roll", "motor", "shake"];
interface Extra { g: Record<Part, GainNode>; src: Record<Part, AudioBufferSourceNode | null>; low: BiquadFilterNode; judder: GainNode; stop: AudioScheduledSourceNode[] }

/**
 * A jet flown from inside or seen from outside: OwnPlane's air, wheels, gear and shaking, with a fighter's
 * own engines, its burner (a thump and a push in the back as it lights, then the roar coming up over half
 * a second) and the hum of its frame. Its engines wind up from nothing and run down again as it's started and shut off.
 */
export class OwnJet extends OwnPlane {
  override readonly mix: JetMix = emptyJetMix();
  private more: Extra | null = null;
  private burn = 0;
  private was = { t: -1, far: -1, burner: 0, running: true, type: "" as JetId | "" };
  private shift = 1;

  override update(h: JetHeardFrom | null): void {
    if (!h) { this.off(); return; }
    // (another one: from the start again, its engines aren't the last one's)
    if (this.on && this.was.type !== h.type) this.off();
    const s = this.on ??= this.start(), x = this.more ??= this.extra(), t = this.ctx.currentTime, v = JET_VOICES[h.type], dt = this.was.t < 0 ? 0 : Math.min(0.2, Math.max(0, t - this.was.t));
    if (this.was.t < 0) { this.burn = h.burner; this.was.burner = h.burner; this.was.running = h.running; }
    this.burn = h.burner > this.burn ? Math.min(h.burner, this.burn + dt / 0.5) : Math.max(h.burner, this.burn - dt / 0.35);
    const m = jetMix(h, this.burn, this.mix), { bank } = this;
    s.whine ??= bank.start(v.whine, "whine", s.g.whine, { from: 0.2 }); s.roar ??= bank.start(v.roar, "roar", s.g.roar, { from: 0.5 }); s.roll ??= bank.start("car", "roll", s.g.roll, { from: 0.3 });
    x.src.hum ??= bank.start("cockpit", "hum", x.g.hum, { from: 0.1 });
    if (v.burn) { x.src.burner ??= bank.start("jet", "burner", x.g.burner, { from: 0.4 }); x.src.crackle ??= bank.start("jet", "crackle", x.g.crackle, { from: 0.7 }); }
    for (const k of SHARED) s.g[k].gain.setTargetAtTime(m[k], t, k === "motor" ? 0.06 : 0.12);
    for (const k of PARTS) x.g[k].gain.setTargetAtTime(m[k], t, k === "hum" ? 0.2 : 0.05);
    // (a view that stays put while it goes by: its pitch, by how fast it's coming or going; a cut to another view isn't it moving)
    const speed = dt > 0 && !h.inside ? (h.far - this.was.far) / dt : 0; if (Math.abs(speed) < 700) this.shift += (jetPitch(SOUND / Math.max(60, SOUND + speed)) - this.shift) * (1 - Math.exp(-dt * 8));
    if (h.inside) this.shift = 1;
    s.whine?.playbackRate.setTargetAtTime(m.spin * v.pitch * this.shift, t, 0.1); s.roar?.playbackRate.setTargetAtTime((0.78 + 0.22 * h.engine) * this.shift, t, 0.1);
    x.src.hum?.playbackRate.setTargetAtTime(0.7 + 0.35 * h.engine, t, 0.2); x.src.burner?.playbackRate.setTargetAtTime((0.9 + 0.1 * this.burn) * this.shift, t, 0.08); x.src.crackle?.playbackRate.setTargetAtTime(this.shift, t, 0.08);
    s.roll?.playbackRate.setTargetAtTime(0.45 + 0.55 * clamp(h.ground / 95), t, 0.15);
    s.windTone.frequency.setTargetAtTime(300 + 7 * h.air, t, 0.2); s.motorNote.frequency.setTargetAtTime(h.gearMoves ? 186 : 240, t, 0.08);
    s.shell.frequency.setTargetAtTime(h.inside ? 1500 : 260 + 15000 * Math.exp(-h.far / 900), t, 0.1); s.pan?.pan.setTargetAtTime(h.inside ? 0 : h.side * 0.5, t, 0.12);
    x.judder.gain.setTargetAtTime(m.shake, t, 0.12); x.low.gain.setTargetAtTime(h.inside ? 5 : 1.5, t, 0.1);
    if (h.burner > 0.03 && this.was.burner <= 0.03 && v.burn) this.lit(h);
    else if (h.burner <= 0.03 && this.was.burner > 0.03 && v.burn) this.thump(h.inside ? 0.16 : 0.1, 34, 0.25);
    // (its fuel catching, as it's wound up)
    if (h.running && !this.was.running && h.engine < IDLE) this.thump(h.inside ? 0.05 : 0.09, 44, 0.5);
    this.clunk(h);
    this.was.t = t; this.was.far = h.far; this.was.burner = h.burner; this.was.running = h.running; this.was.type = h.type;
  }

  private lit(h: JetHeardFrom): void {
    const c = this.ctx, g = c.createGain(), s = this.bank.start("jet", "light", g); g.gain.value = h.inside ? 0.42 : 0.7; g.connect(this.more!.low); if (s) s.onended = () => g.disconnect(); else g.disconnect();
    this.thump(h.inside ? 0.4 : 0.3, 36, 0.4);
  }
  private extra(): Extra {
    const c = this.ctx, low = c.createBiquadFilter(), gain = (to: AudioNode) => { const g = c.createGain(); g.gain.value = 0; g.connect(to); return g; };
    low.type = "lowshelf"; low.frequency.value = 130; low.gain.value = 1.5; low.connect(this.on!.shell);
    // (the shaking: a low rumble, coming and going a dozen times a second)
    const rough = c.createBufferSource(), band = c.createBiquadFilter(), beat = c.createGain(), judder = gain(this.on!.all), wing = c.createOscillator(), deep = c.createGain();
    rough.buffer = this.hiss; rough.loop = true; rough.playbackRate.value = 0.47; band.type = "bandpass"; band.frequency.value = 95; band.Q.value = 0.7; beat.gain.value = 9; wing.frequency.value = 12.5; deep.gain.value = 6;
    rough.connect(band); band.connect(beat); beat.connect(judder); wing.connect(deep); deep.connect(beat.gain); rough.start(); wing.start();
    return { judder, stop: [rough, wing], g: { hum: gain(this.on!.all), burner: gain(low), crackle: gain(low) }, src: { hum: null, burner: null, crackle: null }, low };
  }
  protected override off(): void {
    const x = this.more, t = this.ctx.currentTime; this.more = null; this.was.t = -1; this.was.far = -1; this.shift = 1;
    if (x) for (const n of [...x.stop, x.src.hum, x.src.burner, x.src.crackle]) n?.stop(t + 2.2);
    super.off();
  }
}

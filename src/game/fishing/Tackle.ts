import * as THREE from "three";
import { FISH, type Caught } from "./fish";

/**
 * The line and what's on the end of it: hanging from the rod's tip, cast out, lying on the sea with its float, taken, played in and lifted
 * out. Forces, lengths and seconds, no pictures: the rod's bend, the reel's click and the hum in the hands are all read off `tension`.
 *
 * A fish that's on pulls away in runs, and tires as it's pulled on. The reel gives line of itself when it's pulled hard (its drag), so the
 * line's only ever broken by winding against a strong one that's running, for a while.
 */
export type Stage = "up" | "back" | "flying" | "out" | "fight" | "haul" | "lift" | "ready";
export type TackleEvent = "whoosh" | "plop" | "dry" | "nibble" | "take" | "set" | "missed" | "off" | "broke" | "splash" | "clear" | "in";
export interface Sea {
  /** the water's top there now, and what's under it (or the sand, or a deck): world heights */
  top(x: number, z: number): number; bed(x: number, z: number): number;
  /** a float can lie there: sea, with water enough */
  wet(x: number, z: number): boolean;
  /** how far to something solid (null: nothing within `far`) */
  cast?(from: THREE.Vector3, dir: THREE.Vector3, far: number): number | null;
}
export interface Hand { /** winding: held */ pull: boolean; /** just pressed */ pressed: boolean; /** just let go */ let: boolean; /** the rod leant over, −1 … 1 (+ to his left) */ lean: number }

const STEP = 1 / 120, G = 9.81, clamp = THREE.MathUtils.clamp;
/** N: what the line bears, what the reel's drag gives at, and what a hand can still wind against */
export const BREAKS = 60, DRAG = 27, STALL = 44;
/** m of it that hang from the tip when it's wound in */
export const HANG = 0.75, LIFTED = 1.55;
/** N for a metre more of it than its length (it, and the rod's give) */
const GIVE = 24;
/** how long a fish has the bait before it's let go of it, s */
export const TAKEN = 2.8;
/** how long it stands more than that, s */
const PARTS = 2.3;
const U = new THREE.Vector3(), D = new THREE.Vector3(), W = new THREE.Vector3();

export class Tackle {
  stage: Stage = "up";
  /** the float (or the fish, once it's on): where it is */
  readonly end = new THREE.Vector3(); readonly vel = new THREE.Vector3();
  /** how much line's off the reel, m; how hard it's pulled, N */
  length = HANG; tension = 0;
  /** 0 … 1: how far the rod's drawn back */
  draw = 0;
  /** what's on it, or at it */
  fish: Caught | null = null;
  /** how much it has left in it, 1 … 0; running, 0 … 1 */
  left = 1; run = 0;
  /** the float pulled under, m */
  dip = 0;
  /** line going out against the drag, or coming in, m/s */
  gives = 0; winds = 0;
  /** 0 … 1: how near it is to breaking */
  strain = 0;
  /** the bait's gone: seconds since (the line's to be wound in and it's put on again) */
  private wait = 0; private touches = 0; private touchT = 0; private had = 0; private over = 0; private slack = 0; private held = 0; private runT = 0; private way = 0; private t = 0; private acc = 0; private fly = 0; private drift = 0; private wetWas = true; private lifted = 0; private weave = 0; private shake = 0;
  /** what comes to the bait, and when: asked each time it's lying there anew */
  next: () => { fish: Caught; wait: number } = () => ({ fish: { id: "maid", kg: 0.3 }, wait: 12 });
  on: ((e: TackleEvent, at: THREE.Vector3) => void) | null = null;

  constructor(private readonly sea: Sea, private readonly rnd: () => number = Math.random) {}

  /** The rod's in his hands, the float hanging off its tip. */
  begin(tip: THREE.Vector3): void { this.stage = "up"; this.end.copy(tip).y -= HANG; this.vel.set(0, 0, 0); this.length = HANG; this.fish = null; this.draw = this.dip = this.tension = this.gives = this.winds = this.strain = this.over = 0; this.acc = 0; }
  /** at it: the fish has the bait in its mouth now */
  get taken(): boolean { return this.stage === "out" && this.had > 0; }
  get waiting(): boolean { return this.stage === "out"; }
  /** how far off it is, level, m */
  far(tip: THREE.Vector3): number { return Math.hypot(this.end.x - tip.x, this.end.z - tip.z); }
  /** Enough of it: wound in, whatever's on it let go. */
  windIn(): void { if (this.stage === "out" || this.stage === "flying" || this.stage === "back") { this.lose(); this.stage = this.stage === "back" ? "up" : "haul"; this.draw = 0; } }
  /** The fish is off the hook, in his hand: the line's bare again. */
  unhook(tip: THREE.Vector3): void { this.begin(tip); }
  /** The one that's on let go, for good. */
  letGo(): void { if (this.stage !== "fight") return; this.lose(); this.stage = "haul"; }
  private lose(): void { this.fish = null; this.had = this.dip = this.touches = 0; }

  /** On by `dt`; the tip's where the rod's drawn. `aim`: the way he faces, rad. */
  update(dt: number, hand: Hand, tip: THREE.Vector3, aim: number): void {
    if (hand.pressed) this.press(); if (hand.let && this.stage === "back") this.throw(tip, aim);
    if (this.stage === "back" && !hand.pull) this.throw(tip, aim);
    this.held = hand.pull ? this.held + dt : 0; this.acc = Math.min(0.2, this.acc + dt); while (this.acc >= STEP) { this.acc -= STEP; this.step(STEP, hand, tip); }
  }
  private press(): void {
    if (this.stage === "up") { this.stage = "back"; this.draw = 0; this.held = 0; return; }
    if (this.stage !== "out") return; if (this.had > 0) { this.set(); return; }
    // (too soon: it's taken the bait out of its reach)
    if (this.touches > 0 || this.fish) { this.say("missed"); this.again(5); }
  }
  private set(): void { this.stage = "fight"; this.had = this.dip = 0; this.left = 1; this.run = 1; this.runT = 1.6 + this.rnd(); this.way = (this.rnd() - 0.5) * 1.2; this.over = this.slack = 0; this.vel.set(0, 0, 0); this.weave = this.rnd() * 6; this.say("set"); }
  private say(e: TackleEvent): void { this.on?.(e, this.end); }
  /** the bait's lying there: something will come */
  private again(more = 0): void { const n = this.next(); this.lose(); this.wait = n.wait + more; this.coming = n.fish; }
  private coming: Caught | null = null;

  private throw(tip: THREE.Vector3, aim: number): void {
    const q = clamp(this.draw, 0, 1); if (q < 0.12) { this.stage = "up"; this.draw = 0; return; }
    this.stage = "flying"; this.fly = 0; const v = 8.5 + 12 * q, up = 0.68; this.toss.set(Math.sin(aim) * Math.cos(up) * v, Math.sin(up) * v, Math.cos(aim) * Math.cos(up) * v); this.say("whoosh"); void tip;
  }
  private readonly toss = new THREE.Vector3();

  private step(h: number, hand: Hand, tip: THREE.Vector3): void {
    this.t += h; const e = this.end, v = this.vel; this.gives *= Math.exp(-h * 9); this.winds *= Math.exp(-h * 9); this.strain += (clamp(Math.max(this.over / PARTS, (this.tension - DRAG * 1.1) / (BREAKS - DRAG * 1.1)), 0, 1) - this.strain) * Math.min(1, h * 7);
    if (this.stage === "up" || this.stage === "back") { if (this.stage === "back") this.draw = Math.min(1, this.held / 0.95); this.length += (HANG - this.length) * Math.min(1, h * 4); this.hangs(h, tip, 0.06, 1.1); this.tension += (0.9 - this.tension) * Math.min(1, h * 8); return; }
    if (this.stage === "flying") {
      this.fly += h; this.draw *= Math.exp(-h * 14);
      // (swept over with the rod, and let go of as it comes past)
      if (this.fly < 0.2) { this.hangs(h, tip, 0.06, 1.1); if (this.fly + h >= 0.2) { e.copy(tip); v.copy(this.toss); this.length = 0.2; } return; }
      const s = v.length(); v.addScaledVector(v, -0.011 * s * h); v.y -= G * h; if (this.sea.cast && ++this.seen % 4 === 0) { const d = this.sea.cast(e, W.copy(v).normalize(), Math.max(0.05, v.length() * h * 5)); if (d !== null) { v.x *= -0.12; v.z *= -0.12; v.y = Math.min(0, v.y); } }
      e.addScaledVector(v, h); this.length = Math.max(this.length, e.distanceTo(tip) * 1.04 + 0.4); this.tension = 0.4; this.gives = v.length();
      const top = this.sea.top(e.x, e.z), bed = this.sea.bed(e.x, e.z), wet = this.sea.wet(e.x, e.z);
      if (wet && e.y <= top) { e.y = top; v.set(0, 0, 0); this.stage = "out"; this.say("plop"); this.again(); this.drift = this.rnd() * 6; } else if (!wet && e.y <= bed + 0.03 || this.fly > 8) { v.set(0, 0, 0); this.stage = "haul"; this.lose(); this.say("dry"); }
      return;
    }
    if (this.stage === "out") { this.lies(h, hand, tip); return; }
    if (this.stage === "fight") { this.plays(h, hand, tip); return; }
    if (this.stage === "ready") { this.tension += (this.weight - this.tension) * Math.min(1, h * 6); return; }
    // ---- wound in: over the water or the sand to under the tip, and up
    const lift = this.stage === "lift", to = lift ? LIFTED : HANG; this.length = Math.min(this.length, e.distanceTo(tip) + 0.05); const v0 = lift ? 1.7 : 6.5, slow = Math.min(1, 0.22 + (this.length - to) / (lift ? 1.2 : 3)); if (this.length > to) { this.length = Math.max(to, this.length - v0 * slow * h); this.winds = v0 * slow; }
    this.hangs(h, tip, lift ? 0.16 : 0.06, lift ? 1.6 : 1.1); const top = this.sea.top(e.x, e.z), wet = e.y < top && this.sea.wet(e.x, e.z); if (this.wetWas && !wet && lift) this.say("clear"); this.wetWas = wet; const w = lift ? this.weight : 0.9; this.tension += (w * (wet ? 0.7 : 1) + (lift ? 1.5 * Math.sin(this.t * 21) * this.left : 0) - this.tension) * Math.min(1, h * 6);
    if (this.length <= to + 0.02 && e.y < tip.y) { this.lifted += h; if (this.lifted > (lift ? 0.35 : 0.1)) { this.lifted = 0; if (lift) this.stage = "ready"; else { this.stage = "up"; this.length = HANG; this.say("in"); } } } else this.lifted = 0;
  }
  private seen = 0;
  /** N, what's on the end of it, out of the water */
  private get weight(): number { return 1 + (this.fish?.kg ?? 0) * G; }

  /** on the end of its line from the tip: it swings, lies on the ground, and in the water it's held back */
  private hangs(h: number, tip: THREE.Vector3, r: number, calm: number): void {
    const e = this.end, v = this.vel, top = this.sea.top(e.x, e.z), wet = this.sea.wet(e.x, e.z) && e.y < top; v.y -= G * h * (wet ? 0.12 : 1); v.multiplyScalar(Math.exp(-h * (wet ? 3.2 : calm))); e.addScaledVector(v, h);
    const floor = this.sea.wet(e.x, e.z) ? -1e9 : this.sea.bed(e.x, e.z) + r; if (e.y < floor) { e.y = floor; v.y = Math.max(0, v.y); v.x *= Math.exp(-h * 5); v.z *= Math.exp(-h * 5); }
    U.subVectors(e, tip); const d = U.length(); if (d > this.length) { U.divideScalar(d); e.copy(tip).addScaledVector(U, this.length); const out = v.dot(U); if (out > 0) v.addScaledVector(U, -out); if (e.y < floor) e.y = floor; }
  }

  /** the float on the water, the bait under it */
  private lies(h: number, hand: Hand, tip: THREE.Vector3): void {
    const e = this.end, s = this.sea; this.drift += h; const a = this.drift * 0.21; let vx = Math.cos(a) * 0.05, vz = Math.sin(a * 1.3) * 0.05;
    // (held a moment, he's winding it in, slowly)
    U.subVectors(tip, e).setY(0); const d = U.length() || 1; if (this.had <= 0 && this.held > 0.28) { const r = Math.min(1, (this.held - 0.28) * 2) * 1.5; vx += (U.x / d) * r; vz += (U.z / d) * r; this.winds = r; if (d < 3.2 || !s.wet(e.x + (U.x / d) * 0.4, e.z + (U.z / d) * 0.4)) { this.lose(); this.stage = "haul"; return; } }
    if (this.had <= 0) { if (this.held <= 0.28) this.wait -= h; if (this.wait <= 0 && this.coming) { this.fish = this.coming; this.coming = null; this.touches = Math.max(1, Math.round(FISH[this.fish.id].shy * (0.6 + 0.8 * this.rnd()))); this.touchT = 0; }
      if (this.fish) { this.touchT -= h; if (this.touchT <= 0) { if (this.touches > 0) { this.touches--; this.nod = 1; this.say("nibble"); this.touchT = 0.5 + 0.9 * this.rnd(); } else { this.had = TAKEN; this.say("take"); this.away = Math.atan2(-U.x, -U.z) + (this.rnd() - 0.5) * 1.6; } } }
    } else { this.had -= h; vx += Math.sin(this.away) * 0.55; vz += Math.cos(this.away) * 0.55; if (hand.pull && this.held > 0.05) { this.set(); return; } if (this.had <= 0) { this.say("missed"); this.again(3); } }
    this.nod *= Math.exp(-h * 5); const under = this.had > 0 ? 0.34 + 0.07 * Math.sin(this.t * 9) : this.nod * (0.035 + 0.05 * Math.max(0, Math.sin(this.t * 17))); this.dip += (under - this.dip) * Math.min(1, h * (this.had > 0 ? 6 : 14));
    if (s.wet(e.x + vx * h * 20, e.z + vz * h * 20)) { e.x += vx * h; e.z += vz * h; } e.y = s.top(e.x, e.z) - this.dip; this.vel.set(vx, 0, vz);
    const far = e.distanceTo(tip); this.length += (far + 0.25 + far * 0.012 - this.length) * Math.min(1, h * 3); this.tension += ((this.had > 0 ? 5 + 2.5 * Math.sin(this.t * 9) : 0.7 + this.nod * 1.6 + this.winds * 0.9) - this.tension) * Math.min(1, h * 7);
  }
  private nod = 0; private away = 0;

  /** a fish on: it goes where it likes, less what it's held by */
  private plays(h: number, hand: Hand, tip: THREE.Vector3): void {
    const f = this.fish!, k = FISH[f.id], e = this.end, v = this.vel, s = this.sea, top = s.top(e.x, e.z);
    U.subVectors(tip, e); const d = U.length(); U.divideScalar(d); const level = Math.hypot(tip.x - e.x, tip.z - e.z), pulled = Math.max(0, d - this.length) * GIVE;
    // ---- its own mind: a run, a rest, a run, each shorter than the one before
    if ((this.runT -= h) <= 0) { const now = this.run < 0.5; this.run = now ? 1 : 0; this.runT = now ? 1 + (1 + 1.6 * this.rnd()) * (0.35 + 0.65 * this.left) : 1.4 + 2.2 * this.rnd() + (1 - this.left); if (now) { this.way = (this.rnd() - 0.5) * 2.4; if (this.left > 0.3) this.say("splash"); } }
    this.go += ((this.run ? 1.35 : 0.42) * (0.22 + 0.78 * this.left) - this.go) * Math.min(1, h * 2.6); this.weave += h; this.shake += h * (this.run ? 21 : 9);
    const strong = 15 * k.fight * f.kg ** 0.72, F = strong * this.go * (1 + 0.22 * Math.sin(this.shake)); let a = Math.atan2(-U.x, -U.z) + this.way + 0.5 * Math.sin(this.weave * 0.9);
    // (not up onto the sand, nor in under the pier)
    for (let i = 0; i < 4 && !(s.wet(e.x + Math.sin(a) * 2.2, e.z + Math.cos(a) * 2.2) && s.top(e.x, e.z) - s.bed(e.x + Math.sin(a) * 2.2, e.z + Math.cos(a) * 2.2) > 0.55); i++) a += (i % 2 ? -1 : 1) * (0.7 + i * 0.5);
    const c = 8.5 * f.kg ** 0.55 + 2; D.set((Math.sin(a) * F + U.x * pulled) / c, 0, (Math.cos(a) * F + U.z * pulled) / c); const near = Math.min(1, h * 3.2); v.x += (D.x - v.x) * near; v.z += (D.z - v.z) * near;
    const x = e.x + v.x * h, z = e.z + v.z * h; if (s.wet(x, z)) { e.x = x; e.z = z; } else { v.x *= 0.5; v.z *= 0.5; }
    const deep = Math.max(s.bed(e.x, e.z) + 0.16, top - 0.22 - 1.9 * this.left * sat(level / 14) * (this.run ? 1 : 0.7)); e.y += (Math.min(deep, top - 0.12) - e.y) * Math.min(1, h * 1.6); v.y = 0;
    // ---- the reel: winding, or giving
    this.tension += (pulled - this.tension) * Math.min(1, h * 22);
    if (hand.pull) { const r = 1.3 * clamp(1 - this.tension / STALL, 0, 1); this.length = Math.max(1.2, this.length - r * h); this.winds = r; } else if (pulled > DRAG) { const g = ((pulled - DRAG) / GIVE) * 9; this.length += g * h; this.gives = g; } else if (d < this.length - 0.6) this.length -= 0.5 * h;
    // (locked by his hand on it, a strong one's too much for it after a moment)
    this.over = Math.max(0, this.over + h * (this.tension > BREAKS * 0.8 ? this.tension / BREAKS : -0.8)); if (this.over > PARTS) { this.lose(); this.stage = "haul"; this.length = Math.min(this.length, 3); this.say("broke"); this.over = 0; this.end.copy(tip).y -= 1.4; this.length = 1.4; this.vel.set(0, 0, 0); return; }
    // it tires as it's pulled on, the more if the rod's laid over against the way it goes
    { const side = U.x * v.z - U.z * v.x, against = hand.lean * side > 0.1 ? 1.5 : 1; this.left = Math.max(0, this.left - (h * (0.22 + (0.62 * this.tension * against) / (strong + 7))) / (8.5 + 2.4 * Math.sqrt(f.kg))); }
    this.slack = this.tension < 0.6 && this.left > 0.15 ? this.slack + h : Math.max(0, this.slack - h * 2); if (this.slack > 7) { this.say("off"); this.lose(); this.stage = "haul"; return; }
    // (under the tip; or off a beach, in the last of the water that floats it: a tired one's drawn on up the wet sand)
    if (level < 3.4 || (level < 24 && !s.wet(e.x + (U.x / (Math.hypot(U.x, U.z) || 1)) * 0.7, e.z + (U.z / (Math.hypot(U.x, U.z) || 1)) * 0.7))) { if (this.left < 0.32) { this.stage = "lift"; this.wetWas = true; this.lifted = 0; this.run = 0; } else if (!this.run && this.runT > 0.3) this.runT = 0.3; }
  }
  private go = 1;
}
const sat = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x);

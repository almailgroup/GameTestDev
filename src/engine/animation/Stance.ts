import * as THREE from "three";
import { put, turned } from "../character/bones";
import type { Character } from "../character/Character";
import { OLD, type Persona } from "../character/persona";
import { rng } from "../character/params";
import { bend, face, KNEE_SPREAD, putLegs, type Leg } from "./FootIK";

/** (√(x² + z²): Math.hypot minds overflow, and leaves a boxed number behind it every time) */
const flat = (x: number, z: number): number => Math.sqrt(x * x + z * z);

/**
 * How one person stands about, over the idle everybody shares. Nobody stands on both legs alike for long: the
 * weight goes onto one, that hip up and out over its foot and the other dropped, the free knee soft and its foot
 * a little ahead and turned out; the back bends the other way, so the shoulder over the standing leg is the lower
 * one, and the head comes level again. The arms hang down the sides as near as the body lets them, the elbows a
 * little bent, the palms to the thighs. After a while it all goes over to the other leg.
 *
 * How much of each is the person's: who they are and the body they're in become plain numbers (`stanceFor`), and
 * those are all that's read here. Laid on after the clip, before Bearing (which looks about and breathes over it)
 * and before the feet are placed, so a foot that's down stays down and takes a small step when it must.
 */
export interface Stance {
  /** 0 … 1 how much of the weight goes onto one leg, and which one they like better (0 left, 1 right) */
  rest: number;
  leg: 0 | 1;
  /** m between the ankles, and how far the free foot stands ahead (− behind) */
  width: number;
  ahead: number;
  /** how far the toes turn out: the foot stood on, and the free one */
  toes: readonly [number, number];
  /** how straight the leg stood on is: 1 locked … 0.97 knees that don't quite straighten any more */
  knee: number;
  /** m the hips go over the foot stood on; how far they drop on the other side, and turn that side forward */
  shift: number;
  drop: number;
  twist: number;
  /** the shoulders, tipped the other way */
  tip: number;
  /** the upper body leaned back over the hips (a belly to balance, a chest held up) */
  back: number;
  /** the upper back rounded, the head's own nod (+ down) and its tilt over the free side */
  stoop: number;
  chin: number;
  tilt: number;
  /** m between the hands and the hips they hang beside; how far forward the arms hang; how bent the elbows are, left and right */
  clear: number;
  fore: number;
  elbow: readonly [number, number];
  /** how far the palms are turned to the back rather than the thighs (0 … 1) */
  palm: number;
  /** m from the middle of the hips to their side, clothes and all */
  hips: number;
  /** × how closed the hands are at rest */
  curl: number;
  /** s they stay on one leg, about */
  stay: number;
}

const PLAIN: Stance = {
  rest: 0.75, leg: 1, width: 0.18, ahead: 0.05, toes: [0.12, 0.26], knee: 0.995, shift: 0.05, drop: 0.075, twist: 0.06, tip: 0.045, back: 0.02, stoop: 0, chin: 0, tilt: 0.02,
  clear: 0.024, fore: 0, elbow: [0.22, 0.28], palm: 0.3, hips: 0.175, curl: 1, stay: 11,
};

/** The game's player: at his ease, taking his room. */
export const PLAYER_STANCE: Stance = { ...PLAIN, width: 0.22, back: 0.03, chin: -0.02, stay: 13 };

/** what each sort of person (persona.ts) makes of it */
const KINDS: Record<Persona["kind"], Partial<Stance>> = {
  steady: {},
  proud: { rest: 0.35, width: 0.29, ahead: 0.02, toes: [0.24, 0.32], tip: 0.03, back: 0.065, stoop: -0.05, chin: -0.07, clear: 0.06, fore: 0, elbow: [0.3, 0.34], palm: 0.5, stay: 16 },
  shy: { rest: 0.6, width: 0.11, ahead: 0.02, toes: [-0.02, 0.02], drop: 0.05, back: -0.01, stoop: 0.075, chin: 0.13, tilt: 0.05, clear: 0.005, fore: 0.08, elbow: [0.38, 0.46], palm: 0.05, curl: 1.25, stay: 8 },
  tired: { rest: 1, shift: 0.066, drop: 0.115, tip: 0.075, stoop: 0.1, chin: 0.14, tilt: 0.05, fore: 0.07, elbow: [0.1, 0.12], palm: 0.55, curl: 0.85, stay: 9 },
  hurried: { rest: 0.55, ahead: 0.11, width: 0.21, back: -0.03, fore: 0, elbow: [0.34, 0.46], curl: 1.3, stay: 4.5 },
  easygoing: { rest: 1, width: 0.24, ahead: 0.13, toes: [0.2, 0.52], shift: 0.064, drop: 0.105, twist: 0.12, tip: 0.07, back: 0.05, tilt: 0.045, clear: 0.03, stay: 16 },
  lively: { rest: 0.7, ahead: 0.08, toes: [0.1, 0.38], back: 0.01, stoop: -0.03, chin: -0.04, clear: 0.035, elbow: [0.32, 0.4], stay: 5.5 },
  careful: { rest: 0.3, width: 0.16, ahead: 0.015, toes: [0.07, 0.1], drop: 0.05, clear: 0.025, elbow: [0.24, 0.27], palm: 0.15, stay: 14 },
};
const ELDER: Partial<Stance> = { rest: 0.35, width: 0.23, ahead: 0.03, toes: [0.26, 0.32], knee: 0.978, shift: 0.035, drop: 0.045, back: -0.06, stoop: 0.19, chin: 0, clear: 0.03, fore: 0.1, elbow: [0.36, 0.42], palm: 0.6, curl: 1.3, stay: 13 };

/** The body that does the standing. */
export interface StanceBody {
  /** −1 thin … 1 heavy, and 0 … 1 muscle (BodyParams) */
  weight?: number;
  muscle?: number;
  woman?: boolean;
  /** 0 … 1 a paunch, whatever the rest of them weighs */
  belly?: number;
  /** a robe, that stands off the hips */
  robe?: boolean;
}

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const LONE = ["rest", "width", "ahead", "knee", "shift", "drop", "twist", "tip", "back", "stoop", "chin", "tilt", "clear", "fore", "palm", "curl", "stay"] as const;
/** how much two people of a sort differ (half the spread) */
const SPREAD: Record<(typeof LONE)[number], number> = {
  rest: 0.25, width: 0.045, ahead: 0.06, knee: 0.004, shift: 0.012, drop: 0.03, twist: 0.05, tip: 0.03, back: 0.03, stoop: 0.035, chin: 0.05, tilt: 0.045, clear: 0.015, fore: 0.05, palm: 0.3, curl: 0.3, stay: 3,
};

/** How this person stands, in this body: the same every time it's asked. */
export function stanceFor(p: Persona, body: StanceBody = {}): Stance {
  const r = rng((Math.imul(p.seed | 0, 0x1b873593) ^ 0x57a9) >>> 0), about = (by: number) => (r() + r() - 1) * by;
  const g = { ...PLAIN } as { -readonly [K in keyof Stance]: Stance[K] }, old = clamp((p.age - 0.5) / (OLD - 0.5), 0, 1), much = 0.8 + 0.4 * r();
  let toes = [...PLAIN.toes] as [number, number], elbow = [...PLAIN.elbow] as [number, number];
  for (const [l, k] of [[KINDS[p.kind], much * (1 - 0.65 * old)], [ELDER, old]] as const) {
    for (const f of LONE) if (l[f] !== undefined) g[f] = mix(g[f], l[f], k);
    const { toes: t, elbow: e } = l;
    if (t) toes = [mix(toes[0], t[0], k), mix(toes[1], t[1], k)];
    if (e) elbow = [mix(elbow[0], e[0], k), mix(elbow[1], e[1], k)];
  }
  for (const f of LONE) g[f] += about(SPREAD[f]);
  // the body: a heavy one stands on a wide base, leaned back against its belly, the arms held off by it
  const w = clamp(body.weight ?? 0, -1, 1), fat = clamp(Math.max(w, 0) + 0.7 * (body.belly ?? 0), 0, 1), slight = Math.max(0, -w);
  g.width += 0.09 * fat - 0.02 * slight; g.back += 0.085 * fat - 0.01 * slight; g.stoop -= 0.02 * fat; g.rest *= 1 - 0.3 * fat; g.shift *= 1 - 0.2 * fat;
  g.clear += 0.012 * fat - 0.012 * slight + 0.02 * (body.muscle ?? 0); g.palm += 0.25 * fat;
  toes = [toes[0] + 0.13 * fat, toes[1] + 0.13 * fat];
  g.hips = 0.172 + 0.075 * fat - 0.014 * slight + (body.robe ? 0.02 : 0);
  if (body.woman) { g.width -= 0.045; g.drop += 0.025; g.rest += 0.1; g.clear -= 0.008; g.hips += 0.008; toes = [toes[0] - 0.04, toes[1] - 0.02]; elbow = [elbow[0] + 0.06, elbow[1] + 0.06]; }
  g.leg = r() < 0.42 ? 0 : 1;
  g.toes = [clamp(toes[0] + about(0.09), -0.1, 0.5), clamp(toes[1] + about(0.14), -0.1, 0.7)];
  g.elbow = [clamp(elbow[0] + about(0.13), 0.06, 0.7), clamp(elbow[1] + about(0.13), 0.06, 0.7)];
  g.rest = clamp(g.rest, 0.12, 1); g.width = clamp(g.width, 0.09, 0.4); g.ahead = clamp(g.ahead, -0.05, 0.2); g.knee = clamp(g.knee, 0.965, 0.997);
  g.shift = clamp(g.shift, 0.02, 0.08); g.drop = clamp(g.drop, 0.02, 0.15); g.twist = clamp(g.twist, -0.05, 0.18); g.tip = clamp(g.tip, 0, 0.12);
  g.back = clamp(g.back, -0.07, 0.16); g.stoop = clamp(g.stoop, -0.09, 0.26); g.chin = clamp(g.chin, -0.13, 0.22); g.tilt = clamp(g.tilt, -0.04, 0.11);
  g.clear = clamp(g.clear, 0, 0.11); g.fore = clamp(g.fore, -0.06, 0.2); g.palm = clamp(g.palm, 0, 1); g.curl = clamp(g.curl, 0.55, 1.6); g.stay = clamp(g.stay, 3, 22);
  return g;
}

/** the clips somebody's only standing about in: their stance goes over these, and no others */
export const STANDS = /Stand_Idle_Loop/;

/**
 * In a robe the hands hang further out: it stands well off the hips, wider the lower down, and off the knee it hangs
 * over (they sank into it and were gone). m from the hips' side and from the knee to its cloth beside the hand, and a
 * hand's own thickness; and how far out the forearms, and the hands from the wrist, slope with it.
 */
export const ROBE = { hip: 0.045, knee: 0.1, hand: 0.04, forearm: 1, slope: 0.1 };
/** s the free foot's step takes */
const STEP = 0.42;
const F = new THREE.Vector3(), L = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3(), E = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), SIDE = new THREE.Vector3();
const Q = new THREE.Quaternion(), QA = new THREE.Quaternion(), QB = new THREE.Quaternion(), M = new THREE.Matrix4();
const TO = [new THREE.Vector3(), new THREE.Vector3()] as const, FEET = [new THREE.Quaternion(), new THREE.Quaternion()] as const, WAS = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()] as const;
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** how fast the stance comes over them, and goes (1/s): from rest and to rest (see `glide`); and goes from the legs, that have somewhere to be */
const IN = 6.5, OUT = 9, OFF = 18;

/**
 * `s.x` towards `to`, starting slowly and stopping slowly (a spring that just doesn't swing, `w` a second). Let go
 * of at full speed the moment somebody set off, the arms began to move at 440 degrees a second between two frames.
 */
function glide(s: { x: number; v: number }, to: number, w: number, dt: number): number {
  const j0 = s.x - to, j1 = s.v + j0 * w, e = Math.exp(-w * dt);
  s.x = to + (j0 + j1 * dt) * e; s.v = (s.v - j1 * w * dt) * e;
  if (s.x < 0 || s.x > 1) { s.x = clamp(s.x, 0, 1); s.v = 0; }
  return s.x;
}

export class StanceLayer {
  /** 0 … 1 how much of it shows */
  weight = 0;
  private readonly fade = { x: 0, v: 0 };
  /** and how much of it the legs and the hips have: gone sooner, setting off (the feet are where it put them for as much of it as there is) */
  rooted = 0;
  private readonly stood = { x: 0, v: 0 };
  private arms = 1;
  private readonly hang = { x: 1, v: 0 };
  /** each foot: how much of its turn it has, and which way it was last turned to (the world's) */
  private readonly toed = [0, 0];
  /** and how far round (radians) each was turned by it, last frame */
  private readonly by = [0, 0];
  /** seconds since each was let go */
  private readonly free = [0, 0];
  /** each foot's hinge: which of its axes (1 … 3, minus for the other way), and how far round from square to it the toes point */
  private readonly hinge = [0, 0];
  private readonly fore = [0, 0];
  private readonly way = [0, 0];
  /** −1 all on the right leg … 1 all on the left, and going where */
  side: number;
  private to: number;
  private from: number;
  private t = 1;
  private left: number;
  /** how far this time (nobody stands twice quite alike) */
  private much = 1;
  /** where each foot has been put, from where they stand: to the left, ahead (× the body's size), and turned; and the step one of them's taking */
  private readonly put = [{ x: 0, z: 0, yaw: 0 }, { x: 0, z: 0, yaw: 0 }];
  private readonly was = { x: 0, z: 0, yaw: 0 };
  private stepT = 0;
  private due = false;
  /** the foot off the ground just now (0 left, 1 right), or −1: tell FootIK, which would hold it down */
  stepping: -1 | 0 | 1 = -1;
  private known: THREE.Object3D | undefined;
  private legs: Leg[] = [];
  private back: THREE.Object3D[] = [];
  private limbs: THREE.Object3D[][] = [];
  private readonly r: () => number;

  constructor(private readonly c: Character, public stance: Stance, seed = 1) {
    this.r = rng((seed ^ 0x7f4a) >>> 0);
    this.side = this.to = this.from = stance.leg ? -1 : 1;
    this.left = stance.stay * (0.3 + this.r());
    this.place(0); this.place(1);
  }

  /** Where this foot would go now: the one stood on beside the middle, the free one further out and ahead. */
  private place(i: 0 | 1): void {
    const g = this.stance, out = i ? -1 : 1, free = clamp(0.5 - 0.5 * this.to * g.rest * this.much * out, 0, 1), p = this.put[i]!;
    p.x = out * g.width * 0.5 * (1 + 0.25 * free * g.rest); p.z = g.ahead * (free - 0.5) - 0.02; p.yaw = out * mix(g.toes[0], g.toes[1], free);
  }

  /** Move `i` as far as it has to go, if it's worth a step. */
  private step(i: 0 | 1): void {
    const p = this.put[i]!, w = this.was;
    w.x = p.x; w.z = p.z; w.yaw = p.yaw;
    this.place(i);
    if (flat(p.x - w.x, p.z - w.z) < 0.02 && Math.abs(p.yaw - w.yaw) < 0.09) { p.x = w.x; p.z = w.z; p.yaw = w.yaw; return; }
    this.stepping = i; this.stepT = 0;
  }

  private know(): boolean {
    const c = this.c, chest = c.bone("spine_03");
    if (chest && chest === this.known) return true;
    const legs = (["l", "r"] as const).map(s => ({ thigh: c.bone(`thigh_${s}`), calf: c.bone(`calf_${s}`), foot: c.bone(`foot_${s}`), ball: c.bone(`ball_${s}`) }));
    const back = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "Head"].map(n => c.bone(n)), limbs = ["l", "r"].map(s => ["clavicle", "upperarm", "lowerarm", "hand"].map(n => c.bone(`${n}_${s}`)));
    if (legs.some(l => !l.thigh || !l.calf || !l.foot) || back.some(b => !b?.parent) || limbs.some(l => l.some(b => !b))) return false;
    this.legs = legs as Leg[]; this.back = back as THREE.Object3D[]; this.limbs = limbs as THREE.Object3D[][];
    this.known = chest;
    return true;
  }

  /** Off at once (knocked down, or gone). */
  reset(): void { this.weight = this.fade.x = this.fade.v = this.rooted = this.stood.x = this.stood.v = 0; this.toed[0] = this.toed[1] = 0; this.stepping = -1; }

  /** something of it still shows: call `apply` */
  get showing(): boolean { return this.weight > 0 || this.toed[0]! > 0 || this.toed[1]! > 0; }

  /**
   * How far round foot `i` is turned from where the clip has it: to `want` (the world's), by as much of the stance as
   * shows. But a foot on the ground as the stance comes or goes stays turned as it is till it's lifted: turned with
   * the rest, both feet swivelled on the ground under somebody setting off, or stopping.
   */
  private toe(i: number, l: Leg, want: number, w: number, on: number, dt: number, down?: readonly (boolean | null)[] | null): number {
    if (!l.ball) return 0;
    const had = this.toed[i]!;
    // (nor is one that's on the ground turned out further as the stance comes: that waits for its step, and then
    // comes as fast as a foot is turned in the air. Stopped from a run, the back foot swivelled 40 degrees where it lay)
    if (w > had) w = down?.[i] === true && this.stepping !== i ? had : Math.min(w, had + 6 * dt);
    // (unless the body has turned well away over it: then it's let go, as slowly as one that's lifted)
    const off = this.way[i]! - want, held = on <= 0 && !this.free[i] && down?.[i] === true && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < 0.35;
    if (on > 0) this.free[i] = 0;
    if (held) want = this.way[i]!;
    else {
      // (and once let go it's not caught again: turning on the spot, it was let go and caught every third frame)
      // (gently at first: its toes are still on the ground as the heel comes up)
      const k = on > 0 ? 1 : Math.min(1, (this.free[i] = this.free[i]! + dt) / 0.2);
      this.way[i] = want; this.toed[i] = w >= had ? w : Math.max(w, had - dt * 6 * k * k);
    }
    if (this.toed[i]! < 0.004) this.toed[i] = 0;
    // let go, it eases back from as far as it was turned: which way a foot in the air points, toes down, is anybody's
    // guess, and turned by that it flicked right round for a frame
    if (on <= 0 && !held) return this.by[i] = had > 0 ? this.by[i]! * this.toed[i]! / had : 0;
    const now = this.heading(i, l);
    return this.by[i] = Math.atan2(Math.sin(want - now), Math.cos(want - now)) * this.toed[i]!;
  }

  /**
   * Which way foot `i` points, over the ground. By its toes while it's flat; by the ankle's own hinge once that's
   * known, which lies level across the foot however far the heel is up. (Up on its toes, the line from ankle to toes
   * is nearly upright and points anywhere: a foot kept turned by that was spun a quarter round as its heel rose.)
   */
  private heading(i: number, l: Leg): number {
    put(l.ball!);
    const a = l.ball!.matrixWorld.elements, e = l.foot.matrixWorld.elements, dx = a[12]! - e[12]!, dz = a[14]! - e[14]!;
    const toes = Math.atan2(dx, dz), flat = dx * dx + dz * dz > (a[13]! - e[13]!) ** 2;
    if (!this.hinge[i]) {
      if (!flat) return toes;
      // (the one of its three axes most nearly across it, to its left)
      let best = 0;
      for (let c = 0; c < 3; c++) {
        const d = e[c * 4]! * dz - e[c * 4 + 2]! * dx;
        if (Math.abs(d) > Math.abs(best)) { best = d; this.hinge[i] = d > 0 ? c + 1 : -c - 1; }
      }
    }
    const h = this.hinge[i]!, c = (Math.abs(h) - 1) * 4, by = Math.atan2(-e[c + 2]! * Math.sign(h), e[c]! * Math.sign(h));
    if (!flat) return by + this.fore[i]!;
    // (the toes aren't quite square to it: by how much is kept from when it was last flat)
    this.fore[i] = Math.atan2(Math.sin(toes - by), Math.cos(toes - by));
    return toes;
  }

  /**
   * `on` 0 … 1 standing about with nothing else to do with the body; `arms` 0 … 1 the arms are free to hang; `yaw` the
   * way they face; `down` which feet are on the ground (left, right), where that's known.
   */
  apply(dt: number, on: number, arms: number, yaw: number, down?: readonly (boolean | null)[] | null): void {
    this.weight = glide(this.fade, on, on > this.fade.x ? IN : OUT, dt);
    this.rooted = Math.min(this.weight, glide(this.stood, on, on > this.stood.x ? IN : OFF, dt));
    this.arms = glide(this.hang, arms, OUT, dt);
    const w = this.weight, wl = this.rooted;
    if (w < 0.004) {
      if (on > 0) return;
      this.weight = this.fade.x = this.fade.v = this.rooted = this.stood.x = this.stood.v = 0; this.stepping = -1;
      // (gone, but for a foot still down and turned as it stood)
      if ((this.toed[0]! > 0 || this.toed[1]! > 0) && this.know()) {
        putLegs(this.legs);
        for (let i = 0; i < 2; i++) {
          const l = this.legs[i]!, by = this.toe(i, l, yaw, 0, 0, dt, down);
          if (by) face(l.foot, turned(l.foot, Q).premultiply(QA.setFromAxisAngle(UP, by)));
        }
      } else this.toed[0] = this.toed[1] = 0;
      return;
    }
    if (!this.know()) return;
    const g = this.stance, s = this.c.scale;
    // ---- which leg: a while on one, then over to the other (more often back to the one they like), taking a second over it
    if ((this.left -= dt) <= 0) {
      const liked = g.leg ? -1 : 1, over = this.to === liked ? 0.8 : 0.95;
      this.from = this.side; this.much = 0.7 + 0.3 * this.r();
      this.to = this.r() < over ? -this.to : this.to;
      this.t = 0; this.due = true; this.left = g.stay * (0.5 + this.r()) * (this.to === liked ? 1.25 : 0.75);
    }
    this.t = Math.min(1, this.t + dt / 1.15);
    // (how far this time comes with the going over: taken at once, the hips jumped a centimetre in a frame)
    this.side = this.from + (this.to * this.much - this.from) * ease(this.t);
    const side = this.side * g.rest;
    // (the weight off it, the free foot's put where it's wanted, in a small step; the one that's stood on stays where it is)
    // (none begun once something else has the body, a fidget: taken then, the foot was dragged low over the ground to
    // where the fidget has it. Who begins one waits for a step half taken: `stepping`)
    if (on <= 0) this.due = false;
    if (this.due && this.t > 0.6) { this.due = false; this.step(this.to > 0 ? 1 : 0); }
    if (this.stepping >= 0 && (this.stepT += dt / STEP) >= 1) this.stepping = -1;

    F.set(Math.sin(yaw), 0, Math.cos(yaw)); L.set(F.z, 0, -F.x);
    const [pelvis, waist, mid, chest, neck, head] = this.back as [THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D], root = this.c.root.position;
    putLegs(this.legs);

    // ---- the feet: apart by so much about where they stand, the free one ahead and turned out
    for (let i = 0; i < 2; i++) {
      const l = this.legs[i]!, to = TO[i]!, q = FEET[i]!, p = this.put[i]!, going = this.stepping === i, k = going ? ease(this.stepT) : 1, from = this.was;
      to.setFromMatrixPosition(l.foot.matrixWorld); turned(l.foot, q);
      const x = mix(from.x, p.x, k) * s, z = mix(from.z, p.z, k) * s;
      if (going) to.y += Math.sin(Math.PI * this.stepT) * 0.035 * s * wl;
      to.x += (root.x + L.x * x + F.x * z - to.x) * wl; to.z += (root.z + L.z * x + F.z * z - to.z) * wl;
      q.premultiply(Q.setFromAxisAngle(UP, this.toe(i, l, yaw + mix(from.yaw, p.yaw, k), wl, on, dt, down)));
    }

    // ---- the hips: over the foot that's stood on, up on that side; squared to the front where the clip has them turned
    const e = pelvis.matrixWorld.elements, tl = this.legs[0]!.thigh.matrixWorld.elements, tr = this.legs[1]!.thigh.matrixWorld.elements;
    const hx = tl[12]! - tr[12]!, hz = tl[14]! - tr[14]!, askew = Math.atan2(-(hx * F.x + hz * F.z), hx * L.x + hz * L.z);
    const roll = g.drop * side * wl, round = (g.twist * side - 0.8 * askew) * wl;
    const px = root.x + (L.x * g.shift * side + F.x * 0.35 * g.back) * s - e[12]!, pz = root.z + (L.z * g.shift * side + F.z * 0.35 * g.back) * s - e[14]!;
    move(pelvis, px * 0.85 * wl, 0, pz * 0.6 * wl);
    this.turn(pelvis, 0, round, roll);
    for (const l of this.legs) put(l.thigh);
    // up (or down) till the leg stood on is as straight as they stand
    let rise = Infinity;
    for (let i = 0; i < 2; i++) {
      const l = this.legs[i]!, a = l.thigh.matrixWorld.elements, to = TO[i]!, free = clamp(0.5 - 0.5 * side * (i ? -1 : 1), 0, 1);
      const reach = (length(l.calf) + length(l.foot)) * mix(g.knee, 0.996, free * g.rest);
      rise = Math.min(rise, Math.sqrt(Math.max(0, reach * reach - (to.x - a[12]!) ** 2 - (to.z - a[14]!) ** 2)) - (a[13]! - to.y));
    }
    move(pelvis, 0, clamp(rise, -0.06 * s, 0.15 * s) * wl, 0);
    put(pelvis);
    for (let i = 0; i < 2; i++) {
      const l = this.legs[i]!, p = this.put[i]!, a = (this.stepping === i ? mix(this.was.yaw, p.yaw, ease(this.stepT)) : p.yaw) * 0.4 * wl;
      put(l.thigh); put(l.calf); put(l.foot);
      // (the knee goes the way the toes point)
      SIDE.set(L.x * Math.cos(a) + L.z * Math.sin(a), 0, L.z * Math.cos(a) - L.x * Math.sin(a));
      WAS[0].copy(l.thigh.quaternion); WAS[1].copy(l.calf.quaternion); WAS[2].copy(l.foot.quaternion);
      bend(l, TO[i]!, SIDE, KNEE_SPREAD);
      // (coming in over a leg still in the middle of a step, only as much of it as there is of the rest)
      if (wl < 0.999) {
        l.thigh.quaternion.copy(WAS[0].slerp(l.thigh.quaternion, wl)); l.calf.quaternion.copy(WAS[1].slerp(l.calf.quaternion, wl));
        put(l.thigh); put(l.calf); put(l.foot);
      }
      // (the foot as the clip has it lying, turned by its own share: see `toe`)
      face(l.foot, FEET[i]!);
    }

    // ---- the back: bent over the other way, leaned back over the hips, rounded above; the head level again
    const tip = -g.tip * side * w;
    put(waist); this.turn(waist, -0.6 * g.back * w, -round * 0.5, (tip - roll) * 0.4);
    put(mid); this.turn(mid, (-0.4 * g.back + 0.3 * g.stoop) * w, -round * 0.5, (tip - roll) * 0.35);
    put(chest); this.turn(chest, 0.7 * g.stoop * w, 0, (tip - roll) * 0.25);
    put(neck); this.turn(neck, (g.back * 0.5 - g.stoop * 0.15 + g.chin * 0.4) * w, 0, (-tip - g.tilt * side * w) * 0.5);
    put(head); this.turn(head, (g.back * 0.4 - g.stoop * 0.6 + g.chin * 0.6) * w, 0, (-tip - g.tilt * side * w) * 0.5);

    // ---- the arms
    const k = w * this.arms;
    if (k < 0.004) return;
    const p = pelvis.matrixWorld.elements, robe = this.c.robed;
    for (let i = 0; i < 2; i++) {
      const [clav, upper, lower, hand] = this.limbs[i] as [THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D], out = i ? -1 : 1;
      put(clav); put(upper); put(lower); put(hand);
      WAS[0].copy(upper.quaternion); WAS[1].copy(lower.quaternion); WAS[2].copy(hand.quaternion);
      A.setFromMatrixPosition(upper.matrixWorld); B.setFromMatrixPosition(lower.matrixWorld); C.setFromMatrixPosition(hand.matrixWorld);
      const la = A.distanceTo(B), lb = B.distanceTo(C), el = g.elbow[i as 0 | 1];
      // straight down from the shoulder, or as far out as it takes for the hand to clear the hip on that side
      const k0 = this.legs[i]!.calf.matrixWorld.elements, knee = robe ? ((k0[12]! - p[12]!) * L.x + (k0[14]! - p[14]!) * L.z) * out / s : 0;
      const off = g.clear + (robe ? Math.max(g.hips + ROBE.hip, knee + ROBE.knee) + ROBE.hand : g.hips);
      const wide = ((A.x - p[12]!) * L.x + (A.z - p[14]!) * L.z) * out, open = clamp((off * s - wide) / (la + lb), 0.045, 0.4), fwd = g.fore - 0.45 * el;
      D.set(0, -1, 0).addScaledVector(L, out * (open * 1.25)).addScaledVector(F, Math.tan(fwd)).normalize();
      this.point(upper, X.subVectors(B, A), D);
      put(lower); put(hand);
      B.setFromMatrixPosition(lower.matrixWorld); C.setFromMatrixPosition(hand.matrixWorld);
      D.set(0, -1, 0).addScaledVector(L, out * open * (robe ? ROBE.forearm : 0.7)).addScaledVector(F, Math.tan(fwd + el)).normalize();
      this.point(lower, X.subVectors(C, B), D);
      // the hand in line with the forearm, dropped a little; the palm to the thigh, or turned to the back
      E.set(0, -1, 0).addScaledVector(D, 0.8).addScaledVector(L, out * (robe ? ROBE.slope : -0.05)).normalize();
      X.copy(L).multiplyScalar(-out * (1 - 0.55 * g.palm)).addScaledVector(F, -0.75 * g.palm);
      X.addScaledVector(E, -X.dot(E)).normalize();
      if (i) X.negate();
      QA.setFromRotationMatrix(M.makeBasis(X, E, Y.crossVectors(X, E)));
      // (the forearm rolls over with it: a wrist doesn't twist)
      turned(lower, QB);
      A.set(1, 0, 0).applyQuaternion(QB).addScaledVector(D, -A.dot(D));
      B.copy(X).addScaledVector(D, -X.dot(D));
      if (A.lengthSq() > 0.05 && B.lengthSq() > 0.05) face(lower, QB.premultiply(Q.setFromAxisAngle(D, clamp(Math.atan2(Y.crossVectors(A, B).dot(D), A.dot(B)), -1.5, 1.5) * 0.7)));
      put(lower);
      face(hand, QA);
      if (k < 0.999) {
        upper.quaternion.copy(WAS[0].slerp(upper.quaternion, k));
        lower.quaternion.copy(WAS[1].slerp(lower.quaternion, k));
        hand.quaternion.copy(WAS[2].slerp(hand.quaternion, k));
      }
    }
  }

  /** Turn a joint: forward by `pitch`, round to the left by `yaw`, over to its right by `roll`. */
  private turn(o: THREE.Object3D, pitch: number, yaw: number, roll: number): void {
    Q.setFromAxisAngle(L, pitch).multiply(QA.setFromAxisAngle(F, roll)).premultiply(QA.setFromAxisAngle(UP, yaw));
    face(o, Q.multiply(turned(o, QB)));
    put(o);
  }

  /** Swing a bone so that what lay along `from` lies along `to`. */
  private point(o: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3): void {
    face(o, Q.setFromUnitVectors(from.normalize(), to).multiply(turned(o, QB)));
    put(o);
  }
}

/** how long the bone that ends in `o` is (m, in the world) */
function length(o: THREE.Object3D): number { const p = o.position, m = o.parent!.matrixWorld.elements; return Math.sqrt((p.x * p.x + p.y * p.y + p.z * p.z) * (m[0]! * m[0]! + m[1]! * m[1]! + m[2]! * m[2]!)); }

/** Move the hips so far in the world: said in what they hang from, whose size may not be 1. */
function move(o: THREE.Object3D, x: number, y: number, z: number): void {
  const m = o.parent!.matrixWorld.elements, i = 1 / (m[0]! * m[0]! + m[1]! * m[1]! + m[2]! * m[2]!);
  o.position.x += (m[0]! * x + m[1]! * y + m[2]! * z) * i;
  o.position.y += (m[4]! * x + m[5]! * y + m[6]! * z) * i;
  o.position.z += (m[8]! * x + m[9]! * y + m[10]! * z) * i;
  put(o);
}

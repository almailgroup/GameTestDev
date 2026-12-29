import * as THREE from "three";
import { newSample, type BoardSample, type Cabin, type Person } from "../../engine/animation/Boarding";
import { type HandHold, SteeringHands, WheelTurn } from "../../engine/animation/Seated";
import type { BoatSpec } from "../../engine/boat/boats";
import type { Character } from "../../engine/character/Character";
import { rimFor, type BoatShape } from "../../world/real/sea/models";
import type { VehicleRig } from "../../world/traffic/vehicleRig";
import { DriverBody, personOf, type CabinParts, type Driving } from "../drive/DriverBody";
import { Steps, stroll, type Foothold, type Moment, type V3 } from "./steps";

/**
 * Whoever's aboard, in the body the cars' drivers have (drive/DriverBody.ts): stepping over the rail foot by foot, or up out of the water by
 * their hands, along to the helm and taking it; there, standing or sat or astride, hands on the wheel or the bars, knees giving with the
 * sea; and off again the same ways.
 */
const smooth = (u: number): number => { const x = Math.min(1, Math.max(0, u)); return x * x * x * (x * (x * 6 - 15) + 10); };
const V = new THREE.Vector3(), M = new THREE.Matrix4(), clamp = THREE.MathUtils.clamp;
/** both hands stay on a wheel that's steered standing: neither goes to rest on a thigh */
class Held extends SteeringHands { constructor(private readonly keep: boolean) { super(); } override hand(i: 0 | 1): HandHold { const h = super.hand(i); return this.keep ? { ...h, rest: 0, grip: Math.max(h.grip, h.rest) } : h; } }

type Part = { kind: "steps"; steps: Steps; ends: number } | { kind: "climb"; yaw0: number; /** how long until they have hold of it, s */ reach: number; ends: number; hip0: V3; feet0: [V3, V3] } | { kind: "settle"; ends: number; back: boolean; from: Moment; /** the steps it follows: from wherever they leave them, the boat having moved since */ after: Steps | null };
export interface Going { ahead: number; turning: number; /** m/s² up */ heave: number; push: number; planing: number; steer: number; heel: number }

export class Skipper {
  readonly root = new THREE.Group();
  readonly person: Person;
  private readonly body: DriverBody;
  private readonly rig: VehicleRig;
  private readonly parts: CabinParts;
  private readonly sample: BoardSample = newSample();
  private readonly helmNow: BoardSample = newSample();
  private readonly hands: Held;
  readonly wheel = new WheelTurn();
  private readonly drive: Driving = { wheel: 0, throttle: 0, brake: 0, look: 0, nod: 0.04 };
  private plan: Part[] = []; private t = 0; private flex = 0; private flexV = 0; private leanX = 0; private leanZ = 0; private look = 0;
  /** where ashore's footholds are in the world */
  private readonly ashore = new Map<Foothold, THREE.Vector3>();
  /** climbing: the hands are on the edge, not the wheel */
  private edge: { l: THREE.Vector3; r: THREE.Vector3 } | null = null;
  private pivot: THREE.Group | null = null;
  /** told as a foot comes down aboard or ashore */
  onFoot: ((at: THREE.Vector3, ashore: boolean) => void) | null = null;
  private landed = -1;

  constructor(readonly c: Character, private readonly spec: BoatSpec, private readonly shape: BoatShape) {
    this.body = new DriverBody(c); this.body.calibrate(); this.person = personOf(c);
    const [x, y, z] = spec.helm.at, way = spec.helm.way, floor = shape.board.floor, tall = c.scale;
    const hip: V3 = [x, y + (way === "stand" ? 0 : 0.03 * (tall - 1)), z], down = way === "sit" ? y - 0.03 - (floor + 0.12) : 0, feet: V3 = way === "sit" ? [x, floor, z + Math.sqrt(Math.max(0.2, (0.79 * tall) ** 2 - down * down))] : [x, floor, z + 0.16];
    const cabin: Cabin = { style: way === "astride" ? "straddle" : "step", side: x + 1.2, hip, feet, sill: floor, top: Infinity, roof: Infinity, rests: 0.36 }; this.parts = { cabin, handleOut: null, gripIn: null };
    const W = shape.wheel, center = new THREE.Vector3(...W.at), axis = new THREE.Vector3(0, Math.sin(W.tilt), -Math.cos(W.tilt)), tip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), W.tilt), bar = way === "astride";
    const grips = (a: number, out: { left: THREE.Vector3; right: THREE.Vector3 }) => {
      if (this.edge) { out.left.copy(this.edge.l); out.right.copy(this.edge.r); return; }
      if (bar) { const s = Math.sin(a), k = Math.cos(a), e = W.radius * 0.9; out.left.set(e * k - 0.05 * s, 0.03, -0.05 * k - e * s); out.right.set(-e * k - 0.05 * s, 0.03, -0.05 * k + e * s); }
      else { const s = Math.sin(a) * W.radius, k = Math.cos(a) * W.radius; out.left.set(k, -s, 0); out.right.set(-k, s, 0); }
      out.left.applyQuaternion(tip).add(center); out.right.applyQuaternion(tip).add(center);
    };
    // (the wheel as its rim's felt for: the column toward whoever's steering is its z, as a car's has it)
    if (!bar) { const pivot = this.pivot = new THREE.Group(); pivot.position.copy(center); pivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis); const spin = new THREE.Group(), felt = new THREE.Mesh(rimFor(spec.kind)); felt.quaternion.copy(pivot.quaternion).invert().multiply(tip); spin.add(felt); pivot.add(spin); }
    this.rig = { root: this.root, wheels: [], tyres: [], door: null, handle: null, steering: { pivot: this.pivot, center, axis, radius: W.radius, grips, lockAngle: W.lock, set: () => {} }, seat: { hip: new THREE.Vector3(...hip), feet: new THREE.Vector3(...feet) } } as unknown as VehicleRig;
    this.hands = new Held(way === "stand"); this.hands.bar = bar;
  }

  get busy(): boolean { return this.plan.length > 0; }
  /** 0 … 1 through what it's doing */
  get through(): number { const all = this.plan.length ? this.plan[this.plan.length - 1]!.ends : 1; return clamp(this.t / all, 0, 1); }
  get lasts(): number { return this.plan.length ? this.plan[this.plan.length - 1]!.ends : 0; }
  /** how the wheel's turned, rad (+ left) */
  get turned(): number { return this.wheel.at; }

  // ---- on and off ---------------------------------------------------------------------------------------------
  /** Put on the boat as it's drawn at `at`, `rot`. */
  place(at: THREE.Vector3, rot: THREE.Quaternion): void { this.root.position.copy(at); this.root.quaternion.copy(rot); this.root.updateMatrixWorld(true); }
  private local(p: THREE.Vector3): V3 { const q = V.copy(p).applyMatrix4(M.copy(this.root.matrixWorld).invert()); return [q.x, q.y, q.z]; }
  private keep(h: Foothold, world?: THREE.Vector3): Foothold { h.ashore = true; this.ashore.set(h, world?.clone() ?? new THREE.Vector3(...h.at).applyMatrix4(this.root.matrixWorld)); return h; }
  private get hipUp(): number { return this.person.pelvis - 0.025; }

  /** From where they stand: over the rail on that `side` (+1 port), `z` along the boat, and along to the helm. */
  stepOn(side: 1 | -1, z = this.shape.board.z): void {
    const b = this.shape.board, feet = this.start(), mid: V3 = [(feet[0].at[0] + feet[1].at[0]) / 2, (feet[0].at[1] + feet[1].at[1]) / 2, (feet[0].at[2] + feet[1].at[2]) / 2], yaw = this.facing(), way = this.spec.helm.way;
    // (to the edge by the rail; a foot on it, the other over it and down, then the first)
    const by: V3 = [side * (b.half + 0.34), mid[1], z], near: 0 | 1 = side > 0 ? 0 : 1, over = -side * Math.PI / 2, then: Foothold[] = stroll(mid, by, near).map(h => this.keep(h));
    const last = then[then.length - 1]?.foot ?? (near === 0 ? 1 : 0), one: 0 | 1 = last === 0 ? 1 : 0, two: 0 | 1 = one === 0 ? 1 : 0;
    if (way === "astride") { then.push({ at: [side * 0.36, b.floor, z], foot: one, yaw: over * 0.6, slow: 0.12, low: 0.05 }); this.run(feet, yaw, then, 0); return; }
    then.push({ at: [side * (b.half - 0.07), b.rail + 0.03, z + 0.06], foot: one, yaw: over, slow: 0.1, low: 0.12 }, { at: [side * (b.half - 0.52), b.floor, z - 0.1], foot: two, yaw: over * 0.7, slow: 0.12, low: 0.04 });
    this.along([side * (b.half - 0.52), b.floor, z], this.way(), one, then); this.run(feet, yaw, then, 0);
  }
  /** Out of the water, over the edge that's for it. */
  climbOn(side: 1 | -1 = 1): void {
    this.over = side; const e = this.climb(), hip = this.c.bone("pelvis")!.getWorldPosition(new THREE.Vector3()), feet = (["foot_l", "foot_r"] as const).map(f => this.c.bone(f)!.getWorldPosition(new THREE.Vector3())) as [THREE.Vector3, THREE.Vector3]; this.body.carry(); this.t = 0; this.landed = -1; const to = Math.atan2(-e.out[0], -e.out[1]) - this.facing(), turn = Math.abs(Math.atan2(Math.sin(to), Math.cos(to))), reach = 0.7 + 0.35 * turn; /* (longer turning to it first) */ this.plan = [{ kind: "climb", reach, ends: 1.98 + reach + Math.max(0, e.at[1] - 0.4) * 1.5, yaw0: this.facing(), hip0: this.local(hip), feet0: [this.local(feet[0]), this.local(feet[1])] }];
    const [ox, oz] = e.out, yaw = Math.atan2(-ox, -oz), on: [Foothold, Foothold] = [0, 1].map(i => ({ at: this.climbFoot(i as 0 | 1), yaw })) as [Foothold, Foothold], then: Foothold[] = []; let p: V3 = [e.at[0] - ox * 0.34, e.at[1], e.at[2] - oz * 0.34], foot: 0 | 1 = 0;
    if (this.spec.helm.way === "astride") then.push({ at: [0.37, 0.11, -0.8], foot: 0, yaw: 0, slow: 0.1 }, { at: [0.36, this.shape.board.floor, this.shape.board.z], foot: 0, yaw: 0 });
    else for (const q of e.by) { if (Math.abs(q[1] - p[1]) > 0.1) { then.push({ at: [q[0] + (foot === 0 ? 1 : -1) * 0.08, q[1], q[2]], foot, slow: 0.05, yaw: Math.atan2(q[0] - p[0], q[2] - p[2]) }); foot = foot === 0 ? 1 : 0; } else for (const h of stroll(p, q, foot)) { then.push(h); foot = h.foot === 0 ? 1 : 0; } p = q; }
    if (this.spec.helm.way !== "astride") { const st = this.stance(); then.push({ ...st[foot], foot }, { ...st[foot === 0 ? 1 : 0], foot: foot === 0 ? 1 : 0 }); }
    this.push(on, yaw, then, 0); this.settle(false);
  }
  private over: 1 | -1 = 1; private readonly other = new Map<number, BoatShape["climb"]>();
  /** where it's climbed over; up its other side it's the same turned about, and round before the deckhouse to the way aft */
  climb(side = this.over): BoatShape["climb"] {
    const e = this.shape.climb; if (side > 0 || !e.out[0]) return e; let o = this.other.get(side);
    if (!o) this.other.set(side, o = { at: [-e.at[0], e.at[1], e.at[2]], out: [-e.out[0], e.out[1]], by: [[-e.by[0]![0], e.by[0]![1], e.by[0]![2]], [0, e.by[1]![1], -0.85], ...e.by.slice(1)] }); return o;
  }
  /** From where they stand on its own deck, along to the helm. */
  walkIn(): void { const feet = this.start(), f = this.shape.board.floor, mid: V3 = [(feet[0].at[0] + feet[1].at[0]) / 2, f, (feet[0].at[2] + feet[1].at[2]) / 2], then: Foothold[] = []; for (const h of feet) { h.ashore = false; this.ashore.delete(h); } this.along(mid, this.spec.helm.way === "astride" ? [] : mid[1] > 1.3 ? this.way().slice(-1) : this.way(), 0, then); this.run(feet, this.facing(), then, 0); }
  /** From the helm to the rail on that `side`, and over: to a place to stand `ashore` (the world), or only onto the rail (the water's next). */
  stepOff(side: 1 | -1, ashore: THREE.Vector3 | null, z = this.shape.board.z): void {
    const b = this.shape.board, way = this.spec.helm.way, over = side * Math.PI / 2; this.t = 0; this.plan = []; this.landed = -1; this.settle(true); const at = this.stance(), then: Foothold[] = [];
    if (way === "astride") { if (ashore) { then.push(this.landing(ashore, side, side > 0 ? 0 : 1, over, { slow: 0.12 }), this.landing(ashore, side, side > 0 ? 1 : 0, over)); } else then.push({ at: [side * 0.45, b.floor + 0.1, z - 0.1], foot: side > 0 ? 0 : 1, yaw: over }, { at: [side * 0.45, b.floor + 0.1, z + 0.1], foot: side > 0 ? 1 : 0, yaw: over, slow: 0.1, stands: true }); }
    else {
      const way = [...this.way()].reverse(), from: V3 = [(at[0].at[0] + at[1].at[0]) / 2, at[0].at[1], (at[0].at[2] + at[1].at[2]) / 2], end: V3 = [side * (b.half - 0.5), b.floor, z]; let foot: 0 | 1 = side > 0 ? 1 : 0; foot = this.along(from, [...way.slice(1), end], foot, then);
      then.push({ at: [side * (b.half - 0.07), b.rail + 0.03, z + 0.06], foot, yaw: over, slow: 0.14, low: 0.14 }); const two: 0 | 1 = foot === 0 ? 1 : 0;
      if (ashore) { then.push(this.landing(ashore, side, two, over, { slow: 0.14, low: 0.05 }), this.landing(ashore, side, foot, over)); }
      else then.push({ at: [side * (b.half - 0.05), b.rail + 0.03, z - 0.16], foot: two, yaw: over, slow: 0.1, low: 0.18, stands: true });
    }
    this.push(at, 0, then, over);
  }
  /** where one foot's put down ashore, the two of them either side of the place */
  private landing(at: THREE.Vector3, side: 1 | -1, foot: 0 | 1, yaw: number, more: Partial<Foothold> = {}): Foothold { const q = this.local(at), w = new THREE.Vector3(q[0] + side * (foot === 0 ? 0.09 : -0.05), q[1], q[2] + (foot === 0 ? -side : side) * 0.098).applyMatrix4(this.root.matrixWorld).setY(at.y); return this.keep({ ...more, at: this.local(w), foot, yaw }, w); }
  /** From the helm to a place on the deck to fish from, and stood there facing `yaw` (the boat's frame). */
  toFish(at: V3, yaw: number): void { this.t = 0; this.plan = []; this.landed = -1; this.settle(true); const st = this.stance(), then: Foothold[] = [], via = this.down(at), from: V3 = [(st[0].at[0] + st[1].at[0]) / 2, via.length ? st[0].at[1] : at[1], (st[0].at[2] + st[1].at[2]) / 2], foot = this.along(from, [...via, at], 1, then), other: 0 | 1 = foot === 0 ? 1 : 0; this.fishes = { at, yaw }; then.push({ ...this.stood(foot), slow: 0.06 }, this.stood(other)); this.push(st, 0, then, yaw); }
  /** the way there from the helm, where the deck's on two levels (the dhow's poop) */
  private down(at: V3): V3[] { return this.spec.kind === "dhow" ? [...this.way()].reverse().slice(1).filter(q => q[2] < at[2] - 1) : []; }
  private fishes: { at: V3; yaw: number } | null = null;
  private stood(foot: 0 | 1): Foothold { const { at, yaw } = this.fishes!, s = foot === 0 ? 0.13 : -0.13, a = foot === 0 ? 0.03 : -0.05; return { at: [at[0] + Math.cos(yaw) * s + Math.sin(yaw) * a, at[1], at[2] - Math.sin(yaw) * s + Math.cos(yaw) * a], foot, yaw: yaw + (foot === 0 ? 0.14 : -0.14) }; }
  /** Stood there, round to face `yaw`, if it's more than the back can turn: a step with each foot. */
  faceTo(yaw: number): void { const f = this.fishes; if (!f || this.through < 1) return; const d = Math.atan2(Math.sin(yaw - f.yaw), Math.cos(yaw - f.yaw)); if (Math.abs(d) < 0.42) return; const was = f.yaw, feet: [Foothold, Foothold] = [this.stood(0), this.stood(1)], by = THREE.MathUtils.clamp(d, -1.5, 1.5); f.yaw += by; const one: 0 | 1 = d > 0 ? 0 : 1; this.t = 0; this.plan = []; this.landed = -1; this.hip0 = undefined; this.push(feet, was, [this.stood(one), this.stood(one === 0 ? 1 : 0)], f.yaw); }
  /** … and back to the helm. */
  fromFish(): void { const f = this.fishes; if (!f) return; const feet: [Foothold, Foothold] = [this.stood(0), this.stood(1)], st = this.stance(), then: Foothold[] = []; this.hip0 = undefined; const via = this.down(f.at).reverse(); this.along([...f.at], [...via, [(st[0].at[0] + st[1].at[0]) / 2, via.length ? st[0].at[1] : f.at[1], (st[0].at[2] + st[1].at[2]) / 2]], 0, then); this.fishes = null; this.run(feet, f.yaw, then, 0); }
  atHelm(): void { this.plan = []; this.edge = null; }

  private facing(): number { const q = this.c.root.getWorldQuaternion(new THREE.Quaternion()), f = V.set(0, 0, 1).applyQuaternion(q).applyQuaternion(this.root.quaternion.clone().invert()); return Math.atan2(f.x, f.z); }
  private start(): [Foothold, Foothold] { const f = this.body.footFlats(), q = new THREE.Vector3(0, this.person.ankle, 0); this.body.carry(); this.hip0 = this.local(this.c.bone("pelvis")!.getWorldPosition(new THREE.Vector3())); return f.map(p => { const w = p.clone().sub(q); return this.keep({ at: this.local(w) }, w); }) as [Foothold, Foothold]; }
  private hip0: V3 | undefined;
  /** the way from the rail to the helm, with its floors (the dhow's goes up two steps onto the poop) */
  private way(): V3[] { const b = this.shape.board; if (this.spec.kind === "dhow") return this.shape.climb.by.slice(1); return b.by.map(([x, z]) => [x, b.floor, z] as V3); }
  private along(from: V3, by: readonly V3[], foot: 0 | 1, out: Foothold[]): 0 | 1 {
    let p = from; for (const q of by) { if (Math.abs(q[1] - p[1]) > 0.12) { out.push({ at: [q[0] + (foot === 0 ? 1 : -1) * 0.09, q[1], q[2]], foot, yaw: Math.atan2(q[0] - p[0], q[2] - p[2]) }); foot = foot === 0 ? 1 : 0; } else for (const h of stroll(p, q, foot)) { out.push(h); foot = h.foot === 0 ? 1 : 0; } p = q; } return foot;
  }
  private run(feet: [Foothold, Foothold], yaw: number, then: Foothold[], end: number): void { this.t = 0; this.plan = []; this.landed = -1; if (this.spec.helm.way !== "astride") { const s = this.stance(), last = then[then.length - 1]?.foot ?? 1, one: 0 | 1 = last === 0 ? 1 : 0; then.push({ ...s[one], foot: one }, { ...s[one === 0 ? 1 : 0], foot: one === 0 ? 1 : 0 }); } this.push(feet, yaw, then, end); this.settle(false); }
  private push(feet: [Foothold, Foothold], yaw: number, then: Foothold[], end: number): void { const steps = new Steps(feet, yaw, then, end, this.hipUp, this.person.pace ?? 1, this.plan.length ? undefined : this.hip0); this.hip0 = undefined; this.plan.push({ kind: "steps", steps, ends: this.lasts + steps.total }); }
  private settle(back: boolean): void { const last = this.plan[this.plan.length - 1], s = this.stance(), y = this.hipUp, a = (s[0].at[0] + s[1].at[0]) / 2, z = (s[0].at[2] + s[1].at[2]) / 2; const from: Moment = last?.kind === "steps" ? last.steps.at(last.steps.total) : { hip: [a, s[0].at[1] + y, z], yaw: 0, feet: [[...s[0].at], [...s[1].at]], yaws: [0, 0], heels: [0, 0], on: [s[0], s[1]], to: [s[0], s[1]], k: [0, 0], twist: 0 }; this.plan.push({ kind: "settle", ends: this.lasts + (this.spec.helm.way === "stand" ? 0.85 : 1.4), back, after: last?.kind === "steps" ? last.steps : null, from: { ...from, hip: [...from.hip], feet: [[...from.feet[0]], [...from.feet[1]]], yaws: [...from.yaws] as [number, number] } }); }
  /** stood ready to take the helm: beside a seat, at a wheel, one foot in the near well of a jet ski */
  private stance(): [Foothold, Foothold] {
    const [x, , z] = this.spec.helm.at, f = this.shape.board.floor, h = this.spec.helm; if (h.way === "stand") return [{ at: [x + 0.13, h.at[1] + 0.0, z + 0.04], yaw: 0.12 }, { at: [x - 0.13, h.at[1], z - 0.05], yaw: -0.12 }];
    if (h.way === "sit") return [{ at: [0.1, f, -0.02], yaw: 0 }, { at: [-0.1, f, 0.06], yaw: 0 }]; return [{ at: [0.36, f, z], yaw: 0 }, { at: [0.36 - 0.02, f, z - 0.24], yaw: 0 }];
  }
  private climbFoot(i: 0 | 1): V3 { const e = this.climb(), [ox, oz] = e.out, s = i === 0 ? 1 : -1; return [e.at[0] - ox * 0.34 + s * 0.12 * -oz, e.at[1], e.at[2] - oz * 0.34 + s * 0.12 * ox]; }

  // ---- once a frame ------------------------------------------------------------------------------------------------
  /** On by `dt`; the boat's already placed. True while there's more of getting on or off to come. */
  update(dt: number, g: Going): boolean {
    const s = this.sample, w = this.shape.wheel; this.wheel.update(clamp(g.steer, -1, 1) * w.lock, dt); this.hands.update(this.wheel.at, dt, g.ahead); if (this.pivot) this.pivot.children[0]!.rotation.z = this.wheel.at; this.t += dt; const h = this.helm(dt, g);
    for (const [f, p] of this.ashore) { const q = this.local(p); f.at[0] = q[0]; f.at[1] = q[1]; f.at[2] = q[2]; }
    let i = 0; while (i < this.plan.length && this.t >= this.plan[i]!.ends) i++; const on = i < this.plan.length, p = this.plan[i], t0 = i ? this.plan[i - 1]!.ends : 0; this.edge = null;
    if (!p) { (this.rig.steering as { pivot: THREE.Object3D | null }).pivot = this.pivot; this.body.hands = this.hands; this.drive.hands = this.hands; const last = this.plan[this.plan.length - 1]; if (last && last.kind === "steps") this.moment(last.steps.at(last.steps.total), s); else this.copy(h, s); if (last && !(last.kind === "settle" && last.back)) this.plan = last.kind === "steps" ? this.plan : []; this.body.pose(dt, this.rig, this.parts, s, last?.kind === "steps" ? null : this.drive); return false; }
    if (p.kind === "steps") { const m = p.steps.at(this.t - t0); this.moment(m, s); this.heard(p.steps, this.t - t0, i); }
    else if (p.kind === "climb") this.climbing(p, this.t - t0, p.ends - t0, s);
    else {
      let u = (this.t - t0) / (p.ends - t0); if (p.back) u = 1 - u; this.moment(p.after ? p.after.at(p.after.total) : p.from, s); const k = smooth(u), hold = smooth((u - 0.15) / 0.85), arc = this.spec.helm.way;
      s.hip.lerp(h.hip, k); if (arc === "astride") s.hip.y += 0.16 * Math.sin(Math.PI * k); s.body.lerp(h.body, k); s.yaw += (h.yaw - s.yaw) * k; s.sit = h.sit * smooth((u - 0.1) / 0.9); s.tilt.lerp(h.tilt, k); s.twist = h.twist * k; if (arc === "sit") s.tilt.y += 0.28 * Math.sin(Math.PI * k);
      for (const f of [0, 1] as const) { const late = smooth(f === 0 ? u * 1.5 : u * 1.5 - 0.5), far = s.foot[f].distanceTo(h.foot[f]); s.foot[f].lerp(h.foot[f], late); s.foot[f].y += Math.sin(Math.PI * late) * (arc === "astride" && f === 1 ? 0.62 : Math.min(0.1, far * 0.4)); s.footYaw[f] += (h.footYaw[f] - s.footYaw[f]) * late; s.rest[f] = h.rest[f] * late; if (arc === "astride" && f === 1) s.foot[f].z -= 0.42 * Math.sin(Math.PI * late); }
      s.hands.lWheel = s.hands.rWheel = hold; this.body.hands = this.hands;
    }
    (this.rig.steering as { pivot: THREE.Object3D | null }).pivot = this.edge ? null : this.pivot; this.body.pose(dt, this.rig, this.parts, s, null); return on;
  }
  private heard(steps: Steps, t: number, part: number): void { const n = steps.falls.filter(f => f.t1 <= t).length - 1 + part * 100; if (n > this.landed && n % 100 >= 0) { const f = steps.falls[n % 100]; if (f) this.onFoot?.(V.set(...f.to.at).applyMatrix4(this.root.matrixWorld), !!f.to.ashore); } this.landed = Math.max(this.landed, n); }
  private blank(s: BoardSample): void { s.hipW = 1; s.heel[0] = s.heel[1] = s.tip[0] = s.tip[1] = s.rest[0] = s.rest[1] = 0; s.seatedFeet = 0; s.tilt.set(0, 0); s.twist = 0; s.duck = 0; s.sit = 0; s.door = 0; const h = s.hands; h.lOut = h.lIn = h.lWheel = h.rOut = h.rWheel = h.rNear = h.rGrab = h.rStart = 0; }
  private copy(a: BoardSample, s: BoardSample): void { this.blank(s); s.hip.copy(a.hip); s.body.copy(a.body); s.yaw = a.yaw; for (const f of [0, 1] as const) { s.foot[f].copy(a.foot[f]); s.footYaw[f] = a.footYaw[f]; s.rest[f] = a.rest[f]; } s.tilt.copy(a.tilt); s.twist = a.twist; s.sit = a.sit; s.hands.lWheel = s.hands.rWheel = 1; }
  private moment(m: Moment, s: BoardSample): void {
    this.blank(s); s.hip.set(...m.hip); s.body.set(m.hip[0], m.hip[1] - this.person.pelvis, m.hip[2]); s.yaw = m.yaw; s.twist = m.twist;
    for (const f of [0, 1] as const) { s.foot[f].set(m.feet[f][0], m.feet[f][1] + this.person.ankle, m.feet[f][2]); s.footYaw[f] = m.yaws[f]; s.heel[f] = m.heels[f]; }
  }
  /** at the helm: how they are for how the boat's going */
  private helm(dt: number, g: Going): BoardSample {
    const s = this.helmNow, c = this.parts.cabin, h = this.spec.helm, n = Math.max(1, Math.ceil(dt * 120)), e = 1 - Math.exp(-dt * 3.2);
    // (the knees take the sea: down as the deck comes up under them, and up again)
    for (let i = 0; i < n; i++) { const q = dt / n; this.flexV += (60 * (clamp(g.heave * 0.011, -0.05, 0.11) - this.flex) - 13 * this.flexV) * q; this.flex += this.flexV * q; }
    this.leanX += (clamp(g.ahead * g.turning * 0.028, -0.22, 0.22) - this.leanX) * e; this.leanZ += (clamp(g.push * 0.03, -0.12, 0.14) + 0.05 * g.planing - this.leanZ) * e; this.look += (clamp(g.steer * 0.34 + g.turning * 0.3, -0.6, 0.6) - this.look) * e; this.drive.look = this.look; this.drive.wheel = this.wheel.at;
    this.blank(s); s.yaw = 0; s.hands.lWheel = s.hands.rWheel = 1;
    if (h.way === "stand") {
      const st = this.stance(); for (const f of [0, 1] as const) { s.foot[f].set(st[f].at[0], st[f].at[1] + this.person.ankle, st[f].at[2]); s.footYaw[f] = st[f].yaw ?? 0; }
      s.hip.set(h.at[0] + this.leanX * 0.12, h.at[1] + this.hipUp - 0.03 - 0.03 * g.planing - Math.max(-0.02, this.flex), h.at[2] - 0.01 - this.leanZ * 0.2); s.tilt.set(this.leanX, this.leanZ + 0.05); s.sit = 0;
    } else {
      s.sit = 1; s.hip.set(c.hip[0], c.hip[1] + (h.way === "astride" ? clamp(this.flex, -0.01, 0.09) + 0.02 * g.planing : -clamp(this.flex, 0, 0.03)), c.hip[2]); const r = h.way === "astride" ? c.rests! : 0;
      if (r) { s.foot[0].set(r, c.feet[1] + this.person.ankle, c.feet[2]); s.foot[1].set(-r, c.feet[1] + this.person.ankle, c.feet[2]); s.footYaw[0] = 0.1; s.footYaw[1] = -0.1; } else { s.foot[0].set(c.feet[0] + 0.13, c.feet[1] + this.person.ankle + 0.02, c.feet[2] - 0.06); s.foot[1].set(c.feet[0] - 0.1, c.feet[1] + this.person.ankle + 0.02, c.feet[2]); s.rest[0] = s.rest[1] = 1; s.footYaw[0] = s.footYaw[1] = 0; }
      s.tilt.set(this.leanX * (h.way === "astride" ? 1.2 : 0.7), this.leanZ * (h.way === "astride" ? 0.9 : 0.5));
    }
    s.body.set(s.hip.x, s.hip.y - this.person.pelvis, s.hip.z); return s;
  }
  private climbing(p: Part & { kind: "climb" }, t: number, all: number, s: BoardSample): void {
    const e = this.climb(), [ox, oz] = e.out, y = e.at[1], yaw = Math.atan2(-ox, -oz), px = this.person.pelvis; this.blank(s);
    // hang by the hands; up the side by the rungs, if it's high; over the edge on straight arms; a foot up, and the other; stand
    const t1 = p.reach, t4 = all, t3 = all - 0.85, t2 = t3 - 0.55, low = Math.min(y - 0.72, -0.12 + 0.0), top = y - 0.5, up = smooth((t - t1) / Math.max(0.05, t2 - t1)), over = smooth((t - t2 + 0.15) / 0.7), stand = smooth((t - t3 + 0.05) / 0.9), near = smooth(t / t1);
    const hang: V3 = [e.at[0] + ox * 0.36, low + (top - low) * up, e.at[2] + oz * 0.36], hip: V3 = [0, 0, 0]; for (const i of [0, 1, 2] as const) hip[i] = p.hip0[i]! + (hang[i]! - p.hip0[i]!) * near;
    const crest: V3 = [e.at[0] - ox * 0.02, y + 0.34, e.at[2] - oz * 0.02], tall: V3 = [e.at[0] - ox * 0.34, y + this.hipUp, e.at[2] - oz * 0.34]; for (const i of [0, 1, 2] as const) { hip[i] += (crest[i]! - hip[i]!) * over; hip[i] += (tall[i]! - hip[i]!) * stand; }
    s.hip.set(...hip); s.body.set(hip[0], hip[1] - px, hip[2]); s.yaw = p.yaw0 + (yaw - p.yaw0 - Math.PI * 2 * Math.round((yaw - p.yaw0) / (Math.PI * 2))) * near; const bend = 0.15 * near * (1 - over) + 1.0 * Math.sin(Math.PI * clamp(over * 0.5 + stand * 0.5, 0, 1)); s.tilt.set(-ox * bend, -oz * bend); s.duck = -0.3 * bend;
    for (const f of [0, 1] as const) {
      const sd = (f === 0 ? 1 : -1), lx = -oz * sd * 0.12, lz = ox * sd * 0.12, rung = y > 0.5 ? Math.sin(((t - t1) * 5 + f * Math.PI)) * 0.13 * (1 - over) * near : 0, to = this.climbFoot(f), k = smooth((t - t2 - (f === 1 ? 0.22 : 0.5)) / 0.55), wasIn = p.feet0[f];
      const dx = hip[0] + lx + ox * 0.1, dy = hip[1] - px * 0.9 + rung, dz = hip[2] + lz + oz * 0.1; s.foot[f].set(wasIn[0] + (dx - wasIn[0]) * near, wasIn[1] + (dy - wasIn[1]) * near, wasIn[2] + (dz - wasIn[2]) * near);
      s.foot[f].x += (to[0] - s.foot[f].x) * k; s.foot[f].z += (to[2] - s.foot[f].z) * k; s.foot[f].y += (to[1] + this.person.ankle - s.foot[f].y) * smooth(Math.min(1, k * 1.25)) + Math.sin(Math.PI * k) * 0.16; s.footYaw[f] = s.yaw; s.heel[f] = 0.7 * near * (1 - k);
    }
    const w = near * (1 - smooth((t - t3 - 0.1) / 0.45)); s.hands.lWheel = s.hands.rWheel = w; this.body.hands = null;
    if (w > 0.001) { const L = this.edgeAt, q = 0.27; L.l.set(e.at[0] - oz * q - ox * 0.03, y + 0.02, e.at[2] + ox * q - oz * 0.03); L.r.set(e.at[0] + oz * q - ox * 0.03, y + 0.02, e.at[2] - ox * q - oz * 0.03); this.edge = L; }
    void t4;
  }
  private readonly edgeAt = { l: new THREE.Vector3(), r: new THREE.Vector3() };
  /** the middle of the head, in the world */
  head(out: THREE.Vector3): THREE.Vector3 { const b = this.c.bone("Head"); if (b) { b.getWorldPosition(out).addScaledVector(V.set(0, 1, 0).applyQuaternion(this.root.quaternion), 0.07 * this.c.scale); } return out; }
}

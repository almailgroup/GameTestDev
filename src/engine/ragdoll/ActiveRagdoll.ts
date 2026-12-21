import * as THREE from "three";
import { solveTwoBone, type GroundProbe } from "../animation/FootIK";
import { LAYER_FOLLOW, LAYER_RAGDOLL, type PhysicsWorld, type V3 } from "../physics/PhysicsWorld";
import { Ragdoll, type BoneMap, type Part, type Region } from "./Ragdoll";

/**
 * A body that's physics all the way through but still tries, like a person: our own take on what
 * games call an "active ragdoll" (the idea behind NaturalMotion's euphoria, built from scratch here).
 *
 * The Ragdoll gives it bones, joints and muscles. This decides, every physics step, what the muscles
 * aim for and how hard they pull, from what's happening to the body:
 *
 *   balance  on its feet: holding a stance, the torso kept over the hips, and stepping to catch
 *            itself when pushed (a step goes where the body is heading: the "capture point")
 *   fall     balance lost: legs give, arms reach out to where the body will land, head held up
 *   air      falling from a height: arms and legs flail until just before it lands, then it braces
 *   ground   down: the muscles let go a little at a time until it lies still; lying face down, it
 *            rolls over onto its back (to get up from there)
 *   limp     knocked out: no muscles at all
 *
 * The body really falls, stumbles and lands under gravity; nothing is animated. Two things help it
 * that a real body does with muscles we don't model: a "balance assist" (forces that hold the hips up
 * and the centre of mass over the feet, as standing reflexes would) and a pull on a stepping foot.
 * Both fade with how stunned it is, so a big enough blow beats them and it falls.
 *
 * The target pose comes from a copy of the skeleton (the "rig"), posed from a clip (a standing idle)
 * and bent by IK: legs to where the feet are planted or stepping, arms to brace or flail.
 *
 * And while the animation is in charge (`animated`), the body is still there: every part chases
 * where the animation puts its bone, so it pushes things and gets pushed. Something that knocks a
 * part off its course (a thrown ball, a crate, someone's body) makes that part give, and the drawn
 * bone shows it, then it comes back. A big enough knock and the reflexes above take over.
 */

export type Reflex = "animated" | "balance" | "fall" | "air" | "ground" | "limp";

export interface ReflexSettings {
  /** muscle strength (1 = normal) */
  muscle: number;
  /** how hard the body fights to stay on its feet (1 = normal, 0 = not at all) */
  balance: number;
  /** most steps taken to catch itself before giving up */
  steps: number;
  /** how far the body may lean, degrees, before it's a fall */
  giveUp: number;
  /** how hard the arms brace a fall (0 … 1) */
  brace: number;
  /** how quickly a stunned body comes round (per second) */
  recover: number;
  /** falling faster than this (m/s), a body in the air stops landing on its feet and goes physical */
  fallSpeed: number;
  /** following the animation: seconds a part knocked off course takes to come back */
  flinch: number;
  /** following the animation: the knock (the whole body's change of speed, m/s) that takes it off its feet */
  shrug: number;
}

export const REFLEXES: ReflexSettings = { muscle: 1, balance: 1, steps: 5, giveUp: 34, brace: 1, recover: 0.7, fallSpeed: 7.5, flinch: 0.6, shrug: 0.45 };

/** One part chasing its animated bone. */
interface Follow {
  /** where the animation last put the part, and how fast that was moving */
  goalP: THREE.Vector3;
  goalQ: THREE.Quaternion;
  goalV: THREE.Vector3;
  goalW: THREE.Vector3;
  /** 1 following … 0 knocked off course */
  s: number;
  /** the velocity it was given last step (to see what the world did to it since) */
  setV: THREE.Vector3;
  given: boolean;
  /** how far the world knocked it off last step, m/s */
  dev: number;
  /** the bone's own rotation and position before the overlay (to put back) */
  saveQ: THREE.Quaternion;
  saveP: THREE.Vector3;
}

export interface ActiveOptions {
  /** kg */
  mass: number;
  /** the body's heading (+z forward) */
  facing: THREE.Quaternion;
  /** every part starts moving at this, m/s */
  velocity?: V3;
  /** the floor under a point (default: flat ground at y = 0) */
  ground?: GroundProbe;
  /** the stance to hold while balancing (only its bone turns are used) */
  pose?: THREE.AnimationClip;
  settings?: ReflexSettings;
  /** how it starts (default: trying to stay up) */
  start?: Reflex;
  /** each part's radius, measured from the body (Character.partRadii) */
  radii?: ReadonlyMap<string, number>;
  /**
   * Where to find the Unreal sample's ragdoll clips (ragdoll/M_ragdoll_*): the flails falling from a
   * height, the reaches breaking a fall, the lying pose. Without them the limbs are posed by hand.
   */
  clips?: (name: string) => THREE.AnimationClip | undefined;
}

/** The sample's ragdoll clips, as the muscles' targets in each state */
const FLAIL = { feetFirst: "M_ragdoll_flail_legsFirst", headFirst: "M_ragdoll_flail_armsFirst", flat: "M_ragdoll_flail_armsDown" } as const;
const REACH = { forward: "M_ragdoll_reach_forward", back: "M_ragdoll_reach_back", left: "M_ragdoll_reach_left", right: "M_ragdoll_reach_right", down: "M_ragdoll_reach_down" } as const;
const LYING = "M_ragdoll_poses_OnGround";
/** the reaches are made by about this far in; they hold from there */
const REACH_TIME = 0.6;

interface Swing {
  side: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** squaring up after catching itself: goes where it was aimed (not re-aimed at the balance point) */
  tidy?: boolean;
  t: number;
  dur: number;
}

interface Limb {
  thigh: THREE.Object3D;
  calf: THREE.Object3D;
  foot: THREE.Object3D;
}

const UP = new THREE.Vector3(0, 1, 0);
const flat: GroundProbe = () => ({ y: 0, normal: UP.clone() });
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3();
const Q = new THREE.Quaternion();
const SIDES = ["l", "r"] as const;
let nextOwner = 1;

export class ActiveRagdoll {
  readonly ragdoll: Ragdoll;
  state: Reflex;
  settings: ReflexSettings;
  /** seconds since it went physical */
  age = 0;
  /** seconds in the current state */
  stateTime = 0;
  /** s the falling body has been on the floor and slow (it's down: let go) */
  private settled = 0;
  /** 1 steady … 0 stunned: how much of its balance it has (blows take it away; it comes back) */
  steady = 1;
  /** steps taken to catch itself */
  steps = 0;
  /** seconds it has stood balanced and still (handing back to animation after a moment) */
  calm = 0;
  /** for the debug view */
  readonly debug = {
    com: new THREE.Vector3(), capture: new THREE.Vector3(), support: new THREE.Vector3(),
    target: null as THREE.Vector3 | null, hands: [] as THREE.Vector3[],
    /** how far the capture point is outside the feet, m; how far the torso leans, degrees */
    err: 0, tilt: 0,
    /** why it last fell */
    why: "",
  };

  private readonly world: PhysicsWorld;
  /** the floor under a point */
  ground: GroundProbe;
  private readonly rig = new THREE.Group();
  private readonly rigBones = new Map<string, THREE.Object3D>();
  private readonly restQ = new Map<THREE.Object3D, THREE.Quaternion>();
  private readonly tracks: { bone: THREE.Object3D; times: ArrayLike<number>; values: ArrayLike<number> }[] = [];
  private readonly clipLength: number;
  /** falling backwards (rather than forwards or sideways): sit down into it */
  private fallBack = false;
  /** m/s: how fast it was falling when it last hit the ground hard (0: it hasn't) */
  impact = 0;
  private lastFallV = 0;
  private readonly legs: Limb[] = [];
  private readonly arms: Limb[] = [];
  /** where each foot is planted (its ankle), or null while it's off the ground */
  private readonly plants: (THREE.Vector3 | null)[] = [null, null];
  /**
   * A planted foot on the floor is held there by a pin (as static friction holds a real one; the
   * balance assist takes weight off the feet, so the floor's friction alone let them skate). It lets
   * go when the foot steps, or is pulled sideways harder than friction could hold it.
   */
  private readonly pins: (ReturnType<PhysicsWorld["pin"]> | null)[] = [null, null];
  private swing: Swing | null = null;
  private cooldown = 0;
  /** the stance: hips above the ankles, and ankles above the floor, m */
  private hipH = 0.9;
  private ankleH = 0.08;
  private groundY = 0;
  private airborne = 0;
  /** the centre of mass's vertical speed last step (to feel an impact) */
  private lastVy = 0;
  /** landed hard: the muscles give out at once */
  private hard = false;
  /** it has a clip for getting up from lying face down, so it doesn't roll onto its back first */
  getsUpFaceDown = false;
  /** seconds spent rolling over (face down to face up) */
  private rolling = 0;
  private readonly H: number;
  private readonly torso: Part[];
  private readonly follows: Follow[] = [];
  /** seconds since the animation was last read */
  private since = 0;
  private tracked = false;
  private snapNext = true;
  /** the next `track` starts the goals afresh (no speeds from the last pose read, long ago) */
  private fresh = false;
  /** seconds left in which knocks don't count (getting up out of a lying pose touches the floor) */
  private grace = 0;
  private overlaid = false;
  /** the biggest knock in the last moment: what knocked it, and how hard (m/s of the whole body) */
  readonly knock = { part: "", dv: 0, age: 99 };

  constructor(world: PhysicsWorld, bones: BoneMap, o: ActiveOptions) {
    this.world = world;
    this.ground = o.ground ?? flat;
    this.settings = o.settings ?? REFLEXES;
    this.state = o.start ?? "balance";
    this.ragdoll = new Ragdoll(world, bones, { mass: o.mass, facing: o.facing, velocity: o.velocity, awake: true, radii: o.radii });
    this.H = this.ragdoll.height;
    this.torso = ["pelvis", "spine", "chest", "head"].map(n => this.ragdoll.part(n)!);

    // the rig: a copy of the skeleton to pose targets on
    let top = bones.get("pelvis")!;
    while (top.parent && bones.get(top.parent.name) === top.parent) top = top.parent;
    const copy = top.clone(true);
    top.parent?.getWorldScale(A);
    this.rig.scale.copy(A.lengthSq() > 0 ? A : new THREE.Vector3(1, 1, 1));
    this.rig.add(copy);
    copy.traverse(b => { if (b.name) { this.rigBones.set(b.name, b); this.restQ.set(b, b.quaternion.clone()); } });
    for (const s of SIDES) {
      this.legs.push({ thigh: this.rb(`thigh_${s}`), calf: this.rb(`calf_${s}`), foot: this.rb(`foot_${s}`) });
      this.arms.push({ thigh: this.rb(`upperarm_${s}`), calf: this.rb(`lowerarm_${s}`), foot: this.rb(`hand_${s}`) });
    }
    this.clipsOf = o.clips ?? null;
    // the stance clip: only the turns
    this.clipLength = o.pose?.duration ?? 0;
    for (const t of o.pose?.tracks ?? []) {
      const dot = t.name.lastIndexOf(".");
      if (t.name.slice(dot + 1) !== "quaternion") continue;
      const bone = this.rigBones.get(t.name.slice(0, dot));
      if (!bone) continue;
      this.tracks.push({ bone, times: t.times, values: t.values });
    }

    // the stance's measurements, and where the feet are now
    this.posePresent(0);
    this.place();
    const pelvis = this.rb("pelvis").getWorldPosition(A);
    const ankles = (this.legs[0]!.foot.getWorldPosition(B).y + this.legs[1]!.foot.getWorldPosition(C).y) / 2;
    this.hipH = pelvis.y - ankles;
    const g = this.floor(pelvis);
    this.groundY = g;
    for (let i = 0; i < 2; i++) {
      const ankle = this.ankle(i, new THREE.Vector3());
      const above = ankle.y - this.floor(ankle);
      if (above < 0.2 * this.H / 1.75) this.plants[i] = ankle;
    }
    const lowest = Math.min(...[0, 1].map(i => this.ankle(i, A).y - this.floor(A)));
    this.ankleH = lowest > 0.02 && lowest < 0.2 ? lowest : 0.08 * this.H / 1.75;
    for (let i = 0; i < 2; i++) {
      const p = this.plants[i];
      if (p) this.plantAt(p, p);
    }
    this.hipH += this.ankleH;
    const owner = nextOwner++;
    for (const p of this.ragdoll.parts) world.watch(p.body, owner);
    for (let i = 0; i < this.ragdoll.parts.length; i++) {
      this.follows.push({
        goalP: new THREE.Vector3(), goalQ: new THREE.Quaternion(), goalV: new THREE.Vector3(), goalW: new THREE.Vector3(),
        s: 1, setV: new THREE.Vector3(), given: false, dev: 0, saveQ: new THREE.Quaternion(), saveP: new THREE.Vector3(),
      });
    }
    this.enter(this.state);
  }

  private rb(name: string): THREE.Object3D {
    const b = this.rigBones.get(name);
    if (!b) throw new Error(`active ragdoll: no bone ${name}`);
    return b;
  }

  /** the floor's height under a point (or the last one found) */
  private floor(p: THREE.Vector3): number {
    // (a long way down: off a roof, the floor is the street, not the roof it left)
    const g = this.ground(p.x, p.z, p.y + 0.5, 120);
    return g ? g.y : this.groundY;
  }

  /** where a foot's ankle is now (the physics), into `out` */
  private ankle(i: number, out: THREE.Vector3): THREE.Vector3 {
    this.ragdoll.boneAt(this.ragdoll.part(`foot_${SIDES[i]}`)!, out, Q);
    return out;
  }

  /** Change what it's doing. */
  /**
   * Falling from a height a person keeps their feet under them: arms windmilling, hips bending, the
   * whole body working against the tumble. We don't model all that, so a righting turn on the torso
   * (as strong as the balance setting) stands in for it, like the balance assist does standing: it
   * turns the body feet-first, so it doesn't go in head-first.
   */
  private rightUp(pelvis: THREE.Vector3, chest: THREE.Vector3): void {
    const r = this.ragdoll, M = r.mass, k = this.H / 1.75;
    const up = new THREE.Vector3().subVectors(chest, pelvis).normalize();
    const axis = new THREE.Vector3().crossVectors(up, UP);
    const sin = axis.length(), angle = Math.atan2(sin, up.dot(UP));
    if (sin > 1e-4) axis.divideScalar(sin); else axis.set(0, 0, 0);
    const pel = r.part("pelvis")!, ch = r.part("chest")!;
    const w = this.world.spin(pel.body, new THREE.Vector3()) as THREE.Vector3;
    // only the tumble, not the turn about its own length
    w.addScaledVector(up, -w.dot(up));
    // a whole body tumbling: about M × (0.45 m)², scaled by size
    const I = M * 0.2 * k * k, wn = 5.5 * Math.sqrt(Math.max(0, this.settings.balance));
    const T = axis.multiplyScalar(I * wn * wn * angle).addScaledVector(w, -2 * 0.8 * wn * I);
    const most = M * 7 * k;
    if (T.length() > most) T.setLength(most);
    this.world.torque(ch.body, T.clone().multiplyScalar(0.6));
    this.world.torque(pel.body, T.multiplyScalar(0.4));
  }

  /** Turn a rig bone (and all below it) by `angle` about a world axis. */
  private bend(name: string, axis: THREE.Vector3, angle: number): void {
    const b = this.rigBones.get(name);
    if (!b?.parent) return;
    const wq = b.getWorldQuaternion(new THREE.Quaternion());
    wq.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, angle));
    const pq = b.parent.getWorldQuaternion(new THREE.Quaternion());
    b.quaternion.copy(pq.invert().multiply(wq));
    b.updateMatrixWorld(true);
  }

  private enter(s: Reflex): void {
    if ((s === "animated") !== (this.state === "animated") || this.stateTime === 0) this.ragdoll.layer(s === "animated" ? LAYER_FOLLOW : LAYER_RAGDOLL);
    this.state = s;
    this.stateTime = 0;
    this.settled = 0;
    if (s !== "balance") { this.swing = null; this.plants[0] = this.plants[1] = null; this.calm = 0; this.unpin(); }
    this.tone();
  }

  /** muscle tone for what it's doing */
  private tone(): void {
    const m = this.settings.muscle;
    const t: Record<Region, number> =
      this.state === "animated" ? { legs: 0.5, spine: 0.5, neck: 0.5, arms: 0.4 }
      : this.state === "balance" ? { legs: 1, spine: 0.35 + 0.65 * this.steady, neck: 1, arms: 0.45 }
      : this.state === "fall" ? (this.fallBack
        // backwards: sit down into it (knees and hips bend under control), chin tucked, back rounded
        ? { legs: 0.32, spine: 0.6, neck: 1, arms: 0.35 + 0.6 * this.settings.brace }
        : { legs: 0.08, spine: 0.5, neck: 0.9, arms: 0.35 + 0.7 * this.settings.brace })
      : this.state === "air" ? { legs: 0.5, spine: 0.55, neck: 0.8, arms: 0.7 }
      : this.state === "ground" ? (() => {
        // letting go: from a fall's tone down to lying there over a second or so
        // (a hard landing knocks the fight out of it at once: no holding limbs up off the floor)
        const k = Math.exp(-this.stateTime / (this.hard ? 0.25 : 0.6)) * (this.hard ? 0.4 : 1);
        return { legs: 0.01 + 0.26 * k, spine: 0.05 + 0.42 * k, neck: 0.15 + 0.6 * k, arms: 0.02 + 0.6 * k };
      })()
      : { legs: 0, spine: 0, neck: 0, arms: 0 };
    for (const r of Object.keys(t) as Region[]) t[r] *= m;
    this.ragdoll.muscles(t);
  }

  /**
   * A blow: `j` (N·s) where it landed. `stun` takes that much of its balance away (0 … 1; a 1 drops
   * it straight into a fall).
   */
  hit(j: V3, at: V3, stun = 0.5): void {
    // (taking over counts the stun itself: not twice)
    if (this.state === "animated") this.takeOver("balance", stun);
    else this.steady = Math.max(0, this.steady - stun);
    this.ragdoll.hit(j, at);
    this.calm = 0;
    if (this.state === "balance" && stun >= 1) this.enter("fall");
  }

  /**
   * A blow taken standing, while following the animation: the part hit (and those joined to it) give
   * to it, by `give` (0 … 1), and come back as they would from any knock; the body stays animated.
   * Off its animation already, it's an ordinary hit.
   */
  nudge(j: V3, at: V3, give = 0.6): void {
    if (this.state !== "animated") { this.hit(j, at, 0.3); return; }
    const r = this.ragdoll;
    r.hit(j, at);
    const hitPart = r.nearest(at);
    const i = r.parts.indexOf(hitPart);
    if (i < 0) return;
    const soften = (k: number, by: number) => { const f = this.follows[k]; if (f) f.s = Math.min(f.s, 1 - by); };
    soften(i, give);
    const p = r.parts[i]!;
    r.parts.forEach((q, k) => { if (q.def.name === p.def.parent || q.def.parent === p.def.name) soften(k, give * 0.5); });
    this.knock.part = p.def.name;
    this.knock.dv = Math.hypot(j.x, j.y, j.z) / r.mass;
    this.knock.age = 0;
  }

  /** Knocked out: every muscle off. */
  knockOut(): void {
    this.enter("limp");
  }

  /** Make it fall (giving up on balance). */
  fall(): void {
    if (this.state === "balance") this.enter("fall");
  }

  /** Standing balanced and still for a moment: hand it back to animation. */
  get recovered(): boolean {
    return this.state === "balance" && this.calm > 0.5 && this.age > 0.8;
  }

  /** Lying still (on its back, if it could roll over): it can get up. */
  get resting(): boolean {
    if (this.state === "limp") return this.ragdoll.still > 0.6 && this.stateTime > 1;
    const back = this.ragdoll.faceUp || this.rolling > 2.5 || this.getsUpFaceDown;
    return this.state === "ground" && this.ragdoll.still > 0.5 && this.stateTime > 1.2 && back;
  }

  /** One physics step: decide, push, aim the muscles (call before or after the world steps, once each). */
  step(dt: number): void {
    const r = this.ragdoll;
    if (this.state === "animated") { this.followStep(dt); return; }
    this.age += dt;
    this.stateTime += dt;
    this.knock.age += dt;
    r.tick(dt);
    this.steady = Math.min(1, this.steady + this.settings.recover * dt);
    this.cooldown = Math.max(0, this.cooldown - dt);
    const com = r.com(this.debug.com, B.set(0, 0, 0));
    const vcom = B.clone();
    this.groundY = this.floor(com);
    const pelvis = r.where("pelvis", new THREE.Vector3());
    const chest = r.where("chest", new THREE.Vector3());
    const k = this.H / 1.75;
    // how far the torso leans from upright
    const tilt = Math.acos(THREE.MathUtils.clamp(D.subVectors(chest, pelvis).normalize().y, -1, 1));
    // the lowest part above the floor
    let lowest = Infinity;
    for (const p of r.parts) { r.where(p.def.name, A); lowest = Math.min(lowest, A.y - p.radius - this.groundY); }
    this.airborne = lowest > 0.35 * k ? this.airborne + dt : 0;
    // the time until the lowest part reaches the floor, falling as it is
    const fallV = -vcom.y, g = this.world.gravity;
    const toGround = (-fallV + Math.sqrt(Math.max(0, fallV * fallV + 2 * g * Math.max(0, lowest)))) / g;
    // nothing under the feet: it can't balance on air
    if (this.state === "balance" && this.airborne > 0.15) this.enter(toGround > 0.5 ? "air" : "fall");

    // an impact: the body's fall stopped hard in one step (over ~3 m/s at once)
    const jolt = vcom.y - this.lastVy;
    this.lastVy = vcom.y;
    if ((this.state === "fall" || this.state === "air") && jolt > 3) { this.hard = true; this.impact = -this.lastFallV; this.enter("ground"); }
    this.lastFallV = vcom.y;

    switch (this.state) {
      case "balance": this.balance(dt, com, vcom, pelvis, chest, tilt, k); break;
      case "fall": {
        // which way it's going over: where the chest is heading, against the way it faces
        const fwd = this.forward(new THREE.Vector3());
        const hv = Math.hypot(vcom.x, vcom.z);
        const lean = D.set(chest.x - pelvis.x, 0, chest.z - pelvis.z);
        const back = hv > 0.4 ? (vcom.x * fwd.x + vcom.z * fwd.z) / hv < -0.35 : lean.dot(fwd) < -0.05 * k;
        if (back !== this.fallBack && this.stateTime < 0.35) { this.fallBack = back; this.tone(); }
        if (this.airborne > 0.25 && toGround > 0.6) this.enter("air");
        // down: chest and hips low, or caught on the hands (a push-up held is no way to land) and
        // the body has stopped going anywhere (a third of a second slow, on the floor)
        else {
          this.settled = lowest < 0.06 * k && vcom.length() < 0.7 && this.stateTime > 0.35 ? this.settled + dt : 0;
          if ((chest.y - this.groundY < 0.38 * k && pelvis.y - this.groundY < 0.45 * k) || this.settled > 0.3 || this.stateTime > 2.5) this.enter("ground");
        }
        break;
      }
      case "air":
        // brace just before landing (a moment before: time to get the arms out, no more)
        if (toGround < 0.18 || this.airborne === 0) this.enter("fall");
        break;
      case "ground":
        // the floor went from under it (slid off a roof, the edge of a wall): falling again
        if (this.airborne > 0.25 && toGround > 0.3) { this.enter(toGround > 0.6 ? "air" : "fall"); break; }
        this.tone();
        // face down (or on its side) and settled: roll over onto the back (a push from the arm
        // underneath, really), and once rolling, keep on until it's clearly on its back
        if (this.stateTime > 1 && this.rolling < 2.5 && !this.getsUpFaceDown) {
          const up = this.ragdoll.upness;
          if (this.rolling > 0 ? up < 0.5 : up < 0.2 && this.ragdoll.still > 0.3) this.rollOver(dt);
        }
        break;
      default: break;
    }
    if (this.state === "limp") return;
    // in the air: keep feet-first (see rightUp)
    if (this.state === "air" || (this.state === "fall" && this.airborne > 0)) this.rightUp(pelvis, chest);
    this.target(dt, vcom, chest, pelvis);
  }

  /** On its feet: hold up, keep over the feet, step when that's not enough. */
  private balance(dt: number, com: THREE.Vector3, vcom: THREE.Vector3, pelvis: THREE.Vector3, chest: THREE.Vector3, tilt: number, k: number): void {
    const r = this.ragdoll, s = this.settings, M = r.mass, g = this.world.gravity;
    this.tone();
    // the feet: a planted foot that's been dragged away gets planted where it is (always on the floor)
    for (let i = 0; i < 2; i++) {
      const p = this.plants[i];
      if (!p) continue;
      this.ankle(i, A);
      if (Math.hypot(A.x - p.x, A.z - p.z) > 0.12 * k) this.plantAt(p, A);
    }
    const planted = this.plants.filter((p): p is THREE.Vector3 => !!p);
    const support = this.debug.support;
    if (planted.length) support.set(0, 0, 0), planted.forEach(p => support.add(p)), support.divideScalar(planted.length);
    else support.copy(pelvis);
    const floorY = planted.length ? this.floor(support) : this.groundY;
    support.y = floorY;
    // where the body is heading: the capture point (where a foot must go to stop it)
    const w = Math.sqrt(Math.max(0.3, this.hipH) / g);
    const capture = this.debug.capture.set(com.x + vcom.x * w, floorY, com.z + vcom.z * w);
    // how far it is outside the feet: from the line between them (both down) or the one that's down
    const near = new THREE.Vector3();
    if (planted.length === 2) new THREE.Line3(planted[0]!.clone().setY(0), planted[1]!.clone().setY(0)).closestPointToPoint(capture.clone().setY(0), true, near);
    else near.set(support.x, 0, support.z);
    const err = new THREE.Vector3(capture.x - near.x, 0, capture.z - near.z);
    const errLen = err.length();
    // a foot is a few centimetres long: inside this, the ankles can hold it without a step
    const slack = 0.05 * k;
    const maxStep = 0.5 * k;

    // has it lost it?
    this.debug.err = errLen;
    this.debug.tilt = THREE.MathUtils.radToDeg(tilt);
    const why = tilt > THREE.MathUtils.degToRad(s.giveUp) ? "leaned too far"
      : pelvis.y - floorY < 0.55 * this.hipH ? "legs gave way"
      : errLen > maxStep * 2.2 ? "going too fast to step"
      : this.steps >= s.steps && errLen > slack + 0.08 * k ? "out of steps"
      // (a person either finds their feet in a second or two, or goes down: no long wobbling)
      : this.stateTime > 1.8 && this.calm < 0.15 && errLen > slack + 0.04 * k ? "couldn't steady itself"
      : s.balance <= 0 ? "no balance" : "";
    if (why) { this.debug.why = why; this.enter("fall"); return; }

    // the balance assist: a share of the weight held at the hips, the hips at standing height, the
    // torso over the hips, and the centre of mass drawn over the feet (fading while stunned)
    const hold = s.balance * (planted.length ? 1 : 0.4);
    const steady = s.balance * (0.15 + 0.85 * this.steady);
    const vp = this.world.velocity(this.torso[0]!.body, A.set(0, 0, 0));
    const lift = THREE.MathUtils.clamp(M * (g * 0.55 + 30 * (floorY + this.hipH - pelvis.y) - 6 * vp.y) * hold, 0, M * g * 1.3);
    this.world.force(this.torso[0]!.body, { x: 0, y: lift, z: 0 });
    // with feet down, that's the legs pushing: the hips up, and the planted feet down as hard (so the
    // floor carries the whole weight, and the feet grip with all of it instead of skating)
    const footForce = (f: { x: number; y: number; z: number }) => {
      for (let i = 0; i < 2; i++) {
        if (!this.plants[i]) continue;
        this.world.force(r.part(`foot_${SIDES[i]}`)!.body, { x: -f.x / planted.length, y: -f.y / planted.length, z: -f.z / planted.length });
      }
    };
    footForce({ x: 0, y: lift, z: 0 });
    // upper body over the hips (an equal and opposite pair: it doesn't move the body as a whole)
    const upper = this.torso[1]!.mass + this.torso[2]!.mass + this.torso[3]!.mass;
    const vc = this.world.velocity(this.torso[2]!.body, C.set(0, 0, 0));
    const fx = upper * (40 * (pelvis.x - chest.x) - 10 * (vc.x - vp.x)) * steady;
    const fz = upper * (40 * (pelvis.z - chest.z) - 10 * (vc.z - vp.z)) * steady;
    this.world.force(this.torso[2]!.body, { x: fx, y: 0, z: fz });
    this.world.force(this.torso[0]!.body, { x: -fx, y: 0, z: -fz });
    // the centre of mass over the feet: as much as ankles and hips could manage (about a third of
    // the weight, sideways), so a hard push still needs a step
    let hx = M * (9 * (support.x - com.x) - 5 * vcom.x) * steady;
    let hz = M * (9 * (support.z - com.z) - 5 * vcom.z) * steady;
    const cap = 0.35 * M * g * steady;
    const hl = Math.hypot(hx, hz);
    if (hl > cap) { hx *= cap / hl; hz *= cap / hl; }
    // (the hips and ankles do it: the feet push back against the floor, which holds them by friction)
    if (planted.length) { this.world.force(this.torso[0]!.body, { x: hx, y: 0, z: hz }); footForce({ x: hx, y: 0, z: hz }); }

    // stepping
    const sw = this.swing;
    // standing on both feet it takes more to make it step: moving, or well off its feet (nearly
    // still, the ankles and hips take up a small lean without one, so it doesn't shuffle)
    const hspeed = Math.hypot(vcom.x, vcom.z);
    const needStep = planted.length < 2 || (errLen > 1.7 * slack && (hspeed > 0.25 || errLen > 3 * slack));
    if (!sw && this.cooldown <= 0 && needStep) {
      // which foot: one that's up, else the one further from where it needs to be (without crossing)
      let side = this.plants[0] ? (this.plants[1] ? -1 : 1) : 0;
      const left = this.leftOf(new THREE.Vector3());
      if (side < 0) {
        const d0 = this.plants[0]!.distanceTo(capture), d1 = this.plants[1]!.distanceTo(capture);
        side = d0 > d1 ? 0 : 1;
      }
      const other = this.plants[1 - side];
      const to = capture.clone().addScaledVector(err.lengthSq() > 1e-6 ? err.clone().normalize() : err, 0.04 * k);
      if (other) {
        // keep the feet apart, each on its own side
        const sign = side === 0 ? 1 : -1;
        const lat = (to.x - other.x) * left.x + (to.z - other.z) * left.z;
        if (lat * sign < 0.13 * k) to.addScaledVector(left, sign * 0.13 * k - lat);
      }
      // a leg only reaches so far from the hips
      const fromHip = new THREE.Vector3(to.x - pelvis.x, 0, to.z - pelvis.z);
      if (fromHip.length() > maxStep) fromHip.setLength(maxStep), to.set(pelvis.x + fromHip.x, to.y, pelvis.z + fromHip.z);
      to.y = this.floor(to) + this.ankleH;
      const from = this.ankle(side, new THREE.Vector3());
      const dist = Math.hypot(to.x - from.x, to.z - from.z);
      if (dist > 0.05 * k || !this.plants[side]) {
        this.swing = { side, from, to, t: 0, dur: THREE.MathUtils.clamp(0.2 + 0.25 * dist / k, 0.2, 0.38) };
        this.plants[side] = null;
        this.steps++;
      }
    }
    if (this.swing) {
      const st = this.swing;
      st.t += dt;
      // keep aiming the step at where it's needed, for its first half
      if (st.t < st.dur * 0.5 && !st.tidy) {
        const to = capture.clone().addScaledVector(err.lengthSq() > 1e-6 ? err.clone().normalize() : err, 0.04 * k);
        const fromHip = new THREE.Vector3(to.x - pelvis.x, 0, to.z - pelvis.z);
        if (fromHip.length() > maxStep) fromHip.setLength(maxStep), to.set(pelvis.x + fromHip.x, 0, pelvis.z + fromHip.z);
        const other = this.plants[1 - st.side];
        if (other) {
          const left = this.leftOf(new THREE.Vector3()), sign = st.side === 0 ? 1 : -1;
          const lat = (to.x - other.x) * left.x + (to.z - other.z) * left.z;
          if (lat * sign < 0.13 * k) to.addScaledVector(left, sign * 0.13 * k - lat);
        }
        st.to.set(to.x, this.floor(to) + this.ankleH, to.z);
      }
      const u = Math.min(1, st.t / st.dur);
      const e = u * u * (3 - 2 * u);
      const want = A.lerpVectors(st.from, st.to, e);
      want.y += Math.sin(Math.PI * u) * 0.09 * k;
      this.debug.target = st.to;
      // help the foot along (the leg's muscles do most of it)
      const foot = r.part(`foot_${SIDES[st.side]}`)!;
      const at = this.ankle(st.side, C);
      const v = this.world.velocity(foot.body, D.set(0, 0, 0));
      const fm = (foot.mass + r.part(`calf_${SIDES[st.side]}`)!.mass) * s.balance;
      // the leg swings the foot by pushing against the hips: the hips get the opposite push, so a
      // step moves the foot, not the whole body (holding the foot's weight up is the other leg's job)
      const f = { x: fm * (220 * (want.x - at.x) - 18 * v.x), y: fm * (220 * (want.y - at.y) - 18 * v.y), z: fm * (220 * (want.z - at.z) - 18 * v.z) };
      this.world.force(foot.body, { x: f.x, y: f.y + fm * g, z: f.z });
      this.world.force(this.torso[0]!.body, { x: -f.x, y: -f.y, z: -f.z });
      if (u >= 1) {
        this.plants[st.side] = this.plantAt(new THREE.Vector3(), this.ankle(st.side, A));
        this.swing = null;
        this.cooldown = 0.06;
        this.debug.target = null;
      }
    }

    // steadied in a split stance (one foot well ahead after catching itself): bring the back foot up
    // beside the other, the way a person squares up again (not counted as a catching step)
    if (!this.swing && this.cooldown <= 0 && planted.length === 2 && this.calm > 0.3 && hspeed < 0.2) {
      const left = this.leftOf(new THREE.Vector3());
      const gap = new THREE.Vector3().subVectors(planted[0]!, planted[1]!).setY(0);
      const lat = gap.dot(left);
      const along = gap.addScaledVector(left, -lat).length();
      if (along > 0.14 * k) {
        // the foot further from the weight moves
        const d0 = Math.hypot(planted[0]!.x - com.x, planted[0]!.z - com.z), d1 = Math.hypot(planted[1]!.x - com.x, planted[1]!.z - com.z);
        const side = d0 > d1 ? 0 : 1;
        const other = this.plants[1 - side]!;
        const to = other.clone().addScaledVector(left, (side === 0 ? 1 : -1) * 0.18 * k);
        to.y = this.floor(to) + this.ankleH;
        this.swing = { side, from: this.ankle(side, new THREE.Vector3()), to, t: 0, dur: 0.38, tidy: true };
        this.plants[side] = null;
        this.calm = 0;
      }
    }
    this.pinFeet(dt, planted.length);
    // settled: standing still over the feet
    const still = !this.swing && planted.length === 2 && hspeed < 0.3 && errLen < 2.5 * slack && tilt < 0.18 && this.steady > 0.85;
    this.calm = still ? this.calm + dt : 0;
    // steady again: the steps it had to take are forgotten
    if (still) this.steps = Math.max(0, this.steps - dt * 2);
  }

  // ---- following the animation -------------------------------------------------------------

  /**
   * Read where the animation has put the bones (call each frame once the pose is final, before
   * `overlay`). `dt` is the frame's time, for how fast each bone is going.
   */
  track(dt: number): void {
    this.overlayIn = Math.min(1, this.overlayIn + dt / 0.6);
    if (this.state !== "animated") return;
    const r = this.ragdoll, P = new THREE.Vector3(), R = new THREE.Quaternion(), inv = new THREE.Quaternion();
    r.parts[0]!.bone.updateWorldMatrix(true, true);
    let jump = false;
    r.parts.forEach((p, i) => {
      const f = this.follows[i]!;
      p.bone.getWorldPosition(P);
      p.bone.getWorldQuaternion(R);
      // the part sits on its bone the way it was built: undo the bone's place within the part
      const q = R.multiply(inv.copy(p.boneQ).invert());
      const at = P.sub(D.copy(p.boneP).applyQuaternion(q));
      if (this.tracked && !this.fresh && dt > 1e-4) {
        if (at.distanceTo(f.goalP) > 1) jump = true;
        f.goalV.subVectors(at, f.goalP).divideScalar(dt);
        // turning speed: the change of rotation as an axis times an angle, per second
        Q.copy(q).multiply(inv.copy(f.goalQ).invert());
        if (Q.w < 0) Q.set(-Q.x, -Q.y, -Q.z, -Q.w);
        const ang = 2 * Math.acos(Math.min(1, Q.w)), sn = Math.sqrt(Math.max(0, 1 - Q.w * Q.w));
        if (sn > 1e-6) f.goalW.set(Q.x / sn, Q.y / sn, Q.z / sn).multiplyScalar(ang / dt);
        else f.goalW.set(0, 0, 0);
      }
      else f.goalV.set(0, 0, 0), f.goalW.set(0, 0, 0);
      f.goalP.copy(at);
      f.goalQ.copy(q);
    });
    this.fresh = false;
    this.since = 0;
    if (!this.tracked || jump || this.snapNext) this.snap();
    this.tracked = true;
  }

  /** Put every part where the animation has it, at its speed (a teleport, a fresh start). */
  snap(): void {
    const r = this.ragdoll;
    this.snapNext = false;
    r.parts.forEach((p, i) => {
      const f = this.follows[i]!;
      if (!this.tracked) f.goalV.set(0, 0, 0), f.goalW.set(0, 0, 0);
      this.world.teleport(p.body, f.goalP, f.goalQ);
      this.world.setVelocity(p.body, f.goalV, f.goalW);
      f.s = 1;
      f.given = false;
    });
    r.freshStart();
  }

  /**
   * The next `track` puts the body straight where the animation is (after the character jumped
   * somewhere), at rest: the jump itself isn't a speed (half a metre in a frame, out of a car, was
   * flung on into the car's side, and taken for a blow).
   */
  resync(): void {
    this.snapNext = true;
    this.fresh = true;
  }

  /**
   * Back to following the animation (after it was physics). The parts start loose and firm up over
   * `flinch` seconds, so the drawn body eases from where the physics left it; knocks don't count for
   * `grace` seconds (a get-up starts lying on the floor).
   */
  follow(grace = 0.5): void {
    this.enter("animated");
    this.grace = grace;
    for (const f of this.follows) { f.s = 0.25; f.given = false; }
    this.fresh = true;
    // the character's own recovery blend shows the way back from where the body lay; the knock
    // overlay comes in after it, or the two would show the same thing twice (and jump)
    this.overlayIn = 0;
  }

  /** 0 … 1: how much of the knock overlay to draw (fades in after the body is handed back) */
  private overlayIn = 1;

  /** The reflexes take over from the animation: on its feet (balance), or falling, from right where it is. */
  takeOver(state: Exclude<Reflex, "animated">, stun = 0): void {
    if (this.state !== "animated") { if (stun) this.steady = Math.max(0, this.steady - stun); return; }
    this.undoOverlay();
    this.age = 0;
    this.steady = Math.max(0, 1 - stun);
    this.steps = 0;
    this.swing = null;
    this.cooldown = 0;
    this.hard = false;
    this.rolling = 0;
    this.calm = 0;
    this.debug.why = "";
    this.ragdoll.com(A, B);
    this.lastVy = B.y;
    this.enter(state);
    if (state === "balance") {
      // feet on the floor stay planted where they are
      const k = this.H / 1.75;
      for (let i = 0; i < 2; i++) {
        this.ankle(i, A);
        this.plants[i] = A.y - this.floor(A) < this.ankleH + 0.07 * k ? this.plantAt(new THREE.Vector3(), A) : null;
      }
    }
  }

  /** One step following the animation: see what knocked each part, then steer it to its bone. */
  private followStep(dt: number): void {
    const r = this.ragdoll, s = this.settings, g = this.world.gravity;
    this.since += dt;
    this.grace = Math.max(0, this.grace - dt);
    this.knock.age += dt;
    // (just handed back: the goals are still the pose from before the knock, until the next `track`)
    if (!this.tracked || this.fresh) return;
    const n = r.parts.length;
    const v = new THREE.Vector3(), w = new THREE.Vector3(), P = new THREE.Vector3(), R = new THREE.Quaternion();

    // what the world did to each part since last step: its velocity now, against what it was given
    // (and gravity). A part something touched and that changed speed by more than a little was
    // knocked (without a touch it's only its own joints pulling: the knees and elbows are hinges, and
    // an animation bends them a little off their axis)
    const push = new THREE.Vector3();
    const hit: number[] = [];
    let hitMass = 0;
    for (let i = 0; i < n; i++) {
      const p = r.parts[i]!, f = this.follows[i]!;
      f.dev = 0;
      if (!f.given) continue;
      this.world.velocity(p.body, v);
      D.set(v.x - f.setV.x, v.y - (f.setV.y - g * dt), v.z - f.setV.z);
      // the whole body's change of momentum: the joints' pulls between parts cancel out in it, so
      // it's what came from outside
      push.addScaledVector(D, p.mass);
      if (this.world.touched(p.body)) { hit.push(i); hitMass += p.mass; }
    }
    const drop = new Array<number>(n).fill(0);
    if (hit.length && this.grace <= 0) {
      // the parts something touched took the push: as a change of their speed (it spreads through
      // the joints at once, so their own velocities show only part of it)
      const dvPart = push.length() / hitMass;
      const ex = dvPart - 0.6;
      let worst = hit[0]!;
      for (const i of hit) {
        const p = r.parts[i]!;
        this.follows[i]!.dev = dvPart;
        if (p.mass > r.parts[worst]!.mass) worst = i;
        if (ex <= 0) continue;
        // it gives by as much as it was knocked (about 1.5 m/s and it goes with it altogether)
        drop[i] = Math.max(drop[i]!, Math.min(1, 0.2 + ex / 1.5));
        // the parts joined to it give a little too
        const near = Math.min(0.6, 0.1 + ex / 3);
        const par = p.def.parent ? r.parts.findIndex(q => q.def.name === p.def.parent) : -1;
        if (par >= 0) drop[par] = Math.max(drop[par]!, near);
        r.parts.forEach((q, j) => { if (q.def.parent === p.def.name) drop[j] = Math.max(drop[j]!, near); });
      }
      const dv = push.length() / r.mass;
      if (ex > 0 && (dv > this.knock.dv || this.knock.age > 1)) { this.knock.part = r.parts[worst]!.def.name; this.knock.dv = dv; this.knock.age = 0; }
      // a big knock: the reflexes take over (stunned by as much as the knock is past what it shrugs off)
      if (dv > s.shrug) {
        this.takeOver("balance", THREE.MathUtils.clamp(0.25 + (dv - s.shrug) * 0.8, 0, 1));
        return;
      }
    }

    // steer every part to where its bone will be now (the animation's last place, carried on at its
    // speed), as hard as it's following
    for (let i = 0; i < n; i++) {
      const p = r.parts[i]!, f = this.follows[i]!;
      f.s = Math.max(0, f.s - drop[i]!);
      f.s = Math.min(1, f.s + dt / Math.max(0.05, s.flinch));
      // the hips stay with the body (they carry everything)
      if (p.def.name === "pelvis") f.s = Math.max(f.s, 0.6);
      this.world.read(p.body, P, R);
      this.world.velocity(p.body, v);
      this.world.spin(p.body, w);
      const goal = A.copy(f.goalP).addScaledVector(f.goalV, this.since);
      const err = goal.sub(P);
      // the error closes over a couple of steps
      const vT = B.copy(f.goalV).addScaledVector(err, 1 / (2 * dt));
      if (vT.length() > 25) vT.setLength(25);
      const gain = f.s * f.s;
      v.lerp(vT, gain);
      // turning: the rotation still to go, as an axis times an angle
      Q.copy(f.goalQ).multiply(R.invert());
      if (Q.w < 0) Q.set(-Q.x, -Q.y, -Q.z, -Q.w);
      const ang = 2 * Math.acos(Math.min(1, Q.w)), sn = Math.sqrt(Math.max(0, 1 - Q.w * Q.w));
      const wT = C.copy(f.goalW);
      if (sn > 1e-6) wT.add(D.set(Q.x / sn, Q.y / sn, Q.z / sn).multiplyScalar(ang / (2 * dt)));
      if (wT.length() > 40) wT.setLength(40);
      w.lerp(wT, gain);
      this.world.setVelocity(p.body, v, w);
      f.setV.copy(v);
      f.given = true;
    }
    // the muscles hold the animation's pose too, so a part knocked loose is pulled back by its joints
    const goals = new Map<string, THREE.Quaternion>();
    r.parts.forEach((p, i) => goals.set(p.bone.name, this.follows[i]!.goalQ.clone().multiply(p.boneQ)));
    this.tone();
    r.drive(name => goals.get(name));
  }

  /** how well each part is following (1 … 0), by part name, for the debug view */
  following(name: string): number {
    const i = this.ragdoll.parts.findIndex(p => p.def.name === name);
    return i >= 0 ? this.follows[i]!.s : 1;
  }

  /**
   * Draw the knocks: each bone turned from where the animation has it toward where its part really
   * is, by how far that part has been knocked off course. Call after `track`; `undoOverlay` puts the
   * animation's pose back (before the next animation update).
   */
  overlay(alpha?: number): void {
    if (this.state !== "animated" || !this.tracked) return;
    const r = this.ragdoll;
    if (this.follows.every(f => f.s > 0.995)) return;
    const P = new THREE.Vector3(), R = new THREE.Quaternion(), anim: THREE.Quaternion[] = [];
    const pelvis = r.parts[0]!;
    const animP = pelvis.bone.getWorldPosition(new THREE.Vector3());
    r.parts.forEach((p, i) => {
      anim.push(p.bone.getWorldQuaternion(new THREE.Quaternion()));
      this.follows[i]!.saveQ.copy(p.bone.quaternion);
      this.follows[i]!.saveP.copy(p.bone.position);
    });
    this.overlaid = true;
    // parents first (the parts are in that order)
    r.parts.forEach((p, i) => {
      const f = this.follows[i]!;
      r.drawnBoneAt(p, P, R, alpha);
      const ease = this.overlayIn * this.overlayIn * (3 - 2 * this.overlayIn);
      const k = (1 - f.s) * ease;
      const want = anim[i]!.slerp(R, k);
      const parent = p.bone.parent;
      if (!parent) return;
      parent.updateWorldMatrix(true, false);
      p.bone.quaternion.copy(parent.getWorldQuaternion(Q).invert().multiply(want));
      if (i === 0 && k > 0) p.bone.position.copy(parent.worldToLocal(animP.clone().lerp(P, k)));
      p.bone.updateMatrixWorld(true);
    });
  }

  /** Put back the animation's pose that `overlay` changed. */
  undoOverlay(): void {
    if (!this.overlaid) return;
    this.overlaid = false;
    this.ragdoll.parts.forEach((p, i) => {
      p.bone.quaternion.copy(this.follows[i]!.saveQ);
      p.bone.position.copy(this.follows[i]!.saveP);
    });
  }

  /** Turn the body about its length, so its front comes up. */
  private rollOver(dt: number): void {
    const r = this.ragdoll;
    this.rolling += dt;
    const head = r.where("head", new THREE.Vector3()), pelvis = r.where("pelvis", new THREE.Vector3());
    const along = head.sub(pelvis).normalize();
    // the left side up means rolling that way (the front swings through the left)
    r.where("thigh_l", A);
    r.where("thigh_r", B);
    const way = A.y >= B.y ? 1 : -1;
    const k = (r.mass / 75) * 260 * way;
    this.world.torque(r.part("chest")!.body, { x: along.x * k * 0.6, y: along.y * k * 0.6, z: along.z * k * 0.6 });
    this.world.torque(r.part("pelvis")!.body, { x: along.x * k * 0.4, y: along.y * k * 0.4, z: along.z * k * 0.4 });
  }

  /** Pin planted feet that are on the floor; let go of feet that step, or slip (pulled past friction). */
  private pinFeet(dt: number, planted: number): void {
    const r = this.ragdoll, k = this.H / 1.75;
    for (let i = 0; i < 2; i++) {
      const foot = r.part(`foot_${SIDES[i]}`)!;
      let pin = this.pins[i];
      if (pin) {
        // more than friction (mu 0.9 on its share of the weight) could hold: it slips
        const load = this.world.pinLoad(pin, dt);
        if (!this.plants[i] || load.side > 0.9 * r.mass * this.world.gravity / Math.max(1, planted)) {
          this.world.removeConstraint(pin);
          pin = this.pins[i] = null;
          if (this.plants[i]) this.plantAt(this.plants[i]!, this.ankle(i, A));
        }
      }
      if (!pin && this.plants[i]) {
        this.ankle(i, A);
        if (A.y - this.floor(A) < this.ankleH + 0.03 * k) { this.world.read(foot.body, B); this.pins[i] = this.world.pin(foot.body, B); }
      }
    }
  }

  private unpin(): void {
    for (let i = 0; i < 2; i++) { const p = this.pins[i]; if (p) this.world.removeConstraint(p); this.pins[i] = null; }
  }

  /** A foot planted where `at` is, on the floor: its ankle at standing height above it. */
  private plantAt(out: THREE.Vector3, at: THREE.Vector3): THREE.Vector3 {
    out.copy(at);
    out.y = this.floor(at) + this.ankleH;
    return out;
  }

  /** the body's left, flat, from the pelvis */
  private leftOf(out: THREE.Vector3): THREE.Vector3 {
    this.ragdoll.where("thigh_l", out);
    this.ragdoll.where("thigh_r", A);
    out.sub(A).setY(0);
    return out.lengthSq() > 1e-6 ? out.normalize() : out.set(1, 0, 0);
  }

  /** which way the chest faces, flat */
  forward(out: THREE.Vector3): THREE.Vector3 {
    const chest = this.ragdoll.part("chest")!;
    out.copy(chest.fwd).applyQuaternion(this.ragdoll.rotation("chest", Q)).setY(0);
    return out.lengthSq() > 1e-6 ? out.normalize() : out.set(0, 0, 1);
  }

  private readonly clipsOf: ((name: string) => THREE.AnimationClip | undefined) | null;
  private readonly clipPoses = new Map<string, { tracks: { bone: THREE.Object3D; times: ArrayLike<number>; values: ArrayLike<number> }[]; len: number } | null>();
  /** the flail or reach chosen on going into the state (kept while in it) */
  private stateClip: string | null = null;
  private stateClipFor: Reflex | null = null;

  /** Pose the rig as one of the sample's ragdoll clips has it at `t` (false: not loaded). */
  private poseClip(name: string, t: number, loop: boolean): boolean {
    let cp = this.clipPoses.get(name);
    if (cp === undefined) {
      const clip = this.clipsOf?.(name);
      if (!clip) return false;
      cp = { tracks: [], len: clip.duration };
      for (const tr of clip.tracks) {
        const dot = tr.name.lastIndexOf(".");
        if (tr.name.slice(dot + 1) !== "quaternion") continue;
        const bone = this.rigBones.get(tr.name.slice(0, dot));
        if (bone) cp.tracks.push({ bone, times: tr.times, values: tr.values });
      }
      this.clipPoses.set(name, cp);
    }
    if (!cp || cp.len <= 0) return false;
    for (const [b, q] of this.restQ) b.quaternion.copy(q);
    const tt = loop ? t % cp.len : Math.min(t, cp.len - 1e-3);
    for (const tr of cp.tracks) sample(tr.times, tr.values, tt, tr.bone.quaternion);
    return true;
  }

  /**
   * Falling, flailing or lying: the sample's clip for it, picked on going into the state (which flail
   * by how the body is turned, which reach by which way it's going over), on the rig. False: none.
   */
  private poseFromSample(vcom: THREE.Vector3, chest: THREE.Vector3, pelvis: THREE.Vector3): boolean {
    const s = this.state;
    if (s !== "air" && s !== "fall" && s !== "ground") return false;
    if (this.stateClipFor !== s) {
      this.stateClipFor = s;
      if (s === "air") {
        // feet first (upright), head first (diving), or flat
        const up = (chest.y - pelvis.y) / Math.max(0.1, chest.distanceTo(pelvis));
        this.stateClip = up > 0.5 ? FLAIL.feetFirst : up < -0.3 ? FLAIL.headFirst : FLAIL.flat;
      } else if (s === "fall") {
        // which way it's going over, against the way it faces
        const dir = new THREE.Vector3(vcom.x, 0, vcom.z);
        if (dir.lengthSq() < 0.25) dir.set(chest.x - pelvis.x, 0, chest.z - pelvis.z);
        const fwd = this.forward(new THREE.Vector3()), left = this.leftOf(new THREE.Vector3());
        const f = dir.dot(fwd), l = dir.dot(left);
        this.stateClip = this.fallBack ? REACH.back
          : dir.lengthSq() < 0.04 ? REACH.down
          : Math.abs(f) >= Math.abs(l) ? (f >= 0 ? REACH.forward : REACH.back)
          : l > 0 ? REACH.left : REACH.right;
      } else this.stateClip = LYING;
    }
    if (!this.stateClip) return false;
    const t = s === "air" ? this.stateTime : s === "fall" ? Math.min(REACH_TIME * 1.5, this.stateTime * 1.6) : 0;
    return this.poseClip(this.stateClip, t, s === "air");
  }

  /** The stance clip's pose on the rig (all other bones at rest). */
  private posePresent(t: number): void {
    for (const [b, q] of this.restQ) b.quaternion.copy(q);
    if (this.clipLength > 0) {
      const tt = t % this.clipLength;
      for (const tr of this.tracks) sample(tr.times, tr.values, tt, tr.bone.quaternion);
    }
  }

  /**
   * Move the rig so its pelvis sits where the body's pelvis is: turned as the body's pelvis is, or
   * (`upright`) standing upright facing the way the body faces, so the legs' muscles push the hips
   * back upright (as standing balance does) rather than holding them at whatever angle they're at.
   */
  private place(upright = false): void {
    const pel = this.ragdoll.part("pelvis")!;
    const P = new THREE.Vector3(), R = new THREE.Quaternion();
    this.ragdoll.boneAt(pel, P, R);
    const rp = this.rb("pelvis");
    this.rig.position.set(0, 0, 0);
    this.rig.quaternion.identity();
    this.rig.updateMatrixWorld(true);
    if (upright) {
      // facing: the pelvis's left, crossed with up
      const left = this.leftOf(new THREE.Vector3());
      const fwd = A.crossVectors(left, UP);
      this.rig.quaternion.setFromAxisAngle(UP, Math.atan2(fwd.x, fwd.z));
    } else {
      rp.getWorldQuaternion(Q);
      this.rig.quaternion.copy(R).multiply(Q.invert());
    }
    this.rig.updateMatrixWorld(true);
    rp.getWorldPosition(A);
    this.rig.position.copy(P).sub(A);
    this.rig.updateMatrixWorld(true);
  }

  /** Pose the rig for what it's doing, and aim the muscles at it. */
  private target(dt: number, vcom: THREE.Vector3, chest: THREE.Vector3, pelvis: THREE.Vector3): void {
    // falling, flailing or lying: the sample's own clip for it; otherwise the stance
    const sampled = this.poseFromSample(vcom, chest, pelvis);
    if (!sampled) this.posePresent(this.age);
    this.place(this.state === "balance");
    const k = this.H / 1.75;
    const left = this.leftOf(new THREE.Vector3());
    this.debug.hands.length = 0;
    if (this.state === "balance") {
      // legs: planted feet stay put, a stepping foot follows its arc
      for (let i = 0; i < 2; i++) {
        const st = this.swing && this.swing.side === i ? this.swing : null;
        let want: THREE.Vector3 | null = this.plants[i];
        if (st) {
          const u = Math.min(1, st.t / st.dur), e = u * u * (3 - 2 * u);
          want = A.lerpVectors(st.from, st.to, e);
          want.y += Math.sin(Math.PI * u) * 0.09 * k;
        }
        if (!want) continue;
        // the sole stays as it was in the stance (flat), whatever the leg does above it
        const leg = this.legs[i]!;
        const flatQ = leg.foot.getWorldQuaternion(new THREE.Quaternion());
        solveTwoBone(leg, want, left);
        leg.foot.parent!.getWorldQuaternion(Q);
        leg.foot.quaternion.copy(Q.invert().multiply(flatQ));
        leg.foot.updateMatrixWorld(true);
      }
    } else if (this.state === "fall") {
      // arms out to break the fall: hands towards the floor where the body's going
      const dir = new THREE.Vector3(vcom.x, 0, vcom.z);
      if (dir.lengthSq() < 0.25) dir.set(chest.x - pelvis.x, 0, chest.z - pelvis.z);
      if (dir.lengthSq() < 1e-6) this.forward(dir);
      dir.normalize();
      const fwd = this.forward(new THREE.Vector3());
      if (this.fallBack) {
        // sitting down into it: back rounded, chin on the chest, hips and knees bent (the seat lands
        // first, then the back rolls down it), never arched back onto the head
        this.bend("spine_01", left, 0.3);
        this.bend("spine_03", left, 0.3);
        this.bend("neck_01", left, 0.55);
        const down = new THREE.Vector3().subVectors(pelvis, chest).normalize();
        for (let i = 0; i < 2; i++) {
          const leg = this.legs[i]!;
          const hip = leg.thigh.getWorldPosition(new THREE.Vector3());
          const legLen = hip.distanceTo(leg.calf.getWorldPosition(A)) + A.distanceTo(leg.foot.getWorldPosition(B));
          solveTwoBone(leg, hip.clone().addScaledVector(down, legLen * 0.62).addScaledVector(fwd, legLen * 0.32), left);
        }
      } else if (this.airborne > 0) {
        // dropping onto the feet: knees ready to give
        for (let i = 0; i < 2; i++) {
          const leg = this.legs[i]!;
          const hip = leg.thigh.getWorldPosition(new THREE.Vector3());
          const legLen = hip.distanceTo(leg.calf.getWorldPosition(A)) + A.distanceTo(leg.foot.getWorldPosition(B));
          solveTwoBone(leg, hip.clone().addScaledVector(UP, -legLen * 0.85).addScaledVector(fwd, legLen * 0.12), left);
        }
      }
      // (the sample's reach has the arms; without it, they're aimed at the floor ahead)
      for (let i = 0; i < 2 && !sampled; i++) {
        const arm = this.arms[i]!;
        const shoulder = arm.thigh.getWorldPosition(new THREE.Vector3());
        const len = shoulder.distanceTo(arm.calf.getWorldPosition(A)) + A.distanceTo(arm.foot.getWorldPosition(B));
        const side = i === 0 ? 1 : -1;
        // backwards, the hands go down and out to the sides behind (catching the fall beside the seat)
        const reach = this.fallBack
          ? new THREE.Vector3().copy(dir).multiplyScalar(0.45).add(C.set(0, -0.8, 0)).addScaledVector(left, side * 0.55).normalize()
          : new THREE.Vector3().copy(dir).multiplyScalar(0.75).add(C.set(0, -0.65, 0)).addScaledVector(left, side * 0.25).normalize();
        const hand = shoulder.clone().addScaledVector(reach, len * 0.95);
        hand.y = Math.max(hand.y, this.groundY + 0.04 * k);
        solveTwoBone(arm, hand, left.clone().multiplyScalar(-side));
        this.debug.hands.push(hand);
      }
    } else if (this.state === "air" && !sampled) {
      // flailing (without the sample's flails): arms wheel, legs pedal
      const fwd = this.forward(new THREE.Vector3());
      for (let i = 0; i < 2; i++) {
        const arm = this.arms[i]!;
        const shoulder = arm.thigh.getWorldPosition(new THREE.Vector3());
        const len = shoulder.distanceTo(arm.calf.getWorldPosition(A)) + A.distanceTo(arm.foot.getWorldPosition(B));
        const side = i === 0 ? 1 : -1;
        const ph = this.age * 7 + i * Math.PI;
        const hand = shoulder.clone()
          .addScaledVector(UP, Math.cos(ph) * len * 0.7)
          .addScaledVector(fwd, Math.sin(ph) * len * 0.6)
          .addScaledVector(left, side * len * 0.45);
        solveTwoBone(arm, hand, left.clone().multiplyScalar(-side));
        const leg = this.legs[i]!;
        const hip = leg.thigh.getWorldPosition(new THREE.Vector3());
        const legLen = hip.distanceTo(leg.calf.getWorldPosition(A)) + A.distanceTo(leg.foot.getWorldPosition(B));
        const lp = this.age * 6 + i * Math.PI;
        const foot = hip.clone().addScaledVector(UP, -legLen * (0.82 + 0.08 * Math.cos(lp))).addScaledVector(fwd, legLen * (0.1 + Math.sin(lp) * 0.22));
        solveTwoBone(leg, foot, left);
      }
    }
    // the muscles aim for the rig's pose
    const bones = this.rigBones;
    this.ragdoll.drive(name => bones.get(name)?.getWorldQuaternion(new THREE.Quaternion()));
    void dt;
  }

  /** Put the character's bones where the body is (call when drawing; `alpha`: how far the clock is between the last physics step and the next). */
  pose(alpha?: number): void {
    this.ragdoll.pose(alpha);
  }

  /** how high the hips are standing, m */
  get standHeight(): number {
    return this.hipH;
  }

  /** The floor under the hips: where to stand the character when it's handed back. */
  spot(out: THREE.Vector3, alpha = 1): THREE.Vector3 {
    this.ragdoll.drawnAt("pelvis", alpha, out);
    out.y = this.floor(out);
    return out;
  }

  /** the heading the chest faces, radians (0 = +z) */
  get heading(): number {
    const f = this.forward(new THREE.Vector3());
    return Math.atan2(f.x, f.z);
  }

  dispose(): void {
    this.unpin();
    this.ragdoll.dispose();
  }
}

/** A quaternion track's value at time t (between its keys, by slerp). */
function sample(times: ArrayLike<number>, values: ArrayLike<number>, t: number, out: THREE.Quaternion): void {
  const n = times.length;
  if (n === 0) return;
  let i = 0;
  while (i < n - 1 && times[i + 1]! <= t) i++;
  if (i >= n - 1 || t <= times[0]!) {
    const j = t <= times[0]! ? 0 : n - 1;
    out.set(values[j * 4]!, values[j * 4 + 1]!, values[j * 4 + 2]!, values[j * 4 + 3]!);
    return;
  }
  const u = (t - times[i]!) / Math.max(1e-6, times[i + 1]! - times[i]!);
  const a = [0, 0, 0, 0];
  THREE.Quaternion.slerpFlat(a, 0, values as number[], i * 4, values as number[], (i + 1) * 4, u);
  out.set(a[0]!, a[1]!, a[2]!, a[3]!);
}

import * as THREE from "three";
import type { Character } from "../../engine/character/Character";
import { gripAt, handsOf } from "../../engine/animation/Hands";
import { orientHand, reach } from "../../engine/animation/Seated";
import { sendFirst } from "../traffic/upload";

/**
 * Holding a cup of coffee or a glass of tea, and sipping it now and then, on top of whatever the
 * body is playing (sitting at a café table, standing talking): the right hand comes in to hold the
 * cup in front of the body, fingers round it; every so often it lifts it to the mouth, holds it
 * there a moment and lowers it again. Two-bone IK on the right arm (the elbow kept down and out),
 * blended in and out by weight so nothing snaps. Call `undo` before the animation updates and
 * `apply` after it; `cup` is where the cup is drawn this frame (see Cups).
 */

const A = new THREE.Vector3(), B = new THREE.Vector3(), F = new THREE.Vector3(), R = new THREE.Vector3(), T = new THREE.Vector3();
const P2 = new THREE.Vector3(), POLE = new THREE.Vector3(), FING = new THREE.Vector3(), PALM = new THREE.Vector3(), QS = new THREE.Quaternion();
const ARM = ["upperarm_r", "lowerarm_r", "hand_r"];
const FINGERS = ["index", "middle", "ring", "pinky", "thumb"].flatMap(f => [1, 2, 3].map(j => `${f}_0${j}_r`));

/** seconds of a sip: lifting, at the lips, lowering */
const UP = 0.9, HOLD = 1.4, DOWN = 0.8;

export class Sip {
  /** the cup's foot (world) and how far it's tipped towards the lips (radians), this frame */
  readonly cup = new THREE.Vector3();
  tilt = 0;
  /** the way the body faces (yaw), for the cup's tip */
  yaw = 0;
  /** how far in the hold is (0 … 1): the cup is drawn above a half */
  weight = 0;
  /** applied since the cups were last drawn (someone far off isn't: no cup) */
  live = false;
  private t = 0;
  private next: number;
  private readonly saved = new Map<THREE.Object3D, THREE.Quaternion>();
  private readonly bones: THREE.Object3D[];

  constructor(private readonly c: Character, private readonly rnd: () => number = Math.random) {
    this.bones = [...ARM, ...FINGERS].map(n => c.bone(n)).filter((b): b is THREE.Bone => !!b);
    this.next = 2 + rnd() * 6;
  }

  /** held out to somebody: handing it over, or having it filled */
  offer = false;
  /** how far down it's held out, to somebody sitting (0 … 1: on a cushion on the floor) */
  down = 0;
  private out = 0;
  /** the little cup rocked from side to side: that's enough, thank you. How much longer, s; and how far over it is just now, rad */
  private rocks = 0;
  roll = 0;
  /** none of it left, or not his yet: it stays where it is */
  still = false;
  /** a finjan or a glass of tea, not a paper cup: the hand's closer round it */
  small = false;
  shake(): void { this.rocks = 1.5; }
  get shaking(): boolean { return this.rocks > 0; }

  /** A sip straight away. */
  now(): void { if (this.t <= 0) this.next = 0; }

  get shown(): boolean {
    return this.weight > 0.5;
  }

  /** where the sip is: 0 the cup held … 1 at the lips */
  get lift(): number {
    const t = this.t;
    if (t <= 0) return 0;
    if (t < UP) return smooth(t / UP);
    if (t < UP + HOLD) return 1;
    if (t < UP + HOLD + DOWN) return 1 - smooth((t - UP - HOLD) / DOWN);
    return 0;
  }

  undo(): void {
    for (const [b, q] of this.saved) b.quaternion.copy(q);
    this.saved.clear();
  }

  /** The hand on the cup by `on` (1 holding, 0 let go: eased), `seated` or standing, after `dt`. */
  apply(dt: number, on: boolean, seated: boolean, yaw: number): void {
    this.weight += ((on ? 1 : 0) - this.weight) * Math.min(1, dt * 3);
    this.live = true;
    if (this.weight < 0.01 && !on) { this.weight = 0; this.t = 0; return; }
    const c = this.c, up = c.bone("upperarm_r"), lo = c.bone("lowerarm_r"), hand = c.bone("hand_r"), head = c.bone("Head"), hips = c.bone("spine_01");
    if (!up || !lo || !hand || !head || !hips) return;
    // the sip's clock: a sip, then a while before the next
    if (this.t > 0 || (on && !this.still && !this.offer && this.weight > 0.9 && (this.next -= dt) <= 0)) {
      this.t += dt;
      if (this.t > UP + HOLD + DOWN) { this.t = 0; this.next = 6 + this.rnd() * 14; }
    }
    for (const b of this.bones) this.saved.set(b, b.quaternion.clone());
    this.yaw = yaw;
    const s = c.scale;
    F.set(Math.sin(yaw), 0, Math.cos(yaw));
    // (the body's right: a model facing +z has its right hand on −x)
    R.set(-F.z, 0, F.x);
    // held: in front of the belly (on the lap, sitting); at the lips: just in front of the mouth
    hips.getWorldPosition(A);
    A.addScaledVector(F, (seated ? 0.3 : 0.24) * s).addScaledVector(R, 0.1 * s).y += (seated ? 0.12 : 0.2) * s;
    head.getWorldPosition(B);
    B.addScaledVector(F, 0.105 * s).addScaledVector(R, 0.069 * s).y -= 0.12 * s;
    const k = this.lift, to = this.offer ? 1 : 0;
    // (held out: an arm's length before them, not so high as the chest)
    this.out += Math.sign(to - this.out) * Math.min(Math.abs(to - this.out), dt / 0.55);
    if (this.out > 0) { hips.getWorldPosition(P2).addScaledVector(F, (0.5 + 0.06 * this.down) * s).addScaledVector(R, 0.1 * s).y += (0.17 - 0.42 * this.down) * s; A.lerp(P2, smooth(this.out)); }
    this.rocks = Math.max(0, this.rocks - dt);
    this.roll = Math.sin(this.rocks * 21) * 0.42 * Math.min(1, this.rocks * 3);
    if (this.rocks > 0) A.addScaledVector(R, Math.sin(this.rocks * 21) * 0.01 * s).y += 0.05 * s * smooth(Math.min(1, this.rocks * 2));
    T.copy(A).lerp(B, k);
    POLE.set(0, -1, 0).addScaledVector(R, 0.7).addScaledVector(F, -0.2);
    reach(up, lo, hand, T, POLE);
    // fingers round the cup (pointing across in front, palm to it), tipped up a little at the lips
    FING.copy(F).multiplyScalar(0.8).addScaledVector(R, -0.6).normalize();
    PALM.copy(R).negate().addScaledVector(F, 0.3);
    orientHand(hand, "r", FING.addScaledVector(THREE.Object3D.DEFAULT_UP, 0.25 * k), PALM);
    handsOf(c).pose(1, this.small ? "finjan" : "cup", 1);
    // and all of it by the weight
    const w = smooth(Math.min(1, this.weight));
    if (w < 0.999) for (const [b, q] of this.saved) b.quaternion.slerpQuaternions(q, QS.copy(b.quaternion), w);
    up.updateMatrixWorld(true);
    // the cup: in the palm
    hand.updateWorldMatrix(true, false);
    gripAt(hand, false, this.small ? "finjan" : "cup", s, this.cup).y -= 0.05 * s;
    this.tilt = 0.9 * k;
  }

  /** Let go at once (they've been knocked about, or gone). */
  reset(): void {
    this.undo();
    this.weight = this.out = this.rocks = this.roll = 0;
    this.still = this.offer = false;
    this.t = 0;
  }
}

const smooth = (x: number) => x * x * (3 - 2 * x);

/**
 * The cups people hold (see Sip): one instanced mesh of paper coffee cups and glasses of tea,
 * coloured per instance, placed each frame in whoever's hand has one.
 */
export class Cups {
  readonly mesh: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly one = new THREE.Vector3(1, 1, 1);
  /** (a finger glass: two thirds of a paper cup) */
  private readonly small = new THREE.Vector3(0.68, 0.72, 0.68);
  private readonly coffee = new THREE.Color("#f1ede4");
  private readonly tea = new THREE.Color("#a8461c");
  private readonly water = new THREE.Color("#d3e8f0");

  constructor(scene: THREE.Scene, max: number) {
    // (a cup 9 cm tall, its foot at the origin, wider at the rim)
    const g = new THREE.CylinderGeometry(0.036, 0.026, 0.09, 8, 1, false);
    g.translate(0, 0.045, 0);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0 });
    this.mesh = new THREE.InstancedMesh(g, mat, Math.max(1, max));
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.coffee);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.name = "cups";
    scene.add(this.mesh);
  }

  /** Draw a cup in each hand that has one (`who`: each person's sip and what's in the cup). */
  update(who: Iterable<{ sip?: Sip; cup?: string; away?: boolean }>): void {
    let n = 0;
    for (const w of who) {
      const s = w.sip;
      if (!s || !s.live || w.away || !s.shown || n >= this.mesh.instanceMatrix.count) { if (s) s.live = false; continue; }
      s.live = false;
      // tipped towards the lips about the body's right
      this.e.set(-s.tilt, s.yaw, 0, "YXZ");
      this.q.setFromEuler(this.e);
      this.m.compose(s.cup, this.q, w.cup === "tea" || w.cup === "water" ? this.small : this.one);
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n, w.cup === "tea" ? this.tea : w.cup === "water" ? this.water : this.coffee);
      n++;
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (!n) return;
    sendFirst(this.mesh.instanceMatrix, n);
    if (this.mesh.instanceColor) sendFirst(this.mesh.instanceColor, n);
  }
}

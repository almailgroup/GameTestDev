import * as THREE from "three";
import "./phone.css";
import type { Character } from "../character/Character";
import { solveTwoBone } from "../animation/FootIK";
import { quadMatrix } from "./homography";
import { PHONE, PHONE_LAYER, PhoneModel } from "./PhoneModel";
import { PhoneUI, SCREEN } from "./PhoneUI";
import { ScreenPainter } from "./ScreenPainter";
import { skyEnvironment } from "./sky";

/**
 * The phone: taken out of the right front pocket into the right hand and held up in front of the chest,
 * the head tipped down to it, and its screen woken,
 * the camera moves in to look at its screen, and the screen (`PhoneUI`, a page of HTML) is pinned onto
 * the 3D phone in perspective, so it stays on it while the camera moves and can be clicked. The
 * camera app's viewfinder is the view from the phone's own lens, drawn on the 3D screen behind the
 * page (which is see-through there).
 *
 * Each frame, in order: `pose` (after the character is posed), `shot` for the camera, then (after the
 * camera has moved) `pin` and `drawViewfinder` before the frame is drawn.
 */
/** seconds: the hand to the pocket, the phone out and up, the screen waking, and going off */
const REACH = 0.5, LIFT = 0.8, WAKE = 0.35, SLEEP = 0.16;
/** the part of `t` that's the reach */
const REACH_T = 0.38;
const ONE = new THREE.Vector3(1, 1, 1);
const ease = (u: number) => { const k = THREE.MathUtils.clamp(u, 0, 1); return k * k * (3 - 2 * k); };

// The hand bone's own axes (measured on the skeleton): fingers along +y, the palm faces -x, the
// thumb's side is +z. The fingers curl about +z... toward the palm.
const FINGER = new THREE.Vector3(0, 1, 0), PALM = new THREE.Vector3(-1, 0, 0);
const CURL_AXIS = new THREE.Vector3(0, 0, 1);
/** the bones the hold turns */
const GRIP_BONES = ["index", "middle", "ring", "pinky", "thumb"].flatMap(f => ["01", "02", "03"].map(j => `${f}_${j}_r`));
/** how a finger's curl is shared out along it, root to tip */
const CURL_SHARE = [1, 1, 0.85];

/** The `x` in [lo, hi] where `f` is least (a coarse search, then a finer one round the best). */
function best(f: (x: number) => number, lo: number, hi: number): number {
  let bx = lo, bv = Infinity;
  for (let i = 0; i <= 14; i++) {
    const x = lo + ((hi - lo) * i) / 14, v = f(x);
    if (v < bv) { bv = v; bx = x; }
  }
  const step = (hi - lo) / 14;
  for (let i = -4; i <= 4; i++) {
    const x = bx + (step * i) / 4, v = f(x);
    if (v < bv) { bv = v; bx = x; }
  }
  return bx;
}

/** The hand bone's world turn for fingers pointing `fingers` and the palm facing `palm` (both unit). */
function handTurn(fingers: THREE.Vector3, palm: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  const thumbW = new THREE.Vector3().crossVectors(fingers, palm);
  const thumbL = new THREE.Vector3().crossVectors(FINGER, PALM);
  const world = new THREE.Matrix4().makeBasis(fingers, palm, thumbW);
  const local = new THREE.Matrix4().makeBasis(FINGER, PALM, thumbL);
  return out.setFromRotationMatrix(world.multiply(local.transpose()));
}

/**
 * How the right hand holds it, in the phone's own frame (x across to the right, y up, z out of the
 * screen): the phone lies in the palm, the fingers across its back round the far edge, the thumb up
 * its near edge; the wrist below and behind its lower right.
 */
const GRIP = (() => {
  const fingers = new THREE.Vector3(-0.75, 0.66, 0).normalize();
  const palm = new THREE.Vector3(0, 0, 1);
  // (the knuckles about 3.4 cm in from the far edge along the fingers, so the fingers, 4.6 cm long
  // on this skeleton, only just come round it: they end at the edge, not over the screen)
  const at = new THREE.Vector3(0.015, -0.036, 0).addScaledVector(fingers, -0.055).add(new THREE.Vector3(0, 0, -0.0043 - 0.024));
  return new THREE.Matrix4().compose(at, handTurn(fingers, palm, new THREE.Quaternion()), ONE);
})();
const GRIP_INV = GRIP.clone().invert();

const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion();

export class Phone {
  readonly model = new PhoneModel();
  readonly ui = new PhoneUI();
  /** out (or coming out) */
  out = false;
  /** 0 … 1: how far along taking it out (to `REACH_T` the hand goes to the pocket, then it comes up) */
  private t = 0;
  /** 0 … 1: how far the screen's woken */
  private lit = 0;
  private readonly pinEl = document.createElement("div");
  /** the page painted onto the 3D screen */
  private readonly painter: ScreenPainter;
  private clock = 0;
  private envSet = false;
  private readonly rt: THREE.WebGLRenderTarget;
  private readonly lens = new THREE.PerspectiveCamera(68, 1, 0.03, 400);
  private readonly corners: THREE.Vector3[] = [];
  /** the phone's place and turn when held up (world), and its screen's normal */
  private readonly held = { p: new THREE.Vector3(), q: new THREE.Quaternion(), n: new THREE.Vector3() };
  /** where the camera looks at it from (just right of the eyes), and the way it comes in (over the right shoulder) */
  private readonly view = { pos: new THREE.Vector3(), via: new THREE.Vector3() };
  private tickT = 0;

  constructor(scene: THREE.Scene, private readonly stage: HTMLElement) {
    scene.add(this.model.group);
    this.pinEl.className = "phone-pin";
    this.pinEl.hidden = true;
    this.pinEl.append(this.ui.el);
    stage.append(this.pinEl);
    this.painter = new ScreenPainter(this.ui.el, SCREEN.w, SCREEN.h, 2);
    const aspect = this.model.screenSize.w / this.model.screenSize.h;
    this.rt = new THREE.WebGLRenderTarget(Math.round(900 * aspect), 900, { samples: 2 });
    this.rt.texture.colorSpace = THREE.SRGBColorSpace;
    this.lens.aspect = aspect;
    this.lens.layers.set(0);
    this.ui.onClose = () => this.putAway();
    this.ui.onShutter = () => this.capture();
    // the mouse on the screen: no controller highlight
    this.pinEl.addEventListener("pointerdown", e => {
      this.ui.highlight = false;
      this.pressing = { btn: (e.target as Element).closest("button"), x: e.clientX, y: e.clientY };
    });
    // the phone moves with the hand: a press that ends a little off the button it started on (or
    // with the button moved a little from under it) still counts, as a finger's would
    this.pinEl.addEventListener("pointerup", e => {
      const p = this.pressing;
      this.pressing = null;
      if (!p?.btn || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 14) return;
      const now = (e.target as Element).closest("button");
      if (now !== p.btn && p.btn.isConnected) p.btn.click();
    });
  }
  private pressing: { btn: HTMLButtonElement | null; x: number; y: number } | null = null;

  /** Bring it out, or put it away. */
  toggle(): void {
    if (this.out) this.putAway();
    else this.takeOut();
  }

  takeOut(): void {
    this.out = true;
    if (document.pointerLockElement) void document.exitPointerLock();
  }

  putAway(): void {
    this.out = false;
  }

  /** Gone at once (knocked over with it out): no putting it back in the pocket. */
  drop(): void {
    this.out = false;
    this.t = 0;
    this.lit = 0;
  }

  /** in the hand, coming out or going in */
  get shown(): boolean {
    return this.t > 0;
  }

  /** fully up, and the camera there: the screen can be used */
  get ready(): boolean {
    return this.out && this.t >= 1 && this.lit > 0.9;
  }

  /** it has been out since it was last put away (so its screen wants resetting) */
  private wasOut = false;
  /** the clock on the wall at the last `pose`, s */
  private clockAt = 0;

  /**
   * Place the phone and pose the arm and head around it (call after the character's pose is final
   * for the frame). `dt` moves it along: out of the pocket and up, or back down and in.
   *
   * Taking it out: the right hand goes to the right front pocket (`REACH`), draws the phone out and
   * brings it up in front of the chest (`LIFT`), the head tips down to it, and once it's in front of
   * the eyes the screen wakes (`WAKE`). Putting it away runs the same backwards, screen off first.
   */
  pose(c: Character, dt: number): void {
    // the screen goes off before the phone comes down, and wakes once it's up
    const up = this.t >= 1;
    this.lit = THREE.MathUtils.clamp(this.lit + (this.out && up ? dt / WAKE : -dt / SLEEP), 0, 1);
    if (this.out) this.t = Math.min(1, this.t + dt / (this.t < REACH_T ? REACH : LIFT) * (this.t < REACH_T ? REACH_T : 1 - REACH_T));
    else if (this.lit <= 0) this.t = Math.max(0, this.t - dt / (this.t < REACH_T ? REACH : LIFT) * (this.t < REACH_T ? REACH_T : 1 - REACH_T));
    // (the screen runs on the clock on the wall: paused, or in slow motion, it still answers)
    const now = performance.now() / 1000;
    const real = Math.min(0.25, Math.max(0, now - (this.clockAt || now)));
    this.clockAt = now;
    this.tickT += real;
    if (this.tickT > 1) { this.tickT = 0; this.ui.tick(); }
    this.clock += real;
    if (!this.envSet && this.renderer) {
      this.model.setEnvironment(skyEnvironment(this.renderer));
      this.envSet = true;
      // (it's only on the graphics card: made again if that loses all it had)
      this.renderer.domElement?.addEventListener?.("webglcontextrestored", () => { this.envSet = false; }, { once: true });
    }
    if (this.t > 0) this.painter.update(this.clock);
    else this.painter.sleep();
    this.shade();
    const g = this.model.group;
    if (this.t <= 0) {
      g.visible = false;
      // away: next time it starts on the home screen
      if (this.wasOut) { this.wasOut = false; this.ui.reset(); }
      return;
    }
    this.wasOut = true;
    c.root.updateMatrixWorld(true);
    const s = c.params.height / 175;
    const h = c.root.rotation.y;
    const fwd = new THREE.Vector3(Math.sin(h), 0, Math.cos(h));
    // (the character's right, on screen)
    const right = new THREE.Vector3(-Math.cos(h), 0, Math.sin(h));
    const head = c.bone("Head"), hand = c.bone("hand_r"), upper = c.bone("upperarm_r"), lower = c.bone("lowerarm_r"), thigh = c.bone("thigh_r");
    if (!head || !hand || !upper || !lower || !thigh) return;

    // held up: in front of the chest and a little to the right (one hand), a forearm from the eyes, facing them
    const eye = head.getWorldPosition(new THREE.Vector3()).addScaledVector(UP, 0.07 * s).addScaledVector(fwd, 0.07 * s);
    const p = this.held.p.copy(eye).addScaledVector(fwd, 0.27 * s).addScaledVector(UP, -0.3 * s).addScaledVector(right, 0.03 * s);
    // the camera looks from just right of the head (not through it), and the screen's turned to it
    this.view.pos.copy(eye).addScaledVector(right, 0.12 * s).addScaledVector(fwd, -0.02 * s).addScaledVector(UP, 0.01 * s);
    this.view.via.copy(eye).addScaledVector(right, 0.6 * s).addScaledVector(fwd, -0.3 * s).addScaledVector(UP, 0.45 * s);
    const n = this.held.n.subVectors(this.view.pos, p).normalize();
    const y = B.copy(UP).addScaledVector(n, -UP.dot(n)).normalize();
    const x = C.crossVectors(y, n).normalize();
    this.held.q.setFromRotationMatrix(M.makeBasis(x, y, n));

    // the hand in the pocket: at the front of the right thigh, fingers down into it, palm to the leg
    const pocketHand = new THREE.Matrix4();
    {
      const at = thigh.getWorldPosition(new THREE.Vector3())
        .addScaledVector(UP, -0.08 * s).addScaledVector(fwd, 0.06 * s).addScaledVector(right, 0.055 * s);
      const fingers = new THREE.Vector3().copy(UP).negate().addScaledVector(fwd, 0.3).addScaledVector(right, -0.15).normalize();
      const palm = new THREE.Vector3().copy(right).negate().addScaledVector(fingers, -fingers.dot(right.clone().negate())).normalize();
      pocketHand.compose(at, handTurn(fingers, palm, new THREE.Quaternion()), ONE);
    }
    // the phone in that hand, as it's gripped
    const pocketPhone = new THREE.Matrix4().multiplyMatrices(pocketHand, GRIP_INV);
    const pp = new THREE.Vector3(), pq = new THREE.Quaternion();
    pocketPhone.decompose(pp, pq, new THREE.Vector3());

    const handAt = new THREE.Vector3(), handQ = new THREE.Quaternion();
    if (this.t < REACH_T) {
      // reaching down to the pocket (the phone still in it)
      const u = ease(this.t / REACH_T);
      const animP = hand.getWorldPosition(new THREE.Vector3()), animQ = hand.getWorldQuaternion(new THREE.Quaternion());
      handAt.lerpVectors(animP, new THREE.Vector3().setFromMatrixPosition(pocketHand), u);
      handQ.copy(animQ).slerp(new THREE.Quaternion().setFromRotationMatrix(pocketHand), u);
      // the fingers are round it near the end: it shows, coming out of the pocket
      g.visible = u > 0.8;
      g.position.copy(pp);
      g.quaternion.copy(pq);
      this.armTo(c, upper, lower, hand, handAt, handQ, 1);
      this.poseHead(c, 0.35 * u, pp);
    } else {
      // drawn out (up and away from the leg first), turned to the face, and brought up
      const v = ease((this.t - REACH_T) / (1 - REACH_T));
      g.visible = true;
      g.position.lerpVectors(pp, p, v)
        .addScaledVector(fwd, 0.1 * s * Math.sin(Math.PI * Math.min(1, v * 1.3)))
        .addScaledVector(right, 0.05 * s * Math.sin(Math.PI * v));
      // (it turns mostly in the second half, once it's clear of the pocket)
      g.quaternion.copy(pq).slerp(this.held.q, ease(Math.min(1, Math.max(0, (v - 0.15) / 0.75))));
      g.updateMatrixWorld(true);
      const hm = new THREE.Matrix4().multiplyMatrices(g.matrixWorld, GRIP);
      hm.decompose(handAt, handQ, new THREE.Vector3());
      this.armTo(c, upper, lower, hand, handAt, handQ, 1);
      this.poseHead(c, 0.35 + 0.65 * v, p);
    }
    g.updateMatrixWorld(true);
  }

  /** The screen waking: dark, then the page fading and brightening in (and the viewfinder with it). */
  private shade(): void {
    const k = this.lit;
    const e = k * k * (3 - 2 * k);
    this.model.brightness = e;
    // the page is drawn on the phone (under its glass) once it's been painted; until then, and in a
    // browser that won't paint it, it's shown over the phone as before
    const baked = this.painter.ok && this.painter.painted;
    this.model.showPage(baked ? this.painter.texture : null, e);
    this.pinEl.classList.toggle("baked", baked);
    const el = this.ui.el;
    // (only when it changes: a change to the page asks for it to be painted again)
    const o = baked || e >= 1 ? "" : e.toFixed(2);
    if (el.style.opacity !== o) el.style.opacity = o;
  }

  /**
   * The fingers and thumb closed onto the phone: each finger curls until its tip is round the far
   * (left) edge, just onto the front; the thumb comes round to lie along the near (right) edge.
   * Found by trying amounts of curl and keeping the one that puts the tip nearest where it should be.
   */
  /**
   * The fingers' hold: worked out once (the phone doesn't move in the hand, and the fingers turn
   * relative to the hand), then just put back each frame.
   */
  private holdFingers(c: Character): void {
    if (!this.held_ || this.held_.who !== c) {
      this.grip(c);
      this.held_ = { who: c, q: GRIP_BONES.map(n => c.bone(n)?.quaternion.clone() ?? null) };
      return;
    }
    GRIP_BONES.forEach((n, i) => {
      const q = this.held_!.q[i];
      const b = c.bone(n);
      if (q && b) b.quaternion.copy(q);
    });
    c.bone("hand_r")?.updateMatrixWorld(true);
  }

  /** the fingers' worked-out hold, for the character it was worked out on */
  private held_: { who: Character; q: (THREE.Quaternion | null)[] } | null = null;

  private grip(c: Character): void {
    const hand = c.bone("hand_r");
    if (!hand) return;
    // the phone where it is in this hand (wherever the hand is now: this is worked out on the frame it
    // first comes out, with the hand still on its way to the pocket)
    hand.updateWorldMatrix(true, false);
    const phoneW = new THREE.Matrix4().compose(hand.getWorldPosition(new THREE.Vector3()), hand.getWorldQuaternion(new THREE.Quaternion()), ONE).multiply(GRIP_INV);
    const toPhone = M.copy(phoneW).invert();
    const half = PHONE.w / 2, face = PHONE.d / 2;
    const tip = new THREE.Vector3(), j = new THREE.Vector3();
    const where = (b: THREE.Object3D) => b.getWorldPosition(tip).applyMatrix4(toPhone);
    /** how far a joint (a finger `m` thick round its middle) is into the phone, m (0: clear of it) */
    const intoAt = (v: THREE.Vector3, m: number) => {
      const dx = half + m - Math.abs(v.x), dy = PHONE.h / 2 + m - Math.abs(v.y), dz = face + m - Math.abs(v.z);
      return dx > 0 && dy > 0 && dz > 0 ? Math.min(dx, dy, dz) : 0;
    };
    const into = (b: THREE.Object3D, m: number) => intoAt(b.getWorldPosition(j).applyMatrix4(toPhone), m);
    /** the same along a whole finger (joints and between them), and how much of it is over the glass */
    const seg = new THREE.Vector3();
    const along = (chain: THREE.Object3D[], m: number) => {
      const pts = chain.map(b => b.getWorldPosition(new THREE.Vector3()).applyMatrix4(toPhone));
      let through = 0, over = 0;
      for (let i = 0; i < pts.length; i++) {
        for (let k = 0; k < (i ? 4 : 1); k++) {
          const v = i ? seg.lerpVectors(pts[i - 1]!, pts[i]!, (k + 1) / 4) : pts[0]!;
          through += intoAt(v, m);
          if (Math.abs(v.x) < half - 0.002 && Math.abs(v.y) < PHONE.h / 2 && v.z > face - 0.004) over += 0.02 + (half - Math.abs(v.x)) * 3;
        }
      }
      return { through, over };
    };
    for (const f of ["index", "middle", "ring", "pinky"]) {
      const bones = ["01", "02", "03"].map(j => c.bone(`${f}_${j}_r`));
      const leaf = c.bone(`${f}_04_leaf_r`);
      if (bones.some(b => !b) || !leaf) continue;
      const base = bones.map(b => b!.quaternion.clone());
      // each joint bends about the hand's own across-the-palm line (in the bone's frame)
      const across = new THREE.Vector3().copy(CURL_AXIS).applyQuaternion(hand.getWorldQuaternion(new THREE.Quaternion()));
      const axes = bones.map(b => across.clone().applyQuaternion(b!.parent!.getWorldQuaternion(new THREE.Quaternion()).multiply(b!.quaternion).invert()).normalize());
      // the knuckle and the two joints past it bend separately (straight out from the knuckle, then
      // round the edge)
      const curl = (k1: number, k2: number) => bones.forEach((b, i) => b!.quaternion.copy(base[i]!).multiply(Q.setFromAxisAngle(axes[i]!, i === 0 ? k1 : k2 * CURL_SHARE[i]!)));
      const bend = (k1: number, k2: number) => {
        curl(k1, k2);
        const k = Math.abs(k1) + Math.abs(k2);
        bones[0]!.updateMatrixWorld(true);
        const p = where(leaf);
        // (a finger that can't reach round stays only gently curled)
        const slack = Math.abs(k) * 0.004;
        // round the edge (outside it, just in front of the glass), and never through the phone
        // (the index finger lies along the back instead, as it does holding a phone in one hand)
        // the tips round the far edge, against its side (the index finger along the back): nothing
        // over the glass, so the screen's all there
        const off = f === "index" ? Math.abs(p.z + face + 0.012) + Math.abs(p.x + half * 0.6) * 0.5 : Math.hypot(p.x + half + 0.008, p.z);
        const a = along([...bones, leaf] as THREE.Object3D[], 0.009);
        const over = a.over + a.through * 12;
        // no part of it through the phone (the joints are a finger's half-thickness from its skin)
        return off + over + slack;
      };
      // (the index finger rests along the back, only gently curled)
      let b1 = 0, b2 = 0, bv = Infinity;
      for (let k1 = -1.6; k1 <= 1.2001; k1 += 0.2) for (let k2 = -1.6; k2 <= 1.8001; k2 += 0.2) {
        const v = bend(k1, k2);
        if (v < bv) { bv = v; b1 = k1; b2 = k2; }
      }
      for (let k1 = b1 - 0.15; k1 <= b1 + 0.1501; k1 += 0.05) for (let k2 = b2 - 0.15; k2 <= b2 + 0.1501; k2 += 0.05) {
        const v = bend(k1, k2);
        if (v < bv) { bv = v; b1 = k1; b2 = k2; }
      }
      curl(b1, b2);
      bones[0]!.updateMatrixWorld(true);
    }
    // the thumb: its root swings in two ways, the rest curls a little; its tip goes to the right edge,
    // a little above the middle, just in front of the glass
    const t1 = c.bone("thumb_01_r"), t2 = c.bone("thumb_02_r"), t3 = c.bone("thumb_03_r"), tl = c.bone("thumb_04_leaf_r");
    if (t1 && t2 && t3 && tl) {
      const q1 = t1.quaternion.clone(), q2 = t2.quaternion.clone(), q3 = t3.quaternion.clone();
      // where its tip rests on the right edge: as far up as the thumb reaches nearly straight
      const pts = [t1, t2, t3, tl].map(b => where(b).clone());
      let len = 0;
      for (let i = 1; i < pts.length; i++) len += pts[i]!.distanceTo(pts[i - 1]!);
      const r0 = pts[0]!, dx = half + 0.002 - r0.x, dz = face + 0.002 - r0.z;
      const reach = Math.sqrt(Math.max(0, (0.9 * len) ** 2 - dx * dx - dz * dz));
      // (against the edge's side, halfway through its thickness: not over the glass)
      const tipAt = new THREE.Vector3(half + 0.01, Math.min(PHONE.h / 2 - 0.03, r0.y + reach), 0);
      const want = tipAt.clone().applyMatrix4(phoneW);
      // the thumb bends in the screen's plane, so it hugs the edge
      const normal = new THREE.Vector3(0, 0, 1).transformDirection(phoneW);
      const a2 = normal.clone().applyQuaternion(t2.parent!.getWorldQuaternion(new THREE.Quaternion()).multiply(t2.quaternion).invert()).normalize();
      const a3 = normal.clone().applyQuaternion(t3.parent!.getWorldQuaternion(new THREE.Quaternion()).multiply(t3.quaternion).invert()).normalize();
      const root = new THREE.Vector3(), now = new THREE.Vector3(), turn = new THREE.Quaternion(), w = new THREE.Quaternion();
      // curl the thumb's two outer joints by `k`, then swing it from its root to point its tip at the edge
      const set = (k: number) => {
        t1.quaternion.copy(q1);
        t2.quaternion.copy(q2).multiply(Q.setFromAxisAngle(a2, k));
        t3.quaternion.copy(q3).multiply(Q.setFromAxisAngle(a3, k * 0.8));
        t1.updateMatrixWorld(true);
        t1.getWorldPosition(root);
        tl.getWorldPosition(now);
        turn.setFromUnitVectors(now.sub(root).normalize(), want.clone().sub(root).normalize());
        t1.parent!.getWorldQuaternion(w);
        const world = t1.getWorldQuaternion(new THREE.Quaternion()).premultiply(turn);
        t1.quaternion.copy(w.invert().multiply(world));
        t1.updateMatrixWorld(true);
      };
      const cost = (k: number) => {
        set(k);
        const p = where(tl).clone();
        let off = p.distanceTo(tipAt);
        // the rest of it lies along the edge: not over the screen, not through the phone, not standing off it
        const a = along([t1, t2, t3, tl], 0.01);
        off += a.through * 12 + a.over + Math.max(0, p.y - PHONE.h / 2 + 0.012) * 3;
        if (p.x < half + 0.012 && p.z > face - 0.004) off += 0.05 + (half + 0.012 - p.x) * 6;
        for (const b of [t2, t3]) {
          const q = b.getWorldPosition(new THREE.Vector3()).applyMatrix4(toPhone);
          if (q.x < half + 0.014 && q.z > face - 0.004) off += 0.05 + (half + 0.014 - q.x) * 6;
          off += into(b, 0.013) * 10;
          off += Math.max(0, q.z - face - 0.012) * 2 + Math.max(0, -face - q.z) * 2 + Math.max(0, q.x - half - 0.012) * 6;
        }
        return off;
      };
      set(best(cost, -1.2, 1.2));
    }
  }

  /** The right arm to put the hand at `at`, turned to `q` (world); `k` blends it in. */
  private armTo(c: Character, upper: THREE.Bone, lower: THREE.Bone, hand: THREE.Bone, at: THREE.Vector3, q: THREE.Quaternion, k: number): void {
    const h = c.root.rotation.y;
    // the elbow bends down and out
    const bend = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h)).negate();
    const u0 = upper.quaternion.clone(), l0 = lower.quaternion.clone();
    solveTwoBone({ thigh: upper, calf: lower, foot: hand }, at, bend);
    if (k < 1) {
      upper.quaternion.copy(u0.slerp(upper.quaternion, k));
      lower.quaternion.copy(l0.slerp(lower.quaternion, k));
    }
    upper.updateMatrixWorld(true);
    hand.parent!.getWorldQuaternion(Q2);
    hand.quaternion.copy(Q2.invert().multiply(q));
    hand.updateMatrixWorld(true);
    if (k > 0) this.holdFingers(c);
    hand.updateMatrixWorld(true);
  }

  /** the head tipped down to look at the phone (most in the head, some in the neck) */
  private poseHead(c: Character, k: number, at: THREE.Vector3): void {
    const head = c.bone("Head"), neck = c.bone("neck_01");
    if (!head) return;
    const hp = head.getWorldPosition(new THREE.Vector3());
    const h = c.root.rotation.y;
    const fwd = new THREE.Vector3(Math.sin(h), 0, Math.cos(h));
    const toward = new THREE.Vector3().subVectors(at, hp);
    const down = Math.atan2(-toward.y, Math.max(0.05, toward.dot(fwd)));
    // the eyes do some of it: the head turns about 60% of the way
    const pitch = THREE.MathUtils.clamp(down * 0.6, 0, 0.9) * k;
    const side = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h));
    for (const [b, share] of [[neck, 0.4], [head, 0.6]] as const) {
      if (!b?.parent) continue;
      b.parent.getWorldQuaternion(Q2);
      b.getWorldQuaternion(Q);
      Q.premultiply(new THREE.Quaternion().setFromAxisAngle(side, pitch * share));
      b.quaternion.copy(Q2.invert().multiply(Q));
      b.updateMatrixWorld(true);
    }
  }

  /** Where the camera should be to look at the screen (null when the phone's away). */
  shot(): { pos: THREE.Vector3; look: THREE.Vector3; fov: number; via: THREE.Vector3 } | null {
    // (the camera starts moving as the hand goes to the pocket, and is there as the screen wakes)
    // (it comes in as the phone's drawn out of the pocket, looking where it'll be held: the phone
    // rises into the shot; looking down at the pocket from up there would look through the body)
    if (!this.out || this.t < REACH_T + 0.05) return null;
    const p = this.held.p.clone();
    // from beside the head, round over the right shoulder; the screen most of the way up the view
    const d = this.view.pos.distanceTo(p);
    const fov = THREE.MathUtils.radToDeg(2 * Math.atan((PHONE.h * 0.5) / 0.86 / d));
    return { pos: this.view.pos.clone(), look: p, fov, via: this.view.via.clone() };
  }

  /** Pin the screen's page onto the 3D phone, as the camera sees it now (after the camera has moved). */
  pin(camera: THREE.Camera): void {
    const g = this.model.group;
    const live = g.visible;
    if (!live) { this.pinEl.hidden = true; return; }
    // (the camera has just been moved: its matrices are only brought up to date when drawing)
    camera.updateMatrixWorld();
    const cs = this.model.screenCorners(this.corners);
    // facing away from the camera: nothing to see
    const mid = A.copy(cs[0]!).add(cs[2]!).multiplyScalar(0.5);
    // (right along the top, crossed with up the side: out of the screen)
    const normal = B.subVectors(cs[1]!, cs[0]!).cross(C.subVectors(cs[0]!, cs[3]!)).normalize();
    const toCam = C.copy(camera.position).sub(mid);
    if (normal.dot(toCam) <= 0) { this.pinEl.hidden = true; return; }
    const w = this.stage.clientWidth, hgt = this.stage.clientHeight;
    const pts = cs.map(v => {
      const q = v.clone().project(camera);
      return { x: (q.x + 1) / 2 * w, y: (1 - q.y) / 2 * hgt, z: q.z };
    });
    if (pts.some(q => q.z > 1 || q.z < -1)) { this.pinEl.hidden = true; return; }
    const m = quadMatrix(SCREEN.w, SCREEN.h, pts);
    if (!m) { this.pinEl.hidden = true; return; }
    this.pinEl.hidden = false;
    this.pinEl.style.transform = `matrix3d(${m.map(v => (Math.abs(v) < 1e-12 ? 0 : v)).join(",")})`;
    this.pinEl.classList.toggle("live", this.ready);
  }

  /** The camera app's viewfinder: draw what the phone's lens sees onto its screen (before the frame is drawn). */
  drawViewfinder(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    const cam = this.ui.camera;
    const on = this.model.group.visible && cam.active;
    this.model.show(on ? this.rt.texture : null);
    if (!on) return;
    this.placeLens();
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(this.rt);
    renderer.render(scene, this.lens);
    renderer.setRenderTarget(was);
    // a selfie is shown mirrored, as phones do
    const t = this.rt.texture;
    t.repeat.x = cam.selfie ? -1 : 1;
    t.offset.x = cam.selfie ? 1 : 0;
  }

  private placeLens(): void {
    const g = this.model.group, cam = this.ui.camera;
    g.updateMatrixWorld(true);
    const at = (cam.selfie ? this.model.frontLens : this.model.rearLens).clone().applyMatrix4(g.matrixWorld);
    this.lens.position.copy(at);
    this.lens.quaternion.copy(g.quaternion);
    // a camera looks down its -z: the phone's -z is out of its back (the main camera); the selfie
    // camera looks out of the front, so it's turned round
    if (cam.selfie) this.lens.quaternion.multiply(Q.setFromAxisAngle(UP, Math.PI));
    const base = THREE.MathUtils.degToRad(cam.selfie ? 78 : 68);
    this.lens.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(base / 2) / cam.zoom));
    this.lens.updateProjectionMatrix();
    this.lens.updateMatrixWorld(true);
  }

  /** The viewfinder's picture as a JPEG data URL. */
  private capture(): string | null {
    const r = this.renderer;
    if (!r) return null;
    const { width: w, height: h } = this.rt;
    const px = new Uint8Array(w * h * 4);
    r.readRenderTargetPixels(this.rt, 0, 0, w, h, px);
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const g = cv.getContext("2d");
    if (!g) return null;
    const img = g.createImageData(w, h);
    const mirror = this.ui.camera.selfie;
    // the render target is upside down (and a selfie is mirrored, as it was shown)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const from = ((h - 1 - y) * w + (mirror ? w - 1 - x : x)) * 4, to = (y * w + x) * 4;
        img.data[to] = px[from]!; img.data[to + 1] = px[from + 1]!; img.data[to + 2] = px[from + 2]!; img.data[to + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return cv.toDataURL("image/jpeg", 0.86);
  }

  /** the renderer (for taking photos) */
  renderer: THREE.WebGLRenderer | null = null;

  /**
   * Get everything the phone draws with ready now (its sky reflections, its materials' shaders, the
   * screen's texture), so the first time it comes out doesn't stall a frame.
   */
  warm(scene: THREE.Scene, camera: THREE.Camera, holder?: Character): void {
    // the fingers' hold (a search: tens of milliseconds) worked out now, not as it first comes out
    if (holder) this.holdFingers(holder);
    const r = this.renderer;
    if (!r) return;
    if (!this.envSet) { this.model.setEnvironment(skyEnvironment(r)); this.envSet = true; }
    const g = this.model.group, was = g.visible;
    g.visible = true;
    this.model.showPage(this.painter.texture, 1);
    g.position.copy(camera.position).add(new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion));
    g.updateMatrixWorld(true);
    r.compile(scene, camera);
    r.initTexture(this.painter.texture);
    // one picture of the page now, so the browser's first (slow) draw of it is done before it's needed
    this.painter.update(this.clock);
    this.model.showPage(null, 0);
    g.visible = was;
  }
}

export { PHONE_LAYER };

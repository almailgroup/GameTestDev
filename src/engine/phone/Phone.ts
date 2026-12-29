import * as THREE from "three";
import { ENV } from "../../world/env/shared";
import { beamsIn } from "../../world/traffic/vehicleRig";
import type { Input } from "../core/Input";
import type { Character } from "../character/Character";
import { shareTwist } from "../animation/HandHold";
import { shapesOf } from "../animation/HandShape";
import { reach } from "../animation/Seated";
import { phoneIn } from "../animation/phone";
import { LIT } from "./body";
import { LIGHT } from "./finish";
import { PHONE, PHONE_LAYER, PhoneModel } from "./PhoneModel";
import { PhoneHand } from "./PhoneHand";
import { PhoneUI, SCREEN, type PadNews } from "./PhoneUI";

/**
 * The phone: taken out of the right front pocket into the right hand and held up in front of the chest,
 * the head tipped down to it, and its screen woken; the camera comes round behind the right shoulder to
 * look at it with you. What's on its screen (`PhoneUI`) is drawn on the graphics card at the game's own
 * frame rate, into a picture under the 3D phone's glass; a finger or the mouse reaches it by the ray
 * from the camera through the phone's own plane, so it works from wherever it's seen. The camera app's
 * viewfinder is the view from the phone's own lens.
 *
 * Each frame, in order: `control` (what the controller and the keys say), `pose` (after the character is
 * posed), `shot` for the camera, then (after the camera has moved) `see` and `drawScreen` before the
 * frame is drawn.
 */
/** seconds: the hand to the pocket, the phone out and up, the screen waking, and going off */
const REACH = 0.5, LIFT = 0.8, WAKE = 0.35, SLEEP = 0.16;
/** the part of `t` that's the reach */
const REACH_T = 0.38;
const ONE = new THREE.Vector3(1, 1, 1);
const ease = (u: number) => { const k = THREE.MathUtils.clamp(u, 0, 1); return k * k * (3 - 2 * k); };

// The hand bone's own axes (measured on the skeleton): fingers along +y, the palm faces -x, the
// thumb's side is +z.
const FINGER = new THREE.Vector3(0, 1, 0), PALM = new THREE.Vector3(-1, 0, 0);
/** The hand bone's world turn for fingers pointing `fingers` and the palm facing `palm` (both unit). */
function handTurn(fingers: THREE.Vector3, palm: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  return out.setFromRotationMatrix(TURN.makeBasis(fingers, palm, THUMB.crossVectors(fingers, palm)).multiply(HAND));
}
const THUMB = new THREE.Vector3(), TURN = new THREE.Matrix4(), HAND = new THREE.Matrix4().makeBasis(FINGER, PALM, new THREE.Vector3().crossVectors(FINGER, PALM)).transpose();

const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0), AIM = new THREE.Vector3(), POLE = new THREE.Vector3(), LEG = new THREE.Vector3();
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion();

/** which way a body faces, however it's been turned (in a car's seat it leans and tips with the car: its `rotation.y` alone isn't it) */
export const facing = (o: THREE.Object3D): number => { const { x, y, z, w } = o.quaternion; return Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)); };
/** how much of the picture's height the phone takes (a small screen's needs more of it), over the shoulder and from your own eyes (a small screen's the same either way) */
const SHARE = { desk: 0.52, small: 0.72, eyes: 0.6 };
/**
 * Where the camera stands to look at it, from the eyes, for someone 1.75 m tall (m: to the right, back, up):
 * behind the right shoulder and level with it, the street past the phone; if a wall's
 * there, the left; and where there's no room for either, before the eyes, as they see it.
 */
const STANDS = [[0.41, 0.42, -0.05], [-0.5, 0.36, -0.03], [0.02, -0.07, 0.02]] as const;
/** how far the phone's off the picture's middle, of its height: to the right and down, for the shoulder at the left and the street past them (less on a small screen: the shoulder would fill it) */
const OFF = { side: 0.15, up: 0.1 };
/** where it's held up, from the eyes of someone 1.75 m tall, m */
const HELD = { fwd: 0.32, down: 0.24 };
/** the same in a seat: higher and nearer, clear of the lap and the robe over it, the road ahead past its top */
const SAT = { fwd: 0.28, down: 0.11 };

export class Phone {
  readonly model: PhoneModel;
  readonly ui = new PhoneUI();
  /** the hand it's in */
  private readonly hand = new PhoneHand();
  /** out (or coming out) */
  out = false;
  /** 0 … 1: how far along taking it out (to `REACH_T` the hand goes to the pocket, then it comes up) */
  private t = 0;
  /** 0 … 1: how far the screen's woken */
  private lit = 0;
  /** seen from your own eyes instead of over the shoulder (set by the game each frame) */
  eyes = false;
  /** 0 … 1: how far your own eyes have come down to it (over the shoulder the game's camera does its own easing) */
  look = 0;
  /** how far a way is clear, m (null: all of `far`): the walls, asked so the camera keeps out of them */
  probe: ((from: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, far: number) => number | null) | null = null;
  private readonly rt: THREE.WebGLRenderTarget;
  private readonly lens = new THREE.PerspectiveCamera(68, 1, 0.03, 400);
  /** the phone's place and turn when held up (world), and its screen's normal */
  private readonly held = { p: new THREE.Vector3(), q: new THREE.Quaternion(), n: new THREE.Vector3() };
  /** where the camera stands to look at it, and the way it comes in */
  private readonly view = { pos: new THREE.Vector3(), via: new THREE.Vector3(), eye: new THREE.Vector3() };
  /** the camera's place from the eyes now (right, back, up), on its way to the stand there's room for */
  private readonly stand = new THREE.Vector3(...STANDS[0]);
  /** whoever holds it is sitting (in the back of a taxi) */
  sat = false;
  /** (the stands: for trying others) */
  stands: readonly (readonly [number, number, number])[] = STANDS;
  private placed = false;
  private camera: THREE.PerspectiveCamera | null = null;
  private canvas: HTMLCanvasElement | null = null;
  /** the seconds the screen's to move on by: the clock's on the wall (paused, or in slow motion, it still answers) */
  private due = 0;

  /** `small`: a phone's or a tablet's screen, with a plainer model, held closer to */
  constructor(private readonly scene: THREE.Scene, private readonly stage: HTMLElement, private readonly small = false) {
    this.model = new PhoneModel(small);
    scene.add(this.model.group);
    const high = small ? 640 : 960;
    this.rt = new THREE.WebGLRenderTarget((high * 3) / 4, high, { samples: small ? 0 : 2 });
    // (drawn into as the picture itself is: the same tones and colours as the game's own, ready to show; see core/pipeline.ts)
    (this.rt as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    this.rt.texture.colorSpace = THREE.SRGBColorSpace;
    this.rt.texture.internalFormat = "RGBA8";
    this.ui.finder.texture = this.rt.texture; this.ui.finder.ratio = this.lens.aspect = 3 / 4;
    this.lens.layers.set(0);
    this.ui.onClose = () => this.putAway();
    this.ui.onShutter = () => this.capture();
    this.ui.attach(stage);
    this.listen();
  }

  /**
   * Have the holding hand's thumb go to a place on the screen, in the screen's points (`SCREEN`, from its top left),
   * and touch it there for as long as `pressed` stays true; call it again as the touch moves. Let go of, it lifts,
   * stays by a moment and goes back to wait beside the screen. What's touched with a pointer or pressed with the
   * controller comes here by itself (`pose` follows `ui.lastTouch`): this is for anything else the thumb should do.
   */
  thumbTo(x: number, y: number, pressed: boolean): void { this.hand.thumbTo(x, y, pressed); }

  // ---- a finger, or the mouse ----------------------------------------------------------------------

  /** Where on the screen (points) a place on the page is, by the ray through it to the phone's plane; null: not on the phone. `far`: wherever its plane is met. */
  pointAt(x: number, y: number, far = false): readonly [number, number] | null {
    const c = this.camera, g = this.model.group;
    if (!c || !g.visible) return null;
    const r = this.stage.getBoundingClientRect(), to = P.set(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2, 0.5).unproject(c).sub(c.position);
    const p = hitScreen(c.position, to, g.matrixWorld);
    if (!p) return null;
    // (a little off its edge counts: from there it's swiped in)
    return far || (p[0] > -14 && p[0] < SCREEN.w + 14 && p[1] > -14 && p[1] < SCREEN.h + 14) ? p : null;
  }
  /** the fingers that came down on it */
  private readonly touching = new Set<number>();
  private listen(): void {
    const stage = this.stage, own = (e: Event) => { e.stopPropagation(); if (e.cancelable) e.preventDefault(); };
    if (!stage.addEventListener) return;
    const put = (f: "move" | "up", e: PointerEvent, cancelled = false) => {
      const p = this.pointAt(e.clientX, e.clientY, true), t = e.timeStamp / 1000;
      if (f === "up") { this.touching.delete(e.pointerId); this.ui.up(e.pointerId, p?.[0] ?? 150, p?.[1] ?? 320, t, cancelled || !p); } else if (p) this.ui.move(e.pointerId, p[0], p[1], t);
    };
    // (before the game's own listeners: what lands on the phone is the phone's)
    stage.addEventListener("pointerdown", e => {
      if (!this.ready || e.button > 0 || (e.target as Element).closest?.("button, input, a")) return;
      const p = this.pointAt(e.clientX, e.clientY);
      if (!p) return;
      own(e);
      this.touching.add(e.pointerId);
      this.ui.touchKeys = this.ui.byTouch = e.pointerType === "touch";
      this.ui.down(e.pointerId, p[0], p[1], e.timeStamp / 1000);
    }, { capture: true });
    addEventListener("pointermove", e => {
      if (this.touching.has(e.pointerId)) { own(e); put("move", e); }
      else if (e.pointerType === "mouse" && this.out && this.canvas) {
        const p = this.ready ? this.pointAt(e.clientX, e.clientY) : null, c = p && this.ui.over_(p[0], p[1]) ? "pointer" : "";
        if (this.canvas.style.cursor !== c) this.canvas.style.cursor = c;
      }
    }, { capture: true });
    addEventListener("pointerup", e => { if (this.touching.has(e.pointerId)) { own(e); put("up", e); } }, { capture: true });
    addEventListener("pointercancel", e => { if (this.touching.has(e.pointerId)) put("up", e, true); }, { capture: true });
    // (a tap's own click isn't the game's either)
    stage.addEventListener("click", e => { if (this.ready && !(e.target as Element).closest?.("button, input, a") && this.pointAt(e.clientX, e.clientY)) own(e); }, { capture: true });
    stage.addEventListener("wheel", e => {
      const p = this.ready ? this.pointAt(e.clientX, e.clientY) : null;
      if (!p) return;
      own(e);
      const d = e.deltaY * (e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? 400 : 0.7);
      this.ui.wheel(p[0], p[1], d);
      this.hand.scrolled(d * 0.4);
    }, { capture: true, passive: false });
  }

  // ---- the controller, and the keys ------------------------------------------------------------------
  private readonly news: PadNews = { dx: 0, dy: 0, press: false, pressUp: false, extra: false, back: false, home: false, tab: 0, recents: false, quick: false, scroll: 0, pan: 0, zoom: 0, kind: null };
  private readonly rep = { dx: 0, dy: 0, next: 0, a: false, b: 0 };
  /**
   * What the controller and the keys say this frame, `dt` real seconds: the D-pad and the arrows go from
   * one thing to the next (again and again while they're held), A, Enter and Space press, B, Esc and
   * Backspace go back (B held: home), X does the page's second thing, LB and RB (Q, E) turn tabs and pages, the right stick scrolls, the triggers
   * (− and +) zoom, View (R) shows the apps that are open, Menu (T) quick settings. The left stick and WASD walk.
   */
  control(input: Input, dt: number): void {
    if (!this.out) return;
    const n = this.news, r = this.rep, on = input.controller, down = (k: string, b: "Up" | "Down" | "Left" | "Right") => input.keyHeld(k) || input.padHeld(b);
    const hx = (down("ArrowRight", "Right") ? 1 : 0) - (down("ArrowLeft", "Left") ? 1 : 0), hy = (down("ArrowDown", "Down") ? 1 : 0) - (down("ArrowUp", "Up") ? 1 : 0);
    n.dx = n.dy = 0;
    // (a tap shorter than a frame counts too)
    const tx = hx || (input.tapped("ArrowRight") || input.padTapped("Right") ? 1 : 0) - (input.tapped("ArrowLeft") || input.padTapped("Left") ? 1 : 0), ty = hy || (input.tapped("ArrowDown") || input.padTapped("Down") ? 1 : 0) - (input.tapped("ArrowUp") || input.padTapped("Up") ? 1 : 0);
    if (tx !== r.dx || ty !== r.dy) { if ((tx && tx !== r.dx) || (ty && ty !== r.dy)) { if (ty && ty !== r.dy) n.dy = ty; else n.dx = tx; } r.dx = tx; r.dy = ty; r.next = 0.38; }
    else if ((tx || ty) && (r.next -= dt) <= 0) { r.next = 0.095; if (ty) n.dy = ty; else n.dx = tx; }
    const a = input.keyHeld("Enter") || input.keyHeld("Space") || input.padHeld("A");
    n.press = input.tapped("Enter") || input.tapped("Space") || input.padTapped("A");
    n.pressUp = r.a && !a; r.a = a || n.press;
    n.extra = input.tapped("KeyX") || input.padTapped("X");
    // (as on the game's big map)
    n.me = input.tapped("Home") || input.padTapped("RS");
    // B: back as it's let go of quickly, home if it's held
    n.back = input.tapped("Escape") || input.tapped("Backspace"); n.home = false;
    if (input.padHeld("B") || input.padTapped("B")) { if (r.b >= 0 && (r.b += dt) > 0.5) { n.home = true; r.b = -1; } }
    else { if (r.b > 0) n.back = true; r.b = 0; }
    n.tab = (input.tapped("KeyE") || input.padTapped("RB") ? 1 : 0) - (input.tapped("KeyQ") || input.padTapped("LB") ? 1 : 0);
    n.recents = input.tapped("KeyR") || input.padTapped("View"); n.quick = input.tapped("KeyT") || input.padTapped("Menu");
    const s = input.padStick("R");
    n.scroll = s.y; n.pan = s.x;
    n.zoom = input.padValue("RT") - input.padValue("LT") + (input.keyHeld("Equal") || input.keyHeld("NumpadAdd") ? 1 : 0) - (input.keyHeld("Minus") || input.keyHeld("NumpadSubtract") ? 1 : 0);
    if (Math.abs(n.zoom) < 0.08) n.zoom = 0;
    n.kind = on ? (/dualsense|dualshock|054c|playstation/i.test(input.padId) ? "playstation" : "xbox") : null;
    // (the keys: the highlight, but no controller's hints)
    if (n.kind && input.lastDevice !== "controller") n.kind = null;
    // (the stick's scroll, or its way over a map, is the thumb's own stroke)
    if (this.ready && Math.hypot(n.scroll, n.pan) > 0.1) this.hand.scrolled(n.scroll * 900 * dt, n.pan * 420 * dt);
    if (this.ready) this.ui.control(n, dt);
    else if (n.back || n.home) this.putAway();
  }

  /** Bring it out, or put it away. */
  toggle(): void {
    if (this.out) this.putAway();
    else this.takeOut();
  }

  takeOut(): void {
    this.out = true;
    this.placed = false;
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
    this.model.group.visible = false;
  }

  /** in the hand, coming out or going in */
  get shown(): boolean {
    return this.t > 0;
  }

  /** fully up, and the camera there: the screen can be used */
  get ready(): boolean {
    return this.out && this.t >= 1 && this.lit > 0.9;
  }

  /**
   * Shown in this hand, a left one, before `pose` this frame: read as somebody left standing reads theirs, not
   * used. The one phone: it isn't there while it's out to be used.
   */
  reading(hand: THREE.Object3D, s: number): void { this.readIn = hand; this.readBy = s; }
  private readIn: THREE.Object3D | null = null;
  private readBy = 1;

  /** (used again each frame) */
  private readonly tmp = {
    fwd: new THREE.Vector3(), right: new THREE.Vector3(), eye: new THREE.Vector3(), at: new THREE.Vector3(), fingers: new THREE.Vector3(), palm: new THREE.Vector3(), pp: new THREE.Vector3(), handAt: new THREE.Vector3(),
    pq: new THREE.Quaternion(), handQ: new THREE.Quaternion(), pocketHand: new THREE.Matrix4(), pocketPhone: new THREE.Matrix4(), hm: new THREE.Matrix4(),
  };
  private touched = false;
  private taps = 0;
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
    const now = performance.now() / 1000;
    this.due = Math.min(0.25, Math.max(0, now - (this.clockAt || now)));
    this.clockAt = now;
    this.look = this.eyes ? THREE.MathUtils.clamp(this.look + (this.out && this.t >= REACH_T + 0.05 ? this.due : -this.due) / 0.55, 0, 1) : 0;
    const g = this.model.group;
    const read = this.readIn;
    this.readIn = null;
    if (this.t <= 0) {
      // (away; or only out in the other hand, as people have theirs out while they stand about)
      if ((g.visible = read !== null)) { phoneIn(read!, this.readBy, g.position, g.quaternion); g.updateMatrixWorld(true); }
      if (this.wasOut) { this.wasOut = false; this.ui.sleep(); this.glow(0); if (this.canvas) this.canvas.style.cursor = ""; }
      return;
    }
    // the thumb goes where the screen's touched, or pressed by the controller
    const touch = this.ui.lastTouch;
    if (touch.pressed !== this.touched || touch.pressed) this.thumbTo(touch.x * SCREEN.w, touch.y * SCREEN.h, (this.touched = touch.pressed));
    if (touch.taps !== this.taps) { this.taps = touch.taps; this.hand.tap(touch.x * SCREEN.w, touch.y * SCREEN.h); }
    this.hand.step(this.due);
    if (!this.wasOut) { this.wasOut = true; this.ui.wake(); void this.ui.fetchAll(); }
    c.root.updateMatrixWorld(true);
    const s = c.params.height / 175;
    const h = facing(c.root);
    const { fwd, right, eye, fingers, palm, pocketHand, pocketPhone, pp, pq, handAt, handQ, hm } = this.tmp;
    fwd.set(Math.sin(h), 0, Math.cos(h));
    // (the character's right, on screen)
    right.set(-Math.cos(h), 0, Math.sin(h));
    const head = c.bone("Head"), hand = c.bone("hand_r"), upper = c.bone("upperarm_r"), lower = c.bone("lowerarm_r"), thigh = c.bone("thigh_r");
    if (!head || !hand || !upper || !lower || !thigh) return;

    // held up: in front of the chest and a little to the right (one hand), a forearm from the eyes, facing them
    head.getWorldPosition(eye).addScaledVector(UP, 0.07 * s).addScaledVector(fwd, 0.07 * s);
    const hold = this.sat ? SAT : HELD, p = this.held.p.copy(eye).addScaledVector(fwd, hold.fwd * s).addScaledVector(UP, -hold.down * s).addScaledVector(right, 0.03 * s);
    this.view.eye.copy(eye);
    this.standAt(eye, fwd, right, s, dt);
    this.view.via.copy(eye).addScaledVector(right, (this.stand.x < 0 ? -1.1 : 1.1) * s).addScaledVector(fwd, -0.9 * s).addScaledVector(UP, 0.4 * s);
    // the screen's turned to between your eyes and the camera's: you both see it well
    const n = this.held.n.subVectors(eye, p).normalize();
    if (!this.eyes) n.add(A.subVectors(this.view.pos, p).normalize().multiplyScalar(1.1)).normalize();
    const y = B.copy(UP).addScaledVector(n, -UP.dot(n)).normalize();
    const x = C.crossVectors(y, n).normalize();
    this.held.q.setFromRotationMatrix(M.makeBasis(x, y, n));

    // the hand in the pocket: at the front of the right thigh, fingers down into it, palm to the leg (sitting, all of
    // it turned with the leg: on top of the thigh, the fingers along it)
    {
      const at = thigh.getWorldPosition(this.tmp.at), leg = LEG.set(0, -1, 0), knee = c.bone("calf_r");
      let sat = 0;
      if (knee) { knee.getWorldPosition(A).sub(at).normalize(); sat = 1 - THREE.MathUtils.smoothstep(-A.y, 0.4, 0.75); leg.lerp(A, sat).normalize(); }
      const front = B.crossVectors(right, leg).normalize();
      at.addScaledVector(leg, (0.08 + 0.09 * sat) * s).addScaledVector(front, 0.06 * s).addScaledVector(right, 0.055 * s);
      fingers.copy(leg).addScaledVector(front, 0.3 - 0.45 * sat).addScaledVector(right, -0.15 - 0.2 * sat).normalize();
      palm.copy(right).negate().addScaledVector(fingers, fingers.dot(right)).normalize();
      pocketHand.compose(at, handTurn(fingers, palm, handQ), ONE);
    }
    // the phone in that hand, as it's gripped
    pocketPhone.multiplyMatrices(pocketHand, this.hand.inHand);
    pocketPhone.decompose(pp, pq, A);

    if (this.t < REACH_T) {
      // reaching down to the pocket (the phone still in it)
      const u = ease(this.t / REACH_T);
      hand.getWorldPosition(handAt).lerp(A.setFromMatrixPosition(pocketHand), u);
      hand.getWorldQuaternion(handQ).slerp(Q2.setFromRotationMatrix(pocketHand), u);
      // the fingers are round it near the end: it shows, coming out of the pocket
      g.visible = u > 0.8;
      g.position.copy(pp);
      g.quaternion.copy(pq);
      this.armTo(c, upper, lower, hand, handAt, handQ, u);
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
      hm.multiplyMatrices(g.matrixWorld, this.hand.inPhone);
      hm.decompose(handAt, handQ, A);
      this.armTo(c, upper, lower, hand, handAt, handQ, 1);
      this.poseHead(c, 0.35 + 0.65 * v, p);
    }
    g.updateMatrixWorld(true);
  }

  /**
   * Where the camera stands: over the right shoulder if there's room, else over the left, else close by.
   * It goes from one to another gently, and never through a wall (nor a car beside you, nor the roof of a tent).
   */
  private standAt(eye: THREE.Vector3, fwd: THREE.Vector3, right: THREE.Vector3, s: number, dt: number): void {
    const out = this.view.pos;
    if (this.eyes) { out.copy(eye).addScaledVector(fwd, 0.02 * s); return; }
    const last = this.stands[this.stands.length - 1]!;
    let want = last, room = 1;
    for (const w of this.stands) { const k = w === last ? 1 : this.clear(eye, fwd, right, w, s); if (k >= (w === this.at ? 0.7 : 0.82)) { want = w; room = k; break; } }
    this.at = want;
    // (round to the other shoulder it glides; to the eyes and back it's there at once, or it'd go through the head)
    const near = want === last && this.stands.length > 1, k = !this.placed || near !== this.near ? 1 : dt > 0 ? 1 - Math.exp(-dt * 5) : 0;
    this.near = near;
    this.stand.x += (want[0] * room - this.stand.x) * k; this.stand.y += (want[1] * room - this.stand.y) * k; this.stand.z += (want[2] - this.stand.z) * k;
    this.placed = true;
    out.copy(eye).addScaledVector(right, this.stand.x * s).addScaledVector(fwd, -this.stand.y * s).addScaledVector(UP, this.stand.z * s);
  }
  private near = false;
  /** the stand it's at (it isn't left for want of a few centimetres) */
  private at: readonly [number, number, number] | null = null;
  /** 0 … 1: how much of the way out to a stand is clear */
  private clear(eye: THREE.Vector3, fwd: THREE.Vector3, right: THREE.Vector3, w: readonly [number, number, number], s: number): number {
    if (!this.probe) return 1;
    const to = A.set(0, 0, 0).addScaledVector(right, w[0] * s).addScaledVector(fwd, -w[1] * s).addScaledVector(UP, w[2] * s), far = to.length(), hit = this.probe(eye, to.divideScalar(far), far + 0.2);
    return hit === null ? 1 : THREE.MathUtils.clamp((hit - 0.2) / far, 0, 1);
  }

  /** The screen's light on the hand and the face, at night: one of the scene's two headlamp beams, while no car has it (a light of its own would have every shader made again). */
  private glow(k: number): void {
    const b = beamsIn(this.scene)[1]!, l = b.light;
    if (b.user && b.user !== this) { this.lent = null; return; }
    if (k <= 0.001) { if (b.user === this) { b.user = null; l.intensity = 0; Object.assign(l, this.lent ?? {}); this.lent = null; } return; }
    if (!this.lent) { this.lent = { angle: l.angle, penumbra: l.penumbra, distance: l.distance, decay: l.decay }; b.user = this; }
    const g = this.model.group;
    l.angle = 1.5; l.penumbra = 0.9; l.distance = 1.6; l.decay = 1;
    l.color.setRGB(0.8, 0.9, 1);
    l.intensity = k;
    // (from just under the glass, not from behind it, where the fingers are; and it falls off slowly close to, as
    // a lit sheet's light does, so a thumb over it isn't burnt out)
    l.position.copy(g.position).addScaledVector(A.set(0, 0, 1).applyQuaternion(g.quaternion), -0.002);
    l.target.position.copy(l.position).add(A);
    l.updateMatrixWorld(); l.target.updateMatrixWorld();
  }
  private lent: { angle: number; penumbra: number; distance: number; decay: number } | null = null;

  /** The right arm to put the hand at `at`, turned to `q` (world), and its fingers `k` of the way to holding the phone. */
  private armTo(c: Character, upper: THREE.Bone, lower: THREE.Bone, hand: THREE.Bone, at: THREE.Vector3, q: THREE.Quaternion, k: number): void {
    const h = facing(c.root);
    // the elbow by the side: down, a little out and back
    POLE.set(-Math.cos(h) * 0.55 - Math.sin(h) * 0.25, -1, Math.sin(h) * 0.55 - Math.cos(h) * 0.25);
    reach(upper, lower, hand, at, POLE);
    hand.parent!.getWorldQuaternion(Q2);
    hand.quaternion.copy(Q2.invert().multiply(q));
    // (the hand's turn shared out along the forearm, not wrung at the wrist)
    const flat = shapesOf(c)?.[1].wrist;
    if (flat) shareTwist(lower, hand, flat);
    this.hand.fingers(c, k);
    hand.updateMatrixWorld(true);
  }

  /** the head tipped down to look at the phone (most in the head, some in the neck) */
  private poseHead(c: Character, k: number, at: THREE.Vector3): void {
    const head = c.bone("Head"), neck = c.bone("neck_01");
    if (!head) return;
    const h = facing(c.root), toward = head.getWorldPosition(A).negate().add(at);
    const down = Math.atan2(-toward.y, Math.max(0.05, toward.x * Math.sin(h) + toward.z * Math.cos(h)));
    // the eyes do some of it: the head turns about 60% of the way
    const pitch = THREE.MathUtils.clamp(down * 0.6, 0, 0.9) * k, side = B.set(Math.cos(h), 0, -Math.sin(h));
    for (let i = 0; i < 2; i++) {
      const b = i ? head : neck;
      if (!b?.parent) continue;
      b.getWorldQuaternion(Q).premultiply(Q2.setFromAxisAngle(side, pitch * (i ? 0.6 : 0.4)));
      b.quaternion.copy(b.parent.getWorldQuaternion(Q2).invert().multiply(Q));
      b.updateMatrixWorld(true);
    }
  }

  /** Where the camera should be to look at the screen (null when the phone's away). */
  shot(): { pos: THREE.Vector3; look: THREE.Vector3; fov: number; via?: THREE.Vector3 } | null {
    // (it comes round as the phone's drawn out of the pocket, looking where it'll be held: the phone rises into the shot)
    const on = this.out && this.t >= REACH_T + 0.05;
    if (!on && !(this.eyes && this.look > 0)) return null;
    const v = this.view, o = this.aim, d = v.pos.distanceTo(this.held.p), aspect = this.camera?.aspect ?? 1.8;
    const share = (this.share = this.shareAt(aspect));
    o.fov = THREE.MathUtils.radToDeg(2 * Math.atan((PHONE.h * 0.5) / share / d));
    o.pos.copy(v.pos);
    // held up, a hand moves a little with the breath
    const t = this.clockAt; o.pos.y += Math.sin(t * 1.3) * 0.0012; o.pos.x += Math.sin(t * 0.83) * 0.0009;
    // the phone a little right of the middle and below it, so the shoulder's in at the left and the street past them
    o.look.copy(this.held.p);
    if (!this.eyes) {
      const high = PHONE.h / share, to = A.subVectors(o.look, o.pos), right = B.crossVectors(to, UP).normalize(), up = C.crossVectors(right, to).normalize();
      if (aspect > 1.2 && !this.near) o.look.addScaledVector(right, -OFF.side * high * (this.small ? 0.3 : 1) * Math.sign(this.stand.x || 1));
      o.look.addScaledVector(up, OFF.up * high * (this.small ? 0.5 : 1));
    }
    o.via = this.eyes ? undefined : v.via;
    return o;
  }
  private readonly aim: { pos: THREE.Vector3; look: THREE.Vector3; fov: number; via?: THREE.Vector3 } = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 30 };
  private share = SHARE.desk;
  /** (a picture that's taller than it's wide has it by its width: all of the phone's always there) */
  private shareAt(aspect: number): number { return Math.min(this.small ? SHARE.small : this.eyes ? SHARE.eyes : SHARE.desk, (aspect * 0.8 * PHONE.h) / PHONE.w); }

  /** How the camera stands this frame (after it's moved): what a finger's ray is reckoned by. `body`: whoever holds it is seen (a phone they only read is hidden with them). */
  see(camera: THREE.PerspectiveCamera, body = true): void {
    this.camera = camera;
    if (!body && this.t <= 0) this.model.group.visible = false;
    if (!this.model.group.visible) return;
    camera.updateMatrixWorld();
    this.model.closely = camera.position.distanceToSquared(this.model.group.position) < 4;
  }

  /** The phone's screen, and the camera app's viewfinder on it, drawn for this frame (before the frame itself is). Nothing at all is done while it's away. */
  drawScreen(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    if (!this.model.group.visible) return;
    const ui = this.ui, cam = ui.camera, night = ENV.night.value;
    // (only read: what was last on it, and no work)
    if (this.t <= 0) { this.model.show(ui.target?.texture ?? null, 0.75 - 0.35 * night); return; }
    ui.size(renderer, this.high);
    if (cam.active) {
      this.placeLens();
      const was = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate;
      // (the shadows are the picture's own, as they were a frame ago)
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(this.rt);
      renderer.render(scene, this.lens);
      renderer.setRenderTarget(was);
      renderer.shadowMap.autoUpdate = shadows;
      ui.finder.ready = true;
    } else ui.finder.ready = false;
    // the screen as light as it is about: read by day, easy on the eyes at night
    ui.around = 1 - 0.55 * night;
    const e = this.lit * this.lit * (3 - 2 * this.lit), bright = (0.42 + 0.58 * (ui.settings.get("bright") ?? ui.around)) * e;
    // (still dark, on its way up, it's already drawing what'll be on it: its lettering, a little each frame)
    ui.step(this.due);
    this.due = 0;
    this.model.show(this.lit > 0 ? ui.target?.texture ?? null : null, bright);
    const air = (scene.fog as THREE.FogExp2 | null)?.color;
    if (air) LIGHT.uAir.value.copy(air);
    this.glow(bright * night * (ui.dark ? 0.13 : 0.26));
  }

  /** its picture's height: as many pixels as it's seen with, and a third more (it's seen at a slant, and never quite pixel on pixel) */
  private get high(): number { return THREE.MathUtils.clamp(Math.ceil(((this.canvas?.height ?? 1080) * this.share * 1.35) / 160) * 160, 640, 2720); }

  /** which way its camera looks over the ground, radians (0: +z) */
  get facing(): number { this.lens.getWorldDirection(AIM); return Math.atan2(AIM.x, AIM.z); }
  private placeLens(): void {
    const g = this.model.group, cam = this.ui.camera;
    this.lens.position.copy(cam.selfie ? this.model.frontLens : this.model.rearLens).applyMatrix4(g.matrixWorld);
    this.lens.quaternion.copy(g.quaternion);
    // a camera looks down its -z: the phone's -z is out of its back (the main camera); the selfie
    // camera looks out of the front, so it's turned round
    if (cam.selfie) this.lens.quaternion.multiply(Q.setFromAxisAngle(UP, Math.PI));
    const base = THREE.MathUtils.degToRad(cam.selfie ? 78 : 68);
    this.lens.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(base / 2) / cam.zoom));
    this.lens.updateProjectionMatrix();
    // (a selfie is shown mirrored, as phones do)
    this.ui.finder.mirrored = cam.selfie;
    this.lens.updateMatrixWorld(true);
  }

  /** The viewfinder's picture, once it's back from the graphics card (the game goes on meanwhile). */
  private async capture(): Promise<HTMLCanvasElement | null> {
    const r = this.renderer;
    if (!r || !this.ui.finder.ready) return null;
    const { width: w, height: h } = this.rt, mirror = this.ui.camera.selfie, px = new Uint8Array(w * h * 4);
    try { await r.readRenderTargetPixelsAsync(this.rt, 0, 0, w, h, px); } catch { return null; }
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const g = cv.getContext("2d");
    if (!g) return null;
    const img = g.createImageData(w, h), to = new Uint32Array(img.data.buffer), from = new Uint32Array(px.buffer);
    // (upside down there; and a selfie's mirrored, as it was shown)
    for (let y = 0; y < h; y++) for (let x = 0, a = y * w, b = (h - 1 - y) * w; x < w; x++) to[a + x] = (from[b + (mirror ? w - 1 - x : x)]! | 0xff000000) >>> 0;
    g.putImageData(img, 0, 0);
    return cv;
  }

  /** the renderer (for taking photos) */
  renderer: THREE.WebGLRenderer | null = null;

  /** Get everything the phone draws with ready now, so the first time it comes out doesn't stall a frame. */
  warm(scene: THREE.Scene, camera: THREE.Camera, holder?: Character): void {
    // the fingers' hold (a search: tens of milliseconds) worked out now, not as it first comes out
    if (holder) this.hand.ready(holder);
    const r = this.renderer;
    if (!r) return;
    this.canvas = r.domElement;
    this.canvas.addEventListener?.("webglcontextrestored", () => this.ui.lost());
    this.share = this.shareAt((camera as THREE.PerspectiveCamera).aspect || 1.8);
    this.ui.warm(r, this.high);
    const g = this.model.group, was = g.visible;
    g.visible = true;
    g.position.copy(camera.position).add(new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion));
    g.updateMatrixWorld(true);
    r.compile(scene, camera);
    g.visible = was;
  }
}

const P = new THREE.Vector3(), I = new THREE.Matrix4(), R = new THREE.Vector3(), SPOT: [number, number] = [0, 0];
/** Where a ray meets the lit screen of a phone standing by `at`, in the screen's points from its top left (outside it too); null: from behind it, or never. */
export function hitScreen(from: THREE.Vector3, dir: THREE.Vector3, at: THREE.Matrix4): readonly [number, number] | null {
  I.copy(at).invert();
  const o = R.copy(from).applyMatrix4(I), d = P.copy(dir).transformDirection(I), z = PHONE.d / 2;
  if (d.z >= -1e-4 || o.z <= z) return null;
  const k = (z - o.z) / d.z, x = o.x + d.x * k, y = o.y + d.y * k;
  SPOT[0] = (x / LIT.w + 0.5) * SCREEN.w; SPOT[1] = (0.5 - y / LIT.h) * SCREEN.h;
  return SPOT;
}

export { PHONE_LAYER };

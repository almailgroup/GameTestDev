import * as THREE from "three";
import type { Character } from "../character/Character";
import { handsOf, SHAPES } from "../animation/Hands";
import { ANGLES, type HandAngles, shapesOf } from "../animation/HandShape";
import { IN_HAND_AT, IN_HAND_TURN, PhoneHold, phoneHold } from "../animation/PhoneHold";
import { LIT } from "./body";
import { PHONE } from "./PhoneModel";
import { SCREEN } from "./PhoneUI";

/** where the thumb waits: beside the screen, a third of the way down (the phone's width and height) */
const WAIT = { x: 0.56, y: 0.2 };
/** s: how long it stays near where it last touched; how fast it goes there, comes down and lifts, and goes back */
const STAY = 0.55, TAP = 0.14, GO = 0.042, DOWN = 0.03, LIFT = 0.06, BACK = 0.12;
const ONE = new THREE.Vector3(1, 1, 1);

/**
 * The right hand that holds the phone (the hold: `PhoneHold`), and its thumb, which goes to wherever on the screen
 * it's told to and touches it there, then waits by the edge again.
 */
export class PhoneHand {
  /** the hand in the phone's frame, and the phone in the hand's */
  readonly inPhone = new THREE.Matrix4().compose(IN_HAND_AT, IN_HAND_TURN, ONE);
  readonly inHand = this.inPhone.clone().invert();
  private hold: PhoneHold | null = null;
  private who: Character | null = null;
  private readonly now: HandAngles = new Float32Array(ANGLES);
  /** the thumb: where it is (the phone's frame, m) and how far down, where it's wanted, how long since it was */
  private readonly at = { x: WAIT.x * PHONE.w, y: WAIT.y * PHONE.h, press: 0 };
  private readonly to = { x: this.at.x, y: this.at.y, pressed: false, ago: 9, from: 0 };
  private readonly v = { x: 0, y: 0 };
  /** a scroll with no finger of its own (a wheel, a stick): how far the thumb's stroked, up and across */
  private stroke = 0;
  private across = 0;

  /** See `Phone.thumbTo`. */
  thumbTo(x: number, y: number, pressed: boolean): void {
    const t = this.to, px = (x / SCREEN.w - 0.5) * LIT.w, py = (0.5 - y / SCREEN.h) * LIT.h;
    if (pressed && !t.pressed) t.from = 0;
    // (let go of before the thumb's even there, a quick tap: it still comes down on it)
    else if (!pressed && t.pressed && this.at.press < 0.7) t.from = TAP;
    if (pressed || t.pressed) { t.x = px; t.y = py; t.ago = 0; }
    t.pressed = pressed;
  }

  /** A quick tap there (a controller's button for something on the screen): down on it, and up. */
  tap(x: number, y: number): void { if (this.to.pressed) return; this.thumbTo(x, y, true); this.thumbTo(x, y, false); this.to.from = TAP; }

  /** The page moved on by `d` points with no finger of its own on it: the thumb strokes up it, or down, again and again (and `side` across it: a map). */
  scrolled(d: number, side = 0): void {
    if (this.to.pressed || (!d && !side)) return;
    this.stroke += (d / SCREEN.h) * LIT.h;
    this.across -= (side / SCREEN.w) * LIT.w;
    // (as far as it goes, it's lifted and starts again)
    const far = 0.032;
    if (Math.abs(this.stroke) > far) { this.stroke = -Math.sign(d) * far * 0.8; this.at.press = 0; }
    if (Math.abs(this.across) > far / 2) { this.across = -Math.sign(this.across) * far * 0.4; this.at.press = 0; }
    if (!side) this.across = 0;
    this.to.x = 0.2 * PHONE.w + this.across; this.to.y = -0.1 * PHONE.h + this.stroke; this.to.ago = STAY - 0.12; this.to.from = 0.12;
  }

  /** The hold worked out for this person's hand, if it isn't yet. */
  ready(c: Character): void {
    if (this.who === c && this.hold) return;
    const hand = shapesOf(c)?.[1];
    if (this.who !== c) { this.who = c; this.hold = null; this.inPhone.compose(IN_HAND_AT, IN_HAND_TURN, ONE); this.inHand.copy(this.inPhone).invert(); }
    if (!hand) return;
    const h = (this.hold = phoneHold(hand, c.scale, PHONE));
    this.inPhone.copy(h.inPhone); this.inHand.copy(h.inHand);
  }

  /** The thumb moved on by `dt` real seconds. */
  step(dt: number): void {
    const t = this.to, a = this.at;
    t.ago += dt;
    if (t.pressed) t.ago = 0;
    const there = t.ago < STAY, x = there ? t.x : WAIT.x * PHONE.w, y = there ? t.y : WAIT.y * PHONE.h;
    // (a spring that doesn't swing past: it sets off and arrives gently, however long the frame)
    const w = 1 / (there ? GO : BACK), e = Math.exp(-w * dt);
    for (const k of ["x", "y"] as const) { const to = k === "x" ? x : y, d = a[k] - to, v = this.v[k], c = v + w * d; a[k] = to + (d + c * dt) * e; this.v[k] = (v - w * c * dt) * e; }
    // (it comes down once it's about there)
    const near = Math.hypot(x - a.x, y - a.y) < 0.012;
    if (near && !t.pressed) t.from = Math.max(0, t.from - dt);
    const down = there && near && (t.pressed || t.from > 0);
    a.press += ((down ? 1 : 0) - a.press) * (1 - Math.exp(-dt / (down ? DOWN : LIFT)));
  }

  /** The fingers and the thumb so, `k` of the way from how they are. */
  fingers(c: Character, k = 1): void {
    this.ready(c);
    const n = this.now;
    if (this.hold) { n.set(this.hold.hold.angles); this.hold.thumbAt(this.at.x, this.at.y, this.at.press, n); } else n.set(SHAPES.phone);
    handsOf(c).set(1, n, k);
  }
}

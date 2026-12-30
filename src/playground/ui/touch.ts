import type { Input } from "../../engine/core/Input";
import { fullScreen } from "./fullScreen";
import { noPageZoom } from "./noZoom";

/**
 * On-screen controls for a touch screen. Put a thumb down anywhere on the left of the screen and a
 * stick appears under it: push to walk, to the edge to run. At the wheel the left of the screen is a
 * steering wheel instead: turn it with your thumb, and it springs back straight when you let go; the
 * pedals are on the right. Drag anywhere else to look round. The buttons on the right change with what you're doing: on foot, at the wheel,
 * with the phone out, flying over the map. Along the top: the map, the phone, a car, hover mode,
 * the menu and full screen.
 *
 * Each button stands for a key, so the game reads it exactly as it reads the keyboard.
 */

/** what the game is doing, for which buttons to show */
export interface TouchState {
  driving: boolean;
  /** a vehicle is near enough to get in */
  prompting: boolean;
  phone: boolean;
  map: boolean;
  hover: boolean;
  paused: boolean;
  /** photo mode is on */
  photo?: boolean;
  /** at a plane's controls: on the ground, and stopped (so he can get out) */
  plane?: { ground: boolean; stopped: boolean; /** a warplane by the firing range, its weapons to hand */ range?: boolean } | null;
  /** aboard a boat (`off`: he can get off it) */
  boat?: { off: boolean; fish?: boolean } | null;
  /** the rod's in his hands: what holding the reel's button does now, whether there's a catch held up, and room in the box for it */
  fish?: { reel: string; busy: boolean; held: boolean; room: boolean; /** one's on the line */ on?: boolean } | null;
  /** aboard the ferry: there's looking round, and hurrying it along */
  ferry?: boolean;
  /** a plane's near enough to get into */
  byPlane?: boolean;
  /** … or a boat it can get on */
  byBoat?: boolean;
  /** what the action button does on foot, if it isn't getting in a vehicle ("Open", "Lift"…) */
  action?: string | null;
  /** … and it's a door's: the button has the door on it, and "Open" */
  door?: boolean;
  /** somebody's squared up to him, or an officer's by: a guard and a push instead of the crouch and the pocket */
  fight?: boolean;
  /** sat down: nothing to jump, crouch or hit with (the stick gets him up again) */
  seated?: boolean;
}

/** What the action button says: the prompt's own verb ("Take the coffee": Take), or "Use" if that's too long for it. */
export function verbOf(text: string): string {
  const w = text.trim().split(/[\s:،,]+/)[0] ?? "";
  return w && w.length <= 8 ? w : "Use";
}

/** how far the stick's knob goes from its middle, CSS px */
export const STICK_RADIUS = 56;
/** the stick's dead middle, as a part of its reach */
const DEAD = 0.12;

/**
 * The stick's reading for a thumb (dx, dy) CSS px from where it went down (+dy down the screen):
 * -1 … 1 each way, +x right and +y forward (up the screen), with a dead middle and no further than
 * the edge. Also where to draw the knob.
 */
export function stickReading(dx: number, dy: number, radius = STICK_RADIUS): { x: number; y: number; kx: number; ky: number } {
  const d = Math.hypot(dx, dy);
  if (d === 0) return { x: 0, y: 0, kx: 0, ky: 0 };
  const c = Math.min(d, radius), kx = (dx / d) * c, ky = (dy / d) * c;
  const m = c / radius;
  const k = m < DEAD ? 0 : (m - DEAD) / (1 - DEAD);
  if (k === 0) return { x: 0, y: 0, kx, ky };
  return { x: (dx / d) * k, y: (-dy / d) * k, kx, ky };
}

/** how far the on-screen steering wheel turns each way, radians: full lock there */
export const WHEEL_LOCK = (120 * Math.PI) / 180;
/** a thumb nearer the wheel's middle than this (CSS px) gives no sure angle: it doesn't turn it */
const WHEEL_HUB = 14;

/** The turn from one angle to the next, the short way round (radians). */
export function angleStep(from: number, to: number): number {
  let d = to - from;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/** The steer (-1 … 1, + right) for the wheel turned `a` radians (+ clockwise): finer about the middle. */
export function wheelSteer(a: number): number {
  const x = Math.max(-1, Math.min(1, a / WHEEL_LOCK));
  return 0.6 * x + 0.4 * x * x * x;
}

/** how briskly the drawn wheel follows the thumb, and turns itself back straight when let go (1/s) */
export const WHEEL_FOLLOW = 38;
export const WHEEL_RETURN = 15;

/**
 * The wheel's angle and spin after `dt` seconds of chasing `target`: a critically damped spring, so it
 * eases in and out without ever overshooting or juddering on the thumb's uneven samples. Stepped in
 * small slices, so a slow frame doesn't upset it.
 */
export function springStep(a: number, v: number, target: number, omega: number, dt: number): [number, number] {
  const n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n;
  for (let i = 0; i < n; i++) {
    v += (omega * omega * (target - a) - 2 * omega * v) * h;
    a += v * h;
  }
  if (Math.abs(target - a) < 1e-4 && Math.abs(v) < 1e-3) return [target, 0];
  return [a, v];
}

/** Is a touch at `x` (CSS px) on the stick's side of a screen `width` wide? */
export function onStickSide(x: number, width: number): boolean {
  return x < width * 0.45;
}

type Mode = "walk" | "drive" | "plane" | "boat" | "fish" | "ferry" | "phone" | "map" | "hover" | "photo";

export function modeOf(s: TouchState): Mode {
  if (s.map) return "map";
  if (s.photo) return "photo";
  if (s.hover) return "hover";
  if (s.phone) return "phone";
  if (s.plane) return "plane";
  if (s.fish) return "fish";
  if (s.boat) return "boat";
  if (s.ferry) return "ferry";
  if (s.driving) return "drive";
  return "walk";
}

/** Does a thumb that's looking round carry on doing so when the controls change from one lot to another? Between walking and driving, yes. */
export function keepsLook(from: Mode | null, to: Mode): boolean {
  const game = (m: Mode | null) => m === "walk" || m === "drive" || m === "plane" || m === "boat" || m === "fish" || m === "ferry";
  return game(from) && game(to);
}

interface ButtonSpec {
  label: string;
  /** a picture to go with the label (an SVG's inside, 24 × 24) */
  icon?: string;
  /** the key it stands for; "punch" for the punch */
  key: string;
  /** held (as long as the thumb's on it), or tapped */
  hold?: boolean;
  cls?: string;
  /** shown only when this is true */
  when?: (s: TouchState) => boolean;
}

const ICON = {
  jump: '<path d="M12 19V6M6 11.5 12 5.5l6 6"/>',
  punch: '<rect x="4.5" y="7" width="14" height="10.5" rx="3.2"/><path d="M9 7v4.2M13.5 7v4.2M4.5 12.5h5"/>',
  crouch: '<path d="M6 9.5l6 6 6-6"/><path d="M6 4.5l6 6 6-6" opacity=".55"/>',
  hand: '<path d="M7.5 12.5V7a1.4 1.4 0 0 1 2.8 0v4M10.3 11V5a1.4 1.4 0 0 1 2.8 0v6M13.1 11V6a1.4 1.4 0 0 1 2.8 0v5.5M15.9 11.5V8.5a1.3 1.3 0 0 1 2.6 0V14a6 6 0 0 1-6 6c-2.7 0-4-1.2-5.2-3.2L4.700 13.600a1.3 1.3 0 0 1 2.1-1.5l.7.9"/>',
  door: '<path d="M6 20.5V4h9.5l2.5 2.5v14M4 20.5h16M13 12.5h2"/>',
  plane: '<path d="M12 3c1.1 0 1.6 1.3 1.6 3v3.6l7 4.4v2l-7-2.2v3.7l2.1 1.7v1.5L12 19.9l-3.7.8v-1.5l2.1-1.7v-3.7l-7 2.2v-2l7-4.4V6c0-1.7.5-3 1.6-3Z"/>',
  boat: '<path d="M3.5 14.5h17l-2.4 4.5H6.2zM11 12V4l6 8zM3 21.5c1.5 0 1.5-.8 3-.8s1.5.8 3 .8 1.5-.8 3-.8 1.5.8 3 .8 1.5-.8 3-.8 1.5.8 3 .8"/>',
  fish: '<path d="M3 12c3-4.500 9.500-5.500 13.500-1.500L20.500 7v10l-4-3.500C12.500 17.500 6 16.500 3 12zM7.500 11h.1"/>',
  pocket: '<path d="M5.5 5h13v8.5a6.5 6.5 0 0 1-13 0zM5.5 9h13"/>',
  block: '<path d="M12 3.5l7 2.6v5.4c0 4.3-2.9 7.4-7 9-4.1-1.6-7-4.7-7-9V6.1z"/>',
  push: '<path d="M4 12h12M11.5 6.5 17 12l-5.5 5.5M20.5 5v14"/>',
  lamp: '<path d="M12 3.5a5.6 5.6 0 0 0-3.2 10.2c.7.6 1 1.2 1 2v.6h4.4v-.6c0-.8.3-1.4 1-2A5.6 5.6 0 0 0 12 3.5ZM10 18.6h4M10.7 21h2.6"/>',
  handbrake: '<circle cx="12" cy="12" r="8.2"/><path d="M10 16.5v-9h3.2a2.7 2.7 0 0 1 0 5.4H10"/>',
};

const GROUPS: Record<Mode, ButtonSpec[]> = {
  walk: [
    { label: "Crouch", key: "KeyC", icon: ICON.crouch, cls: "crouch", when: s => !s.fight && !s.seated },
    { label: "Block", key: "KeyZ", hold: true, icon: ICON.block, cls: "crouch", when: s => !!s.fight },
    { label: "Pocket", key: "KeyX", hold: true, icon: ICON.pocket, cls: "pocket", when: s => !s.fight },
    { label: "Push", key: "KeyL", icon: ICON.push, cls: "pocket", when: s => !!s.fight },
    { label: "Get in", key: "KeyE", icon: ICON.door, cls: "accent getin", when: s => s.prompting && !s.action && !s.byPlane },
    { label: "Enter Plane", key: "KeyE", icon: ICON.plane, cls: "accent getin", when: s => !!s.byPlane },
    { label: "Open", key: "KeyE", icon: ICON.door, cls: "accent getin act", when: s => !!s.action && !!s.door && !s.byPlane && !s.byBoat },
    { label: "Use", key: "KeyE", icon: ICON.hand, cls: "accent getin act does", when: s => !!s.action && !s.door && !s.byPlane && !s.byBoat },
    { label: "Get on", key: "KeyE", icon: ICON.boat, cls: "accent getin", when: s => !!s.byBoat && !s.byPlane },
    { label: "Punch", key: "punch", icon: ICON.punch, cls: "big punch", when: s => !s.seated || !!s.fight },
    { label: "Jump", key: "Space", icon: ICON.jump, cls: "big jump", when: s => !s.seated || !!s.fight },
  ],
  drive: [
    { label: "Handbrake", key: "Space", hold: true, icon: ICON.handbrake, cls: "small hand" },
    { label: "Get out", key: "KeyE", icon: ICON.door, cls: "accent small out" },
    { label: "Brake", key: "KeyS", hold: true, cls: "pedal brake" },
    { label: "Gas", key: "KeyW", hold: true, cls: "pedal gas" },
  ],
  // (the stick flies it, on the left; the power and the brake as pedals under the right thumb, the rest round them)
  plane: [
    { label: "Get out", key: "KeyE", icon: ICON.door, cls: "accent small pl-out", when: s => !!s.plane?.stopped },
    { label: "Weapon", key: "KeyC", cls: "small pl-arm", when: s => !!s.plane?.range },
    { label: "Fire", key: "Space", hold: true, cls: "accent small pl-fire", when: s => !!s.plane?.range },
    { label: "Runway", key: "KeyX", icon: ICON.plane, cls: "small pl-auto", when: s => !!s.plane?.ground },
    { label: "Auto", key: "KeyX", icon: ICON.plane, cls: "small pl-auto", when: s => !s.plane?.ground },
    { label: "Spoilers", key: "KeyB", cls: "small pl-spoil" },
    { label: "Gear", key: "KeyG", cls: "small pl-gear", when: s => !s.plane?.ground },
    { label: "Flaps −", key: "KeyR", cls: "small pl-less" },
    { label: "Flaps +", key: "KeyF", cls: "small pl-more" },
    { label: "◀", key: "KeyA", hold: true, cls: "small pl-left" },
    { label: "▶", key: "KeyD", hold: true, cls: "small pl-right" },
    { label: "Brake", key: "KeyS", hold: true, cls: "pedal brake" },
    { label: "Power", key: "KeyW", hold: true, cls: "pedal gas" },
  ],
  // (the stick steers it, on the left)
  boat: [
    { label: "Get off", key: "KeyE", icon: ICON.door, cls: "accent small out", when: s => !!s.boat?.off },
    { label: "Lights", key: "KeyL", icon: ICON.lamp, cls: "small lights" },
    { label: "Fish", key: "KeyF", icon: ICON.fish, cls: "small fish", when: s => !!s.boat?.fish },
    { label: "Astern", key: "KeyS", hold: true, cls: "pedal brake" },
    { label: "Gas", key: "KeyW", hold: true, cls: "pedal gas" },
  ],
  // (one button under the thumb, held and let go of: it says what it does)
  fish: [
    { label: "Put away", key: "KeyZ", cls: "small away", when: s => !!s.fish && !s.fish.held && !s.fish.busy && !s.fish.on },
    { label: "Let go", key: "KeyZ", cls: "small away", when: s => !!s.fish && (s.fish.held || !!s.fish.on) },
    { label: "Keep", key: "KeyE", icon: ICON.fish, cls: "accent small keep", when: s => !!s.fish?.held && s.fish.room },
    { label: "Cast", key: "Space", hold: true, cls: "big reel", when: s => !!s.fish && !s.fish.held && !s.fish.busy },
  ],
  ferry: [{ label: "Hurry", key: "KeyE", icon: ICON.boat, cls: "accent", when: s => s.prompting }],
  // (its own screen's touched: the stick on the left still walks)
  phone: [],
  hover: [
    { label: "Up", key: "Space", hold: true },
    { label: "Down", key: "KeyC", hold: true },
    { label: "Fast", key: "ShiftLeft", hold: true },
    { label: "Land", key: "Enter", cls: "accent" },
  ],
  photo: [
    { label: "Up", key: "Space", hold: true },
    { label: "Down", key: "KeyC", hold: true },
  ],
  map: [],
};

/** the top bar: [label, key, shown in which modes] */
const TOP: { label: string; title: string; key: string; modes: Mode[] }[] = [
  { label: "Map", title: "Map of Kuwait", key: "Tab", modes: ["walk", "drive", "plane", "boat", "fish", "ferry", "map"] },
  { label: "Phone", title: "Phone", key: "KeyM", modes: ["walk", "phone"] },
  { label: "Car", title: "Bring a vehicle", key: "KeyB", modes: ["walk"] },
  { label: "View", title: "First person, or from behind", key: "KeyV", modes: ["walk", "drive", "plane", "boat"] },
  { label: "Gesture", title: "Wave, thumbs up, one moment…", key: "KeyT", modes: ["walk"] },
  { label: "Video", title: "YouTube on the car's screen", key: "KeyU", modes: ["drive"] },
  { label: "Fly", title: "Hover over the map", key: "KeyO", modes: ["walk", "drive", "hover"] },
  { label: "Photo", title: "Photo mode", key: "KeyK", modes: ["walk", "drive", "plane", "boat", "fish", "ferry", "photo"] },
  { label: "Menu", title: "Menu", key: "KeyP", modes: ["walk", "drive", "plane", "boat", "fish", "ferry"] },
];

export class TouchControls {
  readonly el = document.createElement("div");
  private readonly stick = document.createElement("div");
  private readonly knob = document.createElement("div");
  private readonly pads = new Map<Mode, HTMLElement>();
  private readonly shown = new Map<HTMLElement, (s: TouchState) => boolean>();
  private readonly tops: { b: HTMLButtonElement; modes: Mode[] }[] = [];
  private paused = false;
  private mode: Mode | null = null;
  private state: TouchState = { driving: false, prompting: false, phone: false, map: false, hover: false, paused: false };
  /** the thumb on the stick, and the one dragging the view */
  private stickTouch: { id: number; x: number; y: number } | null = null;
  private lookTouch: { id: number; x: number; y: number } | null = null;
  /** the steering wheel: how far it's turned (radians, + clockwise), and the thumb turning it */
  private readonly wheel = document.createElement("div");
  private readonly wheelFace = document.createElement("div");
  /** where the thumb has turned it to, and where it's drawn (following smoothly), with its spin */
  private wheelTarget = 0;
  private wheelAngle = 0;
  private wheelSpin = 0;
  private wheelTouch: { id: number; last: number | null } | null = null;
  private wheelFrame = 0;
  private wheelLast = 0;
  private readonly fpsChip = document.createElement("span");
  /** the screen's refresh (Hz), shown with the frame rate */
  hz = 60;
  /** the frame rate's wanted (the settings' Graphics page) */
  set showFps(on: boolean) { this.fpsChip.hidden = !on; }

  constructor(stage: HTMLElement, private readonly input: Input) {
    this.el.className = "touch";
    this.stick.className = "t-stick";
    this.knob.className = "t-knob";
    this.stick.append(this.knob);
    this.el.append(this.stick);
    // the steering wheel, turned by the thumb
    this.wheel.className = "t-wheel";
    this.wheelFace.className = "t-wheel-face";
    const img = document.createElement("img");
    img.src = `${import.meta.env.BASE_URL}assets/ui/steering-wheel.webp`;
    img.alt = "";
    img.draggable = false;
    img.decoding = "async";
    this.wheelFace.append(img);
    this.wheel.append(this.wheelFace);
    this.el.append(this.wheel);

    for (const [mode, specs] of Object.entries(GROUPS) as [Mode, ButtonSpec[]][]) {
      const g = document.createElement("div");
      g.className = `t-group t-${mode}`;
      for (const spec of specs) g.append(this.button(spec));
      this.pads.set(mode, g);
      this.el.append(g);
    }

    const top = document.createElement("div");
    top.className = "t-top";
    // the frame rate, against the screen's refresh
    this.fpsChip.className = "t-fps";
    this.fpsChip.hidden = true;
    top.append(this.fpsChip);
    for (const t of TOP) {
      const b = this.tap(t.label, t.title, () => input.touchTap(t.key));
      this.tops.push({ b, modes: t.modes });
      top.append(b);
    }
    // full screen, where the browser lets a page have it (not on an iPhone)
    const full = fullScreen();
    if (full) top.append(this.tap("⛶", "Full screen", () => full.set(!full.on())));
    // (the top bar stays above the map screen, so the map can be closed again)
    stage.append(this.el, top);
    this.topBar = top;

    // the stick and the look: any touch that isn't on a button
    this.el.addEventListener("pointerdown", e => this.down(e));
    this.el.addEventListener("pointermove", e => this.move(e));
    for (const ev of ["pointerup", "pointercancel"] as const) this.el.addEventListener(ev, e => this.up(e));
    this.el.addEventListener("contextmenu", e => e.preventDefault());
    noPageZoom(this.el);
    // (a page that goes to the background mid-press never sees the thumb come up)
    document.addEventListener("visibilitychange", () => { if (document.hidden) this.release(); });
    window.addEventListener("pointerdown", e => { if (this.away && e.pointerType === "touch") this.input.touchFirst(); }, true);
    this.update(this.state);
  }

  private away = false;
  private verb = "";
  private reel = "Cast";
  private readonly topBar: HTMLElement;

  /** Another button for the end of the top bar, shown always; `f` runs on the press itself. */
  addTop(label: string, title: string, f: () => void): HTMLButtonElement {
    const b = this.tap(label, title, f);
    this.topBar.append(b);
    return b;
  }

  /** show the buttons for what the game is doing now (call once a frame) */
  update(s: TouchState): void {
    this.state = s;
    // (a controller in hand: the thumbs' controls are out of the way till the screen's touched)
    const away = this.input.controller && this.input.lastDevice === "controller";
    if (away !== this.away) { this.away = away; this.visible = !away; }
    const mode = modeOf(s);
    if (mode !== this.mode) {
      // (a thumb looking round goes on looking round: getting into a car, or out)
      const look = keepsLook(this.mode, mode) ? this.lookTouch : null;
      this.mode = mode;
      this.release();
      this.lookTouch = look;
      this.el.dataset.mode = mode;
      for (const [m, g] of this.pads) g.hidden = m !== mode;
      for (const t of this.tops) t.b.hidden = !t.modes.includes(mode);
    }
    // (only what's changed is told to the page)
    const verb = s.action && !s.door ? verbOf(s.action) : null;
    if (verb && verb !== this.verb) { this.verb = verb; const b = this.el.querySelector<HTMLElement>(".t-btn.does"); if (b) { b.querySelector("span")!.textContent = verb; b.setAttribute("aria-label", s.action!); } }
    const reel = s.fish?.reel; if (reel && reel !== this.reel) { this.reel = reel; const b = this.el.querySelector<HTMLElement>(".t-btn.reel"); if (b) { b.querySelector("span")!.textContent = reel; b.setAttribute("aria-label", reel); } }
    for (const [b, when] of this.shown) { const hide = !when(s); if (b.hidden !== hide) b.hidden = hide; }
    if (this.paused !== s.paused) this.topBar.classList.toggle("paused", this.paused = s.paused);
  }

  /** the frame rate to show (once in a while) */
  set fps(v: number) {
    const text = `${Math.round(v)} fps · ${this.hz} Hz`;
    if (this.fpsChip.textContent !== text) this.fpsChip.textContent = text;
  }

  /**
   * The wheel's own animation, every frame the screen draws (not the game's, which can be slower):
   * the drawn wheel chases the thumb, or straight when it's let go, and steers as it turns.
   */
  private animateWheel(): void {
    if (this.wheelFrame) return;
    this.wheelLast = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - this.wheelLast) / 1000));
      this.wheelLast = now;
      const held = !!this.wheelTouch;
      [this.wheelAngle, this.wheelSpin] = springStep(this.wheelAngle, this.wheelSpin, held ? this.wheelTarget : 0, held ? WHEEL_FOLLOW : WHEEL_RETURN, dt);
      this.wheelFace.style.transform = `rotate(${this.wheelAngle}rad) translateZ(0)`;
      this.input.touchSteer(wheelSteer(this.wheelAngle));
      this.wheelFrame = held || this.wheelAngle !== 0 || this.wheelSpin !== 0 ? requestAnimationFrame(tick) : 0;
    };
    this.wheelFrame = requestAnimationFrame(tick);
  }

  /** the angle (radians, clockwise from the right) of a point on screen about the wheel's middle, or null at its middle */
  private wheelAngleAt(e: PointerEvent): number | null {
    const r = this.wheel.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    return Math.hypot(dx, dy) < WHEEL_HUB ? null : Math.atan2(dy, dx);
  }

  set visible(v: boolean) {
    this.el.hidden = !v;
    this.topBar.hidden = !v;
    if (!v) this.release();
  }

  /** let go of everything (a mode change, the page hidden) */
  private release(): void {
    this.stickTouch = this.lookTouch = this.wheelTouch = null;
    this.wheelAngle = this.wheelTarget = this.wheelSpin = 0;
    if (this.wheelFrame) cancelAnimationFrame(this.wheelFrame);
    this.wheelFrame = 0;
    this.wheelFace.style.transform = "";
    this.wheel.classList.remove("held");
    this.stick.classList.remove("on");
    this.input.touchRelease();
    for (const b of this.el.querySelectorAll(".held")) b.classList.remove("held");
  }

  private button(spec: ButtonSpec): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `t-btn ${spec.cls ?? ""}`;
    if (spec.icon) b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${spec.icon}</svg>`;
    const t = document.createElement("span");
    t.textContent = spec.label;
    b.append(t);
    b.setAttribute("aria-label", spec.label);
    if (spec.when) this.shown.set(b, spec.when);
    b.addEventListener("pointerdown", e => {
      e.preventDefault();
      e.stopPropagation();
      try { b.setPointerCapture?.(e.pointerId); } catch { /* (a pointer that's already gone) */ }
      b.classList.add("held");
      if (spec.key === "punch") this.input.touchPunch();
      else if (spec.hold) this.input.touchHold(spec.key, true);
      else this.input.touchTap(spec.key);
      this.input.buzz(8);
    });
    const up = (e: PointerEvent) => {
      e.stopPropagation();
      b.classList.remove("held");
      if (spec.hold) this.input.touchHold(spec.key, false);
    };
    b.addEventListener("pointerup", up);
    b.addEventListener("pointercancel", up);
    b.addEventListener("lostpointercapture", up);
    return b;
  }

  private tap(label: string, title: string, f: () => void): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "t-top-btn";
    b.textContent = label;
    b.title = title;
    b.setAttribute("aria-label", title);
    b.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); f(); });
    return b;
  }

  private down(e: PointerEvent): void {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    try { this.el.setPointerCapture?.(e.pointerId); } catch { /* (a pointer that's already gone) */ }
    const r = this.el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    // at the wheel, a thumb on the left takes hold of the steering wheel (wherever it lands: it turns
    // the wheel by going round its middle)
    if (this.mode === "drive" && !this.wheelTouch && onStickSide(x, r.width)) {
      this.wheelTouch = { id: e.pointerId, last: this.wheelAngleAt(e) };
      // (taking hold of it mid-return: from where it is now)
      this.wheelTarget = this.wheelAngle;
      this.wheel.classList.add("held");
      this.animateWheel();
      return;
    }
    // (no stick on the map or the phone: a drag there looks round, or nothing)
    if (this.mode !== "drive" && !this.stickTouch && onStickSide(x, r.width) && this.mode !== "map" && this.mode !== "ferry") {
      this.stickTouch = { id: e.pointerId, x, y };
      this.stick.style.left = `${x}px`;
      this.stick.style.top = `${y}px`;
      this.knob.style.transform = "translate(-50%, -50%)";
      this.stick.classList.add("on");
      this.input.touchMove(0, 0);
    } else if (!this.lookTouch) this.lookTouch = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }

  private move(e: PointerEvent): void {
    const s = this.stickTouch, l = this.lookTouch, w = this.wheelTouch;
    if (w && w.id === e.pointerId) {
      // (every sample the screen took since the last event, so a quick turn is followed all the way)
      const samples = e.getCoalescedEvents?.() ?? [];
      for (const p of samples.length ? samples : [e]) {
        const a = this.wheelAngleAt(p);
        if (a !== null && w.last !== null) {
          const was = this.wheelTarget;
          this.wheelTarget = Math.max(-WHEEL_LOCK, Math.min(WHEEL_LOCK, was + angleStep(w.last, a)));
          // (a tick as it reaches full lock, and as it passes straight)
          if ((Math.abs(this.wheelTarget) >= WHEEL_LOCK && Math.abs(was) < WHEEL_LOCK) || (was !== 0 && Math.sign(was) !== Math.sign(this.wheelTarget))) this.input.buzz(5);
        }
        w.last = a;
      }
    } else if (s && s.id === e.pointerId) {
      const r = this.el.getBoundingClientRect();
      const v = stickReading(e.clientX - r.left - s.x, e.clientY - r.top - s.y);
      this.knob.style.transform = `translate(calc(-50% + ${v.kx}px), calc(-50% + ${v.ky}px))`;
      this.stick.classList.toggle("run", Math.hypot(v.x, v.y) >= 0.92 && this.mode === "walk");
      this.input.touchMove(v.x, v.y);
    } else if (l && l.id === e.pointerId) {
      this.input.touchLook(e.clientX - l.x, e.clientY - l.y);
      l.x = e.clientX;
      l.y = e.clientY;
    }
  }

  private up(e: PointerEvent): void {
    if (this.wheelTouch?.id === e.pointerId) {
      this.wheelTouch = null;
      this.wheel.classList.remove("held");
      this.animateWheel();
    }
    if (this.stickTouch?.id === e.pointerId) {
      this.stickTouch = null;
      this.stick.classList.remove("on", "run");
      this.input.touchMove(0, 0);
    }
    if (this.lookTouch?.id === e.pointerId) this.lookTouch = null;
  }
}

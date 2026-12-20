import type { Input } from "../../engine/core/Input";

/**
 * On-screen controls for a touch screen. Put a thumb down anywhere on the left of the screen and a
 * stick appears under it: push to walk, to the edge to run. At the wheel the left of the screen is a
 * steering wheel instead: turn it with your thumb, and it springs back straight when you let go; the
 * pedals are on the right. Drag anywhere else to look round. The buttons on the right change with what you're doing: on foot, at the wheel,
 * with the phone out, flying over the map. Along the top: the map, the phone, a car, hover mode,
 * pause, full screen and the playtest panel.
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

/** The wheel let go: it turns itself back to the middle, mostly within a quarter of a second. */
export function centreWheel(a: number, dt: number): number {
  const n = a * Math.exp(-14 * dt);
  return Math.abs(n) < 0.004 ? 0 : n;
}

/** Is a touch at `x` (CSS px) on the stick's side of a screen `width` wide? */
export function onStickSide(x: number, width: number): boolean {
  return x < width * 0.45;
}

type Mode = "walk" | "drive" | "phone" | "map" | "hover";

export function modeOf(s: TouchState): Mode {
  if (s.map) return "map";
  if (s.hover) return "hover";
  if (s.phone) return "phone";
  if (s.driving) return "drive";
  return "walk";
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
  door: '<path d="M6 20.5V4h9.5l2.5 2.5v14M4 20.5h16M13 12.5h2"/>',
  handbrake: '<circle cx="12" cy="12" r="8.2"/><path d="M10 16.5v-9h3.2a2.7 2.7 0 0 1 0 5.4H10"/>',
};

const GROUPS: Record<Mode, ButtonSpec[]> = {
  walk: [
    { label: "Crouch", key: "KeyC", icon: ICON.crouch, cls: "crouch" },
    { label: "Get in", key: "KeyE", icon: ICON.door, cls: "accent getin", when: s => s.prompting },
    { label: "Punch", key: "punch", icon: ICON.punch, cls: "big punch" },
    { label: "Jump", key: "Space", icon: ICON.jump, cls: "big jump" },
  ],
  drive: [
    { label: "Handbrake", key: "Space", hold: true, icon: ICON.handbrake, cls: "small hand" },
    { label: "Get out", key: "KeyE", icon: ICON.door, cls: "accent small out" },
    { label: "Brake", key: "KeyS", hold: true, cls: "pedal brake" },
    { label: "Gas", key: "KeyW", hold: true, cls: "pedal gas" },
  ],
  phone: [
    { label: "▲", key: "ArrowUp", cls: "pad up" },
    { label: "◀", key: "ArrowLeft", cls: "pad left" },
    { label: "OK", key: "Enter", cls: "pad mid" },
    { label: "▶", key: "ArrowRight", cls: "pad right" },
    { label: "▼", key: "ArrowDown", cls: "pad down" },
    { label: "Back", key: "Escape", cls: "pad back" },
  ],
  hover: [
    { label: "Up", key: "Space", hold: true },
    { label: "Down", key: "KeyC", hold: true },
    { label: "Fast", key: "ShiftLeft", hold: true },
    { label: "Land", key: "Enter", cls: "accent" },
  ],
  map: [],
};

/** the top bar: [label, key, shown in which modes] */
const TOP: { label: string; title: string; key: string; modes: Mode[] }[] = [
  { label: "Map", title: "Map of Kuwait", key: "Tab", modes: ["walk", "drive", "map"] },
  { label: "Phone", title: "Phone", key: "KeyM", modes: ["walk", "phone"] },
  { label: "Car", title: "Bring a vehicle", key: "KeyB", modes: ["walk"] },
  { label: "Fly", title: "Hover over the map", key: "KeyO", modes: ["walk", "drive", "hover"] },
  { label: "Pause", title: "Pause", key: "KeyP", modes: ["walk", "drive"] },
];

export class TouchControls {
  readonly el = document.createElement("div");
  private readonly stick = document.createElement("div");
  private readonly knob = document.createElement("div");
  private readonly pads = new Map<Mode, HTMLElement>();
  private readonly shown = new Map<HTMLElement, (s: TouchState) => boolean>();
  private readonly tops: { b: HTMLButtonElement; modes: Mode[] }[] = [];
  private mode: Mode | null = null;
  private state: TouchState = { driving: false, prompting: false, phone: false, map: false, hover: false, paused: false };
  /** the thumb on the stick, and the one dragging the view */
  private stickTouch: { id: number; x: number; y: number } | null = null;
  private lookTouch: { id: number; x: number; y: number } | null = null;
  /** the steering wheel: how far it's turned (radians, + clockwise), and the thumb turning it */
  private readonly wheel = document.createElement("div");
  private readonly wheelFace = document.createElement("div");
  private wheelAngle = 0;
  private wheelTouch: { id: number; last: number | null } | null = null;
  private lastFrame = 0;
  private readonly fpsChip = document.createElement("span");
  /** the screen's refresh (Hz), shown with the frame rate */
  hz = 60;

  constructor(stage: HTMLElement, private readonly input: Input, onPanel: () => void) {
    this.el.className = "touch";
    this.stick.className = "t-stick";
    this.knob.className = "t-knob";
    this.stick.append(this.knob);
    this.el.append(this.stick);
    // the steering wheel: a rim with three spokes and a mark at the top, to see how far it's turned
    this.wheel.className = "t-wheel";
    this.wheelFace.className = "t-wheel-face";
    this.wheelFace.innerHTML = `<svg viewBox="0 0 200 200" aria-hidden="true">
      <defs><linearGradient id="t-rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a525c"/><stop offset="1" stop-color="#15191e"/></linearGradient>
      <radialGradient id="t-hub" cx=".45" cy=".35" r=".7"><stop offset="0" stop-color="#5a636e"/><stop offset="1" stop-color="#1b2026"/></radialGradient></defs>
      <circle cx="100" cy="100" r="86" fill="none" stroke="rgb(0 0 0 / .35)" stroke-width="24"/>
      <circle cx="100" cy="100" r="86" fill="none" stroke="url(#t-rim)" stroke-width="20"/>
      <circle cx="100" cy="100" r="86" fill="none" stroke="rgb(255 255 255 / .22)" stroke-width="2" stroke-dasharray="3 7"/>
      <path d="M100 100 L28 92 Q24 108 30 116 L84 120 Z M100 100 L172 92 Q176 108 170 116 L116 120 Z M88 118 L112 118 L108 178 Q100 182 92 178 Z" fill="url(#t-rim)" stroke="rgb(255 255 255 / .18)" stroke-width="1.5"/>
      <circle cx="100" cy="104" r="27" fill="url(#t-hub)" stroke="rgb(255 255 255 / .3)" stroke-width="2"/>
      <rect x="94" y="8" width="12" height="20" rx="3" fill="#ffd36b"/>
    </svg>`;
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
    top.append(this.fpsChip);
    for (const t of TOP) {
      const b = this.tap(t.label, t.title, () => input.touchTap(t.key));
      this.tops.push({ b, modes: t.modes });
      top.append(b);
    }
    // full screen, where the browser lets a page have it (not on an iPhone)
    const root = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    if (root.requestFullscreen || root.webkitRequestFullscreen) {
      top.append(this.tap("⛶", "Full screen", () => {
        if (document.fullscreenElement) void document.exitFullscreen();
        else if (root.requestFullscreen) void root.requestFullscreen().then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.("landscape")).catch(() => {});
        else root.webkitRequestFullscreen?.();
      }));
    }
    top.append(this.tap("⚙", "Playtest panel", onPanel));
    // (the top bar stays above the map screen, so the map can be closed again)
    stage.append(this.el, top);
    this.topBar = top;

    // the stick and the look: any touch that isn't on a button
    this.el.addEventListener("pointerdown", e => this.down(e));
    this.el.addEventListener("pointermove", e => this.move(e));
    for (const ev of ["pointerup", "pointercancel"] as const) this.el.addEventListener(ev, e => this.up(e));
    this.el.addEventListener("contextmenu", e => e.preventDefault());
    // (a page that goes to the background mid-press never sees the thumb come up)
    document.addEventListener("visibilitychange", () => { if (document.hidden) this.release(); });
    this.update(this.state);
  }

  private readonly topBar: HTMLElement;

  /** show the buttons for what the game is doing now (call once a frame) */
  update(s: TouchState): void {
    this.state = s;
    const mode = modeOf(s);
    if (mode !== this.mode) {
      this.mode = mode;
      this.release();
      this.el.dataset.mode = mode;
      for (const [m, g] of this.pads) g.hidden = m !== mode;
      for (const t of this.tops) t.b.hidden = !t.modes.includes(mode);
    }
    for (const [b, when] of this.shown) b.hidden = !when(s);
    this.topBar.classList.toggle("paused", s.paused);
    // the wheel, let go, turns itself back straight (and steers as it does)
    const now = performance.now(), dt = this.lastFrame ? Math.min(0.1, (now - this.lastFrame) / 1000) : 0;
    this.lastFrame = now;
    if (mode === "drive" && !this.wheelTouch && this.wheelAngle !== 0) {
      this.wheelAngle = centreWheel(this.wheelAngle, dt);
      this.turnWheel();
    }
  }

  /** the frame rate to show (once in a while) */
  set fps(v: number) {
    this.fpsChip.textContent = `${Math.round(v)} fps · ${this.hz} Hz`;
  }

  /** draw the wheel where it's turned, and steer by it */
  private turnWheel(): void {
    this.wheelFace.style.transform = `rotate(${this.wheelAngle}rad)`;
    this.input.touchMove(wheelSteer(this.wheelAngle), 0);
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
    this.wheelAngle = 0;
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
      navigator.vibrate?.(8);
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
      this.wheel.classList.add("held");
      return;
    }
    // (no stick on the map or the phone: a drag there looks round, or nothing)
    if (this.mode !== "drive" && !this.stickTouch && onStickSide(x, r.width) && this.mode !== "map") {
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
      const a = this.wheelAngleAt(e);
      if (a !== null && w.last !== null) {
        const was = this.wheelAngle;
        this.wheelAngle = Math.max(-WHEEL_LOCK, Math.min(WHEEL_LOCK, was + angleStep(w.last, a)));
        // (a tick as it reaches full lock, and as it passes straight)
        if ((Math.abs(this.wheelAngle) >= WHEEL_LOCK && Math.abs(was) < WHEEL_LOCK) || (was !== 0 && Math.sign(was) !== Math.sign(this.wheelAngle))) navigator.vibrate?.(5);
        this.turnWheel();
      }
      w.last = a;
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
    }
    if (this.stickTouch?.id === e.pointerId) {
      this.stickTouch = null;
      this.stick.classList.remove("on", "run");
      this.input.touchMove(0, 0);
    }
    if (this.lookTouch?.id === e.pointerId) this.lookTouch = null;
  }
}

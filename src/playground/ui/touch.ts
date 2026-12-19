import type { Input } from "../../engine/core/Input";

/**
 * On-screen controls for a touch screen. Put a thumb down anywhere on the left of the screen and a
 * stick appears under it: push to walk, to the edge to run (at the wheel it steers). Drag anywhere
 * else to look round. The buttons on the right change with what you're doing: on foot, at the wheel,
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
  /** the key it stands for; "punch" for the punch */
  key: string;
  /** held (as long as the thumb's on it), or tapped */
  hold?: boolean;
  cls?: string;
  /** shown only when this is true */
  when?: (s: TouchState) => boolean;
}

const GROUPS: Record<Mode, ButtonSpec[]> = {
  walk: [
    { label: "Jump", key: "Space", cls: "big" },
    { label: "Punch", key: "punch", cls: "big" },
    { label: "Crouch", key: "KeyC" },
    { label: "Get in", key: "KeyE", cls: "accent", when: s => s.prompting },
  ],
  drive: [
    { label: "Gas", key: "KeyW", hold: true, cls: "big go" },
    { label: "Brake", key: "KeyS", hold: true, cls: "big stop" },
    { label: "Handbrake", key: "Space", hold: true },
    { label: "Get out", key: "KeyE", cls: "accent" },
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

  constructor(stage: HTMLElement, private readonly input: Input, onPanel: () => void) {
    this.el.className = "touch";
    this.stick.className = "t-stick";
    this.knob.className = "t-knob";
    this.stick.append(this.knob);
    this.el.append(this.stick);

    for (const [mode, specs] of Object.entries(GROUPS) as [Mode, ButtonSpec[]][]) {
      const g = document.createElement("div");
      g.className = `t-group t-${mode}`;
      for (const spec of specs) g.append(this.button(spec));
      this.pads.set(mode, g);
      this.el.append(g);
    }

    const top = document.createElement("div");
    top.className = "t-top";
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
  }

  set visible(v: boolean) {
    this.el.hidden = !v;
    this.topBar.hidden = !v;
    if (!v) this.release();
  }

  /** let go of everything (a mode change, the page hidden) */
  private release(): void {
    this.stickTouch = this.lookTouch = null;
    this.stick.classList.remove("on");
    this.input.touchRelease();
    for (const b of this.el.querySelectorAll(".held")) b.classList.remove("held");
  }

  private button(spec: ButtonSpec): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `t-btn ${spec.cls ?? ""}`;
    b.textContent = spec.label;
    b.setAttribute("aria-label", spec.label);
    if (spec.when) this.shown.set(b, spec.when);
    b.addEventListener("pointerdown", e => {
      e.preventDefault();
      e.stopPropagation();
      b.setPointerCapture?.(e.pointerId);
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
    this.el.setPointerCapture?.(e.pointerId);
    const r = this.el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    // (no stick on the map or the phone: a drag there looks round, or nothing)
    if (!this.stickTouch && onStickSide(x, r.width) && this.mode !== "map") {
      this.stickTouch = { id: e.pointerId, x, y };
      this.stick.style.left = `${x}px`;
      this.stick.style.top = `${y}px`;
      this.knob.style.transform = "translate(-50%, -50%)";
      this.stick.classList.add("on");
      this.input.touchMove(0, 0);
    } else if (!this.lookTouch) this.lookTouch = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }

  private move(e: PointerEvent): void {
    const s = this.stickTouch, l = this.lookTouch;
    if (s && s.id === e.pointerId) {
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
    if (this.stickTouch?.id === e.pointerId) {
      this.stickTouch = null;
      this.stick.classList.remove("on", "run");
      this.input.touchMove(0, 0);
    }
    if (this.lookTouch?.id === e.pointerId) this.lookTouch = null;
  }
}

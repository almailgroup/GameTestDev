/**
 * Keyboard, mouse and controller, read once a frame into one set of controls.
 *
 * Keyboard: WASD or arrows to walk, hold Shift to run, Space to jump, click to punch.
 * Mouse: drag on the view to look around; double-click it for mouse look (Esc lets go); scroll zooms.
 *
 * Controller: laid out for an Xbox Series X|S (or Xbox One) controller, which browsers report in the
 * "standard" layout. Other controllers in that layout work the same (PlayStation: Cross = A,
 * Circle = B, Square = X, Triangle = Y). What each button does is in playground/ui/controls.ts.
 */

/** what's being played with: keys and mouse, a controller, or a touch screen's on-screen controls */
export type Device = "keyboard" | "controller" | "touch";

export interface Controls {
  /** -1 … 1: right (+) / left, forward (+) / back */
  moveX: number;
  moveY: number;
  /** -1 … 1: how far a vehicle's wheel is turned, right (+) / left. Its own reading: a pedal held never weakens it */
  steer: number;
  /** run (held) */
  sprint: boolean;
  /** sprint flat out: Shift tapped twice and held, or the left stick clicked while RT is held */
  dash: boolean;
  /** punch (a click, or X / RB on a controller) */
  punch: boolean;
  /** pressed this frame */
  jump: boolean;
  /** crouch / stand up: pressed this frame (C, or the left stick pressed in) */
  crouch: boolean;
  /** radians to turn the camera this frame */
  lookX: number;
  lookY: number;
  /** zoom steps this frame (+ out) */
  zoom: number;
  /** 0 … 1: how far the left trigger is pulled (brings the camera in, over the shoulder) */
  aim: number;
  /** which device was used last, for hints */
  device: Device;
}

/** Moving about a menu (the phone): taps this frame. */
export interface Nav {
  dx: -1 | 0 | 1;
  dy: -1 | 0 | 1;
  select: boolean;
  back: boolean;
}

/** and about the game's own menu: its pages, and left or right still held */
export interface MenuNav extends Nav { page: -1 | 0 | 1; sideways: boolean }

/** The controller's buttons, in the browser's standard layout (Xbox names). */
export const PAD = {
  A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, View: 8, Menu: 9, LS: 10, RS: 11,
  Up: 12, Down: 13, Left: 14, Right: 15,
  /** a PlayStation controller's touchpad, pressed (an Xbox one has none) */
  Touchpad: 17,
} as const;
export type PadButton = keyof typeof PAD;

const MOUSE_SENS = 0.0042;
/** radians per pixel dragged on a touch screen */
const TOUCH_SENS = 0.0065;
/** the on-screen stick pushed this far out runs */
const TOUCH_RUN = 0.92;
/** radians a second with the right stick all the way over (before it speeds up) */
const STICK_LOOK = 3.0;
/** held all the way over, the turn speeds up to this many times faster over `RAMP_TIME` */
const RAMP = 1.7, RAMP_TIME = 0.45;
/** at the wheel the stick's finer about the middle: half over is a good third of the way (a key's all the way still is) */
const FINE = 1.4;
/** the sticks' dead middle and the outer edge counted as all the way */
const DEAD = 0.14, EDGE = 0.96;
const TRIGGER = 0.35;

/**
 * A stick's reading with a round dead zone (no drift, and no "sticky" diagonals the way two square
 * zones give), scaled so just past the dead zone is just above zero and the edge is one.
 */
export function stick(x: number, y: number, dead = DEAD, edge = EDGE): { x: number; y: number; m: number } {
  const m = Math.hypot(x, y);
  if (m < dead) return { x: 0, y: 0, m: 0 };
  const k = Math.min(1, (m - dead) / (edge - dead));
  return { x: (x / m) * k, y: (y / m) * k, m: k };
}

export class Input {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  /** keys pressed since the last frame with Shift held at that moment */
  private shifted = new Set<string>();
  private lookX = 0;
  private lookY = 0;
  private zoom = 0;
  private dragging: { id: number; x: number; y: number; moved: boolean } | null = null;
  private punches = 0;
  private device: Device = "keyboard";
  /** the on-screen stick (-1 … 1, + right and forward), and keys the on-screen buttons hold */
  private touchStick = { x: 0, y: 0 };
  private touchKeys = new Set<string>();
  /** the on-screen steering wheel */
  private touchWheel = 0;
  /** the controller in use (its index), and its buttons now and last frame */
  private padIndex = -1;
  private held: number[] = [];
  private was: number[] = [];
  private axes: number[] = [0, 0, 0, 0];
  private ramp = 0;
  /** menu stick repeat: the direction held and when it next repeats */
  private navHeld = { dx: 0, dy: 0, next: 0 };
  private menuHeld = { next: 0 };
  /** true while the last pointer press turned into a drag (so it shouldn't count as a click) */
  dragged = false;
  /** false while typing in the panel */
  enabled = true;
  /** false while a menu (the phone) has the controls: `read` then gives no movement or actions */
  gameplay = true;
  /** the phone's out: you can still walk (WASD, left stick), but not run, jump or punch; arrows and the D-pad are the phone's */
  phoneMode = false;
  /** let the controller rumble, and the phone buzz */
  rumbleOn = true;
  /** how fast the view turns with the mouse, a finger and the right stick, × the game's own; and up for down */
  mouseSpeed = 1;
  touchSpeed = 1;
  stickSpeed = 1;
  invertY = false;
  /** the sticks' dead middle, 0 … 1 of their reach */
  deadZone = DEAD;
  /** a controller came or went: its name, and whether it's now connected */
  onPad: ((name: string, connected: boolean, using: boolean) => void) | null = null;

  /** when Shift last went down (ms), and whether it's been tapped twice and held: sprinting */
  private lastShift = -1e9;
  private dashing = false;
  /** the controller's sprint: the left stick clicked while RT is held */
  private padDash = false;

  constructor(private readonly surface: HTMLElement) {
    window.addEventListener("keydown", e => {
      if (this.typing(e)) return;
      // the browser's own shortcuts (Ctrl+R, Cmd+1, Alt+Tab…) aren't the game's keys
      // (and with Cmd down a Mac sends no key-ups: whatever was held isn't any more)
      if (e.metaKey) this.keys.clear();
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // (Enter too: it would press whichever button was clicked last, as well as what it does here)
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab", "Enter", "NumpadEnter"].includes(e.code)) e.preventDefault();
      if (!e.repeat) {
        this.pressed.add(e.code);
        if (e.shiftKey) this.shifted.add(e.code);
        // Shift twice quickly: sprinting flat out for as long as it's held
        if (e.code === "ShiftLeft" || e.code === "ShiftRight") {
          const now = performance.now();
          if (now - this.lastShift < 320) this.dashing = true;
          this.lastShift = now;
        }
      }
      this.keys.add(e.code);
      this.device = "keyboard";
    });
    window.addEventListener("keyup", e => {
      this.keys.delete(e.code);
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") this.dashing = false;
    });
    // the window lost the keyboard: nothing is held any more (its key-ups never come)
    window.addEventListener("blur", () => {
      this.keys.clear();
      this.pressed.clear();
      this.shifted.clear();
      this.dashing = false;
      this.rightHeld = false;
      this.buttons = 0;
      this.dragging = null;
      this.punches = 0;
      this.touchRelease();
    });
    document.addEventListener("pointerlockchange", () => { if (document.pointerLockElement !== surface) { this.rightHeld = false; this.buttons = 0; } });
    window.addEventListener("gamepadconnected", e => {
      // (one the browser has no layout for: its buttons would come out in any order)
      this.known = e.gamepad.mapping === "standard" || e.gamepad.mapping === "xr-standard";
      this.onPad?.(padName(e.gamepad.id), true, false);
    });
    window.addEventListener("gamepaddisconnected", e => {
      const using = e.gamepad.index === this.padIndex && this.device === "controller";
      if (e.gamepad.index === this.padIndex) { this.padIndex = -1; this.held = []; this.was = []; this.device = "keyboard"; }
      this.onPad?.(padName(e.gamepad.id), false, using);
    });

    surface.addEventListener("pointerdown", e => {
      // (a touch screen's touches are the on-screen controls': a tap on the view isn't a punch)
      if (e.pointerType === "touch") return;
      // with the mouse captured, a click punches straight away
      if (document.pointerLockElement === surface) this.buttons = e.buttons;
      if (e.button === 0 && document.pointerLockElement === surface) { this.punches++; return; }
      // with the mouse captured, the right button held aims
      if (e.button === 2 && document.pointerLockElement === surface) { this.rightHeld = true; return; }
      if (e.button !== 0 && e.button !== 2) return;
      this.dragging = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      this.dragged = false;
      // clicking the view takes the keyboard away from the panel
      (document.activeElement as HTMLElement | null)?.blur?.();
    });
    window.addEventListener("pointermove", e => {
      if (document.pointerLockElement === surface) {
        this.lookX += e.movementX * MOUSE_SENS * this.mouseSpeed;
        this.lookY += e.movementY * MOUSE_SENS * this.mouseSpeed;
        this.device = "keyboard";
        // a second button pressed while one is held comes as a move, not a press: a punch while aiming
        if (e.button === 0 && (e.buttons & 1) && !(this.buttons & 1)) this.punches++;
        this.buttons = e.buttons;
        this.rightHeld = !!(e.buttons & 2);
        return;
      }
      const d = this.dragging;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) < 4) return;
      d.moved = true;
      this.dragged = true;
      this.lookX += dx * MOUSE_SENS * this.mouseSpeed;
      this.lookY += dy * MOUSE_SENS * this.mouseSpeed;
      d.x = e.clientX;
      d.y = e.clientY;
    });
    window.addEventListener("pointerup", e => { this.buttons = e.buttons; if (e.button === 2 || !(e.buttons & 2)) this.rightHeld = false; });
    const up = (e: PointerEvent) => {
      if (this.dragging?.id !== e.pointerId) return;
      // a left click that didn't turn into a drag is a punch
      if (e.button === 0 && !this.dragging.moved) this.punches++;
      this.dragging = null;
    };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    // (a double click asks for mouse look: its second click isn't a second punch)
    surface.addEventListener("dblclick", () => { this.punches = Math.max(0, this.punches - 1); void surface.requestPointerLock?.(); });
    surface.addEventListener("contextmenu", e => e.preventDefault());
    // (a notch of a mouse wheel is a step; a trackpad's stream of small scrolls adds up to the same)
    surface.addEventListener("wheel", e => {
      e.preventDefault();
      const px = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 300 : 1);
      this.zoom += Math.max(-1, Math.min(1, px / 100));
    }, { passive: false });
  }

  private typing(e: KeyboardEvent): boolean {
    const t = e.target as HTMLElement | null;
    if (!t) return false;
    const tag = t.tagName;
    return tag === "TEXTAREA" || tag === "SELECT" || (tag === "INPUT" && (t as HTMLInputElement).type !== "range" && (t as HTMLInputElement).type !== "checkbox");
  }

  /** the right mouse button is held (with the mouse captured) */
  private rightHeld = false;
  /** the mouse buttons down at the last pointer event (with the mouse captured) */
  private buttons = 0;

  // ---- the on-screen controls (a touch screen) ----------------------------------------------------

  /** there are on-screen controls: the hints are for them from the start, before the first touch */
  touchFirst(): void { this.device = "touch"; }
  /** the on-screen stick, -1 … 1 each way (+x right, +y forward); pushed to the edge, you run */
  touchMove(x: number, y: number): void {
    this.touchStick.x = x;
    this.touchStick.y = y;
    if (x || y) this.device = "touch";
  }
  /** the on-screen stick as it is (flying a plane reads it by itself) */
  get touchStickNow(): Readonly<{ x: number; y: number }> { return this.touchStick; }
  /**
   * The on-screen steering wheel, -1 … 1 (+ right). Not the stick: the pedals stand for W and S, and
   * a stick gives way to keys held, so with a thumb on the gas the wheel did nothing.
   */
  touchSteer(x: number): void {
    this.touchWheel = x;
    if (x) this.device = "touch";
  }
  /** a drag on the view: pixels across and down */
  touchLook(dx: number, dy: number): void {
    this.lookX += dx * TOUCH_SENS * this.touchSpeed;
    this.lookY += dy * TOUCH_SENS * this.touchSpeed;
    this.device = "touch";
  }
  /** an on-screen button held down or let go, as the key it stands for (KeyboardEvent.code) */
  touchHold(code: string, down: boolean): void {
    if (down) { if (!this.keys.has(code)) this.pressed.add(code); this.keys.add(code); this.touchKeys.add(code); }
    else if (this.touchKeys.delete(code)) this.keys.delete(code);
    this.device = "touch";
  }
  /** an on-screen button tapped, as the key it stands for */
  touchTap(code: string): void {
    this.pressed.add(code);
    this.device = "touch";
  }
  /** the on-screen punch */
  touchPunch(): void {
    this.punches++;
    this.device = "touch";
  }
  /** let go of everything the on-screen controls hold (they were hidden, or the page lost focus) */
  touchRelease(): void {
    for (const c of this.touchKeys) this.keys.delete(c);
    this.touchKeys.clear();
    this.touchStick.x = this.touchStick.y = this.touchWheel = 0;
  }

  get mouseLook(): boolean {
    return document.pointerLockElement === this.surface;
  }

  /** Is a controller connected and in use? */
  get controller(): boolean {
    return this.padIndex >= 0;
  }

  private pad(): Gamepad | null {
    const pads = navigator.getGamepads?.() ?? [];
    const cur = this.padIndex >= 0 ? pads[this.padIndex] : null;
    if (cur?.connected) return cur;
    return null;
  }

  /**
   * Read the controller for this frame (call once, first thing). Takes up whichever controller a
   * button was last pressed on (browsers only show a controller once a button is pressed).
   */
  poll(): void {
    const pads = navigator.getGamepads?.() ?? [];
    for (const p of pads) {
      if (!p?.connected || p.index === this.padIndex) continue;
      // the controller in use is the one last touched: a button, or a stick pushed
      const pushed = stick(p.axes[0] ?? 0, p.axes[1] ?? 0, this.deadZone).m > 0 || stick(p.axes[2] ?? 0, p.axes[3] ?? 0, this.deadZone).m > 0;
      // (not while the one in use is being used: two in use at once would swap every frame, and
      // each swap reads every held button as pressed again)
      const cur = this.pad();
      const busy = !!cur && (cur.buttons.some(b => b.pressed) || stick(cur.axes[0] ?? 0, cur.axes[1] ?? 0, this.deadZone).m > 0 || stick(cur.axes[2] ?? 0, cur.axes[3] ?? 0, this.deadZone).m > 0);
      if (!busy && (pushed || p.buttons.some(b => b.pressed))) { this.padIndex = p.index; this.held = []; this.was = []; this.ramp = 0; }
    }
    const p = this.pad();
    this.was = this.held;
    if (!p) { this.held = []; this.axes = [0, 0, 0, 0]; this.spent.clear(); return; }
    this.held = p.buttons.map(b => b.value);
    this.axes = [p.axes[0] ?? 0, p.axes[1] ?? 0, p.axes[2] ?? 0, p.axes[3] ?? 0];
    if (this.spent.size) this.withhold();
    const moved = stick(this.axes[0]!, this.axes[1]!, this.deadZone).m > 0 || stick(this.axes[2]!, this.axes[3]!, this.deadZone).m > 0;
    if (moved || this.held.some((v, i) => v > (i === PAD.LT || i === PAD.RT ? TRIGGER : 0.5))) this.device = "controller";
  }

  /** held as a menu shut (buttons by number, the sticks as −1 and −2): nobody's until they're let go */
  private spent = new Set<number>();
  /** A menu's shutting: the sticks and buttons of the controller held now read as let go until they really are: these sticks, these triggers, and every other button. */
  spend(sticks: readonly ("LS" | "RS")[], triggers: readonly PadButton[]): void {
    for (const s of sticks) this.spent.add(s === "LS" ? -1 : -2);
    this.held.forEach((v, i) => { if (v > 0.05 && ((i !== PAD.LT && i !== PAD.RT) || triggers.some(t => PAD[t] === i))) this.spent.add(i); });
    this.withhold();
  }
  private withhold(): void {
    for (const i of this.spent) {
      const o = i === -1 ? 0 : 2, on = i < 0 ? stick(this.axes[o]!, this.axes[o + 1]!, this.deadZone).m > 0 : (this.held[i] ?? 0) > 0.05;
      if (!on) this.spent.delete(i);
      else if (i < 0) this.axes[o] = this.axes[o + 1] = 0;
      else this.held[i] = 0;
    }
  }

  /** Is this controller button held? (Triggers: pulled past a third.) */
  /** the device used last */
  get lastDevice(): Device { return this.device; }

  /** a key held down now (KeyboardEvent.code) */
  keyHeld(code: string): boolean { return this.keys.has(code); }

  /** the controller that came last has buttons the browser knows the places of */
  known = true;

  /** a panel over the game that's got these buttons to itself: they're nobody else's while it has */
  private kept: readonly PadButton[] = [];
  /** Keep these buttons (none: give them back; one still held then is nobody's till it's let go). */
  keep(buttons: readonly PadButton[]): void {
    if (this.kept.length && !buttons.length) this.spend([], []);
    this.kept = buttons;
  }
  /** Was this button pressed this frame, for the panel that keeps it? */
  keptTapped(b: PadButton): boolean { const i = PAD[b]; return this.kept.includes(b) && (this.held[i] ?? 0) > 0.5 && (this.was[i] ?? 0) <= 0.5; }

  /** RB's a push here, not another punch (Trouble.ts reads it) */
  pushes = false;
  /** the button that punches, held down */
  get punchHeld(): boolean { return (this.buttons & 1) > 0 || this.padHeld("X"); }

  padHeld(b: PadButton): boolean {
    const i = PAD[b];
    if (this.kept.includes(b)) return false;
    return (this.held[i] ?? 0) > (i === PAD.LT || i === PAD.RT ? TRIGGER : 0.5);
  }

  /** Was this controller button pressed this frame? */
  padTapped(b: PadButton): boolean {
    if (this.kept.includes(b)) return false;
    const i = PAD[b], t = i === PAD.LT || i === PAD.RT ? TRIGGER : 0.5;
    return (this.held[i] ?? 0) > t && (this.was[i] ?? 0) <= t;
  }

  /** How far a button or trigger is pressed, 0 … 1. */
  padValue(b: PadButton): number {
    return this.held[PAD[b]] ?? 0;
  }

  /** A stick's reading now, its dead middle taken out: + right, + down (as the controller gives them). */
  padStick(which: "L" | "R"): { x: number; y: number; m: number } {
    const o = which === "L" ? 0 : 2;
    return stick(this.axes[o] ?? 0, this.axes[o + 1] ?? 0, this.deadZone);
  }

  /** The id the browser gives the controller in use ("" with none): whose buttons to draw. */
  get padId(): string {
    return this.pad()?.id ?? "";
  }

  /** Was this key (KeyboardEvent.code) pressed since the last frame? For tool shortcuts. */
  tapped(code: string): boolean {
    return this.pressed.has(code);
  }

  /** The same, and nobody after this one hears of it. */
  take(code: string): boolean { return this.pressed.delete(code); }

  /** Was this key pressed since the last frame with Shift held as it went down? (Shift+F, however quick.) */
  tappedShift(code: string): boolean {
    return this.shifted.has(code);
  }

  /**
   * Rumble the controller: `strong` (the low, heavy motor) and `weak` (the high, buzzy one), 0 … 1,
   * for `ms`. Nothing happens where the browser or controller can't.
   */
  rumble(strong: number, weak: number, ms: number): void {
    this.jolted = performance.now() + ms;
    this.shake(strong, weak, ms);
  }

  /** The same, for what's felt all the time (the road at the wheel): never over a rumble that's still going. */
  hum(strong: number, weak: number, ms: number): void {
    if (performance.now() >= this.jolted) this.shake(strong, weak, ms);
  }
  private jolted = 0;

  private shake(strong: number, weak: number, ms: number): void {
    if (!this.rumbleOn || this.device !== "controller") return;
    const a = this.pad()?.vibrationActuator as (GamepadHapticActuator & { playEffect?: (t: string, p: object) => Promise<unknown> }) | null | undefined;
    if (!a?.playEffect) return;
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    a.playEffect("dual-rumble", { startDelay: 0, duration: Math.round(ms), strongMagnitude: clamp(strong), weakMagnitude: clamp(weak) }).catch(() => {});
  }

  /** A short buzz of the phone under the thumb, where there is such a thing, for `ms`. */
  buzz(ms: number): void { if (this.rumbleOn) navigator.vibrate?.(ms); }

  /**
   * Moving about the game's own menu this frame: as `nav`, and the arrows and the D-pad repeat while
   * they're held too (a slider's a long way to tap); a page back or on: Q and E, LB and RB; and
   * whether left or right is still down, moving or not.
   */
  menuNav(dt: number): MenuNav {
    const n: MenuNav = { ...this.nav(dt), page: 0, sideways: false };
    const on = (keys: string[], b: PadButton) => keys.some(k => this.keys.has(k)) || this.padHeld(b);
    const hx = (on(["ArrowRight", "KeyD"], "Right") ? 1 : 0) - (on(["ArrowLeft", "KeyA"], "Left") ? 1 : 0), hy = (on(["ArrowDown", "KeyS"], "Down") ? 1 : 0) - (on(["ArrowUp", "KeyW"], "Up") ? 1 : 0);
    const h = this.menuHeld;
    if (n.dx || n.dy || (!hx && !hy)) h.next = 0.38;
    else if ((h.next -= dt) <= 0) { h.next = 0.07; if (hy) n.dy = hy as -1 | 1; else n.dx = hx as -1 | 1; }
    const page = (this.pressed.has("KeyE") || this.padTapped("RB") ? 1 : 0) - (this.pressed.has("KeyQ") || this.padTapped("LB") ? 1 : 0);
    n.page = page as -1 | 0 | 1;
    n.sideways = hx !== 0 || Math.abs(this.axes[0] ?? 0) > 0.4;
    return n;
  }

  /** Moving about a menu this frame: D-pad, left stick (repeats when held), arrows; A / Enter, B / Esc. */
  nav(dt: number): Nav {
    // (WASD and the left stick walk, the phone in your hand: the arrows and the D-pad are the phone's)
    const walking = this.phoneMode;
    const kx = (this.pressed.has("ArrowRight") || (!walking && this.pressed.has("KeyD")) ? 1 : 0) - (this.pressed.has("ArrowLeft") || (!walking && this.pressed.has("KeyA")) ? 1 : 0);
    const ky = (this.pressed.has("ArrowDown") || (!walking && this.pressed.has("KeyS")) ? 1 : 0) - (this.pressed.has("ArrowUp") || (!walking && this.pressed.has("KeyW")) ? 1 : 0);
    const px = (this.padTapped("Right") ? 1 : 0) - (this.padTapped("Left") ? 1 : 0);
    const py = (this.padTapped("Down") ? 1 : 0) - (this.padTapped("Up") ? 1 : 0);
    // the stick: a tap when pushed, then repeats while held
    const s = walking ? { x: 0, y: 0, m: 0 } : stick(this.axes[0] ?? 0, this.axes[1] ?? 0, 0.5, 0.9);
    let sx = 0, sy = 0;
    const hx = Math.abs(s.x) > Math.abs(s.y) ? Math.sign(s.x) : 0, hy = Math.abs(s.y) >= Math.abs(s.x) ? Math.sign(s.y) : 0;
    const h = this.navHeld;
    if (s.m === 0) { h.dx = 0; h.dy = 0; }
    else if (hx !== h.dx || hy !== h.dy) { h.dx = hx; h.dy = hy; h.next = 0.38; sx = hx; sy = hy; }
    else { h.next -= dt; if (h.next <= 0) { h.next = 0.12; sx = hx; sy = hy; } }
    const sign = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0) as -1 | 0 | 1;
    return {
      dx: sign(kx || px || sx),
      dy: sign(ky || py || sy),
      select: this.pressed.has("Enter") || this.pressed.has("Space") || this.padTapped("A"),
      back: this.pressed.has("Escape") || this.pressed.has("Backspace") || this.padTapped("B"),
    };
  }

  /** Read everything for this frame (after `poll`). */
  read(dt: number): Controls {
    const k = this.keys;
    const arrows = !this.phoneMode;
    let mx = (k.has("KeyD") || (arrows && k.has("ArrowRight")) ? 1 : 0) - (k.has("KeyA") || (arrows && k.has("ArrowLeft")) ? 1 : 0);
    let my = (k.has("KeyW") || (arrows && k.has("ArrowUp")) ? 1 : 0) - (k.has("KeyS") || (arrows && k.has("ArrowDown")) ? 1 : 0);
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    let sprint = k.has("ShiftLeft") || k.has("ShiftRight");
    if (!sprint) this.dashing = false;
    let dash = this.dashing;
    let jump = this.pressed.has("Space");
    let crouch = this.pressed.has("KeyC");
    let punch = this.punches > 0;
    this.punches = 0;
    let lookX = this.lookX, lookY = this.lookY;
    // aiming: Q held, or the right mouse button held with the mouse captured
    let aim = k.has("KeyQ") || this.rightHeld ? 1 : 0;
    // the on-screen stick: walks, and run when it's pushed to the edge
    const ts = this.touchStick, tm = Math.hypot(ts.x, ts.y);
    if (tm > Math.hypot(mx, my)) { mx = ts.x / Math.max(1, tm); my = ts.y / Math.max(1, tm); }
    if (tm >= TOUCH_RUN) sprint = true;

    if (this.pad()) {
      const l = stick(this.axes[0]!, -this.axes[1]!, this.deadZone);
      const r = stick(this.axes[2]!, this.axes[3]!, this.deadZone);
      if (l.m > Math.hypot(mx, my)) { mx = l.x; my = l.y; }
      // look: slow and fine near the middle (squared), faster the longer it's held all the way over
      this.ramp = r.m > 0.92 ? Math.min(1, this.ramp + dt / RAMP_TIME) : Math.max(0, this.ramp - dt / 0.15);
      const speed = STICK_LOOK * this.stickSpeed * (1 + (RAMP - 1) * this.ramp * this.ramp) * r.m * dt;
      if (r.m > 0) { lookX += (r.x / r.m) * r.m * speed; lookY += (r.y / r.m) * r.m * speed * 0.65; }
      sprint ||= this.padHeld("RT");
      // the left stick clicked while running: sprint (until RT lets go); clicked again while
      // sprinting: slide; otherwise it crouches
      const ls = this.padTapped("LS");
      if (!this.padHeld("RT")) { this.padDash = false; crouch ||= ls; }
      else if (ls && this.padDash) crouch = true;
      else if (ls) this.padDash = true;
      dash ||= this.padDash;
      punch ||= this.padTapped("X") || (!this.pushes && this.padTapped("RB"));
      jump ||= this.padTapped("A");
      aim = Math.max(aim, (this.padValue("LT") - 0.1) / 0.9);
    }

    // steering: the on-screen wheel, or the keys or the left stick, whichever is turned further
    const steer = Math.abs(this.touchWheel) > Math.abs(mx) ? this.touchWheel : Math.sign(mx) * Math.abs(mx) ** FINE;

    const out: Controls = this.gameplay && this.phoneMode
      ? { moveX: mx, moveY: my, steer, sprint: false, dash: false, punch: false, jump: false, crouch: false, lookX, lookY, zoom: 0, aim: 0, device: this.device }
      : this.gameplay
      ? { moveX: mx, moveY: my, steer, sprint, dash: dash && sprint, punch, jump, crouch, lookX, lookY, zoom: this.zoom, aim, device: this.device }
      : { moveX: 0, moveY: 0, steer: 0, sprint: false, dash: false, punch: false, jump: false, crouch: false, lookX: 0, lookY: 0, zoom: 0, aim: 0, device: this.device };
    if (this.invertY) out.lookY = -out.lookY;
    this.lookX = this.lookY = this.zoom = 0;
    return out;
  }

  /** What's just been pressed is let go by, as if it hadn't been (while the game isn't yet the player's). */
  hush(): void {
    this.pressed.clear();
    this.shifted.clear();
    this.was = [...this.held];
    this.punches = 0;
  }

  /** Forget this frame's presses (call at the end of the frame). */
  endFrame(): void {
    this.pressed.clear();
    this.shifted.clear();
  }
}

/** A friendly name for a controller from the browser's id string. */
export function padName(id: string): string {
  if (/xbox|045e|xinput/i.test(id)) return "Xbox controller";
  if (/dualsense|dualshock|054c|playstation/i.test(id)) return "PlayStation controller";
  return "Controller";
}

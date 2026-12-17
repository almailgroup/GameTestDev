/**
 * Keyboard, mouse and controller, read once a frame into one set of controls.
 *
 * Keyboard: WASD or arrows to walk, hold Shift to run, Space to jump, click to punch.
 * Mouse: drag on the view to look around; double-click it for mouse look (Esc lets go); scroll zooms.
 * Controller (standard layout): left stick walks (pushed halfway, slower), right stick looks,
 * A / Cross jumps, X / Square punches, RT or a left stick press runs.
 */

export interface Controls {
  /** -1 … 1: right (+) / left, forward (+) / back */
  moveX: number;
  moveY: number;
  /** run (held) */
  sprint: boolean;
  /** punch (a click, or X / Square on a controller) */
  punch: boolean;
  /** pressed this frame */
  jump: boolean;
  /** radians to turn the camera this frame */
  lookX: number;
  lookY: number;
  /** zoom steps this frame (+ out) */
  zoom: number;
  /** which device was used last, for hints */
  device: "keyboard" | "controller";
}

/** Keys the playground uses for its tools: pressed this frame. */
export type ToolKey = string;

const MOUSE_SENS = 0.0042;
const STICK_LOOK = 3.2;
const DEAD = 0.15;

export class Input {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private lookX = 0;
  private lookY = 0;
  private zoom = 0;
  private dragging: { id: number; x: number; y: number; moved: boolean } | null = null;
  private padJump = false;
  private padPunch = false;
  private punches = 0;
  private device: Controls["device"] = "keyboard";
  /** true while the last pointer press turned into a drag (so it shouldn't count as a click) */
  dragged = false;
  /** false while typing in the panel */
  enabled = true;

  constructor(private readonly surface: HTMLElement) {
    window.addEventListener("keydown", e => {
      if (this.typing(e)) return;
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab"].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
      this.device = "keyboard";
    });
    window.addEventListener("keyup", e => this.keys.delete(e.code));
    window.addEventListener("blur", () => this.keys.clear());

    surface.addEventListener("pointerdown", e => {
      // with the mouse captured, a click punches straight away
      if (e.button === 0 && document.pointerLockElement === surface) { this.punches++; return; }
      if (e.button !== 0 && e.button !== 2) return;
      this.dragging = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      this.dragged = false;
      // clicking the view takes the keyboard away from the panel
      (document.activeElement as HTMLElement | null)?.blur?.();
    });
    window.addEventListener("pointermove", e => {
      if (document.pointerLockElement === surface) {
        this.lookX += e.movementX * MOUSE_SENS;
        this.lookY += e.movementY * MOUSE_SENS;
        this.device = "keyboard";
        return;
      }
      const d = this.dragging;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) < 4) return;
      d.moved = true;
      this.dragged = true;
      this.lookX += dx * MOUSE_SENS;
      this.lookY += dy * MOUSE_SENS;
      d.x = e.clientX;
      d.y = e.clientY;
    });
    const up = (e: PointerEvent) => {
      if (this.dragging?.id !== e.pointerId) return;
      // a left click that didn't turn into a drag is a punch
      if (e.button === 0 && !this.dragging.moved) this.punches++;
      this.dragging = null;
    };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    surface.addEventListener("dblclick", () => { void surface.requestPointerLock?.(); });
    surface.addEventListener("contextmenu", e => e.preventDefault());
    surface.addEventListener("wheel", e => { e.preventDefault(); this.zoom += Math.sign(e.deltaY); }, { passive: false });
  }

  private typing(e: KeyboardEvent): boolean {
    const t = e.target as HTMLElement | null;
    if (!t) return false;
    const tag = t.tagName;
    return tag === "TEXTAREA" || tag === "SELECT" || (tag === "INPUT" && (t as HTMLInputElement).type !== "range" && (t as HTMLInputElement).type !== "checkbox");
  }

  get mouseLook(): boolean {
    return document.pointerLockElement === this.surface;
  }

  /** Was this key (KeyboardEvent.code) pressed since the last frame? For tool shortcuts. */
  tapped(code: string): boolean {
    return this.pressed.has(code);
  }

  /** Read everything for this frame. */
  read(dt: number): Controls {
    const k = this.keys;
    let mx = (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) - (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0);
    let my = (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0);
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    let sprint = k.has("ShiftLeft") || k.has("ShiftRight");
    let jump = this.pressed.has("Space");
    let punch = this.punches > 0;
    this.punches = 0;
    let lookX = this.lookX, lookY = this.lookY;

    const pad = navigator.getGamepads?.().find(p => p && p.connected && p.mapping === "standard");
    if (pad) {
      const ax = (i: number) => { const v = pad.axes[i] ?? 0; return Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD); };
      const btn = (i: number) => pad.buttons[i]?.pressed ?? false;
      const lx = ax(0), ly = -ax(1), rx = ax(2), ry = ax(3);
      if (Math.hypot(lx, ly) > 0 || Math.hypot(rx, ry) > 0 || pad.buttons.some(b => b.pressed)) this.device = "controller";
      if (Math.hypot(lx, ly) > Math.hypot(mx, my)) { mx = lx; my = ly; const l = Math.hypot(mx, my); if (l > 1) { mx /= l; my /= l; } }
      // look faster the further the stick is pushed (squared for fine aim near the middle)
      lookX += rx * Math.abs(rx) * STICK_LOOK * dt;
      lookY += ry * Math.abs(ry) * STICK_LOOK * 0.7 * dt;
      sprint ||= btn(10) || (pad.buttons[7]?.value ?? 0) > 0.4;
      const x = btn(2);
      if (x && !this.padPunch) punch = true;
      this.padPunch = x;
      const a = btn(0);
      if (a && !this.padJump) jump = true;
      this.padJump = a;
    }

    const out: Controls = { moveX: mx, moveY: my, sprint, punch, jump, lookX, lookY, zoom: this.zoom, device: this.device };
    this.lookX = this.lookY = this.zoom = 0;
    return out;
  }

  /** Forget this frame's presses (call at the end of the frame). */
  endFrame(): void {
    this.pressed.clear();
  }
}

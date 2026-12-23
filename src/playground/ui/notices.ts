import type { Device } from "../../engine/core/Input";
import { hintFor, type Control } from "./controls";
import { padIconFor, padKind } from "./padIcons";

/** how long the hint stays as the game starts, and at the wheel the first time, seconds */
const HINT = 20, WHEEL_HINT = 14;

/** a control's keys or buttons, drawn */
export function keysHtml(keys: Control[0], device: Device, padId = ""): string {
  return keys.map(k => (device === "controller" ? padIconFor(k, padKind(padId)) : `<kbd>${k.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</kbd>`)).join(" ");
}

/**
 * What the game says over the view without being asked: short notices that fade away, a hint of the
 * controls for the first seconds and the first time at the wheel, and the frame rate if it's wanted.
 */
export class Notices {
  private readonly toasts = document.createElement("div");
  private readonly hint = document.createElement("div");
  private readonly rate = document.createElement("div");
  /** seconds of hint left, on foot and at the wheel */
  private left = { foot: HINT, wheel: WHEEL_HINT };
  private hinted = "";
  /** the hints are wanted; the frame rate is */
  hints = true;
  showFps = false;

  constructor(stage: HTMLElement) {
    this.toasts.className = "toasts";
    this.toasts.setAttribute("role", "status");
    this.hint.className = "hint";
    this.hint.hidden = true;
    this.rate.className = "fps rate";
    this.rate.hidden = true;
    stage.append(this.hint, this.rate, this.toasts);
  }

  /** A short notice that fades away (a controller connected). */
  toast(text: string, seconds = 2.6): void {
    const t = document.createElement("div");
    t.className = "toast";
    t.textContent = text;
    this.toasts.append(t);
    setTimeout(() => t.classList.add("out"), seconds * 1000);
    setTimeout(() => t.remove(), seconds * 1000 + 500);
  }

  /** Once a frame. `quiet`: something else is over the game (a menu, the map, the phone): no hint. */
  update(dt: number, s: { device: Device; padId: string; driving: boolean; quiet: boolean; fps: number; hz: number }): void {
    const where = s.driving ? "wheel" : "foot", on = this.hints && !s.quiet && this.left[where] > 0;
    if (on) this.left[where] -= dt;
    const key = on ? `${s.device}|${s.padId}|${where}` : "";
    if (key !== this.hinted) {
      this.hinted = key;
      const list = on ? hintFor(s.device, s.driving) : [];
      this.hint.hidden = !list.length;
      this.hint.innerHTML = list.map(([keys, what]) => `<span>${keysHtml(keys, s.device, s.padId)} ${what}</span>`).join("");
    }
    if (this.rate.hidden === this.showFps) this.rate.hidden = !this.showFps;
    if (!this.showFps) return;
    const text = `${Math.round(s.fps)} fps · ${s.hz} Hz`;
    if (this.rate.textContent !== text) this.rate.textContent = text;
  }
}

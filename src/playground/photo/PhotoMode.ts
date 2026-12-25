import * as THREE from "three";
import { padIconFor, padKind } from "../ui/padIcons";
import "./photo.css";
import type { Controls, Input } from "../../engine/core/Input";
import { applyLook, cssFilter, LOOKS } from "./filters";
import type { Viewpoint } from "./viewpoints";

/**
 * Photo mode: the game stops, the screen clears, and the camera's yours to fly about within reach
 * of where you are (or of the viewpoint you came to), with its field of view, how soft what's nearer and
 * further than the middle of the picture is, the hour (the sun and the lights follow it) and a look (a colour
 * filter), and a button to save the picture.
 *
 * - Keyboard: WASD fly, Space/E up, C/Q down, Shift faster, drag (or mouse look) to look round,
 *   the wheel or [ ] zoom, Z X the hour, F the look, Enter saves, H hides this, R back to the start, Esc or K leaves.
 * - Controller: left stick fly, right stick look, RT up, LT down, LB RB zoom, D-pad ← → the hour,
 *   ↑ ↓ the look, A saves, Y hides this, X back to the start, B leaves.
 * - Touch: the stick flies, drag looks, Up and Down; the sliders and buttons in the panel.
 */

export interface PhotoHooks {
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  stage: HTMLElement;
  input: Input;
  env: { timeOfDay: number; clock: string };
  toast: (t: string) => void;
  /** where you are (on foot or at the wheel): the camera keeps within reach of it */
  focus: () => THREE.Vector3;
  /** the ground's top at a point (the camera keeps above it) */
  floorAt: (x: number, z: number) => number;
  paused: () => boolean;
  setPaused: (on: boolean) => void;
}

/** how far the camera may go from where it started, m */
const REACH = 60;
const FOV_MIN = 15, FOV_MAX = 100;

export class PhotoMode {
  active = false;
  private readonly pos = new THREE.Vector3();
  private readonly anchor = new THREE.Vector3();
  private readonly from = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 55 };
  private yaw = 0;
  private pitch = 0;
  fov = 55;
  /** how soft what isn't as far off as the middle of the picture is, 0 … 1 (the lens draws it: driveLens.ts) */
  blur = 0;
  private gameFov = 55;
  private wasPaused = false;
  private look = 0;
  private clean = false;
  private save = false;
  /** the frame it came on: the key that brought it isn't also one of its own */
  private fresh = false;
  private place = "Kuwait";
  private readonly vel = new THREE.Vector3();
  private readonly panel = document.createElement("div");
  private readonly vignette = document.createElement("div");
  private readonly catcher = document.createElement("div");
  private readonly flash = document.createElement("div");
  private readonly fovIn: HTMLInputElement;
  private readonly blurIn: HTMLInputElement;
  private readonly timeIn: HTMLInputElement;
  private readonly timeOut = document.createElement("output");
  private readonly looksEl = document.createElement("div");

  constructor(private readonly h: PhotoHooks) {
    this.panel.className = "ph-panel";
    this.panel.hidden = true;
    const row = (label: string, input: HTMLInputElement, out?: HTMLElement) => {
      const l = document.createElement("label");
      l.className = "ph-row";
      const t = document.createElement("span");
      t.textContent = label;
      l.append(t, input);
      if (out) l.append(out);
      return l;
    };
    const range = (min: number, max: number, step: number) => { const i = document.createElement("input"); i.type = "range"; i.min = String(min); i.max = String(max); i.step = String(step); return i; };
    this.fovIn = range(FOV_MIN, FOV_MAX, 1);
    this.fovIn.addEventListener("input", () => { this.fov = Number(this.fovIn.value); });
    const blurIn = this.blurIn = range(0, 1, 0.05);
    blurIn.value = "0";
    blurIn.addEventListener("input", () => { this.blur = Number(blurIn.value); });
    this.timeIn = range(0, 24, 0.05);
    this.timeIn.addEventListener("input", () => { this.h.env.timeOfDay = Number(this.timeIn.value) % 24; });
    this.looksEl.className = "ph-looks";
    LOOKS.forEach((l, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = l.name;
      b.addEventListener("click", e => { e.preventDefault(); this.setLook(i); });
      this.looksEl.append(b);
    });
    const btns = document.createElement("div");
    btns.className = "ph-btns";
    const btn = (label: string, f: () => void, cls = "") => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      if (cls) b.className = cls;
      b.addEventListener("click", e => { e.preventDefault(); f(); });
      btns.append(b);
    };
    btn("Save photo", () => { this.save = true; }, "ph-save");
    btn("Hide", () => this.setClean(true));
    btn("Reset", () => this.reset());
    btn("Exit", () => this.exit());
    const title = document.createElement("div");
    title.className = "ph-title";
    title.textContent = "Photo mode";
    const help = document.createElement("div");
    help.className = "ph-help";
    this.panel.append(title, row("Zoom", this.fovIn), row("Blur", blurIn), row("Hour", this.timeIn, this.timeOut), this.looksEl, btns, help);
    // (the panel's own touches aren't the view's: no stick, no look)
    for (const ev of ["pointerdown", "pointermove", "pointerup"] as const) this.panel.addEventListener(ev, e => e.stopPropagation());
    this.vignette.className = "ph-vignette";
    this.vignette.hidden = true;
    // a tap anywhere brings the panel back (touch screens: there's no key for it)
    this.catcher.className = "ph-catch";
    this.catcher.hidden = true;
    this.catcher.addEventListener("pointerdown", e => { e.preventDefault(); this.setClean(false); });
    this.flash.className = "ph-flash";
    h.stage.append(this.vignette, this.panel, this.catcher, this.flash);
  }

  /** Into photo mode: from the camera as it is, or (a viewpoint) set up for its view. */
  enter(vp?: Viewpoint): void {
    const c = this.h.camera;
    if (!this.active) { this.gameFov = c.fov; this.wasPaused = this.h.paused(); }
    this.active = true;
    this.fresh = true;
    this.h.setPaused(true);
    if (vp) {
      this.pos.set(...vp.eye);
      const d = new THREE.Vector3(vp.look[0] - vp.eye[0], vp.look[1] - vp.eye[1], vp.look[2] - vp.eye[2]).normalize();
      this.yaw = Math.atan2(d.x, d.z);
      this.pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1));
      this.fov = vp.fov;
      this.anchor.copy(this.pos);
      this.place = vp.name;
    } else {
      this.pos.copy(c.position);
      const d = c.getWorldDirection(new THREE.Vector3());
      this.yaw = Math.atan2(d.x, d.z);
      this.pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1));
      this.fov = c.fov;
      this.anchor.copy(this.h.focus());
      this.place = "Kuwait";
    }
    this.from.pos.copy(this.pos); this.from.yaw = this.yaw; this.from.pitch = this.pitch; this.from.fov = this.fov;
    this.vel.set(0, 0, 0);
    this.panel.hidden = false;
    this.setClean(false);
    this.setLook(this.look);
    document.body.classList.add("photo-mode");
    this.h.input.touchRelease();
    this.help();
  }

  exit(): void {
    if (!this.active) return;
    this.active = false;
    this.panel.hidden = true;
    this.vignette.hidden = true;
    this.catcher.hidden = true;
    document.body.classList.remove("photo-mode", "photo-clean");
    this.h.renderer.domElement.style.filter = "";
    const c = this.h.camera;
    c.fov = this.gameFov;
    c.updateProjectionMatrix();
    this.h.setPaused(this.wasPaused);
  }

  toggle(): void { if (this.active) this.exit(); else this.enter(); }

  private reset(): void {
    this.pos.copy(this.from.pos); this.yaw = this.from.yaw; this.pitch = this.from.pitch; this.fov = this.from.fov;
    this.vel.set(0, 0, 0);
  }

  private setLook(i: number): void {
    this.look = ((i % LOOKS.length) + LOOKS.length) % LOOKS.length;
    const l = LOOKS[this.look]!;
    this.h.renderer.domElement.style.filter = this.active && l.steps.length ? cssFilter(l) : "";
    this.vignette.hidden = !this.active || !l.vignette;
    this.vignette.style.setProperty("--v", String(l.vignette));
    [...this.looksEl.children].forEach((b, k) => b.classList.toggle("on", k === this.look));
  }

  private setClean(on: boolean): void {
    this.clean = on;
    document.body.classList.toggle("photo-clean", on);
    this.panel.hidden = on || !this.active;
    this.catcher.hidden = !on || !document.body.classList.contains("touch-ui");
  }

  private said = "";
  private help(): void {
    const d = this.h.input.lastDevice;
    const el = this.panel.querySelector(".ph-help")!;
    const say = d + this.h.input.padId;
    if (say === this.said) return;
    this.said = say;
    if (d === "controller") {
      const list: [string[], string][] = [[["LS"], "fly"], [["RS"], "look round"], [["RT", "LT"], "up, down"], [["LB", "RB"], "zoom"], [["← →"], "hour"], [["↑↓"], "look"], [["R3"], "blur"], [["A"], "save"], [["Y"], "hide"], [["X"], "reset"], [["B"], "exit"]];
      el.innerHTML = list.map(([k, what]) => `<span>${k.map(b => padIconFor(b, padKind(this.h.input.padId))).join("")} ${what}</span>`).join(" ");
      return;
    }
    el.textContent = d === "touch" ? "Stick to fly · drag to look · Up and Down buttons · tap the screen to bring this back"
      : "WASD fly · Space/C up/down · Shift faster · drag to look · wheel or [ ] zoom · Z X hour · F look · B blur · Enter save · H hide · R reset · Esc exit";
  }

  /** Once a frame while it's on: the controls (already read for the frame). */
  update(dt: number, ctl: Controls): void {
    if (!this.active) return;
    if (this.fresh) { this.fresh = false; return; }
    const input = this.h.input, pad = (b: Parameters<Input["padTapped"]>[0]) => input.padTapped(b);
    if (input.tapped("Escape") || input.tapped("KeyK") || pad("B")) { this.exit(); return; }
    if (input.tapped("Enter") || input.tapped("NumpadEnter") || pad("A")) this.save = true;
    if (input.tapped("KeyH") || pad("Y")) this.setClean(!this.clean);
    if (input.tapped("KeyR") || pad("X")) this.reset();
    if (input.tapped("KeyF") || pad("Up")) this.setLook(this.look + 1);
    if (pad("Down")) this.setLook(this.look - 1);
    // the blur, a quarter at a time and round to none
    if (input.tapped("KeyB") || pad("RS")) { this.blur = this.blur > 0.95 ? 0 : Math.min(1, this.blur + 0.25); this.blurIn.value = String(this.blur); }
    // the hour: Z / X or the D-pad held, two hours a second
    const hour = (input.keyHeld("KeyX") || input.padHeld("Right") ? 1 : 0) - (input.keyHeld("KeyZ") || input.padHeld("Left") ? 1 : 0);
    if (hour) this.h.env.timeOfDay = ((this.h.env.timeOfDay + hour * dt * 2) % 24 + 24) % 24;
    // zoom: the wheel, [ ], LB / RB
    const zoom = (input.keyHeld("BracketRight") || input.padHeld("RB") ? 1 : 0) - (input.keyHeld("BracketLeft") || input.padHeld("LB") ? 1 : 0);
    this.fov = THREE.MathUtils.clamp(this.fov * Math.exp(ctl.zoom * 0.12 + zoom * dt * 0.9), FOV_MIN, FOV_MAX);
    // looking round: slower zoomed in
    const k = this.fov / 55;
    this.yaw -= ctl.lookX * k;
    this.pitch = THREE.MathUtils.clamp(this.pitch - ctl.lookY * k, -1.45, 1.45);
    // flying: flat forward and right, up and down
    const fast = input.keyHeld("ShiftLeft") || input.keyHeld("ShiftRight") || input.padHeld("LS") ? 4 : 1;
    const up = (input.keyHeld("Space") || input.keyHeld("KeyE") ? 1 : 0) - (input.keyHeld("KeyC") || input.keyHeld("KeyQ") ? 1 : 0) + input.padValue("RT") - input.padValue("LT");
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const want = new THREE.Vector3(fx * ctl.moveY - fz * ctl.moveX, THREE.MathUtils.clamp(up, -1, 1), fz * ctl.moveY + fx * ctl.moveX).multiplyScalar(7 * fast);
    this.vel.lerp(want, 1 - Math.exp(-dt * 5));
    this.pos.addScaledVector(this.vel, dt);
    // (within reach of where it started, and above the ground)
    const off = this.pos.clone().sub(this.anchor);
    if (off.length() > REACH) this.pos.copy(this.anchor).addScaledVector(off.normalize(), REACH);
    this.pos.y = Math.max(this.pos.y, this.h.floorAt(this.pos.x, this.pos.z) + 0.4);
    // (the panel kept up to date)
    if (document.activeElement !== this.fovIn) this.fovIn.value = String(Math.round(this.fov));
    if (document.activeElement !== this.timeIn) this.timeIn.value = String(this.h.env.timeOfDay);
    this.timeOut.textContent = this.h.env.clock;
    if (!this.panel.hidden && Math.random() < 0.05) this.help();
  }

  /** put the camera where photo mode has it (after the game's camera has had its turn) */
  apply(camera: THREE.PerspectiveCamera): void {
    if (!this.active) return;
    camera.position.copy(this.pos);
    const cp = Math.cos(this.pitch);
    camera.lookAt(this.pos.x + Math.sin(this.yaw) * cp, this.pos.y + Math.sin(this.pitch), this.pos.z + Math.cos(this.yaw) * cp);
    if (Math.abs(camera.fov - this.fov) > 0.01) { camera.fov = this.fov; camera.updateProjectionMatrix(); }
  }

  /** Right after the frame's drawn (its picture's still there to read): save it, if asked. */
  afterRender(): void {
    if (!this.save) return;
    this.save = false;
    const src = this.h.renderer.domElement, w = src.width, h = src.height;
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d");
    if (!g) return;
    g.drawImage(src, 0, 0);
    const l = LOOKS[this.look]!;
    if (l.steps.length || l.vignette) {
      const img = g.getImageData(0, 0, w, h);
      applyLook(l, img.data, w, h);
      g.putImageData(img, 0, 0);
    }
    const name = `nation965-${this.place.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`;
    c.toBlob(b => {
      if (!b) { this.h.toast("Couldn't save the photo"); return; }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b);
      a.download = name;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      this.h.toast("Photo saved");
    }, "image/png");
    this.flash.classList.remove("go"); void this.flash.offsetWidth; this.flash.classList.add("go");
  }
}

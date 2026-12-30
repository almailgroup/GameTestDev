/**
 * Two cameras for the HIMARS (راجمة): one with the rocket itself, from the launcher as it aims, up, over and down; one at the place it's
 * been sent to. V goes from one to the other, looking round and zooming as anywhere; Esc goes back to you. And how long till it hits,
 * written on the screen whichever way you're looking.
 */
import * as THREE from "three";
import type { Controls } from "../../../engine/core/Input";
import type { Himars } from "./Himars";
import { STANDS } from "./rocket";
import { BASE } from "./base/layout";

export type RocketView = "rocket" | "target";
/** "0:26" */
export const clock = (s: number): string => { const n = Math.max(0, Math.ceil(s)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`; };
const STAYS = 12, A = new THREE.Vector3(), LOOK = new THREE.Vector3(), SIDE = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export class RocketCams {
  view: RocketView | null = null;
  private yaw = 0; private pitch = 0; private zoom = 1; private cut = true; private readonly dir = new THREE.Vector3(0, 1, 0); private readonly at = new THREE.Vector3(); private turn = 0;
  private readonly el = document.createElement("div"); private readonly what = document.createElement("strong"); private readonly time = document.createElement("span"); private readonly keys = document.createElement("div"); private told = ""; private keyed = "";
  constructor(private readonly o: { stage: HTMLElement; himars: Himars; heightAt(x: number, z: number): number; say(t: string): void; button(name: "view" | "back"): string }) {
    this.el.className = "rocket-cam"; this.el.hidden = true; const b = document.createElement("div"); b.className = "rocket-time"; b.append(this.what, this.time); this.el.append(b, this.keys); o.stage.append(this.el);
    this.keys.addEventListener("click", e => { const k = (e.target as HTMLElement).closest("button")?.dataset.do; if (k === "view") this.next(); else if (k === "back") this.stop(); else if (k === "open") this.start(); });
  }
  get active(): boolean { return this.view !== null; }
  /** there's something to see */
  get able(): boolean { return this.o.himars.busy || this.o.himars.since < STAYS; }
  start(view: RocketView = "rocket"): void { if (!this.able) return this.o.say("Fire the HIMARS first: its cameras follow the rocket"); this.view = view; this.home(); }
  next(): void { if (!this.view) return this.start(); this.view = this.view === "rocket" && this.o.himars.target ? "target" : "rocket"; this.home(); }
  stop(): void { this.view = null; }
  private home(): void { this.yaw = this.pitch = 0; this.zoom = 1; this.cut = true; }

  /** round what's looked at, nearer and further */
  look(ctl: Controls): void { this.yaw -= ctl.lookX; this.pitch = THREE.MathUtils.clamp(this.pitch + ctl.lookY, -0.9, 1.1); if (ctl.zoom) this.zoom = THREE.MathUtils.clamp(this.zoom * Math.exp(ctl.zoom * 0.2), 0.35, 4); }

  /** the ground that has to be there: the launcher's till it's well away, then the target's */
  focus(out: THREE.Vector3): THREE.Vector3 {
    const h = this.o.himars, t = h.target, s = h.lead; if (t && (this.view === "target" || !h.waiting && (!s || s.age > 6))) return out.set(t.x, 0, t.z); return out.set(STANDS.x, 0, STANDS.z);
  }

  /** the camera put where it looks from; after everything has moved */
  apply(dt: number, camera: THREE.PerspectiveCamera): void {
    const h = this.o.himars; if (!this.able) return this.stop(); const s = h.lead, t = h.target; this.turn += dt * 0.012;
    if (this.view === "rocket" && s) {
      A.set(s.dx, s.dy, s.dz); if (this.cut) this.dir.copy(A); else this.dir.lerp(A, 1 - Math.exp(-dt * 5)).normalize(); this.cut = false;
      // (behind it, a little to one side and over it, so its flame isn't all there is to see)
      SIDE.crossVectors(this.dir, UP).normalize(); const up = A.crossVectors(SIDE, this.dir), far = 17 * this.zoom, a = this.yaw + 0.34, e = this.pitch + 0.24, c = Math.cos(e);
      camera.position.set(s.x, s.y, s.z).addScaledVector(this.dir, -far * Math.cos(a) * c).addScaledVector(SIDE, far * Math.sin(a) * c).addScaledVector(up, far * Math.sin(e)); LOOK.set(s.x, s.y, s.z).addScaledVector(this.dir, 3);
    } else if (this.view === "rocket" && h.waiting) {
      const a = STANDS.yaw + 0.75 + this.yaw + this.turn, e = Math.max(0.05, 0.2 + this.pitch), r = 21 * this.zoom; LOOK.set(STANDS.x, BASE.y + 2.6, STANDS.z); camera.position.set(LOOK.x + Math.sin(a) * Math.cos(e) * r, LOOK.y + Math.sin(e) * r, LOOK.z + Math.cos(a) * Math.cos(e) * r); this.cut = true;
    } else if (t) {
      // (from beside the way it comes in, so it's seen coming)
      const a = Math.atan2(STANDS.x - t.x, STANDS.z - t.z) + 1.15 + this.yaw + this.turn, e = Math.max(0.03, 0.2 + this.pitch), r = 380 * this.zoom, y = this.o.heightAt(t.x, t.z); LOOK.set(t.x, y + 46 * Math.min(1, this.zoom), t.z); camera.position.set(t.x + Math.sin(a) * Math.cos(e) * r, y + Math.sin(e) * r, t.z + Math.cos(a) * Math.cos(e) * r);
    } else return this.stop();
    camera.position.y = Math.max(camera.position.y, this.o.heightAt(camera.position.x, camera.position.z) + 2); camera.up.copy(UP); camera.lookAt(this.at.copy(LOOK)); camera.updateMatrixWorld();
  }

  /** what's written: how long till it hits */
  write(seen: boolean): void {
    const h = this.o.himars, left = h.hitsIn, hit = left === null && h.since < 5, show = seen && (this.active || left !== null || hit); if (this.el.hidden === show) this.el.hidden = !show; if (!show) return;
    const what = left !== null ? `${h.waiting && !h.lead ? "Aiming. Hits in" : "Hits in"}` : hit ? "Target hit" : "", time = left !== null ? clock(left) : "", k = `${what}|${time}`; if (k !== this.told) { this.told = k; this.what.textContent = what; this.time.textContent = time; (this.what.parentElement as HTMLElement).hidden = !what; }
    const other = this.view === "rocket" ? "Target camera" : "Rocket camera", q = `${this.view}|${this.o.button("view")}|${this.o.button("back")}`; if (q === this.keyed) return; this.keyed = q;
    this.keys.innerHTML = this.view ? `<b>${this.view === "rocket" ? "Rocket camera" : "Target camera"}</b><button type="button" data-do="view">${this.o.button("view")}${other}</button><button type="button" data-do="back">${this.o.button("back")}Back to you</button>` : `<button type="button" data-do="open"><kbd>[</kbd>Watch on camera</button>`;
  }
}

/**
 * Two cameras for the HIMARS (راجمة), and for a strike's jets (War.ts): one with the rocket itself, from the launcher as it aims, up, over and down; one at the place it's
 * been sent to. V goes from one to the other, looking round and zooming as anywhere; Esc goes back to you. And how long till it hits,
 * written on the screen whichever way you're looking.
 */
import * as THREE from "three";
import type { Controls } from "../../../engine/core/Input";
import type { Shown } from "./War";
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
  constructor(private readonly o: { stage: HTMLElement; /** what they follow: the last thing sent */ shown(): Shown; heightAt(x: number, z: number): number; /** the ground's there to be seen */ there?(x: number, z: number): boolean; say(t: string): void; button(name: "view" | "back"): string }) {
    this.el.className = "rocket-cam"; this.el.hidden = true; const b = document.createElement("div"); b.className = "rocket-time"; b.append(this.what, this.time); this.el.append(b, this.keys); o.stage.append(this.el);
    this.keys.addEventListener("click", e => { const k = (e.target as HTMLElement).closest("button")?.dataset.do; if (k === "view") this.next(); else if (k === "back") this.stop(); else if (k === "open") this.start(); });
  }
  get active(): boolean { return this.view !== null; }
  /** there's something to see */
  get able(): boolean { const h = this.o.shown(); return h.busy || h.since < STAYS; }
  /** waiting for the target's ground before going to it: how long, s */ private wants = -1;
  /** the target, for its ground to be got ready while the rocket's watched */
  get ahead(): { x: number; z: number } | null { const t = this.able ? this.o.shown().target : null; return this.active && t ? t : null; }
  start(view: RocketView = "rocket"): void { if (!this.able) return this.o.say("Fire the HIMARS or send a strike first: the cameras follow it"); this.wants = -1; this.view = "rocket"; this.home(); if (view === "target") this.next(); }
  next(): void { if (!this.view) return this.start(); const t = this.o.shown().target; if (this.view === "rocket" && t) { if (this.wants >= 0) { this.wants = -1; return; } if (this.o.there && !this.o.there(t.x, t.z)) { this.wants = 0; return; } this.view = "target"; } else this.view = "rocket"; this.wants = -1; this.home(); }
  stop(): void { this.view = null; this.wants = -1; }
  private home(): void { this.yaw = this.pitch = 0; this.zoom = 1; this.cut = true; }

  /** round what's looked at, nearer and further */
  look(ctl: Controls): void { this.yaw -= ctl.lookX; this.pitch = THREE.MathUtils.clamp(this.pitch + ctl.lookY, -0.9, 1.1); if (ctl.zoom) this.zoom = THREE.MathUtils.clamp(this.zoom * Math.exp(ctl.zoom * 0.2), 0.35, 4); }

  /** the ground that has to be there: the launcher's till it's well away, then the target's */
  focus(out: THREE.Vector3): THREE.Vector3 {
    const h = this.o.shown(), t = h.target, s = h.lead; if (h.jet && s && this.view === "rocket") return out.set(s.x + s.dx * 700, 0, s.z + s.dz * 700); if (t && (this.view === "target" || !h.waiting && (!s || s.age > 6))) return out.set(t.x, 0, t.z); return out.set(STANDS.x, 0, STANDS.z);
  }

  /** the camera put where it looks from; after everything has moved */
  apply(dt: number, camera: THREE.PerspectiveCamera): void {
    const h = this.o.shown(); if (!this.able) return this.stop();
    if (this.wants >= 0 && h.target) { this.wants += dt; const left = h.hitsIn; if (this.wants > 20 || left !== null && left < 5 || this.o.there!(h.target.x, h.target.z)) { this.view = "target"; this.wants = -1; this.home(); } }
    const s = h.lead, t = h.target; this.turn += dt * 0.012;
    if (this.view === "rocket" && s) {
      A.set(s.dx, s.dy, s.dz); if (this.cut) this.dir.copy(A); else this.dir.lerp(A, 1 - Math.exp(-dt * 5)).normalize(); this.cut = false;
      // (behind it, a little to one side and over it, so its flame isn't all there is to see)
      SIDE.crossVectors(this.dir, UP).normalize(); const up = A.crossVectors(SIDE, this.dir), far = (h.jet ? h.jet * 1.9 : 17) * this.zoom, a = this.yaw + 0.34, e = this.pitch + 0.24, c = Math.cos(e);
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
    const h = this.o.shown(), left = h.hitsIn, hit = left === null && h.since < 5, show = seen && (this.active || left !== null || hit); if (this.el.hidden === show) this.el.hidden = !show; if (!show) return;
    const what = left !== null ? `${h.waiting && !h.lead ? h.jet ? "Taking off. Hits in" : "Aiming. Hits in" : "Hits in"}` : hit ? "Target hit" : "", time = left !== null ? clock(left) : "", k = `${what}|${time}`; if (k !== this.told) { this.told = k; this.what.textContent = what; this.time.textContent = time; (this.what.parentElement as HTMLElement).hidden = !what; }
    const own = h.jet ? "Jet camera" : "Rocket camera", other = this.view === "rocket" ? this.wants >= 0 ? "Loading the target…" : "Target camera" : own, q = `${this.view}|${other}|${own}|${this.o.button("view")}|${this.o.button("back")}`; if (q === this.keyed) return; this.keyed = q;
    this.keys.innerHTML = this.view ? `<b>${this.view === "rocket" ? own : "Target camera"}</b><button type="button" data-do="view">${this.o.button("view")}${other}</button><button type="button" data-do="back">${this.o.button("back")}Back to you</button>` : `<button type="button" data-do="open"><kbd>[</kbd>Watch on camera</button>`;
  }
}

import "./pauseMenu.css";
import type { Input } from "../../engine/core/Input";
import type { Viewpoint } from "../photo/viewpoints";

/**
 * The menu while the game's paused (P, Menu on a controller, the Pause button on a touch screen):
 * the viewpoints (go there, framed for a photo), photo mode, the settings, the credits. Up and down (arrows, W/S, the D-pad or stick) pick, Enter / A chooses, Esc /
 * B (or P, Menu) goes back to the game; or click or tap.
 */

export interface MenuHooks {
  viewpoints: Viewpoint[];
  visit: (v: Viewpoint) => void;
  photo: () => void;
  resume: () => void;
  /** settings switched on and off from the menu (the fog) */
  options?: MenuOption[];
}

/** a setting the menu switches: its name, what it is now, and the switch */
export interface MenuOption { name: string; state: () => string; toggle: () => void }

interface Item { b: HTMLButtonElement; act: (() => void) | null }

export class PauseMenu {
  readonly el = document.createElement("div");
  private items: Item[] = [];
  private at = 0;
  private shown = false;
  /** the frame it opened on: the press that paused isn't also a choice */
  private fresh = false;
  /** it closed this frame: the game still doesn't have the controls until the next */
  private closing = false;

  constructor(stage: HTMLElement, private readonly input: Input, private readonly h: MenuHooks) {
    this.el.className = "am";
    this.el.hidden = true;
    this.el.setAttribute("role", "menu");
    stage.append(this.el);
  }

  get open(): boolean { return this.shown; }

  /** Once a frame, first thing: `want`, whether it should be up (paused, nothing else over the game). */
  update(dt: number, want: boolean): void {
    if (this.closing) { this.closing = false; this.input.gameplay = true; }
    if (want !== this.shown) {
      this.shown = want;
      this.el.hidden = !want;
      if (want) { this.build(); this.fresh = true; this.input.gameplay = false; }
      else this.input.gameplay = true;
      return;
    }
    if (!want) return;
    if (this.fresh) { this.fresh = false; return; }
    const nav = this.input.nav(dt);
    if (nav.dy) this.focus(this.at + nav.dy);
    if (nav.select) this.items[this.at]?.act?.();
    else if (nav.back || this.input.padTapped("Menu")) this.close(this.h.resume);
  }

  /** close it, then do something (the game has the controls again from the next frame) */
  private close(then: () => void): void {
    this.shown = false;
    this.el.hidden = true;
    this.closing = true;
    then();
  }

  private build(): void {
    const h = this.h;
    this.el.textContent = "";
    this.items = [];
    const head = (t: string) => { const e = document.createElement("h2"); e.textContent = t; this.el.append(e); };
    const item = (main: string, side: string, act: (() => void) | null, sub = "") => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "menuitem");
      b.innerHTML = `<span>${main}${sub ? `<span class="am-sub">${sub}</span>` : ""}</span><small>${side}</small>`;
      b.disabled = !act;
      const i = this.items.length;
      b.addEventListener("pointerdown", e => { e.stopPropagation(); });
      b.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); this.focus(i); act?.(); });
      b.addEventListener("pointerenter", () => { if (act) this.focus(i); });
      this.el.append(b);
      this.items.push({ b, act });
    };
    head("Paused");
    item("Resume", "", () => this.close(h.resume));
    head("Viewpoints");
    for (const v of h.viewpoints) item(v.name, "go there", () => this.close(() => h.visit(v)), v.place);
    head("Photo mode");
    item("Take photos here", "K", () => this.close(h.photo));
    if (h.options?.length) {
      head("Settings");
      for (const o of h.options) {
        const i = this.items.length;
        item(o.name, o.state(), () => { o.toggle(); const s = this.items[i]?.b.querySelector("small"); if (s) s.textContent = o.state(); });
      }
    }
    head("About");
    // (a page of its own: the game stays as it is, paused)
    item("Credits", "", () => { window.open(`${import.meta.env.BASE_URL}credits.html`, "_blank", "noopener"); }, "Who made the maps, cars, people, trees and sounds");
    const help = document.createElement("div");
    help.className = "am-help";
    help.textContent = "↑ ↓ choose · Enter go · Esc back to the game";
    this.el.append(help);
    this.at = 0;
    this.focus(0);
  }

  private focus(i: number): void {
    const n = this.items.length;
    if (!n) return;
    // (round the ends, past the ones you can't choose)
    let k = ((i % n) + n) % n, tries = 0;
    const step = i < this.at ? -1 : 1;
    while (!this.items[k]!.act && tries++ < n) k = (((k + step) % n) + n) % n;
    this.items[this.at]?.b.classList.remove("on");
    this.at = k;
    const b = this.items[k]!.b;
    b.classList.add("on");
    b.scrollIntoView?.({ block: "nearest" });
  }
}

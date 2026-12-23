import "./settingsMenu.css";
import type { Device, Input } from "../../engine/core/Input";
import type { Viewpoint } from "../photo/viewpoints";
import { CONTROL_TABS, CONTROLS } from "./controls";
import { keysHtml } from "./notices";
import { stepRow, type Page, type PickRow, type Row } from "./settingsModel";

/**
 * The game's menu, up while it's paused (P, Esc, Menu on a controller, the Menu button on a touch
 * screen): back to the game, the viewpoints, photo mode, the settings' pages, every control, the
 * credits. It stands at the left, the game still drawn beside it, so a change is seen as it's made.
 *
 * Up and down (arrows, W/S, the D-pad or stick) pick, left and right change, Enter / A chooses, Q/E or
 * LB/RB turn the pages, Esc / B goes back; or the mouse, or a finger. The game's own loop drives it
 * (`update`), so every device is read in one place (Input.menuNav).
 */

export interface MenuHooks {
  viewpoints: readonly Viewpoint[];
  visit: (v: Viewpoint) => void;
  photo: () => void;
  resume: () => void;
  settings: MenuSettings;
}

export interface MenuSettings {
  pages: readonly Page[];
  /** a page's rows, or all of them, back as the game has them */
  reset: (page?: string) => void;
  /** something chosen waits for the next start, and the way to have it now */
  waiting: () => boolean;
  restart: () => void;
  /** a line about the game, under the menu's name (the hour) */
  about: () => string;
  /** told of whatever changes a row by itself */
  onChange: (f: () => void) => void;
}

type Screen = "home" | "viewpoints" | "settings" | "controls" | "credits";
const TITLE: Record<Screen, string> = { home: "Nation 965", viewpoints: "Viewpoints", settings: "Settings", controls: "Controls", credits: "Credits" };

/** something that can be picked: its element, what it's told, and what it says of itself */
interface Pick { el: HTMLElement; row: PickRow; draw: () => void }

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const say = (e: HTMLElement, text: string) => { if (e.textContent !== text) e.textContent = text; };
const show = (e: HTMLElement, on: boolean) => { if (e.hidden === on) e.hidden = !on; };
const CHEVRON = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const LEFT = CHEVRON("M14.5 5.5 8 12l6.5 6.5"), RIGHT = CHEVRON("M9.5 5.5 16 12l-6.5 6.5"), CROSS = CHEVRON("M6 6l12 12M18 6 6 18");

export class GameMenu {
  readonly el = make("div", "gm");
  private readonly panel = make("section", "gm-panel");
  private readonly back = make("button", "gm-round gm-back");
  private readonly title = make("h1");
  private readonly sub = make("p", "gm-sub");
  private readonly tabs = make("nav", "gm-tabs");
  private readonly body = make("div", "gm-body");
  private readonly about = make("p", "gm-about");
  private readonly wait = make("button", "gm-wait");
  private readonly hints = make("div", "gm-hints");
  private screen: Screen = "home";
  private page = 0;
  private tab: Device = "keyboard";
  private picks: Pick[] = [];
  private notes: (() => void)[] = [];
  private at = -1;
  /** what was picked on each screen, to come back to */
  private readonly been = new Map<string, number>();
  private shown = false;
  /** the frame it opened on: the press that paused isn't also a choice */
  private fresh = false;
  /** it closed this frame: the game still doesn't have the controls until the next */
  private closing = false;
  private since = 0;
  private hinted = "";
  /** "Reset everything" asked for once: again, and it's done */
  private sure = 0;

  constructor(stage: HTMLElement, private readonly input: Input, private readonly h: MenuHooks) {
    this.el.hidden = true;
    this.panel.setAttribute("role", "dialog");
    this.panel.setAttribute("aria-label", "Menu");
    this.back.innerHTML = LEFT;
    const shut = make("button", "gm-round gm-shut");
    shut.innerHTML = CROSS;
    for (const [b, name, f] of [[this.back, "Back", () => this.goBack()], [shut, "Back to the game", () => this.close(h.resume)]] as const) { b.type = "button"; b.title = name; b.setAttribute("aria-label", name); b.addEventListener("click", f); }
    const head = make("header", "gm-head"), names = make("div", "gm-names");
    names.append(this.title, this.sub);
    head.append(this.back, names, shut);
    this.tabs.setAttribute("role", "tablist");
    this.wait.type = "button";
    this.wait.innerHTML = "<span>Some of this waits for a restart</span><b>Restart now</b>";
    this.wait.addEventListener("click", () => h.settings.restart());
    const main = make("div", "gm-main"), side = make("div", "gm-side");
    side.append(this.body, this.about, this.wait);
    main.append(this.tabs, side);
    this.panel.append(head, main, this.hints);
    this.el.append(this.panel);
    // (the game beside it isn't played through it)
    this.el.addEventListener("pointerdown", e => e.stopPropagation());
    this.el.addEventListener("contextmenu", e => e.preventDefault());
    h.settings.onChange(() => { if (this.shown) this.refresh(); });
    stage.append(this.el);
  }

  get open(): boolean { return this.shown; }

  /** Once a frame, first thing: `want`, whether it should be up (paused, nothing else over the game). */
  update(dt: number, want: boolean): void {
    if (this.closing) { this.closing = false; this.input.gameplay = true; }
    if (want !== this.shown) {
      if (want) {
        this.shown = this.fresh = true;
        this.input.gameplay = false;
        this.el.hidden = false;
        document.body.classList.add("menu-open");
        // (always from Resume: opened and pressed, it's shut again)
        this.at = -1;
        this.been.delete("home");
        this.go("home");
      } else { this.hide(); this.input.gameplay = true; }
      return;
    }
    if (!want) return;
    if (this.fresh) { this.fresh = false; return; }
    const nav = this.input.menuNav(dt);
    if (nav.page) this.turn(nav.page);
    if (nav.dy) { if (this.picks.length) this.move(nav.dy); else this.body.scrollBy({ top: nav.dy * 70 }); }
    if (nav.dx) this.step(nav.dx);
    if (nav.select) this.step(0);
    else if (nav.back) { if (this.screen === "home") this.close(this.h.resume); else this.goBack(); }
    else if (this.input.padTapped("Menu")) this.close(this.h.resume);
    // (what moves by itself, the hour and the screen's speed, looked at twice a second)
    this.since += dt;
    if (this.sure > 0 && (this.sure -= dt) <= 0) this.refresh();
    if (this.since > 0.5 && this.shown) this.refresh();
    this.drawHints();
  }

  private hide(): void {
    this.remember();
    this.shown = false;
    this.el.hidden = true;
    document.body.classList.remove("menu-open");
  }

  /** close it, then do something (the game has the controls again from the next frame) */
  private close(then: () => void): void {
    this.hide();
    this.closing = true;
    then();
  }

  private goBack(): void { if (this.screen === "home") this.close(this.h.resume); else this.go("home"); }

  // ---- the screens -----------------------------------------------------------------------------------

  private get place(): string { return this.screen === "settings" ? `settings.${this.page}` : this.screen; }
  private remember(): void { if (this.at >= 0) this.been.set(this.place, this.at); }

  /** Show a screen (the settings: at the page they were left). */
  go(screen: Screen): void {
    this.remember();
    this.screen = screen;
    if (screen === "controls") this.tab = this.input.lastDevice;
    this.draw();
  }

  /** the page or tab `by` further round */
  private turn(by: number): void {
    const n = this.screen === "settings" ? this.h.settings.pages.length : this.screen === "controls" ? CONTROL_TABS.length : 0;
    if (!n) return;
    const at = this.screen === "settings" ? this.page : CONTROL_TABS.findIndex(t => t.id === this.tab);
    this.turnTo((at + by + n) % n);
  }
  private turnTo(i: number): void {
    this.remember();
    if (this.screen === "settings") this.page = i; else this.tab = CONTROL_TABS[i]!.id;
    this.draw();
  }

  private draw(): void {
    const { screen } = this;
    this.el.dataset.screen = screen;
    this.picks = [];
    this.notes = [];
    this.at = -1;
    this.sure = 0;
    this.body.textContent = "";
    this.body.scrollTop = 0;
    say(this.title, TITLE[screen]);
    show(this.back, screen !== "home");
    this.drawTabs();
    if (screen === "home") this.home();
    else if (screen === "viewpoints") for (const v of this.h.viewpoints) this.add(action(`view.${v.name}`, v.name, () => this.close(() => this.h.visit(v)), v.place), "gm-row gm-place");
    else if (screen === "settings") this.settings();
    else if (screen === "controls") this.controls();
    else this.credits();
    this.refresh();
    this.focus(this.been.get(this.place) ?? 0, 1);
    if (!this.picks.length) this.explain();
  }

  private drawTabs(): void {
    const list = this.screen === "settings" ? this.h.settings.pages.map(p => p.title) : this.screen === "controls" ? CONTROL_TABS.map(t => t.title) : [];
    const at = this.screen === "settings" ? this.page : CONTROL_TABS.findIndex(t => t.id === this.tab);
    show(this.tabs, list.length > 0);
    this.tabs.textContent = "";
    list.forEach((name, i) => {
      const b = make("button", i === at ? "gm-tab on" : "gm-tab", name);
      b.type = "button";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(i === at));
      b.addEventListener("click", () => this.turnTo(i));
      this.tabs.append(b);
      if (i === at) requestAnimationFrame(() => b.scrollIntoView({ block: "nearest", inline: "center" }));
    });
  }

  private home(): void {
    const h = this.h;
    this.add(action("home.resume", "Resume", () => this.close(h.resume)), "gm-row gm-item gm-first");
    if (h.viewpoints.length) this.add(action("home.viewpoints", "Viewpoints", () => this.go("viewpoints"), "", "Kuwait's landmarks, framed for a photo"), "gm-row gm-item");
    this.add(action("home.photo", "Photo mode", () => this.close(h.photo), "", "Take the camera off and look for the picture"), "gm-row gm-item");
    this.add(action("home.settings", "Settings", () => this.go("settings"), "", "Graphics, sound, controls, the weather and more"), "gm-row gm-item");
    this.add(action("home.controls", "Controls", () => this.go("controls"), "", "Every key, button and touch"), "gm-row gm-item");
    this.add(action("home.credits", "Credits", () => this.go("credits"), "", "Who made the maps, cars, people, trees and sounds"), "gm-row gm-item");
  }

  private settings(): void {
    const s = this.h.settings, page = s.pages[this.page]!;
    for (const row of page.rows) this.add(row);
    this.add({ kind: "action", id: "reset", label: `Reset ${page.title}`, about: "Puts this page back as the game has it.", act: () => { s.reset(page.id); this.refresh(); } }, "gm-row gm-reset");
    const all: PickRow = { kind: "action", id: "resetAll", label: "Reset everything", about: "Puts every page back as the game has it.", side: () => (this.sure > 0 ? "Sure? Once more" : ""), act: () => { if (this.sure > 0) { this.sure = 0; s.reset(); } else this.sure = 4; this.refresh(); } };
    this.add(all, "gm-row gm-reset");
    // (the restart's bar, under them all: last, so one step up from the first row)
    this.wait.classList.remove("on");
    this.picks.push({ el: this.wait, row: { kind: "action", id: "restart", label: "Restart now", about: "Loads the game again from its starting place, with everything as you've set it.", hidden: () => !s.waiting(), act: s.restart }, draw: () => {} });
  }

  private controls(): void {
    const list = make("div", "gm-groups");
    for (const g of CONTROLS[this.tab]) {
      const box = make("section"), dl = make("dl");
      box.append(make("h2", "", g.title), dl);
      for (const [keys, what] of g.controls) { const dt = make("dt"); dt.innerHTML = keysHtml(keys, this.tab, this.input.padId); dl.append(dt, make("dd", "", what)); }
      list.append(box);
    }
    this.body.append(list);
  }

  private credits(): void {
    const at = make("div", "gm-credits");
    at.append(make("p", "", "Nation 965 is built with the work of the people below. Thank you."));
    this.body.append(at);
    // (fetched when it's asked for)
    void import("./creditsView").then(m => m.showCredits(at)).catch(() => at.append(make("p", "", "The credits didn't load.")));
  }

  // ---- the rows --------------------------------------------------------------------------------------

  private add(row: Row, cls = "gm-row"): void {
    if (row.kind === "note") {
      const p = make("p", "gm-note");
      this.notes.push(() => { const t = row.text(); show(p, !!t); if (t) say(p, t); });
      this.body.append(p);
      return;
    }
    const el = make("div", `${cls} gm-${row.kind}`), label = make("span", "gm-label", row.label);
    el.setAttribute("role", row.kind === "switch" ? "switch" : row.kind === "slider" ? "slider" : "button");
    el.setAttribute("aria-label", row.label);
    el.append(label);
    const pick: Pick = { el, row, draw: () => {} };
    const i = this.picks.push(pick) - 1;
    const act = (by: -1 | 0 | 1) => { this.focus(i); this.step(by); };
    if (row.kind === "switch") {
      const knob = make("span", "gm-knob"), word = make("span", "gm-word");
      el.append(word, knob);
      pick.draw = () => { const on = row.get(); el.classList.toggle("yes", on); el.setAttribute("aria-checked", String(on)); say(word, on ? "On" : "Off"); };
    } else if (row.kind === "choice") {
      const box = make("span", "gm-pick"), less = make("button", "gm-arrow"), more = make("button", "gm-arrow"), mid = make("span", "gm-value"), word = make("span"), pips = make("span", "gm-pips");
      less.type = more.type = "button";
      less.innerHTML = LEFT; more.innerHTML = RIGHT;
      less.setAttribute("aria-label", `${row.label}: before`); more.setAttribute("aria-label", `${row.label}: next`);
      less.addEventListener("click", e => { e.stopPropagation(); act(-1); });
      more.addEventListener("click", e => { e.stopPropagation(); act(1); });
      mid.append(word, pips);
      box.append(less, mid, more);
      el.append(box);
      pick.draw = () => {
        const all = row.choices(), at = all.findIndex(c => c.value === row.get()), instead = row.instead?.() ?? null, text = instead ?? all[at]?.label ?? "";
        say(word, text);
        el.setAttribute("aria-label", `${row.label}: ${text}`);
        if (pips.childElementCount !== all.length) pips.replaceChildren(...all.map(() => make("i")));
        [...pips.children].forEach((p, k) => p.classList.toggle("on", !instead && k === at));
        less.disabled = !instead && at <= 0;
        more.disabled = !instead && at >= all.length - 1;
      };
    } else if (row.kind === "slider") {
      const bar = make("span", "gm-bar"), groove = make("span"), fill = make("i"), word = make("span", "gm-word");
      groove.append(fill);
      bar.append(groove);
      el.append(word, bar);
      el.setAttribute("aria-valuemin", String(row.min)); el.setAttribute("aria-valuemax", String(row.max));
      this.drag(bar, k => { this.focus(i); const v = row.min + Math.round(k * (row.max - row.min) / row.step) * row.step; row.set(Number(Math.min(row.max, v).toFixed(4))); this.refresh(); });
      pick.draw = () => { const v = row.get(); fill.style.width = `${Math.round(1000 * Math.min(1, Math.max(0, (v - row.min) / (row.max - row.min)))) / 10}%`; say(word, row.show(v)); el.setAttribute("aria-valuenow", String(v)); el.setAttribute("aria-valuetext", row.show(v)); };
    } else {
      const side = make("span", "gm-word");
      el.append(side);
      pick.draw = () => say(side, row.side?.() ?? "");
      if (cls.includes("gm-item") || row.id === "controls.list") { const go = make("span", "gm-go"); go.innerHTML = RIGHT; el.append(go); }
    }
    // (a slider's own bar moves it: a click beside it only picks the row)
    el.addEventListener("click", () => { if (row.kind === "slider") this.focus(i); else act(0); });
    el.addEventListener("pointermove", e => { if (e.pointerType === "mouse" && (e.movementX || e.movementY)) this.focus(i, 0); });
    this.body.append(el);
  }

  /** A bar that's dragged: `to` is told how far along (0 … 1). With a finger, only once it moves sideways or lets go: a scroll that starts on it isn't a change. */
  private drag(bar: HTMLElement, to: (k: number) => void): void {
    let held: { id: number; x: number; y: number; on: boolean } | null = null;
    const along = (e: PointerEvent) => { const r = bar.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left - 10) / Math.max(1, r.width - 20))); };
    bar.addEventListener("pointerdown", e => {
      if (e.button !== 0) return;
      held = { id: e.pointerId, x: e.clientX, y: e.clientY, on: e.pointerType !== "touch" };
      try { bar.setPointerCapture(e.pointerId); } catch { /* (a pointer that's already gone) */ }
      if (held.on) to(along(e));
    });
    bar.addEventListener("pointermove", e => {
      if (held?.id !== e.pointerId) return;
      if (!held.on && Math.abs(e.clientX - held.x) > 6 && Math.abs(e.clientX - held.x) > Math.abs(e.clientY - held.y)) held.on = true;
      if (held.on) to(along(e));
    });
    bar.addEventListener("pointerup", e => { if (held?.id === e.pointerId && !held.on && Math.abs(e.clientY - held.y) < 8) to(along(e)); held = null; });
    bar.addEventListener("pointercancel", () => { held = null; });
    bar.addEventListener("click", e => e.stopPropagation());
  }

  private step(by: -1 | 0 | 1): void {
    const p = this.picks[this.at];
    if (!p) return;
    if (stepRow(p.row, by) && this.shown) this.refresh();
  }

  private move(by: number): void { this.focus(this.at + by, by); }

  /** Pick row `i`, or the next one there (`way`) if it isn't: round the ends. `way` 0: the pointer's on it, nothing scrolls. */
  private focus(i: number, way = 1): void {
    const n = this.picks.length;
    if (!n) return;
    let k = ((i % n) + n) % n;
    for (let tries = 0; this.picks[k]!.row.hidden?.() && tries < n; tries++) k = (k + (way < 0 ? -1 : 1) + n) % n;
    if (k === this.at) return;
    this.picks[this.at]?.el.classList.remove("on");
    this.at = k;
    const p = this.picks[k]!;
    p.el.classList.add("on");
    if (way) p.el.scrollIntoView?.({ block: "nearest" });
    // (the first row: what's over it too)
    if (way && k === 0) this.body.scrollTop = 0;
    this.explain();
  }

  private explain(): void {
    const row = this.picks[this.at]?.row, a = row?.about, text = (typeof a === "function" ? a() : a) ?? "";
    show(this.about, this.screen === "settings");
    say(this.about, text);
  }

  /** what the rows say, as things stand now */
  private refresh(): void {
    this.since = 0;
    for (const p of this.picks) { show(p.el, !p.row.hidden?.()); p.draw(); }
    for (const f of this.notes) f();
    // (the row picked has gone: the next one)
    if (this.picks[this.at]?.row.hidden?.()) this.focus(this.at + 1);
    say(this.sub, this.screen === "home" ? this.h.settings.about() : "");
    show(this.sub, this.screen === "home");
    show(this.wait, this.screen === "settings" && this.h.settings.waiting());
    this.explain();
  }

  /** What the keys or buttons do here, along the bottom (a finger needs none). */
  private drawHints(): void {
    const d = this.input.lastDevice, key = `${d}|${this.screen}|${this.input.padId}`;
    if (key === this.hinted) return;
    this.hinted = key;
    const pad = d === "controller", text = this.screen === "controls" || this.screen === "credits";
    const list: [string[], string][] = [
      [pad ? ["↑", "↓"] : ["↑", "↓"], text ? "Scroll" : "Choose"],
      ...(this.screen === "settings" ? [[pad ? ["← →"] : ["←", "→"], "Change"]] as [string[], string][] : []),
      ...(this.screen === "settings" || this.screen === "controls" ? [[pad ? ["LB", "RB"] : ["Q", "E"], "Page"]] as [string[], string][] : []),
      ...(text ? [] : [[pad ? ["A"] : ["Enter"], "Select"]] as [string[], string][]),
      [pad ? ["B"] : ["Esc"], this.screen === "home" ? "Resume" : "Back"],
    ];
    show(this.hints, d !== "touch");
    this.hints.innerHTML = list.map(([keys, what]) => `<span>${keysHtml(keys, d, this.input.padId)} ${what}</span>`).join("");
  }
}

const action = (id: string, label: string, act: () => void, side = "", about = ""): PickRow => ({ kind: "action", id, label, about, act, side: () => side || about });

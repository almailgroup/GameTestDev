import "./settingsMenu.css";
import type { Input } from "../../engine/core/Input";
import { buildTabs, MenuPlace, type Entry, type MenuHooks, type Show, type TabId } from "./menuModel";
import { keysHtml } from "./notices";
import type { PickRow, Row } from "./settingsModel";
import { lookFor } from "../wardrobe/mirror";

export type { MenuHooks, MenuSettings } from "./menuModel";

/**
 * The game's menu, up while it's paused (P, Esc, Menu on a controller, the Menu button on a touch
 * screen), over the whole screen with the game dimmed behind it: a row of tabs, under them the tab's
 * entries at the left, what the chosen one holds in the middle, and at the right what the chosen row
 * does. What's in it is menuModel.ts's; this draws it and hears the mouse and the fingers.
 *
 * Up and down (arrows, W/S, the D-pad or stick) pick, right or Enter / A goes in from the left column,
 * left and right change a row, Q/E or LB/RB turn the tabs, Esc / B goes back out; or the mouse, or a
 * finger. The game's own loop drives it (`update`), so every device is read in one place (Input.menuNav).
 */

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const button = (cls: string, text = ""): HTMLButtonElement => { const b = make("button", cls, text); b.type = "button"; return b; };
const say = (e: HTMLElement, text: string) => { if (e.textContent !== text) e.textContent = text; };
const show = (e: HTMLElement, on: boolean) => { if (e.hidden === on) e.hidden = !on; };
const told = (a: string | (() => string) | undefined): string => (typeof a === "function" ? a() : a) ?? "";
const ICON = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const LEFT = ICON("M14.5 5.5 8 12l6.5 6.5"), RIGHT = ICON("M9.5 5.5 16 12l-6.5 6.5"), CROSS = ICON("M6 6l12 12M18 6 6 18");

/** a row as it's drawn: its element, and what it says of itself */
interface Drawn { el: HTMLElement; row: PickRow; draw: () => void }

/** a column that scrolls, with a mark at its foot (and its head) while there's more that way */
class Column {
  readonly el: HTMLElement;
  readonly list = make("div", "gm-list");
  constructor(cls: string) {
    this.el = make("div", `gm-col ${cls}`);
    this.el.append(this.list);
    this.list.addEventListener("scroll", () => this.more(), { passive: true });
  }
  more(): void {
    const l = this.list, left = l.scrollHeight - l.clientHeight - l.scrollTop;
    this.el.classList.toggle("up", l.scrollTop > 4);
    this.el.classList.toggle("down", left > 4);
  }
}

export class GameMenu {
  readonly el = make("div", "gm");
  private readonly hour = make("b");
  private readonly weather = make("span");
  private readonly area = make("span");
  private readonly tabs: HTMLButtonElement[] = [];
  private readonly cats = new Column("gm-cats");
  private readonly body = new Column("gm-body");
  private readonly about = make("div", "gm-about");
  private readonly aboutName = make("h2");
  private readonly aboutText = make("p");
  private readonly wait = button("gm-wait");
  private readonly hints = make("footer", "gm-hints");
  private readonly map = make("canvas", "gm-map");
  /** where you stand, beside the wardrobe's rows: the game draws you there (wardrobe/Dressing.ts) */
  private readonly you = make("div", "gm-you");
  private readonly place: MenuPlace;
  private readonly credits: Entry[] = [];
  private entries: HTMLElement[] = [];
  private rows: Drawn[] = [];
  private notes: (() => void)[] = [];
  /** what the columns were last drawn for, and the map */
  private drawnTab = "";
  private drawnBody = "";
  private mapped = "";
  private shown = false;
  /** the frame it opened on: the press that paused isn't also a choice */
  private fresh = false;
  /** it closed this frame: the game still doesn't have the controls until the next */
  private closing = false;
  /** it was left by going somewhere: it opens at its first tab again, not where it was */
  private left = true;
  /** left or right has just gone in or out of a column: until it's let go, it changes nothing there */
  private crossed = false;
  private since = 0;
  private hinted = "";

  constructor(stage: HTMLElement, private readonly input: Input, private readonly h: MenuHooks) {
    this.place = new MenuPlace(buildTabs(h, { leave: then => { this.left = true; this.close(then); }, device: () => input.lastDevice, credits: this.credits }));
    this.el.hidden = true;
    this.el.classList.toggle("mirrored", !!h.mirror);
    const frame = make("section", "gm-frame"), info = make("div", "gm-info"), top = make("div", "gm-top"), tabs = make("nav", "gm-tabs"), side = make("div", "gm-side"), resume = button("gm-resume");
    frame.setAttribute("role", "dialog");
    frame.setAttribute("aria-label", "Menu");
    tabs.setAttribute("role", "tablist");
    info.append(this.hour, this.weather, this.area);
    this.place.tabs.forEach(t => {
      const b = button("gm-tab", t.title);
      b.setAttribute("role", "tab");
      b.addEventListener("click", () => this.go(t.id));
      this.tabs.push(b);
      tabs.append(b);
    });
    resume.innerHTML = `${CROSS}<span>Resume</span>`;
    resume.title = "Back to the game";
    resume.addEventListener("click", () => this.close(h.resume));
    this.wait.innerHTML = "<span>Some of this waits for a restart</span><b>Restart now</b>";
    this.wait.addEventListener("click", () => h.settings.restart());
    this.about.append(this.aboutName, this.aboutText);
    side.append(this.about, this.wait);
    top.append(tabs, resume);
    const name = make("h1"), logo = make("img");
    logo.src = `${import.meta.env.BASE_URL}assets/ui/logo.webp`; logo.alt = "Nation 965"; logo.width = 1100; logo.height = 527; logo.draggable = false;
    name.append(logo);
    frame.append(name, info, top, this.cats.el, this.body.el, side, this.you, this.hints);
    this.turning();
    this.el.append(frame);
    // (the game behind it isn't played through it)
    this.el.addEventListener("pointerdown", e => e.stopPropagation());
    this.el.addEventListener("contextmenu", e => e.preventDefault());
    // (the map picture opens the map)
    this.map.addEventListener("click", () => { if (this.place.tab.id === "map") this.place.tab.entries[0]!.act?.(); });
    new ResizeObserver(() => { if (this.shown) this.refresh(); }).observe(this.body.el);
    h.settings.onChange(() => { if (this.shown) this.refresh(); });
    if (h.online) {
      this.el.append(h.online.form.el);
      // (signed in or out: other entries, and your name on one)
      // (who you are, in the corner on every page: a press opens your profile)
      const me = button("gm-me"), on = h.online, face = () => { const b = on.badge(); me.replaceChildren(b ?? "Sign in"); me.title = b ? "Your profile" : "Sign in, or create an account"; };
      me.addEventListener("click", () => this.go("online"));
      info.prepend(me);
      face();
      h.online.onChange(() => { face(); if (this.place.tab.id !== "online") return; this.drawnTab = ""; if (this.shown) this.draw(); });
    }
    stage.append(this.el);
  }

  get open(): boolean { return this.shown; }

  /** Once a frame, first thing: `want`, whether it should be up (paused, nothing else over the game). */
  update(dt: number, want: boolean): void {
    if (this.closing) { this.closing = false; this.input.gameplay = true; }
    if (want !== this.shown) {
      if (want) this.unfold(); else { this.hide(); this.input.gameplay = true; }
      return;
    }
    if (!want) return;
    if (this.fresh) { this.fresh = false; return; }
    const form = this.h.online?.form;
    if (form?.open) { form.update(dt); return; }
    const nav = this.input.menuNav(dt), p = this.place;
    this.mirrored(dt);
    if (!nav.sideways) this.crossed = false;
    if (nav.page) this.turn(nav.page);
    if (nav.dy) { if (p.move(nav.dy)) this.draw(true); else this.body.list.scrollBy({ top: nav.dy * 70 }); }
    if (nav.dx && !this.crossed) this.step(nav.dx);
    if (nav.select) this.step(0);
    else if (nav.back) { if (p.back()) this.draw(); else this.close(this.h.resume); }
    else if (this.input.padTapped("Menu")) this.close(this.h.resume);
    if (!this.shown) return;
    // (what moves by itself, the hour and the screen's speed, looked at twice a second)
    this.since += dt;
    if (this.since > 0.5) this.refresh();
    this.drawHints();
  }

  private unfold(): void {
    this.shown = this.fresh = true;
    this.input.gameplay = false;
    this.el.hidden = false;
    document.body.classList.add("menu-open");
    this.h.mirror?.show(false);
    this.place.restart(this.left);
    this.left = false;
    this.drawnTab = this.drawnBody = this.mapped = "";
    this.draw(true);
    this.drawHints();
  }

  private hide(): void {
    this.shown = false;
    this.h.online?.form.close();
    this.el.hidden = true;
    document.body.classList.remove("menu-open");
    this.h.mirror?.show(false);
  }

  /** The wardrobe: told where there's room for you, and what's being chosen; the right stick turns you and comes nearer. */
  private mirrored(dt: number): void {
    const m = this.h.mirror, p = this.place;
    if (!m) return;
    m.show(p.tab.id === "wardrobe");
    if (!m.on) return;
    const r = this.you.getBoundingClientRect(), s = this.input.padStick("R");
    m.box = { x: r.left, y: r.top, w: r.width, h: r.height };
    m.see(lookFor(p.row?.id ?? (p.entry?.rows?.length ? (p.entry.id === "wardrobe.clothes" ? undefined : p.entry.rows.find((q): q is PickRow => q.kind !== "note" && !q.hidden?.())?.id) : undefined)));
    if (Math.abs(s.x) > Math.abs(s.y)) m.turn(s.x * dt * 3.2); else if (s.y) m.zoom(-s.y * dt * 1.6);
  }

  /** dragged, you turn; the wheel, or two fingers, come nearer */
  private turning(): void {
    const { you } = this, m = this.h.mirror, at = new Map<number, { x: number; y: number }>();
    if (!m) return;
    const apart = () => { const [a, b] = [...at.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
    you.addEventListener("pointerdown", e => { at.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { you.setPointerCapture(e.pointerId); } catch { /* (gone already) */ } });
    you.addEventListener("pointermove", e => {
      const was = at.get(e.pointerId);
      if (!was) return;
      const before = apart();
      at.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (at.size > 1) m.zoom((apart() - before) / 220); else m.turn((e.clientX - was.x) * 0.011);
    });
    for (const k of ["pointerup", "pointercancel"] as const) you.addEventListener(k, e => at.delete(e.pointerId));
    you.addEventListener("wheel", e => { e.preventDefault(); m.zoom(-Math.sign(e.deltaY) * 0.14); }, { passive: false });
  }

  /** close it, then do something (the game has the controls again from the next frame) */
  private close(then: () => void): void {
    this.hide();
    this.closing = true;
    then();
  }

  /** Show a tab. */
  go(tab: TabId): void {
    this.place.goTo(tab);
    this.arrived();
  }
  private turn(by: number): void {
    this.place.turn(by);
    this.arrived();
  }
  private arrived(): void {
    const p = this.place;
    // (the controls: of whatever's in your hands)
    if (p.tab.id === "controls") p.pickEntry(p.tab.entries.findIndex(e => e.id === `controls.${this.input.lastDevice}`));
    if (p.tab.id === "credits") this.loadCredits();
    this.draw(true);
  }

  /** the credits' parts: fetched when they're asked for */
  private loadCredits(): void {
    if (this.credits.length) return;
    this.credits.push({ id: "credits.wait", title: "Loading" });
    void import("./creditsView").then(m => m.CREDITS.map((c): Entry => ({ id: `credits.${c.title}`, title: c.title, show: { kind: "text", fill: at => m.showCredit(c, at) } })), () => [])
      .then(all => {
        this.credits.splice(0, Infinity, ...all);
        this.drawnTab = "";
        if (this.shown) this.draw();
      });
  }

  // ---- drawing ---------------------------------------------------------------------------------------

  /** Everything as it stands; `follow`: what's picked is scrolled into sight. */
  private draw(follow = false): void {
    const p = this.place, { tab, entry } = p;
    if (this.drawnTab !== tab.id) {
      this.drawnTab = tab.id;
      this.el.dataset.tab = tab.id;
      this.el.classList.toggle("wide", !!tab.wide);
      this.tabs.forEach((b, i) => { const on = p.tabs[i] === tab; b.classList.toggle("on", on); b.setAttribute("aria-selected", String(on)); });
      this.entries = tab.entries.map((e, i) => this.entryBox(e, i));
      this.cats.list.replaceChildren(...this.entries);
      this.cats.list.scrollTop = 0;
    }
    const s = entry?.show, key = s?.kind === "map" ? "map" : `${entry?.id}|${s?.kind === "keys" ? s.device + this.input.padId : ""}`;
    if (this.drawnBody !== key) {
      this.drawnBody = key;
      this.rows = [];
      this.notes = [];
      this.body.el.dataset.kind = s?.kind ?? (entry?.rows ? "rows" : "none");
      this.body.list.replaceChildren();
      this.body.list.scrollTop = 0;
      for (const row of entry?.rows ?? []) this.addRow(row);
      if (s) this.beside(s);
    }
    this.refresh();
    if (!follow) return;
    this.entries[p.entryAt]?.scrollIntoView?.({ block: "nearest" });
    if (!p.inside) return;
    this.rows[p.rowAt]?.el.scrollIntoView?.({ block: "nearest" });
    // (the first row: what's over it too)
    if (p.rowAt === 0) this.body.list.scrollTop = 0;
  }

  private entryBox(e: Entry, i: number): HTMLElement {
    const el = make("div", "gm-row gm-entry");
    el.setAttribute("role", "button");
    el.append(make("span", "gm-label", e.title));
    el.addEventListener("click", () => { this.place.pickEntry(i); if (e.act) e.act(); if (this.shown) this.draw(true); });
    // (what a click does at once, shown beside it as the mouse comes over it; a page is only turned to by a click)
    if (e.act) el.addEventListener("pointermove", ev => { if (moved(ev) && (this.place.inside || this.place.entryAt !== i)) { this.place.pickEntry(i); this.draw(); } });
    return el;
  }

  private beside(s: Show): void {
    const at = this.body.list;
    if (s.kind === "map") { this.mapped = ""; at.append(this.map); return; }
    if (s.kind === "text") { const t = make("div", "gm-text"); s.fill(t); at.append(t); return; }
    const all = make("div", "gm-groups");
    for (const g of s.groups) {
      const box = make("section");
      box.append(make("h2", "", g.title));
      for (const [keys, what] of g.controls) {
        const line = make("div", "gm-key"), k = make("span", "gm-keys");
        k.innerHTML = keysHtml(keys, s.device, this.input.padId);
        line.append(make("span", "", what), k);
        box.append(line);
      }
      all.append(box);
    }
    at.append(all);
  }

  private addRow(row: Row): void {
    if (row.kind === "note") {
      const p = make("p", "gm-note");
      this.notes.push(() => { const t = row.text(); show(p, !!t); if (t) say(p, t); });
      this.body.list.append(p);
      return;
    }
    const i = this.rows.length;
    // (the restart's bar stands by itself, in sight whatever's scrolled)
    if (row.id === "restart") { this.rows.push({ el: this.wait, row, draw: () => {} }); return; }
    const el = make("div", `gm-row gm-${row.kind}${row.id.startsWith("reset") ? " gm-reset" : ""}`), label = make("span", "gm-label", row.label);
    el.setAttribute("role", row.kind === "switch" ? "switch" : row.kind === "slider" ? "slider" : "button");
    el.setAttribute("aria-label", row.label);
    el.append(label);
    const drawn: Drawn = { el, row, draw: () => {} };
    this.rows.push(drawn);
    const act = (by: -1 | 0 | 1) => { this.place.pickRow(i); this.step(by); };
    if (row.kind === "switch" || row.kind === "choice") {
      const box = make("span", "gm-pick"), less = button("gm-arrow"), more = button("gm-arrow"), mid = make("span", "gm-value"), word = make("span"), pips = make("span", "gm-pips");
      less.innerHTML = LEFT; more.innerHTML = RIGHT;
      less.setAttribute("aria-label", `${row.label}: before`); more.setAttribute("aria-label", `${row.label}: next`);
      less.addEventListener("click", e => { e.stopPropagation(); act(-1); });
      more.addEventListener("click", e => { e.stopPropagation(); act(1); });
      mid.append(word, pips);
      box.append(less, mid, more);
      el.append(box);
      drawn.draw = () => {
        // (off and on, as a choice of two)
        const at = row.kind === "switch" ? Number(row.get()) : row.choices().findIndex(c => c.value === row.get()), n = row.kind === "switch" ? 2 : row.choices().length;
        const instead = row.kind === "choice" ? row.instead?.() ?? null : null, text = instead ?? (row.kind === "switch" ? (at ? "On" : "Off") : row.choices()[at]?.label ?? "");
        say(word, text);
        if (row.kind === "switch") el.setAttribute("aria-checked", String(!!at)); else el.setAttribute("aria-label", `${row.label}: ${text}`);
        if (pips.childElementCount !== n) pips.replaceChildren(...Array.from({ length: n }, () => make("i")));
        [...pips.children].forEach((p, k) => p.classList.toggle("on", !instead && k === at));
        less.disabled = !instead && at <= 0;
        more.disabled = !instead && at >= n - 1;
      };
    } else if (row.kind === "slider") {
      const bar = make("span", "gm-bar"), groove = make("span"), fill = make("i"), word = make("span", "gm-word");
      groove.append(fill);
      bar.append(groove);
      el.append(word, bar);
      el.setAttribute("aria-valuemin", String(row.min)); el.setAttribute("aria-valuemax", String(row.max));
      this.drag(bar, k => { this.place.pickRow(i); const v = row.min + Math.round(k * (row.max - row.min) / row.step) * row.step; row.set(Number(Math.min(row.max, v).toFixed(4))); this.draw(); });
      drawn.draw = () => { const v = row.get(); fill.style.width = `${Math.round(1000 * Math.min(1, Math.max(0, (v - row.min) / (row.max - row.min)))) / 10}%`; say(word, row.show(v)); el.setAttribute("aria-valuenow", String(v)); el.setAttribute("aria-valuetext", row.show(v)); };
    } else {
      const word = make("span", "gm-word");
      el.append(word);
      drawn.draw = () => say(word, row.side?.() ?? "");
    }
    // (a slider's own bar moves it: a click beside it only picks the row)
    el.addEventListener("click", () => { if (row.kind === "slider") { this.place.pickRow(i); this.draw(); } else act(0); });
    el.addEventListener("pointermove", e => { if (moved(e) && !(this.place.inside && this.place.rowAt === i)) { this.place.pickRow(i); this.draw(); } });
    this.body.list.append(el);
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
    const was = this.place.inside;
    if (!this.place.step(by) || !this.shown) return;
    const crossed = this.place.inside !== was;
    if (crossed && by) this.crossed = true;
    this.draw(crossed);
  }

  /** what it all says, as things stand now */
  private refresh(): void {
    const p = this.place, s = this.h.settings;
    this.since = 0;
    p.settle();
    const { entry, row } = p;
    p.tab.entries.forEach((e, i) => { const el = this.entries[i]; if (!el) return; show(el, !e.hidden?.()); el.classList.toggle("on", i === p.entryAt && !p.inside); el.classList.toggle("in", i === p.entryAt && p.inside); });
    this.rows.forEach((d, i) => { show(d.el, !d.row.hidden?.()); d.el.classList.toggle("on", p.inside && i === p.rowAt); d.draw(); });
    for (const f of this.notes) f();
    show(this.wait, p.tab.id === "settings" && s.waiting());
    say(this.aboutName, row?.label ?? entry?.title ?? "");
    say(this.aboutText, told(row ? row.about : entry?.about));
    const [hour, weather] = s.about();
    say(this.hour, hour);
    say(this.weather, weather);
    say(this.area, this.h.area?.() ?? "");
    this.drawMap(entry?.show);
    this.cats.more();
    this.body.more();
  }

  /** The country round the spot the entry's about, drawn again only when that's another spot, or its box another size. */
  private drawMap(s: Show | undefined): void {
    const picture = this.h.map?.picture;
    if (s?.kind !== "map" || !picture) return;
    const at = s.at(), c = this.map, dpr = Math.min(2, devicePixelRatio), w = c.clientWidth, h = c.clientHeight, key = [at.x | 0, at.z | 0, at.heading.toFixed(2), at.view, w, h, dpr].join();
    if (key === this.mapped || !w || !h) return;
    this.mapped = key;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    picture(c, at, dpr);
  }

  /** What the keys or buttons do here, bottom right (a finger needs none). */
  private drawHints(): void {
    const d = this.input.lastDevice, p = this.place, row = p.row, changes = !!row && row.kind !== "action", slides = row?.kind === "slider", reads = p.inside && !row;
    const dress = !!this.h.mirror && p.tab.id === "wardrobe";
    const key = `${d}|${this.input.padId}|${p.inside}|${changes}|${slides}|${reads}|${dress}`;
    if (key === this.hinted) return;
    this.hinted = key;
    const pad = d === "controller";
    const list: [string[], string][] = [
      [pad ? ["↑↓"] : ["↑", "↓"], reads ? "Scroll" : "Choose"],
      ...(changes ? [[pad ? ["← →"] : ["←", "→"], "Change"]] as [string[], string][] : []),
      ...(reads || slides ? [] : [[pad ? ["A"] : ["Enter"], "Select"]] as [string[], string][]),
      ...(dress ? [[pad ? ["RS"] : ["Drag"], "Turn round"]] as [string[], string][] : []),
      [pad ? ["LB", "RB"] : ["Q", "E"], "Tabs"],
      [pad ? ["B"] : ["Esc"], p.inside ? "Back" : "Resume"],
    ];
    show(this.hints, d !== "touch");
    this.hints.innerHTML = list.map(([keys, what]) => `<span>${what} ${keysHtml(keys, d, this.input.padId)}</span>`).join("");
  }
}

/** a mouse that has really moved (not the page under it) */
const moved = (e: PointerEvent): boolean => e.pointerType === "mouse" && !!(e.movementX || e.movementY);

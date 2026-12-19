import type { Nav } from "../core/Input";
import { ACCOUNT_NAMES, Bank, CONTACTS, formatKwd, parseKwd, type AccountId } from "./bank";

/**
 * What's on the phone's screen: a page of HTML 393 × 738 CSS pixels, painted onto the 3D phone's
 * screen by `Phone` (and kept over it, unseen, for the mouse). A home screen with the apps, and the apps: Camera and Bank.
 *
 * It works with the mouse (click), the keyboard (arrows, Enter, Esc) and a controller (D-pad or left
 * stick to move between buttons, A to press, B to go back): `nav` moves a highlight between whatever
 * can be pressed, by where things are on the screen.
 */
export const SCREEN = { w: 393, h: 738 };

/** a typical afternoon in Kuwait, °C, month by month (for the weather in the status bar) */
const KUWAIT_C = [19, 22, 27, 33, 40, 45, 46, 46, 43, 37, 28, 21];

type Kids = (Node | string | null | false | undefined)[];
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, unknown> = {}, ...kids: Kids): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") e.addEventListener(k.slice(2), v as EventListener);
    else if (k === "html") e.innerHTML = String(v);
    else e.setAttribute(k, v === true ? "" : String(v));
  }
  for (const k of kids) if (k !== null && k !== undefined && k !== false) e.append(k);
  return e;
}
/** something that can be pressed (and moved to with the D-pad) */
const btn = (cls: string, label: string, onclick: () => void, ...kids: Kids) =>
  h("button", { class: cls, type: "button", "data-nav": true, "aria-label": label, onclick }, ...kids);

const ICON = {
  camera: `<svg viewBox="0 0 64 64"><rect x="10" y="20" width="44" height="30" rx="7" fill="#fff" fill-opacity=".95"/><path d="M24 20l4-6h8l4 6" fill="#fff" fill-opacity=".95"/><circle cx="32" cy="35" r="9.5" fill="#3a3d42"/><circle cx="32" cy="35" r="6" fill="#6f7a86"/><circle cx="35" cy="32" r="1.8" fill="#fff" fill-opacity=".8"/><circle cx="46" cy="27" r="2" fill="#f5c451"/></svg>`,
  bank: `<svg viewBox="0 0 64 64"><path d="M32 12L12 23v4h40v-4z" fill="#fff"/><rect x="16" y="29" width="5" height="16" rx="1" fill="#fff"/><rect x="25" y="29" width="5" height="16" rx="1" fill="#fff"/><rect x="34" y="29" width="5" height="16" rx="1" fill="#fff"/><rect x="43" y="29" width="5" height="16" rx="1" fill="#fff"/><rect x="12" y="47" width="40" height="5" rx="1.5" fill="#fff"/></svg>`,
  flip: `<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/><path d="M9 13a3 3 0 0 1 5-2.2M15 13a3 3 0 0 1-5 2.2" fill="none" stroke="#fff" stroke-width="1.5"/><path d="M14 9.6v1.6h-1.6M10 16.4v-1.6h1.6" fill="none" stroke="#fff" stroke-width="1.5"/></svg>`,
  flash: `<svg viewBox="0 0 24 24"><path d="M13 3L6 13h5l-1 8 7-10h-5z" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
  back: `<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  send: `<svg viewBox="0 0 24 24"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  swap: `<svg viewBox="0 0 24 24"><path d="M7 7h12l-3-3M17 17H5l3 3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  weather: `<svg viewBox="0 0 26 20"><circle cx="9" cy="8" r="4.2" fill="#f5c451"/><g stroke="#f5c451" stroke-width="1.4" stroke-linecap="round"><path d="M9 1.2v1.6M2.2 8h1.6M4.2 3.2l1.1 1.1M13.8 3.2l-1.1 1.1"/></g><path d="M9.5 18.5h11a4 4 0 0 0 .4-8 5.2 5.2 0 0 0-9.9 1.4 3.4 3.4 0 0 0-1.5 6.6z" fill="#fff"/></svg>`,
  tree: `<svg viewBox="0 0 393 450" preserveAspectRatio="xMidYMax slice"><path d="M0 392 Q90 370 190 384 T393 378 V450 H0Z" fill="#0a0c0a"/><g fill="none" stroke="#0a0c0a" stroke-linecap="round"><path d="M238 440 C232 392 242 352 231 296" stroke-width="11"/><path d="M233 330 C206 304 184 292 156 252" stroke-width="6"/><path d="M235 316 C259 284 278 270 303 232" stroke-width="6"/><path d="M231 300 C223 262 229 232 213 192" stroke-width="5"/><path d="M164 264 L133 246M156 252 L152 214M184 289 L166 302" stroke-width="3"/><path d="M292 246 L323 233M303 232 L299 198M270 272 L290 284" stroke-width="3"/><path d="M215 200 L197 172M214 199 L232 168M221 232 L203 222" stroke-width="2.4"/><path d="M133 246 L118 248M152 214 L140 200M152 214 L160 196M323 233 L338 228M299 198 L290 184M299 198 L309 182M197 172 L190 158M232 168 L240 152" stroke-width="1.6"/></g></svg>`,
  check: `<svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24" fill="none" stroke="currentColor" stroke-width="3"/><path class="tick" d="M15 27l7 7 15-16" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};

interface View {
  el: HTMLElement;
  /** the app it belongs to (null: the home screen) */
  app: "camera" | "bank" | null;
  /** dark status bar text on a light screen */
  light: boolean;
  focus: HTMLElement | null;
  /** what B / Esc does (default: go back a screen) */
  back?: () => void;
  /** where the app opened from (the icon), for zooming back into it */
  origin?: { x: number; y: number };
}

export class PhoneUI {
  readonly el = h("div", { class: "phone-screen", role: "application", "aria-label": "Phone" });
  private readonly layers = h("div", { class: "ps-layers" });
  private readonly status = h("div", { class: "ps-status" });
  private readonly clock = h("span", { class: "ps-time" });
  private readonly views: View[] = [];
  private readonly bank = new Bank();
  /** photos taken (data URLs), newest first */
  readonly photos: string[] = [];
  /** the camera app: open (the viewfinder shows through), which lens, and the zoom */
  camera = { active: false, selfie: false, zoom: 1 };
  /** take a photo now: the viewfinder's picture as a data URL (null if it can't) */
  onShutter: (() => string | null) | null = null;
  /** asked to put the phone away (back from the home screen) */
  onClose: (() => void) | null = null;
  private home!: View;
  /** the hour the phone's clock shows, 0 … 24 (the game's own time of day, when it's given one) */
  hour: () => number = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };

  constructor() {
    const temp = KUWAIT_C[new Date().getMonth()];
    this.status.append(this.clock, h("span", { class: "ps-icons", html: `<span class="ps-weather">${ICON.weather}${temp}°</span><svg viewBox="0 0 27 13" width="27" height="13"><rect x=".5" y=".5" width="23" height="12" rx="3.5" fill="none" stroke="currentColor" stroke-opacity=".45"/><rect x="2" y="2" width="17" height="9" rx="2.2" fill="currentColor"/><rect x="24.6" y="4.2" width="1.8" height="4.6" rx=".9" fill="currentColor" fill-opacity=".45"/></svg>` }));
    this.el.append(this.layers, this.status, h("div", { class: "ps-homebar" }));
    this.el.style.width = `${SCREEN.w}px`;
    this.el.style.height = `${SCREEN.h}px`;
    this.buildHome();
    this.tick();
  }

  /** Show where the controller's highlight is (controller or keyboard) or not (mouse). */
  set highlight(on: boolean) {
    this.el.classList.toggle("pad", on);
  }

  /** Once a second or so: the clock. */
  tick(): void {
    const hours = this.hour(), hh = Math.floor(hours), mm = Math.floor((hours - hh) * 60);
    const t = `${hh % 12 || 12}:${String(mm).padStart(2, "0")} ${hh < 12 ? "am" : "pm"}`;
    if (this.clock.textContent !== t) this.clock.textContent = t;
  }

  /** Back to the home screen at once (when the phone is put away). */
  reset(): void {
    while (this.views.length > 1) this.views.pop()!.el.remove();
    this.home.el.classList.remove("under", "behind-zoom", "behind-slide");
    this.camera.active = false;
    this.el.classList.remove("see-through");
    this.syncStatus();
  }

  private get top(): View {
    return this.views[this.views.length - 1]!;
  }

  // ---- moving about -----------------------------------------------------------------------

  /** The controller or keyboard: move the highlight, press, or go back. */
  nav(n: Nav): void {
    const v = this.top;
    if (n.back) { (v.back ?? (() => this.pop()))(); return; }
    if (n.dx || n.dy) this.move(n.dx, n.dy);
    if (n.select) {
      const f = this.focused();
      if (f) { f.classList.add("pressed"); setTimeout(() => f.classList.remove("pressed"), 140); f.click(); }
    }
  }

  private focusables(v: View = this.top): HTMLElement[] {
    return [...v.el.querySelectorAll<HTMLElement>("[data-nav]")].filter(e => !e.hasAttribute("disabled") && e.offsetParent !== null);
  }

  private focused(): HTMLElement | null {
    const v = this.top;
    if (v.focus && v.el.contains(v.focus) && v.focus.offsetParent !== null) return v.focus;
    const first = v.el.querySelector<HTMLElement>("[data-autofocus]") ?? this.focusables(v)[0] ?? null;
    this.setFocus(first);
    return first;
  }

  private setFocus(e: HTMLElement | null): void {
    const v = this.top;
    v.focus?.classList.remove("nav-focus");
    v.focus = e;
    if (!e) return;
    e.classList.add("nav-focus");
    const hint = v.el.querySelector(".ps-hint");
    if (hint && e.dataset.name) hint.textContent = e.dataset.name;
    e.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  /** where an element's middle is on the screen (before the 3D pinning: layout pixels) */
  private centre(e: HTMLElement): { x: number; y: number } {
    let x = e.offsetWidth / 2, y = e.offsetHeight / 2;
    let n: HTMLElement | null = e;
    while (n && n !== this.el) { x += n.offsetLeft - (n.parentElement?.scrollLeft ?? 0); y += n.offsetTop - (n.parentElement?.scrollTop ?? 0); n = n.offsetParent as HTMLElement | null; }
    return { x, y };
  }

  private move(dx: number, dy: number): void {
    const cur = this.focused();
    if (!cur) return;
    const c = this.centre(cur);
    let best: HTMLElement | null = null, bestScore = Infinity;
    for (const e of this.focusables()) {
      if (e === cur) continue;
      const p = this.centre(e);
      const vx = p.x - c.x, vy = p.y - c.y;
      const along = dx ? vx * dx : vy * dy;
      if (along <= 4) continue;
      const across = dx ? Math.abs(vy) : Math.abs(vx);
      const score = along + across * 2.2;
      if (score < bestScore) { bestScore = score; best = e; }
    }
    if (best) this.setFocus(best);
  }

  // ---- screens -----------------------------------------------------------------------------

  private push(v: View, how: "zoom" | "slide"): void {
    const below = this.top;
    this.views.push(v);
    this.layers.append(v.el);
    if (how === "zoom" && v.origin) v.el.style.transformOrigin = `${v.origin.x}px ${v.origin.y}px`;
    v.el.classList.add(how === "zoom" ? "enter-zoom" : "enter-slide");
    below?.el.classList.add(how === "zoom" ? "behind-zoom" : "behind-slide");
    // next frame: animate in
    requestAnimationFrame(() => requestAnimationFrame(() => v.el.classList.remove("enter-zoom", "enter-slide")));
    setTimeout(() => { if (this.views.includes(v)) below?.el.classList.add("under"); }, 420);
    this.syncStatus();
  }

  private pop(): void {
    if (this.views.length <= 1) { this.onClose?.(); return; }
    const v = this.views.pop()!;
    const below = this.top;
    below.el.classList.remove("under", "behind-zoom", "behind-slide");
    const zoom = v.app !== below.app;
    v.el.classList.add(zoom ? "enter-zoom" : "enter-slide");
    if (v.app === "camera" && below.app !== "camera") { this.camera.active = false; this.el.classList.remove("see-through"); }
    setTimeout(() => v.el.remove(), 380);
    this.syncStatus();
  }

  private syncStatus(): void {
    this.el.classList.toggle("light", this.top.light);
  }

  private view(app: View["app"], cls: string, light: boolean, ...kids: Kids): View {
    return { el: h("section", { class: `ps-view ${cls}` }, ...kids), app, light, focus: null };
  }

  // ---- home -----------------------------------------------------------------------------

  private buildHome(): void {
    const names = { camera: "Camera", bank: "Bank" };
    const hint = h("div", { class: "ps-hint" }, names.camera);
    const app = (id: "camera" | "bank") => {
      const b = btn("ps-app", names[id], () => this.open(id, b), h("span", { class: `ps-icon ic-${id}${id === "bank" ? " badged" : ""}`, html: ICON[id] }));
      // the name of the app under the highlight (or the mouse) shows in a little label
      b.addEventListener("pointerenter", () => { hint.textContent = names[id]; });
      b.addEventListener("focusin", () => { hint.textContent = names[id]; });
      b.dataset.name = names[id];
      if (id === "camera") b.setAttribute("data-autofocus", "");
      return b;
    };
    this.home = this.view(null, "home", false,
      h("div", { class: "ps-wall", html: ICON.tree }),
      h("div", { class: "ps-note" },
        h("span", { class: "ps-note-dot", html: ICON.bank }),
        h("span", { class: "ps-note-title" }, "Bank"),
        h("span", { class: "ps-note-sub" }, "2 Notifications")),
      h("div", { class: "ps-grid" }, app("camera"), app("bank")),
      hint,
    );
    this.views.push(this.home);
    this.layers.append(this.home.el);
  }

  private open(id: "camera" | "bank", from: HTMLElement): void {
    const origin = this.centre(from);
    const v = id === "camera" ? this.cameraView() : this.bankHome();
    v.origin = origin;
    this.push(v, "zoom");
  }

  // ---- camera ----------------------------------------------------------------------------

  private cameraView(): View {
    this.camera.active = true;
    this.camera.zoom = 1;
    // (the buttons below start on the main camera)
    this.camera.selfie = false;
    this.el.classList.add("see-through");
    const thumb = btn("cam-thumb", "Photos", () => { if (this.photos.length) this.push(this.gallery(), "slide"); });
    const showThumb = () => {
      thumb.style.backgroundImage = this.photos[0] ? `url(${this.photos[0]})` : "";
      thumb.classList.toggle("empty", !this.photos.length);
    };
    showThumb();
    const flashEl = h("div", { class: "cam-flash" });
    const count = h("div", { class: "cam-count" });
    const shutter = btn("cam-shutter", "Take photo", () => {
      const url = this.onShutter?.();
      flashEl.classList.remove("go");
      void flashEl.offsetWidth;
      flashEl.classList.add("go");
      if (!url) return;
      this.photos.unshift(url);
      if (this.photos.length > 24) this.photos.pop();
      showThumb();
      thumb.classList.remove("pop");
      void thumb.offsetWidth;
      thumb.classList.add("pop");
      count.textContent = `${this.photos.length} photo${this.photos.length === 1 ? "" : "s"}`;
    });
    shutter.setAttribute("data-autofocus", "");
    const zooms = [0.5, 1, 2, 5].map(z => {
      const b = btn(`cam-z${z === 1 ? " on" : ""}`, `${z} times zoom`, () => {
        this.camera.zoom = z;
        zooms.forEach(x => x.classList.toggle("on", x === b));
      }, z < 1 ? ".5" : `${z}×`);
      return b;
    });
    const flip = btn("cam-flip", "Switch camera", () => {
      this.camera.selfie = !this.camera.selfie;
      flip.classList.toggle("on", this.camera.selfie);
      zooms.forEach(x => { x.hidden = this.camera.selfie && x !== zooms[1]; });
      if (this.camera.selfie) zooms[1]!.click();
    });
    flip.innerHTML = ICON.flip;
    return this.view("camera", "camera", false,
      h("div", { class: "cam-top" }, h("span", { class: "cam-flashicon", html: ICON.flash }), h("span", { class: "cam-mode" }, "PHOTO"), count),
      h("div", { class: "cam-finder" }, h("div", { class: "cam-grid" })),
      h("div", { class: "cam-zooms" }, ...zooms),
      h("div", { class: "cam-bottom" }, thumb, shutter, flip),
      flashEl,
    );
  }

  private gallery(): View {
    const v = this.view("camera", "gallery", true,
      h("header", { class: "app-head" }, btn("app-back", "Back", () => this.pop(), h("span", { html: ICON.back }), "Camera"), h("h1", {}, "Photos")),
      h("div", { class: "gal-grid" }, ...this.photos.map((url, i) => {
        const b = btn("gal-item", `Photo ${i + 1}`, () => this.push(this.photoView(url), "slide"));
        b.style.backgroundImage = `url(${url})`;
        return b;
      })),
    );
    return v;
  }

  private photoView(url: string): View {
    return this.view("camera", "photo", false,
      h("img", { class: "photo-full", src: url, alt: "Photo" }),
      h("header", { class: "app-head dark" }, btn("app-back", "Back", () => this.pop(), h("span", { html: ICON.back }), "Photos")),
    );
  }

  // ---- bank ------------------------------------------------------------------------------

  private kwd(fils: number, cls = "amt"): HTMLElement {
    return h("span", { class: cls }, h("small", {}, "KWD "), formatKwd(fils));
  }

  private bankHome(): View {
    const s = this.bank.state;
    const hour = this.hour();
    const hello = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
    const card = (id: AccountId) => h("div", { class: `bank-card ${id}` }, h("div", { class: "bank-card-name" }, ACCOUNT_NAMES[id]), this.kwd(s.balances[id], "bank-card-amt"));
    const day = (t: number) => {
      const d = new Date(t), now = new Date();
      if (d.toDateString() === now.toDateString()) return "Today";
      if (new Date(now.getTime() - 86400000).toDateString() === d.toDateString()) return "Yesterday";
      return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    };
    const list = h("ul", { class: "bank-list" }, ...s.txns.slice(0, 12).map(t => h("li", {},
      h("span", { class: `bank-dot ${t.kind}` }, t.kind === "in" ? "+" : t.kind === "transfer" ? "⇄" : "−"),
      h("span", { class: "bank-what" }, t.label, h("small", {}, `${day(t.at)} · ${ACCOUNT_NAMES[t.account].split(" ")[0]}`)),
      h("span", { class: `bank-amt ${t.fils > 0 ? "in" : ""}` }, `${t.fils > 0 ? "+" : ""}${formatKwd(t.fils)}`),
    )));
    const send = btn("bank-action", "Send money", () => this.push(this.bankContacts(), "slide"), h("span", { class: "bank-action-icon", html: ICON.send }), "Send");
    send.setAttribute("data-autofocus", "");
    const v = this.view("bank", "bank", true,
      h("header", { class: "bank-head" }, h("div", {}, h("div", { class: "bank-hello" }, hello), h("div", { class: "bank-total-label" }, "Total balance")), h("div", { class: "bank-avatar" }, "You")),
      this.kwd(this.bank.total, "bank-total"),
      h("div", { class: "bank-cards" }, card("current"), card("savings")),
      h("div", { class: "bank-actions" }, send,
        btn("bank-action", "Move between my accounts", () => this.push(this.bankTransfer(), "slide"), h("span", { class: "bank-action-icon", html: ICON.swap }), "Transfer")),
      h("h2", { class: "bank-sub" }, "Recent activity"),
      list,
    );
    return v;
  }

  /** after a payment: back to the bank's front page, with the new balances */
  private bankRefresh(): void {
    while (this.views.length > 1 && this.top.app === "bank") this.views.pop()!.el.remove();
    const v = this.bankHome();
    this.views.push(v);
    this.layers.append(v.el);
    this.home.el.classList.add("under", "behind-zoom");
    this.syncStatus();
  }

  private bankContacts(): View {
    return this.view("bank", "bank sub", true,
      h("header", { class: "app-head" }, btn("app-back", "Back", () => this.pop(), h("span", { html: ICON.back }), "Bank"), h("h1", {}, "Send to")),
      h("ul", { class: "contacts" }, ...CONTACTS.map((name, i) => h("li", {}, btn("contact", name, () => this.push(this.amount(`Send to ${name.split(" ")[0]}`, "current", fils => this.bank.send(name, fils), `Sent to ${name}`), "slide"),
        h("span", { class: `contact-av c${i % 6}` }, name.split(" ").map(p => p[0]).slice(0, 2).join("")),
        h("span", {}, name, h("small", {}, `+965 ${5 + (i % 4)}${String(1234567 + i * 7331).slice(0, 3)} ${String(4021 + i * 977).slice(0, 4)}`)))))),
    );
  }

  private bankTransfer(): View {
    let from: AccountId = "current";
    const label = h("span", {});
    const show = () => { label.textContent = `${ACCOUNT_NAMES[from].split(" ")[0]} → ${ACCOUNT_NAMES[from === "current" ? "savings" : "current"].split(" ")[0]}`; };
    show();
    const swap = btn("bank-swap", "Swap direction", () => { from = from === "current" ? "savings" : "current"; show(); avail.replaceChildren("Available ", this.kwd(this.bank.state.balances[from])); }, h("span", { html: ICON.swap }), label);
    const avail = h("div", { class: "avail" }, "Available ", this.kwd(this.bank.state.balances[from]));
    return this.view("bank", "bank sub", true,
      h("header", { class: "app-head" }, btn("app-back", "Back", () => this.pop(), h("span", { html: ICON.back }), "Bank"), h("h1", {}, "Transfer")),
      h("p", { class: "bank-note" }, "Move money between your own accounts."),
      swap, avail,
      btn("bank-go", "Choose amount", () => this.push(this.amount("Transfer", from, fils => this.bank.transfer(from, fils), "Transferred"), "slide"), "Choose amount"),
    );
  }

  /** Type an amount on a keypad, check it, and do it (`act` returns an error, or null when done). */
  private amount(title: string, from: AccountId, act: (fils: number) => string | null, doneText: string): View {
    let text = "";
    const shown = h("div", { class: "amt-big" });
    const err = h("div", { class: "amt-err", role: "alert" });
    const show = () => {
      const [w = "0", f] = text.split(".");
      shown.replaceChildren(h("small", {}, "KWD "), `${Number(w || 0).toLocaleString("en-US")}${f !== undefined ? `.${f}` : ""}`, h("span", { class: "amt-ghost" }, f === undefined ? ".000" : "0".repeat(3 - f.length)));
      err.textContent = "";
    };
    show();
    const key = (k: string) => {
      const next = k === "⌫" ? text.slice(0, -1)
        : k === "." ? (text.includes(".") ? text : `${text || "0"}.`)
        : text === "0" ? k : text + k;
      // only what's still an amount (up to 7 digits, 3 decimals)
      if (next === "" || parseKwd(next) !== null) text = next;
      show();
    };
    const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"].map(k => btn("key", k === "⌫" ? "Delete" : k, () => key(k), k));
    keys[0]!.setAttribute("data-autofocus", "");
    const go = btn("bank-go", title.startsWith("Send") ? "Send" : "Transfer", () => {
      const fils = parseKwd(text.endsWith(".") ? text.slice(0, -1) : text) ?? 0;
      const e = act(fils);
      if (e) { err.textContent = e; shown.classList.remove("shake"); void shown.offsetWidth; shown.classList.add("shake"); return; }
      this.push(this.done(doneText, fils), "slide");
    }, title.startsWith("Send") ? "Send" : "Transfer");
    return this.view("bank", "bank sub amount", true,
      h("header", { class: "app-head" }, btn("app-back", "Back", () => this.pop(), h("span", { html: ICON.back }), "Back"), h("h1", {}, title)),
      h("div", { class: "avail" }, "From ", h("b", {}, ACCOUNT_NAMES[from]), " · ", this.kwd(this.bank.state.balances[from])),
      shown, err,
      h("div", { class: "keypad" }, ...keys),
      go,
    );
  }

  private done(what: string, fils: number): View {
    const finish = () => this.bankRefresh();
    const ok = btn("bank-go", "Done", finish, "Done");
    ok.setAttribute("data-autofocus", "");
    const v = this.view("bank", "bank sub done", true,
      h("div", { class: "done-tick", html: ICON.check }),
      h("div", { class: "done-amt" }, this.kwd(fils)),
      h("div", { class: "done-what" }, what),
      h("div", { class: "done-when" }, new Date().toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })),
      ok,
    );
    v.back = finish;
    return v;
  }
}

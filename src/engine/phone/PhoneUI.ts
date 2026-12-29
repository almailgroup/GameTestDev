import "./phone.css";
import * as THREE from "three";
import type { Brush, Ink } from "./screen/brush";
import { between, fade, Pic } from "./screen/brush";
import { FEEL, Pace, Scroller, Spring } from "./screen/motion";
import { Painter } from "./screen/Painter";
import type { AppCard } from "./kit/app";
import { artMark, ART, artInk, type IconName } from "./kit/icons";
import { MapView } from "./kit/map";
import { Node, Scroll } from "./kit/node";
import { setTheme, theme, tint } from "./kit/theme";
import { View } from "./kit/view";
import { art, setTypist, Slider, words, type Typing } from "./kit/widgets";
import { both, breakLines, clock, forgetLines, rtl, say, setTongue, speaking, tryFonts, type Tongue, type Words } from "./kit/words";
import { APPS, type Entry } from "./apps/index";
import { homeView, ICON, lockView, shadeView, searchView, folderView, keyboardView, type Note, type Parts } from "./os/screens";
import { arrange, type HomeItem } from "./os/arrange";
import { hintsFor, drawHints, type PadKind, type Where } from "./os/hints";
import { Running } from "./os/running";
import { Photo } from "./photos";
import { Bank } from "./bank";
import { Settings } from "./os/settings";
import { H, W, type Shell } from "./os/shell";
import { aboutHow, skyIcon, skyName } from "./os/sky";
import { moodAt, smallWallpaper, Wallpaper, WALLPAPERS } from "./os/wallpaper";
import { loadFonts } from "./os/fonts";

export const SCREEN = { w: W, h: H };

/** what a controller (or the keys) says this frame */
export interface PadNews { dx: number; dy: number; press: boolean; pressUp: boolean; /** X, or a PlayStation's square: the page's second thing to do */ extra: boolean; /** the right stick pressed: back to you on a map */ me?: boolean; back: boolean; home: boolean; tab: number; recents: boolean; quick: boolean; scroll: number; pan: number; zoom: number; kind: PadKind | null }

/** a finger (or the mouse) on the screen, from its coming down to its lifting */
interface Finger {
  id: number;
  x0: number; y0: number; x: number; y: number; t0: number;
  view: View | null; node: Node | null; scrolls: Node[];
  /** what it's turned out to be doing */
  doing: "press" | "scroll" | "slide" | "map" | "home" | "shade" | "lock" | "back" | "sheet" | "cards" | "nothing";
  roll: Scroller | null; side: boolean;
  /** (it stopped something that was moving: lifting it presses nothing) */
  caught: boolean;
  px: Pace; py: Pace;
  held: number;
}
const SLOP = 7;
/** a card's size in the row of running apps, and from one to the next */
const CARD = 0.68, STEP = W * CARD + 16, CARD_Y = 92;

/**
 * The phone's system: the lock and home screens, the apps' windows, quick settings, search, what's
 * been told, the keyboard; and everything about using them with a finger, the mouse, the keys and a
 * controller. What's seen is drawn by `Painter` into `target`, only when something on it has changed.
 *
 * All of it moves on `step`'s seconds, so it's as smooth as the game is, and the same at any rate.
 */
export class PhoneUI implements Shell {
  readonly settings = new Settings();
  /** the hour the phone's clock shows, 0 … 24: the game's own */
  hour: () => number = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
  /** the camera app: open (the viewfinder's drawn), which lens, and the zoom */
  camera = { active: false, selfie: false, zoom: 1 };
  /** the viewfinder's picture, while the camera's on */
  readonly finder = new Pic();
  /** take a photo now: the viewfinder's picture, as soon as it's back from the graphics card (null if it can't) */
  onShutter: (() => Promise<HTMLCanvasElement | null>) | null = null;
  /** the photos taken, the newest first */
  readonly photos: Photo[] = [];
  readonly bank = new Bank();
  /** asked to put the phone away */
  onClose: (() => void) | null = null;
  /** a small buzz under the thumb, ms */
  onBuzz: ((ms: number) => void) | null = null;
  /** the last place touched, 0 … 1 across the screen and down it, whether it's still pressed, and how many quick taps there have been (a controller's button for something on the screen): for the thumb to go there */
  readonly lastTouch = { x: 0.5, y: 0.5, pressed: false, taps: 0 };
  /** bars of signal, 0 … 4, and the battery, 0 … 1 */
  signal = 4;
  battery = 0.82;

  /** what everything's drawn into; null till there's a renderer */
  target: THREE.WebGLRenderTarget | null = null;
  painter: Painter | null = null;
  /** frames drawn so far (for the tests: none when it's still) */
  drawn = 0;

  private readonly wall = new Wallpaper(H * 2.2);
  private readonly running = new Map<string, Running>();
  private now_: Running | null = null;
  private readonly things = new Map<string, unknown>();
  private readonly notes: Note[] = [];
  private readonly counts = new Map<string, number>();
  private readonly entries: Entry[];
  private items: HomeItem[][] = [];
  private dock: AppCard[] = [];

  private readonly home: View;
  private readonly lock: View;
  private readonly shade: View;
  private over: { view: View; up: Spring; from: [number, number]; kind: "folder" | "search" } | null = null;
  private overGone: { view: View; up: Spring; from: [number, number]; kind: "folder" | "search" } | null = null;
  private readonly keys: View;
  private readonly keysUp = new Spring(0, FEEL.slide, 0.001);
  private typing: Typing | null = null;
  keyboard = { ar: false, shift: false, numbers: false };
  private input: HTMLInputElement | null = null;

  /** 1 locked … 0 open; 0 … 1 quick settings down; 0 … 1 the running apps' cards */
  private readonly locked = new Spring(1, FEEL.open, 0.001);
  private readonly shaded = new Spring(0, FEEL.slide, 0.001);
  private readonly cards = new Spring(0, FEEL.slide, 0.001);
  private readonly row = new Scroller();
  private order: Running[] = [];
  private pick = 0;
  /** the home screen coming alive as it's unlocked */
  private readonly rise = new Spring(1, { time: 0.55, damp: 0.9 }, 0.001);
  /** a banner: what's just been told */
  private banner: Note | null = null;
  private readonly bannerUp = new Spring(0, FEEL.lively, 0.002);
  private bannerLeft = 0;
  private bannerBox = { y: 0, h: 0 };

  private dirty = true;
  private fingers: Finger[] = [];
  private pinch = 0;
  private minute = -1; private wasSky = ""; private wasWarm = 0;
  /** the controller or the keys are in use: the highlight shows (and with a controller, what its buttons do) */
  private pad: PadKind | "keys" | null = null;
  private pressed: { node: Node; view: View } | null = null;
  private lastHour = 12;
  private putAt = -1e9;
  private clockNow = 0;
  private readonly aloud = typeof document === "undefined" ? null : document.createElement("div");

  constructor(entries: readonly Entry[] = APPS) {
    this.entries = [...entries];
    setTongue(this.settings.get("tongue"));
    const wake = () => this.stir(), parts = this.parts();
    this.home = new View(() => homeView(parts), W, H, wake);
    this.lock = new View(() => lockView(parts), W, H, wake);
    this.shade = new View(() => shadeView(parts), W, H, wake);
    this.keys = new View(() => keyboardView(parts), W, 0, wake);
    // (the home and lock screens are on a picture: always white on it)
    this.home.dress = this.lock.dress = () => setTheme(true, "#ffffff");
    this.shade.dress = this.keys.dress = () => setTheme(this.dark, "#0f6fde");
    this.settings.onChange = k => {
      if (k === "tongue") { setTongue(this.settings.get("tongue")); this.keyboard.ar = this.settings.get("tongue") === "ar"; }
      this.renew();
    };
    this.keyboard.ar = speaking() === "ar";
    setTypist(t => this.type(t));
    this.give("bank", this.bank);
    this.give("settings", this.settings);
    this.give("camera", {
      state: this.camera, finder: this.finder, photos: this.photos, seen: () => this.landmark(),
      take: (then: () => void) => void this.onShutter?.().then(c => {
        if (!c) return;
        const p = new Photo(c);
        this.photos.unshift(p);
        this.onPhoto?.(p);
        if (this.photos.length > 24) this.photos.pop()!.dispose();
        then();
      }),
    });
    this.give("phone", { hour: () => this.hour(), around: () => this.around, wallpapers: WALLPAPERS, small: (i: number) => this.smallWall(i) });
    this.file();
    if (this.aloud) { this.aloud.setAttribute("aria-live", "polite"); this.aloud.className = "phone-aloud"; }
    void loadFonts().then(() => { forgetLines(); tryFonts(); this.renew(); });
  }

  /** what the sky's doing, as the game calls it */
  sky: () => string = () => "clear";
  /** how warm it is, and what day: the game's own forecast and calendar, once it has them */
  degrees: (() => number) | null = null;
  day: () => Date = () => new Date();
  /** the landmark the camera's lens is on, if the game knows one there */
  landmark: () => Words | null = () => null;
  /** a photo's just been taken */
  onPhoto: ((p: Photo) => void) | null = null;
  /** the weather, for the home and lock screens */
  weather(): { c: number; icon: IconName; words: Words } {
    const h = this.hour(), sky = this.sky();
    return { c: this.degrees?.() ?? aboutHow(h, sky, this.day().getMonth()), icon: skyIcon(sky, h), words: skyName(sky, h) };
  }
  /** how light it is about the phone, 0 … 1: what the screen's brightness follows if it isn't set */
  around = 0.7;
  /** a finger was the last to touch it (not the mouse or a controller): the lock screen says "swipe" */
  byTouch = false;
  /** the dots of the home screen's pages */
  dots(n: number): Node {
    return art({ w: n * 14, h: 10 }, (b, w) => { const at = (this.pages()?.x ?? 0) / W; for (let i = 0; i < n; i++) { const k = Math.max(0, 1 - Math.abs(at - i)), x = rtl() ? w - 11 - i * 14 : i * 14 + 3; b.box(x, 1, 8, 8, 4, fade(0xffffffff, 0.42 + 0.58 * k)); } });
  }
  /** a bar on quick settings was moved */
  shadeAgain(): void { this.shade.refresh(); }
  /** the keyboard for the search */
  askSearch(): void { const v = this.over?.view; if (v) this.type({ get: () => this.asked, set: s => { this.asked = s; v.refresh(); }, name: both("Search", "بحث") }); }

  /** what the system's own screens are made with (os/screens.ts) */
  private parts(): Parts {
    const ui = this;
    return {
      ui, get items() { return ui.items; }, get dock() { return ui.dock; }, get notes() { return ui.notes; }, counts: this.counts,
      card: id => this.entries.find(e => e.card.id === id)?.card, all: () => this.entries.map(e => e.card),
      openFrom: (id, node) => this.launch(id, node), folder: (it, node) => this.unfold(it, node), search: node => this.lookUp(node),
      told: n => this.answer(n), forget: () => { this.notes.length = 0; this.shade.refresh(); this.lock.refresh(); }, unlock: () => this.unlock(), key: k => this.keyed(k),
      typed: () => this.typing?.get() ?? "",
    };
  }

  private readonly smallWalls: Pic[] = [];
  /** Something the game gives the apps, by name (`app.use(name)`). */
  give(name: string, it: unknown): void { this.things.set(name, it); }
  given(name: string): unknown { return this.things.get(name); }
  /** Another app, put in while the game runs (the tests' own; the real ones are found by `apps/index.ts`). */
  install(e: Entry): void { if (!this.entries.some(x => x.card.id === e.card.id)) { this.entries.push(e); this.file(); } }
  private file(): void { const a = arrange(this.entries.map(e => e.card)); this.items = a.pages; this.dock = a.dock; this.home?.refresh(); }

  // ---- how it looks -------------------------------------------------------------------------------
  get dark(): boolean { const l = this.settings.get("look"), h = this.hour(); return l === "dark" || (l === "auto" && (h >= 18 || h < 6)); }
  /** Everything built again: another language, other colours, another size of lettering. */
  renew(): void {
    for (const v of [this.home, this.lock, this.shade, this.keys]) v.refresh();
    this.over?.view.refresh();
    for (const r of this.running.values()) { for (const p of r.pages) p.refresh(); r.sheet_?.refresh(); r.old = true; r.stir(); }
    this.stir();
  }
  stir(): void { this.dirty = true; }
  settled(): void { this.stir(); }
  /** which way the words run now */
  get tongue(): Tongue { return speaking(); }

  /** Its picture `high` pixels high: lettering is drawn again at that size. */
  size(renderer: THREE.WebGLRenderer, high: number): void {
    const h = Math.round(high), w = Math.round((high * W) / H);
    this.painter ??= new Painter(renderer);
    if (this.target && this.target.height === h) return;
    if (!this.target) this.target = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) });
    else this.target.setSize(w, h);
    this.stir();
  }
  /** Shaders, stencils' pages, the wallpaper: made as the game loads. */
  warm(renderer: THREE.WebGLRenderer, high = 960): void {
    this.size(renderer, high);
    renderer.initRenderTarget(this.target!);
    this.painter!.compile();
    this.wall.want(this.settings.get("wallpaper"), moodAt(this.hour()));
    while (!this.wall.paint());
    // (the little ones too, for Settings: they'd hold up a frame as it opens)
    WALLPAPERS.forEach((_, i) => renderer.initTexture(this.smallWall(i).texture!));
    this.draw(this.target!, this.painter!);
  }
  private smallWall(i: number): Pic { return (this.smallWalls[i] ??= smallWallpaper(i)); }
  /** The graphics card lost everything it had. */
  lost(): void { this.painter?.lost(); this.wall.lost(); for (const r of this.running.values()) r.forget(); this.stir(); }

  // ---- woken, and put away ---------------------------------------------------------------------------
  /** The screen's coming on. Back within half a minute it's as it was left; else it's locked. */
  wake(): void {
    if (this.clockNow - this.putAt > 30) {
      this.shaded.set(0); this.cards.set(0); this.over = this.overGone = null;
      if (this.now_) this.toHome(true);
      this.locked.set(1);
      this.lock.focus = null;
      this.lock.refresh();
      this.rise.set(1);
    }
    this.minute = -1;
    this.stir();
  }
  /** It's gone back in the pocket: nothing of it runs, and what can be made again is let go of. */
  sleep(): void {
    this.putAt = this.clockNow;
    this.fingers.length = 0; this.pressed = null; this.lastTouch.pressed = false;
    this.endTyping();
    if (this.camera.active) this.toHome(true);
    for (const r of this.running.values()) r.forget();
    this.stir();
  }
  get isLocked(): boolean { return this.locked.to === 1; }
  unlock(): void {
    if (this.locked.to === 0) return;
    this.locked.feel(FEEL.open).to = 0;
    if (!this.now_) this.rise.x = 0;
    this.rise.to = 1;
    this.home.focused();
    this.buzz(6);
    this.stir();
  }
  private buzz(ms: number): void { if (this.settings.buzz) this.onBuzz?.(ms); }

  // ---- apps -------------------------------------------------------------------------------------------
  /** Open an app (from its icon, if it's there to be seen). */
  open(id: string, given?: unknown): void { this.launch(id, null, given); }
  /** the app in front, or null: the home screen */
  get front(): string | null { return this.now_?.card.id ?? null; }
  /** what has the controls now (for the tests), and how far down the screen its top is */
  /** what the page in front is of (a chat) */
  get about(): string | undefined { return this.now_?.top?.def.about; }
  get page(): View | null { return this.active(); }
  drop_(): number { const v = this.active(); return v ? this.lift(v) : 0; }

  private launch(id: string, from: Node | null, given?: unknown): void {
    const e = this.entries.find(x => x.card.id === id);
    if (!e) return;
    this.buzz(6);
    this.closeOver();
    this.shaded.to = 0;
    this.endTyping();
    let r = this.running.get(id);
    const place = from ? this.iconBox(from) : this.boxOf(id);
    if (!r) {
      this.loads.set(id, this.loads.get(id) ?? e.load());
      const got = this.codes.get(id);
      this.running.set(id, (r = new Running(this, e.card, got ?? this.loads.get(id)!)));
      r.given = given;
    } else if (given !== undefined) r.again(given);
    else if (r !== this.now_) r.top?.def.shown?.(r.top);
    if (this.now_ && this.now_ !== r) this.shut(this.now_, 0);
    r.frame(place[0], place[1], place[2], place[2], !(r === this.now_ || (!r.w.still && r.w.x < W)));
    if (r !== this.now_) r.badge_.set(1);
    this.toFull(r);
    if (this.cards.to) { this.cards.to = 0; }
    this.now_ = r;
    r.seen = ++this.count;
    this.trim();
    this.counts.delete(id);
    if (this.banner?.app === id) this.bannerUp.to = 0;
    // (what it had told is seen now)
    if (this.notes.some(n => n.app === id)) { for (let i = this.notes.length - 1; i >= 0; i--) if (this.notes[i]!.app === id) this.notes.splice(i, 1); this.lock.refresh(); this.shade.refresh(); }
    this.home.refresh();
    this.stir();
  }
  private count = 0;
  private readonly loads = new Map<string, Promise<import("./kit/app").AppCode>>();
  private readonly codes = new Map<string, import("./kit/app").AppCode>();
  /** An app's code fetched before it's opened (its icon's pressed, or highlighted). */
  private fetch(id: string): void {
    if (this.loads.has(id)) return;
    const e = this.entries.find(x => x.card.id === id);
    if (!e) return;
    const p = e.load();
    this.loads.set(id, p);
    p.then(c => this.codes.set(id, c), () => this.loads.delete(id));
  }
  /** All of them fetched, one after another (once the phone's been out a moment). */
  async fetchAll(): Promise<void> { for (const e of this.entries) { this.fetch(e.card.id); try { await this.loads.get(e.card.id); } catch { /* it's asked for again when it's opened */ } } }
  private toFull(r: Running): void { r.frame(0, 0, W, H); r.badge_.to = 0; }
  /** its window goes: to its icon (0), or off to a side */
  private shut(r: Running, side: number): void {
    if (side) { r.frame(side * (W + 20), 0, W, H); return; }
    const b = this.boxOf(r.card.id);
    r.frame(b[0], b[1], b[2], b[2]);
    r.badge_.to = 1;
  }
  goHome(): void { this.toHome(false); }
  away(): void { this.onClose?.(); }
  private toHome(now: boolean): void {
    this.endTyping();
    this.closeOver();
    const r = this.now_;
    if (this.cards.to) { this.leaveCards(null); if (!r) return; }
    if (!r) { this.homePage(0); return; }
    this.now_ = null;
    r.front && (this.fingers.length = 0);
    r.top?.def.hidden?.(r.top);
    this.shut(r, 0);
    if (now) { for (const s of [r.x, r.y, r.w, r.h, r.badge_]) s.set(s.to); }
    if (this.rise.x < 1) this.rise.set(1);
    this.stir();
  }
  failed(r: Running): void {
    this.running.delete(r.card.id);
    if (this.now_ === r) { this.now_ = null; this.tell({ app: r.card.id, title: r.card.name, text: both("Couldn't open. Try again.", "تعذّر الفتح. حاول مرة أخرى."), at: this.hour() }); }
    this.stir();
  }
  /** no more than so many running: the ones not used for longest are ended */
  private trim(): void {
    const all = [...this.running.values()].sort((a, b) => b.seen - a.seen);
    for (const r of all.slice(6)) { r.quit(); this.running.delete(r.card.id); }
  }
  private homePage(i: number): void { const s = this.pages(); if (s) s.glide(i * W); this.stir(); }
  /** the home screen's pages */
  private pages(): Scroller | null { let f: Scroller | null = null; this.home.tree().walk(n => { if (n instanceof Scroll && n.key === "pages") { f = n.kept?.scroll ?? null; return true; } return false; }); return f; }

  private readonly box = new Float64Array(4);
  /** where an app's icon is on the home screen, and how wide: where its window goes back to */
  private boxOf(id: string): [number, number, number] {
    let f: Node | null = null;
    this.home.tree().walk(n => (n.key === `icon-${id}` ? ((f = n), true) : false));
    if (!f) this.home.tree().walk(n => (n.look.key?.startsWith("folder-") && this.items.flat().some(i => i.folder && i.apps?.some(a => a.id === id) && n.key === `folder-${i.folder}`) ? ((f = n), true) : false));
    return f ? this.iconBox(f) : [W / 2 - 30, H - 120, 60];
  }
  private iconBox(n: Node): [number, number, number] {
    n.place(this.box);
    // (the icon itself is the top of what's pressed, in its middle)
    const s = Math.min(this.box[2]!, ICON), x = this.box[0]! + (this.box[2]! - s) / 2;
    return x < -20 || x > W ? [W / 2 - 30, H - 120, 60] : [x, this.box[1]!, s];
  }

  // ---- folders, search, quick settings, cards -----------------------------------------------------------
  private lay(kind: "folder" | "search", view: View, from: Node | null): void {
    const b = from ? this.iconBox(from) : [W / 2, H / 2, 0] as const;
    this.over = { view, up: new Spring(0, FEEL.slide, 0.001), from: [b[0] + b[2] / 2, b[1] + b[2] / 2], kind };
    this.over.up.to = 1;
    this.overGone = null;
    this.stir();
  }
  private unfold(it: HomeItem, from: Node): void {
    const parts = this.parts(), v = new View(() => folderView(parts, it), W, H, () => this.stir());
    v.dress = this.home.dress;
    this.lay("folder", v, from);
  }
  /** what's being looked for */
  asked = "";
  private lookUp(from: Node | null): void {
    this.asked = "";
    const parts = this.parts(), v: View = new View(() => searchView(parts, () => v.refresh()), W, H, () => this.stir());
    v.dress = this.home.dress;
    this.lay("search", v, from);
    // (with a controller the list's enough: no keyboard till the line's pressed)
    if (!this.pad) this.askSearch();
  }
  private closeOver(): void { if (!this.over) return; this.endTyping(); this.overGone = this.over; this.over.up.to = 0; this.over = null; this.stir(); }

  private openCards(): void {
    this.order = [...this.running.values()].sort((a, b) => b.seen - a.seen);
    if (!this.order.length) return;
    this.endTyping();
    this.closeOver();
    this.now_?.top?.def.hidden?.(this.now_.top);
    this.pick = this.now_ ? this.order.indexOf(this.now_) : 0;
    this.row.jump(0);
    this.row.page = STEP;
    this.row.ends(0, (this.order.length - 1) * STEP, W);
    this.row.jump(this.pick * STEP);
    this.order.forEach((r, i) => {
      if (r !== this.now_) { r.frame(this.cardX(i) + (i > this.pick ? W : -W) * 0.6, CARD_Y, W * CARD, H * CARD, true); r.badge_.set(0); r.old = true; }
      r.frame(this.cardX(i), CARD_Y, W * CARD, H * CARD);
      r.badge_.to = 0;
    });
    this.cards.to = 1;
    this.now_ = null;
    this.stir();
  }
  /** where the nth card stands (from the right in Arabic) */
  private cardX(i: number): number { return (W - W * CARD) / 2 + (i * STEP - this.row.x) * (rtl() ? -1 : 1); }
  private leaveCards(to: Running | null): void {
    this.cards.to = 0;
    for (const r of this.order) if (r !== to) { if (to) { r.frame(r.x.x + (this.order.indexOf(r) < this.order.indexOf(to) ? -W : W) * (rtl() ? -1 : 1), CARD_Y, W * CARD, H * CARD); } else this.shut(r, 0); }
    if (to) { this.now_ = to; to.seen = ++this.count; this.toFull(to); to.top?.def.shown?.(to.top); }
    this.stir();
  }
  private endCard(i: number): void {
    const r = this.order[i];
    if (!r) return;
    r.frame(r.x.x, -H * CARD - 40, W * CARD, H * CARD);
    this.ending = r;
    this.order.splice(i, 1);
    if (!this.order.length) { this.cards.to = 0; return; }
    this.pick = Math.min(this.pick, this.order.length - 1);
    this.row.ends(0, (this.order.length - 1) * STEP, W);
    this.row.glide(this.pick * STEP);
    this.stir();
  }
  private ending: Running | null = null;

  // ---- what's told -------------------------------------------------------------------------------------
  notify(app: string, n: { title: Words; text?: Words; on?: () => void }): void { this.tell({ app, at: this.hour(), ...n }); }
  private tell(n: Note): void {
    this.notes.unshift(n);
    if (this.notes.length > 20) this.notes.pop();
    if (this.front !== n.app) this.counts.set(n.app, (this.counts.get(n.app) ?? 0) + 1);
    this.home.refresh(); this.lock.refresh(); this.shade.refresh();
    if (!this.isLocked && this.shaded.to === 0 && this.settings.get("banners")) { this.banner = n; this.bannerLeft = 4; this.bannerUp.to = 1; }
    this.buzz(30);
    this.stir();
  }
  /** the count on an app's icon */
  count_(app: string): number { return this.counts.get(app) ?? 0; }
  badge(app: string, n: number): void { if (n > 0) this.counts.set(app, n); else this.counts.delete(app); this.home.refresh(); }
  private answer(n: Note): void {
    const i = this.notes.indexOf(n);
    if (i >= 0) this.notes.splice(i, 1);
    this.shade.refresh(); this.lock.refresh();
    this.banner = null; this.bannerUp.set(0);
    this.unlock();
    this.shaded.to = 0;
    if (n.on) n.on(); else this.launch(n.app, null);
  }

  // ---- typing --------------------------------------------------------------------------------------------
  /** the hidden line the computer's own keys (or a phone's own keyboard) type into: put on the page by `Phone` */
  attach(stage: HTMLElement): void {
    if (this.input) return;
    const i = (this.input = document.createElement("input"));
    i.className = "phone-type"; i.type = "text"; i.autocomplete = "off"; i.tabIndex = -1;
    i.setAttribute("autocapitalize", "sentences");
    i.addEventListener("input", () => { if (this.typing) { this.typing.set(i.value); this.stir(); this.activeRefresh(); } });
    i.addEventListener("keydown", e => {
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); this.endTyping(); } else if (e.key === "Enter") { e.preventDefault(); this.typed(); }
    });
    i.addEventListener("blur", () => { if (this.typing && this.system) this.endTyping(); });
    stage.append(i, this.aloud!);
  }
  /** a touch screen: its own keyboard's used, the phone's isn't drawn */
  touchKeys = false;
  private system = false;
  private type(t: Typing): void {
    this.typing = t;
    this.system = this.touchKeys && !this.pad;
    this.keyboard.numbers = !!t.numbers;
    this.keyboard.shift = !t.get();
    const i = this.input;
    if (i) {
      i.value = t.get(); i.setAttribute("aria-label", say(t.name)); i.inputMode = this.system ? (t.numbers ? "decimal" : "text") : "none";
      i.dir = rtl() ? "rtl" : "ltr";
      i.focus({ preventScroll: true });
      i.setSelectionRange(i.value.length, i.value.length);
    }
    if (!this.system) { this.keys.focus = null; this.keysUp.to = 1; this.keys.refresh(); }
    this.stir();
  }
  private typed(): void { const t = this.typing; this.endTyping(); t?.done?.(); this.activeRefresh(); }
  private endTyping(): void { if (!this.typing) return; this.typing = null; this.keysUp.to = 0; this.input?.blur(); this.stir(); }
  private activeRefresh(): void { (this.over?.view ?? this.now_?.front)?.refresh(); }
  /** a key of the phone's own keyboard */
  private keyed(k: string): void {
    const t = this.typing, b = this.keyboard;
    if (!t) return;
    if (k === "shift") b.shift = !b.shift;
    else if (k === "123") b.numbers = !b.numbers;
    else if (k === "lang") b.ar = !b.ar;
    else if (k === "done") { this.typed(); return; }
    else {
      const was = t.get();
      t.set(k === "rub" ? [...was].slice(0, -1).join("") : was + (b.shift && !b.ar ? k.toUpperCase() : k));
      if (this.input) this.input.value = t.get();
      if (k !== "rub") b.shift = false;
      this.activeRefresh();
    }
    this.keys.refresh();
  }

  // ---- which part has the controls ------------------------------------------------------------------------
  private active(): View | null {
    if (this.keysUp.to === 1) return this.keys;
    if (this.shaded.to === 1) return this.shade;
    if (this.locked.to === 1) return this.lock;
    if (this.cards.to === 1) return null;
    if (this.over) return this.over.view;
    return this.now_ ? (this.now_.front ?? null) : this.home;
  }

  /** One step back: what B, Esc and the back arrow do. */
  back(): void {
    this.stir();
    if (this.keysUp.to === 1 || this.typing) { this.endTyping(); return; }
    if (this.shaded.to === 1) { this.shaded.to = 0; return; }
    if (this.locked.to === 1) { this.onClose?.(); return; }
    if (this.cards.to === 1) { const r = this.order[this.pick]; if (r) this.leaveCards(r); else this.toHome(false); return; }
    if (this.over) { this.closeOver(); return; }
    const r = this.now_;
    if (!r) { const p = this.pages(); if (p && p.goal > 1) p.glide(0); else this.onClose?.(); return; }
    if (r.sheet_) { r.sheet_.close(); return; }
    if (r.top?.def.back?.(r.top)) return;
    r.pop();
  }

  /** The controller and the keys, once a frame. */
  control(n: PadNews, dt: number): void {
    const used = n.dx || n.dy || n.press || n.extra || n.me || n.back || n.home || n.tab || n.recents || n.quick || n.scroll || n.pan || n.zoom;
    if (used) this.use(n.kind ?? "keys");
    else if (this.pad && this.pad !== "keys" && n.kind && n.kind !== this.pad) this.use(n.kind);
    if (this.pressed && (n.pressUp || !n.press)) { if (n.pressUp) { this.pressed.node.kept && (this.pressed.node.kept.press.to = 0); this.pressed = null; this.lastTouch.pressed = false; this.stir(); } }
    if (!used && !this.driven) return;
    if (n.home) { this.toHome(false); return; }
    if (n.back) { this.tapOn(this.active(), k => k.key === "back"); this.back(); return; }
    if (n.quick && !this.isLocked) { this.shaded.to = this.shaded.to ? 0 : 1; this.shade.focus = null; this.shade.refresh(); this.endTyping(); return; }
    if (n.recents && !this.isLocked) { if (this.cards.to) this.back(); else { this.shaded.to = 0; this.openCards(); } return; }
    // the cards: left and right, press to open, up to end one
    if (this.active() === null && this.cards.to === 1) {
      const d = (n.dx || n.tab) * (rtl() && n.dx ? -1 : 1);
      if (d) { this.pick = Math.max(0, Math.min(this.order.length - 1, this.pick + d)); this.row.glide(this.pick * STEP); }
      if (n.dy < 0) this.endCard(this.pick);
      if (n.press) { const r = this.order[this.pick]; if (r) this.leaveCards(r); }
      this.stir();
      return;
    }
    const v = this.active();
    if (!v) return;
    if (v === this.lock && (n.press || n.dy < 0) && !(this.lock.focused()?.key ?? "").startsWith("note")) { this.unlock(); return; }
    const app = this.now_?.top;
    if (n.tab) {
      if (v === this.home) { const s = this.pages(); if (s) { s.glide(Math.round(s.goal / W + n.tab) * W); this.follow(s); } }
      else if (v === app && app?.def.tabs) { const t = app.def.tabs(app), i = t.at + n.tab; if (i >= 0 && i < t.names.length) { this.tapOn(v, k => !!k.look.on && k.look.name !== undefined && say(k.look.name) === say(t.names[i]!)); t.go(i); app.focus = null; app.refresh(); this.buzz(4); } }
    }
    if (n.zoom) { const m = this.mapIn(v); if (m) m.closer(n.zoom * dt * 1.8, undefined, undefined, true); else if (v === app) app?.def.zoom?.(n.zoom * dt); this.stir(); }
    // the right stick: the page's scroll, or the map, as a finger would have it
    const m = n.scroll || n.pan || this.driven ? this.mapIn(v) : null, on = !!(n.scroll || n.pan);
    if (on || this.driven) {
      if (m) m.drive(n.pan * 420, n.scroll * 420);
      else v.scroller()?.kept?.scroll?.drive(n.scroll * 900);
      this.driven = on;
      this.stir();
    }
    if (n.dx || n.dy) {
      if (!v.go(n.dx, n.dy) && v === this.home && n.dx) { const s = this.pages(); if (s) { const was = Math.round(s.goal / W), to = was + n.dx * (rtl() ? -1 : 1); if (to >= 0 && to < this.items.length) { s.glide(to * W); this.follow(s); } } }
      this.speak(v);
      const f = v.focused();
      if (f?.key.startsWith("icon-")) this.fetch(f.key.slice(5));
    }
    if (n.me && this.mapIn(v)?.home()) this.buzz(6);
    if (n.extra && v === app) { const a = app.def.also?.(app); if (a) { this.tapOn(v, k => k.key === "also"); a.on(); this.buzz(6); } }
    if (n.press) {
      const f = v.focused();
      if (f?.look.on) {
        if (f.kept) { f.kept.press.x = 0.7; f.kept.press.to = 1; }
        this.pressed = { node: f, view: v };
        this.touchAt(f, v);
        this.lastTouch.pressed = true;
        this.buzz(6);
        f.look.on();
        // (the page may have been built again by it: let go of what's there now)
        if (f.kept) f.kept.press.to = n.pressUp ? 0 : 1;
      }
    }
    this.stir();
  }
  private driven = false;
  private mapIn(v: View): MapView | null { let m: MapView | null = null; v.tree().walk(n => { if (n instanceof MapView) { m = n; return true; } return false; }); return m; }
  /** the highlight goes to the page of the home screen that's come */
  private follow(s: Scroller): void {
    const page = Math.round(s.goal / W);
    let first: Node | null = null;
    this.home.tree().walk(n => n.key === `page-${page}` && n.walk(k => (k.presses ? ((first = k), true) : false)));
    if (first) this.home.setFocus(first);
  }
  /** what's in use now: the highlight and the hints go with it */
  private use(what: PadKind | "keys" | null): void {
    if (this.pad === what) return;
    this.pad = what;
    this.active()?.focused();
    this.stir();
  }
  get highlight(): boolean { return this.pad !== null; }
  private speak(v: View): void { const w = v.focused()?.look.name; if (this.aloud && w !== undefined) this.aloud.textContent = say(w); }
  /** The thumb's for the middle of `n`, on `v` (a sheet's and the keyboard's things are as far down as they are). */
  private touchAt(n: Node, v: View): void {
    const b = this.box, t = this.lastTouch;
    n.place(b);
    t.x = Math.max(0, Math.min(1, (b[0]! + b[2]! / 2) / W)); t.y = Math.max(0, Math.min(1, (this.lift(v) + b[1]! + b[3]! / 2) / H));
  }
  /** A button of the controller's that does what something on the screen does: a tap there. */
  private tapOn(v: View | null, is: (n: Node) => boolean): void {
    v?.tree().walk(k => { if (!is(k)) return false; this.touchAt(k, v); this.lastTouch.taps++; return true; });
  }

  // ---- a finger, or the mouse --------------------------------------------------------------------------------
  /** Is there something to press here (for the mouse's arrow)? */
  over_(x: number, y: number): boolean {
    if (y > H - 24 && this.now_) return true;
    const v = this.active();
    if (!v || this.shaded.x > 0.02 && this.shaded.x < 0.98) return this.cards.to === 1;
    return v === this.lock || !!v.tree().hit(x, y - this.lift(v), []);
  }
  /** how far down the screen a view's top is */
  private lift(v: View): number { return v === this.keys ? H - this.keys.tree().h * this.keysUp.x : v === this.now_?.sheet_ ? H - this.now_.sheet_!.tall * this.now_.sheet_!.up.x : 0; }

  /** Down at (x, y), points, at `t` s; `id`: which finger. */
  down(id: number, x: number, y: number, t: number): void {
    this.use(null);
    this.stir();
    this.lastTouch.x = x / W; this.lastTouch.y = y / H; this.lastTouch.pressed = true;
    // (and a tap, should it be over before the next frame's drawn)
    this.lastTouch.taps++;
    const f: Finger = { id, x0: x, y0: y, x, y, t0: t, view: null, node: null, scrolls: [], doing: "press", roll: null, side: false, caught: false, px: new Pace(), py: new Pace(), held: 0 };
    f.px.start(x, t); f.py.start(y, t);
    this.fingers = this.fingers.filter(g => g.id !== id);
    this.fingers.push(f);
    if (this.fingers.length === 2) { const g = this.fingers[0]!; this.letGo(g); this.pinch = Math.hypot(g.x - x, g.y - y); if (g.view && this.mapIn(g.view)) { g.doing = f.doing = "map"; f.view = g.view; } return; }
    if (this.fingers.length > 2) return;
    if (this.banner && this.bannerUp.to === 1 && y < this.bannerBox.y + this.bannerBox.h + 6) { f.doing = "nothing"; const n = this.banner; this.bannerUp.to = 0; this.answer(n); return; }
    const v = this.active();
    if (!v && this.cards.to === 1) { f.doing = "cards"; if (this.row.moving) { this.row.grab(); f.caught = true; } return; }
    f.view = v;
    // (beside the keyboard: what's typed in stays; pressing the page puts the keyboard away)
    if (v === this.keys && y < this.lift(v)) { const under = this.over?.view ?? this.now_?.front ?? null; f.view = under; }
    if (f.view) {
      const at = f.view;
      f.node = at.tree().hit(x, y - this.lift(at), f.scrolls);
      for (const s of f.scrolls) { const r = s.kept?.scroll; if (r?.moving && Math.abs(r.v) > 30) { r.grab(); f.caught = true; f.roll = r; f.side = (s as Scroll).sideways; } }
      if (f.caught) { f.doing = "scroll"; f.node = null; }
      const n = f.node;
      if (n instanceof Slider) { f.doing = "slide"; this.slideTo(n, x); }
      else if (n) { this.sink(n); if (n.key.startsWith("icon-")) this.fetch(n.key.slice(5)); }
    }
  }
  private sink(n: Node): void { if (n.kept) { n.kept.press.x = Math.max(n.kept.press.x, 0.45); n.kept.press.to = 1; } }
  private letGo(f: Finger): void { if (f.node?.kept) f.node.kept.press.to = 0; }
  private slideTo(n: Slider, x: number): void { n.place(this.box); n.at(x - this.box[0]!); }

  move(id: number, x: number, y: number, t: number): void {
    const f = this.fingers.find(g => g.id === id);
    if (!f) return;
    const dx = x - f.x, dy = y - f.y;
    f.x = x; f.y = y; f.px.add(x, t); f.py.add(y, t);
    this.lastTouch.x = Math.max(0, Math.min(1, x / W)); this.lastTouch.y = Math.max(0, Math.min(1, y / H));
    this.stir();
    if (this.fingers.length >= 2 && f.view) {
      const m = this.mapIn(f.view), [a, b] = this.fingers as [Finger, Finger], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (m && this.pinch > 20 && d > 20) { m.closer(Math.log2(d / this.pinch), (a.x + b.x) / 2, (a.y + b.y) / 2 - m.y, true); m.pan(dx / 2, dy / 2); }
      this.pinch = d;
      return;
    }
    if (f.doing === "press") {
      const ax = Math.abs(x - f.x0), ay = Math.abs(y - f.y0);
      if (Math.max(ax, ay) < SLOP) return;
      this.decide(f, ax, ay);
      this.letGo(f);
      f.node = null;
      this.follow_(f, x - f.x0, y - f.y0);
      return;
    }
    this.follow_(f, dx, dy);
  }
  /** What a finger that's begun to move is doing. */
  private decide(f: Finger, ax: number, ay: number): void {
    const across = ax > ay, down = f.y > f.y0, r = this.now_, open = !this.isLocked && this.shaded.to === 0;
    f.doing = "nothing";
    // from the foot of the screen: home, the cards, the next app
    if (f.y0 > H - 26 && open && this.cards.to === 0 && (r || this.over)) { if (this.over) { this.closeOver(); return; } f.doing = "home"; r!.old = true; this.endTyping(); for (const s of [r!.x, r!.y, r!.w, r!.h]) s.set(s.x); return; }
    if (f.y0 < 30 && down && !across && !this.isLocked && this.shaded.to === 0 && this.cards.to === 0) { f.doing = "shade"; this.shade.refresh(); this.endTyping(); return; }
    if (this.shaded.to === 1 && !across && !down && !this.rolls(f, false)) { f.doing = "shade"; return; }
    if (this.isLocked && !across) { f.doing = "lock"; return; }
    if (this.cards.to === 1) { f.doing = across || down ? "cards" : "nothing"; if (across) this.row.grab(); else if (!down) { const i = this.cardAt(f.x0); if (i >= 0) this.endCard(i); } return; }
    const m = f.view ? this.mapIn(f.view) : null;
    if (m && this.within(m, f.x0, f.y0)) { f.doing = "map"; return; }
    if (r?.sheet_ && f.view === r.sheet_ && !across && down && !this.rolls(f, false)) { f.doing = "sheet"; return; }
    // from the page's edge: back
    if (r && across && f.view === r.top && r.depth.to > 0 && (rtl() ? f.x0 > W - 24 && f.x < f.x0 : f.x0 < 24 && f.x > f.x0)) { f.doing = "back"; return; }
    const s = this.rolls(f, across);
    if (s) { f.doing = "scroll"; f.roll = s.kept!.scroll; f.side = across; f.roll!.grab(); return; }
    // down on the home screen: search
    if (f.view === this.home && down && !across) { f.doing = "nothing"; this.lookUp(null); }
  }
  /** the inmost scroller under the finger that goes that way and has somewhere to go */
  private rolls(f: Finger, across: boolean): Scroll | null {
    for (let i = f.scrolls.length - 1; i >= 0; i--) { const s = f.scrolls[i] as Scroll, r = s.kept?.scroll; if (s.sideways === across && r && (r.max > 0 || across)) return s; }
    return null;
  }
  private within(n: Node, x: number, y: number): boolean { n.place(this.box); return x >= this.box[0]! && y >= this.box[1]! && x <= this.box[0]! + this.box[2]! && y <= this.box[1]! + this.box[3]!; }
  private cardAt(x: number): number { for (let i = 0; i < this.order.length; i++) { const c = this.cardX(i); if (x > c && x < c + W * CARD) return i; } return -1; }

  private follow_(f: Finger, dx: number, dy: number): void {
    const r = this.now_, way = rtl() ? -1 : 1;
    switch (f.doing) {
      case "slide": this.slideTo(f.node as Slider, f.x); break;
      case "scroll": f.roll?.drag(f.side ? -dx * way : -dy); break;
      case "cards": if (this.row.held || Math.abs(dx) > 0) this.row.drag(-dx * way); break;
      case "map": this.mapIn(f.view!)?.pan(dx, dy); break;
      case "shade": this.shaded.set(Math.max(0, Math.min(1.02, this.shaded.x + dy / 430))); break;
      case "lock": { const d = Math.max(0, f.y0 - f.y); this.locked.set(1 - Math.min(0.98, d / 520)); this.locked.to = 1; break; }
      case "sheet": { const s = r?.sheet_; if (s) s.up.set(Math.min(1, s.up.x - dy / s.tall)); break; }
      case "back": if (r) { r.depth.x = Math.max(r.depth.to - 1, Math.min(r.depth.to, r.depth.x - (dx * way) / W)); r.depth.v = 0; r.old = true; } break;
      case "home": if (r) {
        // the window shrinks under the finger as it goes up, and goes where it goes
        const up = Math.max(0, f.y0 - f.y), k = Math.max(0.3, 1 - up / 760), w = W * k, h = H * k;
        r.frame((W - w) / 2 + (f.x - f.x0) * (up < 14 ? 1 : 0.9), (H - h) - up * 0.42, w, h, true);
      } break;
      default:
    }
  }

  up(id: number, x: number, y: number, t: number, cancelled = false): void {
    const f = this.fingers.find(g => g.id === id);
    if (!f) return;
    this.fingers = this.fingers.filter(g => g !== f);
    this.lastTouch.pressed = this.fingers.length > 0;
    this.stir();
    f.px.add(x, t); f.py.add(y, t);
    const vx = cancelled ? 0 : f.px.at(t), vy = cancelled ? 0 : f.py.at(t), way = rtl() ? -1 : 1, r = this.now_;
    this.letGo(f);
    switch (f.doing) {
      case "press": if (!cancelled) this.tap(f, x, y); break;
      case "scroll": f.roll?.release(f.side ? -vx * way : -vy); break;
      case "cards":
        if (this.row.held) { this.row.release(-vx * way); this.pick = Math.round(this.row.goal / STEP); }
        else if (Math.hypot(x - f.x0, y - f.y0) < SLOP) { const i = this.cardAt(x), c = this.order[i]; if (c && y > CARD_Y - 30 && y < CARD_Y + H * CARD) { this.pick = i; this.leaveCards(c); } else this.toHome(false); }
        break;
      case "map": this.mapIn(f.view!)?.throw(vx, vy); break;
      case "shade": { const to = vy > 260 ? 1 : vy < -260 ? 0 : this.shaded.x > 0.5 ? 1 : 0; this.shaded.to = to; this.shaded.v = vy / 430; break; }
      case "lock": if (vy < -260 || this.locked.x < 0.72) this.unlock(); else this.locked.to = 1; break;
      case "sheet": { const s = r?.sheet_; if (s) { s.up.v = -vy / s.tall; if (vy > 420 || s.up.x < 0.55) s.close(); else s.up.to = 1; } break; }
      case "back": if (r) { r.depth.v = (-vx * way) / W; if (vx * way > 220 || r.depth.x < r.depth.to - 0.45) { const q = r.depth.v; this.back(); r.depth.v = q; } } break;
      case "home": if (r) this.letHome(r, f, vx, vy); break;
      default:
    }
  }
  private letHome(r: Running, f: Finger, vx: number, vy: number): void {
    const up = f.y0 - f.y, side = f.x - f.x0;
    r.x.v = vx; r.y.v = vy;
    if (up < 60 && (Math.abs(side) > 90 || Math.abs(vx) > 420) && Math.abs(side) > up) {
      // along the foot: the app used before, or after
      const list = [...this.running.values()].sort((a, b) => b.seen - a.seen), next = side > 0 ? list[list.indexOf(r) + 1] : list[list.indexOf(r) - 1];
      if (next) {
        next.frame(side > 0 ? -W - 20 : W + 20, 0, W, H, true); next.badge_.set(0); next.old = true;
        this.shut(r, side > 0 ? 1 : -1); this.toFull(next); this.now_ = next;
        next.top?.def.shown?.(next.top); r.top?.def.hidden?.(r.top);
        return;
      }
      this.toFull(r);
    } else if (vy < -320 || (up > 190 && vy < 60 && this.clockNow - f.t0 < 0.4)) { this.toHome(false); r.x.v = vx; r.y.v = vy; }
    else if (up > 90) this.openCards();
    else this.toFull(r);
  }
  /** A press that ended where it began. */
  private tap(f: Finger, x: number, y: number): void {
    if (f.caught) return;
    if (this.isLocked && !(f.node?.key ?? "").startsWith("note")) { this.unlock(); return; }
    // (the bar at the foot, clicked: home)
    if (!f.node && f.y0 > H - 24 && this.now_ && f.view !== this.keys) { this.toHome(false); return; }
    if (this.shaded.to === 1 && !f.node && y > this.shade.tree().h - 60) { this.shaded.to = 0; return; }
    const r = this.now_;
    if (r?.sheet_ && f.view === r.sheet_ && y < H - r.sheet_.tall) { r.sheet_.close(); return; }
    // (beside a folder: it closes)
    if (this.over && f.view === this.over.view && !f.node) { this.closeOver(); return; }
    if (f.node?.look.on) {
      if (f.view !== this.keys && this.typing && !f.node.key.includes("field")) this.endTyping();
      this.buzz(4);
      f.view!.focus = f.node.key;
      f.node.look.on();
    } else if (this.typing && f.view !== this.keys) this.endTyping();
    void x;
  }
  /** The wheel over the screen: `d` points on (down is +). */
  wheel(x: number, y: number, d: number): void {
    this.stir();
    if (this.isLocked) { if (d > 0) this.unlock(); return; }
    if (this.cards.to === 1) { this.pick = Math.max(0, Math.min(this.order.length - 1, this.pick + Math.sign(d))); this.row.glide(this.pick * STEP); return; }
    const v = this.active();
    if (!v) return;
    const m = this.mapIn(v);
    if (m && this.within(m, x, y)) { m.closer(-d / 160, x, y - m.y); return; }
    const list: Node[] = [];
    v.tree().hit(x, y - this.lift(v), list);
    const s = (list.reverse().find(n => !(n as Scroll).sideways && (n.kept?.scroll?.max ?? 0) > 0) ?? v.scroller())?.kept?.scroll;
    if (s) s.glide(s.goal + d, FEEL.slide);
    else if (v === this.home) { const p = this.pages(); if (p && !p.moving) p.glide(Math.round(p.x / W + Math.sign(d)) * W); }
  }

  // ---- every frame ---------------------------------------------------------------------------------------------
  /** On by `dt` real seconds; draws if anything's changed. Returns whether it drew. */
  step(dt: number): boolean {
    this.clockNow += dt;
    let on = this.dirty;
    this.dirty = false;
    const hour = this.hour(), minute = Math.floor(hour * 60 + 1e-6);
    if (minute !== this.minute) {
      const before = this.lastHour;
      this.minute = minute; this.lastHour = hour;
      this.battery = 0.96 - ((hour + 17) % 24) * 0.026;
      if (this.locked.x > 0) this.lock.refresh();
      const sky = this.sky(), w = this.weather();
      if (sky !== this.wasSky || w.c !== this.wasWarm || Math.floor(hour) !== Math.floor(before)) { this.wasSky = sky; this.wasWarm = w.c; this.home.refresh(); }
      if ((before >= 18 || before < 6) !== (hour >= 18 || hour < 6) && this.settings.get("look") === "auto") this.renew();
      on = true;
    }
    if (this.painter && this.wall.want(this.settings.get("wallpaper"), moodAt(hour))) { this.wall.paint(); on = true; }
    const a = this.locked.step(dt), b = this.shaded.step(dt), c = this.cards.step(dt), d = this.rise.step(dt), e = this.keysUp.step(dt), g = this.bannerUp.step(dt);
    if (a || b || c || d || e || g) on = true;
    if (this.banner && this.bannerUp.to === 1 && (this.bannerLeft -= dt) <= 0) this.bannerUp.to = 0;
    if (this.banner && this.bannerUp.to === 0 && this.bannerUp.still) this.banner = null;
    // the cards' row carries them all along
    const was = this.row.x;
    if (this.row.step(dt)) on = true;
    if (this.row.x !== was && this.cards.to === 1) { const s = (was - this.row.x) * (rtl() ? -1 : 1); for (const r of this.order) { r.x.x += s; r.x.to += s; } }
    else if (this.cards.to === 1 && this.row.held) for (let i = 0; i < this.order.length; i++) { const r = this.order[i]!; r.x.set(this.cardX(i)); }
    if (this.over) { if (this.over.up.step(dt)) on = true; if (this.over.view.step(dt)) on = true; }
    if (this.overGone) { on = true; if (!this.overGone.up.step(dt)) this.overGone = null; }
    if (this.keysUp.x > 0 && this.keys.step(dt)) on = true;
    if (this.shaded.x > 0 && this.shade.step(dt)) on = true;
    if (this.locked.x > 0 && this.lock.step(dt)) on = true;
    const covered = this.now_?.full && this.cards.x === 0;
    if (!covered && this.home.step(dt)) on = true;
    for (const r of this.running.values()) {
      const moving = r.slide(dt), seen = r === this.now_ || moving || this.cards.x > 0;
      if (moving) on = true;
      if (seen && r.step(dt)) on = true;
    }
    if (this.ending?.y.still) { this.ending.quit(); this.running.delete(this.ending.card.id); this.ending = null; }
    if (this.camera.active) on = true;
    if (!on || !this.painter || !this.target) return false;
    this.draw(this.target, this.painter);
    if (this.painter.owing) this.dirty = true;
    this.drawn++;
    return true;
  }

  private windows: Running[] = [];
  private draw(target: THREE.WebGLRenderTarget, p: Painter): void {
    p.frame();
    const scale = target.height / H, lit = this.pad !== null;
    const top = this.active();
    // the apps' windows: those that aren't the whole screen, as pictures of themselves
    const r = this.now_, whole = !!r?.full && this.cards.x === 0;
    this.windows.length = 0;
    if (!whole) for (const q of this.running.values()) if (q === r || this.cards.x > 0.001 || !q.w.still || !q.x.still || !q.y.still || (!q.badge_.still && q !== r) || q === this.ending) { if (q !== r) this.windows.push(q); }
    if (!whole && r) this.windows.push(r);
    for (const q of this.windows) q.take(p, target.width, target.height, scale, lit && q === r && this.keysUp.to === 0);
    p.begin(target, scale);
    if (whole) r!.draw(p, lit && (top === r!.front));
    else this.drawHome(p, lit && top === this.home);
    for (const q of this.windows) this.drawWindow(p, q);
    if (this.cards.x > 0.001) this.drawCardNames(p, lit);
    this.drawKeys(p, lit);
    this.drawLock(p, lit && top === this.lock);
    this.drawShade(p, lit && top === this.shade);
    this.drawStatus(p, whole);
    this.drawBanner(p);
    this.drawFoot(p, whole);
    p.end();
  }

  /** how much of the screen an app has, 0 … 1 */
  private get filled(): number { const r = this.now_; let f = r ? Math.max(0, Math.min(1, (r.w.x - 60) / (W - 60))) : 0; for (const q of this.running.values()) if (q !== r && !q.w.still) f = Math.max(f, Math.min(1, (q.w.x - 60) / (W - 60))); return f; }

  private drawHome(p: Brush, lit: boolean): void {
    const s = this.pages(), f = this.filled, up = this.rise.x, slide = s && this.items.length > 1 ? (s.x / W - (this.items.length - 1) / 2) * (rtl() ? -1 : 1) : 0;
    p.save();
    p.clip(0, 0, W, H);
    this.wall.draw(p, slide, 1 + 0.05 * f + 0.06 * (1 - up) + 0.05 * this.locked.x);
    const cards = this.cards.x, back = this.over ? this.over.up.x : this.overGone ? this.overGone.up.x : 0;
    const see = Math.max(0, Math.min(1, up)) * (1 - Math.min(1, cards * 1.6)) * (1 - this.locked.x) * (1 - back);
    if (see > 0.004) {
      p.save();
      p.dim(see);
      // (the picture goes quieter where the apps stand on it: their names are what's read here; on the lock screen it's whole)
      p.blend(0, 0, W, 210, 0, 0x0c223a00, 0x0c223a70, 0, 1); p.box(0, 210, W, 250, 0, 0x0c223a70); p.blend(0, 460, W, 100, 0, 0x0c223a70, 0x0c223a00, 0, 1);
      p.zoom((1 - 0.09 * f) * (1.16 - 0.16 * up) * (1 - 0.06 * back), W / 2, H / 2);
      this.home.draw(p, lit);
      p.restore();
    }
    const veil = Math.max(f * 0.32, cards * 0.35);
    if (veil > 0.004) p.box(0, 0, W, H, 0, fade(0x000000ff, veil));
    const o = this.over ?? this.overGone;
    if (o && o.up.x > 0.002) {
      const k = Math.min(1, o.up.x);
      (p as Painter).soften();
      p.frost(0, 0, W, H, 0, o.kind === "search" ? 0x0c111acc : 0x10151f80, k);
      p.save(); p.dim(k); if (o.kind === "folder") p.zoom(0.4 + 0.6 * o.up.x, o.from[0], o.from[1]); else p.move(0, (1 - o.up.x) * -26);
      o.view.draw(p, this.pad !== null && this.active() === o.view); p.restore();
    }
    p.restore();
  }

  private drawWindow(p: Brush, r: Running): void {
    const w = r.w.x, h = r.h.x, x = r.x.x, y = r.y.x, k = Math.max(0, Math.min(1, (w - 60) / (W - 60)));
    if (w <= 1 || h <= 1) return;
    // (its corners: the icon's when it's that small, the screen's when it's whole)
    const last = k < 0.12 && r.badge_.to === 1, icon = last ? 1 : r.badge_.x, round = 60 * 0.27 + (44 - 60 * 0.27) * Math.min(1, k * 1.5), seen = r.badge_.x >= 0.999 && !this.moving(r) ? 0 : 1;
    if (!seen) return;
    p.save();
    // (its last moments into the icon: the icon itself takes over)
    if (last) p.dim(Math.max(0, k / 0.12));
    if (k > 0.03) p.shadow(x, y + 8 * k, w, h, round, 26, fade(0x000000ff, 0.34 * Math.min(1, (1 - k) * 6 + this.cards.x * 0.6)));
    const v = Math.min(1, (h / w) * (W / H));
    p.clip(x, y, w, h, round);
    if (!last) p.patch(r.pic, x, y, w, h, 0, 0, 1, v);
    if (icon > 0.003) {
      const g = ART[r.card.icon], from = tint(g.ground[0], icon), to = tint(g.ground[1], icon);
      p.blend(x, y, w, h, 0, from, to, 0.25, 1);
      const s = Math.min(w, h), m = artMark(r.card.icon, 60), q = s / 60;
      p.mark(m, x + (w - s) / 2, y + (h - s) / 2, fade(tint(artInk(r.card.icon) as `#${string}`), icon), q);
    }
    p.restore();
  }
  private moving(r: Running): boolean { return !(r.x.still && r.y.still && r.w.still && r.h.still && r.badge_.still); }

  private drawCardNames(p: Brush, lit: boolean): void {
    for (let i = 0; i < this.order.length; i++) {
      const r = this.order[i]!, x = r.x.x, a = this.cards.x;
      words(p, say(r.card.name), x + r.w.x / 2, r.y.x - 36, 18, 650, fade(0xffffffff, a), "center");
      if (lit && i === this.pick) { p.edge(x - 7, r.y.x - 7, r.w.x + 14, r.h.x + 14, 50, 4, fade(0xffffffff, a)); }
    }
  }
  private drawLock(p: Brush, lit: boolean): void {
    const k = this.locked.x;
    if (k <= 0.001) return;
    p.save();
    const s = Math.max(0, Math.min(1, k));
    if (this.now_) this.wall.draw(p, 0, 1.05);
    p.dim(s ** 1.6);
    p.move(0, (s - 1) * 150);
    this.lock.draw(p, lit && !!this.lock.focused()?.key.startsWith("note"));
    p.restore();
  }
  private drawShade(p: Brush, lit: boolean): void {
    const k = this.shaded.x;
    if (k <= 0.001) return;
    (p as Painter).soften();
    const s = Math.min(1, k);
    setTheme(this.dark, "#0f6fde");
    p.frost(0, 0, W, H, 0, this.dark ? 0x0b0e14b0 : 0xe8ecf2a8, Math.min(1, s * 1.5));
    p.save();
    p.dim(Math.min(1, s * 1.4));
    p.move(0, (k - 1) * 150);
    this.shade.draw(p, lit);
    p.restore();
  }
  private drawKeys(p: Brush, lit: boolean): void {
    if (this.keysUp.x <= 0.001) return;
    p.save();
    p.move(0, H - this.keys.tree().h * this.keysUp.x);
    this.keys.draw(p, lit);
    p.restore();
  }

  /** the words along the top: dark on a light page, white on the pictures */
  private drawStatus(p: Brush, whole: boolean): void {
    const r = this.now_, dark = r?.top?.def.dark || this.dark, onApp = whole ? 1 : r && this.cards.to === 0 ? Math.max(0, (this.filled - 0.85) / 0.15) : 0;
    const base: Ink = between(0xffffffff, dark ? 0xffffffff : 0x12151aff, this.locked.x > 0.5 ? 0 : onApp), ink = between(base, this.dark ? 0xffffffff : 0x12151aff, Math.min(1, this.shaded.x));
    const y = 13, L = 25, R = W - 24;
    if (this.locked.x < 0.6 || this.shaded.x > 0.5) words(p, clock(this.hour(), false), rtl() ? R : L, y - 4, 18, 700, ink, rtl() ? "right" : "left");
    // from the outside in: the battery, 5G, the bars
    const s = rtl() ? 1 : -1, x0 = rtl() ? L : R - 27;
    p.edge(x0, y + 1, 25, 13, 4.2, 1.2, fade(ink, 0.5));
    p.box(x0 + 26, y + 5, 1.8, 5, 0.9, fade(ink, 0.5));
    p.box(x0 + 2.4, y + 3.4, 20.2 * this.battery, 8.2, 2.2, this.battery < 0.2 ? 0xe5343fff : ink);
    const x1 = x0 + s * 27 - (s < 0 ? 0 : -8);
    words(p, "5G", s < 0 ? x1 + 22 : x1, y - 1, 15, 700, ink, s < 0 ? "right" : "left");
    const x2 = s < 0 ? x1 - 23 : x1 + 25;
    for (let i = 0; i < 4; i++) p.box(x2 + i * 5, y + 12.500 - i * 2.800, 3.400, 1.500 + i * 2.800 + 0, 1.100, i < this.signal ? ink : fade(ink, 0.3));
  }

  private drawFoot(p: Brush, whole: boolean): void {
    const r = this.now_, light = !(r?.top?.def.dark || this.dark), onApp = whole || (r && this.filled > 0.9);
    const ink: Ink = (this.shaded.x > 0.5 || this.keysUp.x > 0.5 ? !this.dark : onApp && light && this.locked.x < 0.5) ? 0x12151aff : 0xffffffff;
    if (this.pad && this.pad !== "keys") {
      const w = this.where(), inApp = w === "app" || w === "tabs", own = (inApp || w === "map") && this.active() === r?.top ? r?.top?.hints : null;
      // (a long page fades out behind them)
      const k = inApp && r?.top?.under ? (whole ? 1 : Math.max(0, (this.filled - 0.9) * 10)) : 0;
      if (k > 0) { setTheme(!light, r!.card.accent); p.blend(0, H - 66, W, 26, 0, fade(theme.page, 0), fade(theme.page, k), 0, 1); p.box(0, H - 40, W, 40, 0, fade(theme.page, k)); }
      drawHints(p, own ?? hintsFor(w), this.pad, ink, W, H);
      return;
    }
    if (this.keysUp.x > 0.5) return;
    if (r || this.locked.x > 0.5 || this.shaded.x > 0.5) p.box((W - 108) / 2, H - 13, 108, 4.500, 2.250, fade(ink, 0.92));
  }
  /** what the buttons do just now (for the hints) */
  private where(): Where {
    const v = this.active();
    if (v === this.keys) return "keys";
    if (v === this.shade) return v.focused()?.look.nudge ? "set" : "shade";
    if (v === this.lock) return "lock";
    if (!v) return this.cards.to ? "cards" : "app";
    if (v === this.over?.view) return "over";
    if (v === this.home) return this.items.length > 1 ? "homes" : "home";
    return v.focused()?.look.nudge ? "set" : this.mapIn(v) ? "map" : this.now_?.top?.def.tabs && v === this.now_.top ? "tabs" : "app";
  }

  private drawBanner(p: Brush): void {
    const n = this.banner, k = this.bannerUp.x;
    if (!n || k <= 0.002) return;
    setTheme(this.dark, "#0f6fde");
    const c = this.entries.find(e => e.card.id === n.app)?.card, h = n.text !== undefined ? 74 : 58, x = 10, w = W - 20, y = -h - 10 + (h + 50) * k;
    this.bannerBox.y = y; this.bannerBox.h = h;
    p.shadow(x, y + 5, w, h, 22, 16, 0x00000055);
    p.box(x, y, w, h, 22, theme.dark ? 0x24272df6 : 0xfffffff6);
    const s = 40, ix = rtl() ? x + w - 13 - s : x + 13, iy = y + (h - s) / 2, room = w - s - 40;
    if (c) { const g = ART[c.icon]; p.blend(ix, iy, s, s, -s * 0.24, tint(g.ground[0]), tint(g.ground[1]), 0.25, 1); p.mark(artMark(c.icon, s), ix, iy, tint(artInk(c.icon) as `#${string}`)); }
    const tx = rtl() ? ix - 12 : ix + s + 12, side = rtl() ? "right" : "left";
    words(p, breakLines(say(n.title), 18, 700, room, 1)[0] ?? "", tx, y + (n.text !== undefined ? 11 : 16), 18, 700, theme.ink, side);
    if (n.text !== undefined) words(p, breakLines(say(n.text), 17, 500, room, 1)[0] ?? "", tx, y + 37, 17, 500, theme.soft, side);
  }

  /** bytes it has on the graphics card now */
  get bytes(): number {
    let n = this.painter?.bytes ?? 0;
    if (this.target) n += this.target.width * this.target.height * 4 * 1.33;
    for (const r of this.running.values()) if (r.shot) n += r.shot.width * r.shot.height * 4 * 1.33;
    return n;
  }
  dispose(): void {
    for (const r of this.running.values()) r.quit();
    this.running.clear();
    this.painter?.dispose(); this.target?.dispose(); this.wall.dispose();
    for (const p of this.photos) p.dispose();
    for (const p of this.smallWalls) p?.dispose();
    this.painter = null; this.target = null;
    this.input?.remove(); this.aloud?.remove();
  }
}

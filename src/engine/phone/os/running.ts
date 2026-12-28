import * as THREE from "three";
import { Pic, type Brush } from "../screen/brush";
import type { Painter } from "../screen/Painter";
import { FEEL, Spring } from "../screen/motion";
import type { App, AppCard, AppCode, Page, PageDef, SheetDef } from "../kit/app";
import { Line, type Node } from "../kit/node";
import { MapView } from "../kit/map";
import { setTheme, SIZE, theme } from "../kit/theme";
import { View } from "../kit/view";
import { appIcon, button, col, gap, iconButton, note, row, scroll, tabs, text } from "../kit/widgets";
import { both, breakLines, rtl, say } from "../kit/words";
import { withExtra, type Hint } from "./hints";
import { BOTTOM, H, TOP, W, type Shell } from "./shell";

/** A title's size: whole on a line, or on two; a long place's name, smaller. */
function titled(t: string, room: number, deep: boolean): number {
  const fits = (size: number, lines: number) => { const l = breakLines(t, size, 700, room, 3); return l.length <= lines && !l.some(x => x.endsWith("…")); };
  if (!deep && fits(SIZE.title, 1)) return SIZE.title;
  return [24, 21].find(s => fits(s, 2)) ?? 18;
}

/** A page of an app: its own part of the screen, framed (title, tabs, the main button) the same way in every app. */
export class AppPage extends View implements Page {
  constructor(readonly app: Running, readonly def: PageDef) {
    super(() => this.frame(), W, H, () => app.stir());
    this.dress = () => setTheme(def.dark || app.shell.dark, app.card.accent);
  }
  private frame(): Node {
    const d = this.def;
    if (d.bare) return new Line({ bg: d.dark ? 0x000000ff : "page", h: H }, [col({ grow: 1 }, d.build(this))], true);
    const deep = this.app.pages.indexOf(this) > 0, t = typeof d.title === "function" ? d.title() : d.title, ts = d.tabs?.(this), act = d.action?.(this), also = d.also?.(this);
    this.under = !d.fixed && !act && !also;
    const body = d.build(this), room = W - (deep ? 76 : 40);
    this.hints = also ? withExtra(also.label, body.walk(n => n instanceof MapView && n.cornered)) : null;
    return col({ bg: "page", h: H },
      gap(TOP),
      t !== undefined && row({ pad: [deep ? 4 : 10, deep ? 8 : 20, 8, 20], gap: deep ? 8 : 2 },
        deep && iconButton("back", both("Back", "رجوع"), () => this.app.shell.back(), { w: 44, icon: 26, ink: "accent", key: "back" }),
        text(t, { size: titled(say(t), room, deep), weight: 700, grow: 1, lines: 2 })),
      ts && col({ pad: [2, 16, 8, 16] }, tabs(ts.names, ts.at, ts.go)),
      d.fixed ? col({ grow: 1, pad: [4, 16, act ? 12 : BOTTOM + 8, 16] }, body)
        : scroll({ grow: 1, key: "page", pad: [4, 16, act ? 16 : BOTTOM + 20, 16] }, body),
      (act || also) && row({ pad: [4, 16, BOTTOM + 10, 16], gap: 10 },
        also && button(also.label, also.on, { kind: "soft", key: "also", grow: act ? undefined : 1 }),
        act && button(act.label, act.on, { off: act.off, kind: act.bad ? "bad" : "main", key: "action", grow: 1, first: d.go && !act.bad })));
  }
  /** its list runs down behind the controller's hints (there's no button of the page's own above them) */
  under = false;
  /** what the controller's buttons do on it, if it's more than the usual */
  hints: readonly Hint[] | null = null;
  private seen = -1;
  override step(dt: number): boolean {
    const w = this.watched ??= this.def.watch?.(this) ?? [];
    let v = 0;
    for (let i = 0; i < w.length; i++) v += w[i]!.version;
    if (v !== this.seen) { if (this.seen >= 0) this.refresh(); this.seen = v; }
    return super.step(dt);
  }
  private watched: readonly { readonly version: number }[] | null = null;
  push(p: PageDef): void { this.app.push(p); }
  pop(): void { this.app.pop(); }
  first(): void { this.app.rewind(); }
  sheet(p: SheetDef): () => void { return this.app.lift(p); }
  ask(q: { title: Parameters<typeof text>[0]; note?: Parameters<typeof text>[0]; yes: Parameters<typeof text>[0]; on: () => void; bad?: boolean }): void {
    this.app.lift({ title: q.title, build: (_s, close) => col({ gap: 10 }, q.note !== undefined && note(q.note, { size: "body" }), gap(4),
      button(q.yes, () => { close(); q.on(); }, { kind: q.bad ? "bad" : "main", first: !q.bad, key: "yes" }), button(q.bad ? both("No", "لا") : both("Cancel", "إلغاء"), close, { kind: "soft", first: q.bad, key: "no" })) });
  }
}

/** A sheet up from the bottom, over a page. */
export class Sheet extends View {
  readonly up = new Spring(0, FEEL.slide, 0.001);
  constructor(app: Running, readonly def: SheetDef, readonly close: () => void) {
    super(() => col({ bg: "page", r: 28, pad: [10, 18, BOTTOM + 14, 18] },
      col({ align: "center", pad: [0, 0, 10, 0] }, col({ w: 40, h: 5, r: 2.5, bg: "faint" })),
      def.title !== undefined && text(def.title, { size: "head", weight: 700, pad: [0, 2, 10, 2] }),
      def.build(this, close)), W, 0, () => app.stir());
    this.dress = () => setTheme(app.shell.dark, app.card.accent);
    this.up.to = 1;
  }
  /** how high it stands */
  get tall(): number { return Math.min(H - 60, this.tree().h); }
}

/** An app that's running: its pages, one over another, and the window they're seen in. */
export class Running implements App {
  readonly pages: AppPage[] = [];
  /** which page is in front: between two while one slides over the other */
  readonly depth = new Spring(0, FEEL.slide, 0.0005);
  sheet_: Sheet | null = null;
  private leaving: Sheet | null = null;
  /** its window on the screen, points */
  readonly x = new Spring(0, FEEL.open, 0.05); readonly y = new Spring(0, FEEL.open, 0.05);
  readonly w = new Spring(W, FEEL.open, 0.05); readonly h = new Spring(H, FEEL.open, 0.05);
  /** 1: its icon laid over it (coming out of it, going into it) … 0 */
  readonly badge_ = new Spring(0, { time: 0.22, damp: 1 }, 0.002);
  /** a picture of it, for when it isn't filling the screen: drawn again only as it changes */
  shot: THREE.WebGLRenderTarget | null = null;
  readonly pic = new Pic();
  /** the picture's out of date */
  old = true;
  given: unknown = undefined;
  private changed = true;
  private code: AppCode | null = null;
  /** its first page has been laid out once */
  private laid = false;
  /** the last it was in front, for the order of the cards */
  seen = 0;

  constructor(readonly shell: Shell, readonly card: AppCard, load: Promise<AppCode> | AppCode) {
    this.pic.ratio = W / H;
    if (typeof load === "function") this.begin(load); else void load.then(c => this.begin(c), e => { console.warn(`the phone's ${card.id} didn't load`, e); shell.failed(this); });
  }
  private begin(c: AppCode): void { this.code = c; this.pages.push(new AppPage(this, c(this))); this.top!.def.shown?.(this.top!); this.stir(); this.shell.settled(); }
  /** opened again with something new to show: from its first page */
  again(given: unknown): void {
    this.given = given;
    if (!this.code) return;
    this.top?.def.hidden?.(this.top);
    this.pages.length = 0; this.depth.set(0); this.sheet_ = null;
    this.begin(this.code);
  }

  get top(): AppPage | undefined { return this.pages[this.depth.to]; }
  /** what's pressed in it now */
  get front(): View | undefined { return this.sheet_ ?? this.top; }
  stir(): void { this.changed = this.old = true; this.shell.stir(); }

  push(p: PageDef): void {
    // (one still sliding away is gone at once)
    this.pages.length = this.depth.to + 1;
    this.top?.def.hidden?.(this.top);
    this.pages.push(new AppPage(this, p));
    this.depth.to++;
    this.drop();
    this.top!.def.shown?.(this.top!);
    this.stir();
  }
  pop(): void { if (this.depth.to <= 0) { this.shell.goHome(); return; } this.top?.def.hidden?.(this.top); this.depth.to--; this.top?.def.shown?.(this.top); this.stir(); }
  rewind(): void {
    if (this.depth.to <= 0) return;
    this.top?.def.hidden?.(this.top);
    // (straight back to the first page: the ones between aren't leafed through)
    if (this.depth.to > 1) { this.pages.splice(1, this.depth.to - 1); this.depth.set(1); }
    this.depth.to = 0; this.top?.def.shown?.(this.top); this.stir();
  }
  lift(p: SheetDef): () => void {
    const s: Sheet = new Sheet(this, p, () => { if (this.sheet_ === s) { this.sheet_ = null; this.leaving = s; s.up.to = 0; this.stir(); } });
    this.leaving = null;
    this.sheet_ = s;
    this.stir();
    return s.close;
  }
  private drop(): void { this.sheet_?.close(); }

  use<T>(name: string): T { return this.shell.given(name) as T; }
  has(name: string): boolean { return this.shell.given(name) !== undefined; }
  notify(n: Parameters<App["notify"]>[0]): void { this.shell.notify(this.card.id, n); }
  badge(n: number): void { this.shell.badge(this.card.id, n); }
  save(key: string, value: unknown): void { try { localStorage.setItem(`nation965.phone.${this.card.id}.${key}`, JSON.stringify(value)); } catch { /* full, or off */ } }
  load<T>(key: string, or: T): T { try { const s = localStorage.getItem(`nation965.phone.${this.card.id}.${key}`); return s === null ? or : (JSON.parse(s) as T); } catch { return or; } }
  open(id: string, with_?: unknown): void { this.shell.open(id, with_); }
  away(): void { this.shell.away(); }

  // ---- every frame ---------------------------------------------------------------------------------
  /** On by `dt` s: true if its pages changed. */
  step(dt: number): boolean {
    let on = this.changed;
    this.changed = false;
    if (this.depth.step(dt)) on = true;
    else if (this.pages.length > this.depth.to + 1) { this.pages.length = this.depth.to + 1; on = true; }
    const lo = Math.max(0, Math.floor(this.depth.x)), hi = Math.min(this.pages.length - 1, Math.ceil(this.depth.x));
    for (let i = lo; i <= hi; i++) if (this.pages[i]!.step(dt)) on = true;
    const s = this.sheet_ ?? this.leaving;
    if (s) { if (s.up.step(dt)) on = true; if (s.step(dt)) on = true; if (s === this.leaving && s.up.still) { this.leaving = null; on = true; } }
    if (on) this.old = true;
    return on;
  }
  /** Its window on by `dt` s. */
  slide(dt: number): boolean { const a = this.x.step(dt), b = this.y.step(dt), c = this.w.step(dt), d = this.h.step(dt), e = this.badge_.step(dt); return a || b || c || d || e; }
  frame(x: number, y: number, w: number, h: number, now = false): void {
    if (now) { this.x.set(x); this.y.set(y); this.w.set(w); this.h.set(h); } else { this.x.to = x; this.y.to = y; this.w.to = w; this.h.to = h; }
  }
  get full(): boolean { return this.x.still && this.y.still && this.w.still && this.h.still && this.w.x === W && this.x.x === 0 && this.y.x === 0 && this.badge_.x === 0; }

  /** The app as it is now, over the whole screen. */
  draw(b: Brush, lit: boolean): void {
    const at = this.depth.x, lo = Math.max(0, Math.floor(at)), hi = Math.min(this.pages.length - 1, Math.ceil(at)), side = rtl() ? -1 : 1;
    if (!this.pages.length) {
      // (its code's on the way: its icon on its page)
      setTheme(this.shell.dark, this.card.accent);
      b.box(0, 0, W, H, 0, theme.page);
      const s = this.splash ??= appIcon(this.card.icon, 84);
      s.fit(84, false); s.x = (W - 84) / 2; s.y = (H - 84) / 2;
      s.draw(b, this.top ?? NOBODY);
      return;
    }
    for (let i = lo; i <= hi; i++) {
      const p = this.pages[i]!, off = i - at;
      b.save();
      if (off > 0) { b.shadow(off * W * side, 0, W, H, 0, 22, Math.round(90 * (1 - off))); b.move(off * W * side, 0); }
      else if (off < 0) b.move(off * W * 0.3 * side, 0);
      b.clip(0, 0, W, H);
      p.draw(b, lit && i === this.depth.to && !this.sheet_);
      if (off < 0) b.box(0, 0, W, H, 0, Math.round(-off * 70));
      b.restore();
    }
    const s = this.sheet_ ?? this.leaving;
    if (s) {
      b.box(0, 0, W, H, 0, Math.round(120 * Math.min(1, s.up.x)));
      b.save();
      b.move(0, H - s.tall * s.up.x);
      s.draw(b, lit && s === this.sheet_);
      b.restore();
    }
  }
  private splash: Node | null = null;

  /** Its picture brought up to date, if it's going to be seen as one. */
  take(p: Painter, w: number, h: number, scale: number, lit: boolean): void {
    // (its first frame it's all icon: its page is laid out then, and drawn from the next)
    if (!this.laid && this.pages.length && this.badge_.x > 0.5) { this.laid = true; this.top!.tree(); return; }
    if (this.shot && (this.shot.width !== w || this.shot.height !== h)) { this.shot.setSize(w, h); this.old = true; }
    if (!this.shot) {
      this.shot = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      this.pic.texture = this.shot.texture; this.pic.premultiplied = true; this.pic.ready = true;
      this.old = true;
    }
    if (!this.old) return;
    this.old = false;
    p.begin(this.shot, scale);
    this.draw(p, lit);
    p.end();
    if (p.owing) this.old = true;
  }
  /** Its picture's let go of (it's drawn again when it's wanted). */
  forget(): void { this.shot?.dispose(); this.shot = null; this.pic.texture = null; this.pic.ready = false; }
  quit(): void { this.top?.def.hidden?.(this.top); this.forget(); this.pages.length = 0; }
}
const NOBODY = { kept: () => { throw new Error("nothing's kept here"); }, now: 0, stir: () => {} } as never;

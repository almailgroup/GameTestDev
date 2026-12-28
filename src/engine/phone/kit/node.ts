import { between, fade, type Brush, type Ink, type Mark, Pic } from "../screen/brush";
import { FEEL, Scroller, Spring, type Feel } from "../screen/motion";
import { breakLines, LEADING, lineOf, rtl, say, widthOf, type Words } from "./words";
import { SIZE, theme, tint, type Size, type Tint } from "./theme";

/**
 * What a page is made of: a tree of nodes, built once by a page's `build` and again only when what it
 * says changes. Rows and columns lay themselves out (from right to left in Arabic, by themselves); what
 * moves (a press, a scroll, a switch) is a spring kept by the page under the node's key, so building the
 * page again doesn't stop it. Drawing one makes nothing new.
 */

/** what all nodes can have */
export interface Look {
  /** the same thing after the page is built again: its scroll, its press, the highlight on it (by default its place in the page) */
  key?: string;
  w?: number; h?: number;
  /** takes a share of the room that's left, the way its parent runs */
  grow?: number;
  /** room inside its edges: all round, [sides, ends], or [top, start, bottom, end] */
  pad?: number | [number, number] | [number, number, number, number];
  /** between its children */
  gap?: number;
  /** its children across the way it runs: start, center, end, or fill (a column's own way) */
  align?: "start" | "center" | "end" | "fill";
  /** and along it */
  spread?: "start" | "center" | "end" | "between";
  /** laid over its parent at these distances from its edges, out of the row */
  at?: { top?: number; bottom?: number; start?: number; end?: number };
  bg?: Tint | Ink; bg2?: Tint | Ink;
  /** round corners (negative: an app icon's) */
  r?: number;
  edge?: Tint | Ink;
  shadow?: boolean;
  alpha?: number;
  /** cut what's inside to its box */
  clip?: boolean;
  /** pressed: a tap, a click, A on the controller */
  on?: () => void;
  /** what it's called, for whoever can't see it */
  name?: Words;
  /** the controller's highlight starts here */
  first?: boolean;
  /** what's chosen already (its tab): with nowhere better to start, the highlight's on it rather than on what leads elsewhere */
  chosen?: boolean;
  /** can't be pressed now */
  off?: boolean;
  /** how a press shows: it sinks a little (a button), its background darkens (a row), or not at all */
  feel?: "sink" | "shade" | "none";
  /** left and right on the controller while it's highlighted (a slider, a number); true if it was for it */
  nudge?: (d: -1 | 1) => boolean;
  /** the highlight's own shape, if not the node's */
  halo?: number;
}

/** what a page remembers about a node from one build to the next */
export class Kept {
  readonly press = new Spring(0, FEEL.quick, 0.004);
  /** a value that moves smoothly: a switch, a slider, a bar */
  value: Spring | null = null;
  scroll: Scroller | null = null;
  /** a number a node keeps for itself (the first row there was) */
  mark = 0;
}

/** what a node is drawn and kept by: the page it's on */
export interface Host {
  kept(key: string): Kept;
  /** seconds this page has been up */
  readonly now: number;
  /** draw again next frame */
  stir(): void;
}

const inkOf = (t: Tint | Ink | undefined): Ink => (t === undefined ? 0 : typeof t === "number" ? t : tint(t));

export class Node {
  x = 0; y = 0; w = 0; h = 0;
  parent: Node | null = null;
  kept: Kept | null = null;
  key = "";
  protected top = 0; protected start = 0; protected bottom = 0; protected end = 0;
  private bgInk: Ink = 0; private bg2Ink: Ink = 0; private edgeInk: Ink = 0;

  constructor(readonly look: Look, readonly kids: Node[] = []) {
    const p = look.pad;
    if (typeof p === "number") this.top = this.start = this.bottom = this.end = p;
    else if (p?.length === 2) { this.start = this.end = p[0]; this.top = this.bottom = p[1]; }
    else if (p) { this.top = p[0]!; this.start = p[1]!; this.bottom = p[2]!; this.end = p[3]!; }
    for (const k of kids) k.parent = this;
    this.bgInk = inkOf(look.bg); this.bg2Ink = inkOf(look.bg2); this.edgeInk = inkOf(look.edge);
  }

  get presses(): boolean { return !!(this.look.on || this.look.nudge) && !this.look.off; }

  /** Its key and what's kept for it, and its children's. */
  mount(host: Host, key: string): void {
    this.key = this.look.key ?? key;
    if (this.presses || this.needsKept) { this.kept = host.kept(this.key); this.settle(host); }
    for (let i = 0; i < this.kids.length; i++) this.kids[i]!.mount(host, `${this.look.key ?? key}/${i}`);
  }
  protected get needsKept(): boolean { return false; }
  protected settle(_host: Host): void {}

  // ---- laying out -----------------------------------------------------------------------------------

  /** Work out its size in at most `max` across: all of it if `fill`; `tall` high if that's given. */
  fit(max: number, fill: boolean, tall?: number): void {
    this.w = this.look.w ?? (fill ? max : 0);
    this.h = tall ?? this.look.h ?? 0;
    this.placeOver();
  }
  /** the children laid over it */
  protected placeOver(): void {
    for (const k of this.kids) {
      const a = k.look.at;
      if (!a) continue;
      const wide = a.start !== undefined && a.end !== undefined, high = a.top !== undefined && a.bottom !== undefined;
      k.fit(wide ? this.w - a.start! - a.end! : this.w - (a.start ?? 0) - (a.end ?? 0), wide, high ? this.h - a.top! - a.bottom! : undefined);
      const x = a.start !== undefined ? a.start : a.end !== undefined ? this.w - a.end - k.w : (this.w - k.w) / 2;
      k.x = rtl() ? this.w - x - k.w : x;
      k.y = a.top !== undefined ? a.top : a.bottom !== undefined ? this.h - a.bottom - k.h : (this.h - k.h) / 2;
    }
  }

  // ---- drawing --------------------------------------------------------------------------------------

  draw(b: Brush, host: Host): void {
    const l = this.look, p = this.kept?.press.x ?? 0;
    if (!b.seen(this.x - 24, this.y - 24, this.w + 48, this.h + 48)) return;
    b.save();
    b.move(this.x, this.y);
    if (l.alpha !== undefined) b.dim(l.alpha);
    if (l.off) b.dim(0.4);
    const feel = l.feel ?? (l.on ? "sink" : "none");
    if (p > 0.001 && feel === "sink") b.zoom(1 - 0.055 * p * Math.min(1, 90 / Math.max(this.w, this.h, 1) + 0.35), this.w / 2, this.h / 2);
    const r = l.r ?? 0;
    if (l.shadow) b.shadow(0, 3, this.w, this.h, r, 9, theme.dark ? 0x00000066 : 0x1a254020);
    if (this.bgInk) {
      if (this.bg2Ink) b.blend(0, 0, this.w, this.h, r, this.bgInk, this.bg2Ink, 0.7, 0.7);
      else b.box(0, 0, this.w, this.h, r, this.bgInk);
    }
    if (p > 0.001 && feel === "shade") b.box(0, 0, this.w, this.h, r, fade(theme.ink, 0.1 * p));
    if (l.clip) b.clip(0, 0, this.w, this.h, r);
    this.inside(b, host);
    if (p > 0.001 && feel === "sink" && this.bgInk) b.box(0, 0, this.w, this.h, r, fade(theme.dark ? 0xffffffff : 0x000000ff, 0.1 * p));
    if (this.edgeInk) b.edge(0, 0, this.w, this.h, r, 1, this.edgeInk);
    b.restore();
  }
  protected inside(b: Brush, host: Host): void { for (let i = 0; i < this.kids.length; i++) this.kids[i]!.draw(b, host); }

  /** Its stencils drawn ahead of its being seen; false when there's no time for more this frame. */
  warm(b: Brush): boolean { for (const k of this.kids) if (!k.warm(b)) return false; return true; }

  // ---- finding things -------------------------------------------------------------------------------

  /** how far its children are moved from where they're laid out (a scroll) */
  shiftX(): number { return 0; }
  shiftY(): number { return 0; }

  /** What's pressed at a point in its own coordinates, and into `scrolls` every scroller it's in, inmost last. */
  hit(x: number, y: number, scrolls: Node[]): Node | null {
    const within = x >= 0 && y >= 0 && x <= this.w && y <= this.h;
    if (!within && this.clips) return null;
    if (within && this.scrolls) scrolls.push(this);
    return this.hitKids(x, y, scrolls) ?? (within && this.presses ? this : null);
  }
  private hitKids(x: number, y: number, scrolls: Node[]): Node | null {
    const kids = this.live, sx = x - this.shiftX(), sy = y - this.shiftY();
    for (let i = kids.length - 1; i >= 0; i--) {
      const k = kids[i]!, f = k.hit(sx - k.x, sy - k.y, scrolls);
      if (f) return f;
    }
    return null;
  }
  get clips(): boolean { return !!this.look.clip; }
  get scrolls(): boolean { return false; }
  /** the children there are now */
  get live(): readonly Node[] { return this.kids; }

  /** Every node in it, outside in (`each` says true to stop). */
  walk(each: (n: Node) => boolean | void): boolean {
    if (each(this)) return true;
    for (const k of this.live) if (k.walk(each)) return true;
    return false;
  }
  /** its place on the page, into `out`: x, y, w, h */
  place(out: Float64Array): void {
    let x = this.x, y = this.y;
    for (let p = this.parent; p; p = p.parent) { x += p.x + p.shiftX(); y += p.y + p.shiftY(); }
    out[0] = x; out[1] = y; out[2] = this.w; out[3] = this.h;
  }
  /** Moved into view by the scrollers it's in, `room` clear of their ends; `now`: at once. */
  reveal(room = 64, now = false): void {
    let y = 0, x = 0;
    for (let n: Node | null = this; n; n = n.parent) {
      const p: Node | null = n.parent;
      x += n.x; y += n.y;
      if (p instanceof Scroll && p.kept?.scroll) {
        const s = p.kept.scroll, long = p.sideways ? this.w : this.h, size = p.sideways ? p.w : p.h;
        // (across, Arabic goes from the right)
        const at = !p.sideways ? y : rtl() ? size - x - long : x;
        const space = Math.min(room, Math.max(0, (size - long) / 2)), was = s.goal;
        const to = s.page ? Math.floor((at + long / 2) / size) * size : at - space < was ? at - space : at + long + space > was + size ? at + long + space - size : was;
        if (now) s.jump(to); else if (Math.abs(s.fit(to) - was) > 0.5) s.glide(to);
        if (p.sideways) x += rtl() ? s.fit(to) : -s.fit(to); else y -= s.fit(to);
      }
    }
  }
}

/** Children one after another, down or across. */
export class Line extends Node {
  constructor(look: Look, kids: Node[], private readonly down: boolean) { super(look, kids); }

  override fit(max: number, fill: boolean, tall?: number): void {
    const l = this.look, sides = this.start + this.end, ends = this.top + this.bottom, gap = l.gap ?? 0, H = tall ?? l.h;
    let W = l.w ?? (fill ? max : 0);
    const room = (l.w ?? max) - sides;
    let n = 0, share = 0;
    for (const k of this.kids) if (!k.look.at) { n++; share += k.look.grow ?? 0; }
    const gaps = Math.max(0, n - 1) * gap;
    if (this.down) {
      const wide = (l.align ?? "fill") === "fill";
      let sum = gaps, most = 0;
      for (const k of this.kids) {
        if (k.look.at || (k.look.grow && H !== undefined)) continue;
        k.fit(room, wide && W > 0);
        sum += k.h; most = Math.max(most, k.w);
      }
      if (!W) { W = most + sides; if (wide) for (const k of this.kids) if (!k.look.at && !k.look.grow) k.fit(most, true); }
      if (H !== undefined && share) { const left = Math.max(0, H - ends - sum); for (const k of this.kids) if (!k.look.at && k.look.grow) { k.fit(W - sides, true, (left * k.look.grow) / share); sum += k.h; } }
      this.w = W; this.h = H ?? sum + ends;
      const free = this.h - ends - sum, s = l.spread ?? "start";
      let y = this.top + (s === "center" ? free / 2 : s === "end" ? free : 0);
      const more = s === "between" && n > 1 ? free / (n - 1) : 0;
      for (const k of this.kids) {
        if (k.look.at) continue;
        const a = l.align ?? "fill", x = this.start + (a === "center" ? (W - sides - k.w) / 2 : a === "end" ? W - sides - k.w : 0);
        k.x = rtl() ? W - x - k.w : x; k.y = y;
        y += k.h + gap + more;
      }
    } else {
      let sum = gaps;
      for (const k of this.kids) if (!k.look.at && !k.look.grow) { k.fit(Math.max(0, room - sum), false); sum += k.w; }
      if (share) { const left = Math.max(0, room - sum); for (const k of this.kids) if (!k.look.at && k.look.grow) { k.fit((left * k.look.grow) / share, true); sum += k.w; } W = l.w ?? max; }
      if (!W) W = sum + sides;
      let high = 0;
      for (const k of this.kids) if (!k.look.at) high = Math.max(high, k.h);
      this.w = W; this.h = H ?? high + ends;
      const a = l.align ?? "center", inner = this.h - ends;
      if (a === "fill") for (const k of this.kids) if (!k.look.at) k.fit(k.w, true, inner);
      const free = W - sides - sum, s = l.spread ?? "start", more = s === "between" && n > 1 ? free / (n - 1) : 0;
      let x = this.start + (s === "center" ? free / 2 : s === "end" ? free : 0);
      for (const k of this.kids) {
        if (k.look.at) continue;
        k.x = rtl() ? W - x - k.w : x;
        k.y = this.top + (a === "center" ? (inner - k.h) / 2 : a === "end" ? inner - k.h : 0);
        x += k.w + gap + more;
      }
    }
    this.placeOver();
  }
}

export interface TextLook extends Look {
  size?: Size | number;
  weight?: number;
  ink?: Tint | Ink;
  /** the most lines there may be; more is cut short with "…" */
  lines?: number;
  side?: "start" | "center" | "end";
}
export class Text extends Node {
  private readonly marks: Mark[] = [];
  private readonly size: number;
  private readonly weight: number;
  private readonly ink: Ink;
  readonly said: string;
  constructor(words: Words, override readonly look: TextLook) {
    super(look);
    this.said = say(words);
    this.size = typeof look.size === "number" ? look.size : SIZE[look.size ?? "body"];
    this.weight = look.weight ?? 500;
    this.ink = inkOf(look.ink ?? "ink");
  }
  override fit(max: number, fill: boolean, tall?: number): void {
    const l = this.look, most = l.w ?? max, room = Math.max(8, most - this.start - this.end);
    this.marks.length = 0;
    let wide = 0;
    if (!this.said.includes("\n") && widthOf(this.said, this.size, this.weight) <= room + 0.01) this.marks.push(lineOf(this.said, this.size, this.weight));
    else for (const s of breakLines(this.said, this.size, this.weight, room, l.lines)) this.marks.push(lineOf(s, this.size, this.weight));
    for (const m of this.marks) wide = Math.max(wide, m.w);
    this.w = l.w ?? (fill ? max : Math.min(max, wide + this.start + this.end));
    this.h = tall ?? l.h ?? this.marks.length * this.size * LEADING + this.top + this.bottom;
  }
  protected override inside(b: Brush, host: Host): void {
    const side = this.look.side ?? "start", room = this.w - this.start - this.end, line = this.size * LEADING, y0 = this.top + (this.h - this.top - this.bottom - line * this.marks.length) / 2;
    for (let i = 0; i < this.marks.length; i++) {
      const m = this.marks[i]!, x = side === "center" ? (room - m.w) / 2 : (side === "end") !== rtl() ? room - m.w : 0;
      if (!b.mark(m, (rtl() ? this.end : this.start) + x, y0 + i * line, this.ink)) host.stir();
    }
  }
  override warm(b: Brush): boolean { for (const m of this.marks) if (!b.ahead(m)) return false; return true; }
}

/** A line icon (or any stencil) in a colour, turned over in Arabic if it points somewhere. */
export class Stamp extends Node {
  constructor(private readonly mark: Mark, private readonly ink: Ink, look: Look, private readonly k = 1) { super(look); }
  override fit(_max: number, _fill: boolean, tall?: number): void { this.w = this.look.w ?? this.mark.w * this.k; this.h = tall ?? this.look.h ?? this.mark.h * this.k; }
  protected override inside(b: Brush, host: Host): void { if (!b.mark(this.mark, (this.w - this.mark.w * this.k) / 2, (this.h - this.mark.h * this.k) / 2, this.ink, this.k)) host.stir(); }
  override warm(b: Brush): boolean { return b.ahead(this.mark); }
}

export class Picture extends Node {
  constructor(private readonly pic: Pic, look: Look, private readonly whole = false) { super(look); }
  override fit(max: number, fill: boolean, tall?: number): void {
    this.w = this.look.w ?? (fill || this.look.h === undefined ? max : this.look.h * this.pic.ratio);
    this.h = tall ?? this.look.h ?? this.w / this.pic.ratio;
    this.placeOver();
  }
  protected override inside(b: Brush, host: Host): void {
    if (!this.pic.ready) { b.box(0, 0, this.w, this.h, this.look.r ?? 0, theme.well); host.stir(); }
    else if (this.whole) {
      const k = Math.min(this.w / this.pic.ratio, this.h), w = k * this.pic.ratio;
      b.picture(this.pic, (this.w - w) / 2, (this.h - k) / 2, w, k);
    } else b.picture(this.pic, 0, 0, this.w, this.h, this.look.r ?? 0);
    super.inside(b, host);
  }
}

/** Drawn by the page itself, straight with the brush. `live`: every frame (it moves by itself). */
export class Art extends Node {
  constructor(look: Look, private readonly paint: (b: Brush, w: number, h: number, now: number, kept: Kept | null) => void, private readonly live_ = false, kids: Node[] = []) { super(look, kids); }
  protected override get needsKept(): boolean { return true; }
  override fit(max: number, fill: boolean, tall?: number): void { this.w = this.look.w ?? (fill ? max : 0); this.h = tall ?? this.look.h ?? 0; this.placeOver(); }
  protected override inside(b: Brush, host: Host): void { this.paint(b, this.w, this.h, host.now, this.kept); if (this.live_) host.stir(); super.inside(b, host); }
}

/** Something that slides towards a value: a switch, a bar. `paint` is given where it is now. */
export class Moving extends Node {
  constructor(look: Look, private readonly to: number, private readonly paint: (b: Brush, w: number, h: number, v: number) => void, private readonly feel: Feel = FEEL.slide, /** where it starts, the first time it's there */ private readonly from: number = to) { super(look); }
  protected override get needsKept(): boolean { return true; }
  protected override settle(): void { const k = this.kept!; k.value ??= new Spring(this.from, this.feel, 0.0005); k.value.to = this.to; }
  protected override inside(b: Brush): void { this.paint(b, this.w, this.h, this.kept!.value!.x); }
}

export interface ScrollLook extends Look {
  sideways?: boolean;
  /** stop only at whole pages of its own width */
  pages?: boolean;
  /** it's read from its end (a chat): opens there, and stays there as it grows */
  end?: boolean;
}
/** A window on something longer than it: thrown with a finger, the wheel, the right stick, or by the highlight moving. */
export class Scroll extends Node {
  /** how long what's in it is */
  long = 0;
  readonly sideways: boolean;
  declare readonly look: ScrollLook;
  constructor(look: ScrollLook, kids: Node[]) { super({ clip: true, ...look }, kids); this.sideways = !!look.sideways; }
  protected override get needsKept(): boolean { return true; }
  protected override settle(): void { this.kept!.scroll ??= new Scroller(); this.ends(); }
  override get scrolls(): boolean { return true; }
  override get clips(): boolean { return true; }
  override shiftX(): number { return this.sideways && this.kept?.scroll ? (rtl() ? this.kept.scroll.x : -this.kept.scroll.x) : 0; }
  override shiftY(): number { return !this.sideways && this.kept?.scroll ? -this.kept.scroll.x : 0; }

  override fit(max: number, fill: boolean, tall?: number): void {
    const gap = this.look.gap ?? 0;
    this.w = this.look.w ?? max;
    void fill;
    if (this.sideways) {
      let x = this.start, high = 0;
      for (const k of this.kids) {
        k.fit(this.look.pages ? this.w - this.start - this.end : this.w * 4, !!this.look.pages, tall ?? this.look.h);
        k.y = this.top; k.x = rtl() ? this.w - x - k.w : x;
        x += k.w + gap; high = Math.max(high, k.h);
      }
      this.long = x - gap + this.end;
      this.h = tall ?? this.look.h ?? high + this.top + this.bottom;
    } else {
      let y = this.top;
      for (const k of this.kids) {
        if (k.look.at) continue;
        k.fit(this.w - this.start - this.end, true);
        k.x = this.start; if (rtl()) k.x = this.end;
        k.y = y; y += k.h + gap;
      }
      this.long = y - gap + this.bottom;
      this.h = tall ?? this.look.h ?? this.long;
    }
    this.ends();
  }
  private ends(): void {
    const s = this.kept?.scroll;
    if (!s || !this.h) return;
    s.page = this.look.pages ? this.w : 0;
    const was = s.max, new_ = s.size === 1, low = s.goal >= was - 2;
    s.ends(0, (this.sideways ? this.long - this.w : this.long - this.h), this.sideways ? this.w : this.h);
    if (this.look.end && s.max !== was && !s.held) { if (new_) s.jump(s.max); else if (low) s.glide(s.max); }
  }
  protected override inside(b: Brush, host: Host): void {
    const s = this.kept?.scroll, dx = this.shiftX(), dy = this.shiftY();
    b.move(dx, dy);
    for (let i = 0; i < this.kids.length; i++) {
      const k = this.kids[i]!;
      if (k instanceof Rows) k.window(-dy - k.y, this.h, host, b, s?.v ?? 0);
      k.draw(b, host);
    }
    b.move(-dx, -dy);
    // where it is, while it moves
    if (s && !this.sideways && s.max > 0) {
      const k = this.kept!, v = (k.value ??= new Spring(0, { time: 0.3, damp: 1 }, 0.01));
      v.to = s.moving || s.held ? 1 : 0;
      if (v.x > 0.01 || v.to) {
        const size = Math.max(28, (this.h * this.h) / this.long), at = ((this.h - size - 8) * s.fit(s.x)) / s.max;
        b.box(rtl() ? 3 : this.w - 6, 4 + at, 3, size, 1.5, fade(theme.ink, 0.35 * v.x));
      }
    }
  }
}

/**
 * Any number of rows, only those in the window (and a few either way) really there: built as they come
 * near, dropped as they go. `high` is every row's height, gaps not included.
 */
export class Rows extends Node {
  private readonly made = new Map<number, Node>();
  private readonly order: Node[] = [];
  private host: Host | null = null;
  private from = 0; private till = -1;
  constructor(look: Look, readonly n: number, readonly high: number, private readonly row: (i: number) => Node) { super(look); }
  protected override get needsKept(): boolean { return true; }
  protected override settle(host: Host): void { this.host = host; }
  override get live(): readonly Node[] { return this.order; }
  override fit(max: number, _fill: boolean): void {
    this.w = max;
    this.h = this.n ? this.n * (this.high + (this.look.gap ?? 0)) - (this.look.gap ?? 0) : 0;
    // (before the first drawing: the rows it was at are there to be found)
    const a = Math.min(this.kept?.mark ?? 0, Math.max(0, this.n - 12));
    if (this.host) this.need(a, Math.min(this.n - 1, a + 11));
  }
  /** how many rows there are at the moment */
  get there(): number { return this.made.size; }

  private need(a: number, z: number): void {
    const step = this.high + (this.look.gap ?? 0);
    let changed = false;
    for (let i = a; i <= z; i++) {
      if (this.made.has(i)) continue;
      const k = this.row(i);
      k.parent = this;
      k.mount(this.host!, `${this.key}/${i}`);
      k.fit(this.w, true, this.high);
      k.x = 0; k.y = i * step;
      this.made.set(i, k);
      changed = true;
    }
    if (a !== this.from || z !== this.till || changed) {
      for (const i of this.made.keys()) if (i < a - 6 || i > z + 6) this.made.delete(i);
      this.order.length = 0;
      for (const k of this.made.values()) this.order.push(k);
      this.from = a; this.till = z;
      if (this.kept) this.kept.mark = a;
    }
  }
  /** The window's over it from `y` on, `size` high. */
  window(y: number, size: number, host: Host, b: Brush, v: number): void {
    this.host = host;
    const step = this.high + (this.look.gap ?? 0), last = this.n - 1, more = Math.min(3, 1 + Math.abs(v) / 1500);
    const a = Math.floor(y / step), z = Math.floor((y + size) / step);
    this.need(Math.max(0, a - (v < 0 ? Math.ceil(more) : 1)), Math.min(last, z + (v >= 0 ? Math.ceil(more) : 1)));
    // (the next one's lettering is made before it's seen)
    const next = this.made.get(v < 0 ? a - 1 : z + 1);
    if (next) next.warm(b);
  }
  protected override inside(b: Brush, host: Host): void { for (let i = 0; i < this.order.length; i++) this.order[i]!.draw(b, host); }
}

export { between };

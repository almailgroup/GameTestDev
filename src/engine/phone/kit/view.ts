import { fade, type Brush } from "../screen/brush";
import { FEEL, Spring } from "../screen/motion";
import { Kept, Scroll, type Host, type Node } from "./node";
import { MapView } from "./map";
import { theme } from "./theme";

const R = new Float64Array(4), Q = new Float64Array(4);

/**
 * One layer of the screen that can be pressed: a page of an app, a sheet, the home screen, the lock
 * screen. It builds its tree of nodes, keeps what moves in it, and keeps the controller's highlight:
 * which goes to the nearest thing in a direction, stays in view, and is where it was when the page
 * is come back to.
 */
export class View implements Host {
  root!: Node;
  now = 0;
  /** the key of what's highlighted */
  focus: string | null = null;
  private readonly keeps = new Map<string, Kept>();
  private readonly list: Kept[] = [];
  private stale = true;
  private stirred = true;
  private readonly timers: { every: number; left: number; run: () => void }[] = [];
  // the highlight's own movement: how far it still is from where it's going
  private readonly gx = new Spring(0, FEEL.quick, 0.05); private readonly gy = new Spring(0, FEEL.quick, 0.05);
  private readonly gw = new Spring(0, FEEL.quick, 0.05); private readonly gh = new Spring(0, FEEL.quick, 0.05);

  /** puts its own colours on (an app's accent, the night's): before it's built, and before it's drawn */
  dress: (() => void) | null = null;

  constructor(protected readonly build: () => Node, public w: number, /** (0: as high as what's in it) */ public h: number, protected readonly wake: () => void) {}

  // ---- what it's made of ---------------------------------------------------------------------------
  kept(key: string): Kept {
    let k = this.keeps.get(key);
    if (!k) { this.keeps.set(key, (k = new Kept())); this.list.push(k); }
    return k;
  }
  stir(): void { this.stirred = true; }

  /** What it says has changed: it's built again before it's next drawn. */
  refresh(): void { this.stale = true; this.wake(); }
  resize(w: number, h: number): void { if (w !== this.w || h !== this.h) { this.w = w; this.h = h; this.refresh(); } }
  /** The tree as it should be now. */
  tree(): Node {
    if (this.stale) {
      this.stale = false;
      this.dress?.();
      this.root = this.build();
      this.root.mount(this, "");
      this.root.fit(this.w, true, this.h || undefined);
      this.stirred = true;
    }
    return this.root;
  }

  /** Call `run` every `s` seconds while this is on the screen; returns what stops it. */
  every(s: number, run: () => void): () => void {
    const t = { every: s, left: s, run };
    this.timers.push(t);
    return () => { const i = this.timers.indexOf(t); if (i >= 0) this.timers.splice(i, 1); };
  }

  /** On by `dt` s; true if there's something to draw. */
  step(dt: number): boolean {
    this.now += dt;
    for (let i = this.timers.length - 1; i >= 0; i--) { const t = this.timers[i]; if (t && (t.left -= dt) <= 0) { t.left = Math.max(0, t.left + t.every); t.run(); } }
    let on = this.stale || this.stirred;
    this.stirred = false;
    for (let i = 0; i < this.list.length; i++) {
      const k = this.list[i]!;
      if (k.press.step(dt)) on = true;
      if (k.value?.step(dt)) on = true;
      if (k.scroll?.step(dt)) on = true;
    }
    const a = this.gx.step(dt), b = this.gy.step(dt), c = this.gw.step(dt), d = this.gh.step(dt);
    return a || b || c || d || on;
  }

  draw(b: Brush, lit: boolean): void {
    this.tree();
    this.dress?.();
    this.root.draw(b, this);
    if (lit) this.halo(b);
  }

  // ---- the controller's highlight --------------------------------------------------------------------
  find(key: string | null): Node | null {
    if (key === null) return null;
    let f: Node | null = null;
    this.tree().walk(n => (n.presses && n.key === key ? ((f = n), true) : false));
    return f;
  }
  /** what's highlighted: what was last, or where the page says to start, or the first thing there is (not the way back) */
  focused(): Node | null {
    const f = this.find(this.focus);
    if (f) return f;
    let first: Node | null = null, any: Node | null = null;
    this.tree().walk(n => { if (n.presses) { if (!any || any.key === "back") any = n; if (n.look.first) { first = n; return true; } } return false; });
    const n = (first ?? any) as Node | null;
    this.focus = n?.key ?? null;
    return n;
  }
  /** The highlight on this node (moved into view); it slides there from where it was. */
  setFocus(n: Node, now = false): void {
    const was = this.find(this.focus);
    if (was && was !== n && !now) {
      was.place(R); n.place(Q);
      this.gx.x += R[0]! - Q[0]!; this.gy.x += R[1]! - Q[1]!; this.gw.x += R[2]! - Q[2]!; this.gh.x += R[3]! - Q[3]!;
    }
    this.focus = n.key;
    n.reveal(Math.min(70, (this.h || 400) * 0.12), now);
    if (n.parent instanceof MapView) n.parent.show(n);
    this.stirred = true;
    this.wake();
  }
  /** The page is another one now (what it follows has moved on): from its top, the highlight where it says to start. */
  top(): void { this.focus = null; for (const k of this.list) k.scroll?.jump(0); }
  /** The nearest thing that way; false if there's none (the page's edge). */
  go(dx: number, dy: number): boolean {
    const cur = this.focused();
    if (!cur) return this.scrollOn(dy);
    if (dx && cur.look.nudge?.(dx as 1 | -1)) { this.wake(); return true; }
    cur.place(R);
    const cx = R[0]! + R[2]! / 2, cy = R[1]! + R[3]! / 2, cw = R[2]!, ch = R[3]!;
    let best: Node | null = null, least = Infinity;
    this.tree().walk(n => {
      if (!n.presses || n === cur) return false;
      n.place(Q);
      const x0 = Q[0]!, y0 = Q[1]!, x1 = x0 + Q[2]!, y1 = y0 + Q[3]!;
      // (how far on from this one's edge it starts, and how far aside; something level with it, or in
      // its column, is nearer than something slantwise)
      const on = dx ? (dx > 0 ? x0 - (cx + cw / 2) : cx - cw / 2 - x1) : dy > 0 ? y0 - (cy + ch / 2) : cy - ch / 2 - y1;
      const mid = dx ? ((x0 + x1) / 2 - cx) * dx : ((y0 + y1) / 2 - cy) * dy;
      if (mid < 4 || on < -Math.min(dx ? cw : ch, dx ? Q[2]! : Q[3]!) * 0.5) return false;
      const aside = dx ? Math.max(0, y0 - (cy + ch / 2), cy - ch / 2 - y1) : Math.max(0, x0 - (cx + cw / 2), cx - cw / 2 - x1);
      const off = dx ? Math.abs((y0 + y1) / 2 - cy) : Math.abs((x0 + x1) / 2 - cx);
      // (left and right stay in the row)
      if (dx && aside > ch * 0.6) return false;
      const score = Math.max(0, on) + aside * 3 + off * 0.25;
      if (score < least) { least = score; best = n; }
      return false;
    });
    if (!best) return dy ? this.scrollOn(dy) : false;
    this.setFocus(best);
    return true;
  }
  /** nothing more to highlight that way: what's left of the page is scrolled to */
  private scrollOn(dy: number): boolean {
    const s = this.scroller()?.kept?.scroll;
    if (!dy || !s || (dy > 0 ? s.goal >= s.max - 1 : s.goal <= 1)) return false;
    s.glide(s.goal + dy * this.h * 0.4);
    this.wake();
    return true;
  }
  /** the page's own scroll: what the right stick and the wheel move (the one the highlight's in, or the longest) */
  scroller(): Scroll | null {
    let best: Scroll | null = null;
    for (let n: Node | null = this.find(this.focus); n; n = n.parent) if (n instanceof Scroll && !n.sideways && (n.kept?.scroll?.max ?? 0) > 0) return n;
    this.tree().walk(n => { if (n instanceof Scroll && !n.sideways && (n.kept?.scroll?.max ?? 0) > (best?.kept?.scroll?.max ?? 0)) best = n; return false; });
    return best;
  }
  private halo(b: Brush): void {
    const n = this.focused();
    if (!n) return;
    n.place(R);
    // (never over what's above and below a list it's in: the page's name, its button)
    let list: Node | null = n.parent;
    while (list && !(list instanceof Scroll && !list.sideways)) list = list.parent;
    if (list) { list.place(Q); if (R[1]! + R[3]! < Q[1]! || R[1]! > Q[1]! + Q[3]!) return; b.save(); b.clip(0, Q[1]! - 7, this.w, Q[3]! + 14); }
    const g = 4, x = R[0]! + this.gx.x - g, y = R[1]! + this.gy.x - g, w = R[2]! + this.gw.x + g * 2, h = R[3]! + this.gh.x + g * 2;
    const own = n.look.halo ?? n.look.r ?? 12, r = own < 0 ? own - g : Math.min(own + g, h / 2);
    // (a dark line, a wide bright one, and a faint light over it: seen on any background)
    b.edge(x - 1.5, y - 1.5, w + 3, h + 3, r < 0 ? r - 1.5 : r + 1.5, 6.5, theme.dark ? 0x000000aa : 0xffffffd0);
    b.edge(x, y, w, h, r, 3.5, theme.dark ? 0xffffffff : theme.accent);
    b.box(x, y, w, h, r, fade(theme.dark ? 0xffffffff : theme.accent, 0.08));
    if (list) b.restore();
  }
}

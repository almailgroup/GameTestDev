/**
 * Just enough of a page for the map screen and the menu to be built and drawn in a test: elements with classes,
 * children and the few lookups it makes, every canvas one that records what's drawn on it
 * (svgCanvas.ts). `installDom()` puts `document`, `window`, `Path2D` and the pixel density where
 * the code under test looks for them, and gives back what puts the old ones back.
 */
import { FakePath2D, SvgCanvas } from "./svgCanvas";

export class El extends SvgCanvas {
  children: El[] = [];
  parent: El | null = null;
  className = "";
  text = "";
  title = "";
  hidden = false;
  /** where it lies on the page (a test sets it; default nowhere) */
  rect = { left: 0, top: 0, width: 0, height: 0 };
  onclick: (() => void) | null = null;
  onmouseenter: (() => void) | null = null;
  readonly listeners = new Map<string, ((e: unknown) => void)[]>();
  readonly attributes: Record<string, string> = {};
  readonly dataset: Record<string, string> = {};
  scrollTop = 0;
  private html = "";
  constructor(readonly tagName: string) {
    super();
    Object.defineProperty(this.style, "setProperty", { value: (k: string, v: string) => { this.style[k] = v; } });
  }

  get classList() {
    const names = () => this.className.split(/\s+/).filter(Boolean), set = (l: string[]) => { this.className = l.join(" "); };
    return {
      contains: (n: string) => names().includes(n),
      add: (...n: string[]) => set([...new Set([...names(), ...n])]),
      remove: (...n: string[]) => set(names().filter(c => !n.includes(c))),
      toggle: (n: string, on?: boolean) => { const has = names().includes(n), want = on ?? !has; set(want ? [...new Set([...names(), n])] : names().filter(c => c !== n)); return want; },
    };
  }
  get textContent(): string { return this.text + this.children.map(c => c.textContent).join(""); }
  set textContent(t: string) { this.children = []; this.text = t; }
  get childElementCount(): number { return this.children.length; }
  get firstElementChild(): El | null { return this.children[0] ?? null; }
  get parentElement(): El | null { return this.parent; }
  setAttribute(k: string, v: string): void { this.attributes[k] = v; }
  private adopt(c: El): El { c.parent?.removeChild(c); c.parent = this; return c; }
  removeChild(c: El): void { this.children = this.children.filter(o => o !== c); c.parent = null; }
  appendChild(c: El): El { this.children.push(this.adopt(c)); return c; }
  append(...l: (El | string)[]): void { for (const c of l) if (typeof c === "string") this.text += c; else this.appendChild(c); }
  replaceChildren(...l: El[]): void { this.children = []; this.text = ""; this.append(...l); }
  prepend(c: El): void { this.children.unshift(this.adopt(c)); }
  insertBefore(c: El, ref: El | null): El { this.adopt(c); const k = ref ? this.children.indexOf(ref) : -1; if (k < 0) this.children.push(c); else this.children.splice(k, 0, c); return c; }
  addEventListener(type: string, f: (e: unknown) => void): void { (this.listeners.get(type) ?? this.listeners.set(type, []).get(type)!).push(f); }
  removeEventListener(): void {}
  setPointerCapture(): void {}
  releasePointerCapture(): void {}
  getBoundingClientRect() { return { ...this.rect, right: this.rect.left + this.rect.width, bottom: this.rect.top + this.rect.height }; }

  /** every element under this one, in the page's order */
  private all(): El[] { return this.children.flatMap(c => [c, ...c.all()]); }
  /** a tag, a class, or a tag with a class ("button", ".maplist", "canvas.mapicon") */
  private matches(sel: string): boolean {
    const [tag, ...cls] = sel.split(".");
    return (!tag || tag === this.tagName) && cls.every(c => this.classList.contains(c));
  }
  querySelectorAll(sel: string): El[] { return this.all().filter(e => e.matches(sel)); }
  querySelector(sel: string): El | null { return this.querySelectorAll(sel)[0] ?? null; }

  /** the tags of a piece of HTML as elements (classes and text kept, nothing else) */
  get innerHTML(): string { return this.html; }
  set innerHTML(html: string) {
    this.html = html;
    this.children = []; this.text = "";
    let at: El = this;
    for (const m of html.matchAll(/<(\/?)(\w+)([^>]*)>|([^<]+)/g)) {
      if (m[4] !== undefined) at.text += m[4];
      else if (m[1]) at = at.parent ?? this;
      else { const e = new El(m[2]!); e.className = /class="([^"]*)"/.exec(m[3] ?? "")?.[1] ?? ""; at.appendChild(e); at = e; }
    }
  }
}

/** Put a page in place: gives back the stage to build on, and `restore()`. */
export function installDom(dpr = 1): { stage: El; restore: () => void } {
  const G = globalThis as Record<string, unknown>, keys = ["document", "window", "Path2D", "devicePixelRatio", "requestAnimationFrame", "cancelAnimationFrame"];
  const old = new Map(keys.map(k => [k, G[k]]));
  G.document = { createElement: (tag: string) => new El(tag), body: new El("body"), pointerLockElement: null, addEventListener() {}, removeEventListener() {} };
  G.window = { addEventListener() {}, removeEventListener() {}, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (t: number) => clearTimeout(t), devicePixelRatio: dpr };
  G.Path2D = FakePath2D;
  G.devicePixelRatio = dpr;
  G.requestAnimationFrame = () => 0;
  G.cancelAnimationFrame = () => {};
  return { stage: new El("div"), restore: () => { for (const [k, v] of old) if (v === undefined) delete G[k]; else G[k] = v; } };
}

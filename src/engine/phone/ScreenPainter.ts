import * as THREE from "three";
import css from "./phone.css?raw";

/**
 * Paints the phone's screen (a page of HTML, `PhoneUI`) into a texture, so it's drawn on the 3D
 * phone itself, under its glass, lit and seen like the rest of the world.
 *
 * The page is laid out by the browser as usual (kept in place over the phone, invisible, so it can
 * still be clicked); each update copies it, with every element's current animated look (moving,
 * fading) written in, into an SVG picture, which the browser draws into a canvas. That's done a
 * few dozen times a second while the phone's out, one picture at a time.
 *
 * If the browser won't let the picture be used as a texture (Safari treats such pictures as from
 * elsewhere), `ok` turns false and the page is shown over the phone as it was.
 */
/** how long (s) after the page changes to keep painting it (its transitions last up to about this) */
const SETTLE = 0.6;

export class ScreenPainter {
  readonly canvas = document.createElement("canvas");
  readonly texture: THREE.CanvasTexture;
  /** the page can be painted into the texture */
  ok = true;
  /** a picture has been painted */
  painted = false;
  private readonly g: CanvasRenderingContext2D;
  private busy = false;
  private last = -1;
  /** repaint until then (s): something on the page changed, and its transitions may still be running */
  private until = Infinity;
  private watch: MutationObserver | null = null;
  private now = 0;
  /** the browser lets this canvas be read (checked on the first picture) */
  private checked = false;

  /** `el`: the page; `w` × `h` its size in CSS pixels; drawn `scale` times sharper */
  constructor(private readonly el: HTMLElement, private readonly w: number, private readonly h: number, private readonly scale = 2) {
    this.canvas.width = Math.round(w * this.scale);
    this.canvas.height = Math.round(h * this.scale);
    this.g = this.canvas.getContext("2d")!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
  }

  /**
   * Paint a new picture of the page if one's due: only while something on it is changing (and its
   * transitions run on, for `SETTLE` s after), at most `fps` a second. `now` in seconds.
   */
  update(now: number, fps = 30): void {
    this.now = now;
    if (!this.watch) {
      // anything changing on the page (a new screen, a press, the clock) asks for pictures for a while
      this.watch = new MutationObserver(() => { this.until = this.now + SETTLE; });
      this.watch.observe(this.el, { subtree: true, childList: true, attributes: true, characterData: true });
      this.until = now + SETTLE;
    }
    if (now > this.until && this.painted) return;
    if (!this.ok || this.busy || now - this.last < 1 / fps) return;
    this.last = now;
    this.busy = true;
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      try {
        this.g.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.g.drawImage(img, 0, 0, this.canvas.width, this.canvas.height);
        // (throws if the browser counts the picture as from elsewhere: then it can't be a texture).
        // Asked once only: reading pixels back makes the browser finish drawing there and then,
        // which costs 60+ ms a picture on a fast PC
        if (!this.checked) { this.g.getImageData(0, 0, 1, 1); this.checked = true; }
        this.texture.needsUpdate = true;
        this.painted = true;
      } catch {
        this.ok = false;
      }
      this.busy = false;
    };
    img.onerror = () => { this.busy = false; };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(this.picture());
  }

  /** The phone's away: stop watching the page (it's painted afresh next time). */
  sleep(): void {
    this.watch?.disconnect();
    this.watch = null;
  }

  /** The page as it looks now, as SVG. */
  private picture(): string {
    const copy = this.el.cloneNode(true) as HTMLElement;
    freeze(this.el, copy);
    const box = document.createElement("div");
    box.style.cssText = `width:${this.w}px;height:${this.h}px;overflow:hidden;`;
    const style = document.createElement("style");
    style.textContent = css;
    box.append(style, copy);
    const html = new XMLSerializer().serializeToString(box);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}"><foreignObject x="0" y="0" width="${this.w}" height="${this.h}">${html}</foreignObject></svg>`;
  }
}

/**
 * Write each element's current look (mid-transition or mid-animation) into the copy, and stop its
 * transitions and animations there (a picture would otherwise show where they start).
 */
function freeze(from: Element, to: Element): void {
  const cs = getComputedStyle(from);
  const s = (to as HTMLElement | SVGElement).style;
  if (s) {
    s.setProperty("transition", "none");
    s.setProperty("animation", "none");
    for (const p of ["transform", "opacity", "filter", "color", "background-color"]) s.setProperty(p, cs.getPropertyValue(p));
    if (from instanceof SVGElement) s.setProperty("stroke-dashoffset", cs.getPropertyValue("stroke-dashoffset"));
  }
  const a = from.children, b = to.children;
  for (let i = 0; i < a.length && i < b.length; i++) freeze(a[i]!, b[i]!);
}

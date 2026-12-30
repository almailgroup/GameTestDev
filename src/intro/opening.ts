import "./opening.css";
import { touchFirst } from "../engine/core/device";
import { lastStart, wantsReport } from "../engine/core/lastStart";
import type { EarthJob } from "./earth";
import { CLEAR, CUT, WAY } from "./flight";
import PICTURES from "./pictures.json";
import { nowMs, runEarth, type ToEarth } from "./run";

/**
 * What you see from the first moment: the Earth turning slowly with the sun on the Middle East, the game's name, and
 * what's being loaded. When the game's ready it falls onto Kuwait, and hands over in a cloud to the game's own
 * camera, which comes on down to the player (arrival.ts). A key, a click or a tap goes straight there.
 */
export class Opening {
  readonly el = document.createElement("div");
  /** what's being loaded, in words */
  readonly status = document.createElement("div");
  /** ms since 1970 when the fall began; 0: not yet */
  private fell = 0;
  /** something to be chosen first (online/welcome.ts): the Earth turns until then */
  gate: Promise<unknown> | null = null;
  /** how to play is chosen: the game isn't built until then. Building it stops the page for moments at a time, and a controller's button pressed in one of those is never seen */
  chosen: Promise<void> | null = null;
  private over = false;
  private failed = false;
  private tell: ((m: ToEarth) => void) | null = null;
  private worker: Worker | null = null;
  private readonly canvas = document.createElement("canvas");
  private readonly watch: ResizeObserver;
  private readonly bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  private readonly barWas = this.bar?.content ?? "";

  /** `?intro=0`, or a phone that closed the page on its last visit (lastStart.ts): straight into the game when it's ready */
  constructor(private readonly plain = new URLSearchParams(location.search).get("intro") === "0" || wantsReport() || (touchFirst() && lastStart().light)) {
    this.el.className = "opening";
    const words = document.createElement("div"), name = document.createElement("h1"), line = document.createElement("div"), skip = document.createElement("div");
    words.className = "op-words"; name.className = "op-name"; line.className = "op-line"; this.status.className = "op-status"; skip.className = "op-skip";
    const logo = document.createElement("img");
    logo.src = `${import.meta.env.BASE_URL}assets/ui/logo.webp`; logo.alt = "Nation 965"; logo.width = 1100; logo.height = 527; logo.draggable = false;
    name.append(logo);
    this.status.setAttribute("role", "status");
    this.status.textContent = "Loading…";
    skip.textContent = matchMedia("(pointer: coarse)").matches ? "Tap to skip" : "Press any key or button to skip";
    words.append(name, line, this.status);
    this.el.append(this.canvas, words, skip);
    document.body.append(this.el);
    if (this.bar) this.bar.content = "#000000";
    this.watch = new ResizeObserver(() => this.fit());
    if (!plain) this.begin();
    this.watch.observe(this.el);
  }

  private begin(): void {
    const url = (n: string) => new URL(`${import.meta.env.BASE_URL}assets/earth/${n}.webp`, document.baseURI).href;
    const small = Math.min(screen.width, screen.height) < 500;
    const job: EarthJob = {
      first: url("day-first"), day: url("day"), clouds: url("clouds"), night: url("night"), lat: PICTURES.lat, lon: PICTURES.lon, most: small ? 2048 : 4096,
      near: PICTURES.near.map(n => ({ url: url(n.name), west: n.west, south: n.south, size: n.size })),
    };
    const say = (what: "shown" | "failed") => { if (what === "shown") this.el.classList.add("shown"); else this.failed = true; };
    try {
      const off = this.canvas.transferControlToOffscreen(), w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
      w.onmessage = e => say(e.data as "shown" | "failed");
      w.onerror = () => say("failed");
      w.postMessage({ canvas: off, job }, [off]);
      this.worker = w;
      this.tell = m => w.postMessage(m);
    } catch {
      // (no worker may draw here: on the page itself, unless its canvas is given away already)
      try { this.tell = runEarth(this.canvas, job, say); } catch { this.failed = true; }
    }
  }

  private fit(): void {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    // (as sharp as the screen, up to about three million pixels)
    const k = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3e6 / Math.max(1, w * h)));
    this.tell?.({ size: [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))] });
  }

  /** let it turn (it holds still while the screen's own speed is measured) */
  turn(): void { this.tell?.({ run: true }); }

  /** there's an Earth to fall to (else the game's picture just fades in) */
  get earthly(): boolean { return this.el.classList.contains("shown") && !this.failed && !this.plain; }
  /** it's still in front of the game */
  get up(): boolean { return !this.over; }
  /** how far into the way down, s (negative: waiting) */
  get t(): number { return this.fell ? (nowMs() - this.fell) / 1000 : -1; }
  /** nothing of the game can be seen (it's drawn just before it is, and only once the cloud's full: its first picture may take a moment) */
  get covers(): boolean { return !this.over && this.t < CUT - 0.14; }

  /** down it goes: resolves when the way down is done, or skipped */
  fall(onSkip: () => void): Promise<void> {
    return new Promise(done => {
      this.fell = nowMs();
      this.tell?.({ fall: this.fell });
      this.el.classList.add("falling");
      let skipped = false;
      const skip = (e: Event) => {
        e.preventDefault(); e.stopImmediatePropagation();
        if (skipped) return;
        skipped = true;
        onSkip();
        stop();
        void this.fade(350).then(done);
      };
      const pads = () => { if (navigator.getGamepads?.().some(p => p?.buttons.some(b => b.pressed))) skip(new Event("pad")); };
      const stop = () => { for (const k of ["keydown", "pointerdown"]) window.removeEventListener(k, skip, true); cancelAnimationFrame(frame); };
      let frame = 0;
      const each = () => {
        const t = this.t;
        this.canvas.style.transition = "none";
        this.el.style.background = "none";
        // (from the middle of the cloud on it's only cloud, see-through where there's none)
        this.canvas.style.opacity = t < CLEAR ? "1" : "0";
        if (t >= WAY) { stop(); this.close(); done(); return; }
        frame = requestAnimationFrame(each);
        pads();
      };
      for (const k of ["keydown", "pointerdown"]) window.addEventListener(k, skip, true);
      frame = requestAnimationFrame(each);
    });
  }

  /** just away with it, over `ms` */
  async fade(ms = 700): Promise<void> {
    this.el.style.transition = `opacity ${ms}ms`;
    this.el.style.pointerEvents = "none";
    this.el.style.opacity = "0";
    this.over = true;
    await new Promise(r => setTimeout(r, ms));
    this.close();
  }

  private close(): void {
    this.over = true;
    this.watch.disconnect();
    this.tell?.({ stop: true });
    const w = this.worker;
    // (time for it to give the graphics card's memory back)
    if (w) setTimeout(() => w.terminate(), 300);
    this.tell = null; this.worker = null;
    this.el.remove();
    if (this.bar) this.bar.content = this.barWas;
  }

  /** it couldn't load: say so, over the still Earth */
  trouble(text: string): void {
    this.status.textContent = text;
    this.el.classList.add("trouble");
    if (!this.el.isConnected) document.body.append(this.el);
  }
}

/** the page's one opening: it's up before anything of the game has been fetched (boot.ts) */
export const opening = new Opening();

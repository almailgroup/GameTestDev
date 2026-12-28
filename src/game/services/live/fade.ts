/** The dark between two places: the picture goes, where you're off to is written up, and it comes back once you're there. */
export class Fade {
  private readonly el = document.createElement("div");
  private readonly name = document.createElement("div");
  private run = 0;
  constructor(stage: HTMLElement) {
    this.el.className = "service-fade";
    this.el.style.cssText = "position:absolute;inset:0;z-index:40;background:#0b0d10;opacity:0;pointer-events:none;transition:opacity .38s ease;display:flex;align-items:center;justify-content:center";
    this.name.style.cssText = "color:#f4efe4;font:500 26px/1.3 system-ui,sans-serif;letter-spacing:.01em;text-align:center;padding:0 8vw";
    this.el.append(this.name);
    this.el.hidden = true;
    stage.append(this.el);
  }
  get on(): boolean { return this.run > 0; }

  /** Dark (at once, or by degrees), `there` while it is, and back when that's done; never for longer than `most` ms. */
  async through(name: string, at: boolean, there: () => Promise<void>, most = 25_000): Promise<void> {
    const mine = ++this.run, wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms)), s = this.el.style;
    this.name.textContent = name;
    this.name.dir = "auto";
    this.el.hidden = false;
    void this.el.offsetWidth;
    if (at) { s.transition = "none"; s.opacity = "1"; void this.el.offsetWidth; s.transition = "opacity .38s ease"; } else { s.opacity = "1"; await wait(400); }
    const t0 = performance.now();
    try { await Promise.race([there(), wait(most)]); } catch (e) { console.warn("services: getting there", e); }
    await wait(Math.max(250, 1100 - (performance.now() - t0)));
    if (mine !== this.run) return;
    s.opacity = "0";
    await wait(400);
    if (mine === this.run) { this.el.hidden = true; this.run = 0; }
  }
}

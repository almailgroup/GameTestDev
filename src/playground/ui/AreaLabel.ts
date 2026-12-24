/**
 * The name of the area you've come into, in English and Arabic, over the mini map for a few seconds:
 * said once you're properly in it (not flickering along a border), and not again until you've been
 * somewhere else.
 */
export interface AreaNamed { en: string; ar: string }

/** you've been in it this long before it's said, and it stays this long, s */
export const SETTLED = 1.6, STAYS = 4.5;

/** when to say what (pure): told where you are each frame, it says the area to show, or null */
export class AreaCall {
  private said = "";
  private next = "";
  private held = 0;
  private left = 0;
  private now: AreaNamed | null = null;
  tick(dt: number, at: AreaNamed | null): AreaNamed | null {
    const en = at?.en ?? "";
    if (en !== this.next) { this.next = en; this.held = 0; }
    this.held += dt;
    this.left = Math.max(0, this.left - dt);
    if (en && en !== this.said && this.held >= SETTLED) { this.said = en; this.now = at; this.left = STAYS; }
    return this.left > 0 ? this.now : null;
  }
}

export class AreaLabel {
  readonly el = document.createElement("div");
  private readonly en = document.createElement("b");
  private readonly ar = document.createElement("span");
  private readonly call = new AreaCall();
  private shown: AreaNamed | null = null;
  constructor(stage: HTMLElement) {
    this.el.className = "area-name";
    this.el.setAttribute("role", "status");
    this.ar.lang = "ar"; this.ar.dir = "rtl";
    this.el.append(this.en, this.ar);
    stage.append(this.el);
  }
  /** `at`: the area you're in; `on`: wanted, and nothing over the view. */
  update(dt: number, at: AreaNamed | null, on: boolean): void {
    const say = this.call.tick(dt, at), show = on ? say : null;
    if (show === this.shown) return;
    this.shown = show;
    if (show) { this.en.textContent = show.en; this.ar.textContent = show.ar; }
    this.el.classList.toggle("show", !!show);
  }
}

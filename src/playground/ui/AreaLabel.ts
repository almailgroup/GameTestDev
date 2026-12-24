/**
 * The bar over the mini map with the name of the area or the street you've come into, in English and
 * Arabic: it fades in once you're properly there (not flickering along a border, nor for every street
 * you cross), stays a few seconds and fades out. An area and a street come into together are said one
 * after the other, the area first; what you've left again by then isn't said.
 */
export interface Named { en: string; ar: string }

/** you've been in the area, or on the street, this long before it's said; a name stays this long, or this long when another's waiting; the bar takes this long to fade out, s */
export const SETTLED = 1.6, ON_STREET = 1, STAYS = 4, WAITED_FOR = 2.2, FADE = 0.45;

/** one kind of place: which you're in, and whether it's yet to be said */
class Place {
  private said = "";
  private next = "";
  private held = 0;
  constructor(private readonly settled: number) {}
  /** where you are now: the name to say, if it's one that hasn't been */
  tick(dt: number, at: Named | null): Named | null {
    const en = at?.en ?? "";
    if (en !== this.next) { this.next = en; this.held = 0; }
    this.held += dt;
    return at && en && en !== this.said && this.held >= this.settled ? at : null;
  }
  say(n: Named): void { this.said = n.en; }
}

/** what the bar says and whether it's showing (pure): told where you are each frame */
export class NameCall {
  private readonly area = new Place(SETTLED);
  private readonly street = new Place(ON_STREET);
  /** the name on the bar (it's still there while the bar fades out) */
  name: Named | null = null;
  shown = false;
  private t = FADE;
  tick(dt: number, area: Named | null, street: Named | null): void {
    const a = this.area.tick(dt, area), s = this.street.tick(dt, street), next = a ?? s;
    this.t += dt;
    if (this.shown) {
      if (this.t >= (next ? WAITED_FOR : STAYS)) { this.shown = false; this.t = 0; }
    } else if (next && this.t >= FADE) {
      (next === a ? this.area : this.street).say(next);
      this.name = next; this.shown = true; this.t = 0;
    }
  }
}

export class AreaLabel {
  readonly el = document.createElement("div");
  private readonly en = document.createElement("b");
  private readonly ar = document.createElement("span");
  private readonly call = new NameCall();
  private name: Named | null = null;
  private shown = false;
  private over = true;
  /** put it in after the mini map: the styles stand it on that */
  constructor(stage: HTMLElement) {
    this.el.className = "area-name";
    this.el.setAttribute("role", "status");
    this.ar.lang = "ar"; this.ar.dir = "rtl";
    this.el.append(this.en, this.ar);
    stage.append(this.el);
  }
  /** `area`, `street`: where you are; `on`: wanted, and nothing over the view; `map`: the mini map's showing. */
  update(dt: number, area: Named | null, street: Named | null, on: boolean, map = true): void {
    if (map !== this.over) this.el.classList.toggle("alone", !(this.over = map));
    if (on) this.call.tick(dt, area, street);
    const { name } = this.call, show = on && this.call.shown;
    if (name !== this.name && show) {
      this.name = name;
      this.en.textContent = name!.en;
      this.ar.textContent = name!.ar;
      this.ar.hidden = !name!.ar;
    }
    if (show !== this.shown) this.el.classList.toggle("show", this.shown = show);
  }
}

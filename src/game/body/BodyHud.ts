import { type Pocket, type PocketId, POCKETS } from "./pocket";
import { HOT, HUNGRY, THIRSTY, type Vitals } from "./vitals";

/** What's shown of the body: a thin bar for each thing only while it has something to say, and the pockets' wheel while it's held. */
const svg = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICONS = {
  breath: svg('<path d="M12 5v7M12 12c-1.6 0-2.6 1.4-4 1.8-2 .6-3 2-3 4 0 1.3 1 2.2 2.4 2.2 2.8 0 4.6-1.6 4.6-4.400M12 12c1.6 0 2.6 1.4 4 1.8 2 .6 3 2 3 4 0 1.3-1 2.2-2.4 2.2-2.8 0-4.6-1.6-4.6-4.4"/>'),
  water: svg('<path d="M12 4c3.5 4.2 5.5 7 5.5 9.800a5.5 5.5 0 0 1-11 0C6.5 11 8.5 8.2 12 4z"/>'),
  food: svg('<path d="M4.5 12h15a7.5 7.5 0 0 1-15 0zM9 8.500c0-1.5 1-1.5 1-3M14 8.500c0-1.5 1-1.5 1-3"/>'),
  heat: svg('<circle cx="12" cy="12" r="4"/><path d="M12 3.500v2M12 18.500v2M3.5 12h2M18.5 12h2M6 6l1.4 1.400M16.6 16.6 18 18M18 6l-1.4 1.400M7.4 16.6 6 18"/>'),
  health: svg('<path d="M12 19.500C7 16 4.5 13 4.5 9.800A3.8 3.8 0 0 1 12 8.500a3.8 3.8 0 0 1 7.5 1.300C19.5 13 17 16 12 19.500z"/>'),
  snack: svg('<path d="M6 19 15 6.500a3 3 0 0 1 4.5 3.700L8.5 20.500zM9.5 14l3 3.3"/>'),
  plaster: svg('<rect x="3.5" y="8.5" width="17" height="7" rx="3.5" transform="rotate(-35 12 12)"/><path d="M11 10.500l2.5 3"/>'),
  cap: svg('<path d="M4 15a7.5 7.5 0 0 1 14.5-2.500c2 .3 3 1.2 3 2.500zM4 15h17.5"/>'),
};
const NAMES: Record<PocketId, string> = { water: "Water", snack: "Snack", plaster: "Bandage", cap: "Cap" };
type Bar = "health" | "breath" | "heat" | "water" | "food";
const BARS: readonly Bar[] = ["health", "breath", "heat", "water", "food"];

export class BodyHud {
  private readonly bars = document.createElement("div");
  private readonly wheel = document.createElement("div");
  private readonly rows = {} as Record<Bar, { el: HTMLElement; fill: HTMLElement; at: number; on: boolean }>;
  private readonly slots: HTMLButtonElement[] = [];
  private drawn = "";

  constructor(stage: HTMLElement, choose: (id: PocketId) => void) {
    this.bars.className = "body-bars";
    this.bars.setAttribute("aria-hidden", "true");
    for (const b of BARS) {
      const el = document.createElement("div"), track = document.createElement("i"), fill = document.createElement("b");
      el.className = `bb-${b}`;
      el.innerHTML = ICONS[b];
      track.append(fill); el.append(track); this.bars.append(el);
      this.rows[b] = { el, fill, at: -1, on: false };
    }
    this.wheel.className = "pocket-wheel";
    this.wheel.hidden = true;
    POCKETS.forEach((id, i) => {
      const s = document.createElement("button");
      s.type = "button"; s.className = `pw-${i}`; s.setAttribute("aria-label", NAMES[id]);
      s.innerHTML = `${ICONS[id]}<em></em>`;
      s.addEventListener("click", () => choose(id));
      this.slots.push(s); this.wheel.append(s);
    });
    const name = document.createElement("span");
    this.wheel.append(name);
    stage.append(this.bars, this.wheel);
  }

  /** the bars are wanted (a setting) */
  wanted = true;

  draw(v: Vitals, p: Pocket, show: boolean, picked: PocketId | null): void {
    const seen = show && this.wanted;
    if (this.bars.hidden === seen) this.bars.hidden = !seen;
    const s = v.s;
    if (seen) for (const b of BARS) {
      const r = this.rows[b], at = Math.round(s[b]);
      // (there's nothing to say of a body that's well)
      const on = b === "health" ? at < 100 : b === "breath" ? at < v.most - 1 : b === "heat" ? at > 20 : b === "water" ? at < 45 : at < 35;
      if (r.on !== on) { r.on = on; r.el.classList.toggle("on", on); }
      if (r.at !== at) { r.at = at; r.fill.style.transform = `scaleX(${at / 100})`; r.el.classList.toggle("low", b === "heat" ? at > HOT : b === "breath" ? v.blown : at < (b === "water" ? THIRSTY : b === "food" ? HUNGRY : 35)); }
    }
    const key = picked && show ? `${picked}|${POCKETS.map(k => p.has(k)).join()}|${p.s.shaded}` : "";
    if (key === this.drawn) return;
    this.drawn = key;
    this.wheel.hidden = !key;
    if (!key) return;
    POCKETS.forEach((id, i) => { const el = this.slots[i]!; el.classList.toggle("on", id === picked); el.classList.toggle("none", !p.has(id)); el.lastElementChild!.textContent = id === "cap" ? (p.s.shaded ? "on" : "") : String(p.has(id)); });
    this.wheel.lastElementChild!.textContent = NAMES[picked!];
  }
}

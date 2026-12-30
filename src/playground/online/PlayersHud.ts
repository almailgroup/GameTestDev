import type { OnlineSession } from "./session";

export interface Listed { name: string; ping: number; /** m from you (null: not known yet) */ far: number | null; you?: boolean }
/** good, fair, poor */
export const pingClass = (ms: number): string => (ms < 90 ? "good" : ms < 180 ? "fair" : "poor");
const make = (tag: string, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const away = (m: number | null) => m === null ? "" : m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`;

/** Everybody in the session: their names, how far off they are, their pings. */
export function playersCard(all: readonly Listed[], most: number): HTMLElement {
  const e = make("section", "players-card"), head = make("header"); head.append(make("strong", "", "Players online"), make("span", "", `${all.length} of ${most}`)); e.append(head);
  for (const p of all) { const row = make("p", p.you ? "you" : ""), [name, tag] = p.name.split("#"), who = make("b", "", name); if (tag) who.append(make("em", "", `#${tag}`)); row.append(who, make("small", "", p.you ? "You" : away(p.far)), make("span", `ping ${pingClass(p.ping)}`, `${Math.round(p.ping)} ms`)); e.append(row); }
  return e;
}

/** In the corner of the screen all the while: your ping and how many are in; pressed (or 0), who they are. */
export class PlayersHud {
  readonly el = make("div", "online-hud"); private readonly chip = make("button", "online-chip") as HTMLButtonElement; private readonly list = make("div", "online-list"); private open = false; private words = ""; private next = 0;
  constructor(stage: HTMLElement, private readonly session: OnlineSession, private readonly all: () => Listed[]) {
    this.chip.type = "button"; this.chip.tabIndex = -1; this.chip.title = "Players online (0)"; this.chip.addEventListener("click", () => this.toggle()); this.chip.addEventListener("mousedown", e => e.preventDefault()); this.list.hidden = true; this.el.append(this.chip, this.list); stage.append(this.el);
  }
  toggle(): void { this.open = !this.open; this.list.hidden = !this.open; this.next = 0; }
  update(hidden: boolean): void {
    this.el.hidden = hidden; if (hidden) return; const s = this.session, now = performance.now();
    const words = s.where === "in" ? `${s.ping ? `${Math.round(s.ping)} ms` : "…"}  ·  ${s.mates.size + 1}/${s.most}` : s.where === "joining" ? "Joining…" : s.where === "lost" ? "Joining again…" : "Offline";
    if (words !== this.words) { this.chip.textContent = this.words = words; this.chip.dataset.ping = s.where !== "in" ? "off" : pingClass(s.ping); }
    if (this.open && now > this.next) { this.next = now + 500; this.list.replaceChildren(playersCard(this.all(), s.most)); }
  }
}

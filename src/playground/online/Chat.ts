/**
 * What the players write to each other (T): plain small words at the left of the picture, half-way up, each gone a minute after it came.
 * Written on a keyboard, a phone's own, or with a controller on the letters shown.
 */
import "./chat.css";
import type { Input } from "../../engine/core/Input";
import { DOES, LETTERS, stepKey } from "./AccountForm";

/** how long a line stays, s; how many at once; how long one may be */
export const STAYS = 60, MOST = 8, LONG = 140;
/** what may be shown of what somebody's written: one line of it, nothing that isn't writing */
export const clean = (v: unknown): string => (typeof v === "string" ? v.replace(/[\p{C}\p{Zl}\p{Zp}]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, LONG) : "");
interface Line { e: HTMLElement; until: number }

export class Chat {
  readonly el = document.createElement("div"); private readonly lines = document.createElement("div"); private readonly row = document.createElement("form"); private readonly box = document.createElement("input"); private readonly hint = document.createElement("small"); private readonly button = document.createElement("button");
  private all: Line[] = []; private now = 0; open = false; private readonly said = new Map<number, number[]>(); private keys: HTMLButtonElement[][] = []; private board: HTMLElement | null = null; private at: [number, number] = [1, 0]; private big = false;
  constructor(stage: HTMLElement, private readonly input: Input, private readonly o: { name(): string; ready(): boolean; send(text: string): void; say(t: string): void }) {
    this.el.className = "chat"; this.lines.className = "chat-lines"; this.lines.setAttribute("role", "log"); this.row.className = "chat-row"; this.row.hidden = true; const { box } = this; box.type = "text"; box.maxLength = LONG; box.placeholder = "Message"; box.autocomplete = "off"; box.enterKeyHint = "send"; box.setAttribute("aria-label", "Message to everybody"); this.row.append(box, this.hint);
    this.button.type = "button"; this.button.className = "chat-open"; this.button.tabIndex = -1; this.button.textContent = "Chat"; this.button.addEventListener("click", () => this.start()); this.el.append(this.lines, this.row, this.button); stage.append(this.el);
    this.row.addEventListener("submit", e => { e.preventDefault(); this.send(); }); box.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); this.close(); } }); box.addEventListener("blur", () => { if (this.open && !this.board) this.close(); });
    for (const t of ["pointerdown", "mousedown", "touchstart"] as const) this.row.addEventListener(t, e => e.stopPropagation(), { passive: true });
  }
  /** to write something */
  start(): void {
    if (this.open) return; if (!this.o.ready()) return this.o.say("You're not in the session yet"); this.open = true; this.row.hidden = false; this.box.value = ""; document.exitPointerLock?.(); this.input.hush();
    if (this.input.lastDevice === "controller") this.letters(); else { this.hint.textContent = this.input.lastDevice === "touch" ? "" : "Enter sends, Esc closes"; this.box.focus(); }
  }
  close(): void { if (!this.open) return; this.open = false; this.row.hidden = true; this.board?.remove(); this.board = null; this.box.blur(); }
  private send(): void { const t = clean(this.box.value); if (t) { if (!this.may(0, 6)) return this.o.say("Not so fast. Wait a moment"); this.o.send(t); this.line(this.o.name(), t, true); } this.close(); }
  /** no more than so many from one of them in ten seconds */
  private may(id: number, most: number): boolean { const q = (this.said.get(id) ?? []).filter(t => this.now - t < 10); if (q.length >= most) return false; q.push(this.now); this.said.set(id, q); return true; }
  /** one of the others has written */
  heard(from: { id: number; name: string } | null, text: unknown): void { const t = clean(text); if (from && t && this.may(from.id, 8)) this.line(from.name, t, false); }
  private line(name: string, text: string, you: boolean): void {
    const e = document.createElement("p"), b = document.createElement("b"); b.textContent = `${name.split("#")[0]}: `; if (you) e.className = "you"; e.append(b, text); this.lines.append(e); this.all.push({ e, until: this.now + STAYS }); while (this.all.length > MOST) this.all.shift()!.e.remove();
  }
  update(dt: number, hidden: boolean): void {
    this.now += dt; this.el.hidden = hidden; if (hidden) this.close(); while (this.all.length && this.now >= this.all[0]!.until) this.all.shift()!.e.remove(); for (const l of this.all) if (this.now > l.until - 1) l.e.classList.add("going");
    this.button.hidden = this.open; if (this.board) this.spell(dt);
  }

  // ---- with a controller ----
  private letters(): void {
    this.hint.textContent = "Menu sends, B closes"; this.at = [1, 0]; this.big = false; const el = this.board = document.createElement("div"); el.className = "chat-board";
    this.keys = [...LETTERS.map(r => [...r]), DOES.map(d => (d === "Done" ? "Send" : d))].map((r, y) => r.map((c, x) => { const b = document.createElement("button"); b.type = "button"; b.tabIndex = -1; b.textContent = c; if (y === LETTERS.length) b.className = "wide"; b.addEventListener("click", () => { this.at = [y, x]; this.hit(); }); el.append(b); return b; })); this.row.append(el); this.lit();
  }
  private spell(dt: number): void {
    const { input, box } = this, n = input.nav(dt); if (n.back) return this.close(); if (input.padTapped("Menu")) return this.send(); if (input.padTapped("X")) box.value = box.value.slice(0, -1); if (input.padTapped("Y")) { this.big = !this.big; this.lit(); }
    if (n.dx || n.dy) { this.at = stepKey(...this.at, n.dx, n.dy); this.lit(); } if (n.select) this.hit();
  }
  private hit(): void {
    const [y, x] = this.at, { box } = this, does = y === LETTERS.length ? DOES[x]! : null; if (does === "Done") return this.send(); if (does === "Shift") this.big = !this.big; else if (does === "Delete") box.value = box.value.slice(0, -1); else if (box.value.length < LONG) box.value += does === "Space" ? " " : this.big ? LETTERS[y]![x]!.toUpperCase() : LETTERS[y]![x]!; box.scrollLeft = box.scrollWidth; this.lit();
  }
  private lit(): void { this.keys.forEach((r, y) => r.forEach((k, x) => { k.classList.toggle("on", y === this.at[0] && x === this.at[1]); if (y < LETTERS.length) k.textContent = this.big ? LETTERS[y]![x]!.toUpperCase() : LETTERS[y]![x]!; })); }
}

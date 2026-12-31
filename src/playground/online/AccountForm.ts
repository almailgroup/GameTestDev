import "./accountForm.css";
import type { Input } from "../../engine/core/Input";
import { keysHtml } from "../ui/notices";
import type { Outcome } from "./account";

/** One field of a form. */
export interface Field { id: string; label: string; type: "text" | "email" | "password"; fill: AutoFill; hint?: string; value?: string }
export interface Asked {
  title: string;
  /** said large, under the title (whose account it is) */
  big?: string;
  say?: string;
  /** more to see, under that */
  body?: () => HTMLElement;
  fields: readonly Field[];
  go: string;
  run: (v: Record<string, string>) => Promise<Outcome>;
  /** other ways on, in place of Cancel: one of them has to be chosen */
  others?: readonly { label: string; act: () => void; danger?: boolean }[];
  /** Esc or B does this, where there are others */
  back?: () => void;
  /** once it's shut */
  after?: () => void;
}

/** the letters a controller writes with: ten to a row, then what the keyboard itself does */
export const LETTERS = ["1234567890", "qwertyuiop", "asdfghjkl#", "zxcvbnm.-_", "@!?$%&*+=/"].map(r => [...r]);
export const DOES = ["Shift", "Space", "Delete", "Done"] as const;
/** the key `dx`, `dy` on from one (the last row's four are wider: the nearest under it) */
export function stepKey(row: number, col: number, dx: number, dy: number): [number, number] {
  const last = LETTERS.length, wide = (r: number) => (r === last ? DOES.length : 10), to = (row + dy + last + 1) % (last + 1);
  if (dy && (to === last) !== (row === last)) col = to === last ? Math.floor(col * DOES.length / 10) : Math.floor((col + 0.5) * 10 / DOES.length);
  return [to, (col + dx + wide(to)) % wide(to)];
}

/**
 * A small form over the menu, for an account: typed on a keyboard, a phone's own, or letter by letter
 * with a controller. While it's open it has the menu's controls.
 */
export class AccountForm {
  readonly el = document.createElement("div");
  private asked: Asked | null = null;
  private busy = false;
  private done = false;
  private fields: HTMLInputElement[] = [];
  private stops: HTMLElement[] = [];
  private at = 0;
  private word: HTMLElement | null = null;
  private board: { el: HTMLElement; keys: HTMLButtonElement[][]; row: number; col: number; big: boolean; into: HTMLInputElement } | null = null;
  private hints: HTMLElement | null = null;
  private hinted = "";
  private turn = 0;

  constructor(private readonly input: Input) {
    this.el.className = "acct";
    this.el.hidden = true;
    // (typing is the form's: none of it reaches the game's keys)
    this.el.addEventListener("keydown", e => this.key(e));
    this.el.addEventListener("pointerdown", e => { if (e.target === this.el) this.leave(); });
  }

  get open(): boolean { return !!this.asked; }

  show(a: Asked): void {
    this.asked = a;
    this.busy = this.done = false;
    this.board = null;
    this.hinted = "";
    this.turn++;
    const f = document.createElement("form"), h = document.createElement("h2");
    f.noValidate = true;
    f.setAttribute("role", "dialog");
    f.setAttribute("aria-label", a.title);
    h.textContent = a.title;
    f.append(h);
    if (a.big) { const b = document.createElement("p"); b.className = "acct-big"; b.textContent = a.big; f.append(b); }
    if (a.say) { const p = document.createElement("p"); p.textContent = a.say; f.append(p); }
    if (a.body) f.append(a.body());
    this.fields = a.fields.map(d => {
      const l = document.createElement("label"), s = document.createElement("span"), i = document.createElement("input");
      s.textContent = d.label;
      i.type = d.type; i.name = d.id; i.autocomplete = d.fill; i.value = d.value ?? ""; i.spellcheck = false; i.maxLength = 200;
      i.setAttribute("autocapitalize", "none"); i.setAttribute("autocorrect", "off");
      l.append(s, i);
      if (d.hint) { const t = document.createElement("small"); t.textContent = d.hint; l.append(t); }
      f.append(l);
      return i;
    });
    this.word = document.createElement("p");
    this.word.className = "acct-word";
    this.word.setAttribute("role", "status");
    const row = document.createElement("div"), go = document.createElement("button"), backs = (a.others ?? [{ label: "Cancel", act: () => this.close(), danger: false }]).map(o => {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = o.label;
      if (o.danger) b.className = "danger";
      b.addEventListener("click", o.act);
      return b;
    });
    row.className = `acct-row${backs.length > 2 ? " many" : ""}`;
    go.type = "submit"; go.textContent = a.go; go.className = "acct-go";
    row.append(go, ...backs);
    this.hints = document.createElement("footer");
    f.append(this.word, row, this.hints);
    f.addEventListener("submit", e => { e.preventDefault(); void this.send(); });
    this.stops = [...this.fields, go, ...backs];
    this.stops.forEach((s, i) => s.addEventListener("focus", () => { this.at = i; this.mark(); }));
    this.el.replaceChildren(f);
    this.el.hidden = false;
    this.pick(0);
  }

  /** Esc, B or a press beside it: away with it, where it needn't be answered */
  private leave(): void { if (this.asked?.back) this.asked.back(); else if (!this.asked?.others) this.close(); }

  close(): void {
    const after = this.asked?.after;
    if (!this.asked) return;
    this.asked = null;
    this.turn++;
    (document.activeElement as HTMLElement | null)?.blur?.();
    // (no password is left behind in the page)
    this.fields = []; this.stops = []; this.board = null;
    this.el.replaceChildren();
    this.el.hidden = true;
    after?.();
  }

  /** Once a frame while it's open: the controller, and keys pressed with nothing of the form's in hand. */
  update(dt: number): void {
    const n = this.input.nav(dt), pad = this.input.lastDevice === "controller";
    this.hint(pad);
    if (this.board) { this.write(n); return; }
    if (n.back) { this.leave(); return; }
    if (n.dy || n.dx) this.pick((this.at + (n.dy || n.dx) + this.stops.length) % this.stops.length);
    if (!n.select) return;
    const s = this.stops[this.at];
    if (s instanceof HTMLInputElement) { if (pad) this.spell(s); else s.focus(); } else s?.click();
  }

  private pick(i: number): void {
    this.at = i;
    // (a controller writes with the letters shown here: a phone's own keyboard stays down)
    if (this.input.lastDevice !== "controller") this.stops[i]?.focus(); else (document.activeElement as HTMLElement | null)?.blur?.();
    this.mark();
  }
  private mark(): void { this.stops.forEach((s, i) => s.classList.toggle("on", i === this.at)); this.stops[this.at]?.scrollIntoView?.({ block: "nearest" }); }

  private key(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) { e.stopPropagation(); return; }
    e.stopPropagation();
    if (e.code === "Escape") { e.preventDefault(); if (this.board) this.shut(); else this.leave(); }
    else if (e.code === "ArrowDown" || e.code === "ArrowUp") { e.preventDefault(); this.pick((this.at + (e.code === "ArrowDown" ? 1 : -1) + this.stops.length) % this.stops.length); }
    // (the press that opened this, still held)
    else if (e.repeat && e.key === "Enter") e.preventDefault();
  }

  private async send(): Promise<void> {
    const a = this.asked;
    if (!a || this.busy) return;
    if (this.done) { this.close(); return; }
    const v = Object.fromEntries(this.fields.map(f => [f.name, f.value])), empty = this.fields.findIndex(f => !f.value.trim());
    if (empty >= 0) { this.tell(`Fill in: ${a.fields[empty]!.label}`, true); this.pick(empty); return; }
    const turn = this.turn;
    this.busy = true;
    this.el.classList.add("busy");
    this.tell("One moment…", false);
    const r = await a.run(v).catch((): Outcome => ({ ok: false, why: "Something went wrong. Try again." }));
    this.el.classList.remove("busy");
    if (turn !== this.turn) return;
    this.busy = false;
    if (!r.ok) { this.tell(r.why, true); return; }
    if (!r.tell) { this.close(); return; }
    // (what there is to read stays until it's been read)
    this.done = true;
    for (const f of this.fields) { f.value = ""; f.closest("label")?.remove(); }
    this.fields = [];
    const [go, ...backs] = this.stops.filter(s => !(s instanceof HTMLInputElement)) as [HTMLElement, ...HTMLElement[]];
    go.textContent = "OK";
    for (const b of backs) b.remove();
    this.stops = [go];
    this.tell(r.tell, false);
    this.pick(0);
  }
  private tell(t: string, bad: boolean): void { if (this.word) { this.word.textContent = t; this.word.classList.toggle("bad", bad); } }

  // ---- letters for a controller ----------------------------------------------------------------------

  private spell(into: HTMLInputElement): void {
    const el = document.createElement("div"), all = [...LETTERS.map(r => [...r]), [...DOES]];
    el.className = "acct-board";
    const keys = all.map((r, y) => r.map((c, x) => {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = c; b.tabIndex = -1;
      if (y === LETTERS.length) b.className = "wide";
      b.addEventListener("click", () => { if (this.board) { this.board.row = y; this.board.col = x; this.hit(); } });
      el.append(b);
      return b;
    }));
    into.closest("label")!.append(el);
    this.board = { el, keys, row: 1, col: 0, big: false, into };
    this.lit();
    el.scrollIntoView?.({ block: "nearest" });
  }
  private shut(): void { this.board?.el.remove(); this.board = null; this.mark(); }
  private lit(): void {
    const b = this.board!;
    b.keys.forEach((r, y) => r.forEach((k, x) => { k.classList.toggle("on", y === b.row && x === b.col); if (y < LETTERS.length) k.textContent = b.big ? LETTERS[y]![x]!.toUpperCase() : LETTERS[y]![x]!; else if (x === 0) k.classList.toggle("held", b.big); }));
  }
  private write(n: { dx: number; dy: number; select: boolean; back: boolean }): void {
    const b = this.board!;
    if (n.back) { this.shut(); return; }
    if (this.input.padTapped("X")) b.into.value = b.into.value.slice(0, -1);
    if (this.input.padTapped("Y")) { b.big = !b.big; this.lit(); }
    if (n.dx || n.dy) { [b.row, b.col] = stepKey(b.row, b.col, n.dx, n.dy); this.lit(); }
    if (n.select) this.hit();
  }
  private hit(): void {
    const b = this.board!, i = b.into, what = b.row === LETTERS.length ? DOES[b.col]! : null;
    if (what === "Shift") b.big = !b.big;
    else if (what === "Delete") i.value = i.value.slice(0, -1);
    else if (what === "Done") { this.shut(); this.pick(Math.min(this.at + 1, this.stops.length - 1)); return; }
    else if (i.value.length < 200) i.value += what === "Space" ? " " : b.big ? LETTERS[b.row]![b.col]!.toUpperCase() : LETTERS[b.row]![b.col]!;
    this.lit();
  }

  private hint(pad: boolean): void {
    const key = `${pad}|${!!this.board}|${this.input.padId}`;
    if (!this.hints || key === this.hinted) return;
    this.hinted = key;
    this.hints.hidden = !pad;
    const list: [string, string][] = this.board ? [["A", "Write"], ["X", "Delete"], ["Y", "Capitals"], ["B", "Done"]] : [["A", "Select"], ...(this.asked?.others && !this.asked.back ? [] : [["B", this.asked?.back ? "Back" : "Cancel"]] as [string, string][])];
    this.hints.innerHTML = list.map(([k, w]) => `<span>${w} ${keysHtml([k], "controller", this.input.padId)}</span>`).join("");
  }
}

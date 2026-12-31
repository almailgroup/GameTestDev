/**
 * The launch panel: the Patriots' drill at your own word. Which launcher, how many missiles, how often the drill comes by itself; a small
 * grey box at the side with the game going on behind it (Y), and the same in the menu. The missiles go where the drill's go: empty sky over
 * empty desert.
 */
import { rng } from "../../kit/Kit";
import type { Launch } from "./drill";
import { DRILL_EVERY, LAUNCHERS, meeting, PLAN } from "./drill";
import type { PatriotDrill } from "./PatriotDrill";
import type { Entry } from "../../../playground/ui/menuModel";

export type Said = "ok" | "far";
/** what the drill by itself can be set to, s (0: off) */
export const EVERY = [0, 180, 600, 1800, 3600] as const;
export const everyName = (s: number): string => (!s ? "Off" : s === 3600 ? "Every hour" : `Every ${s / 60} min`);
export const WORDS: Record<Exclude<Said, "ok">, string> = { far: "Too far from the air base to see a launch. Go closer first" };

/** Several drills at once, all five launchers if you like, each again as soon as it's fired: the first of them has the clock too. */
/** a launch as the others are told of it: the same missiles go up for everybody */
export interface By { many: 1 | 2; seed: number }
export interface Told { launched(site: string, by: By): void; calledBack(site: string): void; every: number }
export const newSeed = (): number => Math.floor(Math.random() * 0x100000000);

export class Battery {
  /** playing online: who's told, and how often the whole session has its drill */
  told: Told | null = null;
  many: 1 | 2 = 2;
  /** asked for again while it was still firing: next */
  private readonly next = new Map<string, By>();
  constructor(readonly all: readonly PatriotDrill[]) { all[0]!.taken = s => all.some(d => d !== all[0] && d.site === s); }
  /** the sirens are going already (the base is being fired at) */
  alarm: () => boolean = () => false;
  private on(site: string): PatriotDrill | undefined { return this.all.find(d => d.site === site); }
  get every(): number { if (this.told) return this.told.every; const e = this.all[0]!.clock.every; return Number.isFinite(e) ? e : 0; }
  set every(s: number) { if (this.told) this.told.every = s; else this.all[0]!.clock.set(s || Infinity); }
  get now(): Launch | null { return this.all.find(d => d.now)?.now ?? null; }
  about(x: number, z: number): boolean { return this.all.some(d => d.about(x, z)); }
  clearing(site: string): boolean { return this.all.some(d => d.clearing === site); }
  begin(): void { this.all[0]!.begin(); }

  /** `by`: somebody else's, or one that's waited; else it's yours, and the others are told */
  launch(site: string, by?: By): Said {
    if (this.all[0]!.tooFar) return "far"; if (!by) { by = { many: this.many, seed: newSeed() }; this.told?.launched(site, by); } const was = this.on(site);
    if (was && !was.allFired) { if (!was.recall) this.next.set(site, by); return "ok"; }
    // (a place for it: a free one, or that of the launch that's longest over)
    const into = (d: PatriotDrill) => d.into ?? 0, rest = this.all.slice(1), d = rest.find(q => !q.now) ?? [...rest, this.all[0]!].filter(q => q !== was && q.allBurst).sort((a, b) => into(b) - into(a))[0] ?? (was?.allBurst ? was : null);
    if (!d) { this.next.set(site, by); return "ok"; }
    const loud = !this.alarm() && !this.all.some(q => q !== d && q.now && into(q) < PLAN.quiet), on = was?.handOver() ?? null; return d.launch(site, by.many, on, loud, rng(by.seed));
  }
  /** Two sent up to meet something coming down on the base: from whichever launcher's free and can be there. False: none is. (From too far to see any of it: they're taken to have gone.) */
  meet(to: Parameters<typeof meeting>[1], at: Parameters<typeof meeting>[2], r: () => number = Math.random): boolean {
    if (this.all[0]!.tooFar) return true; const d = this.all.slice(1).find(q => !q.now); if (!d) return false;
    // (those lying ready first; then one that's fired already: it only has to come round)
    const up = (n: string) => this.on(n), free = LAUNCHERS.map(q => ({ q, k: r() + (up(q.name) ? 1 : 0) })).filter(o => up(o.q.name)?.allFired ?? true).sort((a, b) => a.k - b.k);
    for (const { q: l } of free) { const m = meeting(l.name, to, at), was = up(l.name); if (m && d.meet(m.launch, m.fires, was?.handOver() ?? null)) return true; }
    return false;
  }
  /** once a frame: what's been asked for meanwhile */
  tick(): void { for (const [s, by] of [...this.next]) { const d = this.on(s); if (!d || d.allFired) { this.next.delete(s); this.launch(s, by); } } }
  random(): Said {
    const free = LAUNCHERS.filter(l => { const d = this.on(l.name); return !d || d.allFired; }), of = free.length ? free : LAUNCHERS; return this.launch(of[Math.floor(Math.random() * of.length)]!.name);
  }
  /** call one back that hasn't fired yet. True: it was. */
  cancel(site: string, theirs = false): boolean { const did = this.on(site)?.cancel() ?? false; if (did && !theirs) this.told?.calledBack(site); return did; }
  /** what it says beside a launcher */
  state(site: string): string {
    const d = this.on(site), t = d?.into ?? null; if (!d || t === null) return "Ready"; if (d.back) return "Standing down";
    if (t < PLAN.fire) return `Firing in ${Math.max(1, Math.ceil(d.wait))} s`; return t < PLAN.back ? "Fired" : "Ready";
  }
}

/** the HIMARS, as the panel works it */
export interface HimarsDesk { choose(): void; again(): void; more(): void; watch(): void; cameras(): void; cancel(): void; many(): string; state(): string; sent(): boolean }
export interface PanelNeeds { himars?: HimarsDesk | null; battery: Battery; toast: (t: string) => void; stage: HTMLElement; keep: (every: number) => void; tooFar: () => boolean; go: () => void }
/** The box. Its keys are the number keys while it's up: `keys` takes them before anyone else does. */
export class LaunchPanel {
  private readonly byCode: [string, () => void][] = [];
  open = false; private readonly el = document.createElement("section"); private readonly rows: { b: HTMLButtonElement; side: HTMLElement; say: () => string; was: string }[] = []; private readonly acts: (() => void)[] = [];
  constructor(private readonly o: PanelNeeds) {
    const { el } = this, b = o.battery; el.className = "launch-panel"; el.hidden = true; el.setAttribute("aria-label", "Launch panel"); const h = document.createElement("h2"); h.textContent = "Patriot launches"; el.append(h);
    LAUNCHERS.forEach(l => this.row(`Launcher ${l.name.slice(1)}`, () => (o.tooFar() ? "Too far away" : b.state(l.name)), () => this.fire(l.name)));
    this.row("Missiles", () => String(b.many), () => { b.many = b.many === 1 ? 2 : 1; });
    this.row("Automatic drill", () => everyName(b.every), () => this.nextEvery());
    this.row("Go to the air base", () => "", () => { this.toggle(false); o.go(); });
    this.row("Any launcher", () => "", () => this.told(b.random()), "0", 5);
    const d = o.himars; if (d) {
      const h2 = document.createElement("h2"); h2.textContent = "HIMARS rockets"; el.append(h2);
      this.row("Choose target on the map", () => d.state(), () => d.choose(), "9"); this.row("Rockets", () => d.many(), () => d.more(), "−"); this.row("Same target again", () => (d.sent() ? "" : "None yet"), () => d.again(), "="); this.row("Watch it land", () => "", () => d.watch(), "]"); this.row("Cameras: rocket, target", () => "", () => d.cameras(), "[");
    }
    this.row("Close", () => "", () => this.toggle(false), "Y");
    o.stage.append(el);
  }
  private row(name: string, say: () => string, act: () => void, key = String(this.rows.length + 1), at?: number): void {
    const b = document.createElement("button"), k = document.createElement("kbd"), n = document.createElement("span"), side = document.createElement("em"); b.type = "button"; b.tabIndex = -1; k.textContent = key; n.textContent = name; b.append(k, n, side); b.addEventListener("click", act);
    if (at !== undefined) this.el.insertBefore(b, this.rows[at]!.b); else this.el.append(b); this.rows.push({ b, side, say, was: "" }); if (/\d/.test(key)) this.acts[Number(key) || 10] = act; else if (CODES[key]) this.byCode.push([CODES[key], act]);
  }
  private told(s: Said): void { if (s !== "ok") this.o.toast(WORDS[s]); }
  /** fire it; pressed again before it's gone, call it back */
  fire(site: string): void { if (!this.o.battery.cancel(site)) this.told(this.o.battery.launch(site)); }
  any(): void { this.told(this.o.battery.random()); }
  nextEvery(): void { this.every(EVERY[(EVERY.indexOf(this.battery.every as 0) + 1) % EVERY.length]!); }
  every(s: number): void { this.battery.every = s; this.o.keep(s); }
  get battery(): Battery { return this.o.battery; }
  get tooFar(): boolean { return this.o.tooFar(); }
  go(): void { this.o.go(); }
  get himars(): HimarsDesk | null { return this.o.himars ?? null; }
  toggle(on = !this.open): void { this.open = on; this.el.hidden = !on; }
  /** `free`: the keys are the game's just now. */
  keys(take: (code: string) => boolean, free: boolean): void {
    if (!free) return; if (take("KeyY")) this.toggle(); if (!this.open) return;
    for (let i = 1; i <= 10; i++) if (this.acts[i] && take(`Digit${i % 10}`)) this.acts[i]!();
    for (const [c, act] of this.byCode) if (take(c)) act();
  }
  update(shown: boolean): void {
    this.el.hidden = !this.open || !shown; if (this.el.hidden) return;
    for (const r of this.rows) { const s = r.say(); if (s !== r.was) { r.side.textContent = r.was = s; r.b.classList.toggle("live", /^Firing|^Fired|^Aiming|^Hits/.test(s)); } }
  }
}
const CODES: Record<string, string> = { "−": "Minus", "=": "Equal", "[": "BracketLeft", "]": "BracketRight" };
export const FIRST_EVERY = DRILL_EVERY;

/** The same in the menu, for a controller or a phone: fired, and the menu's gone, with the box up to see it by. */
export function launchEntries(panel: () => LaunchPanel | null, room?: () => void): Entry[] {
  const b = () => panel()?.battery ?? null, up = (f: (p: LaunchPanel) => void) => () => { const p = panel(); if (p) { p.toggle(true); f(p); } };
  return [
    ...(room ? [{ id: "launch.war", title: "Command centre", about: "Declare war on Iraq and run it: choose the target, the jets and the HIMARS, and launch. They fire back at the base in waves till their launch sites are destroyed. On a keyboard: J.", act: room }] : []),
    { id: "launch.panel", title: "Show or hide the panel", about: "The small box at the side, with the game going on behind it. On a keyboard: Y, then the number keys.", act: () => panel()?.toggle() },
    ...LAUNCHERS.map((l): Entry => ({ id: `launch.${l.name}`, title: `Launcher ${l.name.slice(1)}`, about: () => `${panel()?.tooFar ? WORDS.far : b()?.state(l.name) ?? ""}. Turns, raises its tubes and fires over the empty desert. Picked again before it's fired, it's called back.`, act: up(p => p.fire(l.name)) })),
    { id: "launch.any", title: "Any launcher", about: "One of the five, whichever's ready.", act: up(p => p.any()) },
    { id: "launch.set", title: "Missiles and drills", about: "How many missiles a launch fires, and how often there's a drill by itself.", rows: [
      { kind: "choice", id: "launch.many", label: "Missiles", about: "How many a launcher fires, one after the other.", choices: () => [{ value: "1", label: "One" }, { value: "2", label: "Two" }], get: () => String(b()?.many ?? 2), set: v => { const q = b(); if (q) q.many = v === "1" ? 1 : 2; } },
      { kind: "choice", id: "launch.every", label: "Automatic drill", about: "How often there's a drill by itself.", choices: () => EVERY.map(e => ({ value: String(e), label: everyName(e) })), get: () => String(b()?.every ?? DRILL_EVERY), set: v => panel()?.every(Number(v)) },
    ] },
    { id: "launch.himars", title: "HIMARS: choose a target", about: () => `${panel()?.himars?.state() ?? ""}. The map opens: pick a spot of Kuwait's empty desert, or anywhere in Iraq, and the rockets go there. Iraq fires back at the base, and the Patriots defend it.`, act: up(p => p.himars?.choose()) },
    { id: "launch.himarsmore", title: "HIMARS: rockets, watching", about: "How many rockets it fires at a target, the same target again, and going there to see them land.", rows: [
      { kind: "choice", id: "launch.himarsmany", label: "Rockets", about: "How many, one after the other.", choices: () => ["1", "2", "3", "6"].map(v => ({ value: v, label: v })), get: () => panel()?.himars?.many() ?? "1", set: v => { const d = panel()?.himars; for (let i = 0; d && i < 4 && d.many() !== v; i++) d.more(); } },
    ] },
    { id: "launch.himarsagain", title: "HIMARS: same target again", about: "At the last spot you picked.", act: up(p => p.himars?.again()) },
    { id: "launch.himarscams", title: "HIMARS: cameras", about: "One with the rocket, one at the target: the view button goes from one to the other, and back comes back to you.", act: up(p => p.himars?.cameras()) },
    { id: "launch.himarswatch", title: "HIMARS: watch it land", about: "Takes you near the target, well clear of it, facing it.", act: up(p => p.himars?.watch()) },
    { id: "launch.go", title: "Go to the air base", about: "Al-Bariq, in the desert north of the bay.", act: () => panel()?.go() },
  ];
}

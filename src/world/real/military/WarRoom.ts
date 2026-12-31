/**
 * The command centre (J, or the menu): war declared and ended, a map of it all with what's in the air on it, where to strike, with which
 * jets, and with the HIMARS or without. The game goes on behind it. Worked with the mouse, a finger, the arrows or a controller.
 * In the menu's own look (settingsMenu.css, its gradients adapted from 360CSS by Tarmo1, MIT licence).
 */
import "../../../playground/ui/settingsMenu.css";
import "./warRoom.css";
import type { Input } from "../../../engine/core/Input";
import { BASE } from "./base/layout";
import { clock } from "./RocketCams";
import type { War } from "./War";
import { COUNTRIES, firing, SITES, siteOf, STRIKERS, type Striker, waveSize } from "./warPlan";

type Line = readonly (readonly [number, number])[];
export interface RoomNeeds {
  stage: HTMLElement; war: War; say(t: string): void;
  /** the country's outline and the borders, for the map */ land: readonly (readonly number[])[]; borders: readonly Line[]; ring: Line; roads: readonly Line[];
  incoming(): readonly { x: number; z: number; left: number }[]; rockets(): readonly { x: number; z: number }[]; you(): { x: number; z: number };
  /** the HIMARS sent there */ himars: { many(): number; more(): void; fire(x: number, z: number): void; state(): string } | null;
  iraq(x: number, z: number): boolean; /** the big map, to pick a spot on */ pick: ((then: (x: number, z: number) => void) => void) | null; watch(): void; go(): void; icon(b: "A" | "B"): string; /** what was sent last, for the cameras */ sent(what: "jets" | "himars"): void;
}
/** what of the world its map shows, m */
const VIEW = { x0: -46000, x1: 27000, z0: -127000, z1: -14000 };
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

export class WarRoom {
  open = false; private readonly el = el("div", "gm war-room"); private readonly map = el("canvas"); private under: HTMLCanvasElement | null = null; private drawn = ""; private t = 0; private wait = 0;
  /** what's chosen: a place of theirs, or a spot */ target: { x: number; z: number; id: string | null } = { x: SITES[0]!.x, z: SITES[0]!.z, id: SITES[0]!.id }; readonly chosen = new Set<Striker["id"]>(["f16"]); useHimars = false;
  private readonly live: { e: HTMLElement; say: () => string; was: string }[] = []; private readonly classes: { e: HTMLElement; on: () => Record<string, boolean> }[] = []; private at: HTMLButtonElement | null = null; private sure = 0; private readonly buttons: HTMLButtonElement[] = [];
  constructor(private readonly o: RoomNeeds) {
    const { war } = o, root = this.el; root.hidden = true; root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "Command centre"); const box = el("div", "war-box"), head = el("header"); root.append(box); box.append(head);
    head.append(el("h1", "", "Command centre")); this.text(head.appendChild(el("p")), () => this.status()); this.button(head, "war-close", () => "Close", () => this.toggle(false));
    // who with, and what of theirs
    const left = el("section", "war-left"); left.append(el("h2", "", "Country")); for (const c of COUNTRIES) {
      const row = el("div", "war-country"); row.append(el("b", "", c.name)); this.text(row.appendChild(el("span")), () => (war.on === c ? "At war" : war.ended === "won" ? "Defeated" : war.ended === "peace" ? "Ceasefire" : "At peace")); left.append(row);
      const b = this.button(left, "war-declare", () => (war.on === c ? (this.sure > 0 ? "Press again for a ceasefire" : "Call a ceasefire") : `Declare war on ${c.name}`), () => { if (war.on !== c) { war.declare(c.id); return; } if (this.sure > 0) { this.sure = 0; war.peace(); } else this.sure = 4; }); this.cls(b, () => ({ calm: war.on === c }));
    }
    left.append(el("h2", "", "Targets")); const list = el("div", "war-list"); left.append(list);
    for (const s of SITES) {
      const b = this.button(list, "war-site", () => s.name, () => { this.target = { x: s.x, z: s.z, id: s.id }; }), side = b.appendChild(el("em")), bar = b.appendChild(el("i")), fill = bar.appendChild(el("u")); this.text(side, () => (war.hurt[s.id]! <= 0 ? "Destroyed" : `${war.hurt[s.id]} hits needed`)); this.cls(b, () => { fill.style.width = `${Math.round(100 - war.harm(s) * 100)}%`; return { on: this.target.id === s.id, gone: war.hurt[s.id]! <= 0 }; });
    }
    if (o.pick) { const b = this.button(list, "war-site", () => "Another place on the map", () => { this.toggle(false); o.pick!((x, z) => { this.target = { x, z, id: null }; this.toggle(true); }); }); this.cls(b, () => ({ on: this.target.id === null })); }
    const mid = el("section", "war-map"); mid.append(this.map); const note = el("p"); this.text(note, () => this.note()); mid.append(note);
    // what goes
    const right = el("section", "war-right"); right.append(el("h2", "", "Strike with")); for (const s of STRIKERS) {
      const b = this.button(right, "war-force", () => s.name, () => { if (this.chosen.has(s.id)) this.chosen.delete(s.id); else this.chosen.add(s.id); }); b.append(el("s")); const side = b.appendChild(el("em")); this.text(side, () => this.force(s)); this.cls(b, () => ({ on: this.chosen.has(s.id), busy: war.free(s) <= 0 })); this.pressed(b, () => this.chosen.has(s.id));
    }
    if (o.himars) { const h = o.himars, b = this.button(right, "war-force", () => "HIMARS", () => { this.useHimars = !this.useHimars; }); b.append(el("s")); const side = b.appendChild(el("em")); this.text(side, () => (this.useHimars ? (h.state() === "Ready" ? "Ready to fire" : h.state()) : "Not used")); this.cls(b, () => ({ on: this.useHimars })); this.pressed(b, () => this.useHimars); const m = this.button(right, "war-force small", () => "Rockets", () => h.more()); this.text(m.appendChild(el("em")), () => String(h.many())); }
    const go = this.button(right, "war-go", () => (war.on ? "Launch the strike" : "Declare war and launch"), () => this.launch()); this.cls(go, () => ({ off: !this.able() })); this.button(right, "war-force small", () => "Watch it on camera", () => { this.toggle(false); o.watch(); }); this.button(right, "war-force small", () => "Go to the air base", () => { this.toggle(false); o.go(); });
    box.append(left, mid, right); const foot = el("footer"); this.foot = foot; box.append(foot); o.stage.append(root);
    this.map.addEventListener("click", e => { const r = this.map.getBoundingClientRect(), p = this.world((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); let best = null as (typeof SITES)[number] | null, least = 5200; for (const s of SITES) { const d = Math.hypot(s.x - p[0], s.z - p[1]); if (d < least) { least = d; best = s; } } if (best) this.target = { x: best.x, z: best.z, id: best.id }; else if (o.iraq(...p)) this.target = { x: p[0], z: p[1], id: null }; else o.say("Targets are in Iraq only"); });
    for (const t of ["pointerdown", "pointerup", "mousedown", "mouseup", "wheel", "touchstart"] as const) root.addEventListener(t, e => e.stopPropagation(), { passive: true });
  }
  private readonly foot: HTMLElement;
  private text(e: HTMLElement, say: () => string): void { this.live.push({ e, say, was: "" }); }
  private cls(e: HTMLElement, on: () => Record<string, boolean>): void { this.classes.push({ e, on }); }
  private pressed(b: HTMLElement, on: () => boolean): void { this.cls(b, () => { b.setAttribute("aria-pressed", String(on())); return {}; }); }
  private button(into: HTMLElement, cls: string, name: () => string, act: () => void): HTMLButtonElement { const b = el("button", cls), n = b.appendChild(el("span")); b.type = "button"; b.tabIndex = -1; this.text(n, name); b.addEventListener("click", () => { this.focus(b); act(); this.write(); }); into.append(b); this.buttons.push(b); return b; }

  // ---- what it says ----
  private status(): string { const { war } = this.o, n = this.o.incoming(); return !war.on ? "At peace. Press the red button to declare war, or choose a target and launch" : `At war with ${war.on.name}. ${n.length ? `${n.length === 1 ? "One missile" : `${n.length} missiles`} on the way to the base` : war.waves ? `${war.waves === 1 ? "One wave" : `${war.waves} waves`} so far` : war.firesIn === null ? "They haven't fired yet" : `Their first wave goes up in ${clock(war.firesIn)}`}. Launch sites left: ${firing(war.hurt).length}`; }
  private note(): string { const { war } = this.o, s = this.target.id ? siteOf(this.target.id) : null, where = `${Math.round(Math.hypot(this.target.x - BASE.x, this.target.z - BASE.z) / 1000)} km from the base`; return s ? `${s.name}, ${where}. Destroy it: ${s.gain.toLowerCase()}. A wave is ${waveSize(war.hurt)} missiles now` : `A spot you picked, ${where}`; }
  private force(s: Striker): string { const { war } = this.o, up = war.strikes.filter(q => q.id === s.id && q.out), next = up.find(q => q.hitsIn !== null), home = war.free(s); if (next) return next.waiting ? "Waiting for the runway" : `Hits in ${clock(next.hitsIn!)}`; if (home > 0) return `${s.jets > 1 ? "2 jets" : "1 jet"}, ready`; const q = up[0]; return q ? q.stage === "landing" ? "Landing" : "Coming home" : "Getting ready"; }
  private able(): boolean { return this.useHimars && !!this.o.himars || STRIKERS.some(s => this.chosen.has(s.id) && this.o.war.free(s) > 0); }

  /** all that's chosen, at the target */
  launch(): void {
    const { war, himars, say } = this.o, { x, z } = this.target; if (!this.able()) return say(this.chosen.size ? "They're all out. Wait for them to come home, or choose others" : "Choose what to strike with"); if (!war.on) war.declare(COUNTRIES[0]!.id); const gone: string[] = [];
    for (const s of STRIKERS) if (this.chosen.has(s.id) && war.send(s.id, x, z)) gone.push(s.name.split(" ")[0]!); const jets = gone.length > 0; if (this.useHimars && himars) { himars.fire(x, z); gone.push("HIMARS"); } if (jets && !this.useHimars) this.o.sent("jets");
    if (gone.length) say(`${gone.join(", ")} on the way to ${this.target.id ? siteOf(this.target.id)!.name.toLowerCase() : "your target"}`);
  }
  /** each frame while it's up; `paused`: the menu's there. (Opened from the menu, that's still going away for a frame or two.) */
  frame(paused: boolean, shut: boolean, input: Parameters<WarRoom["control"]>[0], dt: number): void {
    if (shut || paused && this.settled) return this.toggle(false); if (paused) return; if (!this.settled) { this.settled = true; return; } this.control(input, dt);
  }
  private settled = false;
  toggle(on = !this.open): void { this.settled = false; this.open = on; this.el.hidden = !on; if (on) { this.sure = 0; this.at ??= this.buttons[1]!; this.write(); this.wait = 0; } }

  /** once a frame while it's up: moved about and chosen with */
  control(input: Pick<Input, "menuNav"> & { lastDevice?: string }, dt: number): void {
    if (!this.open) return; const n = input.menuNav(dt); if (n.back) return this.toggle(false); if (n.dx || n.dy) this.step(n.dx, n.dy); if (n.select) this.at?.click(); this.el.classList.toggle("by-keys", input.lastDevice !== "touch");
  }
  private focus(b: HTMLButtonElement): void { this.at = b; for (const q of this.buttons) q.classList.toggle("at", q === b); b.scrollIntoView?.({ block: "nearest" }); }
  private step(dx: number, dy: number): void {
    const a = this.at; if (!a) return this.focus(this.buttons[0]!); const mid = (b: HTMLElement) => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; }, [x, y, w] = mid(a) as [number, number, number]; let best: HTMLButtonElement | null = null, least = Infinity;
    for (const b of this.buttons) { if (b === a) continue; const [u, v] = mid(b) as [number, number, number], on = (u - x) * dx + (v - y) * dy, off = Math.abs((u - x) * dy) + Math.abs((v - y) * dx); if (on < 4 || dx && on < w * 0.4) continue; const d = on + off * (dy ? 3 : 1.4); if (d < least) { least = d; best = b; } }
    if (best) this.focus(best);
  }
  update(dt: number): void { if (!this.open) return; this.t += dt; this.sure = Math.max(0, this.sure - dt); if ((this.wait -= dt) <= 0) { this.wait = 0.1; this.write(); } this.draw(); }
  private write(): void {
    for (const l of this.live) { const s = l.say(); if (s !== l.was) l.e.textContent = l.was = s; } for (const c of this.classes) for (const [k, on] of Object.entries(c.on())) c.e.classList.toggle(k, on);
    const f = `${this.o.icon("A")}Choose${this.o.icon("B")}Close`; if (f !== this.foots) { this.foots = f; this.foot.innerHTML = f; } this.focus2();
  }
  private foots = ""; private focus2(): void { for (const q of this.buttons) q.classList.toggle("at", q === this.at); }

  // ---- its map: north up ----
  private world(u: number, v: number): [number, number] { const [s, ox, oz] = this.fit(1, this.map.height / this.map.width || 1); return [(u - ox) / s, (v * (this.map.height / this.map.width || 1) - oz) / s]; }
  private fit(w: number, h: number): [number, number, number] { const s = Math.min(w / (VIEW.x1 - VIEW.x0), h / (VIEW.z1 - VIEW.z0)); return [s, w / 2 - s * (VIEW.x0 + VIEW.x1) / 2, h / 2 - s * (VIEW.z0 + VIEW.z1) / 2]; }
  private draw(): void {
    const c = this.map, dpr = Math.min(3, globalThis.devicePixelRatio || 1), w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr); if (!w || !h) return; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const g = c.getContext("2d"); if (!g) return; const [s, ox, oz] = this.fit(w, h), X = (x: number) => ox + x * s, Y = (z: number) => oz + z * s, k = dpr;
    if (this.drawn !== `${w}|${h}`) { this.drawn = `${w}|${h}`; this.under = this.base(w, h, X, Y, k); } g.clearRect(0, 0, w, h); if (this.under) g.drawImage(this.under, 0, 0); const { war } = this.o, px = Math.max(11, Math.min(14, c.clientWidth / 46)) * k; g.font = `600 ${px}px system-ui, sans-serif`; g.textBaseline = "middle";
    const word = (t: string, x: number, y: number, col: string): void => { g.lineWidth = 3 * k; g.strokeStyle = "rgba(14,22,26,0.85)"; g.strokeText(t, x, y); g.fillStyle = col; g.fillText(t, x, y); };
    // (the base, and how far the Patriots reach over it)
    const bx = X(BASE.x), by = Y(BASE.z); g.strokeStyle = "rgba(143,214,255,0.5)"; g.lineWidth = 1.5 * k; g.beginPath(); g.arc(bx, by, 9000 * s, 0, 7); g.stroke(); g.fillStyle = "#8fd6ff"; g.beginPath(); g.arc(bx, by, 6 * k, 0, 7); g.fill(); word("Al-Bariq", bx + 11 * k, by, "#d9f1ff");
    const to = this.target, tx = X(to.x), ty = Y(to.z); g.setLineDash([6 * k, 6 * k]); g.lineDashOffset = -this.t * 18 * k; g.strokeStyle = "rgba(142,219,70,0.75)"; g.lineWidth = 2 * k; g.beginPath(); g.moveTo(bx, by); g.lineTo(tx, ty); g.stroke(); g.setLineDash([]);
    for (const q of SITES) { const gone = war.hurt[q.id]! <= 0, x = X(q.x), y = Y(q.z), r = 6.5 * k; g.fillStyle = gone ? "#5c6468" : q.kind === "launch" ? "#ff6a4d" : "#ffb648"; g.beginPath(); if (q.kind === "launch") { g.moveTo(x, y - r * 1.25); g.lineTo(x + r * 1.15, y + r * 0.85); g.lineTo(x - r * 1.15, y + r * 0.85); g.closePath(); } else g.rect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7); g.fill(); if (gone) { g.strokeStyle = "#1b2327"; g.lineWidth = 2 * k; g.beginPath(); g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); g.stroke(); } const left = q.id === "l3" || q.id === "d1"; g.textAlign = left ? "right" : "left"; word(q.name, x + (left ? -1 : 1) * (this.target.id === q.id ? 22 : 12) * k, y, gone ? "#9aa3a7" : "#fff3ea"); } g.textAlign = "left";
    const pulse = 13 + 2 * Math.sin(this.t * 4); g.strokeStyle = "#8edb46"; g.lineWidth = 2.5 * k; g.beginPath(); g.arc(tx, ty, pulse * k, 0, 7); g.stroke(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; g.beginPath(); g.moveTo(tx + Math.cos(a) * (pulse - 4) * k, ty + Math.sin(a) * (pulse - 4) * k); g.lineTo(tx + Math.cos(a) * (pulse + 6) * k, ty + Math.sin(a) * (pulse + 6) * k); g.stroke(); }
    for (const q of war.flying) { g.save(); g.translate(X(q.x), Y(q.z)); g.rotate(Math.PI - q.yaw); g.fillStyle = q.mine ? "#b6f277" : "#8fd6ff"; g.strokeStyle = "rgba(14,22,26,0.9)"; g.lineWidth = 1.5 * k; g.beginPath(); g.moveTo(0, -9 * k); g.lineTo(2 * k, -2 * k); g.lineTo(8 * k, 4 * k); g.lineTo(2 * k, 3 * k); g.lineTo(0, 8 * k); g.lineTo(-2 * k, 3 * k); g.lineTo(-8 * k, 4 * k); g.lineTo(-2 * k, -2 * k); g.closePath(); g.stroke(); g.fill(); g.restore(); }
    for (const q of this.o.incoming()) { const x = X(q.x), y = Y(q.z); g.fillStyle = "rgba(255,70,50,0.35)"; g.beginPath(); g.arc(x, y, (7 + 3 * Math.sin(this.t * 9)) * k, 0, 7); g.fill(); g.fillStyle = "#ff4a34"; g.beginPath(); g.arc(x, y, 3.4 * k, 0, 7); g.fill(); }
    const me = this.o.you(), mx = X(me.x), my = Y(me.z); if (mx > 0 && my > 0 && mx < w && my < h) { g.fillStyle = "#fff"; g.strokeStyle = "#1b2327"; g.lineWidth = 2 * k; g.beginPath(); g.arc(mx, my, 4.5 * k, 0, 7); g.stroke(); g.fill(); }
  }
  private base(w: number, h: number, X: (x: number) => number, Y: (z: number) => number, k: number): HTMLCanvasElement {
    const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d")!; g.fillStyle = "#16262e"; g.fillRect(0, 0, w, h); g.fillStyle = "#2c3a34"; g.beginPath(); for (const r of this.o.land) { for (let i = 0; i < r.length; i += 2) if (i) g.lineTo(X(r[i]!), Y(r[i + 1]!)); else g.moveTo(X(r[i]!), Y(r[i + 1]!)); g.closePath(); } g.fill("evenodd");
    const line = (l: Line, col: string, wide: number): void => { g.strokeStyle = col; g.lineWidth = wide * k; g.beginPath(); l.forEach((p, i) => { if (i) g.lineTo(X(p[0]), Y(p[1])); else g.moveTo(X(p[0]), Y(p[1])); }); g.stroke(); }; g.lineJoin = "round"; g.fillStyle = "rgba(255,120,80,0.13)"; g.beginPath(); this.o.ring.forEach((p, i) => { if (i) g.lineTo(X(p[0]), Y(p[1])); else g.moveTo(X(p[0]), Y(p[1])); }); g.closePath(); g.fill();
    for (const r of this.o.roads) line(r, "rgba(214,222,214,0.2)", 1); g.strokeStyle = "rgba(143,214,255,0.07)"; g.lineWidth = k; for (let x = -40000; x <= 20000; x += 10000) line([[x, VIEW.z0 - 4e4], [x, VIEW.z1 + 4e4]], "rgba(143,214,255,0.07)", 1); for (let z = -140000; z <= 0; z += 10000) line([[-1e5, z], [1e5, z]], "rgba(143,214,255,0.07)", 1); for (const b of this.o.borders) line(b, "rgba(255,226,170,0.65)", 1.6);
    g.font = `700 ${15 * k}px system-ui, sans-serif`; g.textAlign = "center"; g.fillStyle = "rgba(255,226,200,0.55)"; g.fillText("IRAQ", X(-27000), Y(-118000)); g.fillStyle = "rgba(217,241,255,0.5)"; g.fillText("KUWAIT", X(-30000), Y(-42000)); return c;
  }
}

/** the big map with all but that land darkened, to pick a spot of it */
export function onlyIn(ring: Line): { picture: HTMLCanvasElement; x0: number; z0: number; x1: number; z1: number } {
  const x0 = -140000, z0 = -190000, side = 280000, n = 1400, c = document.createElement("canvas"); c.width = c.height = n; const g = c.getContext("2d")!; g.fillStyle = "rgba(18,20,24,0.6)"; g.fillRect(0, 0, n, n); g.globalCompositeOperation = "destination-out"; g.fillStyle = "#000"; g.beginPath(); ring.forEach(([x, z], i) => { const u = (x - x0) / side * n, v = (z - z0) / side * n; if (i) g.lineTo(u, v); else g.moveTo(u, v); }); g.fill(); return { picture: c, x0, z0, x1: x0 + side, z1: z0 + side };
}

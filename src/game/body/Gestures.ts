import type { Input } from "../../engine/core/Input";
import type { ArmAct } from "../../engine/animation/Manners";
import type { Player } from "../../engine/player/Player";
import type { Crowd, Walker } from "../../playground/crowd/Crowd";
import type { Traffic } from "../../world/traffic/Traffic";
import { onWheel } from "./pocket";

/**
 * What he does with his hands without a word: six gestures on a wheel (D-pad right, U, or the Gesture
 * button: a tap for the last one, held to pick), and what comes of itself: a hand raised to a driver
 * who's stopped for him, hands on his knees when he's run himself out, an arm across his face in the dust.
 */
export const GESTURES = [
  { id: "wave", name: "Wave", secs: 1.7, icon: '<path d="M8 12V6.5a1.3 1.3 0 0 1 2.6 0V11M10.6 10.5V5a1.3 1.3 0 0 1 2.6 0v5.5M13.2 10.5V6.3a1.3 1.3 0 0 1 2.6 0V13c0 4-1.6 6.5-4.6 6.5-2.6 0-3.9-1.3-5.4-4.2l-1-2c-.6-1.3 1-2.2 1.9-1.1L8 14"/>' },
  { id: "thumb", name: "Thumbs up", secs: 1.6, icon: '<path d="M7 11v8.5H4.5V11zM7 11l3.5-7c1.5 0 2.2 1 2 2.3L12 10h5.5c1.3 0 2 1 1.7 2.2l-1.5 5.8c-.2.9-1 1.5-1.9 1.5H7"/>' },
  { id: "wait", name: "One moment", secs: 1.8, icon: '<path d="M12 4 9.5 9v4M12 4l2.5 5v4M12 4v8.5M8 12.5c0 3 1.5 4 1.5 7M16 12.5c0 3-1.5 4-1.5 7"/>' },
  { id: "shrug", name: "Shrug", secs: 1.5, icon: '<circle cx="12" cy="6.5" r="2.5"/><path d="M3.5 11l3.5 3.5 2-3h6l2 3 3.5-3.5M9 11.5V20M15 11.5V20"/>' },
  { id: "watch", name: "Check the time", secs: 1.8, icon: '<circle cx="12" cy="12" r="5.5"/><path d="M12 9.5V12l1.8 1.2M9.5 7 10 3.5h4l.5 3.5M9.5 17l.5 3.5h4l.5-3.5"/>' },
  { id: "breath", name: "Take a breath", secs: 3, icon: '<path d="M4 9h9.5a2.5 2.5 0 1 0-2.4-3.2M4 13h13a2.5 2.5 0 1 1-2.4 3.2M4 17h6"/>' },
] as const;
export type GestureId = (typeof GESTURES)[number]["id"];
const HOLD = 0.22;

/** Does he cross in front of it (x, z, facing `yaw`), close, as he walks? */
export function crosses(car: { x: number; z: number; yaw: number }, me: { x: number; z: number }, long = 2.3): boolean {
  const dx = me.x - car.x, dz = me.z - car.z, ahead = dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw), side = Math.abs(dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw));
  return ahead > long - 0.3 && ahead < long + 3.2 && side < (ahead - long + 1.2) * 1.7;
}

export interface GestureNow {
  /** on his feet with the game's controls */
  free: boolean;
  speed: number;
  sprinting: boolean;
  indoors: boolean;
  /** 0 … 1: blowing dust */
  dust: number;
  /** 0 … 1: how hard it's raining on him (none under a roof) */
  rain: number;
  /** 0 … 1, and has it all gone */
  panting: number;
  blown: boolean;
  show: boolean;
}

export class Gestures {
  private readonly el = document.createElement("div");
  private readonly slots: HTMLButtonElement[] = [];
  private last = 0;
  private held = -1;
  private wheel: number | null = null;
  private waits = false;
  private thankIn = 0;
  private readonly thanked = new Set<number>();
  private dustIn = 2;
  private othersIn = 1;
  private answer: { w: Walker; in: number; how: "wave" | "nod" } | null = null;
  private nodBack: { uid: number; in: number } | null = null;
  private drawn = "";

  constructor(private readonly o: { stage: HTMLElement; input: Input; player: Player; crowd: Crowd; traffic: Traffic; breathe: () => void }) {
    this.el.className = "pocket-wheel six"; this.el.hidden = true;
    GESTURES.forEach((g, i) => {
      const b = document.createElement("button"), a = (i / GESTURES.length) * 2 * Math.PI;
      b.type = "button"; b.setAttribute("aria-label", g.name);
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${g.icon}</svg>`;
      b.style.left = `${Math.round(88 + Math.sin(a) * 82)}px`; b.style.top = `${Math.round(88 - Math.cos(a) * 82)}px`;
      b.addEventListener("click", () => { this.last = i; this.close(); this.act(); });
      this.slots.push(b); this.el.append(b);
    });
    this.el.append(document.createElement("span"));
    o.stage.append(this.el);
  }

  /** s he's been out in the dust */
  private dusty = 0;

  get picking(): boolean { return this.wheel !== null; }

  update(dt: number, real: number, n: GestureNow): void {
    const { player, crowd, traffic } = this.o, m = player.manners;
    this.reach(real, n.free);
    // (running flat out, hitting out, or knocked: the hands are wanted)
    if (m.busy && MINE.has(m.doing!) && (n.sprinting || player.punch.busy || !!player.active || !n.free)) m.drop();
    this.draw(n.show);
    if (!(dt > 0)) return;
    if (this.answer && (this.answer.in -= dt) <= 0) { const { w, how } = this.answer; this.answer = null; if (!w.away && !w.active) { const t = crowd.mannersOf(w); if (how === "wave" && !w.carry && !w.cup && !t.busy) t.start("wave", 1.3); t.nod(0.9); } }
    if (this.nodBack && (this.nodBack.in -= dt) <= 0) { traffic.greet(this.nodBack.uid); this.nodBack = null; }
    if (!n.free) return;
    const p = player.character.root.position;
    // ---- hands on his knees, till he's got it back or wants to be off
    if (n.blown && n.speed < 0.25 && !m.busy) m.start("knees", 2.5);
    else if (m.doing === "knees") { if (n.speed > 0.4) m.drop(); else if (n.panting > 0.55) m.keepOn(1); }
    // ---- thanks, to whoever's stopped for him
    if ((this.thankIn -= dt) <= 0 && n.speed > 0.7 && !n.indoors) {
      this.thankIn = 0.2;
      for (const c of traffic.near(p.x, p.z, 7)) {
        if (c.wrecked || Math.abs(c.speed) > 0.6 || c.aboard < 1 || this.thanked.has(c.uid) || Math.abs(c.y - p.y) > 2 || !crosses(c, p)) continue;
        this.thanked.add(c.uid);
        if (this.thanked.size > 40) this.thanked.delete(this.thanked.values().next().value!);
        if (m.busy) break;
        m.start("wave", 1.2); m.nod(0.8);
        this.thankIn = 6;
        if (Math.random() < 0.4) this.nodBack = { uid: c.uid, in: 0.7 + Math.random() * 0.5 };
        break;
      }
    }
    // ---- rain: hunched against it; in out of a dust storm, it's brushed off
    m.huddle = n.rain > 0.25 && !n.indoors && !m.busy ? Math.min(1, n.rain * 1.2) : 0;
    this.dusty = n.dust > 0.35 && !n.indoors ? Math.min(20, this.dusty + dt) : n.indoors ? this.dusty : Math.max(0, this.dusty - dt * 0.2);
    if (n.indoors && this.dusty > 6 && n.speed < 2 && !m.busy) { this.dusty = 0; m.start("brush", 2.1); }
    // ---- a dust storm: an arm up against it, on and off; and whoever's about does the same
    if (n.dust > 0.45 && !n.indoors) {
      if ((this.dustIn -= dt) <= 0 && !m.busy && !n.sprinting) { m.start("shield", 4 + Math.random() * 3); this.dustIn = 10 + Math.random() * 8; }
      if ((this.othersIn -= dt) <= 0) {
        this.othersIn = 0.8;
        const w = crowd.people[Math.floor(Math.random() * crowd.people.length)];
        if (w && !w.away && !w.active && (w.mode === "walk" || w.mode === "stand") && !w.seat && !w.carry && !w.cup && !w.phone && w.c.root.position.distanceTo(p) < 30) { const t = crowd.mannersOf(w); if (!t.busy) t.start("shield", 4 + Math.random() * 4); }
      }
    } else { this.dustIn = Math.min(this.dustIn, 2); if (m.doing === "shield") m.drop(); }
  }

  /** The one that's picked. */
  private act(): void {
    const g = GESTURES[this.last]!, { player, crowd } = this.o, m = player.manners;
    if (m.busy && !MINE.has(m.doing!)) return;
    if (g.id === "breath") { m.start("heart", g.secs); this.o.breathe(); return; }
    m.start(g.id, g.secs);
    if (g.id !== "wave" && g.id !== "thumb") return;
    // (whoever's in front answers it, if they're the sort)
    const p = player.character.root.position, h = player.move.heading;
    let best: Walker | null = null, near = 9;
    for (const w of crowd.people) {
      if (w.away || w.cared || w.active || (w.mode !== "walk" && w.mode !== "stand") || w.fleeing) continue;
      const q = w.c.root.position, dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
      if (d < near && (dx * Math.sin(h) + dz * Math.cos(h)) / (d || 1) > 0.6) { near = d; best = w; }
    }
    if (!best) return;
    crowd.alertTo(best, p.x, p.z, 2.2, 0.8);
    this.answer = { w: best, in: 0.7 + Math.random() * 0.4, how: best.persona.is.sociable > 0.4 ? "wave" : "nod" };
  }

  /** Something worth a look in his hands (a good fish): whoever's by looks over and nods. Is there anyone? */
  seen(): boolean {
    const { crowd, player } = this.o, p = player.character.root.position; let best: Walker | null = null, near = 11;
    for (const w of crowd.people) { if (w.away || w.cared || w.active || (w.mode !== "walk" && w.mode !== "stand") || w.fleeing) continue; const q = w.c.root.position, d = Math.hypot(q.x - p.x, q.z - p.z); if (d < near && Math.abs(q.y - p.y) < 2.5) { near = d; best = w; } }
    if (!best) return false; crowd.alertTo(best, p.x, p.z, 3, 0.9); this.answer = { w: best, in: 1, how: "nod" }; return true;
  }

  private reach(real: number, free: boolean): void {
    const { input } = this.o, down = input.padHeld("Right") || input.keyHeld("KeyU");
    if (!free) { this.held = -1; this.close(); return; }
    if (down) {
      if (this.held < 0) { if (input.padTapped("Right") || (input.tapped("KeyU") && !input.tappedShift("KeyU"))) this.held = 0; else return; } else this.held += real;
      if (this.held > HOLD && this.wheel === null) this.wheel = this.last;
      if (this.wheel !== null) { const s = input.padStick("R"), at = onWheel(s.x, s.y, GESTURES.length); if (at !== null) this.wheel = at; }
      return;
    }
    if (this.held < 0) return;
    this.held = -1;
    // (on a phone a tap opens it, and a tap on one does it)
    if (input.lastDevice === "touch") { if (this.waits) this.close(); else { this.waits = true; this.wheel = this.last; } return; }
    if (this.wheel !== null) { this.last = this.wheel; this.close(); }
    this.act();
  }
  private close(): void { this.wheel = null; this.waits = false; }

  private draw(show: boolean): void {
    const key = show && this.wheel !== null ? String(this.wheel) : "";
    if (key === this.drawn) return;
    this.drawn = key;
    this.el.hidden = !key;
    if (!key) return;
    this.slots.forEach((b, i) => b.classList.toggle("on", i === this.wheel));
    this.el.lastElementChild!.textContent = GESTURES[this.wheel!]!.name;
  }
}
/** the ones that are let go of for anything else */
const MINE: ReadonlySet<ArmAct> = new Set(["wave", "thumb", "wait", "shrug", "watch", "knees", "shield", "brush"]);

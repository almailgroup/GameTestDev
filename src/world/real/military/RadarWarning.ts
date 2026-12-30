/**
 * The base's radar on your screen while something's on its way to it: from the moment it's fired, how many there are, how far off the
 * nearest is and how long till it gets to Al-Bariq; and a small scope, north up, the base in the middle, with each of them where it is
 * now. The Patriots' answer and the sirens: Retaliation.ts.
 */
import { BASE } from "./base/layout";
import { clock } from "./RocketCams";

export interface Track { x: number; z: number; /** s till it's at the base */ left: number }
/** how far the scope sees, m, and how long the end of it's written, s */
const REACH = 130000, STAYS = 5, ACROSS = 84;

/** what's said of them: the nearest in time first (pure) */
export function reading(all: readonly Track[]): { many: string; time: string; far: string } | null {
  if (!all.length) return null; const t = all.reduce((a, b) => (b.left < a.left ? b : a));
  return { many: all.length === 1 ? "Missile incoming" : `${all.length} missiles incoming`, time: clock(t.left), far: `${Math.max(1, Math.round(Math.hypot(t.x - BASE.x, t.z - BASE.z) / 1000))} km from the base` };
}

export class RadarWarning {
  private readonly el = document.createElement("div"); private readonly many = document.createElement("strong"); private readonly time = document.createElement("span"); private readonly far = document.createElement("small"); private readonly scope = document.createElement("canvas");
  private told = ""; private wait = 0; private t = 0; private over = 0; private last = 0;
  constructor(stage: HTMLElement) {
    this.el.className = "radar-warning"; this.el.hidden = true; this.el.setAttribute("role", "status"); const b = document.createElement("div"), eta = document.createElement("div"), l = document.createElement("i"); l.textContent = "Arrives in"; eta.append(l, this.time); b.append(this.many, eta, this.far);
    const k = Math.min(3, globalThis.devicePixelRatio || 1); this.scope.width = this.scope.height = Math.round(ACROSS * k); this.el.append(this.scope, b); stage.append(this.el);
  }
  /** `through`: how many have got through this time, once there's none left */
  write(dt: number, all: readonly Track[], through: number, seen: boolean): void {
    this.t += dt; const r = reading(all); if (r) this.over = STAYS; else this.over = Math.max(0, this.over - dt); const show = seen && this.over > 0; if (this.el.hidden === show) this.el.hidden = !show; if (!show) return;
    const what = r ?? { many: through ? "Impact on the base" : "All stopped", time: "", far: through ? `${through} got through` : "The sky is clear" }, k = `${what.many}|${what.time}|${what.far}`;
    if (k !== this.told) { this.told = k; this.many.textContent = what.many; this.time.textContent = what.time; this.far.textContent = what.far; (this.time.parentElement as HTMLElement).hidden = !what.time; this.el.classList.toggle("clear", !r && !through); }
    if ((this.wait -= dt) > 0 && all.length === this.last) return; this.wait = 1 / 30; this.last = all.length; this.draw(all);
  }
  private draw(all: readonly Track[]): void {
    const g = this.scope.getContext("2d"); if (!g) return; const w = this.scope.width, c = w / 2, R = c - w / 42, a = this.t * 2.4; g.clearRect(0, 0, w, w);
    g.fillStyle = "rgba(12,34,24,0.72)"; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill(); g.strokeStyle = "rgba(150,230,170,0.32)"; g.lineWidth = w / 84; for (const k of [1 / 3, 2 / 3, 1]) { g.beginPath(); g.arc(c, c, R * k, 0, 7); g.stroke(); }
    // (the beam going round, and what it leaves glowing behind it)
    for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(140,240,170,${0.2 * (1 - i / 14)})`; g.beginPath(); g.moveTo(c, c); g.arc(c, c, R, a - (i + 1) * 0.06, a - i * 0.06); g.closePath(); g.fill(); }
    g.fillStyle = "#d9ffe2"; g.fillRect(c - w / 60, c - w / 60, w / 30, w / 30);
    // (north is −z)
    for (const m of all) { const x = (m.x - BASE.x) / REACH, z = (m.z - BASE.z) / REACH, l = Math.max(1, Math.hypot(x, z)), X = c + x / l * R, Y = c + z / l * R; g.fillStyle = "rgba(255,90,60,0.35)"; g.beginPath(); g.arc(X, Y, w / 15 * (1 + 0.35 * Math.sin(this.t * 7)), 0, 7); g.fill(); g.fillStyle = "#ff6a48"; g.beginPath(); g.arc(X, Y, w / 34, 0, 7); g.fill(); }
  }
}

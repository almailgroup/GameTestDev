import type { SpeedUnit } from "../../engine/core/options";

/**
 * The speedometer: a round, see-through grey dial in the bottom right, the mini map's twin across the
 * screen. The speed large in the middle, a white arc sweeping round with it, the engine's revs a fine
 * line inside that (red near the top of them), and the gear in the gap at the foot. On a phone it's a
 * small one in the top left, clear of the wheel and the pedals.
 *
 * Drawn as vectors, so it's sharp on any screen; a frame changes two lengths, and the words only when
 * they say something else.
 */
export interface Gauged {
  /** in the unit shown, as said, and exactly */
  shown: number; exact: number;
  unit: SpeedUnit;
  gear: string;
  /** the engine's revs, 0 … 1 of its most */
  revs: number;
  /** the top of the scale, if it isn't a car's */
  top?: number;
}

/** the dial's middle, its arcs' radii, and where they start and how far they go, degrees (0 to the right, clockwise) */
const C = 100, SPEED_R = 86, REVS_R = 75, FROM = 135, SWEEP = 270;
/** the top of the scale, and a mark every so many */
export const SCALE: Record<SpeedUnit, { top: number; step: number; name: string }> = { kmh: { top: 240, step: 20, name: "km/h" }, mph: { top: 160, step: 20, name: "mph" } };
/** the revs are red from here on (a share of the most) */
const RED = 0.88;

const at = (r: number, deg: number): string => `${(C + r * Math.cos(deg * Math.PI / 180)).toFixed(2)} ${(C + r * Math.sin(deg * Math.PI / 180)).toFixed(2)}`;
const arc = (r: number, a: number, b: number): string => `M${at(r, a)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${at(r, b)}`;

export class Speedometer {
  readonly el = document.createElement("div");
  private readonly speed: SVGPathElement;
  private readonly revs: SVGPathElement;
  private readonly number: SVGTextElement;
  private readonly unit: SVGTextElement;
  private readonly gear: SVGTextElement;
  private readonly marks: SVGPathElement;
  private said = { n: -1, unit: "", gear: "", speed: -1, revs: -1, red: false };
  private now = { speed: 0, revs: 0 };

  constructor(parent: HTMLElement) {
    this.el.className = "speedo";
    this.el.hidden = true;
    this.el.innerHTML = `<svg viewBox="0 0 200 200" aria-hidden="true">
      <path class="sp-track" d="${arc(SPEED_R, FROM, FROM + SWEEP)}"/><path class="sp-marks"/>
      <path class="sp-speed" pathLength="1" d="${arc(SPEED_R, FROM, FROM + SWEEP)}"/>
      <path class="sp-rtrack" d="${arc(REVS_R, FROM, FROM + SWEEP)}"/><path class="sp-rred" d="${arc(REVS_R, FROM + SWEEP * RED, FROM + SWEEP)}"/>
      <path class="sp-revs" pathLength="1" d="${arc(REVS_R, FROM, FROM + SWEEP)}"/>
      <text class="sp-n" x="100" y="117">0</text><text class="sp-unit" x="100" y="139"></text><text class="sp-gear" x="100" y="181"></text></svg>`;
    const q = <T extends Element>(s: string) => this.el.querySelector(s) as T;
    this.speed = q(".sp-speed"); this.revs = q(".sp-revs"); this.number = q(".sp-n"); this.unit = q(".sp-unit"); this.gear = q(".sp-gear"); this.marks = q(".sp-marks");
    parent.append(this.el);
  }

  /** Each frame: what to show (null: not driving). */
  update(dt: number, g: Gauged | null): void {
    if (this.el.hidden !== !g) this.el.hidden = !g;
    if (!g) { this.now.speed = this.now.revs = 0; return; }
    const s = this.said, scale = g.top ? { ...SCALE[g.unit], top: g.top } : SCALE[g.unit];
    if (s.unit !== `${g.unit}${scale.top}`) {
      s.unit = `${g.unit}${scale.top}`;
      this.unit.textContent = scale.name;
      let d = "";
      for (let v = 0; v <= scale.top; v += scale.step) { const a = FROM + SWEEP * v / scale.top; d += `M${at(SPEED_R - 2.5, a)}L${at(SPEED_R + 2.5, a)}`; }
      this.marks.setAttribute("d", d);
    }
    if (s.n !== g.shown) this.number.textContent = String(s.n = g.shown);
    if (s.gear !== g.gear) this.gear.textContent = s.gear = g.gear;
    // (eased a little: a gear changed swings the needle, it doesn't jump)
    const k = (rate: number) => 1 - Math.exp(-Math.min(dt, 0.1) * rate), n = this.now;
    n.speed += (Math.min(1, Math.abs(g.exact) / scale.top) - n.speed) * k(18);
    n.revs += (Math.min(1, Math.max(0, g.revs)) - n.revs) * k(14);
    const speed = Math.round(n.speed * 2000) / 2000, revs = Math.round(n.revs * 1000) / 1000, red = n.revs > RED;
    if (speed !== s.speed) { s.speed = speed; this.speed.style.strokeDashoffset = String(1 - speed); this.speed.style.opacity = speed > 0.001 ? "1" : "0"; }
    if (revs !== s.revs) { s.revs = revs; this.revs.style.strokeDashoffset = String(1 - revs); this.revs.style.opacity = revs > 0.002 ? "1" : "0"; }
    if (red !== s.red) this.revs.classList.toggle("red", s.red = red);
  }
}

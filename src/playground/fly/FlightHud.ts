import type { SpeedUnit } from "../../engine/core/options";

/**
 * The flying display: the speedometer's own dial, in its place and its looks (the speed through the air large in the
 * middle, a white arc round with it, the engines' power the fine line inside, a small mark where the speed ought to be),
 * and beside it, on the same grey, how high, how fast up or down, and which way. Under them what's out: gear, flaps,
 * spoilers, brakes. Over the middle of the screen's foot, a few words when there's something worth saying.
 */
export interface Shown {
  /** m/s through the air; the speed to lift off or to come in at (null: none to show) */ speed: number; want: number | null;
  /** the engines, and the levers, 0 … 1; turned round */ power: number; lever: number; reverse: boolean;
  /** m over the sea, over the ground; m/s up; the way it points, degrees */ height: number; above: number; climb: number; heading: number;
  /** 0 … 1 */ gear: number; gearDown: boolean; flaps: number; flapDeg: number; spoilers: number; brake: boolean; parked: boolean; lights: boolean;
  /** "" none, or what the autopilot's doing */ pilot: string;
  unit: SpeedUnit;
}
const C = 100, R = 86, R2 = 75, FROM = 135, SWEEP = 270;
const at = (r: number, deg: number): string => `${(C + r * Math.cos(deg * Math.PI / 180)).toFixed(2)} ${(C + r * Math.sin(deg * Math.PI / 180)).toFixed(2)}`;
const arc = (r: number, a: number, b: number): string => `M${at(r, a)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${at(r, b)}`;
const SCALE: Record<SpeedUnit, { top: number; step: number; name: string; k: number }> = { kmh: { top: 1000, step: 100, name: "km/h", k: 3.6 }, mph: { top: 620, step: 100, name: "mph", k: 2.236936 } };
const WINDS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
/** a compass heading (degrees, 0 north, clockwise) for a yaw (0 along +z, south; + to the left) */
export function compass(yaw: number): number { return ((180 - yaw * 180 / Math.PI) % 360 + 360) % 360; }
export function windName(deg: number): string { return WINDS[Math.round(deg / 45) % 8]!; }

export class FlightHud {
  readonly el = document.createElement("div");
  readonly hint = document.createElement("div");
  private readonly q: Record<string, HTMLElement & SVGElement> = {};
  private readonly said = new Map<string, string>();
  private now = { speed: 0, power: 0 };
  private hinted = "";

  constructor(stage: HTMLElement) {
    this.el.className = "flight"; this.el.hidden = true;
    this.el.innerHTML = `<div class="fl-side"><div class="fl-row fast"><i>Speed</i><b class="v"></b></div><div class="fl-row"><i>Height</i><b class="h"></b></div><div class="fl-row climb"><i>Climb</i><b class="c"></b></div><div class="fl-row"><i>Heading</i><b class="d"></b></div>
      <div class="fl-chips"><span class="gear">Gear</span><span class="flaps"></span><span class="spoil">Spoilers</span><span class="brake">Brake</span><span class="lamp">Lights</span></div></div>
      <div class="fl-dial"><svg viewBox="0 0 200 200" aria-hidden="true"><path class="sp-track" d="${arc(R, FROM, FROM + SWEEP)}"/><path class="sp-marks"/><path class="sp-speed" pathLength="1" d="${arc(R, FROM, FROM + SWEEP)}"/>
      <path class="sp-rtrack" d="${arc(R2, FROM, FROM + SWEEP)}"/><path class="sp-revs" pathLength="1" d="${arc(R2, FROM, FROM + SWEEP)}"/><path class="fl-lever" d="M${at(R2 - 6, 0)}L${at(R2 + 3, 0)}"/><path class="fl-want" d="M${at(R - 9, 0)}L${at(R + 6, 0)}"/>
      <text class="sp-n" x="100" y="113">0</text><text class="sp-unit" x="100" y="134"></text><text class="fl-foot" x="100" y="180"></text></svg></div>`;
    for (const n of ["v", "h", "c", "d", "gear", "flaps", "spoil", "brake", "lamp", "sp-marks", "sp-speed", "sp-revs", "fl-lever", "fl-want", "sp-n", "sp-unit", "fl-foot"]) this.q[n] = this.el.querySelector(`.${n}`) as HTMLElement & SVGElement;
    this.hint.className = "flight-hint"; this.hint.hidden = true;
    stage.append(this.el, this.hint);
  }
  private text(n: string, t: string): void { if (this.said.get(n) !== t) { this.said.set(n, t); this.q[n]!.textContent = t; } }
  private cls(n: string, t: string): void { const k = `.${n}`; if (this.said.get(k) !== t) { this.said.set(k, t); this.q[n]!.setAttribute("class", `${n} ${t}`); } }
  private css(n: string, p: "strokeDashoffset" | "opacity" | "transform", v: string): void { const k = `${p} ${n}`; if (this.said.get(k) !== v) { this.said.set(k, v); this.q[n]!.style[p] = v; } }

  /** On the flight deck, whose own screens tell the rest: one low line. */
  set deck(on: boolean) { if (this.said.get("deck") !== `${on}`) { this.said.set("deck", `${on}`); this.el.classList.toggle("deck", on); this.hint.classList.toggle("deck", on); } }
  update(dt: number, s: Shown | null): void {
    if (this.el.hidden !== !s) this.el.hidden = !s;
    if (!s) { this.now.speed = this.now.power = 0; return; }
    const u = SCALE[s.unit], n = this.now, ease = (r: number) => 1 - Math.exp(-Math.min(dt, 0.1) * r);
    if (this.said.get("unit") !== s.unit) { this.said.set("unit", s.unit); this.text("sp-unit", u.name); let d = ""; for (let v = 0; v <= u.top; v += u.step) { const a = FROM + SWEEP * v / u.top; d += `M${at(R - 2.5, a)}L${at(R + 2.5, a)}`; } this.q["sp-marks"]!.setAttribute("d", d); }
    const v = s.speed * u.k; n.speed += (Math.min(1, v / u.top) - n.speed) * ease(14); n.power += (s.power - n.power) * ease(12);
    this.text("sp-n", String(Math.round(v))); this.text("v", `${Math.round(v)} ${u.name}`);
    this.css("sp-speed", "strokeDashoffset", (1 - n.speed).toFixed(4)); this.css("sp-speed", "opacity", n.speed > 0.001 ? "1" : "0");
    this.css("sp-revs", "strokeDashoffset", (1 - n.power).toFixed(3)); this.css("sp-revs", "opacity", n.power > 0.002 ? "1" : "0"); this.cls("sp-revs", s.reverse ? "red" : "");
    const turn = (k: number) => `rotate(${(FROM + SWEEP * Math.min(1, k)).toFixed(1)}deg)`;
    this.css("fl-lever", "transform", turn(s.lever)); this.css("fl-want", "opacity", s.want === null ? "0" : "1"); if (s.want !== null) this.css("fl-want", "transform", turn(s.want * u.k / u.top));
    this.text("fl-foot", s.pilot);
    const m = s.above < 300 && s.above > 0.8 ? Math.round(s.above) : s.above <= 0.8 ? 0 : Math.round(s.height / 10) * 10;
    this.text("h", `${m.toLocaleString("en-US")} m`); const c = Math.round(s.climb * 2) / 2; this.text("c", `${c > 0 ? "+" : c < 0 ? "−" : ""}${Math.abs(c).toFixed(1)} m/s`);
    const h = Math.round(s.heading) % 360; this.text("d", `${String(h).padStart(3, "0")}° ${windName(h)}`);
    this.cls("gear", s.gear > 0.01 && s.gear < 0.99 ? "going" : s.gear > 0.5 ? "on" : ""); this.text("flaps", s.flaps ? `Flaps ${Math.round(s.flapDeg)}` : "Flaps"); this.cls("flaps", s.flapDeg > 0.6 ? "on" : "");
    this.cls("spoil", s.spoilers > 0.05 ? "on" : ""); this.cls("brake", s.brake || s.parked ? "on" : ""); this.cls("lamp", s.lights ? "on" : "");
  }
  /** A few words over the foot of the screen (null: none); `calm` for a warning's own colour. */
  say(html: string | null, warn = false): void {
    const k = `${warn}|${html ?? ""}`; if (k === this.hinted) return;
    this.hinted = k; this.hint.hidden = !html; this.hint.classList.toggle("warn", warn); if (html) this.hint.innerHTML = html;
  }
}

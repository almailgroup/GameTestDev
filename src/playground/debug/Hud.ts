import * as THREE from "three";
import { PAD_HELP } from "../../engine/core/Input";
import type { Player } from "../../engine/player/Player";
import { padIcon } from "../ui/padIcons";

/**
 * The readout in the corner of the view: what the player is doing and the numbers behind it, a graph
 * of speed over the last few seconds (green: moving, grey: asked for), and the controls.
 */

const HISTORY = 6;

export class Hud {
  private readonly box = document.createElement("div");
  private readonly rows = document.createElement("dl");
  private readonly graph = document.createElement("canvas");
  private readonly help = document.createElement("div");
  private readonly perf = document.createElement("div");
  private readonly toasts = document.createElement("div");
  /** the stamina bar, top left: the bar, a ghost of it that catches up when some is spent, and its fill */
  private readonly stamina = document.createElement("div");
  private readonly staminaGhost = document.createElement("i");
  private readonly staminaFill = document.createElement("b");
  private ghost = 1;
  private readonly samples: { t: number; v: number; want: number; air: boolean }[] = [];
  private time = 0;
  private last = 0;

  constructor(stage: HTMLElement) {
    this.box.className = "hud";
    this.graph.width = 440;
    this.graph.height = 110;
    this.graph.className = "hud-graph";
    this.graph.setAttribute("aria-label", "Speed over the last six seconds");
    this.box.append(this.rows, this.graph);
    this.help.className = "help";
    this.perf.className = "fps";
    this.stamina.className = "stamina";
    this.stamina.setAttribute("role", "meter");
    this.stamina.setAttribute("aria-label", "Stamina");
    this.stamina.setAttribute("aria-valuemin", "0");
    this.stamina.setAttribute("aria-valuemax", "100");
    const track = document.createElement("div");
    track.className = "stamina-track";
    track.append(this.staminaGhost, this.staminaFill);
    const label = document.createElement("span");
    label.className = "stamina-label";
    label.textContent = "Stamina";
    this.stamina.append(label, track);
    stage.append(this.stamina);
    this.toasts.className = "toasts";
    this.toasts.setAttribute("role", "status");
    stage.append(this.box, this.help, this.perf, this.toasts);
    this.setDevice("keyboard", false);
  }

  setDevice(device: "keyboard" | "controller", mouseLook: boolean): void {
    const key = `${device}|${mouseLook}`;
    if (this.help.dataset.key === key) return;
    this.help.dataset.key = key;
    const k = (s: string) => `<kbd>${s}</kbd>`;
    this.help.innerHTML = device === "controller"
      ? PAD_HELP.map(([b, what]) => `<span class="pad-item">${padIcon(b)} ${what}</span>`).join(" ")
      : `${k("WASD")} walk · hold ${k("Shift")} run · ${k("Space")} jump / climb · ${k("C")} crouch · click punch · ${k("M")} phone · ${k("G")} trip · ${k("F")} ball at you (${k("Shift")} heavy) · ${k("T")} throw where you look · right-click edit someone · ${mouseLook ? `mouse looks (${k("Esc")} to stop)` : "drag to look, double-click for mouse look"}`
        + `<br>${k("1")}–${k("7")} go to · ${k("R")} back to start · ${k("V")} physics view · ${k("P")} pause · ${k(".")} step · ${k("H")} hide this`;
  }

  /** A short notice that fades away (a controller connected). */
  toast(text: string): void {
    const t = document.createElement("div");
    t.className = "toast";
    t.textContent = text;
    this.toasts.append(t);
    setTimeout(() => t.classList.add("out"), 2600);
    setTimeout(() => t.remove(), 3100);
  }

  toggleHelp(): void {
    this.help.hidden = !this.help.hidden;
  }

  set visible(v: boolean) {
    this.box.hidden = !v;
  }

  update(dt: number, p: Player, fps: number, physicsMs: number, people: number, paused: boolean): void {
    // the stamina bar moves every frame (smooth); the ghost holds a moment, then slides down to it
    const st = p.stamina.value;
    this.ghost = st >= this.ghost ? st : Math.max(st, this.ghost - dt * 0.35);
    this.staminaFill.style.transform = `scaleX(${st})`;
    this.staminaGhost.style.transform = `scaleX(${this.ghost})`;
    this.stamina.classList.toggle("low", st < 0.3);
    this.stamina.classList.toggle("winded", p.stamina.winded);
    this.stamina.setAttribute("aria-valuenow", String(Math.round(st * 100)));
    const b = p.body, m = p.move;
    const speed = Math.hypot(b.velocity.x, b.velocity.z);
    const want = p.wantSpeed;
    if (dt > 0) {
      this.time += dt;
      this.samples.push({ t: this.time, v: speed, want, air: b.ground === "air" });
      while (this.samples.length && this.samples[0]!.t < this.time - HISTORY) this.samples.shift();
    }
    // the text only needs to change a few times a second
    this.last += dt;
    if (this.last < 0.1 && !paused) return;
    this.last = 0;
    const n = b.groundNormal;
    const slope = b.ground === "air" ? "–" : `${Math.round((Math.acos(Math.min(1, n.y)) * 180) / Math.PI)}°`;
    const deg = (r: number) => `${r >= 0 ? "" : "−"}${Math.abs((r * 180) / Math.PI).toFixed(1)}°`;
    const row = (k: string, v: string) => `<dt>${k}</dt><dd>${v}</dd>`;
    this.rows.innerHTML =
      row("Doing", `<b>${paused ? "Paused · " : ""}${p.active ? `physics: ${p.active.state}` : p.action === "sprint" ? "run" : p.action}</b>`) +
      (p.matcher && p.isMatching ? row("Clip", `<small>${p.matcher.clipName.replace(/^M_Neutral_/, "")} @ ${p.matcher.time.toFixed(2)} s</small>`) : "") +
      row("Speed", `${speed.toFixed(2)} m/s <small>(${(speed * 3.6).toFixed(1)} km/h)</small>`) +
      row("Gaits", `walk ${p.gaits.walk.toFixed(2)} · run ${p.gaits.sprint.toFixed(2)} m/s`) +
      row("Ground", `${b.ground === "ground" ? "standing" : b.ground === "steep" ? "too steep" : `in the air ${p.airTime.toFixed(2)} s`} · slope ${slope}`) +
      (p.active
        ? row("Body", `${p.active.debug.why ? `fell: ${p.active.debug.why} · ` : ""}steps ${Math.round(p.active.steps)} · lean ${p.active.debug.tilt.toFixed(0)}°`)
        : "") +
      row("Height", p.active
        ? `${p.active.ragdoll.where("pelvis", new THREE.Vector3()).y.toFixed(2)} m <small>(hips)</small>`
        : `${b.position.y.toFixed(2)} m · fall ${Math.max(0, -b.velocity.y).toFixed(1)} m/s`) +
      row("Knocked", p.rag.knock.age < 3 ? `${p.rag.knock.part} · ${p.rag.knock.dv.toFixed(2)} m/s <small>(whole body)</small>` : "–") +
      row("Landed", p.active && p.active.impact > 0 ? `${p.active.impact.toFixed(1)} m/s <small>(body hit the ground)</small>` : `${p.lastLanding.toFixed(1)} m/s`) +
      row("Lean", `fwd ${deg(m.leanFwd)} · side ${deg(m.leanSide)}`) +
      row("Hips", `${(p.ik.drop * 100).toFixed(0)} cm`) +
      row("Foot slide", `${(p.ik.slide * 100).toFixed(1)} cm/s <small>(feet that are down)</small>`) +
      row("Punch", p.lastStrike || "–") +
      row("Thrown", p.lastThrow || "–") +
      row("Body", `${p.character.mass} kg · ${(b.size.height).toFixed(2)} m · r ${(b.size.radius * 100).toFixed(0)} cm`);
    this.perf.textContent = `${Math.round(fps)} fps · physics ${physicsMs.toFixed(2)} ms · ${people + 1} people`;
    this.draw(p.gaits.sprint);
  }

  private draw(top: number): void {
    const c = this.graph, g = c.getContext("2d")!;
    const w = c.width, h = c.height, max = Math.max(top * 1.15, 1);
    g.clearRect(0, 0, w, h);
    g.strokeStyle = "rgba(0,0,0,0.08)";
    g.lineWidth = 1;
    g.font = "18px system-ui, sans-serif";
    g.fillStyle = "rgba(0,0,0,0.4)";
    for (let v = 2; v < max; v += 2) {
      const y = h - (v / max) * h;
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
      g.fillText(`${v}`, 4, y - 3);
    }
    if (this.samples.length < 2) return;
    const x = (t: number) => w - ((this.time - t) / HISTORY) * w;
    // shade the time spent in the air
    g.fillStyle = "rgba(229,72,77,0.12)";
    for (const s of this.samples) if (s.air) g.fillRect(x(s.t) - 1.5, 0, 3, h);
    const line = (key: "v" | "want", color: string, width: number) => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      this.samples.forEach((s, i) => { const y = h - (s[key] / max) * h; if (i) g.lineTo(x(s.t), y); else g.moveTo(x(s.t), y); });
      g.stroke();
    };
    line("want", "rgba(90,98,110,0.7)", 2);
    line("v", "#2fa34a", 3);
  }
}

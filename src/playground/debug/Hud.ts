import * as THREE from "three";
import type { Device } from "../../engine/core/Input";
import type { Player } from "../../engine/player/Player";
import { CONTROLS, type Control } from "../ui/controls";
import { keysHtml } from "../ui/notices";

/** what the developers' keys and buttons do besides (playground/dev), on foot */
const DEV_CONTROLS: Record<Device, readonly Control[]> = {
  keyboard: [[["R"], "back to the start"], [["1–9"], "go to"], [["G"], "trip"], [["F"], "ball at you (+Shift heavy)"], [["T"], "throw where you look"], [["Right-click"], "edit someone"], [[";"], "physics view"], [["J"], "haze"], [["."], "step"], [["H"], "hide this"]],
  controller: [[["B"], "stumble"], [["Y"], "throw a ball"], [["LB"], "ball at you (+RT heavy)"], [["↓"], "physics view"], [["← →"], "test spots"]],
  touch: [],
};
/** the controls in short, for one line: the first words of what each does */
const brief = (list: readonly Control[], device: Device, padId: string) => list.map(([keys, what]) => `<span class="pad-item">${keysHtml(keys, device, padId)} ${what.split(/[;,:]/)[0]!.toLowerCase()}</span>`).join(" ");

/**
 * The developers' readout (`?dev=1`) in the corner of the view: what the player is doing and the
 * numbers behind it, a graph of speed over the last few seconds (green: moving, grey: asked for), and
 * every control along the bottom.
 */

const HISTORY = 6;

export class Hud {
  private readonly box = document.createElement("div");
  private readonly rows = document.createElement("dl");
  private readonly graph = document.createElement("canvas");
  private readonly help = document.createElement("div");
  private readonly perf = document.createElement("div");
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
    stage.append(this.box, this.help, this.perf);
    this.setDevice("keyboard");
  }

  /** The controls shown: for the keyboard or a controller, on foot or (`driving`) at the wheel. */
  setDevice(device: Device, driving = false, padId = ""): void {
    const key = `${device}|${driving}|${padId}`;
    if (this.help.dataset.key === key) return;
    this.help.dataset.key = key;
    const of = (title: string) => CONTROLS[device].find(g => g.title === title)?.controls ?? [];
    this.help.innerHTML = brief([...of(driving ? "At the wheel" : "On foot"), ...of("Anywhere"), ...(driving ? [] : DEV_CONTROLS[device])], device, padId);
  }

  toggleHelp(): void {
    this.help.hidden = !this.help.hidden;
  }

  /** the numbers and the graph (without them only the frame rate's shown) */
  set visible(v: boolean) {
    this.box.hidden = !v;
    this.last = 0;
  }

  update(dt: number, p: Player, fps: number, physicsMs: number, people: number, paused: boolean, drawn?: { people: number; ground?: { chunks: number; of: number; triangles: number } }): void {
    const b = p.body, m = p.move;
    const speed = Math.hypot(b.velocity.x, b.velocity.z);
    const want = p.wantSpeed;
    // (the graph's only drawn with the numbers)
    if (dt > 0 && !this.box.hidden) {
      this.time += dt;
      this.samples.push({ t: this.time, v: speed, want, air: b.ground === "air" });
      while (this.samples.length && this.samples[0]!.t < this.time - HISTORY) this.samples.shift();
    }
    // the text only needs to change a few times a second
    // (by the clock on the wall: paused, or in slow motion, it still keeps up, and no faster)
    const now = performance.now();
    if (now - this.last < 100) return;
    this.last = now;
    if (this.box.hidden) {
      const text = `${Math.round(fps)} fps`;
      if (this.perf.textContent !== text) this.perf.textContent = text;
      return;
    }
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
    const seen = drawn ? ` (${drawn.people + 1} in view)` : "";
    const ground = drawn?.ground ? ` · ground ${drawn.ground.chunks}/${drawn.ground.of} chunks, ${Math.round(drawn.ground.triangles / 1000)}k triangles` : "";
    this.perf.textContent = `${Math.round(fps)} fps · physics ${physicsMs.toFixed(2)} ms · ${people + 1} people${seen}${ground}`;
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

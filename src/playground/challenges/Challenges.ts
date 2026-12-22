import * as THREE from "three";
import { ENV } from "../../world/env/shared";
import "./challenges.css";
import type { Course } from "./course";
import { clock, Records, Run, type Store } from "./run";

/**
 * The driving challenges in the world: a beacon at each one's start (drive into it and stop, or
 * pick it from the menu), its gates standing over the road (the next one lit, a light rising from
 * it, an arrow over your car pointing to it), the clock and the gates left at the top of the
 * screen, and a card at the finish with your time and your best.
 */

export interface ChallengeHooks {
  scene: THREE.Scene;
  stage: HTMLElement;
  store: Store;
  toast: (text: string) => void;
  /** the vehicle being driven (where, how fast, m/s), or null when on foot */
  vehicle: () => { x: number; y: number; z: number; speed: number } | null;
  /** where you are, on foot or at the wheel */
  you: () => { x: number; y: number; z: number };
  /** put you at a challenge's start, at the wheel of its vehicle (false: no room for one) */
  place: (c: Course) => boolean;
  /** getting in or out (animated) right now */
  boarding: () => boolean;
  /** keep the vehicle still (the countdown) */
  hold: (on: boolean) => void;
  /** the mini map: shown the course */
  showCourse: (c: { path: [number, number][]; gates: [number, number][]; next: number } | null) => void;
  /** a light rumble */
  rumble?: (strong: number, weak: number, ms: number) => void;
  /** how the controls are shown (results card hints) */
  device: () => "keyboard" | "controller" | "touch";
}

const NEXT = new THREE.Color("#3fe0ff"), LATER = new THREE.Color("#9fd8ff"), FINISH = new THREE.Color("#ffd166");
/** the start beacons: how near counts as in, m, and how long to sit still there */
const START_R = 13, START_WAIT = 1.2;

interface GateMesh { group: THREE.Group; mats: THREE.MeshBasicMaterial[] }

export class Challenges {
  readonly records: Records;
  private run: Run | null = null;
  private gates: GateMesh[] = [];
  private gateGeos: THREE.BufferGeometry[] = [];
  private readonly root = new THREE.Group();
  private readonly beacons: THREE.Group[] = [];
  private readonly beam: THREE.Mesh;
  private readonly arrow: THREE.Mesh;
  private readonly hud = document.createElement("div");
  private readonly count = document.createElement("div");
  private readonly card = document.createElement("div");
  private last: { x: number; y: number; z: number } | null = null;
  /** in a start beacon: which, and for how long (still) */
  private inStart: { c: Course; t: number; told: boolean } | null = null;
  private lastBeacon: Course | null = null;
  private waitingIn = false;
  private holding = false;
  private hudKey = "";
  private shownCount = -1;
  /** the results card is up */
  carding = false;
  /** the course just finished (for "again") */
  private lastCourse: Course | null = null;

  constructor(readonly courses: Course[], private readonly h: ChallengeHooks) {
    this.records = new Records(h.store);
    this.root.name = "challenges";
    h.scene.add(this.root);
    for (const c of courses) this.beacons.push(this.beacon(c));
    // the light over the next gate, seen from far off
    this.beam = new THREE.Mesh(column(1.1, 140), glow("#3fe0ff", 0.55, true));
    this.beam.visible = false;
    this.beam.renderOrder = 5;
    this.root.add(this.beam);
    // the arrow over the car
    const s = new THREE.Shape();
    s.moveTo(0, 1.5); s.lineTo(1.1, -0.3); s.lineTo(0.42, -0.3); s.lineTo(0.42, -1.2); s.lineTo(-0.42, -1.2); s.lineTo(-0.42, -0.3); s.lineTo(-1.1, -0.3); s.closePath();
    const ag = new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: false });
    ag.rotateX(Math.PI / 2);
    this.arrow = new THREE.Mesh(ag, new THREE.MeshBasicMaterial({ color: "#3fe0ff", transparent: true, opacity: 0.92, depthTest: false, fog: false }));
    this.arrow.renderOrder = 999;
    this.arrow.scale.setScalar(0.42);
    this.arrow.visible = false;
    this.root.add(this.arrow);

    this.hud.className = "ch-hud";
    this.hud.hidden = true;
    this.count.className = "ch-count";
    this.count.hidden = true;
    this.card.className = "ch-card";
    this.card.hidden = true;
    h.stage.append(this.hud, this.count, this.card);
  }

  /** the challenge being driven (or counting down), if any */
  get current(): Course | null { return this.run?.course ?? null; }
  /** the go under way, for the tests in the browser */
  get state(): { id: string; phase: string; time: number; next: number; of: number } | null {
    const r = this.run;
    return r ? { id: r.course.id, phase: r.phase, time: r.time, next: r.next, of: r.course.gates.length } : null;
  }

  /** Start a challenge from the menu: to its start, at the wheel, and the countdown. */
  start(c: Course): void {
    this.stop(false);
    if (!this.h.place(c)) { this.h.toast("No room for a vehicle at the start"); return; }
    this.begin(c);
  }

  /** Start where you are (you've driven into its beacon and stopped). */
  private begin(c: Course): void {
    this.closeCard();
    this.run = new Run(c, this.records.get(c.id));
    this.waitingIn = true;
    this.last = null;
    this.build(c);
    for (const b of this.beacons) b.visible = false;
    this.h.showCourse({ path: c.path.map(p => [p.x, p.z]), gates: c.gates.map(g => [g.x, g.z]), next: 0 });
    this.h.toast(`${c.name}: ${c.gates.length} gates, ${(c.length / 1000).toFixed(1)} km${this.records.get(c.id) ? ` · best ${clock(this.records.get(c.id)!)}` : ""}`);
  }

  /** Give up the challenge under way. */
  stop(say = true): void {
    if (!this.run) return;
    if (say && this.run.phase !== "finished") this.h.toast(`${this.run.course.name}: abandoned`);
    this.run = null;
    this.clearGates();
    this.setHold(false);
    this.hud.hidden = true;
    this.count.hidden = true;
    this.beam.visible = this.arrow.visible = false;
    for (const b of this.beacons) b.visible = true;
    this.h.showCourse(null);
    document.body.classList.remove("ch-on");
  }

  /** Once a frame, after the vehicles have moved. `paused`: the game's paused (the clock stops). */
  update(dt: number, paused: boolean, time: number): void {
    const v = this.h.vehicle(), you = this.h.you();
    const r = this.run;
    for (const [i, b] of this.beacons.entries()) if (b.visible) (b.children[1] as THREE.Mesh).rotation.y = time * 0.6 + i;
    if (!r) { this.startBeacons(dt, v, you, paused); return; }
    if (paused) { this.last = v ? { x: v.x, y: v.y, z: v.z } : null; this.draw(v, you, time); return; }
    // (moved a long way at once: put somewhere else, by the map or a teleport; the go's over)
    if (this.last && v && Math.hypot(v.x - this.last.x, v.z - this.last.z) > 120) { this.stop(); return; }
    // (the countdown waits for you to be in the seat)
    if (r.phase === "countdown" && (this.waitingIn || !v)) {
      if (v && !this.h.boarding()) this.waitingIn = false;
      this.setHold(!!v);
      this.draw(v, you, time);
      return;
    }
    const was = r.next;
    const what = r.update(dt, v ? this.last ?? v : null, v);
    this.last = v ? { x: v.x, y: v.y, z: v.z } : null;
    if (r.phase === "countdown") this.setHold(true);
    if (what === "go") { this.setHold(false); this.h.rumble?.(0.3, 0.5, 160); }
    if (what === "gate") {
      this.h.rumble?.(0.15, 0.4, 70);
      this.hud.classList.remove("flash"); void this.hud.offsetWidth; this.hud.classList.add("flash");
    }
    if (r.next !== was) {
      this.styleGates();
      this.h.showCourse({ path: r.course.path.map(p => [p.x, p.z]), gates: r.course.gates.map(g => [g.x, g.z]), next: r.next });
    }
    if (what === "finish") this.finish(r);
    this.draw(v, you, time);
  }

  // ---- the start beacons ------------------------------------------------------------------------

  /** in a vehicle that's been out of every start ring since it was got into */
  private droveIn = false;

  private startBeacons(dt: number, v: ReturnType<ChallengeHooks["vehicle"]>, you: { x: number; y: number; z: number }, paused: boolean): void {
    this.hud.hidden = true;
    this.count.hidden = true;
    const at = v ?? you;
    // (only driving in counts: a car got into inside the ring, as by the start of the game, isn't asking for a race)
    if (!v) this.droveIn = false;
    const c = this.courses.find(c => Math.hypot(c.start.x - at.x, c.start.z - at.z) < START_R && Math.abs(c.start.y - at.y) < 8) ?? null;
    if (!c) { this.inStart = null; this.lastBeacon = null; if (v) this.droveIn = true; return; }
    if (v && !this.droveIn) return;
    if (!this.inStart || this.inStart.c !== c) this.inStart = { c, t: 0, told: false };
    const s = this.inStart;
    if (!s.told && this.lastBeacon !== c) {
      s.told = true;
      this.lastBeacon = c;
      const best = this.records.get(c.id);
      this.h.toast(v ? `${c.name}: stop here to start${best ? ` · best ${clock(best)}` : ""}` : `${c.name}: drive in here and stop to start (bring a vehicle with B)`);
    }
    if (!v || paused || this.carding) return;
    s.t = Math.abs(v.speed) < 3 ? s.t + dt : 0;
    if (s.t >= START_WAIT) { this.inStart = null; this.begin(c); }
  }

  private beacon(c: Course): THREE.Group {
    const g = new THREE.Group();
    g.name = `start ${c.id}`;
    const ring = new THREE.Mesh(new THREE.RingGeometry(START_R - 1.4, START_R, 48), glow("#ffd166", 0.75));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.15;
    // (a low curtain of light round the ring: enough to find it by, never a wall across the view)
    const col = new THREE.Mesh(column(START_R - 0.5, 9), glow("#ffd166", 0.3, true));
    g.add(ring, col);
    g.position.set(c.start.x, c.start.y, c.start.z);
    this.root.add(g);
    return g;
  }

  // ---- the gates ------------------------------------------------------------------------------

  private build(c: Course): void {
    this.clearGates();
    const post = new THREE.BoxGeometry(0.7, 7.5, 0.7), bar = new THREE.BoxGeometry(1, 0.9, 0.7), band = new THREE.PlaneGeometry(1, 1.6);
    this.gateGeos = [post, bar, band];
    this.gates = c.gates.map((g, i) => {
      const last = i === c.gates.length - 1;
      const group = new THREE.Group();
      const m = glow(last ? "#ffd166" : "#3fe0ff", 0.9), mb = glow(last ? "#ffd166" : "#3fe0ff", 0.35);
      mb.side = THREE.DoubleSide;
      const w = g.width;
      for (const sx of [-1, 1]) { const p = new THREE.Mesh(post, m); p.position.set(sx * w / 2, 3.75, 0); group.add(p); }
      const top = new THREE.Mesh(bar, m); top.scale.x = w + 0.7; top.position.y = 7.5; group.add(top);
      const ban = new THREE.Mesh(band, mb); ban.scale.x = w; ban.position.y = 6.3; group.add(ban);
      group.position.set(g.x, g.y, g.z);
      group.rotation.y = g.heading;
      this.root.add(group);
      return { group, mats: [m, mb] };
    });
    this.styleGates();
  }

  private clearGates(): void {
    for (const g of this.gates) {
      this.root.remove(g.group);
      g.group.traverse(o => { if (o instanceof THREE.Mesh) (o.material as THREE.Material).dispose(); });
    }
    this.gates = [];
    for (const g of this.gateGeos) g.dispose();
    this.gateGeos = [];
  }

  /** the next gate lit, the one after it fainter, the rest out of sight */
  private styleGates(): void {
    const r = this.run;
    if (!r) return;
    this.gates.forEach((g, i) => {
      const last = i === this.gates.length - 1;
      g.group.visible = i >= r.next && i <= r.next + 1;
      const base = last ? FINISH : i === r.next ? NEXT : LATER;
      g.mats[0]!.color.copy(base);
      g.mats[0]!.opacity = i === r.next ? 0.95 : 0.4;
      g.mats[1]!.color.copy(base);
      g.mats[1]!.opacity = i === r.next ? 0.35 : 0.12;
    });
    const n = r.gate;
    if (n) {
      this.beam.position.set(n.x, n.y, n.z);
      (this.beam.material as THREE.MeshBasicMaterial).color.copy(r.next === this.gates.length - 1 ? FINISH : NEXT);
    }
  }

  private setHold(on: boolean): void {
    if (on === this.holding) return;
    this.holding = on;
    this.h.hold(on);
  }

  // ---- what's shown ---------------------------------------------------------------------------

  private draw(v: ReturnType<ChallengeHooks["vehicle"]>, you: { x: number; y: number; z: number }, time: number): void {
    const r = this.run;
    if (!r) return;
    document.body.classList.add("ch-on");
    const g = r.gate;
    this.beam.visible = !!g;
    // the arrow over the car (or over you), pointing at the next gate
    const at = v ?? you;
    if (g) {
      this.arrow.visible = true;
      this.arrow.position.set(at.x, at.y + (v ? 2.9 : 2.5) + Math.sin(time * 3) * 0.12, at.z);
      const dx = g.x - at.x, dz = g.z - at.z, dy = g.y - at.y, d = Math.hypot(dx, dz);
      this.arrow.rotation.set(0, 0, 0);
      this.arrow.rotation.order = "YXZ";
      this.arrow.rotation.y = Math.atan2(dx, dz);
      // (its nose raised, so the camera behind sees its face)
      this.arrow.rotation.x = -0.45 - Math.atan2(dy, Math.max(d, 1)) * 0.6;
      // (the beam over the gate: thinner close by)
      this.beam.scale.set(Math.min(4, 0.6 + d / 300), 1, Math.min(4, 0.6 + d / 300));
    } else this.arrow.visible = false;
    // the countdown
    if (r.phase === "countdown") {
      const n = Math.ceil(r.count);
      if (n !== this.shownCount) {
        this.shownCount = n;
        this.count.hidden = false;
        this.count.textContent = this.waitingIn ? "" : String(n);
        this.count.classList.remove("pop"); void this.count.offsetWidth; this.count.classList.add("pop");
      }
      this.count.hidden = this.waitingIn;
    } else if (r.phase === "running" && r.time < 0.9) {
      if (this.shownCount !== 0) { this.shownCount = 0; this.count.hidden = false; this.count.textContent = "GO!"; this.count.classList.remove("pop"); void this.count.offsetWidth; this.count.classList.add("pop"); }
    } else { this.count.hidden = true; this.shownCount = -1; }
    // the clock, the gates, the best and how far to the next
    const best = this.records.get(r.course.id);
    const far = g ? Math.hypot(g.x - at.x, g.z - at.z) : 0;
    const key = `${r.course.id}|${r.phase}|${Math.floor(r.time * 10)}|${r.next}|${Math.round(far / 10)}|${!!v}`;
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.hud.hidden = false;
    const dist = far >= 1000 ? `${(far / 1000).toFixed(1)} km` : `${Math.round(far / 10) * 10} m`;
    this.hud.innerHTML = `<div class="ch-name">${r.course.name}</div>`
      + `<div class="ch-time">${clock(r.time)}</div>`
      + `<div class="ch-row"><span>Gate <b>${Math.min(r.next + 1, r.course.gates.length)}</b>/${r.course.gates.length}</span><span>${g ? dist : ""}</span><span>${best ? `Best ${clock(best)}` : "No best yet"}</span></div>`
      + (v ? "" : `<div class="ch-warn">Get back in a vehicle: gates count at the wheel</div>`);
  }

  private finish(r: Run): void {
    const res = r.result!;
    this.records.offer(r.course.id, res.time);
    this.lastCourse = r.course;
    this.run = null;
    this.clearGates();
    this.setHold(false);
    this.beam.visible = this.arrow.visible = false;
    this.hud.hidden = true;
    for (const b of this.beacons) b.visible = true;
    this.h.showCourse(null);
    document.body.classList.remove("ch-on");
    this.h.rumble?.(0.6, 0.6, 300);
    const medal = res.medal ? `<div class="ch-medal ${res.medal}">${res.medal[0]!.toUpperCase()}${res.medal.slice(1)}</div>` : "";
    const prev = res.previous;
    const diff = prev === null ? "Your first time" : res.record ? `New best: ${clock(prev - res.time)} faster` : `${clock(res.time - prev)} off your best`;
    const pad = this.h.device() === "controller", touch = this.h.device() === "touch";
    this.card.innerHTML = `<div class="ch-card-name">${r.course.name}</div>`
      + `<div class="ch-card-time">${clock(res.time)}</div>${medal}`
      + `<div class="ch-card-line${res.record ? " rec" : ""}">${diff}</div>`
      + `<div class="ch-card-line">Best ${clock(Math.min(res.time, prev ?? Infinity))} · par ${clock(r.course.par)} · ${(r.course.length / 1000).toFixed(1)} km</div>`
      + `<div class="ch-card-btns"><button type="button" data-a="again">${touch ? "" : pad ? "A " : "Enter "}Again</button><button type="button" data-a="close">${touch ? "" : pad ? "B " : "Esc "}Close</button></div>`;
    this.card.hidden = false;
    this.carding = true;
    this.card.querySelector<HTMLButtonElement>('[data-a="again"]')!.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); this.cardChoice("again"); });
    this.card.querySelector<HTMLButtonElement>('[data-a="close"]')!.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); this.cardChoice("close"); });
  }

  /** The results card's buttons (Enter / A again, Esc / B close; or tapped). */
  cardChoice(what: "again" | "close"): void {
    if (!this.carding) return;
    this.closeCard();
    if (what === "again" && this.lastCourse) this.start(this.lastCourse);
  }

  private closeCard(): void {
    this.carding = false;
    this.card.hidden = true;
  }
}

/** a see-through, glowing material, seen through the haze (and against a bright sky) */
function glow(colour: string, opacity: number, fading = false): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false, fog: false, toneMapped: false, vertexColors: fading, side: fading ? THREE.DoubleSide : THREE.FrontSide });
  if (!fading) return m;
  // a tube of light has no edge: it thins out towards its sides, gives way as the eye comes up to it
  // (inside it there's nothing to see), and is dimmer after dark, when a little goes a long way
  m.onBeforeCompile = sh => {
    sh.uniforms.uEnvNight = ENV.night;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTubeN, vTubeV;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvTubeN = normalMatrix * normal; vTubeV = -mvPosition.xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTubeN, vTubeV;\nuniform float uEnvNight;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        { float eye = length(vTubeV);
          float face = abs(dot(normalize(vTubeN), vTubeV / max(eye, 1e-3)));
          diffuseColor.a *= smoothstep(0.0, 0.75, face) * smoothstep(6.0, 34.0, eye) * (1.0 - 0.45 * uEnvNight); }`);
  };
  m.customProgramCacheKey = () => "challenge-tube";
  return m;
}

/** an open tube of light, fading out towards its top */
function column(r: number, h: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, h, 24, 6, true);
  g.translate(0, h / 2, 0);
  const pos = g.getAttribute("position")!, col = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / h;
    col.set([1, 1, 1, Math.pow(1 - t, 1.6)], i * 4);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 4));
  return g;
}

import { el } from "./panel";
import { apply, reset, save, type DevSettings } from "../settings";

/**
 * The playtest tools at the top of the panel: go to a part of the course, time (pause, step, slow
 * motion), what to show, and a slider for every number that shapes the movement, the feet and the
 * camera. Changes apply at once and are kept on this device; "Copy settings" puts them on the
 * clipboard as JSON to share, "Paste settings" reads them back.
 */

export interface ToolEvents {
  goTo(index: number): void;
  resetProps(): void;
  pause(on: boolean): void;
  step(): void;
  timeScale(v: number): void;
  physicsView(on: boolean): void;
  readout(on: boolean): void;
  /** trip the player (G) */
  trip(): void;
  /** throw a ball at you (F; Shift+F heavy), or from the camera where it looks (T) */
  ball(heavy: boolean, atYou: boolean): void;
  /** take the balls away */
  clearBalls(): void;
  /** a setting changed (gravity needs passing on to the physics) */
  changed(): void;
}

interface Num { label: string; min: number; max: number; step: number; get(): number; set(v: number): void; show?(v: number): string }

export function createTools(spots: { name: string; key: string }[], s: DevSettings, ev: ToolEvents) {
  const refreshers: (() => void)[] = [];
  const changed = () => { save(s); ev.changed(); };

  const number = (n: Num) => {
    const out = el("output");
    const input = el("input", { type: "range", min: n.min, max: n.max, step: n.step, "aria-label": n.label }) as HTMLInputElement;
    const show = (v: number) => (n.show ? n.show(v) : String(Number(v.toFixed(3))));
    input.addEventListener("input", () => { n.set(Number(input.value)); out.textContent = show(Number(input.value)); changed(); });
    refreshers.push(() => { input.value = String(n.get()); out.textContent = show(n.get()); });
    return el("label", { class: "pn-row" }, el("span", { class: "pn-label" }, n.label, out), input);
  };
  const check = (label: string, on: boolean, set: (v: boolean) => void) => {
    const c = el("input", { type: "checkbox" }) as HTMLInputElement;
    c.checked = on;
    c.addEventListener("change", () => set(c.checked));
    return { row: el("label", { class: "pn-check" }, c, label), box: c };
  };
  const section = (name: string, ...kids: Node[]) => el("section", { class: "pn-sec" }, el("h2", {}, name), ...kids);
  const group = (name: string, ...kids: Node[]) => el("details", { class: "pn-group" }, el("summary", {}, name), ...kids);
  const deg = (r: number) => `${Math.round((r * 180) / Math.PI)}°`;
  const m = s.move, f = s.feet, c = s.camera, pu = s.punch, fi = s.fight, rx = s.reflexes, fl = s.flag, st = s.stamina;

  // time
  let paused = false;
  const pauseBtn = el("button", { class: "pn-btn", type: "button", onclick: () => setPaused(!paused) }, "Pause");
  const setPaused = (on: boolean) => { paused = on; pauseBtn.textContent = on ? "Play" : "Pause"; ev.pause(on); };
  const slow = el("input", { type: "range", min: 0.05, max: 1, step: 0.05, value: 1, "aria-label": "Speed of everything" }) as HTMLInputElement;
  const slowOut = el("output", {}, "100%");
  slow.addEventListener("input", () => { slowOut.textContent = `${Math.round(Number(slow.value) * 100)}%`; ev.timeScale(Number(slow.value)); });

  const view = check("Show the physics (V)", false, v => ev.physicsView(v));
  const readout = check("Readout and speed graph", true, v => ev.readout(v));

  const copyBtn = el("button", { class: "pn-btn pn-small", type: "button", onclick: async () => {
    const text = JSON.stringify(s, null, 2);
    try { await navigator.clipboard.writeText(text); copyBtn.textContent = "Copied"; }
    catch { window.prompt("Copy these settings:", text); }
    setTimeout(() => { copyBtn.textContent = "Copy settings"; }, 1500);
  } }, "Copy settings");
  const pasteBtn = el("button", { class: "pn-btn pn-small", type: "button", onclick: () => {
    const text = window.prompt("Paste settings (JSON):");
    if (!text) return;
    try { apply(s, JSON.parse(text)); refresh(); changed(); } catch { window.alert("Those aren't settings this page understands."); }
  } }, "Paste settings");
  const resetBtn = el("button", { class: "pn-btn pn-small", type: "button", onclick: () => { reset(s); refresh(); changed(); } }, "Reset all");

  const sections = [
    section("Playtest",
      el("div", { class: "pn-grid" }, ...spots.map((sp, i) => el("button", { class: "pn-btn pn-small", type: "button", onclick: () => ev.goTo(i) }, el("kbd", {}, sp.key), " ", sp.name))),
      el("div", { class: "pn-line" },
        el("button", { class: "pn-btn pn-small", type: "button", onclick: () => ev.resetProps() }, "Put the crates back"),
        el("button", { class: "pn-btn pn-small", type: "button", onclick: () => ev.trip() }, el("kbd", {}, "G"), " Trip")),
      el("div", { class: "pn-line" },
        el("button", { class: "pn-btn pn-small", type: "button", onclick: () => ev.ball(false, true) }, el("kbd", {}, "F"), " Football at you"),
        el("button", { class: "pn-btn pn-small", type: "button", onclick: () => ev.ball(true, true) }, el("kbd", {}, "⇧F"), " Medicine ball at you")),
      el("div", { class: "pn-line" },
        el("button", { class: "pn-btn pn-small", type: "button", onclick: () => ev.ball(false, false) }, el("kbd", {}, "T"), " Throw where you look"),
        el("button", { class: "pn-btn pn-small", type: "button", onclick: () => ev.clearBalls() }, "Clear balls")),
      el("div", { class: "pn-line pn-gap" }, pauseBtn, el("button", { class: "pn-btn", type: "button", onclick: () => { if (!paused) setPaused(true); ev.step(); } }, "Step")),
      el("label", { class: "pn-row" }, el("span", { class: "pn-label" }, "Speed of everything", slowOut), slow, el("span", { class: "pn-ends" }, el("span", {}, "slow motion"), el("span", {}, "normal"))),
      view.row,
      readout.row,
    ),
    section("Tuning",
      group("Moving",
        number({ label: "Walk pace", min: 0.5, max: 2, step: 0.01, get: () => m.walkPace, set: v => { m.walkPace = v; }, show: v => `${Math.round(v * 100)}%` }),
        number({ label: "Run pace", min: 0.4, max: 1.5, step: 0.01, get: () => m.sprintPace, set: v => { m.sprintPace = v; }, show: v => `${Math.round(v * 100)}%` }),
        number({ label: "Speeding up (m/s²)", min: 2, max: 25, step: 0.5, get: () => m.accel, set: v => { m.accel = v; } }),
        number({ label: "Slowing down (m/s²)", min: 2, max: 30, step: 0.5, get: () => m.decel, set: v => { m.decel = v; } }),
        number({ label: "Turning at a walk (rad/s)", min: 2, max: 25, step: 0.5, get: () => m.turnWalk, set: v => { m.turnWalk = v; } }),
        number({ label: "Turning at a run (rad/s)", min: 1, max: 15, step: 0.25, get: () => m.turnSprint, set: v => { m.turnSprint = v; } }),
        number({ label: "Control in the air", min: 0, max: 1, step: 0.05, get: () => m.airControl, set: v => { m.airControl = v; }, show: v => `${Math.round(v * 100)}%` }),
        number({ label: "Jump height (m)", min: 0.1, max: 1.5, step: 0.05, get: () => m.jumpHeight, set: v => { m.jumpHeight = v; } }),
        number({ label: "Lean", min: 0, max: 1.5, step: 0.05, get: () => m.lean, set: v => { m.lean = v; } }),
        number({ label: "Most lean", min: 0, max: 0.6, step: 0.01, get: () => m.maxLean, set: v => { m.maxLean = v; }, show: deg }),
        number({ label: "Gravity (m/s²)", min: 1, max: 30, step: 0.1, get: () => s.gravity, set: v => { s.gravity = v; } }),
      ),
      group("Feet",
        number({ label: "Foot placement", min: 0, max: 1, step: 0.05, get: () => f.weight, set: v => { f.weight = v; }, show: v => `${Math.round(v * 100)}%` }),
        number({ label: "Foot locking", min: 0, max: 1, step: 0.05, get: () => f.lock, set: v => { f.lock = v; }, show: v => `${Math.round(v * 100)}%` }),
        number({ label: "Locked foot lets go at (m)", min: 0.1, max: 0.6, step: 0.01, get: () => f.lockReach, set: v => { f.lockReach = v; } }),
        number({ label: "Feet follow the slope", min: 0, max: 1, step: 0.05, get: () => f.tilt, set: v => { f.tilt = v; }, show: v => `${Math.round(v * 100)}%` }),
        number({ label: "Hips drop up to (m)", min: 0, max: 0.6, step: 0.01, get: () => f.maxDrop, set: v => { f.maxDrop = v; } }),
        number({ label: "Feet lift up to (m)", min: 0, max: 0.6, step: 0.01, get: () => f.maxLift, set: v => { f.maxLift = v; } }),
      ),
      group("Wind (flag)",
        number({ label: "Wind speed (m/s)", min: 0, max: 20, step: 0.5, get: () => fl.wind, set: v => { fl.wind = v; } }),
        number({ label: "Gusts", min: 0, max: 1, step: 0.05, get: () => fl.gusts, set: v => { fl.gusts = v; }, show: v => `${Math.round(v * 100)}%` }),
        number({ label: "Blowing towards", min: 0, max: 360, step: 5, get: () => fl.direction, set: v => { fl.direction = v; }, show: v => `${v}°` }),
      ),
      group("Stamina",
        number({ label: "Running from full to empty", min: 3, max: 60, step: 1, get: () => st.runFor, set: v => { st.runFor = v; }, show: v => `${v} s` }),
        number({ label: "Refill from empty (standing)", min: 1, max: 30, step: 0.5, get: () => st.refill, set: v => { st.refill = v; }, show: v => `${v} s` }),
        number({ label: "Rest before it comes back", min: 0, max: 3, step: 0.1, get: () => st.delay, set: v => { st.delay = v; }, show: v => `${v.toFixed(1)} s` }),
        number({ label: "A punch costs", min: 0, max: 0.3, step: 0.01, get: () => st.punch, set: v => { st.punch = v; }, show: v => `${Math.round(v * 100)}%` }),
        number({ label: "A jump costs", min: 0, max: 0.3, step: 0.01, get: () => st.jump, set: v => { st.jump = v; }, show: v => `${Math.round(v * 100)}%` }),
        number({ label: "Winded: run again at", min: 0.05, max: 0.9, step: 0.05, get: () => st.winded, set: v => { st.winded = v; }, show: v => `${Math.round(v * 100)}%` }),
      ),
      group("Fighting",
        number({ label: "Punch strength", min: 0.2, max: 4, step: 0.05, get: () => pu.strength, set: v => { pu.strength = v; }, show: v => `${Math.round(v * 100)}%` }),
        number({ label: "How tough people are", min: 0.3, max: 4, step: 0.05, get: () => fi.toughness, set: v => { fi.toughness = v; }, show: v => `${Math.round(v * 100)}%` }),
        number({ label: "Hits taken standing, below (stun)", min: 0, max: 1.5, step: 0.05, get: () => fi.flinch, set: v => { fi.flinch = v; }, show: v => v.toFixed(2) }),
        number({ label: "People who fight back", min: 0, max: 1, step: 0.05, get: () => fi.fightBack, set: v => { fi.fightBack = v; }, show: v => `${Math.round(v * 100)}%` }),
        number({ label: "How hard they punch", min: 0, max: 2, step: 0.05, get: () => fi.strength, set: v => { fi.strength = v; }, show: v => `${Math.round(v * 100)}%` }),
      ),
      group("Body reactions",
        number({ label: "Muscle strength", min: 0, max: 2.5, step: 0.05, get: () => rx.muscle, set: v => { rx.muscle = v; }, show: v => `${Math.round(v * 100)}%` }),
        number({ label: "Fights to stay up", min: 0, max: 2.5, step: 0.05, get: () => rx.balance, set: v => { rx.balance = v; }, show: v => `${Math.round(v * 100)}%` }),
        number({ label: "Most steps to catch themselves", min: 0, max: 10, step: 1, get: () => rx.steps, set: v => { rx.steps = v; } }),
        number({ label: "Leans this far before falling", min: 10, max: 70, step: 1, get: () => rx.giveUp, set: v => { rx.giveUp = v; }, show: v => `${v}°` }),
        number({ label: "Arms brace a fall", min: 0, max: 1, step: 0.05, get: () => rx.brace, set: v => { rx.brace = v; }, show: v => `${Math.round(v * 100)}%` }),
        number({ label: "Comes round from a blow (per s)", min: 0.1, max: 3, step: 0.05, get: () => rx.recover, set: v => { rx.recover = v; } }),
        number({ label: "Falling faster than this goes limp (m/s)", min: 4, max: 30, step: 0.5, get: () => rx.fallSpeed, set: v => { rx.fallSpeed = v; } }),
        number({ label: "A knocked part comes back in (s)", min: 0.1, max: 2, step: 0.05, get: () => rx.flinch, set: v => { rx.flinch = v; } }),
        number({ label: "A knock this big takes you off your feet (m/s)", min: 0.1, max: 3, step: 0.05, get: () => rx.shrug, set: v => { rx.shrug = v; } }),
      ),
      group("Camera",
        number({ label: "Distance (m)", min: 1, max: 10, step: 0.1, get: () => c.distance, set: v => { c.distance = v; } }),
        number({ label: "Over the shoulder (m)", min: -1, max: 1, step: 0.05, get: () => c.shoulder, set: v => { c.shoulder = v; } }),
        number({ label: "Looks at height", min: 0.4, max: 1.2, step: 0.01, get: () => c.height, set: v => { c.height = v; }, show: v => `${Math.round(v * 100)}%` }),
        number({ label: "Field of view", min: 30, max: 100, step: 1, get: () => c.fov, set: v => { c.fov = v; }, show: v => `${v}°` }),
        number({ label: "Follow", min: 2, max: 30, step: 0.5, get: () => c.follow, set: v => { c.follow = v; } }),
      ),
      el("div", { class: "pn-line" }, copyBtn, pasteBtn, resetBtn),
      el("p", { class: "pn-hint" }, "Changes apply at once and are kept on this device."),
    ),
  ];

  const refresh = () => { for (const r of refreshers) r(); };
  refresh();

  return {
    sections,
    get paused() { return paused; },
    setPaused,
    /** for the V key */
    togglePhysicsView(): void { view.box.checked = !view.box.checked; ev.physicsView(view.box.checked); },
  };
}

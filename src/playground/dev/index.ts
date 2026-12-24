import type * as THREE from "three";
import type { CharacterAssets } from "../../engine/character/assets";
import { newSeed } from "../../engine/character/params";
import { personFor } from "../../engine/character/people/look";
import type { Soundscape } from "../../engine/audio/Soundscape";
import type { Device, Input, PadButton } from "../../engine/core/Input";
import type { Player } from "../../engine/player/Player";
import type { Environment } from "../../world/env/Environment";
import type { FogSetting } from "../../world/env/fogSetting";
import type { SkySetting } from "../../world/env/skySetting";
import { Hud } from "../debug/Hud";
import { PhysicsView } from "../debug/PhysicsView";
import type { DevSettings } from "../settings";
import { createTools, type ToolEvents } from "../ui/devtools";
import type { Notices } from "../ui/notices";
import { createPanel, type PanelEvents } from "../ui/panel";
import type { Pause } from "../ui/pause";
import { createSkyTools } from "../ui/skytools";
import { createSoundTools } from "../ui/soundtools";
import type { TouchControls } from "../ui/touch";
import "./dev.css";

/**
 * The developers' tools, there with `?dev=1` in the address and only then (engine/core/dev.ts): the
 * side panel, the readouts, the physics view, and their keys and buttons. The game's own code brings
 * this in with one `import()`, so nobody else downloads it.
 */

export interface DevDeps {
  app: HTMLElement;
  stage: HTMLElement;
  scene: THREE.Scene;
  assets: CharacterAssets;
  input: Input;
  player: Player;
  env: Environment;
  sky: SkySetting;
  fog: FogSetting;
  sound: Soundscape;
  settings: DevSettings;
  pause: Pause;
  notices: Notices;
  touch: TouchControls | null;
  /** places to go: the panel's list, and the number keys */
  spots: { name: string; key: string }[];
  goTo: (i: number) => void;
  step: () => void;
  timeScale: (v: number) => void;
  /** the tuning's gravity changed */
  gravity: () => void;
  /** what the world itself has to say, in the corner with the readout: worked out twice a second */
  stats?: () => string;
  /** the readout's there to begin with */
  readout: boolean;
  /** the small world's: whom the panel edits, and its balls (small.ts) */
  people?: PanelEvents;
  balls?: Pick<ToolEvents, "ball" | "clearBalls">;
}

/** the frame, for the keys: the game has the controls (not the map, the phone, photo mode, the flying camera) */
export interface DevKeys { world: boolean; pad: (b: PadButton) => boolean; paused: boolean; driving: boolean; riding: boolean }
/** and for the numbers */
export interface DevFrame { dt: number; real: number; fps: number; physicsMs: number; paused: boolean; driving: boolean; device: Device; people: number; capsules: Parameters<PhysicsView["update"]>[1]; bodies: Parameters<PhysicsView["update"]>[2]; drawn?: Parameters<Hud["update"]>[6] }

export function mountDev(d: DevDeps) {
  const { input, player, pause, stage } = d;
  document.body.classList.add("dev");
  const view = new PhysicsView(d.scene), hud = new Hud(stage);
  hud.visible = d.readout;
  // the world's own numbers (with the readout, when it's ticked)
  const stats = document.createElement("div");
  stats.className = "real-stats";
  stats.hidden = !d.readout;
  if (d.stats) stage.append(stats);

  const tools = createTools(d.spots, d.settings, pause, {
    goTo: d.goTo, step: d.step, timeScale: d.timeScale, changed: d.gravity, resetProps: () => {},
    physicsView: on => { view.visible = on; }, relaxed: on => { player.style = on ? "Relaxed" : "Neutral"; },
    readout: on => { hud.visible = on; stats.hidden = !on; }, trip: () => player.trip(),
    ball: d.balls?.ball ?? (() => {}), clearBalls: d.balls?.clearBalls ?? (() => {}),
  }, d.readout);
  const panel = createPanel(d.app, [...d.assets.clips.keys()].filter(n => n !== "A_TPose").sort(), d.people ?? {
    change: p => player.apply(p),
    randomise: () => { player.apply({ ...personFor(newSeed()), mannequin: player.params.mannequin }); panel.show(player.character.params, "You", true); },
    clip: name => { player.override = name; },
    crowd: () => {}, newCrowd: () => {}, lineUp: () => {}, backToYou: () => {},
  }, [createSkyTools(d.env, d.sky), createSoundTools(d.sound), ...tools.sections]);
  panel.show(player.character.params, "You", true);
  d.touch?.addTop("⚙", "Playtest panel", () => document.body.classList.toggle("show-panel"));

  let wait = 0;
  return {
    tools, panel, view, hud,
    keys(k: DevKeys): void {
      if (k.world && input.tapped("KeyR")) d.goTo(0);
      if (k.world) d.spots.forEach((s, i) => { if (s.key && input.tapped(`Digit${s.key}`)) d.goTo(i); });
      if (!k.driving && (input.tapped("Semicolon") || k.pad("Down"))) tools.togglePhysicsView();
      if (k.world && input.tapped("Period")) { pause.setPaused(true); d.step(); }
      if (input.tapped("KeyH")) hud.toggleHelp();
      if (input.tapped("KeyJ")) d.notices.toast(d.fog.toggle() ? "Haze on" : "Haze off");
      if (k.world && (input.tapped("KeyG") || k.pad("B")) && !k.paused && !k.driving && !k.riding) { player.trip(); input.rumble(0.45, 0.35, 160); }
    },
    frame(f: DevFrame): void {
      hud.setDevice(f.device, f.driving, input.padId);
      view.update(player, f.capsules, f.bodies);
      hud.update(f.dt, player, f.fps, f.physicsMs, f.people, f.paused, f.drawn);
      wait -= f.real;
      if (d.stats && wait <= 0) { wait = 0.5; stats.textContent = d.stats(); }
    },
  };
}
export type Dev = ReturnType<typeof mountDev>;

import { lastStart } from "../../engine/core/lastStart";
import type * as THREE from "three";
import type { Soundscape } from "../../engine/audio/Soundscape";
import type { Quality } from "../../engine/core/device";
import { COMFORT } from "../../engine/core/FollowCamera";
import type { Input } from "../../engine/core/Input";
import { applyRows, options, PICTURE_ROWS, type Options } from "../../engine/core/options";
import { WEATHER_NAMES, type Environment } from "../../world/env/Environment";
import type { SkySetting } from "../../world/env/skySetting";
import type { Drive } from "../drive/Drive";
import type { DevSettings } from "../settings";
import type { GraphicsEngine } from "./engine";
import type { FlyLabels } from "./FlyLabels";
import { fullScreen } from "./fullScreen";
import type { Notices } from "./notices";
import type { MenuSettings } from "./menuModel";
import { buildPages, clock, resetPage, restartWatch } from "./settingsModel";
import type { TouchControls } from "./touch";

/**
 * The player's settings tied to the game, the same in both worlds: everything that isn't the thing's
 * own to follow (the sound, the haze and the sky do that themselves) is told here what's set, at the
 * start and again whenever it changes. And the menu's side of them.
 */

export interface SettingsDeps {
  renderer: THREE.WebGLRenderer;
  env: Environment;
  sky: SkySetting;
  input: Input;
  notices: Notices;
  touch: TouchControls | null;
  /** the walking camera's numbers */
  camera: DevSettings["camera"];
  drive: Drive;
  sound: Soundscape;
  flyLabels: FlyLabels | null;
  quality: Quality;
  engine: GraphicsEngine;
  /** the view distance does something in this world */
  distance: boolean;
}

export interface SettingsFrame { real: number; paused: boolean; driving: boolean; /** something else is over the game */ quiet: boolean; fps: number }

/** seconds of play after which a start counts as one that worked */
const WORKED = 5;

export function createSettings(d: SettingsDeps, o: Options = options) {
  const { input, notices, touch, quality, engine } = d, phone = quality.mobile;
  const exposure = d.renderer.toneMappingExposure;

  // ---- told as it stands, and as it changes ----
  const lamp = keepAwake();
  const follow = () => {
    d.renderer.toneMappingExposure = exposure * o.get("display.brightness");
    // (with the developers' own number in the camera's place, theirs until the player says)
    if (o.has("display.fov") || COMFORT.fov !== o.get("display.fov")) d.camera.fov = o.get("display.fov");
    COMFORT.fov = o.get("display.fov");
    COMFORT.shake = o.get("access.shake");
    COMFORT.widen = o.get("access.widen");
    input.mouseSpeed = o.get("controls.mouse");
    input.touchSpeed = o.get("controls.touch");
    input.stickSpeed = o.get("controls.stick");
    input.invertY = o.get("controls.invert");
    input.deadZone = o.get("controls.deadZone");
    input.rumbleOn = o.get("controls.vibration");
    notices.hints = o.get("controls.hints");
    // (a phone has it in the bar along the top)
    notices.showFps = !touch && o.get("graphics.showFps");
    if (touch) touch.showFps = o.get("graphics.showFps");
    if (d.flyLabels) d.flyLabels.enabled = o.get("gameplay.placeNames");
    d.drive.speedUnit = o.get("gameplay.speed");
    lamp(o.get("display.awake"));
  };
  follow();
  o.on("", follow);
  /** the picture's rows changed: drawn anew once, on the next frame, however many of them did */
  let drawn = true;
  for (const r of PICTURE_ROWS) o.on(`graphics.${r}`, () => { drawn = false; });

  // ---- the menu's side ----
  let controls = () => {};
  const waiting = restartWatch(o, engine, phone);
  const pages = buildPages(o, engine, {
    phone, distance: d.distance, apple: /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1),
    pad: () => input.controller, buzz: phone && typeof navigator.vibrate === "function",
    fullScreen: fullScreen(() => notices.toast("The browser wants a key or a click for full screen")), wakeLock: "wakeLock" in navigator,
    hour: { get: () => d.env.timeOfDay, set: h => d.sky.setTime(h) }, controls: () => controls(),
  });
  const menu: MenuSettings & { onControls: (f: () => void) => void } = {
    pages, waiting,
    reset: page => { const hour = o.has("world.time"); resetPage(page, o, engine); if (hour && !o.has("world.time")) d.env.timeOfDay = START_HOUR; },
    restart: () => { d.sky.leave(); location.reload(); },
    about: () => [clock(d.env.timeOfDay), WEATHER_NAMES[d.env.weather].replace(/ \(.*/, "")],
    onChange: f => o.on("", f),
    onControls: f => { controls = f; },
  };

  // ---- the start that worked, and the page going away ----
  let played = 0, told = !o.safe, closed = !phone;
  const worked = () => { if (played >= 0) { played = -1; o.started(); lastStart().step("playing"); } };
  window.addEventListener("pagehide", () => { d.sky.leave(); if (played > 1) worked(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) d.sky.leave(); });

  return {
    menu, engine,
    /** Once a frame. */
    frame(f: SettingsFrame): void {
      if (!drawn) { drawn = true; applyRows(quality, o); engine.redraw(); }
      if (f.paused) d.sky.comeOver(f.real);
      // (told once the game's in sight, over the loading nobody would read it)
      if (!told) notices.toast(o.safe === "tries" ? "The game failed to start twice, so your graphics settings are left out this time" : "Started without your graphics settings", 7);
      if (!closed) { closed = true; const l = lastStart(); if (l.light) notices.toast(l.stopped ? `Your phone closed the game last time (${l.stopped}), so it started lighter` : "Started lighter, to be easy on your phone's memory", 9); }
      told = true;
      if (played >= 0 && (played += Math.min(f.real, 0.5)) > WORKED) worked();
      notices.update(f.real, { device: input.lastDevice, padId: input.padId, driving: f.driving, quiet: f.quiet || f.paused, fps: f.fps, hz: engine.status().hz });
    },
  };
}

/** the hour the game starts at by itself (Environment) */
const START_HOUR = 13.5;

/** The screen kept lit while it's wanted and the page is in front (a browser lets go of it whenever the page isn't). */
function keepAwake(): (want: boolean) => void {
  let want = false, lock: WakeLockSentinel | null = null;
  const settle = () => {
    if (want && !lock && !document.hidden) navigator.wakeLock?.request("screen").then(l => {
      lock = l;
      l.addEventListener("release", () => { lock = null; });
      if (!want) void l.release();
    }).catch(() => { /* (a low battery, say: not this time) */ });
    else if (!want && lock) void lock.release();
  };
  document.addEventListener("visibilitychange", settle);
  return on => { if (on !== want) { want = on; settle(); } };
}

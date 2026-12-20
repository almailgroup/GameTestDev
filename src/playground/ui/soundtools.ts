import type { Soundscape } from "../../engine/audio/Soundscape";
import { el } from "./panel";

/** The panel's sound controls: on or off (N), and how loud. Kept on this device. */
export function createSoundTools(sound: Soundscape): HTMLElement {
  const on = el("input", { type: "checkbox", "aria-label": "Sound" }) as HTMLInputElement;
  on.checked = sound.on;
  on.addEventListener("change", () => { sound.toggle(on.checked); on.blur(); });
  const prev = sound.onToggle;
  sound.onToggle = v => { on.checked = v; prev?.(v); };
  const volOut = el("output", {}, `${Math.round(sound.volume * 100)}%`);
  const vol = el("input", { type: "range", min: 0, max: 1, step: 0.05, "aria-label": "Volume" }) as HTMLInputElement;
  vol.value = String(sound.volume);
  vol.addEventListener("input", () => { sound.setVolume(Number(vol.value)); volOut.textContent = `${Math.round(sound.volume * 100)}%`; });
  return el("section", { class: "pn-sec" }, el("h2", {}, "Sound"),
    el("label", { class: "pn-row" }, el("span", { class: "pn-label" }, "Sound (N)"), on),
    el("label", { class: "pn-row" }, el("span", { class: "pn-label" }, "Volume", volOut), vol));
}

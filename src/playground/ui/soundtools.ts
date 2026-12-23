import type { Soundscape } from "../../engine/audio/Soundscape";
import { options } from "../../engine/core/options";
import { el } from "./panel";

/** The developers' panel: sound on or off, and how loud (the player's own settings, moved from here too). */
export function createSoundTools(sound: Soundscape): HTMLElement {
  const on = el("input", { type: "checkbox", "aria-label": "Sound" }) as HTMLInputElement;
  on.addEventListener("change", () => { sound.toggle(on.checked); on.blur(); });
  const volOut = el("output");
  const vol = el("input", { type: "range", min: 0, max: 1, step: 0.05, "aria-label": "Volume" }) as HTMLInputElement;
  vol.addEventListener("input", () => sound.setVolume(Number(vol.value)));
  const show = () => { on.checked = options.get("sound.on"); vol.value = String(options.get("sound.volume")); volOut.textContent = `${Math.round(options.get("sound.volume") * 100)}%`; };
  options.on("sound", show);
  show();
  return el("section", { class: "pn-sec" }, el("h2", {}, "Sound"),
    el("label", { class: "pn-row" }, el("span", { class: "pn-label" }, "Sound (N)"), on),
    el("label", { class: "pn-row" }, el("span", { class: "pn-label" }, "Volume", volOut), vol));
}

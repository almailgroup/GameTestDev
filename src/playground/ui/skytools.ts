import { options, type Clouds } from "../../engine/core/options";
import { WEATHER_NAMES, type Environment, type WeatherName } from "../../world/env/Environment";
import type { SkySetting } from "../../world/env/skySetting";
import { el } from "./panel";

/**
 * The developers' panel: the hour, how fast the day goes, the weather, the clouds and the haze. The
 * same settings as the player's World and Graphics pages, moved finer.
 */
export function createSkyTools(env: Environment, sky: SkySetting): HTMLElement {
  const timeOut = el("output", {}, env.clock);
  const time = el("input", { type: "range", min: 0, max: 24, step: 0.05, "aria-label": "Time of day" }) as HTMLInputElement;
  time.value = String(env.timeOfDay);
  const to = (h: number) => { sky.setTime(h); timeOut.textContent = env.clock; };
  time.addEventListener("input", () => to(Number(time.value)));
  // (the clock runs on by itself: the slider follows it, unless it's being dragged)
  setInterval(() => { if (document.activeElement !== time) time.value = String(env.timeOfDay); timeOut.textContent = env.clock; }, 500);

  const dayOut = el("output");
  const day = el("input", { type: "range", min: 0, max: 120, step: 1, "aria-label": "Length of a day" }) as HTMLInputElement;
  day.addEventListener("input", () => options.set("world.day", Number(day.value)));

  const weather = el("select", { "aria-label": "Weather" }) as HTMLSelectElement;
  for (const [k, name] of Object.entries(WEATHER_NAMES)) weather.append(el("option", { value: k }, name));
  weather.addEventListener("change", () => { options.set("world.weather", weather.value as WeatherName); weather.blur(); });

  const clouds = el("select", { "aria-label": "Cloud detail" }) as HTMLSelectElement;
  for (const [k, name] of [["", "Automatic"], ["low", "Low"], ["medium", "Medium"], ["high", "High"]] as const) clouds.append(el("option", { value: k }, name));
  clouds.addEventListener("change", () => { options.set("graphics.clouds", (clouds.value || null) as Clouds | null); clouds.blur(); });

  const haze = el("input", { type: "checkbox", "aria-label": "Haze" }) as HTMLInputElement;
  haze.addEventListener("change", () => { options.set("graphics.fog", haze.checked); haze.blur(); });

  const show = () => {
    const d = options.get("world.day");
    day.value = String(d);
    dayOut.textContent = d <= 0 ? "stopped" : `${d} min`;
    weather.value = options.get("world.weather");
    clouds.value = options.get("graphics.clouds") ?? "";
    haze.checked = options.get("graphics.fog");
  };
  options.on("", show);
  show();

  const jump = (label: string, hour: number) => el("button", { class: "pn-btn pn-small", type: "button", onclick: () => { to(hour); time.value = String(hour); } }, label);
  return el("section", { class: "pn-sec" }, el("h2", {}, "Sky and weather"),
    el("label", { class: "pn-row" }, el("span", { class: "pn-label" }, "Time of day", timeOut), time),
    el("div", { class: "pn-row" }, jump("Dawn", 5.6), jump("Midday", 12), jump("Sunset", 17.4), jump("Night", 22)),
    el("label", { class: "pn-row" }, el("span", { class: "pn-label" }, "A day lasts", dayOut), day),
    el("label", { class: "pn-row" }, el("span", { class: "pn-label" }, "Weather"), weather),
    el("label", { class: "pn-row" }, el("span", { class: "pn-label" }, "Cloud detail"), clouds),
    el("label", { class: "pn-check" }, haze, "Haze (J)"));
}

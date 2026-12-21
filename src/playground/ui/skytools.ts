import { CLOUD_QUALITY } from "../../world/env/Clouds";
import { WEATHER_NAMES, type Environment, type WeatherName } from "../../world/env/Environment";
import type { FogSetting } from "../../world/env/fogSetting";
import { el } from "./panel";

const KEY = "nation965.sky.v1";

/**
 * The panel's sky controls: the hour, how fast the day goes, the weather, and how finely the clouds
 * are drawn. Kept on this device between visits; the page's address can set them too
 * (`?time=18.2&weather=toz&day=0&clouds=high`).
 */
export function createSkyTools(env: Environment, fog?: FogSetting): HTMLElement {
  let quality: keyof typeof CLOUD_QUALITY | "" = "";
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as { time?: number; day?: number; weather?: WeatherName; clouds?: keyof typeof CLOUD_QUALITY } | null;
    if (saved) {
      if (Number.isFinite(saved.time)) env.timeOfDay = saved.time!;
      if (Number.isFinite(saved.day)) env.dayMinutes = saved.day!;
      if (saved.weather && saved.weather in WEATHER_NAMES) env.weather = saved.weather;
      if (saved.clouds && saved.clouds in CLOUD_QUALITY) quality = saved.clouds;
    }
  } catch { /* nothing saved, or not ours */ }
  const q = new URLSearchParams(location.search);
  if (q.has("time")) env.timeOfDay = Number(q.get("time")) || 0;
  if (q.has("day")) env.dayMinutes = Math.max(0, Number(q.get("day")) || 0);
  const qw = q.get("weather") as WeatherName | null;
  if (qw && qw in WEATHER_NAMES) { env.weather = qw; Object.assign(env.now, { ...env.now }); }
  const qc = q.get("clouds") as keyof typeof CLOUD_QUALITY | null;
  if (qc && qc in CLOUD_QUALITY) quality = qc;
  if (quality) env.clouds.setQuality(CLOUD_QUALITY[quality]);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ time: env.timeOfDay, day: env.dayMinutes, weather: env.weather, clouds: quality || undefined })); } catch { /* private mode */ } };

  const timeOut = el("output", {}, env.clock);
  const time = el("input", { type: "range", min: 0, max: 24, step: 0.05, "aria-label": "Time of day" }) as HTMLInputElement;
  time.value = String(env.timeOfDay);
  time.addEventListener("input", () => { env.timeOfDay = Number(time.value) % 24; timeOut.textContent = env.clock; save(); });
  // (the clock runs on by itself: the slider follows it, unless it's being dragged)
  setInterval(() => { if (document.activeElement !== time) time.value = String(env.timeOfDay); timeOut.textContent = env.clock; }, 500);

  const dayText = (v: number) => (v <= 0 ? "stopped" : `${v} min`);
  const dayOut = el("output", {}, dayText(env.dayMinutes));
  const day = el("input", { type: "range", min: 0, max: 120, step: 1, "aria-label": "Length of a day" }) as HTMLInputElement;
  day.value = String(env.dayMinutes);
  day.addEventListener("input", () => { env.dayMinutes = Number(day.value); dayOut.textContent = dayText(env.dayMinutes); save(); });

  const weather = el("select", { "aria-label": "Weather" }) as HTMLSelectElement;
  for (const [k, name] of Object.entries(WEATHER_NAMES)) weather.append(el("option", { value: k }, name));
  weather.value = env.weather;
  weather.addEventListener("change", () => { env.weather = weather.value as WeatherName; weather.blur(); save(); });

  const clouds = el("select", { "aria-label": "Cloud detail" }) as HTMLSelectElement;
  for (const [k, name] of [["", "Automatic"], ["low", "Low"], ["medium", "Medium"], ["high", "High"]] as const) clouds.append(el("option", { value: k }, name));
  clouds.value = quality;
  clouds.addEventListener("change", () => {
    quality = clouds.value as typeof quality;
    env.clouds.setQuality(CLOUD_QUALITY[quality || "medium"]);
    clouds.blur();
    save();
  });

  // (the haze on or off: the player's own setting, kept apart from these)
  const fogBox = el("input", { type: "checkbox", "aria-label": "Fog" }) as HTMLInputElement;
  fogBox.checked = fog?.on ?? true;
  fogBox.addEventListener("change", () => { fog?.set(fogBox.checked); fogBox.blur(); });
  fog?.watch(on => { fogBox.checked = on; });

  const jump = (label: string, hour: number) => el("button", { class: "pn-btn pn-small", type: "button", onclick: () => { env.timeOfDay = hour; time.value = String(hour); timeOut.textContent = env.clock; save(); } }, label);
  return el("section", { class: "pn-sec" }, el("h2", {}, "Sky and weather"),
    el("label", { class: "pn-row" }, el("span", { class: "pn-label" }, "Time of day", timeOut), time),
    el("div", { class: "pn-row" }, jump("Dawn", 5.6), jump("Midday", 12), jump("Sunset", 17.4), jump("Night", 22)),
    el("label", { class: "pn-row" }, el("span", { class: "pn-label" }, "A day lasts", dayOut), day),
    el("label", { class: "pn-row" }, el("span", { class: "pn-label" }, "Weather"), weather),
    el("label", { class: "pn-row" }, el("span", { class: "pn-label" }, "Cloud detail"), clouds),
    ...(fog ? [el("label", { class: "pn-check" }, fogBox, "Fog (J)")] : []));
}

import { options, type Options } from "../../engine/core/options";
import { WEATHER, type WeatherName } from "./Environment";
import { CLOUD_QUALITY, type CloudQuality } from "./Clouds";

/** what of the environment the settings have a say in */
export interface Sky {
  timeOfDay: number;
  dayMinutes: number;
  weather: WeatherName;
  readonly now: (typeof WEATHER)[WeatherName];
  readonly clouds: { picked: CloudQuality | null };
}

/**
 * The player's World page at work: the hour, how long a day lasts and the weather, and how finely
 * the clouds are drawn, as kept (or as the address says for the visit), and again as they change.
 */
export class SkySetting {
  constructor(private readonly env: Sky, private readonly kept: Options = options) {
    const time = kept.get("world.time");
    if (time !== null) env.timeOfDay = time % 24;
    this.day(); this.weather(); this.clouds();
    kept.on("world.time", () => { const t = kept.get("world.time"); if (t !== null) env.timeOfDay = t % 24; });
    kept.on("world.day", () => this.day());
    kept.on("world.weather", () => this.weather());
    kept.on("graphics.clouds", () => this.clouds());
  }

  private day(): void { this.env.dayMinutes = this.kept.get("world.day"); }
  private weather(): void { this.env.weather = this.kept.get("world.weather"); }
  private clouds(): void { const c = this.kept.get("graphics.clouds"); this.env.clouds.picked = c ? CLOUD_QUALITY[c] : null; }

  /** told when the player's chosen another hour */
  changed: (() => void) | null = null;

  /** The hour set to `h` (kept: the next visit starts there). */
  setTime(h: number): void {
    const t = ((h % 24) + 24) % 24;
    this.kept.set("world.time", t);
    this.env.timeOfDay = t;
    this.changed?.();
  }

  /** The page's going away: a player who chose the hour comes back to the hour they left. */
  leave(): void { if (this.kept.has("world.time")) this.kept.keepTime(this.env.timeOfDay); }

  /** While the game's paused the weather doesn't come over by itself: brought on quicker, so what's chosen can be seen (`dt`: seconds). */
  comeOver(dt: number): void {
    const now = this.env.now, to = WEATHER[this.env.weather], k = 1 - Math.exp(-dt / 0.8);
    for (const key of Object.keys(now) as (keyof typeof now)[]) now[key] += (to[key] - now[key]) * k;
  }
}

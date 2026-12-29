import type { Tongue } from "../kit/words";
import { options } from "../../core/options";

/** What's set on the phone itself, kept on this device. The sound and the buzz are the game's own settings. */
export interface PhoneSettings {
  tongue: Tongue;
  /** the day's colours, the night's, or as the hour has it */
  look: "auto" | "light" | "dark";
  wallpaper: number;
  /** 0 … 1, or as light as it is about you */
  bright: number | null;
  /** what's told: shown over what you're doing, and heard (the count on its icon is there either way) */
  banners: boolean; sounds: boolean;
}
const KEY = "nation965.phone.v1";
const FRESH: PhoneSettings = { tongue: "en", look: "auto", wallpaper: 0, bright: null, banners: true, sounds: true };
const store = (): Storage | null => { try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; } };

export class Settings {
  private v: PhoneSettings = { ...FRESH };
  onChange: ((k: keyof PhoneSettings) => void) | null = null;
  constructor() {
    try {
      const s = JSON.parse(store()?.getItem(KEY) ?? "null") as Partial<PhoneSettings> | null;
      if (s?.tongue === "ar" || s?.tongue === "en") this.v.tongue = s.tongue;
      if (s?.look === "light" || s?.look === "dark") this.v.look = s.look;
      if (typeof s?.wallpaper === "number" && s.wallpaper >= 0 && s.wallpaper < 3) this.v.wallpaper = Math.floor(s.wallpaper);
      if (typeof s?.bright === "number" && s.bright >= 0 && s.bright <= 1) this.v.bright = s.bright;
      if (typeof s?.banners === "boolean") this.v.banners = s.banners;
      if (typeof s?.sounds === "boolean") this.v.sounds = s.sounds;
    } catch { /* as new */ }
  }
  get<K extends keyof PhoneSettings>(k: K): PhoneSettings[K] { return this.v[k]; }
  set<K extends keyof PhoneSettings>(k: K, v: PhoneSettings[K]): void {
    if (this.v[k] === v) return;
    this.v[k] = v;
    try { store()?.setItem(KEY, JSON.stringify(this.v)); } catch { /* full, or off */ }
    this.onChange?.(k);
  }
  get sound(): boolean { return options.get("sound.on"); }
  set sound(on: boolean) { options.set("sound.on", on); }
  get volume(): number { return options.get("sound.volume"); }
  set volume(v: number) { options.set("sound.volume", v); }
  get buzz(): boolean { return options.get("controls.vibration"); }
  set buzz(on: boolean) { options.set("controls.vibration", on); }
}

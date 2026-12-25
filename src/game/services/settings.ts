import { bool, num, obj } from "./save";
import { Service, type Shared } from "./service";
import { T, type Lang, type Text } from "./text";

/** The phone's own settings: a row each, on or off, or one of a few. (`pick` gives the words in the language chosen.) */
export const WALLPAPERS: readonly { id: string; name: Text }[] = [
  { id: "towers", name: T("The Towers at dusk", "الأبراج وقت المغرب") }, { id: "dunes", name: T("Dunes", "كثبان") }, { id: "sea", name: T("The Gulf", "البحر") }, { id: "sadu", name: T("Sadu weave", "سدو") }, { id: "night", name: T("City at night", "المدينة بالليل") }, { id: "plain", name: T("Plain", "سادة") },
];
export interface SettingsState { wallpaper: number; dark: boolean; sounds: boolean; volume: number; lang: Lang; banners: boolean }

export class Settings extends Service {
  readonly state: SettingsState;
  constructor(s: Shared) {
    super(s);
    this.state = s.save.part({
      name: "settings", fresh: () => ({ wallpaper: 0, dark: true, sounds: true, volume: 0.7, lang: "en", banners: true }),
      mend: raw => { const o = obj(raw); return { wallpaper: Math.floor(num(o.wallpaper, 0, 0, WALLPAPERS.length - 1)), dark: bool(o.dark, true), sounds: bool(o.sounds, true), volume: num(o.volume, 0.7, 0, 1), lang: o.lang === "ar" ? "ar" : "en", banners: bool(o.banners, true) }; },
    });
  }
  set<K extends keyof SettingsState>(key: K, to: SettingsState[K]): void { if (this.state[key] !== to) { this.state[key] = to; this.changed(); } }
  nextWallpaper(by = 1): void { this.set("wallpaper", (this.state.wallpaper + by + WALLPAPERS.length) % WALLPAPERS.length); }
  /** in steps of a tenth */
  louder(by: 1 | -1): void { this.set("volume", Math.round(Math.max(0, Math.min(1, this.state.volume + by * 0.1)) * 10) / 10); }
  pick(t: Text): string { return this.state.lang === "ar" ? t.ar : t.en; }
}

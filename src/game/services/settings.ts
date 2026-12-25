import type { Lang, Text } from "./text";

/**
 * What the services need to know of how the phone is set: the language, and whether what's told is
 * shown and heard. The phone has all of its settings itself (engine/phone/os/settings.ts) and this
 * only reads them there, so there's one of each. (An old save's own "settings" part isn't read.)
 */
export interface PhoneSet { readonly lang: Lang; readonly banners: boolean; readonly sounds: boolean }

export class Settings {
  constructor(readonly state: PhoneSet = { lang: "en", banners: true, sounds: true }) {}
  /** the words in the language chosen */
  pick(t: Text): string { return this.state.lang === "ar" ? t.ar : t.en; }
}

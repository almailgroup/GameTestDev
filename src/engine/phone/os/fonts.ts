import { FAMILY } from "../kit/words";

/** The phone's two alphabets as one family: Figtree for English and numbers, Readex Pro for Arabic (both under the SIL Open Font Licence: ASSETS.md). */
const FILES = [
  ["figtree-latin.woff2", "300 900", "U+0000-058F, U+1E00-2BFF, U+FB00-FB06"],
  ["readex-pro-arabic.woff2", "160 700", "U+0590-08FF, U+FB1D-FEFC"],
] as const;
let coming: Promise<void> | null = null;
/** Fetched and ready to be drawn with; without them it's drawn in the computer's own lettering. */
export function loadFonts(): Promise<void> {
  if (typeof FontFace === "undefined" || typeof document === "undefined" || !document.fonts?.add) return Promise.resolve();
  return (coming ??= Promise.all(FILES.map(async ([file, weight, unicodeRange]) => {
    try { document.fonts.add(await new FontFace(FAMILY, `url(${import.meta.env.BASE_URL}assets/phone/${file})`, { weight, unicodeRange }).load()); } catch (e) { console.warn("the phone's lettering didn't load", e); }
  })).then(() => undefined));
}

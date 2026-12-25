import type { AppCard, AppCode, Group } from "../kit/app";
import { both, type Words } from "../kit/words";

/**
 * The apps there are: every folder here with a `card.ts`. Adding one is adding its folder: this file
 * doesn't change. Its `app.ts` is a file of its own in the build, fetched when the app's first opened.
 */
const cards = import.meta.glob<AppCard>("./*/card.ts", { eager: true, import: "default" });
const codes = import.meta.glob<AppCode>("./*/app.ts", { import: "default" });

export interface Entry { card: AppCard; load: () => Promise<AppCode> }
export const APPS: readonly Entry[] = Object.entries(cards).map(([path, card]) => ({ card, load: codes[path.replace("card.ts", "app.ts")]! }));

export const GROUPS: Record<Group, Words> = {
  food: both("Food", "طعام"), transport: both("Getting about", "تنقّل"), money: both("Money", "مال وخدمات"),
  maps: both("Maps", "خرائط"), social: both("Social", "اجتماعي"), tools: both("Tools", "أدوات"),
};

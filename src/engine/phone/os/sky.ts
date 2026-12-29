import type { IconName } from "../kit/icons";
import { both, type Words } from "../kit/words";

/**
 * The sky as the phone says it: one name and one icon for each kind the game has (world/env/Environment.ts),
 * for the card on the home screen, the lock screen and the weather app alike.
 */
const SKIES: Record<string, readonly [Words, IconName, /** °C cooler than under a clear one */ number]> = {
  few: [both("A few clouds", "غيوم خفيفة"), "cloud", 0], partly: [both("Partly cloudy", "غائم جزئياً"), "cloud", 1], cloudy: [both("Cloudy", "غائم"), "cloud", 2], overcast: [both("Overcast", "مغيّمة"), "cloud", 4],
  winter: [both("Rain", "مطر"), "rain", 5], storm: [both("Thunderstorm", "رعد ومطر"), "flash", 5], mist: [both("Fog", "ضباب"), "cloud", 4], haze: [both("Dusty", "مغبّرة"), "wind", 0], toz: [both("Dust storm", "طوز"), "wind", 0],
};
export const nightAt = (hour: number): boolean => hour < 5.8 || hour >= 17.9;
export const skyIcon = (sky: string, hour: number): IconName => SKIES[sky]?.[1] ?? (nightAt(hour) ? "moon" : "sun");
export const skyName = (sky: string, hour: number): Words => SKIES[sky]?.[0] ?? (nightAt(hour) ? both("Clear night", "ليلة صافية") : both("Sunny", "مشمس"));

/** about how warm it is at this hour of this month in Kuwait (till the game's own forecast is there to ask) */
export function aboutHow(hour: number, sky: string, month: number): number {
  const c = [19, 22, 27, 33, 40, 45, 46, 46, 43, 37, 28, 21][month]!;
  return Math.round(c - 5 * (1 - Math.cos(((hour - 15) / 12) * Math.PI)) - (SKIES[sky]?.[2] ?? 0));
}

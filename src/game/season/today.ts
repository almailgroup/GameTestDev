import { setToday, TODAY, type SunDay } from "../../world/life/prayer";
import { DAY } from "../services/clock";
import { SAVE_KEY } from "../services/save";

/** The day of the game's it was when he last played (0: he's new), from what the services keep: known before they've started, so the sun comes up where it should. */
export function savedDay(store: Pick<Storage, "getItem"> | null): number {
  try {
    const now = ((JSON.parse(store?.getItem(SAVE_KEY) ?? "null") as { parts?: { clock?: { now?: unknown } } } | null)?.parts?.clock?.now);
    return typeof now === "number" && now >= 0 && Number.isFinite(now) ? Math.floor(now / DAY) : 0;
  } catch { return 0; }
}

/**
 * The date, for everything that goes by the sun of it: the sky, and (through world/life/prayer.ts `TODAY`) the
 * people, the mosques' boards (`paint`) and the phone. It changes at midnight, by half a minute or so.
 */
export class Today {
  constructor(private readonly env: { sunDay: Pick<SunDay, "tilt" | "noon" | "rise" | "set"> }, private readonly paint: () => void, day: number) { this.set(day); }
  set(day: number): void {
    if (!setToday(day)) return;
    const { tilt, noon, rise, set } = TODAY;
    this.env.sunDay = { tilt, noon, rise, set };
    this.paint();
  }
}

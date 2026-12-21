/**
 * The player's fog setting: the haze on or off (fog3d.ts). Off, the air's clear to the far edge of
 * the drawn world, which still fades out. Kept on this device between visits; `?fog=0` or `?fog=1`
 * in the page's address sets it for the visit. Toggled from the pause menu, the panel (⚙) and J.
 */

const KEY = "nation965.fog.v1";

/** where it's kept (localStorage, or the tests' own) */
export interface FogStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** the haze on (true) or off, as kept (on unless kept off), then as the address says */
export function loadFog(store: FogStore | null, query = ""): boolean {
  let on = true;
  try {
    const saved = JSON.parse(store?.getItem(KEY) ?? "null") as { on?: unknown } | null;
    if (typeof saved?.on === "boolean") on = saved.on;
  } catch { /* nothing kept, or not ours */ }
  const q = new URLSearchParams(query).get("fog");
  if (q === "0" || q === "1") on = q === "1";
  return on;
}

export function saveFog(store: FogStore | null, on: boolean): void {
  try { store?.setItem(KEY, JSON.stringify({ on })); } catch { /* private mode */ }
}

const browser = (): FogStore | null => { try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; } };

export class FogSetting {
  private value: boolean;
  /** told when it changes (a toast) */
  onChange: ((on: boolean) => void) | null = null;
  private readonly watchers: ((on: boolean) => void)[] = [];

  /** `target`: what's told the setting (the environment's `fogOn`) */
  constructor(private readonly target: { fogOn: boolean }, private readonly store: FogStore | null = browser(), query = typeof location === "undefined" ? "" : location.search) {
    this.value = loadFog(store, query);
    target.fogOn = this.value;
  }

  get on(): boolean { return this.value; }

  /** Turn the haze on or off (and keep the choice). */
  set(on: boolean): boolean {
    if (on === this.value) return on;
    this.value = on;
    this.target.fogOn = on;
    saveFog(this.store, on);
    for (const w of this.watchers) w(on);
    this.onChange?.(on);
    return on;
  }

  toggle(): boolean { return this.set(!this.value); }

  /** something that shows it (a checkbox), kept in step */
  watch(f: (on: boolean) => void): void { this.watchers.push(f); }
}

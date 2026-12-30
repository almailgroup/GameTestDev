import { devOption } from "./dev";
import type { Quality } from "./device";
import { SEASONS, type SeasonChoice } from "../../world/life/season";

/**
 * Everything the player sets, kept on this device under one key and holding only what they changed:
 * a better default in a later version reaches everyone who never touched the setting. What's read
 * back is checked, so an old or broken entry can't stop the game. No page here: the tests read it.
 */

export type Shadows = "low" | "high" | "ultra";
export type Clouds = "low" | "medium" | "high";
export type Trees = "near" | "medium" | "far" | "ultra";
export type Traffic = "none" | "low" | "medium" | "high" | "ultra";
export type People = "few" | "some" | "many" | "crowded";
export type View = "near" | "medium" | "far" | "ultra";
export type Weather = "clear" | "few" | "partly" | "cloudy" | "overcast" | "winter" | "storm" | "mist" | "haze" | "toz";
export type SpeedUnit = "kmh" | "mph";
export type BoatView = "chase" | "helm" | "bow";
export type PlaneView = "chase" | "close" | "cockpit" | "wing" | "tail" | "flyby";
export type DriveView = "behind" | "seat";
export type WalkView = "behind" | "eyes";

export interface OptionValues {
  /** the picture's single rows; null: as this device's own picture has it */
  "graphics.shadows": Shadows | null;
  "graphics.clouds": Clouds | null;
  "graphics.trees": Trees | null;
  "graphics.traffic": Traffic | null;
  "graphics.people": People | null;
  "graphics.view": View | null;
  "graphics.fog": boolean;
  /** at the wheel (lens.ts): what's far off and very near goes soft; what's passing is drawn out */
  "graphics.dof": boolean;
  "graphics.motionBlur": boolean;
  "graphics.showFps": boolean;
  /** × the game's own exposure */
  "display.brightness": number;
  /** degrees */
  "display.fov": number;
  "display.awake": boolean;
  "sound.on": boolean;
  /** 0 … 1 */
  "sound.volume": number;
  /** the call to prayer's own volume, 0 (off) … 1 */
  "sound.prayer": number;
  /** how fast the view turns, × the game's own */
  "controls.mouse": number;
  "controls.touch": number;
  "controls.stick": number;
  "controls.invert": boolean;
  /** a stick's dead middle, 0 … 1 of its reach */
  "controls.deadZone": number;
  /** flying a plane: the stick pushed up lifts the nose (off: pulled back lifts it, as in a cockpit) */
  "controls.invertPitch": boolean;
  "controls.vibration": boolean;
  "controls.hints": boolean;
  "gameplay.speed": SpeedUnit;
  /** the view driving: behind the car, or from the driver's seat */
  "gameplay.driveView": DriveView;
  /** the view on foot: behind the player, or from their own eyes */
  "gameplay.walkView": WalkView;
  /** the view flying a plane (playground/fly/PlaneCams.ts) */
  "gameplay.planeView": PlaneView;
  /** the view driving a boat (playground/sea/BoatCams.ts) */
  "gameplay.boatView": BoatView;
  /** the plane's computers fly with you, or leave most of it to you */
  "gameplay.flightHelp": "full" | "less";
  /** the small cross by the speed that leads down to a runway */
  "gameplay.landingGuide": boolean;
  /** a fighter's hard turns felt: the edge of sight greys, the picture trembles */
  "gameplay.gForce": boolean;
  "gameplay.miniMap": boolean;
  /** thirst, hunger and the heat tell on him; and the bars that show how he is */
  "gameplay.needs": boolean;
  "gameplay.bars": boolean;
  "gameplay.areaNames": boolean;
  "gameplay.carScreen": boolean;
  "gameplay.placeNames": boolean;
  /** a speed camera shows you the picture it took */
  "gameplay.cameraPictures": boolean;
  /** the player's wardrobe (engine/character/people/player.ts): the outfit; with a dishdasha, what's on the head, how it's draped and the robe's colour; else which of the outfit's sets of colours */
  "you.wears": "dishdasha" | "shirt" | "polo" | "teeJeans" | "office" | "suit" | "sweater" | "sport";
  "you.head": "ghutra" | "shemagh" | "cap" | "kumma" | "massar" | "bare";
  /** how the dishdasha is cut: Kuwait's stand collar, the Emirates' bare neck and long tassel, Oman's with a short one to the side */
  "you.cut": "kuwait" | "uae" | "oman";
  /** the cloth itself ("own": plain white, or the usual red check), how it's worn, and the cord on it */
  "you.cloth": "own" | "selfCheck" | "selfStripe" | "cream" | "wool_brown" | "wool_grey" | "wool_navy" | "wool_olive" | "wool_beige" | "shemaghBold" | "shemaghBorder" | "shemaghWorked";
  "you.drape": "classic" | "soft" | "peak" | "flat" | "back" | "side" | "over" | "up" | "cross" | "wrap" | "cobra" | "loose" | "turban";
  "you.agal": "own" | "thin" | "thick" | "cords" | "gold";
  "you.colour": "white" | "cream" | "grey" | "navy" | "brown" | "olive";
  "you.set": "1" | "2" | "3" | "4" | "5" | "6";
  "you.shoes": "own" | "sandals" | "shoes" | "trainers";
  "you.watch": boolean;
  "you.beard": "trimmed" | "full" | "tache" | "goatee" | "stubble" | "none";
  "you.eyewear": "none" | "glasses" | "shades";
  /** the hour, 0 … 24; null: the game's own start */
  "world.time": number | null;
  /** how long a day lasts, minutes (0: the clock stands) */
  "world.day": number;
  "world.weather": Weather;
  /** the time of year in the city (world/life/season.ts): auto: Ramadan when it really is */
  "world.season": SeasonChoice;
  /** × the game's own */
  "access.shake": number;
  "access.widen": boolean;
  /** no sudden flashes of light */
  "access.gentleFlash": boolean;
}
export type OptionName = keyof OptionValues;

/** a check of what's read back: the value if it's one this setting can have, else undefined */
type Check<T> = (v: unknown) => T | undefined;
const bool: Check<boolean> = v => (typeof v === "boolean" ? v : undefined);
const num = (min: number, max: number): Check<number> => v => (typeof v === "number" && v >= min && v <= max ? v : undefined);
const one = <T extends string>(...of: T[]): Check<T> => v => (of.includes(v as T) ? v as T : undefined);

const SPEC: { [K in OptionName]: [OptionValues[K], Check<NonNullable<OptionValues[K]>>] } = {
  "graphics.shadows": [null, one("low", "high", "ultra")],
  "graphics.clouds": [null, one("low", "medium", "high")],
  "graphics.trees": [null, one("near", "medium", "far", "ultra")],
  "graphics.traffic": [null, one("none", "low", "medium", "high", "ultra")],
  "graphics.people": [null, one("few", "some", "many", "crowded")],
  "graphics.view": [null, one("near", "medium", "far", "ultra")],
  "graphics.fog": [true, bool],
  "graphics.dof": [true, bool],
  "graphics.motionBlur": [true, bool],
  "graphics.showFps": [false, bool],
  "display.brightness": [1, num(0.8, 1.2)],
  "display.fov": [55, num(45, 75)],
  "display.awake": [false, bool],
  "sound.on": [true, bool],
  "sound.volume": [0.8, num(0, 1)],
  "sound.prayer": [1, num(0, 1)],
  "controls.mouse": [1, num(0.2, 3)],
  "controls.touch": [1, num(0.2, 3)],
  "controls.stick": [1, num(0.2, 3)],
  "controls.invert": [false, bool],
  "controls.deadZone": [0.14, num(0.05, 0.3)],
  "controls.invertPitch": [false, bool],
  "controls.vibration": [true, bool],
  "controls.hints": [true, bool],
  "gameplay.speed": ["kmh", one("kmh", "mph")],
  "gameplay.driveView": ["behind", one("behind", "seat")],
  "gameplay.walkView": ["behind", one("behind", "eyes")],
  "gameplay.planeView": ["chase", one("chase", "close", "cockpit", "wing", "tail", "flyby")],
  "gameplay.boatView": ["chase", one("chase", "helm", "bow")],
  "gameplay.flightHelp": ["full", one("full", "less")],
  "gameplay.landingGuide": [true, bool],
  "gameplay.gForce": [true, bool],
  "gameplay.miniMap": [true, bool],
  "gameplay.needs": [true, bool],
  "gameplay.bars": [true, bool],
  "gameplay.areaNames": [true, bool],
  "gameplay.carScreen": [true, bool],
  "gameplay.placeNames": [true, bool],
  "gameplay.cameraPictures": [true, bool],
  "you.wears": ["dishdasha", one("dishdasha", "shirt", "polo", "teeJeans", "office", "suit", "sweater", "sport")],
  "you.head": ["ghutra", one("ghutra", "shemagh", "cap", "kumma", "massar", "bare")],
  "you.cut": ["kuwait", one("kuwait", "uae", "oman")],
  "you.cloth": ["own", one("own", "selfCheck", "selfStripe", "cream", "wool_brown", "wool_grey", "wool_navy", "wool_olive", "wool_beige", "shemaghBold", "shemaghBorder", "shemaghWorked")],
  "you.drape": ["classic", one("classic", "soft", "peak", "flat", "back", "side", "over", "up", "cross", "wrap", "cobra", "loose", "turban")],
  "you.agal": ["own", one("own", "thin", "thick", "cords", "gold")],
  "you.colour": ["white", one("white", "cream", "grey", "navy", "brown", "olive")],
  "you.set": ["1", one("1", "2", "3", "4", "5", "6")],
  "you.shoes": ["own", one("own", "sandals", "shoes", "trainers")],
  "you.watch": [true, bool],
  "you.beard": ["trimmed", one("trimmed", "full", "tache", "goatee", "stubble", "none")],
  "you.eyewear": ["none", one("none", "glasses", "shades")],
  "world.time": [null, num(0, 24)],
  "world.day": [48, num(0, 1440)],
  "world.weather": ["clear", one("clear", "few", "partly", "cloudy", "overcast", "winter", "storm", "mist", "haze", "toz")],
  "world.season": ["auto", one("auto", "off", "gergean", ...SEASONS)],
  "access.shake": [1, num(0, 1)],
  "access.widen": [true, bool],
  "access.gentleFlash": [false, bool],
};
export const OPTION_NAMES = Object.keys(SPEC) as OptionName[];

/** where it's kept (localStorage, or the tests' own) */
export interface OptionStore { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem?(key: string): void }
const browser = (): OptionStore | null => { try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; } };

export const OPTIONS_KEY = "nation965.options.v1";
/** this many starts in a row that never got to playing: the next leaves the saved picture settings out */
const TRIES = 2;

interface Kept { v: 1; set: Record<string, unknown>; /** what a part of the game keeps for itself (`storeFor`) */ parts?: Record<string, Record<string, string>>; boot?: number }

const parse = (text: string | null | undefined): Record<string, unknown> | null => {
  try { const v = JSON.parse(text ?? "null") as unknown; return v && typeof v === "object" ? v as Record<string, unknown> : null; } catch { return null; }
};

export class Options {
  private readonly set_ = new Map<OptionName, unknown>();
  /** what the address says, for this visit only */
  private readonly visit = new Map<OptionName, unknown>();
  private readonly parts: Record<string, Record<string, string>> = {};
  private boot = 0;
  /** the saved picture settings are left out of this visit: the game didn't start with them ("tries"), or it was asked for (`?safe=1`) */
  safe: "tries" | "asked" | null = null;
  /** left out, the picture settings a part keeps for itself are only this visit's */
  private aside: Record<string, string> = {};
  private readonly listeners: [string, () => void][] = [];
  private readonly calm: boolean;

  /** `calm`: the device asks for less movement */
  constructor(private readonly store: OptionStore | null = browser(), private readonly o: { query?: string; calm?: boolean; working?: boolean } = {}) {
    this.calm = o.calm ?? (typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches);
    const kept = parse(this.read(OPTIONS_KEY)) as Partial<Kept> | null;
    if (kept) {
      for (const [k, v] of Object.entries(kept.set ?? {})) this.take(k, v);
      for (const [name, part] of Object.entries(kept.parts ?? {})) if (part && typeof part === "object") {
        const p: Record<string, string> = this.parts[name] = {};
        for (const [k, v] of Object.entries(part)) if (typeof v === "string") p[k] = v;
      }
      if (typeof kept.boot === "number" && kept.boot > 0) this.boot = Math.min(TRIES, Math.floor(kept.boot));
    } else this.move();
    this.fromAddress();
  }

  /** What a setting is now: the address's for this visit, else the player's, else the game's own. */
  get<K extends OptionName>(name: K): OptionValues[K] {
    if (this.visit.has(name)) return this.visit.get(name) as OptionValues[K];
    if (this.set_.has(name) && !(this.safe && name.startsWith("graphics."))) return this.set_.get(name) as OptionValues[K];
    return this.own(name);
  }

  /** The game's own choice for a setting. */
  own<K extends OptionName>(name: K): OptionValues[K] {
    if (this.calm && name === "access.shake") return 0 as OptionValues[K];
    if (this.calm && name === "graphics.motionBlur") return false as OptionValues[K];
    return SPEC[name][0] as OptionValues[K];
  }

  /** Has it been set (by the player, or for this visit by the address)? */
  has(name: OptionName): boolean { return this.visit.has(name) || (this.set_.has(name) && !(this.safe && name.startsWith("graphics."))); }

  /** Set and keep one (null: back to the game's own). A value it can't have is left alone. */
  set<K extends OptionName>(name: K, value: OptionValues[K] | null): void {
    const v = value === null ? null : SPEC[name][1](value);
    if (v === undefined) return;
    if (name.startsWith("graphics.")) this.afresh();
    const was = this.get(name);
    this.visit.delete(name);
    if (v === null || v === this.own(name)) this.set_.delete(name); else this.set_.set(name, v);
    this.save();
    if (this.get(name) !== was) this.tell(name);
  }

  /** What it is for now, whatever's kept (the whole session's weather): nobody's told, nothing's kept. */
  forNow<K extends OptionName>(name: K, value: OptionValues[K]): void { const v = SPEC[name][1](value); if (v !== undefined) this.visit.set(name, v); }

  /** The hour as it is, kept for the next visit where the player chose one (what the address says for this visit isn't theirs). */
  keepTime(hour: number): void {
    if (this.visit.has("world.time") || !this.set_.has("world.time") || !(hour >= 0 && hour <= 24)) return;
    this.set_.set("world.time", hour);
    this.save();
  }

  /** Put a page's settings (`"sound"`), or all of them, back to the game's own. */
  reset(page?: string): void {
    const gone = OPTION_NAMES.filter(n => (!page || n.startsWith(`${page}.`)) && (this.set_.has(n) || this.visit.has(n)));
    if (!page || page === "graphics") this.afresh();
    const was = gone.map(n => this.get(n));
    for (const n of gone) { this.set_.delete(n); this.visit.delete(n); }
    this.save();
    gone.forEach((n, i) => { if (this.get(n) !== was[i]) this.tell(n); });
  }

  /** `f` is told whenever a setting changes: one by its name, a page's by its page (`"sound"`), or any (`""`). */
  on(which: OptionName | "" | string, f: () => void): void { this.listeners.push([which, f]); }

  private tell(name: OptionName): void {
    for (const [w, f] of this.listeners) if (w === "" || w === name || name.startsWith(`${w}.`)) f();
  }

  /**
   * A shelf of its own inside the one key for a part of the game that keeps things its own way (the
   * graphics setting, and what it found this device can hold). What that part kept under a key of its
   * own before is still read. While the saved picture settings are left out, it's empty, and what's
   * put there lasts for the visit.
   */
  storeFor(name: string): { getItem(key: string): string | null; setItem(key: string, value: string): void } {
    return {
      getItem: key => (this.safe ? this.aside[key] ?? null : this.parts[name]?.[key] ?? this.read(key)),
      setItem: (key, value) => {
        if (this.safe) { this.aside[key] = value; return; }
        (this.parts[name] ??= {})[key] = value;
        this.save();
      },
    };
  }

  // ---- the safety net ------------------------------------------------------------------------------

  /** The game's starting (call before the renderer's made). Two starts in a row that never got to playing, or `?safe=1`: the saved picture settings are left out this time. */
  starting(): void {
    const mine = [...this.set_.keys()].some(n => n.startsWith("graphics.")) || !!this.parts.graphics;
    if (new URLSearchParams(this.query()).get("safe") === "1") this.safe = "asked";
    else if (this.boot >= TRIES && mine) this.safe = "tries";
    this.boot = Math.min(TRIES, this.boot + 1);
    this.save();
  }

  /** The page was left before the game began to be built (from the main menu): that start doesn't count. */
  left(): void {
    this.boot = Math.max(0, this.boot - 1);
    this.save();
  }

  /** It got to playing. (With the saved picture left out because of the starts before, one more that fails is enough next time.) */
  started(): void {
    this.boot = this.safe === "tries" ? TRIES - 1 : 0;
    this.save();
  }

  /** The player's choosing the picture anew: what was left out is let go of for good. */
  afresh(): void {
    if (!this.safe) return;
    this.safe = null;
    this.boot = 0;
    for (const n of [...this.set_.keys()]) if (n.startsWith("graphics.")) this.set_.delete(n);
    if (Object.keys(this.aside).length) this.parts.graphics = this.aside; else delete this.parts.graphics;
    this.aside = {};
  }

  // ---- kept, and read back ---------------------------------------------------------------------------

  private take(name: string, value: unknown): void {
    if (!Object.hasOwn(SPEC, name)) return;
    const v = SPEC[name as OptionName][1](value);
    if (v !== undefined && v !== this.own(name as OptionName)) this.set_.set(name as OptionName, v);
  }

  /** The settings kept under keys of their own before this one: read once, and those keys let go. */
  private move(): void {
    const sound = parse(this.read("nation965.sound.v1")), fog = parse(this.read("nation965.fog.v1")), sky = parse(this.read("nation965.sky.v1"));
    this.take("sound.on", sound?.on);
    this.take("sound.volume", sound?.volume);
    this.take("graphics.fog", fog?.on);
    this.take("world.time", sky?.time);
    this.take("world.day", sky?.day);
    this.take("world.weather", sky?.weather);
    this.take("graphics.clouds", sky?.clouds);
    // (of the developers' tuning only the width of the view is a player's to have: the rest stays theirs, and stays put)
    const fov = (parse(this.read("nation965.settings.v7"))?.camera as { fov?: unknown } | undefined)?.fov;
    if (typeof fov === "number") this.take("display.fov", Math.min(75, Math.max(45, fov)));
    if (!sound && !fog && !sky && !this.set_.size) return;
    this.save();
    for (const k of ["nation965.sound.v1", "nation965.fog.v1", "nation965.sky.v1"]) try { this.store?.removeItem?.(k); } catch { /* not ours to have */ }
  }

  private query(): string { return this.o.query ?? (typeof location === "undefined" ? "" : location.search); }

  /** `?time=18.2&day=0&weather=toz&clouds=high&fog=0&dof=0&blur=0&sound=0`: for this visit, over what's kept, and not kept */
  private fromAddress(): void {
    const say = (option: string, name: OptionName, read: (s: string) => unknown) => {
      const s = devOption(option, this.query(), this.o.working ?? import.meta.env.DEV);
      const v = s === null ? undefined : SPEC[name][1](read(s));
      if (v !== undefined) this.visit.set(name, v);
    };
    const switched = (s: string) => (s === "0" ? false : s === "1" ? true : undefined);
    say("time", "world.time", s => { const h = Number(s) || 0; return h >= 0 && h <= 24 ? h : (h % 24 + 24) % 24; });
    say("day", "world.day", s => Math.max(0, Number(s) || 0));
    say("weather", "world.weather", s => s);
    say("season", "world.season", s => s);
    say("clouds", "graphics.clouds", s => s);
    say("fog", "graphics.fog", switched);
    say("dof", "graphics.dof", switched);
    say("blur", "graphics.motionBlur", switched);
    say("sound", "sound.on", switched);
  }

  private read(key: string): string | null { try { return this.store?.getItem(key) ?? null; } catch { return null; } }

  private save(): void {
    const kept: Kept = { v: 1, set: Object.fromEntries(this.set_), ...(Object.keys(this.parts).length ? { parts: this.parts } : {}), ...(this.boot ? { boot: this.boot } : {}) };
    try { this.store?.setItem(OPTIONS_KEY, JSON.stringify(kept)); } catch { /* private mode, or full: for this visit then */ }
  }
}

/** the player's own */
export const options = new Options();

// ---- the picture's single rows -------------------------------------------------------------------------

type Table = Pick<Quality, "shadowSize" | "treesNear" | "treesFar" | "traffic" | "crowd" | "viewFar" | "fogFar">;
/** what each choice of a row makes of the device's numbers */
export const PICTURE = {
  shadows: { low: { shadowSize: 1024 }, high: { shadowSize: 2048 }, ultra: { shadowSize: 4096 } },
  trees: { near: { treesNear: 35, treesFar: 110 }, medium: { treesNear: 48, treesFar: 150 }, far: { treesNear: 60, treesFar: 190 }, ultra: { treesNear: 85, treesFar: 270 } },
  traffic: { none: { traffic: 0 }, low: { traffic: 50 }, medium: { traffic: 80 }, high: { traffic: 110 }, ultra: { traffic: 150 } },
  people: { few: { crowd: 16 }, some: { crowd: 28 }, many: { crowd: 40 }, crowded: { crowd: 60 } },
  view: { near: { viewFar: 5000, fogFar: 2800 }, medium: { viewFar: 7000, fogFar: 3500 }, far: { viewFar: 9000, fogFar: 4200 }, ultra: { viewFar: 11000, fogFar: 4900 } },
} satisfies { shadows: Record<Shadows, Partial<Table>>; trees: Record<Trees, Partial<Table>>; traffic: Record<Traffic, Partial<Table>>; people: Record<People, Partial<Table>>; view: Record<View, Partial<Table>> };
export type PictureRow = keyof typeof PICTURE;
export const PICTURE_ROWS = Object.keys(PICTURE) as PictureRow[];

/** the choice that is a device's own (a phone's lighter picture, a computer's) */
export function ownChoice(row: PictureRow | "clouds", mobile: boolean): string {
  return { shadows: mobile ? "low" : "high", trees: mobile ? "near" : "far", traffic: mobile ? "low" : "high", people: mobile ? "few" : "many", view: mobile ? "near" : "far", clouds: mobile ? "low" : "medium" }[row];
}

/** What a row is set to: the player's, or the device's own. */
export function choiceOf(row: PictureRow | "clouds", o: Options, mobile: boolean): string {
  return o.get(`graphics.${row}`) ?? ownChoice(row, mobile);
}

/** The device's numbers changed by the player's single rows, in place (before the game starts, and again when one changes: the parts that can follow, do). */
export function applyRows(q: Quality, o: Options): void {
  for (const row of PICTURE_ROWS) Object.assign(q, (PICTURE[row] as Record<string, Partial<Table>>)[choiceOf(row, o, q.mobile)]);
}

/** a speed as the player reads it */
export function speedText(mps: number, unit: SpeedUnit): { n: number; unit: string } {
  const v = Math.abs(mps);
  return unit === "mph" ? { n: Math.round(v * 2.236936), unit: "mph" } : { n: Math.round(v * 3.6), unit: "km/h" };
}

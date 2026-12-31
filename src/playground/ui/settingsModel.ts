import { TODAY } from "../../world/life/prayer";
import { choiceOf, ownChoice, PICTURE_ROWS, type OptionName, type Options, type OptionValues, type PictureRow } from "../../engine/core/options";
import { kitKnows } from "../../engine/character/people/look";
import { RECORDINGS } from "../../engine/audio/CallToPrayer";
import type { GraphicsEngine, GraphicsValues } from "./engine";

/**
 * The settings menu as pages of rows, each row with what it reads and what it changes: no page's
 * elements here (settingsMenu.ts draws them, the tests read these).
 */

interface RowBase {
  id: string;
  label: string;
  /** a line or two on what it does, shown while the row's picked */
  about: string | (() => string);
  /** not there now (nothing it could do on this device) */
  hidden?: () => boolean;
}
export interface SwitchRow extends RowBase { kind: "switch"; get: () => boolean; set: (v: boolean) => void }
export interface ChoiceRow extends RowBase {
  kind: "choice";
  choices: () => readonly { value: string; label: string }[];
  get: () => string;
  set: (v: string) => void;
  /** what it says instead of the choice (Custom), or null */
  instead?: () => string | null;
  /** and from there, the choice a step goes to (not given: the one it was made from) */
  next?: (by: -1 | 0 | 1) => string;
}
export interface SliderRow extends RowBase {
  kind: "slider";
  min: number;
  max: number;
  /** a tap of the arrows */
  step: number;
  get: () => number;
  set: (v: number) => void;
  show: (v: number) => string;
  /** it goes round (the hour) */
  round?: boolean;
}
export interface ActionRow extends RowBase { kind: "action"; act: () => void; side?: () => string }
/** a line of text, not something to pick */
export interface NoteRow { kind: "note"; id: string; text: () => string | null }
export type Row = SwitchRow | ChoiceRow | SliderRow | ActionRow | NoteRow;
export type PickRow = Exclude<Row, NoteRow>;

export interface Page { id: string; title: string; rows: readonly Row[] }

export interface MenuFacts {
  phone: boolean;
  /** an iPhone or iPad's browser */
  apple: boolean;
  /** this world can be drawn nearer or further (the small one is there whole) */
  distance: boolean;
  /** a controller's there now */
  pad: () => boolean;
  /** the phone itself can buzz */
  buzz: boolean;
  /** the browser gives a page the whole screen, and a way to keep it lit */
  fullScreen: { on: () => boolean; set: (on: boolean) => void } | null;
  wakeLock: boolean;
  /** the hour as it is in the game, and as set */
  hour: { get: () => number; set: (h: number) => void };
  /** show the Controls screen */
  controls: () => void;
}

/** the rows that only the start of a visit can take up */
const AT_START: readonly PictureRow[] = ["people", "view"];
const TRAFFIC = ["none", "low", "medium", "high", "ultra"];

/** What was set as the visit started, to know what waits for the next. */
export function restartWatch(o: Options, e: GraphicsEngine, phone: boolean): () => boolean {
  const was = Object.fromEntries(PICTURE_ROWS.map(r => [r, choiceOf(r, o, phone)])) as Record<PictureRow, string>;
  return () => e.status().restart || AT_START.some(r => choiceOf(r, o, phone) !== was[r]) || TRAFFIC.indexOf(choiceOf("traffic", o, phone)) > TRAFFIC.indexOf(was.traffic);
}

const percent = (v: number) => `${Math.round(v * 100)}%`;
/** 13.5 → "13:30" */
export const clock = (h: number): string => { const m = Math.round(h * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };

const ENGINE_ROWS = ["scale", "aa", "upscale", "sharpness", "limit"] as const;

export function buildPages(o: Options, e: GraphicsEngine, f: MenuFacts): Page[] {
  const sw = (name: OptionName, label: string, about: RowBase["about"], hidden?: () => boolean): SwitchRow =>
    ({ kind: "switch", id: name, label, about, hidden, get: () => o.get(name) as boolean, set: v => o.set(name, v as never) });
  const slider = (name: OptionName, label: string, about: RowBase["about"], r: { min: number; max: number; step: number; show: (v: number) => string }, hidden?: () => boolean): SliderRow =>
    ({ kind: "slider", id: name, label, about, hidden, ...r, get: () => o.get(name) as number, set: v => o.set(name, v as never) });
  const choice = <K extends OptionName>(name: K, label: string, about: RowBase["about"], of: [OptionValues[K] & string, string][], own?: string): ChoiceRow =>
    ({ kind: "choice", id: name, label, about, choices: () => of.map(([value, l]) => ({ value, label: l })), get: () => (o.get(name) ?? own) as string, set: v => o.set(name, v as OptionValues[K]) });
  /** a row of the picture: the device's own choice isn't kept, so a better one later reaches it */
  const picture = (row: PictureRow | "clouds", label: string, about: RowBase["about"], of: [string, string][]): ChoiceRow =>
    ({ ...choice(`graphics.${row}`, label, about, of as [never, string][], ownChoice(row, f.phone)), set: v => o.set(`graphics.${row}`, (v === ownChoice(row, f.phone) ? null : v) as never) });

  /** (the wardrobe's rows for a dishdasha, and those for everything else) */
  const robed = () => o.get("you.wears") === "dishdasha";
  /** in a headcloth, of a kit that has more than one */
  const clothed = () => robed() && /ghutra|shemagh/.test(o.get("you.head")) && kitKnows("ghutra_back");
  const cloths = (): readonly (readonly [OptionValues["you.cloth"], string])[] => o.get("you.head") === "shemagh"
    ? [["own", "Fine check"], ["shemaghBold", "Bold check"], ["shemaghBorder", "Bordered"], ["shemaghWorked", "Worked edge"]]
    : [["own", "Plain white"], ["selfCheck", "Woven check"], ["selfStripe", "Woven stripe"], ["cream", "Cream"], ["wool_brown", "Brown wool"], ["wool_grey", "Grey wool"], ["wool_navy", "Navy wool"], ["wool_olive", "Olive wool"], ["wool_beige", "Beige wool"]];

  // ---- graphics ----
  const values = () => e.get();
  const singles = (): boolean => [...PICTURE_ROWS, "clouds" as const].some(r => o.get(`graphics.${r}`) !== null) || touched.size > 0;
  /** the engine's own rows changed by hand this visit, or left other than the quality has them */
  const touched = new Set<string>();
  if ((values().scale ?? null) !== null) touched.add("scale");
  if ((values().upscale ?? "off") !== "off") touched.add("upscale");
  const engine = <K extends (typeof ENGINE_ROWS)[number]>(k: K, v: GraphicsValues[K]) => { o.afresh(); touched.add(k); e.set({ [k]: v } as Partial<GraphicsValues>); };
  const lacks = (k: keyof GraphicsValues) => () => e.get()[k] === undefined;
  const QUALITY = [["auto", "Automatic"], ["low", "Low"], ["medium", "Medium"], ["high", "High"]] as const;
  /** what leaves the lens out by itself (graphics.ts `drawnAs`) */
  const skips = f.phone ? "Only High and Automatic have it, and Automatic leaves it out when it falls behind." : "Low leaves it out, and so does Automatic when it falls behind.";
  const graphics: Row[] = [
    {
      kind: "choice", id: "graphics.quality", label: "Quality",
      about: () => (values().quality === "auto" ? "Automatic keeps the best picture this device can hold. If it falls behind, it draws less for a while, whatever the rows below say." : "The whole picture at once. Automatic finds the best this device can hold by itself."),
      choices: () => QUALITY.map(([value, label]) => ({ value, label })),
      get: () => values().quality,
      instead: () => (singles() ? "Custom" : null),
      set: v => {
        o.afresh();
        for (const r of [...PICTURE_ROWS, "clouds" as const]) o.set(`graphics.${r}`, null);
        touched.clear();
        plain(e, v as GraphicsValues["quality"], values().limit);
      },
    },
    { kind: "note", id: "graphics.hz", text: () => hzText(e, f) },
    {
      kind: "slider", id: "graphics.scale", label: "Render scale", hidden: lacks("scale"), min: 0.5, max: 1, step: 0.05,
      about: "How many of the screen's pixels are drawn, each way. Fewer is faster and softer.",
      get: () => values().scale ?? e.status().render[1] / Math.max(1, e.status().display[1]), set: v => engine("scale", v), show: percent,
    },
    {
      kind: "choice", id: "graphics.aa", label: "Edge smoothing", hidden: lacks("aa"), about: "Takes the steps out of slanted edges. SMAA is the finest at a small cost; MSAA changes with a restart.",
      choices: () => [{ value: "off", label: "Off" }, { value: "fxaa", label: "FXAA" }, { value: "smaa", label: "SMAA" }, { value: "msaa", label: "MSAA" }], get: () => values().aa ?? "off", set: v => engine("aa", v as GraphicsValues["aa"]),
    },
    {
      kind: "choice", id: "graphics.upscale", label: "Upscaling", hidden: lacks("upscale"), about: "Draws fewer pixels and builds the full picture from them: FSR 1 keeps the edges crisp, Sharp only sharpens.",
      choices: () => [{ value: "off", label: "Off" }, { value: "sharp", label: "Sharp" }, { value: "fsr1", label: "FSR 1" }], get: () => values().upscale ?? "off", set: v => engine("upscale", v as GraphicsValues["upscale"]),
    },
    {
      kind: "slider", id: "graphics.sharpness", label: "Sharpness", hidden: () => values().sharpness === undefined || values().upscale === "off", min: 0, max: 1, step: 0.1,
      about: "How much the upscaled picture is sharpened.", get: () => values().sharpness ?? 0, set: v => engine("sharpness", v), show: percent,
    },
    {
      kind: "choice", id: "graphics.limit", label: "Frame rate", hidden: () => values().limit === undefined || e.status().limits.length < 2, about: "The most frames a second. A lower, steady rate is easier on the battery and the fan.",
      choices: () => [{ value: "", label: "Screen's own" }, ...e.status().limits.filter(n => n < e.status().hz).map(n => ({ value: String(n), label: `${n}` }))],
      get: () => (values().limit === null || values().limit === undefined ? "" : String(values().limit)), set: v => e.set({ limit: v ? Number(v) : null }),
    },
    picture("shadows", "Shadows", "How finely the sun's shadows are drawn.", [["low", "Low"], ["high", "High"], ["ultra", "Very high"]]),
    picture("clouds", "Clouds", "How finely the clouds are drawn.", [["low", "Low"], ["medium", "Medium"], ["high", "High"]]),
    picture("trees", "Trees", "How far off the trees keep their full detail.", [["near", "Near"], ["medium", "Medium"], ["far", "Far"], ["ultra", "Very far"]]),
    picture("traffic", "Traffic", "How many cars are on the roads round you. More than there were as the game started needs a restart.", [["none", "None"], ["low", "Low"], ["medium", "Medium"], ["high", "High"], ["ultra", "Very high"]]),
    picture("people", "People", "How many people are out. Changes with a restart.", [["few", "Few"], ["some", "Some"], ["many", "Many"], ["crowded", "Crowded"]]),
    { ...picture("view", "View distance", "How far off the city is drawn. Changes with a restart; further takes more memory.", [["near", "Near"], ["medium", "Medium"], ["far", "Far"], ["ultra", "Very far"]]), hidden: () => !f.distance },
    sw("graphics.fog", "Haze", "The dust haze that softens what's far away. Off, the air's clear to the edge of the drawn world."),
    sw("graphics.dof", "Depth of field", `At the wheel, what's far off and what's right by the camera goes softly out of focus. ${skips}`),
    sw("graphics.motionBlur", "Motion blur", `At the wheel, what rushes by is drawn out a little; your own car stays sharp. ${skips}`),
    sw("graphics.showFps", "Show frame rate", "The frames a second, in the corner of the screen."),
  ];

  // ---- the rest ----
  const pages: Page[] = [
    { id: "graphics", title: "Graphics", rows: graphics },
    { id: "display", title: "Display", rows: [
      slider("display.brightness", "Brightness", "Lighter or darker, day and night.", { min: 0.8, max: 1.2, step: 0.02, show: percent }),
      slider("display.fov", "Field of view", "How wide the camera sees. Wider shows more, and everything a little smaller.", { min: 45, max: 75, step: 1, show: v => `${Math.round(v)}°` }),
      { kind: "switch", id: "display.fullScreen", label: "Full screen", about: "The game on the whole screen. Esc leaves it.", hidden: () => !f.fullScreen, get: () => !!f.fullScreen?.on(), set: v => f.fullScreen?.set(v) },
      sw("display.awake", "Keep the screen on", "The screen doesn't dim or lock while the game's in front.", () => !f.wakeLock),
    ] },
    { id: "sound", title: "Sound", rows: [
      sw("sound.on", "Sound", f.phone ? "Everything you hear. The speaker along the top does the same." : "Everything you hear. N does the same at any time."),
      slider("sound.volume", "Volume", "How loud it all is.", { min: 0, max: 1, step: 0.05, show: percent }),
      slider("sound.prayer", "Call to prayer", "How loud the call from the mosques is, against the rest. All the way down, it isn't heard.", { min: 0, max: 1, step: 0.05, show: v => (v < 0.005 ? "Off" : percent(v)) }, () => !RECORDINGS.length),
    ] },
    { id: "controls", title: "Controls", rows: [
      { kind: "action", id: "controls.list", label: "All controls", about: "Every key, button and touch, for each way to play.", act: f.controls },
      slider("controls.mouse", "Mouse sensitivity", "How fast the view turns with the mouse.", { min: 0.2, max: 3, step: 0.1, show: percent }, () => f.phone),
      slider("controls.touch", "Touch sensitivity", "How fast the view turns under your finger.", { min: 0.2, max: 3, step: 0.1, show: percent }, () => !f.phone),
      slider("controls.stick", "Stick sensitivity", "How fast the view turns with a controller's right stick.", { min: 0.2, max: 3, step: 0.1, show: percent }, () => f.phone && !f.pad()),
      slider("controls.deadZone", "Stick dead zone", "How far a stick moves before it counts. More, if the view or your feet drift by themselves.", { min: 0.05, max: 0.3, step: 0.01, show: percent }, () => f.phone && !f.pad()),
      sw("controls.invert", "Invert up and down", "Push up to look down, as in a plane."),
      sw("controls.invertPitch", "Plane: push up to climb", "Flying a plane, the stick (or the up arrow) pushed up lifts the nose. Off: pulled back lifts it, as in a cockpit."),
      sw("controls.vibration", "Vibration", f.phone && f.buzz ? "The buttons buzz under your thumb, and a controller rumbles." : "A controller rumbles when you're hit, or land hard.", () => !f.buzz && f.phone && !f.pad()),
      sw("controls.hints", "Control hints", "A short reminder of the keys as you start, and the first time at the wheel.", () => f.phone && !f.pad()),
    ] },
    { id: "gameplay", title: "Gameplay", rows: [
      choice("gameplay.driveView", "Driving view", "Where you drive from: behind the car, or the driver's seat. Change it at the wheel too: the touch pad (or L1) on a controller, V on a keyboard, View on a phone.", [["behind", "Behind the car"], ["seat", "Driver's seat"]]),
      choice("gameplay.walkView", "Walking view", "How you see yourself on foot: from behind, or first person, through your own eyes. Change it as you walk too: the touch pad (or L1) on a controller, V on a keyboard, View on a phone.", [["behind", "Behind you"], ["eyes", "First person"]]),
      choice("gameplay.planeView", "Flying view", "Where you fly a plane from. Change it while flying too: the touchpad (or R3) on a controller, V on a keyboard, View on a touch screen.", [["chase", "Behind"], ["close", "Closer"], ["cockpit", "Flight deck"], ["wing", "Wing"], ["tail", "Tail"], ["flyby", "Fly-by"]]),
      choice("gameplay.boatView", "Boat view", "Where you drive a boat from: behind it, at the helm, or over the bow. Change it aboard too: the touchpad (or R3) on a controller, V on a keyboard, View on a touch screen.", [["chase", "Behind"], ["helm", "At the helm"], ["bow", "Over the bow"]]),
      choice("gameplay.flightHelp", "Flying help", "Full: the plane holds its climb and its bank by itself, keeps from stalling and helps you land. Less: it goes where you point it, and you see to the rest.", [["full", "Full"], ["less", "Less"]]),
      sw("gameplay.landingGuide", "Landing cross", "Two small lines by the speed, once you're lined up with a runway: fly towards them and you come down right. In a plane: B (Circle) on a controller, H on a keyboard."),
      sw("gameplay.gForce", "Hard turns felt", "In a fighter: the edge of your sight greys and the picture trembles when it's turned as hard as it goes. Off: it stays clear and still."),
      choice("gameplay.speed", "Speed", "What the speedometer reads in.", [["kmh", "km/h"], ["mph", "mph"]]),
      sw("gameplay.needs", "Thirst, hunger and heat", "You need a drink, something to eat, and shade on a hot day. Off: only your breath and your health count."),
      sw("gameplay.bars", "Body bars", "The small bars by the mini map, there when you're tired, hurt, thirsty, hungry or hot."),
      sw("gameplay.miniMap", "Mini map", "The map in the corner, with the way to where you're going."),
      sw("gameplay.areaNames", "Area and street names", "The name of each area and street as you come into it."),
      sw("gameplay.carScreen", "YouTube on the car's screen", "Videos and songs while you drive: press U, or up on the D-pad."),
      sw("gameplay.placeNames", "Place names", "The names over the towns and landmarks while you fly over the map."),
      sw("gameplay.cameraPictures", "Speed camera pictures", "The picture a speed camera took of you, and the fine. Off: a line of words only."),
    ] },
    { id: "wardrobe", title: "Wardrobe", rows: [
      choice("you.wears", "Outfit", "What you wear: the dishdasha, or everyday clothes.",
        [["dishdasha", "Dishdasha"], ["shirt", "Shirt and trousers"], ["polo", "Polo shirt"], ["teeJeans", "T-shirt and jeans"], ["office", "Office shirt"], ["suit", "Suit"], ["sweater", "Sweater"], ["sport", "Sports kit"]]),
      { ...choice("you.head", "On your head", "A ghutra or a shemagh under the agal, a gahfiya, an Omani's kumma or his turban, or nothing.", [["ghutra", "Ghutra and agal"], ["shemagh", "Shemagh and agal"], ["cap", "Gahfiya"], ...(kitKnows("gahfiya_kumma") ? [["kumma", "Omani kumma"], ["massar", "Omani massar"]] as ["kumma" | "massar", string][] : []), ["bare", "Bare-headed"]]), hidden: () => !robed() },
      {
        ...choice("you.cloth", "Its cloth", "The headcloth itself: plain, woven in its own white, cream, or a winter wool with a worked border; a red check fine, bold, bordered or with a wide worked edge.", []), hidden: () => !clothed(),
        choices: () => cloths().map(([value, label]) => ({ value, label })), get: () => (cloths().some(([v]) => v === o.get("you.cloth")) ? o.get("you.cloth") : "own"),
      },
      { ...choice("you.drape", "Draped", "How the headcloth is worn: both ends in front or behind, one of each, thrown across the chest, folded up or crossed on top, round the neck, starched, without the agal, or wound as a turban.",
        [["classic", "Evenly"], ["soft", "Soft point"], ["peak", "Peaked"], ["flat", "Flat front"], ["back", "Pushed back"], ["side", "One end back"], ["over", "Over the shoulder"], ["up", "One end folded up"], ["cross", "Crossed on top"], ["wrap", "Round the neck"], ["cobra", "Starched"], ["loose", "Without the agal"], ["turban", "Wound as a turban"]]), hidden: () => !clothed() },
      { ...choice("you.agal", "Agal", "The cord on the headcloth: the usual, thin, thick, with two long cords down the back, or the old gold and black.", [["own", "Usual"], ["thin", "Thin"], ["thick", "Thick"], ["cords", "With long cords"], ["gold", "Gold and black"]]), hidden: () => !clothed() || /loose|turban/.test(o.get("you.drape")) },
      { ...choice("you.colour", "Dishdasha", "White for the summer; cream, grey, navy, brown or olive when it's cooler.", [["white", "White"], ["cream", "Cream"], ["grey", "Grey"], ["navy", "Navy"], ["brown", "Brown"], ["olive", "Olive"]]), hidden: () => !robed() },
      { ...choice("you.cut", "Its cut", "With a stand collar, as in Kuwait; bare-necked with a long tassel, as in the Emirates; or with a short one and coloured thread, as in Oman.", [["kuwait", "Kuwaiti"], ["uae", "Emirati"], ["oman", "Omani"]]), hidden: () => !robed() || !kitKnows("neck_ae") },
      { ...choice("you.set", "Colours", "Six sets of colours for each outfit, chosen to go together.", [["1", "First"], ["2", "Second"], ["3", "Third"], ["4", "Fourth"], ["5", "Fifth"], ["6", "Sixth"]]), hidden: robed },
      choice("you.shoes", "On your feet", "What the outfit comes with, or sandals, leather shoes or trainers.", [["own", "As it comes"], ["sandals", "Sandals"], ["shoes", "Leather shoes"], ["trainers", "Trainers"]]),
      choice("you.beard", "Beard", "Trimmed, full, a moustache, a goatee, stubble, or clean-shaven.", [["trimmed", "Trimmed"], ["full", "Full"], ["tache", "Moustache"], ["goatee", "Goatee"], ["stubble", "Stubble"], ["none", "Clean-shaven"]]),
      choice("you.eyewear", "Glasses", "Glasses, sunglasses, or neither.", [["none", "None"], ["glasses", "Glasses"], ["shades", "Sunglasses"]]),
      sw("you.watch", "Watch", "A steel watch on your left wrist.", () => !kitKnows("watch_m")),
    ] },
    { id: "world", title: "World", rows: [
      { kind: "slider", id: "world.time", label: "Time of day", about: "The hour in the game. It moves on from here.", min: 0, max: 24, step: 0.25, round: true, get: () => f.hour.get(), set: h => f.hour.set(h), show: clock },
      {
        kind: "choice", id: "world.moment", label: "Go to", about: "A time of day to see Kuwait in.",
        choices: () => [{ value: String(moments()[0]), label: "Dawn" }, { value: "12", label: "Midday" }, { value: String(moments()[2]), label: "Sunset" }, { value: "22", label: "Night" }],
        get: () => String(moments().reduce((a, b) => (apart(b, f.hour.get()) < apart(a, f.hour.get()) ? b : a))),
        instead: () => (moments().some(m => apart(m, f.hour.get()) < 0.1) ? null : "—"), set: v => f.hour.set(Number(v)),
        next: by => { const h = f.hour.get(), l = moments(); return String(by < 0 ? l.filter(m => m < h).at(-1) ?? l.at(-1) : l.find(m => m > h) ?? l[0]); },
      },
      {
        kind: "choice", id: "world.day", label: "Length of a day", about: "How long the game's day and night take together.",
        choices: () => DAYS.map(([value, label]) => ({ value, label })), get: () => String(o.get("world.day")), instead: () => (DAYS.some(([v]) => v === String(o.get("world.day"))) ? null : `${Math.round(o.get("world.day"))} minutes`), set: v => o.set("world.day", Number(v)),
      },
      choice("world.weather", "Weather", "From a clear summer's day to rain, thunder, fog and dust.",
        [["clear", "Clear summer"], ["few", "A few clouds"], ["partly", "Partly cloudy"], ["cloudy", "Cloudy"], ["overcast", "Overcast"], ["winter", "Winter rain"], ["storm", "Thunderstorm"], ["mist", "Fog"], ["haze", "Dusty haze"], ["toz", "Dust storm"]]),
      choice("world.season", "Season", "Ramadan evenings: lanterns and lit arches in the streets, tables set by the mosques at sunset, the city up till late, and Gergean's three nights in the middle, or Gergean every evening. By the calendar, it comes with the real one.",
        [["auto", "By the calendar"], ["off", "Off"], ["ramadan", "Ramadan"], ["gergean", "Ramadan, Gergean nights"]]),
    ] },
    { id: "access", title: "Accessibility", rows: [
      slider("access.shake", "Camera shake", "How much speed, rough ground, a crash or a blow moves the view. Off, it stays still.", { min: 0, max: 1, step: 0.1, show: v => (v < 0.005 ? "Off" : percent(v)) }),
      sw("access.widen", "Wider view at speed", "The view opens up the faster you drive. Off, if it makes you uneasy."),
      sw("access.gentleFlash", "Reduce flashing", "A speed camera and lightning glow softly instead of flashing."),
    ] },
  ];
  return pages;
}

/** a little before the sun's up and down on the day it is */
const moments = (): number[] => [Math.round((TODAY.rise - 0.2) * 10) / 10, 12, Math.round((TODAY.set - 0.5) * 10) / 10, 22];
const DAYS = [["24", "24 minutes"], ["48", "48 minutes"], ["120", "2 hours"], ["1440", "24 hours"], ["0", "Time stands still"]] as const;
/** hours between two times of day, the short way round */
const apart = (a: number, b: number): number => { const d = Math.abs(a - b) % 24; return Math.min(d, 24 - d); };

/** A quality with nothing set over it (the frame rate's limit isn't the picture's: as it's given). */
function plain(e: GraphicsEngine, quality: GraphicsValues["quality"], limit: number | null | undefined): void {
  const v = e.get();
  e.reset?.();
  e.set({ quality, ...(v.scale !== undefined ? { scale: null } : {}), ...(v.upscale !== undefined ? { upscale: "off" as const } : {}), ...(limit !== undefined ? { limit } : {}) });
}

/** the line under Quality: the screen's speed; on an iPhone held to 60, how to let it go faster */
export function hzText(e: GraphicsEngine, f: Pick<MenuFacts, "phone" | "apple">): string {
  const s = e.status(), line = `This screen is giving ${s.hz} frames a second now, drawn at ${s.render[0]} × ${s.render[1]}.`;
  if (!f.phone && s.card) {
    const ms = (v: number) => `${v.toFixed(1)} ms`, took = [s.gpuMs ? `the card ${ms(s.gpuMs)}` : "", s.scriptMs ? `the processor ${ms(s.scriptMs)}` : ""].filter(Boolean).join(" and ");
    return `${line} Graphics card: ${s.card}.${took ? ` A frame takes ${took}.` : ""}`;
  }
  if (!f.phone || !f.apple || s.hz > 60) return line;
  return `${line} If your iPhone has a faster one (ProMotion), Safari holds it to 60: in Settings → Apps → Safari → Advanced → Feature Flags, turn off “Prefer Page Rendering Updates near 60fps”, then swipe Safari away and open it again.`;
}

/** Put a page's rows back as the game has them. */
export function resetPage(page: string | undefined, o: Options, e: GraphicsEngine): void {
  o.reset(page);
  if (page && page !== "graphics") return;
  plain(e, "auto", e.get().limit === undefined ? undefined : null);
}

/** One step of a row: − / + (the arrows, the stick), or 0 for its own button (A, Enter, a click). Says whether it did anything. */
export function stepRow(row: PickRow, by: -1 | 0 | 1): boolean {
  if (row.kind === "action") { if (by !== 0) return false; row.act(); return true; }
  if (row.kind === "switch") {
    const v = by === 0 ? !row.get() : by > 0;
    if (v === row.get()) return false;
    row.set(v);
    return true;
  }
  if (row.kind === "choice") {
    const all = row.choices(), at = all.findIndex(c => c.value === row.get());
    // (from "Custom": back to the choice it was made from)
    const between = row.instead?.() ? row.next?.(by) ?? row.get() : null;
    const next = between !== null ? Math.max(0, all.findIndex(c => c.value === between)) : by === 0 ? (at + 1) % all.length : at + by;
    const c = all[next];
    if (!c) return false;
    row.set(c.value);
    return true;
  }
  if (by === 0) return false;
  const was = row.get();
  let v = Math.round((was + by * row.step - row.min) / row.step) * row.step + row.min;
  v = row.round ? row.min + ((v - row.min) % (row.max - row.min) + row.max - row.min) % (row.max - row.min) : Math.min(row.max, Math.max(row.min, v));
  v = Number(v.toFixed(4));
  if (v === was) return false;
  row.set(v);
  return true;
}

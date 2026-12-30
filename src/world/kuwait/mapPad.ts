/**
 * The map screen's controls, apart from the screen itself (no DOM here: the tests read it): what it
 * reads of a controller and the keys each frame, how the stick and the triggers move and zoom the
 * view, the crosshair's pull onto a mark near it, and the buttons shown along the bottom.
 */
import type { Device, PadButton } from "../../engine/core/Input";

/** what the map reads of the game's input (engine/core/Input has it all) */
export interface MapInput {
  padTapped(b: PadButton): boolean;
  padHeld(b: PadButton): boolean;
  padValue(b: PadButton): number;
  /** a stick's reading, its dead middle taken out: + right, + down */
  padStick(which: "L" | "R"): { x: number; y: number; m: number };
  /** the controller's id as the browser gives it ("" with none) */
  readonly padId: string;
  tapped(code: string): boolean;
  keyHeld(code: string): boolean;
  readonly lastDevice: Device;
  /** what's held now is nobody's until it's let go: these sticks, these triggers, and every other button */
  spend(sticks: readonly ("LS" | "RS")[], triggers: readonly PadButton[]): void;
}

/** with the stick pushed all the way the view crosses this many of the picture's shorter sides a second (so a phone's small picture isn't over in a blink) */
export const PAN_SPEED = 1.15;
/** how fast a trigger pulled all the way zooms: the scale's logarithm a second (about five times closer, or further, each second) */
export const ZOOM_RATE = 1.65;
/** how soon the view gathers its speed and sheds it, s */
export const EASE = 0.1;
/** a mark this near the crosshair has it, screen pixels */
export const REACH = 26;
/** going there at once: the button held this long, s */
export const HOLD = 0.6;

/** a trigger's pull past its slack, 0 … 1 */
const pull = (v: number) => Math.max(0, (v - 0.06) / 0.94);

/**
 * What the controller and the keys ask of the view now: across and down (each −1 … 1; the stick
 * squared, so a light push creeps and a full one runs) and the zoom (+ in, −1 … 1: the right
 * trigger less the left, the right stick up and down, + and −); and whether it was the controller
 * asking, or the keys. The same object every call.
 */
export function mapWish(input: MapInput): { x: number; y: number; zoom: number; pad: boolean; keys: boolean } {
  const l = input.padStick("L"), r = input.padStick("R"), k = (a: string, b: string) => (input.keyHeld(a) || input.keyHeld(b) ? 1 : 0);
  const kx = k("KeyD", "ArrowRight") - k("KeyA", "ArrowLeft"), ky = k("KeyS", "ArrowDown") - k("KeyW", "ArrowUp"), kz = k("Equal", "NumpadAdd") - k("Minus", "NumpadSubtract");
  const pz = pull(input.padValue("RT")) - pull(input.padValue("LT")) - r.y * r.m, n = Math.hypot(kx, ky);
  WISH.x = n ? kx / n : l.x * l.m; WISH.y = n ? ky / n : l.y * l.m;
  WISH.zoom = Math.max(-1, Math.min(1, pz + kz));
  WISH.pad = l.m > 0 || r.m > 0 || pull(input.padValue("RT")) > 0 || pull(input.padValue("LT")) > 0;
  WISH.keys = n > 0 || kz !== 0 || input.keyHeld("Equal") || input.keyHeld("Minus");
  return WISH;
}
const WISH = { x: 0, y: 0, zoom: 0, pad: false, keys: false };

/** a speed eased towards the one asked for: most of the way there in a few `tau` (s), whatever the frame rate */
export function ease(v: number, to: number, dt: number, tau = EASE): number {
  return to + (v - to) * Math.exp(-dt / tau);
}

/**
 * The mark the crosshair leans onto: the nearest within `reach` screen pixels of (x, z) at `scale`
 * metres a pixel (its index, or −1). The one it's on already (`held`) is let go a little further
 * out, and only for one clearly nearer: it doesn't flutter between two.
 */
export function magnet(marks: readonly { x: number; z: number }[], x: number, z: number, scale: number, reach = REACH, held = -1): number {
  let best = -1, bd = reach * scale;
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i]!, d = Math.hypot(m.x - x, m.z - z) * (i === held ? 0.75 : 1);
    if (d <= bd) { best = i; bd = d; }
  }
  return best;
}

/**
 * While the map has the controls the game gets none of them: every number of what was read is
 * nought and every switch off (which device it was stays). Whatever is added to the controls later
 * is held back too.
 */
export function withheld<T extends { device: Device }>(ctl: T): T {
  const c = ctl as Record<string, unknown>;
  for (const k in c) {
    if (typeof c[k] === "number") c[k] = 0;
    else if (typeof c[k] === "boolean") c[k] = false;
  }
  return ctl;
}

/** how far, in words: "350 m", "4.2 km", "112 km" */
export function farText(m: number): string {
  if (m < 995) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return m < 99950 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 1000)} km`;
}

/** a map place's kind in words (OpenStreetMap's place=*, the sites' kinds) */
export const KIND_WORDS: Record<string, string> = {
  state: "Governorate", city: "City", town: "Town", suburb: "Suburb", village: "Village", region: "Region", island: "Island", islet: "Island",
  neighbourhood: "Neighbourhood", quarter: "Neighbourhood", hamlet: "Hamlet", locality: "Area", field: "Area",
  tower: "Tower", landmark: "Landmark", heritage: "Heritage", park: "Park", sport: "Sport", coast: "Seafront", desert: "Desert", oil: "Oil field", border: "Border post", roadside: "Roadside",
  airport: "Airport", port: "Port", farm: "Farms", mosque: "Mosque", museum: "Museum", mall: "Mall", market: "Souq", beach: "Beach", ferry: "Ferry",
};

/** one hint of the bar along the bottom: the buttons (or keys), and what they do */
export type MapHint = [buttons: string[], does: string];

/**
 * The buttons along the bottom of the map, for what's in hand: a controller's (by the names
 * playground/ui/padIcons draws), or the keys and the mouse; none for a touch screen, where the
 * buttons are on the screen itself. `onDestination`: the crosshair is on where you're going.
 */
export function mapHints(device: Device, onDestination = false, picking = false): MapHint[] {
  if (picking) return mapHints(device).filter(([, d]) => /^(Move|Zoom|Where|Close|Set)/.test(d)).map(([b, d]) => [b, d.startsWith("Set") ? "Fire here" : d]);
  const set = onDestination ? "Clear destination" : "Set destination";
  if (device === "controller") return [[["LS"], "Move"], [["LT", "RT"], "Zoom"], [["A"], set], [["X"], "Hold: go there"], [["← →"], "Places"], [["LB", "RB"], "Filter"], [["L3"], "Legend"], [["R3"], "Where am I"], [["Y"], "Fly over"], [["B"], "Close"]];
  if (device === "keyboard") return [[["WASD", "Drag"], "Move"], [["+", "−", "Scroll"], "Zoom"], [["Enter", "Click"], set], [["G"], "Hold: go there"], [["Q", "E"], "Filter"], [["L"], "Legend"], [["C"], "Where am I"], [["O"], "Fly over"], [["Tab"], "Close"]];
  return [];
}

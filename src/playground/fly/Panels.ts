import * as THREE from "three";
import { SCREENS } from "./Displays";
import type { Heap, Tint } from "./Heap";
import { letters, type Draw, type Legends, type Spot } from "./Legends";

/**
 * The flight deck's working faces: the main panel under the glareshield, the pedestal between the seats, the board overhead. Each
 * a drawn face (Legends.ts) with its buttons, knobs and switches standing on it where they're drawn. The deck's frame: x to the
 * pilots' left, y up from their eyes, z toward the nose.
 */
export type P3 = readonly [number, number, number];
/** whose way of building one: a yoke or a stick by the side, how many engines its levers are for */
export interface DeckKind { stick: boolean; engines: 2 | 3 | 4 }
export const DECKS = { dc10: { stick: false, engines: 3 }, boeing: { stick: false, engines: 2 }, airbus: { stick: true, engines: 2 }, airbus4: { stick: true, engines: 4 } } as const satisfies Record<string, DeckKind>;

export const FLOOR = -1.22;
/** the captain's seat: across, the top of its cushion, its middle (the first officer's is its mirror) */
export const SEAT = { x: 0.53, top: -0.753, z: 0.03 } as const;
const arr = (v: THREE.Vector3): [number, number, number] => [v.x, v.y, v.z], LEFT = new THREE.Vector3(-1, 0, 0);

// ---- the main panel ------------------------------------------------------------------------------------------
/** it leans back at the top by this; a point on it `x` across, `y` up from its middle, `d` behind its face */
const LEAN = -0.16;
export function facing(x: number, y: number, d = 0): THREE.Vector3 { return new THREE.Vector3(0, y, d).applyEuler(new THREE.Euler(-LEAN, 0, 0)).add(new THREE.Vector3(x, -0.505, 0.795)); }
const UP = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(-LEAN, 0, 0)), on = (x: number, y: number, d = -0.0004): Spot => ({ at: facing(x, y, 0.005 + d), right: LEFT, up: UP });
/** the autopilot's strip, in the glareshield's edge */
export const STRIP = { y: -0.318, z: 0.725, wide: 0.82, high: 0.0704 } as const;
/** the screens on it: across, up, which part of the picture, wide, high (m) */
type Part = readonly [number, number, number, number];
export const FACES: readonly { x: number; y: number; part: Part; w: number; h: number }[] = [
  { x: 0.56, y: 0, part: SCREENS.flight, w: 0.235, h: 0.235 }, { x: 0.295, y: 0, part: SCREENS.map, w: 0.235, h: 0.235 }, { x: 0.06, y: 0, part: SCREENS.engines, w: 0.214, h: 0.235 },
  { x: -0.295, y: 0, part: SCREENS.map, w: 0.235, h: 0.235 }, { x: -0.56, y: 0, part: SCREENS.flight, w: 0.235, h: 0.235 }, { x: -0.112, y: 0.064, part: SCREENS.spare, w: 0.088, h: 0.088 },
  { x: 0.75, y: 0.064, part: SCREENS.clock, w: 0.088, h: 0.088 }, { x: -0.75, y: 0.064, part: SCREENS.clock, w: 0.088, h: 0.088 },
];
/** the gear's lever: across, its pivot up the panel */
export const GEAR = { x: -0.112, y: -0.062 } as const;
export const PAINT = { board: "#747a7f", dark: "#24272a", line: "#aab0b4", text: "#eceeea", dim: "#c4c9c9", green: "#5fe58c", blue: "#8fd0ff", amber: "#ffb648", red: "#d8352a" } as const;
const say = (g: CanvasRenderingContext2D, t: string, x: number, y: number, px: number, c: string = PAINT.text, w = 600) => { g.font = letters(px, w); g.fillStyle = c; g.fillText(t, x, y); };
const plate = (g: CanvasRenderingContext2D, w: number, h: number, c: string = PAINT.board) => { g.fillStyle = c; g.fillRect(-2, -2, w + 4, h + 4); };

/** a small round dial's face: its scale, its name, and where its needle lies */
const dial = (name: string, marks: readonly string[], at: number, band?: readonly [number, number, string]): Draw => (g, w) => {
  const c = w / 2, r = c * 0.92, a = (k: number) => (0.75 + k * 1.5) * Math.PI; plate(g, w, w, "#0b0c0d");
  if (band) { g.strokeStyle = band[2]; g.lineWidth = w * 0.045; g.beginPath(); g.arc(c, c, r * 0.95, a(band[0]), a(band[1])); g.stroke(); }
  g.strokeStyle = PAINT.text; g.lineWidth = w * 0.018; for (let i = 0; i <= 20; i++) { const q = a(i / 20), l = i % 5 ? 0.88 : 0.8; g.beginPath(); g.moveTo(c + Math.cos(q) * r, c + Math.sin(q) * r); g.lineTo(c + Math.cos(q) * r * l, c + Math.sin(q) * r * l); g.stroke(); }
  marks.forEach((m, i) => { const q = a(i / (marks.length - 1)); say(g, m, c + Math.cos(q) * r * 0.62, c + Math.sin(q) * r * 0.62, w * 0.15); }); say(g, name, c, c + r * 0.72, w * 0.11, PAINT.dim);
  const q = a(at); g.strokeStyle = PAINT.text; g.lineWidth = w * 0.04; g.lineCap = "round"; g.beginPath(); g.moveTo(c - Math.cos(q) * r * 0.16, c - Math.sin(q) * r * 0.16); g.lineTo(c + Math.cos(q) * r * 0.78, c + Math.sin(q) * r * 0.78); g.stroke(); g.fillStyle = "#3a3e42"; g.beginPath(); g.arc(c, c, r * 0.12, 0, 7); g.fill();
};

export function mainPanel(h: Heap, l: Legends, sill: number): void {
  // the glareshield: from the windows' foot back over the panel, a soft rounded lip, and the autopilot's strip in it
  const top = (x: number, k: number): P3 => { const f = Math.abs(x) / 1.2, front = 1.22 - 0.3 * f ** 1.6; return [x, sill + 0.03 + 0.035 * Math.sin(k * Math.PI / 2) - 0.012 * f, front + (0.755 + 0.05 * f - front) * k]; };
  const n = h.lite ? 12 : 24, xs = Array.from({ length: n + 1 }, (_, i) => -1.2 + i * 2.4 / n), rows = [0, 0.3, 0.6, 0.85, 1].map(k => xs.map(x => top(x, k))), lip = rows.at(-1)!;
  rows.push(lip.map(([x, y, z]) => [x, y - 0.008, z - 0.016]), lip.map(([x, y, z]) => [x, y - 0.026, z - 0.022]), lip.map(([x, y, z]) => [x, y - 0.045, z - 0.012]), lip.map(([x, y, z]) => [x, y - 0.05, z + 0.12]));
  h.skin(rows, "dark", { flip: true, gloss: 0.04 });
  h.box(0.9, 0.092, 0.06, "trim", [0, STRIP.y, STRIP.z + 0.02], { r: 0.008, gloss: 0.2 });
  // its knobs, standing where the strip has them drawn; its push buttons either end; the two warning lamps
  for (const px of [250, 500, 750]) { const x = STRIP.wide * (0.5 - px / 1024); h.add(new THREE.CylinderGeometry(0.0125, 0.0135, 0.022, h.round(20)), "black", { at: [x, STRIP.y - 0.0028, STRIP.z - 0.023], turn: [Math.PI / 2, 0, 0], gloss: 0.45 }).box(0.002, 0.012, 0.001, "white", [x, STRIP.y + 0.003, STRIP.z - 0.0345], { r: 0 }); }
  for (const s of [1, -1]) { for (const [x, c] of [[0.56, "red"], [0.62, "amber"]] as const) h.box(0.042, 0.03, 0.012, c, [x * s, STRIP.y - 0.004, STRIP.z + 0.004], { gloss: 0.5 }); h.box(0.2, 0.07, 0.03, "trim", [0.565 * s, STRIP.y - 0.004, STRIP.z + 0.022], { r: 0.008, gloss: 0.2 }); h.add(new THREE.CylinderGeometry(0.009, 0.01, 0.018, h.round(14)), "black", { at: [0.5 * s, STRIP.y - 0.004, STRIP.z], turn: [Math.PI / 2, 0, 0], gloss: 0.45 }); }
  // the panel itself, leaning back, a dark frame proud of it round every screen, a screw at each corner
  // (it ends over the pilots' knees; between them it goes on down behind the pedestal)
  h.box(2.5, 0.436, 0.03, "panel", arr(facing(0, 0.032, 0.02)), { turn: [-LEAN, 0, 0], gloss: 0.12 }).box(0.42, 0.3, 0.03, "panel", arr(facing(0, -0.3, 0.021)), { turn: [-LEAN, 0, 0], gloss: 0.12 });
  const T: P3 = [-LEAN, 0, 0];
  for (const { x, y, w, h: H } of FACES) { const b = w > 0.2 ? 0.017 : 0.01, f = (dx: number, dy: number, W: number, Q: number) => h.box(W, Q, 0.022, "black", arr(facing(x + dx, y + dy, -0.001)), { turn: T, r: 0.005, gloss: 0.3 }), e = b / 2 - 0.0005; f(0, H / 2 + e, w + b * 2, b); f(0, -H / 2 - e, w + b * 2, b); f(w / 2 + e, 0, b, H); f(-w / 2 - e, 0, b, H); }
  // the round dials that are left, out by the wall; the screens' own knobs, and their names
  for (const s of [1, -1]) {
    for (const [x, y, k] of [[0.75, -0.062, 0], [0.855, 0.064, 1], [0.855, -0.062, 2]] as const) {
      l.put(`dial ${k}`, 0.082, 0.082, 1100, on(x * s, y, -0.0068), [dial("BRAKE", ["0", "1", "2", "3", "4"], 0.74, [0.66, 0.84, PAINT.green]), dial("CABIN", ["0", "2", "4", "6", "8"], 0.2), dial("TEMP", ["0", "20", "40", "60", "80"], 0.32, [0.85, 1, PAINT.red])][k]!);
      h.add(new THREE.TorusGeometry(0.0405, 0.0055, h.lite ? 5 : 8, h.round(28)), "black", { at: arr(facing(x * s, y, -0.004)), turn: T, gloss: 0.5 });
    }
    for (const x of [0.56, 0.295]) { l.put(x > 0.4 ? "set flight" : "set map", 0.235, 0.034, 900, on(x * s, -0.158), (g, w, H) => { plate(g, w, H); (x > 0.4 ? ["MINS", "BRT", "BARO"] : ["RANGE", "BRT", "MODE"]).forEach((t, i) => say(g, t, w * (0.16 + i * 0.34), H * 0.18, 9)); });
      for (const d of [-0.34, 0, 0.34]) h.add(new THREE.CylinderGeometry(0.0085, 0.0095, 0.016, h.round(14)), "black", { at: arr(facing(x * s - d * 0.235, -0.162, -0.006)), turn: [Math.PI / 2 - LEAN, 0, 0], gloss: 0.45 }).box(0.0018, 0.008, 0.001, "white", arr(facing(x * s - d * 0.235, -0.159, -0.0145)), { turn: T, r: 0 }); }
    // fresh air from the panel's ends, and a card clipped by it
    h.add(new THREE.CylinderGeometry(0.028, 0.03, 0.02, h.round(20)), "dark", { at: arr(facing(0.985 * s, 0.07, -0.004)), turn: [Math.PI / 2 - LEAN, 0, 0], gloss: 0.4 }).add(new THREE.SphereGeometry(0.019, h.round(12), h.round(8)), "grey", { at: arr(facing(0.985 * s, 0.07, -0.006)), gloss: 0.35 });
    l.put("card", 0.095, 0.135, 900, on(0.985 * s, -0.055, -0.004), (g, w, H) => { plate(g, w, H, "#e9e7dc"); g.fillStyle = "#33526b"; g.fillRect(0, 0, w, 15); say(g, "BEFORE TAKE-OFF", w / 2, 8, 8, "#ffffff", 700); ["Doors", "Flaps", "Trim", "Spoilers", "Lights", "Runway clear"].forEach((t, i) => { const y = 25 + i * 11; g.textAlign = "left"; say(g, t, 6, y, 8, "#2b2b2b"); g.textAlign = "right"; say(g, ["shut", "15", "set", "in", "on", "look"][i]!, w - 6, y, 8, "#2b2b2b"); g.textAlign = "center"; }); });
    h.box(0.03, 0.01, 0.006, "metal", arr(facing(0.985 * s, 0.013, -0.003)), { turn: T, r: 0, gloss: 0.6 });
  }
  // the gear's lever, up and down in its slot; the small one beside it brings the wheels down if all else fails
  l.put("gear", 0.105, 0.125, 1000, on(GEAR.x, GEAR.y), (g, w, H) => { plate(g, w, H); g.strokeStyle = PAINT.line; g.lineWidth = 1.2; g.strokeRect(3, 3, w - 6, H - 6); say(g, "GEAR", w * 0.24, 13, 11, PAINT.text, 700); say(g, "UP", w * 0.8, H * 0.2, 11); say(g, "DOWN", w * 0.8, H * 0.86, 11); g.fillStyle = "#08090a"; g.fillRect(w * 0.44, H * 0.12, w * 0.13, H * 0.76); });
  l.put("placard", 0.214, 0.03, 700, on(0.06, -0.156), (g, w, H) => { plate(g, w, H); say(g, "LOWEST TURN ON THE GROUND 45 m BETWEEN KERBS", w / 2, H * 0.3, 6.5, PAINT.dim); say(g, "EMERGENCY LIGHTS   ARMED", w / 2, H * 0.75, 7.5); });
  // the rudder pedals, down in the dark
  for (const s of [1, -1]) for (const x of [0.41, 0.65]) h.box(0.1, 0.16, 0.025, "metal", [x * s, FLOOR + 0.16, 0.98], { turn: [-0.5, 0, 0], ao: 0.6 }).rod([x * s, FLOOR + 0.1, 1.0], [x * s, FLOOR + 0.02, 1.12], 0.012, "metal", { sides: 6 });
}

// ---- the pedestal ----------------------------------------------------------------------------------------------
/** its levers' pivots: the throttles' middle, the spoilers' (the captain's side), the flaps' */
export const LEVERS = { y: -0.72, z: 0.33, spoil: [0.128, -0.7, 0.2] as P3, flap: [-0.128, -0.7, 0.2] as P3 } as const;
/** across from the middle, each throttle */
export const throttlesAt = (n: 2 | 3 | 4): number[] => Array.from({ length: n }, (_, i) => ((n - 1) / 2 - i) * (n === 2 ? 0.066 : n === 3 ? 0.052 : 0.042));
/** an angle of a lever in its slot, back … forward */
export const lever = (k: number): number => -0.55 + k * 1.15;
const PED = { top: -0.6985, wide: 0.33, z0: -0.35, z1: 0.45 } as const, FWD = new THREE.Vector3(0, 0, 1);

export function pedestal(h: Heap, l: Legends, kind: DeckKind): void {
  const { top, wide, z0, z1 } = PED, mid = (z0 + z1) / 2, long = z1 - z0; h.box(0.36, 0.6, 1.02, "trim", [0, -1.0, 0.16], { r: 0.02, ao: 0.85 });
  // its top, all in one drawn face: the levers' slots and their places, the radios' frames, the small switches
  l.put("pedestal", wide, long, 680, { at: new THREE.Vector3(0, top + 0.0002, mid), right: LEFT, up: FWD }, (g, w, H) => {
    const X = (x: number) => w / 2 - x * 680, Y = (z: number) => H / 2 - (z - mid) * 680; plate(g, w, H, "#5d6368"); g.strokeStyle = PAINT.line;
    const frame = (x: number, z: number, W: number, L: number) => { g.fillStyle = PAINT.board; g.lineWidth = 1; g.beginPath(); g.roundRect(X(x) - W * 340, Y(z) - L * 340, W * 680, L * 680, 4); g.fill(); g.strokeStyle = "#4a4f54"; g.stroke(); };
    for (const s of [1, -1]) { frame(0.128 * s, 0.2, 0.066, 0.23); g.fillStyle = "#08090a"; g.beginPath(); g.roundRect(X(0.128 * s) - 5, Y(0.2) - 68, 10, 136, 5); g.fill(); }
    const notch = (x: number, k: number, t: string) => { const y = Y(0.2 + 0.105 * Math.sin(0.5 - k)); g.fillStyle = PAINT.text; g.fillRect(X(x) + (x < 0 ? -11 : 6), y - 0.75, 5, 1.5); say(g, t, X(x) + (x < 0 ? -16 : 16), y, 7); };
    ["0", "5", "15", "25", "35"].forEach((t, i) => notch(-0.128, i / 4, t)); [["IN", 0], ["½", 0.5], ["OUT", 1]].forEach(([t, k]) => notch(0.128, k as number, t as string)); say(g, "FLAP", X(-0.128), Y(0.305), 8, PAINT.text, 700); say(g, "SPOILERS", X(0.128), Y(0.305), 8, PAINT.text, 700);
    frame(0, 0.09, 0.17, 0.075); throttlesAt(kind.engines).forEach((x, i) => { say(g, String(i + 1), X(x), Y(0.115), 9, PAINT.text, 700); }); say(g, "FUEL", X(0.0), Y(0.0605), 8); g.textAlign = "left"; g.textAlign = "center";
    for (let k = 0; k < 4; k++) for (const s of [1, -1]) { const z = 0.015 - k * 0.09; frame(0.0825 * s, z, 0.155, 0.084); say(g, k === 3 ? (s > 0 ? "LIGHTS" : "DOOR") : k === 2 ? (s > 0 ? "SPEAKER" : "RUDDER TRIM") : `RADIO ${k * 2 + (s > 0 ? 1 : 2)}`, X(0.0825 * s), Y(z + 0.034), 7); for (const c of [[-0.066, 0.034], [0.066, 0.034], [-0.066, -0.034], [0.066, -0.034]] as const) { g.fillStyle = "#33373b"; g.beginPath(); g.arc(X(0.0825 * s + c[0]), Y(z + c[1]), 2, 0, 7); g.fill(); } if (k > 1) ["", "", ""].forEach((_, i) => say(g, k === 3 ? ["PANEL", "FLOOR", "DOME"][i]! : ["VOL", "INT", "PA"][i]!, X(0.0825 * s + (1 - i) * 0.045), Y(z + 0.016), 6, PAINT.dim)); }
  });
  h.box(0.345, 0.014, 0.82, "trim", [0, top - 0.0074, mid], { r: 0.005, gloss: 0.15 });
  // ahead of them, sloping up to the panel: the two keyboards with their small screens
  const S = -0.34, slope = new THREE.Euler(S, 0, 0), up = new THREE.Vector3(0, 0, 1).applyEuler(slope), at = (x: number, y: number, d = 0): THREE.Vector3 => new THREE.Vector3(x, d, y).applyEuler(slope).add(new THREE.Vector3(0, -0.662, 0.548));
  h.box(0.36, 0.05, 0.235, "trim", arr(at(0, 0, -0.027)), { turn: [S, 0, 0], r: 0.01, gloss: 0.2 });
  for (const s of [1, -1]) {
    h.box(0.152, 0.012, 0.212, "dark", arr(at(0.083 * s, 0, 0.001)), { turn: [S, 0, 0], r: 0.006, gloss: 0.25 });
    l.put("keys", 0.142, 0.2, 1000, { at: at(0.083 * s, 0, 0.0074), right: LEFT, up }, (g, w, H) => {
      plate(g, w, H, "#3a3f44"); const key = (x: number, y: number, W: number, q: number, t: string) => { g.fillStyle = "#17191b"; g.beginPath(); g.roundRect(x, y, W, q, 2); g.fill(); say(g, t, x + W / 2, y + q / 2 + 0.5, 7); };
      for (let i = 0; i < 5; i++) { key(3, 16 + i * 14, 9, 7, "–"); key(w - 12, 16 + i * 14, 9, 7, "–"); }
      ["INIT", "RTE", "DEP", "VNAV", "PROG", "FIX", "LEGS", "HOLD", "FUEL", "EXEC"].forEach((t, i) => key(6 + (i % 5) * 26.6, 96 + Math.floor(i / 5) * 12, 24, 10, t)); "1234567890.±".split("").forEach((t, i) => key(6 + (i % 3) * 14, 124 + Math.floor(i / 3) * 17, 12, 14, t)); "ABCDEFGHIJKLMNOPQRSTUVWXYZ/ ".split("").forEach((t, i) => key(54 + (i % 7) * 12, 124 + Math.floor(i / 7) * 17, 10.6, 14, t));
    });
    l.put("page", 0.106, 0.078, 1300, { at: at(0.083 * s, 0.05, 0.0078), right: LEFT, up }, (g, w, H) => {
      plate(g, w, H, "#030504"); say(g, "ROUTE 1", w / 2, 9, 11, "#dfe6e2"); const row = (i: number, a: string, b: string, c: string) => { const y = 26 + i * 17; g.textAlign = "left"; say(g, a, 5, y, 11, c); g.textAlign = "right"; say(g, b, w - 5, y, 11, c); g.textAlign = "center"; };
      row(0, "KUWAIT", "33R", "#5fe58c"); row(1, "BAY", "900 m", "#dfe6e2"); row(2, "FAILAKA", "3000 m", "#dfe6e2"); g.fillStyle = "#6b7470"; g.fillRect(5, 71, w - 10, 1); row(3, "< INDEX", "GO >", "#8fd0ff");
    }, 1);
  }
  // the throttles' hump with its slots
  h.add(new THREE.CylinderGeometry(0.115, 0.115, 0.19, h.round(28), 1, false, 0, Math.PI), "trim", { at: [0, -0.725, 0.33], turn: [0, 0, Math.PI / 2], gloss: 0.2 });
  for (const s of [1, -1]) h.add(new THREE.CylinderGeometry(0.117, 0.117, 0.004, h.round(28), 1, false, 0, Math.PI), "grey", { at: [0.094 * s, -0.725, 0.33], turn: [0, 0, Math.PI / 2], gloss: 0.35 });
  for (const x of throttlesAt(kind.engines)) h.add(new THREE.TorusGeometry(0.1155, 0.004, 4, h.round(20), Math.PI * 0.72), "black", { at: [x, -0.725, 0.33], turn: [0, Math.PI / 2, 0], ao: 0.4 });
  // each engine's fuel switch behind its lever; the radios' windows and knobs; the parking brake
  for (const x of throttlesAt(kind.engines)) h.box(0.012, 0.012, 0.02, "metal", [x, top + 0.007, 0.088], { r: 0.002, gloss: 0.5 }).box(0.017, 0.012, 0.012, "red", [x, top + 0.019, 0.093], { r: 0.003, gloss: 0.4 });
  for (let k = 0; k < 4; k++) for (const s of [1, -1]) {
    const x = 0.0825 * s, z = 0.015 - k * 0.09;
    if (k < 2) { l.put(`tuned ${k}${s}`, 0.12, 0.022, 900, { at: new THREE.Vector3(x, top + 0.0032, z + 0.013), right: LEFT, up: FWD }, (g, w, H) => { plate(g, w, H, "#050302"); say(g, k ? (s > 0 ? "109.50" : "110.30") : s > 0 ? "118.30" : "121.90", w * 0.26, H / 2 + 1, 15, "#ff9d3c", 700); say(g, k ? "113.20" : "127.50", w * 0.74, H / 2 + 1, 15, "#b9681f", 700); }, 1); h.box(0.126, 0.004, 0.028, "black", [x, top + 0.0008, z + 0.013], { r: 0, gloss: 0.4 }); for (const d of [-0.05, 0.05]) h.add(new THREE.CylinderGeometry(0.0085, 0.0095, 0.016, h.round(14)), "black", { at: [x + d, top + 0.008, z - 0.022], gloss: 0.45 }).add(new THREE.CylinderGeometry(0.0055, 0.006, 0.01, h.round(12)), "metal", { at: [x + d, top + 0.02, z - 0.022], gloss: 0.5 }); h.box(0.02, 0.006, 0.013, "grey", [x, top + 0.003, z - 0.022], { r: 0, gloss: 0.3 }); }
    else for (const d of [-0.045, 0, 0.045]) h.add(new THREE.CylinderGeometry(0.0095, 0.0105, 0.015, h.round(14)), "black", { at: [x + d, top + 0.0075, z - 0.012], gloss: 0.45 }).box(0.0018, 0.001, 0.008, "white", [x + d, top + 0.0153, z - 0.008], { r: 0 });
  }
  h.box(0.05, 0.012, 0.016, "metal", [0.128, top + 0.006, 0.062], { r: 0.003, gloss: 0.5 }).box(0.036, 0.012, 0.02, "red", [0.128, top + 0.014, 0.062], { r: 0.004, gloss: 0.35 });
}

// ---- overhead --------------------------------------------------------------------------------------------------
/** what's on the board: a name for each square, and its controls in rows (k a lit button, t a toggle, r a turning knob, g a dial, f a fire handle), with theirs */
const BOARD: readonly (readonly [string, string, string])[] = [
  ["LIGHTS", "ttt/ttt", "LAND L,LAND R,NOSE,NAV,BEACON,STROBE"], ["SIGNS", "tt/kk", "BELTS,SMOKE,EXITS:on,CALL"], ["START", "rrr", "1,2,3"], ["RAIN", "rr/kk", "WIPER L,WIPER R,HEAT:on,HEAT:on"],
  ["ANTI-ICE", "kk/kkk", "WING L,WING R,ENG 1,ENG 2,ENG 3"], ["AIR", "rkr/kk", "COCKPIT,PACK:on,CABIN,BLEED,BLEED"], ["CABIN PRESSURE", "gg", "HEIGHT,CHANGE"], ["OXYGEN", "kt/g", "MASKS,CREW,SUPPLY"],
  ["HYDRAULIC", "kkk/kkk", "1:on,2:on,3:on,AUX,AUX,RAM"], ["FUEL", "kkk/kkk", "L:on,MID:on,R:on,L:on,MID:on,R:on"], ["ELECTRIC", "kkk/kkk", "GEN 1:on,GEN 2:on,GEN 3:on,BUS,BATT:on,APU"], ["APU", "rk/g", "MASTER,AVAIL:ok,EGT"],
  ["FIRE", "fff/kk", "1,2,3,BOTTLE,TEST"], ["CARGO", "tt/kk", "FORWARD,AFT,HEAT,DOOR"], ["NAVIGATION", "rrr", "1,2,3"], ["RECORDER", "tk", "TEST,ERASE"],
  ["DOORS", "kkk/k", "1:on,2:on,3:on,COCKPIT:on"], ["GALLEY", "tk", "POWER,OVEN"], ["CALLS", "kk/k", "CREW,GROUND,ALL"], ["LAMPS", "rr/t", "PANEL,DOME,TEST"],
];
const COLS = 4, CELL = 0.178, ROOF = { z: 0.33, tilt: 0.12 } as const;
const roof = (x: number, z: number, d = 0): P3 => [x, 0.545 + (0.32 - z) * ROOF.tilt - d, z];
/** a square's controls: which kind, how far across and down it (0 … 1), what each is called */
function controls([, rows, names]: (typeof BOARD)[number]): { kind: string; u: number; v: number; name: string; state: string }[] {
  const n = names.split(","), all = rows.split("/"); let i = 0;
  return all.flatMap((r, j) => [...r].map((kind, a) => { const [name, state = ""] = (n[i++] ?? "").split(":"); return { kind, u: (a + 0.5) / r.length * 0.88 + 0.06, v: all.length === 1 ? 0.6 : 0.42 + j * 0.36, name: name!, state }; }));
}

export function overhead(h: Heap, l: Legends): void {
  const rows = BOARD.length / COLS, wide = COLS * CELL + 0.03, long = rows * CELL + 0.03, midZ = ROOF.z + CELL / 2 - rows * CELL / 2, turn: P3 = [ROOF.tilt, 0, 0], back = new THREE.Vector3(0, ROOF.tilt, -1).normalize(), fine = 760;
  h.box(wide + 0.05, 0.04, long + 0.05, "trim", roof(0, midZ, -0.022), { turn, gloss: 0.12 });
  l.put("overhead", wide, long, fine, { at: new THREE.Vector3(...roof(0, midZ, 0.0004)), right: LEFT, up: back }, (g, w, H) => {
    plate(g, w, H, "#565c61"); const c = CELL * fine, e = 0.015 * fine;
    BOARD.forEach((b, i) => {
      // (its foot is the front edge: the first row's the lowest as you look up at it)
      const x = e + (i % COLS) * c, y = H - e - (Math.floor(i / COLS) + 1) * c; g.fillStyle = PAINT.board; g.beginPath(); g.roundRect(x + 2, y + 2, c - 4, c - 4, 5); g.fill(); g.strokeStyle = "#474c51"; g.lineWidth = 1.5; g.stroke();
      for (const [a, q] of [[7, 7], [c - 7, 7], [7, c - 7], [c - 7, c - 7]] as const) { g.fillStyle = "#3b4044"; g.beginPath(); g.arc(x + a, y + q, 2.3, 0, 7); g.fill(); }
      g.strokeStyle = PAINT.line; g.lineWidth = 1; g.beginPath(); g.roundRect(x + 9, y + 15, c - 18, c - 24, 4); g.stroke(); g.font = letters(11, 700); const tw = g.measureText(b[0]).width + 8; g.fillStyle = PAINT.board; g.fillRect(x + c / 2 - tw / 2, y + 8, tw, 14); say(g, b[0], x + c / 2, y + 15, 11, PAINT.text, 700);
      const all = controls(b); g.strokeStyle = PAINT.green; g.globalAlpha = 0.75; if (["HYDRAULIC", "FUEL", "ELECTRIC"].includes(b[0])) for (let k = 0; k < 3; k++) { const p = all[k]!, q = all[k + 3]!; g.beginPath(); g.moveTo(x + p.u * c, y + p.v * c + 12); g.lineTo(x + q.u * c, y + q.v * c - 23); g.stroke(); } g.globalAlpha = 1;
      for (const { kind, u, v, name } of all) {
        const X = x + u * c, Y = y + v * c; say(g, name, X, Y - (kind === "g" ? 21 : 16), name.length > 6 ? 6.5 : 7.5);
        if (kind === "g") { g.save(); g.translate(X - 15, Y - 13); dial("", ["0", "", ""], 0.3 + u * 0.4, [0.75, 1, PAINT.red])(g, 30, 30); g.restore(); }
        if (kind === "r") for (let k = -2; k <= 2; k++) { const a = -Math.PI / 2 + k * 0.6; g.fillStyle = PAINT.text; g.beginPath(); g.arc(X + Math.cos(a) * 13, Y + Math.sin(a) * 13, 1.1, 0, 7); g.fill(); }
        if (kind === "t") { g.strokeStyle = PAINT.dim; g.lineWidth = 1; g.beginPath(); g.arc(X, Y, 7, 0, 7); g.stroke(); }
      }
    });
  });
  const lamp = (t: string, c: string): Draw => (g, w, H) => { plate(g, w, H, "#121416"); g.strokeStyle = "#30353a"; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, H - 2); if (t) say(g, t, w / 2, H / 2 + 1, 10, c, 700); };
  BOARD.forEach((b, i) => {
    const x0 = (COLS / 2 - (i % COLS)) * CELL, z0 = ROOF.z + CELL / 2 - (Math.floor(i / COLS) + 1) * CELL;
    controls(b).forEach(({ kind, u, v, state }, j) => {
      const x = x0 - u * CELL, z = z0 + v * CELL, at = (d: number, dz = 0): P3 => roof(x, z + dz, d);
      if (kind === "k") { h.box(0.022, 0.008, 0.02, "black", at(0.004), { r: 0, turn, gloss: 0.4 }); const [t, c] = state === "on" ? ["ON", "#6fb6e6"] : state === "ok" ? ["OK", "#4bbd72"] : ["", ""]; l.put(`lamp ${t}`, 0.0195, 0.0175, 1100, { at: new THREE.Vector3(...at(0.0086)), right: LEFT, up: back }, lamp(t, c), 1); }
      else if (kind === "t") { h.add(new THREE.CylinderGeometry(0.0055, 0.0065, 0.006, h.round(10)), "metal", { at: at(0.003), gloss: 0.5 }); h.rod(at(0.004), at(0.024, (i + j) % 3 ? 0.008 : -0.008), 0.0022, "metal", { r2: 0.0036, gloss: 0.7, sides: 6 }); }
      else if (kind === "r") h.add(new THREE.CylinderGeometry(0.0115, 0.0105, 0.016, h.round(16)), "black", { at: at(0.008), gloss: 0.5 }).box(0.0022, 0.002, 0.009, "white", at(0.0168, -0.004), { r: 0, turn });
      else if (kind === "g") h.add(new THREE.TorusGeometry(0.0195, 0.0024, 6, h.round(20)), "black", { at: at(0.001), turn: [Math.PI / 2 + ROOF.tilt, 0, 0], gloss: 0.5 });
      else if (kind === "f") h.box(0.034, 0.008, 0.013, "red", at(0.02), { turn, r: 0.003, gloss: 0.4 }).box(0.008, 0.02, 0.008, "red", at(0.01), { turn, r: 0, gloss: 0.4 });
    });
  });
  // the speakers' grilles at its sides, and what's to hold on by
  for (const s of [1, -1]) h.box(0.05, 0.02, 0.24, "dark", [0.43 * s, 0.592, -0.25], { r: 0.008, gloss: 0.3 }).rod([0.47 * s, 0.56, 0.22], [0.47 * s, 0.578, 0.02], 0.009, "trim", { gloss: 0.3 });
}
export type { Tint };

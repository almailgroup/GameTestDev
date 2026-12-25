/**
 * Xbox controller button icons (inline SVG), the way the game shows its controls on a controller:
 * the face buttons as dark rounds with their coloured letters, the bumpers and triggers by shape,
 * the sticks, the D-pad with the direction lit, and View and Menu by their symbols.
 */

const FACE: Record<string, string> = { A: "#5dc21e", B: "#e8343c", X: "#2c7ff0", Y: "#f6b51a" };

const svg = (w: number, body: string, label: string) =>
  `<svg class="pad-icon" viewBox="0 0 ${w} 24" width="${(w / 24) * 1.55}em" height="1.55em" role="img" aria-label="${label}">${body}</svg>`;

const text = (x: number, t: string, fill = "#fff", size = 10) =>
  `<text x="${x}" y="12.6" fill="${fill}" font-family="system-ui, sans-serif" font-size="${size}" font-weight="700" text-anchor="middle" dominant-baseline="middle">${t}</text>`;

function face(b: string): string {
  return svg(24, `<circle cx="12" cy="12" r="10.5" fill="#1d2227" stroke="#4b535c" stroke-width="1"/>${text(12, b, FACE[b], 12)}`, `${b} button`);
}

function bumper(b: string): string {
  const left = b[0] === "L";
  const path = left ? "M3 18 Q3 7 14 6 L30 6 Q33 6 33 9 L33 18 Z" : "M33 18 Q33 7 22 6 L6 6 Q3 6 3 9 L3 18 Z";
  return svg(36, `<path d="${path}" fill="#1d2227" stroke="#8a939c" stroke-width="1.2"/>${text(18, b, "#fff", 9)}`, `${left ? "left" : "right"} bumper`);
}

function trigger(b: string): string {
  return svg(26, `<path d="M5 21 L5 9 Q5 2 13 2 Q21 2 21 9 L21 21 Z" fill="#1d2227" stroke="#8a939c" stroke-width="1.2"/>${text(13, b, "#fff", 8.5)}`, `${b[0] === "L" ? "left" : "right"} trigger`);
}

function stick(b: string): string {
  return svg(24, `<circle cx="12" cy="12" r="10.5" fill="#1d2227" stroke="#8a939c" stroke-width="1.2"/><circle cx="12" cy="12" r="6.5" fill="none" stroke="#5d666f" stroke-width="1"/>${text(12, b, "#fff", 8.5)}`, `${b[0] === "L" ? "left" : "right"} stick`);
}

function dpad(lit: ("up" | "down" | "left" | "right")[], label: string): string {
  const arm = (d: string, path: string) => `<path d="${path}" fill="${lit.includes(d as never) ? "#fff" : "#1d2227"}" stroke="#8a939c" stroke-width="1"/>`;
  return svg(24, [
    arm("up", "M9 2 H15 V8.5 L12 11.5 L9 8.5 Z"),
    arm("down", "M9 22 H15 V15.5 L12 12.5 L9 15.5 Z"),
    arm("left", "M2 9 V15 H8.5 L11.5 12 L8.5 9 Z"),
    arm("right", "M22 9 V15 H15.5 L12.5 12 L15.5 9 Z"),
  ].join(""), label);
}

function view(): string {
  return svg(24, `<circle cx="12" cy="12" r="10.5" fill="#1d2227" stroke="#8a939c" stroke-width="1"/><rect x="6.5" y="7.5" width="7" height="5.5" rx="1" fill="none" stroke="#fff" stroke-width="1.3"/><rect x="10.5" y="11" width="7" height="5.5" rx="1" fill="#1d2227" stroke="#fff" stroke-width="1.3"/>`, "View button");
}

function menu(): string {
  return svg(24, `<circle cx="12" cy="12" r="10.5" fill="#1d2227" stroke="#8a939c" stroke-width="1"/><path d="M7 8.5 H17 M7 12 H17 M7 15.5 H17" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/>`, "Menu button");
}

/** a PlayStation controller's touch pad, pressed */
function touchpad(): string {
  return svg(38, `<path d="M4 5 H34 L31.5 18.5 Q31 20 29.5 20 H8.5 Q7 20 6.5 18.5 Z" fill="#1d2227" stroke="#8a939c" stroke-width="1.2" stroke-linejoin="round"/><circle cx="19" cy="12" r="2.6" fill="#fff"/>`, "touch pad");
}

/** The icon for a button by its name in controls.ts (A, LB, RT, LS, L3, ↑, ← →, View, Menu ...). */
export function padIcon(name: string): string {
  if (name in FACE) return face(name);
  if (name === "LB" || name === "RB") return bumper(name);
  if (name === "LT" || name === "RT") return trigger(name);
  if (name === "LS" || name === "RS") return stick(name);
  if (name === "L3" || name === "R3") return stickPress(name);
  if (name === "View") return view();
  if (name === "Menu") return menu();
  if (name === "Touchpad") return touchpad();
  const lit: ("up" | "down" | "left" | "right")[] = [];
  if (name.includes("↑")) lit.push("up");
  if (name.includes("↓")) lit.push("down");
  if (name.includes("←")) lit.push("left");
  if (name.includes("→")) lit.push("right");
  if (lit.length) return dpad(lit, `D-pad ${lit.join(" and ")}`);
  return `<kbd>${name}</kbd>`;
}

/** whose buttons are drawn: an Xbox controller's letters, LT and RT, or a PlayStation one's shapes, L2 and R2 */
export type PadKind = "xbox" | "playstation";

/** Which it is, from the id the browser gives a controller (a DualShock or DualSense often only as "Wireless Controller", or by Sony's number, 054c). */
export function padKind(id: string): PadKind {
  // (an Xbox controller is a "Wireless Controller" too: it's asked first)
  if (/xbox|xinput|045e/i.test(id)) return "xbox";
  return /dualshock|dualsense|playstation|wireless controller|054c/i.test(id) ? "playstation" : "xbox";
}

/** a PlayStation controller's face buttons, by the Xbox button in the same place: the shape's name, its colour and its lines */
const SHAPE: Record<string, [string, string, string]> = {
  A: ["Cross", "#8fb6ff", `<path d="M8 8 L16 16 M16 8 L8 16"/>`],
  B: ["Circle", "#ff8e8e", `<circle cx="12" cy="12" r="4.7"/>`],
  X: ["Square", "#f2a8dc", `<rect x="7.7" y="7.7" width="8.6" height="8.6" rx="0.6"/>`],
  Y: ["Triangle", "#7bdcc0", `<path d="M12 6.9 L17 15.6 H7 Z"/>`],
};

function shape(b: string): string {
  const [name, colour, lines] = SHAPE[b]!;
  return svg(24, `<circle cx="12" cy="12" r="10.5" fill="#1d2227" stroke="#4b535c" stroke-width="1"/><g fill="none" stroke="${colour}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${lines}</g>`, `${name} button`);
}

/** a stick pressed in: the stick, and beside it an arrow down onto a line */
function stickPress(b: string): string {
  return svg(35, `<circle cx="12" cy="12" r="10.5" fill="#eef1f4" stroke="#8a939c" stroke-width="1.2"/>${text(12, b, "#1d2227", 11)}<path d="M29 4.5 V14.5 M25.2 11 L29 14.8 L32.8 11 M24.8 19 H33.2" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`, `${b[0] === "L" ? "left" : "right"} stick pressed`);
}

/** the small button left of a PlayStation controller's touch pad (where View is) */
function create(): string {
  return svg(24, `<circle cx="12" cy="12" r="10.5" fill="#1d2227" stroke="#8a939c" stroke-width="1"/><rect x="9.6" y="9" width="4.8" height="8.6" rx="2.4" fill="none" stroke="#fff" stroke-width="1.3"/><path d="M8.2 7.2 L7 5.6 M12 6.4 V4.4 M15.8 7.2 L17 5.6" stroke="#fff" stroke-width="1.3" stroke-linecap="round"/>`, "Create button");
}

/**
 * The icon for a button of the controller in hand, by its Xbox name: `padIcon`'s own for an Xbox
 * one; for a PlayStation one what sits in its place (Cross for A, Circle for B, Square for X,
 * Triangle for Y, L1 and R1, L2 and R2, the sticks as L and R). "L3" and "R3": a stick pressed in.
 */
export function padIconFor(name: string, kind: PadKind): string {
  const ps = kind === "playstation";
  if (name === "L3" || name === "R3") return stickPress(ps ? name : `${name[0]}S`);
  if (!ps) return padIcon(name);
  if (name in SHAPE) return shape(name);
  if (name === "LB" || name === "RB") return bumper(`${name[0]}1`);
  if (name === "LT" || name === "RT") return trigger(`${name[0]}2`);
  if (name === "LS" || name === "RS") return stick(name[0]!);
  if (name === "View") return create();
  if (name === "Menu") return menu().replace("Menu button", "Options button");
  return padIcon(name);
}

let inHand = "", kind: PadKind = "xbox";
/** The controller in hand (its id, each frame): the prompts over the game draw its own buttons. */
export function holdPad(id: string): void { if (id && id !== inHand) { inHand = id; kind = padKind(id); } }
export const handKind = (): PadKind => kind;
/** A button of the controller in hand, drawn, by its Xbox name. */
export const handIcon = (name: string): string => padIconFor(name, kind);
const WORDS: Record<string, string> = { A: "Cross", B: "Circle", X: "Square", Y: "Triangle", LB: "L1", RB: "R1", LT: "L2", RT: "R2", LS: "L3", RS: "R3", View: "Create", Menu: "Options" };
/** The same in words, for a notice that can't have a picture in it. */
export const handWord = (name: string): string => (kind === "playstation" ? WORDS[name] ?? name : name);

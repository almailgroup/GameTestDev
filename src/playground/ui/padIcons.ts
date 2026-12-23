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

/** a stick pressed in (L3, R3): its cap lit, as the D-pad's lit arm */
function stickPress(b: string): string {
  return svg(24, `<circle cx="12" cy="12" r="10.5" fill="#1d2227" stroke="#8a939c" stroke-width="1.2"/><circle cx="12" cy="12" r="7" fill="#fff"/>${text(12, b, "#1d2227", 8.5)}`, `${b[0] === "L" ? "left" : "right"} stick pressed`);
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

/** The icon for a button by its name in PAD_HELP (A, LB, RT, LS, L3, ↑, ← →, View, Menu ...). */
export function padIcon(name: string): string {
  if (name in FACE) return face(name);
  if (name === "LB" || name === "RB") return bumper(name);
  if (name === "LT" || name === "RT") return trigger(name);
  if (name === "LS" || name === "RS") return stick(name);
  if (name === "L3" || name === "R3") return stickPress(name);
  if (name === "View") return view();
  if (name === "Menu") return menu();
  const lit: ("up" | "down" | "left" | "right")[] = [];
  if (name.includes("↑")) lit.push("up");
  if (name.includes("↓")) lit.push("down");
  if (name.includes("←")) lit.push("left");
  if (name.includes("→")) lit.push("right");
  if (lit.length) return dpad(lit, `D-pad ${lit.join(" and ")}`);
  return `<kbd>${name}</kbd>`;
}

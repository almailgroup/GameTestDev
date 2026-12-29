import * as THREE from "three";
import { Pic } from "../../kit/index";

/**
 * Other people's pictures: the place each is of, painted small, under the sky it was taken under and
 * at its hour. A few shapes for each kind of place; the same picture for the same place, hour and sky.
 */
export interface Of { place: string | null; hour: number; sky: string }
type G = CanvasRenderingContext2D;
const W = 268, H = 200, HORIZON = 142;
type Mood = "dawn" | "day" | "dusk" | "night";
const moodOf = (h: number): Mood => (h < 5 || h > 18.6 ? "night" : h < 7 ? "dawn" : h > 16.6 ? "dusk" : "day");
const SKY: Record<Mood | "dust" | "grey", readonly [string, string, string]> = {
  dawn: ["#6d8fc4", "#f0b7a0", "#ffe3b8"], day: ["#3f8ccc", "#8fc4e4", "#e4f0ee"], dusk: ["#3a3a78", "#d1657a", "#ffb765"], night: ["#070d1f", "#14264a", "#3a5680"], dust: ["#a97a45", "#c99a5e", "#dcb47e"], grey: ["#6f7c8c", "#98a4b0", "#c4cbd0"],
};
/** what's far and what's near, against each sky */
const DARK: Record<Mood, readonly [far: string, near: string, sea: string, sand: string]> = { dawn: ["#7a6f8c", "#4a4460", "#7d93b8", "#c9a27e"], day: ["#8d9fae", "#4e6272", "#3c86a8", "#dcbd8c"], dusk: ["#5c3f63", "#2b2140", "#a35a68", "#8a5550"], night: ["#1c2c4a", "#0b1426", "#16294a", "#2c3346"] };

const poly = (g: G, c: string, ...p: number[]): void => { g.fillStyle = c; g.beginPath(); g.moveTo(p[0]!, p[1]!); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!); g.fill(); };
const disc = (g: G, c: string, x: number, y: number, r: number): void => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
function dune(g: G, c: string, y: number, high: number, at: number): void { g.fillStyle = c; g.beginPath(); g.moveTo(0, H); g.lineTo(0, y); for (let x = 0; x < W + 6; x += 6) g.lineTo(x, y - high * (0.5 + 0.5 * Math.sin(x / 46 + at)) * (0.6 + 0.4 * Math.sin(x / 19 + at * 3))); g.lineTo(W, H); g.fill(); }
function palm(g: G, c: string, x: number, y: number, h: number): void {
  g.strokeStyle = c; g.lineWidth = h * 0.05; g.lineCap = "round";
  g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + h * 0.06, y - h * 0.5, x + h * 0.02, y - h); g.stroke();
  g.lineWidth = h * 0.045;
  for (let i = 0; i < 9; i++) { const a = -Math.PI + (i / 8) * Math.PI, l = h * 0.36; g.beginPath(); g.moveTo(x + h * 0.02, y - h); g.quadraticCurveTo(x + Math.cos(a) * l * 0.7, y - h + Math.sin(a) * l * 0.6 - h * 0.05, x + Math.cos(a) * l, y - h + Math.sin(a) * l * 0.3 + h * 0.1); g.stroke(); }
}
function windows(g: G, m: Mood, x: number, y: number, w: number, h: number, seed: number): void {
  g.fillStyle = m === "night" || m === "dusk" ? "#ffd98a" : "#ffffff";
  let s = seed;
  for (let j = 0; j < Math.floor(h / 9); j++) for (let i = 0; i < Math.floor(w / 8); i++) { s = (s * 16807 + 11) % 2147483647; g.globalAlpha = m === "night" ? (s % 5 < 2 ? 0.9 : 0.1) : 0.25; g.fillRect(x + 3 + i * 8, y + 5 + j * 9, 4, 5); }
  g.globalAlpha = 1;
}
/** a tower: a long cone to a point, with its globes */
function tower(g: G, body: string, ball: string, x: number, top: number, wide: number, balls: readonly (readonly [number, number])[]): void {
  poly(g, body, x - wide, HORIZON + 6, x - 1, top, x + 1, top, x + wide, HORIZON + 6);
  for (const [y, r] of balls) { disc(g, ball, x, y, r); g.globalAlpha = 0.35; disc(g, "#ffffff", x - r * 0.35, y - r * 0.35, r * 0.4); g.globalAlpha = 1; }
}

const SEASIDE = new Set(["towers", "fishmarket", "kout", "failaka-village", "reserve", "science", "sharq", "maritime"]);
function place(g: G, id: string, m: Mood): void {
  const [far, near, sea, sand] = DARK[m];
  if (SEASIDE.has(id)) { const f = g.createLinearGradient(0, HORIZON, 0, H); f.addColorStop(0, sea); f.addColorStop(1, near); g.fillStyle = f; g.fillRect(0, HORIZON, W, H - HORIZON); g.fillStyle = "#ffffff"; g.globalAlpha = 0.16; for (let i = 0; i < 9; i++) g.fillRect((i * 67) % W, HORIZON + 7 + i * 6, 30 + ((i * 23) % 40), 1.4); g.globalAlpha = 1; }
  switch (id) {
    case "towers": tower(g, m === "day" ? "#eef1f0" : near, m === "night" ? "#4fa6c9" : "#2f8aa3", 118, 22, 9, [[78, 19], [52, 10]]); tower(g, m === "day" ? "#e4e8e8" : near, m === "night" ? "#3f8fb4" : "#2f8aa3", 166, 48, 7, [[96, 15]]); tower(g, m === "day" ? "#d9dedd" : near, "#000000", 196, 62, 4, []); poly(g, near, 60, HORIZON + 8, 90, HORIZON + 2, 220, HORIZON + 2, 250, HORIZON + 8); break;
    case "souq": case "jacc": case "museum": {
      if (id === "souq") {
        g.fillStyle = sand; g.fillRect(0, 74, W, H);
        for (let i = 0; i < 4; i++) { g.fillStyle = near; g.beginPath(); g.moveTo(14 + i * 66, H); g.lineTo(14 + i * 66, 132); g.arc(38 + i * 66, 132, 24, Math.PI, 0); g.lineTo(62 + i * 66, H); g.fill(); disc(g, "#ffd27a", 38 + i * 66, 138, 5); poly(g, ["#b8463a", "#2f7a6a", "#c98a2c", "#4a5fa8"][i]!, 8 + i * 66, 104, 68 + i * 66, 104, 72 + i * 66, 118, 4 + i * 66, 118); }
      } else { g.fillStyle = near; g.fillRect(0, HORIZON + 4, W, H); for (const [x, r] of [[82, 46], [146, 60], [204, 38]] as const) { g.fillStyle = m === "day" ? "#c9d4d8" : far; g.beginPath(); g.ellipse(x, HORIZON + 6, r, r * 1.05, 0, Math.PI, 0); g.fill(); g.strokeStyle = m === "night" ? "#ffd98a" : "#ffffff"; g.globalAlpha = 0.5; g.lineWidth = 1; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(x, HORIZON + 6 - r * 1.05); g.quadraticCurveTo(x + (i * r) / 3, HORIZON - r * 0.5, x + (i * r) / 3.2, HORIZON + 6); g.stroke(); } g.globalAlpha = 1; } }
      break;
    }
    case "green": case "shaheed": case "fountain":
      for (const [x, w, h] of [[20, 26, 64], [54, 20, 88], [184, 24, 74], [216, 30, 52]] as const) { g.fillStyle = far; g.fillRect(x, HORIZON - h, w, h + 8); windows(g, m, x, HORIZON - h, w, h, x + 3); }
      g.fillStyle = m === "night" ? "#12301f" : m === "dusk" ? "#33402f" : "#5f9a4f"; g.fillRect(0, HORIZON, W, H);
      palm(g, near, 100, HORIZON + 22, 82); palm(g, near, 236, HORIZON + 30, 66);
      if (id === "fountain") { g.strokeStyle = "#e8f6ff"; g.lineWidth = 2; g.globalAlpha = 0.85; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(166, HORIZON + 26); g.quadraticCurveTo(166 + i * 8, HORIZON - 46, 166 + i * 15, HORIZON + 26); g.stroke(); } g.globalAlpha = 1; g.fillStyle = sea; g.beginPath(); g.ellipse(166, HORIZON + 28, 56, 9, 0, 0, 7); g.fill(); }
      break;
    case "fishmarket": case "kout": case "failaka-village": case "science": case "maritime":
      // a dhow, its sail up
      poly(g, near, 86, HORIZON + 6, 196, HORIZON + 2, 178, HORIZON + 22, 100, HORIZON + 22); g.fillStyle = near; g.fillRect(138, 62, 3, 84); poly(g, m === "night" ? "#5d6f8f" : "#f4e8d2", 128, 58, 184, 136, 120, 136);
      for (const [x, w, h] of [[6, 20, 24], [28, 14, 38], [226, 18, 30], [246, 22, 20]] as const) { g.fillStyle = far; g.fillRect(x, HORIZON - h, w, h); }
      break;
    case "reserve":
      g.fillStyle = far; g.fillRect(0, HORIZON - 5, W, 7);
      for (const [x, y, k] of [[70, 150, 1], [120, 158, 1.25], [176, 149, 0.9], [206, 162, 1.1]] as const) { g.strokeStyle = "#e98a96"; g.lineCap = "round"; g.lineWidth = 2 * k; g.beginPath(); g.moveTo(x, y + 26 * k); g.lineTo(x, y); g.moveTo(x + 5 * k, y + 26 * k); g.lineTo(x + 4 * k, y); g.stroke(); g.fillStyle = "#f3a3ac"; g.beginPath(); g.ellipse(x + 3 * k, y - 3 * k, 12 * k, 7 * k, -0.2, 0, 7); g.fill(); g.lineWidth = 3 * k; g.beginPath(); g.moveTo(x + 12 * k, y - 6 * k); g.bezierCurveTo(x + 24 * k, y - 14 * k, x + 8 * k, y - 24 * k, x + 18 * k, y - 32 * k); g.stroke(); disc(g, "#2a2030", x + 21 * k, y - 31 * k, 2.2 * k); }
      break;
    case "redfort":
      dune(g, sand, HORIZON + 14, 10, 1); g.fillStyle = m === "night" ? "#3a2830" : "#b2684a"; g.fillRect(48, 104, 176, 60); for (const x of [40, 210]) g.fillRect(x, 88, 24, 76); for (let i = 0; i < 9; i++) g.fillRect(70 + i * 16, 98, 9, 8); g.fillStyle = near; g.beginPath(); g.arc(136, 146, 11, Math.PI, 0); g.lineTo(147, 164); g.lineTo(125, 164); g.fill(); break;
    case "hamra": case "liberation":
      for (const [x, w, h] of [[8, 34, 58], [46, 26, 84], [78, 30, 66], [176, 28, 78], [208, 24, 54], [236, 30, 70]] as const) { g.fillStyle = far; g.fillRect(x, HORIZON + 20 - h, w, h + 50); windows(g, m, x, HORIZON + 20 - h, w, h, x + 1); }
      { const f = g.createLinearGradient(118, 0, 164, 0); f.addColorStop(0, m === "night" ? "#2a4a72" : "#7fb4cc"); f.addColorStop(1, near); g.fillStyle = f; g.beginPath(); g.moveTo(118, H); g.lineTo(122, 18); g.quadraticCurveTo(150, 30, 162, 14); g.lineTo(166, H); g.fill(); windows(g, m, 122, 34, 40, 150, 9); }
      break;
    default:
      dune(g, far, HORIZON + 2, 20, 0.6); dune(g, sand, HORIZON + 22, 24, 2.2);
      if (id.startsWith("camp")) { poly(g, near, 96, HORIZON + 34, 122, 112, 182, 112, 208, HORIZON + 34); poly(g, "#c9503a", 96, HORIZON + 34, 99, HORIZON + 27, 205, HORIZON + 27, 208, HORIZON + 34); disc(g, "#ffb347", 70, HORIZON + 36, 5); const f = g.createRadialGradient(70, HORIZON + 34, 0, 70, HORIZON + 34, 34); f.addColorStop(0, "#ffb34799"); f.addColorStop(1, "#ffb34700"); g.fillStyle = f; g.fillRect(30, HORIZON, 80, 70); }
  }
}

function paint(g: G, o: Of): void {
  const m = moodOf(o.hour), dust = o.sky === "toz" || o.sky === "haze", grey = !dust && (o.sky === "overcast" || o.sky === "winter" || o.sky === "storm" || o.sky === "mist") && m !== "night", c = SKY[dust && m !== "night" ? "dust" : grey ? "grey" : m];
  const f = g.createLinearGradient(0, 0, 0, HORIZON + 10);
  c.forEach((x, i) => f.addColorStop(i / 2, x)); g.fillStyle = f; g.fillRect(0, 0, W, H);
  if (m === "night" && !dust) for (let i = 0; i < 46; i++) { g.globalAlpha = 0.3 + ((i * 37) % 60) / 100; g.fillStyle = "#ffffff"; g.fillRect((i * 73.7) % W, (i * 41.3) % 110, 1.3, 1.3); }
  g.globalAlpha = 1;
  if (!grey) { const x = m === "dawn" ? 60 : 214, y = m === "day" ? 34 : m === "night" ? 38 : HORIZON - 20, r = m === "night" ? 10 : m === "day" ? 11 : 15, glow = g.createRadialGradient(x, y, 0, x, y, 70); const s = m === "night" ? "#e6eeff" : m === "day" ? "#fffbe6" : "#ffd98f"; glow.addColorStop(0, `${s}aa`); glow.addColorStop(1, `${s}00`); g.fillStyle = glow; g.fillRect(x - 70, y - 70, 140, 140); disc(g, s, x, y, r); }
  if (o.sky !== "clear" && !dust) { g.fillStyle = grey ? "#dfe4e8" : "#ffffff"; g.globalAlpha = 0.4; for (const [x, y, r] of [[40, 40, 17], [62, 34, 22], [88, 42, 16], [166, 60, 15], [186, 54, 20], [208, 62, 14]] as const) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } g.globalAlpha = 1; }
  place(g, o.place ?? "", m);
  if (dust) { g.fillStyle = m === "night" ? "#5a4326" : "#d9ab6c"; g.globalAlpha = o.sky === "toz" ? 0.45 : 0.25; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
}

/** The pictures there are, painted one at a time as they're wanted (`next`), so that no page waits for them all. */
export class Scenes {
  private readonly made = new Map<string, Pic>();
  private readonly todo: { pic: Pic; of: Of }[] = [];
  of(o: Of): Pic {
    const k = `${o.place}|${moodOf(o.hour)}|${o.sky}`;
    let p = this.made.get(k);
    if (!p) { p = new Pic(); p.ratio = W / H; this.made.set(k, p); this.todo.push({ pic: p, of: o }); }
    return p;
  }
  /** One more painted: false if there was none to do. */
  next(): boolean {
    const t = this.todo.shift();
    if (!t) return false;
    const c = document.createElement("canvas");
    c.width = W * 2; c.height = H * 2;
    const g = c.getContext("2d")!;
    g.scale(2, 2);
    paint(g, t.of);
    show(t.pic, c);
    return true;
  }
}
function show(p: Pic, from: HTMLCanvasElement | HTMLImageElement): void {
  const t = new THREE.Texture(from);
  t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
  p.texture = t; p.ratio = from.width / from.height; p.ready = true;
}
const kept = new Map<string, Pic>();
/** a small copy of one's own, from what was kept of it */
export function fromThumb(url: string): Pic {
  let p = kept.get(url);
  if (!p) {
    kept.set(url, (p = new Pic()));
    p.ratio = 0.75;
    if (typeof Image !== "undefined") { const m = new Image(), to = p; m.onload = () => { show(to, m); }; m.onerror = () => { const c = document.createElement("canvas"); c.width = c.height = 2; show(to, c); }; m.src = url; }
    if (kept.size > 8) { const [k, old] = kept.entries().next().value!; old.dispose(); kept.delete(k); }
  }
  return p;
}

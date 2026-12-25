import * as THREE from "three";
import { Pic, type Brush } from "../screen/brush";
import { both, type Words } from "../kit/words";

/**
 * The pictures behind the home and lock screens, all of Kuwait and all painted here: the Towers on the
 * Gulf, the dunes, and sadu, the Bedouin weaving. Each is painted for the hour (day, dusk, night) in
 * two layers, what's far and what's near, which slide a little against each other as the pages turn.
 */
export const WALLPAPERS: readonly Words[] = [both("The Towers", "الأبراج"), both("Dunes", "الكثبان"), both("Sadu", "السدو")];
export type Mood = "day" | "dusk" | "night";
export const moodAt = (hour: number): Mood => (hour >= 7 && hour < 16.3 ? "day" : (hour >= 16.3 && hour < 18.8) || (hour >= 5 && hour < 7) ? "dusk" : "night");

type G = CanvasRenderingContext2D;
const W = 300, H = 640;
/** a run of fixed random numbers */
function dice(seed: number): () => number { let s = seed; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function fall(g: G, stops: readonly (readonly [number, string])[], y0 = 0, y1 = H): void {
  const f = g.createLinearGradient(0, y0, 0, y1);
  for (const [at, c] of stops) f.addColorStop(at, c);
  g.fillStyle = f; g.fillRect(-40, y0, W + 80, y1 - y0);
}
function glow(g: G, x: number, y: number, r: number, c: string, a: number): void {
  const f = g.createRadialGradient(x, y, 0, x, y, r);
  for (let i = 0; i <= 8; i++) { const t = i / 8, k = Math.round(255 * a * (1 - t) ** 2.4).toString(16).padStart(2, "0"); f.addColorStop(t, c + k); }
  g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2);
}
function stars(g: G, n: number, down: number): void {
  const d = dice(965);
  for (let i = 0; i < n; i++) { const y = d() * down, r = 0.25 + d() ** 4 * 0.85; g.globalAlpha = (0.35 + d() * 0.65) * (1 - y / down * 0.8); g.fillStyle = d() > 0.8 ? "#ffe9c8" : "#eaf1ff"; g.beginPath(); g.arc(-20 + d() * (W + 40), y, r, 0, 7); g.fill(); }
  g.globalAlpha = 1;
}

const SKY: Record<Mood, readonly (readonly [number, string])[]> = {
  day: [[0, "#2f78b7"], [0.35, "#69a9d6"], [0.62, "#b9d8e6"], [0.76, "#f0e7d4"]],
  dusk: [[0, "#1d2a55"], [0.28, "#5a4a83"], [0.5, "#c2657b"], [0.66, "#f39a63"], [0.76, "#ffd79a"]],
  night: [[0, "#050915"], [0.4, "#0b1730"], [0.66, "#1a3354"], [0.76, "#39597a"]],
};

/** one of the Towers' globes, of hundreds of enamelled discs */
function globe(g: G, x: number, y: number, r: number, m: Mood): void {
  const f = g.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.08, x, y, r);
  const c = { day: ["#a9e3ea", "#3f98b0", "#17506b"], dusk: ["#ffd9ae", "#4f7f97", "#1b2f4d"], night: ["#7fb7d6", "#1d4f73", "#071a30"] }[m];
  f.addColorStop(0, c[0]!); f.addColorStop(0.45, c[1]!); f.addColorStop(1, c[2]!);
  g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  g.save(); g.clip();
  const d = dice(Math.round(r * 91));
  for (let i = -9; i <= 9; i++) {
    const lat = (i / 9.5) * 1.5, yy = y + Math.sin(lat) * r, rr = Math.cos(lat) * r, n = Math.max(4, Math.round(rr / r * 22));
    for (let k = 0; k < n; k++) {
      const a = -1.5 + (3 * (k + (i & 1 ? 0.5 : 0))) / n, s = r * 0.062 * (0.55 + 0.45 * Math.cos(a));
      g.globalAlpha = 0.16 + d() * 0.3; g.fillStyle = d() > 0.45 ? (m === "night" ? "#8fd0ee" : "#d6f3f2") : "#0d3a52";
      g.beginPath(); g.ellipse(x + Math.sin(a) * rr, yy, s * Math.cos(a) + 0.15, s, 0, 0, 7); g.fill();
    }
  }
  g.globalAlpha = 1; g.restore();
  // the band of windows round its middle
  if (r > 12) { g.fillStyle = m === "day" ? "#123646" : "#ffdf9c"; g.globalAlpha = m === "day" ? 0.65 : 0.9; g.beginPath(); g.ellipse(x, y + r * 0.1, r * 0.995, r * 0.09, 0, 0.12, Math.PI - 0.12); g.ellipse(x, y + r * 0.02, r * 0.99, r * 0.09, 0, Math.PI - 0.12, 0.12, true); g.fill(); g.globalAlpha = 1; }
}
/** a tower: a long cone drawn to a point */
function spire(g: G, x: number, foot: number, top: number, wide: number, m: Mood): void {
  const c = { day: ["#f7f3ea", "#d9d3c6", "#8e9298"], dusk: ["#ffd9b0", "#c79a90", "#453f63"], night: ["#6f8099", "#43546f", "#101b30"] }[m];
  const f = g.createLinearGradient(x - wide, 0, x + wide, 0);
  f.addColorStop(0, c[0]!); f.addColorStop(0.45, c[1]!); f.addColorStop(1, c[2]!);
  g.fillStyle = f; g.beginPath(); g.moveTo(x - wide, foot);
  g.quadraticCurveTo(x - wide * 0.42, foot + (top - foot) * 0.45, x - 0.35, top); g.lineTo(x + 0.35, top);
  g.quadraticCurveTo(x + wide * 0.42, foot + (top - foot) * 0.45, x + wide, foot); g.fill();
}
function palm(g: G, x: number, y: number, h: number, c: string, d: () => number): void {
  g.strokeStyle = g.fillStyle = c; g.lineCap = "round"; g.lineWidth = h * 0.045;
  const lean = (d() - 0.5) * h * 0.12, tx = x + lean, ty = y - h;
  g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x, y - h * 0.6, tx, ty); g.stroke();
  for (let i = 0; i < 11; i++) {
    const a = -Math.PI * 0.5 + (i - 5) * 0.42 + (d() - 0.5) * 0.12, l = h * (0.34 + d() * 0.08), ex = tx + Math.cos(a) * l, ey = ty + Math.sin(a) * l * 0.62 + l * 0.42 * Math.abs(Math.cos(a));
    g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(tx + Math.cos(a) * l * 0.55, ty + Math.sin(a) * l * 0.75 - h * 0.03, ex, ey); g.quadraticCurveTo(tx + Math.cos(a) * l * 0.5, ty + Math.sin(a) * l * 0.55 + h * 0.035, tx, ty + h * 0.012); g.fill();
  }
}

function towersFar(g: G, m: Mood): void {
  fall(g, SKY[m]);
  const sea = H * 0.755;
  if (m === "night") { stars(g, 210, H * 0.62); glow(g, 266, 208, 90, "#cfe0ff", 0.28); g.fillStyle = "#f3efe2"; g.beginPath(); g.arc(266, 208, 11, 0, 7); g.fill(); g.fillStyle = "#091328"; g.globalAlpha = 0.93; g.beginPath(); g.arc(261.500, 205, 10.200, 0, 7); g.fill(); g.globalAlpha = 1; }
  else if (m === "dusk") { glow(g, 70, sea - 10, 240, "#ffdf9f", 0.75); g.fillStyle = "#fff0cf"; g.beginPath(); g.arc(70, sea - 20, 15, 0, 7); g.fill(); }
  else glow(g, 240, 60, 260, "#ffffff", 0.45);
  // the city along the bay, far off
  const d = dice(71), c = { day: "#9db9c6", dusk: "#a5647b", night: "#13243d" }[m];
  for (let x = -20; x < W + 20;) {
    const w = 4 + d() * 9, edge = Math.abs(x - 190) / 190, h = (6 + d() * 34 * (1 - edge * 0.55)) * (d() > 0.9 ? 1.5 : 1);
    g.fillStyle = c; g.globalAlpha = 0.85; g.fillRect(x, sea - h, w, h + 2); g.globalAlpha = 1;
    if (m !== "day") for (let k = 0; k < h * w * 0.05; k++) { g.fillStyle = d() > 0.3 ? "#ffd995" : "#cfe6ff"; g.globalAlpha = 0.25 + d() * 0.6; g.fillRect(x + 0.6 + d() * (w - 1.6), sea - 2 - d() * (h - 4), 0.7, 0.8); }
    g.globalAlpha = 1; x += w + d() * 3;
  }
  // the Gulf
  fall(g, ({ day: [[0, "#9fcbd6"], [0.25, "#3f93ad"], [1, "#0e4a66"]], dusk: [[0, "#ffc68b"], [0.2, "#b8657a"], [1, "#1b1f45"]], night: [[0, "#2b4767"], [0.2, "#12263f"], [1, "#040a16"]] } as const)[m], sea, H);
  const s = dice(5);
  for (let i = 0; i < 420; i++) { const t = s() ** 1.6, y = sea + 1 + t * (H - sea), w = (2 + s() * 16) * (0.3 + t); g.globalAlpha = 0.04 + s() * 0.16; g.fillStyle = s() > 0.5 ? (m === "dusk" ? "#ffe0b0" : "#dff3f6") : "#04101c"; g.fillRect(-20 + s() * (W + 40), y, w, 0.35 + t * 0.7); }
  g.globalAlpha = 1;
}
function towersNear(g: G, m: Mood): void {
  const foot = H * 0.815;
  const shine = (x: number, w: number, a: number) => { if (m === "day") return; const f = g.createLinearGradient(0, foot, 0, H); f.addColorStop(0, m === "night" ? "#ffd58a" : "#ffe2b8"); f.addColorStop(1, "#ffd58a00"); g.globalAlpha = a; g.fillStyle = f; for (let i = 0; i < 26; i++) { const y = foot + 8 + i * 4; g.fillRect(x - w * (0.4 + 0.6 * Math.abs(Math.sin(i * 2.7))) / 2 + Math.sin(i * 1.9) * 2, y, w * (0.4 + 0.6 * Math.abs(Math.sin(i * 2.7))), 1.5); } g.globalAlpha = 1; };
  shine(178, 34, 0.35); shine(112, 20, 0.25);
  if (m === "night") { glow(g, 178, 396, 70, "#6fb8e6", 0.3); glow(g, 112, 440, 46, "#6fb8e6", 0.24); }
  spire(g, 60, foot, 352, 5.500, m);
  spire(g, 112, foot, 330, 8, m); globe(g, 112, 440, 17.500, m);
  spire(g, 178, foot, 270, 10.500, m); globe(g, 178, 398, 28, m); globe(g, 178, 336, 13, m);
  // the point they stand on
  const c = { day: ["#5f7a52", "#2f4a38"], dusk: ["#3a2c44", "#161228"], night: ["#0c1626", "#03070f"] }[m], f = g.createLinearGradient(0, foot - 14, 0, foot + 26);
  f.addColorStop(0, c[0]!); f.addColorStop(1, c[1]!); g.fillStyle = f;
  g.beginPath(); g.moveTo(-40, foot + 2); g.bezierCurveTo(40, foot - 9, 210, foot - 9, 262, foot + 4); g.bezierCurveTo(286, foot + 12, 240, foot + 20, 150, foot + 21); g.bezierCurveTo(60, foot + 24, 0, foot + 28, -40, foot + 28); g.fill();
  const d = dice(33), dark = m === "day" ? "#2c4a35" : m === "dusk" ? "#191329" : "#050b16";
  for (let i = 0; i < 13; i++) { const x = -14 + i * 21 + d() * 12; if (Math.abs(x - 178) < 11 || Math.abs(x - 112) < 9) continue; palm(g, x, foot + 1 + d() * 5, 22 + d() * 17, dark, d); }
  if (m !== "day") for (let i = 0; i < 17; i++) { const x = -8 + i * 16.500; g.fillStyle = "#ffe2a4"; g.beginPath(); g.arc(x, foot + 11 + Math.sin(i) * 1.500, 0.8, 0, 7); g.fill(); glow(g, x, foot + 11, 9, "#ffcf7d", 0.5); }
}

function ridge(g: G, y: number, a: number, seed: number, lit: string, dark: string): void {
  const d = dice(seed), p = d() * 6, q = d() * 6, at = (x: number) => y - a * (0.62 * Math.sin(x / 74 + p) + 0.38 * Math.sin(x / 33 + q));
  const f = g.createLinearGradient(0, y - a, 0, y + a * 2.6); f.addColorStop(0, lit); f.addColorStop(1, dark);
  g.fillStyle = f; g.beginPath(); g.moveTo(-40, H + 10); for (let x = -40; x <= W + 40; x += 2) g.lineTo(x, at(x)); g.lineTo(W + 40, H + 10); g.fill();
  // the side of it in the shade, down from each crest
  g.save(); g.clip(); g.fillStyle = dark;
  for (let x = -40; x < W + 60; x += 1) { const s = at(x) - at(x + 5); if (s < 0) { g.globalAlpha = Math.min(0.5, -s * 0.16); g.fillRect(x, at(x), 1.4, a * (1.2 - s * 0.2)); } }
  g.globalAlpha = 0.1;
  g.strokeStyle = dark; g.lineWidth = 0.5;
  for (let k = 4; k < a * 4; k += 3.6) { g.beginPath(); for (let x = -40; x <= W + 40; x += 6) g.lineTo(x, at(x) + k + Math.sin(x / 11 + k) * 1.1); g.stroke(); }
  g.restore(); g.globalAlpha = 1;
}
const SAND: Record<Mood, readonly (readonly [string, string])[]> = {
  day: [["#ecd2a4", "#cda26c"], ["#e3bb82", "#b98148"], ["#d79f5f", "#96592c"]], dusk: [["#e79a78", "#8d4f6c"], ["#d97a55", "#6d3453"], ["#b4543f", "#381a35"]], night: [["#26385a", "#152340"], ["#1c2b48", "#0c1629"], ["#121d33", "#04080f"]],
};
function dunesFar(g: G, m: Mood): void {
  fall(g, SKY[m]);
  if (m === "night") { stars(g, 330, H * 0.7); g.save(); g.translate(150, 190); g.rotate(-0.6); for (let i = 0; i < 9; i++) glow(g, -200 + i * 50, Math.sin(i * 2) * 8, 75, "#9db4e8", 0.09); g.restore(); }
  else if (m === "dusk") { glow(g, 205, H * 0.6, 230, "#ffe0a6", 0.7); g.fillStyle = "#fff1d2"; g.beginPath(); g.arc(205, H * 0.605, 20, 0, 7); g.fill(); } else glow(g, 70, 70, 230, "#ffffff", 0.5);
  const s = SAND[m];
  ridge(g, H * 0.68, 12, 3, s[0]![0], s[0]![1]);
  ridge(g, H * 0.74, 20, 11, s[1]![0], s[1]![1]);
}
function dunesNear(g: G, m: Mood): void {
  const s = SAND[m];
  ridge(g, H * 0.86, 30, 29, s[2]![0], s[2]![1]);
  // two camels on their way along the crest
  g.fillStyle = m === "day" ? "#5b3a22" : m === "dusk" ? "#2a1430" : "#02050b";
  for (const [x, y, k] of [[92, H * 0.808, 0.9], [122, H * 0.803, 1]] as const) {
    g.save(); g.translate(x, y); g.scale(k, k);
    g.beginPath(); g.moveTo(-9, 0); g.quadraticCurveTo(-8, -5, -4, -5); g.quadraticCurveTo(-1, -12, 3, -5); g.quadraticCurveTo(7, -4, 8, -3); g.quadraticCurveTo(12, -2, 12.500, -9); g.lineTo(16.500, -9.500); g.lineTo(16.500, -7.500); g.lineTo(14, -7); g.quadraticCurveTo(14, 1, 7, 1.500); g.lineTo(-7, 2); g.fill();
    g.lineWidth = 1; g.strokeStyle = g.fillStyle; for (const l of [-7, -4.500, 4, 6.500]) { g.beginPath(); g.moveTo(l, 0); g.lineTo(l + 0.7, 11); g.stroke(); }
    g.restore();
  }
}

function sadu(g: G, m: Mood): void {
  const c = { day: ["#7c1f2b", "#f1e4cc", "#1c1a1d", "#c98a34"], dusk: ["#5e1826", "#e6cba8", "#141217", "#b8752c"], night: ["#2c0d16", "#9d8b76", "#08080a", "#6b4419"] }[m] as [string, string, string, string];
  g.fillStyle = c[0]; g.fillRect(-40, 0, W + 80, H);
  const s = 5; let y = 26;
  const line = (h: number, k: string) => { g.fillStyle = k; g.fillRect(-40, y, W + 80, h); y += h; };
  const teeth = (n: number, a: string, b: string) => { g.fillStyle = a; g.fillRect(-40, y, W + 80, n * s); g.fillStyle = b; for (let x = -40; x < W + 80; x += n * 2 * s) for (let i = 0; i < n; i++) g.fillRect(x + i * s, y + i * s, (n * 2 - i * 2) * s - s, s); y += n * s; };
  const eyes = (n: number, a: string, b: string, o: string) => { const h = n * 2 - 1; g.fillStyle = a; g.fillRect(-40, y, W + 80, h * s); for (let x = -40; x < W + 80; x += (h + 1) * s) for (let i = 0; i < h; i++) { const w = h - Math.abs(n - 1 - i) * 2; g.fillStyle = b; g.fillRect(x + ((h - w) / 2) * s, y + i * s, w * s, s); if (w > 4) { g.fillStyle = o; g.fillRect(x + ((h - w + 4) / 2) * s, y + i * s, (w - 4) * s, s); } } y += h * s; };
  while (y < H) { line(3, c[1]); line(9, c[2]); line(3, c[1]); teeth(4, c[0], c[1]); line(4, c[3]); eyes(7, c[2], c[1], c[0]); line(4, c[3]); g.save(); teeth(4, c[1], c[0]); g.restore(); line(3, c[1]); line(9, c[2]); line(3, c[1]); y += 52; }
  // the weave itself
  g.globalAlpha = 0.17; g.fillStyle = "#000";
  for (let x = -40; x < W + 40; x += 1.25) g.fillRect(x, 0, 0.42, H);
  g.globalAlpha = 0.1; g.fillStyle = "#fff";
  for (let q = 0; q < H; q += 1.25) g.fillRect(-40, q, W + 80, 0.4);
  g.globalAlpha = 1;
  const f = g.createRadialGradient(110, 180, 40, 150, 320, 430); f.addColorStop(0, "#ffffff22"); f.addColorStop(0.35, "#00000000"); f.addColorStop(1, "#000000a0"); g.fillStyle = f; g.fillRect(-40, 0, W + 80, H);
}

const PAINT: readonly [far: (g: G, m: Mood) => void, near: ((g: G, m: Mood) => void) | null][] = [[towersFar, towersNear], [dunesFar, dunesNear], [sadu, null]];

/** one of them small, by day, for choosing between them */
export function smallWallpaper(i: number): Pic {
  const p = new Pic(), c = document.createElement("canvas"), k = 0.62;
  c.width = Math.round(W * k); c.height = Math.round(H * k);
  const g = c.getContext("2d")!;
  g.setTransform(k, 0, 0, k, 0, 0);
  PAINT[i]![0](g, "dusk"); PAINT[i]![1]?.(g, "dusk");
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  p.texture = t; p.ratio = W / H; p.ready = true;
  return p;
}

export class Wallpaper {
  readonly far = new Pic();
  readonly near = new Pic();
  private have = "";
  private todo: string | null = null;
  private step = 0;
  /** `size`: its pixels high */
  constructor(private readonly size: number) {}

  /** The picture there should be; true if it isn't the one there is. */
  want(i: number, m: Mood): boolean {
    const k = `${i}|${m}`;
    if (k === this.have) { this.todo = null; return false; }
    if (this.todo !== k) { this.todo = k; this.step = 0; }
    return true;
  }
  /** Paint a layer of it (one a call: they're a few milliseconds each); true once it's all there. */
  paint(): boolean {
    if (!this.todo || typeof document === "undefined") return true;
    const [i, m] = this.todo.split("|") as [string, Mood], p = PAINT[+i]!;
    if (this.step === 0) { this.make(this.far, g => p[0](g, m), false); this.step = 1; return false; }
    if (p[1]) this.make(this.near, g => p[1]!(g, m), true); else this.near.ready = false;
    this.have = this.todo; this.todo = null;
    return true;
  }
  private make(to: Pic, paint: (g: G) => void, clear: boolean): void {
    const c = document.createElement("canvas"), k = this.size / H;
    // (wider than the screen by what it slides)
    c.width = Math.round((W + 24) * k); c.height = this.size;
    const g = c.getContext("2d", { alpha: clear })!;
    g.setTransform(k, 0, 0, k, 12 * k, 0);
    paint(g);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.premultiplyAlpha = clear; to.premultiplied = clear;
    to.texture?.dispose();
    to.texture = t; to.ratio = c.width / c.height; to.ready = true;
    // (the canvas isn't kept once it's on the graphics card)
    t.onUpdate = () => { c.width = c.height = 1; t.onUpdate = null; };
  }
  /** `slide`: −1 … 1, how far along the pages; `near` closer by `k` */
  draw(b: Brush, slide: number, k = 1): void {
    if (!this.far.ready) { b.box(0, 0, W, H, 0, 0x0b1626ff); return; }
    b.picture(this.far, -12 - slide * 4, 0, W + 24, H, 0, 1, 1 + (k - 1) * 0.4);
    if (this.near.ready) b.picture(this.near, -12 - slide * 11, 0, W + 24, H, 0, 1, k);
  }
  /** the graphics card lost it: it's painted again */
  lost(): void { this.have = ""; }
  dispose(): void { this.far.dispose(); this.near.dispose(); this.have = ""; }
}

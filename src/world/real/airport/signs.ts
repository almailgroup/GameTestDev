/**
 * The terminal's signs: Arabic and English, drawn once into one picture and hung as one mesh a hall. Wayfinding
 * is white on deep teal with an amber sign to know it by; the shops' names are letters on their fronts.
 */
import * as THREE from "three";
import type { Hall, Sign } from "./draft";
import { SITE } from "./sites";
/** each terminal's signs have a colour of their own to know them by, and a ground */
const LOOK = { t2: { mark: "#f2b83c", ground: "#10292f" }, t4: { mark: "#5db4f5", ground: "#14171a" } } as const;

const AR = '"Noto Kufi Arabic", "Noto Sans Arabic", "Geeza Pro", "Segoe UI", Tahoma, Arial, sans-serif', EN = '"Helvetica Neue", "Segoe UI", Arial, sans-serif';
type G = CanvasRenderingContext2D;
export interface SignMesh { pos: number[]; uv: number[]; idx: number[] }
export const fontAr = (px: number, w = 700): string => `${w} ${px}px ${AR}`, fontEn = (px: number, w = 600): string => `${w} ${px}px ${EN}`;

/** written as big as it fits in `w` by `h`, from its left, right or middle */
export function write(g: G, text: string, x: number, y: number, w: number, h: number, ar: boolean, align: CanvasTextAlign, weight?: number): number {
  let px = h; g.font = ar ? fontAr(px, weight) : fontEn(px, weight);
  const m = g.measureText(text).width; if (m > w) { px *= w / m; g.font = ar ? fontAr(px, weight) : fontEn(px, weight); }
  g.textAlign = align; g.textBaseline = "middle"; g.direction = ar ? "rtl" : "ltr"; g.fillText(text, x, y + px * (ar ? 0.02 : 0.04)); g.direction = "ltr";
  return Math.min(m, w);
}
/** a plane seen from the side, going up (`t` −1), level or coming down */
export function planeIcon(g: G, x: number, y: number, s: number, t: number): void {
  g.save(); g.translate(x, y); g.rotate(t * 0.5); g.scale(s, s); g.beginPath();
  g.moveTo(-0.46, -0.05); g.lineTo(-0.36, -0.05); g.lineTo(-0.25, 0.04); g.lineTo(0.02, 0.0); g.lineTo(-0.16, -0.3); g.lineTo(-0.06, -0.3); g.lineTo(0.2, -0.03); g.lineTo(0.38, -0.05); g.quadraticCurveTo(0.5, -0.02, 0.4, 0.05); g.lineTo(-0.34, 0.16); g.closePath(); g.fill(); g.restore();
}
function icon(g: G, name: string, x: number, y: number, s: number): void {
  g.fillStyle = LOOK[SITE.id].mark; g.beginPath(); g.roundRect(x, y, s, s, s * 0.14); g.fill(); g.fillStyle = LOOK[SITE.id].ground; g.strokeStyle = LOOK[SITE.id].ground;
  const cx = x + s / 2, cy = y + s / 2, L = (w: number, ...p: number[]): void => { g.lineWidth = w * s; g.lineCap = "round"; g.lineJoin = "round"; g.beginPath(); for (let k = 0; k < p.length; k += 2) if (k) g.lineTo(cx + p[k]! * s, cy + p[k + 1]! * s); else g.moveTo(cx + p[k]! * s, cy + p[k + 1]! * s); g.stroke(); }, dot = (a: number, b: number, r: number): void => { g.beginPath(); g.arc(cx + a * s, cy + b * s, r * s, 0, 7); g.fill(); }, box = (a: number, b: number, w: number, h: number, r = 0.03): void => { g.beginPath(); g.roundRect(cx + a * s, cy + b * s, w * s, h * s, r * s); g.fill(); };
  switch (name) {
    case "dep": planeIcon(g, cx, cy - s * 0.04, s * 0.72, -1); L(0.05, -0.3, 0.32, 0.3, 0.32); break;
    case "arr": planeIcon(g, cx, cy - s * 0.02, s * 0.72, 1); L(0.05, -0.3, 0.32, 0.3, 0.32); break;
    case "gate": planeIcon(g, cx, cy, s * 0.8, 0); break;
    case "park": write(g, "P", cx, cy, s, s * 0.78, false, "center", 800); break;
    case "info": dot(0, -0.24, 0.08); L(0.13, 0, -0.04, 0, 0.27); break;
    case "bag": box(-0.24, -0.14, 0.48, 0.42, 0.06); L(0.05, -0.1, -0.14, -0.1, -0.27, 0.1, -0.27, 0.1, -0.14); break;
    case "taxi": box(-0.33, -0.02, 0.66, 0.2, 0.06); L(0.07, -0.2, -0.04, -0.12, -0.18, 0.12, -0.18, 0.2, -0.04); dot(-0.18, 0.2, 0.08); dot(0.18, 0.2, 0.08); box(-0.08, -0.31, 0.16, 0.08); break;
    case "exit": L(0.07, -0.28, 0, 0.26, 0); L(0.07, 0.08, -0.2, 0.28, 0, 0.08, 0.2); break;
    case "up": L(0.07, 0, 0.28, 0, -0.26); L(0.07, -0.2, -0.08, 0, -0.28, 0.2, -0.08); break;
    case "pass": box(-0.22, -0.31, 0.44, 0.62, 0.05); g.strokeStyle = LOOK[SITE.id].mark; g.lineWidth = s * 0.035; g.beginPath(); g.arc(cx, cy - s * 0.04, s * 0.12, 0, 7); g.moveTo(cx - s * 0.12, cy - s * 0.04); g.lineTo(cx + s * 0.12, cy - s * 0.04); g.moveTo(cx - s * 0.12, cy + s * 0.2); g.lineTo(cx + s * 0.12, cy + s * 0.2); g.stroke(); break;
    case "customs": box(-0.28, -0.1, 0.56, 0.36, 0.05); L(0.05, -0.1, -0.1, -0.1, -0.24, 0.1, -0.24, 0.1, -0.1); g.fillStyle = LOOK[SITE.id].mark; box(-0.28, 0.02, 0.56, 0.05, 0); break;
    case "sec": L(0.06, -0.24, 0.3, -0.24, -0.28, 0.24, -0.28, 0.24, 0.3); dot(0, -0.1, 0.075); L(0.13, 0, 0.06, 0, 0.26); break;
    case "card": box(-0.31, -0.17, 0.62, 0.34, 0.05); g.fillStyle = LOOK[SITE.id].mark; box(0.1, -0.17, 0.03, 0.34, 0); break;
    case "kiosk": box(-0.17, -0.31, 0.34, 0.36, 0.04); L(0.08, 0, 0.05, 0, 0.28); L(0.06, -0.14, 0.3, 0.14, 0.3); break;
    case "food": L(0.05, -0.16, -0.28, -0.16, 0.3); L(0.05, -0.24, -0.28, -0.24, -0.1, -0.08, -0.1, -0.08, -0.28); L(0.06, 0.16, 0.3, 0.16, -0.28); dot(0.14, -0.16, 0.1); break;
    case "shop": box(-0.25, -0.12, 0.5, 0.42, 0.04); g.lineWidth = s * 0.05; g.beginPath(); g.arc(cx, cy - s * 0.12, s * 0.13, Math.PI, 0); g.stroke(); break;
  }
}

/** an advertisement: a picture of what it's for, drawn in a few strokes, its name under it */
function poster(g: G, s: Sign, x: number, y: number, w: number, h: number): void {
  const c = s.col ?? "#123", X = (t: number): number => x + w * t, Y = (t: number): number => y + h * t, gold = "#e8c26a", pale = "#f6ecd6";
  const sky = g.createLinearGradient(0, y, 0, y + h); sky.addColorStop(0, c); sky.addColorStop(0.62, "#00000000"); g.fillStyle = "#1a1410"; g.fillRect(x, y, w, h); g.fillStyle = c; g.globalAlpha = 0.72; g.fillRect(x, y, w, h); g.globalAlpha = 1; g.fillStyle = sky; g.fillRect(x, y, w, h);
  const glow = (a: number, b: number, r: number, q: string): void => { const o = g.createRadialGradient(X(a), Y(b), 0, X(a), Y(b), r * w); o.addColorStop(0, q); o.addColorStop(1, "#00000000"); g.fillStyle = o; g.fillRect(x, y, w, h); }, disc = (a: number, b: number, r: number, q: string): void => { g.fillStyle = q; g.beginPath(); g.arc(X(a), Y(b), r * w, 0, 7); g.fill(); }, poly = (q: string, ...p: number[]): void => { g.fillStyle = q; g.beginPath(); for (let k = 0; k < p.length; k += 2) if (k) g.lineTo(X(p[k]!), Y(p[k + 1]!)); else g.moveTo(X(p[0]!), Y(p[1]!)); g.closePath(); g.fill(); }, line = (q: string, t: number, ...p: number[]): void => { g.strokeStyle = q; g.lineWidth = t * w; g.lineCap = "round"; g.beginPath(); for (let k = 0; k < p.length; k += 2) if (k) g.lineTo(X(p[k]!), Y(p[k + 1]!)); else g.moveTo(X(p[0]!), Y(p[1]!)); g.stroke(); };
  /** the sea: bands, lighter as they go down */
  const sea = (from: number, a: string, b: string): void => { for (let k = 0; k < 7; k++) { const t = from + (0.76 - from) * k / 7; g.fillStyle = k % 2 ? a : b; g.beginPath(); g.moveTo(X(0), Y(0.78)); for (let q = 0; q <= 12; q++) g.lineTo(X(q / 12), Y(t + 0.006 * Math.sin(q * 1.9 + k * 2))); g.lineTo(X(1), Y(0.78)); g.fill(); } };
  g.save(); g.beginPath(); g.rect(x, y, w, h * 0.76); g.clip();
  switch (s.icon) {
    case "watch": { glow(0.5, 0.36, 0.7, "#5f8fb0aa"); line("#8a6a3a", 0.2, 0.5, -0.05, 0.5, 0.8); line("#6b4f28", 0.02, 0.44, -0.05, 0.44, 0.8); disc(0.5, 0.37, 0.33, gold); disc(0.5, 0.37, 0.285, "#0c1b28"); for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; line(pale, k % 3 ? 0.012 : 0.026, 0.5 + Math.sin(a) * 0.24, 0.37 - Math.cos(a) * 0.24 * w / h, 0.5 + Math.sin(a) * 0.265, 0.37 - Math.cos(a) * 0.265 * w / h); } line(pale, 0.024, 0.5, 0.37, 0.4, 0.37 - 0.13 * w / h); line(pale, 0.018, 0.5, 0.37, 0.6, 0.37 - 0.2 * w / h); line("#e0563f", 0.008, 0.46, 0.4, 0.56, 0.3); disc(0.5, 0.37, 0.022, gold); break; }
    case "scent": { glow(0.5, 0.4, 0.8, "#d98aa0aa"); for (const [a, b, r] of [[0.16, 0.66, 0.13], [0.86, 0.6, 0.16], [0.78, 0.72, 0.1]] as const) for (let k = 4; k > 0; k--) disc(a, b, r * k / 4, k % 2 ? "#8c1f3c" : "#c24a62"); g.fillStyle = "#e9b5a0"; g.beginPath(); g.roundRect(X(0.3), Y(0.32), w * 0.4, h * 0.34, w * 0.05); g.fill(); g.fillStyle = "#c98268"; g.beginPath(); g.roundRect(X(0.34), Y(0.42), w * 0.32, h * 0.22, w * 0.03); g.fill(); poly(pale, 0.36, 0.34, 0.41, 0.34, 0.38, 0.64, 0.34, 0.64); g.fillStyle = gold; g.fillRect(X(0.42), Y(0.2), w * 0.16, h * 0.11); break; }
    case "dhow": { disc(0.7, 0.24, 0.13, "#f4c878"); glow(0.7, 0.24, 0.5, "#f4c87888"); sea(0.55, "#1f8a90", "#176a74"); poly("#4a2c18", 0.12, 0.54, 0.9, 0.49, 0.78, 0.61, 0.26, 0.61); poly(pale, 0.5, 0.1, 0.84, 0.47, 0.3, 0.5); poly("#d8c39a", 0.5, 0.1, 0.3, 0.5, 0.4, 0.49); line("#4a2c18", 0.016, 0.49, 0.08, 0.5, 0.55); break; }
    case "dunes": { disc(0.32, 0.22, 0.11, "#fff0c8"); glow(0.32, 0.22, 0.6, "#ffe2a088"); for (const [k, q] of ["#d9964a", "#c07a34", "#a05f28", "#7f4619"].entries()) { g.fillStyle = q; g.beginPath(); g.moveTo(x, Y(0.8)); for (let a = 0; a <= 16; a++) g.lineTo(X(a / 16), Y(0.44 + k * 0.08 - 0.05 * Math.sin(a * 0.36 + k * 1.9))); g.lineTo(X(1), Y(0.8)); g.fill(); } line("#3a2412", 0.022, 0.76, 0.7, 0.73, 0.42); for (let k = 0; k < 7; k++) { const a = -0.3 - k * 0.42; line("#2f4a24", 0.02, 0.73, 0.42, 0.73 + Math.cos(a) * 0.16, 0.42 + Math.sin(a) * 0.09, 0.73 + Math.cos(a) * 0.24, 0.45 + Math.sin(a) * 0.05); } break; }
    case "gold": { glow(0.5, 0.42, 0.75, "#e8b43caa"); for (let j = 0; j < 4; j++) for (let k = 0; k < 4 - j; k++) { const a = 0.5 + (k - (3 - j) / 2) * 0.22, b = 0.64 - j * 0.1; poly("#d9a02c", a - 0.105, b, a + 0.105, b, a + 0.08, b - 0.075, a - 0.08, b - 0.075); poly("#ffe08a", a - 0.08, b - 0.075, a + 0.08, b - 0.075, a + 0.06, b - 0.092, a - 0.06, b - 0.092); } for (let k = 0; k < 9; k++) disc(0.1 + (k * 0.37) % 0.85, 0.08 + (k * 0.23) % 0.2, 0.012 + 0.01 * (k % 3), "#fff2c0"); break; }
    case "coffee": { glow(0.5, 0.45, 0.7, "#e0a860aa"); poly("#c9973e", 0.34, 0.3, 0.6, 0.3, 0.56, 0.44, 0.66, 0.66, 0.28, 0.66, 0.38, 0.44); poly("#a87a2c", 0.6, 0.36, 0.86, 0.24, 0.84, 0.29, 0.6, 0.45); poly("#e8c26a", 0.4, 0.3, 0.47, 0.17, 0.54, 0.3); line("#a87a2c", 0.034, 0.36, 0.36, 0.2, 0.4, 0.22, 0.56, 0.32, 0.6); disc(0.47, 0.16, 0.022, "#e8c26a"); poly(pale, 0.72, 0.58, 0.9, 0.58, 0.87, 0.67, 0.75, 0.67); break; }
    case "island": { disc(0.24, 0.16, 0.09, "#fff4cf"); sea(0.4, "#2fa4b8", "#2790a8"); poly("#e3c58c", 0.1, 0.45, 0.3, 0.38, 0.62, 0.36, 0.92, 0.44, 0.6, 0.49, 0.3, 0.49); for (const [a, b] of [[0.42, 0.2], [0.56, 0.24], [0.68, 0.22]] as const) { line("#5a4020", 0.014, a, 0.4, a + 0.01, b); for (let k = 0; k < 6; k++) { const t = -0.2 - k * 0.55; line("#2f6a3a", 0.016, a + 0.01, b, a + Math.cos(t) * 0.09, b + Math.sin(t) * 0.05 + 0.02); } } poly("#cfa86a", 0.3, 0.42, 0.3, 0.33, 0.33, 0.33, 0.33, 0.36, 0.38, 0.36, 0.38, 0.42); break; }
    case "lantern": { for (let k = 0; k < 16; k++) disc((k * 0.618) % 1, 0.03 + (k * 0.27) % 0.4, 0.008, "#d9d2ff"); for (const [a, b, r] of [[0.28, 0.3, 0.15], [0.7, 0.42, 0.19], [0.5, 0.18, 0.1]] as const) { glow(a, b, r * 2.4, "#ffb84a99"); line(gold, 0.01, a, 0, a, b - r * 0.9); poly("#e8962e", a - r, b, a, b - r * 0.62, a + r, b, a, b + r * 0.72); poly("#ffdc8a", a - r * 0.5, b, a, b - r * 0.4, a + r * 0.5, b, a, b + r * 0.45); } break; }
    default: { glow(0.5, 0.4, 0.8, "#7fc4c899"); sea(0.62, "#1d5f6a", "#174c56"); poly("#c9a98a", 0.16, 0.6, 0.5, 0.68, 0.84, 0.6, 0.5, 0.52); poly("#efe0cc", 0.2, 0.59, 0.5, 0.65, 0.8, 0.59, 0.5, 0.55); disc(0.5, 0.46, 0.17, "#efe9de"); disc(0.46, 0.43, 0.11, "#fbf8f1"); disc(0.44, 0.415, 0.04, "#ffffff"); }
  }
  g.restore(); g.fillStyle = "#f7f0e0"; g.fillRect(x, Y(0.76), w, h * 0.24); g.fillStyle = c; g.fillRect(x, Y(0.76), w, h * 0.012);
  write(g, s.ar, X(0.5), Y(0.835), w * 0.86, h * 0.075, true, "center"); write(g, s.en, X(0.5), Y(0.925), w * 0.88, h * 0.05, false, "center");
}

function draw(g: G, s: Sign, x: number, y: number, w: number, h: number): void {
  const p = h * 0.14;
  if (s.style === "way" || s.style === "info" || s.style === "small") {
    g.fillStyle = s.col ?? (s.style === "small" ? "#f7f4ec" : LOOK[SITE.id].ground); g.fillRect(x, y, w, h);
    g.fillStyle = s.style === "small" ? LOOK[SITE.id].ground : "#fbf8f0";
    if (!s.en || !s.ar) { write(g, s.en || s.ar, x + w / 2, y + h / 2, w - 2 * p, h * 0.72, !s.en, "center", 700); return; }
    if (s.style === "small") { write(g, s.en, x + p, y + h / 2, w * 0.66, h * 0.42, false, "left", 600); write(g, s.ar, x + w - p, y + h / 2, w * 0.28, h * 0.5, true, "right"); return; }
    g.fillStyle = LOOK[SITE.id].mark; g.fillRect(x, y + h - h * 0.05, w, h * 0.05);
    const i = s.icon ? h * 0.7 : 0; if (s.icon) icon(g, s.icon, x + w / 2 - i / 2, y + h * 0.13, i);
    g.fillStyle = "#fbf8f0";
    const half = w / 2 - i / 2 - 2 * p;
    write(g, s.en, x + p * 1.2, y + h * 0.48, half, h * 0.44, false, "left"); write(g, s.ar, x + w - p * 1.2, y + h * 0.46, half, h * 0.5, true, "right");
    return;
  }
  if (s.style === "ad") { poster(g, s, x, y, w, h); return; }
  g.fillStyle = s.col ?? "#f2e6c8";
  if (!s.ar || !s.en) { write(g, s.en || s.ar, x + w / 2, y + h / 2, w * 0.94, h * 0.9, !s.en, "center", 700); return; }
  if (w / h > 5.2) { const a = write(g, s.ar, x + w - p, y + h * 0.48, w * 0.46, h * 0.74, true, "right"); write(g, s.en, x + p, y + h * 0.52, Math.min(w - a - 4 * p, w * 0.54), h * 0.56, false, "left"); } else { write(g, s.ar, x + w / 2, y + h * 0.3, w * 0.94, h * 0.5, true, "center"); write(g, s.en, x + w / 2, y + h * 0.77, w * 0.94, h * 0.34, false, "center"); }
}

/** the corners of a flat thing at (u, y, v) turned by `yaw`, facing out of its front, into a mesh's arrays */
export function hang(out: { pos: number[]; uv: number[]; idx: number[] }, s: { u: number; v: number; y: number; yaw: number; w: number; h: number; double?: boolean }, r: readonly [number, number, number, number], gap = 0.03): void {
  for (const back of s.double ? [0, 1] : [0]) {
    const yaw = s.yaw + back * Math.PI, c = Math.cos(yaw), n = Math.sin(yaw), at = out.pos.length / 3;
    for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] as const) out.pos.push(s.u + x * s.w * c + gap * n, s.y + y * s.h, s.v - x * s.w * n + gap * c);
    out.uv.push(r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]); out.idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
}
/** arrays as `hang` fills them, made a geometry (from the plan's frame to the world's, about the terminal's middle) */
export function flat(o: { pos: number[]; uv: number[]; idx: number[] }, turn: (u: number, v: number) => readonly [number, number]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), p = Float32Array.from(o.pos);
  for (let k = 0; k < p.length; k += 3) { const q = turn(p[k]!, p[k + 2]!); p[k] = q[0]; p[k + 2] = q[1]; }
  g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(o.uv, 2)); g.setIndex(o.idx); g.computeBoundingSphere();
  return g;
}

/** the signs' picture, a few drawn at each step, and their meshes' arrays by hall */
export function* signBoards<C extends HTMLCanvasElement | OffscreenCanvas>(signs: readonly Sign[], phone: boolean, paper: (w: number, h: number) => C): Generator<void, { canvas: C; halls: Map<Hall, SignMesh> }, void> {
  // (a phone's, so small that all of it goes in 2048 by 1024: 11 MB there with its smaller copies, not 22)
  const W = 2048, per = phone ? 45 : 84, jobs = new Map<string, { s: Sign; w: number; h: number; at?: [number, number] }>();
  for (const s of signs) { const key = `${s.ar}|${s.en}|${s.style}|${s.icon ?? ""}|${s.col ?? ""}|${(s.w / s.h).toFixed(1)}`; if (jobs.has(key)) continue; const h = s.style === "ad" ? (phone ? 156 : 330) : Math.round(Math.max(phone ? 26 : 44, Math.min(130, s.h * per))); jobs.set(key, { s, h, w: Math.min(W - 4, Math.round(h * s.w / s.h)) }); }
  let x = 0, y = 0, row = 0;
  for (const j of [...jobs.values()].sort((a, b) => b.h - a.h)) { if (x + j.w + 4 > W) { x = 0; y += row + 4; row = 0; } j.at = [x + 2, y + 2]; x += j.w + 4; row = Math.max(row, j.h); }
  if (y + row + 4 > 4096) console.warn("terminal signs: no room for them all", y + row);
  const canvas = paper(W, Math.min(4096, 2 ** Math.ceil(Math.log2(y + row + 4))));
  const g = canvas.getContext("2d") as G;
  for (const j of jobs.values()) { g.save(); g.beginPath(); g.rect(j.at![0], j.at![1], j.w, j.h); g.clip(); draw(g, j.s, j.at![0], j.at![1], j.w, j.h); g.restore(); yield; }
  const halls = new Map<Hall, SignMesh>();
  for (const s of signs) {
    const j = jobs.get(`${s.ar}|${s.en}|${s.style}|${s.icon ?? ""}|${s.col ?? ""}|${(s.w / s.h).toFixed(1)}`)!; let o = halls.get(s.hall); if (!o) halls.set(s.hall, o = { pos: [], uv: [], idx: [] });
    hang(o, s, [j.at![0] / W, 1 - (j.at![1] + j.h) / canvas.height, (j.at![0] + j.w) / W, 1 - j.at![1] / canvas.height]);
  }
  return { canvas, halls };
}

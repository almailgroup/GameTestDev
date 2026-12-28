/**
 * The terminal's signs: Arabic and English, drawn once into one picture and hung as one mesh a hall. Wayfinding
 * is white on deep teal with an amber sign to know it by; the shops' names are letters on their fronts.
 */
import * as THREE from "three";
import type { Hall, Sign } from "./draft";

const AR = '"Noto Kufi Arabic", "Noto Sans Arabic", "Geeza Pro", "Segoe UI", Tahoma, Arial, sans-serif', EN = '"Helvetica Neue", "Segoe UI", Arial, sans-serif';
type G = CanvasRenderingContext2D;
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
  g.fillStyle = "#f2b83c"; g.beginPath(); g.roundRect(x, y, s, s, s * 0.14); g.fill(); g.fillStyle = "#10292f"; g.strokeStyle = "#10292f";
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
    case "pass": box(-0.22, -0.31, 0.44, 0.62, 0.05); g.strokeStyle = "#f2b83c"; g.lineWidth = s * 0.035; g.beginPath(); g.arc(cx, cy - s * 0.04, s * 0.12, 0, 7); g.moveTo(cx - s * 0.12, cy - s * 0.04); g.lineTo(cx + s * 0.12, cy - s * 0.04); g.moveTo(cx - s * 0.12, cy + s * 0.2); g.lineTo(cx + s * 0.12, cy + s * 0.2); g.stroke(); break;
    case "customs": box(-0.28, -0.1, 0.56, 0.36, 0.05); L(0.05, -0.1, -0.1, -0.1, -0.24, 0.1, -0.24, 0.1, -0.1); g.fillStyle = "#f2b83c"; box(-0.28, 0.02, 0.56, 0.05, 0); break;
    case "sec": L(0.06, -0.24, 0.3, -0.24, -0.28, 0.24, -0.28, 0.24, 0.3); dot(0, -0.1, 0.075); L(0.13, 0, 0.06, 0, 0.26); break;
    case "card": box(-0.31, -0.17, 0.62, 0.34, 0.05); g.fillStyle = "#f2b83c"; box(0.1, -0.17, 0.03, 0.34, 0); break;
    case "kiosk": box(-0.17, -0.31, 0.34, 0.36, 0.04); L(0.08, 0, 0.05, 0, 0.28); L(0.06, -0.14, 0.3, 0.14, 0.3); break;
    case "food": L(0.05, -0.16, -0.28, -0.16, 0.3); L(0.05, -0.24, -0.28, -0.24, -0.1, -0.08, -0.1, -0.08, -0.28); L(0.06, 0.16, 0.3, 0.16, -0.28); dot(0.14, -0.16, 0.1); break;
    case "shop": box(-0.25, -0.12, 0.5, 0.42, 0.04); g.lineWidth = s * 0.05; g.beginPath(); g.arc(cx, cy - s * 0.12, s * 0.13, Math.PI, 0); g.stroke(); break;
  }
}

function draw(g: G, s: Sign, x: number, y: number, w: number, h: number): void {
  const p = h * 0.14;
  if (s.style === "way" || s.style === "info" || s.style === "small") {
    g.fillStyle = s.col ?? (s.style === "small" ? "#f7f4ec" : "#10292f"); g.fillRect(x, y, w, h);
    g.fillStyle = s.style === "small" ? "#10292f" : "#fbf8f0";
    if (!s.en || !s.ar) { write(g, s.en || s.ar, x + w / 2, y + h / 2, w - 2 * p, h * 0.72, !s.en, "center", 700); return; }
    if (s.style === "small") { write(g, s.en, x + p, y + h / 2, w * 0.66, h * 0.42, false, "left", 600); write(g, s.ar, x + w - p, y + h / 2, w * 0.28, h * 0.5, true, "right"); return; }
    g.fillStyle = "#f2b83c"; g.fillRect(x, y + h - h * 0.05, w, h * 0.05);
    const i = s.icon ? h * 0.7 : 0; if (s.icon) icon(g, s.icon, x + w / 2 - i / 2, y + h * 0.13, i);
    g.fillStyle = "#fbf8f0";
    const half = w / 2 - i / 2 - 2 * p;
    write(g, s.en, x + p * 1.2, y + h * 0.48, half, h * 0.44, false, "left"); write(g, s.ar, x + w - p * 1.2, y + h * 0.46, half, h * 0.5, true, "right");
    return;
  }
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
export function* signBoards(signs: readonly Sign[], phone: boolean): Generator<void, { canvas: HTMLCanvasElement; halls: Map<Hall, { pos: number[]; uv: number[]; idx: number[] }> }, void> {
  const W = 2048, per = phone ? 52 : 84, jobs = new Map<string, { s: Sign; w: number; h: number; at?: [number, number] }>();
  for (const s of signs) { const key = `${s.ar}|${s.en}|${s.style}|${s.icon ?? ""}|${s.col ?? ""}|${(s.w / s.h).toFixed(1)}`; if (jobs.has(key)) continue; const h = Math.round(Math.max(phone ? 28 : 44, Math.min(130, s.h * per))); jobs.set(key, { s, h, w: Math.min(W - 4, Math.round(h * s.w / s.h)) }); }
  let x = 0, y = 0, row = 0;
  for (const j of [...jobs.values()].sort((a, b) => b.h - a.h)) { if (x + j.w + 4 > W) { x = 0; y += row + 4; row = 0; } j.at = [x + 2, y + 2]; x += j.w + 4; row = Math.max(row, j.h); }
  const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = Math.min(4096, 2 ** Math.ceil(Math.log2(y + row + 4)));
  const g = canvas.getContext("2d")!; let n = 0;
  for (const j of jobs.values()) { g.save(); g.beginPath(); g.rect(j.at![0], j.at![1], j.w, j.h); g.clip(); draw(g, j.s, j.at![0], j.at![1], j.w, j.h); g.restore(); if (++n % 6 === 0) yield; }
  const halls = new Map<Hall, { pos: number[]; uv: number[]; idx: number[] }>();
  for (const s of signs) {
    const j = jobs.get(`${s.ar}|${s.en}|${s.style}|${s.icon ?? ""}|${s.col ?? ""}|${(s.w / s.h).toFixed(1)}`)!; let o = halls.get(s.hall); if (!o) halls.set(s.hall, o = { pos: [], uv: [], idx: [] });
    hang(o, s, [j.at![0] / W, 1 - (j.at![1] + j.h) / canvas.height, (j.at![0] + j.w) / W, 1 - j.at![1] / canvas.height]);
  }
  return { canvas, halls };
}

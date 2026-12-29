/**
 * What Al-Bariq's buildings are put together from: a wall with its windows, doors, plinth, gutters and air conditioners; roofs; ribs
 * and vaults; pipes; and the base's own lorries, tugs and carts, drawn here (the game has none). Each is built in the Kit's current
 * frame, on the ground at 0, its front to +z. Concrete, sheet and steel are in the base's skin (skin.ts), glass and small things in the Kit's.
 */
import { rng, type Kit } from "../../../kit/Kit";
import type { Life } from "../../../kit/lib/places";
import * as props from "../../../kit/lib/props";
import { mil, skinned, type MilKind } from "./skin";

export type V3 = [number, number, number];
export const PI = Math.PI, STEEL = "#8d9395", DARK = "#3c4144", SAND = "#cdb68d", SAND2 = "#b9a076", CREAM = "#dccdab", OLIVE = "#6f7156", CONC = "#b9b09d", GALV = "#a7adae", GLASS = "#22323a", RUBBER = "#1c1d1f";
export type SignPair = { ar: string; en: string };

/** a skinned box */
export const slab = (k: Kit, x: number, y: number, z: number, w: number, h: number, d: number, col: string, kind: MilKind, wear = 0.45, yaw = 0): void => skinned(k, () => k.box(x, y, z, w, h, d, col, { ...mil(kind, wear), ...(yaw ? { yaw } : null) }));
/** a smooth sheet over a grid of points (its upper side the one its corners go round anticlockwise from), in the skin */
export function sheet(k: Kit, nu: number, nv: number, at: (i: number, j: number) => V3, col: string, kind: MilKind, wear = 0.5, flip = false): void {
  skinned(k, () => { for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1); if (flip) k.quad(a, d, c, b, col, mil(kind, wear)); else k.quad(a, b, c, d, col, mil(kind, wear)); } });
}
/** a lamp on a wall (front +z) or under a roof: lit at night */
export function wallLamp(k: Kit, life: Life | null, x: number, y: number, z: number): void {
  k.lod(1); k.box(x, y, z + 0.12, 0.34, 0.16, 0.24, DARK); k.box(x, y - 0.03, z + 0.14, 0.28, 0.03, 0.18, "#ffe9c4", { night: 1 }); k.lod(0);
  if (life) k.lampLight(life.lamps, x, y, z + 0.6);
}

export interface WallHole { x: number; w: number; h: number; y?: number; what?: "door" | "roller" | "glass" }
/** what's on one wall, its face at z = 0, `w` long: windows by storey between the doors, each in its frame under its shade; downpipes; the odd air conditioner */
export function wallFace(k: Kit, w: number, h: number, o: { floors?: number; pitch?: number; win?: [number, number]; sill?: number; doors?: WallHole[]; col: string; trim: string; seed: number; lit?: number; ac?: number; pipes?: boolean; life?: Life | null }): void {
  const r = rng(o.seed), F = o.floors ?? 1, fh = h / F, pitch = o.pitch ?? 3.6, [ww, wh] = o.win ?? [1.5, 1.35], n = Math.floor((w - 1.4) / pitch), doors = o.doors ?? [];
  for (const d of doors) {
    const y = d.y ?? 0;
    k.lod(0);
    if (d.what === "roller") {
      slab(k, d.x, y, 0.03, d.w, d.h, 0.08, "#9d9f98", "ribs", 0.7);
      skinned(k, () => { for (const s of [-1, 1]) k.box(d.x + s * (d.w / 2 + 0.12), y, 0.1, 0.24, d.h + 0.2, 0.26, o.trim, mil("steel", 0.6)); k.box(d.x, y + d.h, 0.14, d.w + 0.5, 0.45, 0.34, o.trim, mil("steel", 0.6)); });
      k.lod(1); for (const s of [-1, 1]) for (let q = 0; q < 4; q++) k.box(d.x + s * (d.w / 2 + 0.5), y + q * 0.28, 0.5, 0.16, 0.28, 0.16, q % 2 ? "#1f2022" : "#e3b322");
    } else {
      k.box(d.x, y, 0.02, d.w, d.h, 0.06, d.what === "glass" ? GLASS : "#5b6a5a", d.what === "glass" ? { gloss: 0.9, night: 0.5 } : { gloss: 0.2 });
      k.lod(1); for (const s of [-1, 0, 1]) if (s || d.w > 1.4) k.box(d.x + s * d.w / 2, y, 0.07, 0.09, d.h, 0.08, o.trim); k.box(d.x, y + d.h, 0.07, d.w + 0.1, 0.1, 0.08, o.trim);
      slab(k, d.x, y + d.h + 0.35, 0.65, d.w + 1.2, 0.14, 1.3, o.trim, "cast", 0.5);
      k.lod(2); for (const s of [-0.12, 0.12]) k.box(d.x + s, y + 1, 0.1, 0.03, 0.34, 0.06, STEEL);
    }
    k.lod(0); wallLamp(k, o.life ?? null, d.x, y + d.h + (d.what === "roller" ? 0.75 : 0.2), 0.05);
  }
  for (let f = 0; f < F; f++) for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * pitch, y = f * fh + (o.sill ?? 1.05);
    if (doors.some(d => f * fh < (d.y ?? 0) + d.h && Math.abs(d.x - x) < d.w / 2 + ww / 2 + 0.35)) continue;
    k.lod(0); k.box(x, y, 0.015, ww, wh, 0.05, GLASS, { gloss: 0.85, night: r() < (o.lit ?? 0.4) ? 0.35 + r() * 0.4 : 0.02 });
    slab(k, x, y + wh + 0.1, 0.32, ww + 0.5, 0.1, 0.62, o.trim, "cast", 0.6);
    k.lod(1); for (const s of [-1, 0, 1]) k.box(x + s * ww / 2, y - 0.04, 0.05, 0.07, wh + 0.08, 0.08, "#e4dfd2"); for (const q of [0, wh]) k.box(x, y + q - 0.04, 0.05, ww + 0.07, 0.08, 0.08, "#e4dfd2");
    slab(k, x, y - 0.14, 0.12, ww + 0.24, 0.1, 0.24, o.trim, "cast", 0.6);
    if (r() < (o.ac ?? 0.25)) { const ax = x + ww / 2 + 0.75; if (Math.abs(ax) < w / 2 - 0.6 && !doors.some(d => Math.abs(d.x - ax) < d.w / 2 + 0.8)) { k.lod(1); k.box(ax, y - 0.5, 0.26, 0.82, 0.58, 0.32, "#dedbd0"); k.lod(2); k.box(ax - 0.12, y - 0.41, 0.43, 0.42, 0.42, 0.02, "#494e50"); for (const s of [-0.3, 0.3]) k.beam(ax + s, y - 0.52, 0.02, ax + s, y - 0.52, 0.42, 0.04, STEEL); k.box(ax + 0.48, y - 0.3, 0.05, 0.05, 1.1, 0.05, "#d5d1c5"); } }
  }
  if (o.pipes !== false) { k.lod(1); for (const s of [-1, 1]) { const x = s * (w / 2 - 0.45); k.box(x, 0.12, 0.09, 0.1, h - 0.1, 0.1, "#cfc4aa"); k.box(x, 0.05, 0.16, 0.12, 0.12, 0.22, "#cfc4aa"); k.lod(2); for (let y = 1; y < h; y += 1.8) k.box(x, y, 0.06, 0.2, 0.05, 0.12, STEEL); k.lod(1); } }
  k.lod(0);
}

export interface Block { w: number; d: number; h: number; floors?: number; col?: string; trim?: string; kind?: MilKind; seed: number; front?: WallHole[]; back?: WallHole[]; left?: WallHole[]; right?: WallHole[]; pitch?: number; win?: [number, number]; sill?: number; lit?: number; ac?: number; roof?: "flat" | "sheet"; bare?: boolean; life?: Life | null }
/** a building: walls with what's on them, plinth, parapet, what's up on the roof; solid */
export function block(k: Kit, b: Block): void {
  const col = b.col ?? CREAM, trim = b.trim ?? SAND2, { w, d, h } = b, r = rng(b.seed * 31 + 7), kind = b.kind ?? "render";
  slab(k, 0, -0.5, 0, w, h + 0.5, d, col, kind, 0.55);
  slab(k, 0, -0.5, 0, w + 0.16, 0.95, d + 0.16, trim, "block", 0.7);
  if (!b.bare) for (const [t, len, out, doors, s] of [[0, w, d / 2, b.front, 1], [PI, w, d / 2, b.back, 2], [PI / 2, d, w / 2, b.right, 3], [-PI / 2, d, w / 2, b.left, 4]] as const)
    k.place(Math.sin(t) * out, 0, Math.cos(t) * out, t, () => wallFace(k, len, h, { ...(b.floors ? { floors: b.floors } : null), ...(b.pitch ? { pitch: b.pitch } : null), ...(b.win ? { win: b.win } : null), ...(b.sill !== undefined ? { sill: b.sill } : null), ...(doors ? { doors } : null), ...(b.lit !== undefined ? { lit: b.lit } : null), ...(b.ac !== undefined ? { ac: b.ac } : null), life: b.life ?? null, col, trim, seed: b.seed * 7 + s }));
  if (b.roof === "sheet") sheetRoof(k, w, d, h, trim);
  else {
    for (const s of [-1, 1]) { slab(k, 0, h, s * (d / 2 - 0.12), w, 0.75, 0.24, col, kind, 0.6); slab(k, s * (w / 2 - 0.12), h, 0, 0.24, 0.75, d - 0.48, col, kind, 0.6); slab(k, 0, h + 0.75, s * (d / 2 - 0.1), w + 0.14, 0.09, 0.4, trim, "cast", 0.6); slab(k, s * (w / 2 - 0.1), h + 0.75, 0, 0.4, 0.09, d + 0.14, trim, "cast", 0.6); }
    const n = Math.max(1, Math.round(w * d / 340));
    for (let i = 0; i < n; i++) k.place((i + 0.5) / n * w - w / 2 + (r() - 0.5) * 2, h, (r() - 0.5) * Math.max(0, d - 7), r() < 0.5 ? 0 : PI, () => props.acDuct(k, 4 + r() * 4));
    k.place(w / 2 - 2, h, -d / 2 + 2, 0, () => props.roofTank(k));
    if (r() < 0.6) k.place(-w / 2 + 2.4, h, -d / 2 + 1.6, 0, () => props.satDishes(k, 1 + Math.floor(r() * 3), b.seed));
    // (the ladder up to it, in its cage)
    k.place(w / 2, 0, -d / 4, PI / 2, () => cageLadder(k, h + 0.9));
  }
  k.lod(0); k.solid(0, 0, w, d, -0.5, h + 0.1);
}
/** a shallow gabled roof of ribbed sheet, its ridge along x */
export function sheetRoof(k: Kit, w: number, d: number, h: number, col: string, rise = Math.max(0.7, d * 0.07), over = 0.5): void {
  const x = w / 2 + over, z = d / 2 + over, y0 = h - over * rise / (d / 2);
  skinned(k, () => {
    k.quad([-x, y0, z], [x, y0, z], [x, h + rise, 0], [-x, h + rise, 0], col, mil("ribs", 0.6)); k.quad([x, y0, -z], [-x, y0, -z], [-x, h + rise, 0], [x, h + rise, 0], col, mil("ribs", 0.6));
    k.quad([-x, y0 - 0.12, z], [-x, h + rise - 0.12, 0], [x, h + rise - 0.12, 0], [x, y0 - 0.12, z], col, mil("ribs", 0.5)); k.quad([x, y0 - 0.12, -z], [x, h + rise - 0.12, 0], [-x, h + rise - 0.12, 0], [-x, y0 - 0.12, -z], col, mil("ribs", 0.5));
    for (const s of [-1, 1]) { const X = s * w / 2; k.tri(...(s > 0 ? [[X, h, d / 2], [X, h, -d / 2], [X, h + rise, 0]] : [[X, h, -d / 2], [X, h, d / 2], [X, h + rise, 0]]) as [V3, V3, V3], CREAM, mil("render", 0.6)); }
    k.box(0, h + rise - 0.04, 0, 2 * x, 0.1, 0.5, col, mil("steel", 0.5));
  });
  k.lod(1); for (const s of [-1, 1]) k.box(0, y0 - 0.16, s * (z + 0.05), 2 * x, 0.14, 0.14, "#cfc4aa"); k.lod(0);
}
/** a ladder up a wall at z = 0, caged from 2.4 m */
export function cageLadder(k: Kit, h: number): void {
  k.lod(2);
  for (const s of [-0.24, 0.24]) k.box(s, 0.3, 0.2, 0.05, h + 0.6, 0.05, STEEL);
  for (let y = 0.5; y < h; y += 0.32) k.box(0, y, 0.2, 0.48, 0.03, 0.03, STEEL);
  for (let y = 2.4; y < h + 0.6; y += 0.9) for (let a = 0; a < 5; a++) { const t = -PI / 2 + a * PI / 5, q = t + PI / 5; k.beam(Math.sin(t) * 0.38, y, 0.24 + Math.cos(t) * 0.55, Math.sin(q) * 0.38, y, 0.24 + Math.cos(q) * 0.55, 0.035, STEEL); }
  for (const t of [-0.8, 0, 0.8]) k.box(Math.sin(t) * 0.38, 2.4, 0.24 + Math.cos(t) * 0.55, 0.03, Math.max(0.1, h - 1.8), 0.03, STEEL);
  k.lod(0);
}
/** a name board on two posts, both sides */
export function board(k: Kit, x: number, z: number, w: number, text: SignPair, yaw = 0, h = 1.1): void {
  k.place(x, 0, z, yaw, () => { k.lod(1); for (const s of [-1, 1]) k.box(s * (w / 2 - 0.15), 0, 0, 0.1, 1 + h, 0.1, "#4d5459"); k.sign(0, 0.95, 0, w, h, { ...text, style: "street", bg: "#3d4a33", fg: "#f1ead6" }, { double: true, night: 0.35, thick: 0.08 }); k.solid(0, 0, w, 0.15, 0, 2); k.lod(0); });
}
/** a pipe along points, on its trestles */
export function pipe(k: Kit, p: readonly V3[], r: number, col = "#c9c4b5"): void {
  for (let i = 1; i < p.length; i++) { const [a, b] = [p[i - 1]!, p[i]!], L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); round(k, a, b, r, col); k.lod(2); for (let s = 2; s < L; s += 4) { const x = a[0] + (b[0] - a[0]) * s / L, y = a[1] + (b[1] - a[1]) * s / L, z = a[2] + (b[2] - a[2]) * s / L; if (Math.abs(b[1] - a[1]) < 0.1 && y < 2 && y > 0.2) k.box(x, 0, z, 0.16, y - r, 0.16, STEEL); } k.lod(0); }
  for (const q of p.slice(1, -1)) k.ball(q[0], q[1], q[2], r * 1.12, col, { seg: 8 } as never);
}
/** a round bar from a to b */
export function round(k: Kit, a: V3, b: V3, r: number, col: string, n = 8, gloss = 0.3): void {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(d[0]!, d[1]!, d[2]!); if (L < 1e-4) return;
  const t = d.map(q => q / L) as V3, up: V3 = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], e: V3 = [up[1] * t[2] - up[2] * t[1], up[2] * t[0] - up[0] * t[2], up[0] * t[1] - up[1] * t[0]], l = Math.hypot(...e), u = e.map(q => q / l) as V3, w: V3 = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
  const pos: number[] = [], nor: number[] = [], c: number[] = [], fx: number[] = [], idx: number[] = [], rgb = linear(col);
  for (let i = 0; i <= n; i++) { const a0 = i / n * 2 * PI, x = Math.cos(a0), y = Math.sin(a0); for (const q of [a, b]) { pos.push(...q.map((v, j) => v + (u[j]! * x + w[j]! * y) * r)); nor.push(...u.map((v, j) => v * x + w[j]! * y)); c.push(...rgb); fx.push(0, gloss); } if (i) { const o = i * 2; idx.push(o - 2, o, o - 1, o - 1, o, o + 1); } }
  k.mesh(pos, nor, c, fx, idx);
}
const LINEAR = new Map<string, V3>();
/** a colour in linear light, 0 … 1 */
export function linear(col: string): V3 { let v = LINEAR.get(col); if (!v) { const n = parseInt(col.slice(1), 16), f = (q: number) => { const s = q / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; LINEAR.set(col, v = [f(n >> 16), f(n >> 8 & 255), f(n & 255)]); } return v; }

// ---- on wheels ----------------------------------------------------------------------------------------------
export function wheel(k: Kit, x: number, z: number, r = 0.55, w = 0.36): void {
  k.lod(0); k.cyl(x - w / 2, r, z, r, w, RUBBER, { seg: 14, axis: "x" });
  k.lod(1); const s = Math.sign(x) || 1; k.cyl(x + (s > 0 ? w / 2 - 0.04 : -w / 2 - 0.02), r, z, r * 0.56, 0.06, "#8b8566", { seg: 10, axis: "x" }); k.cyl(x + (s > 0 ? w / 2 : -w / 2 - 0.08), r, z, r * 0.2, 0.08, "#6f6b52", { seg: 6, axis: "x" }); k.lod(0);
}
/** a cab-over lorry's front end and its frame, nose +z, `len` long, its wheels on the ground; the body behind goes on at 1.15 up, from z = len / 2 − 2.6 back */
export function lorry(k: Kit, len: number, col: string, axles = 3): void {
  const f = len / 2;
  skinned(k, () => {
    k.box(0, 0.75, 0, 0.95, 0.32, len - 0.4, "#3b3d3a", mil("steel", 0.6));
    k.box(0, 1.05, f - 1.15, 2.46, 0.85, 2.2, col, mil("steel", 0.45)); 
    // (the cab's upper half, its windscreen leaning back)
    const y0 = 1.9, y1 = 3.0, a = 1.2, b = 1.12, z0 = f - 0.06, z1 = f - 0.36, zb = f - 2.2;
    k.quad([a, y0, z0], [a, y0, zb], [b, y1, zb], [b, y1, z1], col, mil("steel", 0.45)); k.quad([-a, y0, zb], [-a, y0, z0], [-b, y1, z1], [-b, y1, zb], col, mil("steel", 0.45));
    k.quad([a, y0, zb], [-a, y0, zb], [-b, y1, zb], [b, y1, zb], col, mil("steel", 0.45)); k.quad([-a, y0, z0], [a, y0, z0], [b, y1, z1], [-b, y1, z1], col, mil("steel", 0.45)); k.quad([-b, y1, z1], [b, y1, z1], [b, y1, zb], [-b, y1, zb], col, mil("steel", 0.5));
    k.box(0, 0.5, f - 0.02, 2.5, 0.5, 0.24, "#4a4c44", mil("steel", 0.6));
  });
  k.quad([-1.02, 2.0, f - 0.075], [1.02, 2.0, f - 0.075], [0.96, 2.84, f - 0.305], [-0.96, 2.84, f - 0.305], GLASS, { gloss: 0.9 });
  for (const s of [-1, 1]) { const p: [V3, V3, V3, V3] = [[s * 1.2, 2.0, f - 0.3], [s * 1.2, 2.0, f - 1.25], [s * 1.14, 2.82, f - 1.25], [s * 1.14, 2.82, f - 0.5]]; if (s > 0) k.quad(...p, GLASS, { gloss: 0.9 }); else k.quad(p[1], p[0], p[3], p[2], GLASS, { gloss: 0.9 }); }
  k.lod(1);
  for (const s of [-1, 1]) { k.box(s * 0.95, 0.66, f + 0.11, 0.34, 0.2, 0.05, "#e9ecec", { gloss: 0.7 }); k.box(s * 1.42, 1.9, f - 0.25, 0.1, 0.62, 0.26, DARK); k.beam(s * 1.2, 2.5, f - 0.3, s * 1.4, 2.5, f - 0.25, 0.04, DARK); k.box(s * 1.0, 0.72, -f + 0.16, 0.36, 0.14, 0.05, "#8f1f18"); }
  k.box(0, 1.25, f - 0.04, 1.7, 0.42, 0.05, "#2b2d2b"); for (let i = 0; i < 4; i++) k.box(0, 1.3 + i * 0.09, f, 1.6, 0.03, 0.03, "#565a52");
  for (const s of [-1, 1]) { k.box(s * 1.05, 0.6, f - 2.9, 0.5, 0.55, 1.1, "#4a4c44"); }
  k.lod(0);
  const front = f - 1.35, back = -f + 1.25;
  for (const s of [-1, 1]) { wheel(k, s * 1.03, front); for (let i = 1; i < axles; i++) wheel(k, s * 1.0, back + (axles - 1 - i) * 1.35, 0.55, 0.44); }
  k.solid(0, 0, 2.5, len, 0, 2.6);
}
/** the bowser that fuels them: an oval tank, its cabinet of hoses behind the cab */
export function fuelTruck(k: Kit, col = SAND): void {
  lorry(k, 9.4, col);
  k.place(0, 1.2, -1.05, 0, () => {
    const n = 14, L = 3.35, at = (i: number): [number, number] => { const a = i / n * 2 * PI; return [Math.sin(a) * 1.2, 0.98 - Math.cos(a) * 0.95]; };
    sheet(k, n, 1, (i, j) => { const [x, y] = at(i); return [x, y, j ? L : -L]; }, col, "steel", 0.4);
    skinned(k, () => { for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const [a, b] = at(i), [c, d] = at(i + 1); k.tri(...(s > 0 ? [[0, 0.98, L], [a, b, L], [c, d, L]] : [[0, 0.98, -L], [c, d, -L], [a, b, -L]]) as [V3, V3, V3], col, mil("steel", 0.5)); } });
    k.lod(1);
    for (const z of [-2, 0, 2]) { k.box(0, 1.94, z, 0.62, 0.1, 0.62, "#6d6f5a"); }
    for (const s of [-1, 1]) { k.box(s * 0.5, 1.98, 0, 0.05, 0.05, 6.2, STEEL); k.box(s * 0.98, 0, 0, 0.1, 0.4, 6.4, "#4a4c44"); }
    k.box(0, 1.95, 0, 0.7, 0.04, 6.2, GALV);
    k.sign(0, 0.7, 0, 2.6, 0.42, { ar: "وقود طائرات", en: "JET FUEL", style: "plate", bg: "#c9b48a", fg: "#1c1d1f" }, { yaw: 0 } as never);
    for (const s of [-1, 1]) k.place(s * 1.23, 0.72, 0.6, s * PI / 2, () => k.sign(0, 0, 0, 2.4, 0.4, { ar: "وقود طائرات", en: "JET FUEL", style: "plate", bg: "#c9b48a", fg: "#1c1d1f" }));
  });
  k.lod(1);
  k.box(1.0, 1.05, -3.8, 0.5, 0.9, 1.3, "#5b5d4b"); for (let i = 0; i < 3; i++) k.cyl(-1.18, 1.35, -3.4 - i * 0.5, 0.2, 0.2, "#1f2022", { seg: 8, axis: "x" });
  k.lod(0);
}
/** a cargo lorry, its canvas over hoops */
export function cargoTruck(k: Kit, col = SAND2, canvas = "#8b8562"): void {
  lorry(k, 8.4, col);
  k.place(0, 1.15, -1.3, 0, () => {
    slab(k, 0, 0, 0, 2.5, 0.16, 5.6, col, "steel", 0.6); for (const s of [-1, 1]) slab(k, s * 1.22, 0.1, 0, 0.07, 0.7, 5.6, col, "steel", 0.6); for (const s of [-1, 1]) slab(k, 0, 0.1, s * 2.78, 2.5, 0.7, 0.07, col, "steel", 0.6);
    const n = 8, at = (i: number): [number, number] => { const q = i / n * PI; return [-Math.cos(q) * 1.25, 0.75 + Math.sin(q) ** 0.45 * 1.35]; };
    sheet(k, n, 5, (i, j) => { const [x, y] = at(i); return [x, y - (j % 5 ? (j % 2 ? 0.05 : 0) : 0), -2.8 + j * 1.12]; }, canvas, "canvas", 0.6, true);
    skinned(k, () => { for (let i = 0; i < n; i++) { const [a, b] = at(i), [c, d] = at(i + 1); k.tri([0, 0.8, 2.8], [c, d, 2.8], [a, b, 2.8], canvas, mil("canvas", 0.6)); } });
  });
}
/** a fire engine for an airfield: long, high, its turret on the roof */
export function crashTender(k: Kit): void {
  const R = "#a8261f";
  lorry(k, 10.6, R);
  k.place(0, 1.15, -1.3, 0, () => {
    slab(k, 0, 0, 0, 2.7, 1.95, 7.7, R, "steel", 0.25);
    k.lod(1);
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { k.box(s * 1.36, 0.25, -3.1 + i * 1.5, 0.03, 1.45, 1.3, "#b9bdbb", { gloss: 0.4 }); for (let q = 0; q < 6; q++) k.box(s * 1.38, 0.35 + q * 0.22, -3.1 + i * 1.5, 0.02, 0.03, 1.24, "#8d9290"); }
    for (const s of [-1, 1]) k.box(s * 1.37, 0.06, 0, 0.03, 0.12, 7.6, "#f0ead8", { night: 0.2 });
    k.box(0, 1.95, 1.5, 1.6, 0.4, 2.2, "#c9ccca"); for (const s of [-1, 1]) k.box(s * 0.8, 2.0, -1.8, 0.3, 0.12, 4, GALV);
  });
  k.lod(1); k.cyl(0, 3.0, 3.6, 0.24, 0.3, DARK, { seg: 8 }); round(k, [0, 3.35, 3.5], [0, 3.6, 5.0], 0.09, "#c9ccca"); for (const s of [-1, 1]) k.box(s * 0.8, 3.0, 4.4, 0.5, 0.16, 0.28, "#2f5fd8", { gloss: 0.6 }); k.lod(0);
}
/** the low tug that pushes them back */
export function tug(k: Kit, col = "#c8a63a"): void {
  slab(k, 0, 0.35, 0, 1.9, 0.62, 3.4, col, "steel", 0.7); slab(k, 0, 0.97, 0.95, 1.8, 0.28, 1.3, col, "steel", 0.7);
  k.lod(1); k.box(0, 0.97, -0.5, 0.7, 0.45, 0.6, "#26282a"); k.box(0, 1.3, -0.82, 0.7, 0.5, 0.12, "#26282a"); k.beam(0, 0.9, 0.35, 0, 1.45, 0.05, 0.05, DARK); k.cyl(0, 1.42, 0.0, 0.2, 0.04, DARK, { seg: 10 }); k.cyl(0.7, 1.25, 1.2, 0.08, 0.18, "#e88a1c", { seg: 6, night: 0.5 });
  k.box(0, 0.45, 1.85, 0.5, 0.2, 0.35, DARK); k.box(0, 0.45, -1.85, 0.4, 0.16, 0.3, DARK); k.lod(0);
  for (const s of [-1, 1]) for (const z of [-1.05, 1.05]) wheel(k, s * 0.86, z, 0.4, 0.28);
  k.solid(0, 0, 1.9, 3.5, 0, 1.25);
}
/** a ground power cart, its cable coiled on it */
export function powerCart(k: Kit, col = "#c8a63a"): void {
  slab(k, 0, 0.45, 0, 1.25, 1.15, 2.1, col, "steel", 0.7);
  k.lod(1); for (const s of [-1, 1]) { k.box(s * 0.64, 0.7, -0.35, 0.02, 0.6, 0.9, "#34383a"); for (let q = 0; q < 5; q++) k.box(s * 0.65, 0.75 + q * 0.11, -0.35, 0.02, 0.03, 0.86, "#6b7072"); }
  k.box(0.2, 1.6, 0.3, 0.3, 0.12, 0.3, DARK); k.box(0, 0.9, 1.07, 0.7, 0.5, 0.03, "#2b2e30"); for (const x of [-0.2, 0, 0.2]) k.box(x, 1.15, 1.09, 0.08, 0.08, 0.02, x ? "#7fd18a" : "#e8563c", { night: 0.8 });
  for (let i = 0; i < 3; i++) k.cyl(-0.25, 1.62 + i * 0.07, -0.5, 0.36 - i * 0.03, 0.07, "#1c1d1f", { seg: 10 }); k.beam(0, 0.5, 1.05, 0, 0.35, 2.1, 0.07, DARK); k.lod(0);
  for (const s of [-1, 1]) for (const z of [-0.7, 0.7]) wheel(k, s * 0.62, z, 0.27, 0.18);
  k.solid(0, 0, 1.4, 2.1, 0, 1.6);
}
/** steps on wheels up to a cockpit `h` m up, its rails yellow, the top at +z */
export function crewLadder(k: Kit, h = 2.6): void {
  const L = h * 0.75, Y = "#d8a81c"; k.lod(1);
  for (const s of [-0.34, 0.34]) { k.beam(s, 0.15, -L, s, h, 0, 0.06, Y); k.beam(s, 1.05, -L, s, h + 0.9, 0, 0.04, Y); k.beam(s, 0.15, -L, s, 1.05, -L, 0.04, Y); k.beam(s, h, 0, s, h + 0.9, 0, 0.04, Y); k.beam(s, 0.15, 0, s, h, 0, 0.06, Y); k.beam(s, 0.15, -L, s, 0.15, 0, 0.06, Y); }
  for (let y = 0.35; y < h; y += 0.26) k.box(0, y, -L * (1 - (y - 0.15) / (h - 0.15)), 0.68, 0.04, 0.2, GALV); k.box(0, h - 0.04, 0.1, 0.7, 0.05, 0.4, GALV);
  for (const s of [-0.34, 0.34]) for (const z of [-L, 0]) k.cyl(s - 0.03, 0.12, z, 0.12, 0.06, RUBBER, { seg: 8, axis: "x" }); k.lod(0);
  k.solid(0, -L / 2, 0.8, L, 0, h * 0.6);
}
/** a wheeled fire extinguisher */
export function extinguisher(k: Kit): void { k.lod(1); k.cyl(0, 0.25, 0, 0.24, 0.95, "#b3251d", { seg: 10 }); k.cyl(0, 1.2, 0, 0.1, 0.16, DARK, { seg: 6 }); k.beam(-0.2, 0.3, -0.25, -0.2, 1.25, -0.45, 0.04, DARK); k.beam(0.2, 0.3, -0.25, 0.2, 1.25, -0.45, 0.04, DARK); for (const s of [-1, 1]) k.cyl(s * 0.32 - 0.04, 0.2, -0.15, 0.2, 0.08, RUBBER, { seg: 8, axis: "x" }); k.lod(0); k.solid(0, 0, 0.6, 0.6, 0, 1.2); }
/** a red tool chest on castors, a drawer or two out */
export function toolChest(k: Kit, seed: number): void { const r = rng(seed); k.lod(1); k.box(0, 0.12, 0, 1.3, 0.95, 0.55, "#9c2620", { gloss: 0.3 }); for (let i = 0; i < 6; i++) { const out = r() < 0.25 ? 0.22 : 0; k.box(0, 0.17 + i * 0.145, 0.28 + out / 2, 1.2, 0.125, 0.03 + out, i % 2 ? "#a82c25" : "#94231d"); k.box(0, 0.23 + i * 0.145, 0.31 + out, 0.9, 0.02, 0.02, "#c9cdcc"); } k.box(0, 1.07, 0, 1.34, 0.04, 0.6, "#2b2e30"); k.box(-0.3, 1.11, 0, 0.3, 0.12, 0.2, "#d8a81c"); k.lod(0); k.solid(0, 0, 1.3, 0.6, 0, 1.1); }
/** barrels stood together */
export function drums(k: Kit, n: number, seed: number): void { const r = rng(seed); k.lod(1); for (let i = 0; i < n; i++) { const x = (i % 3) * 0.64 - 0.64 + r() * 0.05, z = Math.floor(i / 3) * 0.64, c = ["#54604a", "#8b2f22", "#38506b", "#b79b45"][Math.floor(r() * 4)]!; skinned(k, () => k.cyl(x, 0, z, 0.29, 0.88, c, { ...mil("steel", 0.9), seg: 10 })); for (const y of [0.28, 0.58]) k.cyl(x, y, z, 0.3, 0.03, c, { seg: 10 }); } k.lod(0); k.solid(0, 0.3, 1.9, 1.3, 0, 0.9); }
/** a skip of blast wall: precast, an inverted T, `len` long */
export function blastWall(k: Kit, len: number, h = 2.4): void { const n = Math.round(len / 2.4), w = len / n; for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * w; skinned(k, () => { k.box(x, 0, 0, w - 0.05, 0.35, 1.3, CONC, mil("cast", 0.7)); k.box(x, 0.35, 0, w - 0.05, h - 0.35, 0.3, CONC, mil("cast", 0.7)); }); } k.solid(0, 0, len, 0.6, 0, h); }
/** a stripe-painted concrete barrier */
export function jersey(k: Kit, len: number): void { props.jersey(k, len); }

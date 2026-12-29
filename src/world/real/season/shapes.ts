/**
 * What the streets wear in Ramadan, in the Kit's shapes: the lit arches over the main streets, each a
 * different one of a few hundred (four lines of arch, what hangs from them, five sets of colours), the
 * tin lanterns (fanous) and the lit crescents on the balconies. All our own, no words on any of them.
 */
import type { Kit } from "../../kit/Kit";

const TIN = "#4a463f", BRASS = "#b98d3c", POST = "#d9d3c4", WARM = "#ffd58c", PALE = "#fff0d2";
/** a lantern's panes, and the lines of light on an arch that go with them */
export const HUES: readonly (readonly [string, string, string])[] = [
  ["#ffb347", "#ff8a3c", "#ffd58c"], ["#35c9bd", "#ffb347", "#8ff0e2"], ["#e8557f", "#ffb347", "#ffc2cf"], ["#5aa8ff", "#ffd27a", "#bcdcff"], ["#58c77e", "#ffc861", "#c6f5c9"],
];

/** A fanous a metre tall, its ring at the top at (0, 1, 0). */
export function fanous(k: Kit, a: string, b: string, seg = 6): void {
  k.cyl(0, 0, 0, 0.15, 0.05, BRASS, { top: 0.19, seg, gloss: 0.6 });
  k.cyl(0, 0.05, 0, 0.16, 0.2, a, { top: 0.25, seg, night: 0.85, caps: false });
  k.cyl(0, 0.25, 0, 0.275, 0.035, BRASS, { seg, gloss: 0.6 });
  k.cyl(0, 0.285, 0, 0.25, 0.26, b, { top: 0.17, seg, night: 0.85, caps: false });
  k.cyl(0, 0.545, 0, 0.21, 0.04, BRASS, { seg, gloss: 0.6 });
  k.cyl(0, 0.585, 0, 0.18, 0.1, a, { top: 0.1, seg, night: 0.6, caps: false });
  k.cyl(0, 0.685, 0, 0.115, 0.13, BRASS, { top: 0.02, seg, gloss: 0.6 });
  for (let i = 0; i < seg; i++) {
    const t = i / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    k.beam(c * 0.165, 0.05, s * 0.165, c * 0.255, 0.25, s * 0.255, 0.016, TIN); k.beam(c * 0.255, 0.285, s * 0.255, c * 0.175, 0.545, s * 0.175, 0.016, TIN);
  }
  k.beam(0, 0.81, 0, 0, 0.9, 0, 0.018, BRASS);
  // (its ring)
  for (let i = 0; i < 6; i++) { const t = i / 6 * Math.PI * 2, u = (i + 1) / 6 * Math.PI * 2; k.beam(Math.cos(t) * 0.05, 0.95 + Math.sin(t) * 0.05, 0, Math.cos(u) * 0.05, 0.95 + Math.sin(u) * 0.05, 0, 0.014, BRASS); }
}

/** A crescent lying back a little, its middle at (x, y), `r` across half, in the plane z = 0; a star in its arms. */
export function crescent(k: Kit, x: number, y: number, r: number, line: string, fill: string, lean = 0.5, star = true): void {
  const N = 14, from = lean + 0.62, sweep = Math.PI * 2 - 1.24, off = r * 0.36, r2 = r * 0.79, thick = Math.max(0.035, r * 0.055);
  const out = (i: number): [number, number] => { const a = from + sweep * i / N; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; };
  // (the inner edge: a smaller circle set over towards the opening, met at the same two horns)
  const cx = x + Math.cos(lean) * off, cy = y + Math.sin(lean) * off, [hx, hy] = out(0), h0 = (Math.atan2(hy - cy, hx - cx) - lean + Math.PI * 4) % (Math.PI * 2), inner = (i: number): [number, number] => { const a = lean + h0 + (Math.PI * 2 - 2 * h0) * i / N, q = i === 0 || i === N ? Math.hypot(hx - cx, hy - cy) : r2; return [cx + Math.cos(a) * q, cy + Math.sin(a) * q]; };
  for (let i = 0; i < N; i++) {
    const [ax, ay] = out(i), [bx, by] = out(i + 1), [cx2, cy2] = inner(i + 1), [dx, dy] = inner(i);
    k.quad([ax, ay, 0], [bx, by, 0], [cx2, cy2, 0], [dx, dy, 0], fill, { night: 0.2, both: true });
    // (a net of light across it)
    if (i && r > 0.5) k.beam(ax, ay, 0, dx, dy, 0, thick * 0.4, line, { night: 0.7 });
    if (r > 0.9 && i > 0 && i < N - 1) k.beam((ax + dx) / 2, (ay + dy) / 2, 0, (bx + cx2) / 2, (by + cy2) / 2, 0, thick * 0.4, line, { night: 0.7 });
    k.beam(ax, ay, 0, bx, by, 0, thick, line, { night: 1 }); k.beam(dx, dy, 0, cx2, cy2, 0, thick * 0.8, line, { night: 1 });
  }
  if (!star) return;
  const sx = x + Math.cos(lean) * r * 0.5, sy = y + Math.sin(lean) * r * 0.5, at = (i: number): [number, number] => { const a = Math.PI / 2 + i * Math.PI / 5, q = r * (i % 2 ? 0.13 : 0.3); return [sx + Math.cos(a) * q, sy + Math.sin(a) * q]; };
  for (let i = 0; i < 10; i++) { const [ax, ay] = at(i), [bx, by] = at(i + 1); k.beam(ax, ay, 0, bx, by, 0, thick * 0.8, PALE, { night: 1 }); k.tri([sx, sy, 0], [ax, ay, 0], [bx, by, 0], fill, { night: 0.35, both: true }); }
}

/** nothing of an arch hangs lower than this over the road, m (a lorry's 4.5) */
export const HEADROOM = 5.5;
const SPRING = 6.1;
/** An arch's line: how high it is at `u` (−1 at one foot … 1 at the other), over its spring. */
function lineOf(way: number, w: number): (u: number) => number {
  const R = Math.min(5.2, Math.max(1.7, w * 0.17));
  switch (way) {
    // pointed; low and round; drawn up to a tip (ogee); three lobes
    case 0: return u => R * (1 - Math.abs(u) ** 1.55) ** 0.72;
    case 1: return u => R * 0.62 * (1 - u * u) + 0.5 * (1 - u ** 8);
    case 2: return u => { const t = 1 - Math.abs(u); return R * (0.72 * Math.sin(t * Math.PI / 2) + 0.34 * t ** 7); };
    default: return u => R * (0.55 * (1 - Math.abs(u) ** 3) + 0.3 * Math.abs(Math.cos(u * Math.PI * 1.5)) * (1 - u ** 10));
  }
}

/** An arch from foot to foot `w` m apart, the road's middle at the origin, across x; `look`: which (0 … 999). */
export function arch(k: Kit, w: number, look: number): void {
  const way = look % 4, [a, b, line] = HUES[Math.floor(look / 4) % HUES.length]!, hang = Math.floor(look / 20) % 3, h = w / 2, f = lineOf(way, w), deep = 0.5;
  const y = (u: number) => SPRING + f(Math.max(-1, Math.min(1, u))), n = Math.max(12, Math.round(w / 1.25) & ~1);
  // the posts: a footing, a lattice of two uprights, a cap with a little lantern on it
  for (const s of [-1, 1]) {
    const x = s * h;
    k.box(x, -0.12, 0, 0.5, 0.62, 0.5, POST, { sat: true }); k.box(x, 0.5, 0, 0.58, 0.07, 0.58, BRASS);
    for (const d of [-0.16, 0.16]) { k.beam(x + d, 0.55, 0, x + d, SPRING + 0.05, 0, 0.075, TIN); k.beam(x + d, 1.1, 0.045, x + d, SPRING, 0.045, 0.03, line, { night: 0.9 }); }
    for (let i = 0; i < 6; i++) { const y0 = 0.8 + i * 0.88, t = i % 2 ? 1 : -1; k.beam(x - 0.16 * t, y0, 0, x + 0.16 * t, y0 + 0.88, 0, 0.04, TIN); }
    k.box(x, SPRING, 0, 0.5, 0.1, 0.3, BRASS);
    k.place(x + s * 0.02, SPRING + 0.1, 0, 0, () => fanous(k, a, b), 0.9);
  }
  // the arch itself: two lines of light, and the lattice between them
  const at = (i: number, low: number): [number, number] => { const u = -1 + 2 * i / n; return [u * h * (1 - 0.34 / h) + 0, y(u) - low * deep * (0.55 + 0.45 * (1 - u * u))]; };
  for (let i = 0; i < n; i++) {
    const [ax, ay] = at(i, 0), [bx, by] = at(i + 1, 0), [cx, cy] = at(i, 1), [dx, dy] = at(i + 1, 1);
    k.beam(ax, ay, 0, bx, by, 0, 0.09, TIN); k.beam(ax, ay + 0.06, 0, bx, by + 0.06, 0, 0.055, WARM, { night: 1 });
    k.beam(cx, cy, 0, dx, dy, 0, 0.07, TIN); k.beam(cx, cy - 0.05, 0, dx, dy - 0.05, 0, 0.045, line, { night: 1 });
    if (i % 2) k.beam(ax, ay, 0, dx, dy, 0, 0.04, a, { night: 0.5 }); else k.beam(cx, cy, 0, bx, by, 0, 0.04, a, { night: 0.5 });
  }
  // what hangs in it: in the middle a crescent and its star, or the great lantern; to its sides smaller lanterns, never two alike side by side
  const top = y(0) - deep, big = Math.min(1.75, (top - HEADROOM) / 2.15), lit = (u: number, size: number, i: number): void => {
    const from = y(u) - deep * (0.55 + 0.45 * (1 - u * u)), s = Math.min(size, (from - HEADROOM) * 0.86);
    if (s < 0.4) return;
    const drop = Math.max(0.12, Math.min(0.45, from - s - HEADROOM));
    k.beam(u * h, from, 0, u * h, from - drop, 0, 0.02, TIN);
    k.place(u * h, from - drop - s, 0, 0, () => (i % 2 ? fanous(k, b, a) : fanous(k, a, b, 8)), s);
  };
  if (hang !== 1 && big > 0.45) { k.beam(0, top, 0, 0, top - 0.25, 0, 0.03, TIN); crescent(k, 0, top - 0.2 - big, big, WARM, a, look % 7 < 4 ? 0.55 : Math.PI - 0.55); } else lit(0, 2.1, 0);
  const side = w < 12 ? 1 : w < 22 ? 2 : 3;
  for (let i = 1; i <= side; i++) for (const s of [-1, 1]) {
    const u = s * (0.16 + i * 0.68 / (side + 0.4));
    if (hang === 2 && i === 1) { const from = y(u) - deep, r = Math.min(0.62, (from - HEADROOM) / 2.4); if (r > 0.25) { k.beam(u * h, from, 0, u * h, from - 0.2, 0, 0.02, TIN); crescent(k, u * h, from - 0.18 - r, r, line, b, s > 0 ? 0.55 : Math.PI - 0.55, false); } }
    else lit(u, 1.25 - i * 0.16, i + (hang ? 0 : 1));
  }
  // (at the tip)
  if (way !== 1) crescent(k, 0, y(0) + 0.62, 0.42, PALE, WARM, Math.PI / 2, false);
}

/** a balcony's lantern, hung out from its rail on a hook: the rail's top at the origin, out over the street +z */
export function railLantern(k: Kit, hue: number): void {
  const [a, b] = HUES[hue]!;
  k.beam(0, 0.02, -0.03, 0, 0.02, 0.2, 0.014, TIN); k.beam(0, -0.12, 0.0, 0, 0.02, 0.17, 0.01, TIN);
  k.place(0, -0.44, 0.19, 0, () => fanous(k, a, b), 0.45);
}
/** a lit crescent on a balcony's rail, its face to the street +z, the rail's top at the origin */
export function railCrescent(k: Kit): void { k.place(0, -0.46, 0.07, 0, () => crescent(k, 0, 0, 0.36, WARM, "#ffb347")); }

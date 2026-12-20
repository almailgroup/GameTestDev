import { Kit, rng, type Shape } from "../Kit";

/**
 * Where Kuwait lives and is governed: the walled suburban villa with its mazalla and diwaniya, the
 * neighbourhood mosque, the pocket park, the corner baqala, the electrical substation, the
 * Hawalli / Salmiya apartment block over its row of shops, the brutalist ministry and the glass
 * tower of Sharq. Every piece fills a lot centred on the origin, with the street along +z.
 */

type Face = 0 | 1 | 2 | 3;
type V3 = [number, number, number];
type Rand = () => number;

const GLASS = "#3e4b57", WARM = "#a39678", COOL = "#8598a6", METAL = "#aab0b4", TANK = "#f3f1e8", ROOF = "#cbc2ae";
const PALM = "#5f7d45", PALM2 = "#6f8a4e", TRUNK = "#8a6f4d", LAMP = "#ffe2a8", STEEL = "#5a6066";

const pick = <T>(r: Rand, list: readonly T[]): T => list[Math.floor(r() * list.length)]!;
const rgb = (c: string): number[] => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
/** a colour part of the way from one to another */
const mix = (a: string, b: string, t: number): string => {
  const p = rgb(a), q = rgb(b);
  return "#" + p.map((v, i) => Math.max(0, Math.min(255, Math.round(v + (q[i]! - v) * t))).toString(16).padStart(2, "0")).join("");
};
/** a colour darkened (1: as it is) */
const shade = (c: string, f: number): string => mix("#000000", c, f);

// ---- plain shapes ----------------------------------------------------------------------------------

/** A box without its underside (most things stand on something); `top` colours the lid. */
function hull(k: Kit, x: number, y: number, z: number, w: number, h: number, d: number, col: string, top: string = col, o?: Shape): void {
  ring(k, x, y, z, w, h, d, col, o);
  flat(k, x, y + h, z, w, d, top, o);
}

/** The four upright sides of a box. */
function ring(k: Kit, x: number, y: number, z: number, w: number, h: number, d: number, col: string, o?: Shape): void {
  const x0 = x - w / 2, x1 = x + w / 2, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2;
  k.quad([x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], col, o);
  k.quad([x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0], col, o);
  k.quad([x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1], col, o);
  k.quad([x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0], col, o);
}

/** A level face looking up. */
function flat(k: Kit, x: number, y: number, z: number, w: number, d: number, col: string, o?: Shape & { both?: boolean }): void {
  k.quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2], col, o);
}

/** which way a side looks along its own axis: sides are 0 +z, 1 +x, 2 -z, 3 -x */
const out = (f: Face): number => (f < 2 ? 1 : -1);

/** a point on a side: `a` along the wall, `off` the wall's plane, (u, v) right and up as seen from outside */
function at(f: Face, a: number, y: number, off: number, u: number, v: number): V3 {
  const h = a + (f === 0 || f === 3 ? u : -u);
  return f % 2 === 0 ? [h, y + v, off] : [off, y + v, h];
}

/** An upright rectangle lying on a side of a building (a window, a door, a band of stone). */
function pane(k: Kit, f: Face, a: number, y: number, off: number, w: number, h: number, col: string, o?: Shape): void {
  k.quad(at(f, a, y, off, -w / 2, 0), at(f, a, y, off, w / 2, 0), at(f, a, y, off, w / 2, h), at(f, a, y, off, -w / 2, h), col, o);
}

/** The same with an arched head: `rise` its height (half the width: a round arch), `point` sharpens it. */
function arch(k: Kit, f: Face, a: number, y: number, off: number, w: number, h: number, col: string, o?: Shape & { rise?: number; point?: number }): void {
  const r = w / 2, pt = o?.point ?? 0, rise = o?.rise ?? r, s = h - rise * (1 + pt);
  const fx: Shape = { night: o?.night, always: o?.always, gloss: o?.gloss };
  pane(k, f, a, y, off, w, s, col, fx);
  const p = (t: number): V3 => at(f, a, y, off, Math.cos(t) * r, s + Math.sin(t) * rise * (1 + pt * Math.sin(t)));
  for (let i = 0; i < 4; i++) k.tri(at(f, a, y, off, 0, s), p(i * Math.PI / 4), p((i + 1) * Math.PI / 4), col, fx);
}

/** Builds on a side of a box: inside, x runs along the wall and +z points out of it. */
function onFace(k: Kit, f: Face, mid: number, off: number, build: () => void): void {
  k.place(f % 2 === 0 ? mid : off, 0, f % 2 === 0 ? off : mid, [0, Math.PI / 2, Math.PI, -Math.PI / 2][f]!, build);
}

/** A fin standing out of the wall of the frame it's built in (its face and two cheeks). */
function fin(k: Kit, x: number, y: number, wid: number, h: number, dep: number, col: string): void {
  pane(k, 0, x, y, dep, wid, h, col);
  pane(k, 1, dep / 2, y, x + wid / 2, dep, h, col);
  pane(k, 3, dep / 2, y, x - wid / 2, dep, h, col);
}

/** A shelf standing out of the wall of the frame it's built in (its edge, top and underside). */
function shelf(k: Kit, x: number, y: number, wid: number, th: number, dep: number, col: string): void {
  pane(k, 0, x, y, dep, wid, th, col);
  k.quad([x - wid / 2, y + th, dep], [x + wid / 2, y + th, dep], [x + wid / 2, y + th, 0], [x - wid / 2, y + th, 0], col);
  k.quad([x - wid / 2, y, 0], [x + wid / 2, y, 0], [x + wid / 2, y, dep], [x - wid / 2, y, dep], shade(col, 0.8));
}

/** A row of windows along one side of a building, some of them lit after dark. */
function winRow(k: Kit, f: Face, a0: number, a1: number, y: number, off: number, n: number, ww: number, wh: number, r: Rand,
  o: { frame?: string; lit?: number; arched?: number; screen?: string; glass?: string } = {}): void {
  const e = out(f);
  for (let i = 0; i < n; i++) {
    const a = a0 + (i + 0.5) * (a1 - a0) / n, on = !o.screen && r() < (o.lit ?? 0.4);
    const col = o.screen ?? (on ? (r() < 0.75 ? WARM : COOL) : o.glass ?? GLASS);
    const fx: Shape | undefined = o.screen ? undefined : on ? { night: 0.85 } : { gloss: 0.8 };
    if (o.arched !== undefined) {
      if (o.frame) arch(k, f, a, y - 0.15, off + e * 0.07, ww + 0.3, wh + 0.3, o.frame, { point: o.arched });
      arch(k, f, a, y, off + e * 0.14, ww, wh, col, { ...fx, point: o.arched });
    } else {
      if (o.frame) pane(k, f, a, y - 0.12, off + e * 0.07, ww + 0.24, wh + 0.24, o.frame);
      pane(k, f, a, y, off + e * 0.14, ww, wh, col, fx);
    }
  }
}

// ---- small things shared by the pieces --------------------------------------------------------------

/** A white fibreglass water tank, upright (or lying on a cradle). */
function tank(k: Kit, x: number, y: number, z: number, r: number, h: number, lying = false): void {
  if (lying) {
    k.cyl(x - h / 2, y + r + 0.15, z, r, h, TANK, { seg: 6, axis: "x", smooth: true });
    return;
  }
  k.prop("tank", x, y, z, 0, [r * 2, h + r * 0.3, r * 2], 0, () => {
    k.cyl(x, y, z, r, h, TANK, { seg: 6, caps: false, smooth: true });
    k.cyl(x, y + h, z, r, r * 0.3, shade(TANK, 0.93), { seg: 6, top: 0, caps: false });
  });
}

/** A satellite dish on a short mast, looking along +z of its turn. */
function dish(k: Kit, x: number, y: number, z: number, r: number, yaw: number): void {
  k.place(x, y, z, yaw, () => k.prop("dish", 0, 0, 0, 0, 0.8 + r, 0, () => {
    k.quad([-0.04, 0, 0], [0.04, 0, 0], [0.04, 0.7, 0], [-0.04, 0.7, 0], STEEL, { both: true });
    const c = Math.cos(0.7), s = Math.sin(0.7);
    const p = (i: number): V3 => { const a = i * Math.PI / 3, u = Math.cos(a) * r, v = Math.sin(a) * r; return [u, 0.75 + v * c, 0.1 - v * s]; };
    for (let i = 1; i < 5; i++) k.tri(p(0), p(i), p(i + 1), "#dcdcd6", { both: true });
  }));
}

/** A split-unit AC condenser standing on a roof or the ground. */
function ac(k: Kit, x: number, y: number, z: number, yaw = 0): void {
  k.place(x, y, z, yaw, () => k.prop("ac", 0, 0, 0, 0, [0.85, 0.6, 0.34], 0, () => {
    hull(k, 0, 0, 0, 0.85, 0.6, 0.34, "#e3e1d8");
    pane(k, 0, -0.12, 0.08, 0.18, 0.46, 0.46, "#4b5055");
  }));
}

/** A condenser bracketed to a wall, with the stain its drip leaves below (built on a side, see `onFace`). */
function wallAc(k: Kit, x: number, y: number, stain: string, drop: number): void {
  const w = 0.8, h = 0.55, d = 0.32, col = "#e3e1d8";
  k.prop("ac", x, y, d / 2, 0, [w, h, d], 0, () => {
    pane(k, 0, x, y, d, w, h, col);
    pane(k, 1, d / 2, y, x + w / 2, d, h, col);
    pane(k, 3, d / 2, y, x - w / 2, d, h, col);
    k.quad([x - w / 2, y + h, d], [x + w / 2, y + h, d], [x + w / 2, y + h, 0], [x - w / 2, y + h, 0], col);
  });
  if (drop > 0.3) pane(k, 0, x + 0.2, y - drop, 0.05, 0.22, drop, stain);
}

/** A date palm. Its trunk and four fronds are drawn at `lod`, the rest of the crown from level 1. */
function palm(k: Kit, x: number, z: number, h: number, r: Rand, lod: 0 | 1 | 2): void {
  k.tree("date", x, z, h, lod, () => palmShape(k, x, z, h, r, lod));
}

function palmShape(k: Kit, x: number, z: number, h: number, r: Rand, lod: 0 | 1 | 2): void {
  k.lod(lod);
  k.cyl(x, 0, z, 0.24, h, TRUNK, { seg: 4, top: 0.16, caps: false });
  const turn = r() * Math.PI, n = 8;
  for (let i = 0; i < n; i++) {
    if (i === n / 2) k.lod(lod === 0 ? 1 : lod);
    // (every other frond first, so the far silhouette is even)
    const a = turn + (i < n / 2 ? i * 2 : (i - n / 2) * 2 + 1) * Math.PI * 2 / n, c = Math.cos(a), s = Math.sin(a), up = i < n / 2 ? 0.6 : 0.95, len = i < n / 2 ? 2.7 : 2.2;
    k.quad([x, h - 0.1, z], [x + c * len * 0.5 + s * 0.42, h + up, z + s * len * 0.5 - c * 0.42], [x + c * len, h - 0.75 + up * 0.5, z + s * len],
      [x + c * len * 0.5 - s * 0.42, h + up, z + s * len * 0.5 + c * 0.42], i % 2 ? PALM : PALM2, { both: true });
  }
}

/** A small palm in a terracotta pot. */
function potPalm(k: Kit, x: number, z: number, r: Rand): void {
  k.cyl(x, 0, z, 0.24, 0.5, "#b0704c", { seg: 6, top: 0.33, caps: false });
  const turn = r() * 6;
  for (let i = 0; i < 5; i++) {
    const a = turn + i * 1.257, c = Math.cos(a), s = Math.sin(a);
    k.tri([x, 0.45, z], [x + c * 0.3 + s * 0.16, 1.6, z + s * 0.3 - c * 0.16], [x + c * 0.62, 1.15, z + s * 0.62], i % 2 ? PALM : PALM2, { both: true });
  }
}

/** A lamp on a post. */
function lampPost(k: Kit, x: number, z: number, h: number): void {
  k.cyl(x, 0, z, 0.07, h, STEEL, { seg: 4, caps: false });
  hull(k, x, h, z, 0.42, 0.26, 0.42, LAMP, "#3a3d42", { night: 1 });
}

/** A crescent on a rod, for a dome or a minaret. */
function crescent(k: Kit, x: number, y: number, z: number, s: number): void {
  const gold = "#d4af37", cy = y + 1.25 * s, R = 0.42 * s;
  k.cyl(x, y, z, 0.05 * s, 0.85 * s, gold, { seg: 4, caps: false, gloss: 0.6 });
  const p = (i: number, inner: boolean): V3 => {
    const a = (150 + i * 60) * Math.PI / 180, t = inner ? 1 - 0.5 * Math.sin(Math.PI * i / 4) : 1;
    return [x + Math.cos(a) * R * t, cy + Math.sin(a) * R * t + (inner ? 0.12 * s * Math.sin(Math.PI * i / 4) : 0), z];
  };
  for (let i = 0; i < 4; i++) k.quad(p(i, false), p(i + 1, false), p(i + 1, true), p(i, true), gold, { both: true, gloss: 0.6 });
}

/** A sabeel: the stainless water cooler left out for passers-by. */
function cooler(k: Kit, x: number, z: number, yaw: number): void {
  k.place(x, 0, z, yaw, () => {
    hull(k, 0, 0, 0, 0.75, 1.25, 0.5, "#c9ced2", "#c9ced2", { gloss: 0.7 });
    pane(k, 0, 0, 0.72, 0.26, 0.55, 0.3, "#3b4046");
    k.sign(0, 1.3, 0.1, 0.9, 0.3, { ar: "ماء سبيل", en: "Sabeel Water", style: "street" });
  });
}

/** A park bench. */
function bench(k: Kit, x: number, z: number, yaw: number): void {
  k.place(x, 0, z, yaw, () => {
    const wood = "#8a6a48";
    k.box(0, 0.4, 0, 1.6, 0.07, 0.45, wood);
    k.quad([-0.8, 0.52, -0.2], [0.8, 0.52, -0.2], [0.8, 0.95, -0.3], [-0.8, 0.95, -0.3], wood, { both: true });
    for (const s of [-0.65, 0.65]) k.quad([s, 0, 0.2], [s, 0, -0.22], [s, 0.4, -0.22], [s, 0.4, 0.2], STEEL, { both: true });
    k.solid(0, 0, 1.6, 0.5, 0, 0.47);
  });
}

/** A diamond-shaped stud or scroll, facing +z. */
function diamond(k: Kit, x: number, y: number, z: number, s: number, col: string): void {
  k.quad([x - s, y, z], [x, y - s * 1.4, z], [x + s, y, z], [x, y + s * 1.4, z], col);
}

/** Kuwait's flag, flying from (x, y, z) towards +x. */
function flag(k: Kit, x: number, y: number, z: number, len: number): void {
  const h = len / 2, t = len / 4, o = { both: true };
  k.quad([x, y, z], [x + t, y + h / 3, z], [x + t, y + 2 * h / 3, z], [x, y + h, z], "#111111", o);
  k.quad([x + t, y + 2 * h / 3, z], [x + len, y + 2 * h / 3, z], [x + len, y + h, z], [x, y + h, z], "#0a7a3e", o);
  k.quad([x + t, y + h / 3, z], [x + len, y + h / 3, z], [x + len, y + 2 * h / 3, z], [x + t, y + 2 * h / 3, z], "#f4f4f0", o);
  k.quad([x, y, z], [x + len, y, z], [x + len, y + h / 3, z], [x + t, y + h / 3, z], "#c8152b", o);
}

// ---- the villa ----------------------------------------------------------------------------------------

const VILLA_PAL = [
  { body: "#efe6d2", trim: "#d9cdb2", accent: "#b89a6e", wall: "#e9dfc8" },
  { body: "#dcc9a3", trim: "#c4ae84", accent: "#8f6f4c", wall: "#d8c8a8" },
  { body: "#c98a63", trim: "#efe6d2", accent: "#a2644a", wall: "#dcc0a2" },
  { body: "#f1ece0", trim: "#d8d0bf", accent: "#9c958a", wall: "#ece6d8" },
  { body: "#d8c8a8", trim: "#f1ece0", accent: "#7d5a44", wall: "#d2c2a0" },
  { body: "#e6d3b8", trim: "#b9744f", accent: "#b9744f", wall: "#e2d2b6" },
] as const;
const GATES = [
  { leaf: "#1d1d1f", gold: "#c9a24a", kind: 0 },
  { leaf: "#5a3b26", gold: "#d1ad5a", kind: 1 },
  { leaf: "#ece6d6", gold: "#b8923e", kind: 0 },
  { leaf: "#24382c", gold: "#c9a24a", kind: 1 },
] as const;
const SHADES = ["#e8e0cc", "#b7c4c9", "#c9b190", "#6d8576", "#a9b7c4"] as const;

/**
 * A Kuwaiti suburban villa behind its high wall: two or three storeys of stepped boxes (four
 * looks: modern, neo-classical, twin-block, arched with a round tower), a stair tower with a
 * rooftop room, an ornate vehicle gate and a pedestrian gate on the street, a mazalla for the
 * cars, and for about one in three a diwaniya on the front corner with its own street door.
 * Lot 16–24 m wide, 20–30 m deep; the wall stands 1 m back from the street edge.
 */
export function villa(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed), P = pick(r, VILLA_PAL), G = pick(r, GATES);
  const sx = r() < 0.5 ? 1 : -1, nf = r() < 0.45 ? 3 : 2, style = Math.floor(r() * 4), diw = r() < 0.34;
  const H = 2.4 + r() * 0.6, T = 0.25, SH = 3.4;
  const zo = d / 2 - 1, zw = zo - T / 2, xs = w / 2 - 0.03 - T / 2, zb = -d / 2 + 0.03 + T / 2, zm = (zo + zb - T / 2) / 2, sl = zo - zb + T / 2;

  // the privacy wall
  k.lod(0);
  hull(k, 0, 0, zw, w - 0.06 - 2 * T, H, T, P.wall);
  hull(k, 0, 0, zb, w - 0.06 - 2 * T, H, T, P.wall);
  for (const s of [-1, 1]) hull(k, s * xs, 0, zm, T, H, sl, P.wall);
  k.solid(0, zw, w - 0.06, T, 0, H);
  k.solid(0, zb, w - 0.06, T, 0, H);
  k.solid(-xs, zm, T, sl, 0, H);
  k.solid(xs, zm, T, sl, 0, H);

  // the house
  const sb = 1.5 + r() * 0.5, hw = w - 2 * (sb + T + 0.03), zf = d / 2 - 6.6 - r() * 0.6, z0 = zb + T / 2 + 1.3 + r() * 0.5, hd = zf - z0, hz = (zf + z0) / 2;
  const top = nf * SH + 0.9, low = 2 * SH + 0.9, dim = shade(P.body, 0.5);
  const caps: number[][] = [];
  const block = (x: number, z: number, bw: number, bd: number, y0: number, y1: number, solid = true): void => {
    k.lod(0);
    hull(k, x, y0, z, bw, y1 - y0, bd, P.body, ROOF);
    caps.push([x, z, bw, bd, y1]);
    if (solid) k.solid(x, z, bw, bd, y0, y1);
  };
  const wins = (a0: number, a1: number, z: number, f0: number, f1: number, n: number, screen = false): void => {
    k.lod(1);
    for (let f = f0; f < f1; f++) winRow(k, 0, a0, a1, f * SH + 0.95, z, n, 0.9, 2, r, { frame: P.trim, lit: 0.45, screen: screen && f > 0 ? "#7a5536" : undefined });
  };
  let tx = sx * (hw / 2 - 1.9), tz = zf - 1.6, ttop = top + 2.7, ex = 0, ez = zf, porch = true, fl = nf, fr = nf;
  let deck = [0, hz, hw - 2, hd - 2, top];

  if (style === 0) {
    // modern: a two-storey box, a set-back penthouse, the stair tower proud of the front
    const px = -sx * hw * 0.18, pw = hw * 0.62, pd = hd * 0.74, pz = hz - hd * 0.1;
    block(0, hz, hw, hd, 0, low);
    if (nf === 3) block(px, pz, pw, pd, low, top);
    block(tx, tz, 3.6, 4.4, 0, ttop, false);
    deck = nf === 3 ? [px, pz, pw - 1.4, pd - 1.4, top] : [px, hz, pw - 0.6, hd - 2, low];
    fl = fr = 2;
    const a0 = sx > 0 ? -hw / 2 : tx + 1.8, a1 = sx > 0 ? tx - 1.8 : hw / 2, aw = a1 - a0, bw = aw * 0.56, bx = sx > 0 ? a0 + bw / 2 + 0.4 : a1 - bw / 2 - 0.4;
    ex = tx - sx * 3.4;
    k.lod(1);
    k.box(bx, SH + 0.25, zf + 0.45, bw, SH - 0.2, 0.9, P.accent);
    pane(k, 0, bx, SH + 0.95, zf + 1.02, bw - 1.2, 1.9, r() < 0.5 ? WARM : GLASS, { night: 0.6, gloss: 0.6 });
    pane(k, 0, tx, 1.3, zf + 0.72, 1, ttop - 3, r() < 0.6 ? WARM : GLASS, { night: 0.5, gloss: 0.6 });
    pane(k, 0, (a0 + a1) / 2, 0, zf + 0.07, aw, 0.9, P.accent);
    wins(bx - bw / 2, bx + bw / 2, zf, 0, 1, 2);
    wins(ex - 1, ex + 1, zf, 1, 2, 1);
    if (nf === 3) wins(px - pw / 2, px + pw / 2, pz + pd / 2, 2, 3, 3);
  } else if (style === 1) {
    // neo-classical: one block, a columned portico under a pediment, the stair tower at the back
    const pw = Math.min(7, hw * 0.5), py = 2 * SH - 0.5, side = Math.max(1, Math.floor((hw - pw) / 2 / 2.3));
    block(0, hz, hw, hd, 0, top);
    tx = sx * (hw / 2 - 2); tz = z0 + 2.4;
    block(tx, tz, 3.8, 4.6, 0, ttop, false);
    k.box(0, py, zf + 1.05, pw, 0.9, 2.1, P.trim);
    k.roof(0, py + 0.9, zf + 1.05, pw, 1.3, 2.1, P.trim, { gable: P.body });
    k.lod(1);
    for (const i of [-1.5, -0.5, 0.5, 1.5]) k.cyl(i * (pw - 0.9) / 3, 0.3, zf + 1.7, 0.27, py - 0.3, P.trim, { seg: 6, caps: false });
    hull(k, 0, 0, zf + 1.15, pw, 0.3, 2.3, P.trim);
    pane(k, 0, 0, top - 1.35, zf + 0.07, hw, 0.35, P.trim);
    wins(-hw / 2, -pw / 2, zf, 0, nf, side);
    wins(pw / 2, hw / 2, zf, 0, nf, side);
    wins(-1.1, 1.1, zf, 1, nf, 1);
    porch = false;
    deck = [-sx * 1.9, hz + 1.2, hw - 6, hd - 4.5, top];
  } else if (style === 2) {
    // twin blocks: a tall one forward, a lower one set back, the stair tower in the corner between
    const lw = hw * 0.56, rw = hw - lw, xl = -sx * (hw - lw) / 2, xr = sx * (hw - rw) / 2, lt = nf === 3 ? top : low + 1.1, xi = xl + sx * lw / 2;
    block(xl, hz, lw, hd, 0, lt);
    block(xr, hz - 1.2, rw, hd - 2.4, 0, low);
    tx = xi + sx * 1.7; tz = zf - 3; ttop = lt + 2.7;
    block(tx, tz, 3.4, 4, 0, ttop);
    ex = tx; ez = zf - 1;
    if (sx > 0) fr = 2; else fl = 2;
    deck = [xl, hz, lw - 1.6, hd - 2.5, lt];
    k.lod(1);
    pane(k, 0, xi - sx * 0.6, 0, zf + 0.07, 1.2, lt, P.accent);
    pane(k, 0, tx, 3.3, ez + 0.12, 1, ttop - 4.6, r() < 0.6 ? WARM : GLASS, { night: 0.5, gloss: 0.6 });
    const l0 = sx > 0 ? xl - lw / 2 : xl - lw / 2 + 1.3, l1 = sx > 0 ? xl + lw / 2 - 1.3 : xl + lw / 2;
    wins(l0, l1, zf, 0, nf, Math.max(2, Math.floor((lw - 1.3) / 2.4)), r() < 0.5);
    const free = rw - 3.4;
    if (free > 1.6) wins(sx > 0 ? tx + 1.7 : -hw / 2, sx > 0 ? hw / 2 : tx - 1.7, zf - 2.4, 0, 2, Math.max(1, Math.floor(free / 2.4)));
  } else {
    // arched: one block around a tall pointed iwan, a round corner tower under a tiled cone
    block(0, hz, hw, hd, 0, top);
    tx = sx * (hw / 2 - 0.9); tz = zf - 0.9; ttop = top + 1.4;
    k.cyl(tx, 0, tz, 2.1, ttop, P.body, { seg: 8, caps: false, smooth: true });
    k.cyl(tx, ttop, tz, 2.4, 1.9, P.accent, { seg: 8, top: 0, caps: false });
    k.lod(1);
    arch(k, 0, 0, 0, zf + 0.06, 5, 2 * SH, P.trim, { point: 0.25 });
    arch(k, 0, 0, 0, zf + 0.1, 4.2, 2 * SH - 0.5, dim, { point: 0.25 });
    pane(k, 0, 0, SH + 0.6, zf + 0.16, 1.6, 1.6, "#7a5536");
    const far = hw / 2 - 2.9, near = far - 3.4;
    if (far > 1.6) wins(sx > 0 ? -hw / 2 : 2.9, sx > 0 ? -2.9 : hw / 2, zf, 0, nf, Math.max(1, Math.floor(far / 2.3)), true);
    if (near > 1.6) wins(sx > 0 ? 2.9 : -2.9 - near, sx > 0 ? 2.9 + near : -2.9, zf, 0, nf, Math.max(1, Math.floor(near / 2.3)), true);
    if (nf === 3) wins(-2.4, 2.4, zf, 2, 3, 2);
    porch = false;
    deck = [-sx * 1.6, hz - 0.8, hw - 5.5, hd - 4, top];
  }

  // copings, the windows of the sides and the back
  k.lod(1);
  for (const [x, z, bw, bd, y] of caps as [number, number, number, number, number][]) ring(k, x, y - 0.3, z, bw + 0.16, 0.3, bd + 0.16, P.trim);
  for (let f = 1; f < Math.max(fl, fr); f++) {
    const n = Math.max(2, Math.floor(hd / 4.2)), y = f * SH + 1.1;
    if (f < fl) winRow(k, 3, z0 + 1, zf - 3, y, -hw / 2, n, 0.9, 1.6, r);
    if (f < fr) winRow(k, 1, z0 + 1, zf - 3, y, hw / 2, n, 0.9, 1.6, r);
    if (f < Math.min(fl, fr)) winRow(k, 2, -hw / 2 + 1, hw / 2 - 1, y, z0, Math.max(2, Math.floor(hw / 4.5)), 0.9, 1.6, r);
  }

  // the entrance
  if (porch) {
    k.box(ex, 2.9, ez + 0.95, 3.4, 0.3, 1.9, P.trim);
    for (const s of [-1.45, 1.45]) ring(k, ex + s, 0.15, ez + 1.6, 0.3, 2.75, 0.3, P.trim);
  }
  if (style !== 3) pane(k, 0, ex, 0.15, ez + (style === 2 ? 0.07 : 0.1), 2.6, 2.75, dim);
  pane(k, 0, ex, 0.15, ez + 0.17, 1.5, 2.35, "#6b4426");
  if (style !== 1) hull(k, ex, 0, ez + 1, 3.4, 0.15, 2, ROOF);
  flat(k, 0, 0.02, d / 2 - 0.5, w, 1, "#bfb5a2");
  k.lod(2);
  pane(k, 0, ex, 0.15, ez + 0.2, 0.04, 2.35, "#2e1c10");
  for (const s of [-0.12, 0.12]) pane(k, 0, ex + s, 1.05, ez + 0.2, 0.05, 0.45, G.gold, { gloss: 0.6 });
  ring(k, ex, 2.6, ez + 0.2, 0.22, 0.22, 0.22, LAMP, { night: 1 });

  // the gates in the street wall: one for the cars, one for people
  const dwid = diw ? 5.2 + r() * 0.8 : 0, gw = 3.8 + r() * 0.5, gx = -sx * (w / 2 - 1.2 - gw / 2);
  const lo = -(w / 2 - 1.2 - gw) + 1.5, hi = diw ? w / 2 - dwid - 1.3 : w / 2 - 1.6, px = sx * Math.max(lo, Math.min(hi, sx * ex));
  const gate = (x: number, gwid: number, big: boolean): void => {
    k.lod(1);
    for (const s of [-1, 1]) hull(k, x + s * (gwid / 2 + 0.25), 0, zw, 0.5, H + 0.45, 0.5, P.trim);
    arch(k, 0, x, 0.06, zo + 0.06, gwid, H + (big ? 0.3 : 0.2), G.leaf, { rise: big ? 0.55 : 0.4 });
    k.lod(2);
    const z = zo + 0.11, hh = H - 0.35, g = G.gold, n = big ? 3 : 1;
    pane(k, 0, x, 0.35, z, gwid - 0.2, 0.07, g);
    pane(k, 0, x, hh, z, gwid - 0.2, 0.07, g);
    if (big) pane(k, 0, x, 0.1, z, 0.06, H, G.kind ? g : "#0c0c0d");
    for (const s of big ? [-1, 1] : [0]) for (let i = 0; i < n; i++) {
      const cell = (big ? gwid / 2 - 0.2 : gwid - 0.3) / n, cx = x + s * gwid / 4 + (i - (n - 1) / 2) * cell;
      if (G.kind) pane(k, 0, cx, 0.6, z - 0.02, cell - 0.16, hh - 0.85, mix(G.leaf, "#ffffff", 0.12));
      else pane(k, 0, cx, 0.42, z, 0.05, hh - 0.42, g);
      diamond(k, cx, H * 0.5, z + 0.01, 0.13, g);
    }
    for (const s of [-1, 1]) ring(k, x + s * (gwid / 2 + 0.25), H + 0.45, zw, 0.24, 0.26, 0.24, LAMP, { night: 1 });
  };
  gate(gx, gw, true);
  gate(px, 1.2, false);
  potPalm(k, px - 1.25, zo + 0.38, r);
  potPalm(k, px + 1.25, zo + 0.38, r);
  // solar lights along the wall
  for (const s of [-1, 1]) ring(k, s * xs, H + 0.1, zo - 0.4 - r() * 2, 0.2, 0.22, 0.2, LAMP, { night: 1 });
  ring(k, (gx + px) / 2, H + 0.1, zw, 0.2, 0.22, 0.2, LAMP, { night: 1 });
  if (!diw) ring(k, sx * (w / 2 - 1.6), H + 0.1, zw, 0.2, 0.22, 0.2, LAMP, { night: 1 });

  // capping on the wall
  k.lod(1);
  hull(k, 0, H, zw, w - 0.06, 0.1, T + 0.12, P.trim);
  for (const s of [-1, 1]) {
    flat(k, s * (xs - 0.02), H + 0.1, zm, 0.34, sl, P.trim);
    pane(k, s > 0 ? 3 : 1, zm, H, s * (xs - 0.19), sl, 0.1, P.trim);
  }

  // the mazalla: a shade for the cars behind the gate, some reaching out over the wall
  const jut = r() < 0.4, cloth = pick(r, SHADES), cw = gw + 0.9, c0 = zf + 0.4, c1 = jut ? d / 2 - 0.1 : zo - T - 0.15, cy = H + (jut ? 0.75 : 0.45);
  for (const s of [-1, 1]) {
    ring(k, gx + s * cw / 2, 0, c0 + 0.3, 0.14, cy + 0.2, 0.14, "#e9e9e4");
    if (jut) k.beam(gx + s * cw / 2, cy + 0.2, c0 + 0.3, gx + s * cw / 2, cy, c1, 0.1, "#e9e9e4");
    else ring(k, gx + s * cw / 2, 0, c1 - 0.3, 0.14, cy, 0.14, "#e9e9e4");
  }
  for (let i = 0; i < 3; i++) {
    const x0 = gx - cw / 2 + i * cw / 3, x1 = x0 + cw / 3, y0 = cy + (i === 0 ? 0 : 0.4), y1 = cy + (i === 2 ? 0 : 0.4);
    k.quad([x0, y0, c1], [x1, y1, c1], [x1, y1 + 0.25, c0], [x0, y0 + 0.25, c0], i === 1 ? cloth : shade(cloth, 0.93), { both: true });
  }

  // the diwaniya: the men's reception room on the front corner, with its own door on the street
  if (diw) {
    const dd = zo + 0.06 - zf - 0.5, dz = zo + 0.06 - dd / 2, dx = sx * (w / 2 - 0.01 - dwid / 2), dh = 4, door = dx - sx * (dwid / 2 - 1.1), zd = zo + 0.06;
    k.lod(0);
    hull(k, dx, 0, dz, dwid, dh, dd, P.body, ROOF);
    k.solid(dx, dz, dwid, dd, 0, dh);
    k.lod(1);
    ring(k, dx, dh - 0.3, dz, dwid + 0.02, 0.3, dd + 0.04, P.trim);
    pane(k, 0, door, 0, zd + 0.07, 1.5, 2.6, P.trim);
    pane(k, 0, door, 0.1, zd + 0.14, 1.1, 2.3, "#6b4426");
    k.box(door, 2.75, zd + 0.42, 2.1, 0.14, 0.84, P.accent);
    winRow(k, 0, sx > 0 ? door + 1 : dx - dwid / 2 + 0.4, sx > 0 ? dx + dwid / 2 - 0.4 : door - 1, 0.95, zd, 3, 0.75, 1.9, r, { frame: P.trim, lit: 0.7 });
    k.lod(2);
    ac(k, dx - 0.7, dh, dz - 0.6, 0);
    ac(k, dx + 0.6, dh, dz - 0.6, 0);
    ring(k, door, 2.45, zd + 0.2, 0.2, 0.2, 0.2, LAMP, { night: 1 });
  } else if (r() < 0.65) {
    // a tree showing over the wall (close by, a garden tree: a frangipani, an orchid tree, a fig)
    k.tree("garden", sx * (w / 2 - 2.9), zo - 3, H + 2.9, 1, () => {
      k.lod(1);
      k.ball(sx * (w / 2 - 2.9), H + 1.1, zo - 3, 2.2, pick(r, ["#6f8a4e", "#5f7d45", "#7d8f55"]), { seg: 8, squash: 0.8 });
      ring(k, sx * (w / 2 - 2.9), 0, zo - 3, 0.3, H, 0.3, TRUNK);
    });
  }

  // on the roof: water tanks, dishes, condensers, a galvanised duct
  k.lod(2);
  const [rx, rz, rw, rd, ry] = deck as [number, number, number, number, number];
  const nt = 2 + (r() < 0.5 ? 1 : 0), lying = r() < 0.3;
  for (let i = 0; i < nt; i++) tank(k, rx - rw / 2 + 1 + i * (lying ? 2.2 : 1.6), ry, rz - rd / 2 + 1, 0.62, lying ? 1.8 : 1.35 + r() * 0.3, lying);
  if (style !== 3) tank(k, tx, ttop, tz, 0.6, 1.4);
  dish(k, rx + rw / 2 - 0.8, ry, rz + rd / 2 - 0.9, 0.55, r() * 2.4 - 1.2);
  dish(k, rx + rw / 2 - 2.3, ry, rz - 0.4, 0.45, r() * 2.4 - 1.2);
  for (let i = 0; i < 3; i++) ac(k, rx - rw / 2 + 0.9 + i * 1.15, ry, rz + rd / 2 - 0.7, 0);
  hull(k, rx + rw / 2 - 0.5, ry + 0.15, rz - rd / 4, 0.42, 0.38, rd * 0.4, METAL);
  hull(k, rx + rw / 2 - 0.5, ry, rz - rd * 0.45 + 0.25, 0.42, 0.95, 0.42, METAL);

  if (style === 3) k.solid(tx, tz, 3.6, 3.6, 0, ttop);
}

// ---- the neighbourhood mosque -------------------------------------------------------------------------

const MOSQUES = [
  { ar: "مسجد النور", en: "Al-Noor Mosque" },
  { ar: "مسجد الرحمة", en: "Al-Rahma Mosque" },
  { ar: "مسجد السلام", en: "Al-Salam Mosque" },
] as const;

/**
 * A small neighbourhood mosque on a lot of about 30 × 30 m: a domed prayer hall, one slender
 * minaret (18–28 m) with loudspeakers and a crescent, an ablution wing, a low wall with an open
 * gate, palms. Three looks by seed: white with a green dome and a pencil minaret; sand with a
 * turquoise dome and a square minaret; cream with a cream dome, corner domes and two balconies.
 * At night the dome and minaret are warmly lit, with a green neon ring on the minaret.
 */
export function neighbourhoodMosque(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed), v = Math.floor(r() * 3), sx = r() < 0.5 ? 1 : -1;
  const body = ["#f1ece0", "#e3d2ae", "#efe6d2"][v]!, trim = ["#3f8a63", "#3aa6a0", "#cdbb96"][v]!, domeCol = ["#3f8a63", "#3aa6a0", "#f4efe2"][v]!;
  const GLOW = "#ffd08a", NEON = "#19d45c", WH = 1.3, T = 0.25, xe = w / 2 - 0.3, ze = d / 2 - 0.3, gap = 4, seg = (2 * xe - gap) / 2;

  // the low wall, open at the gate
  k.lod(0);
  const wall = (x: number, z: number, ww: number, wd: number): void => { hull(k, x, 0, z, ww, WH, wd, body); k.solid(x, z, ww, wd, 0, WH); };
  wall(0, -ze, 2 * xe + T, T);
  wall(-xe, 0, T, 2 * ze - T);
  wall(xe, 0, T, 2 * ze - T);
  wall(-(gap + seg) / 2, ze, seg, T);
  wall((gap + seg) / 2, ze, seg, T);

  // the prayer hall and its dome
  const hw = Math.min(15, w * 0.5), hd = Math.min(15, d * 0.48), hh = 6.4, hz = -ze + 2.4 + hd / 2, zf = hz + hd / 2, dr = hw * 0.3, sq = [1, 1.14, 0.86][v]!;
  hull(k, 0, 0, hz, hw, hh, hd, body, ROOF);
  k.solid(0, hz, hw, hd, 0, hh);
  k.cyl(0, hh, hz, dr, 1.3, body, { seg: 8, caps: false, smooth: true });
  k.ball(0, hh + 1.3, hz, dr * 0.97, domeCol, { seg: 8, to: 0.5, squash: sq, night: 0.14 });
  hull(k, 0, 0, zf + 0.6, 5, hh + 1.1, 1.2, body, ROOF);

  // the ablution wing
  const aw = Math.min(6, w / 2 - hw / 2 - 1.6), ad = 8, ax = -sx * (hw / 2 + aw / 2), az = zf - ad / 2 - 1, ah = 3.6;
  hull(k, ax, 0, az, aw, ah, ad, body, ROOF);
  k.solid(ax, az, aw, ad, 0, ah);

  // the minaret
  const mh = 18 + r() * 10, mx = sx * (hw / 2 + 1.4), mz = zf - 1.4, by = hh + 0.8, yb = by + (mh - by) * 0.58, cap = v === 0 ? 4.4 : 2.2, yc = mh - cap;
  const lit: Shape = { night: 0.14 };
  hull(k, mx, 0, mz, 2.8, by, 2.8, body, ROOF);
  k.solid(mx, mz, 2.8, 2.8, 0, mh);
  if (v === 1) {
    hull(k, mx, by, mz, 1.9, yb - by, 1.9, body, body, lit);
    k.box(mx, yb, mz, 2.9, 0.5, 2.9, body);
    hull(k, mx, yb + 0.5, mz, 1.4, yc - yb - 0.5, 1.4, body, body, lit);
    k.place(mx, yc, mz, Math.PI / 4, () => k.cyl(0, 0, 0, 1.2, cap, trim, { seg: 4, top: 0, caps: false }));
  } else {
    k.cyl(mx, by, mz, 1, yb - by, body, { seg: 6, top: 0.9, caps: false, smooth: true, ...lit });
    k.cyl(mx, yb - 0.8, mz, 0.92, 0.8, body, { seg: 6, top: 1.6, caps: false });
    k.cyl(mx, yb, mz, 0.72, yc - yb, body, { seg: 6, caps: false, smooth: true, ...lit });
    k.cyl(mx, yc, mz, 0.95, cap, trim, { seg: 6, top: 0, caps: false });
  }

  k.lod(1);
  // balconies and the lights of the minaret: warm bands and the green neon ring
  if (v === 1) {
    ring(k, mx, yb + 0.5, mz, 2.9, 0.9, 2.9, body);
    ring(k, mx, yb - 0.45, mz, 2.02, 0.4, 2.02, GLOW, { night: 1 });
    ring(k, mx, yb + 2.6, mz, 1.52, 0.22, 1.52, NEON, { night: 1 });
    ring(k, mx, yc - 0.45, mz, 1.52, 0.35, 1.52, GLOW, { night: 1 });
  } else {
    k.cyl(mx, yb, mz, 1.6, 0.95, body, { seg: 6 });
    k.cyl(mx, yb - 1.4, mz, 1.0, 0.4, GLOW, { seg: 6, caps: false, night: 1 });
    k.cyl(mx, yb + 2.6, mz, 0.8, 0.22, NEON, { seg: 6, caps: false, night: 1 });
    k.cyl(mx, yc - 0.45, mz, 0.8, 0.35, GLOW, { seg: 6, caps: false, night: 1 });
    if (v === 2) {
      const y2 = yb + (yc - yb) * 0.55;
      k.cyl(mx, y2 - 0.5, mz, 0.74, 0.5, body, { seg: 6, top: 1.2, caps: false });
      k.cyl(mx, y2, mz, 1.2, 0.8, body, { seg: 6 });
    }
  }
  k.cyl(0, hh + 0.9, hz, dr + 0.1, 0.32, GLOW, { seg: 8, caps: false, night: 1 });
  ring(k, 0, hh - 0.55, hz, hw + 0.16, 0.55, hd + 0.16, trim);
  if (v === 2) for (const s of [-1, 1]) for (const t of [-1, 1]) k.ball(s * (hw / 2 - 1.7), hh, hz + t * (hd / 2 - 1.7), 1.3, domeCol, { seg: 6, to: 0.5, night: 0.14 });

  // the portal, the windows, the mihrab
  const zp = zf + 1.2, deep = shade(body, 0.45);
  arch(k, 0, 0, 0, zp + 0.07, 3.8, hh, trim, { point: 0.25 });
  arch(k, 0, 0, 0, zp + 0.14, 3.2, hh - 0.6, deep, { point: 0.25 });
  pane(k, 0, 0, 0.1, zp + 0.2, 2.2, 2.7, "#6b4426");
  k.sign(0, 3.1, zp + 0.3, 2.7, 0.9, { ...pick(r, MOSQUES), style: "shop", bg: "#0f5a3c", fg: "#f3e6b0" }, { night: 0.6 });
  const wo = { frame: trim, lit: 0.75, arched: v === 1 ? 0.25 : 0 };
  winRow(k, sx > 0 ? 1 : 3, hz - hd / 2 + 1, zf - 3.4, 1.6, sx * hw / 2, 3, 1.1, 3, r, wo);
  winRow(k, sx > 0 ? 3 : 1, hz - hd / 2 + 0.8, az - ad / 2 - 0.4, 1.6, -sx * hw / 2, 1, 1.1, 3, r, wo);
  winRow(k, 0, sx > 0 ? -hw / 2 + 0.6 : 2.9, sx > 0 ? -2.9 : hw / 2 - 0.6, 1.6, zf, 2, 1.1, 3, r, wo);
  winRow(k, 2, -hw / 2 + 0.8, -1.8, 1.6, hz - hd / 2, 2, 1.1, 3, r, wo);
  winRow(k, 2, 1.8, hw / 2 - 0.8, 1.6, hz - hd / 2, 2, 1.1, 3, r, wo);
  hull(k, 0, 0, hz - hd / 2 - 0.5, 2.4, 4.6, 1, body, trim);

  // the ablution wing's door, canopy and high windows
  const af: Face = sx > 0 ? 3 : 1;
  pane(k, 0, ax, 0, az + ad / 2 + 0.08, 1.3, 2.3, "#6b4426");
  k.box(ax, 2.6, az + ad / 2 + 0.7, aw - 0.6, 0.15, 1.4, trim);
  for (const s of [-1, 1]) ring(k, ax + s * (aw / 2 - 0.5), 0, az + ad / 2 + 1.25, 0.14, 2.6, 0.14, body);
  winRow(k, af, az - ad / 2 + 0.6, az + ad / 2 - 0.6, 2.3, ax - sx * aw / 2, 4, 0.9, 0.6, r, { lit: 0.6 });
  k.sign(ax + (aw > 4 ? 1.5 : 0), 2.85, az + ad / 2 + 1.42, 1.5, 0.5, { ar: "الوضوء", en: "Ablution", style: "street" });

  // the gate piers, the paved court, the palms
  for (const s of [-1, 1]) hull(k, s * (gap / 2 + 0.3), 0, ze, 0.6, 2.4, 0.6, body, trim);
  flat(k, 0, 0.03, (zp + ze) / 2, gap + 2, ze - zp, "#d9cdb4");
  flat(k, 0, 0.02, (zf + ze) / 2, 2 * xe - 1, ze - zf - 0.6, "#cdbfa5");
  for (const [x, z] of [[-(xe - 3), ze - 3], [xe - 3, ze - 3], [sx * (xe - 3), hz - 2], [-sx * (xe - 3), -ze + 3]] as [number, number][]) palm(k, x, z, 6 + r() * 2.5, r, 1);

  k.lod(2);
  crescent(k, 0, hh + 1.3 + dr * 0.97 * sq - 0.05, hz, 1.5);
  crescent(k, mx, mh - 0.1, mz, 1);
  // loudspeakers on the balcony
  const sy = yb + 1.3;
  k.cyl(mx + 0.9, sy, mz, 0.12, 0.75, "#9aa0a4", { axis: "x", top: 0.34, seg: 5, caps: false });
  k.cyl(mx - 1.65, sy, mz, 0.34, 0.75, "#9aa0a4", { axis: "x", top: 0.12, seg: 5, caps: false });
  k.cyl(mx, sy, mz + 0.9, 0.12, 0.75, "#9aa0a4", { axis: "z", top: 0.34, seg: 5, caps: false });
  k.cyl(mx, sy, mz - 1.65, 0.34, 0.75, "#9aa0a4", { axis: "z", top: 0.12, seg: 5, caps: false });
  for (const s of [-1, 1]) ring(k, s * (gap / 2 + 0.3), 2.4, ze, 0.3, 0.3, 0.3, LAMP, { night: 1 });
  for (const s of [-1, 1]) ring(k, s * 2.2, 3.4, zp + 0.1, 0.24, 0.3, 0.24, LAMP, { night: 1 });
  cooler(k, sx * 3.6, zf + 0.5, 0);
  pane(k, 0, 0, 0.1, zp + 0.23, 0.05, 2.7, "#2e1c10");
}

// ---- the pocket park ------------------------------------------------------------------------------------

/**
 * A neighbourhood pocket park of about 30 × 25 m: tiled walks (terracotta and cream, chequered or
 * herringbone) crossing between grass, date palms, benches under shade umbrellas, a playground
 * on rubber flooring under a shade sail, a sabeel water cooler, lamps, a bin, and a low railing
 * with openings on the street and at both ends.
 */
export function pocketPark(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed), side = r() < 0.5 ? 1 : -1, herring = r() < 0.5, xe = w / 2 - 0.3, ze = d / 2 - 0.3, pw = 2.6;
  const rubber = pick(r, [["#b5524a", "#3f7fb0"], ["#3f7fb0", "#d0a23a"], ["#4f9a62", "#b5524a"]] as const), sail = pick(r, ["#e6d8b8", "#5f8fb5", "#c98a63"]);
  const qx = (w / 2 - pw / 2 - 0.6) / 2 + pw / 2, qz = (d / 2 - pw / 2 - 0.6) / 2 + pw / 2, qw = w / 2 - pw / 2 - 1.6, qd = d / 2 - pw / 2 - 1.6;

  // the ground: paving, the two walks, grass, the playground's rubber floor
  k.lod(0);
  flat(k, 0, 0.02, 0, 2 * xe, 2 * ze, "#d9cdb4");
  flat(k, 0, 0.035, 0, 2 * xe, pw, "#c08a66");
  flat(k, 0, 0.03, 0, pw, 2 * ze, "#c08a66");
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    if (sx === side && sz === 1) {
      flat(k, sx * qx, 0.03, sz * qz, qw, qd, rubber[0]);
      flat(k, sx * qx, 0.045, sz * qz, qw * 0.55, qd * 0.55, rubber[1]);
    } else flat(k, sx * qx, 0.03, sz * qz, qw, qd, "#7f9a55");
  }
  const palms: [number, number][] = [[-side * (qx + qw * 0.3), qz + qd * 0.25], [-side * (qx - qw * 0.3), qz - qd * 0.2], [side * (qx + qw * 0.25), -qz - qd * 0.2],
    [-side * (qx + qw * 0.3), -qz - qd * 0.25], [side * (qx - qw * 0.3), -qz + qd * 0.2]];
  for (const [x, z] of palms) palm(k, x, z, 6.5 + r() * 3, r, 0);

  // the tiles of the walks
  k.lod(1);
  const tile = 1.3, cream = "#e9dcc0";
  for (let i = 0, n = Math.floor(2 * xe / tile); i < n; i++) {
    const x = -xe + 0.7 + (i + 0.5) * ((2 * xe - 1.4) / n), z = (i % 2 ? 1 : -1) * pw / 4, s = herring ? (i % 2 ? 0.6 : -0.6) : 0;
    if (Math.abs(x) < pw / 2 + 0.4) continue;
    k.quad([x - 0.6, 0.05, z + pw / 4], [x + 0.6, 0.05, z + pw / 4], [x + 0.6 + s, 0.05, z - pw / 4], [x - 0.6 + s, 0.05, z - pw / 4], cream);
  }
  for (let i = 0, n = Math.floor(2 * ze / tile); i < n; i++) {
    const z = -ze + 0.7 + (i + 0.5) * ((2 * ze - 1.4) / n), x = (i % 2 ? 1 : -1) * pw / 4, s = herring ? (i % 2 ? 0.6 : -0.6) : 0;
    k.quad([x - pw / 4, 0.05, z + 0.6], [x + pw / 4, 0.05, z + 0.6 + s], [x + pw / 4, 0.05, z - 0.6 + s], [x - pw / 4, 0.05, z - 0.6], cream);
  }
  // the planter where the walks cross
  k.cyl(0, 0, 0, 1.5, 0.45, "#d8c8a8", { seg: 8, caps: false });
  k.cyl(0, 0.4, 0, 1.35, 0.01, "#8a6f4d", { seg: 8 });
  palm(k, 0, 0, 7.5, r, 1);
  for (const [x, z] of [[side * (qx + qw * 0.1), -qz + qd * 0.3], [-side * (qx - qw * 0.1), qz + qd * 0.3]] as [number, number][]) {
    // (a low garden tree close by)
    k.tree("garden", x, z, 1.6, 2, () => {
      k.lod(1);
      k.ball(x, 0, z, 1.1, "#6f8a4e", { seg: 6, to: 0.5, squash: 0.8 });
    });
  }

  // the railing on its kerb, open on the street and at both ends of the long walk
  const rail = "#4f7a5a";
  const fence = (x: number, z: number, len: number, alongX: boolean): void => {
    const fw = alongX ? len : 0.2, fd = alongX ? 0.2 : len;
    k.lod(1);
    hull(k, x, 0, z, fw, 0.3, fd, "#c9c0ae");
    for (const y of [0.62, 1.1]) {
      if (alongX) k.quad([x - len / 2, y, z], [x + len / 2, y, z], [x + len / 2, y + 0.06, z], [x - len / 2, y + 0.06, z], rail, { both: true });
      else k.quad([x, y, z + len / 2], [x, y, z - len / 2], [x, y + 0.06, z - len / 2], [x, y + 0.06, z + len / 2], rail, { both: true });
    }
    k.lod(2);
    for (let i = 0, n = Math.max(1, Math.round(len / 2.8)); i <= n; i++) {
      const t = -len / 2 + i * len / n, px = alongX ? x + t : x, pz = alongX ? z : z + t;
      if (alongX) k.quad([px - 0.035, 0.3, pz], [px + 0.035, 0.3, pz], [px + 0.035, 1.2, pz], [px - 0.035, 1.2, pz], rail, { both: true });
      else k.quad([px, 0.3, pz + 0.035], [px, 0.3, pz - 0.035], [px, 1.2, pz - 0.035], [px, 1.2, pz + 0.035], rail, { both: true });
    }
    k.solid(x, z, fw, fd, 0, 1.15);
  };
  const fs = xe - pw / 2 - 0.2, ss = ze - pw / 2 - 0.2;
  fence(0, -ze, 2 * xe, true);
  for (const s of [-1, 1]) {
    fence(s * (pw / 2 + 0.2 + fs / 2), ze, fs, true);
    for (const t of [-1, 1]) fence(s * xe, t * (pw / 2 + 0.2 + ss / 2), ss, false);
  }

  // the playground: a slide, swings, the shade sail over them
  const gx = side * qx, gz = qz;
  k.place(gx - qw * 0.2, 0, gz - qd * 0.12, side > 0 ? 0 : Math.PI, () => {
    k.lod(1);
    for (const [x, z] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]] as const) k.cyl(x, 0, z, 0.05, 2.9, "#3f7fb0", { seg: 4, caps: false });
    k.box(0, 1.4, 0, 1.3, 0.1, 1.3, "#c9ced2");
    k.roof(0, 2.9, 0, 1.7, 0.6, 1.7, "#d9463a");
    k.quad([0.65, 1.5, 0.3], [3.2, 0.25, 0.3], [3.2, 0.25, -0.3], [0.65, 1.5, -0.3], "#f2c230", { both: true });
    k.quad([3.2, 0.25, 0.3], [3.9, 0.25, 0.3], [3.9, 0.25, -0.3], [3.2, 0.25, -0.3], "#f2c230", { both: true });
    for (const s of [-0.3, 0.3]) k.quad([0.65, 1.5, s], [3.2, 0.25, s], [3.2, 0.5, s], [0.65, 1.75, s], "#e0a81e", { both: true });
    k.quad([-0.65, 1.4, 0.3], [-1.3, 0, 0.3], [-1.3, 0, -0.3], [-0.65, 1.4, -0.3], "#6b7076", { both: true });
    k.solid(0, 0, 1.3, 1.3, 0, 1.5);
  });
  k.place(gx + qw * 0.22, 0, gz + qd * 0.18, 0.3, () => {
    k.lod(1);
    for (const s of [-1.6, 1.6]) for (const t of [-0.9, 0.9]) k.beam(s, 0, t, s, 2.3, 0, 0.07, "#d9463a");
    k.beam(-1.6, 2.3, 0, 1.6, 2.3, 0, 0.08, "#d9463a");
    k.lod(2);
    for (const s of [-0.7, 0.7]) {
      k.box(s, 0.5, 0, 0.45, 0.05, 0.2, "#22262b");
      for (const t of [-0.2, 0.2]) k.quad([s + t - 0.012, 0.52, 0], [s + t + 0.012, 0.52, 0], [s + t + 0.012, 2.3, 0], [s + t - 0.012, 2.3, 0], STEEL, { both: true });
    }
  });
  k.lod(1);
  const sw2 = qw * 0.42, sd2 = qd * 0.42, hs = [4.4, 3, 4.4, 3], cs: V3[] = [];
  for (let i = 0; i < 4; i++) {
    const x = gx + (i === 0 || i === 3 ? -sw2 : sw2), z = gz + (i < 2 ? sd2 : -sd2);
    k.cyl(x, 0, z, 0.08, hs[i]!, "#e9e9e4", { seg: 4, caps: false });
    cs.push([x, hs[i]! - 0.1, z]);
  }
  k.tri(cs[0]!, cs[1]!, cs[2]!, sail, { both: true });
  k.tri(cs[0]!, cs[2]!, cs[3]!, shade(sail, 0.9), { both: true });

  // benches under shade umbrellas, lamps, a bin, the water cooler
  const ux = -side * qx, uz = qz;
  for (const s of [-1, 1]) {
    const x = ux + s * qw * 0.2, z = uz - qd * 0.15;
    k.lod(1);
    k.cyl(x, 0, z, 0.08, 2.7, "#e9e9e4", { seg: 4, caps: false });
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4, b = a + Math.PI / 2, R = 2.2;
      k.tri([x, 3.3, z], [x + Math.cos(a) * R, 2.6, z + Math.sin(a) * R], [x + Math.cos(b) * R, 2.6, z + Math.sin(b) * R], i % 2 ? "#e6d8b8" : "#d9c9a6", { both: true });
    }
    k.lod(2);
    bench(k, x, z - 0.9, 0);
  }
  k.lod(2);
  bench(k, pw / 2 + 0.6, -qz, -Math.PI / 2);
  bench(k, -pw / 2 - 0.6, -qz, Math.PI / 2);
  bench(k, side * (qx + 1), pw / 2 + 0.6, 0);
  hull(k, side * (pw / 2 + 0.5), 0, ze - 1.2, 0.5, 0.9, 0.5, "#3f6f52", "#22262b");
  cooler(k, -side * (pw / 2 + 0.7), ze - 1.3, 0);
  k.lod(1);
  for (const [x, z] of [[pw / 2 + 0.4, pw / 2 + 0.4], [-pw / 2 - 0.4, -pw / 2 - 0.4], [xe - 1, -ze + 1], [-xe + 1, -ze + 1], [xe - 1, ze - 1], [-xe + 1, ze - 1]] as const) lampPost(k, x, z, 4.2);
}

// ---- the baqala ---------------------------------------------------------------------------------------

const BAQALAS = [
  { ar: "بقالة", en: "Baqala", bg: "#c8102e", fg: "#ffffff", awning: "#c8102e" },
  { ar: "فرع الجمعية", en: "Co-op Branch", bg: "#0e6b4a", fg: "#ffffff", awning: "#0e6b4a" },
  { ar: "بقالة الفريج", en: "Al-Fireej Grocery", bg: "#1c4f9c", fg: "#ffe66b", awning: "#1c4f9c" },
] as const;
const STOCK = ["#e3b61f", "#d2372f", "#2f6fb5", "#3f9a52", "#e57b24", "#f1ece0", "#8a3f96"] as const;

/**
 * The corner grocery (baqala, or the co-op's branch): a single-storey box of about 10 × 8 m with
 * a glass front crowded with stock under a lit sign and a striped awning; outside, a drinks
 * fridge, an ice-cream freezer, stacked packs of water, a cage of gas cylinders, and the
 * delivery bicycle (or scooter) leaning on the wall.
 */
export function baqala(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed), B = pick(r, BAQALAS), body = pick(r, ["#ece4d0", "#e2d6bd", "#f1ece0"]);
  const bw = w - 0.6, bd = d - 2.8, hz = -d / 2 + 0.2 + bd / 2, zf = hz + bd / 2, h = 3.9, gw = bw - 1;

  k.lod(0);
  hull(k, 0, 0, hz, bw, h, bd, body, ROOF);
  hull(k, 0, 2.75, zf + 0.12, bw + 0.1, 1.05, 0.24, B.bg);
  k.quad([-bw / 2, 2.7, zf + 0.2], [bw / 2, 2.7, zf + 0.2], [bw / 2, 2.2, zf + 1.9], [-bw / 2, 2.2, zf + 1.9], B.awning, { both: true });
  k.solid(0, hz, bw, bd, 0, h);

  // the shopfront: glass crowded with stock, the door, the sign, the awning's stripes
  k.lod(1);
  pane(k, 0, 0, 0, zf + 0.06, gw, 2.6, "#5b6066");
  const door = gw * 0.12;
  for (const [x, ww] of [[-gw / 2 + (gw / 2 + door - 0.6) / 2, gw / 2 + door - 0.8], [door + 0.05, 1.1], [gw / 2 - (gw / 2 - door - 0.7) / 2, gw / 2 - door - 0.9]] as [number, number][]) {
    pane(k, 0, x, ww === 1.1 ? 0.05 : 0.5, zf + 0.12, ww, ww === 1.1 ? 2.4 : 2, "#a8c2c9", { night: 0.38, gloss: 0.5 });
  }
  const sw = Math.min(bw - 0.5, 5), sh = sw / 5;
  k.sign(0, 2.75 + (1.05 - sh) / 2, zf + 0.34, sw, sh, { ar: B.ar, en: B.en, style: "shop", bg: B.bg, fg: B.fg });
  for (let i = 0; i < 4; i++) {
    const x0 = -bw / 2 + (i * 2 + 1) * bw / 8, x1 = x0 + bw / 8;
    k.quad([x0, 2.71, zf + 0.21], [x1, 2.71, zf + 0.21], [x1, 2.21, zf + 1.91], [x0, 2.21, zf + 1.91], "#f1ece0", { both: true });
  }
  pane(k, 1, hz, 0, bw / 2 + 0.06, 1, 2.1, "#7d8388");
  flat(k, 0, 0.02, zf + 1.25, bw, 2.5, "#bfb5a2");

  k.lod(2);
  // stock behind the glass and posters on it
  for (let i = 0, n = Math.floor((gw - 0.6) / 0.55); i < n; i++) {
    const x = -gw / 2 + 0.5 + i * 0.55;
    if (Math.abs(x - door) < 0.9) continue;
    for (const y of [0.6, 1.15, 1.7]) if (r() < 0.8) pane(k, 0, x, y, zf + 0.17, 0.42, 0.4, pick(r, STOCK));
  }
  pane(k, 0, door + 0.05, 1.1, zf + 0.17, 0.06, 0.5, "#d9d9d4", { gloss: 0.6 });
  // drinks fridge and ice-cream freezer
  const fx = -bw / 2 + 0.9;
  hull(k, fx, 0, zf + 0.5, 0.9, 2, 0.7, "#d92b2b");
  pane(k, 0, fx, 0.25, zf + 0.86, 0.74, 1.4, "#cfe6ff", { night: 0.45, gloss: 0.6 });
  for (const y of [0.45, 0.9, 1.3]) pane(k, 0, fx, y, zf + 0.89, 0.66, 0.2, pick(r, STOCK));
  hull(k, fx + 1.6, 0, zf + 0.5, 1.5, 0.9, 0.7, "#f1f0ea", "#9fc4d6");
  pane(k, 0, fx + 1.6, 0.2, zf + 0.86, 1.3, 0.5, "#2f6fb5");
  k.solid(fx + 0.8, zf + 0.5, 2.9, 0.7, 0, 0.9);
  // packs of water, stacked
  const wx = bw / 2 - 1;
  for (let i = 0; i < 3; i++) hull(k, wx - (i % 2) * 0.15, i * 0.42, zf + 0.5, 1.1 - i * 0.1, 0.4, 0.75, i % 2 ? "#a9d3ea" : "#8fc3e0", "#dfeef6");
  hull(k, wx - 1.3, 0, zf + 0.45, 0.9, 0.42, 0.7, "#8fc3e0", "#dfeef6");
  // gas cylinders in their cage against the side wall
  const cx = bw / 2 - 0.55, cz = zf + 1.95;
  for (let i = 0; i < 4; i++) k.cyl(cx - 0.18 + (i % 2) * 0.4, 0.05, cz - 0.2 + Math.floor(i / 2) * 0.42, 0.17, 0.75, i === 1 ? "#c9ced2" : "#d2372f", { seg: 5, top: 0.12, caps: false });
  for (const [x, z] of [[-0.5, -0.48], [0.5, -0.48], [-0.5, 0.48], [0.5, 0.48]] as const) k.quad([cx + x - 0.02, 0, cz + z], [cx + x + 0.02, 0, cz + z], [cx + x + 0.02, 1.2, cz + z], [cx + x - 0.02, 1.2, cz + z], STEEL, { both: true });
  for (const y of [0.05, 0.6, 1.16]) {
    k.quad([cx - 0.5, y, cz + 0.48], [cx + 0.5, y, cz + 0.48], [cx + 0.5, y + 0.04, cz + 0.48], [cx - 0.5, y + 0.04, cz + 0.48], STEEL, { both: true });
    k.quad([cx - 0.5, y, cz + 0.48], [cx - 0.5, y, cz - 0.48], [cx - 0.5, y + 0.04, cz - 0.48], [cx - 0.5, y + 0.04, cz + 0.48], STEEL, { both: true });
  }
  k.sign(cx, 1.25, cz + 0.5, 0.8, 0.4, { ar: "غاز", en: "Gas", style: "plate" });
  // air conditioning: a split unit on the roof, a window unit through the side wall
  ac(k, bw / 4, h, hz, 0);
  ac(k, bw / 4 + 1.1, h, hz, 0);
  k.box(-bw / 2 - 0.2, 2.5, hz + 1, 0.4, 0.45, 0.7, "#d9d7cf");
  // the delivery bicycle, or scooter, leaning by the door
  k.place(door + 1.9, 0, zf + 0.55, 0.12, () => {
    const dark = "#22262b", scooter = r() < 0.4, wheel = (x: number): void => {
      for (let i = 1; i < 5; i++) {
        const p = (j: number): V3 => [x + Math.cos(j * Math.PI / 3) * 0.33, 0.33 + Math.sin(j * Math.PI / 3) * 0.33, 0];
        k.tri(p(0), p(i), p(i + 1), dark, { both: true });
      }
    };
    wheel(-0.55); wheel(0.55);
    if (scooter) {
      hull(k, -0.1, 0.3, 0, 0.9, 0.35, 0.3, "#d2372f");
      k.beam(0.5, 0.35, 0, 0.38, 1.05, 0, 0.07, dark);
      hull(k, -0.45, 0.72, 0, 0.5, 0.45, 0.45, "#f1ece0", B.bg);
    } else {
      k.beam(-0.55, 0.33, 0, -0.15, 0.85, 0, 0.045, B.bg);
      k.beam(-0.15, 0.85, 0, 0.42, 0.8, 0, 0.045, B.bg);
      k.beam(0.55, 0.33, 0, 0.4, 1, 0, 0.045, dark);
      k.beam(-0.15, 0.85, 0, 0, 0.33, 0, 0.045, B.bg);
      hull(k, 0.62, 0.72, 0, 0.4, 0.28, 0.42, "#6b7076");
      hull(k, -0.2, 0.9, 0, 0.26, 0.06, 0.14, dark);
    }
  });
}

// ---- the substation -------------------------------------------------------------------------------------

/**
 * The electrical substation on a residential corner (muhawwil): a windowless sand-coloured box
 * of 6 × 5 × 4 m under a flat slab, with steel louvres, double steel doors, yellow danger plates
 * and a low kerb round its gravel. Footprint with the kerb 7.6 × 6.6 m.
 */
export function substation(k: Kit): void {
  const body = "#d6c7a4", steel = "#8d9499", w = 6, d = 5, h = 4;
  k.lod(0);
  ring(k, 0, 0, 0, w, h, d, body);
  k.box(0, h, 0, w + 0.5, 0.25, d + 0.5, "#c2b594");
  k.solid(0, 0, w, d, 0, h + 0.25);
  k.lod(1);
  // the doors and the louvres
  pane(k, 0, -0.6, 0, d / 2 + 0.05, 2.5, 2.7, "#6f767b");
  for (const s of [-0.6, 0.6]) pane(k, 0, -0.6 + s, 0.08, d / 2 + 0.09, 1.1, 2.5, steel);
  const louvre = (f: Face, a: number, y: number, off: number, lw: number): void => {
    pane(k, f, a, y, off + out(f) * 0.05, lw, 1, "#5d6368");
    for (let i = 0; i < 4; i++) pane(k, f, a, y + 0.1 + i * 0.22, off + out(f) * 0.09, lw - 0.12, 0.13, steel);
  };
  louvre(0, 1.9, 2.6, d / 2, 1.3);
  louvre(1, 0, 2.6, w / 2, 2);
  louvre(3, 0, 2.6, -w / 2, 2);
  louvre(2, 0, 0.4, -d / 2, 2.4);
  k.sign(1.9, 1.3, d / 2 + 0.1, 1, 0.5, { ar: "خطر كهرباء", en: "Danger High Voltage", style: "plate" });
  k.sign(w / 2 + 0.1, 1.3, 1.2, 1, 0.5, { ar: "خطر كهرباء", en: "Danger High Voltage", style: "plate" }, { yaw: Math.PI / 2 });
  k.sign(-0.6, 2.85, d / 2 + 0.1, 1.5, 0.5, { ar: "محطة تحويل ثانوية", en: "Substation S-0417", style: "street" });
  // the kerb round the gravel
  flat(k, 0, 0.03, 0, w + 1.4, d + 1.4, "#b8b0a0");
  hull(k, 0, 0, d / 2 + 0.75, w + 1.6, 0.17, 0.15, "#c9c0ae");
  hull(k, 0, 0, -d / 2 - 0.75, w + 1.6, 0.17, 0.15, "#c9c0ae");
  for (const s of [-1, 1]) hull(k, s * (w / 2 + 0.75), 0, 0, 0.15, 0.17, d + 1.35, "#c9c0ae");
  k.lod(2);
  for (const s of [-0.1, 0.1]) pane(k, 0, -0.6 + s, 1, d / 2 + 0.12, 0.05, 0.35, "#2b2f33");
  pane(k, 0, -0.6, 0.08, d / 2 + 0.11, 0.03, 2.5, "#3a3f44");
  ring(k, -0.6, 3.45, d / 2 + 0.14, 0.3, 0.18, 0.2, LAMP, { night: 1 });
  k.beam(2.75, 0, d / 2 + 0.06, 2.75, 2.3, d / 2 + 0.06, 0.09, METAL);
  for (const s of [-1.2, 1.2]) hull(k, s, h + 0.25, -0.5, 0.6, 0.3, 0.6, METAL);
}

// ---- the apartment block --------------------------------------------------------------------------------

const APT_PAL = [
  { body: "#d8c8a8", band: "#b9a682", glass: "#6b5c4a" },
  { body: "#e2d6bd", band: "#b9a98a", glass: "#51677a" },
  { body: "#d9bfa6", band: "#b98f76", glass: "#566a60" },
  { body: "#cfc6b4", band: "#a39c8d", glass: "#4a5d6e" },
  { body: "#e0cf9f", band: "#c4a86a", glass: "#6a5a44" },
] as const;
const SHOPS = [
  { ar: "هواتف النجمة", en: "Al-Najma Phones", bg: "#1c4f9c", fg: "#ffffff" },
  { ar: "مطعم الديرة", en: "Al-Deera Restaurant", bg: "#b3202a", fg: "#ffe66b" },
  { ar: "مصبغة اللؤلؤة", en: "Pearl Laundry", bg: "#1b8fa6", fg: "#ffffff" },
  { ar: "ميني ماركت الخليج", en: "Gulf Mini Market", bg: "#0e6b4a", fg: "#ffffff" },
  { ar: "النورس للسفر والسياحة", en: "Al-Nawras Travel", bg: "#16284f", fg: "#f3c94a" },
  { ar: "خياط الأناقة للرجال", en: "Al-Anaqa Gents Tailor", bg: "#5a1f2e", fg: "#f1e2c0" },
  { ar: "صالون الشباب", en: "Al-Shabab Saloon", bg: "#17181b", fg: "#e8c15a" },
  { ar: "صيدلية الشفاء", en: "Al-Shifa Pharmacy", bg: "#f4f1e8", fg: "#0e8a4f" },
  { ar: "عصائر وكافتيريا", en: "Juice & Cafeteria", bg: "#e57b24", fg: "#ffffff" },
] as const;
const NEONS = [
  { ar: "مفتوح ٢٤ ساعة", en: "Open 24 Hrs", fg: "#49ff8f" },
  { ar: "شاورما", en: "Shawarma", fg: "#ff5a4a" },
  { ar: "تصليح هواتف", en: "Mobile Repair", fg: "#4fd8ff" },
] as const;
const BOARDS = [
  { ar: "شقق للإيجار", en: "Flats For Rent", bg: "#f5f0e0", fg: "#b3202a" },
  { ar: "عروض العيد", en: "Eid Offers", bg: "#1f6f5c", fg: "#ffe9a8" },
  { ar: "مساحة إعلانية", en: "Advertise Here", bg: "#1d3f7a", fg: "#ffffff" },
] as const;

/**
 * The Hawalli / Salmiya apartment block, `floors` (6–12) storeys of beige render and tinted glass
 * over a ground floor of shops: three to six shopfronts with lit sign boxes along a canopy, a
 * recessed residents' entrance, two stacks of cluttered balconies, split-AC condensers with
 * their drip stains, water tanks, dishes and a lift overrun on the roof, on some a billboard.
 * Three facades (ribbon windows with end balconies, bays with centre balconies, bays with inset
 * balconies) in five colourways. The block stands 0.5 m inside the lot, 1.6 m back from the street.
 */
export function apartmentBlock(k: Kit, w: number, d: number, floors: number, seed: number): void {
  const r = rng(seed), style = Math.floor(r() * 3), P = pick(r, APT_PAL), F = 3.2, G = 4.6;
  const bw = w - 1, zf = d / 2 - 1.6, zk = -d / 2 + 0.5, bd = zf - zk, cz = (zf + zk) / 2, top = G + floors * F, stain = shade(P.body, 0.86);
  const nb = Math.max(4, Math.min(8, Math.round(bw / 3.6))), bay = bw / nb, bx = (b: number): number => -bw / 2 + (b + 0.5) * bay;
  const bal = style === 0 ? [0, nb - 1] : style === 1 ? [Math.floor(nb / 2) - 1, Math.floor(nb / 2)] : [1, nb - 2];

  k.lod(0);
  hull(k, 0, G, cz, bw, top + 1 - G, bd, P.body, ROOF);
  ring(k, 0, 0, cz, bw, G, bd, P.band);
  for (const b of bal) k.box(bx(b), G, zf + 0.6, bay - 0.3, floors * F + 0.2, 1.2, style === 1 ? P.band : P.body);
  const ox = (r() < 0.5 ? -1 : 1) * bw * 0.22, oz = cz - bd * 0.2;
  hull(k, ox, top + 1, oz, 4.2, 3, 3.8, P.body, ROOF);
  k.solid(0, cz, bw, bd, 0, top + 1);

  // windows, floor by floor: glass strips on the street side, bays on the others, balconies' openings
  k.lod(1);
  const glass = (f: Face, a: number, y: number, off: number, gw: number, gh: number): void => {
    const on = r() < 0.32;
    pane(k, f, a, y, off + out(f) * 0.13, gw, gh, on ? (r() < 0.7 ? WARM : COOL) : P.glass, on ? { night: 0.85 } : { gloss: 0.8 });
  };
  const ns = Math.max(2, Math.min(4, Math.round(bd / 5))), nk = Math.max(2, Math.min(4, Math.round(nb / 2)));
  for (let f = 0; f < floors; f++) {
    const y = G + f * F;
    for (let b = 0; b < nb; b++) {
      if (!bal.includes(b)) { glass(0, bx(b), y + 0.95, zf, style === 0 ? bay - 0.08 : bay - 1.1, 1.5); continue; }
      const on = r() < 0.25;
      pane(k, 0, bx(b), y + 1.15, zf + 1.33, bay - 1.1, 1.7, on ? WARM : shade(P.body, 0.4), on ? { night: 0.4 } : undefined);
    }
    for (let j = 0; j < ns; j++) {
      const a = zk + (j + 0.5) * bd / ns;
      glass(1, a, y + 1, bw / 2, style === 0 ? bd / ns - 0.6 : 1.7, 1.4);
      glass(3, a, y + 1, -bw / 2, style === 0 ? bd / ns - 0.6 : 1.7, 1.4);
    }
    for (let j = 0; j < nk; j++) glass(2, -bw / 2 + (j + 0.5) * bw / nk, y + 1, zk, 2, 1.3);
    if (style === 2) pane(k, 0, 0, y - 0.15, zf + 0.07, bw, 0.3, P.band);
  }
  ring(k, 0, top + 0.55, cz, bw + 0.3, 0.45, bd + 0.3, P.band);

  // the shops under their canopy, and the residents' entrance
  const nsl = Math.max(4, Math.min(7, Math.round(bw / 4.6))), sw = bw / nsl, ent = style === 1 ? nsl - 1 : Math.floor(nsl / 2), first = Math.floor(r() * SHOPS.length);
  k.box(0, G - 0.5, zf + 0.6, bw, 0.25, 1.2, P.band);
  for (let i = 0; i < nsl; i++) {
    const x = -bw / 2 + (i + 0.5) * sw;
    if (i === ent) {
      pane(k, 0, x, 0, zf + 0.07, sw - 1, 3.4, shade(P.body, 0.45));
      pane(k, 0, x, 0.1, zf + 0.13, 1.6, 2.5, COOL, { night: 0.5, gloss: 0.6 });
      k.sign(x, 2.75, zf + 0.2, 1.8, 0.5, { ar: "مدخل السكن", en: "Residents Entrance", style: "street" });
      continue;
    }
    const S = SHOPS[(first + i) % SHOPS.length]!, open = r() < 0.85, sg = Math.min(3.6, sw - 0.4);
    pane(k, 0, x, 0.2, zf + 0.13, sw - 0.5, 3, open ? "#b4c9cf" : GLASS, open ? { night: 0.36, gloss: 0.4 } : { gloss: 0.8 });
    k.sign(x, G - 0.55, zf + 1.3, sg, sg / 4, { ar: S.ar, en: S.en, style: "shop", bg: S.bg, fg: S.fg });
    if (r() < 0.4) k.sign(x - sw * 0.15, 1.9, zf + 0.22, 1.6, 0.5, { ...pick(r, NEONS), style: "neon" });
  }
  flat(k, 0, 0.02, zf + 0.75, bw, 1.5, "#bfb5a2");

  // a billboard on the roof of some
  const board = r() < 0.4;
  if (board) {
    k.sign(-ox, top + 2.6, zf - 0.8, 8, 4, { ...pick(r, BOARDS), style: "shop" }, { thick: 0.2 });
    for (const s of [-3, 3]) ring(k, -ox + s, top + 1, zf - 1.05, 0.22, 1.6, 0.22, STEEL);
  }

  k.lod(2);
  // condensers bracketed under the windows, their stains running down
  const used = new Set<number>(), want = Math.min(34, floors * 3);
  for (let i = 0; i < want * 2 && used.size < want; i++) {
    const f = Math.floor(r() * floors), slot = Math.floor(r() * (nb + 2 * ns)), key = f * 64 + slot, y = G + f * F + 0.22, drop = Math.min(2.6, y - G - 0.1) * (0.5 + r() * 0.5);
    if (used.has(key) || (slot < nb && bal.includes(slot))) continue;
    used.add(key);
    if (slot < nb) onFace(k, 0, bx(slot) + (style === 0 ? 0 : bay * 0.3), zf, () => wallAc(k, 0, y, stain, drop));
    else {
      const j = slot - nb, right = j < ns, a = zk + ((right ? j : j - ns) + 0.5) * bd / ns + 1.3;
      onFace(k, right ? 1 : 3, a, (right ? 1 : -1) * bw / 2, () => wallAc(k, 0, y, stain, drop));
    }
  }
  // what's kept on the balconies: washing, boxes, a dish
  for (let f = 0; f < floors; f++) for (const b of bal) {
    const y = G + f * F, q = r();
    if (q < 0.55) pane(k, 0, bx(b) + (r() - 0.5) * (bay - 2), y + 1.2, zf + 1.38, 0.9, 0.5 + r() * 0.5, pick(r, ["#f1ece0", "#7f9fc4", "#b5524a", "#8a6a48", "#d9c27a"]));
    else if (q < 0.68) dish(k, bx(b) + (r() - 0.5) * (bay - 1.6), y + 0.9, zf + 1.15, 0.4, r() - 0.5);
  }
  // on the roof
  const nt = 3 + Math.floor(r() * 2), tx = -ox - 2.4;
  for (let i = 0; i < nt; i++) tank(k, tx + (i % 3) * 2.2, top + 1, oz + Math.floor(i / 3) * 2.4, 0.9, 1.7 + r() * 0.4);
  for (let i = 0; i < 3; i++) dish(k, ox - 1.5 + i * 1.5, top + 1, cz + bd * 0.15 + r(), 0.6, 2 + r() * 1.4);
  pane(k, 0, ox, top + 1, oz + 1.95, 0.9, 2.1, "#7d8388");
  if (board) for (const s of [-3, 3]) k.beam(-ox + s, top + 6.2, zf - 1.05, -ox + s, top + 1, zf - 3.6, 0.12, STEEL);
}

// ---- the ministry ---------------------------------------------------------------------------------------

const MINISTRIES = [
  { ar: "وزارة الأشغال العامة", en: "Ministry of Public Works" },
  { ar: "وزارة التجارة والصناعة", en: "Ministry of Commerce & Industry" },
  { ar: "وزارة المواصلات", en: "Ministry of Communications" },
] as const;

/**
 * A government ministry of the 1970s and 80s in beige precast stone, `floors` storeys on a plinth:
 * deep-set dark glass behind sun-breakers, a monumental canopy on two pylons over broad steps,
 * the flag, a guard booth, a low wall with planters. Three looks by seed: a slab of vertical fins
 * between blank stair cores under a heavy attic; an egg-crate block floating over a glazed ground
 * floor on columns; tiers stepping outwards as they rise, the top one arcaded.
 * The block keeps 5 m from the sides, 3.5 m from the back and 11.5 m (the forecourt) from the street.
 */
export function ministry(k: Kit, w: number, d: number, floors: number, seed: number): void {
  const r = rng(seed), v = Math.floor(r() * 3), stone = pick(r, ["#d8c8a8", "#d2c4a6", "#cdbb96"]), dark = shade(stone, 0.82), glassC = "#46443d", F = 3.8;
  const bw = w - 10, bd = Math.max(10, d - 15), hz = -d / 2 + 3.5 + bd / 2, zf = hz + bd / 2, base = 1.2, lift = v === 1 ? 4.4 : 0, top = base + lift + floors * F;

  /** one side's glass, floor by floor, with a lit office here and there (in a wall's own frame) */
  const glazing = (len: number, y0: number, n: number, e: number): void => {
    for (let f = 0; f < n; f++) {
      pane(k, 0, 0, y0 + f * F + 0.8, e, len, F - 1.3, glassC, { gloss: 0.7 });
      for (let i = 0, m = Math.min(4, Math.round(len / 14)); i < m; i++) if (r() < 0.6) pane(k, 0, (r() - 0.5) * (len - 4), y0 + f * F + 0.8, e + 0.08, 1.6 + r() * 3, F - 1.3, r() < 0.5 ? WARM : COOL, { night: 0.6 });
    }
  };
  /** upright fins across a side */
  const fins = (len: number, y0: number, h: number, step: number, dep: number): void => {
    for (let i = 0, n = Math.max(1, Math.min(24, Math.round(len / step))); i <= n; i++) fin(k, -len / 2 + i * len / n, y0, 0.32, h, dep, stone);
  };

  k.lod(0);
  hull(k, 0, 0, hz, bw + 0.8, base, bd + 0.8, dark);
  let roofY = top;
  if (v === 0) {
    const span = bw - 8;
    hull(k, 0, base, hz, span, top - base, bd, stone, ROOF);
    for (const s of [-1, 1]) hull(k, s * (bw / 2 - 2), base, hz, 4, top - base + 2.6, bd + 1.2, stone, ROOF);
    k.box(0, top - 0.3, hz, span, 2.4, bd + 1.8, stone);
    roofY = top + 2.1;
    k.lod(1);
    for (const f of [0, 2] as const) onFace(k, f, 0, hz + out(f) * bd / 2, () => {
      glazing(span, base, floors, 0.13);
      fins(span, base, top - base - 0.3, 1.9, 0.9);
    });
    for (const s of [-1, 1]) for (const f of [0, 2] as const) pane(k, f, s * (bw / 2 - 2), base + 2, hz + out(f) * (bd / 2 + 0.73), 0.7, top - base - 3, glassC, { gloss: 0.7 });
  } else if (v === 1) {
    hull(k, 0, base, hz, bw - 3.4, lift, bd - 3.4, glassC, glassC, { gloss: 0.6 });
    k.box(0, base + lift, hz, bw, top - base - lift, bd, stone);
    hull(k, 0, top, hz, bw * 0.4, 2.4, bd * 0.5, dark, ROOF);
    k.lod(1);
    for (const f of [0, 1, 2, 3] as const) {
      const len = f % 2 ? bd : bw, off = f % 2 ? out(f) * bw / 2 : hz + out(f) * bd / 2, mid = f % 2 ? hz : 0;
      onFace(k, f, mid, off, () => {
        glazing(len - 0.4, base + lift, floors, 0.13);
        fins(len - 0.32, base + lift, top - base - lift, 2.1, 0.8);
        for (let i = 0; i <= floors; i++) shelf(k, 0, base + lift + i * F - 0.18, len, 0.36, 0.8, stone);
        for (let i = 0, n = Math.max(2, Math.min(7, Math.round(len / 6))); i <= n; i++) ring(k, -len / 2 + 0.6 + i * (len - 1.2) / n, base, -0.6, 0.9, lift, 0.9, stone);
      });
    }
  } else {
    const tiers = 3, per = Math.ceil(floors / tiers);
    for (let t = 0; t < tiers; t++) {
      const f0 = t * per, n = Math.min(per, floors - f0), grow = t * 1.3, y0 = base + f0 * F;
      if (n <= 0) break;
      k.lod(0);
      k.box(0, y0, hz, bw - 2.6 + grow * 2, n * F, bd - 2.6 + grow * 2, stone);
      k.lod(1);
      for (const f of [0, 1, 2, 3] as const) {
        const len = (f % 2 ? bd : bw) - 2.6 + grow * 2, half = ((f % 2 ? bw : bd) - 2.6 + grow * 2) / 2, off = f % 2 ? out(f) * half : hz + out(f) * half;
        onFace(k, f, f % 2 ? hz : 0, off, () => {
          if (t === tiers - 1 && f % 2 === 0) {
            // the arcade of the top tier
            for (let i = 0, m = Math.max(3, Math.round(len / 3.4)); i < m; i++) arch(k, 0, -len / 2 + (i + 0.5) * len / m, y0 + 0.5, 0.13, len / m - 0.9, n * F - 1.2, glassC, { point: 0.2, gloss: 0.7 });
          } else {
            glazing(len - 1.2, y0, n, 0.13);
            if (f % 2 === 0) fins(len - 1.2, y0 + 0.5, n * F - 0.9, 3.4, 0.6);
          }
        });
      }
    }
    k.lod(0);
    hull(k, 0, top, hz, bw * 0.35, 2.2, bd * 0.4, dark, ROOF);
  }
  k.solid(0, hz, bw + 0.8, bd + 0.8, 0, top);

  // the entrance: steps, the canopy on its pylons, the doors, the name
  const ch = base + 5.6, cz = zf + 3.6;
  k.lod(0);
  k.box(0, ch, cz, 11, 1.2, 7, stone);
  hull(k, 0, 0, zf + 1.9, 10, base, 3, dark);
  k.lod(1);
  for (const s of [-1, 1]) { hull(k, s * 4.4, 0, zf + 6.2, 1.3, ch, 1.3, stone); k.solid(s * 4.4, zf + 6.2, 1.3, 1.3, 0, ch); }
  for (let i = 0; i < 3; i++) { hull(k, 0, 0, zf + 3.6 + i * 0.4, 10, base - (i + 1) * 0.3, 0.4, dark); k.solid(0, zf + 3.6 + i * 0.4, 10, 0.4, 0, base - (i + 1) * 0.3); }
  k.solid(0, zf + 1.9, 10, 3, 0, base);
  pane(k, 0, 0, base, zf + (v === 1 ? -1.55 : 0.2), 6, 3.2, COOL, { night: 0.6, gloss: 0.6 });
  k.sign(0, ch + 0.1, cz + 3.6, 8, 1, { ...MINISTRIES[Math.floor(r() * MINISTRIES.length)]!, style: "shop", bg: "#e9e0c8", fg: "#3a352c" }, { night: 0.5 });

  // the low wall, open before the steps; the guard's booth; planters
  const xe = w / 2 - 0.3, ze = d / 2 - 0.3, gap = 12, seg = (2 * xe - gap) / 2;
  const wall = (x: number, z: number, ww: number, wd: number): void => { hull(k, x, 0, z, ww, 1, wd, stone, dark); k.solid(x, z, ww, wd, 0, 1); };
  wall(0, -ze, 2 * xe + 0.3, 0.3);
  wall(-xe, 0, 0.3, 2 * ze - 0.3);
  wall(xe, 0, 0.3, 2 * ze - 0.3);
  wall(-(gap + seg) / 2, ze, seg, 0.3);
  wall((gap + seg) / 2, ze, seg, 0.3);
  const gx = gap / 2 - 1.4, gz = ze - 1.6;
  hull(k, gx, 0, gz, 2.2, 2.5, 2.2, "#e6dfd0");
  k.box(gx, 2.5, gz, 2.9, 0.18, 2.9, dark);
  k.solid(gx, gz, 2.2, 2.2, 0, 2.7);
  for (const f of [0, 1, 3] as const) pane(k, f, f ? gz : gx, 1, f === 0 ? gz + 1.16 : gx + out(f) * 1.16, 1.5, 1.1, GLASS, { gloss: 0.8 });
  // the flag
  const px = -gap / 2 - 2.5, pz = ze - 3;
  k.cyl(px, 0, pz, 0.1, 13, "#dcdcd6", { seg: 5, top: 0.06, caps: false });
  flag(k, px + 0.08, 10.9, pz, 3.6);

  k.lod(2);
  for (let i = 0, n = Math.max(2, Math.min(4, Math.floor(seg / 5))); i < n; i++) for (const s of [-1, 1]) {
    const x = s * (gap / 2 + 1.6 + i * (seg - 2.5) / n);
    hull(k, x, 0, ze - 1, 1.8, 0.7, 0.8, "#c9c0ae", "#6b5a44");
    hull(k, x, 0.7, ze - 1, 1.5, 0.5, 0.55, "#6f8a4e");
  }
  for (const s of [-1, 1]) { hull(k, s * 5.9, 0, zf + 5.6, 1, 0.8, 1, "#c9c0ae", "#6b5a44"); k.ball(s * 5.9, 0.8, zf + 5.6, 0.55, "#6f8a4e", { seg: 6, to: 0.6 }); }
  k.beam(gx - 1.3, 1.05, gz + 1.3, gx - 6.3, 1.05, gz + 1.3, 0.1, "#d2372f");
  ring(k, gx - 1.3, 0, gz + 1.3, 0.2, 1.1, 0.2, "#f1ece0");
  // plant on the roof, and for some a radio mast with its red light
  for (let i = 0; i < 4; i++) hull(k, (i - 1.5) * 3, roofY, hz - bd * 0.3, 2, 1.1, 1.4, METAL);
  dish(k, bw * 0.25, roofY, hz + bd * 0.2, 1.3, 2.4);
  if (r() < 0.6) {
    const mx = -bw * 0.28, mh = 11;
    k.cyl(mx, roofY, hz, 0.28, mh, "#d2372f", { seg: 4, top: 0.08, caps: false });
    k.cyl(mx, roofY + mh * 0.5, hz, 0.19, mh * 0.25, "#f1ece0", { seg: 4, top: 0.14, caps: false });
    ring(k, mx, roofY + mh, hz, 0.3, 0.3, 0.3, "#ff2a1a", { always: 0.8 });
  }
}

// ---- the glass tower ------------------------------------------------------------------------------------

const TINTS = ["#4f7fa6", "#4b8a80", "#a58258", "#6f93ad", "#31506e"] as const;
const TOWERS = [
  { ar: "برج الشرق", en: "Sharq Tower" },
  { ar: "برج المرقاب", en: "Mirqab Tower" },
  { ar: "برج الدانة", en: "Al-Dana Tower" },
] as const;

/**
 * A corporate tower of Sharq or Mirqab, `floors` (20–50) storeys of tinted curtain wall (blue,
 * green, bronze) on a stone-clad podium, with floor lines, some floors lit at night and a red
 * aircraft light on top. Five crowns by seed: a slanted top, a spire on a set-back, a cut-out
 * between two prongs, a white blade up one side, stepped tiers under a glowing lantern.
 * The podium fills the lot less 0.5 m; the shaft is 0.7 of the lot each way.
 */
export function glassTower(k: Kit, w: number, d: number, floors: number, seed: number): void {
  const r = rng(seed), crown = Math.floor(r() * 5), tint = pick(r, TINTS), stone = pick(r, ["#d9cfba", "#b9b2a4", "#8f8a80", "#e6dfd0"]);
  const F = 3.9, ph = 8 + Math.floor(r() * 2) * 3.5, pw = w - 1, pd = d - 1, sw = w * 0.7, sd = d * 0.7, sz = -d * 0.05, top = ph + floors * F;
  const line = shade(tint, 0.6), glow = mix(tint, "#fff0cc", 0.32), metal = "#dfe3e6", gl: Shape = { gloss: 0.85 }, s1 = r() < 0.5 ? 1 : -1;

  /** the floor lines, lit floors and mullions of one stretch of shaft */
  const skin = (bw: number, bd: number, y0: number, n: number): void => {
    k.lod(1);
    for (const f of [0, 1, 2, 3] as const) {
      const len = f % 2 ? bd : bw, off = f % 2 ? out(f) * bw / 2 : sz + out(f) * bd / 2;
      onFace(k, f, f % 2 ? sz : 0, off, () => {
        for (let i = 0; i < n; i++) {
          pane(k, 0, 0, y0 + i * F - 0.3, 0.14, len, 0.6, line);
          if (r() < 0.16) { const lw = len * (0.3 + r() * 0.7); pane(k, 0, (r() - 0.5) * (len - lw), y0 + i * F + 0.5, 0.2, lw, F - 1, glow, { night: 1 }); }
        }
        for (let i = 1, m = Math.max(2, Math.round(len / 6)); i < m; i++) pane(k, 0, -len / 2 + i * len / m, y0, 0.24, 0.28, n * F, line);
      });
    }
  };

  k.lod(0);
  hull(k, 0, 0, 0, pw, ph, pd, stone, ROOF);
  k.solid(0, 0, pw, pd, 0, ph);
  k.solid(0, sz, sw, sd, 0, top);
  let tip = top, lx = 0;
  if (crown === 4) {
    // stepped tiers under a lantern
    const cut = [0, Math.round(floors * 0.55), Math.round(floors * 0.82), floors];
    for (let t = 0; t < 3; t++) {
      const sc = 1 - t * 0.16, y0 = ph + cut[t]! * F, n = cut[t + 1]! - cut[t]!;
      k.lod(0);
      hull(k, 0, y0, sz, sw * sc, n * F, sd * sc, tint, ROOF, gl);
      skin(sw * sc, sd * sc, y0, n);
    }
    k.lod(0);
    hull(k, 0, top, sz, sw * 0.3, 6, sd * 0.3, "#e6edf2", "#e6edf2", { night: 0.8 });
    tip = top + 6;
  } else {
    hull(k, 0, ph, sz, sw, top - ph, sd, tint, ROOF, gl);
    skin(sw, sd, ph, floors);
    k.lod(0);
    if (crown === 0) {
      // a slanted top
      const ch = sw * 0.5;
      k.roof(0, top, sz, sw, ch, sd, tint, { lean: s1, gloss: 0.85 });
      tip = top + ch; lx = s1 * (sw / 2 - 0.6);
    } else if (crown === 1) {
      // a spire on a set-back
      const sh = 14 + floors * 0.8;
      hull(k, 0, top, sz, sw * 0.6, 3 * F, sd * 0.6, tint, ROOF, gl);
      k.cyl(0, top + 3 * F, sz, 1, sh, metal, { seg: 4, top: 0.1, caps: false, gloss: 0.6 });
      tip = top + 3 * F + sh;
    } else if (crown === 2) {
      // a cut-out between two prongs
      for (const s of [-1, 1]) hull(k, s * sw * 0.36, top, sz, sw * 0.28, 5 * F, sd, tint, ROOF, gl);
      k.box(0, top + 5 * F, sz, sw, 1.3 * F, sd, tint, gl);
      tip = top + 6.3 * F;
    } else {
      // a white blade up one side
      hull(k, s1 * (sw / 2 + 0.7), ph, sz, 1.4, top - ph + 16, sd * 0.42, metal);
      hull(k, -s1 * sw * 0.1, top, sz, sw * 0.5, 3.5, sd * 0.6, shade(stone, 0.9), ROOF);
      tip = top + 16; lx = s1 * (sw / 2 + 0.7);
    }
  }
  hull(k, lx, tip, sz, 1.4, 1.2, 1.4, "#ff1a10", "#ff1a10", { always: 0.8 });

  // the podium: stone piers, the glazed lobby, the canopy, the tower's name
  k.lod(1);
  onFace(k, 0, 0, pd / 2, () => {
    pane(k, 0, 0, 0.3, 0.12, pw - 2, ph - 2.2, mix(tint, "#dfeaf0", 0.5), { night: 0.6, gloss: 0.7 });
    for (let i = 0, n = Math.max(3, Math.round(pw / 5)); i <= n; i++) fin(k, -pw / 2 + 0.5 + i * (pw - 1) / n, 0, 1, ph - 1.6, 0.4, stone);
  });
  for (const f of [1, 3] as const) for (let i = 0; i < Math.round(ph / 3.5); i++) pane(k, f, 0, 1.4 + i * 3.5, out(f) * (pw / 2 + 0.12), pd - 3, 1.5, line, { gloss: 0.8 });
  k.box(0, 4.2, pd / 2 - 0.4, Math.min(9, pw * 0.4), 0.3, 1.6, metal);
  k.sign(0, 4.6, pd / 2 + 0.42, 6, 1.2, { ...pick(r, TOWERS), style: "shop", bg: "#1b1d22", fg: "#f1e2b0" });
  if (crown === 1) k.cyl(0, top + 3 * F, sz, 1.1, 0.5, "#ffd08a", { seg: 4, caps: false, night: 1 });
  if (crown === 2) pane(k, 0, 0, top + 0.3, sz + sd / 2 - 0.5, sw * 0.44, 0.5, glow, { night: 1 });

  k.lod(2);
  pane(k, 0, 0, 0, pd / 2 + 0.2, 3.2, 3, "#2a3238", { gloss: 0.8 });
  pane(k, 0, 0, 0, pd / 2 + 0.24, 0.06, 3, metal);
  for (const s of [-1, 1]) {
    hull(k, s * 3.4, 0, pd / 2 + 0.1, 1.1, 0.7, 0.7, "#8f8a80", "#6b5a44");
    k.ball(s * 3.4, 0.7, pd / 2 + 0.1, 0.5, "#6f8a4e", { seg: 6, to: 0.6 });
  }
  for (let i = 0; i < 3; i++) hull(k, -pw * 0.3 + i * 2.6, ph, pd * 0.3, 2, 1.2, 1.5, METAL);
}

// ---- the catalogue --------------------------------------------------------------------------------------

/** the `nth` seed whose first draw picks choice `want` of `n` (the pieces draw their look first) */
function seedOf(n: number, want: number, nth = 0): number {
  for (let s = 1; ; s++) if (Math.floor(rng(s)() * n) === want && nth-- === 0) return s;
}

/** several of a piece side by side */
function row(k: Kit, n: number, step: number, each: (i: number) => void): void {
  for (let i = 0; i < n; i++) k.place((i - (n - 1) / 2) * step, 0, 0, 0, () => each(i));
}

const VILLA_SEEDS = [12, 21, 7, 36, 6, 28];

export const CATALOG: Record<string, (k: Kit) => void> = {
  villa: k => villa(k, 20, 25, 4),
  villaClassical: k => villa(k, 20, 25, 21),
  villaTwin: k => villa(k, 20, 25, 6),
  villaArched: k => villa(k, 20, 25, 1),
  villaRow: k => row(k, 6, 20, i => villa(k, 20, 25, VILLA_SEEDS[i]!)),
  villaNarrow: k => row(k, 4, 16, i => villa(k, 16, 20, 11 + i)),
  villaWide: k => row(k, 3, 24, i => villa(k, 24, 30, 21 + i)),
  mosque: k => neighbourhoodMosque(k, 30, 30, seedOf(3, 0)),
  mosque1: k => neighbourhoodMosque(k, 30, 30, seedOf(3, 1)),
  mosque2: k => neighbourhoodMosque(k, 30, 30, seedOf(3, 2)),
  park: k => pocketPark(k, 30, 25, 1),
  park2: k => pocketPark(k, 30, 25, 2),
  baqala: k => baqala(k, 10, 8, 7),
  baqalaRow: k => row(k, 3, 12, i => baqala(k, 10, 8, [7, 1, 2][i]!)),
  substation: k => substation(k),
  apartment: k => apartmentBlock(k, 24, 20, 9, seedOf(3, 0)),
  apartmentRow: k => row(k, 5, 28, i => apartmentBlock(k, [24, 22, 26, 20, 24][i]!, 20, [8, 12, 6, 10, 9][i]!, [7, 13, 5, 15, 10][i]!)),
  apartmentLow: k => apartmentBlock(k, 22, 18, 6, seedOf(3, 2)),
  apartmentTall: k => apartmentBlock(k, 26, 22, 12, seedOf(3, 1)),
  ministry: k => ministry(k, 60, 45, 8, seedOf(3, 0)),
  ministry1: k => ministry(k, 60, 45, 7, seedOf(3, 1)),
  ministry2: k => ministry(k, 60, 45, 9, seedOf(3, 2)),
  tower: k => glassTower(k, 36, 36, 34, seedOf(5, 0)),
  towerRow: k => row(k, 5, 44, i => glassTower(k, 36, 36, [30, 42, 24, 50, 36][i]!, [7, 18, 11, 2, 30][i]!)),
  towerTall: k => glassTower(k, 40, 40, 50, seedOf(5, 4)),
};

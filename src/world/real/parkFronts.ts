/**
 * The glazed fronts of real Kuwait's park buildings (siteParks.ts): cafés, halls, shops, a mall's
 * doors. The Kit has no see-through glass, so a front's panes are of two kinds: those over the door's
 * head are glossy, and mirror the sky; those below it aren't drawn at all, and through them there's a
 * room, a few metres of it, lit at night: its back wall, floor and ceiling, and what tells what it is
 * (a counter and its shelves, tables, a lobby's desk, a prayer room's rugs). Doors are doors: two
 * leaves in a frame, their rails and handles. The room's solid all through: nobody walks into it.
 *
 * Everything's in the current frame, its floor at 0, its glass at z = 0, looking out along +z.
 */
import type { Kit } from "../kit/Kit";
import type { SiteCtx } from "./siteBuilders";
import { hang } from "./siteBuildersExtra";

type Life = SiteCtx["life"];

export type Room = "counter" | "tables" | "lobby" | "prayer" | "shop" | "bare";

export interface FrontLook {
  /** the frame's, the doors' and the mullions' metal or timber */
  frame: string;
  room?: Room;
  /** how deep the room is that shows, m */
  deep?: number;
  /** where along it its doors are (the middle), each a pair */
  doors?: readonly number[];
  /** the head of the doors, and of the clear panes, m */
  head?: number;
  back?: string; floor?: string; ceiling?: string;
  glass?: string;
  /** how far apart its mullions stand, m */
  gap?: number;
  /** somewhere for people to go in and to wait, before each door */
  life?: Life;
  /** what's behind it is solid already */
  open?: boolean;
}

/** two glazed door leaves in their frame, 1.9 m wide, `h` high, from the threshold up */
export function doorPair(k: Kit, h: number, col: string): void {
  k.lod(1);
  const bar = (x0: number, y0: number, x1: number, y1: number, z = 0.06): void => k.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], col, { both: true });
  for (const s of [-1, 1]) k.box(s * 1, 0, 0, 0.12, h, 0.16, col, { sat: true });
  k.box(0, h - 0.1, 0, 2.12, 0.14, 0.16, col);
  // (the leaves: where they meet, their feet, and nearer their own frames and handles)
  bar(-0.065, 0.02, 0.065, h - 0.1, 0.065); bar(-0.94, 0.02, 0.94, 0.22);
  k.lod(2);
  for (const s of [-1, 1]) {
    bar(s * 0.89 - 0.05, 0.02, s * 0.89 + 0.05, h - 0.1); bar(s * 0.48 - 0.42, h - 0.22, s * 0.48 + 0.42, h - 0.1);
    k.box(s * 0.14, 0.75, 0.1, 0.035, 0.75, 0.035, "#d9dcdc", { gloss: 0.8, sat: true });
  }
}

/** a glazed front `w` wide and `h` high, a lit room behind it */
export function glassFront(k: Kit, w: number, h: number, o: FrontLook): void {
  const D = o.deep ?? 3, X = w / 2, head = Math.min(o.head ?? 2.45, h - 0.12), glass = o.glass ?? "#6f8f9b", back = o.back ?? "#d8c7a8", doors = o.doors ?? [0], room = o.room ?? "bare";
  k.lod(0);
  k.quad([-X, 0.03, -D], [X, 0.03, -D], [X, h, -D], [-X, h, -D], back, { night: 0.5 });
  k.quad([-X, 0.03, 0], [-X, 0.03, -D], [-X, h, -D], [-X, h, 0], back, { night: 0.42 });
  k.quad([X, 0.03, -D], [X, 0.03, 0], [X, h, 0], [X, h, -D], back, { night: 0.42 });
  k.quad([-X, 0.05, 0], [X, 0.05, 0], [X, 0.05, -D], [-X, 0.05, -D], o.floor ?? "#8d8272", { night: 0.34 });
  k.quad([-X, h - 0.02, -D], [X, h - 0.02, -D], [X, h - 0.02, 0], [-X, h - 0.02, 0], o.ceiling ?? "#e9e4d8", { night: 0.55 });
  if (h - head > 0.3) k.quad([-X, head, 0], [X, head, 0], [X, h, 0], [-X, h, 0], glass, { gloss: 0.85, night: 0.5, both: true });
  // the frame: sill, head, mullions; a frosted line across the clear panes, as glass at eye height has
  k.box(0, head - 0.05, 0, w, 0.1, 0.12, o.frame);
  const atDoor = (x: number, by: number): boolean => doors.some(d => Math.abs(d - x) < by), n = Math.max(1, Math.round(w / (o.gap ?? 1.7)));
  k.lod(1);
  for (let i = 0; i <= n; i++) {
    const x = -X + w * i / n, e = Math.max(-X + 0.05, Math.min(X - 0.05, x));
    if (!atDoor(x, 1.05)) k.box(e, 0, 0, 0.08, h, 0.12, o.frame); else if (h - head > 0.3) k.box(e, head, 0, 0.08, h - head, 0.12, o.frame);
  }
  // (the panes between the doors)
  const cuts = [-X, ...[...doors].sort((a, b) => a - b).flatMap(d => [d - 1.05, d + 1.05]), X];
  for (let i = 0; i + 1 < cuts.length; i += 2) {
    const a = cuts[i]!, b = cuts[i + 1]!, m = (a + b) / 2;
    if (b - a < 0.25) continue;
    k.box(m, 0, 0, b - a, 0.16, 0.12, o.frame);
    k.lod(2);
    for (const y of [1.02, 1.2]) k.quad([a, y, -0.02], [b, y, -0.02], [b, y + 0.07, -0.02], [a, y + 0.07, -0.02], "#e3ebec", { both: true });
    k.lod(1);
  }
  for (const d of doors) k.place(d, 0, 0, 0, () => doorPair(k, head, o.frame));
  furnish(k, w, h, D, room);
  if (!o.open) k.solid(0, -D / 2, w, D, 0, h);
  if (o.life) for (const d of doors) hang(k, o.life, "enter", d, 0.7, Math.PI, 2, 0.8);
}

/** what a room `w` × `D` behind its glass has in it (nobody gets nearer than the glass: what only shows from inside isn't drawn) */
function furnish(k: Kit, w: number, h: number, D: number, room: Room): void {
  const X = w / 2 - 0.4, z = -D + 0.02, sat = { sat: true }, dark = "#2b2b2b";
  const card = (x: number, y: number, zz: number, ww: number, hh: number, col: string, night = 0.4): void => k.quad([x - ww / 2, y, zz], [x + ww / 2, y, zz], [x + ww / 2, y + hh, zz], [x - ww / 2, y + hh, zz], col, { night });
  const pendant = (x: number, zz: number, y: number): void => { k.cyl(x, y, zz, 0.2, 0.22, "#ffe6b3", { seg: 5, top: 0.05, night: 1, caps: false }); k.quad([x - 0.012, y + 0.2, zz], [x + 0.012, y + 0.2, zz], [x + 0.012, h, zz], [x - 0.012, h, zz], dark); };
  k.lod(1);
  if (room === "bare") { for (let i = 0; i < Math.floor(w / 3); i++) k.box(-w / 2 + (i + 0.5) * w / Math.floor(w / 3), h - 0.08, -D * 0.5, 0.24, 0.05, D * 0.62, "#fff1d2", { night: 1 }); card(0, 0.07, z + 0.03, w - 0.1, 0.9, "#7d6a55", 0.35); return; }
  k.lod(2);
  if (room === "counter" || room === "shop") {
    // a counter across it, the shelves on the back wall, pendants over it
    const cw = Math.min(w * 0.72, 7);
    if (room === "counter") {
      k.box(0, 0.05, -D + 1.15, cw, 0.98, 0.6, "#6b4c34", sat); k.box(0, 1.03, -D + 1.15, cw + 0.16, 0.06, 0.74, "#ece7dc");
      k.box(-cw * 0.3, 1.09, -D + 1.1, 0.75, 0.48, 0.5, "#c9cdce", { gloss: 0.7, sat: true }); k.box(cw * 0.24, 1.09, -D + 1.1, 1.3, 0.42, 0.5, "#b9d0d4", { gloss: 0.6, night: 0.6, sat: true });
    }
    for (const y of room === "shop" ? [0.5, 1.15, 1.8] : [1.45, 1.95]) {
      k.box(0, y, z + 0.17, w * 0.8, 0.05, 0.34, "#5d4330");
      const m = Math.min(14, Math.round(w * 1.3));
      for (let i = 0; i < m; i++) card(-w * 0.38 + w * 0.76 * (i + 0.5) / m, y + 0.05, z + 0.24, 0.2 + (i * 5 % 3) * 0.07, 0.2 + (i * 7 % 4) * 0.06, ["#b5532f", "#d9b45a", "#4c7a63", "#e7e0d0", "#7d4c5e"][(i * 3 + Math.round(y * 10)) % 5]!);
    }
    for (let i = -1; i <= 1; i++) pendant(i * cw * 0.3, -D + 1.3, h - 0.8);
  } else if (room === "tables") {
    const m = Math.max(1, Math.floor(X * 2 / 2.6)), chair = "#7a5236";
    for (let i = 0; i < m; i++) {
      const x = (i - (m - 1) / 2) * 2.6, y = -D * 0.5 + (i % 2 ? 0.3 : -0.3);
      k.cyl(x, 0.05, y, 0.05, 0.68, "#2f2f2f", { seg: 4, caps: false }); k.box(x, 0.73, y, 0.8, 0.05, 0.8, "#ece6d8", sat);
      for (const s of [-1, 1]) { k.box(x + s * 0.68, 0.05, y, 0.4, 0.45, 0.4, chair, sat); k.quad([x + s * 0.88, 0.45, y - 0.2], [x + s * 0.88, 0.45, y + 0.2], [x + s * 0.92, 0.95, y + 0.2], [x + s * 0.92, 0.95, y - 0.2], chair, { both: true }); }
      pendant(x, y, h - 0.95);
    }
    for (let i = 0; i < Math.floor(w / 3.4); i++) card(-w / 2 + 1.7 + i * 3.4, 1.2, z + 0.05, 1.5, 0.9, ["#7c9a8c", "#c2703f", "#c9a55a"][i % 3]!);
  } else if (room === "lobby") {
    k.box(0, 0.05, -D + 1.3, Math.min(3.4, w * 0.4), 1.03, 0.7, "#8a6a48", sat); k.box(0, 1.08, -D + 1.3, Math.min(3.6, w * 0.42), 0.06, 0.84, "#efe9dc");
    card(0, 1.5, z + 0.05, Math.min(3, w * 0.36), 1.1, "#6d8a80", 0.55);
    for (const s of [-1, 1]) { k.box(s * X * 0.72, 0.05, -D * 0.55, 0.55, 0.48, 0.55, "#efe9dc", sat); k.ball(s * X * 0.72, 0.95, -D * 0.55, 0.48, "#587a3f", { seg: 6 }); k.box(s * X * 0.72, 0.05, -D * 0.25, 1.5, 0.4, 0.5, "#5d6d72", sat); }
    for (let i = 0; i < 3; i++) k.box((i - 1) * w * 0.28, h - 0.08, -D * 0.5, w * 0.16, 0.05, 0.3, "#fff1d2", { night: 1 });
  } else {
    // rows of rugs, the niche on the back wall, shelves of books either side of it
    for (let i = 0; i < 2; i++) k.box(0, 0.03, -D * (0.3 + i * 0.4), w - 0.8, 0.045, D * 0.28, i ? "#7b3f36" : "#8a4a3d", { night: 0.3, sat: true });
    k.box(0, 0.05, z + 0.05, 1.5, 2.08, 0.08, "#f2ecdc", { night: 0.5 }); card(0, 0.05, z + 0.12, 1, 1.75, "#7f9c93", 0.45);
    for (const s of [-1, 1]) { const x = s * Math.min(X - 0.3, 2.6); k.box(x, 0.05, z + 0.2, 1.4, 0.98, 0.34, "#6b4c34", sat); card(x, 0.55, z + 0.39, 1.25, 0.36, "#3f6a55"); }
    for (const s of [-1, 1]) pendant(s * w * 0.22, -D * 0.5, h - 0.8);
  }
}

export interface BoxFront extends FrontLook {
  wall: string;
  /** the opening: how wide, how high (default: all but a pier each side and a lintel) */
  wide?: number; high?: number;
  /** the wall's grain */
  grain?: "ashlar" | "stone" | "brick";
  /** where along the wall the opening's middle is */
  at?: number;
}

/** a plain walled building w × d × h, one of its sides (+z, at d / 2) opened by a glazed front with its room */
export function frontedBox(k: Kit, w: number, d: number, h: number, o: BoxFront): void {
  const D = Math.min(o.deep ?? 3, d - 0.6), W = o.wide ?? w - 1.6, H = o.high ?? h - 0.5, sh = o.grain ? { grain: o.grain } : undefined, x0 = o.at ?? 0, l = x0 - W / 2 + w / 2, r = w / 2 - x0 - W / 2;
  k.lod(0);
  k.box(0, 0, -D / 2, w, h, d - D, o.wall, sh);
  if (l > 0.02) k.box(-w / 2 + l / 2, 0, d / 2 - D / 2 + 0.06, l, h, D + 0.12, o.wall, sh);
  if (r > 0.02) k.box(w / 2 - r / 2, 0, d / 2 - D / 2 + 0.06, r, h, D + 0.12, o.wall, sh);
  if (h - H > 0.02) k.box(x0, H, d / 2 - D / 2 + 0.06, W, h - H, D + 0.12, o.wall, sh);
  k.place(x0, 0, d / 2 - 0.12, 0, () => glassFront(k, W - 0.08, H - 0.04, { ...o, deep: D - 0.2, open: true }));
  k.solid(0, 0.03, w, d + 0.06, 0, h);
}

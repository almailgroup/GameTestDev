/**
 * What the terminal's plan is written down on: floors, ceilings, walls, things, what's solid, signs, and the
 * places people have business at, each in a hall (what's drawn together) and on a floor. `at` moves the frame
 * things are written in, as the Kit's `place` does. Pure: the worker draws it (build.ts), the page walks it.
 */
import type { Item } from "../interiors/items";
import type { Mat, Mesher } from "../interiors/mesher";
import { LEVEL, U, type Line, type P2 } from "./frame";

/** the town's side (check-in and arrivals); security and passports out; duty free; the souq and the gates; the way in from the planes; passports in; the baggage hall */
export type Hall = "land" | "sec" | "duty" | "air" | "corr" | "immi" | "bag";
export const HALLS: readonly Hall[] = ["land", "sec", "duty", "air", "corr", "immi", "bag"];
export type Level = 0 | 1;
export { LEVEL };

export interface Patch { hall: Hall; y: number; nu: number; nv: number; /** its corners by row and column, 0 … 1 */ at: (s: number, t: number) => readonly [number, number, number?]; m: Mat; up: boolean; /** where it is on its surface (its own u, v in metres, if not given) */ uv?: (s: number, t: number) => P2; /** walked on (its place in the nav, the physics) */ walk?: boolean; /** the outside's own (paving it draws and makes solid): here only to be walked on */ there?: boolean }
export interface Wall { hall: Hall; a: P2; b: P2; y0: number; y1: number; /** how far along a longer one it starts, m */ s: number; m: Mat; /** its back (none: it's not seen) */ back?: Mat | null; thick: number }
export interface Draw { hall: Hall; u: number; v: number; y: number; yaw: number; f: (m: Mesher) => void }
export type SolidKind = "wall" | "low" | "glass";
export interface PlanSolid { u: number; v: number; w: number; d: number; y0: number; y1: number; yaw: number; kind: SolidKind }
export type Board = "dep" | "arr" | "gate" | "belt";
export interface Sign { hall: Hall; u: number; v: number; y: number; yaw: number; w: number; h: number; ar: string; en: string; style: "way" | "name" | "shop" | "info" | "small" | "ad"; icon?: string; double?: boolean; col?: string }
export interface Screen { hall: Hall; u: number; v: number; y: number; yaw: number; w: number; h: number; board: Board; /** which gate, or belt */ n?: number; double?: boolean }
export interface Place { kind: string; hall: Hall; level: Level; u: number; v: number; y: number; yaw: number; /** whose it is: "checkin:2", "gate:30", "shop:3" */ of: string }
/** where people wait in turn: the line they stand along, its head first; and the places they go to from its head, in `of` */
export interface Queue { id: string; hall: Hall; level: Level; line: Line; desks: string }
/** a moving stair (`rise` ≠ 0) or walkway, from one end to the other as it runs */
export interface Mover { hall: Hall; a: P2; b: P2; ya: number; yb: number; w: number; /** +1: it runs from a to b; 0: it stands (a stair) */ run: number }
export interface Portal { id: string; hall: Hall; level: Level; u: number; v: number; /** where they're first seen from */ mouth: P2 }
export interface Slider { u: number; v: number; y: number; yaw: number; w: number; h: number; hall: Hall }

export interface Green { hall: Hall; kind: GreenKind; u: number; v: number; y: number; h: number; yaw: number }
/** the plants there are (greens.ts): a tall date palm, a young one, a palmetto, a fig, a hedge, hibiscus */
export type GreenKind = "palm" | "young" | "fan" | "fig" | "hedge" | "flower";

interface Frame { u: number; v: number; y: number; yaw: number; c: number; s: number }

export class Draft {
  hall: Hall = "land";
  level: Level = 0;
  /** whose the places written down next are */
  of = "";
  readonly patches: Patch[] = []; readonly walls: Wall[] = []; readonly draws: Draw[] = []; readonly solids: PlanSolid[] = [];
  readonly signs: Sign[] = []; readonly screens: Screen[] = []; readonly places: Place[] = []; readonly queues: Queue[] = [];
  readonly movers: Mover[] = []; readonly portals: Portal[] = []; readonly sliders: Slider[] = [];
  /** lamps that hang low, or light let into a floor: warm pools on it */
  readonly pools: { level: Level; u: number; v: number; r: number; k: number }[] = [];
  /** what grows: a kind of plant (greens.ts), where its foot is, how high it stands, how it's turned */
  readonly greens: Green[] = [];
  /** ground nobody chooses to walk over, but may (the space before a desk, a queue's own): a cost */
  readonly soft: { level: Level; u: number; v: number; w: number; d: number; yaw: number }[] = [];
  private f: Frame = { u: 0, v: 0, y: 0, yaw: 0, c: 1, s: 0 };

  get y(): number { return LEVEL[this.level]!; }
  in(hall: Hall, level: Level, f: () => void): void { const a = this.hall, b = this.level; this.hall = hall; this.level = level; f(); this.hall = a; this.level = b; }
  p(x: number, z: number): P2 { const f = this.f; return [f.u + x * f.c + z * f.s, f.v - x * f.s + z * f.c]; }
  at(x: number, z: number, yaw: number, f: () => void, y = 0): void {
    const was = this.f, [u, v] = this.p(x, z), w = was.yaw + yaw;
    this.f = { u, v, y: was.y + y, yaw: w, c: Math.cos(w), s: Math.sin(w) };
    f();
    this.f = was;
  }
  get yaw(): number { return this.f.yaw; }

  /** an oblong of floor (or, `up` false, ceiling), x0 … x1 by z0 … z1, `y` over the floor it's on */
  flat(x0: number, z0: number, x1: number, z1: number, m: Mat, o: { y?: number; up?: boolean; step?: number; walk?: boolean } = {}): void {
    const f = this.f, st = o.step ?? 4, P = (x: number, z: number): P2 => [f.u + x * f.c + z * f.s, f.v - x * f.s + z * f.c], up = o.up ?? true;
    this.patches.push({ hall: this.hall, y: this.y + f.y + (o.y ?? 0), nu: Math.max(1, Math.round(Math.abs(x1 - x0) / st)), nv: Math.max(1, Math.round(Math.abs(z1 - z0) / st)), at: (s, t) => P(x0 + (x1 - x0) * s, z0 + (z1 - z0) * t), m, up, walk: o.walk ?? up });
  }
  /** a surface by its own rule */
  patch(nu: number, nv: number, at: Patch["at"], m: Mat, up: boolean, o: { y?: number; walk?: boolean; uv?: Patch["uv"]; there?: boolean } = {}): void { this.patches.push({ hall: this.hall, y: this.y + (o.y ?? 0), nu, nv, at, m, up, walk: o.walk ?? up, ...(o.uv ? { uv: o.uv } : {}), ...(o.there ? { there: true } : {}) }); }

  /** a wall from one point to another, facing right of the way it runs; `gaps`: openings along it, [where its middle is, how wide, how high] */
  wall(a: P2, b: P2, h: number, m: Mat, o: { y?: number; back?: Mat | null; thick?: number; gaps?: [number, number, number][]; solid?: boolean; kind?: SolidKind; s?: number } = {}): void {
    const A = this.p(...a), B = this.p(...b), L = Math.hypot(B[0] - A[0], B[1] - A[1]), y0 = this.y + this.f.y + (o.y ?? 0), thick = o.thick ?? 0.25, yaw = Math.atan2(-(B[1] - A[1]), B[0] - A[0]);
    const put = (s: number, e: number, lo: number, hi: number, solid: boolean): void => {
      if (e - s < 0.02 || hi - lo < 0.02) return;
      const P: P2 = [A[0] + (B[0] - A[0]) * s / L, A[1] + (B[1] - A[1]) * s / L], Q: P2 = [A[0] + (B[0] - A[0]) * e / L, A[1] + (B[1] - A[1]) * e / L];
      // (one that starts over a doorway or a shop comes down past the ceiling it meets there: not two faces in one plane)
      this.walls.push({ hall: this.hall, a: P, b: Q, y0: lo > this.y + this.f.y + 1 ? lo - 0.012 : lo, y1: this.level === 0 && Math.abs(hi - U) < 0.03 ? U - 0.015 : hi, m, back: o.back === undefined ? null : o.back, thick, s: s + (o.s ?? 0) });
      if (solid && o.solid !== false) this.solids.push({ u: (P[0] + Q[0]) / 2, v: (P[1] + Q[1]) / 2, w: e - s, d: thick, y0: lo, y1: hi, yaw, kind: o.kind ?? "wall" });
    };
    let s = 0;
    for (const [mid, w, gh] of [...(o.gaps ?? [])].sort((p, q) => p[0] - q[0])) { put(s, mid - w / 2, y0, y0 + h, true); put(mid - w / 2, mid + w / 2, y0 + gh, y0 + h, true); s = mid + w / 2; }
    put(s, L, y0, y0 + h, true);
  }
  /** a wall that's there but isn't drawn (what's past it isn't built) */
  block(x: number, z: number, w: number, d: number, h: number, yaw = 0, kind: SolidKind = "wall", y = 0): void { const [u, v] = this.p(x, z); this.solids.push({ u, v, w, d, y0: this.y + this.f.y + y, y1: this.y + this.f.y + y + h, yaw: this.f.yaw + yaw, kind }); }
  draw(x: number, z: number, yaw: number, f: (m: Mesher) => void, y = 0): void { const [u, v] = this.p(x, z); this.draws.push({ hall: this.hall, u, v, y: this.y + this.f.y + y, yaw: this.f.yaw + yaw, f }); }
  /** a thing: its back edge's middle at (x, z), its front towards its own +z */
  put(it: Item, x: number, z: number, yaw = 0, o: { of?: string; y?: number; kinds?: boolean } = {}): void {
    const [u, v] = this.p(x, z), w = this.f.yaw + yaw, c = Math.cos(w), s = Math.sin(w), y = this.y + this.f.y + (o.y ?? 0);
    this.draws.push({ hall: this.hall, u, v, y, yaw: w, f: m => it.draw(m) });
    for (const q of it.solid === undefined ? [{ x: 0, z: it.d / 2, w: it.w, d: it.d, h: it.h }] : it.solid ?? []) {
      if (q.high) continue;
      this.solids.push({ u: u + q.x * c + q.z * s, v: v - q.x * s + q.z * c, w: q.w, d: q.d, y0: y + (q.y0 ?? 0), y1: y + q.h, yaw: w, kind: q.h > 1.35 ? "wall" : "low" });
    }
    if (o.kinds !== false) for (const q of it.spots ?? []) this.places.push({ kind: q.kind, hall: this.hall, level: this.level, u: u + q.x * c + q.z * s, v: v - q.x * s + q.z * c, y, yaw: w + q.yaw, of: o.of ?? this.of });
  }
  pool(x: number, z: number, r: number, k: number): void { const [u, v] = this.p(x, z); this.pools.push({ level: this.level, u, v, r, k }); }
  green(kind: GreenKind, x: number, z: number, y: number, h: number, yaw = 0): void { const [u, v] = this.p(x, z); this.greens.push({ hall: this.hall, kind, u, v, y: this.y + this.f.y + y, h, yaw: this.f.yaw + yaw }); }
  place(kind: string, x: number, z: number, yaw: number, of = this.of): void { const [u, v] = this.p(x, z); this.places.push({ kind, hall: this.hall, level: this.level, u, v, y: this.y + this.f.y, yaw: this.f.yaw + yaw, of }); }
  sign(ar: string, en: string, x: number, y: number, z: number, w: number, h: number, o: { yaw?: number; style?: Sign["style"]; icon?: string; double?: boolean; col?: string } = {}): void {
    const [u, v] = this.p(x, z);
    this.signs.push({ hall: this.hall, u, v, y: this.y + this.f.y + y, yaw: this.f.yaw + (o.yaw ?? 0), w, h, ar, en, style: o.style ?? "way", ...(o.icon ? { icon: o.icon } : {}), ...(o.double ? { double: true } : {}), ...(o.col ? { col: o.col } : {}) });
  }
  screen(board: Board, x: number, y: number, z: number, w: number, h: number, o: { yaw?: number; n?: number; double?: boolean } = {}): void { const [u, v] = this.p(x, z); this.screens.push({ hall: this.hall, u, v, y: this.y + this.f.y + y, yaw: this.f.yaw + (o.yaw ?? 0), w, h, board, ...(o.n !== undefined ? { n: o.n } : {}), ...(o.double ? { double: true } : {}) }); }
  mover(a: P2, b: P2, ya: number, yb: number, w: number, run: number): void { this.movers.push({ hall: this.hall, a: this.p(...a), b: this.p(...b), ya, yb, w, run }); }
  portal(id: string, x: number, z: number, mx: number, mz: number): void { const [u, v] = this.p(x, z); this.portals.push({ id, hall: this.hall, level: this.level, u, v, mouth: this.p(mx, mz) }); }
  avoid(x: number, z: number, w: number, d: number): void { const [u, v] = this.p(x, z); this.soft.push({ level: this.level, u, v, w, d, yaw: this.f.yaw }); }
}

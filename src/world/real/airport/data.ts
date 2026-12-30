/** What the worker sends the page of the terminal besides its meshes: what's solid, the floors, where people walk, stand, wait and come from, the signs and screens, what moves. Plain arrays: they can be sent. */
import { HALLS, type Hall, type Level, type Mover, type Place, type Portal, type Screen, type Sign, type Slider } from "./draft";
import { drawMovers } from "./escalator";
import { F0, type P2 } from "./frame";
import { NavFloor } from "./nav";
import { plan } from "./plan";
import { plan4 } from "./plan4";
import { SITE } from "./sites";
import type { Draft, Green } from "./draft";

export interface QueueData { id: string; hall: Hall; level: Level; pts: P2[]; desks: string }
export interface NavData { level: Level; u0: number; v0: number; w: number; h: number; c: Uint8Array }
export interface TerminalData {
  /** seven numbers each: u, v, y (its middle), its width, depth and height, its turn; walls, low things, clear glass apart */
  wall: Float32Array; low: Float32Array; glass: Float32Array;
  /** the floors and ceilings as triangles (u, y, v), by hall */
  floors: { hall: Hall; tris: Float32Array }[];
  nav: NavData[]; places: Place[]; queues: QueueData[]; movers: Mover[]; portals: Portal[]; sliders: Slider[]; signs: Sign[]; screens: Screen[]; greens: Green[];
}
/** the standing terminal's plan (sites.ts `stand`), all of it written down */
export function draftOf(): Draft { const d = SITE.id === "t2" ? plan() : plan4(); drawMovers(d); return d; }
export function dataOf(d: Draft): TerminalData {
  const by = (k: string): Float32Array => Float32Array.from(d.solids.filter(s => s.kind === k).flatMap(s => [s.u, s.v, (s.y0 + s.y1) / 2, s.w, s.d, s.y1 - s.y0, s.yaw]));
  const floors: TerminalData["floors"] = [];
  for (const hall of HALLS) {
    const t: number[] = [];
    for (const p of d.patches) if (p.hall === hall && !p.there && (p.walk || !p.up) && !(p.y > F0 + 10.6 && !p.up)) for (let i = 0; i < p.nu; i++) for (let j = 0; j < p.nv; j++) {
      const q = (a: number, b: number): number[] => { const r = p.at((i + a) / p.nu, (j + b) / p.nv); return [r[0], p.y + (r[2] ?? 0), r[1]]; }, a = q(0, 0), b = q(1, 0), c = q(1, 1), e = q(0, 1);
      const cw = (b[0]! - a[0]!) * (e[2]! - a[2]!) - (b[2]! - a[2]!) * (e[0]! - a[0]!) < 0;
      if (cw === p.up) t.push(...a, ...b, ...c, ...a, ...c, ...e); else t.push(...a, ...c, ...b, ...a, ...e, ...c);
    }
    floors.push({ hall, tris: Float32Array.from(t) });
  }
  const nav = ([0, 1] as const).map(l => { const n = NavFloor.of(d, l); return { level: l, u0: n.u0, v0: n.v0, w: n.w, h: n.h, c: n.c }; });
  return { wall: by("wall"), low: by("low"), glass: by("glass"), floors, nav, places: d.places, queues: d.queues.map(q => ({ id: q.id, hall: q.hall, level: q.level, pts: [...q.line.pts], desks: q.desks })), movers: d.movers, portals: d.portals, sliders: d.sliders, signs: d.signs, screens: d.screens, greens: d.greens };
}
export const navOf = (n: NavData): NavFloor => new NavFloor(n.level, n.u0, n.v0, n.w, n.h, n.c);

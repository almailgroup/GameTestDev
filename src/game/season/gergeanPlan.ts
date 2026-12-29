import type { GroundAsk } from "./iftarPlan";

/**
 * Gergean's evenings: whose door is dressed for the children, where everybody stands before it, and which doors
 * a family goes along to. All of it on one side of the road: nobody's sent across it. (Sums only: Gergean.ts
 * puts them there.)
 */
export interface Door { x: number; z: number; /** in at it */ heading: number }
export type P2 = readonly [number, number];
export interface Doorway extends Door {
  /** which side of the door the table's on, facing the house: 1 its right, −1 its left */
  side: 1 | -1;
  y: number;
  /** the lights' two feet, the table's middle, who hands out the sweets, where the children stand, and the one who's with them */
  feet: [P2, P2]; table: P2; host: P2; ring: P2[]; parent: P2;
}
/** the lights before a door: how far their feet are from its middle, and out from its step, m; and the table's place beside them */
export const LIGHTS = { u: 1.12, v: 0.12, high: 2.75 } as const;
export const SWEETS = { u: 1.95, v: 0.3, long: 1.15, deep: 0.6, top: 0.76 } as const;
/** the most children a family has out */
export const MOST = 4;
/** how far from a road's edge a child keeps, m, wherever they walk or stand */
export const KERB = 0.6;

/** the way out from a door, and along the wall to the right of whoever's facing the house */
const axes = (d: Door): { n: P2; r: P2 } => { const s = Math.sin(d.heading), c = Math.cos(d.heading); return { n: [-s, -c], r: [-c, s] }; };

/** How a door would be dressed and stood before, or null: there's no room, or a road or a car's too near. */
export function doorway(d: Door, g: GroundAsk): Doorway | null {
  const { n, r } = axes(d), at = (u: number, v: number): P2 => [d.x + r[0] * u + n[0] * v, d.z + r[1] * u + n[1] * v], y = g.height(...at(0, 1));
  if (y === null) return null;
  const clear = (p: P2, room: number, level = 0.22) => { const h = g.height(p[0], p[1]); return h !== null && Math.abs(h - y) <= level && g.gap(p[0], p[1]) >= room && !g.taken(p[0], p[1]); };
  const feet: [P2, P2] = [at(-LIGHTS.u, LIGHTS.v), at(LIGHTS.u, LIGHTS.v)];
  // (up against the wall, that's all that's near them; a step down from the gate to one of them is made up in its post)
  if (!feet.every(p => clear(p, 0.08, 0.25))) return null;
  for (const side of [1, -1] as const) {
    const table = at(side * SWEETS.u, SWEETS.v);
    if (![-1, 0, 1].every(k => clear(at(side * SWEETS.u + k * SWEETS.long / 2, SWEETS.v + 0.1), 0.1, 0.06)) || !clear(at(side * SWEETS.u, SWEETS.v + SWEETS.deep / 2 + 0.1), 0.3, 0.1)) continue;
    // whoever's at the door between it and the table, the children round them in half a ring, their mother or father behind
    const hu = side * 0.72, hv = 0.62, host = at(hu, hv), ring = Array.from({ length: MOST }, (_, k): P2 => { const a = (k - (MOST - 1) / 2) * 0.5 - side * 0.12; return at(hu + Math.sin(a) * 1.3, hv + Math.cos(a) * 1.3); });
    const parent = at(-side * 1.15, 2.35);
    if (clear(host, 0.3) && ring.every(p => clear(p, 0.35)) && clear(parent, 0.35)) return { ...d, side, y, feet, table, host, ring, parent };
  }
  return null;
}

/** Is a way (`from`, then its points) clear of the road for a child all along? */
export function offRoad(from: P2, way: readonly P2[], road: (x: number, z: number) => boolean): boolean {
  let [x, z] = from;
  for (const [bx, bz] of way) { const l = Math.hypot(bx - x, bz - z), n = Math.max(1, Math.ceil(l / 0.3)); for (let i = 1; i <= n; i++) if (road(x + (bx - x) * i / n, z + (bz - z) * i / n)) return false; x = bx; z = bz; }
  return true;
}

/** Four houses in five on such an evening, the same ones each night. */
export const opens = (d: Door): boolean => { const s = Math.sin(Math.round(d.x) * 7.913 + Math.round(d.z) * 31.417) * 24634.6345; return s - Math.floor(s) < 0.8; };
/** The door to go on to from `d`: the nearest of `doors` not in `been`, neither so near that they'd be the same doorstep nor a long walk; in the order to try them. */
export function onward<D extends Door>(d: Door, doors: Iterable<D>, been: readonly Door[]): D[] {
  return [...doors].filter(q => { const l = Math.hypot(q.x - d.x, q.z - d.z); return l > 6.5 && l < 48 && opens(q) && !been.some(b => Math.hypot(b.x - q.x, b.z - q.z) < 6.5); })
    // (those that face the way it does first: the ones across the road are no use to them)
    .map(q => ({ q, l: Math.hypot(q.x - d.x, q.z - d.z) + (Math.cos(q.heading - d.heading) > 0.5 ? 0 : 60) })).sort((a, b) => a.l - b.l).slice(0, 5).map(o => o.q);
}
